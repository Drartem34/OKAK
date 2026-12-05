'use strict';
// ============================================================
//  ASHGLYPH — procedural audio (WebAudio, no files)
// ============================================================
const SFX = { ctx: null, vol: .8, musicVol: .55, bossOn: false };

SFX.init = function () {
  if (SFX.ctx) { SFX.ctx.resume?.(); return; }
  try {
    const C = new (window.AudioContext || window.webkitAudioContext)();
    SFX.ctx = C;
    const comp = C.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4; comp.connect(C.destination);
    SFX.master = C.createGain(); SFX.master.gain.value = SFX.vol; SFX.master.connect(comp);
    // reverb
    const len = C.sampleRate * 3.2, ir = C.createBuffer(2, len, C.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    SFX.rev = C.createConvolver(); SFX.rev.buffer = ir;
    SFX.revGain = C.createGain(); SFX.revGain.gain.value = .45; SFX.rev.connect(SFX.revGain); SFX.revGain.connect(SFX.master);
    SFX.sfx = C.createGain(); SFX.sfx.gain.value = 1; SFX.sfx.connect(SFX.master); SFX.sfx.connect(SFX.rev);
    SFX.music = C.createGain(); SFX.music.gain.value = SFX.musicVol; SFX.music.connect(SFX.master); SFX.music.connect(SFX.rev);
    const nb = C.createBuffer(1, C.sampleRate * 2, C.sampleRate), nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    SFX.noiseBuf = nb;
    SFX.ambient();
  } catch (e) { SFX.ctx = null; }
};
SFX.setVol = function (v) { SFX.vol = v; if (SFX.master) SFX.master.gain.value = v; };
SFX.setMusic = function (v) { SFX.musicVol = v; if (SFX.music) SFX.music.gain.value = v; };

const _t = () => SFX.ctx.currentTime;
function _env(g, t, a, d, peak) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(peak, .0002), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
function tone(f, dur, type = 'sine', vol = .3, o = {}) {
  if (!SFX.ctx) return; const C = SFX.ctx, t = _t() + (o.delay || 0);
  const osc = C.createOscillator(), g = C.createGain();
  osc.type = type; osc.frequency.setValueAtTime(f, t);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + dur);
  if (o.detune) osc.detune.value = o.detune;
  let node = osc;
  if (o.lp) { const fl = C.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = o.lp; fl.Q.value = o.q || 1; node.connect(fl); node = fl; }
  node.connect(g); g.connect(o.dest || SFX.sfx);
  _env(g, t, o.a || .005, dur, vol);
  osc.start(t); osc.stop(t + dur + (o.a || .005) + .05);
}
function noise(dur, vol = .3, o = {}) {
  if (!SFX.ctx) return; const C = SFX.ctx, t = _t() + (o.delay || 0);
  const src = C.createBufferSource(); src.buffer = SFX.noiseBuf; src.loop = true;
  const f = C.createBiquadFilter(); f.type = o.type || 'bandpass'; f.Q.value = o.q || 1;
  f.frequency.setValueAtTime(o.f || 1000, t); if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + dur);
  const g = C.createGain();
  src.connect(f); f.connect(g); g.connect(o.dest || SFX.sfx);
  _env(g, t, o.a || .005, dur, vol);
  src.start(t, Math.random()); src.stop(t + dur + (o.a || .005) + .05);
}

SFX.ambient = function () {
  const C = SFX.ctx;
  // drone
  const dg = C.createGain(); dg.gain.value = .07; dg.connect(SFX.music);
  const lp = C.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260; lp.connect(dg);
  for (const [f, dt] of [[55, 0], [55.3, 7], [82.4, -5], [41.2, 3]]) { const o = C.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = dt; o.connect(lp); o.start(); }
  const lfo = C.createOscillator(), lg = C.createGain(); lfo.frequency.value = .05; lg.gain.value = 120; lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
  SFX.droneGain = dg;
  // wind
  const ws = C.createBufferSource(); ws.buffer = SFX.noiseBuf; ws.loop = true;
  const wf = C.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 500; wf.Q.value = .7;
  const wg = C.createGain(); wg.gain.value = .045; ws.connect(wf); wf.connect(wg); wg.connect(SFX.music); ws.start();
  const wl = C.createOscillator(), wlg = C.createGain(); wl.frequency.value = .09; wlg.gain.value = 300; wl.connect(wlg); wlg.connect(wf.frequency); wl.start();
  SFX.windGain = wg; SFX.windFilter = wf;
  // surf breaking under the sea cliffs (gain follows distance to the brink)
  const ss = C.createBufferSource(); ss.buffer = SFX.noiseBuf; ss.loop = true; ss.playbackRate.value = .5;
  const sf = C.createBiquadFilter(); sf.type = 'lowpass'; sf.frequency.value = 420; sf.Q.value = .4;
  const sg = C.createGain(); sg.gain.value = 0; ss.connect(sf); sf.connect(sg); sg.connect(SFX.music); ss.start();
  const sl = C.createOscillator(), slg = C.createGain(); sl.frequency.value = .11; slg.gain.value = 260; sl.connect(slg); slg.connect(sf.frequency); sl.start();
  SFX.surfGain = sg;
  // distant bells
  const bell = () => {
    if (!SFX.bossOn) {
      const base = pick([146.8, 174.6, 196, 130.8, 220]);
      for (const [m, v] of [[1, .05], [2.76, .025], [5.4, .012], [8.93, .006]]) tone(base * m, 4.5, 'sine', v, { dest: SFX.music, a: .01 });
    }
    setTimeout(bell, 9000 + Math.random() * 14000);
  };
  setTimeout(bell, 4000);
};

// boss music: slow war drums, choir pad, ostinato
SFX.bossMusic = function (on, kind) {
  if (!SFX.ctx) return;
  SFX.bossOn = on;
  if (SFX._bossTimer) { clearInterval(SFX._bossTimer); SFX._bossTimer = null; }
  if (SFX._pad) { const t = _t(); SFX._pad.g.gain.setTargetAtTime(0, t, .8); const p = SFX._pad; setTimeout(() => p.oscs.forEach(o => o.stop()), 4000); SFX._pad = null; }
  if (SFX.droneGain) SFX.droneGain.gain.setTargetAtTime(on ? .02 : .07, _t(), 1);
  if (!on) return;
  const C = SFX.ctx;
  const g = C.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(.09, _t(), 1.5); g.connect(SFX.music);
  const f = C.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 1.2; f.connect(g);
  const f2 = C.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = 1400; f2.connect(g);
  const chords = kind === 'karon' ? [[73.4, 87.3, 110, 146.8], [69.3, 87.3, 103.8, 138.6], [65.4, 82.4, 98, 130.8], [69.3, 82.4, 110, 164.8]] : [[73.4, 87.3, 110, 146.8], [58.3, 87.3, 116.5, 146.8], [65.4, 98, 130.8, 155.6], [55, 82.4, 110, 138.6]];
  const oscs = [];
  for (let i = 0; i < 4; i++) for (let d = -1; d <= 1; d += 2) { const o = C.createOscillator(); o.type = 'sawtooth'; o.frequency.value = chords[0][i] * 2; o.detune.value = d * 9; o.connect(i < 2 ? f : f2); o.start(); oscs.push({ o, i }); }
  SFX._pad = { g, oscs: oscs.map(x => x.o) };
  let beat = 0;
  const bpm = kind === 'karon' ? 84 : 76, spb = 60 / bpm;
  SFX._bossTimer = setInterval(() => {
    const bar = Math.floor(beat / 8), ch = chords[bar % 4];
    if (beat % 8 === 0) oscs.forEach(({ o, i }) => o.frequency.setTargetAtTime(ch[i] * 2, _t(), .3));
    const b = beat % 8;
    if (b === 0 || b === 3 || b === 6) { tone(62, .7, 'sine', .38, { to: 38, dest: SFX.music }); noise(.25, .12, { type: 'lowpass', f: 300, dest: SFX.music }); }
    if (b === 4) { noise(.35, .14, { type: 'bandpass', f: 180, q: .8, dest: SFX.music }); tone(90, .4, 'triangle', .15, { to: 60, dest: SFX.music }); }
    tone(ch[0] * (b % 2 ? 1 : 2), spb * .45, 'square', .035, { lp: 500, dest: SFX.music });
    beat++;
  }, spb * 1000 / 2);
};

// ---------- effects ----------
SFX.swing = (k = 1) => noise(.18 / k, .22, { f: 2400 * k, f2: 500, q: 2, a: .02 });
SFX.roll = () => { noise(.3, .18, { type: 'lowpass', f: 600, f2: 200, a: .02 }); };
SFX.step = (run) => noise(.06, run ? .08 : .05, { type: 'lowpass', f: 380 + Math.random() * 100, a: .002 });
SFX.flaskStart = () => { for (let i = 0; i < 5; i++) tone(500 + Math.random() * 600, .06, 'sine', .05, { delay: i * .07 + .2 }); };
SFX.heal = () => { [523, 659, 784, 1046].forEach((f, i) => tone(f, .9, 'sine', .07, { delay: i * .06, a: .02 })); };
SFX.guard = () => tone(220, .08, 'triangle', .08, { to: 180 });
SFX.deny = () => tone(130, .15, 'square', .06, { to: 90, lp: 800 });
SFX.charge = (i) => { const f = [220, 330, 440, 110][i]; tone(f, .5, 'sawtooth', .05, { to: f * 2, lp: 1500 }); noise(.5, .06, { f: 800, f2: 3000, a: .2 }); };
SFX.spell = (i) => {
  if (i === 0) { noise(.6, .3, { type: 'lowpass', f: 1200, f2: 300, a: .01 }); tone(180, .4, 'sawtooth', .1, { to: 90, lp: 900 }); }
  if (i === 1) { for (let k = 0; k < 6; k++) noise(.05, .3, { type: 'highpass', f: 3000, delay: k * .04 }); tone(1800, .3, 'square', .05, { to: 300, lp: 4000 }); }
  if (i === 2) { [1200, 1500, 1800, 2400, 3000].forEach((f, k) => tone(f, .8, 'sine', .05, { delay: k * .03 })); noise(.6, .2, { type: 'highpass', f: 4000, f2: 1500 }); }
  if (i === 3) { tone(90, 2, 'sawtooth', .12, { to: 30, lp: 400 }); noise(2, .1, { f: 300, f2: 60, a: .5 }); }
};
SFX.hit = (boss) => { noise(.12, .35, { type: 'lowpass', f: boss ? 900 : 1600, a: .002 }); tone(boss ? 70 : 110, .2, 'sine', .3, { to: 40 }); };
SFX.clang = () => { [880, 1312, 1775, 2390].forEach((f, i) => tone(f * (1 + Math.random() * .02), .5 - i * .08, 'sine', .07)); noise(.05, .2, { type: 'highpass', f: 3000 }); };
SFX.parry = () => { [1320, 1980, 2640, 3520].forEach((f, i) => tone(f, 1.1, 'sine', .08 - i * .012)); noise(.1, .3, { type: 'highpass', f: 2000 }); };
SFX.hurt = () => { tone(160, .25, 'sawtooth', .12, { to: 70, lp: 700 }); noise(.15, .25, { type: 'lowpass', f: 900 }); };
SFX.crit = () => { tone(55, 1, 'sawtooth', .2, { to: 30, lp: 300 }); noise(.4, .3, { type: 'lowpass', f: 400, delay: .35 }); tone(80, .6, 'sine', .4, { to: 30, delay: .38 }); };
SFX.slam = (s = 1) => { tone(60 / Math.sqrt(s), .8, 'sine', .45, { to: 25 }); noise(.5, .35, { type: 'lowpass', f: 700, f2: 120 }); };
SFX.boom = (s = 1) => { tone(70 / s, 1.2, 'sine', .5, { to: 22 }); noise(1.1 * s, .45, { type: 'lowpass', f: 1500, f2: 80 }); };
SFX.dissolve = (boss) => { noise(boss ? 3 : 1.2, .12, { f: 3000, f2: 300, q: 3, a: .1 }); if (boss) [146.8, 220, 293.7, 440].forEach((f, i) => tone(f, 4, 'sine', .06, { delay: i * .25, a: .5 })); };
SFX.death = (type) => { tone(type === 'wolf' ? 300 : 120, .5, 'sawtooth', .1, { to: 60, lp: 600 }); };
SFX.alert = (type) => { if (type === 'wolf') tone(400, .6, 'sawtooth', .07, { to: 600, lp: 1200 }); else if (type === 'wraith') { tone(900, 1, 'sine', .06, { to: 700 }); tone(1350, 1, 'sine', .04, { to: 1000 }); } else tone(140, .4, 'sawtooth', .08, { to: 100, lp: 500 }); };
SFX.bossWindup = (s) => tone(90 / s, .4, 'sawtooth', .08, { to: 140 / s, lp: 600 });
SFX.zap = () => { noise(.12, .3, { type: 'highpass', f: 2500 }); tone(2400, .12, 'square', .04, { to: 600, lp: 5000 }); };
SFX.orb = () => tone(300, .5, 'sine', .08, { to: 700 });
SFX.scream = () => { for (let i = 0; i < 4; i++) tone(700 + i * 230, .9, 'sawtooth', .04, { to: 400 + i * 100, lp: 2500 }); };
SFX.voidHum = () => tone(40 + Math.random() * 20, .3, 'sine', .15);
SFX.fireLoop = () => noise(.3, .12, { type: 'lowpass', f: 900, a: .05 });
SFX.roar = () => { tone(80, 2.2, 'sawtooth', .3, { to: 45, lp: 600, a: .1 }); tone(120, 2, 'sawtooth', .2, { to: 60, lp: 800, a: .1 }); noise(2.2, .3, { type: 'lowpass', f: 600, f2: 200, a: .2 }); };
SFX.blink = () => tone(1200, .25, 'sine', .06, { to: 300 });
SFX.levelUp = () => { [392, 523, 659, 784, 1046].forEach((f, i) => tone(f, 1.2, 'triangle', .08, { delay: i * .09, a: .02 })); };
SFX.rest = () => { [146.8, 220, 293.7, 349.2, 440].forEach((f, i) => tone(f, 3, 'sine', .07, { delay: i * .15, a: .3 })); noise(1.5, .1, { type: 'lowpass', f: 800, a: .3 }); };
SFX.ui = () => tone(660, .06, 'triangle', .05);
SFX.pickup = () => { [880, 1175, 1568].forEach((f, i) => tone(f, .5, 'sine', .07, { delay: i * .07 })); };
SFX.gate = () => { noise(1.5, .2, { f: 400, f2: 1600, a: .3 }); tone(110, 1.5, 'sine', .15, { a: .3 }); };
SFX.splash = () => { noise(1.4, .3, { type: 'lowpass', f: 1800, f2: 220, a: .01 }); noise(.5, .18, { type: 'bandpass', f: 600, q: .6, a: .005 }); tone(55, .9, 'sine', .25, { to: 30, a: .01 }); };
SFX.fallCry = () => { noise(1.1, .07, { type: 'bandpass', f: 900, f2: 2400, q: 2, a: .05 }); tone(220, .9, 'sawtooth', .04, { to: 140, lp: 900, a: .05 }); };
SFX.youDied = () => { tone(73.4, 4, 'sawtooth', .18, { lp: 400, a: .3 }); tone(87.3, 4, 'sawtooth', .12, { lp: 400, a: .3 }); tone(36.7, 4, 'sine', .3, { a: .3 }); };
SFX.victory = () => { [293.7, 370, 440, 587.3, 740, 880].forEach((f, i) => tone(f, 5, 'sine', .07, { delay: i * .2, a: .4 })); };

// ---------- dread & rpg ----------
SFX.wHit = (el) => {
  if (el === 'fire') { noise(.5, .25, { type: 'lowpass', f: 1400, f2: 250 }); tone(140, .35, 'sawtooth', .08, { to: 70, lp: 800 }); }
  else if (el === 'frost') { [1500, 1900, 2500].forEach((f, k) => tone(f, .5, 'sine', .04, { delay: k * .03 })); noise(.3, .12, { type: 'highpass', f: 4000 }); }
  else if (el === 'storm') SFX.zap();
  else if (el === 'void') { tone(70, .7, 'sine', .2, { to: 30 }); noise(.5, .1, { f: 300, f2: 80 }); }
  else if (el === 'blood') { noise(.25, .25, { type: 'lowpass', f: 600, f2: 200 }); tone(90, .3, 'sine', .2, { to: 50 }); }
  else if (el === 'bone') { for (let k = 0; k < 4; k++) noise(.04, .2, { type: 'bandpass', f: 1800 + k * 300, q: 4, delay: k * .03 }); }
  else if (el === 'soul') { [660, 880, 990].forEach((f, k) => tone(f, .9, 'sine', .04, { to: f * .7, delay: k * .05 })); }
  else if (el === 'rot') { noise(.6, .15, { type: 'lowpass', f: 500, f2: 150, a: .05 }); tone(55, .5, 'sawtooth', .06, { lp: 300 }); }
};
SFX.rattle = () => { for (let k = 0; k < 7; k++) noise(.035, .16, { type: 'bandpass', f: 1400 + Math.random() * 1600, q: 5, delay: k * .045 + Math.random() * .02 }); };
SFX.boneSpike = () => { noise(.12, .2, { type: 'bandpass', f: 900, q: 2 }); tone(220, .15, 'square', .03, { to: 90, lp: 900 }); };
SFX.arrow = () => { noise(.18, .12, { type: 'highpass', f: 2500, f2: 6000 }); tone(500, .1, 'triangle', .03, { to: 200 }); };
SFX.shriek = () => {
  for (let i = 0; i < 5; i++) tone(500 + i * 170, 1.3, 'sawtooth', .07, { to: 1200 + i * 300, lp: 3500, a: .02 });
  noise(1.2, .3, { type: 'bandpass', f: 1800, f2: 600, q: 1.5 }); tone(60, 1, 'sine', .4, { to: 30 });
};
SFX.heartbeat = () => { tone(52, .16, 'sine', .45, { to: 38 }); tone(48, .2, 'sine', .35, { to: 34, delay: .2 }); };
SFX.whisper = () => {
  if (!SFX.ctx) return;
  for (let k = 0; k < 5; k++) noise(rnd(.15, .4), .045, { type: 'bandpass', f: rnd(1800, 4200), q: 6, delay: k * rnd(.12, .3), a: .05 });
  tone(rnd(180, 260), 1.4, 'sine', .015, { to: rnd(120, 180), delay: .2, a: .4 });
};
SFX.caw = (d = 5) => { const v = clamp(.12 - d * .006, .02, .12); for (let k = 0; k < 2; k++) { tone(900, .18, 'sawtooth', v, { to: 600, lp: 2200, delay: k * .26 }); noise(.16, v, { type: 'bandpass', f: 1500, q: 3, delay: k * .26 }); } };
SFX.anvil = (d = 5) => { const v = clamp(.09 - d * .003, .01, .09); [1250, 1890, 2650].forEach((f, i) => tone(f, .5 - i * .1, 'sine', v)); noise(.04, v * 2, { type: 'highpass', f: 3000 }); };
SFX.voice = (f = 300) => { for (let k = 0; k < 4; k++) tone(f * rnd(.85, 1.2), .09, 'triangle', .03, { lp: 1600, delay: k * .09 }); };
SFX.silence = (sec) => {
  if (!SFX.ctx) return; const t = _t();
  for (const g of [SFX.droneGain, SFX.windGain]) if (g) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(.003, t, .4); g.gain.setTargetAtTime(g === SFX.droneGain ? .07 : .045, t + sec, 2); }
};
SFX.bloodMoon = () => { tone(41, 4, 'sawtooth', .2, { lp: 300, a: .8 }); tone(43.6, 4, 'sawtooth', .16, { lp: 300, a: .8 }); [293.7, 277.2].forEach((f, i) => tone(f, 3, 'sine', .04, { delay: 1 + i * .6, a: .5 })); };
SFX.childHum = () => { [523, 494, 440, 392].forEach((f, i) => tone(f, .6, 'sine', .025, { delay: .4 + i * .45, a: .1 })); };
const _death = SFX.death;
SFX.death = (type) => { if (type === 'rabbit') tone(1400, .25, 'sine', .06, { to: 700 }); else if (type === 'skeleton' || type === 'skelArcher' || type === 'skelBrute') SFX.rattle(); else _death(type); };
