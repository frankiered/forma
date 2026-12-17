-- A store that suddenly lists far less than before does not empty the shelf. Only `save_list` changes, and only in what it deletes.
-- Replaces one list. Null means that the store could not be read: what is known stays, and the reason is kept.
-- An empty answer also changes nothing, because a shop that is being rebuilt looks the same as one that sells nothing.
create or replace function public.save_list(p_store text, p_garment text, p_pieces jsonb, p_message text default '') returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer := 0; known integer;
begin
  if p_store !~ '^[a-z0-9]{2,40}$' or p_garment !~ '^[a-z]{2,20}$' then raise exception 'That is not a list.'; end if;
  if p_pieces is not null and (jsonb_typeof(p_pieces) <> 'array' or jsonb_array_length(p_pieces) > 300 or length(p_pieces::text) > 4000000) then raise exception 'The list is missing or too large.'; end if;
  if p_pieces is not null and jsonb_array_length(p_pieces) > 0 then
    select count(*) into known from shops.pieces where store = p_store and garment = p_garment;
    insert into shops.pieces (url, store, garment, place, words, colours, price, currency, piece, seen_at)
    select distinct on (x.url) x.url, p_store, p_garment, x.place, left(x.words, 1500), left(coalesce(x.colours, ''), 600), x.price, left(coalesce(x.currency, ''), 3), x.piece, now()
    from jsonb_to_recordset(p_pieces) as x(url text, place integer, words text, colours text, price numeric, currency text, piece jsonb)
    where x.url like 'https://%' and length(x.url) <= 2000 and x.piece is not null order by x.url, x.place
    on conflict (url) do update set store = excluded.store, garment = excluded.garment, place = excluded.place, words = excluded.words, colours = excluded.colours,
      price = excluded.price, currency = excluded.currency, piece = excluded.piece, seen_at = excluded.seen_at;
    get diagnostics n = row_count;
    -- `now()` is the same during the whole call, so this is what the list no longer holds. Some stores now and then answer with a handful in place
    -- of a hundred. Then what is missing stays for a week, with the day it was last seen.
    delete from shops.pieces where store = p_store and garment = p_garment and seen_at < now() and (n * 3 >= known or seen_at < now() - interval '7 days');
  end if;
  insert into shops.lists (store, garment, pieces, message, tried_at, read_at)
  values (p_store, p_garment, n, left(coalesce(p_message, ''), 300), now(), case when p_pieces is not null then now() end)
  on conflict (store, garment) do update set pieces = case when n > 0 then n else shops.lists.pieces end, message = excluded.message, tried_at = now(), read_at = coalesce(excluded.read_at, shops.lists.read_at);
  return n;
end $$;
