// The action-camera image pipeline: AO, motion blur, bloom, auto exposure, lens curve and grading.
import * as THREE from 'three';
const VS = `varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.0,1.0); }`;
const pass = (fs, un) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: `varying vec2 v;\n${fs}`, uniforms: un, depthTest: false, depthWrite: false, toneMapped: false });
const RT = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...o });
const u = (value = null) => ({ value });
export const LENS = 0.30; // strength of the barrel curve
export class Post {
  constructor(renderer) {
    this.r = renderer; this.scene = new THREE.Scene(); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad); this.cam = new THREE.Camera(); this.quality = 1; this.first = true;
    this.pPrev = new THREE.Matrix4(); this.vp = new THREE.Matrix4();
    const depthFns = `uniform highp sampler2D tD; uniform vec2 uNF; float lin(float d){ return uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x)); }`;
    this.ao = pass(`${depthFns} uniform vec2 uP; uniform vec2 uR; uniform float uF; 
      vec3 vp(vec2 t){ float z=lin(textureLod(tD,t,0.0).r); return vec3((t*2.0-1.0)*uP*z,-z); }
      void main(){ vec3 p=vp(v); if(-p.z>220.0){ gl_FragColor=vec4(1.0); return; } vec2 e=1.0/uR; vec3 l=p-vp(v-vec2(e.x,0.0)), r=vp(v+vec2(e.x,0.0))-p, d=p-vp(v-vec2(0.0,e.y)), t=vp(v+vec2(0.0,e.y))-p; vec3 dx=abs(l.z)<abs(r.z)?l:r, dy=abs(d.z)<abs(t.z)?d:t; vec3 n=normalize(cross(dx,dy));
       float rad=clamp(1.5/(-p.z)/uP.y*0.5,0.010,0.11); float a0=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))))*6.2831; float o=0.0;
       for(int i=0;i<10;i++){ float f=(float(i)+0.5)/10.0; float a=a0+float(i)*2.39996; vec2 q=v+vec2(cos(a),sin(a)*uR.x/uR.y)*rad*sqrt(f)*vec2(1.0,1.0); vec3 w=vp(q)-p; float L=length(w); float g=max(dot(n,w)/max(L,1e-3)-0.06,0.0); o+=g*smoothstep(2.6,0.4,L); }
       gl_FragColor=vec4(vec3(clamp(1.0-o/10.0*2.2,0.0,1.0)),1.0); }`, { tD: u(), uNF: u(new THREE.Vector2()), uP: u(new THREE.Vector2()), uR: u(new THREE.Vector2()), uF: u(0) });
    this.blur = pass(`${depthFns} uniform sampler2D tA; uniform vec2 uDir; void main(){ float z=lin(textureLod(tD,v,0.0).r); float s=0.0,w=0.0; for(int i=-3;i<=3;i++){ vec2 q=v+uDir*float(i); float zz=lin(textureLod(tD,q,0.0).r); float k=exp(-float(i*i)*0.12)*step(abs(zz-z),0.04*z+0.05); s+=k*texture2D(tA,q).r; w+=k; } gl_FragColor=vec4(vec3(s/max(w,1e-3)),1.0); }`, { tA: u(), tD: u(), uNF: u(), uDir: u(new THREE.Vector2()) });
    this.mb = pass(`${depthFns} uniform sampler2D tC,tA; uniform mat4 uInv,uPrev; uniform float uS; uniform vec2 uR; uniform vec3 uShift;
      void main(){ vec4 c=texture2D(tC,v); float d=textureLod(tD,v,0.0).r; vec4 h=uInv*vec4(v*2.0-1.0,d*2.0-1.0,1.0); vec4 q=uPrev*vec4(h.xyz/h.w,1.0); vec2 pv=q.xy/q.w*0.5+0.5; vec2 vel=q.w>0.0?(v-pv)*uS:vec2(0.0); float m=clamp(c.a,0.0,1.0); vel*=m; float L=length(vel*uR); vel*=min(1.0,70.0/max(L,1e-3)); L=min(L,70.0);
       float ao=texture2D(tA,v).r; vec3 col=c.rgb*mix(ao,1.0,smoothstep(0.7,3.2,dot(c.rgb,vec3(0.3,0.6,0.1)))*0.6); 
       if(L>1.0){  float w=1.0; int N=int(clamp(L,8.0,70.0)); for(int i=0;i<N;i++){ float t=(float(i)+0.5)/float(N)-0.5; vec2 p=v+vel*t; vec4 s=textureLod(tC,p,0.0); float k=smoothstep(0.2,0.8,s.a); float a2=textureLod(tA,p,0.0).r; col+=s.rgb*a2*k; w+=k; } col/=w; }
       gl_FragColor=vec4(min(col,vec3(60.0)),1.0); }`, { tC: u(), tA: u(), tD: u(), uNF: u(), uInv: u(new THREE.Matrix4()), uPrev: u(new THREE.Matrix4()), uS: u(0.5), uR: u(new THREE.Vector2()), uShift: u(new THREE.Vector3()) });
    this.down = pass(`uniform sampler2D tC; uniform vec2 uE; uniform float uT; vec3 g(vec2 o){ vec3 c=texture2D(tC,v+o*uE).rgb; return uT>0.0?c/(1.0+0.12*max(c.r,max(c.g,c.b))):c; } void main(){ vec3 c=g(vec2(0.0))*4.0+g(vec2(1.0,1.0))+g(vec2(-1.0,1.0))+g(vec2(1.0,-1.0))+g(vec2(-1.0,-1.0)); c/=8.0; if(uT>0.0) c*=smoothstep(uT*0.35,uT*1.6,max(c.r,max(c.g,c.b))); gl_FragColor=vec4(c,1.0); }`, { tC: u(), uE: u(new THREE.Vector2()), uT: u(0) });
    this.up = pass(`uniform sampler2D tC,tB; uniform vec2 uE; void main(){ vec3 c=vec3(0.0); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++) c+=texture2D(tC,v+vec2(x,y)*uE).rgb*(x==0?2.0:1.0)*(y==0?2.0:1.0); gl_FragColor=vec4(c/16.0*0.85+texture2D(tB,v).rgb,1.0); }`, { tC: u(), tB: u(), uE: u(new THREE.Vector2()) });
    this.lum = pass(`uniform sampler2D tC; void main(){ float s=0.0,w=0.0; for(int y=0;y<12;y++)for(int x=0;x<16;x++){ vec2 q=(vec2(x,y)+0.5)/vec2(16.0,12.0); float k=exp(-dot((q-vec2(0.5,0.52))*1.7,(q-vec2(0.5,0.52))*1.7)); s+=k*log(max(dot(texture2D(tC,q).rgb,vec3(0.25,0.65,0.1)),1e-3)); w+=k; } gl_FragColor=vec4(exp(s/w)); }`, { tC: u() });
    this.adapt = pass(`uniform sampler2D tC,tP; uniform float uK; void main(){ float l=texture2D(tC,vec2(0.5)).r,p=texture2D(tP,vec2(0.5)).r; gl_FragColor=vec4(uK>=1.0?l:mix(p,l,l>p?1.0-pow(1.0-uK,1.7):uK)); }`, { tC: u(), tP: u(), uK: u(1) });
    this.final = pass(`uniform sampler2D tC,tB,tE; uniform vec2 uR; uniform float uTime,uK,uFlash,uFade,uWarm,uGray,uZoom; 
      vec3 tone(vec3 x){ x=max(x,0.0); vec3 a=x*(2.43*x+0.035), b=x*(2.38*x+0.60)+0.115; return clamp(a/b,0.0,1.0); }
      vec2 lens(vec2 p){ float r2=dot(p,p); float m=1.0+(1.0+(uR.x*uR.x)/(uR.y*uR.y))*0.0; float asp=uR.x/uR.y; float c2=1.0+asp*asp; float k=uK/c2; return p*(1.0+k*r2)/(1.0+uK)*uZoom; }
      vec3 smp(vec2 p){ float asp=uR.x/uR.y; vec2 q=lens(vec2(p.x*asp,p.y)); q.x/=asp; return texture2D(tC,q*0.5+0.5).rgb; }
      void main(){ vec2 p=v*2.0-1.0; float asp=uR.x/uR.y; vec2 e=2.0/uR; vec3 c=smp(p); vec3 n=(smp(p+vec2(e.x,0.0))+smp(p-vec2(e.x,0.0))+smp(p+vec2(0.0,e.y))+smp(p-vec2(0.0,e.y)))*0.25; 
       vec2 q=lens(vec2(p.x*asp,p.y)); q.x/=asp; vec3 bl=texture2D(tB,q*0.5+0.5).rgb; float ev=0.121/clamp(texture2D(tE,vec2(0.5)).r,0.09,1.5); ev=pow(ev,0.84)*1.0;
       vec3 cc=c/(1.0+c*ev), nn=n/(1.0+n*ev);
       { // edge smoothing on tone-mapped values: hard sun against dark bars defeats plain multisampling
         #define TM(q) ((q)/(1.0+(q)*ev))
         #define LU(q) sqrt(dot(q,vec3(0.3,0.59,0.11))*ev)
         float a=LU(TM(smp(p+vec2(-e.x,e.y)))),b=LU(TM(smp(p+e))),g1=LU(TM(smp(p-e))),d=LU(TM(smp(p+vec2(e.x,-e.y)))),m=LU(cc); float lo=min(m,min(min(a,b),min(g1,d))),hi=max(m,max(max(a,b),max(g1,d)));
         if(hi-lo>max(0.04,hi*0.10)){ vec2 dr=vec2(-((a+b)-(g1+d)),((a+g1)-(b+d))); float rd=max((a+b+g1+d)*0.03125,0.0078); dr=clamp(dr/(min(abs(dr.x),abs(dr.y))+rd),-6.0,6.0)*e; vec3 A=0.5*(TM(smp(p-dr*0.1667))+TM(smp(p+dr*0.1667))), B=A*0.5+0.25*(TM(smp(p-dr*0.5))+TM(smp(p+dr*0.5))); float lb=LU(B); cc=(lb<lo||lb>hi)?A:B; } else cc+=(cc-nn)*0.40; } cc=clamp(cc,0.0,0.995/ev); c=cc/(1.0-min(cc*ev,0.98)); c=max(c,0.0);
       c=c+bl*0.05; c*=ev; c*=1.0-0.20*pow(length(p)*0.72,3.0);
       c=tone(c*1.02); c=pow(c,vec3(1.0/2.2)); float l=dot(c,vec3(0.299,0.587,0.114)); c=mix(vec3(l),c,1.16); c=mix(c,c*c*(3.0-2.0*c),0.30); c*=mix(vec3(1.0),vec3(1.012,1.0,0.985),0.6);
       float g=fract(sin(dot(gl_FragCoord.xy+fract(uTime)*91.7,vec2(12.9898,78.233)))*43758.5453)-0.5; c+=g*0.018*(1.0-l); c=mix(c,vec3(dot(c,vec3(0.333)))*0.8,uGray); c=mix(c,vec3(1.0),uFlash); c*=1.0-uFade; gl_FragColor=vec4(c,1.0); }`, { tC: u(), tB: u(), tE: u(), uR: u(new THREE.Vector2()), uTime: u(0), uK: u(LENS), uFlash: u(0), uFade: u(0), uWarm: u(0), uGray: u(0), uZoom: u(1) });
    this.e = [0, 1].map(() => RT(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, type: THREE.FloatType })); this.l = RT(1, 1, { type: THREE.FloatType });
  }
  resize(w, h, ss = 1.12) {
    for (const k of ['main', 'a0', 'a1', 'm']) { this[k]?.depthTexture?.dispose(); this[k]?.dispose(); } this.b?.forEach((t) => t.dispose());
    const W = Math.round(w * ss), H = Math.round(h * ss), W2 = W >> 1, H2 = H >> 1; this.W = W; this.H = H; this.w = w; this.h = h;
    const d = new THREE.DepthTexture(W, H, THREE.UnsignedIntType); this.main = RT(W, H, { depthBuffer: true, depthTexture: d, samples: 4 });
    this.a0 = RT(W2, H2, { type: THREE.UnsignedByteType }); this.a1 = RT(W2, H2, { type: THREE.UnsignedByteType }); this.m = RT(W, H); this.b = []; this.c = []; let x = W2, y = H2; for (let i = 0; i < 6; i++) { this.b.push(RT(x, y)); x = Math.max(2, x >> 1); y = Math.max(2, y >> 1); }
    this.b2 = this.b.slice(0, 5).map((t) => RT(t.width, t.height)); this.first = true;
  }
  run(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam); }
  render(scene, cam, dt, opt = {}) {
    const r = this.r; r.setRenderTarget(this.main); r.clear(); r.render(scene, cam); this.draws = r.info.render.calls; this.tris = r.info.render.triangles;
    const nf = new THREE.Vector2(cam.near, cam.far), P = new THREE.Vector2(1 / cam.projectionMatrix.elements[0], 1 / cam.projectionMatrix.elements[5]), D = this.main.depthTexture;
    const a = this.ao.uniforms; a.tD.value = D; a.uNF.value = nf; a.uP.value = P; a.uR.value.set(this.W / 2, this.H / 2); this.run(this.ao, this.a0);
    const b = this.blur.uniforms; b.tD.value = D; b.uNF.value = nf; b.tA.value = this.a0.texture; b.uDir.value.set(2 / this.W, 0); this.run(this.blur, this.a1); b.tA.value = this.a1.texture; b.uDir.value.set(0, 2 / this.H); this.run(this.blur, this.a0);
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); if (this.first || opt.cut) this.pPrev.copy(this.vp);
    const m = this.mb.uniforms; m.tC.value = this.main.texture; m.tA.value = this.a0.texture; m.tD.value = D; m.uNF.value = nf; m.uInv.value.copy(this.vp).invert(); m.uPrev.value.copy(this.pPrev); m.uS.value = opt.blur ?? Math.min(1.2, (1 / 60 / Math.max(dt, 1 / 240)) * 0.55); m.uR.value.set(this.W, this.H); this.run(this.mb, this.m); this.pPrev.copy(this.vp);
    const d = this.down.uniforms; let src = this.m; for (let i = 0; i < 6; i++) { d.tC.value = src.texture; d.uE.value.set(0.75 / this.b[i].width, 0.75 / this.b[i].height); d.uT.value = i === 0 ? 1.0 : 0; this.run(this.down, this.b[i]); src = this.b[i]; }
    this.lum.uniforms.tC.value = this.m.texture; this.run(this.lum, this.l); const ad = this.adapt.uniforms; ad.tC.value = this.l.texture; ad.tP.value = this.e[0].texture; ad.uK.value = this.first || opt.cut ? 1 : 1 - Math.exp(-dt * 3.2); this.run(this.adapt, this.e[1]); this.e.reverse();
    const up = this.up.uniforms; let c = this.b[5]; for (let i = 4; i >= 0; i--) { up.tC.value = c.texture; up.tB.value = this.b[i].texture; up.uE.value.set(1 / c.width, 1 / c.height); this.run(this.up, this.b2[i]); c = this.b2[i]; }
    const f = this.final.uniforms; f.tC.value = this.m.texture; f.tB.value = c.texture; f.tE.value = this.e[0].texture; f.uR.value.set(this.w, this.h); f.uTime.value = opt.time || 0; f.uFlash.value = opt.flash || 0; f.uFade.value = opt.fade || 0; f.uGray.value = opt.gray || 0; f.uK.value = opt.lens ?? LENS; this.run(this.final, null); this.first = false;
  }
}
