// Checks every content file without needing a database: npm run check:content
import { loadContent } from '../server/src/content.ts';

const { countries, entries, books, texts } = await loadContent();
if (countries.length !== 54) throw new Error(`Expected 54 countries, found ${countries.length}`);
console.log(`Content is valid: ${countries.length} countries, ${entries.length} entries, ${books.length} books, ${texts.length} full texts`);
