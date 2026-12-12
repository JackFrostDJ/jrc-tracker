'use client';

import type { ProgressState, Tab } from '@/lib/types';
import { RATINGS } from '@/lib/types';

/** Status, where-I'm-up-to marker and rating for a title being added. Shared by + Add title and Import. */
export interface Draft {
  st: ProgressState;
  rating: string; // '' = no rating
  season: string; // '' = not set
  num: string; // episode (shows) or chapter (webtoons)
}

export const newDraft = (st: ProgressState = 'done', rating = ''): Draft => ({ st, rating, season: '', num: '' });

/** The item fields the add endpoint expects. */
export const draftPayload = (d: Draft) => ({
  status: d.st,
  rating: d.st !== 'none' && d.rating ? Number(d.rating) : null,
  season: d.st === 'prog' && d.season ? Number(d.season) : undefined,
  num: d.st === 'prog' && d.num ? Number(d.num) : undefined,
});

const posInt = (v: string) => v.replace(/[^\d]/g, '').slice(0, 5);

export default function ProgressFields({ tab, draft, onChange, title }: { tab: Tab; draft: Draft; onChange: (d: Draft) => void; title: string }) {
  const movie = tab === 'movies';
  const reading = tab === 'webtoons';
  const set = (patch: Partial<Draft>) => onChange({ ...draft, ...patch });
  // Movies have no "in progress": fold it into "not watched".
  const st = movie && draft.st === 'prog' ? 'none' : draft.st;

  return (
    <div className="prog-fields">
      <label>
        Status
        <select aria-label={`Status for ${title}`} value={st} onChange={(e) => set({ st: e.target.value as ProgressState })}>
          <option value="none">{movie ? 'Not watched' : 'Not started'}</option>
          {!movie && <option value="prog">{reading ? 'Reading' : 'Watching'}</option>}
          <option value="done">{movie ? 'Watched' : 'Finished'}</option>
        </select>
      </label>
      {st === 'prog' && !reading && (
        <label>
          Season
          <input inputMode="numeric" aria-label={`Season for ${title}`} placeholder="1" value={draft.season} onChange={(e) => set({ season: posInt(e.target.value) })} style={{ width: 52 }} />
        </label>
      )}
      {st === 'prog' && (
        <label>
          {reading ? 'Chapter' : 'Episode'}
          <input
            inputMode="numeric"
            aria-label={`${reading ? 'Chapter' : 'Episode'} for ${title}`}
            placeholder="—"
            value={draft.num}
            onChange={(e) => set({ num: posInt(e.target.value) })}
            style={{ width: 64 }}
          />
        </label>
      )}
      <label>
        My rating
        <select aria-label={`My rating for ${title}`} value={st === 'none' ? '' : draft.rating} disabled={st === 'none'} onChange={(e) => set({ rating: e.target.value })}>
          <option value="">{st === 'none' ? (reading ? 'Not read yet' : movie ? 'Not watched yet' : 'Not seen yet') : 'No rating'}</option>
          {RATINGS.map((x) => (
            <option key={x} value={x}>
              {x}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
