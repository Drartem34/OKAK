'use strict';
// ============================================================
//  ASHGLYPH — procedural rigs & keyframe animation
// ============================================================

// ---- humanoid ----
const HJ = ['root', 'chest', 'head', 'shL', 'elL', 'haL', 'shR', 'elR', 'haR', 'hiL', 'knL', 'hiR', 'knR'];
const HUMAN_JOINTS = [
  [-1, 0, .95, 0], [0, 0, .42, 0], [1, 0, .36, 0],
  [1, .27, .27, 0], [3, 0, -.32, 0], [4, 0, -.3, 0],
  [1, -.27, .27, 0], [6, 0, -.32, 0], [7, 0, -.3, 0],
  [0, .13, -.02, 0], [9, 0, -.45, 0], [0, -.13, -.02, 0], [11, 0, -.45, 0],
];
// ---- quadruped (wolf / beast) ----
const QJ = ['root', 'neck', 'head', 'jaw', 'flL', 'flLk', 'flR', 'flRk', 'blL', 'blLk', 'blR', 'blRk', 'tail', 'tail2', 'tail3', 'wingL', 'wingR'];
const QUAD_JOINTS = [
  [-1, 0, .7, 0], [0, 0, .12, .55], [1, 0, .1, .4], [2, 0, -.08, .1],
  [0, .22, -.08, .45], [4, 0, -.32, 0], [0, -.22, -.08, .45], [6, 0, -.32, 0],
  [0, .22, -.05, -.45], [8, 0, -.32, 0], [0, -.22, -.05, -.45], [10, 0, -.32, 0],
  [0, 0, .08, -.6], [12, 0, 0, -.5], [13, 0, 0, -.5], [0, .3, .25, .1], [0, -.3, .25, .1],
];

class Rig {
  constructor(joints, names) {
    this.J = joints; this.names = names; this.n = joints.length;
    this.idx = {}; names.forEach((n, i) => this.idx[n] = i);
    this.rot = new Float32Array(this.n * 3);
    this.world = []; for (let i = 0; i < this.n; i++) this.world.push(m4());
    this.parts = [];
    this.rootY = 0;
  }
  part(joint, mesh, ox, oy, oz, sx, sy, sz, col, mat, emis = 0, rx = 0, ry = 0, rz = 0) {
    this.parts.push({ j: this.idx[joint], mesh, ox, oy, oz, sx, sy, sz, col, mat, emis, rx, ry, rz, hidden: false });
    return this.parts[this.parts.length - 1];
  }
  setPose(pose) {
    this.rot.fill(0); this.rootY = pose.y || 0;
    for (const k in pose) { if (k === 'y') continue; const i = this.idx[k]; if (i === undefined) continue; const v = pose[k]; this.rot[i * 3] = v[0]; this.rot[i * 3 + 1] = v[1]; this.rot[i * 3 + 2] = v[2]; }
  }
  compute(x, y, z, yaw, scale) {
    const base = m4trs(_tmpM2, x, y, z, 0, yaw, 0, scale, scale, scale);
    for (let i = 0; i < this.n; i++) {
      const [p, ox, oy, oz] = this.J[i];
      const r = this.rot;
      m4trs(_tmpM, ox, oy + (i === 0 ? this.rootY : 0), oz, r[i * 3], r[i * 3 + 1], r[i * 3 + 2], 1, 1, 1);
      m4mul(this.world[i], p < 0 ? base : this.world[p], _tmpM);
    }
  }
  jointPos(name, ox = 0, oy = 0, oz = 0) { return m4xform(this.world[this.idx[name]], ox, oy, oz); }
  submit(tint, emisAdd = 0, matOverride = -1, shadow = true, flash = 0) {
    const out = m4();
    for (const p of this.parts) {
      if (p.hidden) continue;
      m4trs(_tmpM, p.ox, p.oy, p.oz, p.rx, p.ry, p.rz, p.sx, p.sy, p.sz);
      m4mul(out, this.world[p.j], _tmpM);
      let c = p.col;
      if (tint) c = [c[0] * tint[0], c[1] * tint[1], c[2] * tint[2]];
      if (flash) c = mixc(c, [1, 1, 1], flash);
      R.part(p.mesh, out, c, matOverride >= 0 ? matOverride : p.mat, p.emis + emisAdd, shadow);
    }
  }
}

// ---- keyframe clips ----
// clip: { dur, keys: [[t, pose], ...] } with t normalized 0..1
function samplePose(clip, t) {
  const K = clip.keys;
  if (t <= K[0][0]) return K[0][1];
  if (t >= K[K.length - 1][0]) return K[K.length - 1][1];
  let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++;
  const [t0, a] = K[i], [t1, b] = K[i + 1];
  const u = easeInOut(clamp((t - t0) / (t1 - t0), 0, 1));
  return blendPose(a, b, u);
}
function blendPose(a, b, u) {
  const o = {};
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (k === 'y') { o.y = lerp(a.y || 0, b.y || 0, u); continue; }
    const va = a[k] || Z3, vb = b[k] || Z3;
    o[k] = [lerp(va[0], vb[0], u), lerp(va[1], vb[1], u), lerp(va[2], vb[2], u)];
  }
  return o;
}
const Z3 = [0, 0, 0];

// guard stance (weapon forward, shield up-ish)
const GUARD = { shR: [-.45, 0, -.2], elR: [-1.0, 0, 0], haR: [-.4, 0, 0], shL: [-.35, 0, .15], elL: [-1.1, .3, 0], chest: [.05, 0, 0] };

function locoPose(phase, speed, guard = GUARD, t = 0) {
  // speed: 0 idle, 1 walk, 2 run
  const s = clamp(speed, 0, 2), a = Math.sin(phase), b = Math.cos(phase);
  const legAmp = .45 * Math.min(s, 1) + .25 * Math.max(s - 1, 0);
  const breathe = Math.sin(t * 2) * .03;
  const p = {
    y: -Math.abs(b) * .05 * s + breathe * .3,
    root: [.1 * Math.min(s, 1.5), Math.sin(phase) * .08 * s, 0],
    chest: [(guard.chest ? guard.chest[0] : 0) + breathe + .08 * s, -Math.sin(phase) * .12 * s, 0],
    head: [-.1 * s, Math.sin(phase) * .05, 0],
    hiL: [-a * legAmp, 0, 0], knL: [Math.max(0, a) * legAmp * 1.3 + .05, 0, 0],
    hiR: [a * legAmp, 0, 0], knR: [Math.max(0, -a) * legAmp * 1.3 + .05, 0, 0],
  };
  for (const k of ['shR', 'elR', 'haR', 'shL', 'elL', 'haL']) if (guard[k]) p[k] = guard[k].slice();
  if (p.shL) p.shL[0] += a * .25 * s; else p.shL = [a * .5 * s, 0, .08];
  if (p.shR) p.shR[0] -= a * .15 * s; else p.shR = [-a * .5 * s, 0, -.08];
  if (!p.elL) p.elL = [-.3 - .2 * s, 0, 0];
  if (!p.elR) p.elR = [-.3 - .2 * s, 0, 0];
  return p;
}

const CLIPS = {
  // player light combo
  slash1: { keys: [[0, { ...GUARD }], [.22, { chest: [0, .9, 0], shR: [-.5, 0, -1.4], elR: [-.6, 0, 0], haR: [-.2, 0, 0], shL: [-.4, 0, .2], elL: [-1, 0, 0], root: [0, .3, 0] }],
    [.45, { chest: [.15, -.9, 0], shR: [-1.5, 0, .5], elR: [-.1, 0, 0], haR: [0, 0, 0], shL: [-.2, 0, .4], elL: [-.8, 0, 0], root: [.15, -.4, 0], hiL: [-.4, 0, 0], knL: [.3, 0, 0], hiR: [.3, 0, 0] }],
    [1, { ...GUARD }]] },
  slash2: { keys: [[0, { ...GUARD }], [.2, { chest: [0, -.8, 0], shR: [-1.2, 0, .9], elR: [-1.2, 0, 0], shL: [-.3, 0, .2], elL: [-1, 0, 0], root: [0, -.3, 0] }],
    [.45, { chest: [.15, .9, 0], shR: [-1.3, 0, -1.2], elR: [-.1, 0, 0], shL: [-.3, 0, .3], elL: [-.9, 0, 0], root: [.15, .4, 0], hiR: [-.4, 0, 0], knR: [.3, 0, 0], hiL: [.3, 0, 0] }],
    [1, { ...GUARD }]] },
  slash3: { keys: [[0, { ...GUARD }], [.3, { chest: [-.45, 0, 0], shR: [-2.9, 0, -.2], elR: [-.4, 0, 0], shL: [-2.5, 0, .3], elL: [-.5, 0, 0], root: [-.15, 0, 0], y: .05 }],
    [.5, { chest: [.6, 0, 0], shR: [-1.1, 0, -.1], elR: [0, 0, 0], shL: [-1, 0, .2], elL: [-.2, 0, 0], root: [.35, 0, 0], y: -.18, hiL: [-.8, 0, 0], knL: [.9, 0, 0], hiR: [.5, 0, 0], knR: [.6, 0, 0] }],
    [1, { ...GUARD }]] },
  heavy: { keys: [[0, { ...GUARD }], [.45, { chest: [-.5, .5, 0], shR: [-3, 0, -.4], elR: [-.6, 0, 0], shL: [-2.6, 0, .4], elL: [-.6, 0, 0], root: [-.2, .3, 0], hiL: [-.3, 0, 0], knL: [.3, 0, 0] }],
    [.62, { chest: [.7, -.1, 0], shR: [-.9, 0, -.1], elR: [0, 0, 0], shL: [-.8, 0, .2], elL: [-.1, 0, 0], root: [.45, 0, 0], y: -.25, hiL: [-1, 0, 0], knL: [1.1, 0, 0], hiR: [.6, 0, 0], knR: [.8, 0, 0] }],
    [1, { ...GUARD }]] },
  roll: { keys: [[0, { root: [0, 0, 0], y: 0 }], [.15, { root: [1.2, 0, 0], y: -.35, chest: [.6, 0, 0], hiL: [-1.6, 0, 0], knL: [2, 0, 0], hiR: [-1.6, 0, 0], knR: [2, 0, 0], shL: [-1, 0, 0], shR: [-1, 0, 0], head: [.6, 0, 0] }],
    [.55, { root: [4.3, 0, 0], y: -.45, chest: [.6, 0, 0], hiL: [-1.8, 0, 0], knL: [2.2, 0, 0], hiR: [-1.8, 0, 0], knR: [2.2, 0, 0], shL: [-1, 0, 0], shR: [-1, 0, 0], head: [.6, 0, 0] }],
    [.8, { root: [TAU + .2, 0, 0], y: -.2, hiL: [-.6, 0, 0], knL: [.8, 0, 0], hiR: [-.3, 0, 0], knR: [.5, 0, 0] }],
    [1, { root: [TAU, 0, 0], ...GUARD }]] },
  block: { keys: [[0, { ...GUARD, shL: [-1.35, -.3, .3], elL: [-.6, .9, 0], chest: [.1, .2, 0] }], [1, { ...GUARD, shL: [-1.35, -.3, .3], elL: [-.6, .9, 0], chest: [.1, .2, 0] }]] },
  cast: { keys: [[0, { ...GUARD }], [.35, { chest: [-.2, 0, 0], shL: [-2.4, 0, .5], elL: [-.3, 0, 0], shR: [-.6, 0, -.6], elR: [-1.2, 0, 0], head: [-.3, 0, 0] }],
    [.55, { chest: [.25, 0, 0], shL: [-1.55, 0, -.1], elL: [0, 0, 0], shR: [-.4, 0, -.3], elR: [-1, 0, 0], root: [.1, 0, 0] }], [1, { ...GUARD }]] },
  castBig: { keys: [[0, { ...GUARD }], [.4, { chest: [-.35, 0, 0], shL: [-2.9, 0, .5], elL: [-.2, 0, 0], shR: [-2.9, 0, -.5], elR: [-.2, 0, 0], head: [-.5, 0, 0], y: .05 }],
    [.6, { chest: [.5, 0, 0], shL: [-1.2, 0, .4], elL: [0, 0, 0], shR: [-1.2, 0, -.4], elR: [0, 0, 0], root: [.3, 0, 0], y: -.2, hiL: [-.6, 0, 0], knL: [.8, 0, 0] }], [1, { ...GUARD }]] },
  flask: { keys: [[0, { ...GUARD }], [.3, { shR: [-2.5, .5, .4], elR: [-1.8, 0, 0], head: [-.5, 0, 0], chest: [-.1, 0, 0] }], [.75, { shR: [-2.5, .5, .4], elR: [-1.8, 0, 0], head: [-.6, 0, 0] }], [1, { ...GUARD }]] },
  hit: { keys: [[0, { ...GUARD }], [.25, { chest: [-.5, .3, 0], head: [-.4, 0, 0], root: [-.2, 0, 0], shR: [-.2, 0, -.6], shL: [-.2, 0, .6] }], [1, { ...GUARD }]] },
  stagger: { keys: [[0, { ...GUARD }], [.2, { chest: [-.6, .4, 0], head: [-.5, 0, 0], root: [-.35, 0, .1], shR: [.3, 0, -1], shL: [.3, 0, 1], y: -.1, hiL: [-.5, 0, 0], knL: [.6, 0, 0] }], [.8, { chest: [.5, 0, 0], head: [.4, 0, 0], root: [.3, 0, 0], shR: [.2, 0, -.3], shL: [.2, 0, .3], y: -.25, hiL: [-.8, 0, 0], knL: [1.2, 0, 0], hiR: [-.4, 0, 0], knR: [.7, 0, 0] }], [1, { ...GUARD }]] },
  death: { keys: [[0, {}], [.25, { chest: [-.4, .3, 0], head: [-.5, 0, 0], root: [-.3, 0, 0], shR: [.2, 0, -1], shL: [.2, 0, 1] }],
    [.6, { root: [-1.45, 0, .1], y: -.75, chest: [-.2, 0, 0], head: [-.3, .4, 0], shR: [-2.5, 0, -.6], shL: [-2.7, 0, .7], hiL: [-.3, 0, 0], knL: [.4, 0, 0] }],
    [1, { root: [-1.5, 0, .1], y: -.82, chest: [-.1, 0, 0], head: [-.3, .5, 0], shR: [-2.7, 0, -.7], shL: [-2.8, 0, .8], hiL: [-.2, 0, 0], knL: [.2, 0, 0] }]] },
  kneel: { keys: [[0, { y: -.45, root: [.2, 0, 0], chest: [.35, 0, 0], head: [.4, 0, 0], hiL: [-1.5, 0, 0], knL: [1.5, 0, 0], hiR: [-.2, 0, 0], knR: [1.9, 0, 0], shR: [-.9, 0, -.1], elR: [-.4, 0, 0], shL: [-.4, 0, .1], elL: [-1.2, 0, 0] }], [1, { y: -.45, root: [.2, 0, 0], chest: [.35, 0, 0], head: [.4, 0, 0], hiL: [-1.5, 0, 0], knL: [1.5, 0, 0], hiR: [-.2, 0, 0], knR: [1.9, 0, 0], shR: [-.9, 0, -.1], elR: [-.4, 0, 0], shL: [-.4, 0, .1], elL: [-1.2, 0, 0] }]] },
  riposte: { keys: [[0, { ...GUARD }], [.3, { chest: [-.2, .6, 0], shR: [-1.2, 0, -.6], elR: [-1.9, 0, 0], root: [0, .3, 0] }], [.45, { chest: [.4, -.2, 0], shR: [-1.6, 0, .1], elR: [0, 0, 0], root: [.3, -.1, 0], hiL: [-.7, 0, 0], knL: [.7, 0, 0] }], [.75, { chest: [.4, -.2, 0], shR: [-1.6, 0, .1], elR: [0, 0, 0], root: [.3, -.1, 0], hiL: [-.7, 0, 0], knL: [.7, 0, 0] }], [1, { ...GUARD }]] },
  // enemy humanoid moves
  eSlash: { keys: [[0, {}], [.5, { chest: [-.3, .8, 0], shR: [-2.6, 0, -.8], elR: [-.5, 0, 0], root: [-.1, .3, 0] }], [.65, { chest: [.4, -.7, 0], shR: [-1, 0, .6], elR: [0, 0, 0], root: [.3, -.3, 0], hiL: [-.5, 0, 0], knL: [.5, 0, 0] }], [1, {}]] },
  eThrust: { keys: [[0, {}], [.55, { chest: [-.1, .7, 0], shR: [-.3, 0, -.4], elR: [-2, 0, 0], root: [0, .4, 0], hiR: [.4, 0, 0] }], [.7, { chest: [.3, -.3, 0], shR: [-1.6, 0, 0], elR: [0, 0, 0], root: [.35, -.2, 0], hiL: [-.8, 0, 0], knL: [.6, 0, 0], hiR: [.4, 0, 0] }], [1, {}]] },
  eOverhead: { keys: [[0, {}], [.55, { chest: [-.5, 0, 0], shR: [-3.1, 0, -.2], elR: [-.4, 0, 0], shL: [-3, 0, .2], elL: [-.4, 0, 0], root: [-.2, 0, 0], y: .05 }], [.68, { chest: [.7, 0, 0], shR: [-1, 0, -.1], elR: [0, 0, 0], shL: [-1, 0, .1], elL: [0, 0, 0], root: [.4, 0, 0], y: -.25, hiL: [-.9, 0, 0], knL: [1, 0, 0], hiR: [.4, 0, 0], knR: [.5, 0, 0] }], [1, {}]] },
  eSweep: { keys: [[0, {}], [.5, { chest: [0, 1.3, 0], shR: [-1.3, 0, -1.5], elR: [-.2, 0, 0], shL: [-1.2, 0, -.6], elL: [-.5, 0, 0], root: [0, .6, 0], y: -.1, hiL: [-.4, 0, 0], knL: [.5, 0, 0] }], [.7, { chest: [.1, -1.4, 0], shR: [-1.4, 0, .9], elR: [0, 0, 0], shL: [-1.3, 0, .9], elL: [-.2, 0, 0], root: [.1, -.8, 0], y: -.15, hiR: [-.4, 0, 0], knR: [.5, 0, 0] }], [1, {}]] },
  eCast: { keys: [[0, {}], [.55, { chest: [-.3, 0, 0], shL: [-2.8, 0, .6], elL: [-.3, 0, 0], shR: [-2.8, 0, -.6], elR: [-.3, 0, 0], head: [-.4, 0, 0] }], [.7, { chest: [.3, 0, 0], shL: [-1.5, 0, .2], elL: [0, 0, 0], shR: [-1.5, 0, -.2], elR: [0, 0, 0] }], [1, {}]] },
  eLeap: { keys: [[0, {}], [.3, { y: -.35, chest: [.5, 0, 0], hiL: [-1.2, 0, 0], knL: [1.6, 0, 0], hiR: [-1.2, 0, 0], knR: [1.6, 0, 0], shR: [-3, 0, -.3], shL: [-3, 0, .3] }], [.6, { y: 0, chest: [-.4, 0, 0], shR: [-3.1, 0, -.2], shL: [-3.1, 0, .2], hiL: [-.6, 0, 0], knL: [1, 0, 0], hiR: [-.2, 0, 0], knR: [.6, 0, 0] }], [.75, { y: -.3, chest: [.8, 0, 0], shR: [-.9, 0, 0], shL: [-.9, 0, 0], root: [.4, 0, 0], hiL: [-1, 0, 0], knL: [1.2, 0, 0], hiR: [.5, 0, 0], knR: [.6, 0, 0] }], [1, {}]] },
  // quadruped
  qBite: { keys: [[0, {}], [.45, { root: [-.25, 0, 0], y: -.1, neck: [-.5, 0, 0], head: [-.3, 0, 0], jaw: [.7, 0, 0], flL: [-.5, 0, 0], flR: [-.5, 0, 0], blL: [.4, 0, 0], blR: [.4, 0, 0] }], [.6, { root: [.2, 0, 0], neck: [.4, 0, 0], head: [.2, 0, 0], jaw: [0, 0, 0], flL: [-1, 0, 0], flR: [-1, 0, 0], blL: [.9, 0, 0], blR: [.9, 0, 0] }], [1, {}]] },
  qSwipe: { keys: [[0, {}], [.45, { root: [-.3, .4, .2], flR: [-2.2, 0, -.5], flRk: [-.6, 0, 0], neck: [0, .4, 0] }], [.62, { root: [.15, -.5, -.1], flR: [-1.2, 0, 1.1], flRk: [0, 0, 0], neck: [.2, -.5, 0] }], [1, {}]] },
  qTail: { keys: [[0, {}], [.4, { root: [0, -1, 0], tail: [0, -.8, 0], tail2: [0, -.6, 0], tail3: [0, -.5, 0] }], [.65, { root: [0, 2.6, 0], tail: [0, 1, 0], tail2: [0, .8, 0], tail3: [0, .6, 0] }], [1, { root: [0, TAU, 0] }]] },
  qBreath: { keys: [[0, {}], [.2, { neck: [-.6, 0, 0], head: [-.4, 0, 0], jaw: [.2, 0, 0], root: [-.15, 0, 0], wingL: [0, 0, .8], wingR: [0, 0, -.8] }], [.3, { neck: [.15, 0, 0], head: [.2, 0, 0], jaw: [.9, 0, 0], root: [.05, 0, 0], wingL: [0, 0, .4], wingR: [0, 0, -.4] }], [.85, { neck: [.15, 0, 0], head: [.2, 0, 0], jaw: [.9, 0, 0], root: [.05, 0, 0] }], [1, {}]] },
  qRoar: { keys: [[0, {}], [.3, { root: [-.5, 0, 0], y: .3, neck: [-.9, 0, 0], head: [-.5, 0, 0], jaw: [1, 0, 0], flL: [-1.4, 0, 0], flR: [-1.4, 0, 0], wingL: [0, 0, 1.3], wingR: [0, 0, -1.3] }], [.8, { root: [-.5, 0, 0], y: .3, neck: [-.9, 0, 0], head: [-.5, 0, 0], jaw: [1, 0, 0], flL: [-1.4, 0, 0], flR: [-1.4, 0, 0], wingL: [0, 0, 1.4], wingR: [0, 0, -1.4] }], [1, {}]] },
  qDeath: { keys: [[0, {}], [.4, { root: [0, 0, .4], y: -.2, neck: [.4, 0, 0], head: [.3, 0, 0] }], [1, { root: [0, 0, 1.45], y: -.45, neck: [.6, .3, 0], head: [.5, 0, 0], jaw: [.5, 0, 0], flL: [-.6, 0, 0], blL: [.6, 0, 0], wingL: [0, 0, 1], wingR: [0, 0, -.2] }]] },
};

function quadLoco(phase, speed, t) {
  const s = clamp(speed, 0, 2), a = Math.sin(phase), b = Math.sin(phase + Math.PI / 2);
  const amp = .55 * Math.min(s, 1) + .2 * Math.max(0, s - 1);
  const br = Math.sin(t * 2.2) * .03;
  return {
    y: -Math.abs(Math.cos(phase)) * .04 * s + br * .3,
    root: [.04 * s, 0, 0], neck: [-.1 + br + .1 * s, 0, 0], head: [.1 - .1 * s, Math.sin(t * .7) * .15, 0],
    flL: [a * amp, 0, 0], flLk: [Math.max(0, -a) * amp, 0, 0], flR: [-a * amp, 0, 0], flRk: [Math.max(0, a) * amp, 0, 0],
    blL: [-b * amp, 0, 0], blLk: [-Math.max(0, b) * amp, 0, 0], blR: [b * amp, 0, 0], blRk: [-Math.max(0, -b) * amp, 0, 0],
    tail: [.3 + br, Math.sin(t * 3) * .3, 0], tail2: [-.1, Math.sin(t * 3 - .6) * .3, 0], tail3: [-.1, Math.sin(t * 3 - 1.2) * .3, 0],
    wingL: [0, 0, .15 + Math.sin(t * 1.3) * .1], wingR: [0, 0, -.15 - Math.sin(t * 1.3) * .1],
  };
}

// ---------- rig builders ----------
function buildKnight(look) {
  const r = new Rig(HUMAN_JOINTS, HJ);
  const M = look.metal, D = look.dark, C = look.cloth;
  r.part('root', R.meshes.box, 0, 0, 0, .38, .24, .24, D, MAT.METAL);
  r.part('root', R.meshes.box, 0, -.2, 0, .42, .3, .3, C, MAT.CLOTH); // tabard skirt
  r.part('chest', R.meshes.box, 0, .16, 0, .48, .44, .3, M, MAT.METAL);
  r.part('chest', R.meshes.box, 0, .22, .12, .3, .2, .12, mulc(M, 1.15), MAT.METAL);
  r.cape = r.part('chest', R.meshes.box, 0, -.05, -.18, .44, .82, .05, C, MAT.CLOTH, 0, .15, 0, 0);
  r.part('head', R.meshes.box, 0, .13, 0, .27, .32, .29, M, MAT.METAL);
  r.part('head', R.meshes.box, 0, .14, .15, .2, .05, .03, look.eye || [1, .5, .15], MAT.FIRE, 1.6);
  r.part('head', R.meshes.cone4, 0, .29, 0, .2, .22, .2, D, MAT.METAL);
  r.part('shL', R.meshes.sphere, .02, 0, 0, .27, .22, .27, M, MAT.METAL);
  r.part('shR', R.meshes.sphere, -.02, 0, 0, .27, .22, .27, M, MAT.METAL);
  for (const s of ['L', 'R']) {
    r.part('sh' + s, R.meshes.box, 0, -.16, 0, .13, .32, .13, D, MAT.METAL);
    r.part('el' + s, R.meshes.box, 0, -.15, 0, .12, .3, .12, M, MAT.METAL);
    r.part('ha' + s, R.meshes.box, 0, -.03, 0, .1, .1, .1, D, MAT.METAL);
    r.part('hi' + s, R.meshes.box, 0, -.22, 0, .17, .46, .17, D, MAT.METAL);
    r.part('kn' + s, R.meshes.box, 0, -.22, 0, .15, .46, .15, M, MAT.METAL);
    r.part('kn' + s, R.meshes.box, 0, -.43, .04, .16, .1, .25, D, MAT.METAL);
  }
  // sword
  r.part('haR', R.meshes.box, 0, -.06, 0, .05, .16, .05, hex(0x3a2a20), MAT.BARK);
  r.part('haR', R.meshes.box, 0, -.15, 0, .3, .05, .07, look.gold || hex(0xb8963c), MAT.GOLD);
  r.blade = r.part('haR', R.meshes.box, 0, -.66, 0, .08, .98, .025, look.blade || hex(0xd6dde8), MAT.METAL);
  // shield
  r.shield = r.part('elL', R.meshes.box, .1, -.12, 0, .07, .62, .5, look.shield || hex(0x5a4a3a), MAT.METAL);
  r.part('elL', R.meshes.box, .14, -.12, 0, .02, .2, .2, look.gold || hex(0xb8963c), MAT.GOLD);
  return r;
}

function buildHollow(look) {
  const r = new Rig(HUMAN_JOINTS, HJ);
  const S = look.skin, C = look.cloth;
  r.part('root', R.meshes.box, 0, -.05, 0, .34, .32, .22, C, MAT.CLOTH);
  r.part('chest', R.meshes.box, 0, .14, 0, .38, .42, .22, S, MAT.SKIN);
  r.part('chest', R.meshes.box, 0, .05, .02, .42, .3, .26, C, MAT.CLOTH);
  r.part('head', R.meshes.sphere, 0, .12, .02, .24, .3, .26, S, MAT.BONE);
  r.part('head', R.meshes.box, -.05, .13, .13, .05, .04, .02, look.eye, MAT.FIRE, 2);
  r.part('head', R.meshes.box, .05, .13, .13, .05, .04, .02, look.eye, MAT.FIRE, 2);
  for (const s of ['L', 'R']) {
    r.part('sh' + s, R.meshes.box, 0, -.16, 0, .09, .32, .09, S, MAT.SKIN);
    r.part('el' + s, R.meshes.box, 0, -.15, 0, .08, .3, .08, S, MAT.SKIN);
    r.part('hi' + s, R.meshes.box, 0, -.22, 0, .12, .46, .12, C, MAT.CLOTH);
    r.part('kn' + s, R.meshes.box, 0, -.22, 0, .1, .46, .1, S, MAT.SKIN);
  }
  if (look.weapon === 'axe') {
    r.part('haR', R.meshes.box, 0, -.35, 0, .05, .8, .05, hex(0x4a3628), MAT.BARK);
    r.blade = r.part('haR', R.meshes.box, 0, -.66, .12, .04, .28, .26, hex(0x8a8e94), MAT.METAL);
  } else {
    r.blade = r.part('haR', R.meshes.box, 0, -.45, 0, .07, .75, .025, hex(0x8a8070), MAT.METAL);
  }
  return r;
}

function buildBoneKnight(look) {
  const r = buildKnight({ metal: look.metal, dark: look.dark, cloth: look.cloth, eye: look.eye, blade: look.blade, shield: look.shield, gold: look.gold });
  return r;
}

function buildCultist(look) {
  const r = new Rig(HUMAN_JOINTS, HJ);
  const C = look.cloth, D = look.dark;
  r.part('root', R.meshes.cone, 0, -.95, 0, .9, 1.25, .9, C, MAT.CLOTH);
  r.part('chest', R.meshes.box, 0, .14, 0, .4, .45, .26, C, MAT.CLOTH);
  r.part('head', R.meshes.cone4, 0, -.05, 0, .42, .62, .42, D, MAT.CLOTH, 0, 0, Math.PI / 4, 0);
  r.part('head', R.meshes.box, 0, .1, .1, .14, .06, .04, look.eye, MAT.FIRE, 2.5);
  for (const s of ['L', 'R']) {
    r.part('sh' + s, R.meshes.box, 0, -.16, 0, .14, .34, .14, C, MAT.CLOTH);
    r.part('el' + s, R.meshes.box, 0, -.15, 0, .13, .3, .13, C, MAT.CLOTH);
    r.part('ha' + s, R.meshes.box, 0, -.03, 0, .07, .08, .07, look.skin, MAT.BONE);
  }
  r.part('haR', R.meshes.box, 0, -.1, 0, .05, 1.6, .05, hex(0x2e2420), MAT.BARK);
  r.orb = r.part('haR', R.meshes.sphere, 0, .75, 0, .2, .2, .2, look.magic, MAT.FIRE, 2.5);
  return r;
}

function buildWraith(look) {
  const r = new Rig(HUMAN_JOINTS, HJ);
  const C = look.cloth;
  r.part('root', R.meshes.cone, 0, -1.0, 0, .85, 1.45, .85, C, MAT.GHOST, .4);
  r.part('chest', R.meshes.box, 0, .1, 0, .42, .5, .26, C, MAT.GHOST, .4);
  r.part('head', R.meshes.cone4, 0, -.08, 0, .4, .66, .4, mulc(C, .6), MAT.GHOST, .2, 0, Math.PI / 4, 0);
  r.part('head', R.meshes.box, -.05, .1, .1, .05, .05, .03, look.eye, MAT.FIRE, 3);
  r.part('head', R.meshes.box, .05, .1, .1, .05, .05, .03, look.eye, MAT.FIRE, 3);
  for (const s of ['L', 'R']) {
    r.part('sh' + s, R.meshes.box, 0, -.2, 0, .1, .42, .1, C, MAT.GHOST, .4);
    r.part('el' + s, R.meshes.box, 0, -.2, 0, .08, .42, .08, C, MAT.GHOST, .4);
    r.part('ha' + s, R.meshes.cone4, 0, -.02, 0, .1, .3, .1, look.skin, MAT.BONE, 0, Math.PI, 0, 0);
  }
  return r;
}

function buildWolf(look) {
  const r = new Rig(QUAD_JOINTS, QJ);
  const F = look.fur, D = look.dark;
  r.part('root', R.meshes.box, 0, .05, 0, .5, .45, 1.15, F, MAT.CLOTH);
  r.part('root', R.meshes.box, 0, .2, .3, .55, .35, .5, D, MAT.CLOTH);
  r.part('neck', R.meshes.box, 0, .05, .1, .32, .32, .4, F, MAT.CLOTH, 0, -.4, 0, 0);
  r.part('head', R.meshes.box, 0, .02, .15, .3, .26, .36, F, MAT.CLOTH);
  r.part('head', R.meshes.box, 0, -.02, .38, .16, .14, .25, D, MAT.CLOTH);
  r.part('head', R.meshes.cone4, .1, .2, .05, .1, .18, .08, D, MAT.CLOTH);
  r.part('head', R.meshes.cone4, -.1, .2, .05, .1, .18, .08, D, MAT.CLOTH);
  r.part('head', R.meshes.box, .08, .07, .3, .05, .04, .03, look.eye, MAT.FIRE, 2.5);
  r.part('head', R.meshes.box, -.08, .07, .3, .05, .04, .03, look.eye, MAT.FIRE, 2.5);
  r.part('jaw', R.meshes.box, 0, -.02, .3, .14, .06, .26, D, MAT.CLOTH);
  for (const leg of ['flL', 'flR', 'blL', 'blR']) {
    r.part(leg, R.meshes.box, 0, -.16, 0, .13, .34, .15, F, MAT.CLOTH);
    r.part(leg + 'k', R.meshes.box, 0, -.17, 0, .1, .34, .1, D, MAT.CLOTH);
  }
  r.part('tail', R.meshes.box, 0, 0, -.2, .1, .1, .45, F, MAT.CLOTH, 0, -.5, 0, 0);
  r.part('tail2', R.meshes.box, 0, 0, -.2, .08, .08, .4, D, MAT.CLOTH);
  return r;
}

// Ash'Karon — the moon devourer (scaled quadruped dragon)
function buildBeast(look) {
  const J = QUAD_JOINTS.map(j => j.slice());
  J[0] = [-1, 0, 1.0, 0]; J[1] = [0, 0, .25, .9]; J[2] = [1, 0, .45, .55]; J[3] = [2, 0, -.15, .15];
  J[4] = [0, .5, -.15, .6]; J[5] = [4, 0, -.45, 0]; J[6] = [0, -.5, -.15, .6]; J[7] = [6, 0, -.45, 0];
  J[8] = [0, .45, -.1, -.7]; J[9] = [8, 0, -.45, 0]; J[10] = [0, -.45, -.1, -.7]; J[11] = [10, 0, -.45, 0];
  J[12] = [0, 0, .1, -1.05]; J[13] = [12, 0, -.05, -.9]; J[14] = [13, 0, -.05, -.9];
  J[15] = [0, .45, .55, .25]; J[16] = [0, -.45, .55, .25];
  const r = new Rig(J, QJ);
  const S = look.scale, D = look.dark, H = look.horn, E = look.eye;
  r.part('root', R.meshes.sphere, 0, .1, 0, 1.2, .95, 2.2, S, MAT.METAL);
  r.part('root', R.meshes.box, 0, .45, 0, .5, .3, 1.8, D, MAT.METAL);
  for (let k = 0; k < 6; k++) r.part('root', R.meshes.cone4, 0, .55, .8 - k * .32, .18, .4 - k * .03, .25, H, MAT.BONE);
  r.part('root', R.meshes.sphere, 0, .05, .1, .9, .7, 1.4, look.glow, MAT.FIRE, 1.2); // inner belly glow (seen through cracks)
  r.part('neck', R.meshes.box, 0, .15, .2, .5, .5, .9, S, MAT.METAL, 0, -.6, 0, 0);
  r.part('head', R.meshes.box, 0, .05, .2, .6, .45, .7, S, MAT.METAL);
  r.part('head', R.meshes.box, 0, -.02, .6, .4, .3, .5, D, MAT.METAL);
  r.part('head', R.meshes.cone, .25, .28, -.05, .14, .7, .14, H, MAT.BONE, 0, -1.1, 0, -.4);
  r.part('head', R.meshes.cone, -.25, .28, -.05, .14, .7, .14, H, MAT.BONE, 0, -1.1, 0, .4);
  r.part('head', R.meshes.box, .2, .12, .45, .1, .06, .04, E, MAT.FIRE, 3);
  r.part('head', R.meshes.box, -.2, .12, .45, .1, .06, .04, E, MAT.FIRE, 3);
  r.part('jaw', R.meshes.box, 0, -.05, .45, .36, .12, .6, D, MAT.METAL);
  r.mouth = r.part('jaw', R.meshes.box, 0, .05, .45, .26, .06, .5, look.glow, MAT.FIRE, 2.5);
  for (const leg of ['flL', 'flR', 'blL', 'blR']) {
    r.part(leg, R.meshes.box, 0, -.2, 0, .32, .55, .36, S, MAT.METAL);
    r.part(leg + 'k', R.meshes.box, 0, -.22, .04, .24, .5, .26, D, MAT.METAL);
    r.part(leg + 'k', R.meshes.cone4, 0, -.5, .2, .2, .2, .3, H, MAT.BONE, 0, Math.PI / 2, 0, 0);
  }
  r.part('tail', R.meshes.box, 0, 0, -.45, .45, .4, .95, S, MAT.METAL);
  r.part('tail2', R.meshes.box, 0, 0, -.45, .32, .3, .95, D, MAT.METAL);
  r.part('tail3', R.meshes.box, 0, 0, -.4, .2, .2, .85, S, MAT.METAL);
  r.part('tail3', R.meshes.cone4, 0, 0, -.9, .35, .55, .1, H, MAT.BONE, -Math.PI / 2, 0, 0);
  for (const [w, sd] of [['wingL', 1], ['wingR', -1]]) {
    r.part(w, R.meshes.box, sd * .9, .4, -.2, 1.8, .06, .12, H, MAT.BONE, 0, 0, 0, sd * .3);
    r.part(w, R.meshes.box, sd * .95, .25, -.65, 1.7, .03, .9, look.membrane, MAT.CLOTH, 0, 0, 0, sd * .2);
    r.part(w, R.meshes.box, sd * 1.8, .7, -.5, .08, .05, 1.2, H, MAT.BONE, 0, .4 * sd, 0, 0);
  }
  return r;
}

// ---------- skeletons, critters, horrors, folk ----------
CLIPS.eBow = { keys: [[0, {}], [.45, { chest: [0, -.9, 0], root: [0, -.3, 0], shL: [-1.55, 0, .25], elL: [0, 0, 0], shR: [-1.5, 0, -.35], elR: [-2.1, 0, 0], head: [0, .6, 0] }],
  [.62, { chest: [0, -.95, 0], root: [0, -.3, 0], shL: [-1.55, 0, .25], elL: [0, 0, 0], shR: [-1.3, 0, -.8], elR: [-2.4, 0, 0], head: [0, .6, 0] }],
  [.7, { chest: [0, -.9, 0], root: [0, -.3, 0], shL: [-1.55, 0, .25], elL: [0, 0, 0], shR: [-1.2, 0, .2], elR: [-.4, 0, 0], head: [0, .6, 0] }], [1, {}]] };
CLIPS.slump = { keys: [[0, { y: -.62, root: [-.25, 0, 0], chest: [.55, 0, .1], head: [.6, .2, 0], hiL: [-1.5, .2, 0], knL: [.2, 0, 0], hiR: [-1.4, -.2, 0], knR: [.3, 0, 0], shR: [.1, 0, -.2], elR: [-.3, 0, 0], shL: [.1, 0, .25], elL: [-.2, 0, 0] }], [1, { y: -.62, root: [-.25, 0, 0], chest: [.55, 0, .1], head: [.6, .2, 0], hiL: [-1.5, .2, 0], knL: [.2, 0, 0], hiR: [-1.4, -.2, 0], knR: [.3, 0, 0], shR: [.1, 0, -.2], elR: [-.3, 0, 0], shL: [.1, 0, .25], elL: [-.2, 0, 0] }]] };
CLIPS.sitCross = { keys: [[0, { y: -.66, chest: [.15, 0, 0], head: [.1, 0, 0], hiL: [-1.5, -.5, 0], knL: [2.3, 0, 0], hiR: [-1.5, .5, 0], knR: [2.3, 0, 0], shR: [-.4, 0, -.2], elR: [-1.3, 0, 0], shL: [-.4, 0, .2], elL: [-1.3, 0, 0] }], [1, { y: -.66, chest: [.15, 0, 0], head: [.1, 0, 0], hiL: [-1.5, -.5, 0], knL: [2.3, 0, 0], hiR: [-1.5, .5, 0], knR: [2.3, 0, 0], shR: [-.4, 0, -.2], elR: [-1.3, 0, 0], shL: [-.4, 0, .2], elL: [-1.3, 0, 0] }]] };

function buildSkeleton(look) {
  const r = new Rig(HUMAN_JOINTS, HJ);
  const B = look.bone, D = mulc(B, .62), E = look.eye;
  r.part('root', R.meshes.box, 0, 0, 0, .3, .12, .17, B, MAT.BONE);
  r.part('root', R.meshes.box, 0, .2, -.02, .08, .42, .08, D, MAT.BONE);
  if (look.rag) r.part('root', R.meshes.box, 0, -.17, 0, .34, .32, .2, look.rag, MAT.CLOTH);
  r.part('chest', R.meshes.box, 0, .16, -.05, .08, .5, .08, D, MAT.BONE);
  for (let k = 0; k < 4; k++) r.part('chest', R.meshes.box, 0, .02 + k * .1, .02, .42 - k * .03, .04, .22, B, MAT.BONE);
  r.part('chest', R.meshes.box, 0, .4, 0, .46, .05, .12, B, MAT.BONE); // collar bones
  r.part('head', R.meshes.sphere, 0, .14, 0, .25, .27, .27, B, MAT.BONE);
  r.part('head', R.meshes.box, 0, .02, .07, .17, .07, .14, D, MAT.BONE); // jaw
  r.part('head', R.meshes.box, -.055, .15, .125, .055, .05, .03, E, MAT.FIRE, 2.4);
  r.part('head', R.meshes.box, .055, .15, .125, .055, .05, .03, E, MAT.FIRE, 2.4);
  if (look.helm) { r.part('head', R.meshes.box, 0, .25, 0, .3, .14, .31, look.helm, MAT.METAL); r.part('head', R.meshes.cone4, 0, .38, 0, .1, .2, .1, look.helm, MAT.METAL); }
  for (const s of ['L', 'R']) {
    r.part('sh' + s, R.meshes.sphere, 0, 0, 0, .12, .12, .12, B, MAT.BONE);
    r.part('sh' + s, R.meshes.box, 0, -.16, 0, .07, .32, .07, B, MAT.BONE);
    r.part('el' + s, R.meshes.box, 0, -.15, 0, .06, .3, .06, D, MAT.BONE);
    r.part('ha' + s, R.meshes.box, 0, -.04, 0, .08, .1, .05, B, MAT.BONE);
    r.part('hi' + s, R.meshes.box, 0, -.22, 0, .08, .46, .08, B, MAT.BONE);
    r.part('kn' + s, R.meshes.box, 0, -.22, 0, .07, .46, .07, D, MAT.BONE);
    r.part('kn' + s, R.meshes.box, 0, -.45, .05, .09, .05, .2, B, MAT.BONE);
  }
  const W = look.weapon;
  if (W === 'sword') r.blade = r.part('haR', R.meshes.box, 0, -.5, 0, .07, .82, .025, hex(0x7a6e5e), MAT.METAL);
  else if (W === 'club') {
    r.part('haR', R.meshes.box, 0, -.4, 0, .09, .9, .09, hex(0x4a3628), MAT.BARK);
    r.blade = r.part('haR', R.meshes.box, 0, -.95, 0, .26, .38, .26, hex(0x5a4636), MAT.BARK);
    for (let k = 0; k < 4; k++) r.part('haR', R.meshes.cone4, Math.sin(k * 1.57) * .14, -.95, Math.cos(k * 1.57) * .14, .06, .16, .06, B, MAT.BONE, 0, k * 1.57, Math.PI / 2);
  } else if (W === 'bow') {
    r.part('haL', R.meshes.box, 0, .05, .2, .04, .55, .04, hex(0x5a4030), MAT.BARK, .35, 0, 0);
    r.part('haL', R.meshes.box, 0, -.05, -.2, .04, .55, .04, hex(0x5a4030), MAT.BARK, -.35, 0, 0);
    r.part('haL', R.meshes.box, 0, 0, -.06, .015, .95, .015, hex(0xcfc6b0), MAT.BONE);
  }
  if (look.shield) r.shield = r.part('elL', R.meshes.disc24, .1, -.12, 0, .55, .05, .55, hex(0x4a3a2c), MAT.BARK, 0, 0, 0, Math.PI / 2);
  return r;
}

function buildNecro(look) {
  const r = new Rig(HUMAN_JOINTS, HJ);
  const C = look.robe, D = look.dark, B = look.bone, G2 = look.glow;
  r.part('root', R.meshes.cone, 0, -1.0, 0, 1.0, 1.45, 1.0, D, MAT.CLOTH);
  r.part('root', R.meshes.cone, 0, -.9, 0, .8, 1.2, .8, C, MAT.CLOTH);
  r.part('chest', R.meshes.box, 0, .16, 0, .46, .5, .3, C, MAT.CLOTH);
  for (let k = 0; k < 3; k++) r.part('chest', R.meshes.box, 0, .08 + k * .12, .16, .32 - k * .05, .035, .04, B, MAT.BONE);
  r.part('head', R.meshes.cone4, 0, -.04, -.02, .46, .66, .46, D, MAT.CLOTH, 0, Math.PI / 4, 0);
  r.part('head', R.meshes.sphere, 0, .12, .06, .24, .27, .24, B, MAT.BONE);
  r.part('head', R.meshes.box, -.055, .14, .17, .05, .05, .03, G2, MAT.FIRE, 3);
  r.part('head', R.meshes.box, .055, .14, .17, .05, .05, .03, G2, MAT.FIRE, 3);
  for (let k = 0; k < 5; k++) r.part('head', R.meshes.cone4, (k - 2) * .09, .34 + (2 - Math.abs(k - 2)) * .05, 0, .05, .26 + (2 - Math.abs(k - 2)) * .08, .05, B, MAT.BONE);
  for (const s of ['L', 'R']) {
    r.part('sh' + s, R.meshes.box, 0, -.17, 0, .16, .36, .16, C, MAT.CLOTH);
    r.part('el' + s, R.meshes.cone, 0, -.32, 0, .22, .4, .22, D, MAT.CLOTH);
    r.part('ha' + s, R.meshes.box, 0, -.06, 0, .06, .14, .06, B, MAT.BONE);
  }
  r.part('haR', R.meshes.box, 0, -.1, 0, .05, 2.1, .05, hex(0x2a2220), MAT.BARK);
  r.part('haR', R.meshes.sphere, 0, 1.0, 0, .22, .24, .22, B, MAT.BONE);
  r.orb = r.part('haR', R.meshes.cone4, 0, 1.18, 0, .16, .4, .16, G2, MAT.FIRE, 2.8);
  return r;
}

function buildRabbit(look) {
  const J = QUAD_JOINTS.map(j => j.slice());
  J[0] = [-1, 0, .3, 0]; J[1] = [0, 0, .08, .19]; J[2] = [1, 0, .06, .08]; J[3] = [2, 0, -.04, .05];
  J[4] = [0, .08, -.08, .15]; J[5] = [4, 0, -.1, 0]; J[6] = [0, -.08, -.08, .15]; J[7] = [6, 0, -.1, 0];
  J[8] = [0, .1, -.05, -.15]; J[9] = [8, 0, -.12, 0]; J[10] = [0, -.1, -.05, -.15]; J[11] = [10, 0, -.12, 0];
  J[12] = [0, 0, .05, -.24]; J[13] = [12, 0, 0, -.04]; J[14] = [13, 0, 0, -.04];
  const r = new Rig(J, QJ);
  const F = look.fur, L = look.light;
  r.part('root', R.meshes.sphere, 0, .02, 0, .34, .3, .46, F, MAT.CLOTH);
  r.part('root', R.meshes.sphere, 0, -.04, .04, .24, .2, .3, L, MAT.CLOTH);
  r.part('neck', R.meshes.sphere, 0, .02, .03, .2, .2, .2, F, MAT.CLOTH);
  r.part('head', R.meshes.sphere, 0, .03, .06, .2, .19, .25, F, MAT.CLOTH);
  r.part('head', R.meshes.box, .055, .2, -.02, .05, .3, .08, F, MAT.CLOTH, -.35, 0, .18);
  r.part('head', R.meshes.box, -.055, .2, -.02, .05, .3, .08, F, MAT.CLOTH, -.35, 0, -.18);
  r.eyes = [r.part('head', R.meshes.box, .08, .07, .13, .035, .035, .02, [.06, .04, .04], MAT.CLOTH), r.part('head', R.meshes.box, -.08, .07, .13, .035, .035, .02, [.06, .04, .04], MAT.CLOTH)];
  for (const l of ['flL', 'flR']) r.part(l, R.meshes.box, 0, -.05, .02, .07, .14, .08, F, MAT.CLOTH);
  for (const l of ['blL', 'blR']) { r.part(l, R.meshes.box, 0, -.03, .03, .1, .16, .22, F, MAT.CLOTH); r.part(l + 'k', R.meshes.box, 0, -.02, .06, .07, .05, .2, L, MAT.CLOTH); }
  r.part('tail', R.meshes.sphere, 0, .02, 0, .12, .12, .12, [.9, .9, .88], MAT.CLOTH);
  return r;
}

function buildMimic(look) {
  const J = QUAD_JOINTS.map(j => j.slice());
  J[0] = [-1, 0, 1.15, 0]; J[1] = [0, 0, .22, .55]; J[2] = [1, 0, .12, .38]; J[3] = [2, 0, -.12, .12];
  J[4] = [0, .3, -.1, .42]; J[5] = [4, 0, -.58, 0]; J[6] = [0, -.3, -.1, .42]; J[7] = [6, 0, -.58, 0];
  J[8] = [0, .3, -.05, -.42]; J[9] = [8, 0, -.62, 0]; J[10] = [0, -.3, -.05, -.42]; J[11] = [10, 0, -.62, 0];
  J[12] = [0, 0, .05, -.55]; J[13] = [12, 0, 0, -.3]; J[14] = [13, 0, 0, -.3];
  const r = new Rig(J, QJ);
  const S = look.flesh, B = look.bone, F = look.fur, E = look.eye;
  r.part('root', R.meshes.box, 0, 0, 0, .42, .36, 1.0, S, MAT.SKIN);
  for (let k = 0; k < 6; k++) r.part('root', R.meshes.cone4, 0, .2, .4 - k * .16, .08, .26 + (k % 2) * .1, .08, B, MAT.BONE);
  for (const sd of [-1, 1]) for (let k = 0; k < 5; k++) r.part('root', R.meshes.box, sd * .23, -.02, .32 - k * .14, .04, .34, .05, B, MAT.BONE, 0, 0, sd * .25);
  r.part('root', R.meshes.box, .1, .17, -.15, .3, .08, .45, F, MAT.CLOTH, 0, .3, .2);
  r.part('neck', R.meshes.box, 0, .05, .12, .16, .16, .5, S, MAT.SKIN, -.3, 0, 0);
  r.part('head', R.meshes.box, 0, .04, .18, .3, .26, .48, B, MAT.BONE);
  r.part('head', R.meshes.box, .07, .32, -.05, .06, .5, .1, F, MAT.CLOTH, -.9, 0, .5);
  r.part('head', R.meshes.box, -.08, .3, -.05, .06, .42, .1, F, MAT.CLOTH, -1.3, 0, -.4);
  for (let k = 0; k < 6; k++) r.part('head', R.meshes.box, (k % 3 - 1) * .08, .12 + Math.floor(k / 3) * .06, .3 - Math.floor(k / 3) * .05, .04, .035, .03, E, MAT.FIRE, 3);
  for (let k = 0; k < 5; k++) r.part('head', R.meshes.cone4, (k - 2) * .055, -.1, .38, .03, .1, .03, [.95, .92, .85], MAT.BONE, Math.PI, 0, 0);
  r.part('jaw', R.meshes.box, 0, -.07, .3, .26, .06, .46, B, MAT.BONE);
  r.part('jaw', R.meshes.box, 0, -.02, .28, .18, .04, .36, [.7, .08, .06], MAT.FIRE, .8);
  for (let k = 0; k < 5; k++) r.part('jaw', R.meshes.cone4, (k - 2) * .055, .0, .44 - Math.abs(k - 2) * .03, .03, .11, .03, [.95, .92, .85], MAT.BONE);
  for (const leg of ['flL', 'flR', 'blL', 'blR']) {
    r.part(leg, R.meshes.box, 0, -.29, 0, .1, .6, .1, B, MAT.BONE);
    r.part(leg + 'k', R.meshes.box, 0, -.31, 0, .07, .64, .07, mulc(B, .7), MAT.BONE);
    r.part(leg + 'k', R.meshes.cone4, 0, -.64, .08, .06, .16, .06, [.9, .88, .8], MAT.BONE, Math.PI / 2, 0, 0);
  }
  r.part('tail', R.meshes.box, 0, 0, -.18, .08, .08, .38, S, MAT.SKIN, 0, -.4, 0, 0);
  return r;
}

// simple folk: robes, hoods, packs, blindfolds
function buildFolk(look) {
  const r = new Rig(HUMAN_JOINTS, HJ);
  const C = look.cloth, D = look.dark || mulc(look.cloth, .6), S = look.skin || hex(0xb8a48c);
  r.part('root', R.meshes.cone, 0, -.92, 0, .8, 1.2, .8, C, MAT.CLOTH);
  r.part('chest', R.meshes.box, 0, .15, 0, .42, .46, .26, C, MAT.CLOTH);
  r.part('head', R.meshes.sphere, 0, .12, .02, .23, .27, .24, S, MAT.SKIN);
  if (look.hood !== false) r.part('head', R.meshes.cone4, 0, .02, -.03, .44, .58, .44, D, MAT.CLOTH, 0, Math.PI / 4, 0);
  if (look.blind) r.part('head', R.meshes.box, 0, .14, .1, .26, .06, .1, hex(0xd8d0c0), MAT.CLOTH);
  else { r.part('head', R.meshes.box, -.05, .14, .12, .04, .03, .02, look.eye || [.15, .12, .1], MAT.CLOTH); r.part('head', R.meshes.box, .05, .14, .12, .04, .03, .02, look.eye || [.15, .12, .1], MAT.CLOTH); }
  if (look.beard) r.part('head', R.meshes.cone4, 0, -.02, .1, .2, .3, .1, look.beard, MAT.CLOTH, Math.PI, 0, 0);
  for (const s of ['L', 'R']) {
    r.part('sh' + s, R.meshes.box, 0, -.16, 0, .14, .34, .14, C, MAT.CLOTH);
    r.part('el' + s, R.meshes.box, 0, -.15, 0, .12, .3, .12, D, MAT.CLOTH);
    r.part('ha' + s, R.meshes.box, 0, -.03, 0, .07, .08, .07, S, MAT.SKIN);
    r.part('hi' + s, R.meshes.box, 0, -.22, 0, .14, .44, .14, D, MAT.CLOTH);
    r.part('kn' + s, R.meshes.box, 0, -.22, 0, .12, .44, .12, D, MAT.CLOTH);
  }
  if (look.pack) { r.part('chest', R.meshes.box, 0, .1, -.3, .5, .62, .34, hex(0x5a4430), MAT.BARK); r.part('chest', R.meshes.box, 0, .5, -.3, .56, .1, .4, hex(0x3a2c20), MAT.BARK); }
  if (look.lantern) r.lantern = r.part('haL', R.meshes.box, 0, -.18, 0, .12, .16, .12, [1, .7, .3], MAT.FIRE, 2.6);
  if (look.staff) r.part('haR', R.meshes.box, 0, .1, 0, .05, 1.9, .05, hex(0x3a2a20), MAT.BARK);
  return r;
}
