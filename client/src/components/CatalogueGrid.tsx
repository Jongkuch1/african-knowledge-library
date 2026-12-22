import { useState } from 'react';
import { Link } from 'react-router';
import type { CatalogueAccess, CatalogueBook, CataloguePage } from '../../../shared/types.ts';
import { useApi } from '../api.ts';

const HOW: Record<CatalogueAccess, string> = { read: '', borrow: 'In copyright', find: 'In libraries only' };
const SPINES = ['north', 'west', 'central', 'east', 'south'];

/** Books without a picture get a plain cloth cover with their title, in one of the shelf colours. */
export function Cover({ book }: { book: CatalogueBook }) {
  const [failed, setFailed] = useState(false);
  if (book.cover !== null && !failed) {
    return <img className="cover" src={`https://covers.openlibrary.org/b/id/${book.cover}-M.jpg?default=false`} alt="" loading="lazy" onError={() => setFailed(true)} />;
  }
  const colour = SPINES[[...book.key].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % SPINES.length];
  return <span className={`cover cloth ${colour}`} aria-hidden="true"><span>{book.title}</span></span>;
}

export default function CatalogueGrid({ books, heading: Heading = 'h2' }: { books: CatalogueBook[]; heading?: 'h2' | 'h3' }) {
  return (
    <ul className="book-grid">
      {books.map((b) => (
        <li key={b.key}>
          <Link to={`/books/catalogue/${b.key}`}>
            <Cover book={b} />
            <Heading>{b.title}</Heading>
          </Link>
          <p>{b.author}</p>
          <p className="small">{[b.year, b.access === 'borrow' && b.year !== null && b.year < 1931 ? 'On loan elsewhere' : HOW[b.access]].filter(Boolean).join('. ')}</p>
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
