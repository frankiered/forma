-- Some stores publish how a piece measures only on its own page. After the daily round over the lists, Forma opens a few of these pages each minute.
-- The next ones to open: never read before anything else, then the ones without any numbers, then the oldest. A page that gave nothing rests for a week.
create function public.next_pages(p_stores text[], p_each integer) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(url order by store, turn), '{}') from (
    select url, store, row_number() over (partition by store order by page_at is not null, piece -> 'chart' is not null, page_at, place, url) as turn
    from shops.pieces
    where store = any (p_stores[1:20]) and seen_at > now() - interval '3 days'
      and (page_at is null or page_at < now() - case when page is null then interval '7 days' else interval '30 days' end)
  ) p where turn <= least(greatest(p_each, 1), 8)
$$;
revoke all on function public.next_pages(text[], integer) from public, anon, authenticated;
grant execute on function public.next_pages(text[], integer) to service_role;
