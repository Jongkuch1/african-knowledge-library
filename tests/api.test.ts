import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import request from 'supertest';
import type { CatalogueBookPage, CatalogueNews, CataloguePage, Contribution, Country, EntryCard, Home, Report, SearchHit, TimelineItem } from '../shared/types.ts';
import { createApp } from '../server/src/app.ts';
import { ensureAdmin } from '../server/src/auth.ts';
import { bookPages, pagesFromXml } from '../server/src/book-text.ts';
import { catalogueScan, fetchBooks, seedCatalogue } from '../server/src/catalogue.ts';
import { closePool, migrate, query } from '../server/src/db.ts';
import { useKeys } from '../server/src/google.ts';
import { findPictures, picturesOf } from '../server/src/pictures.ts';
import { seed } from '../server/src/seed.ts';

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://postgres@localhost:5432/maktaba_test';
process.env.DB_SCHEMA = 'maktaba_test';
process.env.ADMIN_EMAIL = 'editor@example.org';
process.env.ADMIN_PASSWORD = 'editor-password-1';

const app = createApp();
const visitor = request(app);
const member = request.agent(app);
const other = request.agent(app);
const editor = request.agent(app);

const knowledge = {
  kind: 'knowledge', title: 'Milk gourds cleaned with smoke', countries: ['SS'], startYear: null, endYear: null,
  community: 'Dinka', custodians: 'Women who keep the milk', consent: true,
  summary: 'Smoke from chosen wood keeps milk gourds clean and sweet.',
  body: 'The gourd is washed, dried in the sun and then held over smoke. This text is long enough to pass the check that asks for eighty characters.',
  sources: [{ title: 'Told by a family elder', publisher: 'Interview, 2026', url: '' }],
};

before(async () => {
  // Only ever drops the schema named above.
  await query('DROP SCHEMA IF EXISTS maktaba_test CASCADE');
  await migrate();
  assert.equal(await seed(), true);
  assert.equal(await seedCatalogue(), true);
  await ensureAdmin();
  await member.post('/api/register').send({ name: 'Achol', email: 'Achol@Example.org', password: 'a-long-password' }).expect(201);
  await other.post('/api/register').send({ name: 'Kofi', email: 'kofi@example.org', password: 'a-long-password' }).expect(201);
  await editor.post('/api/login').send({ email: 'editor@example.org', password: 'editor-password-1' }).expect(200);
});
after(closePool);

test('the shelf has 54 countries and each one opens with facts, dates and sources', async () => {
  const home = (await visitor.get('/api/home').expect(200)).body as Home;
  assert.equal(home.countries.length, 54);
  for (const card of home.countries) {
    const country = (await visitor.get(`/api/countries/${card.slug}`).expect(200)).body as Country;
    assert.equal(country.items, card.items, card.name);
    assert.ok(country.events.length >= 2 && country.sources.length >= 1, card.name);
  }
  await visitor.get('/api/countries/atlantis').expect(404);
});

test('seeding again changes nothing', async () => {
  assert.equal(await seed(), false);
  assert.equal(await seedCatalogue(), false);
});

test('the book catalogue can be searched, filtered and paged', async () => {
  const get = async (q: object) => (await visitor.get('/api/catalogue').query(q).expect(200)).body as CataloguePage;
  const all = await get({});
  assert.ok(all.total > 10_000 && all.books.length === 24);
  const second = await get({ page: 2 });
  assert.ok(second.books.every((b) => !all.books.some((a) => a.key === b.key)));
  const kenya = await get({ country: 'KE' });
  assert.ok(kenya.total > 100 && kenya.total < all.total);
  const free = await get({ country: 'KE', access: 'read' });
  assert.ok(free.total < kenya.total && free.books.every((b) => b.access === 'read'));
  const french = await get({ language: 'fre' });
  assert.ok(french.books.every((b) => b.languages.includes('fre')));
  const achebe = await get({ q: 'achebe things fall apart' });
  assert.match(achebe.books[0]!.title, /things fall apart/i);
  for (const { iso } of ((await visitor.get('/api/home').expect(200)).body as Home).countries) {
    assert.ok((await get({ country: iso })).total > 0, `no books for ${iso}`);
  }
  await visitor.get('/api/catalogue?access=stolen').expect(400);
  await visitor.get('/api/catalogue?page=0').expect(400);
});

test('the server adds new books from Open Library by itself, once each', async () => {
  const known = ((await visitor.get('/api/catalogue?country=KE').expect(200)).body as CataloguePage).books[0]!;
  const asked: string[] = [];
  const openLibrary = async (q: string) => {
    asked.push(q);
    return { n: 4, docs: [
      { key: '/works/OL1TESTW', title: 'A Brand New Book', author_name: ['Wanjiru, Test'], first_publish_year: 2026, edition_count: 1, ebook_access: 'public' },
      { key: '/works/OL2TESTW', title: known.title, author_name: known.author.split(', '), edition_count: 1 },
      { key: '/works/OL3TESTW', title: 'No writer named' },
      { key: '/works/OL4TESTW', title: 'Known Book by Someone, Else Paperback', author_name: ['Someone Else'] },
    ] };
  };
  const noScan = async () => new Map<string, string>();
  assert.equal((await fetchBooks(openLibrary, noScan)).added, 1);
  const [fresh] = ((await visitor.get('/api/catalogue?added=new').expect(200)).body as CataloguePage).books;
  assert.equal(fresh!.access, 'borrow', 'a book without pages never says Read');
  assert.equal((await fetchBooks(openLibrary)).added, 0);
  assert.notEqual(asked[0], asked[1], 'each visit asks about another topic');
  const added = (await visitor.get('/api/catalogue?added=new').expect(200)).body as CataloguePage;
  assert.deepEqual(added.books.map((b) => [b.title, b.author]), [['A Brand New Book', 'Test Wanjiru']]);
  const news = (await visitor.get('/api/catalogue/news').expect(200)).body as CatalogueNews;
  assert.equal(news.added, 1);
  assert.ok(news.checkedAt);
  await assert.rejects(fetchBooks(async () => { throw new Error('offline'); }), /offline/);
  // Loading the file again keeps what the server found.
  await query('UPDATE seed_state SET catalogue_hash = NULL');
  assert.equal(await seedCatalogue(), true);
  assert.equal(((await visitor.get('/api/catalogue/news').expect(200)).body as CatalogueNews).added, 1);
});

test('a book without a cover gets one looked up once, and the answer is remembered', async () => {
  const rows = await query<{ key: string }>("SELECT key FROM catalogue WHERE cover IS NULL AND coalesce(scan, '') = '' AND added_at IS NULL ORDER BY id LIMIT 2");
  const [a, b] = rows.map((r) => r.key) as [string, string];
  const asked: string[][] = [];
  const look = async (keys: string[]) => { asked.push(keys); return new Map([[a, 'https://books.google.com/a']]); };
  await assert.doesNotReject(picturesOf([a, b], async () => { throw new Error('offline'); }));
  assert.deepEqual(await picturesOf([a, b], look), { [a]: 'https://books.google.com/a' });
  assert.deepEqual((await visitor.get(`/api/catalogue/pictures?keys=${a},${b}`).expect(200)).body, { [a]: 'https://books.google.com/a' });
  assert.equal(asked.length, 1, 'a book without a cover is not asked about again');
  assert.equal(((await visitor.get(`/api/catalogue/${b}`).expect(200)).body as CatalogueBookPage).picture, '');
  await visitor.get('/api/catalogue/pictures?keys=nonsense').expect(400);
  await visitor.get('/api/catalogue/pictures').expect(400);
});

test('covers come from Google Books, but not empty pages, and then from the scan', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.startsWith('https://openlibrary.org/')) {
      return Response.json({ docs: [
        { key: '/works/OL1W', isbn: ['9780000000001'] }, { key: '/works/OL2W', oclc: ['22'], ia: ['scan22'] }, { key: '/works/OL3W', isbn: ['3'] }, { key: '/works/OL4W' },
      ] });
    }
    if (url.includes('viewapi')) {
      const found = (id: string) => ({ thumbnail_url: `https://books.google.com/books/content?id=${id}&zoom=5` });
      return new Response(`x(${JSON.stringify({ 'ISBN:9780000000001': found('good'), 'OCLC:22': found('empty'), 'ISBN:3': {} })});`);
    }
    return new Response('x'.repeat(url.includes('id=good') ? 9000 : 900));
  });
  const found = await findPictures(['OL1W', 'OL2W', 'OL3W', 'OL4W']);
  assert.deepEqual([...found.keys()].sort(), ['OL1W', 'OL2W']);
  assert.match(found.get('OL1W')!, /books\.google\.com.*id=good/);
  assert.equal(found.get('OL2W'), 'https://archive.org/services/img/scan22');
});

test('every catalogue book has a page, and a free one can be opened on it', async () => {
  const [free] = ((await visitor.get('/api/catalogue?country=KE&access=read').expect(200)).body as CataloguePage).books;
  const page = (await visitor.get(`/api/catalogue/${free!.key}`).expect(200)).body as CatalogueBookPage;
  assert.equal(page.title, free!.title);
  assert.ok(page.countries.some((c) => c.slug === 'kenya' && c.total > 100));
  assert.ok(page.similar.length > 0 && page.similar.every((b) => b.key !== page.key));
  let looked = 0;
  const look = async ([book]: { key: string }[]) => { looked++; return new Map([[book!.key, 'kenya00leys']]); };
  assert.match(page.scan!, /^\w/, 'free books in the file know where their pages are');
  await query('UPDATE catalogue SET scan = NULL WHERE key = $1', [free!.key]);
  assert.equal(await catalogueScan(free!.key, look), 'kenya00leys');
  assert.equal(await catalogueScan(free!.key, look), 'kenya00leys');
  assert.equal(looked, 1, 'the answer is remembered');
  // The word pages come from the Internet Archive, so they have their own test.
  const [lent] = ((await visitor.get('/api/catalogue?country=KE&access=borrow').expect(200)).body as CataloguePage).books;
  await visitor.get(`/api/catalogue/${lent!.key}/pages`).expect(404);
  await visitor.get(`/api/catalogue/${lent!.key}/pages?from=x`).expect(404);
  assert.equal(((await visitor.get('/api/catalogue/OL2849786W').expect(200)).body as CatalogueBookPage).ours, 'native-life-in-south-africa', 'our own full text is offered first');
  await visitor.get('/api/catalogue/OL0W').expect(404);
  await visitor.get('/api/catalogue/nonsense').expect(400);
});

test('lists filter by kind, region and country', async () => {
  const east = (await visitor.get('/api/entries').query({ kind: 'state', region: 'Eastern Africa' }).expect(200)).body as EntryCard[];
  assert.ok(east.length > 0 && east.every((e) => e.kind === 'state'));
  await visitor.get('/api/entries?kind=recipe').expect(400);
  const free = (await visitor.get('/api/books?access=public-domain').expect(200)).body as { access: string }[];
  assert.ok(free.length > 0 && free.every((b) => b.access === 'public-domain'));
});

test('the timeline is in order and respects its limits', async () => {
  const items = (await visitor.get('/api/timeline?from=1000&to=1960').expect(200)).body as TimelineItem[];
  assert.ok(items.length > 50);
  assert.ok(items.every((t, i) => t.year >= 1000 && t.year <= 1960 && (i === 0 || t.year >= items[i - 1]!.year)));
});

test('search ignores accents, matches half words and survives odd input', async () => {
  const find = async (q: string) => (await visitor.get('/api/search').query({ q }).expect(200)).body as SearchHit[];
  assert.ok((await find('sao tome')).some((h) => h.title === 'São Tomé and Príncipe'));
  assert.equal((await find('Nkrum'))[0]!.title, 'Kwame Nkrumah');
  assert.deepEqual(await find("zzzz' | !& (<->"), []);
  await visitor.get('/api/search?q=%20!!').expect(400);
});

test('accounts: bad input, duplicates, wrong password and logout', async () => {
  await visitor.post('/api/register').send({ name: 'X', email: 'x@example.org', password: 'short' }).expect(400);
  await visitor.post('/api/register').send({ name: 'X', email: 'achol@example.org', password: 'a-long-password' }).expect(409);
  await visitor.post('/api/login').send({ email: 'achol@example.org', password: 'not-the-password' }).expect(401);
  await visitor.post('/api/login').send({ email: 'nobody@example.org', password: 'not-the-password' }).expect(401);
  const agent = request.agent(app);
  const login = await agent.post('/api/login').send({ email: 'achol@example.org', password: 'a-long-password' }).expect(200);
  assert.equal(login.body.hash, undefined);
  assert.match(login.headers['set-cookie']![0]!, /HttpOnly; SameSite=Lax/);
  assert.equal((await agent.get('/api/me')).body.name, 'Achol');
  await agent.post('/api/logout').expect(200);
  assert.equal((await agent.get('/api/me')).body, null);
});

test('saved items belong to one reader', async () => {
  await visitor.get('/api/saved').expect(401);
  await member.put('/api/saved/entry/kwame-nkrumah').expect(200);
  await member.put('/api/saved/entry/kwame-nkrumah').expect(200);
  await member.put('/api/saved/entry/nobody').expect(404);
  assert.equal((await member.get('/api/saved')).body.entries.length, 1);
  assert.equal((await other.get('/api/saved')).body.entries.length, 0);
  await member.delete('/api/saved/entry/kwame-nkrumah').expect(200);
  assert.equal((await member.get('/api/saved')).body.entries.length, 0);
});

test('a contribution needs a login, a source, a community and consent', async () => {
  await visitor.post('/api/contributions').send(knowledge).expect(401);
  for (const change of [{ sources: [] }, { community: '' }, { consent: false }, { countries: [] }, { countries: ['XX'] }, { sources: [{ ...knowledge.sources[0], url: 'javascript:alert(1)' }] }, { sources: [{ ...knowledge.sources[0], url: 'https://wiki.example.org/Kush' }] }]) {
    await member.post('/api/contributions').send({ ...knowledge, ...change }).expect(400);
  }
});

test('a contribution is hidden until an editor publishes it, and a report can take it down', async () => {
  await member.post('/api/contributions').send(knowledge).expect(201);
  const [mine] = (await member.get('/api/contributions/mine').expect(200)).body as Contribution[];
  assert.equal(mine!.status, 'pending');
  assert.deepEqual((await other.get('/api/contributions/mine')).body, []);

  const visible = async () => {
    const page = await visitor.get(`/api/entries/${mine!.slug}`);
    const list = (await visitor.get('/api/entries?kind=knowledge&country=SS')).body as EntryCard[];
    const hits = (await visitor.get('/api/search?q=gourds')).body as SearchHit[];
    return [page.status === 200, list.some((e) => e.slug === mine!.slug), hits.some((h) => h.href.endsWith(mine!.slug))];
  };
  assert.deepEqual(await visible(), [false, false, false]);

  await visitor.get('/api/admin/contributions').expect(401);
  await member.get('/api/admin/contributions').expect(403);
  await member.post(`/api/admin/entries/${mine!.id}/status`).send({ status: 'published' }).expect(403);
  await editor.post(`/api/admin/entries/${mine!.id}/status`).send({ status: 'rejected' }).expect(400);

  await editor.post(`/api/admin/entries/${mine!.id}/status`).send({ status: 'published' }).expect(200);
  assert.deepEqual(await visible(), [true, true, true]);

  await visitor.post('/api/reports').send({ page: `/entries/${mine!.slug}`, message: 'Our elders ask you to take this down.', contact: '' }).expect(201);
  const [report] = (await editor.get('/api/admin/reports').expect(200)).body as Report[];
  assert.equal(report!.entryId, mine!.id);
  await editor.post(`/api/admin/entries/${mine!.id}/status`).send({ status: 'hidden' }).expect(200);
  assert.deepEqual(await visible(), [false, false, false]);
  await editor.post(`/api/admin/reports/${report!.id}/resolve`).expect(200);
  assert.deepEqual((await editor.get('/api/admin/reports')).body, []);
});

test('deleting an account removes drafts and the name, and keeps published pages', async () => {
  const agent = request.agent(app);
  await agent.post('/api/register').send({ name: 'Leaving Soon', email: 'leaving@example.org', password: 'a-long-password' }).expect(201);
  await agent.post('/api/contributions').send({ ...knowledge, title: 'Published page' }).expect(201);
  await agent.post('/api/contributions').send({ ...knowledge, title: 'Draft page' }).expect(201);
  const mine = (await agent.get('/api/contributions/mine')).body as Contribution[];
  const published = mine.find((c) => c.title === 'Published page')!;
  await editor.post(`/api/admin/entries/${published.id}/status`).send({ status: 'published' }).expect(200);
  await agent.delete('/api/me').send({ password: 'wrong' }).expect(401);
  await agent.delete('/api/me').send({ password: 'a-long-password' }).expect(200);
  assert.equal((await visitor.get(`/api/entries/${published.slug}`).expect(200)).body.contributor, null);
  assert.equal((await query('SELECT 1 FROM entries WHERE title = $1', ['Draft page'])).length, 0);
});

test('bad requests get a plain message', async () => {
  assert.ok((await visitor.post('/api/login').set('Content-Type', 'application/json').send('{').expect(400)).body.error);
  await visitor.post('/api/reports').send({ page: '//evil.example', message: 'long enough message' }).expect(400);
  await visitor.get('/api/nope').expect(404);
});

test('Google sign-in accepts only tokens Google signed for this site', async () => {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const stranger = await generateKeyPair('RS256');
  useKeys(createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), alg: 'RS256' }] }));
  const token = (change: Record<string, unknown> = {}, { audience = 'client-1', issuer = 'https://accounts.google.com', expires = '1h', key = privateKey } = {}) =>
    new SignJWT({ sub: '1001', email: 'Nyandeng@example.org', email_verified: true, name: 'Nyandeng', ...change })
      .setProtectedHeader({ alg: 'RS256' }).setIssuer(issuer).setAudience(audience).setIssuedAt().setExpirationTime(expires).sign(key);
  const send = async (credential: string, agent = request.agent(app)) => agent.post('/api/google').send({ credential });

  delete process.env.GOOGLE_CLIENT_ID;
  assert.equal((await send(await token())).status, 404);
  process.env.GOOGLE_CLIENT_ID = 'client-1';
  assert.equal((await visitor.get('/api/config')).body.googleClientId, 'client-1');

  for (const bad of [
    'not-a-token', await token({}, { audience: 'another-site' }), await token({}, { issuer: 'https://example.org' }),
    await token({}, { expires: '-1h' }), await token({}, { key: stranger.privateKey }), await token({ email_verified: false }),
  ]) assert.equal((await send(bad)).status, 401);

  const agent = request.agent(app);
  const first = await send(await token(), agent);
  assert.equal(first.status, 200);
  assert.deepEqual([first.body.name, first.body.email, first.body.hasPassword], ['Nyandeng', 'nyandeng@example.org', false]);
  assert.equal((await send(await token({ email: 'new-address@example.org' }))).body.id, first.body.id);
  await visitor.post('/api/login').send({ email: 'nyandeng@example.org', password: 'anything-at-all' }).expect(401);

  assert.equal((await agent.patch('/api/me').send({ name: 'N. Deng' }).expect(200)).body.name, 'N. Deng');
  await agent.delete('/api/me').send({}).expect(200);
  assert.equal((await agent.get('/api/me')).body, null);

  // Someone registered this address before its owner came. The owner's Google login locks them out.
  const squatter = request.agent(app);
  await squatter.post('/api/register').send({ name: 'Squatter', email: 'owner@example.org', password: 'a-long-password' }).expect(201);
  assert.equal((await send(await token({ sub: '1002', email: 'owner@example.org' }))).status, 200);
  assert.equal((await squatter.get('/api/me')).body, null);
  await visitor.post('/api/login').send({ email: 'owner@example.org', password: 'a-long-password' }).expect(401);

  // An editor account can't be taken over this way.
  assert.equal((await send(await token({ sub: '1003', email: 'editor@example.org' }))).status, 409);
});

test('deleting an account with a password needs that password', async () => {
  await other.delete('/api/me').send({}).expect(401);
  await other.delete('/api/me').send({ password: 'a-long-password' }).expect(200);
});

test('a scanned book turns into the text of its pages', async () => {
  const words = ['A TRIP TO MOMBASA\nBy a traveller\n', 'This is a digital copy of a book that was scanned by Google as part of a project\n', ...[1, 2, 3, 4, 5, 6].map((n) => `A  TRIP  TO  MOMBASA  ${n}\nPage  ${n}  begins  with  the  harbour  and  the  gesticu- lating  crowd,  then  walks  on  towards  the  mar-\n`), 'A TRIP TO M0MBASA 7\nket square.\nDigitized by Google\n'];
  let at = 0;
  const index = words.map((w) => [at, (at += w.length), 0, 0]);
  const numbers = [1, 2, 3, 4, 5, 6].map((n) => ({ leafNum: n + 2, pageNumber: String(n) }));
  const files: Record<string, Buffer> = {
    '/metadata/trip': Buffer.from(JSON.stringify({ server: 'ia1.us.archive.org', dir: '/1/items/trip', files: ['_hocr_searchtext.txt.gz', '_hocr_pageindex.json.gz', '_page_numbers.json'].map((end) => ({ name: `trip${end}` })) })),
    '/1/items/trip/trip_hocr_searchtext.txt.gz': gzipSync(words.join('')),
    '/1/items/trip/trip_hocr_pageindex.json.gz': gzipSync(JSON.stringify(index)),
    '/1/items/trip/trip_page_numbers.json': Buffer.from(JSON.stringify({ pages: numbers })),
  };
  let asked = 0;
  const get = async (url: string) => { asked++; return files[new URL(url).pathname]!; };
  const book = await bookPages('trip', undefined, get);
  assert.equal(book.total, 9);
  assert.equal(book.from, 3, 'it opens where the words begin');
  assert.deepEqual(book.pages[0], { image: 'leaf3', text: ['Page 1 begins with the harbour and the gesticulating crowd, then walks on towards the mar-'] });
  assert.deepEqual((await bookPages('trip', 1, get)).pages[0]!.text, ['A TRIP TO MOMBASA', 'By a traveller'], 'the title stays the first time');
  assert.match((await bookPages('trip', 8, get)).pages[0]!.text[0]!, /towards the market$/, 'a word cut by the end of a page is whole again');
  assert.deepEqual((await bookPages('trip', 9, get)).pages[0]!.text, ['square.']);
  assert.equal(asked, 4, 'the book stays in memory');

  const xml = '<OBJECT><PARAGRAPH><LINE><WORD coords="1">Tea </WORD><WORD>&amp;</WORD></LINE><LINE><WORD>bread</WORD></LINE></PARAGRAPH></OBJECT><OBJECT><HIDDENTEXT/></OBJECT>';
  assert.deepEqual(pagesFromXml(xml), ['Tea & bread', '']);
});
