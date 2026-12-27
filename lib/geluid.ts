'use client';
// Kleine gameshow-geluiden, ter plekke gemaakt. Dus geen bestanden en geen rechten nodig.
let ctx: AudioContext | null = null;
export function geluidAan() { ctx ??= new AudioContext(); ctx.resume(); }

function toon(freq: number, at: number, len: number, vol = 0.2, type: OscillatorType = 'triangle', to = freq) {
  if (!ctx) return;
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len + 0.05);
}
const akkoord = (fs: number[], at: number, len: number, vol = 0.1) => fs.forEach((f) => { toon(f, at, len, vol, 'sawtooth'); toon(f * 2, at, len, vol / 3); });

export const geluid = {
  tik: () => toon(1100, 0, 0.06, 0.12, 'square'),
  binnen: () => toon(660, 0, 0.12, 0.12, 'sine', 880),
  vraag: () => { toon(196, 0, 0.5, 0.2, 'sawtooth', 392); toon(784, 0.35, 0.5, 0.15); },
  open: () => { toon(523, 0, 0.15); toon(784, 0.13, 0.3); },
  dicht: () => { toon(220, 0, 0.7, 0.3, 'sawtooth', 70); toon(110, 0, 0.9, 0.3, 'sine', 40); },
  streep: () => toon(150, 0, 0.18, 0.3, 'square', 60),
  goed: () => { akkoord([262, 330, 392], 0, 0.18); akkoord([349, 440, 523], 0.2, 0.18); akkoord([392, 494, 587, 784], 0.4, 1.3); },
  plaats: () => { toon(392, 0, 0.25); toon(523, 0.12, 0.5); },
  winst: () => [[262, 330, 392], [262, 330, 392], [349, 440, 523], [392, 494, 587], [523, 659, 784, 1047]].forEach((c, i) => akkoord(c, [0, 0.2, 0.4, 0.75, 1.1][i], i === 4 ? 2.6 : 0.28, 0.12)),
};
