'use strict';
// ============================================================
//  ASHGLYPH — player, enemies, AI, bosses
// ============================================================

const PATTACKS = {
  l1: { clip: 'slash1', dur: .5, hit: [.22, .42], dmg: 22, range: 2.4, arc: 2.3, stam: 15, poise: 14, lunge: 2.4, next: 'l2', cancel: .6 },
  l2: { clip: 'slash2', dur: .48, hit: [.2, .42], dmg: 24, range: 2.4, arc: 2.3, stam: 15, poise: 14, lunge: 2.4, next: 'l3', cancel: .58 },
  l3: { clip: 'slash3', dur: .72, hit: [.38, .52], dmg: 38, range: 2.7, arc: 1.5, stam: 22, poise: 32, lunge: 3.2, next: 'l1', cancel: .7, shake: .35, slam: true },
  heavy: { clip: 'heavy', dur: 1.0, hit: [.56, .66], dmg: 58, range: 2.9, arc: 1.6, stam: 30, poise: 60, lunge: 2.6, next: 'l1', cancel: .8, shake: .6, slam: true, charge: true },
  riposte: { clip: 'riposte', dur: 1.15, hit: [.36, .46], dmg: 0, range: 2.6, arc: 1.2, stam: 0, poise: 999, lunge: .6, next: null, cancel: .9 },
};

const SPELLS = [
  { id: 'comet', name: 'Комета Попелу', key: '1', mana: 18, cd: 1.1, cast: .55, clip: 'cast', glyph: '☼', col: [1, .5, .15], desc: 'Вогняна куля, що вибухає полум’ям' },
  { id: 'chain', name: 'Ланцюг Грому', key: '2', mana: 24, cd: 2.4, cast: .5, clip: 'cast', glyph: 'ψ', col: [.5, .85, 1], desc: 'Блискавка стрибає між ворогами' },
  { id: 'nova', name: 'Крижана Нова', key: '3', mana: 30, cd: 6, cast: .7, clip: 'castBig', glyph: '∆', col: [.6, .9, 1], desc: 'Кільце льоду, що сковує ворогів' },
  { id: 'void', name: 'Сингулярність Безодні', key: '4', mana: 55, cd: 14, cast: 1.0, clip: 'castBig', glyph: 'Ω', col: [.7, .35, 1], desc: 'Чорна діра: затягує й розриває' },
];

class Player {
  constructor() {
    this.rig = buildKnight({ metal: hex(0xc9ced6), dark: hex(0x6b7280), cloth: hex(0x8a1c1c), eye: [1, .55, .2] });
    this.x = 0; this.z = 90; this.y = 0; this.face = Math.PI; this.vx = 0; this.vz = 0;
    this.r = .42; this.scale = 1; this.team = 0;
    this.stats = { vit: 1, end: 1, str: 1, int: 1 };
    this.ash = 0; this.shards = 0; this.weaponLvl = 0; this.maxFlasks = 3;
    this.recalc(); this.fullRestore();
    this.state = 'move'; this.st = 0; this.atk = null; this.combo = 'l1';
    this.iframes = 0; this.parryT = 0; this.staminaDelay = 0;
    this.lock = null; this.spellCd = [0, 0, 0, 0]; this.spell = null;
    this.hitSet = new Set(); this.trail = []; this.phase = 0; this.speedNow = 0;
    this.poise = 25; this.hurtFlash = 0; this.charge = 0; this.castDone = false;
    this.altar = 'a0'; this.target = null; this.healPending = 0; this.dead = false;
    this.lastHitBy = '';
  }
  get level() { const s = this.stats; return s.vit + s.end + s.str + s.int; }
  recalc() {
    const s = this.stats;
    this.maxHp = 100 + (s.vit - 1) * 14;
    this.maxSt = 100 + (s.end - 1) * 7;
    this.maxMana = 70 + (s.int - 1) * 9;
    this.meleeMul = (1 + (s.str - 1) * .07) * (1 + this.weaponLvl * .12);
    this.spellMul = 1 + (s.int - 1) * .08;
  }
  fullRestore() { this.hp = this.maxHp; this.stamina = this.maxSt; this.mana = this.maxMana; this.flasks = this.maxFlasks; this.dead = false; }
  setState(s) { this.state = s; this.st = 0; }

  // world-space move vector from input (camera relative)
  moveDir() {
    const c = R.cam, ix = Input.ax, iy = Input.ay;
    if (Math.abs(ix) + Math.abs(iy) < .1) return null;
    const fl = Math.hypot(c.fwd[0], c.fwd[2]);
    const fx = c.fwd[0] / fl, fz = c.fwd[2] / fl;
    let dx = c.right[0] * ix + fx * iy, dz = c.right[2] * ix + fz * iy;
    const l = Math.hypot(dx, dz); const m = Math.min(1, Math.hypot(ix, iy));
    return [dx / l, dz / l, m];
  }
  aimYaw() {
    if (this.lock && !this.lock.dead) return Math.atan2(this.lock.x - this.x, this.lock.z - this.z);
    // soft lock: nearest enemy in front cone
    let base = this.face;
    if (Input.mouseAim && Input.aimPt) base = Math.atan2(Input.aimPt[0] - this.x, Input.aimPt[2] - this.z);
    else { const md = this.moveDir(); if (md) base = Math.atan2(md[0], md[1]); }
    let best = null, bs = 1e9;
    for (const e of G.enemies) {
      if (e.dead) continue;
      const d = dist2(this.x, this.z, e.x, e.z); if (d > 4.5 + e.r) continue;
      const a = Math.abs(wrapAng(Math.atan2(e.x - this.x, e.z - this.z) - base));
      const sc = d + a * 3; if (a < 1.1 && sc < bs) { bs = sc; best = e; }
    }
    if (best) return Math.atan2(best.x - this.x, best.z - this.z);
    return base;
  }
  canAct() { return ['move', 'block'].includes(this.state); }

  startAttack(kind) {
    const A = PATTACKS[kind];
    if (this.stamina <= 0) return false;
    this.stamina -= A.stam; this.staminaDelay = .7;
    this.atk = kind; this.setState('attack'); this.hitSet.clear(); this.trail.length = 0; this.charge = 0;
    this.face = this.aimYaw();
    SFX.swing(kind === 'heavy' || kind === 'l3' ? .7 : 1);
    return true;
  }
  tryCritical() {
    // riposte on parried enemy, backstab on enemy facing away
    for (const e of G.enemies) {
      if (e.dead || e.def.noCrit) continue;
      const d = dist2(this.x, this.z, e.x, e.z);
      if (d > 2.4 + e.r * .5) continue;
      const toE = Math.atan2(e.x - this.x, e.z - this.z);
      const facingAway = Math.abs(wrapAng(e.face - toE)) < .9; // enemy faces same way as our look -> back to us
      const inFront = Math.abs(wrapAng(toE - this.face)) < 1.4 || Math.abs(wrapAng(toE - this.aimYaw())) < 1.2;
      if (!inFront) continue;
      if (e.state === 'parried' || (facingAway && !['attack', 'dead'].includes(e.state) && !e.boss)) {
        this.atk = 'riposte'; this.setState('attack'); this.hitSet.clear(); this.trail.length = 0;
        const wasParried = e.state === 'parried';
        this.face = toE; this.critTarget = e; this.critMul = wasParried ? 3.2 : 2.6;
        e.setState('crit'); e.face = wasParried ? toE + Math.PI : toE;
        UI.banner(wasParried ? 'УДАР У ВІДПОВІДЬ' : 'УДАР У СПИНУ', 'crit');
        e.critBy = this; e.critT = 0;
        SFX.crit();
        return true;
      }
    }
    return false;
  }
  startRoll() {
    if (this.stamina <= 0) return false;
    this.stamina -= 20; this.staminaDelay = .6;
    const md = this.moveDir();
    this.rollYaw = md ? Math.atan2(md[0], md[1]) : this.face;
    this.face = this.rollYaw; this.setState('roll'); SFX.roll();
    return true;
  }
  startCast(i) {
    const S = SPELLS[i];
    if (this.spellCd[i] > 0) { UI.toast('Руна ще не охолола'); return false; }
    if (this.mana < S.mana) { UI.toast('Бракує мани'); SFX.deny(); return false; }
    this.mana -= S.mana; this.spellCd[i] = S.cd; this.spell = i; this.castDone = false;
    this.face = this.aimYaw(); this.castAim = Input.aimPt ? Input.aimPt.slice() : null;
    this.setState('cast'); SFX.charge(i);
    return true;
  }

  update(dt) {
    this.st += dt;
    this.iframes = Math.max(0, this.iframes - dt);
    this.parryT = Math.max(0, this.parryT - dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 4);
    for (let i = 0; i < 4; i++) this.spellCd[i] = Math.max(0, this.spellCd[i] - dt);
    if (this.lock && (this.lock.dead || dist2(this.x, this.z, this.lock.x, this.lock.z) > 22)) this.lock = null;
    // regen
    this.staminaDelay -= dt;
    if (this.staminaDelay <= 0 && !['attack', 'roll'].includes(this.state)) {
      const sprint = this.state === 'move' && Input.sprint && this.speedNow > 4.5;
      if (!sprint) this.stamina = Math.min(this.maxSt, this.stamina + dt * (this.state === 'block' ? 18 : 48));
    }
    if (this.state !== 'dead') this.mana = Math.min(this.maxMana, this.mana + dt * 1.6);
    if (this.healPending > 0) { const h = Math.min(this.healPending, dt * this.maxHp * 1.2); this.hp = Math.min(this.maxHp, this.hp + h); this.healPending -= h; }
    this.burn = Math.max(0, (this.burn || 0) - dt);
    if (this.burn > 0 && this.state !== 'dead') { this.hp -= dt * 6; if (Math.random() < dt * 20) FX.ember(this.x, this.y + 1, this.z); if (this.hp <= 0) this.die('полум’я'); }

    let mvx = 0, mvz = 0, pose = null;
    const md = this.moveDir();
    const consume = (a) => Input.take(a);
    switch (this.state) {
      case 'move': {
        let spd = 0;
        if (md) {
          const sprint = Input.sprint && this.stamina > 1 && !this.lock;
          spd = (sprint ? 6.6 : 4.3) * md[2];
          if (sprint) { this.stamina -= dt * 16; this.staminaDelay = .4; }
          mvx = md[0] * spd; mvz = md[1] * spd;
          const ty = this.lock ? Math.atan2(this.lock.x - this.x, this.lock.z - this.z) : Math.atan2(md[0], md[1]);
          this.face = angLerp(this.face, ty, Math.min(1, dt * 14));
        } else if (this.lock) this.face = angLerp(this.face, Math.atan2(this.lock.x - this.x, this.lock.z - this.z), Math.min(1, dt * 10));
        this.speedNow = lerp(this.speedNow, spd, Math.min(1, dt * 10));
        this.phase += dt * this.speedNow * 2.1;
        pose = locoPose(this.phase, this.speedNow / 3.2, GUARD, G.time);
        if (md && this.speedNow > 1 && Math.sin(this.phase) * Math.sin(this.phase - dt * this.speedNow * 2.1) < 0) { SFX.step(this.speedNow > 5); FX.dust(this.x, this.y, this.z); }
        // actions
        if (consume('roll')) { this.startRoll(); break; }
        if (consume('attack')) { if (!this.tryCritical()) this.startAttack('l1'); break; }
        if (consume('heavy')) { this.startAttack('heavy'); break; }
        for (let i = 0; i < 4; i++) if (consume('spell' + i)) { this.startCast(i); break; }
        if (this.state !== 'move') break;
        if (consume('flask')) {
          if (this.flasks > 0) { this.flasks--; this.setState('flask'); SFX.flaskStart(); }
          else { UI.toast('Флакон Сяйва порожній'); SFX.deny(); }
          break;
        }
        if (Input.block && this.stamina > 0) { this.setState('block'); this.parryT = .2; SFX.guard(); break; }
        break;
      }
      case 'block': {
        if (md) { mvx = md[0] * 1.9; mvz = md[1] * 1.9; this.phase += dt * 4; }
        const ty = this.lock ? Math.atan2(this.lock.x - this.x, this.lock.z - this.z) : this.aimYaw();
        this.face = angLerp(this.face, ty, Math.min(1, dt * 12));
        const lp = locoPose(this.phase, md ? .6 : 0, GUARD, G.time);
        pose = blendPose(lp, samplePose(CLIPS.block, 0), .85);
        if (consume('roll')) { this.startRoll(); break; }
        if (consume('attack')) { if (!this.tryCritical()) this.startAttack('l1'); break; }
        if (!Input.block) this.setState('move');
        break;
      }
      case 'roll': {
        const dur = .62, t = this.st / dur;
        this.iframes = (this.st > .05 && this.st < .42) ? .02 : this.iframes;
        const sp = t < .7 ? 8.4 * (1 - t * .6) : 2;
        mvx = Math.sin(this.rollYaw) * sp; mvz = Math.cos(this.rollYaw) * sp;
        pose = samplePose(CLIPS.roll, t);
        if (t > .55 && Input.has('attack')) { Input.take('attack'); this.startAttack('l1'); break; }
        if (t >= 1) this.setState('move');
        break;
      }
      case 'attack': {
        const A = PATTACKS[this.atk];
        // charged heavy: hold to charge (freezes at windup)
        if (A.charge && this.st > A.dur * .4 && Input.heavyHeld && this.charge < .7) {
          this.charge += dt; this.st = A.dur * .4;
          if (Math.random() < .6) FX.chargeSpark(this.rig.jointPos('haR', 0, -.9, 0), this.charge);
        }
        const t = this.st / A.dur;
        pose = samplePose(CLIPS[A.clip], t);
        // lunge during windup->strike
        if (t > A.hit[0] - .12 && t < A.hit[1]) { mvx = Math.sin(this.face) * A.lunge; mvz = Math.cos(this.face) * A.lunge; }
        if (this.atk === 'riposte' && this.critTarget) {
          const e = this.critTarget;
          const tx = e.x - Math.sin(this.face) * (1.2 + e.r), tz = e.z - Math.cos(this.face) * (1.2 + e.r);
          this.x = lerp(this.x, tx, Math.min(1, dt * 10)); this.z = lerp(this.z, tz, Math.min(1, dt * 10));
          if (t >= A.hit[0] && !this.hitSet.has(e)) {
            this.hitSet.add(e);
            const dmg = (40 + 30 * this.meleeMul) * this.critMul * this.meleeMul;
            Combat.damage(e, dmg, this, { crit: true, poise: 999, kb: 3 });
            FX.critBurst(e.x, e.y + 1.2 * e.scale, e.z); G.hitstop = .18; G.shake = Math.max(G.shake, .8);
          }
        } else if (t >= A.hit[0] && t <= A.hit[1]) {
          const mul = this.meleeMul * (1 + this.charge * .9);
          Combat.arc(this, A.range, A.arc, (e) => {
            if (this.hitSet.has(e)) return; this.hitSet.add(e);
            const r = Combat.damage(e, A.dmg * mul, this, { poise: A.poise * (1 + this.charge), kb: A.slam ? 2.4 : 1.2 });
            if (r !== 'blocked') this.mana = Math.min(this.maxMana, this.mana + 3);
          });
          if (A.slam && !this.slamDone && t > A.hit[0] + .02) {
            this.slamDone = true;
            const tip = this.rig.jointPos('haR', 0, -1.1, 0);
            FX.slamImpact(tip[0], World.groundY(tip[0], tip[2]), tip[2], 1 + this.charge);
            G.shake = Math.max(G.shake, A.shake * (1 + this.charge));
          }
        }
        if (t < A.hit[0]) this.slamDone = false;
        // trail
        if (t > A.hit[0] - .1 && t < A.hit[1] + .12) {
          const a = this.rig.jointPos('haR', 0, -.35, 0), b = this.rig.jointPos('haR', 0, -1.15, 0);
          this.trail.push([a, b, G.time]);
        }
        // buffer next combo
        if (t > .35 && A.next && Input.has('attack') && t > A.cancel) { Input.take('attack'); this.combo = A.next; this.startAttack(A.next); break; }
        if (t > A.cancel && Input.has('roll')) { Input.take('roll'); this.startRoll(); break; }
        if (t > A.cancel && Input.has('heavy')) { Input.take('heavy'); this.startAttack('heavy'); break; }
        if (t >= 1) { this.setState('move'); this.critTarget = null; }
        break;
      }
      case 'cast': {
        const S = SPELLS[this.spell], t = this.st / S.cast;
        pose = samplePose(CLIPS[S.clip], Math.min(1, t * .9));
        if (Math.random() < .7) FX.castAura(this, S);
        if (!this.castDone && t > .5) { this.castDone = true; Spells.cast(this.spell, this); }
        if (t >= 1.15) this.setState('move');
        break;
      }
      case 'flask': {
        const t = this.st / 1.15;
        pose = samplePose(CLIPS.flask, t);
        if (md) { mvx = md[0] * 1.2; mvz = md[1] * 1.2; }
        if (t > .55 && !this.flaskDone) { this.flaskDone = true; this.healPending += this.maxHp * .5; FX.heal(this); SFX.heal(); }
        if (t >= 1) { this.flaskDone = false; this.setState('move'); }
        break;
      }
      case 'hit': {
        pose = samplePose(CLIPS.hit, this.st / .42);
        mvx = this.vx; mvz = this.vz; this.vx *= .85; this.vz *= .85;
        if (this.st > .42) this.setState('move');
        break;
      }
      case 'stagger': {
        pose = samplePose(CLIPS.stagger, this.st / 1.0);
        mvx = this.vx; mvz = this.vz; this.vx *= .9; this.vz *= .9;
        if (this.st > 1.0) this.setState('move');
        break;
      }
      case 'rest': {
        pose = samplePose(CLIPS.kneel, 0);
        break;
      }
      case 'gate': {
        pose = locoPose(this.phase += dt * 6, .9, GUARD, G.time);
        mvx = Math.sin(this.face) * 2.2; mvz = Math.cos(this.face) * 2.2;
        if (this.st > 1.6) { this.setState('move'); G.onGatePassed(); }
        break;
      }
      case 'dead': {
        pose = samplePose(CLIPS.death, Math.min(1, this.st / 1.6));
        break;
      }
    }
    // integrate
    if (G.frozenPlayer) { mvx = mvz = 0; }
    let nx = this.x + mvx * dt, nz = this.z + mvz * dt;
    [nx, nz] = World.resolve(nx, nz, this.r, G.gateOpen || this.state === 'gate');
    // actor separation
    for (const e of G.enemies) {
      if (e.dead || e.phased) continue;
      const d = dist2(nx, nz, e.x, e.z), m = this.r + e.r;
      if (d < m && d > 1e-4) { const k = (m - d) / d; nx += (nx - e.x) * k * .7; nz += (nz - e.z) * k * .7; }
    }
    this.x = nx; this.z = nz;
    this.y = lerp(this.y, World.groundY(this.x, this.z), Math.min(1, dt * 20));
    if (pose) this.rig.setPose(pose);
    // cape flutter
    this.rig.cape.rx = .15 + Math.min(.9, this.speedNow * .12) + Math.sin(G.time * 6) * .05;
    this.rig.compute(this.x, this.y, this.z, this.face, this.scale);
    R.tramplers.unshift([this.x, this.z, 1.9, 1]);
  }
  draw() {
    const fl = this.hurtFlash;
    this.rig.submit(this.iframes > 0 && this.state === 'roll' ? [.75, .8, .9] : null, this.charge * .6, -1, true, fl);
    // slash trail ribbon
    const T = this.trail, now = G.time;
    while (T.length && now - T[0][2] > .14) T.shift();
    if (T.length > 1) {
      const col = this.atk === 'heavy' ? [1, .6, .25] : this.atk === 'riposte' ? [1, .3, .2] : [.85, .92, 1];
      for (let i = 0; i < T.length - 1; i++) {
        const a = T[i], b = T[i + 1], age = (now - a[2]) / .14;
        const e = 2.2 * (1 - age);
        // fill quad between successive blade segments
        const g = R.dyn.geo;
        const prm = R.lineParam(b[1][0] - a[1][0], b[1][1] - a[1][1], b[1][2] - a[1][2]);
        const c4 = [col[0], col[1], col[2], e];
        g.tri(a[0], a[1], b[1], c4, MAT.SLASH, [prm, 0, 0]); g.tri(a[0], b[1], b[0], c4, MAT.SLASH, [prm, 0, 0]);
      }
    }
    // body glow light (lantern)
    R.light(this.x, this.y + 2.2, this.z, 9, 1, .72, .45, .9);
  }
  die(cause) {
    if (this.state === 'dead') return;
    this.hp = 0; this.dead = true; this.setState('dead'); this.lastHitBy = cause || '';
    G.onPlayerDeath(cause);
  }
}

// ============================================================
//  Enemies
// ============================================================
const ENEMY_DEFS = {
  hollow: {
    name: 'Порожній', hp: 70, poise: 18, speed: 1.6, run: 3.3, r: .42, scale: 1, ash: 45, sight: 11, kind: 'human',
    build: () => buildHollow({ skin: hex(0x9a8f80), cloth: hex(0x4a3a30), eye: [1, .6, .2], weapon: Math.random() < .4 ? 'axe' : 'sword' }),
    moves: [
      { clip: 'eSlash', range: 2.0, dur: 1.15, hit: [.58, .7], dmg: 15, arc: 1.8, lunge: 2.2, w: 3 },
      { clip: 'eThrust', range: 3.2, dur: 1.2, hit: [.6, .74], dmg: 19, arc: .8, lunge: 6, w: 1 },
    ],
  },
  wolf: {
    name: 'Попелястий Вовк', hp: 55, poise: 12, speed: 2.5, run: 6.6, r: .5, scale: 1.05, ash: 55, sight: 14, kind: 'quad',
    build: () => buildWolf({ fur: hex(0x77706a), dark: hex(0x3e3a38), eye: [1, .25, .1] }),
    moves: [
      { clip: 'qBite', range: 2.0, dur: .9, hit: [.5, .62], dmg: 13, arc: 1.4, lunge: 4, w: 2 },
      { clip: 'qBite', range: 5.2, dur: 1.05, hit: [.5, .7], dmg: 18, arc: 1.0, lunge: 11, w: 1, leap: true },
    ], strafe: true,
  },
  knight: {
    name: 'Кістяний Лицар', hp: 160, poise: 55, speed: 1.5, run: 2.9, r: .48, scale: 1.08, ash: 130, sight: 12, kind: 'human', guard: true,
    build: () => buildBoneKnight({ metal: hex(0x9a9486), dark: hex(0x4a463e), cloth: hex(0x2a3a5a), eye: [.3, .8, 1], blade: hex(0xa8b0b8), shield: hex(0x4a4a52), gold: hex(0x7a6a40) }),
    moves: [
      { clip: 'eSlash', range: 2.4, dur: 1.2, hit: [.58, .7], dmg: 22, arc: 1.8, lunge: 2.4, w: 2, combo: 1 },
      { clip: 'eOverhead', range: 2.5, dur: 1.5, hit: [.64, .74], dmg: 34, arc: 1.0, lunge: 2.4, w: 1, slam: true },
      { clip: 'eThrust', range: 3.4, dur: 1.15, hit: [.6, .72], dmg: 24, arc: .7, lunge: 6.5, w: 1 },
    ], strafe: true,
  },
  cultist: {
    name: 'Культист Ока', hp: 65, poise: 10, speed: 1.4, run: 2.6, r: .45, scale: 1, ash: 90, sight: 15, kind: 'human', ranged: true,
    build: () => buildCultist({ cloth: hex(0x3a2244), dark: hex(0x1e1424), eye: [.9, .3, 1], skin: hex(0xb0a090), magic: [.85, .35, 1] }),
    moves: [
      { clip: 'eCast', range: 13, dur: 1.3, hit: [.65, .66], dmg: 20, cast: 'orb', w: 3 },
      { clip: 'eSlash', range: 1.9, dur: 1.0, hit: [.55, .68], dmg: 12, arc: 1.6, lunge: 1.5, w: 1 },
    ],
  },
  wraith: {
    name: 'Плакальниця', hp: 80, poise: 30, speed: 2.4, run: 4.4, r: .45, scale: 1.1, ash: 110, sight: 13, kind: 'human', float: true, noCrit: false,
    build: () => buildWraith({ cloth: hex(0x7a8ab0), skin: hex(0xc8c8d0), eye: [.6, .95, 1] }),
    moves: [
      { clip: 'eSweep', range: 2.4, dur: 1.0, hit: [.5, .7], dmg: 16, arc: 2.4, lunge: 3, w: 2, drain: true },
      { clip: 'eCast', range: 3.4, dur: 1.4, hit: [.68, .7], dmg: 22, cast: 'scream', w: 1 },
    ],
  },
  warden: {
    name: 'Безликий Страж', hp: 1100, poise: 140, speed: 1.6, run: 3.6, r: .95, scale: 1.95, ash: 3200, sight: 20, kind: 'human', boss: true, guard: false,
    build: () => buildKnight({ metal: hex(0x6c6a72), dark: hex(0x2c2a30), cloth: hex(0x3a1010), eye: [1, .2, .1], blade: hex(0xbfc4cc), shield: hex(0x2c2a30), gold: hex(0x9a7a3a) }),
    moves: [
      { clip: 'eSweep', range: 4.3, dur: 1.45, hit: [.5, .7], dmg: 34, arc: 2.8, lunge: 3, w: 3 },
      { clip: 'eOverhead', range: 4.0, dur: 1.7, hit: [.64, .74], dmg: 48, arc: 1.1, lunge: 3, w: 2, slam: true, wave: true },
      { clip: 'eLeap', range: 12, minRange: 6, dur: 1.9, hit: [.72, .8], dmg: 52, arc: 6.3, w: 2, leap: true, slam: true, wave: true },
      { clip: 'eThrust', range: 5.5, dur: 1.3, hit: [.6, .74], dmg: 36, arc: .7, lunge: 9, w: 1 },
    ],
  },
  karon: {
    name: 'Аш’Карон, Пожирач Місяця', hp: 2600, poise: 260, speed: 1.4, run: 3.4, r: 2.1, scale: 2.7, ash: 9000, sight: 26, kind: 'beast', boss: true, noCrit: true,
    build: () => buildBeast({ scale: hex(0x6a4a44), dark: hex(0x3a2826), horn: hex(0xe8e0d0), eye: [1, .3, .05], glow: [1, .35, .08], membrane: hex(0x8a2a1e) }),
    moves: [
      { clip: 'qSwipe', range: 5.5, dur: 1.4, hit: [.5, .66], dmg: 40, arc: 2.2, lunge: 3, w: 3 },
      { clip: 'qBite', range: 6.2, dur: 1.3, hit: [.52, .64], dmg: 50, arc: 1.0, lunge: 9, w: 2 },
      { clip: 'qTail', range: 6.0, dur: 1.6, hit: [.45, .7], dmg: 38, arc: 6.3, lunge: 0, w: 2, rearOnly: true },
      { clip: 'qBreath', range: 11, dur: 2.8, hit: [.3, .85], dmg: 9, breath: true, w: 2 },
      { clip: 'qRoar', range: 30, dur: 2.2, hit: [.3, .35], dmg: 0, roar: true, w: 0 },
    ],
  },
};

let ENEMY_UID = 1;
class Enemy {
  constructor(type, x, z, opt = {}) {
    this.uid = ENEMY_UID++;
    this.type = type; this.def = ENEMY_DEFS[type];
    const d = this.def, ng = G.ngPlus || 0;
    this.rig = d.build(); this.scale = d.scale; this.r = d.r; this.team = 1;
    this.maxHp = d.hp * (1 + ng * .6); this.hp = this.maxHp; this.poiseMax = d.poise; this.poise = d.poise;
    this.x = x; this.z = z; this.hx = x; this.hz = z; this.y = World.groundY(x, z);
    this.face = opt.face ?? Math.random() * TAU;
    this.state = 'idle'; this.st = 0; this.move = null; this.cd = 1 + Math.random(); this.aggro = false;
    this.phase = Math.random() * 10; this.speedNow = 0; this.boss = !!d.boss; this.dead = false;
    this.hitSet = new Set(); this.trail = []; this.flash = 0; this.frozen = 0; this.slow = 0; this.burn = 0;
    this.wanderT = 0; this.wx = x; this.wz = z; this.strafeDir = Math.random() < .5 ? 1 : -1;
    this.dmgMul = 1 + ng * .45; this.vx = 0; this.vz = 0; this.phased = false; this.guardUp = !!d.guard;
    this.phase2 = false; this.deathT = 0; this.alertT = 0; this.comboLeft = 0; this.hpShow = 0;
    this.id = opt.id;
  }
  setState(s) { this.state = s; this.st = 0; }
  get target() { return G.player; }

  pickMove(dist, behind) {
    const opts = this.def.moves.filter(m => {
      if (m.roar) return this.boss && this.type === 'karon' && this.phase2 && !this.roared;
      if (m.minRange && dist < m.minRange) return false;
      if (m.rearOnly) return behind && dist < m.range;
      return dist < m.range;
    });
    if (!opts.length) return null;
    const roar = opts.find(m => m.roar); if (roar) return roar;
    let tot = 0; for (const m of opts) tot += m.w; let r = Math.random() * tot;
    for (const m of opts) { r -= m.w; if (r <= 0) return m; }
    return opts[0];
  }

  update(dt) {
    this.st += dt;
    this.flash = Math.max(0, this.flash - dt * 5);
    this.hpShow = Math.max(0, this.hpShow - dt);
    const P = this.target;
    if (this.dead) {
      this.deathT += dt;
      const clip = this.def.kind === 'human' ? CLIPS.death : CLIPS.qDeath;
      this.rig.setPose(samplePose(clip, Math.min(1, this.deathT / 1.4)));
      this.rig.compute(this.x, this.y, this.z, this.face, this.scale);
      if (this.deathT > 1.3 && !this.dissolved) { this.dissolved = true; FX.dissolve(this); }
      return;
    }
    // status effects
    if (this.burn > 0) {
      this.burn -= dt; this.hp -= dt * 9 * (this.burnMul || 1);
      if (Math.random() < dt * 25) FX.ember(this.x + rnd(-.3, .3) * this.scale, this.y + rnd(.3, 1.6) * this.scale, this.z + rnd(-.3, .3) * this.scale);
      if (this.hp <= 0) { Combat.kill(this, P); return; }
    }
    if (this.frozen > 0) {
      this.frozen -= dt;
      this.rig.compute(this.x, this.y, this.z, this.face, this.scale);
      return;
    }
    const sm = this.slow > 0 ? .45 : 1; this.slow = Math.max(0, this.slow - dt);
    const dx = P.x - this.x, dz = P.z - this.z, dist = Math.hypot(dx, dz);
    const toP = Math.atan2(dx, dz);
    const pAlive = P.state !== 'dead';
    let mvx = 0, mvz = 0, pose = null;
    const D = this.def;
    const loco = (spd) => {
      this.speedNow = lerp(this.speedNow, spd, Math.min(1, dt * 8));
      this.phase += dt * this.speedNow * (D.kind === 'quad' ? 2.4 : 2.0) / Math.sqrt(this.scale);
      if (D.kind === 'human') return locoPose(this.phase, D.float ? .3 : this.speedNow / 2.6, this.guardUp && this.type === 'knight' ? GUARD : (this.type === 'warden' ? GUARD : {}), G.time + this.uid);
      return quadLoco(this.phase, this.speedNow / 2.8, G.time + this.uid);
    };
    const turnTo = (a, rate) => { this.face = angLerp(this.face, a, Math.min(1, dt * rate)); };
    this.cd -= dt * sm;
    const leash = this.boss ? 22 : 34;
    const homeD = dist2(this.x, this.z, this.hx, this.hz);
    switch (this.state) {
      case 'idle': {
        // wander
        this.wanderT -= dt;
        if (this.wanderT <= 0) { this.wanderT = 3 + Math.random() * 4; const a = Math.random() * TAU, rr = Math.random() * 4; this.wx = this.hx + Math.sin(a) * rr; this.wz = this.hz + Math.cos(a) * rr; }
        const wd = dist2(this.x, this.z, this.wx, this.wz);
        let spd = 0;
        if (wd > .6 && !this.boss) { spd = D.speed * .5; const a = Math.atan2(this.wx - this.x, this.wz - this.z); turnTo(a, 3); mvx = Math.sin(this.face) * spd; mvz = Math.cos(this.face) * spd; }
        pose = loco(spd);
        const sight = D.sight * (P.state === 'block' || P.speedNow < 2 ? .8 : 1);
        if (pAlive && (this.boss ? G.bossCanWake(this) : (dist < sight && !World.blocked(this.x, this.z, P.x, P.z)))) {
          this.aggro = true; this.setState('chase'); this.alertT = 1.2;
          if (this.boss) G.onBossWake(this); else SFX.alert(this.type);
          G.alertNearby(this);
        }
        break;
      }
      case 'chase': {
        if (!pAlive || homeD > leash || (this.boss && !G.bossActive)) { this.setState('return'); break; }
        let spd = dist > 4 ? D.run : D.speed;
        let mx = Math.sin(toP), mz = Math.cos(toP);
        // strafe when waiting for cooldown
        if (this.cd > 0 && dist < 5.5 && (D.strafe || this.boss)) {
          spd = D.speed * .8;
          mx = Math.sin(toP + this.strafeDir * 1.45); mz = Math.cos(toP + this.strafeDir * 1.45);
          if (Math.random() < dt * .4) this.strafeDir *= -1;
        }
        if (D.ranged) { // keep distance
          if (dist < 6) { mx = -Math.sin(toP); mz = -Math.cos(toP); spd = D.speed; }
          else if (dist < 10) { mx = Math.sin(toP + 1.5 * this.strafeDir); mz = Math.cos(toP + 1.5 * this.strafeDir); spd = D.speed * .6; }
          if (dist < 3 && this.cd < 2 && !this.blinkCd) { this.blink(); break; }
        }
        if (dist < this.r + P.r + .3 && !D.ranged) spd = 0;
        turnTo(toP, 6);
        mvx = mx * spd * sm; mvz = mz * spd * sm;
        pose = loco(spd * sm);
        this.phased = D.float && dist > 3 && Math.sin(G.time * 3 + this.uid) > .3;
        if (this.cd <= 0) {
          const behind = Math.abs(wrapAng(toP - this.face)) > 2.1;
          const m = this.pickMove(dist - this.r, behind);
          if (m) {
            this.move = m; this.setState('attack'); this.hitSet.clear(); this.trail.length = 0; this.phased = false;
            this.slamDone = false; this.castDone = false; this.leapFrom = [this.x, this.z]; this.leapTo = [P.x, P.z];
            if (m.combo) this.comboLeft = m.combo;
            if (this.boss || m.dmg > 30) SFX.bossWindup(this.scale);
          } else if (this.boss) this.cd = .2;
        }
        break;
      }
      case 'attack': {
        const m = this.move, t = this.st / (m.dur / (this.phase2 ? 1.12 : 1));
        pose = samplePose(CLIPS[m.clip], t);
        if (this.type === 'warden' && this.phase2 && m.clip === 'eOverhead') pose = samplePose(CLIPS[m.clip], t);
        // track target during windup
        if (t < m.hit[0] - .08) turnTo(toP, this.boss ? 3.2 : 4.5);
        if (m.leap) {
          // jump toward target position recorded at start, updated during windup
          if (t < .3) this.leapTo = [P.x, P.z];
          if (t > .3 && t < m.hit[0]) {
            const u = (t - .3) / (m.hit[0] - .3);
            const tx = this.leapTo[0] - Math.sin(this.face) * (this.r + .6), tz = this.leapTo[1] - Math.cos(this.face) * (this.r + .6);
            this.x = lerp(this.leapFrom[0], tx, easeInOut(u)); this.z = lerp(this.leapFrom[1], tz, easeInOut(u));
            this.yOff = Math.sin(u * Math.PI) * (this.boss ? 4 : 1.2);
          } else { if (t <= .3) this.leapFrom = [this.x, this.z]; this.yOff = 0; }
        }
        if (m.lunge && t > m.hit[0] - .1 && t < m.hit[1]) { mvx = Math.sin(this.face) * m.lunge; mvz = Math.cos(this.face) * m.lunge; }
        if (t > m.hit[0] - .25 && t < m.hit[0] && Math.random() < .5) FX.telegraph(this);
        if (t >= m.hit[0] && t <= m.hit[1]) {
          if (m.cast && !this.castDone) { this.castDone = true; Spells.enemyCast(this, m); }
          else if (m.breath) { Spells.breath(this, m, dt); }
          else if (m.roar && !this.castDone) { this.castDone = true; this.roared = true; Spells.roar(this); }
          else if (!m.cast && !m.roar) {
            const rng = m.range + (m.leap ? 0 : this.r * .4);
            Combat.arc(this, m.leap ? 3.6 : rng, m.arc, (p) => {
              if (this.hitSet.has(p)) return; this.hitSet.add(p);
              Combat.damage(p, m.dmg * this.dmgMul, this, { poise: m.dmg * 1.4, kb: this.boss ? 5 : 2.5, drain: m.drain });
            });
            if (m.slam && !this.slamDone) {
              this.slamDone = true;
              const tip = D.kind === 'human' ? this.rig.jointPos('haR', 0, -1.1, 0) : [this.x + Math.sin(this.face) * 2, this.y, this.z + Math.cos(this.face) * 2];
              const gy = World.groundY(tip[0], tip[2]);
              FX.slamImpact(tip[0], gy, tip[2], this.boss ? 2.2 : 1.2);
              G.shake = Math.max(G.shake, this.boss ? 1 : .4);
              if (m.wave) Spells.shockwave(tip[0], tip[2], this, this.phase2 ? 10 : 8, 30 * this.dmgMul, this.phase2);
            }
          }
        }
        // weapon trail for humanoids
        if (D.kind === 'human' && this.rig.blade && t > m.hit[0] - .12 && t < m.hit[1] + .1 && !m.cast) {
          this.trail.push([this.rig.jointPos('haR', 0, -.3, 0), this.rig.jointPos('haR', 0, -1.1, 0), G.time]);
        }
        if (t >= 1) {
          this.yOff = 0;
          if (this.comboLeft > 0 && dist < 3.5) { this.comboLeft--; this.setState('attack'); this.hitSet.clear(); this.trail.length = 0; this.move = D.moves[0]; break; }
          this.setState('chase');
          this.cd = (this.boss ? .4 + Math.random() * .9 : 1.1 + Math.random() * 1.6) * (this.phase2 ? .7 : 1);
        }
        break;
      }
      case 'return': {
        const a = Math.atan2(this.hx - this.x, this.hz - this.z);
        turnTo(a, 5); mvx = Math.sin(this.face) * D.run * .8; mvz = Math.cos(this.face) * D.run * .8;
        pose = loco(D.run * .8);
        this.hp = Math.min(this.maxHp, this.hp + dt * this.maxHp * .25);
        if (homeD < 1.2) { this.setState('idle'); this.aggro = false; if (this.boss) G.onBossReset(this); }
        if (pAlive && dist < D.sight * .6 && homeD < leash * .7 && (!this.boss || G.bossActive)) this.setState('chase');
        break;
      }
      case 'hit': {
        pose = samplePose(D.kind === 'human' ? CLIPS.hit : CLIPS.qBite, D.kind === 'human' ? this.st / .45 : .05);
        mvx = this.vx; mvz = this.vz; this.vx *= .88; this.vz *= .88;
        if (this.st > .45) { this.setState('chase'); this.cd = Math.max(this.cd, .3); }
        break;
      }
      case 'stagger': case 'parried': {
        const dur = this.state === 'parried' ? 1.7 : 1.2;
        pose = samplePose(D.kind === 'human' ? CLIPS.stagger : CLIPS.qRoar, D.kind === 'human' ? Math.min(.85, this.st / dur) : .1);
        mvx = this.vx; mvz = this.vz; this.vx *= .9; this.vz *= .9;
        if (this.st > dur) { this.setState('chase'); this.cd = .5; this.poise = this.poiseMax; }
        break;
      }
      case 'crit': {
        pose = samplePose(D.kind === 'human' ? CLIPS.stagger : CLIPS.qRoar, Math.min(.9, this.st / 1.3));
        if (this.st > 1.35) { if (this.hp <= 0) Combat.kill(this, P); else { this.setState('chase'); this.cd = .8; this.poise = this.poiseMax; } }
        break;
      }
    }
    // integrate
    let nx = this.x + mvx * dt, nz = this.z + mvz * dt;
    [nx, nz] = World.resolve(nx, nz, this.r * .9, true);
    if (this.boss && this.type === 'karon') { const d = dist2(nx, nz, CRATER.x, CRATER.z); if (d > CRATER.r - 1.5) { nx = CRATER.x + (nx - CRATER.x) / d * (CRATER.r - 1.5); nz = CRATER.z + (nz - CRATER.z) / d * (CRATER.r - 1.5); } }
    for (const e of G.enemies) {
      if (e === this || e.dead) continue;
      const d = dist2(nx, nz, e.x, e.z), m = this.r + e.r;
      if (d < m && d > 1e-4) { const k = (m - d) / d * .5; nx += (nx - e.x) * k; nz += (nz - e.z) * k; }
    }
    this.x = nx; this.z = nz;
    const gy = World.groundY(this.x, this.z) + (D.float ? .35 + Math.sin(G.time * 2 + this.uid) * .15 : 0) + (this.yOff || 0);
    this.y = lerp(this.y, gy, Math.min(1, dt * 15));
    if (pose) this.rig.setPose(pose);
    this.rig.compute(this.x, this.y, this.z, this.face, this.scale);
    if (D.kind !== 'beast') R.tramplers.push([this.x, this.z, 1.3 * this.scale, .8]);
    else R.tramplers.push([this.x, this.z, 4, 1]);
  }
  blink() {
    FX.blink(this.x, this.y, this.z);
    const a = Math.random() * TAU; let tx = this.x + Math.sin(a) * 8, tz = this.z + Math.cos(a) * 8;
    [tx, tz] = World.resolve(tx, tz, this.r, true);
    this.x = tx; this.z = tz; this.blinkCd = true; setTimeout(() => this.blinkCd = false, 5000);
    FX.blink(this.x, this.y, this.z); SFX.blink();
  }
  draw() {
    if (this.dead && this.dissolved) return;
    let tint = null, emis = 0, mat = -1;
    if (this.frozen > 0) { tint = [.6, .85, 1.2]; mat = MAT.ICE; }
    else if (this.phased) { mat = MAT.GHOST; tint = [.5, .55, .8]; }
    if (this.dead) { const k = clamp(1 - (this.deathT - .8) / .6, 0, 1); tint = [k, k, k]; }
    this.rig.submit(tint, emis, mat, !this.phased, this.flash);
    // weapon trail
    const T = this.trail, now = G.time;
    while (T.length && now - T[0][2] > .16) T.shift();
    if (T.length > 1) {
      const col = this.type === 'warden' && this.phase2 ? [1, .45, .15] : [1, .35, .3];
      const g = R.dyn.geo;
      for (let i = 0; i < T.length - 1; i++) {
        const a = T[i], b = T[i + 1], e = 2 * (1 - (now - a[2]) / .16);
        const prm = R.lineParam(b[1][0] - a[1][0], b[1][1] - a[1][1], b[1][2] - a[1][2]);
        g.tri(a[0], a[1], b[1], [col[0], col[1], col[2], e], MAT.SLASH, [prm, 0, 0]); g.tri(a[0], b[1], b[0], [col[0], col[1], col[2], e], MAT.SLASH, [prm, 0, 0]);
      }
    }
    // eye glow lights for bosses / cultists
    if (this.type === 'cultist') R.light(this.x, this.y + 2, this.z, 4, .8, .3, 1, .6);
    if (this.type === 'karon') { const h = this.rig.jointPos('head', 0, .1, .4); R.light(h[0], h[1], h[2], 9, 1, .4, .1, 1.2); }
    if (this.type === 'warden' && this.phase2) { const h = this.rig.jointPos('haR', 0, -.8, 0); R.light(h[0], h[1], h[2], 7, 1, .5, .15, 1); if (Math.random() < .5) FX.ember(h[0] + rnd(-.3, .3), h[1] + rnd(-.8, .8), h[2] + rnd(-.3, .3)); }
  }
}

// spawn table
const SPAWNS = [
  // meadow / graveyard
  ['hollow', -12, 68], ['hollow', -8, 72], ['hollow', -16, 74], ['hollow', 6, 74], ['hollow', -2, 58],
  // forest
  ['wolf', -30, 46], ['wolf', -33, 49], ['wolf', -28, 50], ['hollow', -44, 28], ['hollow', -50, 44], ['hollow', -36, 22],
  ['knight', -22, 30], ['wolf', -55, 52], ['wolf', -58, 49], ['hollow', -26, 58], ['cultist', -48, 34],
  // lake
  ['wraith', 36, 8], ['wraith', 70, 6], ['wraith', 74, 36], ['wraith', 40, 40], ['cultist', 33, 26], ['cultist', 74, 22], ['wolf', 18, 18], ['wolf', 20, 22],
  // road to ruins
  ['hollow', -6, 2], ['hollow', 4, -4], ['knight', 0, -12],
  // ruins
  ['knight', -3, -26], ['knight', 3, -32], ['cultist', -9, -30], ['cultist', 9, -36], ['hollow', -14, -40], ['hollow', 14, -48], ['knight', -12, -52], ['wraith', 12, -56], ['cultist', 0, -64],
];
