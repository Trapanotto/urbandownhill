// Collects static geometry per material and per 60 m of track, so off-screen parts are culled.
import * as THREE from 'three';
import { LITE } from './assets.js';
const V = (a) => (Array.isArray(a) ? a : [a.x, a.y, a.z]);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const v3 = { sub, cross, norm, add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k], mad: (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], len: (a) => Math.hypot(a[0], a[1], a[2]), mix: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] };
const _c = new THREE.Color(); const cache = new Map();
export const col = (c, k = 1) => { if (Array.isArray(c)) return k === 1 ? c : c.map((v) => v * k); let r = cache.get(c); if (!r) { _c.set(c); r = [_c.r, _c.g, _c.b]; cache.set(c, r); } return k === 1 ? r : r.map((v) => v * k); };
export class Batch {
  constructor() { this.m = new Map(); this.chunk = 0; }
  at(s) { this.chunk = Math.floor(s / 60); return this; }
  g(mat) { const k = mat + '|' + this.chunk; let g = this.m.get(k); if (!g) { g = { mat, chunk: this.chunk, p: [], n: [], u: [], c: [], i: [] }; this.m.set(k, g); } return g; }
  vert(g, p, n, u, v, c) { g.p.push(p[0], p[1], p[2]); g.n.push(n[0], n[1], n[2]); g.u.push(u, v); g.c.push(c[0], c[1], c[2]); return g.p.length / 3 - 1; }
  /** Quad a-b-c-d counter clockwise seen from the front. uv in metres unless given. cols: one colour or four. */
  quad(mat, a, b, c, d, o = {}) {
    const g = this.g(mat), n = o.n || norm(cross(sub(b, a), sub(d, a))); let uv = o.uv; if (!uv) { const w = v3.len(sub(b, a)), h = v3.len(sub(d, a)), s = o.s || 1, u0 = o.u0 || 0, v0 = o.v0 || 0; uv = [u0, v0, u0 + w * s, v0, u0 + w * s, v0 + h * s, u0, v0 + h * s]; }
    const C = o.c ? (Array.isArray(o.c[0]) ? o.c : [col(o.c), col(o.c), col(o.c), col(o.c)]) : [[1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1]]; const P = [a, b, c, d], i0 = g.p.length / 3; for (let i = 0; i < 4; i++) this.vert(g, P[i], n, uv[i * 2], uv[i * 2 + 1], C[i]); g.i.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
  }
  /** Box from an origin corner and three edge vectors (x right, y up, z towards the front). */
  box(mat, o, x, y, z, op = {}) {
    const A = v3.add, p = (i, j, k) => { let q = o; if (i) q = A(q, x); if (j) q = A(q, y); if (k) q = A(q, z); return q; }; const c = { c: op.c, s: op.s, u0: op.u0 || 0, v0: op.v0 || 0 };
    this.quad(mat, p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1), c); this.quad(mat, p(1, 0, 0), p(0, 0, 0), p(0, 1, 0), p(1, 1, 0), c); this.quad(mat, p(1, 0, 1), p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), c); this.quad(mat, p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0), c); this.quad(mat, p(0, 1, 1), p(1, 1, 1), p(1, 1, 0), p(0, 1, 0), c); if (!op.noBottom) this.quad(mat, p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1), c);
  }
  /** Round bar along points. */
  tube(mat, pts, r, sides = 6, o = {}) {
    const g = this.g(mat), c = col(o.c || [1, 1, 1]); let prev = null, len = 0; let up = [0, 1, 0];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], t = norm(sub(b, a)); if (Math.abs(v3.dot(t, up)) > 0.95) up = [1, 0, 0]; const x = norm(cross(up, t)), y = cross(t, x); up = y; const ring = []; if (i) len += v3.len(sub(pts[i], pts[i - 1])); const rr = Array.isArray(r) ? r[i] : r;
      for (let k = 0; k <= sides; k++) { const an = (k / sides) * Math.PI * 2, q = v3.add(v3.mul(x, Math.cos(an)), v3.mul(y, Math.sin(an))); ring.push(this.vert(g, v3.mad(pts[i], q, rr), q, (k / sides) * (o.su || rr * 6.28), len * (o.sv || 1), c)); }
      if (prev) for (let k = 0; k < sides; k++) g.i.push(prev[k], prev[k + 1], ring[k + 1], prev[k], ring[k + 1], ring[k]); prev = ring;
    }
  }
  build(mats, scene, shadows, opt = {}) {
    const out = []; for (const g of this.m.values()) {
      const M = mats[g.mat]; if (!M) throw new Error('no material ' + g.mat); const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3)); if (LITE) { const n = g.n.length / 3, a = new Int8Array(n * 4); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) a[i * 4 + k] = Math.round(g.n[i * 3 + k] * 127); q.setAttribute('normal', new THREE.BufferAttribute(a, 4, true)); } else q.setAttribute('normal', new THREE.Float32BufferAttribute(g.n, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(g.u, 2)); q.setAttribute('color', new THREE.Float32BufferAttribute(g.c, 3)); q.setIndex(g.i); q.computeBoundingSphere();
      const m = new THREE.Mesh(q, M); m.matrixAutoUpdate = false; m.name = g.mat; if (opt.pieces) m.userData.piece = opt.pieces + String(g.chunk).padStart(3, '0'); if (M.userData.order) m.renderOrder = M.userData.order; scene.add(m); if (!M.userData.noShadow) shadows.add(m, M.userData.depth); out.push(m);
    } this.m.clear(); return out;
  }
}
