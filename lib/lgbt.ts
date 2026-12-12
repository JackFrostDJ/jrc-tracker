/**
 * Spots LGBT+ titles from the words sites use for them: TMDB keywords, MyAnimeList genres
 * ("Boys Love", "Girls Love"), AniList tags ("LGBTQ+ Themes", "Yuri"…), or an IMDb plot.
 * Joel can override the result per title from the card.
 */
const LGBT = new RegExp(
  [
    'lgbt\\w*',
    'gay',
    'gays',
    'lesbian\\w*',
    'bisexual\\w*',
    'pansexual\\w*',
    'transgender\\w*',
    'trans (?:man|woman|men|women|girl|boy)',
    'non-?binary',
    'queer',
    'homosexual\\w*',
    'same[- ]sex',
    "boys'? ?love",
    "girls'? ?love",
    'shounen[- ]ai',
    'shoujo[- ]ai',
    'yaoi',
    'yuri',
    'drag (?:queen|king)s?',
    'coming out',
    'sapphic',
    'two[- ]spirit',
  ]
    .map((w) => `\\b${w}\\b`)
    .join('|'),
  'i',
);

export const isLgbtText = (...texts: (string | null | undefined)[]) => texts.some((t) => !!t && LGBT.test(t));

/** AniList tags carry a relevance rank (0–100); only count ones that are a real part of the story. */
export const isLgbtTagged = (tags: { name: string; rank?: number | null }[]) => tags.some((t) => (t.rank ?? 100) >= 50 && isLgbtText(t.name));
