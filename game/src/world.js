// GOLDWAKE world data: one open sea, six sunken bells, named landmarks.
// Coordinates are world units; the skiff hull is about 46 units long.

export const WORLD = { w: 3800, h: 2700 };

// The opening composition: the skiff starts just east of the first bell,
// heading north, so holding LEFT traces the dotted guide circle around it.
// The twin bells sit ahead (north) and an easier single waits by the
// broken red gate to the east — both routes visible in the first frame.
export const START = { x: 1900, y: 1750, heading: -Math.PI / 2 };

export const BELLS = [
  { id: 'first',  name: 'First Bell',        x: 1778, y: 1750, note: 523.25 },
  { id: 'twin-a', name: 'Twin Bell — West',  x: 1710, y: 1180, note: 587.33 },
  { id: 'twin-b', name: 'Twin Bell — East',  x: 2080, y: 1180, note: 659.25 },
  { id: 'gate',   name: 'Gate Bell',         x: 2560, y: 1560, note: 698.46 },
  { id: 'reed',   name: 'Reed Bell',         x: 760,  y: 980,  note: 783.99 },
  { id: 'reef',   name: 'Reef Bell',         x: 1500, y: 2280, note: 880.0 },
];

// Landmarks are scenery and navigation aids; they never block a turn.
export const LANDMARKS = [
  { kind: 'gate',       name: 'Broken Red Gate', x: 2560, y: 1380, r: 150 },
  { kind: 'reeds',      name: 'Western Reeds',   x: 760,  y: 980,  r: 230 },
  { kind: 'reef',       name: 'Southern Reef',   x: 1500, y: 2280, r: 240 },
  { kind: 'lighthouse', name: 'Pale Lighthouse', x: 3250, y: 620,  r: 120 },
  { kind: 'pagoda',     name: 'Drowned Pagoda',  x: 560,  y: 2050, r: 130 },
  { kind: 'arch',       name: 'Whalebone Arch',  x: 3050, y: 2150, r: 160 },
  { kind: 'islet',      name: 'Pine Islet',      x: 1150, y: 560,  r: 140 },
  { kind: 'islet',      name: 'Cedar Islet',     x: 2780, y: 900,  r: 110 },
];

// A suggested route drawn faintly on the chart (minimap), not a rail:
// the sea is open and any order of four bells restores the dawn.
export const ROUTE = ['first', 'twin-a', 'twin-b', 'gate', 'reed', 'reef'];

// Turn rates give roughly a three-second circle of about three hull
// lengths in radius on Calm; harder seas turn wider and drift more.
export const DIFFICULTIES = [
  { key: 'calm',   label: 'Calm',   turn: 1.95, speed: 235, drift: 0,  closeGap: 36, scoreMul: 1 },
  { key: 'breeze', label: 'Breeze', turn: 1.85, speed: 250, drift: 16, closeGap: 30, scoreMul: 1.5 },
  { key: 'storm',  label: 'Storm',  turn: 1.8,  speed: 258, drift: 26, closeGap: 26, scoreMul: 2.25 },
];

// Deterministic decoration so every visit (and every screenshot) shows
// the same sea: turquoise ripple strokes, ink patches, reed tufts, rocks.
export function makeDecor(seed = 20261224) {
  let s = seed >>> 0;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const ripples = [];
  for (let i = 0; i < 520; i++) {
    ripples.push({
      x: rnd() * WORLD.w, y: rnd() * WORLD.h,
      len: 26 + rnd() * 70, phase: rnd() * Math.PI * 2,
      alpha: 0.10 + rnd() * 0.22,
    });
  }
  const ink = [];
  for (let i = 0; i < 40; i++) {
    ink.push({
      x: rnd() * WORLD.w, y: rnd() * WORLD.h,
      r: 70 + rnd() * 170, rot: rnd() * Math.PI,
      alpha: 0.04 + rnd() * 0.06,
    });
  }
  const tufts = [];
  for (const lm of LANDMARKS) {
    if (lm.kind !== 'reeds' && lm.kind !== 'reef') continue;
    for (let i = 0; i < 90; i++) {
      const a = rnd() * Math.PI * 2;
      const d = Math.sqrt(rnd()) * lm.r;
      tufts.push({
        x: lm.x + Math.cos(a) * d, y: lm.y + Math.sin(a) * d * 0.72,
        h: 22 + rnd() * 40, lean: (rnd() - 0.5) * 0.7,
        reef: lm.kind === 'reef',
      });
    }
  }
  const rocks = [];
  for (let i = 0; i < 60; i++) {
    rocks.push({
      x: rnd() * WORLD.w, y: rnd() * WORLD.h,
      r: 8 + rnd() * 26, rot: rnd() * Math.PI,
    });
  }
  const stars = [];
  for (let i = 0; i < 140; i++) {
    stars.push({ x: rnd(), y: rnd() * 0.5, r: 0.6 + rnd() * 1.6, tw: rnd() * 6.28 });
  }
  return { ripples, ink, tufts, rocks, stars };
}

export function bellById(id) {
  return BELLS.find((b) => b.id === id);
}
