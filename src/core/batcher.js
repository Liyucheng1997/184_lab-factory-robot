// 合批：把任意多的构件写进一张网格。
// 「漆面」(paint) 不是 THREE 材质，而是逐顶点的 颜色/粗糙度/金属度/质感类型，
// 因此同一组里无论多少种颜色和材质，都只占一次 draw call。
import * as THREE from 'three';
import { chamferBox, cyl as cylGeo, once, prism } from './geo.js';
import { UBER } from './paint.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
const _n3 = new THREE.Matrix3();
const Z = new THREE.Vector3(0, 0, 1), Y = new THREE.Vector3(0, 1, 0);

export class Batcher {
  constructor({ material = UBER } = {}) {
    this.uber = material;
    this.buckets = new Map();
    this.stack = [new THREE.Matrix4()];
  }

  // 局部坐标系：在 fn 内添加的构件都叠加该变换
  at(x, y, z, ry, fn, rx = 0, rz = 0) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), _s.set(1, 1, 1));
    this.stack.push(this.stack[this.stack.length - 1].clone().multiply(m));
    fn(this);
    this.stack.pop();
    return this;
  }

  add(geo, paint, matrix = null, { cast = true, receive = true } = {}) {
    const isMat = !!paint.isMaterial;
    const key = (isMat ? paint.uuid : 'uber') + (cast ? 'c' : '') + (receive ? 'r' : '');
    let b = this.buckets.get(key);
    if (!b) this.buckets.set(key, b = { material: isMat ? paint : this.uber, isMat, cast, receive, items: [] });
    const top = this.stack[this.stack.length - 1];
    b.items.push({ geo, paint, m: matrix ? top.clone().multiply(matrix) : top.clone() });
    return this;
  }

  put(geo, paint, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, opts) {
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(1, 1, 1));
    return this.add(geo, paint, _m.clone(), opts);
  }

  // 中心在 (x,y,z) 的倒角盒；c 为倒角宽（默认随尺寸自动）
  box(paint, w, h, d, x, y, z, ry = 0, opts = {}) {
    return this.put(chamferBox(w, h, d, opts.c ?? -1), paint, x, y, z, opts.rx || 0, ry, opts.rz || 0, opts);
  }

  cyl(paint, r, len, x, y, z, axis = 'y', seg = 20, opts = {}) {
    return this.put(cylGeo(r, len, seg, opts.c ?? -1, opts.r2 ?? r), paint, x, y, z,
      axis === 'z' ? Math.PI / 2 : 0, 0, axis === 'x' ? -Math.PI / 2 : 0, opts);
  }

  // 平面轮廓 [x, z] 竖直挤出 y0→y1
  plan(paint, pts, y0, y1, opts = {}) {
    return this.put(prism(pts.map((p) => [p[0], -p[1]]), y1 - y0, opts), paint, 0, (y0 + y1) / 2, 0, -Math.PI / 2, 0, 0, opts);
  }
  // 侧面轮廓 [z, y] 沿 x 挤出，中心 x、宽 w
  side(paint, pts, x, w, opts = {}) {
    return this.put(prism(pts, w, opts), paint, x, 0, 0, 0, -Math.PI / 2, 0, opts);
  }
  // 正面轮廓 [x, y] 沿 z 挤出，中心 z、厚 d
  front(paint, pts, z, d, opts = {}) {
    return this.put(prism(pts, d, opts), paint, 0, 0, z, 0, 0, 0, opts);
  }

  // 两点间方管
  beam(paint, a, b, w, h = w, opts) {
    const A = a.isVector3 ? a : new THREE.Vector3(...a), B = b.isVector3 ? b : new THREE.Vector3(...b);
    const d = B.clone().sub(A), len = d.length();
    d.divideScalar(len);
    // 保持截面上方向朝上
    const up = Math.abs(d.y) > 0.999 ? Z : Y;
    const X = new THREE.Vector3().crossVectors(up, d).normalize();
    const U = new THREE.Vector3().crossVectors(d, X);
    const m = new THREE.Matrix4().makeBasis(X, U, d).setPosition(A.add(B).multiplyScalar(0.5));
    return this.add(chamferBox(w, h, +len.toFixed(4), Math.min(0.01, Math.min(w, h) * 0.2)), paint, m, opts);
  }

  // 两点间圆管
  rod(paint, a, b, r, seg = 10, opts) {
    const A = a.isVector3 ? a : new THREE.Vector3(...a), B = b.isVector3 ? b : new THREE.Vector3(...b);
    const d = B.clone().sub(A), len = d.length();
    const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.normalize()))
      .setPosition(A.add(B).multiplyScalar(0.5));
    return this.add(cylGeo(r, +len.toFixed(4), seg, 0), paint, m, opts);
  }

  // H 型钢：长度沿 y
  hBeam(paint, x, y0, y1, z, size = 0.36, ry = 0, opts) {
    const h = y1 - y0;
    return this.at(x, (y0 + y1) / 2, z, ry, () => {
      for (const s of [-1, 1]) this.box(paint, 0.026, h, size, s * (size / 2 - 0.013), 0, 0, 0, opts);
      this.box(paint, size - 0.052, h, 0.016, 0, 0, 0, 0, opts);
    });
  }

  // 六角螺栓头，朝向 axis 正向/负向
  bolt(paint, x, y, z, axis = 'y', r = 0.012) {
    return this.cyl(paint, r, r * 1.1, x, y, z, axis, 6, { c: r * 0.18, cast: false });
  }

  // 合成 BufferGeometry（仅漆面件）
  bake() {
    const items = [];
    for (const b of this.buckets.values()) if (!b.isMat) items.push(...b.items);
    this.buckets.clear();
    return merge(items, false);
  }

  flush(parent) {
    const out = [];
    for (const b of this.buckets.values()) {
      if (!b.items.length) continue;
      const mesh = new THREE.Mesh(merge(b.items, b.isMat), b.material);
      mesh.castShadow = b.cast;
      mesh.receiveShadow = b.receive;
      parent.add(mesh);
      out.push(mesh);
    }
    this.buckets.clear();
    return out;
  }
}

function merge(items, isMat) {
  let nv = 0, ni = 0;
  for (const { geo } of items) {
    nv += geo.attributes.position.count;
    ni += geo.index ? geo.index.count : geo.attributes.position.count;
  }
  const pos = new Float32Array(nv * 3), nor = new Int16Array(nv * 4);
  const uv = isMat ? new Float32Array(nv * 2) : null;
  const col = isMat ? null : new Uint16Array(nv * 4), srf = isMat ? null : new Uint8Array(nv * 4);
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let vo = 0, io = 0;
  for (const { geo, m, paint } of items) {
    const P = geo.attributes.position, N = geo.attributes.normal, U = geo.attributes.uv;
    const e = m.elements, n = _n3.getNormalMatrix(m).elements, cnt = P.count;
    const pre = !isMat && geo.attributes.aCol; // 已烘焙的几何保留自身漆面
    const pc = !isMat && !pre ? paint : null;
    for (let i = 0; i < cnt; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i), o = vo + i;
      pos[o * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
      pos[o * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      pos[o * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      const a = N.getX(i), b = N.getY(i), c = N.getZ(i);
      const nx = n[0] * a + n[3] * b + n[6] * c, ny = n[1] * a + n[4] * b + n[7] * c, nz = n[2] * a + n[5] * b + n[8] * c;
      const l = 32767 / (Math.hypot(nx, ny, nz) || 1);
      nor[o * 4] = nx * l; nor[o * 4 + 1] = ny * l; nor[o * 4 + 2] = nz * l;
      if (isMat) {
        if (U) { uv[o * 2] = U.getX(i); uv[o * 2 + 1] = U.getY(i); }
      } else if (pre) {
        for (let k = 0; k < 4; k++) {
          col[o * 4 + k] = pre.array[i * 4 + k];
          srf[o * 4 + k] = geo.attributes.aSrf.array[i * 4 + k];
        }
      } else {
        col[o * 4] = pc.c[0]; col[o * 4 + 1] = pc.c[1]; col[o * 4 + 2] = pc.c[2]; col[o * 4 + 3] = pc.c[3];
        srf[o * 4] = pc.s[0]; srf[o * 4 + 1] = pc.s[1]; srf[o * 4 + 2] = pc.s[2]; srf[o * 4 + 3] = 255;
      }
    }
    const flip = m.determinant() < 0;
    const k = geo.index ? geo.index.count : cnt;
    for (let i = 0; i < k; i += 3) {
      const g = (j) => vo + (geo.index ? geo.index.getX(i + j) : i + j);
      idx[io++] = g(0); idx[io++] = g(flip ? 2 : 1); idx[io++] = g(flip ? 1 : 2);
    }
    vo += cnt;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
  if (isMat) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  else {
    g.setAttribute('aCol', new THREE.BufferAttribute(col, 4, true));
    g.setAttribute('aSrf', new THREE.BufferAttribute(srf, 4, true));
  }
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

// 把构件烘成一份共享几何：fn(batcher)；多处实例共用
export function bakeOnce(key, fn) {
  return once('bake:' + key, () => {
    const b = new Batcher();
    fn(b);
    return b.bake();
  });
}

// 用共享几何生成网格
export function solid(geo, parent, { material = UBER, cast = true, receive = true } = {}) {
  const m = new THREE.Mesh(geo, material);
  m.castShadow = cast;
  m.receiveShadow = receive;
  if (parent) parent.add(m);
  return m;
}
