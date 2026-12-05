-- ---------------------------------------------------------------------------
-- Admin listing: plan columns now come from plan_for_user (no 'starter'
-- fallback). status = planStatus, current_period_end = accessEndsAt.
-- ---------------------------------------------------------------------------
drop function if exists public.admin_list_users(text, integer, integer);
create function public.admin_list_users(p_search text, p_limit integer, p_offset integer)
returns table (
  id uuid,
  email text,
  name text,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  plan_id text,
  status text,
  current_period_end timestamptz,
  source text,
  is_admin boolean,
  book_count integer,
  book_limit integer,
  extra_slots integer,
  read_only boolean,
  total_count bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with page as (
    select
      u.id as user_id,
      u.email::text as user_email,
      coalesce(p.data->>'name', '') as user_name,
      u.created_at as user_created_at,
      u.last_sign_in_at as user_last_sign_in_at,
      count(*) over () as total
    from auth.users u
    left join public.profiles p on p.id = u.id
    where coalesce(p_search, '') = ''
       or u.email ilike '%' || p_search || '%'
       or (p.data->>'name') ilike '%' || p_search || '%'
    order by u.created_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200)
    offset greatest(coalesce(p_offset, 0), 0)
  )
  select
    pg.user_id,
    pg.user_email,
    pg.user_name,
    pg.user_created_at,
    pg.user_last_sign_in_at,
    coalesce(e.plan->>'id', 'free'),
    coalesce(e.plan->>'planStatus', 'expired'),
    (e.plan->>'accessEndsAt')::timestamptz,
    coalesce(e.plan->>'billingSource', 'default'),
    (a.user_id is not null),
    coalesce(jsonb_array_length(case when jsonb_typeof(l.books) = 'array' then l.books end), 0),
    (e.plan->>'bookLimit')::integer,
    coalesce((e.plan->>'extraSlots')::integer, 0),
    coalesce((e.plan->>'readOnly')::boolean, true),
    pg.total
  from page pg
  cross join lateral (select public.plan_for_user(pg.user_id) as plan) e
  left join public.admins a on a.user_id = pg.user_id
  left join public.libraries l on l.user_id = pg.user_id
  order by pg.user_created_at desc;
$$;
revoke all on function public.admin_list_users(text, integer, integer) from public, anon, authenticated;
grant execute on function public.admin_list_users(text, integer, integer) to service_role;
