import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MonitorUp } from 'lucide-react';
import { WorkflowVisualizer } from '../workflow/WorkflowVisualizer';
import type { AssessmentEvent } from '../../../types/assessmentRemake';
import { readStoredAuthToken } from '../../../services/v2SessionCache';
import './admin-demo-preview.css';

type PreviewEvent = AssessmentEvent & { applicationId: string; packageName: string; submitted: boolean };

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
  const phase = String(payload.phase ?? (eventId ? eventName ?? '' : 'SUBMITTED'));
  return {
    id, applicationId, phase,
    status: String(payload.workflowStatus ?? payload.status ?? data.workflowStatus ?? phase),
    occurredAt: typeof payload.occurredAt === 'string' ? payload.occurredAt : typeof timestamp === 'string' && timestamp ? timestamp : null,
    submitted: phase === 'SUBMITTED',
    packageName: String(payload.packageName ?? (payload.package as { name?: string } | undefined)?.name ?? data.packageName ?? ''),
  };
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

export function AdminDemoPreview({ authMode }: { authMode: 'api' | 'fixture' }) {
  const [enabled, setEnabled] = useState(() => globalThis.localStorage?.getItem(preferenceKey) !== 'off');
  const [applications, setApplications] = useState<PreviewEvent[][]>([]);
  const [current, setCurrent] = useState<string | null>(null);
  const dismissed = useRef(new Set<string>());

  const receive = useCallback((event: PreviewEvent) => {
    setApplications(items => {
      const index = items.findIndex(history => history[0].applicationId === event.applicationId);
      if (index === -1) return event.submitted ? [...items, [event]].slice(-30) : items;
      if (items[index].some(row => row.id === event.id)) return items;
      return items.map((history,i) => i === index ? [...history,event].slice(-240) : history);
    });
  }, []);

  useEffect(() => {
    if (!enabled) return;
    if (authMode === 'fixture') {
      const onFixture = (event: Event) => {
        const parsed = toPreviewEvent((event as CustomEvent).detail);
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

  const queued = applications.filter(history => !dismissed.current.has(history[0].applicationId));
  useEffect(() => {
    if (!current || !applications.some(history => history[0].applicationId === current)) {
      setCurrent(applications.find(history => !dismissed.current.has(history[0].applicationId))?.[0].applicationId ?? null);
    }
  }, [applications,current]);
  const events=applications.find(history=>history[0].applicationId===current);

  function toggle() {
    const next = !enabled;
    localStorage.setItem(preferenceKey, next ? 'on' : 'off');
    setEnabled(next);
    if (!next) {
      setCurrent(null);
      setApplications([]);
      dismissed.current.clear();
    }
  }

  return <>
    <button type="button" className="ft-acc-icon-btn" aria-label="Preview hồ sơ mới"
      aria-pressed={enabled} title={enabled ? 'Tắt preview tự động' : 'Bật preview tự động'} onClick={toggle}>
      <MonitorUp size={16} aria-hidden="true" />
    </button>
    {enabled && current && events && createPortal(
      <div className="ft-demo-preview-live ft-wf-overlay" aria-label="Preview hồ sơ mới">
        <WorkflowVisualizer key={current} applicationId={current} liveEvents={events} packageName={events[0].packageName}
          queued={Math.max(0,queued.length-1)} api={authMode==='api'} onClose={()=>{dismissed.current.add(current);setCurrent(null);}}/>
      </div>,
      document.body
    )}
  </>;
}
