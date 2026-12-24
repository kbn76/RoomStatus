create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  status text not null,
  updated_at timestamptz not null default now()
);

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

revoke all on public.rooms from anon, authenticated;
grant select (id, name, status, updated_at) on public.rooms to anon, authenticated;
grant insert (user_id, name, status) on public.rooms to authenticated;
grant update (name, status, updated_at) on public.rooms to authenticated;
grant delete on public.rooms to authenticated;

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