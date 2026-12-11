import type { AuthV2TransportMode, V2ErrorCode, V2Result } from '../types/v2Auth';
import type {
  V2AdminDecisionAction,
  V2Application,
  V2BorrowerApplicationDetail,
  V2InboxItem,
  V2LenderAnalysisNotice,
  V2LoanApplicationPdfPayload,
  V2Report,
  V2ReportPdfPayload,
  V2ReportViewConfirmation,
  V2ReviewScope,
} from '../types/v2Phase06';
import { getAuthV2Mode, httpRequestV2 } from './v2AuthClient';
import { v2Phase06Fixture } from './v2Phase06Fixture';
import { readStoredAuthToken } from './v2SessionCache';

function tokenOrEmpty(): string | undefined {
  return readStoredAuthToken()?.token;
}

function makeIdempotencyKey(prefix: string): string {
  const rand =
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}-${rand}`;
}

function parseFilenameFromDisposition(
  header: string | null,
  fallback: string,
): string {
  if (!header) return fallback;
  const match = /filename\*?=(?:UTF-8'')?["']?([^"';\n]+)["']?/i.exec(header);
  return match?.[1] ? decodeURIComponent(match[1]) : fallback;
}

function normalizePdfRequestUrl(pdfPath: string, download: boolean): string {
  const base = pdfPath.startsWith('/api/v2/')
    ? pdfPath
    : pdfPath.startsWith('/')
      ? `/api/v2${pdfPath}`
      : `/api/v2/${pdfPath}`;
  if (!download) return base;
  return base.includes('?') ? `${base}&download=true` : `${base}?download=true`;
}

export const v2HttpPhase06Client = {
  admin: {
    async listReviewQueue(): Promise<V2Result<V2Application[]>> {
      const { result } = await httpRequestV2<V2Application[]>(
        '/admin/review-queue',
        { method: 'GET', token: tokenOrEmpty() },
      );
      return result;
    },
    async getApplication(
      applicationId: string,
    ): Promise<V2Result<V2Application>> {
      const { result } = await httpRequestV2<V2Application>(
        `/admin/applications/${encodeURIComponent(applicationId)}`,
        { method: 'GET', token: tokenOrEmpty() },
      );
      return result;
    },
    async issueNewReportVersion(
      applicationId: string,
      idempotencyKey = makeIdempotencyKey('report-ver'),
    ): Promise<V2Result<V2Report>> {
      const { result } = await httpRequestV2<V2Report>(
        `/admin/applications/${encodeURIComponent(applicationId)}/report/versions`,
        {
          method: 'POST',
          token: tokenOrEmpty(),
          idempotencyKey,
        },
      );
      return result;
    },
    async submitDecision(
      applicationId: string,
      input: {
        decision: V2AdminDecisionAction;
        reason: string;
        reportVersionId: string;
      },
      idempotencyKey = makeIdempotencyKey('admin-dec'),
    ): Promise<V2Result<V2Application>> {
      const { result } = await httpRequestV2<V2Application>(
        `/admin/applications/${encodeURIComponent(applicationId)}/decision`,
        {
          method: 'POST',
          token: tokenOrEmpty(),
          idempotencyKey,
          body: {
            decision: input.decision,
            reason: input.reason.trim(),
            reportVersionId: input.reportVersionId,
          },
        },
      );
      return result;
    },
    async reconcilePayout(
      applicationId: string,
      idempotencyKey = makeIdempotencyKey('reconcile'),
    ): Promise<V2Result<V2Application>> {
      const { result } = await httpRequestV2<V2Application>(
        `/admin/applications/${encodeURIComponent(applicationId)}/payout/reconcile`,
        {
          method: 'POST',
          token: tokenOrEmpty(),
          idempotencyKey,
        },
      );
      return result;
    },
  },
  lender: {
    async listApplications(): Promise<V2Result<V2Application[]>> {
      const { result } = await httpRequestV2<V2Application[]>(
        '/lender/applications',
        { method: 'GET', token: tokenOrEmpty() },
      );
      return result;
    },
    async getApplication(
      applicationId: string,
    ): Promise<V2Result<V2Application | V2LenderAnalysisNotice>> {
      const { result } = await httpRequestV2<
        V2Application | V2LenderAnalysisNotice
      >(`/lender/applications/${encodeURIComponent(applicationId)}`, {
        method: 'GET',
        token: tokenOrEmpty(),
      });
      return result;
    },
    async decide(
      applicationId: string,
      input: {
        decision: 'AGREE' | 'DECLINE';
        reason: string;
        reportVersionId: string;
      },
      idempotencyKey = makeIdempotencyKey('bank-dec'),
    ): Promise<V2Result<V2Application>> {
      const { result } = await httpRequestV2<V2Application>(
        `/lender/applications/${encodeURIComponent(applicationId)}/decision`,
        {
          method: 'POST',
          token: tokenOrEmpty(),
          idempotencyKey,
          body: {
            decision: input.decision,
            reason: input.reason.trim(),
            reportVersionId: input.reportVersionId,
          },
        },
      );
      return result;
    },
    async getReceipt(applicationId: string): Promise<
      V2Result<{
        reference: string;
        amountVnd: number;
        accountMask: string;
        confirmedAt?: string;
      } | null>
    > {
      const { result } = await httpRequestV2<{
        reference: string;
        amountVnd: number;
        accountMask: string;
        confirmedAt?: string;
      } | null>(
        `/lender/applications/${encodeURIComponent(applicationId)}/receipt`,
        { method: 'GET', token: tokenOrEmpty() },
      );
      return result;
    },
    async assignStaff(
      applicationId: string,
      memberId: string | null,
    ): Promise<V2Result<V2Application>> {
      const { result } = await httpRequestV2<V2Application>(
        `/lender/applications/${encodeURIComponent(applicationId)}/assignment`,
        {
          method: 'PUT',
          token: tokenOrEmpty(),
          body: { memberId },
        },
      );
      return result;
    },
  },
  reports: {
    async getReport(
      scope: V2ReviewScope,
      applicationId: string,
      signal?: AbortSignal,
    ): Promise<V2Result<V2Report>> {
      const prefix = scope === 'admin' ? '/admin' : '/lender';
      const { result } = await httpRequestV2<V2Report>(
        `${prefix}/applications/${encodeURIComponent(applicationId)}/report`,
        { method: 'GET', token: tokenOrEmpty(), signal },
      );
      return result;
    },
    async fetchPdfByPath(
      pdfPath: string,
      options: {
        download?: boolean;
        pdfVersionId?: string;
        pdfVersion?: number;
      } = {},
    ): Promise<V2Result<V2ReportPdfPayload>> {
      const url = normalizePdfRequestUrl(pdfPath, Boolean(options.download));
      const token = tokenOrEmpty();
      const headers = new Headers({
        Accept: 'application/pdf, application/json',
      });
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }

      try {
        const response = await fetch(url, {
          method: 'GET',
          headers,
          cache: 'no-store',
        });
        if (!response.ok) {
          let message = 'Không thể tải tệp PDF báo cáo từ máy chủ.';
          let code: V2ErrorCode =
            response.status === 401
              ? 'UNAUTHENTICATED'
              : response.status === 403
                ? 'FORBIDDEN'
                : response.status === 404
                  ? 'NOT_FOUND'
                  : 'TEMPORARILY_UNAVAILABLE';
          try {
            const errJson = (await response.json()) as {
              error?: { code?: V2ErrorCode; message?: string };
            };
            if (errJson?.error?.message) message = errJson.error.message;
            if (errJson?.error?.code) code = errJson.error.code;
          } catch {
            // Non-JSON error body
          }
          return { ok: false, error: { code, message } };
        }

        const contentType =
          response.headers.get('content-type') ?? 'application/pdf';
        const blob = await response.blob();
        const fallbackName = `fintrust-report-v${options.pdfVersion ?? 1}.pdf`;
        const filename = parseFilenameFromDisposition(
          response.headers.get('content-disposition'),
          fallbackName,
        );
        return {
          ok: true,
          data: {
            blob,
            filename,
            pdfVersionId: options.pdfVersionId ?? '',
            pdfVersion: options.pdfVersion ?? 1,
            contentType,
          },
        };
      } catch {
        return {
          ok: false,
          error: {
            code: 'TEMPORARILY_UNAVAILABLE',
            message: 'Mất kết nối khi tải tệp PDF báo cáo. Vui lòng thử lại.',
          },
        };
      }
    },
    async markViewed(
      scope: V2ReviewScope,
      applicationId: string,
      versionId: string,
    ): Promise<V2Result<V2ReportViewConfirmation>> {
      const prefix = scope === 'admin' ? '/admin' : '/lender';
      const { result } = await httpRequestV2<V2ReportViewConfirmation>(
        `${prefix}/applications/${encodeURIComponent(applicationId)}/report/versions/${encodeURIComponent(versionId)}/viewed`,
        {
          method: 'PUT',
          token: tokenOrEmpty(),
        },
      );
      return result;
    },
  },
  borrower: {
    async listApplications(): Promise<V2Result<V2Application[]>> {
      const { result } = await httpRequestV2<V2Application[]>(
        '/borrower/applications',
        { method: 'GET', token: tokenOrEmpty() },
      );
      return result;
    },
    async getApplication(
      applicationId: string,
    ): Promise<V2Result<V2BorrowerApplicationDetail>> {
      const { result } = await httpRequestV2<V2BorrowerApplicationDetail>(
        `/borrower/applications/${encodeURIComponent(applicationId)}`,
        { method: 'GET', token: tokenOrEmpty() },
      );
      return result;
    },
  },
  inbox: {
    async list(): Promise<V2Result<V2InboxItem[]>> {
      const { result } = await httpRequestV2<V2InboxItem[]>('/inbox', {
        method: 'GET',
        token: tokenOrEmpty(),
      });
      return result;
    },
    async markRead(inboxId: string): Promise<V2Result<V2InboxItem>> {
      const { result } = await httpRequestV2<V2InboxItem>(
        `/inbox/${encodeURIComponent(inboxId)}/read`,
        { method: 'PUT', token: tokenOrEmpty() },
      );
      return result;
    },
  },
  loanApplications: {
    async fetchPdf(
      scope: V2ReviewScope,
      applicationId: string,
    ): Promise<V2Result<V2LoanApplicationPdfPayload>> {
      const headers = new Headers({
        Accept: 'application/pdf, application/json',
      });
      const token = tokenOrEmpty();
      if (token) headers.set('Authorization', `Bearer ${token}`);

      try {
        const response = await fetch(
          `/api/v2/${scope}/applications/${encodeURIComponent(applicationId)}/loan-application/pdf`,
          { method: 'GET', headers, cache: 'no-store' },
        );
        if (!response.ok) {
          let code: V2ErrorCode =
            response.status === 401
              ? 'UNAUTHENTICATED'
              : response.status === 403
                ? 'FORBIDDEN'
                : response.status === 404
                  ? 'NOT_FOUND'
                  : 'TEMPORARILY_UNAVAILABLE';
          let message =
            response.status === 404
              ? 'Không tìm thấy hồ sơ đề nghị vay trong phạm vi được cấp quyền.'
              : 'Không thể tải Hồ sơ đề nghị vay từ máy chủ.';
          try {
            const errJson = (await response.json()) as {
              error?: { code?: string; message?: string };
            };
            if (errJson?.error?.message) message = errJson.error.message;
            if (errJson?.error?.code) {
              code = errJson.error.code as V2ErrorCode;
            }
          } catch {
            // The API may return an empty or non-JSON error body.
          }
          return { ok: false, error: { code, message } };
        }

        const blob = await response.blob();
        return {
          ok: true,
          data: {
            blob,
            filename: parseFilenameFromDisposition(
              response.headers.get('content-disposition'),
              `fintrust-loan-application-${applicationId}.pdf`,
            ),
            contentType:
              response.headers.get('content-type') ?? 'application/pdf',
          },
        };
      } catch {
        return {
          ok: false,
          error: {
            code: 'TEMPORARILY_UNAVAILABLE',
            message:
              'Mất kết nối khi tải Hồ sơ đề nghị vay. Vui lòng thử lại.',
          },
        };
      }
    },
  },
};

export function createV2Phase06Client(
  mode: AuthV2TransportMode = getAuthV2Mode(),
) {
  if (mode === 'api') {
    return {
      mode,
      ...v2HttpPhase06Client,
    };
  }
  return {
    mode,
    admin: {
      listReviewQueue: () => v2Phase06Fixture.listAdminReviewQueue(),
      getApplication: (applicationId: string) =>
        v2Phase06Fixture.getAdminApplication(applicationId),
      issueNewReportVersion: (
        applicationId: string,
        idempotencyKey = makeIdempotencyKey('report-ver'),
      ) =>
        v2Phase06Fixture.issueNewReportVersion(applicationId, idempotencyKey),
      submitDecision: (
        applicationId: string,
        input: {
          decision: V2AdminDecisionAction;
          reason: string;
          reportVersionId: string;
        },
        idempotencyKey = makeIdempotencyKey('admin-dec'),
      ) =>
        v2Phase06Fixture.submitAdminDecision(
          applicationId,
          input,
          idempotencyKey,
        ),
      reconcilePayout: (
        applicationId: string,
        idempotencyKey = makeIdempotencyKey('reconcile'),
      ) => v2Phase06Fixture.reconcileAdminPayout(applicationId, idempotencyKey),
    },
    lender: {
      listApplications: () => v2Phase06Fixture.listLenderApplications(),
      getApplication: (applicationId: string) =>
        v2Phase06Fixture.getLenderApplication(applicationId),
      decide: (
        applicationId: string,
        input: {
          decision: 'AGREE' | 'DECLINE';
          reason: string;
          reportVersionId: string;
        },
        idempotencyKey = makeIdempotencyKey('bank-dec'),
      ) =>
        v2Phase06Fixture.submitLenderDecision(
          applicationId,
          input,
          idempotencyKey,
        ),
      getReceipt: (applicationId: string) =>
        v2Phase06Fixture.getLenderReceipt(applicationId),
      assignStaff: (applicationId: string, memberId: string | null) =>
        v2Phase06Fixture.assignLenderApplication(applicationId, memberId),
    },
    reports: {
      getReport: (scope: V2ReviewScope, applicationId: string) =>
        v2Phase06Fixture.getApplicationReport(scope, applicationId),
      fetchPdfByPath: (
        pdfPath: string,
        options?: {
          download?: boolean;
          pdfVersionId?: string;
          pdfVersion?: number;
        },
      ) =>
        v2Phase06Fixture.fetchReportPdfByPath(pdfPath, {
          download: options?.download,
        }),
      markViewed: (
        scope: V2ReviewScope,
        applicationId: string,
        versionId: string,
      ) =>
        v2Phase06Fixture.markReportVersionViewed(
          scope,
          applicationId,
          versionId,
        ),
    },
    borrower: {
      listApplications: () => v2Phase06Fixture.listBorrowerApplications(),
      getApplication: (applicationId: string) =>
        v2Phase06Fixture.getBorrowerApplication(applicationId),
    },
    inbox: {
      list: () => v2Phase06Fixture.listInbox(),
      markRead: (inboxId: string) => v2Phase06Fixture.markInboxRead(inboxId),
    },
    loanApplications: {
      fetchPdf: (scope: V2ReviewScope, applicationId: string) =>
        v2Phase06Fixture.fetchLoanApplicationPdf(scope, applicationId),
    },
  };
}

export const v2Phase06Client = createV2Phase06Client();
