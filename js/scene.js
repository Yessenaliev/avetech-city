/* Живой город: кадры из той же 3D-модели, что и пролёт, в разные часы; поверх них прозрачный слой «поезд, стаи, люди, орёл».
   Все координаты — пиксели эталона 2000 × 1116 (в этих же пикселях заданы контуры зданий в data.js). */
window.Scene = (() => {
  const A = window.CITY_ASSETS;
  const R = A.still;                    // какую часть эталона занимает картинка города
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = document.getElementById('fx');
  const ctx = canvas.getContext('2d');
  const veil = document.createElement('canvas'), vctx = veil.getContext('2d');
  const mask = document.createElement('canvas');
  mask.width = 500; mask.height = 279;
  const HOME_ZOOM = 1.03;               // небольшой запас, чтобы кадр чуть отзывался на движение мыши
  const MAX_ZOOM = 1.7;                 // ближе картинке не хватает чёткости

  let W = 0, H = 0, dpr = 1;
  let hour = 17.5, shownHour = 17.5;
  const cam = { cx: R.x + R.w / 2, cy: R.y + R.h / 2, vh: R.h };
  const look = { x: 0, y: 0, tx: 0, ty: 0 };
  let flight = null, focus = null, panX = 1000;
  let hoverIds = [], hoverStrength = 0, hoverTarget = 0;
  let lifeAlpha = 1, lifeTarget = 1;
  const eagleState = { x: 1500, y: 90, w: 150, h: 96, hover: false };

  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* ---------- time of day ---------- */
  // те же опорные часы, что у рендеров (blender/daylight.py): насколько сейчас ночь
  const NIGHT = [[0, 1], [4.6, .9], [5.9, .3], [7, 0], [17.6, 0], [19.4, .35], [20.4, .85], [21.2, 1], [24, 1]];
  const LABELS = [[4.4, 'Ночь'], [5.5, 'Перед рассветом'], [6.6, 'Рассвет'], [9, 'Золотое утро'], [11.5, 'Утро'],
    [16, 'День'], [18.6, 'Золотой вечер'], [20, 'Закат'], [21.5, 'Вечер'], [24.01, 'Ночь']];
  function grade(h) {
    let i = 0;
    while (i < NIGHT.length - 2 && h > NIGHT[i + 1][0]) i++;
    const [h0, n0] = NIGHT[i], [h1, n1] = NIGHT[i + 1];
    const night = lerp(n0, n1, clamp((h - h0) / (h1 - h0), 0, 1));
    return { night, day: h >= 5.4 && h <= 19.7, label: LABELS.find(l => h < l[0])[1], skyMix: 0, skyTop: [0, 0, 1] };
  }

  /* ---------- hour pictures: compressed files stay in memory, only a few are unpacked ---------- */
  const hours = A.hours;
  const files = new Map(), bitmaps = new Map(), pending = new Map();
  const source = i => `${A.base}hours/h${String(Math.round(hours[i] * 100)).padStart(4, '0')}.jpg?v=${A.stamp}`;
  function file(i) {
    if (!files.has(i)) files.set(i, fetch(source(i)).then(r => { if (!r.ok) throw new Error('Не загрузился файл ' + source(i)); return r.blob(); }).catch(e => { files.delete(i); throw e; }));
    return files.get(i);
  }
  function unpack(i) {
    if (bitmaps.has(i)) { const b = bitmaps.get(i); bitmaps.delete(i); bitmaps.set(i, b); return Promise.resolve(b); }
    if (!pending.has(i)) {
      pending.set(i, file(i).then(createImageBitmap).then(b => {
        bitmaps.set(i, b);
        while (bitmaps.size > 8) { const [old, bm] = bitmaps.entries().next().value; bitmaps.delete(old); bm.close(); }
        return b;
      }).finally(() => pending.delete(i)));
    }
    return pending.get(i);
  }
  function bracket(h) {
    let i = hours.length - 1;
    while (i > 0 && hours[i] > h) i--;
    const j = (i + 1) % hours.length;
    const a = hours[i], b = j ? hours[j] : 24;
    return [i, j, clamp((h - a) / (b - a), 0, 1)];
  }
  let lastShown = null;
  function drawHour(x, y, w, h) {
    const [i, j, t] = bracket(shownHour);
    const a = bitmaps.get(i), b = bitmaps.get(j);
    if (!a) unpack(i).catch(() => {});
    if (!b && t > .004) unpack(j).catch(() => {});
    // пока нужный час распаковывается, остаётся прежняя картинка: чёрных кадров не бывает
    const base = a || (b && t > .5 ? b : lastShown);
    if (!base || !base.width) return;
    ctx.globalAlpha = 1;
    ctx.drawImage(base, x, y, w, h);
    if (a && b && t > .004) { ctx.globalAlpha = t; ctx.drawImage(b, x, y, w, h); ctx.globalAlpha = 1; }
    lastShown = base;
  }

  /* ---------- moving life ---------- */
  function clip(name) {
    const v = document.createElement('video');
    v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'auto';
    v.src = `${A.base}${name}?v=${A.stamp}`;
    return v;
  }
  const canAlpha = !!document.createElement('video').canPlayType('video/webm; codecs="vp9"');
  const life = canAlpha ? { day: clip(A.life.day), night: clip(A.life.night) } : null;
  function runLife(on) {
    if (!life) return;
    for (const v of Object.values(life)) { if (on) v.play().catch(() => {}); else v.pause(); }
  }
  const lifeTime = () => life ? life.day.currentTime : (performance.now() / 1000) % A.life.seconds;
  // некоторые браузеры показывают этот ролик без прозрачности: тогда он закрыл бы небо чёрным.
  // Проверяем один раз по правому нижнему углу слоя, где всегда должно быть пусто.
  let seeThrough = null;
  function checkAlpha(video) {
    if (seeThrough !== null || video.readyState < 2) return;
    const probe = document.createElement('canvas');
    probe.width = probe.height = 4;
    const c = probe.getContext('2d');
    c.drawImage(video, video.videoWidth - 8, video.videoHeight - 6, 4, 4, 0, 0, 4, 4);
    seeThrough = c.getImageData(0, 0, 4, 4).data[3] < 40;
    if (!seeThrough) { console.warn('Прозрачное видео не поддерживается: город без поезда и птиц'); runLife(false); }
  }
  function drawLife(x, y, w, h, night) {
    if (!life || lifeAlpha < .01) return;
    checkAlpha(life.day);
    if (!seeThrough) return;
    // две записи должны идти вместе: иначе днём и ночью поезд был бы в разных местах
    if (night > .02 && night < .98 && Math.abs(life.night.currentTime - life.day.currentTime) > .09) life.night.currentTime = life.day.currentTime;
    for (const [v, a] of [[life.day, 1 - night], [life.night, night]]) {
      if (a < .01 || v.readyState < 2) continue;
      ctx.globalAlpha = a * lifeAlpha;
      const bands = A.life.bands || [{ top: 0, bottom: A.life.part }];
      const tall = bands.reduce((sum, band) => sum + band.bottom - band.top, 0);
      let from = 0;
      for (const band of bands) {
        const share = (band.bottom - band.top) / tall;
        ctx.drawImage(v, 0, from * v.videoHeight, v.videoWidth, share * v.videoHeight, x, y + h * band.top, w, h * (band.bottom - band.top));
        from += share;
      }
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- highlight: the rest of the city steps back ---------- */
  function paintMask(ids) {
    const m = mask.getContext('2d');
    m.clearRect(0, 0, mask.width, mask.height);
    m.filter = 'blur(2.5px)';
    m.fillStyle = '#fff';
    for (const id of ids) {
      const z = CITY.byId[id];
      if (!z) continue;
      m.beginPath();
      z.poly.forEach(([x, y], i) => m[i ? 'lineTo' : 'moveTo'](x / 4, y / 4));
      m.closePath();
      m.fill();
    }
  }
  function highlight(ids, strength = 1) {
    if (ids.length) {
      if (ids.join() !== hoverIds.join()) { hoverIds = ids.slice(); paintMask(ids); }
      hoverTarget = strength;
    } else hoverTarget = 0;
  }
  function drawHighlight(v) {
    if (hoverStrength < .01) return;
    if (veil.width !== canvas.width || veil.height !== canvas.height) { veil.width = canvas.width; veil.height = canvas.height; }
    const k = v.k * dpr;
    vctx.setTransform(1, 0, 0, 1, 0, 0);
    vctx.globalCompositeOperation = 'source-over';
    vctx.clearRect(0, 0, veil.width, veil.height);
    vctx.fillStyle = `rgba(16,10,3,${.40 * hoverStrength})`;
    vctx.fillRect(0, 0, veil.width, veil.height);
    vctx.globalCompositeOperation = 'destination-out';
    vctx.setTransform(k, 0, 0, k, -v.x * k, -v.y * k);
    vctx.drawImage(mask, 0, 0, 2000, 1116);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(veil, 0, 0);
    ctx.setTransform(k, 0, 0, k, -v.x * k, -v.y * k);
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(255,190,84,.95)';
    ctx.shadowBlur = 18 * dpr;
    ctx.strokeStyle = `rgba(255,222,160,${.55 * hoverStrength})`;
    ctx.lineWidth = 1.4 / v.k;
    for (const id of hoverIds) {
      const z = CITY.byId[id];
      if (!z) continue;
      ctx.beginPath();
      z.poly.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y));
      ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();
  }

  /* ---------- camera ---------- */
  const aspect = () => W / H;
  const fullHeight = () => Math.min(R.h, R.w / aspect());            // кадр целиком закрывает экран
  const portrait = () => aspect() < 1;
  function bounded(cx, cy, vh) {
    const vw = vh * aspect();
    return { cx: clamp(cx, R.x + vw / 2, R.x + R.w - vw / 2), cy: clamp(cy, R.y + vh / 2, R.y + R.h - vh / 2), vh };
  }
  function homeView() {
    const vh = fullHeight() / (reduced ? 1 : HOME_ZOOM);
    return bounded(portrait() ? panX : R.x + R.w / 2, R.y + R.h / 2, vh);
  }
  /* ровно тот вид, с которого начинается ролик входа (видео лежит по центру, как cover) */
  function exactView() {
    return bounded(portrait() ? panX : R.x + R.w / 2, R.y + R.h / 2, fullHeight());
  }
  function focusView(zone) {
    const xs = zone.poly.map(p => p[0]), ys = zone.poly.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const a = aspect(), full = fullHeight();
    const vh = clamp(Math.max((y1 - y0) * 1.6, (x1 - x0) / a * 1.6), full / MAX_ZOOM, full);
    let cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    if (a > 1) cx += vh * a * .22; else cy += vh * .24;
    return bounded(cx, cy, vh);
  }
  function fly(to, ms) {
    flight = { from: { ...cam }, to, t0: performance.now(), ms: reduced ? 1 : ms };
    return new Promise(res => setTimeout(res, reduced ? 10 : ms));
  }
  function flyTo(zone, ms = 1500) {
    focus = zone || null;
    lifeTarget = 1;
    return fly(zone ? focusView(zone) : homeView(), ms);
  }
  /* перед входом: камера встаёт точно в начало ролика, солнце уходит в вечер, подвижное гаснет */
  function settle(ms = 1200, panTo) {
    if (panTo !== undefined && portrait()) panX = panTo;
    focus = 'exact';
    lifeTarget = 0;
    look.tx = look.ty = 0;
    hoverTarget = 0;
    return fly(exactView(), ms).then(() => { shownHour = hour; });
  }
  const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  function updateCamera(now) {
    look.x += (look.tx - look.x) * .045;
    look.y += (look.ty - look.y) * .045;
    if (flight) {
      const t = Math.min(1, (now - flight.t0) / flight.ms), e = ease(t);
      cam.cx = lerp(flight.from.cx, flight.to.cx, e);
      cam.cy = lerp(flight.from.cy, flight.to.cy, e);
      cam.vh = Math.exp(lerp(Math.log(flight.from.vh), Math.log(flight.to.vh), e));
      if (t >= 1) flight = null;
    } else if (!focus) {
      const h = homeView();
      cam.cx += (h.cx - cam.cx) * .12; cam.cy += (h.cy - cam.cy) * .12; cam.vh += (h.vh - cam.vh) * .12;
    }
  }
  function view() {
    const free = focus || reduced ? 0 : 1;
    const vh = cam.vh, vw = vh * aspect();
    const c = bounded(cam.cx + look.x * 16 * free, cam.cy + look.y * 10 * free, vh);
    return { x: c.cx - vw / 2, y: c.cy - vh / 2, w: vw, h: vh, k: H / vh };
  }
  const toScreen = (x, y, v = view()) => [(x - v.x) * v.k, (y - v.y) * v.k];
  const toImage = (sx, sy, v = view()) => [v.x + sx / v.k, v.y + sy / v.k];

  function resize() {
    W = innerWidth; H = innerHeight;
    dpr = Math.min(devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    Object.assign(cam, focus === 'exact' ? exactView() : focus ? focusView(focus) : homeView());
  }

  /* ---------- loop ---------- */
  let last = 0, listeners = [], paused = false;
  function frame(now) {
    requestAnimationFrame(frame);                 // сначала заказываем следующий кадр: разовый сбой не остановит город
    if (paused) { last = now; return; }
    if (innerWidth !== W || innerHeight !== H) resize();   // изменение размера окна могло пройти без события
    if (!W || !H) { last = now; return; }                  // окно ещё без размера: рисовать некуда
    const dt = Math.min(.05, (now - last) / 1000 || .016);
    last = now;
    let diff = hour - shownHour;
    if (diff > 12) diff -= 24; if (diff < -12) diff += 24;
    shownHour = (shownHour + diff * Math.min(1, dt * (focus === 'exact' ? 5 : 6)) + 24) % 24;
    const g = grade(shownHour);
    updateCamera(now);
    const v = view();
    hoverStrength += (hoverTarget - hoverStrength) * Math.min(1, dt * 7);
    lifeAlpha += (lifeTarget - lifeAlpha) * Math.min(1, dt * 5);

    const k = v.k * dpr;
    const x = (R.x - v.x) * k, y = (R.y - v.y) * k, w = R.w * k, h = R.h * k;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawHour(x, y, w, h);
    drawLife(x, y, w, h, g.night);

    const i = Math.floor(lifeTime() * 30) % A.eagle.length;
    const [eu, ev, ew] = A.eagle[i];
    eagleState.x = eu; eagleState.y = ev; eagleState.w = Math.max(150, ew * 1.6);
    drawHighlight(v);

    for (const fn of listeners) fn(v, g, now / 1000);
  }

  async function init(onProgress) {
    resize();
    // сначала вечерний кадр (с него начинается вход) и час, который сейчас у посетителя
    const d = new Date(), now = d.getHours() + d.getMinutes() / 60;
    const first = [...new Set([hours.indexOf(17.5), ...bracket(now).slice(0, 2), ...bracket(7.5).slice(0, 2)])].filter(i => i >= 0);
    let done = 0;
    await Promise.all(first.map(async i => { await unpack(i); onProgress(++done / first.length); }));
    lastShown = bitmaps.get(hours.indexOf(17.5)) || bitmaps.values().next().value;
    addEventListener('resize', resize);
    document.addEventListener('visibilitychange', () => runLife(!document.hidden && !paused));
    runLife(true);
    requestAnimationFrame(frame);
    // остальные часы подгружаются в фоне, по одному
    (async () => { for (let i = 0; i < hours.length; i++) await file(i).catch(() => {}); })();
  }

  return {
    init, highlight, flyTo, settle, view, toScreen, toImage, grade,
    eagle: eagleState,
    onFrame: fn => listeners.push(fn),
    pause: v => { paused = !!v; runLife(!paused); },
    /* arrive from a close view of the square */
    land(ms = 2600) {
      focus = null;
      const to = homeView();
      Object.assign(cam, bounded(to.cx + 90, to.cy + to.vh * .17, to.vh / 1.55));
      flight = { from: { ...cam }, to, t0: performance.now(), ms: reduced ? 1 : ms };
    },
    setHour: h => { hour = ((h % 24) + 24) % 24; },
    getHour: () => hour,
    look: (x, y) => { look.tx = x; look.ty = y; },
    pan: dx => { const v = view(); panX = clamp(panX - dx / v.k, R.x + v.w / 2, R.x + R.w - v.w / 2); cam.cx = panX; },
    trainPresence() {
      const s = A.train.start + A.train.speed * lifeTime();          // путь носа поезда вдоль акведука, м
      return paused ? 0 : clamp(1 - Math.abs(s - 190) / 210, 0, 1);
    },
  };
})();
