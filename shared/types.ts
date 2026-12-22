export const REGIONS = ['Northern Africa', 'Western Africa', 'Central Africa', 'Eastern Africa', 'Southern Africa'] as const;
export type Region = (typeof REGIONS)[number];

export const KINDS = ['history', 'state', 'person', 'knowledge'] as const;
export type Kind = (typeof KINDS)[number];

export const ACCESS = ['public-domain', 'open-licence', 'free-online', 'library-only'] as const;
export type Access = (typeof ACCESS)[number];

/** Pages anyone can edit don't count as a source here. */
export const isOpenWiki = (url: string): boolean => /^https?:\/\/([^/]*\.)?wiki/i.test(url);

export interface Source { title: string; publisher: string; url: string | null }
export interface CountryRef { iso: string; slug: string; name: string }
export interface CountryCard extends CountryRef { region: Region; capital: string; items: number }
export interface CountrySection { heading: string; text: string }
export interface FactGroup { title: string; items: { label: string; value: string }[] }
export interface Heritage { total: number; sites: { name: string; kind: 'cultural' | 'natural' | 'mixed' }[] }
export interface CountryEvent { year: number; title: string; text: string }

export interface EntryCard {
  slug: string; kind: Kind; title: string; summary: string;
  startYear: number | null; endYear: number | null;
  community: string | null; origin: 'library' | 'community'; countries: CountryRef[];
}
export interface Entry extends EntryCard {
  id: number; body: string; custodians: string | null; contributor: string | null; sources: Source[];
}
export interface BookCard {
  slug: string; title: string; author: string; year: number; language: string; access: Access;
  topics: string[]; description: string; authorOrigin: string | null; cover: string | null; chapters: number; countries: CountryRef[];
}
export interface Book extends BookCard { id: number; url: string; context: string | null; contents: { position: number; title: string }[] }
/** How a book in the big catalogue can be read: free online, on loan with a free account, or in a library or shop. */
export const CATALOGUE_ACCESS = ['read', 'borrow', 'find'] as const;
export type CatalogueAccess = (typeof CATALOGUE_ACCESS)[number];
/** picture: null when nobody has looked for a cover yet, empty when there is none. */
export interface CatalogueBook { key: string; title: string; author: string; year: number | null; picture: string | null; access: CatalogueAccess; languages: string[] }
/** scan: where the pages are on the Internet Archive. Null when nobody has looked yet. */
export interface CatalogueBookPage extends CatalogueBook {
  /** The same book with its full text on our own shelf. */
  ours: string | null; scan: string | null; countries: (CountryRef & { total: number })[]; byWriter: CatalogueBook[]; similar: CatalogueBook[] }
/** What the server found on Open Library by itself. */
export interface CatalogueNews { added: number; checkedAt: string | null }
export interface CataloguePage { total: number; page: number; pages: number; books: CatalogueBook[] }

export interface Chapter { position: number; title: string; body: string; total: number; book: { slug: string; title: string; author: string } }

export interface Country extends CountryCard {
  officialName: string; areaKm2: number; population: number | null; populationNote: string; languages: string;
  currency: string; independenceDate: string | null; independenceFrom: string; summary: string;
  sections: CountrySection[]; facts: FactGroup[]; heritage: Heritage;
  events: CountryEvent[]; entries: EntryCard[]; books: BookCard[]; sources: Source[]; catalogue: CataloguePage;
}
export interface TimelineItem { year: number; endYear: number | null; title: string; text: string; href: string; place: string; region: Region | null }
export interface SearchHit { type: 'country' | 'event' | 'book' | Kind; title: string; text: string; href: string }
export interface User { id: number; name: string; email: string; role: 'member' | 'admin'; hasPassword: boolean }
export interface Config { googleClientId: string | null }
export type Status = 'pending' | 'published' | 'rejected' | 'hidden';
export interface Contribution extends Entry { status: Status; reviewNote: string | null; createdAt: string; contributorEmail?: string }
export interface Report { id: number; message: string; contact: string | null; createdAt: string; entry: { slug: string; title: string; status: Status } | null; entryId: number | null; page: string }
/** Some pages of a scanned book. Pages are counted from 1. `image` names the picture of the page at the Internet Archive. */
export interface BookPages {
  title: string; author: string; scan: string; total: number; from: number; firstWords: number;
  pages: { image: string; text: string[] }[];
}
export interface Home { countries: CountryCard[]; books: CatalogueBook[]; kingdoms: EntryCard[]; today: EntryCard[]; counts: { countries: number; entries: number; books: number; events: number; readable: number } }
