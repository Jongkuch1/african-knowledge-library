import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, NavLink, Outlet, ScrollRestoration, useLocation, useNavigate } from 'react-router';
import { api } from '../api.ts';
import { useUser } from '../user.tsx';

const NAV = [
  ['/', 'Home'],
  ['/countries', 'Countries'],
  ['/history', 'History'],
  ['/kingdoms', 'Kingdoms'],
  ['/people', 'People'],
  ['/books', 'Books'],
  ['/community-knowledge', 'Community knowledge'],
] as const;

function SearchForm() {
  const navigate = useNavigate();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = String(new FormData(event.currentTarget).get('q') ?? '').trim();
    if (q) navigate(`/search?q=${encodeURIComponent(q)}`);
  }
  return (
    <form className="search" role="search" onSubmit={submit}>
      <label className="visually-hidden" htmlFor="site-search">Search the library</label>
      <input id="site-search" name="q" type="search" placeholder="Search the library" maxLength={200} />
      <button type="submit" className="button">Search</button>
    </form>
  );
}

export default function Layout() {
  const { user, ready, setUser } = useUser();
  const navigate = useNavigate();
  const [logOutError, setLogOutError] = useState('');
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);

  // A new page: close the menu and move keyboard and screen reader focus to its content.
  useEffect(() => {
    setOpen(false);
    if (first.current) first.current = false;
    else main.current?.focus({ preventScroll: true });
  }, [pathname]);

  async function logOut() {
    setLogOutError('');
    try {
      await api('/logout', { method: 'POST' });
      setUser(null);
      setOpen(false);
      navigate('/');
    } catch (e) {
      setLogOutError((e as Error).message);
    }
  }

  return (
    <>
      <a className="skip" href="#main">Skip to the page</a>
      <header className="site-header">
        <div className="wrap header-row">
          <Link to="/" className="brand">
            <img src="/favicon.svg" alt="" width="34" height="34" />Maktaba
          </Link>
          <SearchForm />
          <Link to="/" className="button quiet home-button">Home</Link>
          <button type="button" className="menu-button" aria-expanded={open} aria-controls="site-nav" onClick={() => setOpen(!open)}>
            {open ? 'Close' : 'Menu'}
          </button>
          <nav id="site-nav" aria-label="Main" className={open ? 'nav open' : 'nav'}>
            {NAV.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'}>{label}</NavLink>)}
            <span className="nav-end">
              <NavLink to="/contribute">Contribute</NavLink>
              {user?.role === 'admin' && <NavLink to="/editors">Review</NavLink>}
              <NavLink to="/account">{!ready || user ? 'My library' : 'Log in'}</NavLink>
              {user && <button type="button" className="nav-button" onClick={logOut}>Log out</button>}
            </span>
          </nav>
          {logOutError && <p role="alert" className="error">{logOutError}</p>}
        </div>
      </header>
      <main id="main" ref={main} tabIndex={-1} className="wrap">
        <Outlet />
      </main>
      <footer className="site-footer">
        <div className="wrap">
          <p>Maktaba is Swahili for library. It's free to use and every page names its sources.</p>
          <p><a href="#main">Back to the top</a> <Link to="/about">About and sources</Link> <Link to="/contribute">Add to the library</Link> <Link to="/privacy">Privacy</Link></p>
        </div>
      </footer>
      <ScrollRestoration />
    </>
  );
}

const RELOADED = 'reloaded-at';
const ONE_MINUTE = 60_000;

/** After an update, a tab that was already open asks for page files that are gone. Loading the page once more brings the new ones. */
function shouldReload(): boolean {
  try {
    if (!navigator.onLine || Date.now() - Number(sessionStorage.getItem(RELOADED)) < ONE_MINUTE) return false;
    sessionStorage.setItem(RELOADED, String(Date.now()));
    return true;
  } catch {
    // Without storage we can't tell a first try from a second, so leave it to the reader.
    return false;
  }
}

export function PageCrash() {
  const [reloading, setReloading] = useState(true);
  useEffect(() => {
    if (shouldReload()) location.reload();
    else setReloading(false);
  }, []);
  if (reloading) return <p className="loading" role="status">Loading</p>;
  return (
    <>
      <title>Page not loaded | Maktaba</title>
      <h1>This page didn't load</h1>
      <p>Check your internet connection, then load the page again.</p>
      <button type="button" className="button" onClick={() => location.reload()}>Load again</button>
    </>
  );
}
