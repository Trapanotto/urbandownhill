// Dust and grit thrown up by the tyres.
import * as THREE from 'three';
import { U, GOUT } from './core.js';
import { clamp } from './util.js';
const N = 260;
export class Dust {
  constructor(scene) {
    const g = new THREE.BufferGeometry(); this.p = new Float32Array(N * 3); this.a = new Float32Array(N * 4); this.v = new Float32Array(N * 3); this.l = new Float32Array(N); this.L = new Float32Array(N).fill(1); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('a', new THREE.BufferAttribute(this.a, 4)); this.i = 0; this.acc = 0;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { uNoise: U.uNoise }, vertexShader: `attribute vec4 a; varying vec4 w; void main(){ w=a; vec4 p=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*p; gl_PointSize=min(a.x*900.0/max(-p.z,0.3),420.0); }`, fragmentShader: `${GOUT} varying vec4 w; uniform sampler2D uNoise; void main(){ vec2 q=gl_PointCoord-0.5; float r=length(q)*2.0; float n=texture2D(uNoise,q*0.35+w.w).r; float k=smoothstep(1.0,0.1,r+(n-0.5)*0.9); gl_FragColor=vec4(mix(vec3(2.1,1.7,1.25),vec3(1.7,1.68,1.62),w.z),k*w.y); gV=vec4(0.0); gN=vec4(0.0); }` });
    this.m = new THREE.Points(g, m); this.m.frustumCulled = false; this.m.renderOrder = 4; scene.add(this.m); this.clear();
  }
  clear() { this.l.fill(0); for (let i = 0; i < N; i++) this.a[i * 4 + 1] = this.a[i * 4] = 0; }
  put(x, y, z, vx, vy, vz, size, life, al, pale) { const i = this.i = (this.i + 1) % N; this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.l[i] = this.L[i] = life; this.a.set([size, al, pale, Math.random()], i * 4); this['s' + i] = al; }
  burst(r, hit) { const d = r.surf === 'dirt', n = Math.round(clamp(hit / 6, 0.2, 1.4) * (d ? 16 : 6)); for (let i = 0; i < n; i++) this.put(r.x + (Math.random() - 0.5) * 0.7 + r.vx * 0.05, r.y + 0.06, r.z + (Math.random() - 0.5) * 0.7 + r.vz * 0.05, r.vx * 0.5 + (Math.random() - 0.5) * 2, Math.random() * 0.9, r.vz * 0.5 + (Math.random() - 0.5) * 2, 0.25, 0.6 + Math.random() * 0.5, d ? 0.34 : 0.10, d ? 0 : 1); }
  update(dt, r, on) {
    const d = r.surf === 'dirt', k = r.ground && on && !r.crash ? clamp(r.speed / 12) * (d ? 26 : 0) + clamp(Math.abs(r.slip) - 0.1) * 60 + (r.brake > 0.6 ? 10 * clamp(r.speed / 9) : 0) : 0; this.acc += k * dt; while (this.acc > 1) { this.acc--; const fx = Math.sin(r.yaw), fz = -Math.cos(r.yaw), f = Math.random() < 0.55 ? 0.66 : -0.6; this.put(r.x + fx * f + (Math.random() - 0.5) * 0.15, r.y + 0.05, r.z + fz * f + (Math.random() - 0.5) * 0.15, r.vx * 0.45 + (Math.random() - 0.5) * 1.6, 0.4 + Math.random() * 0.8, r.vz * 0.45 + (Math.random() - 0.5) * 1.6, 0.12, 0.5 + Math.random() * 0.4, d ? 0.26 : 0.09, d ? 0 : 1); }
    for (let i = 0; i < N; i++) if (this.l[i] > 0) { this.l[i] -= dt; const t = Math.max(0, this.l[i] / this.L[i]), q = Math.exp(-2.4 * dt); for (let j = 0; j < 3; j++) { this.v[i * 3 + j] *= q; this.p[i * 3 + j] += this.v[i * 3 + j] * dt; } this.a[i * 4] += dt * 0.7; this.a[i * 4 + 1] = (this['s' + i] || 0) * t * Math.min(1, (1 - t) * 8); } this.m.geometry.attributes.position.needsUpdate = true; this.m.geometry.attributes.a.needsUpdate = true;
  }
}
