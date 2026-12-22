import type { Access, Kind, Region } from '../../shared/types.ts';

export const REGION_CLASS: Record<Region, string> = {
  'Northern Africa': 'north', 'Western Africa': 'west', 'Central Africa': 'central', 'Eastern Africa': 'east', 'Southern Africa': 'south',
};

export const KIND_LABEL: Record<Kind, string> = { history: 'Event', state: 'Kingdom or empire', person: 'Person', knowledge: 'Community knowledge' };

export const ACCESS_LABEL: Record<Access, string> = {
  'public-domain': 'Free to read, out of copyright',
  'open-licence': 'Free to read, open licence',
  'free-online': 'Free to read on the publisher\'s site',
  'library-only': 'In copyright, find it in a library or shop',
};

/** United States copyright on a published book ends after 95 years, so another year of books is freed every 1 January. */
export const outOfCopyright = (year: number | null): boolean => year !== null && year < new Date().getFullYear() - 95;

export function formatYear(year: number): string {
  if (year <= -10000) return `About ${(-year).toLocaleString('en')} years ago`;
  return year < 0 ? `${-year} BC` : String(year);
}

export function formatSpan(start: number | null, end: number | null): string {
  if (start === null) return end === null ? '' : `Until ${formatYear(end)}`;
  if (end === null || end === start) return formatYear(start);
  if (start < 0 && end < 0 && start > -10000) return `${-start} to ${formatYear(end)}`;
  return `${formatYear(start)} to ${end > 0 && start < 0 ? `AD ${end}` : formatYear(end)}`;
}

export const formatDate = (iso: string): string =>
  new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Names too long for a spine or a filter. */
export const shortName = (name: string): string =>
  ({ 'Democratic Republic of the Congo': 'DR Congo', 'Republic of the Congo': 'Congo', 'Central African Republic': 'Central African Rep.', 'São Tomé and Príncipe': 'São Tomé' })[name] ?? name;

/** Languages by their three-letter library code. */
export const LANGUAGES: Record<string, string> = {
  eng: 'English', fre: 'French', ara: 'Arabic', por: 'Portuguese', swa: 'Swahili', afr: 'Afrikaans', amh: 'Amharic', hau: 'Hausa', ibo: 'Igbo',
  kin: 'Kinyarwanda', mlg: 'Malagasy', sna: 'Shona', som: 'Somali', sot: 'Sotho', tir: 'Tigrinya', tsn: 'Tswana', wol: 'Wolof', xho: 'Xhosa', yor: 'Yoruba', zul: 'Zulu',
  ger: 'German', ita: 'Italian', spa: 'Spanish',
};
