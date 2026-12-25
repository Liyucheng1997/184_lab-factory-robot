// 六轴工业机器人：正向运动学层级 + 解析逆解（腕部竖直向下的上下料姿态）
// J1 绕竖直轴回转；J2/J3 俯仰构成平面二连杆；J5 保证工具垂直向下；J6 对齐夹爪
import * as THREE from 'three';
import { fillet, linkShape, pipe, revolve, rrect } from '../core/geo.js';
import { P } from '../core/paint.js';
import { canvasTex, decal } from '../core/materials.js';
import { bakeOnce, solid } from '../core/batcher.js';
import { smooth, clamp01 } from '../core/proc.js';

const PED = 0.45;      // 底座高度
const H0 = 1.18;       // 肩部轴心高度（相对地面）
const A1 = 0.28;       // 肩部前偏
const L2 = 1.1;        // 大臂
const L3 = 1.2;        // 小臂（肘 → 腕心）
const LT = 0.34;       // 腕心 → TCP（夹爪指尖中心）

let brand = null;
const brandTex = () => brand ??= canvasTex(1024, 234, (ctx) => {
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  ctx.font = '900 150px "Segoe UI", sans-serif';
  ctx.fillText('NEXA', 20, 122);
  ctx.font = '600 84px "Segoe UI", sans-serif';
  ctx.fillText('R210-50', 500, 128);
});

const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class RobotArm {
  constructor(parent, base) {
    this.base = base.clone();
    this.group = new THREE.Group();
    this.group.position.copy(base);
    parent.add(this.group);
    this.j = [0, 0, 0, 0, 0, 0];
    this.cyl = { th: 0, rho: 1.2, y: 1.6 };   // 当前 TCP（柱坐标）
    this.toolYaw = 0;
    this.grip = 1;
    this.build();
    this.solveCyl(this.cyl.th, this.cyl.rho, this.cyl.y, 0);
  }

  build() {
    const grp = (parent, x = 0, y = 0, z = 0) => {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      parent.add(g);
      return g;
    };
    const O = P.robotOrange, D = P.steelDark;
    const boltRing = (b, x, r, n, s, br = 0.011) => { // 关节端盖螺栓圈（轴向 x）
      for (let i = 0; i < n; i++) {
        const t = (i / n) * Math.PI * 2;
        b.bolt(P.galv, x, Math.sin(t) * r, Math.cos(t) * r, 'x', br);
      }
    };
    // 伺服电机：法兰 + 黑色机身 + 接插件
    const servo = (b, x, y, z, axis, dir, r, len) => {
      const at = (d) => [x + (axis === 'x' ? dir * d : 0), y + (axis === 'y' ? dir * d : 0), z + (axis === 'z' ? dir * d : 0)];
      b.cyl(P.steelGrey, r * 1.12, 0.022, ...at(0.011), axis, 24);
      b.cyl(P.black, r, len, ...at(0.02 + len / 2), axis, 24, { c: 0.012 });
      b.cyl(P.steelDark, r * 0.86, 0.03, ...at(len + 0.03), axis, 24, { c: 0.01 });
    };

    // ================= 底座 =================
    solid(bakeOnce('armBase', (b) => {
      b.box(P.steelGrey, 0.98, 0.03, 0.98, 0, 0.015, 0, 0, { c: 0.008 });
      for (const x of [-1, 1]) for (const z of [-1, 1]) {
        b.bolt(P.galv, x * 0.43, 0.04, z * 0.43, 'y', 0.02);
        b.bolt(P.galv, x * 0.43, 0.04, z * 0.18, 'y', 0.02);
      }
      // 钢制立座
      b.plan(P.anthracite, rrect(0.7, 0.7, 0.08, 5), 0.03, PED - 0.03, { bevel: 0.012 });
      b.plan(P.steelGrey, rrect(0.76, 0.76, 0.1, 5), PED - 0.03, PED, { bevel: 0.006 });
      for (let i = 0; i < 8; i++) b.bolt(P.galv, Math.cos(i * 0.785 + 0.39) * 0.335, PED + 0.008, Math.sin(i * 0.785 + 0.39) * 0.335, 'y', 0.015);
      // 铸造底座：下宽上窄
      b.put(revolve([[0, PED], [0.3, PED], [0.305, PED + 0.035], [0.255, PED + 0.07], [0.235, PED + 0.12], [0.25, PED + 0.17], [0.285, PED + 0.195], [0.285, PED + 0.215], [0, PED + 0.215]], 44), O);
      // 后部接线面板 + 重载连接器
      b.box(O, 0.3, 0.15, 0.16, 0, PED + 0.1, -0.27, 0, { c: 0.02 });
      b.box(D, 0.24, 0.1, 0.012, 0, PED + 0.1, -0.354);
      for (const x of [-0.07, 0.03]) {
        b.box(P.steelGrey, 0.07, 0.07, 0.05, x, PED + 0.1, -0.375, 0, { c: 0.01 });
        b.put(pipe([[x, PED + 0.1, -0.39], [x, PED + 0.08, -0.5], [x + 0.02, 0.1, -0.52], [x + 0.05, 0.03, -0.42]], 0.018, { bend: 0.09 }), P.cable);
      }
      b.box(P.white, 0.12, 0.07, 0.004, 0, 0.28, 0.352, 0, { cast: false });
      b.box(P.safetyYellow, 0.09, 0.08, 0.004, 0.2, 0.28, 0.352, 0, { cast: false });
    }), this.group);

    // ================= J1 回转座 =================
    this.turret = grp(this.group, 0, PED + 0.22, 0);
    const SY = H0 - PED - 0.22;
    solid(bakeOnce('armTurret', (b) => {
      b.put(revolve([[0, 0], [0.285, 0], [0.29, 0.008], [0.29, 0.07], [0.265, 0.1], [0, 0.1]], 44), O);
      // 铸造叉座：由回转盘过渡到肩轴
      const prof = fillet([[-0.24, 0.07, 0.02], [0.24, 0.07, 0.03], [A1 + 0.17, SY - 0.1, 0.08], [A1 + 0.18, SY + 0.08, 0.1], [A1 + 0.08, SY + 0.19, 0.12], [A1 - 0.1, SY + 0.18, 0.12], [A1 - 0.2, SY + 0.02, 0.12], [-0.2, 0.3, 0.12]], 0.05, 7);
      b.side(O, prof, 0.195, 0.09, { bevel: 0.016 });
      b.side(O, prof, -0.195, 0.09, { bevel: 0.016 });
      b.side(O, fillet([[-0.22, 0.07], [0.2, 0.07], [0.24, 0.24, 0.06], [-0.18, 0.29, 0.06]], 0.03, 5), 0, 0.34, { bevel: 0.01 });
      // J1/J2 伺服
      servo(b, -0.07, 0.27, -0.13, 'y', 1, 0.075, 0.2);
      servo(b, 0.238, SY, A1, 'x', 1, 0.088, 0.19);
      b.box(P.steelGrey, 0.05, 0.06, 0.07, 0.36, SY + 0.09, A1, 0, { c: 0.01 });
      b.put(revolve([[0, 0], [0.13, 0], [0.13, 0.014], [0.1, 0.026], [0, 0.026]], 32), D, -0.24, SY, A1, 0, 0, Math.PI / 2);
      b.at(0, SY, A1, 0, () => boltRing(b, -0.262, 0.112, 10, -1));
      // 线缆：由回转座中心引出绕向肩部
      b.put(pipe([[0.05, 0.1, -0.25], [0.05, 0.32, -0.3], [-0.05, 0.62, -0.1], [-0.07, SY + 0.26, A1 - 0.17]], 0.03, { curve: true, radial: 12, seg: 6 }), P.cable);
      b.cyl(P.steelGrey, 0.038, 0.03, -0.06, SY + 0.17, A1 - 0.215, 'y', 14);
    }), this.turret);

    // ================= J2 大臂 =================
    this.shoulder = grp(this.turret, 0, SY, A1);
    solid(bakeOnce('armUpper', (b) => {
      // 连杆本体：两侧面板 + 收窄中段，形成工字截面的铸件感
      b.side(O, linkShape(0, 0, 0.165, 0, L2, 0.135, 16), 0, 0.17, { bevel: 0.022 });
      b.side(O, linkShape(0, 0.02, 0.182, 0, L2 - 0.02, 0.15, 16), 0, 0.075, { bevel: 0.014 });
      // 侧面减重凹槽（深色内衬，贴品牌字）
      for (const s of [-1, 1]) {
        b.side(P.anthracite, fillet([[-0.075, 0.27], [0.075, 0.27], [0.062, L2 - 0.24], [-0.062, L2 - 0.24]], 0.035, 5), s * 0.0825, 0.008, { bevel: 0.002, cast: false });
        // 肩、肘轴端盖
        b.cyl(O, 0.15, 0.03, s * 0.095, 0, 0, 'x', 36, { c: 0.01 });
        b.cyl(D, 0.085, 0.03, s * 0.103, 0, 0, 'x', 28, { c: 0.008 });
        boltRing(b, s * 0.113, 0.12, 12, s);
        b.cyl(O, 0.122, 0.03, s * 0.095, L2, 0, 'x', 32, { c: 0.01 });
        b.cyl(D, 0.068, 0.03, s * 0.103, L2, 0, 'x', 24, { c: 0.008 });
        boltRing(b, s * 0.113, 0.097, 10, s, 0.009);
      }
      // 背侧管线包 + 固定卡箍
      b.put(pipe([[-0.06, 0.12, -0.2], [-0.03, 0.4, -0.24], [0, 0.75, -0.235], [0.02, L2 - 0.02, -0.25], [0.02, L2 + 0.13, -0.18]], 0.03, { curve: true, radial: 12, seg: 7 }), P.cable);
      for (const y of [0.34, 0.8]) {
        b.box(P.steelGrey, 0.09, 0.035, 0.07, -0.01, y, -0.21, 0, { c: 0.008 });
        b.cyl(P.steelGrey, 0.04, 0.04, -0.01, y, -0.238, 'y', 16);
      }
    }), this.shoulder);
    // 品牌贴花
    for (const s of [-1, 1]) {
      const d = decal(brandTex(), 0.46, 0.105, { rough: 0.35, layer: 4 });
      d.position.set(s * 0.0905, L2 / 2 + 0.01, 0);
      d.rotation.set(0, s * Math.PI / 2, 0);
      d.rotateZ(Math.PI / 2);
      this.shoulder.add(d);
    }

    // ================= J3 肘 + 小臂 =================
    this.elbow = grp(this.shoulder, 0, L2, 0);
    solid(bakeOnce('armFore', (b) => {
      // 肘部叉座包住大臂端部
      const prof = fillet([[-0.24, -0.09, 0.05], [0.12, -0.15, 0.08], [0.27, -0.12, 0.05], [0.29, 0.13, 0.05], [0.08, 0.2, 0.08], [-0.24, 0.18, 0.06]], 0.05, 6);
      for (const s of [-1, 1]) b.side(O, prof, s * 0.155, 0.075, { bevel: 0.016 });
      b.box(O, 0.3, 0.2, 0.1, 0, 0.03, 0.235, 0, { c: 0.025 });
      b.box(O, 0.3, 0.09, 0.42, 0, 0.165, 0.02, 0, { c: 0.028 });
      b.box(O, 0.3, 0.2, 0.06, 0, 0.05, -0.215, 0, { c: 0.02 });
      // 三联腕部电机
      servo(b, -0.09, 0.09, -0.245, 'z', -1, 0.052, 0.16);
      servo(b, 0.09, 0.09, -0.245, 'z', -1, 0.052, 0.16);
      servo(b, 0, -0.015, -0.245, 'z', -1, 0.052, 0.13);
      for (const s of [-1, 1]) { b.cyl(D, 0.075, 0.016, s * 0.198, 0, 0, 'x', 24); boltRing(b, s * 0.196, 0.098, 8, s, 0.009); }
      // 小臂：铸造锥筒，根部与端部加粗
      b.put(revolve([[0.0, 0.27], [0.15, 0.27], [0.155, 0.285], [0.155, 0.32], [0.128, 0.37], [0.112, 0.46], [0.094, L3 - 0.3], [0.098, L3 - 0.27], [0.105, L3 - 0.25], [0.105, L3 - 0.2], [0.08, L3 - 0.18], [0, L3 - 0.18]], 36), O, 0, 0, 0, Math.PI / 2);
      b.cyl(P.steelGrey, 0.108, 0.018, 0, 0, L3 - 0.225, 'z', 32);
      // 腕叉
      const fork = linkShape(L3 - 0.2, 0, 0.09, L3, 0, 0.074, 12);
      for (const s of [-1, 1]) {
        b.side(O, fork, s * 0.086, 0.036, { bevel: 0.01 });
        b.cyl(D, 0.05, 0.014, s * 0.108, 0, L3, 'x', 22);
        boltRing(b, s * 0.106, 0, 1, s, 0.012);
      }
      // 小臂上方管线
      b.put(pipe([[0.02, 0.2, -0.17], [0.02, 0.27, 0.02], [0.02, 0.235, 0.3], [0, 0.165, 0.6], [0, 0.155, L3 - 0.28], [0, 0.2, L3 - 0.05]], 0.026, { curve: true, radial: 12, seg: 7 }), P.cable);
      for (const z of [0.45, L3 - 0.3]) { b.box(P.steelGrey, 0.05, 0.06, 0.035, 0, 0.12, z, 0, { c: 0.006 }); b.cyl(P.steelGrey, 0.035, 0.04, 0, z < 0.6 ? 0.19 : 0.155, z, 'z', 16); }
    }), this.elbow);

    // ================= J5 腕 =================
    this.wrist = grp(this.elbow, 0, 0, L3);
    solid(bakeOnce('armWrist', (b) => {
      b.cyl(O, 0.07, 0.13, 0, 0, 0, 'x', 30, { c: 0.01 });
      b.put(revolve([[0, 0.02], [0.066, 0.02], [0.066, 0.06], [0.055, 0.078], [0, 0.078]], 28), O, 0, 0, 0, Math.PI / 2);
      b.put(pipe([[0, 0.2, -0.05], [0, 0.2, 0.06], [0.03, 0.12, 0.13], [0.06, 0.06, 0.15]], 0.017, { curve: true, radial: 10, seg: 6 }), P.cable);
    }), this.wrist);

    // ================= J6 法兰 + 快换盘 + 伺服夹爪 =================
    this.tool = grp(this.wrist);
    solid(bakeOnce('armTool', (b) => {
      b.cyl(P.steelGrey, 0.052, 0.02, 0, 0, 0.088, 'z', 28);
      b.cyl(P.alu, 0.062, 0.022, 0, 0, 0.11, 'z', 30);
      b.cyl(P.blue, 0.058, 0.012, 0, 0, 0.127, 'z', 30);
      b.box(P.anthracite, 0.21, 0.105, 0.085, 0, 0, 0.176, 0, { c: 0.012 });
      b.box(P.alu, 0.3, 0.075, 0.02, 0, 0, 0.226, 0, { c: 0.004 });
      for (const y of [-0.026, 0.026]) b.rod(P.chrome, [-0.145, y, 0.236], [0.145, y, 0.236], 0.0065, 10);
      b.cyl(P.brass, 0.008, 0.03, 0.115, 0.03, 0.16, 'x', 10);
      b.cyl(P.brass, 0.008, 0.03, 0.115, -0.01, 0.16, 'x', 10);
      b.put(pipe([[0.13, 0.03, 0.16], [0.17, 0.05, 0.14], [0.12, 0.09, 0.1], [0.06, 0.065, 0.1]], 0.006, { curve: true, radial: 6 }), P.blue);
      b.cyl(P.glowBlue, 0.005, 0.006, -0.06, 0.054, 0.17, 'y', 8, { c: 0, cast: false });
    }), this.tool);
    this.fingers = [];
    const finger = bakeOnce('armFinger', (b) => {
      b.box(P.steelGrey, 0.05, 0.085, 0.03, 0.012, 0, -0.045, 0, { c: 0.004 });
      b.box(P.alu, 0.022, 0.065, 0.1, 0.006, 0, 0.0, 0, { c: 0.004 });
      b.box(P.black, 0.012, 0.06, 0.05, -0.011, 0, 0.032, 0, { c: 0.002 });
    });
    for (const s of [-1, 1]) {
      const f = solid(finger, this.tool);
      f.position.set(s * 0.12, 0, LT - 0.04);
      if (s < 0) f.rotation.z = Math.PI;
      this.fingers.push(f);
    }
    this.tcpAnchor = grp(this.tool, 0, 0, LT - 0.02);
  }

  setGrip(open) {
    this.grip = open;
    const w = 0.07 + open * 0.07;
    this.fingers[0].position.x = -w;
    this.fingers[1].position.x = w;
  }

  // 柱坐标逆解：th 方位角(世界 yaw)，rho 水平半径，y TCP 高度
  solveCyl(th, rho, y, toolYaw) {
    const wx = rho - A1;
    const wy = y + LT - H0;
    let d = Math.hypot(wx, wy);
    d = Math.min(Math.max(d, Math.abs(L2 - L3) + 0.02), L2 + L3 - 0.01);
    const phi = Math.atan2(wy, wx);
    const psi = Math.acos(clamp(((L2 * L2) + d * d - L3 * L3) / (2 * L2 * d)));
    const ua = phi + psi;                       // 大臂与水平夹角（肘上解）
    const alpha = Math.PI / 2 - ua;             // J2：自竖直向前倾
    const ux = L2 * Math.cos(ua), uy = L2 * Math.sin(ua);
    const delta = Math.atan2(wy * (d / Math.hypot(wx, wy) || 1) - uy, wx * (d / Math.hypot(wx, wy) || 1) - ux);
    const gamma = -delta;
    const j3 = gamma - alpha;
    const j5 = delta + Math.PI / 2;
    const j1 = th - this.yawOffset();
    this.j = [j1, alpha, j3, 0, j5, wrapPi(j1 - toolYaw)];
    this.turret.rotation.y = j1;
    this.shoulder.rotation.x = alpha;
    this.elbow.rotation.x = j3;
    this.wrist.rotation.x = j5;
    this.tool.rotation.z = this.j[5];
  }

  yawOffset() {
    return 0;
  }

  // 世界坐标 → 柱坐标
  toCyl(p) {
    const dx = p.x - this.base.x, dz = p.z - this.base.z;
    return { th: Math.atan2(dx, dz), rho: Math.hypot(dx, dz), y: p.y - this.base.y };
  }

  // 柱坐标插值运动（关节空间感的圆弧轨迹）
  *moveTo(p, { speed = 2.0, minT = 0.4, yaw = this.toolYaw } = {}) {
    const from = { ...this.cyl };
    const to = this.toCyl(p);
    let dth = wrapPi(to.th - from.th);
    const arc = Math.abs(dth) * Math.max(from.rho, to.rho);
    const dist = Math.hypot(arc, to.rho - from.rho, to.y - from.y);
    const T = Math.max(minT, dist / speed);
    const yaw0 = this.toolYaw;
    const dyaw = wrapPi(yaw - yaw0);
    let t = 0;
    while (t < T) {
      t += yield;
      const k = smooth(clamp01(t / T));
      this.cyl.th = from.th + dth * k;
      this.cyl.rho = from.rho + (to.rho - from.rho) * k;
      this.cyl.y = from.y + (to.y - from.y) * k;
      this.toolYaw = yaw0 + dyaw * k;
      this.solveCyl(this.cyl.th, this.cyl.rho, this.cyl.y, this.toolYaw);
    }
  }

  // 直线插补（进出机床门、下探抓取）
  *moveLinear(p, { speed = 0.9, minT = 0.3 } = {}) {
    const start = this.tcpWorld();
    const dist = start.distanceTo(p);
    const T = Math.max(minT, dist / speed);
    const cur = new THREE.Vector3();
    let t = 0;
    while (t < T) {
      t += yield;
      cur.lerpVectors(start, p, smooth(clamp01(t / T)));
      const c = this.toCyl(cur);
      this.cyl.th = c.th; this.cyl.rho = c.rho; this.cyl.y = c.y;
      this.solveCyl(c.th, c.rho, c.y, this.toolYaw);
    }
  }

  *gripTo(open, T = 0.35) {
    const g0 = this.grip;
    let t = 0;
    while (t < T) {
      t += yield;
      this.setGrip(g0 + (open - g0) * smooth(clamp01(t / T)));
    }
  }

  tcpWorld(out = new THREE.Vector3()) {
    const th = this.cyl.th;
    return out.set(
      this.base.x + Math.sin(th) * this.cyl.rho,
      this.base.y + this.cyl.y,
      this.base.z + Math.cos(th) * this.cyl.rho,
    );
  }
}

function clamp(v) {
  return v < -1 ? -1 : v > 1 ? 1 : v;
}
