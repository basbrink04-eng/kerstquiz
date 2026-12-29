-- Imposter: iedereen krijgt hetzelfde geheime woord op zijn telefoon, behalve één. En een dossier kan over twee spelers gaan.
create or replace function pg_temp.pas_aan(f regprocedure, oud text, nieuw text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(f);
begin
  if (length(d) - length(replace(d, oud, ''))) <> length(oud) then raise exception 'Niet precies één keer gevonden in %: %', f, oud; end if;
  execute replace(d, oud, nieuw);
end $$;

alter table quiz.questions drop constraint questions_kind_check,
  add constraint questions_kind_check check (kind in ('keuze', 'getal', 'duur', 'dossier', 'dubbel', 'tongbreker', 'meerderheid', 'stop', 'imposter'));
alter table quiz.solutions add column author2 uuid references quiz.participants;

-- De woorden zelf staan alleen in de database, niet in de code.
create table quiz.imposter_woorden (woord text primary key, gebruikt int not null default 0);
create table quiz.imposter (
  gq_id uuid primary key references quiz.game_questions on delete cascade,
  player_id uuid not null references quiz.players on delete cascade,
  woord text not null,
  volgorde uuid[] not null
);
alter table quiz.imposter_woorden enable row level security;
alter table quiz.imposter enable row level security;
revoke all on quiz.imposter_woorden, quiz.imposter from public, anon, authenticated;

-- Loot woord, imposter en volgorde. Een woord komt pas terug als alle andere even vaak zijn geweest.
create function quiz.trek_imposter(ga quiz.games) returns void
language plpgsql security definer set search_path = '' as $$
declare w text; wie uuid; rij uuid[]; e uuid;
begin
  if (select count(*) from quiz.players where game_id = ga.id) < 3 then raise exception 'Voor Imposter zijn minstens drie telefoons nodig. Tik op Overslaan om door te gaan.'; end if;
  select woord into w from quiz.imposter_woorden order by gebruikt, gen_random_uuid() limit 1;
  if w is null then raise exception 'Er staan geen woorden voor Imposter klaar. Tik op Overslaan.'; end if;
  -- Liever geen imposter van wie de telefoon nu weg is.
  select id into wie from quiz.players where game_id = ga.id order by last_seen > now() - interval '30 seconds' desc, gen_random_uuid() limit 1;
  select array_agg(id order by gen_random_uuid()) into rij from quiz.players where game_id = ga.id;
  -- De imposter hoeft nooit als eerste: zonder hint is dat kansloos.
  if rij[1] = wie then
    e := rij[2]; rij[2] := rij[1]; rij[1] := e;
    select array[rij[1]] || array_agg(x order by gen_random_uuid()) into rij from unnest(rij[2:]) x;
  end if;
  update quiz.imposter_woorden set gebruikt = gebruikt + 1 where woord = w;
  insert into quiz.imposter values (ga.gq_id, wie, w, rij)
  on conflict (gq_id) do update set player_id = excluded.player_id, woord = excluded.woord, volgorde = excluded.volgorde;
end $$;

-- Gepakt is alleen wie in zijn eentje de meeste stemmen heeft.
create function quiz.imposter_gepakt(gq uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select array_agg(m) from quiz.meest(gq) m) = array[p.participant_id], false)
  from quiz.imposter i join quiz.players p on p.id = i.player_id where i.gq_id = gq
$$;
revoke execute on function quiz.trek_imposter(quiz.games), quiz.imposter_gepakt(uuid) from public, anon, authenticated;

select pg_temp.pas_aan('quiz.set_phase(uuid,text,uuid,uuid)', $a$qu.kind <> 'tongbreker'$a$, $b$qu.kind not in ('tongbreker', 'imposter')$b$);
select pg_temp.pas_aan('public.regie_volgende(uuid,integer)', $a$    when 'vraag' then perform quiz.set_phase(ga.id, 'open', ga.round_id, ga.gq_id);$a$,
  $b$    when 'vraag' then
      perform quiz.set_phase(ga.id, 'open', ga.round_id, ga.gq_id);
      if (select q.kind from quiz.game_questions x join quiz.questions q on q.id = x.question_id where x.id = ga.gq_id) = 'imposter' then perform quiz.trek_imposter(ga); end if;$b$);
select pg_temp.pas_aan('public.regie_volgende(uuid,integer)', $a$      if ga.phase = 'open' and ga.deadline is not null then$a$,
  $b$      if ga.phase = 'open' and ga.deadline is null and exists (select 1 from quiz.imposter where gq_id = ga.gq_id) then
        -- De hints zijn geweest, nu gaat de klok voor het stemmen lopen.
        update quiz.games g set step = 1, phase_at = now(), deadline = now() + make_interval(secs => q.seconds), full_deadline = now() + make_interval(secs => q.seconds), version = version + 1
        from quiz.game_questions x join quiz.questions q on q.id = x.question_id where x.id = ga.gq_id and g.id = ga.id;
        perform quiz.ping(ga.id); return;
      end if;
      if ga.phase = 'open' and ga.deadline is not null then$b$);
select pg_temp.pas_aan('public.regie_actie(uuid,text,uuid,integer)', $a$    when 'opnieuw' then$a$, $b$    when 'hertrek' then
      if ga.phase <> 'open' or ga.deadline is not null or not exists (select 1 from quiz.imposter where gq_id = ga.gq_id) then raise exception 'Opnieuw loten kan alleen voordat het stemmen begint.'; end if;
      if p_points is distinct from ga.version then return; end if;
      perform quiz.trek_imposter(ga);
      update quiz.games set version = version + 1 where id = ga.id;
    when 'opnieuw' then$b$);

select pg_temp.pas_aan('public.quiz_antwoord(uuid,uuid,numeric,uuid)', $a$  if q.kind in ('dossier', 'meerderheid') then$a$, $b$  if q.kind = 'imposter' then
    if ga.deadline is null then raise exception 'Stemmen kan nog niet.'; end if;
    if not exists (select 1 from quiz.imposter where gq_id = ga.gq_id and p.id = any(volgorde)) then raise exception 'Je doet deze ronde niet mee.'; end if;
    if p_participant = p.participant_id then raise exception 'Op jezelf stemmen kan niet.'; end if;
    if not exists (select 1 from quiz.imposter i join quiz.players x on x.id = any(i.volgorde) where i.gq_id = ga.gq_id and x.participant_id = p_participant) then raise exception 'Kies een naam.'; end if;
  end if;
  if q.kind in ('dossier', 'meerderheid', 'imposter') then$b$);
select pg_temp.pas_aan('public.quiz_antwoord(uuid,uuid,numeric,uuid)', $a$case when q.kind not in ('dossier', 'meerderheid') then p_number end, case when q.kind in ('dossier', 'meerderheid') then p_participant end$a$,
  $b$case when q.kind not in ('dossier', 'meerderheid', 'imposter') then p_number end, case when q.kind in ('dossier', 'meerderheid', 'imposter') then p_participant end$b$);

-- Punten: goed geraden q.points, een ontsnapte imposter drie keer zoveel.
select pg_temp.pas_aan('quiz.score(uuid)', $a$  elsif q.kind = 'tongbreker' then$a$, $b$  elsif q.kind = 'imposter' then
    insert into quiz.score_events (game_id, player_id, gq_id, points, reason)
    select g, a.player_id, gq, q.points, 'goed' from quiz.answers a join quiz.imposter i on i.gq_id = gq join quiz.players p on p.id = i.player_id
    where a.gq_id = gq and a.participant_id = p.participant_id and a.player_id <> i.player_id;
    insert into quiz.score_events (game_id, player_id, gq_id, points, reason)
    select g, player_id, gq, q.points * 3, 'imposter' from quiz.imposter where gq_id = gq and not quiz.imposter_gepakt(gq);
  elsif q.kind = 'tongbreker' then$b$);

-- Dossier met twee hoofdpersonen: een stem op een van beiden is goed, zelf verdienen ze alleen aan foute gokken.
select pg_temp.pas_aan('quiz.score(uuid)', $a$participant_id = s.author and player_id is distinct from ap
      and player_id not in ($a$, $b$participant_id in (s.author, s.author2) and player_id is distinct from ap
      and player_id not in (select id from quiz.players where game_id = g and participant_id = s.author2)
      and player_id not in ($b$);
select pg_temp.pas_aan('quiz.score(uuid)', $a$participant_id <> s.author and player_id is distinct from ap
$a$, $b$participant_id <> s.author and participant_id is distinct from s.author2 and player_id is distinct from ap
      and player_id not in (select id from quiz.players where game_id = g and participant_id = s.author2)
$b$);
select pg_temp.pas_aan('quiz.score(uuid)', $a$    if ap is not null and fooled > 0 then$a$, $b$    if fooled > 0 then
      insert into quiz.score_events (game_id, player_id, gq_id, points, reason)
      select g, id, gq, fooled * 10, 'bluf' from quiz.players where game_id = g and participant_id = s.author2;
    end if;
    if ap is not null and fooled > 0 then$b$);

select pg_temp.pas_aan('quiz.public_state(quiz.games)', $a$elsif q.kind in ('dossier', 'meerderheid') then$a$, $b$elsif q.kind in ('dossier', 'meerderheid', 'imposter') then$b$);
select pg_temp.pas_aan('quiz.public_state(quiz.games)', $a$q.kind not in ('meerderheid', 'stop') then tl$a$, $b$q.kind not in ('meerderheid', 'stop', 'imposter') then tl$b$);
select pg_temp.pas_aan('quiz.public_state(quiz.games)', $a$    if shown then
$a$, $b$    if q.kind = 'imposter' and ga.phase in ('open', 'gesloten', 'onthulling') then
      qj := qj || jsonb_build_object('volgorde', (select coalesce(jsonb_agg(pa.name order by nr), '[]') from quiz.imposter i cross join unnest(i.volgorde) with ordinality t(x, nr)
        join quiz.players p on p.id = t.x join quiz.participants pa on pa.id = p.participant_id where i.gq_id = ga.gq_id));
    end if;
    if shown then
$b$);
select pg_temp.pas_aan('quiz.public_state(quiz.games)', $a$'answer', jsonb_build_object('choice', s.choice,$a$, $b$'answer', jsonb_build_object('author2', (select name from quiz.participants where id = s.author2),
        'imposter', (select jsonb_build_object('naam', pa.name, 'woord', i.woord, 'gepakt', quiz.imposter_gepakt(i.gq_id)) from quiz.imposter i join quiz.players p on p.id = i.player_id join quiz.participants pa on pa.id = p.participant_id where i.gq_id = ga.gq_id),
        'choice', s.choice,$b$);
-- Alleen je eigen telefoon krijgt je woord. De imposter krijgt geen woord, alleen dat hij het is.
select pg_temp.pas_aan('public.quiz_speler(uuid)', $a$    if ga.phase = 'onthulling' then$a$, $b$    if ga.phase in ('open', 'gesloten', 'onthulling') then
      me := me || coalesce((select case when i.player_id = p.id then '{"imposter": true}'::jsonb when p.id = any(i.volgorde) then jsonb_build_object('woord', i.woord) end from quiz.imposter i where i.gq_id = ga.gq_id), '{}');
    end if;
    if ga.phase = 'onthulling' then$b$);
select pg_temp.pas_aan('public.regie_stand(uuid)', $a$'verteller', (select$a$, $b$'author2', (select name from quiz.participants where id = s.author2), 'verteller', (select$b$);

select pg_temp.pas_aan('quiz.importeer(jsonb)', $a$when 'tongbreker' then 'tongbreker'$a$, $b$when 'tongbreker' then 'tongbreker' when 'imposter' then 'imposter'$b$);
select pg_temp.pas_aan('quiz.importeer(jsonb)', $a$      n := n + 1;$a$, $b$      if k = 'dossier' and q->>'schrijver2' is not null then
        update quiz.solutions set author2 = (select id from quiz.participants where quiz_id = z and q->>'schrijver2' in (name, full_name)) where question_id = qid;
        if not exists (select 1 from quiz.solutions where question_id = qid and author2 is not null) then raise exception '%: schrijver2 is geen speler', q->>'id'; end if;
      end if;
      n := n + 1;$b$);

-- Bas leest sinds 29-12 zelf voor; de opnames blijven bewaard.
alter table quiz.questions add column audio_bewaard text;
