-- ---------------------------------------------------------------------------
-- Sharing: canShare is false while read-only, so an expired account's shelf
-- disappears (get_shared_shelf) and can't be published.
-- ---------------------------------------------------------------------------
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

create or replace function public.publish_my_shelf()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  plan jsonb;
  share_code text;
  owner_name text;
  shelf_books jsonb;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  -- Serialise billing changes and publishing for this user.
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));
  plan := public.plan_for_user(uid);
  if plan is null or coalesce((plan->>'readOnly')::boolean, true) then
    raise exception 'Your library is read-only' using errcode = 'BKRO1';
  end if;
  if not coalesce((plan->>'canShare')::boolean, false) then
    raise exception 'Sharing is not included in your plan' using errcode = '42501';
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
