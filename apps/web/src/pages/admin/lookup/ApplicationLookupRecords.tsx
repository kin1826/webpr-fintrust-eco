import { useEffect, useState } from 'react';
import { useSession } from '../../../context/SessionContext';
import { adminLookupClient, type LookupRequest } from '../../../services/adminLookupClient';
import { LookupRequestDetail, LookupStatusBadge } from './LookupRequestDetail';

import { buildStellarExplorerUrl } from '../../../components/StellarProofSection';

export function ApplicationLookupRecords({ applicationId, pending, view = 'assessment' }: {
  applicationId: string;
  pending: boolean;
  view?: 'assessment' | 'proof' | 'history';
}) {
  const { authMode } = useSession();
  const [requests, setRequests] = useState<LookupRequest[]>([]);

  useEffect(() => {
    if (authMode !== 'api') return;
    const controller = new AbortController();
    let inFlight = false;
    async function refresh() {
      if (inFlight) return;
      inFlight = true;
      const response = await adminLookupClient.forApplication(applicationId, controller.signal);
      inFlight = false;
      if (!controller.signal.aborted) setRequests(response.ok ? response.data : []);
    }
    void refresh();
    const timer = pending ? window.setInterval(() => { if (!document.hidden) void refresh(); }, 5000) : undefined;
    return () => {
      controller.abort();
      if (timer !== undefined) window.clearInterval(timer);
    };
  }, [applicationId, authMode, pending]);

  if (authMode !== 'api' || !requests.length) return null;

  if (view === 'proof') {
    const rounds = requests.flatMap(request => request.rounds);
    if (!rounds.length) return null;
    return <section className="ft-card ft-card-pad ft-stack-sm">
      <h3>Bằng chứng hai vòng xét duyệt</h3>
      <ul>{rounds.map(round => {
        const link = round.proofNetwork === 'testnet' && round.proofTxHash
          ? buildStellarExplorerUrl({ network: 'testnet', status: 'CONFIRMED', txHash: round.proofTxHash }) : null;
        return <li key={round.round}>
          Vòng {round.round} · Bản chụp {round.snapshotRevision}{' · '}
          {link ? <a href={link} target="_blank" rel="noreferrer">Xem Stellar Testnet</a>
            : round.proofNetwork === 'mock' ? 'Đã ghi bằng chứng mô phỏng' : 'Chưa có bằng chứng Testnet xác nhận'}
        </li>;
      })}</ul>
    </section>;
  }

  if (view === 'history') {
    const records = requests.flatMap(request => request.history ?? []);
    if (!records.length) return null;
    return <section className="ft-card ft-card-pad ft-stack-sm">
      <h3>Lịch sử tra cứu</h3>
      <ol>{records.map((event, index) => <li key={index}>
        <LookupStatusBadge status={event.status} />{' '}
        <time dateTime={event.occurredAt}>{new Date(event.occurredAt).toLocaleString('vi-VN')}</time>
        {event.reason && <p>{event.reason}</p>}
      </li>)}</ol>
    </section>;
  }

  return <section className="ft-stack-sm" aria-label="Tra cứu và xét duyệt lại">
    <h3>Tra cứu &amp; Xác minh</h3>
    {requests.map(request => <LookupRequestDetail key={request.id} request={request} showApplication={false} />)}
  </section>;
}
