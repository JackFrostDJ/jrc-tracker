import type { Progress, Source, Tab, Title } from './types';
import { TABS } from './types';

/** Friends only learn whether Joel has started a title, not where he stopped. */
export function forViewer(t: Title, owner: boolean): Title {
  if (owner) return t;
  return { ...t, progress: { st: t.progress.st === 'none' ? 'none' : 'done' } };
}

const SOURCES: Source[] = ['tmdb-movie', 'tmdb-tv', 'mal', 'anilist', 'imdb'];
export const isSource = (v: unknown): v is Source => SOURCES.includes(v as Source);
export const isTab = (v: unknown): v is Tab => TABS.includes(v as Tab);

/** Ratings are 0.5–5 in half steps, or null. Returns undefined for anything invalid. */
export function parseRating(v: unknown): number | null | undefined {
  if (v === null) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0.5 || n > 5 || Math.round(n * 2) !== n * 2) return undefined;
  return n;
}

export function parseProgress(v: unknown): Progress | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const p = v as Record<string, unknown>;
  if (p.st !== 'none' && p.st !== 'prog' && p.st !== 'done') return undefined;
  const int = (x: unknown) => (x == null || x === '' ? undefined : Number.isInteger(Number(x)) && Number(x) > 0 && Number(x) < 100000 ? Number(x) : NaN);
  const season = int(p.season);
  const num = int(p.num);
  if (Number.isNaN(season) || Number.isNaN(num)) return undefined;
  return p.st === 'prog' ? { st: 'prog', season, num } : { st: p.st };
}
