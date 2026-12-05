-- ---------------------------------------------------------------------------
-- Admin listing (service role only; the API checks is_admin() first)
-- ---------------------------------------------------------------------------
-- Dropped first because the 2026-12-05 section changes its return columns
-- (create or replace can't change a return type), so the file stays re-runnable.
drop function if exists public.admin_list_users(text, integer, integer);
create or replace function public.admin_list_users(p_search text, p_limit integer, p_offset integer)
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
  total_count bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    u.id,
    u.email::text,
    coalesce(p.data->>'name', ''),
    u.created_at,
    u.last_sign_in_at,
    coalesce(s.plan_id, 'starter'),
    coalesce(s.status, 'active'),
    s.current_period_end,
    coalesce(s.source, 'default'),
    (a.user_id is not null),
    coalesce(jsonb_array_length(case when jsonb_typeof(l.books) = 'array' then l.books end), 0),
    count(*) over ()
  from auth.users u
  left join public.profiles p on p.id = u.id
  left join public.subscriptions s on s.user_id = u.id
  left join public.admins a on a.user_id = u.id
  left join public.libraries l on l.user_id = u.id
  where coalesce(p_search, '') = ''
     or u.email ilike '%' || p_search || '%'
     or (p.data->>'name') ilike '%' || p_search || '%'
  order by u.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200)
  offset greatest(coalesce(p_offset, 0), 0);
$$;
revoke all on function public.admin_list_users(text, integer, integer) from public, anon, authenticated;
grant execute on function public.admin_list_users(text, integer, integer) to service_role;

-- Bootstrap the first admin (run once in the SQL editor, with your email):
--   insert into public.admins (user_id)
--   select id from auth.users where email = 'you@example.com';
