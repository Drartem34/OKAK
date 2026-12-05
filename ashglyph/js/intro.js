'use strict';
// ============================================================
//  ASHGLYPH — prologue film. Seven scenes drawn as glyphs on a
//  2D canvas, narrated in subtitles, scored with WebAudio.
//  Fully deterministic in t, so the same code can be exported
//  frame by frame to a video file.
// ============================================================
(() => {
  const RAMP = ' .·:;=+*x#%@';
  const RUNES = 'ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒᛖᛗᛚᛜᛞᛟ';
  const TAU = Math.PI * 2;
  const O = { r: 0, g: 0, b: 0, ch: null };
  const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const fr = (x) => x - Math.floor(x);
  const seg = (px, py, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, h = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy), 0, 1); return Math.hypot(px - ax - dx * h, py - ay - dy * h); };
  const set = (r, g, b, ch = null) => { O.r = r; O.g = g; O.b = b; O.ch = ch; };
  const add = (r, g, b, k) => { O.r += r * k; O.g += g * k; O.b += b * k; };
  const bump = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));

  // twinkling stars, tied to grid cells so they stay crisp
  function stars(c, r, t, dens = .018) {
    const h = hash2(c * 3 + 7, r * 5 + 11);
    if (h < 1 - dens) return;
    const b = (h - (1 - dens)) / dens, tw = .55 + .45 * Math.sin(t * (1.3 + b * 3) + h * 90);
    add(.78, .84, 1, tw * (.45 + .6 * b)); O.ch = b > .8 ? '+' : b > .45 ? '*' : '·';
  }
  // drifting ash or embers (dir -1 falls, +1 rises)
  function flakes(x, y, t, dir, dens, col, k) {
    for (let l = 0; l < 2; l++) {
      const sp = .25 + l * .2, fx = x * (11 + l * 6) + Math.sin(y * 2.3 + l * 4 + t * .4) * 1.3 + t * (.6 + l * .4), fy = y * (7 + l * 4) - dir * t * sp * (7 + l * 4);
      const ix = Math.floor(fx), iy = Math.floor(fy), h = hash2(ix + l * 97, iy - l * 31);
      if (h > 1 - dens) { const dx = fr(fx) - .5, dy = fr(fy) - .5; if (dx * dx + dy * dy < .045) { add(col[0], col[1], col[2], k * (.6 + .4 * h)); O.ch = l ? '·' : (dir > 0 ? '°' : ','); } }
    }
  }
  function hood(x, y, cx, base, h, w) { // a robed silhouette: returns 0 outside, else edge distance
    const v = y - base; if (v < 0 || v > h) return 0;
    const half = w * (1 - v / (h * 1.12)) + w * .18 + (v > h * .78 ? -w * .25 * (v - h * .78) / (h * .22) : 0);
    const e = half - Math.abs(x - cx); return e > 0 ? e + 1e-4 : 0;
  }

  // ---------------- scenes ----------------
  const SCENES = [
    { d: 12.5, text: 'Колись над Королівством Рун світив місяць. Руноносці несли вогонь від вівтаря до вівтаря, і ніч була тихою, як колискова.',
      f(x, y, t, k, c, r) {
        const A = Intro.A, xl = x + t * .018;
        const sk = sm(-.5, 1, y);
        set(.03 + .04 * (1 - sk), .035 + .045 * (1 - sk), .1 + .07 * (1 - sk));
        const cl = fbm(x * 1.2 + t * .035, y * 3.4, 3); if (cl > .56) add(.13, .14, .24, (cl - .56) * 1.1);
        stars(c, r, t);
        const mx = A * .45, my = .5, R = .25, d = Math.hypot(x - mx, y - my);
        if (d < R) { const cr = fbm((x - mx) * 9 + 4, (y - my) * 9, 3), sh = .65 + .35 * Math.sqrt(1 - (d / R) ** 2), v = sh * (.72 + .45 * cr); set(.96 * v, .93 * v, .8 * v); }
        else add(.38, .44, .7, Math.exp(-(d - R) * 7) * .45);
        const hz = -.42 + .09 * fbm(xl * 1.1 + 3, 1.7, 3) - .04 * Math.abs(Math.sin(xl * .8));
        // castle on the hill
        const cx0 = -A * .5;
        const towers = [[-.32, .045, .02], [-.16, .06, .2], [0, .05, .06], [.17, .07, .14], [.32, .045, -.02]];
        let inC = false, win = false;
        if (Math.abs(xl - cx0) < .36 && y < -.14 + (fr(xl * 28) < .5 ? .025 : 0) && y > hz - .1) inC = true;
        for (const [ox, w, top] of towers) {
          const tx = cx0 + ox, dx = Math.abs(xl - tx);
          if (dx < w && y < top && y > hz - .1) { inC = true; if (y < top - .04 && y > -.3 && hash2(Math.floor(xl * 70), Math.floor(y * 30)) > .72) win = true; }
          const rh = w * 1.25 * 2.1;
          if (dx < w * 1.25 && y >= top && y < top + (w * 1.25 - dx) * 2.1) inC = true;
          const by = top + rh + .03, bd = Math.hypot((xl - tx) * 1.3, y - by - .01 * Math.sin(t * 9 + ox * 20));
          if (bd < .022) set(1, .78, .35, '*'); else add(1, .5, .15, Math.exp(-bd * 22) * .55);
        }
        if (inC) { set(.012, .012, .03); if (win) set(1 * (.75 + .25 * Math.sin(t * 3 + c)), .62, .25, '•'); }
        else if (y < hz) { // meadow
          const g = fbm(xl * 4, y * 9, 3); set(.05 + .06 * g, .14 + .12 * g, .09 + .05 * g, hash2(c, r) > .5 ? ',' : '"');
          add(.35, .4, .6, Math.exp(-Math.abs(y - hz) * 12) * .12);
        }
        // torch procession of the rune-bearers
        for (let i = 0; i < 5; i++) {
          const px = -A + fr(t * .028 + i * .21) * 2 * A, pxl = px + t * .018;
          const py = -.42 + .09 * fbm(pxl * 1.1 + 3, 1.7, 3) - .04 * Math.abs(Math.sin(pxl * .8)) + .035, dd = Math.hypot((x - px) * 1.4, y - py);
          if (dd < .016) set(1, .75, .35, '°'); else if (dd < .12) add(1, .55, .2, Math.exp(-dd * 30) * .5);
        }
      } },
    { d: 13, lift: .06, text: 'Та Культ Ока молився тому, хто живе по той бік неба. Вони вирізали собі очі й клали на вівтар, щоб він нарешті подивився. І він подивився.',
      f(x, y, t, k, c, r) {
        const A = Intro.A, ey = .34, open = sm(.12, .55, k) * (1 - .12 * Math.max(0, Math.sin(t * 1.1)));
        const ang = Math.atan2(y - ey, x), rad = Math.hypot(x, y - ey);
        const sw = fbm(ang * 1.6 + rad * 3 - t * .18, rad * 4 + t * .05, 3);
        set(.06 + .14 * sw * sw, .006 + .01 * sw, .02 + .03 * sw);
        const ew = .95, dx = x / ew, lid = .4 * open * Math.max(0, 1 - dx * dx);
        if (Math.abs(dx) < 1 && Math.abs(y - ey) < lid) {
          const vein = fbm(x * 13, y * 13, 3), sh = .5 + .25 * fbm(x * 4, y * 6, 2); set(.8 * sh, .68 * sh, .6 * sh); if (vein > .6) set(.75, .1, .07, '~');
          const ir = Math.hypot(x, y - ey);
          if (ir < .21) { const a = Math.atan2(y - ey, x), st = fbm(a * 5, ir * 22, 2); set(.95 * (.6 + .5 * st), .2 * (.5 + .6 * st), .05); if (ir > .19) set(.25, .02, .02); }
          if (Math.abs(x) < .022 + .03 * open && Math.abs(y - ey) < .185 * Math.sqrt(Math.max(0, 1 - (x / (.05 + .03 * open)) ** 2))) set(0, 0, 0);
          const e = Math.abs(y - ey) / lid; if (e > .82) { O.r *= .45; O.g *= .25; O.b *= .25; }
        } else if (Math.abs(dx) < 1.03 && Math.abs(Math.abs(y - ey) - lid) < .022) set(.6, .07, .05, '=');
        add(.9, .14, .08, Math.exp(-Math.hypot(x * .7, (y - ey) * 1.6) * 3.2) * .32 * open);
        const gy = -.5 + .025 * Math.sin(x * 2.2);
        if (y < gy) set(.07 + .04 * fbm(x * 6, y * 8, 2), .012, .02, hash2(c, r) > .6 ? '.' : null);
        // altar & candles
        if (Math.abs(x) < .14 && y < -.38 && y > gy - .02) { const s = fbm(x * 20, y * 20, 2); set(.24 * (.7 + .5 * s), .19 * (.7 + .5 * s), .2 * (.7 + .5 * s), '#'); }
        for (const cx of [-.09, 0, .09]) { const fd = Math.hypot((x - cx) * 1.6, y + .35 - .008 * Math.sin(t * 13 + cx * 50)); if (fd < .014) set(1, .78, .4, '¡'); else add(1, .45, .15, Math.exp(-fd * 28) * .4); }
        // the kneeling cult in a ring
        const sA = Math.min(A, 1.8) / 1.8;
        [-1.2, -.82, -.44, .44, .82, 1.2].forEach((ox, i) => {
          const cx = ox * sA + .008 * Math.sin(t * 1.4 + i), base = -.55 - .02 * Math.abs(ox);
          const e = hood(x, y, cx, base, .34, .085);
          if (e) {
            set(.035, .008, .012, e < .014 ? (x < cx ? '/' : '\\') : null);
            if (e < .016 && (x - cx) * -Math.sign(ox) > 0) set(.75, .12, .06, x < cx ? '/' : '\\');
            const eyY = base + .25, s = Math.hypot((x - cx) * 1.4, y - eyY);
            if (s < .013) set(1, .15, .08, '•');
            if (Math.abs(x - cx) < .006 && y < eyY && y > eyY - .06 * sm(.2, .8, k)) set(.75, .05, .04, '|');
          }
        });
        // the god looks down: a beam onto the altar
        const bk = sm(.74, .82, k);
        if (bk > 0 && y > -.38 && y < ey - .1) { const w = (.012 + .035 * bk) * (1 + .3 * Math.sin(y * 30 - t * 20)); if (Math.abs(x) < w) set(1, .55 * bk + .2, .4 * bk + .1, '|'); else add(1, .2, .1, Math.exp(-Math.abs(x) * 14) * .35 * bk); }
        add(1, .5, .4, bump(k, .78, .02) * .6);
      } },
    { d: 13.5, text: 'З того погляду народився Аш’Карон, Пожирач. Він не ревів. Він їв. Спершу згасли зорі біля краю неба. Потім — пів місяця, наче хтось відкусив хліб.',
      f(x, y, t, k, c, r) {
        const A = Intro.A;
        const BITES = [[.36, 0], [.55, .5], [.74, -.45]];
        let shake = 0; for (const [kb] of BITES) shake += bump(k, kb + .01, .015);
        x += Math.sin(t * 61) * .012 * shake; y += Math.cos(t * 53) * .012 * shake;
        set(.012, .006, .025);
        const cut = A * (1 - 1.7 * sm(.05, .9, k));
        if (x < cut) stars(c, r, t, .022);
        const mx = -.18, my = .2, R = .33, d = Math.hypot(x - mx, y - my);
        let inMoon = d < R, rim = 9;
        for (const [kb, a] of BITES) if (k > kb) { const bx = mx + Math.cos(a) * R, bz = my + Math.sin(a) * R, bd = Math.hypot(x - bx, y - bz); if (bd < .17) inMoon = false; else rim = Math.min(rim, bd - .17); }
        if (inMoon) { const cr = fbm((x - mx) * 7 + 2, (y - my) * 7, 3), sh = .6 + .4 * Math.sqrt(Math.max(0, 1 - (d / R) ** 2)), v = sh * (.7 + .45 * cr); set(.94 * v, .9 * v, .78 * v); if (rim < .02) set(.85, .15, .08, '%'); }
        else add(.35, .4, .65, Math.exp(-Math.max(0, d - R) * 6) * .3 * (1 - .5 * k));
        // the maw: approaches, lunges at each bite, retreats
        let tx = A * 1.6, ty = .2;
        const app = sm(.06, .3, k);
        let tgt = 0; for (let i = 0; i < 3; i++) if (k > BITES[i][0] - .14) tgt = i;
        const [kb, a] = BITES[tgt];
        const bx = mx + Math.cos(a) * R + .5, by = my + Math.sin(a) * R;
        tx = lerp(A * 1.6, bx + .12, app); ty = lerp(.2, by, app);
        const lunge = sm(kb - .06, kb, k) * (1 - sm(kb + .02, kb + .09, k));
        tx -= lunge * .12;
        let o = .42; o += .5 * sm(kb - .12, kb - .04, k) * (1 - sm(kb - .03, kb, k)); if (k > kb && k < kb + .05) o = .08;
        const u = x - tx, v = y - ty;
        const head = (u / .78) ** 2 + (v / .5) ** 2;
        if (head < 1 && u > -.62) {
          const sc = fbm(x * 10, y * 10, 2); set(.16 + .12 * sc, .05 + .03 * sc, .2 + .12 * sc, sc > .6 ? '^' : null);
          if (head > .86) set(.5, .14, .55, '~');
          const mu = (u + .62) / .5; // mouth: open wedge at the front
          if (mu > 0 && mu < 1) {
            const gap = o * .3 * (1 - mu * .85);
            const tw = .055, tf = fr(u / tw), tooth = .07 * (1 - Math.abs(tf - .5) * 2) * (1 - mu * .4);
            if (Math.abs(v) < gap) { set(.42 + .2 * fbm(x * 6 + t, y * 6, 2), .03, .02); if (Math.abs(v) > gap - tooth) set(.9, .86, .74, v > 0 ? 'V' : 'Λ'); }
          }
          for (const [ex, eyy] of [[-.12, .26], [.16, .3]]) { const ed = Math.hypot((u - ex) / 2.4, v - eyy); if (ed < .024) set(1, .3, .12, '◆'); else add(1, .1, .05, Math.exp(-ed * 26) * .6); }
        }
        add(1, .9, .85, shake * .45);
        // falling crumbs of moonlight
        if (k > .37) flakes(x - mx - .2, y, t, -1, .05 * sm(.37, .5, k), [.9, .88, .75], .5);
      } },
    { d: 13.5, lift: .16, text: 'Безликий Страж зняв своє обличчя, як шолом, і віддав його печаті. Рунічна Завіса замкнула Пожирача в Кратері. Але печать стара. А він — голодний.',
      f(x, y, t, k, c, r) {
        const A = Intro.A;
        const fog = fbm(x * 2 + t * .06, y * 3, 3);
        set(.02 + .03 * fog, .03 + .035 * fog, .055 + .05 * fog);
        flakes(x, y, t, 1, .02, [.4, .7, 1], .35);
        // crater & seal
        const ex = Math.min(1.05, A * .62), ey = .2, cy = -.62;
        const rho = Math.hypot(x / ex, (y - cy) / ey), ang = Math.atan2((y - cy) / ey, x / ex);
        const cov = sm(.3, .76, k) * 1.02;
        if (rho < 1) {
          if (rho > 1 - cov) { const web = (fr(ang * 12 / TAU) < .08 || fr(rho * 7 - t * .4) < .1) ? 1 : .25; set(.15 + .2 * web, .45 + .35 * web, .7 + .3 * web, web > .5 ? '+' : ':'); }
          else { const h = fbm(x * 5 + t * .3, y * 9, 3); set(.55 * h + .25, .08 + .1 * h, .04, h > .6 ? '%' : null); }
        } else add(.3, .7, 1, Math.exp(-(rho - 1) * 9) * .3 * (.3 + cov));
        if (Math.abs(rho - 1) < .085) { const i = Math.floor(fr(ang / TAU + t * .02) * 54) % RUNES.length; set(.55 + .45 * cov, .82, 1, RUNES[i]); }
        add(1, .3, .1, (1 - cov) * Math.exp(-rho * 2) * .25 * (rho < 1.3));
        // the Warden
        const by = -.38, gx = 0;
        let fig = false, face = false;
        const hx = (x - gx) / .085, hy = (y - .53) / .105;
        if (hx * hx + hy * hy < 1) { fig = true; if ((x - gx) ** 2 / .058 ** 2 + (y - .51) ** 2 / .075 ** 2 < 1) face = true; }
        if (Math.abs(x - gx) < .032 && y > .38 && y < .46) fig = true;
        if (y > .04 && y < .42 && Math.abs(x - gx) < .1 + .12 * (y - .04) / .38) fig = true;
        for (const s of [-1, 1]) if (Math.hypot(x - gx - s * .2, y - .39) < .072) fig = true;
        if (y > by && y < .4 && Math.abs(x - gx) < .19 + .2 * (.4 - y) / .78) fig = true;
        if (seg(x, y, gx - .2, .38, gx - .27, .04) < .045) fig = true;
        const mk = sm(.28, .7, k), mx = lerp(gx + .5, 0, mk), my = lerp(.46, cy, mk) + Math.sin(mk * Math.PI) * .25;
        if (seg(x, y, gx + .2, .38, gx + .43 - mk * .12, .44 - mk * .2) < .043) fig = true;
        if (fig) {
          const pl = fbm(x * 18, y * 18, 2), rimL = sm(.1, -.38, y) * .5;
          set(.12 + .12 * pl, .12 + .12 * pl, .15 + .14 * pl, pl > .6 ? '#' : null);
          add(.3, .75, 1, rimL);
          if (face) set(0, 0, 0, null);
        } else if (Math.abs(Math.hypot(hx, hy) - 1) < .12) add(.3, .7, 1, .25);
        // the face, carried down into the seal
        if (k < .74) {
          const md = (x - mx) ** 2 / .06 ** 2 + (y - my) ** 2 / .078 ** 2;
          if (md < 1) { set(1, .82, .45, '@'); for (const s of [-1, 1]) if (Math.hypot((x - mx - s * .023) * 1.2, y - my - .012) < .013) set(0, 0, 0); if (Math.abs(x - mx) < .02 && Math.abs(y - my + .045) < .005) set(.1, .05, 0); }
          else add(1, .75, .35, Math.exp(-Math.sqrt(md) * 2.2) * .35);
        }
        add(.8, .95, 1, bump(k, .76, .025) * .8);
      } },
    { d: 13.5, lift: .12, text: 'Попіл укрив луки й села. Ткачі пішли до Сестри Кістяниці по ліки — і повернулися не зовсім собою. Тепер мертві стоять під вікнами й не стукають.',
      f(x, y, t, k, c, r) {
        const A = Intro.A, xl = x - t * .01;
        const hz = sm(-.3, 1, y);
        set(.1 - .05 * hz, .09 - .045 * hz, .08 - .04 * hz);
        const haze = fbm(x * 1.5 - t * .05, y * 2.5, 3); add(.12, .11, .1, haze * .25);
        // hamlet on the rise
        const gyH = -.2 + .05 * fbm(xl * 1.3, 2.2, 2);
        const houses = [[-.9, .1, .12], [-.62, .08, .1], [-.36, .11, .14], [-.05, .09, .1], [.24, .1, .13], [.55, .085, .11], [.85, .1, .12]];
        let inH = 0, win = 0, slope = 0;
        for (const [hx0, w, h] of houses) {
          const hx = hx0 * A * .85, dx = Math.abs(xl - hx);
          if (dx < w && y < gyH + h && y > gyH - .05) { inH = 1; for (const s of [-1, 1]) if (Math.abs(xl - hx - s * w * .45) < .02 && Math.abs(y - gyH - h * .55) < .025) win = .7 + .3 * Math.sin(t * 2.3 + hx * 17); if (Math.abs(xl - hx) < .022 && y < gyH + h * .5) inH = 3; }
          const ry = gyH + h + (w * 1.15 - dx) * .9;
          if (dx < w * 1.15 && y >= gyH + h && y < ry) { inH = 2; if (ry - y < .035) slope = xl < hx ? 1 : -1; }
          if (Math.abs(xl - hx + w * .3) < .016 && y > gyH + h && y < gyH + h + .1) { inH = 1; }
          if (Math.abs(xl - hx + w * .3) < .02 + (y - gyH - h - .1) * .2 && y > gyH + h + .1) { const sm1 = fbm(xl * 9, y * 6 - t * .7, 2); if (sm1 > .52) add(.3, .29, .28, (sm1 - .5) * .9); }
        }
        if (inH === 1) { const pl = fbm(xl * 30, y * 8, 2); set(.2 + .12 * pl, .17 + .1 * pl, .14 + .08 * pl, fr(xl * 36) < .18 ? '|' : null); }
        else if (inH === 2) { set(.26, .14, .09, slope > 0 ? '/' : slope < 0 ? '\\' : '='); if (!slope) { O.r *= .75; O.g *= .75; O.b *= .75; } }
        else if (inH === 3) set(.03, .02, .015);
        if (win) set(1 * win, .75 * win, .3 * win, '▪');
        if (!inH && y < gyH) set(.05, .045, .04);
        // the dead waiting under the windows
        for (const [hx0, w] of houses) for (const s of [-1, 1]) { const px = hx0 * A * .85 + s * w * .45 + s * .035; if (Math.abs(xl - px) < .007 && y > gyH - .05 && y < gyH + .03) set(.55, .55, .5, '|'); if (Math.hypot(xl - px, y - gyH - .045) < .012) set(.75, .72, .62, 'o'); }
        // the Sister and her green lantern
        const sx = A * .7, sb = -.33, e = hood(x, y, sx, sb, .2, .05);
        if (e) set(.03, .04, .03, e < .01 ? '/' : null);
        const ld = Math.hypot((x - sx + .07) * 1.3, y - sb - .1); if (ld < .015) set(.5, 1, .55, '¤'); else add(.25, .8, .35, Math.exp(-ld * 9) * .35);
        // graveyard in front
        const gy = -.5 + .04 * fbm(x * 2, 5, 2);
        if (y < gy) { const s = fbm(x * 9, y * 12, 2); set(.07 + .05 * s, .06 + .04 * s, .05 + .03 * s, hash2(c, r) > .7 ? '.' : null); }
        for (const gx0 of [-1.1, -.82, -.48, -.25, .2, .42, .78, 1.05]) {
          const gx = gx0 * A * .8, g0 = -.5 + .04 * fbm(gx * 2, 5, 2) - .02;
          if (Math.abs(x - gx) < .01 && y > g0 && y < g0 + .17) set(.42, .41, .38, '|');
          if (Math.abs(y - g0 - .12) < .011 && Math.abs(x - gx) < .05) set(.42, .41, .38, '=');
        }
        // the dead rise between the graves
        [-.66, -.05, .6].forEach((sx0, i) => {
          const rise = sm(.12 + .17 * i, .5 + .17 * i, k), px = sx0 * A * .8, g0 = -.5 + .04 * fbm(px * 2, 5, 2);
          const base = g0 - .75 + rise * .75, u = (x - px) / 1.5, v = (y - base) / 1.5;
          if (y < g0 - .01 + .015 * Math.sin(x * 40)) { if (rise > 0 && rise < 1 && Math.abs(u) < .1 && y > g0 - .06 && hash2(c, r + Math.floor(t * 8)) > .82) set(.2, .16, .12, '.'); return; }
          let bone = false;
          if ((u / .055) ** 2 + ((v - .37) / .065) ** 2 < 1) bone = true;
          if (Math.abs(u) < .03 && v > .29 && v < .32) bone = true;
          if (Math.abs(u) < .008 && v > .1 && v < .3) bone = true;
          if (v > .15 && v < .28 && Math.abs(u) < .07 - (.28 - v) * .2 && fr(v * 38) < .4) bone = true;
          const lift = .1 * Math.sin(t * 1.5 + i);
          for (const s of [-1, 1]) { if (seg(u, v, s * .06, .28, s * .15, .42 + lift) < .011) bone = true; if (seg(u, v, s * .15, .42 + lift, s * .19, .5 + lift) < .008) bone = true; }
          if (bone) set(.86, .83, .72);
          for (const s of [-1, 1]) if (Math.hypot(u - s * .022, v - .375) < .013) set(.35, 1, .5, '•');
        });
        add(.12, .3, .16, fbm(x * 3 + t * .2, y * 5, 2) * sm(-.25, -.6, y) * .5);
        flakes(x, y, t, -1, .05, [.55, .53, .5], .55);
      } },
    { d: 11.5, lift: .16, text: 'Кожен вівтар — серце Руноносця, що згас. Вони гасли один за одним. Коли згасне останній — ніхто вже не прокинеться…',
      f(x, y, t, k, c, r) {
        const A = Intro.A;
        set(.008, .01, .02);
        if (y < -.02) { const z = .35 / (-y + .02), xw = x * z; if (fr(xw * 1.6) < .035 * z || fr(z * 1.3 - t * .05) < .04) add(.06, .08, .14, Math.min(1, 1.6 / z)); }
        for (let i = 0; i < 7; i++) {
          const s = 1 - i * .085, sx = (-.88 + i * .29) * Math.min(A, 1.8) / 1.25, sy = -.5 + i * .05;
          const out = i < 6 ? .08 + i * .12 : 2, lit = 1 - sm(out - .02, out + .02, k);
          const ember = i === 6 ? .25 + .75 * (1 - sm(.55, .95, k)) : 0;
          const u = (x - sx) / s, v = (y - sy) / s;
          if (Math.abs(u) < .07 && v > -.12 && v < 0) { const st = fbm(x * 15, y * 15, 2); set(.2 * (.6 + .6 * st), .19 * (.6 + .6 * st), .21 * (.6 + .6 * st), '#'); }
          if (Math.abs(u) < .045 && v > 0 && v < .05) set(.26, .24, .25, '=');
          const fl = lit * (i === 6 ? Math.max(.25, ember) : 1), fh = .13 * fl * (1 + .12 * Math.sin(t * 13 + i * 3));
          if (fl > .02) {
            const fd = (u / (.05 * Math.max(.3, fl))) ** 2 + ((v - .05 - fh * .5) / Math.max(.01, fh * .6)) ** 2;
            if (fd < 1) { const hot = 1 - fd; set(1, .45 + .45 * hot, .12 + .4 * hot * hot, hot > .5 ? '@' : hot > .2 ? '*' : '^'); }
            add(1, .45, .12, Math.exp(-Math.hypot(u, (v - .06) * 1.4) * 9) * .45 * fl);
          } else {
            const sv = v - .05, wob = Math.sin(sv * 18 - t * 2 + i) * .02 * sv;
            if (sv > 0 && sv < .5 * sm(out, out + .12, k) && Math.abs(u - wob) < .012 + sv * .06) { const sk = fbm(u * 20, sv * 8 - t * .8, 2); if (sk > .45) add(.4, .4, .42, (sk - .45) * (1 - sv * 2)); }
          }
          add(1, 1, .9, bump(k, out, .012) * .25 * Math.exp(-Math.hypot(u, v) * 2));
        }
      } },
    { d: 15, text: '…окрім того, кого руни виберуть самі. Прокинься, Пробуджений. Місяць чекає.',
      f(x, y, t, k, c, r) {
        set(.004, .004, .008);
        const beatT = [1.2, 2.3, 3.2, 4, 4.7, 5.3, 5.85, 6.35], tl = Intro.tl;
        let beat = 0; for (const b of beatT) beat += bump(tl, b, .07);
        const grow = sm(.08, .38, k), fade = 1 - sm(.66, .74, k);
        const R0 = .03 + .02 * beat;
        const ed = Math.hypot(x, y + .02);
        if (grow < .05) { if (ed < R0) set(1, .55, .2, '*'); else add(1, .4, .12, Math.exp(-ed * 25) * (.4 + .5 * beat)); }
        const sc = .3 * grow;
        if (grow > 0 && fade > 0) {
          const d = Math.min(seg(x, y, 0, -sc, 0, sc), seg(x, y, 0, sc * .1, -sc * .65, sc), seg(x, y, 0, sc * .1, sc * .65, sc));
          const wid = .018 * grow + .006 * beat;
          if (d < wid) set(1 * fade, (.65 + .2 * beat) * fade, .35 * fade, d < wid * .5 ? '#' : '+');
          else add(.4, .8, 1, Math.exp(-d * 14) * .35 * grow * fade);
          add(1, .5, .2, Math.exp(-ed * 6) * .15 * beat * fade);
        }
        // the eyes open
        const blink = bump(k, .56, .013), op = sm(.43, .5, k) * (1 - blink * .95) * (1 - sm(.7, .76, k));
        if (op > .01) for (const s of [-1, 1]) {
          const cx = s * .34, cy = .3, dx = (x - cx) / .17, lidH = .065 * op * Math.max(0, 1 - dx * dx);
          if (Math.abs(dx) < 1 && Math.abs(y - cy) < lidH) { const ir = Math.hypot(x - cx, y - cy); set(.7, .85, 1, '@'); if (ir < .045) set(.35, .7, 1, '0'); if (ir < .017) set(0, 0, 0); }
          else if (Math.abs(dx) < 1.05 && Math.abs(Math.abs(y - cy) - lidH) < .012) set(.35, .5, .7, '-');
          add(.4, .65, 1, Math.exp(-Math.hypot(x - cx, (y - cy) * 2) * 7) * .3 * op);
        }
        // embers rising behind the title
        if (k > .7) { flakes(x, y, t, 1, .045 * sm(.7, .8, k), [1, .5, .18], .8); add(1, .35, .1, Math.exp(-Math.hypot(x, (y + .9) * 1.5) * 2.2) * .35 * sm(.7, .9, k)); }
      },
      overlay(ctx, W, H, k, t) {
        const a = sm(.72, .82, k); if (a <= 0) return;
        ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const fs = Math.round(Math.min(W * .13, H * .2));
        ctx.font = `700 ${fs}px "Cormorant SC", Georgia, serif`;
        ctx.shadowColor = 'rgba(255,120,40,.75)'; ctx.shadowBlur = fs * .35;
        ctx.fillStyle = '#f2e8d6'; ctx.fillText('ASHGLYPH', W / 2, H * .4);
        ctx.shadowBlur = fs * .12; ctx.font = `600 ${Math.round(fs * .28)}px "Cormorant SC", Georgia, serif`; ctx.fillStyle = '#d9a77a';
        ctx.fillText('Королівство Згаслих Рун', W / 2, H * .4 + fs * .62);
        ctx.restore();
      } },
  ];
  // scene timing: each scene lasts at least as long as its recorded narration (+ a breath)
  let TOTAL = 0;
  const retime = () => {
    let T0 = 0;
    SCENES.forEach((s, i) => {
      s.base = s.base || s.d;
      const id = 'p' + (i + 1), vd = typeof VO !== 'undefined' && VO.on && VO.has(id) ? VO.dur(id) : 0;
      s.vo = vd; s.d = Math.max(s.base, vd ? vd + 2.4 : 0); s.t0 = T0; T0 += s.d;
    });
    TOTAL = T0; if (window.Intro) Intro.total = TOTAL;
  };
  retime();

  const Intro = { on: false, A: 1.6, tl: 0, total: TOTAL, scenes: SCENES, retime };
  window.Intro = Intro;

  // ---------------- rendering ----------------
  const colCache = new Map();
  const css = (r, g, b) => { const k = (r << 16) | (g << 8) | b; let s = colCache.get(k); if (!s) { s = `rgb(${r * 17},${g * 17},${b * 17})`; colCache.set(k, s); } return s; };
  Intro.layout = function (cv) {
    const W = cv.width, H = cv.height;
    const fs = clamp(Math.round(H / 46), 9, 24), cw = fs * .6, ch = fs * 1.02;
    Intro.L = { W, H, fs, cw, ch, cols: Math.ceil(W / cw), rows: Math.ceil(H / ch) };
    const asp = W / H, s = Math.max(1, 1.5 / asp); Intro.zoom = s; Intro.A = asp * s;
  };
  Intro.sceneAt = function (t) { for (let i = 0; i < SCENES.length; i++) if (t < SCENES[i].t0 + SCENES[i].d) return i; return SCENES.length - 1; };
  Intro.render = function (ctx, t) {
    const L = Intro.L, { W, H, cols, rows, cw, ch, fs } = L;
    const si = Intro.sceneAt(t), S = SCENES[si], tl = t - S.t0, k = clamp(tl / S.d, 0, 1);
    Intro.tl = tl;
    const fade = sm(0, .9, tl) * (1 - sm(S.d - .9, S.d, tl)) * (si === SCENES.length - 1 ? 1 : 1);
    const flick = .95 + .05 * Math.sin(t * 31) * Math.sin(t * 7.3);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    ctx.font = `700 ${fs}px "JetBrains Mono", ui-monospace, monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const z = Intro.zoom, hH = H / 2, n = RAMP.length - 1, lift = S.lift || 0;
    for (let r = 0; r < rows; r++) {
      const py = (r + .5) * ch, y = (hH - py) / hH * z - lift;
      for (let c = 0; c < cols; c++) {
        const px = (c + .5) * cw, x = (px - W / 2) / hH * z;
        O.r = O.g = O.b = 0; O.ch = null;
        S.f(x, y, t, k, c, r);
        const vig = 1 - .38 * Math.min(1, (x * x) / (Intro.A * Intro.A) + (y + lift) * (y + lift) * .6);
        const m = fade * flick * vig;
        const lr = O.r * m, lg = O.g * m, lb = O.b * m, L0 = Math.max(lr, lg, lb);
        if (L0 < .045) continue;
        const Lc = Math.min(1, L0), g = O.ch && L0 > .1 ? O.ch : RAMP[Math.max(1, Math.min(n, Math.round(Math.pow(Lc, .85) * n)))];
        const sc = (.4 + .6 * Lc) / L0 * 15;
        ctx.fillStyle = css(Math.min(15, Math.round(lr * sc)), Math.min(15, Math.round(lg * sc)), Math.min(15, Math.round(lb * sc)));
        ctx.fillText(g, px, py);
      }
    }
    if (S.overlay) S.overlay(ctx, W, H, k, t);
    // subtitles
    const grad = ctx.createLinearGradient(0, H * .7, 0, H); grad.addColorStop(0, 'rgba(0,0,0,0)'); grad.addColorStop(1, 'rgba(0,0,0,.82)');
    ctx.fillStyle = grad; ctx.fillRect(0, H * .7, W, H * .3);
    const cps = S.vo ? Math.max(11, S.text.length / (S.vo * .96)) : 34; // typewriter keeps pace with the narrator
    const shown = Math.floor(Math.max(0, tl - (S.vo ? .6 : .7)) * cps), txt = S.text.slice(0, shown);
    if (txt) {
      const tf = Math.round(clamp(Math.min(W / 34, H / 22), 15, 30));
      ctx.font = `italic ${tf}px Georgia, "Cormorant SC", serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      const maxW = Math.min(W * .86, tf * 30), lines = []; let line = '';
      for (const w of S.text.split(' ')) { const tst = line ? line + ' ' + w : w; if (ctx.measureText(tst).width > maxW && line) { lines.push(line); line = w; } else line = tst; }
      lines.push(line);
      let left = txt.length, yy = H - tf * 1.2 - (lines.length - 1) * tf * 1.35;
      ctx.globalAlpha = 1 - sm(S.d - .7, S.d - .1, tl);
      ctx.shadowColor = '#000'; ctx.shadowBlur = 8;
      for (const ln of lines) { const part = ln.slice(0, Math.max(0, left)); left -= ln.length + 1; if (part) { ctx.fillStyle = '#e8dcc4'; ctx.fillText(part, W / 2, yy); } yy += tf * 1.35; }
      ctx.globalAlpha = 1; ctx.shadowBlur = 0;
    }
  };

  // ---------------- score ----------------
  // Builds the whole soundtrack on any AudioContext (live or offline), starting at time t0.
  Intro.score = function (C, dest, t0) {
    const out = C.createGain(); out.gain.value = .9; out.connect(dest);
    const len = Math.floor(C.sampleRate * 3.5), ir = C.createBuffer(2, len, C.sampleRate);
    let seed = 7; const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (rand() * 2 - 1) * Math.pow(1 - i / len, 2.4); }
    const rev = C.createConvolver(); rev.buffer = ir; const rg = C.createGain(); rg.gain.value = .5; rev.connect(rg); rg.connect(out);
    const bus = C.createGain(); bus.connect(out); bus.connect(rev);
    const nb = C.createBuffer(1, C.sampleRate * 2, C.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = rand() * 2 - 1;
    const env = (g, t, a, hold, r, peak) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.setValueAtTime(peak, t + a + hold); g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + r); };
    const tone = (t, f, dur, o = {}) => {
      const osc = C.createOscillator(), g = C.createGain(); osc.type = o.type || 'sine'; osc.frequency.setValueAtTime(f, t0 + t);
      if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + t + (o.glide || dur)); if (o.det) osc.detune.value = o.det;
      let node = osc; if (o.lp) { const fl = C.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.setValueAtTime(o.lp, t0 + t); if (o.lpTo) fl.frequency.exponentialRampToValueAtTime(o.lpTo, t0 + t + dur); node.connect(fl); node = fl; }
      if (o.vib) { const l = C.createOscillator(), lg = C.createGain(); l.frequency.value = o.vib; lg.gain.value = f * .006; l.connect(lg); lg.connect(osc.frequency); l.start(t0 + t); l.stop(t0 + t + dur + (o.r || .1) + (o.a || .01) + .1); }
      node.connect(g); g.connect(o.dry ? out : bus);
      env(g, t0 + t, o.a || .01, o.hold || 0, dur, o.vol || .1);
      osc.start(t0 + t); osc.stop(t0 + t + (o.a || .01) + (o.hold || 0) + dur + .1);
    };
    const noise = (t, dur, o = {}) => {
      const s = C.createBufferSource(), g = C.createGain(); s.buffer = nb; s.loop = true;
      const fl = C.createBiquadFilter(); fl.type = o.type || 'lowpass'; fl.frequency.setValueAtTime(o.f || 800, t0 + t); fl.Q.value = o.q || 1;
      if (o.to) fl.frequency.exponentialRampToValueAtTime(o.to, t0 + t + dur);
      s.connect(fl); fl.connect(g); g.connect(bus); env(g, t0 + t, o.a || .01, o.hold || 0, dur, o.vol || .1);
      s.start(t0 + t, rand() * 1.5); s.stop(t0 + t + (o.a || .01) + (o.hold || 0) + dur + .1);
    };
    const pad = (t, freqs, dur, o = {}) => { for (const f of freqs) for (const det of [-7, 6]) tone(t, f, o.r || 2.5, { type: o.type || 'sawtooth', lp: o.lp || 700, a: o.a || 2.2, hold: dur, vol: o.vol || .018, det }); };
    const S = SCENES.map(s => s.t0);
    // I. the kingdom: warm and still
    pad(S[0], [146.8, 220, 349.2], 9, { lp: 650, vol: .016 });
    noise(S[0], 3, { f: 500, type: 'bandpass', q: .7, a: 3, hold: 7, vol: .03 });
    [587.3, 698.5, 880, 784, 659.3, 587.3, 523.3, 440].forEach((f, i) => tone(S[0] + 1 + i * 1.3, f, 2.6, { vol: .05, a: .004 }));
    // II. the cult: a pulse and whispers
    pad(S[1], [110, 116.5, 164.8], 10, { lp: 420, vol: .02 });
    for (let i = 0; i < 10; i++) tone(S[1] + .8 + i * 1.15, 62, .5, { to: 34, vol: .3, a: .005, dry: true });
    for (let i = 0; i < 7; i++) noise(S[1] + 1.5 + i * 1.5 + rand() * .6, .5, { type: 'bandpass', f: 2200 + rand() * 1500, q: 6, a: .15, vol: .05 });
    tone(S[1] + 5.5, 180, 4, { type: 'triangle', to: 720, glide: 4, vol: .03, a: 1.5 });
    tone(S[1] + 10.1, 45, 2.5, { to: 28, vol: .45, a: .01, dry: true }); noise(S[1] + 10.1, 2, { f: 400, vol: .2 });
    // III. the Devourer: drone, roar, three bites
    pad(S[2], [41.2, 43.6, 61.7], 11, { lp: 260, vol: .045, a: 1.5 });
    tone(S[2] + 2.5, 190, 2.4, { type: 'sawtooth', to: 55, lp: 700, vol: .1, a: .2 }); noise(S[2] + 2.5, 2.2, { f: 900, to: 200, vol: .14, a: .2 });
    for (const kb of [.36, .55, .74]) { const tb = S[2] + kb * SCENES[2].d; noise(tb, .35, { f: 3200, to: 600, vol: .35, a: .004 }); tone(tb, 70, .6, { to: 30, vol: .45, dry: true }); noise(tb + .08, .25, { type: 'highpass', f: 2500, vol: .12, a: .004 }); tone(tb + .6, 1250, 1.8, { to: 900, vol: .02, a: .3 }); }
    // IV. the Warden: a choir and chiming runes
    for (const f of [220, 261.6, 329.6, 440]) tone(S[3] + .5, f, 3, { vol: .022, a: 2.5, hold: 8, vib: 5 + rand() });
    for (let i = 0; i < 16; i++) tone(S[3] + 1.5 + i * .62, [1318.5, 1568, 1760, 1975.5][i % 4], 1.2, { type: 'triangle', vol: .02, a: .004 });
    { const tf = S[3] + .76 * SCENES[3].d; for (const f of [220, 277.2, 329.6, 440, 554.4]) tone(tf, f, 4, { vol: .04, a: .01 }); tone(tf, 50, 2.5, { to: 30, vol: .4, dry: true }); }
    // V. ash: wind, a far bell, rattling bones
    noise(S[4], 4, { f: 700, a: 3, hold: 8, vol: .07, to: 500 });
    pad(S[4], [73.4, 110, 87.3], 10, { lp: 380, vol: .02 });
    for (let i = 0; i < 4; i++) { tone(S[4] + 1 + i * 3.2, 196, 3.5, { vol: .06, a: .004 }); tone(S[4] + 1 + i * 3.2, 392.6, 2.5, { vol: .025, a: .004 }); }
    for (let i = 0; i < 3; i++) { const tr = S[4] + (.2 + .17 * i) * SCENES[4].d; for (let j = 0; j < 6; j++) noise(tr + j * .07, .05, { type: 'bandpass', f: 2800 + rand() * 1200, q: 3, vol: .12, a: .002 }); }
    // VI. the altars go out one by one
    pad(S[5], [98, 146.8], 8, { lp: 300, vol: .02 });
    for (let i = 0; i < 6; i++) { const te = S[5] + (.08 + i * .12) * SCENES[5].d; tone(te, 95, .9, { to: 38, vol: .3, dry: true }); noise(te, .7, { type: 'bandpass', f: 1300, q: .8, vol: .07 }); }
    // VII. the awakening: a heartbeat, then the title
    for (const b of [1.2, 2.3, 3.2, 4, 4.7, 5.3, 5.85, 6.35]) { tone(S[6] + b, 58, .2, { to: 38, vol: .55, a: .004, dry: true }); tone(S[6] + b + .16, 52, .18, { to: 36, vol: .38, a: .004, dry: true }); }
    tone(S[6] + 6.4, 300, 2.2, { type: 'triangle', to: 1200, vol: .025, a: 1.2 }); noise(S[6] + 6.6, 1.2, { f: 300, to: 3000, vol: .06, a: .8 });
    { const tt = S[6] + .73 * SCENES[6].d; for (const f of [73.4, 110, 146.8, 174.6, 220, 293.7]) tone(tt, f, 5.5, { type: 'sawtooth', lp: 300, lpTo: 2400, vol: .035, a: .05, hold: .5, det: rand() * 10 - 5 }); tone(tt, 44, 3.5, { to: 30, vol: .55, dry: true }); tone(tt + .02, 880, 4, { vol: .03 }); }
    return out;
  };

  // ---------------- live playback ----------------
  Intro.play = function (onDone) {
    const el = $('intro'), cv = $('introCv');
    el.classList.remove('hide'); Intro.on = true; Intro.done = onDone;
    const fit = () => { const dpr = Math.min(2, window.devicePixelRatio || 1); cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr); Intro.layout(cv); };
    fit(); Intro.onResize = fit; window.addEventListener('resize', fit);
    SFX.init(); retime(); Intro.voSi = -1;
    if (SFX.ctx) { Intro.prevMusic = SFX.music ? SFX.music.gain.value : null; if (SFX.music) SFX.music.gain.value = 0; Intro.out = Intro.score(SFX.ctx, SFX.master || SFX.ctx.destination, SFX.ctx.currentTime + .1); Intro.startAudio = SFX.ctx.currentTime + .1; }
    Intro.start = performance.now(); Intro.lastDraw = 0;
    const ctx = cv.getContext('2d');
    const loop = (now) => {
      if (!Intro.on) return;
      const t = SFX.ctx ? Math.max(0, SFX.ctx.currentTime - Intro.startAudio) : (now - Intro.start) / 1000;
      if (now - Intro.lastDraw > 30) { Intro.lastDraw = now; Intro.render(ctx, Math.min(t, TOTAL - .001)); }
      const si = Intro.sceneAt(t);
      if (si !== Intro.voSi && t - SCENES[si].t0 > .6 && t < TOTAL - 1) { Intro.voSi = si; typeof VO !== 'undefined' && VO.play('p' + (si + 1), { duck: false, ch: 'intro' }); }
      if (t >= TOTAL) { Intro.finish(); return; }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    $('introSkip').onclick = () => Intro.finish();
  };
  Intro.finish = function () {
    if (!Intro.on) return;
    Intro.on = false;
    typeof VO !== 'undefined' && VO.stop('intro');
    window.removeEventListener('resize', Intro.onResize);
    if (Intro.out && SFX.ctx) { const g = Intro.out.gain, n = SFX.ctx.currentTime; g.cancelScheduledValues(n); g.setValueAtTime(g.value, n); g.linearRampToValueAtTime(0, n + .6); const o = Intro.out; setTimeout(() => o.disconnect(), 800); Intro.out = null; }
    if (SFX.music && Intro.prevMusic != null) SFX.music.gain.value = Intro.prevMusic;
    $('intro').classList.add('hide');
    const cb = Intro.done; Intro.done = null; cb && cb();
  };
  window.addEventListener('keydown', (e) => { if (Intro.on && (e.code === 'Escape' || e.code === 'Enter' || e.code === 'Space')) { e.preventDefault(); e.stopImmediatePropagation(); Intro.finish(); } }, true);
})();
