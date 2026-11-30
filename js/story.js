/* Пролог: прокрутка ведёт техно-руку (js/nanobots.js): наноботы слетаются из букв и впаиваются в броню.
   Вокруг неё кружат живые фигуры из наноботов, над ладонью растёт глобус, в финале техно-рука касается
   человеческой. Фигуры, глобус и вторую руку собирает рой (js/storyswarm.js). */
window.Story = (() => {
  const G = GFX;
  const $ = s => document.querySelector(s);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = $('#story'), canvas = $('#storyCanvas'), scroller = $('#storyScroll');
  const holdBtn = $('#hold'), tipBox = $('#coinTip'), yearBox = $('#year'), marker = $('#eraMark'), hint = $('#storyHint');
  const lines = [...document.querySelectorAll('#story .line')];
  const flash = () => { const f = $('#flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); };

  let gl, rig, ready = false, running = false, done = false, onDone = null;
  const P = {}, M = {};
  let p = 0, last = 0, holding = false, charge = 0, burstAt = null, chapter = 0, hot = null, picks = [];
  const mouse = { x: 0, y: 0, sx: 0, sy: 0, px: -1, py: -1 };
  const swarm = StorySwarm.create({ canvas: $('#storySwarm'), labels: $('#swarmLabels'), reduced, scroller,
    onPick: zone => { Sound.click(); finish(zone); } });
  let skin = null, surfaces = {}, bots = null, sourcesFor = '', coinSpots = [];

  /* ---------- прокрутка по этапам ----------
     Одно движение колеса, свайп или клавиша ведут ровно на один этап. Переход идёт сам, неторопливо и всегда
     полностью, а на этапе сцена стоит и живёт, пока зритель не двинется дальше: смысл не пролетает мимо. */
  const STAGES = [
    { p: 0, title: 'Рим не пал' },
    { p: .335, title: 'Всё, что вы задумали, можно построить' },
    { p: .640, title: 'От идеи одного человека до задач целой страны' },
    { p: .975, title: 'Ваш замысел — наш город' },
  ];
  const TRAVEL = [6.6, 5.8, 6.4];                       // секунды перехода между соседними этапами
  let stage = 0, move = null, restedAt = 0, stepDots = null;

  function goTo(index) {
    index = Math.max(0, Math.min(STAGES.length - 1, index));
    const to = STAGES[index].p, from = p;
    if (done || burstAt || (index === stage && (move || Math.abs(to - from) < .002))) return;
    const low = Math.min(from, to), high = Math.max(from, to);
    let seconds = 0;
    TRAVEL.forEach((time, i) => {
      const a = STAGES[i].p, b = STAGES[i + 1].p;
      seconds += time * Math.max(0, Math.min(high, b) - Math.max(low, a)) / (b - a);
    });
    if (to < from) seconds *= .62;                      // назад — быстрее: это уже знакомо
    move = { from, to, t: 0, seconds: reduced ? .05 : Math.max(1.2, Math.min(9, seconds)) };
    stage = index;
    showStage();
  }
  /* один шаг на одно движение; пока идёт переход (и чуть после) новые движения не считаются */
  function step(direction) {
    if (!running || done || burstAt || move || performance.now() - restedAt < 420) return;
    goTo(stage + direction);
  }
  function advance(dt) {
    if (!move) return p;
    move.t = Math.min(1, move.t + dt / move.seconds);   // dt ограничен: на слабом устройстве переход не перескакивает
    const u = move.t, ease = G.lerp(u, .5 - .5 * Math.cos(Math.PI * u), .62);
    const value = move.from + (move.to - move.from) * ease;
    if (u >= 1) { move = null; restedAt = performance.now(); showStage(); }
    return value;
  }
  function showStage() {
    stepDots?.forEach((dot, i) => {
      dot.classList.toggle('on', i === stage);
      dot.setAttribute('aria-current', i === stage ? 'step' : 'false');
    });
    root.classList.toggle('moving', !!move);
  }
  function buildSteps() {
    const nav = $('#storySteps');
    stepDots = STAGES.map((item, i) => {
      const dot = document.createElement('button');
      dot.type = 'button'; dot.title = item.title; dot.setAttribute('aria-label', 'Этап ' + (i + 1) + ': ' + item.title);
      dot.addEventListener('click', () => { Sound.click(); goTo(i); });
      nav.append(dot);
      return dot;
    });
  }

  /* ---------- poses: curl of three joints for five fingers (thumb is last), spread, wrist ---------- */
  const POSE = {
    fist:    { c: [[.9, 1.1, .8], [1.0, 1.2, .8], [1.05, 1.2, .8], [1.1, 1.2, .8], [.42, .5, .55]], s: [0, 0, 0, 0, 0], w: 0 },
    reach:   { c: [[.05, .13, .07], [.18, .27, .14], [.27, .34, .17], [.31, .34, .18], [.06, .14, .16]], s: [-.04, 0, .03, .07, .04], w: -.12 },
    elegant: { c: [[.01, .10, .06], [.16, .23, .12], [.26, .30, .15], [.22, .24, .14], [.04, .09, .10]], s: [-.04, 0, .02, .09, .02], w: .16 },
    offer:   { c: [[.12, .19, .10], [.19, .26, .13], [.25, .31, .15], [.30, .33, .17], [.00, .11, .10]], s: [-.05, 0, .04, .11, .08], w: .16 },
    touch:   { c: [[.02, .07, .04], [.28, .40, .20], [.40, .50, .24], [.46, .52, .26], [.16, .21, .18]], s: [-.01, 0, .01, .03, -.02], w: .22 },
    receive: { c: [[.11, .16, .09], [.18, .27, .14], [.29, .40, .19], [.38, .45, .22], [.09, .17, .13]], s: [-.01, 0, .02, .06, .04], w: -.18 },
  };
  const blendPose = (a, b, t) => ({
    c: a.c.map((f, i) => f.map((v, k) => G.lerp(v, b.c[i][k], t))),
    s: a.s.map((v, i) => G.lerp(v, b.s[i], t)),
    w: G.lerp(a.w, b.w, t),
  });

  /* ---------- the path of the marble hand ---------- */
  const KEYS = [
    { p: 0.00, pose: 'reach', pos: [.85, -1.30, .6], f: [.12, .80, .58], n: [-.42, -.50, .76] },
    { p: 0.09, pose: 'reach', pos: [.85, -1.30, .6], f: [.12, .80, .58], n: [-.42, -.50, .76] },
    { p: 0.23, pose: 'reach', pos: [.85, -1.30, .6], f: [.12, .80, .58], n: [-.42, -.50, .76] },
    { p: 0.37, pose: 'elegant', pos: [.05, -.72, .2], f: [.78, .62, .08], n: [-.22, .16, -.96] },
    { p: 0.53, pose: 'offer', pos: [-.60, -1.50, .2], f: [.82, .22, -.34], n: [-.12, .84, .52] },
    { p: 0.66, pose: 'offer', pos: [-.35, -1.55, .2], f: [.66, .22, -.60], n: [.10, .86, .48] },
    { p: 0.84, pose: 'touch', tip: [-.50, .06, 0], f: [1, .13, .04], n: [.06, -.60, .80] },
    { p: 1.00, pose: 'touch', tip: [-.21, .02, 0], f: [1, .06, .02], n: [.06, -.60, .80] },
  ];

  function bones(pose, t) {
    const list = new Array(17);
    list[0] = G.identity();
    list[1] = G.about(rig.wrist, [1, 0, 0], pose.w);
    rig.fingers.forEach((f, i) => {
      let parent = list[1];
      for (let k = 0; k < 3; k++) {
        const idle = reduced ? 0 : .028 * Math.sin(t * 1.25 + i * .95 + k * .55);
        let local = G.about(f.joints[k], f.axes[k], pose.c[i][k] + idle);
        if (k === 0) local = G.mul(G.about(f.joints[0], [0, 0, 1], pose.s[i]), local);
        parent = G.mul(parent, local);
        list[2 + i * 3 + k] = parent;
      }
    });
    return list;
  }
  const flatten = list => { const out = new Float32Array(17 * 16); list.forEach((m, i) => out.set(m, i * 16)); return out; };
  const indexTip = list => G.point(list[4], rig.fingers[0].tip);

  /* world position of the hand for a key: either given, or so that the index fingertip lands on a point */
  function placeKey(key, quat, tipLocal, tip = key.tip) {
    if (!tip) return key.pos;
    return G.sub(tip, G.point(G.fromQuat(quat, [0, 0, 0]), tipLocal));
  }

  function mainHand(t, narrow) {
    let i = 0;
    while (i < KEYS.length - 2 && p > KEYS[i + 1].p) i++;
    const a = KEYS[i], b = KEYS[i + 1];
    const k = G.sstep(a.p, b.p, p);
    const pose = blendPose(POSE[a.pose], POSE[b.pose], k);
    const list = bones(pose, t);
    const qa = G.aim(a.f, a.n), qb = G.aim(b.f, b.n);
    const quat = G.slerp(qa, qb, k);
    const close = charge * .165;
    const posFor = (key, q) => {
      const local = indexTip(bones(POSE[key.pose], t));
      return placeKey(key, q, local, key.tip ? [key.tip[0] + close, key.tip[1], key.tip[2]] : null);
    };
    const pos = G.mix3(posFor(a, qa), posFor(b, qb), k);
    pos[0] *= narrow < 1 ? .55 + .45 * (a.tip || b.tip ? 1 : narrow) : 1;
    const wake = G.sstep(.08, .22, p);                       // пока боты летят из букв, рука не качается за мышью
    pos[0] += mouse.sx * .16 * wake;
    pos[1] += (reduced ? 0 : Math.sin(t * .8) * .045) - mouse.sy * .10 * wake;
    const sway = G.mul(G.rotation([0, 1, 0], mouse.sx * .16 * wake), G.rotation([1, 0, 0], mouse.sy * .10 * wake));
    const turned = G.mul(sway, G.fromQuat(quat, [0, 0, 0]));
    turned[12] = pos[0]; turned[13] = pos[1]; turned[14] = pos[2];
    return { model: turned, list };
  }

  /* the living hand is the same sculpture, mirrored and dressed in skin */
  function livingHand(t) {
    const enter = G.sstep(.705, .87, p);
    if (enter <= 0) return null;
    const list = bones(POSE.receive, t + 2.3);
    const quat = G.aim([1, .30, -.02], [.10, -.28, .95]);
    const tip = [-.21 + charge * .165, -.05, .04];
    const pos = placeKey({}, quat, indexTip(list), tip);
    pos[1] += reduced ? 0 : Math.sin(t * .8 + 1.7) * .035;
    const own = G.fromQuat(quat, pos);
    const mirror = G.compose([-1, 0, 0], [0, 1, 0], [0, 0, 1]);
    return { model: G.mul(mirror, own), list, alpha: 1 };
  }

  /* поверхность руки в нужный момент прокрутки: из неё рой складывает свою руку точно на том же месте */
  function surfaceOf(hand) {
    const { vertices, index } = skin, count = vertices.length / 14;
    const position = new Float32Array(count * 3), normal = new Float32Array(count * 3), m = new Float32Array(16);
    for (let i = 0; i < count; i++) {
      const o = i * 14, finger = vertices[o + 10], base = finger > -.5 ? 2 + Math.round(finger) * 3 : 0;
      const parts = finger > -.5 ? [[1, vertices[o + 6]], [base, vertices[o + 7]], [base + 1, vertices[o + 8]], [base + 2, vertices[o + 9]]] : [[1, vertices[o + 6]], [0, vertices[o + 7]]];
      m.fill(0);
      for (const [bone, weight] of parts) if (weight) for (let k = 0; k < 16; k++) m[k] += hand.list[bone][k] * weight;
      const full = G.mul(hand.model, m);
      for (let k = 0; k < 3; k++) {
        position[i * 3 + k] = full[k] * vertices[o] + full[4 + k] * vertices[o + 1] + full[8 + k] * vertices[o + 2] + full[12 + k];
        normal[i * 3 + k] = full[k] * vertices[o + 3] + full[4 + k] * vertices[o + 4] + full[8 + k] * vertices[o + 5];
      }
    }
    return { position, normal, index };
  }
  function at(moment, make) {
    const keep = [p, charge, mouse.sx, mouse.sy];
    p = moment; charge = 0; mouse.sx = 0; mouse.sy = 0;
    const value = make();
    [p, charge, mouse.sx, mouse.sy] = keep;
    return value;
  }
  /* поверхность человеческой руки: считается один раз, когда впервые нужна */
  function surface() {
    surfaces.human ??= at(.9, () => surfaceOf(livingHand(0)));
    return surfaces.human;
  }

  /* очертания руки на экране: за ними прячутся фигуры, пролетающие сзади */
  function outline(hand, screen, perUnit) {
    const caps = new Float32Array(80), radius = new Float32Array(20);
    let n = 0;
    const add = (a, b, r) => {
      const s = screen(a), q = screen(b);
      caps.set([s[0], s[1], q[0], q[1]], n * 4); radius[n] = r * perUnit((s[2] + q[2]) / 2); n++;
    };
    const point = (bone, v) => G.point(G.mul(hand.model, hand.list[bone]), v);
    rig.fingers.forEach((f, i) => {
      for (let k = 0; k < 3 && n < 17; k++) add(point(2 + i * 3 + k, f.joints[k]), point(2 + i * 3 + k, k < 2 ? f.joints[k + 1] : f.tip), i === 4 ? .26 : .20);
    });
    add(point(1, rig.wrist), point(1, rig.fingers[0].joints[0]), .62);
    add(point(1, rig.wrist), point(1, rig.fingers[3].joints[0]), .58);
    add(point(1, rig.wrist), point(1, [-.15, -3.4, 0]), .66);
    return { caps, radius, count: n };
  }

  /* ---------- static geometry ---------- */
  function dustPoints() {
    const data = [];
    for (let i = 0; i < 260; i++) data.push(Math.random() * 16 - 8, Math.random() * 10 - 5, Math.random() * 9 - 5, Math.random(), Math.random());
    return new Float32Array(data);
  }
  /* the world the stone and bronze reflect: sky, a low warm sun and the city itself */
  function envCanvas(city) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 128;
    const g = c.getContext('2d');
    const sky = g.createLinearGradient(0, 0, 0, 128);
    [[0, '#6f8bb6'], [.30, '#c9d3dd'], [.47, '#ffe6b4'], [.60, '#a98657'], [.78, '#4d3a24'], [1, '#2a1f14']].forEach(([s, col]) => sky.addColorStop(s, col));
    g.fillStyle = sky; g.fillRect(0, 0, 256, 128);
    g.globalAlpha = .75; g.filter = 'blur(2px)';
    g.drawImage(city, 0, 700, 2000, 1000, 0, 56, 256, 46);
    g.globalAlpha = 1; g.filter = 'blur(7px)';
    g.fillStyle = 'rgba(38,26,16,.62)'; g.fillRect(8, 28, 34, 74); g.fillRect(186, 48, 22, 60);
    g.fillStyle = '#fffdf2'; g.beginPath(); g.ellipse(159, 37, 15, 11, 0, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,238,205,.95)'; g.fillRect(84, 18, 9, 62); g.fillRect(226, 24, 15, 40);
    g.filter = 'none';
    return c;
  }
  function blurred(city) {
    const c = document.createElement('canvas');
    c.width = c.height = 640;
    const g = c.getContext('2d');
    g.filter = 'blur(4px)';
    g.drawImage(city, -6, -6, 652, 652);
    return c;
  }
  const image = src => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('Не загрузился файл ' + src)); im.src = src; });

  async function load() {
    gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('Браузер без WebGL 2');
    const get = async url => { const r = await fetch(url); if (!r.ok) throw new Error('Не загрузился файл ' + url); return r; };
    const [meta, buffer, city, layout] = await Promise.all([get('assets/hand.json?v=tech1').then(r => r.json()), get('assets/hand.bin?v=tech1').then(r => r.arrayBuffer()), image('assets/city/story_city.jpg'),
      get('assets/bots.bin?v=tech1').then(r => r.arrayBuffer())]);
    rig = meta;
    const fonts = document.fonts ? Promise.all([document.fonts.load('700 46px "Cormorant Garamond"', 'АБВ'), document.fonts.load('400 90px "Great Vibes"', 'РВ')]) : null;
    await Promise.race([fonts, new Promise(r => setTimeout(r, 2500))]);

    const S = SHADERS;
    P.bg = G.program(gl, S.bgVert, S.bgFrag);
    P.point = G.program(gl, S.pointVert, S.pointFrag);

    const verts = new Float32Array(buffer, 0, meta.vertices * meta.stride);
    const index = new Uint32Array(buffer, meta.vertices * meta.stride * 4, meta.indices);
    M.dust = G.mesh(gl, P.point, dustPoints(), [['aPos', 3], ['aData', 2]]);
    M.spark = G.mesh(gl, P.point, new Float32Array([0, 0, 0, 0, 0]), [['aPos', 3], ['aData', 2]]);
    M.empty = gl.createVertexArray();
    bots = NanoBots.create(gl);
    M.armor = G.mesh(gl, bots.P.armor, verts, [['aPos', 3], ['aNormal', 3], ['aWeight', 4], ['aInfo', 4]], index);
    bots.setRig(meta);
    M.skin = G.mesh(gl, bots.P.skin, verts, [['aPos', 3], ['aNormal', 3], ['aWeight', 4], ['aInfo', 4]], index);
    bots.setHand(new Float32Array(layout, 0, meta.bots * meta.botStride));

    G.texture(gl, 0, envCanvas(city), { repeatX: true });
    G.texture(gl, 2, blurred(city));
    G.texture(gl, 3, city);
    skin = { vertices: verts, index };
    surfaces = {};
    sourcesFor = '';
    ready = true;
  }

  /* орбиты вокруг руки — те же, по которым летали прежние медальоны; на них стоят живые фигуры из наноботов.
     Фигура, на которую навели указатель, подрастает и ведёт в свой квартал */
  function orbit(t, center, halfW, tall) {
    const out = [];
    const ringOf = (set, offset, e, rx, rz, radius, speed, lift, far) => {
      if (e <= .002) return;
      set.forEach((item, i) => {
        const a = i / set.length * Math.PI * 2 + p * speed + t * (reduced ? 0 : .11);
        const spread = 1 + (1 - e) * far;
        const wide = Math.min(rx, halfW * .84);
        // наклонённое кольцо: дальняя половина проходит выше, ближняя ниже — все фигуры видны и не лезут друг на друга
        const pos = [
          center[0] + Math.cos(a) * wide * spread,
          center[1] + lift + (-Math.sin(a) * (Math.sin(a) > 0 && !tall ? .92 : 1.18) - Math.cos(a) * .16 + Math.sin(i * 2.1) * .06) * spread * (tall ? 1.75 : 1),
          center[2] + Math.sin(a) * rz * spread,
        ];
        const index = offset + i;
        const size = radius * (.45 + .55 * e) * (hot === index ? 1.18 : 1) * (halfW < 4 ? .78 : 1);
        out.push({ pos, size, e, index, item, back: pos[2] < center[2] - .12, near: G.clamp((Math.sin(a) + 1) / 2) });
      });
    };
    ringOf(COINS.directions, 0, G.sstep(.056, .215, p) * (1 - G.sstep(.440, .515, p) * .35), 2.80, 1.9, .52, 6.4, .34, .55);
    ringOf(COINS.industries, COINS.directions.length, G.sstep(.475, .565, p) * (1 - G.sstep(.690, .765, p) * .6), 3.55, 2.1, .40, 4.6, .55, .9);
    return out.filter(c => c.index >= COINS.directions.length || p < .516);
  }

  /* точки в буквах «Рим не пал» в пространстве сцены: оттуда боты слетаются в руку */
  function aimLetters(fov, aspect) {
    const key = innerWidth + 'x' + innerHeight;
    if (sourcesFor === key) return;
    const head = root.querySelector('.line.title h2'), line = head.closest('.line');
    const moved = line.style.transform;
    line.style.transform = '';
    const shape = Intro.headingShape(head, true);
    line.style.transform = moved;
    if (!shape) return;
    const tan = Math.tan(fov / 2), z = .9, depth = 12 - z;
    bots.setSources(shape.make(bots.botCount).pts.map(q => {
      const x = shape.cx + q[0] * shape.scale, y = shape.cy + q[1] * shape.scale;
      return [(x / innerWidth * 2 - 1) * tan * aspect * depth, (1 - y / innerHeight * 2) * tan * depth, z + (Math.random() - .5) * .05];
    }));
    sourcesFor = key;
  }

  /* монета под указателем */
  const pickAt = (x, y) => picks.reduce((best, c) => Math.hypot(x - c.x, y - c.y) < c.r * .95 && (!best || c.depth < best.depth) ? c : best, null);
  function hover() {
    const best = mouse.px >= 0 && !burstAt ? pickAt(mouse.px, mouse.py) : null;
    hot = best ? best.index : null;
    scroller.classList.toggle('pointing', !!best?.item.zone);
  }

  /* ---------- light of each chapter ---------- */
  const LIGHT = {
    keyCol: [[1.12, 1.03, .88], [1.38, 1.22, .98], [.98, .62, .36], [1.34, 1.13, .84]],
    rim: [[.95, .80, .56], [.92, .86, .74], [1.75, .98, .34], [1.35, 1.00, .56]],
    sky: [[.40, .39, .38], [.27, .34, .48], [.050, .055, .135], [.40, .35, .27]],
    ground: [[.29, .23, .15], [.33, .22, .12], [.20, .085, .028], [.31, .20, .095]],
  };
  const weigh = (list, w) => [0, 1, 2].map(i => list[0][i] * w[0] + list[1][i] * w[1] + list[2][i] * w[2] + list[3][i] * w[3]);
  const chapterWeights = () => {
    const a = G.sstep(.10, .19, p), b = G.sstep(.41, .50, p), c = G.sstep(.70, .79, p);
    return [1 - a, a * (1 - b), b * (1 - c), c];
  };

  /* ---------- overlay: words, years, hints ---------- */
  function words() {
    for (const el of lines) {
      const a = +el.dataset.in, b = +el.dataset.out;
      const v = G.sstep(a, a + .045, p) * (1 - G.sstep(b - .045, b, p)) * (burstAt ? 0 : 1);
      el.style.opacity = v.toFixed(3);
      el.style.visibility = v < .01 ? 'hidden' : '';
      el.style.transform = `translateY(${((1 - v) * (p > (a + b) / 2 ? -26 : 36)).toFixed(1)}px)`;
      el.style.filter = v > .995 || reduced ? '' : `blur(${((1 - v) * 12).toFixed(1)}px)`;
    }
    const years = [[0, -27], [.335, 476], [.64, 1700], [.97, 2026]];
    let i = 0;
    while (i < years.length - 2 && p > years[i + 1][0]) i++;
    const y = Math.round(G.lerp(years[i][1], years[i + 1][1], G.clamp((p - years[i][0]) / (years[i + 1][0] - years[i][0]))));
    yearBox.textContent = Math.abs(y - 476) < 45 ? '476 · Рим устоял' : y < 0 ? `${-y} г. до н. э.` : y >= 2026 ? 'Наши дни' : `${y} год`;
    marker.style.left = (G.clamp(p / .97) * 100).toFixed(1) + '%';
    hint.classList.toggle('off', !!move || stage >= STAGES.length - 1 || !!burstAt);
    const next = p < .16 ? 0 : p < .46 ? 1 : p < .74 ? 2 : 3;
    if (next !== chapter) { chapter = next; Sound.whoosh(); }
    root.classList.toggle('night', chapterWeights()[2] > .5);
  }

  /* ---------- drawing ---------- */
  function shared(prog, view, proj, eye, light, time) {
    gl.useProgram(prog.p);
    const u = prog.u;
    if (u.uProj) gl.uniformMatrix4fv(u.uProj, false, proj);
    if (u.uView) gl.uniformMatrix4fv(u.uView, false, view);
    if (u.uEnv) gl.uniform1i(u.uEnv, 0);
    if (u.uEye) gl.uniform3fv(u.uEye, eye);
    if (u.uTime) gl.uniform1f(u.uTime, time);
    if (u.uKeyDir) gl.uniform3fv(u.uKeyDir, G.norm([.55, .62, .56]));
    if (u.uKeyCol) gl.uniform3fv(u.uKeyCol, light.keyCol);
    if (u.uRimCol) gl.uniform3fv(u.uRimCol, light.rim);
    if (u.uSkyAmb) gl.uniform3fv(u.uSkyAmb, light.sky);
    if (u.uGroundAmb) gl.uniform3fv(u.uGroundAmb, light.ground);
  }
  function drawMesh(mesh, mode = gl.TRIANGLES, indexed = false) {
    gl.bindVertexArray(mesh.vao);
    if (indexed) gl.drawElements(mode, mesh.count, gl.UNSIGNED_INT, 0);
    else gl.drawArrays(mode, 0, mesh.count);
  }

  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(.05, (now - last) / 1000 || .016);
    last = now;
    const t = (now / 1000) % 1000;

    p = advance(dt);
    mouse.sx += (mouse.x - mouse.sx) * .05;
    mouse.sy += (mouse.y - mouse.sy) * .05;

    const canHold = p > .935 && !burstAt && !done;
    holdBtn.classList.toggle('on', canHold);
    holdBtn.tabIndex = canHold ? 0 : -1;
    if (!burstAt) charge = G.clamp(charge + (holding && canHold ? dt / 1.6 : -dt / .7));
    Sound.charge(holding && canHold && charge < 1 ? charge : 0);
    holdBtn.style.setProperty('--charge', charge.toFixed(3));
    if (charge >= 1 && !burstAt) { burstAt = now; holding = false; Sound.charge(0); Sound.seal(); flash(); setTimeout(() => Sound.whoosh(), 220); }
    const burst = burstAt ? (now - burstAt) / 1000 : 0;
    if (burst > 1.05) finish(null);

    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    const W = Math.round(innerWidth * dpr), H = Math.round(innerHeight * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const aspect = W / H;
    const fov = 2 * Math.atan(Math.max(Math.tan(16 * Math.PI / 180), 4.1 / (12 * aspect)));
    const calm = G.sstep(.08, .22, p);
    const eye = [mouse.sx * .42 * calm, -mouse.sy * .28 * calm, 12 - G.sstep(0, 1, burst) * 2.6 - charge * .35];
    const view = G.lookAt(eye, [0, 0, 0]);
    const proj = G.perspective(fov, aspect, .1, 60);
    const halfH = Math.tan(fov / 2) * 12, halfW = halfH * aspect;
    const toScreen = v => {
      const q = G.point(view, v), depth = -q[2];
      const k = 1 / Math.tan(fov / 2) / depth;
      return [(q[0] * k / aspect * .5 + .5) * innerWidth, (.5 - q[1] * k * .5) * innerHeight, depth];
    };
    const contact = toScreen([0, 0, 0]);
    holdBtn.style.left = contact[0] + 'px';
    holdBtn.style.top = contact[1] + 'px';

    const w = chapterWeights();
    const light = { keyCol: weigh(LIGHT.keyCol, w), rim: weigh(LIGHT.rim, w), sky: weigh(LIGHT.sky, w), ground: weigh(LIGHT.ground, w) };
    const sharp = G.sstep(.12, .9, burst);

    gl.viewport(0, 0, W, H);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    {
      const u = P.bg.u, cityView = Scene.view();
      gl.useProgram(P.bg.p);
      gl.uniform1i(u.uBlur, 2); gl.uniform1i(u.uSharpTex, 3);
      gl.uniform4fv(u.uW, w);
      gl.uniform4f(u.uView, cityView.x, cityView.y, cityView.w, cityView.h);
      gl.uniform1f(u.uTime, t); gl.uniform1f(u.uAspect, aspect); gl.uniform1f(u.uSharp, sharp);
      gl.uniform1f(u.uCharge, charge * (1 - sharp));
      gl.uniform2f(u.uContact, contact[0] / innerWidth, 1 - contact[1] / innerHeight);
      gl.bindVertexArray(M.empty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    aimLetters(fov, aspect);
    const techno = mainHand(t, G.clamp(aspect / 1.4));
    const living = livingHand(t);
    const unbuild = 1 - G.sstep(.03, .5, burst);                       // на выходе в город обе руки разбираются на роботов
    const assemble = G.clamp((p - .05) / .168);                        // боты слетаются из букв: от запястья к пальцам
    const shown = G.sstep(.044, .060, p) * (1 - G.sstep(.45, .95, burst));
    const builtHuman = G.sstep(.768, .878, p) * unbuild;
    const fade = 1 - G.sstep(.08, .55, burst);
    const boneData = flatten(techno.list), tip = G.point(techno.model, indexTip(techno.list));

    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    if (builtHuman > .002 && living) {                                  // человеческая рука: та же форма, живая кожа
      shared(bots.P.skin, view, proj, eye, light, t);
      const u = bots.P.skin.u;
      gl.uniform1f(u.uBuild, builtHuman);
      gl.uniformMatrix4fv(u.uModel, false, living.model);
      gl.uniformMatrix4fv(u.uBones, false, flatten(living.list));
      gl.uniform1f(u.uAlpha, 1); gl.uniform1f(u.uCharge, charge);
      gl.uniform3fv(u.uTipWorld, G.point(living.model, indexTip(living.list)));
      gl.frontFace(gl.CW); drawMesh(M.skin, gl.TRIANGLES, true); gl.frontFace(gl.CCW);
    }
    const armorAlpha = 1 - G.sstep(.02, .20, burst);
    const pointing = mouse.px >= 0 && p > .2 && !burst;
    if (assemble > .3 && armorAlpha > .01) {                            // техно-рука: броня из впаявшихся наноботов
      shared(bots.P.armor, view, proj, eye, light, t);
      const u = bots.P.armor.u;
      gl.uniformMatrix4fv(u.uModel, false, techno.model);
      gl.uniformMatrix4fv(u.uBones, false, boneData);
      gl.uniform1f(u.uBuild, assemble); gl.uniform1f(u.uCharge, charge); gl.uniform1f(u.uAlpha, armorAlpha);
      gl.uniform3fv(u.uTipWorld, tip);
      gl.uniform2f(u.uPointer, pointing ? mouse.px * dpr : -1, pointing ? H - mouse.py * dpr : -1);
      gl.uniform1f(u.uScale, 46 * dpr);
      drawMesh(M.armor, gl.TRIANGLES, true);
    }
    gl.disable(gl.CULL_FACE);
    if (shown > .003 && (assemble < .999 || burst)) {                   // наноботы: полёт из букв и распад на выходе
      shared(bots.P.hand, view, proj, eye, light, t);
      const u = bots.P.hand.u;
      gl.uniformMatrix4fv(u.uModel, false, techno.model);
      gl.uniformMatrix4fv(u.uBones, false, boneData);
      gl.uniform1f(u.uBuild, assemble); gl.uniform1f(u.uBurst, burst); gl.uniform1f(u.uCharge, charge);
      gl.uniform1f(u.uAlpha, shown);
      gl.uniform3fv(u.uTipWorld, tip);
      gl.uniform3f(u.uLetter, .365, .262, .098);
      bots.drawHand();
    }

    picks = [];
    const shape = outline(techno, toScreen, depth => innerHeight / 2 / (Math.tan(fov / 2) * depth));
    /* закрыта ли точка экрана рукой */
    const behindHand = (x, y) => {
      for (let i = 0; i < shape.count; i++) {
        const ax = shape.caps[i * 4], ay = shape.caps[i * 4 + 1], bx = shape.caps[i * 4 + 2] - ax, by = shape.caps[i * 4 + 3] - ay;
        const h = G.clamp(((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by || 1));
        if (Math.hypot(x - ax - bx * h, y - ay - by * h) < shape.radius[i] * 1.15) return true;
      }
      return false;
    };
    coinSpots = orbit(t, G.point(techno.model, [0, .45, .1]), halfW, aspect < 1).map(c => {
      const s = toScreen(c.pos), r = c.size / (Math.tan(fov / 2) * s[2]) * innerHeight / 2;
      const spot = { index: c.index, item: c.item, x: s[0], y: s[1], depth: s[2], r, near: c.near, e: c.e, back: c.back, covered: c.back && behindHand(s[0], s[1]) };
      if (c.e > .7 && !c.back) picks.push(spot);
      return spot;
    });

    /* light: globe above the palm, dust in the air, spark between the fingertips */
    gl.disable(gl.CULL_FACE); gl.depthMask(false); gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    shared(P.point, view, proj, eye, light, t);
    const u = P.point.u;
    const draw = (mesh, mode, model, size, color, alpha) => {
      if (alpha <= .003) return;
      gl.uniformMatrix4fv(u.uModel, false, model);
      gl.uniform1f(u.uMode, mode); gl.uniform1f(u.uSize, size * dpr * H / dpr / 900);
      gl.uniform3fv(u.uColor, color); gl.uniform1f(u.uAlpha, alpha);
      drawMesh(mesh, gl.POINTS);
    };
    draw(M.dust, 1, G.identity(), 9, w[2] > .5 ? [1, .74, .34] : [1, .96, .84], (.55 + .35 * w[2]) * fade);
    if (p > .88) {
      gl.disable(gl.DEPTH_TEST);
      const near = G.sstep(.9, .99, p) * fade;
      draw(M.spark, 2, G.identity(), 90 + charge * 420 + Math.sin(t * 3) * 8, [1, .80, .42], near * (.55 + .45 * charge));
      draw(M.spark, 2, G.identity(), 26 + charge * 80, [1, .97, .88], near);
    }

    gl.depthMask(true);
    gl.bindVertexArray(null);

    if (skin) {
      const perUnit = depth => innerHeight / 2 / (Math.tan(fov / 2) * depth);
      const palm = G.point(G.mul(techno.model, techno.list[1]), [.05, .55, .1]);
      swarm.frame(dt, { p, burst, charge, mouse, t, halfW, screen: toScreen, perUnit, surface,
        coins: coinSpots, hot, above: [palm[0] + .15, palm[1] + 1.55, palm[2] + .15], outline: () => shape });
    }

    words();
    hover();
  }

  function finish(zone) {
    if (done) return;
    done = true;
    holding = false;
    Sound.charge(0);
    holdBtn.classList.remove('on');
    tipBox.classList.remove('on');
    onDone?.(zone);
    root.classList.add('leaving');
    setTimeout(() => { if (done) { running = false; root.hidden = true; } }, reduced ? 20 : 950);
  }

  function start(options = {}) {
    if (!ready) return false;
    onDone = options.onDone;
    done = false; burstAt = null; charge = 0; holding = false; p = 0; chapter = 0; hot = null;
    mouse.x = mouse.y = mouse.sx = mouse.sy = 0; mouse.px = -1;
    stage = 0; move = null; restedAt = 0;
    if (!stepDots) buildSteps();
    showStage();
    swarm.reset();
    surfaces = {};
    sourcesFor = '';
    root.hidden = false;
    root.classList.remove('leaving');
    last = performance.now();
    if (!running) { running = true; requestAnimationFrame(frame); }
    setTimeout(() => scroller.focus({ preventScroll: true }), 60);
    return true;
  }

  /* ---------- input ---------- */
  scroller.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    mouse.x = e.clientX / innerWidth * 2 - 1; mouse.y = e.clientY / innerHeight * 2 - 1;
    mouse.px = e.clientX; mouse.py = e.clientY;
  });
  scroller.addEventListener('pointerleave', () => { mouse.x = mouse.y = 0; mouse.px = -1; });
  scroller.addEventListener('click', e => {                       // клик по монете открывает квартал
    if (!running || done || burstAt) return;
    const coin = pickAt(e.clientX, e.clientY);
    if (coin?.item.zone) { Sound.click(); finish(coin.item.zone); }
  });
  holdBtn.addEventListener('pointerdown', e => { e.preventDefault(); holding = true; Sound.start(); try { holdBtn.setPointerCapture(e.pointerId); } catch {} });
  for (const type of ['pointerup', 'pointercancel']) holdBtn.addEventListener(type, () => { holding = false; });
  holdBtn.addEventListener('contextmenu', e => e.preventDefault());
  /* колесо и трекпад: новый шаг считается только после паузы, поэтому инерция не листает этапы подряд */
  let wheelSum = 0, wheelAt = 0, armed = true;
  root.addEventListener('wheel', e => {
    e.preventDefault();
    const now = performance.now();
    if (now - wheelAt > 230) { wheelSum = 0; armed = true; }
    wheelAt = now;
    if (!armed) return;
    wheelSum += e.deltaY * (e.deltaMode === 1 ? 33 : 1);
    if (Math.abs(wheelSum) < 24) return;
    armed = false;
    step(Math.sign(wheelSum));
  }, { passive: false });
  /* палец: один свайп — один этап */
  let touchY = null;
  root.addEventListener('touchstart', e => { touchY = e.touches[0].clientY; }, { passive: true });
  root.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
  root.addEventListener('touchend', e => {
    if (touchY === null) return;
    const dy = touchY - e.changedTouches[0].clientY;
    touchY = null;
    if (Math.abs(dy) > 42) step(Math.sign(dy));
  });
  addEventListener('keydown', e => {
    if (!running || done) return;
    if (e.code === 'Escape') return finish(null);
    const onButton = e.target.closest?.('button');
    if (e.code === 'ArrowDown' || e.code === 'PageDown' || e.code === 'ArrowRight' || (e.code === 'Space' && p < .935 && !onButton)) {
      e.preventDefault();
      if (!e.repeat) step(1);
      return;
    }
    if (e.code === 'ArrowUp' || e.code === 'PageUp' || e.code === 'ArrowLeft') { e.preventDefault(); if (!e.repeat) step(-1); return; }
    if ((e.code === 'Space' || e.code === 'Enter') && p > .935 && !e.target.closest?.('#storyHud')) { e.preventDefault(); holding = true; }
  });
  addEventListener('keyup', e => { if (e.code === 'Space' || e.code === 'Enter') holding = false; });
  $('#storySkip').addEventListener('click', () => { Sound.click(); finish(null); });

  return {
    load, start,
    get ready() { return ready; },
    get running() { return running && !done; },
    get progress() { return p; },
    get stage() { return stage; },
    get moving() { return !!move; },
    goTo,
    /* for checks: jump to a moment of the story */
    seek(v) { move = null; p = v; stage = STAGES.reduce((best, item, i) => v >= item.p - .002 ? i : best, 0); showStage(); },
  };
})();
