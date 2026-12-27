-- Filmpje vóór de vraag, dubbele meerkeuzevraag (antwoord plus bonus) en de tongbreker.
alter table quiz.questions add column film text, add column prompt2 text, add column options2 jsonb, add column bonus int not null default 0,
  drop constraint questions_kind_check, add constraint questions_kind_check check (kind in ('keuze', 'getal', 'duur', 'dossier', 'dubbel', 'tongbreker'));
alter table quiz.solutions add column choice2 int;
alter table quiz.games add column poging int not null default 1,
  drop constraint games_phase_check, add constraint games_phase_check check (phase in ('lobby','ronde','aankondiging','film','vraag','open','gesloten','onthulling','stand','finale'));

create or replace function pg_temp.pas_aan(f regprocedure, oud text, nieuw text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(f);
begin
  if (length(d) - length(replace(d, oud, ''))) <> length(oud) then raise exception 'Niet precies één keer gevonden in %: %', f, oud; end if;
  execute replace(d, oud, nieuw);
end $$;

-- Tongbreker: wie is er aan de beurt? Vaste volgorde van de spelerslijst.
create function quiz.beurt(ga quiz.games) returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id from quiz.players p join quiz.participants pa on pa.id = p.participant_id
  where p.game_id = ga.id and not exists (select 1 from quiz.answers a where a.gq_id = ga.gq_id and a.player_id = p.id)
  order by pa.sort limit 1
$$;
revoke execute on function quiz.beurt(quiz.games) from public, anon, authenticated;

-- De tongbreker heeft geen klok.
select pg_temp.pas_aan('quiz.set_phase(uuid,text,uuid,uuid)', $a$where gq.id = q;$a$, $b$where gq.id = q and qu.kind <> 'tongbreker';$b$);
select pg_temp.pas_aan('quiz.set_phase(uuid,text,uuid,uuid)', $a$paused_left = null,$a$, $b$paused_left = null, poging = 1,$b$);

-- Bij een dubbele vraag is number = eerste keuze + 100 * tweede keuze. Bonus alleen als allebei goed zijn.
select pg_temp.pas_aan('quiz.score(uuid)', $a$  elsif q.kind in ('getal', 'duur') then$a$, $b$  elsif q.kind = 'dubbel' then
    insert into quiz.score_events (game_id, player_id, gq_id, points, reason)
    select g, player_id, gq, q.points + (round(q.points * 0.2 * left_frac / 5) * 5)::int + case when div(number, 100) = s.choice2 then q.bonus else 0 end, 'goed'
    from quiz.answers where gq_id = gq and mod(number, 100) = s.choice;
  elsif q.kind = 'tongbreker' then
    insert into quiz.score_events (game_id, player_id, gq_id, points, reason)
    select g, player_id, gq, q.points, 'tongbreker' from quiz.answers where gq_id = gq and number = 1;
  elsif q.kind in ('getal', 'duur') then$b$);

select pg_temp.pas_aan('quiz.public_state(quiz.games)', $a$    if shown then$a$, $b$    if ga.phase in ('aankondiging', 'film') then qj := qj || jsonb_build_object('film', q.film); end if;
    if q.kind = 'dubbel' then qj := qj || jsonb_build_object('bonus', q.bonus); end if;
    if q.kind = 'tongbreker' and ga.phase in ('open', 'onthulling') then
      qj := qj || jsonb_build_object('poging', ga.poging,
        'beurt', case when ga.phase = 'open' then (select pa.name from quiz.players p join quiz.participants pa on pa.id = p.participant_id where p.id = quiz.beurt(ga)) end,
        'uitslag', (select coalesce(jsonb_agg(jsonb_build_object('name', pa.name, 'n', a.number) order by a.at), '[]') from quiz.answers a
          join quiz.players p on p.id = a.player_id join quiz.participants pa on pa.id = p.participant_id where a.gq_id = ga.gq_id));
    end if;
    if shown then$b$);
select pg_temp.pas_aan('quiz.public_state(quiz.games)', $a$jsonb_build_object('prompt', q.prompt,$a$, $b$jsonb_build_object('prompt', q.prompt, 'prompt2', q.prompt2,$b$);
select pg_temp.pas_aan('quiz.public_state(quiz.games)', $a$jsonb_build_object('options', q.options)$a$, $b$jsonb_build_object('options', q.options, 'options2', q.options2)$b$);
select pg_temp.pas_aan('quiz.public_state(quiz.games)', $a$      elsif q.kind = 'dossier' then
        select coalesce$a$, $b$      elsif q.kind = 'dubbel' then
        select jsonb_agg((select count(*) from quiz.answers a where a.gq_id = ga.gq_id and mod(a.number, 100) = i) order by i) into tl
        from generate_series(0, jsonb_array_length(q.options) - 1) i;
        qj := qj || jsonb_build_object('tally2', (select jsonb_agg((select count(*) from quiz.answers a where a.gq_id = ga.gq_id and div(a.number, 100) = i) order by i)
          from generate_series(0, jsonb_array_length(q.options2) - 1) i));
      elsif q.kind = 'dossier' then
        select coalesce$b$);
select pg_temp.pas_aan('quiz.public_state(quiz.games)', $a$jsonb_build_object('choice', s.choice,$a$, $b$jsonb_build_object('choice', s.choice, 'choice2', s.choice2,$b$);

select pg_temp.pas_aan('public.quiz_speler(uuid)', $a$- 'answered' - 'tally'$a$, $b$- 'answered' - 'film' - 'tally' - 'tally2'$b$);
select pg_temp.pas_aan('public.quiz_joker(uuid,boolean)', $a$q.kind <> 'dossier'$a$, $b$q.kind not in ('dossier', 'tongbreker')$b$);
select pg_temp.pas_aan('public.quiz_antwoord(uuid,uuid,numeric,uuid)', $a$  if q.kind in ('getal','duur')$a$, $b$  if q.kind = 'tongbreker' then raise exception 'De quizmaster beoordeelt de tongbreker.'; end if;
  if q.kind = 'dubbel' and (p_number is null or p_number <> floor(p_number) or p_number < 0 or mod(p_number, 100) >= jsonb_array_length(q.options)
    or (div(p_number, 100) >= jsonb_array_length(q.options2) and div(p_number, 100) <> 99)) then raise exception 'Kies twee van de antwoorden.'; end if;
  if q.kind in ('getal','duur')$b$);
-- 99 als tweede keuze betekent: nog niet gekozen. Zo telt de eerste keuze al, maar is de speler nog niet klaar.
select pg_temp.pas_aan('public.quiz_antwoord(uuid,uuid,numeric,uuid)', $a$a.gq_id = ga.gq_id and a.player_id = x.id)$a$, $b$a.gq_id = ga.gq_id and a.player_id = x.id and (q.kind <> 'dubbel' or a.number < 9900))$b$);
select pg_temp.pas_aan('quiz.public_state(quiz.games)', $a$join quiz.players p on p.id = a.player_id where a.gq_id = ga.gq_id));$a$, $b$join quiz.players p on p.id = a.player_id where a.gq_id = ga.gq_id and (q.kind <> 'dubbel' or a.number < 9900)));$b$);

select pg_temp.pas_aan('public.regie_stand(uuid)', $a$'choice', s.choice,$a$, $b$'choice', s.choice, 'prompt2', q.prompt2, 'options2', q.options2, 'choice2', s.choice2,$b$);
select pg_temp.pas_aan('public.regie_volgende(uuid,integer)', $a$    when 'aankondiging' then perform quiz.set_phase(ga.id, 'vraag',$a$,
  $b$    when 'aankondiging' then perform quiz.set_phase(ga.id, case when exists (select 1 from quiz.game_questions x join quiz.questions q on q.id = x.question_id where x.id = ga.gq_id and q.film is not null) then 'film' else 'vraag' end, ga.round_id, ga.gq_id);
    when 'film' then perform quiz.set_phase(ga.id, 'vraag',$b$);
-- Een vraag zonder klok (de tongbreker) gaat meteen van open naar de uitslag.
select pg_temp.pas_aan('public.regie_volgende(uuid,integer)', $a$    when 'open' then perform quiz.set_phase(ga.id, 'gesloten', ga.round_id, ga.gq_id);
    when 'gesloten' then$a$, $b$    when 'open', 'gesloten' then
      if ga.phase = 'open' and ga.deadline is not null then perform quiz.set_phase(ga.id, 'gesloten', ga.round_id, ga.gq_id); perform quiz.ping(ga.id); return; end if;$b$);

select pg_temp.pas_aan('public.regie_actie(uuid,text,uuid,integer)', $a$if ga.phase <> 'open' or ga.paused_left$a$, $b$if ga.phase <> 'open' or ga.deadline is null or ga.paused_left$b$);
select pg_temp.pas_aan('public.regie_actie(uuid,text,uuid,integer)', $a$('aankondiging','vraag','open','gesloten')$a$, $b$('aankondiging','film','vraag','open','gesloten')$b$);
-- p_points is hier het versienummer, zodat dubbel tikken geen twee beurten of pogingen kost.
select pg_temp.pas_aan('public.regie_actie(uuid,text,uuid,integer)', $a$    when 'opnieuw' then$a$, $b$    when 'gelukt', 'misgegaan', 'beurt_terug' then
      if ga.phase <> 'open' or ga.deadline is not null then raise exception 'Er is nu geen tongbreker bezig.'; end if;
      if p_points is distinct from ga.version then return; end if;
      if p_action = 'beurt_terug' and ga.poging > 1 then update quiz.games set poging = poging - 1 where id = ga.id;
      elsif p_action = 'beurt_terug' then
        delete from quiz.answers where gq_id = ga.gq_id and player_id = (select player_id from quiz.answers where gq_id = ga.gq_id order by at desc limit 1);
      elsif quiz.beurt(ga) is null then return;
      elsif p_action = 'misgegaan' and ga.poging < 3 then update quiz.games set poging = poging + 1 where id = ga.id;
      else
        insert into quiz.answers (gq_id, player_id, number) values (ga.gq_id, quiz.beurt(ga), case p_action when 'gelukt' then 1 else 0 end);
        update quiz.games set poging = 1 where id = ga.id;
      end if;
      update quiz.games set version = version + 1 where id = ga.id;
    when 'opnieuw' then$b$);

select pg_temp.pas_aan('quiz.importeer(jsonb)', $a$when 'dossier' then 'dossier'$a$, $b$when 'dossier' then 'dossier' when 'dubbel' then 'dubbel' when 'tongbreker' then 'tongbreker'$b$);
select pg_temp.pas_aan('quiz.importeer(jsonb)', $a$elsif k = 'keuze' then$a$, $b$elsif k in ('keuze', 'dubbel') then$b$);
select pg_temp.pas_aan('quiz.importeer(jsonb)', $a$(k = 'keuze' and ch is null)$a$, $b$(k in ('keuze', 'dubbel') and ch is null) or (k = 'dubbel' and not coalesce(q->'opties2' ? (q->>'antwoord2'), false))$b$);
select pg_temp.pas_aan('quiz.importeer(jsonb)', $a$is_wager, reserve, is_tiebreak)$a$, $b$is_wager, reserve, is_tiebreak, film, prompt2, options2, bonus)$b$);
select pg_temp.pas_aan('quiz.importeer(jsonb)', $a$coalesce((q->>'beslissing')::boolean, false))$a$, $b$coalesce((q->>'beslissing')::boolean, false),
        q->>'film', q->>'vraag2', q->'opties2', coalesce((q->>'bonus')::int, 0))$b$);
select pg_temp.pas_aan('quiz.importeer(jsonb)', $a$nullif(q->>'notitie', ''));$a$, $b$nullif(q->>'notitie', ''),
        (select o - 1 from jsonb_array_elements_text(case when k = 'dubbel' then q->'opties2' else '[]' end) with ordinality t(x, o) where x = q->>'antwoord2'));$b$);
