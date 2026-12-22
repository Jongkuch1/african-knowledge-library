import { Fragment } from 'react';
import { Link, useParams } from 'react-router';
import type { Country as CountryData, CountryCard, Kind } from '../../../shared/types.ts';
import { useApi } from '../api.ts';
import CatalogueGrid, { ReadNow } from '../components/CatalogueGrid.tsx';
import AfricaMap from '../components/AfricaMap.tsx';
import { BookList, EntryList, Load, ReportForm, Sources } from '../components/common.tsx';
import { formatDate, formatYear, REGION_CLASS } from '../format.ts';

const SECTIONS: [Kind, string][] = [
  ['state', 'Kingdoms and empires'],
  ['person', 'People'],
  ['knowledge', 'Community knowledge'],
  ['history', 'Part of a bigger story'],
];

const anchor = (heading: string) => heading.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export default function Country() {
  const { slug } = useParams();
  const country = useApi<CountryData>(`/countries/${slug}`);
  const all = useApi<CountryCard[]>('/countries').data ?? [];
  const at = all.findIndex((c) => c.slug === slug);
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
          <nav aria-label="On this page" className="contents-row">
            <h2>On this page</h2>
            <ul>
              {c.sections.map((s) => <li key={s.heading}><a href={`#${anchor(s.heading)}`}>{s.heading}</a></li>)}
              <li><a href="#key-dates">Key dates</a></li>
              {c.facts.length > 0 && <li><a href="#in-detail">Facts and figures</a></li>}
              {c.heritage.sites.length > 0 && <li><a href="#world-heritage">World Heritage sites</a></li>}
              {SECTIONS.map(([kind, title]) => c.entries.some((e) => e.kind === kind) && <li key={kind}><a href={`#${kind}`}>{title}</a></li>)}
              <li><a href="#books">Books</a></li>
              <li><a href="#sources">Sources</a></li>
            </ul>
          </nav>
          {c.sections.map((s) => <section key={s.heading} id={anchor(s.heading)} className="reading"><h2>{s.heading}</h2><p>{s.text}</p></section>)}
          <section id="key-dates">
            <h2>Key dates</h2>
            <ol className="dates">
              {c.events.map((e, i) => (
                <li key={i}><p className="row-side">{formatYear(e.year)}</p><div><h3>{e.title}</h3><p>{e.text}</p></div></li>
              ))}
            </ol>
          </section>
          {c.facts.length > 0 && (
            <section id="in-detail">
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
            <section id="world-heritage">
              <h2>World Heritage sites</h2>
              <ul className="sites">{c.heritage.sites.map((s) => <li key={s.name}>{s.name} <span className="small">{s.kind}</span></li>)}</ul>
            </section>
          )}
          {SECTIONS.map(([kind, title]) => {
            const entries = c.entries.filter((e) => e.kind === kind);
            return entries.length > 0 && <section key={kind} id={kind}><h2>{title}</h2><EntryList entries={entries} heading="h3" /></section>;
          })}
          <section id="books">
            <ReadNow filters={new URLSearchParams({ country: c.iso })} title={`Books about ${c.name} you can read here`} />
            <h2 className="gap-top">More books about {c.name}</h2>
            {c.books.length > 0 && <BookList books={c.books} heading="h3" />}
            {c.catalogue.books.length > 0 && (
              <>
                <CatalogueGrid books={c.catalogue.books} heading="h3" />
                <p className="actions"><Link className="button" to={`/books?country=${c.iso}`}>See all {c.catalogue.total.toLocaleString('en')} books about {c.name}</Link></p>
              </>
            )}
          </section>
          <p className="notice">Know something about {c.name} that belongs here? <Link to={`/contribute?country=${c.iso}`}>Add it to the library</Link></p>
          <Sources sources={c.sources} />
          <ReportForm />
          <nav className="pager" aria-label="Other countries">
            {all[at - 1] ? <Link className="button quiet" to={`/countries/${all[at - 1]!.slug}`}>Previous: {all[at - 1]!.name}</Link> : <span />}
            {at >= 0 && all[at + 1] && <Link className="button quiet" to={`/countries/${all[at + 1]!.slug}`}>Next: {all[at + 1]!.name}</Link>}
          </nav>
        </article>
      )}
    </Load>
  );
}
