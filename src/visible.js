// Which 60 m pieces of street can be seen from where. Baked by tools/bake-visible.mjs, because most of the winding course is hidden behind houses.
import * as THREE from 'three';
import { LITE } from './assets.js';
import { DET } from './instances.js';
const STEP = 8, THIN = LITE ? 100 : 170;
export class Visible {
  constructor(scene, course) {
    this.c = course; this.g = new Map(); let tris = 0; scene.updateMatrixWorld(); scene.traverse((o) => { const k = o.userData.piece; if (k === undefined) return; if (!this.g.has(k)) this.g.set(k, []); this.g.get(k).push(o); tris += o.geometry.index.count / 3; }); this.keys = [...this.g.keys()].sort(); this.sign = this.keys.length + ':' + tris; this.last = -1;
  }
  use(d) { this.d = d?.sign === this.sign ? d.v : null; if (!this.d) console.warn('Street visibility is out of date: run node tools/bake-visible.mjs'); }
  update(s) { if (!this.d) return; const b = Math.max(0, Math.min(this.d.length - 1, Math.floor(s / STEP))); if (b === this.last) return; this.last = b; const on = new Set(this.d[b]); this.keys.forEach((k, i) => { const v = on.has(i); const far = Math.abs((+k.slice(1) + 0.5) * 60 - s) > THIN * DET.v; for (const o of this.g.get(k)) o.visible = v && !(far && /^(steel|wire|decal)$/.test(o.name)); }); /* posts, wires and stains are thinner than a pixel out there */ }
  /** Renders every piece in its own colour from many heads along the course and notes what shows up. */
  bake(renderer, from, to) {
    const N = 320, rt = new THREE.WebGLRenderTarget(N, N), px = new Uint8Array(N * N * 4), sc = new THREE.Scene(), c = this.c, nb = Math.ceil(c.length / STEP), out = []; const mats = this.keys.map((_, i) => new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }', fragmentShader: `void main(){ gl_FragColor=vec4(${(((i + 1) % 256) / 255).toFixed(6)},${(Math.floor((i + 1) / 256) / 255).toFixed(6)},0.0,1.0); }` }));
    this.keys.forEach((k, i) => { for (const o of this.g.get(k)) { if (/glass|wire|decal/.test(o.name)) continue; const m = new THREE.Mesh(o.geometry, mats[i]); m.matrixAutoUpdate = false; m.matrix.copy(o.matrix); sc.add(m); } });
    const cam = new THREE.PerspectiveCamera(92, 1, 0.06, 6000), cc = new THREE.Color(), al = renderer.getClearAlpha(); renderer.getClearColor(cc); renderer.setClearColor(0, 0); for (let b = from; b < Math.min(to, nb); b++) {
      const see = new Set(); for (const [ds, h, k] of [[0, 1.7, 0], [2, 3.1, -0.8], [2, 3.1, 0.8], [5, 0.5, -0.8], [5, 1.7, 0.8]]) { const s = Math.min(c.length - 1, b * STEP + ds), u = k > 0 ? k * (c.wr(s) - 0.25) : k * (c.wl(s) - 0.25), p = c.pos(s, u, c.H(s, u) + h), a = c.heading(s); cam.position.set(...p); for (const [y, x] of [[-1.05, -0.1], [0, -0.1], [1.05, -0.1], [Math.PI, -0.1]]) { cam.rotation.set(x, -a - y, 0, 'YXZ'); cam.updateMatrixWorld(true); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(sc, cam); renderer.readRenderTargetPixels(rt, 0, 0, N, N, px); let l = -1; for (let i = 0; i < px.length; i += 4) { const v = px[i] + px[i + 1] * 256; if (v !== l) { l = v; if (v) see.add(v - 1); } } } } out.push([...see]);
    }
    renderer.setRenderTarget(null); renderer.setClearColor(cc, al); return out;
  }
}
