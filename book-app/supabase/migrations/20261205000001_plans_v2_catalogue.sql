-- ===========================================================================
-- Plans v2 + in-app purchases (2026-12-05)
-- Free (3 months from signup, 5 books) and Bookload Premium (yearly, 100
-- books + purchased slot packs), sold as App Store / Google Play in-app
-- purchases through RevenueCat. The server decides entitlements; see
-- docs/plans-and-billing.md. Re-runnable: run this whole section as one script.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Plans catalogue
-- ---------------------------------------------------------------------------
alter table public.plans add column if not exists slots integer;
alter table public.plans add column if not exists store_product_id text;

alter table public.plans drop constraint if exists plans_slots_check;
alter table public.plans add constraint plans_slots_check
  check (slots is null or (slots between 1 and 1000 and kind = 'addon'));
alter table public.plans drop constraint if exists plans_store_product_id_check;
alter table public.plans add constraint plans_store_product_id_check
  check (store_product_id is null or store_product_id ~ '^[a-z0-9_.]{1,100}$');
create unique index if not exists plans_store_product_id_key on public.plans (store_product_id);

-- Entitlement-defining columns are reset on every run; display columns
-- (name, description, price, features, order, active) keep admin edits.
insert into public.plans
  (id, name, description, price_cents, currency, billing_interval, book_limit, can_share, self_service,
   is_active, sort_order, kind, slots, store_product_id, features)
values
  ('free', 'Free', 'Try Bookload free for 3 months.', 0, 'PHP', 'one_time', 5, true, false,
   true, 0, 'plan', null, null,
   '["Up to 5 saved books","Saved to your Bookload account (cloud)","Save book-cover images","Track reading progress","Add personal notes and ratings","Share your library using available sharing features","Available on the web and mobile apps"]'::jsonb),
  ('premium', 'Bookload Premium', 'Up to 100 books, cloud backup and sync. Billed yearly.', 14900, 'PHP', 'year', 100, true, false,
   true, 10, 'plan', null, 'bookload_premium_yearly',
   '["Up to 100 saved books","Cloud storage and backup","Cross-device synchronization","Save book-cover images","Reading progress and history","Personal notes and ratings","Library sharing and all available reading features"]'::jsonb),
  ('slots_15', '+15 Book Slots', '+15 permanent book slots. Requires an active Premium subscription.', 4900, 'PHP', 'one_time', null, false, false,
   true, 20, 'addon', 15, 'bookload_slots_15',
   '["+15 permanent book slots","One-time purchase","Stackable: buy again anytime","Requires an active Premium subscription"]'::jsonb),
  ('slots_50', '+50 Book Slots', '+50 permanent book slots. Requires an active Premium subscription.', 9900, 'PHP', 'one_time', null, false, false,
   true, 21, 'addon', 50, 'bookload_slots_50',
   '["+50 permanent book slots","One-time purchase","Stackable: buy again anytime","Requires an active Premium subscription"]'::jsonb)
on conflict (id) do update
set kind = excluded.kind,
    currency = excluded.currency,
    billing_interval = excluded.billing_interval,
    book_limit = excluded.book_limit,
    can_share = excluded.can_share,
    self_service = false,
    slots = excluded.slots,
    store_product_id = excluded.store_product_id,
    updated_at = now();

-- Old plans and their subscriptions are test data (owner decision, 5 Dec 2026).
delete from public.subscriptions where plan_id in ('starter', 'plus', 'plus_yearly', 'capacity_pack');
delete from public.plans where id in ('starter', 'plus', 'plus_yearly', 'capacity_pack');

-- Nothing is self-service any more: plans are bought in the app stores.
update public.plans set self_service = false where self_service;

-- ---------------------------------------------------------------------------
-- Subscriptions: 'payment' rows come from RevenueCat, 'admin' rows are grants.
-- ---------------------------------------------------------------------------
alter table public.subscriptions add column if not exists store text;
alter table public.subscriptions add column if not exists will_renew boolean not null default true;
-- RevenueCat sandbox / TestFlight purchase. Sandbox subscriptions still grant
-- Premium (App Review tests against production; they expire within hours).
alter table public.subscriptions add column if not exists is_sandbox boolean not null default false;
alter table public.subscriptions drop constraint if exists subscriptions_store_check;
alter table public.subscriptions add constraint subscriptions_store_check
  check (store is null or store in ('app_store', 'play_store'));
