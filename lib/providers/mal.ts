import { getJson, round1, shortDescription, uniq } from '../http';
import { isLgbtText } from '../lgbt';
import type { Fetched, Meta, SearchResult, Status } from '../types';

/**
 * Official MyAnimeList API v2. Optional: used instead of Jikan when MAL_CLIENT_ID is set,
 * because Jikan (the free unofficial API) often refuses requests from cloud servers.
 * Get a Client ID at https://myanimelist.net/apiconfig. No cast data, so cast still
 * comes from Jikan when Jikan answers.
 */
const BASE = 'https://api.myanimelist.net/v2';
export const malEnabled = () => !!process.env.MAL_CLIENT_ID?.trim();
const headers = () => ({ 'X-MAL-CLIENT-ID': process.env.MAL_CLIENT_ID!.trim() });

const FIELDS =
  'alternative_titles,start_date,end_date,synopsis,mean,media_type,status,genres,num_episodes,average_episode_duration,main_picture';

interface MalAnime {
  id: number;
  title: string;
  main_picture?: { medium?: string; large?: string };
  alternative_titles?: { synonyms?: string[]; en?: string; ja?: string };
  start_date?: string;
  end_date?: string;
  synopsis?: string;
  mean?: number;
  media_type?: string; // tv, movie, ona, ova, special, music, …
  status?: string; // finished_airing, currently_airing, not_yet_aired
  genres?: { name: string }[];
  num_episodes?: number;
  average_episode_duration?: number; // seconds
}

const SKIP = new Set(['music', 'pv', 'cm']);
const isMovie = (a: MalAnime) => a.media_type === 'movie';
const display = (a: MalAnime) => a.alternative_titles?.en || a.title;
const years = (a: MalAnime) => {
  const s = (a.start_date ?? '').slice(0, 4);
  const e = (a.end_date ?? '').slice(0, 4);
  if (isMovie(a) || !s) return s;
  return a.status === 'currently_airing' ? `${s}–` : e && e !== s ? `${s}–${e}` : s;
};

export async function searchMal(q: string): Promise<SearchResult[]> {
  const res = await getJson<{ data: { node: MalAnime }[] }>(
    `${BASE}/anime?q=${encodeURIComponent(q.slice(0, 60))}&limit=10&nsfw=false&fields=${FIELDS}`,
    { headers: headers() },
  );
  return res.data
    .map((d) => d.node)
    .filter((a) => !SKIP.has(a.media_type ?? ''))
    .map((a) => ({
      source: 'mal' as const,
      sourceId: String(a.id),
      tab: isMovie(a) ? ('movies' as const) : ('shows' as const),
      kind: isMovie(a) ? ('Animated' as const) : ('Anime' as const),
      title: display(a),
      year: years(a),
      poster: a.main_picture?.medium ?? null,
      via: 'MyAnimeList',
      region: 'Japan',
      language: 'Japanese',
    }));
}

function status(s?: string): Status {
  if (s === 'currently_airing') return 'Releasing';
  if (s === 'finished_airing') return 'Completed';
  return 'TBA';
}

/** Details from the official API; `cast` is filled in by the caller (from Jikan) when available. */
export async function malDetails(id: string): Promise<Fetched> {
  const a = await getJson<MalAnime>(`${BASE}/anime/${encodeURIComponent(id)}?fields=${FIELDS}`, { headers: headers() });
  const movie = isMovie(a);
  const title = display(a);
  const meta: Meta = {
    title,
    altTitles: uniq([a.alternative_titles?.ja ?? '', a.title !== title ? a.title : '', ...(a.alternative_titles?.synonyms ?? [])], 5),
    poster: a.main_picture?.large ?? a.main_picture?.medium ?? null,
    year: years(a),
    language: 'Japanese',
    region: 'Japan',
    status: status(a.status),
    officialRating: a.mean ? round1(a.mean / 2) : null,
    genres: uniq((a.genres ?? []).map((g) => g.name), 5),
    cast: [],
    seasons: [],
    totalEpisodes: movie ? null : a.num_episodes || null,
    runtimeMin: movie && a.average_episode_duration ? Math.round(a.average_episode_duration / 60) : null,
    chapters: null,
    latestChapter: null,
    volumes: null,
    description: shortDescription(a.synopsis ?? ''),
    link: `https://myanimelist.net/anime/${a.id}`,
    lgbt: isLgbtText(...(a.genres ?? []).map((g) => g.name)),
  };
  return { tab: movie ? 'movies' : 'shows', kind: movie ? 'Animated' : 'Anime', meta };
}

/** One step of a sequel chain: this entry as a search result, whether it's a TV/web season, and its sequels. */
export async function malChainNode(id: string): Promise<{ result: SearchResult; isSeason: boolean; sequels: string[] }> {
  const a = await getJson<MalAnime & { related_anime?: { node: { id: number }; relation_type: string }[] }>(
    `${BASE}/anime/${encodeURIComponent(id)}?fields=${FIELDS},related_anime`,
    { headers: headers() },
  );
  return {
    result: {
      source: 'mal',
      sourceId: String(a.id),
      tab: isMovie(a) ? 'movies' : 'shows',
      kind: isMovie(a) ? 'Animated' : 'Anime',
      title: display(a),
      year: years(a),
      poster: a.main_picture?.medium ?? null,
      via: 'MyAnimeList',
      region: 'Japan',
      language: 'Japanese',
    },
    isSeason: a.media_type === 'tv' || a.media_type === 'ona',
    sequels: (a.related_anime ?? []).filter((r) => r.relation_type === 'sequel').map((r) => String(r.node.id)),
  };
}
