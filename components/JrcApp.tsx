'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Kind, Progress, Tab, Title } from '@/lib/types';
import { KINDS, STATUSES, TABS } from '@/lib/types';
import AddModal from './AddModal';
import ImportModal from './ImportModal';
import LoginModal from './LoginModal';
import TitleCard from './TitleCard';
import { Logo, MoonIcon, SearchIcon, SunIcon, SyncIcon, ago } from './bits';

const TAB_NAMES: Record<Tab, string> = { movies: 'Movies', shows: 'Shows', webtoons: 'Webtoons' };
const MY_STATUS = { 'Not started': 'none', 'In progress': 'prog', Finished: 'done' } as const;
type Filters = { kind: string; genre: string; lang: string; region: string; status: string; mine: string };
const ALL: Filters = { kind: 'All', genre: 'All', lang: 'All', region: 'All', status: 'All', mine: 'All' };

interface Props {
  initialTitles: Title[];
  initialOwner: boolean;
  lastSynced: string | null;
}

export default function JrcApp({ initialTitles, initialOwner, lastSynced: initialSynced }: Props) {
  const [titles, setTitles] = useState(initialTitles);
  const [owner, setOwner] = useState(initialOwner);
  const [tab, setTab] = useState<Tab>('movies');
  const [q, setQ] = useState('');
  const [f, setF] = useState<Filters>(ALL);
  const [dark, setDark] = useState(true);
  const [loginOpen, setLoginOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [confirm, setConfirm] = useState(false);
  const [sync, setSync] = useState<{ running: boolean; text: string }>({ running: false, text: '' });
  const [lastSynced, setLastSynced] = useState(initialSynced);
  const [toast, setToast] = useState('');

  useEffect(() => setDark(document.documentElement.dataset.theme !== 'light'), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  function toggleTheme() {
    const next = dark ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('jrc-theme', next);
    } catch {}
    setDark(!dark);
  }

  const reload = useCallback(async () => {
    const res = await fetch('/api/titles', { cache: 'no-store' }).catch(() => null);
    if (!res?.ok) return;
    const data = (await res.json()) as { titles: Title[]; owner: boolean };
    setTitles(data.titles);
    setOwner(data.owner);
  }, []);

  const match = useCallback(
    (t: Title, useKind: boolean) => {
      const query = q.trim().toLowerCase();
      if (query && ![t.meta.title, ...t.meta.altTitles].some((s) => s.toLowerCase().includes(query))) return false;
      if (useKind && f.kind !== 'All' && t.kind !== f.kind) return false;
      if (f.genre !== 'All' && !t.meta.genres.includes(f.genre)) return false;
      if (f.lang !== 'All' && t.meta.language !== f.lang) return false;
      if (f.region !== 'All' && t.meta.region !== f.region) return false;
      if (f.status !== 'All' && t.meta.status !== f.status) return false;
      if (owner && f.mine !== 'All' && t.progress.st !== MY_STATUS[f.mine as keyof typeof MY_STATUS]) return false;
      return true;
    },
    [q, f, owner],
  );

  // Each tab is always in alphabetical order.
  const items = useMemo(
    () =>
      titles
        .filter((t) => t.tab === tab && match(t, true))
        .sort((a, b) => a.meta.title.localeCompare(b.meta.title, undefined, { sensitivity: 'base', numeric: true })),
    [titles, tab, match],
  );

  const options = useMemo(() => {
    const uniq = (list: string[]) => ['All', ...[...new Set(list)].filter(Boolean).sort()];
    const opts: { key: keyof Filters; label: string; values: string[]; ownerOnly?: boolean }[] = [
      { key: 'kind', label: 'Type', values: ['All', ...KINDS[tab]] },
      { key: 'genre', label: 'Genre', values: uniq(titles.flatMap((t) => t.meta.genres)) },
      { key: 'lang', label: 'Language', values: uniq(titles.map((t) => t.meta.language)) },
      { key: 'region', label: 'Region', values: uniq(titles.map((t) => t.meta.region)) },
      { key: 'status', label: 'Status', values: ['All', ...STATUSES] },
    ];
    if (owner) opts.push({ key: 'mine', label: 'My status', values: ['All', ...Object.keys(MY_STATUS)], ownerOnly: true });
    return opts;
  }, [titles, tab, owner]);

  async function patch(id: number, body: { progress?: Progress; myRating?: number | null }) {
    setTitles((ts) => ts.map((t) => (t.id === id ? { ...t, ...body } : t)));
    const res = await fetch(`/api/titles/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).catch(() => null);
    if (!res?.ok) {
      setToast('Couldn’t save that change. Reloading…');
      reload();
    }
  }

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => null);
    setSelecting(false);
    setSel(new Set());
    setF((x) => ({ ...x, mine: 'All' }));
    await reload();
  }

  async function syncAll() {
    const since = new Date().toISOString();
    let done = 0;
    let updated = 0;
    let failed = 0;
    setSync({ running: true, text: `Checking ${titles.length} titles for updates…` });
    for (let round = 0; round < 30; round++) {
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ since }),
      }).catch(() => null);
      if (!res?.ok) {
        setSync({ running: false, text: 'Sync stopped — try again in a minute.' });
        return;
      }
      const r = (await res.json()) as { synced: number; updated: number; failed: number; remaining: number };
      done += r.synced;
      updated += r.updated;
      failed += r.failed;
      if (r.remaining === 0) break;
      setSync({ running: true, text: `Synced ${done} · ${r.remaining} to go…` });
    }
    await reload();
    setLastSynced(new Date().toISOString());
    setSync({
      running: false,
      text: `All up to date · ${updated ? `${updated} updated` : 'nothing new'}${failed ? ` · ${failed} couldn’t be reached` : ''}`,
    });
  }

  async function deleteSelected() {
    const ids = [...sel];
    const res = await fetch('/api/titles', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    }).catch(() => null);
    setConfirm(false);
    if (!res?.ok) {
      setToast('Delete failed. Nothing was removed.');
      return;
    }
    setTitles((ts) => ts.filter((t) => !sel.has(t.id)));
    setSel(new Set());
    setSelecting(false);
    setToast(`Removed ${ids.length} title${ids.length > 1 ? 's' : ''}.`);
  }

  return (
    <main className="page">
      <header className="header">
        <div className="brand">
          <Logo />
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span className="brand-name display">Joel&apos;s Recommendation Corner</span>
            <span className="brand-short display">JRC</span>
          </div>
        </div>

        <div className="center">
          <div className="search">
            <SearchIcon />
            <input
              type="search"
              aria-label="Search by title or alternative title"
              placeholder="Search titles or alt titles"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <div className="filters">
            {options.map((o) => (
              <label key={o.key} className={`chip-select${o.ownerOnly ? ' owner' : ''}`}>
                {o.label}
                <select aria-label={o.label} value={f[o.key]} onChange={(e) => setF({ ...f, [o.key]: e.target.value })}>
                  {o.values.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </div>

        <div className="right">
          <button type="button" className="icon-btn" onClick={toggleTheme} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'} title={dark ? 'Light mode' : 'Dark mode'}>
            {dark ? <SunIcon /> : <MoonIcon />}
          </button>
          {owner ? (
            <div className="who">
              <span className="avatar">J</span>
              <span style={{ fontSize: 13, fontWeight: 600 }}>Joel</span>
              <button type="button" className="small-btn" onClick={logout}>
                Log out
              </button>
            </div>
          ) : (
            <button type="button" className="btn primary tall" onClick={() => setLoginOpen(true)}>
              Log in
            </button>
          )}
        </div>
      </header>

      <div className="tabbar">
        <nav className="tabs" role="tablist" aria-label="Sections">
          {TABS.map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              className="tab display"
              onClick={() => {
                setTab(t);
                setF((x) => ({ ...x, kind: 'All' }));
                setSel(new Set());
                setConfirm(false);
              }}
            >
              {TAB_NAMES[t]}
              <span className="count">{titles.filter((x) => x.tab === t && match(x, t === tab)).length}</span>
            </button>
          ))}
        </nav>
        {owner && (
          <div className="toolbar">
            <span className="muted" style={{ marginRight: 4 }} aria-live="polite">
              {sync.text || `Auto-syncs daily · last synced ${ago(lastSynced)}`}
            </span>
            <button type="button" className="btn" onClick={syncAll} disabled={sync.running || !titles.length}>
              <SyncIcon />
              Sync all
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setSelecting(!selecting);
                setSel(new Set());
                setConfirm(false);
              }}
            >
              {selecting ? 'Done' : 'Select'}
            </button>
            <button type="button" className="btn" onClick={() => setImportOpen(true)}>
              Import list
            </button>
            <button type="button" className="btn primary" onClick={() => setAddOpen(true)}>
              + Add title
            </button>
          </div>
        )}
      </div>

      {owner && selecting && (
        <div className="bar">
          <span style={{ fontWeight: 600 }}>{sel.size ? `${sel.size} selected` : 'Tick the cards you want to remove'}</span>
          <div className="row">
            {!confirm ? (
              <button type="button" className="btn danger" disabled={!sel.size} onClick={() => setConfirm(true)}>
                Delete selected
              </button>
            ) : (
              <>
                <span className="muted">This can’t be undone.</span>
                <button type="button" className="btn danger" onClick={deleteSelected}>
                  Yes, delete {sel.size}
                </button>
                <button type="button" className="btn ghost" onClick={() => setConfirm(false)}>
                  Keep them
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {toast && (
        <div className="notice" role="status">
          {toast}
        </div>
      )}

      {items.length === 0 ? (
        <p className="muted" style={{ margin: '40px 0', textAlign: 'center', fontSize: 14 }}>
          {titles.some((t) => t.tab === tab)
            ? 'Nothing in this tab matches your search or filters.'
            : owner
              ? `No ${TAB_NAMES[tab].toLowerCase()} yet. Use “+ Add title” to add some.`
              : `No ${TAB_NAMES[tab].toLowerCase()} recommended yet — check back soon.`}
        </p>
      ) : (
        <div className="grid">
          {items.map((t) => (
            <TitleCard
              key={t.id}
              t={t}
              owner={owner}
              selecting={selecting}
              checked={sel.has(t.id)}
              onToggle={() => {
                const next = new Set(sel);
                if (next.has(t.id)) next.delete(t.id);
                else next.add(t.id);
                setSel(next);
                setConfirm(false);
              }}
              onProgress={(progress) => patch(t.id, { progress })}
              onRating={(myRating) => patch(t.id, { myRating })}
            />
          ))}
        </div>
      )}

      <p className="footer">
        {owner ? 'Owner mode — only you can add, remove, rate and track titles. ' : 'View only. '}
        Data from <a href="https://www.themoviedb.org" target="_blank" rel="noreferrer">TMDB</a>, OMDb, MyDramaList, MyAnimeList (via Jikan), AniList and
        MangaUpdates.
        <br />
        This product uses the TMDB API but is not endorsed or certified by TMDB.
      </p>

      {loginOpen && (
        <LoginModal
          onClose={() => setLoginOpen(false)}
          onDone={async () => {
            setLoginOpen(false);
            await reload();
          }}
        />
      )}
      {importOpen && (
        <ImportModal
          onClose={() => setImportOpen(false)}
          onDone={async (lastTab, count) => {
            setImportOpen(false);
            await reload();
            if (lastTab) setTab(lastTab);
            setF((x) => ({ ...x, kind: 'All' }));
            setToast(count ? `Imported ${count} title${count > 1 ? 's' : ''}.` : 'Nothing new to import — those titles were already on JRC.');
          }}
        />
      )}
      {addOpen && (
        <AddModal
          onClose={() => setAddOpen(false)}
          onAdded={async (lastTab, count) => {
            setAddOpen(false);
            await reload();
            setTab(lastTab);
            setF((x) => ({ ...x, kind: 'All' as Kind | 'All' }));
            setToast(count ? `Added ${count} title${count > 1 ? 's' : ''}.` : 'Those titles were already on JRC.');
          }}
        />
      )}
    </main>
  );
}
