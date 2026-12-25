// 建模工具箱：倒角盒、倒角挤出、旋转体、扫掠管
// 关键手法是「面加权法线」：大面用平直法线，倒角只负责在两个面法线之间插值，
// 一圈窄倒角就能得到圆润的高光边，面数却只比直角盒子多几十个三角形。
import * as THREE from 'three';

const V2 = THREE.Vector2, V3 = THREE.Vector3;

class Mesh {
  constructor() { this.p = []; this.n = []; this.u = []; this.i = []; }
  v(x, y, z, nx, ny, nz, u = 0, w = 0) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.u.push(u, w);
    return this.p.length / 3 - 1;
  }
  tri(a, b, c) { this.i.push(a, b, c); }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setIndex(this.i);
    return g;
  }
}

const cache = new Map();
// 相同参数的几何只生成一次
export function once(key, make) {
  let g = cache.get(key);
  if (!g) { g = make(); cache.set(key, g); }
  return g;
}

// ---------------------------------------------------------------- 倒角盒（44 三角形）
export function chamferBox(w, h, d, c = -1) {
  const m = Math.min(w, h, d);
  if (c < 0) c = Math.min(0.012, m * 0.22);
  c = Math.min(c, m * 0.49);
  const k = `cb${w.toFixed(4)},${h.toFixed(4)},${d.toFixed(4)},${c.toFixed(4)}`;
  return once(k, () => {
    const M = new Mesh();
    const H = [w / 2, h / 2, d / 2];
    const id = {};
    // 8 个角 × 3 个朝向 = 24 顶点
    for (let s = 0; s < 8; s++) {
      const sg = [s & 1 ? 1 : -1, s & 2 ? 1 : -1, s & 4 ? 1 : -1];
      for (let a = 0; a < 3; a++) {
        const p = [0, 1, 2].map((j) => sg[j] * (j === a ? H[j] : H[j] - c));
        const n = [0, 0, 0]; n[a] = sg[a];
        const uv = a === 0 ? [p[2], p[1]] : a === 1 ? [p[0], p[2]] : [p[0], p[1]];
        id[s * 3 + a] = M.v(...p, ...n, uv[0], uv[1]);
      }
    }
    const P = M.p;
    const face = (...v) => {
      // 按质心方向统一绕序
      const g = (i) => new V3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
      const A = g(v[0]), B = g(v[1]), C = g(v[2]);
      const nn = new V3().crossVectors(B.clone().sub(A), C.clone().sub(A));
      const ctr = v.reduce((s, i) => s.add(g(i)), new V3());
      if (nn.dot(ctr) < 0) v.reverse();
      if (v.length === 3) M.tri(...v); else M.quad(...v);
    };
    for (let a = 0; a < 3; a++) {
      const b = (a + 1) % 3, e = (a + 2) % 3;
      for (const sa of [0, 1]) {
        const s = (x, y) => (sa << a) | (x << b) | (y << e);
        face(id[s(0, 0) * 3 + a], id[s(1, 0) * 3 + a], id[s(1, 1) * 3 + a], id[s(0, 1) * 3 + a]);
      }
      // 沿 a 轴的 4 条棱
      for (const x of [0, 1]) for (const y of [0, 1]) {
        const s0 = (x << b) | (y << e), s1 = s0 | (1 << a);
        face(id[s0 * 3 + b], id[s1 * 3 + b], id[s1 * 3 + e], id[s0 * 3 + e]);
      }
    }
    for (let s = 0; s < 8; s++) face(id[s * 3], id[s * 3 + 1], id[s * 3 + 2]);
    return M.build();
  });
}

// ---------------------------------------------------------------- 2D 轮廓
export function rrect(w, h, r, seg = 4, ox = 0, oy = 0) {
  const pts = [];
  const rr = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4);
  [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]].forEach(([sx, sy, q]) => {
    for (let i = 0; i <= seg; i++) {
      const a = (q + i / seg) * Math.PI / 2;
      pts.push([ox + sx * (w / 2 - rr) + Math.cos(a) * rr, oy + sy * (h / 2 - rr) + Math.sin(a) * rr]);
    }
  });
  return pts;
}
export function circle(r, seg = 24, ox = 0, oy = 0) {
  return Array.from({ length: seg }, (_, i) => {
    const a = (i / seg) * Math.PI * 2;
    return [ox + Math.cos(a) * r, oy + Math.sin(a) * r];
  });
}
// 多边形拐角倒圆；pts 元素为 [x, y, r?]
export function fillet(pts, r = 0.02, seg = 4) {
  const out = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
    const rr = p[2] ?? r;
    const da = [a[0] - p[0], a[1] - p[1]], db = [b[0] - p[0], b[1] - p[1]];
    const la = Math.hypot(...da), lb = Math.hypot(...db);
    const cosA = (da[0] * db[0] + da[1] * db[1]) / (la * lb);
    const half = Math.acos(Math.max(-1, Math.min(1, cosA))) / 2;
    if (rr <= 0 || half > 1.55) { out.push([p[0], p[1]]); continue; }
    const t = Math.min(rr / Math.tan(half), la * 0.48, lb * 0.48);
    const s = [p[0] + da[0] / la * t, p[1] + da[1] / la * t];
    const e = [p[0] + db[0] / lb * t, p[1] + db[1] / lb * t];
    for (let k = 0; k <= seg; k++) {
      const u = k / seg, v = 1 - u; // 二次贝塞尔近似圆角
      out.push([v * v * s[0] + 2 * u * v * p[0] + u * u * e[0], v * v * s[1] + 2 * u * v * p[1] + u * u * e[1]]);
    }
  }
  return out;
}
// 两圆外切「胶囊/连杆」轮廓：圆 (x0,y0,r0) 与 (x1,y1,r1)
export function linkShape(x0, y0, r0, x1, y1, r1, seg = 14) {
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy);
  const base = Math.atan2(dy, dx), b = Math.acos((r0 - r1) / L);
  const pts = [];
  for (let i = 0; i <= seg; i++) {
    const a = base - b + (2 * b * i) / seg;
    pts.push([x1 + Math.cos(a) * r1, y1 + Math.sin(a) * r1]);
  }
  for (let i = 0; i <= seg; i++) {
    const a = base + b + ((2 * Math.PI - 2 * b) * i) / seg;
    pts.push([x0 + Math.cos(a) * r0, y0 + Math.sin(a) * r0]);
  }
  return pts;
}

const area = (p) => {
  let a = 0;
  for (let i = 0, n = p.length; i < n; i++) { const q = p[(i + 1) % n]; a += p[i][0] * q[1] - q[0] * p[i][1]; }
  return a / 2;
};
const dedupe = (p) => p.filter((q, i) => {
  const o = p[(i + p.length - 1) % p.length];
  return Math.hypot(q[0] - o[0], q[1] - o[1]) > 1e-5;
});

// ---------------------------------------------------------------- 倒角挤出：XY 轮廓沿 Z 居中挤出
export function prism(pts, depth, { bevel = 0.006, holes = [], crease = 0.7, back = true } = {}) {
  const rings = [dedupe(pts.map((p) => [p[0], p[1]])), ...holes.map((h) => dedupe(h.map((p) => [p[0], p[1]])))];
  rings.forEach((r, i) => { if ((area(r) > 0) !== (i === 0)) r.reverse(); });
  const M = new Mesh();
  const hz = depth / 2, c = Math.min(bevel, depth * 0.45);
  const inset = [];
  for (const r of rings) {
    const n = r.length;
    const en = r.map((p, i) => {
      const q = r[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy);
      return [dy / l, -dx / l, l];
    });
    const ins = r.map((p, i) => {
      const a = en[(i + n - 1) % n], b = en[i];
      const k = c / Math.max(0.35, 1 + a[0] * b[0] + a[1] * b[1]);
      return [p[0] - (a[0] + b[0]) * k, p[1] - (a[1] + b[1]) * k];
    });
    inset.push(ins);
    let per = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, e = en[i], pe = en[(i + n - 1) % n], ne = en[j];
      const sm = (o) => {
        if (o[0] * e[0] + o[1] * e[1] < Math.cos(crease)) return [e[0], e[1]];
        const x = o[0] + e[0], y = o[1] + e[1], l = Math.hypot(x, y);
        return [x / l, y / l];
      };
      const na = sm(pe), nb = sm(ne);
      const p = r[i], q = r[j], z = hz - c;
      const s0 = M.v(p[0], p[1], -z, na[0], na[1], 0, per, -z), s1 = M.v(q[0], q[1], -z, nb[0], nb[1], 0, per + e[2], -z);
      const s2 = M.v(q[0], q[1], z, nb[0], nb[1], 0, per + e[2], z), s3 = M.v(p[0], p[1], z, na[0], na[1], 0, per, z);
      M.quad(s0, s1, s2, s3);
      if (c > 0) {
        const f0 = M.v(ins[i][0], ins[i][1], hz, 0, 0, 1), f1 = M.v(ins[j][0], ins[j][1], hz, 0, 0, 1);
        M.quad(s3, s2, f1, f0);
        if (back) {
          const b0 = M.v(ins[i][0], ins[i][1], -hz, 0, 0, -1), b1 = M.v(ins[j][0], ins[j][1], -hz, 0, 0, -1);
          M.quad(b0, b1, s1, s0);
        }
      }
      per += e[2];
    }
  }
  const vec = inset.map((r) => r.map((p) => new V2(p[0], p[1])));
  const tris = THREE.ShapeUtils.triangulateShape(vec[0], vec.slice(1));
  const all = vec.flat();
  const f = all.map((p) => M.v(p.x, p.y, hz, 0, 0, 1, p.x, p.y));
  const b = back ? all.map((p) => M.v(p.x, p.y, -hz, 0, 0, -1, p.x, p.y)) : null;
  for (const [x, y, z] of tris) {
    M.tri(f[x], f[y], f[z]);
    if (back) M.tri(b[z], b[y], b[x]);
  }
  return M.build();
}

// ---------------------------------------------------------------- 旋转体：profile [[r, y], ...] 自下而上，外法线朝外
export function revolve(profile, seg = 28, { crease = 0.6, arc = Math.PI * 2 } = {}) {
  const M = new Mesh();
  const S = [];
  for (let i = 0; i < profile.length - 1; i++) {
    const a = profile[i], b = profile[i + 1];
    const dr = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dr, dy);
    if (l > 1e-6) S.push({ a, b, n: [dy / l, -dr / l] });
  }
  let v = 0;
  S.forEach((s, i) => {
    const sm = (o) => {
      if (!o || o.n[0] * s.n[0] + o.n[1] * s.n[1] < Math.cos(crease)) return s.n;
      const x = o.n[0] + s.n[0], y = o.n[1] + s.n[1], l = Math.hypot(x, y);
      return [x / l, y / l];
    };
    const na = sm(S[i - 1]), nb = sm(S[i + 1]);
    const len = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
    let p0 = null;
    for (let k = 0; k <= seg; k++) {
      const t = (k / seg) * arc, cs = Math.cos(t), sn = Math.sin(t);
      const u = t * Math.max(s.a[0], s.b[0]);
      const x = M.v(s.a[0] * cs, s.a[1], s.a[0] * sn, na[0] * cs, na[1], na[0] * sn, u, v);
      const y = M.v(s.b[0] * cs, s.b[1], s.b[0] * sn, nb[0] * cs, nb[1], nb[0] * sn, u, v + len);
      if (p0) {
        if (s.b[0] > 1e-6) M.tri(p0[1], y, x);
        if (s.a[0] > 1e-6) M.tri(p0[0], p0[1], x);
        if (s.b[0] <= 1e-6) M.tri(p0[0], p0[1], x);
      }
      p0 = [x, y];
    }
    v += len;
  });
  return M.build();
}

// 带倒角的圆柱（轴向 y，居中）
export function cyl(r, h, seg = 24, c = -1, r2 = r) {
  if (c < 0) c = Math.min(0.008, r * 0.25, h * 0.25);
  return once(`cy${r},${h},${seg},${c},${r2}`, () => revolve([
    [0, -h / 2], [r - c, -h / 2], [r, -h / 2 + c], [r2, h / 2 - c], [r2 - c, h / 2], [0, h / 2],
  ], seg, { crease: 0.3 }));
}

// ---------------------------------------------------------------- 扫掠圆管：折线自动倒圆
export function pipe(points, r, { radial = 8, bend = 0.08, seg = 5, curve = false, closed = false } = {}) {
  const P = points.map((p) => (p.isVector3 ? p : new V3(...p)));
  let path = [];
  if (curve) path = new THREE.CatmullRomCurve3(P, closed, 'centripetal').getPoints((P.length - 1) * seg * 2);
  else {
    path.push(P[0]);
    for (let i = 1; i < P.length - 1; i++) {
      const a = P[i - 1].clone().sub(P[i]), b = P[i + 1].clone().sub(P[i]);
      const t = Math.min(bend, a.length() * 0.49, b.length() * 0.49);
      const s = P[i].clone().addScaledVector(a.normalize(), t), e = P[i].clone().addScaledVector(b.normalize(), t);
      for (let k = 0; k <= seg; k++) {
        const u = k / seg, w = 1 - u;
        path.push(new V3().addScaledVector(s, w * w).addScaledVector(P[i], 2 * u * w).addScaledVector(e, u * u));
      }
    }
    path.push(P[P.length - 1]);
  }
  const M = new Mesh();
  const T = path.map((p, i) => path[Math.min(i + 1, path.length - 1)].clone().sub(path[Math.max(i - 1, 0)]).normalize());
  let N = new V3(0, 1, 0);
  if (Math.abs(T[0].y) > 0.9) N.set(1, 0, 0);
  N.sub(T[0].clone().multiplyScalar(N.dot(T[0]))).normalize();
  let prev = null, len = 0;
  path.forEach((p, i) => {
    N = N.clone().sub(T[i].clone().multiplyScalar(N.dot(T[i]))).normalize();
    const B = new V3().crossVectors(T[i], N);
    if (i) len += p.distanceTo(path[i - 1]);
    const ring = [];
    for (let k = 0; k <= radial; k++) {
      const a = (k / radial) * Math.PI * 2;
      const n = N.clone().multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a));
      ring.push(M.v(p.x + n.x * r, p.y + n.y * r, p.z + n.z * r, n.x, n.y, n.z, a * r, len));
    }
    if (prev) for (let k = 0; k < radial; k++) M.quad(prev[k], prev[k + 1], ring[k + 1], ring[k]);
    prev = ring;
  });
  // 端盖
  for (const [i, sgn] of [[0, -1], [path.length - 1, 1]]) {
    const p = path[i], t = T[i].clone().multiplyScalar(sgn);
    const o = i === 0 ? 0 : (path.length - 1) * (radial + 1);
    const ctr = M.v(p.x, p.y, p.z, t.x, t.y, t.z);
    const rg = [];
    for (let k = 0; k <= radial; k++) {
      const q = (o + k) * 3;
      rg.push(M.v(M.p[q], M.p[q + 1], M.p[q + 2], t.x, t.y, t.z));
    }
    for (let k = 0; k < radial; k++) sgn > 0 ? M.tri(ctr, rg[k], rg[k + 1]) : M.tri(ctr, rg[k + 1], rg[k]);
  }
  return M.build();
}

// 地面/贴面四边形：中心 (0,0)，朝 +y
export function flatQuad(w, d) {
  return once(`fq${w},${d}`, () => {
    const M = new Mesh();
    const a = M.v(-w / 2, 0, d / 2, 0, 1, 0, 0, 0), b = M.v(w / 2, 0, d / 2, 0, 1, 0, 1, 0);
    const c = M.v(w / 2, 0, -d / 2, 0, 1, 0, 1, 1), e = M.v(-w / 2, 0, -d / 2, 0, 1, 0, 0, 1);
    M.quad(a, b, c, e);
    return M.build();
  });
}

// 任意平面多边形（xz 平面，朝 +y）
export function flatPoly(pts) {
  const M = new Mesh();
  const v = pts.map((p) => new V2(p[0], -p[1]));
  if (THREE.ShapeUtils.area(v) < 0) v.reverse();
  const id = v.map((p) => M.v(p.x, 0, -p.y, 0, 1, 0, p.x, p.y));
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(v, [])) M.tri(id[a], id[b], id[c]);
  return M.build();
}

export { Mesh as MeshBuilder };
