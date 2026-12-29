// Filmpje vóór de vraag, dubbele vraag met bonus en de tongbreker, via echte pagina's.
// Vooraf als bij browser.mjs. FILM is een webm-bestand (de testbrowser speelt geen mp4 af).
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const DB = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', B = 'http://localhost:3000', out = process.env.UIT ?? '/tmp/shots2';
mkdirSync(out, { recursive: true });
const sql = (q) => execFileSync('psql', [DB, '-qAtc', q], { encoding: 'utf8' }).trim();
const quiz = { titel: 'Proefquiz', welkom: 'http://localhost:3000/welkom.mp3', spelers: ['Anna Test', 'Bram Test', 'Cem Test', 'Dirk Test', 'Eva Test', 'Finn Test', 'Gijs Test', 'Hugo Test', 'Iris Test', 'Thomas'], reserve: [], rondes: [
  { naam: 'Muziek & entertainment', joker: true, vragen: [{ id: 'a', type: 'dubbel', film: 'http://localhost:3000/proef.webm', punten: 200, bonus: 100, tijd_seconden: 60, vraag: 'Van welk nummer was dit een parodie?', opties: ['Nummer Een', 'Nummer Twee', 'Nummer Drie', 'Nummer Vier'], antwoord: 'Nummer Twee', vraag2: 'De artiest', opties2: ['Artiest A', 'Artiest B', 'Artiest C', 'Artiest D'], antwoord2: 'Artiest C' }] },
  { naam: 'Finale', vragen: [{ id: 'b', type: 'tongbreker', categorie: 'Twee keer achter elkaar, zonder haperen', punten: 100, vraag: 'De kat krabt de krullen van de trap.', notitie: 'Eén adem.' },
    { id: 'c', type: 'meerderheid', punten: 200, tijd_seconden: 30, vraag: 'Wie van ons is morgen te laat?' }, { id: 'd', type: 'stopklok', punten: 500, tijd_seconden: 40, antwoord: 5.04, vraag: 'Tik op stop na precies 5,04 seconden.' }] }] };
sql(`update quiz.settings set host_hash=null, setup_code='start123', active_game=null`);
assert.match(sql(`select quiz.importeer($q$${JSON.stringify(quiz)}$q$::jsonb)`), /^4 vragen.*geen$/);

const br = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--autoplay-policy=document-user-activation-required'] }), errors = [];
const open = async (url, width, height, tag) => {
  const p = await (await br.newContext({ viewport: { width, height }, locale: 'nl-NL' })).newPage();
  p.setDefaultTimeout(12000);
  p.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
  p.on('console', (m) => m.type() === 'error' && !/favicon/.test(m.location().url) && errors.push(`${tag}: ${m.text()}`));
  await p.route('**/proef.webm', (r) => r.fulfill({ body: readFileSync(process.env.FILM), contentType: 'video/webm' }));
  await p.route('**/welkom.mp3', (r) => r.fulfill({ body: '', contentType: 'audio/mpeg' }));
  await p.goto(B + url); return p;
};
const shot = async (name, ...pages) => { await new Promise((r) => setTimeout(r, 900)); await Promise.all(pages.map(([t, p]) => p.screenshot({ path: `${out}/${name}-${t}.png` }))); };
const host = await open('/regie?start=start123', 390, 844, 'regie');
await host.getByLabel('Nieuw wachtwoord').fill('geheim-wachtwoord');
await host.getByRole('button', { name: 'Wachtwoord opslaan' }).click();
await host.getByRole('button', { name: 'Quiz klaarzetten' }).click();
const go = (name) => host.getByRole('button', { name, exact: true }).click();
await host.getByText('Wachtkamer').waitFor();
const code = sql('select code from quiz.games order by created_at desc limit 1');
const tv = await open('/scherm', 1280, 720, 'tv');
await tv.getByRole('button', { name: /Start presentatie/ }).click();
const names = quiz.spelers.map((n) => n.split(' ')[0]);
const ph = Object.fromEntries(await Promise.all(names.map(async (n, k) => [n, await open(`/?c=${code}`, k % 2 ? 390 : 360, k % 2 ? 844 : 640, n)])));
await Promise.all(names.map(async (n) => { await ph[n].getByRole('button', { name: n, exact: true }).click(); await ph[n].getByRole('button', { name: `Ik ben ${n}` }).click(); }));
await tv.getByText('Iedereen is er').waitFor();

// Welkomstpraatje: start vanzelf, kan opnieuw en stopt bij ronde 1
await tv.evaluate(() => { window.audios = []; const A = window.Audio; window.Audio = function (u) { const a = new A(u); a.play = () => { window.audios.push(u); return Promise.resolve(); }; a.pause = () => { window.gestopt = (window.gestopt ?? 0) + 1; }; return a; }; });
await go('Start de quiz'); await tv.getByRole('heading', { name: 'Svetlana' }).waitFor(); await shot('0-welkom', ['tv', tv], ['anna', ph.Anna], ['regie', host]);
await go('Praatje opnieuw'); await tv.waitForFunction(() => window.audios.length === 2); assert(await tv.evaluate(() => window.audios.every((u) => u.endsWith('welkom.mp3'))));
await go('Naar ronde 1'); await tv.waitForFunction(() => window.gestopt >= 2); await go('Eerste vraag aankondigen');
await ph.Cem.getByRole('button', { name: /joker/i }).click(); await tv.getByText('Joker: Cem').waitFor(); await shot('1-aankondiging', ['tv', tv], ['cem', ph.Cem]);
await go('Filmpje starten');
const film = tv.locator('video'); await film.waitFor(); await new Promise((r) => setTimeout(r, 1500));
const play = () => film.evaluate((v) => ({ t: v.currentTime, stil: v.muted, pauze: v.paused, blob: v.currentSrc.startsWith('blob:') }));
let v = await play(); assert(v.t > 0.5 && !v.stil && !v.pauze && v.blob, JSON.stringify(v));
for (const p of [tv, ph.Anna]) assert(!/parodie/.test(await p.content()), 'vraag al zichtbaar');
const open1 = await ph.Anna.evaluate(async () => document.body.innerText); assert(/Kijk naar de televisie/.test(open1));
await shot('2-film', ['tv', tv], ['anna', ph.Anna], ['regie', host]);
await new Promise((r) => setTimeout(r, 1000)); const before = await play(); await go('Filmpje opnieuw'); await new Promise((r) => setTimeout(r, 1000)); v = await play(); assert(v.t > 0 && v.t < Math.max(1.6, before.t - 1), JSON.stringify([before, v]));
await go('Vraag tonen'); await tv.getByText('parodie').waitFor(); assert.equal(await film.count(), 0); await shot('3-vraag', ['tv', tv]);
await go('Antwoorden openen');
const pick = async (n, a, b) => { await ph[n].getByRole('button', { name: a }).click(); if (b) await ph[n].getByRole('button', { name: b }).click(); };
await ph.Anna.getByRole('button', { name: 'Nummer Twee' }).waitFor(); assert(await ph.Anna.getByRole('button', { name: 'Artiest C' }).isDisabled());
await Promise.all([pick('Anna', 'Nummer Twee', 'Artiest C'), pick('Bram', 'Nummer Twee', 'Artiest A'), pick('Cem', 'Nummer Twee', 'Artiest C'), pick('Dirk', 'Nummer Een', 'Artiest C'), pick('Eva', 'Nummer Twee')]);
await ph.Eva.getByText('Kies nu ook onder').waitFor(); await host.getByText('4 van 10 ingestuurd').waitFor();
await shot('4-open', ['tv', tv], ['anna', ph.Anna], ['regie', host]);
await go('Nu sluiten'); await tv.getByText('De artiest').waitFor(); await shot('5-dicht', ['tv', tv], ['anna', ph.Anna]);
await go('Onthul het antwoord'); await host.getByText('Onthuld').waitFor(); await new Promise((r) => setTimeout(r, 1500)); await shot('6-goed', ['tv', tv], ['anna', ph.Anna], ['bram', ph.Bram], ['cem', ph.Cem], ['dirk', ph.Dirk]);
const pts = Object.fromEntries(sql(`select pa.name||'='||sum(e.points) from quiz.score_events e join quiz.players p on p.id=e.player_id join quiz.participants pa on pa.id=p.participant_id where e.game_id=(select active_game from quiz.settings) group by pa.name`).split('\n').map((x) => x.split('=')));
assert(pts.Anna >= 300 && pts.Anna <= 340 && pts.Bram >= 200 && pts.Bram <= 240 && pts.Cem >= 600 && pts.Eva >= 200 && pts.Eva <= 240 && !pts.Dirk, JSON.stringify(pts));

await go('Tussenstand tonen'); await go('Volgende ronde'); await go('Eerste vraag aankondigen'); await go('Tongbreker tonen'); await tv.getByText('krullen').waitFor(); await shot('7-tongbreker', ['tv', tv], ['anna', ph.Anna]);
await go('Begin met de eerste speler'); await tv.getByRole('heading', { name: 'Anna' }).waitFor();
assert(await host.getByRole('button', { name: 'Toon wie drinkt en uitdeelt' }).count() === 0 && await host.getByRole('button', { name: /Toon wie drinkt/ }).isDisabled());
await go('Mislukt'); await tv.getByText('Poging 2 van 3').waitFor(); await shot('8-beurt', ['tv', tv], ['anna', ph.Anna], ['bram', ph.Bram], ['regie', host]);
await go('Laatste tik terugdraaien'); await tv.getByText('Poging 1 van 3').waitFor();
const ver = () => +sql('select version from quiz.games order by created_at desc limit 1');
for (const n of names) {
  await host.getByRole('heading', { name: `${n} is aan de beurt` }).waitFor();
  if (names.indexOf(n) % 3 === 0) { await go('Mislukt'); await host.getByText('Poging 2 van 3').waitFor(); await go('Mislukt'); await host.getByText('Laatste poging').waitFor(); await go('Mislukt'); }
  else await go('Gelukt');
  if (n === 'Bram') { await host.getByText('Bram gelukt').waitFor(); await go('Laatste tik terugdraaien'); await host.getByRole('heading', { name: 'Bram is aan de beurt' }).waitFor(); const v0 = ver(); await host.getByRole('button', { name: 'Gelukt', exact: true }).dblclick(); await host.getByText('Bram gelukt').waitFor(); assert(ver() === v0 + 1, 'dubbeltik telt dubbel'); }
}
await tv.getByText('Iedereen is geweest').waitFor(); await shot('9-klaar', ['tv', tv], ['regie', host]);
await go('Toon wie drinkt en wie uitdeelt'); await tv.getByText('Delen uit').waitFor(); await new Promise((r) => setTimeout(r, 1800)); await shot('10-uitslag', ['tv', tv], ['anna', ph.Anna], ['bram', ph.Bram], ['regie', host]);
assert.equal(sql(`select count(*)||' '||sum(points) from quiz.score_events where reason='tongbreker' and game_id=(select active_game from quiz.settings)`), '6 600');

// Wie van ons...?: vaste stem, uitslag geheim tot de onthulling, gelijke stand telt voor beide namen
const active = 'game_id=(select active_game from quiz.settings)';
const vote = async (n, w) => { await ph[n].getByRole('button', { name: w, exact: true }).click(); await ph[n].getByRole('button', { name: `Stem op ${w}, definitief` }).click(); };
await go('Volgende vraag'); await go('Vraag tonen'); await go('Stemming openen'); await ph.Anna.getByRole('button', { name: 'Cem', exact: true }).waitFor();
await Promise.all([vote('Anna', 'Cem'), vote('Bram', 'Cem'), vote('Cem', 'Dirk'), vote('Dirk', 'Dirk'), vote('Eva', 'Anna')]); await host.getByText('5 van 10 gestemd').waitFor(); await shot('11-stemmen', ['tv', tv], ['finn', ph.Finn]);
await go('Nu sluiten'); await tv.getByText('De stemmen zijn binnen').waitFor(); assert(!/"n":/.test(await tv.evaluate(async () => document.body.innerText)));
await go('Onthul de uitslag'); await tv.getByText('Cem en Dirk').waitFor(); await new Promise((r) => setTimeout(r, 1500)); await shot('12-gekozen', ['tv', tv], ['cem', ph.Cem], ['anna', ph.Anna], ['regie', host]);
assert.equal(sql(`select count(*)||' '||sum(points) from quiz.score_events where reason='meerderheid' and ${active}`), '4 800');

// Stopklok: elke telefoon meet zelf, ook met traag internet
await go('Volgende vraag'); await go('Vraag tonen');
await ph.Bram.route('**/rpc/quiz_antwoord', async (r) => { await new Promise((x) => setTimeout(x, 2500)); await r.continue(); });
await go('Start het aftellen'); await tv.getByText('2', { exact: true }).waitFor(); await shot('13-aftellen', ['tv', tv], ['anna', ph.Anna]);
const press = async (n, ms) => { const b = ph[n].getByRole('button', { name: 'Stop', exact: true }); await b.waitFor(); await ph[n].evaluate((t) => new Promise((ok) => setTimeout(() => { [...document.querySelectorAll('button')].find((x) => x.innerText === 'Stop').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); ok(); }, t)), ms); };
await Promise.all([press('Anna', 4800), press('Bram', 4800), press('Cem', 3000), (async () => { await ph.Eva.getByRole('button', { name: 'Stop', exact: true }).waitFor(); await ph.Eva.reload(); await press('Eva', 3000); })(), shot('14-loopt', ['tv', tv], ['anna', ph.Anna])]);
await host.getByText('4 van 10 gestopt').waitFor(); await shot('15-gestopt', ['tv', tv], ['anna', ph.Anna], ['regie', host]);
const times = Object.fromEntries(sql(`select pa.name||'='||a.number from quiz.answers a join quiz.players p on p.id=a.player_id join quiz.participants pa on pa.id=p.participant_id join quiz.games g on g.gq_id=a.gq_id where g.id=(select active_game from quiz.settings)`).split('\n').map((x) => x.split('='))); console.log('tijden', times);
assert(Math.abs(times.Bram - times.Anna) < 0.4 && times.Anna > 4.7 && times.Anna < 5.6 && times.Cem > 2.9 && times.Cem < 3.8, JSON.stringify(times));
await go('Nu sluiten'); await go('Onthul de tijden'); await tv.getByText('Het doel').waitFor(); await new Promise((r) => setTimeout(r, 1500)); await shot('16-tijden', ['tv', tv], ['anna', ph.Anna], ['finn', ph.Finn]);
assert.equal(sql(`select count(*)||' '||max(points) from quiz.score_events where reason='schatting' and ${active}`), '4 500');
await go('Naar het eindklassement'); await tv.getByText('Het eindklassement').waitFor();
for (const [n, p] of [...Object.entries(ph), ['regie', host]]) assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${n} schuift opzij`);
console.log('klaar; fouten:', errors.length ? [...new Set(errors)] : 'geen'); await br.close();
