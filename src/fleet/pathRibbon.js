// 规划路径光带：贴地窄带 + 向前流动的箭纹，末端渐隐
import * as THREE from 'three';
import { L_MAIN } from '../core/stage.js';

const MAX = 90, W = 0.055;
const FRAG = `varying vec2 vU; uniform vec3 uC; uniform float uT, uL;
void main(){
  float d = fract(vU.x * 1.6 - abs(vU.y) * 0.16 - uT * 1.1);
  float flow = smoothstep(0.0, 0.08, d) * smoothstep(0.62, 0.2, d);
  float edge = smoothstep(1.0, 0.72, abs(vU.y));
  float a = edge * (0.34 + 0.66 * flow) * smoothstep(0.0, 0.5, vU.x) * mix(1.0, 0.45, vU.x / max(uL, 0.1));
  gl_FragColor = vec4(uC * (0.85 + 0.9 * flow), a);
}`;
const VERT = 'attribute vec2 aU; varying vec2 vU; void main(){ vU = aU; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }';

export class PathRibbon {
  constructor(color) {
    const g = new THREE.BufferGeometry();
    this.p = new THREE.BufferAttribute(new Float32Array(MAX * 12), 3).setUsage(THREE.DynamicDrawUsage);
    this.u = new THREE.BufferAttribute(new Float32Array(MAX * 8), 2).setUsage(THREE.DynamicDrawUsage);
    const idx = [];
    for (let i = 0; i < MAX; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    g.setAttribute('position', this.p);
    g.setAttribute('aU', this.u);
    g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uC: { value: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.12) }, uT: { value: 0 }, uL: { value: 1 } },
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.layers.set(L_MAIN);
  }

  set visible(v) { this.mesh.visible = v; }

  // pts: [[x, z], ...]，首点为车体当前位置；同向线段合并
  set(pts, t) {
    const q = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const a = q[q.length - 1], b = pts[i], c = pts[i + 1];
      if (c && Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) < 1e-4) continue;
      q.push(b);
    }
    let s = 0, n = 0;
    for (let i = 0; i < q.length - 1 && n < MAX; i++) {
      const [ax, az] = q[i], [bx, bz] = q[i + 1], L = Math.hypot(bx - ax, bz - az);
      if (L < 1e-3) continue;
      const ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz * W, nz = ux * W, e = W; // 两端各延长半宽，拐角闭合
      const v = [[ax - ux * e * (i > 0) + nx, az - uz * e * (i > 0) + nz], [bx + ux * e + nx, bz + uz * e + nz], [bx + ux * e - nx, bz + uz * e - nz], [ax - ux * e * (i > 0) - nx, az - uz * e * (i > 0) - nz]];
      for (let k = 0; k < 4; k++) {
        this.p.setXYZ(n * 4 + k, v[k][0], 0.02, v[k][1]);
        this.u.setXY(n * 4 + k, s + (k === 1 || k === 2 ? L : 0), k < 2 ? 1 : -1);
      }
      s += L;
      n++;
    }
    this.mesh.geometry.setDrawRange(0, n * 6);
    this.p.needsUpdate = this.u.needsUpdate = true;
    this.mat.uniforms.uT.value = t;
    this.mat.uniforms.uL.value = s;
  }
}
