import { Fragment } from 'react';
import { Link, useParams } from 'react-router';
import type { Country as CountryData, Kind } from '../../../shared/types.ts';
import { useApi } from '../api.ts';
import AfricaMap from '../components/AfricaMap.tsx';
import { BookList, EntryList, Load, ReportForm, Sources } from '../components/common.tsx';
import { formatDate, formatYear, REGION_CLASS } from '../format.ts';

const SECTIONS: [Kind, string][] = [
  ['state', 'Kingdoms and empires'],
  ['person', 'People'],
  ['knowledge', 'Community knowledge'],
  ['history', 'Part of a bigger story'],
];

export default function Country() {
  const { slug } = useParams();
  const country = useApi<CountryData>(`/countries/${slug}`);
  return (
    <Load from={country}>
      {(c) => (
        <article className={REGION_CLASS[c.region]}>
          <title>{`${c.name} | Maktaba`}</title>
          <div className="country-top">
            <div>
              <p><Link to="/countries">{c.region}</Link></p>
              <h1 className="spine-title">{c.name}</h1>
              <p className="lead">{c.summary}</p>
              <dl className="facts">
                <dt>Official name</dt><dd>{c.officialName}</dd>
                <dt>Capital</dt><dd>{c.capital}</dd>
                <dt>People</dt><dd>{c.population === null ? c.populationNote : `${c.population.toLocaleString('en')} (${c.populationNote})`}</dd>
                <dt>Area</dt><dd>{c.areaKm2.toLocaleString('en')} km²</dd>
                <dt>Languages</dt><dd>{c.languages}</dd>
                <dt>Money</dt><dd>{c.currency}</dd>
                <dt>Independence</dt><dd>{c.independenceDate ? `${formatDate(c.independenceDate)}, ${c.independenceFrom}` : c.independenceFrom}</dd>
              </dl>
            </div>
            <AfricaMap highlight={c} />
          </div>
          {c.sections.map((s) => <section key={s.heading} className="reading"><h2>{s.heading}</h2><p>{s.text}</p></section>)}
          <section>
            <h2>Key dates</h2>
            <ol className="dates">
              {c.events.map((e, i) => (
                <li key={i}><p className="row-side">{formatYear(e.year)}</p><div><h3>{e.title}</h3><p>{e.text}</p></div></li>
              ))}
            </ol>
          </section>
          {c.facts.length > 0 && (
            <section>
              <h2>{c.name} in detail</h2>
              {c.facts.map((g) => (
                <div key={g.title} className="fact-group">
                  <h3>{g.title}</h3>
                  <dl className="facts">{g.items.map((f) => <Fragment key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></Fragment>)}</dl>
                </div>
              ))}
              <p className="small">Figures are from the last edition of The World Factbook, with the year each one is for.</p>
            </section>
          )}
          {c.heritage.sites.length > 0 && (
            <section>
              <h2>World Heritage sites</h2>
              <ul className="sites">{c.heritage.sites.map((s) => <li key={s.name}>{s.name} <span className="small">{s.kind}</span></li>)}</ul>
            </section>
          )}
          {SECTIONS.map(([kind, title]) => {
            const entries = c.entries.filter((e) => e.kind === kind);
            return entries.length > 0 && <section key={kind}><h2>{title}</h2><EntryList entries={entries} heading="h3" /></section>;
          })}
          <section>
            <h2>Books</h2>
            {c.books.length > 0
              ? <BookList books={c.books} heading="h3" />
              : <p>We don't have a book about {c.name} yet. <Link to="/books">See all the books</Link></p>}
          </section>
          <p className="notice">Know something about {c.name} that belongs here? <Link to={`/contribute?country=${c.iso}`}>Add it to the library</Link></p>
          <Sources sources={c.sources} />
          <ReportForm />
        </article>
      )}
    </Load>
  );
}
