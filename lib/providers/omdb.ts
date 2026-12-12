import { getJson, round1, shortDescription, uniq } from '../http';
import { isAsian } from '../lang';
import { isLgbtText } from '../lgbt';
import type { Fetched, Kind, SearchResult, Status } from '../types';

/**
 * OMDb reads IMDb's data. Used for the IMDb rating of TMDB titles, and as a fallback
 * source for titles that are on IMDb but not on TMDB (small web series, shorts…).
 * Free key: 1,000 requests a day.
 */
const BASE = 'https://www.omdbapi.com/';
const key = () => process.env.OMDB_API_KEY;
const NA = (v: string | undefined) => (!v || v === 'N/A' ? '' : v);

/** IMDb rating (out of 10) via OMDb, returned out of 5. Null when unavailable. */
export async function imdbRating(imdbId: string): Promise<number | null> {
  const k = key();
  if (!k) return null;
  const data = await getJson<{ Response: string; imdbRating?: string }>(`${BASE}?i=${encodeURIComponent(imdbId)}&apikey=${encodeURIComponent(k)}`);
  const n = Number(data.imdbRating);
  return data.Response === 'True' && Number.isFinite(n) && n > 0 ? round1(n / 2) : null;
}

/** Pulls an IMDb id out of "tt1234567" or any imdb.com/title/tt1234567/… link. */
export function imdbIdFrom(text: string): string | null {
  const m = /\b(tt\d{6,10})\b/.exec(text);
  return m ? m[1] : null;
}

interface OmdbHit {
  Title: string;
  Year: string;
  imdbID: string;
  Type: string;
  Poster: string;
}

/** Title search on IMDb (via OMDb). Returns IMDb hits as search results with source 'imdb'. */
export async function searchOmdb(title: string, year?: string): Promise<SearchResult[]> {
  const k = key();
  if (!k) return [];
  const y = year ? `&y=${encodeURIComponent(year)}` : '';
  const data = await getJson<{ Response: string; Search?: OmdbHit[] }>(`${BASE}?s=${encodeURIComponent(title)}${y}&apikey=${encodeURIComponent(k)}`);
  if (data.Response !== 'True' || !data.Search) return [];
  return data.Search.filter((h) => h.Type === 'movie' || h.Type === 'series')
    .slice(0, 6)
    .map((h) => ({
      source: 'imdb' as const,
      sourceId: h.imdbID,
      tab: h.Type === 'movie' ? ('movies' as const) : ('shows' as const),
      kind: h.Type === 'movie' ? ('Live-Action' as const) : ('Series' as const),
      title: h.Title,
      year: h.Year.replace(/[–-]$/, ''),
      poster: NA(h.Poster) || null,
      via: 'IMDb',
    }));
}

interface OmdbTitle {
  Response: string;
  Title: string;
  Year: string;
  Runtime: string;
  Genre: string;
  Actors: string;
  Plot: string;
  Language: string;
  Country: string;
  Poster: string;
  imdbRating: string;
  Type: string;
  totalSeasons?: string;
}

const COUNTRY: Record<string, string> = { 'United States': 'USA', 'United Kingdom': 'UK' };
const LANG_CODE: Record<string, string> = {
  Korean: 'ko',
  Japanese: 'ja',
  Chinese: 'zh',
  Mandarin: 'zh',
  Cantonese: 'cn',
  Thai: 'th',
  Filipino: 'tl',
  Tagalog: 'tl',
};

/** Full card data for an IMDb-only title. Cast comes without photos (OMDb has none). */
export async function omdbDetails(imdbId: string): Promise<Fetched> {
  const k = key();
  if (!k) throw new Error('OMDB_API_KEY is not set');
  const d = await getJson<OmdbTitle>(`${BASE}?i=${encodeURIComponent(imdbId)}&plot=full&apikey=${encodeURIComponent(k)}`);
  if (d.Response !== 'True') throw new Error(`OMDb has no title ${imdbId}`);

  const movie = d.Type === 'movie';
  const genres = NA(d.Genre).split(', ').filter(Boolean);
  const language = NA(d.Language).split(', ')[0] || 'Unknown';
  const country = NA(d.Country).split(', ')[0] || 'Unknown';
  const region = COUNTRY[country] ?? country;
  const animated = genres.includes('Animation');
  let kind: Kind;
  if (movie) kind = animated ? 'Animated' : 'Live-Action';
  else if (animated && language === 'Japanese') kind = 'Anime';
  else kind = !animated && isAsian(LANG_CODE[language], null) ? 'Drama' : 'Series';

  // "2016–" = still running, "2016–2018" or "2016" = finished.
  const year = NA(d.Year).replace(/\s/g, '');
  const status: Status = movie ? 'Completed' : /[–-]$/.test(year) ? 'Releasing' : 'Completed';

  // Per-season episode counts (one small call per season, at most 10).
  const seasons: { number: number; episodes: number }[] = [];
  const total = Number(d.totalSeasons);
  if (!movie && Number.isFinite(total) && total > 0) {
    for (let s = 1; s <= Math.min(total, 10); s++) {
      try {
        const season = await getJson<{ Response: string; Episodes?: unknown[] }>(
          `${BASE}?i=${encodeURIComponent(imdbId)}&Season=${s}&apikey=${encodeURIComponent(k)}`,
        );
        if (season.Response === 'True' && season.Episodes?.length) seasons.push({ number: s, episodes: season.Episodes.length });
      } catch {
        break;
      }
    }
  }

  const rating = Number(d.imdbRating);
  const runtime = Number(/(\d+)\s*min/.exec(NA(d.Runtime))?.[1]);
  return {
    tab: movie ? 'movies' : 'shows',
    kind,
    meta: {
      title: d.Title,
      altTitles: [],
      poster: NA(d.Poster) || null,
      year,
      language,
      region,
      status,
      officialRating: Number.isFinite(rating) && rating > 0 ? round1(rating / 2) : null,
      genres: uniq(genres, 5),
      cast: NA(d.Actors)
        .split(', ')
        .filter(Boolean)
        .slice(0, 4)
        .map((name) => ({ name, photo: null })),
      seasons,
      totalEpisodes: seasons.length ? seasons.reduce((n, s) => n + s.episodes, 0) : null,
      runtimeMin: movie && runtime ? runtime : null,
      chapters: null,
      latestChapter: null,
      volumes: null,
      description: shortDescription(NA(d.Plot)),
      link: `https://www.imdb.com/title/${imdbId}/`,
      lgbt: isLgbtText(NA(d.Genre), NA(d.Plot)),
    },
  };
}

/** One IMDb title as a search result (title, year, type, poster) — for pasted IMDb links. */
export async function omdbBrief(imdbId: string): Promise<SearchResult | null> {
  const k = key();
  if (!k) return null;
  const d = await getJson<OmdbTitle>(`${BASE}?i=${encodeURIComponent(imdbId)}&apikey=${encodeURIComponent(k)}`);
  if (d.Response !== 'True' || (d.Type !== 'movie' && d.Type !== 'series')) return null;
  return {
    source: 'imdb',
    sourceId: imdbId,
    tab: d.Type === 'movie' ? 'movies' : 'shows',
    kind: d.Type === 'movie' ? 'Live-Action' : 'Series',
    title: d.Title,
    year: NA(d.Year).replace(/[–-]$/, ''),
    poster: NA(d.Poster) || null,
    via: 'IMDb',
  };
}
