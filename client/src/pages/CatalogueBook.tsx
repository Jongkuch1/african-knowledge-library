import { useState } from 'react';
import { Link, useParams } from 'react-router';
import type { CatalogueBookPage } from '../../../shared/types.ts';
import { api, useApi } from '../api.ts';
import CatalogueGrid, { Cover } from '../components/CatalogueGrid.tsx';
import { Load, ScanReader } from '../components/common.tsx';
import { LANGUAGES } from '../format.ts';

/** The pages of a free book, in the Internet Archive's reader. Nothing is loaded from there until the reader asks for it. */
function ReadHere({ book }: { book: CatalogueBookPage }) {
  const [scan, setScan] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function open() {
    setBusy(true);
    setError('');
    try {
      setScan((await api<{ scan: string }>(`/catalogue/${book.key}/scan`)).scan);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }
  if (scan) return <ScanReader scan={scan} title={book.title} />;
  return (
    <div className="actions">
      <button type="button" className="button" disabled={busy} onClick={open}>{busy ? 'Finding the pages' : 'Read it here'}</button>
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  );
}

function CataloguePage({ book: b }: { book: CatalogueBookPage }) {
  const languages = b.languages.flatMap((code) => LANGUAGES[code] ?? []);
  return (
    <article>
      <title>{`${b.title} | Maktaba`}</title>
      <p><Link to="/books">Books</Link></p>
      <div className="book-top">
        <Cover book={b} />
        <div>
          <h1>{b.title}</h1>
          <p className="lead">{b.author}</p>
          <dl className="facts">
            {b.year !== null && <><dt>First published</dt><dd>{b.year}</dd></>}
            {languages.length > 0 && <><dt>{languages.length === 1 ? 'Language' : 'Languages'}</dt><dd>{languages.join(', ')}</dd></>}
            {b.countries.length > 0 && <><dt>{b.countries.length === 1 ? 'Country' : 'Countries'}</dt><dd>{b.countries.map((c, i) => <span key={c.iso}>{i > 0 && ', '}<Link to={`/countries/${c.slug}`}>{c.name}</Link></span>)}</dd></>}
            <dt>Reading it</dt>
            <dd>
              {b.access === 'read' && 'Free. It opens on this page.'}
              {b.access === 'borrow' && 'Still in copyright, so its pages can\'t be shown here. The Internet Archive lends it free with an account.'}
              {b.access === 'find' && 'There is no free copy online. Ask a library or a bookshop for the title and the writer.'}
            </dd>
          </dl>
          {b.access === 'borrow' && <p className="small"><a href={`https://openlibrary.org/works/${b.key}`} rel="noopener">Borrow it on Open Library</a> (leaves Maktaba)</p>}
        </div>
      </div>
      {b.access === 'read' && <ReadHere book={b} />}
      {b.byWriter.length > 0 && <section><h2>More by {b.author}</h2><CatalogueGrid books={b.byWriter} heading="h3" /></section>}
      {b.similar.length > 0 && (
        <section>
          <h2>More about {b.countries[0]!.name}</h2>
          <CatalogueGrid books={b.similar} heading="h3" />
          <p className="actions"><Link className="button quiet" to={`/books?country=${b.countries[0]!.iso}`}>See all {b.countries[0]!.total.toLocaleString('en')} books about {b.countries[0]!.name}</Link></p>
        </section>
      )}
    </article>
  );
}

export default function CatalogueBook() {
  const { key } = useParams();
  const book = useApi<CatalogueBookPage>(`/catalogue/${key}`);
  // The key starts the page afresh for each book, so an open reader closes.
  return <Load from={book}>{(b) => <CataloguePage key={b.key} book={b} />}</Load>;
}
