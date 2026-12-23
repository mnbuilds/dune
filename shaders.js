// Every custom shader, as strings on window.SH.
window.SH = {
  quad: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  down: `uniform sampler2D src; uniform vec2 px; uniform float first; varying vec2 vUv;
    vec3 t(vec2 o){ vec3 c = min(texture2D(src, vUv + o * px).rgb, vec3(40.0)); return c; }
    void main(){
      vec3 a = t(vec2(-1.0,-1.0)), b = t(vec2(1.0,-1.0)), c = t(vec2(-1.0,1.0)), d = t(vec2(1.0,1.0)), e = t(vec2(0.0));
      if (first > 0.5) { // average by brightness so single hot pixels don't flicker
        float wa = 1.0/(1.0+dot(a,vec3(.3))), wb = 1.0/(1.0+dot(b,vec3(.3))), wc = 1.0/(1.0+dot(c,vec3(.3))), wd = 1.0/(1.0+dot(d,vec3(.3))), we = 2.0/(1.0+dot(e,vec3(.3)));
        gl_FragColor = vec4((a*wa+b*wb+c*wc+d*wd+e*we)/(wa+wb+wc+wd+we), 1.0);
      } else gl_FragColor = vec4((a+b+c+d)*0.1875 + e*0.25, 1.0);
    }`,
  up: `uniform sampler2D src; uniform sampler2D base; uniform vec2 px; uniform float k; varying vec2 vUv;
    void main(){ vec3 s = vec3(0.0); for (int i=-1;i<=1;i++) for (int j=-1;j<=1;j++) { float w = (i==0?2.0:1.0)*(j==0?2.0:1.0); s += texture2D(src, vUv + vec2(float(i),float(j))*px).rgb*w; }
      gl_FragColor = vec4(mix(texture2D(base, vUv).rgb, s/16.0, k), 1.0); }`,
  // sunlight in dusty air, marched through the real shadow map
  vol: `#include <packing>
    uniform sampler2D tDepth; uniform sampler2D shadow; uniform mat4 shadowM; uniform mat4 VP; uniform vec2 dpx; uniform float aspect; uniform mat4 invVP; uniform vec3 eye; uniform vec3 sun; uniform float time, fr, out_; varying vec2 vUv;
    float h(vec2 p){ p += 5.588238*fr; return fract(52.9829189*fract(dot(p, vec2(0.06711056,0.00583715)))); }
    vec3 wp(vec2 u){ u = (floor(u/dpx-0.25)+0.5)*dpx; vec4 w = invVP * vec4(u*2.0-1.0, texture2D(tDepth, u).x*2.0-1.0, 1.0); return w.xyz/w.w; }
    float ao(vec3 p, float j){
      vec3 r = wp(vUv+vec2(dpx.x,0.0))-p, l = p-wp(vUv-vec2(dpx.x,0.0)), t = wp(vUv+vec2(0.0,dpx.y))-p, b = p-wp(vUv-vec2(0.0,dpx.y));
      vec3 n = normalize(cross(dot(r,r)<dot(l,l)?r:l, dot(t,t)<dot(b,b)?t:b)); float D = distance(p,eye), R = clamp(D*0.16,0.02,0.14); if (D > 14.0) return 1.0;
      float s = 0.0, a = j*6.2832, rad = R/D*0.75; for (int i=0;i<12;i++) { float f = 0.12+0.88*(float(i)+0.5)/12.0; a += 2.39996; vec2 o = vec2(cos(a)/aspect, sin(a))*rad*f; vec3 v = wp(vUv+o)-p; float d2 = dot(v,v); s += max(dot(v,n)/sqrt(d2+1e-6)-0.24-0.035*D-0.20*smoothstep(2.4,0.8,D)-0.20*smoothstep(1.3,0.75,D),0.0)*smoothstep(R*R*2.2,0.0,d2); }
      return clamp(1.0-s*0.17,0.0,1.0); }
    void main(){
      vec4 w = invVP * vec4(vUv*2.0-1.0, texture2D(tDepth, vUv).x*2.0-1.0, 1.0); vec3 p = w.xyz/w.w, d = p-eye; float L = length(d); d /= L; L = min(L, 8.5);
      if (d.z < 0.0) L = min(L, (0.0-eye.z)/d.z); // stop at the window wall
      float j = h(gl_FragCoord.xy), s = 0.0; if (out_ > .5) { gl_FragColor = vec4(0.0, ao(p, h(gl_FragCoord.yx+17.0)), 0.0, 1.0); return; }
      for (int i=0;i<18;i++) { float t = L*(float(i)+j)/18.0; vec3 q = eye+d*t; vec4 c = shadowM*vec4(q,1.0); c.xyz /= c.w;
        float lit = step(c.z-0.002, unpackRGBAToDepth(texture2D(shadow, c.xy)));
        float n = 0.72+0.28*sin(q.x*3.1+time*.13+sin(q.y*4.3-time*.1)*1.4)*sin(q.z*2.7-time*.09+q.y*2.0);
        s += lit*n*smoothstep(0.0,0.25,q.z); }
      float mu = dot(d, sun); float ph = 0.40 + 1.2*pow(max(mu,0.0), 5.0) + 0.25*mu*mu;
      gl_FragColor = vec4(s/18.0*L*ph, ao(p, h(gl_FragCoord.yx+17.0)), 0.0, 1.0);
    }`,
  final: `#define toneMapped
    uniform sampler2D tex; uniform sampler2D bloom; uniform sampler2D vol; uniform sampler2D tDepth; uniform vec3 volC; uniform vec2 px; uniform vec2 vpx;
    uniform float dofN, fr; uniform mat4 reproj; uniform float mblur, mnear, hurt; uniform float time, sense, vig, zoom, bloomK, aoK, near, far, focus, dof, night; uniform float eve; uniform float toneMappingExposure; uniform vec3 gT, gL; uniform vec2 gP; varying vec2 vUv;
    float hash(vec2 p){ uvec2 q = uvec2(gl_FragCoord.xy) + floatBitsToUint(p); q = q*1664525u + 1013904223u; q.x += q.y*1664525u; q.y += q.x*1664525u; q ^= q >> 16u; q.x += q.y*1664525u; q.y += q.x*1664525u; q ^= q >> 16u; return float(q.x >> 8)*5.9604645e-8; }
    const mat3 LIN_REC2020 = mat3(vec3(0.6274,0.0691,0.0164), vec3(0.3293,0.9195,0.0880), vec3(0.0433,0.0113,0.8956));
    const mat3 REC2020_LIN = mat3(vec3(1.6605,-0.1246,-0.0182), vec3(-0.5876,1.1329,-0.1006), vec3(-0.0728,-0.0083,1.1187));
    vec3 contrast(vec3 x){ vec3 x2=x*x, x4=x2*x2; return 15.5*x4*x2-40.14*x4*x+31.96*x4-6.868*x2*x+0.4298*x2+0.1191*x-0.00232; }
    vec3 agx(vec3 c){
      const mat3 I = mat3(vec3(0.856627153315983,0.137318972929847,0.11189821299995), vec3(0.0951212405381588,0.761241990602591,0.0767994186031903), vec3(0.0482516061458583,0.101439036467562,0.811302368396859));
      const mat3 O = mat3(vec3(1.1271005818144368,-0.1413297634984383,-0.14132976349843826), vec3(-0.11060664309660323,1.157823702216272,-0.11060664309660294), vec3(-0.016493938717834573,-0.016493938717834257,1.2519364065950405));
      c = LIN_REC2020*c; c = I*c; c = max(c,1e-10); c = clamp((log2(c)+12.47393)/(4.026069+12.47393),0.0,1.0); c = contrast(c);
      float l = dot(c, vec3(0.2126,0.7152,0.0722)); c = pow(max(c,0.0), vec3(1.40)); c = l*0.0 + dot(c,vec3(0.2126,0.7152,0.0722)) + 1.17*(c-dot(c,vec3(0.2126,0.7152,0.0722)));
      c = O*c; c = pow(max(vec3(0.0),c), vec3(2.2)); return clamp(REC2020_LIN*c,0.0,1.0); }
    float lin(float z){ return near*far/(far-z*(far-near)); }
    void main(){
      vec2 c = vUv-0.5; float r2 = dot(c,c); vec2 u = 0.5+c*(1.0-zoom*0.04*(1.0-r2)); vec2 ca = c*r2*(0.0018+zoom*0.02+hurt*0.10);
      vec3 col = vec3(texture2D(tex,u+ca).r, texture2D(tex,u).g, texture2D(tex,u-ca).b);
      float z = lin(texture2D(tDepth,u).x); float coc = dof*clamp(abs(1.0/z-1.0/focus)*0.42-0.12,0.0,1.0);
      if (coc > 0.05) { vec3 s = col; float w = 1.0; float a = hash(vUv*917.0+fr*.173)*6.283; for (int i=0;i<14;i++) { if (float(i) >= dofN) break; float f = sqrt((float(i)+0.5)/dofN); a += 2.39996; vec2 o = vec2(cos(a),sin(a))*f*coc*11.0*px; float zz = lin(texture2D(tDepth,u+o).x); float k = zz < z-0.12 && z > focus ? 0.12 : 1.0; s += min(texture2D(tex,u+o).rgb,vec3(20.0))*k; w += k; } col = s/w; }
      if (zoom > 0.05) { vec3 s = vec3(0.0); for (int i=1;i<=6;i++) s += texture2D(tex, u - c*float(i)*0.013*zoom*r2*4.0).rgb; col = mix(col, s/6.0, clamp(zoom,0.0,1.0)*smoothstep(0.02,0.2,r2)); }
      if (mblur > 0.0) { float dz = texture2D(tDepth,u).x; vec4 q = reproj*vec4(u*2.0-1.0, dz*2.0-1.0, 1.0); vec2 mv = (u-(q.xy/q.w*0.5+0.5))*mblur; float ml = length(mv); mv *= min(1.0, 0.045/max(ml,1e-5)); float keep = smoothstep(mnear, mnear+0.5, z); if (ml*keep > 0.0012) { float j = hash(vUv*731.0+fract(time))-0.5; vec3 s = col; float w = 1.0; for (int i=1;i<=6;i++) { vec2 o = u-mv*keep*((float(i)+j)/6.0-0.5); float zz = lin(texture2D(tDepth,o).x); float k = smoothstep(mnear*0.8, mnear+0.2, zz); s += texture2D(tex,o).rgb*k; w += k; } col = s/w; } }
      vec2 v = vec2(0.0); for (int i=0;i<4;i++) { vec2 o = vec2(i<2?-1.0:1.0, (i==0||i==2)?-1.0:1.0); v += texture2D(vol, u+o*vpx*0.8).rg + texture2D(vol,u+o*vpx*2.0).rg; } v *= 0.125; col *= mix(1.0, v.g, aoK);
      col += v.r*volC; col = mix(col, texture2D(bloom,u).rgb, bloomK);
      col *= toneMappingExposure*mix(mix(vec3(0.815,1.0,1.325), vec3(0.80,1.03,1.50), eve), vec3(0.86,1.0,1.30), night);
      if (sense > 0.0) { float l = dot(col,vec3(0.25,0.6,0.15)); float yb = col.b-(col.r+col.g)*0.5; vec3 cat = vec3(l-yb*0.16, l-yb*0.10, l+yb*0.55)*vec3(0.86,0.95,1.14); cat = pow(max(cat,0.0),vec3(0.85))*0.62; float keep = smoothstep(4.5,8.0,col.r)*step(col.b*3.0,col.r); col = mix(col,cat,sense*(1.0-keep)); }
      col = agx(col*1.0);
      float l = dot(col,vec3(0.299,0.587,0.114)); col = mix(col, col*mix(vec3(0.93,0.99,1.085),vec3(1.012,1.0,0.985),smoothstep(0.03,0.5,l)), 0.9);
      { float l2 = dot(col,vec3(0.299,0.587,0.114)); vec3 k = col*col*(3.0-2.0*col); col = mix(col, k, 0.17*(1.0-night*0.6)); { float w = clamp((col.r-col.b)*1.6, 0.0, 1.0)*clamp((col.r-col.g)*4.0+.35, 0.0, 1.0); col = mix(col, vec3(l2)*vec3(1.02,1.0,.985), w*(max(0.0,.20+.14*eve)+.30*(1.0-.6*max(eve,0.0))*(1.0-.7*night)*(1.0-smoothstep(.02,.45,l2)))*(1.0-night*.2)); } float mx = max(col.r,max(col.g,col.b)), mn = min(col.r,min(col.g,col.b)); float st = mx-mn; col = mix(vec3(l2), col, 1.0+0.16*(1.0-st)-0.10*st); col *= 1.0+(.50-.38*night)*exp(-max(l2,0.0)*15.0); }
      { col = max(col*gT + gL*(1.0-col), 0.0); float gl = dot(col,vec3(0.299,0.587,0.114)); col = max(mix(vec3(gl), col, gP.x), 0.0); col = mix(col, clamp(col,0.0,1.0)*clamp(col,0.0,1.0)*(3.0-2.0*clamp(col,0.0,1.0)), gP.y*.6); }
      col = mix(col, vec3(0.62,0.05,0.02)*(0.3+dot(col,vec3(0.6))), hurt*smoothstep(0.05,0.42,r2)*0.85);
      col *= 1.0-r2*(0.46+0.5*sense)*vig;
      col = mix(12.92*col, 1.055*pow(max(col,0.0),vec3(1.0/2.4))-0.055, step(0.0031308,col));
      gl_FragColor = vec4(col,1.0);
    }`
  // blend each frame into the ones before it: smooth edges, no crawl, no grain
  ,taa: `uniform sampler2D t, h, tDepth; uniform vec2 px, hp, jit; uniform mat4 invVP, VP, PVP; uniform float on; uniform vec4 cA[4]; uniform vec4 hA, wA; uniform vec3 cD, hD, wD; uniform float hY, cY; varying vec2 vUv;
    vec3 E(vec3 c){ return vec3(dot(c,vec3(.25,.5,.25)), dot(c,vec3(.5,0.,-.5)), dot(c,vec3(-.25,.5,-.25))); } vec3 D(vec3 c){ float q = c.x-c.z; return vec3(q+c.y, c.x+c.z, q-c.y); }
    vec3 hist(vec2 u){ vec2 px = hp, sz = 1.0/hp, p = u*sz, c = floor(p-.5)+.5, f = p-c, w0 = f*(-.5+f*(1.-.5*f)), w1 = 1.+f*f*(-2.5+1.5*f), w2 = f*(.5+f*(2.-1.5*f)), w3 = f*f*(-.5+.5*f), w12 = w1+w2, a = (c-1.)*px, b = (c+w2/w12)*px, d = (c+2.)*px;
      vec4 s = vec4(texture2D(h,vec2(b.x,a.y)).rgb,1.)*(w12.x*w0.y)+vec4(texture2D(h,vec2(a.x,b.y)).rgb,1.)*(w0.x*w12.y)+vec4(texture2D(h,b).rgb,1.)*(w12.x*w12.y)+vec4(texture2D(h,vec2(d.x,b.y)).rgb,1.)*(w3.x*w12.y)+vec4(texture2D(h,vec2(b.x,d.y)).rgb,1.)*(w12.x*w3.y); return max(s.rgb/s.a,0.); }
    void main(){
      // each frame lands its samples in slightly different places: put them where they belong on the full-size picture
      vec2 ip = vUv/px, i0 = floor(ip-jit)+.5, uv0 = i0*px; vec3 cs = vec3(0.); float cw = 0.;
      vec3 m = vec3(0.), m2 = vec3(0.); float dz = 1.; vec2 bo = vec2(0.);
      for (int i=-1;i<=1;i++) for (int j=-1;j<=1;j++) { vec2 o = vec2(float(i),float(j)); vec3 q = E(texture2D(t,uv0+o*px).rgb); m += q; m2 += q*q; vec2 dd = i0+o+jit-ip; float wd = exp(-dot(dd,dd)*2.6); cs += q*wd; cw += wd; float z = texture2D(tDepth,uv0+o*px).x; if (z < dz) { dz = z; bo = o; } } vec3 Cc = cs/cw, c = D(Cc); if (on < .5) { gl_FragColor = vec4(max(c,0.),1.); return; } vec2 d0 = (i0+jit-ip)*(px/hp); float conf = mix(1.0, exp(-dot(d0,d0)*.75), step(1.15, px.x/hp.x));
      m /= 9.; vec3 sg = sqrt(max(m2/9.-m*m,0.));
      vec4 w = invVP*vec4((uv0+bo*px)*2.-1., dz*2.-1., 1.); vec3 p = w.xyz/w.w, pp = p; float ob = 0.;
      for (int i=0;i<4;i++) { vec3 q = p-cA[i].xyz; if (cA[i].w > 0. && dot(q,q) < cA[i].w*cA[i].w && p.y > cY) { pp -= cD; ob = 1.; break; } }
      { vec3 q = p-wA.xyz; if (wA.w > 0. && dot(q,q) < wA.w*wA.w) { pp -= wD; ob = 4.; } }
      if (ob < .5 && hA.w > 0.) { vec2 q = p.xz-hA.xz; if (dot(q,q) < .42 && p.y > hA.y+.012 && p.y < hA.y+1.75) { float cs = cos(hY), sn = sin(hY); q = vec2(q.x*cs-q.y*sn, q.x*sn+q.y*cs); pp = vec3(hA.x+q.x, p.y, hA.z+q.y)-hD; ob = 1.; } }
      vec4 a = VP*vec4(p,1.), b = PVP*vec4(pp,1.); vec2 v = (a.xy/a.w-b.xy/b.w)*.5, u = vUv-v; if (u.x < 0. || u.y < 0. || u.x > 1. || u.y > 1. || b.w < 0.) { gl_FragColor = vec4(c,1.); return; }
      float sp = length(v/px); vec3 H = E(hist(u)), k = sg*mix(1.25,.85,clamp(sp*.05,0.,1.))+.002, d = H-m, e = abs(d/k); float mx = max(e.x,max(e.y,e.z)); if (mx > 1.) H = m+d/mx;
      float al = mix(.085,.22,clamp(sp*.045,0.,1.)) + ob*.05; al *= conf; vec3 C = Cc; float wc = al/(1.+C.x), wh = (1.-al)/(1.+H.x); gl_FragColor = vec4(D((C*wc+H*wh)/(wc+wh)),1.);
    }`
  ,aa: `uniform sampler2D t; uniform vec2 px; uniform float time, sharp, night; varying vec2 vUv;
    float L(vec3 c){ return dot(c, vec3(0.299,0.587,0.114)); }
    float hash(vec2 p){ uvec2 q = uvec2(gl_FragCoord.xy) + floatBitsToUint(p); q = q*1664525u + 1013904223u; q.x += q.y*1664525u; q.y += q.x*1664525u; q ^= q >> 16u; q.x += q.y*1664525u; q.y += q.x*1664525u; q ^= q >> 16u; return float(q.x >> 8)*5.9604645e-8; }
    void main(){
      vec3 m = texture2D(t,vUv).rgb; vec3 cn = texture2D(t,vUv+vec2(0.0,px.y)).rgb, cs = texture2D(t,vUv-vec2(0.0,px.y)).rgb, ce = texture2D(t,vUv+vec2(px.x,0.0)).rgb, cw = texture2D(t,vUv-vec2(px.x,0.0)).rgb;
      float M = L(m), n = L(cn), s = L(cs), e = L(ce), w = L(cw), hi = max(M,max(max(n,s),max(e,w))), lo = min(M,min(min(n,s),min(e,w))), r = hi-lo; vec3 c;
      if (r > max(0.045, hi*0.13)) {
        float nw = L(texture2D(t,vUv+vec2(-px.x,px.y)).rgb), ne = L(texture2D(t,vUv+px).rgb), sw = L(texture2D(t,vUv-px).rgb), se = L(texture2D(t,vUv+vec2(px.x,-px.y)).rgb);
        vec2 d = vec2(-((nw+ne)-(sw+se)), ((nw+sw)-(ne+se))); float rd = 1.0/(min(abs(d.x),abs(d.y))+max((nw+ne+sw+se)*0.03,0.008)); d = clamp(d*rd,-8.0,8.0)*px;
        vec3 a = 0.5*(texture2D(t,vUv+d*(1.0/3.0-0.5)).rgb+texture2D(t,vUv+d*(2.0/3.0-0.5)).rgb), b = a*0.5+0.25*(texture2D(t,vUv-d*0.5).rgb+texture2D(t,vUv+d*0.5).rgb); float lb = L(b); c = (lb<lo||lb>hi) ? a : b;
      } else { vec3 bl = (cn+cs+ce+cw)*0.25; c = clamp(m+(m-bl)*sharp, 0.0, 1.0); }
      c += (hash(vUv*vec2(1387.0,911.0)+fract(time)*37.0)-0.5)*(0.011+0.010*night);
      gl_FragColor = vec4(c,1.0);
    }`
};
