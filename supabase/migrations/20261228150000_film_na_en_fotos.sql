-- Een vervolgfilmpje vóór het antwoord, en een foto bij elke speler.
alter table quiz.questions add column film_na text, add column film_na_ms int;
alter table quiz.participants add column photo text;

create or replace function pg_temp.pas_aan(f regprocedure, oud text, nieuw text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(f);
begin
  if (length(d) - length(replace(d, oud, ''))) <> length(oud) then raise exception 'Niet precies één keer gevonden in %: %', f, oud; end if;
  execute replace(d, oud, nieuw);
end $$;

-- Het vervolg verklapt het antwoord en gaat daarom pas bij de onthulling mee.
select pg_temp.pas_aan('quiz.public_state(quiz.games)', $a$qj := qj || jsonb_build_object('answer', jsonb_build_object('choice', s.choice,$a$,
  $b$qj := qj || jsonb_build_object('filmNa', q.film_na, 'filmNaMs', q.film_na_ms, 'answer', jsonb_build_object('choice', s.choice,$b$);
select pg_temp.pas_aan('quiz.public_state(quiz.games)', $a$'name', pa.name, 'joined'$a$, $b$'name', pa.name, 'photo', pa.photo, 'joined'$b$);
select pg_temp.pas_aan('quiz.importeer(jsonb)', $a$insert into quiz.participants (quiz_id, name, full_name, sort) select z, split_part(x, ' ', 1), x, o$a$,
  $b$insert into quiz.participants (quiz_id, name, full_name, photo, sort) select z, split_part(x, ' ', 1), x, d->'fotos'->>split_part(x, ' ', 1), o$b$);
select pg_temp.pas_aan('quiz.importeer(jsonb)', $a$film, prompt2, options2, bonus)$a$, $b$film, prompt2, options2, bonus, film_na, film_na_ms)$b$);
select pg_temp.pas_aan('quiz.importeer(jsonb)', $a$coalesce((q->>'bonus')::int, 0))$a$, $b$coalesce((q->>'bonus')::int, 0), q->>'film_na', (q->>'film_na_ms')::int)$b$);
