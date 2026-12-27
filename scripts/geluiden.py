# Maakt de geluidjes voor de tv: python3 scripts/geluiden.py <set: kerst|show> <map>. Vraagt numpy en ffmpeg.
import os, subprocess, sys
import numpy as np

SR = 44100
rng = np.random.default_rng(2026)
KERST = sys.argv[1] == 'kerst'
MAP = sys.argv[2]
hz = lambda m: 440 * 2 ** ((m - 69) / 12)  # midinoot naar toonhoogte
tijd = lambda s: np.arange(int(s * SR)) / SR


def mix(*delen):
    """Legt losse klanken op hun starttijd over elkaar: (seconde, volume, klank)."""
    uit = np.zeros(max(int(a * SR) + len(k) for a, _, k in delen))
    for a, v, k in delen:
        i = int(a * SR)
        uit[i:i + len(k)] += v * k
    return uit


def staaf(m, partials, sec):
    t = tijd(sec)
    k = sum(a * np.sin(2 * np.pi * hz(m) * r * t) * np.exp(-t / d) for r, a, d in partials if hz(m) * r < 18000)
    return k * np.minimum(1, t / .002) * np.minimum(1, (sec - t) / .02)


klok = lambda m, s=1.6: staaf(m, [(1, 1, .55), (2.76, .45, .25), (5.4, .22, .1), (8.93, .1, .05)], s)
celesta = lambda m, s=1.4: staaf(m, [(1, 1, .5), (2, .25, .3), (4, .3, .12), (6.1, .06, .05)], s)
marimba = lambda m, s=.7: staaf(m, [(1, 1, .2), (3.93, .35, .06), (9.2, .12, .02)], s)
glas = lambda s=1.2, f=1: staaf(69, [(4.9 * f, 1, .35), (7.6 * f, .7, .28), (11.3 * f, .5, .16), (15.1 * f, .35, .1), (21 * f, .2, .06)], s)


def pauk(m, s=1.4):
    t = tijd(s)
    f = hz(m) * (1 + .12 * np.exp(-t / .03))
    fase = 2 * np.pi * np.cumsum(f) / SR
    k = sum(a * np.sin(r * fase) * np.exp(-t / d) for r, a, d in [(1, 1, .45), (1.5, .5, .3), (1.98, .35, .22), (2.44, .2, .15)])
    return (k + .5 * ruis(s, 60, 900) * np.exp(-t / .02)) * np.minimum(1, (s - t) / .05)


def ruis(s, laag, hoog):
    n = int(s * SR)
    sp = np.fft.rfft(rng.standard_normal(n))
    f = np.fft.rfftfreq(n, 1 / SR)
    sp *= 1 / (1 + (laag / np.maximum(f, 1)) ** 4) / (1 + (f / hoog) ** 4)
    k = np.fft.irfft(sp, n)
    return k / np.abs(k).max()


def belletjes(slagen, sterkte=1.0, s=.45):
    """Arrenslee: elke slag is een handvol kleine, valse belletjes vlak na elkaar."""
    delen = []
    for a in slagen:
        for _ in range(16):
            t = tijd(s)
            f = rng.uniform(3800, 9500)
            k = np.sin(2 * np.pi * f * t + rng.uniform(0, 6)) * np.exp(-t / rng.uniform(.04, .13)) * np.minimum(1, t / .001)
            delen.append((a + abs(rng.normal(0, .012)), sterkte * rng.uniform(.05, .14), k))
    return mix(*delen)


def koper(noten, s, kort=True):
    """Warme blazers: boventonen komen iets later op dan de grondtoon."""
    t = tijd(s)
    uit = np.zeros(len(t))
    for m in noten:
        for stem in (-.05, .06):
            f = hz(m + stem)
            for h in range(1, 13):
                if f * h > 9000:
                    break
                uit += np.sin(2 * np.pi * f * h * t + h) / h * np.minimum(1, t / (.012 + .006 * h)) * np.exp(-t * h * (.35 if kort else .12))
    return uit / len(noten) * np.minimum(1, (s - t) / .12) * (np.exp(-t / (s * .8)))


def roffel(s):
    delen, a = [], 0
    while a < s - .08:
        t = tijd(.09)
        sterk = .25 + .75 * (a / s) ** 1.5
        delen.append((a, sterk, ruis(.09, 180, 5200) * np.exp(-t / .022) + .5 * np.sin(2 * np.pi * 185 * t) * np.exp(-t / .03)))
        a += .047 + rng.uniform(-.003, .003)
    return mix(*delen)


def zwel(s, laag=2500, hoog=12000):
    t = tijd(s)
    return ruis(s, laag, hoog) * (t / s) ** 2.5 * np.minimum(1, (s - t) / .03)


def loop(noten, stap, klank, vol=.6, begin=0.0):
    return [(begin + i * stap, vol, klank(m)) for i, m in enumerate(noten)]


def akkoord(noten, a, klank, vol=.4):
    return [(a + i * .012, vol, klank(m)) for i, m in enumerate(noten)]


def zaal(k, nat, lang):
    """Galm in stereo, zodat het niet meer als een piepje klinkt."""
    t = tijd(lang)
    n = len(k) + len(t)
    K = np.fft.rfft(k, n)
    kant = []
    for _ in range(2):
        ir = ruis(lang, 150, 6500) * np.exp(-t / (lang / 5)) * np.minimum(1, t / .008)
        ir /= np.sqrt((ir ** 2).sum())
        kant.append(np.fft.irfft(K, n) + nat * np.fft.irfft(K * np.fft.rfft(ir, n), n))
    return np.stack(kant, 1)


mel = klok if KERST else marimba
warm = celesta if KERST else marimba
stoot = lambda noten, s=1.2: mix(*akkoord(noten, 0, lambda m: celesta(m, max(s, .8)), .5)) if KERST else koper(noten, s)

G = {}  # naam: (klank, galm, galmlengte, piekvolume)
G['tik'] = (mix((0, .8, marimba(76, .25)), (0, .25, belletjes([0], 1, .1))) if KERST else mix((0, .9, marimba(64, .25)), (0, .15, ruis(.03, 1500, 7000))), .12, .5, .45)
G['binnen'] = (mix((0, .7, celesta(79, .9)), (.02, .35, belletjes([0], 1, .2))) if KERST else mix((0, .8, marimba(72)), (.06, .5, marimba(79))), .25, .8, .45)
G['vraag'] = (mix(*loop([67, 71, 74, 79], .09, mel, .5), (.36, .6, belletjes([0, .16, .32], 1.2)), (.36, .5, pauk(43))) if KERST
              else mix((0, .5, zwel(.45)), (.42, .9, pauk(43)), (.42, .7, koper([55, 62, 67, 71], .9))), .35, 1.4, .7)
G['open'] = (mix((0, .6, mel(74)), (.11, .8, mel(81)), *([(.11, .6, belletjes([0], 1.2))] if KERST else [(.11, .5, pauk(50, .7))])), .3, 1.1, .65)
G['compleet'] = (mix(*loop([72, 76, 79, 84], .075, mel, .55), (.3, .5, stoot([72, 76, 79, 84])), *([(.3, .8, belletjes([0, .14], 1.2))] if KERST else [(.3, .7, pauk(48))])), .35, 1.3, .7)
G['dicht'] = (mix((0, .6, warm(67)), (.16, .6, warm(63)), (.32, .8, warm(60)), (.32, 1, pauk(36, 1.6))), .35, 1.4, .75)
G['streep'] = (mix((0, 1, pauk(40, .35)), (0, .6, ruis(.12, 300, 4000) * np.exp(-tijd(.12) / .02))), .15, .6, .6)
G['roffel'] = (mix((0, .8, roffel(1.3)), (0, .35, zwel(1.3))), .2, .7, .5)
G['goed'] = (mix((0, .8, pauk(43)), *akkoord([67, 71, 74], 0, warm, .4), (.17, .8, pauk(48)), *akkoord([72, 76, 79, 84], .17, warm, .45),
                 *([(.17, 1, belletjes([0, .15, .3, .45], 1.3)), (.3, .3, klok(91, 1.8)), (.4, .3, klok(96, 1.8))] if KERST else [(0, .5, koper([55, 59, 62], .2)), (.17, .8, koper([60, 64, 67, 72], 1.4))])), .4, 1.7, .8)
G['plaats'] = (mix((0, .8, mel(67, .8) if KERST else marimba(67)), (.0, .4, pauk(43, .4))), .25, .9, .5)
G['drinkt'] = (mix((0, .7, glas()), (.13, .55, glas(1.2, 1.09)), (0, .5, pauk(38, .8))), .35, 1.2, .7)
G['deelt'] = (mix(*loop([72, 76, 79, 84, 88], .06, mel, .5), (.3, .6, stoot([72, 76, 79])), *([(.24, .9, belletjes([0, .12, .24], 1.2))] if KERST else [])), .35, 1.3, .7)
W = [([60, 64, 67], 0), ([60, 64, 67], .2), ([65, 69, 72], .4), ([67, 71, 74], .75), ([72, 76, 79, 84], 1.15)]
G['winst'] = (mix(*[(a, .7, koper([m - 12 for m in ak] + ak, .3 if a < 1 else 2.4, a < 1)) for ak, a in W], *[(a, .8, pauk(ak[0] - 24)) for ak, a in W],
                  *loop([84, 88, 91, 96, 91, 96, 100], .11, klok, .3, 1.25), (1.15, 1.2, belletjes([i * .15 for i in range(10)], 1.2)), (.75, .4, zwel(.4)), (1.15, .35, ruis(2, 3000, 12000) * np.exp(-tijd(2) / .5))), .45, 2.2, .9)

os.makedirs(MAP, exist_ok=True)
for naam, (k, nat, lang, piek) in G.items():
    st = zaal(k, nat, lang)
    st *= piek / np.abs(st).max()
    stil = np.nonzero(np.abs(st).max(1) > .0015)[0][-1] + 1
    st = st[:stil]
    st[-800:] *= np.linspace(1, 0, 800)[:, None]
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-b:a', '160k', f'{MAP}/{naam}.mp3'], input=st.astype(np.float32).tobytes(), check=True)
    print(f'{naam:9} {stil / SR:.2f} s')
