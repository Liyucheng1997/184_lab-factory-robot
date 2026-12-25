// 自动漫游：一组贴近设备的运镜，每段从机位 A 缓移到机位 B；跟车镜头随 AMR 移动
import * as THREE from 'three';

const V = (a) => new THREE.Vector3(...a);

const inLane = (r) => r.pos.z > -1.4 && r.pos.z < 7.6;

export class Tour {
  constructor({ camera, controls, robots, cells, docks, asrs, onStart }) {
    Object.assign(this, { camera, controls, robots, cells, docks, asrs, onStart });
    this.on = false;
    this.i = 0;
    this.t = 0;
    this.cap = document.getElementById('caption');
    this.btn = document.getElementById('btn-tour');
    this.shots = [
      { T: 11, a: [44, 30, 46], ta: [2, 0, 2], b: [20, 34, 52], tb: [-2, 0, 1], name: '机加工智能工厂', sub: '60 × 37.5 米 · 16 台 AMR · 4 巷道立体库 · 6 个加工单元' },
      { T: 10, follow: true, off: [2.4, 1.25, 2.7], off2: [-2.3, 1.7, 2.9], name: 'AMR 搬运机器人', sub: '二维码导航 · 双激光雷达安全防护 · 辊筒自动对接' },
      { T: 10, a: [-10.5, 1.5, 2.6], ta: [-4.5, 2.4, -5], b: [2.6, 5.4, 3.4], tb: [-3.4, 3.8, -8], name: '自动化立体库', sub: '576 货位 · 单立柱堆垛机三轴联动' },
      { T: 11, cell: 1, a: [2.7, 2.5, -4.2], ta: [0, 1.25, 0.9], b: [-2.4, 1.9, -3.6], tb: [0, 1.35, 1.1], name: '机器人上下料', sub: '六轴机械臂逐件装夹 · 立式加工中心' },
      { T: 9, a: [-21, 3.6, 12.5], ta: [-30, 1.1, 5.2], b: [-23, 2.2, 1.5], tb: [-31, 1.3, 6], name: '收货月台', sub: '来料车靠台 · 坡道辊道自动卸货' },
      { T: 9, a: [13, 7.6, -1.5], ta: [19, 4.6, -12], b: [23, 7.2, -2], tb: [18, 4.6, -13], name: '中央控制室', sub: '全厂态势 · 车队调度' },
      { T: 9, a: [26, 2.4, -3.5], ta: [-6, 0.8, 2.5], b: [14, 1.7, -2.4], tb: [-20, 0.8, 4], name: 'AMR 主通道', sub: '时空预约 · 无碰撞通行' },
    ];
  }

  toggle() { if (this.on) this.stop(); else this.start(); }

  start() {
    this.onStart();
    this.on = true;
    this.fov = this.camera.fov;
    this.home = [this.camera.position.clone(), this.controls.target.clone()];
    document.body.classList.add('tour');
    this.btn.textContent = '■ 退出漫游';
    this.go(0);
  }

  stop() {
    if (!this.on) return;
    this.on = false;
    document.body.classList.remove('tour');
    this.cap.classList.remove('show');
    this.btn.textContent = '▶ 漫游';
    this.controls.update();
  }

  go(i) {
    this.i = i % this.shots.length;
    this.t = 0;
    const s = this.s = this.shots[this.i];
    if (s.follow) {
      this.bot = this.robots.find((r) => r.load && r.v > 0.3 && inLane(r)) || this.robots.find((r) => r.v > 0.3 && inLane(r)) || this.robots.find((r) => r.v > 0.3) || this.robots[0];
      this.p = this.bot.group.position.clone();
      this.yaw = this.bot.yaw;
    }
    const o = s.cell ? V([this.cells[s.cell].xc, 0, this.cells[s.cell].zFront - 0.75]) : new THREE.Vector3();
    if (s.a) this.key = [V(s.a).add(o), V(s.b).add(o), V(s.ta).add(o), V(s.tb).add(o)];
    this.cap.children[0].textContent = s.name;
    this.cap.children[1].textContent = s.sub;
    this.cap.classList.add('show');
  }

  update(dt) {
    this.t += dt;
    const s = this.s, u = Math.min(1, this.t / s.T), k = u * u * (3 - 2 * u);
    if (s.follow) {
      this.p.lerp(this.bot.group.position, Math.min(1, dt * 5));
      const d = Math.atan2(Math.sin(this.bot.yaw - this.yaw), Math.cos(this.bot.yaw - this.yaw));
      this.yaw += d * Math.min(1, dt * 1.6);
      const off = V(s.off).lerp(V(s.off2), k).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
      const c = this.camera.position.copy(this.p).add(off);
      // 主通道内跟拍时，机位不越过两侧的围栏与立库站台
      if (inLane(this.bot)) c.z = Math.max(-0.7, Math.min(6.9, c.z));
      this.controls.target.set(this.p.x, 0.45, this.p.z);
    } else {
      this.camera.position.lerpVectors(this.key[0], this.key[1], k);
      this.controls.target.lerpVectors(this.key[2], this.key[3], k);
    }
    this.camera.lookAt(this.controls.target);
    if (this.t > s.T - 0.7) this.cap.classList.remove('show');
    if (this.t >= s.T) this.go(this.i + 1);
  }
}
