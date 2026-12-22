import { useState } from 'react';
import { Link } from 'react-router';
import type { CatalogueAccess, CatalogueBook } from '../../../shared/types.ts';

const HOW: Record<CatalogueAccess, string> = { read: 'Read it here', borrow: 'In copyright, on loan online', find: 'In libraries' };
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
          <p className="small">{b.year !== null && `${b.year}. `}{HOW[b.access]}</p>
        </li>
      ))}
    </ul>
  );
}
