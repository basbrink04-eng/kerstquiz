-- Na elke ronde met een tussenstand wordt er gedronken en uitgedeeld, dus ook na ronde 4.
create or replace function quiz.drank(g uuid) returns table (player_id uuid, wat text)
language sql stable security definer set search_path = '' as $$
  select t.player_id, case when low <= k then 'drinkt' when t.rank <= k then 'deelt' end
  from (select x.player_id, x.rank, rank() over (order by x.total) low, least(3, count(*) over () / 2) k from quiz.totals(g) x) t
  join quiz.games ga on ga.id = g
  where ga.drank and ga.phase = 'stand'
$$;
