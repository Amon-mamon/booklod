-- ---------------------------------------------------------------------------
-- Afterword: book-centered community posts, comments and replies.
-- All reads and writes go through the API (service role), which checks the
-- signed-in user and ownership. The checks and trigger below are the backstop.
-- Re-runnable.
-- ---------------------------------------------------------------------------
create table if not exists public.afterword_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  body text not null,
  -- Every post is about one Open Library work.
  book_key text not null,
  book_title text not null,
  book_author text not null default '',
  -- Open Library cover id; the client builds the covers.openlibrary.org URL.
  book_cover_id bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint afterword_posts_body_length check (char_length(btrim(body)) between 1 and 4000),
  constraint afterword_posts_book_key_format check (book_key ~ '^/works/OL[0-9]+W$'),
  constraint afterword_posts_book_title_length check (char_length(btrim(book_title)) between 1 and 500),
  constraint afterword_posts_book_author_length check (char_length(book_author) <= 500),
  constraint afterword_posts_book_cover_id check (book_cover_id is null or book_cover_id > 0)
);

create index if not exists afterword_posts_feed_idx on public.afterword_posts (created_at desc, id desc);
create index if not exists afterword_posts_user_idx on public.afterword_posts (user_id);

create table if not exists public.afterword_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.afterword_posts (id) on delete cascade,
  -- null = comment on the post (level 1); set = reply to a level-1 comment (level 2).
  parent_id uuid references public.afterword_comments (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint afterword_comments_body_length check (char_length(btrim(body)) between 1 and 2000),
  constraint afterword_comments_not_self_parent check (parent_id is distinct from id)
);

create index if not exists afterword_comments_post_idx on public.afterword_comments (post_id, created_at);
create index if not exists afterword_comments_parent_idx on public.afterword_comments (parent_id);
create index if not exists afterword_comments_user_idx on public.afterword_comments (user_id);

-- Exactly two discussion levels: a reply must point at a level-1 comment on
-- the same post, and a comment can't be moved to another post or parent.
create or replace function public.afterword_comments_enforce_depth()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  parent record;
begin
  if tg_op = 'UPDATE' then
    if new.post_id is distinct from old.post_id or new.parent_id is distinct from old.parent_id then
      raise exception 'A comment can''t be moved to another post or comment'
        using errcode = '22023';
    end if;
    return new;
  end if;

  if new.parent_id is not null then
    select c.post_id, c.parent_id into parent
    from public.afterword_comments c
    where c.id = new.parent_id
    for share;

    if not found then
      raise exception 'The comment you''re replying to no longer exists'
        using errcode = '22023';
    end if;
    if parent.parent_id is not null then
      raise exception 'Replies can only respond to comments, not to other replies'
        using errcode = '22023';
    end if;
    if parent.post_id is distinct from new.post_id then
      raise exception 'A reply must belong to the same post as its comment'
        using errcode = '22023';
    end if;
  end if;
  return new;
end
$$;

drop trigger if exists afterword_comments_enforce_depth on public.afterword_comments;
create trigger afterword_comments_enforce_depth
  before insert or update on public.afterword_comments
  for each row execute function public.afterword_comments_enforce_depth();

alter table public.afterword_posts enable row level security;
alter table public.afterword_comments enable row level security;
-- No policies and no grants for clients: only the API (service role) touches
-- these tables. Grant the service role explicitly, since this project was
-- created without Supabase's default grants (see 20261205000009).
revoke all on public.afterword_posts from public, anon, authenticated;
revoke all on public.afterword_comments from public, anon, authenticated;
grant select, insert, update, delete on public.afterword_posts to service_role;
grant select, insert, update, delete on public.afterword_comments to service_role;
revoke all on function public.afterword_comments_enforce_depth() from public, anon, authenticated;
