'use client';

import { useRef, useState } from 'react';
import { type ParsedLine, parseList } from '@/lib/importList';
import type { SearchResult, Tab } from '@/lib/types';
import ProgressFields, { type Draft, draftPayload, newDraft } from './ProgressFields';
import { initials } from './bits';

const TAB_NAMES: Record<Tab, string> = { movies: 'Movies', shows: 'Shows', webtoons: 'Webtoons' };
const EXAMPLE = '[  ] Queer as Folk (USA)\n[v] The New Normal\n[  ] Oh, Grow Up (1999)\n[v] ⭐Wedding Wars';
const key = (r: SearchResult) => `${r.source}:${r.sourceId}`;
const label = (r: SearchResult) => `${r.title}${r.year ? ` (${r.year})` : ''} · ${r.kind} → ${TAB_NAMES[r.tab]}`;

interface Row {
  id: number;
  line: ParsedLine;
  query: string;
  state: 'searching' | 'ready' | 'error';
  candidates: SearchResult[];
  choice: number; // index into candidates, or -1 = don't add
  d: Draft; // status, where I'm up to, rating
  editing: boolean;
  /** For a row expanded from "Title S1 - S3" on MyAnimeList: "Season 2 of 3" etc. */
  seasonLabel?: string;
  /** Lookup for this row is done and it shouldn't be expanded again. */
  expanded?: boolean;
}

type Resolved = { candidates: SearchResult[]; best: number | null; seasons?: SearchResult[]; error?: string };
type Lookup = { id: number; title: string; year?: string; hint?: string; seasonFrom?: number; seasonTo?: number };

let nextId = 1;
const newRow = (line: ParsedLine): Row => ({
  id: nextId++,
  line,
  query: line.title,
  state: 'searching',
  candidates: [],
  choice: -1,
  d: newDraft(line.done ? 'done' : 'none', line.rating ? String(line.rating) : ''),
  editing: false,
});

export default function ImportModal({ onClose, onDone }: { onClose: () => void; onDone: (lastTab: Tab | null, added: number) => void }) {
  const [stage, setStage] = useState<'input' | 'review'>('input');
  const [text, setText] = useState('');
  const [more, setMore] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [over, setOver] = useState(false);
  const [listType, setListType] = useState('');
  // A line's own hint wins; otherwise the list type (if any) steers the match.
  const hintFor = (line: ParsedLine) => line.hint ?? (listType || undefined);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  const update = (id: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  /** Looks up rows 5 per server call, two calls at a time, so long lists stay quick. */
  async function resolve(list: Lookup[]) {
    const ids = new Set(list.map((b) => b.id));
    setRows((rs) => rs.map((r) => (ids.has(r.id) ? { ...r, state: 'searching' } : r)));
    const batches: (typeof list)[] = [];
    for (let i = 0; i < list.length; i += 5) batches.push(list.slice(i, i + 5));
    const worker = async () => {
      for (let batch = batches.shift(); batch; batch = batches.shift()) await lookup(batch);
    };
    await Promise.all([worker(), worker()]);
  }

  async function lookup(batch: Lookup[]) {
      const res = await fetch('/api/import/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: batch.map(({ title, year, hint, seasonFrom, seasonTo }) => ({ title, year, hint, seasonFrom, seasonTo })) }),
      }).catch(() => null);
      const data = res?.ok ? ((await res.json()) as { results: Resolved[] }) : null;
      setRows((rs) =>
        rs.flatMap((r): Row[] => {
          const j = batch.findIndex((b) => b.id === r.id);
          if (j < 0) return [r];
          const got = data?.results[j];
          if (!got || got.error) return [{ ...r, state: 'error', candidates: got?.candidates ?? [], choice: -1 }];
          const from = r.line.seasonFrom ?? 1;
          const to = r.line.seasonTo;
          // "Title S1 - S3" matched on MyAnimeList: one row per season entry, all Finished.
          if (got.seasons?.length && to && !r.expanded) {
            const wanted = to - from + 1;
            return got.seasons.map((s, k) => ({
              ...r,
              id: k === 0 ? r.id : nextId++,
              state: 'ready' as const,
              candidates: [s],
              choice: 0,
              editing: false,
              expanded: true,
              d: { ...r.d },
              seasonLabel:
                `Season ${from + k} of ${to}` +
                (k === got.seasons!.length - 1 && got.seasons!.length < wanted ? ` — only ${got.seasons!.length} of ${wanted} found on MyAnimeList` : ''),
            }));
          }
          return [{ ...r, state: 'ready', candidates: got.candidates, choice: got.best ?? -1, editing: false }];
        }),
      );
  }

  const failedRows = rows.filter((r) => r.state === 'error');
  const retryFailed = () =>
    resolve(failedRows.map((r) => ({ id: r.id, title: r.query.trim() || r.line.title, year: r.line.year, hint: hintFor(r.line), seasonFrom: r.line.seasonFrom, seasonTo: r.line.seasonTo })));

  function addLines(source: string) {
    const lines = parseList(source);
    if (!lines.length) {
      setError('No titles found. Put one title per line, like the example.');
      return false;
    }
    setError('');
    const created = lines.map(newRow);
    setRows((rs) => [...rs, ...created]);
    setStage('review');
    resolve(created.map((r) => ({ id: r.id, title: r.line.title, year: r.line.year, hint: hintFor(r.line), seasonFrom: r.line.seasonFrom, seasonTo: r.line.seasonTo })));
    return true;
  }

  async function readFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 200_000) {
      setError('That file is too big — use a plain .txt list.');
      return;
    }
    setText(await file.text());
  }

  function researchRow(r: Row) {
    if (!r.query.trim()) return;
    resolve([{ id: r.id, title: r.query.trim(), year: r.line.year, hint: hintFor(r.line), seasonFrom: r.expanded ? undefined : r.line.seasonFrom, seasonTo: r.expanded ? undefined : r.line.seasonTo }]);
  }

  // What will actually be added: a chosen match that isn't already on JRC, first occurrence only.
  const seen = new Set<string>();
  const plan = rows.map((r) => {
    const c = r.choice >= 0 ? r.candidates[r.choice] : undefined;
    const k = c ? key(c) : '';
    const dupe = !!c && seen.has(k);
    if (c) seen.add(k);
    return { r, c, ok: !!c && r.state === 'ready' && !c.alreadyAdded && !dupe, dupe };
  });
  const ready = plan.filter((p) => p.ok);
  const searching = rows.filter((r) => r.state === 'searching').length;
  const attention = plan.filter((p) => !p.ok && p.r.state !== 'searching').length;

  async function confirm() {
    let added = 0;
    let failed = 0;
    let sent = 0;
    const chunks: (typeof ready)[] = [];
    for (let i = 0; i < ready.length; i += 5) chunks.push(ready.slice(i, i + 5));
    setBusy(`Adding 0 of ${ready.length}…`);
    const send = async (chunk: typeof ready) => {
      const items = chunk.map(({ r, c }) => ({
        source: c!.source,
        sourceId: c!.sourceId,
        ...draftPayload(r.d),
        // One entry for several seasons (TMDB/IMDb): "watched to S3" → Watching S4 · E1 if there's a season 4.
        seasonsWatched: !r.expanded && r.d.st === 'done' ? r.line.seasonTo : undefined,
      }));
      const res = await fetch('/api/titles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items }),
      }).catch(() => null);
      const data = res?.ok ? ((await res.json()) as { added: string[]; failed: string[] }) : null;
      if (data) {
        added += data.added.length;
        failed += data.failed.length;
      } else failed += items.length;
      sent += items.length;
      setBusy(`Adding ${sent} of ${ready.length}…`);
    };
    const worker = async () => {
      for (let chunk = chunks.shift(); chunk; chunk = chunks.shift()) await send(chunk);
    };
    await Promise.all([worker(), worker()]);
    setBusy('');
    if (failed && !added) {
      setError('Couldn’t add those titles. Try again in a minute.');
      return;
    }
    const last = ready[ready.length - 1]?.c?.tab ?? null;
    onDone(last, added);
  }

  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="import-title" style={{ maxWidth: 820 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 id="import-title" className="display">
            {stage === 'input' ? 'Import a list' : `Review ${rows.length} title${rows.length === 1 ? '' : 's'}`}
          </h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose} disabled={!!busy} style={{ fontSize: 20 }}>
            ×
          </button>
        </div>

        {stage === 'input' && (
          <>
            <p className="muted" style={{ margin: 0, fontSize: 13, lineHeight: 1.6 }}>
              One title per line. <b>[v]</b> = finished, <b>[ ]</b> = not started, <b>⭐</b> before a finished title = 5 stars. Add a year or a hint in
              brackets at the end to pick the right one, e.g. <b>(1999)</b>, <b>(USA)</b>, <b>(Korean)</b>, <b>(anime)</b> or <b>(manga)</b>. Add <b>S3</b> or <b>S1 - S3</b> after a title for the seasons you&apos;ve watched. If the whole list is one kind, pick it below. You can check and change
              everything before it&apos;s added. Can&apos;t find something? Paste its IMDb link on the line instead of the title.
            </p>
            <div
              className={`dropzone${over ? ' over' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                readFile(e.dataTransfer.files[0]);
              }}
            >
              <textarea aria-label="List to import" placeholder={EXAMPLE} value={text} onChange={(e) => setText(e.target.value)} />
              <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <span className="muted">Paste above, or drop a .txt file here.</span>
                <button type="button" className="btn" onClick={() => fileInput.current?.click()}>
                  Choose file…
                </button>
                <input ref={fileInput} type="file" accept=".txt,text/plain" hidden onChange={(e) => readFile(e.target.files?.[0])} />
              </div>
            </div>
            {error && <p className="error" style={{ margin: 0 }}>{error}</p>}
            <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <label className="row muted" style={{ gap: 8, fontSize: 13 }}>
                This list is
                <select className="text" style={{ height: 36 }} value={listType} onChange={(e) => setListType(e.target.value)} aria-label="What this list contains">
                  <option value="">A mix (I&apos;ll guess each title)</option>
                  <option value="anime">Anime</option>
                  <option value="webtoon">Manga / manhwa / manhua</option>
                  <option value="movie">Movies</option>
                  <option value="show">TV shows &amp; dramas</option>
                </select>
              </label>
              <button type="button" className="btn primary" style={{ height: 42 }} disabled={!text.trim()} onClick={() => addLines(text)}>
                Find these titles
              </button>
            </div>
          </>
        )}

        {stage === 'review' && (
          <>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              {searching ? `Looked up ${rows.length - searching} of ${rows.length}… ` : ''}
              Check each match, then change the status or rating if needed. Titles marked “Pick a match” won’t be added until you choose one.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {plan.map(({ r, c, ok, dupe }) => (
                <div key={r.id} className={`imp-row${!ok && r.state !== 'searching' ? ' warn' : ''}`}>
                  <div className="row" style={{ gap: 10, alignItems: 'flex-start', minWidth: 0 }}>
                    {c?.poster ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img className="thumb" src={c.poster} alt="" />
                    ) : (
                      <div className="thumb row" style={{ justifyContent: 'center', fontWeight: 700, fontSize: 13 }}>
                        {initials(c?.title ?? r.line.title)}
                      </div>
                    )}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0, flex: 1 }}>
                      <span className="typed">
                        You wrote: <b style={{ color: 'var(--fg)' }}>{r.line.title}</b>
                        {r.line.year && <span className="hint">{r.line.year}</span>}
                        {r.line.hint && <span className="hint">{r.line.hint}</span>}
                        {r.seasonLabel ? (
                          <span className="hint">{r.seasonLabel}</span>
                        ) : r.line.seasonTo ? (
                          <span className="hint" title="If this show has more seasons than you've watched, it's added as Watching at the next season's first episode">
                            watched to S{r.line.seasonTo}
                          </span>
                        ) : null}
                      </span>
                      {r.state === 'searching' ? (
                        <span className="muted">Searching…</span>
                      ) : r.candidates.length ? (
                        <select aria-label={`Match for ${r.line.title}`} value={r.choice} onChange={(e) => update(r.id, { choice: Number(e.target.value) })}>
                          <option value={-1}>— Pick a match (or leave to skip) —</option>
                          {r.candidates.map((cand, i) => (
                            <option key={key(cand)} value={i}>
                              {label(cand)}
                              {cand.alreadyAdded ? ' — already on JRC' : ''}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="flag warn" style={{ alignSelf: 'flex-start' }}>
                          {r.state === 'error' ? 'Search failed — try again' : 'No match found — search differently'}
                        </span>
                      )}
                      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                        {r.state === 'ready' && r.candidates.length > 0 && r.choice < 0 && <span className="flag warn">Pick a match</span>}
                        {c?.alreadyAdded && <span className="flag dupe">Already on JRC — will be skipped</span>}
                        {dupe && <span className="flag dupe">Listed twice — added once</span>}
                      </div>
                    </div>
                  </div>
                  <button type="button" className="icon-btn small" aria-label={`Remove ${r.line.title} from the list`} onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}>
                    ×
                  </button>
                  <div className="imp-controls">
                    <ProgressFields tab={c?.tab ?? 'shows'} title={r.line.title} draft={r.d} onChange={(d) => update(r.id, { d })} />
                    {r.editing || (r.state !== 'searching' && !r.candidates.length) ? (
                      <form
                        className="row"
                        style={{ gap: 6 }}
                        onSubmit={(e) => {
                          e.preventDefault();
                          researchRow(r);
                        }}
                      >
                        <input aria-label={`Search again for ${r.line.title}`} placeholder="Title or IMDb link" value={r.query} onChange={(e) => update(r.id, { query: e.target.value })} style={{ width: 200 }} />
                        <button type="submit" className="btn" style={{ height: 34 }} disabled={r.state === 'searching'}>
                          Search
                        </button>
                      </form>
                    ) : (
                      <button type="button" className="btn ghost" style={{ height: 34 }} disabled={r.state === 'searching'} onClick={() => update(r.id, { editing: true })}>
                        Search differently
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {!rows.length && <p className="muted" style={{ margin: 0 }}>The list is empty. Add some titles below.</p>}
            </div>

            <details>
              <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Add more titles to this list</summary>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
                <textarea aria-label="More titles" placeholder={EXAMPLE} value={more} onChange={(e) => setMore(e.target.value)} style={{ minHeight: 90 }} />
                <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                  <label className="row muted" style={{ gap: 8, fontSize: 13 }}>
                This list is
                <select className="text" style={{ height: 36 }} value={listType} onChange={(e) => setListType(e.target.value)} aria-label="What this list contains">
                  <option value="">A mix (I&apos;ll guess each title)</option>
                  <option value="anime">Anime</option>
                  <option value="webtoon">Manga / manhwa / manhua</option>
                  <option value="movie">Movies</option>
                  <option value="show">TV shows &amp; dramas</option>
                </select>
              </label>
                  <button type="button" className="btn" disabled={!more.trim()} onClick={() => addLines(more) && setMore('')}>
                    Add to list
                  </button>
                </div>
              </div>
            </details>

            {failedRows.length > 0 && !searching && (
              <div className="row notice" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <span>
                  {failedRows.length} title{failedRows.length === 1 ? '' : 's'} couldn’t be looked up (a site was slow or busy).
                </span>
                <button type="button" className="btn" onClick={retryFailed}>
                  Retry {failedRows.length}
                </button>
              </div>
            )}
            {error && <p className="error" style={{ margin: 0 }}>{error}</p>}
            <div className="row" style={{ justifyContent: 'space-between', borderTop: '1px solid var(--bd)', paddingTop: 14, flexWrap: 'wrap' }}>
              <span className="muted" aria-live="polite">
                {busy || `${ready.length} ready${attention ? ` · ${attention} won’t be added` : ''}${searching ? ` · ${searching} still searching` : ''}`}
              </span>
              <button type="button" className="btn primary" style={{ height: 42 }} disabled={!ready.length || !!busy || searching > 0} onClick={confirm}>
                {ready.length ? `Add ${ready.length} to JRC` : 'Add to JRC'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
