// 需要独立贴图/透明度/独立颜色的材质；实体构件的漆面见 paint.js
import * as THREE from 'three';
import { litTexture } from './paint.js';
export { litTexture };

export function canvasTex(w, h, paint, { srgb = true, repeat = false } = {}) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  paint(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

const FONT = '"Segoe UI", "Microsoft YaHei", sans-serif';

// 围栏焊接网：线径占比小，远处靠 alphaToCoverage 平滑淡出
const meshTex = canvasTex(256, 256, (ctx, w, h) => {
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#fff';
  for (let i = 0; i < 8; i++) ctx.fillRect(i * 32 + 13, 0, 6, h);
  for (let i = 0; i < 4; i++) ctx.fillRect(0, i * 64 + 29, w, 6);
}, { srgb: false, repeat: true });

export const M = {
  fenceMesh: litTexture(new THREE.MeshStandardMaterial({
    color: 0x16181a, roughness: 0.5, metalness: 0.1, alphaMap: meshTex, transparent: true, side: THREE.DoubleSide, depthWrite: false,
  })),
  glass: new THREE.MeshStandardMaterial({
    color: 0xa9c4d4, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.6,
  }),
  glassDark: new THREE.MeshStandardMaterial({
    color: 0x0c1418, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.5,
  }),
  windowPane: new THREE.MeshStandardMaterial({
    color: 0x5d7f97, roughness: 0.06, metalness: 0.0, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.5,
  }),
  curtain: new THREE.MeshStandardMaterial({ color: 0xff2a1a, emissive: 0xff2a1a, emissiveIntensity: 0.5, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false }),
};

// 独立指示灯
export function lightMat(color = 0x39d353, intensity = 1.6) {
  return new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.35), emissive: color, emissiveIntensity: intensity, roughness: 0.35 });
}

// 发光屏幕
export function screenMat(tex, k = 1.1) {
  return new THREE.MeshStandardMaterial({ color: 0x050607, roughness: 0.18, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: k });
}

/** 标牌：每行独立字号，自动排版不重叠。lines: [{ t, size, color, weight }] */
export function signTexture(lines, { w = 512, h = 192, bg = '#12202f', bar = null, radius = 0, align = 'center', px = 28 } = {}) {
  return canvasTex(w, h, (ctx) => {
    if (bg) {
      ctx.fillStyle = bg;
      if (radius) { ctx.beginPath(); ctx.roundRect(0, 0, w, h, radius); ctx.fill(); } else ctx.fillRect(0, 0, w, h);
    }
    if (bar) { ctx.fillStyle = bar; ctx.fillRect(0, h - h * 0.06, w, h * 0.06); }
    const L = lines.map((l) => (typeof l === 'string' ? { t: l } : l));
    const size = L.map((l) => l.size ?? 64);
    const total = size.reduce((a, b) => a + b * 1.16, 0);
    let y = (h - (bar ? h * 0.06 : 0) - total) / 2;
    ctx.textBaseline = 'middle';
    ctx.textAlign = align;
    L.forEach((l, i) => {
      ctx.font = `${l.weight ?? 700} ${size[i]}px ${l.font ?? FONT}`;
      ctx.fillStyle = l.color ?? '#ffffff';
      y += size[i] * 0.58;
      ctx.fillText(l.t, align === 'center' ? w / 2 : px, y, w - px * 2);
      y += size[i] * 0.58;
    });
  });
}

export function signMesh(lines, width, height, opts = {}) {
  const w = opts.w ?? 512;
  const tex = signTexture(lines, { ...opts, w, h: Math.round((w * height) / width) });
  const mat = litTexture(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, transparent: !opts.bg && opts.bg !== undefined }));
  if (opts.glow) { mat.emissive.set(0xffffff); mat.emissiveMap = tex; mat.emissiveIntensity = opts.glow; mat.customProgramCacheKey = () => 'litTexE'; }
  return new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
}

// 贴花（透明底）
export function decal(tex, w, h, { rough = 0.5, layer = 3 } = {}) {
  const mat = litTexture(new THREE.MeshStandardMaterial({
    map: tex, roughness: rough, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -layer, polygonOffsetUnits: -layer * 2,
  }));
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
}

// UV 按世界尺寸平铺的平面（钢丝网）
export function tiledPlane(w, h, tile = 0.4) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / tile), uv.getY(i) * (h / tile));
  return g;
}
