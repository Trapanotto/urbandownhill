// Distant houses: eight body shapes, and a facade worked out in the shader so that no two houses share a window layout.
import * as THREE from 'three';
import { patch } from './core.js';

/** Unit houses: 1 wide (x), 1 high (y, without the roof) and 1 deep (z). kk: 0 wall, 1 roof, 2 foundation, 3 plain wall. ww: extent of the wall in its own plane. */
export function houseShape(v, plain) {
  const p = [], n = [], k = [], w = [], ix = [];
  const q = (a, b, c, d, nn, kk, e = [0, 1, 0, 1]) => { const i = p.length / 3; p.push(...a, ...b, ...c, ...d); for (let j = 0; j < 4; j++) { n.push(...nn); k.push(kk); w.push(...e); } ix.push(i, i + 1, i + 2, i, i + 2, i + 3); };
  const tri = (a, b, c, nn, kk) => { const i = p.length / 3; p.push(...a, ...b, ...c); for (let j = 0; j < 3; j++) { n.push(...nn); k.push(kk); w.push(0, 1, 0, 1); } ix.push(i, i + 1, i + 2); };
  const walls = (x0, x1, z0, z1, y0, y1, kk = 0) => { q([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], kk, [x0, x1, y0, y1]); q([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], kk, [x0, x1, y0, y1]); q([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], kk, [z0, z1, y0, y1]); q([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], kk, [z0, z1, y0, y1]); };
  const box = (x0, x1, z0, z1, y0, y1, kk, top = 1) => { walls(x0, x1, z0, z1, y0, y1, kk); q([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], top); };
  const gable = (x0, x1, z0, z1, y, h) => { const o = 0.05, m = (z0 + z1) / 2, d = (z1 - z0) / 2, a = Math.atan2(h, d * 0.9), ny = Math.cos(a), nz = Math.sin(a); q([x0 - o, y - 0.02, z1 + o], [x1 + o, y - 0.02, z1 + o], [x1 + o, y + h, m], [x0 - o, y + h, m], [0, ny, nz], 1); q([x1 + o, y - 0.02, z0 - o], [x0 - o, y - 0.02, z0 - o], [x0 - o, y + h, m], [x1 + o, y + h, m], [0, ny, -nz], 1); tri([x1, y, z1], [x1, y, z0], [x1, y + h * 0.97, m], [1, 0, 0], 3); tri([x0, y, z0], [x0, y, z1], [x0, y + h * 0.97, m], [-1, 0, 0], 3); };
  const shed = (x0, x1, z0, z1, y, lo, hi) => { const o = 0.05; q([x0 - o, y + lo, z1 + o], [x1 + o, y + lo, z1 + o], [x1 + o, y + hi, z0 - o], [x0 - o, y + hi, z0 - o], [0, 0.97, 0.2], 1); q([x1, y, z1], [x1, y, z0], [x1, y + hi, z0], [x1, y + lo, z1], [1, 0, 0], 3); q([x0, y, z0], [x0, y, z1], [x0, y + lo, z1], [x0, y + hi, z0], [-1, 0, 0], 3); q([x1, y, z0], [x0, y, z0], [x0, y + hi, z0], [x1, y + hi, z0], [0, 0, -1], 3); };
  walls(-0.5, 0.5, -0.5, 0.5, -1.2, 0, 2);
  if (v === 0) { walls(-0.5, 0.5, -0.5, 0.5, 0, 1); gable(-0.5, 0.5, -0.5, 0.5, 1, 0.28); box(0.2, 0.28, -0.22, -0.12, 1, 1.32, 2, 2); }
  if (v === 1) { walls(-0.5, 0.5, -0.5, 0.5, 0, 1); shed(-0.5, 0.5, -0.5, 0.5, 1, 0.03, 0.2); }
  if (v === 2) { walls(-0.5, 0.5, -0.5, 0.5, 0, 1); const o = 0.54, h = 1.3, r = 0.18; const s = [[-o, 0.98, o], [o, 0.98, o], [o, 0.98, -o], [-o, 0.98, -o]], a = [-r, h, 0], b = [r, h, 0]; q(s[0], s[1], b, a, [0, 0.86, 0.5], 1); q(s[2], s[3], a, b, [0, 0.86, -0.5], 1); tri(s[1], s[2], b, [0.66, 0.75, 0], 1); tri(s[3], s[0], a, [-0.66, 0.75, 0], 1); } // hipped
  if (v === 3) { walls(-0.5, 0.5, -0.5, 0.5, 0, 1); q([-0.5, 0.95, 0.5], [0.5, 0.95, 0.5], [0.5, 0.95, -0.5], [-0.5, 0.95, -0.5], [0, 1, 0], 1); box(-0.36, 0.0, -0.4, -0.05, 0.95, 1.24, 3); box(0.2, 0.36, -0.3, -0.12, 0.95, 1.15, 2, 2); } // flat, stair hut and water tank
  if (v === 4) { walls(-0.5, 0.5, -0.5, 0.05, 0, 1); shed(-0.5, 0.5, -0.5, 0.05, 1, 0.02, 0.16); walls(-0.5, 0.5, 0.05, 0.5, 0, 0.55); shed(-0.5, 0.5, 0.05, 0.5, 0.55, 0.0, 0.1); } // stepped down the slope
  if (v === 5) { walls(-0.5, 0.12, -0.5, 0.5, 0, 1); gable(-0.5, 0.12, -0.5, 0.5, 1, 0.24); walls(0.12, 0.5, -0.5, 0.2, 0, 0.72); shed(0.12, 0.5, -0.5, 0.2, 0.72, 0.02, 0.12); } // L shaped
  if (v === 6) { walls(-0.5, 0.5, -0.5, 0.5, 0, 1); shed(-0.5, 0.5, -0.5, 0.5, 1, 0.02, 0.16); box(-0.42, 0.42, 0.5, 0.68, 0.46, 0.5, 2, 2); if (!plain) for (const x of [-0.42, -0.02, 0.38]) box(x, x + 0.04, 0.64, 0.68, -1, 0.46, 2, 2); box(-0.42, 0.42, 0.66, 0.68, 0.62, 0.65, 2, 2); if (!plain) for (let i = 0; i < 9; i++) box(-0.42 + i * 0.1, -0.405 + i * 0.1, 0.665, 0.675, 0.5, 0.62, 2, 2); q([-0.5, 0.82, 0.74], [0.5, 0.82, 0.74], [0.5, 0.95, 0.5], [-0.5, 0.95, 0.5], [0, 0.87, 0.5], 1); } // balcony on posts
  if (v === 7) { walls(-0.5, 0.5, -0.5, 0.5, 0, 1); gable(-0.5, 0.5, -0.5, 0.5, 1, 0.34); box(-0.16, 0.16, 0.08, 0.36, 1.05, 1.27, 0); } // gable with a dormer
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); G.setAttribute('kk', new THREE.Float32BufferAttribute(k, 1)); G.setAttribute('ww', new THREE.Float32BufferAttribute(w, 4)); G.setIndex(ix); return G;
}

export function houseMaterial() {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.85 });
  patch(mat, { macro: 0.5, vs: { id: 'far2', pars: 'attribute float kk; attribute vec4 ww; attribute vec4 iR; varying float vK; flat varying vec4 vRf; flat varying vec4 vW; varying vec3 vLP; varying vec3 vLN;', normal: '', pos: 'vK=kk; vRf=iR; vLN=normal; { vec3 sc=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)); vLP=position*sc; vW=ww*vec4(vec2(abs(normal.x)>0.5?sc.z:sc.x),vec2(sc.y)); }' },
    fs: { id: 'far2', pars: `varying float vK; flat varying vec4 vRf; flat varying vec4 vW; varying vec3 vLP; varying vec3 vLN; float gGlass=0.0;
      float rib(float x,float p){ float f=fwidth(x)/p; float s=0.5+0.5*sin(x/p*6.2832); return mix(s,0.5,smoothstep(0.25,0.6,f)); }
      float h1(float x){ return fract(sin(x*91.345+3.1)*47453.5453); } float h2(vec2 x){ return fract(sin(dot(x,vec2(12.9898,78.233)))*43758.5453); }
      float bx(vec2 p,vec2 c,vec2 h,vec2 w){ vec2 d=h-abs(p-c); vec2 a=clamp(d/w+0.5,0.0,1.0); return a.x*a.y; }`,
    map: `{ vec3 t=vColor.rgb; float sd=vRf.w, s2=fract(sd*7.7), s3=fract(sd*13.3), s4=fract(sd*29.1), s5=fract(sd*53.9), s6=fract(sd*97.3); vec2 q=vec2(abs(vLN.x)>0.5?vLP.z:vLP.x,vLP.y); vec2 o=vec2(sd*17.0,s2*9.0);
      float n1=texture(uNoise,q*0.045+o).r, n2=texture(uNoise,q*vec2(0.21,0.022)+o).g, n3=texture(uNoise,q*0.31+o).r;
      if(vK>1.5&&vK<2.5) diffuseColor.rgb=vec3(0.26,0.24,0.21)*(0.55+0.7*n3);
      else if(vK>0.5&&vK<1.5){ vec3 c=vRf.rgb; float r=smoothstep(0.50,0.74,n1*0.55+texture(uNoise,vLP.xz*0.17+o).g*0.45+(s3-0.5)*0.3); c=mix(c,vec3(0.17,0.075,0.04)*(0.6+n3),r*0.85); float sheet=floor(vLP.x/0.84), row=floor(vLP.z/2.1); float hs=h2(vec2(sheet+sd*50.0,row)); c*=0.78+0.34*hs; if(hs>0.93) c=mix(c,vec3(0.42,0.43,0.43),0.7); c*=0.66+0.5*rib(vLP.x,0.105); c*=1.0-0.35*smoothstep(0.06,0.0,abs(fract(vLP.z/2.1)-0.02)*2.1)*(1.0-smoothstep(0.02,0.12,fwidth(vLP.z))); diffuseColor.rgb=c*0.55; }
      else {
        float side=dot(vLN,vec3(1.0,0.0,2.0))+sign(vLN.x+vLN.z)*5.0; float W=vW.y-vW.x, H=vW.w-vW.z; vec2 g=vec2(q.x-vW.x,q.y-vW.z);
        float clad=s2<0.30?rib(q.x,0.11):s2<0.62?rib(q.y,0.17):0.5+0.5*(n3-0.5); vec3 w=t*(0.70+0.36*clad);
        if(s2>0.86){ float br=step(0.0,0.5)*rib(q.y,0.09); w=vec3(0.27,0.105,0.06)*(0.65+0.45*n3+0.2*br); } else if(s2>0.78) w=vec3(0.33,0.32,0.30)*(0.75+0.5*n3)*(0.9+0.1*rib(q.y,0.6));
        if(s5<0.30&&H>4.2&&g.y<H*0.5) w=mix(vec3(dot(w,vec3(0.33))),w,0.4)*0.72; // a second colour downstairs
        float pl=s2>=0.62&&s2<=0.78?smoothstep(0.60,0.68,n1*0.5+n3*0.5+(s3-0.5)*0.16):0.0; w=mix(w,vec3(0.30,0.265,0.22)*(0.7+0.6*n3),pl);
        vec3 trim=s3<0.40?vec3(0.62,0.60,0.55):s3<0.58?vec3(0.32,0.16,0.09):s3<0.75?t*0.45+0.02:s3<0.88?vec3(0.05,0.20,0.17):vec3(0.55,0.36,0.10);
        vec2 aa=max(fwidth(q),vec2(1e-3))*1.1; float corner=s4<0.5?1.0-clamp((min(g.x,W-g.x)-0.10)/aa.x+0.5,0.0,1.0):0.0; w=mix(w,trim*0.85,corner);
        if(vK<0.5&&H>1.6&&W>1.6){
          float fh=H/max(1.0,floor(H/2.75+0.35)), pitch=mix(1.9,3.7,s4), nx=max(1.0,floor(W/pitch+0.4)), cw=W/nx; vec2 id=vec2(floor(g.x/cw),floor(g.y/fh)); id=clamp(id,vec2(0.0),vec2(nx-1.0,floor(H/fh+0.01)-1.0)); vec2 c=g-id*vec2(cw,fh); float hk=h2(id+vec2(side*7.0+sd*131.0,s5*77.0)), hk2=fract(hk*17.3), hk3=fract(hk*91.7);
          float bl=(abs(vLN.x)>0.5?0.52:0.16)+(vLN.z<-0.5?0.2:0.0); bool door=id.y<0.5&&vLN.z>0.5&&abs(id.x-floor(s6*nx))<0.5; bool on=hk>bl||door;
          if(on){ vec2 hs=vec2(mix(0.34,0.62,s6)*(hk2>0.86?1.5:1.0),mix(0.42,0.68,s5)); if(s4>0.8) hs=vec2(0.8,0.42); vec2 ce=vec2(cw*0.5+(hk2-0.5)*0.35*s3,1.55); if(door){ hs=vec2(0.46,1.02); ce=vec2(cw*0.5,1.03); } hs.x=min(hs.x,cw*0.42);
            float fr=bx(c,ce,hs+0.10,aa), in1=bx(c,ce,hs,aa); w=mix(w,trim*(0.7+0.4*n3),fr); vec2 l=(c-ce)/hs; vec3 gl;
            if(door) gl=mix(vec3(0.22,0.09,0.05),t.zxy*0.5+0.03,step(0.5,s3))*(0.7+0.3*rib(c.x,0.23)); else { gl=vec3(0.035,0.045,0.055); if(hk3<0.34) gl=mix(gl,vec3(0.40,0.36,0.30)*(0.8+0.2*rib(c.x,0.12)),step(l.x*(hk2>0.5?1.0:-1.0),0.15)*0.8); else if(hk3<0.44) gl=trim*0.6; else gGlass=in1; gl+=vec3(0.05,0.07,0.09)*smoothstep(-0.2,0.6,l.y+l.x*0.4)*step(0.44,hk3); float mu=max(1.0-clamp((abs(c.x-ce.x)-0.025)/aa.x+0.5,0.0,1.0),s6>0.35?1.0-clamp((abs(c.y-ce.y-hs.y*0.3)-0.02)/aa.y+0.5,0.0,1.0):0.0); gl=mix(gl,trim*0.75,mu); }
            gl*=mix(1.0,0.45,smoothstep(0.62,0.95,l.y)); w=mix(w,gl,in1); w*=1.0-0.45*bx(c,vec2(ce.x,ce.y-hs.y-0.17),vec2(hs.x+0.12,0.05),aa);
            if(!door&&s3>0.62&&hk3>0.2){ float sh=bx(vec2(abs(c.x-ce.x),c.y),vec2(hs.x*1.5+0.1,ce.y),vec2(hs.x*0.45,hs.y),aa); w=mix(w,trim.yzx*0.6*(0.75+0.35*rib(c.y,0.12)),sh); } }
        }
        w*=0.62+0.60*n2; w*=mix(0.52,1.0,smoothstep(0.0,1.1,vLP.y+n3*0.5)); w*=1.0-0.35*smoothstep(0.45,0.0,vW.w-q.y)*step(vK,0.5); diffuseColor.rgb=w; }
      diffuseColor.a=1.0; }`, rough: 'roughnessFactor=mix(roughnessFactor,0.12,gGlass);' } });
  const obc = mat.onBeforeCompile; mat.onBeforeCompile = (s, r) => { obc(s, r); s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', ''); };
  return mat;
}
