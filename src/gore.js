// What a crash leaves behind: flying drops and stains that stay on the road until you quit.
import * as THREE from 'three';
import { patch, U, GOUT } from './core.js';
import { clamp, lerp } from './util.js';
const N = 320, STAINS = 14, G = 7;
export class Gore {
  constructor(scene, course) {
    this.c = course; this.p = new Float32Array(N * 3); this.v = new Float32Array(N * 3); this.a = new Float32Array(N * 2); this.i = 0; this.k = 0; this.live = 0;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('a', new THREE.BufferAttribute(this.a, 2));
    const m = new THREE.ShaderMaterial({ uniforms: { uSun: U.uSun }, vertexShader: 'attribute vec2 a; varying float w; void main(){ w=a.x; vec4 p=modelViewMatrix*vec4(position,1.0); gl_Position=a.x>0.0?projectionMatrix*p:vec4(2.0,2.0,2.0,1.0); gl_PointSize=clamp(a.x*1100.0/max(-p.z,0.15),1.0,90.0); }', fragmentShader: `${GOUT} varying float w; void main(){ vec2 q=gl_PointCoord*2.0-1.0; float r=dot(q,q); if(r>1.0) discard; float z=sqrt(1.0-r); gl_FragColor=vec4(vec3(0.24,0.004,0.005)*(0.35+0.9*max(z*0.6-q.y*0.6,0.0))+vec3(0.9,0.6,0.6)*pow(max(z*0.7-q.y*0.5+q.x*0.35,0.0),26.0),1.0); gV=vec4(0.0); gN=vec4(0.5,1.0,0.5,1.0); }` });
    this.drops = new THREE.Points(g, m); this.drops.frustumCulled = false; this.drops.visible = false; scene.add(this.drops);
    // stains: small patches that follow the ground, wet and dark
    const n = (G + 1) * (G + 1), sg = new THREE.BufferGeometry(); this.sp = new Float32Array(STAINS * n * 3).fill(-999); this.su = new Float32Array(STAINS * n * 2); this.sc = new Float32Array(STAINS * n * 3).fill(1); const nr = new Float32Array(STAINS * n * 3), ix = []; for (let i = 0; i < STAINS * n; i++) nr[i * 3 + 1] = 1; for (let s = 0; s < STAINS; s++) for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) { const o = s * n + y * (G + 1) + x; ix.push(o, o + 1, o + G + 2, o, o + G + 2, o + G + 1); }
    sg.setAttribute('position', new THREE.BufferAttribute(this.sp, 3)); sg.setAttribute('uv', new THREE.BufferAttribute(this.su, 2)); sg.setAttribute('color', new THREE.BufferAttribute(this.sc, 3)); sg.setAttribute('normal', new THREE.BufferAttribute(nr, 3)); sg.setIndex(ix); this.n = n;
    const sm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.16, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }); sm.blending = THREE.CustomBlending; sm.blendSrc = THREE.SrcAlphaFactor; sm.blendDst = THREE.OneMinusSrcAlphaFactor; sm.blendSrcAlpha = THREE.ZeroFactor; sm.blendDstAlpha = THREE.OneFactor;
    patch(sm, { macro: 0, vs: { id: 'stain', pars: 'varying vec2 vSt;', normal: '', pos: 'vSt=uv;' }, fs: { id: 'stain', pars: 'varying vec2 vSt; float gTh=0.0;', map: `{ float sd=vColor.r*37.0; vec2 q=vSt*2.0-1.0; vec4 a=texture(uNoise,q*0.16+sd), b=texture(uNoise,q*0.55+sd*1.7), d=texture(uNoise,q*1.9+sd); float r=length(q*vec2(1.0,0.72))+(a.r-0.5)*1.05+(b.g-0.5)*0.42; float pool=smoothstep(0.40,0.30,r); float sm=smoothstep(0.62,0.80,texture(uNoise,vec2(q.x*0.75,q.y*0.07)+sd).g+0.25*b.r-0.25)*smoothstep(1.0,0.35,length(q));
      vec2 g=q*7.0+sd, id=floor(g), f=fract(g)-0.5; float h=fract(sin(dot(id,vec2(12.98,78.23)))*43758.5), h2=fract(h*57.3); float dots=smoothstep(0.03,-0.03,length(f-vec2(h-0.5,h2-0.5)*0.55)-0.30*h*h)*step(0.45,h2)*smoothstep(1.0,0.75,length(q)+0.25*h); gTh=max(pool,dots); float al=max(gTh*0.94,sm*0.60); if(al<0.01) discard; diffuseColor=vec4(mix(vec3(0.17,0.012,0.010),vec3(0.085,0.003,0.004),gTh*(0.5+0.5*d.r)),al); }`, rough: 'roughnessFactor=mix(0.7,0.34,gTh);' } });
    this.st = new THREE.Mesh(sg, sm); this.st.frustumCulled = false; this.st.renderOrder = 3; scene.add(this.st);
  }
  clear() { this.sp.fill(-999); this.st.geometry.attributes.position.needsUpdate = true; this.a.fill(0); this.live = 0; this.drops.visible = false; }
  spray(x, y, z, vx, vy, vz, n, spread) { for (let j = 0; j < n; j++) { const i = this.i = (this.i + 1) % N, r = () => (Math.random() + Math.random() - 1) * spread, k = 0.25 + Math.random() * 0.8; this.p.set([x + r() * 0.03, y + r() * 0.03, z + r() * 0.03], i * 3); this.v.set([vx * k + r(), vy * k + Math.random() * spread * 0.8, vz * k + r()], i * 3); this.a.set([0.0014 + 0.0052 * Math.random() ** 3, 2.2], i * 2); } this.live = 2.4; this.drops.visible = true; }
  /** A stain on the road, size in metres, stretched along the direction of travel. */
  stain(s, u, size) {
    const c = this.c, q = this.k++ % STAINS, o = q * this.n, ho = c.H(s, u); for (let y = 0; y <= G; y++) for (let x = 0; x <= G; x++) { const i = o + y * (G + 1) + x, ss = s + (y / G - 0.5) * size * 1.5, uu = clamp(u + (x / G - 0.5) * size, -c.wl(ss) + 0.02, c.wr(ss) - 0.02), h = c.H(ss, uu), p = c.pos(ss, uu, (Math.abs(h - ho) < 0.9 ? h : ho) + 0.012); this.sp.set(p, i * 3); this.su.set([x / G, y / G], i * 2); this.sc.set([(q * 0.37 + this.k * 0.13) % 1, 1, 1], i * 3); }
    for (const k of ['position', 'uv', 'color']) this.st.geometry.attributes[k].needsUpdate = true;
  }
  update(dt, s0) {
    if (this.live <= 0) return; this.live -= dt; for (let i = 0; i < N; i++) { if (this.a[i * 2] <= 0) continue; const o = i * 3; this.v[o + 1] -= 9.81 * dt; for (let j = 0; j < 3; j++) this.p[o + j] += this.v[o + j] * dt; if ((this.a[i * 2 + 1] -= dt) < 0 || this.p[o + 1] < s0 - 1.5) this.a[i * 2] = 0; }
    this.drops.geometry.attributes.position.needsUpdate = this.drops.geometry.attributes.a.needsUpdate = true; if (this.live <= 0) this.drops.visible = false;
  }
}
