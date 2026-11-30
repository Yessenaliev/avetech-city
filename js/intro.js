/* Вступление: живой организм из нанороботов (js/organism.js).
   Из пыли собирается тело → само меняет формы и тянется к курсору → пока посетитель удерживает, складывается в
   римскую арку → превращается в заголовок следующей страницы и испаряется, открывая её. */
window.Intro = (() => {
  const IDLE = ['orbit', 'net', 'globe', 'word', 'arch', 'app', 'racks'];
  const HOLD_TIME = 3.4, MORPH_TIME = 1.7;
  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  /* точки, повторяющие заголовок страницы: та же раскладка букв, те же шрифты и то же место на экране */
  function headingShape(heading, anyOpacity) {
    const style = getComputedStyle(heading), cap = heading.querySelector('.cap');
    const size = parseFloat(style.fontSize), capStyle = cap ? getComputedStyle(cap) : style;
    const marker = document.createElement('i');                      // пустая метка встаёт на базовую линию строки
    marker.style.cssText = 'display:inline-block;width:0;height:0';
    heading.appendChild(marker);
    const baseline = marker.getBoundingClientRect().top;
    marker.remove();
    const range = document.createRange();
    range.selectNodeContents(heading);
    const box = range.getBoundingClientRect();
    if (!size || !box.width || box.height > size * 2.3) return null;
    const k = 2;                                                     // рисуем вдвое крупнее, чтобы края были точными
    const sheet = document.createElement('canvas');
    sheet.width = Math.ceil(box.width * k) + 80; sheet.height = Math.ceil(size * 2.6 * k);
    const g = sheet.getContext('2d', { willReadFrequently: true });
    const base = Math.round(size * 1.75 * k);
    let x = 40;
    g.textBaseline = 'alphabetic';
    for (const node of heading.childNodes) {
      const text = node.textContent;
      if (!text) continue;
      const own = node.nodeType === 1 ? capStyle : style;
      g.font = `${own.fontWeight} ${parseFloat(own.fontSize) * k}px ${own.fontFamily}`;
      g.fillText(text, x, base);
      x += g.measureText(text).width + (node.nodeType === 1 ? parseFloat(own.marginRight) * k : 0);
    }
    const drawn = x - 40, left = box.left + (box.width - drawn / k) / 2;
    const data = g.getImageData(0, 0, sheet.width, sheet.height).data;
    const on = (i, j) => i >= 0 && j >= 0 && i < sheet.width && j < sheet.height && data[(j * sheet.width + i) * 4 + 3] > 110;
    const inside = [], rim = [];
    for (let j = 0; j < sheet.height; j += 2) for (let i = 0; i < sheet.width; i += 2) if (on(i, j)) {
      inside.push([i, j]);
      if (!on(i - 3, j) || !on(i + 3, j) || !on(i, j - 3) || !on(i, j + 3)) rim.push([i, j]);
    }
    if (inside.length < 200) return null;
    const centre = { x: left + drawn / k / 2, y: baseline - size * .32, half: drawn / k / 2 };
    const place = (i, j) => [(left + (i - 40) / k - centre.x) / centre.half, (baseline + (j - base) / k - centre.y) / centre.half];
    return {
      shape: 'custom', text: 'heading' + Math.round(centre.half), cx: centre.x, cy: centre.y, scale: centre.half,
      make(count) {
        let seed = 31;
        const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        const pts = Array.from({ length: count }, () => {
          const list = rnd() < .7 || !rim.length ? inside : rim;
          const [i, j] = list[Math.floor(rnd() * list.length)];
          const [px, py] = place(i + rnd() * 2 - 1, j + rnd() * 2 - 1);
          const face = rnd() < .82 ? 1 : -1;
          return [px, py, .012 * face, 0, 0, face, 0];
        });
        pts.sort((a, b) => (Math.round(a[1] * 7) - Math.round(b[1] * 7)) || (a[0] - b[0]));
        const cellArea = 4 / (k * k * centre.half * centre.half);
        return { pts, area: inside.length * cellArea * 2.4 };
      },
    };
  }

  function create(canvas, { reduced }) {
    let organism = null, width = 0, height = 0, clock = 0;
    try {
      organism = Organism(canvas, { reduce: reduced, count: innerWidth <= 860 ? 8000 : 17000 });
    } catch (error) { console.warn('Рой не запустился:', error.message); }

    // что сейчас показано: из какой формы в какую и на сколько прошли превращение
    let from = 'orbit', to = 'orbit', mix = 1, wait = 0, next = 1, gathering = false;
    let leaving = null;
    const env = { tilt: 0, excite: 0, mx: -9999, my: -9999, past: 0, alpha: 1, still: 0, vanish: 1,
      anchors: new Float32Array(6), reach: new Float32Array(3), hot: new Float32Array(3) };

    function resize() {
      if (!organism || (width === innerWidth && height === innerHeight)) return;
      width = innerWidth; height = innerHeight;
      if (width && height) organism.resize(width, height);
    }

    function cell(shape) {
      if (typeof shape !== 'string') return shape;
      const size = Math.min(width * .34, height * .245);
      if (shape === 'word') return { shape, text: 'AVETECH', cx: width / 2, cy: height * .41, scale: Math.min(width * .40, height * .72) };
      return { shape, cx: width / 2, cy: height * .40, scale: size };
    }

    function draw(dt) {
      organism.step(dt * 60, [cell(from)], [cell(to)], mix, env);
    }

    function frame(dt, { gathered, usable, holding, charge, pointer }) {
      resize();
      if (!organism || !width || !height) return;
      clock += dt;
      env.vanish += ((1 - smooth(.04, .92, gathered)) - env.vanish) * Math.min(1, dt * 3);
      env.mx = pointer.seen ? pointer.x : -9999; env.my = pointer.seen ? pointer.y : -9999;
      env.tilt += ((pointer.seen ? (pointer.x / width - .5) * .35 : 0) - env.tilt) * Math.min(1, dt * 3);
      env.excite += ((holding ? .35 + charge * .65 : 0) - env.excite) * Math.min(1, dt * 5);

      if (charge > 0 || (holding && usable)) {
        // сначала спокойно заканчиваем начатое превращение, затем тело складывается в арку вместе с кольцом
        if (!gathering) {
          if (mix < 1) mix = Math.min(1, mix + dt * 3.2);
          else if (to !== 'arch') { from = to; to = 'arch'; mix = 0; gathering = true; }
        }
        if (gathering) mix += (Math.min(1, charge * 1.12) - mix) * Math.min(1, dt * 7);
      } else if (gathering) {
        mix = Math.max(0, mix - dt * 1.6);
        if (mix <= 0) { to = from; mix = 1; gathering = false; wait = 0; }
      } else if (mix < 1) {
        mix = Math.min(1, mix + dt / MORPH_TIME);
      } else if (usable && !reduced) {
        wait += dt;
        if (wait > HOLD_TIME) { wait = 0; from = to; to = IDLE[next++ % IDLE.length]; if (to === from) to = IDLE[next++ % IDLE.length]; mix = 0; }
      }
      draw(dt);
    }

    /* уход: heading — заголовок следующей страницы (или null), reveal — погасить ночь, arrive — показать заголовок */
    function leave({ heading, reveal, arrive, done }) {
      if (!organism || reduced || !width) { reveal(); arrive(); setTimeout(done, reduced ? 80 : 900); return; }
      const target = (heading && headingShape(heading)) || 'arch';
      const start = target === 'arch' ? { ...cell('arch'), scale: cell('arch').scale * 2.6 } : target;
      from = gathering || to === 'arch' ? 'arch' : to;
      to = start;
      mix = 0;
      gathering = false;
      const began = performance.now();
      let shown = false, revealed = false, last = began;
      leaving = now => {
        if (!leaving) return;
        const t = (now - began) / 1000, dt = Math.min(.05, (now - last) / 1000);
        last = now;
        mix = smooth(0, 1.55, t);
        env.still = target === 'arch' ? 0 : smooth(.2, 1.4, t);
        env.excite = 1 - smooth(.3, 1.3, t);
        env.mx = env.my = -9999;
        env.vanish = smooth(2.05, 3.7, t);
        if (t > .55 && !revealed) { revealed = true; reveal(); }
        if (t > 1.75 && !shown) { shown = true; arrive(); }
        draw(dt || .016);
        if (t < 3.75) requestAnimationFrame(leaving);
        else { leaving = null; done(); }
      };
      requestAnimationFrame(leaving);
      // если кадры не идут (вкладка спрятана), страница всё равно откроется
      setTimeout(() => { if (leaving) { leaving = null; reveal(); arrive(); done(); } }, 6000);
    }

    return {
      frame, leave,
      dispose() { canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(); },
      get state() { return { from: typeof from === 'string' ? from : from.shape, to: typeof to === 'string' ? to : to.shape, mix, vanish: env.vanish, still: env.still, ok: !!organism }; },
      peek: () => organism && organism.finish(),
    };
  }

  return { create, headingShape };
})();
