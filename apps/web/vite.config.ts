import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { z } from 'zod';

function issuerUrl(env: Record<string, string>): string {
  const issuer = env['AUTH_ISSUER'] ? new URL(env['AUTH_ISSUER']) : null;
  if (
    issuer &&
    (issuer.username ||
      issuer.password ||
      issuer.search ||
      issuer.hash ||
      !['https:', 'http:'].includes(issuer.protocol))
  )
    throw new Error('Invalid AUTH_ISSUER');
  return issuer?.href ?? '';
}

function storageOrigin(env: Record<string, string>, mode: string): string {
  const uploadOrigin = env['WEB_UPLOAD_ORIGIN'] || '';
  if (mode === 'test' && /^http:\/\/127[.]0[.]0[.]1:\d+$/.test(uploadOrigin)) return uploadOrigin;
  if (
    uploadOrigin &&
    (new URL(uploadOrigin).origin !== uploadOrigin || !uploadOrigin.startsWith('https://'))
  )
    throw new Error('Invalid WEB_UPLOAD_ORIGIN');
  return uploadOrigin;
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, fileURLToPath(new URL('../../', import.meta.url)), [
    'API_PORT',
    'AUTH_WEB_ORIGIN',
    'AUTH_ISSUER',
    'WEB_UPLOAD_ORIGIN',
  ]);
  const apiPort = z.coerce
    .number()
    .int()
    .min(1)
    .max(65535)
    .parse(env['API_PORT'] ?? 3000);
  const origin = new URL(env['AUTH_WEB_ORIGIN'] || 'http://127.0.0.1:5173');
  const port = z.coerce
    .number()
    .int()
    .min(1)
    .max(65535)
    .parse(origin.port || 5173);
  const server = {
    host: '127.0.0.1',
    port,
    strictPort: true,
    proxy: { '/api/': { target: 'http://127.0.0.1:' + apiPort } },
  };
  return {
    plugins: [react(), tailwindcss()],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    define: {
      'import.meta.env.AUTH_ISSUER': JSON.stringify(issuerUrl(env)),
      'import.meta.env.WEB_UPLOAD_ORIGIN': JSON.stringify(storageOrigin(env, mode)),
    },
    server,
    preview: server,
  };
});
