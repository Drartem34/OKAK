'use strict';
// ============================================================
//  ASHGLYPH — voice-over for the main story.
//  Recorded lines live in audio/vo/<id>.mp3 (made with ElevenLabs by tools/voiceover.mjs),
//  listed with their durations in js/vo-index.js. A line without a recording falls back to
//  the device's own Ukrainian voice (Web Speech), and to subtitles alone if there is none.
// ============================================================

// voice ids are ElevenLabs premade voices; `play.rate` < 1 drops the pitch of monsters at playback,
// `sys` tunes the fallback system voice
const VO_CAST = {
  narrator: { name: 'Оповідач', voice: 'JBFqnCBsd6RMkjVDRZzb', settings: { stability: .55, similarity_boost: .8, style: .3, speed: .9 }, sys: { rate: .9, pitch: .75 } },
  ileana: { name: 'Ілеана', voice: 'pFZP5JQG7iQjIQuC4Bku', settings: { stability: .45, similarity_boost: .8, style: .4, speed: .92 }, sys: { rate: .92, pitch: 1.05 } },
  warden: { name: 'Безликий Страж', voice: 'pqHfZKP75CvOlQylNhV4', settings: { stability: .6, similarity_boost: .75, style: .2, speed: .86 }, play: { rate: .86 }, sys: { rate: .8, pitch: .3 } },
  sister: { name: 'Сестра Кістяниця', voice: 'XB0fDUnXU5powFXDhCwa', settings: { stability: .35, similarity_boost: .8, style: .55, speed: .9 }, sys: { rate: .95, pitch: 1.25 } },
  karon: { name: 'Аш’Карон', voice: 'nPczCjzI2devNBz1zQrb', settings: { stability: .5, similarity_boost: .7, style: .45, speed: .82 }, play: { rate: .74 }, sys: { rate: .72, pitch: .1 } },
};

// every voiced line; `text` must match what the game shows, character for character
const VO_LINES = [
  // prologue (js/intro.js)
  { id: 'p1', who: 'narrator', text: 'Колись над Королівством Рун світив місяць. Руноносці несли вогонь від вівтаря до вівтаря, і ніч була тихою, як колискова.' },
  { id: 'p2', who: 'narrator', text: 'Та Культ Ока молився тому, хто живе по той бік неба. Вони вирізали собі очі й клали на вівтар, щоб він нарешті подивився. І він подивився.' },
  { id: 'p3', who: 'narrator', text: 'З того погляду народився Аш’Карон, Пожирач. Він не ревів. Він їв. Спершу згасли зорі біля краю неба. Потім — пів місяця, наче хтось відкусив хліб.' },
  { id: 'p4', who: 'narrator', text: 'Безликий Страж зняв своє обличчя, як шолом, і віддав його печаті. Рунічна Завіса замкнула Пожирача в Кратері. Але печать стара. А він — голодний.' },
  { id: 'p5', who: 'narrator', text: 'Попіл укрив луки й села. Ткачі пішли до Сестри Кістяниці по ліки — і повернулися не зовсім собою. Тепер мертві стоять під вікнами й не стукають.' },
  { id: 'p6', who: 'narrator', text: 'Кожен вівтар — серце Руноносця, що згас. Вони гасли один за одним. Коли згасне останній — ніхто вже не прокинеться…' },
  { id: 'p7', who: 'narrator', text: '…окрім того, кого руни виберуть самі. Прокинься, Пробуджений. Місяць чекає.' },
  // Ileana, the blind seer (js/rpg.js)
  { id: 'il_first', who: 'ileana', text: 'Ти прокинувся. Я чула, як руни зашепотіли твоє ім’я... хоч імені в тебе вже немає. Сядь поруч, Пробуджений. І ще одне, поки не забула: не вір тому, що не тікає.' },
  { id: 'il_who', who: 'ileana', text: 'Ілеана. Колись я читала зорі для короля. Потім подивилася просто на Пожирача — і зорі згасли разом з очима. Тепер я бачу тільки руни. І тебе: ти світишся, як недогарок.' },
  { id: 'il_world', who: 'ileana', text: 'Культ Ока відчинив двері тому, хто живе за небом. Через двері пролізла паща — Аш’Карон. Він з’їв місяць. Безликий Страж віддав печаті своє обличчя, щоб зачинити Завісу. Печать тримає Пожирача в Кратері... але печать стара, а він голодний.' },
  { id: 'il_dead', who: 'ileana', text: 'Сестра Кістяниця, цілителька з Попелища, вирішила, що смерть — це хвороба. Вона «лікує» мертвих на Кістяному Пагорбі. Її пацієнти досі ходять. Вогонь, важкий удар або добивання — тільки так кістяк не збереться знову.' },
  { id: 'il_todo', who: 'ileana', text: 'Запалюй вівтарі — кожен вогонь тримає тебе в цьому світі. Йди через Багряний Ліс до Руїн Храму. Зламай Стража — і печать спаде. А тоді спустися в Кратер. Хтось має закінчити те, що почав місяць.' },
  { id: 'il_chron', who: 'ileana', text: 'Мою Хроніку розірвав вітер. Три сторінки: одна біля Чорного Дзеркала, одна в Багряному Лісі, одна в Руїнах. Знайди їх — і я віддам тобі те, що лишилося від місяця.' },
  { id: 'il_chron_done', who: 'ileana', text: 'Так... я чую їх. Мій почерк, мої страхи. Тримай — це остання сльоза місяця. Я берегла її для того, хто дочитає Хроніку до кінця. Ти ж дочитаєш, правда?' },
  { id: 'il_g1', who: 'ileana', text: 'Руни на тобі ще теплі. Добре.' },
  { id: 'il_g2', who: 'ileana', text: 'Вітер сьогодні пахне кістками. Будь обережний.' },
  { id: 'il_g3', who: 'ileana', text: 'Ти повернувся. Я знала по кроках: живі ступають важче.' },
  // the bosses (js/main.js)
  { id: 'warden_wake', who: 'warden', text: 'Стій. Печать не відчиняють. Її тримають — обличчям, кров’ю, вічністю. Іди геть, недогарку.' },
  { id: 'warden_p2', who: 'warden', text: 'Я віддав обличчя. Віддам і тебе.' },
  { id: 'warden_die', who: 'warden', text: 'Нарешті... я можу не дивитися.' },
  { id: 'necro_wake', who: 'sister', text: 'Ще один хворий... Не бійся, дитино. Кістки слухняні: вони пам’ятають, як стояти.' },
  { id: 'necro_p2', who: 'sister', text: 'Встаньте, мої любі! Час приймати ліки.' },
  { id: 'necro_die', who: 'sister', text: 'Шкода... вони так і не згадали, як любити.' },
  { id: 'karon_wake', who: 'karon', text: 'Іскра. Маленька тепла іскра. Я з’їв місяць — з’їм і тебе.' },
  { id: 'karon_p2', who: 'karon', text: 'ГОЛОДНО!' },
  { id: 'karon_die', who: 'karon', text: 'Так... темно... і так... голодно...' },
  // the dawn (js/ui.js)
  { id: 'end', who: 'narrator', text: 'Аш’Карон згас, і мертвий місяць нарешті відпустив небо. Руни знову світять. Але попіл пам’ятає кожного, хто впав. І коли вогні згаснуть знову, руни знову когось розбудять.' },
];

const VO = { vol: 1, on: true, cur: null, utt: null, sysVoice: null, duckN: 0 };
VO.byId = new Map(VO_LINES.map(l => [l.id, l]));
VO.byText = new Map(VO_LINES.map(l => [l.text, l]));
VO.index = () => window.VO_INDEX || {};
VO.has = (id) => !!VO.index()[id];
VO.dur = (id) => (VO.index()[id] || {}).dur || 0;
VO.text = (id) => (VO.byId.get(id) || {}).text || '';

// the device's own Ukrainian voice, if it has one
VO.pickSys = function () {
  if (!('speechSynthesis' in window)) return;
  const vs = speechSynthesis.getVoices() || [];
  VO.sysVoice = vs.find(v => /^uk/i.test(v.lang) && /natural|neural|online/i.test(v.name)) || vs.find(v => /^uk/i.test(v.lang)) || null;
};
if ('speechSynthesis' in window) { VO.pickSys(); speechSynthesis.addEventListener?.('voiceschanged', VO.pickSys); }

VO.duck = function (on) {
  if (!SFX.ctx || !SFX.music) return;
  VO.duckN = Math.max(0, VO.duckN + (on ? 1 : -1));
  const t = SFX.ctx.currentTime;
  SFX.music.gain.cancelScheduledValues(t);
  SFX.music.gain.setTargetAtTime(SFX.musicVol * (VO.duckN ? .4 : 1), t, .25);
};

// play a line: id or line object. o.ch tags the channel ('dlg' lines stop when the dialogue closes),
// o.duck=false leaves the music alone (the prologue has its own score), o.sub shows a caption.
VO.play = function (idOrLine, o = {}) {
  const L = typeof idOrLine === 'string' ? VO.byId.get(idOrLine) : idOrLine;
  if (!L) return false;
  VO.stop();
  if (o.sub) VO.caption(L, o.subDur || VO.dur(L.id) || Math.max(2.5, L.text.length / 13));
  if (!VO.on || VO.vol <= 0) return false;
  const cast = VO_CAST[L.who] || VO_CAST.narrator, ch = o.ch || 'main', duck = o.duck !== false;
  if (VO.has(L.id)) {
    const a = new Audio('audio/vo/' + L.id + '.mp3');
    a.volume = clamp(SFX.vol * VO.vol, 0, 1);
    if (cast.play?.rate) { a.preservesPitch = false; a.mozPreservesPitch = false; a.webkitPreservesPitch = false; a.playbackRate = cast.play.rate; }
    const h = VO.cur = { a, ch, duck, id: L.id };
    if (duck) VO.duck(true);
    a.onended = () => { if (VO.cur === h) VO.stop(); };
    a.play().catch(() => { if (VO.cur === h) VO.stop(); });
    return true;
  }
  if (VO.sysVoice && 'speechSynthesis' in window) {
    const u = new SpeechSynthesisUtterance(L.text.replace(/[«»—…]/g, m => m === '—' ? ',' : m === '…' ? '...' : ''));
    u.voice = VO.sysVoice; u.lang = VO.sysVoice.lang; u.rate = cast.sys.rate; u.pitch = cast.sys.pitch; u.volume = clamp(SFX.vol * VO.vol, 0, 1);
    const h = VO.cur = { u, ch, duck, id: L.id };
    if (duck) VO.duck(true);
    u.onend = u.onerror = () => { if (VO.cur === h) VO.stop(); };
    speechSynthesis.cancel(); speechSynthesis.speak(u);
    return true;
  }
  return false;
};
VO.say = function (text, o) { const L = VO.byText.get(text); return L ? VO.play(L, o) : false; };
VO.stop = function (ch) {
  const h = VO.cur; if (!h || (ch && h.ch !== ch)) return;
  VO.cur = null;
  if (h.a) { h.a.onended = null; h.a.pause(); }
  if (h.u && 'speechSynthesis' in window) speechSynthesis.cancel();
  if (h.duck) VO.duck(false);
};
// a caption for lines spoken outside a dialogue box (bosses, the dawn)
VO.caption = function (L, dur) {
  const el = $('voSub'); if (!el) return;
  const cast = VO_CAST[L.who] || VO_CAST.narrator;
  el.innerHTML = `<b>${cast.name}</b>${escapeHTML(L.text)}`;
  el.classList.add('on'); clearTimeout(VO.capT);
  VO.capT = setTimeout(() => el.classList.remove('on'), (dur + .9) * 1000);
};
