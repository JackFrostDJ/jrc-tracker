-- Joel's Recommendation Corner — one table holds everything.
create table if not exists titles (
  id           serial primary key,
  source       text        not null,               -- tmdb-movie | tmdb-tv | mal | anilist
  source_id    text        not null,
  tab          text        not null,               -- movies | shows | webtoons
  kind         text        not null,               -- Animated | Live-Action | Anime | Drama | Series | Manga | Manhwa | Manhua
  meta         jsonb       not null,               -- normalised metadata (see lib/types.ts → Meta)
  fingerprint  text        not null,               -- status + counts; a change means the source released something new
  my_rating    numeric(2,1),                        -- 0.5–5, null = not rated
  progress     jsonb       not null default '{"st":"none"}',
  added_at     timestamptz not null default now(), -- drives the NEW banner (24 h)
  updated_at   timestamptz,                         -- drives the UPDATED banner (24 h)
  synced_at    timestamptz not null default now(),
  flags        jsonb       not null default '{}', -- Joel's overrides, e.g. {"lgbt": true}
  unique (source, source_id)
);

-- Added after the first release (the app also adds it by itself if missing).
alter table titles add column if not exists flags jsonb not null default '{}'::jsonb;

create index if not exists titles_tab_idx on titles (tab);
create index if not exists titles_synced_idx on titles (synced_at);
