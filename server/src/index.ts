import { createApp } from './app.ts';
import { ensureAdmin } from './auth.ts';
import { seedCatalogue } from './catalogue.ts';
import { closePool, migrate } from './db.ts';
import { seed } from './seed.ts';

const port = Number(process.env.PORT) || 3000;

await migrate();
console.log((await seed()) ? 'Content loaded into the database' : 'Content is up to date');
await ensureAdmin();

const server = createApp().listen(port, () => console.log(`Maktaba is running on http://localhost:${port}`));

/** The big book catalogue takes longer, so the site opens first and the books follow. */
async function loadCatalogue() {
  console.log((await seedCatalogue()) ? 'Book catalogue loaded' : 'Book catalogue is up to date');
}
const report = (error: unknown) => console.error('The library content could not be loaded', error);
loadCatalogue().catch(report);

// During a deploy the old version can wake up and load its old content over ours. Look again once it's gone.
setTimeout(() => {
  seed().then((changed) => { if (changed) console.log('Content loaded again after the deploy'); }).then(loadCatalogue).catch(report);
}, 5 * 60_000).unref();

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => server.close(() => void closePool().then(() => process.exit(0))));
}
