-- Een ronde kan beginnen met een filmpje; daarna verschijnt de naam van de ronde op tv.
alter table quiz.rounds add column film text;

create or replace function pg_temp.pas_aan(f regprocedure, oud text, nieuw text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(f);
begin
  if (length(d) - length(replace(d, oud, ''))) <> length(oud) then raise exception 'Niet precies één keer gevonden in %: %', f, oud; end if;
  execute replace(d, oud, nieuw);
end $$;

select pg_temp.pas_aan('quiz.public_state(quiz.games)', $a$'subtitle', r.subtitle,$a$, $b$'subtitle', r.subtitle, 'film', case when ga.phase = 'ronde' then r.film end,$b$);
select pg_temp.pas_aan('quiz.importeer(jsonb)', $a$insert into quiz.rounds (quiz_id, sort, title, subtitle, joker, style) values (z, i, r->>'naam',$a$,
  $b$insert into quiz.rounds (quiz_id, sort, film, title, subtitle, joker, style) values (z, i, r->>'film', r->>'naam',$b$);
