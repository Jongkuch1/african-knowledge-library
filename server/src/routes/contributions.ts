import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { isOpenWiki, type Contribution, type Report } from '../../../shared/types.ts';
import { requireAdmin, requireUser } from '../auth.ts';
import { query, transaction } from '../db.ts';
import { HttpError, idParam, notFound, parse } from '../http.ts';
import { ENTRY_COLUMNS } from '../queries.ts';
import { fold, searchSql, slugify } from '../text.ts';

const router = Router();
const limiter = rateLimit({
  windowMs: 60 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false,
  message: { error: 'You have sent a lot in the last hour. Please try again later.' },
});

const text = (label: string, min: number, max: number) =>
  z.string(`Fill in: ${label}.`).trim().min(min, min > 1 ? `${label}: write at least ${min} characters.` : `Fill in: ${label}.`).max(max, `${label}: use at most ${max} characters.`);
const optional = (max: number) => z.string().trim().max(max).nullish().transform((v) => v || null);
const year = z.number('A year must be a number.').int('A year must be a whole number.').min(-400000).max(2100, 'That year is in the future.').nullish().transform((v) => v ?? null);

const contribution = z.object({
  kind: z.enum(['history', 'state', 'person', 'knowledge'], 'Choose what you are adding.'),
  title: text('Title', 3, 120),
  summary: text('Short summary', 20, 240),
  body: text('Full text', 80, 12000),
  countries: z.array(z.string().regex(/^[A-Z]{2}$/)).min(1, 'Choose at least one country.').max(54),
  startYear: year,
  endYear: year,
  community: optional(120),
  custodians: optional(160),
  consent: z.boolean().default(false),
  sources: z.array(z.object({
    title: text('Source title', 2, 200),
    publisher: text('Who published or told it', 2, 160),
    url: z.string().trim().max(500).nullish().transform((v) => v || null).refine((v) => v === null || /^https?:\/\/\S+$/.test(v), 'A source link must start with http:// or https://')
      .refine((v) => v === null || !isOpenWiki(v), "A page that anyone can edit can't be a source. Link to a book, a museum, a university or a news site."),
  })).min(1, 'Add at least one source.').max(10),
}).superRefine((v, ctx) => {
  if (v.startYear !== null && v.endYear !== null && v.endYear < v.startYear) ctx.addIssue({ code: 'custom', message: 'The end year is before the start year.' });
  if (v.kind === 'knowledge' && !v.community) ctx.addIssue({ code: 'custom', message: 'Name the community this knowledge belongs to.' });
  if (v.kind === 'knowledge' && !v.consent) ctx.addIssue({ code: 'custom', message: 'Confirm that the community agreed to share this in public.' });
});

const CONTRIBUTION_SQL = `SELECT e.id, ${ENTRY_COLUMNS}, e.body, e.custodians, e.status, e.review_note AS "reviewNote", e.created_at AS "createdAt",
  u.name AS contributor,
  COALESCE((SELECT json_agg(json_build_object('title', s.title, 'publisher', s.publisher, 'url', s.url) ORDER BY s.id) FROM sources s WHERE s.entry_id = e.id), '[]') AS sources`;

router.post('/contributions', requireUser, limiter, async (req, res) => {
  const v = parse(contribution, req.body);
  const countries = [...new Set(v.countries)];
  const slug = `${slugify(v.title) || 'entry'}-${randomBytes(3).toString('hex')}`;
  await transaction(async (c) => {
    const { rows } = await c.query<{ n: number }>('SELECT count(*) AS n FROM countries WHERE iso = ANY($1)', [countries]);
    if (rows[0]!.n !== countries.length) throw new HttpError(400, 'One of the countries is unknown.');
    const inserted = await c.query<{ id: number }>(
      `INSERT INTO entries (slug, kind, title, start_year, end_year, summary, body, community, custodians, origin, status, submitted_by, consent, search)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'community','pending',$10,$11, ${searchSql('$12', '$13', '$14')}) RETURNING id`,
      [slug, v.kind, v.title, v.startYear, v.endYear, v.summary, v.body, v.community, v.custodians, req.user!.id, v.consent,
        fold(v.title), fold(`${v.summary} ${v.community ?? ''}`), fold(v.body)],
    );
    const id = inserted.rows[0]!.id;
    await c.query('INSERT INTO entry_countries (entry_id, iso) SELECT $1, unnest($2::text[])', [id, countries]);
    for (const s of v.sources) await c.query('INSERT INTO sources (entry_id, title, publisher, url) VALUES ($1,$2,$3,$4)', [id, s.title, s.publisher, s.url]);
  });
  res.status(201).json({ ok: true });
});

router.get('/contributions/mine', requireUser, async (req, res) => {
  res.json(await query<Contribution>(
    `${CONTRIBUTION_SQL} FROM entries e LEFT JOIN users u ON u.id = e.submitted_by WHERE e.submitted_by = $1 ORDER BY e.created_at DESC`, [req.user!.id]));
});

/** Anyone can report a mistake or ask for community knowledge to be removed, without an account. */
router.post('/reports', limiter, async (req, res) => {
  const v = parse(z.object({ page: z.string().max(200).regex(/^\/[^/\\]/, 'Unknown page.'), message: text('Message', 10, 2000), contact: optional(200) }), req.body);
  const slug = /^\/entries\/([a-z0-9-]+)$/.exec(v.page)?.[1] ?? null;
  await query(`INSERT INTO reports (entry_id, page, message, contact) VALUES ((SELECT id FROM entries WHERE slug = $1), $2, $3, $4)`, [slug, v.page, v.message, v.contact]);
  res.status(201).json({ ok: true });
});

const admin = Router();
admin.use(requireAdmin);

admin.get('/contributions', async (req, res) => {
  const { status } = parse(z.object({ status: z.enum(['pending', 'published', 'rejected', 'hidden']).default('pending') }), req.query);
  // Library entries only need an editor's attention once someone has hidden them.
  res.json(await query<Contribution>(
    `${CONTRIBUTION_SQL}, u.email AS "contributorEmail" FROM entries e LEFT JOIN users u ON u.id = e.submitted_by
     WHERE e.status = $1 AND (e.origin = 'community' OR e.status = 'hidden') ORDER BY e.created_at LIMIT 200`, [status]));
});

admin.post('/entries/:id/status', async (req, res) => {
  const id = idParam(req);
  const v = parse(z.object({ status: z.enum(['published', 'rejected', 'hidden'], 'Unknown decision.'), note: optional(1000) }), req.body);
  if (v.status === 'rejected' && !v.note) throw new HttpError(400, 'Tell the contributor why, so they can fix it.');
  // A library entry has no contributor to answer, so it can be hidden but not rejected.
  const rows = await query(
    `UPDATE entries SET status = $2, review_note = $3, reviewed_by = $4, reviewed_at = now()
     WHERE id = $1 AND (origin = 'community' OR $2 <> 'rejected') RETURNING id`,
    [id, v.status, v.note, req.user!.id],
  );
  if (!rows.length) throw notFound('entry');
  res.json({ ok: true });
});

admin.get('/reports', async (_req, res) => {
  res.json(await query<Report>(
    `SELECT r.id, r.page, r.message, r.contact, r.created_at AS "createdAt", e.id AS "entryId",
       CASE WHEN e.id IS NULL THEN NULL ELSE json_build_object('slug', e.slug, 'title', e.title, 'status', e.status) END AS entry
     FROM reports r LEFT JOIN entries e ON e.id = r.entry_id WHERE r.resolved_at IS NULL ORDER BY r.created_at LIMIT 200`));
});

admin.post('/reports/:id/resolve', async (req, res) => {
  const rows = await query('UPDATE reports SET resolved_at = now() WHERE id = $1 AND resolved_at IS NULL RETURNING id', [idParam(req)]);
  if (!rows.length) throw notFound('report');
  res.json({ ok: true });
});

router.use('/admin', admin);
export default router;
