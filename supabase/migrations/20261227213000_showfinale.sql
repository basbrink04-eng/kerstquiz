-- Showfinale: stemmen op elkaar (de meerderheid telt) en de telefoon stoppen op een vast aantal seconden.
alter table quiz.questions drop constraint questions_kind_check,
  add constraint questions_kind_check check (kind in ('keuze', 'getal', 'duur', 'dossier', 'dubbel', 'tongbreker', 'meerderheid', 'stop'));

create or replace function pg_temp.pas_aan(f regprocedure, oud text, nieuw text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(f);
begin
  if (length(d) - length(replace(d, oud, ''))) <> length(oud) then raise exception 'Niet precies één keer gevonden in %: %', f, oud; end if;
  execute replace(d, oud, nieuw);
end $$;

-- Wie kreeg de meeste stemmen? Bij een gelijke stand tellen alle meestgekozen namen.
create function quiz.meest(gq uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select participant_id from (select participant_id, rank() over (order by count(*) desc) r from quiz.answers where gq_id = gq and participant_id is not null group by participant_id) x where r = 1
$$;
revoke execute on function quiz.meest(uuid) from public, anon, authenticated;

select pg_temp.pas_aan('quiz.score(uuid)', $a$  elsif q.kind in ('getal', 'duur') then$a$, $b$  elsif q.kind = 'meerderheid' then
    insert into quiz.score_events (game_id, player_id, gq_id, points, reason)
    select g, player_id, gq, q.points, 'meerderheid' from quiz.answers where gq_id = gq and participant_id in (select quiz.meest(gq));
  elsif q.kind in ('getal', 'duur', 'stop') then$b$);
select pg_temp.pas_aan('quiz.public_state(quiz.games)', $a$elsif q.kind = 'dossier' then$a$, $b$elsif q.kind in ('dossier', 'meerderheid') then$b$);
-- Stemmen en tijden blijven geheim tot de onthulling.
select pg_temp.pas_aan('quiz.public_state(quiz.games)', $a$jsonb_build_object('tally', tl)$a$, $b$jsonb_build_object('tally', case when ga.phase = 'onthulling' or q.kind not in ('meerderheid', 'stop') then tl end)$b$);
select pg_temp.pas_aan('quiz.public_state(quiz.games)', $a$'choice2', s.choice2,$a$, $b$'choice2', s.choice2,
        'meest', case when q.kind = 'meerderheid' then (select coalesce(jsonb_agg(name order by sort), '[]') from quiz.participants where id in (select quiz.meest(ga.gq_id))) end,$b$);

select pg_temp.pas_aan('public.quiz_antwoord(uuid,uuid,numeric,uuid)', $a$q.kind in ('getal','duur')$a$, $b$q.kind in ('getal','duur','stop')$b$);
select pg_temp.pas_aan('public.quiz_antwoord(uuid,uuid,numeric,uuid)', $a$  if q.kind = 'dossier' then$a$, $b$  if q.kind = 'stop' and exists (select 1 from quiz.answers where gq_id = ga.gq_id and player_id = p.id) then raise exception 'Je tijd staat al vast.'; end if;
  if q.kind in ('dossier', 'meerderheid') then$b$);
select pg_temp.pas_aan('public.quiz_antwoord(uuid,uuid,numeric,uuid)', $a$case when q.kind <> 'dossier' then p_number end, case when q.kind = 'dossier' then p_participant end$a$,
  $b$case when q.kind not in ('dossier', 'meerderheid') then p_number end, case when q.kind in ('dossier', 'meerderheid') then p_participant end$b$);
select pg_temp.pas_aan('public.regie_actie(uuid,text,uuid,integer)', $a$      if ga.phase <> 'gesloten' then raise$a$, $b$      if exists (select 1 from quiz.game_questions x join quiz.questions q on q.id = x.question_id where x.id = ga.gq_id and q.kind = 'stop') then raise exception 'De stopklok kan niet opnieuw open.'; end if;
      if ga.phase <> 'gesloten' then raise$b$);
select pg_temp.pas_aan('public.regie_actie(uuid,text,uuid,integer)', $a$if ga.phase <> 'open' or ga.deadline is null or ga.paused_left$a$, $b$if ga.phase <> 'open' or ga.deadline is null or exists (select 1 from quiz.game_questions x join quiz.questions q on q.id = x.question_id where x.id = ga.gq_id and q.kind = 'stop') or ga.paused_left$b$);

select pg_temp.pas_aan('quiz.importeer(jsonb)', $a$when 'tongbreker' then 'tongbreker'$a$, $b$when 'tongbreker' then 'tongbreker' when 'meerderheid' then 'meerderheid' when 'stopklok' then 'stop'$b$);
select pg_temp.pas_aan('quiz.importeer(jsonb)', $a$k in ('duur', 'getal') and q$a$, $b$k in ('duur', 'getal', 'stop') and q$b$);
select pg_temp.pas_aan('quiz.importeer(jsonb)', $a$case when k in ('duur', 'getal') then$a$, $b$case when k in ('duur', 'getal', 'stop') then$b$);
