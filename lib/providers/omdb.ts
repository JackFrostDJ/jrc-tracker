import { getJson, round1 } from '../http';

/** IMDb rating (out of 10) via OMDb, returned out of 5. Null when unavailable. */
export async function imdbRating(imdbId: string): Promise<number | null> {
  const key = process.env.OMDB_API_KEY;
  if (!key) return null;
  const data = await getJson<{ Response: string; imdbRating?: string }>(
    `https://www.omdbapi.com/?i=${encodeURIComponent(imdbId)}&apikey=${encodeURIComponent(key)}`,
  );
  const n = Number(data.imdbRating);
  return data.Response === 'True' && Number.isFinite(n) && n > 0 ? round1(n / 2) : null;
}
