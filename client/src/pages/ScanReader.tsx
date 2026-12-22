import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import type { BookPages } from '../../../shared/types.ts';
import { useApi } from '../api.ts';
import { Load } from '../components/common.tsx';

const PER_VIEW = 10;

/** Some browsers refuse to store anything. Reading works without it. */
function remembered(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function remember(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* nothing to do */ }
}

/** Chapter names are mostly printed in capitals on a line of their own. */
const isTitle = (line: string) => line.length < 70 && /\p{Lu}{3}/u.test(line) && line === line.toUpperCase();

function Leaf({ scan, page, number, total, pictures }: { scan: string; page: BookPages['pages'][number]; number: number; total: number; pictures: boolean }) {
  const [large, setLarge] = useState(false);
  const [failed, setFailed] = useState(false);
  const src = (width: number) => `https://archive.org/download/${scan}/page/${page.image}_w${width}.jpg`;
  return (
    <li>
      <p className="leaf-number">Page {number} of {total}</p>
      <div className="prose leaf-words">
        {page.text.map((line, i) => <p key={i} dir="auto" className={isTitle(line) ? 'title-line' : undefined}>{line}</p>)}
        {page.text.length === 0 && <p className="small">There are no words on this page.</p>}
      </div>
      {pictures && (failed ? <p className="small">The picture of this page didn't load.</p> : (
        <button type="button" className={large ? 'leaf-picture large' : 'leaf-picture'} aria-expanded={large} aria-label={`${large ? 'Shrink' : 'Enlarge'} the picture of page ${number}`} onClick={() => setLarge(!large)}>
          <img src={src(large ? 1000 : 400)} alt={`Page ${number} as it was printed`} loading="lazy" width="400" height="620" onError={() => setFailed(true)} />
        </button>
      ))}
    </li>
  );
}

function Pages({ book: b, home, place }: { book: BookPages; home: string; place: string }) {
  const navigate = useNavigate();
  const wordless = b.firstWords === 0;
  const [chosen, setChosen] = useState(() => (remembered('book-pictures') ?? (matchMedia('(min-width: 50rem)').matches ? 'yes' : 'no')) === 'yes');
  const pictures = chosen || wordless;
  useEffect(() => remember(place, String(b.from)), [place, b.from]);

  function go(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const page = Number(new FormData(event.currentTarget).get('page'));
    if (page >= 1) navigate(`?page=${Math.min(page, b.total)}`);
  }
  const last = b.from + b.pages.length - 1;
  // Empty pages are only worth showing when their picture is there too.
  const shown = b.pages.map((page, i) => ({ page, number: b.from + i })).filter(({ page }) => pictures || page.text.length > 0);
  return (
    <article>
      <title>{`Read ${b.title} | Maktaba`}</title>
      <p><Link to={home}>About this book</Link></p>
      <h1 className="chapter-title">{b.title}</h1>
      <p className="lead">{b.author}</p>
      <div className="book-bar">
        <form onSubmit={go} key={b.from}>
          <label htmlFor="page">Page</label>
          <input id="page" name="page" type="number" inputMode="numeric" min={1} max={b.total} defaultValue={b.from} required />
          <span>of {b.total}</span>
          <button type="submit" className="button quiet">Go</button>
        </form>
        {!wordless && (
          <button type="button" className="button quiet" aria-pressed={pictures} onClick={() => { setChosen(!chosen); remember('book-pictures', chosen ? 'no' : 'yes'); }}>
            {pictures ? 'Hide the page pictures' : 'Show the page pictures'}
          </button>
        )}
      </div>
      <p className="small">{wordless
        ? 'Nobody has turned this scan into text yet, so these are pictures of its pages. Press one to make it bigger.'
        : 'This is the book’s own text. A computer read it from the scanned pages, so a few words may be wrong. The page pictures show the original.'}</p>
      {shown.length > 0
        ? <ol className={pictures ? 'leaves with-pictures' : 'leaves'}>{shown.map(({ page, number }) => <Leaf key={number} scan={b.scan} page={page} number={number} total={b.total} pictures={pictures} />)}</ol>
        : <p className="notice">There are no words on pages {b.from} to {last}.</p>}
      <nav aria-label="Pages of the book" className="pager">
        {b.from > 1 ? <Link className="button quiet" to={`?page=${Math.max(1, b.from - PER_VIEW)}`}>Previous pages</Link> : <span />}
        {last < b.total ? <Link className="button" to={`?page=${last + 1}`}>Next pages</Link> : <Link className="button" to={home}>Back to the book page</Link>}
      </nav>
    </article>
  );
}

/** Reads a scanned book as text, with the printed page beside it. It opens where the reader stopped last time. */
export default function ScanReader() {
  const { key, slug } = useParams();
  const [params] = useSearchParams();
  const path = key ? `/catalogue/${key}` : `/books/${slug}`;
  const place = `book-page:${key ?? slug}`;
  const stopped = useMemo(() => remembered(place), [place]);
  const page = params.get('page') ?? stopped;
  const book = useApi<BookPages>(`${path}/pages${page && /^\d+$/.test(page) ? `?from=${page}` : ''}`);
  return <Load from={book}>{(b) => <Pages book={b} home={key ? `/books/catalogue/${key}` : `/books/${slug}`} place={place} />}</Load>;
}
