import { Link, useSearchParams } from 'react-router';
import { REGIONS, type TimelineItem } from '../../../shared/types.ts';
import { useApi } from '../api.ts';
import { Load } from '../components/common.tsx';
import { formatSpan, REGION_CLASS } from '../format.ts';

const ERAS: { id: string; title: string; until: number }[] = [
  { id: 'ancient', title: 'Before AD 1', until: 0 },
  { id: 'first-millennium', title: 'AD 1 to 999', until: 999 },
  { id: 'kingdoms', title: '1000 to 1499', until: 1499 },
  { id: 'slave-trade', title: '1500 to 1799', until: 1799 },
  { id: 'nineteenth', title: '1800 to 1883', until: 1883 },
  { id: 'colonial', title: '1884 to 1949', until: 1949 },
  { id: 'independence', title: '1950 to 1979', until: 1979 },
  { id: 'today', title: '1980 to now', until: Infinity },
];

export default function History() {
  const [params, setParams] = useSearchParams();
  const region = params.get('region') ?? '';
  const timeline = useApi<TimelineItem[]>(`/timeline${region ? `?region=${encodeURIComponent(region)}` : ''}`);
  return (
    <>
      <title>History | Maktaba</title>
      <h1>History</h1>
      <p className="lead">One timeline for the continent, from the first people to this decade.</p>
      <div className="filters">
        <label>Region
          <select value={region} onChange={(e) => setParams(e.target.value ? { region: e.target.value } : {}, { replace: true, preventScrollReset: true })}>
            <option value="">All of Africa</option>
            {REGIONS.map((r) => <option key={r}>{r}</option>)}
          </select>
        </label>
      </div>
      <Load from={timeline}>
        {(items) => {
          const eras = ERAS.map((era, i) => ({ ...era, items: items.filter((t) => t.year <= era.until && t.year > (ERAS[i - 1]?.until ?? -Infinity)) }))
            .filter((era) => era.items.length > 0);
          return (
            <>
              <nav aria-label="Periods" className="jump">{eras.map((era) => <a key={era.id} href={`#${era.id}`}>{era.title}</a>)}</nav>
              {eras.map((era) => (
                <section key={era.id} id={era.id}>
                  <h2>{era.title}</h2>
                  <ol className="dates">
                    {era.items.map((t, i) => (
                      <li key={i} className={t.region ? REGION_CLASS[t.region] : 'continent'}>
                        <p className="row-side">{formatSpan(t.year, t.endYear)}</p>
                        <div><h3>{t.title}</h3><p>{t.text}</p><p className="small"><Link to={t.href} aria-label={`${t.place}: ${t.title}`}>{t.place}</Link></p></div>
                      </li>
                    ))}
                  </ol>
                </section>
              ))}
            </>
          );
        }}
      </Load>
    </>
  );
}
