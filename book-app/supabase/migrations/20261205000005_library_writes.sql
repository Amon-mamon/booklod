-- ---------------------------------------------------------------------------
-- Library writes. Read-Only Mode blocks every add, edit and delete
-- (SQLSTATE BKRO1 -> API read_only). The plan limit only blocks growth
-- (SQLSTATE BKLM1 -> API book_limit_reached), so users over it can still
-- edit and delete.
-- ---------------------------------------------------------------------------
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
  plan jsonb;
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

  plan := public.plan_for_user(p_user_id);
  if plan is null or coalesce((plan->>'readOnly')::boolean, true) then
    raise exception 'Your library is read-only. Get Bookload Premium in the Bookload app to edit it again.'
      using errcode = 'BKRO1';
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

  plan_limit := (plan->>'bookLimit')::integer;
  if plan_limit is not null and new_count > plan_limit then
    select jsonb_array_length(books) into old_count
    from public.libraries where user_id = p_user_id;
    if new_count > coalesce(old_count, 0) then
      raise exception 'You''ve reached your plan''s limit of % books.', plan_limit
        using errcode = 'BKLM1';
    end if;
  end if;

  -- Optimistic concurrency: returns null when the revision is stale.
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
revoke all on function public.save_library_snapshot(uuid, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.save_library_snapshot(uuid, bigint, jsonb) to service_role;
