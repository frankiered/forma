-- What the stores sell, the same for everyone. A search reads this and does not have to visit the stores while a person waits.
-- It knows nothing about people: no owner, no searches, no clicks. Signed-in people read it, and only the page reader writes it.
create schema shops;
revoke all on schema shops from public;

-- One store's list of one garment, and when it was read. `tried_at` without `read_at` means that it never worked.
create table shops.lists (
  store text not null, garment text not null, pieces integer not null default 0, message text not null default '',
  tried_at timestamptz not null default now(), read_at timestamptz, primary key (store, garment)
);
-- `piece` is what the list said. `page` is the whole product, once somebody had its own page read, with the measurements that only stand there.
create table shops.pieces (
  url text primary key, store text not null, garment text not null, place integer not null,
  words text not null, colours text not null default '', price numeric, currency text not null default '',
  piece jsonb not null, seen_at timestamptz not null default now(), page jsonb, page_at timestamptz
);
create index pieces_by_garment on shops.pieces (garment, place);
create index pieces_by_list on shops.pieces (store, garment);

alter table shops.lists enable row level security;
alter table shops.pieces enable row level security;
create policy signed_in_people_read on shops.lists for select to authenticated using ((select app.session_live()));
create policy signed_in_people_read on shops.pieces for select to authenticated using ((select app.session_live()));
grant usage on schema shops to authenticated;
grant select on shops.lists, shops.pieces to authenticated;

-- Replaces one list. Null means that the store could not be read: what is known stays, and the reason is kept.
-- An empty answer also changes nothing, because a shop that is being rebuilt looks the same as one that sells nothing.
create function public.save_list(p_store text, p_garment text, p_pieces jsonb, p_message text default '') returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer := 0;
begin
  if p_store !~ '^[a-z0-9]{2,40}$' or p_garment !~ '^[a-z]{2,20}$' then raise exception 'That is not a list.'; end if;
  if p_pieces is not null and (jsonb_typeof(p_pieces) <> 'array' or jsonb_array_length(p_pieces) > 300 or length(p_pieces::text) > 4000000) then raise exception 'The list is missing or too large.'; end if;
  if p_pieces is not null and jsonb_array_length(p_pieces) > 0 then
    insert into shops.pieces (url, store, garment, place, words, colours, price, currency, piece, seen_at)
    select distinct on (x.url) x.url, p_store, p_garment, x.place, left(x.words, 1500), left(coalesce(x.colours, ''), 600), x.price, left(coalesce(x.currency, ''), 3), x.piece, now()
    from jsonb_to_recordset(p_pieces) as x(url text, place integer, words text, colours text, price numeric, currency text, piece jsonb)
    where x.url like 'https://%' and length(x.url) <= 2000 and x.piece is not null order by x.url, x.place
    on conflict (url) do update set store = excluded.store, garment = excluded.garment, place = excluded.place, words = excluded.words, colours = excluded.colours,
      price = excluded.price, currency = excluded.currency, piece = excluded.piece, seen_at = excluded.seen_at;
    get diagnostics n = row_count;
    -- `now()` is the same during the whole call, so this is what the list no longer holds.
    delete from shops.pieces where store = p_store and garment = p_garment and seen_at < now();
  end if;
  insert into shops.lists (store, garment, pieces, message, tried_at, read_at)
  values (p_store, p_garment, n, left(coalesce(p_message, ''), 300), now(), case when p_pieces is not null then now() end)
  on conflict (store, garment) do update set pieces = case when n > 0 then n else shops.lists.pieces end, message = excluded.message, tried_at = now(), read_at = coalesce(excluded.read_at, shops.lists.read_at);
  return n;
end $$;

-- Keeps the whole product beside its line in the list. Null means that the page was tried and gave nothing, so it is not tried again at once.
create function public.save_page(p_url text, p_page jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_page is not null and (jsonb_typeof(p_page) <> 'object' or length(p_page::text) > 400000) then raise exception 'The page is too large.'; end if;
  update shops.pieces set page = coalesce(p_page, page), page_at = now() where url = p_url;
  return found;
end $$;

-- The lists that were read or tried lately, for the daily round.
create function public.recent_lists(p_garment text, p_hours integer) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(store), '{}') from shops.lists where garment = p_garment and (read_at > now() - make_interval(hours => p_hours) or tried_at > now() - interval '1 hour')
$$;

revoke all on function public.save_list(text, text, jsonb, text), public.save_page(text, jsonb), public.recent_lists(text, integer) from public, anon, authenticated;
grant execute on function public.save_list(text, text, jsonb, text), public.save_page(text, jsonb), public.recent_lists(text, integer) to service_role;
