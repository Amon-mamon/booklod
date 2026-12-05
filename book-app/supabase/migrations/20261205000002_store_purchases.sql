-- ---------------------------------------------------------------------------
-- Slot pack purchases (consumables). Recorded permanently against the
-- account, which is what makes the slots permanent. Written only by the
-- billing_* functions below (service role).
-- ---------------------------------------------------------------------------
create table if not exists public.store_purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  plan_id text not null references public.plans (id) on delete restrict,
  slots integer not null check (slots between 1 and 1000),
  store text check (store is null or store in ('app_store', 'play_store')),
  transaction_id text not null unique check (transaction_id ~ '^[A-Za-z0-9._:-]{1,200}$'),
  purchased_at timestamptz,
  refunded_at timestamptz,
  created_at timestamptz not null default now()
);
-- Sandbox slot packs are free and permanent, so the API only records them for
-- user ids in BILLING_SANDBOX_USER_IDS (testers). Not recording disallowed
-- ones is the whole control: every recorded row counts in plan_for_user, so
-- there's no second rule to keep in sync. The flag is kept for auditing.
alter table public.store_purchases add column if not exists is_sandbox boolean not null default false;
create index if not exists store_purchases_user_id_idx on public.store_purchases (user_id);
create index if not exists store_purchases_plan_id_idx on public.store_purchases (plan_id);

alter table public.store_purchases enable row level security;
drop policy if exists "Users read their own store purchases" on public.store_purchases;
create policy "Users read their own store purchases"
  on public.store_purchases for select to authenticated
  using ((select auth.uid()) = user_id);
revoke all on public.store_purchases from anon, authenticated;
grant select on public.store_purchases to authenticated;

-- Library rows are only written through save_library_snapshot (service role),
-- which enforces Read-Only Mode. A direct DELETE by the user would bypass it,
-- so authenticated keeps SELECT only (insert/update were revoked earlier).
-- Account deletion uses the service role (auth user delete cascades).
revoke insert, update, delete, truncate, references, trigger on public.libraries from anon, authenticated;
grant select on public.libraries to authenticated;
