// GOLDWAKE simulation: steering, the golden wake, and loop closing.
// Pure logic with no DOM, so Node can test a whole voyage headlessly.

import { WORLD, START, BELLS, DIFFICULTIES } from './world.js';

export const WAKE_SECONDS = 9;      // wake memory; the last second is ignored for closing
export const BLOOMS_TO_WIN = 4;     // bloom any four of the six bells

export function createGame(difficultyIndex = 0) {
  const diff = DIFFICULTIES[difficultyIndex] || DIFFICULTIES[0];
  return {
    diff,
    diffIndex: difficultyIndex,
    t: 0,
    started: false,
    dawn: 0,               // 0 = eclipsed night, 1 = dawn restored
    won: false,
    wonAt: null,
    score: 0,
    loops: 0,
    doubles: 0,
    boat: {
      x: START.x, y: START.y, heading: START.heading,
      speed: 0, steer: 0, heel: 0,
    },
    wake: [],              // [{x, y, t}] newest last
    bells: BELLS.map((b) => ({ ...b, lit: false, bloom: 0, rungAt: null })),
    events: [],            // drained by the shell: {type, ...}
    message: '',
    messageUntil: 0,
    hintStage: 0,
  };
}

export function litCount(g) {
  return g.bells.reduce((n, b) => n + (b.lit ? 1 : 0), 0);
}

export function nearestUnlit(g) {
  let best = null;
  let bestD = Infinity;
  for (const b of g.bells) {
    if (b.lit) continue;
    const d = Math.hypot(b.x - g.boat.x, b.y - g.boat.y);
    if (d < bestD) { bestD = d; best = b; }
  }
  return best ? { bell: best, dist: bestD } : null;
}

// Point-in-polygon (ray cast) for the closed portion of the wake.
export function pointInPolygon(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    if ((yi > py) !== (yj > py) &&
        px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

export function polygonArea(poly) {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    a += (poly[j].x + poly[i].x) * (poly[j].y - poly[i].y);
  }
  return Math.abs(a / 2);
}

function say(g, text, seconds = 3.2) {
  g.message = text;
  g.messageUntil = g.t + seconds;
}

// Try to close the wake: if the bow comes within closeGap of a wake point
// older than one second (but younger than WAKE_SECONDS), the wake segment
// from there to the bow forms a loop. Every unlit bell inside blooms.
function tryCloseLoop(g) {
  const { boat, wake, diff } = g;
  let bestIdx = -1;
  let bestD = diff.closeGap;
  for (let i = 0; i < wake.length; i++) {
    const p = wake[i];
    const age = g.t - p.t;
    if (age < 1.0 || age > WAKE_SECONDS) continue;
    const d = Math.hypot(p.x - boat.x, p.y - boat.y);
    if (d < bestD) { bestD = d; bestIdx = i; }
  }
  if (bestIdx < 0) return;
  const loop = wake.slice(bestIdx);
  if (loop.length < 24) return;
  const area = polygonArea(loop);
  if (area < 9000) return; // a wiggle, not a circle

  const caught = g.bells.filter((b) => !b.lit && pointInPolygon(b.x, b.y, loop));
  g.loops += 1;
  // The closed line is spent either way; keep only the freshest second.
  g.wake = wake.filter((p) => g.t - p.t < 0.9);

  if (caught.length === 0) {
    g.events.push({ type: 'empty-loop', x: boat.x, y: boat.y });
    if (g.hintStage < 2) say(g, 'The wake closed on empty water — circle a bell inside it.', 3.4);
    return;
  }

  const isDouble = caught.length >= 2;
  if (isDouble) g.doubles += 1;
  caught.forEach((bell, i) => {
    bell.lit = true;
    bell.rungAt = g.t + i * 0.22;
    const base = 400 + Math.round(Math.min(area, 90000) / 220);
    const pts = Math.round(base * diff.scoreMul * (isDouble ? 1.6 : 1));
    g.score += pts;
    g.events.push({ type: 'bloom', bell, pts, delay: i * 0.22, double: isDouble });
  });
  const lit = litCount(g);
  if (isDouble) say(g, `Two bells in one stroke! ${lit} of ${BLOOMS_TO_WIN} petals lit.`, 3.6);
  else if (lit < BLOOMS_TO_WIN) say(g, `${caught[0].name} blooms. ${lit} of ${BLOOMS_TO_WIN} — release to sail straight.`, 3.4);

  if (!g.won && lit >= BLOOMS_TO_WIN) {
    g.won = true;
    g.wonAt = g.t;
    const timeBonus = Math.max(0, Math.round((240 - g.t) * 4 * diff.scoreMul));
    g.score += timeBonus;
    g.events.push({ type: 'dawn', timeBonus });
    say(g, 'Dawn restored.', 5);
  }
}

// input: {steer: -1|0|1, boost: bool}
export function step(g, input, dt) {
  dt = Math.min(dt, 0.05);
  g.t += dt;
  const boat = g.boat;
  const diff = g.diff;

  if (!g.started) {
    if (input.steer !== 0 || input.boost) {
      g.started = true;
      g.events.push({ type: 'start' });
    } else {
      return g;
    }
  }

  const targetSpeed = diff.speed * (input.boost ? 1.35 : 1);
  boat.speed += (targetSpeed - boat.speed) * Math.min(1, dt * 1.6);
  boat.steer += (input.steer - boat.steer) * Math.min(1, dt * 7);
  boat.heading += boat.steer * diff.turn * dt * (0.55 + 0.45 * (boat.speed / diff.speed));
  boat.heel += ((boat.steer * 0.5) - boat.heel) * Math.min(1, dt * 4);

  // Storm/breeze current: a slow push that rotates with time.
  const driftA = g.t * 0.05 + 1.2;
  boat.x += Math.cos(boat.heading) * boat.speed * dt + Math.cos(driftA) * diff.drift * dt;
  boat.y += Math.sin(boat.heading) * boat.speed * dt + Math.sin(driftA) * diff.drift * dt;

  // The sea's edge gently turns the bow inward instead of stopping it.
  const m = 130;
  let pushX = 0, pushY = 0;
  if (boat.x < m) pushX = (m - boat.x) / m;
  if (boat.x > WORLD.w - m) pushX = -(boat.x - (WORLD.w - m)) / m;
  if (boat.y < m) pushY = (m - boat.y) / m;
  if (boat.y > WORLD.h - m) pushY = -(boat.y - (WORLD.h - m)) / m;
  if (pushX || pushY) {
    const inward = Math.atan2(pushY, pushX);
    let d = inward - boat.heading;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    boat.heading += d * Math.min(1, dt * 1.8) * Math.max(Math.abs(pushX), Math.abs(pushY));
    boat.x = Math.max(46, Math.min(WORLD.w - 46, boat.x));
    boat.y = Math.max(46, Math.min(WORLD.h - 46, boat.y));
  }

  // Record the wake at a steady spacing, prune what is too old.
  const last = g.wake[g.wake.length - 1];
  if (!last || Math.hypot(boat.x - last.x, boat.y - last.y) > 7) {
    g.wake.push({ x: boat.x, y: boat.y, t: g.t });
  }
  while (g.wake.length && g.t - g.wake[0].t > WAKE_SECONDS + 0.5) g.wake.shift();

  tryCloseLoop(g);

  for (const b of g.bells) {
    if (b.lit && b.bloom < 1 && g.t >= (b.rungAt ?? 0)) {
      b.bloom = Math.min(1, b.bloom + dt * 0.55);
    }
  }
  if (g.won && g.dawn < 1) g.dawn = Math.min(1, g.dawn + dt * 0.16);

  // Coaching hints for the first ten seconds.
  if (g.hintStage === 0 && litCount(g) >= 1) g.hintStage = 1;
  if (g.hintStage === 1 && litCount(g) >= 2) g.hintStage = 2;

  return g;
}

export function grade(g) {
  if (!g.won) return '—';
  const lit = litCount(g);
  if (lit >= 6 && g.doubles >= 1) return 'S';
  if (lit >= 5 || g.t < 150) return 'A';
  if (g.t < 240) return 'B';
  return 'C';
}
