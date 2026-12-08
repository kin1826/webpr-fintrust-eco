import { spawn, spawnSync } from 'node:child_process';
import { access, mkdir, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises';
import { accessSync, constants } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_RUN_ID = 'fintrust-full-demo-01';
export const DEFAULT_BASELINE = 'c76c815';
export const DEFAULT_CONTRACT_VERSION = 'full-loan-demo-v1';
export const PHASE_RE = /^(?:BE-(?:00|0[1-9]|1[0-2])|BC-0[1-6]|WEB-(?:00|0[1-9]|1[0-5])(?:-(?:0[1-9]|1[0-5]))?|IOS-(?:00|0[1-9]|1[0-5])(?:-(?:0[1-9]|1[0-5]))?|PHASE-(?:0[1-9]|1[0-5]))$/;
const EVENT_STATES = new Set(['BLOCKED', 'READY', 'ACK', 'WAITING', 'DONE', 'NEEDS_REVIEW']);
const WORKERS = new Set(['codex', 'backend', 'blockchain', 'web', 'ios', 'leader', 'watcher', 'all']);
const WORKER_ALIASES = { backend: 'codex' };
const MARKER_START = '<!-- fintrust-full-demo-01:watcher:start -->';
const MARKER_END = '<!-- fintrust-full-demo-01:watcher:end -->';

const normalizeWorker = (worker) => WORKER_ALIASES[worker] || worker;
const sha = (input) => createHash('sha256').update(input).digest('hex').slice(0, 20);
const validToken = (value) => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._+-]{0,119}$/.test(value);

export function validateEvent(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, reason: 'event must be an object' };
  if (!validToken(raw.eventId) || !validToken(raw.runId) || !validToken(raw.contractVersion)) return { ok: false, reason: 'missing or invalid eventId, runId, or contractVersion' };
  const recipients = Array.isArray(raw.to) ? raw.to : [raw.to];
  if (!WORKERS.has(raw.from) || recipients.length === 0 || recipients.some((worker) => !WORKERS.has(worker))) return { ok: false, reason: 'invalid sender or recipient' };
  if (!PHASE_RE.test(raw.phase || '') || !EVENT_STATES.has(raw.state)) return { ok: false, reason: 'invalid phase or state' };
  if (raw.requires !== undefined && (!Array.isArray(raw.requires) || raw.requires.length > 15 || raw.requires.some((phase) => !PHASE_RE.test(typeof phase === 'string' ? phase : phase?.phase || '')))) {
    return { ok: false, reason: 'invalid dependency list' };
  }
  if (raw.reportPath !== undefined && (typeof raw.reportPath !== 'string' || path.isAbsolute(raw.reportPath) || raw.reportPath.split(/[\\/]/).includes('..'))) {
    return { ok: false, reason: 'reportPath must be relative and remain in its worktree' };
  }
  const normalizedRecipients = recipients.map(normalizeWorker);
  const to = normalizedRecipients.length > 1 ? 'all' : normalizedRecipients[0];
  return { ok: true, event: { ...raw, from: normalizeWorker(raw.from), to, requires: (raw.requires || []).map((item) => typeof item === 'string' ? item : item.phase) } };
}

function ownerOf(phase) {
  if (phase.startsWith('BE-')) return 'codex';
  if (phase.startsWith('BC-')) return 'blockchain';
  if (phase.startsWith('WEB-')) return 'web';
  if (phase.startsWith('IOS-')) return 'ios';
  return 'leader';
}

function deduplicateEvents(records, runId) {
  const eventIds = new Set();
  const events = [];
  for (const record of records) {
    const parsed = validateEvent(record.event);
    if (!parsed.ok || parsed.event.runId !== runId || eventIds.has(parsed.event.eventId)) continue;
    eventIds.add(parsed.event.eventId);
    events.push({ ...parsed.event, _mtime: record.mtime });
  }
  return events.sort((a, b) => (Date.parse(a.createdAt || '') || a._mtime) - (Date.parse(b.createdAt || '') || b._mtime));
}

export function dependenciesReady(blocked, events) {
  return blocked.requires.every((phase) => events.some((event) =>
    event.state === 'READY' && event.phase === phase && event.contractVersion === blocked.contractVersion &&
    event.from === ownerOf(phase) && (event.to === blocked.from || event.to === 'all' || event.to === 'leader')
  ));
}

function activeWorkers(events) {
  const active = new Set();
  for (const event of events) {
    if (event.state === 'ACK') active.add(event.from);
    if (['READY', 'WAITING', 'DONE', 'NEEDS_REVIEW'].includes(event.state) || (event.state === 'BLOCKED' && event.workerStatus === 'WAITING')) active.delete(event.from);
  }
  return active;
}

async function readEventRecords(eventsDir) {
  const names = (await readdir(eventsDir).catch(() => [])).filter((name) => name.endsWith('.json')).sort();
  const records = [];
  for (const name of names) {
    try {
      const filePath = path.join(eventsDir, name);
      const [event, fileStat] = await Promise.all([
        readFile(filePath, 'utf8').then(JSON.parse),
        stat(filePath)
      ]);
      records.push({ event, mtime: fileStat.mtimeMs });
    } catch {
      // Incomplete temp files and malformed input are ignored; events are append-only JSON.
    }
  }
  return records;
}

async function atomicWrite(filePath, content) {
  await mkdir(path.dirname(filePath), { recursive: true });
  const temp = filePath + '.' + process.pid + '.tmp';
  await writeFile(temp, content, 'utf8');
  await rename(temp, filePath);
}

async function writeWatcherEvent(eventsDir, event) {
  const fileName = event.eventId + '.json';
  const filePath = path.join(eventsDir, fileName);
  try { await access(filePath); return false; } catch { /* write new event */ }
  await atomicWrite(filePath, JSON.stringify(event, null, 2) + '\n');
  return true;
}

function fixedResumeMessage(event, baseline) {
  const requires = event.requires.join(', ') || '(none)';
  const checkpoint = event.reportPath || '(see run events and phase checkpoint)';
  return [
    `FinTrust run ${event.runId}: dependencies for ${event.phase} are READY at contract ${event.contractVersion}.`,
    `Required phases: ${requires}. Read checkpoint: ${checkpoint}.`,
    `Verify worktree and baseline ${baseline}, read the contract and run the listed smoke command.`,
    `Send one ACK event for this phase after verifying inputs. Continue only assigned scope; do not run hosted migrations or use real customer data.`
  ].join('\n');
}

function runAdapter(binary, args, cwd, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], shell: false });
    let output = '';
    const timer = setTimeout(() => child.kill('SIGTERM'), timeoutMs);
    child.stdout.on('data', (chunk) => { output += chunk.toString(); });
    child.stderr.on('data', (chunk) => { output += chunk.toString(); });
    child.on('error', (error) => { clearTimeout(timer); reject(error); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(output);
      else reject(new Error(`adapter exited ${code}: ${output.slice(-1000)}`));
    });
  });
}

function findExecutable(command) {
  if (command.includes(path.sep)) {
    try { accessSync(command, constants.X_OK); return command; } catch { return null; }
  }
  for (const directory of (process.env.PATH || '').split(path.delimiter)) {
    const candidate = path.join(directory, command);
    try { if (requireExecutable(candidate)) return candidate; } catch { /* try next PATH entry */ }
  }
  return null;
}

function requireExecutable(filePath) {
  try { accessSync(filePath, constants.X_OK); return true; } catch { return false; }
}

function probe(binary, args, requiredText) {
  if (!binary) return { cli: 'missing', syntax: 'unverified', reason: 'executable not found' };
  const result = spawnSync(binary, args, { encoding: 'utf8', timeout: 8000, shell: false });
  const help = String(result.stdout || '') + String(result.stderr || '');
  const syntaxOk = result.status === 0 && requiredText.every((needle) => help.includes(needle));
  return { cli: 'found', syntax: syntaxOk ? 'verified' : 'unverified', reason: syntaxOk ? null : `help probe failed (${result.status ?? result.error?.code ?? 'unknown'})` };
}

export function inspectAdapters(env = process.env) {
  const codexBin = findExecutable(env.FINTRUST_CODEX_BIN || 'codex');
  const agyBin = findExecutable(env.FINTRUST_AGY_BIN || 'agy');
  const codex = probe(codexBin, ['queue', '--help'], ['--thread', '--message', '--resume']);
  const agy = probe(agyBin, ['--help'], ['--conversation', '-p']);
  const codexSession = env.FINTRUST_CODEX_THREAD_ID || '';
  const webSession = env.FINTRUST_AGY_WEB_CONVERSATION_ID || '';
  const iosSession = env.FINTRUST_AGY_IOS_CONVERSATION_ID || '';
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const realEnabled = env.FINTRUST_ENABLE_REAL_RESUME === '1';
  const codexReady = codex.syntax === 'verified' && uuid.test(codexSession) && env.FINTRUST_CODEX_ADAPTER_VERIFIED === '1' && realEnabled;
  const webReady = agy.syntax === 'verified' && uuid.test(webSession) && env.FINTRUST_AGY_WEB_ADAPTER_VERIFIED === '1' && realEnabled;
  const iosReady = agy.syntax === 'verified' && uuid.test(iosSession) && env.FINTRUST_AGY_IOS_ADAPTER_VERIFIED === '1' && realEnabled;
  return {
    codex: { ...codex, session: codexSession ? 'configured' : 'missing', enabled: codexReady, reason: codexReady ? null : codex.reason || (codexSession ? 'real resume disabled until an explicit adapter verification is recorded' : 'no Codex thread ID for this worktree') },
    web: { ...agy, session: webSession ? 'configured' : 'missing', enabled: webReady, reason: webReady ? null : agy.reason || (webSession ? 'real resume disabled until an explicit adapter verification is recorded' : 'no Antigravity conversation ID for fintrust-worktree-gemini') },
    ios: { ...agy, session: iosSession ? 'configured' : 'missing', enabled: iosReady, reason: iosReady ? null : agy.reason || (iosSession ? 'real resume disabled until an explicit adapter verification is recorded' : 'no Antigravity conversation ID for fintrust-worktree-gemini-ios') },
    bins: { codex: codexBin, agy: agyBin }
  };
}

export function createAdapters({ readiness, env = process.env, workspaces = {} }) {
  const adapters = {};
  if (readiness.codex.enabled) adapters.codex = (event, message) => runAdapter(
    readiness.bins.codex,
    ['queue', '--thread', env.FINTRUST_CODEX_THREAD_ID, '--message', message, '--resume', '-C', workspaces.codex || ROOT],
    workspaces.codex || ROOT
  );
  if (readiness.web.enabled) adapters.web = (event, message) => runAdapter(
    readiness.bins.agy,
    ['-p', message, '--conversation', env.FINTRUST_AGY_WEB_CONVERSATION_ID],
    workspaces.web || path.resolve(ROOT, '../fintrust-worktree-gemini')
  );
  if (readiness.ios.enabled) adapters.ios = (event, message) => runAdapter(
    readiness.bins.agy,
    ['-p', message, '--conversation', env.FINTRUST_AGY_IOS_CONVERSATION_ID],
    workspaces.ios || path.resolve(ROOT, '../fintrust-worktree-gemini-ios')
  );
  return adapters;
}

export function createWatcher({ coordinationDir, runId = DEFAULT_RUN_ID, baseline = DEFAULT_BASELINE, contractVersion = DEFAULT_CONTRACT_VERSION, adapters = {}, readiness = {}, now = () => new Date().toISOString() }) {
  const eventsDir = path.join(coordinationDir, 'events');
  const stateDir = path.join(coordinationDir, '.watcher');
  const statePath = path.join(stateDir, `${runId}.json`);
  const deliveryIssues = [];

  async function loadState() {
    try {
      const parsed = JSON.parse(await readFile(statePath, 'utf8'));
      if (parsed.runId === runId && parsed.baseline === baseline) return parsed;
    } catch { /* first run */ }
    return { runId, baseline, deliveries: {}, reportedIssues: {}, updatedAt: now() };
  }

  async function persist(state) {
    state.updatedAt = now();
    await atomicWrite(statePath, JSON.stringify(state, null, 2) + '\n');
  }

  async function reportIssue(state, event, issueKey, reason) {
    if (state.reportedIssues[issueKey]) return;
    state.reportedIssues[issueKey] = true;
    const eventId = `watcher-${sha(`${runId}:${issueKey}`)}`;
    const notice = {
      eventId, runId, from: 'watcher', to: 'leader', phase: event?.phase || 'PHASE-01', state: 'NEEDS_REVIEW',
      contractVersion: event?.contractVersion || contractVersion, requires: event?.requires || [],
      reason, baseline, createdAt: now()
    };
    await writeWatcherEvent(eventsDir, notice);
    deliveryIssues.push({ eventId, reason });
  }

  async function updateMes(summary) {
    const mesPath = path.join(coordinationDir, 'mes.md');
    let source = '';
    try { source = await readFile(mesPath, 'utf8'); } catch { /* a local copy may not have a dashboard yet */ }
    const escaped = source.split(MARKER_START)[0].trimEnd();
    const tailIndex = source.indexOf(MARKER_END);
    const base = tailIndex >= 0 ? (escaped + source.slice(tailIndex + MARKER_END.length)).trimEnd() : escaped;
    const rows = ['codex', 'web', 'ios'].map((worker) => {
      const item = summary.adapters[worker];
      const checkpoint = summary.latest[worker];
      return `| ${worker} | ${checkpoint ? `${checkpoint.phase} ${checkpoint.state}` : 'not reported'} | ${item?.cli || 'missing'} | ${item?.session || 'missing'} | ${item?.enabled ? 'RESUME ENABLED' : 'OBSERVE ONLY'} | ${item?.reason || 'ready'} |`;
    });
    const block = [
      MARKER_START,
      `## Watcher — ${runId}`,
      '',
      `- Baseline: \`${baseline}\`; contract version: \`${contractVersion}\`.`,
      `- State: \`${summary.mode}\`; valid events: ${summary.validEventCount}; malformed/foreign events ignored: ${summary.ignoredEventCount}.`,
      '- Watcher only emits fixed messages and deduplicates by run/worker/phase/version. It never evaluates event-supplied shell commands.',
      '',
      '| Worker | Latest checkpoint | CLI | Session | Callback | Status |',
      '|---|---|---|---|---|---|',
      ...rows,
      MARKER_END
    ].join('\n');
    const merged = base ? `${base}\n\n${block}\n` : `${block}\n`;
    if (merged !== source) await atomicWrite(mesPath, merged);
  }

  async function poll() {
    await Promise.all([mkdir(eventsDir, { recursive: true }), mkdir(stateDir, { recursive: true })]);
    const state = await loadState();
    const records = await readEventRecords(eventsDir);
    const events = deduplicateEvents(records, runId);
    const knownEventIds = new Set(events.map((event) => event.eventId));
    const ignoredEventCount = records.length - knownEventIds.size;
    const busy = activeWorkers(events);
    for (const blocked of events.filter((event) => event.state === 'BLOCKED')) {
      if (!dependenciesReady(blocked, events) || busy.has(blocked.from)) continue;
      const key = `${runId}:${blocked.from}:${blocked.phase}:${blocked.contractVersion}`;
      const previous = state.deliveries[key];
      if (previous && !['WAITING_ADAPTER'].includes(previous.status)) continue;
      const adapter = adapters[blocked.from];
      if (typeof adapter !== 'function') {
        state.deliveries[key] = { status: 'WAITING_ADAPTER', phase: blocked.phase, worker: blocked.from, updatedAt: now() };
        await reportIssue(state, blocked, `adapter:${blocked.from}`, readiness[blocked.from]?.reason || `No verified resume adapter or session for ${blocked.from}; watcher remains in observer mode.`);
        continue;
      }
      state.deliveries[key] = { status: 'PREPARED', phase: blocked.phase, worker: blocked.from, updatedAt: now() };
      await persist(state);
      try {
        await adapter(blocked, fixedResumeMessage(blocked, baseline));
        state.deliveries[key] = { status: 'SENT', phase: blocked.phase, worker: blocked.from, updatedAt: now() };
      } catch (error) {
        state.deliveries[key] = { status: 'NEEDS_REVIEW', phase: blocked.phase, worker: blocked.from, updatedAt: now(), error: String(error.message || error).slice(0, 600) };
        await reportIssue(state, blocked, `send:${blocked.from}:${blocked.phase}:${blocked.contractVersion}`, `Resume callback failed: ${String(error.message || error).slice(0, 500)}`);
      }
      await persist(state);
    }
    const latest = {};
    for (const event of events) {
      if (!['codex', 'web', 'ios'].includes(event.from)) continue;
      latest[event.from] = { phase: event.phase, state: event.state === 'BLOCKED' && event.workerStatus === 'WAITING' ? 'WAITING' : event.state };
    }
    const summary = {
      runId, baseline, mode: Object.values(readiness).some((item) => item.enabled) ? 'watching-with-verified-adapters' : 'observing-no-resume-session',
      scannedAt: now(), validEventCount: events.length, ignoredEventCount, adapters: readiness, latest,
      busyWorkers: [...busy], waiting: Object.values(state.deliveries).filter((item) => item.status === 'WAITING_ADAPTER').length
    };
    await updateMes(summary);
    await persist(state);
    return { summary, issues: deliveryIssues.splice(0) };
  }

  return { poll };
}

async function writeReadinessIssues({ coordinationDir, runId, contractVersion, readiness }) {
  const eventsDir = path.join(coordinationDir, 'events');
  await mkdir(eventsDir, { recursive: true });
  for (const worker of ['codex', 'web', 'ios']) {
    const item = readiness[worker];
    if (item?.enabled) continue;
    const phase = worker === 'codex' ? 'BE-01' : worker === 'web' ? 'WEB-01' : 'IOS-01';
    const event = {
      eventId: `watcher-${sha(`${runId}:adapter:${worker}:${item?.reason || 'unavailable'}`)}`, runId, from: 'watcher', to: 'leader', phase,
      state: 'NEEDS_REVIEW', contractVersion, requires: [], reason: item?.reason || 'Resume session unavailable; watcher will keep observing.',
      cli: item?.cli || 'missing', session: item?.session || 'missing', createdAt: new Date().toISOString()
    };
    await writeWatcherEvent(eventsDir, event);
  }
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const coordinationDir = path.resolve(process.env.FINTRUST_COORDINATION_DIR || path.resolve(ROOT, '../fintrust-coordination'));
  const runId = process.env.FINTRUST_RUN_ID || DEFAULT_RUN_ID;
  const baseline = process.env.FINTRUST_BASELINE || DEFAULT_BASELINE;
  const contractVersion = process.env.FINTRUST_CONTRACT_VERSION || DEFAULT_CONTRACT_VERSION;
  const readiness = inspectAdapters();
  const adapters = createAdapters({ readiness });
  const watcher = createWatcher({ coordinationDir, runId, baseline, contractVersion, adapters, readiness });
  await writeReadinessIssues({ coordinationDir, runId, contractVersion, readiness });
  const once = args.has('--once') || !args.has('--watch');
  let lastSummaryKey = '';
  do {
    const result = await watcher.poll();
    const summaryKey = JSON.stringify({
      mode: result.summary.mode, validEventCount: result.summary.validEventCount, ignoredEventCount: result.summary.ignoredEventCount,
      adapters: Object.fromEntries(Object.entries(result.summary.adapters).map(([worker, adapter]) => [worker, { cli: adapter.cli, session: adapter.session, enabled: adapter.enabled, reason: adapter.reason }])),
      latest: result.summary.latest, busyWorkers: result.summary.busyWorkers, waiting: result.summary.waiting
    });
    if (summaryKey !== lastSummaryKey) {
      console.log(JSON.stringify(result.summary));
      lastSummaryKey = summaryKey;
    }
    for (const issue of result.issues) console.error(JSON.stringify(issue));
    if (!once) await new Promise((resolve) => setTimeout(resolve, Number(process.env.FINTRUST_WATCH_INTERVAL_MS || 2000)));
  } while (!once);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(error.stack || error); process.exitCode = 1; });
}
