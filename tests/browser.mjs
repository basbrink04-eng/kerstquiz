// Speelt de proefquiz via echte browserpagina's: tien telefoons, de regie en de tv.
// Vooraf: sh tests/reset.sh, npm run build, npx next start -p 3000. Schermafbeeldingen in $UIT.
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const DB = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', B = 'http://localhost:3000', out = process.env.UIT ?? '/tmp/shots';
mkdirSync(out, { recursive: true });
const sql = (q) => execFileSync('psql', [DB, '-qAtc', q], { encoding: 'utf8' });
sql(`update quiz.settings set host_hash=null, setup_code='start123', active_game=null`);
sql(`select quiz.importeer($q$${readFileSync('tests/voorbeeld.json', 'utf8')}$q$::jsonb)`);

const br = await chromium.launch({ executablePath: process.env.CHROMIUM });
const errors = [];
const open = async (url, width, height, tag) => {
  const c = await br.newContext({ viewport: { width, height }, locale: 'nl-NL' }), p = await c.newPage();
  p.setDefaultTimeout(12000);
  p.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
  p.on('console', (m) => m.type() === 'error' && !/favicon/.test(m.location().url) && errors.push(`${tag}: ${m.text()}`));
  await p.goto(B + url); return p;
};
let i = 0;
const shot = async (name, ...pages) => { i++; await new Promise((r) => setTimeout(r, 900)); await Promise.all(pages.map(([t, p]) => p.screenshot({ path: `${out}/${String(i).padStart(2, '0')}-${name}-${t}.png` }))); };

const host = await open('/regie?start=start123', 390, 844, 'regie');
await host.getByLabel('Nieuw wachtwoord').fill('geheim-wachtwoord');
await host.getByRole('button', { name: 'Wachtwoord opslaan' }).click();
await host.getByRole('button', { name: 'Quiz klaarzetten' }).click();
const go = (name) => host.getByRole('button', { name, exact: true }).click();
await host.getByText('Wachtkamer').waitFor();
const code = sql('select code from quiz.games order by created_at desc limit 1').trim();
const tv = await open('/scherm', 1280, 720, 'tv');
await shot('start', ['tv', tv], ['regie', host]);
await tv.getByRole('button', { name: /Start presentatie/ }).click();

const names = ['Anna', 'Bram', 'Cem', 'Dirk', 'Eva', 'Finn', 'Gijs', 'Hugo', 'Iris', 'Thomas'];
const ph = Object.fromEntries(await Promise.all(names.map(async (n, k) => [n, await open(`/?c=${code}`, k % 2 ? 390 : 360, k % 2 ? 844 : 640, n)])));
await ph.Anna.getByRole('button', { name: 'Anna', exact: true }).waitFor();
await shot('naam', ['anna', ph.Anna]);
await Promise.all(names.filter((n) => n !== 'Iris').map(async (n) => { await ph[n].getByRole('button', { name: n, exact: true }).click(); await ph[n].getByRole('button', { name: `Ik ben ${n}` }).click(); }));
await tv.getByText('9 van 10 binnen').waitFor();
await shot('lobby', ['tv', tv], ['anna', ph.Anna], ['regie', host]);
await ph.Iris.getByRole('button', { name: 'Iris', exact: true }).click(); await ph.Iris.getByRole('button', { name: 'Ik ben Iris' }).click();
await tv.getByText('Iedereen is er').waitFor();

const all = (f) => Promise.all(names.map((n, k) => f(ph[n], n, k)));
await go('Start de quiz'); await tv.getByText('Ronde 1 van').waitFor(); await shot('ronde', ['tv', tv], ['anna', ph.Anna]);
await go('Eerste vraag aankondigen');
await ph.Anna.getByRole('button', { name: /joker/i }).click(); await tv.getByText('Joker: Anna').waitFor();
await shot('aankondiging', ['tv', tv], ['anna', ph.Anna], ['cem', ph.Cem], ['regie', host]);
await go('Vraag tonen'); await tv.getByText('kerstmuts').waitFor(); await shot('vraag', ['tv', tv], ['anna', ph.Anna], ['regie', host]);
await go('Antwoorden openen');
await Promise.all(names.slice(0, 5).map((n, k) => ph[n].getByRole('button', { name: k === 3 ? /Blauw/ : /Rood/ }).click()));
await shot('open', ['tv', tv], ['anna', ph.Anna], ['iris', ph.Iris], ['regie', host]);
await ph.Anna.reload(); await ph.Anna.getByRole('button', { name: /Rood/, pressed: true }).waitFor(); // vernieuwen kost niets
await go('Pauze'); await tv.getByText('Pauze', { exact: true }).waitFor(); await shot('pauze', ['tv', tv], ['anna', ph.Anna], ['regie', host]); await go('Hervatten');
await go('Nu sluiten'); await host.getByRole('button', { name: 'Onthul het antwoord' }).waitFor(); await shot('gesloten', ['tv', tv], ['anna', ph.Anna], ['iris', ph.Iris]);
assert(!(await ph.Anna.content()).includes('punten erbij'));
await go('Onthul het antwoord'); await host.getByRole('button', { name: 'Volgende vraag' }).waitFor(); await new Promise((r) => setTimeout(r, 1500));
await shot('onthuld', ['tv', tv], ['anna', ph.Anna], ['dirk', ph.Dirk], ['iris', ph.Iris], ['regie', host]);

await go('Volgende vraag'); await go('Vraag tonen'); await go('Antwoorden openen');
await ph.Anna.getByLabel('Uren').waitFor(); await shot('duur', ['tv', tv], ['anna', ph.Anna]);
await all(async (p, n, k) => { await p.getByLabel('Uren').fill(String(1 + (k % 3))); await p.getByLabel('Minuten').fill(String(k * 5)); await p.getByRole('button', { name: /^Verstuur / }).click(); });
await host.getByRole('button', { name: 'Onthul het antwoord' }).waitFor(); await shot('schattingen', ['tv', tv], ['anna', ph.Anna]);
await go('Onthul het antwoord'); await host.getByRole('button', { name: 'Volgende vraag' }).waitFor(); await new Promise((r) => setTimeout(r, 1500)); await shot('schatting-onthuld', ['tv', tv], ['anna', ph.Anna]);

await go('Volgende vraag'); await go('Overslaan'); await go('Echt overslaan?'); await tv.getByRole('heading', { name: 'Tussenstand' }).waitFor(); await new Promise((r) => setTimeout(r, 3000)); await shot('stand-half', ['tv', tv], ['anna', ph.Anna]); await new Promise((r) => setTimeout(r, 6000));
await shot('stand', ['tv', tv], ['anna', ph.Anna], ['regie', host]);
await go('Volgende ronde'); await tv.getByText('Het Geheime Dossier').first().waitFor(); await shot('dossierronde', ['tv', tv]);
await go('Eerste vraag aankondigen'); await host.getByRole('button', { name: 'Verhaal tonen' }).waitFor(); await shot('map', ['tv', tv], ['anna', ph.Anna], ['bram', ph.Bram]);
await go('Verhaal tonen'); await go('Stemming openen'); await ph.Anna.getByRole('button', { name: 'Cem', exact: true }).waitFor(); await shot('stemmen', ['tv', tv], ['anna', ph.Anna], ['bram', ph.Bram], ['regie', host]);
await all(async (p, n, k) => { const t = n === 'Bram' ? 'Cem' : k % 3 ? 'Cem' : 'Bram', pick = t === n ? 'Dirk' : t; await p.getByRole('button', { name: pick, exact: true }).click(); await p.locator('button:not([aria-pressed])').last().click(); });
await host.getByText('Discussie', { exact: true }).waitFor();
// De schrijver mag nog nergens bij spelers of tv te vinden zijn: tel verkeer en state na
const leak = await ph.Cem.evaluate(() => document.body.innerText); assert(!/van Bram|is Bram/.test(leak));
await shot('discussie', ['tv', tv], ['anna', ph.Anna], ['bram', ph.Bram], ['regie', host]);
await go('Stop de discussie en onthul'); await new Promise((r) => setTimeout(r, 1700)); await shot('strepen', ['tv', tv], ['anna', ph.Anna]); await new Promise((r) => setTimeout(r, 3500));
await shot('schrijver', ['tv', tv], ['anna', ph.Anna], ['bram', ph.Bram], ['cem', ph.Cem]);
await go('Tussenstand tonen'); await new Promise((r) => setTimeout(r, 9000)); await shot('stand-twee', ['tv', tv], ['cem', ph.Cem]); await go('Volgende ronde'); await go('Eerste vraag aankondigen');
await ph.Anna.getByLabel('Je inzet').waitFor(); await ph.Anna.getByRole('button', { name: 'Alles' }).click(); await ph.Anna.getByRole('button', { name: 'Zet in' }).click();
await shot('inzet', ['tv', tv], ['anna', ph.Anna], ['regie', host]);
await go('Inzet sluiten, vraag tonen'); await go('Antwoorden openen'); await all((p, n, k) => p.getByRole('button', { name: k % 2 ? /21/ : /14/ }).click());
await go('Onthul het antwoord'); await host.getByRole('button', { name: 'Naar het eindklassement' }).waitFor(); await new Promise((r) => setTimeout(r, 1500)); await shot('finalevraag', ['tv', tv], ['anna', ph.Anna]);
await host.getByRole('button', { name: 'spelers' }).click(); await host.locator('section button').first().click(); await shot('regie-spelers', ['regie', host]);
await host.getByRole('button', { name: 'vragen', exact: true }).click(); await shot('regie-vragen', ['regie', host]); await host.getByRole('button', { name: 'spel', exact: true }).click();
await go('Naar het eindklassement'); await go('Onthul nummer 3'); await shot('podium3', ['tv', tv], ['anna', ph.Anna]);
await go('Onthul nummer 2'); await go('Onthul de winnaar'); await tv.getByText('wint de Kerstquiz').waitFor(); await shot('podium1', ['tv', tv], ['anna', ph.Anna], ['iris', ph.Iris], ['regie', host]);

// Niets mag breder zijn dan het scherm
for (const [n, p] of [...Object.entries(ph), ['regie', host]]) assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${n} schuift opzij`);
console.log('browsertest klaar; fouten:', errors.length ? [...new Set(errors)] : 'geen');
await br.close();
