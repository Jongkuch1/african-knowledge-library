import { Link } from 'react-router';
import type { CountryCard } from '../../../shared/types.ts';
import map from '../africa.json';
import { REGION_CLASS } from '../format.ts';

/** With countries: a coloured map, where each country can be a link. With only a highlight: a small locator. */
export default function AfricaMap({ countries, links = false, highlight }: { countries?: CountryCard[]; links?: boolean; highlight?: { iso: string; name: string } }) {
  const byIso = new Map(countries?.map((c) => [c.iso, c]));
  return (
    <svg className="map" viewBox={`0 0 ${map.width} ${map.height}`} role={links ? undefined : 'img'} aria-label={links ? undefined : highlight ? `Map of Africa showing ${highlight.name}` : 'Map of Africa'}>
      {map.countries.map((shape) => {
        const country = byIso.get(shape.iso);
        const on = highlight?.iso === shape.iso;
        const className = country ? REGION_CLASS[country.region] : on ? 'on' : shape.iso === 'EH' ? 'disputed' : 'off';
        const drawing = (
          <g className={className}>
            {country && <title>{country.name}</title>}
            <path d={shape.d} />
            {shape.tiny && <circle cx={shape.x} cy={shape.y} r={on ? 7 : 5} />}
          </g>
        );
        // The list beside the map has the same links, so keyboard users don't have to tab through the outlines.
        return country && links
          ? <Link key={shape.iso} to={`/countries/${country.slug}`} tabIndex={-1} aria-hidden="true">{drawing}</Link>
          : <g key={shape.iso}>{drawing}</g>;
      })}
    </svg>
  );
}
