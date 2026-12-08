import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout } from 'node:timers/promises';
import { dependenciesReady, validateEvent } from './full-demo-watcher.mjs';

const defaultRoot = fileURLToPath(new URL('../../fintrust-coordination/v03/', import.meta.url));
const baseline = '0ebd218';
const contractVersion = 'fintrust-proof-v1';
const phasePattern = /^(?:(?:BE|BC)-0[1-6]|PHASE-0[36])$/;
const filePattern = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,119}\.json$/;

async function readHandoff(eventsDir, file, runId) {
  try {
    const parsed = validateEvent(JSON.parse(await readFile(path.join(eventsDir, file), 'utf8')));
    if (parsed.ok && parsed.event.runId === runId && parsed.event.baseline === baseline) {
      return { file, event: parsed.event };
    }
  } catch (error) {
    if (!(error instanceof SyntaxError) && error.code !== 'ENOENT') throw error;
  }
  return null;
}

async function main() {
  const [worker, phase, ...requires] = process.argv.slice(2);
  const workerPhase = worker === 'backend' ? /^BE-0[1-6]$/ : /^BC-0[1-6]$/;
  const interval = Number(process.env.FINTRUST_V03_POLL_MS ?? '60000');
  if (!['backend', 'blockchain'].includes(worker) || !workerPhase.test(phase) || !requires.length ||
      !requires.every((dependency) => phasePattern.test(dependency)) || !Number.isSafeInteger(interval) || interval < 1 || interval > 60000) {
    throw new Error('Usage: node scripts/v03-wait-for-handoff.mjs <backend|blockchain> <worker-phase> <required-phase> [required-phase ...]');
  }

  const runId = process.env.FINTRUST_V03_RUN_ID || 'fintrust-v03-stellar-01';
  const eventsDir = path.resolve(process.env.FINTRUST_V03_COORDINATION_DIR || defaultRoot, 'events');
  const target = worker === 'backend' ? 'codex' : 'blockchain';
  console.error(`${phase}: waiting for ${requires.join(', ')} in ${runId}; poll every ${interval} ms.`);
  for (;;) {
    const entries = await readdir(eventsDir, { withFileTypes: true });
    const files = entries.filter((entry) => entry.isFile() && filePattern.test(entry.name));
    const handoffs = (await Promise.all(files.map(({ name }) => readHandoff(eventsDir, name, runId)))).filter(Boolean);
    const ready = requires.map((dependency) => handoffs.find(({ event }) =>
      (event.to === target || event.to === 'all') &&
      dependenciesReady({ requires: [dependency], from: target, contractVersion }, [event])));
    if (ready.every(Boolean)) {
      console.log(JSON.stringify({ phase, ready: ready.map(({ file, event }) => ({ phase: event.phase, file })) }));
      return;
    }
    await setTimeout(interval);
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
