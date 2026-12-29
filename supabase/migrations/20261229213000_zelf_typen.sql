-- Vraag waarbij spelers zelf tekst typen en de quizmaster elk antwoord goed- of afkeurt. En een foto bij de tussenstand.
create or replace function pg_temp.pas_aan(f regprocedure, oud text, nieuw text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(f);
begin
  if (length(d) - length(replace(d, oud, ''))) <> length(oud) then raise exception 'Niet precies één keer gevonden in %: %', f, oud; end if;
  execute replace(d, oud, nieuw);
end $$;

alter table quiz.questions drop constraint questions_kind_check,
  add constraint questions_kind_check check (kind in ('keuze', 'getal', 'duur', 'dossier', 'dubbel', 'tongbreker', 'meerderheid', 'stop', 'imposter', 'tekst'));
alter table quiz.solutions add column tekst text;
alter table quiz.answers add column tekst text check (length(tekst) <= 60), add column goed boolean;
alter table quiz.rounds add column foto text;

create function public.quiz_tekst(p_token uuid, p_question uuid, p_tekst text) returns void
language plpgsql security definer set search_path = '' as $$
declare p quiz.players; ga quiz.games; q quiz.questions; t text; klopt text; ended boolean := false;
begin
  select * into p from quiz.players where token = p_token;
  if p.id is null then raise exception 'Je bent niet aangemeld.'; end if;
  select * into ga from quiz.games where id = p.game_id for update;
  if ga.phase <> 'open' or ga.gq_id is distinct from p_question then raise exception 'De tijd is om.'; end if;
  if ga.paused_left is not null then raise exception 'De quiz staat even op pauze.'; end if;
  if now() > ga.deadline + interval '1 second' then raise exception 'De tijd is om.'; end if;
  select qu.* into q from quiz.game_questions x join quiz.questions qu on qu.id = x.question_id where x.id = ga.gq_id;
  if q.kind <> 'tekst' then raise exception 'Bij deze vraag kun je niets typen.'; end if;
  t := trim(regexp_replace(regexp_replace(left(coalesce(p_tekst, ''), 500), '[[:cntrl:]]', ' ', 'g'), '\s+', ' ', 'g'));
  if t = '' then raise exception 'Typ eerst een antwoord.'; end if;
  if length(t) > 60 then raise exception 'Houd het bij hooguit 60 tekens.'; end if;
  select regexp_replace(lower(tekst), '[^[:alnum:]]', '', 'g') into klopt from quiz.solutions where question_id = q.id;
  -- Letterlijk goed is alvast goedgekeurd; over de rest beslist de quizmaster.
  insert into quiz.answers (gq_id, player_id, tekst, goed, left_frac)
  values (ga.gq_id, p.id, t, case when regexp_replace(lower(t), '[^[:alnum:]]', '', 'g') = klopt then true end, 0)
  on conflict (gq_id, player_id) do update set tekst = excluded.tekst, goed = excluded.goed, at = now();
  if not exists (select 1 from quiz.players x where x.game_id = ga.id and not exists (select 1 from quiz.answers a where a.gq_id = ga.gq_id and a.player_id = x.id))
     and ga.deadline > now() + interval '3 seconds' then
    update quiz.games set deadline = now() + interval '3 seconds', version = version + 1 where id = ga.id;
    ended := true;
  end if;
  perform quiz.ping(ga.id, ended);
end $$;
revoke execute on function public.quiz_tekst(uuid, uuid, text) from public;
grant execute on function public.quiz_tekst(uuid, uuid, text) to anon, authenticated;
select pg_temp.pas_aan('public.quiz_antwoord(uuid,uuid,numeric,uuid)', $a$  if q.kind = 'tongbreker' then$a$, $b$  if q.kind = 'tekst' then raise exception 'Typ je antwoord.'; end if;
  if q.kind = 'tongbreker' then$b$);

-- Keuren kan alleen tussen sluiten en onthullen, en onthullen pas als alles gekeurd is.
select pg_temp.pas_aan('public.regie_actie(uuid,text,uuid,integer)', $a$    when 'opnieuw' then$a$, $b$    when 'keur', 'keur_rest' then
      if ga.phase <> 'gesloten' then raise exception 'Keuren kan alleen vóór de onthulling.'; end if;
      if p_action = 'keur' then update quiz.answers set goed = (p_points = 1) where gq_id = ga.gq_id and player_id = p_id and tekst is not null;
      else update quiz.answers set goed = false where gq_id = ga.gq_id and tekst is not null and goed is null; end if;
      perform quiz.ping(ga.id, false); return;
    when 'opnieuw' then$b$);
select pg_temp.pas_aan('public.regie_volgende(uuid,integer)', $a$      perform quiz.score(ga.gq_id);$a$, $b$      if exists (select 1 from quiz.answers where gq_id = ga.gq_id and tekst is not null and goed is null) then raise exception 'Keur eerst alle antwoorden goed of fout.'; end if;
      perform quiz.score(ga.gq_id);$b$);
select pg_temp.pas_aan('quiz.score(uuid)', $a$  elsif q.kind = 'imposter' then$a$, $b$  elsif q.kind = 'tekst' then
    insert into quiz.score_events (game_id, player_id, gq_id, points, reason) select g, player_id, gq, q.points, 'goed' from quiz.answers where gq_id = gq and goed;
  elsif q.kind = 'imposter' then$b$);
select pg_temp.pas_aan('public.regie_stand(uuid)', $a$    'tie', $a$, $b$    'teksten', case when ga.phase = 'gesloten' then (select coalesce(jsonb_agg(jsonb_build_object('id', a.player_id, 'name', pa.name, 'tekst', a.tekst, 'goed', a.goed) order by pa.sort), '[]')
      from quiz.answers a join quiz.players p on p.id = a.player_id join quiz.participants pa on pa.id = p.participant_id where a.gq_id = ga.gq_id and a.tekst is not null) end,
    'tie', $b$);
select pg_temp.pas_aan('public.regie_stand(uuid)', $a$'solution', (select jsonb_build_object($a$, $b$'solution', (select jsonb_build_object('tekst', s.tekst, $b$);

select pg_temp.pas_aan('quiz.public_state(quiz.games)', $a$      elsif q.kind in ('dossier', 'meerderheid', 'imposter') then$a$, $b$      elsif q.kind = 'tekst' then
        select coalesce(jsonb_agg(jsonb_build_object('name', pa.name, 'tekst', a.tekst) || case when ga.phase = 'onthulling' then jsonb_build_object('goed', a.goed) else '{}' end order by pa.sort), '[]') into tl
        from quiz.answers a join quiz.players p on p.id = a.player_id join quiz.participants pa on pa.id = p.participant_id where a.gq_id = ga.gq_id;
      elsif q.kind in ('dossier', 'meerderheid', 'imposter') then$b$);
select pg_temp.pas_aan('quiz.public_state(quiz.games)', $a$'answer', jsonb_build_object('author2',$a$, $b$'answer', jsonb_build_object('tekst', s.tekst, 'author2',$b$);
select pg_temp.pas_aan('quiz.public_state(quiz.games)', $a$'subtitle', r.subtitle,$a$, $b$'subtitle', r.subtitle, 'foto', case when ga.phase = 'stand' then r.foto end,$b$);
select pg_temp.pas_aan('public.quiz_speler(uuid)', $a$'answer', a.number,$a$, $b$'answer', a.number, 'tekst', a.tekst,$b$);

select pg_temp.pas_aan('quiz.importeer(jsonb)', $a$when 'tongbreker' then 'tongbreker'$a$, $b$when 'typen' then 'tekst' when 'tongbreker' then 'tongbreker'$b$);
select pg_temp.pas_aan('quiz.importeer(jsonb)', $a$(k in ('duur', 'getal', 'stop') and q->>'antwoord' is null)$a$, $b$(k in ('duur', 'getal', 'stop', 'tekst') and q->>'antwoord' is null)$b$);
select pg_temp.pas_aan('quiz.importeer(jsonb)', $a$      n := n + 1;$a$, $b$      if k = 'tekst' then update quiz.solutions set tekst = q->>'antwoord' where question_id = qid; end if;
      n := n + 1;$b$);
select pg_temp.pas_aan('quiz.importeer(jsonb)', $a$      returning id into rid;$a$, $b$      returning id into rid;
    update quiz.rounds set foto = r->>'foto' where id = rid;$b$);
