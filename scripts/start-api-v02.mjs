import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.resolve(process.cwd(), process.argv[2] || '../fintrust-pr/.env');
const allowed = new Set([
  'EMAIL_PROVIDER', 'EMAIL_FROM', 'RESEND_API_KEY', 'OTP_SECRET',
  'FINTRUST_ENV', 'DATABASE_URL', 'SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'FINTRUST_INVITATION_SECRET',
  'FINTRUST_SCORE_ENGINE', 'FINTRUST_SCORE_RUNNER', 'FINTRUST_SCORE_WASM',
  'FINTRUST_LENDING_MODE', 'FINTRUST_LENDING_RUNNER', 'FINTRUST_LENDING_WASM',
  'FINTRUST_LENDING_LOOKUP_WASM', 'FINTRUST_LENDING_DTI_WASM',
  'FINTRUST_LENDING_TESTNET_CONTRACT_ID', 'FINTRUST_LENDING_TESTNET_SIGNER_SECRET', 'FINTRUST_LENDING_TESTNET_FIXTURES', 'FINTRUST_STELLAR_RPC_URL',
  'FINTRUST_OLLAMA_ENABLED', 'FINTRUST_PDF_FONT_PATH',
  'FINTRUST_FLOOR_AI_URL', 'FINTRUST_FLOOR_AI_KEY', 'FINTRUST_FLOOR_AI_MODEL', 'FINTRUST_FLOOR_DEMO_FALLBACK'
]);

function readEnv(text) {
  const values = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const at = line.indexOf('=');
    if (at < 1) continue;
    const key = line.slice(0, at).trim().replace(/^export\s+/, '');
    if (!allowed.has(key)) continue;
    let value = line.slice(at + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

const fileValues = readEnv(await readFile(envFile, 'utf8'));
const childEnv = { ...process.env, ...fileValues, PORT: process.env.FINTRUST_API_V02_PORT || '4020' };
delete childEnv.SUPABASE_SECRET_KEY;
delete childEnv.SUPABASE_SERVICE_ROLE_KEY;
delete childEnv.MIGRATION_DATABASE_URL;
for (const name of ['EMAIL_PROVIDER', 'EMAIL_FROM', 'RESEND_API_KEY', 'OTP_SECRET',
  'FINTRUST_ENV', 'DATABASE_URL', 'SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY']) {
  if (!childEnv[name]?.trim()) throw new Error(`${name} is required in the selected local env file.`);
}

const child = spawn(process.execPath, [path.join(root, 'services/api/src/v02-server.mjs')], {
  cwd: root,
  env: childEnv,
  stdio: 'inherit'
});
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
