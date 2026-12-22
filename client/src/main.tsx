import '@fontsource/andika/latin-400.css';
import '@fontsource/andika/latin-ext-400.css';
import '@fontsource/andika/latin-700.css';
import '@fontsource/andika/latin-ext-700.css';
import '@fontsource/gentium-book-plus/latin-400.css';
import '@fontsource/gentium-book-plus/latin-ext-400.css';
import '@fontsource/gentium-book-plus/latin-700.css';
import '@fontsource/gentium-book-plus/latin-ext-700.css';
import './styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import Layout, { PageCrash } from './components/Layout.tsx';
import About from './pages/About.tsx';
import Book from './pages/Book.tsx';
import Books from './pages/Books.tsx';
import Picks from './pages/Picks.tsx';
import Entries from './pages/Entries.tsx';
import CataloguePage from './pages/CatalogueBook.tsx';
import Entry from './pages/Entry.tsx';
import History from './pages/History.tsx';
import Home from './pages/Home.tsx';
import NotFound from './pages/NotFound.tsx';
import Privacy from './pages/Privacy.tsx';
import ScanReader from './pages/ScanReader.tsx';
import Reader from './pages/Reader.tsx';
import Search from './pages/Search.tsx';
import { UserProvider } from './user.tsx';

const router = createBrowserRouter([
  {
    element: <Layout />,
    hydrateFallbackElement: <p className="loading wrap" role="status">Loading</p>,
    children: [
      {
        errorElement: <PageCrash />,
        children: [
          { index: true, element: <Home /> },
          // These pages carry the map outlines or long forms, so they load only when someone opens them.
          { path: 'countries', lazy: async () => ({ Component: (await import('./pages/Countries.tsx')).default }) },
          { path: 'countries/:slug', lazy: async () => ({ Component: (await import('./pages/Country.tsx')).default }) },
          { path: 'contribute', lazy: async () => ({ Component: (await import('./pages/Contribute.tsx')).default }) },
          { path: 'account', lazy: async () => ({ Component: (await import('./pages/Account.tsx')).default }) },
          { path: 'editors', lazy: async () => ({ Component: (await import('./pages/Editors.tsx')).default }) },
          { path: 'history', element: <History /> },
          { path: 'kingdoms', element: <Entries key="state" kind="state" /> },
          { path: 'people', element: <Entries key="person" kind="person" /> },
          { path: 'community-knowledge', element: <Entries key="knowledge" kind="knowledge" /> },
          { path: 'entries/:slug', element: <Entry /> },
          { path: 'books', element: <Books /> },
          { path: 'books/picks', element: <Picks /> },
          { path: 'books/catalogue/:key', element: <CataloguePage /> },
          { path: 'books/:slug', element: <Book /> },
          { path: 'books/catalogue/:key/read', element: <ScanReader /> },
          { path: 'books/:slug/pages', element: <ScanReader /> },
          { path: 'books/:slug/read/:position', element: <Reader /> },
          { path: 'search', element: <Search /> },
          { path: 'about', element: <About /> },
          { path: 'privacy', element: <Privacy /> },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <UserProvider>
      <RouterProvider router={router} />
    </UserProvider>
  </StrictMode>,
);
