// Filmpje vóór de vraag, dubbele vraag met bonus en de tongbreker, via echte pagina's.
// Vooraf als bij browser.mjs. FILM is een webm-bestand (de testbrowser speelt geen mp4 af).
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const DB = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', B = 'http://localhost:3000', out = process.env.UIT ?? '/tmp/shots2';
mkdirSync(out, { recursive: true });
const sql = (q) => execFileSync('psql', [DB, '-qAtc', q], { encoding: 'utf8' }).trim();
const quiz = { titel: 'Proefquiz', spelers: ['Anna Test', 'Bram Test', 'Cem Test', 'Dirk Test', 'Eva Test', 'Finn Test', 'Gijs Test', 'Hugo Test', 'Iris Test'], reserve: [], rondes: [
  { naam: 'Muziek & entertainment', joker: true, vragen: [{ id: 'a', type: 'dubbel', film: 'http://localhost:3000/proef.webm', punten: 200, bonus: 100, tijd_seconden: 60, vraag: 'Van welk nummer was dit een parodie?', opties: ['Nummer Een', 'Nummer Twee', 'Nummer Drie', 'Nummer Vier'], antwoord: 'Nummer Twee', vraag2: 'De artiest', opties2: ['Artiest A', 'Artiest B', 'Artiest C', 'Artiest D'], antwoord2: 'Artiest C' }] },
  { naam: 'Finale', vragen: [{ id: 'b', type: 'tongbreker', punten: 100, vraag: 'De kat krabt de krullen van de trap.', notitie: 'Eén adem.' }] }] };
sql(`update quiz.settings set host_hash=null, setup_code='start123', active_game=null`);
assert.match(sql(`select quiz.importeer($q$${JSON.stringify(quiz)}$q$::jsonb)`), /^2 vragen.*geen$/);

const br = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--autoplay-policy=document-user-activation-required'] }), errors = [];
const open = async (url, width, height, tag) => {
  const p = await (await br.newContext({ viewport: { width, height }, locale: 'nl-NL' })).newPage();
  p.setDefaultTimeout(12000);
  p.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
  p.on('console', (m) => m.type() === 'error' && !/favicon/.test(m.location().url) && errors.push(`${tag}: ${m.text()}`));
  await p.route('**/proef.webm', (r) => r.fulfill({ body: readFileSync(process.env.FILM), contentType: 'video/webm' }));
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

await go('Start de quiz'); await go('Eerste vraag aankondigen');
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
await ph.Eva.getByText('Kies nu ook onder').waitFor(); await host.getByText('4 van 9 ingestuurd').waitFor();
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
await go('Naar het eindklassement'); await tv.getByText('Het eindklassement').waitFor();
for (const [n, p] of [...Object.entries(ph), ['regie', host]]) assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${n} schuift opzij`);
console.log('klaar; fouten:', errors.length ? [...new Set(errors)] : 'geen'); await br.close();
