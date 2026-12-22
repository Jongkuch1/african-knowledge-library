import { Link, useSearchParams } from 'react-router';
import type { SearchHit } from '../../../shared/types.ts';
import { useApi } from '../api.ts';
import { Load } from '../components/common.tsx';
import { KIND_LABEL } from '../format.ts';

const TYPE_LABEL = { ...KIND_LABEL, country: 'Country', event: 'Key date', book: 'Book' };

export default function Search() {
  const q = useSearchParams()[0].get('q')?.trim() ?? '';
  const hits = useApi<SearchHit[]>(q ? `/search?q=${encodeURIComponent(q)}` : null);
  if (!q) return <><title>Search | Maktaba</title><h1>Search</h1><p>Type a country, a person, a book or a subject in the search box at the top.</p></>;
  return (
    <>
      <title>{`${q} | Search Maktaba`}</title>
      <h1>Results for “{q}”</h1>
      <Load from={hits}>
        {(list) => list.length === 0
          ? <p>Nothing matches yet. Try a shorter word or another spelling, or <Link to="/contribute">add it to the library</Link>.</p>
          : (
            <>
              <p role="status" className="small">{list.length === 60 ? 'The 60 best matches' : `${list.length} ${list.length === 1 ? 'match' : 'matches'}`}</p>
              <ul className="rows">
                {list.map((h, i) => (
                  <li key={i}>
                    <p className="row-side">{TYPE_LABEL[h.type]}</p>
                    <div><h2 className="row-title"><Link to={h.href}>{h.title}</Link></h2><p>{h.text}</p></div>
                  </li>
                ))}
              </ul>
            </>
          )}
      </Load>
    </>
  );
}
