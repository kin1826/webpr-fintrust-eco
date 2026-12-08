import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdtemp, mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAdapters, createWatcher, dependenciesReady, DEFAULT_BASELINE, DEFAULT_CONTRACT_VERSION, DEFAULT_RUN_ID, validateEvent } from './full-demo-watcher.mjs';

async function writeEvent(eventsDir, fileName, event) {
  await writeFile(path.join(eventsDir, fileName), JSON.stringify(event) + '\n', 'utf8');
}

function event(eventId, from, to, phase, state, contractVersion = DEFAULT_CONTRACT_VERSION, requires = []) {
  return { eventId, runId: DEFAULT_RUN_ID, from, to, phase, state, contractVersion, requires, createdAt: '2026-12-04T00:00:00.000Z' };
}

test('waits for all exact-version dependencies and delivers once across duplicate events and restarts', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'fintrust-watcher-'));
  const coordinationDir = path.join(root, 'coordination');
  const eventsDir = path.join(coordinationDir, 'events');
  await mkdir(eventsDir, { recursive: true });
  await writeFile(path.join(coordinationDir, 'mes.md'), '# Fake coordination\n', 'utf8');
  const calls = [];
  const adapters = { web: async (blocked, message) => calls.push({ blocked, message }) };
  const watcher = createWatcher({ coordinationDir, adapters, readiness: { web: { cli: 'fake', session: 'test', enabled: true } } });

  const blocked = event('web-blocked-v1', 'web', 'backend', 'WEB-10', 'BLOCKED', 'loan-demo-v1', ['BE-07', 'BE-09']);
  await writeEvent(eventsDir, '01-blocked.json', blocked);
  await writeEvent(eventsDir, '02-be07-wrong-version.json', event('be07-v2', 'codex', 'web', 'BE-07', 'READY', 'loan-demo-v2'));
  await writeEvent(eventsDir, '03-be07-right-version.json', event('be07-v1', 'codex', 'web', 'BE-07', 'READY', 'loan-demo-v1'));
  await watcher.poll();
  assert.equal(calls.length, 0, 'one dependency is still missing at the required version');

  await writeEvent(eventsDir, '04-be09-right-version.json', event('be09-v1', 'codex', 'web', 'BE-09', 'READY', 'loan-demo-v1'));
  await watcher.poll();
  assert.equal(calls.length, 1, 'the worker is called once after all exact-version dependencies are READY');
  assert.match(calls[0].message, /WEB-10/);

  await writeEvent(eventsDir, '05-duplicate-blocked.json', blocked);
  await watcher.poll();
  const restartedWatcher = createWatcher({ coordinationDir, adapters, readiness: { web: { cli: 'fake', session: 'test', enabled: true } } });
  await restartedWatcher.poll();
  assert.equal(calls.length, 1, 'duplicate event ID and persisted delivery journal prevent a second call');
  const state = JSON.parse(await readFile(path.join(coordinationDir, '.watcher', `${DEFAULT_RUN_ID}.json`), 'utf8'));
  assert.equal(state.deliveries[`${DEFAULT_RUN_ID}:web:WEB-10:loan-demo-v1`].status, 'SENT');
  assert.equal(state.baseline, DEFAULT_BASELINE);
  await rm(root, { recursive: true, force: true });
});

test('does not call a worker while its ACK marks an active turn', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'fintrust-watcher-busy-'));
  const coordinationDir = path.join(root, 'coordination');
  const eventsDir = path.join(coordinationDir, 'events');
  await mkdir(eventsDir, { recursive: true });
  const calls = [];
  await writeEvent(eventsDir, '01-dep.json', event('be01-ready', 'codex', 'web', 'BE-01', 'READY'));
  await writeEvent(eventsDir, '02-web-ack.json', event('web-ack', 'web', 'leader', 'WEB-02', 'ACK'));
  await writeEvent(eventsDir, '03-web-blocked.json', event('web-blocked', 'web', 'backend', 'WEB-03', 'BLOCKED', DEFAULT_CONTRACT_VERSION, ['BE-01']));
  const watcher = createWatcher({ coordinationDir, adapters: { web: async () => calls.push(true) } });
  await watcher.poll();
  assert.equal(calls.length, 0, 'an ACK indicates that the worker is already active');
  await writeEvent(eventsDir, '04-web-waiting.json', event('web-waiting', 'web', 'watcher', 'WEB-02', 'WAITING'));
  await watcher.poll();
  assert.equal(calls.length, 1, 'WAITING releases the active-turn lock');
  await rm(root, { recursive: true, force: true });
});

test('rejects malformed phase, recipient, state and unsafe report path', () => {
  const base = event('valid', 'web', 'backend', 'WEB-10', 'BLOCKED');
  assert.equal(validateEvent(base).ok, true);
  assert.equal(validateEvent({ ...base, phase: 'WEB-99' }).ok, false);
  assert.equal(validateEvent({ ...base, to: 'shell' }).ok, false);
  assert.equal(validateEvent({ ...base, state: 'RUN_COMMAND' }).ok, false);
  assert.equal(validateEvent({ ...base, reportPath: '../../private.txt' }).ok, false);
  assert.equal(validateEvent({ ...base, phase: 'IOS-06-13' }).ok, true);
});

test('recognizes Blockchain ownership and accepts a human test gate only from Leader', () => {
  const version = 'fintrust-proof-v1';
  const contract = validateEvent(event('bc03', 'blockchain', 'backend', 'BC-03', 'READY', version));
  const gate = validateEvent(event('gate03', 'leader', 'all', 'PHASE-03', 'READY', version));
  assert.equal(contract.ok, true);
  assert.equal(gate.ok, true);
  const blocked = { from: 'codex', requires: ['BC-03', 'PHASE-03'], contractVersion: version };
  assert.equal(dependenciesReady(blocked, [contract.event]), false);
  assert.equal(dependenciesReady(blocked, [contract.event, { ...gate.event, from: 'blockchain' }]), false);
  assert.equal(dependenciesReady(blocked, [contract.event, gate.event]), true);
});

test('Codex and Antigravity adapters pass a fixed message to the explicit session without a shell', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'fintrust-adapter-'));
  const fakeCli = path.join(root, 'fake-cli.mjs');
  await writeFile(fakeCli, '#!/usr/bin/env node\nconsole.log(JSON.stringify({argv: process.argv.slice(2), cwd: process.cwd()}));\n', 'utf8');
  await chmod(fakeCli, 0o755);
  const codexThread = '12345678-1234-4123-8123-123456789abc';
  const webConversation = '22345678-1234-4123-8123-123456789abc';
  const iosConversation = '32345678-1234-4123-8123-123456789abc';
  const workspaces = { codex: path.join(root, 'backend'), web: path.join(root, 'web'), ios: path.join(root, 'ios') };
  await Promise.all(Object.values(workspaces).map((workspace) => mkdir(workspace)));
  const adapters = createAdapters({
    readiness: {
      codex: { enabled: true }, web: { enabled: true }, ios: { enabled: true },
      bins: { codex: fakeCli, agy: fakeCli }
    },
    env: {
      FINTRUST_CODEX_THREAD_ID: codexThread,
      FINTRUST_AGY_WEB_CONVERSATION_ID: webConversation,
      FINTRUST_AGY_IOS_CONVERSATION_ID: iosConversation
    },
    workspaces
  });
  const blocked = event('adapter-test', 'web', 'backend', 'WEB-10', 'BLOCKED');
  const codex = JSON.parse(await adapters.codex(blocked, 'fixed test message'));
  const web = JSON.parse(await adapters.web(blocked, 'fixed test message'));
  const ios = JSON.parse(await adapters.ios(blocked, 'fixed test message'));
  assert.deepEqual(codex.argv, ['queue', '--thread', codexThread, '--message', 'fixed test message', '--resume', '-C', workspaces.codex]);
  assert.equal(codex.cwd, await realpath(workspaces.codex));
  assert.deepEqual(web.argv, ['-p', 'fixed test message', '--conversation', webConversation]);
  assert.equal(web.cwd, await realpath(workspaces.web));
  assert.deepEqual(ios.argv, ['-p', 'fixed test message', '--conversation', iosConversation]);
  assert.equal(ios.cwd, await realpath(workspaces.ios));
  await rm(root, { recursive: true, force: true });
});
