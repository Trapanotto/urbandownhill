// Renderer core: sun shadow cascades, atmosphere and the shared material patch.
import * as THREE from 'three';
import { LITE } from './assets.js';

export const SUN = new THREE.Vector3(-0.50, 0.80, 0.42).normalize();
export const SEA_Y = 0;
const NC = 4;
export const U = {
  uTime: { value: 0 }, uSun: { value: SUN }, uSunCol: { value: new THREE.Color(1.0, 0.94, 0.84).multiplyScalar(7.4) },
  uShM: { value: Array.from({ length: NC }, () => new THREE.Matrix4()) }, uShT: { value: new Array(NC).fill(0.01) },
  uSh0: { value: null }, uSh1: { value: null }, uSh2: { value: null }, uSh3: { value: null },
  uNoise: { value: null }, uCam: { value: new THREE.Vector3() }, uPix: { value: 0.001 },
  uVP: { value: new THREE.Matrix4() }, uPVP: { value: new THREE.Matrix4() }, uPM: { value: new THREE.Matrix4() }, uMaskA: { value: 1 }, // this and last frame's camera, last frame's movement of the object
};
/** Extra outputs of every material: gV = screen motion, share of direct sun, 1; gN = world normal, roughness. */
export const GOUT = LITE ? 'vec4 gV; vec4 gN;' : 'layout(location=1) out highp vec4 gV; layout(location=2) out highp vec4 gN;'; // the light version has a single picture layer, so these just vanish
export const ATMOS = /* glsl */`
uniform vec3 uSun; uniform vec3 uSunCol;
vec3 skyFogCol(vec3 rd){ float m=max(dot(rd,uSun),0.0); vec3 c=mix(vec3(0.62,0.80,1.02),vec3(0.32,0.55,0.98),clamp(rd.y*2.2,0.0,1.0)); return c*1.05+uSunCol*0.035*pow(m,6.0); }
vec3 applyHaze(vec3 col, vec3 wp, vec3 cam){ vec3 d=wp-cam; float L=length(d); vec3 rd=d/max(L,1e-3); float hy=max(0.5*(wp.y+cam.y),0.0); float dens=mix(1.0,0.45,clamp(hy/320.0,0.0,1.0)); vec3 e=exp(-L*dens*vec3(0.00021,0.00027,0.00038)); return col*e+skyFogCol(vec3(rd.x,max(rd.y,0.02),rd.z))*(1.0-e); }
`;
const SHADOW = LITE ? /* glsl */`
uniform mat4 uShM[4]; uniform float uShT[4]; uniform highp sampler2DShadow uSh0,uSh1,uSh2;
float sunShadow(vec3 wp, vec3 n){ float k=1.2+1.6*(1.0-clamp(dot(n,uSun),0.0,1.0)); const vec2 o=vec2(0.45,-0.45)/1024.0; vec3 p=(uShM[0]*vec4(wp+n*uShT[0]*k,1.0)).xyz; if(max(abs(p.x),abs(p.y))<0.97){ p=p*0.5+0.5; return 0.5*(texture(uSh0,vec3(p.xy+o.xy,p.z))+texture(uSh0,vec3(p.xy+o.yx,p.z))); }
 p=(uShM[1]*vec4(wp+n*uShT[1]*k,1.0)).xyz; if(max(abs(p.x),abs(p.y))<0.97){ p=p*0.5+0.5; return 0.5*(texture(uSh1,vec3(p.xy+o.xx,p.z))+texture(uSh1,vec3(p.xy+o.yy,p.z))); }
 p=(uShM[2]*vec4(wp+n*uShT[2]*k,1.0)).xyz; if(max(abs(p.x),abs(p.y))<0.97) return texture(uSh2,p*0.5+0.5); return 1.0; }
` : /* glsl */`
uniform mat4 uShM[4]; uniform float uShT[4]; uniform highp sampler2DShadow uSh0,uSh1,uSh2,uSh3;
float shTap(int c, vec3 p){ float r=1.0; if(c==0) r=texture(uSh0,p); else if(c==1) r=texture(uSh1,p); else if(c==2) r=texture(uSh2,p); else r=texture(uSh3,p); return r; }
float shPcf(int c, vec3 p){ float t=1.0/2048.0, s=0.0; float r=c==0?1.6:(c==1?1.15:1.0); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ float w=(x==0?2.0:1.0)*(y==0?2.0:1.0); s+=w*shTap(c,vec3(p.xy+vec2(x,y)*t*r,p.z)); } return s/16.0; }
float sunShadow(vec3 wp, vec3 n){ float res=1.0, left=1.0; float nl=clamp(dot(n,uSun),0.0,1.0);
 for(int c=0;c<4;c++){ vec3 q=wp+n*uShT[c]*(1.2+1.6*(1.0-nl)); vec4 h=uShM[c]*vec4(q,1.0); vec3 p=h.xyz*0.5+0.5; vec2 e=abs(h.xy); float m=max(e.x,e.y); if(m<0.985&&p.z<1.0){ float s=shPcf(c,p); float b=c<3?1.0-smoothstep(0.86,0.98,m):1.0; res-=left*b*(1.0-s); left*=1.0-b; if(left<0.01) break; } }
 return clamp(res,0.0,1.0); }
`;
/** Adds shadows, haze, tint and macro variation to a standard material. */
export function patch(m, o = {}) {
  if (LITE) o = { ...o, micro: 0, detile: false };
  // numbers are uniforms, so that materials of the same kind share one shader: every extra shader costs loading time
  const key = JSON.stringify([!!o.cover, !!o.paint, !!o.avg, !!o.detile, !!o.macro, !!o.foliage, !!o.cards, !!o.mask, o.vs ? o.vs.id : 0, o.fs ? o.fs.id : 0, !!o.micro]), own = { uQ: { value: new THREE.Vector4(o.avg || 0.5, o.gray || 0, o.macro || 0, o.micro || 0) }, uPt: { value: new THREE.Vector2(...(o.paint || [0, 1])) } };
  m.forceSinglePass = true; // see-through two-sided parts in one go; two passes also re-checked the shader twice a frame
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, own, o.uniforms || {});
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP; varying vec3 vWN; varying vec3 vOP; ${LITE ? '' : 'varying vec4 vCur; varying vec4 vPrv; uniform mat4 uVP,uPVP,uPM;'} ${o.vs?.pars || ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${o.vs?.normal || ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.vs?.pos || ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 wp4=vec4(transformed,1.0); vec3 wn=objectNormal;
      #ifdef USE_INSTANCING
        wp4=instanceMatrix*wp4; wn=mat3(instanceMatrix)*wn;
      #endif
      vWP=(modelMatrix*wp4).xyz; vWN=normalize(mat3(modelMatrix)*wn); vOP=position; ${LITE ? '' : 'vCur=uVP*vec4(vWP,1.0); vPrv=uPVP*(uPM*vec4(vWP,1.0));'} }`);
    let f = sh.fragmentShader;
    f = f.replace('#include <common>', `#include <common>\n${GOUT} varying vec3 vWP; varying vec3 vWN; varying vec3 vOP; ${LITE ? '' : 'varying vec4 vCur; varying vec4 vPrv;'} uniform float uMaskA; uniform vec4 uQ; uniform vec2 uPt; uniform sampler2D uNoise; uniform vec3 uCam; uniform float uTime; ${ATMOS}${SHADOW} float gSh=1.0; float gMi=0.5; ${o.fs?.pars || ''}`);
    let mapCode = '#include <map_fragment>';
    if (o.detile) mapCode = `{ vec2 uvA=vMapUv, uvB=vMapUv*0.83+vec2(0.37,0.61); float k=smoothstep(0.42,0.58,texture(uNoise,vMapUv*0.11).g); vec4 a=texture2D(map,uvA), b=texture2D(map,uvB); diffuseColor*=mix(a,b,k); }`;
    if (o.foliage) mapCode += `\n#ifdef USE_MAP\n{ vec2 q=vMapUv*1024.0; float l=log2(max(max(length(dFdx(q)),length(dFdy(q))),1.0)); ${o.cards ? '' : 'diffuseColor.a*=1.0+l*0.28;'} }\n#endif\n`;
    if (o.paint) mapCode += `\n{ float l=dot(diffuseColor.rgb,vec3(0.33)); float pm=smoothstep(uPt.x,uPt.y,l); vec3 pc=mix(vec3(dot(vColor.rgb,vec3(0.3,0.59,0.11))),vColor.rgb,0.76)*0.80; float cv=0.0; ${o.cover ? 'vec3 aw=abs(vWN); vec2 cq=aw.x>aw.z?vWP.zy:vWP.xy; cv=smoothstep(0.40,0.52,texture(uNoise,cq*vec2(0.045,0.075)+0.31).r*0.7+texture(uNoise,cq*0.21).g*0.3); pm=max(pm,cv);' : ''} vec3 painted=pc*mix(l/uQ.x,1.0,cv*0.75); diffuseColor.rgb=mix(diffuseColor.rgb*(0.45+0.55*dot(vColor.rgb,vec3(0.33))),painted,pm); }`;
    else if (o.avg) mapCode += `\ndiffuseColor.rgb=diffuseColor.rgb/uQ.x; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(0.3,0.6,0.1)))*vec3(0.97,1.0,1.04),uQ.y);`;
    if (o.macro) mapCode += `\n{ vec3 aw=abs(vWN); vec2 q=aw.y>0.6?vWP.xz:(aw.x>aw.z?vWP.zy:vWP.xy); float n1=texture(uNoise,q*0.031).r, n2=texture(uNoise,q*0.19).g; diffuseColor.rgb*=mix(1.0,0.66+0.44*n1+0.24*n2,uQ.z); }`;
    f = f.replace('#include <map_fragment>', mapCode + '\n' + (o.fs?.map || ''));
    if (o.paint) f = f.replace('#include <color_fragment>', '');
    f = f.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${o.fs?.rough || ''}${o.micro ? `{ // fine wear for surfaces without scanned maps, fixed to the object itself
      vec3 ln=abs(cross(dFdx(vOP),dFdy(vOP))); vec2 q=ln.y>max(ln.x,ln.z)?vOP.xz:(ln.x>ln.z?vOP.zy:vOP.xy); vec2 a=texture(uNoise,q*0.9).rg, b=texture(uNoise,q*7.0+0.4).rg; gMi=a.r*0.35+b.g*0.65; roughnessFactor=clamp(roughnessFactor*mix(1.0,0.55+0.9*gMi,uQ.w),0.03,1.0); }` : ''}`);
    if (o.micro) f = f.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 sp=-vViewPosition, sx=dFdx(sp), sy=dFdy(sp), r1=cross(sy,normal), r2=cross(normal,sx); float dt=dot(sx,r1)*faceDirection, hh=gMi*0.0022*uQ.w; vec3 gr=sign(dt)*(dFdx(hh)*r1+dFdy(hh)*r2); normal=normalize(abs(dt)*normal-gr); }`);
    f = f.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', `getDirectionalLightInfo( directionalLight, directLight ); { vec3 gn=normalize(vWN); ${o.foliage ? 'gn=uSun;' : 'if(!gl_FrontFacing) gn=-gn;'} gSh=sunShadow(vWP,gn); } directLight.color*=gSh; ${o.foliage ? `{ float tr=pow(clamp(dot(geometryViewDir,-directLight.direction)*0.5+0.5,0.0,1.0),2.0)*0.55+0.16; reflectedLight.directDiffuse+=directLight.color*diffuseColor.rgb*vec3(0.95,1.05,0.55)*tr*0.22; }` : ''}`));
    f = f.replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${o.fs?.end || ''}\ngl_FragColor.rgb=applyHaze(gl_FragColor.rgb,vWP,uCam);${o.mask ? 'gl_FragColor.a=uMaskA;' : ''}${LITE ? '' : `
      { vec3 di=reflectedLight.directDiffuse+reflectedLight.directSpecular; float sh=clamp(dot(di,vec3(0.3,0.6,0.1))/max(dot(outgoingLight,vec3(0.3,0.6,0.1)),1e-4),0.0,1.0); float ro=mix(material.roughness,1.0,metalnessFactor);
      #ifdef USE_CLEARCOAT
        ro=material.clearcoatRoughness;
      #endif
      gV=vec4((vCur.xy/vCur.w-vPrv.xy/vPrv.w)*0.5,sh,1.0); gN=vec4(inverseTransformDirection(normalize(normal),viewMatrix)*0.5+0.5,ro); }`}`);
    sh.fragmentShader = f;
  };
  m.customProgramCacheKey = () => key; return m;
}

/** Four sun cascades. Things that cast shadows live in their own scene with plain depth materials. */
export class Shadows {
  constructor(size = LITE ? 1024 : 2048) {
    this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = true; this.r = LITE ? [9, 65, 420] : [4.6, 22, 85, 420]; this.f = 0; this.sl = -1; this.last = this.r.length - 1; this.det = 1;
    this.cam = this.r.map((r, i) => { const c = new THREE.OrthographicCamera(-r, r, r, -r, 0, 1100); if (i && i < this.last) c.layers.enable(2); return c; }); // layer 2: instanced casters too far away to matter for the closest cascade
    this.rt = [...this.r, this.r[this.last]].map((r, i) => { const d = new THREE.DepthTexture(size, size, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; const t = new THREE.WebGLRenderTarget(size, size, { depthTexture: d, format: THREE.RedFormat, generateMipmaps: false }); if (i <= this.last) { U['uSh' + i].value = d; U.uShT.value[i] = (2 * r) / size; } return t; });
    this.back = this.rt.pop(); this.size = size; this.right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), SUN).normalize(); this.up = new THREE.Vector3().crossVectors(SUN, this.right);
    this.solid = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false }); this.solidI = this.solid.clone(); // one per kind of mesh: sharing it made three.js look the shader up again at every change
    this.v = new THREE.Vector3(); this.force = true;
  }
  add(mesh, mat) { const m = mesh.isInstancedMesh ? new THREE.InstancedMesh(mesh.geometry, mat || this.solidI, 1) : new THREE.Mesh(mesh.geometry, mat || this.solid); if (mesh.isInstancedMesh) { m.instanceMatrix = mesh.instanceMatrix; m.count = mesh.count; m.boundingSphere = mesh.boundingSphere; } m.matrixAutoUpdate = false; m.matrix = mesh.matrix; m.frustumCulled = mesh.frustumCulled; this.scene.add(m); return m; }
  /** The widest cascade is drawn an eighth at a time over eight frames and then swapped in, so it never costs a visible hitch. */
  slice() { let n = 0; this.scene.updateMatrixWorld(true); this.scene.matrixWorldAutoUpdate = false; this.scene.traverse((o) => { if (o.isMesh && o.layers.mask & 1) o.layers.enable(10 + (n++ % 8)); }); this.sliced = true; }
  update(renderer, cam, focus) {
    const fwd = this.v; cam.getWorldDirection(fwd); const old = renderer.getRenderTarget(), ac = renderer.autoClear; renderer.autoClear = true; this.f++;
    for (let i = 0; i <= this.last; i++) {
      const wide = i === this.last && this.sliced, low = this.det < 0.6; if (!this.force) { if (LITE ? (i === 0 && low && this.f % 2) || (i === 1 && this.f % (low ? 8 : 4) !== 1) : (i === 1 && this.f % 2) || (i === 2 && this.f % 4 !== 1)) continue; if (i === this.last) { if (!wide) continue; if (this.sl < 0) { if (this.f % (LITE ? 150 : 90) !== 3) continue; this.sl = 0; } } } else if (i === this.last) this.sl = -1;
      if (i === this.last && this.sl > 0) { const c = this.cam[i], m = c.layers.mask; c.layers.set(10 + this.sl); renderer.autoClear = false; renderer.setRenderTarget(this.back); renderer.render(this.scene, c); renderer.autoClear = true; c.layers.mask = m; if (++this.sl === 8) { this.sl = -1; [this.rt[i], this.back] = [this.back, this.rt[i]]; U['uSh' + i].value = this.rt[i].depthTexture; U.uShM.value[i].multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); } continue; }
      const c = this.cam[i], r = this.r[i], p = (i === 0 ? focus : cam.position).clone(); if (i) { p.addScaledVector(new THREE.Vector3(fwd.x, 0, fwd.z).normalize(), r * 0.72); if (i > 1) p.y -= r * 0.1; }
      const t = (2 * r) / this.size, a = Math.round(p.dot(this.right) / t) * t, b = Math.round(p.dot(this.up) / t) * t, d = Math.round(p.dot(SUN));
      c.position.set(0, 0, 0).addScaledVector(this.right, a).addScaledVector(this.up, b).addScaledVector(SUN, d + 550);
      c.matrix.makeBasis(this.right, this.up, SUN).setPosition(c.position); c.matrixAutoUpdate = false; c.matrixWorld.copy(c.matrix); c.matrixWorldInverse.copy(c.matrix).invert(); c.matrixWorldAutoUpdate = false;
      this.onCascade?.(i, c);
      if (this.sl === 0 && i === this.last) { const m = c.layers.mask; c.layers.set(10); renderer.setRenderTarget(this.back); renderer.clear(); renderer.render(this.scene, c); c.layers.mask = m; this.sl = 1; continue; }
      renderer.setRenderTarget(this.rt[i]); renderer.clear(); renderer.render(this.scene, c); U.uShM.value[i].multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    }
    this.force = false; renderer.setRenderTarget(old); renderer.autoClear = ac;
  }
}
export function makeNoise() { // Tiling value noise in two channels, for macro variation.
  const n = 256, d = new Uint8Array(n * n * 4), grid = (g, s) => { const a = new Float32Array(g * g); let h = s; for (let i = 0; i < a.length; i++) { h = (Math.imul(h, 1664525) + 1013904223) >>> 0; a[i] = h / 4294967296; } return a; };
  const ch = [3, 77].map((seed) => { const o = new Float32Array(n * n); let amp = 0.5; for (let g = 8, k = 0; k < 5; k++, g *= 2, amp *= 0.55) { const G = grid(g, seed + k * 31); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const fx = (x / n) * g, fy = (y / n) * g, ix = fx | 0, iy = fy | 0; let tx = fx - ix, ty = fy - iy; tx *= tx * (3 - 2 * tx); ty *= ty * (3 - 2 * ty); const q = (i, j) => G[((iy + j) % g) * g + ((ix + i) % g)]; o[y * n + x] += amp * ((q(0, 0) * (1 - tx) + q(1, 0) * tx) * (1 - ty) + (q(0, 1) * (1 - tx) + q(1, 1) * tx) * ty); } } return o; });
  for (const o of ch) { let lo = 9, hi = -9; for (const v of o) { lo = Math.min(lo, v); hi = Math.max(hi, v); } for (let i = 0; i < o.length; i++) o[i] = (o[i] - lo) / (hi - lo); }
  for (let i = 0; i < n * n; i++) { d[i * 4] = ch[0][i] * 255; d[i * 4 + 1] = ch[1][i] * 255; d[i * 4 + 2] = ch[0][(i * 7) % (n * n)] * 255; d[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
