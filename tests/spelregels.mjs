// Speelt een hele quiz door tegen de lokale database en controleert punten, volgorde en beveiliging.
import { createClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const DB = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', URL = 'http://127.0.0.1:54321', KEY = process.env.KEY;
const sql = (q) => execFileSync('psql', [DB, '-qAtc', q], { encoding: 'utf8' }).trim();
const db = createClient(URL, KEY);
const rpc = async (f, a = {}) => { const { data, error } = await db.rpc(f, a); if (error) throw new Error(error.message); return data; };
const fails = (p, re) => assert.rejects(p, (e) => re.test(e.message) || assert.fail(e.message));
let n = 0; const ok = (t) => console.log('ok', ++n, t);

sql(`update quiz.settings set host_hash=null, setup_code='start123', active_game=null`);
console.log(sql(`select quiz.importeer($q$${readFileSync('tests/voorbeeld.json', 'utf8')}$q$::jsonb)`));

// Beveiliging
await fails(rpc('regie_login', { p_password: 'langgenoeg', p_setup: 'fout' }), /startcode/);
await fails(rpc('regie_login', { p_password: 'kort', p_setup: 'start123' }), /8 tekens/);
const h = await rpc('regie_login', { p_password: 'geheim-wachtwoord', p_setup: 'start123' });
await fails(rpc('regie_login', { p_password: 'geraden123' }), /klopt niet/);
await fails(rpc('regie_stand', { p_host: crypto.randomUUID() }), /opnieuw in/);
await fails(rpc('importeer', { d: {} }), /find the function/);
for (const t of ['solutions', 'questions', 'answers']) {
  const { data, error } = await db.from(t).select(); assert(error && !data);
  const x = await db.schema('quiz').from(t).select(); assert(x.error && !x.data);
}
ok('tabellen, antwoorden en regie zijn dicht');

await rpc('regie_start', { p_host: h });
const host = () => rpc('regie_stand', { p_host: h });
const next = async () => { const s = await host(); await rpc('regie_volgende', { p_host: h, p_version: s.version }); return host(); };
const act = (a, id = null, pts = null) => rpc('regie_actie', { p_host: h, p_action: a, p_id: id, p_points: pts });
let s = await host();
const P = {};
await Promise.all(s.people.map(async (p) => { P[p.name] = { pid: p.id, tok: await rpc('quiz_deelnemen', { p_code: s.code.toLowerCase(), p_participant: p.id }) }; }));
await fails(rpc('quiz_deelnemen', { p_code: s.code, p_participant: s.people[0].id }), /al gekozen/);
const me = (x) => rpc('quiz_speler', { p_token: P[x].tok });
const ans = (x, num, who = null) => me(x).then((m) => rpc('quiz_antwoord', { p_token: P[x].tok, p_question: m.q.id, p_number: num, p_participant: who && P[who].pid }));
const names = Object.keys(P);
const total = (st, x) => st.host.players.find((p) => p.name === x).total;
ok('tien spelers tegelijk aangemeld');

// Realtime: seintjes komen aan, spelers kunnen er zelf geen versturen
let pings = 0;
const ch = db.channel('spel:' + s.id, { config: { private: true } }).on('broadcast', { event: 'nieuw' }, () => pings++);
await new Promise((r, j) => ch.subscribe((st, e) => st === 'SUBSCRIBED' ? r() : st !== 'CLOSED' && j(new Error(st + ' ' + e?.message))));
const spy = createClient(URL, KEY); let forged = 0; ch.on('broadcast', { event: 'vals' }, () => forged++);
const sc = spy.channel('spel:' + s.id, { config: { private: true } });
await new Promise((r) => sc.subscribe((st) => st === 'SUBSCRIBED' && r()));
await sc.send({ type: 'broadcast', event: 'vals', payload: {} });

s = await next(); assert.equal(s.phase, 'ronde');
s = await next(); assert.equal(s.phase, 'aankondiging');
await new Promise((r) => setTimeout(r, 800)); assert(pings >= 2, 'geen seintjes'); assert.equal(forged, 0);
ok('realtime werkt en is alleen-lezen');

// Vraag 1: meerkeuze, joker, wijzigen, dubbel tikken
await rpc('quiz_joker', { p_token: P.Anna.tok, p_aan: true });
let m = await me('Cem'); assert(!('prompt' in m.q));
const v = s.version; await Promise.all([1, 2, 3].map(() => rpc('regie_volgende', { p_host: h, p_version: v })));
s = await host(); assert.equal(s.phase, 'vraag'); ok('drie keer tikken zet één stap');
m = await me('Cem'); assert(m.q.prompt && !m.q.options); await fails(ans('Cem', 0), /tijd is om/);
await fails(rpc('quiz_joker', { p_token: P.Cem.tok, p_aan: true }), /kan nu niet/);
s = await next();
await fails(ans('Cem', 9), /Kies een/);
await ans('Cem', 1); await ans('Cem', 0); await ans('Anna', 0); await ans('Bram', 1);
for (const st of [await me('Cem'), await rpc('quiz_scherm', { p_code: s.code })]) assert(!/"(answer|choice|solution|tally)":\s*(\{|\d+\.|\[)/.test(JSON.stringify(st.q)) && !st.host, 'lek');
assert(!JSON.stringify(await me('Cem')).includes('Rustig voorlezen'));
await act('pauze'); await fails(ans('Dirk', 0), /pauze/); await fails(rpc('regie_volgende', { p_host: h, p_version: (await host()).version }), /pauze/); await act('hervat');
s = await next(); assert.equal(s.phase, 'gesloten'); assert.deepEqual(s.q.tally, [2, 1, 0, 0]); assert(!s.q.answer);
s = await next(); assert.equal(s.q.answer.choice, 0);
assert.equal(total(s, 'Anna'), 240); assert.equal(total(s, 'Cem'), 120); assert.equal(total(s, 'Bram'), 0);
m = await me('Anna'); assert.equal(m.me.points, 240); assert.equal(m.me.joker, 'nu'); assert(!('total' in m.me));
ok('meerkeuze: snelheid, joker en wijzigen');

// Vraag 2: schatten met gelijke stand; iedereen klaar verkort de klok; sluit vanzelf
s = await next(); await fails(rpc('quiz_joker', { p_token: P.Anna.tok, p_aan: true }), /al gebruikt/);
await next(); await next();
const g = { Anna: 100, Bram: 90, Cem: 110, Dirk: 130, Eva: 140, Finn: 200, Gijs: 5, Hugo: 300, Iris: 1000, Thomas: 2000 };
const before = names.reduce((o, x) => (o[x] = total(s, x), o), {});
await Promise.all(names.map((x) => ans(x, g[x])));
s = await host(); assert(s.deadline - s.now <= 3000); await rpc('quiz_tijd_om', { p_game: s.id }); assert.equal((await host()).phase, 'open');
await new Promise((r) => setTimeout(r, 4300)); await Promise.all([1, 2, 3].map(() => rpc('quiz_tijd_om', { p_game: s.id })));
s = await host(); assert.equal(s.phase, 'gesloten');
s = await next();
const got = Object.fromEntries(names.map((x) => [x, total(s, x) - before[x]]));
assert.deepEqual(got, { Anna: 300, Bram: 210, Cem: 210, Dirk: 120, Eva: 120, Finn: 0, Gijs: 0, Hugo: 0, Iris: 0, Thomas: 0 });
ok('schatten: verdeling en automatisch sluiten');
await act('ongeldig'); await act('ongeldig'); s = await host(); assert.equal(total(s, 'Bram'), 0); assert.equal(total(s, 'Anna'), 240); ok('ongeldig verklaren draait punten één keer terug');

// Vraag 3 overslaan -> stand; lege ronde valt weg
s = await next(); await act('overslaan'); s = await host(); assert.equal(s.phase, 'stand'); assert.equal(s.standings[0].name, 'Anna');
{
  // Drankregel: gelijke scores gelijk behandeld, nooit allebei, telefoon en tv zeggen hetzelfde
  const r = s.standings, deel = r.filter((x) => x.drank === 'deelt'), drink = r.filter((x) => x.drank === 'drinkt');
  assert(deel.length >= 1 && drink.length >= 3 && deel.every((x) => x.rank <= 3));
  const grens = Math.max(...drink.map((x) => x.total)); assert(r.filter((x) => !x.drank).every((x) => x.total > grens));
  for (const x of r) assert.equal((await me(x.name)).me.drank, x.drank);
  await act('drank'); assert((await host()).standings.every((x) => !x.drank)); assert(!(await me('Anna')).me.drank); await act('drank'); s = await host();
  ok('drankregel, ook uit te zetten');
}
m = await me('Anna'); assert.equal(m.me.rank, 1); assert(!m.standings);
s = await next(); assert.equal(s.round.title, 'Het Geheime Dossier'); ok('overslaan, tussenstand en lege ronde');

// Dossier
s = await next(); await fails(rpc('quiz_joker', { p_token: P.Bram.tok, p_aan: true }), /kan nu niet/); await next(); await next();
await ans('Bram', null, 'Bram'); await ans('Anna', null, 'Bram'); await fails(ans('Anna', null, 'Cem'), /staat al vast/);
s = await host(); const anna = s.host.players.find((p) => p.name === 'Anna').id;
assert(!JSON.stringify(await rpc('quiz_scherm')).includes('author'));
await act('reset', anna); await ans('Anna', null, 'Cem'); await ans('Cem', null, 'Bram'); await ans('Dirk', null, 'Cem');
s = await next(); assert.deepEqual(s.q.tally, [{ name: 'Bram', n: 2 }, { name: 'Cem', n: 2 }]);
await fails(act('reset', anna), /zolang de vraag open/);
s = await next(); assert.equal(s.q.answer.author, 'Bram'); assert.equal(total(s, 'Bram'), 20); assert.equal(total(s, 'Cem'), 320); assert.equal(total(s, 'Anna'), 240);
ok('dossier: schrijver, bluf, vaste stem en reset');

// Finale: inzet en beslissing
await act('corrigeer', anna, 80); s = await next(); assert.equal(s.phase, 'stand'); await next(); s = await next();
m = await me('Cem'); assert.equal(m.me.maxStake, 160); await fails(rpc('quiz_inzet', { p_token: P.Cem.tok, p_amount: 170 }), /maximaal 160/);
await fails(rpc('quiz_inzet', { p_token: P.Cem.tok, p_amount: -5 }), /maximaal/);
await rpc('quiz_inzet', { p_token: P.Cem.tok, p_amount: 160 }); await rpc('quiz_inzet', { p_token: P.Anna.tok, p_amount: 100 }); await rpc('quiz_inzet', { p_token: P.Bram.tok, p_amount: 10 });
await next(); await next(); await ans('Cem', 1); await ans('Anna', 1); await next(); s = await next();
assert.equal(total(s, 'Cem'), 480); assert.equal(total(s, 'Anna'), 420); assert.equal(total(s, 'Bram'), 10); ok('inzet: erbij, eraf en maximum');
await act('corrigeer', anna, 60); s = await next(); assert.equal(s.phase, 'finale'); assert(s.host.tie);
assert.deepEqual(s.standings.slice(0, 3).map((x) => x.name), [null, null, null]); assert.equal(s.standings[3].name !== null, true);
await act('beslissing'); await next(); await next(); await ans('Cem', 2000); await ans('Anna', 2250); await ans('Dirk', 2300); await next(); s = await next();
assert.equal(total(s, 'Anna'), 490); assert.equal(total(s, 'Cem'), 480); assert.equal(total(s, 'Dirk'), 0);
s = await next(); assert.equal(s.phase, 'finale'); assert(!s.host.tie); await next(); await next(); s = await next();
assert.deepEqual([s.step, s.standings[0].name], [3, 'Anna']); m = await me('Anna'); assert.equal(m.me.rank, 1); ok('gelijke stand, beslissingsvraag en podium');

// Ander toestel
await act('vrijgeven', anna); assert.equal(await me('Anna'), null); P.Anna.tok = await rpc('quiz_deelnemen', { p_code: s.code, p_participant: P.Anna.pid }); m = await me('Anna'); assert.equal(m.me.total, 490); ok('naam vrijgeven: oud toestel eruit, nieuw toestel houdt de score');
await rpc('regie_start', { p_host: h }); assert.equal(await me('Anna'), null); await fails(rpc('quiz_scherm', { p_code: s.code }), /klopt niet/); ok('nieuwe quiz sluit de oude af');
console.log('ALLES GOED'); process.exit(0);
