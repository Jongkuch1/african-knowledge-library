import { Link } from 'react-router';
import type { Home as HomeData } from '../../../shared/types.ts';
import { useApi } from '../api.ts';
import { Load } from '../components/common.tsx';
import Shelf from '../components/Shelf.tsx';

export default function Home() {
  const home = useApi<HomeData>('/home');
  return (
    <>
      <title>Maktaba, a library of Africa</title>
      <div className="hero">
        <h1>Take a country off the shelf</h1>
        <p>History, books and community knowledge from all 54 countries of Africa. Free to read, with sources on every page.</p>
      </div>
      <nav aria-label="Start here" className="doors">
        <Link to="/countries">Pick a country</Link>
        <Link to="/books">Find a book</Link>
        <Link to="/people">Meet the people</Link>
        <Link to="/kingdoms">See the kingdoms</Link>
        <Link to="/history">Follow the history</Link>
      </nav>
      <Load from={home}>
        {({ countries, counts }) => (
          <>
            <Shelf countries={countries} />
            <section className="ways">
              <div>
                <h2><Link to="/history">Walk through the history</Link></h2>
                <p>{counts.events} country events on one timeline, together with the kingdoms and the moments that touched the whole continent.</p>
              </div>
              <div>
                <h2><Link to="/books">Find a book</Link></h2>
                <p>{counts.books.toLocaleString('en')} published books, each with a link to read, borrow or find it. You can read {counts.readable} of them in full on this site.</p>
              </div>
              <div>
                <h2><Link to="/community-knowledge">Learn from communities</Link></h2>
                <p>Farming, building, music, law and medicine, each with the name of the people who keep it.</p>
              </div>
              <div>
                <h2><Link to="/contribute">Add what your people know</Link></h2>
                <p>Send us a story, a person or a practice. An editor checks the sources before it goes on the shelf.</p>
              </div>
            </section>
          </>
        )}
      </Load>
    </>
  );
}
