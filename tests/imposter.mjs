// Imposter met elf spelers: geen enkel lek van woord of imposter, stemmen, punten, opnieuw loten, uitval. En een dossier over twee spelers.
import { createClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const db = createClient('http://127.0.0.1:54321', process.env.KEY, { auth: { persistSession: false } });
const rpc = async (f, a = {}) => { const { data, error } = await db.rpc(f, a); if (error) throw new Error(error.message); return data; };
const sql = (q) => execFileSync('psql', ['postgresql://postgres:postgres@127.0.0.1:54322/postgres', '-qAtc', q], { encoding: 'utf8' }).trim();
const namen = ['Anna', 'Bram', 'Cem', 'Dirk', 'Eva', 'Finn', 'Gijs', 'Hugo', 'Ivo', 'Jop', 'Kees'];
sql(`update quiz.settings set host_hash=null, setup_code='start123', active_game=null; truncate quiz.imposter_woorden; insert into quiz.imposter_woorden(woord) values ('Testwoordje'), ('Proefwoordje')`);
const imp = (id) => ({ id, type: 'imposter', punten: 100, tijd_seconden: 60, vraag: 'De regels.' });
const quiz = { spelers: namen, quizmaster: 'Bas', reserve: [], rondes: [{ naam: 'Dossier', vragen: [{ id: 'd', type: 'dossier', punten: 200, vraag: 'Verhaal', schrijver: 'Anna', schrijver2: 'Bram' }] }, { naam: 'Finale', vragen: [imp('a'), imp('b'), imp('c'), imp('e')] }] };
sql(`select quiz.importeer($q$${JSON.stringify(quiz)}$q$::jsonb)`);
const h = await rpc('regie_login', { p_password: 'geheim-wachtwoord', p_setup: 'start123' });
await rpc('regie_start', { p_host: h });
const host = () => rpc('regie_stand', { p_host: h }); let s = await host(); const P = {};
const next = async () => { await rpc('regie_volgende', { p_host: h, p_version: s.version }); s = await host(); return s; }, act = async (a, x = {}) => { await rpc('regie_actie', { p_host: h, p_action: a, ...x }); s = await host(); };
const erin = async (n) => { P[n] = { pid: s.people.find((p) => p.name === n).id, tok: await rpc('quiz_deelnemen', { p_code: s.code, p_participant: s.people.find((p) => p.name === n).id }) }; };
for (const n of namen.slice(0, 2)) await erin(n);
const me = (n) => rpc('quiz_speler', { p_token: P[n].tok }), stem = (wie, op) => rpc('quiz_antwoord', { p_token: P[wie].tok, p_question: s.q.id, p_participant: P[op]?.pid ?? op });
const total = (n) => s.host.players.find((p) => p.name === n)?.total;
for (const n of namen.slice(2, 10)) await erin(n);

// dossier over twee spelers
await next(); await next(); await next(); await next();
await stem('Anna', 'Bram'); await stem('Bram', 'Cem'); await stem('Cem', 'Anna'); await stem('Dirk', 'Bram'); await stem('Eva', 'Cem'); await stem('Finn', 'Gijs');
await next(); for (const n of namen.slice(0, 10)) assert(!/author/.test(JSON.stringify(await me(n)))); await next();
assert.deepEqual(['Anna', 'Bram', 'Cem', 'Dirk', 'Eva', 'Finn'].map(total), [20, 20, 200, 200, 0, 0]);
assert.equal(s.q.answer.author, 'Anna'); assert.equal(s.q.answer.author2, 'Bram'); console.log('ok twee daders');

const woorden = ['Testwoordje', 'Proefwoordje'], ziet = (x) => woorden.some((w) => JSON.stringify(x).includes(w));
const kijk = async () => { // wie ziet wat; tv en regie nooit iets
  for (const x of [await rpc('quiz_scherm'), await host()]) { assert(!ziet(x), 'woord op tv of regie'); assert(!/"imposter": ?(true|\{"naam)/.test(JSON.stringify(x))); }
  const uit = {}; for (const n of Object.keys(P)) { const m = await me(n); assert(!('tally' in m.q)); assert.deepEqual(m.q.answer, undefined); uit[n] = { imposter: m.me.imposter, woord: m.me.woord }; if (m.me.imposter) assert(!ziet(m), 'imposter krijgt het woord'); } return uit;
};
const loot = async () => { await next(); await next(); const voor = await kijk(); assert(Object.values(voor).every((x) => !x.imposter && !x.woord)); await next(); return kijk(); };
await next(); await next(); // stand, ronde 2
let r = await loot(), wie = Object.keys(r).find((n) => r[n].imposter);
assert.equal(Object.values(r).filter((x) => x.imposter).length, 1); assert.equal(new Set(Object.values(r).filter((x) => !x.imposter).map((x) => x.woord)).size, 1);
assert.equal(s.q.volgorde.length, 10); assert.notEqual(s.q.volgorde[0], wie); assert.equal(s.deadline, null);
await assert.rejects(stem('Anna', 'Bram'), /nog niet/);
const eerste = Object.values(r).find((x) => x.woord).woord;
await act('hertrek', { p_points: s.version }); r = await kijk(); wie = Object.keys(r).find((n) => r[n].imposter); assert.notEqual(Object.values(r).find((x) => x.woord).woord, eerste);
const v = s.version; await act('hertrek', { p_points: v - 1 }); assert.equal(s.version, v); console.log('ok loten, geen lek, opnieuw loten');
const later = await me(wie); assert.equal(later.me.imposter, true); // verversen verandert niets
await erin('Kees'); let k = await me('Kees'); assert(!ziet(k) && !k.me.imposter); // te laat binnen
await rpc('regie_actie', { p_host: h, p_action: 'vrijgeven', p_id: s.host.players.find((p) => p.name === 'Cem').id }); await assert.doesNotReject(erin('Cem')); // telefoon kwijt, opnieuw aangemeld
assert.deepEqual({ imposter: (await me('Cem')).me.imposter, woord: (await me('Cem')).me.woord }, r.Cem); console.log('ok verversen, te laat, telefoon kwijt');
s = await host(); await next(); assert(s.deadline); assert.equal(s.phase, 'open');
await assert.rejects(stem('Kees', 'Anna'), /niet mee/); await assert.rejects(stem('Anna', 'Anna'), /jezelf/); await assert.rejects(stem('Anna', s.quizmaster.id), /Kies een naam/); await assert.rejects(stem('Anna', 'Kees'), /Kies een naam/);
await act('pauze'); await assert.rejects(stem('Anna', 'Bram'), /pauze/); await act('hervat');
const voor = Object.fromEntries(namen.map((n) => [n, total(n)])), rest = Object.keys(r).filter((n) => n !== wie && n !== 'Kees');
for (const n of rest.slice(0, 6)) await stem(n, wie); for (const n of rest.slice(6)) await stem(n, rest[0]); await stem(wie, rest[1]); // Kees is er niet bij
await assert.rejects(stem(rest[0], rest[2]), /staat al vast/); await kijk(); s = await host();
await next(); await kijk(); assert.equal(s.phase, 'gesloten'); await next();
assert.equal(s.q.answer.imposter.naam, wie); assert.equal(s.q.answer.imposter.gepakt, true); assert.equal(total(wie), voor[wie]);
for (const n of rest.slice(0, 6)) assert.equal(total(n), voor[n] + 100); for (const n of rest.slice(6)) assert.equal(total(n), voor[n]); console.log('ok gepakt');
await act('ongeldig'); assert.equal(total(rest[0]), voor[rest[0]]);
r = await loot(); wie = Object.keys(r).find((n) => r[n].imposter); await next(); const ov = Object.keys(r).filter((n) => n !== wie), oud = total(wie);
await stem(ov[0], wie); await stem(ov[1], ov[2]); await stem(wie, ov[1]); await next(); await next(); // gelijke stand: ontsnapt
assert.equal(s.q.answer.imposter.gepakt, false); assert.equal(total(wie), oud + 300); assert.equal((await me(wie)).me.points, 300); console.log('ok ontsnapt bij gelijke stand');
await loot(); await act('overslaan'); assert.equal(s.phase, 'aankondiging'); console.log('ok overslaan'); await next(); await next(); await next(); await next(); await next(); assert.equal(s.phase, 'onthulling'); assert.equal(s.q.answer.imposter.gepakt, false); // niemand stemt
await next(); assert.equal(s.phase, 'finale');
// te weinig spelers: een duidelijke melding, en overslaan werkt
await rpc('regie_start', { p_host: h }); s = await host(); await next(); await next(); await next(); await next(); await next(); await next(); await next(); await next(); await next(); await next();
assert.equal(s.phase, 'vraag'); await assert.rejects(next(), /minstens drie telefoons/); s = await host(); assert.equal(s.phase, 'vraag'); await act('overslaan'); assert.equal(s.phase, 'aankondiging');
console.log('imposter: ALLES GOED'); process.exit(0);
