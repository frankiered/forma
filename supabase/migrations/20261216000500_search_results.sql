-- Search results move from the job to the search, so the large raw result can be cleared as soon as it has been used.
-- `if not exists`, because an earlier copy of the first file may already have carried these columns.

-- What the job found, already matched and scored: { hits, unverified, messages }. Null until it is done.
-- A search outlives the job that ran it, which is cleared away after a while.
alter table app.searches add column if not exists live jsonb;

-- The product a job was meant to refresh. No foreign key: when that product is gone, a late result must not bring it back.
alter table app.jobs add column if not exists target_id uuid;

-- For the edge function: keeps what a search has found so far, so results appear one by one. It also works as a heartbeat.
--   progress_job(p_job, p_lease, p_result, p_message, p_lease_seconds) -> false when the work should stop
create function public.progress_job(p_job uuid, p_lease uuid, p_result jsonb, p_message text default null, p_lease_seconds integer default 60) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_result is null or jsonb_typeof(p_result) <> 'object' or length(p_result::text) > 4000000 then raise exception 'The result is missing or too large.'; end if;
  update app.jobs set result = p_result, message = coalesce(left(p_message, 300), message), lease_until = now() + make_interval(secs => least(greatest(p_lease_seconds, 10), 600))
  where id = p_job and lease = p_lease and status = 'running' and kind = 'search';
  return found;
end $$;
revoke all on function public.progress_job(uuid, uuid, jsonb, text, integer) from public, anon, authenticated;
grant execute on function public.progress_job(uuid, uuid, jsonb, text, integer) to service_role;
