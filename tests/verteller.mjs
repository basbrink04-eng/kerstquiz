// Een verhaal dat door een ander is ingestuurd: de verteller kent het antwoord, scoort als een schrijver en blijft geheim.
import { createClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const db = createClient('http://127.0.0.1:54321', process.env.KEY, { auth: { persistSession: false } });
const rpc = async (f, a = {}) => { const { data, error } = await db.rpc(f, a); if (error) throw new Error(error.message); return data; };
const sql = (q) => execFileSync('psql', ['postgresql://postgres:postgres@127.0.0.1:54322/postgres', '-qAtc', q], { encoding: 'utf8' });
const namen = ['Anna', 'Bram', 'Cem', 'Dirk', 'Eva'], dossier = (id, verteller) => ({ id, type: 'dossier', punten: 200, tijd_seconden: 45, vraag: `Verhaal ${id}`, schrijver: 'Bram', verteller });
sql(`update quiz.settings set host_hash=null, setup_code='start123', active_game=null`);
const quiz = { spelers: namen, reserve: [], rondes: [{ naam: 'Het Geheime Dossier', vragen: [dossier('a', 'Anna'), dossier('b')] }, { naam: 'Finale', vragen: [{ id: 'c', type: 'meerkeuze', punten: 1, vraag: 'x', opties: ['1', '2'], antwoord: '1' }] }] };
sql(`select quiz.importeer($q$${JSON.stringify(quiz)}$q$::jsonb)`);
assert.throws(() => sql(`select quiz.importeer($q$${JSON.stringify({ ...quiz, rondes: [{ naam: 'x', vragen: [dossier('a', 'Niemand')] }] })}$q$::jsonb)`));
const h = await rpc('regie_login', { p_password: 'geheim-wachtwoord', p_setup: 'start123' });
await rpc('regie_start', { p_host: h });
const host = () => rpc('regie_stand', { p_host: h }), next = async () => { await rpc('regie_volgende', { p_host: h, p_version: (await host()).version }); return host(); };
let s = await host(); const P = {};
for (const p of s.people) P[p.name] = { pid: p.id, tok: await rpc('quiz_deelnemen', { p_code: s.code, p_participant: p.id }) };
const me = (n) => rpc('quiz_speler', { p_token: P[n].tok }), stem = async (wie, op) => rpc('quiz_antwoord', { p_token: P[wie].tok, p_question: s.q.id, p_participant: P[op].pid });
const total = (n) => s.host.players.find((p) => p.name === n).total;
const geheim = async () => { for (const st of [await rpc('quiz_scherm'), ...(await Promise.all(namen.map(me)))]) assert(!/verteller|author|solution/.test(JSON.stringify(st)), `lek in ${st.phase}`); };

const speel = async () => {
  s = await next(); await geheim(); s = await next(); await geheim(); s = await next();
  await stem('Anna', 'Bram'); await stem('Bram', 'Cem'); await stem('Cem', 'Bram'); await stem('Dirk', 'Cem'); await stem('Eva', 'Anna');
  await geheim(); s = await next(); await geheim();
};
await next(); await speel(); assert.equal(s.host.solution.verteller, 'Anna');
s = await next();
assert.deepEqual(namen.map(total), [20, 20, 200, 0, 0]); // Anna wist het: geen 200, wel 10 per foute gok; haar eigen stem telt niet mee
const tv = await rpc('quiz_scherm'); assert(!/verteller/.test(JSON.stringify(tv))); assert.deepEqual(tv.q.winners.map((w) => w.name), ['Cem', 'Bram']);
assert.equal((await me('Anna')).me.verteller, true); assert.equal((await me('Anna')).me.points, 20); assert.equal((await me('Cem')).me.verteller, false);
await rpc('regie_actie', { p_host: h, p_action: 'ongeldig' }); s = await host(); assert.deepEqual(namen.map(total), [0, 0, 0, 0, 0]);
await speel(); s = await next(); assert.deepEqual(namen.map(total), [200, 20, 200, 0, 0]); // zonder verteller verandert er niets
console.log('verteller: ALLES GOED');
process.exit(0);
