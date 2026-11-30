/* Шейдеры пролога: небо, мраморная и живая рука, монеты, свет, осколки. */
window.SHADERS = (() => {
  const HEAD = '#version 300 es\nprecision highp float;\n';

  const NOISE = `
  float hash(vec3 p){ p = fract(p*.3183099 + vec3(.1,.2,.3)); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float noise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
    return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x), mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
               mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x), mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y), f.z); }
  float fbm(vec3 p){ float v=0., a=.5; for(int i=0;i<4;i++){ v+=a*noise(p); p*=2.07; a*=.5; } return v; }`;

  const LIGHT = `
  uniform sampler2D uEnv;
  uniform vec3 uEye, uKeyDir, uKeyCol, uRimCol, uSkyAmb, uGroundAmb;
  vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
  vec3 env(vec3 r){
    vec2 uv = vec2(atan(r.x, r.z)/6.2831853 + .5, acos(clamp(r.y,-1.,1.))/3.14159265);
    return lin(textureLod(uEnv, uv, 0.).rgb);
  }
  vec3 finish(vec3 c){
    c = (c*(2.51*c+.03)) / (c*(2.43*c+.59)+.14);
    return pow(clamp(c,0.,1.), vec3(1./2.2));
  }
  // polished stone: soft wrap light that reddens at the shadow edge, sharp highlight, reflection at grazing angles
  vec3 stone(vec3 albedo, vec3 N, vec3 V, float ao, float gloss, float shine, vec3 scatter){
    float nl = dot(N, uKeyDir);
    float wrap = clamp((nl + .42) / 1.42, 0., 1.);
    vec3 diffuse = uKeyCol * wrap * wrap * 1.15 + scatter * exp(-pow((nl - .02)*3.4, 2.)) * .22;
    vec3 ambient = mix(uGroundAmb, uSkyAmb, N.y*.5+.5);
    vec3 fill = uSkyAmb * clamp(dot(N, normalize(vec3(-.8,.1,.4))), 0., 1.) * .55;
    vec3 c = albedo * (diffuse*mix(1.,ao,.55) + (ambient + fill)*ao);
    vec3 H = normalize(uKeyDir + V);
    c += uKeyCol * (pow(max(dot(N,H),0.), shine) * gloss + pow(max(dot(N,H),0.), 14.) * gloss * .08) * ao;
    float fr = pow(1. - clamp(dot(N,V),0.,1.), 3.2);
    c += env(reflect(-V,N)) * (.03 + .55*fr) * gloss * ao;
    c += uRimCol * fr * clamp(dot(N, normalize(vec3(.7,.35,-.62)))*1.4 + .12, 0., 1.) * .85 * mix(.4,1.,ao);
    return c;
  }
  vec3 metal(vec3 tint, vec3 N, vec3 V, float ao, float shine){
    vec3 H = normalize(uKeyDir + V);
    float fr = pow(1. - clamp(dot(N,V),0.,1.), 5.);
    vec3 f = mix(tint, vec3(1.), fr);
    vec3 c = env(reflect(-V,N)) * f * 1.35 * mix(.45,1.,ao);
    c += uKeyCol * f * pow(max(dot(N,H),0.), shine) * 2.2;
    c += tint * (uKeyCol * max(dot(N,uKeyDir),0.) * .22 + mix(uGroundAmb,uSkyAmb,N.y*.5+.5) * .30) * ao;
    c += uRimCol * tint * fr * .8;
    return c;
  }`;

  const bgVert = HEAD + `
  out vec2 vUv;
  void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUv = p; gl_Position = vec4(p*2.-1., 0., 1.); }`;

  const bgFrag = HEAD + NOISE + `
  in vec2 vUv; out vec4 o;
  uniform sampler2D uBlur, uSharpTex;
  uniform vec4 uW, uView;
  uniform float uTime, uAspect, uSharp, uCharge;
  uniform vec2 uContact;
  void main(){
    vec2 uv = vUv;
    vec2 c = (uv - .5) * vec2(uAspect, 1.);
    vec3 A = mix(vec3(.978,.958,.912), vec3(.855,.790,.665), smoothstep(.12, 1.05, length(c*vec2(.72,1.))));
    A += vec3(.05,.038,.012) * exp(-dot(c,c)*4.);
    A -= .035 * pow(1. - abs(fbm(vec3(c*2.4 + fbm(vec3(c*3.,1.)), uTime*.012))*2.-1.), 14.);

    vec3 B = mix(vec3(.985,.865,.665), vec3(.895,.885,.862), smoothstep(0., .46, uv.y));
    B = mix(B, vec3(.505,.640,.845), smoothstep(.44, 1.02, uv.y));
    float cloud = smoothstep(.46, .78, fbm(vec3(c.x*2.1 + uTime*.016, uv.y*4.6, uTime*.01)));
    B = mix(B, vec3(1.,.972,.930), cloud * (.72 - .35*smoothstep(.7,1.,uv.y)));

    vec3 C = mix(vec3(.515,.270,.115), vec3(.165,.098,.170), smoothstep(0., .44, uv.y));
    C = mix(C, vec3(.028,.030,.078), smoothstep(.40, 1., uv.y));
    C += vec3(.50,.28,.085) * exp(-length(c*vec2(.62,1.55) + vec2(0.,.62))*2.7);
    C += vec3(.12,.075,.02) * smoothstep(.52,.84, fbm(vec3(c.x*1.8 - uTime*.012, uv.y*5.2, 3.)));
    vec2 cell = floor(gl_FragCoord.xy / 3.);
    float star = step(.9976, hash(vec3(cell, 1.))) * (.55 + .45*sin(uTime*2. + hash(vec3(cell,2.))*40.));
    C += star * smoothstep(.45, .85, uv.y) * .75;

    vec2 img = vec2(uView.x + uv.x*uView.z, uView.y + (1.-uv.y)*uView.w);
    float edge = max(max(-img.x, img.x - 2000.), 0.);
    img.x = img.x < 0. ? -img.x : (img.x > 2000. ? 4000. - img.x : img.x);
    vec2 tc = vec2(img.x, clamp(img.y, 1., 1999.)) / 2000.;
    vec3 D = mix(texture(uBlur, tc).rgb, texture(uSharpTex, tc).rgb, uSharp);
    D = mix(D, vec3(.985,.905,.735), clamp((.40 + .28*smoothstep(.45,0.,uv.y)) * (1.-uSharp) + smoothstep(0.,420.,edge)*.5, 0., 1.));

    vec3 col = A*uW.x + B*uW.y + C*uW.z + D*uW.w;
    vec2 s = c - vec2(uAspect*.36, .62);
    float rays = pow(fbm(vec3(atan(s.y, s.x)*11., uTime*.07, 2.)), 2.6) * exp(-length(s)*.85) * 2.4;
    col += vec3(1.,.89,.62) * rays * (uW.y*.50 + uW.w*.42 + uW.z*.07);
    col += vec3(1.,.92,.72) * exp(-length(s)*3.2) * (uW.y*.45 + uW.w*.3);
    vec2 q = (uv - uContact) * vec2(uAspect, 1.);
    col += vec3(1.,.80,.42) * uCharge * exp(-dot(q,q)*14.) * .75;
    col += (hash(vec3(gl_FragCoord.xy, fract(uTime))) - .5) / 160.;
    o = vec4(col, 1.);
  }`;

  const handVert = HEAD + `
  in vec3 aPos, aNormal; in vec4 aWeight, aInfo;
  uniform mat4 uProj, uView, uModel, uBones[17];
  out vec3 vWorld, vNormal, vRest, vRestNormal; out vec3 vInfo; out float vArm;
  void main(){
    mat4 m;
    if (aInfo.x > -.5) {
      int b = 2 + int(aInfo.x + .5) * 3;
      m = uBones[1]*aWeight.x + uBones[b]*aWeight.y + uBones[b+1]*aWeight.z + uBones[b+2]*aWeight.w;
    } else m = uBones[1]*aWeight.x + uBones[0]*aWeight.y;
    vec4 world = uModel * m * vec4(aPos, 1.);
    vWorld = world.xyz;
    vNormal = mat3(uModel) * mat3(m) * aNormal;
    vRest = aPos; vRestNormal = aNormal;
    vInfo = aInfo.yzw;
    vArm = aInfo.x < -.5 ? 1. : 0.;
    gl_Position = uProj * uView * world;
  }`;

  const handFrag = HEAD + NOISE + LIGHT + `
  in vec3 vWorld, vNormal, vRest, vRestNormal; in vec3 vInfo; in float vArm; out vec4 o;
  uniform float uTime, uAlive, uAlpha, uCharge, uBuild;
  uniform vec3 uTipWorld;

  // one tile of a Greek key, six cells wide and five high
  float meander(vec2 t){
    int rows[5] = int[5](62, 34, 46, 40, 47);
    vec2 g = vec2(fract(t.x)*6., clamp(t.y, 0., .999)*5.);
    int bits = rows[4 - int(g.y)];
    return float((bits >> (5 - int(g.x))) & 1);
  }

  float segment(vec2 p, vec2 a, vec2 b){ vec2 q = p - a, d = b - a; return length(q - d*clamp(dot(q,d)/dot(d,d), 0., 1.)); }
  float palmLines(vec2 p){
    vec2 a[5] = vec2[5](vec2(-.80,.50), vec2(-.52,.54), vec2(-.22,.60), vec2(.08,.69), vec2(.33,.84));
    vec2 b[5] = vec2[5](vec2(.74,.50), vec2(.46,.47), vec2(.14,.38), vec2(-.18,.24), vec2(-.46,.06));
    vec2 c[5] = vec2[5](vec2(.74,.52), vec2(.44,.34), vec2(.24,.08), vec2(.16,-.24), vec2(.20,-.58));
    vec2 d[5] = vec2[5](vec2(-.62,-.72), vec2(-.30,-.80), vec2(.06,-.82), vec2(.40,-.76), vec2(.62,-.68));
    float best = 9.;
    for (int i = 0; i < 4; i++) best = min(best, min(min(segment(p,a[i],a[i+1]), segment(p,b[i],b[i+1])), min(segment(p,c[i],c[i+1]), segment(p,d[i],d[i+1])*1.25)));
    return best;
  }

  void main(){
    vec3 N = normalize(vNormal), V = normalize(uEye - vWorld);
    vec3 p = vRest;
    float ring = vInfo.x, nail = vInfo.y, ao = vInfo.z;
    float fade = smoothstep(-4.18, -2.35, p.y);
    vec3 col;
    if (uAlive < .5) {
      vec3 warp = vec3(fbm(p*1.25), fbm(p*1.25 + 4.1), fbm(p*1.25 + 8.7));
      float broad = pow(1. - abs(noise(p*1.55 + warp*3.1)*2. - 1.), 6.);
      float fine  = pow(1. - abs(noise(p*3.9 + warp*3.6)*2. - 1.), 13.);
      float gold  = pow(1. - abs(noise(p*1.12 + warp*2.2 + 13.)*2. - 1.), 44.);
      vec3 albedo = mix(vec3(.935,.902,.838), vec3(.835,.795,.725), smoothstep(.34,.72, fbm(p*.85 + 2.)));
      albedo = mix(albedo, vec3(.505,.478,.462), broad*.52);
      albedo = mix(albedo, vec3(.610,.520,.405), fine*.40);
      albedo = lin(albedo);
      col = stone(albedo, N, V, ao, .62, 150., vec3(1.,.58,.34));
      col += lin(vec3(.93,.84,.72)) * pow(1. - max(dot(N,V),0.), 2.) * .05;
      // golden veins carry light up the arm
      float pulse = pow(.5 + .5*sin(p.y*2.1 - uTime*1.8 + p.x*.8), 7.);
      col = mix(col, metal(lin(vec3(.96,.74,.36)), N, V, ao, 70.), gold*.85);
      col += lin(vec3(1.,.70,.26)) * gold * (.12 + pulse*1.25 + uCharge*1.6);

      float band = (1. - smoothstep(.010, .015, ring)) * (1. - vArm);                 // одна тонкая золотая нить
      col = mix(col, metal(lin(vec3(.93,.72,.40)), N, V, ao, 120.), band * .85);

      // bracer: bronze cuff with a Greek key around the wrist
      float h = (p.y + 1.66) / .50;
      if (vArm > .5 && h > -.14 && h < 1.14) {
        float angle = atan(p.z*1.4, p.x + .05) / 6.2831853;
        float rim = step(h, .03) + step(.97, h);
        float key = h > .14 && h < .86 ? meander(vec2(angle*13., (h-.14)/.72)) : 0.;
        vec3 bronze = metal(lin(vec3(.62,.43,.24)), N, V, ao, 60.) * .75;
        vec3 bright = metal(lin(vec3(.98,.77,.42)), N, V, ao, 110.);
        vec3 cuff = mix(bronze, bright, max(key, min(rim,1.)));
        cuff += lin(vec3(1.,.72,.3)) * key * (.05 + .35*pow(.5+.5*sin(angle*6.2831853*2. - uTime*1.4), 9.));
        float inside = smoothstep(-.14,-.10,h) * (1. - smoothstep(1.10,1.14,h));
        col = mix(col, cuff, inside);
      }
      col = mix(col, stone(lin(vec3(.955,.930,.885)), N, V, ao, 1.0, 260., vec3(1.,.6,.4)), nail*.65);
    } else {
      float mottle = fbm(p*5.5), pores = noise(p*34.), blotch = fbm(p*2.1 + 7.);
      vec3 albedo = mix(vec3(.668,.474,.372), vec3(.742,.546,.440), mottle);
      albedo = mix(albedo, vec3(.640,.360,.300), smoothstep(.48,.78, blotch) * .42);
      float palmSide = smoothstep(.25, .75, vRestNormal.z) * smoothstep(-1.05, -.7, p.y);
      albedo = mix(albedo, vec3(.745,.470,.410), palmSide * .55);                      // ладонь розовее тыла
      vec2 wobble = vec2(noise(p*7.), noise(p*7. + 3.)) * .045 - .0225;
      float line = (1. - smoothstep(.001, .024, palmLines(p.xy + wobble))) * smoothstep(.45, .75, vRestNormal.z) * step(0., p.z);
      albedo *= 1. - vec3(.075,.115,.115) * line * (.55 + .45*noise(p*5.));
      // warmer fingertips and joints, thin skin creases
      float tip = smoothstep(.34, .0, distance(vWorld, uTipWorld));
      float knuckle = (1. - smoothstep(.02, .17, ring)) * (1. - vArm);
      albedo = mix(albedo, vec3(.755,.405,.345), max(knuckle*.34, tip*.30));
      float crease = (1. - smoothstep(.004,.016, abs(ring - .012 - .012*noise(p*19.)))) * (1. - vArm);
      crease += (1. - smoothstep(.004,.018, abs(ring - .058 - .016*noise(p*15.)))) * (1. - vArm) * .6;
      albedo *= 1. - .17*crease - .055*pores;
      N = normalize(N + (vec3(noise(p*30.), noise(p*30.+5.), noise(p*30.+9.)) - .5) * .13);
      col = stone(lin(albedo), N, V, ao, .13, 34., vec3(1.,.28,.14)*1.35);
      col = mix(col, stone(lin(vec3(.790,.540,.490)), N, V, ao, .55, 120., vec3(1.,.4,.3)), nail*.9);
      col += lin(vec3(1.,.75,.35)) * tip * uCharge * 1.4;
    }
    // нанороботы: рука собирается ячейка за ячейкой от запястья к пальцам (и так же разбирается)
    vec3 grid = p * 15.;
    grid.y += mod(floor(grid.x), 2.) * .5;
    float one = hash(floor(grid));
    float order = clamp((p.y + 3.9) / 6.9, 0., 1.) * .74 + one * .26;
    float built = uBuild * 1.07 - .03;
    if (order > built) discard;
    float fresh = (1. - smoothstep(0., .06, built - order)) * step(uBuild, .999);
    if (uAlive < .5) {                                                   // тонкие швы и бегущие искры между роботами
      vec3 q = abs(fract(grid) - .5);
      float seam = smoothstep(.41, .49, max(q.x, max(q.y, q.z)));
      col *= 1. - seam * .17;
      col += lin(vec3(1.,.74,.30)) * seam * pow(.5 + .5*sin(uTime*2.1 + one*40. + p.y*2.6), 22.) * 1.3;
    }
    col += lin(vec3(1.,.70,.24)) * fresh * 3.2;
    o = vec4(finish(col), fade * uAlpha);
  }`;

  const coinVert = HEAD + `
  in vec3 aPos, aNormal; in vec2 aUv; in float aFace;
  uniform mat4 uProj, uView, uModel;
  out vec3 vWorld, vNormal, vLocal, vTx, vTy; out vec2 vUv; out float vFace;
  void main(){
    vec4 world = uModel * vec4(aPos, 1.);
    vWorld = world.xyz; vNormal = mat3(uModel) * aNormal; vLocal = aPos;
    vTx = normalize(mat3(uModel) * vec3(aFace < 0. ? -1. : 1., 0., 0.));
    vTy = normalize(mat3(uModel) * vec3(0., 1., 0.));
    vUv = aUv; vFace = aFace;
    gl_Position = uProj * uView * world;
  }`;

  const coinFrag = HEAD + NOISE + LIGHT + `
  in vec3 vWorld, vNormal, vLocal, vTx, vTy; in vec2 vUv; in float vFace; out vec4 o;
  uniform sampler2D uAtlas;
  uniform vec2 uCell;
  uniform float uAlpha, uHot, uSeed;
  void main(){
    vec3 N = normalize(vNormal), V = normalize(uEye - vWorld);
    float gold = 1.;
    if (abs(vFace) > .5) {
      vec2 at = (uCell + vec2(vUv.x, 1. - vUv.y)) / 4.;
      float e = 1.6 / 2048.;
      float h = texture(uAtlas, at).r;
      float dx = texture(uAtlas, at + vec2(e,0.)).r - texture(uAtlas, at - vec2(e,0.)).r;
      float dy = texture(uAtlas, at - vec2(0.,e)).r - texture(uAtlas, at + vec2(0.,e)).r;
      N = normalize(N - (vTx*dx + vTy*dy) * 1.9);
      gold = smoothstep(.40, .56, h);
    }
    vec3 q = vLocal*3.2 + uSeed;
    float vein = pow(1. - abs(noise(q + fbm(q*1.3)*2.6)*2. - 1.), 7.);
    vec3 albedo = lin(mix(vec3(.945,.915,.855), vec3(.600,.560,.520), vein*.5));
    vec3 marble = stone(albedo, N, V, 1., .85, 170., vec3(1.,.6,.38));
    vec3 leaf = metal(lin(vec3(1.0,.74,.36)), N, V, 1., 60.);
    vec3 col = mix(marble, leaf, gold);
    col += lin(vec3(1.,.74,.3)) * uHot * (gold*.55 + pow(1.-max(dot(N,V),0.),2.)*.8);
    o = vec4(finish(col), uAlpha);
  }`;

  const pointVert = HEAD + `
  in vec3 aPos; in vec2 aData;
  uniform mat4 uProj, uView, uModel;
  uniform float uSize, uTime, uAlpha, uMode;
  out float vI;
  void main(){
    vec3 p = aPos;
    float intensity = 1., size = 1.;
    if (uMode < .5) {
      float pulse = aData.y > .5 ? pow(fract(aData.x - uTime*.34 + aData.y*.37), 6.) : 0.;
      intensity = aData.y > .5 ? .55 + pulse*2.2 : .36;
      size = aData.y > .5 ? 1. + pulse*1.1 : .72;
    } else if (uMode < 1.5) {
      p.x = mod(p.x + uTime*.10*(aData.y+.3) + 8., 16.) - 8.;
      p.y = mod(p.y + uTime*.055 + sin(uTime*.5 + aData.x*20.)*.15 + 5., 10.) - 5.;
      intensity = .30 + .45*abs(sin(uTime*.9 + aData.x*40.));
      size = aData.x + .35;
    }
    vec4 v = uView * uModel * vec4(p, 1.);
    gl_Position = uProj * v;
    gl_PointSize = uSize * size * 12. / max(1., -v.z);
    vI = intensity * uAlpha;
  }`;

  const pointFrag = HEAD + `
  in float vI; out vec4 o; uniform vec3 uColor;
  void main(){
    vec2 q = gl_PointCoord - .5;
    float a = exp(-dot(q,q)*20.) - .007;
    o = vec4(uColor, clamp(a * vI, 0., 1.));
  }`;

  const shardVert = HEAD + `
  in vec3 aCenter, aOffset, aVel; in vec4 aSpin; in float aTone;
  uniform mat4 uProj, uView; uniform float uBurst; uniform vec3 uOrigin;
  out vec3 vWorld, vNormal; out float vTone;
  vec3 turn(vec3 v, vec3 k, float a){ return v*cos(a) + cross(k,v)*sin(a) + k*dot(k,v)*(1.-cos(a)); }
  void main(){
    float t = uBurst;
    vec3 axis = normalize(aSpin.xyz);
    vec3 p = uOrigin + aCenter + aVel * (t*3.2 + t*t*5.5) + turn(aOffset, axis, t*aSpin.w);
    vWorld = p;
    vNormal = turn(vec3(0.,0.,1.), axis, t*aSpin.w);
    vTone = aTone;
    gl_Position = uProj * uView * vec4(p, 1.);
  }`;

  const shardFrag = HEAD + LIGHT + `
  in vec3 vWorld, vNormal; in float vTone; out vec4 o; uniform float uBurst;
  void main(){
    vec3 N = normalize(vNormal), V = normalize(uEye - vWorld);
    if (dot(N,V) < 0.) N = -N;
    vec3 col = vTone > .62 ? metal(lin(vec3(1.,.74,.34)), N, V, 1., 50.) : stone(lin(vec3(.95,.91,.84)), N, V, 1., .9, 90., vec3(1.,.6,.4));
    col += lin(vec3(1.,.86,.55)) * .25;
    o = vec4(finish(col), smoothstep(0., .08, uBurst) * (1. - smoothstep(.75, 1.15, uBurst)));
  }`;

  return { HEAD, NOISE, LIGHT, bgVert, bgFrag, handVert, handFrag, coinVert, coinFrag, pointVert, pointFrag, shardVert, shardFrag };
})();
