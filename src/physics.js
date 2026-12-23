// Riding model. A sprung mass on two wheels with a grip limit, moving over the same surface you see.
import { clamp, lerp, damp, smooth, wrapPi, noise2 } from './util.js';
export const AS = [0.98, 3.9, 0.10]; // steering reach, wall crash speed, wall drag. The bike goes only where the rider steers it: nothing follows the bends by itself
const G = 9.81, WB = 0.62, R = 0.36, DT = 1 / 240;
export const SURF = { concrete: { mu: 0.98, rr: 0.10, r: 0.25 }, asphalt: { mu: 1.02, rr: 0.08, r: 0.2 }, pavement: { mu: 0.98, rr: 0.10, r: 0.3 }, cobble: { mu: 0.86, rr: 0.24, r: 1 }, tracks: { mu: 0.90, rr: 0.18, r: 0.75 }, stair: { mu: 0.72, rr: 0.95, r: 0.6 }, roof: { mu: 0.80, rr: 0.20, r: 0.7 }, deck: { mu: 1.0, rr: 0.10, r: 0.15 }, dirt: { mu: 0.76, rr: 0.32, r: 0.8 }, slats: { mu: 0.92, rr: 0.18, r: 0.85 } };
const v0 = (r) => Math.hypot(r.vx, r.vz);
export class Rider {
  constructor(course) { this.c = course; this.ev = []; this.reset(course.startS, 0, 0); }
  reset(s, u = 0, v = 0) {
    const c = this.c, a = c.heading(s); this.s = s; this.u = u; const p = c.pos(s, u, 0); this.x = p[0]; this.z = p[2]; this.y = c.H(s, u); this.yaw = a; this.vx = Math.sin(a) * v; this.vz = -Math.cos(a) * v; this.vy = -c.grade(s) * v; this.lean = 0; this.pitch = Math.atan(-c.grade(s)); this.steer = 0; this.ground = true; this.air = 0; this.load = 1; this.crouch = 0; this.pre = 0; this.crash = null; this.slip = 0; this.acc = 0; this.brake = 0; this.travel = 0; this.vtr = 0; this.omega = 0; this.speed = v; this.rough = 0; this.scrape = 0; this.bump = 0; this.vMax = 0; this.surf = 'concrete'; this.boost = 0; this.lockS = false; this.land = 0; this.pedal = 0; this.close = 0; this.cool = 0.5; this.chain = 0; this.chainT = 0;
  }
  wheelH(s, u) { let m = -1e9; for (let i = -3; i <= 3; i++) { const d = i * 0.1; const h = this.c.H(s + d, u) + Math.sqrt(R * R - d * d) - R; if (h > m) m = h; } return m + this.c.rough(s, u); }
  update(dt, inp) { this.acc += Math.min(dt, 0.1); while (this.acc >= DT) { this.acc -= DT; this.step(DT, inp); } }
  emit(t, d) { this.ev.push([t, d]); }
  step(dt, inp) {
    const c = this.c; if (this.crash) { this.stepCrash(dt); return; } if (inp.hold) { this.ground = true; this.y = damp(this.y, this.wheelH(this.s, this.u), 20, dt); return; }
    const fx = Math.sin(this.yaw), fz = -Math.cos(this.yaw), lx = Math.cos(this.yaw), lz = Math.sin(this.yaw); const a = c.heading(this.s), rel = wrapPi(this.yaw - a), cr = Math.cos(rel), sr = Math.sin(rel), k = 1 / Math.max(0.4, 1 - c.curvature(this.s) * this.u);
    const hf = this.wheelH(this.s + WB * cr * k, this.u + WB * sr), hr = this.wheelH(this.s - WB * cr * k, this.u - WB * sr), hc = c.H(this.s, this.u); const e = 0.3, hl = c.H(this.s + e * sr * -1 * k, this.u + e * cr), hL = c.H(this.s + e * sr * k, this.u - e * cr);
    // a wheel meeting something much higher than it can roll over is a hit
    if (hf - this.y > 0.42 && this.speed > 1.5 && hf - hr > 0.5 && c.H(this.s + 0.95 * cr * k, this.u + 0.95 * sr) - this.y > 0.42) { if (this.speed > 4.5) return this.fall('impact'); this.vx *= -0.3; this.vz *= -0.3; }
    let slF = clamp((hf - hr) / (2 * WB), -1.6, 1.2), slL = clamp((hl - hL) / (2 * e), -1, 1); if (Math.abs(slL) > 0.8) slL = 0; // edge of a ramp, not a slope
    let h = Math.max((hf + hr) / 2, hc - 0.05); const nl = 1 / Math.sqrt(1 + slF * slF + slL * slL), nx = (-slF * fx - slL * lx) * nl, ny = nl, nz = (-slF * fz - slL * lz) * nl;
    const S = SURF[c.surfaceAt(this.s, this.u)] || SURF.concrete; this.surf = c.surfaceAt(this.s, this.u); let ax = 0, ay = -G, az = 0; const pen = (h - this.y) * ny, vn = this.vx * nx + this.vy * ny + this.vz * nz; const was = this.ground; let F = 0; const stiff = 760, dmp = 40;
    if (pen > -0.012) { F = Math.max(0, stiff * (pen + 0.012) - dmp * Math.min(vn, 6)); F = Math.min(F, 95); ax += F * nx; ay += F * ny; az += F * nz; this.ground = true; } else this.ground = false;
    if (this.ground && !was && this.air > 0.12) { const hit = -vn; this.land = hit; this.emit('land', { hit, air: this.air }); if (hit > 9.6) return this.fall('landing'); const sk = Math.abs(wrapPi(this.yaw - Math.atan2(this.vx, -this.vz))); if (v0(this) > 6 && sk > 0.62) return this.fall('landing'); if (hit > 6.3) { const q = 1 - 0.05 * (hit - 6.3); this.vx *= q; this.vz *= q; } this.vtr -= hit * 0.35; if (this.air > 0.42 && hit < 5.6 && sk < 0.2 && Math.abs(this.u) < 9) this.reward('land'); }
    if (this.ground) { if (this.air > 0.25) this.lastAir = this.air; this.air = 0; } else this.air += dt; this.load = damp(this.load, F / G, 14, dt); const N = this.ground ? clamp(F, 0, 26) : 0;
    let vf = this.vx * fx + this.vz * fz, vl = this.vx * lx + this.vz * lz; const v = Math.hypot(this.vx, this.vz); this.speed = v; this.vMax = Math.max(this.vMax, v);
    // steering: the input asks for a share of the available grip
    this.steer = damp(this.steer, inp.steer, Math.abs(inp.steer) > Math.abs(this.steer) ? 9 : 13, dt); const mu = S.mu; const want = this.steer * AS[0] * mu * G; let om = want / Math.max(v, 3.4); om = clamp(om, -2.3, 2.3); if (!this.ground) om *= 0.45;
    this.omega = damp(this.omega, om, this.ground ? 16 : 5, dt); this.yaw += this.omega * dt;
    this.brake = damp(this.brake, inp.brake, 14, dt); this.pedal = damp(this.pedal, inp.pedal, 8, dt);
    if (this.ground) {
      const gmax = mu * Math.max(N, 2.5) * (1 - 0.26 * smooth(0.06, 0.32, Math.abs(this.slip))); let lat = clamp(-vl * 26, -gmax * 1.25, gmax * 1.25); let lon = 0; const br = this.brake * mu * 0.82 * Math.min(N, G * 1.15); lon -= Math.min(br, Math.abs(vf) * 30) * Math.sign(vf); lon -= Math.sign(vf) * Math.min(Math.abs(vf) * 5, (S.rr + 0.06 * (this.surf === 'stair' ? v * 0.22 : 0)) * Math.min(N / G, 1.6)); if (this.pedal > 0.01 && this.brake < 0.1) lon += this.pedal * Math.min(3.6, 30 / Math.max(vf, 3)) * smooth(18, 12, vf); if (this.boost > 0 && this.brake < 0.1) lon += 3.4 * smooth(21, 15, vf);
      const tot = Math.hypot(lat, lon); if (tot > gmax) { const q = gmax / tot; lat *= q; lon *= q; } ax += fx * lon + lx * lat; az += fz * lon + lz * lat; if (slF) ay += lon * slF * 0.6;
    }
    this.boost = Math.max(0, (this.boost || 0) - dt); const tuck = this.crouch * 0.5 + (inp.pedal > 0.5 && v > 11 ? 0.5 : 0); const cd = lerp(0.0047, 0.0034, clamp(tuck)); ax -= this.vx * v * cd; az -= this.vz * v * cd;
    // preload and hop
    if (inp.jump) this.pre = Math.min(1, this.pre + dt * 4.2); else { if (this.pre > 0.12 && (this.ground || this.air < 0.09)) { const j = lerp(1.5, 3.3, this.pre); this.vy += j; this.y += 0.014; this.ground = false; this.emit('hop', j); this.vtr += 1.4; } this.pre = 0; } this.crouch = damp(this.crouch, inp.jump ? 0.85 : clamp((v - 8) / 16) * 0.35 + (this.ground ? 0 : 0.25), inp.jump ? 9 : 7, dt);
    this.vx += ax * dt; this.vy += ay * dt; this.vz += az * dt; this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt; if (this.y < h - 0.22 && this.ground) this.y = damp(this.y, h - 0.05, 60, dt);
    [this.s, this.u] = c.project(this.x, this.z, this.s); this.walls(dt);
    const ang = v > 2.5 ? Math.atan2(vl, Math.abs(vf)) : 0; this.slip = damp(this.slip, ang, 14, dt); if (this.ground && Math.abs(ang) > 0.95 && v > 5) return this.fall('slide');
    // attitude
    const gp = Math.atan(slF); const tp = this.ground ? gp : clamp(Math.atan2(this.vy, Math.max(v, 3)) * 0.62, -0.75, 0.4); this.pitch = damp(this.pitch, tp, this.ground ? 19 : 2.6, dt); const al = this.omega * vf; const tl = clamp(Math.atan2(al, G) - Math.atan(slL) * (this.ground ? 0.75 : 0), -0.95, 0.95); this.lean = damp(this.lean, this.ground ? tl : this.lean * 0.9 + this.steer * 0.06, this.ground ? 8.5 : 3, dt);
    const ft = clamp((N / G - 1) * 0.045 + this.brake * 0.022 + 0.03 + this.pre * 0.03, 0, 0.15); this.vtr += ((this.ground ? ft : 0) - this.travel) * 900 * dt - this.vtr * 34 * dt; this.travel = clamp(this.travel + this.vtr * dt, -0.005, 0.16); this.bump = damp(this.bump, Math.abs(F - G) * (this.ground ? 1 : 0), 20, dt); this.rough = S.r * (this.ground ? 1 : 0);
  }
  walls(dt) {
    const c = this.c, k = c.container, r = 0.34; const sl = Math.sin(this.lean); let lo = -c.wl(this.s) + r + 0.55 * Math.max(0, -sl), hi = c.wr(this.s) - r - 0.55 * Math.max(0, sl); /* a leaning rider needs more room */ if (this.s < 8.5) { lo = -1.3; hi = 1.3; } const inside = this.s > k.s0 - 0.6 && this.s < k.s1 + 0.1; if (inside) { const ry = c.rampY(c.rampByName('container'), clamp(this.s, k.s0, k.s1)); const W = k.hw + 0.09; if (Math.abs(this.u) < W + r) { if (this.y > ry - 0.35 && Math.abs(this.u) < k.hw + 0.02) { lo = Math.max(lo, -k.hw + r); hi = Math.min(hi, k.hw - r); } else if (Math.abs(this.u) < k.hw - 0.1) { return this.fall('impact'); } else if (this.u > 0) lo = W + r; else hi = -W - r; } }
    this.scrape = damp(this.scrape, 0, 8, dt); this.near(Math.min(this.u - lo, hi - this.u), dt); const out = this.u < lo ? -1 : this.u > hi ? 1 : 0; if (!out) return; const lim = out < 0 ? lo : hi, W = (q) => (out < 0 ? -c.wl(q) : c.wr(q)), sl2 = inside || this.s < 8.5 ? 0 : clamp((W(this.s + 0.5) - W(this.s - 0.5)), -1, 1), a = c.heading(this.s) + Math.atan(sl2), nx = Math.cos(a), nz = Math.sin(a), vn = (this.vx * nx + this.vz * nz) * out; const d = lim - this.u, a0 = c.heading(this.s); this.x += Math.cos(a0) * d; this.z += Math.sin(a0) * d; this.u = lim; if (vn > AS[1] + 2.2 * smooth(150, 90, this.s)) return this.fall('wall'); /* the first street forgives more */ if (vn > 0) { const b = vn * 1.22; this.vx -= nx * out * b; this.vz -= nz * out * b; const q = 1 - clamp(0.008 + vn * AS[2], 0, 0.42); this.vx *= q; this.vz *= q; if (vn > 0.5) this.emit('scrape', vn); this.scrape = 1; const rel = wrapPi(this.yaw - a); if (rel * out > 0) this.yaw -= rel * clamp(0.25 + vn * 0.1); }
  }
  /** Passing a wall by a hand's width without touching it pays off, and so does a clean landing. Every reward in a row is worth more. */
  near(gap, dt) {
    this.gap = gap; this.cool = Math.max(0, (this.cool || 0) - dt); this.chainT = Math.max(0, (this.chainT || 0) - dt); if (this.chainT === 0) this.chain = 0; if (this.scrape > 0.5 || gap <= 0) { this.close = 0; if (gap <= 0) this.chain = 0; return; }
    if (gap < 0.3 && this.speed > 8.5) this.close = 1; else if (this.close && gap > 0.5) { this.close = 0; if (this.cool === 0) this.reward('near'); }
  }
  reward(kind) { this.cool = 1.2; this.chain = Math.min(9, (this.chain || 0) + 1); this.chainT = 7; this.boost = Math.max(this.boost, 0.8 + 0.18 * this.chain); this.emit('reward', { kind, n: this.chain }); }
  fall(why) { if (this.crash) return; this.chain = 0; this.boost = 0; this.crash = { t: 0, vx: this.vx, vy: this.vy, vz: this.vz, why, spin: (Math.random() < 0.5 ? -1 : 1), v: this.speed }; this.emit('crash', why); if (why !== 'slide') { this.vx *= why === 'landing' ? 0.7 : -0.12; this.vz *= why === 'landing' ? 0.7 : -0.12; } }
  stepCrash(dt) { const q = this.crash; q.t += dt; const h = this.c.H(this.s, this.u); const f = Math.exp(-3.0 * dt); this.vy -= G * dt; this.y += this.vy * dt; if (this.y < h) { this.y = h; if (this.vy < -2) this.emit('thud', -this.vy); this.vy = Math.max(0, -this.vy * 0.2); this.vx *= f; this.vz *= f; } this.x += this.vx * dt; this.z += this.vz * dt; [this.s, this.u] = this.c.project(this.x, this.z, this.s); this.u = clamp(this.u, -this.c.wl(this.s) + 0.4, this.c.wr(this.s) - 0.4); const p = this.c.pos(this.s, this.u, 0); this.x = p[0]; this.z = p[2]; this.speed = Math.hypot(this.vx, this.vz); this.lean = damp(this.lean, 1.35 * q.spin, 6, dt); this.ground = true; this.travel = damp(this.travel, 0, 8, dt); this.brake = 0; this.rough = 0; this.scrape = 0; }
}
/** Rides the course by itself: title screen and tests. skill 0..1 */
export function autopilot(r, skill = 0.9, jit = 0, lag = 0) {
  const c = r.c, v = Math.max(r.speed, 3), la = 2.4 + v * (0.38 + lag), T = Math.min(r.s + la, c.length - 1), tu = c.lineU(T) + jit * noise2(r.s * 0.05, 4) * 0.5;
  const p = c.pos(T, tu, 0), want = Math.atan2(p[0] - r.x, -(p[2] - r.z)), dir = v > 2 ? Math.atan2(r.vx, -r.vz) : r.yaw; const err = wrapPi(want - lerp(r.yaw, dir, 0.3)); const steer = clamp(err * (3.4 - 4 * lag) - (r.omega - c.lineK(r.s + v * lag) * v) * (0.12 + lag * 0.5), -1, 1);
  let vt = 30; const e0 = v * lag; for (let d = 0; d < 44; d += 2) { const kk = Math.abs(c.lineK(r.s + d)), f = c.segAt(r.s + d).surf, S = SURF[f] || SURF.concrete; const vc = Math.sqrt((S.mu * G * (0.50 + 0.26 * skill)) / Math.max(kk, 1e-3)); const cap = f === 'stair' ? 11 + 2.5 * skill : 30; const lim = Math.min(vc, cap); vt = Math.min(vt, Math.sqrt(lim * lim + 2 * (3.6 + skill) * (r.ground && r.surf !== 'stair' ? 1 : 0.55) * Math.max(0, d - 1.5 - e0))); }
  if (r.s > c.finishS + 4) vt = Math.max(0, (c.length - 14 - r.s) * 0.45); return { steer, brake: v > vt + 0.3 ? clamp((v - vt) * 0.6) : 0, pedal: v < vt - 0.6 ? 1 : 0, jump: false, hold: false };
}
