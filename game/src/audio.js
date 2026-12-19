// Dawn Courier — all sound is synthesised with WebAudio: a puttering radial
// engine, wind rush, rain, and little musical cues. No audio files, no network.

let ctx = null, master = null, engine = null, wind = null, rain = null;
let muted = false;

function noiseBuffer(c, seconds) {
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) {           // pinkish noise, soft on the ears
    const w = Math.random() * 2 - 1;
    last = last * 0.72 + w * 0.28;
    d[i] = last * 2.4;
  }
  return buf;
}

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.85;
  master.connect(ctx.destination);

  // Engine: two detuned saws through a lowpass, pitch follows throttle + rpm.
  const eg = ctx.createGain(); eg.gain.value = 0;
  const ef = ctx.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 420; ef.Q.value = 2.2;
  const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 62;
  const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 31;
  const putter = ctx.createOscillator(); putter.type = 'sine'; putter.frequency.value = 11;
  const putterGain = ctx.createGain(); putterGain.gain.value = 0.35;
  const eg2 = ctx.createGain(); eg2.gain.value = 0.65;
  putter.connect(putterGain); putterGain.connect(eg2.gain);
  o1.connect(ef); o2.connect(ef); ef.connect(eg2); eg2.connect(eg); eg.connect(master);
  o1.start(); o2.start(); putter.start();
  engine = { o1, o2, putter, gain: eg, filter: ef };

  // Wind: looping noise, gain + brightness follow airspeed.
  const wg = ctx.createGain(); wg.gain.value = 0;
  const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 700; wf.Q.value = 0.5;
  const ws = ctx.createBufferSource(); ws.buffer = noiseBuffer(ctx, 2.5); ws.loop = true;
  ws.connect(wf); wf.connect(wg); wg.connect(master); ws.start();
  wind = { gain: wg, filter: wf };

  // Rain: brighter hiss, only in the storm sortie.
  const rg = ctx.createGain(); rg.gain.value = 0;
  const rf = ctx.createBiquadFilter(); rf.type = 'highpass'; rf.frequency.value = 2400;
  const rs = ctx.createBufferSource(); rs.buffer = noiseBuffer(ctx, 1.7); rs.loop = true; rs.playbackRate.value = 1.6;
  rs.connect(rf); rf.connect(rg); rg.connect(master); rs.start();
  rain = { gain: rg };
}

export function updateAudio(G) {
  if (!ctx || !engine) return;
  const t = ctx.currentTime;
  const flying = G.mode === 'fly' || G.mode === 'brief';
  const rpm = 0.35 + G.plane.thr * 0.85;
  engine.o1.frequency.setTargetAtTime(58 * rpm + G.plane.spd * 0.12, t, 0.08);
  engine.o2.frequency.setTargetAtTime(29 * rpm, t, 0.08);
  engine.putter.frequency.setTargetAtTime(9 + rpm * 9, t, 0.08);
  engine.filter.frequency.setTargetAtTime(320 + rpm * 650, t, 0.1);
  engine.gain.gain.setTargetAtTime(flying && !G.plane.crashed ? 0.10 + G.plane.thr * 0.10 : 0.0, t, 0.15);
  wind.gain.gain.setTargetAtTime(flying ? Math.min(0.16, G.plane.spd / 900) : 0, t, 0.2);
  wind.filter.frequency.setTargetAtTime(450 + G.plane.spd * 5, t, 0.2);
  rain.gain.gain.setTargetAtTime(flying && G.weather === 'storm' ? 0.055 : 0, t, 0.4);
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.85;
  return muted;
}
export function isMuted() { return muted; }

function tone(freq, dur, type = 'sine', vol = 0.16, delay = 0, slideTo = null) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + dur + 0.05);
}

function noiseBurst(dur, vol, freq, type = 'lowpass', delay = 0) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const s = ctx.createBufferSource(); s.buffer = noiseBuffer(ctx, dur + 0.1);
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t0); s.stop(t0 + dur + 0.1);
}

export const sfx = {
  ring(n = 0) { const base = 660 * Math.pow(1.122, n); tone(base, 0.35, 'sine', 0.18); tone(base * 1.5, 0.45, 'sine', 0.14, 0.07); tone(base * 2, 0.5, 'triangle', 0.10, 0.14); },
  drop() { tone(900, 0.7, 'sine', 0.10, 0, 240); },
  bullseye() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.4, 'triangle', 0.16, i * 0.09)); },
  splash() { noiseBurst(0.5, 0.20, 900); },
  thud() { noiseBurst(0.28, 0.32, 220); tone(58, 0.3, 'sine', 0.28, 0, 34); },
  scrape() { noiseBurst(0.45, 0.16, 2600, 'bandpass'); },
  stall() { tone(1180, 0.16, 'square', 0.045); },
  click() { tone(740, 0.06, 'triangle', 0.10); },
  refuel() { [392, 494, 587].forEach((f, i) => tone(f, 0.3, 'triangle', 0.13, i * 0.1)); },
  thunder() { noiseBurst(1.6, 0.30, 160); noiseBurst(0.7, 0.14, 700, 'bandpass', 0.05); },
  fanfare() { [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 0.55, 'triangle', 0.17, i * 0.13)); tone(1319, 0.9, 'sine', 0.12, 0.68); },
  crash() { noiseBurst(1.1, 0.42, 320); tone(70, 0.9, 'sine', 0.34, 0, 28); noiseBurst(0.5, 0.2, 1800, 'bandpass', 0.03); },
};
