import { getJson, round1, shortDescription, uniq } from '../http';
import { isLgbtText } from '../lgbt';
import { isAsian, languageName, regionName } from '../lang';
import type { Kind, Meta, SearchResult, Status } from '../types';

const BASE = 'https://api.themoviedb.org/3';
const ANIMATION = 16;
const img = (path: string | null | undefined, size: string) => (path ? `https://image.tmdb.org/t/p/${size}${path}` : null);

function headers() {
  const token = process.env.TMDB_READ_TOKEN;
  if (!token) throw new Error('TMDB_READ_TOKEN is not set');
  return { Authorization: `Bearer ${token}`, accept: 'application/json' };
}

type TmdbType = 'movie' | 'tv';

interface SearchItem {
  id: number;
  title?: string;
  name?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path: string | null;
  original_language: string;
  genre_ids: number[];
  origin_country?: string[];
}

function classify(type: TmdbType, lang: string, region: string | undefined, animated: boolean): { kind: Kind; asianLive: boolean } {
  const asianLive = !animated && isAsian(lang, region);
  if (type === 'movie') return { kind: animated ? 'Animated' : 'Live-Action', asianLive };
  if (animated && lang === 'ja') return { kind: 'Anime', asianLive };
  return { kind: asianLive ? 'Drama' : 'Series', asianLive };
}

/** Japanese animation normally comes from MyAnimeList; TMDB's copies are only used when MyAnimeList can't answer. */
const isAnime = (lang: string, animated: boolean) => animated && lang === 'ja';

function toResult(r: SearchItem, type: TmdbType): SearchResult {
  const animated = (r.genre_ids ?? []).includes(ANIMATION);
  const { kind, asianLive } = classify(type, r.original_language, r.origin_country?.[0], animated);
  return {
    source: type === 'movie' ? 'tmdb-movie' : 'tmdb-tv',
    sourceId: String(r.id),
    tab: type === 'movie' ? 'movies' : 'shows',
    kind,
    title: r.title ?? r.name ?? 'Untitled',
    year: (r.release_date ?? r.first_air_date ?? '').slice(0, 4),
    poster: img(r.poster_path, 'w92'),
    via: asianLive ? 'TMDB + MyDramaList' : 'TMDB + OMDb',
    region: r.origin_country?.[0] ? regionName(r.origin_country[0]) : undefined,
    language: languageName(r.original_language),
  } satisfies SearchResult;
}

/** `year` narrows to that release / first-air year; `limit` caps how many come back. */
export async function searchTmdb(q: string, type: TmdbType, opts: { year?: string; limit?: number; includeAnime?: boolean } = {}): Promise<SearchResult[]> {
  const yearParam = opts.year ? `&${type === 'tv' ? 'first_air_date_year' : 'year'}=${encodeURIComponent(opts.year)}` : '';
  const url = `${BASE}/search/${type}?query=${encodeURIComponent(q)}&include_adult=false&page=1${yearParam}`;
  const data = await getJson<{ results: SearchItem[] }>(url, { headers: headers() });
  return data.results
    .filter((r) => opts.includeAnime || !isAnime(r.original_language, (r.genre_ids ?? []).includes(ANIMATION)))
    .slice(0, opts.limit ?? 8)
    .map((r) => toResult(r, type));
}

/** Finds the TMDB entry for an IMDb id (tt1234567), if TMDB has one. */
export async function findByImdbId(imdbId: string): Promise<SearchResult | null> {
  const data = await getJson<{ movie_results: SearchItem[]; tv_results: SearchItem[] }>(`${BASE}/find/${encodeURIComponent(imdbId)}?external_source=imdb_id`, {
    headers: headers(),
  });
  if (data.tv_results?.[0]) return toResult(data.tv_results[0], 'tv');
  if (data.movie_results?.[0]) return toResult(data.movie_results[0], 'movie');
  return null;
}

const GENRE_FIX: Record<string, string> = { 'Science Fiction': 'Sci-Fi', 'TV Movie': 'TV Movie' };
function genres(list: { name: string }[]): string[] {
  return uniq(
    list.flatMap((g) => g.name.split(' & ')).map((g) => GENRE_FIX[g] ?? g),
    5,
  );
}

function movieStatus(s: string): Status {
  if (s === 'Released') return 'Completed';
  if (s === 'Canceled') return 'Cancelled';
  return 'TBA';
}
function tvStatus(s: string): Status {
  if (s === 'Returning Series') return 'Releasing';
  if (s === 'Ended') return 'Completed';
  if (s === 'Canceled') return 'Cancelled';
  return 'TBA';
}

interface Common {
  original_language: string;
  genres: { name: string }[];
  overview: string;
  poster_path: string | null;
  origin_country?: string[];
  vote_average: number;
  vote_count: number;
  status: string;
}
interface MovieDetails extends Common {
  title: string;
  original_title: string;
  release_date: string;
  runtime: number | null;
  imdb_id: string | null;
  production_countries: { iso_3166_1: string }[];
  credits: { cast: { name: string; profile_path: string | null }[] };
  alternative_titles: { titles: { iso_3166_1: string; title: string }[] };
  keywords?: { keywords?: { name: string }[] };
}
interface TvDetails extends Common {
  name: string;
  original_name: string;
  first_air_date: string;
  last_air_date: string | null;
  number_of_episodes: number | null;
  last_episode_to_air: { season_number: number; episode_number: number } | null;
  seasons: { season_number: number; episode_count: number }[];
  external_ids: { imdb_id: string | null };
  aggregate_credits: { cast: { name: string; profile_path: string | null }[] };
  alternative_titles: { results: { iso_3166_1: string; title: string }[] };
  keywords?: { results?: { name: string }[] };
}

export interface TmdbFetched {
  kind: Kind;
  meta: Meta;
  imdbId: string | null;
  asianLive: boolean;
  originalTitle: string;
}

function altTitles(main: string, original: string, alts: { iso_3166_1: string; title: string }[]) {
  const list = [original !== main ? original : ''];
  // Non-Latin-script titles first: they are the ones a friend can't guess from the English name.
  const sorted = [...alts].sort((a, b) => Number(/^[\x00-\x7F]*$/.test(a.title)) - Number(/^[\x00-\x7F]*$/.test(b.title)));
  for (const a of sorted) if (a.title !== main) list.push(`${a.title} (${regionName(a.iso_3166_1)})`);
  return uniq(list, 5);
}

const tmdbRating = (d: Common) => (d.vote_count >= 20 ? round1(d.vote_average / 2) : null);

export async function tmdbDetails(type: TmdbType, id: string): Promise<TmdbFetched> {
  const extra = type === 'movie' ? 'credits,alternative_titles,keywords' : 'aggregate_credits,alternative_titles,external_ids,keywords';
  const url = `${BASE}/${type}/${encodeURIComponent(id)}?append_to_response=${extra}`;

  if (type === 'movie') {
    const d = await getJson<MovieDetails>(url, { headers: headers() });
    const animated = d.genres.some((g) => g.name === 'Animation');
    const region = d.origin_country?.[0] ?? d.production_countries[0]?.iso_3166_1;
    const { kind, asianLive } = classify('movie', d.original_language, region, animated);
    return {
      kind,
      asianLive,
      imdbId: d.imdb_id,
      originalTitle: d.original_title,
      meta: {
        title: d.title,
        altTitles: altTitles(d.title, d.original_title, d.alternative_titles?.titles ?? []),
        poster: img(d.poster_path, 'w342'),
        year: (d.release_date ?? '').slice(0, 4),
        language: languageName(d.original_language),
        region: regionName(region),
        status: movieStatus(d.status),
        officialRating: tmdbRating(d),
        genres: genres(d.genres),
        cast: d.credits.cast.slice(0, 4).map((c) => ({ name: c.name, photo: img(c.profile_path, 'w185') })),
        seasons: [],
        totalEpisodes: null,
        runtimeMin: d.runtime || null,
        chapters: null,
        latestChapter: null,
        volumes: null,
        description: shortDescription(d.overview ?? ''),
        link: `https://www.themoviedb.org/movie/${id}`,
        lgbt: isLgbtText(...(d.keywords?.keywords ?? []).map((k) => k.name)),
      },
    };
  }

  const d = await getJson<TvDetails>(url, { headers: headers() });
  const animated = d.genres.some((g) => g.name === 'Animation');
  const region = d.origin_country?.[0];
  const { kind, asianLive } = classify('tv', d.original_language, region, animated);
  const status = tvStatus(d.status);
  const start = (d.first_air_date ?? '').slice(0, 4);
  const end = status === 'Completed' || status === 'Cancelled' ? (d.last_air_date ?? '').slice(0, 4) : '';
  const seasons = d.seasons.filter((s) => s.season_number > 0 && s.episode_count > 0).map((s) => ({ number: s.season_number, episodes: s.episode_count }));
  return {
    kind,
    asianLive,
    imdbId: d.external_ids?.imdb_id ?? null,
    originalTitle: d.original_name,
    meta: {
      title: d.name,
      altTitles: altTitles(d.name, d.original_name, d.alternative_titles?.results ?? []),
      poster: img(d.poster_path, 'w342'),
      year: !start ? '' : end && end !== start ? `${start}–${end}` : end ? start : `${start}–`,
      language: languageName(d.original_language),
      region: regionName(region),
      status,
      officialRating: tmdbRating(d),
      genres: genres(d.genres),
      cast: d.aggregate_credits.cast.slice(0, 4).map((c) => ({ name: c.name, photo: img(c.profile_path, 'w185') })),
      seasons,
      totalEpisodes: d.number_of_episodes ?? seasons.reduce((n, s) => n + s.episodes, 0),
      latestEpisode: d.last_episode_to_air
        ? { season: d.last_episode_to_air.season_number, episode: d.last_episode_to_air.episode_number }
        : null,
      runtimeMin: null,
      chapters: null,
      latestChapter: null,
      volumes: null,
      description: shortDescription(d.overview ?? ''),
      link: `https://www.themoviedb.org/tv/${id}`,
      lgbt: isLgbtText(...(d.keywords?.results ?? []).map((k) => k.name)),
    },
  };
}
