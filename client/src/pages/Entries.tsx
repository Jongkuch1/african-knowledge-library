import { Link, useSearchParams } from 'react-router';
import { REGIONS, type EntryCard, type Kind } from '../../../shared/types.ts';
import { useApi } from '../api.ts';
import { EntryList, Load } from '../components/common.tsx';

const PAGES: Record<Exclude<Kind, 'history'>, { title: string; lead: string }> = {
  state: { title: 'Kingdoms and empires', lead: 'States that Africans built and ran, long before the borders on today\'s map.' },
  person: { title: 'People', lead: 'Leaders, writers and scientists who changed their country or the world.' },
  knowledge: { title: 'Community knowledge', lead: 'What communities know and still practise. Every page names the people it belongs to.' },
};

export default function Entries({ kind }: { kind: keyof typeof PAGES }) {
  const [params, setParams] = useSearchParams();
  const region = params.get('region') ?? '';
  const entries = useApi<EntryCard[]>(`/entries?kind=${kind}${region ? `&region=${encodeURIComponent(region)}` : ''}`);
  const page = PAGES[kind];
  return (
    <>
      <title>{`${page.title} | Maktaba`}</title>
      <h1>{page.title}</h1>
      <p className="lead">{page.lead}</p>
      {kind === 'knowledge' && (
        <p className="notice">We leave out sacred and restricted knowledge, and we take a page down when the community asks. <Link to="/about#community-knowledge">How we handle it</Link></p>
      )}
      <div className="filters">
        <label>Region
          <select value={region} onChange={(e) => setParams(e.target.value ? { region: e.target.value } : {}, { replace: true, preventScrollReset: true })}>
            <option value="">All of Africa</option>
            {REGIONS.map((r) => <option key={r}>{r}</option>)}
          </select>
        </label>
      </div>
      <Load from={entries}>
        {(list) => list.length > 0
          ? <EntryList entries={list} />
          : <p>Nothing here for this region yet. <Link to={`/contribute?kind=${kind}`}>Add the first one</Link></p>}
      </Load>
    </>
  );
}
