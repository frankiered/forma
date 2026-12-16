-- The job queue, as seen by the edge function `retrieve` and by the optional worker on a computer.
--
-- Both call these functions through rpc() with the service role. Nobody else may. They hand out a page address and a lease,
-- never the owner's id, and they take back a result or a reason. Turning a result into a product is the API's work.
--
--   claim_job(p_job, p_worker, p_lease_seconds)               -> null, or { id, kind, url, store, payload, attempt, lease, leaseUntil }
--   claim_browser_job(p_worker, p_lease_seconds)              -> the same, for the next page that needs a real browser
--   heartbeat_job(p_job, p_lease, p_message, p_lease_seconds) -> false when the work should stop: cancelled, or the lease is lost
--   complete_job(p_job, p_lease, p_result)                    -> false when nobody is waiting for it any more
--   fail_job(p_job, p_lease, p_code, p_message, p_retry_after_seconds) -> the new status, or null when the lease is lost
--
-- p_result for import and refresh is { product: ParsedProduct, chosen: { colour, size } | null }.
--   `chosen` comes from the adapter's chosen(new URL(payload.sharedUrl), product).
-- p_result for search is { products: ParsedProduct[], unverified: [{ url, title, reason }], messages: string[] }. The products are the
--   pages that were really read. The API matches, scores and orders them, because only it knows the owner's tees.
-- payload for import and refresh is { fresh, light, sharedUrl }. For search it is { query, plan }, the first two arguments of discover().

create function app.job_for_worker(j app.jobs) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', j.id, 'kind', j.kind, 'url', j.url, 'store', j.store, 'payload', j.payload, 'attempt', j.attempts, 'lease', j.lease, 'leaseUntil', j.lease_until);
$$;

create function app.start_job(p_owner uuid, p_job uuid, p_worker text, p_lease_seconds integer) returns jsonb
language plpgsql set search_path = '' as $$
declare j app.jobs;
begin
  update app.jobs set
    status = 'running', code = 'ok', attempts = attempts + 1, retry_at = null, lease = gen_random_uuid(),
    lease_until = now() + make_interval(secs => least(greatest(p_lease_seconds, 10), 600)), worker = left(p_worker, 80),
    message = case when url is null then 'Searching the stores' else 'Reading the page at ' || regexp_replace(substring(url from '^https?://([^/?#]+)'), '^www\.', '') end
  where owner_id = p_owner and id = p_job
  returning * into j;
  return app.job_for_worker(j);
end $$;

-- Takes one named job. Null means there is nothing to do: it is being worked on, finished, cancelled, or must wait.
create function public.claim_job(p_job uuid, p_worker text, p_lease_seconds integer default 60) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare j app.jobs;
begin
  select * into j from app.jobs where id = p_job for update skip locked;
  if not found then return null; end if;
  if not (
    (j.status in ('queued', 'waiting') and (j.retry_at is null or j.retry_at <= now()))
    or (j.status = 'running' and j.lease_until < now())
  ) then return null; end if;
  if j.attempts >= 3 then
    update app.jobs set status = 'failed', code = 'network', lease = null, lease_until = null, message = 'The page could not be read after three tries. Try again later, or share the page from your browser.'
    where owner_id = j.owner_id and id = j.id;
    return null;
  end if;
  -- One owner never has more than three pages being read at once.
  perform pg_advisory_xact_lock(hashtextextended('jobs:' || j.owner_id, 0));
  if (select count(*) from app.jobs o where o.owner_id = j.owner_id and o.id <> j.id and o.status = 'running' and o.lease_until >= now()) >= 3 then return null; end if;
  return app.start_job(j.owner_id, j.id, p_worker, p_lease_seconds);
end $$;

-- For a computer with a real browser. It takes pages that already ended as needs_page, so nobody waits for a computer that is off.
create function public.claim_browser_job(p_worker text, p_lease_seconds integer default 120) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare j app.jobs;
begin
  select * into j from app.jobs o
  where o.browser_ok and o.attempts < 3 and o.created_at > now() - interval '1 day'
    and ((o.status = 'failed' and o.code = 'needs_page') or (o.status = 'running' and o.lease_until < now()))
    -- A newer job for the same page has taken over.
    and not exists (select 1 from app.jobs n where n.owner_id = o.owner_id and n.dedupe_key = o.dedupe_key and n.seq > o.seq)
    -- One page at a time for each owner.
    and not exists (select 1 from app.jobs r where r.owner_id = o.owner_id and r.id <> o.id and r.browser_ok and r.status = 'running' and r.lease_until >= now())
  order by o.seq limit 1 for update skip locked;
  if not found then return null; end if;
  return app.start_job(j.owner_id, j.id, p_worker, p_lease_seconds);
end $$;

create function public.heartbeat_job(p_job uuid, p_lease uuid, p_message text default null, p_lease_seconds integer default 60) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update app.jobs set lease_until = now() + make_interval(secs => least(greatest(p_lease_seconds, 10), 600)), message = coalesce(left(p_message, 300), message)
  where id = p_job and lease = p_lease and status = 'running';
  return found;
end $$;

create function public.complete_job(p_job uuid, p_lease uuid, p_result jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_result is null or jsonb_typeof(p_result) <> 'object' or length(p_result::text) > 4000000 then raise exception 'The result is missing or too large.'; end if;
  update app.jobs set status = 'done', code = 'ok', message = case when kind = 'search' then 'Search finished' else 'Read' end, result = p_result, lease = null, lease_until = null, retry_at = null
  where id = p_job and lease = p_lease and status = 'running';
  return found;
end $$;

-- A refusal ends the job. A shop that asks for fewer requests makes it wait. One broken connection is tried once more.
create function public.fail_job(p_job uuid, p_lease uuid, p_code text, p_message text, p_retry_after_seconds integer default null) returns text
language plpgsql security definer set search_path = '' as $$
declare s text;
begin
  update app.jobs set
    status = case when p_code = 'rate_limited' and attempts < 3 then 'waiting' when p_code in ('network', 'failed') and attempts < 2 then 'queued' else 'failed' end,
    code = case when p_code in ('needs_page', 'blocked', 'robots', 'not_a_product', 'not_found', 'rate_limited', 'network', 'paused') then p_code else 'failed' end,
    message = left(coalesce(nullif(p_message, ''), 'The page could not be read.'), 300),
    retry_at = case when p_code = 'rate_limited' and attempts < 3 then now() + make_interval(secs => least(greatest(coalesce(p_retry_after_seconds, 600), 60), 3600)) end,
    lease = null, lease_until = null, asked_at = null
  where id = p_job and lease = p_lease and status = 'running'
  returning status into s;
  return s;
end $$;

-- Supabase lets `anon` and `authenticated` run new functions in `public` unless told otherwise.
revoke all on function app.job_for_worker(app.jobs), app.start_job(uuid, uuid, text, integer) from public;
revoke all on function public.claim_job(uuid, text, integer), public.claim_browser_job(text, integer), public.heartbeat_job(uuid, uuid, text, integer),
  public.complete_job(uuid, uuid, jsonb), public.fail_job(uuid, uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.claim_job(uuid, text, integer), public.claim_browser_job(text, integer), public.heartbeat_job(uuid, uuid, text, integer),
  public.complete_job(uuid, uuid, jsonb), public.fail_job(uuid, uuid, text, text, integer) to service_role;
