import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import {
  devDemoAccountsPlugin,
  evaluateDevDemoAccess,
  getCandidateAccountPaths,
  isBlockedCredentialFileRequest,
  parseDemoAccountsContent,
  parseDemoAccountsJson,
  parseDemoAccountsMarkdown,
} from '../../../scripts/devDemoAccountsPlugin.mjs';
import { CompareProvider } from '../../context/CompareContext';
import { SessionProvider } from '../../context/SessionContext';
import { ToastProvider } from '../../context/ToastContext';
import { FullDemoHomePage } from '../../full-demo/pages/FullDemoHomePage';
import { LoginPage } from '../../pages/auth/LoginPage';
import { RegisterOrganizationPage } from '../../pages/auth/RegisterOrganizationPage';
import { LegacySessionProvider } from '../../services/LegacySessionContext';
import {
  MISSING_LOCAL_PASSWORD_GUIDANCE,
  applySampleAccountSelection,
} from '../../services/v2DevDemoAutofill';
import { PasswordInput } from '../PasswordInput';

describe('PasswordInput accessibility & coverage across all Web password fields', () => {
  it('renders masked by default with accessible button, aria-pressed, aria-controls, and toggles cleanly', () => {
    const maskedHtml = renderToStaticMarkup(
      <PasswordInput
        id="pw-field-1"
        value="SecretPass!1234"
        onChange={() => {}}
        visible={false}
        showLabel="Hiện mật khẩu kiểm thử"
        hideLabel="Ẩn mật khẩu kiểm thử"
      />,
    );
    expect(maskedHtml).toContain('id="pw-field-1"');
    expect(maskedHtml).toContain('type="password"');
    expect(maskedHtml).toContain('type="button"');
    expect(maskedHtml).toContain('aria-label="Hiện mật khẩu kiểm thử"');
    expect(maskedHtml).toContain('aria-pressed="false"');
    expect(maskedHtml).toContain('aria-controls="pw-field-1"');

    const revealedHtml = renderToStaticMarkup(
      <PasswordInput
        id="pw-field-1"
        value="SecretPass!1234"
        onChange={() => {}}
        visible={true}
        showLabel="Hiện mật khẩu kiểm thử"
        hideLabel="Ẩn mật khẩu kiểm thử"
      />,
    );
    expect(revealedHtml).toContain('type="text"');
    expect(revealedHtml).toContain('aria-label="Ẩn mật khẩu kiểm thử"');
    expect(revealedHtml).toContain('aria-pressed="true"');
  });

  it('wires independent Show/Hide buttons on Login, Register (password + confirm), and legacy Full Demo', () => {
    const loginHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/login']}>
        <ToastProvider>
          <SessionProvider>
            <CompareProvider>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
              </Routes>
            </CompareProvider>
          </SessionProvider>
        </ToastProvider>
      </MemoryRouter>,
    );
    expect(loginHtml).toContain('aria-label="Hiện mật khẩu FinTrust"');
    expect(loginHtml).toContain('aria-pressed="false"');

    const registerHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/register']}>
        <ToastProvider>
          <SessionProvider>
            <CompareProvider>
              <Routes>
                <Route
                  path="/register"
                  element={<RegisterOrganizationPage />}
                />
              </Routes>
            </CompareProvider>
          </SessionProvider>
        </ToastProvider>
      </MemoryRouter>,
    );
    expect(registerHtml).toContain('aria-label="Hiện mật khẩu FinTrust"');
    expect(registerHtml).toContain('aria-label="Hiện mật khẩu xác nhận"');
    const regControls = Array.from(
      registerHtml.matchAll(/aria-controls="([^"]+)"/g),
    ).map((m) => m[1]);
    expect(regControls.length).toBe(2);
    expect(new Set(regControls).size).toBe(2);

    const fullDemoHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/full-demo']}>
        <ToastProvider>
          <LegacySessionProvider>
            <FullDemoHomePage />
          </LegacySessionProvider>
        </ToastProvider>
      </MemoryRouter>,
    );
    expect(fullDemoHtml).toContain('aria-label="Hiện mật khẩu đăng ký demo"');
    expect(fullDemoHtml).toContain('aria-label="Hiện mật khẩu đăng nhập demo"');
    const legacyControls = Array.from(
      fullDemoHtml.matchAll(/aria-controls="([^"]+)"/g),
    ).map((m) => m[1]);
    expect(legacyControls.length).toBe(2);
    expect(new Set(legacyControls).size).toBe(2);
  });

  it('replaces both email and password cleanly when selecting two accounts consecutively and keeps plugin dev-only', () => {
    const plugin = devDemoAccountsPlugin();
    expect(plugin.apply).toBe('serve');

    const parsed = parseDemoAccountsMarkdown(`
| Fixture | Role | Gmail | Password |
|---|---|---|---|
| \`user-admin\` | Admin | \`admin.test@gmail.com\` | \`AdminSecret!1234\` |
| \`user-hd-owner\` | Owner | \`owner.test@gmail.com\` | \`OwnerSecret!5678\` |
| \`user-borrower-1\` | Borrower | \`borrower.test@gmail.com\` | \`BorrowerSecret!9\` |
`);
    expect(Object.keys(parsed).sort()).toEqual(['user-admin', 'user-hd-owner']);
    expect('user-borrower-1' in parsed).toBe(false);

    const first = applySampleAccountSelection(
      { fixtureKey: 'user-admin', email: 'user-admin+demo@gmail.com' },
      parsed,
    );
    const second = applySampleAccountSelection(
      { fixtureKey: 'user-hd-owner', email: 'user-hd-owner+demo@gmail.com' },
      parsed,
    );
    expect(first).toEqual({
      email: 'admin.test@gmail.com',
      password: 'AdminSecret!1234',
      hasPassword: true,
    });
    expect(second).toEqual({
      email: 'owner.test@gmail.com',
      password: 'OwnerSecret!5678',
      hasPassword: true,
    });
    expect(second.email).not.toBe(first.email);
    expect(second.password).not.toBe(first.password);

    // Production/unconfigured fallback clears password and only fills placeholder email
    const prodFallback = applySampleAccountSelection(
      { fixtureKey: 'user-admin', email: 'user-admin+demo@gmail.com' },
      {},
    );
    expect(prodFallback).toEqual({
      email: 'user-admin+demo@gmail.com',
      password: '',
      hasPassword: false,
    });
    expect(MISSING_LOCAL_PASSWORD_GUIDANCE).toContain('nhập mật khẩu thủ công');

    // JSON array format (exported by scripts/demo-login-config-v02.mjs to .local/demo-accounts.v02.json)
    const parsedArrayJson = parseDemoAccountsJson(
      JSON.stringify([
        {
          id: 'user-admin',
          label: 'FinTrust · Admin',
          role: 'PLATFORM_ADMIN',
          email: 'Admin.Json@gmail.com',
          password: 'JsonAdminPassword!123',
        },
        {
          id: 'user-hd-owner',
          label: 'Hải Đăng · Owner',
          role: 'LENDER_OWNER',
          email: 'owner.json@gmail.com',
          password: 'JsonOwnerPassword!456',
        },
        {
          id: 'user-borrower-1',
          label: 'Borrower 1',
          role: 'BORROWER',
          email: 'borrower.json@gmail.com',
          password: 'JsonBorrowerPassword!789',
        },
        {
          id: 'user-vs-owner',
          label: 'Vườn Sáng · Owner',
          role: 'LENDER_OWNER',
          email: 'vs.missing@gmail.com',
          password: '',
        },
      ]),
    );
    expect(Object.keys(parsedArrayJson).sort()).toEqual([
      'user-admin',
      'user-hd-owner',
      'user-vs-owner',
    ]);
    expect(parsedArrayJson['user-admin']).toEqual({
      email: 'admin.json@gmail.com',
      password: 'JsonAdminPassword!123',
    });

    // Auto-detects JSON vs Markdown content
    const parsedFromContent = parseDemoAccountsContent(
      JSON.stringify({
        'user-ma-owner': {
          email: 'ma.owner@gmail.com',
          password: 'MaOwnerPassword!123',
        },
      }),
      '/tmp/demo-accounts.v02.json',
    );
    expect(parsedFromContent['user-ma-owner']).toEqual({
      email: 'ma.owner@gmail.com',
      password: 'MaOwnerPassword!123',
    });

    // Switching from an account with password to one missing password clears old password
    const missingPasswordSwitch = applySampleAccountSelection(
      { fixtureKey: 'user-vs-owner', email: 'user-vs-owner+demo@gmail.com' },
      parsedArrayJson,
    );
    expect(missingPasswordSwitch).toEqual({
      email: 'vs.missing@gmail.com',
      password: '',
      hasPassword: false,
    });

    // Candidate paths include .local/demo-accounts.v02.json and docs/private/demo-accounts.md
    const candidates = getCandidateAccountPaths({ webDir: '/repo/apps/web' });
    expect(
      candidates.some((p) => p.endsWith('/apps/web/.local/demo-accounts.v02.json')),
    ).toBe(true);
    expect(
      candidates.some((p) => p.endsWith('/docs/private/demo-accounts.md')),
    ).toBe(true);
  });

  it('locks dev autofill strictly to localhost + matching Host/Origin and blocks direct credential file access', () => {
    const baseValid = {
      serverHost: '127.0.0.1',
      listeningAddress: '127.0.0.1',
      listeningPort: 5173,
      remoteAddress: '127.0.0.1',
      headers: {
        host: '127.0.0.1:5173',
        origin: 'http://127.0.0.1:5173',
        referer: 'http://127.0.0.1:5173/login',
        'sec-fetch-site': 'same-origin',
      },
    };
    expect(evaluateDevDemoAccess(baseValid).allowed).toBe(true);
    expect(
      evaluateDevDemoAccess({
        ...baseValid,
        serverHost: 'localhost',
        headers: { host: 'localhost:5173', origin: 'http://localhost:5173' },
      }).allowed,
    ).toBe(true);

    // Network-exposed Vite dev server configs MUST disable autofill
    expect(
      evaluateDevDemoAccess({ ...baseValid, serverHost: true }).allowed,
    ).toBe(false);
    expect(
      evaluateDevDemoAccess({ ...baseValid, serverHost: '0.0.0.0' }).allowed,
    ).toBe(false);
    expect(
      evaluateDevDemoAccess({ ...baseValid, serverHost: '::' }).allowed,
    ).toBe(false);
    expect(
      evaluateDevDemoAccess({ ...baseValid, serverHost: '192.168.1.25' })
        .allowed,
    ).toBe(false);
    expect(
      evaluateDevDemoAccess({ ...baseValid, listeningAddress: '0.0.0.0' })
        .allowed,
    ).toBe(false);
    expect(
      evaluateDevDemoAccess({ ...baseValid, remoteAddress: '192.168.1.50' })
        .allowed,
    ).toBe(false);

    // DNS rebinding, cross-origin, wrong-port, cross-site, and proxy headers MUST fail
    expect(
      evaluateDevDemoAccess({
        ...baseValid,
        headers: { ...baseValid.headers, host: 'evil.example:5173' },
      }).allowed,
    ).toBe(false);
    expect(
      evaluateDevDemoAccess({
        ...baseValid,
        headers: { ...baseValid.headers, host: '127.0.0.1:9999' },
      }).allowed,
    ).toBe(false);
    expect(
      evaluateDevDemoAccess({
        ...baseValid,
        headers: { ...baseValid.headers, origin: 'https://evil.example' },
      }).allowed,
    ).toBe(false);
    expect(
      evaluateDevDemoAccess({
        ...baseValid,
        headers: { ...baseValid.headers, origin: 'http://127.0.0.1:3000' },
      }).allowed,
    ).toBe(false);
    expect(
      evaluateDevDemoAccess({
        ...baseValid,
        headers: { ...baseValid.headers, origin: 'null' },
      }).allowed,
    ).toBe(false);
    expect(
      evaluateDevDemoAccess({
        ...baseValid,
        headers: { ...baseValid.headers, 'sec-fetch-site': 'cross-site' },
      }).allowed,
    ).toBe(false);
    expect(
      evaluateDevDemoAccess({
        ...baseValid,
        headers: { ...baseValid.headers, 'x-forwarded-for': '10.0.0.5' },
      }).allowed,
    ).toBe(false);

    // Direct credential file serving MUST be blocked
    const fakeCustomPath = '/tmp/fintrust-fake-demo/custom-accounts.md';
    expect(
      isBlockedCredentialFileRequest(
        '/@fs/Users/admin/fintrust-pr/docs/private/demo-accounts.md',
        [fakeCustomPath],
      ),
    ).toBe(true);
    expect(
      isBlockedCredentialFileRequest(
        '/%40fs/Users/admin/fintrust-pr/docs/private/demo-accounts.md?raw',
        [fakeCustomPath],
      ),
    ).toBe(true);
    expect(
      isBlockedCredentialFileRequest('/@fs/tmp/fintrust-fake-demo/custom-accounts.md', [
        fakeCustomPath,
      ]),
    ).toBe(true);
    expect(isBlockedCredentialFileRequest('/.env.local', [fakeCustomPath])).toBe(
      true,
    );
    expect(
      isBlockedCredentialFileRequest('/.local/demo-accounts.v02.json', [
        fakeCustomPath,
      ]),
    ).toBe(true);
    expect(
      isBlockedCredentialFileRequest('/demo.local.json', [fakeCustomPath]),
    ).toBe(true);
    expect(isBlockedCredentialFileRequest('/.env', [fakeCustomPath])).toBe(true);
    expect(isBlockedCredentialFileRequest('/login', [fakeCustomPath])).toBe(
      false,
    );
    expect(isBlockedCredentialFileRequest('/src/main.tsx', [fakeCustomPath])).toBe(
      false,
    );
  });
});
