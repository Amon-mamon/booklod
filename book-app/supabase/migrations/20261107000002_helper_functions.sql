-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- Effective plan for a user. Internal: clients use my_plan().
create or replace function public.plan_for_user(p_user_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with active_sub as (
    select s.*
    from public.subscriptions s
    where s.user_id = p_user_id
      and s.status = 'active'
      and (s.current_period_end is null or s.current_period_end > now())
  )
  select jsonb_build_object(
    'id', p.id,
    'name', p.name,
    'canShare', p.can_share,
    'bookLimit', p.book_limit,
    'status', 'active',
    'currentPeriodEnd', a.current_period_end,
    'source', coalesce(a.source, 'default')
  )
  from public.plans p
  left join active_sub a on a.plan_id = p.id
  where p.id = coalesce((select plan_id from active_sub), 'starter')
  limit 1;
$$;
revoke all on function public.plan_for_user(uuid) from public, anon, authenticated;
grant execute on function public.plan_for_user(uuid) to service_role;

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

-- Merges share state into a profile's JSON (creates the row if needed). Internal.
create or replace function public.set_profile_share_state(p_user_id uuid, p_enabled boolean, p_code text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.profiles (id, data)
  values (
    p_user_id,
    jsonb_strip_nulls(jsonb_build_object('shareEnabled', p_enabled, 'shareCode', p_code))
  )
  on conflict (id) do update
  set data = public.profiles.data
    || jsonb_strip_nulls(jsonb_build_object('shareEnabled', p_enabled, 'shareCode', p_code));
$$;
revoke all on function public.set_profile_share_state(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.set_profile_share_state(uuid, boolean, text) to service_role;

-- Demo self-upgrade/downgrade. Only plans marked self_service are allowed.
-- Everything else must come from an admin or a payment webhook.
create or replace function public.set_my_plan(p_plan_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  target public.plans%rowtype;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  -- Serialise plan changes and publishing for this user.
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));

  select * into target from public.plans where id = p_plan_id;
  if not found or not target.is_active then
    raise exception 'That plan is not available' using errcode = '22023';
  end if;
  if not target.self_service then
    raise exception 'That plan cannot be chosen from the app' using errcode = '42501';
  end if;

  insert into public.subscriptions (user_id, plan_id, status, current_period_end, source, updated_by, updated_at)
  values (uid, target.id, 'active', null, 'demo', uid, now())
  on conflict (user_id) do update
  set plan_id = excluded.plan_id,
      status = 'active',
      current_period_end = null,
      source = 'demo',
      updated_by = uid,
      updated_at = now();

  if not target.can_share then
    delete from public.shared_shelves where owner_id = uid;
    perform public.set_profile_share_state(uid, false, null);
  end if;

  return public.plan_for_user(uid);
end
$$;
revoke all on function public.set_my_plan(text) from public, anon;
grant execute on function public.set_my_plan(text) to authenticated;

-- Publishes (or refreshes) the caller's shelf. The plan check and the
-- snapshot are both done here, so clients cannot store arbitrary JSON.
-- The code comes from the caller's existing shelf row or is generated here;
-- the user-editable profiles.data.shareCode is never trusted.
create or replace function public.publish_my_shelf()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  share_code text;
  owner_name text;
  shelf_books jsonb;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  -- Serialise plan changes and publishing for this user.
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));
  if not coalesce((public.plan_for_user(uid)->>'canShare')::boolean, false) then
    raise exception 'Share Your Shelf is a Bookload Plus feature' using errcode = '42501';
  end if;

  select code into share_code from public.shared_shelves where owner_id = uid limit 1;
  if share_code is null then
    loop
      share_code := upper(replace(gen_random_uuid()::text, '-', ''));
      exit when not exists (select 1 from public.shared_shelves where code = share_code);
    end loop;
  end if;

  select left(coalesce(nullif(trim(data->>'name'), ''), 'A Bookload reader'), 100)
  into owner_name
  from public.profiles where id = uid;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'title', left(coalesce(e.book->>'title', ''), 500),
      'author', left(coalesce(e.book->>'author', ''), 500),
      'format', left(coalesce(e.book->>'format', ''), 20),
      'readingStatus', left(coalesce(e.book->>'readingStatus', ''), 20),
      'ownershipStatus', left(coalesce(e.book->>'ownershipStatus', ''), 20)
    ) order by e.ord), '[]'::jsonb)
  into shelf_books
  from public.libraries l
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(l.books) = 'array' then l.books else '[]'::jsonb end
  ) with ordinality as e(book, ord)
  where l.user_id = uid and e.ord <= 200;

  insert into public.shared_shelves (code, owner_id, snapshot, updated_at)
  values (
    share_code,
    uid,
    jsonb_build_object(
      'ownerName', coalesce(owner_name, 'A Bookload reader'),
      'updatedAt', (extract(epoch from now()) * 1000)::bigint,
      'books', coalesce(shelf_books, '[]'::jsonb)
    ),
    now()
  )
  on conflict (code) do update
  set snapshot = excluded.snapshot,
      updated_at = excluded.updated_at
  where public.shared_shelves.owner_id = uid;

  perform public.set_profile_share_state(uid, true, share_code);
  return share_code;
end
$$;
revoke all on function public.publish_my_shelf() from public, anon;
grant execute on function public.publish_my_shelf() to authenticated;

create or replace function public.unpublish_my_shelf()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  delete from public.shared_shelves where owner_id = uid;
  perform public.set_profile_share_state(uid, false, null);
end
$$;
revoke all on function public.unpublish_my_shelf() from public, anon;
grant execute on function public.unpublish_my_shelf() to authenticated;

-- Fix 3: hard caps on library size, plus the plan's book limit. The plan
-- limit only blocks growth, so users over it can still edit and delete.
create or replace function public.save_library_snapshot(
  p_user_id uuid,
  p_expected_revision bigint,
  p_books jsonb
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved_revision bigint;
  new_count integer;
  old_count integer;
  plan_limit integer;
begin
  -- Only the API calls this, with the service role (no auth.uid()) and the user
  -- id from the verified token. The check still guards against a future re-grant.
  if auth.uid() is not null and auth.uid() is distinct from p_user_id then
    raise exception 'Cannot save another user''s library'
      using errcode = '42501';
  end if;

  if jsonb_typeof(p_books) is distinct from 'array' then
    raise exception 'Library books must be a JSON array'
      using errcode = '22023';
  end if;

  new_count := jsonb_array_length(p_books);
  if new_count > 5000 then
    raise exception 'A library can hold at most 5000 books'
      using errcode = '22023';
  end if;
  if pg_column_size(p_books) > 25 * 1024 * 1024 then
    raise exception 'Your library is too large to save. Try removing some cover images.'
      using errcode = '22023';
  end if;

  plan_limit := (public.plan_for_user(p_user_id)->>'bookLimit')::integer;
  if plan_limit is not null and new_count > plan_limit then
    select jsonb_array_length(books) into old_count
    from public.libraries where user_id = p_user_id;
    if new_count > coalesce(old_count, 0) then
      raise exception 'Your plan allows up to % books. Upgrade to add more.', plan_limit
        using errcode = '22023';
    end if;
  end if;

  -- Optimistic concurrency: returns null when the revision is stale.
  -- (The previous INSERT ... SELECT ... WHERE p_expected_revision = 0 form
  -- never reached ON CONFLICT for revisions > 0, so every save after the
  -- first one was reported as a conflict.)
  if p_expected_revision = 0 then
    insert into public.libraries (user_id, books, revision)
    values (p_user_id, p_books, 1)
    on conflict (user_id) do update
    set books = excluded.books,
        revision = public.libraries.revision + 1
    where public.libraries.revision = 0
    returning revision into saved_revision;
  else
    update public.libraries
    set books = p_books,
        revision = revision + 1
    where user_id = p_user_id
      and revision = p_expected_revision
    returning revision into saved_revision;
  end if;

  return saved_revision;
end
$$;

-- Library writes go through the API only, so its validation can't be skipped.
revoke all on function public.save_library_snapshot(uuid, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.save_library_snapshot(uuid, bigint, jsonb) to service_role;
