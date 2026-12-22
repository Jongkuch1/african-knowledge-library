import { Link, useSearchParams } from 'react-router';
import type { CataloguePage, SearchHit } from '../../../shared/types.ts';
import { useApi } from '../api.ts';
import CatalogueGrid from '../components/CatalogueGrid.tsx';
import { Load } from '../components/common.tsx';
import { KIND_LABEL } from '../format.ts';

const TYPE_LABEL = { ...KIND_LABEL, country: 'Country', event: 'Key date', book: 'Book' };

export default function Search() {
  const q = useSearchParams()[0].get('q')?.trim() ?? '';
  const hits = useApi<SearchHit[]>(q ? `/search?q=${encodeURIComponent(q)}` : null);
  const books = useApi<CataloguePage>(q ? `/catalogue?q=${encodeURIComponent(q)}` : null);
  if (!q) return <><title>Search | Maktaba</title><h1>Search</h1><p>Type a country, a person, a book or a subject in the search box at the top.</p></>;
  return (
    <>
      <title>{`${q} | Search Maktaba`}</title>
      <h1>Results for “{q}”</h1>
      {hits.data && hits.data.length > 0 && books.data && books.data.total > 0 && (
        <p className="jump"><a href="#pages">Pages in this library</a><a href="#books">Published books ({books.data.total.toLocaleString('en')})</a></p>
      )}
      <Load from={hits}>
        {(list) => list.length === 0
          ? <p>{books.data && books.data.total > 0 ? 'No page here matches, only the books below.' : 'Nothing matches yet.'} Try a shorter word or another spelling, or <Link to="/contribute">add it to the library</Link>.</p>
          : (
            <>
              <h2 id="pages" className="gap-top">Pages in this library</h2>
              <p role="status" className="small">{list.length === 60 ? 'The 60 best matches' : `${list.length} ${list.length === 1 ? 'match' : 'matches'}`}</p>
              <ul className="rows">
                {list.map((h, i) => (
                  <li key={i}>
                    <p className="row-side">{TYPE_LABEL[h.type]}</p>
                    <div><h3 className="row-title"><Link to={h.href}>{h.title}</Link></h3><p>{h.text}</p></div>
                  </li>
                ))}
              </ul>
            </>
          )}
      </Load>
      {books.data && books.data.total > 0 && (
        <section id="books">
          <h2>Published books</h2>
          <CatalogueGrid books={books.data.books.slice(0, 6)} heading="h3" />
          <p className="actions"><Link className="button quiet" to={`/books?q=${encodeURIComponent(q)}`}>See {books.data.total === 1 ? 'the book' : `all ${books.data.total.toLocaleString('en')} books`} for “{q}”</Link></p>
        </section>
      )}
    </>
  );
}
