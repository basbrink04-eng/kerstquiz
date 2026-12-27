-- Welkomstpraatje op tv, na de wachtkamer en vóór ronde 1. Zonder opname of met de stem uit valt deze stap weg.
alter table quiz.quizzes add column welkom text;
alter table quiz.games drop constraint games_phase_check,
  add constraint games_phase_check check (phase in ('lobby','welkom','ronde','aankondiging','film','vraag','open','gesloten','onthulling','stand','finale'));

create or replace function pg_temp.pas_aan(f regprocedure, oud text, nieuw text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(f);
begin
  if (length(d) - length(replace(d, oud, ''))) <> length(oud) then raise exception 'Niet precies één keer gevonden in %: %', f, oud; end if;
  execute replace(d, oud, nieuw);
end $$;

select pg_temp.pas_aan('public.regie_volgende(uuid,integer)', $a$    when 'lobby', 'stand' then
$a$, $b$    when 'lobby', 'welkom', 'stand' then
      if ga.phase = 'lobby' and ga.stem and (select welkom from quiz.quizzes where id = ga.quiz_id) is not null then
        perform quiz.set_phase(ga.id, 'welkom', null, null); perform quiz.ping(ga.id); return;
      end if;
$b$);
select pg_temp.pas_aan('quiz.public_state(quiz.games)', $a$    'title', (select title from quiz.quizzes where id = ga.quiz_id),$a$, $b$    'title', (select title from quiz.quizzes where id = ga.quiz_id),
    'welkom', case when ga.phase = 'welkom' then (select welkom from quiz.quizzes where id = ga.quiz_id) end,$b$);
select pg_temp.pas_aan('quiz.importeer(jsonb)', $a$insert into quiz.quizzes (title, created_at) values (coalesce(d->>'titel', 'Kerstquiz 2026'), clock_timestamp())$a$,
  $b$insert into quiz.quizzes (title, welkom, created_at) values (coalesce(d->>'titel', 'Kerstquiz 2026'), d->>'welkom', clock_timestamp())$b$);
