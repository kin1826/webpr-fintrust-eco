import { createApplicationsService } from './applications-v02.mjs';
import { createApplicationReports } from './application-reports-v02.mjs';
import { createApplicationInbox } from './application-inbox-v02.mjs';

import { createDisbursementService } from './disbursements-v02.mjs';

const path = suffix => new RegExp('^'+suffix+'$');

export function createPhase06Routes(pool, auth, readJson, blockchain) {
  const apps = createApplicationsService(pool, blockchain);
  const reports = createApplicationReports(pool);
  const inbox = createApplicationInbox(pool);
  const payout = createDisbursementService(pool);
  const routes = [
    ['GET', '/borrower/applications', s=>apps.borrowerList(s)],
    ['GET', '/borrower/application-eligibility', (s,_,r,url)=>apps.eligibility(s,url.searchParams.get('packageVersionId'))],
    ['POST', '/borrower/applications', async (s,_,r)=>apps.submit(s,await readJson(r),r.headers['idempotency-key']),201],
    ['GET', path('/borrower/applications/([^/]+)'), (s,[id])=>apps.borrowerDetail(s,id)],
    ['GET', '/admin/review-queue', s=>apps.adminQueue(s)],
    ['GET', path('/admin/applications/([^/]+)'), (s,[id])=>apps.adminDetail(s,id)],
    ['GET', '/lender/applications', s=>apps.lenderList(s)],
    ['GET', path('/lender/applications/([^/]+)'), (s,[id])=>apps.lenderDetail(s,id)],
    ['PUT', path('/lender/applications/([^/]+)/assignment'), async (s,[id],r)=>apps.assign(s,id,await readJson(r))],
    ['POST', path('/admin/applications/([^/]+)/decision'), async (s,[id],r)=>apps.decide(s,id,await readJson(r),r.headers['idempotency-key'])],
    ['GET', path('/(admin|lender)/applications/([^/]+)/report'), (s,[scope,id])=>reports.metadata(s,scope,id)],
    ['POST', path('/admin/applications/([^/]+)/report/versions'), (s,[id],r)=>reports.reissue(s,id,r.headers['idempotency-key']),201],
    ['GET', path('/(admin|lender)/applications/([^/]+)/report/versions/([^/]+)/pdf'), (s,[scope,id,v])=>reports.binary(s,scope,id,v),200,'pdf'],
    ['PUT', path('/(admin|lender)/applications/([^/]+)/report/versions/([^/]+)/viewed'), (s,[scope,id,v])=>reports.confirm(s,scope,id,v)],
    ['POST', path('/lender/applications/([^/]+)/decision'), async (s,[id],r)=>payout.decide(s,id,await readJson(r),r.headers['idempotency-key'])],
    ['POST', path('/lender/applications/([^/]+)/bank-decision'), async (s,[id],r)=>payout.decide(s,id,await readJson(r),r.headers['idempotency-key'])],
    ['GET', path('/lender/applications/([^/]+)/receipt'), (s,[id])=>payout.lenderReceipt(s,id)],
    ['GET', path('/borrower/applications/([^/]+)/terms'), (s,[id])=>payout.terms(s,id)],
    ['POST', path('/borrower/applications/([^/]+)/terms/accept'), async (s,[id],r)=>payout.accept(s,id,await readJson(r),r.headers['idempotency-key'])],
    ['GET', '/borrower/disbursement-summary', s=>payout.summary(s)],
    ['GET', '/borrower/disbursements/summary', s=>payout.summary(s)],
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
      } else {
        send(res,status,{ok:true,data});
      }
      return true;
    }
    return false;
  };
}
