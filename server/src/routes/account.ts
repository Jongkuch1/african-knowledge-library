import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import type { BookCard, Config, EntryCard, User } from '../../../shared/types.ts';
import { checkPassword, DUMMY_HASH, endSession, hashPassword, requireUser, startSession } from '../auth.ts';
import { query } from '../db.ts';
import { googleClientId, readGoogleToken } from '../google.ts';
import { HttpError, notFound, param, parse } from '../http.ts';
import { BOOK_COLUMNS, ENTRY_COLUMNS } from '../queries.ts';

const router = Router();
const USER_COLUMNS = 'id, name, email, role, password_hash IS NOT NULL AS "hasPassword"';
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Too many tries. Wait 15 minutes and try again.' },
});
const name = z.string('Enter your name.').trim().min(1, 'Enter your name.').max(80, 'Use a shorter name.');
const email = z.string('Enter your email.').trim().toLowerCase().max(200).pipe(z.email('Enter a valid email address.'));
const password = z.string('Enter a password.').min(10, 'Use at least 10 characters for the password.').max(200, 'That password is too long.');

router.get('/config', (_req, res) => {
  res.json({ googleClientId: googleClientId() } satisfies Config);
});

router.get('/me', (req, res) => {
  res.json(req.user ?? null);
});

router.post('/register', limiter, async (req, res) => {
  const body = parse(z.object({ name, email, password }), req.body);
  const [user] = await query<User>(
    `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING RETURNING ${USER_COLUMNS}`,
    [body.name, body.email, await hashPassword(body.password)],
  );
  if (!user) throw new HttpError(409, 'There is already an account with that email. Log in instead.');
  await startSession(res, user.id);
  res.status(201).json(user);
});

router.post('/login', limiter, async (req, res) => {
  const body = parse(z.object({ email, password: z.string('Enter your password.').min(1, 'Enter your password.').max(200) }), req.body);
  const [row] = await query<User & { hash: string | null }>(`SELECT ${USER_COLUMNS}, password_hash AS hash FROM users WHERE email = $1`, [body.email]);
  const ok = await checkPassword(body.password, row?.hash ?? DUMMY_HASH);
  if (!row || !ok) throw new HttpError(401, 'The email or password is wrong. If you joined with Google, use the Google button.');
  await startSession(res, row.id);
  res.json({ id: row.id, name: row.name, email: row.email, role: row.role, hasPassword: true } satisfies User);
});

/**
 * Log in with a Google ID token, and make the account the first time.
 * Emails typed into the sign-up form are never checked, so when Google proves who owns one, the old password and
 * sessions are removed. Otherwise someone could register your address first and keep a way into your account.
 */
router.post('/google', limiter, async (req, res) => {
  const { credential } = parse(z.object({ credential: z.string('Google sent no sign-in.').min(1).max(5000) }), req.body);
  const person = await readGoogleToken(credential);
  let [user] = await query<User>(`SELECT ${USER_COLUMNS} FROM users WHERE google_sub = $1`, [person.sub]);
  if (!user) {
    const [existing] = await query<{ id: number; role: User['role']; google_sub: string | null }>('SELECT id, role, google_sub FROM users WHERE email = $1', [person.email]);
    if (existing && (existing.role === 'admin' || existing.google_sub)) throw new HttpError(409, 'That email already belongs to another account here. Log in with its password.');
    if (existing) {
      await query('DELETE FROM sessions WHERE user_id = $1', [existing.id]);
      [user] = await query<User>(`UPDATE users SET google_sub = $1, password_hash = NULL WHERE id = $2 RETURNING ${USER_COLUMNS}`, [person.sub, existing.id]);
    } else {
      // Two clicks can arrive together, so the second one updates nothing and still gets the row back.
      [user] = await query<User>(
        `INSERT INTO users (name, email, google_sub) VALUES ($1, $2, $3) ON CONFLICT (google_sub) DO UPDATE SET google_sub = excluded.google_sub RETURNING ${USER_COLUMNS}`,
        [person.name, person.email, person.sub],
      );
    }
  }
  await startSession(res, user!.id);
  res.json(user);
});

router.post('/logout', async (req, res) => {
  await endSession(req, res);
  res.json({ ok: true });
});

router.patch('/me', requireUser, async (req, res) => {
  const body = parse(z.object({ name }), req.body);
  const [user] = await query<User>(`UPDATE users SET name = $1 WHERE id = $2 RETURNING ${USER_COLUMNS}`, [body.name, req.user!.id]);
  res.json(user);
});

/** Published contributions stay in the library without a name. Unpublished ones are deleted with the account. */
router.delete('/me', requireUser, limiter, async (req, res) => {
  const body = parse(z.object({ password: z.string().max(200).optional() }), req.body);
  const [row] = await query<{ hash: string | null }>('SELECT password_hash AS hash FROM users WHERE id = $1', [req.user!.id]);
  // An account made with Google has no password to ask for.
  if (row?.hash && !(await checkPassword(body.password ?? '', row.hash))) throw new HttpError(401, 'The password is wrong.');
  if (req.user!.role === 'admin') throw new HttpError(400, 'An editor account can only be removed in the database.');
  await query(`DELETE FROM entries WHERE submitted_by = $1 AND status <> 'published'`, [req.user!.id]);
  await query('DELETE FROM users WHERE id = $1', [req.user!.id]);
  await endSession(req, res);
  res.json({ ok: true });
});

router.get('/saved', requireUser, async (req, res) => {
  const [entries, books] = await Promise.all([
    query<EntryCard>(
      `SELECT ${ENTRY_COLUMNS} FROM saved_items s JOIN entries e ON e.id = s.entry_id WHERE s.user_id = $1 AND e.status = 'published' ORDER BY s.created_at DESC`,
      [req.user!.id]),
    query<BookCard>(`SELECT ${BOOK_COLUMNS} FROM saved_items s JOIN books b ON b.id = s.book_id WHERE s.user_id = $1 ORDER BY s.created_at DESC`, [req.user!.id]),
  ]);
  res.json({ entries, books });
});

const savedType = z.enum(['entry', 'book'], 'Unknown item type.');

router.put('/saved/:type/:slug', requireUser, async (req, res) => {
  const type = parse(savedType, req.params.type);
  const [found] = await query<{ id: number }>(
    type === 'entry' ? `SELECT id FROM entries WHERE slug = $1 AND status = 'published'` : 'SELECT id FROM books WHERE slug = $1',
    [param(req, 'slug')],
  );
  if (!found) throw notFound(type);
  await query(`INSERT INTO saved_items (user_id, ${type}_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [req.user!.id, found.id]);
  res.json({ saved: true });
});

router.delete('/saved/:type/:slug', requireUser, async (req, res) => {
  const type = parse(savedType, req.params.type);
  const table = type === 'entry' ? 'entries' : 'books';
  await query(`DELETE FROM saved_items WHERE user_id = $1 AND ${type}_id = (SELECT id FROM ${table} WHERE slug = $2)`, [req.user!.id, param(req, 'slug')]);
  res.json({ saved: false });
});

export default router;
