'use client';
import { useEffect, useMemo, useState } from 'react';
import { daders, DRINKEN, errorText, punten, rpc, store, useLive, useSeconds, useWakeLock, waarde, type Host, type State } from '@/lib/quiz';

type HostState = State & { host: Host; leeg?: boolean };
const KEY = 'kerstquiz-regie';
const btn = 'min-h-12 rounded-lg border border-[#7a8396] px-4 py-2 font-medium disabled:opacity-40';
const blue = 'min-h-16 w-full rounded-xl bg-blauw px-4 py-3 text-xl font-semibold text-white disabled:opacity-60';
const box = 'w-full min-h-14 rounded-lg border border-[#7a8396] bg-white px-4 text-lg';

export default function Page() {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  useEffect(() => { document.body.style.background = '#f4f1e8'; setToken(store.get(KEY)); }, []);
  const save = (t: string | null) => { store.set(KEY, t); setToken(t); };
  return <div className="min-h-dvh bg-room text-inkt">{token === undefined ? null : token ? <Desk token={token} out={() => save(null)} /> : <Login onLogin={save} />}</div>;
}

function Login({ onLogin }: { onLogin: (t: string) => void }) {
  const [first, setFirst] = useState<boolean | null>(null);
  const [pw, setPw] = useState(''), [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => { rpc<boolean>('regie_eerste_keer').then(setFirst, (e) => setError(errorText(e))); setCode(new URLSearchParams(location.search).get('start') ?? ''); }, []);
  return (
    <form className="mx-auto flex max-w-sm flex-col gap-4 px-4 pt-16" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setError(null);
      try { onLogin(await rpc<string>('regie_login', { p_password: pw, p_setup: first ? code.trim() : null })); history.replaceState(null, '', '/regie'); } catch (x) { setError(errorText(x)); setBusy(false); }
    }}>
      <h1 className="font-display text-5xl font-extrabold">Regie</h1>
      {first && <><p>Kies een wachtwoord voor de quizmaster, minstens 8 tekens. Je hebt het nodig op elk toestel waarop je de quiz bedient.</p>
        <label htmlFor="start">Startcode<input id="start" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" className={box} /></label></>}
      <label htmlFor="pw">{first ? 'Nieuw wachtwoord' : 'Wachtwoord'}<input id="pw" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete={first ? 'new-password' : 'current-password'} className={box} /></label>
      {error && <p role="alert" className="rounded-lg bg-[#f6d5d5] px-4 py-3">{error}</p>}
      <button className={blue} disabled={busy || first === null}>{first ? 'Wachtwoord opslaan' : 'Inloggen'}</button>
    </form>
  );
}

/** Knop die eerst om bevestiging vraagt; vergeet dat na 4 seconden. */
function Sure({ label, ask, onYes, disabled }: { label: string; ask: string; onYes: () => void; disabled?: boolean }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 4000); return () => clearTimeout(t); }, [armed]);
  return <button disabled={disabled} className={`${btn} ${armed ? 'border-[#8c1d2c] bg-[#8c1d2c] text-white' : ''}`} onClick={() => { if (armed) { setArmed(false); onYes(); } else setArmed(true); }}>{armed ? ask : label}</button>;
}

function nextStep(s: HostState): [string, string, string] {
  const q = s.q, dossier = q?.kind === 'dossier';
  const more = s.host.list.some((x) => x.status === 'klaar' && x.round === s.round?.title);
  const later = s.host.list.some((x) => x.status === 'klaar');
  const film = !!q?.film, tong = q?.kind === 'tongbreker', votes = q?.kind === 'meerderheid', stop = q?.kind === 'stop', imp = q?.kind === 'imposter';
  switch (s.phase) {
    case 'lobby': return ['Wachtkamer', `${s.people.filter((p) => p.joined).length} van ${s.people.length} spelers binnen.`, 'Start de quiz'];
    case 'welkom': return ['Svetlana aan het woord', 'Het praatje duurt ongeveer anderhalve minuut. Tik pas verder als ze klaar is.', 'Naar ronde 1'];
    case 'ronde': return [s.round!.title, s.round!.film ? 'Eerst speelt het introfilmpje, daarna staat de ronde groot op tv.' : 'De ronde staat groot op tv.', 'Eerste vraag aankondigen'];
    case 'aankondiging': return q!.isWager ? ['Inzetten', `${s.host.players.filter((p) => p.staked).length} van ${s.host.players.length} hebben ingezet.`, film ? 'Inzet sluiten, filmpje starten' : 'Inzet sluiten, vraag tonen'] : ['Aankondiging', s.round!.joker && !dossier ? 'Spelers kunnen nu hun joker inzetten.' : dossier ? 'De map ligt klaar op tv.' : 'De punten staan op tv.', film ? 'Filmpje starten' : dossier ? 'Verhaal tonen' : tong ? 'Tongbreker tonen' : 'Vraag tonen'];
    case 'film': return ['Het filmpje speelt', 'De vraag is nog niet zichtbaar, ook niet op de telefoons.', 'Vraag tonen'];
    case 'vraag': if (imp) return ['Imposter', 'Leg de regels uit. Daarna krijgt iedereen zijn woord op de telefoon.', 'Deel de woorden uit'];
      if (tong) return ['De tongbreker', 'Lees hem voor. Daarna is iedereen één voor één aan de beurt.', 'Begin met de eerste speler'];
      return [q!.audio ? 'De stem leest voor' : 'Lees de vraag voor', stop ? 'Leg uit: na 3, 2, 1 loopt de tijd. Tellen in je hoofd, telefoons en horloges weg.' : 'Antwoorden kan nog niet.', stop ? 'Start het aftellen' : dossier || votes ? 'Stemming openen' : 'Antwoorden openen'];
    case 'open': if (imp && !s.deadline) return ['De hints', 'Iedereen zegt om de beurt één woord, in de volgorde op tv. Jij ziet het woord ook niet, dus raad mee.', 'Start het stemmen'];
      if (tong) return [q!.beurt ? `${q!.beurt} is aan de beurt` : 'Iedereen is geweest', q!.beurt ? 'Tik na elke poging op gelukt of mislukt.' : 'Klaar voor de uitslag.', 'Toon wie drinkt en wie uitdeelt'];
      if (stop) return ['De stopklok loopt', 'Alleen jij ziet wie al gestopt is. Zeg niets!', 'Nu sluiten'];
      return ['De klok loopt', 'Sluit vanzelf als iedereen klaar is of de tijd om is.', 'Nu sluiten'];
    case 'gesloten': if (q?.kind === 'tekst') { const n = s.host.teksten?.filter((x) => x.goed == null).length ?? 0; return ['Keur de antwoorden', n ? `Nog ${n} te keuren. Op tv staat wat iedereen typte, nog niet wat goed is.` : 'Alles is gekeurd. Bij de onthulling speelt eerst het originele filmpje.', 'Onthul de tekst']; }
      return dossier ? ['Discussie', 'Laat ze elkaar beschuldigen. De stemmen liggen vast.', 'Stop de discussie en onthul'] : votes || imp ? ['De stemmen zijn binnen', 'De uitslag is nog geheim.', imp ? 'Onthul de imposter' : 'Onthul de uitslag'] : stop ? ['Alle tijden zijn binnen', 'De tijden zijn nog geheim.', 'Onthul de tijden'] : ['Gesloten', 'De antwoorden staan op tv, het goede nog niet.', 'Onthul het antwoord'];
    case 'onthulling': return ['Onthuld', tong ? 'Wacht tot iedereen heeft gedronken en uitgedeeld.' : dossier ? `${daders(q!).join(' en ')} ${q!.answer!.author2 ? 'mogen' : 'mag'} het uitleggen.` : 'De punten zijn verwerkt.', more ? 'Volgende vraag' : later ? 'Tussenstand tonen' : 'Naar het eindklassement'];
    case 'stand': return ['Tussenstand', s.standings?.some((r) => r.drank) ? 'Wacht tot iedereen heeft gedronken en uitgedeeld.' : s.standings!.length < 2 ? 'Er doen nog geen twee spelers mee. Op tv staat een voorbeeld.' : 'De stand verschijnt van laatste naar eerste.', later ? 'Volgende ronde' : 'Naar het eindklassement'];
    case 'finale': return ['Eindklassement', ['Plaats 4 en lager staan op tv.', 'De nummer 3 is onthuld.', 'De nummer 2 is onthuld.', 'De winnaar is bekend.'][s.step], ['Onthul nummer 3', 'Onthul nummer 2', 'Onthul de winnaar', 'De quiz is klaar'][s.step]];
  }
}

function Desk({ token, out }: { token: string; out: () => void }) {
  const load = useMemo(() => () => rpc<HostState>('regie_stand', { p_host: token }), [token]);
  const { state: s, error, refresh, now } = useLive<HostState>(load as () => Promise<HostState>, 'regie');
  const secs = useSeconds(s, now);
  const [tab, setTab] = useState<'spel' | 'spelers' | 'vragen'>('spel');
  const [busy, setBusy] = useState(false), [fault, setFault] = useState<string | null>(null);
  useWakeLock();
  useEffect(() => { if (error?.startsWith('Log opnieuw')) out(); }, [error, out]);
  const run = async (fn: string, args: Record<string, unknown> = {}) => {
    setBusy(true); setFault(null);
    try { await rpc(fn, { p_host: token, ...args }); await refresh(); } catch (e) { setFault(errorText(e)); refresh(); } finally { setBusy(false); }
  };
  const terug = (p_nu = false) => run('regie_terug', { p_version: s!.version, p_nu });
  const act = (p_action: string, p_id: string | null = null, p_points: number | null = null) => run('regie_actie', { p_action, p_id, p_points });
  if (!s) return <p className="p-8">{error ?? 'Even verbinden…'}</p>;
  if (s.leeg) return <div className="mx-auto flex max-w-sm flex-col gap-4 px-4 pt-16"><h1 className="font-display text-5xl font-extrabold">Regie</h1><p>Er staat nog geen quiz klaar. Je krijgt straks een spelcode voor de spelers.</p>{fault && <p role="alert">{fault}</p>}<button className={blue} disabled={busy} onClick={() => run('regie_start')}>Quiz klaarzetten</button></div>;

  const kijkt = s.host.terug, [head, uitleg, verder] = nextStep(s);
  const hint = kijkt ? 'Met deze knop kom je stap voor stap weer waar jullie waren.' : uitleg, label = kijkt ? 'Eén stap vooruit' : verder;
  const done = new Set(s.q?.answered ?? []), sol = s.host.solution, dossier = s.q?.kind === 'dossier';
  const paused = s.pausedLeft != null, turn = s.q?.kind === 'tongbreker' && s.phase === 'open', hints = s.q?.kind === 'imposter' && s.phase === 'open' && !s.deadline;
  return (
    <div className="mx-auto max-w-2xl px-4 pb-52 pt-4">
      <nav className="mb-5 grid grid-cols-3 gap-2">{(['spel', 'spelers', 'vragen'] as const).map((t) => <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)} className={`min-h-12 rounded-lg font-semibold capitalize ${tab === t ? 'bg-inkt text-white' : 'border border-[#7a8396]'}`}>{t}</button>)}</nav>
      {(fault || error) && <p role="alert" className="mb-4 rounded-lg bg-[#f6d5d5] px-4 py-3">{fault ?? error}</p>}

      {tab === 'spel' && (
        <div className="flex flex-col gap-5">
          {kijkt && (
            <section className="flex flex-col gap-3 rounded-xl border-2 border-goud bg-[#fbeecb] p-4">
              <p><b>Je kijkt terug.</b> Tv en telefoons kijken mee. De quiz staat stil, alle punten en antwoorden blijven bewaard.</p>
              <div className="flex flex-wrap gap-2">
                <button className={`${btn} bg-white`} disabled={busy || !s.host.kanTerug} onClick={() => terug()}>Nog een stap terug</button>
                <button className={`${btn} bg-white`} disabled={busy} onClick={() => terug(true)}>Meteen naar waar we waren</button>
              </div>
            </section>
          )}
          <div className="flex items-end justify-between gap-4">
            <div><p className="text-[#454d5e]">{s.round ? `Ronde ${s.round.nr}: ${s.round.title}` : `Spelcode ${s.code}`}{s.q && !s.q.isTiebreak ? `, ${s.q.nr} van ${s.q.total}` : ''}</p><h1 className="font-display text-4xl font-extrabold leading-tight">{paused ? 'Gepauzeerd' : head}</h1></div>
            {secs != null && <span className="font-display text-6xl font-extrabold leading-none tabular-nums">{secs}</span>}
          </div>
          {sol && s.phase !== 'stand' && (
            <section className="flex flex-col gap-3 rounded-xl bg-white p-4">
              <p className="text-xl leading-snug">{sol.prompt}</p>
              {sol.options.length > 0 && <ol className="flex flex-col gap-1">{sol.options.map((o, i) => <li key={i} className={`rounded px-2 py-1 ${i === sol.choice ? 'bg-[#d5e6ff] font-semibold' : ''}`}>{'ABCDEF'[i]}. {o}{i === sol.choice ? ' (goed)' : ''}</li>)}</ol>}
              {sol.options2 && <><p>{sol.prompt2}</p><ol className="flex flex-col gap-1">{sol.options2.map((o, i) => <li key={i} className={`rounded px-2 py-1 ${i === sol.choice2 ? 'bg-[#d5e6ff] font-semibold' : ''}`}>{'ABCDEF'[i]}. {o}{i === sol.choice2 ? ' (goed)' : ''}</li>)}</ol></>}
              {sol.number != null && <p>{s.q!.kind === 'stop' ? 'Doel' : 'Antwoord'}: <b>{waarde(sol.number, s.q!.kind, s.q!.unit)}</b></p>}
              {sol.tekst && <p>Antwoord: <b>{sol.tekst}</b></p>}
              {sol.author && <p>Gaat over: <b>{sol.author}{sol.author2 ? ` en ${sol.author2}, allebei goed` : ''}</b></p>}
              {sol.verteller && <p>Kent het antwoord al: <b>{sol.verteller}</b>. Die stemt voor de schijn mee en krijgt nooit de 200 punten.</p>}
              {sol.note && <p className="rounded-lg bg-[#fbeecb] px-3 py-2">{sol.note}</p>}
              {s.q!.jokers.length > 0 && <p>Joker ingezet door {s.q!.jokers.join(', ')}</p>}
            </section>
          )}
          {s.phase === 'lobby' && <section className="flex flex-col gap-2 rounded-xl bg-white p-4"><p>Open op de laptop aan de tv: <b>{typeof location === 'undefined' ? '' : location.host}/scherm</b></p><p>Spelers scannen de QR-code op tv, of gaan naar {typeof location === 'undefined' ? '' : location.host} met code <b>{s.code}</b>.</p></section>}
          {s.phase === 'stand' && s.standings!.some((r) => r.drank) && (
            <section className="flex flex-col gap-1 rounded-xl bg-white p-4">
              <p className="rounded-lg bg-rood px-3 py-2 text-white">Drinken: <b>{s.standings!.filter((r) => r.drank === 'drinkt').map((r) => r.name).join(', ') || 'niemand'}</b></p>
              <p className="rounded-lg bg-groen px-3 py-2 text-white">Uitdelen: <b>{s.standings!.filter((r) => r.drank === 'deelt').map((r) => r.name).join(', ')}</b></p>
              <p className="text-[#454d5e]">{DRINKEN} Iedere uitdeler kiest iemand anders.</p>
            </section>
          )}
          {!!s.host.teksten?.length && s.q?.kind === 'tekst' && (
            <section className="flex flex-col gap-2">
              {s.host.teksten.map((x) => (
                <div key={x.id} className="flex items-center gap-2 rounded-xl bg-white p-3">
                  <p className="min-w-0 flex-1" style={{ overflowWrap: 'anywhere' }}><span className="text-[#454d5e]">{x.name}</span><br /><b>{x.tekst}</b></p>
                  <button aria-pressed={x.goed === true} aria-label={`${x.name} goed`} className={`${btn} ${x.goed === true ? 'border-groen bg-groen text-white' : ''}`} disabled={busy} onClick={() => act('keur', x.id, 1)}>Goed</button>
                  <button aria-pressed={x.goed === false} aria-label={`${x.name} fout`} className={`${btn} ${x.goed === false ? 'border-[#8c1d2c] bg-[#8c1d2c] text-white' : ''}`} disabled={busy} onClick={() => act('keur', x.id, 0)}>Fout</button>
                </div>
              ))}
              {s.host.teksten.some((x) => x.goed == null) && <button className={`${btn} self-start`} disabled={busy} onClick={() => act('keur_rest')}>De rest is fout</button>}
            </section>
          )}
          {turn && (
            <section className="flex flex-col gap-3">
              {s.q!.beurt && <><p className="text-lg">{s.q!.poging === 3 ? 'Laatste poging' : `Poging ${s.q!.poging} van 3`}</p>
                <div className="grid grid-cols-2 gap-3">
                  <button className="min-h-20 rounded-xl bg-goud text-xl font-semibold disabled:opacity-60" disabled={busy} onClick={() => act('gelukt', null, s.version)}>Gelukt</button>
                  <button className="min-h-20 rounded-xl bg-[#8c1d2c] text-xl font-semibold text-white disabled:opacity-60" disabled={busy} onClick={() => act('misgegaan', null, s.version)}>Mislukt</button>
                </div></>}
              {s.q!.uitslag!.length > 0 && <p>{s.q!.uitslag!.map((x) => `${x.name} ${x.n ? 'gelukt' : 'mislukt'}`).join(', ')}</p>}
              {(s.q!.uitslag!.length > 0 || s.q!.poging! > 1) && <button className={`${btn} self-start`} disabled={busy} onClick={() => act('beurt_terug', null, s.version)}>Laatste tik terugdraaien</button>}
            </section>
          )}
          {s.q?.kind === 'tongbreker' && s.phase === 'onthulling' && s.drank && (
            <section className="flex flex-col gap-1 rounded-xl bg-white p-4">
              <p className="rounded-lg bg-rood px-3 py-2 text-white">Drinken: <b>{s.q.uitslag!.filter((x) => !x.n).map((x) => x.name).join(', ') || 'niemand'}</b></p>
              <p className="rounded-lg bg-groen px-3 py-2 text-white">Uitdelen: <b>{s.q.uitslag!.filter((x) => x.n).map((x) => x.name).join(', ') || 'niemand'}</b></p>
              <p className="text-[#454d5e]">{DRINKEN}</p>
            </section>
          )}
          {s.phase === 'onthulling' && s.q!.answer!.imposter && <section className="rounded-xl bg-white p-4"><p>De imposter was <b>{s.q!.answer!.imposter.naam}</b>, het woord was <b>{s.q!.answer!.imposter.woord}</b>. {s.q!.answer!.imposter.gepakt ? (s.drank ? 'Gepakt, dus drinken.' : 'Gepakt.') : `Ontsnapt: ${s.q!.points * 3} punten.`}</p></section>}
          {s.phase === 'onthulling' && s.q!.answer!.meest && <section className="rounded-xl bg-white p-4"><p>{s.drank ? 'Drinken' : 'Meeste stemmen'}: <b>{s.q!.answer!.meest.join(', ') || 'niemand'}</b></p></section>}
          {!turn && !hints && ['open', 'gesloten'].includes(s.phase) && (
            <section><h2 className="mb-2 font-semibold">{done.size} van {s.host.players.length} {dossier || s.q?.kind === 'meerderheid' || s.q?.kind === 'imposter' ? 'gestemd' : s.q?.kind === 'stop' ? 'gestopt' : 'ingestuurd'}</h2>
              <div className="flex flex-wrap gap-2">{s.host.players.map((p) => <span key={p.id} className={`rounded-full border px-3 py-1 ${done.has(p.pid) ? 'border-[#17314f] bg-[#17314f] text-white' : 'border-[#7a8396]'}`}>{p.name}</span>)}</div></section>
          )}
          <div className="flex flex-wrap gap-2">
            {s.phase === 'ronde' && s.round!.film && <button className={btn} disabled={busy} onClick={() => act('opnieuw')}>Intro opnieuw</button>}
            {s.phase === 'film' && <button className={btn} disabled={busy} onClick={() => act('opnieuw')}>Filmpje opnieuw</button>}
            {!kijkt && hints && <Sure label="Nieuw woord loten" ask="Iedereen krijgt een nieuw woord. Doen?" disabled={busy} onYes={() => act('hertrek', null, s.version)} />}
            {s.phase === 'open' && !turn && !hints && s.q?.kind !== 'stop' && <button className={btn} disabled={busy} onClick={() => act(paused ? 'hervat' : 'pauze')}>{paused ? 'Hervatten' : 'Pauze'}</button>}
            {s.phase === 'gesloten' && s.q?.kind !== 'stop' && <button className={btn} disabled={busy} onClick={() => act('heropen')}>Nog 15 seconden</button>}
            {s.phase === 'welkom' && <button className={btn} disabled={busy} onClick={() => act('opnieuw')}>Praatje opnieuw</button>}
            {s.q?.audio && (s.phase === 'vraag' || s.phase === 'open') && <button className={btn} disabled={busy} onClick={() => act('opnieuw')}>Geluid opnieuw</button>}
            {!kijkt && ['aankondiging', 'film', 'vraag', 'open', 'gesloten'].includes(s.phase) && <Sure label="Overslaan" ask="Echt overslaan?" disabled={busy} onYes={() => act('overslaan')} />}
            {!kijkt && s.phase === 'onthulling' && !s.q!.void && <Sure label="Vraag ongeldig verklaren" ask="Punten terugdraaien?" disabled={busy} onYes={() => act('ongeldig')} />}
            {!kijkt && ['lobby', 'ronde', 'stand'].includes(s.phase) && <>
              <button className={btn} disabled={busy} onClick={() => act('drank')}>Drankregel {s.drank ? 'uitzetten' : 'aanzetten'}</button>
              {s.phase === 'lobby' && <button className={btn} disabled={busy} onClick={() => act('stem')}>Praatje van Svetlana {s.stem ? 'overslaan' : 'toch afspelen'}</button>}
            </>}
            {s.host.tie && <button className={`${btn} bg-goud`} disabled={busy} onClick={() => act('beslissing')}>Gelijke stand: speel de beslissingsvraag</button>}
          </div>
          {!kijkt && s.host.kanTerug && !(s.q?.kind === 'stop' && s.phase === 'open') && <div className="border-t border-[#d3cdbb] pt-4"><Sure label="↶ Eén stap terug" ask="Zeker terug op tv?" disabled={busy} onYes={() => terug()} /></div>}
        </div>
      )}
      {tab === 'spelers' && <Players s={s} busy={busy} act={act} done={done} />}
      {tab === 'vragen' && <List s={s} busy={busy} act={act} restart={() => run('regie_start')} out={out} />}

      <div className="fixed inset-x-0 bottom-0 border-t border-[#d3cdbb] bg-room px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
        <div className="mx-auto max-w-2xl"><p className="mb-2 text-[#454d5e]">{paused ? 'De klok staat stil. Hervat om verder te gaan.' : hint}</p>
          <button className={blue} disabled={busy || paused || !!s.host.teksten?.some((x) => x.goed == null) || (turn && !!s.q!.beurt) || (!kijkt && s.phase === 'finale' && s.step >= 3)} onClick={() => run('regie_volgende', { p_version: s.version })}>{label}</button></div>
      </div>
    </div>
  );
}

type Act = (a: string, id?: string | null, pts?: number | null) => Promise<void>;

function Players({ s, busy, act, done }: { s: HostState; busy: boolean; act: Act; done: Set<string> }) {
  const [open, setOpen] = useState<string | null>(null), [pts, setPts] = useState('50');
  const n = Math.abs(parseInt(pts, 10)) || 0, missing = s.people.filter((p) => !p.joined);
  return (
    <div className="flex flex-col gap-2">
      {s.host.players.map((p) => (
        <section key={p.id} className="rounded-xl bg-white">
          <button className="flex min-h-14 w-full items-center gap-3 px-4 text-left text-lg" aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? null : p.id)}>
            <b className="w-6">{p.rank}</b><span className="flex-1">{p.name}{!p.online && <span className="ml-2 text-base text-[#8c1d2c]">niet verbonden</span>}</span><b>{punten(p.total)}</b>
          </button>
          {open === p.id && (
            <div className="flex flex-wrap items-center gap-2 px-4 pb-4">
              <label htmlFor="pts">Punten</label><input id="pts" inputMode="numeric" value={pts} onChange={(e) => setPts(e.target.value.replace(/\D/g, '').slice(0, 4))} className="min-h-12 w-24 rounded-lg border border-[#7a8396] px-3 text-lg" />
              <button className={btn} disabled={busy || !n} onClick={() => act('corrigeer', p.id, n)}>Erbij</button>
              <button className={btn} disabled={busy || !n} onClick={() => act('corrigeer', p.id, -n)}>Eraf</button>
              {s.phase === 'open' && done.has(p.pid) && <Sure label="Antwoord wissen" ask="Echt wissen?" disabled={busy} onYes={() => act('reset', p.id)} />}
              <Sure label="Naam vrijgeven" ask="Ander toestel toelaten?" disabled={busy} onYes={() => act('vrijgeven', p.id)} />
            </div>
          )}
        </section>
      ))}
      {missing.length > 0 && <p className="mt-2 text-[#454d5e]">Nog niet binnen: {missing.map((p) => p.name).join(', ')}</p>}
      {s.host.log.length > 0 && <section className="mt-4"><h2 className="font-semibold">Ingrepen</h2><ul>{s.host.log.map((l, i) => <li key={i} className="text-[#454d5e]">{new Date(l.at).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })} {l.action}{l.detail ? `: ${l.detail}` : ''}</li>)}</ul></section>}
    </div>
  );
}

function List({ s, busy, act, restart, out }: { s: HostState; busy: boolean; act: Act; restart: () => void; out: () => void }) {
  const rounds = [...new Set(s.host.list.map((x) => x.round))];
  return (
    <div className="flex flex-col gap-6">
      {rounds.map((r) => (
        <section key={r}><h2 className="mb-2 font-display text-2xl font-bold">{r}</h2>
          <ul className="flex flex-col gap-2">{s.host.list.filter((x) => x.round === r).map((x) => {
            const free = x.status === 'klaar' || x.status === 'reserve';
            return (
              <li key={x.id} className={`rounded-xl p-3 ${x.status === 'klaar' ? 'bg-white' : 'bg-white/50 text-[#454d5e]'}`}>
                <p className="line-clamp-2">{x.prompt}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2"><span className="mr-auto text-[#454d5e]">{x.status}{x.points ? `, ${x.points} punten` : ''}</span>
                  {free && <><button aria-label="Omhoog" className={btn} disabled={busy} onClick={() => act('omhoog', x.id)}>↑</button><button aria-label="Omlaag" className={btn} disabled={busy} onClick={() => act('omlaag', x.id)}>↓</button>
                    <button className={btn} disabled={busy} onClick={() => act(x.status === 'klaar' ? 'reserve' : 'inzetten', x.id)}>{x.status === 'klaar' ? 'Naar reserve' : 'Meespelen'}</button></>}</div>
              </li>
            );
          })}</ul></section>
      ))}
      <section className="flex flex-col items-start gap-3 border-t border-[#d3cdbb] pt-5"><p>Na het proefspelen begin je hier met een schone lei. Alle spelers melden zich dan opnieuw aan met een nieuwe code.</p>
        <Sure label="Nieuwe quiz starten" ask="Alles op nul zetten?" disabled={busy} onYes={restart} /><button className={btn} onClick={out}>Uitloggen</button></section>
    </div>
  );
}
