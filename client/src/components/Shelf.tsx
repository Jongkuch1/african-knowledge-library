import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import { REGIONS, type CountryCard } from '../../../shared/types.ts';
import { REGION_CLASS, shortName } from '../format.ts';

/** One spine per country. The more the library holds on a country, the thicker its spine. */
export default function Shelf({ countries }: { countries: CountryCard[] }) {
  return (
    <div className="shelves">
      {REGIONS.map((region) => (
        <section key={region} className={`shelf ${REGION_CLASS[region]}`}>
          <h2>{region}</h2>
          <ul>
            {countries.filter((c) => c.region === region).map((c) => (
              <li key={c.iso} style={{ '--items': c.items } as CSSProperties}>
                <Link to={`/countries/${c.slug}`} aria-label={`${c.name}, ${c.items} items`} title={`${c.name}: ${c.items} items`}>
                  <span>{shortName(c.name)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="shelf-note">A thicker spine means the library holds more on that country. The thin ones are where we need your help most.</p>
    </div>
  );
}
