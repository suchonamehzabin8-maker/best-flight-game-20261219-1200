// Dawn Courier — pseudo-3D canvas renderer. A chase camera sits behind the
// mail plane; every island, ring, cloud and runway light is projected from
// world metres into screen space, then painted far-to-near. All art is vector
// shapes drawn here — no images, no fonts, no libraries.

export const W = 1280, H = 720;
const DEG = Math.PI / 180;

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

// Camera + projection for one frame. Roll tilts the whole world a little so
// banking reads in the horizon, not just in the plane sprite.
export function makeCam(G) {
  const p = G.plane;
  const h = p.hdg * DEG, sinH = Math.sin(h), cosH = Math.cos(h);
  const cam = {
    x: p.x - sinH * 58, y: p.y - cosH * 58, alt: p.alt + 15,
    sinH, cosH, F: H * 0.92,
    horizon: H * 0.44 - p.pitch * H * 0.16,
    roll: -p.bank * 0.34,
  };
  cam.project = (x, y, alt) => {
    const dx = x - cam.x, dy = y - cam.y;
    const fwd = dx * sinH + dy * cosH;
    if (fwd < 10) return null;
    const right = dx * cosH - dy * sinH;
    let sx = W / 2 + (right / fwd) * cam.F;
    let sy = cam.horizon + ((cam.alt - alt) / fwd) * cam.F;
    const cx = W / 2, cy = H * 0.46;
    const cosR = Math.cos(cam.roll), sinR = Math.sin(cam.roll);
    const rx = sx - cx, ry = sy - cy;
    sx = cx + rx * cosR - ry * sinR;
    sy = cy + rx * sinR + ry * cosR;
    return { x: sx, y: sy, fwd, s: cam.F / fwd };
  };
  return cam;
}

const PALETTES = {
  dawn: {
    sky: ['#2b3a6e', '#6a5a9e', '#c96f7d', '#f2a65e', '#ffd98a'],
    sea: ['#c97e63', '#7d6a9b', '#3c4a7d', '#27355f'],
    far: '#57497e', mid: '#3f4a75',
    sand: '#e8c48a', grass: '#4d7a52', grassHi: '#6f9e5e', rock: '#5d5a72', rockHi: '#8a7f96',
    cloud: 'rgba(255,214,190,', cloudShade: 'rgba(150,120,170,',
    sun: '#ffe9b0', sunGlow: 'rgba(255,180,90,',
  },
  day: {
    sky: ['#2e6bb8', '#5f9fd8', '#a8d2ee', '#d8eef7', '#eef8fb'],
    sea: ['#bfe3ef', '#5fa8c8', '#2f7bab', '#1f5d8a'],
    far: '#7fa6c4', mid: '#5d8aab',
    sand: '#eed49b', grass: '#4c8a4f', grassHi: '#74b264', rock: '#6d6a72', rockHi: '#9a95a0',
    cloud: 'rgba(255,255,255,', cloudShade: 'rgba(170,195,220,',
    sun: '#fffbe8', sunGlow: 'rgba(255,246,200,',
  },
  storm: {
    sky: ['#232a38', '#39424f', '#55606b', '#707a80', '#8b9296'],
    sea: ['#7d8a90', '#4d5c63', '#33424a', '#232f38'],
    far: '#3d4652', mid: '#333d47',
    sand: '#a99a7d', grass: '#3d5c44', grassHi: '#52755a', rock: '#4a4c55', rockHi: '#6b6e78',
    cloud: 'rgba(120,128,140,', cloudShade: 'rgba(70,78,92,',
    sun: '#cfd4d6', sunGlow: 'rgba(190,198,200,',
  },
};

function ridge(ctx, G, baseY, amp, color, seed, parallax) {
  const rnd = mulberry(seed);
  const off = (G.plane.hdg * parallax) % 260;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-40, baseY + 4);
  for (let x = -40; x <= W + 40; x += 65) {
    const peak = amp * (0.35 + rnd() * 0.85);
    ctx.lineTo(x - off + 32, baseY - peak);
    ctx.lineTo(x - off + 65, baseY - amp * rnd() * 0.3);
  }
  ctx.lineTo(W + 40, baseY + 4);
  ctx.closePath(); ctx.fill();
}

function drawSky(ctx, G, cam) {
  const pal = PALETTES[G.weather];
  const g = ctx.createLinearGradient(0, -60, 0, cam.horizon + 90);
  pal.sky.forEach((c, i) => g.addColorStop(i / (pal.sky.length - 1), c));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  if (G.weather === 'dawn') {
    const rnd = mulberry(41);
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 90; i++) {
      const x = rnd() * W, y = rnd() * cam.horizon * 0.55;
      ctx.globalAlpha = 0.55 * (1 - y / (cam.horizon * 0.6)) * (0.5 + rnd() * 0.5);
      ctx.fillRect(x, y, 1.6, 1.6);
    }
    ctx.globalAlpha = 1;
  }

  const sunAz = G.weather === 'storm' ? 95 : 78;
  let rel = ((sunAz - G.plane.hdg + 540) % 360) - 180;
  const sunX = W / 2 + Math.tan(rel * DEG) * cam.F;
  const sunY = cam.horizon - (G.weather === 'day' ? 235 : 62);
  G.sunScreen = { x: sunX, y: sunY, rel };
  if (Math.abs(rel) < 80) {
    const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, G.weather === 'storm' ? 150 : 330);
    glow.addColorStop(0, pal.sunGlow + '0.85)');
    glow.addColorStop(0.25, pal.sunGlow + '0.38)');
    glow.addColorStop(1, pal.sunGlow + '0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 360, sunY - 360, 720, 720);
    ctx.fillStyle = pal.sun;
    ctx.beginPath(); ctx.arc(sunX, sunY, G.weather === 'storm' ? 20 : 30, 0, 7); ctx.fill();
  }

  ridge(ctx, G, cam.horizon + 3, 74, pal.far, 7, 2.2);
  ridge(ctx, G, cam.horizon + 6, 44, pal.mid, 13, 4.2);
}

function drawSea(ctx, G, cam) {
  const pal = PALETTES[G.weather];
  const g = ctx.createLinearGradient(0, cam.horizon, 0, H);
  pal.sea.forEach((c, i) => g.addColorStop(i / (pal.sea.length - 1), c));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-80, cam.horizon - 2);
  ctx.lineTo(W + 80, cam.horizon - 2);
  ctx.lineTo(W + 80, H + 80); ctx.lineTo(-80, H + 80);
  ctx.closePath(); ctx.fill();

  const p = G.plane, step = 340, range = 5200;
  const gx0 = Math.round((p.x - range) / step), gx1 = Math.round((p.x + range) / step);
  const gy0 = Math.round((p.y - range) / step), gy1 = Math.round((p.y + range) / step);
  ctx.fillStyle = G.weather === 'storm' ? 'rgba(210,225,230,0.5)' : 'rgba(255,240,215,0.55)';
  for (let gx = gx0; gx <= gx1; gx++) {
    for (let gy = gy0; gy <= gy1; gy++) {
      const hsh = Math.sin(gx * 127.1 + gy * 311.7) * 43758.5453;
      const jx = (hsh - Math.floor(hsh)) * step, jy = ((hsh * 7.3) % 1) * step;
      const pt = cam.project(gx * step + jx, gy * step + jy, 0);
      if (!pt || pt.x < -30 || pt.x > W + 30 || pt.y < cam.horizon || pt.y > H + 20) continue;
      const wdt = clamp(pt.s * 26, 1, 30);
      ctx.globalAlpha = clamp(1.15 - pt.fwd / 5200, 0.08, 0.8);
      ctx.fillRect(pt.x - wdt / 2, pt.y, wdt, Math.max(1, pt.s * 1.6));
    }
  }
  ctx.globalAlpha = 1;

  if (G.sunScreen && Math.abs(G.sunScreen.rel) < 65 && G.weather !== 'storm') {
    const rnd = mulberry(99 + Math.floor(G.t * 3));
    ctx.fillStyle = '#ffd98a';
    for (let i = 0; i < 130; i++) {
      const y = cam.horizon + 12 + Math.pow(rnd(), 1.6) * (H - cam.horizon - 90);
      const spread = 26 + (y - cam.horizon) * 0.55;
      const x = G.sunScreen.x + (rnd() * 2 - 1) * spread;
      ctx.globalAlpha = 0.10 + rnd() * 0.5;
      ctx.fillRect(x, y, 3 + rnd() * (y - cam.horizon) * 0.06, 1.8);
    }
    ctx.globalAlpha = 1;
  }
}

function drawIsland(ctx, G, cam, isl) {
  const pal = PALETTES[G.weather];
  const base = cam.project(isl.x, isl.y, 0);
  if (!base) return;
  const rx = isl.r * base.s;
  if (rx < 2 || base.x < -rx - 60 || base.x > W + rx + 60) return;
  const ry = rx * 0.26;
  const apex = cam.project(isl.x, isl.y, isl.h);
  const fog = clamp(base.fwd / 9000, 0, 0.72);

  ctx.globalAlpha = 0.5;
  ctx.fillStyle = G.weather === 'storm' ? '#5d6e72' : '#8fd0c2';
  ctx.beginPath(); ctx.ellipse(base.x, base.y, rx * 1.14, ry * 1.14, 0, 0, 7); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = pal.sand;
  ctx.beginPath(); ctx.ellipse(base.x, base.y, rx, ry, 0, 0, 7); ctx.fill();
  ctx.fillStyle = pal.grass;
  ctx.beginPath(); ctx.ellipse(base.x, base.y - ry * 0.10, rx * 0.88, ry * 0.86, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(20,40,26,0.15)'; ctx.lineWidth = Math.max(1, rx * 0.012);
  for (const k of [0.68, 0.44]) {
    ctx.beginPath(); ctx.ellipse(base.x, base.y - ry * 0.10 - ry * (1 - k) * 0.35, rx * 0.88 * k, ry * 0.86 * k, 0, 0, 7); ctx.stroke();
  }

  if (isl.h > 26 && apex) {
    const shoulderY = base.y - ry * 0.35;
    ctx.fillStyle = pal.rock;
    ctx.beginPath();
    ctx.moveTo(base.x - rx * 0.72, shoulderY);
    ctx.quadraticCurveTo(base.x - rx * 0.28, apex.y + (shoulderY - apex.y) * 0.4, apex.x, apex.y);
    ctx.lineTo(base.x + rx * 0.10, shoulderY);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = pal.grassHi;
    ctx.beginPath();
    ctx.moveTo(apex.x, apex.y);
    ctx.quadraticCurveTo(base.x + rx * 0.34, apex.y + (shoulderY - apex.y) * 0.45, base.x + rx * 0.74, shoulderY);
    ctx.lineTo(base.x + rx * 0.10, shoulderY);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = pal.rockHi;
    ctx.beginPath();
    ctx.moveTo(apex.x, apex.y);
    ctx.lineTo(base.x + rx * 0.16, apex.y + (shoulderY - apex.y) * 0.34);
    ctx.lineTo(base.x - rx * 0.13, apex.y + (shoulderY - apex.y) * 0.30);
    ctx.closePath(); ctx.fill();
  }

  if (rx > 26) {
    for (const tr of isl.trees) {
      const pt = cam.project(isl.x + tr.dx * isl.r, isl.y + tr.dy * isl.r, tr.alt);
      if (!pt) continue;
      const s = clamp(pt.s * 9, 1.5, 15);
      ctx.fillStyle = G.weather === 'storm' ? '#2e4a36' : '#35663e';
      ctx.beginPath(); ctx.arc(pt.x, pt.y - s * 0.6, s * 0.62, 0, 7); ctx.fill();
      ctx.fillRect(pt.x - s * 0.08, pt.y - s * 0.6, s * 0.16, s * 0.6);
    }
    for (const hs of isl.houses) {
      const pt = cam.project(isl.x + hs.dx * isl.r, isl.y + hs.dy * isl.r, 4);
      if (!pt) continue;
      const s = clamp(pt.s * 11, 2, 20);
      ctx.fillStyle = '#f4ead8';
      ctx.fillRect(pt.x - s / 2, pt.y - s * 0.55, s, s * 0.55);
      ctx.fillStyle = '#b8452f';
      ctx.beginPath();
      ctx.moveTo(pt.x - s * 0.62, pt.y - s * 0.55);
      ctx.lineTo(pt.x, pt.y - s * 1.05);
      ctx.lineTo(pt.x + s * 0.62, pt.y - s * 0.55);
      ctx.closePath(); ctx.fill();
    }
  }

  if (isl.lighthouse) {
    const pt = cam.project(isl.x + isl.r * 0.55, isl.y - isl.r * 0.2, isl.h * 0.35);
    if (pt) {
      const s = clamp(pt.s * 46, 4, 90);
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = i % 2 ? '#f2ede2' : '#c23b2a';
        const wdt = s * (0.30 - i * 0.035);
        ctx.fillRect(pt.x - wdt / 2, pt.y - s * (i + 1) / 4, wdt, s / 4 + 1);
      }
      ctx.fillStyle = '#2c2f3a';
      ctx.fillRect(pt.x - s * 0.13, pt.y - s * 1.14, s * 0.26, s * 0.15);
      if (G.weather !== 'day') {
        const beamA = G.t * 0.7 + isl.x;
        const grd = ctx.createRadialGradient(pt.x, pt.y - s * 1.06, 1, pt.x, pt.y - s * 1.06, s * 1.5);
        grd.addColorStop(0, 'rgba(255,240,180,0.85)');
        grd.addColorStop(1, 'rgba(255,240,180,0)');
        ctx.fillStyle = grd;
        ctx.beginPath(); ctx.arc(pt.x, pt.y - s * 1.06, s * 1.5, 0, 7); ctx.fill();
        ctx.save();
        ctx.translate(pt.x, pt.y - s * 1.06);
        ctx.rotate(Math.sin(beamA) * 0.5);
        ctx.fillStyle = 'rgba(255,244,190,0.16)';
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(s * 4.4, -s * 0.5); ctx.lineTo(s * 4.4, s * 0.5); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }
  }

  if (fog > 0.03) {
    ctx.fillStyle = G.weather === 'storm' ? `rgba(120,130,138,${fog})` : `rgba(246,190,150,${fog * 0.8})`;
    ctx.beginPath(); ctx.ellipse(base.x, (base.y + (apex ? apex.y : base.y)) / 2, rx * 1.05, Math.max(ry, (base.y - (apex ? apex.y : base.y)) / 2 + ry * 0.5), 0, 0, 7); ctx.fill();
  }
}

function drawCloud(ctx, G, cam, cl) {
  const pt = cam.project(cl.x, cl.y, cl.alt);
  if (!pt) return;
  const r = cl.r * pt.s;
  if (r < 4 || pt.x < -r * 2 || pt.x > W + r * 2 || pt.y < -r * 2 || pt.y > H + r) return;
  const pal = PALETTES[G.weather];
  const alpha = clamp(1.25 - pt.fwd / 9000, 0.12, 0.92);
  for (const [ox, oy, rr, shade] of cl.puffs) {
    ctx.fillStyle = (shade ? pal.cloudShade : pal.cloud) + (alpha * (shade ? 0.75 : 0.95)) + ')';
    ctx.beginPath();
    ctx.ellipse(pt.x + ox * r, pt.y + oy * r * 0.42, rr * r, rr * r * 0.46, 0, 0, 7);
    ctx.fill();
  }
}

function drawRing(ctx, G, cam, ring, isNext) {
  const pt = cam.project(ring.x, ring.y, ring.alt);
  if (!pt) return;
  const r = 57 * pt.s;
  if (r < 3 || pt.x < -r - 80 || pt.x > W + r + 80 || pt.y < -r - 80 || pt.y > H + r + 80) return;
  let rel = Math.abs(((ring.hdg - G.plane.hdg + 540) % 360) - 180);
  const squash = clamp(Math.abs(Math.cos(rel * DEG)), 0.18, 1);
  const pulse = isNext ? 1 + Math.sin(G.t * 4.2) * 0.045 : 1;

  if (isNext) {
    const grd = ctx.createLinearGradient(0, pt.y - r * 3.4, 0, pt.y + r * 1.6);
    grd.addColorStop(0, 'rgba(255,205,80,0)');
    grd.addColorStop(0.55, 'rgba(255,205,80,0.20)');
    grd.addColorStop(1, 'rgba(255,205,80,0)');
    ctx.fillStyle = grd;
    ctx.fillRect(pt.x - r * 0.32, pt.y - r * 3.4, r * 0.64, r * 5);
  }
  ctx.save();
  ctx.translate(pt.x, pt.y);
  ctx.scale(squash * pulse, pulse);
  ctx.lineWidth = clamp(r * 0.10, 2, 15);
  ctx.strokeStyle = ring.done ? 'rgba(140,220,160,0.35)' : (isNext ? '#ffd24d' : 'rgba(255,190,80,0.75)');
  ctx.shadowColor = 'rgba(255,180,40,0.9)';
  ctx.shadowBlur = isNext ? 26 : 10;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.lineWidth = clamp(r * 0.035, 1, 5);
  ctx.strokeStyle = 'rgba(255,250,225,0.95)';
  ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.stroke();
  if (!ring.done && r > 16) {
    ctx.fillStyle = isNext ? '#ffe9a0' : 'rgba(255,220,150,0.8)';
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + G.t * (isNext ? 0.9 : 0.25);
      const cxp = Math.cos(a) * r, cyp = Math.sin(a) * r;
      ctx.save(); ctx.translate(cxp, cyp); ctx.rotate(a + Math.PI / 2);
      const s = r * 0.13;
      ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s * 0.8, s); ctx.lineTo(-s * 0.8, s); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }
  ctx.restore();
}

function drawRunway(ctx, G, cam) {
  const rw = G.runway;
  const h = rw.hdg * DEG;
  const fx = Math.sin(h), fy = Math.cos(h), rxv = Math.cos(h), ryv = -Math.sin(h);
  const corner = (along, side) => cam.project(
    rw.x + fx * along + rxv * side, rw.y + fy * along + ryv * side, rw.alt);
  const c1 = corner(-rw.len / 2, -rw.wid / 2), c2 = corner(-rw.len / 2, rw.wid / 2);
  const c3 = corner(rw.len / 2, rw.wid / 2), c4 = corner(rw.len / 2, -rw.wid / 2);
  if (!c1 || !c2 || !c3 || !c4) return;

  const apron = [corner(-rw.len / 2 - 90, -rw.wid * 1.5), corner(-rw.len / 2 - 90, rw.wid * 1.5),
                 corner(rw.len / 2 + 90, rw.wid * 1.5), corner(rw.len / 2 + 90, -rw.wid * 1.5)];
  if (apron.every(Boolean)) {
    ctx.fillStyle = G.weather === 'storm' ? '#41573f' : '#5d8a52';
    ctx.beginPath();
    apron.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#262a33';
  ctx.beginPath();
  [c1, c2, c3, c4].forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(240,240,235,0.95)';
  ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.moveTo(c1.x, c1.y); ctx.lineTo(c4.x, c4.y);
  ctx.moveTo(c2.x, c2.y); ctx.lineTo(c3.x, c3.y); ctx.stroke();

  for (let i = 0; i < 9; i++) {
    const a = -rw.len / 2 + 70 + i * (rw.len - 140) / 8;
    const p1 = corner(a, 0), p2 = corner(a + 46, 0);
    if (!p1 || !p2) continue;
    ctx.strokeStyle = 'rgba(255,255,250,0.92)';
    ctx.lineWidth = clamp(p1.s * 3.2, 1, 9);
    ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
  }
  for (const end of [-1, 1]) {
    for (let i = -2; i <= 2; i++) {
      const p1 = corner(end * (rw.len / 2 - 26), i * rw.wid * 0.17);
      const p2 = corner(end * (rw.len / 2 - 96), i * rw.wid * 0.17);
      if (!p1 || !p2) continue;
      ctx.strokeStyle = 'rgba(255,255,250,0.95)';
      ctx.lineWidth = clamp(p1.s * 4.4, 1, 12);
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
    }
  }
  const lit = G.weather !== 'day';
  for (let i = 0; i <= 10; i++) {
    const a = -rw.len / 2 + i * rw.len / 10;
    for (const side of [-1, 1]) {
      const pt = corner(a, side * (rw.wid / 2 + 7));
      if (!pt) continue;
      const r = clamp(pt.s * 5.2, 1.8, 9);
      ctx.fillStyle = i === 0 || i === 10 ? '#57ff8a' : '#ffd76a';
      if (lit) { ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 12; }
      ctx.beginPath(); ctx.arc(pt.x, pt.y, r, 0, 7); ctx.fill();
      ctx.shadowBlur = 0;
    }
  }
  if (lit) {
    for (let i = 1; i <= 6; i++) {
      const pt = corner(-rw.len / 2 - i * 95, 0);
      if (!pt) continue;
      const on = Math.floor(G.t * 5 - i) % 6 === 0;
      ctx.fillStyle = on ? '#ffffff' : 'rgba(255,255,255,0.35)';
      if (on) { ctx.shadowColor = '#fff'; ctx.shadowBlur = 16; }
      ctx.beginPath(); ctx.arc(pt.x, pt.y, clamp(pt.s * 4, 1.5, 8), 0, 7); ctx.fill();
      ctx.shadowBlur = 0;
    }
  }
  const hut = corner(60, rw.wid * 1.15);
  if (hut && hut.s > 0.02) {
    const s = clamp(hut.s * 60, 3, 70);
    ctx.fillStyle = '#e9dfc9'; ctx.fillRect(hut.x - s * 0.8, hut.y - s * 0.42, s * 1.6, s * 0.42);
    ctx.fillStyle = '#a63d2c';
    ctx.beginPath(); ctx.moveTo(hut.x - s * 0.95, hut.y - s * 0.42); ctx.lineTo(hut.x, hut.y - s * 0.78); ctx.lineTo(hut.x + s * 0.95, hut.y - s * 0.42); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd76a';
    for (let i = 0; i < 4; i++) ctx.fillRect(hut.x - s * 0.6 + i * s * 0.36, hut.y - s * 0.32, s * 0.18, s * 0.18);
  }
  const sock = corner(-rw.len / 2 + 130, rw.wid * 0.95);
  if (sock && sock.s > 0.02) {
    const s = clamp(sock.s * 42, 3, 54);
    ctx.strokeStyle = '#d8d8d8'; ctx.lineWidth = Math.max(1.5, s * 0.05);
    ctx.beginPath(); ctx.moveTo(sock.x, sock.y); ctx.lineTo(sock.x, sock.y - s); ctx.stroke();
    const wa = (G.wind.dir - G.plane.hdg) * DEG;
    const droop = clamp(1 - G.wind.spd / 26, 0.15, 0.85);
    const ex = sock.x + Math.sin(wa) * s * 0.85, ey = sock.y - s + droop * s * 0.5;
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = i % 2 ? '#f2ede2' : '#e8641e';
      ctx.lineWidth = s * (0.20 - i * 0.045);
      ctx.beginPath();
      ctx.moveTo(lerp(sock.x, ex, i / 3), lerp(sock.y - s, ey, i / 3));
      ctx.lineTo(lerp(sock.x, ex, (i + 1) / 3), lerp(sock.y - s, ey, (i + 1) / 3));
      ctx.stroke();
    }
  }
}

function drawTarget(ctx, G, cam, tg, isNext) {
  const pt = cam.project(tg.x, tg.y, tg.alt);
  if (!pt) return;
  const r = 62 * pt.s;
  if (r < 2 || pt.x < -r - 60 || pt.x > W + r + 60) return;
  if (isNext && !tg.done) {
    const grd = ctx.createLinearGradient(0, pt.y - r * 4.5, 0, pt.y);
    grd.addColorStop(0, 'rgba(255,120,90,0)');
    grd.addColorStop(1, 'rgba(255,120,90,0.28)');
    ctx.fillStyle = grd;
    ctx.fillRect(pt.x - r * 0.3, pt.y - r * 4.5, r * 0.6, r * 4.5);
  }
  const rings = tg.done ? ['#7fae7a', '#a8c8a2', '#7fae7a', '#e8f2e2'] : ['#d63a2a', '#f6efe2', '#d63a2a', '#f6efe2'];
  rings.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y, r * (1 - i * 0.24), r * 0.34 * (1 - i * 0.24), 0, 0, 7);
    ctx.fill();
  });
  const poleH = clamp(r * 0.9, 6, 90);
  ctx.strokeStyle = '#e8e4da'; ctx.lineWidth = clamp(pt.s * 2, 1, 4);
  ctx.beginPath(); ctx.moveTo(pt.x, pt.y); ctx.lineTo(pt.x, pt.y - poleH); ctx.stroke();
  const flap = Math.sin(G.t * 9 + tg.x) * poleH * 0.08;
  ctx.fillStyle = tg.done ? '#57b06a' : '#e8641e';
  ctx.beginPath();
  ctx.moveTo(pt.x, pt.y - poleH);
  ctx.quadraticCurveTo(pt.x + poleH * 0.34, pt.y - poleH + flap, pt.x + poleH * 0.62, pt.y - poleH * 0.88 + flap);
  ctx.quadraticCurveTo(pt.x + poleH * 0.3, pt.y - poleH * 0.78, pt.x, pt.y - poleH * 0.72);
  ctx.closePath(); ctx.fill();
}

function drawParcel(ctx, G, cam, pc) {
  const pt = cam.project(pc.x, pc.y, pc.alt);
  if (!pt) return;
  const s = clamp(pt.s * 15, 2, 42);
  if (pc.chute) {
    ctx.fillStyle = '#e8641e';
    ctx.beginPath(); ctx.arc(pt.x, pt.y - s * 1.5, s * 1.25, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f6efe2';
    ctx.beginPath(); ctx.arc(pt.x, pt.y - s * 1.5, s * 0.62, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(40,36,30,0.8)'; ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(pt.x - s * 1.2, pt.y - s * 1.5); ctx.lineTo(pt.x - s * 0.4, pt.y - s * 0.4);
    ctx.moveTo(pt.x + s * 1.2, pt.y - s * 1.5); ctx.lineTo(pt.x + s * 0.4, pt.y - s * 0.4);
    ctx.stroke();
  }
  ctx.fillStyle = '#b07a3f';
  ctx.fillRect(pt.x - s * 0.55, pt.y - s * 0.4, s * 1.1, s * 0.8);
  ctx.strokeStyle = '#7a5226'; ctx.lineWidth = Math.max(1, s * 0.08);
  ctx.strokeRect(pt.x - s * 0.55, pt.y - s * 0.4, s * 1.1, s * 0.8);
  ctx.beginPath(); ctx.moveTo(pt.x, pt.y - s * 0.4); ctx.lineTo(pt.x, pt.y + s * 0.4); ctx.stroke();
}

function drawBirds(ctx, G, cam) {
  ctx.strokeStyle = G.weather === 'storm' ? 'rgba(30,34,40,0.8)' : 'rgba(43,38,66,0.85)';
  ctx.lineWidth = 2.2; ctx.lineCap = 'round';
  for (const b of G.birds) {
    const pt = cam.project(b.x, b.y, b.alt);
    if (!pt || pt.fwd > 2600) continue;
    const s = clamp(pt.s * 7, 2, 20);
    const flap = Math.sin(G.t * 7 + b.phase) * s * 0.55;
    ctx.beginPath();
    ctx.moveTo(pt.x - s, pt.y - flap);
    ctx.quadraticCurveTo(pt.x - s * 0.3, pt.y + s * 0.18, pt.x, pt.y);
    ctx.quadraticCurveTo(pt.x + s * 0.3, pt.y + s * 0.18, pt.x + s, pt.y - flap);
    ctx.stroke();
  }
}

function drawParticles(ctx, G, cam) {
  for (const pt of G.particles) {
    const pr = cam.project(pt.x, pt.y, pt.alt);
    if (!pr) continue;
    const r = clamp(pr.s * pt.size, 0.8, 26);
    ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1) * 0.85;
    ctx.fillStyle = pt.color;
    ctx.beginPath(); ctx.arc(pr.x, pr.y, r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawRain(ctx, G) {
  if (G.weather !== 'storm') return;
  const rnd = mulberry(7 + Math.floor(G.t * 24));
  ctx.strokeStyle = 'rgba(200,218,230,0.42)';
  ctx.lineWidth = 1.4;
  const slant = -14 - G.plane.bank * 22 + Math.sin(G.t * 1.7) * 7;
  ctx.beginPath();
  for (let i = 0; i < 240; i++) {
    const x = rnd() * (W + 120) - 60, y = rnd() * H;
    const len = 15 + rnd() * 26;
    ctx.moveTo(x, y);
    ctx.lineTo(x + slant * len / 26, y + len);
  }
  ctx.stroke();
  if (G.lightning > 0) {
    ctx.fillStyle = `rgba(230,238,255,${G.lightning * 0.38})`;
    ctx.fillRect(0, 0, W, H);
  }
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  vg.addColorStop(0, 'rgba(10,14,20,0)');
  vg.addColorStop(1, 'rgba(10,14,20,0.42)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
}

// ---- The mail plane, chase view -------------------------------------------
// Cream-and-red high-wing monoplane seen from behind-above: banking rotates
// the whole airframe, ailerons deflect against the turn, the prop is a
// translucent blur disc peeking over the nose, nav lights blink.
function drawPlane(ctx, G) {
  const p = G.plane;
  const cx = W / 2 + p.bank * 26;
  const cy = H * 0.655 - p.pitch * 30 + Math.sin(G.t * 2.1) * 2.2;
  const S = 1.0;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(p.bank * 0.52);
  ctx.scale(S, S);

  const cream = '#f3e9d2', creamShade = '#d9c8a4', red = '#c23b2a', redDark = '#96301f', ink = '#2c2f3a';

  // Soft shadow blob is drawn on the ground in drawScene; here the airframe.
  // Tailplane + fin (nearest the camera).
  ctx.fillStyle = red;
  ctx.beginPath();  // horizontal stabiliser
  ctx.moveTo(-92, 96); ctx.lineTo(-30, 82); ctx.lineTo(30, 82); ctx.lineTo(92, 96);
  ctx.lineTo(84, 112); ctx.lineTo(-84, 112); ctx.closePath(); ctx.fill();
  ctx.fillStyle = cream;
  ctx.beginPath();  // vertical fin
  ctx.moveTo(-7, 108); ctx.lineTo(-6, 34); ctx.quadraticCurveTo(0, 24, 8, 34);
  ctx.lineTo(9, 108); ctx.closePath(); ctx.fill();
  ctx.fillStyle = red;
  ctx.beginPath();
  ctx.moveTo(-7, 62); ctx.lineTo(-6, 34); ctx.quadraticCurveTo(0, 24, 8, 34); ctx.lineTo(8, 62);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 15px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText('✉', 1, 56);

  // Wings with dihedral; tips rise/fall with bank for extra read.
  const dihedral = 14 + Math.abs(p.bank) * 10;
  for (const side of [-1, 1]) {
    const tipX = side * 252, tipY = -6 - dihedral;
    const grad = ctx.createLinearGradient(0, -30, 0, 26);
    grad.addColorStop(0, cream); grad.addColorStop(1, creamShade);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(side * 26, -34);
    ctx.lineTo(tipX, tipY - 12);
    ctx.quadraticCurveTo(side * 264, tipY, tipX, tipY + 14);
    ctx.lineTo(side * 26, 22);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(90,70,40,0.35)'; ctx.lineWidth = 1.6; ctx.stroke();
    // Red tip band + aileron that deflects against the bank.
    ctx.fillStyle = red;
    ctx.beginPath();
    ctx.moveTo(side * 206, tipY - 8); ctx.lineTo(tipX, tipY - 12);
    ctx.quadraticCurveTo(side * 264, tipY, tipX, tipY + 14);
    ctx.lineTo(side * 206, tipY + 17); ctx.closePath(); ctx.fill();
    const ail = clamp(-p.bank * side, -1, 1) * 13;
    ctx.fillStyle = redDark;
    ctx.beginPath();
    ctx.moveTo(side * 128, 12); ctx.lineTo(side * 202, tipY + 16);
    ctx.lineTo(side * 202, tipY + 16 + ail); ctx.lineTo(side * 128, 12 + ail);
    ctx.closePath(); ctx.fill();
    // Wing strut down to the fuselage.
    ctx.strokeStyle = ink; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(side * 118, 2); ctx.lineTo(side * 30, 52); ctx.stroke();
    // Roundel.
    ctx.fillStyle = '#2e5f8a';
    ctx.beginPath(); ctx.ellipse(side * 158, tipY + 1, 21, 10, side * -0.05, 0, 7); ctx.fill();
    ctx.fillStyle = '#f6efe2';
    ctx.beginPath(); ctx.ellipse(side * 158, tipY + 1, 13, 6.2, side * -0.05, 0, 7); ctx.fill();
    ctx.fillStyle = red;
    ctx.beginPath(); ctx.ellipse(side * 158, tipY + 1, 6, 3, side * -0.05, 0, 7); ctx.fill();
  }
  ctx.fillStyle = 'rgba(70,52,30,0.75)';
  ctx.font = 'bold 19px Georgia, serif';
  ctx.save(); ctx.translate(-104, 8); ctx.rotate(0.045); ctx.fillText('POST', 0, 0); ctx.restore();
  ctx.save(); ctx.translate(104, 8); ctx.rotate(-0.045); ctx.fillText('MAIL', 0, 0); ctx.restore();

  // Fuselage: tapered body running away from camera to the nose.
  const body = ctx.createLinearGradient(-34, 0, 34, 0);
  body.addColorStop(0, creamShade); body.addColorStop(0.38, cream);
  body.addColorStop(0.62, '#fff6e0'); body.addColorStop(1, creamShade);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -118);
  ctx.quadraticCurveTo(30, -108, 34, -52);
  ctx.quadraticCurveTo(36, 6, 24, 62);
  ctx.quadraticCurveTo(15, 104, 0, 112);
  ctx.quadraticCurveTo(-15, 104, -24, 62);
  ctx.quadraticCurveTo(-36, 6, -34, -52);
  ctx.quadraticCurveTo(-30, -108, 0, -118);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(90,70,40,0.4)'; ctx.lineWidth = 1.6; ctx.stroke();
  // Cheatline stripe.
  ctx.fillStyle = red;
  ctx.beginPath();
  ctx.moveTo(-33, -18); ctx.quadraticCurveTo(0, -8, 33, -18);
  ctx.lineTo(31, 2); ctx.quadraticCurveTo(0, 12, -31, 2); ctx.closePath(); ctx.fill();

  // Canopy with dawn glint, pilot silhouette inside.
  const can = ctx.createLinearGradient(-20, -96, 20, -40);
  can.addColorStop(0, '#9fd4e8'); can.addColorStop(0.5, '#4d7fa8'); can.addColorStop(1, '#2c4a6e');
  ctx.fillStyle = can;
  ctx.beginPath(); ctx.ellipse(0, -66, 21, 34, 0, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(30,30,44,0.85)';
  ctx.beginPath(); ctx.arc(0, -56, 9.5, 0, 7); ctx.fill();          // head
  ctx.beginPath(); ctx.ellipse(0, -38, 13, 10, 0, Math.PI, 0); ctx.fill(); // shoulders
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-13, -88); ctx.quadraticCurveTo(-16, -66, -11, -48); ctx.stroke();
  ctx.strokeStyle = ink; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.ellipse(0, -66, 21, 34, 0, 0, 7); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-21, -66); ctx.lineTo(21, -66); ctx.stroke();

  // Engine cowling + spinning prop blur over the nose.
  ctx.fillStyle = redDark;
  ctx.beginPath(); ctx.ellipse(0, -112, 25, 15, 0, 0, 7); ctx.fill();
  ctx.fillStyle = red;
  ctx.beginPath(); ctx.ellipse(0, -116, 22, 12, 0, 0, 7); ctx.fill();
  const blur = 0.16 + p.thr * 0.20;
  ctx.save();
  ctx.translate(0, -120);
  ctx.fillStyle = `rgba(40,36,34,${blur})`;
  ctx.beginPath(); ctx.ellipse(0, 0, 86, 13, 0, 0, 7); ctx.fill();
  const pa = G.t * (26 + p.thr * 40);
  ctx.fillStyle = `rgba(30,26,24,${0.35 + p.thr * 0.3})`;
  for (const off of [0, Math.PI]) {
    ctx.save(); ctx.rotate(Math.sin(pa + off) * 0.10);
    const dir = Math.cos(pa + off) >= 0 ? 1 : -1;
    ctx.beginPath(); ctx.ellipse(dir * 46, 0, 44, 5.5, 0, 0, 7); ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = '#e8dcc0';
  ctx.beginPath(); ctx.arc(0, 0, 7, 0, 7); ctx.fill();
  ctx.restore();

  // Fixed gear with spats, always down on a mail plane.
  for (const side of [-1, 1]) {
    ctx.strokeStyle = ink; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(side * 24, 34); ctx.lineTo(side * 52, 74); ctx.stroke();
    ctx.fillStyle = red;
    ctx.beginPath(); ctx.ellipse(side * 56, 84, 13, 19, side * 0.12, 0, 7); ctx.fill();
    ctx.fillStyle = '#22242c';
    ctx.beginPath(); ctx.ellipse(side * 56, 96, 10, 8, 0, 0, 7); ctx.fill();
  }
  ctx.strokeStyle = ink; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(0, 104); ctx.lineTo(0, 122); ctx.stroke();
  ctx.fillStyle = '#22242c';
  ctx.beginPath(); ctx.arc(0, 126, 6.5, 0, 7); ctx.fill();

  // Parcel slung under the belly on the cargo sortie.
  if (G.mission === 1 && G.parcelsLeft > 0 && !p.crashed) {
    ctx.fillStyle = '#b07a3f';
    ctx.fillRect(-17, 40, 34, 26);
    ctx.strokeStyle = '#7a5226'; ctx.lineWidth = 2.4;
    ctx.strokeRect(-17, 40, 34, 26);
    ctx.beginPath(); ctx.moveTo(0, 40); ctx.lineTo(0, 66); ctx.moveTo(-17, 53); ctx.lineTo(17, 53); ctx.stroke();
    ctx.fillStyle = '#f6efe2'; ctx.fillRect(-8, 45, 16, 10);
    ctx.fillStyle = red; ctx.font = 'bold 8px Georgia, serif'; ctx.fillText('AIR', 0, 53);
  }

  // Nav lights: red left, green right, white tail strobe.
  const blink = (G.t * 1.4) % 1 < 0.12;
  const light = (x, y, color, on) => {
    if (!on) return;
    ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 18;
    ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
  };
  light(-258, -6 - dihedral, '#ff4a3a', true);
  light(258, -6 - dihedral, '#3aff7a', true);
  light(0, 112, '#ffffff', blink);

  // Exhaust puffs + wingtip vapour in hard turns.
  if (p.thr > 0.55 && !p.crashed) {
    ctx.fillStyle = 'rgba(235,230,225,0.30)';
    for (let i = 0; i < 3; i++) {
      const ph = (G.t * 3 + i / 3) % 1;
      ctx.globalAlpha = 0.30 * (1 - ph);
      ctx.beginPath(); ctx.arc(26 + ph * 16, -92 + ph * 66, 4 + ph * 11, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

function drawPlaneShadow(ctx, G, cam) {
  const p = G.plane;
  const ground = G.groundAt(p.x, p.y);
  const pt = cam.project(p.x, p.y, ground);
  if (!pt) return;
  const hgt = clamp(p.alt - ground, 0, 700);
  const r = clamp(pt.s * 15, 6, 120) * (1 + hgt / 900);
  ctx.fillStyle = `rgba(18,22,38,${clamp(0.42 - hgt / 1600, 0.05, 0.42)})`;
  ctx.beginPath(); ctx.ellipse(pt.x, pt.y, r * 1.9, r * 0.42, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(pt.x, pt.y, r * 0.4, r * 0.85, 0, 0, 7); ctx.fill();
}

// ---- HUD -------------------------------------------------------------------
function gauge(ctx, x, y, r, label, valueText, frac, ticks, danger) {
  ctx.save();
  ctx.translate(x, y);
  const bezel = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.2, 0, 0, r);
  bezel.addColorStop(0, '#4a4f63'); bezel.addColorStop(0.8, '#262a3a'); bezel.addColorStop(1, '#14161f');
  ctx.fillStyle = bezel;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
  ctx.fillStyle = '#10121c';
  ctx.beginPath(); ctx.arc(0, 0, r * 0.86, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,110,0.25)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.86, 0, 7); ctx.stroke();
  // Ticks + numerals, lit amber like a dawn cockpit.
  ctx.fillStyle = '#ffcf8f'; ctx.strokeStyle = '#ffcf8f';
  ctx.font = `bold ${Math.max(9, r * 0.24)}px Georgia, serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const tk of ticks) {
    const a = (-225 + tk.frac * 270) * DEG;
    const inner = tk.major ? r * 0.62 : r * 0.72;
    ctx.lineWidth = tk.major ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(Math.sin(a) * inner, -Math.cos(a) * inner);
    ctx.lineTo(Math.sin(a) * r * 0.80, -Math.cos(a) * r * 0.80);
    ctx.stroke();
    if (tk.text) ctx.fillText(tk.text, Math.sin(a) * r * 0.47, -Math.cos(a) * r * 0.47);
  }
  if (danger) {
    ctx.strokeStyle = '#ff5040'; ctx.lineWidth = r * 0.09;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.76, (-225 + danger[0] * 270 - 90) * DEG, (-225 + danger[1] * 270 - 90) * DEG);
    ctx.stroke();
  }
  const na = (-225 + clamp(frac, 0, 1) * 270) * DEG;
  ctx.strokeStyle = '#ffe9b0'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(255,190,90,0.8)'; ctx.shadowBlur = 7;
  ctx.beginPath();
  ctx.moveTo(-Math.sin(na) * r * 0.16, Math.cos(na) * r * 0.16);
  ctx.lineTo(Math.sin(na) * r * 0.74, -Math.cos(na) * r * 0.74);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#e8dcc0';
  ctx.beginPath(); ctx.arc(0, 0, r * 0.10, 0, 7); ctx.fill();
  ctx.fillStyle = '#9fb4d8';
  ctx.font = `bold ${Math.max(7.5, r * 0.17)}px Georgia, serif`;
  ctx.fillText(label, 0, r * 0.62);
  ctx.fillStyle = '#ffe9b0';
  ctx.font = `bold ${Math.max(11, r * 0.34)}px "Courier New", monospace`;
  ctx.fillText(valueText, 0, r * 1.16);
  ctx.restore();
}

function attitude(ctx, G, x, y, r) {
  const p = G.plane;
  ctx.save();
  ctx.translate(x, y);
  const bezel = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.2, 0, 0, r);
  bezel.addColorStop(0, '#4a4f63'); bezel.addColorStop(1, '#14161f');
  ctx.fillStyle = bezel;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(0, 0, r * 0.86, 0, 7); ctx.clip();
  ctx.rotate(-p.bank * 0.62);
  const pitchPx = p.pitch * r * 0.55;
  const sky = ctx.createLinearGradient(0, -r, 0, pitchPx);
  sky.addColorStop(0, '#3a6ea8'); sky.addColorStop(1, '#8fc3e8');
  ctx.fillStyle = sky; ctx.fillRect(-r, -r, r * 2, r + pitchPx);
  const gnd = ctx.createLinearGradient(0, pitchPx, 0, r);
  gnd.addColorStop(0, '#8a6a44'); gnd.addColorStop(1, '#5d4630');
  ctx.fillStyle = gnd; ctx.fillRect(-r, pitchPx, r * 2, r - pitchPx);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-r, pitchPx); ctx.lineTo(r, pitchPx); ctx.stroke();
  ctx.lineWidth = 1.4; ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  for (const d of [-0.45, -0.22, 0.22, 0.45]) {
    ctx.beginPath(); ctx.moveTo(-r * 0.30, pitchPx + d * r); ctx.lineTo(r * 0.30, pitchPx + d * r); ctx.stroke();
  }
  ctx.restore();
  ctx.save();
  ctx.translate(x, y);
  // Fixed aircraft symbol + bank pointer.
  ctx.strokeStyle = '#ffd24d'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(255,190,60,0.8)'; ctx.shadowBlur = 6;
  ctx.beginPath();
  ctx.moveTo(-r * 0.55, 0); ctx.lineTo(-r * 0.18, 0); ctx.lineTo(-r * 0.18, r * 0.14);
  ctx.moveTo(r * 0.55, 0); ctx.lineTo(r * 0.18, 0); ctx.lineTo(r * 0.18, r * 0.14);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffd24d';
  ctx.beginPath(); ctx.arc(0, 0, 3.6, 0, 7); ctx.fill();
  ctx.fillStyle = '#9fb4d8';
  ctx.font = `bold ${Math.max(8, r * 0.20)}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.fillText('ATTITUDE', 0, r * 0.62);
  ctx.restore();
}

function bar(ctx, x, y, w, h, frac, label, color, warn) {
  ctx.fillStyle = 'rgba(10,12,22,0.72)';
  ctx.beginPath(); ctx.roundRect(x - 3, y - 3, w + 6, h + 6, 6); ctx.fill();
  ctx.fillStyle = '#2a2f45';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 4); ctx.fill();
  ctx.fillStyle = warn && frac < 0.25 ? (Math.floor(performance.now() / 280) % 2 ? '#ff5040' : '#a02818') : color;
  if (frac > 0.005) { ctx.beginPath(); ctx.roundRect(x, y, w * clamp(frac, 0, 1), h, 4); ctx.fill(); }
  ctx.fillStyle = '#e8ecf6';
  ctx.font = 'bold 12px Georgia, serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(label, x + 2, y - 11);
  ctx.textAlign = 'right';
  ctx.fillText(Math.round(frac * 100) + '%', x + w - 2, y - 11);
}

function drawCompass(ctx, G) {
  const p = G.plane, cx = W / 2, y = 30, wdt = 430;
  ctx.fillStyle = 'rgba(10,12,22,0.62)';
  ctx.beginPath(); ctx.roundRect(cx - wdt / 2, y - 17, wdt, 38, 9); ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,110,0.35)'; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.roundRect(cx - wdt / 2 + 4, y - 15, wdt - 8, 34, 7); ctx.clip();
  const pxPerDeg = 3.4;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let d = -70; d <= 70; d += 5) {
    const hdg = ((Math.round(p.hdg / 5) * 5 + d) % 360 + 360) % 360;
    const x = cx + (hdg - p.hdg + ((p.hdg - hdg + 540) % 360) - 180 + (hdg - p.hdg)) * 0 + d * pxPerDeg - ((p.hdg % 5)) * pxPerDeg;
    ctx.strokeStyle = 'rgba(255,220,170,0.8)';
    ctx.lineWidth = hdg % 30 === 0 ? 2.2 : 1.1;
    ctx.beginPath(); ctx.moveTo(x, y - 13); ctx.lineTo(x, y - (hdg % 30 === 0 ? 3 : 7)); ctx.stroke();
    if (hdg % 30 === 0) {
      const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[hdg] || String(hdg / 10).padStart(2, '0');
      ctx.fillStyle = hdg % 90 === 0 ? '#ffd24d' : '#e8ecf6';
      ctx.font = `bold ${hdg % 90 === 0 ? 16 : 12}px Georgia, serif`;
      ctx.fillText(label, x, y + 8);
    }
  }
  ctx.restore();
  ctx.fillStyle = '#ffd24d';
  ctx.beginPath(); ctx.moveTo(cx - 7, y - 20); ctx.lineTo(cx + 7, y - 20); ctx.lineTo(cx, y - 11); ctx.closePath(); ctx.fill();
  ctx.font = 'bold 15px "Courier New", monospace'; ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9b0';
  ctx.fillText(String(Math.round(p.hdg) % 360).padStart(3, '0') + '°', cx, y + 33);
}

function drawMinimap(ctx, G) {
  const cx = W - 104, cy = 112, r = 86;
  const scale = r / 6500;
  ctx.save();
  ctx.fillStyle = 'rgba(16,26,48,0.78)';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy, r - 3, 0, 7); ctx.clip();
  const sea = ctx.createRadialGradient(cx, cy, 6, cx, cy, r);
  sea.addColorStop(0, 'rgba(52,86,130,0.9)'); sea.addColorStop(1, 'rgba(24,44,78,0.95)');
  ctx.fillStyle = sea; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  const px = (x) => cx + (x - G.plane.x) * scale;
  const py = (y) => cy - (y - G.plane.y) * scale;
  for (const isl of G.islands) {
    ctx.fillStyle = isl.h > 90 ? '#7d9a68' : '#5d8560';
    ctx.beginPath(); ctx.arc(px(isl.x), py(isl.y), Math.max(2.5, isl.r * scale), 0, 7); ctx.fill();
    ctx.fillStyle = '#e8c48a';
    ctx.beginPath(); ctx.arc(px(isl.x), py(isl.y), Math.max(1.2, isl.r * scale * 0.55), 0, 7); ctx.fill();
  }
  // Runway strip.
  const rw = G.runway, rh = rw.hdg * DEG;
  ctx.strokeStyle = '#e8ecf6'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(px(rw.x - Math.sin(rh) * rw.len / 2), py(rw.y - Math.cos(rh) * rw.len / 2));
  ctx.lineTo(px(rw.x + Math.sin(rh) * rw.len / 2), py(rw.y + Math.cos(rh) * rw.len / 2));
  ctx.stroke();
  for (const ring of G.rings) {
    if (ring.done) continue;
    ctx.strokeStyle = '#ffd24d'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(px(ring.x), py(ring.y), 5, 0, 7); ctx.stroke();
  }
  for (const tg of G.targets) {
    if (tg.done) continue;
    ctx.fillStyle = '#ff6a4a';
    ctx.beginPath(); ctx.arc(px(tg.x), py(tg.y), 4.4, 0, 7); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(px(tg.x), py(tg.y), 7.4, 0, 7); ctx.stroke();
  }
  // Objective line + plane marker.
  const obj = G.objective;
  if (obj) {
    ctx.strokeStyle = 'rgba(255,210,77,0.55)'; ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 5]);
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(px(obj.x), py(obj.y)); ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(G.plane.hdg * DEG);
  ctx.fillStyle = '#ffe9b0';
  ctx.shadowColor = 'rgba(255,200,80,0.9)'; ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.moveTo(0, -11); ctx.lineTo(3.4, 2); ctx.lineTo(11, 7); ctx.lineTo(3.4, 6);
  ctx.lineTo(3.4, 10); ctx.lineTo(-3.4, 10); ctx.lineTo(-3.4, 6); ctx.lineTo(-11, 7);
  ctx.lineTo(-3.4, 2); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,190,110,0.5)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.stroke();
  ctx.fillStyle = '#ffd24d';
  ctx.font = 'bold 14px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText('N', cx, cy - r + 16);
}

function panel(ctx, x, y, w, h, r = 14) {
  ctx.fillStyle = 'rgba(12,15,28,0.78)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,110,0.42)'; ctx.lineWidth = 1.6; ctx.stroke();
}

export function drawHUD(ctx, G) {
  const p = G.plane;
  drawCompass(ctx, G);
  drawMinimap(ctx, G);

  // Mission card, top-left.
  panel(ctx, 18, 16, 318, 104);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffd24d';
  ctx.font = 'bold 13px Georgia, serif';
  ctx.fillText(G.missionDef.kicker, 36, 42);
  ctx.fillStyle = '#f6efe2';
  ctx.font = 'bold 23px Georgia, serif';
  ctx.fillText(G.missionDef.name, 36, 68);
  ctx.fillStyle = '#c8d4ec';
  ctx.font = '15px Georgia, serif';
  ctx.fillText(G.objectiveText, 36, 92);
  ctx.fillStyle = '#ffe9b0';
  ctx.font = 'bold 15px "Courier New", monospace';
  const mm = Math.floor(G.time / 60), ss = Math.floor(G.time % 60);
  ctx.fillText(`SCORE ${G.score + G.totalScore}   ${mm}:${String(ss).padStart(2, '0')}`, 36, 112);

  // Wind readout under the chart.
  const wx = W - 104, wy = 232;
  panel(ctx, wx - 74, wy - 20, 148, 52, 10);
  ctx.save();
  ctx.translate(wx - 44, wy + 6);
  ctx.rotate((G.wind.dir - p.hdg + 180) * DEG);
  ctx.strokeStyle = '#8fd0ff'; ctx.fillStyle = '#8fd0ff'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, 13); ctx.lineTo(0, -13); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-6, -6); ctx.lineTo(0, -15); ctx.lineTo(6, -6); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#c8d4ec'; ctx.font = 'bold 11px Georgia, serif';
  ctx.fillText('WIND', wx - 22, wy - 2);
  ctx.fillStyle = '#f6efe2'; ctx.font = 'bold 16px "Courier New", monospace';
  ctx.fillText(`${String(Math.round(G.wind.dir)).padStart(3, '0')}° ${Math.round(G.wind.spd)}kt`, wx - 22, wy + 17);

  // Instrument panel along the bottom, lit like the real thing.
  const py = H - 118;
  const grad = ctx.createLinearGradient(0, py, 0, H);
  grad.addColorStop(0, 'rgba(24,27,44,0.88)');
  grad.addColorStop(0.12, 'rgba(16,18,32,0.94)');
  grad.addColorStop(1, 'rgba(10,11,20,0.97)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(120, H); ctx.lineTo(168, py + 14);
  ctx.quadraticCurveTo(W / 2, py - 26, W - 168, py + 14);
  ctx.lineTo(W - 120, H); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,110,0.45)'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(168, py + 14);
  ctx.quadraticCurveTo(W / 2, py - 26, W - 168, py + 14);
  ctx.stroke();
  // Panel screws.
  ctx.fillStyle = '#6a708c';
  for (const [sx, sy] of [[196, py + 26], [W - 196, py + 26], [238, H - 18], [W - 238, H - 18]]) {
    ctx.beginPath(); ctx.arc(sx, sy, 4, 0, 7); ctx.fill();
  }

  const gy = H - 62, gr = 47;
  const asiTicks = [];
  for (let v = 0; v <= 180; v += 10) asiTicks.push({ frac: v / 180, major: v % 30 === 0, text: v % 30 === 0 ? String(v) : null });
  gauge(ctx, W / 2 - 330, gy, gr, 'AIRSPEED', String(Math.round(p.spd)), p.spd / 180, asiTicks, [0, 55 / 180]);
  attitude(ctx, G, W / 2 - 196, gy, gr + 4);
  const altTicks = [];
  for (let v = 0; v <= 1000; v += 100) altTicks.push({ frac: v / 1000, major: v % 200 === 0, text: v % 200 === 0 ? String(v / 100) : null });
  gauge(ctx, W / 2 - 62, gy, gr, 'ALTITUDE', String(Math.max(0, Math.round(p.alt))), (p.alt % 1000) / 1000, altTicks, null);
  const vsTicks = [];
  for (let v = -10; v <= 10; v += 2) vsTicks.push({ frac: (v + 10) / 20, major: v % 10 === 0, text: v % 10 === 0 ? String(Math.abs(v)) : null });
  gauge(ctx, W / 2 + 72, gy, gr, 'VERT SPEED', (p.vs >= 0 ? '+' : '') + p.vs.toFixed(1), (clamp(p.vs, -10, 10) + 10) / 20, vsTicks, null);

  // Throttle quadrant.
  const tx = W / 2 + 168, ty = H - 104;
  ctx.fillStyle = '#10121c';
  ctx.beginPath(); ctx.roundRect(tx, ty, 34, 88, 8); ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,110,0.4)'; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.strokeStyle = '#3a405c'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(tx + 17, ty + 12); ctx.lineTo(tx + 17, ty + 76); ctx.stroke();
  const leverY = ty + 76 - p.thr * 64;
  ctx.strokeStyle = '#c8d4ec'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(tx + 17, ty + 80); ctx.lineTo(tx + 17, leverY); ctx.stroke();
  ctx.fillStyle = '#c23b2a';
  ctx.beginPath(); ctx.arc(tx + 17, leverY, 11, 0, 7); ctx.fill();
  ctx.fillStyle = '#f6efe2';
  ctx.beginPath(); ctx.arc(tx + 13, leverY - 4, 3.4, 0, 7); ctx.fill();
  ctx.fillStyle = '#9fb4d8'; ctx.font = 'bold 10px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText('THR', tx + 17, ty - 6);
  ctx.fillStyle = '#ffe9b0'; ctx.font = 'bold 13px "Courier New", monospace';
  ctx.fillText(Math.round(p.thr * 100) + '%', tx + 17, H - 4);

  bar(ctx, W / 2 + 228, H - 92, 150, 15, G.fuel / 100, '⛽ FUEL', '#e8a13a', true);
  bar(ctx, W / 2 + 228, H - 48, 150, 15, G.hull / 100, '✈ HULL', '#57b06a', true);

  // Flight-path marker at screen centre.
  ctx.strokeStyle = 'rgba(140,255,170,0.85)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  const fx = W / 2, fy = H * 0.40;
  ctx.beginPath(); ctx.arc(fx, fy, 9, 0, 7); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(fx - 26, fy); ctx.lineTo(fx - 12, fy);
  ctx.moveTo(fx + 12, fy); ctx.lineTo(fx + 26, fy);
  ctx.moveTo(fx, fy - 9); ctx.lineTo(fx, fy - 18);
  ctx.stroke();

  // Objective arrow pinned to the screen edge when the goal is off-view.
  const obj = G.objective;
  if (obj && G.mode === 'fly') {
    const bearing = Math.atan2(obj.x - p.x, obj.y - p.y) / DEG;
    let rel = ((bearing - p.hdg + 540) % 360) - 180;
    const dist = Math.hypot(obj.x - p.x, obj.y - p.y);
    const altDiff = obj.alt != null ? Math.round(obj.alt - p.alt) : 0;
    if (Math.abs(rel) > 38 || dist > 2600) {
      const a = clamp(rel, -75, 75) * DEG;
      const ax = W / 2 + Math.sin(a) * 330, ay = H * 0.40 - Math.cos(a) * 150 + 60;
      ctx.save();
      ctx.translate(ax, ay); ctx.rotate(a);
      ctx.fillStyle = '#ffd24d';
      ctx.shadowColor = 'rgba(255,190,60,0.9)'; ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.moveTo(0, -26); ctx.lineTo(15, 8); ctx.lineTo(0, -2); ctx.lineTo(-15, 8);
      ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#ffe9b0';
      ctx.font = 'bold 15px "Courier New", monospace'; ctx.textAlign = 'center';
      ctx.fillText(`${(dist / 1000).toFixed(1)} km${obj.alt != null ? (altDiff >= 0 ? '  ▲' + altDiff + 'm' : '  ▼' + (-altDiff) + 'm') : ''}`, ax, ay + 34);
    } else if (dist > 500) {
      ctx.fillStyle = 'rgba(255,233,176,0.95)';
      ctx.font = 'bold 15px "Courier New", monospace'; ctx.textAlign = 'center';
      ctx.fillText(`${(dist / 1000).toFixed(1)} km`, W / 2, H * 0.40 + 44);
    }
  }

  // Warnings.
  const warn = [];
  if (p.stalled) warn.push(['⚠ STALL — NOSE DOWN, ADD POWER', '#ff5040']);
  if (G.fuel < 22) warn.push(['⛽ FUEL LOW — LAND ON THE STRIP TO REFUEL', '#ffb03a']);
  if (G.hull < 32) warn.push(['✈ HULL CRITICAL', '#ff5040']);
  if (G.weather === 'storm' && G.gust > 0.55) warn.push(['💨 GUST!', '#8fd0ff']);
  warn.forEach(([text, color], i) => {
    const y = 148 + i * 34;
    ctx.font = 'bold 19px Georgia, serif';
    const wdt = ctx.measureText(text).width + 44;
    ctx.fillStyle = 'rgba(20,10,10,0.72)';
    ctx.beginPath(); ctx.roundRect(W / 2 - wdt / 2, y - 22, wdt, 32, 8); ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = color; ctx.textAlign = 'center';
    if (Math.floor(G.t * 2.4) % 2 === 0 || i > 0) ctx.fillText(text, W / 2, y);
  });

  // Centre message toast.
  if (G.msg && G.msgT > 0) {
    const a = clamp(G.msgT, 0, 1);
    ctx.globalAlpha = a;
    ctx.font = 'bold 34px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(10,12,22,0.55)';
    const wdt = ctx.measureText(G.msg).width + 56;
    ctx.beginPath(); ctx.roundRect(W / 2 - wdt / 2, H * 0.235 - 38, wdt, 56, 12); ctx.fill();
    ctx.fillStyle = '#ffe9b0';
    ctx.shadowColor = 'rgba(255,180,60,0.8)'; ctx.shadowBlur = 16;
    ctx.fillText(G.msg, W / 2, H * 0.235);
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  }
  if (G.subMsg && G.msgT > 0) {
    ctx.globalAlpha = clamp(G.msgT, 0, 1);
    ctx.fillStyle = '#e8ecf6'; ctx.font = '17px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText(G.subMsg, W / 2, H * 0.235 + 30);
    ctx.globalAlpha = 1;
  }
}

export function drawScene(ctx, G) {
  ctx.save();
  if (G.shake > 0.01) {
    const s = G.shake * 13;
    ctx.translate((Math.sin(G.t * 61) + Math.sin(G.t * 47)) * s * 0.5,
                  (Math.cos(G.t * 53) + Math.sin(G.t * 71)) * s * 0.5);
  }
  const cam = makeCam(G);
  drawSky(ctx, G, cam);
  drawSea(ctx, G, cam);

  // Everything in the world, far to near.
  const items = [];
  for (const isl of G.islands) items.push({ d: Math.hypot(isl.x - G.plane.x, isl.y - G.plane.y), f: () => drawIsland(ctx, G, cam, isl) });
  items.push({ d: Math.hypot(G.runway.x - G.plane.x, G.runway.y - G.plane.y) - 200, f: () => drawRunway(ctx, G, cam) });
  G.targets.forEach((tg, i) => items.push({ d: Math.hypot(tg.x - G.plane.x, tg.y - G.plane.y) - 60, f: () => drawTarget(ctx, G, cam, tg, i === G.nextTarget) }));
  G.rings.forEach((ring, i) => items.push({ d: Math.hypot(ring.x - G.plane.x, ring.y - G.plane.y), f: () => drawRing(ctx, G, cam, ring, i === G.nextRing) }));
  for (const pc of G.parcels) items.push({ d: Math.hypot(pc.x - G.plane.x, pc.y - G.plane.y), f: () => drawParcel(ctx, G, cam, pc) });
  for (const cl of G.clouds) items.push({ d: Math.hypot(cl.x - G.plane.x, cl.y - G.plane.y) + 300, f: () => drawCloud(ctx, G, cam, cl) });
  items.sort((a, b) => b.d - a.d);
  for (const it of items) it.f();

  drawBirds(ctx, G, cam);
  drawParticles(ctx, G, cam);
  drawPlaneShadow(ctx, G, cam);
  if (!G.plane.crashed || G.crashT < 0.4) drawPlane(ctx, G);
  drawRain(ctx, G);
  ctx.restore();

  // Warm dawn grade + gentle vignette over everything.
  if (G.weather === 'dawn') {
    const vg = ctx.createRadialGradient(W / 2, H * 0.42, H * 0.4, W / 2, H * 0.5, H * 1.0);
    vg.addColorStop(0, 'rgba(255,170,90,0.05)');
    vg.addColorStop(1, 'rgba(30,24,64,0.30)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  }
}

// ---- Screens ---------------------------------------------------------------
const MISSIONS_UI = [
  { n: '1', name: 'Ring Run', desc: 'Thread 8 golden rings over the dawn sea', icon: '◎' },
  { n: '2', name: 'Cargo Drop', desc: 'Parachute mail onto 5 island targets — mind the wind', icon: '✉' },
  { n: '3', name: 'Storm Landing', desc: 'Gusts, rain, one lit strip. Bring her home', icon: '⛈' },
];

export function drawTitle(ctx, G) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(14,16,34,0.42)');
  grad.addColorStop(0.55, 'rgba(14,16,34,0.24)');
  grad.addColorStop(1, 'rgba(10,12,24,0.62)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd98a';
  ctx.font = 'bold 17px Georgia, serif';
  ctx.fillText('✦  T H E   A R C H I P E L A G O   M A I L   S E R V I C E  ✦', W / 2, 74);
  ctx.font = 'bold 96px Georgia, serif';
  ctx.shadowColor = 'rgba(255,150,60,0.75)'; ctx.shadowBlur = 34;
  const tg = ctx.createLinearGradient(0, 92, 0, 190);
  tg.addColorStop(0, '#fff3d0'); tg.addColorStop(0.55, '#ffd98a'); tg.addColorStop(1, '#f2994a');
  ctx.fillStyle = tg;
  ctx.fillText('DAWN COURIER', W / 2, 178);
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,210,140,0.8)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(W / 2 - 330, 202); ctx.lineTo(W / 2 - 40, 202);
  ctx.moveTo(W / 2 + 40, 202); ctx.lineTo(W / 2 + 330, 202); ctx.stroke();
  ctx.fillStyle = '#ffe9b0'; ctx.font = '20px Georgia, serif';
  ctx.fillText('✉', W / 2, 209);
  ctx.fillStyle = '#f0e8da';
  ctx.font = 'italic 21px Georgia, serif';
  ctx.fillText('One little mail plane. Three sorties before breakfast.', W / 2, 240);

  // Mission cards.
  MISSIONS_UI.forEach((m, i) => {
    const x = W / 2 - 486 + i * 332, y = 282, w = 308, h = 158;
    const sel = G.selected === i;
    ctx.fillStyle = sel ? 'rgba(46,36,28,0.88)' : 'rgba(14,17,32,0.78)';
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 16); ctx.fill();
    ctx.strokeStyle = sel ? '#ffd24d' : 'rgba(255,210,140,0.35)';
    ctx.lineWidth = sel ? 3 : 1.6; ctx.stroke();
    if (sel) { ctx.shadowColor = 'rgba(255,190,60,0.7)'; ctx.shadowBlur = 22; ctx.stroke(); ctx.shadowBlur = 0; }
    ctx.fillStyle = sel ? '#ffd24d' : '#9fb4d8';
    ctx.font = '34px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText(m.icon, x + w / 2, y + 48);
    ctx.fillStyle = '#f6efe2';
    ctx.font = 'bold 26px Georgia, serif';
    ctx.fillText(`${m.n} · ${m.name}`, x + w / 2, y + 88);
    ctx.fillStyle = '#c8d4ec';
    ctx.font = '15.5px Georgia, serif';
    wrapText(ctx, m.desc, x + w / 2, y + 116, w - 36, 20);
    if (G.best[i] != null) {
      ctx.fillStyle = '#ffd98a'; ctx.font = 'bold 14px Georgia, serif';
      ctx.fillText(`★ best ${G.best[i]}`, x + w / 2, y + h - 12);
    }
  });

  ctx.textAlign = 'center';
  const blink = Math.floor(G.t * 1.6) % 2 === 0;
  ctx.fillStyle = blink ? '#ffe9b0' : '#c8a86a';
  ctx.font = 'bold 25px Georgia, serif';
  ctx.fillText('ENTER — fly the full route   ·   1 / 2 / 3 — single sortie', W / 2, 492);

  panel(ctx, W / 2 - 470, 522, 940, 128, 14);
  ctx.fillStyle = '#ffd24d'; ctx.font = 'bold 14px Georgia, serif';
  ctx.fillText('—  CONTROLS  —', W / 2, 550);
  ctx.fillStyle = '#e8ecf6'; ctx.font = '16.5px Georgia, serif';
  ctx.fillText('↑ ↓  pitch      ← →  bank & turn      SHIFT / CTRL  throttle      SPACE  drop parcel / flare', W / 2, 580);
  ctx.fillText('Mouse steers when you click the sky  ·  P pause  ·  M mute  ·  H help  ·  R restart', W / 2, 608);
  ctx.fillStyle = '#9fb4d8'; ctx.font = 'italic 15px Georgia, serif';
  ctx.fillText('Land gently on the home strip to refuel and patch the hull. Watch your speed — she stalls below 55 kt.', W / 2, 634);
}

function wrapText(ctx, text, cx, y, maxW, lineH) {
  const words = text.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    if (ctx.measureText(line + word).width > maxW && line) {
      ctx.fillText(line.trim(), cx, yy); yy += lineH; line = '';
    }
    line += word + ' ';
  }
  ctx.fillText(line.trim(), cx, yy);
}

export function drawBrief(ctx, G) {
  ctx.fillStyle = 'rgba(10,12,24,0.45)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 340, 150, 680, 380, 20);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd24d'; ctx.font = 'bold 15px Georgia, serif';
  ctx.fillText(G.missionDef.kicker, W / 2, 206);
  ctx.fillStyle = '#f6efe2'; ctx.font = 'bold 46px Georgia, serif';
  ctx.fillText(G.missionDef.name, W / 2, 258);
  ctx.strokeStyle = 'rgba(255,210,140,0.7)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(W / 2 - 190, 282); ctx.lineTo(W / 2 + 190, 282); ctx.stroke();
  ctx.fillStyle = '#e8ecf6'; ctx.font = '19px Georgia, serif';
  G.missionDef.brief.forEach((line, i) => ctx.fillText(line, W / 2, 326 + i * 30));
  ctx.fillStyle = '#ffe9b0'; ctx.font = 'bold 21px Georgia, serif';
  if (Math.floor(G.t * 1.6) % 2 === 0) ctx.fillText('ENTER — take off', W / 2, 492);
}

export function drawDebrief(ctx, G) {
  ctx.fillStyle = 'rgba(10,12,24,0.52)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 380, 96, 760, 528, 22);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd24d'; ctx.font = 'bold 15px Georgia, serif';
  ctx.fillText(G.won ? '✦  SORTIE COMPLETE  ✦' : '✦  SORTIE OVER  ✦', W / 2, 148);
  ctx.fillStyle = '#f6efe2'; ctx.font = 'bold 44px Georgia, serif';
  ctx.fillText(G.won ? G.missionDef.winTitle : 'The mail did not get through', W / 2, 198);
  ctx.fillStyle = '#c8d4ec'; ctx.font = 'italic 18px Georgia, serif';
  ctx.fillText(G.endReason, W / 2, 230);

  // Grade stamp.
  ctx.save();
  ctx.translate(W / 2 + 248, 330);
  ctx.rotate(-0.16);
  ctx.strokeStyle = G.gradeColor; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(0, 0, 66, 0, 7); ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, 56, 0, 7); ctx.stroke();
  ctx.fillStyle = G.gradeColor;
  ctx.font = 'bold 74px Georgia, serif'; ctx.textBaseline = 'middle';
  ctx.fillText(G.grade, 0, 4);
  ctx.font = 'bold 12px Georgia, serif';
  ctx.fillText('GRADE', 0, 44);
  ctx.restore();
  ctx.textBaseline = 'alphabetic';

  // Score ledger.
  ctx.textAlign = 'left';
  let y = 292;
  ctx.font = '19px Georgia, serif';
  for (const [label, val] of G.ledger) {
    ctx.fillStyle = '#c8d4ec';
    ctx.fillText(label, W / 2 - 322, y);
    ctx.fillStyle = '#ffe9b0';
    ctx.font = 'bold 19px "Courier New", monospace'; ctx.textAlign = 'right';
    ctx.fillText(String(val), W / 2 + 120, y);
    ctx.textAlign = 'left'; ctx.font = '19px Georgia, serif';
    ctx.strokeStyle = 'rgba(200,212,236,0.18)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(W / 2 - 322, y + 9); ctx.lineTo(W / 2 + 120, y + 9); ctx.stroke();
    y += 38;
  }
  ctx.fillStyle = '#f6efe2'; ctx.font = 'bold 25px Georgia, serif';
  ctx.fillText('TOTAL', W / 2 - 322, y + 8);
  ctx.fillStyle = '#ffd24d'; ctx.font = 'bold 30px "Courier New", monospace'; ctx.textAlign = 'right';
  ctx.fillText(String(G.score + G.totalScore), W / 2 + 120, y + 8);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9b0'; ctx.font = 'bold 20px Georgia, serif';
  ctx.fillText(G.debriefPrompt, W / 2, 588);
}

export function drawHelp(ctx, G) {
  ctx.fillStyle = 'rgba(10,12,24,0.72)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 360, 110, 720, 500, 20);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd24d'; ctx.font = 'bold 34px Georgia, serif';
  ctx.fillText('Pilot’s Handbook', W / 2, 172);
  const rows = [
    ['↑ / W', 'climb'], ['↓ / S', 'descend'], ['← → / A D', 'bank & turn'],
    ['SHIFT / +', 'throttle up'], ['CTRL / −', 'throttle down'],
    ['SPACE', 'drop parcel · flare on landing'], ['Mouse', 'click sky, then steer with pointer'],
    ['P', 'pause'], ['M', 'mute'], ['R', 'restart sortie'], ['ESC', 'back to title'],
  ];
  ctx.font = '19px Georgia, serif';
  rows.forEach(([k, v], i) => {
    const y = 222 + i * 32;
    ctx.textAlign = 'right'; ctx.fillStyle = '#ffe9b0';
    ctx.fillText(k, W / 2 - 24, y);
    ctx.textAlign = 'left'; ctx.fillStyle = '#e8ecf6';
    ctx.fillText(v, W / 2 + 24, y);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#9fb4d8'; ctx.font = 'italic 16px Georgia, serif';
  ctx.fillText('H or ESC to close · stall below 55 kt · land slow & level to refuel', W / 2, 584);
}

export function drawPaused(ctx, G) {
  ctx.fillStyle = 'rgba(10,12,24,0.55)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f6efe2'; ctx.font = 'bold 54px Georgia, serif';
  ctx.fillText('⏸  Paused', W / 2, H / 2 - 12);
  ctx.fillStyle = '#c8d4ec'; ctx.font = '20px Georgia, serif';
  ctx.fillText('P or ENTER to keep flying · R restart · ESC title', W / 2, H / 2 + 34);
}
