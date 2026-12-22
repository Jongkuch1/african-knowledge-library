import { Link, useParams } from 'react-router';
import type { Book as BookData } from '../../../shared/types.ts';
import { useApi } from '../api.ts';
import { CountryLinks, Load, ReportForm, SaveButton } from '../components/common.tsx';
import { ACCESS_LABEL } from '../format.ts';

function linkText(book: BookData): string {
  if (book.access === 'library-only') return 'About this book';
  return `Read it on ${new URL(book.url).hostname.replace(/^www\./, '')}`;
}

export default function Book() {
  const { slug } = useParams();
  const book = useApi<BookData>(`/books/${slug}`);
  return (
    <Load from={book}>
      {(b) => (
        <article className="reading">
          <title>{`${b.title} | Maktaba`}</title>
          <p><Link to="/books">Books</Link></p>
          <h1>{b.title}</h1>
          <p className="lead">{b.author}, {b.year}</p>
          <p className="actions">
            {b.chapters > 0 && <Link className="button" to={`/books/${b.slug}/read/1`}>Read it here</Link>}
            <a className={b.chapters > 0 ? 'button quiet' : 'button'} href={b.url} rel="noopener">{linkText(b)}</a>
            <SaveButton type="book" slug={b.slug} />
          </p>
          <p>{b.description}</p>
          {b.context && <div className="notice"><h2>Before you read</h2><p>{b.context}</p></div>}
          <dl className="facts">
            <dt>Copyright</dt><dd>{ACCESS_LABEL[b.access]}</dd>
            <dt>Language</dt><dd>{b.language}</dd>
            <dt>Topics</dt><dd>{b.topics.map((t, i) => <span key={t}>{i > 0 && ', '}<Link to={`/books?topic=${encodeURIComponent(t)}`}>{t}</Link></span>)}</dd>
            {b.countries.length > 0 && <><dt>Countries</dt><dd><CountryLinks countries={b.countries} /></dd></>}
          </dl>
          {b.contents.length > 0 && (
            <section>
              <h2>Contents</h2>
              <ol className="contents">{b.contents.map((c) => <li key={c.position}><Link to={`/books/${b.slug}/read/${c.position}`}>{c.title}</Link></li>)}</ol>
            </section>
          )}
          <ReportForm />
        </article>
      )}
    </Load>
  );
}
