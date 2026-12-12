import type { SearchResult } from './types';

/** Picks the most likely search result for one imported line, and ranks the rest as alternatives. */

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, 'and')
    .replace(/^(the|a|an)\s+/, '')
    .replace(/[^\p{L}\p{N}]+/gu, '');

/** Hint words → the region / language / kind names they stand for. */
const HINTS: Record<string, { regions?: string[]; langs?: string[]; kinds?: string[]; tabs?: string[] }> = {
  usa: { regions: ['USA'], langs: ['English'] },
  us: { regions: ['USA'], langs: ['English'] },
  america: { regions: ['USA'], langs: ['English'] },
  american: { regions: ['USA'], langs: ['English'] },
  unitedstates: { regions: ['USA'], langs: ['English'] },
  uk: { regions: ['UK'], langs: ['English'] },
  gb: { regions: ['UK'], langs: ['English'] },
  british: { regions: ['UK'], langs: ['English'] },
  england: { regions: ['UK'], langs: ['English'] },
  canada: { regions: ['Canada'], langs: ['English', 'French'] },
  australia: { regions: ['Australia'], langs: ['English'] },
  korea: { regions: ['South Korea'], langs: ['Korean'] },
  korean: { regions: ['South Korea'], langs: ['Korean'] },
  kr: { regions: ['South Korea'], langs: ['Korean'] },
  kdrama: { regions: ['South Korea'], langs: ['Korean'], kinds: ['Drama'] },
  japan: { regions: ['Japan'], langs: ['Japanese'] },
  japanese: { regions: ['Japan'], langs: ['Japanese'] },
  jp: { regions: ['Japan'], langs: ['Japanese'] },
  jdrama: { regions: ['Japan'], langs: ['Japanese'], kinds: ['Drama'] },
  china: { regions: ['China', 'Taiwan', 'Hong Kong'], langs: ['Chinese', 'Mandarin', 'Cantonese'] },
  chinese: { regions: ['China', 'Taiwan', 'Hong Kong'], langs: ['Chinese', 'Mandarin', 'Cantonese'] },
  cn: { regions: ['China'], langs: ['Chinese', 'Mandarin'] },
  cdrama: { regions: ['China', 'Taiwan'], langs: ['Chinese', 'Mandarin'], kinds: ['Drama'] },
  taiwan: { regions: ['Taiwan'], langs: ['Chinese', 'Mandarin'] },
  tw: { regions: ['Taiwan'], langs: ['Chinese', 'Mandarin'] },
  thailand: { regions: ['Thailand'], langs: ['Thai'] },
  thai: { regions: ['Thailand'], langs: ['Thai'] },
  th: { regions: ['Thailand'], langs: ['Thai'] },
  philippines: { regions: ['Philippines'], langs: ['Filipino', 'Tagalog'] },
  india: { regions: ['India'], langs: ['Hindi', 'Tamil', 'Telugu', 'Malayalam', 'Bengali', 'Marathi', 'Kannada'] },
  indian: { regions: ['India'], langs: ['Hindi', 'Tamil', 'Telugu', 'Malayalam', 'Bengali', 'Marathi', 'Kannada'] },
  bollywood: { regions: ['India'], langs: ['Hindi'] },
  hindi: { regions: ['India'], langs: ['Hindi'] },
  tamil: { regions: ['India'], langs: ['Tamil'] },
  telugu: { regions: ['India'], langs: ['Telugu'] },
  malayalam: { regions: ['India'], langs: ['Malayalam'] },
  spanish: { langs: ['Spanish'] },
  spain: { regions: ['Spain'], langs: ['Spanish'] },
  mexico: { regions: ['Mexico'], langs: ['Spanish'] },
  french: { langs: ['French'] },
  france: { regions: ['France'], langs: ['French'] },
  german: { langs: ['German'] },
  germany: { regions: ['Germany'], langs: ['German'] },
  turkish: { regions: ['Turkey', 'Türkiye'], langs: ['Turkish'] },
  turkey: { regions: ['Turkey', 'Türkiye'], langs: ['Turkish'] },
  brazil: { regions: ['Brazil'], langs: ['Portuguese'] },
  portuguese: { langs: ['Portuguese'] },
  italian: { langs: ['Italian'] },
  italy: { regions: ['Italy'], langs: ['Italian'] },
  anime: { kinds: ['Anime', 'Animated'] },
  manga: { kinds: ['Manga'] },
  manhwa: { kinds: ['Manhwa'] },
  manhua: { kinds: ['Manhua'] },
  webtoon: { tabs: ['webtoons'] },
  movie: { tabs: ['movies'] },
  film: { tabs: ['movies'] },
  show: { tabs: ['shows'] },
  series: { tabs: ['shows'] },
  tv: { tabs: ['shows'] },
  tvseries: { tabs: ['shows'] },
  drama: { kinds: ['Drama'] },
};

/**
 * Which sites are worth asking for a line, judging by its hint. null = no useful hint (search smartly).
 * Saves slow, rate-limited calls (MyAnimeList via Jikan especially) when importing long lists.
 */
export function hintTargets(hint?: string): { tmdb: boolean; jikan: boolean; anilist: boolean } | null {
  if (!hint) return null;
  const h = HINTS[norm(hint)];
  if (!h) return null;
  const webtoon = h.tabs?.includes('webtoons') || h.kinds?.some((k) => k === 'Manga' || k === 'Manhwa' || k === 'Manhua');
  if (webtoon) return { tmdb: false, jikan: false, anilist: true };
  if (h.kinds?.includes('Anime')) return { tmdb: false, jikan: true, anilist: false };
  if (h.tabs || h.kinds) return { tmdb: true, jikan: false, anilist: false }; // movie / show / drama
  if (h.regions?.includes('Japan')) return { tmdb: true, jikan: true, anilist: false };
  return { tmdb: true, jikan: false, anilist: false }; // a country other than Japan → live-action TV/film
}

export interface Wanted {
  title: string;
  year?: string;
  hint?: string;
}

export function scoreCandidate(c: SearchResult, want: Wanted, rankInSource: number) {
  const t = norm(c.title);
  const w = norm(want.title);
  let titleScore = 0;
  if (t && w) {
    if (t === w) titleScore = 6;
    else if (t.startsWith(w) || w.startsWith(t)) titleScore = 3;
    else if (t.includes(w) || w.includes(t)) titleScore = 2;
  }
  let score = titleScore;

  if (want.year) {
    const cy = Number(c.year.slice(0, 4));
    const wy = Number(want.year);
    if (cy === wy) score += 4;
    else if (cy && Math.abs(cy - wy) === 1) score += 2;
    else if (cy) score -= 2;
  }

  if (want.hint) {
    const h = HINTS[norm(want.hint)];
    if (h) {
      if (h.regions && c.region) score += h.regions.includes(c.region) ? 4 : -2;
      else if (h.langs && c.language) score += h.langs.includes(c.language) ? 2 : -1;
      if (h.kinds) score += h.kinds.includes(c.kind) ? 3 : -1;
      if (h.tabs) score += h.tabs.includes(c.tab) ? 3 : -1;
    } else {
      // Unknown hint: count it if it names the region or language outright.
      const hn = norm(want.hint);
      if ((c.region && norm(c.region) === hn) || (c.language && norm(c.language) === hn)) score += 4;
    }
  }

  score += Math.max(0, 2 - rankInSource * 0.5); // each site already sorts by relevance
  // No hint and the same name exists as an anime/show and as its manga: the screen version wins the tie.
  if (!want.hint && c.tab !== 'webtoons') score += 0.75;
  return { score, titleScore };
}

/** Returns candidates best-first and the index of a confident match, or null when nothing fits well. */
export function rankCandidates(results: SearchResult[], want: Wanted): { candidates: SearchResult[]; best: number | null } {
  const rankBySource = new Map<string, number>();
  const scored = results.map((c) => {
    const k = c.source + c.tab;
    const rank = rankBySource.get(k) ?? 0;
    rankBySource.set(k, rank + 1);
    return { c, ...scoreCandidate(c, want, rank) };
  });
  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, 6);
  const best = top.length && top[0].titleScore >= 3 ? 0 : null;
  return { candidates: top.map((s) => s.c), best };
}
