import { createApp } from './app.ts';
import { ensureAdmin } from './auth.ts';
import { setTimeout as wait } from 'node:timers/promises';
import { fetchBooks, seedCatalogue } from './catalogue.ts';
import { closePool, migrate } from './db.ts';
import { keepFindingPictures } from './pictures.ts';
import { seed } from './seed.ts';

const port = Number(process.env.PORT) || 3000;

await migrate();
console.log((await seed()) ? 'Content loaded into the database' : 'Content is up to date');
await ensureAdmin();

const FETCH_EVERY_MS = 30_000;
const server = createApp().listen(port, () => console.log(`Maktaba is running on http://localhost:${port}`));

/** The big book catalogue takes longer, so the site opens first and the books follow. */
async function loadCatalogue() {
  console.log((await seedCatalogue()) ? 'Book catalogue loaded' : 'Book catalogue is up to date');
}
const report = (error: unknown) => console.error('The library content could not be loaded', error);

/** Keep asking Open Library for new books for as long as the server is awake. One small question at a time, so neither side has to work hard. */
async function keepFetching() {
  while (true) {
    try {
      const { topic, added } = await fetchBooks();
      if (added > 0) console.log(`Added ${added} ${added === 1 ? 'book' : 'books'} from Open Library: ${topic}`);
    } catch (error) {
      console.error('Fetching books failed, trying the next topic later:', (error as Error).message);
    }
    await wait(FETCH_EVERY_MS, undefined, { ref: false });
  }
}
loadCatalogue().catch(report).then(() => { if (process.env.FETCH_BOOKS !== 'false') return Promise.all([keepFetching(), keepFindingPictures()]); });

// During a deploy the old version can wake up and load its old content over ours. Look again once it's gone.
setTimeout(() => {
  seed().then((changed) => { if (changed) console.log('Content loaded again after the deploy'); }).then(loadCatalogue).catch(report);
}, 5 * 60_000).unref();

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => server.close(() => void closePool().then(() => process.exit(0))));
}
