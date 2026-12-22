import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import type { CatalogueBookPage } from '../../../shared/types.ts';
import { api, useApi } from '../api.ts';
import CatalogueGrid, { Cover } from '../components/CatalogueGrid.tsx';
import { Load, ScanReader } from '../components/common.tsx';
import { LANGUAGES } from '../format.ts';

function CataloguePage({ book: b }: { book: CatalogueBookPage }) {
  const wanted = useSearchParams()[0].has('read') && b.access === 'read';
  const [scan, setScan] = useState(wanted && b.scan ? b.scan : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const asked = useRef(false);

  /** Nothing is loaded from the Internet Archive until the reader asks for the book. */
  async function open() {
    setError('');
    if (b.scan) return setScan(b.scan);
    setBusy(true);
    try {
      setScan((await api<{ scan: string }>(`/catalogue/${b.key}/scan`)).scan);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }
  useEffect(() => {
    if (wanted && !b.scan && !asked.current) {
      asked.current = true;
      void open();
    }
  }, []);
  const languages = b.languages.flatMap((code) => LANGUAGES[code] ?? []);
  return (
    <article>
      <title>{`${b.title} | Maktaba`}</title>
      <p><Link to="/books">Books</Link></p>
      {scan && <ScanReader scan={scan} title={b.title} />}
      <div className="book-top">
        <Cover book={b} />
        <div>
          <h1>{b.title}</h1>
          <p className="lead">{b.author}</p>
          {b.access === 'read' && !scan && <p className="actions"><button type="button" className="button big" disabled={busy} onClick={open}>{busy ? 'Finding the pages' : 'Read this book'}</button></p>}
          {error && <p role="alert" className="error">{error}</p>}
          {b.access === 'borrow' && <p className="notice slim">You can't read this one here because it's still in copyright. The Internet Archive may lend it free with an account. <a href={`https://openlibrary.org/works/${b.key}`} rel="noopener">Look there</a></p>}
          {b.access === 'find' && <p className="notice slim">There's no free copy of this one online. Ask a library or a bookshop for it.</p>}
          <dl className="facts">
            {b.year !== null && <><dt>First published</dt><dd>{b.year}</dd></>}
            {languages.length > 0 && <><dt>{languages.length === 1 ? 'Language' : 'Languages'}</dt><dd>{languages.join(', ')}</dd></>}
            {b.countries.length > 0 && <><dt>{b.countries.length === 1 ? 'Country' : 'Countries'}</dt><dd>{b.countries.map((c, i) => <span key={c.iso}>{i > 0 && ', '}<Link to={`/countries/${c.slug}`}>{c.name}</Link></span>)}</dd></>}
          </dl>
        </div>
      </div>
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
