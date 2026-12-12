'use client';

import { useEffect, useRef, useState } from 'react';
import type { Progress, Title } from '@/lib/types';
import { RATINGS } from '@/lib/types';
import { EyeOffIcon, Stars, countsOf, fmt1, within24h } from './bits';
import { Bubble, Clamp, Poster } from './CardBits';



interface Props {
  t: Title;
  owner: boolean;
  selecting: boolean;
  checked: boolean;
  onToggle: () => void;
  onProgress: (p: Progress) => void;
  onRating: (r: number | null) => void;
  onLgbt: (v: boolean) => void;
}

export default function TitleCard({ t, owner, selecting, checked, onToggle, onProgress, onRating, onLgbt }: Props) {
  const m = t.meta;
  const isNew = within24h(t.addedAt);
  const isUpd = !isNew && within24h(t.updatedAt);
  const unseen = t.progress.st === 'none';
  const unit = t.tab === 'movies' ? 'movie' : t.tab === 'webtoons' ? 'ch' : 'ep';
  const multiSeason = unit === 'ep' && m.seasons.length > 1;
  const { line, chips } = countsOf(t);
  const [showAllChips, setShowAllChips] = useState(false);

  // The episode/chapter box saves shortly after you stop typing.
  const [num, setNum] = useState(t.progress.num ? String(t.progress.num) : '');
  useEffect(() => setNum(t.progress.num ? String(t.progress.num) : ''), [t.progress.num]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveNum = (v: string) => {
    setNum(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const n = Number(v);
      onProgress({ ...t.progress, st: 'prog', num: v && Number.isInteger(n) && n > 0 ? n : undefined });
    }, 700);
  };

  const progLabel =
    t.progress.st === 'done'
      ? unit === 'movie'
        ? 'Watched'
        : 'Finished'
      : t.progress.st === 'prog'
        ? `Stopped at ${unit === 'ch' ? 'Ch. ' : multiSeason ? `S${t.progress.season ?? 1} · E` : 'E'}${t.progress.num ?? '?'}`
        : '';
  const stOptions =
    unit === 'movie'
      ? [['none', 'Not watched'], ['done', 'Watched']]
      : [['none', 'Not started'], ['prog', unit === 'ch' ? 'Reading' : 'Watching'], ['done', 'Finished']];
  const unseenLabel = unit === 'ch' ? 'Not read yet' : unit === 'movie' ? 'Not watched yet' : 'Not seen yet';

  return (
    <article className={`card${checked ? ' checked' : ''}`}>
      {isNew && (
        <div className="ribbon new" title="Added to JRC in the last 24 hours">
          NEW
        </div>
      )}
      {isUpd && (
        <div className="ribbon upd" title="New episode, chapter or season in the last 24 hours">
          UPDATED
        </div>
      )}
      {owner && selecting && (
        <label className="pick">
          <input type="checkbox" aria-label={`Select ${m.title}`} checked={checked} onChange={onToggle} />
        </label>
      )}

      <div className="top">
        <Poster src={m.poster} title={m.title} />
        <div className="info">
          <h3 className="display">
            <a href={m.link} target="_blank" rel="noreferrer" style={{ color: 'inherit', textDecoration: 'none' }}>
              {m.title}
            </a>
          </h3>
          <div className="meta">{[m.year, m.language, m.region].filter(Boolean).join(' · ')}</div>
          <div className="chips">
            <span className={`status s-${m.status}`}>{m.status}</span>
            <span className="kind">{t.kind}</span>
            {owner && progLabel && <span className="mine-chip">{progLabel}</span>}
          </div>
          <div className="ratings">
            <span>Official:</span>
            {m.officialRating != null ? (
              <span className="stars-row">
                <Stars value={m.officialRating} color="var(--star)" />
                <span className="muted">{fmt1(m.officialRating)} / 5</span>
              </span>
            ) : (
              <span className="muted">No rating yet</span>
            )}
            <span>Mine:</span>
            {unseen ? (
              <span className="unseen" title="Joel hasn't started this yet, so no rating">
                <EyeOffIcon />
                {unseenLabel}
              </span>
            ) : t.myRating != null ? (
              <span className="stars-row">
                <Stars value={t.myRating} color="var(--mine)" />
                <span className="muted">{fmt1(t.myRating)} / 5</span>
              </span>
            ) : (
              <span className="muted">Not rated yet</span>
            )}
          </div>
        </div>
      </div>

      {(m.genres.length > 0 || t.lgbt) && (
        <div className="chips">
          {t.lgbt && <span className="tag lgbt">LGBT+</span>}
          {m.genres.map((g) => (
            <span key={g} className="tag">
              {g}
            </span>
          ))}
        </div>
      )}

      {m.altTitles.length > 0 && (
        <Clamp lines={2} className="aka">
          <b>Also known as </b>
          {m.altTitles.join('  ·  ')}
        </Clamp>
      )}

      {t.tab !== 'webtoons' && m.cast.length > 0 && (
        <div className="cast">
          {m.cast.map((p) => (
            <div key={p.name} className="person">
              <Bubble src={p.photo} name={p.name} />
              <span>{p.name}</span>
            </div>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div className="counts">{line}</div>
        {chips.length > 0 && (
          <div className="chips">
            {(showAllChips ? chips : chips.slice(0, 6)).map((c) => (
              <span key={c} className="pill">
                {c}
              </span>
            ))}
            {chips.length > 6 && (
              <button type="button" className="pill more-pill" onClick={() => setShowAllChips(!showAllChips)} aria-expanded={showAllChips}>
                {showAllChips ? 'Show less' : `+${chips.length - 6} more`}
              </button>
            )}
          </div>
        )}
      </div>

      {m.description && (
        <Clamp lines={4} className="desc">
          {m.description}
        </Clamp>
      )}

      {owner && !selecting && (
        <div className="owner-row">
          <label>
            Me
            <select
              aria-label={`My progress for ${m.title}`}
              value={t.progress.st}
              onChange={(e) => {
                const st = e.target.value as Progress['st'];
                onProgress(st === 'prog' ? { st, season: t.progress.season ?? 1, num: t.progress.num } : { st });
              }}
            >
              {stOptions.map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {t.progress.st === 'prog' && multiSeason && (
            <label>
              Season
              <select
                aria-label="Season"
                value={t.progress.season ?? 1}
                onChange={(e) => onProgress({ ...t.progress, season: Number(e.target.value) })}
              >
                {m.seasons.map((s) => (
                  <option key={s.number} value={s.number}>
                    {s.number}
                  </option>
                ))}
              </select>
            </label>
          )}
          {t.progress.st === 'prog' && (
            <label>
              {unit === 'ch' ? 'Chapter' : 'Episode'}
              <input type="number" min={1} inputMode="numeric" aria-label={unit === 'ch' ? 'Chapter' : 'Episode'} value={num} onChange={(e) => saveNum(e.target.value)} />
            </label>
          )}
          <label title={t.lgbtOverride == null ? 'Set automatically from the source site — tick or untick to override' : 'Set by you'}>
            <input type="checkbox" checked={t.lgbt} onChange={(e) => onLgbt(e.target.checked)} style={{ width: 16, height: 16, accentColor: 'var(--ac)' }} />
            LGBT+
          </label>
          {!unseen && (
            <label className="end">
              My rating
              <select
                aria-label={`My rating for ${m.title}`}
                value={t.myRating != null ? String(t.myRating) : ''}
                onChange={(e) => onRating(e.target.value ? Number(e.target.value) : null)}
              >
                <option value="">—</option>
                {RATINGS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
    </article>
  );
}
