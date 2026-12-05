-- ===========================================================================
-- Security hardening + plans/subscriptions/admins (2026-11-07)
-- The user's plan now lives in public.subscriptions. Clients can only change
-- it through set_my_plan() (self-service plans only) or the admin API.
-- profiles.data.plan is ignored from here on.
-- ===========================================================================

create table if not exists public.plans (
  id text primary key check (id ~ '^[a-z0-9_-]{2,40}$'),
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '' check (char_length(description) <= 1000),
  price_cents integer not null default 0 check (price_cents between 0 and 100000000),
  currency text not null default 'PHP' check (currency ~ '^[A-Z]{3}$'),
  billing_interval text not null default 'one_time'
    check (billing_interval in ('one_time', 'month', 'year')),
  book_limit integer check (book_limit is null or book_limit between 1 and 5000),
  can_share boolean not null default false,
  self_service boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 'starter' is the fallback plan for users without an active subscription.
-- book_limit is left empty (unlimited, up to the 5000 hard cap) because the
-- "20 slots" copy was never enforced. An admin can set it in the admin area.
insert into public.plans
  (id, name, description, price_cents, currency, billing_interval, book_limit, can_share, self_service, sort_order)
values
  ('starter', 'Starter', 'Track your library and reading.', 9900, 'PHP', 'one_time', null, false, true, 0),
  ('plus', 'Bookload Plus', 'Everything in Starter, plus Share Your Shelf.', 9900, 'PHP', 'month', null, true, true, 10)
on conflict (id) do nothing;

create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan_id text not null references public.plans (id) on delete restrict,
  status text not null default 'active' check (status in ('active', 'canceled', 'past_due')),
  current_period_end timestamptz,
  source text not null default 'demo' check (source in ('demo', 'admin', 'payment')),
  note text not null default '' check (char_length(note) <= 1000),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
create index if not exists subscriptions_plan_id_idx on public.subscriptions (plan_id);
create index if not exists subscriptions_updated_by_idx on public.subscriptions (updated_by);

create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.plans enable row level security;
alter table public.subscriptions enable row level security;
alter table public.admins enable row level security;

-- Anyone may read the active plan catalogue (pricing page, upgrade screen).
drop policy if exists "Active plans are public" on public.plans;
create policy "Active plans are public"
  on public.plans for select to anon, authenticated
  using (is_active);
revoke all on public.plans from anon, authenticated;
grant select on public.plans to anon, authenticated;

-- Users may read their own subscription. Nobody writes it from a client.
drop policy if exists "Users read their own subscription" on public.subscriptions;
create policy "Users read their own subscription"
  on public.subscriptions for select to authenticated
  using ((select auth.uid()) = user_id);
revoke all on public.subscriptions from anon, authenticated;
grant select on public.subscriptions to authenticated;

-- admins: no policies and no grants. Only security definer functions and the
-- service role can see it.
revoke all on public.admins from anon, authenticated;

-- Fix 2: shelves are only written through publish_my_shelf(). Owners can
-- still read and delete their own rows.
revoke insert, update on public.shared_shelves from anon, authenticated;
grant select, delete on public.shared_shelves to authenticated;

-- Profile JSON is bounded (a compressed photo is about 400KB at most).
-- "not valid" so existing rows are not checked; new writes are.
alter table public.profiles drop constraint if exists profiles_data_size;
alter table public.profiles
  add constraint profiles_data_size
  check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 600 * 1024) not valid;
