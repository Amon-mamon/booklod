-- ---------------------------------------------------------------------------
-- The app's name is Booklod ("Bookload" in the 2026-12-05 files was a typo).
-- Fixes stored text, store product ids and messages inside functions.
-- Applied migrations are left as they were. Re-runnable; run it again if
-- 20261205000001_plans_v2_catalogue.sql is ever re-run.
-- ---------------------------------------------------------------------------
update public.plans
set name = replace(name, 'Bookload', 'Booklod'),
    description = replace(description, 'Bookload', 'Booklod'),
    features = replace(features::text, 'Bookload', 'Booklod')::jsonb,
    store_product_id = replace(store_product_id, 'bookload_', 'booklod_')
where concat_ws(' ', name, description, features::text, store_product_id) ilike '%bookload%';

update public.app_settings
set value = replace(value::text, 'Bookload', 'Booklod')::jsonb
where value::text like '%Bookload%';

-- Only the default owner name; a name the user typed is never changed.
update public.shared_shelves
set snapshot = jsonb_set(snapshot, '{ownerName}', '"A Booklod reader"'::jsonb)
where snapshot->>'ownerName' = 'A Bookload reader';

-- Re-create each function that mentions the old name, changing only that text.
-- "create or replace" keeps the function's owner and grants.
do $rename$
declare
  fn record;
begin
  for fn in
    select p.oid
    from pg_catalog.pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.prokind = 'f'
      and p.prosrc like '%Bookload%'
  loop
    execute replace(pg_catalog.pg_get_functiondef(fn.oid), 'Bookload', 'Booklod');
  end loop;
end
$rename$;
