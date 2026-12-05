-- ---------------------------------------------------------------------------
-- Effective plan (docs/plans-and-billing.md, "Entitlement rules").
-- Returns every server-owned profile field. Internal: clients use my_plan().
-- Legacy keys (id, name, status, currentPeriodEnd, source) are kept for the
-- admin UI. Returns null for an unknown user.
-- ---------------------------------------------------------------------------
create or replace function public.plan_for_user(p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  signup timestamptz;
  free_ends timestamptz;
  sub public.subscriptions%rowtype;
  has_sub boolean;
  premium_row public.plans%rowtype;
  free_row public.plans%rowtype;
  extra integer;
  premium_active boolean := false;
  had_premium boolean := false;
  source_label text := 'default';
  base integer;
  ends timestamptz;
  status_label text;
begin
  select u.created_at into signup from auth.users u where u.id = p_user_id;
  if signup is null then
    return null;
  end if;
  free_ends := signup + interval '3 months';

  select * into sub from public.subscriptions s where s.user_id = p_user_id;
  has_sub := found;
  select * into premium_row from public.plans where id = 'premium';
  select * into free_row from public.plans where id = 'free';
  select coalesce(sum(sp.slots), 0)::integer into extra
  from public.store_purchases sp
  where sp.user_id = p_user_id and sp.refunded_at is null;

  if has_sub and sub.plan_id = 'premium' then
    had_premium := true;
    source_label := case when sub.source in ('admin', 'payment') then sub.source else 'default' end;
    premium_active := coalesce(
      sub.current_period_end > now() or (sub.source = 'admin' and sub.current_period_end is null),
      false
    );
  end if;

  if premium_active then
    base := coalesce(premium_row.book_limit, 100);
    status_label := case
      when sub.source = 'payment' and not sub.will_renew then 'canceled'
      when sub.source <> 'payment' and sub.status = 'canceled' then 'canceled'
      else 'active'
    end;
    return jsonb_build_object(
      'id', 'premium',
      'name', coalesce(premium_row.name, 'Bookload Premium'),
      'canShare', coalesce(premium_row.can_share, true),
      'bookLimit', least(base + extra, 5000),
      'baseLimit', base,
      'extraSlots', extra,
      'planStatus', status_label,
      'readOnly', false,
      'accessEndsAt', sub.current_period_end,
      'retentionEndsAt', null,
      'willRenew', (sub.source = 'payment' and sub.will_renew),
      'billingSource', source_label,
      'status', status_label,
      'currentPeriodEnd', sub.current_period_end,
      'source', source_label
    );
  end if;

  if now() < free_ends then
    base := coalesce(free_row.book_limit, 5);
    return jsonb_build_object(
      'id', 'free',
      'name', coalesce(free_row.name, 'Free'),
      'canShare', coalesce(free_row.can_share, true),
      'bookLimit', base,
      'baseLimit', base,
      'extraSlots', extra,
      'planStatus', 'active',
      'readOnly', false,
      'accessEndsAt', free_ends,
      'retentionEndsAt', null,
      'willRenew', false,
      'billingSource', 'default',
      'status', 'active',
      'currentPeriodEnd', free_ends,
      'source', 'default'
    );
  end if;

  -- Read-Only Mode: Free period over and no active Premium.
  if had_premium then
    base := coalesce(premium_row.book_limit, 100);
    ends := greatest(free_ends, coalesce(sub.current_period_end, free_ends));
  else
    base := coalesce(free_row.book_limit, 5);
    ends := free_ends;
    source_label := 'default';
  end if;
  return jsonb_build_object(
    'id', case when had_premium then 'premium' else 'free' end,
    'name', case when had_premium then coalesce(premium_row.name, 'Bookload Premium') else coalesce(free_row.name, 'Free') end,
    'canShare', false,
    'bookLimit', base,
    'baseLimit', base,
    'extraSlots', extra,
    'planStatus', 'expired',
    'readOnly', true,
    'accessEndsAt', ends,
    'retentionEndsAt', ends + interval '1 year',
    'willRenew', false,
    'billingSource', source_label,
    'status', 'expired',
    'currentPeriodEnd', ends,
    'source', source_label
  );
end
$$;
revoke all on function public.plan_for_user(uuid) from public, anon, authenticated;
grant execute on function public.plan_for_user(uuid) to service_role;

-- Unchanged body; re-declared so this section is self-contained.
create or replace function public.my_plan()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  return public.plan_for_user(auth.uid());
end
$$;
revoke all on function public.my_plan() from public, anon;
grant execute on function public.my_plan() to authenticated;

-- The demo self-upgrade is gone: plans are only bought in the app stores
-- (billing_* below) or granted by an admin.
drop function if exists public.set_my_plan(text);
