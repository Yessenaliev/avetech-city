/* Организм из нанороботов (WebGL2). Копия с лендинга AveTech (avetech-landing/variants/nano2.js); добавлено для вступления
   сайта: испарение (uVanish), покой при сборке надписи (uStill) и свои точки формы (shape: 'custom').
   Каждый робот — объёмная шестигранная пластинка. Всё движение считается на видеокарте:
   рябь по телу, волна превращения, поток между формами, отросток к курсору. */
window.Organism = (() => {
  const TAU = Math.PI * 2, PI = Math.PI;
  const SHAPE_ID = { arch: 0, net: 1, globe: 2, app: 3, racks: 4, growth: 5, school: 6, orbit: 7, tower: 8, word: 9, icon: 10 };
  const ACCENT = { arch: [1, .72, .28], net: [.28, .66, 1], globe: [1, .5, .42], app: [.2, .95, .8], racks: [.5, .62, 1], growth: [1, .48, .24], school: [1, .82, .45], orbit: [.72, .5, 1], tower: [.32, .72, 1], word: [1, .78, .36], icon: [1, .74, .30] };

  /* ---------- формы: точки на поверхности с нормалями. part — номер подвижной детали ---------- */
  let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rr = (a, b) => a + rnd() * (b - a);
  const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l] };
  /* элементы поверхности: {a: площадь, f: () => [x,y,z,nx,ny,nz,part]} */
  const box = (cx, cy, cz, hx, hy, hz, part = 0) => {
    const faces = [[0, 1, hy * hz], [0, -1, hy * hz], [1, 1, hx * hz], [1, -1, hx * hz], [2, 1, hx * hy], [2, -1, hx * hy]];
    const total = faces.reduce((s, f) => s + f[2], 0);
    return { a: total * 4, f: () => { let r = rnd() * total, face = faces[0]; for (const f of faces) { if ((r -= f[2]) <= 0) { face = f; break } } const [ax, sg] = face, h = [hx, hy, hz], p = [rr(-hx, hx), rr(-hy, hy), rr(-hz, hz)], n = [0, 0, 0]; p[ax] = sg * h[ax]; n[ax] = sg; return [p[0] + cx, p[1] + cy, p[2] + cz, n[0], n[1], n[2], part] } };
  };
  const sphere = (cx, cy, cz, r, part = 0, bump = null) => ({ a: 4 * PI * r * r, f: () => { const y = rr(-1, 1), a = rr(0, TAU), s = Math.sqrt(1 - y * y), d = [s * Math.cos(a), y, s * Math.sin(a)], R = bump ? r * bump(d) : r; return [cx + d[0] * R, cy + d[1] * R, cz + d[2] * R, d[0], d[1], d[2], part] } });
  /* тор в плоскости XZ, повёрнутый вокруг X и Z */
  const tilt = (v, tx, tz) => { let [x, y, z] = v; [y, z] = [y * Math.cos(tx) - z * Math.sin(tx), y * Math.sin(tx) + z * Math.cos(tx)]; return [x * Math.cos(tz) - y * Math.sin(tz), x * Math.sin(tz) + y * Math.cos(tz), z] };
  const torus = (R, r, tx, tz, part = 0, cy = 0) => ({ a: 4 * PI * PI * R * r, f: () => { const u = rr(0, TAU), v = rr(0, TAU), n = [Math.cos(v) * Math.cos(u), Math.sin(v), Math.cos(v) * Math.sin(u)], p = tilt([(R + r * Math.cos(v)) * Math.cos(u), r * Math.sin(v), (R + r * Math.cos(v)) * Math.sin(u)], tx, tz), m = tilt(n, tx, tz); return [p[0], p[1] + cy, p[2], m[0], m[1], m[2], part] } });
  /* тело вращения по профилю [[y, радиус], ...] */
  const lathe = (profile, part = 0) => { const segs = []; for (let i = 0; i < profile.length - 1; i++) { const [y0, r0] = profile[i], [y1, r1] = profile[i + 1]; segs.push({ y0, r0, y1, r1, a: PI * (r0 + r1) * Math.hypot(y1 - y0, r1 - r0) }) } const A = segs.reduce((s, q) => s + q.a, 0); return { a: A, f: () => { let x = rnd() * A, q = segs[0]; for (const s of segs) { if ((x -= s.a) <= 0) { q = s; break } } const t = rnd(), y = q.y0 + (q.y1 - q.y0) * t, r = q.r0 + (q.r1 - q.r0) * t, a = rr(0, TAU), dy = q.y1 - q.y0, dr = q.r1 - q.r0, n = norm([Math.cos(a) * dy, -dr, Math.sin(a) * dy]); return [Math.cos(a) * r, y, Math.sin(a) * r, n[0], n[1], n[2], part] } } };
  const stream = (n, part) => ({ a: n, f: () => { const a = rr(0, TAU), r = Math.sqrt(rnd()) * .22; return [Math.cos(a) * r, .66, Math.sin(a) * r, Math.cos(a), 0, Math.sin(a), part] } });

  const SHAPES = {
    arch() {
      const D = .2, parts = [];
      for (let k = 0; k < 13; k++) { const a0 = PI + k * PI / 13 + .012, a1 = PI + (k + 1) * PI / 13 - .012, key = k === 6 ? .07 : 0, R0 = .58, R1 = .92 + key;
        parts.push({ a: (R1 - R0) * (a1 - a0) * (R1 + R0) / 2 * 2 + (a1 - a0) * (R0 + R1) * D * 2, f: () => { const a = rr(a0, a1), w = rnd(); let R, z, n; if (w < .3) { R = rr(R0, R1); z = D; n = [0, 0, 1] } else if (w < .6) { R = rr(R0, R1); z = -D; n = [0, 0, -1] } else if (w < .82) { R = R1; z = rr(-D, D); n = [Math.cos(a), Math.sin(a), 0] } else { R = R0; z = rr(-D, D); n = [-Math.cos(a), -Math.sin(a), 0] } return [Math.cos(a) * R, -.04 + Math.sin(a) * R, z, n[0], n[1], n[2], 0] } }) }
      for (const s of [-1, 1]) { parts.push(box(s * .75, .36, 0, .165, .39, D)); parts.push(box(s * .75, -.03, 0, .2, .035, D + .035)); parts.push(box(s * .75, .77, 0, .21, .04, D + .045)) }
      parts.push(box(0, .86, 0, 1.08, .04, .34), box(0, .95, 0, 1.2, .04, .42));
      return parts;
    },
    net() { /* мозг: два полушария с извилинами */
      const folds = d => 1 + .085 * Math.sin(d[0] * 11 + Math.sin(d[1] * 7) * 2) * Math.sin(d[2] * 9 + Math.sin(d[0] * 6) * 2) + .035 * Math.sin(d[1] * 17 + d[2] * 9);
      const half = s => ({ a: 1, f: () => { let d; do { const y = rr(-1, 1), a = rr(0, TAU), q = Math.sqrt(1 - y * y); d = [q * Math.cos(a), y, q * Math.sin(a)] } while (d[0] * s < -.12); const R = folds(d), low = d[1] > .35 ? .82 : 1; return [s * .055 + d[0] * .68 * R, d[1] * .66 * R * low - .06, d[2] * .86 * R, d[0], d[1], d[2], 0] } });
      return [half(-1), half(1), { a: .14, f: lathe([[.4, .16], [.62, .11], [.86, .07]]).f }];
    },
    globe() { const land = d => 1 + (Math.sin(d[0] * 5.2 + d[1] * 2) + Math.sin(d[2] * 4.4 - d[1] * 3.1) + Math.sin(d[1] * 6.3 + d[0] * 2.7) > .85 ? .075 : 0); return [sphere(0, 0, 0, .74, 0, land), { a: 1.2, f: torus(1.06, .028, .42, .22, 1).f }, { a: .35, f: sphere(1.06, 0, 0, .085, 1).f }] },
    app() { /* телефон с интерфейсом и два окна рядом */
      const frame = (cx, cy, cz, hx, hy, t, part) => [box(cx - hx, cy, cz, t, hy, t, part), box(cx + hx, cy, cz, t, hy, t, part), box(cx, cy - hy, cz, hx, t, t, part), box(cx, cy + hy, cz, hx, t, t, part)];
      const P = [...frame(0, 0, 0, .46, .92, .035, 0), box(0, .79, .01, .13, .024, .012, 1), box(0, -.8, .01, .15, .016, .012, 1),
        box(0, -.5, .02, .34, .15, .018, 2), box(-.18, -.17, .02, .155, .095, .018, 3), box(.18, -.17, .02, .155, .095, .018, 4), box(0, .13, .02, .34, .095, .018, 5), box(0, .44, .02, .34, .12, .018, 6)];
      for (const s of [-1, 1]) P.push(...frame(s * .87, s * .12, -.2, .25, .43, .02, 7), box(s * .87, s * .12 - .24, -.2, .17, .075, .012, 7), box(s * .87, s * .12 + .02, -.2, .17, .09, .012, 7), box(s * .87, s * .12 + .27, -.2, .17, .05, .012, 7));
      return P;
    },
    racks() { const P = []; for (const x of [-.72, 0, .72]) { P.push(box(x, 0, -.14, .29, .98, .13)); for (let r = 0; r < 8; r++) { const y = -.84 + r * .24; P.push(box(x, y, .07, .255, .082, .08)); P.push({ a: .05, f: box(x + .17, y, .165, .055, .022, .012, 1 + (r % 3)).f }) } } return P },
    growth() { /* ракета со струёй */
      const P = [lathe([[-1.02, .002], [-.86, .13], [-.62, .235], [-.3, .285], [.38, .285], [.52, .23]]), lathe([[.52, .15], [.64, .21]]), torus(.292, .026, 0, 0, 0, .3)];
      for (let k = 0; k < 3; k++) { const a = k * TAU / 3 + .3; P.push({ a: .22, f: () => { const t = rnd(), u = rnd(), y = .12 + t * .52, r = .28 + u * (.08 + t * .3), s = rr(-.022, .022); return [Math.cos(a) * r - Math.sin(a) * s, y, Math.sin(a) * r + Math.cos(a) * s, -Math.sin(a) * Math.sign(s), 0, Math.cos(a) * Math.sign(s), 0] } }) }
      P.push(sphere(0, -.3, .285, .1, 1), { a: .55, f: stream(1, 2).f });
      return P;
    },
    school() { /* академическая шапка */
      const diamond = (y, n) => ({ a: 2.3, f: () => { const u = rr(-1, 1), v = rr(-1, 1), x = (u - v) * .56, z = (u + v) * .56; return [x, y, z, 0, n, 0, 0] } });
      const P = [diamond(-.26, -1), diamond(-.17, 1), lathe([[-.17, .5], [.12, .47], [.42, .52]]), sphere(0, -.2, 0, .085, 1)];
      P.push({ a: .12, f: () => { const t = rnd(); return [t * .82 + rr(-.012, .012), -.16 + (t > .72 ? (t - .72) * 1.1 : 0), t * .14 + rr(-.012, .012), 0, 1, 0, 1] } });
      P.push({ a: .28, f: box(.84, .37, .14, .045, .2, .045, 2).f });
      return P;
    },
    orbit() { return [sphere(0, 0, 0, .3, 0, d => 1 + .07 * Math.sin(d[0] * 9) * Math.sin(d[1] * 9) * Math.sin(d[2] * 9)), torus(.7, .03, 1.25, .2, 1), torus(.86, .03, -.55, .75, 2), torus(1.03, .03, .35, -.5, 3), { a: .12, f: sphere(.7, 0, 0, .075, 1).f }, { a: .12, f: sphere(-.86, 0, 0, .075, 2).f }] },
    tower() { /* дом из этажей и башенный кран */
      const P = []; for (let f = 0; f < 6; f++) { const y = .84 - f * .27; P.push(box(.18, y, 0, .58, .028, .4, 0)); if (f < 5) for (const x of [-.34, .01, .35, .69]) for (const z of [-.34, .34]) P.push(box(x, y - .135, z, .028, .11, .028, 0)) }
      P.push(box(-.86, -.05, 0, .045, .96, .045), box(-.86, .9, 0, .2, .05, .2));
      P.push(box(-.22, -1.0, 0, .86, .032, .032, 1), box(-1.22, -1.0, 0, .17, .03, .03, 1), box(-1.3, -.92, 0, .09, .07, .07, 1), box(.28, -.77, 0, .006, .21, .006, 1), box(.28, -.53, 0, .12, .035, .1, 1));
      return P;
    }
  };

  /* любое слово: объёмные буквы */
  function textShape(text, N) {
    const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
    const font = '700 160px Manrope, Arial'; x.font = font; const tw = Math.min(1500, Math.ceil(x.measureText(text).width) + 20);
    c.width = tw; c.height = 220; x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, tw / 2, 112, tw - 10);
    const d = x.getImageData(0, 0, tw, 220).data, on = (i, j) => i >= 0 && j >= 0 && i < tw && j < 220 && d[(j * tw + i) * 4 + 3] > 128;
    const fill = [], edge = []; for (let j = 0; j < 220; j += 2) for (let i = 0; i < tw; i += 2) if (on(i, j)) { fill.push([i, j]); const gx = (on(i + 3, j) ? 1 : 0) - (on(i - 3, j) ? 1 : 0), gy = (on(i, j + 3) ? 1 : 0) - (on(i, j - 3) ? 1 : 0); if (gx || gy) edge.push([i, j, -gx, -gy]) }
    const half = Math.max(1, (tw - 20) / 2), k = 1 / half, D = Math.min(.035, 9 * k);
    const pts = Array.from({ length: N }, () => { if (!fill.length) return [0, 0, 0, 0, 0, 1, 0]; if (rnd() < .78 || !edge.length) { const p = fill[Math.floor(rnd() * fill.length)], f = rnd() < .8 ? 1 : -1; return [(p[0] + rr(-1, 1) - tw / 2) * k, (p[1] + rr(-1, 1) - 112) * k, D * f, 0, 0, f, 0] } const p = edge[Math.floor(rnd() * edge.length)], n = norm([p[2], p[3], 0]); return [(p[0] - tw / 2) * k, (p[1] - 112) * k, rr(-D, D), n[0], n[1], 0, 0] });
    return { pts, area: fill.length * 4 * k * k * 2.4 };
  }

  const cache = new Map();
  function shapePoints(name, text, N) {
    const key = name + '|' + (text || '') + '|' + N; if (cache.has(key)) return cache.get(key);
    seed = 5; let res;
    if (name === 'word') res = textShape(text || 'AVETECH', N);
    else { const parts = SHAPES[name](), A = parts.reduce((s, p) => s + p.a, 0); const pts = []; for (let i = 0; i < N; i++) { let r = (i + .5) / N * A, part = parts[0]; for (const p of parts) { if ((r -= p.a) <= 0) { part = p; break } } pts.push(part.f()) } res = { pts, area: A } }
    /* похожие места разных форм достаются одним и тем же роботам: превращение идёт связными потоками */
    res.pts.sort((a, b) => (Math.round(a[1] * 7) - Math.round(b[1] * 7)) || (Math.atan2(a[2], a[0]) - Math.atan2(b[2], b[0])));
    cache.set(key, res); if (cache.size > 40) cache.delete(cache.keys().next().value);
    return res;
  }

  /* ---------- шейдеры ---------- */
  const VS = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 gP; layout(location=1) in vec3 gN;
  layout(location=2) in vec4 aPA; layout(location=3) in vec4 aNA; layout(location=4) in vec4 aCA;
  layout(location=5) in vec4 aPB; layout(location=6) in vec4 aNB; layout(location=7) in vec4 aCB;
  layout(location=8) in vec4 aSeed;
  uniform vec2 uRes; uniform float uT, uMix, uYaw, uPitch, uExcite, uBeat; uniform vec2 uMouse; uniform vec2 uShift;
  uniform vec3 uPal[11];
  uniform float uStill, uVanish, uDrift; out float vFade;
  uniform vec4 uCap[20]; uniform float uCapR[20]; uniform int uCapN;
  uniform vec2 uAnchor[3]; uniform vec3 uReach, uHot;
  out vec3 vN; out vec3 vAcc; out float vGlow; out float vDepth; out float vSeed;
  mat3 rx(float a){float c=cos(a),s=sin(a);return mat3(1,0,0, 0,c,s, 0,-s,c);}
  mat3 ry(float a){float c=cos(a),s=sin(a);return mat3(c,0,-s, 0,1,0, s,0,c);}
  mat3 rz(float a){float c=cos(a),s=sin(a);return mat3(c,s,0, -s,c,0, 0,0,1);}
  /* подвижные детали каждой формы; возвращает дополнительное свечение */
  float animate(inout vec3 p, inout vec3 n, float part, float shape){
    float glow=0.;
    int s=int(shape+.5), k=int(part+.5);
    if(s==2 && k==1){ mat3 R=rz(.22)*rx(.42)*ry(uT*.55)*rx(-.42)*rz(-.22); p=R*p; n=R*n; glow=.55; }
    if(s==3 && k>=2 && k<=6){ float w=max(0.,sin(uT*1.6-float(k)*.9)); p.z+=w*.09; glow=.12+w*.8; }
    if(s==3 && k==1) glow=.7;
    if(s==3 && k==7){ p.y+=sin(uT*.9+sign(p.x)*1.7)*.06; p.z+=cos(uT*.7+sign(p.x))*.05; glow=.12; }
    if(s==4 && k>0){ glow=step(.15,sin(uT*3.1+p.y*23.+p.x*11.+part*2.))*.95; }
    if(s==5 && k==2){ float f=fract(aSeed.x+uT*.75); p.y=.64+f*.85; p.xz*=(.45+f*1.5); p.x+=sin(uT*7.+aSeed.y*30.)*.035*f; glow=1.15*(1.-f); }
    if(s==5 && k==1) glow=.75;
    if(s==6 && k>0){ float h=clamp(p.x/.9,0.,1.); p.z+=sin(uT*1.8)*.16*h*h; glow=(k==2?.65:.4); }
    if(s==7 && k>0){ float sp=k==1?.8:(k==2?-.55:.4); vec2 t=k==1?vec2(1.25,.2):(k==2?vec2(-.55,.75):vec2(.35,-.5));
      mat3 B=rz(t.y)*rx(t.x), R=B*ry(uT*sp)*transpose(B); mat3 W=rx(sin(uT*.27+float(k))*.22); p=W*(R*p); n=W*(R*n); glow=.3+.45*pow(max(0.,sin(atan(p.z,p.x)*3.+uT*2.)),6.); }
    if(s==7 && k==0) p*=1.+sin(uT*2.1)*.045;
    if(s==9) glow=.2;
    if(s==10) glow=.80+.22*sin(uT*2.1+p.y*5.+p.x*3.);
    if(s==8 && k==1){ vec3 o=vec3(-.86,0.,0.); mat3 R=ry(sin(uT*.42)*.42); p=R*(p-o)+o; n=R*n; glow=.28; }
    if(s==8 && k==0){ float lvl=mod(uT*.45,2.4)-1.2; glow=exp(-pow((p.y+lvl)*9.,2.))*.9; }
    return glow;
  }
  vec3 swirl(vec3 p,float t){ return vec3(sin(p.y*3.7+t)+sin(p.z*5.1-t*1.3), sin(p.z*4.3+t*1.1)+sin(p.x*3.1+t*.7), sin(p.x*4.9-t*.9)+sin(p.y*2.9+t*1.4))*.5; }
  float yawK(float s){ return s>8.5?.12:(abs(s-3.)<.5?.4:1.); }
  void main(){
    vec3 a=aPA.xyz, na=aNA.xyz, b=aPB.xyz, nb=aNB.xyz;
    float shA=aNA.w, shB=aNB.w;
    float ga=animate(a,na,aPA.w,shA), gb=animate(b,nb,aPB.w,shB);
    /* волна превращения идёт по телу снизу вверх */
    float delay=clamp((1.-aPA.y)*.5,0.,1.)*.38+aSeed.x*.1;
    float e=clamp((uMix-delay)/.52,0.,1.); e=e*e*e*(e*(e*6.-15.)+10.);
    float fly=sin(3.14159*e);
    float move=1.-uStill;
    vec3 yawA=ry(uYaw*yawK(shA)*move)*a, yawB=ry(uYaw*yawK(shB)*move)*b;
    vec3 nA=ry(uYaw*yawK(shA)*move)*na, nB=ry(uYaw*yawK(shB)*move)*nb;
    mat3 P=rx(uPitch*move); yawA=P*yawA; yawB=P*yawB; nA=P*nA; nB=P*nB;
    vec3 cell=mix(aCA.xyz,aCB.xyz,e); cell.xy+=mix(vec2(0.,uShift.x),vec2(0.,uShift.y),e);
    vec3 p=mix(yawA,yawB,e); vec3 n=normalize(mix(nA,nB,e)+vec3(1e-4));
    /* поток: в пути тело закручивается спиралью и расправляется обратно */
    vec3 flow=swirl(p*1.35+aSeed.x*.35,uT*1.5);
    mat3 TW=ry(fly*(1.3+.6*mix(aPA.y,aPB.y,e))); p=TW*p; n=TW*n;
    p+=flow*fly*.2; p+=n*fly*.08; p.xz*=1.+fly*.2;
    /* живое тело: рябь, дыхание и мелкое копошение */
    float rip=sin(dot(p,vec3(3.1,5.3,2.2))-uT*2.3)*.5+sin(dot(p,vec3(-4.4,1.7,3.9))+uT*1.7)*.5;
    float calm=mix(shA>8.5?.22:1., shB>8.5?.22:1., e)*(1.-uStill*.85);
    p+=n*(rip*(.016+uExcite*.04))*calm;
    p+=swirl(p*7.+aSeed.yzw*9.,uT*2.4)*(.006+uExcite*.03)*calm;
    /* отдельные разведчики отрываются от тела и возвращаются */
    float scout=step(.976,aSeed.w); float out_=pow(max(0.,sin(uT*.55+aSeed.y*6.283)),3.)*scout;
    p+=(n*.34+swirl(p*2.2+aSeed.xyz*6.,uT*.8)*.26)*out_*calm;
    p*=1.+sin(uT*1.15)*.012*move;
    float persp=3.4/(3.4-p.z);
    vec2 px=cell.xy+p.xy*cell.z*persp;
    /* отросток тянется к курсору */
    vec2 dm=uMouse-px; float reach=cell.z*.62; float pull=exp(-dot(dm,dm)/(reach*reach*.2));
    float finger=pull*pull*(.55+.45*sin(uT*5.+aSeed.x*6.283))*move;
    px+=dm*finger*.62; p.z+=pull*.25;
    /* сам робот: шестигранная пластинка вдоль поверхности */
    vec3 nn=normalize(n+flow*fly*.8+vec3(aSeed.y-.5,aSeed.z-.5,aSeed.w-.5)*(.28*calm+fly*.9));
    vec3 tg=normalize(cross(abs(nn.y)<.95?vec3(0,1,0):vec3(1,0,0),nn)); vec3 bt=cross(nn,tg);
    float spin=aSeed.z*6.283+fly*3.5*(aSeed.y-.5)+uExcite*sin(uT*3.+aSeed.x*20.);
    vec3 t2=tg*cos(spin)+bt*sin(spin), b2=cross(nn,t2);
    mat3 basis=mat3(t2,b2,nn);
    float size=mix(abs(aCA.w),abs(aCB.w),e)*cell.z*persp*(.72+aSeed.y*.6)*(1.+fly*.34);   /* в полёте крупнее: поток виден и на светлом небе */
    /* потоки к возможностям: часть роботов выходит из тела и тянется к точкам рядом с текстом */
    float h=fract(aSeed.y*91.7+aSeed.z*13.31), strand=0., pulse=0., hot=0.;
    if(h<.075){
      int k=gl_InstanceID%3; float r=uReach[k];
      if(r>.001){
        vec2 end=uAnchor[k]; vec2 st=cell.xy+normalize(end-cell.xy+vec2(1e-3))*cell.z*.5;
        float t=fract(aSeed.x*7.31+uT*(.085+aSeed.w*.04));
        vec2 mid=(st+end)*.5+vec2(0.,sin(uT*.8+float(k)*2.1)*24.+(float(k)-1.)*34.);
        vec2 q=mix(mix(st,mid,t),mix(mid,end,t),t);
        vec2 tang=normalize(mix(mid-st,end-mid,t)+vec2(1e-3)), side=vec2(-tang.y,tang.x);
        float bell=sin(3.14159*t); hot=uHot[k];
        q+=side*(sin(t*14.-uT*3.1+float(k)*2.+step(.5,aSeed.z)*3.14159)*(5.+hot*5.)*bell+(aSeed.y-.5)*(4.+hot*7.)*(.3+bell));
        strand=clamp((r*1.2-t)*5.,0.,1.);
        pulse=pow(max(0.,sin(t*10.-uT*5.+float(k))),10.);
        px=mix(px,q,strand);
        size=mix(size,(1.7+aSeed.y*2.2)*(1.+hot*.45+pulse*.6),strand);
        p.z=mix(p.z,.55,strand);
      }
    }
    /* испарение: роботы по очереди отрываются, уносятся вверх и тают; обратным ходом — собираются из пыли */
    float late=fract(aSeed.x*3.17+aSeed.w)*.5+clamp(px.x/uRes.x,0.,1.)*.22;
    float gone=clamp(uVanish*1.72-late,0.,1.); gone*=gone;
    vec2 drift=vec2(sin(aSeed.y*40.+uT*1.7)*1.1,-1.1-aSeed.z*1.9)+swirl(vec3(px*.011,aSeed.w*6.),uT*.7).xy*1.5;
    px+=drift*gone*170.*uDrift; size*=1.-gone*.8; vFade=1.-gone;
    /* формы с отрицательным размером летят за предметом: там, где он их заслоняет, роботов не видно */
    if(mix(step(aCA.w,0.),step(aCB.w,0.),step(.5,e))>.5){
      for(int i=0;i<uCapN;i++){ vec2 a2=uCap[i].xy, ab=uCap[i].zw-a2, ap=px-a2;
        if(length(ap-ab*clamp(dot(ap,ab)/max(dot(ab,ab),1.),0.,1.))<uCapR[i]){ vFade=0.; size=0.; break; } }
    }
    vec3 off=basis*gP*size;
    vec2 s=px+off.xy;
    float depth=(p.z*cell.z*.5+off.z)/2200.;
    gl_Position=vec4(s.x/uRes.x*2.-1., 1.-s.y/uRes.y*2., -depth, 1.);
    vec3 wn=basis*gN; vN=vec3(wn.x,-wn.y,wn.z);
    vAcc=mix(uPal[int(shA+.5)],uPal[int(shB+.5)],e);
    /* свечение: подвижные детали, волны энергии и сам момент превращения */
    float wave=exp(-pow((length(p.xy)-uBeat)*8.,2.));
    float vein=pow(max(0.,sin(p.y*6.5+sin(p.x*5.+uT*.6)*1.8-uT*2.1)),14.);
    float edge=smoothstep(.0,.25,e)*(1.-smoothstep(.45,.95,e));
    vGlow=mix(ga,gb,e)+wave*.5+vein*.55+edge*.42+finger*1.2+out_*.9+step(.987,aSeed.z)*(.5+.5*sin(uT*4.+aSeed.x*30.));
    vGlow=mix(vGlow,.42+pulse*.9+hot*.5,strand);
    vDepth=clamp(p.z*.5+.5,0.,1.); vSeed=aSeed.y;
  }`;
  const FS = `#version 300 es
  precision mediump float;
  in vec3 vN; in vec3 vAcc; in float vGlow; in float vDepth; in float vSeed; in float vFade; out vec4 o;
  uniform float uAlpha;
  void main(){
    vec3 n=normalize(vN), v=vec3(0.,0.,1.);
    vec3 l1=normalize(vec3(-.55,.7,.62)), l2=normalize(vec3(.85,-.15,.38));
    float d1=max(dot(n,l1),0.), s1=pow(max(dot(n,normalize(l1+v)),0.),38.), s2=pow(max(dot(n,normalize(l2+v)),0.),20.);
    float fres=pow(1.-abs(n.z),2.4);
    /* тёмный металл с отражением холодного неба и тёплого света */
    vec3 base=mix(vec3(.075,.095,.16),vec3(.2,.25,.37),vSeed*.55+d1*.5);
    vec3 env=mix(vec3(.05,.07,.15),vec3(.46,.6,.9),smoothstep(-.4,.9,reflect(-v,n).y));
    vec3 c=base+env*.22+vec3(1.,.94,.82)*(d1*.17+s1*.9)+vAcc*(s2*.85+fres*.6);
    c*=.4+vDepth*.78;
    c+=vAcc*vGlow*.95+vec3(1.)*max(vGlow-1.1,0.)*.3;
    float a=uAlpha*vFade; o=vec4(c*a,a);
  }`;

  /* шестигранная пластинка: крышка и боковые грани */
  function botMesh() {
    const v = [], H = .34, ring = k => [Math.cos(k * TAU / 6), Math.sin(k * TAU / 6)];
    const push = (p, n) => v.push(p[0], p[1], p[2], n[0], n[1], n[2]);
    for (let k = 0; k < 6; k++) { const a = ring(k), b = ring(k + 1), m = norm([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, .5]);
      push([0, 0, H + .1], [0, 0, 1]); push([a[0] * .78, a[1] * .78, H], [a[0] * .2, a[1] * .2, 1]); push([b[0] * .78, b[1] * .78, H], [b[0] * .2, b[1] * .2, 1]);
      const q = [[a[0] * .78, a[1] * .78, H], [a[0], a[1], -H], [b[0], b[1], -H], [a[0] * .78, a[1] * .78, H], [b[0], b[1], -H], [b[0] * .78, b[1] * .78, H]]; for (const p of q) push(p, m) }
    return new Float32Array(v);
  }

  const PALETTE = new Float32Array(Object.keys(SHAPE_ID).sort((x, y) => SHAPE_ID[x] - SHAPE_ID[y]).flatMap(k => ACCENT[k]));

  function create(canvas, opts) {
    const reduce = opts.reduce;
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true, powerPreference: 'high-performance' });
    if (!gl) return { resize() { }, step() { }, warm() { }, sampleWord() { cache.clear() }, finish() { }, count: 0, webgl: false };
    const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src.replace(/\n  /g, '\n')); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s };
    const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
    gl.useProgram(pr);
    const U = {}; ['uRes', 'uT', 'uMix', 'uYaw', 'uPitch', 'uExcite', 'uBeat', 'uMouse', 'uShift', 'uPal', 'uAlpha', 'uAnchor', 'uReach', 'uHot', 'uStill', 'uVanish', 'uDrift', 'uCap', 'uCapR', 'uCapN'].forEach(n => U[n] = gl.getUniformLocation(pr, n));
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const attrib = (loc, size, stride, off, div) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off); gl.vertexAttribDivisor(loc, div) };
    const mesh = botMesh(), mb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, mb); gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW); attrib(0, 3, 24, 0, 0); attrib(1, 3, 24, 12, 0);
    const bufA = gl.createBuffer(), bufB = gl.createBuffer(), seedBuf = gl.createBuffer();
    const bind = (buf, first) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); attrib(first, 4, 48, 0, 1); attrib(first + 1, 4, 48, 16, 1); attrib(first + 2, 4, 48, 32, 1) };
    bind(bufA, 2); bind(bufB, 5);
    gl.enable(gl.DEPTH_TEST);
    let N = 0, W = 0, H = 0, dpr = 1, clock = 0;
    const slot = { a: null, b: null };

    function resize(w, h) {
      W = w; H = h; dpr = Math.min(window.devicePixelRatio || 1, 1.5); canvas.width = w * dpr; canvas.height = h * dpr; gl.viewport(0, 0, canvas.width, canvas.height);
      const n = opts.count || (w <= 860 ? 9000 : 22000);
      if (n !== N) { N = n; cache.clear(); let s = 91; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; const data = new Float32Array(N * 4); for (let i = 0; i < data.length; i++) data[i] = r(); gl.bindBuffer(gl.ARRAY_BUFFER, seedBuf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); attrib(8, 4, 16, 0, 1) }
      slot.a = slot.b = null;
    }
    const keyOf = list => list.map(c => `${c.shape}:${c.text || ''}:${c.weight || 1}:${c.fat || 1}`).join(',') + '|' + N;
    const placeOf = list => list.map(c => `${c.cx | 0}:${c.cy | 0}:${c.scale | 0}:${c.back ? 1 : 0}`).join(',');
    function upload(which, list) {
      const key = keyOf(list), place = placeOf(list), old = slot[which];
      if (old && old.key === key && old.place === place) return old;
      let data = old && old.key === key ? old.data : null;
      if (!data) {
        /* роботы делятся между ячейками (по весу, если он задан): так организм разделяется на несколько форм */
        const weights = list.map(c => c.weight || 1), total = weights.reduce((a, b) => a + b, 0), uneven = weights.some(w => w !== weights[0]);
        const owner = new Uint8Array(N), order = new Int32Array(N), count = new Int32Array(list.length);
        for (let i = 0; i < N; i++) {
          let k = i % list.length;
          if (uneven) { let u = (i * .6180339887) % 1 * total; k = 0; while (k < list.length - 1 && u >= weights[k]) u -= weights[k++]; }
          owner[i] = k; order[i] = count[k]++;
        }
        const sets = list.map((c, k) => { const n = Math.max(1, count[k]); return c.shape === 'custom' ? c.make(n) : shapePoints(c.shape, c.text, n); });
        /* размер робота подбирается по площади формы, чтобы тело было сплошным; в буквах роботы мельче */
        const sizes = list.map((c, k) => Math.min(.034, Math.sqrt(sets[k].area / Math.max(1, count[k])) * (c.shape === 'word' || c.shape === 'custom' ? .4 : .62)) * (c.fat || 1));
        data = new Float32Array(N * 12);
        const cells = new Uint8Array(N);
        for (let i = 0; i < N; i++) {
          const k = owner[i], pts = sets[k].pts, p = pts[order[i] % pts.length], o = i * 12;
          data[o] = p[0]; data[o + 1] = p[1]; data[o + 2] = p[2]; data[o + 3] = p[6]; data[o + 4] = p[3]; data[o + 5] = p[4]; data[o + 6] = p[5];
          data[o + 7] = SHAPE_ID[list[k].shape === 'custom' ? list[k].look || 'word' : list[k].shape]; data[o + 11] = sizes[k];
          cells[i] = k;
        }
        data.cells = cells; data.sizes = sizes;
      }
      /* где стоят формы — меняется каждый кадр, поэтому переписываются только эти числа */
      for (let i = 0; i < N; i++) {
        const k = data.cells[i], c = list[k], o = i * 12;
        data[o + 8] = c.cx; data[o + 9] = c.cy; data[o + 10] = c.scale; data[o + 11] = c.back ? -data.sizes[k] : data.sizes[k];
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, which === 'a' ? bufA : bufB); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      return (slot[which] = { key, place, data });
    }

    /* команда в конце страницы: новая форма складывается из прежней сама */
    let finalList = null, finalKey = '', morph = null;
    function step(dt, from, to, mix, env) {
      clock += dt / 60; const T = reduce ? 0 : clock;
      if (to[0].final) {
        const k = to.map(c => c.shape + (c.text || '')).join();
        if (finalKey && k !== finalKey && mix > .98) morph = { from: finalList, t: 0 };
        finalKey = k; finalList = to;
        if (morph) { morph.t = Math.min(1, morph.t + dt / 105); from = morph.from; mix = morph.t; if (morph.t >= 1) morph = null }
      } else morph = null;
      upload('a', from); upload('b', to);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform2f(U.uRes, W, H); gl.uniform1f(U.uT, T); gl.uniform1f(U.uMix, mix);
      gl.uniform1f(U.uYaw, reduce ? .42 : Math.sin(T * .27) * .62 + env.tilt); gl.uniform1f(U.uPitch, reduce ? -.1 : -.1 + Math.sin(T * .19) * .09);
      gl.uniform1f(U.uExcite, reduce ? 0 : env.excite); gl.uniform1f(U.uBeat, reduce ? 9 : (T / 3.2 % 1) * 2.1);
      gl.uniform2f(U.uMouse, env.mx, env.my); gl.uniform2f(U.uShift, from[0].final ? -env.past : 0, to[0].final ? -env.past : 0);
      gl.uniform3fv(U.uPal, PALETTE); gl.uniform1f(U.uAlpha, env.alpha);
      gl.uniform1f(U.uStill, env.still || 0); gl.uniform1f(U.uVanish, env.vanish || 0); gl.uniform1f(U.uDrift, env.drift === undefined ? 1 : env.drift);
      gl.uniform1i(U.uCapN, env.capCount || 0); if (env.capCount) { gl.uniform4fv(U.uCap, env.caps); gl.uniform1fv(U.uCapR, env.capRadius); }
      gl.uniform2fv(U.uAnchor, env.anchors); gl.uniform3fv(U.uReach, env.reach); gl.uniform3fv(U.uHot, env.hot);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.length / 6, N);
    }
    /* заранее рассчитать форму, чтобы при первой прокрутке не было рывка */
    const warm = name => { shapePoints(name, undefined, N) };
    return { resize, step, warm, sampleWord: () => { cache.clear(); slot.a = slot.b = null }, finish: () => { const px = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px) }, get count() { return N }, webgl: true };
  }
  create.accent = ACCENT;
  create.textShape = textShape;
  create.random = { rnd, rr, norm };
  return create;
})();
