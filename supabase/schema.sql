create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  status text not null,
  status_options text[] not null default array['Available','Busy','Do Not Disturb','Away']::text[],
  updated_at timestamptz not null default now()
);

alter table public.rooms add column if not exists status_options text[] not null default array['Available','Busy','Do Not Disturb','Away']::text[];

alter table public.rooms enable row level security;

drop policy if exists "Anyone can read room display fields" on public.rooms;
create policy "Anyone can read room display fields"
  on public.rooms for select
  to anon, authenticated
  using (true);

drop policy if exists "Users can create their own rooms" on public.rooms;
create policy "Users can create their own rooms"
  on public.rooms for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own rooms" on public.rooms;
create policy "Users can update their own rooms"
  on public.rooms for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own rooms" on public.rooms;
create policy "Users can delete their own rooms"
  on public.rooms for delete
  to authenticated
  using ((select auth.uid()) = user_id);

grant usage on schema public to anon, authenticated;
revoke all on table public.rooms from anon, authenticated;

grant select (id, name, status, updated_at) on table public.rooms to anon;
grant select (id, user_id, name, status, status_options, updated_at) on table public.rooms to authenticated;
grant insert (id, user_id, name, status, status_options, updated_at) on table public.rooms to authenticated;
grant update (name, status, status_options, updated_at) on table public.rooms to authenticated;
grant delete on table public.rooms to authenticated;

alter table public.rooms drop constraint if exists rooms_status_check;
alter table public.rooms add constraint rooms_status_check
  check (status in ('Available', 'Busy', 'Do Not Disturb', 'Away'));

alter table public.rooms drop constraint if exists rooms_status_options_check;
alter table public.rooms add constraint rooms_status_options_check
  check (
    cardinality(status_options) between 1 and 4
    and status = any(status_options)
    and status_options <@ array['Available','Busy','Do Not Disturb','Away']::text[]
  );

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'rooms'
  ) then
    alter publication supabase_realtime add table public.rooms;
  end if;
end
$$;