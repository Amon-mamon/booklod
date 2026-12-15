-- ---------------------------------------------------------------------------
-- Uploaded images move out of the database into Supabase Storage.
--   book-covers     covers uploaded for books (libraries.books[].coverUrl)
--   profile-photos  profile photos (profiles.data.photoUrl)
-- Objects are named {user_id}/{random uuid}.{jpg|png|webp}.
--
-- Access: both buckets are public, so anyone with an object's URL can read
-- it (same as the Open Library cover URLs). There are deliberately NO
-- policies on storage.objects for these buckets: clients can't upload,
-- change, delete or list anything. Only the API writes, with the service
-- role (lib/api/services/storage.ts), and it deletes through the Storage
-- API (deleting rows from storage.objects would leave the files behind).
--
-- The functions below are for the API's maintenance routes and are callable
-- by the service role only. Re-runnable.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('book-covers', 'book-covers', true, 1048576, array['image/jpeg', 'image/png', 'image/webp']),
  ('profile-photos', 'profile-photos', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Every Storage URL saved in a library or profile, with the row's owner, as
-- one jsonb array of [bucket, owner_id, url]. One value instead of rows, so
-- PostgREST's row cap can never cut the list short (a short list would make
-- used images look unused). Used by POST /api/v1/automation/storage-cleanup.
drop function if exists public.storage_image_refs();
create or replace function public.storage_image_refs()
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_array(r.bucket, r.owner_id, r.url)), '[]'::jsonb)
  from (
    select 'book-covers'::text as bucket, l.user_id as owner_id, e.book->>'coverUrl' as url
    from public.libraries l
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(l.books) = 'array' then l.books else '[]'::jsonb end
    ) as e(book)
    where jsonb_typeof(e.book) = 'object'
      and e.book->>'coverUrl' like '%/storage/v1/object/public/book-covers/%'
    union
    select 'profile-photos'::text, p.id, p.data->>'photoUrl'
    from public.profiles p
    where p.data->>'photoUrl' like '%/storage/v1/object/public/profile-photos/%'
  ) r;
$$;
revoke all on function public.storage_image_refs() from public, anon, authenticated;
grant execute on function public.storage_image_refs() to service_role;

-- Users who still have a base64 cover or photo, in id order after p_after.
-- Used by POST /api/v1/automation/migrate-images (the one-off backfill).
create or replace function public.image_backfill_candidates(p_after uuid, p_limit integer)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with candidates as (
    select l.user_id as id
    from public.libraries l
    where jsonb_typeof(l.books) = 'array'
      and jsonb_path_exists(l.books, '$[*].coverUrl ? (@ starts with "data:")')
    union
    select p.id
    from public.profiles p
    where p.data->>'photoUrl' like 'data:%'
  ),
  pending as (
    select id from candidates where p_after is null or id > p_after
  )
  select jsonb_build_object(
    'users', coalesce(
      (select jsonb_agg(b.id order by b.id)
       from (select id from pending order by id limit least(greatest(coalesce(p_limit, 1), 1), 100)) b),
      '[]'::jsonb),
    'remaining', (select count(*) from pending)
  );
$$;
revoke all on function public.image_backfill_candidates(uuid, integer) from public, anon, authenticated;
grant execute on function public.image_backfill_candidates(uuid, integer) to service_role;

-- Compare-and-set of one profile's photoUrl, so the backfill never overwrites
-- a photo the user changed in the meantime. Only the photoUrl key changes.
create or replace function public.replace_profile_photo(p_user_id uuid, p_old text, p_new text)
returns boolean
language sql
volatile
set search_path = ''
as $$
  with updated as (
    update public.profiles
    set data = jsonb_set(data, '{photoUrl}', to_jsonb(p_new))
    where id = p_user_id
      and data->>'photoUrl' = p_old
    returning 1
  )
  select exists (select 1 from updated);
$$;
revoke all on function public.replace_profile_photo(uuid, text, text) from public, anon, authenticated;
grant execute on function public.replace_profile_photo(uuid, text, text) to service_role;

-- PATCH /me writes only the keys it changes (data || p_changes), so a
-- name-only save can't bring back a photoUrl another request just replaced
-- (and whose file was deleted). With p_check_photo, the write only happens
-- while photoUrl still equals p_expected_photo (missing counts as ''), so the
-- API knows exactly which photo it replaced before deleting its file.
-- Returns false when nothing was written.
create or replace function public.merge_profile_data(
  p_user_id uuid,
  p_changes jsonb,
  p_check_photo boolean,
  p_expected_photo text
)
returns boolean
language sql
volatile
set search_path = ''
as $$
  with updated as (
    update public.profiles
    set data = coalesce(data, '{}'::jsonb) || p_changes
    where id = p_user_id
      and jsonb_typeof(p_changes) = 'object'
      and (not coalesce(p_check_photo, false)
           or coalesce(data->>'photoUrl', '') = coalesce(p_expected_photo, ''))
    returning 1
  )
  select exists (select 1 from updated);
$$;
revoke all on function public.merge_profile_data(uuid, jsonb, boolean, text) from public, anon, authenticated;
grant execute on function public.merge_profile_data(uuid, jsonb, boolean, text) to service_role;
