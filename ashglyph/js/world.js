'use strict';
// ============================================================
//  ASHGLYPH — world: terrain, regions, props, colliders
// ============================================================

const WORLD_HALF = 140;
const WATER_Y = -0.55;
const SEA_Y = -8;   // the Moonless Sea below the cliffs
const COAST = 108;     // nominal brink of the sea cliffs (rounded-square island)

const REGIONS = [
  { id: 'meadow', name: 'Луки Пробудження', sub: 'там, де згасли перші руни', x: 0, z: 88, r: 32 },
  { id: 'forest', name: 'Багряний Ліс', sub: 'дерева тут пам’ятають кров', x: -40, z: 38, r: 38 },
  { id: 'lake', name: 'Чорне Дзеркало', sub: 'озеро, що тримає відбиток мертвого місяця', x: 52, z: 22, r: 36 },
  { id: 'ruins', name: 'Руїни Храму Ока', sub: 'тут молилися тому, хто не відповідав', x: 0, z: -42, r: 34 },
  { id: 'crater', name: 'Кратер Згаслого Місяця', sub: 'лігво Пожирача', x: 0, z: -96, r: 22 },
  { id: 'village', name: 'Сіре Попелище', sub: 'село, де вікна досі світяться', x: 36, z: 88, r: 15 },
  { id: 'crypt', name: 'Кістяний Пагорб', sub: 'кладовище, де мертві не сплять', x: -64, z: 84, r: 16 },
];

// path polyline (main road)
const ROAD = [[0, 112], [0, 96], [-4, 80], [-14, 64], [-26, 50], [-30, 34], [-20, 18], [-6, 8], [0, -6], [0, -24], [0, -44], [0, -62], [0, -76]];
const ROAD2 = [[-6, 8], [14, 12], [30, 18], [34, 22]]; // to bridge
const ROAD3 = [[-1, 91], [14, 90], [27, 88], [36, 88]]; // to the hamlet
const ROAD4 = [[-14, 64], [-30, 70], [-44, 77], [-56, 82]]; // to the bone hill
const VILLAGE = { x: 36, z: 88 }, CRYPT = { x: -64, z: 84 };
const BRIDGE = { x0: 34, x1: 72, z: 22, w: 2.2 };
const LAKE = { x: 54, z: 22, rx: 20, rz: 14 };
const CRATER = { x: 0, z: -96, r: 18 };
const FOG_GATE = { x: 0, z: -76.5, w: 5 };

function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz), 0, 1);
  return dist2(px, pz, ax + dx * t, az + dz * t);
}
function roadDist(x, z) {
  let d = 1e9;
  for (const r of [ROAD, ROAD2, ROAD3, ROAD4]) for (let i = 0; i < r.length - 1; i++) d = Math.min(d, segDist(x, z, r[i][0], r[i][1], r[i + 1][0], r[i + 1][1]));
  return d;
}
function lakeVal(x, z) { const dx = (x - LAKE.x) / LAKE.rx, dz = (z - LAKE.z) / LAKE.rz; return Math.sqrt(dx * dx + dz * dz) + (fbm(x * .08, z * .08, 2) - .5) * .35; }
function onBridge(x, z) { return x > BRIDGE.x0 - 1 && x < BRIDGE.x1 + 1 && Math.abs(z - BRIDGE.z) < BRIDGE.w; }
// signed distance-ish to the brink of the sea cliffs: < 0 on the island, > 0 over the drop.
// The coastline only ever bulges outward from COAST, so nothing placed inside |x|,|z| < 102 falls into the sea.
function coastD(x, z) {
  const ax = Math.abs(x), az = Math.abs(z), K = 94;
  if (ax < 100 && az < 100 && (ax < K || az < K)) return Math.max(ax, az) - 130; // deep inland: skip the noise
  const e = (ax > K && az > K) ? K + Math.hypot(ax - K, az - K) : Math.max(ax, az);
  const R = COAST + fbm(x * .021 + 31, z * .021 - 17, 3) * 10 + 20 * Math.exp(-((x - CRATER.x) ** 2 + (z - CRATER.z) ** 2) / 900);
  return e - R;
}

// height function
function terrainH(x, z) {
  let h = (fbm(x * .025 + 3, z * .025 - 7, 4) - .5) * 7;
  h += (fbm(x * .09, z * .09, 2) - .5) * 1.2;
  // rolling hills and rocky knolls in the wilds (roads and settlements flatten them again below)
  h += Math.max(0, fbm(x * .042 - 11, z * .042 + 5, 3) - .5) * 27;
  const rd = roadDist(x, z);
  h = lerp(h * .25, h, smooth(2, 9, rd));
  // ruins plateau
  const dr = dist2(x, z, 0, -42);
  h = lerp(.8, h, smooth(22, 34, dr));
  // meadow
  const dm = dist2(x, z, 0, 88);
  h = lerp(h * .4 + .2, h, smooth(14, 30, dm));
  // hamlet flat & bone-hill mound
  h = lerp(.5, h, smooth(12, 20, dist2(x, z, VILLAGE.x, VILLAGE.z)));
  h = lerp(2.3, h, smooth(13, 19, dist2(x, z, CRYPT.x, CRYPT.z)));
  // lake basin
  const lv = lakeVal(x, z);
  if (lv < 1.6) h = lerp(-2.2, h, smooth(.75, 1.6, lv));
  // crater: bowl with rim
  const dc = dist2(x, z, CRATER.x, CRATER.z);
  if (dc < 34) {
    const rim = Math.exp(-((dc - 21) ** 2) / 14) * 6;
    const gap = z > CRATER.z + 8 ? smooth(3.5, 8, Math.abs(x)) : 1; // entry gap to the south
    h = lerp(-.6, h, smooth(CRATER.r - 1, CRATER.r + 4, dc)) + rim * gap;
  }
  // headlands rise toward the brink, then the sea cliffs drop into the Moonless Sea
  const cd = coastD(x, z);
  if (cd > -22) {
    h += smooth(-20, -3, cd) * (1.2 + fbm(x * .05 + 4, z * .05 - 3, 2) * 5);
    if (cd > -.5) {
      const t = smooth(-.3, 2.6, cd);
      let bed = SEA_Y - 4;
      const st = fbm(x * .1 + 5, z * .1 + 9, 2); // sea stacks standing off the coast
      if (st > .62) bed = lerp(bed, SEA_Y + 1.5 + (st - .62) * 55, smooth(.62, .67, st) * smooth(4.5, 7, cd));
      h = lerp(h, bed, t) + (fbm(x * .45, z * .45, 2) - .5) * 7 * t * (1 - t);
    }
  }
  return h;
}

const World = {
  chunks: [], CH: 24, colliders: [], grid: new Map(), GS: 8,
  altars: [], braziers: [], props: [], flowers: [], messages: [], items: [],
  hmap: null, HN: 0,
};

// cached height grid for fast queries
World.buildHeight = function () {
  const N = WORLD_HALF * 2 + 1; World.HN = N;
  const hm = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) hm[j * N + i] = terrainH(i - WORLD_HALF, j - WORLD_HALF);
  World.hmap = hm;
};
World.h = function (x, z) {
  const N = World.HN, fx = clamp(x + WORLD_HALF, 0, N - 1.001), fz = clamp(z + WORLD_HALF, 0, N - 1.001);
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const hm = World.hmap;
  // match triangulation of the mesh (split along i+j diagonal)
  const h00 = hm[j * N + i], h10 = hm[j * N + i + 1], h01 = hm[(j + 1) * N + i], h11 = hm[(j + 1) * N + i + 1];
  if (u + v < 1) return h00 + (h10 - h00) * u + (h01 - h00) * v;
  return h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);
};
World.groundY = function (x, z) {
  if (onBridge(x, z)) return Math.max(World.h(x, z), .35);
  return World.h(x, z);
};

// ---------- colliders ----------
World.addCircle = function (x, z, r, tag) { World._addCol({ t: 'c', x, z, r, tag }); };
World.addBox = function (x, z, hw, hd, rot, tag) { World._addCol({ t: 'b', x, z, hw, hd, rot, c: Math.cos(rot), s: Math.sin(rot), r: Math.hypot(hw, hd), tag }); };
World._addCol = function (c) {
  World.colliders.push(c);
  const GS = World.GS;
  const x0 = Math.floor((c.x - c.r) / GS), x1 = Math.floor((c.x + c.r) / GS), z0 = Math.floor((c.z - c.r) / GS), z1 = Math.floor((c.z + c.r) / GS);
  for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
    const k = i * 1000 + j; if (!World.grid.has(k)) World.grid.set(k, []); World.grid.get(k).push(c);
  }
};
World.nearCols = function (x, z) { return World.grid.get(Math.floor(x / World.GS) * 1000 + Math.floor(z / World.GS)) || []; };
// push circle (x,z,r) out of colliders; returns [x,z]
World.resolve = function (x, z, r, gateOpen, edgeOK) {
  for (let it = 0; it < 2; it++) {
    const cs = World.nearCols(x, z);
    for (const c of cs) {
      if (c.tag === 'gate' && gateOpen) continue;
      if (c.t === 'c') {
        const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz), m = r + c.r;
        if (d < m && d > 1e-5) { x = c.x + dx / d * m; z = c.z + dz / d * m; }
      } else {
        const dx = x - c.x, dz = z - c.z;
        let lx = dx * c.c - dz * c.s, lz = dx * c.s + dz * c.c;
        const qx = clamp(lx, -c.hw, c.hw), qz = clamp(lz, -c.hd, c.hd);
        let ex = lx - qx, ez = lz - qz, d = Math.hypot(ex, ez);
        if (d < r) {
          if (d < 1e-5) { // inside: push along smallest axis
            const px = c.hw - Math.abs(lx), pz = c.hd - Math.abs(lz);
            if (px < pz) lx = Math.sign(lx || 1) * (c.hw + r); else lz = Math.sign(lz || 1) * (c.hd + r);
          } else { lx = qx + ex / d * r; lz = qz + ez / d * r; }
          x = c.x + lx * c.c + lz * c.s; z = c.z - lx * c.s + lz * c.c;
        }
      }
    }
  }
  // lake: deep water blocks, except bridge
  if (!onBridge(x, z)) {
    const lv = lakeVal(x, z);
    if (lv < .92) {
      const dx = (x - LAKE.x) / LAKE.rx, dz = (z - LAKE.z) / LAKE.rz, l = Math.hypot(dx, dz) || 1;
      const k = (l + (.92 - lv)) / l; x = LAKE.x + dx * k * LAKE.rx; z = LAKE.z + dz * k * LAKE.rz;
    }
  }
  // sea cliffs: nobody but the player may step over the brink (the player falls, see Player.update)
  if (!edgeOK && (Math.abs(x) > 99 || Math.abs(z) > 99)) {
    const d = coastD(x, z), lim = -.8 - r;
    if (d > lim) {
      const e = .5, gx = coastD(x + e, z) - coastD(x - e, z), gz = coastD(x, z + e) - coastD(x, z - e), gl = Math.hypot(gx, gz) || 1;
      x -= gx / gl * (d - lim); z -= gz / gl * (d - lim);
    }
  }
  const lim = WORLD_HALF - 6;
  x = clamp(x, -lim, lim); z = clamp(z, -lim, lim);
  return [x, z];
};
// line of sight test against tall colliders
World.blocked = function (ax, az, bx, bz) {
  const d = dist2(ax, az, bx, bz), n = Math.ceil(d / 1.5);
  for (let i = 1; i < n; i++) {
    const t = i / n, x = lerp(ax, bx, t), z = lerp(az, bz, t);
    for (const c of World.nearCols(x, z)) {
      if (c.tag !== 'wall') continue;
      const dx = x - c.x, dz = z - c.z; const lx = dx * c.c - dz * c.s, lz = dx * c.s + dz * c.c;
      if (Math.abs(lx) < c.hw && Math.abs(lz) < c.hd) return true;
    }
  }
  return false;
};

// ---------- build ----------
World.build = function (onProgress) {
  RNG = mulberry(777);
  const r = RNG;
  World.buildHeight();
  const CH = World.CH, nC = Math.ceil(WORLD_HALF * 2 / CH);
  const geos = [];
  for (let i = 0; i < nC * nC; i++) geos.push(new Geo());
  const geoAt = (x, z) => {
    const i = clamp(Math.floor((x + WORLD_HALF) / CH), 0, nC - 1), j = clamp(Math.floor((z + WORLD_HALF) / CH), 0, nC - 1);
    return geos[j * nC + i];
  };
  const N = World.HN, hm = World.hmap;
  const GRASS = hex(0x2f9a7c), GRASS2 = hex(0x1d6e60), STONEC = hex(0x6f7683), ASHC = hex(0x6b625c);
  // terrain
  const vcol = (x, z) => {
    const h = World.h(x, z);
    const rd = roadDist(x, z);
    let dirt = smooth(2.6, 1.2, rd);
    const lv = lakeVal(x, z);
    const dc = dist2(x, z, CRATER.x, CRATER.z);
    let c = mixc(GRASS, GRASS2, fbm(x * .05, z * .05, 2));
    const dr = dist2(x, z, 0, -42);
    if (dr < 30) { dirt = Math.max(dirt, smooth(26, 14, dr) * .62); }
    if (lv < 1.15) dirt = Math.max(dirt, smooth(1.15, .95, lv));
    let mat = MAT.GRASS;
    if (dc < 24) { mat = MAT.ASH; c = mixc(hex(0x4a4240), hex(0x2a2524), fbm(x * .2, z * .2, 2)); }
    if (h > 5.5) { const t = smooth(5.5, 8, h); if (t > .5) { mat = MAT.STONE; c = STONEC; } }
    // steep ground is bare rock with layered strata; wet black rock at the waterline
    const sl = Math.hypot(World.h(x + .5, z) - World.h(x - .5, z), World.h(x, z + .5) - World.h(x, z - .5));
    if (sl > 1.25 || h < SEA_Y + 2.5) {
      mat = MAT.STONE; dirt = 0;
      const band = .5 + .5 * Math.sin(h * 2.3 + fbm(x * .3, z * .3, 2) * 4);
      c = mixc(hex(0x463c34), hex(0x8c8070), band * .8 + hash2(Math.floor(x * 3), Math.floor(z * 3)) * .2);
      if (h < SEA_Y + 2.5) c = mixc(hex(0x221e1c), c, smooth(SEA_Y, SEA_Y + 2.5, h));
    } else if (sl > .8 && mat === MAT.GRASS) c = mixc(c, hex(0x56605a), smooth(.8, 1.25, sl) * .6);
    // forest floor reddish tint
    const df = dist2(x, z, -40, 38);
    if (mat === MAT.GRASS && df < 36) c = mixc(c, hex(0x5b6a3a), smooth(36, 10, df) * .45);
    return { c: [c[0], c[1], c[2], dirt], mat };
  };
  for (let j = 0; j < N - 1; j++) {
    for (let i = 0; i < N - 1; i++) {
      const x = i - WORLD_HALF, z = j - WORLD_HALF;
      const p00 = [x, hm[j * N + i], z], p10 = [x + 1, hm[j * N + i + 1], z], p01 = [x, hm[(j + 1) * N + i], z + 1], p11 = [x + 1, hm[(j + 1) * N + i + 1], z + 1];
      if (Math.max(p00[1], p10[1], p01[1], p11[1]) < SEA_Y - .6) continue; // seabed, hidden under the sea
      const g = geoAt(x + .5, z + .5);
      const a = vcol(x + .33, z + .33), b = vcol(x + .66, z + .66);
      g.tri(p00, p01, p10, a.c, a.mat);
      g.tri(p11, p10, p01, b.c, b.mat);
    }
  }
  // fix terrain normals: tri() computes face normal using winding (p00,p01,p10) -> must point up
  // water surface
  {
    const g = geoAt(LAKE.x, LAKE.z);
    const wc = [.12, .2, .32, 0];
    for (let z = LAKE.z - LAKE.rz - 6; z < LAKE.z + LAKE.rz + 6; z += 2) for (let x = LAKE.x - LAKE.rx - 6; x < LAKE.x + LAKE.rx + 6; x += 2) {
      if (lakeVal(x + 1, z + 1) > 1.3) continue;
      geoAt(x + 1, z + 1).tri([x, WATER_Y, z], [x, WATER_Y, z + 2], [x + 2, WATER_Y, z], wc, MAT.WATER, [0, 1, 0]);
      geoAt(x + 1, z + 1).tri([x + 2, WATER_Y, z + 2], [x + 2, WATER_Y, z], [x, WATER_Y, z + 2], wc, MAT.WATER, [0, 1, 0]);
    }
  }
  // the Moonless Sea: fine tiles carrying a surf weight near rock, coarse ones far out
  {
    const taps = [[0, 0, 1], [1.4, 0, .9], [-1.4, 0, .9], [0, 1.4, .9], [0, -1.4, .9], [2.8, 0, .6], [-2.8, 0, .6], [0, 2.8, .6], [0, -2.8, .6], [2, 2, .6], [-2, -2, .6], [2, -2, .6], [-2, 2, .6]];
    const surf = (x, z) => {
      if (Math.abs(x) > WORLD_HALF + 2 || Math.abs(z) > WORLD_HALF + 2) return 0;
      let m = 0; for (const [ox, oz, w] of taps) m = Math.max(m, smooth(SEA_Y - 3.2, SEA_Y + .4, World.h(x + ox, z + oz)) * w);
      return m;
    };
    const wc = [.1, .19, .28, 1];
    const tile = (x, z, S, fine) => {
      const v = (a, b) => [a, SEA_Y, b, 1 + (fine ? surf(a, b) : 0)];
      const g = geoAt(x + S / 2, z + S / 2), a = v(x, z), b = v(x + S, z), c = v(x, z + S), d = v(x + S, z + S);
      g.tri(a, c, b, wc, MAT.WATER, [0, 1, 0]); g.tri(d, b, c, wc, MAT.WATER, [0, 1, 0]);
    };
    const F = WORLD_HALF + 10;
    for (let z = -F; z < F; z += 2) for (let x = -F; x < F; x += 2) {
      const cx = x + 1, cz = z + 1;
      if (Math.max(Math.abs(cx), Math.abs(cz)) < 98 || coastD(cx, cz) < -3) continue;
      tile(x, z, 2, true);
    }
    const E = WORLD_HALF + 90, S = 20;
    for (let z = -E; z < E; z += S) for (let x = -E; x < E; x += S) if (Math.max(Math.abs(x + S / 2), Math.abs(z + S / 2)) > F) {
      // coarse ring tiles: clip to the fine area's outer edge
      tile(x, z, S, false);
    }
  }
  const W = World;
  const prop = (P, x, y, z, rx, ry, rz, sx, sy, sz, col, mat) => geoAt(x, z).add(P, x, y, z, rx, ry, rz, sx, sy, sz, col, mat);
  const okSpot = (x, z, rRoad = 3.5) => roadDist(x, z) > rRoad && lakeVal(x, z) > 1.25 && !onBridge(x, z) && Math.max(Math.abs(x), Math.abs(z)) < 102
    && dist2(x, z, VILLAGE.x, VILLAGE.z) > 17 && dist2(x, z, CRYPT.x, CRYPT.z) > 16;
  W.treePos = [];

  // ----- trees -----
  const tree = (x, z, s, kind) => {
    const y = World.h(x, z) - .2;
    W.treePos.push([x, z, kind]);
    const bark = mulc(hex(0x4a3328), .8 + r() * .4);
    if (kind === 'dead') {
      Geo.sway = { y0: y + .4, h: 4.6 * s, k: .32, e: 1.8 };
      const bc = hex(0x8c8a86);
      prop(PRIM.cyl6, x, y, z, 0, r() * 6, 0, .35 * s, 4.2 * s, .35 * s, bc, MAT.BONE);
      for (let k = 0; k < 4; k++) {
        const a = r() * TAU, hh = (2 + r() * 2) * s;
        prop(PRIM.cyl6, x, y + hh, z, .9 + r() * .4, a, 0, .14 * s, 1.8 * s, .14 * s, bc, MAT.BONE);
      }
      Geo.sway = null;
      W.addCircle(x, z, .45 * s, 'tree');
      return;
    }
    Geo.sway = { y0: y + .5, h: 6 * s, k: .62, e: 1.7 };
    prop(PRIM.cyl6, x, y, z, 0, r() * 6, 0, .55 * s, 3.4 * s, .55 * s, bark, MAT.BARK);
    // roots
    for (let k = 0; k < 3; k++) { const a = r() * TAU; prop(PRIM.cone4, x + Math.sin(a) * .4 * s, y, z + Math.cos(a) * .4 * s, .5, a, 0, .45 * s, .8 * s, .45 * s, bark, MAT.BARK); }
    const leafCols = kind === 'crimson' ? [0xb83a25, 0xd2552b, 0x9c2a22, 0xe0743a, 0x7d1f1b] : [0x2b6b4f, 0x24584a, 0x3a7a55];
    const blobs = 4 + Math.floor(r() * 3);
    for (let k = 0; k < blobs; k++) {
      const a = r() * TAU, d = r() * 1.4 * s, hh = (3.2 + r() * 2.2) * s, sz = (1.3 + r() * 1.1) * s;
      const lc = hex(leafCols[Math.floor(r() * leafCols.length)]);
      prop(PRIM.sphere, x + Math.sin(a) * d, y + hh, z + Math.cos(a) * d, r(), r() * 6, r(), sz * 1.25, sz, sz * 1.25, mulc(lc, .8 + r() * .35), MAT.LEAF);
    }
    Geo.sway = null;
    W.addCircle(x, z, .55 * s, 'tree');
  };
  // bushes: walk-through, sway in the wind and part around whoever pushes through
  const BUSH = {
    crimson: [0x9c2a22, 0xb83a25, 0x7d1f1b, 0xc8502c],
    green: [0x24584a, 0x2b6b4f, 0x1f4a3e, 0x35705a],
    dry: [0x6b5a3a, 0x5a4a30, 0x7a6644],
  };
  const bush = (x, z, s, kind) => {
    const y = World.h(x, z) - .15;
    Geo.sway = { y0: y, h: 1.5 * s, k: .85, e: 1.25 };
    const cols = BUSH[kind], n = 3 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) {
      const a = r() * TAU, d = r() * .55 * s, sz = (.45 + r() * .4) * s;
      prop(k % 2 ? PRIM.ico0 : PRIM.sphere, x + Math.sin(a) * d, y + sz * .7, z + Math.cos(a) * d, r(), r() * 6, r(),
        sz * 1.3, sz * (.8 + r() * .35), sz * 1.3, mulc(hex(cols[Math.floor(r() * cols.length)]), .75 + r() * .4), MAT.LEAF);
    }
    if (kind !== 'dry' && r() < .5) for (let k = 0; k < 3; k++) { // a few tall fronds
      const a = r() * TAU;
      prop(PRIM.cone4, x + Math.sin(a) * .35 * s, y, z + Math.cos(a) * .35 * s, Math.sin(a) * .35, a, Math.cos(a) * .35, .14 * s, (1.3 + r() * .6) * s, .14 * s, mulc(hex(cols[0]), 1.1), MAT.LEAF);
    }
    Geo.sway = null;
  };
  // reeds along the lake shore
  const reeds = (x, z) => {
    const y = World.h(x, z) - .1;
    Geo.sway = { y0: y, h: 2, k: 1.1, e: 1.4 };
    const n = 3 + Math.floor(r() * 4);
    for (let k = 0; k < n; k++) {
      const ox = (r() - .5) * .8, oz = (r() - .5) * .8, hgt = 1.1 + r() * 1.1;
      prop(PRIM.cone4, x + ox, y, z + oz, ox * .25, r() * 6, oz * .25, .11, hgt, .11, mulc(hex(r() < .5 ? 0x6f7a48 : 0x4f6a44), .8 + r() * .4), MAT.LEAF);
      if (r() < .35) prop(PRIM.cyl6, x + ox * 1.1, y + hgt * .82, z + oz * 1.1, 0, 0, 0, .09, .3, .09, hex(0x4a3328), MAT.LEAF);
    }
    Geo.sway = null;
  };
  // forest
  for (let i = 0; i < 190; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * 36;
    const x = -40 + Math.cos(a) * d * 1.1, z = 38 + Math.sin(a) * d;
    if (!okSpot(x, z, 4)) continue;
    if (dist2(x, z, -38, 40) < 6) continue; // altar clearing
    tree(x, z, .8 + r() * .55, r() < .9 ? 'crimson' : 'dead');
  }
  // scattered trees
  for (let i = 0; i < 260; i++) {
    const x = (r() - .5) * 200, z = (r() - .5) * 200;
    if (!okSpot(x, z, 5)) continue;
    if (dist2(x, z, 0, -42) < 30 || dist2(x, z, 0, 88) < 16 || dist2(x, z, CRATER.x, CRATER.z) < 30 || dist2(x, z, -40, 38) < 36) continue;
    const kind = r() < .35 ? 'dead' : (r() < .55 ? 'crimson' : 'green');
    tree(x, z, .7 + r() * .6, kind);
  }
  // bushes
  for (let i = 0; i < 160; i++) { // forest undergrowth
    const a = r() * TAU, d = Math.sqrt(r()) * 38;
    const x = -40 + Math.cos(a) * d * 1.1, z = 38 + Math.sin(a) * d;
    if (!okSpot(x, z, 2.2) || dist2(x, z, -38, 40) < 4) continue;
    bush(x, z, .8 + r() * .7, r() < .75 ? 'crimson' : 'green');
  }
  for (let i = 0; i < 420; i++) { // open land
    const x = (r() - .5) * 210, z = (r() - .5) * 210;
    if (!okSpot(x, z, 2.2)) continue;
    if (dist2(x, z, 0, -42) < 20 || dist2(x, z, 0, 88) < 5 || dist2(x, z, CRATER.x, CRATER.z) < 27) continue;
    const ruins = dist2(x, z, 0, -42) < 34;
    bush(x, z, .6 + r() * .8, ruins ? 'dry' : (r() < .7 ? 'green' : (r() < .5 ? 'crimson' : 'dry')));
  }
  for (let i = 0; i < 900; i++) { // reeds hugging the shore
    const a = r() * TAU, k = 1 + r() * .32;
    const x = LAKE.x + Math.cos(a) * LAKE.rx * k, z = LAKE.z + Math.sin(a) * LAKE.rz * k;
    const lv = lakeVal(x, z);
    if (lv < 1.02 || lv > 1.4 || onBridge(x, z) || Math.abs(z - BRIDGE.z) < BRIDGE.w + 1.2 || roadDist(x, z) < 2) continue;
    if (r() < .55) reeds(x, z);
  }
  // ----- rocks -----
  for (let i = 0; i < 340; i++) {
    const x = (r() - .5) * 220, z = (r() - .5) * 220;
    if (!okSpot(x, z, 3)) continue;
    if (dist2(x, z, 0, 88) < 6) continue;
    const s = .5 + r() * r() * 2.8;
    const y = World.h(x, z);
    prop(PRIM.rock(Math.floor(r() * 1e6)), x, y + s * .15, z, 0, r() * 6, 0, s * 1.6, s * 1.2, s * 1.5, mulc(STONEC, .7 + r() * .4), MAT.STONE);
    if (s > .9) W.addCircle(x, z, s * .7, 'rock');
  }
  // lake shore rocks & reeds handled by rocks; bridge
  {
    const wood = hex(0x5a4030);
    const L = BRIDGE.x1 - BRIDGE.x0;
    for (let k = 0; k <= L; k += 1.1) {
      const x = BRIDGE.x0 + k;
      prop(PRIM.box, x, .25, BRIDGE.z, 0, (r() - .5) * .08, 0, 1, .18, BRIDGE.w * 2, mulc(wood, .8 + r() * .4), MAT.BARK);
    }
    for (let k = 0; k <= L; k += 4) {
      for (const sd of [-1, 1]) {
        const x = BRIDGE.x0 + k, z = BRIDGE.z + sd * BRIDGE.w;
        prop(PRIM.box, x, -1.5, z, 0, 0, 0, .3, 3.4, .3, wood, MAT.BARK);
        prop(PRIM.box, x + 2, 1, z, 0, 0, 0, 4, .12, .12, wood, MAT.BARK);
      }
    }
  }
  // ----- temple ruins -----
  const stone = hex(0x8a8f99), stoneD = hex(0x5d616b);
  const pillar = (x, z, h, broken) => {
    const y = World.h(x, z);
    prop(PRIM.box, x, y + .25, z, 0, 0, 0, 1.6, .5, 1.6, stoneD, MAT.STONE);
    prop(PRIM.cyl, x, y + .5, z, 0, 0, 0, 1.1, h, 1.1, stone, MAT.STONE);
    if (!broken) prop(PRIM.box, x, y + .5 + h, z, 0, 0, 0, 1.7, .5, 1.7, stoneD, MAT.STONE);
    else for (let k = 0; k < 3; k++) prop(PRIM.rock(Math.floor(r() * 1e5)), x + (r() - .5) * 3, y + .3, z + (r() - .5) * 3, 0, r() * 6, 0, .8, .6, .8, stone, MAT.STONE);
    W.addCircle(x, z, .75, 'pillar');
  };
  const wall = (x, z, len, h, rot) => {
    const y = World.h(x, z);
    prop(PRIM.box, x, y + h / 2 - .2, z, 0, rot, 0, len, h, 1, mulc(stone, .85 + r() * .2), MAT.STONE);
    W.addBox(x, z, len / 2, .55, rot, h > 2 ? 'wall' : 'lowwall');
  };
  // colonnade along road
  for (let k = 0; k < 7; k++) {
    const z = -20 - k * 6;
    pillar(-5.5, z, 5 + r() * 1.5, r() < .3);
    pillar(5.5, z, 5 + r() * 1.5, r() < .3);
  }
  // courtyard walls (broken ring)
  for (let k = 0; k < 18; k++) {
    const a = k / 18 * TAU;
    if (Math.abs(Math.sin(a)) < .3 && Math.cos(a) > 0) continue;
    if (Math.abs(wrapAng(a - Math.PI / 2)) < .25 || Math.abs(wrapAng(a + Math.PI / 2)) < .25) continue; // openings N/S
    const x = Math.cos(a) * 24, z = -44 + Math.sin(a) * 20;
    if (r() < .25) continue;
    wall(x, z, 7, 1.5 + r() * 3.5, -a + Math.PI / 2);
  }
  // inner temple: altar of the eye
  {
    const y = World.h(0, -54);
    prop(PRIM.box, 0, y + .3, -54, 0, 0, 0, 10, .6, 7, stoneD, MAT.STONE);
    prop(PRIM.box, 0, y + .8, -55, 0, 0, 0, 7, .5, 4, stone, MAT.STONE);
    // giant statue (kneeling faceless)
    prop(PRIM.box, 0, y + 1, -57, 0, 0, 0, 2.6, 3.2, 1.6, stone, MAT.STONE);
    prop(PRIM.box, 0, y + 4.2, -57, .1, 0, 0, 3.4, 3, 1.9, stone, MAT.STONE);
    prop(PRIM.sphere, 0, y + 6.6, -57, 0, 0, 0, 1.8, 2, 1.8, stoneD, MAT.STONE);
    prop(PRIM.box, -2.1, y + 4.6, -56.4, -.6, 0, .25, .8, 3.2, .8, stone, MAT.STONE);
    prop(PRIM.box, 2.1, y + 4.6, -56.4, -.6, 0, -.25, .8, 3.2, .8, stone, MAT.STONE);
    W.addBox(0, -56.5, 5, 2.4, 0, 'wall');
  }
  // graveyard near forest edge
  for (let i = 0; i < 26; i++) {
    const x = -18 + (i % 6) * 2.6 + (r() - .5), z = 64 + Math.floor(i / 6) * 2.8 + (r() - .5);
    if (!okSpot(x, z, 2.5)) continue;
    const y = World.h(x, z);
    const tilt = (r() - .5) * .4;
    if (r() < .5) { prop(PRIM.box, x, y + .5, z, 0, (r() - .5) * .3, tilt, .7, 1.2, .25, stoneD, MAT.STONE); }
    else { prop(PRIM.box, x, y + .7, z, 0, 0, tilt, .2, 1.6, .2, stoneD, MAT.STONE); prop(PRIM.box, x, y + 1.05, z, 0, 0, tilt, .9, .2, .2, stoneD, MAT.STONE); }
  }
  // standing stones in meadow (circle)
  for (let k = 0; k < 9; k++) {
    const a = k / 9 * TAU + .2, x = Math.cos(a) * 9, z = 90 + Math.sin(a) * 9;
    if (roadDist(x, z) < 2) continue;
    const y = World.h(x, z), h = 2 + r() * 2.5;
    prop(PRIM.box, x, y + h / 2 - .3, z, (r() - .5) * .15, a, (r() - .5) * .15, 1, h, .7, mulc(stone, .7), MAT.STONE);
    W.addCircle(x, z, .7, 'stone');
  }
  // crater: arena pillars ring & fog gate frame
  for (let k = 0; k < 12; k++) {
    const a = k / 12 * TAU;
    const x = CRATER.x + Math.cos(a) * 19, z = CRATER.z + Math.sin(a) * 19;
    if (Math.abs(wrapAng(a - Math.PI / 2)) < .35) continue;
    const y = World.h(x, z);
    prop(PRIM.cone4, x, y - .5, z, 0, a, 0, 2, 7 + r() * 5, 2, hex(0x3d3a3a), MAT.STONE);
    W.addCircle(x, z, 1, 'rock');
  }
  {
    const y = World.h(FOG_GATE.x, FOG_GATE.z);
    for (const sd of [-1, 1]) {
      prop(PRIM.box, FOG_GATE.x + sd * 3.3, y + 2.5, FOG_GATE.z, 0, 0, 0, 1.2, 5.5, 1.2, stoneD, MAT.STONE);
      W.addBox(FOG_GATE.x + sd * 3.3, FOG_GATE.z, .6, .6, 0, 'wall');
    }
    prop(PRIM.box, FOG_GATE.x, y + 5.6, FOG_GATE.z, 0, 0, 0, 8, 1, 1.4, stoneD, MAT.STONE);
    // side walls closing the crater entry
    for (const sd of [-1, 1]) { wall(FOG_GATE.x + sd * 9, FOG_GATE.z - 1, 10, 5, sd * .3); }
    W.addBox(FOG_GATE.x, FOG_GATE.z, 2.8, .4, 0, 'gate');
  }
  // ----- story props: the dead, the hanged, the warnings -----
  const rot2 = (x, z, rot, lx, lz) => [x + lx * Math.cos(rot) + lz * Math.sin(rot), z - lx * Math.sin(rot) + lz * Math.cos(rot)];
  const corpse = (x, z, rot, cloth, sword) => {
    const y = World.h(x, z) + .05;
    const at = (lx, lz) => rot2(x, z, rot, lx, lz);
    let [a, b] = at(0, 0); prop(PRIM.box, a, y + .12, b, 0, rot, .1, .44, .22, .78, cloth, MAT.CLOTH);
    [a, b] = at(0, .55); prop(PRIM.sphere, a, y + .12, b, 0, rot, 0, .24, .22, .26, hex(0x9c9284), MAT.BONE);
    [a, b] = at(.32, .1); prop(PRIM.box, a, y + .06, b, 0, rot + .9, 0, .1, .1, .55, cloth, MAT.CLOTH);
    [a, b] = at(-.3, -.1); prop(PRIM.box, a, y + .06, b, 0, rot - .5, 0, .1, .1, .5, cloth, MAT.CLOTH);
    [a, b] = at(.12, -.7); prop(PRIM.box, a, y + .07, b, 0, rot + .15, 0, .14, .12, .6, mulc(cloth, .7), MAT.CLOTH);
    [a, b] = at(-.14, -.72); prop(PRIM.box, a, y + .07, b, 0, rot - .25, 0, .14, .12, .6, mulc(cloth, .7), MAT.CLOTH);
    prop(PRIM.disc24, x, y - .02, z, 0, r() * 6, 0, 1.6 + r(), 1, 1.2 + r() * .6, [.32, .03, .03], MAT.BLOOD);
    if (sword) { [a, b] = at(.5, .9); prop(PRIM.box, a, y + .5, b, .25, rot, .12, .07, 1.1, .025, hex(0x8a8e94), MAT.METAL); }
  };
  const skullPile = (x, z) => {
    const y = World.h(x, z);
    for (let k = 0; k < 7; k++) { const a = r() * TAU, d = k < 4 ? .3 : .12; prop(PRIM.sphere, x + Math.sin(a) * d, y + .12 + (k >= 4 ? .2 : 0) + (k === 6 ? .18 : 0), z + Math.cos(a) * d, 0, a, 0, .24, .24, .26, mulc(hex(0xb8b0a0), .8 + r() * .3), MAT.BONE); }
  };
  const impaled = (x, z) => {
    const y = World.h(x, z);
    prop(PRIM.box, x, y + 1.1, z, (r() - .5) * .2, 0, (r() - .5) * .2, .09, 2.3, .09, hex(0x3a2a20), MAT.BARK);
    prop(PRIM.sphere, x, y + 2.35, z, .3, r() * 6, 0, .26, .28, .28, hex(0xc0b8a8), MAT.BONE);
  };
  const gibbet = (x, z, rot) => {
    const y = World.h(x, z);
    const [ax, az] = rot2(x, z, rot, 1.2, 0);
    prop(PRIM.box, x, y + 1.9, z, 0, rot, 0, .22, 3.8, .22, hex(0x3a2a1e), MAT.BARK);
    const [mx, mz] = rot2(x, z, rot, .65, 0);
    prop(PRIM.box, mx, y + 3.7, mz, 0, rot, 0, 1.5, .18, .18, hex(0x3a2a1e), MAT.BARK);
    W.addCircle(x, z, .3, 'post');
    const hy = y + 3.6;
    const swing = (p) => .6 * clamp((hy - p) / 2.4, 0, 1);
    const g = geoAt(ax, az); // hanging body: per-vertex wind weight grows with depth below the beam
    const addSw = (P, tx, ty, tz, sx, sy, sz, col, mat) => {
      const start = g.v.length; g.add(P, tx, ty, tz, 0, rot, 0, sx, sy, sz, col, mat);
      for (let i = start; i < g.v.length; i += 11) g.v[i + 9] = swing(g.v[i + 1]) + 1e-3;
    };
    addSw(PRIM.box, ax, hy - .45, az, .03, .9, .03, hex(0x8a7a5a), MAT.BARK);
    addSw(PRIM.sphere, ax, hy - 1.05, az, .24, .27, .25, hex(0x8c8478), MAT.BONE);
    addSw(PRIM.box, ax, hy - 1.6, az, .4, .7, .26, hex(0x4a3a30), MAT.BARK);
    addSw(PRIM.box, ax + .08, hy - 2.25, az, .12, .6, .12, hex(0x3a2e26), MAT.BARK);
    addSw(PRIM.box, ax - .08, hy - 2.25, az, .12, .6, .12, hex(0x3a2e26), MAT.BARK);
  };
  [[-46, 30, .4, hex(0x4a3a30), true], [-31, 56, 2.1, hex(0x3a3440), false], [-52, 46, 4, hex(0x5a2a22), true], [-8, 5, 1.2, hex(0x4a4038), false],
   [30, 31, 3.3, hex(0x2e3a4a), false], [46, 37, .8, hex(0x3a3440), true], [-8, -36, 1.9, hex(0x4a3a30), true], [10, -50, 5.2, hex(0x3a2a44), false],
   [-6, 61, .3, hex(0x4a4038), false], [31, 81, 2.4, hex(0x5a4a3a), false], [42, 95, 4.4, hex(0x3a3440), false], [-38.5, 79.5, 1, hex(0x2a3a5a), true],
   [-49, 80.5, 3.5, hex(0x4a3a30), false], [-60, 90, 5.5, hex(0x2a3a5a), true], [18, 10, .7, hex(0x4a3a30), false]].forEach(c => corpse(...c));
  [[-22, 72], [-37, 70.5], [-58, 77], [-70, 79], [-8, -24], [9, -27], [-3, 52], [58, 40], [22, -60]].forEach(p => skullPile(...p));
  [[-26, 72], [-33, 75.5], [-41, 78.5], [-48, 81.5], [-53, 84], [-4, -16], [4, -16], [-3.5, -70], [3.5, -70]].forEach(p => impaled(...p));
  [[-42, 24, .6], [-23.5, 45.5, 2.2], [-55, 36, 1.4], [-16, 22, 2.8]].forEach(p => gibbet(...p));

  // ----- Сіре Попелище: abandoned hamlet -----
  W.windows = [];
  const house = (x, z, rot, w, d, ruined) => {
    const y = World.h(x, z) - .1;
    const at = (lx, lz) => rot2(x, z, rot, lx, lz);
    const wallC = mulc(hex(0x8a7c68), .75 + r() * .3), beam = hex(0x3a2a1e), roofC = mulc(hex(0x6a5236), .7 + r() * .35);
    const hgt = ruined ? 1 + r() * 1.2 : 2.4;
    prop(PRIM.box, x, y + .15, z, 0, rot, 0, w + .4, .3, d + .4, hex(0x55524e), MAT.STONE);
    prop(PRIM.box, x, y + .2 + hgt / 2, z, 0, rot, 0, w, hgt, d, wallC, MAT.STONE);
    for (const [lx, lz] of [[w / 2, d / 2], [-w / 2, d / 2], [w / 2, -d / 2], [-w / 2, -d / 2]]) { const [a, b] = at(lx, lz); prop(PRIM.box, a, y + .2 + hgt / 2, b, 0, rot, 0, .22, hgt + .05, .22, beam, MAT.BARK); }
    let [a, b] = at(0, d / 2 + .02); prop(PRIM.box, a, y + .2 + Math.min(hgt, 1.7) / 2, b, 0, rot, 0, .9, Math.min(hgt, 1.7), .08, hex(0x0c0806), MAT.BARK);
    if (!ruined) {
      const ang = .62, rh = (d / 2 + .35) * Math.tan(ang), sl = (d / 2 + .45) / Math.cos(ang);
      for (const sd of [1, -1]) { [a, b] = at(0, sd * d / 4); prop(PRIM.box, a, y + .2 + hgt + rh / 2, b, sd * ang, rot, 0, w + .7, .2, sl, roofC, MAT.CLOTH); }
      for (const sd of [1, -1]) { [a, b] = at(sd * w / 2, 0); prop(PRIM.box, a, y + .2 + hgt + rh * .3, b, 0, rot, 0, .1, rh * .6, d * .55, wallC, MAT.STONE); }
      [a, b] = at(w * .28, -d * .2); prop(PRIM.box, a, y + hgt + rh * .7, b, 0, rot, 0, .5, 1.4, .5, hex(0x55524e), MAT.STONE);
      for (const [lx, lz] of [[w * .3, d / 2 + .03], [-w * .3, d / 2 + .03], [w / 2 + .03, 0]]) {
        const lit = r() < .4;
        [a, b] = at(lx, lz);
        const side = Math.abs(lx) > w / 2;
        prop(PRIM.box, a, y + 1.45, b, 0, rot, 0, side ? .06 : .5, .5, side ? .5 : .06, lit ? [1, .62, .26, 1.4] : [.06, .05, .05], lit ? MAT.FIRE : MAT.BARK);
        if (lit) W.windows.push({ x: a, y: y + 1.45, z: b, ph: r() * 10 });
      }
      W.addBox(x, z, w / 2 + .15, d / 2 + .15, rot, 'wall');
    } else {
      for (let k = 0; k < 4; k++) { const [rx, rz] = at((r() - .5) * w * 1.4, (r() - .5) * d * 1.4); prop(PRIM.rock(Math.floor(r() * 1e5)), rx, y + .2, rz, 0, r() * 6, 0, .7, .45, .6, mulc(wallC, .8), MAT.STONE); }
      [a, b] = at((r() - .5) * w * .6, (r() - .5) * d * .6); prop(PRIM.box, a, y + .3, b, .3, rot + .7, .1, w * .7, .14, .3, beam, MAT.BARK);
      W.addBox(x, z, w / 2 + .15, d / 2 + .15, rot, 'lowwall');
    }
  };
  [[-11, -6, .25, 4.4, 3.6], [6, -7, -.35, 4, 3.4], [-10, 8, .1, 4.6, 3.8, true], [10.5, 4.5, -.25, 4.2, 3.6], [1, 12, .05, 5, 4],
   [-12, -13, 1.45, 3.8, 3.2], [15, -1, -1.5, 4, 3.4, true], [-3, -14, 3.0, 4.4, 3.6], [11, -15, 2.6, 3.6, 3.2, true]].forEach(([dx, dz, rot, w, d, ru]) => {
    const x = VILLAGE.x + dx, z = VILLAGE.z + dz;
    house(x, z, Math.atan2(VILLAGE.x - x, VILLAGE.z - z) + (ru ? .4 : 0) + rot * .05, w, d, !!ru);
  });
  { // well
    const y = World.h(VILLAGE.x, VILLAGE.z + 2.5);
    prop(PRIM.cyl6, VILLAGE.x, y, VILLAGE.z + 2.5, 0, 0, 0, 1.5, .8, 1.5, hex(0x6a6660), MAT.STONE);
    prop(PRIM.disc24, VILLAGE.x, y + .75, VILLAGE.z + 2.5, 0, 0, 0, 1.1, 1, 1.1, [.02, .02, .03], MAT.WATER);
    for (const sd of [-1, 1]) prop(PRIM.box, VILLAGE.x + sd * .65, y + 1.2, VILLAGE.z + 2.5, 0, 0, 0, .1, 1.6, .1, hex(0x3a2a1e), MAT.BARK);
    prop(PRIM.box, VILLAGE.x, y + 2.05, VILLAGE.z + 2.5, 0, 0, 0, 1.6, .5, .9, hex(0x4a3a2a), MAT.CLOTH);
    W.addCircle(VILLAGE.x, VILLAGE.z + 2.5, .85, 'well');
  }
  for (let k = 0; k < 26; k++) { // broken fence
    const a = k / 26 * TAU; if (r() < .35 || Math.abs(wrapAng(a - Math.PI)) < .25) continue;
    const x = VILLAGE.x + Math.sin(a) * 17, z = VILLAGE.z + Math.cos(a) * 15;
    if (roadDist(x, z) < 1.5) continue;
    const y = World.h(x, z);
    prop(PRIM.box, x, y + .5, z, (r() - .5) * .3, a, (r() - .5) * .3, .12, 1.1, .12, hex(0x3a2a1e), MAT.BARK);
    prop(PRIM.box, x, y + .8, z, 0, a + Math.PI / 2, (r() - .5) * .2, .08, .08, 2.6, hex(0x4a3828), MAT.BARK);
  }
  for (let k = 0; k < 7; k++) { const a = r() * TAU, d = 4 + r() * 8, x = VILLAGE.x + Math.sin(a) * d, z = VILLAGE.z + Math.cos(a) * d; prop(PRIM.cyl6, x, World.h(x, z), z, 0, r(), r() < .3 ? 1.5 : 0, .55, .8, .55, hex(0x4a3828), MAT.BARK); }

  // ----- Кістяний Пагорб: the necromancer's crypt -----
  W.candles = [];
  {
    const cx = CRYPT.x - 4, cz = CRYPT.z + 2, rot = Math.PI / 2, y = World.h(cx, cz);
    const dark = hex(0x4a4a50), darker = hex(0x2e2e34);
    prop(PRIM.box, cx, y + .3, cz, 0, rot, 0, 9, .6, 7, darker, MAT.STONE);
    prop(PRIM.box, cx, y + 2.8, cz, 0, rot, 0, 7.4, 4.6, 5.6, dark, MAT.STONE);
    const ang = .5, rh = 3.4 * Math.tan(ang), sl = 3.6 / Math.cos(ang);
    for (const sd of [1, -1]) { const [a, b] = rot2(cx, cz, rot, 0, sd * 1.5); prop(PRIM.box, a, y + 5.1 + rh / 2, b, sd * ang, rot, 0, 8, .3, sl, darker, MAT.STONE); }
    for (const lx of [-2.6, -1, 1, 2.6]) { const [a, b] = rot2(cx, cz, rot, lx, 3.5); prop(PRIM.cyl, a, y + .6, b, 0, 0, 0, .7, 4.4, .7, dark, MAT.STONE); }
    let [a, b] = rot2(cx, cz, rot, 0, 2.85); prop(PRIM.box, a, y + 1.6, b, 0, rot, 0, 1.8, 2.6, .1, [.01, .01, .012], MAT.BARK);
    [a, b] = rot2(cx, cz, rot, 0, 2.9); prop(PRIM.sphere, a, y + 4.4, b, 0, rot, 0, .55, .6, .5, hex(0xb8b0a0), MAT.BONE);
    W.addBox(cx, cz, 3.8, 2.9, rot, 'wall');
    for (const lx of [-1.4, 1.4]) { [a, b] = rot2(cx, cz, rot, lx, 3.3); W.candles.push({ x: a, y: y + .7, z: b }); prop(PRIM.box, a, y + .45, b, 0, 0, 0, .14, .5, .14, hex(0xd8d0b8), MAT.BONE); }
  }
  for (let i = 0; i < 46; i++) {
    const a = r() * TAU, d = 4 + Math.sqrt(r()) * 9, x = CRYPT.x + Math.sin(a) * d, z = CRYPT.z + Math.cos(a) * d;
    if (dist2(x, z, CRYPT.x - 4, CRYPT.z + 2) < 6 || roadDist(x, z) < 1.4) continue;
    const y = World.h(x, z), tilt = (r() - .5) * .5, sd = hex(0x5d616b);
    if (r() < .18) { prop(PRIM.box, x, y + .02, z, 0, r() * 3, 0, .9, .1, 1.8, [.04, .03, .03], MAT.DIRT); prop(PRIM.box, x, y + .08, z, 0, r() * 3, 0, .5, .08, .8, hex(0xb0a898), MAT.BONE); continue; }
    if (r() < .5) prop(PRIM.box, x, y + .5, z, 0, (r() - .5) * .4, tilt, .7, 1.2, .25, sd, MAT.STONE);
    else { prop(PRIM.box, x, y + .7, z, 0, 0, tilt, .2, 1.6, .2, sd, MAT.STONE); prop(PRIM.box, x, y + 1.05, z, 0, 0, tilt, .9, .2, .2, sd, MAT.STONE); }
  }
  for (let k = 0; k < 40; k++) { // iron fence
    const a = k / 40 * TAU; if (r() < .3 || Math.abs(wrapAng(a - Math.atan2(-56 - CRYPT.x, 82 - CRYPT.z))) < .3) continue;
    const x = CRYPT.x + Math.sin(a) * 14, z = CRYPT.z + Math.cos(a) * 14, y = World.h(x, z);
    prop(PRIM.box, x, y + .75, z, (r() - .5) * .25, 0, (r() - .5) * .25, .07, 1.6, .07, hex(0x3a3a40), MAT.METAL);
    prop(PRIM.cone4, x, y + 1.55, z, 0, 0, 0, .1, .22, .1, hex(0x4a4a52), MAT.METAL);
  }
  for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + .4, x = CRYPT.x + Math.sin(a) * 11, z = CRYPT.z + Math.cos(a) * 11; if (roadDist(x, z) > 2) tree(x, z, .9 + r() * .4, 'dead'); }

  // ----- altars (checkpoints) -----
  const altar = (id, name, x, z) => {
    const y = World.h(x, z);
    prop(PRIM.box, x, y + .2, z, 0, .4, 0, 2.6, .4, 2.6, stoneD, MAT.STONE);
    prop(PRIM.box, x, y + .5, z, 0, .4, 0, 1.8, .4, 1.8, stone, MAT.STONE);
    prop(PRIM.diamond, x, y + .7, z, 0, .4, 0, .7, 2.6, .7, hex(0x5d6370), MAT.STONE);
    W.addCircle(x, z, 1.1, 'altar');
    W.altars.push({ id, name, x, z, y, lit: false });
  };
  altar('a0', 'Вівтар Пробудження', 0, 92);
  altar('a1', 'Вівтар Багряного Лісу', -38, 40);
  altar('a2', 'Вівтар Чорного Дзеркала', 24, 30);
  altar('a3', 'Вівтар Порогу Храму', 0, -14);
  altar('a4', 'Вівтар Згаслого Місяця', 0, -70);
  altar('a5', 'Вівтар Сірого Попелища', VILLAGE.x - 3, VILLAGE.z - 3);
  altar('a6', 'Вівтар Кістяного Пагорба', -51, 83);
  // braziers
  const brazier = (x, z) => {
    const y = World.h(x, z);
    prop(PRIM.cyl6, x, y, z, 0, 0, 0, .25, 1.3, .25, hex(0x3a3634), MAT.METAL);
    prop(PRIM.frustum(6, .25, .55, true), x, y + 1.3, z, 0, 0, 0, 1, .45, 1, hex(0x4a4442), MAT.METAL);
    W.braziers.push({ x, y: y + 1.9, z, ph: r() * 10 });
    W.addCircle(x, z, .45, 'brazier');
  };
  for (let k = 0; k < 7; k++) { brazier(-3.6, -20 - k * 6 + 3); brazier(3.6, -20 - k * 6 + 3); }
  brazier(-3, -72); brazier(3, -72);
  brazier(-4, 60); brazier(4, 56);
  brazier(18, 14); brazier(30, 26);
  // flowers (point sprites)
  for (let i = 0; i < 2600; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * 34;
    const x = Math.cos(a) * d, z = 88 + Math.sin(a) * d * .9;
    if (roadDist(x, z) < 1.4) continue;
    W.flowers.push([x, World.h(x, z) + .15, z, r() < .85 ? 0 : 1]);
  }
  for (let i = 0; i < 1400; i++) {
    const x = (r() - .5) * 200, z = (r() - .5) * 200;
    if (!okSpot(x, z, 1.5) || dist2(x, z, 0, -42) < 26 || dist2(x, z, CRATER.x, CRATER.z) < 28) continue;
    W.flowers.push([x, World.h(x, z) + .15, z, r() < .7 ? 0 : 2]);
  }
  // pickups: rune shards & flask upgrades
  W.items = [
    { id: 'i0', x: -52, z: 30, kind: 'shard' }, { id: 'i1', x: 54, z: 22.5, kind: 'flask' },
    { id: 'i2', x: -14, z: -50, kind: 'shard' }, { id: 'i3', x: 14, z: -38, kind: 'shard' },
    { id: 'i4', x: 70, z: 40, kind: 'shard' }, { id: 'i5', x: -60, z: 58, kind: 'flask' },
    { id: 'i6', x: 20, z: 70, kind: 'ash' }, { id: 'i7', x: -18, z: 72, kind: 'ash' },
  ];
  // finalize chunks
  World.chunks = [];
  for (let j = 0; j < nC; j++) for (let i = 0; i < nC; i++) {
    const g = geos[j * nC + i];
    if (!g.v.length) continue;
    const m = R.mesh(g);
    World.chunks.push({ mesh: m, cx: -WORLD_HALF + (i + .5) * CH, cz: -WORLD_HALF + (j + .5) * CH });
  }
};

World.visibleChunks = function (x, z, rad) {
  const out = [];
  for (const c of World.chunks) { const m = c.mesh; if (m.max[0] > x - rad - 4 && m.min[0] < x + rad + 4 && m.max[2] > z - rad - 4 && m.min[2] < z + rad + 4) out.push(c); }
  return out;
};

World.regionAt = function (x, z) {
  let best = null, bd = 1e9;
  for (const r of REGIONS) { const d = dist2(x, z, r.x, r.z) / r.r; if (d < 1 && d < bd) { bd = d; best = r; } }
  return best;
};
