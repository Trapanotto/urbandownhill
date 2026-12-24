// Downloads. Everything starts at once, is counted byte by byte for the loading bar, and is kept for the next visit.
import * as THREE from 'three';
import PACK from './data/pack.json';
const Q = new URLSearchParams(location.search), UA = navigator.userAgent;
export const PHONE = /Android|iPhone|iPad|iPod|Mobile/i.test(UA) || (/Mac/.test(UA) && navigator.maxTouchPoints > 1);
/** Integrated or missing graphics cards and small machines get the light version before anything is downloaded, unless the player has chosen a picture level. */
const weak = () => { if ((navigator.deviceMemory || 8) <= 4 || (navigator.hardwareConcurrency || 8) <= 3) return true; try { const c = document.createElement('canvas'), gl = c.getContext('webgl2'), x = gl.getExtension('WEBGL_debug_renderer_info'), n = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); gl.getExtension('WEBGL_lose_context')?.loseContext(); return /SwiftShader|llvmpipe|Basic Render|Intel.*(HD|UHD)|Iris(?!.*Xe)|Radeon(\(TM\))? (Graphics|Vega \d+ )|Mali|Adreno|PowerVR|GeForce (MX|GT |[6-9]\d0M)/i.test(n); } catch { return false; } };
const light = () => { let o = null; try { o = JSON.parse(localStorage.getItem('cerro.opt')); } catch { /* private mode */ } return o?.pic === undefined ? weak() : o.pic === 0; };
/** Small files, cheaper shaders and fewer people: for phones, and for computers set to the Light picture. */
export const LITE = Q.has('lite') || (!Q.has('full') && (PHONE || light()));
const TIER = LITE ? 'lite' : 'full', LIST = PACK[TIER], total = Object.values(LIST).reduce((a, b) => a + b, 0);
let got = 0; export const loaded = () => Math.min(1, got / total);
const box = globalThis.caches ? (async () => { const n = 'urbandownhill-' + PACK.id; for (const k of await caches.keys()) if (k.startsWith('urbandownhill-') && k !== n) caches.delete(k); return caches.open(n); })().catch(() => null) : null;
async function pull(url, size, count) {
  const c = await box, hit = await c?.match(url).catch(() => null); if (hit) { const b = await hit.arrayBuffer(); if (b.byteLength === size) { if (count) got += size; return b; } }
  for (let go = 0; ; go++) { let n = 0; try { const r = await fetch(url); if (!r.ok) throw new Error(r.status + ' ' + url); const rd = r.body.getReader(), out = new Uint8Array(size); for (;;) { const { done, value } = await rd.read(); if (done) break; if (n + value.length > size) throw new Error('unexpected size ' + url); out.set(value, n); n += value.length; if (count) got += value.length; } if (n !== size) throw new Error('cut off ' + url);
    c?.put(url, new Response(out, { headers: { 'content-type': 'application/octet-stream' } })).catch(() => {}); return out.buffer; } catch (e) { if (count) got -= n; if (go >= 2) throw e; await new Promise((r) => setTimeout(r, 400 * (go + 1))); } }
}
const jobs = new Map(); const file = (u) => { if (!jobs.has(u)) { if (!LIST[u]) return Promise.reject(new Error('missing ' + u)); jobs.set(u, pull(`assets/${TIER}/${u}`, LIST[u], true)); } return jobs.get(u); };
export function startAll() { for (const u in LIST) file(u).catch(() => {}); }
export const has = (u) => u in LIST;
export const unzip = async (u) => new Response(new Blob([await file(u)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
const decode = (buf, flip) => createImageBitmap(new Blob([buf], { type: 'image/webp' }), { imageOrientation: flip ? 'flipY' : 'from-image', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
export const image = async (u, flip = false) => decode(await file(u), flip);

const ANISO = LITE ? 2 : 12, all = new Map(), waits = [];
/** A texture that fills itself when its picture has arrived. Copies made with copy() share the picture. */
export function tex(u, srgb, o = {}) {
  if (all.has(u)) return all.get(u).t; const t = new THREE.Texture(); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; if (!o.clamp) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = ANISO; t.flipY = false; const e = { t, l: [t], flip: !o.noflip }; all.set(u, e);
  waits.push(image(u, e.flip).then((im) => { t.image = im; t.userData.onReady?.(); for (const q of e.l) q.needsUpdate = true; })); return t;
}
export const copy = (u, srgb, o) => { const t = tex(u, srgb, o).clone(), e = all.get(u); if (!e.t.image) t.version = 0; e.l.push(t); return t; };
export const texturesIn = () => Promise.all(waits);
/** Sharper ground pictures, one per call, swapped in while nobody is riding. */
const HI = Object.keys(PACK.hi); let next = null;
export function sharpen(renderer) {
  if (LITE || next || !HI.length) return; const u = HI.shift(), e = all.get(u); if (!e) return; next = pull(`assets/hi/${u}`, PACK.hi[u], false).then((b) => decode(b, e.flip)).then((im) => { next = { u, e, im }; }).catch(() => { next = null; });
}
export function swap(renderer) { if (!next?.im) return; const { e, im } = next; next = null; for (const q of e.l) q.dispose(); const old = e.t.image; e.t.image = im; for (const q of e.l) q.needsUpdate = true; for (const q of e.l) renderer.initTexture(q); old.close?.(); }

/** Unpacks a plant: 16 bit positions and texture coordinates, 8 bit normals, all stored as differences. */
export async function plant(n) {
  const buf = new Uint8Array(await unzip(`plants/${n}.bin`)), hl = new DataView(buf.buffer).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(buf.subarray(4, 4 + hl))); let o = 4 + hl;
  const un = (v, c, by, [lo, k]) => { const N = v * c, a = new Float32Array(N), M = by === 2 ? 65535 : 255; let q = 0; for (let j = 0; j < c; j++) { let p = 0; for (let i = 0; i < v; i++, q++) { p = (p + buf[o + q] + (by === 2 ? buf[o + q + N] << 8 : 0)) & M; a[i * c + j] = lo[j] + p * k[j]; } } o += N * by; return a; };
  return { h, lods: h.lods.map((l) => { const p = un(l.v, 3, 2, l.q[0]), nn = un(l.v, 3, 1, l.q[1]), t = un(l.v, 2, 2, l.q[2]), ix = new Uint32Array(l.i); let w = 0; for (let i = 0; i < l.i; i++) { const z = buf[o + i] | (buf[o + i + l.i] << 8) | (buf[o + i + l.i * 2] << 16) | (buf[o + i + l.i * 3] << 24); w += z & 1 ? -(z + 1) / 2 : z / 2; ix[i] = w; } o += l.i * 4;
    const at = { position: new THREE.BufferAttribute(p, 3), normal: new THREE.BufferAttribute(nn, 3), uv: new THREE.BufferAttribute(t, 2) }; return l.parts.map((q) => { const g = new THREE.BufferGeometry(); for (const k in at) g.setAttribute(k, at[k]); g.setIndex(new THREE.BufferAttribute(ix.slice(q.start, q.start + q.count), 1)); return { geo: g, tex: q.tex, leaf: q.leaf }; }); }) };
}
/** Sky above the horizon as half floats, bottom row first, plus the column the sun stands in. */
export async function sky() {
  const b = new Uint8Array(await unzip('sky.bin')), v = new DataView(b.buffer), w = v.getUint32(0, true), h = v.getUint32(4, true), sun = v.getFloat32(8, true), n = w * h, q = new Uint8Array(n * 4); for (let c = 0, o = 12; c < 4; c++) for (let y = 0; y < h; y++) for (let x = 0, p = 0; x < w; x++, o++) { p = (p + b[o]) & 255; q[(y * w + x) * 4 + c] = p; }
  const d = new Uint16Array(n * 4), half = THREE.DataUtils.toHalfFloat, one = half(1), T = new Map(); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, o = ((h - 1 - y) * w + x) * 4, e = q[i + 3]; let t = T.get(e); if (!t) { t = new Uint16Array(256); for (let k = 0; k < 256; k++) t[k] = half(Math.min(6, k * 2 ** (e - 136))); T.set(e, t); } d[o] = t[q[i]]; d[o + 1] = t[q[i + 1]]; d[o + 2] = t[q[i + 2]]; d[o + 3] = one; }
  const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.HalfFloatType); t.wrapS = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return { t, sun };
}
