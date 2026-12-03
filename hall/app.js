// Проба живого 3D: зал мастерской и круглый зал. Свет впечён в текстуры в Blender (export_web.py), здесь только показ.
// Поверх впечённого света браузер добавляет то, что зависит от взгляда: блеск металла, отражения в полу, дымку,
// свечение, лучи из куполов и пыль в них. На слабом устройстве эти добавки отключаются сами.
// Координаты как в Blender-модели мастерской: x — вправо от входа, y — вглубь здания, z — вверх.
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const canvas = $('view');
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  const minJerk = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * t * (10 - 15 * t + 6 * t * t); };
  const DEG = Math.PI / 180;
  const params = new URLSearchParams(location.search);
  const forced = params.get('q');                                      // ?q=0|1|2 — качество вручную
  // на телефоне берём картинки света вдвое меньше: видеопамяти нужно вчетверо меньше. ?light=1|0 — вручную
  const phone = window.matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820;
  const lightSet = params.has('light') ? params.get('light') !== '0' : phone;

  // ?embed=1 — зал открыт внутри сайта: без своей заставки, командами управляет страница сайта
  const embed = params.get('embed') === '1' && window.parent !== window;
  const FLY = 2;                                                       // долгие перелёты вдвое быстрее прежнего
  // ?scene=arch — зал заявок за триумфальной аркой: свои картинки света, поведение — в petition.js
  const petition = params.get('scene') === 'arch';
  const DIR = petition ? 'data_arch/' : 'data/';

  let data = null;
  let draws = [];
  const state = {
    mode: 'load',           // load → ready → fly → idle
    frame: 0, from: 0, to: 0, speed: 1,
    station: 0,             // 0 — команда у стола, 1…7 — круглый зал
    yaw: 0, pitch: 0,       // свободный поворот взгляда поверх маршрута
    turn: null,             // плавный разворот к разделу
    after: null,
    clock: 0, last: 0,
    quality: forced === null ? 2 : Math.max(0, Math.min(2, +forced)),    // 2 всё, 1 без отражений, 0 только сцена
    slow: 0, frames: 0,
    paused: false,          // сайт прячет зал: кадры не рисуем
    announce: null,         // что сказать сайту после следующего нарисованного кадра
  };

  // ---------------------------------------------------------------- замер на проверочном сервере
  // Только когда страницу открыли по адресу домашней сети (проверка на телефоне) или с ?info: на экране видно число
  // кадров в секунду, и оно же уходит на этот же сервер. На обычном сайте в интернете ничего не отправляется.
  const onTest = params.has('info') || /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname);
  const opened = performance.now();
  const meter = { frames: 0, worst: 0, since: 0, box: null };

  function deviceName() {
    const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)).slice(0, 160) : '';
  }

  function report(event, extra = {}) {
    if (!onTest) return;
    const body = JSON.stringify({ event, light: lightSet, quality: state.quality, size: [canvas.width, canvas.height],
      screen: [screen.width, screen.height, +(window.devicePixelRatio || 1).toFixed(2)], mode: state.mode, ...extra });
    fetch('report', { method: 'POST', body, keepalive: true }).catch(() => {});
  }

  function measure(now, raw) {
    if (!onTest || document.visibilityState !== 'visible') return;
    if (!meter.since) { meter.since = now; return; }
    meter.frames += 1;
    meter.worst = Math.max(meter.worst, raw);
    const span = (now - meter.since) / 1000;
    if (span < 5) return;
    const fps = Math.round(meter.frames / span);
    if (!meter.box) {
      meter.box = document.createElement('div');
      meter.box.style.cssText = 'position:fixed;left:12px;top:62px;z-index:7;padding:4px 10px;border-radius:8px;background:rgba(0,0,0,.66);color:#fff;font:12px/1.4 system-ui,sans-serif;pointer-events:none';
      document.body.appendChild(meter.box);
    }
    meter.box.textContent = fps + ' кадр/с · качество ' + state.quality + ' · ' + canvas.width + '×' + canvas.height + (lightSet ? ' · лёгкие картинки' : '');
    report('speed', { fps, worst_ms: Math.round(meter.worst * 1000), frame: Math.round(state.frame) });
    meter.frames = 0;
    meter.worst = 0;
    meter.since = now;
  }

  window.addEventListener('error', (e) => report('error', { error: String(e.message).slice(0, 300) }));
  window.addEventListener('unhandledrejection', (e) => report('error', { error: String(e.reason).slice(0, 300) }));

  // ---------------------------------------------------------------- шейдеры
  const MODE = { baked: 0, metal: 1, art: 2, foliage: 3, lit: 4, emit: 5, glass: 6, holo: 7, spark: 7 };

  const VS_SCENE = `#version 300 es
    layout(location=0) in vec3 aPos; layout(location=1) in vec2 aUv; layout(location=2) in vec4 aNormal;
    uniform mat4 uViewProj, uModel; uniform vec3 uMiddle, uScale; out vec2 vUv; out vec3 vN; out vec3 vW;
    void main(){ vec4 w = uModel * vec4(uMiddle + aPos * uScale, 1.0); vW = w.xyz; vN = mat3(uModel) * aNormal.xyz; vUv = aUv; gl_Position = uViewProj * w; }`;

  const FS_SCENE = `#version 300 es
    precision highp float;
    in vec2 vUv; in vec3 vN; in vec3 vW; out vec4 o;
    uniform int uMode; uniform sampler2D uTex, uRefl; uniform vec3 uColor, uEye; uniform vec2 uRes;
    uniform float uStrength, uAlpha, uMetal, uFloor, uReflect, uMirror;
    uniform highp sampler2DShadow uShadow; uniform mat4 uLight; uniform vec3 uSun; uniform float uShadowOn, uGrade;
    // доля тени: мягкий край из двенадцати проб вокруг точки
    float shaded(){
      if (uShadowOn < 0.5 || vW.z > uFloor + 5.0) return 0.0;
      vec3 g = normalize(cross(dFdx(vW), dFdy(vW)));
      if (dot(g, uEye - vW) < 0.0) g = -g;
      float facing = smoothstep(0.04, 0.42, dot(g, uSun));
      if (facing <= 0.0) return 0.0;
      vec3 s = (uLight * vec4(vW + g * 0.035, 1.0)).xyz * 0.5 + 0.5;
      if (s.x <= 0.0 || s.x >= 1.0 || s.y <= 0.0 || s.y >= 1.0 || s.z >= 1.0) return 0.0;
      float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853, lit = 0.0;
      for (int i = 0; i < 12; i++) {
        float r = sqrt((float(i) + 0.5) / 12.0), a = float(i) * 2.3999632 + turn;
        lit += texture(uShadow, vec3(s.xy + vec2(cos(a), sin(a)) * r * vec2(0.0034, 0.0030), s.z - 0.0012));
      }
      return (1.0 - lit / 12.0) * facing * (1.0 - smoothstep(uFloor + 3.6, uFloor + 5.0, vW.z));
    }
    vec3 film(vec3 c){ return pow(vec3(1.0) - exp(-c * 1.15), vec3(1.0 / 2.2)); }
    // что отражают золото и бронза: тёмный пол, тёплые стены, высокие окна, полосы света под карнизом и светлый купол
    vec3 room(vec3 R){
      float up = R.z, az = atan(R.y, R.x);
      vec3 c = mix(vec3(0.20, 0.14, 0.08), vec3(0.74, 0.58, 0.40), smoothstep(-0.55, 0.12, up));
      c = mix(c, vec3(1.30, 1.16, 0.94), smoothstep(0.58, 0.98, up));
      float windows = pow(max(0.0, cos(az * 4.0)), 10.0) * smoothstep(-0.10, 0.20, up) * (1.0 - smoothstep(0.42, 0.66, up));
      float strip = smoothstep(0.27, 0.32, up) * (1.0 - smoothstep(0.36, 0.42, up));
      return c + vec3(1.45, 1.20, 0.86) * windows + vec3(1.25, 0.85, 0.45) * strip * 0.6;
    }
    void main(){
      if (uMirror > 0.5 && vW.z < uFloor + 0.02) discard;
      vec3 c; float alpha = 1.0;
      if (uMode == 0) {                                                       // камень со впечённым светом
        c = texture(uTex, vUv).rgb;
        if (uReflect > 0.0 && abs(vW.z - uFloor) < 0.03) {                    // полированный пол отражает зал
          vec2 s = gl_FragCoord.xy / uRes, px = 2.2 / uRes;
          vec3 r = texture(uRefl, s).rgb * 0.36 + (texture(uRefl, s + vec2(px.x, px.y)).rgb + texture(uRefl, s + vec2(-px.x, px.y)).rgb
                 + texture(uRefl, s + vec2(px.x, -px.y)).rgb + texture(uRefl, s + vec2(-px.x, -px.y)).rgb) * 0.16;
          vec3 V = normalize(uEye - vW);
          c = mix(c, r, clamp(mix(0.06, 0.04, uGrade) + mix(0.52, 0.46, uGrade) * pow(1.0 - clamp(V.z, 0.0, 1.0), 3.0), 0.0, mix(0.42, 0.34, uGrade)) * uReflect);
        }
      } else if (uMode == 2) {                                                // картинки и экраны
        c = texture(uTex, vUv).rgb * (0.86 + 0.16 * uStrength);
      } else {
        vec3 N = normalize(vN), V = normalize(uEye - vW);
        if (dot(N, V) < 0.0) N = -N;
        if (uMode == 1) {                                                     // металл
          vec3 R = reflect(-V, N);
          float edge = pow(1.0 - max(dot(N, V), 0.0), 4.0);
          vec3 tint = mix(uColor, vec3(1.0), edge * 0.7);
          float glint = pow(max(dot(R, normalize(vec3(0.30, -0.55, 0.78))), 0.0), 48.0) * 2.2 + pow(max(dot(R, normalize(vec3(-0.65, 0.35, 0.45))), 0.0), 24.0) * 0.8;
          vec3 lin = tint * (room(R) * 0.92 + vec3(glint)) + uColor * 0.07 * (0.6 + 0.4 * N.z);
          lin *= 0.72 + 0.28 * smoothstep(uFloor, uFloor + 1.4, vW.z);       // у пола темнее
          c = film(lin);
        } else if (uMode == 3) {                                              // листья
          float sun = abs(dot(N, normalize(vec3(0.2, -0.35, 0.9))));
          c = film(uColor * (vec3(0.85, 0.80, 0.55) + vec3(2.1, 1.9, 1.1) * sun));
        } else if (uMode == 4) {                                              // движущееся матовое: простой свет
          float key = max(dot(N, normalize(vec3(0.35, -0.45, 0.82))), 0.0), fill = max(dot(N, normalize(vec3(-0.6, 0.3, 0.25))), 0.0);
          vec3 lin = uColor * (vec3(0.42, 0.36, 0.29) + vec3(1.25, 1.08, 0.86) * key + vec3(0.30, 0.32, 0.40) * fill);
          lin += vec3(0.05) * pow(max(dot(reflect(-V, N), normalize(vec3(0.2, -0.3, 0.9))), 0.0), 18.0);
          c = film(lin);
        } else if (uMode == 5) {                                              // светящееся
          c = film(uColor * uStrength + 0.012);
        } else if (uMode == 6) {                                              // стекло
          float rim = pow(1.0 - abs(dot(N, V)), 3.0);
          c = film(uColor * 0.5 + rim * 0.6); alpha = uAlpha + rim * 0.25;
        } else {                                                              // голограмма и искры
          c = film(uColor * uStrength * 0.55); alpha = uAlpha;
        }
      }
      if (uMode <= 4 && uMode != 2) {                                         // предметы отбрасывают тени на пол и друг на друга
        float flat_ = 1.0 - smoothstep(0.02, 0.35, vW.z - uFloor);
        c *= mix(vec3(1.0), vec3(0.45, 0.39, 0.35), shaded() * mix(0.70, 1.0, flat_) * uGrade);
      }
      if (uMode != 7) {                                                       // тёплая дымка даёт глубину
        float far = (1.0 - exp(-max(length(vW - uEye) - 3.0, 0.0) * mix(0.022, 0.020, uGrade))) * mix(0.20, 0.13, uGrade);
        c = mix(c, vec3(0.84, 0.70, 0.50), far);
      }
      o = vec4(c, alpha);
    }`;

  const VS_BEAM = `#version 300 es
    layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec2 t; uniform mat4 uViewProj; out vec3 vN; out vec3 vW; out vec2 vT;
    void main(){ vN = n; vW = p; vT = t; gl_Position = uViewProj * vec4(p, 1.0); }`;
  const FS_BEAM = `#version 300 es
    precision highp float; in vec3 vN; in vec3 vW; in vec2 vT; uniform vec3 uEye; uniform float uTime; out vec4 o;
    void main(){
      float face = pow(abs(dot(normalize(vN), normalize(uEye - vW))), 2.3);
      float streak = 0.78 + 0.22 * sin(vT.x * 43.0 + sin(vT.x * 17.0) * 2.0 + uTime * 0.23) * sin(vT.x * 11.0 - uTime * 0.15);
      float along = smoothstep(0.0, 0.08, vT.y) * (1.0 - 0.72 * vT.y);
      o = vec4(vec3(1.0, 0.88, 0.64), face * streak * along * 0.16);
    }`;
  const VS_DUST = `#version 300 es
    layout(location=0) in vec4 p; uniform mat4 uViewProj; uniform float uTime, uPixel; out float vA;
    void main(){
      float s = p.w * 6.283;
      vec3 q = p.xyz + vec3(sin(uTime * 0.13 + s * 3.0), cos(uTime * 0.11 + s * 5.0), sin(uTime * 0.07 + s * 7.0)) * 0.22;
      gl_Position = uViewProj * vec4(q, 1.0);
      gl_PointSize = clamp(uPixel * 16.0 / max(gl_Position.w, 0.6), 1.0, 4.5);
      vA = 0.18 + 0.30 * (0.5 + 0.5 * sin(uTime * 0.9 + s * 11.0));
    }`;
  const FS_DUST = `#version 300 es
    precision mediump float; in float vA; out vec4 o;
    void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; o = vec4(1.0, 0.90, 0.68, vA * (1.0 - d * 2.0)); }`;

  const VS_FULL = `#version 300 es
    out vec2 uv; void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); uv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
  const FS_BRIGHT = `#version 300 es
    precision mediump float; in vec2 uv; uniform sampler2D uTex; uniform float uLevel; out vec4 o;
    void main(){ vec3 c = texture(uTex, uv).rgb; float l = max(c.r, max(c.g, c.b)); o = vec4(c * smoothstep(uLevel, uLevel + 0.2, l), 1.0); }`;
  const FS_BLUR = `#version 300 es
    precision mediump float; in vec2 uv; uniform sampler2D uTex; uniform vec2 uStep; out vec4 o;
    void main(){
      vec3 c = texture(uTex, uv).rgb * 0.227;
      c += (texture(uTex, uv + uStep * 1.385).rgb + texture(uTex, uv - uStep * 1.385).rgb) * 0.316;
      c += (texture(uTex, uv + uStep * 3.231).rgb + texture(uTex, uv - uStep * 3.231).rgb) * 0.070;
      o = vec4(c, 1.0); }`;
  // глубина кадра превращается в положение точки; соседи, нависающие над ней, дают тень
  const FS_AO = `#version 300 es
    precision highp float; in vec2 uv; out vec4 o;
    uniform highp sampler2D uDepth; uniform vec4 uCam; uniform vec2 uLens, uPixel;     // uCam: tanH, tanV, сдвиг кадра
    float far_(vec2 at){ return uLens.y / (texture(uDepth, at).r * 2.0 - 1.0 + uLens.x); }
    vec3 point_(vec2 at){ float d = far_(at); vec2 n = at * 2.0 - 1.0; return vec3(n.x * uCam.x * d, (n.y * uCam.y + uCam.z) * d, -d); }
    void main(){
      vec3 p = point_(uv);
      if (-p.z > 60.0) { o = vec4(1.0, 1.0, 0.0, 1.0); return; }
      vec3 r = point_(uv + vec2(uPixel.x, 0.0)) - p, l = p - point_(uv - vec2(uPixel.x, 0.0));
      vec3 t = point_(uv + vec2(0.0, uPixel.y)) - p, b = p - point_(uv - vec2(0.0, uPixel.y));
      vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(b.z) ? t : b));
      float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
      float sum = 0.0, wideSum = 0.0;
      for (int i = 0; i < 18; i++) {
        bool wide = i >= 12;                                             // двенадцать проб рядом, шесть пошире
        float reach = wide ? 1.9 : 0.62;
        float k = wide ? (float(i - 12) + 0.6) / 6.0 : (float(i) + 0.6) / 12.0;
        float a = float(i) * 2.3999632 + turn;
        vec2 step_ = vec2(cos(a), sin(a)) * k * reach / (2.0 * vec2(uCam.x, uCam.y) * -p.z);
        step_ *= min(1.0, 0.16 / max(length(step_), 1e-5));
        vec3 v = point_(uv + step_) - p;
        float vv = dot(v, v), facing = max((dot(v, n) - 0.016 - 0.0022 * -p.z) / sqrt(vv + 0.0004), 0.0);
        float near_ = max(1.0 - vv / (reach * reach), 0.0);
        if (wide) wideSum += facing * near_; else sum += facing * near_;
      }
      float open_ = clamp(1.0 - sum / 12.0 * 2.5, 0.0, 1.0) * clamp(1.0 - wideSum / 6.0 * 1.25, 0.0, 1.0);
      o = vec4(open_, fract(-p.z), floor(-p.z) / 255.0, 1.0);
    }`;
  const FS_AOBLUR = `#version 300 es
    precision highp float; in vec2 uv; uniform sampler2D uTex; uniform vec2 uStep; out vec4 o;
    float deep(vec4 s){ return s.b * 255.0 + s.g; }
    void main(){
      vec4 c = texture(uTex, uv);
      float d = deep(c), total = c.r, weight = 1.0;
      for (int i = -3; i <= 3; i++) {
        if (i == 0) continue;
        vec4 s = texture(uTex, uv + uStep * float(i));
        float w = exp(-float(i * i) / 8.0) * exp(-abs(deep(s) - d) * 7.0 / (1.0 + d * 0.12));
        total += s.r * w; weight += w;
      }
      o = vec4(total / weight, c.g, c.b, 1.0);
    }`;
  const FS_MIX = `#version 300 es
    precision mediump float; in vec2 uv; uniform sampler2D uScene, uGlow, uWide, uAo; uniform float uAoOn; out vec4 o;
    void main(){
      vec3 c = texture(uScene, uv).rgb;
      if (uAoOn > 0.001) {
        float open_ = texture(uAo, uv).r, bright = smoothstep(0.86, 1.0, max(c.r, max(c.g, c.b)));   // огни не темнеют
        c *= mix(vec3(1.0), mix(mix(vec3(0.34, 0.26, 0.20), vec3(1.0), pow(open_, 1.15)), vec3(1.0), bright * 0.8), uAoOn);
      }
      vec3 g = texture(uGlow, uv).rgb * 0.30 + texture(uWide, uv).rgb * 0.38;
      c = vec3(1.0) - (vec3(1.0) - c) * (vec3(1.0) - g);                     // свечение складывается мягко, без пересвета
      c = mix(c, c * c * (3.0 - 2.0 * c), mix(0.16, 0.24, uAoOn));           // чуть больше контраста
      vec2 d = (uv - 0.5) * vec2(1.0, 0.82);
      c *= 1.0 - 0.20 * smoothstep(0.30, 0.68, length(d));
      o = vec4(c, 1.0); }`;

  function program(vs, fs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const uniforms = {};
    const count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) { const name = gl.getActiveUniform(p, i).name; uniforms[name] = gl.getUniformLocation(p, name); }
    return { p, u: uniforms };
  }

  // ---------------------------------------------------------------- загрузка
  async function fetchBuffer(url, onShare) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(url + ': ' + res.status);
    // content-length при сжатой передаче меньше настоящего размера, поэтому по нему только показываем ход загрузки
    const total = +res.headers.get('content-length') || 0;
    if (!res.body || !total) return res.arrayBuffer();
    const reader = res.body.getReader();
    const parts = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      got += value.length;
      onShare(Math.min(1, got / total));
    }
    return new Blob(parts).arrayBuffer();
  }

  function loadImage(url) {
    return new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error(url)); img.src = url; });
  }

  let prog = {};
  let beamMesh = null, dust = null, fullVao = null, targets = null;

  async function load() {
    data = await (await fetch(DIR + 'scene.json', { cache: 'no-cache' })).json();
    if (!petition) buildList();                                                      // список услуг должен открыться, даже если 3D не пойдёт
    if (!gl) throw new Error('Браузер не поддерживает WebGL2');
    const version = data.version || Date.now();
    const bin = await fetchBuffer(DIR + 'scene.bin?v=' + version, (s) => { $('progress').style.width = (s * 55).toFixed(0) + '%'; });
    const names = [...new Set(data.batches.filter((b) => b.texture).map((b) => b.texture))];
    let ready = 0;
    const images = Object.fromEntries(await Promise.all(names.map(async (n) => {
      const full = () => loadImage(DIR + n + '?v=' + version);
      // если лёгкого набора на сервере нет, берём обычный
      const img = await (lightSet && n.startsWith('light_') ? loadImage(DIR + 'small/' + n + '?v=' + version).catch(full) : full());
      $('progress').style.width = (55 + (++ready / names.length) * 45).toFixed(0) + '%';
      return [n, img];
    })));
    prog = { scene: program(VS_SCENE, FS_SCENE), beam: program(VS_BEAM, FS_BEAM), dust: program(VS_DUST, FS_DUST),
      bright: program(VS_FULL, FS_BRIGHT), blur: program(VS_FULL, FS_BLUR), mix: program(VS_FULL, FS_MIX),
      ao: program(VS_FULL, FS_AO), aoBlur: program(VS_FULL, FS_AOBLUR),
      shadow: program(VS_SCENE, `#version 300 es
        precision highp float; in vec2 vUv; in vec3 vN; in vec3 vW; uniform float uLow, uHigh;
        void main(){ if (vW.z < uLow || vW.z > uHigh) discard; }`) };
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    const textures = {};
    for (const [name, img] of Object.entries(images)) {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      textures[name] = t;
    }
    draws = data.batches.map((b) => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vertices = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
      gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(bin, b.vertex_offset, b.vertex_count * 12), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.SHORT, false, 12, 0);
      const pictured = b.kind === 'baked' || b.kind === 'art';
      if (pictured) { gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.UNSIGNED_SHORT, true, 12, 8); }
      else { gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.BYTE, true, 12, 8); }
      const indices = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
      const View = b.index_bytes === 4 ? Uint32Array : Uint16Array;
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new View(bin, b.index_offset, b.index_count), gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      const arm = /^arm(\d)_arc$/.exec(b.name);
      return { ...b, vao, tex: b.texture ? textures[b.texture] : null, arm: arm ? +arm[1] : -1, indexType: b.index_bytes === 4 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
    });
    buildBeams();
    buildShadows();
    fullVao = gl.createVertexArray();
    if (!petition) buildMap();
    else window.Petition.init({ data, state, tell, turnTo, embed });
    state.frame = state.from = state.to = data.entry;
    state.mode = 'ready';
    $('progress').style.width = '100%';
    $('enter').hidden = embed;
    tell('ready');
    if (wanted) prepare(wanted);
    report('ready', { seconds: +((performance.now() - opened) / 1000).toFixed(1), gpu: deviceName(), ua: navigator.userAgent.slice(0, 220), phone });
  }

  // ---------------------------------------------------------------- тени от предметов
  // Свет падает сверху слева и чуть спереди. Тень неподвижных предметов считается один раз, подвижных — каждый кадр.
  const SUN = (() => { const v = [-0.50, -0.30, 0.81], n = Math.hypot(...v); return v.map((x) => x / n); })();
  const SHADOW_SIZE = 2048;
  // стены, своды и сами полы тень не отбрасывают: иначе весь зал оказался бы под крышей
  const CASTS = (d) => ['baked', 'metal', 'foliage', 'lit'].includes(d.kind) && !['hall_walls', 'rot_shell', 'rot_floor'].includes(d.name);
  let shadow = null;

  function depthTarget(w, h, compare) {
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, w, h);
    const filter = compare ? gl.LINEAR : gl.NEAREST;
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    if (compare) { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); }
    const frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { frame, tex, w, h };
  }

  function lightMatrix() {
    const plan = data.plan, half = Math.max(plan.half_width, plan.rot_r) + 1;
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const unit = (a) => { const n = Math.hypot(...a) || 1; return a.map((v) => v / n); };
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const f = SUN.map((v) => -v), r = unit(cross(f, [0, 0, 1])), u = cross(r, f);
    const axes = [r, u, f], low = [1e9, 1e9, 1e9], high = [-1e9, -1e9, -1e9];
    for (const x of [-half, half]) for (const y of [-2, plan.rot_y + plan.rot_r + 1]) for (const z of [data.floor - 0.6, data.floor + 5.4]) {
      axes.forEach((a, i) => { const v = dot([x, y, z], a); low[i] = Math.min(low[i], v); high[i] = Math.max(high[i], v); });
    }
    const s = low.map((v, i) => 2 / (high[i] - v)), t = low.map((v, i) => -1 - s[i] * v);
    return new Float32Array([s[0] * r[0], s[1] * u[0], s[2] * f[0], 0, s[0] * r[1], s[1] * u[1], s[2] * f[1], 0,
      s[0] * r[2], s[1] * u[2], s[2] * f[2], 0, t[0], t[1], t[2], 1]);
  }

  function castInto(target, moving, clear) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame);
    gl.viewport(0, 0, target.w, target.h);
    if (clear) gl.clear(gl.DEPTH_BUFFER_BIT);
    const p = prog.shadow;
    gl.useProgram(p.p);
    gl.uniformMatrix4fv(p.u.uViewProj, false, shadow.matrix);
    gl.uniform1f(p.u.uLow, data.floor + 0.045);
    gl.uniform1f(p.u.uHigh, data.floor + 4.7);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.depthMask(true);
    const sample = trackSample(), a = Math.floor(sample), k = sample - a;
    const model = new Float32Array(16);
    for (const d of draws) {
      if (!CASTS(d) || !!d.node !== moving) continue;
      if (d.node && petition) gl.uniformMatrix4fv(p.u.uModel, false, window.Petition.nodeMatrix(d.node));
      else if (d.node) {
        const m0 = data.tracks[d.node][a], m1 = data.tracks[d.node][Math.min(a + 1, data.tracks[d.node].length - 1)];
        for (let n = 0; n < 16; n++) model[n] = m0[n] + (m1[n] - m0[n]) * k;
        gl.uniformMatrix4fv(p.u.uModel, false, model);
      } else gl.uniformMatrix4fv(p.u.uModel, false, IDENTITY);
      gl.uniform3fv(p.u.uMiddle, d.middle);
      gl.uniform3fv(p.u.uScale, d.scale);
      gl.bindVertexArray(d.vao);
      gl.drawElements(gl.TRIANGLES, d.index_count, d.indexType, 0);
    }
    gl.bindVertexArray(null);
  }

  function buildShadows() {
    shadow = { still: depthTarget(SHADOW_SIZE, SHADOW_SIZE, false), all: depthTarget(SHADOW_SIZE, SHADOW_SIZE, true), matrix: lightMatrix(), ready: false };
  }

  function updateShadows() {
    if (!shadow.ready) { castInto(shadow.still, false, true); shadow.ready = true; }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, shadow.still.frame);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, shadow.all.frame);
    gl.blitFramebuffer(0, 0, SHADOW_SIZE, SHADOW_SIZE, 0, 0, SHADOW_SIZE, SHADOW_SIZE, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    castInto(shadow.all, true, false);
  }

  // ---------------------------------------------------------------- лучи из куполов и пыль в них
  function buildBeams() {
    const mesh = [], motes = [];
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const sub = (a, b) => a.map((v, i) => v - b[i]);
    const unit = (a) => { const n = Math.hypot(...a) || 1; return a.map((v) => v / n); };
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    for (const beam of data.beams) {
      const axis = unit(sub(beam.to, beam.from));
      const side = unit(cross(axis, [1, 0, 0])), other = cross(axis, side);
      const ring = (t, a) => {
        const r = beam.r0 + (beam.r1 - beam.r0) * t;
        const n = side.map((v, i) => v * Math.cos(a) + other[i] * Math.sin(a));
        return { p: beam.from.map((v, i) => v + (beam.to[i] - v) * t + n[i] * r), n };
      };
      const around = 56, along = 10;
      for (let i = 0; i < around; i++) {
        for (let j = 0; j < along; j++) {
          const a0 = i / around * 2 * Math.PI, a1 = (i + 1) / around * 2 * Math.PI;
          const corners = [[j / along, a0, i / around], [j / along, a1, (i + 1) / around], [(j + 1) / along, a1, (i + 1) / around], [(j + 1) / along, a0, i / around]];
          for (const k of [0, 1, 2, 0, 2, 3]) {
            const [t, a, u] = corners[k], v = ring(t, a);
            mesh.push(...v.p, ...v.n, u, t);
          }
        }
      }
      for (let i = 0; i < 420; i++) {
        const t = rnd(), a = rnd() * 2 * Math.PI, reach = Math.sqrt(rnd()) * 0.92, v = ring(t, a);
        const core = beam.from.map((c, n) => c + (beam.to[n] - c) * t);
        motes.push(...core.map((c, n) => c + (v.p[n] - c) * reach), rnd());
      }
    }
    const make = (values, layout, stride) => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(values), gl.STATIC_DRAW);
      let at = 0;
      layout.forEach((size, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride * 4, at * 4); at += size; });
      gl.bindVertexArray(null);
      return { vao, count: values.length / stride };
    };
    beamMesh = make(mesh, [3, 3, 2], 8);
    dust = make(motes, [4], 4);
  }

  // ---------------------------------------------------------------- промежуточные картинки кадра
  function makeTexture(w, h) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  function makeTarget(w, h, { depth = false } = {}) {
    const frame = gl.createFramebuffer(), tex = makeTexture(w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    let zb = null;
    if (depth) {
      zb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, zb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, zb);
    }
    return { frame, tex, zb, w, h };
  }
  function buildTargets(w, h) {
    if (targets) {
      for (const t of targets.all) { gl.deleteFramebuffer(t.frame); if (t.tex) gl.deleteTexture(t.tex); if (t.zb) gl.deleteRenderbuffer(t.zb); if (t.color) gl.deleteRenderbuffer(t.color); }
    }
    const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    const msaa = { frame: gl.createFramebuffer(), color: gl.createRenderbuffer(), zb: gl.createRenderbuffer(), w, h };
    gl.bindFramebuffer(gl.FRAMEBUFFER, msaa.frame);
    gl.bindRenderbuffer(gl.RENDERBUFFER, msaa.color);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, msaa.color);
    gl.bindRenderbuffer(gl.RENDERBUFFER, msaa.zb);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, msaa.zb);
    const half = (v, n) => Math.max(1, Math.round(v / n));
    const t = {
      msaa,
      scene: makeTarget(w, h),
      mirror: makeTarget(half(w, 2), half(h, 2), { depth: true }),
      glowA: makeTarget(half(w, 4), half(h, 4)), glowB: makeTarget(half(w, 4), half(h, 4)),
      wideA: makeTarget(half(w, 8), half(h, 8)), wideB: makeTarget(half(w, 8), half(h, 8)),
      depth: depthTarget(w, h, false),
      aoA: makeTarget(half(w, 2), half(h, 2)), aoB: makeTarget(half(w, 2), half(h, 2)),
      w, h,
    };
    t.all = [t.msaa, t.scene, t.mirror, t.glowA, t.glowB, t.wideA, t.wideB, t.depth, t.aoA, t.aoB];
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return t;
  }

  // ---------------------------------------------------------------- камера
  function poseAt(frame) {
    const i = Math.min(data.poses.length - 1, Math.max(0, Math.floor(frame)));
    const j = Math.min(data.poses.length - 1, i + 1);
    const k = frame - Math.floor(frame);
    return data.poses[i].map((v, n) => v + (data.poses[j][n] - v) * k);
  }

  function multiply(a, b) {
    const m = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let row = 0; row < 4; row++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + row] * b[c * 4 + k]; m[c * 4 + row] = s; }
    return m;
  }

  function camera() {
    const [x, y, z, yaw0, tilt0, shift0] = poseAt(state.frame);
    const yaw = yaw0 + state.yaw;
    // при взгляде вверх-вниз сдвиг кадра плавно уступает обычному наклону
    const free = Math.min(1, Math.abs(state.pitch) / 0.25);
    const shiftTan = shift0 * 36 / data.lens * (1 - free);
    const tilt = tilt0 + Math.atan(shift0 * 36 / data.lens) * free + state.pitch;
    const aspect = canvas.width / canvas.height;
    let tanV = Math.max(18 / data.lens * 9 / 16, 0.36 / aspect);     // на узком экране показываем больше по высоте
    if (embed) {
      // стык с роликом сайта: на пороге кадр обрезан так же, как видео на весь экран, затем плавно расширяется
      const cover = Math.min(18 / data.lens * 9 / 16, 18 / data.lens / aspect);
      tanV = cover + (tanV - cover) * minJerk((state.frame - data.entry) / 60);
    }
    if (petition && window.Petition) tanV *= 1 + window.Petition.widen(state.frame);
    const tanH = tanV * aspect;
    const f = [Math.sin(yaw) * Math.cos(tilt), Math.cos(yaw) * Math.cos(tilt), Math.sin(tilt)];
    const r = [Math.cos(yaw), -Math.sin(yaw), 0];
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const eye = [x, y, z];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const view = [r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, eye), -dot(u, eye), dot(f, eye), 1];
    const near = 0.05, far = 220;
    const proj = [1 / tanH, 0, 0, 0, 0, 1 / tanV, 0, 0, 0, shiftTan / tanV, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0];
    const viewProj = multiply(proj, view);
    // та же камера, отражённая в полу
    const flip = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 2 * data.floor, 1];
    return { viewProj, mirror: multiply(viewProj, flip), eye, mirrorEye: [x, y, 2 * data.floor - z], yaw,
      lens: [(far + near) / (near - far), 2 * far * near / (near - far)], shape: [tanH, tanV, shiftTan] };
  }

  const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  function trackSample() {
    const count = Object.values(data.tracks)[0].length;
    const span = count - 1;
    let s = (state.clock * data.track_fps) % (span * 2);              // туда и обратно: без скачка на стыке
    if (s > span) s = span * 2 - s;
    return s;
  }

  // ---------------------------------------------------------------- кадр
  const SOLID = ['baked', 'art', 'metal', 'foliage', 'lit', 'emit'];

  let forcedGrade = null;
  const grade = () => forcedGrade ?? (embed ? minJerk((state.frame - data.entry) / 75) : 1);
  function seamShot(send) {
    forcedGrade = 0;
    state.frame = data.entry;
    if (petition) window.Petition.update(0);
    render();
    canvas.toBlob(send, 'image/png');
    forcedGrade = null;
  }

  function drawScene(viewProj, eye, { mirror = false, reflect = 0, res = [1, 1] } = {}) {
    const p = prog.scene;
    gl.useProgram(p.p);
    gl.uniformMatrix4fv(p.u.uViewProj, false, viewProj);
    gl.uniform3fv(p.u.uEye, eye);
    gl.uniform1f(p.u.uFloor, data.floor);
    gl.uniform1f(p.u.uMirror, mirror ? 1 : 0);
    gl.uniform1f(p.u.uReflect, reflect);
    gl.uniform2fv(p.u.uRes, res);
    gl.uniform1i(p.u.uTex, 0);
    gl.uniform1i(p.u.uRefl, 1);
    gl.uniform1i(p.u.uShadow, 2);
    gl.uniform1f(p.u.uShadowOn, state.quality >= 1 ? 1 : 0);
    gl.uniform1f(p.u.uGrade, grade());
    gl.uniform3fv(p.u.uSun, SUN);
    gl.uniformMatrix4fv(p.u.uLight, false, shadow.matrix);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, shadow.all.tex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, reflect > 0 ? targets.mirror.tex : null);
    gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    const sample = trackSample(), a = Math.floor(sample), k = sample - a;
    const model = new Float32Array(16);
    const passes = mirror ? [SOLID] : [SOLID, ['glass'], ['holo', 'spark']];
    passes.forEach((kinds, pass) => {
      if (pass === 1) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); }
      if (pass === 2) gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      for (const d of draws) {
        if (!kinds.includes(d.kind)) continue;
        let alpha = d.alpha ?? 1;
        if (d.kind === 'spark') {
          const level = data.sparks[d.arm]?.[a] ?? 0;
          if (level <= 0.02) continue;
          alpha = level * (0.55 + 0.45 * Math.random());
        }
        if (d.node && petition) gl.uniformMatrix4fv(p.u.uModel, false, window.Petition.nodeMatrix(d.node));
        else if (d.node) {
          const m0 = data.tracks[d.node][a], m1 = data.tracks[d.node][Math.min(a + 1, data.tracks[d.node].length - 1)];
          for (let n = 0; n < 16; n++) model[n] = m0[n] + (m1[n] - m0[n]) * k;
          gl.uniformMatrix4fv(p.u.uModel, false, model);
        } else gl.uniformMatrix4fv(p.u.uModel, false, IDENTITY);
        gl.uniform1i(p.u.uMode, MODE[d.kind]);
        gl.uniform3fv(p.u.uMiddle, d.middle);
        gl.uniform3fv(p.u.uScale, d.scale);
        gl.uniform3fv(p.u.uColor, d.color || [1, 1, 1]);
        gl.uniform1f(p.u.uStrength, d.strength ?? 0);
        gl.uniform1f(p.u.uAlpha, alpha);
        gl.uniform1f(p.u.uMetal, d.metal ?? 0);
        if (d.tex) gl.bindTexture(gl.TEXTURE_2D, d.tex);
        gl.bindVertexArray(d.vao);
        gl.drawElements(gl.TRIANGLES, d.index_count, d.indexType, 0);
      }
    });
    gl.depthMask(true);
  }

  function drawAir(cam, pixel) {
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    gl.useProgram(prog.beam.p);
    gl.uniformMatrix4fv(prog.beam.u.uViewProj, false, cam.viewProj);
    gl.uniform3fv(prog.beam.u.uEye, cam.eye);
    gl.uniform1f(prog.beam.u.uTime, state.clock);
    gl.bindVertexArray(beamMesh.vao);
    gl.drawArrays(gl.TRIANGLES, 0, beamMesh.count);
    gl.useProgram(prog.dust.p);
    gl.uniformMatrix4fv(prog.dust.u.uViewProj, false, cam.viewProj);
    gl.uniform1f(prog.dust.u.uTime, state.clock);
    gl.uniform1f(prog.dust.u.uPixel, pixel);
    gl.bindVertexArray(dust.vao);
    gl.drawArrays(gl.POINTS, 0, dust.count);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  function pass(program_, target, textures, set) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.frame : null);
    gl.viewport(0, 0, target ? target.w : canvas.width, target ? target.h : canvas.height);
    gl.useProgram(program_.p);
    textures.forEach(([name, tex], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(program_.u[name], i); });
    if (set) set(program_.u);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0);
  }

  const CLEAR = [0.93, 0.86, 0.73, 1];

  function render() {
    document.body.classList.toggle('reading', !$('panel').hidden);
    const dpr = Math.min(window.devicePixelRatio || 1, state.quality === 0 ? 1 : 1.5);
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    if (!targets || targets.w !== w || targets.h !== h) targets = buildTargets(w, h);
    const cam = camera();
    if (state.quality >= 1) updateShadows();
    gl.clearColor(...CLEAR);
    const reflect = state.quality >= 2 ? 1 : 0;
    if (reflect) {                                                    // сначала отражение: тот же зал из-под пола
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets.mirror.frame);
      gl.viewport(0, 0, targets.mirror.w, targets.mirror.h);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      drawScene(cam.mirror, cam.mirrorEye, { mirror: true });
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, targets.msaa.frame);
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    drawScene(cam.viewProj, cam.eye, { reflect, res: [w, h] });
    drawAir(cam, dpr);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, targets.msaa.frame);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, targets.scene.frame);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    if (state.quality >= 1) {                                         // глубина кадра — для затенения в углах
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, targets.depth.frame);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    }
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(fullVao);
    if (state.quality >= 1) {
      const T = targets;
      pass(prog.ao, T.aoA, [['uDepth', T.depth.tex]], (u) => {
        gl.uniform4f(u.uCam, cam.shape[0], cam.shape[1], cam.shape[2], 0);
        gl.uniform2fv(u.uLens, cam.lens);
        gl.uniform2f(u.uPixel, 1 / w, 1 / h);
      });
      pass(prog.aoBlur, T.aoB, [['uTex', T.aoA.tex]], (u) => gl.uniform2f(u.uStep, 1 / T.aoA.w, 0));
      pass(prog.aoBlur, T.aoA, [['uTex', T.aoB.tex]], (u) => gl.uniform2f(u.uStep, 0, 1 / T.aoA.h));
      // в зале заявок на пороге светлое стекло дверей не должно расплываться: свечение набирается по мере входа
      pass(prog.bright, T.glowA, [['uTex', T.scene.tex]], (u) => gl.uniform1f(u.uLevel, petition ? 0.97 - 0.17 * grade() : 0.80));
      pass(prog.blur, T.glowB, [['uTex', T.glowA.tex]], (u) => gl.uniform2f(u.uStep, 1 / T.glowA.w, 0));
      pass(prog.blur, T.glowA, [['uTex', T.glowB.tex]], (u) => gl.uniform2f(u.uStep, 0, 1 / T.glowA.h));
      pass(prog.blur, T.wideB, [['uTex', T.glowA.tex]], (u) => gl.uniform2f(u.uStep, 1.5 / T.wideA.w, 0));
      pass(prog.blur, T.wideA, [['uTex', T.wideB.tex]], (u) => gl.uniform2f(u.uStep, 0, 1.5 / T.wideA.h));
      pass(prog.mix, null, [['uScene', T.scene.tex], ['uGlow', T.glowA.tex], ['uWide', T.wideA.tex], ['uAo', T.aoA.tex]], (u) => gl.uniform1f(u.uAoOn, grade()));
    } else {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, targets.scene.frame);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    }
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (petition) window.Petition.place(cam, canvas); else placeSpots(cam);
  }

  // если кадры идут реже тридцати в секунду, по очереди отключаем отражения, затем свечение
  function watchSpeed(dt) {
    if (forced !== null || document.visibilityState !== 'visible' || state.quality === 0) return;
    state.frames += 1;
    if (state.frames < 30) return;                                    // первые кадры всегда медленные
    state.slow += dt > 0.036 ? 1 : 0;
    if (state.frames >= 150) {
      if (state.slow > 60) state.quality -= 1;
      state.frames = 30;
      state.slow = 0;
    }
  }

  // ---------------------------------------------------------------- разделы поверх картинки
  const spotEls = [];
  function placeSpots(cam) {
    if (!spotEls.length) {
      data.stations.forEach((st, i) => {
        const b = document.createElement('button');
        b.className = 'spot';
        b.innerHTML = '<i></i><span></span>';
        b.lastChild.textContent = st.title;
        b.addEventListener('click', () => openStation(i));
        b.hidden = true;
        $('spots').appendChild(b);
        spotEls.push(b);
      });
    }
    const front = frontStation(cam.yaw);
    const m = cam.viewProj;
    data.stations.forEach((st, i) => {
      const el = spotEls[i];
      // метки видны только на остановке, к которой относится раздел
      const here = state.mode === 'idle' && $('panel').hidden && (st.stop === 'table' ? atTable() : atCenter());
      const [x, y, top] = st.anchor;
      const z = st.stop === 'rotunda' ? top - 0.92 : top;               // метка у постамента, чтобы не закрывать экспонат
      const cx = m[0] * x + m[4] * y + m[8] * z + m[12], cy = m[1] * x + m[5] * y + m[9] * z + m[13], cw = m[3] * x + m[7] * y + m[11] * z + m[15];
      const visible = here && cw > 0.1 && Math.abs(cx / cw) < 0.86 && Math.abs(cy / cw) < 0.9;
      el.hidden = !visible;
      if (!visible) return;
      el.style.left = ((cx / cw + 1) / 2 * canvas.clientWidth).toFixed(1) + 'px';
      el.style.top = ((1 - cy / cw) / 2 * canvas.clientHeight).toFixed(1) + 'px';
      el.classList.toggle('side', i !== front);
    });
    caption(front);
  }

  const atTable = () => Math.abs(state.frame - data.table) < 1;
  const atCenter = () => Math.abs(state.frame - data.center) < 1;
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  function frontStation(yaw) {
    if (!atCenter()) return 0;
    let best = 1, gap = 9;
    data.stations.forEach((st, i) => {
      if (st.stop !== 'rotunda') return;
      const g = Math.abs(wrap(yaw - st.angle * DEG));
      if (g < gap) { gap = g; best = i; }
    });
    return best;
  }

  let lastCaption = '';
  function caption(front) {
    $('prev').style.visibility = state.mode === 'idle' && atTable() && !state.turn ? 'hidden' : '';     // от стола назад идти некуда
    let title, hint;
    if (state.mode === 'fly') { title = state.to === data.center ? 'К круглому залу' : state.to === data.table ? 'К столу с проектом' : ''; hint = 'Нажмите «Дальше», чтобы ускорить'; }
    else if (atCenter() && Math.abs(wrap(poseAt(state.frame)[3] + state.yaw - Math.PI)) < 26 * DEG) { title = 'Выход'; hint = 'Позади — путь, которым мы пришли'; }
    else { title = data.stations[front].title; hint = (canvas.clientWidth > 720 ? 'Тяните мышью или пальцем, чтобы осмотреться · ' : '') + (front + 1) + ' из ' + data.stations.length; }
    const text = title + '|' + hint;
    if (text === lastCaption) return;
    lastCaption = text;
    $('capTitle').textContent = title;
    $('capHint').textContent = hint;
  }

  function openStation(i) {
    const st = data.stations[i];
    $('panelTitle').textContent = st.title;
    $('panelText').textContent = st.text;
    $('requestNote').hidden = true;
    $('panel').hidden = false;
    // на широком экране справа открывается окно, поэтому раздел уводим левее середины кадра
    if (st.stop === 'rotunda' && atCenter()) turnTo(st.angle * DEG + (canvas.clientWidth > 720 ? 0.22 : 0));
    state.station = i;
  }

  // ---------------------------------------------------------------- движение
  function turnTo(yaw, done) {
    const base = poseAt(state.frame)[3];
    const delta = wrap(yaw - (base + state.yaw));
    const seconds = 0.5 + Math.abs(delta) / (65 * DEG) * 0.9;
    state.turn = { from: state.yaw, delta, pitch: state.pitch, t: 0, seconds, done };
  }

  function flyTo(frame, done) {
    $('panel').hidden = true;
    state.from = state.frame;
    state.to = frame;
    state.speed = petition ? 1 : frame < state.frame ? FLY * 1.2 : FLY;     // назад чуть быстрее
    state.after = done || null;
    state.turn = null;
    state.mode = 'fly';
  }

  function goStation(i) {
    const st = data.stations[i];
    state.station = i;
    $('panel').hidden = true;
    const face = () => { if (st.stop === 'rotunda') turnTo(st.angle * DEG); };
    const stopFrame = st.stop === 'table' ? data.table : data.center;
    if (Math.abs(state.frame - stopFrame) < 1) { if (st.stop === 'rotunda') face(); else turnTo(poseAt(data.table)[3]); return; }
    // перед перелётом возвращаем взгляд по ходу маршрута
    const go = () => flyTo(stopFrame, face);
    if (state.mode === 'idle' && Math.abs(wrap(state.yaw)) > 0.05) turnTo(poseAt(state.frame)[3], go); else go();
  }

  function step(dir) {
    if (petition) return;                                           // в зале заявок одна остановка — у доски
    if (state.mode === 'hold') return;
    if (state.mode === 'fly') { state.speed = Math.sign(dir) === Math.sign(state.to - state.from) ? FLY * 2 : state.speed; return; }
    const here = atCenter() ? frontStation(poseAt(state.frame)[3] + state.yaw) : 0;
    const current = state.turn ? state.station : here;
    const n = data.stations.length;
    let next = current + dir;
    if (next >= n) next = 1;                                         // по кругу внутри круглого зала
    if (next < 0) return;
    goStation(next);
  }

  function tick(now) {
    const raw = state.last ? (now - state.last) / 1000 : 0;
    const dt = Math.min(0.1, raw);
    state.last = now;
    if (data && state.mode !== 'load' && !state.paused) {
      state.clock += dt;
      watchSpeed(dt);
      measure(now, raw);
      if (state.mode === 'fly') {
        const dir = Math.sign(state.to - state.frame);
        state.frame += dir * dt * data.fps * state.speed;
        const ease = Math.exp(-dt * 2.6);
        state.yaw = wrap(state.yaw) * ease;
        state.pitch *= ease;
        if ((dir >= 0 && state.frame >= state.to) || (dir < 0 && state.frame <= state.to)) {
          state.frame = state.to;
          state.mode = 'idle';
          state.yaw = wrap(state.yaw);
          const done = state.after;
          state.after = null;
          if (done) done();
        }
      } else if (state.turn) {
        const t = state.turn;
        t.t += dt;
        const k = minJerk(t.t / t.seconds);
        state.yaw = t.from + t.delta * k;
        state.pitch = t.pitch * (1 - k);
        if (k >= 1) { state.turn = null; if (t.done) t.done(); }
      } else if (state.mode === 'idle' && !drag && Math.abs(velocity) > 0.02) {
        state.yaw += velocity * dt;                                  // взгляд докручивается по инерции
        velocity *= Math.exp(-dt * 4);
      }
      if (petition) window.Petition.update(dt);
      render();
      if (state.announce) { tell(state.announce); state.announce = null; }
    }
    window.requestAnimationFrame(tick);
  }

  // на слабом телефоне браузер может отобрать у страницы видеопамять — говорим об этом и даём список
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    state.mode = 'load';
    $('loader').classList.remove('gone');
    $('enter').hidden = true;
    ['top', 'prev', 'next', 'caption', 'panel', 'map'].forEach((id) => { $(id).hidden = true; });
    $('spots').hidden = true;
    document.querySelector('#loader .note').textContent = '3D остановилось: устройству не хватило памяти. Обновите страницу или откройте простую версию списком.';
    tell('failed', { error: 'context-lost' });
    report('context-lost');
  });

  // замер для проверки: сколько миллисекунд видеокарта тратит на один кадр
  function bench(count = 40, quality = state.quality) {
    const keep = state.quality, pixel = new Uint8Array(4);
    state.quality = quality;
    const finish = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);   // ждём, пока кадр действительно досчитан
    for (let i = 0; i < 4; i++) { render(); finish(); }
    const times = [];
    for (let i = 0; i < count; i++) {
      const started = performance.now();
      state.clock += 1 / 60;
      render();
      finish();
      times.push(performance.now() - started);
    }
    state.quality = keep;
    times.sort((a, b) => a - b);
    return { median: +times[times.length >> 1].toFixed(1), slow: +times[Math.floor(times.length * 0.9)].toFixed(1), size: [canvas.width, canvas.height] };
  }

  // ---------------------------------------------------------------- управление
  let drag = null, velocity = 0;
  canvas.addEventListener('pointerdown', (e) => {
    if (state.mode !== 'idle') return;
    drag = { x: e.clientX, y: e.clientY, at: performance.now() };
    velocity = 0;
    state.turn = null;
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('dragging');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const perPixel = 1.25 / canvas.clientWidth;                      // на всю ширину экрана — около 70 градусов
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y, now = performance.now();
    state.yaw -= dx * perPixel;                                      // тянем зал за собой, как панораму
    state.pitch = Math.max(-0.42, Math.min(1.0, state.pitch + dy * perPixel));
    velocity = -dx * perPixel / Math.max(0.016, (now - drag.at) / 1000);
    drag = { x: e.clientX, y: e.clientY, at: now };
  });
  const release = () => {
    // если палец остановили и только потом отпустили, взгляд дальше не плывёт
    velocity = drag && performance.now() - drag.at < 90 ? Math.max(-2.5, Math.min(2.5, velocity)) : 0;
    drag = null;
    canvas.classList.remove('dragging');
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  let wheelSum = 0, wheelAt = 0;
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const now = performance.now();
    if (now - wheelAt < 900) return;
    wheelSum += e.deltaY;
    if (Math.abs(wheelSum) > 60 && state.mode !== 'ready' && state.mode !== 'hold') { step(Math.sign(wheelSum)); wheelSum = 0; wheelAt = now; }
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const open = ['panel', 'map', 'list'].filter((id) => !$(id).hidden);
      open.forEach((id) => { $(id).hidden = true; });
      if (!open.length) tell('exit');
      return;
    }
    if (state.mode !== 'idle' && state.mode !== 'fly') return;
    if (e.key === 'ArrowUp' || e.key === 'PageUp') step(-1);
    else if (e.key === 'ArrowDown' || e.key === 'PageDown') step(1);
    else if (e.key === 'ArrowLeft' && state.mode === 'idle') turnTo(poseAt(state.frame)[3] + state.yaw - 45 * DEG);
    else if (e.key === 'ArrowRight' && state.mode === 'idle') turnTo(poseAt(state.frame)[3] + state.yaw + 45 * DEG);
  });

  function showControls() {
    $('loader').classList.add('gone');
    (petition ? ['top'] : ['top', 'prev', 'next', 'caption']).forEach((id) => { $(id).hidden = false; });
  }
  $('enter').addEventListener('click', () => { showControls(); flyTo(data.table); });

  // ---------------------------------------------------------------- связь со страницей сайта
  let wanted = null;                                                  // просьба показать зал, пришедшая во время загрузки
  function tell(type, extra = {}) {
    if (embed) window.parent.postMessage({ source: 'avetech-hall', type, ...extra }, location.origin);
  }
  // встать в начальную точку и нарисовать неподвижный кадр: 'entry' — порог (конец ролика), 'table' — стол
  function prepare(at) {
    wanted = at;
    if (!data || state.mode === 'load') return;
    wanted = null;
    ['panel', 'map', 'list'].forEach((id) => { $(id).hidden = true; });
    drag = null; velocity = 0;
    Object.assign(state, { mode: 'hold', frame: at === 'table' ? data.table : data.entry, station: 0, yaw: 0, pitch: 0, turn: null,
      after: null, paused: false, announce: 'drawn' });
    showControls();
  }
  function go() {
    if (state.mode !== 'hold') return;
    if (Math.abs(state.frame - data.table) < 1) state.mode = 'idle'; else flyTo(data.table);
    canvas.tabIndex = -1;
    canvas.focus({ preventScroll: true });
  }
  if (embed) {
    document.body.classList.add('embed');
    $('back').hidden = $('cta').hidden = false;
    $('back').addEventListener('click', () => tell('exit'));
    $('cta').addEventListener('click', () => tell('request', { title: '' }));
    window.addEventListener('message', (e) => {
      if (e.origin !== location.origin || e.source !== window.parent || !e.data || e.data.source !== 'avetech-site') return;
      if (e.data.type === 'prepare') { if (petition) window.Petition.setup(e.data.form); prepare(e.data.at); }
      else if (e.data.type === 'go') go();
      else if (e.data.type === 'pause') state.paused = true;
    });
  }
  $('next').addEventListener('click', () => step(1));
  $('prev').addEventListener('click', () => step(-1));
  $('request').addEventListener('click', () => {
    if (embed) tell('request', { title: $('panelTitle').textContent }); else $('requestNote').hidden = false;
  });
  document.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => { $(b.dataset.open).hidden = false; if (b.dataset.open === 'map') markMap(); }));
  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => { b.closest('section').hidden = true; }));

  // ---------------------------------------------------------------- список и карта
  function buildList() {
    $('listItems').innerHTML = '';
    for (const st of data.stations) {
      const li = document.createElement('li');
      const t = document.createElement('strong'), p = document.createElement('span');
      t.textContent = st.title;
      p.textContent = st.text;
      li.append(t, p);
      $('listItems').appendChild(li);
    }
  }

  function pick(i) {
    $('map').hidden = true;
    if (state.mode === 'ready') $('enter').click();
    goStation(i);
  }

  const SVG = 'http://www.w3.org/2000/svg';
  function el(tag, attrs, parent) {
    const node = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    parent.appendChild(node);
    return node;
  }
  let hereMark = null;
  function buildMap() {
    const svg = $('mapSvg'), p = data.plan;
    svg.innerHTML = '';
    // на карте глубина здания идёт слева направо: (x, y) модели → (y, x) листа
    const far = p.rot_y + p.rot_r;
    svg.setAttribute('viewBox', `-2 ${-p.rot_r - 1.4} ${far + 4} ${2 * p.rot_r + 2.8}`);
    const wall = '#6a573f', floor = '#2c2218';
    el('rect', { x: 0, y: -p.half_width, width: p.end + 0.7, height: 2 * p.half_width, fill: floor, stroke: wall, 'stroke-width': .6 }, svg);
    el('circle', { cx: p.rot_y, cy: 0, r: p.rot_r + .3, fill: floor, stroke: wall, 'stroke-width': .6 }, svg);
    el('rect', { x: p.end - .4, y: -2.9, width: 1.8, height: 5.8, fill: floor }, svg);
    el('rect', { x: p.landing, y: -p.stair_half, width: p.stair_end - p.landing, height: 2 * p.stair_half, fill: '#3d3022' }, svg);
    for (const side of [-1, 1]) {
      for (const y of p.columns_y) el('circle', { cx: y, cy: side * (p.inner - .48), r: .42, fill: wall }, svg);
      el('rect', { x: p.portal_y - .45, y: side > 0 ? p.portal_in : -p.portal_out, width: .9, height: p.portal_out - p.portal_in, fill: '#c98c34' }, svg);
    }
    for (const a of p.column_angles) el('circle', { cx: p.rot_y + p.col_r * Math.cos(a * DEG), cy: p.col_r * Math.sin(a * DEG), r: .45, fill: wall }, svg);
    el('circle', { cx: p.holo[1], cy: p.holo[0], r: .8, fill: '#3f86d6' }, svg);
    hereMark = el('path', { fill: 'rgba(255,200,110,.28)', stroke: '#ffd08a', 'stroke-width': .1 }, svg);
    data.stations.forEach((st, i) => {
      const x = st.stop === 'table' ? p.holo[1] : p.rot_y + (p.rot_r - 1.5) * Math.cos(st.angle * DEG);
      const y = st.stop === 'table' ? p.holo[0] : (p.rot_r - 1.5) * Math.sin(st.angle * DEG);
      const g = el('g', { class: 'pin', tabindex: 0, role: 'button', 'aria-label': st.title }, svg);
      el('circle', { cx: x, cy: y, r: 1 }, g);
      el('text', { x, y }, g).textContent = i + 1;
      g.addEventListener('click', () => pick(i));
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') pick(i); });
    });
    // те же места кнопками под картой
    $('mapLegend').innerHTML = '';
    data.stations.forEach((st, i) => {
      const li = document.createElement('li'), b = document.createElement('button'), n = document.createElement('b');
      n.textContent = i + 1;
      b.append(n, document.createTextNode(st.title));
      b.addEventListener('click', () => pick(i));
      li.appendChild(b);
      $('mapLegend').appendChild(li);
    });
  }
  function markMap() {
    if (!hereMark || !data) return;
    const [x, y] = poseAt(state.frame);
    const yaw = poseAt(state.frame)[3] + state.yaw;
    const ray = (a) => `${y + 5 * Math.cos(yaw + a)} ${x + 5 * Math.sin(yaw + a)}`;
    hereMark.setAttribute('d', `M ${y} ${x} L ${ray(-0.54)} L ${ray(0.54)} Z`);
  }

  window.__hall = { state, get data() { return data; }, goStation, step, bench, seamShot };     // для проверки из консоли
  window.requestAnimationFrame(tick);
  load().catch((err) => {
    console.error(err);
    const note = document.querySelector('#loader .note');
    note.textContent = '3D не загрузилось: ' + err.message + '. Откройте простую версию списком.';
    tell('failed', { error: String(err.message).slice(0, 200) });
    report('failed', { error: String(err.message).slice(0, 300), ua: navigator.userAgent.slice(0, 220) });
  });
})();
