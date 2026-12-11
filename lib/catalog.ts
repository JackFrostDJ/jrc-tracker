import 'server-only';
import { aniListDetails, searchAniList } from './providers/anilist';
import { jikanDetails, searchJikan } from './providers/jikan';
import { latestChapter } from './providers/mangaupdates';
import { mdlRating } from './providers/mdl';
import { imdbRating } from './providers/omdb';
import { searchTmdb, tmdbDetails } from './providers/tmdb';
import { hintTargets, scoreCandidate, type Wanted } from './match';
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

/** Stops waiting for a slow site after `ms`; the import treats it like a site that found nothing. */
function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([p.catch(() => fallback), new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);
}

/**
 * Search used by list imports. Asks the fewest sites it can:
 *  - a hint like (manhwa), (anime) or (USA) goes straight to the right site(s);
 *  - otherwise TMDB first, and AniList + MyAnimeList only if TMDB has no exact title match.
 * Each site gets at most 10 s, so one slow site can't stall a whole batch.
 */
export async function searchForImport(want: Wanted): Promise<{ results: SearchResult[]; failed: boolean }> {
  const LIMIT = 10_000;
  const targets = hintTargets(want.hint);
  let failedSites = 0;
  const guard = (p: Promise<SearchResult[]>) =>
    withTimeout(
      p.catch(() => {
        failedSites++;
        return [] as SearchResult[];
      }),
      LIMIT,
      null as SearchResult[] | null,
    ).then((r) => {
      if (r === null) {
        failedSites++;
        return [] as SearchResult[];
      }
      return r;
    });
  const tmdb = () => Promise.all([guard(searchTmdb(want.title, 'tv')), guard(searchTmdb(want.title, 'movie'))]).then((x) => x.flat());
  const anilist = () => guard(searchAniList(want.title));
  const jikan = () => guard(searchJikan(want.title));

  let results: SearchResult[];
  let asked: number;
  if (targets) {
    const jobs = [targets.tmdb ? tmdb() : null, targets.anilist ? anilist() : null, targets.jikan ? jikan() : null].filter(Boolean) as Promise<SearchResult[]>[];
    asked = (targets.tmdb ? 2 : 0) + (targets.anilist ? 1 : 0) + (targets.jikan ? 1 : 0);
    results = (await Promise.all(jobs)).flat();
  } else {
    results = await tmdb();
    asked = 2;
    const exact = results.some((r) => scoreCandidate(r, want, 0).titleScore === 6);
    if (!exact) {
      results = results.concat(...(await Promise.all([anilist(), jikan()])));
      asked += 2;
    }
  }
  return { results, failed: !results.length && failedSites >= asked };
}
