// Зал заявок: решётка, форма на мраморной доске, печать и орёл. Картинку и камеру ведёт app.js.
// Всё движение считается здесь по формулам; сцена и свет приходят из arch_hall.py (data_arch/).
// После печати посетитель отправляет заявку в WhatsApp (whatsapp.js): орёл улетает, когда нажата кнопка отправки.
window.Petition = (() => {
  'use strict';

  const DEG = Math.PI / 180;
  const CARD_W = 640;
  let api = null, data = null, card = null, done = null, cardH = 790;
  let stage = 'form';                       // form → sending → ready (ждём отправки) → sending → done
  let released = false;
  const HOLD = 2.42;                        // здесь печать уже стоит, а орёл ещё на колонне
  let clock = 0, sent = 0, step = 0, heard = {};
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let options = {
    whatsapp: '',
    zones: [['ai', 'ИИ и вычисления'], ['enterprise', 'Государству и корпорациям'], ['dev', 'Мастерская разработки'], ['infra', 'Инфраструктура и поставки'],
      ['ventures', 'Стартапы и венчур'], ['academy', 'Академия'], ['lab', 'Лаборатория будущего']],
    roles: [['gov', 'Государство'], ['corp', 'Крупный бизнес'], ['world', 'Международный партнёр'], ['startup', 'Основатель или инвестор'], ['smb', 'Малый и средний бизнес']],
  };
  const values = { zone: '', role: '', task: '', name: '', org: '', contact: '', agree: false };

  // ---------------------------------------------------------------- матрицы (по столбцам, как в WebGL)
  const smooth = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
  const mix = (a, b, k) => a + (b - a) * k;
  function mul(a, b) {
    const m = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) m[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return m;
  }
  const move = (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
  const rx = (a) => new Float32Array([1, 0, 0, 0, 0, Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1]);
  const ry = (a) => new Float32Array([Math.cos(a), 0, -Math.sin(a), 0, 0, 1, 0, 0, Math.sin(a), 0, Math.cos(a), 0, 0, 0, 0, 1]);
  const rz = (a) => new Float32Array([Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const size = (s) => new Float32Array([s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1]);
  const HIDDEN = size(0);
  const bezier = (p, k) => [0, 1, 2].map((i) => (1 - k) ** 3 * p[0][i] + 3 * (1 - k) ** 2 * k * p[1][i] + 3 * (1 - k) * k * k * p[2][i] + k ** 3 * p[3][i]);
  const add = (a, x, y, z) => [a[0] + x, a[1] + y, a[2] + z];
  const nodes = {};

  // ---------------------------------------------------------------- движение
  // где орёл в момент t после печати: на колонне → навстречу свитку перед прессом → вверх в световой фонарь
  function eagleAt(t) {
    const perch = data.eagle.perch, grab = add(data.eagle.hand, 0, 0, 0.10), out = data.oculus;
    const first = [perch, add(perch, -0.2, -1.35, 1.0), add(grab, 0.75, -0.15, 0.95), grab];
    const second = [grab, add(grab, -0.9, -0.35, 0.65), [-0.55, 9.5, 5.9], out];
    if (t < 2.65) return perch;
    if (t < 4.30) return bezier(first, smooth(2.65, 4.30, t));
    if (t < 4.70) return add(grab, 0, 0, Math.sin((t - 4.3) / 0.4 * Math.PI) * -0.05);
    const k = Math.min(1, (t - 4.7) / 2.9);
    return bezier(second, k * k * (1.6 - 0.6 * k));
  }

  function animate(frame) {
    const open = smooth(data.open[0], data.open[1], frame / data.fps);
    const t = stage === 'form' ? -1 : sent;
    const pressed = Math.pow(smooth(1.18, 1.50, t), 2) * (1 - smooth(1.95, 2.55, t));
    const pull = smooth(0.95, 1.48, t) * (1 - smooth(1.95, 2.65, t));
    const flying = smooth(2.45, 2.85, t);
    // крылья: на колонне приподняты и чуть дышат, в полёте машут
    const beat = Math.sin((t - 2.6) * Math.PI * 2 * (t < 4.7 ? 2.3 : 2.0));
    const raise = mix((15 + Math.sin(clock * 1.25) * 3.0) * DEG, (8 + beat * 40) * DEG, flying);
    const sweep = mix(34 * DEG, (3 + Math.cos((t - 2.6) * Math.PI * 4.3) * 7) * DEG, flying);

    // тело орла: положение и разворот по ходу полёта
    let eagle = new Float32Array(data.nodes.eagle.matrix);
    if (t >= 2.45) {
      const here = eagleAt(t), ahead = eagleAt(t + 0.12);
      const dx = ahead[0] - here[0], dy = ahead[1] - here[1], dz = ahead[2] - here[2], flat = Math.hypot(dx, dy);
      const rest = data.eagle.yaw;
      const turnTo_ = (from, to, k) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;
      let heading = turnTo_(rest, flat > 0.004 ? Math.atan2(dx, -dy) : rest, smooth(2.65, 3.2, t));
      // у свитка орёл разворачивается грудью к зрителю: крылья раскрываются в обе стороны
      const eye = data.poses[data.table], front = Math.atan2(eye[0] - here[0], -(eye[1] - here[1]));
      heading = turnTo_(heading, front, smooth(3.45, 4.15, t) * (1 - smooth(4.75, 5.35, t)));
      const climb = -Math.atan2(dz, Math.max(flat, 0.03)) * 0.45 * smooth(4.7, 5.3, t);
      const shrink = data.eagle.size * (1 - 0.45 * smooth(6.6, 7.6, t));
      const bob = beat * -0.035 * flying;
      eagle = t > 7.62 ? HIDDEN : mul(move(here[0], here[1], here[2] + bob), mul(rz(heading), mul(rx(climb), size(shrink))));
    }

    nodes.gate_l = mul(data.nodes.gate_l.matrix, rz(open * 101 * DEG));
    nodes.gate_r = mul(data.nodes.gate_r.matrix, rz(-open * 101 * DEG));
    nodes.platen = mul(data.nodes.platen.matrix, move(0, 0, -data.press.drop * pressed));
    nodes.lever = mul(data.nodes.lever.matrix, rz(-pull * 56 * DEG));
    nodes.eagle = eagle;
    nodes.wing_l = mul(eagle, mul(data.nodes.wing_l.matrix, mul(rz(-sweep), ry(raise))));
    nodes.wing_r = mul(eagle, mul(data.nodes.wing_r.matrix, mul(rz(sweep), ry(-raise))));

    // свиток ложится на стол пресса; после печати сам поднимается вперёд навстречу орлу, и орёл уносит его в когтях
    if (t < 0.25) nodes.scroll = HIDDEN;
    else if (t < 4.5) {
      const lay = smooth(0.25, 0.85, t), rise = smooth(2.45, 4.15, t);
      const rest = mul(data.nodes.scroll.matrix, mul(move(0, 0, (1 - lay) * 0.30), size(0.35 + 0.65 * lay)));
      if (rise > 0) {
        const from = data.eagle.bed, to = data.eagle.hand, lift = Math.sin(rise * Math.PI) * 0.22;
        for (let i = 0; i < 3; i++) rest[12 + i] = mix(from[i], to[i], rise) + (i === 2 ? lift : 0);
      }
      nodes.scroll = rest;
    } else nodes.scroll = t > 7.62 ? HIDDEN : mul(eagle, mul(move(0, -0.005, -0.050), size(1 / data.eagle.size)));
    const stamp = t - 1.52;
    nodes.seal = stamp < 0 ? HIDDEN : mul(nodes.scroll, mul(data.nodes.seal.matrix, size(1 + 0.55 * Math.exp(-stamp * 9) * Math.cos(stamp * 17))));
  }

  // куда смотрит камера, пока ставится печать и улетает орёл
  function look(dt) {
    const state = api.state;
    if (state.mode !== 'show') return;
    const [x, y, z, yaw0, tilt0, shift0] = data.poses[data.table];
    let target = null, weight = 1;
    if (sent < 2.9) target = add(data.press.at, 0.15, 0, 0.18);
    else if (sent < 7.3) target = eagleAt(sent);
    if (!target) weight = 0;
    let yaw = 0, pitch = 0;
    if (target) {
      const raw = Math.atan2(target[0] - x, target[1] - y) - yaw0;
      yaw = Math.atan2(Math.sin(raw), Math.cos(raw)) * weight;
      const base = tilt0 + Math.atan(shift0 * 36 / data.lens);
      pitch = Math.max(-0.35, Math.min(0.62, (Math.atan2(target[2] - z, Math.hypot(target[0] - x, target[1] - y)) - base) * weight));
    }
    const ease = 1 - Math.exp(-dt * (sent < 2.9 ? 2.0 : 2.7));
    state.yaw += (yaw - state.yaw) * ease;
    state.pitch += (pitch - state.pitch) * ease;
  }

  function update(dt) {
    clock += dt;
    if (stage !== 'form') {
      const before = sent;
      sent += dt * (reduced ? 3 : 1);
      if (!released) {                       // свиток запечатан и ждёт, пока посетитель нажмёт «Отправить в WhatsApp»
        sent = Math.min(sent, HOLD);
        if (sent >= HOLD && stage === 'sending') offer();
      }
      const at = (time, name) => { if (before < time && sent >= time && !heard[name]) { heard[name] = true; api.tell('sound', { name }); } };
      at(1.50, 'seal');
      at(2.70, 'eagle');
      look(dt);
      if (stage === 'sending' && sent >= 7.9) finish();
    }
    animate(api.state.frame);
  }
  const nodeMatrix = (name) => nodes[name] || HIDDEN;
  // в обзорной точке объектив чуть шире, чтобы были видны и пол, и фонарь; на пороге он тот же, что в ролике
  const widen = (frame) => { const s = frame / data.fps; return 0.30 * smooth(1.3, 3.9, s) * (1 - smooth(5.0, 7.3, s)); };

  // ---------------------------------------------------------------- форма на доске
  const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const chips = (key, list) => `<div class="chips" data-key="${key}">${list.map(([v, t]) => `<button type="button" data-v="${v}" aria-pressed="${values[key] === v}">${escape(t)}</button>`).join('')}</div>`;
  const PAGES = [
    () => `<p class="field">Направление</p>${chips('zone', options.zones)}<p class="field">Кто вы</p>${chips('role', options.roles)}`,
    () => `<label class="field">Что нужно сделать и какой результат вы ждёте<textarea name="task" maxlength="1000" placeholder="Напишите своими словами">${escape(values.task)}</textarea></label>`,
    () => `<label class="field">Имя<input name="name" autocomplete="name" maxlength="80" value="${escape(values.name)}"></label>
      <label class="field">Организация<input name="org" autocomplete="organization" maxlength="120" value="${escape(values.org)}"></label>
      <label class="field">Телефон, почта или мессенджер<input name="contact" maxlength="120" value="${escape(values.contact)}"></label>
      <label class="check"><input type="checkbox" name="agree" ${values.agree ? 'checked' : ''}><span>Согласен на обработку персональных данных и отправку заявки в WhatsApp для ответа</span></label>`,
  ];
  const TITLES = ['С чем вы пришли?', 'Расскажите о задаче', 'Как с вами связаться?'];
  const ROMAN = ['I', 'II', 'III'];

  function draw() {
    card.innerHTML = `<p class="eyebrow">Зал заявок · шаг ${ROMAN[step]} из III</p><h2>${TITLES[step]}</h2>
      <div class="steps">${[0, 1, 2].map((i) => `<i class="${i <= step ? 'on' : ''}"></i>`).join('')}</div>
      <form novalidate><div class="page">${PAGES[step]()}</div><p class="error" role="alert"></p>
      <div class="row">${step ? '<button type="button" class="back" data-prev>Назад</button>' : ''}<button class="main">${step < 2 ? 'Дальше' : 'Поставить печать'}</button></div></form>`;
    card.querySelectorAll('.chips button').forEach((b) => b.addEventListener('click', () => {
      const key = b.parentElement.dataset.key;
      values[key] = b.dataset.v;
      b.parentElement.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b));
      api.tell('sound', { name: 'click' });
    }));
    const form = card.querySelector('form');
    form.addEventListener('input', (e) => { if (e.target.name) values[e.target.name] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; });
    card.querySelector('[data-prev]')?.addEventListener('click', () => { step -= 1; draw(); });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const error = card.querySelector('.error');
      if (step === 0 && !values.zone) { error.textContent = 'Выберите направление.'; return; }
      if (step === 1 && values.task.trim().length < 5) { error.textContent = 'Напишите пару слов о задаче.'; return; }
      if (step === 2) {
        if (!values.name.trim() || !values.contact.trim()) { error.textContent = 'Укажите имя и способ связи.'; return; }
        if (!values.agree) { error.textContent = 'Без согласия мы не сможем принять заявку.'; return; }
        send();
        return;
      }
      api.tell('sound', { name: 'click' });
      step += 1;
      draw();
      card.querySelector('textarea, input')?.focus({ preventScroll: true });
    });
  }

  function send() {
    stage = 'sending';
    sent = 0;
    released = false;
    heard = {};
    document.activeElement?.blur?.();
    api.state.turn = null;
    api.state.mode = 'show';
    card.classList.remove('on');
  }

  const titleOf = (list, id) => (list.find(([key]) => key === id) || [])[1] || '';
  const waLink = () => window.WhatsAppRequest.link(options.whatsapp,
    { ...values, zoneTitle: titleOf(options.zones, values.zone), roleTitle: titleOf(options.roles, values.role) });

  function show(html) {
    done.innerHTML = html;
    done.hidden = false;
    done.querySelector('[data-city]')?.addEventListener('click', () => { api.tell('exit'); if (!api.embed) again(); });
    done.querySelector('[data-again]')?.addEventListener('click', again);
    done.querySelector('[data-edit]')?.addEventListener('click', edit);
    done.querySelector('a, button').focus({ preventScroll: true });
  }

  // печать стоит: заявку отправляет сам посетитель, по его нажатию открывается WhatsApp и взлетает орёл
  function offer() {
    stage = 'ready';
    const url = waLink();
    if (!url) {
      show(`<h2>Печать поставлена</h2><p>Номер для заявок пока не подключён, поэтому ничего не отправляется.</p>
        <div class="row"><button class="main" data-city>Вернуться в город</button><button class="back" data-edit>Изменить</button></div>`);
      return;
    }
    show(`<h2>Печать поставлена</h2><p>Осталось отправить: откроется WhatsApp с готовым текстом. Нажмите там «Отправить».</p>
      <div class="row"><a class="main" data-wa href="${url}" target="_blank" rel="noopener">Отправить в WhatsApp</a><button class="back" data-edit>Изменить</button></div>`);
    done.querySelector('[data-wa]').addEventListener('click', () => {
      api.tell('sound', { name: 'whoosh' });
      setTimeout(() => { released = true; stage = 'sending'; done.hidden = true; }, 60);     // сначала браузер открывает ссылку
    });
  }

  function finish() {
    stage = 'done';
    show(`<h2>Орёл понёс свиток</h2><p>Если вы нажали в WhatsApp «Отправить», заявка дойдёт. Если нет, откройте чат ещё раз.</p>
      <div class="row"><button class="main" data-city>Вернуться в город</button><a class="back" href="${waLink()}" target="_blank" rel="noopener">Открыть WhatsApp</a></div>
      <button class="again" data-again>Ещё одна заявка</button>`);
  }

  function restore(toStep) {
    done.hidden = true;
    stage = 'form';
    released = false;
    sent = 0;
    step = toStep;
    draw();
    api.state.mode = 'idle';
    api.turnTo(data.poses[data.table][3]);
  }
  const edit = () => restore(2);
  function again() {
    values.task = '';
    values.agree = false;
    restore(0);
  }

  // положение доски на экране: плоская страница растягивается точно по четырём углам 3D-доски
  function homography(w, h, q) {
    const src = [[0, 0], [w, 0], [w, h], [0, h]], m = [];
    src.forEach(([u, v], i) => {
      const [x, y] = q[i];
      m.push([u, v, 1, 0, 0, 0, -u * x, -v * x, x], [0, 0, 0, u, v, 1, -u * y, -v * y, y]);
    });
    for (let c = 0; c < 8; c++) {
      let best = c;
      for (let r = c + 1; r < 8; r++) if (Math.abs(m[r][c]) > Math.abs(m[best][c])) best = r;
      [m[c], m[best]] = [m[best], m[c]];
      for (let r = 0; r < 8; r++) {
        if (r === c) continue;
        const f = m[r][c] / m[c][c];
        for (let k = c; k < 9; k++) m[r][k] -= f * m[c][k];
      }
    }
    const h_ = m.map((row, i) => row[8] / row[i]);
    return `matrix3d(${h_[0]},${h_[3]},0,${h_[6]},${h_[1]},${h_[4]},0,${h_[7]},0,0,1,0,${h_[2]},${h_[5]},0,1)`;
  }

  function place(cam, canvas) {
    const state = api.state, w = canvas.clientWidth, h = canvas.clientHeight;
    const arrived = Math.abs(state.frame - data.table) < 1 && (state.mode === 'idle') && stage === 'form';
    const narrow = w < 760 || w / h < 0.95;
    card.classList.toggle('sheet', narrow);
    let visible = arrived;
    if (visible && !narrow) {
      const m = cam.viewProj;
      const corners = data.slab.map(([x, y, z]) => {
        const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
        if (cw < 0.1) visible = false;
        return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / cw + 1) / 2 * w, (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / cw) / 2 * h];
      });
      if (visible) {
        // доска чуть крупнее нужного для букв: высота страницы подстраивается под пропорции доски
        const wide = Math.hypot(corners[1][0] - corners[0][0], corners[1][1] - corners[0][1]);
        const tall = Math.hypot(corners[3][0] - corners[0][0], corners[3][1] - corners[0][1]);
        cardH = Math.round(CARD_W * Math.max(1.05, Math.min(1.45, tall / wide)));
        card.style.width = CARD_W + 'px';
        card.style.height = cardH + 'px';
        card.style.transform = homography(CARD_W, cardH, corners);
      }
    } else if (narrow) {
      card.style.transform = card.style.width = card.style.height = '';
    }
    card.classList.toggle('on', visible);
    card.inert = !visible;
  }

  function init(engine) {
    api = engine;
    data = api.data;
    document.body.classList.add('petition');
    document.title = 'AVETECH — зал заявок';
    const sub = document.querySelector('#loader .sub');
    if (sub) sub.textContent = 'Зал заявок';
    const small = document.querySelector('#top .brand span');
    if (small) small.textContent = 'Зал заявок';
    const note = document.querySelector('#loader .note');
    if (note) note.textContent = 'Открываем зал заявок…';
    card = document.createElement('section');
    card.id = 'slabForm';
    card.setAttribute('aria-label', 'Заявка на мраморной доске');
    card.inert = true;
    done = document.createElement('section');
    done.id = 'sealed';
    done.hidden = true;
    done.setAttribute('role', 'dialog');
    document.body.append(card, done);
    for (const el of [card, done]) {
      for (const type of ['keydown', 'wheel', 'pointerdown']) el.addEventListener(type, (e) => { if (!(type === 'keydown' && e.key === 'Escape')) e.stopPropagation(); }, { passive: type !== 'keydown' });
    }
    draw();
    animate(data.entry);
  }

  // что прислала страница сайта: список направлений, кто вы, откуда пришли
  function setup(form) {
    if (form) {
      options.whatsapp = form.whatsapp || '';
      if (form.zones?.length) options = { ...options, zones: form.zones, roles: form.roles };
      if (form.role) values.role = form.role;
      if (form.zone) values.zone = form.zone;
      if (form.house && !values.task) values.task = `Интересует: ${form.house}. `;
    }
    if (!card) return;
    if (stage !== 'form') {
      if (released) { step = 0; values.task = ''; values.agree = false; }     // не отправленную заявку не стираем
      done.hidden = true; stage = 'form'; released = false; sent = 0;
    }
    draw();
  }

  return { init, setup, update, nodeMatrix, place, widen };
})();
