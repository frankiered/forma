-- Who may touch what, what happens when a row changes, and the role the API connects as.

-- Sessions ------------------------------------------------------------------------------------------------------------
-- A token stays valid for up to an hour after signing out. This asks whether its session still exists, so signing out
-- counts at once. Works only where auth.sessions exists, which is real Supabase (the tests bring a small copy).
create function app.session_live() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.sessions s
    where s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid and s.user_id = auth.uid() and (s.not_after is null or s.not_after > now())
  );
$$;
revoke all on function app.session_live() from public;

-- Triggers ------------------------------------------------------------------------------------------------------------
create function app.touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.owner_id is distinct from old.owner_id then raise exception 'A record cannot change hands.'; end if;
  new.version := old.version + 1;
  new.created_at := old.created_at;
  new.updated_at := clock_timestamp();
  return new;
end $$;

create function app.refuse_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Predictions cannot be changed.';
end $$;

create function app.remember_deletion() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- While an account is being removed there is nobody left to remember this for.
  insert into app.deletions (owner_id, table_name, record_id)
  select old.owner_id, tg_table_name, old.id where exists (select 1 from auth.users u where u.id = old.owner_id)
  on conflict do nothing;
  return null;
end $$;

create function app.refuse_deleted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from app.deletions d where d.owner_id = new.owner_id and d.table_name = tg_table_name and d.record_id = new.id) then
    raise exception 'This record was deleted.' using errcode = 'FD001';
  end if;
  return new;
end $$;

-- Tells the owner's open screens that something changed, and nothing about what it says. They then ask the API.
-- realtime.send exists only on real Supabase (the tests bring a stand-in).
create function app.announce() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  if coalesce(current_setting('app.quiet', true), '') <> 'on' then
    perform realtime.send(jsonb_build_object('table', tg_table_name, 'id', r ->> 'id', 'version', (r ->> 'version')::integer), 'change', 'owner:' || (r ->> 'owner_id'), true);
  end if;
  return null;
end $$;

-- One message in place of thousands after a restore.
create function app.announce_all() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(jsonb_build_object('table', '*', 'id', null, 'version', 0), 'change', 'owner:' || auth.uid(), true);
end $$;
revoke all on function app.touch(), app.refuse_change(), app.remember_deletion(), app.refuse_deleted(), app.announce(), app.announce_all() from public;

do $$
declare t text;
begin
  for t in select table_name from information_schema.tables where table_schema = 'app' and table_type = 'BASE TABLE' loop
    execute format('alter table app.%I enable row level security', t);
    execute format('alter table app.%I force row level security', t);
    execute format('create policy owner_only on app.%I for all to authenticated
      using (owner_id = (select auth.uid()) and (select app.session_live())) with check (owner_id = (select auth.uid()) and (select app.session_live()))', t);
    if t = 'predictions' then
      execute format('create trigger a_refuse_change before update on app.%I for each row execute function app.refuse_change()', t);
    else
      execute format('create trigger a_touch before update on app.%I for each row execute function app.touch()', t);
    end if;
  end loop;

  foreach t in array array['body_snapshots', 'garments', 'wears', 'washes', 'photos', 'products', 'saved_items', 'outcomes', 'searches', 'ai_handoffs'] loop
    execute format('create trigger b_refuse_deleted before insert on app.%I for each row execute function app.refuse_deleted()', t);
    execute format('create trigger b_remember_deletion after delete on app.%I for each row execute function app.remember_deletion()', t);
  end loop;

  foreach t in array array['body_snapshots', 'garments', 'products', 'saved_items', 'outcomes', 'settings_versions', 'suggestion_decisions', 'preferences', 'searches'] loop
    execute format('create trigger c_announce after insert or update or delete on app.%I for each row execute function app.announce()', t);
  end loop;
end $$;
-- A heartbeat is not news.
create trigger c_announce after insert or delete on app.jobs for each row execute function app.announce();
create trigger c_announce_change after update on app.jobs for each row
  when ((old.status, old.code, old.message, old.product_id, old.retry_at, old.applied_at) is distinct from (new.status, new.code, new.message, new.product_id, new.retry_at, new.applied_at))
  execute function app.announce();

-- Grants. `anon` and `service_role` get nothing here: the first has no business with these tables, and the second only calls the job functions.
grant usage on schema app to authenticated;
grant select, insert, update, delete on all tables in schema app to authenticated;
revoke update on app.predictions from authenticated;
grant execute on function app.session_live(), app.announce_all() to authenticated;

-- Limits on signing in ------------------------------------------------------------------------------------------------
-- The only table without an owner, because it counts people who have not signed in. Nobody can read it. The buckets are hashes.
create schema guard;
revoke all on schema guard from public;
create table guard.attempts (bucket text primary key, starts_at timestamptz not null default now(), used integer not null default 1);
alter table guard.attempts enable row level security;
alter table guard.attempts force row level security;

-- Counts one attempt. Answers 0 when it is allowed, or the seconds to wait.
create function guard.count_attempt(p_bucket text, p_limit integer, p_seconds integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare a guard.attempts;
begin
  delete from guard.attempts where starts_at < now() - interval '1 day';
  insert into guard.attempts as x (bucket) values (p_bucket)
  on conflict (bucket) do update set
    used = case when x.starts_at < now() - make_interval(secs => p_seconds) then 1 else x.used + 1 end,
    starts_at = case when x.starts_at < now() - make_interval(secs => p_seconds) then now() else x.starts_at end
  returning * into a;
  return case when a.used <= p_limit then 0 else greatest(1, ceil(extract(epoch from a.starts_at + make_interval(secs => p_seconds) - now()))::integer) end;
end $$;
revoke all on function guard.count_attempt(text, integer, integer) from public;

-- The role the API connects as ----------------------------------------------------------------------------------------
-- It owns nothing and can read nothing. It may count sign-in attempts and may become `authenticated`, where row security applies.
-- It has no password yet, so nobody can connect with it. The lead sets one after this file has been applied:
--   alter role api_login with password '<long random password>';
-- and puts it in DATABASE_URL, with the user written as api_login.<project ref> and the pooler's transaction port, 6543.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'api_login') then
    create role api_login login noinherit nocreatedb nocreaterole;
  end if;
  -- From version 16 on, "has the rights of" and "may become" are separate. Only the second is wanted.
  if current_setting('server_version_num')::integer >= 160000 then
    execute 'grant authenticated to api_login with inherit false, set true';
  else
    execute 'grant authenticated to api_login';
  end if;
end $$;
alter role api_login set statement_timeout = '15s';
alter role api_login set idle_in_transaction_session_timeout = '30s';
grant usage on schema guard to api_login;
grant execute on function guard.count_attempt(text, integer, integer) to api_login;
