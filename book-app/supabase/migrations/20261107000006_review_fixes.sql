-- ---------------------------------------------------------------------------
-- Review fixes (2026-11-07)
-- ---------------------------------------------------------------------------
-- A shelf is only visible while its owner's effective plan includes sharing,
-- so it disappears automatically when a subscription expires.
create or replace function public.get_shared_shelf(share_code text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select s.snapshot
  from public.shared_shelves s
  where share_code ~ '^[A-Fa-f0-9]{32}$'
    and s.code = upper(share_code)
    and coalesce((public.plan_for_user(s.owner_id)->>'canShare')::boolean, false)
  limit 1;
$$;
revoke all on function public.get_shared_shelf(text) from public;
grant execute on function public.get_shared_shelf(text) to anon, authenticated;
