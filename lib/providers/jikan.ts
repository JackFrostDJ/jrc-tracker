import { getJson, round1, shortDescription, throttle, uniq } from '../http';
import { isLgbtText } from '../lgbt';
import type { Fetched, Meta, SearchResult, Status } from '../types';

/** Jikan: unofficial MyAnimeList API. No key needed; limited to ~3 requests/second. */
const BASE = 'https://api.jikan.moe/v4';
const slot = throttle(400);
const get = <T>(path: string) => slot(() => getJson<T>(`${BASE}${path}`));

interface Anime {
  mal_id: number;
  title: string;
  title_english: string | null;
  title_japanese: string | null;
  title_synonyms?: string[];
  type: string | null;
  episodes: number | null;
  status: string;
  duration: string | null;
  score: number | null;
  synopsis: string | null;
  year: number | null;
  aired: { from: string | null; to: string | null };
  images: { jpg: { image_url: string; large_image_url?: string } };
  genres: { name: string }[];
  themes?: { name: string }[];
  url: string;
}

const isMovie = (type: string | null) => type === 'Movie';
const SKIP = new Set(['Music', 'PV', 'CM']);
const display = (a: Pick<Anime, 'title' | 'title_english'>) => a.title_english || a.title;
const years = (a: Anime) => {
  const s = (a.aired.from ?? '').slice(0, 4) || (a.year ? String(a.year) : '');
  const e = (a.aired.to ?? '').slice(0, 4);
  if (isMovie(a.type) || !s) return s;
  return a.status === 'Currently Airing' ? `${s}–` : e && e !== s ? `${s}–${e}` : s;
};

export async function searchJikan(q: string): Promise<SearchResult[]> {
  const res = await get<{ data: Anime[] }>(`/anime?q=${encodeURIComponent(q)}&limit=10&sfw=true`);
  return res.data
    .filter((a) => !SKIP.has(a.type ?? ''))
    .map((a) => ({
      source: 'mal' as const,
      sourceId: String(a.mal_id),
      tab: isMovie(a.type) ? ('movies' as const) : ('shows' as const),
      kind: isMovie(a.type) ? ('Animated' as const) : ('Anime' as const),
      title: display(a),
      year: years(a),
      poster: a.images.jpg.image_url,
      via: 'MyAnimeList',
      region: 'Japan',
      language: 'Japanese',
    }));
}

function status(s: string): Status {
  if (s === 'Currently Airing') return 'Releasing';
  if (s === 'Finished Airing') return 'Completed';
  return 'TBA';
}

/** "1 hr 46 min" → 106 */
function minutes(duration: string | null): number | null {
  if (!duration) return null;
  const h = Number(/(\d+)\s*hr/.exec(duration)?.[1] ?? 0);
  const m = Number(/(\d+)\s*min/.exec(duration)?.[1] ?? 0);
  return h * 60 + m || null;
}

/** "Park, Romi" → "Romi Park" */
const flipName = (n: string) => (n.includes(', ') ? n.split(', ').reverse().join(' ') : n);

interface CharacterRow {
  role: string;
  voice_actors: { language: string; person: { name: string; images: { jpg: { image_url: string | null } } } }[];
}

/** Main Japanese voice cast (up to 4). Empty when Jikan doesn't answer. */
export async function jikanCast(id: string): Promise<Meta['cast']> {
  const cast: Meta['cast'] = [];
  try {
    const { data: chars } = await get<{ data: CharacterRow[] }>(`/anime/${encodeURIComponent(id)}/characters`);
    const ordered = [...chars.filter((c) => c.role === 'Main'), ...chars.filter((c) => c.role !== 'Main')];
    const seen = new Set<string>();
    for (const c of ordered) {
      const va = c.voice_actors.find((v) => v.language === 'Japanese');
      if (!va || seen.has(va.person.name)) continue;
      seen.add(va.person.name);
      const photo = va.person.images.jpg.image_url;
      cast.push({ name: flipName(va.person.name), photo: photo && !photo.includes('questionmark') ? photo : null });
      if (cast.length >= 4) break;
    }
  } catch {
    return [];
  }
  return cast;
}

export async function jikanDetails(id: string): Promise<Fetched> {
  const { data: a } = await get<{ data: Anime }>(`/anime/${encodeURIComponent(id)}/full`);
  const cast = await jikanCast(id);
  const movie = isMovie(a.type);
  const title = display(a);
  return {
    tab: movie ? 'movies' : 'shows',
    kind: movie ? 'Animated' : 'Anime',
    meta: {
      title,
      altTitles: uniq([a.title_japanese ?? '', a.title !== title ? a.title : '', ...(a.title_synonyms ?? [])], 5),
      poster: a.images.jpg.large_image_url ?? a.images.jpg.image_url,
      year: years(a),
      language: 'Japanese',
      region: 'Japan',
      status: status(a.status),
      officialRating: a.score ? round1(a.score / 2) : null,
      genres: uniq([...a.genres, ...(a.themes ?? [])].map((g) => g.name), 5),
      cast,
      seasons: [],
      totalEpisodes: movie ? null : a.episodes,
      runtimeMin: movie ? minutes(a.duration) : null,
      chapters: null,
      latestChapter: null,
      volumes: null,
      description: shortDescription(a.synopsis ?? ''),
      link: a.url,
      lgbt: isLgbtText(...[...a.genres, ...(a.themes ?? [])].map((g) => g.name)),
    },
  };
}

/** One step of a sequel chain via Jikan (same shape as malChainNode). */
export async function jikanChainNode(id: string): Promise<{ result: SearchResult; isSeason: boolean; sequels: string[] }> {
  const { data: a } = await get<{ data: Anime & { relations?: { relation: string; entry: { mal_id: number; type: string }[] }[] } }>(
    `/anime/${encodeURIComponent(id)}/full`,
  );
  return {
    result: {
      source: 'mal',
      sourceId: String(a.mal_id),
      tab: isMovie(a.type) ? 'movies' : 'shows',
      kind: isMovie(a.type) ? 'Animated' : 'Anime',
      title: display(a),
      year: years(a),
      poster: a.images.jpg.image_url,
      via: 'MyAnimeList',
      region: 'Japan',
      language: 'Japanese',
    },
    isSeason: a.type === 'TV' || a.type === 'ONA',
    sequels: (a.relations ?? [])
      .filter((r) => r.relation === 'Sequel')
      .flatMap((r) => r.entry.filter((e) => e.type === 'anime').map((e) => String(e.mal_id))),
  };
}
