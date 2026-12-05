import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  return {
    plugins: [react()],
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      proxy: {
        '/api/v1': {
          target: env.FINTRUST_API_TARGET || 'http://127.0.0.1:4010',
          changeOrigin: true,
        },
        '/api/v2': {
          target: env.FINTRUST_V2_API_TARGET || 'http://127.0.0.1:4420',
          changeOrigin: true,
        },
      },
    },
  };
});
