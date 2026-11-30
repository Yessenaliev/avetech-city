/* Рой пролога: живые фигуры из наноботов, показывающие, что мы умеем. С началом прокрутки они появляются крупными
   и уменьшаются до размера прежних монет, кружат вокруг руки по тем же орбитам → собираются в глобус над ладонью,
   а вокруг него кружат такие же маленькие фигуры отраслей → всё перетекает в человеческую руку → на выходе в город
   она разлетается роботами. Саму техно-руку рисует js/nanobots.js. Всё зависит только от прокрутки и обратимо. */
window.StorySwarm = (() => {
  const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const clamp = x => Math.max(0, Math.min(1, x));

  /* рука из роботов: поверхность скульптуры, увиденная камерой пролога */
  function surfaceShape(name, surface, camera) {
    const { position, normal, index } = surface;
    const count = position.length / 3;
    const screen = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const [x, y, depth] = camera([position[i * 3], position[i * 3 + 1], position[i * 3 + 2]]);
      screen[i * 3] = x; screen[i * 3 + 1] = y; screen[i * 3 + 2] = depth;
    }
    const faces = [], sums = [];
    let total = 0, flat = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, mid = 0;
    for (let f = 0; f < index.length; f += 3) {
      const a = index[f], b = index[f + 1], c = index[f + 2];
      const x = screen[a * 3], y = screen[a * 3 + 1];
      if (y > innerHeight * .985 || x < -innerWidth * .04 || x > innerWidth * 1.04 || normal[a * 3 + 2] < -.12) continue;
      const area = Math.abs((screen[b * 3] - x) * (screen[c * 3 + 1] - y) - (screen[c * 3] - x) * (screen[b * 3 + 1] - y)) / 2;
      if (!area) continue;
      total += area + .15; flat += area;
      faces.push(a, b, c); sums.push(total);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); mid += screen[a * 3 + 2];
    }
    if (!sums.length) return null;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, half = Math.max(x1 - x0, y1 - y0) / 2, depth = mid / sums.length;
    const cache = new Map();
    return {
      shape: 'custom', text: name + Math.round(half) + ':' + Math.round(cx), cx, cy, scale: half,
      make(want) {
        if (cache.has(want)) return cache.get(want);
        let seed = 17;
        const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        const pts = new Array(want);
        for (let k = 0; k < want; k++) {
          const goal = (k + rnd()) / want * total;
          let lo = 0, hi = sums.length - 1;
          while (lo < hi) { const m = (lo + hi) >> 1; if (sums[m] < goal) lo = m + 1; else hi = m; }
          const a = faces[lo * 3], b = faces[lo * 3 + 1], c = faces[lo * 3 + 2];
          let u = rnd(), v = rnd();
          if (u + v > 1) { u = 1 - u; v = 1 - v; }
          const w = 1 - u - v;
          const mix = (arr, o) => arr[a * 3 + o] * w + arr[b * 3 + o] * u + arr[c * 3 + o] * v;
          const z = Math.max(-.45, Math.min(.45, (depth - mix(screen, 2)) * (innerHeight / 3.4) / half));
          const nx = mix(normal, 0), ny = -mix(normal, 1), nz = mix(normal, 2), len = Math.hypot(nx, ny, nz) || 1;
          pts[k] = [(mix(screen, 0) - cx) / half, (mix(screen, 1) - cy) / half, z, nx / len, ny / len, nz / len, 0];
        }
        pts.sort((p, q) => (Math.round(p[1] * 7) - Math.round(q[1] * 7)) || (p[0] - q[0]));
        const result = { pts, area: flat / (half * half) * 2.9 };
        cache.set(want, result);
        return result;
      },
    };
  }

  const DISC = {
    make(want) {
      let seed = 5;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const pts = Array.from({ length: want }, () => { const a = rnd() * 6.2831853, r = Math.sqrt(rnd()); return [Math.cos(a) * r, Math.sin(a) * r, (rnd() - .5) * .08, 0, 0, 1, 0]; });
      return { pts, area: 7.5 };
    },
  };

  /* какая живая форма отвечает за направление и насколько её увеличить, чтобы она вышла размером с монету */
  const SHAPE_OF = { ai: 'net', enterprise: 'arch', dev: 'app', infra: 'racks', ventures: 'growth', academy: 'school', lab: 'orbit' };
  const FIT = { net: 1.22, arch: .93, app: .98, racks: .98, growth: .96, school: 1.18, orbit: 1.02 };

  /* значок отрасли — объёмная фигура из роботов по тому же рисунку, что был на медальоне */
  const icons = new Map();
  function iconShape(name) {
    if (!icons.has(name)) {
      const sheet = document.createElement('canvas');
      sheet.width = sheet.height = 220;
      const g = sheet.getContext('2d', { willReadFrequently: true });
      g.translate(110, 110); g.fillStyle = g.strokeStyle = '#fff';
      COINS.icon(g, name);
      const alpha = g.getImageData(0, 0, 220, 220).data;
      const on = (i, j) => i >= 0 && j >= 0 && i < 220 && j < 220 && alpha[(j * 220 + i) * 4 + 3] > 128;
      const inside = [], rim = [];
      for (let j = 0; j < 220; j += 2) for (let i = 0; i < 220; i += 2) if (on(i, j)) {
        inside.push([i, j]);
        const gx = (on(i + 3, j) ? 1 : 0) - (on(i - 3, j) ? 1 : 0), gy = (on(i, j + 3) ? 1 : 0) - (on(i, j - 3) ? 1 : 0);
        if (gx || gy) rim.push([i, j, -gx, -gy]);
      }
      const cache = new Map();
      icons.set(name, {
        make(want) {
          if (cache.has(want)) return cache.get(want);
          let seed = 23;
          const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
          const pts = Array.from({ length: want }, () => {
            if (!inside.length) return [0, 0, 0, 0, 0, 1, 0];
            if (rnd() < .72 || !rim.length) {
              const q = inside[Math.floor(rnd() * inside.length)], face = rnd() < .8 ? 1 : -1;
              return [(q[0] + rnd() * 2 - 1 - 110) / 100, (q[1] + rnd() * 2 - 1 - 110) / 100, .13 * face, 0, 0, face, 0];
            }
            const q = rim[Math.floor(rnd() * rim.length)], l = Math.hypot(q[2], q[3]) || 1;
            return [(q[0] - 110) / 100, (q[1] - 110) / 100, (rnd() - .5) * .26, q[2] / l, q[3] / l, 0, 0];
          });
          pts.sort((a, b) => (Math.round(a[1] * 7) - Math.round(b[1] * 7)) || (a[0] - b[0]));
          const result = { pts, area: inside.length * 4 / 10000 * 2.4 };
          cache.set(want, result);
          return result;
        },
      });
    }
    return icons.get(name);
  }

  function create({ canvas, labels, reduced, scroller, onPick }) {
    let organism = null, failed = false, width = 0, height = 0, wasHidden = true;
    const shapes = new Map();
    const env = { tilt: 0, excite: 0, mx: -9999, my: -9999, past: 0, alpha: 1, still: 0, vanish: 1, drift: 1, capCount: 0, caps: null, capRadius: null,
      anchors: new Float32Array(6), reach: new Float32Array(3), hot: new Float32Array(3) };

    const directions = COINS.directions.map(item => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'dir'; b.textContent = item.label[0] + item.label.slice(1).toLowerCase();   // как на медальонах
      b.title = item.title + ': открыть квартал'; b.setAttribute('aria-label', b.title);
      b.addEventListener('click', () => onPick(item.zone));
      b.tabIndex = -1;
      labels.append(b);
      return { item, b };
    });
    const industries = COINS.industries.map(item => {
      const s = document.createElement('span');
      s.className = 'industry'; s.textContent = item.label[0] + item.label.slice(1).toLowerCase();
      labels.append(s);
      return s;
    });

    function resize() {
      if (!organism || (width === innerWidth && height === innerHeight)) return;
      width = innerWidth; height = innerHeight;
      shapes.clear();
      if (width && height) organism.resize(width, height);
    }
    function ensure() {
      if (organism || failed) return !failed;
      try { organism = Organism(canvas, { reduce: reduced, count: innerWidth <= 860 ? 9000 : 24000 }); width = height = 0; }
      catch (error) { failed = true; console.warn('Рой пролога не запустился:', error.message); }
      return !failed;
    }

    function human(s) {
      if (!shapes.has('human')) shapes.set('human', surfaceShape('human', s.surface(), s.screen));
      return [shapes.get('human') || { shape: 'orbit', cx: width / 2, cy: height / 2, scale: height * .2 }];
    }
    const snap = v => Math.round(v);
    /* семь живых форм: сначала крупные, затем уменьшаются до размера монеты и встают на орбиту */
    function forms(s) {
      return s.coins.filter(c => c.index < directions.length).sort((a, b) => a.index - b.index).map(c => {
        const shape = SHAPE_OF[c.item.zone], grow = 1 + (1 - c.e) * (reduced ? .4 : 1.9);
        return { shape, cx: snap(c.x), cy: snap(c.y), scale: Math.max(10, snap(c.r * .90 * FIT[shape] * grow)), back: c.back, fat: 1.22 };
      });
    }
    /* маленькие фигуры отраслей вокруг глобуса; им достаётся часть роботов, остальные держат сам глобус */
    function lands(s) {
      return s.coins.filter(c => c.index >= directions.length).sort((a, b) => a.index - b.index).map(c => {
        const grow = 1 + (1 - c.e) * .9;
        return { shape: 'custom', look: 'icon', text: 'icon:' + c.item.icon, make: iconShape(c.item.icon).make, cx: snap(c.x), cy: snap(c.y),
          scale: Math.max(8, snap(c.r * .84 * grow)), back: c.back, weight: .80, fat: 1.55 };
      });
    }
    const world = s => { const ball = globe(s)[0], small = lands(s); return [small.length ? { ...ball, weight: 6.5 } : ball, ...small]; };

    function globe(s) {
      const grown = sstep(.47, .60, s.p), [x, y, depth] = s.screen(s.above);
      const r = (.34 + .74 * grown) * s.perUnit(depth);
      return [{ shape: 'globe', cx: Math.round(x / 2) * 2, cy: Math.round(y / 2) * 2, scale: Math.round(r / .8) }];
    }

    function place(el, x, y, opacity, extra = '') {
      el.style.opacity = opacity.toFixed(3);
      el.style.visibility = opacity < .02 ? 'hidden' : 'visible';
      if (opacity >= .02) el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, 0) ${extra}`;
    }
    function captions(s, ball) {
      const spots = new Map((s?.coins || []).map(c => [c.index, c]));
      const taken = [];
      const show = (list, offset, window, gap, bottom, stack) => list
        .map((el, i) => ({ el, c: spots.get(offset + i) }))
        .sort((a, b) => (b.c?.near || 0) - (a.c?.near || 0))
        .map(({ el, c }) => {
          const near = c ? c.near : 0;
          let opacity = c && !c.covered ? window * (.66 + .34 * sstep(.25, .70, near)) : 0, x = 0, y = 0;
          if (opacity > .02) {                                      // ближние занимают место первыми, дальние уступают
            const w = el.offsetWidth, h = el.offsetHeight, half = w / 2 + 6;
            x = Math.max(half, Math.min(width - half - (width < 700 ? 22 : 0), c.x));
            y = Math.min(height - bottom, c.y + c.r * gap);
            const busy = at => taken.some(q => Math.abs(q.x - x) < (q.w + w) / 2 && Math.abs(q.y - at) < h * .92);
            if (busy(y)) y = busy(y + h) ? y - h : y + h;                  // тесно — подпись уступает на строку
            if (busy(y)) opacity = 0; else taken.push({ x, y, w });
          }
          place(el, x, y, opacity, `scale(${(.84 + .2 * near).toFixed(3)})`);
          el.style.zIndex = near > .5 ? stack : stack - 1;
          return { el, c, opacity };
        });
      const forDirs = s ? sstep(.190, .222, s.p) * (1 - sstep(.425, .450, s.p)) * (s.burst ? 0 : 1) : 0;
      for (const { el, c, opacity } of show(directions.map(d => d.b), 0, forDirs, 1.18, 56, 2)) {
        el.classList.toggle('hot', !!c && s.hot === c.index);
        el.tabIndex = opacity > .8 ? 0 : -1;
      }
      const forLand = ball ? sstep(.560, .600, s.p) * (1 - sstep(.680, .712, s.p)) : 0;
      show(industries, directions.length, forLand, 1.08, 40, 1);
    }

    /* что показывает рой в этот момент прокрутки; null — сейчас всё занимают руки */
    function scene(s) {
      const { p } = s;
      if (s.burst) {                                                   // выход в город: человеческая рука разлетается роботами
        const hand = human(s);
        return { from: hand, to: hand, mix: 1, vanish: Math.max(1 - sstep(0, .14, s.burst), sstep(.16, 1.0, s.burst)), drift: 1, still: 1 };
      }
      if (p < .056) return null;
      if (p < .445) {                                                  // что мы умеем: живые формы вокруг руки
        const ring = forms(s);
        if (!ring.length) return null;
        return { from: ring, to: ring, mix: 1, vanish: 1 - sstep(.060, .150, p), drift: 1, still: .16, behind: true };
      }
      if (p < .515) {                                                  // формы собираются в глобус над ладонью
        const ring = forms(s), ball = globe(s);
        return { from: ring.length ? ring : ball, to: world(s), mix: clamp((p - .446) / .068), vanish: 0, drift: 0, still: .1, ball, behind: true };
      }
      if (p < .718) { const all = world(s); return { from: all, to: all, mix: 1, vanish: 0, drift: 0, still: 0, ball: globe(s), behind: true }; }
      if (p < .905) {                                                  // всё перетекает во вторую, человеческую, руку
        const all = world(s);
        return { from: all, to: human(s), mix: clamp((p - .718) / .108), vanish: sstep(.842, .902, p), drift: 0, still: .7 * sstep(.74, .82, p), ball: globe(s) };
      }
      if (p > .93 && !shapes.has('human')) human(s);                   // заранее, чтобы в момент выхода не было заминки
      return null;
    }

    return {
      reset() { env.vanish = 1; width = height = 0; shapes.clear(); labels.querySelectorAll('.dir, .industry').forEach(el => { el.style.opacity = 0; el.style.visibility = 'hidden'; }); },
      frame(dt, s) {
        const idle = s.p < .046 && !s.burst;                           // на самом заголовке рой не нужен
        if (!idle && !ensure()) { captions(s, null); return; }
        if (organism) resize();
        else { width = innerWidth; height = innerHeight; }
        const now = !idle && width && height ? scene(s) : null;
        if (!now) {
          if (!wasHidden) { canvas.style.visibility = 'hidden'; wasHidden = true; }
          captions(s, null);
          return;
        }
        if (wasHidden) { canvas.style.visibility = ''; wasHidden = false; }
        env.still = now.still; env.vanish = now.vanish; env.drift = now.drift;
        const moving = now.mix > 0 && now.mix < 1 ? Math.sin(Math.PI * now.mix) : 0;
        env.excite += (moving * .3 - env.excite) * Math.min(1, dt * 6);
        env.mx = s.mouse.px >= 0 && !s.burst ? s.mouse.px : -9999; env.my = s.mouse.py;
        env.tilt += ((s.mouse.px >= 0 ? s.mouse.sx * .2 : 0) - env.tilt) * Math.min(1, dt * 3);
        if (now.behind) { const o = s.outline(); env.caps = o.caps; env.capRadius = o.radius; env.capCount = o.count; }
        else env.capCount = 0;
        organism.step(dt * 60, now.from, now.to, now.mix, env);
        captions(s, now.ball);
      },
    };
  }

  return { create };
})();
