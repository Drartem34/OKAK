'use strict';
// ============================================================
//  ASHGLYPH — combat, spells, projectiles, particles & fx
// ============================================================

// ---------------- particles ----------------
const FX = { parts: [], flashes: [], decals: [], rings: [], bolts: [], texts: [] };
const S_ = (c) => symCode(c);
const RUNE = () => 6 * 32 + Math.floor(Math.random() * 24);

FX.add = function (o) {
  if (FX.parts.length > 5000) FX.parts.shift();
  const p = Object.assign({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, max: 1, col: [1, 1, 1], emis: 1, size: 1, mat: MAT.SYM, glyph: S_('*'), grav: 0, drag: 0, fade: true, swirl: null }, o);
  p.max = p.life; FX.parts.push(p); return p;
};
FX.light = function (x, y, z, rad, col, inten, decay) { FX.flashes.push({ x, y, z, rad, col, inten, decay, t: 0 }); };

FX.update = function (dt) {
  const P = FX.parts;
  for (let i = P.length - 1; i >= 0; i--) {
    const p = P[i];
    p.life -= dt;
    if (p.life <= 0) { P[i] = P[P.length - 1]; P.pop(); continue; }
    if (p.swirl) { // pulled toward a point, spiraling
      const s = p.swirl, dx = s.x - p.x, dz = s.z - p.z, dy = s.y - p.y, d = Math.hypot(dx, dz) + .01;
      p.vx += (dx / d * s.k - dz / d * s.k * .8) * dt; p.vz += (dz / d * s.k + dx / d * s.k * .8) * dt; p.vy += dy * dt * 2;
    }
    if (p.leaf) { // tumbling leaf: bob, flip glyph, settle on the ground
      const t = G.time + p.ph;
      p.vy = Math.sin(t * 2.6) * .8 - .35;
      p.glyph = p.leaf[(Math.floor(t * 5) % 3 + 3) % 3];
      const gy = World.groundY(p.x, p.z) + .06;
      if (p.y < gy) { p.y = gy; p.vx *= .92; p.vz *= .92; }
    }
    p.vy -= p.grav * dt;
    const dr = 1 - p.drag * dt; p.vx *= dr; p.vy *= dr; p.vz *= dr;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    if (p.grav > 0) { const gy = World.groundY(p.x, p.z) + .05; if (p.y < gy) { p.y = gy; p.vy *= -.25; p.vx *= .6; p.vz *= .6; } }
  }
  for (let i = FX.flashes.length - 1; i >= 0; i--) {
    const f = FX.flashes[i]; f.t += dt; f.inten -= f.decay * dt;
    if (f.inten <= 0) FX.flashes.splice(i, 1);
  }
  for (let i = FX.rings.length - 1; i >= 0; i--) { const r = FX.rings[i]; r.t += dt; if (r.t > r.dur) FX.rings.splice(i, 1); }
  for (let i = FX.bolts.length - 1; i >= 0; i--) { const b = FX.bolts[i]; b.t += dt; if (b.t > b.dur) FX.bolts.splice(i, 1); }
  for (let i = FX.decals.length - 1; i >= 0; i--) { const d = FX.decals[i]; d.t += dt; if (d.t > d.dur) FX.decals.splice(i, 1); }
};

FX.draw = function () {
  for (const p of FX.parts) {
    const k = p.fade ? p.life / p.max : 1;
    const e = p.emis * (p.fade ? .4 + .6 * k : 1);
    const c = p.col;
    const f = p.mat === MAT.SYM || p.mat === MAT.RUNE ? Math.max(.25, k) : k;
    R.point(p.x, p.y, p.z, c[0] * f, c[1] * f, c[2] * f, e, p.size, p.mat, p.glyph);
  }
  for (const f of FX.flashes) R.light(f.x, f.y, f.z, f.rad, f.col[0], f.col[1], f.col[2], Math.max(0, f.inten));
  // expanding rings (shockwaves, nova)
  for (const r of FX.rings) {
    const u = r.t / r.dur, rad = lerp(r.r0, r.r1, easeOut(u)), e = r.emis * (1 - u);
    R.dynPrim(PRIM.ringThin, r.x, r.y + .08, r.z, 0, r.t * 2, 0, rad * 2, 1, rad * 2, r.col, r.mat, e);
  }
  // lightning bolts: jagged polylines re-randomized every frame
  for (const b of FX.bolts) {
    const pts = [];
    const n = Math.max(3, Math.floor(dist2(b.a[0], b.a[2], b.b[0], b.b[2]) * 1.6));
    for (let i = 0; i <= n; i++) {
      const t = i / n, j = (i === 0 || i === n) ? 0 : .55;
      pts.push([lerp(b.a[0], b.b[0], t) + rnd(-j, j), lerp(b.a[1], b.b[1], t) + rnd(-j, j) * .7, lerp(b.a[2], b.b[2], t) + rnd(-j, j)]);
    }
    const e = 3 * (1 - b.t / b.dur);
    R.ribbon(pts, .09, b.col, MAT.BOLT, e, true);
    R.ribbon(pts, .09, b.col, MAT.BOLT, e, false);
  }
  for (const d of FX.decals) {
    const u = d.t / d.dur, a = d.fadeIn ? Math.min(1, d.t / d.fadeIn) : 1;
    const e = d.emis * a * (u > .7 ? (1 - u) / .3 : 1);
    R.dynPrim(d.prim || PRIM.ring32, d.x, d.y + .06, d.z, 0, d.spin ? d.t * d.spin : 0, 0, d.r * 2, 1, d.r * 2, d.col, d.mat || MAT.RUNE, e);
  }
};

// ----- spawners -----
FX.blood = function (x, y, z, dir, n = 14, col = [.75, .05, .05]) {
  for (let i = 0; i < n; i++) {
    const a = dir + rnd(-.9, .9), s = rnd(2, 6);
    FX.add({ x, y, z, vx: Math.sin(a) * s, vy: rnd(1, 5), vz: Math.cos(a) * s, life: rnd(.4, 1.1), col, emis: .2, grav: 14, mat: MAT.BLOOD, glyph: 0, size: 1 });
  }
};
FX.sparks = function (x, y, z, n = 16, col = [1, .85, .4]) {
  for (let i = 0; i < n; i++) {
    const a = rnd(0, TAU), s = rnd(3, 9);
    FX.add({ x, y, z, vx: Math.sin(a) * s, vy: rnd(1, 7), vz: Math.cos(a) * s, life: rnd(.15, .45), col, emis: 3, grav: 18, glyph: S_(pick(['*', '+', '·', '×'])) });
  }
  FX.light(x, y, z, 5, col, 1.5, 7);
};
FX.ember = function (x, y, z) {
  FX.add({ x, y, z, vx: rnd(-.4, .4), vy: rnd(.8, 2), vz: rnd(-.4, .4), life: rnd(.4, 1), col: [1, rnd(.35, .6), .1], emis: 2.5, mat: MAT.FIRE, glyph: 0, drag: .5 });
};
FX.splash = function (x, y, z) {
  for (let i = 0; i < 70; i++) { const a = rnd(0, TAU), v = rnd(1.5, 6); FX.add({ x: x + rnd(-.4, .4), y: y + .1, z: z + rnd(-.4, .4), vx: Math.sin(a) * v * .45, vy: rnd(3, 9), vz: Math.cos(a) * v * .45, life: rnd(.6, 1.4), col: [.7, .82, .92], emis: .6, glyph: S_(pick(['~', '°', '·', '*', 'o'])), grav: 14, drag: .4 }); }
  for (let i = 0; i < 3; i++) FX.rings.push({ x, y: y + .05, z, r0: .3, r1: 2.5 + i * 1.8, t: -i * .18, dur: .9 + i * .25, col: [.6, .75, .9], emis: 1, mat: MAT.SYM });
};
FX.dust = function (x, y, z) {
  for (let i = 0; i < 2; i++) FX.add({ x: x + rnd(-.2, .2), y: y + .05, z: z + rnd(-.2, .2), vx: rnd(-.6, .6), vy: rnd(.2, .6), vz: rnd(-.6, .6), life: .5, col: [.45, .42, .38], emis: 0, glyph: S_('.'), drag: 2 });
};
FX.chargeSpark = function (p, k) {
  const a = rnd(0, TAU), r = rnd(.6, 1.2);
  FX.add({ x: p[0] + Math.sin(a) * r, y: p[1] + rnd(-.3, .6), z: p[2] + Math.cos(a) * r, vx: -Math.sin(a) * r * 3, vy: rnd(-.5, .5), vz: -Math.cos(a) * r * 3, life: .3, col: [1, .7, .3], emis: 2.5 + k * 3, glyph: S_(pick(['·', '*', '+'])) });
};
FX.telegraph = function (e) {
  const h = e.rig.jointPos(e.def.kind === 'human' ? 'head' : 'head', 0, .5, 0);
  FX.add({ x: h[0] + rnd(-.2, .2), y: h[1] + .3 * e.scale, z: h[2] + rnd(-.2, .2), vy: 1.5, life: .25, col: [1, .2, .1], emis: 3.5, glyph: S_('!'), size: 1 });
};
FX.slamImpact = function (x, y, z, s = 1) {
  for (let i = 0; i < 40 * s; i++) {
    const a = rnd(0, TAU), v = rnd(2, 8) * s;
    FX.add({ x, y: y + .1, z, vx: Math.sin(a) * v, vy: rnd(2, 7) * s, vz: Math.cos(a) * v, life: rnd(.4, 1.1), col: [.6, .55, .5], emis: .1, grav: 16, glyph: S_(pick(['.', '·', '°', '#', '%'])), drag: .5 });
  }
  for (let i = 0; i < 14 * s; i++) { const a = rnd(0, TAU); FX.add({ x, y: y + .1, z, vx: Math.sin(a) * 6, vy: rnd(.5, 3), vz: Math.cos(a) * 6, life: .35, col: [1, .7, .35], emis: 3, glyph: S_('*'), grav: 10 }); }
  FX.rings.push({ x, y, z, r0: .3, r1: 3.5 * s, t: 0, dur: .45, col: [1, .75, .4], emis: 2.5, mat: MAT.SYM });
  FX.light(x, y + 1, z, 7 * s, [1, .7, .4], 2, 5);
  SFX.slam(s);
};
FX.critBurst = function (x, y, z) {
  for (let i = 0; i < 70; i++) {
    const a = rnd(0, TAU), v = rnd(3, 12), u = rnd(-1, 1);
    FX.add({ x, y, z, vx: Math.sin(a) * v, vy: u * v * .6 + 2, vz: Math.cos(a) * v, life: rnd(.3, .8), col: i % 3 ? [.85, .06, .06] : [1, .9, .7], emis: i % 3 ? .4 : 4, grav: 12, mat: i % 3 ? MAT.BLOOD : MAT.SYM, glyph: S_('×'), drag: 1 });
  }
  FX.light(x, y, z, 9, [1, .25, .2], 3, 4);
  R.post.flash = .35; R.post.flashCol = [1, .2, .15];
};
FX.dissolve = function (e) {
  // ash glyphs drifting up from every part of the body
  const n = e.boss ? 600 : 90;
  for (let i = 0; i < n; i++) {
    const p = e.rig.parts[Math.floor(Math.random() * e.rig.parts.length)];
    const w = e.rig.world[p.j];
    const pos = m4xform(w, p.ox + rnd(-.5, .5) * p.sx, p.oy + rnd(-.5, .5) * p.sy, p.oz + rnd(-.5, .5) * p.sz);
    FX.add({ x: pos[0], y: pos[1], z: pos[2], vx: rnd(-.5, .5), vy: rnd(.5, 2.5), vz: rnd(-.5, .5), life: rnd(1, 2.6), col: i % 4 ? [.85, .8, .7] : [1, .55, .2], emis: i % 4 ? .6 : 2.5, glyph: i % 5 ? S_(pick(['.', '°', '·', '*'])) : RUNE(), mat: MAT.SYM, drag: .6 });
  }
  FX.light(e.x, e.y + 1, e.z, 6 * e.scale, [1, .6, .3], 1.4, 1);
  SFX.dissolve(e.boss);
};
FX.blink = function (x, y, z) {
  for (let i = 0; i < 50; i++) {
    const a = rnd(0, TAU), v = rnd(1, 4);
    FX.add({ x: x + Math.sin(a) * .3, y: y + rnd(0, 2), z: z + Math.cos(a) * .3, vx: Math.sin(a) * v, vy: rnd(-1, 2), vz: Math.cos(a) * v, life: rnd(.3, .8), col: [.8, .35, 1], emis: 3, glyph: RUNE(), mat: MAT.SYM, drag: 2 });
  }
  FX.light(x, y + 1, z, 6, [.8, .3, 1], 2, 4);
};
FX.heal = function (p) {
  for (let i = 0; i < 60; i++) {
    const a = rnd(0, TAU), r = rnd(.2, 1.2);
    FX.add({ x: p.x + Math.sin(a) * r, y: p.y + rnd(0, .4), z: p.z + Math.cos(a) * r, vy: rnd(1.5, 3.5), life: rnd(.6, 1.3), col: [1, .78, .35], emis: 2.5, glyph: S_(pick(['+', '·', '*', '°'])), drag: 1 });
  }
  FX.light(p.x, p.y + 1, p.z, 6, [1, .75, .35], 2, 2);
};
FX.castAura = function (p, S) {
  const a = rnd(0, TAU), r = rnd(.8, 1.6);
  FX.add({ x: p.x + Math.sin(a) * r, y: p.y + .1, z: p.z + Math.cos(a) * r, vx: -Math.sin(a) * r * 1.5, vy: rnd(1, 3), vz: -Math.cos(a) * r * 1.5, life: .5, col: S.col, emis: 3, glyph: RUNE(), mat: MAT.SYM, drag: 1 });
  if (!p._circle || p._circle.t > p._circle.dur) { p._circle = { x: p.x, y: p.y, z: p.z, r: 1.6, t: 0, dur: S.cast + .3, col: S.col, emis: 2.2, spin: 2, fadeIn: .15 }; FX.decals.push(p._circle); }
  p._circle.x = p.x; p._circle.z = p.z; p._circle.y = p.y;
};
FX.boneBurst = function (e) {
  for (let i = 0; i < 40; i++) { const a = rnd(0, TAU), v = rnd(1.5, 5); FX.add({ x: e.x, y: e.y + rnd(.4, 1.4) * e.scale, z: e.z, vx: Math.sin(a) * v, vy: rnd(1, 4), vz: Math.cos(a) * v, life: rnd(.4, .9), col: [.88, .84, .74], emis: .3, grav: 14, glyph: S_(pick(['†', '°', '·', '%', '¤'])), mat: MAT.SYM }); }
  FX.decals.push({ x: e.x, y: World.groundY(e.x, e.z), z: e.z, r: .9 * e.scale, t: 0, dur: 6, col: [.5, .48, .42], emis: .1, mat: MAT.BONE, prim: PRIM.disc24 });
};
FX.stain = function (x, y, z) { // death stain marker
  for (let i = 0; i < 3; i++) FX.add({ x: x + rnd(-.3, .3), y: y + rnd(.1, .8), z: z + rnd(-.3, .3), vy: rnd(.4, 1), life: rnd(.6, 1.2), col: [.4, 1, .6], emis: 2, glyph: S_(pick(['°', '·', '*'])) });
};

// ---------------- combat core ----------------
const Combat = {};
Combat.targetsOf = function (a) {
  if (a.team === 0) return G.enemies.filter(e => !e.dead && !e.phased);
  const out = G.player.state === 'dead' ? [] : [G.player];
  for (const al of G.allies) if (!al.dead && !al.phased) out.push(al);
  return out;
};
Combat.arc = function (a, range, arc, cb) {
  for (const t of Combat.targetsOf(a)) {
    const d = dist2(a.x, a.z, t.x, t.z) - t.r;
    if (d > range) continue;
    const ang = Math.abs(wrapAng(Math.atan2(t.x - a.x, t.z - a.z) - a.face));
    if (ang > arc / 2 && d > .4) continue;
    if (Math.abs(t.y - a.y) > 3 * Math.max(1, a.scale)) continue;
    cb(t);
  }
};

Combat.damage = function (t, dmg, src, o = {}) {
  const fromYaw = src ? Math.atan2(t.x - src.x, t.z - src.z) : 0;
  if (t === G.player) return Combat.hurtPlayer(dmg, src, fromYaw, o);
  // enemy
  if (t.dead || t.state === 'collapsed' || t.state === 'rise') return 'none';
  const P = G.player, fx = Inv.fx, byP = src === P, melee = byP && !o.spell;
  if (t.hexT > 0) dmg *= 1.3;
  if (byP || (src && src.ally)) {
    if (t.def.undead) dmg *= 1 + (fx.undead || 0);
    if (fx.lowHp && P.hp < P.maxHp / 3) dmg *= 1 + fx.lowHp;
    if (o.crit) dmg *= 1 + (fx.crit || 0);
  }
  if (melee && fx.wInf === 'bone') o.poise = (o.poise || 10) * 1.5;
  t.lastHit = { fire: !!o.fire, crit: !!o.crit, heavy: !!o.heavy };
  const front = Math.abs(wrapAng(fromYaw + Math.PI - t.face)) < 1.1;
  if (t.guardUp && front && !o.crit && !o.spell && t.state !== 'attack' && t.state !== 'stagger' && (o.poise || 0) < 50) {
    FX.sparks(t.x + Math.sin(t.face) * .5, t.y + 1.1, t.z + Math.cos(t.face) * .5, 12, [.8, .9, 1]);
    SFX.clang(); t.hp -= dmg * .12; t.hpShow = 3;
    t.poise -= (o.poise || 10) * .5;
    if (t.poise <= 0) { t.guardUp = false; t.setState('stagger'); t.poise = t.poiseMax; setTimeout(() => t.guardUp = true, 4500); UI.banner('ЗАХИСТ ПРОБИТО', 'crit'); }
    if (src === G.player) { src.stamina -= 8; src.setState('hit'); src.vx = -Math.sin(src.face) * 3; src.vz = -Math.cos(src.face) * 3; }
    G.hitstop = Math.max(G.hitstop, .05);
    return 'blocked';
  }
  t.hp -= dmg; t.flash = 1; t.hpShow = 4;
  if (melee) Combat.onMelee(t, dmg, o);
  UI.dmgNum(t.x, t.y + 2 * t.scale, t.z, dmg, o.crit ? 'crit' : o.spell ? 'spell' : '');
  if ((!o.spell || o.blood) && !t.def.rise) FX.blood(t.x, t.y + 1 * t.scale, t.z, fromYaw, o.crit ? 30 : 12, t.type === 'wraith' ? [.5, .7, 1] : t.type === 'karon' ? [1, .45, .1] : [.75, .05, .05]);
  else if (!o.spell) for (let i = 0; i < (o.crit ? 24 : 9); i++) { const a = fromYaw + rnd(-1, 1), v = rnd(2, 5); FX.add({ x: t.x, y: t.y + 1.1 * t.scale, z: t.z, vx: Math.sin(a) * v, vy: rnd(1, 4), vz: Math.cos(a) * v, life: rnd(.3, .7), col: [.9, .86, .76], emis: .3, grav: 14, glyph: S_(pick(['·', '°', '†'])) }); }
  if (!o.spell) { SFX.hit(t.boss); G.hitstop = Math.max(G.hitstop, o.crit ? .15 : .06); G.shake = Math.max(G.shake, .18); }
  if (!t.aggro && !t.boss && !t.def.critter) { t.aggro = true; t.setState('chase'); }
  if (t.hp <= 0) { if (o.crit && t.state === 'crit') return 'hit'; Combat.kill(t, src); return 'kill'; }
  if (t.state !== 'crit') {
    t.poise -= o.poise || 10;
    if (t.poise <= 0) {
      t.poise = t.poiseMax;
      t.setState(t.boss ? 'stagger' : 'hit');
      if (t.boss) UI.banner('СТРАЖА ПОХИТНУЛО', 'crit');
      t.vx = Math.sin(fromYaw) * (o.kb || 1) * 2 / t.scale; t.vz = Math.cos(fromYaw) * (o.kb || 1) * 2 / t.scale;
    }
  }
  if (t.boss) UI.bossHit();
  return 'hit';
};

Combat.hurtPlayer = function (dmg, src, fromYaw, o) {
  const P = G.player;
  if (G.god || P.state === 'dead' || P.state === 'rest' || P.state === 'gate') return 'none';
  if (P.iframes > 0) { if (!o.aoe) UI.dodgeFx(); return 'dodged'; }
  const fx = Inv.fx;
  dmg *= (1 - (fx.def || 0)) * (G.incense > 0 ? .75 : 1) * (Dread.blood > 0 ? 1.15 : 1);
  if (fx.aInf === 'void' && Math.random() < .1) { FX.blink(P.x, P.y, P.z); UI.toast('Удар провалився в ніщо'); return 'dodged'; }
  const front = src ? Math.abs(wrapAng(fromYaw + Math.PI - P.face)) < 1.2 : false;
  if (P.state === 'block' && front && !o.unblockable) {
    if (P.parryT > 0 && src && src.team === 1 && !o.ranged && !src.def.noCrit && src.state === 'attack' && (!src.boss || src.type === 'warden')) {
      // PARRY
      src.setState('parried'); src.vx = -Math.sin(src.face) * 2; src.vz = -Math.cos(src.face) * 2;
      FX.sparks(P.x + Math.sin(P.face) * .6, P.y + 1.2, P.z + Math.cos(P.face) * .6, 40, [1, .95, .6]);
      SFX.parry(); G.hitstop = .2; G.shake = .4; R.post.flash = .25; R.post.flashCol = [1, .9, .6];
      UI.banner('ПАРИРУВАННЯ', 'parry');
      return 'parried';
    }
    const cost = dmg * 1.1;
    P.stamina -= cost; P.staminaDelay = .8;
    FX.sparks(P.x + Math.sin(P.face) * .6, P.y + 1.1, P.z + Math.cos(P.face) * .6, 14, [1, .8, .5]);
    SFX.clang(); G.hitstop = .06;
    if (P.stamina < 0) {
      P.stamina = 0; P.setState('stagger'); UI.banner('ЗАХИСТ ПРОБИТО', 'bad');
      P.vx = Math.sin(fromYaw) * 4; P.vz = Math.cos(fromYaw) * 4;
      P.hp -= dmg * .3;
    } else { P.hp -= dmg * .12; P.vx = Math.sin(fromYaw) * 2; P.vz = Math.cos(fromYaw) * 2; P.x += P.vx * .06; P.z += P.vz * .06; }
    if (P.hp <= 0) P.die(src ? src.def?.name : '');
    return 'blocked';
  }
  P.hp -= dmg; P.hurtFlash = 1; P.healPending = 0;
  if (src && src.team === 1 && !o.ranged && !src.dead && fx.aInf) Combat.armorReact(src);
  if (o.drain && src) { P.mana = Math.max(0, P.mana - 15); }
  if (o.burn) P.burn = Math.max(P.burn || 0, o.burn);
  FX.blood(P.x, P.y + 1.1, P.z, fromYaw, 16);
  SFX.hurt(); G.shake = Math.max(G.shake, .45); G.hitstop = Math.max(G.hitstop, .08);
  R.post.flash = .22; R.post.flashCol = [.7, 0, 0];
  if (P.hp <= 0) { P.die(src?.def?.name || o.cause || ''); return 'kill'; }
  if (['cast', 'flask', 'attack'].includes(P.state) && dmg < 18 && P.state === 'attack' && PATTACKS[P.atk].poise > 40) return 'hit'; // hyper armor on heavy
  const heavy = dmg >= 30 || o.kb >= 4;
  P.setState(heavy ? 'stagger' : 'hit');
  P.vx = Math.sin(fromYaw) * (o.kb || 2) * (heavy ? 2 : 1.2); P.vz = Math.cos(fromYaw) * (o.kb || 2) * (heavy ? 2 : 1.2);
  return 'hit';
};

Combat.onMelee = function (t, dmg) {
  const P = G.player, fx = Inv.fx;
  P.mana = Math.min(P.maxMana, P.mana + 3 + (fx.mana || 0) + (fx.wInf === 'soul' ? 4 : 0));
  if (fx.leech) P.hp = Math.min(P.maxHp, P.hp + dmg * fx.leech);
  if (fx.hpPen) P.hp = Math.max(1, P.hp - 1);
  switch (fx.wInf) {
    case 'fire': t.burn = Math.max(t.burn, 2.5); t.burnMul = .7 * (1 + (fx.fire || 0)); t.lastHit.fire = true; break;
    case 'frost': t.slow = Math.max(t.slow, 2); if (!t.boss && Math.random() < .12) { t.frozen = 1; t.frozenKind = 'ice'; } break;
    case 'storm': if (Math.random() < .3) {
      let nb = null, nd = 5; for (const o of G.enemies) { if (o === t || o.dead || o.phased || o.def.critter) continue; const d = dist2(t.x, t.z, o.x, o.z); if (d < nd) { nd = d; nb = o; } }
      if (nb) { FX.bolts.push({ a: [t.x, t.y + 1.1 * t.scale, t.z], b: [nb.x, nb.y + 1.1 * nb.scale, nb.z], t: 0, dur: .3, col: [.55, .85, 1] }); setTimeout(() => Combat.damage(nb, dmg * .35, P, { spell: true, poise: 10 }), 40); SFX.zap(); }
    } break;
    case 'void': if (Math.random() < .2) { t.hp -= dmg * .25; FX.blink(t.x, t.y, t.z); if (!t.boss) { const a = Math.atan2(P.x - t.x, P.z - t.z); [t.x, t.z] = World.resolve(t.x + Math.sin(a) * .8, t.z + Math.cos(a) * .8, t.r, true); } } break;
    case 'rot': t.poison = Math.max(t.poison || 0, 4); t.poisonDps = 4.5; break;
  }
};
Combat.armorReact = function (src) {
  const P = G.player;
  switch (Inv.fx.aInf) {
    case 'fire': src.burn = Math.max(src.burn, 2.5); src.burnMul = .6; break;
    case 'frost': src.slow = Math.max(src.slow, 2.5); break;
    case 'storm': FX.bolts.push({ a: [P.x, P.y + 1.4, P.z], b: [src.x, src.y + 1.1 * src.scale, src.z], t: 0, dur: .3, col: [.55, .85, 1] }); Combat.damage(src, 16 * P.spellMul, P, { spell: true, poise: 15 }); SFX.zap(); break;
    case 'rot': src.poison = Math.max(src.poison || 0, 4); src.poisonDps = 4; break;
  }
};
Combat.kill = function (e, src) {
  if (e.dead) return;
  const P = G.player, fx = Inv.fx;
  if (e.ally) { e.dead = true; e.hp = 0; e.deathT = 0; e.setState('dead'); return; }
  const lh = e.lastHit || {};
  const gain = e.ashGiven ? 0 : Math.round(e.def.ash * (1 + (G.ngPlus || 0) * .5) * (1 + (fx.ash || 0)) * (Dread.blood > 0 ? 1.5 : 1) * (e.summoned || e.riser ? .3 : 1));
  if (gain) { e.ashGiven = true; P.ash += gain; UI.ashGain(gain); }
  // bones that remember how to stand
  if (e.def.rise && (e.rises || 0) < (e.def.maxRise || 2) && !lh.fire && !lh.crit && !lh.heavy && !(e.burn > 0) && !fx.noRise) { e.collapse(); return; }
  e.dead = true; e.hp = 0; e.deathT = 0; e.setState('dead'); e.phased = false;
  SFX.death(e.type);
  if (P.lock === e) P.lock = null;
  G.kills = (G.kills || 0) + 1;
  if (!e.summoned && !e.riser) Loot.roll(e);
  if (e.graveT > 0 && !e.boss && !e.def.critter) Allies.raise(e.x, e.z);
  if (e.poison > 0) for (const o of G.enemies) if (o !== e && !o.dead && dist2(o.x, o.z, e.x, e.z) < 3.2) { o.poison = Math.max(o.poison || 0, 4); o.poisonDps = e.poisonDps || 5; }
  if (e.boss) G.onBossDefeated(e);
};
const Allies = {};
Allies.raise = function (x, z) {
  G.allies = G.allies.filter(a => !a.dead);
  if (G.allies.length >= 4) G.allies[0].life = 0;
  const a = new Enemy('skeleton', x, z, { ally: true, rise: true });
  G.allies.push(a);
  FX.add({ x, y: World.groundY(x, z) + 2, z, vy: 1, life: 1.4, col: [.5, 1, .8], emis: 3, glyph: S_('†'), size: 1 });
  UI.hint('grave', 'Чари Могили піднімають убитих. Кістяки служать тобі 45 секунд.');
};

// ---------------- projectiles ----------------
const Proj = { list: [] };
Proj.add = function (o) { Proj.list.push(Object.assign({ life: 3, r: .4, team: 0, hit: new Set() }, o)); };
Proj.update = function (dt) {
  for (let i = Proj.list.length - 1; i >= 0; i--) {
    const p = Proj.list[i];
    p.life -= dt;
    if (p.delay > 0) { p.delay -= dt; p.vx *= .96; p.vz *= .96; p.vy *= .9; }
    else if (p.seek && p.team === 0) { // homing souls hunt the nearest foe
      if (!p.tgt || p.tgt.dead || p.tgt.phased) { let b = null, bd = 16; for (const e of G.enemies) { if (e.dead || e.phased || e.def.critter || e.disguised || p.hit.has(e)) continue; const d = dist2(p.x, p.z, e.x, e.z); if (d < bd) { bd = d; b = e; } } p.tgt = b; }
      const sp = Math.max(9, Math.hypot(p.vx, p.vz) + dt * 10);
      if (p.tgt) { const t = p.tgt, dx = t.x - p.x, dz = t.z - p.z, dy = t.y + 1.1 * t.scale - p.y, d = Math.hypot(dx, dz, dy) + .01; p.vx = lerp(p.vx, dx / d * sp, dt * p.seek); p.vz = lerp(p.vz, dz / d * sp, dt * p.seek); p.vy = lerp(p.vy, dy / d * sp, dt * p.seek); }
      else p.vy = lerp(p.vy, 0, dt * 2);
    }
    if (p.home && p.team === 1) { // homing orbs
      const P = G.player, dx = P.x - p.x, dz = P.z - p.z, d = Math.hypot(dx, dz) + .01;
      const sp = Math.hypot(p.vx, p.vz);
      p.vx = lerp(p.vx, dx / d * sp, dt * p.home); p.vz = lerp(p.vz, dz / d * sp, dt * p.home);
      p.vy = lerp(p.vy, (P.y + 1.1 - p.y) * 2, dt * 2);
    }
    if (p.grav) p.vy -= p.grav * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.trailT = (p.trailT || 0) + dt;
    if (p.kind === 'comet') {
      for (let k = 0; k < 3; k++) FX.add({ x: p.x + rnd(-.15, .15), y: p.y + rnd(-.15, .15), z: p.z + rnd(-.15, .15), vx: rnd(-.6, .6) - p.vx * .05, vy: rnd(0, 1.2), vz: rnd(-.6, .6) - p.vz * .05, life: rnd(.25, .6), col: [1, rnd(.3, .65), .08], emis: 2.6, mat: MAT.FIRE, glyph: 0, drag: 1 });
    } else if (p.kind === 'orb') {
      if (Math.random() < .7) FX.add({ x: p.x, y: p.y, z: p.z, vx: rnd(-.3, .3), vy: rnd(-.3, .3), vz: rnd(-.3, .3), life: .4, col: [.8, .3, 1], emis: 2.5, glyph: RUNE(), mat: MAT.SYM });
    } else if (p.kind === 'wbolt' || p.kind === 'wsoul') {
      const el = p.w.elem; for (let k = 0; k < (p.kind === 'wbolt' ? 3 : 1); k++) Weave.part(el, { x: p.x + rnd(-.15, .15), y: p.y + rnd(-.15, .15), z: p.z + rnd(-.15, .15), vx: rnd(-.5, .5) - p.vx * .05, vy: rnd(-.2, .8), vz: rnd(-.5, .5) - p.vz * .05, life: rnd(.2, .5), drag: 1 });
    } else if (p.kind === 'bomb') {
      if (Math.random() < .6) FX.add({ x: p.x, y: p.y + .2, z: p.z, vy: rnd(.5, 1.5), life: .3, col: [1, .7, .3], emis: 3, glyph: S_('*') });
    } else if (p.kind === 'meteor') {
      for (let k = 0; k < 4; k++) FX.add({ x: p.x + rnd(-.4, .4), y: p.y + rnd(-.4, .4), z: p.z + rnd(-.4, .4), vx: rnd(-1, 1), vy: rnd(1, 3), vz: rnd(-1, 1), life: rnd(.3, .8), col: [1, rnd(.25, .55), .05], emis: 2.5, mat: MAT.FIRE, glyph: 0, drag: .8 });
    }
    // collision
    let boom = p.life <= 0;
    const gy = World.groundY(p.x, p.z);
    if (p.y < gy + .1) boom = p.kind === 'arrow' ? 'silent' : true;
    if (!boom) {
      const targets = p.team === 0 ? G.enemies : [G.player, ...G.allies];
      for (const t of targets) {
        if (t.dead || t.phased || p.hit.has(t) || (p.team === 0 && (t.def.critter || t.disguised) && p.kind === 'wsoul')) continue;
        if (dist2(p.x, p.z, t.x, t.z) < p.r + t.r && p.y > t.y - .2 && p.y < t.y + 2.4 * t.scale) {
          if (p.onHit) { p.hit.add(t); p.onHit(p, t); boom = 'silent'; }
          else if (p.kind === 'orb') { p.hit.add(t); Combat.damage(t, p.dmg, p.src, { ranged: true, kb: 2, cause: 'чари культиста' }); FX.blink(p.x, p.y, p.z); boom = 'silent'; }
          else boom = true;
          break;
        }
      }
    }
    for (const c of World.nearCols(p.x, p.z)) {
      if (c.t === 'c' && dist2(p.x, p.z, c.x, c.z) < c.r + p.r * .5 && p.y < gy + 3) { boom = true; break; }
    }
    if (boom) {
      if (boom !== 'silent') p.onBoom && p.onBoom(p);
      Proj.list.splice(i, 1);
    }
  }
};
Proj.draw = function () {
  for (const p of Proj.list) {
    if (p.kind === 'comet') { R.dynPrim(PRIM.sphere, p.x, p.y, p.z, G.time * 5, G.time * 7, 0, .7, .7, .7, [1, .7, .3], MAT.FIRE, 3.5); R.light(p.x, p.y, p.z, 7, 1, .55, .2, 1.8); }
    else if (p.kind === 'orb') { R.dynPrim(PRIM.sphere, p.x, p.y, p.z, 0, G.time * 6, 0, .5, .5, .5, [.85, .35, 1], MAT.FIRE, 3); R.light(p.x, p.y, p.z, 5, .8, .3, 1, 1.2); }
    else if (p.kind === 'meteor') { R.dynPrim(PRIM.sphere, p.x, p.y, p.z, G.time * 3, G.time * 2, 0, 1.4, 1.4, 1.4, [1, .5, .15], MAT.FIRE, 3); R.light(p.x, p.y, p.z, 10, 1, .45, .1, 2); }
    else if (p.kind === 'wbolt') { const E = p.w.E, s = .6 * p.w.giant; R.dynPrim(PRIM.sphere, p.x, p.y, p.z, G.time * 5, G.time * 7, 0, s, s, s, E.col, E.mat === MAT.VOID ? MAT.RUNE : E.mat, 3.2); R.light(p.x, p.y, p.z, 6, E.col[0], E.col[1], E.col[2], 1.5); }
    else if (p.kind === 'wsoul') { const E = p.w.E; R.point(p.x, p.y, p.z, E.col[0], E.col[1], E.col[2], 3, 1, MAT.SYM, S_(p.w.elem === 'soul' ? '§' : p.w.elem === 'bone' ? '†' : '•')); R.light(p.x, p.y, p.z, 3, E.col[0], E.col[1], E.col[2], .7); }
    else if (p.kind === 'arrow') { const ry = Math.atan2(p.vx, p.vz), rx = -Math.atan2(p.vy, Math.hypot(p.vx, p.vz)); R.dynPrim(PRIM.box, p.x, p.y, p.z, rx, ry, 0, .05, .05, .8, [.85, .8, .7], MAT.BONE, .4); }
    else if (p.kind === 'bomb') { R.dynPrim(PRIM.sphere, p.x, p.y, p.z, G.time * 6, 0, 0, .32, .32, .32, [.18, .16, .14], MAT.METAL, 0); R.light(p.x, p.y + .3, p.z, 3, 1, .6, .2, .8); }
  }
};

// AoE helper
Combat.aoe = function (x, z, rad, team, fn) {
  const ts = team === 0 ? G.enemies : [G.player, ...G.allies];
  for (const t of ts) { if (t.dead || t.phased) continue; const d = dist2(x, z, t.x, t.z); if (d < rad + t.r) fn(t, d); }
};

// ---------------- spells ----------------
const Spells = {};
Spells.cast = function (i, P) {
  const S = SPELLS[i], yaw = P.face, mul = P.spellMul;
  const hand = P.rig.jointPos('haL', 0, -.2, 0);
  SFX.spell(S.snd ?? i);
  if (S.woven) { Weave.cast(S, P); return; }
  if (S.id === 'comet') {
    let tx = P.x + Math.sin(yaw) * 14, tz = P.z + Math.cos(yaw) * 14;
    const sp = 19;
    Proj.add({
      kind: 'comet', x: hand[0], y: hand[1] + .2, z: hand[2], vx: Math.sin(yaw) * sp, vy: 0, vz: Math.cos(yaw) * sp, life: 1.1, r: .5, team: 0, src: P,
      onBoom: (p) => Spells.fireBlast(p.x, Math.max(p.y, World.groundY(p.x, p.z) + .3), p.z, 3.4, 46 * mul, 0, P),
    });
  } else if (S.id === 'chain') {
    // find first target in aim cone, then chain
    let from = [hand[0], hand[1], hand[2]], cur = null;
    const hit = new Set();
    let best = null, bs = 1e9;
    for (const e of G.enemies) {
      if (e.dead || e.phased || e.def.critter || e.disguised) continue;
      const d = dist2(P.x, P.z, e.x, e.z), a = Math.abs(wrapAng(Math.atan2(e.x - P.x, e.z - P.z) - yaw));
      if (d < 13 && a < .7 && d + a * 4 < bs) { bs = d + a * 4; best = e; }
    }
    if (!best) {
      const end = [P.x + Math.sin(yaw) * 9, P.y + 1, P.z + Math.cos(yaw) * 9];
      FX.bolts.push({ a: from, b: end, t: 0, dur: .3, col: [.6, .9, 1] });
      FX.light(end[0], end[1], end[2], 6, [.5, .8, 1], 2, 6);
      return;
    }
    cur = best;
    let dmg = 38 * mul;
    for (let k = 0; k < 6 && cur; k++) {
      hit.add(cur);
      const to = [cur.x, cur.y + 1.1 * cur.scale, cur.z];
      FX.bolts.push({ a: from, b: to, t: -k * .06, dur: .32 + k * .06, col: [.6, .9, 1] });
      const target = cur, dd = dmg;
      setTimeout(() => {
        if (target.dead) return;
        Combat.damage(target, dd, P, { spell: true, poise: 25 });
        target.slow = Math.max(target.slow, .8);
        FX.sparks(target.x, target.y + 1, target.z, 20, [.6, .9, 1]);
        FX.light(target.x, target.y + 1.5, target.z, 7, [.5, .85, 1], 2.5, 6);
        SFX.zap();
      }, k * 60);
      from = to; dmg *= .85;
      let nb = null, nd = 7;
      for (const e of G.enemies) { if (e.dead || e.phased || e.def.critter || e.disguised || hit.has(e)) continue; const d = dist2(cur.x, cur.z, e.x, e.z); if (d < nd) { nd = d; nb = e; } }
      cur = nb;
    }
    R.post.flash = .12; R.post.flashCol = [.5, .8, 1];
  } else if (S.id === 'nova') {
    const x = P.x, z = P.z, y = P.y;
    FX.rings.push({ x, y, z, r0: .5, r1: 7.5, t: 0, dur: .55, col: [.6, .9, 1], emis: 3, mat: MAT.ICE });
    Spells.spikes = Spells.spikes || [];
    for (let k = 0; k < 44; k++) {
      const a = k / 44 * TAU + rnd(-.05, .05), d = rnd(1.2, 7.5);
      Spells.spikes.push({ x: x + Math.sin(a) * d, z: z + Math.cos(a) * d, y: World.groundY(x + Math.sin(a) * d, z + Math.cos(a) * d), t: -d * .06, dur: 2.2, h: rnd(.8, 2.2) * (1.4 - d / 10), a: rnd(-.3, .3), b: rnd(-.3, .3) });
    }
    for (let k = 0; k < 120; k++) { const a = rnd(0, TAU), v = rnd(4, 12); FX.add({ x, y: y + .3, z, vx: Math.sin(a) * v, vy: rnd(.5, 3), vz: Math.cos(a) * v, life: rnd(.4, 1), col: [.7, .95, 1], emis: 2.5, mat: MAT.SYM, glyph: S_(pick(['*', '·', '+', '×'])), drag: 2.5 }); }
    Combat.aoe(x, z, 7.5, 0, (e, d) => setTimeout(() => {
      if (e.dead) return;
      Combat.damage(e, 32 * mul, P, { spell: true, poise: 30 });
      e.frozen = e.boss ? .9 : 2.4; e.slow = 4;
    }, d * 60));
    FX.light(x, y + 1, z, 12, [.6, .9, 1], 3, 3);
    G.shake = Math.max(G.shake, .5); R.post.flash = .18; R.post.flashCol = [.5, .8, 1];
  } else if (S.id === 'void') {
    let tx = P.x + Math.sin(yaw) * 7, tz = P.z + Math.cos(yaw) * 7;
    if (P.castAim && dist2(P.x, P.z, P.castAim[0], P.castAim[2]) < 13) { tx = P.castAim[0]; tz = P.castAim[2]; }
    Spells.voids = Spells.voids || [];
    Spells.voids.push({ x: tx, z: tz, y: World.groundY(tx, tz) + 1.6, t: 0, dur: 2.4, mul, src: P, done: false });
  }
};

Spells.fireBlast = function (x, y, z, rad, dmg, team, src) {
  for (let k = 0; k < 160; k++) {
    const a = rnd(0, TAU), u = rnd(-.2, 1), v = rnd(2, 10);
    FX.add({ x, y, z, vx: Math.sin(a) * v * Math.sqrt(1 - u * u * .5), vy: u * v + 1, vz: Math.cos(a) * v * Math.sqrt(1 - u * u * .5), life: rnd(.3, .9), col: [1, rnd(.25, .7), .05], emis: 3, mat: MAT.FIRE, glyph: 0, drag: 3 });
  }
  for (let k = 0; k < 30; k++) FX.add({ x: x + rnd(-1, 1), y, z: z + rnd(-1, 1), vx: rnd(-1, 1), vy: rnd(1, 3), vz: rnd(-1, 1), life: rnd(1, 2), col: [.4, .38, .36], emis: 0, glyph: S_(pick(['°', '.', '·'])), drag: 1 });
  FX.rings.push({ x, y: World.groundY(x, z), z, r0: .5, r1: rad * 1.3, t: 0, dur: .4, col: [1, .55, .15], emis: 3, mat: MAT.FIRE });
  FX.decals.push({ x, y: World.groundY(x, z), z, r: rad * .8, t: 0, dur: 4, col: [.25, .08, .03], emis: .3, mat: MAT.FIRE, prim: PRIM.disc24 });
  FX.light(x, y + 1, z, rad * 4, [1, .55, .2], 3.5, 3);
  G.shake = Math.max(G.shake, .55);
  SFX.boom(1);
  Combat.aoe(x, z, rad, team, (t, d) => {
    if (team === 0) { Combat.damage(t, dmg * (1 - d / rad * .4), src, { spell: true, poise: 40, kb: 3 }); t.burn = 3; t.burnMul = (src?.spellMul) || 1; }
    else Combat.damage(t, dmg, src, { kb: 4, burn: 2.5, aoe: true, cause: 'полум’я' });
  });
};

Spells.update = function (dt) {
  // ice spikes
  if (Spells.spikes) for (let i = Spells.spikes.length - 1; i >= 0; i--) {
    const s = Spells.spikes[i]; s.t += dt; if (s.t > s.dur) { Spells.spikes.splice(i, 1); }
  }
  // singularities
  if (Spells.voids) for (let i = Spells.voids.length - 1; i >= 0; i--) {
    const v = Spells.voids[i]; v.t += dt;
    const u = v.t / v.dur;
    if (u < .8) {
      // pull
      for (const e of G.enemies) {
        if (e.dead) continue;
        const dx = v.x - e.x, dz = v.z - e.z, d = Math.hypot(dx, dz);
        if (d < 9 && d > .6) { const k = (e.boss ? 1.2 : 6) * (1 - d / 9) * dt; let [nx, nz] = World.resolve(e.x + dx / d * k * 1.5, e.z + dz / d * k * 1.5, e.r, true); e.x = nx; e.z = nz; if (!e.boss && e.state !== 'dead') e.slow = .3; }
      }
      for (let k = 0; k < 8; k++) {
        const a = rnd(0, TAU), r = rnd(3, 8);
        FX.add({ x: v.x + Math.sin(a) * r, y: v.y + rnd(-1.5, 2), z: v.z + Math.cos(a) * r, life: rnd(.5, 1), col: k % 3 ? [.6, .25, 1] : [1, .9, 1], emis: 2.5, glyph: k % 2 ? RUNE() : S_(pick(['·', '*', '°'])), mat: MAT.SYM, swirl: { x: v.x, y: v.y, z: v.z, k: 30 }, drag: 1.5 });
      }
      if (Math.random() < dt * 6) SFX.voidHum();
    } else if (!v.done) {
      v.done = true;
      for (let k = 0; k < 320; k++) {
        const a = rnd(0, TAU), b = rnd(-1, 1), s = rnd(4, 18);
        FX.add({ x: v.x, y: v.y, z: v.z, vx: Math.sin(a) * s * Math.sqrt(1 - b * b), vy: b * s, vz: Math.cos(a) * s * Math.sqrt(1 - b * b), life: rnd(.4, 1.2), col: k % 4 ? [.75, .35, 1] : [1, 1, 1], emis: 3.5, glyph: k % 3 ? RUNE() : S_('*'), mat: MAT.SYM, drag: 2 });
      }
      FX.rings.push({ x: v.x, y: World.groundY(v.x, v.z), z: v.z, r0: .5, r1: 9, t: 0, dur: .5, col: [.75, .35, 1], emis: 3, mat: MAT.RUNE });
      FX.light(v.x, v.y, v.z, 16, [.75, .35, 1], 4, 3);
      Combat.aoe(v.x, v.z, 5.5, 0, (e, d) => Combat.damage(e, 130 * v.mul * (1 - d / 8), v.src, { spell: true, poise: 120, kb: 6 }));
      G.shake = Math.max(G.shake, 1); G.hitstop = .12; R.post.flash = .45; R.post.flashCol = [.6, .3, 1];
      SFX.boom(1.6);
    }
    if (v.t > v.dur) Spells.voids.splice(i, 1);
  }
  // shockwaves (enemy)
  if (Spells.waves) for (let i = Spells.waves.length - 1; i >= 0; i--) {
    const w = Spells.waves[i]; w.t += dt;
    const rad = w.t * 9;
    const P = G.player, d = dist2(P.x, P.z, w.x, w.z);
    if (!w.hitP && Math.abs(d - rad) < .7) { w.hitP = true; Combat.damage(P, w.dmg, w.src, { aoe: true, unblockable: false, kb: 4, burn: w.fire ? 2 : 0 }); }
    if (Math.random() < .9) for (let k = 0; k < 6; k++) { const a = rnd(0, TAU); FX.add({ x: w.x + Math.sin(a) * rad, y: World.groundY(w.x + Math.sin(a) * rad, w.z + Math.cos(a) * rad) + .1, z: w.z + Math.cos(a) * rad, vy: rnd(1, 3), life: .35, col: w.fire ? [1, .5, .1] : [.75, .7, .65], emis: w.fire ? 2.5 : .5, mat: w.fire ? MAT.FIRE : MAT.SYM, glyph: S_(pick(['^', '#', '%', '.'])), grav: 8 }); }
    if (rad > w.max) Spells.waves.splice(i, 1);
  }
  // meteors warnings
  if (Spells.meteors) for (let i = Spells.meteors.length - 1; i >= 0; i--) {
    const m = Spells.meteors[i]; m.t += dt;
    if (m.t > m.delay && !m.fired) {
      m.fired = true;
      Proj.add({ kind: 'meteor', x: m.x + 6, y: m.y + 22, z: m.z - 4, vx: -6 / 1.0, vy: -22 / 1.0, vz: 4 / 1.0, life: 2, r: 1, team: 1, src: m.src,
        onBoom: (p) => Spells.fireBlast(m.x, m.y + .3, m.z, 3, 34 * m.src.dmgMul, 1, m.src) });
    }
    if (m.t > m.delay + 1.1) Spells.meteors.splice(i, 1);
  }
  // fire breath patches
  if (Spells.flames) for (let i = Spells.flames.length - 1; i >= 0; i--) {
    const f = Spells.flames[i]; f.t += dt;
    if (Math.random() < .5) FX.add({ x: f.x + rnd(-f.r, f.r), y: f.y, z: f.z + rnd(-f.r, f.r), vy: rnd(1, 3), life: rnd(.3, .7), col: [1, rnd(.3, .6), .05], emis: 2.5, mat: MAT.FIRE, glyph: 0 });
    const P = G.player;
    if (dist2(P.x, P.z, f.x, f.z) < f.r + P.r && f.tick <= 0) { f.tick = .5; Combat.damage(P, 7, f.src, { aoe: true, burn: 1.5, cause: 'полум’я' }); }
    f.tick -= dt;
    if (f.t > f.dur) Spells.flames.splice(i, 1);
  }
};
Spells.draw = function () {
  if (Spells.spikes) for (const s of Spells.spikes) {
    if (s.t < 0) continue;
    const grow = Math.min(1, s.t / .12), sh = s.t > s.dur - .4 ? (s.dur - s.t) / .4 : 1;
    const h = s.h * grow * sh;
    R.dynPrim(PRIM.cone4, s.x, s.y - .1, s.z, s.a, s.t * 0 + s.a * 3, s.b, .55 * h, h * 1.6, .55 * h, s.col || [.7, .92, 1], s.mat || MAT.ICE, s.mat === MAT.BONE ? .4 : 1.2);
  }
  if (Spells.arcs) for (let i = Spells.arcs.length - 1; i >= 0; i--) { const a = Spells.arcs[i]; a.t += G.dt || .016; if (a.t > a.dur) { Spells.arcs.splice(i, 1); continue; } R.ribbon(a.pts, .16, a.col, MAT.BOLT, 3 * (1 - a.t / a.dur), false); }
  if (Spells.curses) for (const c of Spells.curses) { const k = Math.min(1, c.t / c.delay); R.dynPrim(PRIM.ring32, c.x, c.y + .1, c.z, 0, c.t * 3, 0, c.r * 2 * k, 1, c.r * 2 * k, [.4, 1, .5], MAT.RUNE, 1.4 + k); R.dynPrim(PRIM.disc24, c.x, c.y + .05, c.z, 0, 0, 0, c.r * 2 * k, 1, c.r * 2 * k, [.05, .2, .08], MAT.RUNE, .4 * k); }
  if (Spells.voids) for (const v of Spells.voids) {
    const u = v.t / v.dur, s = u < .8 ? .6 + u * 1.6 : (1 - u) * 8;
    R.dynPrim(PRIM.sphere, v.x, v.y, v.z, 0, v.t * 4, 0, s, s, s, [.02, .0, .04], MAT.VOID, 0);
    R.dynPrim(PRIM.ringThin, v.x, v.y, v.z, Math.PI / 2 - .3, v.t * 3, 0, s * 2.6, 1, s * 2.6, [.75, .35, 1], MAT.RUNE, 2.5);
    R.dynPrim(PRIM.ring32, v.x, World.groundY(v.x, v.z) + .1, v.z, 0, -v.t * 2, 0, 9, 1, 9, [.5, .2, .8], MAT.RUNE, 1.2 * (1 - u));
    R.light(v.x, v.y, v.z, 10, .7, .3, 1, 1.5);
  }
  if (Spells.meteors) for (const m of Spells.meteors) {
    const k = Math.min(1, m.t / m.delay);
    R.dynPrim(PRIM.ring32, m.x, m.y + .1, m.z, 0, m.t * 3, 0, 6 * k, 1, 6 * k, [1, .2, .1], MAT.RUNE, 1.5 + k);
  }
  if (Spells.flames) for (const f of Spells.flames) R.light(f.x, f.y + 1, f.z, 5, 1, .5, .15, .6 * (1 - f.t / f.dur));
};

// enemy spells
Spells.enemyCast = function (e, m) {
  const T = e.tgt || G.player;
  if (m.cast === 'arrow') {
    const h = e.rig.jointPos('haL', 0, 0, 0), d = dist2(h[0], h[2], T.x, T.z), fl = d / 22;
    const tx = T.x + Math.sin(T.face) * (T.speedNow || 0) * fl * .6, tz = T.z + Math.cos(T.face) * (T.speedNow || 0) * fl * .6;
    const yaw = Math.atan2(tx - h[0], tz - h[2]) + rnd(-.04, .04);
    Proj.add({ kind: 'arrow', x: h[0], y: h[1], z: h[2], vx: Math.sin(yaw) * 22, vy: (T.y + 1.1 - h[1]) / Math.max(fl, .1) + 1.6 * fl, vz: Math.cos(yaw) * 22, grav: 3.2, life: 1.6, r: .3, team: 1, dmg: m.dmg * e.dmgMul, src: e,
      onHit: (p, t) => Combat.damage(t, p.dmg, p.src, { ranged: true, kb: 1.5, cause: 'стріла кістяка' }) });
    SFX.arrow();
    return;
  }
  if (m.cast === 'bonespear') {
    Spells.boneLines = Spells.boneLines || [];
    const base = Math.atan2(T.x - e.x, T.z - e.z), lines = e.phase2 ? [-.3, 0, .3] : [0];
    for (const off of lines) Spells.boneLines.push({ x: e.x, z: e.z, yaw: base + off, k: 0, n: 8, t: 0, dmg: m.dmg * e.dmgMul, src: e });
    SFX.rattle();
    return;
  }
  if (m.cast === 'summon') {
    const n = e.phase2 ? 4 : 3;
    for (let k = 0; k < n; k++) {
      const a = k / n * TAU + rnd(-.3, .3), r = rnd(3, 5);
      const [x, z] = World.resolve(e.x + Math.sin(a) * r, e.z + Math.cos(a) * r, .5, true);
      G.enemies.push(new Enemy(Math.random() < .3 ? 'skelArcher' : 'skeleton', x, z, { rise: true, summoned: true }));
      for (let q = 0; q < 20; q++) FX.add({ x, y: World.groundY(x, z) + .1, z, vx: rnd(-1, 1), vy: rnd(1, 4), vz: rnd(-1, 1), life: .8, col: [.4, 1, .5], emis: 2.5, glyph: RUNE(), mat: MAT.SYM });
    }
    UI.toast('Сестра кличе мертвих'); SFX.whisper(); SFX.rattle();
    return;
  }
  if (m.cast === 'curse') {
    Spells.curses = Spells.curses || [];
    Spells.curses.push({ x: e.x, z: e.z, y: World.groundY(e.x, e.z), r: 4.8, t: 0, delay: .75, dmg: m.dmg * e.dmgMul, src: e });
    return;
  }
  if (m.cast === 'orb') {
    const h = e.rig.jointPos('haR', 0, .8, 0), P = G.player;
    const yaw = Math.atan2(P.x - h[0], P.z - h[2]);
    for (let k = -1; k <= 1; k += (e.dmgMul > 1.2 ? 1 : 2)) Proj.add({ kind: 'orb', x: h[0], y: h[1], z: h[2], vx: Math.sin(yaw + k * .25) * 8, vy: 0, vz: Math.cos(yaw + k * .25) * 8, life: 3, r: .45, team: 1, home: 1.4, dmg: m.dmg * e.dmgMul, src: e });
    SFX.orb();
  } else if (m.cast === 'scream') {
    FX.rings.push({ x: e.x, y: e.y, z: e.z, r0: .5, r1: 4, t: 0, dur: .5, col: [.6, .9, 1], emis: 2.5, mat: MAT.GHOST });
    for (let k = 0; k < 60; k++) { const a = rnd(0, TAU), v = rnd(3, 7); FX.add({ x: e.x, y: e.y + 1.4, z: e.z, vx: Math.sin(a) * v, vy: rnd(-1, 1), vz: Math.cos(a) * v, life: .5, col: [.6, .9, 1], emis: 2, mat: MAT.SYM, glyph: S_(pick(['~', '≈', '°'])), drag: 2 }); }
    Combat.aoe(e.x, e.z, 3.8, 1, (t) => Combat.damage(t, m.dmg * e.dmgMul, e, { aoe: true, drain: true, kb: 3, unblockable: true }));
    SFX.scream();
  }
};
Spells.shockwave = function (x, z, src, max, dmg, fire) {
  Spells.waves = Spells.waves || [];
  Spells.waves.push({ x, z, t: 0, max, dmg, src, fire, hitP: false });
};
Spells.breath = function (e, m, dt) {
  const h = e.rig.jointPos('jaw', 0, 0, .9);
  const yaw = e.face + Math.sin(e.st * 1.6) * .5;
  e.face = angLerp(e.face, Math.atan2(G.player.x - e.x, G.player.z - e.z), dt * 1.2);
  for (let k = 0; k < 14; k++) {
    const a = yaw + rnd(-.3, .3), v = rnd(9, 16);
    FX.add({ x: h[0], y: h[1], z: h[2], vx: Math.sin(a) * v, vy: rnd(-3.5, -1), vz: Math.cos(a) * v, life: rnd(.4, .75), col: [1, rnd(.25, .7), .05], emis: 3, mat: MAT.FIRE, glyph: 0, drag: 1.5, grav: -1 });
  }
  R.light(h[0] + Math.sin(yaw) * 4, h[1] - 1, h[2] + Math.cos(yaw) * 4, 12, 1, .5, .15, 2);
  if (Math.random() < dt * 4) {
    Spells.flames = Spells.flames || [];
    const d = rnd(3, 9), fx = e.x + Math.sin(yaw) * d, fz = e.z + Math.cos(yaw) * d;
    Spells.flames.push({ x: fx, z: fz, y: World.groundY(fx, fz), r: 1.4, t: 0, dur: 3, tick: 0, src: e });
  }
  // cone damage
  const P = G.player, d = dist2(e.x, e.z, P.x, P.z);
  const a = Math.abs(wrapAng(Math.atan2(P.x - e.x, P.z - e.z) - yaw));
  e.breathTick = (e.breathTick || 0) - dt;
  if (d < 11 && a < .45 && e.breathTick <= 0) { e.breathTick = .22; Combat.damage(P, m.dmg * e.dmgMul, e, { kb: 1, burn: 2, aoe: P.state !== 'block', cause: 'подих Пожирача' }); }
  if (Math.random() < dt * 8) SFX.fireLoop();
};
Spells.roar = function (e) {
  FX.rings.push({ x: e.x, y: e.y, z: e.z, r0: 1, r1: 16, t: 0, dur: .8, col: [1, .4, .1], emis: 3, mat: MAT.FIRE });
  G.shake = 1.2; R.post.flash = .3; R.post.flashCol = [1, .3, .1];
  SFX.roar();
  const P = G.player, d = dist2(P.x, P.z, e.x, e.z);
  if (d < 9) Combat.damage(P, 12, e, { kb: 6, aoe: true, unblockable: true });
  // meteor rain
  Spells.meteors = Spells.meteors || [];
  for (let k = 0; k < 16; k++) {
    const a = rnd(0, TAU), r = Math.sqrt(Math.random()) * 15;
    const x = CRATER.x + Math.sin(a) * r, z = CRATER.z + Math.cos(a) * r;
    Spells.meteors.push({ x, z, y: World.groundY(x, z), t: 0, delay: 1.2 + k * .35, src: e });
  }
  UI.banner('НЕБО ПАЛАЄ', 'bad');
};
Spells.reset = function () { Spells.spikes = []; Spells.voids = []; Spells.waves = []; Spells.meteors = []; Spells.flames = []; Spells.sigils = []; Spells.clouds = []; Spells.arcs = []; Spells.boneLines = []; Spells.curses = []; Proj.list.length = 0; };
// bone spears erupting along a line, and curse rings (the Sister's magic)
Spells.updateDark = function (dt) {
  if (Spells.boneLines) for (let i = Spells.boneLines.length - 1; i >= 0; i--) {
    const L = Spells.boneLines[i]; L.t += dt;
    while (L.k < L.n && L.t > L.k * .085) {
      const d = 1.6 + L.k * 1.55, x = L.x + Math.sin(L.yaw) * d, z = L.z + Math.cos(L.yaw) * d;
      Weave.spikes(x, z, 1.1, { elem: 'bone' }, 5);
      for (let q = 0; q < 10; q++) FX.add({ x: x + rnd(-.5, .5), y: World.groundY(x, z) + .2, z: z + rnd(-.5, .5), vx: rnd(-1, 1), vy: rnd(2, 5), vz: rnd(-1, 1), life: .5, col: [.6, .58, .52], emis: .1, grav: 14, glyph: S_(pick(['.', '°', '#'])) });
      for (const t of [G.player, ...G.allies]) if (!t.dead && t.state !== 'dead' && dist2(t.x, t.z, x, z) < 1.25 + t.r) Combat.damage(t, L.dmg, L.src, { kb: 3, aoe: true, cause: 'кістяні списи' });
      if (L.k % 2 === 0) SFX.boneSpike();
      L.k++;
    }
    if (L.k >= L.n) Spells.boneLines.splice(i, 1);
  }
  if (Spells.curses) for (let i = Spells.curses.length - 1; i >= 0; i--) {
    const c = Spells.curses[i]; c.t += dt;
    if (c.t >= c.delay && !c.done) {
      c.done = true;
      for (let k = 0; k < 120; k++) { const a = rnd(0, TAU), v = rnd(3, 9); FX.add({ x: c.x, y: c.y + .4, z: c.z, vx: Math.sin(a) * v, vy: rnd(.5, 3), vz: Math.cos(a) * v, life: rnd(.4, .9), col: [.4, 1, .5], emis: 2.6, glyph: k % 2 ? RUNE() : S_('†'), mat: MAT.SYM, drag: 2 }); }
      FX.light(c.x, c.y + 1, c.z, 12, [.4, 1, .5], 3, 3); G.shake = Math.max(G.shake, .5); SFX.boom(.9);
      for (const t of [G.player, ...G.allies]) if (!t.dead && t.state !== 'dead' && dist2(t.x, t.z, c.x, c.z) < c.r + t.r) Combat.damage(t, c.dmg, c.src, { aoe: true, drain: true, kb: 4, unblockable: true, cause: 'прокляття Сестри' });
    }
    if (c.t > c.delay + .3) Spells.curses.splice(i, 1);
  }
};
