// The race course. One analytic surface, H(s,u), drives both the physics and the meshes.
//   s = metres along the centre line (horizontal), u = metres to the right of it.
import { clamp, lerp, smooth, noise2 } from './util.js';

const DS = 0.25;
// Each segment: name, length, turn in degrees (+ right), grade (drop per metre), half widths [left,right], surface.
const SEG = [
  { n: 'start',    len: 16,  turn: 0,   g: 0.02, w: [2.4, 2.4], surf: 'concrete' },
  { n: 'street1',  len: 104, turn: -22, g: 0.14, w: [3.2, 3.4], surf: 'concrete' },
  { n: 'corner1',  len: 28,  turn: 78,  g: 0.10, w: [3.6, 3.4], surf: 'concrete' },
  { n: 'alley1',   len: 62,  turn: 4,   g: 0.15, w: [1.9, 1.9], surf: 'pavement' },
  { n: 'corner2',  len: 20,  turn: -80, g: 0.07, w: [2.6, 2.3], surf: 'pavement' },
  { n: 'stairs1a', len: 34,  turn: -3,  g: 0.40, w: [1.45, 1.45], surf: 'stair' },
  { n: 'land1',    len: 7,   turn: -3,  g: 0.05, w: [1.5, 1.5], surf: 'pavement' },
  { n: 'stairs1b', len: 30,  turn: -4,  g: 0.40, w: [1.45, 1.45], surf: 'stair' },
  { n: 'land2',    len: 6,   turn: 0,   g: 0.05, w: [1.5, 1.5], surf: 'pavement' },
  { n: 'stairs1c', len: 24,  turn: 3,   g: 0.40, w: [1.45, 1.45], surf: 'stair' },
  { n: 'mirador',  len: 46,  turn: -26, g: 0.045, w: [4.2, 3.6], surf: 'concrete' },
  { n: 'roofs',    len: 46,  turn: 0,   g: 0.17, w: [3.6, 3.6], surf: 'roof' },
  { n: 'roofexit', len: 12,  turn: 0,   g: 0.26, w: [1.8, 1.8], surf: 'deck' },
  { n: 'dirt1',    len: 48,  turn: 88,  g: 0.09, w: [2.9, 2.9], surf: 'dirt' },
  { n: 'dirt2',    len: 42,  turn: -46, g: 0.13, w: [2.6, 2.6], surf: 'dirt' },
  { n: 'cobble1',  len: 128, turn: 16,  g: 0.17, w: [3.3, 3.3], surf: 'cobble' },
  { n: 'berm',     len: 40,  turn: 62,  g: 0.06, w: [4.4, 2.6], surf: 'slats' },
  { n: 'street2',  len: 34,  turn: 0,   g: 0.11, w: [2.8, 2.8], surf: 'pavement' },
  { n: 'stairs2',  len: 30,  turn: 0,   g: 0.36, w: [2.9, 2.9], surf: 'stair' },
  { n: 'corner3',  len: 34,  turn: -72, g: 0.05, w: [3.8, 3.4], surf: 'concrete' },
  { n: 'mural1',   len: 74,  turn: -34, g: 0.15, w: [3.0, 2.7], surf: 'tracks' },
  { n: 'mural2',   len: 86,  turn: 46,  g: 0.15, w: [3.0, 2.8], surf: 'tracks' },
  { n: 'stairs3a', len: 12,  turn: 0,   g: 0.36, w: [2.4, 2.4], surf: 'stair' },
  { n: 'land3',    len: 9,   turn: 0,   g: 0.06, w: [2.4, 2.4], surf: 'pavement' },
  { n: 'stairs3b', len: 12,  turn: 0,   g: 0.36, w: [2.4, 2.4], surf: 'stair' },
  { n: 'join',     len: 26,  turn: -14, g: 0.06, w: [3.6, 3.6], surf: 'asphalt' },
  { n: 'avenue',   len: 196, turn: 6,   g: 0.115, w: [3.7, 3.7], surf: 'asphalt' },
  { n: 'plaza',    len: 74,  turn: 16,  g: 0.035, w: [5.4, 5.4], surf: 'asphalt' },
  { n: 'runout',   len: 56,  turn: 0,   g: 0.005, w: [8, 8], surf: 'asphalt' },
];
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
    let si = 0;
    for (let i = 0; i < n; i++) {
      const ss = i * DS; while (si < this.segs.length - 1 && ss >= this.segs[si].s1) si++;
      const q = this.segs[si], t = (ss - q.s0) / q.len, e = 0.25;
      this.K[i] = ((q.turn * Math.PI) / 180 / q.len / (1 - e)) * clamp(Math.min(t, 1 - t) / e);
      g[i] = q.g; wl[i] = q.w[0]; wr[i] = q.w[1];
    }
    const box = (a, r) => { const p = new Float64Array(n + 1); for (let i = 0; i < n; i++) p[i + 1] = p[i] + a[i]; return a.map((_, i) => { const lo = Math.max(0, i - r), hi = Math.min(n, i + r + 1); return (p[hi] - p[lo]) / (hi - lo); }); };
    const gs = box(box(g, 6), 6); this.WL = box(wl, 7); this.WR = box(wr, 7); this.G = gs;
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
    this.drops = [{ s: S.roofs.s0 + 17, h: 0.55 }, { s: S.roofs.s0 + 32, h: 0.65 }];
    // The start is on a scaffold platform. Every ramp: profile points [s, height above the base], lateral centre and half width.
    const R = (name, u, hw, pts, look) => ({ name, u, hw, pts, look, s0: pts[0][0], s1: pts[pts.length - 1][0] });
    const kick = (s0, L, h, n = 7) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [s0 + L * t, h * (0.62 * t + 0.38 * t * t)]; });
    const a1 = S.alley1.s0, mi = S.mirador, av = S.avenue.s0, st2 = S.stairs2;
    this.ramps = [
      R('startdeck', 0, 1.7, [[-2, 1.9], [7, 1.9], [8.2, 1.78], [16.5, 0.12], [17.3, 0.0]], 'start'),
      R('alleykick', 0, 1.35, kick(a1 + 20, 5, 0.85), 'dark'),
      R('roofkick', 0.2, 1.6, kick(mi.s1 - 9.4, 9, 1.0), 'dark'),
      R('cobblekick', 0.3, 1.5, kick(S.cobble1.s0 + 62, 5.5, 0.8), 'ply'),
      R('stairgap', 0, 1.7, kick(st2.s0 - 6.6, 6.5, 0.75), 'dark'),
      R('landing2', 0, 2.0, [[st2.s1 - 9, 0.35], [st2.s1 - 8.6, 0.42], [st2.s1 + 1.5, 0.3], [st2.s1 + 4.5, 0.0]], 'dark'),
      R('container', 0, 1.17, [[av + 78, 0], [av + 81.6, 0.62], [av + 93.6, 0.62 + 12 * 0.115 + 0.0], [av + 95.1, 0.62 + 13.5 * 0.115 + 0.16]], 'ply'),
      R('carlanding', 0, 1.7, [[av + 102.5, 1.02], [av + 104.6, 1.14], [av + 105.6, 1.12], [av + 114.4, 0.05], [av + 115, 0]], 'ply'),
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
    this.checkpoints = [this.startS, S.alley1.s0 + 2, S.stairs1a.s0 - 5, S.land1.s0 + 1, S.land2.s0 + 1, S.mirador.s0 + 4, S.roofs.s0 + 2, S.dirt1.s0 + 2, S.dirt2.s0 + 4, S.cobble1.s0 + 8, S.cobble1.s0 + 80, S.berm.s0 + 3, S.street2.s0 + 6, S.corner3.s0 + 7, S.mural1.s0 + 10, S.mural2.s0 + 10, S.land3.s0 + 1, S.join.s0 + 6, S.avenue.s0 + 45, S.avenue.s0 + 122, S.plaza.s0 + 5];
  }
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
