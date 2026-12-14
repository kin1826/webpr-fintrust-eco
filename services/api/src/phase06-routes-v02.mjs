import { createLendingLookup } from './lending-lookup.mjs';
import { adminAssessmentFeed } from './admin-assessment-feed.mjs';
import { loanProfilePdf } from './loan-profile.mjs';
import { createWizardDrafts } from './wizard-drafts.mjs';
import { createApplicationsService } from './applications-v02.mjs';
import { createApplicationReports } from './application-reports-v02.mjs';
import { createApplicationInbox } from './application-inbox-v02.mjs';

import { createDisbursementService } from './disbursements-v02.mjs';
import { createLendingLifecycle } from './lending-lifecycle.mjs';
import { createLendingDashboard } from './lending-dashboard.mjs';

const path = suffix => new RegExp('^'+suffix+'$');

export function createPhase06Routes(pool, auth, readJson, blockchain, lending = {}) {
  const apps = createApplicationsService(pool, blockchain);
  const reports = createApplicationReports(pool);
  const inbox = createApplicationInbox(pool);
  const payout = createDisbursementService(pool);
  const lifecycle = createLendingLifecycle(pool, lending);
  const dashboard = createLendingDashboard(pool);
  const drafts = createWizardDrafts(pool);
  const lookup = createLendingLookup(pool);
  const routes = [
    ['GET', '/admin/lookup-requests', (s,_,r,url)=>lookup.adminList(s,url.searchParams.get('q'))],
    ['GET', '/admin/lookup-sources', (s,_,r,url)=>lookup.adminSources(s,url.searchParams.get('q'))],
    ['POST', '/admin/lookup-requests', async (s,_,r)=>lookup.adminCreate(s,await readJson(r),r.headers['idempotency-key']),201],
    ['GET', '/borrower/lookup-requests', s=>lookup.borrowerList(s)],
    ['POST', path('/borrower/lookup-requests/([^/]+)/consent'), async (s,[id],r)=>lookup.consent(s,id,await readJson(r))],
    ['GET', path('/admin/applications/([^/]+)/lookup-requests'), (s,[id])=>lookup.adminList(s,null,id)],
    ['GET', path('/lender/package-wizard-drafts/([^/]+)'), (s,[id])=>drafts(s,'LENDER_PACKAGE',id)],
    ['PUT', path('/lender/package-wizard-drafts/([^/]+)'), async (s,[id],r)=>drafts(s,'LENDER_PACKAGE',id,await readJson(r))],
    ['GET', path('/borrower/application-wizard-drafts/([^/]+)'), (s,[id])=>drafts(s,'BORROWER_APPLICATION',id)],
    ['PUT', path('/borrower/application-wizard-drafts/([^/]+)'), async (s,[id],r)=>drafts(s,'BORROWER_APPLICATION',id,await readJson(r))],
    ['GET', '/borrower/applications', s=>apps.borrowerList(s)],
    ['GET', '/borrower/application-eligibility', (s,_,r,url)=>apps.eligibility(s,url.searchParams.get('packageVersionId'))],
    ['POST', '/borrower/applications', async (s,_,r)=>apps.submit(s,await readJson(r),r.headers['idempotency-key']),201],
    ['GET', path('/borrower/applications/([^/]+)'), (s,[id])=>apps.borrowerDetail(s,id)],
    ['GET', '/admin/review-queue', s=>apps.adminQueue(s)],
    ['GET', '/admin/applications', (s,_,r,url)=>adminAssessmentFeed(pool,s,url.searchParams)],
    ['GET', '/admin/applications.xlsx', (s,_,r,url)=>adminAssessmentFeed(pool,s,url.searchParams,{exportWorkbook:true}),200,'xlsx'],
    ['GET', path('/admin/applications/([^/]+)'), (s,[id],_,url)=>apps.adminDetail(s,id,url.searchParams.get('workflow')==='1')],
    ['GET', '/lender/applications', s=>apps.lenderList(s)],
    ['GET', path('/lender/applications/([^/]+)'), (s,[id])=>apps.lenderDetail(s,id)],
    ['PUT', path('/lender/applications/([^/]+)/assignment'), async (s,[id],r)=>apps.assign(s,id,await readJson(r))],
    ['POST', path('/admin/applications/([^/]+)/decision'), async (s,[id],r)=>apps.decide(s,id,await readJson(r),r.headers['idempotency-key'])],
    ['GET', path('/(borrower|admin|lender)/applications/([^/]+)/loan-application/pdf'), (s,[scope,id])=>loanProfilePdf(pool,s,scope,id),200,'pdf'],
    ['GET', path('/(admin|lender)/applications/([^/]+)/report'), (s,[scope,id])=>reports.metadata(s,scope,id)],
    ['POST', path('/admin/applications/([^/]+)/report/versions'), (s,[id],r)=>reports.reissue(s,id,r.headers['idempotency-key']),201],
    ['GET', path('/(admin|lender)/applications/([^/]+)/report/versions/([^/]+)/pdf'), (s,[scope,id,v])=>reports.binary(s,scope,id,v),200,'pdf'],
    ['PUT', path('/(admin|lender)/applications/([^/]+)/report/versions/([^/]+)/viewed'), (s,[scope,id,v])=>reports.confirm(s,scope,id,v)],
    ['POST', path('/lender/applications/([^/]+)/decision'), async (s,[id],r)=>lifecycle.bankDecide(s,id,await readJson(r),r.headers['idempotency-key'])],
    ['POST', path('/lender/applications/([^/]+)/bank-decision'), async (s,[id],r)=>lifecycle.bankDecide(s,id,await readJson(r),r.headers['idempotency-key'])],
    ['GET', path('/lender/applications/([^/]+)/receipt'), (s,[id])=>lifecycle.lenderReceipt(s,id)],
    ['GET', path('/borrower/applications/([^/]+)/terms'), (s,[id])=>lifecycle.terms(s,id)],
    ['POST', path('/borrower/applications/([^/]+)/terms/accept'), async (s,[id],r)=>lifecycle.accept(s,id,await readJson(r),r.headers['idempotency-key'])],
    ['GET', '/borrower/loans', s=>lifecycle.loans(s)],
    ['GET', path('/borrower/loans/([^/]+)'), (s,[id])=>lifecycle.loan(s,id)],
    ['GET', path('/borrower/loans/([^/]+)/installments'), (s,[id])=>lifecycle.installments(s,id)],
    ['POST', path('/borrower/loans/([^/]+)/installments/([^/]+)/payments'), async (s,[loanId,installmentId],r)=>lifecycle.pay(s,loanId,installmentId,await readJson(r),r.headers['idempotency-key'])],
    ['GET', path('/borrower/loans/([^/]+)/autopay'), (s,[id])=>lifecycle.autopay(s,id)],
    ['POST', path('/borrower/loans/([^/]+)/autopay'), async (s,[id],r)=>lifecycle.enableAutopay(s,id,await readJson(r),r.headers['idempotency-key'])],
    ['POST', path('/borrower/loans/([^/]+)/autopay/cancel'), (s,[id])=>lifecycle.cancelAutopay(s,id)],
    ['GET', '/borrower/disbursement-summary', s=>payout.summary(s)],
    ['GET', '/borrower/disbursements/summary', s=>payout.summary(s)],
    ['GET', '/lender/dashboard', (s,_,r,url)=>dashboard.report(s,url.searchParams,false,'lender')],
    ['GET', '/lender/dashboard.xlsx', (s,_,r,url)=>dashboard.report(s,url.searchParams,true,'lender'),200,'xlsx'],
    ['GET', '/admin/dashboard', (s,_,r,url)=>dashboard.report(s,url.searchParams,false,'admin')],
    ['GET', '/admin/dashboard.xlsx', (s,_,r,url)=>dashboard.report(s,url.searchParams,true,'admin'),200,'xlsx'],
    ['POST', path('/admin/applications/([^/]+)/payout/reconcile'), (s,[id])=>lifecycle.reconcile(s,id)],
    ['POST', path('/admin/organizations/([^/]+)/lending-status'), async (s,[id],r)=>lifecycle.setOrganizationLendingStatus(s,id,await readJson(r))],
    ['GET', '/admin/demo/clock', s=>lifecycle.clock(s)],
    ['POST', '/admin/demo/clock', async (s,_,r)=>lifecycle.setClock(s,await readJson(r))],
    ['POST', '/admin/demo/jobs', async (s,_,r)=>lifecycle.runJobs(s,await readJson(r))],
    ['GET', '/inbox', s=>inbox.list(s)],
    ['PUT', path('/inbox/([^/]+)/read'), (s,[id])=>inbox.read(s,id)]
  ];
  return async (req,res,url,route,send) => {
    for (const [method,pattern,handler,status=200,format] of routes) {
      if (req.method !== method) continue;
      const matched = typeof pattern === 'string' ? (route === pattern ? [] : null) : route.match(pattern)?.slice(1);
      if (!matched) continue;
      const data = await handler(await auth.current(req),matched,req,url);
      if (format === 'pdf') {
        const disposition = url.searchParams.get('download') === 'true' ? 'attachment' : 'inline';
        const filename = `fintrust-${matched[1].toLowerCase()}-v${data.version_no}.pdf`;
        res.writeHead(200,{
          'Content-Type':'application/pdf',
          'Content-Disposition':`${disposition}; filename="${filename}"`,
          'Content-Length':data.pdf_bytes.length,
          'Cache-Control':'private, no-store',
          'X-Content-Type-Options':'nosniff',
          ETag:`"${data.pdf_checksum.toString('hex')}"`
        });
        res.end(data.pdf_bytes);
      } else if (format === 'xlsx') {
        res.writeHead(200,{
          'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition':`attachment; filename="${data.filename}"`,
          'Content-Length':data.bytes.length,
          'Cache-Control':'private, no-store',
          'X-Content-Type-Options':'nosniff'
        });
        res.end(data.bytes);
      } else {
        send(res,status,{ok:true,data});
      }
      return true;
    }
    return false;
  };
}
