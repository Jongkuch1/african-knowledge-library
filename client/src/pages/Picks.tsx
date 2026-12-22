import { Link, useSearchParams } from 'react-router';
import type { BookCard } from '../../../shared/types.ts';
import { useApi } from '../api.ts';
import { BookList, Load } from '../components/common.tsx';

const FREE = new Set(['public-domain', 'open-licence', 'free-online']);

export default function Picks() {
  const [params, setParams] = useSearchParams();
  const books = useApi<BookCard[]>('/books');
  const topic = params.get('topic') ?? '';
  const access = params.get('read') ?? '';
  const writer = params.get('writer') ?? '';
  const set = (name: string, value: string) => setParams((old) => {
    if (value) old.set(name, value);
    else old.delete(name);
    return old;
  }, { replace: true, preventScrollReset: true });

  return (
    <>
      <title>Books to start with | Maktaba</title>
      <p><Link to="/books">Books</Link></p>
      <h1>Books to start with</h1>
      <p className="lead">These are books we chose and described ourselves, and some of them you can read in full right here. African and diaspora writers come first. Older books by European travellers and officials are here too, because they hold records you can't find elsewhere, and each one carries a note about who wrote it.</p>
      <Load from={books}>
        {(all) => {
          const shown = all.filter((b) =>
            (!topic || b.topics.includes(topic))
            && (!access || (access === 'here' ? b.chapters > 0 : FREE.has(b.access)))
            && (!writer || (writer === 'other' ? b.authorOrigin === null : b.authorOrigin === writer)));
          const topics = [...new Set(all.flatMap((b) => b.topics))].sort();
          return (
            <>
              <div className="filters">
                <label>Topic
                  <select value={topic} onChange={(e) => set('topic', e.target.value)}>
                    <option value="">Every topic</option>{topics.map((t) => <option key={t}>{t}</option>)}
                  </select>
                </label>
                <label>Reading
                  <select value={access} onChange={(e) => set('read', e.target.value)}>
                    <option value="">All books</option><option value="free">Free to read</option>
                    {all.some((b) => b.chapters > 0) && <option value="here">Full text on this site</option>}
                  </select>
                </label>
                <label>Writers
                  <select value={writer} onChange={(e) => set('writer', e.target.value)}>
                    <option value="">All writers</option><option value="African">African</option><option value="Diaspora">Diaspora</option><option value="other">Others</option>
                  </select>
                </label>
              </div>
              <p role="status" className="small">{shown.length} {shown.length === 1 ? 'book' : 'books'}</p>
              {shown.length > 0
                ? <BookList books={shown} />
                : <p>No book fits all of that. <button type="button" className="link" onClick={() => setParams({}, { replace: true })}>Show every book</button></p>}
            </>
          );
        }}
      </Load>
    </>
  );
}
