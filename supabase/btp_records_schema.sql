-- BTP Records — isolated schema for music.blakethomaspierce.com
-- Project: bncqcdlzmawlmfworalq
--
-- Apply once in the Supabase SQL editor (Dashboard → SQL). Safe to re-run.
-- Creates schema btp_records only. It does not alter, read, or drop any
-- existing public table (btp_fan_notes, btp_home_visits, or any Multiverse object).
--
-- PostgREST on this project exposes the public schema. Thin public functions
-- named btp_records_* are new entry points that call into btp_records.
-- They are not modifications of existing public tables.
--
-- After this script succeeds, allow the owner to open /admin/ :
--   insert into btp_records.admin_allowlist (email)
--   values ('owner@example.com')
--   on conflict (email) do nothing;
-- Signups are enabled on this project, so a successful login is not enough.
-- The email must match the Supabase Auth account exactly.

create schema if not exists btp_records;

comment on schema btp_records is
  'BTP Records music site analytics and catalog. Isolated from BTP Multiverse public tables.';

revoke all on schema btp_records from public;
-- USAGE lets PostgREST resolve functions. Tables stay locked by RLS and revoked grants.
grant usage on schema btp_records to postgres, service_role, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists btp_records.visits (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  visited_at timestamptz not null default pg_catalog.clock_timestamp(),
  visitor_key text not null,
  session_key text not null,
  path text not null,
  counted boolean not null default true,
  is_new_visitor boolean not null default false,
  referrer_host text,
  country text
);

create index if not exists visits_visitor_time_idx
  on btp_records.visits (visitor_key, visited_at desc);

create index if not exists visits_counted_time_idx
  on btp_records.visits (visited_at desc)
  where counted;

create table if not exists btp_records.daily_stats (
  day date primary key,
  visits integer not null default 0,
  unique_visitors integer not null default 0,
  song_views integer not null default 0,
  apple_clicks integer not null default 0,
  updated_at timestamptz not null default pg_catalog.clock_timestamp()
);

create table if not exists btp_records.events (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  occurred_at timestamptz not null default pg_catalog.clock_timestamp(),
  event_type text not null check (event_type in ('apple_click', 'song_view')),
  song_slug text,
  path text,
  visitor_key text,
  referrer_host text,
  country text
);

create index if not exists events_type_time_idx
  on btp_records.events (event_type, occurred_at desc);

create index if not exists events_song_idx
  on btp_records.events (song_slug, event_type);

create table if not exists btp_records.songs (
  slug text primary key,
  title text not null,
  apple_url text not null,
  artwork_url text not null,
  artwork_large_url text,
  release_date date,
  duration_label text,
  duration_seconds numeric,
  genre text not null default 'Country',
  explicit_flag text,
  collection_name text,
  track_id bigint,
  collection_id bigint,
  sort_order integer not null,
  is_active boolean not null default true,
  blurb text,
  page_path text,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at timestamptz not null default pg_catalog.clock_timestamp()
);

create index if not exists songs_order_idx
  on btp_records.songs (is_active, sort_order);

create table if not exists btp_records.admin_allowlist (
  email text primary key,
  note text,
  created_at timestamptz not null default pg_catalog.clock_timestamp()
);

alter table btp_records.visits enable row level security;
alter table btp_records.daily_stats enable row level security;
alter table btp_records.events enable row level security;
alter table btp_records.songs enable row level security;
alter table btp_records.admin_allowlist enable row level security;

revoke all on table btp_records.visits from public, anon, authenticated;
revoke all on table btp_records.daily_stats from public, anon, authenticated;
revoke all on table btp_records.events from public, anon, authenticated;
revoke all on table btp_records.songs from public, anon, authenticated;
revoke all on table btp_records.admin_allowlist from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------------

create or replace function btp_records.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $fn$
  select exists (
    select 1
    from btp_records.admin_allowlist a
    where lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
      and coalesce(auth.jwt() ->> 'email', '') <> ''
  );
$fn$;

create or replace function btp_records.request_headers()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  raw text;
begin
  raw := pg_catalog.current_setting('request.headers', true);
  if raw is null or btrim(raw) = '' then
    return '{}'::jsonb;
  end if;
  return raw::jsonb;
exception
  when others then
    return '{}'::jsonb;
end
$fn$;

create or replace function btp_records.country_from_headers()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  headers jsonb := btp_records.request_headers();
  code text;
begin
  code := upper(left(coalesce(
    headers ->> 'cf-ipcountry',
    headers ->> 'x-country',
    headers ->> 'x-vercel-ip-country',
    ''
  ), 2));
  if code ~ '^[A-Z]{2}$' and code <> 'XX' then
    return code;
  end if;
  return null;
end
$fn$;

create or replace function btp_records.referrer_host(raw text)
returns text
language plpgsql
immutable
set search_path = ''
as $fn$
declare
  host text;
begin
  if raw is null or btrim(raw) = '' then
    return 'direct';
  end if;
  host := lower(substring(btrim(raw) from 'https?://([^/?#]+)'));
  if host is null or host = '' then
    return 'direct';
  end if;
  host := regexp_replace(host, '^www\.', '');
  host := left(host, 120);
  if host in (
    'music.blakethomaspierce.com',
    'blaker74.github.io',
    'localhost',
    '127.0.0.1'
  ) then
    return 'direct';
  end if;
  return host;
end
$fn$;

create or replace function btp_records.is_bot()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  ua text;
begin
  ua := lower(coalesce(btp_records.request_headers() ->> 'user-agent', ''));
  if ua = '' then
    return true;
  end if;
  return ua ~ '(bot|spider|crawl|slurp|preview|facebookexternalhit|embedly|quora link preview|whatsapp|telegrambot|slackbot|discordbot|linkedinbot|twitterbot|applebot|bingbot|googlebot|yandex|semrush|ahrefs|petalbot|headless|phantom|lighthouse|wget|curl/|python-requests|go-http-client)';
end
$fn$;

create or replace function btp_records.clean_path(raw text)
returns text
language plpgsql
immutable
set search_path = ''
as $fn$
declare
  p text := left(coalesce(raw, '/'), 180);
begin
  if p !~ '^/[A-Za-z0-9/_-]{0,160}$' then
    return '/';
  end if;
  return p;
end
$fn$;

create or replace function btp_records.valid_key(raw text)
returns boolean
language sql
immutable
set search_path = ''
as $fn$
  select raw ~ '^[A-Za-z0-9]{20,64}$';
$fn$;

create or replace function btp_records.chicago_day(ts timestamptz)
returns date
language sql
immutable
set search_path = ''
as $fn$
  select (ts at time zone 'America/Chicago')::date;
$fn$;

create or replace function btp_records.bump_daily(
  p_day date,
  p_visits integer,
  p_unique integer,
  p_song_views integer,
  p_apple integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  insert into btp_records.daily_stats as d (
    day, visits, unique_visitors, song_views, apple_clicks, updated_at
  ) values (
    p_day, p_visits, p_unique, p_song_views, p_apple, pg_catalog.clock_timestamp()
  )
  on conflict (day) do update set
    visits = d.visits + excluded.visits,
    unique_visitors = d.unique_visitors + excluded.unique_visitors,
    song_views = d.song_views + excluded.song_views,
    apple_clicks = d.apple_clicks + excluded.apple_clicks,
    updated_at = pg_catalog.clock_timestamp();
end
$fn$;

create or replace function btp_records.totals()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  v_visits bigint;
  v_unique bigint;
begin
  select count(*) into v_visits
  from btp_records.visits
  where counted;

  select count(distinct visitor_key) into v_unique
  from btp_records.visits
  where counted;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'total_visits', v_visits,
    'unique_visitors', v_unique
  );
end
$fn$;

-- ---------------------------------------------------------------------------
-- Public-facing recorders and catalog
-- ---------------------------------------------------------------------------

create or replace function btp_records.record_visit(
  visitor_key text,
  session_key text,
  path text,
  referrer text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_day date := btp_records.chicago_day(v_now);
  v_path text;
  v_host text;
  v_country text;
  v_new boolean := false;
  v_recent integer;
  v_day_count integer;
begin
  if not btp_records.valid_key(visitor_key) or not btp_records.valid_key(session_key) then
    return btp_records.totals() || pg_catalog.jsonb_build_object('counted', false, 'reason', 'invalid');
  end if;

  if btp_records.is_bot() then
    return btp_records.totals() || pg_catalog.jsonb_build_object('counted', false, 'reason', 'bot');
  end if;

  v_path := btp_records.clean_path(path);
  v_host := btp_records.referrer_host(referrer);
  v_country := btp_records.country_from_headers();

  perform pg_catalog.pg_advisory_xact_lock(2088639401, pg_catalog.hashtext(visitor_key));

  select count(*) into v_recent
  from btp_records.visits v
  where v.visitor_key = record_visit.visitor_key
    and v.counted
    and v.visited_at > v_now - interval '30 minutes';

  select count(*) into v_day_count
  from btp_records.visits v
  where v.visitor_key = record_visit.visitor_key
    and v.counted
    and btp_records.chicago_day(v.visited_at) = v_day;

  if v_recent > 0 or v_day_count >= 24 then
    return btp_records.totals() || pg_catalog.jsonb_build_object('counted', false, 'reason', 'deduped');
  end if;

  select not exists (
    select 1
    from btp_records.visits v
    where v.visitor_key = record_visit.visitor_key
      and v.counted
  ) into v_new;

  insert into btp_records.visits (
    visited_at, visitor_key, session_key, path, counted, is_new_visitor, referrer_host, country
  ) values (
    v_now, visitor_key, session_key, v_path, true, v_new, v_host, v_country
  );

  perform btp_records.bump_daily(v_day, 1, case when v_new then 1 else 0 end, 0, 0);

  return btp_records.totals() || pg_catalog.jsonb_build_object('counted', true, 'new_visitor', v_new);
end
$fn$;

create or replace function btp_records.record_event(
  event_type text,
  song_slug text,
  path text default null,
  referrer text default null,
  visitor_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_day date := btp_records.chicago_day(v_now);
  v_type text;
  v_slug text;
  v_recent integer;
  v_hour integer;
  v_window interval;
begin
  if event_type not in ('apple_click', 'song_view') then
    return pg_catalog.jsonb_build_object('ok', false, 'counted', false);
  end if;
  v_type := event_type;

  if song_slug is not null and song_slug !~ '^[a-z0-9-]{1,80}$' then
    return pg_catalog.jsonb_build_object('ok', false, 'counted', false);
  end if;
  v_slug := song_slug;

  if btp_records.is_bot() then
    return pg_catalog.jsonb_build_object('ok', true, 'counted', false, 'reason', 'bot');
  end if;

  if visitor_key is not null and not btp_records.valid_key(visitor_key) then
    visitor_key := null;
  end if;

  if visitor_key is not null then
    perform pg_catalog.pg_advisory_xact_lock(2088639402, pg_catalog.hashtext(visitor_key || v_type));

    select count(*) into v_hour
    from btp_records.events e
    where e.visitor_key = record_event.visitor_key
      and e.occurred_at > v_now - interval '1 hour';

    if v_hour >= 40 then
      return pg_catalog.jsonb_build_object('ok', true, 'counted', false, 'reason', 'rate');
    end if;

    v_window := case when v_type = 'apple_click' then interval '20 seconds' else interval '30 minutes' end;

    select count(*) into v_recent
    from btp_records.events e
    where e.visitor_key = record_event.visitor_key
      and e.event_type = v_type
      and e.song_slug is not distinct from v_slug
      and e.occurred_at > v_now - v_window;

    if v_recent > 0 then
      return pg_catalog.jsonb_build_object('ok', true, 'counted', false, 'reason', 'deduped');
    end if;
  end if;

  insert into btp_records.events (
    occurred_at, event_type, song_slug, path, visitor_key, referrer_host, country
  ) values (
    v_now,
    v_type,
    v_slug,
    btp_records.clean_path(path),
    visitor_key,
    btp_records.referrer_host(referrer),
    btp_records.country_from_headers()
  );

  perform btp_records.bump_daily(
    v_day,
    0,
    0,
    case when v_type = 'song_view' then 1 else 0 end,
    case when v_type = 'apple_click' then 1 else 0 end
  );

  return pg_catalog.jsonb_build_object('ok', true, 'counted', true);
end
$fn$;

create or replace function btp_records.list_songs()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $fn$
  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'slug', s.slug,
        'title', s.title,
        'apple_url', s.apple_url,
        'artwork_url', s.artwork_url,
        'artwork_large_url', s.artwork_large_url,
        'release_date', s.release_date,
        'duration_label', s.duration_label,
        'genre', s.genre,
        'explicit_flag', s.explicit_flag,
        'collection_name', s.collection_name,
        'sort_order', s.sort_order,
        'blurb', s.blurb,
        'page_path', s.page_path
      )
      order by s.sort_order, s.title
    ),
    '[]'::jsonb
  )
  from btp_records.songs s
  where s.is_active;
$fn$;

create or replace function btp_records.health()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $fn$
  select pg_catalog.jsonb_build_object(
    'ok', true,
    'schema', 'btp_records',
    'songs', (select count(*) from btp_records.songs)
  );
$fn$;

-- ---------------------------------------------------------------------------
-- Admin
-- ---------------------------------------------------------------------------

create or replace function btp_records.admin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  today date := btp_records.chicago_day(pg_catalog.clock_timestamp());
  result jsonb;
begin
  if not btp_records.is_admin() then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;

  with range_unique as (
    select
      count(distinct visitor_key) filter (
        where btp_records.chicago_day(visited_at) = today
      ) as day_unique,
      count(distinct visitor_key) filter (
        where btp_records.chicago_day(visited_at) >= today - 6
      ) as week_unique,
      count(distinct visitor_key) filter (
        where btp_records.chicago_day(visited_at) >= today - 29
      ) as month_unique
    from btp_records.visits
    where counted
      and btp_records.chicago_day(visited_at) >= today - 29
  ),
  rolled as (
    select
      coalesce(sum(visits) filter (where day = today), 0) as day_visits,
      coalesce(sum(song_views) filter (where day = today), 0) as day_songs,
      coalesce(sum(apple_clicks) filter (where day = today), 0) as day_apple,
      coalesce(sum(visits) filter (where day >= today - 6), 0) as week_visits,
      coalesce(sum(song_views) filter (where day >= today - 6), 0) as week_songs,
      coalesce(sum(apple_clicks) filter (where day >= today - 6), 0) as week_apple,
      coalesce(sum(visits) filter (where day >= today - 29), 0) as month_visits,
      coalesce(sum(song_views) filter (where day >= today - 29), 0) as month_songs,
      coalesce(sum(apple_clicks) filter (where day >= today - 29), 0) as month_apple
    from btp_records.daily_stats
    where day >= today - 29
  )
  select pg_catalog.jsonb_build_object(
    'ok', true,
    'label', 'Genuine counted visits. Apple Music figures are outbound clicks, not confirmed streams.',
    'total_visits', (select count(*) from btp_records.visits where counted),
    'unique_visitors', (select count(distinct visitor_key) from btp_records.visits where counted),
    'apple_outbound_clicks', (select count(*) from btp_records.events where event_type = 'apple_click'),
    'song_page_views', (select count(*) from btp_records.events where event_type = 'song_view'),
    'ranges', pg_catalog.jsonb_build_object(
      'day', pg_catalog.jsonb_build_object(
        'visits', rolled.day_visits,
        'unique_visitors', range_unique.day_unique,
        'song_views', rolled.day_songs,
        'apple_clicks', rolled.day_apple
      ),
      'week', pg_catalog.jsonb_build_object(
        'visits', rolled.week_visits,
        'unique_visitors', range_unique.week_unique,
        'song_views', rolled.week_songs,
        'apple_clicks', rolled.week_apple
      ),
      'month', pg_catalog.jsonb_build_object(
        'visits', rolled.month_visits,
        'unique_visitors', range_unique.month_unique,
        'song_views', rolled.month_songs,
        'apple_clicks', rolled.month_apple
      )
    ),
    'daily', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'day', d.day,
          'visits', d.visits,
          'unique_visitors', d.unique_visitors,
          'song_views', d.song_views,
          'apple_clicks', d.apple_clicks
        )
        order by d.day
      )
      from btp_records.daily_stats d
      where d.day >= today - 29
    ), '[]'::jsonb),
    'top_songs', coalesce((
      select pg_catalog.jsonb_agg(row_to_json(t)::jsonb)
      from (
        select
          e.song_slug as slug,
          coalesce(s.title, e.song_slug) as title,
          count(*) filter (where e.event_type = 'song_view') as views,
          count(*) filter (where e.event_type = 'apple_click') as apple_clicks
        from btp_records.events e
        left join btp_records.songs s on s.slug = e.song_slug
        where e.song_slug is not null
        group by e.song_slug, s.title
        order by count(*) filter (where e.event_type = 'song_view') desc, e.song_slug
        limit 8
      ) t
    ), '[]'::jsonb),
    'referrers', coalesce((
      select pg_catalog.jsonb_agg(row_to_json(t)::jsonb)
      from (
        select referrer_host as referrer, count(*) as count
        from btp_records.visits
        where counted
        group by referrer_host
        order by count(*) desc
        limit 8
      ) t
    ), '[]'::jsonb),
    'regions', coalesce((
      select pg_catalog.jsonb_agg(row_to_json(t)::jsonb)
      from (
        select coalesce(country, 'unreported') as region, count(*) as count
        from btp_records.visits
        where counted
        group by country
        order by count(*) desc
        limit 8
      ) t
    ), '[]'::jsonb)
  ) into result
  from rolled, range_unique;

  return result;
end
$fn$;

create or replace function btp_records.admin_songs()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
begin
  if not btp_records.is_admin() then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'songs', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'slug', s.slug,
          'title', s.title,
          'apple_url', s.apple_url,
          'artwork_url', s.artwork_url,
          'artwork_large_url', s.artwork_large_url,
          'release_date', s.release_date,
          'duration_label', s.duration_label,
          'genre', s.genre,
          'explicit_flag', s.explicit_flag,
          'collection_name', s.collection_name,
          'sort_order', s.sort_order,
          'is_active', s.is_active,
          'blurb', s.blurb,
          'page_path', s.page_path
        )
        order by s.sort_order, s.title
      )
      from btp_records.songs s
    ), '[]'::jsonb)
  );
end
$fn$;

create or replace function btp_records.admin_save_song(song jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_slug text := song ->> 'slug';
  v_title text := btrim(coalesce(song ->> 'title', ''));
  v_apple text := btrim(coalesce(song ->> 'apple_url', ''));
  v_art text := btrim(coalesce(song ->> 'artwork_url', ''));
  v_order integer;
begin
  if not btp_records.is_admin() then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;

  if v_slug !~ '^[a-z0-9-]{1,80}$' then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'slug');
  end if;
  if char_length(v_title) < 1 or char_length(v_title) > 140 then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'title');
  end if;
  if v_apple !~ '^https://music\.apple\.com/' then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'apple_url');
  end if;
  if v_art !~ '^https://' or char_length(v_art) > 500 then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'artwork_url');
  end if;

  select coalesce(max(sort_order), 0) + 10 into v_order from btp_records.songs;

  insert into btp_records.songs (
    slug, title, apple_url, artwork_url, artwork_large_url, release_date,
    duration_label, genre, explicit_flag, collection_name, sort_order,
    is_active, blurb, page_path, updated_at
  ) values (
    v_slug,
    v_title,
    v_apple,
    v_art,
    nullif(left(song ->> 'artwork_large_url', 500), ''),
    nullif(song ->> 'release_date', '')::date,
    nullif(left(song ->> 'duration_label', 20), ''),
    coalesce(nullif(left(song ->> 'genre', 40), ''), 'Country'),
    nullif(left(song ->> 'explicit_flag', 40), ''),
    nullif(left(song ->> 'collection_name', 160), ''),
    coalesce((song ->> 'sort_order')::integer, v_order),
    coalesce((song ->> 'is_active')::boolean, true),
    nullif(left(song ->> 'blurb', 600), ''),
    nullif(left(song ->> 'page_path', 180), ''),
    pg_catalog.clock_timestamp()
  )
  on conflict (slug) do update set
    title = excluded.title,
    apple_url = excluded.apple_url,
    artwork_url = excluded.artwork_url,
    artwork_large_url = excluded.artwork_large_url,
    release_date = excluded.release_date,
    duration_label = excluded.duration_label,
    genre = excluded.genre,
    explicit_flag = excluded.explicit_flag,
    collection_name = excluded.collection_name,
    is_active = excluded.is_active,
    blurb = excluded.blurb,
    page_path = excluded.page_path,
    updated_at = pg_catalog.clock_timestamp();

  return pg_catalog.jsonb_build_object('ok', true, 'slug', v_slug);
exception
  when others then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'invalid');
end
$fn$;

create or replace function btp_records.admin_delete_song(song_slug text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if not btp_records.is_admin() then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;
  if song_slug !~ '^[a-z0-9-]{1,80}$' then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'slug');
  end if;
  delete from btp_records.songs where slug = song_slug;
  return pg_catalog.jsonb_build_object('ok', true);
end
$fn$;

create or replace function btp_records.admin_move_song(song_slug text, direction text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_order integer;
  v_neighbor text;
  v_norder integer;
begin
  if not btp_records.is_admin() then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;
  if direction not in ('up', 'down') or song_slug !~ '^[a-z0-9-]{1,80}$' then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  select sort_order into v_order
  from btp_records.songs
  where slug = song_slug
  for update;

  if v_order is null then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'missing');
  end if;

  if direction = 'up' then
    select slug, sort_order into v_neighbor, v_norder
    from btp_records.songs
    where sort_order < v_order
    order by sort_order desc
    limit 1
    for update;
  else
    select slug, sort_order into v_neighbor, v_norder
    from btp_records.songs
    where sort_order > v_order
    order by sort_order asc
    limit 1
    for update;
  end if;

  if v_neighbor is null then
    return pg_catalog.jsonb_build_object('ok', true, 'moved', false);
  end if;

  update btp_records.songs set sort_order = v_norder, updated_at = pg_catalog.clock_timestamp()
  where slug = song_slug;
  update btp_records.songs set sort_order = v_order, updated_at = pg_catalog.clock_timestamp()
  where slug = v_neighbor;

  return pg_catalog.jsonb_build_object('ok', true, 'moved', true);
end
$fn$;

create or replace function btp_records.admin_set_active(song_slug text, active boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if not btp_records.is_admin() then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;
  if song_slug !~ '^[a-z0-9-]{1,80}$' then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'slug');
  end if;
  update btp_records.songs
  set is_active = coalesce(active, false),
      updated_at = pg_catalog.clock_timestamp()
  where slug = song_slug;
  return pg_catalog.jsonb_build_object('ok', true);
end
$fn$;

-- ---------------------------------------------------------------------------
-- Public RPC wrappers (new functions only — no existing public tables)
-- ---------------------------------------------------------------------------

create or replace function public.btp_records_health()
returns jsonb
language sql
security invoker
set search_path = ''
as $fn$
  select btp_records.health();
$fn$;

create or replace function public.btp_records_record_visit(
  visitor_key text,
  session_key text,
  path text,
  referrer text default null
)
returns jsonb
language sql
security invoker
set search_path = ''
as $fn$
  select btp_records.record_visit(visitor_key, session_key, path, referrer);
$fn$;

create or replace function public.btp_records_record_event(
  event_type text,
  song_slug text,
  path text default null,
  referrer text default null,
  visitor_key text default null
)
returns jsonb
language sql
security invoker
set search_path = ''
as $fn$
  select btp_records.record_event(event_type, song_slug, path, referrer, visitor_key);
$fn$;

create or replace function public.btp_records_list_songs()
returns jsonb
language sql
security invoker
set search_path = ''
as $fn$
  select btp_records.list_songs();
$fn$;

create or replace function public.btp_records_admin_overview()
returns jsonb
language sql
security invoker
set search_path = ''
as $fn$
  select btp_records.admin_overview();
$fn$;

create or replace function public.btp_records_admin_songs()
returns jsonb
language sql
security invoker
set search_path = ''
as $fn$
  select btp_records.admin_songs();
$fn$;

create or replace function public.btp_records_admin_save_song(song jsonb)
returns jsonb
language sql
security invoker
set search_path = ''
as $fn$
  select btp_records.admin_save_song(song);
$fn$;

create or replace function public.btp_records_admin_delete_song(song_slug text)
returns jsonb
language sql
security invoker
set search_path = ''
as $fn$
  select btp_records.admin_delete_song(song_slug);
$fn$;

create or replace function public.btp_records_admin_move_song(song_slug text, direction text)
returns jsonb
language sql
security invoker
set search_path = ''
as $fn$
  select btp_records.admin_move_song(song_slug, direction);
$fn$;

create or replace function public.btp_records_admin_set_active(song_slug text, active boolean)
returns jsonb
language sql
security invoker
set search_path = ''
as $fn$
  select btp_records.admin_set_active(song_slug, active);
$fn$;

revoke all on function btp_records.is_admin() from public, anon, authenticated;
revoke all on function btp_records.request_headers() from public, anon, authenticated;
revoke all on function btp_records.country_from_headers() from public, anon, authenticated;
revoke all on function btp_records.referrer_host(text) from public, anon, authenticated;
revoke all on function btp_records.is_bot() from public, anon, authenticated;
revoke all on function btp_records.clean_path(text) from public, anon, authenticated;
revoke all on function btp_records.valid_key(text) from public, anon, authenticated;
revoke all on function btp_records.chicago_day(timestamptz) from public, anon, authenticated;
revoke all on function btp_records.bump_daily(date, integer, integer, integer, integer) from public, anon, authenticated;
revoke all on function btp_records.totals() from public, anon, authenticated;
revoke all on function btp_records.record_visit(text, text, text, text) from public, anon, authenticated;
revoke all on function btp_records.record_event(text, text, text, text, text) from public, anon, authenticated;
revoke all on function btp_records.list_songs() from public, anon, authenticated;
revoke all on function btp_records.health() from public, anon, authenticated;
revoke all on function btp_records.admin_overview() from public, anon, authenticated;
revoke all on function btp_records.admin_songs() from public, anon, authenticated;
revoke all on function btp_records.admin_save_song(jsonb) from public, anon, authenticated;
revoke all on function btp_records.admin_delete_song(text) from public, anon, authenticated;
revoke all on function btp_records.admin_move_song(text, text) from public, anon, authenticated;
revoke all on function btp_records.admin_set_active(text, boolean) from public, anon, authenticated;

revoke all on function public.btp_records_health() from public;
revoke all on function public.btp_records_record_visit(text, text, text, text) from public;
revoke all on function public.btp_records_record_event(text, text, text, text, text) from public;
revoke all on function public.btp_records_list_songs() from public;
revoke all on function public.btp_records_admin_overview() from public;
revoke all on function public.btp_records_admin_songs() from public;
revoke all on function public.btp_records_admin_save_song(jsonb) from public;
revoke all on function public.btp_records_admin_delete_song(text) from public;
revoke all on function public.btp_records_admin_move_song(text, text) from public;
revoke all on function public.btp_records_admin_set_active(text, boolean) from public;

grant execute on function public.btp_records_health() to anon, authenticated;
grant execute on function public.btp_records_record_visit(text, text, text, text) to anon, authenticated;
grant execute on function public.btp_records_record_event(text, text, text, text, text) to anon, authenticated;
grant execute on function public.btp_records_list_songs() to anon, authenticated;
grant execute on function public.btp_records_admin_overview() to authenticated;
grant execute on function public.btp_records_admin_songs() to authenticated;
grant execute on function public.btp_records_admin_save_song(jsonb) to authenticated;
grant execute on function public.btp_records_admin_delete_song(text) to authenticated;
grant execute on function public.btp_records_admin_move_song(text, text) to authenticated;
grant execute on function public.btp_records_admin_set_active(text, boolean) to authenticated;

grant execute on function btp_records.health() to anon, authenticated;
grant execute on function btp_records.record_visit(text, text, text, text) to anon, authenticated;
grant execute on function btp_records.record_event(text, text, text, text, text) to anon, authenticated;
grant execute on function btp_records.list_songs() to anon, authenticated;
grant execute on function btp_records.admin_overview() to authenticated;
grant execute on function btp_records.admin_songs() to authenticated;
grant execute on function btp_records.admin_save_song(jsonb) to authenticated;
grant execute on function btp_records.admin_delete_song(text) to authenticated;
grant execute on function btp_records.admin_move_song(text, text) to authenticated;
grant execute on function btp_records.admin_set_active(text, boolean) to authenticated;

-- Helpers used by the security definer functions above execute as the owner.
-- The function owner (postgres, in the SQL editor) executes security-definer
-- bodies and must keep EXECUTE on every helper after the public revoke.
grant execute on all functions in schema btp_records to postgres, service_role;

grant execute on function btp_records.is_admin() to postgres, service_role;
grant execute on function btp_records.request_headers() to postgres, service_role;
grant execute on function btp_records.country_from_headers() to postgres, service_role;
grant execute on function btp_records.referrer_host(text) to postgres, service_role;
grant execute on function btp_records.is_bot() to postgres, service_role;
grant execute on function btp_records.clean_path(text) to postgres, service_role;
grant execute on function btp_records.valid_key(text) to postgres, service_role;
grant execute on function btp_records.chicago_day(timestamptz) to postgres, service_role;
grant execute on function btp_records.bump_daily(date, integer, integer, integer, integer) to postgres, service_role;
grant execute on function btp_records.totals() to postgres, service_role;

-- Security definer bodies call helpers. The owner can execute them.
-- anon/authenticated need execute on helpers only when a security invoker
-- wrapper calls them. record_visit is security definer, so the owner runs it
-- and must be able to call the helpers. postgres already can.

-- ---------------------------------------------------------------------------
-- Seed the approved Apple Music songs. Re-running will not overwrite admin edits.
-- A deleted seed song is restored on the next run.
-- ---------------------------------------------------------------------------

insert into btp_records.songs (
  slug, title, apple_url, artwork_url, artwork_large_url, release_date,
  duration_label, duration_seconds, genre, explicit_flag, collection_name,
  track_id, collection_id, sort_order, is_active, blurb, page_path
) values
(
  'sikeston',
  'Sikeston',
  'https://music.apple.com/us/album/sikeston/6840239883?i=6840239884',
  'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/ca/e9/b4/cae9b453-ccb6-a98f-834f-7d95c3c82078/96a86b24-8094-4204-87de-4948416f45d5.jpg/600x600bb.jpg',
  'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/ca/e9/b4/cae9b453-ccb6-a98f-834f-7d95c3c82078/96a86b24-8094-4204-87de-4948416f45d5.jpg/1000x1000bb.jpg',
  '2026-11-28',
  '4:28',
  267.84,
  'Country',
  'notExplicit',
  'Sikeston - Single',
  6840239884,
  6840239883,
  10,
  true,
  'A hometown tribute to Sikeston, Missouri — white cotton, Bulldog lights, throwed rolls, and rodeo nights.',
  '/songs/sikeston/'
),
(
  'feelin-alive-on-i-55',
  'Feelin’ Alive on I-55',
  'https://music.apple.com/us/album/feelin-alive-on-i-55/6843719524?i=6843719525',
  'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/8f/58/54/8f5854a5-0a12-b827-9cef-9fb2810e75e5/e41f4bac-731d-48bf-ace7-8a55e311016a.jpg/600x600bb.jpg',
  'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/8f/58/54/8f5854a5-0a12-b827-9cef-9fb2810e75e5/e41f4bac-731d-48bf-ace7-8a55e311016a.jpg/1000x1000bb.jpg',
  '2026-12-06',
  '3:55',
  234.96,
  'Country',
  'notExplicit',
  'Feelin'' Alive on I-55 - Single',
  6843719525,
  6843719524,
  20,
  true,
  'One night on Interstate 55 between the Missouri Bootheel and St. Louis, and the long want to make it home.',
  '/songs/feelin-alive-on-i-55/'
),
(
  'rain-aint-runnin-us-off',
  'Rain Ain’t Runnin’ Us Off',
  'https://music.apple.com/us/album/rain-aint-runnin-us-off/6845279327?i=6845279328',
  'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/be/b4/d7/beb4d7fd-f5ef-538a-7ec3-33d5d3b47913/e35f438d-0b51-4803-8751-1f2b13b62fab.jpg/600x600bb.jpg',
  'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/be/b4/d7/beb4d7fd-f5ef-538a-7ec3-33d5d3b47913/e35f438d-0b51-4803-8751-1f2b13b62fab.jpg/1000x1000bb.jpg',
  '2026-12-09',
  '3:32',
  212.40,
  'Country',
  'explicit',
  'Rain Ain''t Runnin'' Us Off - Single',
  6845279328,
  6845279327,
  30,
  true,
  'A Saturday-night tailgate in Missouri cotton country. The rain comes down, and nobody leaves.',
  '/songs/rain-aint-runnin-us-off/'
),
(
  'nobody-to-somebody',
  'Nobody to Somebody',
  'https://music.apple.com/us/album/nobody-to-somebody/6846616568?i=6846616569',
  'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/f8/a3/76/f8a37679-7272-cdac-1773-8bc6c524505b/1966d313-4f0e-487d-9e2c-721e86568533.jpg/600x600bb.jpg',
  'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/f8/a3/76/f8a37679-7272-cdac-1773-8bc6c524505b/1966d313-4f0e-487d-9e2c-721e86568533.jpg/1000x1000bb.jpg',
  '2026-12-13',
  '4:02',
  241.60,
  'Country',
  'notExplicit',
  'Nobody to Somebody - Single',
  6846616569,
  6846616568,
  40,
  true,
  'A thank-you from Sikeston for the listeners, Apple Music, and ONCE Music Distribution.',
  '/songs/nobody-to-somebody/'
),
(
  'bootheel-pickin',
  'Bootheel Pickin’',
  'https://music.apple.com/us/album/bootheel-pickin/6847281984?i=6847281985',
  'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/c0/67/da/c067da1d-c69c-ff0f-b472-e24f97bd1e1a/b4476576-de3f-4919-8a8f-67e9bf101172.jpg/600x600bb.jpg',
  'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/c0/67/da/c067da1d-c69c-ff0f-b472-e24f97bd1e1a/b4476576-de3f-4919-8a8f-67e9bf101172.jpg/600x600bb.jpg',
  '2026-12-14',
  '5:07',
  307,
  'Country',
  'notExplicit',
  'Bootheel Pickin'' - Single',
  6847281985,
  6847281984,
  50,
  true,
  'A country song for the Missouri Bootheel, the cotton country of Southeast Missouri.',
  '/songs/bootheel-pickin/'
),
(
  'rodeo-all-night-long',
  'Rodeo All Night Long',
  'https://music.apple.com/us/album/rodeo-all-night-long/6845279611?i=6845279612',
  'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/f0/c9/ab/f0c9abe1-6031-756f-48c5-4b84c03c4a6b/336ca40b-52ae-466f-af3b-7a4ce5c75844.jpg/600x600bb.jpg',
  'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/f0/c9/ab/f0c9abe1-6031-756f-48c5-4b84c03c4a6b/336ca40b-52ae-466f-af3b-7a4ce5c75844.jpg/600x600bb.jpg',
  '2026-12-09',
  '4:30',
  270,
  'Country',
  'notExplicit',
  'Rodeo All Night Long - Single',
  6845279612,
  6845279611,
  60,
  true,
  'A country song for the Sikeston Jaycee Bootheel Rodeo and a long night in Southeast Missouri.',
  '/songs/rodeo-all-night-long/'
),
(
  'mighty-muddy-mississippi',
  'Mighty Muddy Mississippi',
  'https://music.apple.com/us/album/mighty-muddy-mississippi/6840834030?i=6840834031',
  'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/40/2f/12/402f1231-5892-9e65-1878-7e60d32fe5b4/362d0016-b313-4f2c-98b8-ae4aa7c213b3.jpg/600x600bb.jpg',
  'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/40/2f/12/402f1231-5892-9e65-1878-7e60d32fe5b4/362d0016-b313-4f2c-98b8-ae4aa7c213b3.jpg/600x600bb.jpg',
  '2026-11-30',
  '4:28',
  267.88,
  'Country',
  'notExplicit',
  'Mighty Muddy Mississippi - Single',
  6840834031,
  6840834030,
  70,
  true,
  'A Missouri tribute to the Mississippi River and to Mark Twain, from a boy with a pencil in a classroom.',
  '/songs/mighty-muddy-mississippi/'
),
('heres-to-the-underdog', 'Here''s To The Underdog', 'https://music.apple.com/us/album/heres-to-the-underdog/6840237796?i=6840237797', 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/39/1f/c5/391fc59e-8131-3ba3-573b-34aa419c4271/40e6c0dd-a7d0-4724-aae1-10ca461e6ba1.jpg/600x600bb.jpg', 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/39/1f/c5/391fc59e-8131-3ba3-573b-34aa419c4271/40e6c0dd-a7d0-4724-aae1-10ca461e6ba1.jpg/1000x1000bb.jpg', '2026-11-28', '3:40', 220, 'Country', 'notExplicit', 'Here''s To The Underdog - Single', 6840237797, 6840237796, 80, true, 'A country anthem for the overlooked, the underestimated, and everyone who keeps fighting against the odds.', '/songs/heres-to-the-underdog/'),
('missouri-moon', 'Missouri Moon', 'https://music.apple.com/us/album/missouri-moon/6843719437?i=6843719438', 'https://music.blakethomaspierce.com/assets/img/missouri-moon.webp', 'https://music.blakethomaspierce.com/assets/img/missouri-moon.webp', '2026-12-06', '5:08', 308, 'Country', 'notExplicit', 'Missouri Moon - Single', 6843719438, 6843719437, 90, true, 'A Missouri country single by Blake Pierce, the Missouri Storyteller from Sikeston.', '/songs/missouri-moon/'),
('nothing-new-under-the-sun', 'Nothing New Under the Sun', 'https://music.apple.com/us/album/nothing-new-under-the-sun-single/6849466621?ls=1', 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/eb/cb/75/ebcb7513-3b48-d41e-c7bf-7e583bb38e7c/bbc00d9b-2b54-4358-9db1-0475e9da4f0b.jpg/600x600bb.jpg', 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/eb/cb/75/ebcb7513-3b48-d41e-c7bf-7e583bb38e7c/bbc00d9b-2b54-4358-9db1-0475e9da4f0b.jpg/600x600bb.jpg', '2026-12-19', '4:24', 264, 'Country', 'notExplicit', 'Nothing New Under the Sun - Single', NULL, 6849466621, 100, true, 'A songwriter’s search for a new melody and an original idea in a world that keeps returning to the same human emotions.', '/songs/nothing-new-under-the-sun/')
on conflict (slug) do nothing;
