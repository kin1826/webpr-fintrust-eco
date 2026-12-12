import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, LoaderCircle, MonitorUp, Radio, X } from 'lucide-react';
import { readStoredAuthToken } from '../../../services/v2SessionCache';
import './admin-demo-preview.css';

type ConditionState = 'passed' | 'failed' | 'skipped' | 'pending' | 'error';
type PreviewEvent = {
  id: string;
  applicationId: string;
  packageName: string;
  status?: string;
  eventId?: string;
  submitted: boolean;
  processing?: boolean;
  technicalError?: string;
  checks?: Array<{ label: string; state: ConditionState; reason?: string }>;
};

const FIXTURE_EVENT = 'fintrust:demo-preview-application';
const preferenceKey = 'fintrust:admin-auto-preview';

function toPreviewEvent(raw: unknown, eventId?: string, eventName?: string): PreviewEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const wrapper = raw as Record<string, unknown>;
  const data = (wrapper.data && typeof wrapper.data === 'object'
    ? wrapper.data
    : wrapper) as Record<string, unknown>;
  const payload = (data.application && typeof data.application === 'object'
    ? data.application
    : data) as Record<string, unknown>;
  const adjudication = (data.adjudication && typeof data.adjudication === 'object'
    ? data.adjudication
    : payload.adjudication && typeof payload.adjudication === 'object'
      ? payload.adjudication
      : data) as Record<string, unknown>;
  const applicationId = String(payload.applicationId ?? payload.applicationCode ?? payload.id ?? payload.code ?? '');
  if (!applicationId) return null;
  const timestamp = payload.updatedAt ?? payload.submittedAt ?? data.updatedAt ?? '';
  const id = eventId ?? String(wrapper.eventId ?? data.eventId ?? `${applicationId}:${payload.status ?? adjudication.processingStatus ?? eventName ?? ''}:${timestamp}`);
  const rawChecks = adjudication.conditions ?? adjudication.checks ?? adjudication.criteria ?? data.conditions ?? data.checks;
  const reasonCodes = Array.isArray(adjudication.reasonCodes) ? adjudication.reasonCodes : [];
  const checksInput = Array.isArray(rawChecks) ? rawChecks : reasonCodes.map((code) => ({ code, status: 'FAIL' }));
  const checks = checksInput.flatMap((rawCheck, index) => {
    if (!rawCheck || typeof rawCheck !== 'object') return [];
    const check = rawCheck as Record<string, unknown>;
    const rawState = String(check.status ?? check.state ?? check.result ?? '').toUpperCase();
    const state: ConditionState = rawState === 'PASS' || rawState === 'PASSED' || rawState === 'OK' || rawState === 'TRUE'
      ? 'passed'
      : rawState === 'FAIL' || rawState === 'FAILED' || rawState === 'REJECTED' || rawState === 'FALSE'
        ? 'failed'
        : rawState === 'SKIPPED' || rawState === 'NOT_APPLICABLE' || rawState === 'NOT_REQUIRED'
          ? 'skipped'
          : rawState === 'ERROR' || rawState === 'TECHNICAL_ERROR' || rawState === 'UNAVAILABLE'
            ? 'error'
            : 'pending';
    return [{
      label: String(check.label ?? check.name ?? check.code ?? `Điều kiện ${index + 1}`),
      state,
      reason: typeof check.reason === 'string' ? check.reason : typeof check.message === 'string' ? check.message : undefined,
    }];
  });
  const liveProcessing = payload.phase === 'SUBMITTED' || payload.phase === 'EVALUATING' ? payload.status : undefined;
  const processingStatus = String(adjudication.processingStatus ?? data.processingStatus ?? liveProcessing ?? '').toUpperCase();
  const status = String(payload.workflowStatus ?? payload.status ?? data.workflowStatus ?? eventName ?? '');
  return {
    id,
    eventId,
    applicationId,
    submitted: payload.phase === 'SUBMITTED' || (data.phase == null && !eventId),
    packageName: String(payload.packageName ?? (payload.package as { name?: string } | undefined)?.name ?? data.packageName ?? 'Gói vay đang được cập nhật'),
    status: status ? workflowLabel(status) : undefined,
    processing: ['QUEUED', 'EVALUATING', 'ANALYZING', 'PROCESSING', 'REPORT_PENDING'].includes(processingStatus),
    technicalError: ['RPC_RETRY', 'DATA_REQUIRED', 'ERROR', 'FAILED', 'UNAVAILABLE'].includes(processingStatus)
      ? String(adjudication.errorMessage ?? adjudication.error ?? 'Lỗi kỹ thuật khi nhận kết quả thẩm định')
      : undefined,
    checks: checks.length > 0 ? checks : undefined,
  };
}

function workflowLabel(status: string): string {
  const labels: Record<string, string> = {
    ANALYZING: 'Đã nhận hồ sơ',
    EVALUATING: 'Smart Contract đang kiểm tra',
    CONTRACT_PASS: 'Smart Contract đã duyệt',
    CONTRACT_FAIL: 'Smart Contract chưa duyệt',
    FINTRUST_APPROVED: 'Admin FinTrust đã duyệt',
    ACCEPTED: 'Người vay đã xác nhận điều khoản',
    DATA_REQUIRED: 'Thiếu dữ liệu để xét duyệt',
    RPC_RETRY: 'Đang kết nối lại với Smart Contract',
    WAITING_FINTRUST_ADMIN: 'Chờ Admin tiếp nhận',
    PENDING_BANK_CONFIRMATION: 'Chờ ngân hàng xác nhận',
    AWAITING_TERMS_ACCEPTANCE: 'Chờ xác nhận điều khoản',
    PAYOUT_PENDING: 'Đang chờ giải ngân',
    PAYOUT_PROCESSING: 'Đang giải ngân',
    PAYOUT_UNKNOWN: 'Đang xác minh kết quả giải ngân',
    PAYOUT_FAILED: 'Giải ngân chưa thành công',
    DISBURSED: 'Đã giải ngân',
    SETTLED: 'Đã tất toán',
    APPROVED: 'Đã được duyệt',
    DECLINED: 'Không được duyệt',
    BANK_DECLINED: 'Ngân hàng từ chối',
    FINTRUST_DECLINED: 'FinTrust từ chối',
    TERMS_EXPIRED: 'Điều khoản đã hết hạn',
  };
  return labels[status.toUpperCase()] ?? status.replaceAll('_', ' ');
}

async function* streamEvents(signal: AbortSignal): AsyncGenerator<PreviewEvent> {
  let delayMs = 800;
  let cursor: string | undefined;
  const startedAt = Date.now();
  while (!signal.aborted) {
    const token = readStoredAuthToken()?.token;
    if (!token) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      continue;
    }
    try {
      const response = await fetch('/api/v2/admin/demo-preview/events?scope=preview', {
        method: 'GET',
        headers: { Accept: 'text/event-stream', Authorization: `Bearer ${token}`, ...(cursor ? { 'Last-Event-ID': cursor } : {}) },
        cache: 'no-store',
        signal,
      });
      if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
      delayMs = 800;
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let eventId: string | undefined;
      let eventName: string | undefined;
      let dataLines: string[] = [];
      while (!signal.aborted) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        let splitAt: number;
        while ((splitAt = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, splitAt).replace(/\r$/, '');
          buffer = buffer.slice(splitAt + 1);
          if (!line) {
            if (eventId) cursor = eventId;
            if (dataLines.length) {
              try {
                const payload = JSON.parse(dataLines.join('\n'));
                const occurredAt = Date.parse(payload?.occurredAt ?? '');
                const item = toPreviewEvent(payload, eventId, eventName);
                if (item && (!Number.isFinite(occurredAt) || occurredAt >= startedAt)) yield item;
              } catch { /* Ignore malformed or heartbeat frames. */ }
            }
            eventId = undefined;
            eventName = undefined;
            dataLines = [];
          } else if (line.startsWith('id:')) eventId = line.slice(3).trim();
          else if (line.startsWith('event:')) eventName = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
        }
      }
      if (!signal.aborted) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        delayMs = Math.min(delayMs * 2, 10000);
      }
    } catch {
      if (signal.aborted) return;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      delayMs = Math.min(delayMs * 2, 10000);
    }
  }
}

function PreviewCard({ event, queued, onClose }: {
  event: PreviewEvent | null;
  queued: number;
  onClose?: () => void;
}) {
  const [visibleChecks, setVisibleChecks] = useState(0);
  useEffect(() => {
    setVisibleChecks(0);
    if (!event?.checks?.length) return;
    const timer = window.setInterval(() => setVisibleChecks((n) => Math.min(n + 1, event.checks!.length)), 650);
    return () => window.clearInterval(timer);
  }, [event?.id, event?.checks]);

  return <section className="ft-demo-preview-card" aria-live="polite">
    <div className="ft-demo-preview-head">
      <span className="ft-demo-preview-brand"><span className="ft-demo-preview-mark">F</span> FinTrust</span>
      <span className="ft-demo-preview-mode"><Radio size={13} /> Preview trong trang</span>
      {onClose && <button className="ft-demo-preview-close" onClick={onClose} aria-label="Đóng cửa sổ trình chiếu"><X size={18} /></button>}
    </div>
    {event ? <>
      <div className="ft-demo-preview-eyebrow">HỒ SƠ MỚI</div>
      <h2 className="ft-demo-preview-code">{event.applicationId}</h2>
      <p className="ft-demo-preview-package">{event.packageName}</p>
      {event.processing ? <div className="ft-demo-preview-review"><LoaderCircle className="ft-demo-preview-spinner" size={17} /> Đang xét hồ sơ</div> : <div className="ft-demo-preview-status"><span className="ft-demo-preview-dot" /> {event.status || 'Đang chờ Admin tiếp nhận'}</div>}
      {event.technicalError && <div className="ft-demo-preview-technical-error" role="status">{event.technicalError}</div>}
      {event.checks && event.checks.length > 0 && <div className="ft-demo-preview-checks" aria-label="Kết quả từng điều kiện">
        {event.checks.slice(0, visibleChecks).map((check, index) => <div className={`ft-demo-preview-check is-${check.state}`} key={`${check.label}-${index}`}>
          <span className="ft-demo-preview-check-icon">{check.state === 'pending' ? <LoaderCircle className="ft-demo-preview-spinner" size={14} /> : check.state === 'skipped' ? '–' : check.state === 'error' ? '!' : check.state === 'passed' ? <Check size={14} /> : '×'}</span>
          <span className="ft-demo-preview-check-copy"><strong>{check.label}</strong>{check.reason && <small>{check.reason}</small>}</span>
          <span className="ft-demo-preview-check-state">{check.state === 'passed' ? 'Đạt' : check.state === 'failed' ? 'Không đạt' : check.state === 'skipped' ? 'Bỏ qua' : check.state === 'error' ? 'Lỗi kỹ thuật' : 'Chưa có kết quả'}</span>
        </div>)}
      </div>}
      {!event.processing && !event.technicalError && !event.checks && <div className="ft-demo-preview-no-result">Chưa có kết quả cho từng điều kiện.</div>}
    </> : <div className="ft-demo-preview-empty"><div className="ft-demo-preview-wave" /><h2>Đang chờ hồ sơ mới</h2><p>Hồ sơ sẽ tự xuất hiện tại đây khi được gửi.</p></div>}
    {queued > 0 && <div className="ft-demo-preview-queue">Còn {queued} hồ sơ trong hàng đợi</div>}
  </section>;
}

export function AdminDemoPreview({ authMode }: { authMode: 'api' | 'fixture' }) {
  const [enabled, setEnabled] = useState(() => localStorage.getItem(preferenceKey) !== 'off');
  const [queue, setQueue] = useState<PreviewEvent[]>([]);
  const [current, setCurrent] = useState<PreviewEvent | null>(null);
  const seen = useRef(new Set<string>());
  const followed = useRef(new Set<string>());
  const currentRef = useRef(current);
  currentRef.current = current;

  const receive = useCallback((event: PreviewEvent) => {
    if (seen.current.has(event.id)) return;
    seen.current.add(event.id);
    if (seen.current.size > 500) seen.current.delete(seen.current.values().next().value!);
    if (event.submitted) followed.current.add(event.applicationId);
    if (!followed.current.has(event.applicationId)) return;
    if (currentRef.current?.applicationId === event.applicationId) {
      setCurrent((active) => active ? { ...active, ...event, checks: event.checks ?? active.checks, processing: event.processing ?? false } : active);
      return;
    }
    setQueue((items) => {
      const existing = items.findIndex((item) => item.applicationId === event.applicationId);
      if (existing < 0) return event.submitted ? [...items, event].slice(-30) : items;
      const next = [...items];
      next[existing] = { ...next[existing], ...event, checks: event.checks ?? next[existing].checks, processing: event.processing ?? false };
      return next;
    });
  }, []);

  useEffect(() => {
    if (!enabled) return;
    if (authMode === 'fixture') {
      const onFixture = (event: Event) => {
        const detail = (event as CustomEvent).detail;
        const parsed = toPreviewEvent(detail);
        if (parsed) receive(parsed);
      };
      window.addEventListener(FIXTURE_EVENT, onFixture);
      return () => window.removeEventListener(FIXTURE_EVENT, onFixture);
    }
    const controller = new AbortController();
    void (async () => {
      for await (const event of streamEvents(controller.signal)) {
        if (!controller.signal.aborted) receive(event);
      }
    })();
    return () => controller.abort();
  }, [authMode, enabled, receive]);

  useEffect(() => {
    if (current || queue.length === 0) return;
    setCurrent(queue[0]);
    setQueue((items) => items.slice(1));
  }, [current, queue]);

  useEffect(() => {
    if (!current || current.processing) return;
    const duration = Math.max(5000, (current.checks?.length ?? 0) * 700 + 1800);
    const timer = window.setTimeout(() => setCurrent(null), duration);
    return () => window.clearTimeout(timer);
  }, [current]);

  function toggle() {
    const next = !enabled;
    localStorage.setItem(preferenceKey, next ? 'on' : 'off');
    setEnabled(next);
    if (!next) {
      setCurrent(null);
      setQueue([]);
      followed.current.clear();
    }
  }

  return <>
    <button type="button" className="ft-acc-icon-btn" aria-label="Preview hồ sơ mới"
      aria-pressed={enabled} title={enabled ? 'Tắt preview tự động' : 'Bật preview tự động'} onClick={toggle}>
      <MonitorUp size={16} aria-hidden="true" />
    </button>
    {enabled && current && createPortal(
      <div className="ft-demo-preview-live" aria-label="Preview hồ sơ mới">
        <PreviewCard event={current} queued={queue.length} onClose={() => setCurrent(null)} />
      </div>,
      document.body,
    )}
  </>;
}
