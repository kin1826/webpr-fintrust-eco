import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { adminLookupClient, type LookupRequest } from '../../../../services/adminLookupClient';
import { LookupRequestDetail } from '../LookupRequestDetail';

const request: LookupRequest = {
  id: 'lookup-1', applicationId: 'app-1', borrowerId: 'user-1', borrowerName: 'Nguyễn An',
  bankId: 'bank-1', bankName: 'Hải Đăng', status: 'COMPLETED', mode: 'AUTOMATIC',
  expiresAt: null, createdAt: '2026-12-13T10:00:00.000Z',
  scopes: ['DEBT'], purpose: 'Xác minh hồ sơ', consentStatus: 'GRANTED',
  reason: null, addedFields: ['debt'],
  data: { debt: { outstandingVnd: 0, monthlyObligationVnd: 0, remainingMonths: 0 } },
  rounds: [
    { round: 1, fts: 78, outcome: 'PASS', snapshotRevision: 10, proofTxHash: 'a'.repeat(64), proofNetwork: 'testnet' },
    { round: 2, fts: 66, outcome: 'FAIL', snapshotRevision: 11, proofTxHash: 'javascript:alert(1)', proofNetwork: 'testnet' },
  ],
  history: [{ status: 'COMPLETED', occurredAt: '2026-12-13T10:02:00.000Z' }],
};

afterEach(() => vi.unstubAllGlobals());

describe('Admin lookup', () => {
  it('uses admin API paths, authorization, and the caller idempotency key', async () => {
    vi.stubGlobal('sessionStorage', { getItem: (key: string) => key === 'fintrust.v2.auth.token' ? 'admin-token' : null });
    const fetch = vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ ok: true, data: [] }))));
    vi.stubGlobal('fetch', fetch);
    await adminLookupClient.list('Nguyễn & An');
    await adminLookupClient.sources('app/one');
    await adminLookupClient.forApplication('app/one');
    await adminLookupClient.create({ borrowerId: 'user-1', bankId: 'bank-1', scopes: ['DEBT'], purpose: 'Xác minh dư nợ' }, 'key-1');

    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      '/api/v2/admin/lookup-requests?q=Nguy%E1%BB%85n+%26+An',
      '/api/v2/admin/lookup-sources?q=app%2Fone',
      '/api/v2/admin/applications/app%2Fone/lookup-requests',
      '/api/v2/admin/lookup-requests',
    ]);
    const options = fetch.mock.calls[3][1];
    expect(options.method).toBe('POST');
    expect(options.headers.get('Authorization')).toBe('Bearer admin-token');
    expect(options.headers.get('Idempotency-Key')).toBe('key-1');
    expect(JSON.parse(options.body)).toEqual({
      borrowerId: 'user-1', bankId: 'bank-1', scopes: ['DEBT'], purpose: 'Xác minh dư nợ',
    });
  });

  it('shows both rounds, a real zero, and only a valid Stellar proof link', () => {
    const result = renderToStaticMarkup(<MemoryRouter><LookupRequestDetail request={request} /></MemoryRouter>);
    expect(result).toContain('78/100 FTS');
    expect(result).toContain('66/100 FTS');
    expect(result).toContain('FTS giảm 12 điểm');
    expect(result).toContain('0 tháng');
    expect(result).toContain('https://stellar.expert/explorer/testnet/tx/' + 'a'.repeat(64));
    expect(result).not.toContain('javascript:alert');
    expect(result).toContain('/admin/applications/app-1');
    expect(result).toContain('Lịch sử xử lý');
  });
});
