// GOLDWAKE shell: input (keyboard, mouse, touch), the frame loop,
// particles, event sounds, and deterministic staging for screenshots.

import { makeDecor } from './world.js';
import { createGame, step, litCount } from './sim.js';
import { draw } from './render.js';
import { SoundBank } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const seed = Number(params.get('seed') || 20261224);

const decor = makeDecor(seed);
const sound = new SoundBank();

let diffIndex = 0;
let g = createGame(diffIndex);
let particles = [];
let ui = {
  w: 1280, h: 720, paused: false, help: false,
  muted: false, best: Number(localStorage.getItem('goldwake-best') || 0),
  showDawnCard: false, chips: [], replayBtn: null, cam: null,
};
let dawnCardAt = null;

const keys = new Set();
let pointerSteer = 0;
let pointerDownAt = null;

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  ui.w = window.innerWidth;
  ui.h = window.innerHeight;
  canvas.width = Math.round(ui.w * dpr);
  canvas.height = Math.round(ui.h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

function announce(text) {
  statusEl.textContent = text;
}

function restart(nextDiff = diffIndex) {
  diffIndex = nextDiff;
  g = createGame(diffIndex);
  particles = [];
  ui.paused = false;
  ui.help = false;
  ui.showDawnCard = false;
  dawnCardAt = null;
  announce('A new voyage. Hold left to circle the First Bell.');
}

function burst(x, y, colors, n = 46, speed = 130) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random() * 0.9);
    particles.push({
      x, y,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v - 26,
      r: 2 + Math.random() * 4.5,
      life: 0, maxLife: 0.9 + Math.random() * 1.1,
      color: colors[i % colors.length],
    });
  }
}

function handleEvents() {
  for (const ev of g.events.splice(0)) {
    if (ev.type === 'start') {
      sound.ensure();
      announce('Underway. Close your golden wake around a bell.');
    } else if (ev.type === 'bloom') {
      sound.bell(ev.bell.note, ev.delay, ev.double ? 1.15 : 1);
      burst(ev.bell.x, ev.bell.y, ['#ffe08a', '#ff8a70', '#f3ead2', '#57c8b4'], ev.double ? 70 : 48);
      announce(`${ev.bell.name} blooms. ${litCount(g)} petals lit.`);
    } else if (ev.type === 'empty-loop') {
      sound.emptyLoop();
      burst(ev.x, ev.y, ['#f3ead2', '#57c8b4'], 16, 70);
    } else if (ev.type === 'dawn') {
      sound.dawnChord();
      dawnCardAt = performance.now() + 2600;
      if (g.score > ui.best) {
        ui.best = g.score;
        localStorage.setItem('goldwake-best', String(ui.best));
      }
      announce('Dawn restored. Keep sailing for the remaining bells, or replay.');
    }
  }
}

function currentInput() {
  let steer = pointerSteer;
  if (keys.has('arrowleft') || keys.has('a')) steer = -1;
  if (keys.has('arrowright') || keys.has('d')) steer = 1;
  const boost = keys.has('shift') || keys.has('arrowup') || keys.has('w');
  return { steer, boost };
}

// --- Keyboard ---
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(k)) e.preventDefault();
  keys.add(k);
  sound.ensure();
  if (k === 'p' || k === 'escape') ui.paused = !ui.paused;
  if (k === 'h') { ui.help = !ui.help; ui.paused = ui.help; }
  if (k === 'm') ui.muted = sound.toggleMute();
  if (k === 'r') restart();
  if (!g.started && ['1', '2', '3'].includes(k)) restart(Number(k) - 1);
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => { keys.clear(); pointerSteer = 0; });

// --- Pointer: hold either half to steer; chips and Replay are buttons ---
function hit(rect, x, y) {
  return rect && x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}
canvas.addEventListener('pointerdown', (e) => {
  sound.ensure();
  const x = e.clientX, y = e.clientY;
  for (const chip of ui.chips || []) {
    if (hit(chip, x, y)) { sound.click(); restart(chip.index); return; }
  }
  if (hit(ui.replayBtn, x, y)) { sound.click(); restart(); return; }
  if (ui.help || ui.paused) { ui.help = false; ui.paused = false; return; }
  pointerDownAt = { x, y };
  pointerSteer = x < ui.w / 2 ? -1 : 1;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (pointerDownAt) pointerSteer = e.clientX < ui.w / 2 ? -1 : 1;
});
const endPointer = () => { pointerSteer = 0; pointerDownAt = null; };
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

// --- Deterministic staging for screenshots (?shot=cover|twins|chart|dawn)
// Uses the game's own simulation and renderer; no separate art path.
function stageShot(name) {
  const simDt = 1 / 60;
  const sail = (seconds, steer, boost = false) => {
    for (let t = 0; t < seconds; t += simDt) step(g, { steer, boost }, simDt);
    g.events.splice(0);
  };
  if (name === 'cover') {
    // Mid first circle: wake curling around the First Bell, twins ahead.
    sail(0.95, -1);
  } else if (name === 'twins') {
    sail(3.85, -1);            // close the first loop, bell blooms
    sail(2.6, 0);              // straighten north toward the twins
    sail(1.4, -1);             // begin the long oval
    for (const b of g.bells) if (b.lit) b.bloom = 1;
  } else if (name === 'chart') {
    // Out by the broken red gate with two lilies open behind.
    sail(3.05, -1);
    g.t = 74; // two bells in, the clock reads 1:14, not the staging 0:03
    g.boat.x = 2380; g.boat.y = 1620; g.boat.heading = -0.5;
    g.wake = [];
    const gate = g.bells[3];
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 1.55 - 2.4;
      g.wake.push({ x: gate.x + Math.cos(a) * 140, y: gate.y + Math.sin(a) * 140, t: g.t - (60 - i) * 0.05 });
    }
    g.bells[0].lit = true; g.bells[0].bloom = 1;
    g.bells[1].lit = true; g.bells[1].bloom = 1;
    g.score = 1450;
    g.messageUntil = 0;
  } else if (name === 'dawn') {
    sail(3.05, -1);
    for (const b of g.bells.slice(0, 5)) { b.lit = true; b.bloom = 1; }
    g.won = true;
    g.wonAt = 168;
    g.t = 168; // HUD clock and dawn-card time agree: 2:48
    g.dawn = 1;
    g.doubles = 1;
    g.score = 3920;
    g.boat.x = 1980; g.boat.y = 1420; g.boat.heading = -1.1;
    g.wake = [];
    for (let i = 0; i < 70; i++) {
      const a = (i / 70) * Math.PI * 1.7 + 0.6;
      g.wake.push({ x: 1900 + Math.cos(a) * 210, y: 1330 + Math.sin(a) * 150, t: g.t - (70 - i) * 0.05 });
    }
    ui.showDawnCard = true;
    g.messageUntil = 0;
  }
  ui.best = Math.max(ui.best, 0);
}

if (shot) {
  stageShot(shot);
  draw(ctx, g, decor, particles, ui);
  // Keep redrawing the staged frame so a screenshot catches it settled.
  setInterval(() => draw(ctx, g, decor, particles, ui), 250);
} else {
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!ui.paused && !ui.help) {
      step(g, currentInput(), dt);
      handleEvents();
      // Spray at the bow while sailing.
      if (g.started && Math.random() < 0.55) {
        particles.push({
          x: g.boat.x + Math.cos(g.boat.heading) * 46,
          y: g.boat.y + Math.sin(g.boat.heading) * 46,
          vx: -Math.cos(g.boat.heading) * 24 + (Math.random() - 0.5) * 26,
          vy: -Math.sin(g.boat.heading) * 24 + (Math.random() - 0.5) * 26,
          r: 1.6 + Math.random() * 2.6,
          life: 0, maxLife: 0.55,
          color: '#f3ead2',
        });
      }
      for (const p of particles) {
        p.life += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= (1 - dt * 1.4);
        p.vy *= (1 - dt * 1.4);
      }
      particles = particles.filter((p) => p.life < p.maxLife);
      sound.setSailing(g.boat.speed / 200, g.boat.steer);
      if (dawnCardAt && now > dawnCardAt) ui.showDawnCard = true;
    g.messageUntil = 0;
    }
    draw(ctx, g, decor, particles, ui);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

// Exposed for the headless self-test; harmless in play.
window.__goldwake = { get game() { return g; }, restart, stepOnce: (input, dt) => step(g, input, dt) };
