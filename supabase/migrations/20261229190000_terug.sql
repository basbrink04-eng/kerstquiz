-- Terug in de regie: eerdere schermen opnieuw bekijken. Het echte spel staat ondertussen stil en blijft onaangeroerd (games.nu).
create or replace function pg_temp.pas_aan(f regprocedure, oud text, nieuw text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(f);
begin
  if (length(d) - length(replace(d, oud, ''))) <> length(oud) then raise exception 'Niet precies één keer gevonden in %: %', f, oud; end if;
  execute replace(d, oud, nieuw);
end $$;

create table quiz.historie (
  id bigint generated always as identity primary key,
  game_id uuid not null references quiz.games on delete cascade,
  phase text not null, step int not null, round_id uuid, gq_id uuid,
  stand jsonb, -- de tussenstand zoals die toen op tv stond
  mij jsonb    -- per speler wat er toen op de telefoon stond
);
create index on quiz.historie (game_id, id);
alter table quiz.historie enable row level security;
revoke all on quiz.historie from public, anon, authenticated;
alter table quiz.games add column terug bigint, add column nu jsonb;

-- Elk scherm dat je verlaat, komt in de geschiedenis. Alleen schermen waarop niemand iets kan invullen.
create function quiz.onthoud() returns trigger language plpgsql security definer set search_path = '' as $$
declare st jsonb; m jsonb;
begin
  if old.phase in ('stand', 'finale') then
    st := quiz.public_state(old)->'standings';
    select jsonb_object_agg(t.player_id, jsonb_build_object('total', t.total, 'rank', t.rank, 'prev', t.prev_rank, 'round', t.round_points, 'drank', (select d.wat from quiz.drank(old.id) d where d.player_id = t.player_id)))
      into m from quiz.totals(old.id) t;
  end if;
  insert into quiz.historie (game_id, phase, step, round_id, gq_id, stand, mij) values (old.id, old.phase, old.step, old.round_id, old.gq_id, st, m);
  return new;
end $$;
create trigger onthoud before update on quiz.games for each row
  when (old.terug is null and new.terug is null and old.phase in ('welkom', 'ronde', 'film', 'vraag', 'onthulling', 'stand', 'finale')
    and (old.phase, old.step, old.round_id, old.gq_id) is distinct from (new.phase, new.step, new.round_id, new.gq_id))
  execute function quiz.onthoud();

-- Het scherm vóór of na h; overgeslagen vragen doen niet mee.
create function quiz.buur(g uuid, h bigint, vooruit boolean) returns quiz.historie
language sql stable security definer set search_path = '' as $$
  select x.* from quiz.historie x left join quiz.game_questions q on q.id = x.gq_id
  where x.game_id = g and q.status is distinct from 'overgeslagen' and case when vooruit then x.id > h else x.id < coalesce(h, 9223372036854775807) end
  order by case when vooruit then x.id else -x.id end limit 1
$$;

create function quiz.toon(ga quiz.games, h quiz.historie) returns void
language plpgsql security definer set search_path = '' as $$
declare n quiz.games; weg interval;
begin
  if h.id is not null then
    update quiz.games set phase = h.phase, step = h.step, round_id = h.round_id, gq_id = h.gq_id, phase_at = now(), deadline = null, full_deadline = null, paused_left = null, poging = 1,
      terug = h.id, nu = coalesce(nu, to_jsonb(ga) || jsonb_build_object('sinds', now())), version = version + 1 where id = ga.id;
  else
    -- Terug naar het echte spel, precies zoals het was. Een lopende klok gaat verder met de tijd die er nog was.
    n := jsonb_populate_record(null::quiz.games, ga.nu); weg := now() - (ga.nu->>'sinds')::timestamptz;
    update quiz.games set phase = n.phase, step = n.step, round_id = n.round_id, gq_id = n.gq_id, phase_at = n.phase_at + weg, deadline = n.deadline + weg, full_deadline = n.full_deadline + weg,
      paused_left = n.paused_left, poging = n.poging, terug = null, nu = null, version = version + 1 where id = ga.id;
  end if;
  perform quiz.ping(ga.id);
end $$;

create function public.regie_terug(p_host uuid, p_version integer, p_nu boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare ga quiz.games; h quiz.historie;
begin
  perform quiz.host(p_host);
  select g.* into ga from quiz.games g join quiz.settings s on s.active_game = g.id for update of g;
  if ga.version <> p_version then return; end if;
  if p_nu then
    if ga.terug is not null then perform quiz.toon(ga, null); end if;
    return;
  end if;
  if ga.phase = 'open' and exists (select 1 from quiz.game_questions x join quiz.questions q on q.id = x.question_id where x.id = ga.gq_id and q.kind = 'stop') then raise exception 'Terug kan niet zolang de stopklok loopt.'; end if;
  h := quiz.buur(ga.id, ga.terug, false);
  if h.id is null then raise exception 'Verder terug kan niet.'; end if;
  perform quiz.toon(ga, h);
end $$;
revoke execute on function quiz.onthoud(), quiz.buur(uuid, bigint, boolean), quiz.toon(quiz.games, quiz.historie) from public, anon, authenticated;
revoke execute on function public.regie_terug(uuid, integer, boolean) from public;
grant execute on function public.regie_terug(uuid, integer, boolean) to anon, authenticated;

select pg_temp.pas_aan('public.regie_volgende(uuid,integer)', $a$  case ga.phase
$a$, $b$  if ga.terug is not null then perform quiz.toon(ga, quiz.buur(ga.id, ga.terug, true)); return; end if;
  case ga.phase
$b$);
-- Tijdens het terugkijken raakt niets de punten of de antwoorden van de lopende vraag.
select pg_temp.pas_aan('public.regie_actie(uuid,text,uuid,integer)', $a$  if p_action in ('reset', 'corrigeer', 'vrijgeven') then$a$, $b$  if ga.terug is not null and p_action not in ('opnieuw', 'corrigeer', 'vrijgeven', 'omhoog', 'omlaag', 'reserve', 'inzetten') then raise exception 'Je kijkt nu terug. Ga eerst terug naar waar jullie waren.'; end if;
  if p_action in ('reset', 'corrigeer', 'vrijgeven') then$b$);
select pg_temp.pas_aan('public.regie_stand(uuid)', $a$jsonb_build_object('host', jsonb_build_object($a$, $b$jsonb_build_object('host', jsonb_build_object(
    'terug', ga.terug is not null, 'kanTerug', (quiz.buur(ga.id, ga.terug, false)).id is not null,$b$);
select pg_temp.pas_aan('public.regie_stand(uuid)', $a$'tie', ga.phase = 'finale'$a$, $b$'tie', ga.terug is null and ga.phase = 'finale'$b$);

select pg_temp.pas_aan('quiz.public_state(quiz.games)', $a$x.round_id = ga.round_id and x.status in ('bezig','gespeeld','ongeldig')),$a$,
  $b$x.round_id = ga.round_id and x.status in ('bezig','gespeeld','ongeldig') and (ga.terug is null or x.sort <= (select sort from quiz.game_questions where id = ga.gq_id))),$b$);
select pg_temp.pas_aan('quiz.public_state(quiz.games)', $a$  return o;
$a$, $b$  if ga.terug is not null and ga.phase in ('stand', 'finale') then o := o || jsonb_build_object('standings', (select stand from quiz.historie where id = ga.terug)); end if;
  return o;
$b$);
select pg_temp.pas_aan('public.quiz_speler(uuid)', $a$  return o || jsonb_build_object('me', me);$a$, $b$  if ga.terug is not null and ga.phase = 'stand' then me := me || coalesce((select mij->(p.id::text) from quiz.historie where id = ga.terug), '{}'); end if;
  return o || jsonb_build_object('me', me);$b$);
