-- Run in the Supabase SQL editor to sync archive state across devices.
create table if not exists public.company_archives (
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_id uuid not null references public.entries(id) on delete cascade,
  archived boolean not null default true,
  primary key (user_id, entry_id)
);

alter table public.company_archives enable row level security;
revoke all on table public.company_archives from public, anon, authenticated;
grant select, insert, update on table public.company_archives to authenticated;

drop policy if exists "Read own company archives" on public.company_archives;
drop policy if exists "Insert own company archives" on public.company_archives;
drop policy if exists "Update own company archives" on public.company_archives;

create policy "Read own company archives" on public.company_archives
  for select to authenticated using (auth.uid() = user_id);
create policy "Insert own company archives" on public.company_archives
  for insert to authenticated with check (
    auth.uid() = user_id and exists (
      select 1 from public.entries e where e.id = entry_id and e.user_id = auth.uid()
    )
  );
create policy "Update own company archives" on public.company_archives
  for update to authenticated using (auth.uid() = user_id) with check (
    auth.uid() = user_id and exists (
      select 1 from public.entries e where e.id = entry_id and e.user_id = auth.uid()
    )
  );
