import { getJson, round1, shortDescription, stripHtml, uniq } from '../http';
import { webtoonOrigin } from '../lang';
import { isLgbtTagged, isLgbtText } from '../lgbt';
import type { Fetched, SearchResult, Status } from '../types';

/** AniList GraphQL: free, no key. Used for manga, manhwa and manhua. */
const URL = 'https://graphql.anilist.co';

async function gql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const res = await getJson<{ data: T; errors?: { message: string }[] }>(URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  if (res.errors?.length) throw new Error(`AniList: ${res.errors[0].message}`);
  return res.data;
}

interface MediaTitle {
  romaji: string | null;
  english: string | null;
  native: string | null;
}
const display = (t: MediaTitle) => t.english || t.romaji || t.native || 'Untitled';

export async function searchAniList(q: string): Promise<SearchResult[]> {
  const data = await gql<{
    Page: { media: { id: number; title: MediaTitle; format: string | null; countryOfOrigin: string | null; startDate: { year: number | null }; coverImage: { medium: string | null } }[] };
  }>(
    `query ($q: String) { Page(perPage: 10) { media(search: $q, type: MANGA, sort: SEARCH_MATCH, isAdult: false) {
       id title { romaji english native } format countryOfOrigin startDate { year } coverImage { medium } } } }`,
    { q },
  );
  return data.Page.media
    .filter((m) => m.format !== 'NOVEL')
    .map((m) => ({
      source: 'anilist' as const,
      sourceId: String(m.id),
      tab: 'webtoons' as const,
      kind: webtoonOrigin(m.countryOfOrigin).kind,
      title: display(m.title),
      year: m.startDate.year ? String(m.startDate.year) : '',
      poster: m.coverImage.medium,
      via: 'AniList',
      region: webtoonOrigin(m.countryOfOrigin).region,
      language: webtoonOrigin(m.countryOfOrigin).language,
    }));
}

const STATUS: Record<string, Status> = {
  FINISHED: 'Completed',
  RELEASING: 'Releasing',
  NOT_YET_RELEASED: 'TBA',
  CANCELLED: 'Cancelled',
  HIATUS: 'Hiatus',
};

export async function aniListDetails(id: string): Promise<Fetched> {
  const { Media: m } = await gql<{
    Media: {
      id: number;
      title: MediaTitle;
      synonyms: string[];
      status: string;
      chapters: number | null;
      volumes: number | null;
      countryOfOrigin: string | null;
      startDate: { year: number | null };
      endDate: { year: number | null };
      coverImage: { extraLarge: string | null; large: string | null };
      genres: string[];
      averageScore: number | null;
      meanScore: number | null;
      description: string | null;
      siteUrl: string;
      tags: { name: string; rank: number | null }[] | null;
    };
  }>(
    `query ($id: Int) { Media(id: $id, type: MANGA) {
       id title { romaji english native } synonyms status chapters volumes countryOfOrigin
       startDate { year } endDate { year } coverImage { extraLarge large } genres averageScore meanScore
       description(asHtml: false) siteUrl tags { name rank } } }`,
    { id: Number(id) },
  );
  const origin = webtoonOrigin(m.countryOfOrigin);
  const title = display(m.title);
  const status = STATUS[m.status] ?? 'TBA';
  const s = m.startDate.year ? String(m.startDate.year) : '';
  const e = m.endDate.year ? String(m.endDate.year) : '';
  const score = m.averageScore ?? m.meanScore;
  // Native-script and romanised names first, then other synonyms.
  const nonLatin = m.synonyms.filter((x) => !/^[\x00-\x7F]*$/.test(x));
  const latin = m.synonyms.filter((x) => /^[\x00-\x7F]*$/.test(x));
  return {
    tab: 'webtoons',
    kind: origin.kind,
    meta: {
      title,
      altTitles: uniq([m.title.native ?? '', m.title.romaji !== title ? m.title.romaji ?? '' : '', ...nonLatin, ...latin].filter((x) => x !== title), 5),
      poster: m.coverImage.extraLarge ?? m.coverImage.large,
      year: !s ? '' : status === 'Completed' || status === 'Cancelled' ? (e && e !== s ? `${s}–${e}` : s) : `${s}–`,
      language: origin.language,
      region: origin.region,
      status,
      officialRating: score ? round1(score / 20) : null,
      genres: m.genres.slice(0, 5),
      cast: [],
      seasons: [],
      totalEpisodes: null,
      runtimeMin: null,
      chapters: m.chapters,
      latestChapter: null,
      volumes: m.volumes,
      description: shortDescription(stripHtml(m.description)),
      link: m.siteUrl,
      lgbt: isLgbtTagged(m.tags ?? []) || isLgbtText(...m.genres),
    },
  };
}
