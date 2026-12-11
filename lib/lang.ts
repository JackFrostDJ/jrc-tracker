const langNames = new Intl.DisplayNames(['en'], { type: 'language' });
const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });

const LANG_FIX: Record<string, string> = { cn: 'Cantonese', zh: 'Chinese', tl: 'Filipino', xx: 'No language' };
const REGION_FIX: Record<string, string> = { US: 'USA', GB: 'UK', KR: 'South Korea', TW: 'Taiwan', HK: 'Hong Kong' };

export function languageName(code: string | null | undefined): string {
  if (!code) return 'Unknown';
  if (LANG_FIX[code]) return LANG_FIX[code];
  try {
    return langNames.of(code) ?? code;
  } catch {
    return code;
  }
}

export function regionName(code: string | null | undefined): string {
  if (!code) return 'Unknown';
  const c = code.toUpperCase();
  if (REGION_FIX[c]) return REGION_FIX[c];
  try {
    return regionNames.of(c) ?? c;
  } catch {
    return c;
  }
}

/** Languages whose live-action titles are rated from MyDramaList and land under "Drama". */
export const ASIAN_LANGS = new Set(['ko', 'ja', 'zh', 'cn', 'th', 'tl', 'vi', 'id', 'ms']);
export const ASIAN_REGIONS = new Set(['KR', 'JP', 'CN', 'TW', 'HK', 'TH', 'PH', 'VN', 'ID', 'MY', 'SG']);

export function isAsian(lang?: string | null, region?: string | null) {
  return (!!lang && ASIAN_LANGS.has(lang)) || (!!region && ASIAN_REGIONS.has(region.toUpperCase()));
}

/** AniList countryOfOrigin → webtoon kind, language and region. */
export function webtoonOrigin(country: string | null | undefined) {
  switch ((country ?? '').toUpperCase()) {
    case 'KR':
      return { kind: 'Manhwa' as const, language: 'Korean', region: 'South Korea' };
    case 'CN':
      return { kind: 'Manhua' as const, language: 'Chinese', region: 'China' };
    case 'TW':
      return { kind: 'Manhua' as const, language: 'Chinese', region: 'Taiwan' };
    default:
      return { kind: 'Manga' as const, language: 'Japanese', region: 'Japan' };
  }
}
