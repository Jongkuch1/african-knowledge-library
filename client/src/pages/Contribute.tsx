import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { CountryCard, Kind } from '../../../shared/types.ts';
import { api, useApi } from '../api.ts';
import { Load, useSubmit } from '../components/common.tsx';
import { useUser } from '../user.tsx';

const CHOICES: [Kind, string][] = [
  ['knowledge', 'Community knowledge: a practice, craft, food, story or law'],
  ['person', 'A person'],
  ['state', 'A kingdom, empire or chiefdom'],
  ['history', 'An event that touched more than one country'],
];

const toYear = (value: FormDataEntryValue | null, era: FormDataEntryValue | null) => (value ? Number(value) * (era === 'BC' ? -1 : 1) : null);

function YearField({ name, label }: { name: string; label: string }) {
  return (
    <fieldset className="year">
      <legend>{label}</legend>
      <input name={name} type="number" min={1} max={400000} step={1} aria-label={label} />
      <select name={`${name}Era`} aria-label={`${label}, AD or BC`}><option>AD</option><option>BC</option></select>
    </fieldset>
  );
}

function ContributeForm({ countries, onSent }: { countries: CountryCard[]; onSent: () => void }) {
  const [params] = useSearchParams();
  const [kind, setKind] = useState<Kind>(CHOICES.find(([k]) => k === params.get('kind'))?.[0] ?? 'knowledge');
  const [chosen, setChosen] = useState<string[]>(countries.some((c) => c.iso === params.get('country')) ? [params.get('country')!] : []);
  const [sources, setSources] = useState([0]);
  const { busy, onSubmit, message } = useSubmit(async (form) => {
    await api('/contributions', {
      method: 'POST',
      body: {
        kind, countries: chosen,
        title: form.get('title'), summary: form.get('summary'), body: form.get('body'),
        startYear: toYear(form.get('startYear'), form.get('startYearEra')),
        endYear: toYear(form.get('endYear'), form.get('endYearEra')),
        community: form.get('community'), custodians: form.get('custodians'), consent: form.get('consent') === 'on',
        sources: sources.map((id) => ({ title: form.get(`source-title-${id}`), publisher: form.get(`source-publisher-${id}`), url: form.get(`source-url-${id}`) })),
      },
    });
    onSent();
  });

  return (
    <form onSubmit={onSubmit} className="long-form">
      <label>What are you adding?
        <select value={kind} onChange={(e) => setKind(e.target.value as Kind)}>{CHOICES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
      </label>
      <label>{kind === 'person' ? 'Name' : 'Title'}<input name="title" required minLength={3} maxLength={120} /></label>
      {kind === 'knowledge' && (
        <>
          <label>Which community does it belong to?<input name="community" required maxLength={120} placeholder="For example: Dinka" /></label>
          <label>Who keeps it alive today, if you know?<input name="custodians" maxLength={160} placeholder="For example: cattle keepers and elders" /></label>
        </>
      )}
      <label>Countries
        <select value="" onChange={(e) => setChosen([...chosen, e.target.value])} required={chosen.length === 0}>
          <option value="">{chosen.length ? 'Add another country' : 'Choose a country'}</option>
          {countries.filter((c) => !chosen.includes(c.iso)).map((c) => <option key={c.iso} value={c.iso}>{c.name}</option>)}
        </select>
      </label>
      {chosen.length > 0 && (
        <ul className="chosen" aria-label="Chosen countries">
          {chosen.map((iso) => {
            const name = countries.find((c) => c.iso === iso)?.name;
            return <li key={iso}>{name} <button type="button" className="link" aria-label={`Remove ${name}`} onClick={() => setChosen(chosen.filter((c) => c !== iso))}>Remove</button></li>;
          })}
        </ul>
      )}
      {kind !== 'knowledge' && (
        <div className="years">
          <YearField name="startYear" label={kind === 'person' ? 'Year of birth' : 'Start year'} />
          <YearField name="endYear" label={kind === 'person' ? 'Year of death' : 'End year'} />
        </div>
      )}
      <label>Short summary, one or two sentences<textarea name="summary" rows={2} required minLength={20} maxLength={240} /></label>
      <label>Full text<textarea name="body" rows={10} required minLength={80} maxLength={12000} aria-describedby="body-hint" /></label>
      <p id="body-hint" className="small">Use your own words, and leave an empty line between paragraphs. Please don't copy from a website or a book.</p>
      <fieldset>
        <legend>Where does this come from?</legend>
        <p className="small">A book, an article, a museum page, or an elder who told you. For a person, write their name only if they agreed.</p>
        {sources.map((id, i) => (
          <div key={id} className="source-row">
            <label>Source {i + 1}<input name={`source-title-${id}`} required minLength={2} maxLength={200} /></label>
            <label>Who published or told it<input name={`source-publisher-${id}`} required minLength={2} maxLength={160} /></label>
            <label>Link, if there is one<input name={`source-url-${id}`} type="url" maxLength={500} placeholder="https://" /></label>
            {sources.length > 1 && <button type="button" className="link" onClick={() => setSources(sources.filter((s) => s !== id))}>Remove source {i + 1}</button>}
          </div>
        ))}
        {sources.length < 10 && <button type="button" className="button quiet" onClick={() => setSources([...sources, Math.max(...sources) + 1])}>Add another source</button>}
      </fieldset>
      {kind === 'knowledge' && (
        <label className="check"><input type="checkbox" name="consent" required /><span>The community, or someone who can speak for it, agreed to share this in public. It isn't sacred, secret or restricted.</span></label>
      )}
      {message}
      <button type="submit" className="button" disabled={busy}>Send to the editors</button>
    </form>
  );
}

export default function Contribute() {
  const { user, ready } = useUser();
  const countries = useApi<CountryCard[]>('/countries');
  const [sent, setSent] = useState(false);
  return (
    <div className="narrow">
      <title>Contribute | Maktaba</title>
      <h1>Add to the library</h1>
      {sent ? (
        <div role="status">
          <p>Sent. An editor will read it and check the sources. You can follow it in <Link to="/account">My library</Link>.</p>
          <button type="button" className="button" onClick={() => setSent(false)}>Add another one</button>
        </div>
      ) : (
        <>
          <p>Tell us about a person, a kingdom, an event or something your community knows. An editor reads it first, and your name goes on the page.</p>
          {!ready ? <p className="loading" role="status">Loading</p>
            : user ? <Load from={countries}>{(list) => <ContributeForm countries={list} onSent={() => { setSent(true); window.scrollTo(0, 0); }} />}</Load>
              : <p><Link className="button" to={`/account?next=${encodeURIComponent('/contribute')}`}>Log in to contribute</Link></p>}
        </>
      )}
    </div>
  );
}
