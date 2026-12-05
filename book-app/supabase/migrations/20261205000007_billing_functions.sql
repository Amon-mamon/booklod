-- ---------------------------------------------------------------------------
-- Billing writes (service role only; called by the API after it has read
-- the user's purchases from the RevenueCat REST API). All idempotent.
-- ---------------------------------------------------------------------------

-- Applies the user's Premium subscription as RevenueCat reports it.
-- p_expires_at null = RevenueCat shows no subscription: a 'payment' row is
-- ended now (e.g. transferred to another account); admin grants are never
-- touched. An active admin grant is only replaced by a purchase that runs
-- longer than it.
drop function if exists public.billing_apply_subscription(uuid, timestamptz, boolean, text, text);
create or replace function public.billing_apply_subscription(
  p_user_id uuid,
  p_expires_at timestamptz,
  p_will_renew boolean,
  p_store text,
  p_status text,
  p_is_sandbox boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing public.subscriptions%rowtype;
  has_existing boolean;
  store_value text := case when p_store in ('app_store', 'play_store') then p_store else null end;
begin
  if auth.uid() is not null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_user_id is null then
    raise exception 'A user id is required' using errcode = '22023';
  end if;
  if p_status is null or p_status not in ('active', 'canceled', 'past_due') then
    raise exception 'Invalid subscription status' using errcode = '22023';
  end if;

  -- Serialise with publish_my_shelf and other syncs for this user.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));
  select * into existing from public.subscriptions where user_id = p_user_id for update;
  has_existing := found;

  if p_expires_at is null then
    if has_existing and existing.source = 'payment'
       and (existing.current_period_end is null or existing.current_period_end > now() or existing.will_renew) then
      update public.subscriptions
      set current_period_end = least(coalesce(current_period_end, now()), now()),
          will_renew = false,
          status = 'canceled',
          updated_at = now()
      where user_id = p_user_id;
    end if;
    return;
  end if;

  if has_existing and existing.source = 'admin' and existing.plan_id = 'premium'
     and (existing.current_period_end is null or existing.current_period_end >= p_expires_at) then
    return;
  end if;

  insert into public.subscriptions
    (user_id, plan_id, status, current_period_end, source, store, will_renew, is_sandbox, note, updated_by, updated_at)
  values
    (p_user_id, 'premium', p_status, p_expires_at, 'payment', store_value, coalesce(p_will_renew, false),
     coalesce(p_is_sandbox, false), '', null, now())
  on conflict (user_id) do update
  set plan_id = 'premium',
      status = excluded.status,
      current_period_end = excluded.current_period_end,
      source = 'payment',
      store = excluded.store,
      will_renew = excluded.will_renew,
      is_sandbox = excluded.is_sandbox,
      updated_by = null,
      updated_at = now();
end
$$;
revoke all on function public.billing_apply_subscription(uuid, timestamptz, boolean, text, text, boolean) from public, anon, authenticated;
grant execute on function public.billing_apply_subscription(uuid, timestamptz, boolean, text, text, boolean) to service_role;

-- Records one slot pack purchase. The slot count comes from plans.slots via
-- the store product id, never from the caller. Idempotent on transaction_id:
-- a replay does nothing, except that a refund date can be added (never removed).
-- A transaction already recorded for another user is left where it is.
-- Returns true when a new purchase was recorded.
-- The API decides whether a sandbox pack may be recorded (tester allowlist).
drop function if exists public.billing_record_purchase(uuid, text, text, text, timestamptz, timestamptz);
create or replace function public.billing_record_purchase(
  p_user_id uuid,
  p_transaction_id text,
  p_store_product_id text,
  p_store text,
  p_purchased_at timestamptz,
  p_refunded_at timestamptz,
  p_is_sandbox boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  pack public.plans%rowtype;
  inserted_id uuid;
begin
  if auth.uid() is not null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_user_id is null or p_transaction_id is null or p_transaction_id !~ '^[A-Za-z0-9._:-]{1,200}$' then
    raise exception 'Invalid purchase' using errcode = '22023';
  end if;

  select * into pack
  from public.plans
  where store_product_id = split_part(p_store_product_id, ':', 1)
    and kind = 'addon'
    and slots is not null;
  if not found then
    raise exception 'Unknown slot pack' using errcode = '22023';
  end if;

  insert into public.store_purchases (user_id, plan_id, slots, store, transaction_id, purchased_at, refunded_at, is_sandbox)
  values (
    p_user_id,
    pack.id,
    pack.slots,
    case when p_store in ('app_store', 'play_store') then p_store else null end,
    p_transaction_id,
    p_purchased_at,
    p_refunded_at,
    coalesce(p_is_sandbox, false)
  )
  on conflict (transaction_id) do nothing
  returning id into inserted_id;

  if inserted_id is null and p_refunded_at is not null then
    update public.store_purchases
    set refunded_at = p_refunded_at
    where transaction_id = p_transaction_id
      and user_id = p_user_id
      and refunded_at is null;
  end if;
  return inserted_id is not null;
end
$$;
revoke all on function public.billing_record_purchase(uuid, text, text, text, timestamptz, timestamptz, boolean) from public, anon, authenticated;
grant execute on function public.billing_record_purchase(uuid, text, text, text, timestamptz, timestamptz, boolean) to service_role;

-- Marks a slot pack refunded (RevenueCat CANCELLATION webhook). Idempotent.
-- Returns true when a purchase was newly marked.
create or replace function public.billing_mark_refunded(p_transaction_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed integer;
begin
  if auth.uid() is not null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.store_purchases
  set refunded_at = now()
  where transaction_id = p_transaction_id
    and refunded_at is null;
  get diagnostics changed = row_count;
  return changed > 0;
end
$$;
revoke all on function public.billing_mark_refunded(text) from public, anon, authenticated;
grant execute on function public.billing_mark_refunded(text) to service_role;
