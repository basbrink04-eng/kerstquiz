-- Drankregel bij de tussenstand en een schakelaar voor de voorleesstem.
alter table quiz.games add column drank boolean not null default true, add column stem boolean not null default true;

-- Onderste drie drinken, bovenste drie delen uit. Bij minder dan zes spelers hooguit de helft.
-- Gelijke scores worden gelijk behandeld; wie onderaan staat, drinkt, ook als dat gedeeld derde is.
create function quiz.drank(g uuid) returns table (player_id uuid, wat text)
language sql stable security definer set search_path = '' as $$
  select t.player_id, case when low <= k then 'drinkt' when t.rank <= k then 'deelt' end
  from (select x.player_id, x.rank, rank() over (order by x.total) low, least(3, count(*) over () / 2) k from quiz.totals(g) x) t
  join quiz.games ga on ga.id = g
  where ga.drank and ga.phase = 'stand'
    and (select count(*) from quiz.rounds r join quiz.rounds nu on nu.id = ga.round_id
         where r.quiz_id = ga.quiz_id and r.sort <= nu.sort and exists (select 1 from quiz.questions q where q.round_id = r.id)) <= 3
$$;
revoke execute on function quiz.drank(uuid) from public, anon, authenticated;

-- Past bestaande functies op één plek aan; stopt als die plek niet precies één keer voorkomt.
create function pg_temp.pas_aan(f regprocedure, oud text, nieuw text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(f);
begin
  if (length(d) - length(replace(d, oud, ''))) <> length(oud) then raise exception 'Niet precies één keer gevonden in %: %', f, oud; end if;
  execute replace(d, oud, nieuw);
end $$;

select pg_temp.pas_aan('quiz.public_state(quiz.games)', $a$'version', ga.version,$a$, $b$'version', ga.version, 'drank', ga.drank, 'stem', ga.stem,$b$);
select pg_temp.pas_aan('quiz.public_state(quiz.games)', $a$'audio', q.audio,$a$, $b$'audio', case when ga.stem then q.audio end,$b$);
select pg_temp.pas_aan('quiz.public_state(quiz.games)', $a$'rank', rank, 'prev'$a$, $b$'rank', rank, 'drank', (select d.wat from quiz.drank(ga.id) d where d.player_id = z.player_id), 'prev'$b$);
select pg_temp.pas_aan('public.quiz_speler(uuid)', $a$'round', t.round_points,$a$, $b$'round', t.round_points, 'drank', (select d.wat from quiz.drank(ga.id) d where d.player_id = p.id),$b$);
select pg_temp.pas_aan('public.regie_actie(uuid,text,uuid,integer)', $a$    when 'opnieuw' then$a$, $b$    when 'drank' then update quiz.games set drank = not drank, version = version + 1 where id = ga.id;
    when 'stem' then update quiz.games set stem = not stem, version = version + 1 where id = ga.id;
    when 'opnieuw' then$b$);
