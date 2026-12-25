// 漆面库 + 统一着色器
// 所有实体构件共用一个 PBR 着色器：颜色/粗糙度/金属度/质感类型来自顶点属性，
// 表面微观变化（漆面橘皮、镀锌花纹、混凝土斑驳、近地污渍）由一张可平铺噪声图按物体空间投影得到。
import * as THREE from 'three';

// ---------------------------------------------------------------- 可平铺噪声图 R=大尺度云斑 G=细颗粒 B=污渍 A=拉丝
function detailTexture(S = 512) {
  const rnd = mulberry(7);
  const lattice = (n) => Float32Array.from({ length: n * n }, () => rnd());
  const sample = (L, n, x, y) => {
    const fx = x * n, fy = y * n, x0 = Math.floor(fx), y0 = Math.floor(fy);
    const u = fx - x0, v = fy - y0, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    const g = (i, j) => L[(((j % n) + n) % n) * n + (((i % n) + n) % n)];
    return (g(x0, y0) * (1 - a) + g(x0 + 1, y0) * a) * (1 - b) + (g(x0, y0 + 1) * (1 - a) + g(x0 + 1, y0 + 1) * a) * b;
  };
  const oct = (list) => {
    const Ls = list.map(([n, w]) => [lattice(n), n, w]);
    const tot = list.reduce((s, o) => s + o[1], 0);
    return (x, y) => Ls.reduce((s, [L, n, w]) => s + sample(L, n, x, y) * w, 0) / tot;
  };
  const cloud = oct([[4, 1], [9, 0.6], [19, 0.4], [41, 0.25], [83, 0.12]]);
  const fine = oct([[128, 1], [256, 0.9], [61, 0.4]]);
  const dirt = oct([[6, 1], [13, 0.8], [29, 0.7], [67, 0.5], [151, 0.3]]);
  const lines = lattice(256);
  const d = new Uint8Array(S * S * 4);
  const st = (v, lo, hi) => Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const x = i / S, y = j / S, o = (j * S + i) * 4;
    d[o] = 255 * st(cloud(x, y), 0.25, 0.75);
    d[o + 1] = 255 * st(fine(x, y), 0.2, 0.8);
    d[o + 2] = 255 * st(dirt(x, y), 0.42, 0.72);
    d[o + 3] = 255 * sample(lines, 256, x * 0.06, y);
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
export function mulberry(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- 全局共享 uniform
export const LAMP_GRID = { x0: -26.25, dx: 7.5, nx: 8, z0: -15.55, dz: 6.25, nz: 6, y: 10.0 };
export const U = {
  uDetail: { value: detailTexture() },
  uLampCol: { value: new THREE.Color(1, 1, 1) },
  uGlow: { value: 1 },
  uFogCol: { value: new THREE.Color(0xb9c6d2) },
  uFogR: { value: new THREE.Vector2(62, 150) },
  uRefl: { value: null },
  uReflMat: { value: new THREE.Matrix4() },
  uReflK: { value: 1 },
  uTime: { value: 0 },
  uNight: { value: 0 },
};

const VERT_PARS = /* glsl */`
attribute vec4 aCol; attribute vec4 aSrf;
varying vec4 vCol; varying vec4 vSrf; varying vec3 vOP; varying vec3 vON; varying vec3 vWP;
`;
const VERT_MAIN = /* glsl */`
vCol = aCol; vSrf = aSrf; vOP = position; vON = normal;
vec4 wpU = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  wpU = instanceMatrix * wpU;
#endif
vWP = (modelMatrix * wpU).xyz;
`;
const FRAG_PARS = /* glsl */`
uniform sampler2D uDetail; uniform vec3 uAccent; uniform float uFade; uniform vec3 uLampCol; uniform float uGlow;
uniform vec3 uFogCol; uniform vec2 uFogR;
varying vec4 vCol; varying vec4 vSrf; varying vec3 vOP; varying vec3 vON; varying vec3 vWP;
#ifdef FLOOR
uniform sampler2D uRefl; uniform mat4 uReflMat; uniform float uReflK;
#endif
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;
// 厂房天棚灯阵列：取最近 4 盏做解析点光，按网格权重平滑过渡
export const LAMP_GLSL = /* glsl */`
#if defined( RE_Direct )
if (abs(vWP.x) < 30.3 && abs(vWP.z) < 19.0 && vWP.y < 9.9) {
  vec2 lg = vec2((vWP.x + 26.25) / 7.5, (vWP.z + 15.55) / 6.25);
  vec2 lf = floor(lg);
  // 立体库内部：货架自遮挡
  float inRack = smoothstep(-11.9, -10.9, vWP.x) * (1.0 - smoothstep(2.5, 3.5, vWP.x)) * (1.0 - smoothstep(-4.4, -2.8, vWP.z));
  float occ = mix(1.0, mix(0.22, 1.0, smoothstep(0.0, 9.0, vWP.y)), inRack);
  for (int i = 0; i < 2; i++) for (int j = 0; j < 2; j++) {
    vec2 g = lf + vec2(float(i), float(j));
    vec2 w2 = max(vec2(0.0), 1.0 - abs(lg - g));
    g = clamp(g, vec2(0.0), vec2(7.0, 5.0));
    vec3 ld = vec3(-26.25 + g.x * 7.5, 10.0, -15.55 + g.y * 6.25) - vWP;
    float r2 = dot(ld, ld);
    vec3 l = ld * inversesqrt(r2);
    IncidentLight il;
    il.color = uLampCol * (l.y * l.y * occ * w2.x * w2.y * 100.0 / (r2 + 6.0));
    il.direction = normalize((viewMatrix * vec4(l, 0.0)).xyz);
    il.visible = true;
    RE_Direct(il, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  }
}
#endif
`;
const FRAG_COLOR = /* glsl */`
if (uFade < 0.999 && ign(gl_FragCoord.xy) >= uFade) discard;
int kd = int(vSrf.z * 255.0 + 0.5);
vec3 anU = abs(vON);
vec2 duv = (anU.y >= anU.x && anU.y >= anU.z) ? vOP.xz : ((anU.x > anU.z) ? vOP.zy : vOP.xy);
vec4 dL = texture2D(uDetail, duv * 0.21);
vec4 dH = texture2D(uDetail, duv * 1.7 + 0.37);
vec3 bc = vCol.rgb;
float rU = vSrf.x, mU = vSrf.y;
if (kd == 4) bc = uAccent;
if (kd == 0 || kd == 4) { bc *= 0.95 + 0.1 * dL.r; rU += (dL.r - 0.5) * 0.12 + (dH.g - 0.5) * 0.05; }
else if (kd == 1) { bc *= 0.92 + 0.14 * dH.g; rU += (dH.g - 0.5) * 0.3; }
else if (kd == 2) { bc *= 0.93 + 0.13 * dH.r; rU += (dH.b - 0.35) * 0.14 + (dL.r - 0.5) * 0.1; }
else if (kd == 3) { bc *= 0.88 + 0.24 * dH.g; rU += (dL.b - 0.4) * 0.16; }
else if (kd == 5) { bc *= 0.88 + 0.12 * dL.r + 0.12 * dH.g; bc *= 1.0 - 0.1 * dL.b; rU += (dL.r - 0.5) * 0.2; }
else if (kd == 6) { vec4 br = texture2D(uDetail, duv * vec2(0.4, 2.4)); bc *= 0.9 + 0.18 * br.a; rU += (br.a - 0.5) * 0.16; }
else if (kd == 7) { bc *= 0.86 + 0.16 * dH.r + 0.12 * dH.g; }
else if (kd == 8) { vec4 bn = texture2D(uDetail, vWP.xz * 0.023), bm = texture2D(uDetail, vWP.zx * 0.37 + vWP.y * 0.3), bh = texture2D(uDetail, duv * 0.93 + 0.11); bc *= 0.62 + 0.42 * bh.r + 0.34 * (bm.r - 0.4) + 0.3 * (bn.r - 0.5) + 0.25 * (bh.g - 0.5); }
else if (kd == 9) { // 环氧自流平：云斑、骨料颗粒、轮胎拖痕
  vec4 f1 = texture2D(uDetail, vWP.xz * 0.043), f2 = texture2D(uDetail, vWP.xz * vec2(0.31, 0.27) + 0.2), f3 = texture2D(uDetail, vWP.xz * 1.3);
  bc *= 0.9 + 0.12 * f1.r + 0.07 * (f2.r - 0.5) + 0.05 * (f3.g - 0.5);
  float scuff = smoothstep(0.35, 1.3, f2.b * f1.b * 1.6);
  bc *= 1.0 - 0.09 * scuff;
  rU += (f1.r - 0.5) * 0.16 + (f2.r - 0.5) * 0.14 + scuff * 0.25;
}
else if (kd == 10) { // 沥青
  vec4 f1 = texture2D(uDetail, vWP.xz * 0.031), f3 = texture2D(uDetail, vWP.xz * 0.9);
  bc *= 0.86 + 0.14 * f1.r + 0.3 * (f3.g - 0.4); bc *= 1.0 - 0.1 * f1.b;
}
// 近地积灰
if (kd != 9 && kd != 10 && kd != 8) {
  float gr = smoothstep(0.45, 0.0, vWP.y) * (0.35 + 0.65 * dL.b);
  bc = mix(bc, vec3(0.16, 0.15, 0.135), gr * 0.28);
  rU = mix(rU, 0.85, gr * 0.4);
}
#ifdef USE_COLOR
if (kd == 11) bc *= vColor;
#endif
diffuseColor.rgb = bc;
`;
const FRAG_NORMAL = /* glsl */`
if (kd == 1 || kd == 5 || kd == 10) {
  float am = kd == 1 ? 0.22 : 0.16;
  vec4 nA = kd == 10 ? texture2D(uDetail, vWP.xz * 0.9) : dH;
  vec3 bmp = vec3(dFdx(nA.g), dFdy(nA.g), 0.0);
  normal = normalize(normal - bmp * am * 2.0);
}
`;
const FRAG_FLOOR = /* glsl */`
#ifdef FLOOR
if (uReflK > 0.0) {
  vec4 rc = uReflMat * vec4(vWP, 1.0);
  vec2 ruv = rc.xy / rc.w;
  vec3 vdir = normalize(vViewPosition);
  float nv = saturate(dot(normal, vdir));
  float rr = clamp(roughnessFactor, 0.12, 0.9);
  float lod = 1.0 + rr * 4.2;
  float a0 = ign(gl_FragCoord.xy) * 6.2831;
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    float fi = float(i), a = a0 + fi * 2.39996, r = sqrt((fi + 0.5) / 8.0);
    acc += min(textureLod(uRefl, ruv + vec2(cos(a) * 0.006, sin(a) * 0.016) * r * (0.35 + rr * 2.2), lod).rgb, vec3(6.0));
  }
  acc *= 0.125;
  float F = 0.05 + 0.95 * pow(1.0 - nv, 5.0) * (1.0 - rr * 0.75);
  reflectedLight.indirectSpecular = acc * F * uReflK * (1.0 - rr * 0.35);
}
#endif
`;
const FRAG_FOG = /* glsl */`
{ float fg = smoothstep(uFogR.x, uFogR.y, length(vWP.xz)); gl_FragColor.rgb = mix(gl_FragColor.rgb, uFogCol, fg); }
`;

export function makeUber({ accent = 0xffffff, floor = false, layer = 0, side = THREE.FrontSide } = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, side });
  m.u = { uAccent: { value: new THREE.Color(accent) }, uFade: { value: 1 } };
  if (floor) m.defines.FLOOR = '';
  if (layer) { m.polygonOffset = true; m.polygonOffsetFactor = -layer; m.polygonOffsetUnits = -layer * 2; }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, m.u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_MAIN);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS)
      .replace('#include <color_fragment>', FRAG_COLOR)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rU, 0.06, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mU;')
      .replace('#include <normal_fragment_maps>', FRAG_NORMAL)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vCol.rgb * vCol.a * 8.0 * uGlow; if (kd == 12) totalEmissiveRadiance += uFogCol * 1.5;')
      .replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\n' + LAMP_GLSL)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + FRAG_FLOOR)
      .replace('#include <fog_fragment>', FRAG_FOG);
  };
  m.customProgramCacheKey = () => 'uber' + (floor ? 'F' : '');
  return m;
}
export const UBER = makeUber();

// 给普通贴图材质（标牌、地面文字）接入同一套天棚灯光
export function litTexture(mat) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uLampCol: U.uLampCol });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform vec3 uLampCol;')
      .replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\n' + LAMP_GLSL);
  };
  mat.customProgramCacheKey = () => 'litTex';
  return mat;
}

// ---------------------------------------------------------------- 漆面定义
const K = { paint: 0, cast: 1, galv: 2, plastic: 3, accent: 4, concrete: 5, brushed: 6, fiber: 7, foliage: 8, epoxy: 9, asphalt: 10, tint: 11, sky: 12 };
const _c = new THREE.Color();
export function paint(hex, rough, metal, kind = 'paint', glow = 0) {
  _c.setHex(hex);
  return {
    paint: true, hex,
    c: [_c.r * 65535, _c.g * 65535, _c.b * 65535, Math.min(1, glow / 8) * 65535],
    s: [rough * 255, metal * 255, K[kind], 255],
  };
}

export const P = {
  // 钢铁
  structWhite: paint(0xd9dde0, 0.5, 0.0),
  structGrey: paint(0x6b747d, 0.5, 0.0),
  steelGrey: paint(0x8a9199, 0.38, 0.5),
  steelDark: paint(0x24272b, 0.5, 0.2),
  anthracite: paint(0x34393f, 0.45, 0.05),
  galv: paint(0xc3c8cd, 0.4, 0.55, 'galv'),
  brushed: paint(0xd3d7db, 0.3, 0.85, 'brushed'),
  chrome: paint(0xe6e9ec, 0.14, 0.95),
  castIron: paint(0x565b61, 0.6, 0.4, 'cast'),
  alu: paint(0xcdd1d5, 0.36, 0.6, 'brushed'),
  aluCast: paint(0xb9bdc1, 0.58, 0.35, 'cast'),
  copper: paint(0xc8743a, 0.28, 1.0, 'brushed'),
  brass: paint(0xc9a24a, 0.3, 1.0, 'brushed'),
  // 工业漆
  rackBlue: paint(0x144a94, 0.42, 0.0),
  rackOrange: paint(0xe85f10, 0.42, 0.0),
  craneYellow: paint(0xf0a800, 0.38, 0.0),
  robotOrange: paint(0xf06a08, 0.32, 0.0),
  safetyYellow: paint(0xf2b705, 0.42, 0.0),
  white: paint(0xe6e8e9, 0.36, 0.0),
  offWhite: paint(0xd3d5d4, 0.5, 0.0),
  lightGrey: paint(0xa9afb4, 0.45, 0.0),
  midGrey: paint(0x777e85, 0.48, 0.0),
  navy: paint(0x16314f, 0.42, 0.0),
  blue: paint(0x1c62b8, 0.4, 0.0),
  red: paint(0xc8201c, 0.38, 0.0),
  pipeRed: paint(0xb3221c, 0.45, 0.0),
  green: paint(0x1f8a4c, 0.45, 0.0),
  accent: paint(0xffffff, 0.34, 0.0, 'accent'),
  // 塑料橡胶
  black: paint(0x17191b, 0.55, 0.0, 'plastic'),
  glossBlack: paint(0x12161a, 0.1, 0.0),
  tinted: paint(0x5a6e7c, 0.07, 0.85),
  rubber: paint(0x141415, 0.88, 0.0, 'plastic'),
  cable: paint(0x1b1c1e, 0.6, 0.0, 'plastic'),
  palletBlue: paint(0x1b4f93, 0.62, 0.0, 'plastic'),
  toteGrey: paint(0x8b9299, 0.6, 0.0, 'plastic'),
  // 建筑
  concrete: paint(0xaeb0ae, 0.85, 0.0, 'concrete'),
  precast: paint(0x8d9091, 0.82, 0.0, 'concrete'),
  cladding: paint(0xcfd3d5, 0.5, 0.0),
  claddingDark: paint(0x3b4651, 0.5, 0.0),
  roofDeck: paint(0xbfc4c7, 0.55, 0.0),
  wood: paint(0xb08a5a, 0.75, 0.0, 'fiber'),
  carton: paint(0xb08756, 0.85, 0.0, 'fiber'),
  asphalt: paint(0x6d7073, 0.92, 0.0, 'asphalt'),
  grass: paint(0x7f9462, 0.95, 0.0, 'foliage'),
  leaf: paint(0x6d8a55, 0.9, 0.0, 'foliage'),
  leafB: paint(0x8a9f5e, 0.9, 0.0, 'foliage'),
  bark: paint(0x5b4a3a, 0.95, 0.0, 'cast'),
  // 自发光
  lamp: paint(0xfff4e2, 0.4, 0.0, 'paint', 5),
  glowBlue: paint(0x39b6ff, 0.4, 0.0, 'paint', 3),
  glowWhite: paint(0xeaf3ff, 0.4, 0.0, 'paint', 2.5),
  skylight: paint(0xdbe9f7, 0.4, 0.0, 'sky'),
};
