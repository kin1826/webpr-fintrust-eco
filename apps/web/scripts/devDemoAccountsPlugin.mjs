import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const WEB_DEMO_FIXTURE_KEYS = new Set([
  'user-admin',
  'user-hd-owner',
  'user-hd-manager',
  'user-hd-staff',
  'user-ma-owner',
  'user-vs-owner',
  'user-bm-owner',
]);

export const DEV_DEMO_ACCOUNTS_ROUTE = '/__fintrust_dev/demo-accounts';

const LOOPBACK_CONFIG_HOSTS = new Set([
  '127.0.0.1',
  'localhost',
  '::1',
  '[::1]',
]);

const LOOPBACK_IP_ADDRESSES = new Set([
  '127.0.0.1',
  '::1',
  '::ffff:127.0.0.1',
]);

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const defaultWebDir = path.resolve(scriptDir, '..');

export function isLoopbackConfigHost(host) {
  if (host === undefined || host === false || host === '') {
    // Vite defaults to localhost when host is unset/false
    return true;
  }
  if (host === true) {
    // `vite --host` exposes on 0.0.0.0 / all interfaces
    return false;
  }
  if (typeof host !== 'string') {
    return false;
  }
  return LOOPBACK_CONFIG_HOSTS.has(host.trim().toLowerCase());
}

export function isLoopbackAddress(address) {
  if (typeof address !== 'string' || !address.trim()) {
    return false;
  }
  return LOOPBACK_IP_ADDRESSES.has(address.trim().toLowerCase());
}

export function isAllowedLoopbackHostHeader(hostHeader, expectedPort) {
  if (typeof hostHeader !== 'string' || !hostHeader.trim()) {
    return false;
  }
  try {
    const parsed = new URL(`http://${hostHeader.trim()}`);
    const hostname = parsed.hostname.toLowerCase();
    if (!LOOPBACK_CONFIG_HOSTS.has(hostname)) {
      return false;
    }
    if (expectedPort != null && parsed.port && Number(parsed.port) !== Number(expectedPort)) {
      return false;
    }
    if (expectedPort != null && !parsed.port && Number(expectedPort) !== 80) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function isAllowedLoopbackOriginOrReferer(headerValue, expectedPort) {
  if (headerValue === undefined || headerValue === null || headerValue === '') {
    return true;
  }
  if (typeof headerValue !== 'string') {
    return false;
  }
  const trimmed = headerValue.trim();
  if (trimmed === 'null') {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    const hostname = parsed.hostname.toLowerCase();
    if (!LOOPBACK_CONFIG_HOSTS.has(hostname)) {
      return false;
    }
    if (expectedPort != null) {
      const effectivePort = parsed.port
        ? Number(parsed.port)
        : parsed.protocol === 'https:'
          ? 443
          : 80;
      if (effectivePort !== Number(expectedPort)) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

export function evaluateDevDemoAccess({
  serverHost,
  listeningAddress,
  listeningPort,
  remoteAddress,
  headers = {},
}) {
  if (!isLoopbackConfigHost(serverHost)) {
    return {
      allowed: false,
      reason: 'Dev demo autofill is disabled when Vite server is exposed beyond localhost.',
    };
  }
  if (listeningAddress && !isLoopbackAddress(listeningAddress)) {
    return {
      allowed: false,
      reason: 'Dev demo autofill requires a loopback listening socket.',
    };
  }
  if (remoteAddress && !isLoopbackAddress(remoteAddress)) {
    return {
      allowed: false,
      reason: 'Dev demo autofill accepts loopback client connections only.',
    };
  }

  const normalizedHeaders = {};
  for (const [key, val] of Object.entries(headers)) {
    normalizedHeaders[key.toLowerCase()] = Array.isArray(val) ? val.join(', ') : val;
  }

  if (
    normalizedHeaders['x-forwarded-for'] ||
    normalizedHeaders['x-forwarded-host'] ||
    normalizedHeaders['forwarded']
  ) {
    return {
      allowed: false,
      reason: 'Dev demo autofill rejects forwarded/proxied requests.',
    };
  }

  if (!isAllowedLoopbackHostHeader(normalizedHeaders.host, listeningPort)) {
    return {
      allowed: false,
      reason: 'Invalid or non-loopback Host header.',
    };
  }

  if (!isAllowedLoopbackOriginOrReferer(normalizedHeaders.origin, listeningPort)) {
    return {
      allowed: false,
      reason: 'Cross-origin or non-loopback Origin header rejected.',
    };
  }

  if (!isAllowedLoopbackOriginOrReferer(normalizedHeaders.referer, listeningPort)) {
    return {
      allowed: false,
      reason: 'Cross-origin or non-loopback Referer header rejected.',
    };
  }

  const secFetchSite = normalizedHeaders['sec-fetch-site'];
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return {
      allowed: false,
      reason: 'Cross-site Sec-Fetch-Site header rejected.',
    };
  }

  return { allowed: true, reason: null };
}

function safeDecode(raw) {
  let current = raw;
  for (let i = 0; i < 3; i += 1) {
    try {
      const next = decodeURIComponent(current);
      if (next === current) break;
      current = next;
    } catch {
      break;
    }
  }
  return current;
}

export function isBlockedCredentialFileRequest(rawUrl, configuredAccountsPaths = []) {
  if (typeof rawUrl !== 'string' || !rawUrl) return false;
  const pathname = rawUrl.split('?')[0].split('#')[0];
  const decoded = safeDecode(pathname).replace(/\\/g, '/');
  const normalized = path.posix.normalize(decoded).toLowerCase();

  // Block any direct access to demo-accounts.md, docs/private, .runtime, .local, or .env files
  if (
    normalized.includes('demo-accounts.md') ||
    normalized.includes('demo-accounts.v02.json') ||
    normalized.includes('/docs/private/') ||
    normalized.endsWith('/docs/private') ||
    normalized.includes('/.runtime/') ||
    normalized.includes('/.local/') ||
    normalized.endsWith('/.local') ||
    normalized.endsWith('.local.json') ||
    /(^|\/)\.env($|\.)/.test(normalized) ||
    normalized.endsWith('.env')
  ) {
    return true;
  }

  // Also block direct /@fs/ or relative access to any configured custom accounts file
  for (const absPath of configuredAccountsPaths) {
    if (!absPath) continue;
    const normalizedAbs = absPath.replace(/\\/g, '/').toLowerCase();
    const baseName = path.basename(normalizedAbs);
    if (
      normalized.includes(normalizedAbs) ||
      (normalized.startsWith('/@fs/') && normalized.includes(baseName))
    ) {
      return true;
    }
  }

  return false;
}

export function parseDemoAccountsMarkdown(markdown) {
  const accounts = {};
  if (typeof markdown !== 'string' || !markdown.trim()) {
    return accounts;
  }

  for (const line of markdown.split(/\r?\n/)) {
    if (!line.trimStart().startsWith('|')) continue;
    const cells = line
      .split('|')
      .slice(1, -1)
      .map((cell) => cell.trim().replace(/^`|`$/g, ''));
    if (cells.length < 4) continue;
    const fixtureKey = cells[0];
    if (!WEB_DEMO_FIXTURE_KEYS.has(fixtureKey)) continue;
    const email = cells[2].trim().toLowerCase();
    const password = cells[3];
    if (email && password) {
      accounts[fixtureKey] = { email, password };
    }
  }
  return accounts;
}

export function parseDemoAccountsJson(rawJson) {
  const accounts = {};
  if (typeof rawJson !== 'string' || !rawJson.trim()) {
    return accounts;
  }
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object') {
      return accounts;
    }

    // Support array format exported by scripts/demo-login-config-v02.mjs:
    // [{ id: 'user-admin', email: '...', password: '...' }, ...]
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (!item || typeof item !== 'object') continue;
        const fixtureKey =
          typeof item.id === 'string'
            ? item.id.trim()
            : typeof item.fixtureKey === 'string'
              ? item.fixtureKey.trim()
              : '';
        if (!WEB_DEMO_FIXTURE_KEYS.has(fixtureKey)) continue;
        const email =
          typeof item.email === 'string' ? item.email.trim().toLowerCase() : '';
        const password = typeof item.password === 'string' ? item.password : '';
        if (email) {
          accounts[fixtureKey] = { email, password };
        }
      }
      return accounts;
    }

    // Support object map format: { 'user-admin': { email, password }, ... }
    // Also tolerate wrapper { accounts: ... }
    const entriesSource =
      'accounts' in parsed && parsed.accounts && typeof parsed.accounts === 'object'
        ? parsed.accounts
        : parsed;
    if (Array.isArray(entriesSource)) {
      return parseDemoAccountsJson(JSON.stringify(entriesSource));
    }

    for (const [fixtureKey, value] of Object.entries(entriesSource)) {
      if (!WEB_DEMO_FIXTURE_KEYS.has(fixtureKey)) continue;
      if (!value || typeof value !== 'object') continue;
      const email =
        typeof value.email === 'string' ? value.email.trim().toLowerCase() : '';
      const password = typeof value.password === 'string' ? value.password : '';
      if (email) {
        accounts[fixtureKey] = { email, password };
      }
    }
  } catch {
    return {};
  }
  return accounts;
}

export function parseInlineDemoAccountsJson(rawJson) {
  return parseDemoAccountsJson(rawJson);
}

export function parseDemoAccountsContent(raw, filePath = '') {
  if (typeof raw !== 'string' || !raw.trim()) {
    return {};
  }
  const trimmed = raw.trimStart();
  const isJsonLike =
    filePath.toLowerCase().endsWith('.json') ||
    trimmed.startsWith('[') ||
    trimmed.startsWith('{');
  if (isJsonLike) {
    const jsonAccounts = parseDemoAccountsJson(raw);
    if (Object.keys(jsonAccounts).length > 0) {
      return jsonAccounts;
    }
  }
  return parseDemoAccountsMarkdown(raw);
}

export function getCandidateAccountPaths({ accountsFile, webDir = defaultWebDir } = {}) {
  const candidates = [
    accountsFile ? path.resolve(webDir, accountsFile) : null,
    path.resolve(webDir, '.local/demo-accounts.v02.json'),
    path.resolve(webDir, '../../docs/private/demo-accounts.md'),
    path.resolve(webDir, '../../../fintrust-pr/apps/web/.local/demo-accounts.v02.json'),
    path.resolve(webDir, '../../../fintrust-pr/docs/private/demo-accounts.md'),
  ].filter(Boolean);
  return Array.from(new Set(candidates));
}

export function resolveLocalDevDemoAccounts({
  accountsFile,
  inlineJson,
  webDir = defaultWebDir,
} = {}) {
  if (inlineJson && inlineJson.trim()) {
    const inlineAccounts = parseDemoAccountsJson(inlineJson);
    if (Object.keys(inlineAccounts).length > 0) {
      return {
        configured: true,
        source: 'local-env-json',
        accounts: inlineAccounts,
      };
    }
  }

  const candidatePaths = getCandidateAccountPaths({ accountsFile, webDir });

  for (const candidate of candidatePaths) {
    try {
      if (!fs.existsSync(candidate)) continue;
      const raw = fs.readFileSync(candidate, 'utf8');
      const accounts = parseDemoAccountsContent(raw, candidate);
      if (Object.keys(accounts).length > 0) {
        return {
          configured: true,
          source: 'local-accounts-file',
          accounts,
        };
      }
    } catch {
      // Try next candidate
    }
  }

  return {
    configured: false,
    source: 'none',
    accounts: {},
  };
}

function sendNoStoreJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Vary', 'Origin, Host');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.end(body);
}

/**
 * Vite dev-server-only plugin (`apply: 'serve'`).
 * - Never runs in `vite build` or `vite preview`.
 * - Locks `/__fintrust_dev/demo-accounts` strictly to loopback-only Vite dev sessions
 *   with strict Host, Origin, Referer, and Sec-Fetch-Site validation.
 * - Blocks Vite from directly serving credential files (`/@fs/...`, `demo-accounts.md`, `.env*`).
 */
export function devDemoAccountsPlugin(options = {}) {
  const configuredPaths = getCandidateAccountPaths(options);

  return {
    name: 'fintrust-dev-demo-accounts',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const rawUrl = req.url || '';
        const pathname = rawUrl.split('?')[0];

        // 1. Always block direct HTTP access to credential files via /@fs or static routes
        if (isBlockedCredentialFileRequest(rawUrl, configuredPaths)) {
          sendNoStoreJson(res, 403, {
            ok: false,
            error: {
              code: 'FORBIDDEN',
              message: 'Direct access to local credential files is blocked.',
            },
          });
          return;
        }

        if (pathname !== DEV_DEMO_ACCOUNTS_ROUTE) {
          next();
          return;
        }

        if (req.method !== 'GET') {
          sendNoStoreJson(res, 405, {
            ok: false,
            error: {
              code: 'METHOD_NOT_ALLOWED',
              message: 'Only GET is allowed.',
            },
          });
          return;
        }

        const addr = server.httpServer?.address();
        const listeningAddress =
          addr && typeof addr === 'object' ? addr.address : undefined;
        const listeningPort =
          addr && typeof addr === 'object' ? addr.port : server.config.server.port;

        const check = evaluateDevDemoAccess({
          serverHost: server.config.server.host,
          listeningAddress,
          listeningPort,
          remoteAddress: req.socket?.remoteAddress,
          headers: req.headers,
        });

        if (!check.allowed) {
          sendNoStoreJson(res, 403, {
            ok: false,
            error: {
              code: 'FORBIDDEN',
              message: check.reason,
            },
          });
          return;
        }

        const resolved = resolveLocalDevDemoAccounts(options);
        sendNoStoreJson(res, 200, { ok: true, data: resolved });
      });
    },
  };
}
