// Terug in de regie: na élke stap helemaal terug naar het begin en weer vooruit. Elk scherm moet gelijk zijn aan toen, en er mag niets veranderen in punten, antwoorden of loting.
import { createClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const db = createClient('http://127.0.0.1:54321', process.env.KEY, { auth: { persistSession: false } });
const rpc = async (f, a = {}) => { const { data, error } = await db.rpc(f, a); if (error) throw new Error(error.message); return data; };
const sql = (q) => execFileSync('psql', ['postgresql://postgres:postgres@127.0.0.1:54322/postgres', '-qAtc', q], { encoding: 'utf8' }).trim();
const wacht = (ms) => new Promise((r) => setTimeout(r, ms));
const namen = ['Anna', 'Bram', 'Cem', 'Dirk', 'Eva'];
sql(`update quiz.settings set host_hash=null, setup_code='start123', active_game=null; truncate quiz.imposter_woorden; insert into quiz.imposter_woorden(woord) values ('Testwoordje'), ('Proefwoordje')`);
const quiz = { welkom: '/w.mp3', spelers: namen, quizmaster: 'Bas', reserve: [], beslissingsvraag: { id: 'z', type: 'schatten', punten: 0, vraag: 'Beslis', antwoord: 10, tijd_seconden: 30 }, rondes: [
  { naam: 'Kennis', joker: true, vragen: [{ id: 'k1', type: 'meerkeuze', film: '/f.mp4', punten: 100, vraag: 'Een?', opties: ['A', 'B'], antwoord: 'B', tijd_seconden: 60 }, { id: 'k2', type: 'schatten', punten: 200, vraag: 'Hoeveel?', antwoord: 7, tijd_seconden: 60 }, { id: 'k3', type: 'meerkeuze', punten: 100, vraag: 'Weg?', opties: ['A', 'B'], antwoord: 'A', tijd_seconden: 60 }] },
  { naam: 'Muziek', vragen: [{ id: 'm1', type: 'dubbel', punten: 200, bonus: 100, tijd_seconden: 60, vraag: 'Nummer?', opties: ['A', 'B'], antwoord: 'A', vraag2: 'Artiest?', opties2: ['X', 'Y'], antwoord2: 'Y' }] },
  { naam: 'Dossier', vragen: [{ id: 'd', type: 'dossier', punten: 200, vraag: 'Verhaal', schrijver: 'Anna', schrijver2: 'Bram' }] },
  { naam: 'Finale', vragen: [{ id: 't', type: 'tongbreker', punten: 100, vraag: 'Kat krab' }, { id: 'w', type: 'meerderheid', punten: 200, tijd_seconden: 30, vraag: 'Wie van ons?' }, { id: 'i', type: 'imposter', punten: 100, tijd_seconden: 60, vraag: 'De regels.' }, { id: 's', type: 'stopklok', punten: 500, tijd_seconden: 40, antwoord: 5, vraag: 'Stop' }] }] };
console.log(sql(`select quiz.importeer($q$${JSON.stringify(quiz)}$q$::jsonb)`));
const h = await rpc('regie_login', { p_password: 'geheim-wachtwoord', p_setup: 'start123' }); await rpc('regie_start', { p_host: h });
const host = () => rpc('regie_stand', { p_host: h }); let s = await host(); const P = {};
for (const p of s.people) P[p.name] = { pid: p.id, tok: await rpc('quiz_deelnemen', { p_code: s.code, p_participant: p.id }) };
s = await host();
const tik = async () => { await rpc('regie_volgende', { p_host: h, p_version: s.version }); s = await host(); }, terug = async (nu = false) => { await rpc('regie_terug', { p_host: h, p_version: s.version, p_nu: nu }); s = await host(); };
const act = async (a, x = {}) => { await rpc('regie_actie', { p_host: h, p_action: a, ...x }); s = await host(); };
const stuur = (n, number, op) => rpc('quiz_antwoord', { p_token: P[n].tok, p_question: s.q.id, p_number: number ?? null, p_participant: op ? P[op].pid : null });
const kaal = (x) => { x = structuredClone(x); for (const k of ['version', 'now', 'phaseAt', 'deadline', 'fx']) delete x[k]; if (x.me) delete x.me.joker; if (x.q) { delete x.q.total; x.q.answered?.sort(); x.q.tally?.sort?.((a, b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : 1); } if (['vraag', 'film'].includes(x.phase)) { delete x.q.answered; if (x.me) for (const k of ['answer', 'answered', 'pick', 'stake']) delete x.me[k]; } return x; };
const beeld = async () => ({ tv: kaal(await rpc('quiz_scherm')), tel: await Promise.all(namen.map(async (n) => kaal(await rpc('quiz_speler', { p_token: P[n].tok })))) });
const alles = () => sql(`select md5(concat((select jsonb_agg(a order by gq_id, player_id) from quiz.answers a), (select jsonb_agg(e order by id) from quiz.score_events e), (select jsonb_agg(i order by gq_id) from quiz.imposter i), (select jsonb_agg(w order by woord) from quiz.imposter_woorden w), (select jsonb_agg(j order by player_id) from quiz.jokers j), (select jsonb_agg(j order by player_id) from quiz.stakes j), (select jsonb_agg(x order by id) from quiz.game_questions x)))`);
const BEKIJK = ['welkom', 'ronde', 'film', 'vraag', 'onthulling', 'stand', 'finale'];
let gezien = [], keren = 0; // alle terug te kijken schermen tot nu toe
const naam = (b) => `${b.tv.phase} ${b.tv.q?.prompt ?? b.tv.round?.title ?? ''} ${b.tv.step}`;
const proef = async () => { // helemaal terug, vooruit, en ook meteen terugspringen
  const echt = await beeld(), som = alles(), rest = s.deadline && s.deadline - s.now, paused = s.pausedLeft;
  assert.equal(s.host.kanTerug, gezien.length > 0, naam(echt)); assert.equal(s.host.terug, false);
  for (let k = gezien.length - 1; k >= 0; k--) { await terug(); assert.equal(s.host.terug, true); assert.deepEqual(await beeld(), gezien[k], `terug vanaf ${naam(echt)} naar ${naam(gezien[k])}`); }
  if (!gezien.length) return;
  assert.equal(s.host.kanTerug, false); await assert.rejects(terug(), /Verder terug/); s = await host();
  for (const a of ['overslaan', 'heropen', 'ongeldig', 'beslissing', 'pauze', 'hertrek', 'gelukt']) await assert.rejects(act(a, { p_points: s.version }), /kijkt nu terug/);
  if (s.q) await assert.rejects(stuur('Anna', 0), /tijd is om/);
  for (let k = 1; k < gezien.length; k++) { await tik(); assert.deepEqual(await beeld(), gezien[k], `vooruit naar ${naam(gezien[k])}`); }
  await tik(); assert.equal(s.host.terug, false); assert.deepEqual(await beeld(), echt, `terug in het spel: ${naam(echt)}`);
  await terug(); await rpc('regie_terug', { p_host: h, p_version: s.version - 1 }); const v = s.version; s = await host(); assert.equal(s.version, v); // dubbele tik doet niets
  await terug(true); assert.deepEqual(await beeld(), echt); assert.equal(alles(), som, 'er is iets veranderd');
  if (rest) assert(Math.abs(s.deadline - s.now - rest) < 400, `klok ${rest} werd ${s.deadline - s.now}`); assert.equal(s.pausedLeft, paused); keren++;
};
const volgende = async () => { const b = await beeld(); if (BEKIJK.includes(b.tv.phase)) gezien.push(b); await tik(); };
const stap = async () => { await volgende(); await proef(); };
const naar = async (fase) => { do await stap(); while (s.phase !== fase); };

await proef(); await naar('aankondiging'); // welkom, ronde
await rpc('quiz_joker', { p_token: P.Cem.tok, p_aan: true }); await naar('open');
await stuur('Anna', 1); await stuur('Bram', 0); await proef(); await stuur('Cem', 1); await proef(); await act('pauze'); await proef(); await act('hervat'); await proef(); await naar('onthulling');
await naar('open'); await stuur('Anna', 6); await stuur('Dirk', 100); await stap(); await act('heropen'); await proef(); await stuur('Eva', 7); await naar('onthulling'); await act('ongeldig'); await proef();
await naar('vraag'); await act('overslaan'); gezien = gezien.filter((x) => x.tv.q?.prompt !== 'Weg?'); assert.equal(s.phase, 'stand'); await proef(); console.log('ok kennisronde, joker, pauze, heropenen, ongeldig, overslaan');
await act('corrigeer', { p_id: s.host.players[0].id, p_points: 50 }); await naar('open'); await stuur('Anna', 100); await stuur('Bram', 0); await naar('stand');
await naar('open'); await stuur('Anna', null, 'Cem'); await stuur('Bram', null, 'Dirk'); await stuur('Cem', null, 'Bram'); await proef(); await naar('stand'); console.log('ok dubbel, dossier, tussenstanden');
await naar('open'); await act('misgegaan', { p_points: s.version }); await proef(); await act('gelukt', { p_points: s.version }); await proef();
while (s.q.beurt) await act('gelukt', { p_points: s.version }); await naar('onthulling');
await naar('open'); await stuur('Anna', null, 'Cem'); await stuur('Bram', null, 'Cem'); await naar('onthulling'); console.log('ok tongbreker, wie van ons');
await naar('open'); const loting = sql('select md5(jsonb_agg(i)::text) from quiz.imposter i'); await proef(); await act('hertrek', { p_points: s.version }); await proef(); assert.notEqual(sql('select md5(jsonb_agg(i)::text) from quiz.imposter i'), loting);
const nu = sql('select md5(jsonb_agg(i)::text) from quiz.imposter i'); await stap(); assert(s.deadline); await stuur('Anna', null, 'Bram'); await proef(); await naar('onthulling'); assert.equal(sql('select md5(jsonb_agg(i)::text) from quiz.imposter i'), nu); console.log('ok imposter, zelfde woord en imposter');
await naar('vraag'); await volgende(); assert.equal(s.phase, 'open'); await assert.rejects(terug(), /stopklok/); s = await host(); await stuur('Anna', 5.2); await volgende(); await proef(); await naar('onthulling');
await naar('finale'); // gelijke stand maken en een beslissingsvraag
const top = s.host.players; await act('corrigeer', { p_id: top[1].id, p_points: top[0].total - top[1].total || 1 }); if (s.host.tie) { const b = await beeld(); gezien.push(b); await terug(); assert.equal(s.host.tie, false); await terug(true); await act('beslissing'); await proef(); await naar('open'); await stuur(top[0].name, 9); await naar('finale'); console.log('ok beslissingsvraag'); }
while (s.step < 3) await stap(); await proef();
// de klok: de tijd om loopt gewoon door na terugkijken, en een speler die uitvalt komt terug
assert(keren > 60, String(keren)); console.log(`terug: ALLES GOED, ${keren} keer helemaal terug en vooruit`); process.exit(0);
