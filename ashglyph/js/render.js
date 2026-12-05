'use strict';
// ============================================================
//  ASHGLYPH — renderer: 3D scene -> glyph G-buffer -> ASCII
// ============================================================

const MAT_GLSL = Object.entries(MAT).map(([k, v]) => `#define M_${k} ${v}`).join('\n');

// glyph rows of the atlas (sorted rows get ordered by ink coverage)
const GLYPH_ROWS = [
  /* 0 DENS  */ { s: true, g: ".'`,:-;~=+*!ilrcvxzo%#&8@WM" },
  /* 1 GRASS */ { s: false, blade: true, g: [".", ",", "'", "`", "·", ":", "\"", ";"] }, // 0-11 blades, 12-23 tufts (drawn), 24-31 stubble
  /* 2 LEAF  */ { s: true, g: "~:;rczsxvnueaoqpdbgQ%&8@#" },
  /* 3 STONE */ { s: true, g: ".,:;-=+*%#&8@" },
  /* 4 FIRE  */ { s: true, g: ".,'`^~*+xX%#@" },
  /* 5 WATER */ { s: false, g: [".", "-", "~", "~", "≈"] },
  /* 6 RUNE  */ { s: false, g: "ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒᛖᛗᛚᛜᛞᛟ", fb: "ΨΦΩΔΞΛΣΠΓΘ¥§ƒ†‡∆∑∏" },
  /* 7 FLOWER*/ { s: true, g: [".", "°", "o", "*", "O", "@"] },
  /* 8 LINE  */ { s: false, g: ["─", "╱", "│", "╲", "·", "•", "+", "×"] },
  /* 9 METAL */ { s: true, g: ".:-=+*#%8&@MWB" },
  /*10 BONE  */ { s: true, g: ".:;()[]{}0OQ@" },
  /*11 GHOST */ { s: true, g: ["░", "▒", "▓", "█"] },
  /*12 BLOOD */ { s: true, g: ".,;:%&@" },
  /*13 ICE   */ { s: true, g: ".'^:+*AV#" },
  /*14 SYM   */ { s: false, g: ["*", "+", "x", ".", "°", "·", "o", "†", "§", "¤", "ø", "∆", "•", "^", "~", "!", "?", "#", "@", "%", "&", "Ø", "÷", "×", "≈", "◊", "Ж", "Ѫ", "ψ", "Ω", "∞", "☼"] },
  /*15 CLOTH */ { s: true, g: ".:;irxXH#" },
];
const SYM = {}; GLYPH_ROWS[14].g.forEach((c, i) => SYM[c] = i);
const symCode = (c, row = 14) => (row * 32 + (row === 14 ? (SYM[c] ?? 0) : c));

// wind shared by grass (fragment), foliage sway (vertex) and swaying shadows
const WIND_GLSL = `
uniform float u_wind;
const vec2 WDIR = vec2(.893, -.45);
float wh(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float wn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(wh(i),wh(i+vec2(1,0)),f.x), mix(wh(i+vec2(0,1)),wh(i+vec2(1,1)),f.x), f.y); }
// travelling gust fronts rolling across the land
// slow wind zones: whole fields fall still while others are combed flat
float windZone(vec2 p, float t){ return .2 + .8*smoothstep(.3, .62, wn(p*.012 + vec2(13.1 + t*.011, 7.7 - t*.006))); }
float gustAt(vec2 p, float t){ vec2 q = p*.055 - WDIR*t*.45; return smoothstep(.36, .8, wn(q)*.68 + wn(q*2.6+3.7)*.32) * windZone(p, t); }
vec2 windSway(vec3 p, float t, float w){
  float g = gustAt(p.xz, t);
  float s = u_wind*(.2 + g*.95) + sin(t*1.7 + dot(p.xz, WDIR)*.45 + w*2.)*(.08 + g*.2);
  vec2 d = WDIR*s + vec2(sin(t*3.3 + p.y*2.3 + p.x*1.1), cos(t*2.9 + p.y*1.9 + p.z))*(.05 + g*.07);
  return d*w;
}`;
// identical displacement in the scene and shadow passes (otherwise canopies self-shadow)
const SWAY_GLSL = `
uniform vec3 u_pp;
uniform vec4 u_tr[8];
vec3 swayed(vec3 wp, float w){
  vec2 d = windSway(wp, u_time, w);
  float low = smoothstep(2.4, .6, wp.y - u_pp.y);
  for (int i=0;i<8;i++){ vec4 t = u_tr[i]; if (t.w <= 0.) continue;
    vec2 q = wp.xz - t.xy; float r = length(q);
    d += q/(r+1e-3) * smoothstep(t.z*1.5, t.z*.3, r) * t.w * .6 * min(w, 1.) * low; }
  return wp + vec3(d.x, -dot(d,d)*.25, d.y);
}`;

const SCENE_VS = `#version 300 es
${MAT_GLSL}
layout(location=0) in vec3 a_pos;
layout(location=1) in vec3 a_nrm;
layout(location=2) in vec4 a_col;
layout(location=3) in float a_mat;
uniform mat4 u_vp, u_model;
uniform vec4 u_tint;
uniform float u_mat, u_time, u_sway;
${WIND_GLSL}
${SWAY_GLSL}
out vec3 v_wp; out vec3 v_n; out vec4 v_col; flat out float v_mat; out float v_emis;
void main(){
  vec4 wp = u_model * vec4(a_pos,1.);
  float m = u_mat < 0. ? a_mat : u_mat;
  int mi = int(m+.5);
  // foliage: per-vertex sway weight lives in colour alpha (0 at the root)
  if (u_sway > .5 && a_col.a > 0. && (mi == M_LEAF || mi == M_BARK || mi == M_BONE)) {
    wp.xyz = swayed(wp.xyz, a_col.a);
  }
  v_wp = wp.xyz; v_n = mat3(u_model) * a_nrm;
  v_col = vec4(a_col.rgb * u_tint.rgb, a_col.a); v_mat = m; v_emis = u_tint.a;
  gl_Position = u_vp * wp;
}`;

const SCENE_FS = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
${MAT_GLSL}
in vec3 v_wp; in vec3 v_n; in vec4 v_col; flat in float v_mat; in float v_emis;
uniform sampler2DShadow u_shadow; uniform mat4 u_lvp; uniform float u_shadowOn;
uniform vec3 u_moonDir, u_moonCol, u_amb, u_viewDir, u_player, u_pp;
uniform float u_cutR;
uniform vec2 u_camRight, u_camFwd;
uniform vec4 u_lp[24]; uniform vec4 u_lc[24]; uniform int u_nl;
uniform vec4 u_tr[8];
uniform float u_time, u_darkR, u_darkMin;
${WIND_GLSL}
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
float h13(vec3 p){ p = fract(p*.1031); p += dot(p, p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float h12(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h12(i),h12(i+vec2(1,0)),f.x), mix(h12(i+vec2(0,1)),h12(i+vec2(1,1)),f.x), f.y); }
float shadowAt(vec3 wp, vec3 n){
  vec4 lp = u_lvp * vec4(wp + n*.12, 1.);
  vec3 c = lp.xyz*.5+.5;
  if (c.x<0.||c.y<0.||c.x>1.||c.y>1.||c.z>1.) return 1.;
  vec2 ts = 1./vec2(textureSize(u_shadow,0));
  float b = .0025, s = 0.;
  s += texture(u_shadow, vec3(c.xy+vec2(-.7,-.7)*ts, c.z-b));
  s += texture(u_shadow, vec3(c.xy+vec2(.7,-.7)*ts, c.z-b));
  s += texture(u_shadow, vec3(c.xy+vec2(-.7,.7)*ts, c.z-b));
  s += texture(u_shadow, vec3(c.xy+vec2(.7,.7)*ts, c.z-b));
  return s*.25;
}
void main(){
  int m = int(v_mat+.5);
  vec3 base = v_col.rgb;
  vec3 N = normalize(v_n);
  float noise = h13(floor(v_wp*14.)+.5);
  bool inCut = false;
  if (u_cutR > 0. && (m == M_LEAF || m == M_BARK || m == M_BONE || m == M_STONE) && v_wp.y > u_pp.y + .5) {
    vec3 dp = v_wp - u_pp - vec3(0.,1.,0.);
    float along = dot(dp, -u_viewDir);
    float sd = length(dp + u_viewDir*along);
    if (along > .8) { float k = smoothstep(u_cutR, u_cutR*.45, sd); if (noise < k*.9) discard; inCut = k > .05; }
  }
  float param = noise, emis = 0.;
  vec3 col;
  float trampleDark = 0.;
  if (m == M_GRASS) {
    float dirt = v_col.a + (vn(v_wp.xz*.9)-.5)*.55 + (noise-.5)*.3;
    if (dirt > .5) { m = M_DIRT; base = mix(vec3(.33,.27,.2), vec3(.2,.16,.13), noise); }
    else {
      float g = gustAt(v_wp.xz, u_time), z = windZone(v_wp.xz, u_time);
      // rolling ripples inside a gust, like a hand combing a field
      float wave = .5 + .5*sin(dot(v_wp.xz, WDIR)*1.3 - u_time*3.6 + vn(v_wp.xz*.27)*4.);
      float blade = h12(floor(v_wp.xz*4.3) + 17.);
      float s = u_wind*(.1 + g*(1.05 + wave*.85)) + sin(u_time*(1.5 + blade*.9) + dot(v_wp.xz, WDIR)*.6 + blade*6.28)*(.07 + z*.1 + g*.22);
      vec2 bend = WDIR*s + vec2(-WDIR.y, WDIR.x)*sin(u_time*1.3 + v_wp.x*.5 + v_wp.z*.3 + blade*3.)*(.06 + g*.12)
                + (vec2(vn(v_wp.xz*1.9), vn(v_wp.zx*1.9+7.))-.5)*.7 + (vec2(blade, fract(blade*7.31))-.5)*.55*(1. - g*.6);
      for (int i=0;i<8;i++){ vec4 t=u_tr[i]; if (t.w<=0.) continue;
        vec2 d = v_wp.xz - t.xy; float r = length(d);
        float k = smoothstep(t.z, t.z*.2, r)*t.w;
        bend += d/(r+1e-3)*k*2.6; trampleDark = max(trampleDark, k*smoothstep(t.z*.9,t.z*.3,r)); }
      float sx = dot(bend, u_camRight), sy = dot(bend, u_camFwd);
      float lean = atan(sx, 1. + abs(sy)*.35);
      param = clamp(.5 - lean/3.14159, 0., 1.);
      // a gust turns blades over and shows their pale undersides
      float sheen = g*(.35 + .65*wave);
      base *= (.62 + noise*.62) * (.86 + blade*.3);
      base = mix(base, base*1.7 + vec3(.06,.09,.06), clamp(sheen*u_wind*.9, 0., 1.));
      base *= .6 + .4*z;
      N = normalize(N*vec3(1.35, 1., 1.35) + vec3(bend.x*.12, 0., bend.y*.12)); // keep the hill's slope so relief catches the moon
      if (noise > .993) { m = M_FLOWER; base = vec3(1.,.42,.12); }
      else if (noise > .982 && vn(v_wp.xz*.35+11.) > .45) { m = M_FLOWER; base = vec3(.78,.86,.82)*.8; }
    }
  }
  if (m == M_WATER && v_col.a > .99) {
    // the Moonless Sea: swells, a moonlit path and surf breaking on the cliffs (alpha-1 = surf weight)
    vec2 p = v_wp.xz;
    float prox = clamp(v_col.a - 1., 0., 1.);
    float s1 = sin(dot(p, vec2(.23,.31)) - u_time*.9), s2 = sin(dot(p, vec2(-.41,.17)) - u_time*1.3 + 1.7), s3 = sin(dot(p, vec2(.7,-.52)) + u_time*1.9);
    vec2 q = p - u_player.xz;
    float lat = dot(q, u_camRight), alo = dot(q, u_camFwd);
    float path = smoothstep(4.5, 0., abs(lat + s1*.8 + s3*.4)) * smoothstep(-6., 8., alo);
    float sp = smoothstep(.8, 1., sin(p.x*2.1 + s2*3. + u_time*1.7) * sin(p.y*1.7 - s1*3. + u_time*1.2)) * step(.55, noise);
    float glint = path*sp*.9;
    float crest = smoothstep(.55, 1., s1*.6 + s2*.3 + s3*.25);
    float band = sin(prox*11. - u_time*1.7 + vn(p*.5)*3.);
    float foam = prox*prox*(.45 + .55*smoothstep(.2, .9, band)) + smoothstep(.82, 1., prox)*.55;
    foam *= .55 + .45*vn(p*2.3 + vec2(u_time*.4, -u_time*.3));
    col = base*(u_amb*2.6 + u_moonCol*.5*(.6 + .4*s1)) + vec3(.14,.22,.3)*crest*(1. - foam) + vec3(.8,.88,1.)*glint*1.3 + vec3(.6,.7,.78)*foam;
    param = clamp(.6 + crest*.35 - smoothstep(.3, -.9, s1*.6 + s2*.4)*.3 + (noise-.5)*.12 + foam*.3, 0., 1.);
    emis = glint*.5 + foam*.15;
  } else if (m == M_WATER) {
    vec2 p = v_wp.xz;
    float w1 = sin(p.x*1.1 + u_time*1.3 + sin(p.y*.6)*1.5), w2 = sin(p.y*1.5 - u_time*1.1 + p.x*.35);
    vec3 Nw = normalize(vec3(w1*.09 + (noise-.5)*.12, 1., w2*.09 + (h13(floor(v_wp*9.)+3.1)-.5)*.12));
    vec3 Rv = reflect(u_viewDir, Nw);
    float moon = pow(max(dot(Rv, -u_moonDir), 0.), 90.);
    float sh = u_shadowOn > .5 ? shadowAt(v_wp, vec3(0,1,0)) : 1.;
    col = base*(u_amb*1.6 + u_moonCol*.25) + vec3(.85,.92,1.)*moon*2.2*sh;
    for (int i=0;i<24;i++){ if(i>=u_nl) break; vec3 d = u_lp[i].xyz - v_wp; float dl = length(d);
      float att = clamp(1.-dl/(u_lp[i].w*1.4),0.,1.); col += u_lc[i].rgb*u_lc[i].a*att*att*.5*(.5+.5*w1); }
    vec2 up2 = -u_camFwd; // camFwd points up-screen on the ground
    vec2 mc = u_player.xz - up2*7.5;
    vec2 q = v_wp.xz - mc + vec2(w1, w2)*.22;
    float md = length(q);
    float disk = smoothstep(3.3, 2.9, md);
    float crater = vn(q*1.1 + 5.) * .8 + vn(q*2.7) * .4;
    float lit = smoothstep(-1.2, 1.4, q.x*.6 + q.y*.8 + 1.);
    col += vec3(.82,.88,1.)*disk*(1.25 - crater*.55)*lit*1.5 * sh;
    param = fract(w1*.25 + .5 + noise*.2);
    emis = moon*.5 + disk*lit*.45;
  } else if (m == M_FIRE || m == M_RUNE || m == M_GHOST || m == M_SLASH || m == M_BOLT || m == M_SYM || m == M_VOID) {
    emis = v_emis + v_col.a;
    col = base * (m == M_VOID ? 1. : (.6 + emis*.5));
    if (m == M_SLASH || m == M_BOLT) param = v_n.x;
    if (m == M_GHOST) { float f = .75 + .25*sin(u_time*6. + v_wp.y*4.); col *= f; }
  } else {
    float sh = u_shadowOn > .5 ? shadowAt(v_wp, N) : 1.;
    float nd = max(dot(N, -u_moonDir), 0.);
    vec3 light = u_amb + u_moonCol * nd * sh;
    for (int i=0;i<24;i++){ if(i>=u_nl) break; vec3 d = u_lp[i].xyz - v_wp; float dl = length(d);
      float att = clamp(1.-dl/u_lp[i].w,0.,1.); att *= att;
      light += u_lc[i].rgb*u_lc[i].a*att*(max(dot(N, d/dl),0.)*.7+.3); }
    if (m == M_LEAF || m == M_FLOWER) col = base * dot(light, vec3(.4,.4,.2)) * 1.45;
    else col = base*light;
    if (m == M_LEAF) col *= 1. + .22*sin(u_time*5.5 + noise*25.)*(.25 + gustAt(v_wp.xz, u_time));
    // moonlit rim so silhouettes read against the ground
    if (m != M_DIRT && m != M_ASH && m != M_FLOWER && !(m == M_STONE && N.y > .75)) {
      float fres = pow(1. - clamp(dot(N, -u_viewDir), 0., 1.), 2.6);
      col += (base*.7 + vec3(.06,.08,.12)) * u_moonCol * fres * (m == M_LEAF ? .45 : .9);
    }
    if (m == M_METAL || m == M_GOLD || m == M_ICE || m == M_BONE) {
      vec3 H = normalize(-u_moonDir - u_viewDir);
      col += pow(max(dot(N,H),0.), 20.) * u_moonCol * sh * (m == M_BONE ? .3 : .9);
    }
    col *= 1. - trampleDark*.55;
    emis = v_emis;
    col += base*v_emis;
  }
  // relief cues: high ground holds the moonlight, mist pools in the hollows and at the foot of the sea cliffs
  if (m == M_GRASS || m == M_DIRT || m == M_STONE || m == M_ASH || m == M_FLOWER) {
    col *= .8 + .34*smoothstep(-3., 7., v_wp.y);
    float mist = smoothstep(.6, -3.8, v_wp.y) * (.5 + .5*vn(v_wp.xz*.13 + vec2(u_time*.05, -u_time*.03)));
    col = mix(col, vec3(.1,.13,.17), mist*.5);
  }
  float fd = length(v_wp.xz - u_player.xz);
  col *= mix(1., u_darkMin, smoothstep(u_darkR*.55, u_darkR*1.5, fd));
  o0 = vec4(col, float(m)/255.);
  float dz = inCut ? 1. : clamp(dot(v_wp - u_player, u_viewDir)/60. + .5, 0., .995);
  o1 = vec4(noise, param, clamp(emis*.25,0.,1.), dz);
}`;

const SHADOW_VS = `#version 300 es
${MAT_GLSL}
layout(location=0) in vec3 a_pos;
layout(location=2) in vec4 a_col;
layout(location=3) in float a_mat;
uniform mat4 u_vp, u_model;
uniform float u_time, u_sway;
${WIND_GLSL}
${SWAY_GLSL}
void main(){
  vec4 wp = u_model * vec4(a_pos,1.);
  int mi = int(a_mat+.5);
  if (u_sway > .5 && a_col.a > 0. && (mi == M_LEAF || mi == M_BARK || mi == M_BONE)) wp.xyz = swayed(wp.xyz, a_col.a);
  gl_Position = u_vp * wp;
}`;
const SHADOW_FS = `#version 300 es
precision mediump float; out vec4 o; void main(){ o = vec4(1.); }`;

const POINT_VS = `#version 300 es
layout(location=0) in vec3 a_pos;
layout(location=1) in vec4 a_col;
layout(location=2) in vec3 a_p;
uniform mat4 u_vp; uniform float u_pscale; uniform vec3 u_player, u_viewDir;
out vec4 v_col; flat out vec3 v_p; out float v_d;
void main(){ v_col = a_col; v_p = a_p; v_d = clamp(dot(a_pos - u_player, u_viewDir)/60. + .5, 0., .995); gl_PointSize = max(1., a_p.x*u_pscale); gl_Position = u_vp * vec4(a_pos,1.); }`;
const POINT_FS = `#version 300 es
precision highp float;
in vec4 v_col; flat in vec3 v_p; in float v_d;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){
  float idx = mod(v_p.z, 32.), row = floor(v_p.z/32.);
  o0 = vec4(v_col.rgb, v_p.y/255.);
  o1 = vec4(idx/31., row/15., clamp(v_col.a*.25,0.,1.), v_d);
}`;

const FS_VS = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position = vec4(p*2.-1., 0., 1.); }`;

const EXTRACT_FS = `#version 300 es
precision highp float;
uniform sampler2D u_g0, u_g1; out vec4 o;
void main(){ ivec2 c = ivec2(gl_FragCoord.xy); vec4 a = texelFetch(u_g0,c,0); vec4 b = texelFetch(u_g1,c,0);
  float e = b.b*4.; o = vec4(a.rgb*min(e,2.5)*.55, 1.); }`;
const BLUR_FS = `#version 300 es
precision highp float;
uniform sampler2D u_src; uniform vec2 u_dir; out vec4 o;
void main(){ vec2 ts = 1./vec2(textureSize(u_src,0)); vec2 uv = gl_FragCoord.xy*ts;
  vec3 s = texture(u_src,uv).rgb*.227;
  s += (texture(u_src,uv+u_dir*ts*1.38).rgb + texture(u_src,uv-u_dir*ts*1.38).rgb)*.316;
  s += (texture(u_src,uv+u_dir*ts*3.23).rgb + texture(u_src,uv-u_dir*ts*3.23).rgb)*.07;
  o = vec4(s,1.); }`;

const GLYPH_FS = `#version 300 es
precision highp float; precision highp int;
${MAT_GLSL}
uniform sampler2D u_g0, u_g1, u_bloom, u_atlas;
uniform ivec2 u_cell; uniform vec2 u_off; uniform vec2 u_res;
uniform int u_rowLen[16];
uniform float u_time, u_flash, u_lowhp, u_desat, u_fade, u_bloomK, u_shake;
uniform vec3 u_flashCol;
out vec4 o;
float h12(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
int ramp(int row, float v){ int n = u_rowLen[row]; return clamp(int(v*float(n)), 0, n-1); }
void main(){
  vec2 fp = gl_FragCoord.xy + u_off + vec2(u_cell);
  ivec2 c = ivec2(floor(fp / vec2(u_cell)));
  ivec2 lp = ivec2(fp) - c*u_cell;
  vec4 a = texelFetch(u_g0, c, 0), b = texelFetch(u_g1, c, 0);
  int m = int(a.a*255.+.5);
  vec3 col = a.rgb;
  float L = max(max(col.r,col.g),col.b);
  float n = b.r, lum = pow(L, .8), d = (n-.5)*.2;
  int row = -1, idx = 0; float gain = 1.15, fill = .05;
  if (m == M_NONE) { row = -1; }
  else if (m == M_GRASS) {
    if (L < .016 + n*.03) row = -1;
    else { row = 1; gain = 1.5; fill = .05;
      idx = L < .05 + n*.05 ? 24 + int(fract(n*13.7)*7.99) : clamp(int(b.g*12.), 0, 11) + (fract(n*7.13) > .45 ? 12 : 0); }
  }
  else if (m == M_SLASH || m == M_BOLT) {
    int k = int(floor(b.g*4.+.5)) % 4;
    row = 8; idx = k; gain = 2.; fill = .2; if (L < .05) row = -1;
  }
  else if (m == M_DIRT || m == M_ASH) { if (L < .06 + n*.1) row=-1; else { row = 0; idx = ramp(0, lum*.38 + d*.5); fill=.025; gain = 1.0; } }
  else if (m == M_STONE) { if (L < .035 + n*.03) row=-1; else { row = 3; idx = ramp(3, lum*1.1 + d); fill = .04; } }
  else if (m == M_LEAF) { if (L < .03) row=-1; else { row = 2; idx = ramp(2, lum*.85 + (n-.5)*.45); gain = 1.25; } }
  else if (m == M_BARK) { if (L < .03) row=-1; else { row = 0; idx = ramp(0, lum*.9 + d); } }
  else if (m == M_CLOTH || m == M_SKIN) { if (L < .025) row=-1; else { row = 15; idx = ramp(15, lum*1.1 + d); fill=.08; } }
  else if (m == M_METAL || m == M_GOLD) { if (L < .02) row=-1; else { row = 9; idx = ramp(9, lum*1.2 + d*.6); fill=.1; gain = 1.25; } }
  else if (m == M_BONE) { if (L < .025) row=-1; else { row = 10; idx = ramp(10, lum*1.1 + d); fill = .07; } }
  else if (m == M_WATER) { if (L < .035 + n*.06 && b.b < .05) row=-1; else { row = 5; idx = ramp(5, lum*.3 + b.g*.75); gain = 1.5; fill=.05; if (b.b > .08) { row = 9; idx = ramp(9, lum*1.1 + d); gain = 1.7; } } }
  else if (m == M_FIRE || m == M_VOID) { row = 4; idx = ramp(4, lum*1.05 + d); gain = 1.6; fill = .14; }
  else if (m == M_RUNE) { row = 6; idx = int(fract(n + floor(u_time*5. + n*7.)*.618)*float(u_rowLen[6])); gain = 1.7; fill = .12; }
  else if (m == M_FLOWER) { row = 7; idx = ramp(7, lum*.8 + n*.4); gain = 1.5; }
  else if (m == M_GHOST) { row = 11; idx = ramp(11, lum*.9); gain = 1.2; fill = .1; }
  else if (m == M_BLOOD) { row = 12; idx = ramp(12, lum*1.2 + d); gain = 1.3; }
  else if (m == M_ICE) { row = 13; idx = ramp(13, lum*1.1 + d); gain = 1.4; fill = .1; }
  else if (m == M_SYM) { row = int(b.g*15.+.5); idx = min(int(b.r*31.+.5), u_rowLen[row]-1); gain = 1.6; fill = .05; }
  float cov = 0.;
  if (row >= 0) {
    ivec2 ap = ivec2(idx*u_cell.x + lp.x, (row+1)*u_cell.y - 1 - lp.y);
    cov = texelFetch(u_atlas, ap, 0).r;
  }
  vec3 hue = col / max(L, 1e-4);
  float inten = clamp(pow(L, .65) * gain, 0., 2.2);
  vec3 outc = hue * inten * cov + col * fill;
  ivec2 cm = textureSize(u_g1, 0) - 1;
  float dn = min(min(texelFetch(u_g1, clamp(c+ivec2(1,0), ivec2(0), cm), 0).a, texelFetch(u_g1, clamp(c-ivec2(1,0), ivec2(0), cm), 0).a),
                 min(texelFetch(u_g1, clamp(c+ivec2(0,1), ivec2(0), cm), 0).a, texelFetch(u_g1, clamp(c-ivec2(0,1), ivec2(0), cm), 0).a));
  float edge = smoothstep(.016, .036, b.a - dn);
  outc *= 1. - .85*edge;
  vec2 uv = gl_FragCoord.xy / u_res;
  vec2 buv = (gl_FragCoord.xy + u_off + vec2(u_cell)) / (vec2(textureSize(u_bloom,0)) * vec2(u_cell));
  outc += texture(u_bloom, buv).rgb * u_bloomK;
  // post
  vec2 q = uv - .5; float r = length(q*vec2(u_res.x/u_res.y, 1.));
  outc *= mix(1., smoothstep(1.25, .25, r), .75);
  outc += vec3(.015,.018,.03) * (1.-r);
  float pulse = .5 + .5*sin(u_time*5.);
  outc = mix(outc, outc*vec3(1.15,.45,.4) + vec3(.3,0.,0.)*smoothstep(.35,1.,r)*pulse, u_lowhp*(.15 + .55*smoothstep(.25,.95,r)));
  float g = dot(outc, vec3(.3,.55,.15));
  outc = mix(outc, vec3(g)*vec3(1.,.85,.8), u_desat);
  outc += u_flashCol * u_flash;
  outc += (h12(gl_FragCoord.xy + fract(u_time)*91.) - .5) * .035;
  outc *= 1. - u_fade;
  o = vec4(outc, 1.);
}`;

// ---------------- geometry building ----------------
class Geo {
  constructor() { this.v = []; }
  get count() { return this.v.length / 11; }
  tri(p0, p1, p2, col, mat, nrm) {
    let nx, ny, nz;
    if (nrm) { nx = nrm[0]; ny = nrm[1]; nz = nrm[2]; }
    else {
      const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
      const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
      nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    }
    const a = col[3] ?? 0, sw = Geo.sway;
    for (const p of [p0, p1, p2]) {
      const aa = sw ? sw.k * Math.pow(clamp((p[1] - sw.y0) / sw.h, 0, 1.4), sw.e) + 1e-3 : (p[3] ?? a);
      this.v.push(p[0], p[1], p[2], nx, ny, nz, col[0], col[1], col[2], aa, mat);
    }
  }
  // add a unit primitive transformed by matrix
  prim(P, mtx, col, mat) {
    for (let i = 0; i < P.length; i += 9) {
      const a = m4xform(mtx, P[i], P[i + 1], P[i + 2]);
      const b = m4xform(mtx, P[i + 3], P[i + 4], P[i + 5]);
      const c = m4xform(mtx, P[i + 6], P[i + 7], P[i + 8]);
      this.tri(a, b, c, col, mat);
    }
  }
  add(P, tx, ty, tz, rx, ry, rz, sx, sy, sz, col, mat) {
    m4trs(_tmpM, tx, ty, tz, rx, ry, rz, sx, sy, sz); this.prim(P, _tmpM, col, mat);
  }
}

Geo.sway = null; // {y0, h, k, e}: while set, vertices get a wind weight by height

// unit primitives as flat triangle lists (CCW, outward)
const PRIM = (() => {
  const P = {};
  const quad = (out, a, b, c, d) => { out.push(...a, ...b, ...c, ...a, ...c, ...d); };
  { // box -0.5..0.5
    const o = [], h = .5;
    const v = (x, y, z) => [x * h, y * h, z * h];
    quad(o, v(-1, -1, 1), v(1, -1, 1), v(1, 1, 1), v(-1, 1, 1));
    quad(o, v(1, -1, -1), v(-1, -1, -1), v(-1, 1, -1), v(1, 1, -1));
    quad(o, v(1, -1, 1), v(1, -1, -1), v(1, 1, -1), v(1, 1, 1));
    quad(o, v(-1, -1, -1), v(-1, -1, 1), v(-1, 1, 1), v(-1, 1, -1));
    quad(o, v(-1, 1, 1), v(1, 1, 1), v(1, 1, -1), v(-1, 1, -1));
    quad(o, v(-1, -1, -1), v(1, -1, -1), v(1, -1, 1), v(-1, -1, 1));
    P.box = o;
  }
  // frustum: bottom radius rb at y=0, top radius rt at y=1
  P.frustum = (n, rb, rt, caps = true) => {
    const o = [];
    for (let i = 0; i < n; i++) {
      const a0 = i / n * TAU, a1 = (i + 1) / n * TAU;
      const b0 = [Math.sin(a0) * rb, 0, Math.cos(a0) * rb], b1 = [Math.sin(a1) * rb, 0, Math.cos(a1) * rb];
      const t0 = [Math.sin(a0) * rt, 1, Math.cos(a0) * rt], t1 = [Math.sin(a1) * rt, 1, Math.cos(a1) * rt];
      if (rt > 0.0001) quad(o, b0, b1, t1, t0); else o.push(...b0, ...b1, ...t0);
      if (caps) {
        o.push(0, 0, 0, ...b1, ...b0);
        if (rt > 0.0001) o.push(0, 1, 0, ...t0, ...t1);
      }
    }
    return o;
  };
  P.cyl = P.frustum(8, .5, .5);
  P.cyl6 = P.frustum(6, .5, .5);
  P.cone = P.frustum(8, .5, 0);
  P.cone4 = P.frustum(4, .5, 0);
  { // icosphere radius .5
    const t = (1 + Math.sqrt(5)) / 2;
    let verts = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
    let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    const norm = v => { const l = Math.hypot(...v); return v.map(x => x / l * .5); };
    verts = verts.map(norm);
    const sub = () => {
      const cache = {}, nf = [];
      const mid = (a, b) => {
        const k = a < b ? a + '_' + b : b + '_' + a;
        if (cache[k] !== undefined) return cache[k];
        const va = verts[a], vb = verts[b];
        verts.push(norm([(va[0] + vb[0]) / 2, (va[1] + vb[1]) / 2, (va[2] + vb[2]) / 2]));
        return cache[k] = verts.length - 1;
      };
      for (const [a, b, c] of faces) { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
      faces = nf;
    };
    const ico0 = []; for (const f of faces) for (const i of f) ico0.push(...verts[i]);
    P.ico0 = ico0;
    sub();
    P.icoVerts = verts.slice(); P.icoFaces = faces.slice();
    const o = []; for (const f of faces) for (const i of f) o.push(...verts[i]);
    P.sphere = o;
  }
  // jittered rock from ico
  P.rock = (seed) => {
    const r = mulberry(seed);
    const vs = P.icoVerts.map(v => { const s = .75 + r() * .5; return [v[0] * s, v[1] * s * (.7 + r() * .3), v[2] * s]; });
    const o = []; for (const f of P.icoFaces) for (const i of f) o.push(...vs[i]);
    return o;
  };
  // octahedron diamond (height 1, radius .5)
  P.diamond = (() => {
    const o = [], top = [0, 1, 0], bot = [0, 0, 0], m = .5;
    const ring = [[.5, m, 0], [0, m, .5], [-.5, m, 0], [0, m, -.5]];
    for (let i = 0; i < 4; i++) { const a = ring[i], b = ring[(i + 1) % 4]; o.push(...a, ...top, ...b); o.push(...b, ...bot, ...a); }
    return o;
  })();
  // flat ring (annulus) on y=0, inner ri, outer 0.5
  P.ring = (n, ri) => {
    const o = [];
    for (let i = 0; i < n; i++) {
      const a0 = i / n * TAU, a1 = (i + 1) / n * TAU;
      const p0 = [Math.sin(a0) * ri, 0, Math.cos(a0) * ri], p1 = [Math.sin(a1) * ri, 0, Math.cos(a1) * ri];
      const q0 = [Math.sin(a0) * .5, 0, Math.cos(a0) * .5], q1 = [Math.sin(a1) * .5, 0, Math.cos(a1) * .5];
      o.push(...p0, ...q0, ...q1, ...p0, ...q1, ...p1);
    }
    return o;
  };
  P.disc = (n) => { const o = []; for (let i = 0; i < n; i++) { const a0 = i / n * TAU, a1 = (i + 1) / n * TAU; o.push(0, 0, 0, Math.sin(a0) * .5, 0, Math.cos(a0) * .5, Math.sin(a1) * .5, 0, Math.cos(a1) * .5); } return o; };
  P.ring32 = P.ring(32, .38);
  P.ringThin = P.ring(40, .46);
  P.disc24 = P.disc(24);
  return P;
})();

// ---------------- renderer ----------------
const R = {
  gl: null, canvas: null, dpr: 1, cw: 8, ch: 12, cols: 0, rows: 0, bw: 0, bh: 0, W: 0, H: 0,
  density: 1, shadowSize: 2048, shadowsOn: true,
  meshes: {}, queue: [], lights: [], tramplers: [],
  cam: { tx: 0, ty: 0, tz: 0, yaw: Math.PI * .25, pitch: .92, zoom: 15, k: 0.02,
    vp: m4(), view: m4(), proj: m4(), right: [1, 0, 0], up: [0, 1, 0], fwd: [0, 0, -1], snapOff: [0, 0] },
  post: { flash: 0, flashCol: [1, 1, 1], lowhp: 0, desat: 0, fade: 0, bloom: 1.0 },
  env: { moonDir: [0, 0, 0], moonCol: [.5, .6, .8], amb: [.05, .06, .1], darkR: 18, darkMin: .3 },
  time: 0,
  stats: { draws: 0 },
};

R.init = function (canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL2 недоступний');
  R.gl = gl; R.canvas = canvas;
  const mk = (vs, fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Shader: ' + gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Link: ' + gl.getProgramInfoLog(p));
    const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const inf = gl.getActiveUniform(p, i); const nm = inf.name.replace('[0]', ''); u[nm] = gl.getUniformLocation(p, inf.name); }
    return { p, u };
  };
  R.P = {
    scene: mk(SCENE_VS, SCENE_FS), shadow: mk(SHADOW_VS, SHADOW_FS), points: mk(POINT_VS, POINT_FS),
    extract: mk(FS_VS, EXTRACT_FS), blur: mk(FS_VS, BLUR_FS), glyph: mk(FS_VS, GLYPH_FS),
  };
  R.emptyVAO = gl.createVertexArray();
  // unit meshes for actors
  for (const k of ['box', 'cyl', 'cyl6', 'cone', 'cone4', 'sphere', 'ico0', 'diamond', 'ring32', 'ringThin', 'disc24']) {
    const g = new Geo(); g.prim(PRIM[k], m4(), [1, 1, 1, 0], 0); R.meshes[k] = R.mesh(g);
  }
  R.dyn = { geo: new Geo(), vao: gl.createVertexArray(), buf: gl.createBuffer(), n: 0 };
  R.setupVAO(R.dyn.vao, R.dyn.buf);
  R.pts = { data: new Float32Array(10 * 20000), n: 0, vao: gl.createVertexArray(), buf: gl.createBuffer() };
  gl.bindVertexArray(R.pts.vao); gl.bindBuffer(gl.ARRAY_BUFFER, R.pts.buf);
  gl.bufferData(gl.ARRAY_BUFFER, R.pts.data.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 40, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 40, 28);
  gl.bindVertexArray(null);
  // shadow map
  R.makeShadow();
  R.resize(true);
};

R.setupVAO = function (vao, buf) {
  const gl = R.gl;
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 44, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 44, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 44, 24);
  gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 44, 40);
  gl.bindVertexArray(null);
};

R.mesh = function (geo) {
  const gl = R.gl;
  const vao = gl.createVertexArray(), buf = gl.createBuffer();
  R.setupVAO(vao, buf);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  const data = new Float32Array(geo.v);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  // bounds
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (let i = 0; i < data.length; i += 11) for (let j = 0; j < 3; j++) { mn[j] = Math.min(mn[j], data[i + j]); mx[j] = Math.max(mx[j], data[i + j]); }
  return { vao, buf, n: data.length / 11, min: mn, max: mx };
};

R.makeShadow = function () {
  const gl = R.gl, S = R.shadowSize;
  if (R.shadowTex) { gl.deleteTexture(R.shadowTex); gl.deleteFramebuffer(R.shadowFB); }
  R.shadowTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, R.shadowTex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, S, S);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  R.shadowFB = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, R.shadowFB);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, R.shadowTex, 0);
  gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
};

const DENSITIES = [[3.5, 6], [4.5, 7.5], [6, 10], [8, 13]];
R.resize = function (force) {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const W = Math.max(1, Math.floor(R.canvas.clientWidth * dpr)), H = Math.max(1, Math.floor(R.canvas.clientHeight * dpr));
  const [cwc, chc] = DENSITIES[R.density];
  const cw = Math.max(4, Math.round(cwc * dpr)), ch = Math.max(6, Math.round(chc * dpr));
  if (!force && W === R.W && H === R.H && cw === R.cw && ch === R.ch) return;
  R.W = W; R.H = H; R.dpr = dpr; R.cw = cw; R.ch = ch;
  R.canvas.width = W; R.canvas.height = H;
  R.cols = Math.ceil(W / cw); R.rows = Math.ceil(H / ch);
  R.bw = R.cols + 2; R.bh = R.rows + 2;
  R.buildTargets();
  R.buildAtlas();
};

R.buildTargets = function () {
  const gl = R.gl;
  const tex = (w, h, filter) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  if (R.T) { for (const t of [R.T.g0, R.T.g1, R.T.b0, R.T.b1]) gl.deleteTexture(t); gl.deleteRenderbuffer(R.T.depth); for (const f of [R.T.gfb, R.T.bfb0, R.T.bfb1]) gl.deleteFramebuffer(f); }
  const T = R.T = {};
  T.g0 = tex(R.bw, R.bh, gl.NEAREST); T.g1 = tex(R.bw, R.bh, gl.NEAREST);
  T.depth = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, T.depth);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, R.bw, R.bh);
  T.gfb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, T.gfb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, T.g0, 0);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, T.g1, 0);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, T.depth);
  gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  T.b0 = tex(R.bw, R.bh, gl.LINEAR); T.b1 = tex(R.bw, R.bh, gl.LINEAR);
  T.bfb0 = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, T.bfb0);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, T.b0, 0);
  T.bfb1 = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, T.bfb1);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, T.b1, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
};

R.glyphFont = '"JetBrains Mono", "DejaVu Sans Mono", "Consolas", "Menlo", monospace';
R.runeFont = '"Noto Sans Runic", "Segoe UI Historic", "Segoe UI Symbol"';
R.buildAtlas = function () {
  const gl = R.gl, cw = R.cw, ch = R.ch;
  const cv = document.createElement('canvas');
  cv.width = 32 * cw; cv.height = 16 * ch;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const fs = Math.round(ch * .86);
  const cell = document.createElement('canvas'); cell.width = cw; cell.height = ch;
  const cx = cell.getContext('2d', { willReadFrequently: true });
  const render = (c, font) => {
    cx.setTransform(1, 0, 0, 1, 0, 0);
    cx.fillStyle = '#000'; cx.fillRect(0, 0, cw, ch);
    cx.font = `700 ${fs}px ${font}`;
    const w = cx.measureText('M').width || cw;
    const sx = Math.min(1, cw / (w * 1.02));
    cx.setTransform(sx, 0, 0, 1, cw / 2, ch / 2);
    cx.fillStyle = '#fff'; cx.textAlign = 'center'; cx.textBaseline = 'middle';
    cx.fillText(c, 0, ch * .04);
    const d = cx.getImageData(0, 0, cw, ch).data;
    let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i];
    return { img: cx.getImageData(0, 0, cw, ch), cov: s / (cw * ch * 255) };
  };
  // a grass blade leaning by `lean` (radians from upright, + = tip to the right); kind 1 = a forked tuft
  const drawBlade = (lean, kind) => {
    cx.setTransform(1, 0, 0, 1, 0, 0);
    cx.fillStyle = '#000'; cx.fillRect(0, 0, cw, ch);
    cx.strokeStyle = '#fff'; cx.lineCap = 'round';
    const lw = Math.max(1, cw * .17);
    const one = (ln, len, x0, w) => {
      const sn = Math.sin(ln), cs = Math.cos(ln);
      const L = Math.min(ch * .92 * len, (cw * .88) / Math.max(Math.abs(sn), .05));
      const bx = x0 - sn * L * .5, by = ch * .96;
      const mx = bx + Math.sin(ln * .45) * L * .55, my = by - Math.cos(ln * .45) * L * .55;
      cx.lineWidth = lw * w; cx.beginPath(); cx.moveTo(bx, by); cx.quadraticCurveTo(mx, my, bx + sn * L, by - cs * L); cx.stroke();
    };
    if (kind === 0) one(lean, 1, cw * .5, 1);
    else { const sg = lean >= 0 ? 1 : -1; one(lean, .9, cw * .56, 1); one(lean - sg * .55, .58, cw * .42, .85); }
    const d = cx.getImageData(0, 0, cw, ch).data;
    let sum = 0; for (let i = 0; i < d.length; i += 4) sum += d[i];
    return { img: cx.getImageData(0, 0, cw, ch), cov: sum / (cw * ch * 255) };
  };
  // detect rune support: missing glyphs render as identical boxes (or nothing)
  const same = (a, b) => { const x = a.img.data, y = b.img.data; for (let i = 0; i < x.length; i += 4) if (x[i] !== y[i]) return false; return true; };
  R.rowLen = new Int32Array(16);
  GLYPH_ROWS.forEach((rowDef, ri) => {
    let glyphs = Array.isArray(rowDef.g) ? rowDef.g.slice() : [...rowDef.g];
    let font = R.glyphFont;
    if (ri === 6) {
      font = R.runeFont + ', ' + R.glyphFont;
      const t1 = render('ᚠ', font), t2 = render('ᛟ', font), t3 = render('ᚱ', font);
      if (same(t1, t2) || same(t2, t3) || t1.cov < .01) { glyphs = [...rowDef.fb]; font = R.glyphFont; }
    }
    let rs = glyphs.map(c => ({ c, ...render(c, font) }));
    if (rowDef.blade) {
      const bl = [];
      for (let kind = 0; kind < 2; kind++) for (let i = 0; i < 12; i++) bl.push({ c: 'b' + kind + i, ...drawBlade((.5 - (i + .5) / 12) * Math.PI, kind) });
      rs = bl.concat(rs);
    }
    if (rowDef.s) rs.sort((a, b) => a.cov - b.cov);
    rs = rs.slice(0, 32);
    R.rowLen[ri] = rs.length;
    rs.forEach((r, i) => ctx.putImageData(r.img, i * cw, ri * ch));
  });
  const img = ctx.getImageData(0, 0, cv.width, cv.height).data;
  const r8 = new Uint8Array(cv.width * cv.height);
  for (let i = 0; i < r8.length; i++) r8[i] = img[i * 4];
  if (R.atlas) gl.deleteTexture(R.atlas);
  R.atlas = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, R.atlas);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, cv.width, cv.height, 0, gl.RED, gl.UNSIGNED_BYTE, r8);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
};

// ---------- camera ----------
R.updateCamera = function () {
  const c = R.cam;
  const cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
  const dx = Math.sin(c.yaw) * cp, dy = sp, dz = Math.cos(c.yaw) * cp;
  // world units per device pixel: zoom = visible units along the shorter screen side
  c.k = c.zoom / Math.min(R.W, R.H * 1.15);
  // basis
  c.fwd = [-dx, -dy, -dz];
  c.right = [Math.cos(c.yaw), 0, -Math.sin(c.yaw)];
  // up = right x fwd
  const f = c.fwd, r = c.right;
  c.up = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  // snap target to cell grid
  const cwx = R.cw * c.k, cwy = R.ch * c.k;
  const tr = c.tx * r[0] + c.ty * r[1] + c.tz * r[2];
  const tu = c.tx * c.up[0] + c.ty * c.up[1] + c.tz * c.up[2];
  const sr = Math.round(tr / cwx) * cwx, su = Math.round(tu / cwy) * cwy;
  const ddr = sr - tr, ddu = su - tu;
  const sx = c.tx + r[0] * ddr + c.up[0] * ddu, sy = c.ty + r[1] * ddr + c.up[1] * ddu, sz = c.tz + r[2] * ddr + c.up[2] * ddu;
  c.snapOff = [-ddr / c.k, -ddu / c.k];
  const D = 80;
  m4lookAt(c.view, sx + dx * D, sy + dy * D, sz + dz * D, sx, sy, sz);
  const k = c.k;
  const l = -(R.W / 2 + R.cw) * k, b = -(R.H / 2 + R.ch) * k;
  m4ortho(c.proj, l, l + R.bw * R.cw * k, b, b + R.bh * R.ch * k, 1, 220);
  m4mul(c.vp, c.proj, c.view);
  c.eye = [c.tx + dx * D, c.ty + dy * D, c.tz + dz * D];
  c.halfW = R.W / 2 * k; c.halfH = R.H / 2 * k;
};

// screen (css px) -> ray origin on view plane + dir
R.screenRay = function (sx, sy) {
  const c = R.cam, k = c.k;
  const px = (sx * R.dpr - R.W / 2) * k, py = (R.H / 2 - sy * R.dpr) * k;
  const o = [c.eye[0] + c.right[0] * px + c.up[0] * py, c.eye[1] + c.right[1] * px + c.up[1] * py, c.eye[2] + c.right[2] * px + c.up[2] * py];
  return { o, d: c.fwd };
};
// world -> screen css px
R.toScreen = function (x, y, z) {
  const m = R.cam.vp;
  const cx = m[0] * x + m[4] * y + m[8] * z + m[12], cy = m[1] * x + m[5] * y + m[9] * z + m[13];
  // buffer NDC -> buffer pixels -> screen pixels
  const bx = (cx * .5 + .5) * R.bw * R.cw - R.cw - R.cam.snapOff[0];
  const by = (cy * .5 + .5) * R.bh * R.ch - R.ch - R.cam.snapOff[1];
  return [bx / R.dpr, (R.H - by) / R.dpr];
};

// ---------- per-frame submission ----------
R.part = function (mesh, mtx, col, mat, emis = 0, shadow = true) {
  R.queue.push({ mesh, m: Float32Array.from(mtx), col, mat, emis, shadow });
};
R.light = function (x, y, z, rad, r, g, b, inten) { R.lights.push([x, y, z, rad, r, g, b, inten]); };
R.point = function (x, y, z, r, g, b, emis, size, mat, glyph) {
  const P = R.pts; if (P.n >= 20000) return;
  const o = P.n * 10, d = P.data;
  d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = r; d[o + 4] = g; d[o + 5] = b; d[o + 6] = emis; d[o + 7] = size; d[o + 8] = mat; d[o + 9] = glyph;
  P.n++;
};
// screen-space angle param (0..1) for a world direction, for line glyphs
R.lineParam = function (dx, dy, dz) {
  const c = R.cam;
  const sx = dx * c.right[0] + dy * c.right[1] + dz * c.right[2];
  const sy = dx * c.up[0] + dy * c.up[1] + dz * c.up[2] * 1;
  let a = Math.atan2(sy * (R.ch / R.cw) * .6, sx);
  if (a < 0) a += Math.PI;
  return (a / Math.PI) % 1;
};
// ribbon quad strip for slashes / bolts (points: [[x,y,z],...], width)
R.ribbon = function (pts, width, col, mat, emis, vertical = false) {
  const g = R.dyn.geo;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const prm = R.lineParam(dx, dy, dz);
    let ox, oy, oz;
    if (vertical) { ox = 0; oy = width; oz = 0; }
    else { const l = Math.hypot(dx, dz) || 1; ox = -dz / l * width; oy = 0; oz = dx / l * width; }
    const wa = a[3] ?? 1, wb = b[3] ?? 1;
    const p0 = [a[0] - ox * wa, a[1] - oy * wa, a[2] - oz * wa], p1 = [a[0] + ox * wa, a[1] + oy * wa, a[2] + oz * wa];
    const p2 = [b[0] + ox * wb, b[1] + oy * wb, b[2] + oz * wb], p3 = [b[0] - ox * wb, b[1] - oy * wb, b[2] - oz * wb];
    const c4 = [col[0], col[1], col[2], emis];
    const n = [prm, 0, 0];
    g.tri(p0, p1, p2, c4, mat, n); g.tri(p0, p2, p3, c4, mat, n);
    g.tri(p0, p2, p1, c4, mat, n); g.tri(p0, p3, p2, c4, mat, n);
  }
};
R.dynPrim = function (P, tx, ty, tz, rx, ry, rz, sx, sy, sz, col, mat, emis) {
  R.dyn.geo.add(P, tx, ty, tz, rx, ry, rz, sx, sy, sz, [col[0], col[1], col[2], emis], mat);
};

// ---------- frame ----------
R.windDir = [.893, -.45];
R.trArr = function () { const tr = R._tr || (R._tr = new Float32Array(32)); tr.fill(0); R.tramplers.slice(0, 8).forEach((t, i) => tr.set(t, i * 4)); return tr; };
// JS twin of the shader's gustAt() (audio, particles)
R.gustAt = (() => {
  const fr = (v) => v - Math.floor(v);
  const wh = (x, y) => { let a = fr(x * .1031), b = fr(y * .1031), c = a; const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d; return fr((a + b) * c); };
  const wn = (x, y) => { const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    return lerp(lerp(wh(ix, iy), wh(ix + 1, iy), fx), lerp(wh(ix, iy + 1), wh(ix + 1, iy + 1), fx), fy); };
  const zone = (x, z, t) => .2 + .8 * smooth(.3, .62, wn(x * .012 + 13.1 + t * .011, z * .012 + 7.7 - t * .006));
  return (x, z, t) => { const qx = x * .055 - .893 * t * .45, qz = z * .055 + .45 * t * .45; return smooth(.36, .8, wn(qx, qz) * .68 + wn(qx * 2.6 + 3.7, qz * 2.6 + 3.7) * .32) * zone(x, z, t); };
})();
R.render = function (world) {
  const gl = R.gl, c = R.cam, env = R.env;
  R.stats.draws = 0;
  R.wind = .9 + .28 * Math.sin(R.time * .13) + .14 * Math.sin(R.time * .41 + 1.3);
  // ----- shadow pass -----
  const lvp = m4();
  if (R.shadowsOn) {
    const md = env.moonDir, ext = 30, S = R.shadowSize;
    const lv = m4();
    const cx = c.tx, cy = c.ty, cz = c.tz;
    m4lookAt(lv, cx - md[0] * 60, cy - md[1] * 60, cz - md[2] * 60, cx, cy, cz, 0, 1, 0);
    // texel snapping
    const tp = m4xform(lv, cx, cy, cz);
    const texel = ext * 2 / S;
    const offx = Math.round(tp[0] / texel) * texel - tp[0], offy = Math.round(tp[1] / texel) * texel - tp[1];
    const lp = m4ortho(m4(), -ext + offx, ext + offx, -ext + offy, ext + offy, 1, 140);
    m4mul(lvp, lp, lv);
    gl.bindFramebuffer(gl.FRAMEBUFFER, R.shadowFB);
    gl.viewport(0, 0, S, S);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    const P = R.P.shadow; gl.useProgram(P.p);
    gl.uniformMatrix4fv(P.u.u_vp, false, lvp);
    const ident = m4();
    gl.uniformMatrix4fv(P.u.u_model, false, ident);
    gl.uniform1f(P.u.u_time, R.time); gl.uniform1f(P.u.u_wind, R.wind); gl.uniform1f(P.u.u_sway, 1);
    gl.uniform3fv(P.u.u_pp, R.playerPos || [c.tx, c.ty, c.tz]); gl.uniform4fv(P.u.u_tr, R.trArr());
    for (const ch of world.visibleChunks(c.tx, c.tz, ext + 6)) { gl.bindVertexArray(ch.mesh.vao); gl.drawArrays(gl.TRIANGLES, 0, ch.mesh.n); R.stats.draws++; }
    gl.uniform1f(P.u.u_sway, 0);
    for (const q of R.queue) {
      if (!q.shadow) continue;
      if (Math.abs(q.m[12] - cx) > ext + 4 || Math.abs(q.m[14] - cz) > ext + 4) continue;
      gl.uniformMatrix4fv(P.u.u_model, false, q.m);
      gl.bindVertexArray(q.mesh.vao); gl.drawArrays(gl.TRIANGLES, 0, q.mesh.n); R.stats.draws++;
    }
    gl.disable(gl.CULL_FACE);
  }
  // ----- G-buffer pass -----
  gl.bindFramebuffer(gl.FRAMEBUFFER, R.T.gfb);
  gl.viewport(0, 0, R.bw, R.bh);
  gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
  gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 1]);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
  const P = R.P.scene; gl.useProgram(P.p);
  const U = P.u;
  gl.uniformMatrix4fv(U.u_vp, false, c.vp);
  gl.uniformMatrix4fv(U.u_lvp, false, lvp);
  gl.uniform1f(U.u_shadowOn, R.shadowsOn ? 1 : 0);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, R.shadowTex); gl.uniform1i(U.u_shadow, 0);
  gl.uniform3fv(U.u_moonDir, env.moonDir); gl.uniform3fv(U.u_moonCol, env.moonCol); gl.uniform3fv(U.u_amb, env.amb);
  gl.uniform3fv(U.u_viewDir, c.fwd);
  gl.uniform3f(U.u_player, c.tx, c.ty, c.tz);
  gl.uniform3fv(U.u_pp, R.playerPos || [c.tx, c.ty, c.tz]);
  gl.uniform1f(U.u_cutR, R.cutR ?? 3.2);
  const crl = Math.hypot(c.right[0], c.right[2]);
  gl.uniform2f(U.u_camRight, c.right[0] / crl, c.right[2] / crl);
  const fl = Math.hypot(c.fwd[0], c.fwd[2]);
  gl.uniform2f(U.u_camFwd, c.fwd[0] / fl, c.fwd[2] / fl);
  gl.uniform1f(U.u_time, R.time); gl.uniform1f(U.u_wind, R.wind);
  gl.uniform1f(U.u_darkR, env.darkR); gl.uniform1f(U.u_darkMin, env.darkMin);
  // lights: nearest 24
  const L = R.lights;
  L.sort((a, b) => ((a[0] - c.tx) ** 2 + (a[2] - c.tz) ** 2) / (a[7] + .1) - ((b[0] - c.tx) ** 2 + (b[2] - c.tz) ** 2) / (b[7] + .1));
  const nl = Math.min(24, L.length);
  const lp = new Float32Array(96), lc = new Float32Array(96);
  for (let i = 0; i < nl; i++) { const l = L[i]; lp.set([l[0], l[1], l[2], l[3]], i * 4); lc.set([l[4], l[5], l[6], l[7]], i * 4); }
  gl.uniform4fv(U.u_lp, lp); gl.uniform4fv(U.u_lc, lc); gl.uniform1i(U.u_nl, nl);
  gl.uniform4fv(U.u_tr, R.trArr());
  // static world
  const ident = m4();
  gl.uniformMatrix4fv(U.u_model, false, ident);
  gl.uniform4f(U.u_tint, 1, 1, 1, 0); gl.uniform1f(U.u_mat, -1);
  const viewR = Math.hypot(c.halfW, c.halfH / Math.sin(c.pitch)) + 6;
  gl.uniform1f(U.u_sway, 1);
  for (const ch of world.visibleChunks(c.tx, c.tz, viewR)) { gl.bindVertexArray(ch.mesh.vao); gl.drawArrays(gl.TRIANGLES, 0, ch.mesh.n); R.stats.draws++; }
  gl.uniform1f(U.u_sway, 0);
  // dynamic parts
  for (const q of R.queue) {
    gl.uniformMatrix4fv(U.u_model, false, q.m);
    gl.uniform4f(U.u_tint, q.col[0], q.col[1], q.col[2], q.emis);
    gl.uniform1f(U.u_mat, q.mat);
    gl.bindVertexArray(q.mesh.vao); gl.drawArrays(gl.TRIANGLES, 0, q.mesh.n); R.stats.draws++;
  }
  // dynamic geometry (ribbons, fx)
  const dg = R.dyn.geo;
  if (dg.v.length) {
    gl.uniformMatrix4fv(U.u_model, false, ident);
    gl.uniform4f(U.u_tint, 1, 1, 1, 0); gl.uniform1f(U.u_mat, -1);
    gl.bindBuffer(gl.ARRAY_BUFFER, R.dyn.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(dg.v), gl.STREAM_DRAW);
    gl.bindVertexArray(R.dyn.vao); gl.drawArrays(gl.TRIANGLES, 0, dg.count); R.stats.draws++;
  }
  // points
  if (R.pts.n) {
    const PP = R.P.points; gl.useProgram(PP.p);
    gl.uniformMatrix4fv(PP.u.u_vp, false, c.vp);
    gl.uniform1f(PP.u.u_pscale, 1);
    gl.uniform3f(PP.u.u_player, c.tx, c.ty, c.tz); gl.uniform3fv(PP.u.u_viewDir, c.fwd);
    gl.bindBuffer(gl.ARRAY_BUFFER, R.pts.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, R.pts.data, 0, R.pts.n * 10);
    gl.bindVertexArray(R.pts.vao); gl.drawArrays(gl.POINTS, 0, R.pts.n); R.stats.draws++;
  }
  gl.bindVertexArray(null);
  gl.disable(gl.DEPTH_TEST);
  // ----- bloom -----
  gl.bindVertexArray(R.emptyVAO);
  gl.bindFramebuffer(gl.FRAMEBUFFER, R.T.bfb0); gl.viewport(0, 0, R.bw, R.bh);
  let Q = R.P.extract; gl.useProgram(Q.p);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, R.T.g0); gl.uniform1i(Q.u.u_g0, 0);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, R.T.g1); gl.uniform1i(Q.u.u_g1, 1);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  Q = R.P.blur; gl.useProgram(Q.p); gl.uniform1i(Q.u.u_src, 0); gl.activeTexture(gl.TEXTURE0);
  const pass = (src, dst, dx, dy) => { gl.bindFramebuffer(gl.FRAMEBUFFER, dst); gl.bindTexture(gl.TEXTURE_2D, src); gl.uniform2f(Q.u.u_dir, dx, dy); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  pass(R.T.b0, R.T.bfb1, 1, 0); pass(R.T.b1, R.T.bfb0, 0, 1);
  pass(R.T.b0, R.T.bfb1, 2.2, 0); pass(R.T.b1, R.T.bfb0, 0, 2.2);
  // ----- glyph composite -----
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, R.W, R.H);
  Q = R.P.glyph; gl.useProgram(Q.p);
  const binds = [[R.T.g0, 'u_g0'], [R.T.g1, 'u_g1'], [R.T.b0, 'u_bloom'], [R.atlas, 'u_atlas']];
  binds.forEach(([t, n], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(Q.u[n], i); });
  gl.uniform2i(Q.u.u_cell, R.cw, R.ch);
  gl.uniform2f(Q.u.u_off, c.snapOff[0], c.snapOff[1]);
  gl.uniform2f(Q.u.u_res, R.W, R.H);
  gl.uniform1iv(Q.u.u_rowLen, R.rowLen);
  const p = R.post;
  gl.uniform1f(Q.u.u_time, R.time); gl.uniform1f(Q.u.u_flash, p.flash); gl.uniform3fv(Q.u.u_flashCol, p.flashCol);
  gl.uniform1f(Q.u.u_lowhp, p.lowhp); gl.uniform1f(Q.u.u_desat, p.desat); gl.uniform1f(Q.u.u_fade, p.fade);
  gl.uniform1f(Q.u.u_bloomK, p.bloom);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindVertexArray(null);
  // reset per-frame
  R.queue.length = 0; R.lights.length = 0; R.pts.n = 0; R.dyn.geo.v.length = 0; R.tramplers.length = 0;
};
