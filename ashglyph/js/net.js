'use strict';
// ============================================================
//  ASHGLYPH — online: live phantoms (room), notes & stains (db)
// ============================================================
const NET = {
  room: null, db: null, user: null, myId: null, connected: false,
  ghosts: new Map(), names: new Map(), soulDoc: null, writing: false, pendingWrite: false,
  lastSend: 0, ev: { seq: 0 }, canW: null, souls: [], ready: false,
};
const ANIM_CODE = { move: 'm', roll: 'r', attack: 'a', block: 'b', cast: 'c', flask: 'f', hit: 'h', stagger: 'h', dead: 'd', rest: 's', gate: 'm' };

NET.init = async function () {
  if (!window.claude || typeof window.claude.use !== 'function') return;
  try {
    const [room, db, user] = await Promise.all([
      claude.use('room').catch(() => null), claude.use('db').catch(() => null), claude.use('user').catch(() => null)]);
    NET.room = room; NET.db = db; NET.user = user;
    if (user) { try { NET.myId = await user.id(); } catch (e) { } try { NET.canW = await user.can('data.write'); } catch (e) { } }
    if (room) {
      room.onConnection(c => { NET.connected = c; }, () => { NET.connected = false; NET.room = null; });
      room.onPeers(ch => NET.onPeers(ch), () => { });
    }
    if (db) NET.subscribeSouls();
    NET.ready = true;
    if (db && NET.myId && G.onCloudReady) G.onCloudReady();
  } catch (e) { NET.ready = true; }
};
NET.canWrite = function () { return !!(NET.db && NET.myId && NET.canW !== false); };
NET.statusText = function () {
  if (!NET.room && !NET.db) return '<span>○ самотній світ</span>';
  const n = [...NET.ghosts.values()].filter(g => g.alive).length;
  if (NET.room && NET.connected) return `<span class="on">◉ онлайн</span> · ${n ? n + ' ' + (n === 1 ? 'фантом' : n < 5 ? 'фантоми' : 'фантомів') + ' у світі' : 'поки нікого'}`;
  return '<span>◌ шукаю інших…</span>';
};

NET.resolveName = function (id) {
  if (!id) return 'Безіменний';
  if (NET.names.has(id)) return NET.names.get(id);
  NET.names.set(id, 'Мандрівник');
  if (NET.user && NET.user.profiles) NET.user.profiles([id]).then(ps => { const p = ps && ps[id]; if (p && p.name) NET.names.set(id, p.name.split(' ')[0]); }).catch(() => { });
  return 'Мандрівник';
};

// ---------- presence ----------
NET.tick = function () {
  if (!NET.room || !NET.connected || !G.started) return;
  const now = performance.now();
  if (now - NET.lastSend < 110) return;
  NET.lastSend = now;
  const P = G.player;
  const r2 = v => Math.round(v * 100) / 100;
  const pres = { x: r2(P.x), z: r2(P.z), y: r2(P.y), f: r2(P.face), a: ANIM_CODE[P.state] || 'm', k: P.atk || '', h: r2(P.hp / P.maxHp), lv: P.level, ev: NET.ev, id: NET.myId || null };
  NET.room.presence(pres).catch(() => { });
};
NET.event = function (type, data) { NET.ev = { seq: NET.ev.seq + 1, type, data }; };

NET.onPeers = function (ch) {
  const seen = new Set();
  for (const p of ch.peers) {
    if (p.sameTab || p.kind !== 'viewer') continue;
    const s = p.presence || {};
    if (typeof s.x !== 'number' || typeof s.z !== 'number') continue;
    seen.add(p.peer);
    let g = NET.ghosts.get(p.peer);
    if (!g) {
      g = { peer: p.peer, rig: buildKnight({ metal: hex(0x9ec8ff), dark: hex(0x5a7ab0), cloth: hex(0x3a5a9a), eye: [.6, .9, 1] }), x: s.x, z: s.z, y: s.y || 0, face: s.f || 0, tx: s.x, tz: s.z, ty: s.y || 0, tf: s.f || 0, phase: 0, speed: 0, st: 0, lastA: '', evSeq: (s.ev && s.ev.seq) || 0, alive: true, vis: false };
      NET.ghosts.set(p.peer, g);
      const nm = NET.resolveName(p.by || (typeof s.id === 'string' ? s.id : null));
      if (G.started) UI.feed(`Фантом ${nm} увійшов у світ`);
    }
    g.by = p.by || (typeof s.id === 'string' ? s.id : null);
    g.tx = clamp(+s.x || 0, -130, 130); g.tz = clamp(+s.z || 0, -130, 130); g.ty = +s.y || 0; g.tf = +s.f || 0;
    if (s.a !== g.a) { g.a = String(s.a).slice(0, 2); g.st = 0; g.k = String(s.k || '').slice(0, 10); }
    g.h = +s.h || 0; g.lv = +s.lv || 1; g.alive = true;
    if (s.ev && typeof s.ev.seq === 'number' && s.ev.seq !== g.evSeq) { g.evSeq = s.ev.seq; NET.onGhostEvent(g, s.ev); }
  }
  for (const [k, g] of NET.ghosts) if (!seen.has(k)) { NET.ghosts.delete(k); }
};

NET.onGhostEvent = function (g, ev) {
  const nm = NET.resolveName(g.by);
  const d = ev.data || {};
  switch (ev.type) {
    case 'spell': NET.replaySpell(g, +d.i || 0, +d.x || g.x, +d.z || g.z); break;
    case 'boss': UI.feed(`${nm} здолав: ${d.n === 'karon' ? 'Аш’Карона' : 'Безликого Стража'}`); break;
    case 'died': UI.feed(`${nm} згас`); break;
    case 'level': UI.feed(`${nm} досяг рівня ${+d.l || 0}`); break;
  }
};
NET.replaySpell = function (g, i, x, z) {
  if (dist2(g.x, g.z, G.player.x, G.player.z) > 40) return;
  const y = World.groundY(x, z);
  if (i === 0) setTimeout(() => { for (let k = 0; k < 80; k++) { const a = rnd(0, TAU), v = rnd(2, 8); FX.add({ x, y: y + .5, z, vx: Math.sin(a) * v, vy: rnd(0, 6), vz: Math.cos(a) * v, life: rnd(.3, .8), col: [1, rnd(.3, .7), .05], emis: 3, mat: MAT.FIRE, glyph: 0, drag: 3 }); } FX.light(x, y + 1, z, 10, [1, .55, .2], 2.5, 3); }, 400);
  if (i === 1) FX.bolts.push({ a: [g.x, g.y + 1.4, g.z], b: [x, y + 1, z], t: 0, dur: .3, col: [.6, .9, 1] });
  if (i === 2) FX.rings.push({ x: g.x, y: g.y, z: g.z, r0: .5, r1: 7.5, t: 0, dur: .55, col: [.6, .9, 1], emis: 3, mat: MAT.ICE });
  if (i === 3) { FX.rings.push({ x, y, z, r0: .5, r1: 9, t: 0, dur: .9, col: [.75, .35, 1], emis: 3, mat: MAT.RUNE }); FX.blink(x, y + 1, z); }
};

NET.update = function (dt) {
  for (const g of NET.ghosts.values()) {
    const ox = g.x, oz = g.z;
    g.x = lerp(g.x, g.tx, Math.min(1, dt * 8)); g.z = lerp(g.z, g.tz, Math.min(1, dt * 8)); g.y = lerp(g.y, g.ty, Math.min(1, dt * 8));
    g.face = angLerp(g.face, g.tf, Math.min(1, dt * 10));
    const sp = Math.hypot(g.x - ox, g.z - oz) / Math.max(dt, 1e-4);
    g.speed = lerp(g.speed, sp, Math.min(1, dt * 6)); g.phase += dt * g.speed * 2.1; g.st += dt;
    let pose;
    switch (g.a) {
      case 'r': pose = samplePose(CLIPS.roll, Math.min(1, g.st / .62)); break;
      case 'a': { const A = PATTACKS[g.k] || PATTACKS.l1; pose = samplePose(CLIPS[A.clip], Math.min(1, g.st / A.dur)); break; }
      case 'b': pose = blendPose(locoPose(g.phase, .5, GUARD, G.time), samplePose(CLIPS.block, 0), .85); break;
      case 'c': pose = samplePose(CLIPS.cast, Math.min(1, g.st / .6)); break;
      case 'f': pose = samplePose(CLIPS.flask, Math.min(1, g.st / 1.15)); break;
      case 'h': pose = samplePose(CLIPS.hit, Math.min(1, g.st / .42)); break;
      case 'd': pose = samplePose(CLIPS.death, Math.min(1, g.st / 1.6)); break;
      case 's': pose = samplePose(CLIPS.kneel, 0); break;
      default: pose = locoPose(g.phase, g.speed / 3.2, GUARD, G.time);
    }
    g.rig.setPose(pose);
    g.rig.compute(g.x, g.y, g.z, g.face, 1);
    g.vis = dist2(g.x, g.z, G.player.x, G.player.z) < 30;
    g.name = NET.resolveName(g.by) + (g.lv ? ` · ${g.lv}` : '');
  }
};
NET.draw = function () {
  for (const g of NET.ghosts.values()) {
    if (!g.vis) continue;
    g.rig.submit([.55, .7, 1], .55, MAT.GHOST, false);
    R.light(g.x, g.y + 2, g.z, 5, .5, .7, 1, .6);
    if (Math.random() < .3) FX.add({ x: g.x + rnd(-.4, .4), y: g.y + rnd(0, 1.8), z: g.z + rnd(-.4, .4), vy: rnd(.3, .9), life: .7, col: [.6, .8, 1], emis: 1.5, glyph: symCode(pick(['·', '°', '.'])) });
  }
};

// ---------- notes & stains (db) ----------
NET.subscribeSouls = function () {
  try {
    NET.db.collection('souls').limit(400).onSnapshot((snap) => {
      const souls = [];
      for (const d of snap.docs) { const v = d.data(); if (v) souls.push({ id: d.id, v }); }
      NET.souls = souls;
      G.rebuildShared();
    }, () => { });
  } catch (e) { }
};
NET.mySoul = function () {
  if (!NET.soulDoc) {
    const mine = NET.souls.find(s => s.id === NET.myId);
    NET.soulDoc = mine ? JSON.parse(JSON.stringify(mine.v)) : { msgs: [], stain: null, lv: 1, bosses: [] };
  }
  return NET.soulDoc;
};
NET.saveSoul = async function () {
  if (!NET.canWrite()) return 'нема зв’язку';
  if (NET.writing) { NET.pendingWrite = true; return true; }
  NET.writing = true;
  let res = true;
  try {
    const d = NET.mySoul();
    d.ts = Date.now();
    await NET.db.doc('souls/' + NET.myId).set(d);
  } catch (e) { res = e && e.code === 'invalid_argument' ? 'немає права писати у цей світ' : 'не вдалося зберегти'; if (e && e.code === 'invalid_argument') NET.canW = false; }
  NET.writing = false;
  if (NET.pendingWrite) { NET.pendingWrite = false; NET.saveSoul(); }
  return res;
};
NET.addNote = async function (x, z, t, w) {
  const d = NET.mySoul();
  d.msgs = (d.msgs || []).slice(-5);
  d.msgs.push({ x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, t, w, ts: Date.now() });
  return NET.saveSoul();
};
NET.setStain = function (x, z, cause) {
  if (!NET.canWrite()) return;
  const d = NET.mySoul();
  d.stain = { x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, c: String(cause || '').slice(0, 40), ts: Date.now() };
  d.lv = G.player.level;
  NET.saveSoul();
};
NET.markBoss = function (id) {
  if (!NET.canWrite()) return;
  const d = NET.mySoul();
  d.bosses = [...new Set([...(d.bosses || []), id])];
  NET.saveSoul();
};

// ---------- cloud save (private per player) ----------
NET.loadCloudSave = async function () {
  if (!NET.db || !NET.myId) return null;
  try { const s = await NET.db.doc(`data/users/${NET.myId}/save`).get(); return s.exists ? s.data() : null; } catch (e) { return null; }
};
NET._saving = false; NET._saveQueued = null;
NET.cloudSave = async function (data) {
  if (!NET.canWrite()) return;
  if (NET._saving) { NET._saveQueued = data; return; }
  NET._saving = true;
  try { await NET.db.doc(`data/users/${NET.myId}/save`).set(data); } catch (e) { }
  NET._saving = false;
  if (NET._saveQueued) { const q = NET._saveQueued; NET._saveQueued = null; NET.cloudSave(q); }
};
