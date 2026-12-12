'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Kind, Progress, Tab, Title } from '@/lib/types';
import { KINDS, STATUSES, TABS } from '@/lib/types';
import AddModal from './AddModal';
import MultiSelect from './MultiSelect';
import ImportModal from './ImportModal';
import LoginModal from './LoginModal';
import TitleCard from './TitleCard';
import { Logo, MoonIcon, SearchIcon, SunIcon, SyncIcon, ago } from './bits';

const TAB_NAMES: Record<Tab, string> = { movies: 'Movies', shows: 'Shows', webtoons: 'Webtoons' };
const MY_STATUS = { 'Not started': 'none', 'In progress': 'prog', Finished: 'done' } as const;
/** Each field holds the ticked options; an empty list means "all". */
type Filters = { kind: string[]; genre: string[]; lang: string[]; region: string[]; status: string[]; mine: string[] };
const ALL: Filters = { kind: [], genre: [], lang: [], region: [], status: [], mine: [] };
/** Genre tags of a title, with LGBT+ first when it applies. */
const tagsOf = (t: Title) => (t.lgbt ? ['LGBT+', ...t.meta.genres] : t.meta.genres);
const sortTitle = (a: Title, b: Title) => a.meta.title.localeCompare(b.meta.title, undefined, { sensitivity: 'base', numeric: true });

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
      // Any ticked option within a field matches; every field with ticks must match.
      const any = (picked: string[], value: string) => !picked.length || picked.includes(value);
      if (useKind && !any(f.kind, t.kind)) return false;
      if (f.genre.length && !tagsOf(t).some((g) => f.genre.includes(g))) return false;
      if (!any(f.lang, t.meta.language) || !any(f.region, t.meta.region) || !any(f.status, t.meta.status)) return false;
      if (owner && f.mine.length && !f.mine.some((m) => MY_STATUS[m as keyof typeof MY_STATUS] === t.progress.st)) return false;
      return true;
    },
    [q, f, owner],
  );

  // A–Z, except that with genres ticked, titles matching more of them come first.
  const items = useMemo(() => {
    const strength = (t: Title) => tagsOf(t).filter((g) => f.genre.includes(g)).length;
    return titles.filter((t) => t.tab === tab && match(t, true)).sort((a, b) => strength(b) - strength(a) || sortTitle(a, b));
  }, [titles, tab, match, f.genre]);

  const options = useMemo(() => {
    const uniq = (list: string[]) => [...new Set(list)].filter(Boolean).sort((a, b) => a.localeCompare(b));
    const genres = uniq(titles.flatMap((t) => t.meta.genres));
    const opts: { key: keyof Filters; label: string; values: string[]; ownerOnly?: boolean }[] = [
      { key: 'kind', label: 'Type', values: KINDS[tab] },
      { key: 'genre', label: 'Genre', values: titles.some((t) => t.lgbt) ? ['LGBT+', ...genres] : genres },
      { key: 'lang', label: 'Language', values: uniq(titles.map((t) => t.meta.language)) },
      { key: 'region', label: 'Region', values: uniq(titles.map((t) => t.meta.region)) },
      { key: 'status', label: 'Status', values: STATUSES },
    ];
    if (owner) opts.push({ key: 'mine', label: 'My status', values: Object.keys(MY_STATUS), ownerOnly: true });
    return opts;
  }, [titles, tab, owner]);

  async function patch(id: number, body: { progress?: Progress; myRating?: number | null; lgbt?: boolean }) {
    setTitles((ts) => ts.map((t) => (t.id === id ? { ...t, ...body, ...(body.lgbt !== undefined ? { lgbtOverride: body.lgbt } : {}) } : t)));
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
    setF((x) => ({ ...x, mine: [] }));
    await reload();
  }

  const stopSync = useRef(false);

  /** Calls the server until every title has been refreshed in the last 45 minutes (or you press Stop). */
  async function syncAll() {
    stopSync.current = false;
    let done = 0;
    let updated = 0;
    let failed = 0;
    let stalls = 0;
    let stopped: string | null = null;
    setSync({ running: true, text: 'Checking titles for updates…' });
    while (true) {
      if (stopSync.current) {
        stopped = 'Stopped. Press Sync all to carry on — titles synced in the last 45 minutes are skipped.';
        break;
      }
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 180_000);
      const res = await fetch('/api/sync', { method: 'POST', signal: ctrl.signal }).catch(() => null);
      clearTimeout(timer);
      if (!res?.ok) {
        stopped = 'Sync paused — the server didn’t answer. Press Sync all to carry on where it stopped.';
        break;
      }
      const r = (await res.json()) as { synced: number; updated: number; failed: number; remaining: number };
      done += r.synced;
      updated += r.updated;
      failed += r.failed;
      if (r.remaining === 0) break;
      // A call that refreshed nothing twice in a row means something is stuck; don't loop forever.
      stalls = r.synced + r.failed === 0 ? stalls + 1 : 0;
      if (stalls >= 2) {
        stopped = `Sync paused with ${r.remaining} left. Try again in a few minutes.`;
        break;
      }
      setSync({ running: true, text: `Synced ${done + failed} · ${r.remaining} to go…` });
    }
    await reload();
    setLastSynced(new Date().toISOString());
    const summary = `${updated ? `${updated} updated` : 'nothing new'}${failed ? ` · ${failed} couldn’t be reached (retried next sync)` : ''}`;
    setSync({ running: false, text: stopped ? `${stopped} So far: ${summary}.` : `All up to date · ${summary}` });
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
              <MultiSelect key={o.key} label={o.label} options={o.values} value={f[o.key]} ownerOnly={o.ownerOnly} onChange={(v) => setF((x) => ({ ...x, [o.key]: v }))} />
            ))}
            {Object.values(f).some((v) => v.length > 0) && (
              <button type="button" className="more" onClick={() => setF(ALL)} style={{ padding: '0 6px' }}>
                Clear filters
              </button>
            )}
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
                setF((x) => ({ ...x, kind: [] }));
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
            {sync.running ? (
              <button type="button" className="btn" onClick={() => {
                  stopSync.current = true;
                  setSync((x) => ({ ...x, text: 'Stopping after this batch…' }));
                }}
              >
                Stop
              </button>
            ) : (
              <button type="button" className="btn" onClick={syncAll} disabled={!titles.length}>
                <SyncIcon />
                Sync all
              </button>
            )}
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
              onLgbt={(lgbt) => patch(t.id, { lgbt })}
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
            setF((x) => ({ ...x, kind: [] }));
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
            setF((x) => ({ ...x, kind: [] }));
            setToast(count ? `Added ${count} title${count > 1 ? 's' : ''}.` : 'Those titles were already on JRC.');
          }}
        />
      )}
    </main>
  );
}
