// The race course. One analytic surface, H(s,u), drives both the physics and the meshes.
//   s = metres along the centre line (horizontal), u = metres to the right of it.
import { clamp, lerp, smooth, noise2 } from './util.js';

const DS = 0.25;
// Each segment: name, surface and its parts [length, turn in degrees (+ right), grade (drop per metre), half widths [left, right]].
// Widths slide from one part to the next, which makes funnels and barrier chicanes without extra objects.
const SEG = [
  { n: 'start',    surf: 'concrete', p: [[16, 0, 0.02, [2.4, 2.4]]] },
  { n: 'street1',  surf: 'concrete', p: [[34, -8, 0.14, [3.2, 3.4]], [24, -34, 0.15, [3.0, 2.4]], [24, 34, 0.15, [2.4, 2.6]], [18, -6, 0.17, [2.2, 2.2]]] },
  { n: 'corner1',  surf: 'concrete', p: [[25, 88, 0.09, [3.3, 2.9]]] },
  { n: 'alley1',   surf: 'pavement', p: [[40, 4, 0.16, [1.9, 1.9]], [20, -12, 0.13, [1.4, 1.4]]] },
  { n: 'corner2',  surf: 'pavement', p: [[20, -88, 0.07, [2.5, 2.1]]] },
  { n: 'stairs1a', surf: 'stair',    p: [[32, -3, 0.42, [1.35, 1.35]]] },
  { n: 'land1',    surf: 'pavement', p: [[7, -5, 0.05, [1.45, 1.45]]] },
  { n: 'stairs1b', surf: 'stair',    p: [[28, -14, 0.42, [1.3, 1.3]]] },
  { n: 'land2',    surf: 'pavement', p: [[6, 0, 0.05, [1.45, 1.45]]] },
  { n: 'stairs1c', surf: 'stair',    p: [[24, 14, 0.42, [1.3, 1.3]]] },
  { n: 'mirador',  surf: 'concrete', p: [[22, -46, 0.045, [3.6, 3.2]], [22, 16, 0.045, [3.2, 3.2]]] },
  { n: 'roofs',    surf: 'roof',     p: [[46, 0, 0.18, [3.2, 3.2]]] },
  { n: 'roofexit', surf: 'deck',     p: [[12, 0, 0.28, [1.6, 1.6]]] },
  { n: 'dirt1',    surf: 'dirt',     p: [[38, 98, 0.09, [2.8, 2.6]]] },
  { n: 'dirt2',    surf: 'dirt',     p: [[30, -72, 0.13, [2.4, 2.6]], [12, 10, 0.15, [2.3, 2.3]]] },
  { n: 'cobble1',  surf: 'cobble',   p: [[18, 6, 0.17, [3.1, 3.1]], [15, 0, 0.16, [3.2, 0.5]], [15, 0, 0.16, [0.5, 3.2]], [38, 4, 0.19, [2.7, 2.7]], [32, 18, 0.16, [2.4, 2.6]]] },
  { n: 'berm',     surf: 'slats',    p: [[36, 88, 0.06, [4.4, 2.5]]] },
  { n: 'street2',  surf: 'pavement', p: [[17, -20, 0.13, [2.4, 2.4]], [17, 20, 0.13, [2.4, 2.4]]] },
  { n: 'stairs2',  surf: 'stair',    p: [[30, 0, 0.38, [2.5, 2.5]]] },
  { n: 'corner3',  surf: 'concrete', p: [[30, -86, 0.05, [3.6, 3.0]]] },
  { n: 'mural1',   surf: 'tracks',   p: [[24, -52, 0.15, [2.7, 2.4]], [22, 44, 0.16, [2.4, 2.4]], [24, -50, 0.15, [2.4, 2.4]]] },
  { n: 'mural2',   surf: 'tracks',   p: [[24, 56, 0.15, [2.6, 2.4]], [22, -32, 0.16, [2.4, 2.4]], [24, 52, 0.15, [2.4, 2.5]]] },
  { n: 'stairs3a', surf: 'stair',    p: [[12, 0, 0.38, [2.0, 2.0]]] },
  { n: 'land3',    surf: 'pavement', p: [[8, 0, 0.06, [2.0, 2.0]]] },
  { n: 'stairs3b', surf: 'stair',    p: [[12, 0, 0.38, [2.0, 2.0]]] },
  { n: 'join',     surf: 'asphalt',  p: [[28, -44, 0.08, [3.3, 3.3]]] },
  { n: 'avenue',   surf: 'asphalt',  p: [[22, 0, 0.12, [3.6, 3.6]], [17, 0, 0.12, [3.6, 0.7]], [17, 0, 0.12, [0.7, 3.6]], [66, 4, 0.115, [2.9, 2.9]], [17, 0, 0.115, [3.7, 0.7]], [17, 0, 0.115, [0.7, 3.7]], [44, 2, 0.12, [3.1, 3.1]]] },
  { n: 'plaza',    surf: 'asphalt',  p: [[74, 16, 0.05, [5.2, 5.2]]] },
  { n: 'runout',   surf: 'asphalt',  p: [[56, 0, 0.005, [8, 8]]] },
].map((q) => ({ ...q, len: q.p.reduce((a, x) => a + x[0], 0), turn: q.p.reduce((a, x) => (Math.abs(x[1]) > Math.abs(a) ? x[1] : a), 0) }));
const TREAD = 0.4;

export class Course {
  constructor() {
    let s = 0; this.seg = {};
    this.segs = SEG.map((q) => { const o = { ...q, s0: s, s1: s + q.len }; s += q.len; this.seg[q.n] = o; return o; });
    this.length = s; this.n = Math.round(s / DS) + 1;
    const n = this.n;
    this.X = new Float64Array(n); this.Y = new Float64Array(n); this.Z = new Float64Array(n);
    this.A = new Float64Array(n); this.K = new Float64Array(n); this.WL = new Float64Array(n); this.WR = new Float64Array(n);
    const g = new Float64Array(n), wl = new Float64Array(n), wr = new Float64Array(n);
    let si = 0, pi = 0, ps = 0;
    for (let i = 0; i < n; i++) {
      const ss = i * DS; while (si < this.segs.length - 1 && ss >= this.segs[si].s1) { si++; pi = 0; ps = this.segs[si].s0; }
      const q = this.segs[si]; while (pi < q.p.length - 1 && ss >= ps + q.p[pi][0]) ps += q.p[pi++][0]; const [L, turn, gr, w] = q.p[pi], t = (ss - ps) / L, e = 0.25;
      this.K[i] = ((turn * Math.PI) / 180 / L / (1 - e)) * clamp(Math.min(t, 1 - t) / e);
      g[i] = gr; wl[i] = w[0]; wr[i] = w[1];
    }
    const box = (a, r) => { const p = new Float64Array(n + 1); for (let i = 0; i < n; i++) p[i + 1] = p[i] + a[i]; return a.map((_, i) => { const lo = Math.max(0, i - r), hi = Math.min(n, i + r + 1); return (p[hi] - p[lo]) / (hi - lo); }); };
    const gs = box(box(g, 6), 6); this.WL = box(box(wl, 10), 7); this.WR = box(box(wr, 10), 7); this.G = gs;
    let x = 0, y = 0, z = 0, a = 0;
    for (let i = 0; i < n; i++) {
      this.X[i] = x; this.Y[i] = y; this.Z[i] = z; this.A[i] = a;
      const am = a + this.K[i] * DS * 0.5; x += Math.sin(am) * DS; z -= Math.cos(am) * DS; y -= gs[i] * DS; a += this.K[i] * DS;
    }
    const lift = 7 - this.Y[n - 1]; for (let i = 0; i < n; i++) this.Y[i] += lift;

    // ---- features -----------------------------------------------------------
    const S = this.seg;
    this.flights = this.segs.filter((q) => q.surf === 'stair').map((q) => ({ s0: q.s0, s1: q.s1, n: Math.round(q.len / TREAD) }));
    // Sudden drops: between one roof and the next.
    this.drops = [{ s: S.street1.s0 + 76, h: 0.32 }, { s: S.roofs.s0 + 17, h: 0.85, roof: 1 }, { s: S.roofs.s0 + 32, h: 1.05, roof: 1 }, { s: S.cobble1.s0 + 96, h: 0.4 }, { s: S.mural2.s0 + 23, h: 0.42 }, { s: S.join.s0 + 24, h: 0.38 }];
    // The start is on a scaffold platform. Every ramp: profile points [s, height above the base], lateral centre and half width.
    const R = (name, u, hw, pts, look) => ({ name, u, hw, pts, look, s0: pts[0][0], s1: pts[pts.length - 1][0] });
    const kick = (s0, L, h, n = 7) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [s0 + L * t, h * (0.62 * t + 0.38 * t * t)]; });
    const a1 = S.alley1.s0, mi = S.mirador, av = S.avenue.s0, st2 = S.stairs2;
    this.ramps = [
      R('startdeck', 0, 1.7, [[-2, 1.9], [7, 1.9], [8.2, 1.78], [16.5, 0.12], [17.3, 0.0]], 'start'),
      R('alleykick', 0, 1.35, kick(a1 + 13, 5, 0.9), 'dark'),
      R('roofkick', 0.2, 1.6, kick(mi.s1 - 9.4, 9, 1.15), 'dark'),
      R('cobblekick', 0.2, 1.4, kick(S.cobble1.s0 + 59, 5.5, 0.95), 'ply'),
      R('stairgap', 0, 1.7, kick(st2.s0 - 6.6, 6.5, 0.85), 'dark'),
      R('landing2', 0, 2.0, [[st2.s1 - 9, 0.35], [st2.s1 - 8.6, 0.42], [st2.s1 + 1.5, 0.3], [st2.s1 + 4.5, 0.0]], 'dark'),
      R('container', 0, 1.17, [[av + 78, 0], [av + 81.6, 0.62], [av + 93.6, 0.62 + 12 * 0.115 + 0.0], [av + 95.1, 0.62 + 13.5 * 0.115 + 0.16]], 'ply'),
      R('carlanding', 0, 1.7, [[av + 102.5, 1.02], [av + 104.6, 1.14], [av + 105.6, 1.12], [av + 114.4, 0.05], [av + 115, 0]], 'ply'),
      R('finalkick', 0, 1.6, kick(av + 172, 7.5, 1.35), 'dark'),
    ];
    const c = this.rampByName('container'); this.container = { s0: c.pts[1][0], s1: c.pts[2][0], u: 0, hw: 1.17, h: 2.55 };
    this.car = { s: av + 99.9, u: 0 };
    this.berm = { s0: S.berm.s0 + 2, s1: S.berm.s1 - 2 };
    // Places where the surface jumps: the mesh puts a vertical face there.
    this.breaks = [];
    for (const f of this.flights) for (let k = 1; k <= f.n; k++) this.breaks.push(f.s0 + ((f.s1 - f.s0) * k) / f.n);
    for (const d of this.drops) this.breaks.push(d.s);
    this.breaks.sort((p, q) => p - q);
    this.startS = 2.2; this.finishS = S.plaza.s1 - 6;
    this.splits = [S.stairs1a.s0, S.dirt1.s0, S.stairs2.s0, S.avenue.s0];
    this.checkpoints = [this.startS, S.street1.s0 + 30, S.street1.s0 + 60, S.corner1.s0 - 12, S.corner1.s0 + 12, S.alley1.s0 + 2, S.alley1.s0 + 32, S.dirt1.s0 + 22, S.cobble1.s0 + 28, S.mural1.s0 + 34, S.mural2.s0 + 34, S.mural2.s0 + 58, S.berm.s0 + 20, S.avenue.s0 + 20, S.avenue.s0 + 158, S.stairs1a.s0 - 5, S.land1.s0 + 1, S.land2.s0 + 1, S.mirador.s0 + 4, S.roofs.s0 + 2, S.dirt1.s0 + 2, S.dirt2.s0 + 4, S.cobble1.s0 + 8, S.cobble1.s0 + 80, S.berm.s0 + 3, S.street2.s0 + 6, S.corner3.s0 + 7, S.mural1.s0 + 10, S.mural2.s0 + 10, S.land3.s0 + 1, S.join.s0 + 6, S.avenue.s0 + 45, S.avenue.s0 + 122, S.plaza.s0 + 5].sort((a, b) => a - b);
  }
  /** The line a good rider takes: as straight as the walls allow, over the middle of every ramp. Used by the test riders and the rival. */
  line() {
    if (this._ln) return this._ln; const n = Math.floor(this.length), U = new Float64Array(n + 1), lo = new Float64Array(n + 1), hi = new Float64Array(n + 1);
    for (let s = 0; s <= n; s++) { const m = 0.68; lo[s] = -this.wl(s) + m; hi[s] = this.wr(s) - m; if (lo[s] > hi[s]) lo[s] = hi[s] = (lo[s] + hi[s]) / 2; for (const r of this.ramps) if (s > r.s0 - 5 && s < r.s1 + (/kick|gap/.test(r.name) ? 7 : 1)) { lo[s] = Math.max(lo[s], r.u - r.hw * 0.35); hi[s] = Math.min(hi[s], r.u + r.hw * 0.35); if (lo[s] > hi[s]) lo[s] = hi[s] = r.u; } U[s] = (lo[s] + hi[s]) / 2; }
    const X = new Float64Array(n + 1), Z = new Float64Array(n + 1), at = (s) => { const p = this.pos(s, U[s], 0); X[s] = p[0]; Z[s] = p[2]; }; for (let s = 0; s <= n; s++) at(s);
    for (const w of [8, 4, 2, 1]) for (let k = 0; k < 260; k++) for (let s = w; s <= n - w; s++) { const mx = (X[s - w] + X[s + w]) / 2 - X[s], mz = (Z[s - w] + Z[s + w]) / 2 - Z[s], a = this.heading(s); U[s] = clamp(U[s] + (mx * Math.cos(a) + mz * Math.sin(a)) * 0.6, lo[s], hi[s]); at(s); }
    const K = new Float64Array(n + 1); for (let s = 3; s <= n - 3; s++) { const a = Math.atan2(X[s] - X[s - 3], -(Z[s] - Z[s - 3])), b = Math.atan2(X[s + 3] - X[s], -(Z[s + 3] - Z[s])); let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; K[s] = d / Math.max(0.5, Math.hypot(X[s + 3] - X[s - 3], Z[s + 3] - Z[s - 3]) / 2); }
    return (this._ln = { n, U, K });
  }
  lineU(s) { const l = this.line(), f = clamp(s, 0, l.n - 1.001), i = Math.floor(f); return lerp(l.U[i], l.U[i + 1], f - i); }
  lineK(s) { const l = this.line(), f = clamp(s, 0, l.n - 1.001), i = Math.floor(f); return lerp(l.K[i], l.K[i + 1], f - i); }
  /** Direction of the lane itself: turns with the chicanes, not only with the street. */
  laneDir(s) { const m = (x) => (this.wr(x) - this.wl(x)) / 2; return this.heading(s) + Math.atan((m(s + 2) - m(s - 2)) / 4); }
  rampByName(n) { return this.ramps.find((r) => r.name === n); }
  _lin(arr, s) { const f = clamp(s / DS, 0, this.n - 1.001), i = Math.floor(f); return arr[i] + (arr[i + 1] - arr[i]) * (f - i); }
  segAt(s) { for (const q of this.segs) if (s < q.s1) return q; return this.segs[this.segs.length - 1]; }
  heading(s) { return this._lin(this.A, s); }
  curvature(s) { return this._lin(this.K, s); }
  grade(s) { return this._lin(this.G, s); }
  wl(s) { return this._lin(this.WL, s); }
  wr(s) { return this._lin(this.WR, s); }
  smoothY(s) { // The ground without steps, used for everything beside the track. Extends past both ends.
    let y = this._lin(this.Y, s); if (s < 0) y += -s * 0.1;
    for (const d of this.drops) y -= d.h * smooth(d.s - 2, d.s + 2, s);
    return y;
  }
  baseY(s) {
    let q = s;
    for (const f of this.flights) if (s >= f.s0 && s < f.s1) { const t = (f.s1 - f.s0) / f.n; q = f.s0 + Math.floor((s - f.s0) / t + 1e-6) * t; break; }
    let y = this._lin(this.Y, q); if (s < 0) y += -s * 0.1;
    for (const d of this.drops) if (s >= d.s) y -= d.h;
    return y;
  }
  bank(s, u) { // Banked wooden turn: the outer (left) side curls up. Dirt corners have a soft berm.
    const b = this.berm; let h = 0;
    if (s > b.s0 && s < b.s1) { const k = smooth(b.s0, b.s0 + 9, s) * (1 - smooth(b.s1 - 9, b.s1, s)); const d = Math.max(0, -u - 0.2); h += k * d * d * 0.135; }
    const d1 = this.seg.dirt1, d2 = this.seg.dirt2;
    if (s > d1.s0 && s < d1.s1) { const k = Math.sin((Math.PI * (s - d1.s0)) / d1.len) ** 0.7, d = Math.max(0, -u - 0.9); h += k * d * d * 0.2; }
    if (s > d2.s0 && s < d2.s1) { const k = Math.sin((Math.PI * (s - d2.s0)) / d2.len) ** 0.7, d = Math.max(0, u - 0.9); h += k * d * d * 0.2; }
    return h;
  }
  rough(s, u) { // Small bumps with the size of the real surface.
    const f = this.segAt(s).surf;
    if (f === 'cobble') return 0.016 * noise2(s * 5.1, u * 5.1) + 0.012 * noise2(s * 1.3, u * 1.3);
    if (f === 'tracks') return (Math.abs(u) < 0.5 || Math.abs(u) > 1.15) ? 0.014 * noise2(s * 5.1, u * 5.1) : 0.004 * noise2(s * 2, u * 2);
    if (f === 'dirt') return 0.03 * noise2(s * 0.9, u * 0.9) + 0.012 * noise2(s * 3.3, u * 3.3);
    if (f === 'slats') return 0.007 * Math.sin(s * 34);
    if (f === 'roof') return 0.01 * noise2(s * 2, u * 6);
    return 0.006 * noise2(s * 0.8, u * 0.8);
  }
  rampTop(r, s) { const p = r.pts; if (s < p[0][0] || s > p[p.length - 1][0]) return -1; for (let i = 1; i < p.length; i++) if (s <= p[i][0]) return lerp(p[i - 1][1], p[i][1], (s - p[i - 1][0]) / (p[i][0] - p[i - 1][0])); return -1; }
  /** Height of a ramp's top, in world metres. */
  rampY(r, s) { return this.lineY(s) + this.rampTop(r, s); }
  /** The straight slope under steps and ramps. */
  lineY(s) { let y = this._lin(this.Y, Math.max(s, 0)); for (const d of this.drops) if (s >= d.s) y -= d.h; return y; }
  groundY(s, u) { return this.baseY(s) + this.bank(s, u); }
  H(s, u) {
    let y = this.groundY(s, u);
    for (const r of this.ramps) if (s >= r.s0 && s <= r.s1 && Math.abs(u - r.u) <= r.hw) { const t = this.rampY(r, s); if (t > y) y = t; }
    const c = this.car; if (Math.abs(s - c.s) < 2.05 && Math.abs(u - c.u) < 0.88) { const d = s - c.s; const t = this.lineY(s) + (d < 1.0 && d > -1.75 ? 1.36 : 0.86); if (t > y) y = t; }
    return y;
  }
  surfaceAt(s, u) { for (const r of this.ramps) if (s >= r.s0 && s <= r.s1 && Math.abs(u - r.u) <= r.hw && this.rampTop(r, s) > 0.02) return 'deck'; return this.segAt(s).surf; }
  pos(s, u, y, out = [0, 0, 0]) {
    let ex = 0, ez = 0; const a = this.heading(s);
    if (s < 0) { ex = Math.sin(a) * s; ez = -Math.cos(a) * s; } else if (s > this.length) { const d = s - this.length; ex = Math.sin(a) * d; ez = -Math.cos(a) * d; }
    out[0] = this._lin(this.X, s) + ex + Math.cos(a) * u; out[1] = y; out[2] = this._lin(this.Z, s) + ez + Math.sin(a) * u; return out;
  }
  /** World x,z to s,u, starting from a nearby s. */
  project(x, z, s) {
    for (let i = 0; i < 4; i++) {
      const a = this.heading(s), dx = x - this._lin(this.X, s), dz = z - this._lin(this.Z, s), t = dx * Math.sin(a) - dz * Math.cos(a), u = dx * Math.cos(a) + dz * Math.sin(a);
      const d = t / Math.max(0.35, 1 - this.curvature(s) * u); s = clamp(s + d, 0, this.length); if (Math.abs(d) < 1e-4) break;
    }
    const a = this.heading(s); return [s, (x - this._lin(this.X, s)) * Math.cos(a) + (z - this._lin(this.Z, s)) * Math.sin(a)];
  }
  /** Nearest track point by brute force. Returns [s, distance, side]. */
  nearest(x, z, step = 12) {
    let b = 1e18, bi = 0; for (let i = 0; i < this.n; i += step) { const dx = x - this.X[i], dz = z - this.Z[i], d = dx * dx + dz * dz; if (d < b) { b = d; bi = i; } }
    return [bi * DS, Math.sqrt(b)];
  }
}
