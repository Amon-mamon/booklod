-- ---------------------------------------------------------------------------
-- User reports (bug reports, ideas, other). Written and read only by the API
-- with the service role: POST /reports for signed-in users, /admin/reports for
-- admins. Deleting an account deletes its reports. Re-runnable.
-- The limits match parseReport in lib/api/validation.ts.
-- ---------------------------------------------------------------------------
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('bug', 'idea', 'other')),
  message text not null check (char_length(message) between 10 and 2000),
  platform text not null check (platform in ('web', 'ios', 'android')),
  app_version text check (char_length(app_version) between 1 and 40),
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  constraint reports_resolved_at_check check ((status = 'resolved') = (resolved_at is not null))
);
create index if not exists reports_user_id_idx on public.reports (user_id);
-- Admin list, newest first: one status, and all.
create index if not exists reports_status_created_at_idx on public.reports (status, created_at desc, id desc);
create index if not exists reports_created_at_idx on public.reports (created_at desc, id desc);

-- No policies on purpose: RLS denies everyone except the service role.
alter table public.reports enable row level security;
revoke all on public.reports from public, anon, authenticated;
grant select, insert, update, delete on public.reports to service_role;

-- One report as the API returns it (AdminReport). The email and name are read
-- from auth.users and profiles each time, never copied into reports.
create or replace function public.admin_report_json(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', r.id,
    'kind', r.kind,
    'message', r.message,
    'platform', r.platform,
    'appVersion', r.app_version,
    'status', r.status,
    'createdAt', r.created_at,
    'resolvedAt', r.resolved_at,
    'user', jsonb_build_object(
      'id', r.user_id,
      'email', nullif(u.email::text, ''),
      -- Users can write their own profile row, so cap the name: it repeats in every report.
      'name', nullif(left(p.data->>'name', 100), '')
    )
  )
  from public.reports r
  left join auth.users u on u.id = r.user_id
  left join public.profiles p on p.id = r.user_id
  where r.id = p_id;
$$;
revoke all on function public.admin_report_json(uuid) from public, anon, authenticated;
grant execute on function public.admin_report_json(uuid) to service_role;

-- { reports, total, openCount }. p_status: 'open', 'resolved' or 'all'.
-- Returns one object, so the counts are right even when the page is empty.
create or replace function public.admin_list_reports(p_status text, p_limit integer, p_offset integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return jsonb_build_object(
    'reports', (
      select coalesce(
        jsonb_agg(public.admin_report_json(page.id) order by page.created_at desc, page.id desc),
        '[]'::jsonb
      )
      from (
        select r.id, r.created_at
        from public.reports r
        where p_status = 'all' or r.status = p_status
        order by r.created_at desc, r.id desc
        limit least(greatest(coalesce(p_limit, 50), 1), 200)
        offset greatest(coalesce(p_offset, 0), 0)
      ) page
    ),
    'total', (select count(*) from public.reports r where p_status = 'all' or r.status = p_status),
    'openCount', (select count(*) from public.reports r where r.status = 'open')
  );
end
$$;
revoke all on function public.admin_list_reports(text, integer, integer) from public, anon, authenticated;
grant execute on function public.admin_list_reports(text, integer, integer) to service_role;

-- Resolves or reopens a report. Resolving it again keeps the first resolved_at,
-- so retries change nothing. Returns the report, or null for an unknown id.
create or replace function public.admin_set_report_status(p_id uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.reports r
  set status = p_status,
      resolved_at = case when p_status = 'resolved' then coalesce(r.resolved_at, now()) end
  where r.id = p_id;
  return public.admin_report_json(p_id);
end
$$;
revoke all on function public.admin_set_report_status(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_set_report_status(uuid, text) to service_role;
