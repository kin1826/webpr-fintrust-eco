import { httpRequestV2 } from './v2AuthClient';
import { readStoredAuthToken } from './v2SessionCache';

export const lookupScopes = {
  INCOME: 'Thu nhập',
  EXPENSES: 'Chi tiêu',
  SAVINGS: 'Tiết kiệm',
  RESERVE: 'Quỹ dự phòng',
  DEBT: 'Dư nợ',
  PAYMENT_HISTORY: 'Lịch sử trả nợ',
} as const;

type LookupScope = keyof typeof lookupScopes;

export interface LookupRound {
  round: 1 | 2;
  fts: number | null;
  outcome: string;
  snapshotRevision: number;
  proofTxHash?: string | null;
  proofNetwork?: string | null;
}

interface LookupObservations {
  income?: { monthlyIncomeVnd?: number | null; windowEndMonth?: string; monthlyIncomeHistoryVnd?: number[] };
  expenses?: { monthlyEssentialExpenseVnd?: number | null; windowEndMonth?: string; monthlyExpenseExcludingDebtVnd?: number | null };
  savings?: { availableVnd?: number | null; score?: number | null };
  reserve?: { availableVnd?: number | null; reserveBalanceVnd?: number | null; score?: number | null };
  debt?: { outstandingVnd?: number | null; monthlyObligationVnd?: number | null; remainingMonths?: number | null };
  paymentHistory?: { activeOverdueDays?: number | null; lateInstallments?: number | null };
}

export interface LookupRequest {
  id: string;
  applicationId: string | null;
  borrowerId: string;
  borrowerName: string;
  bankId: string | null;
  bankName: string | null;
  mode: 'AUTOMATIC' | 'MANUAL';
  status: string;
  scopes: string[];
  purpose: string;
  createdAt: string;
  expiresAt: string | null;
  consentStatus: string;
  reason: string | null;
  addedFields: string[];
  data?: LookupObservations | null;
  rounds: LookupRound[];
  history?: { status: string; occurredAt: string; reason?: string | null }[];
}

export interface LookupSource {
  borrowerId: string;
  borrowerName: string;
  banks: { id: string; name: string; supportsLookup: boolean }[];
}

interface CreateLookup {
  borrowerId: string;
  bankId: string;
  scopes: LookupScope[];
  purpose: string;
}

function searchPath(path: string, query: string) {
  return query ? path + '?' + new URLSearchParams({ q: query.trim() }) : path;
}

function token() {
  return readStoredAuthToken()?.token;
}

export const adminLookupClient = {
  async list(query = '', signal?: AbortSignal) {
    const { result } = await httpRequestV2<LookupRequest[]>(searchPath('/admin/lookup-requests', query), {
      token: token(), signal,
    });
    return result;
  },
  async sources(query: string, signal?: AbortSignal) {
    const { result } = await httpRequestV2<LookupSource[]>(searchPath('/admin/lookup-sources', query), {
      token: token(), signal,
    });
    return result;
  },
  async forApplication(id: string, signal?: AbortSignal) {
    const { result } = await httpRequestV2<LookupRequest[]>(
      '/admin/applications/' + encodeURIComponent(id) + '/lookup-requests', { token: token(), signal },
    );
    return result;
  },
  async create(body: CreateLookup, idempotencyKey: string) {
    const { result } = await httpRequestV2<LookupRequest>('/admin/lookup-requests', {
      method: 'POST', body, token: token(), idempotencyKey,
    });
    return result;
  },
};
