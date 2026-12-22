import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { loadUser } from './auth.ts';
import { query } from './db.ts';
import { HttpError } from './http.ts';
import account from './routes/account.ts';
import contributions from './routes/contributions.ts';
import library from './routes/library.ts';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  // The Google button needs its script, its frame, a popup that can answer this page, and to see which site it is on.
  const google = 'https://accounts.google.com/gsi/';
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        'script-src': ["'self'", `${google}client`],
        'frame-src': [google, 'https://archive.org'], // free books open in the Internet Archive's reader
        // Book covers come from Open Library, which keeps the pictures on the Internet Archive.
        'img-src': ["'self'", 'data:', 'https://covers.openlibrary.org', 'https://archive.org', 'https://*.archive.org'],
        'connect-src': ["'self'", google],
        'upgrade-insecure-requests': process.env.NODE_ENV === 'production' ? [] : null,
      },
    },
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  }));
  app.use(compression());

  app.get('/api/health', async (_req, res) => {
    await query('SELECT 1');
    res.json({ ok: true });
  });

  const api = express.Router();
  api.use(express.json({ limit: '60kb' }), cookieParser(), loadUser, library, account, contributions);
  api.use((_req, res) => { res.status(404).json({ error: 'Not found.' }); });
  app.use('/api', api);

  // Serve the built React app, and send every other route to index.html.
  const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
  if (existsSync(dist)) {
    app.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }));
    app.use(express.static(dist, { index: false }));
    app.get(/.*/, (_req, res) => res.sendFile('index.html', { root: dist, cacheControl: false, headers: { 'Cache-Control': 'no-cache' } }));
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) return void res.status(err.status).json({ error: err.message });
    const status = typeof err === 'object' && err !== null && 'status' in err ? Number(err.status) : 500;
    if (status === 413) return void res.status(413).json({ error: 'That text is too long to send.' });
    if (status >= 400 && status < 500) return void res.status(status).json({ error: "We couldn't read that request." });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on our side. Try again in a moment.' });
  });
  return app;
}
