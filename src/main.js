// Game flow: loading, title, countdown, run, crash and respawn, finish, ghost, input, camera and HUD.
import * as THREE from 'three';
import { Course } from './course.js';
import { Rider, autopilot } from './physics.js';
import { U, SUN, Shadows, makeNoise, patch } from './core.js';
import { loadMaterials } from './materials.js';
import { Batch } from './batch.js';
import { Street } from './street.js';
import { City } from './city.js';
import { Crowd } from './crowd.js';
import { Bike } from './bike.js';
import { Post, LENS } from './post.js';
import { Dust } from './dust.js';
import { Sound } from './audio.js';
import { clamp, lerp, damp, smooth, noise2, wrapPi } from './util.js';

const $ = (id) => document.getElementById(id), Q = new URLSearchParams(location.search), TEST = Q.has('test');
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('cerro.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('cerro.' + k, JSON.stringify(v)); } catch { /* private mode: play without saving */ } } };
const fmt = (t) => { t = Math.round(t * 100) / 100; const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s < 9.995 ? '0' : ''}${s.toFixed(2)}`; };
const sgn = (d) => (d < 0 ? '−' : '+') + Math.abs(d).toFixed(2);
const VFOV = 74;

class Game {
  async init() {
    const steps = 27; let done = 0; const tick = (msg) => { done++; document.querySelector('#bar i').style.width = Math.min(100, (done / steps) * 100) + '%'; if (msg) $('lmsg').textContent = msg; return new Promise((r) => setTimeout(r, 0)); };
    const r = this.r = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: TEST }); r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.info.autoReset = false;
    this.opt = store.get('opt', { quality: 2, sound: 8, shake: 2, ghost: 1 });
    U.uNoise.value = makeNoise(); const scene = this.scene = new THREE.Scene(); const cam = this.cam = new THREE.PerspectiveCamera(VFOV, 16 / 9, 0.09, 14000); this.sh = new Shadows();
    const sun = new THREE.DirectionalLight(U.uSunCol.value.clone(), 1); sun.position.copy(SUN).multiplyScalar(100); scene.add(sun, sun.target);
    const c = this.c = new Course(); await tick('Mixing concrete'); const M = this.M = await loadMaterials(r); await tick('Building the stairs');
    const b = new Batch(); const st = this.st = new Street(c, b).build(); b.build(M, scene, this.sh); await tick('Calling the neighbours');
    const crowd = this.crowd = new Crowd(); const bike = this.bike = new Bike(); const city = this.city = new City(c, st, scene, this.sh, M, r);
    await Promise.all([crowd.load(() => tick()), bike.load().then(() => tick()), city.build(() => tick('Painting the houses'))]);
    crowd.place(st, 1).addTo(scene, this.sh.scene); scene.add(bike.root); bike.addShadow(this.sh); this.dust = new Dust(scene);
    this.gb = new Bike(); await this.gb.load(); this.ghostLook(this.gb); scene.add(this.gb.root); this.gb.root.visible = false;
    this.post = new Post(r); this.rider = new Rider(c); this.snd = new Sound(); this.fr = new THREE.Frustum(); this.pm = new THREE.Matrix4(); this.crowdLevel(); this.head = { p: V(0, 0, 0), v: 0, y: 0, roll: 0, pitch: 0, look: 0, ready: false }; this.time = 0; this.state = 'title'; this.best = store.get('best', null); this.rec = []; this.keys = {}; this.splits = []; this.input = { steer: 0, brake: 0, pedal: 0, jump: false, hold: false };
    for (const s of c.splits) { const u = document.createElement('u'); u.style.top = (s / c.finishS) * 100 + '%'; $('course').append(u); }
    this.resize(); addEventListener('resize', () => this.resize()); this.bind(); await tick('Waxing nothing, it is a bike');
    await r.compileAsync(scene, cam); this.demo(); this.draw(1 / 60, true); await tick(); $('load').classList.add('gone'); setTimeout(() => $('load')?.remove(), 900);
    if (!TEST) { this.show('title'); this.last = performance.now(); requestAnimationFrame((t) => this.loop(t)); } window.__ready = true;
  }
  ghostLook(b) { const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { uA: { value: 0.5 } }, vertexShader: `#include <common>\n#include <skinning_pars_vertex>\nvarying vec3 n,e; void main(){\n#include <beginnormal_vertex>\n#include <skinbase_vertex>\n#include <skinnormal_vertex>\n#include <begin_vertex>\n#include <skinning_vertex>\n vec4 p=modelViewMatrix*vec4(transformed,1.0); n=normalize(normalMatrix*objectNormal); e=-p.xyz; gl_Position=projectionMatrix*p; }`, fragmentShader: `varying vec3 n,e; uniform float uA; void main(){ float f=1.0-abs(dot(normalize(n),normalize(e))); gl_FragColor=vec4(vec3(0.35,0.95,1.7)*(0.25+1.8*f*f),uA*(0.35+0.65*f)); }` }); this.gm = m; b.root.traverse((o) => { if (o.isMesh) { o.material = m; o.layers.set(0); o.renderOrder = 5; } }); if (b.full && b.body) b.root.remove(b.body), b.root.add(b.full), b.full.material = m, b.full.layers.set(0); }
  crowdLevel() { const n = Math.ceil(this.c.length / 4) + 4, a = new Float32Array(n); for (const e of this.st.crowdSpots) { const d = (e.d || 0.5) * Math.sqrt(e.rows || 1) * 0.42; for (let i = Math.floor(e.s0 / 4) - 5; i <= e.s1 / 4 + 5; i++) if (i >= 0 && i < n) { const s = i * 4, o = Math.max(e.s0 - s, s - e.s1, 0); a[i] += d * Math.exp(-o / 9); } } for (let i = Math.floor((this.c.finishS - 60) / 4); i < n; i++) a[i] = Math.max(a[i], 1.15); this.cl = a; }
  resize() { const w = innerWidth, h = innerHeight, q = [[1.0, 0.72], [1.25, 0.9], [1.6, 1.05]][this.opt.quality]; let pr = Math.min(devicePixelRatio || 1, q[0]); pr = Math.min(pr, Math.sqrt(3.9e6 / (w * h))); this.r.setPixelRatio(pr); this.r.setSize(w, h, false); this.post.resize(Math.round(w * pr), Math.round(h * pr), q[1] * (this.adapt || 1)); this.cam.aspect = w / h; this.cam.fov = w / h < 1.4 ? VFOV + 8 : VFOV; this.cam.updateProjectionMatrix(); }
  // ---------------------------------------------------------------- input
  bind() {
    const map = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', Space: 'j' };
    addEventListener('keydown', (e) => { if (e.repeat && !['ArrowUp', 'ArrowDown'].includes(e.code)) { if (map[e.code]) e.preventDefault(); return; } const m = map[e.code]; if (m) { this.keys[m] = 1; e.preventDefault(); } this.snd.start(); this.snd.setVol?.(this.opt.sound / 10); if (this.menuOn()) { if (m === 'u') this.move(-1); else if (m === 'd') this.move(1); else if (m === 'l' || m === 'r') this.nudge(m === 'l' ? -1 : 1); else if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); this.press(); } else if (e.code === 'Escape') this.back(); return; } if (e.code === 'KeyR') this.begin(true); else if (e.code === 'Escape' || e.code === 'KeyP') this.pause(); });
    addEventListener('keyup', (e) => { const m = map[e.code]; if (m) this.keys[m] = 0; }); addEventListener('blur', () => { this.keys = {}; if ((this.state === 'run' || this.state === 'count') && !TEST) this.pause(); });
    document.addEventListener('click', (e) => { this.snd.start(); const b = e.target.closest('button'); if (!b) return; this.sel(b); this.press(); b.blur(); }); document.addEventListener('pointermove', (e) => { const b = e.target.closest?.('button'); if (b) this.sel(b); let t; document.body.style.cursor = ''; clearTimeout(this.ct); this.ct = setTimeout(() => { if (!this.menuOn()) document.body.style.cursor = 'none'; }, 1200); });
  }
  menuOn() { return this.screen; } btns() { return [...$(this.screen).querySelectorAll('button')]; } sel(b) { this.btns().forEach((x) => x.classList.toggle('sel', x === b)); } cur() { return this.btns().find((x) => x.classList.contains('sel')) || this.btns()[0]; } move(d) { const l = this.btns(), i = l.indexOf(this.cur()); this.sel(l[(i + d + l.length) % l.length]); }
  nudge(d) { const b = this.cur(); if (b.dataset.o) this.change(b.dataset.o, d); }
  press() { const b = this.cur(); if (b.dataset.o) return this.change(b.dataset.o, 1, true); const a = b.dataset.a; if (a === 'race' || a === 'restart') this.begin(a === 'restart'); else if (a === 'resume') this.resume(); else if (a === 'quit') this.quit(); else if (a === 'settings') { this.from = this.screen; this.show('settings'); } else if (a === 'back') this.show(this.from || 'title'); }
  back() { if (this.screen === 'pause') this.resume(); else if (this.screen === 'settings') this.show(this.from || 'title'); }
  change(k, d, wrap) { const n = { quality: 3, sound: 11, shake: 3, ghost: 2 }[k]; let v = this.opt[k] + d; v = wrap ? (v + n) % n : clamp(v, 0, n - 1); if (v === this.opt[k]) return; this.opt[k] = v; store.set('opt', this.opt); if (k === 'quality') { this.adapt = 1; this.resize(); } this.snd.setVol?.(this.opt.sound / 10); this.labels(); }
  labels() { const L = { quality: ['Fast', 'Balanced', 'Best'], sound: Array.from({ length: 11 }, (_, i) => (i ? i * 10 + '%' : 'Off')), shake: ['Off', 'Low', 'Full'], ghost: ['Off', 'On'] }; for (const k in L) document.querySelector(`[data-o=${k}] span`).textContent = L[k][this.opt[k]]; }
  show(n) { for (const k of ['title', 'pause', 'settings', 'finish']) $(k).hidden = k !== n; this.screen = n; $('hud').hidden = !!n && n !== 'finish' ? true : n === 'finish' || this.state === 'title'; if (n) { this.sel(this.btns()[0]); this.labels(); if (n === 'title') $('tbest').textContent = this.best ? `Your best: ${fmt(this.best.t)}` : 'No time set yet. A clean first run is about 1:40.'; document.body.style.cursor = ''; } }
  pad() { const p = navigator.getGamepads?.().find((g) => g && g.mapping === 'standard'); if (!p) return null; const bt = (i) => p.buttons[i]?.value || 0, ed = (i) => { const on = bt(i) > 0.5, was = this.pb?.[i]; (this.pb ??= {})[i] = on; return on && !was; }; const e = { a: ed(0), y: ed(3), b: ed(1), st: ed(9), up: ed(12), dn: ed(13), lf: ed(14), rt: ed(15) }; const ay = p.axes[1] || 0, ax = p.axes[0] || 0; const sy = Math.abs(ay) > 0.6 ? Math.sign(ay) : 0, sx = Math.abs(ax) > 0.6 ? Math.sign(ax) : 0; if (this.menuOn()) { if (e.up || (sy < 0 && this.psy !== sy)) this.move(-1); if (e.dn || (sy > 0 && this.psy !== sy)) this.move(1); if (e.lf || (sx < 0 && this.psx !== sx)) this.nudge(-1); if (e.rt || (sx > 0 && this.psx !== sx)) this.nudge(1); if (e.a) this.press(); else if (e.b) this.back(); else if (e.st && this.screen === 'pause') this.resume(); this.psx = sx; this.psy = sy; this.padA = true; return null; } if (e.st) this.pause(); if (e.y) this.begin(true); if (bt(0) < 0.5) this.padA = false; const dz = 0.1, m = Math.max(0, Math.abs(ax) - dz) / (1 - dz); return { steer: Math.sign(ax) * m ** 1.5, pedal: bt(7), brake: bt(6), jump: bt(0) > 0.5 && !this.padA, p }; }
  read() { const k = this.keys, i = this.input, p = this.pad(); i.steer = (k.r ? 1 : 0) - (k.l ? 1 : 0); i.pedal = k.u ? 1 : 0; i.brake = k.d ? 0.85 : 0; i.jump = !!k.j; if (p) { if (Math.abs(p.steer) > Math.abs(i.steer)) i.steer = p.steer; i.pedal = Math.max(i.pedal, p.pedal); i.brake = Math.max(i.brake, p.brake); i.jump = i.jump || p.jump; this.gp = p.p; } return i; }
  rumble(a, b, ms) { try { this.gp?.vibrationActuator?.playEffect('dual-rumble', { duration: ms, strongMagnitude: clamp(a), weakMagnitude: clamp(b) }); } catch { /* no rumble motor */ } }
  // ---------------------------------------------------------------- flow
  demo() { this.state = 'title'; this.rider.reset(this.c.seg.street1.s0 + 4, 0, 8); this.cut = true; this.head.ready = false; }
  quit() { this.demo(); this.show('title'); }
  begin(quick) { this.rider.reset(this.c.startS, 0, 0); this.state = 'count'; this.t = 0; this.cd = quick ? 1.5 : 3.4; this.cdN = 9; this.rec = []; this.ri = 0; this.splits = []; this.si = 0; this.crashes = 0; this.cut = true; this.head.ready = false; this.fade = 0; this.gray = 0; this.paused = false; this.show(null); this.keys.j = 0; $('splitbox').hidden = true; $('delta').textContent = ''; $('time').textContent = '0:00.00'; $('note').classList.remove('on'); $('count').textContent = ''; this.ghost = this.opt.ghost && this.best?.g ? this.best.g : null; $('cghost').hidden = !this.ghost; this.gi = 0; if (this.dust) this.dust.clear(); }
  pause() { if (this.state !== 'run' && this.state !== 'count') return; this.paused = true; this.show('pause'); } resume() { this.paused = false; this.show(null); this.keys = {}; }
  note(t, s = 1.6) { $('note').textContent = t; $('note').classList.add('on'); this.nt = s; }
  finish() { this.state = 'finish'; const t = this.t, old = this.best?.t; this.fin = 0; const rec = !old || t < old; const S = [...this.splits, t], O = this.best?.sp; if (rec) { this.best = { t, sp: S, g: this.rec }; store.set('best', this.best); } $('fhead').textContent = rec ? (old ? 'New best' : 'First time down') : 'Finished'; $('ftime').textContent = fmt(t); $('fsub').textContent = (old ? (rec ? `${Math.abs(t - old).toFixed(2)} s faster than your last best.` : `${(t - old).toFixed(2)} s off your best of ${fmt(old)}.`) : 'That is the time to beat.') + (this.crashes ? ` ${this.crashes} crash${this.crashes > 1 ? 'es' : ''}.` : ' No crashes.'); $('fsplits').innerHTML = S.map((x, i) => `<tr><td>${i < S.length - 1 ? 'Split ' + (i + 1) : 'Finish'}</td><td>${fmt(x)}</td><td class="${O && x < O[i] ? 'up' : 'down'}">${O && O[i] ? sgn(x - O[i]) : ''}</td></tr>`).join(''); this.snd.cheer = 1.4; this.snd.event('split'); }
  update(dt, inp) {
    const r = this.rider, c = this.c; this.time += dt; const s = this.state; if (s === 'title') { inp = autopilot(r, 0.8, 0.3); if (r.s > c.finishS - 4 || r.crash) this.demo(); }
    if (s === 'count') { this.cd -= dt; const n = Math.ceil(this.cd / 0.9); if (n < this.cdN && n >= 0 && n <= 3) { this.cdN = n; const e = $('count'); e.textContent = n > 0 ? n : 'Go'; e.classList.remove('pop'); void e.offsetWidth; e.classList.add('pop'); this.snd.event('beep', n === 0 ? 1 : 0); } if (this.cd <= 0) { this.state = 'run'; this.t = -this.cd; } inp = { ...inp, hold: this.state === 'count', jump: false }; }
    if (s === 'finish') { this.fin += dt; const vt = Math.max(0, (c.length - 14 - r.s) * 0.45); inp = { ...autopilot(r, 0.5), pedal: 0, brake: r.speed > vt ? 0.9 : 0, jump: false }; if (this.fin > 2.2 && !this.screen) this.show('finish'); }
    const s0 = r.s; r.update(dt, inp); if (this.state === 'run') this.running(dt, r, s0);
    for (const [e, d] of r.ev.splice(0)) { if (this.state !== 'title') this.snd.event(e, d); if (e === 'land') { this.head.v -= d.hit * 0.17; this.rumble(d.hit / 8, d.hit / 6, 120 + d.hit * 12); this.dust.burst(r, d.hit); } if (e === 'crash') { this.rumble(1, 1, 420); this.dust.burst(r, 9); if (this.state === 'run') this.crashes++; } if (e === 'scrape') this.rumble(0.2, 0.7, 90); }
    if (r.crash) { this.gray = damp(this.gray || 0, 0.55, 3, dt); this.fade = smooth(1.05, 1.4, r.crash.t); if (r.crash.t > 1.45 && this.state !== 'title') { const cp = c.checkpoints.filter((k) => k <= r.s).pop() ?? c.startS; r.reset(cp, 0, this.state === 'finish' ? 0 : 5.5); this.cut = true; this.head.ready = false; } } else { this.gray = 0; this.fade = Math.max(0, (this.fade || 0) - dt * 4); }
    if (this.nt > 0 && (this.nt -= dt) <= 0) $('note').classList.remove('on');
  }
  running(dt, r, s0) {
    const c = this.c; this.t += dt; while (this.rec.length / 15 <= this.t) this.rec.push([r.s, r.u, r.y - c.lineY(r.s), wrapPi(r.yaw - c.heading(r.s)), r.pitch, r.lean].map((x) => Math.round(x * 1000) / 1000));
    if (this.si < c.splits.length && r.s >= c.splits[this.si]) { const o = this.best?.sp?.[this.si]; this.splits.push(this.t); $('splitname').textContent = 'Split ' + (this.si + 1); $('splittime').textContent = fmt(this.t); const e = $('splitdelta'); e.textContent = o ? sgn(this.t - o) : ''; e.className = o && this.t < o ? 'up' : 'down'; $('splitbox').hidden = false; clearTimeout(this.st1); this.st1 = setTimeout(() => ($('splitbox').hidden = true), 3200); this.si++; this.snd.event('split'); }
    if (r.s >= c.finishS && s0 < c.finishS) { this.t -= (r.s - c.finishS) / Math.max(3, r.speed); this.finish(); return; }
    if (r.speed < 1 && !r.crash && this.t > 2.5) { this.slow = (this.slow || 0) + dt; if (this.slow > 1.5) { this.note('Hold W or the right trigger to pedal'); this.slow = -6; } } else this.slow = 0;
  }
  // ---------------------------------------------------------------- picture
  bikeAt(b, x, y, z, yaw, pitch, lean) { const R = b.root; R.rotation.order = 'YXZ'; R.position.set(x, y, z); R.rotation.set(pitch, -yaw, -lean); }
  placeGhost() { const g = this.ghost, b = this.gb.root; b.visible = false; if (!g || (this.state !== 'run' && this.state !== 'count')) return; const f = this.state === 'run' ? this.t * 15 : 0, i = Math.floor(f); if (i + 1 >= g.length) { $('cghost').style.top = '100%'; return; } const k = f - i, a = g[i], z = g[i + 1], j = Math.abs(z[0] - a[0]) > 3 ? 0 : k, m = a.map((x, n) => lerp(x, z[n], j)); $('cghost').style.top = (m[0] / this.c.finishS) * 100 + '%'; const p = this.c.pos(m[0], m[1], 0), d = Math.hypot(p[0] - this.rider.x, p[2] - this.rider.z); const al = smooth(2.2, 6, d); if (al < 0.02) return; b.visible = true; this.gm.uniforms.uA.value = 0.6 * al; this.gb.pose({ steer: 0, crouch: 0.4, shift: m[5], back: 0, travel: 0.03, brake: 0 }); this.bikeAt(this.gb, p[0], m[2] + this.c.lineY(m[0]), p[2], m[3] + this.c.heading(m[0]), m[4], m[5]); b.updateMatrixWorld(true); }
  camera(dt) {
    const r = this.rider, h = this.head, c = this.c, a = r.crash ? 0 : r.acc; const x = r.x + r.vx * a, y = r.y + (r.ground ? -c.grade(r.s) * r.speed * a : r.vy * a), z = r.z + r.vz * a, yaw = r.yaw + (r.crash ? 0 : r.omega * a);
    const v = r.speed, sh = [0, 0.45, 1][this.opt.shake];
    if (!h.ready) { h.ready = true; h.y = 0; h.v = 0; h.roll = 0; h.pitch = r.pitch; h.look = 0; h.yy = y; h.sy = 0; h.jit = 0; }
    // knees and arms soak up the hits; the head floats on a soft spring
    const n = Math.max(1, Math.ceil(dt / 0.004)), q = dt / n; h.y += clamp(h.yy - y, -0.3, 0.3) * (r.ground ? 0.62 : 0.0) + (r.ground ? -c.grade(r.s) * v * dt * 0.62 : 0); h.yy = y; h.y = clamp(h.y, -0.22, 0.17); for (let i = 0; i < n; i++) { h.v += (-h.y * 210 - h.v * 21) * q; h.y += h.v * q; }
    h.pitch = damp(h.pitch, r.pitch, 7, dt); h.roll = damp(h.roll, r.lean, 11, dt); const la = c.heading(Math.min(c.length, r.s + 3 + v * 0.55)); h.look = damp(h.look, clamp(wrapPi(la - yaw) * 0.42 + r.steer * 0.05, -0.42, 0.42), 5, dt);
    h.jit = damp(h.jit, r.ground ? r.rough * clamp(v / 13) : 0, 10, dt); const t = this.time, J = h.jit * sh, n1 = noise2(t * 17, 1), n2 = noise2(t * 21, 7), n3 = noise2(t * 13, 13), idle = 0.006 * noise2(t * 0.7, 3);
    // bars turn with the path the front wheel follows
    const st = clamp(Math.atan2(r.omega * 1.24, Math.max(v, 1.8)), -0.5, 0.5) + r.steer * 0.07 * clamp(1 - v / 12) - r.slip * 0.4; h.sy = damp(h.sy, st + J * 0.012 * noise2(t * 24, 31), 18, dt); const back = clamp(-r.pitch * 0.9 + r.brake * 0.5 - 0.1, 0, 1);
    this.bike.pose({ steer: -h.sy, crouch: clamp(r.crouch + clamp(-h.y * 2.2, -0.2, 0.45)), shift: r.lean, back, travel: r.travel, brake: r.brake }); this.bike.spin(dt, v, r.brake > 0.8 && Math.abs(r.slip) > 0.2 ? 0 : v); this.bikeAt(this.bike, x, y, z, yaw, r.pitch, r.lean);
    if (r.crash) { const k = smooth(0, 0.5, r.crash.t); this.bike.root.position.y += 0.12 * k; }
    this.bike.root.updateMatrixWorld(true); const cam = this.cam; const lx = clamp(r.lean * 0.05, -0.06, 0.06), ly = 1.68 - 0.15 * r.crouch + h.y * sh + (1 - sh) * h.y * 0.2 + J * 0.006 * n2, lz = 0.15 + 0.07 * back; const p = V(lx + idle, ly, lz).applyMatrix4(this.bike.root.matrixWorld);
    { const [cs, cu] = c.project(p.x, p.z, r.s), lo = -c.wl(cs) + 0.24, hi = c.wr(cs) - 0.24, d = cu < lo ? lo - cu : cu > hi ? hi - cu : 0; if (d && r.s > 9) { const a = c.heading(cs); p.x += Math.cos(a) * d; p.z += Math.sin(a) * d; } } // keep the helmet out of walls
    h.up = damp(h.up || 0, smooth(8, 15, v) * (1 - clamp(r.crouch * 1.4)) * (1 - r.brake) * clamp(1 + r.pitch * 1.2) * (0.75 + 0.5 * noise2(t * 0.35, 21)), 1.6, dt); let roll = -h.roll * 0.88 + J * 0.007 * n3, pitch = h.pitch * 0.74 - 0.42 + 0.25 * h.up + J * 0.008 * n1 + clamp(h.v * 0.012, -0.05, 0.05) * sh, yw = -yaw - h.look + J * 0.005 * n2 + idle;
    if (r.crash) { const k = smooth(0, 0.45, r.crash.t); p.y = Math.max(lerp(p.y, r.y + 0.42, k), r.y + 0.36); roll = lerp(roll, -1.15 * r.crash.spin, k); pitch = lerp(pitch, -0.12, k); yw += 0.7 * k * r.crash.spin; }
    cam.position.copy(p); cam.rotation.order = 'YXZ'; cam.rotation.set(pitch, yw, roll); cam.fov = (cam.aspect < 1.4 ? VFOV + 8 : VFOV) + 5 * smooth(6, 17, v); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  }
  draw(dt, still) {
    this.camera(dt); this.placeGhost(); const { r, cam, bike } = this; U.uTime.value = this.time; U.uCam.value.copy(cam.position); this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.fr.setFromProjectionMatrix(this.pm); this.crowd.update(this.fr, cam); this.city.update(this.fr, cam, this.time); this.dust.update(dt, this.rider, this.state !== 'count'); bike.syncShadow(); r.info.reset(); if (this.cut) this.sh.force = true;
    const f = V(0, 0.75, -0.5).applyMatrix4(bike.root.matrixWorld); this.sh.update(r, cam, f); this.post.render(this.scene, cam, dt, { cut: this.cut, time: this.time, fade: this.fade || 0, gray: this.gray || 0 }); this.cut = false;
  }
  hud(dt) { if (!this.screen && this.state !== 'title') { if (this.state === 'run') $('time').textContent = fmt(this.t); this.kh = damp(this.kh || 0, this.rider.speed * 3.6, 12, dt); $('kmh').textContent = Math.round(this.kh); const k = clamp(this.rider.s / this.c.finishS) * 100 + '%'; $('cme').style.top = k; $('cfill').style.height = k; } }
  loop(now) {
    requestAnimationFrame((t) => this.loop(t)); let dt = clamp((now - this.last) / 1000, 0, 0.25); this.last = now; const raw = dt; dt = Math.min(dt, 0.05); if (this.menuOn()) this.pad(); const inp = this.read();
    if (this.paused) { this.snd.update(dt, this.rider, 0, false, true); return; } this.update(dt, inp); this.draw(dt); this.hud(dt); const i = clamp(Math.floor(this.rider.s / 4), 0, this.cl.length - 1); this.snd.update(dt, this.rider, lerp(this.cl[i], this.cl[Math.min(i + 1, this.cl.length - 1)], (this.rider.s / 4) % 1) * (this.state === 'title' ? 0.35 : 1), this.state !== 'title', this.state === 'title');
    // keep the frame rate up on slower machines by trimming resolution
    this.ft = damp(this.ft || 0.016, raw, 1.2, raw); this.fw = this.ft > 1 / 54 ? (this.fw || 0) + raw : 0; if (this.fw > 3 && (this.adapt || 1) > 0.6 && document.hasFocus()) { this.adapt = (this.adapt || 1) * 0.88; this.fw = -2; this.resize(); }
  }
}
const g = window.__g = new Game(); g.THREE = THREE; g.autopilot = autopilot;
g.init().catch((e) => { console.error(e); const m = $('lmsg'); if (m) m.textContent = 'The game could not start: ' + e.message; });
