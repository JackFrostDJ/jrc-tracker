import 'server-only';
import { aniListDetails, searchAniList } from './providers/anilist';
import { jikanDetails, searchJikan } from './providers/jikan';
import { latestChapter } from './providers/mangaupdates';
import { mdlRating } from './providers/mdl';
import { imdbRating } from './providers/omdb';
import { searchTmdb, tmdbDetails } from './providers/tmdb';
import type { Fetched, SearchResult, Source, Tab } from './types';

/** Searches every site that feeds the ticked tabs, in parallel. A site that fails is skipped, not fatal. */
export async function searchAll(q: string, tabs: Tab[]): Promise<{ results: SearchResult[]; errors: string[] }> {
  const want = new Set(tabs);
  const jobs: { name: string; run: Promise<SearchResult[]> }[] = [];
  if (want.has('movies')) jobs.push({ name: 'TMDB movies', run: searchTmdb(q, 'movie') });
  if (want.has('shows')) jobs.push({ name: 'TMDB shows', run: searchTmdb(q, 'tv') });
  if (want.has('movies') || want.has('shows')) jobs.push({ name: 'MyAnimeList', run: searchJikan(q) });
  if (want.has('webtoons')) jobs.push({ name: 'AniList', run: searchAniList(q) });

  const settled = await Promise.allSettled(jobs.map((j) => j.run));
  const results: SearchResult[] = [];
  const errors: string[] = [];
  settled.forEach((s, i) => {
    if (s.status === 'fulfilled') results.push(...s.value.filter((r) => want.has(r.tab)));
    else errors.push(`${jobs[i].name} search failed`);
  });

  // Interleave sources so the best hit from each site is near the top.
  const bySource = new Map<string, SearchResult[]>();
  for (const r of results) bySource.set(r.source + r.tab, [...(bySource.get(r.source + r.tab) ?? []), r]);
  const lists = [...bySource.values()];
  const mixed: SearchResult[] = [];
  for (let i = 0; mixed.length < results.length; i++) for (const l of lists) if (l[i]) mixed.push(l[i]);
  return { results: mixed.slice(0, 24), errors };
}

/** Full metadata for one title, with the official rating from the right site for its kind. */
export async function fetchDetails(source: Source, id: string): Promise<Fetched> {
  switch (source) {
    case 'tmdb-movie':
    case 'tmdb-tv': {
      const d = await tmdbDetails(source === 'tmdb-movie' ? 'movie' : 'tv', id);
      let rating: number | null = null;
      try {
        if (d.asianLive) rating = await mdlRating([d.meta.title, d.originalTitle], d.meta.year);
        else if (d.imdbId) rating = await imdbRating(d.imdbId);
      } catch {
        rating = null;
      }
      const meta = { ...d.meta, officialRating: rating ?? d.meta.officialRating };
      return { tab: source === 'tmdb-movie' ? 'movies' : 'shows', kind: d.kind, meta };
    }
    case 'mal':
      return jikanDetails(id);
    case 'anilist': {
      const f = await aniListDetails(id);
      if (f.meta.chapters == null && f.meta.status !== 'TBA') {
        try {
          f.meta.latestChapter = await latestChapter([f.meta.title, ...f.meta.altTitles.slice(0, 2)], f.meta.year);
        } catch {
          f.meta.latestChapter = null;
        }
      }
      return f;
    }
  }
}
