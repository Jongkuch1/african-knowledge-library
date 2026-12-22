import { createApp } from './app.ts';
import { ensureAdmin } from './auth.ts';
import { closePool, migrate } from './db.ts';
import { seed } from './seed.ts';

const port = Number(process.env.PORT) || 3000;

await migrate();
console.log((await seed()) ? 'Content loaded into the database' : 'Content is up to date');
await ensureAdmin();

const server = createApp().listen(port, () => console.log(`Maktaba is running on http://localhost:${port}`));

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => server.close(() => void closePool().then(() => process.exit(0))));
}
