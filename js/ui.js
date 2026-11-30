/* Вход, роли, подписи, кварталы, заявка и ползунок солнца. */
(() => {
  const $ = s => document.querySelector(s);
  const body = document.body;
  const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const SLUG = { arch: 'zayavka' };
  const slugOf = id => SLUG[id] || id;
  const idOf = slug => slug === 'zayavka' ? 'arch' : slug;
  const HIT_ORDER = ['dev', 'arch', 'lab', 'academy', 'ventures', 'ai', 'enterprise', 'infra'];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let state = 'gate', role = null, hovered = null, focused = null, current = null, touchArmed = null;
  const setState = s => { state = s; body.dataset.state = s; };

  /* ---------- labels and hit testing ---------- */
  const tags = {};
  for (const z of CITY.zones) {
    const t = el(`<button class="tag l${z.level}"><b>${z.title}</b><span class="more"><span><small>${z.promise}</small><i>Войти</i></span></span></button>`);
    t.addEventListener('click', () => go(z.id));
    t.addEventListener('pointerenter', () => setHover(z.id));
    t.addEventListener('pointerleave', () => setHover(null));
    t.addEventListener('focus', () => { focused = z.id; refresh(); });
    t.addEventListener('blur', () => { focused = null; refresh(); });
    $('#labels').append(t);
    tags[z.id] = t;
  }
  const eagleTag = el('<button class="tag l3"><b>Помощник</b><span class="more"><span><small>Подскажу, куда идти</small><i>Спросить</i></span></span></button>');
  eagleTag.addEventListener('click', openHelper);
  eagleTag.addEventListener('pointerenter', () => setHover('eagle'));
  eagleTag.addEventListener('pointerleave', () => setHover(null));
  eagleTag.addEventListener('focus', () => { focused = 'eagle'; refresh(); });
  eagleTag.addEventListener('blur', () => { focused = null; refresh(); });
  $('#labels').append(eagleTag);
  tags.eagle = eagleTag;

  // on a narrow screen only part of the city fits, so every quarter is also in a strip below
  for (const z of CITY.zones.filter(q => q.houses)) {
    const chip = el(`<button data-id="${z.id}">${z.title}</button>`);
    chip.addEventListener('click', () => go(z.id));
    $('#dockList').append(chip);
  }

  const roleZones = () => role ? CITY.roles.find(r => r.id === role).zones : [];

  function refresh() {
    const active = hovered || focused;
    for (const [id, t] of Object.entries(tags)) {
      const level = CITY.byId[id]?.level || 3;
      const picked = roleZones().includes(id);
      const compact = innerWidth < 820;
      t.classList.toggle('active', active === id);
      t.classList.toggle('picked', picked);
      t.classList.toggle('show', level < 3 || picked || active === id || (compact && id !== 'eagle'));
      t.classList.toggle('dim', !!active && active !== id && level < 3);
    }
    document.querySelectorAll('#dockList button').forEach(b => b.classList.toggle('picked', roleZones().includes(b.dataset.id)));
    body.classList.toggle('exploring', !!active && active !== 'eagle');
    body.classList.toggle('pointing', !!hovered);
    Scene.eagle.hover = active === 'eagle';
    if (state === 'zone' && current) Scene.highlight([current], .5);
    else if (active && active !== 'eagle') Scene.highlight([active], 1);
    else Scene.highlight(state === 'city' ? roleZones() : [], .72);
    Sound.zone(active || current);
  }
  function setHover(id) {
    if (id === hovered) return;
    hovered = id;
    if (id) Sound.hover();
    refresh();
  }

  function inside([x, y], poly) {
    let hit = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  }
  function pick(sx, sy) {
    const p = Scene.toImage(sx, sy);
    const e = Scene.eagle;
    if (Math.abs(p[0] - e.x) < e.w * .55 && Math.abs(p[1] - e.y) < e.w * .38) return 'eagle';
    return HIT_ORDER.find(id => inside(p, CITY.byId[id].poly)) || null;
  }

  const stage = $('#stage');
  let drag = null;
  stage.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, moved: 0, last: e.clientX }; });
  stage.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') {
      Scene.look(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1);
      if (state === 'city') setHover(pick(e.clientX, e.clientY));
    }
    if (drag) {
      drag.moved += Math.abs(e.clientX - drag.last);
      if (state === 'city' && innerWidth < innerHeight) Scene.pan(e.clientX - drag.last);
      drag.last = e.clientX;
    }
  });
  stage.addEventListener('pointerleave', () => { Scene.look(0, 0); setHover(null); });
  stage.addEventListener('pointerup', e => {
    const wasDrag = drag && drag.moved > 12;
    drag = null;
    if (state !== 'city' || wasDrag) return;
    const id = pick(e.clientX, e.clientY);
    if (e.pointerType !== 'mouse') {
      // on touch the first tap shows the building, the second one opens it
      if (id !== touchArmed) { touchArmed = id; setHover(id); return; }
    }
    if (id === 'eagle') openHelper();
    else if (id) go(id);
  });

  Scene.onFrame((v, g) => {
    if (state !== 'city') return;
    for (const [id, t] of Object.entries(tags)) {
      const anchor = id === 'eagle' ? [Scene.eagle.x, Scene.eagle.y - 84] : CITY.byId[id].label;
      let [x, y] = Scene.toScreen(anchor[0], anchor[1], v);
      const w = t.offsetWidth, h = t.offsetHeight;
      const offscreen = innerWidth < innerHeight && (x < -w * .2 || x > innerWidth + w * .2);
      x = Math.min(innerWidth - w - 10, Math.max(10, x - w / 2));
      y = Math.min(innerHeight - h - 12, Math.max(innerWidth < 820 ? 200 : 78, y - h));
      t.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      t.style.visibility = offscreen ? 'hidden' : '';
    }
    body.classList.toggle('night', g.night > .45 || g.skyMix > .75 && g.skyTop[2] < .5);
  });

  /* ---------- the way in: a filmed walk from the square into the building ---------- */
  const cinema = $('#cinema'), walk = $('#walk'), room = $('#interior'), roomClip = $('#interiorClip');
  let walkEnd = null;                    // завершает текущий вход: true — дошли, false — передумали
  const FIRST_FRAME = ['loadeddata', 'canplay', 'seeked'];
  function stopWalk(arrived) { walkEnd?.(arrived); }
  function loadRoom(zone) {
    if (!zone.loop || roomClip.dataset.src === zone.loop) return;
    roomClip.dataset.src = zone.loop;
    roomClip.preload = 'auto';
    roomClip.src = `${zone.loop}?v=${CITY_ASSETS.stamp}`;
  }
  function showRoom(zone) {
    room.classList.toggle('full', !!(zone.loop || zone.hall));
    room.style.backgroundImage = zone.interior ? `url(${zone.interior})` : '';
    roomClip.hidden = !zone.loop;
    if (zone.loop) { loadRoom(zone); roomClip.play().catch(() => {}); }
    if (zone.loop || zone.interior) room.classList.add('on');
  }
  function hideRoom() {
    room.classList.remove('on');
    setTimeout(() => { if (!room.classList.contains('on')) roomClip.pause(); }, 1200);
  }
  async function walkIn(zone, my) {
    setState('enter');
    hidePanel();
    hideRoom();
    Scene.highlight([]);
    stopPlay();
    setHour(17.5);                       // ролик снят вечером: солнце сначала плавно уходит в этот час
    loadRoom(zone);
    $('#walkTitle').textContent = zone.walkTitle || zone.title;
    cinema.setAttribute('aria-label', 'Вход: ' + (zone.walkTitle || zone.title));
    if (zone.hall) loadHall(zone);       // зал грузится, пока идёт ролик
    walkSkipped = false;
    if (walk.dataset.src !== zone.walk) { walk.dataset.src = zone.walk; walk.src = `${zone.walk}?v=${zone.walkStamp || CITY_ASSETS.stamp}`; }
    const xs = zone.poly.map(p => p[0]);
    await Scene.settle(reduced ? 1 : 1250, (Math.min(...xs) + Math.max(...xs)) / 2);
    if (my !== token) return false;
    if (reduced) return true;            // без движения: сразу внутрь
    return new Promise(resolve => {
      let guard = 0, pan = null, still = 0;
      // на узком экране видна только часть ролика: ведём её за воротами точно по пути камеры
      const shown = Math.min(1, innerWidth / Math.max(innerWidth, innerHeight * 16 / 9));
      const frames = zone.walkFocus.map(f => ({ objectPosition: (shown < .999 ? Math.min(100, Math.max(0, (f - shown / 2) / (1 - shown) * 100)) : 50) + '% 50%' }));
      const finish = arrived => {
        if (walkEnd !== finish) return;
        walkEnd = null;
        clearTimeout(guard);
        clearTimeout(still);
        FIRST_FRAME.forEach(name => walk.removeEventListener(name, show));
        walk.removeEventListener('ended', onEnd);
        walk.removeEventListener('error', onEnd);
        walk.removeEventListener('playing', onPlaying);
        walk.pause();
        // дошли до зала: последний кадр остаётся на экране, пока не нарисован зал (его сменит enterHall)
        if (!(arrived && zone.hall)) {
          if (arrived) showRoom(zone);
          closeCinema();
          Sound.duck(false);
        }
        walkPan = pan;
        resolve(arrived);
      };
      const onEnd = () => finish(true);
      const onPlaying = () => {
        clearTimeout(guard);
        cinema.classList.add('on');
        pan ||= walk.animate(frames, { duration: (zone.walkSeconds || 4.7) * 1000, fill: 'forwards' });
        Sound.duck(true);
      };
      const play = () => walk.play().catch(() => { walk.muted = true; walk.play().catch(() => finish(true)); });
      // сначала неподвижный первый кадр: картинка площади мягко сменяется 3D-моделью, и только потом камера трогается
      const show = () => {
        if (walkEnd !== finish || still || walk.readyState < 2) return;
        cinema.classList.add('on');
        still = setTimeout(play, 650);
      };
      walkEnd = finish;
      walk.addEventListener('ended', onEnd);
      walk.addEventListener('error', onEnd);
      walk.addEventListener('playing', onPlaying);
      walkPan?.cancel();
      walk.style.objectPosition = frames[0].objectPosition;
      walk.currentTime = 0;
      walk.muted = !Sound.enabled;
      cinema.hidden = false;
      // если ролик так и не пошёл, посетитель всё равно попадает в квартал
      guard = setTimeout(() => finish(true), 9000);
      // ролик мог загрузиться, пока камера вставала на место: проверяем сразу и ждём любое из трёх событий
      FIRST_FRAME.forEach(name => walk.addEventListener(name, show));
      show();
    });
  }
  $('#walkSkip').addEventListener('click', () => { Sound.click(); walkSkipped = true; stopWalk(true); });
  function closeCinema() {
    cinema.classList.remove('on', 'waiting');
    setTimeout(() => { if (!walkEnd && !cinema.classList.contains('on')) { cinema.hidden = true; walk.pause(); walkPan?.cancel(); } }, 750);
  }

  /* ---------- the hall: live 3D after the walk ---------- */
  const hallBox = $('#hall');
  let hall = null, walkSkipped = false, walkPan = null;
  function loadHall(zone) {
    if (hall && hall.id === zone.id) return hall;
    hall?.frame.remove();                // два зала сразу телефону не по силам
    const frame = document.createElement('iframe');
    frame.title = `${zone.title}: живое 3D`;
    hall = { frame, id: zone.id, ready: false, failed: false, waiting: new Set() };
    frame.src = zone.hall;
    hallBox.append(frame);
    return hall;
  }
  const toHall = (type, extra = {}) => hall?.frame.contentWindow?.postMessage({ source: 'avetech-site', type, ...extra }, location.origin);
  addEventListener('message', e => {
    if (!hall || e.source !== hall.frame.contentWindow || e.origin !== location.origin || e.data?.source !== 'avetech-hall') return;
    const m = e.data;
    if (m.type === 'ready') hall.ready = true;
    if (m.type === 'failed') hall.failed = true;
    for (const fn of [...hall.waiting]) fn(m);
    if (state !== 'hall') return;
    if (m.type === 'sound' && ['click', 'seal', 'eagle', 'whoosh'].includes(m.name)) Sound[m.name]();
    if (m.type === 'exit') { Sound.click(); home(); }
    if (m.type === 'request') { Sound.click(); openForm(current, m.title || undefined); }
    if (m.type === 'failed') hallFallback(CITY.byId[current]);
  });
  // для зала заявок: направления, «кто вы» и откуда пришли — по ним заполняется доска
  const formFor = zone => zone.id !== 'arch' ? undefined : {
    zones: CITY.zones.filter(z => z.houses).map(z => [z.id, z.title]), roles: CITY.roles.map(r => [r.id, r.title]), role: role || '',
    whatsapp: CITY.contact.whatsapp,
  };
  // зал встаёт в начальную точку и рисует кадр. true — нарисован, false — 3D на этом устройстве не пошло
  function prepareHall(zone, at) {
    const h = loadHall(zone);
    return new Promise(resolve => {
      if (h.failed) return resolve(false);
      const done = ok => { clearTimeout(guard); h.waiting.delete(listen); resolve(ok); };
      const guard = setTimeout(() => done(false), 40000);
      const listen = m => {
        if (m.type === 'ready') toHall('prepare', { at, form: formFor(zone) });
        if (m.type === 'drawn') done(true);
        if (m.type === 'failed') done(false);
      };
      h.waiting.add(listen);
      if (h.ready) toHall('prepare', { at, form: formFor(zone) });
    });
  }
  function hallFallback(zone) {
    leaveHall();
    closeCinema();
    Sound.duck(false);
    setState('zone');
    refresh();
    if (zone.id === 'arch') return openForm();          // без 3D заявка заполняется в обычном окне
    showRoom(zone);
    showPanel(zone);
  }
  /* at: 'entry' — продолжить с порога после ролика, 'table' — сразу к столу */
  async function enterHall(zone, my, at) {
    setState('hall');
    hidePanel();
    refresh();
    Sound.duck(true);
    const slow = setTimeout(() => { if (my === token) cinema.classList.add('waiting'); }, 700);
    const ok = await prepareHall(zone, at);
    clearTimeout(slow);
    if (my !== token) return;
    if (!ok) return hallFallback(zone);
    const covered = cinema.classList.contains('on');
    hallBox.classList.toggle('now', covered);     // под роликом зал появляется сразу, иначе в смене просвечивал бы город
    hallBox.classList.add('on');
    closeCinema();
    Scene.pause(true);                            // город за залом не рисуем
    setTimeout(() => { if (my === token) { toHall('go'); hall.frame.focus({ preventScroll: true }); } }, covered ? 620 : 300);
  }
  function leaveHall() {
    if (!hallBox.classList.contains('on')) return;
    hallBox.classList.remove('on', 'now');
    hall?.frame.blur();                 // клавиши снова слушает страница сайта
    window.focus();
    setTimeout(() => { if (!hallBox.classList.contains('on')) toHall('pause'); }, 750);
    Scene.pause(false);
  }

  /* ---------- routing between quarters ---------- */
  let onFoot = false;                    // пришли в квартал кликом из города: можно показать вход
  function go(id) {
    Sound.click();
    const hash = '#/' + slugOf(id);
    onFoot = state === 'city';
    if (location.hash === hash) route(); else location.hash = hash;
  }
  function home() {
    if (location.hash && location.hash !== '#/') location.hash = '#/'; else route();
  }
  let token = 0;
  async function route() {
    if (state === 'gate' || state === 'role' || state === 'story') return;
    if (location.hash === '#/story') return replayStory();
    const id = idOf(location.hash.replace(/^#\/?/, ''));
    const zone = CITY.byId[id];
    const my = ++token;
    const arriving = onFoot;
    onFoot = false;
    closeModal();
    stopWalk(false);
    leaveHall();
    if (cinema.classList.contains('on')) closeCinema();
    Sound.duck(false);
    hovered = focused = touchArmed = null;
    document.activeElement?.blur?.();
    if (!zone) return leaveZone();

    hidePanel();
    hideRoom();
    current = id;
    if (zone.walk && arriving) {
      Sound.whoosh();
      const arrived = await walkIn(zone, my);
      if (!arrived || my !== token) return;
      if (zone.hall) return enterHall(zone, my, walkSkipped || reduced ? 'table' : 'entry');
      setState('zone');
      refresh();
      return showPanel(zone);
    }
    setState('zone');
    refresh();
    Sound.whoosh();
    const flight = Scene.flyTo(zone);
    if (id === 'ai') setTimeout(() => { if (my === token) flash(); }, reduced ? 0 : 850);
    await flight;
    if (my !== token) return;
    if (zone.hall) return enterHall(zone, my, 'table');
    showRoom(zone);
    showPanel(zone);
  }
  function leaveZone() {
    const was = current;
    current = null;
    hidePanel();
    hideRoom();
    setState('city');
    if (was) Sound.whoosh();
    Scene.flyTo(null, was ? 1400 : 1);
    refresh();
  }
  addEventListener('hashchange', route);

  function flash() { const f = $('#flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); }

  function hidePanel() {
    const p = $('#panel');
    p.classList.remove('on');
    p.hidden = true;
  }
  function showPanel(z) {
    const p = $('#panel');
    const order = CITY.zones.filter(q => q.houses);
    const next = order[(order.indexOf(z) + 1) % order.length];
    p.innerHTML = `
      <button class="back">← В город</button>
      <p class="eyebrow">${z.promise}</p>
      <h2>${z.title}</h2>
      <p class="lead">${z.lead}</p>
      <ul class="houses">${z.houses.map(([t, d], i) => `
        <li style="animation-delay:${.18 + i * .06}s"><details name="house">
          <summary><span>${roman(i + 1)}</span>${t}</summary>
          <p>${d}</p><button class="link" data-house="${t}">Обсудить это →</button>
        </details></li>`).join('')}
      </ul>
      <button class="primary" data-house="">Обсудить проект</button>
      ${z.walk ? '<button class="again">↻ Пройти вход ещё раз</button>' : ''}
      <button class="next"><span>Следующий квартал</span><b>${next.title} →</b></button>`;
    p.querySelector('.back').addEventListener('click', home);
    p.querySelector('.again')?.addEventListener('click', async () => {
      Sound.click();
      const my = ++token;
      Scene.flyTo(null, 1);
      if (await walkIn(z, my) && my === token) {
        if (z.hall) return enterHall(z, my, walkSkipped || reduced ? 'table' : 'entry');
        setState('zone'); refresh(); showPanel(z);
      }
    });
    p.querySelector('.next').addEventListener('click', () => go(next.id));
    p.querySelectorAll('[data-house]').forEach(b => b.addEventListener('click', () => { Sound.click(); openForm(z.id, b.dataset.house); }));
    p.scrollTop = 0;
    p.hidden = false;
    void p.offsetWidth;
    p.classList.add('on');
  }

  /* ---------- modal windows ---------- */
  const modal = $('#modal'), sheet = $('#sheetBody');
  let opener = null;
  function openModal(html) {
    if (modal.hidden) opener = document.activeElement;
    sheet.innerHTML = html;
    modal.hidden = false;
    modal.querySelector('.close').focus({ preventScroll: true });
  }
  function closeModal() {
    if (modal.hidden) return;
    modal.hidden = true;
    sheet.innerHTML = '';
    opener?.focus?.({ preventScroll: true });
  }
  function dismiss() {
    closeModal();
    if (current === 'arch') home();
  }
  modal.querySelector('.close').addEventListener('click', dismiss);
  modal.addEventListener('pointerdown', e => { if (e.target === modal && current !== 'arch') dismiss(); });
  addEventListener('keydown', e => {
    if (e.key === 'Escape') { if (!modal.hidden) dismiss(); else if (current) home(); }
    if (e.key === 'Tab' && !modal.hidden) {
      const f = [...modal.querySelectorAll('button, input, textarea, a[href]')].filter(x => x.offsetParent);
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  function openMenu() {
    openModal(`<p class="eyebrow">Весь город</p><h2>Все направления</h2><div class="grid">${
      CITY.zones.map(z => `<button class="tile" data-go="${z.id}"><b>${z.title}</b><small>${z.houses ? z.houses.slice(0, 4).map(h => h[0]).join(' · ') + ' и другое' : z.promise}</small></button>`).join('')}</div>`);
    sheet.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => { closeModal(); go(b.dataset.go); }));
  }
  function openAbout() {
    openModal(`<p class="eyebrow">Кодекс AVETECH</p><h2>Технологии империи, которая не остановилась</h2>
      <p class="lead">Искусственный интеллект, цифровые системы, разработка и инфраструктура: от идеи одного основателя до задач масштаба страны.</p>
      <ol class="creed">
        <li>Строим на века: решения должны жить и развиваться.</li>
        <li>Берём задачу целиком и отвечаем за результат.</li>
        <li>Технологии служат людям.</li>
        <li>Безопасность закладываем с первого дня.</li>
        <li>Под большую задачу собираем сильную команду.</li>
      </ol>`);
  }
  document.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => {
    Sound.click();
    ({ menu: openMenu, about: openAbout, story: replayStory })[b.dataset.open]();
  }));

  function openHelper() {
    Sound.eagle();
    openModal(`<p class="eyebrow">Помощник</p><h2>Что вы хотите сделать?</h2><div class="grid">${
      CITY.helper.map(([t, id]) => `<button class="tile" data-go="${id}"><b>${t}</b><small>${CITY.byId[id].title}</small></button>`).join('')}</div>`);
    sheet.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => { closeModal(); go(b.dataset.go); }));
  }

  /* ---------- request form ---------- */
  function openForm(zoneId, house) {
    const data = { zone: zoneId || '', house: house || '', role: role || '', task: house ? `Интересует: ${house}. ` : '', name: '', org: '', contact: '', agree: false };
    let step = 0;
    const chips = (key, list) => `<div class="chips" data-key="${key}">${list.map(([v, t]) => `<button type="button" data-v="${v}" aria-pressed="${data[key] === v}">${t}</button>`).join('')}</div>`;
    const pages = [
      () => `<p class="field">Направление</p>${chips('zone', CITY.zones.filter(z => z.houses).map(z => [z.id, z.title]))}
             <p class="field">Кто вы</p>${chips('role', CITY.roles.map(r => [r.id, r.title]))}`,
      () => `<label class="field">Ваша задача<textarea name="task" rows="6" maxlength="1000" placeholder="Что нужно сделать и какой результат вы ждёте">${escapeHtml(data.task)}</textarea></label>`,
      () => `<label class="field">Имя<input name="name" autocomplete="name" maxlength="80" value="${escapeHtml(data.name)}"></label>
             <label class="field">Организация<input name="org" autocomplete="organization" maxlength="120" value="${escapeHtml(data.org)}"></label>
             <label class="field">Телефон, почта или мессенджер<input name="contact" maxlength="120" value="${escapeHtml(data.contact)}"></label>
             <label class="check"><input type="checkbox" name="agree" ${data.agree ? 'checked' : ''}>Согласен на обработку персональных данных и отправку заявки в WhatsApp для ответа</label>`,
    ];
    const draw = () => {
      openModal(`<p class="eyebrow">Триумфальная арка · шаг ${roman(step + 1)} из III</p><h2>${['С чем вы пришли?', 'Расскажите о задаче', 'Как с вами связаться?'][step]}</h2>
        <div class="steps">${[0, 1, 2].map(i => `<i class="${i <= step ? 'on' : ''}"></i>`).join('')}</div>
        <form novalidate>${pages[step]()}
        <p class="error" role="alert"></p>
        <div class="row">${step ? '<button type="button" class="ghost-dark" data-prev>Назад</button>' : ''}<button class="primary">${step < 2 ? 'Дальше' : 'Поставить печать'}</button></div></form>`);
      sheet.querySelectorAll('.chips button').forEach(b => b.addEventListener('click', () => {
        const key = b.parentElement.dataset.key;
        data[key] = b.dataset.v;
        b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
      }));
      const form = sheet.querySelector('form');
      form.addEventListener('input', e => { if (e.target.name) data[e.target.name] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; });
      sheet.querySelector('[data-prev]')?.addEventListener('click', () => { step--; draw(); });
      form.addEventListener('submit', e => {
        e.preventDefault();
        const error = sheet.querySelector('.error');
        if (step === 0 && !data.zone) { error.textContent = 'Выберите направление.'; return; }
        if (step === 1 && data.task.trim().length < 5) { error.textContent = 'Напишите пару слов о задаче.'; return; }
        if (step === 2) {
          if (!data.name.trim() || !data.contact.trim()) { error.textContent = 'Укажите имя и способ связи.'; return; }
          if (!data.agree) { error.textContent = 'Без согласия мы не сможем принять заявку.'; return; }
          return seal(data);
        }
        Sound.click(); step++; draw();
      });
    };
    draw();
  }
  function seal(data) {
    Sound.seal();
    const url = WhatsAppRequest.link(CITY.contact.whatsapp, {
      ...data, zoneTitle: CITY.byId[data.zone]?.title || '', roleTitle: CITY.roles.find(r => r.id === data.role)?.title || '',
    });
    openModal(`<div class="sealed"><div class="wax">AV</div><h2>Печать поставлена</h2>
      <p class="lead" role="status">${url ? 'Осталось отправить: откроется WhatsApp с готовым текстом. Нажмите там «Отправить».' : 'Номер для заявок пока не подключён, поэтому ничего не отправляется.'}</p>
      ${url ? `<a class="primary" data-wa href="${url}" target="_blank" rel="noopener">Отправить в WhatsApp</a>` : ''}
      <button class="link" data-done>Вернуться в город</button></div>`);
    sheet.querySelector('[data-done]').addEventListener('click', () => { closeModal(); home(); });
    let flown = false;
    sheet.querySelector('[data-wa]')?.addEventListener('click', e => {
      sheet.querySelector('h2').textContent = 'Орёл понёс свиток';
      sheet.querySelector('.lead').textContent = 'Если вы нажали в WhatsApp «Отправить», заявка дойдёт. Если нет, откройте чат ещё раз.';
      e.currentTarget.textContent = 'Открыть WhatsApp ещё раз';
      if (flown) return;
      flown = true;
      setTimeout(() => {
        Sound.eagle();
        $('#courier').animate([
          { transform: `translate(${innerWidth * .52}px, ${innerHeight * .46}px) scale(.5)`, opacity: 0 },
          { transform: `translate(${innerWidth * .34}px, ${innerHeight * .24}px) scale(1.15)`, opacity: 1, offset: .35 },
          { transform: `translate(${-260}px, ${innerHeight * .02}px) scale(.55)`, opacity: .9 },
        ], { duration: reduced ? 1 : 2600, easing: 'cubic-bezier(.4,0,.3,1)' });
      }, 350);
    });
  }
  const escapeHtml = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function roman(n) {
    let out = '';
    for (const [v, s] of [[100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']])
      while (n >= v) { out += s; n -= v; }
    return out;
  }

  /* ---------- sun ---------- */
  const orb = $('#orb'), arc = $('#arc');
  let playing = false;
  const localHour = () => { const d = new Date(); return d.getHours() + d.getMinutes() / 60; };
  function setHour(h) {
    h = ((h % 24) + 24) % 24;
    Scene.setHour(h);
    Sound.setHour(h);
    placeOrb(h);
  }
  function placeOrb(h) {
    const t = h / 24, u = 1 - t;
    const x = u * u * 14 + 2 * u * t * 260 + t * t * 506;
    const y = u * u * 86 + 2 * u * t * -34 + t * t * 86;
    orb.style.left = (x / 520 * 100) + '%';
    orb.style.top = (y / 520 * arc.ownerSVGElement.clientWidth) + 'px';
    const hh = Math.floor(h), mm = Math.floor((h - hh) * 60 / 5) * 5;
    const label = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} · ${Scene.grade(h).label}`;
    $('#clock').textContent = label;
    orb.classList.toggle('moon', !Scene.grade(h).day);
    orb.setAttribute('aria-valuenow', h.toFixed(1));
    orb.setAttribute('aria-valuetext', label);
  }
  function dragSun(e) {
    const r = $('#sun').getBoundingClientRect();
    setHour(Math.min(23.95, Math.max(0, (e.clientX - r.left - r.width * .027) / (r.width * .946) * 24)));
  }
  orb.addEventListener('pointerdown', e => {
    stopPlay();
    orb.setPointerCapture(e.pointerId);
    const move = ev => dragSun(ev);
    orb.addEventListener('pointermove', move);
    orb.addEventListener('pointerup', () => orb.removeEventListener('pointermove', move), { once: true });
  });
  arc.ownerSVGElement.addEventListener('pointerdown', e => { stopPlay(); dragSun(e); });
  orb.addEventListener('keydown', e => {
    const d = { ArrowRight: .5, ArrowUp: .5, ArrowLeft: -.5, ArrowDown: -.5 }[e.key];
    if (d) { e.preventDefault(); stopPlay(); setHour(Scene.getHour() + d); }
  });
  function stopPlay() { playing = false; $('#playDay').setAttribute('aria-pressed', 'false'); $('#playDay').textContent = 'Прожить день'; }
  $('#playDay').addEventListener('click', () => {
    if (playing) return stopPlay();
    playing = true;
    $('#playDay').setAttribute('aria-pressed', 'true');
    $('#playDay').textContent = 'Стоп';
    let last = performance.now();
    const tick = now => {
      if (!playing) return;
      // a whole day in about half a minute
      setHour(Scene.getHour() + Math.min(.05, (now - last) / 1000) * .85);
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  $('#nowBtn').addEventListener('click', () => { stopPlay(); setHour(localHour()); });
  addEventListener('resize', () => { placeOrb(Scene.getHour()); refresh(); });

  $('#soundBtn').addEventListener('click', () => {
    Sound.start();
    $('#soundBtn').setAttribute('aria-pressed', String(Sound.toggle()));
    walk.muted = !Sound.enabled;
  });
  setInterval(() => Sound.train(Scene.trainPresence()), 350);

  /* ---------- role ---------- */
  function setRole(id) {
    role = id;
    const chip = $('#roleChip');
    chip.hidden = false;
    chip.textContent = id ? CITY.roles.find(r => r.id === id).title : 'Кто вы?';
    $('#role').hidden = true;
    setState('city');
    refresh();
    greet();
    if (location.hash.length > 2) route();
  }
  let greeting = null;
  function greet() {
    if (body.classList.contains('greeted') || greeting) return;
    greeting = setTimeout(greeted, 4200);
  }
  function greeted() { clearTimeout(greeting); body.classList.add('greeted'); }
  addEventListener('pointerdown', () => { if (state === 'city') greeted(); });
  for (const r of CITY.roles) {
    const b = el(`<button><b>${r.title}</b><small>${r.note}</small></button>`);
    b.addEventListener('click', () => { Sound.click(); setRole(r.id); });
    $('#roleCards').append(b);
  }
  $('#roleSkip').addEventListener('click', () => { Sound.click(); setRole(null); });
  $('#roleChip').addEventListener('click', () => {
    if (current) { current = null; token++; stopWalk(false); hidePanel(); hideRoom(); history.replaceState(null, '', '#/'); Scene.flyTo(null); }
    setState('role');
    refresh();
    $('#role').hidden = false;
  });

  /* ---------- the prologue with the marble hand ---------- */
  function playStory(after) {
    if (!Story.ready) return false;
    token++;
    stopWalk(false);
    hidePanel();
    hideRoom();
    closeModal();
    current = hovered = focused = null;
    Scene.flyTo(null, 1);
    setState('story');
    refresh();
    const started = Story.start({
      onDone: zone => {
        Scene.pause(false);
        if (!zone) Scene.land();
        after(zone);
      },
    });
    // the city rests while the prologue covers it
    if (started) setTimeout(() => { if (Story.running) Scene.pause(true); }, 120);
    return started;
  }
  function replayStory() {
    history.replaceState(null, '', '#/');
    playStory(zone => {
      setState('city'); greeted(); refresh();
      if (zone) go(zone);
    });
  }

  /* ---------- gate: a living nano-swarm instead of a picture; hold and it becomes the next page (js/intro.js) ---------- */
  const gate = $('#gate');
  const pointer = { x: innerWidth * .5, y: innerHeight * .46, seen: false };
  let holding = false, charge = 0, loaded = 0, shownCount = 1, ready = false, opened = false;
  const intro = Intro.create($('#gateCanvas'), { reduced });

  let gateLast = performance.now();
  function gateFrame(now) {
    if (opened) return;
    const dt = Math.min(.05, Math.max(0, (now - gateLast) / 1000));
    gateLast = now;
    const target = ready ? 100 : Math.max(1, Math.round(loaded * 99));
    shownCount += Math.min(target - shownCount, dt * 62);
    $('#counter').textContent = roman(Math.max(1, Math.floor(shownCount)));
    const usable = shownCount >= 100;
    gate.classList.toggle('usable', usable);
    if (usable) charge = Math.min(1, Math.max(0, charge + (holding ? dt / 2.1 : -dt / .9)));
    Sound.charge(holding && charge < 1 ? charge : 0);
    const ring = $('#gateRing');
    const rx = pointer.seen ? pointer.x : innerWidth / 2, ry = pointer.seen ? pointer.y : innerHeight * .725;
    ring.style.transform = `translate(${rx}px, ${ry}px) scale(${1 + charge * .16})`;
    ring.style.setProperty('--charge', charge);
    ring.classList.toggle('on', usable);
    $('#gateHint').textContent = !usable ? 'Организм собирается' : holding ? 'Идёт идентификация' : 'Нажмите и удерживайте, чтобы войти';
    intro.frame(dt, { gathered: shownCount / 100, usable, holding, charge, pointer });
    if (charge >= 1) return openGate(true);
    requestAnimationFrame(gateFrame);
  }

  /* рой превращается во вторую страницу: складывается в её заголовок и испаряется, открывая её */
  function openGate(withSound) {
    if (opened) return;
    opened = true;
    Sound.charge(0);
    if (withSound) Sound.seal();
    gate.classList.add('open');
    const deepLink = location.hash.length > 2 && location.hash !== '#/story';
    const story = $('#story');
    story.classList.add('arriving');                 // заголовок пролога появится, когда в него сложится рой
    const told = !deepLink && playStory(zone => {
      if (zone) { setRole(null); go(zone); return; }
      setState('role'); $('#role').hidden = false;
    });
    if (!told) { story.classList.remove('arriving'); setTimeout(() => { setState('role'); $('#role').hidden = false; }, reduced ? 50 : 1900); }
    if (withSound) setTimeout(() => Sound.whoosh(), 500);
    intro.leave({
      heading: told ? story.querySelector('.line.title h2') : null,
      reveal: () => gate.classList.add('reveal'),
      arrive: () => story.classList.remove('arriving'),
      done: () => { story.classList.remove('arriving'); gate.remove(); intro.dispose(); },
    });
  }

  const aim = e => { pointer.x = e.clientX; pointer.y = e.clientY; pointer.seen = true; };
  gate.addEventListener('pointermove', aim);
  gate.addEventListener('pointerdown', e => {
    if (e.target.id === 'gateSkip') return;
    aim(e);
    holding = true;
    Sound.start();
    gate.setPointerCapture(e.pointerId);
  });
  for (const type of ['pointerup', 'pointercancel']) gate.addEventListener(type, () => { holding = false; });
  gate.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('keydown', e => {
    if (state === 'gate' && !opened && (e.code === 'Space' || e.code === 'Enter') && document.activeElement?.id !== 'gateSkip') { e.preventDefault(); holding = true; Sound.start(); }
  });
  addEventListener('keyup', e => { if (e.code === 'Space' || e.code === 'Enter') holding = false; });
  $('#gateSkip').addEventListener('click', () => {
    if (!ready) return;
    if (Sound.enabled) { Sound.toggle(); $('#soundBtn').setAttribute('aria-pressed', 'false'); }
    openGate(false);
  });

  requestAnimationFrame(gateFrame);
  Scene.init(p => { loaded = p * .8; })
    // the prologue is a bonus: if it cannot start, the city still opens
    .then(() => Story.load().catch(err => console.warn('Пролог пропущен:', err.message)))
    .then(() => { ready = true; setHour(localHour()); refresh(); })
    .catch(err => { console.error(err); $('#gateText').innerHTML = '<p class="gate-hint">Город не загрузился. Откройте сайт через локальный сервер (файл start.cmd).</p>'; });
})();
