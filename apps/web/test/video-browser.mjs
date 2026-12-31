import { createServer } from 'vite';
import { chromium } from '@playwright/test';
import { resolve } from 'node:path';
import { Readable } from 'node:stream';

export async function openApp(t, { origin, port, storage, media }) {
  process.env.AUTH_WEB_ORIGIN = origin;
  process.env.API_PORT = String(port);
  process.env.WEB_UPLOAD_ORIGIN = storage;
  const server = await createServer({
    root: resolve('apps/web'),
    mode: 'test',
    logLevel: 'error',
    plugins: [
      {
        name: 'local-media-edge',
        configureServer(vite) {
          vite.middlewares.use(async (req, res, next) => {
            if (!req.url.startsWith('/media/')) return next();
            const result = await media(
              new Request(new URL(req.url, origin), { headers: req.headers, method: req.method }),
            );
            res.writeHead(result.status, Object.fromEntries(result.headers));
            if (result.body) Readable.fromWeb(result.body).pipe(res);
            else res.end();
          });
        },
      },
    ],
  });
  await server.listen();
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(async () => {
    await browser.close();
    await server.close();
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(30000);
  return page;
}
