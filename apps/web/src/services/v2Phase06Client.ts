import type { AuthV2TransportMode, V2ErrorCode, V2Result } from '../types/v2Auth';
import type {
  V2AdminDecisionAction,
  V2Application,
  V2BorrowerApplicationDetail,
  V2InboxItem,
  V2Report,
  V2ReportPdfPayload,
  V2ReportViewConfirmation,
  V2ReviewScope,
  V2SubmitApplicationInput,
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
    ): Promise<V2Result<V2Application>> {
      const { result } = await httpRequestV2<V2Application>(
        `/lender/applications/${encodeURIComponent(applicationId)}`,
        { method: 'GET', token: tokenOrEmpty() },
      );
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
    ): Promise<V2Result<V2Report>> {
      const prefix = scope === 'admin' ? '/admin' : '/lender';
      const { result } = await httpRequestV2<V2Report>(
        `${prefix}/applications/${encodeURIComponent(applicationId)}/report`,
        { method: 'GET', token: tokenOrEmpty() },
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
    async submitApplication(
      input: V2SubmitApplicationInput,
      idempotencyKey = makeIdempotencyKey('borrower-app'),
    ): Promise<V2Result<V2Application>> {
      const { result } = await httpRequestV2<V2Application>(
        '/borrower/applications',
        {
          method: 'POST',
          token: tokenOrEmpty(),
          idempotencyKey,
          body: {
            packageId: input.packageId,
            amountVnd: Math.round(input.amountVnd),
            termMonths: Math.round(input.termMonths),
          },
        },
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
    },
    lender: {
      listApplications: () => v2Phase06Fixture.listLenderApplications(),
      getApplication: (applicationId: string) =>
        v2Phase06Fixture.getLenderApplication(applicationId),
      decide: async (): Promise<V2Result<V2Application>> => ({
        ok: false,
        error: {
          code: 'PRECONDITION_FAILED',
          message: 'Dùng phiên kết nối API để xác nhận giải ngân.',
        },
      }),
      getReceipt: async () => ({
        ok: true as const,
        data: null as {
          reference: string;
          amountVnd: number;
          accountMask: string;
          confirmedAt?: string;
        } | null,
      }),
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
      submitApplication: (
        input: V2SubmitApplicationInput,
        _idempotencyKey?: string,
      ) => {
        void _idempotencyKey;
        return v2Phase06Fixture.submitBorrowerApplication(input);
      },
    },
    inbox: {
      list: () => v2Phase06Fixture.listInbox(),
      markRead: (inboxId: string) => v2Phase06Fixture.markInboxRead(inboxId),
    },
  };
}

export const v2Phase06Client = createV2Phase06Client();
