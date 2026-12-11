-- ---------------------------------------------------------------------------
-- Readers can report an Afterword post. It's a report (public.reports) with
-- kind 'post' and the post's id, so admins see it in the same list. Deleting
-- the post deletes its reports. Access is unchanged: service role only.
-- Re-runnable.
-- ---------------------------------------------------------------------------
alter table public.reports
  add column if not exists post_id uuid references public.afterword_posts (id) on delete cascade;

alter table public.reports drop constraint if exists reports_kind_check;
alter table public.reports
  add constraint reports_kind_check check (kind in ('bug', 'idea', 'other', 'post'));

alter table public.reports drop constraint if exists reports_post_id_check;
alter table public.reports
  add constraint reports_post_id_check check ((kind = 'post') = (post_id is not null));

-- One report per reader per post. Also the index for the foreign key.
create unique index if not exists reports_post_user_idx
  on public.reports (post_id, user_id) where post_id is not null;

-- Same as 20261207000002_reports.sql, plus the reported post.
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
    'post', case when ap.id is not null then
      jsonb_build_object(
        'id', ap.id,
        'bookTitle', ap.book_title,
        'body', ap.body,
        'authorName', nullif(left(author.data->>'name', 100), '')
      )
    end,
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
  left join public.afterword_posts ap on ap.id = r.post_id
  left join public.profiles author on author.id = ap.user_id
  where r.id = p_id;
$$;
revoke all on function public.admin_report_json(uuid) from public, anon, authenticated;
grant execute on function public.admin_report_json(uuid) to service_role;
