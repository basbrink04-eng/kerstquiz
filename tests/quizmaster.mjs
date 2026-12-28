// De quizmaster als schrijver van een dossier: je kunt op hem stemmen, maar hij speelt niet mee.
import { createClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const db = createClient('http://127.0.0.1:54321', process.env.KEY, { auth: { persistSession: false } });
const rpc = async (f, a = {}) => { const { data, error } = await db.rpc(f, a); if (error) throw new Error(error.message); return data; };
const sql = (q) => execFileSync('psql', ['postgresql://postgres:postgres@127.0.0.1:54322/postgres', '-qAtc', q], { encoding: 'utf8' });
const namen = ['Anna', 'Bram', 'Cem'];
sql(`update quiz.settings set host_hash=null, setup_code='start123', active_game=null`);
const quiz = { spelers: namen, quizmaster: 'Quin Meester', reserve: [], rondes: [{ naam: 'Dossier', vragen: [{ id: 'a', type: 'dossier', punten: 200, tijd_seconden: 45, vraag: 'Verhaal', schrijver: 'Quin Meester' }] }, { naam: 'Finale', vragen: [{ id: 'b', type: 'meerderheid', punten: 100, vraag: 'Wie van ons?' }] }] };
sql(`select quiz.importeer($q$${JSON.stringify(quiz)}$q$::jsonb)`);
const h = await rpc('regie_login', { p_password: 'geheim-wachtwoord', p_setup: 'start123' });
await rpc('regie_start', { p_host: h });
const host = () => rpc('regie_stand', { p_host: h }), next = async () => { await rpc('regie_volgende', { p_host: h, p_version: (await host()).version }); return host(); };
let s = await host(); const tok = {}, q = s.quizmaster.id;
assert.deepEqual(s.people.map((p) => p.name), namen); assert.equal(s.quizmaster.name, 'Quin');
await assert.rejects(rpc('quiz_deelnemen', { p_code: s.code, p_participant: q }), /hoort niet bij/);
for (const p of s.people) tok[p.name] = await rpc('quiz_deelnemen', { p_code: s.code, p_participant: p.id });
const stem = (wie, op) => rpc('quiz_antwoord', { p_token: tok[wie], p_question: s.q.id, p_participant: op }), pid = (n) => s.people.find((p) => p.name === n).id;
const open = async () => { while (s.phase !== 'open') s = await next(); };
await open(); await stem('Anna', q); await stem('Bram', pid('Cem')); await stem('Cem', q);
while (s.phase !== 'onthulling') { assert(!JSON.stringify(await rpc('quiz_scherm')).includes('author')); s = await next(); }
assert.equal((await rpc('quiz_scherm')).q.answer.author, 'Quin');
assert.deepEqual(s.host.players.map((p) => [p.name, p.total]).sort(), [['Anna', 200], ['Bram', 0], ['Cem', 200]]);
s = await next(); if (s.phase === 'stand') assert.deepEqual(s.standings.map((r) => r.name).sort(), namen);
await open(); await assert.rejects(stem('Anna', q), /Kies een naam/);
console.log('quizmaster: ALLES GOED');
