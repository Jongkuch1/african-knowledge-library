import { Link, useSearchParams } from 'react-router';
import { REGIONS, type EntryCard, type Kind } from '../../../shared/types.ts';
import { useApi } from '../api.ts';
import { EntryList, Load } from '../components/common.tsx';

const PAGES: Record<Exclude<Kind, 'history'>, { title: string; lead: string }> = {
  state: { title: 'Kingdoms and empires', lead: 'States that Africans built and ran, long before the borders on today\'s map.' },
  person: { title: 'People', lead: 'Leaders, writers and scientists who changed their country or the world.' },
  knowledge: { title: 'Community knowledge', lead: 'What communities know and still practise. Every page names the people it belongs to.' },
};

/** The countries these pages are about, in alphabetical order. */
const countriesIn = (entries: EntryCard[]) =>
  [...new Map(entries.flatMap((e) => e.countries).map((c) => [c.slug, c])).values()].sort((a, b) => a.name.localeCompare(b.name));

export default function Entries({ kind }: { kind: keyof typeof PAGES }) {
  const [params, setParams] = useSearchParams();
  const region = params.get('region') ?? '';
  const entries = useApi<EntryCard[]>(`/entries?kind=${kind}${region ? `&region=${encodeURIComponent(region)}` : ''}`);
  const country = params.get('country') ?? '';
  const page = PAGES[kind];
  const set = (name: string, value: string) => setParams((old) => {
    if (value) old.set(name, value);
    else old.delete(name);
    if (name === 'region') old.delete('country');
    return old;
  }, { replace: true, preventScrollReset: true });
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
          <select value={region} onChange={(e) => set('region', e.target.value)}>
            <option value="">All of Africa</option>
            {REGIONS.map((r) => <option key={r}>{r}</option>)}
          </select>
        </label>
        <label>Country
          <select value={country} onChange={(e) => set('country', e.target.value)}>
            <option value="">Every country</option>
            {countriesIn(entries.data ?? []).map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
          </select>
        </label>
      </div>
      <Load from={entries}>
        {(all) => all.length > 0
          ? <EntryList entries={country ? all.filter((e) => e.countries.some((c) => c.slug === country)) : all} />
          : <p>Nothing here for this region yet. <Link to={`/contribute?kind=${kind}`}>Add the first one</Link></p>}
      </Load>
    </>
  );
}
