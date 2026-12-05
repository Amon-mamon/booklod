-- ---------------------------------------------------------------------------
-- API rate limits, shared across server instances (service role only)
-- ---------------------------------------------------------------------------
create unlogged table if not exists public.rate_limits (
  key text primary key,
  count integer not null,
  reset_at timestamptz not null
);
alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from public, anon, authenticated;

-- Counts one request. Returns 0 if allowed, otherwise the seconds to wait.
create or replace function public.rate_limit_hit(p_key text, p_limit integer, p_window_ms integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  hits integer;
  resets timestamptz;
begin
  insert into public.rate_limits as r (key, count, reset_at)
  values (p_key, 1, now() + p_window_ms * interval '1 millisecond')
  on conflict (key) do update
  set count = case when r.reset_at <= now() then 1 else r.count + 1 end,
      reset_at = case when r.reset_at <= now() then excluded.reset_at else r.reset_at end
  returning r.count, r.reset_at into hits, resets;

  -- Occasional cleanup so expired keys don't pile up.
  if random() < 0.01 then
    delete from public.rate_limits where reset_at < now() - interval '1 hour';
  end if;

  if hits <= p_limit then
    return 0;
  end if;
  return greatest(1, ceil(extract(epoch from resets - now()))::integer);
end
$$;
revoke all on function public.rate_limit_hit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, integer, integer) to service_role;
