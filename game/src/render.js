// GOLDWAKE rendering: woodblock silhouettes on an indigo sea, luminous
// gold saved for bells, wake and sun. Everything is drawn in code.

import { WORLD, LANDMARKS, ROUTE, bellById, DIFFICULTIES } from './world.js';
import { litCount, nearestUnlit, BLOOMS_TO_WIN, grade } from './sim.js';

const INK = '#0d1730';
const PAPER = '#f3ead2';
const GOLD = '#f2c14e';
const GOLD_BRIGHT = '#ffe08a';
const VERMILION = '#d8402a';
const CORAL = '#ff8a70';
const TURQ = '#57c8b4';

function lerp(a, b, t) { return a + (b - a) * t; }
function mixColor(c1, c2, t) {
  const p = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  const a = p(c1), b = p(c2);
  return `rgb(${a.map((v, i) => Math.round(lerp(v, b[i], t))).join(',')})`;
}
function easeOut(t) { return 1 - Math.pow(1 - t, 3); }

export function cameraFor(g, w, h) {
  // Wide enough that the opening frame holds the First Bell, the twins
  // ahead and the broken red gate to the east: both routes in view.
  const scale = Math.max(0.36, Math.min(0.92, Math.min(w / 1650, h / 1080)));
  const look = 55;
  return {
    scale,
    x: g.boat.x + Math.cos(g.boat.heading) * look,
    y: g.boat.y + Math.sin(g.boat.heading) * look,
    w, h,
  };
}

function toScreen(cam, x, y) {
  return [(x - cam.x) * cam.scale + cam.w / 2, (y - cam.y) * cam.scale + cam.h / 2];
}
function visible(cam, x, y, pad = 260) {
  const [sx, sy] = toScreen(cam, x, y);
  return sx > -pad && sx < cam.w + pad && sy > -pad && sy < cam.h + pad;
}

// Screen-space rectangles the HUD panels will cover this frame. World
// labels (landmarks, bells, guide hints) are skipped when they would fall
// under a panel, so no half-hidden chart text ghosts through the HUD.
let hudRects = [];
let hudW = 1280;
function computeHudRects(ctx, g, ui) {
  hudW = ui.w;
  const { w, h } = ui;
  const rects = [
    { x: 16, y: 16, w: 308, h: 92 },              // title + petals
    { x: w - 216, y: 16, w: 200, h: 92 },         // score / time
    { x: 16, y: h - 86, w: 352, h: 70 },          // controls
  ];
  if (w > 760) {
    const cw = Math.min(340, w * 0.34);
    rects.push({ x: w / 2 - cw / 2, y: 16, w: cw, h: 40 }); // compass
  }
  // Objective banner, measured at its real width under the compass.
  let banner = '';
  if (!g.started) banner = 'Hold ← to circle the First Bell';
  else if (g.t < g.messageUntil) banner = g.message;
  else if (!g.won) {
    const near = nearestUnlit(g);
    banner = near ? `Next: ${near.bell.name} · ${Math.round(near.dist / 46)} hulls away` : '';
  } else banner = 'Dawn restored — keep sailing for the remaining bells';
  if (banner) {
    ctx.font = 'italic 600 19px Georgia, serif';
    const bw = ctx.measureText(banner).width * 1.15 + 44;
    rects.push({ x: w / 2 - bw / 2, y: 68, w: bw, h: 40 });
  }
  const mw = Math.min(248, w * 0.34);
  const mh = mw * (WORLD.h / WORLD.w);
  rects.push({ x: w - mw - 24, y: h - mh - 42, w: mw + 16, h: mh + 36 }); // chart
  if (!g.started) rects.push({ x: w / 2 - 168, y: h - 118, w: 336, h: 36 }); // chips
  if (g.won && ui.showDawnCard) {
    const pw = Math.min(520, w - 40);
    rects.push({ x: (w - pw) / 2, y: Math.max(120, h * 0.2), w: pw, h: 292 }); // dawn card
  }
  return rects;
}

// Draw a centred world label where no HUD panel will cover it: try the
// label's own spot first, then nearby offsets, and skip it only if every
// candidate would sit under a panel or off-screen.
function worldLabel(ctx, text, x, y) {
  const tw = ctx.measureText(text).width * 1.3 + 10;
  const offsets = [[0, 0], [0, 30], [0, -30], [0, 60], [-160, 0], [160, 0],
    [-220, 0], [220, 0], [-160, 30], [160, 30], [-160, -30], [160, -30]];
  for (const [dx, dy] of offsets) {
    const box = { x: x + dx - tw / 2, y: y + dy - 16, w: tw, h: 22 };
    if (box.x < 4 || box.x + box.w > hudW - 4 || box.y < 2) continue;
    const covered = hudRects.some((r) =>
      box.x < r.x + r.w + 2 && box.x + box.w > r.x - 2 &&
      box.y < r.y + r.h + 2 && box.y + box.h > r.y - 2);
    if (!covered) {
      // A soft ink pill behind the text keeps chart labels readable over
      // gates, petals and sonar rings alike.
      const pw = ctx.measureText(text).width * 1.35 + 16;
      ctx.save();
      ctx.fillStyle = 'rgba(10,18,44,0.48)';
      ctx.beginPath();
      ctx.roundRect(x + dx - pw / 2, y + dy - 15, pw, 21, 10);
      ctx.fill();
      ctx.restore();
      ctx.fillText(text, x + dx, y + dy);
      return;
    }
  }
}

function drawSea(ctx, g, decor, cam) {
  const dawn = g.dawn;
  const grad = ctx.createLinearGradient(0, 0, 0, cam.h);
  grad.addColorStop(0, mixColor('#16265c', '#7a5a8c', dawn));
  grad.addColorStop(0.55, mixColor('#12204e', '#b06a5e', dawn));
  grad.addColorStop(1, mixColor('#0c173c', '#d9905f', dawn));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, cam.w, cam.h);

  // Stars fade as dawn comes back.
  if (dawn < 0.9) {
    ctx.fillStyle = PAPER;
    for (const s of decor.stars) {
      const tw = 0.35 + 0.65 * Math.abs(Math.sin(g.t * 0.7 + s.tw));
      ctx.globalAlpha = (1 - dawn) * 0.55 * tw;
      ctx.beginPath();
      ctx.arc(s.x * cam.w, s.y * cam.h, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Bold ink patches drifting under the surface.
  for (const p of decor.ink) {
    if (!visible(cam, p.x, p.y, p.r)) continue;
    const [sx, sy] = toScreen(cam, p.x, p.y);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(p.rot);
    ctx.scale(1, 0.45);
    ctx.fillStyle = dawn > 0.5 ? '#5e3a52' : '#08122e';
    ctx.globalAlpha = p.alpha * (1 - dawn * 0.4);
    ctx.beginPath();
    ctx.arc(0, 0, p.r * cam.scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  // Sparse turquoise ripple strokes.
  ctx.strokeStyle = TURQ;
  ctx.lineCap = 'round';
  for (const r of decor.ripples) {
    if (!visible(cam, r.x, r.y, 90)) continue;
    const [sx, sy] = toScreen(cam, r.x, r.y);
    const sway = Math.sin(g.t * 0.9 + r.phase) * 5;
    ctx.globalAlpha = r.alpha * (1 - dawn * 0.35);
    ctx.lineWidth = Math.max(1, 2.2 * cam.scale);
    ctx.beginPath();
    ctx.moveTo(sx - (r.len / 2) * cam.scale, sy + sway * cam.scale);
    ctx.quadraticCurveTo(sx, sy - 6 * cam.scale + sway * cam.scale,
      sx + (r.len / 2) * cam.scale, sy + sway * cam.scale);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Rocks: dark silhouettes with a paper rim on the lit side.
  for (const rock of decor.rocks) {
    if (!visible(cam, rock.x, rock.y, 70)) continue;
    const [sx, sy] = toScreen(cam, rock.x, rock.y);
    const r = rock.r * cam.scale;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(rock.rot);
    ctx.fillStyle = mixColor('#1b2c5e', '#6e4a5a', dawn);
    ctx.beginPath();
    ctx.moveTo(-r, r * 0.5);
    ctx.lineTo(-r * 0.4, -r * 0.8);
    ctx.lineTo(r * 0.5, -r * 0.55);
    ctx.lineTo(r, r * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(243,234,210,0.35)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-r * 0.4, -r * 0.8);
    ctx.lineTo(r * 0.5, -r * 0.55);
    ctx.stroke();
    ctx.restore();
  }

  // World edge: a pale chart line with corner marks.
  const [x0, y0] = toScreen(cam, 0, 0);
  const [x1, y1] = toScreen(cam, WORLD.w, WORLD.h);
  ctx.strokeStyle = 'rgba(243,234,210,0.28)';
  ctx.lineWidth = 2;
  ctx.setLineDash([14, 10]);
  ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
  ctx.setLineDash([]);
}

// The ivory koi glides a slow ellipse through the opening waters; the
// eclipsed sun rides on its brow until the dawn lifts it free.
function drawKoi(ctx, g, cam) {
  // At rest the koi lies beneath the skiff, head north, the eclipsed sun
  // on its brow; it then glides a slow circle around the First Bell.
  const a = -g.t * 0.045;
  const cx = 1600 + Math.cos(a) * 300;
  const cy = 1750 + Math.sin(a) * 300;
  if (!visible(cam, cx, cy, 560)) return;
  const heading = a - Math.PI / 2;
  const [sx, sy] = toScreen(cam, cx, cy);
  const s = cam.scale;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(heading);
  ctx.scale(s * 0.54, s * 0.54);
  ctx.globalAlpha = 0.88;

  // Tail, waving.
  const wave = Math.sin(g.t * 1.7) * 26;
  ctx.fillStyle = 'rgba(243,234,210,0.75)';
  ctx.beginPath();
  ctx.moveTo(-235, 0);
  ctx.quadraticCurveTo(-330, -95 + wave, -385, -150 + wave * 1.6);
  ctx.quadraticCurveTo(-330, -10 + wave, -385, 150 + wave * 1.6);
  ctx.quadraticCurveTo(-330, 95 + wave, -235, 0);
  ctx.fill();

  // Body: one long ivory silhouette.
  const bodyGrad = ctx.createLinearGradient(0, -120, 0, 120);
  bodyGrad.addColorStop(0, '#f7efdb');
  bodyGrad.addColorStop(0.6, '#e9dcbc');
  bodyGrad.addColorStop(1, '#cbb98f');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(300, 0);
  ctx.bezierCurveTo(190, -118, -60, -128, -245, -34);
  ctx.bezierCurveTo(-285, -12, -285, 12, -245, 34);
  ctx.bezierCurveTo(-60, 128, 190, 118, 300, 0);
  ctx.fill();

  // Coral patches, woodblock-flat.
  ctx.fillStyle = 'rgba(216,64,42,0.78)';
  for (const [px, py, pr] of [[120, -52, 52], [-30, 46, 64], [-150, -30, 42], [215, 38, 30]]) {
    ctx.beginPath();
    ctx.ellipse(px, py, pr, pr * 0.62, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  // Scale arcs along the spine.
  ctx.strokeStyle = 'rgba(120,95,55,0.35)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 7; i++) {
    const px = 150 - i * 52;
    ctx.beginPath();
    ctx.arc(px, 0, 62 - Math.abs(i - 2) * 7, -1.15, 1.15);
    ctx.stroke();
  }
  // Fins.
  ctx.fillStyle = 'rgba(255,138,112,0.8)';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(150, side * 78);
    ctx.quadraticCurveTo(60, side * 175, -10, side * 168);
    ctx.quadraticCurveTo(70, side * 105, 150, side * 78);
    ctx.fill();
  }
  // Eye.
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(228, -42, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PAPER;
  ctx.beginPath();
  ctx.arc(232, -46, 4.5, 0, Math.PI * 2);
  ctx.fill();
  // Whiskers.
  ctx.strokeStyle = 'rgba(243,234,210,0.9)';
  ctx.lineWidth = 4;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(292, side * 16);
    ctx.quadraticCurveTo(345, side * 44, 372, side * 30 + Math.sin(g.t * 2 + side) * 7);
    ctx.stroke();
  }
  ctx.restore();

  // The sun on its brow: gold disc, dark eclipse sliding off at dawn.
  const sunX = cx + Math.cos(heading) * 215 - Math.sin(heading) * 40;
  const sunY = cy + Math.sin(heading) * 215 + Math.cos(heading) * 40 - g.dawn * 300;
  const [ux, uy] = toScreen(cam, sunX, sunY);
  const R = 74 * cam.scale * (1 + g.dawn * 0.35);
  const glow = ctx.createRadialGradient(ux, uy, R * 0.2, ux, uy, R * 3.1);
  glow.addColorStop(0, `rgba(255,224,138,${0.34 + g.dawn * 0.4})`);
  glow.addColorStop(1, 'rgba(255,224,138,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(ux, uy, R * 3.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.arc(ux, uy, R, 0, Math.PI * 2);
  ctx.fill();
  if (g.dawn < 1) {
    ctx.fillStyle = mixColor('#16265c', '#7a5a8c', g.dawn);
    ctx.beginPath();
    ctx.arc(ux + (0.34 + g.dawn * 1.5) * R, uy - g.dawn * 0.5 * R, R * 0.92, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawLandmark(ctx, g, cam, lm, decor) {
  if (!visible(cam, lm.x, lm.y, lm.r + 160)) return;
  const [sx, sy] = toScreen(cam, lm.x, lm.y);
  const s = cam.scale;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.scale(s, s);
  const silhouette = mixColor('#0a1430', '#4a2f45', g.dawn);

  if (lm.kind === 'gate') {
    // Broken vermilion torii-style gate, one pillar snapped.
    ctx.fillStyle = VERMILION;
    ctx.fillRect(-118, -96, 256, 20);
    ctx.fillRect(-96, -52, 212, 13);
    ctx.fillRect(-92, -96, 20, 196);
    ctx.fillRect(72, -96, 20, 118);
    ctx.save();
    ctx.translate(82, 22);
    ctx.rotate(0.5);
    ctx.fillRect(-10, 0, 20, 74);
    ctx.restore();
    ctx.fillStyle = 'rgba(243,234,210,0.85)';
    ctx.fillRect(-118, -96, 256, 5);
  } else if (lm.kind === 'lighthouse') {
    ctx.fillStyle = silhouette;
    ctx.beginPath();
    ctx.moveTo(-95, 95); ctx.lineTo(-30, 30); ctx.lineTo(55, 38); ctx.lineTo(100, 95);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = PAPER;
    ctx.beginPath();
    ctx.moveTo(-22, 42); ctx.lineTo(-13, -105); ctx.lineTo(15, -105); ctx.lineTo(24, 42);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = VERMILION;
    ctx.fillRect(-18, -52, 38, 24);
    ctx.fillRect(-15, 2, 34, 22);
    ctx.fillStyle = INK;
    ctx.fillRect(-17, -128, 36, 24);
    const beam = 0.35 + 0.3 * Math.sin(g.t * 0.8);
    const bg = ctx.createRadialGradient(1, -116, 4, 1, -116, 190);
    bg.addColorStop(0, `rgba(255,224,138,${beam})`);
    bg.addColorStop(1, 'rgba(255,224,138,0)');
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.arc(1, -116, 190, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = GOLD_BRIGHT;
    ctx.beginPath(); ctx.arc(1, -116, 9, 0, Math.PI * 2); ctx.fill();
  } else if (lm.kind === 'pagoda') {
    ctx.fillStyle = silhouette;
    for (let i = 0; i < 4; i++) {
      const wdt = 150 - i * 28;
      const y = 78 - i * 52;
      ctx.beginPath();
      ctx.moveTo(-wdt / 2 - 22, y);
      ctx.quadraticCurveTo(0, y - 34, wdt / 2 + 22, y);
      ctx.lineTo(wdt / 2, y + 14);
      ctx.lineTo(-wdt / 2, y + 14);
      ctx.closePath(); ctx.fill();
      ctx.fillRect(-wdt / 2 + 14, y + 12, wdt - 28, 30);
    }
    ctx.fillRect(-3, -168, 6, 42);
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.arc(0, -176, 8, 0, Math.PI * 2); ctx.fill();
  } else if (lm.kind === 'arch') {
    ctx.strokeStyle = 'rgba(243,234,210,0.92)';
    ctx.lineWidth = 17;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 96, 128, Math.PI * 1.04, Math.PI * 1.96);
    ctx.stroke();
    ctx.lineWidth = 8;
    for (let i = 0; i < 6; i++) {
      const a = Math.PI * (1.14 + i * 0.145);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 128, 96 + Math.sin(a) * 128);
      ctx.lineTo(Math.cos(a) * 92, 96 + Math.sin(a) * 92 + 26);
      ctx.stroke();
    }
  } else if (lm.kind === 'islet') {
    ctx.fillStyle = mixColor('#14304a', '#5e4250', g.dawn);
    ctx.beginPath();
    ctx.ellipse(0, 34, lm.r * 0.92, lm.r * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(87,200,180,0.5)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 38, lm.r * 1.02, lm.r * 0.46, 0, 0.15, Math.PI - 0.15);
    ctx.stroke();
    // Pines: trunk plus layered ink canopy discs.
    const pines = [[-52, 6, 1], [8, -16, 1.25], [58, 10, 0.85]];
    for (const [px, py, ps] of pines) {
      ctx.strokeStyle = '#3a2a20';
      ctx.lineWidth = 7 * ps;
      ctx.beginPath();
      ctx.moveTo(px, py + 34 * ps);
      ctx.quadraticCurveTo(px + 8 * ps, py, px + 16 * ps, py - 30 * ps);
      ctx.stroke();
      ctx.fillStyle = mixColor('#17503f', '#4a5a3a', g.dawn);
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.ellipse(px + 16 * ps + (i - 1) * 20 * ps, py - (34 + i * 17) * ps,
          (44 - i * 9) * ps, (17 - i * 2.5) * ps, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (lm.kind === 'reeds' || lm.kind === 'reef') {
    // Shallow tint under the tufts (tufts drawn from decor below).
    ctx.fillStyle = lm.kind === 'reeds' ? 'rgba(46,125,105,0.20)' : 'rgba(216,120,90,0.16)';
    ctx.beginPath();
    ctx.ellipse(0, 0, lm.r, lm.r * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Name label, chart-style.
  ctx.font = `600 ${Math.max(11, 15 * cam.scale)}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(243,234,210,0.78)';
  const labelY = lm.kind === 'gate'
    ? sy - (lm.r * 0.78 + 18) * cam.scale
    : sy + (lm.r * 0.72 + 26) * cam.scale;
  worldLabel(ctx, lm.name.toUpperCase(), sx, labelY);
}

function drawTufts(ctx, g, cam, decor) {
  ctx.lineCap = 'round';
  for (const t of decor.tufts) {
    if (!visible(cam, t.x, t.y, 80)) continue;
    const [sx, sy] = toScreen(cam, t.x, t.y);
    const sway = Math.sin(g.t * 1.3 + t.x * 0.01) * 4;
    if (t.reef) {
      ctx.strokeStyle = 'rgba(255,138,112,0.75)';
      ctx.lineWidth = Math.max(1.4, 3.4 * cam.scale);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + t.lean * 18 * cam.scale, sy - t.h * 0.55 * cam.scale);
      ctx.moveTo(sx + t.lean * 9 * cam.scale, sy - t.h * 0.3 * cam.scale);
      ctx.lineTo(sx + (t.lean * 18 + 12) * cam.scale, sy - t.h * 0.62 * cam.scale);
      ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(87,200,150,0.8)';
      ctx.lineWidth = Math.max(1.2, 2.6 * cam.scale);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(sx + t.lean * 14 * cam.scale, sy - t.h * 0.6 * cam.scale,
        sx + (t.lean * 26 + sway) * cam.scale, sy - t.h * cam.scale);
      ctx.stroke();
    }
  }
}

function drawBell(ctx, g, cam, bell) {
  if (!visible(cam, bell.x, bell.y, 340)) return;
  const [sx, sy] = toScreen(cam, bell.x, bell.y);
  const s = cam.scale;
  const pulse = 0.5 + 0.5 * Math.sin(g.t * 2.1 + bell.x * 0.01);

  if (!bell.lit) {
    // Sonar rings so an unlit bell reads from far off.
    for (let i = 0; i < 2; i++) {
      const ph = ((g.t * 0.34 + i * 0.5 + bell.y * 0.001) % 1);
      ctx.strokeStyle = `rgba(242,193,78,${(1 - ph) * 0.4})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(sx, sy, (34 + ph * 88) * s, (24 + ph * 62) * s, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  ctx.save();
  ctx.translate(sx, sy);
  ctx.scale(s, s);

  if (bell.bloom > 0) {
    // Giant lily: eight coral petals unfolding, gold heart.
    const open = easeOut(bell.bloom);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      ctx.save();
      ctx.rotate(a);
      const len = 128 * open;
      const petalGrad = ctx.createLinearGradient(0, 0, len, 0);
      petalGrad.addColorStop(0, '#ffd9c9');
      petalGrad.addColorStop(0.55, CORAL);
      petalGrad.addColorStop(1, '#e85d75');
      ctx.fillStyle = petalGrad;
      ctx.beginPath();
      ctx.moveTo(8, 0);
      ctx.quadraticCurveTo(len * 0.55, -34 * open, len, 0);
      ctx.quadraticCurveTo(len * 0.55, 34 * open, 8, 0);
      ctx.fill();
      ctx.restore();
    }
    // Lily pad leaves beneath.
    ctx.fillStyle = 'rgba(35,110,84,0.85)';
    for (const a of [0.7, 2.6, 4.4]) {
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * 92 * open, Math.sin(a) * 66 * open, 52 * open, 34 * open, a, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // The bell itself, half-sunk, gold.
  const bob = Math.sin(g.t * 1.4 + bell.x) * 3;
  ctx.translate(0, bob);
  const bellGrad = ctx.createLinearGradient(-34, -46, 34, 30);
  bellGrad.addColorStop(0, bell.lit ? GOLD_BRIGHT : '#e8b64c');
  bellGrad.addColorStop(0.55, GOLD);
  bellGrad.addColorStop(1, '#b97e1e');
  ctx.fillStyle = bellGrad;
  ctx.beginPath();
  ctx.moveTo(-13, -48);
  ctx.quadraticCurveTo(-30, -20, -33, 14);
  ctx.lineTo(-40, 30);
  ctx.lineTo(40, 30);
  ctx.lineTo(33, 14);
  ctx.quadraticCurveTo(30, -20, 13, -48);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,58,10,0.65)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-36, 16); ctx.lineTo(36, 16); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, -54, 10, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#8a5c12';
  ctx.beginPath(); ctx.arc(0, 38, 8, 0, Math.PI * 2); ctx.fill();
  if (!bell.lit) {
    ctx.fillStyle = `rgba(255,240,190,${0.35 + pulse * 0.45})`;
    ctx.beginPath(); ctx.arc(-13, -26, 7, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  ctx.font = `600 ${Math.max(10, 13.5 * s)}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = bell.lit ? 'rgba(255,224,138,0.95)' : 'rgba(243,234,210,0.82)';
  worldLabel(ctx, bell.name, sx, sy + 74 * s);
}

function drawGuides(ctx, g, cam) {
  const s = cam.scale;
  // Opening guide: dotted circle around the first bell until it blooms.
  const first = g.bells[0];
  if (!first.lit) {
    const [sx, sy] = toScreen(cam, first.x, first.y);
    ctx.strokeStyle = 'rgba(255,224,138,0.85)';
    ctx.lineWidth = 3;
    ctx.setLineDash([2, 13]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(sx, sy, 122 * s, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    // Arrowhead showing the turn direction.
    const a = -0.6;
    const ax = sx + Math.cos(a) * 122 * s;
    const ay = sy + Math.sin(a) * 122 * s;
    ctx.fillStyle = GOLD_BRIGHT;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(a - Math.PI / 2 + Math.PI);
    ctx.beginPath();
    ctx.moveTo(0, -13); ctx.lineTo(9, 9); ctx.lineTo(-9, 9);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  } else if (g.hintStage === 1) {
    // After the first bloom, a faint oval links the twins: catch two.
    const a = g.bells[1], b = g.bells[2];
    if (!a.lit && !b.lit) {
      const [mx, my] = toScreen(cam, (a.x + b.x) / 2, (a.y + b.y) / 2);
      ctx.strokeStyle = 'rgba(255,224,138,0.4)';
      ctx.lineWidth = 2.6;
      ctx.setLineDash([3, 12]);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.ellipse(mx, my, 330 * s, 150 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = `italic 600 ${Math.max(12, 16 * s)}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,224,138,0.9)';
      worldLabel(ctx, 'one long loop can catch both twins', mx, my - 168 * s);
    }
  }
}

function drawWake(ctx, g, cam) {
  if (g.wake.length < 2) return;
  const s = cam.scale;
  // Foam underlay, then the luminous gold line, brighter where fresh.
  for (const [width, style] of [[9, 'rgba(243,234,210,0.20)'], [4.6, null]]) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 1; i < g.wake.length; i++) {
      const p0 = g.wake[i - 1], p1 = g.wake[i];
      const age = g.t - p1.t;
      const fade = Math.max(0, 1 - age / 9.5);
      if (fade <= 0) continue;
      const [x0, y0] = toScreen(cam, p0.x, p0.y);
      const [x1, y1] = toScreen(cam, p1.x, p1.y);
      ctx.strokeStyle = style || `rgba(242,193,78,${0.25 + fade * 0.75})`;
      ctx.lineWidth = width * s * (0.5 + fade * 0.7);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
  }
}

function drawBoat(ctx, g, cam) {
  const [sx, sy] = toScreen(cam, g.boat.x, g.boat.y);
  const s = cam.scale;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(g.boat.heading);
  ctx.scale(s, s);
  const bob = Math.sin(g.t * 2.2) * 1.6;
  ctx.translate(0, bob);
  ctx.rotate(g.boat.heel * 0.06);

  // Hull shadow and hull.
  ctx.fillStyle = 'rgba(4,10,28,0.45)';
  ctx.beginPath();
  ctx.ellipse(2, 12, 52, 17, 0, 0, Math.PI * 2);
  ctx.fill();
  const hullGrad = ctx.createLinearGradient(0, -16, 0, 16);
  hullGrad.addColorStop(0, '#7a4630');
  hullGrad.addColorStop(0.5, '#5c3220');
  hullGrad.addColorStop(1, '#40220f');
  ctx.fillStyle = hullGrad;
  ctx.beginPath();
  ctx.moveTo(54, 0);
  ctx.quadraticCurveTo(28, -17, -34, -14);
  ctx.quadraticCurveTo(-50, -8, -50, 0);
  ctx.quadraticCurveTo(-50, 8, -34, 14);
  ctx.quadraticCurveTo(28, 17, 54, 0);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(54, 0);
  ctx.quadraticCurveTo(28, -17, -34, -14);
  ctx.stroke();
  // Deck planks.
  ctx.strokeStyle = 'rgba(243,234,210,0.28)';
  ctx.lineWidth = 2;
  for (const px of [-28, -8, 14, 32]) {
    ctx.beginPath();
    ctx.moveTo(px, -11);
    ctx.lineTo(px, 11);
    ctx.stroke();
  }

  // Scarlet sail seen from above: a triangle from mast to stern quarter,
  // bellied sideways by the wind and swinging with the heel.
  const lean = g.boat.heel * 22;
  const sailGrad = ctx.createLinearGradient(18, -26, -36, 26);
  sailGrad.addColorStop(0, '#f0603c');
  sailGrad.addColorStop(0.6, VERMILION);
  sailGrad.addColorStop(1, '#a82c18');
  ctx.fillStyle = sailGrad;
  ctx.beginPath();
  ctx.moveTo(24, 0);                                    // mast head, toward the bow
  ctx.quadraticCurveTo(-4, -42 - lean, -46, -10 - lean); // curved leech
  ctx.quadraticCurveTo(-18, 12 - lean * 0.4, 24, 0);     // foot back to the mast
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,20,8,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(24, 0);
  ctx.quadraticCurveTo(-4, -42 - lean, -46, -10 - lean);
  ctx.stroke();
  // Gold sun disc printed on the sail.
  ctx.fillStyle = GOLD_BRIGHT;
  ctx.beginPath();
  ctx.arc(-9, -12 - lean * 0.55, 11, 0, Math.PI * 2);
  ctx.fill();
  // Mast dot and a gold pennant streaming astern.
  ctx.fillStyle = '#2e1c10';
  ctx.beginPath();
  ctx.arc(20, 0, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = GOLD;
  const flutter = Math.sin(g.t * 9) * 4;
  ctx.beginPath();
  ctx.moveTo(20, 0);
  ctx.lineTo(-14, -13 - lean * 0.5 + flutter);
  ctx.lineTo(-8, -2 - lean * 0.4);
  ctx.closePath();
  ctx.fill();

  // The sailor: a small figure at the tiller, lantern at the stern.
  ctx.fillStyle = '#274b73';
  ctx.beginPath();
  ctx.ellipse(-38, 7, 8, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f0c8a0';
  ctx.beginPath(); ctx.arc(-38, 3, 6.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e8d9a8';
  ctx.beginPath();
  ctx.ellipse(-38, 2, 11, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  const lampGlow = ctx.createRadialGradient(-46, 0, 2, -46, 0, 42);
  lampGlow.addColorStop(0, 'rgba(255,224,138,0.75)');
  lampGlow.addColorStop(1, 'rgba(255,224,138,0)');
  ctx.fillStyle = lampGlow;
  ctx.beginPath(); ctx.arc(-46, 0, 42, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = GOLD_BRIGHT;
  ctx.beginPath(); ctx.arc(-46, 0, 4.5, 0, Math.PI * 2); ctx.fill();

  ctx.restore();
}

function drawParticles(ctx, cam, particles) {
  for (const p of particles) {
    const [sx, sy] = toScreen(cam, p.x, p.y);
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(sx, sy, p.r * cam.scale, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(10,18,44,0.88)';
  ctx.strokeStyle = 'rgba(242,193,78,0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12);
  ctx.fill();
  ctx.stroke();
}

function petalIcon(ctx, x, y, lit, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = lit ? CORAL : 'rgba(243,234,210,0.16)';
  ctx.strokeStyle = lit ? '#ffd9c9' : 'rgba(243,234,210,0.5)';
  ctx.lineWidth = 1.6;
  for (const a of [-0.62, 0, 0.62]) {
    ctx.save();
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(0, 9);
    ctx.quadraticCurveTo(-11, -5, 0, -19);
    ctx.quadraticCurveTo(11, -5, 0, 9);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function fmtTime(t) {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function drawMinimap(ctx, g, w, h) {
  const mw = Math.min(248, w * 0.34);
  const mh = mw * (WORLD.h / WORLD.w);
  const x = w - mw - 16;
  const y = h - mh - 16;
  panel(ctx, x - 8, y - 26, mw + 16, mh + 36);
  ctx.font = '700 11px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = GOLD_BRIGHT;
  ctx.fillText('CHART OF THE ECLIPSED SEA', x, y - 11);
  const px = (wx) => x + (wx / WORLD.w) * mw;
  const py = (wy) => y + (wy / WORLD.h) * mh;
  ctx.fillStyle = mixColor('#16265c', '#8a5a6a', g.dawn);
  ctx.fillRect(x, y, mw, mh);
  // Suggested route.
  ctx.strokeStyle = 'rgba(255,224,138,0.55)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ROUTE.forEach((id, i) => {
    const b = bellById(id);
    if (i === 0) ctx.moveTo(px(b.x), py(b.y));
    else ctx.lineTo(px(b.x), py(b.y));
  });
  ctx.stroke();
  ctx.setLineDash([]);
  // Landmarks.
  ctx.fillStyle = 'rgba(243,234,210,0.75)';
  for (const lm of LANDMARKS) {
    ctx.beginPath();
    ctx.arc(px(lm.x), py(lm.y), 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  // Bells.
  for (const b of g.bells) {
    ctx.fillStyle = b.lit ? CORAL : GOLD;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(px(b.x), py(b.y), b.lit ? 5 : 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  // The skiff, as a vermilion arrow.
  ctx.save();
  ctx.translate(px(g.boat.x), py(g.boat.y));
  ctx.rotate(g.boat.heading);
  ctx.fillStyle = VERMILION;
  ctx.strokeStyle = PAPER;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(9, 0); ctx.lineTo(-6, -5); ctx.lineTo(-3, 0); ctx.lineTo(-6, 5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  return { x, y, mw, mh };
}

function drawHud(ctx, g, ui) {
  const { w, h } = ui;
  const lit = litCount(g);

  // Title + petals, top-left.
  panel(ctx, 16, 16, 308, 92);
  ctx.textAlign = 'left';
  ctx.fillStyle = GOLD_BRIGHT;
  ctx.font = '700 27px Georgia, serif';
  ctx.fillText('GOLDWAKE', 32, 50);
  ctx.fillStyle = 'rgba(243,234,210,0.88)';
  ctx.font = '600 13.5px Georgia, serif';
  ctx.fillText(`Bloom ${BLOOMS_TO_WIN} bells to bring back the sun`, 32, 72);
  for (let i = 0; i < BLOOMS_TO_WIN; i++) {
    petalIcon(ctx, 46 + i * 40, 94, i < lit, 0.82);
  }
  ctx.fillStyle = 'rgba(243,234,210,0.75)';
  ctx.font = '600 11.5px Georgia, serif';
  ctx.fillText(`petals ${Math.min(lit, BLOOMS_TO_WIN)}/${BLOOMS_TO_WIN} · bells ${lit}/6`, 178, 99);

  // Score / time / difficulty, top-right.
  panel(ctx, w - 216, 16, 200, 92);
  ctx.textAlign = 'right';
  ctx.fillStyle = GOLD_BRIGHT;
  ctx.font = '700 24px Georgia, serif';
  ctx.fillText(String(g.score), w - 32, 48);
  ctx.fillStyle = 'rgba(243,234,210,0.88)';
  ctx.font = '600 13px Georgia, serif';
  ctx.fillText(`time ${fmtTime(g.t)} · ${g.diff.label}`, w - 32, 70);
  ctx.fillStyle = 'rgba(243,234,210,0.66)';
  ctx.font = '600 12px Georgia, serif';
  const best = g.won ? 'dawn restored' : ui.best ? `best ${ui.best}` : 'no dawn yet';
  ctx.fillText(`${best}${ui.muted ? ' · muted' : ''}`, w - 32, 90);

  // Compass ribbon, top-centre.
  const cw = Math.min(340, w * 0.34);
  const cx = w / 2;
  if (w > 760) {
    panel(ctx, cx - cw / 2, 16, cw, 40);
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const headingDeg = ((g.boat.heading * 180 / Math.PI) + 90 + 360) % 360;
    ctx.textAlign = 'center';
    ctx.font = '700 14px Georgia, serif';
    for (let i = 0; i < 8; i++) {
      let rel = i * 45 - headingDeg;
      while (rel > 180) rel -= 360;
      while (rel < -180) rel += 360;
      if (Math.abs(rel) > 78) continue;
      const x = cx + (rel / 90) * (cw / 2 - 18);
      ctx.fillStyle = i % 2 === 0 ? GOLD_BRIGHT : 'rgba(243,234,210,0.6)';
      ctx.fillText(dirs[i], x, 42);
    }
    ctx.fillStyle = VERMILION;
    ctx.beginPath();
    ctx.moveTo(cx, 20); ctx.lineTo(cx - 6, 30); ctx.lineTo(cx + 6, 30);
    ctx.closePath(); ctx.fill();
  }

  // Objective / message banner.
  let banner = '';
  if (!g.started) banner = 'Hold ← to circle the First Bell';
  else if (g.t < g.messageUntil) banner = g.message;
  else if (!g.won) {
    const near = nearestUnlit(g);
    banner = near
      ? `Next: ${near.bell.name} · ${Math.round(near.dist / 46)} hulls away`
      : '';
  } else banner = 'Dawn restored — keep sailing for the remaining bells';
  if (banner) {
    ctx.font = 'italic 600 19px Georgia, serif';
    const tw = ctx.measureText(banner).width + 44;
    panel(ctx, cx - tw / 2, 68, tw, 40);
    ctx.textAlign = 'center';
    ctx.fillStyle = PAPER;
    ctx.fillText(banner, cx, 95);
  }

  // Difficulty chips before the first input (also keys 1/2/3).
  if (!g.started) {
    const labels = DIFFICULTIES.map((d, i) => `${i + 1} ${d.label}`);
    ctx.font = '700 14px Georgia, serif';
    let x = cx - 168;
    ui.chips = [];
    labels.forEach((label, i) => {
      const chipW = 104;
      const active = i === g.diffIndex;
      ctx.fillStyle = active ? 'rgba(216,64,42,0.88)' : 'rgba(10,18,44,0.72)';
      ctx.strokeStyle = 'rgba(242,193,78,0.7)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(x, h - 118, chipW, 36, 18);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = PAPER;
      ctx.textAlign = 'center';
      ctx.fillText(label, x + chipW / 2, h - 95);
      ui.chips.push({ x, y: h - 118, w: chipW, h: 36, index: i });
      x += chipW + 12;
    });
  } else {
    ui.chips = [];
  }

  // Controls, bottom-left.
  panel(ctx, 16, h - 86, 352, 70);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(243,234,210,0.92)';
  ctx.font = '600 13.5px Georgia, serif';
  ctx.fillText('Hold ← → or A/D — steer in a circle', 32, h - 58);
  ctx.fillText('Release — sail straight · Shift — catch wind', 32, h - 38);
  ctx.fillStyle = 'rgba(243,234,210,0.62)';
  ctx.font = '600 12px Georgia, serif';
  ctx.fillText('Touch halves · P pause · H help · M mute · R restart', 32, h - 20);

  drawMinimap(ctx, g, w, h);

  // Edge arrow to the nearest unlit bell when it is off-screen.
  const near = nearestUnlit(g);
  if (near && g.started) {
    const cam = ui.cam;
    const [bx, by] = toScreen(cam, near.bell.x, near.bell.y);
    if (bx < 30 || bx > w - 30 || by < 30 || by > h - 30) {
      const ang = Math.atan2(by - h / 2, bx - w / 2);
      const ex = Math.max(52, Math.min(w - 52, bx));
      const ey = Math.max(140, Math.min(h - 120, by));
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(ang);
      ctx.fillStyle = GOLD;
      ctx.beginPath();
      ctx.moveTo(18, 0); ctx.lineTo(-8, -11); ctx.lineTo(-2, 0); ctx.lineTo(-8, 11);
      ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.font = '700 12px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = GOLD_BRIGHT;
      worldLabel(ctx, near.bell.name, ex, ey + 30);
    }
  }
}

function drawOverlay(ctx, g, ui) {
  const { w, h } = ui;
  if (ui.help || ui.paused) {
    ctx.fillStyle = 'rgba(6,12,32,0.66)';
    ctx.fillRect(0, 0, w, h);
    const pw = Math.min(560, w - 40);
    const ph = 380;
    const x = (w - pw) / 2, y = (h - ph) / 2;
    panel(ctx, x, y, pw, ph);
    ctx.textAlign = 'center';
    ctx.fillStyle = GOLD_BRIGHT;
    ctx.font = '700 30px Georgia, serif';
    ctx.fillText(ui.paused && !ui.help ? 'Becalmed — paused' : 'How to sail GOLDWAKE', w / 2, y + 52);
    ctx.fillStyle = PAPER;
    ctx.font = '600 16.5px Georgia, serif';
    const lines = [
      'The sun is eclipsed on the great koi’s brow.',
      'Six bells sleep under one open sea.',
      '',
      'Hold ← or → (or either half of the screen)',
      'to turn the skiff in a circle. Release to sail straight.',
      'Close your golden wake around a bell and it blooms',
      'into a giant lily. One long loop can catch two bells.',
      '',
      `Bloom any ${BLOOMS_TO_WIN} of the 6 bells to restore dawn.`,
      'Explore in any order — follow the chart, the compass,',
      'or the gold arrow. Shift catches extra wind.',
      '',
      ui.paused ? 'Press P to sail on · R to restart' : 'Press H or P to sail on',
    ];
    lines.forEach((line, i) => ctx.fillText(line, w / 2, y + 92 + i * 22));
    return;
  }

  if (g.won && ui.showDawnCard) {
    const pw = Math.min(520, w - 40);
    const ph = 252;
    const x = (w - pw) / 2, y = Math.max(120, h * 0.2);
    panel(ctx, x, y, pw, ph);
    ctx.textAlign = 'center';
    ctx.fillStyle = GOLD_BRIGHT;
    ctx.font = '700 40px Georgia, serif';
    ctx.fillText('Dawn restored', w / 2, y + 62);
    for (let i = 0; i < BLOOMS_TO_WIN; i++) {
      petalIcon(ctx, w / 2 - 60 + i * 40, y + 102, true, 1);
    }
    ctx.fillStyle = PAPER;
    ctx.font = '600 17px Georgia, serif';
    ctx.fillText(
      `${litCount(g)} of 6 bells · ${fmtTime(g.wonAt ?? g.t)} · score ${g.score} · grade ${grade(g)}`,
      w / 2, y + 148);
    ctx.fillStyle = 'rgba(243,234,210,0.8)';
    ctx.font = '600 15px Georgia, serif';
    ctx.fillText(g.doubles ? `Double catches: ${g.doubles} — the twins remember you.` : 'Tip: one long oval loop can catch both twin bells.', w / 2, y + 178);
    ctx.fillStyle = GOLD_BRIGHT;
    ctx.font = '700 17px Georgia, serif';
    ctx.fillText('Keep sailing for the rest · R or tap Replay', w / 2, y + 216);
    ui.replayBtn = { x: w / 2 - 70, y: y + ph - 8, w: 140, h: 40 };
    ctx.fillStyle = 'rgba(216,64,42,0.92)';
    ctx.strokeStyle = 'rgba(255,224,138,0.8)';
    ctx.beginPath();
    ctx.roundRect(ui.replayBtn.x, ui.replayBtn.y, ui.replayBtn.w, ui.replayBtn.h, 20);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = PAPER;
    ctx.fillText('Replay', w / 2, ui.replayBtn.y + 27);
  } else {
    ui.replayBtn = null;
  }
}

export function draw(ctx, g, decor, particles, ui) {
  const cam = cameraFor(g, ui.w, ui.h);
  ui.cam = cam;
  hudRects = computeHudRects(ctx, g, ui);
  drawSea(ctx, g, decor, cam);
  drawKoi(ctx, g, cam);
  for (const lm of LANDMARKS) drawLandmark(ctx, g, cam, lm, decor);
  drawTufts(ctx, g, cam, decor);
  drawGuides(ctx, g, cam);
  for (const bell of g.bells) drawBell(ctx, g, cam, bell);
  drawWake(ctx, g, cam);
  drawBoat(ctx, g, cam);
  drawParticles(ctx, cam, particles);

  // Vignette to seat the chart panels.
  const vg = ctx.createRadialGradient(ui.w / 2, ui.h / 2, Math.min(ui.w, ui.h) * 0.42,
    ui.w / 2, ui.h / 2, Math.max(ui.w, ui.h) * 0.78);
  vg.addColorStop(0, 'rgba(4,8,24,0)');
  vg.addColorStop(1, `rgba(4,8,24,${0.42 - g.dawn * 0.2})`);
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, ui.w, ui.h);

  drawHud(ctx, g, ui);
  drawOverlay(ctx, g, ui);
}
