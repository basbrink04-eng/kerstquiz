-- Wie een verhaal over een ander heeft ingestuurd (de verteller) kent het antwoord al.
-- Die stemt voor de schijn mee en krijgt, net als de schrijver, 10 punten per speler die fout raadt.
alter table quiz.solutions add column verteller uuid references quiz.participants on delete cascade;

create or replace function pg_temp.pas_aan(f regprocedure, oud text, nieuw text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(f);
begin
  if (length(d) - length(replace(d, oud, ''))) <> length(oud) then raise exception 'Niet precies één keer gevonden in %: %', f, oud; end if;
  execute replace(d, oud, nieuw);
end $$;

select pg_temp.pas_aan('quiz.score(uuid)', $a$and player_id is distinct from ap;
    select count(*) into fooled from quiz.answers where gq_id = gq and participant_id <> s.author and player_id is distinct from ap;$a$,
$b$and player_id is distinct from ap
      and player_id not in (select id from quiz.players where game_id = g and participant_id = s.verteller);
    select count(*) into fooled from quiz.answers where gq_id = gq and participant_id <> s.author and player_id is distinct from ap
      and player_id not in (select id from quiz.players where game_id = g and participant_id = s.verteller);
    if fooled > 0 then
      insert into quiz.score_events (game_id, player_id, gq_id, points, reason)
      select g, id, gq, fooled * 10, 'verteller' from quiz.players where game_id = g and participant_id = s.verteller and id is distinct from ap;
    end if;$b$);
-- De tv noemt de verteller niet; alleen diens eigen telefoon en de regie weten het.
select pg_temp.pas_aan('quiz.public_state(quiz.games)', $a$where e.gq_id = ga.gq_id group by pa.name having$a$, $b$where e.gq_id = ga.gq_id and e.player_id not in
             (select id from quiz.players where game_id = ga.id and participant_id = s.verteller and participant_id is distinct from s.author) group by pa.name having$b$);
select pg_temp.pas_aan('public.quiz_speler(uuid)', $a$me := me || jsonb_build_object('points',$a$, $b$me := me || jsonb_build_object('verteller', exists (select 1 from quiz.game_questions x join quiz.solutions s on s.question_id = x.question_id
          where x.id = ga.gq_id and s.verteller = p.participant_id and s.author <> p.participant_id), 'points',$b$);
select pg_temp.pas_aan('public.regie_stand(uuid)', $a$'author', (select name from quiz.participants where id = s.author)$a$, $b$'author', (select name from quiz.participants where id = s.author), 'verteller', (select name from quiz.participants where id = s.verteller)$b$);
select pg_temp.pas_aan('quiz.importeer(jsonb)', $a$      n := n + 1;$a$, $b$      if k = 'dossier' and q->>'verteller' is not null then
        update quiz.solutions set verteller = (select id from quiz.participants where quiz_id = z and q->>'verteller' in (name, full_name)) where question_id = qid;
        if not exists (select 1 from quiz.solutions where question_id = qid and verteller is not null) then raise exception '%: verteller is geen speler', q->>'id'; end if;
      end if;
      n := n + 1;$b$);
