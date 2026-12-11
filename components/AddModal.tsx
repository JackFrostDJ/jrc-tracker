'use client';

import { useState } from 'react';
import type { SearchResult, Tab } from '@/lib/types';
import { SearchIcon, initials } from './bits';

const TAB_NAMES: Record<Tab, string> = { movies: 'Movies', shows: 'Shows', webtoons: 'Webtoons' };
const RATINGS = ['0.5', '1', '1.5', '2', '2.5', '3', '3.5', '4', '4.5', '5'];
const key = (r: SearchResult) => `${r.source}:${r.sourceId}`;

export default function AddModal({ onClose, onAdded }: { onClose: () => void; onAdded: (lastTab: Tab, count: number) => void }) {
  const [q, setQ] = useState('');
  const [cats, setCats] = useState<Record<Tab, boolean>>({ movies: true, shows: true, webtoons: true });
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [picks, setPicks] = useState<Record<string, { on: boolean; rating: string }>>({});
  const [searching, setSearching] = useState(false);
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState('');

  async function search(e: React.FormEvent) {
    e.preventDefault();
    const tabs = (Object.keys(cats) as Tab[]).filter((t) => cats[t]);
    if (q.trim().length < 2 || !tabs.length) {
      setMessage(!tabs.length ? 'Tick at least one category.' : 'Type at least 2 letters.');
      return;
    }
    setSearching(true);
    setMessage('');
    const res = await fetch(`/api/search?q=${encodeURIComponent(q.trim())}&tabs=${tabs.join(',')}`).catch(() => null);
    const data = res?.ok ? ((await res.json()) as { results: SearchResult[]; errors: string[] }) : null;
    setSearching(false);
    setPicks({});
    if (!data) {
      setResults([]);
      setMessage('Search failed. Check your connection and try again.');
      return;
    }
    setResults(data.results);
    setMessage(data.errors.length ? `${data.errors.join(', ')} — results from the other sites are shown.` : '');
  }

  const picked = (results ?? []).filter((r) => picks[key(r)]?.on);

  async function add() {
    setAdding(true);
    setMessage('');
    const items = picked.map((r) => {
      const rating = picks[key(r)].rating;
      return { source: r.source, sourceId: r.sourceId, rating: rating === 'unseen' ? null : Number(rating) };
    });
    const res = await fetch('/api/titles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    }).catch(() => null);
    setAdding(false);
    const data = res?.ok ? ((await res.json()) as { added: string[]; failed: string[] }) : null;
    if (!data) {
      setMessage('Adding failed. Try again.');
      return;
    }
    if (data.failed.length && !data.added.length) {
      setMessage('Couldn’t fetch details for those titles. Try again in a minute.');
      return;
    }
    onAdded(picked[picked.length - 1].tab, data.added.length);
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
            placeholder="Type a title — partial is fine"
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

        {results && !searching && results.length === 0 && !message && (
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            No matches in the ticked categories. Try a shorter part of the title.
          </p>
        )}

        {results && results.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {results.map((r) => {
              const k = key(r);
              const pk = picks[k] ?? { on: false, rating: '4' };
              return (
                <div key={k} className="result" style={r.alreadyAdded ? { opacity: 0.55 } : undefined}>
                  <input
                    type="checkbox"
                    aria-label={`Pick ${r.title}`}
                    checked={pk.on}
                    disabled={r.alreadyAdded}
                    onChange={() => setPicks({ ...picks, [k]: { ...pk, on: !pk.on } })}
                  />
                  {r.poster ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img className="thumb" src={r.poster} alt="" />
                  ) : (
                    <div className="thumb row" style={{ justifyContent: 'center', fontWeight: 700, fontSize: 13 }}>
                      {initials(r.title)}
                    </div>
                  )}
                  <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <span style={{ fontWeight: 600 }}>{r.title}</span>
                    <span className="muted">
                      {[r.year, r.kind, `goes to ${TAB_NAMES[r.tab]}`, `via ${r.via}`].filter(Boolean).join(' · ')}
                      {r.alreadyAdded ? ' · already on JRC' : ''}
                    </span>
                  </div>
                  <label className="row muted" style={{ gap: 6 }}>
                    My rating
                    <select
                      aria-label={`My rating for ${r.title}`}
                      value={pk.rating}
                      disabled={r.alreadyAdded}
                      onChange={(e) => setPicks({ ...picks, [k]: { on: true, rating: e.target.value } })}
                    >
                      <option value="unseen">Not seen yet</option>
                      {RATINGS.map((x) => (
                        <option key={x} value={x}>
                          {x}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              );
            })}
          </div>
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
