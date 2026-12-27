-- Kerstquiz: alle spelregels staan hier. De browser kan geen enkele tabel lezen;
-- hij roept alleen de functies in schema "public" aan (onderaan dit bestand).

create schema if not exists quiz;
revoke all on schema quiz from public, anon, authenticated;
create extension if not exists pgcrypto with schema extensions;

create table quiz.settings (
  id int primary key default 1 check (id = 1),
  host_hash text,
  setup_code text,
  active_game uuid
);
insert into quiz.settings (id) values (1);

create table quiz.host_sessions (token uuid primary key default gen_random_uuid(), created_at timestamptz not null default now());

create table quiz.quizzes (id uuid primary key default gen_random_uuid(), title text not null, created_at timestamptz not null default now());

create table quiz.participants (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references quiz.quizzes on delete cascade,
  name text not null, full_name text not null, sort int not null default 0,
  unique (quiz_id, name)
);

create table quiz.rounds (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references quiz.quizzes on delete cascade,
  sort int not null, title text not null, subtitle text,
  joker boolean not null default false,
  style text not null default 'standaard' check (style in ('standaard', 'dossier', 'finale'))
);

create table quiz.questions (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references quiz.rounds on delete cascade,
  sort int not null,
  kind text not null check (kind in ('keuze', 'getal', 'duur', 'dossier')),
  category text, prompt text not null,
  options jsonb not null default '[]',
  points int not null default 100, seconds int not null default 30,
  image text, audio text, unit text,
  is_wager boolean not null default false,
  reserve boolean not null default false,
  is_tiebreak boolean not null default false
);

create table quiz.solutions (
  question_id uuid primary key references quiz.questions on delete cascade,
  choice int, number numeric, author uuid references quiz.participants on delete cascade,
  explanation text, host_note text
);

create table quiz.games (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references quiz.quizzes on delete cascade,
  code text not null unique,
  phase text not null default 'lobby' check (phase in ('lobby','ronde','aankondiging','vraag','open','gesloten','onthulling','stand','finale')),
  step int not null default 0,
  round_id uuid references quiz.rounds, gq_id uuid,
  phase_at timestamptz not null default now(),
  deadline timestamptz, full_deadline timestamptz,
  paused_left numeric, fx int not null default 0,
  version int not null default 1,
  created_at timestamptz not null default now()
);

create table quiz.game_questions (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references quiz.games on delete cascade,
  question_id uuid not null references quiz.questions on delete cascade,
  round_id uuid not null references quiz.rounds on delete cascade,
  sort int not null,
  status text not null default 'klaar' check (status in ('klaar','bezig','gespeeld','overgeslagen','ongeldig','reserve')),
  unique (game_id, question_id)
);
alter table quiz.games add foreign key (gq_id) references quiz.game_questions;
alter table quiz.settings add foreign key (active_game) references quiz.games on delete set null;

create table quiz.players (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references quiz.games on delete cascade,
  participant_id uuid not null references quiz.participants on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  last_seen timestamptz not null default now(),
  released boolean not null default false,
  unique (game_id, participant_id)
);

create table quiz.stakes (
  gq_id uuid not null references quiz.game_questions on delete cascade,
  player_id uuid not null references quiz.players on delete cascade,
  amount int not null check (amount >= 0), primary key (gq_id, player_id)
);

create table quiz.jokers (
  player_id uuid primary key references quiz.players on delete cascade,
  gq_id uuid not null references quiz.game_questions on delete cascade
);

create table quiz.answers (
  gq_id uuid not null references quiz.game_questions on delete cascade,
  player_id uuid not null references quiz.players on delete cascade,
  number numeric, participant_id uuid references quiz.participants on delete cascade,
  left_frac numeric not null default 0, at timestamptz not null default now(),
  primary key (gq_id, player_id)
);

create table quiz.score_events (
  id bigint generated always as identity primary key,
  game_id uuid not null references quiz.games on delete cascade,
  player_id uuid not null references quiz.players on delete cascade,
  gq_id uuid references quiz.game_questions on delete cascade,
  points int not null, reason text not null, note text,
  at timestamptz not null default now()
);

create table quiz.host_actions (
  id bigint generated always as identity primary key,
  game_id uuid not null references quiz.games on delete cascade,
  action text not null, detail text, at timestamptz not null default now()
);

do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'quiz' loop
    execute format('alter table quiz.%I enable row level security', t);
  end loop;
end $$;

-- ---------- hulpfuncties ----------

create function quiz.ping(g uuid, players boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Alleen een seintje, nooit inhoud. Schermen halen daarna zelf hun eigen stand op.
  if players then perform realtime.send('{}'::jsonb, 'nieuw', 'spel:' || g, true); end if;
  perform realtime.send('{}'::jsonb, 'nieuw', 'regie:' || g, true);
end $$;

create function quiz.host(tok uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from quiz.host_sessions where token = tok and created_at > now() - interval '7 days') then
    raise exception 'Log opnieuw in als quizmaster.' using errcode = '28000';
  end if;
end $$;

create function quiz.log(g uuid, a text, d text default null) returns void
language sql security definer set search_path = '' as $$ insert into quiz.host_actions (game_id, action, detail) values (g, a, d) $$;

create function quiz.totals(g uuid) returns table (player_id uuid, participant_id uuid, name text, total int, round_points int, rank int, prev_rank int)
language sql stable security definer set search_path = '' as $$
  with s as (
    select p.id, p.participant_id, pa.name,
      coalesce(sum(e.points), 0)::int total,
      coalesce(sum(e.points) filter (where gq.round_id = ga.round_id), 0)::int rp
    from quiz.players p
    join quiz.games ga on ga.id = p.game_id
    join quiz.participants pa on pa.id = p.participant_id
    left join quiz.score_events e on e.player_id = p.id
    left join quiz.game_questions gq on gq.id = e.gq_id
    where p.game_id = g group by p.id, pa.name
  )
  select id, participant_id, name, total, rp,
    rank() over (order by total desc)::int, rank() over (order by total - rp desc)::int
  from s
$$;

create function quiz.max_stake(p uuid) returns int
language sql stable security definer set search_path = '' as $$
  select greatest(0, least(1000, floor(coalesce(sum(points), 0) / 2.0 / 10) * 10))::int from quiz.score_events where player_id = p
$$;

create function quiz.set_phase(g uuid, ph text, r uuid, q uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare secs int; d timestamptz;
begin
  if ph = 'open' then
    select qu.seconds into secs from quiz.game_questions gq join quiz.questions qu on qu.id = gq.question_id where gq.id = q;
    d := now() + make_interval(secs => secs);
  end if;
  update quiz.games set phase = ph, step = 0, round_id = r, gq_id = q, phase_at = now(),
    deadline = d, full_deadline = d, paused_left = null, version = version + 1 where id = g;
  if ph = 'aankondiging' then update quiz.game_questions set status = 'bezig' where id = q; end if;
end $$;

create function quiz.first_open(g uuid, r uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from quiz.game_questions where game_id = g and round_id = r and status = 'klaar' order by sort limit 1
$$;

create function quiz.next_round(g uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select r.id from quiz.rounds r join quiz.games ga on ga.id = g and ga.quiz_id = r.quiz_id
  where r.sort > coalesce((select sort from quiz.rounds where id = ga.round_id), -1)
    and quiz.first_open(g, r.id) is not null
  order by r.sort limit 1
$$;

create function quiz.after_question(ga quiz.games) returns void
language plpgsql security definer set search_path = '' as $$
declare q uuid;
begin
  q := quiz.first_open(ga.id, ga.round_id);
  if q is not null then perform quiz.set_phase(ga.id, 'aankondiging', ga.round_id, q);
  elsif quiz.next_round(ga.id) is not null then perform quiz.set_phase(ga.id, 'stand', ga.round_id, null);
  else perform quiz.set_phase(ga.id, 'finale', ga.round_id, null); end if;
end $$;

create function quiz.score(gq uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare q quiz.questions; s quiz.solutions; g uuid; ap uuid; fooled int;
begin
  select qu.* into q from quiz.game_questions x join quiz.questions qu on qu.id = x.question_id where x.id = gq;
  select * into s from quiz.solutions where question_id = q.id;
  select game_id into g from quiz.game_questions where id = gq;
  if exists (select 1 from quiz.score_events where gq_id = gq) then return; end if;

  if q.is_tiebreak then
    -- Alleen wie samen bovenaan staat, kan de beslissing winnen.
    insert into quiz.score_events (game_id, player_id, gq_id, points, reason)
    select g, player_id, gq, 10, 'beslissing' from (
      select a.player_id, rank() over (order by abs(a.number - s.number)) r from quiz.answers a
      join quiz.totals(g) t on t.player_id = a.player_id and t.rank = 1 where a.gq_id = gq) x where r = 1;
  elsif q.is_wager then
    insert into quiz.score_events (game_id, player_id, gq_id, points, reason)
    select g, st.player_id, gq, case when a.number = s.choice then st.amount else -st.amount end, 'inzet'
    from quiz.stakes st left join quiz.answers a on a.gq_id = gq and a.player_id = st.player_id
    where st.gq_id = gq and st.amount > 0;
  elsif q.kind = 'keuze' then
    -- Snelheid levert hooguit 20% extra op, afgerond op 5 punten.
    insert into quiz.score_events (game_id, player_id, gq_id, points, reason)
    select g, player_id, gq, q.points + (round(q.points * 0.2 * left_frac / 5) * 5)::int, 'goed'
    from quiz.answers where gq_id = gq and number = s.choice;
  elsif q.kind in ('getal', 'duur') then
    insert into quiz.score_events (game_id, player_id, gq_id, points, reason)
    select g, player_id, gq, (q.points * case when r = 1 then 1 when r <= 3 then 0.7 else 0.4 end)::int, 'schatting'
    from (select player_id, rank() over (order by abs(number - s.number)) r from quiz.answers where gq_id = gq) x where r <= 5;
  else
    select id into ap from quiz.players where game_id = g and participant_id = s.author;
    insert into quiz.score_events (game_id, player_id, gq_id, points, reason)
    select g, player_id, gq, q.points, 'goed' from quiz.answers
    where gq_id = gq and participant_id = s.author and player_id is distinct from ap;
    select count(*) into fooled from quiz.answers where gq_id = gq and participant_id <> s.author and player_id is distinct from ap;
    if ap is not null and fooled > 0 then
      insert into quiz.score_events (game_id, player_id, gq_id, points, reason) values (g, ap, gq, fooled * 10, 'bluf');
    end if;
  end if;
  insert into quiz.score_events (game_id, player_id, gq_id, points, reason)
  select e.game_id, e.player_id, gq, e.points, 'joker' from quiz.score_events e
  join quiz.jokers j on j.player_id = e.player_id and j.gq_id = gq where e.gq_id = gq;
end $$;

create function quiz.ms(t timestamptz) returns bigint language sql immutable set search_path = '' as $$ select (extract(epoch from t) * 1000)::bigint $$;

-- Wat iedereen mag zien. Het antwoord komt er pas bij vanaf 'onthulling'.
create function quiz.public_state(ga quiz.games) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q quiz.questions; s quiz.solutions; r quiz.rounds; o jsonb; qj jsonb; shown boolean; tl jsonb;
begin
  o := jsonb_build_object('id', ga.id, 'code', ga.code, 'phase', ga.phase, 'step', ga.step, 'version', ga.version, 'fx', ga.fx,
    'now', quiz.ms(clock_timestamp()), 'phaseAt', quiz.ms(ga.phase_at), 'deadline', quiz.ms(ga.deadline), 'pausedLeft', ga.paused_left,
    'title', (select title from quiz.quizzes where id = ga.quiz_id),
    'people', (select jsonb_agg(jsonb_build_object('id', pa.id, 'name', pa.name, 'joined', p.id is not null) order by pa.sort, pa.name)
      from quiz.participants pa left join quiz.players p on p.participant_id = pa.id and p.game_id = ga.id where pa.quiz_id = ga.quiz_id));
  if ga.round_id is not null then
    select * into r from quiz.rounds where id = ga.round_id;
    o := o || jsonb_build_object('round', jsonb_build_object('title', r.title, 'subtitle', r.subtitle, 'style', r.style, 'joker', r.joker,
      'nr', (select count(*) from quiz.rounds x where x.quiz_id = ga.quiz_id and x.sort <= r.sort and exists (select 1 from quiz.questions y where y.round_id = x.id)),
      'total', (select count(*) from quiz.rounds x where x.quiz_id = ga.quiz_id and exists (select 1 from quiz.questions y where y.round_id = x.id))));
  end if;
  if ga.gq_id is not null then
    select qu.* into q from quiz.game_questions x join quiz.questions qu on qu.id = x.question_id where x.id = ga.gq_id;
    shown := ga.phase in ('vraag','open','gesloten','onthulling');
    qj := jsonb_build_object('id', ga.gq_id, 'kind', q.kind, 'category', q.category, 'points', q.points, 'seconds', q.seconds, 'isWager', q.is_wager, 'isTiebreak', q.is_tiebreak,
      'jokers', (select coalesce(jsonb_agg(pa.name order by pa.name), '[]') from quiz.jokers j join quiz.players p on p.id = j.player_id join quiz.participants pa on pa.id = p.participant_id where j.gq_id = ga.gq_id),
      'nr', (select count(*) from quiz.game_questions x where x.game_id = ga.id and x.round_id = ga.round_id and x.status in ('bezig','gespeeld','ongeldig')),
      'total', (select count(*) from quiz.game_questions x where x.game_id = ga.id and x.round_id = ga.round_id and x.status in ('klaar','bezig','gespeeld','ongeldig')),
      'answered', (select coalesce(jsonb_agg(p.participant_id), '[]') from quiz.answers a join quiz.players p on p.id = a.player_id where a.gq_id = ga.gq_id));
    if shown then
      qj := qj || jsonb_build_object('prompt', q.prompt, 'image', q.image, 'audio', q.audio, 'unit', q.unit);
      if ga.phase <> 'vraag' then qj := qj || jsonb_build_object('options', q.options); end if;
    end if;
    if ga.phase in ('gesloten','onthulling') then
      if q.kind = 'keuze' then
        select jsonb_agg((select count(*) from quiz.answers a where a.gq_id = ga.gq_id and a.number = i) order by i) into tl
        from generate_series(0, jsonb_array_length(q.options) - 1) i;
      elsif q.kind = 'dossier' then
        select coalesce(jsonb_agg(jsonb_build_object('name', name, 'n', n) order by n desc, name), '[]') into tl from
          (select pa.name, count(*) n from quiz.answers a join quiz.participants pa on pa.id = a.participant_id where a.gq_id = ga.gq_id group by pa.name) x;
      else
        select coalesce(jsonb_agg(jsonb_build_object('name', pa.name, 'n', a.number) order by a.number), '[]') into tl
        from quiz.answers a join quiz.players p on p.id = a.player_id join quiz.participants pa on pa.id = p.participant_id where a.gq_id = ga.gq_id;
      end if;
      qj := qj || jsonb_build_object('tally', tl);
    end if;
    if ga.phase = 'onthulling' then
      select * into s from quiz.solutions where question_id = q.id;
      qj := qj || jsonb_build_object('answer', jsonb_build_object('choice', s.choice, 'number', s.number,
        'author', (select name from quiz.participants where id = s.author), 'explanation', s.explanation),
        'void', (select status = 'ongeldig' from quiz.game_questions where id = ga.gq_id),
        'winners', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'points', pts) order by pts desc, name), '[]') from
          (select pa.name, sum(e.points)::int pts from quiz.score_events e join quiz.players p on p.id = e.player_id
           join quiz.participants pa on pa.id = p.participant_id where e.gq_id = ga.gq_id group by pa.name having sum(e.points) <> 0) w));
    end if;
    o := o || jsonb_build_object('q', qj);
  end if;
  if ga.phase = 'stand' or ga.phase = 'finale' then
    -- In de finale gaan alleen onthulde plaatsen mee: eerst alles onder de top 3, dan 3, 2 en 1.
    o := o || jsonb_build_object('standings', (select coalesce(jsonb_agg(jsonb_build_object('name', case when hid then null else name end,
        'total', case when hid then null else total end, 'round', case when hid then null else round_points end,
        'rank', rank, 'prev', case when hid then null else prev_rank end, 'pos', pos) order by pos), '[]')
      from (select t.*, row_number() over (order by total desc, name) pos,
              ga.phase = 'finale' and row_number() over (order by total desc, name) <= 3 - ga.step hid from quiz.totals(ga.id) t) z));
  end if;
  return o;
end $$;

-- ---------- wat de browser mag aanroepen ----------

create function public.quiz_scherm(p_code text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare ga quiz.games;
begin
  if coalesce(p_code, '') = '' then select g.* into ga from quiz.games g join quiz.settings s on s.active_game = g.id;
  else select g.* into ga from quiz.games g join quiz.settings s on s.active_game = g.id where g.code = upper(trim(p_code)); end if;
  if ga.id is null then raise exception 'Deze spelcode klopt niet. Kijk op de televisie.'; end if;
  return quiz.public_state(ga);
end $$;

create function public.quiz_deelnemen(p_code text, p_participant uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare ga quiz.games; t uuid;
begin
  select g.* into ga from quiz.games g join quiz.settings s on s.active_game = g.id where g.code = upper(trim(p_code));
  if ga.id is null then raise exception 'Deze spelcode klopt niet. Kijk op de televisie.'; end if;
  if not exists (select 1 from quiz.participants where id = p_participant and quiz_id = ga.quiz_id) then raise exception 'Deze naam hoort niet bij de quiz.'; end if;
  insert into quiz.players (game_id, participant_id) values (ga.id, p_participant) 
    on conflict (game_id, participant_id) do update set token = gen_random_uuid(), released = false, last_seen = now() where players.released
    returning token into t;
  if t is null then raise exception 'Deze naam is al gekozen. Ben jij dit echt? Vraag de quizmaster om je naam vrij te geven.'; end if;
  perform quiz.ping(ga.id);
  return t;
end $$;

create function public.quiz_speler(p_token uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p quiz.players; ga quiz.games; o jsonb; me jsonb; a quiz.answers; t record;
begin
  update quiz.players set last_seen = now() where token = p_token and game_id = (select active_game from quiz.settings) returning * into p;
  -- Leeg betekent: opnieuw aanmelden (naam vrijgegeven of nieuwe quiz gestart).
  if p.id is null then return null; end if;
  select * into ga from quiz.games where id = p.game_id;
  o := quiz.public_state(ga);
  -- Wie stemde of gokte hoort op de tv, niet in de gegevens op de telefoon.
  if o ? 'q' then o := jsonb_set(o, '{q}', (o->'q') - 'answered' - 'tally' - 'winners'); end if;
  o := o - 'standings';
  me := jsonb_build_object('id', p.participant_id, 'name', (select name from quiz.participants where id = p.participant_id));
  if ga.gq_id is not null then
    select * into a from quiz.answers where gq_id = ga.gq_id and player_id = p.id;
    me := me || jsonb_build_object('answer', a.number, 'pick', a.participant_id, 'answered', a.player_id is not null,
      'stake', (select amount from quiz.stakes where gq_id = ga.gq_id and player_id = p.id));
    me := me || jsonb_build_object('joker', (select case when gq_id = ga.gq_id then 'nu' else 'op' end from quiz.jokers where player_id = p.id));
    if ga.phase = 'aankondiging' and (o->'q'->>'isWager')::boolean then
      me := me || jsonb_build_object('maxStake', quiz.max_stake(p.id), 'total', (select coalesce(sum(points), 0) from quiz.score_events where player_id = p.id));
    end if;
    if ga.phase = 'onthulling' then
      me := me || jsonb_build_object('points', (select coalesce(sum(points), 0) from quiz.score_events where gq_id = ga.gq_id and player_id = p.id),
        'reason', (select reason from quiz.score_events where gq_id = ga.gq_id and player_id = p.id order by id limit 1));
    end if;
  end if;
  if ga.phase = 'stand' or (ga.phase = 'finale' and ga.step >= 3) then
    select * into t from quiz.totals(ga.id) x where x.player_id = p.id;
    me := me || jsonb_build_object('total', t.total, 'rank', t.rank, 'prev', t.prev_rank, 'round', t.round_points,
      'players', (select count(*) from quiz.players where game_id = ga.id));
  end if;
  return o || jsonb_build_object('me', me);
end $$;

create function public.quiz_inzet(p_token uuid, p_amount int) returns void
language plpgsql security definer set search_path = '' as $$
declare p quiz.players; ga quiz.games;
begin
  select * into p from quiz.players where token = p_token;
  select * into ga from quiz.games where id = p.game_id for update;
  if ga.phase is distinct from 'aankondiging' or not exists (select 1 from quiz.game_questions x join quiz.questions q on q.id = x.question_id where x.id = ga.gq_id and q.is_wager) then
    raise exception 'Inzetten kan nu niet meer.'; end if;
  if p_amount is null or p_amount < 0 or p_amount > quiz.max_stake(p.id) then raise exception 'Je kunt maximaal % punten inzetten.', quiz.max_stake(p.id); end if;
  insert into quiz.stakes values (ga.gq_id, p.id, p_amount) on conflict (gq_id, player_id) do update set amount = excluded.amount;
  perform quiz.ping(ga.id, false);
end $$;

create function public.quiz_joker(p_token uuid, p_aan boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare p quiz.players; ga quiz.games;
begin
  select * into p from quiz.players where token = p_token;
  select * into ga from quiz.games where id = p.game_id for update;
  if ga.phase is distinct from 'aankondiging' or not exists (select 1 from quiz.game_questions x join quiz.questions q on q.id = x.question_id
      join quiz.rounds r on r.id = x.round_id where x.id = ga.gq_id and r.joker and q.kind <> 'dossier' and not q.is_wager and not q.is_tiebreak) then
    raise exception 'Je joker kan nu niet.'; end if;
  if p_aan then
    insert into quiz.jokers values (p.id, ga.gq_id) on conflict do nothing;
    if not exists (select 1 from quiz.jokers where player_id = p.id and gq_id = ga.gq_id) then raise exception 'Je joker is al gebruikt.'; end if;
  else delete from quiz.jokers where player_id = p.id and gq_id = ga.gq_id; end if;
  perform quiz.ping(ga.id);
end $$;

create function public.quiz_antwoord(p_token uuid, p_question uuid, p_number numeric default null, p_participant uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare p quiz.players; ga quiz.games; q quiz.questions; lf numeric; ended boolean := false;
begin
  select * into p from quiz.players where token = p_token;
  if p.id is null then raise exception 'Je bent niet aangemeld.'; end if;
  select * into ga from quiz.games where id = p.game_id for update;
  if ga.phase <> 'open' or ga.gq_id is distinct from p_question then raise exception 'De tijd is om.'; end if;
  if ga.paused_left is not null then raise exception 'De quiz staat even op pauze.'; end if;
  -- Eén seconde speling voor de verbinding.
  if now() > ga.deadline + interval '1 second' then raise exception 'De tijd is om.'; end if;
  select qu.* into q from quiz.game_questions x join quiz.questions qu on qu.id = x.question_id where x.id = ga.gq_id;
  if q.kind = 'keuze' and (p_number is null or p_number <> floor(p_number) or p_number < 0 or p_number >= jsonb_array_length(q.options)) then raise exception 'Kies een van de antwoorden.'; end if;
  if q.kind in ('getal','duur') and (p_number is null or p_number = 'NaN'::numeric or abs(p_number) > 1e12) then raise exception 'Vul een getal in.'; end if;
  if q.kind = 'dossier' then
    if not exists (select 1 from quiz.participants where id = p_participant and quiz_id = ga.quiz_id) then raise exception 'Kies een naam.'; end if;
    if exists (select 1 from quiz.answers where gq_id = ga.gq_id and player_id = p.id) then raise exception 'Je stem staat al vast.'; end if;
  end if;
  lf := least(1, greatest(0, extract(epoch from ga.full_deadline - now()) / greatest(1, q.seconds)));
  insert into quiz.answers (gq_id, player_id, number, participant_id, left_frac)
  values (ga.gq_id, p.id, case when q.kind <> 'dossier' then p_number end, case when q.kind = 'dossier' then p_participant end, lf)
  on conflict (gq_id, player_id) do update set number = excluded.number, left_frac = excluded.left_frac, at = now();
  -- Iedereen klaar: de klok springt naar 3 seconden, zodat je nog net kunt wijzigen.
  if not exists (select 1 from quiz.players x where x.game_id = ga.id and not exists (select 1 from quiz.answers a where a.gq_id = ga.gq_id and a.player_id = x.id))
     and ga.deadline > now() + interval '3 seconds' then
    update quiz.games set deadline = now() + interval '3 seconds', version = version + 1 where id = ga.id;
    ended := true;
  end if;
  perform quiz.ping(ga.id, ended);
end $$;

-- Elk scherm mag dit seintje geven; de database controleert zelf of de tijd echt om is.
create function public.quiz_tijd_om(p_game uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare ga quiz.games;
begin
  select * into ga from quiz.games where id = p_game and phase = 'open' and paused_left is null and deadline + interval '1 second' < now() for update skip locked;
  if ga.id is null then return; end if;
  perform quiz.set_phase(ga.id, 'gesloten', ga.round_id, ga.gq_id);
  perform quiz.ping(ga.id);
end $$;

-- ---------- quizmaster ----------

create function public.regie_login(p_password text, p_setup text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare s quiz.settings; t uuid;
begin
  select * into s from quiz.settings for update;
  if s.host_hash is null then
    if s.setup_code is null or p_setup is distinct from s.setup_code then perform pg_sleep(0.5); raise exception 'De startcode klopt niet.'; end if;
    if length(coalesce(p_password, '')) < 8 then raise exception 'Kies een wachtwoord van minstens 8 tekens.'; end if;
    update quiz.settings set host_hash = extensions.crypt(p_password, extensions.gen_salt('bf', 10)), setup_code = null where id = 1;
  elsif extensions.crypt(coalesce(p_password, ''), s.host_hash) <> s.host_hash then
    perform pg_sleep(0.7); raise exception 'Het wachtwoord klopt niet.';
  end if;
  insert into quiz.host_sessions default values returning token into t;
  return t;
end $$;

create function public.regie_eerste_keer() returns boolean
language plpgsql security definer set search_path = '' as $$ begin
  return (select host_hash is null from quiz.settings);
end $$;

create function public.regie_start(p_host uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare z uuid; g uuid; c text := ''; abc text := 'ABCDEFGHJKLMNPQRSTUVWXYZ'; i int; old uuid;
begin
  perform quiz.host(p_host);
  select id into z from quiz.quizzes order by created_at desc limit 1;
  if z is null then raise exception 'Er staat nog geen quiz in de database.'; end if;
  select active_game into old from quiz.settings;
  for i in 1..4 loop c := c || substr(abc, 1 + get_byte(extensions.gen_random_bytes(1), 0) % 24, 1); end loop;
  insert into quiz.games (quiz_id, code) values (z, c) returning id into g;
  insert into quiz.game_questions (game_id, question_id, round_id, sort, status)
  select g, q.id, q.round_id, q.sort, case when q.reserve or q.is_tiebreak then 'reserve' else 'klaar' end
  from quiz.questions q join quiz.rounds r on r.id = q.round_id where r.quiz_id = z;
  update quiz.settings set active_game = g where id = 1;
  if old is not null then perform quiz.ping(old); end if;
end $$;

create function public.regie_stand(p_host uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare ga quiz.games; o jsonb;
begin
  perform quiz.host(p_host);
  select g.* into ga from quiz.games g join quiz.settings s on s.active_game = g.id;
  if ga.id is null then return jsonb_build_object('leeg', true); end if;
  o := quiz.public_state(ga);
  -- Tijdens het stemmen ziet ook de quizmaster alleen wie klaar is.
  return o || jsonb_build_object('host', jsonb_build_object(
    'players', (select coalesce(jsonb_agg(jsonb_build_object('id', t.player_id, 'pid', t.participant_id, 'name', t.name, 'total', t.total, 'rank', t.rank,
        'online', p.last_seen > now() - interval '25 seconds', 'staked', exists (select 1 from quiz.stakes st where st.gq_id = ga.gq_id and st.player_id = p.id)) order by t.rank, t.name), '[]')
      from quiz.totals(ga.id) t join quiz.players p on p.id = t.player_id),
    'solution', (select jsonb_build_object('prompt', q.prompt, 'options', q.options, 'choice', s.choice, 'number', s.number, 'explanation', s.explanation, 'note', s.host_note,
        'author', (select name from quiz.participants where id = s.author))
      from quiz.game_questions x join quiz.questions q on q.id = x.question_id left join quiz.solutions s on s.question_id = q.id where x.id = ga.gq_id),
    'tie', ga.phase = 'finale' and ga.step <= 2 and (select count(*) > 1 from quiz.totals(ga.id) where rank = 1)
      and exists (select 1 from quiz.game_questions x join quiz.questions q on q.id = x.question_id where x.game_id = ga.id and q.is_tiebreak and x.status = 'reserve'),
    'list', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'round', r.title, 'prompt', q.prompt, 'kind', q.kind, 'points', q.points, 'status', x.status) order by r.sort, x.sort), '[]')
      from quiz.game_questions x join quiz.questions q on q.id = x.question_id join quiz.rounds r on r.id = x.round_id where x.game_id = ga.id),
    'log', (select coalesce(jsonb_agg(jsonb_build_object('action', action, 'detail', detail, 'at', quiz.ms(at)) order by id desc), '[]')
      from (select * from quiz.host_actions where game_id = ga.id order by id desc limit 15) l)));
end $$;

-- De grote knop. p_version voorkomt dat dubbel tikken twee stappen zet.
create function public.regie_volgende(p_host uuid, p_version int) returns void
language plpgsql security definer set search_path = '' as $$
declare ga quiz.games; r uuid;
begin
  perform quiz.host(p_host);
  select g.* into ga from quiz.games g join quiz.settings s on s.active_game = g.id for update of g;
  if ga.version <> p_version then return; end if;
  if ga.paused_left is not null then raise exception 'De quiz staat op pauze. Hervat eerst.'; end if;
  case ga.phase
    when 'lobby', 'stand' then
      r := quiz.next_round(ga.id);
      if r is null then perform quiz.set_phase(ga.id, 'finale', ga.round_id, null);
      else perform quiz.set_phase(ga.id, 'ronde', r, null); end if;
    when 'ronde' then perform quiz.after_question(ga);
    when 'aankondiging' then perform quiz.set_phase(ga.id, 'vraag', ga.round_id, ga.gq_id);
    when 'vraag' then perform quiz.set_phase(ga.id, 'open', ga.round_id, ga.gq_id);
    when 'open' then perform quiz.set_phase(ga.id, 'gesloten', ga.round_id, ga.gq_id);
    when 'gesloten' then
      perform quiz.score(ga.gq_id);
      update quiz.game_questions set status = 'gespeeld' where id = ga.gq_id;
      perform quiz.set_phase(ga.id, 'onthulling', ga.round_id, ga.gq_id);
    when 'onthulling' then perform quiz.after_question(ga);
    when 'finale' then
      if ga.step >= 3 then return; end if;
      update quiz.games set step = step + 1, phase_at = now(), version = version + 1 where id = ga.id;
  end case;
  perform quiz.ping(ga.id);
end $$;

create function public.regie_actie(p_host uuid, p_action text, p_id uuid default null, p_points int default null) returns void
language plpgsql security definer set search_path = '' as $$
declare ga quiz.games; gq quiz.game_questions; other quiz.game_questions; who text;
begin
  perform quiz.host(p_host);
  select g.* into ga from quiz.games g join quiz.settings s on s.active_game = g.id for update of g;
  if p_action in ('reset', 'corrigeer', 'vrijgeven') then
    select pa.name into who from quiz.players p join quiz.participants pa on pa.id = p.participant_id where p.id = p_id and p.game_id = ga.id;
    if who is null then raise exception 'Deze speler doet niet mee.'; end if;
  elsif p_action in ('omhoog', 'omlaag', 'inzetten', 'reserve') then
    select * into gq from quiz.game_questions where id = p_id and game_id = ga.id;
    if gq.id is null or gq.status not in ('klaar', 'reserve') then raise exception 'Deze vraag is al geweest.'; end if;
  end if;
  case p_action
    when 'pauze' then
      if ga.phase <> 'open' or ga.paused_left is not null then return; end if;
      update quiz.games set paused_left = greatest(0, extract(epoch from deadline - now())), version = version + 1 where id = ga.id;
    when 'hervat' then
      if ga.paused_left is null then return; end if;
      update quiz.games set deadline = now() + make_interval(secs => ga.paused_left),
        full_deadline = full_deadline + (now() + make_interval(secs => ga.paused_left) - deadline), paused_left = null, version = version + 1 where id = ga.id;
    when 'heropen' then
      if ga.phase <> 'gesloten' then raise exception 'Heropenen kan alleen vóór de onthulling.'; end if;
      update quiz.games set phase = 'open', phase_at = now(), deadline = now() + interval '15 seconds', full_deadline = now() + interval '15 seconds', version = version + 1 where id = ga.id;
      perform quiz.log(ga.id, 'Vraag heropend');
    when 'overslaan' then
      if ga.phase not in ('aankondiging','vraag','open','gesloten') then raise exception 'Er is nu geen vraag om over te slaan.'; end if;
      update quiz.game_questions set status = 'overgeslagen' where id = ga.gq_id;
      delete from quiz.jokers where gq_id = ga.gq_id;
      perform quiz.log(ga.id, 'Vraag overgeslagen');
      perform quiz.after_question(ga);
    when 'beslissing' then
      select x.* into gq from quiz.game_questions x join quiz.questions q on q.id = x.question_id where x.game_id = ga.id and q.is_tiebreak and x.status = 'reserve' limit 1;
      if ga.phase <> 'finale' or ga.step > 2 or gq.id is null then raise exception 'Een beslissingsvraag kan nu niet.'; end if;
      perform quiz.log(ga.id, 'Beslissingsvraag gespeeld');
      perform quiz.set_phase(ga.id, 'aankondiging', gq.round_id, gq.id);
    when 'ongeldig' then
      if ga.phase <> 'onthulling' then raise exception 'Ongeldig verklaren kan direct na de onthulling.'; end if;
      if (select status from quiz.game_questions where id = ga.gq_id) = 'ongeldig' then return; end if;
      insert into quiz.score_events (game_id, player_id, gq_id, points, reason) select game_id, player_id, gq_id, -points, 'ongeldig' from quiz.score_events where gq_id = ga.gq_id;
      update quiz.game_questions set status = 'ongeldig' where id = ga.gq_id;
      update quiz.games set version = version + 1 where id = ga.id;
      delete from quiz.jokers where gq_id = ga.gq_id;
      perform quiz.log(ga.id, 'Vraag ongeldig verklaard');
    when 'reset' then
      if ga.phase <> 'open' then raise exception 'Een antwoord wissen kan alleen zolang de vraag open is.'; end if;
      delete from quiz.answers where gq_id = ga.gq_id and player_id = p_id;
      perform quiz.log(ga.id, 'Antwoord gewist', who);
    when 'corrigeer' then
      if coalesce(p_points, 0) = 0 or abs(p_points) > 5000 then raise exception 'Vul een aantal punten in, hooguit 5000.'; end if;
      insert into quiz.score_events (game_id, player_id, points, reason) values (ga.id, p_id, p_points, 'correctie');
      perform quiz.log(ga.id, 'Score aangepast', who || ' ' || to_char(p_points, 'SG9999'));
    when 'vrijgeven' then
      -- Score blijft staan; het oude toestel verliest de toegang en de speler meldt zich opnieuw aan.
      update quiz.players set token = gen_random_uuid(), released = true, last_seen = 'epoch' where id = p_id;
      perform quiz.log(ga.id, 'Naam vrijgegeven', who);
    when 'opnieuw' then
      update quiz.games set fx = fx + 1 where id = ga.id;
    when 'reserve' then update quiz.game_questions set status = 'reserve' where id = gq.id;
    when 'inzetten' then update quiz.game_questions set status = 'klaar' where id = gq.id;
    when 'omhoog', 'omlaag' then
      if p_action = 'omhoog' then
        select * into other from quiz.game_questions where game_id = ga.id and round_id = gq.round_id and sort < gq.sort and status in ('klaar','reserve') order by sort desc limit 1;
      else
        select * into other from quiz.game_questions where game_id = ga.id and round_id = gq.round_id and sort > gq.sort and status in ('klaar','reserve') order by sort limit 1;
      end if;
      if other.id is null then return; end if;
      update quiz.game_questions set sort = case when id = gq.id then other.sort else gq.sort end where id in (gq.id, other.id);
    else raise exception 'Onbekende actie.';
  end case;
  perform quiz.ping(ga.id);
end $$;

-- ---------- inhoud inlezen (alleen via het databasebeheer) ----------

-- Leest vragen.json in. Onvolledige vragen worden overgeslagen en teruggemeld.
create function quiz.importeer(d jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare z uuid; r jsonb; q jsonb; rid uuid; qid uuid; i int := 0; j int; k text; au uuid; ch int; missed text := ''; n int := 0; last int; rest jsonb;
begin
  insert into quiz.quizzes (title, created_at) values (coalesce(d->>'titel', 'Kerstquiz 2026'), clock_timestamp()) returning id into z;
  insert into quiz.participants (quiz_id, name, full_name, sort) select z, split_part(x, ' ', 1), x, o from jsonb_array_elements_text(d->'spelers') with ordinality t(x, o);
  last := jsonb_array_length(d->'rondes');
  for r in select * from jsonb_array_elements(d->'rondes') loop
    i := i + 1; j := 0; rest := r->'vragen';
    -- Losse reservevragen horen bij ronde 3, de beslissingsvraag bij de finale.
    if i = 3 then rest := rest || (select coalesce(jsonb_agg(x || '{"reserve": true}'), '[]') from jsonb_array_elements(d->'reserve') x); end if;
    if i = last and d ? 'beslissingsvraag' then rest := rest || jsonb_build_array(d->'beslissingsvraag' || '{"beslissing": true}'); end if;
    insert into quiz.rounds (quiz_id, sort, title, subtitle, joker, style) values (z, i, r->>'naam', r->>'ondertitel', coalesce((r->>'joker')::boolean, false),
      case when i = last then 'finale' when not exists (select 1 from jsonb_array_elements(r->'vragen') x where x->>'type' <> 'dossier') then 'dossier' else 'standaard' end)
      returning id into rid;
    for q in select * from jsonb_array_elements(rest) loop
      j := j + 1; au := null; ch := null;
      k := case q->>'type' when 'meerkeuze' then 'keuze' when 'dossier' then 'dossier'
        when 'schatten' then case when q->>'eenheid' = 'minuten' then 'duur' else 'getal' end end;
      if k is null then raise exception '%: onbekend type %', q->>'id', q->>'type'; end if;
      if k = 'dossier' then
        select id into au from quiz.participants where quiz_id = z and coalesce(q->>'schrijver', q->>'antwoord') in (name, full_name);
      elsif k = 'keuze' then
        select o - 1 into ch from jsonb_array_elements_text(q->'opties') with ordinality t(x, o) where x = q->>'antwoord';
      end if;
      if coalesce(q->>'vraag', '') = '' or (k = 'dossier' and au is null) or (k = 'keuze' and ch is null) or (k in ('duur', 'getal') and q->>'antwoord' is null) then
        missed := missed || ' ' || (q->>'id'); continue;
      end if;
      insert into quiz.questions (round_id, sort, kind, category, prompt, options, points, seconds, image, audio, unit, is_wager, reserve, is_tiebreak)
      values (rid, j, k, q->>'categorie', q->>'vraag', coalesce(q->'opties', '[]'), coalesce((q->>'punten')::int, 0), coalesce((q->>'tijd_seconden')::int, 30),
        q->>'afbeelding', q->>'geluid', q->>'eenheid', coalesce((q->>'inzet')::boolean, false), coalesce((q->>'reserve')::boolean, false), coalesce((q->>'beslissing')::boolean, false))
      returning id into qid;
      insert into quiz.solutions values (qid, ch, case when k in ('duur', 'getal') then (q->>'antwoord')::numeric end, au, q->>'uitleg', nullif(q->>'notitie', ''));
      n := n + 1;
    end loop;
  end loop;
  return n || ' vragen ingelezen. Onvolledig en overgeslagen:' || coalesce(nullif(missed, ''), ' geen');
end $$;

-- ---------- rechten ----------

revoke all on all tables in schema quiz from public, anon, authenticated;
revoke execute on all functions in schema quiz from public, anon, authenticated;
do $$ declare f record; begin
  for f in select p.oid::regprocedure s from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname like 'quiz\_%' or p.proname like 'regie\_%') loop
    execute format('revoke execute on function %s from public, authenticated', f.s);
    execute format('grant execute on function %s to anon', f.s);
  end loop;
end $$;

-- Browsers mogen seintjes ontvangen. Er is bewust geen insert-regel, dus versturen kan niet.
create policy "quiz seintjes ontvangen" on realtime.messages for select to anon
using ((select realtime.topic()) like 'spel:%' or (select realtime.topic()) like 'regie:%');
