-- Bootheel Memory Book: isolated, additive migration. No analytics or catalog changes.
create table public.btp_records_memories (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 60),
  hometown text not null check (char_length(btrim(hometown)) between 2 and 80),
  era text not null default '' check (char_length(era) <= 60),
  story text not null check (char_length(btrim(story)) between 20 and 2000),
  consent boolean not null check (consent),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default clock_timestamp(),
  check (concat_ws(' ', display_name, hometown, era, story) !~* '(https?://|www\.|[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,})')
);
alter table public.btp_records_memories enable row level security;
revoke all on public.btp_records_memories from public, anon, authenticated;
grant select (id,display_name,hometown,era,story,status,created_at) on public.btp_records_memories to anon, authenticated;
grant insert (display_name,hometown,era,story,consent) on public.btp_records_memories to anon, authenticated;
grant update (status) on public.btp_records_memories to authenticated;
grant all on public.btp_records_memories to service_role;

-- Non-exposed helper: require the confirmed, existing allowlisted Auth account.
create function btp_records.memory_moderator()
returns boolean language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1 from auth.users u
    join btp_records.admin_allowlist a on lower(a.email)=lower(u.email)
    where u.id=auth.uid() and u.email_confirmed_at is not null
  );
$$;
revoke all on function btp_records.memory_moderator() from public, anon, authenticated;
grant execute on function btp_records.memory_moderator() to authenticated;

create policy memory_read_approved on public.btp_records_memories
  for select to anon, authenticated using (status='approved');
create policy memory_submit_pending on public.btp_records_memories
  for insert to anon, authenticated with check (status='pending' and consent);
create policy memory_moderator_read on public.btp_records_memories
  for select to authenticated using ((select btp_records.memory_moderator()));
create policy memory_moderator_update on public.btp_records_memories
  for update to authenticated using ((select btp_records.memory_moderator()))
  with check ((select btp_records.memory_moderator()));

create index btp_records_memories_time_idx on public.btp_records_memories (created_at desc);
create index btp_records_memories_status_time_idx on public.btp_records_memories (status, created_at desc, id desc);

-- Basic abuse ceiling: no IP or browser fingerprint stored. The limit is global.
-- Runs only as a trigger, not a public RPC.
create function btp_records.memory_submission_guard()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(72942, 92108);
  if (select count(*) from public.btp_records_memories where created_at > pg_catalog.now() - interval '1 minute') >= 12
    or (select count(*) from public.btp_records_memories where created_at > pg_catalog.now() - interval '1 day') >= 250
    or (select count(*) from public.btp_records_memories where status='pending') >= 1000 then
    raise exception 'Memory book is busy; please try again later.' using errcode='P0001';
  end if;
  return new;
end;
$$;
revoke all on function btp_records.memory_submission_guard() from public,anon,authenticated;
create trigger memory_submission_guard before insert on public.btp_records_memories
for each row execute function btp_records.memory_submission_guard();
