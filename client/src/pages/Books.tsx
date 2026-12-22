import type { FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { CatalogueNews, CataloguePage, CountryCard } from '../../../shared/types.ts';
import { useApi } from '../api.ts';
import CatalogueGrid, { ReadNow } from '../components/CatalogueGrid.tsx';
import { Load } from '../components/common.tsx';
import { LANGUAGES } from '../format.ts';

const FILTERS = ['q', 'country', 'access', 'language', 'writer', 'added', 'page'] as const;

export default function Books() {
  const [params, setParams] = useSearchParams();
  const get = (name: (typeof FILTERS)[number]) => params.get(name) ?? '';
  const asked = new URLSearchParams(FILTERS.flatMap((name) => (get(name) ? [[name, get(name)]] : [])));
  const result = useApi<CataloguePage>(`/catalogue?${asked}`);
  const news = useApi<CatalogueNews>('/catalogue/news').data;
  const countries = useApi<CountryCard[]>('/countries');
  const country = countries.data?.find((c) => c.iso === get('country'));

  /** Changing a filter always goes back to the first page. */
  function set(name: string, value: string) {
    const next = new URLSearchParams(asked);
    next.delete('page');
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next, { preventScrollReset: true });
  }
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    set('q', String(new FormData(event.currentTarget).get('q') ?? '').trim());
  }
  const pageLink = (page: number) => {
    const next = new URLSearchParams(asked);
    next.set('page', String(page));
    return `/books?${next}`;
  };

  return (
    <>
      <title>{`${country ? `Books about ${country.name}` : 'Books'} | Maktaba`}</title>
      <h1>{country ? `Books about ${country.name}` : 'Books'}</h1>
      <p className="lead">Published books about Africa and its 54 countries. Look for the Read button: those are free and open right here. Most newer books are still in copyright, so we can only tell you about them.</p>
      <p className="jump">
        <Link to="/books/picks">Not sure where to start?</Link>
        {news && news.added > 0 && <Link to="/books?added=new">Just added ({news.added.toLocaleString('en')})</Link>}
        {country && <Link to={`/countries/${country.slug}`}>About {country.name}</Link>}
      </p>
      <div className="tabs" role="group" aria-label="Which books to show">
        {([['', 'All books'], ['read', 'Read here, free'], ['borrow', 'In copyright, on loan']] as const).map(([value, label]) => (
          <button key={value} type="button" aria-pressed={get('access') === value} onClick={() => set('access', value)}>{label}</button>
        ))}
      </div>
      <form className="book-search" role="search" onSubmit={search}>
        <label htmlFor="book-search">Title, writer or subject</label>
        <div><input key={get('q')} id="book-search" name="q" type="search" defaultValue={get('q')} maxLength={200} /><button type="submit" className="button">Find books</button></div>
      </form>
      <div className="filters">
        <label>Country
          <select value={get('country')} onChange={(e) => set('country', e.target.value)}>
            <option value="">All of Africa</option>{countries.data?.map((c) => <option key={c.iso} value={c.iso}>{c.name}</option>)}
          </select>
        </label>
        <label>Writers
          <select value={get('writer')} onChange={(e) => set('writer', e.target.value)}>
            <option value="">All writers</option><option value="african">Well-known African writers</option>
          </select>
        </label>
        <label>Language
          <select value={get('language')} onChange={(e) => set('language', e.target.value)}>
            <option value="">Every language</option>{Object.entries(LANGUAGES).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
        </label>
      </div>
      {news?.checkedAt && <p className="small">Maktaba looks for new books on Open Library by itself. Last check: {new Date(news.checkedAt).toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short' })}.</p>}
      {!get('access') && !get('page') && !get('added') && <ReadNow filters={asked} title="Read one now" />}
      {!get('access') && !get('page') && !get('added') && <h2 className="gap-top">All books</h2>}
      <Load from={result}>
        {({ total, page, pages, books }) => (
          <>
            <p role="status" className="small">
              {total.toLocaleString('en')} {total === 1 ? 'book' : 'books'}{pages > 1 && `, page ${page.toLocaleString('en')} of ${pages.toLocaleString('en')}`}
              {asked.size > (get('page') ? 1 : 0) && <> <button type="button" className="link" onClick={() => setParams({}, { preventScrollReset: true })}>Clear the search</button></>}
            </p>
            {books.length > 0 ? <CatalogueGrid books={books} heading="h3" /> : <p>No book fits all of that. Try fewer words, only the writer's last name, or another country.</p>}
            {pages > 1 && (
              <nav className="pager" aria-label="Pages of books">
                {page > 1 ? <Link className="button quiet" to={pageLink(page - 1)}>Previous page</Link> : <span />}
                {page < pages && <Link className="button" to={pageLink(page + 1)}>Next page</Link>}
              </nav>
            )}
          </>
        )}
      </Load>
    </>
  );
}
