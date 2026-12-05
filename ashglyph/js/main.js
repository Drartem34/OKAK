'use strict';
// ============================================================
//  ASHGLYPH — main loop, input, game flow, saving
// ============================================================
const G = {
  started: false, paused: false, menuOpen: false, time: 0, rt: 0, dt: 0, hitstop: 0, shake: 0, fps: 60,
  player: null, enemies: [], notes: [], stains: [], localNotes: [], litAltars: new Set(['a0']),
  picked: new Set(), bossesDown: new Set(), gateOpen: false, inArena: false, boss: null, bossActive: false,
  ngPlus: 0, kills: 0, deaths: 0, myStain: null, region: null, touch: false, showFps: false, zoom: 15,
  allies: [], drops: [], tier: 0, dt: 0, incense: 0, saveT: 0, autoT: 40, bloodK: 0, bloodPrev: 0,
};
const Input = {
  keys: {}, ax: 0, ay: 0, sprint: false, block: false, heavyHeld: false, buf: {}, mouseAim: false, aimPt: null, mx: 0, my: 0, stick: null,
  press(a) { this.buf[a] = G.rt; },
  has(a) { return this.buf[a] !== undefined && G.rt - this.buf[a] < .35; },
  take(a) { const h = this.has(a); delete this.buf[a]; return h; },
};
const SAVE_KEY = 'ashglyph-save-v1', PREF_KEY = 'ashglyph-prefs-v1';
const lsGet = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };

// ---------------- boot ----------------
G.boot = async function () {
  G.touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const prefs = lsGet(PREF_KEY) || {};
  R.density = prefs.dv === 2 && prefs.density != null ? prefs.density : (G.touch ? 0 : 1);
  R.shadowsOn = prefs.shadows ?? true;
  R.shadowSize = G.touch ? 1024 : 2048;
  SFX.vol = prefs.vol ?? .8; SFX.musicVol = prefs.music ?? .55; VO.vol = prefs.vo ?? 1; G.showFps = !!prefs.fps;
  G.zoom = G.touch ? 10.5 : 11.5;
  UI.init();
  // wait for fonts (bounded)
  try {
    await Promise.race([
      Promise.all(['700 16px "JetBrains Mono"', '16px "Noto Sans Runic"', '700 20px "Cormorant SC"'].map(f => document.fonts.load(f, 'ᚠAЖ'))),
      new Promise(r => setTimeout(r, 2500))]);
  } catch (e) { }
  try { R.init($('gl')); }
  catch (e) { $('titleMenu').innerHTML = `<div class="err">Цей браузер не підтримує WebGL2, тож світ рун не може постати. Спробуй Chrome, Edge, Firefox або Safari 16+.</div>`; return; }
  await new Promise(r => setTimeout(r, 30));
  World.build();
  RPG.init();
  G.player = new Player();
  Inv.recompute(); Inv.applySlots();
  const a0 = World.altars[0];
  G.player.x = a0.x; G.player.z = a0.z + 2; G.player.face = Math.PI;
  G.player.setState('rest');
  G.spawnEnemies();
  G.bindInput();
  window.addEventListener('resize', () => R.resize());
  NET.init();
  const save = lsGet(SAVE_KEY);
  UI.showTitle(!!save);
  requestAnimationFrame(G.frame);
};

G.savePrefs = function () { lsSet(PREF_KEY, { dv: 2, density: R.density, shadows: R.shadowsOn, vol: SFX.vol, music: SFX.musicVol, vo: VO.vol, fps: G.showFps }); };

G.spawnEnemies = function () {
  G.enemies = []; G.allies = []; Dread.calcTier();
  for (const [t, x, z, f] of SPAWNS) G.enemies.push(new Enemy(t, x, z, { dormant: f === 'd' }));
  if (!G.bossesDown.has('warden')) G.enemies.push(new Enemy('warden', 0, -46, { face: 0 }));
  if (!G.bossesDown.has('necro')) G.enemies.push(new Enemy('necro', -60, 85, { face: Math.PI / 2 }));
  if (!G.bossesDown.has('karon')) G.enemies.push(new Enemy('karon', CRATER.x, CRATER.z - 4, { face: 0 }));
  G.boss = null; G.bossActive = false;
  Spells.reset();
};

// ---------------- save / load ----------------
G.saveData = function () {
  const P = G.player;
  return {
    v: 1, stats: P.stats, ash: P.ash, shards: P.shards, weaponLvl: P.weaponLvl, maxFlasks: P.maxFlasks, altar: P.altar,
    lit: [...G.litAltars], items: [...G.picked], bosses: [...G.bossesDown], ng: G.ngPlus, kills: G.kills, deaths: G.deaths,
    stain: G.myStain, notes: G.localNotes, ts: Date.now(), rpg: RPG.serialize(),
  };
};
G.save = function () { if (!G.started) return; const d = G.saveData(); lsSet(SAVE_KEY, d); NET.cloudSave(d); G.saveT = 0; G.autoT = 40; UI.saved(); };
G.saveSoon = function () { if (G.started) G.saveT = G.saveT > 0 ? Math.min(G.saveT, 1.5) : 1.5; };
G.applySave = function (s) {
  const P = G.player;
  P.stats = Object.assign({ vit: 1, end: 1, str: 1, int: 1 }, s.stats || {});
  P.ash = s.ash || 0; P.shards = s.shards || 0; P.weaponLvl = s.weaponLvl || 0; P.maxFlasks = s.maxFlasks || 3; P.altar = s.altar || 'a0';
  G.litAltars = new Set(s.lit || ['a0']); G.picked = new Set(s.items || []); G.bossesDown = new Set(s.bosses || []);
  G.ngPlus = s.ng || 0; G.kills = s.kills || 0; G.deaths = s.deaths || 0; G.myStain = s.stain || null; G.localNotes = s.notes || [];
  G.gateOpen = G.bossesDown.has('karon');
  RPG.load(s.rpg);
  P.recalc(); P.fullRestore();
};
G.onCloudReady = async function () {
  if (G.started) return;
  const cloud = await NET.loadCloudSave();
  const local = lsGet(SAVE_KEY);
  if (cloud && (!local || (cloud.ts || 0) > (local.ts || 0))) { lsSet(SAVE_KEY, cloud); if (!G.started) UI.showTitle(true); }
};

G.start = function (fresh) {
  SFX.init();
  if (fresh) { try { localStorage.removeItem(SAVE_KEY); } catch (e) { } G.applySave({}); }
  else G.applySave(lsGet(SAVE_KEY) || {});
  G.spawnEnemies();
  const a = World.altars.find(x => x.id === G.player.altar) || World.altars[0];
  G.placeAtAltar(a);
  $('title').classList.add('hide'); $('hud').classList.remove('hide');
  if (G.touch) { $('touch').classList.remove('hide'); document.body.classList.add('touch'); }
  G.started = true; G.paused = false;
  G.player.setState('move');
  R.post.fade = 1;
  G.rebuildShared();
  setTimeout(() => UI.region(World.regionAt(G.player.x, G.player.z) || REGIONS[0]), 600);
  if (fresh) setTimeout(() => UI.toast(G.touch ? 'Вівтар поруч: торкнись E, щоб відпочити' : 'Підійди до вівтаря й натисни E. Esc — керування'), 3500);
  if (fresh) setTimeout(() => UI.hint('start', 'Неподалік сидить сліпа Ілеана. Поговори з нею (E). Журнал і карта — I та M' + (G.touch ? ' (кнопка ▤).' : '.')), 7000);
  G.save();
};
G.placeAtAltar = function (a) {
  const P = G.player;
  P.x = a.x; P.z = a.z + 2.2; P.y = World.groundY(P.x, P.z); P.face = Math.PI; P.vx = P.vz = 0;
  G.inArena = false;
};

// ---------------- events ----------------
G.alertNearby = function (e) {
  for (const o of G.enemies) if (!o.dead && !o.aggro && !o.boss && o !== e && o.state === 'idle' && !o.def.critter && !o.disguised && dist2(o.x, o.z, e.x, e.z) < 7) { o.aggro = true; o.setState('chase'); }
};
G.bossCanWake = function (e) {
  if (e.type === 'warden') return dist2(G.player.x, G.player.z, e.hx, e.hz) < 13;
  if (e.type === 'karon') return G.inArena;
  if (e.type === 'necro') return dist2(G.player.x, G.player.z, e.hx, e.hz) < 11;
  return false;
};
G.onBossWake = function (e) {
  G.boss = e; G.bossActive = true;
  SFX.bossMusic(true, e.type); SFX.roar();
  UI.banner(e.def.name, 'bad');
  setTimeout(() => { if (G.boss === e && G.bossActive) VO.play(e.type + '_wake', { sub: true, ch: 'boss' }); }, 1600);
  G.shake = .6;
};
G.onBossReset = function (e) { if (G.boss === e) { VO.stop('boss'); G.bossActive = false; SFX.bossMusic(false); e.hp = e.maxHp; e.phase2 = false; e.roared = false; } };
G.onBossDefeated = function (e) {
  const tier0 = G.tier;
  G.bossesDown.add(e.type); G.bossActive = false; SFX.bossMusic(false);
  VO.play(e.type + '_die', { sub: true, ch: 'boss' });
  SFX.victory(); UI.banner(e.type === 'karon' ? 'ПОЖИРАЧА ПОВАЛЕНО' : e.type === 'necro' ? 'СЕСТРУ УПОКОЄНО' : 'ВОРОГА ПОВАЛЕНО', 'good');
  if (e.type === 'necro') { for (const o of G.enemies) if (o.summoned && !o.dead) Combat.kill(o, G.player); setTimeout(() => UI.toast('Кістки на пагорбі нарешті затихли'), 3800); }
  if (Dread.calcTier() > tier0 && e.type !== 'karon') setTimeout(() => { UI.banner('СВІТ ТЕМНІШАЄ', 'bad'); UI.toast(`Рівень загрози ${G.tier}: вороги сильніші, а кривавий місяць сходить над королівством`); SFX.bloodMoon(); }, 6500);
  NET.event('boss', { n: e.type }); NET.markBoss(e.type);
  if (e.type === 'warden') { G.player.shards += 2; setTimeout(() => UI.toast('Печать на Рунічній Завісі тріснула. Шлях до кратера відкрито'), 3800); }
  if (e.type === 'karon') { G.gateOpen = true; R.env.moonCol = [.75, .7, .8]; setTimeout(() => { G.paused = true; UI.openVictory(); }, 6500); }
  G.save();
};
G.onGatePassed = function () {
  G.inArena = true; SFX.gate();
  UI.toast('Завіса зімкнулася за спиною');
};
G.onPlayerDeath = function (cause) {
  G.deaths++;
  SFX.youDied(); SFX.bossMusic(false);
  const P = G.player;
  // a fall into the sea leaves the ash on the last firm ground above it
  const [sx, sz] = P.fall && P.safe ? P.safe : [P.x, P.z];
  G.myStain = P.ash > 0 ? { x: sx, z: sz, ash: P.ash } : null;
  P.ash = 0;
  for (const a of G.allies) a.life = 0;
  NET.setStain(sx, sz, cause); NET.event('died', {});
  setTimeout(() => UI.died(true, cause ? `${cause}` : ''), 1400);
  setTimeout(() => {
    UI.died(false);
    G.respawn();
  }, 5200);
};
G.respawn = function () {
  const P = G.player;
  P.fullRestore(); P.setState('move'); P.lock = null; P.burn = 0;
  G.spawnEnemies();
  const a = World.altars.find(x => x.id === P.altar) || World.altars[0];
  G.placeAtAltar(a);
  R.post.fade = 1;
  G.save();
};
G.restAt = function (a) {
  const P = G.player;
  if (!G.litAltars.has(a.id)) { G.litAltars.add(a.id); UI.banner('ВІВТАР ЗАПАЛЕНО', 'good'); }
  P.altar = a.id; P.fullRestore(); P.setState('rest'); P.lock = null;
  P.face = Math.atan2(a.x - P.x, a.z - P.z);
  G.spawnEnemies(); SFX.rest();
  FX.heal(P);
  G.save();
  setTimeout(() => UI.openAltar(a), 500);
};
G.leaveAltar = function () { G.player.setState('move'); G.paused = false; };
G.travel = function (id) {
  const a = World.altars.find(x => x.id === id); if (!a) return;
  UI.close(); R.post.fade = 1;
  G.placeAtAltar(a); G.player.altar = a.id; G.player.setState('rest');
  G.save();
  setTimeout(() => UI.openAltar(a), 700);
};
G.newCycle = function () {
  G.ngPlus++; G.bossesDown.clear(); G.gateOpen = false; G.picked.clear();
  R.env.moonCol = [.42, .5, .72];
  G.respawn(); G.paused = false;
  UI.banner(`ЦИКЛ ${G.ngPlus + 1}`, 'bad');
};
G.writeNote = async function (t, w) {
  const P = G.player;
  if (NET.canWrite()) {
    const r = await NET.addNote(P.x, P.z, t, w);
    if (r === true) { G.rebuildShared(); return true; }
    return 'Не вдалося: ' + r;
  }
  G.localNotes = G.localNotes.slice(-5); G.localNotes.push({ x: P.x, z: P.z, t, w, ts: Date.now() });
  G.rebuildShared(); G.save(); return true;
};
G.rebuildShared = function () {
  const notes = [], stains = [];
  const now = Date.now();
  for (const s of NET.souls) {
    const v = s.v, mine = s.id === NET.myId;
    if (Array.isArray(v.msgs)) for (const m of v.msgs.slice(-6)) {
      if (typeof m.x !== 'number' || typeof m.z !== 'number') continue;
      const tx = MSG_TEMPLATES[m.t | 0], wd = MSG_WORDS[m.w | 0]; if (!tx || !wd) continue;
      notes.push({ key: s.id + m.ts, x: clamp(m.x, -110, 110), z: clamp(m.z, -110, 110), text: tx.replace('___', wd), by: s.id, mine });
    }
    if (!mine && v.stain && typeof v.stain.x === 'number' && now - (v.stain.ts || 0) < 3 * 864e5) stains.push({ key: s.id, x: clamp(v.stain.x, -110, 110), z: clamp(v.stain.z, -110, 110), cause: String(v.stain.c || '').slice(0, 40), by: s.id, ts: v.stain.ts });
  }
  if (!NET.canWrite()) for (const m of G.localNotes) notes.push({ key: 'l' + m.ts, x: m.x, z: m.z, text: MSG_TEMPLATES[m.t].replace('___', MSG_WORDS[m.w]), by: null, mine: true });
  G.notes = notes.slice(-120); G.stains = stains.slice(-60);
};

// ---------------- interaction ----------------
G.interactTarget = function () {
  const P = G.player;
  if (!['move', 'block'].includes(P.state)) return null;
  for (const a of World.altars) if (dist2(P.x, P.z, a.x, a.z) < 2.8) return { kind: 'altar', a, label: G.litAltars.has(a.id) ? 'Відпочити біля вівтаря' : 'Запалити вівтар' };
  const npc = NPC.near(P); if (npc) return { kind: 'npc', n: npc, label: `Говорити: ${npc.name}` };
  const lore = Lore.near(P); if (lore) return { kind: 'lore', l: lore, label: 'Підняти записку' };
  for (const it of World.items) if (!G.picked.has(it.id) && dist2(P.x, P.z, it.x, it.z) < 1.8) return { kind: 'item', it, label: it.kind === 'rune' ? 'Підняти руну' : it.kind === 'scroll' ? 'Підняти сувій' : 'Підняти' };
  if (dist2(P.x, P.z, FOG_GATE.x, FOG_GATE.z) < 3.2 && !G.inArena && !G.bossesDown.has('karon') && P.z > FOG_GATE.z) return { kind: 'gate', label: G.bossesDown.has('warden') ? 'Пройти крізь Рунічну Завісу' : 'Завіса скріплена печаттю Стража' };
  for (const n of G.notes) if (dist2(P.x, P.z, n.x, n.z) < 1.6) return { kind: 'note', n, label: 'Прочитати напис' };
  for (const s of G.stains) if (dist2(P.x, P.z, s.x, s.z) < 1.4) return { kind: 'stain', s, label: 'Торкнутися сліду загиблого' };
  return null;
};
G.interact = function () {
  const t = G.interactTarget(); if (!t) return;
  const P = G.player;
  if (t.kind === 'altar') G.restAt(t.a);
  else if (t.kind === 'npc') NPC.talk(t.n);
  else if (t.kind === 'lore') Lore.take(t.l);
  else if (t.kind === 'item') {
    G.picked.add(t.it.id); SFX.pickup();
    if (t.it.kind === 'shard') { P.shards++; UI.banner('РУНІЧНИЙ УЛАМОК', 'good'); UI.toast('Загартуй клинок біля вівтаря'); }
    if (t.it.kind === 'flask') { P.maxFlasks = Math.min(7, P.maxFlasks + 1); P.flasks++; UI.banner('ОСКОЛОК СЯЙВА', 'good'); UI.toast('Флакон Сяйва: +1 заряд'); }
    if (t.it.kind === 'ash') { P.ash += 600; UI.ashGain(600); UI.toast('Жменя давнього попелу'); }
    if (t.it.kind === 'rune') Inv.learn(t.it.code);
    if (t.it.kind === 'scroll') { Inv.canon.add(t.it.spell); const sp = Inv.spellById(t.it.spell); UI.banner('СУВІЙ: ' + sp.name.toUpperCase(), 'good'); if (!Inv.slots.includes(t.it.spell)) { const i = Inv.slots.indexOf(null); if (i >= 0) { Inv.slots[i] = t.it.spell; Inv.applySlots(); } } UI.hint('scroll', 'Нові чари можна поставити в слот у журналі (I → «Чари»).'); }
    if (t.it.kind === 'mats') for (const [k, n] of Object.entries(t.it.mats)) Inv.addMat(k, n);
    FX.heal(P); G.save();
  } else if (t.kind === 'gate') {
    if (!G.bossesDown.has('warden')) { UI.toast('Здолай Безликого Стража в Руїнах Храму'); SFX.deny(); return; }
    P.face = Math.PI; P.setState('gate'); SFX.gate();
  } else if (t.kind === 'note') {
    $('readQ').textContent = t.n.text;
    $('readA').textContent = t.n.mine ? 'твій напис' : `залишив: ${NET.resolveName(t.n.by)}`;
    $('reading').classList.remove('hide'); G.readingT = 4;
  } else if (t.kind === 'stain') {
    $('readQ').textContent = `Тут згас ${NET.resolveName(t.s.by)}`;
    $('readA').textContent = t.s.cause ? `причина: ${t.s.cause}` : 'причина невідома';
    $('reading').classList.remove('hide'); G.readingT = 4;
    FX.blink(t.s.x, World.groundY(t.s.x, t.s.z), t.s.z);
  }
};
G.toggleLock = function () {
  const P = G.player;
  if (P.lock) { P.lock = null; return; }
  let best = null, bs = 1e9;
  const ref = Input.mouseAim && Input.aimPt ? Input.aimPt : [P.x + Math.sin(P.face) * 4, 0, P.z + Math.cos(P.face) * 4];
  for (const e of G.enemies) {
    if (e.dead || e.phased || e.def.critter || e.disguised) continue;
    const d = dist2(P.x, P.z, e.x, e.z); if (d > 18) continue;
    const s = dist2(ref[0], ref[2], e.x, e.z) + d * .3;
    if (s < bs) { bs = s; best = e; }
  }
  P.lock = best; if (best) SFX.ui();
};

// ---------------- input ----------------
G.bindInput = function () {
  const K = Input.keys;
  const updAxes = () => {
    if (Input.stick) return;
    Input.ax = (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0);
    Input.ay = (K.KeyW || K.ArrowUp ? 1 : 0) - (K.KeyS || K.ArrowDown ? 1 : 0);
  };
  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT')) return;
    if (e.code === 'Tab' || e.code === 'Space') e.preventDefault();
    if (G.started && UI.jrnOpen && (e.code === 'KeyI' || e.code === 'KeyM')) { const b = RUI.jBack; if (b) b(); else { UI.close(); G.paused = false; } return; }
    if (e.code === 'Escape') {
      if (!G.started) return;
      if (G.menuOpen) { if (G.player.state === 'rest') { UI.close(); G.leaveAltar(); } else { UI.close(); G.paused = false; } }
      else if (G.player.state !== 'dead') UI.openPause();
      return;
    }
    if (G.menuOpen || !G.started) return;
    if (e.repeat) return;
    K[e.code] = true; updAxes();
    switch (e.code) {
      case 'Space': Input.press('roll'); break;
      case 'ShiftLeft': case 'ShiftRight': Input.sprint = true; break;
      case 'KeyF': Input.press('heavy'); Input.heavyHeld = true; break;
      case 'KeyR': Input.press('flask'); break;
      case 'KeyE': G.interact(); break;
      case 'Tab': case 'KeyQ': G.toggleLock(); break;
      case 'KeyT': if (G.player.state === 'move') UI.openComposer(); break;
      case 'KeyJ': Input.press('attack'); break;
      case 'KeyC': Input.press('quick'); break;
      case 'KeyI': if (G.player.state !== 'dead') UI.openJournal('gear'); break;
      case 'KeyM': if (G.player.state !== 'dead') UI.openJournal('map'); break;
      case 'KeyK': Input.block = true; break;
      case 'Digit1': case 'Digit2': case 'Digit3': case 'Digit4': Input.press('spell' + (+e.code.slice(5) - 1)); break;
    }
  });
  window.addEventListener('keyup', (e) => {
    K[e.code] = false; updAxes();
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') Input.sprint = false;
    if (e.code === 'KeyF') Input.heavyHeld = false;
    if (e.code === 'KeyK') Input.block = false;
  });
  window.addEventListener('blur', () => { for (const k in K) K[k] = false; Input.ax = Input.ay = 0; Input.block = Input.sprint = Input.heavyHeld = false; if (G.started && !G.menuOpen && G.player.state !== 'dead') UI.openPause(); });
  const cv = $('gl');
  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('mousemove', (e) => { Input.mx = e.clientX; Input.my = e.clientY; Input.mouseAim = true; });
  cv.addEventListener('mousedown', (e) => {
    if (!G.started || G.menuOpen) return;
    Input.mouseAim = true;
    if (e.button === 0) Input.press('attack');
    if (e.button === 2) Input.block = true;
    if (e.button === 1) { e.preventDefault(); G.toggleLock(); }
  });
  window.addEventListener('mouseup', (e) => { if (e.button === 2) Input.block = false; });
  cv.addEventListener('wheel', (e) => { G.zoom = clamp(G.zoom + Math.sign(e.deltaY) * 1.2, 7, 24); }, { passive: true });
  // touch
  const stick = $('stick'), knob = stick.querySelector('i');
  stick.addEventListener('pointerdown', (e) => { stick.setPointerCapture(e.pointerId); Input.stick = { id: e.pointerId }; moveStick(e); });
  const moveStick = (e) => {
    if (!Input.stick || Input.stick.id !== e.pointerId) return;
    const r = stick.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let dx = (e.clientX - cx) / (r.width / 2), dy = (e.clientY - cy) / (r.height / 2);
    const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
    Input.ax = dx; Input.ay = -dy; Input.sprint = l > .95;
    knob.style.transform = `translate(${dx * 38}px,${dy * 38}px)`;
  };
  stick.addEventListener('pointermove', moveStick);
  const endStick = () => { Input.stick = null; Input.ax = Input.ay = 0; Input.sprint = false; knob.style.transform = ''; };
  stick.addEventListener('pointerup', endStick); stick.addEventListener('pointercancel', endStick);
  document.querySelectorAll('.tb').forEach(b => {
    const a = b.dataset.a;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault(); b.classList.add('on'); Input.mouseAim = false;
      if (!G.started) return;
      if (a === 'pause') { if (!G.menuOpen) UI.openPause(); return; }
      if (G.menuOpen) return;
      if (a === 'block') Input.block = true;
      else if (a === 'heavy') { Input.press('heavy'); Input.heavyHeld = true; }
      else if (a === 'interact') G.interact();
      else if (a === 'lock') G.toggleLock();
      else if (a === 'journal') { if (G.player.state !== 'dead') UI.openJournal('map'); }
      else Input.press(a);
    });
    const up = () => { b.classList.remove('on'); if (a === 'block') Input.block = false; if (a === 'heavy') Input.heavyHeld = false; };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('pointerleave', up);
  });
};

G.updateAim = function () {
  if (!Input.mouseAim) { Input.aimPt = null; return; }
  const { o, d } = R.screenRay(Input.mx, Input.my);
  let y = G.player.y, p = null;
  for (let i = 0; i < 3; i++) { const t = (y - o[1]) / d[1]; p = [o[0] + d[0] * t, y, o[2] + d[2] * t]; y = World.groundY(p[0], p[2]); }
  Input.aimPt = p;
};

// ---------------- ambient world rendering ----------------
G.drawWorldFx = function () {
  const P = G.player, cx = R.cam.tx, cz = R.cam.tz, t = G.time;
  const near = (x, z, r) => Math.abs(x - cx) < r && Math.abs(z - cz) < r;
  // braziers
  for (const b of World.braziers) {
    if (!near(b.x, b.z, 34)) continue;
    const fl = .85 + Math.sin(t * 13 + b.ph) * .1 + Math.sin(t * 7.3 + b.ph) * .08;
    R.light(b.x, b.y + .5, b.z, 9, 1, .55, .2, 1.3 * fl);
    if (Math.random() < .9) FX.add({ x: b.x + rnd(-.25, .25), y: b.y - .1, z: b.z + rnd(-.25, .25), vx: rnd(-.2, .2), vy: rnd(1.2, 2.6), vz: rnd(-.2, .2), life: rnd(.25, .6), col: [1, rnd(.35, .7), .1], emis: 2.6, mat: MAT.FIRE, glyph: 0, drag: .5 });
    R.dynPrim(PRIM.cone4, b.x, b.y - .25, b.z, 0, t * 3 + b.ph, 0, .45 * fl, .7 * fl, .45 * fl, [1, .55, .15], MAT.FIRE, 2.5);
  }
  // altars
  for (const a of World.altars) {
    if (!near(a.x, a.z, 40)) continue;
    const lit = G.litAltars.has(a.id);
    const fl = .9 + Math.sin(t * 9 + a.x) * .1;
    R.light(a.x, a.y + 2, a.z, lit ? 10 : 5, 1, lit ? .6 : .5, lit ? .25 : .5, lit ? 1.05 * fl : .35);
    R.dynPrim(PRIM.ring32, a.x, a.y + .45, a.z, 0, t * .4, 0, 3.4, 1, 3.4, lit ? [1, .5, .18] : [.4, .4, .5], MAT.RUNE, lit ? .9 : .3);
    if (lit) {
      R.dynPrim(PRIM.diamond, a.x, a.y + 2.6 + Math.sin(t * 1.5) * .15, a.z, 0, t, 0, .45, .9, .45, [1, .65, .3], MAT.FIRE, 3);
      if (Math.random() < .6) FX.add({ x: a.x + rnd(-.6, .6), y: a.y + 1, z: a.z + rnd(-.6, .6), vy: rnd(.6, 1.6), life: rnd(.8, 1.6), col: [1, .6, .25], emis: 2.5, glyph: RUNE(), mat: MAT.SYM, drag: .3 });
    }
  }
  // flowers & seeds
  for (const f of World.flowers) {
    if (!near(f[0], f[2], 28)) continue;
    const c = f[3] === 0 ? [.95, .95, .9] : f[3] === 1 ? [1, .45, .15] : [.75, .8, 1];
    R.point(f[0], f[1], f[2], c[0] * .8, c[1] * .8, c[2] * .8, f[3] === 0 ? .25 : .6, 1, MAT.SYM, symCode(f[3] === 1 ? 'ø' : (hash2(f[0] * 10 | 0, f[2] * 10 | 0) > .5 ? 'o' : '*')));
  }
  // wind-blown leaves, petals and ash, carried by the same wind as the grass
  const wd = R.windDir, wk = R.wind || 1;
  const gp = R.gustAt(P.x, P.z, t);
  if (SFX.windGain && (G.windT = (G.windT || 0) + 1) % 6 === 0) {
    const now = SFX.ctx.currentTime;
    const edge = smooth(-14, 0, coastD(P.x, P.z));
    SFX.windGain.gain.setTargetAtTime(.025 + .055 * wk * gp + .05 * edge, now, .4);
    if (SFX.surfGain) SFX.surfGain.gain.setTargetAtTime(.11 * smooth(-22, -1, coastD(P.x, P.z)), now, .8);
    if (edge > .55 && !G.seenSea && G.started && P.state !== 'dead') { G.seenSea = true; UI.toast('Обрив. Унизу б’ється об скелі Безмісячне Море'); }
    SFX.windFilter.Q.setTargetAtTime(.7 + gp * 1.5, now, .5);
  }
  if (Math.random() < (.25 + gp * .9) * wk) {
    const x = cx + rnd(-24, 24) - wd[0] * 12, z = cz + rnd(-20, 20) - wd[1] * 12;
    const forest = dist2(x, z, -40, 38) < 42, crater = dist2(x, z, CRATER.x, CRATER.z) < 32;
    const gy = World.groundY(x, z), v = rnd(2.4, 5) * wk;
    const col = crater ? [.55, .5, .46] : forest ? (Math.random() < .7 ? [.9, .32, .15] : [.7, .2, .12]) : (Math.random() < .6 ? [.45, .7, .55] : [.85, .85, .78]);
    FX.add({ x, y: gy + rnd(.4, 4.5), z, vx: wd[0] * v, vz: wd[1] * v, life: rnd(3, 5.5), col, emis: .25, mat: MAT.SYM,
      glyph: symCode('~'), leaf: [symCode('~'), crater ? symCode('·') : 1 * 32 + 25, 1 * 32 + 27], ph: rnd(0, 10) });
  }
  // fireflies / ash motes around the camera
  G.motes = G.motes || [];
  while (G.motes.length < 70) G.motes.push({ x: cx + rnd(-25, 25), z: cz + rnd(-25, 25), y: rnd(.3, 3), ph: rnd(0, 10), k: Math.random() });
  for (const m of G.motes) {
    if (Math.abs(m.x - cx) > 28 || Math.abs(m.z - cz) > 28) { m.x = cx + rnd(-25, 25); m.z = cz + rnd(-25, 25); }
    m.x += Math.sin(t * .7 + m.ph) * .02; m.z += Math.cos(t * .5 + m.ph * 1.3) * .02;
    const gy = World.groundY(m.x, m.z), inCrater = dist2(m.x, m.z, CRATER.x, CRATER.z) < 30;
    const blink = .5 + .5 * Math.sin(t * 3 + m.ph * 5);
    if (inCrater) { m.y += .03; if (m.y > 6) m.y = 0; R.point(m.x, gy + m.y, m.z, 1, .45, .1, 2 * blink, 1, MAT.SYM, symCode(m.k > .5 ? '*' : '·')); }
    else if (m.k > .5) R.point(m.x, gy + m.y + Math.sin(t + m.ph) * .3, m.z, .8, 1, .45, 2.2 * blink, 1, MAT.SYM, symCode('·'));
    else R.point(m.x, gy + m.y, m.z, .55, .55, .6, .2, 1, MAT.SYM, symCode('.'));
  }
  // items
  for (const it of World.items) {
    if (G.picked.has(it.id) || !near(it.x, it.z, 30)) continue;
    const y = World.groundY(it.x, it.z) + .9 + Math.sin(t * 2 + it.x) * .15;
    const col = it.kind === 'shard' ? [.55, .85, 1] : it.kind === 'flask' ? [1, .75, .3] : it.kind === 'rune' ? [.8, .5, 1] : it.kind === 'scroll' ? [1, .85, .45] : it.kind === 'mats' ? [.75, .78, .82] : [.9, .85, .75];
    R.dynPrim(PRIM.diamond, it.x, y - .3, it.z, 0, t * 2, 0, .35, .7, .35, col, MAT.FIRE, 2.5);
    R.light(it.x, y, it.z, 4, col[0], col[1], col[2], 1);
    if (Math.random() < .3) FX.add({ x: it.x + rnd(-.3, .3), y, z: it.z + rnd(-.3, .3), vy: rnd(.5, 1.2), life: .8, col, emis: 2, glyph: symCode('·') });
  }
  // fog gate veil
  if (!G.bossesDown.has('karon') && near(FOG_GATE.x, FOG_GATE.z, 30)) {
    const y = World.groundY(FOG_GATE.x, FOG_GATE.z);
    const sealed = !G.bossesDown.has('warden');
    for (let i = 0; i < 6; i++) FX.add({ x: FOG_GATE.x + rnd(-2.7, 2.7), y: y + rnd(0, 4.6), z: FOG_GATE.z + rnd(-.2, .2), vy: rnd(-.2, .3), vx: rnd(-.2, .2), life: rnd(.4, .9), col: sealed ? [1, .4, .2] : [.85, .85, 1], emis: 2.2, glyph: RUNE(), mat: MAT.SYM });
    R.light(FOG_GATE.x, y + 2, FOG_GATE.z, 7, sealed ? 1 : .8, sealed ? .4 : .8, sealed ? .2 : 1, 1);
  }
  // my ash stain
  if (G.myStain && near(G.myStain.x, G.myStain.z, 30)) {
    const s = G.myStain, y = World.groundY(s.x, s.z);
    if (Math.random() < .5) FX.stain(s.x, y, s.z);
    R.light(s.x, y + 1, s.z, 4, .4, 1, .6, 1);
    R.dynPrim(PRIM.disc24, s.x, y + .05, s.z, 0, 0, 0, 1.4, 1, 1.4, [.3, 1, .55], MAT.RUNE, 1.2);
    if (dist2(P.x, P.z, s.x, s.z) < 1.3 && P.state !== 'dead') {
      P.ash += s.ash; UI.ashGain(s.ash); UI.banner('ПОПІЛ ПОВЕРНУТО', 'good'); SFX.pickup(); G.myStain = null; G.save();
    }
  }
  // others' notes & stains
  for (const n of G.notes) {
    if (!near(n.x, n.z, 26)) continue;
    const y = World.groundY(n.x, n.z);
    R.dynPrim(PRIM.ringThin, n.x, y + .05, n.z, 0, t * .3, 0, 1.6, 1, 1.6, [1, .6, .25], MAT.RUNE, 1.3);
    if (Math.random() < .08) FX.add({ x: n.x + rnd(-.5, .5), y: y + .2, z: n.z + rnd(-.5, .5), vy: .8, life: 1, col: [1, .65, .3], emis: 2, glyph: RUNE(), mat: MAT.SYM });
  }
  for (const s of G.stains) {
    if (!near(s.x, s.z, 26)) continue;
    const y = World.groundY(s.x, s.z), pul = .7 + .3 * Math.sin(t * 3 + s.x);
    R.dynPrim(PRIM.disc24, s.x, y + .04, s.z, 0, 0, 0, 1.3, 1, 1.3, [.8, .1, .08], MAT.BLOOD, .6 * pul);
  }
  // crater ambience: dying moon above the arena
  if (near(CRATER.x, CRATER.z, 40)) {
    R.light(CRATER.x, 3, CRATER.z, 26, 1, .35, .1, G.bossesDown.has('karon') ? .2 : .55);
  }
};

// ---------------- main loop ----------------
let _last = performance.now();
G.frame = function (now) {
  requestAnimationFrame(G.frame);
  let dt = Math.min(.05, (now - _last) / 1000); _last = now;
  G.rt += dt;
  G.fps = lerp(G.fps, 1 / Math.max(dt, .001), .05);
  if (Intro.on) return; // the prologue owns the screen
  if (!G.paused) {
    if (G.hitstop > 0) { G.hitstop -= dt; dt *= .08; }
    G.time += dt;
    R.time = G.time;
    G.update(dt);
  }
  G.render();
};

G.update = function (dt) {
  const P = G.player;
  if (G.started) {
    G.dt = dt;
    G.updateAim();
    P.update(dt);
    // only simulate nearby enemies
    for (const e of G.enemies) {
      const d = dist2(e.x, e.z, P.x, P.z);
      if (d < 46 || (e.state !== 'idle' && !e.dormant)) e.update(dt);
      else if (!e.computed) { e.restPose(); e.computed = true; }
    }
    G.enemies = G.enemies.filter(e => !(e.dead && e.deathT > 3));
    for (const a of G.allies) a.update(dt);
    G.allies = G.allies.filter(a => !(a.dead && a.deathT > 3));
    if (G.boss && G.boss.type === 'necro' && !G.boss.phase2 && G.boss.hp < G.boss.maxHp * .5) { G.boss.phase2 = true; G.boss.cd = 0; UI.banner('СЕСТРА КЛИЧЕ МЕРТВИХ', 'bad'); VO.play('necro_p2', { sub: true, ch: 'boss' }); Spells.enemyCast(G.boss, { cast: 'summon' }); }
    if (G.boss && G.boss.type === 'karon' && !G.boss.phase2 && G.boss.hp < G.boss.maxHp * .5) { G.boss.phase2 = true; G.boss.cd = 0; UI.toast('Пожирач у люті'); VO.play('karon_p2', { sub: true, ch: 'boss' }); }
    if (G.boss && G.boss.type === 'warden' && !G.boss.phase2 && G.boss.hp < G.boss.maxHp * .5) { G.boss.phase2 = true; G.boss.rig.blade.mat = MAT.FIRE; G.boss.rig.blade.emis = 2; G.boss.rig.blade.col = [1, .5, .15]; UI.banner('КЛИНОК СТРАЖА ПАЛАЄ', 'bad'); SFX.roar(); VO.play('warden_p2', { sub: true, ch: 'boss' }); }
    if (G.bossActive && G.boss && (P.state === 'dead')) { G.onBossReset(G.boss); G.boss.setState('return'); }
    else if (G.bossActive && G.boss && G.boss.type !== 'karon' && dist2(P.x, P.z, G.boss.hx, G.boss.hz) > 40) { G.onBossReset(G.boss); UI.toast('Ворог втратив твій слід'); }
    Proj.update(dt); Spells.update(dt); Spells.updateDark(dt); FX.update(dt); NET.update(dt); NET.tick();
    RPG.update(dt);
    if (G.saveT > 0 && (G.saveT -= dt) <= 0) G.save();
    if ((G.autoT -= dt) <= 0 && P.state !== 'dead') G.save();
    // region names
    const reg = World.regionAt(P.x, P.z);
    if (reg && reg !== G.region) { G.region = reg; UI.region(reg); }
    // prompt
    const it = G.interactTarget();
    UI.prompt(it && !G.menuOpen ? `<kbd>${G.touch ? 'E' : '[E]'}</kbd> ${it.label}` : null);
    if (G.readingT > 0 && (G.readingT -= dt) <= 0) $('reading').classList.add('hide');
    // post fx state
    R.post.lowhp = lerp(R.post.lowhp, P.hp / P.maxHp < .25 && P.state !== 'dead' ? 1 : 0, dt * 3);
    R.post.desat = lerp(R.post.desat, P.state === 'dead' ? .85 : 0, dt * 1.5);
    UI.update(dt); RUI.update(dt);
  } else {
    // title: slow orbit around the first altar
    for (const e of G.enemies) if (dist2(e.x, e.z, P.x, P.z) < 30) e.update(dt * .5);
    P.rig.setPose(samplePose(CLIPS.kneel, 0));
    P.rig.compute(P.x, World.groundY(P.x, P.z), P.z, P.face, 1);
    FX.update(dt); NET.update(dt);
  }
  R.post.flash = Math.max(0, R.post.flash - dt * 2.2);
  R.post.fade = Math.max(0, R.post.fade - dt * .9);
  G.shake = Math.max(0, G.shake - dt * 2.2);
};

G.render = function () {
  const P = G.player, c = R.cam;
  if (!R.gl || !P) return;
  // camera
  let tx = P.x, tz = P.z, ty = P.y;
  if (G.started) {
    if (Input.aimPt && P.state !== 'dead') { const dx = Input.aimPt[0] - P.x, dz = Input.aimPt[2] - P.z, l = Math.hypot(dx, dz); const k = Math.min(l, 12) / Math.max(l, .001) * .16; tx += dx * k; tz += dz * k; }
    if (P.lock) { tx = lerp(tx, P.lock.x, .25); tz = lerp(tz, P.lock.z, .25); }
    const bossZoom = G.bossActive && G.boss ? (G.boss.type === 'karon' ? 6 : 3) : 0;
    c.zoom = lerp(c.zoom, G.zoom + bossZoom, .05);
    c.yaw = Math.PI * .25;
  } else {
    c.zoom = lerp(c.zoom, G.touch ? 9.5 : 11, .05);
    c.yaw = Math.PI * .25 + Math.sin(G.rt * .05) * .25;
    tz -= 1;
  }
  const k = G.started ? .12 : .05;
  c.tx = lerp(c.tx || tx, tx, k); c.tz = lerp(c.tz || tz, tz, k); c.ty = lerp(c.ty || ty, ty, k);
  // shake
  const sh = G.shake * G.shake * .5;
  const sx = c.tx, sz = c.tz;
  c.tx += rnd(-sh, sh); c.tz += rnd(-sh, sh);
  R.updateCamera();
  c.tx = sx; c.tz = sz;
  // environment
  const reg = G.region?.id;
  const env = R.env;
  const tgtDark = reg === 'crater' ? 15 : reg === 'ruins' ? 16 : 19;
  env.darkR = lerp(env.darkR, tgtDark, .02);
  env.darkMin = .32;
  const md = [-.35, -.62, -.7]; const ml = Math.hypot(...md); env.moonDir = md.map(v => v / ml);
  if (!env.moonCol || env.moonCol.length !== 3) env.moonCol = [.42, .5, .72];
  if (!env._init) { env.moonCol = [.42, .5, .72]; env._init = true; }
  env.amb = reg === 'crater' ? [.09, .05, .05] : reg === 'crypt' ? [.035, .06, .045] : reg === 'village' ? [.07, .06, .07] : [.05, .065, .11];
  const bm = clamp(Dread.blood / 4, 0, 1) * (Dread.blood > 0 ? 1 : 0);
  G.bloodK = lerp(G.bloodK || 0, bm, .02);
  if (G.bloodK > .01) { env.amb = mixc(env.amb, [.11, .02, .02], G.bloodK * .8); env.moonCol = mixc(G.bossesDown.has('karon') ? [.75, .7, .8] : [.42, .5, .72], [.85, .18, .12], G.bloodK); }
  else if (G.bloodPrev > .01) env.moonCol = G.bossesDown.has('karon') ? [.75, .7, .8] : [.42, .5, .72];
  G.bloodPrev = G.bloodK;
  R.playerPos = [P.x, P.y, P.z];
  R.cutR = G.started ? 3.4 : 0;
  // submit
  P.draw();
  for (const e of G.enemies) { if (Math.abs(e.x - c.tx) < 34 && Math.abs(e.z - c.tz) < 34) e.draw(); }
  for (const a of G.allies) a.draw();
  NET.draw();
  G.drawWorldFx();
  if (G.started) RPG.draw(); else NPC.draw();
  Proj.draw(); Spells.draw(); FX.draw();
  R.render(World);
};

window.addEventListener('load', () => { G.boot().catch(err => { console.error(err); const m = $('titleMenu'); if (m) m.innerHTML = `<div class="err">Помилка запуску: ${escapeHTML(err.message || err)}</div>`; }); });
