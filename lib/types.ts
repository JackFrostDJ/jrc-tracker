export type Tab = 'movies' | 'shows' | 'webtoons';
export type Kind = 'Animated' | 'Live-Action' | 'Anime' | 'Drama' | 'Series' | 'Manga' | 'Manhwa' | 'Manhua';
export type Status = 'TBA' | 'Releasing' | 'Completed' | 'Hiatus' | 'Cancelled';
export type Source = 'tmdb-movie' | 'tmdb-tv' | 'mal' | 'anilist' | 'imdb';

export const TABS: Tab[] = ['movies', 'shows', 'webtoons'];
export const KINDS: Record<Tab, Kind[]> = {
  movies: ['Animated', 'Live-Action'],
  shows: ['Anime', 'Drama', 'Series'],
  webtoons: ['Manga', 'Manhwa', 'Manhua'],
};
export const STATUSES: Status[] = ['TBA', 'Releasing', 'Completed', 'Hiatus', 'Cancelled'];

export interface Person {
  name: string;
  photo: string | null;
}

export interface Season {
  number: number;
  episodes: number;
}

/** Normalised metadata, whatever site it came from. Ratings are always out of 5. */
export interface Meta {
  title: string;
  altTitles: string[];
  poster: string | null;
  year: string;
  language: string;
  region: string;
  status: Status;
  officialRating: number | null;
  genres: string[];
  cast: Person[];
  seasons: Season[];
  totalEpisodes: number | null;
  /** Newest episode that has aired (TMDB shows). Undefined on titles saved before this existed. */
  latestEpisode?: { season: number; episode: number } | null;
  runtimeMin: number | null;
  chapters: number | null;
  latestChapter: number | null;
  volumes: number | null;
  description: string;
  link: string;
  /** Auto-detected LGBT+ title (from the source site's keywords, genres or tags). */
  lgbt?: boolean;
}

export interface Progress {
  st: 'none' | 'prog' | 'done';
  season?: number;
  num?: number;
}

export interface Title {
  id: number;
  source: Source;
  sourceId: string;
  tab: Tab;
  kind: Kind;
  meta: Meta;
  myRating: number | null;
  progress: Progress;
  addedAt: string;
  updatedAt: string | null;
  /** LGBT+ tag as shown: Joel's override if set, else auto-detected. */
  lgbt: boolean;
  /** Joel's override: true/false, or null = use auto-detection. */
  lgbtOverride: boolean | null;
}

export interface SearchResult {
  source: Source;
  sourceId: string;
  tab: Tab;
  kind: Kind;
  title: string;
  year: string;
  poster: string | null;
  via: string;
  /** Display names, used to match hints like "(USA)" when importing a list. */
  region?: string;
  language?: string;
  alreadyAdded?: boolean;
}

export type ProgressState = Progress['st'];
export const RATINGS = ['0.5', '1', '1.5', '2', '2.5', '3', '3.5', '4', '4.5', '5'];

/** What the provider layer returns for one title. */
export interface Fetched {
  tab: Tab;
  kind: Kind;
  meta: Meta;
}
