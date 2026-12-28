-- De quizmaster speelt niet mee, maar kan in Het Geheime Dossier wel de schrijver zijn. Daarom kun je daar op hem stemmen.
alter table quiz.participants add column is_host boolean not null default false;

create or replace function pg_temp.pas_aan(f regprocedure, oud text, nieuw text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(f);
begin
  if (length(d) - length(replace(d, oud, ''))) <> length(oud) then raise exception 'Niet precies één keer gevonden in %: %', f, oud; end if;
  execute replace(d, oud, nieuw);
end $$;

select pg_temp.pas_aan('quiz.public_state(quiz.games)', $a$'people', (select$a$,
  $b$'quizmaster', (select jsonb_build_object('id', id, 'name', name, 'photo', photo) from quiz.participants where quiz_id = ga.quiz_id and is_host limit 1),
    'people', (select$b$);
select pg_temp.pas_aan('quiz.public_state(quiz.games)', $a$where pa.quiz_id = ga.quiz_id)$a$, $b$where pa.quiz_id = ga.quiz_id and not pa.is_host)$b$);
select pg_temp.pas_aan('public.quiz_deelnemen(text,uuid)', $a$where id = p_participant and quiz_id = ga.quiz_id)$a$, $b$where id = p_participant and quiz_id = ga.quiz_id and not is_host)$b$);
select pg_temp.pas_aan('public.quiz_antwoord(uuid,uuid,numeric,uuid)', $a$where id = p_participant and quiz_id = ga.quiz_id)$a$, $b$where id = p_participant and quiz_id = ga.quiz_id and (q.kind = 'dossier' or not is_host))$b$);
select pg_temp.pas_aan('quiz.importeer(jsonb)', $a$jsonb_array_elements_text(d->'spelers') with ordinality t(x, o);$a$, $b$jsonb_array_elements_text(d->'spelers') with ordinality t(x, o);
  if d->>'quizmaster' is not null then
    insert into quiz.participants (quiz_id, name, full_name, photo, sort, is_host)
    select z, split_part(x, ' ', 1), x, d->'fotos'->>split_part(x, ' ', 1), 99, true from (select d->>'quizmaster') t(x);
  end if;$b$);
