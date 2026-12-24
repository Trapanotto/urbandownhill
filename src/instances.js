// Culled instancing with detail levels, used for spectators, barriers and plants.
import * as THREE from 'three';
const _m = new THREE.Matrix4(), _f = new THREE.Frustum(), _s = new THREE.Sphere();
/** How much detail the device can take: 1 full, lower draws less and nearer. */
export const DET = { v: 1 };
export class InstSet {
  /** lods: [{parts:[{geo, mat, depth}], max}] ordered near to far. extra: per instance vec4 names -> Float32Array */
  constructor(lods, items, o = {}) {
    this.items = items; this.o = o; this.n = items.length; this.r = o.radius || 1.5; this.M = new Float32Array(this.n * 16); this.C = new Float32Array(this.n * 3); this.E = o.extra ? new Float32Array(this.n * 4) : null;
    items.forEach((it, i) => { it.m.toArray(this.M, i * 16); this.C[i * 3] = it.m.elements[12]; this.C[i * 3 + 1] = it.m.elements[13] + (o.cy || 0); this.C[i * 3 + 2] = it.m.elements[14]; if (this.E) this.E.set(it.e, i * 4); });
    this.lods = lods.map((l, li) => { const cap = Math.min(this.n, l.cap || this.n); const im = new THREE.InstancedBufferAttribute(new Float32Array(cap * 16), 16).setUsage(THREE.DynamicDrawUsage), ex = this.E ? new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage) : null; const meshes = l.parts.map((p) => { const g = p.geo.clone(); if (ex) g.setAttribute('iE', ex); const m = new THREE.InstancedMesh(g, p.mat, 1); m.instanceMatrix = im; m.frustumCulled = false; m.matrixAutoUpdate = false; if (p.mat.userData.order) m.renderOrder = p.mat.userData.order; return m; }); return { max: l.max, cap, im, ex, meshes, n: 0 }; });
    this.shadow = o.shadow === false ? [] : (o.shadowLods || [Math.min(1, lods.length - 1)]).map((li, k) => { const l = lods[li], cap = this.n; const im = new THREE.InstancedBufferAttribute(new Float32Array(cap * 16), 16).setUsage(THREE.DynamicDrawUsage), ex = this.E ? new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage) : null; const meshes = l.parts.map((p) => { const g = p.geo.clone(); if (ex) g.setAttribute('iE', ex); const m = new THREE.InstancedMesh(g, p.depth, 1); m.instanceMatrix = im; m.frustumCulled = false; m.matrixAutoUpdate = false; m.layers.set(k ? 2 : 0); return m; }); return { im, ex, meshes, cap, max: (o.shadowMax || [60])[k], n: 0 }; });
  }
  addTo(scene, shScene) { for (const l of this.lods) for (const m of l.meshes) scene.add(m); for (const l of this.shadow) for (const m of l.meshes) shScene.add(m); return this; }
  update(fr, cam) {
    for (const l of this.lods) l.n = 0; for (const l of this.shadow) l.n = 0; const { M, C, E, n, r } = this, p = cam.position, K = DET.v, K1 = Math.max(K, 0.62), z1 = this.lods[this.lods.length - 1], keep = this.E && K < 1 ? 0.35 + 0.65 * K : 1;
    for (let i = 0; i < n; i++) {
      const x = C[i * 3], y = C[i * 3 + 1], z = C[i * 3 + 2], dx = x - p.x, dy = y - p.y, dz = z - p.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (keep < 1 && (i * 0.6180339) % 1 > keep) continue; for (const l of this.shadow) if (d < l.max * K) { l.im.array.set(M.subarray(i * 16, i * 16 + 16), l.n * 16); if (E) l.ex.array.set(E.subarray(i * 4, i * 4 + 4), l.n * 4); l.n++; break; }
      let L = null; for (const l of this.lods) if (d < l.max * (l === z1 ? K1 : K)) { L = l; break; } if (!L || L.n >= L.cap) continue; _s.center.set(x, y, z); _s.radius = r; if (!fr.intersectsSphere(_s)) continue;
      L.im.array.set(M.subarray(i * 16, i * 16 + 16), L.n * 16); if (E) L.ex.array.set(E.subarray(i * 4, i * 4 + 4), L.n * 4); L.n++;
    }
    for (const l of [...this.lods, ...this.shadow]) { l.im.clearUpdateRanges(); l.im.addUpdateRange(0, l.n * 16); l.im.needsUpdate = true; if (l.ex) { l.ex.clearUpdateRanges(); l.ex.addUpdateRange(0, l.n * 4); l.ex.needsUpdate = true; } for (const m of l.meshes) { m.count = l.n; m.visible = l.n > 0; } }
  }
}
