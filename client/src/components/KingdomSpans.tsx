import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import type { CountryCard, EntryCard } from '../../../shared/types.ts';
import { formatSpan, REGION_CLASS } from '../format.ts';

const FROM = -1100;
const TO = new Date().getFullYear();
const place = (year: number) => ((Math.max(FROM, Math.min(TO, year)) - FROM) / (TO - FROM)) * 100;

/** Each kingdom as a bar on one time line, so you can see which ones stood at the same time. */
export default function KingdomSpans({ kingdoms, countries }: { kingdoms: EntryCard[]; countries: CountryCard[] }) {
  const region = new Map(countries.map((c) => [c.iso, c.region]));
  const dated = kingdoms.filter((k) => k.startYear !== null).sort((a, b) => a.startYear! - b.startYear!);
  return (
    <div className="spans">
      <div className="span-years" aria-hidden="true">{[-1000, 0, 1000].map((y) => <span key={y} style={{ left: `${place(y)}%` }}>{y === 0 ? 'AD 1' : y < 0 ? `${-y} BC` : y}</span>)}</div>
      <ul>
        {dated.map((k) => {
          const home = region.get(k.countries[0]?.iso ?? '');
          const start = place(k.startYear!);
          return (
            <li key={k.slug} className={home && REGION_CLASS[home]} style={{ '--start': `${start}%`, '--width': `${place(k.endYear ?? TO) - start}%` } as CSSProperties}>
              <Link to={`/entries/${k.slug}`}><span className="span-name">{k.title}</span> <span className="small">{k.endYear === null ? `${formatSpan(k.startYear, null)} to today` : formatSpan(k.startYear, k.endYear)}</span></Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
