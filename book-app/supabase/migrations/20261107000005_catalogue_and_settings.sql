-- ---------------------------------------------------------------------------
-- Admin-editable catalogue and app settings
-- ---------------------------------------------------------------------------
alter table public.plans add column if not exists features jsonb not null default '[]'::jsonb;
alter table public.plans add column if not exists kind text not null default 'plan';
alter table public.plans drop constraint if exists plans_kind_check;
alter table public.plans add constraint plans_kind_check check (kind in ('plan', 'addon'));
alter table public.plans drop constraint if exists plans_features_check;
alter table public.plans add constraint plans_features_check
  check (jsonb_typeof(features) = 'array' and jsonb_array_length(features) <= 20 and pg_column_size(features) <= 8192);

insert into public.plans
  (id, name, description, price_cents, currency, billing_interval, book_limit, can_share, self_service, sort_order, kind)
values
  ('plus_yearly', 'Bookload Plus (yearly)', 'Everything in Plus, billed once a year.', 89900, 'PHP', 'year', null, true, true, 11, 'plan'),
  ('capacity_pack', 'Capacity Pack', '+100 permanent slots. Stack as many as you need.', 34900, 'PHP', 'one_time', null, false, false, 20, 'addon')
on conflict (id) do nothing;

update public.plans set features = '["All core tracking: read status, ownership, notes","Title search & auto-fill","Reading digest & Books by Month","Slots never expire, never re-billed"]'::jsonb
where id = 'starter' and features = '[]'::jsonb;
update public.plans set features = '["Unlimited book slots","Cover photos synced across devices","Full digest history & export","Share Your Shelf: invite-only, no public feed","Coming soon: shareable digest cards, reading streaks"]'::jsonb
where id in ('plus', 'plus_yearly') and features = '[]'::jsonb;
update public.plans set features = '["Same core tracking as Starter","Cheapest way to grow past 20 books","Stackable: buy again anytime","No subscription required"]'::jsonb
where id = 'capacity_pack' and features = '[]'::jsonb;

-- Add-ons are listed on the pricing page but are never a user's plan.
create or replace function public.plan_is_assignable(p_plan_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.plans where id = p_plan_id and kind = 'plan');
$$;
revoke all on function public.plan_is_assignable(text) from public, anon, authenticated;
grant execute on function public.plan_is_assignable(text) to service_role;

alter table public.subscriptions drop constraint if exists subscriptions_plan_kind;
-- (enforced in set_my_plan and the admin API; a CHECK cannot reference another table)

create or replace function public.set_my_plan(p_plan_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  target public.plans%rowtype;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  -- Serialise plan changes and publishing for this user.
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));

  select * into target from public.plans where id = p_plan_id;
  if not found or not target.is_active or target.kind <> 'plan' then
    raise exception 'That plan is not available' using errcode = '22023';
  end if;
  if not target.self_service then
    raise exception 'That plan cannot be chosen from the app' using errcode = '42501';
  end if;

  insert into public.subscriptions (user_id, plan_id, status, current_period_end, source, updated_by, updated_at)
  values (uid, target.id, 'active', null, 'demo', uid, now())
  on conflict (user_id) do update
  set plan_id = excluded.plan_id,
      status = 'active',
      current_period_end = null,
      source = 'demo',
      updated_by = uid,
      updated_at = now();

  if not target.can_share then
    delete from public.shared_shelves where owner_id = uid;
    perform public.set_profile_share_state(uid, false, null);
  end if;

  return public.plan_for_user(uid);
end
$$;
revoke all on function public.set_my_plan(text) from public, anon;
grant execute on function public.set_my_plan(text) to authenticated;

create table if not exists public.app_settings (
  key text primary key check (key in (
    'announcement_enabled',
    'announcement_text',
    'support_email',
    'pricing_footnote'
  )),
  value jsonb not null check (pg_column_size(value) <= 4096),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
create index if not exists app_settings_updated_by_idx on public.app_settings (updated_by);

insert into public.app_settings (key, value) values
  ('announcement_enabled', 'false'::jsonb),
  ('announcement_text', '""'::jsonb),
  ('support_email', '""'::jsonb),
  ('pricing_footnote', '"Prices are in Philippine pesos (PHP). Purchases are made in the Bookload mobile app through the App Store or Google Play."'::jsonb)
on conflict (key) do nothing;

alter table public.app_settings enable row level security;
drop policy if exists "App settings are public" on public.app_settings;
create policy "App settings are public"
  on public.app_settings for select to anon, authenticated
  using (true);
revoke all on public.app_settings from anon, authenticated;
grant select on public.app_settings to anon, authenticated;
