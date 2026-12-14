import type { AssessmentDetail, AssessmentListItem, AssessmentListPage } from '../types/assessmentRemake';
import type { V2Application } from '../types/v2Phase06';
import type { V2Result } from '../types/v2Auth';
import { normalizeVietnamese } from '../utils/format';
import { getAuthV2Mode, httpRequestV2 } from './v2AuthClient';
import { fetchExcelBinary } from './v2LendingDashboardClient';
import { v2Phase06Fixture } from './v2Phase06Fixture';
import { readStoredAuthToken } from './v2SessionCache';

const token = () => readStoredAuthToken()?.token;

export function listItemFromLegacy(app: V2Application & { submittedAt: string }): AssessmentListItem {
  const proofHash = app.blockchainProof?.txHash;
  let contractStatus = 'UNKNOWN';
  if (app.adjudication?.source === 'BACKEND_FLOOR') contractStatus = 'NOT_RUN';
  if (app.adjudication?.outcome === 'CONTRACT_PASS') contractStatus = 'PASS';
  if (app.adjudication?.outcome === 'CONTRACT_FAIL') contractStatus = 'FAIL';
  if (app.status === 'ANALYZING' || app.status === 'SUBMITTED') contractStatus = 'PENDING';
  return {
    id: app.id,
    submittedAt: app.submittedAt,
    updatedAt: app.updatedAt ?? null,
    status: app.status,
    borrower: { displayName: app.borrowerName ?? null },
    lender: { id: app.organizationId, name: app.organizationName ?? null },
    package: { name: app.packageName ?? null, version: app.packageVersionId },
    amountVnd: app.amountVnd,
    termMonths: app.termMonths,
    ftsAtSubmission: app.ftsFloorAssessment?.score ?? null,
    contract: {
      status: contractStatus,
      policyVersion: app.adjudication?.policyVersion ?? null,
      txHashShort: proofHash ? `${proofHash.slice(0, 8)}…${proofHash.slice(-6)}` : null,
    },
  };
}

export function filterFixtureApplications(apps: V2Application[], query: URLSearchParams): AssessmentListPage {
  const q = normalizeVietnamese(query.get('q') ?? '');
  const sort = query.get('sort') === 'oldest' ? 1 : -1;
  const from = query.get('from');
  const to = query.get('to');
  const cursor = query.get('cursor');
  const offset = cursor?.startsWith('preview-') ? Number(cursor.slice(8)) || 0 : 0;
  const limit = Number(query.get('limit')) || 20;
  const filtered = apps.filter((app): app is V2Application & { submittedAt: string } => {
    if (!app.submittedAt || app.status === 'DRAFT') return false;
    const localDay = new Date(Date.parse(app.submittedAt) + 7 * 3_600_000).toISOString().slice(0, 10);
    return (!q || normalizeVietnamese(`${app.id} ${app.borrowerName ?? ''}`).includes(q)) &&
      (!query.get('status') || query.get('status') === app.status) &&
      (!query.get('organizationId') || query.get('organizationId') === app.organizationId) &&
      (!query.get('mode') || query.get('mode') === app.disbursementMode) &&
      (!from || localDay >= from) && (!to || localDay <= to);
  }).sort((a, b) => sort * (a.submittedAt.localeCompare(b.submittedAt) || a.id.localeCompare(b.id)));
  const byStatus: Record<string, number> = {};
  for (const app of filtered) byStatus[app.status] = (byStatus[app.status] ?? 0) + 1;
  return {
    items: filtered.slice(offset, offset + limit).map(listItemFromLegacy),
    nextCursor: offset + limit < filtered.length ? `preview-${offset + limit}` : null,
    summary: { total: filtered.length, byStatus },
  };
}

export async function listAssessmentApplications(
  query: URLSearchParams,
  signal: AbortSignal,
): Promise<V2Result<AssessmentListPage>> {
  if (getAuthV2Mode() === 'api') {
    const { result } = await httpRequestV2<AssessmentListPage>(`/admin/applications?${query}`, {
      token: token(),
      signal,
    });
    return result;
  }
  const result = await v2Phase06Fixture.listAllAdminApplications();
  return result.ok ? { ok: true, data: filterFixtureApplications(result.data, query) } : result;
}

export function exportAssessmentApplications(query: URLSearchParams) {
  const filters = new URLSearchParams(query);
  filters.delete('cursor');
  filters.delete('limit');
  const suffix = filters.size ? `?${filters}` : '';
  return fetchExcelBinary(`/admin/applications.xlsx${suffix}`, 'fintrust-applications.xlsx');
}

export async function getAssessmentApplication(
  applicationId: string,
  signal: AbortSignal,
  includeWorkflow = false,
): Promise<V2Result<AssessmentDetail>> {
  if (getAuthV2Mode() === 'api') {
    const { result } = await httpRequestV2<AssessmentDetail>(
      `/admin/applications/${encodeURIComponent(applicationId)}${includeWorkflow ? '?workflow=1' : ''}`,
      { token: token(), signal },
    );
    return result;
  }
  return v2Phase06Fixture.getAdminApplication(applicationId);
}

export function subscribeAssessmentInvalidations(
  notify: (applicationId: string) => void,
  signal: AbortSignal,
  onConnection: (connected: boolean) => void = () => {},
) {
  if (getAuthV2Mode() !== 'api') return;
  let cursor: string | undefined;
  let next: ReturnType<typeof setTimeout>;
  signal.addEventListener('abort', () => clearTimeout(next), { once: true });
  async function connect() {
    const bearer = token();
    if (!bearer || signal.aborted) return;
    try {
      const response = await fetch('/api/v2/admin/demo-preview/events?scope=applications', {
        headers: {
          Accept: 'text/event-stream',
          Authorization: `Bearer ${bearer}`,
          ...(cursor ? { 'Last-Event-ID': cursor } : {}),
        },
        signal,
        cache: 'no-store',
      });
      if (response.status === 401 || response.status === 403 || response.status === 404) return;
      if (!response.ok || !response.body || !response.headers.get('content-type')?.includes('text/event-stream')) {
        throw new Error('Invalid application invalidation stream');
      }
      onConnection(true);
      const reader = response.body.getReader();
      try {
        const decoder = new TextDecoder();
        let buffer = '';
        let frame: string[] = [];
        while (!signal.aborted) {
          const chunk = await reader.read();
          if (chunk.done) break;
          buffer += decoder.decode(chunk.value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          for (const raw of lines) {
            const line = raw.replace(/\r$/, '');
            if (line) {
              frame.push(line);
              continue;
            }
            const current = frame;
            frame = [];
            if (!current.includes('event: invalidate')) continue;
            try {
              const payload = JSON.parse(current.filter((part) => part.startsWith('data:')).map((part) => part.slice(5)).join('\n')) as {
                applicationId?: unknown;
              };
              if (typeof payload.applicationId !== 'string') continue;
              cursor = current.find((part) => part.startsWith('id:'))?.slice(3).trim() || cursor;
              notify(payload.applicationId);
            } catch {
              // A malformed invalidation has no effect on the authoritative REST data.
            }
          }
        }
      } finally {
        reader.releaseLock();
      }
    } catch {
      // REST polling continues while the connection is unavailable.
    }
    if (!signal.aborted) {
      onConnection(false);
      next = setTimeout(connect, 3000);
    }
  }
  void connect();
}
