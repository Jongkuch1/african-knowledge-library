import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { CatalogueAccess, CatalogueBook, CataloguePage } from '../../../shared/types.ts';
import { api, useApi } from '../api.ts';
import { outOfCopyright } from '../format.ts';

const HOW: Record<CatalogueAccess, string> = { read: '', borrow: 'In copyright', find: 'In libraries only' };
const SPINES = ['north', 'west', 'central', 'east', 'south'];

/** Books without a picture get a plain cloth cover with their title, in one of the shelf colours. */
export function Cover({ picture, title }: { picture: string | null | undefined; title: string }) {
  const [tries, setTries] = useState(0);
  if (picture && tries < 2) {
    // The picture servers drop a request now and then, so ask once more before giving up.
    return <img key={tries} className="cover" src={picture} alt="" loading="lazy" onError={() => setTimeout(() => setTries(tries + 1), 1000)} />;
  }
  const colour = SPINES[[...title].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % SPINES.length];
  return <span className={`cover cloth ${colour}`} aria-hidden="true"><span>{title}</span></span>;
}

const AT_ONCE = 24;

/** The covers of these books. Ones nobody has looked for yet are looked up now and show a moment later. */
export function usePictures(books: CatalogueBook[]): (book: CatalogueBook) => string | null | undefined {
  const [found, setFound] = useState<Record<string, string>>({});
  const missing = books.filter((b) => b.picture === null).map((b) => b.key).join(',');
  useEffect(() => {
    if (!missing) return;
    const controller = new AbortController();
    const keys = missing.split(',');
    for (let start = 0; start < keys.length; start += AT_ONCE) {
      api<Record<string, string>>(`/catalogue/pictures?keys=${keys.slice(start, start + AT_ONCE).join(',')}`, { signal: controller.signal })
        .then((more) => setFound((old) => ({ ...old, ...more })), () => { /* the plain cover stays */ });
    }
    return () => controller.abort();
  }, [missing]);
  return (book) => book.picture ?? found[book.key];
}

export default function CatalogueGrid({ books, heading: Heading = 'h2' }: { books: CatalogueBook[]; heading?: 'h2' | 'h3' }) {
  const picture = usePictures(books);
  return (
    <ul className="book-grid">
      {books.map((b) => (
        <li key={b.key}>
          <Link to={`/books/catalogue/${b.key}`}>
            <Cover picture={picture(b)} title={b.title} />
            <Heading>{b.title}</Heading>
          </Link>
          <p>{b.author}</p>
          <p className="small">{[b.year, b.access === 'borrow' && outOfCopyright(b.year) ? 'On loan elsewhere' : HOW[b.access]].filter(Boolean).join('. ')}</p>
          {b.access === 'read' && <Link className="button read" to={`/books/catalogue/${b.key}/read`} aria-label={`Read ${b.title}`}>Read</Link>}
        </li>
      ))}
    </ul>
  );
}

/** The books that open on this site, for the same search or country as the list below it. */
export function ReadNow({ filters, title, limit = 6 }: { filters: URLSearchParams; title: string; limit?: number }) {
  const params = new URLSearchParams(filters);
  params.delete('page');
  params.set('access', 'read');
  const found = useApi<CataloguePage>(`/catalogue?${params}`).data;
  if (!found || found.total === 0) return null;
  return (
    <section className="read-now">
      <h2>{title}</h2>
      <CatalogueGrid books={found.books.slice(0, limit)} heading="h3" />
      {found.total > limit && <p className="actions"><Link className="button quiet" to={`/books?${params}`}>See all {found.total.toLocaleString('en')} books you can read here</Link></p>}
    </section>
  );
}
