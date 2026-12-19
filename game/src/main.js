// Dawn Courier — a mail-plane flight game over a dawn archipelago.
// Three sorties: thread golden rings, parachute parcels onto island targets,
// then bring her home through a storm onto one lit strip. Fuel, hull, wind
// and stall discipline decide whether the mail gets through.
//
// Boot, world generation, flight model, missions and input live here;
// render.js paints, audio.js sings. Screenshot scenes: ?shot=cover|title|
// storm|debrief&seed=7 stage deterministic frozen frames for the dossier.

import {
  W, H, mulberry, drawScene, drawHUD, drawTitle, drawBrief, drawDebrief, drawHelp, drawPaused,
} from './render.js';
import { initAudio, updateAudio, toggleMute, isMuted, sfx } from './audio.js';

const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const angDiff = (a, b) => ((a - b + 540) % 360) - 180;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

function fitCanvas() {
  const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
  canvas.style.width = Math.floor(W * scale) + 'px';
  canvas.style.height = Math.floor(H * scale) + 'px';
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

// ---- The archipelago -------------------------------------------------------
// One hand-placed home island with the strip, then seeded islands scattered
// in a ring so every sortie flies a different corner of the same sea.
function buildWorld(seed) {
  const rnd = mulberry(seed * 7919 + 13);
  const islands = [];
  const addIsland = (x, y, r, h, opts = {}) => {
    const trees = [], houses = [];
    const tr = mulberry(Math.floor(x * 3 + y * 7 + seed));
    const nTrees = Math.floor(r / 26);
    for (let i = 0; i < nTrees; i++) {
      const a = tr() * Math.PI * 2, d = 0.25 + tr() * 0.62;
      trees.push({
        dx: Math.cos(a) * d, dy: Math.sin(a) * d,
        alt: Math.max(3, h * (1 - d) * 0.72 + tr() * 6),
      });
    }
    if (opts.village) {
      for (let i = 0; i < 7; i++) {
        const a = tr() * Math.PI * 2, d = 0.35 + tr() * 0.45;
        houses.push({ dx: Math.cos(a) * d, dy: Math.sin(a) * d });
      }
    }
    islands.push({ x, y, r, h, trees, houses, lighthouse: !!opts.lighthouse });
    return islands[islands.length - 1];
  };

  addIsland(0, 0, 1180, 64, { village: true });                 // home island
  addIsland(2600, 3400, 780, 190, { lighthouse: true, village: true });
  addIsland(-3300, 2900, 950, 260, { village: true });
  addIsland(5200, -600, 700, 150, {});
  addIsland(-4800, -1800, 880, 215, { lighthouse: true });
  addIsland(1400, 6400, 1050, 320, { village: true });
  addIsland(-1900, 6800, 640, 120, {});
  addIsland(6800, 3800, 820, 230, { village: true });
  addIsland(-7000, 2400, 760, 175, {});
  addIsland(3400, -4600, 920, 205, { village: true, lighthouse: true });
  addIsland(-2600, -5200, 700, 140, {});
  addIsland(8200, -2600, 640, 110, {});
  addIsland(-8200, -4200, 980, 280, { village: true });
  addIsland(900, -7800, 760, 165, { lighthouse: true });
  for (let i = 0; i < 10; i++) {                                 // far islets
    const a = rnd() * Math.PI * 2, d = 9500 + rnd() * 6500;
    addIsland(Math.cos(a) * d, Math.sin(a) * d, 480 + rnd() * 700, 70 + rnd() * 260,
      { lighthouse: rnd() < 0.3, village: rnd() < 0.4 });
  }
  const clouds = [];
  for (let i = 0; i < 46; i++) {
    const cr = mulberry(seed * 31 + i * 17);
    const puffs = [];
    const n = 5 + Math.floor(cr() * 4);
    for (let j = 0; j < n; j++) {
      puffs.push([(j / (n - 1) - 0.5) * 1.5 + (cr() - 0.5) * 0.3,
                  (cr() - 0.5) * 0.5, 0.42 + cr() * 0.4, cr() < 0.4]);
    }
    clouds.push({
      x: (cr() - 0.5) * 26000, y: (cr() - 0.5) * 26000,
      alt: 520 + cr() * 620, r: 260 + cr() * 420, puffs,
    });
  }
  return { islands, clouds };
}

// ---- Sorties ---------------------------------------------------------------
const MISSIONS = [
  {
    kicker: 'SORTIE 1 · FIRST LIGHT', name: 'Ring Run', weather: 'dawn',
    winTitle: 'Every ring threaded!',
    brief: [
      'The harbourmaster has hung eight golden rings',
      'over the dawn sea. Thread every one, in order.',
      'Follow the beacon column and the chart arrow.',
      'Fuel burns with throttle — land on the home',
      'strip if you need a top-up. Mind the stall!',
    ],
  },
  {
    kicker: 'SORTIE 2 · MORNING POST', name: 'Cargo Drop', weather: 'day',
    winTitle: 'Every parcel delivered!',
    brief: [
      'Five island villages are waiting for the post.',
      'Fly over each red target and press SPACE to drop.',
      'Parcels drift with the wind — lead your target,',
      'and drop low for accuracy. You carry 8 parcels',
      'for 5 targets, so two misses are forgiven.',
    ],
  },
  {
    kicker: 'SORTIE 3 · THE FRONT ARRIVES', name: 'Storm Landing', weather: 'storm',
    winTitle: 'Down safe through the storm!',
    brief: [
      'A squall line is swallowing the archipelago.',
      'You are inbound from the south-west, low on fuel.',
      'Find the lit strip, crab into the gusts, and put',
      'her down slow and level — under 95 kt, gentle sink.',
      'SPACE flares: it trades speed for a softer arrival.',
    ],
  },
];

const G = {
  mode: 'title', selected: 0, mission: 0, campaign: false,
  weather: 'dawn', t: 0, time: 0, score: 0, totalScore: 0,
  fuel: 100, hull: 100, wind: { dir: 250, spd: 8 }, gust: 0, lightning: 0,
  plane: null, islands: [], clouds: [], rings: [], targets: [], parcels: [],
  particles: [], birds: [], runway: { x: 0, y: 0, hdg: 40, len: 1150, wid: 132, alt: 26 },
  nextRing: 0, nextTarget: 0, parcelsLeft: 0, objective: null, objectiveText: '',
  msg: '', subMsg: '', msgT: 0, shake: 0, won: false, endReason: '',
  grade: '—', gradeColor: '#c8d4ec', ledger: [], debriefPrompt: '',
  best: [null, null, null], seed: 7, shot: null, crashT: 0, help: false,
  stats: {}, mouseSteer: false, mouse: { x: W / 2, y: H / 2 },
  missionDef: MISSIONS[0], sunScreen: null, refuelCool: 0, stallBeep: 0,
  thunderT: 6, landed: false, takeOffT: 0,
};
try {
  const saved = JSON.parse(localStorage.getItem('dawn-courier-best') || 'null');
  if (Array.isArray(saved)) G.best = saved;
} catch { /* private mode: bests just don't persist */ }

G.groundAt = (x, y) => {
  let g = 0;
  for (const isl of G.islands) {
    const d = Math.hypot(x - isl.x, y - isl.y);
    if (d < isl.r) g = Math.max(g, isl.h * Math.pow(1 - d / isl.r, 1.35) + 4);
  }
  // The home strip sits on a flattened shelf.
  const rw = G.runway, h = rw.hdg * DEG;
  const dx = x - rw.x, dy = y - rw.y;
  const along = dx * Math.sin(h) + dy * Math.cos(h);
  const side = dx * Math.cos(h) - dy * Math.sin(h);
  if (Math.abs(along) < rw.len / 2 + 130 && Math.abs(side) < rw.wid * 1.7) g = rw.alt;
  return g;
};

function freshPlane(x, y, alt, hdg, spd) {
  return {
    x, y, alt, hdg, spd, thr: 0.62, pitch: 0, bank: 0, vs: 0,
    stalled: false, crashed: false, onGround: false,
  };
}

function toast(msg, sub = '') { G.msg = msg; G.subMsg = sub; G.msgT = 2.6; }

function setupMission(idx, keepTotal) {
  G.mission = idx;
  G.missionDef = MISSIONS[idx];
  G.weather = G.missionDef.weather;
  const world = buildWorld(G.seed + idx * 101);
  G.islands = world.islands;
  G.clouds = world.clouds;
  if (G.weather === 'storm') for (const c of G.clouds) { c.alt = 460 + (c.alt % 320); c.r *= 1.35; }
  G.rings = []; G.targets = []; G.parcels = []; G.particles = [];
  G.nextRing = 0; G.nextTarget = 0;
  G.score = 0; G.time = 0; G.hull = 100; G.shake = 0; G.crashT = 0;
  G.landed = false; G.msg = ''; G.msgT = 0; G.refuelCool = 0;
  if (!keepTotal) G.totalScore = 0;
  G.stats = { rings: 0, drops: 0, bullseyes: 0, landings: 0, nearMiss: 0 };
  const rnd = mulberry(G.seed * 131 + idx * 17);

  // Birds: little flocks wheeling over the water.
  G.birds = [];
  for (let f = 0; f < 5; f++) {
    const cx = (rnd() - 0.5) * 9000, cy = (rnd() - 0.5) * 9000;
    for (let i = 0; i < 6; i++) {
      G.birds.push({
        cx, cy, r: 130 + rnd() * 220, a: rnd() * 7, alt: 130 + rnd() * 180,
        x: cx, y: cy, phase: rnd() * 7, speed: 0.12 + rnd() * 0.1,
      });
    }
  }

  if (idx === 0) {
    G.fuel = 100;
    G.wind = { dir: 250, spd: 7 };
    G.plane = freshPlane(-1500, -1900, 300, 42, 118);
    // A rising slalom east then north across the pretty water.
    const course = [
      [700, 500, 300], [2300, 1900, 360], [3900, 1500, 300], [5000, 300, 250],
      [5600, -1500, 320], [4100, -3000, 390], [2100, -3800, 310], [300, -2600, 270],
    ];
    let prev = { x: G.plane.x, y: G.plane.y };
    G.rings = course.map(([x, y, alt]) => {
      const hdg = Math.atan2(x - prev.x, y - prev.y) / DEG;
      prev = { x, y };
      return { x, y, alt, hdg, done: false };
    });
  } else if (idx === 1) {
    G.fuel = 100;
    G.wind = { dir: 285, spd: 13 };
    G.parcelsLeft = 8;
    G.plane = freshPlane(-1700, -2200, 340, 40, 120);
    const spots = [
      [2600, 3400], [-3300, 2900], [5200, -600], [1400, 6400], [3400, -4600],
    ];
    G.targets = spots.map(([x, y]) => ({
      x: x + (rnd() - 0.5) * 300, y: y + (rnd() - 0.5) * 300,
      alt: G.groundAt(x, y) + 2, done: false,
    }));
  } else {
    G.fuel = 34;
    G.wind = { dir: 232, spd: 21 };
    G.plane = freshPlane(-4300, -4600, 430, 44, 126);
    G.plane.thr = 0.55;
  }
  updateObjective();
}

function updateObjective() {
  const p = G.plane;
  if (G.mission === 0) {
    const ring = G.rings[G.nextRing];
    G.objective = ring ? { x: ring.x, y: ring.y, alt: ring.alt } : null;
    G.objectiveText = ring
      ? `◎ Ring ${G.nextRing + 1} of ${G.rings.length} — thread the gold`
      : '◎ Course complete!';
  } else if (G.mission === 1) {
    const tg = G.targets[G.nextTarget];
    G.objective = tg ? { x: tg.x, y: tg.y, alt: tg.alt } : null;
    G.objectiveText = tg
      ? `✉ Target ${G.nextTarget + 1} of ${G.targets.length} · ${G.parcelsLeft} parcels aboard`
      : '✉ All delivered!';
  } else {
    const rw = G.runway, h = rw.hdg * DEG;
    G.objective = { x: rw.x - Math.sin(h) * 500, y: rw.y - Math.cos(h) * 500, alt: rw.alt + 90 };
    const dist = p ? Math.hypot(G.objective.x - p.x, G.objective.y - p.y) : 0;
    G.objectiveText = dist > 1400
      ? '⛈ Reach the lit strip ahead'
      : '⛈ Final approach — slow & level';
  }
}

// ---- Input -----------------------------------------------------------------
const keys = new Set();
const pressed = new Set();
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (!e.repeat) pressed.add(e.code);
  keys.add(e.code);
  initAudio();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('pointermove', (e) => {
  const rect = canvas.getBoundingClientRect();
  G.mouse.x = (e.clientX - rect.left) / rect.width * W;
  G.mouse.y = (e.clientY - rect.top) / rect.height * H;
});
canvas.addEventListener('pointerdown', (e) => {
  initAudio();
  const rect = canvas.getBoundingClientRect();
  const mx = (e.clientX - rect.left) / rect.width * W;
  const my = (e.clientY - rect.top) / rect.height * H;
  if (G.mode === 'title') {
    for (let i = 0; i < 3; i++) {
      const x = W / 2 - 486 + i * 332;
      if (mx >= x && mx <= x + 308 && my >= 282 && my <= 440) {
        G.selected = i; startSortie(i, false); return;
      }
    }
  } else if (G.mode === 'brief') { G.mode = 'fly'; sfx.click(); }
  else if (G.mode === 'fly') {
    G.mouseSteer = !G.mouseSteer;
    toast(G.mouseSteer ? '🖱 Mouse steering on' : '⌨ Keyboard steering', G.mouseSteer ? 'Move the pointer to bank and pitch' : '');
  }
});
const held = (...codes) => codes.some((c) => keys.has(c));
const tapped = (...codes) => codes.some((c) => pressed.has(c));

// ---- Particles -------------------------------------------------------------
function burst(x, y, alt, n, colors, spread = 26, up = 14, size = 5, life = 1.1) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = Math.random() * spread;
    G.particles.push({
      x, y, alt, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      vz: Math.random() * up, life: life * (0.5 + Math.random() * 0.8),
      maxLife: life, size: size * (0.6 + Math.random() * 0.9),
      color: colors[Math.floor(Math.random() * colors.length)],
    });
  }
}
function updateParticles(dt) {
  for (const pt of G.particles) {
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.alt += pt.vz * dt;
    pt.vz -= 22 * dt; pt.life -= dt;
    if (pt.alt < 1) { pt.alt = 1; pt.vz = 0; }
  }
  G.particles = G.particles.filter((pt) => pt.life > 0);
}

// ---- Flight model ----------------------------------------------------------
// Arcade-true: throttle sets an energy target, pitch trades speed for height,
// bank turns the nose, wind pushes the airframe, and below 55 kt the wing
// lets go. Fuel, hull and weather make every sortie a small decision chain.
function updateFlight(dt) {
  const p = G.plane;
  if (p.crashed) { G.crashT += dt; return; }

  // Controls.
  let pitchIn = 0, bankIn = 0;
  if (held('ArrowUp', 'KeyW')) pitchIn += 1;
  if (held('ArrowDown', 'KeyS')) pitchIn -= 1;
  if (held('ArrowLeft', 'KeyA')) bankIn -= 1;
  if (held('ArrowRight', 'KeyD')) bankIn += 1;
  if (G.mouseSteer && bankIn === 0 && pitchIn === 0) {
    bankIn = clamp((G.mouse.x - W / 2) / 300, -1, 1);
    pitchIn = clamp((H * 0.42 - G.mouse.y) / 220, -1, 1);
    if (Math.abs(bankIn) < 0.08) bankIn = 0;
    if (Math.abs(pitchIn) < 0.08) pitchIn = 0;
  }
  if (held('ShiftLeft', 'ShiftRight', 'Equal')) p.thr = clamp(p.thr + dt * 0.55, 0, 1);
  if (held('ControlLeft', 'ControlRight', 'Minus')) p.thr = clamp(p.thr - dt * 0.55, 0, 1);

  // Storm gusts: layered sines, deterministic so the sky feels alive.
  G.gust = 0;
  if (G.weather === 'storm') {
    G.gust = clamp(0.5 + 0.5 * Math.sin(G.t * 0.9) * Math.sin(G.t * 0.37 + 2) + Math.sin(G.t * 2.3) * 0.22, 0, 1);
    p.bank += Math.sin(G.t * 3.1) * G.gust * dt * 0.55;
    p.pitch += Math.sin(G.t * 2.6 + 1) * G.gust * dt * 0.30;
    G.shake = Math.max(G.shake, G.gust * 0.16);
    G.thunderT -= dt;
    if (G.thunderT <= 0) {
      G.thunderT = 5 + Math.random() * 8;
      G.lightning = 1;
      setTimeout(() => sfx.thunder(), 350 + Math.random() * 700);
    }
  }
  G.lightning = Math.max(0, G.lightning - dt * 3.2);

  p.pitch = clamp(lerp(p.pitch, pitchIn * 0.85, dt * 3.2), -1, 1);
  p.bank = clamp(lerp(p.bank, bankIn, dt * 2.6), -1, 1);

  // Energy: engine vs drag vs gravity along the flight path.
  const flare = held('Space') && G.mission !== 1;
  const targetSpd = 34 + p.thr * 128 - p.pitch * 34 - (flare ? 26 : 0);
  const accel = p.onGround ? 14 : 9;
  p.spd = clamp(lerp(p.spd, targetSpd, dt * accel / Math.max(20, Math.abs(targetSpd - p.spd))), 0, 185);
  if (G.fuel <= 0) { p.thr = 0; p.spd = Math.max(0, p.spd - dt * 4.5); }

  p.stalled = !p.onGround && p.spd < 55;
  if (p.stalled) {
    G.shake = Math.max(G.shake, 0.30);
    p.pitch = lerp(p.pitch, -0.55, dt * 1.6);
    G.stallBeep -= dt;
    if (G.stallBeep <= 0) { G.stallBeep = 0.55; sfx.stall(); }
  }

  // Turn rate from bank, gentler at speed.
  p.hdg = (p.hdg + p.bank * clamp(52 - p.spd * 0.16, 24, 46) * dt + 360) % 360;

  // Vertical speed from pitch and lift.
  const lift = clamp((p.spd - 48) / 60, 0, 1.25);
  let vs = p.pitch * 15 * lift - (p.stalled ? 9.5 : 0) + (flare && p.alt < G.groundAt(p.x, p.y) + 60 ? 2.6 : 0);
  if (p.onGround) vs = p.spd > 72 && pitchIn > 0.2 ? 6.5 : 0;
  p.vs = lerp(p.vs, vs, dt * 3.5);

  // Move through the air, then let the wind move the air.
  const h = p.hdg * DEG;
  const ms = p.spd * 0.514;                       // knots → m/s
  const windMs = G.wind.spd * 0.514 * (G.weather === 'storm' ? 0.7 + G.gust * 0.8 : 1);
  const wh = (G.wind.dir + 180) * DEG;            // wind blows FROM wind.dir
  p.x += (Math.sin(h) * ms + Math.sin(wh) * windMs * 0.55) * dt;
  p.y += (Math.cos(h) * ms + Math.cos(wh) * windMs * 0.55) * dt;
  p.alt += p.vs * dt;
  p.alt = Math.min(p.alt, 1500);

  // Fuel burn grows hard with throttle.
  if (!p.onGround || p.thr > 0.15) G.fuel = Math.max(0, G.fuel - dt * (0.16 + p.thr * p.thr * 0.85));

  // Wingtip vapour + sea spray when low and fast.
  if (Math.abs(p.bank) > 0.72 && Math.random() < 0.5) {
    burst(p.x, p.y, p.alt - 2, 1, ['rgba(255,255,255,0.9)'], 3, 0, 3.4, 0.7);
  }
  const ground = G.groundAt(p.x, p.y);
  if (p.alt - ground < 26 && ground === 0 && p.spd > 85 && Math.random() < 0.65) {
    burst(p.x, p.y, 2, 2, ['#dff2f2', '#bfe0e8'], 16, 9, 4, 0.8);
  }

  handleGround(dt, ground);
  if (G.mode === 'fly') checkObjectives(dt);
}

function onRunway(p) {
  const rw = G.runway, h = rw.hdg * DEG;
  const dx = p.x - rw.x, dy = p.y - rw.y;
  const along = dx * Math.sin(h) + dy * Math.cos(h);
  const side = dx * Math.cos(h) - dy * Math.sin(h);
  const aligned = Math.min(Math.abs(angDiff(p.hdg, rw.hdg)), Math.abs(angDiff(p.hdg, rw.hdg + 180))) < 26;
  return { along, side, aligned, inside: Math.abs(along) < rw.len / 2 && Math.abs(side) < rw.wid / 2 };
}

function handleGround(dt, ground) {
  const p = G.plane;
  const rw = onRunway(p);
  const floor = rw.inside ? G.runway.alt : ground;
  if (p.alt > floor + 1.5) { p.onGround = false; return; }

  const sink = -p.vs;
  const gentle = sink < 4.2 && Math.abs(p.bank) < 0.42;
  if (rw.inside && rw.aligned && gentle && p.spd < 118) {
    if (!p.onGround) {
      G.stats.landings++;
      sfx.thud();
      burst(p.x, p.y, floor + 2, 16, ['#d8cbb0', '#b8a888'], 20, 7, 5, 0.9);
      if (G.mission === 2 && p.spd < 96) { winSortie('Touchdown in the storm — the strip crew cheers!'); return; }
      if (G.mission === 2) toast('Too fast to stop safely!', 'Below 95 kt, gentle sink — go around');
      else toast('🛬 Down on the home strip', 'Refuelling and patching… throttle up to depart');
    }
    p.onGround = true;
    p.alt = floor; p.vs = 0; p.pitch = lerp(p.pitch, 0.04, dt * 4);
    p.bank = lerp(p.bank, 0, dt * 4);
    G.refuelCool -= dt;
    if (p.spd < 42 && (G.fuel < 99 || G.hull < 99)) {
      G.fuel = Math.min(100, G.fuel + dt * 26);
      G.hull = Math.min(100, G.hull + dt * 13);
      if (G.refuelCool <= 0) { G.refuelCool = 1.4; sfx.refuel(); }
    }
    if (p.spd > 74 && held('ArrowUp', 'KeyW')) { p.onGround = false; p.alt = floor + 3; }
    return;
  }

  if (ground <= 0.5 && !rw.inside) {           // water
    if (gentle && p.spd < 82) {
      crash('You ditched in the sea. The harbour boat fishes you out, mail soggy.');
    } else {
      crash('You hit the water hard. The sea keeps the mail this time.');
    }
    burst(p.x, p.y, 3, 60, ['#dff2f2', '#9fd0e0', '#ffffff'], 42, 26, 6, 1.4);
    sfx.splash();
    return;
  }
  // Terrain.
  if (gentle && p.spd < 78 && ground < 90) {
    const dmg = 9 + sink * 3;
    G.hull -= dmg;
    p.alt = floor + 6; p.vs = Math.abs(p.vs) * 0.3; p.spd *= 0.82;
    G.shake = Math.max(G.shake, 0.5);
    sfx.scrape();
    burst(p.x, p.y, floor + 3, 22, ['#c8b490', '#8a7a5c', '#5d7a52'], 26, 12, 5, 1);
    toast('💥 Rough ground!', `Hull −${Math.round(dmg)}% — climb away`);
    if (G.hull <= 0) crash('The airframe gives up on the hillside.');
  } else {
    crash(ground > 120 ? 'You flew into the island peak.' : 'You struck the ground too hard.');
    burst(p.x, p.y, floor + 4, 70, ['#ffb03a', '#ff6a3a', '#5a5a66', '#2c2f3a'], 46, 30, 7, 1.6);
  }
}

function crash(reason) {
  const p = G.plane;
  if (p.crashed) return;
  p.crashed = true;
  G.crashT = 0;
  G.shake = 1;
  sfx.crash();
  setTimeout(() => { if (G.mode === 'fly') endSortie(false, reason); }, 1500);
}

// ---- Objectives ------------------------------------------------------------
let prevRingSide = null;
function checkObjectives(dt) {
  const p = G.plane;
  if (G.mission === 0) {
    const ring = G.rings[G.nextRing];
    if (ring) {
      const rh = ring.hdg * DEG;
      const side = (p.x - ring.x) * Math.sin(rh) + (p.y - ring.y) * Math.cos(rh);
      const lateral = Math.abs((p.x - ring.x) * Math.cos(rh) - (p.y - ring.y) * Math.sin(rh));
      const vertical = Math.abs(p.alt - ring.alt);
      if (prevRingSide !== null && prevRingSide < 0 && side >= 0) {
        const err = Math.hypot(lateral, vertical);
        if (err < 46) {
          ring.done = true;
          G.stats.rings++;
          const centre = err < 15;
          const pts = centre ? 260 : 170;
          G.score += pts;
          sfx.ring(G.stats.rings);
          burst(ring.x, ring.y, ring.alt, 42, ['#ffd24d', '#ffe9a0', '#fff6d8'], 30, 10, 5, 1.2);
          toast(centre ? `◎ DEAD CENTRE! +${pts}` : `◎ Ring ${G.stats.rings} threaded +${pts}`,
            G.stats.rings === G.rings.length ? '' : `${G.rings.length - G.stats.rings} to go`);
          G.nextRing++;
          updateObjective();
          if (G.nextRing >= G.rings.length) { winSortie('Eight for eight over the dawn sea.'); return; }
        } else if (err < 78) {
          G.hull -= 7; G.stats.nearMiss++;
          G.shake = Math.max(G.shake, 0.55);
          sfx.scrape();
          toast('💥 Clipped the ring!', 'Hull −7% — come around and thread it clean');
          if (G.hull <= 0) { crash('The ring took the wing off.'); return; }
        } else {
          toast('Missed the ring', 'Circle back — the beacon marks the gate');
        }
      }
      prevRingSide = side;
    }
  }

  if (G.mission === 1 && tapped('Space')) dropParcel();

  // Parcels fall, drift with the wind, then judge the landing.
  for (const pc of G.parcels) {
    if (pc.landed) continue;
    pc.alt -= (pc.chute ? 13 : 42) * dt;
    if (!pc.chute && pc.alt < G.groundAt(pc.x, pc.y) + 150) pc.chute = true;
    const drift = pc.chute ? 1 : 0.35;
    const wh = (G.wind.dir + 180) * DEG;
    pc.x += (pc.vx + Math.sin(wh) * G.wind.spd * 0.514 * drift) * dt;
    pc.y += (pc.vy + Math.cos(wh) * G.wind.spd * 0.514 * drift) * dt;
    pc.vx = lerp(pc.vx, 0, dt * 0.8);
    pc.vy = lerp(pc.vy, 0, dt * 0.8);
    const g = G.groundAt(pc.x, pc.y);
    if (pc.alt <= g + 1) {
      pc.landed = true; pc.alt = g + 1;
      judgeParcel(pc, g);
    }
  }
  G.parcels = G.parcels.filter((pc) => !pc.landed || G.t - pc.landT < 6);
}

function dropParcel() {
  const p = G.plane;
  if (G.parcelsLeft <= 0) { toast('No parcels left aboard!'); return; }
  if (p.onGround) return;
  G.parcelsLeft--;
  const h = p.hdg * DEG;
  G.parcels.push({
    x: p.x, y: p.y, alt: p.alt - 4, chute: false, landed: false, landT: 0,
    vx: Math.sin(h) * p.spd * 0.514 * 0.85, vy: Math.cos(h) * p.spd * 0.514 * 0.85,
  });
  sfx.drop();
  updateObjective();
}

function judgeParcel(pc, ground) {
  pc.landT = G.t;
  const tg = G.targets[G.nextTarget];
  if (ground <= 0.5) {
    burst(pc.x, pc.y, 2, 26, ['#dff2f2', '#9fd0e0'], 24, 16, 5, 1);
    sfx.splash();
    toast('🌊 Parcel in the sea!', `${G.parcelsLeft} left — lead the target less, drop lower`);
  } else if (tg) {
    const d = Math.hypot(pc.x - tg.x, pc.y - tg.y);
    if (d < 62) {
      tg.done = true;
      G.stats.drops++;
      const bull = d < 24;
      if (bull) G.stats.bullseyes++;
      const pts = bull ? 340 : 220;
      G.score += pts;
      sfx.bullseye();
      burst(pc.x, pc.y, pc.alt + 4, 46, ['#57b06a', '#ffd24d', '#f6efe2', '#e8641e'], 30, 22, 5, 1.3);
      toast(bull ? `🎯 BULLSEYE! +${pts}` : `✉ Delivered! +${pts}`,
        `${G.targets.length - G.stats.drops} villages still waiting`);
      G.nextTarget++;
      updateObjective();
      if (G.nextTarget >= G.targets.length) { winSortie('Every village has its post before noon.'); return; }
    } else {
      sfx.thud();
      burst(pc.x, pc.y, pc.alt + 2, 18, ['#c8b490', '#8a7a5c'], 18, 10, 5, 0.9);
      toast(`📦 ${Math.round(d)} m from the target`, d < 170 ? 'So close — adjust for wind drift' : 'Watch the wind arrow; drop lower and slower');
    }
  }
  if (G.parcelsLeft <= 0 && G.parcels.every((q) => q.landed) && G.nextTarget < G.targets.length) {
    endSortie(false, 'Out of parcels with villages still waiting.');
  }
  updateObjective();
}

// ---- Scoring and flow ------------------------------------------------------
function winSortie(reason) {
  if (G.mode !== 'fly') return;
  const timeBonus = Math.max(0, Math.round(600 - G.time * 1.6));
  const fuelBonus = Math.round(G.fuel * 2.2);
  const hullBonus = Math.round(G.hull * 2.6);
  G.ledger = [];
  if (G.mission === 0) G.ledger.push([`Rings threaded × ${G.stats.rings}`, G.score]);
  if (G.mission === 1) G.ledger.push([`Parcels delivered × ${G.stats.drops} (${G.stats.bullseyes} bullseye)`, G.score]);
  if (G.mission === 2) { G.score += 700; G.ledger.push(['Storm landing', 700]); }
  G.ledger.push(['Time bonus', timeBonus], ['Fuel remaining', fuelBonus], ['Hull intact', hullBonus]);
  G.score += timeBonus + fuelBonus + hullBonus;
  sfx.fanfare();
  burst(G.plane.x, G.plane.y, G.plane.alt + 14, 60, ['#ffd24d', '#57b06a', '#e8641e', '#8fd0ff'], 44, 24, 5, 1.6);
  endSortie(true, reason);
}

function endSortie(won, reason) {
  G.won = won;
  G.endReason = reason;
  if (!won && G.ledger.length === 0) {
    G.ledger = [[G.mission === 0 ? `Rings threaded × ${G.stats.rings}` :
                 G.mission === 1 ? `Parcels delivered × ${G.stats.drops}` : 'Approach flown', G.score]];
  }
  const total = G.score + G.totalScore;
  const par = [1750, 1750, 1250][G.mission] + (G.campaign ? G.mission * 1500 : 0);
  const ratio = won ? total / par : total / (par * 1.6);
  G.grade = !won && ratio < 0.35 ? 'D' :
    ratio >= 1.08 ? 'S' : ratio >= 0.88 ? 'A' : ratio >= 0.66 ? 'B' : ratio >= 0.45 ? 'C' : 'D';
  G.gradeColor = { S: '#ffd24d', A: '#57b06a', B: '#8fd0ff', C: '#e8a13a', D: '#ff6a4a' }[G.grade];
  if (won && (G.best[G.mission] == null || total > G.best[G.mission])) {
    G.best[G.mission] = total;
    try { localStorage.setItem('dawn-courier-best', JSON.stringify(G.best)); } catch { /* ignore */ }
  }
  G.debriefPrompt = G.campaign && won && G.mission < 2
    ? 'ENTER — next sortie   ·   R — fly it again   ·   ESC — title'
    : won ? 'ENTER / R — fly it again   ·   ESC — title'
    : 'ENTER / R — try again   ·   ESC — title';
  G.mode = 'debrief';
}

function startSortie(idx, campaign) {
  G.campaign = campaign;
  G.selected = idx;
  setupMission(idx, campaign && idx > 0);
  prevRingSide = null;
  G.mode = 'brief';
  sfx.click();
}

function toTitle() {
  G.mode = 'title';
  G.campaign = false;
  setupMission(G.selected, false);
  // Title backdrop: a gentle dawn flyby toward the first ring.
  G.weather = 'dawn';
  G.plane = freshPlane(-1900, -2400, 320, 44, 116);
  G.plane.bank = 0.34;
  G.objective = G.rings[0] ? { x: G.rings[0].x, y: G.rings[0].y, alt: G.rings[0].alt } : null;
}

function handleFlowKeys() {
  if (tapped('KeyM')) toast(toggleMute() ? '🔇 Sound off' : '🔊 Sound on');
  if (tapped('KeyH')) G.help = !G.help;
  if (G.help) { if (tapped('Escape')) G.help = false; return; }

  if (G.mode === 'title') {
    if (tapped('ArrowLeft', 'KeyA')) G.selected = (G.selected + 2) % 3;
    if (tapped('ArrowRight', 'KeyD')) G.selected = (G.selected + 1) % 3;
    if (tapped('Digit1')) startSortie(0, false);
    else if (tapped('Digit2')) startSortie(1, false);
    else if (tapped('Digit3')) startSortie(2, false);
    else if (tapped('Enter')) startSortie(0, true);
  } else if (G.mode === 'brief') {
    if (tapped('Enter', 'Space')) { G.mode = 'fly'; sfx.click(); }
    if (tapped('Escape')) toTitle();
  } else if (G.mode === 'fly') {
    if (tapped('KeyP')) G.mode = 'pause';
    if (tapped('KeyR')) startSortie(G.mission, G.campaign);
    if (tapped('Escape')) toTitle();
  } else if (G.mode === 'pause') {
    if (tapped('KeyP', 'Enter')) G.mode = 'fly';
    if (tapped('KeyR')) startSortie(G.mission, G.campaign);
    if (tapped('Escape')) toTitle();
  } else if (G.mode === 'debrief') {
    if (tapped('Escape')) toTitle();
    else if (tapped('KeyR')) startSortie(G.mission, G.campaign);
    else if (tapped('Enter')) {
      if (G.campaign && G.won && G.mission < 2) {
        G.totalScore += G.score;
        startSortie(G.mission + 1, true);
      } else startSortie(G.mission, G.campaign);
    }
  }
}

// Title backdrop autopilot: lazy S-turns over the water, never crashing.
function titleFlyby(dt) {
  const p = G.plane;
  p.bank = Math.sin(G.t * 0.24) * 0.42;
  p.pitch = Math.sin(G.t * 0.31 + 1) * 0.10;
  p.hdg = (p.hdg + p.bank * 15 * dt + 360) % 360;
  const h = p.hdg * DEG, ms = p.spd * 0.514;
  p.x += Math.sin(h) * ms * dt;
  p.y += Math.cos(h) * ms * dt;
  p.alt = 320 + Math.sin(G.t * 0.4) * 36;
  p.vs = Math.cos(G.t * 0.4) * 4;
  if (Math.hypot(p.x, p.y) > 6800) {
    p.hdg = (Math.atan2(-p.x, -p.y) / DEG + 360) % 360;
  }
}

// ---- Screenshot staging ----------------------------------------------------
// ?shot=cover|title|storm|debrief&seed=7 — deterministic frozen scenes.
function stageShot(name) {
  G.shot = name;
  if (name === 'title') {
    toTitle();
    G.t = 14.2;
    G.plane = freshPlane(-1750, -2250, 330, 47, 118);
    G.plane.bank = 0.38; G.plane.pitch = 0.06; G.plane.thr = 0.66;
  } else if (name === 'storm') {
    setupMission(2, false);
    G.mode = 'fly';
    G.t = 31.7; G.time = 96; G.fuel = 26; G.hull = 88; G.score = 0;
    G.plane = freshPlane(-690, -1700, 330, 25, 104);
    G.plane.thr = 0.48; G.plane.bank = -0.30; G.plane.pitch = -0.10; G.plane.vs = -2.4;
    G.gust = 0.72; G.lightning = 0.35;
    toast('⛈ Final approach', 'Crab into the gust — 95 kt, gentle sink');
    G.msgT = 2.2;
    updateObjective();
  } else if (name === 'debrief') {
    setupMission(0, true);
    G.mode = 'fly';
    G.t = 88.4; G.time = 164; G.fuel = 41; G.hull = 93;
    G.plane = freshPlane(1500, 900, 340, 64, 122);
    G.plane.bank = 0.44; G.plane.pitch = 0.08; G.plane.thr = 0.7;
    G.stats.rings = 8;
    G.score = 8 * 170 + 3 * 90;
    for (const r of G.rings) r.done = true;
    G.nextRing = 8;
    winSortie('Eight for eight over the dawn sea.');
    G.mode = 'debrief';
  } else {  // cover — the money shot: banked toward a golden ring at dawn
    setupMission(0, false);
    G.mode = 'fly';
    G.t = 23.6; G.time = 74; G.fuel = 76; G.hull = 100; G.score = 690;
    G.stats.rings = 3;
    G.rings[0].done = G.rings[1].done = G.rings[2].done = true;
    G.nextRing = 3;
    const ring = G.rings[3];
    ring.x = 3950; ring.y = -2650; ring.alt = 318; ring.hdg = 84;
    G.plane = freshPlane(3950 - Math.sin(84 * DEG) * 690, -2650 - Math.cos(84 * DEG) * 690,
                         300, 84, 124);
    G.plane.bank = 0.46; G.plane.pitch = 0.05; G.plane.thr = 0.72; G.plane.vs = 1.8;
    toast('◎ Ring 3 threaded +260', '5 to go — follow the beacon');
    G.msgT = 2.4;
    updateObjective();
    // A few golden motes from the last ring for life.
    const r3 = G.rings[2];
    burst(r3.x, r3.y, r3.alt, 26, ['#ffd24d', '#ffe9a0'], 22, 6, 5, 30);
    for (const pt of G.particles) { pt.life = 20; pt.maxLife = 24; }
  }
}

// ---- Main loop -------------------------------------------------------------
const params = new URLSearchParams(location.search);
G.seed = parseInt(params.get('seed') || '7', 10) || 7;
const shotName = params.get('shot');
if (shotName) stageShot(shotName);
else toTitle();

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (G.shot) dt = 0;                       // frozen dossier frames
  G.t += dt;
  G.shake = Math.max(0, G.shake - dt * 1.7);
  if (G.msgT > 0) G.msgT -= dt;

  handleFlowKeys();
  if (!G.help) {
    if (G.mode === 'title') titleFlyby(dt);
    else if (G.mode === 'fly') { G.time += dt; updateFlight(dt); }
    else if (G.mode === 'brief') { /* plane holds, world breathes */ }
  }
  // Clouds drift with the wind; birds wheel.
  if (dt > 0) {
    const wh = (G.wind.dir + 180) * DEG;
    for (const c of G.clouds) {
      c.x += Math.sin(wh) * 6 * dt; c.y += Math.cos(wh) * 6 * dt;
      if (Math.hypot(c.x - G.plane.x, c.y - G.plane.y) > 15000) {
        c.x = G.plane.x - Math.sin(wh) * 12000 + (Math.random() - 0.5) * 9000;
        c.y = G.plane.y - Math.cos(wh) * 12000 + (Math.random() - 0.5) * 9000;
      }
    }
    for (const b of G.birds) {
      b.a += b.speed * dt;
      b.x = b.cx + Math.cos(b.a) * b.r;
      b.y = b.cy + Math.sin(b.a) * b.r;
    }
    updateParticles(dt);
  }
  updateAudio(G);

  drawScene(ctx, G);
  if (G.mode === 'fly' || G.mode === 'pause') drawHUD(ctx, G);
  if (G.mode === 'title') drawTitle(ctx, G);
  else if (G.mode === 'brief') { drawHUD(ctx, G); drawBrief(ctx, G); }
  else if (G.mode === 'debrief') drawDebrief(ctx, G);
  else if (G.mode === 'pause') drawPaused(ctx, G);
  if (G.help) drawHelp(ctx, G);
  pressed.clear();
}
requestAnimationFrame(frame);
