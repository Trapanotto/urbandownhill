// The image pipeline: ambient occlusion, contact shadows, screen-space reflections, temporal anti-aliasing,
// per-object motion blur, bloom, auto exposure, filmic tone mapping, lens curve and grading.
import * as THREE from 'three';
import { SUN, ATMOS, U } from './core.js';
import { LITE } from './assets.js';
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
    const view = `uniform vec2 uP; vec3 vp(vec2 t){ float z=lin(textureLod(tD,t,0.0).r); return vec3((t*2.0-1.0)*uP*z,-z); } vec2 toUv(vec3 p){ return p.xy/(uP*-p.z)*0.5+0.5; } float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(0.06711056,0.00583715)))); }`;
    // r: how much sky light reaches the point, g: hard contact shadow towards the sun
    this.ao = pass(`${depthFns} ${view} uniform sampler2D tN; uniform vec2 uR; uniform float uF; uniform mat4 uV; uniform vec3 uSunV;
      void main(){ vec3 p=vp(v); float z=-p.z; if(z>220.0){ gl_FragColor=vec4(1.0,1.0,0.0,1.0); return; } vec3 n=normalize(mat3(uV)*(texture2D(tN,v).xyz*2.0-1.0)); p+=n*(0.002+z*0.0012);
       float rad=clamp(0.75/z/uP.y,0.010,0.11); float j=ign(gl_FragCoord.xy+5.588238*uF); float a0=j*6.2831; float o=0.0;
       for(int i=0;i<10;i++){ float f=(float(i)+0.5)/10.0; float a=a0+float(i)*2.39996; vec2 q=v+vec2(cos(a),sin(a)*uR.x/uR.y)*rad*sqrt(f); vec3 w=vp(q)-p; float L=length(w); float g=max(dot(n,w)/max(L,1e-3)-0.05,0.0); o+=g*smoothstep(2.6,0.4,L); }
       float c=1.0; float nl=dot(n,uSunV); if(z<45.0&&nl>0.0){ float len=0.16+0.022*z, th=0.05+0.016*z; for(int i=0;i<10;i++){ vec3 q=p+uSunV*len*(float(i)+0.3+0.7*j)/10.0; vec2 t=toUv(q); if(t.x<0.0||t.x>1.0||t.y<0.0||t.y>1.0) break; float d=-q.z-lin(textureLod(tD,t,0.0).r); if(d>0.004+0.0006*z&&d<th){ c=float(i)*0.06; break; } } c=mix(c,1.0,smoothstep(28.0,45.0,z)); }
       gl_FragColor=vec4(clamp(1.0-o/10.0*2.2,0.0,1.0),c,0.0,1.0); }`, { tD: u(), tN: u(), uNF: u(new THREE.Vector2()), uP: u(new THREE.Vector2()), uR: u(new THREE.Vector2()), uF: u(0), uV: u(new THREE.Matrix4()), uSunV: u(new THREE.Vector3()) });
    // reflections of what is on screen, for glass, car paint and other smooth surfaces. a: how sure we are of the hit
    this.ssr = pass(`${depthFns} ${view} uniform sampler2D tC,tN; uniform mat4 uV; uniform float uF;
      void main(){ vec4 nr=texture2D(tN,v); gl_FragColor=vec4(0.0); if(nr.a>0.48) return; vec3 p=vp(v); float z=-p.z; if(z>140.0) return; vec3 n=normalize(mat3(uV)*(nr.xyz*2.0-1.0)), e=normalize(p), r=reflect(e,n); if(r.z>0.35) return; p+=n*(0.01+z*0.002);
       float j=ign(gl_FragCoord.xy+5.588238*uF), st=0.12+0.012*z, t=st*j, pt=0.0; vec3 q; bool hit=false; for(int i=0;i<26;i++){ q=p+r*t; if(q.z>-0.1) return; vec2 s=toUv(q); if(s.x<0.0||s.x>1.0||s.y<0.0||s.y>1.0) return; float sd=lin(textureLod(tD,s,0.0).r), d=-q.z-sd; if(d>0.0){ if(d<max(st*2.2,0.25)&&sd<400.0) hit=true; break; } pt=t; t+=st; st*=1.24; }
       if(!hit) return; float a=pt,b=t; for(int i=0;i<5;i++){ float m=(a+b)*0.5; vec3 s=p+r*m; if(-s.z-lin(textureLod(tD,toUv(s),0.0).r)>0.0) b=m; else a=m; } vec2 s=toUv(p+r*b); vec2 k=smoothstep(vec2(0.0),vec2(0.10),s)*smoothstep(vec2(0.0),vec2(0.10),1.0-s);
       gl_FragColor=vec4(min(texture2D(tC,s).rgb,vec3(12.0)),k.x*k.y*(1.0-smoothstep(0.22,0.48,nr.a))*smoothstep(0.35,0.0,r.z)*(1.0-smoothstep(90.0,140.0,z))); }`, { tC: u(), tD: u(), tN: u(), uNF: u(), uP: u(), uV: u(), uF: u(0) });
    // puts light back together: occlusion only takes away sky light, contact shadows only take away sun light
    this.comp = pass(`${depthFns} ${view} ${ATMOS} uniform sampler2D tC,tA,tV,tN,tR; uniform mat3 uIV; uniform float uSsr;
      void main(){ vec4 c=texture2D(tC,v), g=texture2D(tV,v); vec2 a=texture2D(tA,v).rg; vec3 col=c.rgb; if(g.a>0.4){ float ind=(1.0-g.b)*a.r+g.b*mix(a.r,1.0,0.65)*mix(0.25,1.0,a.g); col*=mix(1.0,ind,1.0);
        if(uSsr>0.5){ vec4 nr=texture2D(tN,v); if(nr.a<0.48){ vec4 h=texture2D(tR,v); vec3 n=normalize(nr.xyz*2.0-1.0), e=normalize(uIV*vp(v)); float f=0.04+0.96*pow(1.0-clamp(-dot(n,e),0.0,1.0),5.0); vec3 r=reflect(e,n); vec3 env=r.y>0.0?skyFogCol(r)*0.5:vec3(0.38); col=max(col+f*h.a*(h.rgb-env),col*0.2); } } }
       gl_FragColor=vec4(min(col,vec3(60.0)),c.a); }`, { tC: u(), tA: u(), tV: u(), tN: u(), tR: u(), tD: u(), uNF: u(), uP: u(), uIV: u(new THREE.Matrix3()), uSsr: u(1), uSun: U.uSun, uSunCol: U.uSunCol });
    const motion = `uniform sampler2D tV; uniform mat4 uInv,uPrev; vec2 motion(vec2 t){ vec4 g=textureLod(tV,t,0.0); if(g.a>0.4) return g.xy; float d=textureLod(tD,t,0.0).r; vec4 h=uInv*vec4(t*2.0-1.0,d*2.0-1.0,1.0); vec4 q=uPrev*vec4(h.xyz/h.w,1.0); return t-(q.xy/q.w*0.5+0.5); }`;
    // temporal anti-aliasing: each frame is shifted by part of a pixel and joined with where everything was before
    this.taa = pass(`${depthFns} ${motion} uniform sampler2D tC,tH; uniform vec2 uR; uniform float uK; 
      vec3 T(vec3 c){ return c/(1.0+dot(c,vec3(0.3,0.6,0.1))*0.5); } vec3 I(vec3 c){ return c/max(1.0-dot(c,vec3(0.3,0.6,0.1))*0.5,0.02); } vec3 Y(vec3 c){ return vec3(dot(c,vec3(0.25,0.5,0.25)),dot(c,vec3(0.5,0.0,-0.5)),dot(c,vec3(-0.25,0.5,-0.25))); } vec3 G(vec3 c){ return vec3(c.x+c.y-c.z,c.x+c.z,c.x-c.y-c.z); }
      vec3 hist(vec2 q){ vec2 s=q*uR, c=floor(s-0.5)+0.5, f=s-c, w0=f*(-0.5+f*(1.0-0.5*f)), w1=1.0+f*f*(-2.5+1.5*f), w2=f*(0.5+f*(2.0-1.5*f)), w3=f*f*(-0.5+0.5*f), w=w1+w2, a=(c-1.0)/uR, b=(c+w2/w)/uR, d=(c+2.0)/uR; vec4 r=vec4(texture2D(tH,vec2(b.x,a.y)).rgb,1.0)*w.x*w0.y+vec4(texture2D(tH,vec2(a.x,b.y)).rgb,1.0)*w0.x*w.y+vec4(texture2D(tH,b).rgb,1.0)*w.x*w.y+vec4(texture2D(tH,vec2(d.x,b.y)).rgb,1.0)*w3.x*w.y+vec4(texture2D(tH,vec2(b.x,d.y)).rgb,1.0)*w.x*w3.y; return max(r.rgb/r.a,0.0); }
      void main(){ vec2 e=1.0/uR; vec4 c=texture2D(tC,v); vec3 m=vec3(0.0),m2=vec3(0.0),lo=vec3(1e3),hi=vec3(-1e3),cy=Y(T(c.rgb)); float bd=2.0; vec2 bp=v; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 q=v+vec2(x,y)*e; vec3 s=Y(T(textureLod(tC,q,0.0).rgb)); m+=s; m2+=s*s; lo=min(lo,s); hi=max(hi,s); float d=textureLod(tD,q,0.0).r; if(d<bd){ bd=d; bp=q; } }
       m/=9.0; vec3 sg=sqrt(max(m2/9.0-m*m,0.0)); vec2 mo=motion(bp), q=v-mo; if(uK>=1.0||q.x<0.0||q.x>1.0||q.y<0.0||q.y>1.0){ gl_FragColor=c; return; } vec3 h=Y(T(hist(q))); vec3 a=max(m-sg*1.25,lo), b=min(m+sg*1.25,hi), ce=(a+b)*0.5, ex=(b-a)*0.5+1e-4, dv=h-ce, un=abs(dv/ex); float mx=max(un.x,max(un.y,un.z)); if(mx>1.0) h=ce+dv/mx;
       float k=mix(uK,0.22,smoothstep(2.0,60.0,length(mo*uR))); gl_FragColor=vec4(min(I(G(mix(h,cy,k))),vec3(60.0)),c.a); }`, { tC: u(), tH: u(), tV: u(), tD: u(), uNF: u(), uInv: u(), uPrev: u(), uR: u(new THREE.Vector2()), uK: u(0.09) });
    this.blur = pass(`${depthFns} uniform sampler2D tA; uniform vec2 uDir; void main(){ float z=lin(textureLod(tD,v,0.0).r); vec2 s=vec2(0.0); float w=0.0; for(int i=-3;i<=3;i++){ vec2 q=v+uDir*float(i); float zz=lin(textureLod(tD,q,0.0).r); float k=exp(-float(i*i)*0.12)*step(abs(zz-z),0.04*z+0.05); s+=k*texture2D(tA,q).rg; w+=k; } gl_FragColor=vec4(s/max(w,1e-3),0.0,1.0); }`, { tA: u(), tD: u(), uNF: u(), uDir: u(new THREE.Vector2()) });
    // motion blur along the real path of every object; samples from things that do not move that way are left out
    this.mb = pass(`${depthFns} ${motion} uniform sampler2D tC; uniform float uS,uF; uniform vec2 uR;
      void main(){ vec4 c=texture2D(tC,v); vec2 vel=motion(v)*uS*smoothstep(0.2,0.8,c.a); float L=length(vel*uR); vel*=min(1.0,70.0/max(L,1e-3)); L=min(L,70.0); vec3 col=c.rgb; if(L>1.0){ float w=1.0, z=lin(textureLod(tD,v,0.0).r); int N=int(clamp(L*0.7,6.0,22.0)); float j=fract(52.9829189*fract(dot(gl_FragCoord.xy+5.588238*uF,vec2(0.06711056,0.00583715))));
         for(int i=0;i<N;i++){ float t=(float(i)+j)/float(N)-0.5; vec2 p=v+vel*t; vec4 s=textureLod(tC,p,0.0); float zs=lin(textureLod(tD,p,0.0).r), k=smoothstep(0.2,0.8,s.a); if(zs<z*0.92){ float Ls=length(motion(p)*uS*uR); k*=smoothstep(abs(t)*L*0.8,abs(t)*L*1.4+1.0,Ls); } col+=s.rgb*k; w+=k; } col/=w; }
       gl_FragColor=vec4(min(col,vec3(60.0)),1.0); }`, { tC: u(), tV: u(), tD: u(), uNF: u(), uInv: u(), uPrev: u(), uS: u(0.5), uF: u(0), uR: u(new THREE.Vector2()) });
    this.down = pass(`uniform sampler2D tC; uniform vec2 uE; uniform float uT; vec3 g(vec2 o){ vec3 c=texture2D(tC,v+o*uE).rgb; return uT>0.0?c/(1.0+0.12*max(c.r,max(c.g,c.b))):c; } void main(){ vec3 c=g(vec2(0.0))*4.0+g(vec2(1.0,1.0))+g(vec2(-1.0,1.0))+g(vec2(1.0,-1.0))+g(vec2(-1.0,-1.0)); c/=8.0; if(uT>0.0) c*=smoothstep(uT*0.35,uT*1.6,max(c.r,max(c.g,c.b))); gl_FragColor=vec4(c,1.0); }`, { tC: u(), uE: u(new THREE.Vector2()), uT: u(0) });
    this.up = pass(`uniform sampler2D tC,tB; uniform vec2 uE; void main(){ vec3 c=vec3(0.0); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++) c+=texture2D(tC,v+vec2(x,y)*uE).rgb*(x==0?2.0:1.0)*(y==0?2.0:1.0); gl_FragColor=vec4(c/16.0*0.85+texture2D(tB,v).rgb,1.0); }`, { tC: u(), tB: u(), uE: u(new THREE.Vector2()) });
    this.lum = pass(`uniform sampler2D tC; void main(){ float s=0.0,w=0.0; for(int y=0;y<12;y++)for(int x=0;x<16;x++){ vec2 q=(vec2(x,y)+0.5)/vec2(16.0,12.0); float k=exp(-dot((q-vec2(0.5,0.52))*1.7,(q-vec2(0.5,0.52))*1.7)); s+=k*log(max(dot(texture2D(tC,q).rgb,vec3(0.25,0.65,0.1)),1e-3)); w+=k; } gl_FragColor=vec4(exp(s/w)); }`, { tC: u() });
    this.adapt = pass(`uniform sampler2D tC,tP; uniform float uK; void main(){ float l=texture2D(tC,vec2(0.5)).r,p=texture2D(tP,vec2(0.5)).r; gl_FragColor=vec4(uK>=1.0?l:mix(p,l,l>p?1.0-pow(1.0-uK,1.7):uK)); }`, { tC: u(), tP: u(), uK: u(1) });
    this.final = pass(`uniform sampler2D tC,tB,tE; uniform vec2 uR; uniform float uTime,uK,uFlash,uFade,uWarm,uGray,uZoom,uBlood,uSeed,uHurt,uDrip; 

      vec3 tone(vec3 c){ // ACES reference curve, fitted by Stephen Hill
        const mat3 A=mat3(0.59719,0.07600,0.02840,0.35458,0.90834,0.13383,0.04823,0.01566,0.83777), B=mat3(1.60475,-0.10208,-0.00327,-0.53108,1.10813,-0.07276,-0.07367,-0.00605,1.07602); c=A*max(c,0.0); c=(c*(c+0.0245786)-0.000090537)/(c*(0.983729*c+0.4329510)+0.238081); return clamp(B*c,0.0,1.0); }
      vec3 srgb(vec3 c){ return mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1.0/2.4))-0.055,step(0.0031308,c)); }
      vec2 lens(vec2 p){ float r2=dot(p,p); float m=1.0+(1.0+(uR.x*uR.x)/(uR.y*uR.y))*0.0; float asp=uR.x/uR.y; float c2=1.0+asp*asp; float k=uK/c2; return p*(1.0+k*r2)/(1.0+uK)*uZoom; }
      vec3 smp(vec2 p){ float asp=uR.x/uR.y; vec2 q=lens(vec2(p.x*asp,p.y)); q.x/=asp; return texture2D(tC,q*0.5+0.5).rgb; }
      float h1(float n){ return fract(sin(n*91.345+uSeed*7.13)*47453.545); }
      float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f*=f*(3.0-2.0*f); float a=i.x+i.y*57.0; return mix(mix(h1(a),h1(a+1.0),f.x),mix(h1(a+57.0),h1(a+58.0),f.x),f.y); }
      // blood on the lens: big splats from one side, fine spray, and a few runs that creep down. Returns thickness
      float gore(vec2 q){ float t=0.0; float an=h1(1.0)*6.2831; vec2 from=vec2(cos(an),sin(an)*0.7); for(int i=0;i<26;i++){ float k=float(i), a=h1(k+3.0), b=h1(k+40.0), s=h1(k+80.0); if(s>uBlood*1.15) continue; vec2 c=vec2((a*2.0-1.0)*uR.x/uR.y,b*2.0-1.0); c=mix(c,from*(0.55+0.7*b),0.45); float big=i<5?1.0:0.0; float r=mix(0.010+0.030*h1(k+120.0),0.07+0.10*h1(k+120.0),big); vec2 d=q-c; float w=(n2(q*mix(38.0,13.0,big)+k*3.0)-0.5)*r*1.1+(n2(q*mix(80.0,34.0,big)+k)-0.5)*r*0.5; t=max(t,smoothstep(0.0,r*0.55,r-length(d)+w));
         float ln=big*step(0.35,a)*(0.10+0.42*h1(k+160.0))*smoothstep(0.15,1.6,uDrip); if(ln>0.0){ float x=d.x+(n2(vec2(q.y*7.0,k))-0.5)*0.03, y=clamp(-d.y,0.0,ln); float wd=r*0.13*(1.0-0.4*y/ln)+0.012*smoothstep(ln-0.03,ln,y); t=max(t,smoothstep(0.0,0.007,wd-length(vec2(x,-d.y-y)))); } }
         vec2 g=q*26.0, id=floor(g), f=fract(g)-0.5; float h=h1(id.x*7.0+id.y*131.0), hh=h1(h*917.0); float nr=smoothstep(1.3,0.1,length(q-from*0.7)); t=max(t,step(1.0-0.24*uBlood*nr,h)*smoothstep(0.03,-0.03,length(f-vec2(hh-0.5,h1(h*431.0)-0.5)*0.72)-0.03-0.24*hh*hh*hh)); return t; }
      void main(){ vec2 p=v*2.0-1.0; float asp=uR.x/uR.y; vec2 e=2.0/uR; float th=0.0; vec3 bg=vec3(0.0); if(uBlood>0.003){ vec2 q=vec2(p.x*asp,p.y); th=gore(q); if(th>0.001){ float x=gore(q+vec2(0.004,0.0))-th, y=gore(q+vec2(0.0,0.004))-th; bg=normalize(vec3(-x,-y,0.35)); p+=bg.xy*0.05*th; } } vec3 c=smp(p); vec3 n=(smp(p+vec2(e.x,0.0))+smp(p-vec2(e.x,0.0))+smp(p+vec2(0.0,e.y))+smp(p-vec2(0.0,e.y)))*0.25; 
       vec2 q=lens(vec2(p.x*asp,p.y)); q.x/=asp; vec3 bl=texture2D(tB,q*0.5+0.5).rgb; float ev=0.121/clamp(texture2D(tE,vec2(0.5)).r,0.09,1.5); ev=pow(ev,0.84)*1.0;
       vec3 cc=c/(1.0+c*ev), nn=n/(1.0+n*ev);
       cc+=clamp((cc-nn)*0.65,-0.10/ev,0.10/ev); cc=clamp(cc,0.0,0.995/ev); c=cc/(1.0-min(cc*ev,0.98)); c=max(c,0.0);
       c=mix(c,bl*0.21,0.055); c*=ev; c*=1.0-0.20*pow(length(p)*0.72,3.0);
       c=srgb(tone(c*2.15)); float l=dot(c,vec3(0.299,0.587,0.114)); c=mix(vec3(l),c,1.06); c*=mix(vec3(1.0),vec3(1.012,1.0,0.985),0.6);
       float g=fract(sin(dot(gl_FragCoord.xy+fract(uTime)*91.7,vec2(12.9898,78.233)))*43758.5453)-0.5; c+=g*0.018*(1.0-l); c=mix(c,vec3(dot(c,vec3(0.333)))*0.8,uGray); { float vg=smoothstep(0.35,1.5,length(v*2.0-1.0)); c=mix(c,c*vec3(1.0,0.12,0.09)+vec3(0.05,0.0,0.0),uHurt*(0.05+0.55*vg)); } if(th>0.001){ float k=smoothstep(0.0,0.35,th)*clamp(uBlood*3.0,0.0,1.0); vec3 bc=mix(c*vec3(0.62,0.03,0.025)+vec3(0.055,0.0,0.0),vec3(0.17,0.004,0.006)*(0.6+0.8*l),smoothstep(0.25,1.0,th)); bc+=vec3(0.55,0.42,0.40)*pow(max(dot(bg,normalize(vec3(-0.45,0.65,0.62))),0.0),40.0)*0.55; c=mix(c,bc,k*0.95); } c=mix(c,vec3(1.0),uFlash); c*=1.0-uFade; gl_FragColor=vec4(c,1.0); }`, { tC: u(), tB: u(), tE: u(), uR: u(new THREE.Vector2()), uTime: u(0), uK: u(LENS), uFlash: u(0), uFade: u(0), uWarm: u(0), uGray: u(0), uZoom: u(1), uBlood: u(0), uSeed: u(0), uHurt: u(0), uDrip: u(0) });
    this.e = [0, 1].map(() => RT(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, })); this.l = RT(1, 1);
  }
  /** level 0 Light: straight to bloom and tone curve with hardware anti-aliasing. 1 Fast: no reflections. 2, 3: everything. */
  resize(w, h, ss = 1.12, level = 3, low = false) {
    this.level = level;
    for (const k of ['main', 'a0', 'a1', 'm', 'k', 's', 'h0', 'h1']) { this[k]?.depthTexture?.dispose(); this[k]?.dispose(); } this.b?.forEach((t) => t.dispose());
    const mx = Math.min(1, Math.sqrt(3.7e6 / (w * h * ss * ss))); ss *= mx; const W = Math.round(w * ss), H = Math.round(h * ss), W2 = W >> 1, H2 = H >> 1; this.W = W; this.H = H; this.w = w; this.h = h;
    if (level === 0) { const slim = LITE && this.r.extensions.has('EXT_color_buffer_float') ? { format: THREE.RGBFormat, type: THREE.UnsignedInt101111Type } : {}; this.main = RT(W, H, { depthBuffer: true, samples: low ? 2 : 4, ...slim }); } else { const d = new THREE.DepthTexture(W, H, THREE.UnsignedIntType); this.main = RT(W, H, { depthBuffer: true, depthTexture: d, count: 3, minFilter: THREE.LinearFilter }); { const n = this.main.textures[2]; n.type = THREE.UnsignedByteType; for (const q of [this.main.textures[1], n]) q.minFilter = q.magFilter = THREE.NearestFilter; } this.k = RT(W, H); this.h0 = RT(W, H); this.h1 = RT(W, H); this.s = RT(W2, H2);
    this.a0 = RT(W2, H2, { type: THREE.UnsignedByteType }); this.a1 = RT(W2, H2, { type: THREE.UnsignedByteType }); this.m = RT(W, H); }
    this.b = []; let x = Math.max(2, W2 >> 1), y = Math.max(2, H2 >> 1); for (let i = 0; i < (LITE ? 3 : 5); i++) { this.b.push(RT(x, y)); x = Math.max(2, x >> 1); y = Math.max(2, y >> 1); }
    this.b2 = this.b.slice(0, -1).map((t) => RT(t.width, t.height)); this.first = true;
  }
  /** Hands every shader of the pipeline to the graphics driver ahead of time. */
  compile() { const s = new THREE.Scene(), all = [this.ao, this.blur, this.ssr, this.comp, this.taa, this.mb]; for (const m of [this.down, this.up, this.lum, this.adapt, this.final, ...(this.level ? all : [])]) { const q = new THREE.Mesh(this.quad.geometry, m); q.frustumCulled = false; s.add(q); } this.r.setRenderTarget(this.b[0]); this.r.compile(s, this.cam); this.r.setRenderTarget(null); }
  run(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam); }
  render(scene, cam, dt, opt = {}) {
    const r = this.r, cut = this.first || opt.cut, pe = cam.projectionMatrix.elements; this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); if (cut) this.pPrev.copy(this.vp); U.uVP.value.copy(this.vp); U.uPVP.value.copy(this.pPrev);
    const F = (this.f = ((this.f || 0) + 1) % 64), hal = (i, b) => { let f = 1, o = 0; while (i > 0) { f /= b; o += f * (i % b); i = Math.floor(i / b); } return o - 0.5; }, jx = pe[8], jy = pe[9]; if (this.level) { pe[8] += (2 * hal((F % 16) + 1, 2)) / this.W; pe[9] += (2 * hal((F % 16) + 1, 3)) / this.H; }
    r.setRenderTarget(this.main); r.clear(); r.render(scene, cam); pe[8] = jx; pe[9] = jy; this.draws = r.info.render.calls; this.tris = r.info.render.triangles;
    const set = (m, o) => { for (const q in o) m.uniforms[q].value = o[q]; }; let img = this.main; if (this.level) { img = this.m;
    const nf = new THREE.Vector2(cam.near, cam.far), P = new THREE.Vector2(1 / pe[0], 1 / pe[5]), D = this.main.depthTexture, [C, MV, N] = this.main.textures, inv = this.vp.clone().invert(), V = cam.matrixWorldInverse;
    set(this.ao, { tD: D, tN: N, uNF: nf, uP: P, uR: new THREE.Vector2(this.W / 2, this.H / 2), uF: F % 16, uV: V, uSunV: SUN.clone().transformDirection(V) }); this.run(this.ao, this.a0);
    set(this.blur, { tD: D, uNF: nf, tA: this.a0.texture, uDir: new THREE.Vector2(2 / this.W, 0) }); this.run(this.blur, this.a1); set(this.blur, { tA: this.a1.texture, uDir: new THREE.Vector2(0, 2 / this.H) }); this.run(this.blur, this.a0);
    const ssr = this.level > 1; if (ssr) { set(this.ssr, { tC: C, tD: D, tN: N, uNF: nf, uP: P, uV: V, uF: F % 16 }); this.run(this.ssr, this.s); }
    set(this.comp, { tC: C, tA: this.a0.texture, tV: MV, tN: N, tR: this.s.texture, tD: D, uNF: nf, uP: P, uIV: new THREE.Matrix3().setFromMatrix4(cam.matrixWorld), uSsr: ssr ? 1 : 0 }); this.run(this.comp, this.k);
    const size = new THREE.Vector2(this.W, this.H); set(this.taa, { tC: this.k.texture, tH: this.h1.texture, tV: MV, tD: D, uNF: nf, uInv: inv, uPrev: this.pPrev, uR: size, uK: cut ? 1 : 0.09 }); this.run(this.taa, this.h0);
    set(this.mb, { tC: this.h0.texture, tV: MV, tD: D, uNF: nf, uInv: inv, uPrev: this.pPrev, uS: opt.blur ?? Math.min(1.2, (1 / 60 / Math.max(dt, 1 / 240)) * 0.55), uF: F % 16, uR: size }); this.run(this.mb, this.m); [this.h0, this.h1] = [this.h1, this.h0]; }
    this.pPrev.copy(this.vp);
    const d = this.down.uniforms; let src = img; for (let i = 0; i < this.b.length; i++) { d.tC.value = src.texture; d.uE.value.set(0.75 / this.b[i].width, 0.75 / this.b[i].height); d.uT.value = i === 0 ? 1.0 : 0; this.run(this.down, this.b[i]); src = this.b[i]; }
    this.lum.uniforms.tC.value = this.b[0].texture; this.run(this.lum, this.l); const ad = this.adapt.uniforms; ad.tC.value = this.l.texture; ad.tP.value = this.e[0].texture; ad.uK.value = this.first || opt.cut ? 1 : 1 - Math.exp(-dt * 3.2); this.run(this.adapt, this.e[1]); this.e.reverse();
    const up = this.up.uniforms; let c = this.b[this.b.length - 1]; for (let i = this.b.length - 2; i >= 0; i--) { up.tC.value = c.texture; up.tB.value = this.b[i].texture; up.uE.value.set(1 / c.width, 1 / c.height); this.run(this.up, this.b2[i]); c = this.b2[i]; }
    const f = this.final.uniforms; f.tC.value = img.texture; f.tB.value = c.texture; f.tE.value = this.e[0].texture; f.uR.value.set(this.w, this.h); f.uTime.value = opt.time || 0; f.uFlash.value = opt.flash || 0; f.uFade.value = opt.fade || 0; f.uGray.value = opt.gray || 0; f.uBlood.value = opt.blood || 0; f.uSeed.value = opt.seed || 0; f.uHurt.value = opt.hurt || 0; f.uDrip.value = opt.drip || 0; f.uK.value = opt.lens ?? LENS; this.run(this.final, null); this.first = false;
  }
}
