/* Техно-рука пролога. Наноботы слетаются из букв заголовка и впаиваются в броню: на каждом месте, где сел бот,
   проступает гладкая панель, а сам он уходит в поверхность. Готовая рука — белая керамика, чёткие швы панелей,
   механические шарниры, золотые световые дорожки и браслет с меандром. На выходе в город броня снова
   распадается на наноботов. Расклад ботов готовит tools/build_hand.py (assets/bots.bin). */
window.NanoBots = (() => {
  const STRIDE = 21;                                     // место 3, нормаль 3, ось 3, веса 4, (палец, кольцо, ноготь, тень) 4, (размер, случайное, вид, подъём) 4

  /* ---------- одна пластинка: шестигранник с фаской и лёгким куполом ---------- */
  function plate() {
    const data = [], index = [];
    const at = (i, r) => [Math.cos(i * Math.PI / 3) * r, Math.sin(i * Math.PI / 3) * r];
    data.push(0, 0, 1.08, 0, 0, 1, 0);
    for (let i = 0; i < 6; i++) { const [x, y] = at(i, .76); data.push(x, y, 1, x * .26, y * .26, .965, 0); }
    for (let i = 0; i < 6; i++) index.push(0, 1 + i, 1 + (i + 1) % 6);
    for (let i = 0; i < 6; i++) {
      const n = data.length / 7, [mx, my] = at(i + .5, .76);
      const a = at(i, .76), b = at(i, 1), c = at(i + 1, 1), d = at(i + 1, .76);
      for (const [x, y, z] of [[...a, 1], [...b, .1], [...c, .1], [...d, 1]]) data.push(x, y, z, mx, my, .62, 1);
      index.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
    return { data: new Float32Array(data), index: new Uint16Array(index) };
  }

  const SKIN = (info, weight) => `
      mat4 m;
      if (${info}.x > -.5) {
        int b = 2 + int(${info}.x + .5)*3;
        m = uBones[1]*${weight}.x + uBones[b]*${weight}.y + uBones[b+1]*${weight}.z + uBones[b+2]*${weight}.w;
      } else m = uBones[1]*${weight}.x + uBones[0]*${weight}.y;`;

  function shaders() {
    const { HEAD, NOISE, LIGHT } = SHADERS;

    const botVert = HEAD + `
    in vec3 aCorner, aFace; in float aEdge;
    in vec3 iPos, iNormal, iTangent, iSource; in vec4 iWeight, iInfo, iBot;
    uniform mat4 uProj, uView, uModel, uBones[17];
    uniform float uTime, uBuild, uBurst, uCharge, uMotion;
    uniform vec3 uTipWorld;
    out vec3 vWorld, vNormal, vRest; out vec4 vData; out vec2 vGlow; out vec2 vFly; out float vEdge;
    float hash1(float n){ return fract(sin(n*127.1)*43758.5453); }
    void main(){
      vEdge = aEdge;
      float rnd = iBot.y;
      float base = clamp((iPos.y + 3.9)/6.9, 0., 1.)*.74;
      float order = base + hash1(rnd*91.7)*.26;                                         // от запястья к пальцам
      float k = clamp((uBuild - order*.62)/.30, 0., 1.);
      float e = k*k*(3. - 2.*k);
      float settle = clamp((uBuild - max(order, base + .22)*.62 - .30)/.07, 0., 1.);     // сел и ушёл в броню
      settle *= 1. - smoothstep(0., .10, uBurst);                                       // на выходе в город боты выступают снова
      if (settle > .999) { gl_Position = vec4(2., 2., 2., 1.); return; }
      ${SKIN('iInfo', 'iWeight')}
      mat4 M = uModel * m;
      vec3 P = (M * vec4(iPos, 1.)).xyz;
      vec3 N = normalize(mat3(M) * iNormal);
      vec3 T = mat3(M) * iTangent; T = normalize(T - N*dot(N,T));
      P += N * (iBot.w + .006*(1. - settle) - .02*settle);
      float size = iBot.x * (1. - settle*.75);

      vec3 swirl = normalize(vec3(sin(rnd*377.), cos(rnd*913.), sin(rnd*531.)) + .001);
      float arc = 0.;
      if (k < 1.) {                                                                     // полёт из букв на своё место
        arc = sin(3.14159*e);
        P = mix(iSource, P, e) + (swirl*(.22 + hash1(rnd*13.)*.62) + vec3(0., 0., .45))*arc;
        N = normalize(mix(vec3(0., 0., 1.), N, e) + swirl*arc*1.5);
        float spin = (1. - e)*(rnd - .5)*13.;
        vec3 tt = mix(vec3(1., 0., 0.), T, e);
        tt = normalize(tt - N*dot(N,tt));
        T = tt*cos(spin) + cross(N,tt)*sin(spin);
        size = mix(.0150, iBot.x, e) * (1. + arc*.12);
      }
      float away = max(0., uBurst - hash1(rnd*57.)*.22);                                // выход в город: рука разлетается
      if (away > 0.) {
        P += (N*(1.0 + rnd*2.2) + swirl*1.4 + vec3(0., .8, 1.5*hash1(rnd*7.)))*away*away*2.5;
        float spin = away*(rnd - .5)*20.;
        N = normalize(N + swirl*away*2.);
        T = normalize(T - N*dot(N,T));
        T = T*cos(spin) + cross(N,T)*sin(spin);
      }
      vec3 B = cross(N, T);
      float fade = smoothstep(-3.95, -2.3, iPos.y);                                     // предплечье растворяется
      size *= mix(.45, 1., fade);
      vec3 world = P + (T*aCorner.x + B*aCorner.y)*size + N*(aCorner.z - .55)*size*.50;
      vNormal = T*aFace.x + B*aFace.y + N*aFace.z;
      vWorld = world; vRest = iPos;
      vData = vec4(iBot.z, rnd, iInfo.w, fade);
      vGlow = vec2(exp(-pow((k - .96)/.07, 2.)) * step(uBuild, .999) + settle*(1. - settle)*2.4, uCharge*exp(-distance(P, uTipWorld)*1.5));
      vFly = vec2(k, arc + min(1., away*3.));
      gl_Position = uProj * uView * vec4(world, 1.);
    }`;

    const botFrag = HEAD + LIGHT + `
    in vec3 vWorld, vNormal, vRest; in vec4 vData; in vec2 vGlow; in vec2 vFly; in float vEdge; out vec4 o;
    uniform float uTime, uAlpha, uCharge;
    uniform vec3 uLetter;
    void main(){
      vec3 N = normalize(vNormal), V = normalize(uEye - vWorld);
      float kind = vData.x, rnd = vData.y, ao = mix(1., vData.z, .85);
      float tone = fract(rnd*17.31) - .5;
      vec3 col;
      if (kind < .5 || (kind > 1.5 && kind < 2.5)) {              // керамика
        col = stone(lin(vec3(.900,.884,.850) + tone*.034), N, V, ao, .9, 200., vec3(1.,.62,.42));
      } else if (kind < 1.5) {                                    // золото
        col = metal(lin(vec3(.97,.76,.38) + tone*.05), N, V, ao, 70.) + lin(vec3(1.,.70,.26)) * .16;
      } else if (kind < 3.5) {                                    // огонёк
        col = metal(lin(vec3(.50,.45,.38)), N, V, ao, 90.) + lin(vec3(.34,.78,1.))*(.6 + .8*pow(.5 + .5*sin(uTime*2. + rnd*60.), 4.));
      } else {                                                    // графит шарниров
        col = metal(lin(vec3(.40,.34,.28)), N, V, ao, 60.) * .72;
      }
      col *= 1. - vEdge*.13;
      float speck = step(.78, fract(rnd*23.));
      col += lin(vec3(.50,.76,1.)) * vFly.y * mix(.12, .95, speck);
      col += lin(vec3(1.,.74,.30)) * (vGlow.x*1.25 + vGlow.y*1.5);
      vec3 shown = mix(uLetter * (1. + tone*.30), finish(col), smoothstep(0., .42, vFly.x));
      o = vec4(shown, uAlpha * smoothstep(0., .5, vData.w));
    }`;

    /* ---------- броня ---------- */
    const armorVert = HEAD + `
    in vec3 aPos, aNormal; in vec4 aWeight, aInfo;
    uniform mat4 uProj, uView, uModel, uBones[17];
    out vec3 vWorld, vNormal, vRest, vRestN; out vec3 vInfo; flat out int vFinger;
    void main(){
      ${SKIN('aInfo', 'aWeight')}
      vec4 world = uModel * m * vec4(aPos, 1.);
      vWorld = world.xyz; vNormal = mat3(uModel)*mat3(m)*aNormal;
      vRest = aPos; vRestN = aNormal; vInfo = aInfo.yzw;
      vFinger = aInfo.x > -.5 ? int(aInfo.x + .5) : -1;
      gl_Position = uProj * uView * world;
    }`;

    const armorFrag = HEAD + NOISE + LIGHT + `
    in vec3 vWorld, vNormal, vRest, vRestN; in vec3 vInfo; flat in int vFinger; out vec4 o;
    uniform float uTime, uBuild, uCharge, uAlpha, uScale;
    uniform vec3 uTipWorld; uniform vec2 uPointer;
    uniform vec3 uJoint[20]; uniform vec3 uAxis[15];

    float seg(vec2 p, vec2 a, vec2 b){ vec2 q = p - a, d = b - a; return length(q - d*clamp(dot(q,d)/dot(d,d), 0., 1.)); }
    float palmLines(vec2 p){
      float best = min(seg(p, vec2(-.80,.50), vec2(-.52,.54)), min(seg(p, vec2(-.52,.54), vec2(-.22,.60)), min(seg(p, vec2(-.22,.60), vec2(.08,.69)), seg(p, vec2(.08,.69), vec2(.33,.84)))));
      best = min(best, min(seg(p, vec2(.74,.50), vec2(.46,.47)), min(seg(p, vec2(.46,.47), vec2(.14,.38)), min(seg(p, vec2(.14,.38), vec2(-.18,.24)), seg(p, vec2(-.18,.24), vec2(-.46,.06))))));
      return min(best, min(seg(p, vec2(.74,.52), vec2(.44,.34)), min(seg(p, vec2(.44,.34), vec2(.24,.08)), min(seg(p, vec2(.24,.08), vec2(.16,-.24)), seg(p, vec2(.16,-.24), vec2(.20,-.58))))));
    }
    // узор браслета: греческий меандр, шесть клеток в ширину и пять в высоту
    float meander(vec2 t){
      int rows[5] = int[5](62, 34, 46, 40, 47);
      vec2 g = vec2(fract(t.x)*6., clamp(t.y, 0., .999)*5.);
      return float((rows[4 - int(g.y)] >> (5 - int(g.x))) & 1);
    }
    // гладкий край: 1 внутри полосы полуширины w
    float band(float d, float w, float aa){ return 1. - smoothstep(w - aa, w + aa, d); }

    void main(){
      vec3 p = vRest;
      float step0 = clamp((p.y + 3.9)/6.9, 0., 1.)*.74 + .17 + hash(floor(p*17.))*.07;
      float k = (uBuild - step0*.62)/.30;
      if (k < .97) discard;                                           // панель проступает там, где сели боты
      float fresh = (1. - smoothstep(.97, 1.45, k)) * step(uBuild, .999);

      vec3 Nr = normalize(vRestN);
      vec3 N = normalize(vNormal), V = normalize(uEye - vWorld);
      float ao = pow(clamp(vInfo.z, 0., 1.), 1.25);
      float aa = clamp(length(fwidth(p))*.6, .0007, .007);
      float groove = 9., wire = 9., joint = 9., width = .040, along = 0., pad = 0., panel = 0.;
      float nailAt = 9.;                      // 1 — край ногтя, меньше — внутри
      float drive = 9., driveR = 0.;          // круглый привод сустава: расстояние до оси и радиус
      float soft = 0.;                        // ладонная сторона: брашированный титан вместо белой брони

      if (vFinger >= 0) {
        int f = vFinger;
        vec3 J0 = uJoint[f*4], J1 = uJoint[f*4+1], J2 = uJoint[f*4+2], J3 = uJoint[f*4+3];
        vec3 d0 = normalize(J1 - J0), d1 = normalize(J2 - J1), d2 = normalize(J3 - J2);
        int n = dot(p - J2, d2) >= 0. ? 2 : (dot(p - J1, d1) >= 0. ? 1 : 0);
        vec3 a = n == 2 ? J2 : (n == 1 ? J1 : J0), d = n == 2 ? d2 : (n == 1 ? d1 : d0);
        vec3 rel = p - a, radial = rel - d*dot(rel, d);
        float r = max(length(radial), .03);
        vec3 back = -normalize(cross(uAxis[f*3+n], d)), side = cross(d, back);
        float dorsal = dot(radial/r, back), lat = dot(radial/r, side);
        // шарниры в суставах: на тыле шов идёт уголком к кончику
        float bend = .045 * (1. - abs(lat)) * smoothstep(-.2, .5, dorsal);
        float s1 = dot(p - J1, normalize(d0 + d1)) - bend, s2 = dot(p - J2, normalize(d1 + d2)) - bend*.8;
        along = s1; width = .044;
        if (abs(s2) < abs(s1)) { along = s2; width = .033; }
        joint = abs(along);
        soft = smoothstep(.20, .42, -dorsal);
        if (abs(lat) > .66) {                                           // оси суставов по бокам пальца
          vec3 q1 = p - J1, q2 = p - J2;
          float r1 = length(vec2(dot(q1, d), dot(q1, back))), r2 = length(vec2(dot(q2, d), dot(q2, back)));
          drive = r1; driveR = f == 4 ? .095 : .078;
          if (r2 < r1) { drive = r2; driveR = f == 4 ? .070 : .060; }
        }
        if (dorsal > .50) {                                             // приводы на костяшках
          float r0 = length(vec2(dot(p - J0, d0) - .02, dot(p - J0, side)));
          if (r0 < .135) { drive = r0; driveR = f == 4 ? .125 : .090; }
        }
        groove = abs(dorsal + .10) * r;                                 // боковой стык верхней и нижней оболочки
        if (dorsal > .55) wire = abs(lat) * r;                          // световая дорожка по середине тыла
        float segLen = length(n == 2 ? J3 - J2 : (n == 1 ? J2 - J1 : J1 - J0));
        if (n < 2 && dorsal > -.1) groove = min(groove, abs(dot(p - a, d) - segLen*(n == 0 ? .68 : .50) + .028*lat*lat));
        if (dorsal < -.2 && n == 1) groove = min(groove, abs(dot(p - J1, d1) - length(J2 - J1)*.52));
        float tipAt = dot(p - J2, d2) / length(J3 - J2);
        pad = smoothstep(.24, .30, tipAt) * smoothstep(.60, .74, -dorsal);
        if (n == 2 && dorsal > .30) {                                   // контур ногтя считается формулой: край гладкий
          float tipR = f == 4 ? .184 : (f == 3 ? .130 : (f == 2 ? .146 : (f == 1 ? .152 : .150)));
          float across = dot(p - J2, side) / (tipR*.76);
          nailAt = pow(abs((tipAt - .70)/.36), 2.6) + pow(abs(across), 2.6);
        }
        panel = float(f*3 + n);
      } else {
        vec2 q = p.xy;
        if (p.y > -.72) {
          if (Nr.z < -.30) {                                            // тыл кисти: панели и эмблема-арка
            for (int i = 0; i < 3; i++) {
              vec2 mid = (uJoint[i*4].xy + uJoint[(i+1)*4].xy)*.5;
              groove = min(groove, seg(q, vec2(mid.x*.46, -.56), mid - vec2(0., .10)));
            }
            groove = min(groove, abs(q.y - (.62 - .20*q.x*q.x)) + step(.78, abs(q.x))*9.);
            vec2 c = q - vec2(-.02, .06);
            float hex = max(abs(c.x)*.866 + abs(c.y)*.5, abs(c.y)) - .27;
            if (hex < .0) {
              groove = abs(hex + .028);
              float arch = c.y > 0. ? abs(length(c) - .105) : abs(abs(c.x) - .105);
              if (c.y > -.12) wire = arch;
              wire = min(wire, length(vec2(max(abs(c.x) - .150, 0.), c.y + .128)));
            } else {
              groove = min(groove, abs(hex));
              for (int i = 0; i < 4; i++) { vec2 top = uJoint[i*4].xy; wire = min(wire, seg(q, vec2(top.x*.36, -.64), vec2(top.x*.97, top.y - .02))); }
            }
          } else if (Nr.z > .35) {                                      // ладонь: линии ладони стали канавками со светом
            groove = palmLines(q);
            drive = length(q - vec2(-.06, .22)); driveR = .150;         // сенсор в центре ладони
          }
          soft = smoothstep(.18, .46, Nr.z);
          float thumbBase = length(q - vec2(.50, -.30));
          if (Nr.z < -.30 && thumbBase < .16) { drive = thumbBase; driveR = .120; }
        } else soft = smoothstep(.30, .62, Nr.z);
        float w1 = p.y + .79, w2 = p.y + 1.03;                          // запястье: двойной шарнир
        along = abs(w1) < abs(w2) ? w1 : w2; joint = abs(along); width = .036;
        if (p.y < -1.72) {                                              // предплечье
          if (Nr.z < -.15) {
            float x1 = -.36 + (p.y + 1.72)*.05, x2 = .28 + (p.y + 1.72)*.03;
            groove = min(abs(p.x - x1), abs(p.x - x2));
            wire = abs(p.x - (x1 + x2)*.5);
          }
          groove = min(groove, abs(p.y - (-2.52 + .30*abs(p.x + .10))));
        }
        panel = 20. + floor(p.y*1.3) + step(0., p.x)*7.;
      }

      float pulse = pow(.5 + .5*sin(p.y*2.3 - uTime*2.1 + p.x*.7), 6.);
      float near = uPointer.x >= 0. ? exp(-dot(gl_FragCoord.xy - uPointer, gl_FragCoord.xy - uPointer) / (2.*uScale*uScale)) : 0.;
      float fres = pow(1. - clamp(dot(N,V), 0., 1.), 3.);

      // белая керамика под лаком; вблизи видна сотовая структура нанопокрытия
      vec3 tone = vec3(.790,.780,.756) + (hash(vec3(panel, 3.1, 7.7)) - .5)*.075;
      vec3 R = reflect(-V, N);
      vec3 col = stone(lin(tone), N, V, ao, .95, 230., vec3(1.,.62,.42)*.5);
      col *= .78 + .28*clamp(dot(N, uKeyDir)*.5 + .5, 0., 1.);
      col += env(R) * (.050 + .52*fres) * mix(.35, 1., ao);
      col += vec3(1.) * pow(max(dot(R, normalize(vec3(-.72, .48, .50))), 0.), 22.) * .15 * ao;
      col += lin(vec3(.50,.70,1.)) * fres * .14;
      if (soft > .001) {                                                // титан ладони: тёмный, с тонкой шлифовкой
        float brush = noise(vec3(p.x*9., p.y*120., p.z*9.));
        vec3 titan = metal(lin(vec3(.66,.64,.61) + (brush - .5)*.085), N, V, ao, 34.) * .78;
        titan += lin(vec3(.62,.60,.57)) * (.10 + max(dot(N, uKeyDir), 0.) * .36) * ao;
        col = mix(col, titan, soft);
      }
      vec3 g = p*30.; g.y += mod(floor(g.x), 2.)*.5;
      vec3 cq = abs(fract(g) - .5);
      float cell = smoothstep(.41, .50, max(cq.x, max(cq.y, cq.z)));
      col *= 1. - cell*.055;
      col += lin(vec3(1.,.82,.48)) * cell * pow(.5 + .5*sin(uTime*1.6 + hash(floor(g))*40.), 40.) * .42;

      if (pad > .001) {                                                 // сенсорная подушечка
        vec3 soft = stone(lin(vec3(.33,.30,.27)), N, V, ao, .30, 40., vec3(.45,.30,.20));
        vec2 dots = fract(vec2(p.x*46. + p.z*20., p.y*46.)) - .5;
        soft *= 1. - .30*band(length(dots), .22, .08);
        col = mix(col, soft, pad);
      }

      // стыки панелей: тёмная канавка с фаской
      float cut = band(groove, .0086, aa), lip = band(groove, .0185, aa) - cut;
      col += col * lip * .30;
      col = mix(col, lin(vec3(.150,.115,.080)) + lin(vec3(1.,.66,.22))*(pulse*.40 + near*.9 + uCharge*.6), cut);

      // золотые световые дорожки
      float line = band(wire, .0092, aa);
      col = mix(col, metal(lin(vec3(.98,.77,.38)), N, V, ao, 110.) + lin(vec3(1.,.70,.26))*(.20 + pulse*1.15 + near*1.1 + uCharge*1.4), line);
      col += lin(vec3(1.,.72,.30)) * exp(-wire*wire/.0011) * (pulse*.17 + near*.20 + uCharge*.16) * (1. - line);

      // браслет с меандром
      float h = (p.y + 1.66)/.50;
      if (vFinger < 0 && h > -.14 && h < 1.14) {
        float angle = atan(p.z*1.55, p.x + .04)/6.2831853;
        float rim = step(h, .04) + step(.96, h);
        float key = h > .16 && h < .84 ? meander(vec2(angle*12., (h - .16)/.68)) : 0.;
        vec3 bronze = metal(lin(vec3(.52,.35,.19)), N, V, ao, 60.)*.62;
        vec3 bright = metal(lin(vec3(.98,.77,.42)), N, V, ao, 120.);
        vec3 cuff = mix(bronze, bright, max(key, min(rim, 1.)));
        cuff += lin(vec3(1.,.72,.30)) * key * (.07 + .40*pow(.5 + .5*sin(angle*12.566 - uTime*1.5), 9.));
        col = mix(col, cuff, smoothstep(-.14, -.10, h) * (1. - smoothstep(1.10, 1.14, h)));
        joint = 9.;
      }

      // шарниры: графит с рёбрами, свет в середине и золотые обоймы по краям
      if (joint < width + .022) {
        float inside = band(joint, width, aa);
        float ribs = .5 + .5*sin(along*260.);
        vec3 dark = metal(lin(vec3(.27,.245,.225)), N, V, ao, 40.)*(.55 + .45*ribs);
        float core = band(joint, .0060, aa);
        float beat = .5 + .5*sin(uTime*2.4 - p.y*3.2);
        dark = mix(dark, lin(vec3(.36,.82,1.))*(.55 + .75*beat + near) + lin(vec3(1.,.74,.32))*uCharge*1.6, core);
        float collar = band(joint, width + .0135, aa) - inside;
        col = mix(col, metal(lin(vec3(.95,.74,.40)), N, V, ao, 130.), collar);
        col = mix(col, dark, inside);
      }

      // приводы суставов: золотая обойма, графитовый диск, кольцо света и ось
      if (drive < driveR + .012) {
        float edge = clamp(fwidth(drive)*.75, .0007, .006);
        float disc = band(drive, driveR, edge);
        col = mix(col, lin(vec3(.10,.08,.06)), band(drive, driveR + .010, edge) - disc);
        vec3 face = metal(lin(vec3(.95,.74,.40)), N, V, ao, 120.);
        vec3 hollow = metal(lin(vec3(.25,.23,.21)), N, V, ao, 50.) * (.70 + .30*(.5 + .5*sin(drive*300.)));
        face = mix(face, hollow, band(drive, driveR*.76, edge));
        float halo = band(abs(drive - driveR*.46), .0065, edge);
        face = mix(face, lin(vec3(.36,.82,1.))*(.70 + .60*(.5 + .5*sin(uTime*2.2 + p.y*3.)) + near), halo);
        face = mix(face, metal(lin(vec3(.97,.80,.48)), N, V, ao, 140.), band(drive, driveR*.22, edge));
        col = mix(col, face, disc);
      }

      // ногти: полированное шампанское золото в тонкой тёмной оправе
      if (nailAt < 1.6) {
        float edge = clamp(fwidth(nailAt)*.8, .004, .20);
        col = mix(col, lin(vec3(.14,.11,.08)), 1. - smoothstep(1.16 - edge, 1.16 + edge, nailAt));
        vec3 plateColour = metal(lin(vec3(.95,.80,.56)), N, V, ao, 260.) + env(R)*.14;
        col = mix(col, plateColour, 1. - smoothstep(.90 - edge, .90 + edge, nailAt));
      }

      col += lin(vec3(1.,.70,.24)) * fresh * 2.2;
      col += lin(vec3(1.,.75,.35)) * uCharge * exp(-distance(vWorld, uTipWorld)*1.6) * 1.1;
      o = vec4(finish(col), smoothstep(-4.05, -2.35, p.y) * uAlpha);
    }`;

    /* ---------- живая кожа человеческой руки: та же форма, что у настоящей кисти ---------- */
    const skinFrag = HEAD + NOISE + LIGHT + `
    in vec3 vWorld, vNormal, vRest, vRestN; in vec3 vInfo; flat in int vFinger; out vec4 o;
    uniform float uTime, uBuild, uCharge, uAlpha;
    uniform vec3 uTipWorld;
    uniform vec3 uJoint[20]; uniform vec3 uAxis[15];

    float seg(vec2 p, vec2 a, vec2 b){ vec2 q = p - a, d = b - a; return length(q - d*clamp(dot(q,d)/dot(d,d), 0., 1.)); }
    float palmLines(vec2 p){
      float best = min(seg(p, vec2(-.80,.50), vec2(-.52,.54)), min(seg(p, vec2(-.52,.54), vec2(-.22,.60)), min(seg(p, vec2(-.22,.60), vec2(.08,.69)), seg(p, vec2(.08,.69), vec2(.33,.84)))));
      best = min(best, min(seg(p, vec2(.74,.50), vec2(.46,.47)), min(seg(p, vec2(.46,.47), vec2(.14,.38)), min(seg(p, vec2(.14,.38), vec2(-.18,.24)), seg(p, vec2(-.18,.24), vec2(-.46,.06))))));
      return min(best, min(seg(p, vec2(.74,.52), vec2(.44,.34)), min(seg(p, vec2(.44,.34), vec2(.24,.08)), min(seg(p, vec2(.24,.08), vec2(.16,-.24)), seg(p, vec2(.16,-.24), vec2(.20,-.58))))));
    }
    vec3 hash3(vec3 c){ return vec3(hash(c), hash(c + 19.19), hash(c + 47.47)); }
    // сетка мелких складок кожи: расстояние до границы между ячейками
    float net(vec3 x){
      vec3 i = floor(x - .5), f = x - i; float a = 9., b = 9.;
      for (int z = 0; z < 2; z++) for (int y = 0; y < 2; y++) for (int k = 0; k < 2; k++) {
        vec3 c = vec3(float(k), float(y), float(z));
        vec3 r = c + .5 + (hash3(i + c) - .5)*.9 - f;
        float d = dot(r, r);
        if (d < a) { b = a; a = d; } else if (d < b) b = d;
      }
      return sqrt(b) - sqrt(a);
    }
    float stripe(float d, float w){ return exp(-d*d/(w*w)); }
    // рельеф по производным на экране
    vec3 relief(vec3 N, vec3 P, float h){
      vec3 dx = dFdx(P), dy = dFdy(P), r1 = cross(dy, N), r2 = cross(N, dx);
      float det = dot(dx, r1);
      vec3 grad = sign(det) * (dFdx(h)*r1 + dFdy(h)*r2);
      return normalize(abs(det)*N - grad);
    }

    void main(){
      vec3 p = vRest, Nr = normalize(vRestN);
      // рука складывается ячейка за ячейкой из того, что принёс рой, и так же разбирается
      vec3 grid = p*15.; grid.y += mod(floor(grid.x), 2.)*.5;
      float one = hash(floor(grid));
      float order = clamp((p.y + 3.9)/6.9, 0., 1.)*.74 + one*.26;
      float built = uBuild*1.07 - .03;
      if (order > built) discard;
      float fresh = (1. - smoothstep(0., .06, built - order)) * step(uBuild, .999);

      vec3 N = normalize(vNormal), V = normalize(uEye - vWorld);
      float ao = pow(clamp(vInfo.z, 0., 1.), 1.15);
      float back = smoothstep(.15, -.55, Nr.z), front = smoothstep(.20, .70, Nr.z);
      float knuckle = 0., tipRed = 0., fold = 0., deep = 0., nailAt = 9., nailAlong = 0., nailAcross = 0.;

      if (vFinger >= 0) {
        int f = vFinger;
        vec3 J0 = uJoint[f*4], J1 = uJoint[f*4+1], J2 = uJoint[f*4+2], J3 = uJoint[f*4+3];
        vec3 d0 = normalize(J1 - J0), d1 = normalize(J2 - J1), d2 = normalize(J3 - J2);
        int n = dot(p - J2, d2) >= 0. ? 2 : (dot(p - J1, d1) >= 0. ? 1 : 0);
        vec3 a = n == 2 ? J2 : (n == 1 ? J1 : J0), d = n == 2 ? d2 : (n == 1 ? d1 : d0);
        vec3 rel = p - a, radial = rel - d*dot(rel, d);
        vec3 away = -normalize(cross(uAxis[f*3+n], d)), side = cross(d, away);
        vec3 rn = radial / max(length(radial), .03);
        float dorsal = dot(rn, away), lat = dot(rn, side);
        back = smoothstep(.05, .65, dorsal); front = smoothstep(.15, .70, -dorsal);
        float wave = (noise(p*13.) - .5)*.030 + .030*lat*lat;
        float s1 = dot(p - J1, normalize(d0 + d1)), s2 = dot(p - J2, normalize(d1 + d2));
        // тыл: пучок неровных складок над суставом; ладонь: две чёткие складки сгиба
        float w1 = max(stripe(s1 + wave - .052, .0100)*.55, max(stripe(s1 + wave - .018, .0110), max(stripe(s1 + wave + .020, .0110)*.9, stripe(s1 + wave + .056, .0095)*.5)));
        float w2 = max(stripe(s2 + wave - .020, .0095)*.8, stripe(s2 + wave + .016, .0095)*.7);
        fold = back * max(w1, w2*.8) * (1. - smoothstep(.45, .95, abs(lat)));
        float c1 = max(stripe(s1 + wave*.6 - .014, .0120), stripe(s1 + wave*.6 + .028, .0105)*.7);
        float c2 = stripe(s2 + wave*.6, .0112)*.8;
        float c0 = f < 4 ? stripe(dot(p - J0, d0) - .235 + wave*.7, .0100)*.85 : stripe(dot(p - J0, d0) - .10 + wave, .010)*.6;
        deep = front * max(max(c1, c2), c0);
        knuckle = back * max(stripe(s1, .085), max(stripe(s2, .065)*.8, f < 4 ? stripe(dot(p - J0, d0), .11) : 0.));
        float tipAt = dot(p - J2, d2) / length(J3 - J2);
        tipRed = smoothstep(.35, .95, tipAt);
        if (n == 2 && dorsal > .28) {
          float tipR = f == 4 ? .184 : (f == 3 ? .130 : (f == 2 ? .146 : (f == 1 ? .152 : .150)));
          nailAlong = tipAt; nailAcross = dot(p - J2, side)/(tipR*.76);
          nailAt = pow(abs((tipAt - .70)/.36), 2.6) + pow(abs(nailAcross), 2.6);
        }
      } else {
        for (int i = 0; i < 4; i++) knuckle = max(knuckle, back*stripe(length(p.xy - uJoint[i*4].xy - vec2(0., .02)), .115));
        float line = stripe(palmLines(p.xy + vec2(noise(p*6.5), noise(p*6.5 + 3.))*.060 - .030), .0135);
        deep = front * line * (.45 + .55*noise(p*4.)) * step(0., p.z);
      }

      // вены на тыле кисти и предплечья
      vec3 warp = vec3(noise(p*1.9), noise(p*1.9 + 5.), noise(p*1.9 + 11.));
      float vein = pow(1. - abs(noise(p*vec3(2.6, 1.15, 2.6) + warp*1.5)*2. - 1.), 14.) * back * smoothstep(-3.1, -2.3, p.y) * (1. - smoothstep(.35, .85, p.y));

      // рельеф: сетка складок, поры, морщины суставов, линии ладони, вены
      float size = length(fwidth(p));
      float fine = 1. - smoothstep(.010, .030, size);
      float cracks = 1. - smoothstep(.0, .20, net(p*31. + warp*1.4));
      float pores = noise(p*62.);
      float height = (-cracks*.0009 - pores*.00055 + noise(p*17.)*.0017)*fine - fold*.0068 - deep*.0052 + vein*.0062 + knuckle*noise(p*24.)*.0034;
      N = relief(N, vWorld, height);

      float mottle = fbm(p*4.6), blotch = fbm(p*1.9 + 7.), freckle = smoothstep(.70, .86, noise(p*13. + 2.));
      vec3 tone = mix(vec3(.662,.482,.396), vec3(.742,.560,.470), mottle);
      tone = mix(tone, vec3(.610,.455,.350), back*.35);                    // тыл загорелее
      tone = mix(tone, vec3(.748,.505,.455), front*.62);                   // ладонь розовее и светлее
      tone = mix(tone, vec3(.650,.372,.330), smoothstep(.46, .78, blotch)*.34);
      tone = mix(tone, vec3(.628,.368,.318), knuckle*.52);
      tone = mix(tone, vec3(.760,.440,.400), tipRed*.40);
      tone = mix(tone, vec3(.500,.455,.440), vein*.26);
      tone = mix(tone, vec3(.585,.440,.350), smoothstep(-1.2, -2.4, p.y)*.40);   // предплечье спокойнее
      tone *= 1. - .038*cracks*fine - .030*pores*fine - .045*freckle*back;
      tone *= 1. - fold*vec3(.11,.16,.17) - deep*vec3(.10,.16,.17);

      vec3 albedo = lin(tone);
      vec3 col = stone(albedo, N, V, ao, .17 + .10*noise(p*9.), 30., vec3(1.,.22,.12)*1.15);
      float fres = pow(1. - clamp(dot(N,V), 0., 1.), 2.6);
      col += lin(vec3(.95,.80,.72)) * fres * .060 * ao;                       // пушок на просвет
      col += lin(vec3(.85,.20,.10)) * tipRed * pow(clamp(dot(V, -normalize(uKeyDir + N*.55)), 0., 1.), 2.5) * .55;
      col *= mix(vec3(.80,.70,.68), vec3(1.), smoothstep(.15, .75, ao));      // тени в складках тёплые

      if (nailAt < 1.7) {                                                    // ноготь: пластина, лунка, свободный край, кутикула
        float edge = clamp(fwidth(nailAt)*.9, .006, .22);
        float plate = 1. - smoothstep(.93 - edge, .93 + edge, nailAt);
        col *= 1. - .30*stripe(nailAt - 1.08, .13);
        vec3 nailTone = mix(vec3(.765,.505,.470), vec3(.800,.570,.525), smoothstep(.55, .85, nailAlong));
        float moon = 1. - smoothstep(.85, 1.05, length(vec2((nailAlong - .405)/.135, nailAcross/.66)));
        nailTone = mix(nailTone, vec3(.845,.690,.645), moon*.80);
        nailTone = mix(nailTone, vec3(.900,.815,.735), smoothstep(.945, .975, nailAlong + .035*nailAcross*nailAcross));
        nailTone *= 1. - .035*noise(vec3(nailAcross*17., nailAlong*2., 0.));
        vec3 smoothN = normalize(vNormal);
        vec3 nailCol = stone(lin(nailTone), smoothN, V, ao, .95, 150., vec3(1.,.40,.32)) + env(reflect(-V, smoothN))*.055;
        col = mix(col, nailCol, plate);
      }

      float luma = dot(col, vec3(.2126,.7152,.0722));
      col = mix(vec3(luma), col, .80) * vec3(.955, 1.0, 1.085);                // убираем лишнюю «апельсиновость» тёплого света
      col += lin(vec3(1.,.75,.35)) * smoothstep(.34, .0, distance(vWorld, uTipWorld)) * uCharge * 1.4;
      col += lin(vec3(1.,.70,.24)) * fresh * 3.2;
      o = vec4(finish(col), smoothstep(-4.18, -2.35, p.y) * uAlpha);
    }`;

    return { botVert, botFrag, armorVert, armorFrag, skinFrag };
  }

  function create(gl) {
    const code = shaders();
    const P = {
      hand: GFX.program(gl, code.botVert, code.botFrag),
      armor: GFX.program(gl, code.armorVert, code.armorFrag),
      skin: GFX.program(gl, code.armorVert, code.skinFrag),
    };
    const hex = plate();
    const buffer = (data, usage = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, usage); return b; };
    const hexData = buffer(hex.data);
    const hexIndex = gl.createBuffer();
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, hexIndex);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, hex.index, gl.STATIC_DRAW);
    function attribute(prog, name, size, stride, offset, divisor) {
      const loc = prog.attr(name);
      if (loc < 0) return;
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride * 4, offset * 4);
      gl.vertexAttribDivisor(loc, divisor);
    }

    let hand = null;
    function setHand(data) {
      const count = data.length / STRIDE;
      const sources = buffer(new Float32Array(count * 3), gl.DYNAMIC_DRAW);
      const instances = buffer(data);
      const array = gl.createVertexArray();
      gl.bindVertexArray(array);
      gl.bindBuffer(gl.ARRAY_BUFFER, hexData);
      attribute(P.hand, 'aCorner', 3, 7, 0, 0); attribute(P.hand, 'aFace', 3, 7, 3, 0); attribute(P.hand, 'aEdge', 1, 7, 6, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, instances);
      let offset = 0;
      for (const [name, size] of [['iPos', 3], ['iNormal', 3], ['iTangent', 3], ['iWeight', 4], ['iInfo', 4], ['iBot', 4]]) { attribute(P.hand, name, size, STRIDE, offset, 1); offset += size; }
      gl.bindBuffer(gl.ARRAY_BUFFER, sources);
      attribute(P.hand, 'iSource', 3, 3, 0, 1);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, hexIndex);
      gl.bindVertexArray(null);
      // слева направо по руке: так боты летят из букв, не перекрещиваясь
      const order = Array.from({ length: count }, (_, i) => i).sort((a, b) => data[a * STRIDE] - data[b * STRIDE]);
      hand = { array, count, sources, order };
    }
    /* суставы нужны броне: по ним идут шарниры, швы и дорожки */
    function setRig(rig) {
      for (const prog of [P.armor, P.skin]) {
        gl.useProgram(prog.p);
        gl.uniform3fv(prog.u.uJoint, new Float32Array(rig.fingers.flatMap(f => f.joints.flat())));
        gl.uniform3fv(prog.u.uAxis, new Float32Array(rig.fingers.flatMap(f => f.axes.flat())));
      }
    }
    /* точки в буквах заголовка (мировые координаты): отсюда боты летят на руку */
    function setSources(points) {
      const sorted = points.slice().sort((a, b) => a[0] - b[0]);
      const out = new Float32Array(hand.count * 3);
      hand.order.forEach((bot, n) => out.set(sorted[n % sorted.length], bot * 3));
      gl.bindBuffer(gl.ARRAY_BUFFER, hand.sources);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, out);
    }
    function drawHand() {
      gl.bindVertexArray(hand.array);
      gl.drawElementsInstanced(gl.TRIANGLES, hex.index.length, gl.UNSIGNED_SHORT, 0, hand.count);
    }

    return { P, setHand, setRig, setSources, drawHand, get botCount() { return hand?.count || 0; } };
  }

  return { create };
})();
