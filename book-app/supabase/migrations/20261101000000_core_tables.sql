create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb
);

create table if not exists public.libraries (
  user_id uuid primary key references auth.users (id) on delete cascade,
  books jsonb not null default '[]'::jsonb,
  revision bigint not null default 0
);

alter table public.libraries
  add column if not exists revision bigint not null default 0;

create table if not exists public.shared_shelves (
  code text primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  snapshot jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.libraries enable row level security;
alter table public.shared_shelves enable row level security;

-- Rotate legacy six-character invite codes to non-enumerable 122-bit tokens.
do $$
declare
  shelf record;
  next_code text;
begin
  for shelf in
    select code, owner_id
    from public.shared_shelves
    where code !~ '^[A-F0-9]{32}$'
  loop
    loop
      next_code := upper(replace(gen_random_uuid()::text, '-', ''));
      exit when not exists (
        select 1 from public.shared_shelves where code = next_code
      );
    end loop;

    update public.shared_shelves
    set code = next_code
    where code = shelf.code;

    update public.profiles
    set data = jsonb_set(data, '{shareCode}', to_jsonb(next_code), true)
    where id = shelf.owner_id
      and data->>'shareCode' = shelf.code;
  end loop;
end
$$;

update public.profiles
set data = jsonb_set(
  data,
  '{shareCode}',
  to_jsonb(upper(replace(gen_random_uuid()::text, '-', ''))),
  true
)
where data->>'shareCode' is not null
  and data->>'shareCode' !~ '^[A-F0-9]{32}$';

alter table public.shared_shelves
  drop constraint if exists shared_shelves_code_format;
alter table public.shared_shelves
  add constraint shared_shelves_code_format
  check (code ~ '^[A-F0-9]{32}$');

drop policy if exists "Users manage their own profile" on public.profiles;
create policy "Users manage their own profile"
  on public.profiles
  for all
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "Users manage their own library" on public.libraries;
create policy "Users manage their own library"
  on public.libraries
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Owners manage their shared shelves" on public.shared_shelves;
create policy "Owners manage their shared shelves"
  on public.shared_shelves
  for all
  to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

grant select, insert, update, delete on public.profiles to authenticated;
-- shared_shelves writes go through publish_my_shelf(); see the hardening section.
revoke insert, update on public.shared_shelves from authenticated;
grant select, delete on public.shared_shelves to authenticated;
revoke insert, update on public.libraries from authenticated;
grant select, delete on public.libraries to authenticated;

-- save_library_snapshot() is defined in the hardening section below.

create or replace function public.get_shared_shelf(share_code text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select snapshot
  from public.shared_shelves
  where share_code ~ '^[A-Fa-f0-9]{32}$'
    and code = upper(share_code)
  limit 1;
$$;

revoke all on function public.get_shared_shelf(text) from public;
grant execute on function public.get_shared_shelf(text) to anon, authenticated;
