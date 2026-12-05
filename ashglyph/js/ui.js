'use strict';
// ============================================================
//  ASHGLYPH — HUD, overlays and menus
// ============================================================
const $ = (id) => document.getElementById(id);
const UI = { lagHp: 100, bossLag: 1, nums: [], marks: new Map(), toastT: 0, bannerT: 0, regionT: 0, cache: {} };

const MSG_TEMPLATES = ['Попереду ___', 'Остерігайся: ___', 'Спробуй ___', 'Тут був ___', 'Знадобиться ___', 'Слава ___!', 'Не вистачає ___', 'Час для: ___', 'Озирнись: ___', 'Тільки ___ врятує'];
const MSG_WORDS = ['засідка', 'скарб', 'бос', 'вогонь', 'лід', 'блискавка', 'перекат', 'парирування', 'удар у спину', 'сховок', 'пастка', 'прірва', 'надія', 'відчай', 'світло', 'місяць', 'попіл', 'руна', 'Пожирач', 'Страж', 'вовки', 'примари', 'культисти', 'лицар', 'відпочинок', 'терпіння', 'щит', 'магія', 'сміливість', 'втеча', 'друзі', 'сингулярність'];

function bar(cur, max, lag, perChar) {
  const n = Math.max(8, Math.min(64, Math.round(max / perChar)));
  const f = Math.round(clamp(cur / max, 0, 1) * n), d = Math.max(0, Math.round(clamp(lag / max, 0, 1) * n) - f);
  return `<span class="f">${'█'.repeat(f)}</span><span class="d">${'▓'.repeat(d)}</span><span class="e">${'░'.repeat(Math.max(0, n - f - d))}</span>`;
}

UI.init = function () { UI.refreshSlots(); };

UI.toast = function (msg) { const t = $('toast'); t.textContent = msg; t.style.opacity = 1; UI.toastT = 2.2; };
UI.banner = function (text, cls = '') { const b = $('banner'); b.className = cls; $('bannerT').textContent = text; b.style.opacity = 1; UI.bannerT = cls === 'good' ? 3.5 : 1.3; };
UI.region = function (r) { $('regionT').textContent = r.name; $('regionS').textContent = r.sub; $('region').style.opacity = 1; UI.regionT = 4; };
UI.prompt = function (html) {
  const p = $('prompt');
  if (!html) { if (!p.classList.contains('hide')) p.classList.add('hide'); UI.cache.prompt = null; return; }
  if (UI.cache.prompt !== html) { p.innerHTML = html; UI.cache.prompt = html; }
  p.classList.remove('hide');
};
UI.ashGain = function (n) { const g = $('ashGain'); UI.gainSum = (UI.gainT > 0 ? UI.gainSum : 0) + n; g.textContent = '+' + fmtNum(UI.gainSum); g.style.opacity = 1; UI.gainT = 2; };
UI.bossHit = function () { };
UI.dodgeFx = function () { };
UI.feed = function (txt) {
  const f = $('feed'), d = document.createElement('div'); d.textContent = txt; f.prepend(d);
  while (f.children.length > 4) f.lastChild.remove();
  setTimeout(() => d.remove(), 9000);
};
UI.dmgNum = function (x, y, z, dmg, cls) {
  const el = document.createElement('div'); el.className = 'dmg ' + cls; el.textContent = Math.round(dmg);
  $('marks').appendChild(el);
  UI.nums.push({ el, x: x + rnd(-.3, .3), y, z: z + rnd(-.3, .3), t: 0 });
};
UI.died = function (show, sub) { $('died').style.opacity = show ? 1 : 0; if (sub !== undefined) $('diedS').textContent = sub; };

UI.mark = function (key, cls, html, x, y, z) {
  let m = UI.marks.get(key);
  if (!m) { const el = document.createElement('div'); el.className = cls; $('marks').appendChild(el); m = { el, html: null }; UI.marks.set(key, m); }
  if (m.html !== html) { if (cls.includes('ehp')) m.el.innerHTML = html; else m.el.textContent = html; m.html = html; }
  const [sx, sy] = R.toScreen(x, y, z);
  m.el.style.transform = `translate(${sx}px,${sy}px) translate(-50%,-100%)`;
  m.el.style.left = '0'; m.el.style.top = '0';
  m.seen = true;
};

UI.update = function (dt) {
  const P = G.player;
  // bars
  if (P.hp < UI.lagHp) { UI.lagDelay = (UI.lagDelay || 0) + dt; if (UI.lagDelay > .6) UI.lagHp = Math.max(P.hp, UI.lagHp - P.maxHp * dt * .6); } else { UI.lagHp = P.hp; UI.lagDelay = 0; }
  const per = window.innerWidth < 640 ? 7 : 4.5;
  const key = [Math.round(P.hp), Math.round(UI.lagHp), Math.round(P.stamina), Math.round(P.mana), P.maxHp, P.maxSt, P.maxMana, per].join();
  if (key !== UI.cache.bars) {
    UI.cache.bars = key;
    $('bHp').innerHTML = bar(P.hp, P.maxHp, UI.lagHp, per);
    $('bSt').innerHTML = bar(P.stamina, P.maxSt, 0, per);
    $('bMp').innerHTML = bar(P.mana, P.maxMana, 0, per);
  }
  const lk = `Рівень ${P.level} · зброя +${P.weaponLvl}${P.shards ? ` · уламки ${P.shards}` : ''}${G.tier ? ` · загроза ${G.tier}` : ''}${Dread.blood > 0 ? ' · кривавий місяць' : ''}`;
  if (lk !== UI.cache.lvl) { $('lvl').textContent = lk; UI.cache.lvl = lk; }
  const an = fmtNum(P.ash); if (an !== UI.cache.ash) { $('ashN').textContent = an; UI.cache.ash = an; }
  if (UI.cache.fl !== P.flasks) { $('flN').textContent = '×' + P.flasks; UI.cache.fl = P.flasks; $('slF').classList.toggle('no', P.flasks <= 0); }
  if (G.touch) {
    const fk = 'f' + P.flasks; if (UI.cache.tfl !== fk) { UI.cache.tfl = fk; $('tFlask').innerHTML = `✚<small>×${P.flasks}</small>`; }
    for (let i = 0; i < 4; i++) $('tS' + i).classList.toggle('cd', P.spellCd[i] > 0 || P.mana < SPELLS[i].mana);
  }
  for (let i = 0; i < 4; i++) {
    const cd = P.spellCd[i] / SPELLS[i].cd, no = P.mana < SPELLS[i].mana;
    const k = (cd * 40 | 0) + (no ? 'n' : 'y');
    if (UI.cache['s' + i] !== k) { UI.cache['s' + i] = k; $('cd' + i).style.height = (cd * 100) + '%'; $('sl' + i).classList.toggle('no', no); }
  }
  // timers
  if (UI.toastT > 0 && (UI.toastT -= dt) <= 0) $('toast').style.opacity = 0;
  if (UI.bannerT > 0 && (UI.bannerT -= dt) <= 0) $('banner').style.opacity = 0;
  if (UI.regionT > 0 && (UI.regionT -= dt) <= 0) $('region').style.opacity = 0;
  if (UI.gainT > 0 && (UI.gainT -= dt) <= 0) $('ashGain').style.opacity = 0;
  // boss bar
  const B = G.bossActive && G.boss && !G.boss.dead ? G.boss : null;
  $('boss').classList.toggle('hide', !B);
  if (B) {
    if (UI.cache.bossName !== B.def.name) { $('bossName').textContent = B.def.name; UI.cache.bossName = B.def.name; }
    const f = clamp(B.hp / B.maxHp, 0, 1);
    UI.bossLag = f < UI.bossLag ? Math.max(f, UI.bossLag - dt * .25) : f;
    $('bossHp').style.width = (f * 100) + '%'; $('bossLag').style.width = (UI.bossLag * 100) + '%';
  }
  // floating damage numbers
  for (let i = UI.nums.length - 1; i >= 0; i--) {
    const n = UI.nums[i]; n.t += dt;
    const [sx, sy] = R.toScreen(n.x, n.y + n.t * 1.2, n.z);
    n.el.style.left = sx + 'px'; n.el.style.top = sy + 'px'; n.el.style.opacity = clamp(1.6 - n.t * 1.6, 0, 1);
    if (n.t > 1) { n.el.remove(); UI.nums.splice(i, 1); }
  }
  // world marks
  for (const m of UI.marks.values()) m.seen = false;
  for (const e of G.enemies) {
    if (e.dead || e.boss || e.hpShow <= 0) continue;
    if (dist2(e.x, e.z, P.x, P.z) > 22) continue;
    UI.mark('e' + e.uid, 'ehp', `<i style="width:${clamp(e.hp / e.maxHp, 0, 1) * 100}%"></i>`, e.x, e.y + 2.25 * e.scale, e.z);
  }
  if (P.lock && !P.lock.dead) UI.mark('lock', '', '◎', P.lock.x, P.lock.y + 1.2 * P.lock.scale, P.lock.z);
  for (const n of G.notes) {
    if (dist2(n.x, n.z, P.x, P.z) > 10) continue;
    UI.mark('n' + n.key, 'note3d', '✎', n.x, World.groundY(n.x, n.z) + .9, n.z);
  }
  for (const g of NET.ghosts.values()) {
    if (!g.vis) continue;
    UI.mark('g' + g.peer, 'ghostname', g.name, g.x, g.y + 2.4, g.z);
  }
  RUI.marks();
  for (const [k, m] of UI.marks) {
    if (!m.seen) { m.el.remove(); UI.marks.delete(k); }
    else if (k === 'lock') m.el.id = 'lockmark';
  }
  // net status
  const ns = NET.statusText();
  if (ns !== UI.cache.net) { $('netStat').innerHTML = ns; UI.cache.net = ns; }
  if (G.showFps) { const t = `${Math.round(G.fps)} fps · ${R.cols}×${R.rows} · ${R.stats.draws} dc`; if (t !== UI.cache.fps) { $('fps').textContent = t; UI.cache.fps = t; } }
};

// ---------------- menus ----------------
UI.open = function (html, onBind, cls) {
  $('menu').classList.remove('hide'); $('menuPanel').className = 'panel' + (cls ? ' ' + cls : ''); $('menuPanel').innerHTML = html; $('menuPanel').scrollTop = 0; G.menuOpen = true; UI.jrnOpen = false;
  onBind && onBind($('menuPanel'));
  const first = $('menuPanel').querySelector('button:not([disabled])'); first && first.focus({ preventScroll: true });
};
UI.close = function () { $('menu').classList.add('hide'); G.menuOpen = false; UI.jrnOpen = false; VO.stop('dlg'); };
const on = (id, fn) => { const el = $(id); if (el) el.onclick = (e) => { SFX.ui(); fn(e); }; };

UI.showTitle = function (hasSave) {
  const m = $('titleMenu');
  m.innerHTML = (hasSave ? `<button class="btn" id="tCont">Пробудитися знову</button>` : '') +
    `<button class="btn" id="tNew">${hasSave ? 'Нова гра' : 'Пробудитися'}</button>` +
    `<button class="btn" id="tIntro">Передісторія <small>фільм</small></button>` +
    `<button class="btn" id="tKeys">Керування</button><button class="btn" id="tSet">Налаштування</button>`;
  on('tCont', () => G.start(false));
  on('tNew', () => { if (hasSave) { UI.confirmNew(); } else Intro.play(() => G.start(true)); });
  on('tIntro', () => Intro.play(() => { const b = $('tIntro'); b && b.focus({ preventScroll: true }); }));
  on('tKeys', () => UI.openControls(() => UI.close()));
  on('tSet', () => UI.openSettings(() => UI.close()));
  ($('tCont') || $('tNew')).focus({ preventScroll: true });
};
UI.confirmNew = function () {
  UI.open(`<h2>Почати спочатку?</h2><div class="sub">Увесь попіл, рівні й переможені боси зникнуть.</div>
  <div class="row"><button class="btn" id="cY">Так, згаснути назавжди</button><button class="btn" id="cN">Ні</button></div>`, () => {
    on('cY', () => { UI.close(); Intro.play(() => G.start(true)); }); on('cN', () => UI.close());
  });
};

UI.openControls = function (back) {
  const touch = G.touch;
  const rows = touch ? [
    ['Лівий джойстик', 'рух (довше — біг)'], ['†', 'удар, комбо з трьох'], ['‡ утримати', 'заряджений важкий удар'], ['▣', 'блок; вчасно — парирування'], ['↻', 'перекат з невразливістю'],
    ['☼ ψ ∆ Ω', 'заклинання'], ['✚', 'Флакон Сяйва'], ['◈', 'швидкий предмет: трава, бомба, ладан'], ['E', 'взаємодія, розмова'], ['◎', 'фіксація цілі'], ['▤', 'журнал: карта, спорядження, чари, завдання'],
  ] : [
    ['WASD', 'рух'], ['Shift', 'біг'], ['ЛКМ', 'удар (комбо з трьох)'], ['F (утримати)', 'важкий удар, заряджається'], ['ПКМ', 'блок; натиснути вчасно — парирування'],
    ['Пробіл', 'перекат з невразливістю'], ['1 2 3 4', 'заклинання, ціль під курсором'], ['R', 'Флакон Сяйва'], ['E', 'взаємодія: вівтар, напис, предмет'],
    ['C', 'швидкий предмет: трава, бомба, ладан'], ['I', 'журнал: спорядження, чари, завдання, записи'], ['M', 'карта, що відкривається, коли досліджуєш'],
    ['Tab / СКМ', 'фіксація цілі'], ['T', 'залишити напис іншим гравцям'], ['Esc', 'пауза'], ['Колесо', 'наближення'],
  ];
  UI.open(`<h2>Керування</h2><div class="sub">Парируй удар і добий ворога. Заходь зі спини. Удар зброєю повертає ману. Кістяки встають знову, якщо не добити їх вогнем, важким або критичним ударом.</div>
    <table class="keys">${rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table>
    <button class="btn" id="kBack" style="margin-top:14px">Назад</button>`, () => on('kBack', back));
};

UI.openSettings = function (back) {
  const dn = ['Ультра (найдрібніші символи)', 'Висока', 'Середня', 'Низька (великі символи)'];
  UI.open(`<h2>Налаштування</h2><div class="sub">Щільність символів змінює вигляд і швидкодію.</div>
    <label class="set">Щільність гліфів<select id="sDen">${dn.map((d, i) => `<option value="${i}" ${R.density === i ? 'selected' : ''}>${d}</option>`).join('')}</select></label>
    <label class="set">Тіні<select id="sSh"><option value="1" ${R.shadowsOn ? 'selected' : ''}>Увімкнено</option><option value="0" ${!R.shadowsOn ? 'selected' : ''}>Вимкнено</option></select></label>
    <label class="set">Гучність<input type="range" id="sVol" min="0" max="1" step=".05" value="${SFX.vol}"></label>
    <label class="set">Музика<input type="range" id="sMus" min="0" max="1" step=".05" value="${SFX.musicVol}"></label>
    <label class="set">Озвучка<input type="range" id="sVo" min="0" max="1" step=".05" value="${VO.vol}"></label>
    <label class="set">Показувати FPS<select id="sFps"><option value="0">Ні</option><option value="1" ${G.showFps ? 'selected' : ''}>Так</option></select></label>
    <button class="btn" id="sBack" style="margin-top:14px">Назад</button>`, () => {
    $('sDen').onchange = (e) => { R.density = +e.target.value; R.resize(true); G.savePrefs(); };
    $('sSh').onchange = (e) => { R.shadowsOn = e.target.value === '1'; G.savePrefs(); };
    $('sVol').oninput = (e) => { SFX.setVol(+e.target.value); G.savePrefs(); };
    $('sMus').oninput = (e) => { SFX.setMusic(+e.target.value); G.savePrefs(); };
    $('sVo').oninput = (e) => { VO.vol = +e.target.value; if (VO.cur?.a) VO.cur.a.volume = clamp(SFX.vol * VO.vol, 0, 1); G.savePrefs(); };
    $('sFps').onchange = (e) => { G.showFps = e.target.value === '1'; $('fps').textContent = ''; G.savePrefs(); };
    on('sBack', back);
  });
};

UI.openPause = function () {
  G.paused = true;
  UI.open(`<h2>Пауза</h2><div class="sub">Світ завмер. Але не назавжди.</div>
    <button class="btn" id="pRes">Продовжити</button>
    <button class="btn" id="pJrn">Журнал <small>I · M</small></button>
    <button class="btn" id="pSave">Зберегти гру</button>
    <button class="btn" id="pMsg">Залишити напис <small>T</small></button>
    <button class="btn" id="pIntro">Передісторія <small>фільм</small></button>
    <button class="btn" id="pKeys">Керування</button>
    <button class="btn" id="pSet">Налаштування</button>
    <button class="btn" id="pQuit">До головного меню</button>`, () => {
    on('pRes', () => { UI.close(); G.paused = false; });
    on('pJrn', () => UI.openJournal('gear', () => UI.openPause()));
    on('pSave', () => { G.save(); $('pSave').innerHTML = 'Збережено ✓ <small>' + new Date().toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' }) + '</small>'; });
    on('pMsg', () => UI.openComposer());
    on('pIntro', () => UI.watchIntro(() => UI.openPause()));
    on('pKeys', () => UI.openControls(() => UI.openPause()));
    on('pSet', () => UI.openSettings(() => UI.openPause()));
    on('pQuit', () => { UI.close(); G.save(); location.reload(); });
  });
};

UI.levelCost = (lvl) => Math.round(120 * Math.pow(1.13, lvl - 4));
UI.openAltar = function (altar) {
  const P = G.player;
  const lit = World.altars.filter(a => G.litAltars.has(a.id));
  const statRows = [['vit', 'Живучість', 'здоров’я'], ['end', 'Витривалість', 'сили для бою'], ['str', 'Сила', 'шкода клинком'], ['int', 'Інтелект', 'шкода й запас мани']];
  const cost = UI.levelCost(P.level);
  const shardCost = P.weaponLvl + 1;
  UI.open(`<h2>${escapeHTML(altar.name)}</h2><div class="sub">Руни відновили тебе. Вороги знову піднялися.</div>
    <div class="cost">Попіл: ${fmtNum(P.ash)} · наступний рівень: ${fmtNum(cost)}</div>
    ${statRows.map(([k, n, d]) => `<div class="stat"><b>${n} <span>· ${d}</span></b><span>${P.stats[k]}</span><button data-s="${k}" ${P.ash < cost ? 'disabled' : ''} aria-label="Підвищити ${n}">+</button></div>`).join('')}
    <button class="btn" id="aUp" ${P.shards < shardCost || P.weaponLvl >= 5 ? 'disabled' : ''}>Загартувати зброю до +${Math.min(5, P.weaponLvl + 1)} <small>${P.weaponLvl >= 5 ? 'межа' : `уламків: ${P.shards}/${shardCost}`}</small></button>
    <div class="row"><button class="btn" id="aWeave">Рунічне плетіння <small>чари</small></button><button class="btn" id="aGear">Журнал <small>спорядження</small></button>${altar.id === 'a5' ? '<button class="btn" id="aForge">Кузня Гната</button>' : ''}</div>
    <div class="sub" style="margin:14px 0 4px">Мандрувати до вівтаря</div>
    <div class="row">${lit.map(a => `<button class="btn" data-t="${a.id}" ${a.id === altar.id ? 'disabled' : ''}>${escapeHTML(a.name.replace('Вівтар ', ''))}</button>`).join('')}</div>
    <button class="btn" id="aLeave" style="margin-top:10px">Піднятися</button>`, (el) => {
    el.querySelectorAll('[data-s]').forEach(b => b.onclick = () => {
      if (P.ash < cost) return;
      P.ash -= cost; P.stats[b.dataset.s]++; P.recalc(); P.fullRestore(); SFX.levelUp(); G.save(); UI.openAltar(altar);
    });
    el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { SFX.ui(); G.travel(b.dataset.t); });
    on('aUp', () => { P.shards -= shardCost; P.weaponLvl++; P.recalc(); SFX.levelUp(); FX.sparks(P.x, P.y + 1, P.z, 40); G.save(); UI.openAltar(altar); });
    on('aLeave', () => { UI.close(); G.leaveAltar(); });
    on('aWeave', () => UI.openWeave(() => UI.openAltar(altar)));
    on('aGear', () => UI.openJournal('gear', () => UI.openAltar(altar)));
    on('aForge', () => UI.openForge(() => UI.openAltar(altar)));
  });
};

UI.openComposer = function () {
  G.paused = true;
  const can = NET.canWrite();
  UI.open(`<h2>Напис на землі</h2><div class="sub">${can ? 'Інші мандрівники побачать його на цьому місці.' : 'Зараз немає з’єднання зі світом інших: напис побачиш лише ти.'}</div>
    <div class="msgpick"><select id="mT">${MSG_TEMPLATES.map((t, i) => `<option value="${i}">${t}</option>`).join('')}</select>
    <select id="mW">${MSG_WORDS.map((w, i) => `<option value="${i}">${w}</option>`).join('')}</select></div>
    <div class="preview" id="mPrev"></div><div class="err" id="mErr"></div>
    <div class="row"><button class="btn" id="mOk">Залишити напис</button><button class="btn" id="mNo">Скасувати</button></div>`, () => {
    const upd = () => { $('mPrev').textContent = MSG_TEMPLATES[$('mT').value].replace('___', MSG_WORDS[$('mW').value]); };
    $('mT').onchange = upd; $('mW').onchange = upd; upd();
    on('mOk', async () => {
      const ok = await G.writeNote(+$('mT').value, +$('mW').value);
      if (ok === true) { UI.close(); G.paused = false; UI.toast('Напис залишено'); }
      else $('mErr').textContent = ok || 'Не вдалося залишити напис';
    });
    on('mNo', () => { UI.close(); G.paused = false; });
  });
};

UI.openVictory = function () {
  const P = G.player;
  VO.play('end', { ch: 'end' });
  UI.open(`<h2>Світанок</h2><div class="sub">${VO.text('end')}</div>
    <div class="cost">Рівень ${P.level} · ворогів повалено: ${G.kills || 0} · смертей: ${G.deaths || 0}</div>
    <button class="btn" id="vNg">Новий цикл <small>вороги сильніші</small></button>
    <button class="btn" id="vStay">Лишитися у світі</button>`, () => {
    on('vNg', () => { UI.close(); G.newCycle(); });
    on('vStay', () => { UI.close(); G.paused = false; });
  });
};

// replay the prologue from inside the game, then return to where we were
UI.watchIntro = function (back) { UI.close(); G.paused = true; Intro.play(() => { if (back) back(); else G.paused = false; }); };
