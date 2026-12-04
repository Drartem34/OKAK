'use strict';
// ============================================================
//  ASHGLYPH — RPG interface: journal, map, gear, weaving, forge,
//  dialogue, shop, quest tracker, hints and loot feed
// ============================================================
const RUI = { t: 0, mmT: 0, saveT: 0, hintT: 0, sel: {}, tab: 'gear' };
UI.hints = new Set();

UI.hint = function (id, text) {
  if (UI.hints.has(id) || !G.started) return;
  UI.hints.add(id);
  const h = $('hint'); h.innerHTML = `<b>Порада</b>${escapeHTML(text)}`; h.classList.add('on'); RUI.hintT = 7.5;
  G.saveSoon && G.saveSoon();
};
UI.loot = function (name, col) {
  const f = $('lootFeed'); if (!f) return;
  const d = document.createElement('div'); d.innerHTML = `<i style="color:${col}">◆</i> ${escapeHTML(name)}`; f.prepend(d);
  while (f.children.length > 5) f.lastChild.remove();
  setTimeout(() => d.classList.add('out'), 4200); setTimeout(() => d.remove(), 5000);
};
UI.saved = function () { const s = $('saveInd'); if (!s) return; s.classList.add('on'); RUI.saveT = 1.6; };
UI.refreshSlots = function () {
  const sl = $('slots'); if (!sl) return;
  const q = Inv.quick, qc = q ? (Inv.cons[q] || 0) : 0, qd = q ? CONSUM[q] : null;
  sl.innerHTML = `<div class="slot flask" id="slF"><span class="k">R</span><span class="g">✚</span><span class="c" id="flN">×${G.player ? G.player.flasks : 3}</span></div>` +
    `<div class="slot quick ${qc ? '' : 'no'}" id="slQ" title="${qd ? qd.name : 'Швидкий предмет'}"><span class="k">C</span><span class="g" id="qG" style="color:${qd ? qd.col : '#666'}">${qd ? qd.glyph : '·'}</span><span class="c" id="qN">${qc ? '×' + qc : ''}</span></div>` +
    SPELLS.map((s, i) => `<div class="slot" id="sl${i}" title="${escapeHTML(s.name)}"><span class="k">${i + 1}</span><span class="g" style="color:rgb(${s.col.map(c => c * 255 | 0)})">${s.glyph}</span><span class="c">${s.hp ? '♥' : s.mana || ''}</span><div class="cd" id="cd${i}"></div></div>`).join('');
  UI.cache.fl = null; for (let i = 0; i < 4; i++) UI.cache['s' + i] = null;
  for (let i = 0; i < 4; i++) { const b = $('tS' + i); if (b) { b.textContent = SPELLS[i].glyph; b.style.color = `rgb(${SPELLS[i].col.map(c => c * 255 | 0)})`; } }
  RUI.qk = null;
};

// ---------- HUD tick ----------
const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
RUI.update = function (dt) {
  const P = G.player;
  if (RUI.hintT > 0 && (RUI.hintT -= dt) <= 0) $('hint').classList.remove('on');
  if (RUI.saveT > 0 && (RUI.saveT -= dt) <= 0) $('saveInd').classList.remove('on');
  // quick slot
  const q = Inv.quick, qc = q ? (Inv.cons[q] || 0) : 0, qk = q + qc;
  if (RUI.qk !== qk) {
    RUI.qk = qk; const n = $('qN'), g = $('qG'); if (n) { n.textContent = qc ? '×' + qc : ''; $('slQ').classList.toggle('no', !qc); }
    if (g) { g.textContent = q ? CONSUM[q].glyph : '·'; g.style.color = q ? CONSUM[q].col : '#666'; }
    const tq = $('tQuick'); if (tq) tq.innerHTML = `${q ? CONSUM[q].glyph : '◈'}<small>×${qc}</small>`;
  }
  // quest tracker
  if ((RUI.t -= dt) <= 0) {
    RUI.t = .2;
    const id = Q.active(Q.track) ? Q.track : Object.keys(Q.st).find(k => Q.active(k));
    const el = $('quest');
    if (!id) { el.classList.add('hide'); }
    else {
      const tg = Q.target(id); let dir = '';
      if (tg) {
        const d = dist2(P.x, P.z, tg.x, tg.z);
        const [ax, ay] = R.toScreen(P.x, P.y + 1, P.z), [bx, by] = R.toScreen(tg.x, World.groundY(tg.x, tg.z) + 1, tg.z);
        const ang = Math.atan2(bx - ax, -(by - ay)), k = ((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8;
        dir = d < 4 ? '<span class="qd">тут</span>' : `<span class="qd">${ARROWS[k]} ${Math.round(d)} м</span>`;
      }
      const html = `<div class="qn">◆ ${escapeHTML(QUESTS[id].name)}</div><div class="qs">${escapeHTML(Q.stepText(id))} ${dir}</div>`;
      if (html !== RUI.qh) { el.innerHTML = html; RUI.qh = html; }
      el.classList.remove('hide');
    }
  }
  // minimap (desktop)
  const mm = $('minimap');
  if (mm && !G.touch && (RUI.mmT -= dt) <= 0) { RUI.mmT = .2; MapX.render(mm, P.x, P.z, 70, { mini: true }); }
};
// world-space labels: quest target, folk names (called from UI.update before mark cleanup)
RUI.marks = function () {
  const P = G.player;
  const tg = Q.active(Q.track) ? Q.target(Q.track) : null;
  if (tg && dist2(P.x, P.z, tg.x, tg.z) < 26 && dist2(P.x, P.z, tg.x, tg.z) > 2.5) UI.mark('qt', 'qmark', '◆', tg.x, World.groundY(tg.x, tg.z) + 2.6 + Math.sin(G.time * 3) * .15, tg.z);
  for (const n of NPC.list()) if (dist2(P.x, P.z, n.x, n.z) < 9) UI.mark('npc' + n.id, 'npcname', n.name, n.x, n.y + 2.3, n.z);
};

// ---------- common bits ----------
const rarSpan = (name, rar) => `<span style="color:${RAR[rar] || '#ddd'}">${escapeHTML(name)}</span>`;
function closeOr(back) { return () => { if (back) back(); else { UI.close(); G.paused = false; } }; }
function itemGlyph(d) { if (d.kind === 'weapon') return { sword: '†', axe: 'ƒ', scythe: 'Γ', spear: '↑', great: '‡' }[d.base] || '†'; if (d.kind === 'armor') return '▣'; return d.glyph || '○'; }
function itemStats(d) {
  if (d.kind === 'weapon') {
    const B = WBASE[d.base], M = GMAT[d.mat];
    const dmg = B.dmg * (1 + (M.dmg || 0) + (d.add || 0));
    const bits = [`шкода ×${dmg.toFixed(2)}`, `витрата сил ×${(B.stam * (1 + (M.stam || 0))).toFixed(2)}`, `стійкість ×${(B.poise * (1 + (M.poise || 0))).toFixed(2)}`];
    if (B.range) bits.push(`досяжність ${B.range > 0 ? '+' : ''}${B.range}`);
    if (B.arc) bits.push(`розмах ${B.arc > 0 ? 'ширший' : 'вужчий'}`);
    return bits.join(' · ') + `<br>${escapeHTML(M.desc)}${d.inf ? ' · <b style="color:' + cssCol(ELEM[d.inf].col) + '">' + escapeHTML(INF_WPN[d.inf]) + '</b>' : ''}`;
  }
  if (d.kind === 'armor') {
    const B = ABASE[d.base], M = GMAT[d.mat];
    const def = B.def + (M.def || 0) + (d.defAdd || 0);
    return `захист ${Math.round(def * 100)}% · перекат ${B.roll < 1 ? 'швидкий' : B.roll > 1 ? 'повільний' : 'звичайний'} · швидкість ×${B.spd}` + (d.inf ? `<br><b style="color:${cssCol(ELEM[d.inf].col)}">${escapeHTML(INF_ARM[d.inf])}</b>` : '') + (d.spellAdd ? ` · чари +${Math.round(d.spellAdd * 100)}%` : '');
  }
  return '';
}
function cssCol(c) { return `rgb(${c.map(v => Math.round(clamp(v, 0, 1) * 255)).join(',')})`; }

// ---------- journal ----------
const JTABS = [['map', 'Карта', 'M'], ['gear', 'Спорядження', 'I'], ['spells', 'Чари', ''], ['char', 'Персонаж', ''], ['quests', 'Завдання', ''], ['lore', 'Записи', '']];
UI.openJournal = function (tab, back) {
  G.paused = true; RUI.tab = tab || RUI.tab || 'gear'; RUI.jBack = back || null;
  const tabs = `<div class="tabs">${JTABS.map(([id, n, k]) => `<button class="tab ${id === RUI.tab ? 'on' : ''}" data-tab="${id}">${n}${k && !G.touch ? `<small>${k}</small>` : ''}</button>`).join('')}</div>`;
  const body = (UI['jt_' + RUI.tab] || (() => ''))();
  UI.open(`${tabs}<div class="jbody">${body}</div><button class="btn close" id="jClose">${back ? 'Назад' : 'Закрити'} <small>Esc</small></button>`, (el) => {
    el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { SFX.ui(); UI.openJournal(b.dataset.tab, RUI.jBack); });
    on('jClose', closeOr(RUI.jBack));
    (UI['jb_' + RUI.tab] || (() => { }))(el);
  }, 'wide');
  const act = document.querySelector('#menuPanel .tab.on'); act && act.focus({ preventScroll: true });
  UI.jrnOpen = true;
};
UI.jt_map = function () {
  const n = MapX.rev.reduce((a, b) => a + b, 0), tot = MapX.glyph.filter(Boolean).length;
  return `<div class="mapwrap"><canvas id="bigmap" width="900" height="900"></canvas></div>
  <div class="legend"><span style="color:#ff5040">▲</span> ти <span style="color:#ff8a3d">▲</span> вівтар <span style="color:#ffd27a">◆</span> завдання <span>☺</span> люди <span style="color:#d83a3a">☠</span> небезпека <span style="color:#5fe08a">✝</span> твій попіл · досліджено ${Math.round(n / tot * 100)}%</div>`;
};
UI.jb_map = function () {
  const cv = $('bigmap'); const P = G.player;
  RUI.mapSpan = RUI.mapSpan || 120;
  const draw = () => MapX.render(cv, RUI.mapC[0], RUI.mapC[1], RUI.mapSpan, {});
  RUI.mapC = [P.x, P.z]; draw();
  let drag = null;
  cv.onpointerdown = (e) => { drag = { x: e.clientX, y: e.clientY, c: RUI.mapC.slice() }; cv.setPointerCapture(e.pointerId); };
  cv.onpointermove = (e) => {
    if (!drag) return; const k = RUI.mapSpan / cv.getBoundingClientRect().width;
    const du = -(e.clientX - drag.x) * k, dv = -(e.clientY - drag.y) * k, c = Math.SQRT1_2;
    RUI.mapC = [drag.c[0] + (du * c + dv * c), drag.c[1] + (-du * c + dv * c)]; draw();
  };
  cv.onpointerup = () => { drag = null; };
  cv.onwheel = (e) => { e.preventDefault(); RUI.mapSpan = clamp(RUI.mapSpan * (e.deltaY > 0 ? 1.15 : .87), 60, 330); draw(); };
};
UI.jt_gear = function () {
  const sel = Inv.get(RUI.sel.gear) || Inv.get(Inv.eq.w);
  const slots = [['w', 'Зброя'], ['a', 'Обладунок'], ['t1', 'Талісман'], ['t2', 'Талісман']];
  let h = `<div class="gear"><div class="eq">${slots.map(([k, n]) => { const d = Inv.def(Inv.get(Inv.eq[k])); return `<button class="eqs ${d && sel && Inv.eq[k] === sel.uid ? 'on' : ''}" data-uid="${d ? d.uid : ''}"><small>${n}</small>${d ? `<i>${itemGlyph(d)}</i>${rarSpan(d.name, d.rar)}` : '<span class="dim">порожньо</span>'}</button>`; }).join('')}</div>`;
  if (sel) {
    const d = Inv.def(sel), eq = Inv.equipped(sel.uid);
    h += `<div class="idet"><div class="ihead"><i>${itemGlyph(d)}</i> ${rarSpan(d.name, d.rar)} <small>${RAR_N[d.rar]}</small></div><div class="istat">${itemStats(d)}</div><div class="idesc">${escapeHTML(d.desc)}</div>
      <button class="btn mini" id="gEq">${d.kind === 'talisman' && eq ? 'Зняти' : eq ? 'Вдягнуто' : 'Вдягнути'}</button></div>`;
  }
  h += `</div><div class="ilist">`;
  for (const [kind, title] of [['weapon', 'Зброя'], ['armor', 'Обладунки'], ['talisman', 'Талісмани']]) {
    const its = Inv.items.filter(i => i.kind === kind);
    if (!its.length) continue;
    h += `<div class="ih">${title}</div>` + its.map(i => { const d = Inv.def(i); return `<button class="irow ${sel && sel.uid === i.uid ? 'on' : ''}" data-uid="${i.uid}"><i>${itemGlyph(d)}</i>${rarSpan(d.name, d.rar)}${Inv.equipped(i.uid) ? '<b class="eqm">E</b>' : ''}</button>`; }).join('');
  }
  h += `<div class="ih">Припаси <small>(клацни, щоб покласти в швидкий слот C)</small></div><div class="cons">` + Object.keys(CONSUM).map(k => `<button class="crow ${Inv.quick === k ? 'on' : ''}" data-q="${k}" title="${escapeHTML(CONSUM[k].desc)}"><i style="color:${CONSUM[k].col}">${CONSUM[k].glyph}</i>${CONSUM[k].name} <b>×${Inv.cons[k] || 0}</b></button>`).join('') + `</div>`;
  h += `<div class="ih">Матеріали</div><div class="mats">` + Object.keys(MATS).map(k => `<span title="${escapeHTML(MATS[k].desc)}"><i style="color:${MATS[k].col}">${MATS[k].glyph}</i>${MATS[k].name} <b>×${Inv.mats[k] || 0}</b></span>`).join('') + `</div></div>`;
  return h;
};
UI.jb_gear = function (el) {
  el.querySelectorAll('[data-uid]').forEach(b => b.onclick = () => { if (!b.dataset.uid) return; SFX.ui(); RUI.sel.gear = +b.dataset.uid; UI.openJournal('gear', RUI.jBack); });
  el.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { SFX.ui(); Inv.quick = b.dataset.q; UI.openJournal('gear', RUI.jBack); });
  on('gEq', () => { const s = Inv.get(RUI.sel.gear) || Inv.get(Inv.eq.w); if (s) Inv.equip(s.uid); G.saveSoon(); UI.openJournal('gear', RUI.jBack); });
};
UI.jt_spells = function () {
  const si = RUI.sel.slot ?? 0;
  const list = [...[...Inv.canon].map(id => Inv.spellById(id)), ...Inv.my.map(m => Inv.spellById('w:' + m.uid))];
  const atAltar = G.player.state === 'rest';
  return `<div class="sub">Обери слот, потім чари для нього. ${atAltar ? '' : 'Плести нові чари можна біля вівтаря.'}</div>
    <div class="sslots">${[0, 1, 2, 3].map(i => { const s = SPELLS[i]; return `<button class="ss ${i === si ? 'on' : ''}" data-slot="${i}"><small>${i + 1}</small><i style="color:${cssCol(s.col)}">${s.glyph}</i><span>${escapeHTML(s.name)}</span></button>`; }).join('')}</div>
    <div class="ilist">${list.map(s => `<button class="irow sp ${Inv.slots[si] === s.id ? 'on' : ''}" data-sp="${s.id}"><i style="color:${cssCol(s.col)}">${s.glyph}</i><span>${escapeHTML(s.name)} <small>${s.hp ? `♥ ${Math.round(s.hp * 100 * (1 - (Inv.fx.bloodCost || 0)))}% здоров’я` : `${s.mana} мани`} · ${s.cd} с</small><br><small class="dim">${escapeHTML(s.desc)}</small></span>${s.woven ? '<b class="eqm" title="сплетено тобою">✦</b>' : ''}</button>`).join('')}</div>
    ${atAltar ? '<button class="btn" id="spWeave">Рунічне плетіння…</button>' : ''}`;
};
UI.jb_spells = function (el) {
  el.querySelectorAll('[data-slot]').forEach(b => b.onclick = () => { SFX.ui(); RUI.sel.slot = +b.dataset.slot; UI.openJournal('spells', RUI.jBack); });
  el.querySelectorAll('[data-sp]').forEach(b => b.onclick = () => {
    SFX.ui(); const si = RUI.sel.slot ?? 0, id = b.dataset.sp;
    const other = Inv.slots.indexOf(id); if (other >= 0 && other !== si) Inv.slots[other] = Inv.slots[si];
    Inv.slots[si] = id; Inv.applySlots(); G.saveSoon(); UI.openJournal('spells', RUI.jBack);
  });
  on('spWeave', () => UI.openWeave(() => UI.openJournal('spells', RUI.jBack)));
};
UI.jt_char = function () {
  const P = G.player, fx = Inv.fx;
  const rows = [
    ['Рівень', P.level], ['Живучість · Витривалість', `${P.stats.vit} · ${P.stats.end}`], ['Сила · Інтелект', `${P.stats.str} · ${P.stats.int}`],
    ['Здоров’я', Math.round(P.maxHp)], ['Сили', Math.round(P.maxSt)], ['Мана', Math.round(P.maxMana)],
    ['Шкода зброєю', '×' + P.meleeMul.toFixed(2)], ['Сила чарів', '×' + P.spellMul.toFixed(2)], ['Захист', Math.round((fx.def || 0) * 100) + '%'],
    ['Загартування зброї', '+' + P.weaponLvl], ['Флакон Сяйва', `${P.maxFlasks} заряди${fx.flask ? ` · +${Math.round(fx.flask * 100)}%` : ''}`],
    ['Рівень загрози світу', `${G.tier}${G.ngPlus ? ` · цикл ${G.ngPlus + 1}` : ''}`], ['Повалено ворогів', G.kills || 0], ['Смертей', G.deaths || 0],
  ];
  const fxs = [];
  if (fx.leech) fxs.push(`п’єш ${Math.round(fx.leech * 100)}% шкоди`); if (fx.crit) fxs.push(`критичні +${Math.round(fx.crit * 100)}%`); if (fx.undead) fxs.push(`шкода мерцям +${Math.round(fx.undead * 100)}%`);
  if (fx.noRise) fxs.push('кістяки не встають'); if (fx.seeMimic) fxs.push('бачиш перевертнів'); if (fx.ash) fxs.push(`попелу +${Math.round(fx.ash * 100)}%`); if (fx.loot) fxs.push(`здобичі +${Math.round(fx.loot * 100)}%`);
  if (fx.lowHp) fxs.push('лють при малому здоров’ї'); if (fx.fire) fxs.push(`вогонь +${Math.round(fx.fire * 100)}%`); if (fx.spd > 1.001) fxs.push(`швидкість ×${fx.spd.toFixed(2)}`); if (fx.bloodCost) fxs.push('кров дешевша');
  return `<table class="keys">${rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table>${fxs.length ? `<div class="sub" style="margin-top:12px">Дари спорядження: ${fxs.join(' · ')}</div>` : ''}`;
};
UI.jt_quests = function () {
  const ids = Object.keys(Q.st).sort((a, b) => (Q.active(b) ? 1 : 0) - (Q.active(a) ? 1 : 0));
  if (!ids.length) return '<div class="sub">Завдань поки нема. Говори з людьми — їх лишилося небагато.</div>';
  return ids.map(id => {
    const qd = QUESTS[id], st = Q.st[id], done = !Q.active(id);
    const steps = qd.steps.map((s, i) => i < st ? `<li class="done">${escapeHTML(typeof s.t === 'function' ? s.t() : s.t)}</li>` : i === st ? `<li class="cur">${escapeHTML(Q.stepText(id))}</li>` : '').join('');
    return `<button class="qrow ${Q.track === id ? 'on' : ''} ${done ? 'fin' : ''}" data-q="${id}"><b>${done ? '✓' : Q.track === id ? '◆' : '◇'} ${escapeHTML(qd.name)}</b><small>${escapeHTML(qd.desc)}</small><ul>${steps}</ul></button>`;
  }).join('') + '<div class="sub">Клацни завдання, щоб стежити за ним.</div>';
};
UI.jb_quests = function (el) { el.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { if (!Q.active(b.dataset.q)) return; SFX.ui(); Q.track = b.dataset.q; RUI.qh = null; UI.openJournal('quests', RUI.jBack); }); };
UI.jt_lore = function () {
  const got = LORE.filter(l => Lore.got.has(l.id));
  return `<div class="sub">Знайдено ${got.length} з ${LORE.length}. Записки лежать біля мертвих.</div><button class="irow" id="lIntro"><i>▶</i><span>Передісторія <small>фільм про те, як згас місяць</small></span></button>` + (got.length ? `<div class="ilist">${got.map(l => `<button class="irow" data-lore="${l.id}"><i>≡</i>${escapeHTML(l.title)}</button>`).join('')}</div>` : '');
};
UI.jb_lore = function (el) { on('lIntro', () => UI.watchIntro(() => UI.openJournal('lore', RUI.jBack))); el.querySelectorAll('[data-lore]').forEach(b => b.onclick = () => { SFX.ui(); UI.openLore(LORE.find(l => l.id === b.dataset.lore), () => UI.openJournal('lore', RUI.jBack)); }); };

UI.openLore = function (l, back) {
  G.paused = true;
  UI.open(`<div class="lore"><div class="lt">${escapeHTML(l.title)}</div><div class="lx">${escapeHTML(l.text)}</div></div><button class="btn" id="lOk">${back ? 'Назад' : 'Закрити'}</button>`, () => on('lOk', closeOr(back)));
};

// ---------- dialogue & shop ----------
UI.openDialog = function (n, text, opts) {
  G.paused = true;
  UI.open(`<div class="dlg"><pre class="portrait">${escapeHTML(n.portrait || '')}</pre><div><div class="dn">${escapeHTML(n.name)} <small>${escapeHTML(n.title || '')}</small></div><div class="dt">${escapeHTML(text)}</div></div></div>
    <div class="dopts">${opts.map((o, i) => `<button class="btn" data-o="${i}">${escapeHTML(o[0])}</button>`).join('')}</div>`, (el) => {
    el.querySelectorAll('[data-o]').forEach(b => b.onclick = () => { SFX.ui(); opts[+b.dataset.o][1](); });
  });
};
UI.openShop = function (n) {
  const P = G.player;
  const name = (ref) => { const [t, k] = ref.split(':'); return t === 'c' ? CONSUM[k] : MATS[k]; };
  UI.open(`<h2>Торби Хрипа</h2><div class="sub">«Ціни чесні. Майже.» · У тебе попелу: <b style="color:var(--gold)">${fmtNum(P.ash)}</b></div>
    <div class="ilist">${SHOP.map(([ref, price], i) => { const d = name(ref), [t, k] = ref.split(':'), have = t === 'c' ? Inv.cons[k] || 0 : Inv.mats[k] || 0; return `<button class="irow" data-buy="${i}" ${P.ash < price ? 'disabled' : ''}><i style="color:${d.col}">${d.glyph}</i><span>${escapeHTML(d.name)} <small>×${have}</small><br><small class="dim">${escapeHTML(d.desc)}</small></span><b class="price">${fmtNum(price)}</b></button>`; }).join('')}</div>
    <button class="btn" id="shBack">Назад</button>`, (el) => {
    el.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => {
      const [ref, price] = SHOP[+b.dataset.buy]; if (P.ash < price) return;
      P.ash -= price; const [t, k] = ref.split(':'); if (t === 'c') Inv.addCons(k, 1); else Inv.addMat(k, 1);
      SFX.pickup(); G.saveSoon(); UI.openShop(n);
    });
    on('shBack', () => Talk.khryp(n));
  });
};

// ---------- rune weaving ----------
UI.openWeave = function (back) {
  G.paused = true;
  const s = RUI.ws = RUI.ws || { f: 'bolt', e: 'fire', m: 'none' };
  if (!Inv.known.f.has(s.f)) s.f = 'bolt'; if (!Inv.known.e.has(s.e)) s.e = 'fire'; if (!Inv.known.m.has(s.m)) s.m = 'none';
  const P = G.player, sp = wovenSpell({ uid: 0, form: s.f, elem: s.e, mod: s.m }), cost = Inv.weaveCost(s.f, s.e, s.m), dust = s.m === 'none' ? 2 : 4;
  const grp = (title, defs, set, key) => `<div class="wg"><div class="ih">${title}</div><div class="wopts">${Object.keys(defs).map(k => {
    const known = set.has(k), d = defs[k];
    return `<button class="wopt ${s[key] === k ? 'on' : ''}" data-${key}="${k}" ${known ? '' : 'disabled'} title="${known ? escapeHTML(d.desc) : 'Знайди руну, щоб відкрити'}">${known ? `${d.glyph ? `<i style="color:${cssCol(d.col)}">${d.glyph}</i>` : ''}${escapeHTML(d.name)}` : '???'}</button>`;
  }).join('')}</div></div>`;
  const exists = Inv.my.some(m => m.form === s.f && m.elem === s.e && m.mod === s.m);
  UI.open(`<h2>Рунічне плетіння</h2><div class="sub">Сплети власні чари з трьох рун: форма, стихія й модифікатор. Нові руни знаходь у світі й у найстрашніших ворогів.</div>
    ${grp('Форма', FORMS, Inv.known.f, 'f')}${grp('Стихія', ELEM, Inv.known.e, 'e')}${grp('Модифікатор', MODS, Inv.known.m, 'm')}
    <div class="wprev"><div class="wn"><i style="color:${cssCol(sp.col)}">${sp.glyph}</i> ${escapeHTML(sp.name)}</div>
      <div class="dim">${escapeHTML(sp.desc)}</div>
      <div>${sp.hp ? `коштує ♥ ${Math.round(sp.hp * 100)}% здоров’я` : `мана ${sp.mana}`} · відновлення ${sp.cd} с</div>
      <div class="cost">Ціна: ${fmtNum(cost)} попелу · рунічний пил ×${dust} <small>(маєш ${fmtNum(P.ash)} · пилу ${Inv.mats.dust || 0})</small></div></div>
    <div class="err" id="wErr"></div>
    <button class="btn" id="wGo" ${exists ? 'disabled' : ''}>${exists ? 'Такі чари вже сплетено' : 'Сплести'}</button>
    ${Inv.my.length ? `<div class="ih">Сплетені чари</div><div class="ilist">${Inv.my.map(m => { const w = wovenSpell(m); return `<div class="irow"><i style="color:${cssCol(w.col)}">${w.glyph}</i><span>${escapeHTML(w.name)}</span><button class="mini" data-un="${m.uid}" title="Розплести (повертає половину пилу)">✕</button></div>`; }).join('')}</div>` : ''}
    <button class="btn" id="wBack">Назад</button>`, (el) => {
    for (const key of ['f', 'e', 'm']) el.querySelectorAll(`[data-${key}]`).forEach(b => b.onclick = () => { SFX.ui(); s[key] = b.dataset[key]; UI.openWeave(back); });
    on('wGo', () => {
      const r = Inv.weave(s.f, s.e, s.m);
      if (typeof r === 'string') { $('wErr').textContent = r; SFX.deny(); return; }
      UI.banner('СПЛЕТЕНО: ' + wovenSpell(r).name.toUpperCase(), 'good');
      UI.hint('slots', 'Нові чари стали у вільний слот. Переставити їх можна в журналі (I → «Чари»).');
      UI.openWeave(back);
    });
    el.querySelectorAll('[data-un]').forEach(b => b.onclick = () => {
      const uid = +b.dataset.un; Inv.my = Inv.my.filter(m => m.uid !== uid);
      Inv.slots = Inv.slots.map(x => x === 'w:' + uid ? null : x); Inv.mats.dust = (Inv.mats.dust || 0) + 1;
      Inv.applySlots(); SFX.ui(); G.saveSoon(); UI.openWeave(back);
    });
    on('wBack', closeOr(back));
  }, 'wide');
};

// ---------- the forge ----------
UI.openForge = function (back) {
  G.paused = true;
  const s = RUI.fs = RUI.fs || { kind: 'weapon', base: 'sword', mat: 'iron', inf: '' };
  const bases = s.kind === 'weapon' ? WBASE : ABASE;
  if (!bases[s.base]) s.base = Object.keys(bases)[0];
  if (s.inf && !Inv.known.e.has(s.inf)) s.inf = '';
  const P = G.player, c = Inv.forgeCost(s.kind, s.base, s.mat, s.inf), preview = Inv.def({ kind: s.kind, base: s.base, mat: s.mat, inf: s.inf || null });
  const btns = (defs, key, extra = '') => Object.keys(defs).map(k => `<button class="wopt ${s[key] === k ? 'on' : ''}" data-${key}="${k}">${escapeHTML(defs[k].name)}${extra ? extra(k) : ''}</button>`).join('');
  UI.open(`<h2>Кузня Гната</h2><div class="sub">«Метал пам’ятає того, хто його кує.» Кожна річ — твоя власна.</div>
    <div class="wg"><div class="wopts"><button class="wopt ${s.kind === 'weapon' ? 'on' : ''}" data-kind="weapon">Зброя</button><button class="wopt ${s.kind === 'armor' ? 'on' : ''}" data-kind="armor">Обладунок</button></div></div>
    <div class="wg"><div class="ih">Форма</div><div class="wopts">${btns(bases, 'base')}</div></div>
    <div class="wg"><div class="ih">Матеріал</div><div class="wopts">${btns(GMAT, 'mat', k => ` <small>×${Inv.mats[k] || 0}</small>`)}</div></div>
    <div class="wg"><div class="ih">Рунічне вливання <small>(потрібна руна стихії)</small></div><div class="wopts"><button class="wopt ${!s.inf ? 'on' : ''}" data-inf="">без вливання</button>${[...Inv.known.e].map(k => `<button class="wopt ${s.inf === k ? 'on' : ''}" data-inf="${k}"><i style="color:${cssCol(ELEM[k].col)}">${ELEM[k].glyph}</i>${ELEM[k].name}</button>`).join('')}</div></div>
    <div class="wprev"><div class="wn"><i>${itemGlyph(preview)}</i> ${rarSpan(preview.name, preview.rar)}</div><div>${itemStats(preview)}</div>
      <div class="cost">Ціна: ${fmtNum(c.ash)} попелу · ${MATS[s.mat].name} ×${c.mat}${c.dust ? ` · рунічний пил ×${c.dust}` : ''} <small>(маєш ${fmtNum(P.ash)})</small></div></div>
    <div class="err" id="fErr"></div>
    <button class="btn" id="fGo">Викувати</button><button class="btn" id="fBack">Назад</button>`, (el) => {
    for (const key of ['kind', 'base', 'mat', 'inf']) el.querySelectorAll(`[data-${key}]`).forEach(b => b.onclick = () => { SFX.ui(); s[key] = b.dataset[key]; UI.openForge(back); });
    on('fGo', () => {
      const r = Inv.forge(s.kind, s.base, s.mat, s.inf || null);
      if (typeof r === 'string') { $('fErr').textContent = r; SFX.deny(); return; }
      UI.banner('ВИКУВАНО', 'good'); RUI.sel.gear = r.uid;
      UI.hint('forged', 'Нову річ видно в журналі (I). Вдягни її, щоб відчути різницю.');
      UI.openForge(back);
    });
    on('fBack', () => { if (back) back(); else Talk.hnat(NPC.hnat); });
  }, 'wide');
};
