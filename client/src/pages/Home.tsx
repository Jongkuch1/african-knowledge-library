import { lazy, Suspense, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import type { Home as HomeData, Kind } from '../../../shared/types.ts';
import { useApi } from '../api.ts';
import CatalogueGrid from '../components/CatalogueGrid.tsx';
import { Load } from '../components/common.tsx';
import KingdomSpans from '../components/KingdomSpans.tsx';
import { formatSpan } from '../format.ts';

// The map outlines are heavy, so the words and the search box show first.
const AfricaMap = lazy(() => import('../components/AfricaMap.tsx'));

const TODAY: Partial<Record<Kind, string>> = { person: 'A person', state: 'A kingdom', knowledge: 'A practice' };
const ORDER: Kind[] = ['person', 'state', 'knowledge'];

export default function Home() {
  const home = useApi<HomeData>('/home');
  const navigate = useNavigate();
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = String(new FormData(event.currentTarget).get('q') ?? '').trim();
    navigate(q ? `/books?q=${encodeURIComponent(q)}` : '/books');
  }
  return (
    <>
      <title>Maktaba, a library of Africa</title>
      <div className="home-top">
        <div>
          <h1>Read Africa's books and history</h1>
          <p className="lead">Find a book, look up a country, or learn how people lived and ruled. Every page names its sources.</p>
          <p><Link className="button big" to="/books?access=read">Read a free book</Link></p>
          <form className="book-search" role="search" onSubmit={search}>
            <label htmlFor="home-search">Find a book by title, writer or subject</label>
            <div><input id="home-search" name="q" type="search" maxLength={200} /><button type="submit" className="button">Find books</button></div>
          </form>
          <label className="home-country">Or go to a country
            <select defaultValue="" disabled={!home.data} onChange={(e) => navigate(`/countries/${e.target.value}`)}>
              <option value="" disabled>Choose one of the 54</option>
              {home.data?.countries.map((c) => <option key={c.iso} value={c.slug}>{c.name}</option>)}
            </select>
          </label>
        </div>
        <div className="home-map">{home.data && <Suspense><AfricaMap countries={home.data.countries} /></Suspense>}</div>
      </div>
      <Load from={home}>
        {({ countries, books, kingdoms, today, counts }) => (
          <>
            {books.length > 0 && (
              <section className="home-books">
                <h2>Read one now</h2>
                <p>Press Read and the book opens here. No account needed.</p>
                <CatalogueGrid books={books} heading="h3" />
                <p className="actions">
                  <Link className="button" to="/books?access=read">See all {counts.readable.toLocaleString('en')} free books</Link>
                  <Link className="button quiet" to="/books">Search all {counts.books.toLocaleString('en')} books</Link>
                </p>
              </section>
            )}
            <section>
              <h2>Something new today</h2>
              <ul className="today">
                {today.toSorted((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)).map((e) => (
                  <li key={e.slug}>
                    <p className="small">{TODAY[e.kind]}{e.kind === 'knowledge' ? e.community && `, ${e.community}` : e.startYear !== null && `, ${formatSpan(e.startYear, e.endYear)}`}</p>
                    <h3><Link to={`/entries/${e.slug}`}>{e.title}</Link></h3>
                    <p>{e.summary}</p>
                  </li>
                ))}
              </ul>
              <p className="jump"><Link to="/people">All the people</Link><Link to="/community-knowledge">All community knowledge</Link></p>
            </section>
            <section>
              <h2>Three thousand years of kingdoms</h2>
              <p>Each bar shows how long a kingdom lasted. Press one to read about it.</p>
              <KingdomSpans kingdoms={kingdoms} countries={countries} />
              <p className="jump"><Link to="/history">See the whole timeline, with {counts.events} country events</Link></p>
            </section>
            <p className="notice">Do your people know something that isn't here? <Link to="/contribute">Add it to the library</Link></p>
          </>
        )}
      </Load>
    </>
  );
}
