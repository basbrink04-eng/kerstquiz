'use client';
import QRCode from 'qrcode';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { geluidAan, speel, trede } from '@/lib/geluid';
import { AFTEL_MS, AFVAL_MS, afvallers, daders, direct, DRINKEN, punten, revealDelay, RIJ_MS, rpc, standKlaar, STRIKE_MS, useAfter, useAftellen, useLive, useSeconds, useWakeLock, VAK_MS, verdachten, waarde, type Getypt, type Named, type Row, type State } from '@/lib/quiz';

const u = (n: number) => `calc(var(--u) * ${n})`;
const head = 'font-display font-extrabold leading-[.95] text-balance';

export default function Page() {
  const [on, setOn] = useState(false);
  const load = useMemo(() => () => rpc<State>('quiz_scherm', {}), []);
  const { state: s, error, now } = useLive<State>(load, 'spel');
  // Het regiekanaal meldt elke inzending, zodat namen meteen oplichten.
  const { state: live } = useLive<State>(s?.phase === 'open' || s?.phase === 'aankondiging' ? load : null, 'regie');
  const clock = useSeconds(s, now), secs = s?.q?.kind === 'stop' ? null : clock; // bij de stopklok verraadt de tv geen tijd
  useWakeLock();
  const view = live && s && live.version === s.version && live.now > s.now ? live : s;
  const film = useFilm(view?.phase === 'ronde' ? view.round?.film : view?.phase === 'onthulling' ? view.q?.filmNa : view?.q?.film);
  useSounds(on ? view ?? null : null, secs, now);

  // Staat de presentatie in twee tabbladen open, dan klinkt alles dubbel. Alleen het laatst gestarte scherm blijft aan.
  const kanaal = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const k = kanaal.current = new BroadcastChannel('kerstquiz-tv');
    k.onmessage = () => setOn(false);
    return () => k.close();
  }, []);

  const start = () => { kanaal.current?.postMessage('start'); geluidAan('goed'); document.documentElement.requestFullscreen?.().catch(() => {}); setOn(true); };
  const fotos = useMemo(() => new Map(view ? verdachten(view).flatMap((p) => (p.photo ? [[p.name, p.photo] as const] : [])) : []), [view]);
  const style = view?.round?.style, plain = !view || view.phase === 'lobby';
  return (
    <main className={`tv ${!plain && style === 'dossier' ? 'tv-dossier' : ''} ${(!plain && style === 'finale') || view?.phase === 'finale' ? 'tv-finale' : ''}`}>
      <div className="tv-licht" aria-hidden />
      {style !== 'dossier' && <Snow />}
      <div className="absolute inset-0 m-auto flex flex-col" style={{ width: u(100), height: u(56.25), padding: `${u(3.2)} ${u(5)}` }}>
        {!view ? <p className="m-auto text-mist">{error ? 'Er is nog geen quiz gestart. Start hem in de regie.' : 'Even verbinden…'}</p>
          : !on ? (
            <div className="m-auto flex flex-col items-center text-center" style={{ gap: u(3) }}>
              <h1 className={head} style={{ fontSize: u(11) }}>Kerstquiz <span className="whitespace-nowrap">2026</span></h1>
              <button onClick={start} className="rounded-full bg-goud font-semibold text-inkt" style={{ fontSize: u(2.4), padding: `${u(1.4)} ${u(4)}` }}>Start presentatie met geluid</button>
              <p className="text-mist" style={{ fontSize: u(1.6) }}>Je hoort daarna een kort signaal. Zo niet, zet dan het geluid van de tv aan.</p>
            </div>
          ) : <Fotos.Provider value={fotos}><Scene s={view} secs={secs} now={now} film={film} /></Fotos.Provider>}
      </div>
      {on && view && <Feest key={`${view.phase}-${view.q?.id}`} s={view} now={now} />}
      {on && error && <p className="absolute bottom-0 left-0 bg-[#5a1f28]" style={{ padding: `${u(.6)} ${u(1.4)}`, fontSize: u(1.4) }}>Verbinding kwijt, we proberen het opnieuw</p>}
      {on && view?.pausedLeft != null && <div className="absolute inset-0 flex items-center justify-center bg-diep/85"><p className={head} style={{ fontSize: u(14) }}>Pauze</p></div>}
    </main>
  );
}

/** De foto van een speler; zolang die er niet is, de eerste letters van zijn naam. */
const Fotos = createContext<Map<string, string>>(new Map());
function Gezicht({ name, size, vierkant }: { name: string; size: number; vierkant?: boolean }) {
  const src = useContext(Fotos).get(name), vorm = `shrink-0 ${vierkant ? '' : 'rounded-full'}`, maat = { width: u(size), height: u(size) };
  if (src) return <img src={src} alt="" className={`${vorm} object-cover`} style={maat} />;
  const kleur = [...name].reduce((a, c) => (a * 37 + c.charCodeAt(0)) % 360, 11);
  return <span aria-hidden className={`${vorm} inline-flex items-center justify-center font-display font-extrabold leading-none text-white no-underline`} style={{ ...maat, fontSize: u(size * .46), background: `linear-gradient(150deg, hsl(${kleur} 42% 46%), hsl(${kleur} 48% 28%))` }}>{name.slice(0, 2)}</span>;
}

/** Confetti bij een goed antwoord, en vuurwerk voor de winnaar. */
function Feest({ s, now }: { s: State; now: () => number }) {
  const finale = s.phase === 'finale' && s.step >= 3, q = s.q;
  const raak = s.phase === 'onthulling' && q && !q.void && ['keuze', 'dubbel', 'getal', 'duur', 'stop', 'tekst'].includes(q.kind) && q.winners?.some((w) => w.points > 0);
  const tijd = useAfter(raak ? s.phaseAt + revealDelay(s) - 500 : null, now), nu = (raak && tijd) || finale;
  const doek = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = doek.current?.getContext('2d');
    if (!nu || !c || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const W = 1280, H = 720, kleuren = ['#e0b354', '#f4f1e8', '#4f9bff', '#c8323c', '#2f9d62'], r = Math.random;
    type Deel = { x: number; y: number; vx: number; vy: number; leeft: number; duur: number; kleur: string; vuur: boolean; d: number };
    let delen: Deel[] = [], raf = 0, vorige = performance.now(), knal = 0;
    const begin = vorige;
    const confetti = (n: number) => { for (let i = 0; i < n; i++) { const links = i % 2; delen.push({ x: links ? -10 : W + 10, y: H * .75, vx: (links ? 1 : -1) * (160 + r() * 620), vy: -(380 + r() * 560), leeft: 0, duur: 3.6, kleur: kleuren[i % 5], vuur: false, d: r() * 6 }); } };
    const vuurpijl = () => { const x = W * (.12 + r() * .76), y = H * (.12 + r() * .3), kleur = kleuren[Math.floor(r() * 5)]; for (let i = 0; i < 70; i++) { const h = r() * 6.3, v = 90 + r() * 230; delen.push({ x, y, vx: Math.cos(h) * v, vy: Math.sin(h) * v, leeft: 0, duur: 1.1 + r() * .7, kleur, vuur: true, d: 0 }); } };
    confetti(finale ? 220 : 130);
    const teken = (t: number) => {
      const dt = Math.min(.05, (t - vorige) / 1000); vorige = t;
      if (finale && t - begin < 25000 && t > knal) { vuurpijl(); knal = t + 350 + r() * 650; }
      c.clearRect(0, 0, W, H);
      for (const p of delen) {
        p.leeft += dt; p.vy += (p.vuur ? 120 : 620) * dt; const rem = p.vuur ? .97 : .985; p.vx *= rem; p.vy *= rem; p.x += p.vx * dt; p.y += p.vy * dt;
        c.globalAlpha = Math.max(0, Math.min(1, (p.duur - p.leeft) * 1.6)); c.fillStyle = p.kleur;
        if (p.vuur) c.fillRect(p.x - 2, p.y - 2, 4, 4); else { c.save(); c.translate(p.x, p.y); c.rotate(p.d + p.leeft * 5); c.scale(1, Math.cos(p.d + p.leeft * 9)); c.fillRect(-6, -4, 12, 8); c.restore(); }
      }
      delen = delen.filter((p) => p.leeft < p.duur && p.y < H + 30);
      if (delen.length || (finale && t - begin < 25000)) raf = requestAnimationFrame(teken); else c.clearRect(0, 0, W, H);
    };
    raf = requestAnimationFrame(teken);
    return () => cancelAnimationFrame(raf);
  }, [nu, finale]);
  return <canvas ref={doek} width={1280} height={720} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full object-cover" />;
}

/** Haalt het filmpje al tijdens de aankondiging binnen, zodat het zonder haperen start. */
function useFilm(url?: string | null) {
  const [local, setLocal] = useState<{ url: string; src: string } | null>(null);
  useEffect(() => {
    if (!url) return;
    let src: string | null = null, gone = false;
    fetch(url).then((r) => (r.ok ? r.blob() : Promise.reject())).then((b) => { if (!gone) setLocal({ url, src: src = URL.createObjectURL(b) }); }).catch(() => {});
    return () => { gone = true; if (src) URL.revokeObjectURL(src); };
  }, [url]);
  return local && local.url === url ? local.src : url ?? null;
}

function Film({ s, src, klaar }: { s: State; src: string | null; klaar?: () => void }) {
  const [first] = useState(src); // niet halverwege van bron wisselen
  const [error, setError] = useState(false);
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { const v = ref.current; if (!v) return; v.currentTime = 0; v.play().catch(() => {}); }, [s.fx]);
  if (error || !first) return <p className="m-auto text-mist" style={{ fontSize: u(2.6) }}>Het filmpje wil niet laden. De vraag komt eraan.</p>;
  return <video ref={ref} src={first} playsInline onEnded={klaar} onError={() => { setError(true); klaar?.(); }} className="op absolute inset-0 m-auto h-full w-full object-contain" />;
}

function Snow() {
  return <div aria-hidden className="absolute inset-0 opacity-50">{Array.from({ length: 34 }, (_, i) => {
    const r = (n: number) => ((Math.sin((i + 1) * n) + 1) / 2);
    return <i key={i} className="vlok" style={{ left: `${(r(12.9) * 100).toFixed(2)}%`, width: `${(2 + r(4.1) * 5).toFixed(1)}px`, height: `${(2 + r(4.1) * 5).toFixed(1)}px`, opacity: +(0.25 + r(7.7) * 0.6).toFixed(2), animationDuration: `${(14 + r(3.3) * 18).toFixed(1)}s`, animationDelay: `-${(r(9.1) * 30).toFixed(1)}s` }} />;
  })}</div>;
}

function useSounds(s: State | null, secs: number | null, now: () => number) {
  const prev = useRef<{ key: string; joined: number; n: number; fx: number; poging: number } | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const straks = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => {
    if (!s) return;
    const key = `${s.id}-${s.phase}-${s.q?.id}-${s.step}`, joined = s.people.filter((p) => p.joined).length, n = s.q?.answered?.length ?? 0, p = prev.current;
    prev.current = { key, joined, n, fx: s.fx, poging: s.q?.poging ?? 1 };
    const url = s.phase === 'welkom' ? s.welkom : s.phase === 'vraag' || s.phase === 'open' ? s.q?.audio : null;
    if (url && (p?.key !== key || p.fx !== s.fx)) {
      if (p?.fx !== s.fx || s.phase === 'vraag' || s.phase === 'welkom') { audio.current?.pause(); audio.current = new Audio(url); audio.current.play().catch(() => {}); }
    } else if (!url) { audio.current?.pause(); audio.current = null; }
    if (!p) return;
    const over = (ms: number, ...klank: Parameters<typeof speel>) => { straks.current.push(setTimeout(() => speel(...klank), Math.max(0, ms))); };
    if (p.key === key && s.q?.kind === 'tongbreker') {
      if (n > p.n) speel(s.q.uitslag?.at(-1)?.n ? 'goed' : 'dicht');
      else if (n === p.n && (s.q.poging ?? 1) > p.poging) speel('streep');
      return;
    }
    if (p.key === key) { // elke naam klinkt een trede hoger dan de vorige
      if (joined > p.joined) speel('binnen', trede(joined - 1)); else if (n > p.n && s.q?.kind !== 'stop') speel('binnen', trede(n - 1));
      return;
    }
    straks.current.forEach(clearTimeout); straks.current = [];
    if ((s.phase === 'ronde' && !s.round!.film) || s.phase === 'aankondiging') speel('vraag');
    if (s.phase === 'open') { if (s.q?.kind === 'stop') over(s.phaseAt + AFTEL_MS - now(), 'open'); else speel('open'); }
    if (s.phase === 'gesloten') speel(joined > 0 && n >= joined ? 'compleet' : 'dicht');
    if (s.phase === 'finale') speel(s.step >= 3 ? 'winst' : 'deelt', s.step >= 3 ? 0 : trede(s.step));
    if (s.phase === 'onthulling') {
      const start = s.phaseAt + (s.q?.filmNaMs ?? 0) - now(), weg = afvallers(s.q);
      if (s.q?.kind === 'dossier') for (let i = 1; i <= verdachten(s).length - daders(s.q).length; i++) over(start + i * STRIKE_MS, 'streep');
      else if (s.q?.kind !== 'tongbreker') { for (let i = 1; i <= weg; i++) over(start + i * AFVAL_MS, 'streep'); over(start + weg * AFVAL_MS, 'roffel'); }
      over(s.phaseAt + revealDelay(s) - now() - 500, 'goed');
    }
    if (s.phase === 'stand' && s.standings) {
      const klaar = standKlaar(s.standings.length);
      s.standings.forEach((_, i) => over(i * RIJ_MS, 'plaats', trede(i)));
      if (s.standings.some((r) => r.drank === 'drinkt')) over(klaar, 'drinkt');
      if (s.standings.some((r) => r.drank === 'deelt')) over(klaar + VAK_MS, 'deelt');
    }
  }, [s, now]);
  useEffect(() => { if (s && s.pausedLeft == null && secs != null && secs <= 5 && secs > 0) speel('tik'); }, [secs]); // eslint-disable-line react-hooks/exhaustive-deps
}

type P = { s: State; secs: number | null; now: () => number; film: string | null };

function Scene(p: P) {
  const { s } = p;
  const key = `${s.phase}-${s.q?.id ?? s.round?.nr ?? ''}`;
  if (s.phase === 'lobby') return <Lobby s={s} />;
  if (s.phase === 'welkom') return <Welcome />;
  if (s.phase === 'ronde') return s.round!.film ? <Intro key={`${key}-${s.fx}`} {...p} /> : <Ronde key={key} s={s} />;
  if (s.phase === 'stand') return <Standings key={key} s={s} />;
  if (s.phase === 'finale') return <Podium s={s} />;
  if (s.phase === 'aankondiging') return s.round!.style === 'dossier' ? <Folder key={key} s={s} /> : <Announce key={key} s={s} />;
  if (s.phase === 'film') return <Film key={key} s={s} src={p.film} />;
  if (s.q!.kind === 'tongbreker' && s.phase !== 'vraag') return <><Bar s={s} />{s.phase === 'open' ? <Turn s={s} /> : <TurnResult s={s} />}</>;
  if (s.q!.kind === 'imposter') return <Imposter key={s.q!.id} {...p} />;
  if (s.q!.kind === 'stop' && s.phase === 'open') return <><Bar s={s} /><Stop s={s} now={p.now} /></>;
  if ((s.q!.kind === 'stop' || s.q!.kind === 'meerderheid') && s.phase === 'gesloten') return <><Bar s={s} /><h1 className={`slag ${head} m-auto`} style={{ fontSize: u(8) }}>{s.q!.kind === 'stop' ? 'Alle tijden zijn binnen' : 'De stemmen zijn binnen'}</h1></>;
  return s.phase === 'onthulling' && s.q!.filmNa ? <Vervolg key={s.q!.id} {...p} /> : <Ask key={s.q!.id} {...p} />;
}

/** Eerst het vervolg van het filmpje, en dan pas het antwoord. */
function Vervolg(p: P) {
  const { s, now } = p, klaar = useAfter(s.phaseAt + (s.q!.filmNaMs ?? 0), now);
  return klaar ? <Ask {...p} /> : <Film s={s} src={p.film} />;
}

function Ronde({ s }: { s: State }) {
  return (
    <div className="m-auto text-center">
      <p className="op text-goud" style={{ fontSize: u(3) }}>Ronde {s.round!.nr} van {s.round!.total}</p>
      <h1 className={`slag ${head}`} style={{ fontSize: u(11), animationDelay: '.25s' }}>{s.round!.title}</h1>
      {s.round!.subtitle && <p className="op text-mist" style={{ fontSize: u(2.6), marginTop: u(2), animationDelay: '.7s' }}>{s.round!.subtitle}</p>}
    </div>
  );
}

/** Het introfilmpje van een ronde, en daarna de naam van de ronde. */
function Intro({ s, film }: P) {
  const [klaar, setKlaar] = useState(false);
  return klaar ? <Ronde s={s} /> : <Film s={s} src={film} klaar={() => { setKlaar(true); speel('vraag'); }} />;
}

function Lobby({ s }: { s: State }) {
  const [qr, setQr] = useState(''), [host, setHost] = useState('');
  useEffect(() => {
    setHost(location.host);
    QRCode.toString(`${location.origin}/?c=${s.code}`, { type: 'svg', margin: 1, color: { dark: '#0b1222', light: '#ffffff' } }).then(setQr);
  }, [s.code]);
  const joined = s.people.filter((p) => p.joined).length;
  return (
    <>
      <div className="flex flex-1 items-center justify-between" style={{ gap: u(5) }}>
        <div>
          <h1 className={head} style={{ fontSize: u(12.5) }}>Kerstquiz<br /><span className="text-goud">2026</span></h1>
          <p style={{ fontSize: u(2.4), marginTop: u(2.4) }}>Scan de code met je telefoon,<br />of ga naar <b>{host}</b></p>
        </div>
        <div className="op flex flex-col items-center" style={{ gap: u(1) }}>
          <div className="rounded-lg bg-white" style={{ width: u(23), height: u(23), padding: u(.6) }} role="img" aria-label="QR-code om mee te doen" dangerouslySetInnerHTML={{ __html: qr }} />
          <p className="font-display font-extrabold leading-none" style={{ fontSize: u(6.4), letterSpacing: u(.8), marginRight: u(-.8) }}>{s.code}</p>
        </div>
      </div>
      <div className="flex flex-wrap justify-center" style={{ gap: u(1), fontSize: u(2) }}>
        {s.people.map((p) => <span key={p.id + p.joined} className={`flex items-center rounded-full font-medium ${p.joined ? 'slag bg-goud text-inkt' : 'border border-rand text-mist'}`} style={{ padding: `${u(.4)} ${u(1.7)} ${u(.4)} ${u(.4)}`, gap: u(.8) }}><Gezicht name={p.name} size={3.2} />{p.name}</span>)}
      </div>
      <p className="text-center text-mist" style={{ fontSize: u(1.7), marginTop: u(1.2) }}>{joined === s.people.length ? 'Iedereen is er. We kunnen beginnen!' : `${joined} van ${s.people.length} binnen`}</p>
    </>
  );
}

function Welcome() {
  return (
    <div className="m-auto flex flex-col items-center text-center">
      <p className="op text-goud" style={{ fontSize: u(3) }}>Goedenavond, mijn naam is</p>
      <h1 className={`slag ${head}`} style={{ fontSize: u(17), animationDelay: '.3s' }}>Svetlana</h1>
      <div aria-hidden className="op flex items-center" style={{ gap: u(.7), height: u(9), marginTop: u(2), animationDelay: '.8s' }}>
        {Array.from({ length: 25 }, (_, i) => <i key={i} className="golf rounded-full bg-goud" style={{ width: u(.7), height: `${Math.round(30 + 70 * Math.sin(((i + 1) / 26) * Math.PI))}%`, animationDelay: `-${((i * 7) % 11) * .17}s`, animationDuration: `${1.3 + ((i * 5) % 7) * .14}s` }} />)}
      </div>
    </div>
  );
}

function BarTekst({ s }: { s: State }) {
  const q = s.q!;
  return <span className="font-display font-bold leading-tight text-goud" style={{ fontSize: u(2.8) }}>{s.round!.title}<span className="block font-sans font-normal text-mist" style={{ fontSize: u(1.9) }}>{q.isTiebreak ? 'Beslissingsvraag' : `${s.round!.style === 'dossier' ? 'Dossier' : 'Vraag'} ${q.nr} van ${q.total}, ${q.isWager ? 'eigen inzet' : `${q.points} punten${q.bonus ? ` plus ${q.bonus} bonus` : ''}`}`}</span></span>;
}

function Bar({ s, secs, leeg }: { s: State; secs?: number | null; leeg?: boolean }) {
  return (
    <div className="flex items-center justify-between" style={{ height: u(6) }}>
      {leeg ? <span /> : <BarTekst s={s} />}
      {secs != null && <span className={`font-display font-extrabold leading-none tabular-nums ${secs <= 5 ? 'text-goud' : ''}`} style={{ fontSize: u(6.5), animation: secs <= 5 && secs > 0 ? 'puls 1s infinite' : undefined }}>{secs}</span>}
    </div>
  );
}

const Jokers = ({ names }: { names: string[] }) => names.length ? <p className="op font-semibold text-goud" style={{ fontSize: u(2.4) }}>Joker: {names.join(', ')}</p> : null;

function Announce({ s }: { s: State }) {
  const q = s.q!;
  return (
    <div className="m-auto flex flex-col items-center text-center" style={{ gap: u(1.2) }}>
      <p className="op text-mist" style={{ fontSize: u(2.8) }}>{q.isTiebreak ? 'Gelijke stand bovenaan' : q.isWager ? 'De laatste vraag gaat over' : `Vraag ${q.nr} van ${q.total}`}</p>
      <h1 className={`slag ${head} text-goud`} style={{ fontSize: u(q.isWager || q.isTiebreak ? 10 : 20) }}>{q.isTiebreak ? 'De beslissing' : q.isWager ? q.category ?? 'Alles of niets' : q.points}</h1>
      <p className="op" style={{ fontSize: u(3), animationDelay: '.3s' }}>{q.isTiebreak ? 'De beste schatting wint de quiz' : q.isWager ? 'Zet nu je punten in op je telefoon' : q.bonus ? `punten, en ${q.bonus} extra als je alles goed hebt` : q.category ?? 'punten'}</p>
      <div style={{ minHeight: u(4) }}><Jokers names={q.jokers} /></div>
    </div>
  );
}

function Folder({ s }: { s: State }) {
  return (
    <div className="m-auto" style={{ width: u(62), position: 'relative', paddingTop: u(3.8) }}>
      <div className="absolute left-0 top-0 rounded-t-xl bg-[#b8935a] font-typed text-[#3b2a12]" style={{ width: u(24), height: u(5), padding: `${u(.7)} ${u(1.8)}`, fontSize: u(2) }}>Zaak {String(s.q!.nr).padStart(2, '0')} van {String(s.q!.total).padStart(2, '0')}</div>
      <div className="op relative rounded-xl rounded-tl-none font-typed text-[#3b2a12]" style={{ height: u(35), padding: `${u(4)} ${u(5)}`, background: 'linear-gradient(160deg, #d9b67c, #b98f52)', boxShadow: `0 ${u(2)} ${u(5)} #03060c` }}>
        <p style={{ fontSize: u(2.4) }}>Het Geheime Dossier</p>
        <p className="font-display font-extrabold leading-none" style={{ fontSize: u(15), marginTop: u(1.2) }}>{String(s.q!.nr).padStart(2, '0')}</p>
        <p style={{ fontSize: u(2.4), marginTop: u(1.6) }}>Verdachte: één van jullie.<br />Maar wie?</p>
        <Stempel size={6.4} style={{ position: 'absolute', right: u(4), top: u(12) }}>Geheim</Stempel>
      </div>
    </div>
  );
}

const Stempel = ({ children, size, style }: { children: string; size: number; style?: React.CSSProperties }) => <p className="stempel font-display font-extrabold uppercase leading-none" style={{ fontSize: u(size), padding: `${u(size * .16)} ${u(size * .28)} ${u(size * .22)}`, borderWidth: u(size * .09), ...style }}>{children}</p>;

/** Een foto op het prikbord van de recherche. */
function Polaroid({ name, size, weg, dader }: { name: string; size: number; weg?: boolean; dader?: boolean }) {
  return (
    <div className={`relative bg-[#f6f1e4] text-center text-inkt transition-all duration-300 ${weg ? 'opacity-35 grayscale' : ''} ${dader ? 'z-10 scale-110' : ''}`} style={{ padding: `${u(size * .06)} ${u(size * .06)} ${u(size * .04)}`, boxShadow: dader ? `0 0 0 ${u(.45)} var(--color-goud), 0 ${u(1)} ${u(3)} #000` : `0 ${u(.6)} ${u(1.6)} #000a` }}>
      <Gezicht name={name} size={size} vierkant />
      <p className="font-typed font-bold leading-tight" style={{ fontSize: u(size * .17), marginTop: u(size * .03) }}>{name}</p>
      {weg && <svg aria-hidden viewBox="0 0 10 10" className="absolute inset-0 h-full w-full"><path d="M1 1 9 9M9 1 1 9" stroke="#c8202c" strokeWidth=".9" strokeLinecap="round" /></svg>}
    </div>
  );
}

function Ask({ s, secs, now }: P) {
  const q = s.q!, dossier = q.kind === 'dossier';
  const shown = useAfter(s.phase === 'onthulling' ? s.phaseAt + revealDelay(s) - 500 : null, now) && s.phase === 'onthulling';
  if (dossier && s.phase === 'onthulling') return <><Bar s={s} />{shown ? <Author s={s} /> : <Strike s={s} now={now} />}</>;
  if (isFoto(q.image) && !dossier) return <FotoVraag s={s} secs={secs} shown={shown} now={now} />;
  if (dossier && s.phase === 'gesloten') return <><Bar s={s} /><Accused tally={(q.tally ?? []) as Named[]} /></>;
  // Met een foto erbij: beeld links, vraag en antwoorden rechts, zodat alles op één scherm past.
  const side = !!q.image && (q.kind === 'keuze' || q.kind === 'dubbel');
  const guesses = (q.kind === 'getal' || q.kind === 'duur' || q.kind === 'stop') && shown, long = (q.prompt?.length ?? 0) > (guesses ? 45 : 110);
  return (
    <>
      <Bar s={s} secs={secs} />
      <div className="flex min-h-0 flex-1 items-center" style={{ gap: u(3) }}>
      {side && <img src={q.image!} alt="" className="op rounded-lg object-contain" style={{ maxHeight: u(36), maxWidth: u(s.phase === 'vraag' ? 44 : q.kind === 'dubbel' ? 24 : 38) }} />}
      <div className="flex min-h-0 flex-1 flex-col justify-center" style={{ gap: u(side ? 1.6 : 2.6) }}>
        <div className="flex min-h-0 items-center" style={{ gap: u(3) }}>
          {q.image && !side && <img src={q.image} alt="" className="op rounded-lg object-contain" style={{ maxHeight: u(dossier ? 34 : 24), maxWidth: u(dossier ? 38 : 44) }} />}
          {dossier
            ? <div className="relative flex-1 bg-papier font-typed leading-snug text-inkt" style={{ rotate: '-.6deg', fontSize: u((q.prompt?.length ?? 0) > 400 ? 2.2 : (q.prompt?.length ?? 0) > 260 ? 2.5 : direct(q) ? 4.4 : 3), padding: `${u(3)} ${u(3.6)}`, boxShadow: `0 ${u(1.6)} ${u(4)} #03060c`, transformOrigin: 'top', animation: 'open-map .8s cubic-bezier(.2,.8,.2,1) backwards' }}><p className="border-b border-inkt/30 text-inkt/70" style={{ fontSize: u(1.7), paddingBottom: u(.8), marginBottom: u(1.6) }}>{direct(q) ? 'Tip' : 'Verklaring'} {String(q.nr).padStart(2, '0')}, {direct(q) ? 'gezocht' : 'afgelegd door'}: onbekend</p>{direct(q) ? q.prompt : `“${q.prompt}”`}<Stempel size={3} style={{ position: 'absolute', right: u(2), top: u(1) }}>Anoniem</Stempel></div>
            : <h1 className="op flex-1 font-semibold leading-tight text-balance" style={{ fontSize: u(side && q.kind === 'dubbel' && s.phase !== 'vraag' ? 2.7 : (q.kind === 'meerderheid' && shown) || (q.kind === 'tekst' && ['gesloten', 'onthulling'].includes(s.phase)) ? 3 : long || side ? (guesses ? 2.7 : 3.3) : 4.2) }}>{q.prompt}</h1>}
        </div>
        {q.kind === 'keuze' && s.phase !== 'vraag' && <Options s={s} shown={shown} now={now} />}
        {q.kind === 'dubbel' && s.phase !== 'vraag' && <Double s={s} shown={shown} now={now} />}
        {q.kind === 'meerderheid' && shown && <Chosen s={s} />}
        {(q.kind === 'getal' || q.kind === 'duur' || (q.kind === 'stop' && shown)) && (s.phase === 'gesloten' || s.phase === 'onthulling') && <Guesses s={s} shown={shown} />}
        {q.kind === 'tekst' && (s.phase === 'gesloten' || s.phase === 'onthulling') && <Teksten s={s} shown={shown} />}
        {s.phase === 'vraag' && !dossier && <Jokers names={q.jokers} />}
      </div>
      </div>
      {s.phase === 'open' && <Who s={s} />}
      {shown && (q.kind === 'keuze' || q.kind === 'dubbel') && (!q.isWager || q.void) && <Winners s={s} />}
    </>
  );
}

/** Een .jpg is een foto en vult het hele scherm; een .png is een figuur en blijft los naast de vraag staan. */
const isFoto = (url?: string | null) => !!url && /\.jpe?g($|\?)/i.test(url);

/** De foto over het hele scherm. `stand` bepaalt waar ruimte komt voor tekst; de foto schuift daar vloeiend naartoe. */
function Foto({ src, stand, ratio, setRatio }: { src: string; stand: 'groot' | 'onder' | 'zij' | 'ver' | 'heel' | 'kader'; ratio: number; setRatio: (n: number, breedte: number) => void }) {
  const donker = (on: boolean, background: string) => <div className="absolute inset-0 transition-opacity duration-1000" style={{ background, opacity: on ? 1 : 0 }} />;
  if (stand === 'kader') return (
    <div aria-hidden className="absolute inset-0 overflow-hidden">
      <img src={src} alt="" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-35" style={{ filter: `blur(${u(2.4)})` }} />
      <div className="absolute inset-0" style={{ background: 'linear-gradient(90deg, #080d18e0 30%, #080d1840)' }} />
      <div className="absolute inset-y-0 flex items-center" style={{ right: u(4), width: u(45) }}>
        <div className="op w-full" style={{ transform: 'rotate(1.5deg)', padding: u(.7), background: '#0b0f18', border: `${u(.22)} solid var(--color-goud)`, borderRadius: u(1), boxShadow: `0 ${u(1.6)} ${u(4)} #000b, 0 0 ${u(3.5)} #e9b84a55` }}>
          <img src={src} alt="" className="block w-full" style={{ borderRadius: u(.4) }} />
        </div>
      </div>
    </div>
  );
  if (stand === 'heel') return (
    <div aria-hidden className="absolute inset-0 overflow-hidden">
      <img src={src} alt="" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-30" style={{ filter: `blur(${u(2.4)})` }} />
      <img src={src} alt="" className="op absolute right-0 top-0 h-full" style={{ maxWidth: u(57), objectFit: 'cover', maskImage: 'linear-gradient(90deg, transparent, #000 9%)' }} />
    </div>
  );
  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden">
      {/* Een bredere foto dan het scherm: dezelfde foto, vaag, vult de strook erboven. */}
      <img src={src} alt="" className="absolute inset-0 h-full w-full origin-top-right scale-150 object-cover transition-opacity duration-1000" style={{ filter: `blur(${u(1.6)})`, opacity: ratio > 16 / 9 && stand !== 'ver' ? .7 : 0 }} />
      <img src={src} alt="" onLoad={(e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight, e.currentTarget.naturalWidth)}
        className={`absolute left-0 w-full transition-all duration-1000 ease-out ${ratio > 16 / 9 ? 'bottom-0' : 'top-0'}`}
        style={{ maskImage: ratio > 16 / 9 ? 'linear-gradient(transparent, #000 5%)' : undefined, opacity: ratio ? (stand === 'ver' ? .3 : 1) : 0, transform: `translateX(${stand === 'zij' ? -31 : 0}%) scale(${ratio ? 1 : 1.08})` }} />
      {donker(stand !== 'groot', 'linear-gradient(#080d18 0%, #080d18c8 9%, transparent 22%)')}
      {donker(stand === 'groot', 'radial-gradient(115% 66% at 24% 110%, #080d18 30%, #080d18d0 58%, transparent), radial-gradient(16% 22% at 100% 0%, #080d18c0, transparent)')}
      {donker(stand === 'onder', 'linear-gradient(transparent 34%, #080d18b8 52%, #080d18 78%)')}
      {donker(stand === 'zij', 'linear-gradient(90deg, transparent 18%, #080d18d9 38%, #080d18 52%)')}
    </div>
  );
}

function FotoVraag({ s, secs, shown, now }: { s: State; secs: number | null; shown: boolean; now: () => number }) {
  const q = s.q!, schatting = q.kind === 'getal' || q.kind === 'duur' || q.kind === 'stop', antwoorden = s.phase !== 'vraag', dicht = s.phase === 'gesloten' || s.phase === 'onthulling';
  const [ratio, setRatio] = useState(0), [klein, setKlein] = useState(false);
  // Een kleine foto zou op het hele scherm korrelig worden: die hangt in een lijst naast de vraag.
  const kader = klein && ratio >= 1.4 && (q.kind === 'keuze' || (schatting && !dicht)), heel = kader || (ratio > 0 && ratio < 1.4 && q.kind === 'keuze');
  const stand = kader ? 'kader' : heel ? 'heel' : !antwoorden ? 'groot' : q.kind === 'keuze' ? 'onder' : q.kind === 'dubbel' ? 'zij' : dicht ? 'ver' : 'groot';
  const lang = (q.prompt?.length ?? 0) > 110;
  return (
    <>
      <Foto src={q.image!} stand={stand} ratio={ratio} setRatio={(n, breedte) => { setRatio(n); setKlein(breedte < 800); }} />
      <div className="relative" style={{ maxWidth: heel ? u(kader ? 44 : 38) : undefined }}><Bar s={s} secs={secs} leeg={stand === 'groot'} /></div>
      <div className={`relative flex min-h-0 flex-1 flex-col ${stand === 'zij' || stand === 'ver' || heel ? 'justify-center' : 'justify-end'}`} style={{ gap: u(1.6), marginLeft: stand === 'zij' ? u(33) : 0, maxWidth: heel ? u(kader ? 44 : 38) : undefined }}>
        {stand === 'groot' && <BarTekst s={s} />}
        <h1 key={stand} className={`op font-semibold leading-tight ${stand === 'groot' ? 'text-pretty' : 'text-balance'}`} style={{ fontSize: u(heel ? (antwoorden && !schatting ? 2.1 : 2.8) : stand === 'groot' ? (lang ? 3.4 : 4.2) : stand === 'ver' ? 2.3 : lang ? 2.5 : 3), maxWidth: stand === 'groot' ? u(76) : undefined, textShadow: `0 ${u(.1)} ${u(.8)} #080d18` }}>{q.prompt}</h1>
        {antwoorden && q.kind === 'keuze' && <Options s={s} shown={shown} now={now} breed krap={kader} />}
        {antwoorden && q.kind === 'dubbel' && <Double s={s} shown={shown} now={now} />}
        {q.kind === 'meerderheid' && shown && <Chosen s={s} />}
        {schatting && dicht && <Guesses s={s} shown={shown} />}
        {s.phase === 'vraag' && <Jokers names={q.jokers} />}
        {s.phase === 'open' && <Who s={s} links={stand === 'groot'} />}
        {shown && (q.kind === 'keuze' || q.kind === 'dubbel') && (!q.isWager || q.void) && <Winners s={s} />}
      </div>
    </>
  );
}

/** Welke foute antwoorden al weg zijn: de minst gekozen eerst, tot er nog twee over zijn. */
function useAfval(s: State, now: () => number) {
  const [, tik] = useState(0), q = s.q!, bezig = s.phase === 'onthulling' && !q.void;
  useEffect(() => { if (!bezig) return; const t = setInterval(() => tik((n) => n + 1), 100); return () => clearInterval(t); }, [bezig]);
  const n = bezig ? Math.min(afvallers(q), Math.floor((now() - s.phaseAt - (q.filmNaMs ?? 0)) / AFVAL_MS)) : 0;
  return (goed: number | null | undefined, tally?: number[]) => new Set(goed == null || n <= 0 ? [] : (tally ?? q.options!.map(() => 0)).map((t, i) => [t, i]).filter(([, i]) => i !== goed).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, n).map(([, i]) => i));
}

function Options({ s, shown, breed, krap, now }: { s: State; shown: boolean; breed?: boolean; krap?: boolean; now: () => number }) {
  const weg = useAfval(s, now)(s.q!.answer?.choice, s.q!.tally as number[] | undefined);
  const q = s.q!, tally = q.tally as number[] | undefined, smal = q.image && !breed;
  return (
    <div className={`grid ${smal ? 'grid-cols-1' : 'grid-cols-2'}`} style={{ gap: u(q.image ? 1 : 1.4) }}>
      {q.options!.map((o, i) => {
        const right = shown && q.answer?.choice === i;
        return (
          <div key={i} className={`op flex items-center rounded-lg border transition-all duration-500 ${right ? 'gloed scale-[1.03] border-goud bg-goud text-inkt' : shown || weg.has(i) ? 'border-rand/40 bg-vlak/40 text-mist/50' : breed ? 'border-rand bg-vlak/85' : 'border-rand bg-vlak'}`}
            style={{ minHeight: u(q.image ? 5.6 : 7.6), padding: `${u(q.image ? .4 : 1)} ${u(krap ? 1.2 : 2)}`, gap: u(krap ? 1 : 1.6), fontSize: u(krap ? 1.75 : o.length > 28 || breed ? 2.4 : 2.9), animationDelay: right ? undefined : `${i * .12}s`, transform: !shown && weg.has(i) ? `translateY(${u(.6)}) rotate(${i % 2 ? 1.2 : -1.2}deg) scale(.95)` : undefined }}>
            <span className={`font-display font-extrabold ${right ? '' : 'text-goud'}`} style={{ fontSize: u(3.6) }}>{'ABCDEF'[i]}</span>
            <span className="flex-1 font-medium leading-tight">{o}</span>
            {tally && <span className="font-display font-extrabold" style={{ fontSize: u(3.6) }}>{tally[i]}</span>}
          </div>
        );
      })}
    </div>
  );
}

function Double({ s, shown, now }: { s: State; shown: boolean; now: () => number }) {
  const q = s.q!, afval = useAfval(s, now);
  const col = (head: string, options: string[], tally: number[] | undefined, good?: number | null, weg = afval(good, tally)) => (
    <div className="flex flex-col" style={{ gap: u(q.image ? .6 : .9) }}>
      <h2 className="font-display font-bold text-goud" style={{ fontSize: u(q.image ? (head.length > 34 ? 1.75 : 2) : 2.6) }}>{head}</h2>
      {options.map((o, i) => {
        const right = shown && good === i;
        return (
          <div key={i} className={`op flex items-center rounded-lg border transition-all duration-500 ${right ? 'gloed border-goud bg-goud text-inkt' : shown || weg.has(i) ? 'border-rand/40 bg-vlak/40 text-mist/50' : 'border-rand bg-vlak'}`}
            style={{ minHeight: u(q.image ? 4.8 : 5.2), padding: `${u(.4)} ${u(q.image ? 1.2 : 1.8)}`, fontSize: u(q.image ? (o.length > 18 ? 1.6 : 2) : o.length > 30 ? 1.9 : 2.4), animationDelay: `${i * .1}s` }}>
            <span className="flex-1 font-medium leading-tight">{o}</span>
            {tally && <span className="font-display font-extrabold" style={{ fontSize: u(3) }}>{tally[i]}</span>}
          </div>
        );
      })}
    </div>
  );
  return <div className="grid grid-cols-2" style={{ gap: u(3) }}>{col(`${q.points} punten`, q.options!, q.tally as number[] | undefined, q.answer?.choice)}{col(`${q.prompt2 ?? 'En dit?'} +${q.bonus}`, q.options2!, q.tally2, q.answer?.choice2)}</div>;
}

function Stop({ s, now }: { s: State; now: () => number }) {
  const { left } = useAftellen(s, now);
  return (
    <div className="m-auto text-center">
      {left > 0 ? <h1 key={left} className={`slag ${head} text-goud`} style={{ fontSize: u(26) }}>{left > 3 ? 'Klaar?' : left}</h1>
        : <><h1 className={`slag ${head} text-goud`} style={{ fontSize: u(15) }}>De tijd loopt!</h1><p style={{ fontSize: u(3.4), marginTop: u(2) }}>{s.q!.prompt}</p></>}
    </div>
  );
}

function Chosen({ s }: { s: State }) {
  const q = s.q!, top = q.answer!.meest ?? [], rest = ((q.tally ?? []) as Named[]).filter((t) => !top.includes(t.name));
  const right = q.winners!.filter((w) => w.points > 0).map((w) => w.name), n = (q.tally as Named[] | undefined)?.[0]?.n;
  if (!top.length) return <p style={{ fontSize: u(3) }}>Niemand heeft gestemd.</p>;
  return (
    <div className="flex flex-col items-center text-center">
      {top.length < 5 && <div className="slag flex" style={{ gap: u(2), marginBottom: u(.8) }}>{top.map((x) => <Gezicht key={x} name={x} size={top.length > 2 ? 7.5 : 10} />)}</div>}
      <h1 className={`slag ${head} text-goud`} style={{ fontSize: u(top.length > 3 ? 4.6 : top.length > 1 ? 5.4 : 6.5) }}>{top.join(top.length > 2 ? ', ' : ' en ')}</h1>
      <p className="op" style={{ fontSize: u(2.6), marginTop: u(.6), animationDelay: '.4s' }}>{n} {n === 1 ? 'stem' : 'stemmen'}{top.length > 1 ? ' elk' : ''}{s.drank ? `, dus ${top.length > 1 ? 'zij drinken' : 'drinken'}!` : ''}</p>
      {rest.length > 0 && <p className="op text-mist" style={{ fontSize: u(2), marginTop: u(.8), animationDelay: '.7s' }}>{rest.map((t) => `${t.name} ${t.n}`).join(', ')}</p>}
      <p className="op" style={{ fontSize: u(2.1), marginTop: u(.8), animationDelay: '.9s' }}>{q.void ? 'Deze vraag telt niet mee.' : <><span className="text-mist">{q.points} punten voor: </span>{right.join(', ')}</>}</p>
    </div>
  );
}

/** Imposter: eerst de regels, dan de hints op volgorde, dan stemmen en de onthulling. */
function Imposter({ s, secs, now }: P) {
  const q = s.q!, shown = useAfter(s.phase === 'onthulling' ? s.phaseAt + revealDelay(s) - 500 : null, now) && s.phase === 'onthulling';
  const rij = q.volgorde ?? [], uit = q.answer?.imposter, stemmen = (q.tally ?? []) as Named[], goed = (q.winners ?? []).filter((w) => w.name !== uit?.naam && w.points > 0).map((w) => w.name);
  if (s.phase === 'vraag') return (
    <><Bar s={s} />
      <div className="m-auto text-center" style={{ maxWidth: u(78) }}>
        <h1 className={`slag ${head} text-goud`} style={{ fontSize: u(11) }}>Imposter</h1>
        <p className="op text-balance font-semibold leading-snug" style={{ fontSize: u(3), marginTop: u(2.4), animationDelay: '.4s' }}>{q.prompt}</p>
        <p className="op text-mist" style={{ fontSize: u(2.2), marginTop: u(2.4), animationDelay: '.8s' }}>Goed gestemd: {q.points} punten. Een imposter die ontsnapt: {q.points * 3} punten.</p>
      </div></>
  );
  if (s.phase === 'open') return (
    <><Bar s={s} secs={secs} />
      <div className="flex flex-1 flex-col justify-center" style={{ gap: u(2) }}>
        <div><h1 key={secs == null ? 'hint' : 'stem'} className={`slag ${head}`} style={{ fontSize: u(6) }}>{secs == null ? 'Zeg om de beurt één woord' : 'Wie is de imposter?'}</h1>
          <p className="text-mist" style={{ fontSize: u(2.3), marginTop: u(.4) }}>{secs == null ? 'Kijk op je telefoon voor het geheime woord. Eén van jullie heeft het niet.' : 'Stem op je telefoon.'}</p></div>
        <ol className="grid grid-cols-3" style={{ gap: u(1) }}>{rij.map((n, i) => <li key={n} className="op flex items-center rounded-lg bg-vlak font-semibold" style={{ padding: `${u(.6)} ${u(1.2)}`, gap: u(1.2), fontSize: u(2.7), animationDelay: `${i * .12}s` }}><b className="font-display text-goud" style={{ width: u(3), fontSize: u(3.2) }}>{i + 1}</b><Gezicht name={n} size={4.6} />{n}</li>)}</ol>
      </div>
      {secs != null && <Who s={s} />}</>
  );
  if (s.phase === 'gesloten') return <><Bar s={s} /><h1 className={`slag ${head} m-auto`} style={{ fontSize: u(8) }}>De stemmen zijn binnen</h1></>;
  if (!shown || !uit) return <><Bar s={s} /><h1 className={`slag ${head} m-auto`} style={{ fontSize: u(9) }}>De imposter is…</h1></>;
  return (
    <><Bar s={s} />
      <div className="flex flex-1 items-center justify-center" style={{ gap: u(6) }}>
        <div className="slag relative" style={{ rotate: '-4deg' }}><Polaroid name={uit.naam} size={25} /><Stempel size={4.2} style={{ position: 'absolute', right: u(-7), top: u(1), background: '#f6f1e4' }}>{uit.gepakt ? 'Gepakt' : 'Ontsnapt'}</Stempel></div>
        <div style={{ maxWidth: u(48) }}>
          <p className="op text-mist" style={{ fontSize: u(2.6) }}>De imposter is</p>
          <h1 className={`slag ${head} text-goud`} style={{ fontSize: u(uit.naam.length > 6 ? 10 : 12) }}>{uit.naam}</h1>
          <p className="op font-semibold" style={{ fontSize: u(2.8), marginTop: u(1), animationDelay: '.4s' }}>Het woord was {uit.woord}</p>
          <p className="op" style={{ fontSize: u(2.4), marginTop: u(1), animationDelay: '.7s' }}>{q.void ? 'Dit potje telt niet mee.' : uit.gepakt ? (s.drank ? 'Gepakt, dus drinken: een shotje of drie slokken.' : 'Gepakt, dus geen punten.') : `Ontsnapt: ${q.points * 3} punten voor ${uit.naam}.`}</p>
          <p className="op text-mist" style={{ fontSize: u(2.1), marginTop: u(1), animationDelay: '1s' }}>{goed.length ? `Goed gestemd: ${goed.join(', ')}` : 'Niemand stemde goed.'}</p>
          {stemmen.length > 0 && <p className="op text-mist" style={{ fontSize: u(1.9), marginTop: u(.6), animationDelay: '1.2s' }}>Stemmen: {stemmen.map((t) => `${t.name} ${t.n}`).join(', ')}</p>}
        </div>
      </div></>
  );
}

const Twister = ({ text, size }: { text: string; size: number }) => <p className="text-center font-semibold leading-tight text-balance" style={{ fontSize: u(text.length > 90 ? size * .75 : size) }}>{text}</p>;

function Turn({ s }: { s: State }) {
  const q = s.q!, done = new Map(q.uitslag!.map((x) => [x.name, x.n]));
  return (
    <>
      <div className="flex flex-1 flex-col items-center justify-center" style={{ gap: u(2.4) }}>
        <Twister text={q.prompt!} size={4.2} />
        {q.beurt ? (
          <div key={q.beurt} className="slag flex items-center" style={{ gap: u(3) }}>
            <Gezicht name={q.beurt} size={16} /><div>
            <h1 className={`${head} text-goud`} style={{ fontSize: u(13) }}>{q.beurt}</h1>
            <p style={{ fontSize: u(3), marginTop: u(.8) }}>{q.poging === 3 ? 'Laatste poging' : `Poging ${q.poging} van 3`}</p>
            {q.category && <p className="text-mist" style={{ fontSize: u(2.2), marginTop: u(.4) }}>{q.category}</p>}
            </div></div>
        ) : <h1 className={`slag ${head} text-goud`} style={{ fontSize: u(8) }}>Iedereen is geweest</h1>}
      </div>
      <div className="flex flex-wrap items-center justify-center" style={{ gap: u(.8), fontSize: u(1.8), minHeight: u(4) }}>
        {s.people.filter((p) => p.joined).map((p) => <span key={p.id} className={`rounded-full border transition-colors ${done.get(p.name) ? 'border-goud bg-goud text-inkt' : done.has(p.name) ? 'border-licht bg-blauw text-white' : p.name === q.beurt ? 'border-goud' : 'border-rand text-mist'}`} style={{ padding: `${u(.3)} ${u(1.3)}` }}>{p.name}{done.has(p.name) ? (done.get(p.name) ? ' gelukt' : ' mislukt') : ''}</span>)}
      </div>
    </>
  );
}

function TurnResult({ s }: { s: State }) {
  const q = s.q!, col = (n: number, title: string, cls: string) => {
    const names = q.uitslag!.filter((x) => x.n === n).map((x) => x.name);
    return (
      <div className={`slag flex flex-1 flex-col rounded-xl ${cls}`} style={{ padding: u(2.6), gap: u(1), animationDelay: n ? '.6s' : '0s' }}>
        <h1 className={head} style={{ fontSize: u(5.6) }}>{title}</h1>
        <div className="grid grid-cols-2 font-semibold" style={{ gap: `${u(.4)} ${u(2)}`, fontSize: u(3) }}>{names.length ? names.map((x) => <span key={x}>{x}</span>) : <span>Niemand</span>}</div>
      </div>
    );
  };
  return (
    <div className="flex flex-1 flex-col justify-center" style={{ gap: u(2.4) }}>
      <Twister text={q.prompt!} size={2.8} />
      <div className="flex items-stretch" style={{ gap: u(2.4), minHeight: u(24) }}>{col(0, s.drank ? 'Drinken' : 'Mislukt', 'bg-rood text-white')}{col(1, s.drank ? 'Delen uit' : 'Gelukt', 'bg-groen text-white')}</div>
      <p className="text-center text-mist" style={{ fontSize: u(2) }}>{q.void ? 'Deze vraag telt niet mee.' : `${s.drank ? `${DRINKEN} ` : ''}Gelukt is ook ${q.points} punten.`}</p>
    </div>
  );
}

function Who({ s, links }: { s: State; links?: boolean }) {
  const done = new Set(s.q!.answered ?? []);
  return (
    <div className={`flex flex-wrap items-center ${links ? '' : 'justify-center'}`} style={{ gap: u(.6), fontSize: u(s.people.length > 10 && !links ? 1.65 : 1.8), minHeight: u(4), maxWidth: links ? u(72) : undefined }}>
      {s.people.filter((p) => p.joined).map((p) => <span key={p.id} className={`rounded-full border transition-colors ${done.has(p.id) ? 'border-licht bg-blauw text-white' : 'border-rand text-mist'}`} style={{ padding: `${u(.3)} ${u(s.people.length > 10 ? 1 : 1.3)}` }}>{p.name}</span>)}
    </div>
  );
}

function Winners({ s }: { s: State }) {
  const q = s.q!;
  const text = q.void ? 'Deze vraag telt niet mee.' : q.winners!.filter((w) => w.points > 0).map((w) => (q.kind === 'dubbel' ? `${w.name} +${w.points}` : w.name)).join(', ');
  return <p className="op text-center" style={{ fontSize: u(2.3), minHeight: u(4) }}>{text ? <>{!q.void && <span className="text-mist">Goed: </span>}{text}</> : 'Niemand had het goed.'}</p>;
}

/** Wat iedereen zelf heeft getypt; bij de onthulling kleuren de goede antwoorden. */
function Teksten({ s, shown }: { s: State; shown: boolean }) {
  const q = s.q!, list = (q.tally ?? []) as Getypt[];
  return (
    <div className="flex flex-col" style={{ gap: u(1.6) }}>
      {shown && <p className={`slag ${head} text-center text-goud`} style={{ fontSize: u(5.4) }}>{q.void ? 'Deze vraag telt niet mee' : `“${q.answer?.tekst}”`}</p>}
      <div className="grid grid-cols-2" style={{ gap: u(.7), fontSize: u(1.9) }}>
        {list.length === 0 && <p className="text-mist">Niemand heeft iets ingevuld.</p>}
        {list.map((g, i) => (
          <div key={g.name} className={`op flex items-center rounded-md ${shown && g.goed ? 'bg-goud text-inkt' : 'bg-vlak'} ${shown && !g.goed ? 'text-mist' : ''}`} style={{ padding: `${u(.5)} ${u(1.2)}`, gap: u(1.2), minHeight: u(4), animationDelay: `${i * .12}s` }}>
            <span className={`shrink-0 ${shown && g.goed ? '' : 'text-mist'}`} style={{ width: u(7.5) }}>{g.name}</span>
            <b className="min-w-0 flex-1 font-semibold leading-tight" style={{ overflowWrap: 'anywhere', fontSize: u(g.tekst.length > 32 ? 1.55 : 1.9) }}>{g.tekst}</b>
            {shown && g.goed && !q.void && <span className="shrink-0 font-semibold">+{q.winners?.find((w) => w.name === g.name)?.points}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

function Guesses({ s, shown }: { s: State; shown: boolean }) {
  const q = s.q!, pts = new Map(q.winners?.map((w) => [w.name, w.points])), a = q.answer?.number;
  const list = [...((q.tally ?? []) as Named[])];
  if (shown && a != null) list.sort((x, y) => Math.abs(x.n - a) - Math.abs(y.n - a));
  const pad = list.length > 9 ? .2 : .35;
  return (
    <div className="flex items-center" style={{ gap: u(4) }}>
      {shown && <div className="slag text-center" style={{ minWidth: u(28) }}><p className="text-mist" style={{ fontSize: u(2.2) }}>{q.kind === 'stop' ? 'Het doel' : 'Het juiste antwoord'}</p><p className={`${head} text-goud`} style={{ fontSize: u(8) }}>{waarde(a, q.kind, q.unit)}</p>{q.void && <p>Deze vraag telt niet mee.</p>}</div>}
      <div className={`grid flex-1 ${shown ? 'grid-cols-1' : 'grid-cols-3'}`} style={{ gap: shown ? u(pad) : u(1), fontSize: u(shown ? (list.length > 9 ? 1.8 : 1.9) : 2.2) }}>
        {list.length === 0 && <p className="text-mist">Niemand heeft iets ingevuld.</p>}
        {list.map((g, i) => (
          <div key={g.name + shown} className={`op flex justify-between rounded-md ${shown && pts.get(g.name) ? 'bg-vlak' : shown ? 'text-mist/70' : 'bg-vlak'}`} style={{ padding: `${u(shown ? pad : .8)} ${u(1.4)}`, gap: u(1.4), animationDelay: `${i * .07}s` }}>
            <span className="flex-1">{g.name}</span><b className="font-semibold">{waarde(g.n, q.kind, q.unit)}</b>
            {shown && <span className="text-right font-semibold text-goud" style={{ minWidth: u(5) }}>{pts.get(g.name) ? `+${pts.get(g.name)}` : ''}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

function Accused({ tally }: { tally: Named[] }) {
  const max = Math.max(1, ...tally.map((t) => t.n)), v = tally.length > 8 ? .78 : 1;
  return (
    <div className="flex flex-1 flex-col justify-center" style={{ gap: u(v < 1 ? 1.1 : 2.4) }}>
      <h1 className={`slag ${head}`} style={{ fontSize: u(6.5 * v) }}>Wie zit hier te bluffen?</h1>
      <div className="flex flex-col" style={{ gap: u(tally.length > 8 ? .2 : .9) }}>
        {tally.length === 0 && <p className="text-mist">Niemand heeft gestemd.</p>}
        {tally.map((t, i) => (
          <div key={t.name} className="op flex items-center" style={{ gap: u(2), fontSize: u(2.5 * v), animationDelay: `${.3 + i * .12}s` }}>
            <Gezicht name={t.name} size={3.3 * v} /><span style={{ width: u(11) }}>{t.name}</span><span className="rounded-sm bg-rood" style={{ height: u(2.7 * v), width: u((t.n / max) * 52) }} /><b>{t.n}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

function Strike({ s, now }: { s: State; now: () => number }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 100); return () => clearInterval(t); }, []);
  // Vaste, willekeurig ogende volgorde; de schrijver blijft als laatste over.
  const order = useMemo(() => {
    const h = (x: string) => [...(s.q!.id + x)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
    return verdachten(s).filter((p) => !daders(s.q!).includes(p.name)).sort((a, b) => h(a.id) - h(b.id)).map((p) => p.name);
  }, [s.q!.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const gone = new Set(order.slice(0, Math.max(0, Math.floor((now() - s.phaseAt) / STRIKE_MS))));
  const last = gone.size === order.length;
  return (
    <div className="flex flex-1 flex-wrap content-center items-center justify-center" style={{ gap: `${u(2)} ${u(2.4)}` }}>
      {verdachten(s).map((p, i) => <div key={p.id} style={{ rotate: `${((i * 7) % 5) - 2}deg` }}><Polaroid name={p.name} size={s.people.length > 9 ? 11.4 : 13} weg={gone.has(p.name)} dader={last && !gone.has(p.name)} /></div>)}
    </div>
  );
}

function Author({ s }: { s: State }) {
  const q = s.q!, w = q.winners ?? [], wie = daders(q), name = wie.join(' en ');
  const bluff = w.find((x) => x.name === wie[0])?.points ?? 0, right = w.filter((x) => !wie.includes(x.name)).map((x) => x.name);
  return (
    <div className="flex flex-1 items-center justify-center" style={{ gap: u(6) }}>
      <div className="slag relative" style={{ rotate: '-4deg' }}>
        {wie.length > 1 ? <div className="flex" style={{ gap: u(1) }}>{wie.map((x) => <Polaroid key={x} name={x} size={17} />)}</div> : <Polaroid name={name} size={27} />}
        <Stempel size={4.2} style={{ position: 'absolute', right: u(-7), top: u(1), background: '#f6f1e4' }}>Ontmaskerd</Stempel>
      </div>
      <div style={{ maxWidth: u(46) }}>
      <p className="op text-mist" style={{ fontSize: u(3) }}>{direct(q) ? 'Het gaat over' : 'Het dossier is van'}</p>
      <h1 className={`slag ${head} text-goud`} style={{ fontSize: u(wie.length > 1 ? 7 : name.length > 6 ? 12 : 14) }}>{name}</h1>
      <p className="op" style={{ fontSize: u(2.5), marginTop: u(2), animationDelay: '.5s' }}>{q.void ? 'Deze vraag telt niet mee.' : right.length ? `Goed geraden door ${right.join(', ')}` : 'Niemand had het door'}</p>
      {!q.void && bluff > 0 && <p className="op text-mist" style={{ fontSize: u(2.2), marginTop: u(.6), animationDelay: '.8s' }}>{name} {wie.length > 1 ? 'krijgen allebei' : 'krijgt'} {bluff} punten voor het misleiden van de rest</p>}
      </div>
    </div>
  );
}

const ZONES = {
  deelt: { cls: 'border-groen bg-groen', head: 'Delen uit', text: 'Kies allemaal iemand anders om te laten drinken.' },
  veilig: { cls: 'border-rand/60 bg-vlak/40', head: 'Veilig', text: '' },
  drinkt: { cls: 'border-rood bg-rood', head: 'Drinken', text: DRINKEN },
};

/** Zonder meespelende telefoons is de stand leeg. Bij proefdraaien toont de tv dan een voorbeeld met verzonnen scores. */
function voorbeeld(s: State): Row[] {
  const n = s.people.length, k = Math.min(3, Math.floor(n / 2));
  return s.people.map((p, i) => ({ name: p.name, total: 1450 - i * 90, round: 320 - i * 20, rank: i + 1, prev: i + 1, pos: i + 1, drank: s.drank ? (i < k ? 'deelt' : i >= n - k ? 'drinkt' : undefined) : undefined }));
}

function Standings({ s }: { s: State }) {
  const proef = s.standings!.length < 2, rows = proef ? voorbeeld(s) : s.standings!, max = Math.max(1, rows[0]?.total ?? 1), klaar = standKlaar(rows.length) / 1000, foto = s.round!.foto, h = Math.min(5, (foto ? 37.5 : 40) / rows.length);
  const drank = rows.some((r) => r.drank), zones: { wat: keyof typeof ZONES; rows: Row[] }[] = [];
  for (const r of rows) {
    const wat = r.drank ?? 'veilig';
    if (zones.at(-1)?.wat === wat) zones.at(-1)!.rows.push(r); else zones.push({ wat, rows: [r] });
  }
  return (
    <>
      {foto && (
        <div aria-hidden className="op pointer-events-none absolute" style={{ right: `calc((${u(100)} - 100vw) / 2)`, top: `calc((${u(56.25)} - 100vh) / 2)`, height: '100vh', width: `calc(${u(36)} + (100vw - ${u(100)}) / 2)` }}>
          <img src={foto} alt="" className="absolute inset-0 h-full w-full object-cover opacity-40" style={{ filter: `blur(${u(1.5)})` }} />
          <img src={foto} alt="" className="absolute inset-0 h-full w-full object-contain" />
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col" style={{ width: foto ? u(57) : undefined }}>
      <div className="flex items-baseline justify-between">
        <h1 className={head} style={{ fontSize: u(4.8) }}>Tussenstand</h1>
        {proef && <p className="rounded-md bg-goud font-semibold text-inkt" style={{ fontSize: u(1.9), padding: `${u(.4)} ${u(1.4)}` }}>Voorbeeld, nog geen spelers</p>}
        <p className="text-mist" style={{ fontSize: u(2) }}>na ronde {s.round!.nr} van {s.round!.total}</p>
      </div>
      <div className="flex flex-1 flex-col justify-center" style={{ gap: u(.7) }}>
        {zones.map(({ wat, rows: group }) => {
          const z = ZONES[wat], wait = `${klaar + (wat === 'deelt' ? VAK_MS / 1000 : 0)}s`;
          return (
            <section key={wat} className={`flex items-center rounded-xl ${drank ? `kleur border-2 ${z.cls}` : ''}`} style={{ padding: drank ? `${u(.35)} ${u(1)}` : 0, gap: u(2), animationDelay: wait }}>
              <div className="flex-1">
                {group.map((r) => {
                  const up = s.round!.nr > 1 ? r.prev! - r.rank : 0;
                  return (
                    <div key={r.pos} className="op flex items-center" style={{ gap: u(1.2), height: u(h), padding: `${u(.2)} 0`, fontSize: u(2.4), animationDelay: `${(rows.length - rows.indexOf(r) - 1) * RIJ_MS / 1000}s` }}>
                      <span className="text-right font-display font-extrabold" style={{ width: u(3.4), fontSize: u(3.2) }}>{r.rank}</span>
                      <span className="text-center font-semibold" style={{ width: u(4), fontSize: u(1.8) }} aria-label={up ? `${Math.abs(up)} ${up > 0 ? 'omhoog' : 'omlaag'}` : undefined}>{up ? `${up > 0 ? '▲' : '▼'} ${Math.abs(up)}` : ''}</span>
                      <span className="relative flex h-full flex-1 items-center overflow-hidden rounded-md bg-diep/45" style={{ padding: `0 ${u(1.4)}` }}>
                        <span className="absolute inset-y-0 left-0 bg-white/15" style={{ width: `${Math.max(0, (r.total! / max) * 100)}%` }} />
                        {r.name && <span className="relative flex" style={{ marginRight: u(1.1) }}><Gezicht name={r.name} size={h - .7} /></span>}
                        <span className="relative flex-1 font-semibold">{r.name}</span>
                        <span className="relative text-right tabular-nums" style={{ width: u(9), fontSize: u(1.9) }}>{r.round! < 0 ? '−' : '+'}{punten(Math.abs(r.round!))}</span>
                        <span className="relative text-right font-display font-bold tabular-nums" style={{ width: u(9), fontSize: u(2.8) }}>{punten(r.total!)}</span>
                      </span>
                    </div>
                  );
                })}
              </div>
              {drank && (
                <div className={wat === 'veilig' ? 'op' : 'slag'} style={{ width: u(foto ? 14 : 24), animationDelay: wait }}>
                  <h2 className={`${head} whitespace-nowrap ${wat === 'veilig' ? 'text-mist' : ''}`} style={{ fontSize: u(wat === 'veilig' ? 3 : foto ? 2.9 : 4.6) }}>{z.head}</h2>
                  {z.text && group.length > 1 && <p className="leading-snug" style={{ fontSize: u(foto ? 1.35 : 1.7), marginTop: u(.6) }}>{z.text}</p>}
                </div>
              )}
            </section>
          );
        })}
      </div>
      </div>
    </>
  );
}

function Podium({ s }: { s: State }) {
  const rows = s.standings!, by = (n: number) => rows[n - 1], rest = rows.slice(3);
  const blocks: [number, number, string][] = [[2, 12, '#aab4c6'], [1, 16.5, '#e0b354'], [3, 9, '#b57a4a']];
  return (
    <>
      <h1 key={s.step >= 3 ? 'w' : 't'} className={`slag ${head} text-center`} style={{ fontSize: u(5.6) }}>{s.step >= 3 && by(1)?.name ? `${by(1).name} wint de Kerstquiz!` : 'Het eindklassement'}</h1>
      <div className="flex flex-1 items-end" style={{ gap: u(4) }}>
        <div className="flex flex-1 items-end justify-center" style={{ gap: u(1.4) }}>
          {blocks.filter(([n]) => by(n)).map(([n, h, c]) => (
            <div key={n} className="flex flex-col items-center" style={{ width: u(17) }}>
              {by(n).name && <div key={by(n).name} className="slag flex flex-col items-center text-center"><span className={`rounded-full ${n === 1 ? 'winnaar' : ''}`} style={{ padding: u(.5), background: c, marginBottom: u(.8) }}><Gezicht name={by(n).name!} size={n === 1 ? 13 : 9} /></span><p className={head} style={{ fontSize: u(n === 1 ? 4.6 : 3.6) }}>{by(n).name}</p><p className="font-semibold" style={{ fontSize: u(2.2), marginBottom: u(1) }}>{punten(by(n).total!)}</p></div>}
              <div className="flex w-full justify-center rounded-t-lg font-display font-extrabold leading-none text-inkt" style={{ height: u(h), background: `linear-gradient(${c}, ${c}99)`, fontSize: u(6.5), paddingTop: u(1.3) }}>{by(n).name ? by(n).rank : '?'}</div>
            </div>
          ))}
        </div>
        {rest.length > 0 && <div className="flex flex-col" style={{ width: u(27), gap: u(.7), fontSize: u(2.1), paddingBottom: u(1) }}>
          {rest.map((r, i) => <div key={r.pos} className="op flex items-center rounded-md bg-vlak/80" style={{ padding: `${u(rest.length > 7 ? .35 : .55)} ${u(1.4)}`, gap: u(1), animationDelay: `${(rest.length - 1 - i) * .4}s` }}><b className="text-goud" style={{ width: u(2.4) }}>{r.rank}</b>{r.name && <Gezicht name={r.name} size={2.8} />}<span className="flex-1">{r.name}</span><b>{punten(r.total!)}</b></div>)}
        </div>}
      </div>
    </>
  );
}
