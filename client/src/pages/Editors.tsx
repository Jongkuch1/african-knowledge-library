import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { Contribution, Report } from '../../../shared/types.ts';
import { api, useApi } from '../api.ts';
import { Load, Sources, useSubmit } from '../components/common.tsx';
import { formatDate, KIND_LABEL } from '../format.ts';
import { useUser } from '../user.tsx';
import { EntryBody } from './Entry.tsx';
import NotFound from './NotFound.tsx';

function Review({ item, onDone }: { item: Contribution; onDone: () => void }) {
  const [status, setStatus] = useState('published');
  const { busy, onSubmit, message } = useSubmit(async (form) => {
    await api(`/admin/entries/${item.id}/status`, { method: 'POST', body: { status, note: form.get('note') } });
    onDone();
  });
  return (
    <li className="review">
      <h2>{item.title}</h2>
      <p className="small">{KIND_LABEL[item.kind]}, {item.origin === 'library' ? 'from the library itself' : `sent ${formatDate(item.createdAt)} by ${item.contributor ?? 'a deleted account'}${item.contributorEmail ? ` (${item.contributorEmail})` : ''}`}</p>
      <p>{item.summary}</p>
      <EntryBody entry={item} reviewing />
      <Sources sources={item.sources} />
      <form onSubmit={onSubmit}>
        <label>Note to the contributor<textarea name="note" rows={2} maxLength={1000} defaultValue={item.reviewNote ?? ''} /></label>
        {message}
        <p className="actions">
          <button type="submit" className="button" disabled={busy} onClick={() => setStatus('published')}>Publish</button>
          {item.status === 'pending' && <button type="submit" className="button quiet" disabled={busy} onClick={() => setStatus('rejected')}>Don't publish</button>}
        </p>
      </form>
    </li>
  );
}

function Queue({ status }: { status: 'pending' | 'hidden' }) {
  const list = useApi<Contribution[]>(`/admin/contributions?status=${status}`);
  return (
    <Load from={list}>
      {(items) => items.length === 0
        ? <p>{status === 'pending' ? 'Nothing is waiting. New contributions show up here.' : 'No page is hidden.'}</p>
        : <ul className="plain">{items.map((item) => <Review key={item.id} item={item} onDone={list.reload} />)}</ul>}
    </Load>
  );
}

function Reports() {
  const list = useApi<Report[]>('/admin/reports');
  const [error, setError] = useState('');
  async function act(path: string, body: object = {}) {
    setError('');
    try {
      await api(path, { method: 'POST', body });
      list.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <Load from={list}>
      {(reports) => reports.length === 0 ? <p>No open reports.</p> : (
        <>
          {error && <p role="alert" className="error">{error}</p>}
          <ul className="plain">
            {reports.map((r) => (
              <li key={r.id} className="review">
                <h2>{r.entry?.title ?? r.page}</h2>
                <p className="small">Sent {formatDate(r.createdAt)}{r.contact && `, answer to ${r.contact}`}</p>
                <p>{r.message}</p>
                <p className="actions">
                  <Link to={r.page}>Open the page</Link>
                  {r.entryId !== null && r.entry?.status === 'published' && <button type="button" className="button quiet" onClick={() => void act(`/admin/entries/${r.entryId}/status`, { status: 'hidden' })}>Hide the page</button>}
                  <button type="button" className="button" onClick={() => void act(`/admin/reports/${r.id}/resolve`)}>Mark as done</button>
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </Load>
  );
}

const TABS = [['', 'Waiting'], ['reports', 'Reports'], ['hidden', 'Hidden pages']] as const;

export default function Editors() {
  const { user, ready } = useUser();
  const tab = useSearchParams()[0].get('show') ?? '';
  if (!ready) return <p className="loading" role="status">Loading</p>;
  if (user?.role !== 'admin') return <NotFound />;
  return (
    <div className="reading">
      <title>Review | Maktaba</title>
      <h1>Review</h1>
      <nav aria-label="Review lists" className="jump">
        {TABS.map(([id, label]) => <Link key={id} to={id ? `?show=${id}` : '/editors'} aria-current={tab === id ? 'page' : undefined}>{label}</Link>)}
      </nav>
      {tab === 'reports' ? <Reports /> : <Queue key={tab} status={tab === 'hidden' ? 'hidden' : 'pending'} />}
    </div>
  );
}
