// 现场人员：安全帽 + 反光背心 + 工装。行走者沿人行道往返，步态由四肢摆动驱动；固定岗有轻微姿态变化
import * as THREE from 'three';
import { fillet, revolve, rrect } from '../core/geo.js';
import { P, paint } from '../core/paint.js';
import { bakeOnce, solid } from '../core/batcher.js';

const SKIN = [0xc98f6b, 0xd9a47e, 0xa8714d, 0xe0b08c].map((c) => paint(c, 0.6, 0, 'plastic'));
const TROU = [0x27313d, 0x3a3f38, 0x2b2f4a].map((c) => paint(c, 0.85, 0, 'fiber'));
const SHIRT = [0x3b5470, 0x5b6470, 0x2f4a5e].map((c) => paint(c, 0.85, 0, 'fiber'));
const VEST = paint(0xf26a12, 0.7, 0, 'fiber'), VEST2 = paint(0xc6e01e, 0.7, 0, 'fiber');
const REFL = paint(0xe8ecee, 0.35, 0.2), HAIR = paint(0x1d1713, 0.8, 0, 'fiber');
const HAT = [P.white, P.safetyYellow, P.blue, P.red];

function torso(k, office) {
  return bakeOnce(`torso${k % 12}${office}`, (b) => {
    const top = office ? [paint(0xe8ebee, 0.8, 0, 'fiber'), paint(0x9db4c9, 0.8, 0, 'fiber'), paint(0x47515e, 0.8, 0, 'fiber')][k % 3] : SHIRT[k % 3];
    const v = k % 2 ? VEST : VEST2;
    // 躯干：分段椭圆截面
    b.plan(TROU[k % 3], rrect(0.3, 0.2, 0.09, 5), -0.1, 0.08, { bevel: 0.03 });
    b.plan(P.black, rrect(0.31, 0.21, 0.09, 5), 0.06, 0.095, { bevel: 0.004 });
    b.plan(office ? top : v, rrect(0.33, 0.215, 0.095, 6), 0.085, 0.36, { bevel: 0.03 });
    b.plan(office ? top : v, rrect(0.385, 0.225, 0.1, 6), 0.3, 0.52, { bevel: 0.055 });
    if (!office) {
      for (const y of [0.17, 0.3]) b.plan(REFL, rrect(y > 0.2 ? 0.336 : 0.336, 0.222, 0.097, 6), y, y + 0.045, { bevel: 0.002 });
      for (const s of [-1, 1]) for (const f of [-1, 1]) b.box(REFL, 0.04, 0.17, 0.006, s * 0.1, 0.42, f * 0.112, 0, { c: 0.002, rx: 0, cast: false });
    }
    b.cyl(SKIN[k % 4], 0.052, 0.1, 0, 0.55, 0.0, 'y', 16);
    // 头
    b.put(revolve([[0, 0.575], [0.045, 0.582], [0.074, 0.625], [0.086, 0.69], [0.084, 0.75], [0.06, 0.8], [0, 0.815]], 20, { crease: 1.2 }), SKIN[k % 4], 0, 0, 0.012);
    b.box(SKIN[k % 4], 0.022, 0.034, 0.03, 0, 0.685, 0.1, 0, { c: 0.01 });
    if (office) b.put(revolve([[0.088, 0.7], [0.095, 0.75], [0.08, 0.815], [0.04, 0.84], [0, 0.845]], 20, { crease: 1.2 }), HAIR, 0, 0, -0.004);
    else {
      b.put(revolve([[0.088, 0.735], [0.108, 0.74], [0.108, 0.755], [0.1, 0.79], [0.08, 0.835], [0.04, 0.862], [0, 0.868]], 24, { crease: 1.0 }), HAT[k % 4], 0, 0, 0.004);
      b.plan(HAT[k % 4], fillet([[-0.085, 0.03], [0.085, 0.03], [0.06, 0.15, 0.05], [-0.06, 0.15, 0.05]], 0.01, 5), 0.735, 0.746, { bevel: 0.003 });
      b.box(HAT[k % 4], 0.02, 0.02, 0.16, 0, 0.865, 0, 0, { c: 0.008 });
      b.box(P.glossBlack, 0.13, 0.028, 0.02, 0, 0.712, 0.09, 0, { c: 0.008 });
    }
  });
}
const thigh = (k) => bakeOnce('thigh' + (k % 3), (b) => {
  b.put(revolve([[0, -0.44], [0.055, -0.43], [0.06, -0.36], [0.078, -0.1], [0.08, 0], [0.05, 0.05], [0, 0.06]], 14, { crease: 1.2 }), TROU[k % 3]);
});
const shin = (k) => bakeOnce('shin' + (k % 3), (b) => {
  b.put(revolve([[0, -0.4], [0.05, -0.4], [0.054, -0.3], [0.062, -0.12], [0.058, 0], [0.03, 0.045], [0, 0.05]], 14, { crease: 1.2 }), TROU[k % 3]);
  b.side(P.black, fillet([[-0.06, -0.46], [0.17, -0.46], [0.18, -0.42, 0.03], [0.07, -0.36, 0.04], [0.05, -0.33], [-0.055, -0.33]], 0.015, 4), 0, 0.09, { bevel: 0.016 });
});
const upperArm = (k, o) => bakeOnce(`uarm${k % 3}${o}`, (b) => {
  const c = o ? [paint(0xe8ebee, 0.8, 0, 'fiber'), paint(0x9db4c9, 0.8, 0, 'fiber'), paint(0x47515e, 0.8, 0, 'fiber')][k % 3] : SHIRT[k % 3];
  b.put(revolve([[0, -0.28], [0.042, -0.27], [0.05, -0.1], [0.056, 0], [0.04, 0.045], [0, 0.055]], 12, { crease: 1.2 }), c);
});
const foreArm = (k, o) => bakeOnce(`farm${k % 12}${o}`, (b) => {
  const c = o ? [paint(0xe8ebee, 0.8, 0, 'fiber'), paint(0x9db4c9, 0.8, 0, 'fiber'), paint(0x47515e, 0.8, 0, 'fiber')][k % 3] : SHIRT[k % 3];
  b.put(revolve([[0, -0.24], [0.034, -0.235], [0.042, -0.05], [0.04, 0.02], [0, 0.04]], 12, { crease: 1.2 }), c);
  b.box(o ? SKIN[k % 4] : P.anthracite, 0.045, 0.1, 0.07, 0, -0.285, 0.008, 0, { c: 0.02 });
});
const tablet = () => bakeOnce('tablet', (b) => { b.box(P.black, 0.2, 0.012, 0.27, 0, 0, 0, 0, { c: 0.004 }); b.box(P.glowBlue, 0.17, 0.002, 0.23, 0, 0.007, 0, 0, { c: 0, cast: false }); });

export class Person {
  constructor(parent, k, { office = false, pose = 'stand', path = null, speed = 1.15, x = 0, y = 0, z = 0, yaw = 0 } = {}) {
    const g = this.group = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = yaw;
    const s = 0.96 + ((k * 37) % 9) / 100;
    g.scale.setScalar(s);
    parent.add(g);
    this.hip = new THREE.Group();
    this.hip.position.y = 0.94;
    g.add(this.hip);
    solid(torso(k, office), this.hip);
    const limb = (geoA, geoB, px, py, len) => {
      const a = new THREE.Group(), b = new THREE.Group();
      a.position.set(px, py, 0);
      b.position.y = -len;
      solid(geoA, a); solid(geoB, b);
      a.add(b);
      this.hip.add(a);
      return [a, b];
    };
    this.legs = [-1, 1].map((d) => limb(thigh(k), shin(k), d * 0.088, -0.05, 0.43));
    this.arms = [-1, 1].map((d) => { const l = limb(upperArm(k, office), foreArm(k, office), d * 0.215, 0.455, 0.27); l[0].rotation.z = d * 0.1; return l; });
    this.pose = pose;
    this.t = k * 1.7;
    this.speed = speed;
    if (path) { this.path = path.map((p) => new THREE.Vector2(p[0], p[1])); this.i = 0; this.dir = 1; g.position.set(path[0][0], y, path[0][1]); }
    if (pose === 'tablet') { const t = solid(tablet(), this.hip); t.position.set(0, 0.24, 0.32); t.rotation.x = 0.55; }
    this.setPose();
  }

  setPose() {
    const [L, R] = this.arms;
    if (this.pose === 'tablet') { for (const [a, b] of this.arms) { a.rotation.x = -0.35; b.rotation.x = -1.25; } L[0].rotation.z = 0.05; R[0].rotation.z = -0.05; }
    if (this.pose === 'sit') {
      this.hip.position.y = 0.56;
      for (const [a, b] of this.legs) { a.rotation.x = -1.5; b.rotation.x = 1.45; }
      for (const [a, b] of this.arms) { a.rotation.x = -0.75; b.rotation.x = -0.75; }
    }
    if (this.pose === 'work') for (const [a, b] of this.arms) { a.rotation.x = -0.6; b.rotation.x = -0.9; }
  }

  update(dt) {
    this.t += dt;
    if (!this.path) {
      this.hip.rotation.y = Math.sin(this.t * 0.35) * 0.12;
      this.hip.rotation.x = this.pose === 'sit' ? 0.05 : 0.02 * Math.sin(this.t * 0.8);
      if (this.pose === 'work' || this.pose === 'sit') this.arms[1][1].rotation.x = (this.pose === 'sit' ? -0.75 : -0.9) + Math.sin(this.t * 2.1) * 0.12;
      return;
    }
    const g = this.group, P0 = this.path;
    if (this.rest > 0) { this.rest -= dt; this.swing(0); return; }
    const n = P0[this.i + this.dir];
    const dx = n.x - g.position.x, dz = n.y - g.position.z, d = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    let dy = Math.atan2(Math.sin(yaw - g.rotation.y), Math.cos(yaw - g.rotation.y));
    g.rotation.y += dy * Math.min(1, dt * 5);
    const step = Math.min(d, this.speed * dt * (Math.abs(dy) > 1 ? 0.2 : 1));
    if (d > 1e-4) { g.position.x += dx / d * step; g.position.z += dz / d * step; }
    if (d < 0.05) {
      this.i += this.dir;
      if (this.i === 0 || this.i === P0.length - 1) { this.dir *= -1; this.rest = 3 + (this.t % 4); }
    }
    this.swing(1);
  }

  swing(k) {
    const w = this.t * this.speed * 4.6;
    this.legs.forEach(([a, b], i) => {
      const ph = w + i * Math.PI;
      a.rotation.x = -Math.sin(ph) * 0.46 * k;
      b.rotation.x = Math.max(0, Math.cos(ph)) * 0.85 * k + 0.04;
    });
    if (this.pose !== 'tablet') this.arms.forEach(([a, b], i) => { a.rotation.x = Math.sin(w + i * Math.PI) * 0.4 * k; b.rotation.x = -0.3 * k - 0.1; });
    this.hip.position.y = 0.94 + Math.abs(Math.cos(w)) * 0.022 * k;
  }
}
