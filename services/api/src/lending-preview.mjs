import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { fail } from './phase04-db.mjs';

const maxCursor = 9223372036854775807n;
const pollMilliseconds = 750;
const heartbeatMilliseconds = 15000;
const connectionMilliseconds = 60000;

function requireAdmin(session) {
  if (session.role !== 'PLATFORM_ADMIN') fail(403,'FORBIDDEN','Tài khoản không có quyền xem preview.');
}

export async function streamDemoPreview(pool, auth, req, res) {
  requireAdmin(await auth.current(req));
  let cursor = req.headers['last-event-id'] ?? '0';
  if (!/^(0|[1-9][0-9]{0,18})$/.test(cursor) || BigInt(cursor) > maxCursor) {
    fail(422,'VALIDATION','Last-Event-ID không hợp lệ.');
  }
  const read = async () => (await pool.query('SELECT * FROM fintrust.read_lending_preview($1)',[cursor])).rows;
  let rows = await read();
  if (res.destroyed) return;

  const disconnect = new AbortController();
  res.once('close', () => disconnect.abort());
  const signal = AbortSignal.any([disconnect.signal,AbortSignal.timeout(connectionMilliseconds)]);
  res.writeHead(200,{
    'Content-Type':'text/event-stream; charset=utf-8',
    'Cache-Control':'private, no-cache, no-store, no-transform',
    'X-Accel-Buffering':'no',
    'X-Content-Type-Options':'nosniff'
  });
  async function write(frame) {
    signal.throwIfAborted();
    if (!res.write(frame)) await once(res,'drain',{signal});
  }
  try {
    await write('retry: 1500\n\n');
    let heartbeatAt = Date.now()+heartbeatMilliseconds;
    while (!signal.aborted) {
      if (Date.now()>=heartbeatAt) {
        requireAdmin(await auth.current(req));
        await write(': heartbeat\n\n');
        heartbeatAt = Date.now()+heartbeatMilliseconds;
      }
      for (const row of rows) {
        const event = {
          id:row.id, applicationId:row.application_id, packageName:row.package_name,
          phase:row.phase, status:row.status, occurredAt:row.occurred_at.toISOString(),
          ...(row.checks ? {checks:row.checks} : {})
        };
        await write(`id: ${event.id}\nevent: preview\ndata: ${JSON.stringify(event)}\n\n`);
        cursor = event.id;
      }
      if (rows.length<100) await delay(pollMilliseconds,undefined,{signal});
      rows = await read();
    }
  } catch {
    // After headers, signal interruption by closing the stream so the client resumes from its cursor.
  } finally {
    if (!res.destroyed) res.end();
  }
}
