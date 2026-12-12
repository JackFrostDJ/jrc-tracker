import 'server-only';
import { aniListDetails, searchAniList } from './providers/anilist';
import { jikanCast, jikanChainNode, jikanDetails, searchJikan } from './providers/jikan';
import { malChainNode, malDetails, malEnabled, searchMal } from './providers/mal';
import { latestChapter } from './providers/mangaupdates';
import { mdlRating } from './providers/mdl';
import { imdbIdFrom, imdbRating, omdbBrief, omdbDetails, searchOmdb } from './providers/omdb';
import { findByImdbId, searchTmdb, tmdbDetails } from './providers/tmdb';
import { hintTargets, scoreCandidate, type Wanted } from './match';
import type { Fetched, SearchResult, Source, Tab } from './types';

/** Anime search: the official MyAnimeList API when a Client ID is set, else Jikan. */
const searchAnime = (q: string) => (malEnabled() ? searchMal(q) : searchJikan(q));

async function animeDetails(id: string): Promise<Fetched> {
  if (!malEnabled()) return jikanDetails(id);
  const f = await malDetails(id);
  f.meta.cast = await withTimeout(jikanCast(id), 8000, []); // cast only exists on Jikan
  return f;
}

/** TMDB's copy of a Japanese anime (series or film). */
const isTmdbAnime = (r: SearchResult) => r.source.startsWith('tmdb') && (r.kind === 'Anime' || (r.kind === 'Animated' && r.language === 'Japanese'));

/** Uses MyAnimeList for anime when it answered; otherwise keeps TMDB's anime so they don't vanish. */
const preferMal = (results: SearchResult[]) => (results.some((r) => r.source === 'mal') ? results.filter((r) => !isTmdbAnime(r)) : results);

/** Searches every site that feeds the ticked tabs, in parallel. A site that fails is skipped, not fatal. */
export async function searchAll(q: string, tabs: Tab[]): Promise<{ results: SearchResult[]; errors: string[] }> {
  const imdbId = imdbIdFrom(q);
  if (imdbId) {
    const hit = await lookupImdb(imdbId).catch(() => null);
    return { results: hit ? [hit] : [], errors: hit ? [] : ['IMDb lookup found nothing'] };
  }
  // "The Quest (2014)" → search "The Quest" for 2014 first.
  const yearMatch = /\s*\((19|20)\d{2}\)\s*$/.exec(q);
  const year = yearMatch ? yearMatch[0].replace(/\D/g, '') : undefined;
  const title = yearMatch ? q.slice(0, yearMatch.index).trim() || q : q;
  const want = new Set(tabs);
  const jobs: { name: string; run: Promise<SearchResult[]> }[] = [];
  if (want.has('movies')) jobs.push({ name: 'TMDB movies', run: searchTmdb(title, 'movie', { year, limit: 10, includeAnime: true }) });
  if (want.has('shows')) jobs.push({ name: 'TMDB shows', run: searchTmdb(title, 'tv', { year, limit: 10, includeAnime: true }) });
  if (want.has('movies') || want.has('shows')) jobs.push({ name: 'MyAnimeList', run: withTimeout(searchAnime(title), 12_000, null).then((r) => r ?? Promise.reject(new Error('timeout'))) });
  if (want.has('webtoons')) jobs.push({ name: 'AniList', run: searchAniList(title) });

  const settled = await Promise.allSettled(jobs.map((j) => j.run));
  let results: SearchResult[] = [];
  const errors: string[] = [];
  settled.forEach((s, i) => {
    if (s.status === 'fulfilled') results.push(...s.value.filter((r) => want.has(r.tab)));
    else if (jobs[i].name === 'MyAnimeList') errors.push('MyAnimeList didn’t answer — anime are shown from TMDB instead');
    else errors.push(`${jobs[i].name} search failed`);
  });
  results = preferMal(results);

  // Nothing close on the usual sites? Try IMDb (via OMDb) for films and shows only IMDb lists.
  const close = results.some((r) => scoreCandidate(r, { title, year }, 0).titleScore >= 3);
  if (!close && (want.has('movies') || want.has('shows'))) {
    try {
      let hits = await searchOmdb(title, year);
      if (!hits.length && year) hits = await searchOmdb(title);
      const mapped = await Promise.all(hits.slice(0, 5).map((h) => withTimeout(findByImdbId(h.sourceId), 8000, null).then((t) => t ?? h)));
      const seen = new Set(results.map((r) => `${r.source}:${r.sourceId}`));
      results.unshift(...mapped.filter((r) => want.has(r.tab) && !seen.has(`${r.source}:${r.sourceId}`)));
    } catch {
      errors.push('IMDb search failed');
    }
  }

  // Interleave sources so the best hit from each site is near the top.
  const bySource = new Map<string, SearchResult[]>();
  for (const r of results) bySource.set(r.source + r.tab, [...(bySource.get(r.source + r.tab) ?? []), r]);
  const lists = [...bySource.values()];
  const mixed: SearchResult[] = [];
  for (let i = 0; mixed.length < results.length; i++) for (const l of lists) if (l[i]) mixed.push(l[i]);
  return { results: mixed.slice(0, 24), errors };
}

/** An IMDb id → the TMDB entry when TMDB has it (richer data), else the IMDb entry itself. */
export async function lookupImdb(imdbId: string): Promise<SearchResult | null> {
  const viaTmdb = await findByImdbId(imdbId).catch(() => null);
  return viaTmdb ?? omdbBrief(imdbId);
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
      return animeDetails(id);
    case 'imdb':
      return omdbDetails(id);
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
  const imdbId = imdbIdFrom(want.title);
  if (imdbId) {
    const hit = await withTimeout(lookupImdb(imdbId), LIMIT, null);
    return { results: hit ? [hit] : [], failed: false };
  }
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
  const tmdbOnce = (year?: string) =>
    Promise.all([
      guard(searchTmdb(want.title, 'tv', { year, limit: 20, includeAnime: true })),
      guard(searchTmdb(want.title, 'movie', { year, limit: 20, includeAnime: true })),
    ]).then((x) => x.flat());
  // With a year, ask TMDB for that year first (common titles have dozens of namesakes), then without it.
  const tmdb = async () => {
    const first = await tmdbOnce(want.year);
    if (!want.year || first.some(isExact)) return first;
    return first.concat(await tmdbOnce());
  };
  const isExact = (r: SearchResult) => scoreCandidate(r, want, 0).titleScore === 6;
  const anilist = () => guard(searchAniList(want.title));
  const jikan = () => guard(searchAnime(want.title));

  let results: SearchResult[];
  let asked: number;
  if (targets) {
    // An (anime) hint also asks TMDB, as a backup for when MyAnimeList doesn't answer.
    const useTmdb = targets.tmdb || targets.jikan;
    const jobs = [useTmdb ? tmdb() : null, targets.anilist ? anilist() : null, targets.jikan ? jikan() : null].filter(Boolean) as Promise<
      SearchResult[]
    >[];
    asked = (useTmdb ? 2 : 0) + (targets.anilist ? 1 : 0) + (targets.jikan ? 1 : 0);
    results = (await Promise.all(jobs)).flat();
    if (targets.jikan && !targets.tmdb) results = results.filter((r) => r.source === 'mal' || isTmdbAnime(r));
  } else {
    results = await tmdb();
    asked = 2;
    const exact = results.filter(isExact);
    if (!exact.length) {
      results = results.concat(...(await Promise.all([anilist(), jikan()])));
      asked += 2;
    } else if (exact.some(isTmdbAnime)) {
      // It's an anime on TMDB: get the MyAnimeList version too (preferred when it answers).
      results = results.concat(await jikan());
      asked += 1;
    }
  }
  results = preferMal(results);

  // Last resort: IMDb (via OMDb) for titles none of the other sites list.
  if (!results.some((r) => scoreCandidate(r, want, 0).titleScore >= 3)) {
    const hits = await guard(searchOmdb(want.title, want.year).then((h) => (h.length || !want.year ? h : searchOmdb(want.title))));
    const mapped = await Promise.all(hits.slice(0, 4).map((h) => withTimeout(findByImdbId(h.sourceId), LIMIT, null).then((t) => t ?? h)));
    const seen = new Set(results.map((r) => `${r.source}:${r.sourceId}`));
    results = results.concat(mapped.filter((r) => !seen.has(`${r.source}:${r.sourceId}`)));
  }
  return { results, failed: !results.length && failedSites >= asked };
}

/**
 * MyAnimeList lists each anime season as its own entry, linked by "sequel".
 * Starting from season 1, follows the chain and returns up to `count` TV/web seasons
 * (films, OVAs and specials in between are skipped but still followed).
 */
export async function animeSeasonChain(rootId: string, count: number): Promise<SearchResult[]> {
  const node = malEnabled() ? malChainNode : jikanChainNode;
  const out: SearchResult[] = [];
  const seen = new Set<string>();
  let id: string | undefined = rootId;
  for (let step = 0; id && out.length < count && step < 15; step++) {
    if (seen.has(id)) break;
    seen.add(id);
    const n: Awaited<ReturnType<typeof node>> | null = await withTimeout(node(id), 10_000, null);
    if (!n) break;
    if (n.isSeason || step === 0) out.push(n.result);
    id = n.sequels[0];
  }
  return out;
}
