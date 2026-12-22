import { createHash, randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { User } from '../../shared/types.ts';
import { query } from './db.ts';
import { HttpError } from './http.ts';

const COOKIE = 'maktaba_session';
const DAYS = 30;
const COST: ScryptOptions = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

declare module 'express-serve-static-core' {
  interface Request { user?: User }
}

const derive = (password: string, salt: Buffer): Promise<Buffer> =>
  new Promise((resolve, reject) => scrypt(password, salt, 32, COST, (err, key) => (err ? reject(err) : resolve(key))));

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await derive(password, salt)).toString('hex')}`;
}

export async function checkPassword(password: string, stored: string): Promise<boolean> {
  const [salt = '', key = ''] = stored.split(':');
  const expected = Buffer.from(key, 'hex');
  const actual = await derive(password, Buffer.from(salt, 'hex'));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** Compared against when the email is unknown, so both cases take the same time. */
export const DUMMY_HASH = `${'0'.repeat(32)}:${'0'.repeat(64)}`;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const cookieOptions = () => ({ httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production', path: '/' });

export async function startSession(res: Response, userId: number): Promise<void> {
  const token = randomBytes(32).toString('base64url');
  await query('DELETE FROM sessions WHERE expires_at < now()');
  await query(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))`, [hashToken(token), userId, DAYS]);
  res.cookie(COOKIE, token, { ...cookieOptions(), maxAge: DAYS * 24 * 60 * 60 * 1000 });
}

export async function endSession(req: Request, res: Response): Promise<void> {
  const token: unknown = req.cookies?.[COOKIE];
  if (typeof token === 'string') await query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
  res.clearCookie(COOKIE, cookieOptions());
}

export async function loadUser(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const token: unknown = req.cookies?.[COOKIE];
  if (typeof token === 'string') {
    const [user] = await query<User>(
      `SELECT u.id, u.name, u.email, u.role, u.password_hash IS NOT NULL AS "hasPassword" FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.expires_at > now()`,
      [hashToken(token)],
    );
    req.user = user;
  }
  next();
}

export function requireUser(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user) throw new HttpError(401, 'Log in to do this.');
  next();
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user) throw new HttpError(401, 'Log in to do this.');
  if (req.user.role !== 'admin') throw new HttpError(403, 'Only library editors can do this.');
  next();
}

/** Create the first editor from ADMIN_EMAIL and ADMIN_PASSWORD. An existing account is never changed. */
export async function ensureAdmin(): Promise<void> {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) return;
  if (password.length < 10) throw new Error('ADMIN_PASSWORD must have at least 10 characters');
  await query(
    `INSERT INTO users (name, email, password_hash, role) VALUES ('Library editor', $1, $2, 'admin') ON CONFLICT (email) DO NOTHING`,
    [email, await hashPassword(password)],
  );
}
