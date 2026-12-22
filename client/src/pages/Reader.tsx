import { Link, useParams } from 'react-router';
import type { Chapter } from '../../../shared/types.ts';
import { useApi } from '../api.ts';
import { Load, Paragraphs } from '../components/common.tsx';

export default function Reader() {
  const { slug, position } = useParams();
  const chapter = useApi<Chapter>(`/books/${slug}/chapters/${position}`);
  return (
    <Load from={chapter}>
      {(c) => (
        <article className="reading">
          <title>{`${c.title}, ${c.book.title} | Maktaba`}</title>
          <p><Link to={`/books/${c.book.slug}`}>{c.book.title}</Link>, {c.book.author}</p>
          <h1 className="chapter-title">{c.title}</h1>
          <p className="small">Part {c.position} of {c.total}</p>
          <div className="prose book-text"><Paragraphs text={c.body} /></div>
          <nav aria-label="Parts of the book" className="pager">
            {c.position > 1 ? <Link className="button quiet" to={`/books/${c.book.slug}/read/${c.position - 1}`}>Previous part</Link> : <span />}
            {c.position < c.total
              ? <Link className="button" to={`/books/${c.book.slug}/read/${c.position + 1}`}>Next part</Link>
              : <Link className="button" to={`/books/${c.book.slug}`}>Back to the book page</Link>}
          </nav>
        </article>
      )}
    </Load>
  );
}
