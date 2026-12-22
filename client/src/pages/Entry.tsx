import { Link, useParams } from 'react-router';
import type { Entry as EntryData, Kind } from '../../../shared/types.ts';
import { useApi } from '../api.ts';
import { CountryLinks, Load, Paragraphs, ReportForm, SaveButton, Sources } from '../components/common.tsx';
import { formatSpan } from '../format.ts';

const LIST: Record<Kind, [string, string]> = {
  history: ['/history', 'History'], state: ['/kingdoms', 'Kingdoms and empires'], person: ['/people', 'People'], knowledge: ['/community-knowledge', 'Community knowledge'],
};

export function EntryBody({ entry: e, reviewing = false }: { entry: EntryData; reviewing?: boolean }) {
  return (
    <>
      <dl className="facts">
        {e.community && <><dt>Community</dt><dd>{e.community}</dd></>}
        {e.custodians && <><dt>Kept by</dt><dd>{e.custodians}</dd></>}
        {(e.startYear !== null || e.endYear !== null) && <><dt>{e.kind === 'person' ? 'Lived' : 'When'}</dt><dd>{formatSpan(e.startYear, e.endYear)}{e.kind === 'person' && e.endYear === null && ' to today'}</dd></>}
        <dt>{e.kind === 'state' ? 'Today in' : 'Countries'}</dt>
        <dd>{e.countries.length === 54 ? 'All of Africa' : <CountryLinks countries={e.countries} />}</dd>
        {e.origin === 'community' && <><dt>Added by</dt><dd>{e.contributor ?? 'A reader'}{!reviewing && ', checked by an editor'}</dd></>}
      </dl>
      <div className="prose"><Paragraphs text={e.body} /></div>
    </>
  );
}

export default function Entry() {
  const { slug } = useParams();
  const entry = useApi<EntryData>(`/entries/${slug}`);
  return (
    <Load from={entry}>
      {(e) => (
        <article className="reading">
          <title>{`${e.title} | Maktaba`}</title>
          <p><Link to={LIST[e.kind][0]}>{LIST[e.kind][1]}</Link></p>
          <h1>{e.title}</h1>
          <p className="lead">{e.summary}</p>
          <p className="actions"><SaveButton type="entry" slug={e.slug} /></p>
          <EntryBody entry={e} />
          <Sources sources={e.sources} />
          <ReportForm />
        </article>
      )}
    </Load>
  );
}
