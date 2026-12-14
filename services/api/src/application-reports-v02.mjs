import { enhanceAssessment } from './assessment-template.mjs';
import { audit, digest, fail, first, idempotent, missing, requireKey, state, transaction, uuid } from './phase04-db.mjs';
import { applicationDto, applicationQuery, reviewAccess } from './application-access-v02.mjs';
import { renderReportPdf } from './report-pdf-v02.mjs';
import { reportTemplate, reportTemplateVersion } from './report-template-v02.mjs';
import { issueLendingPdf, notifyLendingReport } from './lending-review-worker.mjs';

import { renderLendingReport } from './lending-report-demo.mjs';

export const staleReport = () => fail(409,'REPORT_VERSION_STALE','Báo cáo đã đổi phiên bản. Hãy mở lại PDF hiện hành.');
const readRequired = () => fail(409,'REPORT_VIEW_REQUIRED','Cần xác nhận đã xem PDF hiện hành trước khi quyết định.');
export const currentPdf = (db,id) => first(db,`SELECT id,version_no,generated_at,template_version,narrative_override FROM fintrust.report_pdf_versions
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
    SELECT r.*,coalesce((li.facts->>'score')::numeric,a.fts_score_at_submission,f.score) AS score,f.model_version,li.narrative,li.facts->'projectedDti' AS projected_dti
      FROM fintrust.assessment_reports r JOIN fintrust.applications a ON a.id=r.application_id
      JOIN fintrust.fts_assessments f ON f.id=a.fts_assessment_id
      LEFT JOIN fintrust.lending_report_inputs li ON li.application_id=a.id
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
  const narrative = pdf.narrative_override ?? report.narrative;
  return {
    id:report.id, applicationId:report.application_id, version:report.version, modelVersion:report.model_version,
    score:reduced || report.score === null ? null : Number(report.score), components:reduced ? null : report.components,
    summary:reduced ? report.staff_summary : narrative?.summary ?? report.reviewer_summary,
    ...(!reduced && report.projected_dti ? { projectedDti:report.projected_dti } : {}),
    generatedAt:report.generated_at.toISOString(),
    pdfVersionId:pdf.id, pdfVersion:pdf.version_no,
    pdfPath:`/api/v2/${scope}/applications/${report.application_id}/report/versions/${pdf.id}/pdf`,
    viewedAt:viewed?.viewed_at.toISOString() ?? null,
    ...(report.narrative ? {audience:scope.toUpperCase(),templateVersion:pdf.template_version ?? report.version,
      source:reduced ? 'TEMPLATE_FALLBACK' : narrative.source,
      narrativeModel:reduced ? null : narrative.narrativeModel} : {})
  };
}

async function requireHandoff(db,scope,id) {
  if (scope==='lender' && await first(db,`SELECT 1 FROM fintrust.lending_application_states
    WHERE application_id=$1 AND handed_off_at IS NULL`,[id])) missing();
}

export function createApplicationReports(pool) {
  return {
    metadata(session,scope,id) {
      return transaction(pool,async db=>{
        const access = await reviewAccess(db,session,scope,id,{lock:true});
        await requireHandoff(db,scope,id);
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
        const access = await reviewAccess(db,session,scope,id);
        await requireHandoff(db,scope,id);
        const row = await first(db,`SELECT
          CASE WHEN $3 THEN coalesce(p.lender_pdf_bytes,p.pdf_bytes) ELSE p.pdf_bytes END AS pdf_bytes,
          CASE WHEN $3 THEN coalesce(p.lender_pdf_checksum,p.pdf_checksum) ELSE p.pdf_checksum END AS pdf_checksum,
          p.version_no,p.generated_at,p.operator_pdf_bytes,li.facts,li.narrative
          FROM fintrust.report_pdf_versions p
          LEFT JOIN fintrust.lending_report_inputs li ON li.application_id=p.application_id
          WHERE p.application_id=$1 AND p.id=$2`,[id,versionId,access.role==='LENDER_STAFF']);
        if (!row) missing();
        // Every version can use the pinned assessment, including PDFs issued before the lender report fix.
        if (scope === 'lender' && access.role !== 'LENDER_STAFF' && row.narrative) {
          const pdfBytes = row.operator_pdf_bytes ?? renderLendingReport({assessment:row.facts,narrative:row.narrative,audience:'LENDER',
            applicationId:id.toLowerCase(),versionNumber:row.version_no,generatedAt:row.generated_at});
          return {version_no:row.version_no,pdf_bytes:pdfBytes,pdf_checksum:digest(pdfBytes)};
        }
        return row;
      });
    },

    confirm(session,scope,id,versionId) {
      if (!uuid(versionId)) missing();
      return transaction(pool,async db=>{
        const access = await reviewAccess(db,session,scope,id,{lock:true});
        await requireHandoff(db,scope,id);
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

    async reissue(session,id,key) {
      requireKey(key);
      let narrative = null;
      if (process.env.FINTRUST_OLLAMA_ENABLED==='1') {
        const content = await transaction(pool,async db=>{
          await reviewAccess(db,session,'admin',id);
          return first(db,`SELECT li.facts, ai.status AS ai_status, ai.narrative FROM fintrust.lending_report_inputs li
            JOIN fintrust.lending_application_states s USING(application_id)
            LEFT JOIN fintrust.lending_assessment_ai_jobs ai USING(application_id)
            WHERE li.application_id=$1 AND s.status='WAITING_FINTRUST_ADMIN'`,[id]);
        });
        narrative = content?.narrative ?? null;
        // Retain the explicit reissue path for reports issued before jobs were introduced.
        if (!content?.ai_status && content?.facts.rulesVersion) narrative = await enhanceAssessment(content.facts);
      }
      return transaction(pool,async db=>{
        const access = await reviewAccess(db,session,'admin',id,{lock:true});
        return idempotent(db,{actor:access.actorId,scope:access.applicationId,operation:'report.reissue',key,input:[]},async()=>{
          const row = await first(db,applicationQuery+' WHERE a.id=$1',[id]);
          if (row.status !== 'WAITING_FINTRUST_ADMIN') state('Chỉ phát bản mới khi đang chờ FinTrust xét duyệt.');
          const report = await reportRow(db,id);
          const prior = await currentPdf(db,id);
          const pdf = report.narrative ? await issueLendingPdf(db,id,report.id,prior,narrative)
            : await issuePdf(db,applicationDto(row),report.id,prior,access.actorId);
          if (report.narrative) {
            await audit(db,access.actorId,row.organization_id,'REPORT_PDF_ISSUED',pdf.id);
            await notifyLendingReport(db,id,'ADMIN');
          }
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
