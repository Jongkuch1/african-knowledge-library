import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import type { Contribution, Status, User } from '../../../shared/types.ts';
import { api, useApi } from '../api.ts';
import GoogleButton from '../components/GoogleButton.tsx';
import { BookList, EntryList, Load, useSubmit } from '../components/common.tsx';
import { formatDate } from '../format.ts';
import { useUser, type SavedItems } from '../user.tsx';

function LogIn() {
  const { setUser } = useUser();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [creating, setCreating] = useState(false);
  const finish = (user: User) => {
    setUser(user);
    const next = params.get('next');
    // Only follow paths on this site.
    if (next && /^\/[^/\\]/.test(next)) navigate(next);
  };
  const { busy, onSubmit, message } = useSubmit(async (form) => {
    finish(await api<User>(creating ? '/register' : '/login', { method: 'POST', body: Object.fromEntries(form) }));
  });
  const title = creating ? 'Create an account' : 'Log in';
  return (
    <div className="narrow">
      <title>{`${title} | Maktaba`}</title>
      <h1>{title}</h1>
      <p>You only need an account to save pages and to add to the library. Reading is open to everyone.</p>
      <GoogleButton onUser={finish} />
      <form onSubmit={onSubmit}>
        {creating && <label>Name shown on what you add<input name="name" autoComplete="name" required maxLength={80} /></label>}
        <label>Email<input name="email" type="email" autoComplete="email" required maxLength={200} /></label>
        <label>Password
          <input name="password" type="password" autoComplete={creating ? 'new-password' : 'current-password'} required minLength={creating ? 10 : 1} maxLength={200} aria-describedby={creating ? 'password-hint' : undefined} />
        </label>
        {creating && <p id="password-hint" className="small">At least 10 characters.</p>}
        {message}
        <button type="submit" className="button" disabled={busy}>{creating ? 'Create account' : 'Log in'}</button>
      </form>
      <p>{creating ? 'Already have an account?' : 'New here?'} <button type="button" className="link" onClick={() => setCreating(!creating)}>{creating ? 'Log in' : 'Create an account'}</button></p>
      <p className="small">See <Link to="/privacy">what we keep about you</Link>.</p>
    </div>
  );
}

const STATUS_TEXT: Record<Status, string> = {
  pending: 'Waiting for an editor', published: 'Published', rejected: 'Not published', hidden: 'Hidden by an editor',
};

function ChangeName({ user }: { user: User }) {
  const { setUser } = useUser();
  const { busy, onSubmit, message } = useSubmit(async (form) => {
    setUser(await api<User>('/me', { method: 'PATCH', body: { name: form.get('name') } }));
  });
  return (
    <details className="report">
      <summary>Change my name</summary>
      <form onSubmit={onSubmit}>
        <label>Name shown on what you add<input name="name" autoComplete="name" defaultValue={user.name} required maxLength={80} /></label>
        {message}
        <button type="submit" className="button" disabled={busy}>Save name</button>
      </form>
    </details>
  );
}

function DeleteAccount({ user }: { user: User }) {
  const { setUser } = useUser();
  const { busy, onSubmit, message } = useSubmit(async (form) => {
    await api('/me', { method: 'DELETE', body: { password: form.get('password') ?? undefined } });
    setUser(null);
  });
  return (
    <details className="report">
      <summary>Delete my account</summary>
      <form onSubmit={onSubmit}>
        <p>Your saved pages and anything still waiting for an editor will be deleted. Published pages stay, without your name.</p>
        {user.hasPassword
          ? <label>Your password<input name="password" type="password" autoComplete="current-password" required /></label>
          : <label className="check"><input name="sure" type="checkbox" required /> Yes, delete my account</label>}
        {message}
        <button type="submit" className="button danger" disabled={busy}>Delete my account</button>
      </form>
    </details>
  );
}

function MyLibrary({ user }: { user: User }) {
  const { setUser } = useUser();
  const saved = useApi<SavedItems>('/saved');
  const mine = useApi<Contribution[]>('/contributions/mine');
  const [error, setError] = useState('');
  return (
    <>
      <title>My library | Maktaba</title>
      <h1>My library</h1>
      <p className="actions">
        <span>Logged in as {user.name}</span>
        <button type="button" className="button quiet" onClick={() => { api('/logout', { method: 'POST' }).then(() => setUser(null), (e: Error) => setError(e.message)); }}>Log out</button>
        {error && <span role="alert" className="error">{error}</span>}
      </p>
      <section>
        <h2>Saved</h2>
        <Load from={saved}>
          {({ entries, books }) => entries.length + books.length === 0
            ? <p>Nothing saved yet. Open any <Link to="/books">book</Link> or <Link to="/people">person</Link> and press Save.</p>
            : <>{entries.length > 0 && <EntryList entries={entries} heading="h3" />}{books.length > 0 && <BookList books={books} heading="h3" />}</>}
        </Load>
      </section>
      <section>
        <h2>What you've added</h2>
        <Load from={mine}>
          {(list) => list.length === 0
            ? <p>Nothing yet. <Link to="/contribute">Add to the library</Link></p>
            : (
              <ul className="rows">
                {list.map((c) => (
                  <li key={c.id}>
                    <p className="row-side">{STATUS_TEXT[c.status]}</p>
                    <div>
                      <h3 className="row-title">{c.status === 'published' ? <Link to={`/entries/${c.slug}`}>{c.title}</Link> : c.title}</h3>
                      <p className="small">Sent {formatDate(c.createdAt)}</p>
                      {c.reviewNote && <p>The editor wrote: {c.reviewNote}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
        </Load>
      </section>
      <ChangeName user={user} />
      {user.role !== 'admin' && <DeleteAccount user={user} />}
    </>
  );
}

export default function Account() {
  const { user, ready } = useUser();
  if (!ready) return <p className="loading" role="status">Loading</p>;
  return user ? <MyLibrary user={user} /> : <LogIn />;
}
