import { audit, fail, first, idempotent, missing, state, transaction, uuid } from './phase04-db.mjs';
import { applicationDto, applicationQuery, reviewAccess } from './application-access-v02.mjs';
import { renderReportPdf } from './report-pdf-v02.mjs';
import { reportTemplate, reportTemplateVersion } from './report-template-v02.mjs';

export const staleReport = () => fail(409,'REPORT_VERSION_STALE','Báo cáo đã đổi phiên bản. Hãy mở lại PDF hiện hành.');
const readRequired = () => fail(409,'REPORT_VIEW_REQUIRED','Cần xác nhận đã xem PDF hiện hành trước khi quyết định.');
export const currentPdf = (db,id) => first(db,`SELECT id,version_no,generated_at FROM fintrust.report_pdf_versions
  WHERE application_id=$1 ORDER BY version_no DESC LIMIT 1`,[id]);

export async function notifyReport(db, applicationId, reportId, pdfId, onlyMemberId = null) {
  await db.query(`
    INSERT INTO fintrust.notifications(user_id,application_id,report_id,event_key)
    SELECT recipient.user_id,$1,$2,$3 FROM (
      SELECT r.admin_id AS user_id FROM fintrust.admin_review_scopes r
       JOIN fintrust.users u ON u.id=r.admin_id
       WHERE r.application_id=$1 AND u.status='ACTIVE' AND $4::uuid IS NULL
      UNION
      SELECT m.user_id FROM fintrust.applications a
       JOIN fintrust.members m ON m.organization_id=a.organization_id
       JOIN fintrust.organizations o ON o.id=a.organization_id
       JOIN fintrust.users u ON u.id=m.user_id
       WHERE a.id=$1 AND m.status='ACTIVE' AND o.status='ACTIVE' AND u.status='ACTIVE'
         AND ($4::uuid IS NULL OR m.id=$4)
         AND (m.role IN ('LENDER_OWNER','LENDER_MANAGER') OR EXISTS (
           SELECT 1 FROM fintrust.assignments x WHERE x.application_id=a.id AND x.member_id=m.id
         ))
    ) recipient ON CONFLICT (user_id,event_key) DO NOTHING`,
  [applicationId,reportId,`REPORT_READY:${pdfId}`,onlyMemberId]);
}

export async function issuePdf(db, application, reportId, prior, actorId) {
  const versionNumber = (prior?.version_no || 0) + 1;
  const clock = await first(db,'SELECT clock_timestamp() AS value');
  const generatedAt = clock.value;
  const pdf = renderReportPdf(reportTemplate({application,versionNumber,generatedAt}));
  const document = await first(db,`INSERT INTO fintrust.report_pdf_versions
    (report_id,application_id,version_no,template_version,generated_at,pdf_bytes)
    VALUES($1,$2,$3,$4,$5,$6) RETURNING id,version_no,generated_at`,
  [reportId,application.id,versionNumber,reportTemplateVersion,generatedAt,pdf]);
  await audit(db,actorId,application.organizationId,'REPORT_PDF_ISSUED',document.id);
  await notifyReport(db,application.id,reportId,document.id);
  return document;
}

async function reportRow(db,id) {
  const row = await first(db,`
    SELECT r.*,coalesce(a.fhs_score_at_submission,f.score) AS score,f.model_version
      FROM fintrust.assessment_reports r JOIN fintrust.applications a ON a.id=r.application_id
      JOIN fintrust.fhs_assessments f ON f.id=a.fhs_assessment_id
     WHERE r.application_id=$1`,[id]);
  if (!row) missing();
  return row;
}

export function viewedRow(db, access, pdfId) {
  return first(db,`SELECT viewed_at FROM fintrust.report_pdf_views WHERE application_id=$1 AND pdf_version_id=$2
    AND actor_id=$3 AND actor_role=$4 AND organization_id IS NOT DISTINCT FROM $5::uuid`,
  [access.applicationId,pdfId,access.actorId,access.role,access.organizationId]);
}

function reportDto(report,pdf,viewed,scope,role) {
  const reduced = role === 'LENDER_STAFF';
  return {
    id:report.id, applicationId:report.application_id, version:report.version, modelVersion:report.model_version,
    score:reduced || report.score === null ? null : Number(report.score), components:reduced ? null : report.components,
    summary:reduced ? report.staff_summary : report.reviewer_summary, generatedAt:report.generated_at.toISOString(),
    pdfVersionId:pdf.id, pdfVersion:pdf.version_no,
    pdfPath:`/api/v2/${scope}/applications/${report.application_id}/report/versions/${pdf.id}/pdf`,
    viewedAt:viewed?.viewed_at.toISOString() ?? null
  };
}

export function createApplicationReports(pool) {
  return {
    metadata(session,scope,id) {
      return transaction(pool,async db=>{
        const access = await reviewAccess(db,session,scope,id,{lock:true});
        const report = await reportRow(db,id);
        let pdf = await currentPdf(db,id);
        if (!pdf) {
          // Phase 02 reports predate PDF storage. Issue their first PDF under
          // the same application lock used for all report version changes.
          const row = await first(db,applicationQuery+' WHERE a.id=$1',[id]);
          if (!row || row.status !== 'WAITING_FINTRUST_ADMIN') state('Báo cáo lịch sử đã đóng và chưa có PDF.');
          pdf = await issuePdf(db,applicationDto(row),report.id,null,access.actorId);
        }
        return reportDto(report,pdf,await viewedRow(db,access,pdf.id),scope,access.role);
      });
    },

    binary(session,scope,id,versionId) {
      if (!uuid(versionId)) missing();
      return transaction(pool,async db=>{
        await reviewAccess(db,session,scope,id);
        const row = await first(db,`SELECT pdf_bytes,pdf_checksum,version_no FROM fintrust.report_pdf_versions
          WHERE application_id=$1 AND id=$2`,[id,versionId]);
        if (!row) missing();
        return row;
      });
    },

    confirm(session,scope,id,versionId) {
      if (!uuid(versionId)) missing();
      return transaction(pool,async db=>{
        const access = await reviewAccess(db,session,scope,id,{lock:true});
        if (!(await first(db,'SELECT 1 FROM fintrust.report_pdf_versions WHERE application_id=$1 AND id=$2',[id,versionId]))) missing();
        const pdf = await currentPdf(db,id);
        if (pdf.id !== versionId.toLowerCase()) staleReport();
        await db.query(`INSERT INTO fintrust.report_pdf_views(pdf_version_id,application_id,actor_id,actor_role,organization_id)
          VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
        [pdf.id,access.applicationId,access.actorId,access.role,access.organizationId]);
        const viewed = await viewedRow(db,access,pdf.id);
        return {applicationId:access.applicationId,reportVersionId:pdf.id,viewedAt:viewed.viewed_at.toISOString()};
      });
    },

    reissue(session,id,key) {
      return transaction(pool,async db=>{
        const access = await reviewAccess(db,session,'admin',id,{lock:true});
        return idempotent(db,{actor:access.actorId,scope:access.applicationId,operation:'report.reissue',key,input:[]},async()=>{
          const row = await first(db,applicationQuery+' WHERE a.id=$1',[id]);
          if (row.status !== 'WAITING_FINTRUST_ADMIN') state('Chỉ phát bản mới khi đang chờ FinTrust xét duyệt.');
          const report = await reportRow(db,id);
          const pdf = await issuePdf(db,applicationDto(row),report.id,await currentPdf(db,id),access.actorId);
          return reportDto(report,pdf,null,'admin',access.role);
        });
      });
    }
  };
}

export async function requirePdfView(db,access,versionId) {
  const pdf = await currentPdf(db,access.applicationId);
  if (!pdf) readRequired();
  if (pdf.id !== versionId) staleReport();
  if (!(await viewedRow(db,access,pdf.id))) readRequired();
  return pdf.id;
}
