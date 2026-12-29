'use client';
import { createClient } from '@supabase/supabase-js';
import { useCallback, useEffect, useRef, useState } from 'react';

// Deze twee waarden zijn bedoeld om openbaar te zijn. De database geeft er alleen
// de functies mee vrij uit supabase/migrations, nooit tabellen.
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://mxqqcwpnjrqiprjrfoth.supabase.co';
const KEY = process.env.NEXT_PUBLIC_SUPABASE_KEY ?? 'sb_publishable_m4udMZO2j6E-nVyt9NnjFw__pNU_UfV';
export const db = createClient(URL, KEY, { auth: { persistSession: false } });

export type Phase = 'lobby' | 'welkom' | 'ronde' | 'aankondiging' | 'film' | 'vraag' | 'open' | 'gesloten' | 'onthulling' | 'stand' | 'finale';
export type Kind = 'keuze' | 'getal' | 'duur' | 'dossier' | 'dubbel' | 'tongbreker' | 'meerderheid' | 'stop' | 'imposter' | 'tekst';
export type Named = { name: string; n: number };
export type Getypt = { name: string; tekst: string; goed?: boolean };
export type Question = {
  id: string; kind: Kind; category: string | null; points: number; seconds: number; isWager: boolean; isTiebreak: boolean;
  nr: number; total: number; jokers: string[]; answered?: string[];
  prompt?: string; image?: string | null; audio?: string | null; unit?: string | null; options?: string[];
  film?: string | null; prompt2?: string | null; options2?: string[]; bonus?: number; tally2?: number[];
  poging?: number; beurt?: string | null; uitslag?: Named[];
  tally?: number[] | Named[] | Getypt[]; void?: boolean; winners?: { name: string; points: number }[];
  filmNa?: string | null; filmNaMs?: number | null;
  answer?: { tekst?: string | null; choice: number | null; choice2: number | null; number: number | null; author: string | null; explanation: string | null; meest?: string[] | null; author2?: string | null; imposter?: { naam: string; woord: string; gepakt: boolean } | null };
  volgorde?: string[];
};
export type Drank = 'drinkt' | 'deelt' | null;
export type Row = { name: string | null; total: number | null; round: number | null; rank: number; prev: number | null; pos: number; drank?: Drank };
export type State = {
  id: string; code: string; phase: Phase; step: number; version: number; fx: number; now: number; phaseAt: number;
  deadline: number | null; pausedLeft: number | null; title: string; drank: boolean; stem: boolean;
  people: { id: string; name: string; photo?: string | null; joined: boolean }[];
  quizmaster?: { id: string; name: string; photo?: string | null } | null;
  welkom?: string | null;
  round?: { title: string; subtitle: string | null; film?: string | null; foto?: string | null; style: 'standaard' | 'dossier' | 'finale'; joker: boolean; nr: number; total: number };
  q?: Question; standings?: Row[];
};
export type Me = {
  id: string; name: string; answer?: number | null; tekst?: string | null; pick?: string | null; answered?: boolean; stake?: number | null; maxStake?: number;
  joker?: 'nu' | 'op' | null; points?: number; reason?: string | null; total?: number; rank?: number; prev?: number; round?: number; players?: number; drank?: Drank; verteller?: boolean; imposter?: boolean; woord?: string;
};
export type Host = {
  players: { id: string; pid: string; name: string; total: number; rank: number; online: boolean; staked: boolean }[];
  solution: { tekst: string | null; prompt: string; options: string[]; choice: number | null; prompt2: string | null; options2: string[] | null; choice2: number | null; number: number | null; explanation: string | null; note: string | null; author: string | null; author2: string | null; verteller: string | null } | null;
  tie: boolean;
  teksten: { id: string; name: string; tekst: string; goed: boolean | null }[] | null; // getypte antwoorden, tussen sluiten en onthullen
  terug: boolean; kanTerug: boolean; // terugkijken naar eerdere schermen; het echte spel staat dan stil
  list: { id: string; round: string; prompt: string; kind: Kind; points: number; status: string }[];
  log: { action: string; detail: string | null; at: number }[];
};

export async function rpc<T = void>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await db.rpc(name, args);
  if (error) {
    const net = !error.code;
    throw Object.assign(new Error(net ? 'Geen verbinding. Probeer het nog eens.' : error.message), { net });
  }
  return data as T;
}

export const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Er ging iets mis.');

/** Houdt een scherm gelijk met de database: bij een seintje, bij terugkomst en als vangnet elke 4 seconden. */
export function useLive<T extends State>(load: (() => Promise<T | null>) | null, topic: 'spel' | 'regie') {
  const [state, setState] = useState<T | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const offset = useRef(0);
  const seq = useRef(0), applied = useRef(0);

  const refresh = useCallback(async () => {
    if (!load) return;
    const mine = ++seq.current, sent = Date.now();
    try {
      const s = await load();
      if (mine < applied.current) return;
      applied.current = mine;
      if (s?.now) offset.current = s.now - (sent + Date.now()) / 2;
      setState(s); setError(null);
    } catch (e) {
      if (mine >= applied.current) setError(errorText(e));
    }
  }, [load]);

  useEffect(() => {
    if (!load) return;
    refresh();
    const poll = setInterval(refresh, 4000);
    const wake = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', refresh);
    return () => { clearInterval(poll); document.removeEventListener('visibilitychange', wake); window.removeEventListener('online', refresh); };
  }, [load, refresh]);

  const id = state?.id;
  useEffect(() => {
    if (!id) return;
    const ch = db.channel(`${topic}:${id}`, { config: { private: true } })
      .on('broadcast', { event: 'nieuw' }, refresh)
      .subscribe((s) => { if (s === 'SUBSCRIBED') refresh(); });
    return () => { db.removeChannel(ch); };
  }, [id, topic, refresh]);

  // Tijd om? Dan een seintje aan de database, die zelf controleert of het klopt.
  const { phase, deadline, pausedLeft } = state ?? {};
  useEffect(() => {
    if (!id || phase !== 'open' || !deadline || pausedLeft != null) return;
    const wait = deadline - (Date.now() + offset.current) + 1100;
    const t = setTimeout(() => rpc('quiz_tijd_om', { p_game: id }).then(refresh, () => {}), Math.max(50, wait));
    return () => clearTimeout(t);
  }, [id, phase, deadline, pausedLeft, refresh]);

  const now = useCallback(() => Date.now() + offset.current, []);
  return { state, error, refresh, now };
}

/** Seconden op de klok, mee tikkend. */
export function useSeconds(s: State | null | undefined, now: () => number) {
  const [, tick] = useState(0);
  const running = s?.phase === 'open' && s.pausedLeft == null;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => tick((n) => n + 1), 200);
    return () => clearInterval(t);
  }, [running]);
  if (!s || s.phase !== 'open' || !s.deadline) return null;
  return Math.max(0, Math.ceil(s.pausedLeft ?? (s.deadline - now()) / 1000));
}

/** Zoveel milliseconden na de onthulling mag de telefoon de uitslag tonen, zodat de tv eerst is. */
export const STRIKE_MS = 420;
/** Bij meerkeuze vallen eerst foute antwoorden weg, tot er nog twee over zijn. */
export const AFVAL_MS = 700;
export const afvallers = (q?: Question) => (q?.kind === 'keuze' || q?.kind === 'dubbel' ? Math.max(0, q.options!.length - 2) : 0);
/** Bij een dossier kan het verhaal ook van de quizmaster zijn, al speelt die niet mee. */
export const verdachten = (s: State) => [...s.people, ...(s.quizmaster ? [s.quizmaster] : [])];
export const revealDelay = (s: State) => (s.q?.filmNaMs ?? 0) + (s.q?.kind === 'dossier' ? verdachten(s).length * STRIKE_MS + 1200 : s.q?.kind === 'imposter' ? 4500 : s.q?.kind === 'tekst' ? 700 : afvallers(s.q) * AFVAL_MS + 1800);
/** Een dossier kan over twee spelers gaan; dan is een stem op een van beiden goed. */
export const daders = (q: Question) => [q.answer?.author, q.answer?.author2].filter((x): x is string => !!x);

export function useAfter(at: number | null, now: () => number) {
  const [, tick] = useState(0);
  const left = at == null ? 0 : at - now();
  useEffect(() => {
    if (at == null || at <= now()) return;
    const t = setTimeout(() => tick((n) => n + 1), at - now() + 20);
    return () => clearTimeout(t);
  }, [at, now]);
  return left <= 0;
}

/** De tussenstand verschijnt van laatste naar eerste; pas daarna kleuren de vakken: eerst drinken, dan uitdelen. */
export const RIJ_MS = 700, VAK_MS = 1100;
export const standKlaar = (spelers: number) => spelers * RIJ_MS + 500;

export const DRINKEN = 'Drie slokken, één shotje of een glas fris.';
/** Een dubbele vraag bewaart beide keuzes in één getal: eerste + 100 × tweede. 99 is nog niet gekozen. */
export const NIETS = 99;
export const keuzes = (n: number): [number, number] => [n % 100, Math.floor(n / 100)];

/** Stopklok: na het openen telt elk scherm eerst af, dan pas loopt de tijd. */
export const AFTEL_MS = 4000;
export function useAftellen(s: State, now: () => number) {
  const [start] = useState(() => performance.now() + s.phaseAt + AFTEL_MS - now()); // één keer bepaald, zodat bijstellen van de klok niets verschuift
  const [left, setLeft] = useState(() => Math.ceil((start - performance.now()) / 1000));
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft(left - 1), Math.max(0, start - (left - 1) * 1000 - performance.now()));
    return () => clearTimeout(t);
  }, [left, start]);
  return { left, start };
}

export const punten = (n: number) => n.toLocaleString('nl-NL');
export function waarde(n: number | null | undefined, kind: Kind, unit?: string | null) {
  if (n == null) return '';
  if (kind === 'duur') {
    const u = Math.floor(n / 60), m = Math.round(n % 60);
    return [u ? `${punten(u)} uur` : '', m || !u ? `${m} min` : ''].filter(Boolean).join(' ');
  }
  if (kind === 'stop') return `${n.toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} s`;
  if (unit === 'jaartal') return String(n);
  return `${punten(n)}${unit ? ` ${unit}` : ''}`;
}

export function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const ask = () => { if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').then((l) => { lock = l; }, () => {}); };
    ask();
    document.addEventListener('visibilitychange', ask);
    document.addEventListener('pointerdown', ask, { once: true });
    return () => { document.removeEventListener('visibilitychange', ask); lock?.release().catch(() => {}); };
  }, []);
}

export const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* privémodus */ } },
};

/** Een dossier dat rechtstreeks vraagt om wie het gaat, in plaats van een verhaal in de ik-vorm. */
export const direct = (q: { prompt?: string | null }) => /^(Wie|Welke)\b.*\?$/.test(q.prompt ?? '');
