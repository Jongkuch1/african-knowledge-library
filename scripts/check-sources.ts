// Opens the pages each country and entry cites and lists the years that none of them mention: npm run check:sources
// A missing year isn't always a mistake (the page may write "15th century"), but a person should look at it.
import { setTimeout as wait } from 'node:timers/promises';
import type { Source } from '../shared/types.ts';
import { loadContent } from '../server/src/content.ts';

const cache = new Map<string, string>();

async function pageText(source: Source): Promise<string> {
  if (!source.url) return '';
  const cached = cache.get(source.url);
  if (cached !== undefined) return cached;
  const get = () => fetch(source.url!, { headers: { 'User-Agent': 'library-source-check/1.0' }, signal: AbortSignal.timeout(30_000) }).catch(() => null);
  await wait(1500); // some sites turn fast visitors away
  let res = await get();
  if (res?.status === 429) {
    await wait(Math.min(Number(res.headers.get('retry-after')) || 10, 60) * 1000);
    res = await get();
  }
  if (!res?.ok) console.log(`CAN'T OPEN ${res?.status ?? '(no answer)'} ${source.url}`);
  const text = res?.ok ? (await res.text()).replace(/<(style|script)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#160;|&nbsp;/g, ' ') : '';
  cache.set(source.url, text);
  return text;
}

const mentions = (text: string, year: number) => new RegExp(`(?<!\\d)${Math.abs(year)}(?!\\d)`).test(text);

const { countries, entries } = await loadContent();
let missing = 0;
async function check(name: string, sources: Source[], years: { year: number; title: string }[]) {
  let text = '';
  for (const source of sources) text += ` ${await pageText(source)}`;
  for (const { year, title } of years) {
    if (year <= -10000 || mentions(text, year)) continue;
    missing++;
    console.log(`NOT FOUND ${name}: ${year} ${title}`);
  }
}

for (const c of countries) await check(c.name, c.sources, c.events);
for (const e of entries) {
  const years = [e.startYear, e.endYear].filter((y) => y !== null).map((year) => ({ year, title: '' }));
  await check(e.title, e.sources, years);
}
console.log(`${cache.size} pages opened, ${missing} years to check by hand`);
