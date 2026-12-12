'use client';

import { useState } from 'react';
import type { SearchResult, Tab } from '@/lib/types';
import { SearchIcon, initials } from './bits';
import ProgressFields, { type Draft, draftPayload, newDraft } from './ProgressFields';

const TAB_NAMES: Record<Tab, string> = { movies: 'Movies', shows: 'Shows', webtoons: 'Webtoons' };
const key = (r: SearchResult) => `${r.source}:${r.sourceId}`;
const sub = (r: SearchResult) => [r.year, r.kind, `goes to ${TAB_NAMES[r.tab]}`, `via ${r.via}`].filter(Boolean).join(' · ');

/** A title you've ticked. Kept across searches until you add or remove it. */
interface Pick {
  r: SearchResult;
  d: Draft;
}

function Thumb({ r }: { r: SearchResult }) {
  return r.poster ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="thumb" src={r.poster} alt="" />
  ) : (
    <div className="thumb row" style={{ justifyContent: 'center', fontWeight: 700, fontSize: 13 }}>
      {initials(r.title)}
    </div>
  );
}

export default function AddModal({ onClose, onAdded }: { onClose: () => void; onAdded: (lastTab: Tab, count: number) => void }) {
  const [q, setQ] = useState('');
  const [cats, setCats] = useState<Record<Tab, boolean>>({ movies: true, shows: true, webtoons: true });
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const [searching, setSearching] = useState(false);
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState('');
  const [note, setNote] = useState(''); // a site was slow or down; not an error

  const picked = Object.values(picks);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    const tabs = (Object.keys(cats) as Tab[]).filter((t) => cats[t]);
    if (q.trim().length < 2 || !tabs.length) {
      setMessage(!tabs.length ? 'Tick at least one category.' : 'Type at least 2 letters.');
      return;
    }
    setSearching(true);
    setMessage('');
    setNote('');
    const res = await fetch(`/api/search?q=${encodeURIComponent(q.trim())}&tabs=${tabs.join(',')}`).catch(() => null);
    const data = res?.ok ? ((await res.json()) as { results: SearchResult[]; errors: string[] }) : null;
    setSearching(false);
    if (!data) {
      setResults([]);
      setMessage('Search failed. Check your connection and try again.');
      return;
    }
    setResults(data.results);
    setNote(data.errors.join(' · '));
  }

  function toggle(r: SearchResult) {
    const k = key(r);
    setPicks((p) => {
      const next = { ...p };
      if (next[k]) delete next[k];
      else next[k] = { r, d: newDraft('done', '4') };
      return next;
    });
  }
  const setDraft = (r: SearchResult, d: Draft) => setPicks((p) => ({ ...p, [key(r)]: { r, d } }));
  const remove = (k: string) =>
    setPicks((p) => {
      const next = { ...p };
      delete next[k];
      return next;
    });

  async function add() {
    setAdding(true);
    setMessage('');
    let added = 0;
    let failed = 0;
    // Small batches so a long basket doesn't hit the server's time limit.
    for (let i = 0; i < picked.length; i += 8) {
      const items = picked.slice(i, i + 8).map(({ r, d }) => ({ source: r.source, sourceId: r.sourceId, ...draftPayload(d) }));
      const res = await fetch('/api/titles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items }),
      }).catch(() => null);
      const data = res?.ok ? ((await res.json()) as { added: string[]; failed: string[] }) : null;
      if (!data) {
        failed += items.length;
        continue;
      }
      added += data.added.length;
      failed += data.failed.length;
    }
    setAdding(false);
    if (failed && !added) {
      setMessage('Couldn’t fetch details for those titles. Try again in a minute.');
      return;
    }
    onAdded(picked[picked.length - 1].r.tab, added);
  }

  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="add-title">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 id="add-title" className="display">
            Add titles
          </h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose} style={{ fontSize: 20 }}>
            ×
          </button>
        </div>

        <form className="row" onSubmit={search}>
          <input
            className="text"
            style={{ flex: 1, minWidth: 0 }}
            type="search"
            aria-label="Title to search for"
            placeholder="Type a title (partial is fine) or paste an IMDb link"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            autoFocus
          />
          <button type="submit" className="btn primary" aria-label="Search" style={{ height: 42, width: 48, justifyContent: 'center' }} disabled={searching}>
            <SearchIcon stroke="currentColor" />
          </button>
        </form>

        <div className="row" style={{ flexWrap: 'wrap', gap: 16, fontSize: 13 }}>
          <span className="muted" style={{ fontSize: 13 }}>
            Search in:
          </span>
          {(Object.keys(cats) as Tab[]).map((t) => (
            <label key={t} className="row" style={{ gap: 6, cursor: 'pointer' }}>
              <input type="checkbox" checked={cats[t]} onChange={() => setCats({ ...cats, [t]: !cats[t] })} style={{ width: 18, height: 18, accentColor: 'var(--ac)' }} />
              {TAB_NAMES[t]}
            </label>
          ))}
        </div>

        {searching && <p className="muted" style={{ margin: 0 }}>Searching…</p>}
        {message && <p className="error" style={{ margin: 0 }}>{message}</p>}
        {note && <p className="muted" style={{ margin: 0 }}>{note}</p>}

        {results && !searching && results.length === 0 && !message && (
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            No matches in the ticked categories. Try a shorter part of the title.
          </p>
        )}

        {results && results.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {results.map((r) => {
              const k = key(r);
              const pk = picks[k];
              return (
                <div key={k} className="result" style={r.alreadyAdded ? { opacity: 0.55 } : undefined}>
                  <input type="checkbox" aria-label={`Pick ${r.title}`} checked={!!pk} disabled={r.alreadyAdded} onChange={() => toggle(r)} />
                  <Thumb r={r} />
                  <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <span style={{ fontWeight: 600 }}>{r.title}</span>
                    <span className="muted">
                      {sub(r)}
                      {r.alreadyAdded ? ' · already on JRC' : ''}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {picked.length > 0 && (
          <section aria-label="Selected titles" className="basket">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <strong>Selected ({picked.length})</strong>
              <span className="muted">Set each one&apos;s status, where you&apos;re up to and rating. Search again to add more.</span>
            </div>
            {picked.map(({ r, d }) => (
              <div key={key(r)} className="result compact" style={{ flexWrap: 'wrap' }}>
                <Thumb r={r} />
                <div style={{ flex: 1, minWidth: 160, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span style={{ fontWeight: 600 }}>{r.title}</span>
                  <span className="muted">{sub(r)}</span>
                  <ProgressFields tab={r.tab} title={r.title} draft={d} onChange={(nd) => setDraft(r, nd)} />
                </div>
                <button type="button" className="icon-btn small" aria-label={`Remove ${r.title}`} onClick={() => remove(key(r))}>
                  ×
                </button>
              </div>
            ))}
          </section>
        )}

        <div className="row" style={{ justifyContent: 'space-between', borderTop: '1px solid var(--bd)', paddingTop: 14, flexWrap: 'wrap' }}>
          <span className="muted">Details, cast and counts are filled in automatically and each title goes to the right tab.</span>
          <button type="button" className="btn primary" onClick={add} disabled={!picked.length || adding} style={{ height: 42 }}>
            {adding ? `Adding ${picked.length}…` : picked.length ? `Add ${picked.length} to JRC` : 'Add to JRC'}
          </button>
        </div>
      </div>
    </div>
  );
}
