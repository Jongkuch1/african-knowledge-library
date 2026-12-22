import { useEffect } from 'react';
import { Link, useParams } from 'react-router';
import type { CatalogueBookPage } from '../../../shared/types.ts';
import { api, useApi } from '../api.ts';
import CatalogueGrid, { Cover, usePictures } from '../components/CatalogueGrid.tsx';
import { Load } from '../components/common.tsx';
import { LANGUAGES, outOfCopyright } from '../format.ts';

function CataloguePage({ book: b }: { book: CatalogueBookPage }) {
  // Ask for the words now, so the server has them ready when the reader presses the button.
  useEffect(() => {
    if (b.access === 'read' && !b.ours) api(`/catalogue/${b.key}/pages`).catch(() => { /* the reader says so when the book is opened */ });
  }, []);
  const picture = usePictures([b]);
  const languages = b.languages.flatMap((code) => LANGUAGES[code] ?? []);
  return (
    <article>
      <title>{`${b.title} | Maktaba`}</title>
      <p><Link to="/books">Books</Link></p>
      <div className="book-top">
        <Cover picture={picture(b)} title={b.title} />
        <div>
          <h1>{b.title}</h1>
          <p className="lead">{b.author}</p>
          {!b.ours && b.access === 'read' && <p className="actions"><Link className="button big" to={`/books/catalogue/${b.key}/read`}>Read this book</Link></p>}
          {b.ours && <p className="actions"><Link className="button big" to={`/books/${b.ours}/read/1`}>Read this book</Link></p>}
          {!b.ours && b.access === 'borrow' && <p className="notice slim">{outOfCopyright(b.year) ? "We couldn't find a free copy that opens here." : "You can't read this one here because it's still in copyright."} The Internet Archive may lend it free with an account. <a href={`https://openlibrary.org/works/${b.key}`} rel="noopener">Look there</a></p>}
          {!b.ours && b.access === 'find' && <p className="notice slim">There's no free copy of this one online. Ask a library or a bookshop for it.</p>}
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
  // The key starts the page afresh for each book.
  return <Load from={book}>{(b) => <CataloguePage key={b.key} book={b} />}</Load>;
}
