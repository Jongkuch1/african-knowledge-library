import { Link, useParams } from 'react-router';
import type { Book as BookData } from '../../../shared/types.ts';
import { useApi } from '../api.ts';
import { Cover } from '../components/CatalogueGrid.tsx';
import { CountryLinks, Load, ReportForm, SaveButton } from '../components/common.tsx';
import { ACCESS_LABEL } from '../format.ts';

const site = (url: string) => new URL(url).hostname.replace(/^www\./, '');
/** Books kept on the Internet Archive open page by page on our site. */
const hasScan = (url: string) => /^https:\/\/archive\.org\/details\/[\w.-]+$/.test(url);

function linkText(book: BookData): string {
  if (book.access === 'library-only') return 'Borrow it on Open Library';
  return `Read it on ${site(book.url)}`;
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
          {b.cover && <div className="book-cover"><Cover picture={b.cover} title={b.title} /></div>}
          <h1>{b.title}</h1>
          <p className="lead">{b.author}, {b.year}</p>
          <p className="actions">
            {b.chapters > 0 && <Link className="button" to={`/books/${b.slug}/read/1`}>Read it here</Link>}
            {hasScan(b.url) && <Link className="button" to={`/books/${b.slug}/pages`}>Read it here</Link>}
            <SaveButton type="book" slug={b.slug} />
          </p>
          {b.chapters === 0 && !hasScan(b.url) && <p className="small"><a href={b.url} rel="noopener">{linkText(b)}</a> (leaves Maktaba)</p>}
          <p>{b.description}</p>
          {b.context && <div className="notice"><h2>Before you read</h2><p>{b.context}</p></div>}
          <dl className="facts">
            <dt>Copyright</dt><dd>{ACCESS_LABEL[b.access]}</dd>
            {b.chapters > 0 && <><dt>Text from</dt><dd><a href={b.url} rel="noopener">{site(b.url)}</a></dd></>}
            <dt>Language</dt><dd>{b.language}</dd>
            <dt>Topics</dt><dd>{b.topics.map((t, i) => <span key={t}>{i > 0 && ', '}<Link to={`/books/picks?topic=${encodeURIComponent(t)}`}>{t}</Link></span>)}</dd>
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
