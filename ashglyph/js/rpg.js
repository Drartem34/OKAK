'use strict';
// ============================================================
//  ASHGLYPH — RPG layer: gear, materials, rune weaving, soul forge,
//  loot, quests, lore, folk, fog-of-war map, dread events
// ============================================================

const RAR = { common: '#cfc6b0', rare: '#7fb6ff', epic: '#c58cff', unique: '#ffb35a', quest: '#8fe3a0' };
const RAR_N = { common: 'звичайне', rare: 'рідкісне', epic: 'епічне', unique: 'унікальне', quest: 'завдання' };

// ---------- crafting materials & consumables ----------
const MATS = {
  iron: { name: 'Залізний брухт', glyph: '¤', col: '#9aa0a8', desc: 'Іржаві шматки обладунків. Коваль знайде їм застосування.' },
  bone: { name: 'Стара кістка', glyph: '†', col: '#d8d0bc', desc: 'Кістка легіонера. Ще тепла від чужої волі.' },
  silver: { name: 'Місячне срібло', glyph: '◊', col: '#cfe4ff', desc: 'Метал, що пам’ятає місячне світло. Плакальниці носять його в косах.' },
  obsidian: { name: 'Обсидіан', glyph: '♦', col: '#a07ad8', desc: 'Скло з серця кратера. Ріже навіть тінь.' },
  blood: { name: 'Кривава сталь', glyph: '♥', col: '#e04848', desc: 'Сталь, загартована в живій крові. Вона голодна.' },
  dust: { name: 'Рунічний пил', glyph: '∴', col: '#ffb070', desc: 'Те, що лишається від згаслих рун. Потрібен для плетіння чарів.' },
  ear: { name: 'Вухо перевертня', glyph: 'ʃ', col: '#d8a0a0', desc: 'Довге, м’яке, тепле. Під хутром — щось, що ворушиться.' },
};
const CONSUM = {
  herb: { name: 'Гірка Трава', glyph: '♣', col: '#7fd38a', desc: 'Повільно лікує 35% здоров’я. Гірка, як правда.', price: 120 },
  bomb: { name: 'Вогняна Бомба', glyph: '●', col: '#ff8a3d', desc: 'Кидаєш перед собою — вибух полум’я. Кістяки після вогню не встають.', price: 240 },
  incense: { name: 'Ладан Сторожі', glyph: '≈', col: '#e0d4b0', desc: '60 секунд шкода по тобі менша на 25%, а шепіт стихає.', price: 380 },
};

// ---------- gear building blocks ----------
const WBASE = {
  sword: { name: 'Меч', g: 'm', dmg: 1, stam: 1, poise: 1, range: 0, arc: 0, desc: 'збалансований' },
  axe: { name: 'Сокира', g: 'f', dmg: 1.3, stam: 1.25, poise: 1.45, range: -.1, arc: 0, desc: 'важкі удари, ламає стійкість' },
  scythe: { name: 'Коса', g: 'f', dmg: .95, stam: 1.05, poise: .9, range: .45, arc: .8, desc: 'широкі розмахи, бере кількох' },
  spear: { name: 'Спис', g: 'm', dmg: .95, stam: .9, poise: .9, range: .95, arc: -.9, desc: 'довгий вузький укол' },
  great: { name: 'Дворучник', g: 'm', dmg: 1.55, stam: 1.45, poise: 1.7, range: .35, arc: .1, desc: 'повільний і нищівний' },
};
const ABASE = {
  light: { name: 'Шкірянка', g: 'f', def: .08, roll: .85, ifr: .05, spd: 1.04, desc: 'легка: швидкий перекат' },
  medium: { name: 'Кольчуга', g: 'f', def: .16, roll: 1, ifr: 0, spd: 1, desc: 'середня' },
  heavy: { name: 'Лати', g: 'pl', def: .27, roll: 1.3, ifr: -.03, spd: .93, desc: 'важкі: міцні, але повільні' },
};
const GMAT = {
  iron: { name: 'Залізо', adj: { m: 'Залізний', f: 'Залізна', pl: 'Залізні' }, col: [.62, .64, .68], dmg: 0, def: 0, need: 3, desc: 'надійне' },
  bone: { name: 'Кістка', adj: { m: 'Кістяний', f: 'Кістяна', pl: 'Кістяні' }, col: [.86, .82, .72], dmg: .1, def: .02, poise: .2, undead: .25, need: 4, desc: '+25% шкоди мерцям' },
  silver: { name: 'Місячне срібло', adj: { m: 'Срібний', f: 'Срібна', pl: 'Срібні' }, col: [.82, .9, 1], dmg: .12, def: .03, spell: .1, mana: 3, need: 2, glow: [.4, .6, 1], desc: 'удари повертають ману, чари сильніші' },
  obsidian: { name: 'Обсидіан', adj: { m: 'Обсидіановий', f: 'Обсидіанова', pl: 'Обсидіанові' }, col: [.3, .22, .42], dmg: .22, def: .05, crit: .3, stam: .1, need: 2, desc: 'критичні удари +30%' },
  blood: { name: 'Кривава сталь', adj: { m: 'Кривавий', f: 'Кривава', pl: 'Криваві' }, col: [.6, .1, .1], dmg: .15, def: .04, leech: .05, hpPen: .05, need: 2, glow: [1, .12, .08], desc: 'п’є кров ворога, але й твою трохи' },
};
const ELEM = {
  fire: { name: 'Вогонь', adj: { m: 'Вогняний', f: 'Вогняна' }, suf: 'Жару', col: [1, .5, .15], mat: MAT.FIRE, dmg: 1, glyph: '☼', desc: 'підпалює' },
  frost: { name: 'Лід', adj: { m: 'Крижаний', f: 'Крижана' }, suf: 'Інею', col: [.6, .9, 1], mat: MAT.ICE, dmg: .85, glyph: '∆', desc: 'сковує й сповільнює' },
  storm: { name: 'Грім', adj: { m: 'Грозовий', f: 'Грозова' }, suf: 'Грому', col: [.55, .85, 1], mat: MAT.BOLT, dmg: .9, glyph: 'ψ', desc: 'перескакує на сусідніх ворогів' },
  void: { name: 'Безодня', adj: { m: 'Чорний', f: 'Чорна' }, suf: 'Безодні', col: [.72, .38, 1], mat: MAT.VOID, dmg: .9, glyph: 'Ω', desc: 'затягує ворогів у центр' },
  blood: { name: 'Кров', adj: { m: 'Кривавий', f: 'Кривава' }, suf: 'Жаги', col: [1, .12, .1], mat: MAT.BLOOD, dmg: 1.35, glyph: '♥', desc: 'коштує здоров’я, лікує з чужої крові' },
  bone: { name: 'Кістка', adj: { m: 'Кістяний', f: 'Кістяна' }, suf: 'Кістяка', col: [.95, .9, .8], mat: MAT.BONE, dmg: 1.1, glyph: '†', desc: 'пронизує й прибиває до землі' },
  soul: { name: 'Душі', adj: { m: 'Примарний', f: 'Примарна' }, suf: 'Душ', col: [.6, 1, .88], mat: MAT.GHOST, dmg: .8, glyph: '§', desc: 'жах: вороги тікають' },
  rot: { name: 'Гниль', adj: { m: 'Гнилий', f: 'Гнила' }, suf: 'Гнилі', col: [.6, .95, .25], mat: MAT.SYM, dmg: .6, glyph: '¤', desc: 'отрута, що перекидається на сусідів' },
};
const FORMS = {
  bolt: { name: 'Стріла', g: 'f', mana: 16, cd: 1, cast: .5, clip: 'cast', desc: 'снаряд у ціль' },
  burst: { name: 'Вибух', g: 'm', mana: 30, cd: 6, cast: .7, clip: 'castBig', desc: 'кільце навколо тебе' },
  arc: { name: 'Серп', g: 'm', mana: 22, cd: 2.4, cast: .45, clip: 'cast', desc: 'широкий удар перед тобою' },
  swarm: { name: 'Рій', g: 'm', mana: 34, cd: 8, cast: .7, clip: 'castBig', desc: 'зграя самонавідних душ' },
  rift: { name: 'Розлом', g: 'm', mana: 28, cd: 5, cast: .6, clip: 'castBig', desc: 'вибухи вздовж лінії до цілі' },
  sigil: { name: 'Печать', g: 'f', mana: 26, cd: 5, cast: .55, clip: 'cast', desc: 'пастка: вибухає, коли ворог ступить' },
};
const MODS = {
  none: { name: '—', suf: '', cost: 1, desc: 'без модифікатора' },
  echo: { name: 'Відлуння', suf: 'Відлуння', cost: 1.35, desc: 'чари повторюються вдруге' },
  split: { name: 'Розкол', suf: 'Розколу', cost: 1.4, desc: 'утричі більше снарядів і ліній' },
  vamp: { name: 'Голод', suf: 'Голоду', cost: 1.2, desc: 'лікує 15% завданої шкоди' },
  grave: { name: 'Могила', suf: 'Могили', cost: 1.5, desc: 'убиті встають твоїми кістяками' },
  hex: { name: 'Прокляття', suf: 'Прокляття', cost: 1.25, desc: 'вражені отримують +30% шкоди' },
  giant: { name: 'Велет', suf: 'Велета', cost: 1.45, desc: '+60% розміру й сили' },
};
const INF_ARM = { fire: 'нападників обпікає', frost: 'нападників сповільнює', storm: 'б’є блискавкою того, хто вдарив', void: '10% ударів провалюються в ніщо', blood: 'лікує 2 здоров’я щосекунди в бою', bone: '+40% стійкості', soul: 'мана відновлюється вдвічі швидше', rot: 'нападники отруюються' };
const INF_WPN = { fire: 'підпалює', frost: 'сповільнює, іноді заморожує', storm: 'іноді б’є блискавкою сусіда', void: 'іноді притягує й рве', blood: 'п’є кров (+5%)', bone: 'ламає стійкість', soul: 'кожен удар дає ману', rot: 'отруює' };

// ---------- uniques ----------
const UNIQ = {
  rusty: { kind: 'weapon', name: 'Іржавий Клинок', base: 'sword', mat: 'iron', rar: 'common', add: -.06, desc: 'Меч, з яким ти прокинувся. Хтось вклав його тобі в руку ще до того, як ти згас.' },
  vsword: { kind: 'weapon', name: 'Меч Ведмира', base: 'sword', mat: 'iron', inf: 'fire', rar: 'epic', add: .14, desc: 'На лезі вибито: «Світло не гасне, поки хтось його несе». Ведмир ніс. Тепер твоя черга.' },
  moonblade: { kind: 'weapon', name: 'Клинок Мертвого Місяця', base: 'sword', mat: 'silver', inf: 'frost', rar: 'unique', add: .18, desc: 'Страж віддав обличчя печаті, а меч — тиші. Лезо досі холодне, як місяць, що помер.' },
  bloodscythe: { kind: 'weapon', name: 'Коса Сестри Кістяниці', base: 'scythe', mat: 'blood', inf: 'blood', rar: 'unique', add: .12, desc: 'Нею Сестра жала живих, щоб засіяти мертвими. Коса пам’ятає кожного.' },
  bruteaxe: { kind: 'weapon', name: 'Сокира Колоса', base: 'axe', mat: 'bone', inf: 'bone', rar: 'epic', add: .06, desc: 'Зроблена з хребта того, хто носив її раніше. Важча, ніж здається.' },
  rags: { kind: 'armor', name: 'Лахміття Пробудженого', base: 'light', mat: 'iron', rar: 'common', defAdd: -.05, desc: 'Сірий одяг, у якому ховають. Ти в ньому прокинувся.' },
  shroud: { kind: 'armor', name: 'Саван Плакальниці', base: 'light', mat: 'silver', inf: 'soul', rar: 'rare', desc: 'Тканина мокра завжди. Іноді з неї чути спів.' },
  cultrobe: { kind: 'armor', name: 'Ряса Ока', base: 'light', mat: 'obsidian', inf: 'void', rar: 'rare', spellAdd: .12, desc: 'Культисти шили на рясах тисячу очей. Деякі з них досі кліпають.' },
  bonemail: { kind: 'armor', name: 'Лати Кістяного Легіону', base: 'heavy', mat: 'bone', inf: 'bone', rar: 'epic', desc: 'Королівська сторожа присягала стояти до кінця. Сестра поставила їх знову.' },
  // talismans
  ember: { kind: 'talisman', name: 'Перстень Жару', glyph: '○', rar: 'rare', fx: { fire: .25 }, desc: 'Вогняні чари й підпал сильніші на 25%. Перстень теплий навіть у мертвій руці.' },
  eye: { kind: 'talisman', name: 'Око Культиста', glyph: '◉', rar: 'epic', fx: { seeMimic: 1, spell: .05 }, desc: 'Бачиш, що ховається під хутром: очі перевертнів світяться червоним. +5% до чарів.' },
  fang: { kind: 'talisman', name: 'Ікло Попелястого Вовка', glyph: '¬', rar: 'rare', fx: { spd: .1, stReg: .25 }, desc: 'Швидкість +10%, сили відновлюються на 25% швидше.' },
  rotheart: { kind: 'talisman', name: 'Гниле Серце', glyph: '♥', rar: 'epic', fx: { lowHp: .35 }, desc: 'Коли здоров’я нижче третини, твоя шкода +35%. Серце б’ється, тільки коли ти помираєш.' },
  bonecharm: { kind: 'talisman', name: 'Кістяний Оберіг', glyph: '†', rar: 'rare', fx: { noRise: 1, undead: .1 }, desc: 'Кістяки, яких ти повалив, більше не встають. +10% шкоди мерцям.' },
  skull: { kind: 'talisman', name: 'Череп Шепоту', glyph: '☻', rar: 'rare', fx: { ash: .2, whisper: 1 }, desc: 'Попелу +20%. Але череп шепоче. Постійно.' },
  tear: { kind: 'talisman', name: 'Сльоза Місяця', glyph: '◊', rar: 'epic', fx: { flask: .3 }, desc: 'Флакон Сяйва лікує на 30% більше. Остання сльоза, яку місяць устиг пролити.' },
  pact: { kind: 'talisman', name: 'Кривавий Пакт', glyph: '‡', rar: 'epic', fx: { bloodCost: .4 }, desc: 'Чари Крові коштують на 40% менше здоров’я. Підпис кров’ю не стирається.' },
  foot: { kind: 'talisman', name: 'Заяча Лапка', glyph: 'ɣ', rar: 'rare', fx: { loot: .5 }, desc: 'Здобич падає на 50% частіше. Цьому кролику вона не допомогла.' },
};

// ---------- rune pickups (teach forms, elements, modifiers) ----------
const RUNE_N = { f: 'форма', e: 'стихія', m: 'модифікатор' };
function runeInfo(code) { // 'e:fire'
  const [t, k] = code.split(':');
  const def = t === 'f' ? FORMS[k] : t === 'e' ? ELEM[k] : MODS[k];
  return { t, k, def, name: `Руна: ${def.name}`, desc: `${RUNE_N[t]} для рунічного плетіння — ${def.desc}` };
}

// ============================================================
//  Inventory & equipment
// ============================================================
const Inv = {
  items: [], mats: {}, cons: {}, eq: { w: null, a: null, t1: null, t2: null }, quick: 'herb', uid: 1,
  known: { f: new Set(['bolt', 'burst']), e: new Set(['fire', 'frost']), m: new Set(['none']) },
  canon: new Set(['comet', 'chain', 'nova']), my: [], slots: ['comet', 'chain', 'nova', null], fx: {},
};
Inv.reset = function () {
  Inv.items = []; Inv.mats = {}; Inv.cons = { herb: 2 }; Inv.uid = 1; Inv.quick = 'herb';
  Inv.known = { f: new Set(['bolt', 'burst']), e: new Set(['fire', 'frost']), m: new Set(['none']) };
  Inv.canon = new Set(['comet', 'chain', 'nova']); Inv.my = []; Inv.slots = ['comet', 'chain', 'nova', null];
  const w = Inv.add({ u: 'rusty' }, true), a = Inv.add({ u: 'rags' }, true);
  Inv.eq = { w: w.uid, a: a.uid, t1: null, t2: null };
  Inv.recompute();
};
// resolve an item record into full definition
Inv.def = function (it) {
  if (!it) return null;
  if (it.u) { const U = UNIQ[it.u]; return Object.assign({ uid: it.uid, u: it.u }, U, { lvl: it.lvl || 0 }); }
  const B = it.kind === 'weapon' ? WBASE[it.base] : ABASE[it.base], M = GMAT[it.mat];
  const name = `${M.adj[B.g]} ${B.name}${it.inf ? ' ' + ELEM[it.inf].suf : ''}`;
  return Object.assign({ name, rar: it.inf ? 'epic' : 'rare', desc: `Викувано власноруч у Сірому Попелищі. ${B.desc[0].toUpperCase() + B.desc.slice(1)}; ${M.desc}${it.inf ? '; ' + (it.kind === 'weapon' ? INF_WPN : INF_ARM)[it.inf] : ''}.` }, it);
};
Inv.add = function (rec, silent) {
  const it = Object.assign({ uid: Inv.uid++ }, rec);
  if (it.u && !it.kind) it.kind = UNIQ[it.u].kind;
  Inv.items.push(it);
  if (!silent) { const d = Inv.def(it); UI.loot(d.name, RAR[d.rar]); }
  return it;
};
Inv.get = (uid) => Inv.items.find(i => i.uid === uid);
Inv.has = (u) => Inv.items.some(i => i.u === u);
Inv.equip = function (uid) {
  const it = Inv.get(uid); if (!it) return;
  if (it.kind === 'weapon') Inv.eq.w = uid;
  else if (it.kind === 'armor') Inv.eq.a = uid;
  else if (it.kind === 'talisman') {
    if (Inv.eq.t1 === uid || Inv.eq.t2 === uid) { if (Inv.eq.t1 === uid) Inv.eq.t1 = null; else Inv.eq.t2 = null; }
    else if (!Inv.eq.t1) Inv.eq.t1 = uid; else if (!Inv.eq.t2) Inv.eq.t2 = uid; else { Inv.eq.t2 = Inv.eq.t1; Inv.eq.t1 = uid; }
  }
  Inv.recompute(); SFX.guard();
};
Inv.equipped = (uid) => Object.values(Inv.eq).includes(uid);
Inv.addMat = function (k, n = 1, silent) { Inv.mats[k] = (Inv.mats[k] || 0) + n; if (!silent) UI.loot(`${MATS[k].name}${n > 1 ? ' ×' + n : ''}`, MATS[k].col); };
Inv.addCons = function (k, n = 1, silent) { Inv.cons[k] = (Inv.cons[k] || 0) + n; if (!silent) UI.loot(`${CONSUM[k].name}${n > 1 ? ' ×' + n : ''}`, CONSUM[k].col); };
Inv.learn = function (code, silent) {
  const r = runeInfo(code);
  if (Inv.known[r.t].has(r.k)) { Inv.addMat('dust', 3, silent); return false; }
  Inv.known[r.t].add(r.k);
  if (!silent) { UI.banner('НОВА РУНА: ' + r.def.name.toUpperCase(), 'good'); UI.loot(r.name, RAR.epic); setTimeout(() => UI.hint('weave', 'Біля будь-якого вівтаря тепер можна сплести нові чари: «Рунічне плетіння».'), 2500); }
  return true;
};
// aggregate stat effects from equipment
Inv.recompute = function () {
  const fx = { dmg: 1, stam: 1, poise: 1, range: 0, arc: 0, def: 0, roll: 1, ifr: 0, spd: 1, spell: 0, mana: 0, leech: 0, crit: 0, undead: 0, hpPen: 0, wInf: null, aInf: null,
    fire: 0, seeMimic: 0, stReg: 0, lowHp: 0, noRise: 0, ash: 0, whisper: 0, flask: 0, bloodCost: 0, loot: 0, wLook: 'sword', wCol: [.7, .72, .76], wGlow: null, aCol: null };
  const w = Inv.def(Inv.get(Inv.eq.w));
  if (w) {
    const B = WBASE[w.base], M = GMAT[w.mat];
    fx.dmg = B.dmg * (1 + (M.dmg || 0) + (w.add || 0) + (w.lvl || 0) * .1); fx.stam = B.stam * (1 + (M.stam || 0)); fx.poise = B.poise * (1 + (M.poise || 0));
    fx.range = B.range; fx.arc = B.arc; fx.mana += M.mana || 0; fx.leech += M.leech || 0; fx.crit += M.crit || 0; fx.undead += M.undead || 0; fx.hpPen += M.hpPen || 0; fx.spell += M.spell || 0;
    fx.wInf = w.inf || null; fx.wLook = w.base; fx.wCol = M.col; fx.wGlow = w.inf ? ELEM[w.inf].col : (M.glow || null);
    if (w.inf === 'blood') fx.leech += .05;
  }
  const a = Inv.def(Inv.get(Inv.eq.a));
  if (a) {
    const B = ABASE[a.base], M = GMAT[a.mat];
    fx.def = B.def + (M.def || 0) + (a.defAdd || 0); fx.roll = B.roll; fx.ifr = B.ifr; fx.spd *= B.spd; fx.spell += (a.spellAdd || 0) + (M.spell || 0) * .5;
    fx.aInf = a.inf || null; fx.aCol = M.col; fx.hpPen += (M.hpPen || 0);
    if (a.inf === 'bone') fx.poise *= 1.4;
  }
  for (const k of ['t1', 't2']) {
    const t = Inv.def(Inv.get(Inv.eq[k])); if (!t || !t.fx) continue;
    for (const [fk, v] of Object.entries(t.fx)) { if (fk === 'spd') fx.spd *= 1 + v; else fx[fk] = (fx[fk] || 0) + v; }
  }
  fx.def = clamp(fx.def, 0, .6);
  Inv.fx = fx;
  if (G.player) { G.player.recalc(); G.player.applyLook && G.player.applyLook(); }
};
Inv.useQuick = function () {
  const P = G.player, k = Inv.quick;
  if (!k || !(Inv.cons[k] > 0)) { UI.toast('Швидкий слот порожній'); SFX.deny(); return; }
  if (!['move', 'block'].includes(P.state)) return;
  Inv.cons[k]--;
  if (k === 'herb') { P.healPending += P.maxHp * .35; FX.heal(P); SFX.heal(); UI.toast('Гірка Трава'); }
  else if (k === 'bomb') {
    const yaw = P.aimYaw(); P.face = yaw;
    const hand = P.rig.jointPos('haR', 0, -.1, 0);
    Proj.add({ kind: 'bomb', x: hand[0], y: hand[1] + .3, z: hand[2], vx: Math.sin(yaw) * 9, vy: 5, vz: Math.cos(yaw) * 9, grav: 16, life: 2.5, r: .35, team: 0, src: P,
      onBoom: (p) => Spells.fireBlast(p.x, World.groundY(p.x, p.z) + .3, p.z, 3.6, 60 * P.spellMul, 0, P) });
    SFX.swing(.7);
  } else if (k === 'incense') { G.incense = 60; UI.banner('ЛАДАН СТОРОЖІ', 'good'); SFX.rest(); }
  G.save();
};
Inv.serialize = function () {
  return { items: Inv.items, mats: Inv.mats, cons: Inv.cons, eq: Inv.eq, quick: Inv.quick, uid: Inv.uid,
    known: { f: [...Inv.known.f], e: [...Inv.known.e], m: [...Inv.known.m] }, canon: [...Inv.canon], my: Inv.my, slots: Inv.slots };
};
Inv.load = function (d) {
  if (!d || !Array.isArray(d.items)) { Inv.reset(); return; }
  Inv.items = d.items.filter(i => i && (i.u ? UNIQ[i.u] : (WBASE[i.base] || ABASE[i.base]) && GMAT[i.mat]));
  Inv.mats = d.mats || {}; Inv.cons = d.cons || {}; Inv.eq = Object.assign({ w: null, a: null, t1: null, t2: null }, d.eq || {});
  Inv.quick = d.quick || 'herb'; Inv.uid = Math.max(d.uid || 1, ...Inv.items.map(i => i.uid + 1), 1);
  Inv.known = { f: new Set(d.known?.f || ['bolt', 'burst']), e: new Set(d.known?.e || ['fire', 'frost']), m: new Set(d.known?.m || ['none']) };
  Inv.canon = new Set(d.canon || ['comet', 'chain', 'nova']); Inv.my = Array.isArray(d.my) ? d.my.filter(s => FORMS[s.form] && ELEM[s.elem] && MODS[s.mod]) : [];
  Inv.slots = Array.isArray(d.slots) ? d.slots.slice(0, 4) : ['comet', 'chain', 'nova', null];
  while (Inv.slots.length < 4) Inv.slots.push(null);
  if (!Inv.get(Inv.eq.w)) { const w = Inv.items.find(i => i.kind === 'weapon') || Inv.add({ u: 'rusty' }, true); Inv.eq.w = w.uid; }
  if (!Inv.get(Inv.eq.a)) { const a = Inv.items.find(i => i.kind === 'armor') || Inv.add({ u: 'rags' }, true); Inv.eq.a = a.uid; }
  Inv.recompute();
};

// ============================================================
//  Spells: canon + woven, mapped onto the four SPELLS slots
// ============================================================
const SPELL_CANON = {};
SPELLS.forEach((s, i) => { SPELL_CANON[s.id] = Object.assign({ snd: i }, s); });
SPELL_CANON.comet.desc = 'Вогняна куля, що вибухає полум’ям. Кістяки після вогню не встають.';
const EMPTY_SPELL = { id: null, name: 'Порожній слот', key: '', mana: 0, cd: 1, cast: .5, clip: 'cast', glyph: '·', col: [.35, .35, .4], desc: 'Сплети чари біля вівтаря або знайди сувій' };
function wovenSpell(s) {
  const F = FORMS[s.form], E = ELEM[s.elem], M = MODS[s.mod];
  const name = `${E.adj[F.g]} ${F.name}${M.suf ? ' ' + M.suf : ''}`;
  const mana = Math.round(F.mana * M.cost * (s.elem === 'blood' ? 0 : 1) * (s.elem === 'soul' ? 1.1 : 1));
  const hp = s.elem === 'blood' ? +(F.mana * M.cost * .0045).toFixed(3) : 0;
  return { id: 'w:' + s.uid, uid: s.uid, name, key: '', mana, hp, cd: +(F.cd * (M.cost > 1.3 ? 1.25 : 1)).toFixed(1), cast: F.cast, clip: F.clip, glyph: E.glyph, col: E.col, snd: { bolt: 0, burst: 2, arc: 1, swarm: 3, rift: 3, sigil: 2 }[s.form],
    desc: `${F.desc}; ${E.desc}${s.mod !== 'none' ? '; ' + M.desc : ''}.`, woven: s };
}
Inv.spellById = function (id) {
  if (!id) return EMPTY_SPELL;
  if (id.startsWith('w:')) { const s = Inv.my.find(m => 'w:' + m.uid === id); return s ? wovenSpell(s) : EMPTY_SPELL; }
  return SPELL_CANON[id] || EMPTY_SPELL;
};
Inv.applySlots = function () {
  for (let i = 0; i < 4; i++) { const s = Inv.spellById(Inv.slots[i]); SPELLS[i] = Object.assign({}, s, { key: String(i + 1) }); }
  UI.refreshSlots && UI.refreshSlots();
};
Inv.weaveCost = (f, e, m) => Math.round((260 + Object.keys(FORMS).indexOf(f) * 60 + (e === 'blood' || e === 'void' || e === 'soul' ? 180 : 60)) * MODS[m].cost);
Inv.weave = function (f, e, m) {
  const P = G.player, cost = Inv.weaveCost(f, e, m), dust = m === 'none' ? 2 : 4;
  if (P.ash < cost) return 'Бракує попелу';
  if ((Inv.mats.dust || 0) < dust) return `Потрібно ${dust} рунічного пилу`;
  if (Inv.my.length >= 10) return 'Можна тримати не більше 10 сплетених чарів';
  if (Inv.my.some(s => s.form === f && s.elem === e && s.mod === m)) return 'Такі чари вже сплетено';
  P.ash -= cost; Inv.mats.dust -= dust;
  const s = { uid: Inv.uid++, form: f, elem: e, mod: m };
  Inv.my.push(s);
  const empty = Inv.slots.indexOf(null); if (empty >= 0) { Inv.slots[empty] = 'w:' + s.uid; Inv.applySlots(); }
  SFX.levelUp(); FX.castAura(P, { col: ELEM[e].col, cast: .5 }); G.save();
  return s;
};
Inv.forgeCost = (kind, base, mat, inf) => {
  const need = GMAT[mat].need + (kind === 'weapon' && base === 'great' ? 1 : 0) + (kind === 'armor' && base === 'heavy' ? 2 : 0);
  return { ash: Math.round((kind === 'weapon' ? 500 : 420) * (1 + Object.keys(GMAT).indexOf(mat) * .35) * (inf ? 1.6 : 1)), mat: need, dust: inf ? 3 : 0 };
};
Inv.forge = function (kind, base, mat, inf) {
  const P = G.player, c = Inv.forgeCost(kind, base, mat, inf);
  if (P.ash < c.ash) return 'Бракує попелу';
  if ((Inv.mats[mat] || 0) < c.mat) return `Потрібно: ${MATS[mat].name} ×${c.mat}`;
  if ((Inv.mats.dust || 0) < c.dust) return `Потрібно ${c.dust} рунічного пилу`;
  P.ash -= c.ash; Inv.mats[mat] -= c.mat; if (c.dust) Inv.mats.dust -= c.dust;
  const it = Inv.add({ kind, base, mat, inf: inf || null });
  SFX.clang(); setTimeout(SFX.clang, 260); setTimeout(SFX.levelUp, 520); G.save();
  return it;
};

// ============================================================
//  Loot
// ============================================================
const LOOT = {
  hollow: [['m:iron', .35], ['m:dust', .3], ['c:herb', .12], ['u:rags', 0]],
  wolf: [['m:bone', .3], ['m:dust', .25], ['u:fang', .05]],
  knight: [['m:iron', .8], ['m:silver', .12], ['m:dust', .4], ['c:herb', .15]],
  cultist: [['m:obsidian', .3], ['m:dust', .55], ['u:cultrobe', .07], ['u:eye', .03], ['r:m:hex', .15]],
  wraith: [['m:silver', .35], ['m:dust', .45], ['u:shroud', .07], ['r:e:soul', .2]],
  skeleton: [['m:bone', .6], ['m:dust', .3], ['m:iron', .15]],
  skelArcher: [['m:bone', .5], ['m:dust', .35], ['r:f:swarm', .06]],
  skelBrute: [['u:bruteaxe', 1], ['m:bone', 1], ['m:bone', 1], ['r:e:bone', 1]],
  mimic: [['m:ear', 1], ['m:blood', .35], ['m:dust', .5], ['r:e:rot', .12]],
  rabbit: [['u:foot', .12]],
  necro: [['u:bloodscythe', 1], ['r:e:blood', 1], ['r:m:grave', 1], ['r:m:vamp', 1], ['m:blood', 1], ['m:blood', 1]],
  warden: [['u:moonblade', 1], ['r:m:giant', 1], ['m:silver', 1], ['m:silver', 1]],
  karon: [['m:obsidian', 1], ['m:obsidian', 1], ['u:pact', 1]],
};
const Loot = {};
Loot.roll = function (e) {
  if (e.ally || e.risen) return;
  const tab = LOOT[e.type]; if (!tab) return;
  const mul = 1 + (Inv.fx.loot || 0);
  for (const [ref, ch] of tab) {
    if (Math.random() > ch * (ch < 1 ? mul : 1)) continue;
    if (ref.startsWith('u:') && Inv.has(ref.slice(2))) { Loot.drop(e.x, e.z, 'm:dust'); continue; }
    Loot.drop(e.x + rnd(-.6, .6), e.z + rnd(-.6, .6), ref);
  }
};
Loot.drop = function (x, z, ref) { G.drops.push({ x, z, ref, t: 0, ph: Math.random() * 10 }); };
Loot.color = function (ref) {
  const [t, k] = ref.split(':');
  if (t === 'm') return MATS[k].col; if (t === 'c') return CONSUM[k].col; if (t === 'r') return RAR.epic;
  if (t === 'u') return RAR[UNIQ[k].rar]; return '#fff';
};
Loot.take = function (ref) {
  const parts = ref.split(':'), t = parts[0], k = parts[1];
  if (t === 'm') Inv.addMat(k);
  else if (t === 'c') Inv.addCons(k);
  else if (t === 'u') { if (!Inv.has(k)) { Inv.add({ u: k }); UI.hint('gear', 'Нове спорядження! Відкрий журнал (I або ▤), щоб його вдягнути.'); } else Inv.addMat('dust', 2); }
  else if (t === 'r') Inv.learn(parts[1] + ':' + parts[2]);
  SFX.pickup();
};
Loot.update = function (dt) {
  const P = G.player;
  for (let i = G.drops.length - 1; i >= 0; i--) {
    const d = G.drops[i]; d.t += dt;
    if (P.state !== 'dead' && d.t > .5 && dist2(P.x, P.z, d.x, d.z) < 1.5) { Loot.take(d.ref); G.drops.splice(i, 1); G.saveSoon(); }
    else if (d.t > 600) G.drops.splice(i, 1);
  }
};
Loot.draw = function () {
  const t = G.time, cx = R.cam.tx, cz = R.cam.tz;
  for (const d of G.drops) {
    if (Math.abs(d.x - cx) > 30 || Math.abs(d.z - cz) > 30) continue;
    const c = hexCss(Loot.color(d.ref)), y = World.groundY(d.x, d.z);
    R.dynPrim(PRIM.diamond, d.x, y + .5 + Math.sin(t * 3 + d.ph) * .1, d.z, 0, t * 2, 0, .22, .45, .22, c, MAT.FIRE, 2.4);
    R.light(d.x, y + .8, d.z, 3, c[0], c[1], c[2], .8);
    if (Math.random() < .25) FX.add({ x: d.x + rnd(-.2, .2), y: y + .3, z: d.z + rnd(-.2, .2), vy: rnd(.6, 1.6), life: .7, col: c, emis: 2, glyph: symCode('·') });
  }
};
function hexCss(s) { const n = parseInt(s.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; }

// ============================================================
//  Rune weaving: executes woven spells (form × element × modifier)
// ============================================================
const Weave = { base: { bolt: 44, burst: 36, arc: 40, swarm: 16, rift: 30, sigil: 66 } };
const WPART = {
  fire: { mat: MAT.FIRE, g: () => 0, emis: 3 },
  frost: { mat: MAT.SYM, g: () => S_(pick(['*', '+', '·', '×'])), emis: 2.6 },
  storm: { mat: MAT.SYM, g: () => S_(pick(['×', '+', '·', '*'])), emis: 3.2 },
  void: { mat: MAT.SYM, g: () => RUNE(), emis: 3 },
  blood: { mat: MAT.SYM, g: () => S_(pick(['•', '·', 'o'])), emis: 2.2 },
  bone: { mat: MAT.SYM, g: () => S_(pick(['†', '·', '°', '^'])), emis: 1.6, col: [.95, .9, .8] },
  soul: { mat: MAT.SYM, g: () => S_(pick(['§', '°', '~', '·'])), emis: 2.6 },
  rot: { mat: MAT.SYM, g: () => S_(pick(['¤', '°', '·', '%'])), emis: 2.2 },
};
Weave.part = function (el, o) { const S = WPART[el]; return FX.add(Object.assign({ col: S.col || ELEM[el].col, emis: S.emis, mat: S.mat, glyph: S.g() }, o)); };
Weave.cast = function (S, P) {
  const w = S.woven, E = ELEM[w.elem], giant = w.mod === 'giant' ? 1.6 : 1;
  const c = { form: w.form, elem: w.elem, mod: w.mod, E, P, giant, snd: S.snd,
    dmg: Weave.base[w.form] * E.dmg * P.spellMul * giant * (w.elem === 'fire' ? 1 + (Inv.fx.fire || 0) : 1) };
  let aim = P.castAim && dist2(P.x, P.z, P.castAim[0], P.castAim[2]) < 14 ? [P.castAim[0], P.castAim[2]] : null;
  if (!aim && P.lock && !P.lock.dead) aim = [P.lock.x, P.lock.z];
  if (!aim) aim = [P.x + Math.sin(P.face) * 8, P.z + Math.cos(P.face) * 8];
  c.aim = aim; c.yaw = P.face;
  Weave.form(c);
  if (w.mod === 'echo') setTimeout(() => { if (P.state !== 'dead' && G.started) { const e = Object.assign({}, c, { dmg: c.dmg * .7, yaw: P.face }); Weave.form(e); SFX.spell(S.snd); } }, 560);
};
Weave.form = function (c) {
  const P = c.P, hand = P.rig.jointPos('haL', 0, -.2, 0), split = c.mod === 'split';
  switch (c.form) {
    case 'bolt': {
      const n = split ? 3 : 1;
      for (let k = 0; k < n; k++) {
        const a = c.yaw + (k - (n - 1) / 2) * .24, sp = 18;
        Proj.add({ kind: 'wbolt', x: hand[0], y: hand[1] + .2, z: hand[2], vx: Math.sin(a) * sp, vy: 0, vz: Math.cos(a) * sp, life: 1.15, r: .45 * c.giant, team: 0, src: P, w: c,
          onBoom: (p) => Weave.hit(p.x, p.z, 1.8 * c.giant, c.dmg / (split ? 1.5 : 1), c, p.y) });
      }
      break;
    }
    case 'burst': {
      const rad = 5.6 * c.giant, x = P.x, z = P.z;
      Weave.ring(x, P.y, z, rad, c);
      Combat.aoe(x, z, rad, 0, (e, d) => setTimeout(() => Weave.apply(e, c.dmg * (1 - d / rad * .35), c, x, z), d * 55));
      if (split) setTimeout(() => { Weave.ring(x, P.y, z, rad * 1.6, c); Combat.aoe(x, z, rad * 1.6, 0, (e, d) => { if (d > rad * .8) Weave.apply(e, c.dmg * .75, c, x, z); }); }, 380);
      G.shake = Math.max(G.shake, .45 * c.giant);
      break;
    }
    case 'arc': {
      const sweeps = split ? [-.75, 0, .75] : [0];
      sweeps.forEach((off, i) => setTimeout(() => {
        const yaw = c.yaw + off, range = 5.4 * c.giant, arc = 2.5, oldFace = P.face;
        for (let k = 0; k < 70; k++) {
          const a = yaw + (k / 70 - .5) * arc, r = rnd(1, range), v = rnd(4, 9);
          Weave.part(c.elem, { x: P.x + Math.sin(a) * r, y: P.y + rnd(.5, 1.6), z: P.z + Math.cos(a) * r, vx: Math.sin(a) * v, vy: rnd(-.5, 1), vz: Math.cos(a) * v, life: rnd(.25, .55), drag: 3 });
        }
        const pts = []; for (let k = 0; k <= 14; k++) { const a = yaw + (k / 14 - .5) * arc; pts.push([P.x + Math.sin(a) * range * .75, P.y + 1.1, P.z + Math.cos(a) * range * .75]); }
        Spells.arcs = Spells.arcs || []; Spells.arcs.push({ pts, t: 0, dur: .22, col: c.E.col });
        FX.light(P.x + Math.sin(yaw) * 3, P.y + 1, P.z + Math.cos(yaw) * 3, range * 2, c.E.col, 2.5, 5);
        P.face = yaw;
        Combat.arc(P, range, arc, (e) => Weave.apply(e, c.dmg * (split ? .65 : 1), c, P.x, P.z));
        P.face = oldFace;
        if (i) SFX.spell(c.snd);
      }, i * 170));
      break;
    }
    case 'swarm': {
      const n = split ? 10 : 6;
      for (let k = 0; k < n; k++) {
        const a = c.yaw + (k / n - .5) * 3.4, sp = rnd(5, 8);
        Proj.add({ kind: 'wsoul', x: P.x + Math.sin(a) * .6, y: P.y + 1.4 + rnd(-.2, .5), z: P.z + Math.cos(a) * .6, vx: Math.sin(a) * sp, vy: rnd(1, 3), vz: Math.cos(a) * sp, life: 3.2, r: .35 * c.giant, team: 0, src: P, w: c, seek: 7, delay: .2 + k * .05,
          onHit: (p, t) => { Weave.apply(t, c.dmg, c, p.x, p.z); Weave.burstFx(p.x, p.y, p.z, .7, c, true); } });
      }
      break;
    }
    case 'rift': {
      const lines = split ? [-.35, 0, .35] : [0];
      const d0 = Math.min(13, Math.max(5, dist2(P.x, P.z, c.aim[0], c.aim[1])));
      const base = Math.atan2(c.aim[0] - P.x, c.aim[1] - P.z);
      for (const off of lines) {
        const yaw = base + off;
        for (let k = 0; k < 6; k++) {
          const d = 1.8 + k * (d0 - 1.8) / 5, x = P.x + Math.sin(yaw) * d, z = P.z + Math.cos(yaw) * d;
          FX.decals.push({ x, y: World.groundY(x, z), z, r: .5, t: 0, dur: .2 + k * .08, col: c.E.col, emis: 1.5, mat: MAT.RUNE, prim: PRIM.ringThin });
          setTimeout(() => Weave.hit(x, z, 1.7 * c.giant, c.dmg * (split ? .45 : .6), c), 90 + k * 85);
        }
      }
      break;
    }
    case 'sigil': {
      const pts = split ? [0, 1, 2].map(k => [c.aim[0] + Math.sin(k * 2.09 + c.yaw) * 2.6, c.aim[1] + Math.cos(k * 2.09 + c.yaw) * 2.6]) : [c.aim];
      Spells.sigils = Spells.sigils || [];
      for (const [x, z] of pts) {
        Spells.sigils.push({ x, z, y: World.groundY(x, z), c, t: 0, dur: 16, r: 2.3 * c.giant });
        for (let k = 0; k < 30; k++) { const a = rnd(0, TAU); Weave.part(c.elem, { x: x + Math.sin(a) * 1.5, y: World.groundY(x, z) + .2, z: z + Math.cos(a) * 1.5, vy: rnd(.5, 2), life: rnd(.4, .9) }); }
      }
      while (Spells.sigils.length > 6) Spells.sigils.shift();
      break;
    }
  }
};
Weave.ring = function (x, y, z, rad, c) {
  FX.rings.push({ x, y, z, r0: .5, r1: rad, t: 0, dur: .55, col: c.E.col, emis: 3, mat: c.elem === 'fire' ? MAT.FIRE : c.elem === 'frost' ? MAT.ICE : MAT.RUNE });
  for (let k = 0; k < 150; k++) { const a = rnd(0, TAU), v = rnd(4, 12) * rad / 6; Weave.part(c.elem, { x, y: y + .3, z, vx: Math.sin(a) * v, vy: rnd(.5, 3), vz: Math.cos(a) * v, life: rnd(.4, 1), drag: 2.5 }); }
  if (c.elem === 'bone' || c.elem === 'frost') Weave.spikes(x, z, rad, c, 40);
  if (c.elem === 'storm') for (let k = 0; k < 5; k++) { const a = rnd(0, TAU), r = rnd(1, rad); FX.bolts.push({ a: [x + Math.sin(a) * r, y + 10, z + Math.cos(a) * r], b: [x + Math.sin(a) * r, World.groundY(x + Math.sin(a) * r, z + Math.cos(a) * r), z + Math.cos(a) * r], t: -k * .05, dur: .35, col: c.E.col }); }
  if (c.elem === 'rot') { Spells.clouds = Spells.clouds || []; Spells.clouds.push({ x, z, r: rad * .8, t: 0, dur: 4, c }); }
  FX.light(x, y + 1, z, rad * 2.4, c.E.col, 3, 3);
  R.post.flash = .14; R.post.flashCol = c.E.col;
};
Weave.spikes = function (x, z, rad, c, n) {
  Spells.spikes = Spells.spikes || [];
  const bone = c.elem === 'bone';
  for (let k = 0; k < n; k++) {
    const a = rnd(0, TAU), d = Math.sqrt(Math.random()) * rad, sx = x + Math.sin(a) * d, sz = z + Math.cos(a) * d;
    Spells.spikes.push({ x: sx, z: sz, y: World.groundY(sx, sz), t: -d * .04, dur: bone ? 1.6 : 2, h: rnd(.7, 1.8) * (1.3 - d / rad * .5), a: rnd(-.35, .35), b: rnd(-.35, .35), col: bone ? [.92, .88, .78] : null, mat: bone ? MAT.BONE : null });
  }
};
Weave.hit = function (x, z, rad, dmg, c, y) {
  const gy = World.groundY(x, z); y = y === undefined ? gy + .5 : Math.max(y, gy + .3);
  Weave.burstFx(x, y, z, rad, c);
  Combat.aoe(x, z, rad, 0, (e, d) => Weave.apply(e, dmg * (1 - d / (rad + 1) * .35), c, x, z));
};
Weave.burstFx = function (x, y, z, rad, c, small) {
  const el = c.elem, n = small ? 18 : Math.round(40 + rad * 26);
  for (let k = 0; k < n; k++) { const a = rnd(0, TAU), v = rnd(2, 6) * Math.max(1, rad / 2), u = rnd(-.2, 1); Weave.part(el, { x, y, z, vx: Math.sin(a) * v, vy: u * v * .7 + 1, vz: Math.cos(a) * v, life: rnd(.3, .9), drag: 2.5 }); }
  FX.light(x, y + .8, z, rad * 4, c.E.col, small ? 1.2 : 3, 3.5);
  if (small) return;
  FX.rings.push({ x, y: World.groundY(x, z), z, r0: .3, r1: rad * 1.3, t: 0, dur: .4, col: c.E.col, emis: 3, mat: el === 'fire' ? MAT.FIRE : MAT.RUNE });
  if (el === 'bone' || el === 'frost') Weave.spikes(x, z, rad, c, 10);
  if (el === 'storm') FX.bolts.push({ a: [x + rnd(-1, 1), y + 10, z + rnd(-1, 1)], b: [x, y, z], t: 0, dur: .3, col: c.E.col });
  if (el === 'void') for (let k = 0; k < 40; k++) { const a = rnd(0, TAU), r = rnd(1.5, rad * 1.8); FX.add({ x: x + Math.sin(a) * r, y: y + rnd(-.5, 1.5), z: z + Math.cos(a) * r, life: rnd(.4, .8), col: k % 3 ? [.6, .25, 1] : [1, .9, 1], emis: 2.5, glyph: RUNE(), mat: MAT.SYM, swirl: { x, y, z, k: 28 }, drag: 1.5 }); }
  if (el === 'fire' || el === 'blood') FX.decals.push({ x, y: World.groundY(x, z), z, r: rad * .7, t: 0, dur: 4, col: el === 'fire' ? [.25, .08, .03] : [.35, .02, .02], emis: .3, mat: el === 'fire' ? MAT.FIRE : MAT.BLOOD, prim: PRIM.disc24 });
  if (el === 'rot') { Spells.clouds = Spells.clouds || []; Spells.clouds.push({ x, z, r: rad, t: 0, dur: 3.5, c }); }
  G.shake = Math.max(G.shake, .3 * c.giant);
  SFX.wHit(el);
};
// one enemy struck by a woven spell: damage, element, modifier
Weave.apply = function (e, dmg, c, ox, oz) {
  if (!e || e.dead || e.ally || e.phased) return;
  const P = c.P, el = c.elem;
  if (c.mod === 'grave') e.graveT = 5;
  if (c.mod === 'hex') { e.hexT = 10; }
  if (el === 'fire') { e.burn = Math.max(e.burn, 3.2); e.burnMul = P.spellMul * (1 + (Inv.fx.fire || 0)); }
  Combat.damage(e, dmg, P, { spell: true, poise: 30 * c.giant * (el === 'bone' ? 2.2 : 1), kb: c.form === 'burst' || c.form === 'arc' ? 3 : 1.5, fire: el === 'fire', blood: el === 'blood' });
  if (c.mod === 'vamp' || el === 'blood') P.healPending += dmg * (c.mod === 'vamp' ? .15 : 0) + dmg * (el === 'blood' ? .12 : 0);
  if (e.dead) return;
  if (el === 'frost') { e.slow = Math.max(e.slow, 3); if (!e.boss && Math.random() < .3) { e.frozen = 1.4; e.frozenKind = 'ice'; } }
  else if (el === 'storm' && !c.chained) {
    let nb = null, nd = 5.5; for (const o of G.enemies) { if (o === e || o.dead || o.phased) continue; const d = dist2(e.x, e.z, o.x, o.z); if (d < nd) { nd = d; nb = o; } }
    if (nb) { FX.bolts.push({ a: [e.x, e.y + 1.1 * e.scale, e.z], b: [nb.x, nb.y + 1.1 * nb.scale, nb.z], t: 0, dur: .3, col: c.E.col }); Weave.apply(nb, dmg * .5, Object.assign({}, c, { chained: true }), ox, oz); SFX.zap(); }
  }
  else if (el === 'void' && ox !== undefined && !e.boss) { const dx = ox - e.x, dz = oz - e.z, d = Math.hypot(dx, dz); if (d > .5) { const k = Math.min(1.8, d - .4); [e.x, e.z] = World.resolve(e.x + dx / d * k, e.z + dz / d * k, e.r, true); } }
  else if (el === 'bone' && !e.boss) { e.frozen = Math.max(e.frozen, .9); e.frozenKind = 'bone'; }
  else if (el === 'soul' && !e.boss) { e.fear = 3.5; }
  else if (el === 'rot') { e.poison = Math.max(e.poison || 0, 6); e.poisonDps = 6.5 * P.spellMul; }
};
// sigils & rot clouds are updated alongside other spell entities
Weave.update = function (dt) {
  if (Spells.sigils) for (let i = Spells.sigils.length - 1; i >= 0; i--) {
    const s = Spells.sigils[i]; s.t += dt;
    if (s.t > .6) for (const e of G.enemies) {
      if (e.dead || e.phased || e.ally) continue;
      if (dist2(e.x, e.z, s.x, s.z) < s.r + e.r) { Weave.hit(s.x, s.z, s.r * 1.5, s.c.dmg, s.c); SFX.boom(.8); s.t = s.dur + 1; break; }
    }
    if (Math.random() < .3) Weave.part(s.c.elem, { x: s.x + rnd(-s.r, s.r) * .7, y: s.y + .1, z: s.z + rnd(-s.r, s.r) * .7, vy: rnd(.3, 1), life: .6 });
    if (s.t > s.dur) Spells.sigils.splice(i, 1);
  }
  if (Spells.clouds) for (let i = Spells.clouds.length - 1; i >= 0; i--) {
    const cl = Spells.clouds[i]; cl.t += dt;
    if (Math.random() < .8) FX.add({ x: cl.x + rnd(-cl.r, cl.r), y: World.groundY(cl.x, cl.z) + rnd(.2, 1.4), z: cl.z + rnd(-cl.r, cl.r), vy: rnd(.1, .5), vx: rnd(-.3, .3), life: rnd(.8, 1.5), col: [.45, .8, .2], emis: 1.4, glyph: S_(pick(['°', '·', '%', '¤'])), mat: MAT.SYM, drag: 1 });
    cl.tick = (cl.tick || 0) - dt;
    if (cl.tick <= 0) { cl.tick = .5; Combat.aoe(cl.x, cl.z, cl.r, 0, (e) => { if (!e.ally) { e.poison = Math.max(e.poison || 0, 3); e.poisonDps = 6.5 * cl.c.P.spellMul; } }); }
    if (cl.t > cl.dur) Spells.clouds.splice(i, 1);
  }
};
Weave.draw = function () {
  if (Spells.sigils) for (const s of Spells.sigils) {
    const arm = Math.min(1, s.t / .6), pul = .7 + .3 * Math.sin(G.time * 6 + s.x);
    R.dynPrim(PRIM.ring32, s.x, s.y + .08, s.z, 0, G.time * 1.5, 0, s.r * 2, 1, s.r * 2, s.c.E.col, MAT.RUNE, 1.6 * arm * pul);
    R.dynPrim(PRIM.ringThin, s.x, s.y + .1, s.z, 0, -G.time * 2.5, 0, s.r * 1.2, 1, s.r * 1.2, s.c.E.col, MAT.RUNE, 2 * arm);
    R.light(s.x, s.y + 1, s.z, 4, s.c.E.col[0], s.c.E.col[1], s.c.E.col[2], .8 * arm);
  }
};

// ============================================================
//  Lore: torn pages, carved warnings, last words
// ============================================================
const LORE = [
  { id: 'l_moon', x: -7.2, z: 5.8, title: 'Остання ніч місяця', text: 'Він спустився без звуку. Спершу згасли зорі біля краю неба, потім — пів місяця, наче хтось відкусив хліб. Ми чекали, що він закричить. Місяць не кричав. Кричали ми.' },
  { id: 'l_chron1', chron: 1, x: 46.8, z: 36.2, title: 'Хроніка Ілеани · I', text: 'Культ Ока молився тому, хто не відповідав. Вони вирізали собі по оку й клали на вівтар, щоб він нарешті подивився. Він подивився. З того погляду народився Пожирач.' },
  { id: 'l_chron2', chron: 1, x: -51.2, z: 46.8, title: 'Хроніка Ілеани · II', text: 'Страж стояв біля Завіси, коли Пожирач рвався назовні. Печать потребувала обличчя — того, хто дивиться і не відводить очей. Страж зняв своє, як шолом, і віддав каменю.' },
  { id: 'l_chron3', chron: 1, x: -7.2, z: -35.2, title: 'Хроніка Ілеани · III', text: 'Руни горять, поки їх хтось несе. Кожен вівтар — це серце Руноносця, що згас. Коли згасне останній, ніхто вже не прокинеться. Окрім того, кого Руни виберуть самі.' },
  { id: 'l_cult', x: 10.8, z: -49.4, title: 'Проповідь Ока', text: 'Не бійся темряви, брате. Темрява — це просто повіка. Хтось велетенський зараз спить по той бік неба. Розріж повіку — і він побачить тебе. Хіба ти не хочеш, щоб тебе нарешті побачили?' },
  { id: 'l_widow', x: 30.8, z: 31.6, title: 'Лист плакальниці', text: 'Сьогодні знову співала над водою. Ти обіцяв повернутися до повного місяця. Місяця більше нема, тож, може, ти просто не знаєш, коли повертатися? Я піду тобі назустріч. Вода тепла.' },
  { id: 'l_rabbit', x: 31.6, z: 80.4, title: 'Обдерта записка', text: 'Кролики на луках не бояться. Я простягнув руку, і він подивився на мене. Не так, як звір. Так, як дивляться на їжу. Якщо знайдете це — не підходьте до тих, що не тікають.' },
  { id: 'l_weavers', x: 42.6, z: 95.6, title: 'Список ткачів', text: 'Марта — пішла до Сестри по ліки. Остап — пішов до Сестри. Іванка — пішла. Дід Сава — пішов. Я лишився сам і запалюю свічки в усіх вікнах, щоб вони знайшли дорогу додому. Вони знайшли. Вони стоять під вікнами і не стукають.' },
  { id: 'l_sister', x: -59.4, z: 90.6, title: 'Записник Сестри', text: 'Смерть — це просто хвороба, яку ми ще не навчилися лікувати. Я навчилася. Кістки слухняні, вони пам’ятають, як стояти. Шкода тільки, що вони не пам’ятають, як любити. Я працюю над цим.' },
  { id: 'l_vedmir', x: -30.6, z: 56.6, title: 'Наказ Варти Світанку', text: 'Ведмирові з Варти Світанку: віднести Меч Світанку на Кістяний Пагорб і покласти край ворожбі Сестри. Не дивитися мерцям в очі. Не відповідати, якщо кличуть на ім’я.' },
  { id: 'l_ash', x: -4.6, z: -71.4, title: 'Попіл говорить', text: 'За Завісою не тиша. Там чути, як хтось жує. Повільно, терпляче, як корова. Він доїсть місяць — і подивиться вниз.' },
];
const Lore = { got: new Set() };
Lore.chronCount = () => LORE.filter(l => l.chron && Lore.got.has(l.id)).length;
Lore.nextChron = () => { const P = G.player; let b = null, bd = 1e9; for (const l of LORE) if (l.chron && !Lore.got.has(l.id)) { const d = dist2(P.x, P.z, l.x, l.z); if (d < bd) { bd = d; b = l; } } return b; };
Lore.take = function (l) { Lore.got.add(l.id); SFX.pickup(); UI.openLore(l); UI.hint('lore', 'Записи зберігаються в журналі (I → «Записи»).'); G.saveSoon(); };
Lore.near = function (P) { for (const l of LORE) if (!Lore.got.has(l.id) && dist2(P.x, P.z, l.x, l.z) < 1.7) return l; return null; };
Lore.draw = function () {
  const t = G.time, cx = R.cam.tx, cz = R.cam.tz;
  for (const l of LORE) {
    if (Lore.got.has(l.id) || Math.abs(l.x - cx) > 28 || Math.abs(l.z - cz) > 28) continue;
    const y = World.groundY(l.x, l.z) + .12;
    R.dynPrim(PRIM.box, l.x, y, l.z, 0, l.x, 0, .5, .03, .64, [.85, .78, .6], MAT.CLOTH, .25 + .2 * Math.sin(t * 2 + l.x));
    R.light(l.x, y + .6, l.z, 2.6, 1, .85, .55, .45);
    if (Math.random() < .05) FX.add({ x: l.x + rnd(-.3, .3), y: y + .1, z: l.z + rnd(-.3, .3), vy: rnd(.3, .7), life: 1, col: [1, .85, .55], emis: 1.6, glyph: S_('·') });
  }
};

// ============================================================
//  Quests
// ============================================================
const altarPos = (id) => World.altars.find(a => a.id === id);
const QUESTS = {
  main: { name: 'Місяць, що згас', desc: 'Пожирач доїдає місяць. Хтось має спуститися в Кратер.', steps: [
    { t: 'Поговори зі сліпою Ілеаною біля Вівтаря Пробудження', to: () => NPC.ileana, done: () => Q.flag.has('met_ileana') },
    { t: 'Запали Вівтар Багряного Лісу', to: () => altarPos('a1'), done: () => G.litAltars.has('a1') },
    { t: 'Дійди до Руїн Храму й запали Вівтар Порогу', to: () => altarPos('a3'), done: () => G.litAltars.has('a3') },
    { t: 'Здолай Безликого Стража в Руїнах Храму Ока', to: () => ({ x: 0, z: -46 }), done: () => G.bossesDown.has('warden') },
    { t: 'Пройди крізь Рунічну Завісу й згаси Пожирача', to: () => FOG_GATE, done: () => G.bossesDown.has('karon') },
  ], reward: () => { } },
  chron: { name: 'Хроніка Ілеани', desc: 'Вітер розніс сторінки Хроніки по всьому королівству.', steps: [
    { t: () => `Знайди сторінки Хроніки (${Lore.chronCount()}/3)`, to: () => Lore.nextChron(), done: () => Lore.chronCount() >= 3 },
    { t: 'Принеси сторінки Ілеані', to: () => NPC.ileana, done: () => Q.flag.has('chron_done') },
  ] },
  ears: { name: 'Не вір тому, що не тікає', desc: 'Хрип платить за вуха перевертнів, що прикидаються кроликами.', steps: [
    { t: () => `Добудь вуха перевертнів (${Math.min(3, Inv.mats.ear || 0)}/3)`, to: () => null, done: () => (Inv.mats.ear || 0) >= 3 },
    { t: 'Віддай вуха Хрипу в Сірому Попелищі', to: () => NPC.khryp, done: () => Q.flag.has('ears_done') },
  ] },
  vedmir: { name: 'Меч Світанку', desc: 'Поранений лицар Ведмир просить повернути його меч.', steps: [
    { t: 'Знайди Меч Світанку біля склепу на Кістяному Пагорбі', to: () => QITEM.vsword, done: () => Q.flag.has('vsword_got') },
    { t: 'Принеси меч Ведмиру в Багряний Ліс', to: () => NPC.vedmir, done: () => Q.flag.has('vedmir_done') },
  ] },
  sister: { name: 'Сестра Кістяниця', desc: 'Некромантка з Кістяного Пагорба «лікує» мертвих.', steps: [
    { t: 'Упокой Сестру Кістяницю біля склепу', to: () => ({ x: -60, z: 85 }), done: () => G.bossesDown.has('necro') },
  ] },
  ghost: { name: 'Дівчинка біля води', desc: 'Примара дитини блукає берегом Чорного Дзеркала.', steps: [
    { t: 'Іди за Мирославою вздовж берега', to: () => Ghost.spot(), done: () => Q.flag.has('ghost_done') },
  ] },
};
const QITEM = { vsword: { x: -63.6, z: 86.4 } };
const Q = { st: {}, flag: new Set(), track: 'main', t: 0 };
Q.reset = function () { Q.st = { main: 0 }; Q.flag = new Set(); Q.track = 'main'; };
Q.active = (id) => Q.st[id] !== undefined && Q.st[id] < QUESTS[id].steps.length;
Q.isDone = (id) => Q.st[id] !== undefined && Q.st[id] >= QUESTS[id].steps.length;
Q.start = function (id, silent) {
  if (Q.st[id] !== undefined) return;
  Q.st[id] = 0; if (!silent) { UI.banner('НОВЕ ЗАВДАННЯ', 'good'); UI.toast(QUESTS[id].name); SFX.levelUp(); }
  if (!Q.active(Q.track)) Q.track = id;
  Q.check(); G.saveSoon();
};
Q.stepText = function (id) { const s = QUESTS[id].steps[Q.st[id]]; if (!s) return ''; return typeof s.t === 'function' ? s.t() : s.t; };
Q.target = function (id) { const s = QUESTS[id]?.steps[Q.st[id]]; return s && s.to ? s.to() : null; };
Q.check = function () {
  for (const id in Q.st) {
    const qd = QUESTS[id]; if (!qd) continue;
    let moved = false;
    while (Q.st[id] < qd.steps.length && qd.steps[Q.st[id]].done()) { Q.st[id]++; moved = true; }
    if (moved) {
      if (Q.st[id] >= qd.steps.length) { UI.banner('ЗАВДАННЯ ВИКОНАНО', 'good'); UI.toast(qd.name); SFX.victory(); if (Q.track === id) Q.track = Object.keys(Q.st).find(k => Q.active(k)) || id; }
      else if (G.started) { UI.toast('Завдання: ' + Q.stepText(id)); SFX.ui(); }
      G.saveSoon();
    }
  }
};
Q.update = function (dt) { if ((Q.t -= dt) <= 0) { Q.t = .5; Q.check(); } };
Q.serialize = () => ({ st: Q.st, flag: [...Q.flag], track: Q.track });
Q.load = function (d) {
  Q.reset(); if (!d) return;
  Q.st = Object.assign({ main: 0 }, d.st || {}); Q.flag = new Set(d.flag || []); Q.track = d.track && QUESTS[d.track] ? d.track : 'main';
  for (const k in Q.st) if (!QUESTS[k]) delete Q.st[k];
};

// ============================================================
//  Folk: the last people of the kingdom
// ============================================================
const NPC = {};
const NPC_DEFS = {
  ileana: { name: 'Ілеана', title: 'сліпа віщунка', x: 6.5, z: 85.5, face: -.6, pose: 'sitCross',
    look: { cloth: hex(0x4a4f63), dark: hex(0x2a2c38), skin: hex(0xb8a898), blind: true, staff: true }, voice: 520,
    portrait: '   .---.\n  / ~~~ \\\n |  ═══  |\n |   ‿   |\n  \\_____/\n  /|||||\\' },
  khryp: { name: 'Хрип', title: 'мандрівний торговець', x: 40.2, z: 88.6, face: -1.7, pose: 'idle',
    look: { cloth: hex(0x5a4430), dark: hex(0x3a2c20), skin: hex(0xa89070), hood: true, pack: true, lantern: true, eye: [1, .75, .3] }, voice: 300,
    portrait: '   _____\n  /#####\\\n | o   o |\n |   >   |\n  \\ ‿‿‿ /\n  [_____]' },
  hnat: { name: 'Гнат', title: 'коваль', x: 31.6, z: 90, face: 1.9, pose: 'idle',
    look: { cloth: hex(0x3a3430), dark: hex(0x2a2420), skin: hex(0xa88468), hood: false, beard: hex(0x5a4a3a) }, voice: 180,
    portrait: '   _____\n  / ### \\\n | ‾   ‾ |\n |   ┴   |\n  \\#####/\n   #####' },
  vedmir: { name: 'Ведмир', title: 'лицар Варти Світанку', x: -34, z: 44, face: 2.2, pose: 'slump', knight: true, voice: 220,
    portrait: '   _/^\\_\n  |=====|\n  | ▀ ▀ |\n  |  ‗  |\n   \\___/\n  /█▓█▓█\\' },
};
const Ghost = { spots: [[45, 38.5], [69, 8], [31, 13], [71, 38], [56, 41]], i: 0, seen: false, fade: 1 };
Ghost.spot = function () { const s = Ghost.spots[Math.min(Ghost.i, Ghost.spots.length - 1)]; return { x: s[0], z: s[1] }; };
const GHOST_LINES = [
  'Мама кличе з води. Ти теж чуєш?',
  'Місяць не помер. Він просто заплющив очі, бо йому страшно.',
  'Кролики приходили до мене вночі. Вони вміють говорити маминим голосом.',
  'Сестра обіцяла, що я засну. Але я не сплю. Ніхто тут не спить.',
  'Дякую, що дивишся на мене. Мене так давно ніхто не бачив. Візьми — мені це вже не потрібно.',
];
function makeNPC(id) {
  const d = NPC_DEFS[id];
  const rig = d.knight ? buildKnight({ metal: hex(0x7a7468), dark: hex(0x3a362e), cloth: hex(0x8a6a2a), eye: [1, .8, .4], blade: hex(0x9a948a), shield: hex(0x4a4036), gold: hex(0xb8963c) }) : buildFolk(d.look);
  if (d.knight) rig.blade.hidden = true;
  const n = Object.assign({ id, rig, y: 0, talked: false }, d);
  n.y = World.groundY(n.x, n.z); n.face0 = n.face;
  if (id === 'hnat') { // the anvil and hearth stay put, whichever way the smith looks
    n.anvil = [n.x + Math.sin(n.face0) * .95, n.z + Math.cos(n.face0) * .95];
    n.hearth = [n.x - Math.cos(n.face0) * 1.8, n.z + Math.sin(n.face0) * 1.8];
    if (!World.colliders.some(c => c.tag === 'anvil')) { World.addCircle(n.anvil[0], n.anvil[1], .45, 'anvil'); World.addCircle(n.hearth[0], n.hearth[1], .75, 'hearth'); }
  }
  return n;
}
NPC.init = function () { for (const id in NPC_DEFS) NPC[id] = makeNPC(id); };
NPC.list = () => Object.keys(NPC_DEFS).map(k => NPC[k]).filter(n => n && !(n.id === 'vedmir' && Q.flag.has('vedmir_gone')));
NPC.near = function (P) { for (const n of NPC.list()) if (dist2(P.x, P.z, n.x, n.z) < 2.7) return n; return null; };
NPC.update = function (dt) {
  const P = G.player;
  for (const n of NPC.list()) {
    if (Math.abs(n.x - P.x) > 40 || Math.abs(n.z - P.z) > 40) continue;
    const d = dist2(P.x, P.z, n.x, n.z);
    if (d < 6 && n.pose !== 'slump') n.face = angLerp(n.face, Math.atan2(P.x - n.x, P.z - n.z), Math.min(1, dt * 3));
    else n.face = angLerp(n.face, n.face0, Math.min(1, dt * 2));
    let pose;
    if (n.pose === 'sitCross') pose = samplePose(CLIPS.sitCross, 0);
    else if (n.pose === 'slump') pose = samplePose(CLIPS.slump, 0);
    else pose = locoPose(0, 0, {}, G.time * .7 + n.x);
    if (n.id === 'hnat' && d >= 6 && Math.abs(wrapAng(n.face - n.face0)) < .3) { const k = (G.time * 1.3) % 1; pose = blendPose(pose, samplePose(CLIPS.eOverhead || CLIPS.slash1, k), .8); if (Math.abs(k - .62) < dt * 1.3 && d < 26) { SFX.anvil(d); FX.sparks(n.anvil[0], n.y + .9, n.anvil[1], 8, [1, .7, .3]); } }
    n.rig.setPose(pose);
    n.rig.compute(n.x, n.y, n.z, n.face, 1);
  }
};
NPC.draw = function () {
  const cx = R.cam.tx, cz = R.cam.tz;
  for (const n of NPC.list()) {
    if (Math.abs(n.x - cx) > 32 || Math.abs(n.z - cz) > 32) continue;
    n.rig.submit(null, 0, -1, true, 0);
    if (n.id === 'khryp') { const l = n.rig.jointPos('haL', 0, -.2, 0); R.light(l[0], l[1], l[2], 6, 1, .7, .35, 1 + Math.sin(G.time * 9) * .08); }
    if (n.id === 'hnat') { // anvil & hearth
      const [ax, az] = n.anvil, ay = World.groundY(ax, az), f0 = n.face0;
      R.dynPrim(PRIM.box, ax, ay + .3, az, 0, f0, 0, .3, .6, .3, hex(0x2a2a2e), MAT.METAL, 0);
      R.dynPrim(PRIM.box, ax, ay + .68, az, 0, f0, 0, .44, .16, .8, hex(0x3a3a40), MAT.METAL, 0);
      const [hx, hz] = n.hearth, hy = World.groundY(hx, hz);
      R.dynPrim(PRIM.box, hx, hy + .45, hz, 0, f0, 0, 1.2, .9, 1, hex(0x4a4440), MAT.STONE, 0);
      R.dynPrim(PRIM.cone4, hx, hy + .9, hz, 0, f0 + Math.sin(G.time * 3) * .2, 0, .5, .5 + Math.sin(G.time * 11) * .08, .5, [1, .5, .15], MAT.FIRE, 2.6);
      R.light(hx, hy + 1.4, hz, 8, 1, .5, .18, 1.2 + Math.sin(G.time * 13) * .1);
      if (Math.random() < .4) FX.ember(hx + rnd(-.3, .3), hy + 1, hz + rnd(-.3, .3));
    }
    if (n.id === 'ileana') R.light(n.x, n.y + 1.5, n.z, 4, .6, .7, 1, .35);
  }
  // ghost child
  if (!Q.flag.has('ghost_done')) {
    const s = Ghost.spot(), P = G.player;
    if (Math.abs(s.x - cx) < 30 && Math.abs(s.z - cz) < 30) {
      if (!Ghost.rig) Ghost.rig = buildFolk({ cloth: hex(0xc8d8e0), dark: hex(0x8a9aa8), skin: hex(0xd8e0e8), hood: false, eye: [.05, .05, .08] });
      const d = dist2(P.x, P.z, s.x, s.z);
      Ghost.fade = approach(Ghost.fade, d < 2.2 && Ghost.talking ? 0 : 1, G.dt * 1.2);
      const y = World.groundY(s.x, s.z) + .15 + Math.sin(G.time * 1.3) * .06;
      Ghost.rig.setPose(locoPose(0, 0, {}, G.time * .5));
      Ghost.rig.compute(s.x, y, s.z, Math.atan2(P.x - s.x, P.z - s.z), .62);
      if (Ghost.fade > .05) Ghost.rig.submit([.7 * Ghost.fade, .95 * Ghost.fade, 1 * Ghost.fade], .4, MAT.GHOST, false, 0);
      R.light(s.x, y + 1, s.z, 5, .55, .85, 1, .7 * Ghost.fade);
      if (Math.random() < .3 * Ghost.fade) FX.add({ x: s.x + rnd(-.3, .3), y: y + rnd(0, 1.1), z: s.z + rnd(-.3, .3), vy: rnd(.2, .6), life: .9, col: [.7, .9, 1], emis: 1.6, glyph: S_(pick(['°', '·', '~'])), mat: MAT.SYM });
    }
  }
};
Ghost.update = function (dt) {
  if (Q.flag.has('ghost_done')) return;
  const P = G.player, s = Ghost.spot(), d = dist2(P.x, P.z, s.x, s.z);
  if (!Ghost.seen && d < 16) { Ghost.seen = true; Q.start('ghost'); SFX.whisper(); }
  if (d < 3.2 && !Ghost.talking && P.state !== 'dead') {
    Ghost.talking = true;
    $('readQ').textContent = '«' + GHOST_LINES[Ghost.i] + '»'; $('readA').textContent = 'Мирослава'; $('reading').classList.remove('hide'); G.readingT = 6;
    SFX.whisper(); SFX.childHum && SFX.childHum();
    setTimeout(() => {
      FX.blink(s.x, World.groundY(s.x, s.z), s.z);
      if (Ghost.i >= GHOST_LINES.length - 1) { Q.flag.add('ghost_done'); Inv.learn('f:sigil'); Inv.addMat('silver', 2); }
      else Ghost.i++;
      Ghost.talking = false; Ghost.fade = 1; G.saveSoon();
    }, 3200);
  }
};

// ----- dialogue -----
function say(n, text, opts) { UI.openDialog(n, text, opts); if (!VO.say(text, { ch: 'dlg' })) SFX.voice(n.voice || 300); }
const Talk = {};
Talk.ileana = function (n) {
  const first = !Q.flag.has('met_ileana');
  if (first) { Q.flag.add('met_ileana'); Q.check(); }
  const opts = [];
  if (Q.active('chron') && Lore.chronCount() >= 3) opts.push(['Я знайшов сторінки твоєї Хроніки', () => {
    Q.flag.add('chron_done'); Inv.add({ u: 'tear' }); G.player.ash += 900; UI.ashGain(900); Q.check();
    say(n, 'Так... я чую їх. Мій почерк, мої страхи. Тримай — це остання сльоза місяця. Я берегла її для того, хто дочитає Хроніку до кінця. Ти ж дочитаєш, правда?', [['Обіцяю', () => Talk.ileana(n)]]);
  }]);
  opts.push(['Хто ти?', () => say(n, 'Ілеана. Колись я читала зорі для короля. Потім подивилася просто на Пожирача — і зорі згасли разом з очима. Тепер я бачу тільки руни. І тебе: ти світишся, як недогарок.', [['Далі', () => Talk.ileana(n)]])]);
  opts.push(['Що сталося з цим світом?', () => say(n, 'Культ Ока відчинив двері тому, хто живе за небом. Через двері пролізла паща — Аш’Карон. Він з’їв місяць. Безликий Страж віддав печаті своє обличчя, щоб зачинити Завісу. Печать тримає Пожирача в Кратері... але печать стара, а він голодний.', [['А мерці?', () => say(n, 'Сестра Кістяниця, цілителька з Попелища, вирішила, що смерть — це хвороба. Вона «лікує» мертвих на Кістяному Пагорбі. Її пацієнти досі ходять. Вогонь, важкий удар або добивання — тільки так кістяк не збереться знову.', [['Далі', () => Talk.ileana(n)]])]])]);
  opts.push(['Що мені робити?', () => say(n, 'Запалюй вівтарі — кожен вогонь тримає тебе в цьому світі. Йди через Багряний Ліс до Руїн Храму. Зламай Стража — і печать спаде. А тоді спустися в Кратер. Хтось має закінчити те, що почав місяць.', [['Далі', () => Talk.ileana(n)]])]);
  if (!Q.st.chron) opts.push(['Тобі щось потрібно?', () => { Q.start('chron'); say(n, 'Мою Хроніку розірвав вітер. Три сторінки: одна біля Чорного Дзеркала, одна в Багряному Лісі, одна в Руїнах. Знайди їх — і я віддам тобі те, що лишилося від місяця.', [['Далі', () => Talk.ileana(n)]]); }]);
  opts.push(['Бувай', () => { UI.close(); G.paused = false; }]);
  say(n, first ? 'Ти прокинувся. Я чула, як руни зашепотіли твоє ім’я... хоч імені в тебе вже немає. Сядь поруч, Пробуджений. І ще одне, поки не забула: не вір тому, що не тікає.'
    : pick(['Руни на тобі ще теплі. Добре.', 'Вітер сьогодні пахне кістками. Будь обережний.', 'Ти повернувся. Я знала по кроках: живі ступають важче.']), opts);
};
Talk.khryp = function (n) {
  const opts = [['Торгувати', () => UI.openShop(n)]];
  if (!Q.st.ears) opts.push(['Чим тут торгують?', () => { Q.start('ears'); say(n, 'Усім, що не встигло згнити! А ще... бачив кроликів на луках? Милі, га? Половина з них — не кролики. Вони сидять і чекають, поки підійдеш ближче. Принеси мені три їхні вуха — я знаю одного ченця, що платить за них... оком. Ге-ге.', [['Далі', () => Talk.khryp(n)]]); }]);
  if (Q.active('ears') && (Inv.mats.ear || 0) >= 3) opts.push(['Ось вуха перевертнів', () => {
    Inv.mats.ear -= 3; Q.flag.add('ears_done'); Inv.add({ u: 'eye' }); Inv.addCons('bomb', 2); Q.check();
    say(n, 'О-хо! Ще теплі! Тримай, як обіцяв — Око Культиста. Вдягнеш — побачиш, у кого під хутром червоні очі. І дві бомбочки на додачу: кістки горять весело.', [['Далі', () => Talk.khryp(n)]]);
  }]);
  opts.push(['Що сталося з селом?', () => say(n, 'Сіре Попелище. Тут жили ткачі. Коли прийшов попіл, люди пішли до Сестри по ліки... і повернулися не зовсім собою. Вікна досі світяться — свічки ніхто не гасить. Нема кому. А я? Я просто люблю тихих сусідів.', [['Далі', () => Talk.khryp(n)]])]);
  opts.push(['Бувай', () => { UI.close(); G.paused = false; }]);
  say(n, Q.flag.has('met_khryp') ? pick(['Ге-ге! Знов живий! Купуй, поки не помер.', 'Вітаю, вітаю! Ціни сьогодні майже чесні.']) : 'Ге-ге! Живий покупець! Рідкість, рідкість. Хрип продає все, що не встигло згнити: траву, вогонь, ладан. Дивись, не торкайся кроликів.', opts);
  Q.flag.add('met_khryp');
};
Talk.hnat = function (n) {
  const opts = [['Кузня', () => UI.openForge()]];
  opts.push(['Що можна викувати?', () => say(n, 'Меч, сокиру, косу, спис, дворучник. Шкірянку, кольчугу, лати. Залізо — надійне. Кістка — для мерців. Місячне срібло живить чари. Обсидіан ріже глибоко. Кривава сталь п’є кров — і твою теж. А знаєш руну стихії — вкую її в метал.', [['Далі', () => Talk.hnat(n)]])]);
  if (!Q.st.sister) opts.push(['Ти знаєш Сестру Кістяницю?', () => { Q.start('sister'); say(n, 'Знаю. Вона лікувала мою доньку. Потім донька встала з могили і пішла до неї на пагорб. Відтоді я кую. Голосно. Щоб не чути, як вона кличе мене звідти. Якщо зустрінеш Сестру... не муч її довго.', [['Далі', () => Talk.hnat(n)]]); }]);
  opts.push(['Бувай', () => { UI.close(); G.paused = false; }]);
  say(n, Q.flag.has('met_hnat') ? 'Горно гаряче. Кажи, що кувати.' : 'Кузня холодна, але молот ще пам’ятає. Неси метал і попіл — розпалю горно. Шматки заліза знаходь у мерців, кістки — у кістяків, а рідкісне — у тих, хто про нього не просить.', opts);
  Q.flag.add('met_hnat');
};
Talk.vedmir = function (n) {
  const opts = [];
  if (Q.flag.has('vedmir_done')) {
    say(n, 'Ведмир сидить нерухомо. На його обличчі — щось схоже на світанок.', [['Спочивай, лицарю', () => { UI.close(); G.paused = false; }]]); return;
  }
  if (Q.flag.has('vsword_got')) opts.push(['Ось твій меч', () => {
    Q.flag.add('vedmir_done'); Q.check(); Inv.learn('m:echo');
    if (!Inv.has('vsword')) Inv.add({ u: 'vsword' });
    say(n, 'Так... він теплий. Як світанок, якого я вже не побачу. Ні — не віддавай мені його. Світло не гасне, поки хтось його несе. Неси. А я... я трохи посплю. Руна Відлуння — візьми й її. Хай мої слова звучать двічі.', [['Прощавай', () => { UI.close(); G.paused = false; }]]);
  }]);
  if (!Q.st.vedmir) opts.push(['Чим тобі допомогти?', () => { Q.start('vedmir'); say(n, 'Мій меч... Меч Світанку лишився біля склепу на Кістяному Пагорбі, коли кістяки Сестри повалили мене. Він світить, коли поряд мерці. Принеси його. Я хочу тримати його, коли все скінчиться.', [['Принесу', () => Talk.vedmir(n)]]); }]);
  opts.push(['Хто тебе поранив?', () => say(n, 'Кістяний легіон. Колись це була королівська варта — мої брати. Сестра підняла їх, і вони впізнали мене. Посміхались, коли рубали. Кістки завжди посміхаються.', [['Далі', () => Talk.vedmir(n)]])]);
  opts.push(['Бувай', () => { UI.close(); G.paused = false; }]);
  say(n, Q.flag.has('met_vedmir') ? 'Ти ще тут... Добре. Не стій на місці, мерці люблять тих, хто чекає.' : 'Не підходь... а, ти не з них. Твої очі ще живі. Я Ведмир, останній з Варти Світанку. Мене... трохи поранили.', opts);
  Q.flag.add('met_vedmir');
};
NPC.talk = function (n) { G.paused = true; (Talk[n.id] || (() => { }))(n); };
const SHOP = [['c:herb', 120], ['c:bomb', 240], ['c:incense', 380], ['m:iron', 150], ['m:bone', 160], ['m:dust', 220], ['m:silver', 900]];

// ============================================================
//  Fog-of-war map, revealed while exploring (iso-aligned)
// ============================================================
const MapX = { N: 140, CS: 2.45, px: 5, canvas: null, rev: null, glyph: null, col: null, t: 0, dirty: true };
MapX.toWorld = function (i, j) { // map cell -> world (rotated like the camera)
  const u = (i + .5 - MapX.N / 2) * MapX.CS, v = (j + .5 - MapX.N / 2) * MapX.CS;
  const r = [Math.cos(Math.PI / 4), -Math.sin(Math.PI / 4)], d = [Math.sin(Math.PI / 4), Math.cos(Math.PI / 4)];
  return [u * r[0] + v * d[0], u * r[1] + v * d[1] + 10];
};
MapX.toMap = function (x, z) {
  const c = Math.SQRT1_2; z -= 10;
  const u = x * c - z * c, v = x * c + z * c;
  return [u / MapX.CS + MapX.N / 2, v / MapX.CS + MapX.N / 2];
};
MapX.build = function () {
  const N = MapX.N, n = N * N;
  MapX.rev = new Uint8Array(n); MapX.glyph = new Array(n); MapX.col = new Array(n);
  const struct = new Map();
  const mark = (x, z, g, c) => { const [i, j] = MapX.toMap(x, z); const k = Math.floor(j) * N + Math.floor(i); if (i >= 0 && j >= 0 && i < N && j < N) struct.set(k, [g, c]); };
  for (const c of World.colliders) {
    if (c.tag === 'tree') continue;
    if (c.t === 'b') { for (let a = -c.hw; a <= c.hw; a += 1.2) for (let b = -c.hd; b <= c.hd; b += 1.2) mark(c.x + a * c.c + b * c.s, c.z - a * c.s + b * c.c, c.tag === 'lowwall' ? '▫' : '■', c.tag === 'lowwall' ? '#6a6058' : '#a08a6a'); }
    else if (c.tag === 'well') mark(c.x, c.z, 'o', '#7a8aa0');
    else if (c.tag === 'altar' || c.tag === 'brazier') { }
    else if (c.r > .25) mark(c.x, c.z, c.r > 1.2 ? '∩' : '•', '#7a7670');
  }
  for (const [x, z, k] of World.treePos) mark(x, z, k === 'dead' ? '¥' : '♣', k === 'dead' ? '#8c8a86' : k === 'crimson' ? '#b8402a' : '#3f8a5e');
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, [x, z] = MapX.toWorld(i, j);
    const cdv = coastD(x, z);
    if (cdv > 1.5 || Math.abs(x) > WORLD_HALF - 2 || Math.abs(z) > WORLD_HALF - 2) { MapX.glyph[k] = World.h(x, z) > SEA_Y + 1 ? '▲' : (hash2(i * 3, j * 5) < .5 ? '~' : '≈'); MapX.col[k] = World.h(x, z) > SEA_Y + 1 ? '#5a5e66' : '#1f3a56'; continue; }
    if (cdv > -1.2) { MapX.glyph[k] = '▒'; MapX.col[k] = '#6f7683'; continue; }
    if (struct.has(k)) { [MapX.glyph[k], MapX.col[k]] = struct.get(k); continue; }
    const h = World.h(x, z), dc = dist2(x, z, CRATER.x, CRATER.z), hs = hash2(i * 7, j * 13);
    let g = hs < .55 ? '·' : hs < .8 ? ',' : '"', c = '#2f5a48';
    if (dist2(x, z, -40, 38) < 34) c = '#5a3a2e';
    if (h > 5.5) { g = '^'; c = '#6f7683'; }
    if (dc < CRATER.r) { g = hs < .5 ? '°' : '.'; c = '#8a4a30'; } else if (dc < CRATER.r + 6) { g = '^'; c = '#5a4a44'; }
    if (dist2(x, z, 0, -42) < 24 && h < 5.5) { g = hs < .5 ? '.' : ':'; c = '#6a6258'; }
    if (lakeVal(x, z) < 1.02 && h < WATER_Y + .3) { g = '≈'; c = '#3a6a9a'; }
    if (roadDist(x, z) < 1.5) { g = '·'; c = '#b8a078'; }
    if (onBridge(x, z)) { g = '='; c = '#9a7a52'; }
    if (dist2(x, z, VILLAGE.x, VILLAGE.z) < 3.5) { g = ':'; c = '#9a8a70'; }
    MapX.glyph[k] = g; MapX.col[k] = c;
  }
  MapX.canvas = document.createElement('canvas');
  MapX.canvas.width = MapX.canvas.height = N * MapX.px;
  const cx = MapX.canvas.getContext('2d'); cx.fillStyle = '#000'; cx.fillRect(0, 0, N * MapX.px, N * MapX.px); MapX.redrawAll();
};
MapX.drawCell = function (cx, k, fog) {
  const N = MapX.N, i = k % N, j = (k / N) | 0, g = MapX.glyph[k]; if (!g) return;
  if (fog) { if ((i + j) % 3 === 0 && (i * 7 + j * 3) % 5 === 0) { cx.fillStyle = '#16171d'; cx.fillText('·', i * MapX.px + MapX.px / 2, j * MapX.px + MapX.px / 2 + .5); } return; }
  cx.fillStyle = '#000'; cx.fillRect(i * MapX.px, j * MapX.px, MapX.px, MapX.px);
  cx.fillStyle = MapX.col[k]; cx.fillText(g, i * MapX.px + MapX.px / 2, j * MapX.px + MapX.px / 2 + .5);
};
MapX.ctx = function () { const cx = MapX.canvas.getContext('2d'); cx.font = `700 ${MapX.px + 1}px "JetBrains Mono", monospace`; cx.textAlign = 'center'; cx.textBaseline = 'middle'; return cx; };
MapX.redrawAll = function () { const cx = MapX.ctx(); cx.fillStyle = '#000'; cx.fillRect(0, 0, MapX.canvas.width, MapX.canvas.height); for (let k = 0; k < MapX.rev.length; k++) MapX.drawCell(cx, k, !MapX.rev[k]); };
MapX.reveal = function (x, z, rad) {
  const [mi, mj] = MapX.toMap(x, z), rc = Math.ceil(rad / MapX.CS) + 1, N = MapX.N;
  let cx = null, n = 0;
  for (let j = Math.max(0, Math.floor(mj) - rc); j <= Math.min(N - 1, Math.floor(mj) + rc); j++)
    for (let i = Math.max(0, Math.floor(mi) - rc); i <= Math.min(N - 1, Math.floor(mi) + rc); i++) {
      const k = j * N + i; if (MapX.rev[k]) continue;
      const di = i + .5 - mi, dj = j + .5 - mj; if (Math.hypot(di, dj) * MapX.CS > rad) continue;
      MapX.rev[k] = 1; n++; cx = cx || MapX.ctx(); MapX.drawCell(cx, k);
    }
  if (n) MapX.dirty = true;
};
MapX.seen = function (x, z) { const [i, j] = MapX.toMap(x, z); const k = Math.floor(j) * MapX.N + Math.floor(i); return i >= 0 && j >= 0 && i < MapX.N && j < MapX.N && MapX.rev[k] === 1; };
MapX.update = function (dt) { if ((MapX.t -= dt) <= 0) { MapX.t = .25; const P = G.player; MapX.reveal(P.x, P.z, 14); } };
MapX.serialize = function () { // run-length, base36
  const r = MapX.rev, out = []; let cur = 0, run = 0;
  for (let k = 0; k < r.length; k++) { if (r[k] === cur) run++; else { out.push(run.toString(36)); cur = r[k]; run = 1; } }
  out.push(run.toString(36)); return out.join('.');
};
MapX.load = function (s) {
  MapX.rev.fill(0); if (typeof s !== 'string' || !s) { MapX.redrawAll(); return; }
  let k = 0, cur = 0; for (const p of s.split('.')) { const n = parseInt(p, 36) || 0; if (cur) MapX.rev.fill(1, k, Math.min(MapX.rev.length, k + n)); k += n; cur ^= 1; }
  MapX.redrawAll();
};
// draw the map (or a window of it) with icons onto a 2D canvas
MapX.render = function (cv, cx0, cz0, span, opts = {}) {
  const ctx = cv.getContext('2d'), W = cv.width, H = cv.height, N = MapX.N, px = MapX.px;
  ctx.fillStyle = '#030305'; ctx.fillRect(0, 0, W, H);
  const [mi, mj] = MapX.toMap(cx0, cz0), cells = span / MapX.CS, sc = W / (cells * px);
  const sx = (mi - cells / 2) * px, sy = (mj - cells / 2) * px;
  const cpx = px * sc; // one map cell in canvas pixels
  if (cpx < 7) { ctx.imageSmoothingEnabled = true; ctx.drawImage(MapX.canvas, sx, sy, cells * px, cells * px, 0, 0, W, H); }
  else { // crisp glyphs when zoomed in
    ctx.font = `700 ${Math.round(cpx * 1.05)}px "JetBrains Mono", monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const i0 = Math.max(0, Math.floor(mi - cells / 2) - 1), i1 = Math.min(N - 1, Math.ceil(mi + cells / 2) + 1);
    const j0 = Math.max(0, Math.floor(mj - cells / 2) - 1), j1 = Math.min(N - 1, Math.ceil(mj + cells / 2) + 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * N + i, g = MapX.glyph[k]; if (!g) continue;
      const u = ((i + .5) * px - sx) * sc, v = ((j + .5) * px - sy) * sc;
      if (MapX.rev[k]) { ctx.fillStyle = MapX.col[k]; ctx.fillText(g, u, v); }
      else if ((i + j) % 3 === 0 && (i * 7 + j * 3) % 5 === 0) { ctx.fillStyle = '#16171d'; ctx.fillText('·', u, v); }
    }
  }
  const toC = (x, z) => { const [i, j] = MapX.toMap(x, z); return [(i * px - sx) * sc, (j * px - sy) * sc]; };
  const fs = Math.max(10, Math.round(W / (opts.mini ? 11 : 46)));
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const icon = (x, z, g, c, size = 1, glow) => { const [u, v] = toC(x, z); if (u < -10 || v < -10 || u > W + 10 || v > H + 10) return; ctx.font = `700 ${Math.round(fs * size)}px "JetBrains Mono", monospace`; if (glow) { ctx.shadowColor = c; ctx.shadowBlur = 8; } ctx.fillStyle = c; ctx.fillText(g, u, v); ctx.shadowBlur = 0; };
  if (!opts.mini) for (const r of REGIONS) if (MapX.seen(r.x, r.z)) { const [u, v] = toC(r.x, r.z); ctx.font = `600 ${Math.round(fs * 1.05)}px "Cormorant SC", Georgia, serif`; ctx.fillStyle = 'rgba(232,224,208,.75)'; ctx.shadowColor = '#000'; ctx.shadowBlur = 6; ctx.fillText(r.name, u, v - fs * 1.4); ctx.shadowBlur = 0; }
  for (const a of World.altars) if (MapX.seen(a.x, a.z) || G.litAltars.has(a.id)) icon(a.x, a.z, '▲', G.litAltars.has(a.id) ? '#ff8a3d' : '#7a7670', 1.2, G.litAltars.has(a.id));
  for (const n of NPC.list()) if (MapX.seen(n.x, n.z)) icon(n.x, n.z, '☺', '#e8dcc0', 1.1);
  if (G.myStain && MapX.seen(G.myStain.x, G.myStain.z)) icon(G.myStain.x, G.myStain.z, '✝', '#5fe08a', 1.2, true);
  for (const [t, x, z] of [['warden', 0, -46], ['necro', -60, 85], ['karon', CRATER.x, CRATER.z]]) if (!G.bossesDown.has(t) && MapX.seen(x, z)) icon(x, z, '☠', '#d83a3a', 1.3);
  for (const id in Q.st) if (Q.active(id)) { const tg = Q.target(id); if (tg) icon(tg.x, tg.z, '◆', id === Q.track ? '#ffd27a' : '#a08860', id === Q.track ? 1.3 : 1, id === Q.track); }
  const P = G.player, [pu, pv] = toC(P.x, P.z);
  const [fa, fb] = MapX.toMap(P.x + Math.sin(P.face), P.z + Math.cos(P.face)), [fc, fd] = MapX.toMap(P.x, P.z);
  ctx.save(); ctx.translate(pu, pv); ctx.rotate(Math.atan2(fa - fc, -(fb - fd)));
  ctx.fillStyle = '#ff5040'; ctx.shadowColor = '#ff5040'; ctx.shadowBlur = 10; ctx.font = `700 ${Math.round(fs * 1.5)}px "JetBrains Mono", monospace`; ctx.fillText('▲', 0, 0); ctx.restore(); ctx.shadowBlur = 0;
};

// ============================================================
//  World tier, blood moon, dread ambience, hints
// ============================================================
const Dread = { moonT: 240, blood: 0, riseT: 0, crows: [], eyes: [], hbT: 0, whT: 12, cryptIn: false };

Dread.calcTier = function () { const t = ['warden', 'necro', 'karon'].filter(b => G.bossesDown.has(b)).length; G.tier = t; return t; };
Dread.init = function () {
  Dread.crows = [];
  const spots = [[-42, 24], [-23.5, 45.5], [-55, 36], [-16, 22], [-8, 5], [30, 31], [-49, 80.5], [-60, 90], [42, 95], [-70, 79]];
  for (const [x, z] of spots) for (let k = 0; k < 3; k++) Dread.crows.push({ hx: x + rnd(-1.5, 1.5), hz: z + rnd(-1.5, 1.5), x: 0, y: 0, z: 0, fly: 0, vx: 0, vy: 0, vz: 0, back: 0 });
  for (const c of Dread.crows) { c.x = c.hx; c.z = c.hz; c.y = World.groundY(c.x, c.z) + .1; }
};
Dread.update = function (dt) {
  const P = G.player; if (!P || P.state === 'dead') return;
  // blood moon cycle (after the first great foe falls)
  if (G.tier >= 1) {
    if (Dread.blood > 0) {
      Dread.blood -= dt; Dread.riseT -= dt;
      if (Dread.riseT <= 0) { Dread.riseT = 13; Dread.spawnRisers(2); }
      if (Dread.blood <= 0) { UI.banner('МІСЯЦЬ ЗБЛІД', 'good'); SFX.rest(); }
    } else if ((Dread.moonT -= dt) <= 0 && !G.bossActive) {
      Dread.moonT = 300 + Math.random() * 160; Dread.blood = 80; Dread.riseT = 4;
      UI.banner('КРИВАВИЙ МІСЯЦЬ', 'bad'); UI.toast('Мертві встають. Попелу більше.'); SFX.bloodMoon(); G.shake = .5;
      UI.hint('blood', 'Кривавий місяць: мертві встають із землі, але попелу за кожного вбитого — у півтора раза більше. Біля вівтарів безпечно.');
    }
  }
  // heartbeat when close to death
  if (P.hp / P.maxHp < .3) { if ((Dread.hbT -= dt) <= 0) { Dread.hbT = .45 + P.hp / P.maxHp * 2; SFX.heartbeat(); } }
  // whispers: the crypt, the skull talisman, low light
  const reg = G.region?.id;
  if ((Dread.whT -= dt) <= 0) { Dread.whT = 9 + Math.random() * 16; if (reg === 'crypt' || Inv.fx.whisper || Dread.blood > 0 || Math.random() < .2) SFX.whisper(); }
  if (reg === 'crypt' && !Dread.cryptIn) { Dread.cryptIn = true; SFX.silence(5); UI.toast('Тиша. Навіть вітер тут мовчить.'); if (!Q.st.sister) Q.start('sister'); }
  if (reg !== 'crypt') Dread.cryptIn = false;
  // crows scatter
  for (const c of Dread.crows) {
    const d = dist2(P.x, P.z, c.x, c.z);
    if (!c.fly && d < 5) { c.fly = 1; const a = Math.atan2(c.x - P.x, c.z - P.z) + rnd(-.6, .6); c.vx = Math.sin(a) * rnd(4, 7); c.vz = Math.cos(a) * rnd(4, 7); c.vy = rnd(3, 5); c.back = rnd(14, 22); if (Math.random() < .5) SFX.caw(d); }
    if (c.fly) { c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.vy = Math.max(.5, c.vy - dt * 1.2); c.back -= dt; if (c.back <= 0 && dist2(P.x, P.z, c.hx, c.hz) > 12) { c.fly = 0; c.x = c.hx; c.z = c.hz; c.y = World.groundY(c.x, c.z) + .1; } }
  }
  // eyes watching from the dark (forest, crypt, blood moon)
  const dark = reg === 'forest' || reg === 'crypt' || Dread.blood > 0 || reg === 'ruins';
  if (dark && Dread.eyes.length < 3 && Math.random() < dt * .25) {
    const a = rnd(0, TAU), r = rnd(13, 19), x = P.x + Math.sin(a) * r, z = P.z + Math.cos(a) * r;
    Dread.eyes.push({ x, z, y: World.groundY(x, z) + rnd(.5, 1.6), t: 0, life: rnd(4, 9), blink: rnd(0, 3) });
  }
  for (let i = Dread.eyes.length - 1; i >= 0; i--) { const e = Dread.eyes[i]; e.t += dt; if (e.t > e.life || dist2(P.x, P.z, e.x, e.z) < 8.5) Dread.eyes.splice(i, 1); }
};
Dread.spawnRisers = function (n) {
  const P = G.player;
  for (const a of World.altars) if (dist2(P.x, P.z, a.x, a.z) < 12) return;
  if (dist2(P.x, P.z, VILLAGE.x, VILLAGE.z) < 18) return;
  let live = G.enemies.filter(e => e.riser && !e.dead).length; if (live > 5) return;
  for (let k = 0; k < n; k++) {
    const a = rnd(0, TAU), r = rnd(6, 10); let x = P.x + Math.sin(a) * r, z = P.z + Math.cos(a) * r;
    if (lakeVal(x, z) < 1.2) continue;
    [x, z] = World.resolve(x, z, .5, false);
    const e = new Enemy(Math.random() < .25 ? 'skelArcher' : 'skeleton', x, z, { rise: true, riser: true });
    G.enemies.push(e);
  }
};
Dread.draw = function () {
  for (const c of Dread.crows) {
    if (Math.abs(c.x - R.cam.tx) > 28 || Math.abs(c.z - R.cam.tz) > 28) continue;
    const flap = c.fly ? (Math.sin(G.time * 22 + c.hx) > 0 ? '^' : '~') : 'Ѫ';
    R.point(c.x, c.y + (c.fly ? 0 : .15), c.z, .05, .05, .06, c.fly ? .05 : 0, 1, MAT.SYM, S_(flap));
  }
  for (const e of Dread.eyes) {
    const k = Math.min(1, e.t / .6, (e.life - e.t) / .6), bl = ((e.t + e.blink) % 3.2) < .12 ? 0 : 1;
    if (k * bl <= 0) continue;
    const ox = .16;
    R.point(e.x - ox, e.y, e.z + ox, 1, .1, .05, 2.6 * k, 1, MAT.SYM, S_('•'));
    R.point(e.x + ox, e.y, e.z - ox, 1, .1, .05, 2.6 * k, 1, MAT.SYM, S_('•'));
  }
  // lit windows of the hamlet & crypt candles
  const cx = R.cam.tx, cz = R.cam.tz;
  for (const w of World.windows || []) { if (Math.abs(w.x - cx) > 30 || Math.abs(w.z - cz) > 30) continue; R.light(w.x, w.y, w.z, 5, 1, .6, .25, .7 + Math.sin(G.time * 5 + w.ph) * .12); }
  for (const c of World.candles || []) {
    if (Math.abs(c.x - cx) > 30 || Math.abs(c.z - cz) > 30) continue;
    R.point(c.x, c.y + .05, c.z, 1, .7, .3, 2.8, 1, MAT.FIRE, 0); R.light(c.x, c.y + .3, c.z, 4, .5, 1, .55, .8 + Math.sin(G.time * 9 + c.x) * .1);
  }
  // quest sword pickup glow
  if (Q.st.vedmir !== undefined && !Q.flag.has('vsword_got')) {
    const s = QITEM.vsword, y = World.groundY(s.x, s.z);
    R.dynPrim(PRIM.box, s.x, y + .6, s.z, .2, .5, 0, .08, 1.2, .03, [1, .75, .35], MAT.FIRE, 1.6 + Math.sin(G.time * 3) * .4);
    R.light(s.x, y + 1, s.z, 5, 1, .7, .3, 1);
  }
};

// ============================================================
//  extra world pickups: runes & scrolls
// ============================================================
const RUNE_ITEMS = [
  { id: 'r_arc', x: -56.5, z: 37.5, kind: 'rune', code: 'f:arc' },
  { id: 'r_split', x: -62, z: 62, kind: 'rune', code: 'm:split' },
  { id: 'r_storm', x: 72, z: 31, kind: 'rune', code: 'e:storm' },
  { id: 'r_soul', x: 66, z: 39, kind: 'rune', code: 'e:soul' },
  { id: 'r_hex', x: 27, z: 25, kind: 'rune', code: 'm:hex' },
  { id: 'r_rift', x: 12.5, z: -59.5, kind: 'rune', code: 'f:rift' },
  { id: 'r_void', x: -14, z: -58.5, kind: 'rune', code: 'e:void' },
  { id: 'r_swarm', x: -70, z: 90.8, kind: 'rune', code: 'f:swarm' },
  { id: 'r_rot', x: -66, z: 77.5, kind: 'rune', code: 'e:rot' },
  { id: 's_void', x: 0.4, z: -60, kind: 'scroll', spell: 'void' },
  { id: 'm_iron1', x: 29.4, z: 97.1, kind: 'mats', mats: { iron: 3 } },
  { id: 'm_bone1', x: -58, z: 80, kind: 'mats', mats: { bone: 4 } },
  { id: 'm_obs1', x: 14, z: -82, kind: 'mats', mats: { obsidian: 2 } },
  { id: 'm_silver1', x: 61, z: 5, kind: 'mats', mats: { silver: 2 } },
];

// ============================================================
//  RPG glue: init / update / draw / save
// ============================================================
const RPG = {};
RPG.init = function () {
  for (const it of RUNE_ITEMS) World.items.push(it);
  NPC.init(); Dread.init(); MapX.build();
  if (!Inv.items.length) Inv.reset();
  Q.reset();
};
RPG.reset = function () { Inv.reset(); Q.reset(); Lore.got = new Set(); MapX.rev.fill(0); MapX.redrawAll(); UI.hints = new Set(); Ghost.i = 0; Ghost.seen = false; G.drops = []; Dread.blood = 0; Dread.moonT = 240; Inv.applySlots(); };
RPG.serialize = () => ({ inv: Inv.serialize(), q: Q.serialize(), lore: [...Lore.got], map: MapX.serialize(), hints: [...(UI.hints || [])], ghost: Ghost.i, drops: G.drops.slice(-40).map(d => ({ x: d.x, z: d.z, ref: d.ref })) });
RPG.load = function (d) {
  d = d || {};
  Inv.load(d.inv); Q.load(d.q); Lore.got = new Set(d.lore || []); MapX.load(d.map); UI.hints = new Set(d.hints || []); Ghost.i = d.ghost || 0; Ghost.seen = false;
  G.drops = Array.isArray(d.drops) ? d.drops.filter(x => x && typeof x.ref === 'string').map(x => ({ x: x.x, z: x.z, ref: x.ref, t: 1, ph: Math.random() * 10 })) : [];
  if (G.litAltars.size > 1) Q.flag.add('met_ileana');
  Inv.applySlots(); Dread.calcTier();
};
RPG.update = function (dt) {
  Loot.update(dt); Q.update(dt); MapX.update(dt); NPC.update(dt); Ghost.update(dt); Dread.update(dt); Weave.update(dt);
  const P = G.player;
  // quest sword pickup
  if (Q.st.vedmir !== undefined && !Q.flag.has('vsword_got') && dist2(P.x, P.z, QITEM.vsword.x, QITEM.vsword.z) < 1.6) {
    Q.flag.add('vsword_got'); UI.banner('МЕЧ СВІТАНКУ', 'good'); SFX.pickup(); Q.check(); G.saveSoon();
  }
  if (G.incense > 0) G.incense -= dt;
  // blood armour: regenerate while foes are near
  if (Inv.fx.aInf === 'blood' && P.state !== 'dead' && G.enemies.some(e => e.aggro && !e.dead && dist2(e.x, e.z, P.x, P.z) < 12)) P.hp = Math.min(P.maxHp, P.hp + dt * 2);
};
RPG.draw = function () { Loot.draw(); Lore.draw(); NPC.draw(); Dread.draw(); Weave.draw(); };
