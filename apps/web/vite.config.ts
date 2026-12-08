import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { devDemoAccountsPlugin } from './scripts/devDemoAccountsPlugin.mjs';

export default defineConfig(({ mode }) => {
  const rootEnv = loadEnv(mode, '../..', '');
  const webEnv = loadEnv(mode, '.', '');
  const env = { ...rootEnv, ...webEnv };
  return {
    plugins: [
      react(),
      devDemoAccountsPlugin({
        accountsFile:
          env.FINTRUST_DEMO_ACCOUNTS_FILE || env.FINTRUST_DEMO_LEDGER,
        inlineJson: env.FINTRUST_DEV_DEMO_ACCOUNTS_JSON,
      }),
    ],
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      fs: {
        strict: true,
        allow: ['.', '../../node_modules'],
        deny: [
          '.env',
          '.env.*',
          '*.env',
          '*.pem',
          '*.key',
          '**/docs/private/**',
          '**/demo-accounts.md',
          '**/.runtime/**',
          '**/.local/**',
          '**/*.local.json',
        ],
      },
      proxy: {
        '/api/v1': {
          target: env.FINTRUST_API_TARGET || 'http://127.0.0.1:4010',
          changeOrigin: true,
        },
        '/api/v2': {
          target: env.FINTRUST_V2_API_TARGET || 'http://127.0.0.1:4421',
          changeOrigin: true,
        },
      },
    },
  };
});
