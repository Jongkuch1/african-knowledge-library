import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import type { BookCard, CountryRef, EntryCard, Source } from '../../../shared/types.ts';
import { api, type Loaded } from '../api.ts';
import { ACCESS_LABEL, formatSpan, shortName } from '../format.ts';
import NotFound from '../pages/NotFound.tsx';
import { useUser, type SavedType } from '../user.tsx';

/** Shows the loading, missing and failed states, then the page itself once there is data. */
export function Load<T>({ from, children }: { from: Loaded<T>; children: (data: T) => ReactNode }) {
  if (from.data !== null) return children(from.data);
  if (from.error?.status === 404) return <NotFound />;
  if (from.error) {
    return (
      <div className="notice" role="alert">
        <p>{from.error.message}</p>
        <button type="button" className="button" onClick={from.reload}>Try again</button>
      </div>
    );
  }
  return <p className="loading" role="status">Loading</p>;
}

export function CountryLinks({ countries }: { countries: CountryRef[] }) {
  return countries.map((c, i) => (
    <span key={c.iso}>{i > 0 && ', '}<Link to={`/countries/${c.slug}`}>{shortName(c.name)}</Link></span>
  ));
}

export function Paragraphs({ text }: { text: string }) {
  return text.split(/\n{2,}/).map((p, i) => (p.startsWith('## ') ? <h2 key={i}>{p.slice(3)}</h2> : <p key={i}>{p}</p>));
}

export function EntryList({ entries, heading: Heading = 'h2' }: { entries: EntryCard[]; heading?: 'h2' | 'h3' }) {
  return (
    <ul className="rows">
      {entries.map((e) => (
        <li key={e.slug}>
          <p className="row-side">{e.kind === 'knowledge' ? e.community : formatSpan(e.startYear, e.endYear)}</p>
          <div>
            <Heading className="row-title"><Link to={`/entries/${e.slug}`}>{e.title}</Link></Heading>
            <p>{e.summary}</p>
            <p className="small">
              {e.countries.length > 8 ? `${e.countries.length} countries` : e.countries.map((c) => shortName(c.name)).join(', ')}
              {e.origin === 'community' && <span className="tag">Added by a reader</span>}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function BookList({ books, heading: Heading = 'h2' }: { books: BookCard[]; heading?: 'h2' | 'h3' }) {
  return (
    <ul className="rows">
      {books.map((b) => (
        <li key={b.slug}>
          <p className="row-side">{b.year}</p>
          <div>
            <Heading className="row-title"><Link to={`/books/${b.slug}`}>{b.title}</Link></Heading>
            <p>{b.author}{b.language !== 'English' && `, in ${b.language}`}</p>
            <p>{b.description}</p>
            <p className="small">{b.chapters > 0 ? 'Read it here in full' : ACCESS_LABEL[b.access]}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** A scanned book in the Internet Archive's reader, inside our own page. */
export function ScanReader({ scan, title }: { scan: string; title: string }) {
  return <iframe className="scan" src={`https://archive.org/embed/${scan}`} title={`Pages of ${title}`} allowFullScreen />;
}

export function Sources({ sources }: { sources: Source[] }) {
  return (
    <section className="sources" id="sources">
      <h2>Sources</h2>
      <ol>
        {sources.map((s, i) => (
          <li key={i}>{s.url ? <a href={s.url} rel="noopener nofollow">{s.title}</a> : s.title}, {s.publisher}</li>
        ))}
      </ol>
    </section>
  );
}

export function SaveButton({ type, slug }: { type: SavedType; slug: string }) {
  const { user, isSaved, toggleSaved } = useUser();
  const [error, setError] = useState('');
  const { pathname } = useLocation();
  if (!user) return <Link className="button quiet" to={`/account?next=${encodeURIComponent(pathname)}`}>Log in to save</Link>;
  const saved = isSaved(type, slug);
  return (
    <>
      <button type="button" className="button quiet" aria-pressed={saved}
        onClick={() => { setError(''); toggleSaved(type, slug).catch((e: Error) => setError(e.message)); }}>
        {saved ? 'Saved' : 'Save'}
      </button>
      {error && <span role="alert" className="error">{error}</span>}
    </>
  );
}

/** Form state shared by every form: one submit at a time, and one message. */
export function useSubmit(action: (form: FormData) => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await action(new FormData(event.currentTarget));
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }
  return { busy, onSubmit, message: error && <p role="alert" className="error">{error}</p> };
}

export function ReportForm() {
  const { pathname } = useLocation();
  const [sent, setSent] = useState(false);
  const { busy, onSubmit, message } = useSubmit(async (form) => {
    await api('/reports', { method: 'POST', body: { page: pathname, message: form.get('message'), contact: form.get('contact') } });
    setSent(true);
  });
  if (sent) return <p role="status" className="report">Sent. An editor will check it.</p>;
  return (
    <details className="report">
      <summary>Report a mistake or ask for this to be removed</summary>
      <form onSubmit={onSubmit}>
        <label>What's wrong, or what should come down?<textarea name="message" rows={4} required minLength={10} maxLength={2000} /></label>
        <label>Your email or phone, if you want an answer<input name="contact" maxLength={200} /></label>
        {message}
        <button type="submit" className="button" disabled={busy}>Send report</button>
      </form>
    </details>
  );
}
