import { neon, neonConfig } from '@neondatabase/serverless';

// Local testing only: point the driver at a SQL-over-HTTP stand-in instead of Neon.
if (process.env.NEON_FETCH_ENDPOINT) neonConfig.fetchEndpoint = process.env.NEON_FETCH_ENDPOINT;
import type { Fetched, Progress, Source, Title } from './types';

let client: ReturnType<typeof neon> | null = null;
function sql() {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL is not set');
    client = neon(url);
  }
  return client;
}

/** Adds columns introduced after the first release, once per server start. Safe to repeat. */
let ready: Promise<unknown> | null = null;
function ensureSchema() {
  ready ??= sql()`alter table titles add column if not exists flags jsonb not null default '{}'::jsonb`.catch((err) => {
    ready = null; // try again next time
    throw err;
  });
  return ready;
}

type Row = {
  id: number;
  source: Source;
  source_id: string;
  tab: Title['tab'];
  kind: Title['kind'];
  meta: Title['meta'];
  fingerprint: string;
  my_rating: string | null;
  progress: Progress;
  added_at: string | Date;
  updated_at: string | Date | null;
  synced_at: string | Date;
  flags: { lgbt?: boolean } | null;
};

const iso = (d: string | Date | null) => (d == null ? null : new Date(d).toISOString());

function toTitle(r: Row): Title {
  return {
    id: r.id,
    source: r.source,
    sourceId: r.source_id,
    tab: r.tab,
    kind: r.kind,
    meta: r.meta,
    myRating: r.my_rating == null ? null : Number(r.my_rating),
    progress: r.progress ?? { st: 'none' },
    addedAt: iso(r.added_at)!,
    updatedAt: iso(r.updated_at),
    lgbt: r.flags?.lgbt ?? r.meta.lgbt ?? false,
    lgbtOverride: typeof r.flags?.lgbt === 'boolean' ? r.flags.lgbt : null,
  };
}

/** A change in this string between syncs means the source released something new. */
export function fingerprint(f: Fetched): string {
  const m = f.meta;
  return JSON.stringify([m.status, m.totalEpisodes, m.seasons.map((s) => s.episodes), m.chapters, m.latestChapter, m.latestEpisode ?? null]);
}

export async function listTitles(): Promise<Title[]> {
  await ensureSchema();
  const rows = (await sql()`select * from titles order by added_at desc`) as Row[];
  return rows.map(toTitle);
}

export async function existingKeys(): Promise<Set<string>> {
  const rows = (await sql()`select source, source_id from titles`) as Pick<Row, 'source' | 'source_id'>[];
  return new Set(rows.map((r) => `${r.source}:${r.source_id}`));
}

export async function insertTitle(source: Source, sourceId: string, f: Fetched, myRating: number | null, progress: Progress) {
  await sql()`
    insert into titles (source, source_id, tab, kind, meta, fingerprint, my_rating, progress)
    values (${source}, ${sourceId}, ${f.tab}, ${f.kind}, ${JSON.stringify(f.meta)}::jsonb, ${fingerprint(f)},
            ${myRating}, ${JSON.stringify(progress)}::jsonb)
    on conflict (source, source_id) do nothing`;
}

export async function updateOwnerFields(id: number, fields: { myRating?: number | null; progress?: Progress; lgbt?: boolean | null }) {
  if (fields.lgbt !== undefined) {
    await ensureSchema();
    if (fields.lgbt === null) await sql()`update titles set flags = flags - 'lgbt' where id = ${id}`;
    else await sql()`update titles set flags = flags || ${JSON.stringify({ lgbt: fields.lgbt })}::jsonb where id = ${id}`;
  }
  if (fields.myRating !== undefined) {
    await sql()`update titles set my_rating = ${fields.myRating} where id = ${id}`;
  }
  if (fields.progress !== undefined) {
    await sql()`update titles set progress = ${JSON.stringify(fields.progress)}::jsonb where id = ${id}`;
  }
}

export async function deleteTitles(ids: number[]) {
  if (!ids.length) return;
  await sql()`delete from titles where id = any(${ids}::int[])`;
}

export async function stalest(before: Date, limit: number): Promise<Row[]> {
  return (await sql()`
    select * from titles where synced_at < ${before.toISOString()}
    order by synced_at asc limit ${limit}`) as Row[];
}

export async function countStale(before: Date): Promise<number> {
  const rows = (await sql()`select count(*)::int as n from titles where synced_at < ${before.toISOString()}`) as { n: number }[];
  return rows[0]?.n ?? 0;
}

/**
 * Saves fresh metadata. `updated` sets the UPDATED banner; `progress`, when given,
 * replaces Joel's progress (Finished → Watching/Reading at the first new episode).
 */
export async function saveSynced(row: Row, f: Fetched, updated: boolean, progress: Progress | null) {
  await sql()`
    update titles set meta = ${JSON.stringify(f.meta)}::jsonb, tab = ${f.tab}, kind = ${f.kind},
      fingerprint = ${fingerprint(f)}, synced_at = now(),
      updated_at = case when ${updated} then now() else updated_at end,
      progress = case when ${progress != null} then ${JSON.stringify(progress ?? {})}::jsonb else progress end
    where id = ${row.id}`;
}

export async function touchSynced(id: number) {
  await sql()`update titles set synced_at = now() where id = ${id}`;
}

export async function lastSyncedAt(): Promise<string | null> {
  const rows = (await sql()`select max(synced_at) as t from titles`) as { t: string | Date | null }[];
  return iso(rows[0]?.t ?? null);
}

export type { Row as TitleRow };
