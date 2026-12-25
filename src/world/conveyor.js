// 动力辊筒输送线（可倾斜）：铝型材侧梁、辊筒、可调支腿、减速电机、光电开关、侧导向
import * as THREE from 'three';
import { TRANSFER_H } from '../config.js';
import { Batcher } from '../core/batcher.js';
import { P } from '../core/paint.js';
import { pipe, rrect } from '../core/geo.js';
import { rollerTexture, rollerGeometry } from '../fleet/amrModel.js';

const ROLLER_R = 0.03;
const PITCH = 0.125;

// 减速电机：散热筋电机 + 蜗轮箱，输出轴沿 x
export function gearMotor(b, x, y, z, s = 1, ry = 0) {
  b.at(x, y, z, ry, () => {
    b.box(P.steelGrey, 0.13, 0.15, 0.15, 0, 0, 0, 0, { c: 0.018 });
    b.cyl(P.steelGrey, 0.05, 0.02, s * 0.07, 0, 0, 'x', 20);
    b.cyl(P.midGrey, 0.062, 0.22, 0, 0, 0.19, 'z', 22);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      b.box(P.midGrey, 0.006, 0.02, 0.17, Math.cos(a) * 0.066, Math.sin(a) * 0.066, 0.19, 0, { rz: a + Math.PI / 2, c: 0, cast: false });
    }
    b.cyl(P.steelDark, 0.068, 0.045, 0, 0, 0.315, 'z', 22);
    b.box(P.steelDark, 0.075, 0.045, 0.09, 0, 0.082, 0.17);
    b.cyl(P.galv, 0.009, 0.03, 0.045, 0.085, 0.15, 'x', 10);
  });
}

export class Conveyor {
  /**
   * @param parent THREE.Object3D
   * @param a,b   {x,z} 世界坐标：输送中心线起止点（载具在其间运动）
   * @param opts  { width, h0, h1, motor, sensors, legs, guides }
   */
  constructor(parent, a, b, opts = {}) {
    const { width = 0.98, h0 = TRANSFER_H, h1 = h0, motor = true, sensors = true, legs = true, guides = false } = opts;
    this.a = new THREE.Vector3(a.x, h0, a.z);
    this.b = new THREE.Vector3(b.x, h1, b.z);
    this.speed = 0;
    const dx = b.x - a.x, dz = b.z - a.z;
    const flat = Math.hypot(dx, dz);
    const len = Math.hypot(flat, h1 - h0);
    this.length = len;

    this.group = new THREE.Group();
    this.group.position.set(a.x, 0, a.z);
    this.group.rotation.y = Math.atan2(dx, dz);
    parent.add(this.group);
    const pitch = -Math.atan2(h1 - h0, flat);

    // ---- 辊筒 ----
    this.tex = rollerTexture();
    const n = Math.max(2, Math.floor((len - 0.04) / PITCH));
    const start = (len - (n - 1) * PITCH) / 2;
    const zs = Array.from({ length: n }, (_, i) => +(start + i * PITCH).toFixed(4));
    const rollers = new THREE.Mesh(rollerGeometry(ROLLER_R, width - 0.03, zs, -ROLLER_R),
      new THREE.MeshStandardMaterial({ map: this.tex, roughness: 0.24, metalness: 1 }));
    rollers.position.y = h0;
    rollers.rotation.x = pitch;
    rollers.castShadow = rollers.receiveShadow = true;
    this.group.add(rollers);

    const B = new Batcher();
    const half = width / 2 + 0.022;
    B.at(0, h0, 0, 0, () => {
      for (const s of [-1, 1]) {
        // C 型侧梁：腹板 + 上下翼 + 蓝色装饰压条
        B.box(P.alu, 0.012, 0.15, len, s * half, -0.07, len / 2, 0, { c: 0.002 });
        B.box(P.alu, 0.042, 0.01, len, s * (half + 0.018), 0.002, len / 2, 0, { c: 0.002 });
        B.box(P.alu, 0.042, 0.01, len, s * (half + 0.018), -0.143, len / 2, 0, { c: 0.002 });
        B.box(P.navy, 0.006, 0.05, len - 0.02, s * (half + 0.008), -0.1, len / 2, 0, { c: 0.001, cast: false });
        for (const z of zs) B.bolt(P.steelGrey, s * (half + 0.008), -ROLLER_R, z, 'x', 0.011);
        if (guides) {
          const x = s * (half + 0.012);
          B.rod(P.safetyYellow, [x, 0.125, 0.04], [x, 0.125, len - 0.04], 0.014, 12);
          const m = Math.max(2, Math.round(len / 0.6));
          for (let i = 0; i <= m; i++) {
            const z = 0.08 + (i / m) * (len - 0.16);
            B.box(P.steelDark, 0.008, 0.13, 0.03, x + s * 0.012, 0.062, z, 0, { c: 0.002 });
            B.cyl(P.steelDark, 0.018, 0.022, x, 0.125, z, 'z', 10, { c: 0.002 });
          }
        }
      }
      for (let z = 0.12; z < len; z += 0.8) B.box(P.alu, width, 0.04, 0.04, 0, -0.12, z, 0, { c: 0.003 });
      if (sensors) {
        for (const z of [len - 0.2, 0.25]) {
          B.box(P.steelDark, 0.006, 0.09, 0.03, -half - 0.04, 0.035, z);
          B.box(P.black, 0.03, 0.045, 0.024, -half - 0.022, 0.062, z);
          B.box(P.glowBlue, 0.006, 0.006, 0.01, -half - 0.022, 0.087, z, 0, { c: 0, cast: false });
          B.box(P.steelDark, 0.006, 0.09, 0.03, half + 0.04, 0.035, z);
          B.cyl(P.red, 0.018, 0.008, half + 0.033, 0.062, z, 'x', 14);
          B.put(pipe([[-half - 0.022, 0.05, z - 0.02], [-half - 0.05, 0.0, z - 0.04], [-half - 0.045, -0.12, z - 0.1]], 0.004, { radial: 5 }), P.cable, 0, 0, 0, 0, 0, 0, { cast: false });
        }
        // 走线槽
        B.box(P.lightGrey, 0.03, 0.035, len - 0.2, -half - 0.03, -0.17, len / 2);
      }
    }, pitch);

    if (legs) {
      const nLeg = Math.max(2, Math.ceil(flat / 1.25) + 1);
      for (let i = 0; i < nLeg; i++) {
        const z = 0.1 + (i / (nLeg - 1)) * (flat - 0.2);
        const h = h0 + (h1 - h0) * (z / flat) - 0.148;
        for (const s of [-1, 1]) {
          const x = s * (half + 0.016);
          B.box(P.alu, 0.045, h - 0.06, 0.045, x, 0.06 + (h - 0.06) / 2, z, 0, { c: 0.003 });
          B.box(P.black, 0.003, h - 0.08, 0.009, x + s * 0.022, 0.06 + (h - 0.06) / 2, z, 0, { c: 0, cast: false });
          B.box(P.steelDark, 0.05, 0.07, 0.11, x, h - 0.02, z);
          B.cyl(P.galv, 0.009, 0.07, x, 0.045, z, 'y', 8, { c: 0 });
          B.cyl(P.black, 0.042, 0.018, x, 0.009, z, 'y', 18);
        }
        if (h > 0.25) B.box(P.alu, width - 0.02, 0.035, 0.035, 0, Math.min(0.2, h * 0.45), z, 0, { c: 0.003 });
      }
    }
    if (motor) {
      const mz = Math.min(flat - 0.45, flat * 0.68);
      const my = h0 + (h1 - h0) * (mz / flat) - 0.27;
      gearMotor(B, half - 0.14, my, mz, 1);
      // 链条护罩
      B.side(P.safetyYellow, rrect(0.1, 0.27, 0.05, 6, mz, my + 0.09), half + 0.045, 0.036, { bevel: 0.006 });
    }
    B.flush(this.group);
  }

  // 沿输送线参数 t∈[0,1] 的世界坐标（托盘底面中心）
  pointAt(t, out = new THREE.Vector3()) {
    return out.lerpVectors(this.a, this.b, t);
  }

  get yaw() {
    return this.group.rotation.y;
  }

  update(dt) {
    if (this.speed !== 0) this.tex.offset.x -= (this.speed * dt) / (2 * Math.PI * ROLLER_R);
  }
}

/**
 * 积放式站台：输送线上若干停位(参数 t)，载具从入口逐位前移到出口
 * 用于立体库出入库口、收发货口等
 */
export class Accumulator {
  constructor(conveyor, stops, { speed = 0.45, loadYaw = null } = {}) {
    this.conv = conveyor;
    this.stops = stops;               // t 值数组：stops[0] 入口，末位出口
    this.slots = new Array(stops.length).fill(null);
    this.moving = null;               // { load, i, k }
    this.speed = speed;
    this.loadYaw = loadYaw ?? conveyor.yaw;
    this._p = new THREE.Vector3();
  }

  get count() {
    return this.slots.filter(Boolean).length + (this.moving ? 1 : 0);
  }

  canEnter() {
    return !this.slots[0] && !(this.moving && this.moving.i === 0);
  }

  put(load) {
    this.slots[0] = load;
    this.place(load, this.stops[0]);
  }

  place(load, t) {
    this.conv.pointAt(t, this._p);
    load.group.position.copy(this._p);
    load.group.rotation.set(0, this.loadYaw, 0);
  }

  head() {
    const n = this.slots.length - 1;
    return this.slots[n];
  }

  takeHead() {
    const n = this.slots.length - 1;
    const l = this.slots[n];
    this.slots[n] = null;
    return l;
  }

  update(dt) {
    if (this.moving) {
      const m = this.moving;
      const span = Math.abs(this.stops[m.i + 1] - this.stops[m.i]) * this.conv.length;
      m.k = Math.min(1, m.k + (this.speed * dt) / Math.max(span, 0.01));
      const t = this.stops[m.i] + (this.stops[m.i + 1] - this.stops[m.i]) * m.k;
      this.place(m.load, t);
      if (m.k >= 1) {
        this.slots[m.i + 1] = m.load;
        this.moving = null;
      }
    }
    if (!this.moving) {
      for (let i = this.slots.length - 2; i >= 0; i--) {
        if (this.slots[i] && !this.slots[i + 1]) {
          this.moving = { load: this.slots[i], i, k: 0 };
          this.slots[i] = null;
          break;
        }
      }
    }
    this.conv.speed = this.moving || this.roll ? this.speed : 0;
    this.conv.update(dt);
  }
}
