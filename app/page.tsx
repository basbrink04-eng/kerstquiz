'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { daders, direct, DRINKEN, errorText, keuzes, NIETS, punten, revealDelay, rpc, standKlaar, store, useAfter, useAftellen, useLive, useSeconds, useWakeLock, VAK_MS, verdachten, waarde, type Me, type Question, type State } from '@/lib/quiz';

type PlayerState = State & { me: Me };
const KEY = 'kerstquiz-speler';

const big = 'w-full min-h-14 rounded-xl px-4 py-3 text-lg font-semibold disabled:opacity-60';
const gold = `${big} bg-goud text-inkt`;
const quiet = `${big} border border-rand bg-vlak text-room`;
const title = 'font-display font-bold leading-none text-balance';

export default function Page() {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => { setToken(store.get(KEY)); }, []);
  if (token === undefined) return null;
  if (!token) return <Join notice={notice} onJoin={(t) => { store.set(KEY, t); setToken(t); }} />;
  return <Play token={token} onGone={() => { store.set(KEY, null); setNotice('Meld je opnieuw aan om mee te doen.'); setToken(null); }} />;
}

function Shell({ left, right, children }: { left?: string; right?: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-5 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4">
      <header className="flex justify-between gap-4 text-[15px] text-mist"><span>{left ?? 'Kerstquiz 2026'}</span><span>{right}</span></header>
      {children}
    </main>
  );
}

function Join({ notice, onJoin }: { notice: string | null; onJoin: (t: string) => void }) {
  const [code, setCode] = useState('');
  const [game, setGame] = useState<State | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const find = useCallback(async (c: string) => {
    setBusy(true); setError(null);
    try { setGame(await rpc<State>('quiz_scherm', { p_code: c })); setCode(c); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }, []);
  useEffect(() => {
    const c = new URLSearchParams(location.search).get('c');
    if (c) find(c);
  }, [find]);
  useEffect(() => { // namen die intussen gekozen zijn
    if (!game) return;
    const t = setInterval(() => rpc<State>('quiz_scherm', { p_code: game.code }).then(setGame, () => {}), 3000);
    return () => clearInterval(t);
  }, [game?.code]); // eslint-disable-line react-hooks/exhaustive-deps

  const join = async () => {
    setBusy(true); setError(null);
    try { onJoin(await rpc<string>('quiz_deelnemen', { p_code: game!.code, p_participant: pick })); }
    catch (e) { setError(errorText(e)); setPick(null); setBusy(false); }
  };

  const chosen = game?.people.find((p) => p.id === pick);
  return (
    <Shell>
      <h1 className={`${title} mt-6 text-6xl`}>Kerstquiz 2026</h1>
      {notice && !error && <p className="text-mist">{notice}</p>}
      {error && <p role="alert" className="rounded-lg bg-[#5a1f28] px-4 py-3">{error}</p>}
      {!game ? (
        <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (code.trim()) find(code); }}>
          <label htmlFor="code" className="text-lg">Welke spelcode staat er op tv?</label>
          <input id="code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={4} autoComplete="off" autoCapitalize="characters" spellCheck={false}
            className="w-full rounded-xl border-2 border-rand bg-vlak px-4 py-3 text-center font-display text-5xl font-bold tracking-[.2em]" />
          <button className={gold} disabled={busy}>Verder</button>
        </form>
      ) : (
        <>
          <h2 className="text-xl font-semibold">Wie ben jij?</h2>
          <div className="grid grid-cols-2 gap-2">
            {game.people.map((p) => (
              <button key={p.id} disabled={p.joined} aria-pressed={pick === p.id} onClick={() => setPick(p.id)}
                className={`min-h-14 rounded-lg border-2 text-lg font-medium ${pick === p.id ? 'border-licht bg-blauw' : 'border-rand bg-vlak'} disabled:border-transparent disabled:bg-transparent disabled:text-[#8390a8] disabled:line-through`}>
                {p.name}
              </button>
            ))}
          </div>
          <button className={gold} disabled={!chosen || busy} onClick={join}>{chosen ? `Ik ben ${chosen.name}` : 'Kies je naam'}</button>
          <p className="text-sm text-mist">Is je naam al doorgestreept? Vraag Bas om hem vrij te geven.</p>
        </>
      )}
    </Shell>
  );
}

function Play({ token, onGone }: { token: string; onGone: () => void }) {
  const load = useMemo(() => () => rpc<PlayerState | null>('quiz_speler', { p_token: token }), [token]);
  const { state: s, error, refresh, now } = useLive<PlayerState>(load, 'spel');
  const secs = useSeconds(s, now);
  useWakeLock();
  useEffect(() => { if (s === null) onGone(); }, [s, onGone]);
  if (!s) return <Shell><p className="m-auto text-mist">{error ?? 'Even verbinden…'}</p></Shell>;

  return (
    <Shell left={s.me.name} right={s.q && s.round ? (s.q.isTiebreak ? 'Beslissing' : `Vraag ${s.q.nr} van ${s.q.total}`) : undefined}>
      {error && <p role="status" className="rounded-lg bg-[#5a1f28] px-4 py-2 text-sm">Verbinding kwijt. We proberen het opnieuw.</p>}
      <Body key={`${s.phase}-${s.q?.id ?? s.round?.nr ?? ''}`} s={s} token={token} secs={secs} now={now} refresh={refresh} />
    </Shell>
  );
}

function Look({ head, text }: { head: string; text?: React.ReactNode }) {
  return <div className="op my-auto flex flex-col gap-3 pb-20"><h1 className={`${title} text-5xl`}>{head}</h1>{text && <p className="text-lg text-mist">{text}</p>}</div>;
}

type P = { s: PlayerState; token: string; secs: number | null; now: () => number; refresh: () => Promise<void> };

function Body(p: P) {
  const { s, now } = p;
  switch (s.phase) {
    case 'lobby': return <Look head={`Welkom, ${s.me.name}`} text="Je doet mee. Leg je telefoon klaar en kijk naar de televisie." />;
    case 'welkom': return <Look head="Kijk naar de televisie" text="Svetlana heeft iets te zeggen." />;
    case 'ronde': return s.round!.film ? <Look head="Kijk naar de televisie" text={`Ronde ${s.round!.nr} van ${s.round!.total} begint zo.`} /> : <Look head={s.round!.title} text={s.round!.subtitle ?? `Ronde ${s.round!.nr} van ${s.round!.total} begint zo.`} />;
    case 'aankondiging': return s.q!.isWager ? <Wager {...p} /> : <Intro {...p} />;
    case 'film': return <Look head="Kijk naar de televisie" text="Na het filmpje komt de vraag." />;
    case 'vraag': return <><Prompt s={s} /><p className="text-mist">{s.q!.kind === 'tongbreker' ? 'Oefen vast in je hoofd. Straks ben jij aan de beurt.' : s.q!.kind === 'imposter' ? 'Je krijgt zo je geheime woord. Laat je telefoon aan niemand zien.' : s.q!.kind === 'stop' ? 'Na 3, 2, 1 loopt de tijd. Je ziet geen klok, dus tel in je hoofd en tik op stop.' : s.q!.kind === 'meerderheid' ? 'Straks stem je op een naam. Punten als je stemt wat de meesten stemmen.' : 'Luister naar de vraag. Daarna kun je antwoorden.'}</p></>;
    case 'open': return s.q!.kind === 'imposter' && !s.deadline ? <Woord s={s} /> : s.q!.kind === 'imposter' && !s.q!.volgorde!.includes(s.me.name) ? <Toekijken /> : s.q!.kind === 'keuze' ? <Choice {...p} /> : s.q!.kind === 'tekst' ? <Typ {...p} /> : s.q!.kind === 'dubbel' ? <Double {...p} /> : s.q!.kind === 'tongbreker' ? <Turn s={s} /> : s.q!.kind === 'stop' ? <Stop {...p} /> : s.q!.kind === 'dossier' || s.q!.kind === 'meerderheid' || s.q!.kind === 'imposter' ? <Vote {...p} /> : <Guess {...p} />;
    case 'gesloten': return <Closed s={s} />;
    case 'onthulling': return <Result {...p} />;
    case 'stand': return <Stand s={s} now={now} />;
    case 'finale': return s.step >= 3 && s.me.rank ? <Standing me={s.me} final /> : <Look head="Kijk naar de televisie" text="Het eindklassement wordt onthuld." />;
  }
}

const Toekijken = () => <Look head="Je kijkt even mee" text="Je kwam binnen nadat de woorden waren verdeeld." />;

/** Het geheime woord blijft verborgen tot je tikt, zodat je buurman niet meekijkt. */
function Woord({ s }: { s: PlayerState }) {
  const [open, setOpen] = useState(false), nr = s.q!.volgorde!.indexOf(s.me.name) + 1;
  if (!nr) return <Toekijken />;
  return (
    <div className="op my-auto flex flex-col gap-5 pb-10">
      <button onClick={() => setOpen(!open)} aria-pressed={open} className="flex min-h-64 flex-col items-center justify-center gap-3 rounded-xl border-2 border-rand bg-vlak px-4 text-center">
        {open ? <><span className="text-lg text-mist">{s.me.imposter ? 'Jij kent het woord niet' : 'Het geheime woord is'}</span><span className={`${title} text-5xl text-goud`}>{s.me.imposter ? 'Jij bent de imposter' : s.me.woord}</span><span className="text-mist">Tik om te verbergen</span></>
          : <><span className={`${title} text-4xl`}>Tik om te kijken</span><span className="text-mist">Houd je telefoon voor jezelf</span></>}
      </button>
      <p className="text-lg">{open ? (s.me.imposter ? 'Bluf mee. Luister goed naar de hints en noem een woord dat erbij zou kunnen passen.' : 'Noem één woord dat erbij past. Niet te duidelijk, want de imposter luistert mee.') : `Je bent als nummer ${nr} aan de beurt.`}</p>
    </div>
  );
}

function Prompt({ s }: { s: State }) {
  const q = s.q!;
  if (q.kind === 'imposter' && s.phase !== 'vraag') return <h1 className="text-2xl font-semibold leading-snug">Wie is de imposter?</h1>;
  return q.kind === 'dossier'
    ? <p className="rounded bg-papier px-4 py-4 font-typed text-[17px] leading-snug text-inkt">{direct(q) ? q.prompt : `“${q.prompt}”`}</p>
    : <h1 className="text-2xl font-semibold leading-snug text-balance">{q.prompt}</h1>;
}

/** Voert een actie uit, laat fouten zien en haalt daarna de stand op. */
function useSend(refresh: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async (fn: string, args: Record<string, unknown>) => {
    setBusy(true); setError(null);
    try {
      for (let i = 0; ; i++) {
        try { await rpc(fn, args); break; } catch (e) {
          if (!(e as { net?: boolean }).net || i >= 3) throw e;
          await new Promise((r) => setTimeout(r, 400 * (i + 1)));
        }
      }
      await refresh();
      return true;
    } catch (e) { setError(errorText(e)); refresh(); return false; } finally { setBusy(false); }
  };
  return { busy, error, send };
}
const Fault = ({ text }: { text: string | null }) => (text ? <p role="alert" className="rounded-lg bg-[#5a1f28] px-4 py-3">{text}</p> : null);

function Clock({ s, secs }: { s: State; secs: number | null }) {
  if (secs == null) return null;
  const paused = s.pausedLeft != null;
  return (
    <div className="flex items-center gap-3" aria-hidden>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-vlak"><div className={`h-full transition-[width] duration-200 ${secs <= 5 ? 'bg-goud' : 'bg-licht'}`} style={{ width: `${Math.min(100, (secs / s.q!.seconds) * 100)}%` }} /></div>
      <span className="min-w-14 text-right font-display text-3xl font-bold tabular-nums">{paused ? 'Pauze' : secs}</span>
    </div>
  );
}

function Intro({ s, token, refresh }: P) {
  const { busy, error, send } = useSend(refresh);
  const q = s.q!, j = s.me.joker;
  const allowed = s.round!.joker && q.kind !== 'dossier' && q.kind !== 'tongbreker' && !q.isTiebreak;
  return (
    <div className="op my-auto flex flex-col gap-5 pb-10">
      <div>
        <p className="text-lg text-mist">{q.category ?? s.round!.title}</p>
        <h1 className={`${title} text-7xl text-goud`}>{q.isTiebreak ? 'Beslissing' : punten(q.points)}</h1>
        {!q.isTiebreak && <p className="text-lg text-mist">punten te verdienen{q.bonus ? `, en ${q.bonus} bonus als je alles goed hebt` : ''}</p>}
      </div>
      <Fault text={error} />
      {allowed && (j === 'op' ? <p className="text-mist">Je joker is al gebruikt.</p> : (
        <div className="flex flex-col gap-2">
          <button disabled={busy} aria-pressed={j === 'nu'} className={j === 'nu' ? gold : quiet} onClick={() => send('quiz_joker', { p_token: token, p_aan: j !== 'nu' })}>
            {j === 'nu' ? 'Joker staat aan. Tik om terug te nemen' : 'Zet je joker in'}
          </button>
          <p className="text-sm text-mist">Verdubbelt je punten voor deze vraag. Je hebt er één voor de hele avond.</p>
        </div>
      ))}
    </div>
  );
}

function Wager({ s, token, refresh }: P) {
  const { busy, error, send } = useSend(refresh);
  const max = s.me.maxStake ?? 0;
  const [n, setN] = useState(s.me.stake ?? 0);
  const saved = s.me.stake != null && s.me.stake === n;
  return (
    <div className="op my-auto flex flex-col gap-5 pb-6">
      <div><p className="text-lg text-mist">De inzetvraag gaat over</p><h1 className={`${title} text-5xl`}>{s.q!.category ?? s.round!.title}</h1></div>
      {max === 0 ? <p className="text-lg">Je hebt te weinig punten om in te zetten. Je kunt wel meespelen voor de eer.</p> : (
        <>
          <p>Je hebt {punten(s.me.total ?? 0)} punten. Goed is erbij, fout of niets invullen is eraf.</p>
          <output htmlFor="inzet" className="text-center font-display text-8xl font-extrabold leading-none text-goud">{punten(n)}</output>
          <input id="inzet" aria-label="Je inzet" type="range" min={0} max={max} step={10} value={n} onChange={(e) => setN(+e.target.value)} className="h-11 w-full accent-[#e0b354]" />
          <div className="grid grid-cols-4 gap-2">
            {[['Niets', 0], ['Beetje', .25], ['Helft', .5], ['Alles', 1]].map(([l, f]) => <button key={l} className="min-h-12 rounded-lg border border-rand bg-vlak" onClick={() => setN(Math.floor((max * (f as number)) / 10) * 10)}>{l}</button>)}
          </div>
          <Fault text={error} />
          <button className={gold} disabled={busy || saved} onClick={() => send('quiz_inzet', { p_token: token, p_amount: n })}>{saved ? 'Je inzet staat' : s.me.stake != null ? 'Wijzig je inzet' : 'Zet in'}</button>
          <p className="text-sm text-mist">Wijzigen kan tot de vraag verschijnt. Niemand ziet je inzet.</p>
        </>
      )}
    </div>
  );
}

function Choice({ s, token, secs, refresh }: P) {
  const { busy, error, send } = useSend(refresh);
  const [tapped, setTapped] = useState<number | null>(null);
  const picked = busy ? tapped : s.me.answer;
  const shut = secs === 0 || s.pausedLeft != null;
  return (
    <>
      <Clock s={s} secs={secs} />
      <Prompt s={s} />
      <div className="flex flex-col gap-3">
        {s.q!.options!.map((o, i) => (
          <button key={i} disabled={busy || shut} aria-pressed={picked === i} onClick={() => { setTapped(i); send('quiz_antwoord', { p_token: token, p_question: s.q!.id, p_number: i }); }}
            className={`flex min-h-16 items-center gap-4 rounded-xl border-2 px-4 py-2 text-left text-xl font-medium ${picked === i ? 'border-licht bg-blauw' : 'border-rand bg-vlak'}`}>
            <span className="font-display text-2xl font-bold text-goud">{'ABCDEF'[i]}</span>{o}
          </button>
        ))}
      </div>
      <Fault text={error} />
      <p role="status" className="text-mist">{busy ? 'Versturen…' : s.me.answered ? 'Ontvangen. Je kunt nog wijzigen zolang de klok loopt.' : 'Tik op je antwoord.'}</p>
    </>
  );
}

function Double({ s, token, secs, refresh }: P) {
  const { busy, error, send } = useSend(refresh);
  const [tapped, setTapped] = useState<number | null>(null);
  const [a, b] = keuzes((busy ? tapped : s.me.answer) ?? NIETS * 100 + NIETS);
  const shut = secs === 0 || s.pausedLeft != null, q = s.q!;
  const pick = (x: number, y: number) => { const n = x + 100 * y; setTapped(n); send('quiz_antwoord', { p_token: token, p_question: q.id, p_number: n }); };
  const button = (o: string, on: boolean, off: boolean, tap: () => void) => (
    <button key={o} disabled={busy || shut || off} aria-pressed={on} onClick={tap}
      className={`min-h-14 rounded-xl border-2 px-3 py-2 text-left font-medium leading-tight ${on ? 'border-licht bg-blauw' : 'border-rand bg-vlak'} ${off ? 'opacity-50' : ''}`}>{o}</button>
  );
  return (
    <>
      <Clock s={s} secs={secs} />
      <Prompt s={s} />
      <div className="grid grid-cols-2 gap-2">{q.options!.map((o, i) => button(o, a === i, false, () => pick(i, b)))}</div>
      <h2 className="text-lg font-semibold">{q.prompt2} <span className="font-normal text-goud">+{q.bonus}</span></h2>
      <div className="grid grid-cols-2 gap-2">{q.options2!.map((o, i) => button(o, b === i, a === NIETS, () => pick(a, i)))}</div>
      <Fault text={error} />
      <p role="status" className="text-mist">{busy ? 'Versturen…' : a === NIETS ? 'Kies eerst boven, dan onder.' : b === NIETS ? 'Ontvangen. Kies nu ook onder, voor de bonus.' : 'Ontvangen. Je kunt nog wijzigen zolang de klok loopt.'}</p>
    </>
  );
}

const Drink = ({ deals }: { deals: boolean }) => (
  <div className={`slag mt-4 rounded-xl px-5 py-4 ${deals ? 'bg-groen' : 'bg-rood'}`} style={{ animationDelay: '.6s' }}>
    <p className={`${title} text-4xl`}>{deals ? 'Jij deelt uit' : 'Jij drinkt'}</p>
    <p className="mt-1 text-lg">{deals ? `Wijs iemand aan: ${DRINKEN[0].toLowerCase()}${DRINKEN.slice(1)} Iedere uitdeler kiest iemand anders.` : `${DRINKEN} Jij kiest.`}</p>
  </div>
);

function Turn({ s }: { s: PlayerState }) {
  const q = s.q!, mine = q.beurt === s.me.name, rule = q.category ?? 'In één keer goed uitspreken';
  return (
    <div key={q.beurt} className="op my-auto flex flex-col gap-5 pb-10">
      <h1 className={`${title} text-5xl ${mine ? 'text-goud' : ''}`}>{mine ? 'Jij bent!' : s.me.answered ? (s.me.answer ? 'Gelukt!' : 'Mislukt') : q.beurt ? `${q.beurt} is aan de beurt` : 'Iedereen is geweest'}</h1>
      <Prompt s={s} />
      <p className="text-lg text-mist">{mine ? (q.poging === 3 ? `Laatste poging. ${rule}.` : `Poging ${q.poging} van 3. ${rule}.`) : s.me.answered ? (s.drank ? 'Straks zie je op tv wie er drinkt en wie er uitdeelt.' : 'Kijk naar de televisie.') : 'Jij komt straks aan de beurt.'}</p>
    </div>
  );
}

function Guess({ s, token, secs, refresh }: P) {
  const { busy, error, send } = useSend(refresh);
  const dur = s.q!.kind === 'duur', had = s.me.answered ? s.me.answer! : null;
  const [edit, setEdit] = useState(had == null);
  const [a, setA] = useState(had == null ? '' : String(dur ? Math.floor(had / 60) : had));
  const [b, setB] = useState(had == null || !dur ? '' : String(had % 60));
  const clean = (v: string) => v.replace(/[^\d]/g, '').slice(0, 9);
  const value = a === '' && b === '' ? null : dur ? +(a || 0) * 60 + +(b || 0) : +a;
  const shut = secs === 0 || s.pausedLeft != null;
  const field = 'w-full min-w-0 rounded-xl border-2 border-rand bg-vlak px-3 py-3 text-center font-display text-5xl font-bold';
  return (
    <>
      <Clock s={s} secs={secs} />
      <Prompt s={s} />
      {!edit && had != null ? (
        <div className="flex flex-col gap-4">
          <p role="status" className="text-mist">Ontvangen. Jouw schatting:</p>
          <p className={`${title} text-6xl`}>{waarde(had, s.q!.kind, s.q!.unit)}</p>
          <button className={quiet} disabled={shut} onClick={() => setEdit(true)}>Wijzigen</button>
        </div>
      ) : (
        <form className="flex flex-col gap-4" onSubmit={async (e) => { e.preventDefault(); if (value != null && await send('quiz_antwoord', { p_token: token, p_question: s.q!.id, p_number: value })) setEdit(false); }}>
          <div className="flex gap-3">
            <label className="flex flex-1 flex-col gap-1 text-mist">{dur ? 'Uren' : s.q!.unit === 'jaartal' ? 'Jaartal' : `Jouw schatting${s.q!.unit ? ` in ${s.q!.unit}` : ''}`}
              <input id="a" inputMode="numeric" autoComplete="off" value={a} onChange={(e) => setA(clean(e.target.value))} className={field} /></label>
            {dur && <label className="flex flex-1 flex-col gap-1 text-mist">Minuten<input id="b" inputMode="numeric" autoComplete="off" value={b} onChange={(e) => setB(clean(e.target.value).slice(0, 3))} className={field} /></label>}
          </div>
          <Fault text={error} />
          <button className={gold} disabled={busy || shut || value == null}>{busy ? 'Versturen…' : value == null ? 'Vul een schatting in' : `Verstuur ${waarde(value, s.q!.kind, s.q!.unit)}`}</button>
        </form>
      )}
    </>
  );
}

/** Zelf een antwoord typen; wijzigen kan tot de tijd om is. */
function Typ({ s, token, secs, refresh }: P) {
  const { busy, error, send } = useSend(refresh);
  const had = s.me.answered ? s.me.tekst ?? '' : null, [edit, setEdit] = useState(had == null), [a, setA] = useState(had ?? '');
  const shut = secs === 0 || s.pausedLeft != null, leeg = !a.trim();
  return (
    <>
      <Clock s={s} secs={secs} />
      <Prompt s={s} />
      {!edit && had != null ? (
        <div className="flex flex-col gap-4">
          <p role="status" className="text-mist">Ontvangen. Jouw antwoord:</p>
          <p className={`${title} text-4xl`} style={{ overflowWrap: 'anywhere' }}>{had}</p>
          <button className={quiet} disabled={shut} onClick={() => setEdit(true)}>Wijzigen</button>
        </div>
      ) : (
        <form className="flex flex-col gap-4" onSubmit={async (e) => { e.preventDefault(); if (!leeg && await send('quiz_tekst', { p_token: token, p_question: s.q!.id, p_tekst: a })) setEdit(false); }}>
          <label className="flex flex-col gap-1 text-mist">Jouw antwoord
            <input value={a} onChange={(e) => setA(e.target.value)} maxLength={60} autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="send" className="w-full min-w-0 rounded-xl border-2 border-rand bg-vlak px-4 py-4 text-2xl font-semibold text-white" /></label>
          <p className="text-mist">Hoofdletters en leestekens maken niet uit. De quizmaster beslist of het goed is.</p>
          <Fault text={error} />
          <button className={gold} disabled={busy || shut || leeg}>{busy ? 'Versturen…' : leeg ? 'Typ een antwoord' : 'Verstuur'}</button>
        </form>
      )}
    </>
  );
}

function Vote({ s, token, secs, refresh }: P) {
  const { busy, error, send } = useSend(refresh);
  const [pick, setPick] = useState<string | null>(null);
  const lijst = s.q!.kind === 'dossier' ? verdachten(s) : s.q!.kind === 'imposter' ? s.people.filter((p) => p.id !== s.me.id && s.q!.volgorde!.includes(p.name)) : s.people;
  const name = (id?: string | null) => lijst.find((p) => p.id === id)?.name;
  const shut = secs === 0 || s.pausedLeft != null;
  if (s.me.answered) return <><Clock s={s} secs={secs} /><Look head={name(s.me.pick) ?? ''} text={s.q!.kind === 'meerderheid' ? 'Je stem staat vast.' : 'Je stem staat vast. Laat niets merken.'} /></>;
  return (
    <>
      <Clock s={s} secs={secs} />
      <Prompt s={s} />
      <div className="grid grid-cols-2 gap-2">
        {lijst.map((p) => (
          <button key={p.id} disabled={busy || shut} aria-pressed={pick === p.id} onClick={() => setPick(p.id)}
            className={`min-h-12 rounded-lg border-2 text-lg font-medium ${pick === p.id ? 'border-licht bg-blauw' : 'border-rand bg-vlak'}`}>{p.name}</button>
        ))}
      </div>
      <Fault text={error} />
      <button className={gold} disabled={!pick || busy || shut} onClick={() => send('quiz_antwoord', { p_token: token, p_question: s.q!.id, p_participant: pick })}>
        {busy ? 'Versturen…' : pick ? `Stem op ${name(pick)}, definitief` : 'Kies een naam'}
      </button>
    </>
  );
}

const both = (q: Question, a: number, b: number) => [q.options![a], q.options2![b]].filter(Boolean).join(', ');

function Stop({ s, token, now, refresh }: P) {
  const { busy, error, send } = useSend(refresh);
  const { left, start } = useAftellen(s, now);
  const [time, setTime] = useState<number | null>(null);
  useEffect(() => { if (left <= 0) navigator.vibrate?.(150); }, [left]);
  const submit = (n: number) => send('quiz_antwoord', { p_token: token, p_question: s.q!.id, p_number: n });
  // De telefoon meet zelf, dus traag internet kost geen tijd.
  const stop = () => { if (time != null) return; const n = Math.round((performance.now() - start) / 10) / 100; setTime(n); submit(n); };
  if (s.me.answered) return <Look head="Gestopt!" text="Laat niets merken, de rest telt nog. Je tijd zie je zo op tv." />;
  if (time != null) return <div className="my-auto flex flex-col gap-4 pb-20"><h1 className={`${title} text-5xl`}>Gestopt!</h1><Fault text={error} />{error ? <button className={gold} disabled={busy} onClick={() => submit(time)}>Verstuur mijn tijd opnieuw</button> : <p className="text-lg text-mist">Versturen…</p>}</div>;
  if (left > 0) return <p key={left} className="slag m-auto font-display text-[12rem] font-extrabold leading-none text-goud">{left > 3 ? '…' : left}</p>;
  return (
    <>
      <Prompt s={s} />
      <button onPointerDown={stop} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') stop(); }} className="min-h-[50dvh] flex-1 touch-none select-none rounded-3xl bg-goud font-display text-8xl font-extrabold text-inkt">Stop</button>
    </>
  );
}

function Closed({ s }: { s: PlayerState }) {
  const q = s.q!, me = s.me;
  if (q.kind === 'imposter' && !me.answered) return <Look head="De stemmen zijn binnen" text="Kijk naar de televisie." />;
  if (!me.answered) return <Look head="De tijd is om" text="Je hebt niets ingevuld. Volgende keer beter." />;
  if (q.kind === 'stop') return <Look head="Alle tijden zijn binnen" text="Kijk naar de televisie." />;
  const mine = q.kind === 'tekst' ? me.tekst! : q.kind === 'keuze' ? q.options![me.answer!] : q.kind === 'dubbel' ? both(q, ...keuzes(me.answer!)) : q.kind === 'dossier' || q.kind === 'meerderheid' || q.kind === 'imposter' ? verdachten(s).find((p) => p.id === me.pick)?.name ?? '' : waarde(me.answer, q.kind, q.unit);
  return <Look head={mine} text={q.kind === 'dossier' ? 'De stemmen liggen vast. Overtuig de rest!' : 'Je antwoord staat vast. Kijk naar de televisie.'} />;
}

function Result({ s, now }: P) {
  const ready = useAfter(s.phaseAt + revealDelay(s), now);
  if (!ready) return <Look head="Kijk naar de televisie" />;
  const q = s.q!, m = s.me, pts = m.points ?? 0;
  if (q.void) return <Look head="Deze vraag telt niet mee" text="Niemand krijgt of verliest punten." />;
  const isAuthor = q.kind === 'dossier' && daders(q).includes(m.name);
  if (q.kind === 'imposter' && q.answer!.imposter) {
    const { naam, woord, gepakt } = q.answer!.imposter;
    return (
      <div className="slag my-auto flex flex-col gap-2 pb-16">
        <h1 className={`${title} text-5xl`}>{m.imposter ? (gepakt ? 'Je bent gepakt' : 'Je bent ermee weggekomen') : !m.woord ? 'Je keek mee' : pts ? 'Goed gezien!' : m.answered ? 'Dat was hem niet' : 'Niet gestemd'}</h1>
        <p className={`font-display text-9xl font-extrabold leading-none ${pts > 0 ? 'text-goud' : 'text-mist'}`}>{pts > 0 ? '+' : ''}{punten(pts)}</p>
        <p className="text-lg text-mist">{m.imposter ? '' : `De imposter was ${naam}. `}Het woord was {woord}.</p>
        {m.imposter && gepakt && s.drank && <Drink deals={false} />}
      </div>
    );
  }
  if (m.verteller) return (
    <div className="slag my-auto flex flex-col gap-2 pb-16">
      <h1 className={`${title} text-5xl`}>{pts ? 'Goed gezwegen' : 'Ze wisten het al'}</h1>
      <p className={`font-display text-9xl font-extrabold leading-none ${pts > 0 ? 'text-goud' : 'text-mist'}`}>{pts > 0 ? '+' : ''}{punten(pts)}</p>
      <p className="text-lg text-mist">Jij kende dit verhaal over {q.answer!.author} al, dus je stem telde niet mee. Je krijgt 10 punten voor iedere speler die fout zat.</p>
    </div>
  );
  const head = isAuthor ? (pts ? 'Lekker gebluft' : 'Ze hadden je door') : q.kind === 'tongbreker' ? (pts > 0 ? 'Gelukt!' : 'Mislukt') : pts > 0 ? (q.kind === 'dubbel' ? (keuzes(m.answer!)[1] === q.answer!.choice2 ? 'Allebei goed!' : 'Goed, zonder bonus') : q.kind === 'meerderheid' ? 'Met de meerderheid mee' : q.kind === 'stop' ? 'Goed getimed' : q.kind === 'getal' || q.kind === 'duur' ? 'Goed geschat' : 'Goed!') : pts < 0 ? 'Helaas, inzet kwijt' : !m.answered ? 'Niets ingevuld' : 'Helaas';
  const right = q.kind === 'tekst' ? `“${q.answer!.tekst}”` : q.kind === 'keuze' ? q.options![q.answer!.choice!] : q.kind === 'dubbel' ? both(q, q.answer!.choice!, q.answer!.choice2!) : q.kind === 'dossier' ? daders(q).join(' of ') : waarde(q.answer!.number, q.kind, q.unit);
  return (
    <div className="slag my-auto flex flex-col gap-2 pb-16">
      <h1 className={`${title} text-5xl`}>{head}</h1>
      <p className={`font-display text-9xl font-extrabold leading-none ${pts > 0 ? 'text-goud' : 'text-mist'}`}>{pts > 0 ? '+' : ''}{punten(pts)}</p>
      {q.kind === 'stop' ? <p className="text-lg text-mist">{m.answered ? `Jij stopte op ${waarde(m.answer, 'stop')}.` : 'Je hebt niet op stop getikt.'}</p>
        : q.kind === 'meerderheid' ? <><p className="text-lg text-mist">De meeste stemmen: {q.answer!.meest!.join(', ') || 'niemand'}.</p>{s.drank && q.answer!.meest!.includes(m.name) && <Drink deals={false} />}</>
        : q.kind !== 'tongbreker' ? <p className="text-lg text-mist">Het juiste antwoord is {right}.{m.joker === 'nu' && pts > 0 ? ' Je joker heeft je punten verdubbeld.' : ''}</p>
        : s.drank && m.answered && <Drink deals={!!m.answer} />}
    </div>
  );
}

/** Wacht tot de tv de hele stand heeft laten zien, zodat je telefoon niets verklapt. */
function Stand({ s, now }: { s: PlayerState; now: () => number }) {
  const klaar = useAfter(s.phaseAt + standKlaar(s.people.filter((p) => p.joined).length) + (s.drank ? VAK_MS : 0), now);
  return klaar ? <Standing me={s.me} /> : <Look head="Kijk naar de televisie" text="De tussenstand wordt onthuld." />;
}

function Standing({ me, final }: { me: Me; final?: boolean }) {
  const up = (me.prev ?? 0) - (me.rank ?? 0);
  return (
    <div className="op my-auto flex flex-col gap-2 pb-16">
      <p className="text-xl text-mist">{final ? (me.rank === 1 ? 'Je hebt gewonnen!' : 'Je bent geëindigd op plaats') : 'Je staat op plaats'}</p>
      <p className="font-display text-[11rem] font-extrabold leading-[.85] text-goud">{me.rank}</p>
      <p className="mt-3 text-2xl font-semibold">{punten(me.total ?? 0)} punten</p>
      {!final && <p className="text-lg text-mist">{punten(me.round ?? 0)} deze ronde{up > 0 ? `, ${up} ${up === 1 ? 'plaats' : 'plaatsen'} omhoog` : up < 0 ? `, ${-up} ${up === -1 ? 'plaats' : 'plaatsen'} omlaag` : ''}</p>}
      {!final && me.drank && <Drink deals={me.drank === 'deelt'} />}
    </div>
  );
}
