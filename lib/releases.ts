import type { Meta, Progress, Tab } from './types';

/**
 * Compares a title's metadata before and after a sync.
 *  - `updated`: something new came out (or the release status changed) → UPDATED banner.
 *  - `marker`:  where the first new episode/chapter is, when there is one.
 */
export interface ReleaseChange {
  updated: boolean;
  marker: { season?: number; num?: number } | null;
}

const chapterCount = (m: Meta) => m.chapters ?? m.latestChapter ?? null;

export function compareReleases(old: Meta, fresh: Meta, tab: Tab): ReleaseChange {
  let marker: ReleaseChange['marker'] = null;

  if (tab === 'webtoons') {
    const before = chapterCount(old);
    const after = chapterCount(fresh);
    if (before != null && after != null && after > before) marker = { num: Math.floor(before) + 1 };
  } else if (tab === 'shows') {
    if (fresh.latestEpisode) {
      // TMDB shows: compare the latest episode that has actually aired.
      // Saved before this field existed → nothing to compare yet; this sync just records it.
      if ('latestEpisode' in old) {
        const a = old.latestEpisode ?? null;
        const b = fresh.latestEpisode;
        if (!a || b.season > a.season) marker = { season: b.season, num: 1 };
        else if (b.season === a.season && b.episode > a.episode) marker = { season: b.season, num: a.episode + 1 };
      }
    } else {
      // MyAnimeList / IMDb shows: compare season and episode counts.
      const sa = old.seasons.length;
      const sb = fresh.seasons.length;
      if (sa > 0 && sb > sa) marker = { season: fresh.seasons[sb - 1].number, num: 1 };
      else if (sa > 0 && sb === sa && fresh.seasons[sb - 1].episodes > old.seasons[sa - 1].episodes)
        marker = { season: fresh.seasons[sb - 1].number, num: old.seasons[sa - 1].episodes + 1 };
      else if (!sb && old.totalEpisodes != null && fresh.totalEpisodes != null && fresh.totalEpisodes > old.totalEpisodes)
        marker = { num: old.totalEpisodes + 1 };
    }
  }

  return { updated: marker != null || old.status !== fresh.status, marker };
}

/**
 * If Joel had finished the title and something new came out, move him back to
 * Watching/Reading at the first new episode/chapter. Only from "Finished", so it
 * happens once: later releases don't move a marker he hasn't confirmed yet.
 */
export function progressAfter(progress: Progress, change: ReleaseChange): Progress | null {
  if (progress.st !== 'done' || !change.marker) return null;
  return { st: 'prog', season: change.marker.season, num: change.marker.num };
}
