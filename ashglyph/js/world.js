'use strict';
// ============================================================
//  ASHGLYPH — world: terrain, regions, props, colliders
// ============================================================

const WORLD_HALF = 120;
const WATER_Y = -0.55;

const REGIONS = [
  { id: 'meadow', name: 'Луки Пробудження', sub: 'там, де згасли перші руни', x: 0, z: 88, r: 32 },
  { id: 'forest', name: 'Багряний Ліс', sub: 'дерева тут пам’ятають кров', x: -40, z: 38, r: 38 },
  { id: 'lake', name: 'Чорне Дзеркало', sub: 'озеро, що тримає відбиток мертвого місяця', x: 52, z: 22, r: 36 },
  { id: 'ruins', name: 'Руїни Храму Ока', sub: 'тут молилися тому, хто не відповідав', x: 0, z: -42, r: 34 },
  { id: 'crater', name: 'Кратер Згаслого Місяця', sub: 'лігво Пожирача', x: 0, z: -96, r: 22 },
];

// path polyline (main road)
const ROAD = [[0, 112], [0, 96], [-4, 80], [-14, 64], [-26, 50], [-30, 34], [-20, 18], [-6, 8], [0, -6], [0, -24], [0, -44], [0, -62], [0, -76]];
const ROAD2 = [[-6, 8], [14, 12], [30, 18], [34, 22]]; // to bridge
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
  for (const r of [ROAD, ROAD2]) for (let i = 0; i < r.length - 1; i++) d = Math.min(d, segDist(x, z, r[i][0], r[i][1], r[i + 1][0], r[i + 1][1]));
  return d;
}
function lakeVal(x, z) { const dx = (x - LAKE.x) / LAKE.rx, dz = (z - LAKE.z) / LAKE.rz; return Math.sqrt(dx * dx + dz * dz) + (fbm(x * .08, z * .08, 2) - .5) * .35; }
function onBridge(x, z) { return x > BRIDGE.x0 - 1 && x < BRIDGE.x1 + 1 && Math.abs(z - BRIDGE.z) < BRIDGE.w; }

// height function
function terrainH(x, z) {
  let h = (fbm(x * .025 + 3, z * .025 - 7, 4) - .5) * 7;
  h += (fbm(x * .09, z * .09, 2) - .5) * 1.2;
  const rd = roadDist(x, z);
  h = lerp(h * .25, h, smooth(2, 9, rd));
  // ruins plateau
  const dr = dist2(x, z, 0, -42);
  h = lerp(.8, h, smooth(22, 34, dr));
  // meadow
  const dm = dist2(x, z, 0, 88);
  h = lerp(h * .4 + .2, h, smooth(14, 30, dm));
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
  // world border mountains
  const e = Math.max(Math.abs(x), Math.abs(z));
  h += smooth(WORLD_HALF - 22, WORLD_HALF - 2, e) * 14 * (.6 + fbm(x * .05, z * .05, 2) * .8);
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
World.resolve = function (x, z, r, gateOpen) {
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
  // world bounds
  const lim = WORLD_HALF - 16;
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
    // forest floor reddish tint
    const df = dist2(x, z, -40, 38);
    if (mat === MAT.GRASS && df < 36) c = mixc(c, hex(0x5b6a3a), smooth(36, 10, df) * .45);
    return { c: [c[0], c[1], c[2], dirt], mat };
  };
  for (let j = 0; j < N - 1; j++) {
    for (let i = 0; i < N - 1; i++) {
      const x = i - WORLD_HALF, z = j - WORLD_HALF;
      const p00 = [x, hm[j * N + i], z], p10 = [x + 1, hm[j * N + i + 1], z], p01 = [x, hm[(j + 1) * N + i], z + 1], p11 = [x + 1, hm[(j + 1) * N + i + 1], z + 1];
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
  const W = World;
  const prop = (P, x, y, z, rx, ry, rz, sx, sy, sz, col, mat) => geoAt(x, z).add(P, x, y, z, rx, ry, rz, sx, sy, sz, col, mat);
  const okSpot = (x, z, rRoad = 3.5) => roadDist(x, z) > rRoad && lakeVal(x, z) > 1.25 && !onBridge(x, z) && Math.max(Math.abs(x), Math.abs(z)) < WORLD_HALF - 18;

  // ----- trees -----
  const tree = (x, z, s, kind) => {
    const y = World.h(x, z) - .2;
    const bark = mulc(hex(0x4a3328), .8 + r() * .4);
    if (kind === 'dead') {
      const bc = hex(0x8c8a86);
      prop(PRIM.cyl6, x, y, z, 0, r() * 6, 0, .35 * s, 4.2 * s, .35 * s, bc, MAT.BONE);
      for (let k = 0; k < 4; k++) {
        const a = r() * TAU, hh = (2 + r() * 2) * s;
        prop(PRIM.cyl6, x, y + hh, z, .9 + r() * .4, a, 0, .14 * s, 1.8 * s, .14 * s, bc, MAT.BONE);
      }
      W.addCircle(x, z, .45 * s, 'tree');
      return;
    }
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
    W.addCircle(x, z, .55 * s, 'tree');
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
  const out = [], h = World.CH / 2 + 4;
  for (const c of World.chunks) if (Math.abs(c.cx - x) < rad + h && Math.abs(c.cz - z) < rad + h) out.push(c);
  return out;
};

World.regionAt = function (x, z) {
  let best = null, bd = 1e9;
  for (const r of REGIONS) { const d = dist2(x, z, r.x, r.z) / r.r; if (d < 1 && d < bd) { bd = d; best = r; } }
  return best;
};
