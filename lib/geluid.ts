'use client';
// De geluidjes van de tv. De bestanden in public/geluid zijn gemaakt met scripts/geluiden.py.
const NAMEN = ['tik', 'binnen', 'vraag', 'open', 'compleet', 'dicht', 'streep', 'roffel', 'goed', 'plaats', 'drinkt', 'deelt', 'winst'] as const;
export type Geluid = (typeof NAMEN)[number];

let ctx: AudioContext | null = null;
const klanken = new Map<Geluid, AudioBuffer>();

/** Moet vanuit een klik starten, anders houdt de browser het geluid tegen. */
export function geluidAan(eerste: Geluid) {
  const c = (ctx ??= new AudioContext());
  c.resume();
  for (const naam of NAMEN) {
    fetch(`/geluid/${naam}.mp3`).then((r) => r.arrayBuffer()).then((b) => c.decodeAudioData(b)).then((b) => { klanken.set(naam, b); if (naam === eerste) speel(naam); }).catch(() => {});
  }
}

/** `hoger` telt in halve tonen: zo klimt een geluidje mee met elke volgende naam. */
export function speel(naam: Geluid, hoger = 0) {
  const klank = klanken.get(naam);
  if (!ctx || !klank) return;
  const bron = ctx.createBufferSource();
  bron.buffer = klank;
  bron.playbackRate.value = 2 ** (hoger / 12);
  bron.connect(ctx.destination);
  bron.start();
}

/** Trede van een majeurtoonladder in halve tonen, zodat oplopende geluidjes zuiver blijven. */
export const trede = (n: number) => [0, 2, 4, 5, 7, 9, 11][n % 7] + 12 * Math.floor(n / 7);
