/* Весь звук синтезируется в браузере: чужих записей нет. Включается только после действия посетителя.
   Чтобы не надоедал:
   — нет гудящих слоёв и коротких повторов; ветер едва слышен и дышит порывами, в порыв шелестят листья;
   — звуки города появляются и пропадают: разные птицы, фонтан, далёкий колокол, ночью сверчки и сова;
   — музыка играет отрывками по полминуты с долгими паузами и каждый раз сочиняется заново: другой лад,
     другие аккорды и другие инструменты. */
window.Sound = (() => {
  let ac = null, engine = null, enabled = true, hour = 7.5, ducked = false;
  const level = () => enabled ? (ducked ? .08 : .78) : 0;
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = list => list[Math.floor(Math.random() * list.length)];
  const chance = p => Math.random() < p;
  const hertz = note => 440 * Math.pow(2, (note - 69) / 12);

  const MODES = [[0, 2, 4, 5, 7, 9, 11], [0, 2, 3, 5, 7, 9, 10], [0, 2, 4, 6, 7, 9, 11], [0, 2, 4, 5, 7, 9, 10], [0, 2, 3, 5, 7, 8, 10]];
  const NEXT = [[3, 4, 5, 1, 2], [4, 0, 3], [5, 3, 0], [0, 4, 1], [0, 5, 3], [1, 3, 4], [0, 3]];   // какой аккорд может идти следом

  function makeEngine(ctx) {
    const master = ctx.createGain();
    const soften = ctx.createDynamicsCompressor();
    soften.threshold.value = -12; soften.ratio.value = 2;
    master.gain.value = 0;
    master.connect(soften).connect(ctx.destination);

    // мягкое эхо площади: с ним синтезированные звуки не такие плоские
    const room = ctx.createConvolver();
    const tail = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 2.8), ctx.sampleRate);
    for (let side = 0; side < 2; side++) {
      const data = tail.getChannelData(side);
      let soft = 0;
      for (let i = 0; i < data.length; i++) {
        soft += .35 * ((Math.random() * 2 - 1) - soft);
        data[i] = soft * Math.exp(-i / (ctx.sampleRate * .62));
      }
    }
    room.buffer = tail;
    const wet = ctx.createGain();
    wet.gain.value = .7;
    room.connect(wet).connect(master);

    function gain(value, target = master) {
      const g = ctx.createGain();
      g.gain.value = value;
      g.connect(target);
      return g;
    }
    function bus(value, echo) {
      const g = gain(value);
      if (echo) g.connect(gain(echo, room));
      return g;
    }
    const buses = { wind: bus(1, .1), nature: bus(.9, .4), water: bus(.8, .25), music: bus(.75, .75), ui: bus(.6, .2), train: bus(0) };

    const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 11.3), ctx.sampleRate);
    {
      const d = noise.getChannelData(0);
      let brown = 0, pink = 0;
      for (let i = 0; i < d.length; i++) {
        const w = Math.random() * 2 - 1;
        brown = (brown + .02 * w) / 1.02;
        pink = .97 * pink + .03 * w;
        d[i] = brown * 2.2 + pink * .9 + w * .05;
      }
    }
    function hiss(type, freq, q, target, from = 0, to = null) {
      const src = ctx.createBufferSource();
      src.buffer = noise; src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = type; f.frequency.value = freq; f.Q.value = q;
      src.connect(f).connect(target);
      src.start(from, Math.random() * 10);
      if (to !== null) src.stop(to);
      return f;
    }
    // откуда слышно: сторона и даль (дальнее тише и глуше)
    function place(side, far, target) {
      const quiet = ctx.createGain(), dull = ctx.createBiquadFilter();
      quiet.gain.value = 1 / (1 + far * 1.6);
      dull.type = 'lowpass'; dull.frequency.value = 12000 - 8800 * far;
      quiet.connect(dull);
      if (ctx.createStereoPanner) { const pan = ctx.createStereoPanner(); pan.pan.value = side; dull.connect(pan).connect(target); }
      else dull.connect(target);
      return quiet;
    }
    function tone(freq, at, dur, vol, target, type = 'sine', glideTo = null, attack = .02) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, at);
      if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, at + dur);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(vol, at + attack);
      g.gain.exponentialRampToValueAtTime(.0003, at + Math.max(dur, attack + .02));
      o.connect(g).connect(target);
      o.start(at); o.stop(at + Math.max(dur, attack + .02) + .05);
      return o;
    }

    let h = 7.5;
    const isDay = () => h > 5.2 && h < 20.2;

    // ---------- ветер и листья ----------
    const windLevel = gain(.040, buses.wind);
    const windTone = hiss('lowpass', 340, .4, windLevel);
    function gust(at) {
      const long = rand(5, 11), strong = rand(.065, .13);
      windLevel.gain.setTargetAtTime(strong, at, long * .22);
      windTone.frequency.setTargetAtTime(rand(520, 820), at, long * .25);
      windLevel.gain.setTargetAtTime(rand(.022, .045), at + long * .55, long * .24);
      windTone.frequency.setTargetAtTime(rand(240, 380), at + long * .55, long * .3);
      if (chance(.7)) {                                                 // шелест: мелкие неровные всплески
        const leaves = gain(0, place(rand(-.8, .8), rand(0, .4), buses.nature));
        const top = rand(.012, .03);
        for (let t = at + 1; t < at + long - 1; t += rand(.05, .16)) {
          const shape = Math.sin(Math.PI * (t - at) / long);
          leaves.gain.linearRampToValueAtTime(top * shape * rand(.1, 1), t);
        }
        leaves.gain.linearRampToValueAtTime(0, at + long);
        hiss('highpass', rand(2600, 4200), .5, leaves, at, at + long + .2);
      }
      return long + rand(4, 16);
    }

    // ---------- птицы: несколько разных голосов, каждый раз с другим рисунком ----------
    const CALLS = {
      sparrow(at, to) {
        const f = rand(3100, 4600);
        let t = at;
        for (let i = Math.floor(rand(3, 8)); i > 0; i--) { tone(f * rand(1.15, 1.35), t, rand(.045, .085), .022, to, 'sine', f * rand(.88, 1.02), .006); t += rand(.07, .22); }
      },
      blackbird(at, to) {
        let t = at, f = rand(1700, 2600);
        for (let i = Math.floor(rand(4, 10)); i > 0; i--) {
          const dur = rand(.09, .28), end = f * pick([.84, .9, 1.12, 1.25, 1.34]);
          tone(f, t, dur, .026, to, 'sine', end, .02);
          f = Math.min(3600, Math.max(1500, end * rand(.85, 1.15)));
          t += dur + rand(.01, .13);
        }
      },
      dove(at, to) {
        const f = rand(400, 520);
        let t = at;
        for (const [len, step] of pick([[[.34, 1], [.7, .96]], [[.28, 1], [.28, 1.06], [.6, .94]], [[.5, 1], [.62, .93]]])) {
          tone(f * step, t, len, .045, to, 'sine', f * step * .93, .09);
          t += len + rand(.08, .2);
        }
      },
      swift(at, to) {
        let t = at;
        for (let i = Math.floor(rand(2, 5)); i > 0; i--) { const f = rand(4300, 5600); tone(f, t, rand(.2, .42), .009, to, 'sawtooth', f * .82, .05); t += rand(.25, .8); }
      },
    };
    function birds(at) {
      const kind = pick(h < 9 ? ['sparrow', 'blackbird', 'blackbird', 'sparrow', 'dove'] : h > 18 ? ['swift', 'blackbird', 'dove', 'swift'] : ['sparrow', 'dove', 'blackbird', 'swift']);
      const where = place(rand(-.9, .9), rand(0, .75), buses.nature);
      CALLS[kind](at, where);
      if (chance(.28)) CALLS[kind](at + rand(1.2, 2.8), place(rand(-.9, .9), rand(.4, .9), buses.nature));   // ответ издалека
      const calm = chance(.14) ? rand(18, 34) : 0;                      // иногда птицы надолго умолкают
      return calm + (h < 9 ? rand(2.5, 7) : h > 18 ? rand(5, 13) : rand(7, 19));
    }

    // ---------- ночь ----------
    function crickets(at) {
      const where = place(rand(-.9, .9), rand(.1, .7), buses.nature);
      const f = rand(4150, 4800), pause = rand(.46, .74), long = rand(4, 13);
      for (let t = at; t < at + long; t += pause * rand(.94, 1.06)) {
        const pulses = Math.floor(rand(3, 5));
        for (let i = 0; i < pulses; i++) tone(f, t + i * .052, .036, .0065, where, 'sine', null, .006);
      }
      return long + rand(2, 11);
    }
    function owl(at) {
      const where = place(rand(-.8, .8), rand(.5, .85), buses.nature), f = rand(330, 390);
      tone(f, at, .45, .07, where, 'sine', f * .95, .1);
      tone(f * .97, at + .75, .9, .075, where, 'sine', f * .88, .14);
      return rand(40, 95);
    }

    // ---------- фонтан и колокол ----------
    function fountain(at) {
      const long = rand(18, 34), side = rand(-.7, .7);
      const body = gain(0, place(side, .25, buses.water));
      body.gain.setTargetAtTime(.04, at, 2.2);
      body.gain.setTargetAtTime(0, at + long - 7, 2.0);
      hiss('bandpass', rand(1300, 1900), .55, body, at, at + long + 2);
      const drops = place(side, .3, buses.water);
      for (let t = at + 2; t < at + long - 4; t += rand(.03, .13)) { const f = rand(900, 2500); tone(f, t, rand(.025, .06), rand(.002, .007), drops, 'sine', f * rand(1.15, 1.6), .004); }
      return long + rand(35, 90);
    }
    function bell(at) {
      const where = place(rand(-.6, .6), rand(.55, .85), buses.nature), f = pick([196, 220, 233, 262]);
      const strikes = pick([1, 1, 2, 3]);
      for (let n = 0; n < strikes; n++) {
        [[1, 5.5, .06], [2.0, 4.2, .032], [2.4, 3.4, .022], [3.0, 2.6, .016], [4.5, 1.6, .01]].forEach(([k, dur, vol]) => tone(f * k, at + n * 2.4, dur, vol, where, 'sine', null, .006));
      }
      return rand(75, 170);
    }

    // ---------- музыка: отрывок, потом долгая тишина ----------
    function padNote(freq, at, dur, vol) {
      const warm = ctx.createBiquadFilter(), g = ctx.createGain();
      warm.type = 'lowpass'; warm.frequency.value = rand(650, 1150);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(vol, at + Math.min(2.8, dur * .4));
      g.gain.setTargetAtTime(0, at + dur * .78, dur * .2);
      warm.connect(g).connect(buses.music);
      for (const [type, cents, share] of [['sine', 0, 1], ['triangle', rand(-1, 1), .3]]) {
        const o = ctx.createOscillator(), part = ctx.createGain();
        o.type = type; o.frequency.value = freq; o.detune.value = cents; part.gain.value = share;
        o.connect(part).connect(warm); o.start(at); o.stop(at + dur * 1.5);
      }
    }
    function harp(freq, at, vol) {
      const bright = ctx.createBiquadFilter(), where = place(rand(-.45, .45), .1, buses.music);
      bright.type = 'lowpass';
      bright.frequency.setValueAtTime(3600, at);
      bright.frequency.exponentialRampToValueAtTime(700, at + 1.2);
      bright.connect(where);
      tone(freq, at, rand(1.6, 2.6), vol, bright, 'triangle', null, .006);
      tone(freq * 2, at, rand(.5, .9), vol * .25, bright, 'sine', null, .004);
    }
    function flute(freq, at, dur, vol) {
      const o = tone(freq, at, dur, vol, buses.music, 'sine', null, Math.min(.22, dur * .35));
      const shake = ctx.createOscillator(), depth = ctx.createGain();
      shake.frequency.value = rand(4.4, 5.6); depth.gain.setValueAtTime(0, at); depth.gain.linearRampToValueAtTime(freq * .006, at + dur * .7);
      shake.connect(depth).connect(o.frequency); shake.start(at); shake.stop(at + dur + .1);
      tone(freq * 2, at, dur * .8, vol * .12, buses.music, 'sine', null, .15);
    }
    let lastStyle = '';
    function music(at) {
      const night = !isDay();
      const mode = pick(MODES), root = pick([48, 50, 52, 53, 55, 57]) - (night ? 5 : 0);
      const style = pick((night ? ['pad', 'harp', 'pad'] : ['harp', 'flute', 'pad', 'bells']).filter(s => s !== lastStyle));
      lastStyle = style;
      const note = (degree, up = 0) => root + mode[((degree % 7) + 7) % 7] + 12 * (Math.floor(degree / 7) + up);
      const chords = [0];
      for (let i = Math.floor(rand(2, 5)); i > 0; i--) chords.push(pick(NEXT[chords[chords.length - 1]]));
      chords.push(0);
      let t = at, melody = 7 + pick([0, 2, 4]);
      for (const c of chords) {
        const long = rand(4.8, 7.8);
        const voices = [note(c), note(c + 4), note(c + 2, 1)];
        if (chance(.35)) voices.push(note(c + 6, 1));
        voices.forEach((n, i) => padNote(hertz(n), t + i * rand(.05, .35), long + 2.2, (style === 'pad' ? .019 : .010) * (night ? .7 : 1)));
        if (style === 'harp') {
          const ladder = [note(c, 1), note(c + 2, 1), note(c + 4, 1), note(c, 2), note(c + 2, 2), note(c + 4, 2)];
          const way = pick(['up', 'wave', 'broken']), step = rand(.28, .5);
          let i = 0;
          for (let s = t + rand(.3, 1.1); s < t + long - .4; s += step * (chance(.12) ? 2 : 1), i++) {
            if (chance(.16)) continue;
            const k = way === 'up' ? i % 6 : way === 'wave' ? [0, 1, 2, 3, 4, 5, 4, 3, 2, 1][i % 10] : [0, 2, 1, 3, 2, 4, 3, 5][i % 8];
            harp(hertz(ladder[k]), s, rand(.016, .028) * (night ? .75 : 1));
          }
        } else if (style === 'flute') {
          let s = t + rand(.4, 1.6);
          while (s < t + long - .8) {
            const dur = Math.min(pick([.5, .7, .9, 1.4, 2.0]), t + long - s);
            melody = Math.max(5, Math.min(13, melody + pick([-2, -1, -1, 1, 1, 2, 0, chance(.3) ? 3 : 1])));
            flute(hertz(note(melody, 1)), s, dur * 1.08, .016);
            s += dur + (chance(.24) ? rand(.8, 2.2) : 0);               // вдох между фразами
          }
        } else if (style === 'bells') {
          for (let i = Math.floor(rand(1, 4)); i > 0; i--) {
            const n = hertz(note(c + pick([0, 2, 4, 7]), 2)), s = t + rand(.2, long - 1);
            tone(n, s, 3.4, .013, buses.music, 'sine', null, .008);
            tone(n * 2.76, s, 1.1, .0035, buses.music, 'sine', null, .004);
          }
        }
        t += long;
      }
      return t - at + rand(28, 65);
    }

    // ---------- расписание: каждое событие само называет, через сколько случиться снова ----------
    const plan = [
      { run: gust, when: () => true, first: [1, 4] },
      { run: birds, when: isDay, first: [2, 6] },
      { run: crickets, when: () => !isDay(), first: [.5, 3] },
      { run: crickets, when: () => !isDay(), first: [5, 12] },
      { run: owl, when: () => !isDay(), first: [18, 45] },
      { run: fountain, when: () => true, first: [22, 55] },
      { run: bell, when: isDay, first: [45, 100] },
      { run: music, when: () => true, first: [5, 9] },
    ];
    function schedule(until) {
      for (const item of plan) {
        if (item.at === undefined) item.at = ctx.currentTime + rand(...item.first);
        if (item.at < ctx.currentTime - .5) item.at = ctx.currentTime + rand(...item.first);   // после паузы не вываливаем пропущенное
        while (item.at < until) item.at += item.when() ? Math.max(1, item.run(item.at)) : rand(4, 9);
      }
    }

    const rumble = gain(1, buses.train);
    hiss('lowpass', 130, .8, rumble);

    return {
      master, buses, tone, hiss, gain, place, harp, schedule,
      setHour: value => { h = value; },
    };
  }

  function start() {
    if (ac) { ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    engine = makeEngine(ac);
    engine.setHour(hour);
    engine.master.gain.linearRampToValueAtTime(level(), ac.currentTime + 2.5);
    engine.schedule(ac.currentTime + 1.5);
    setInterval(() => { if (ac.state === 'running') engine.schedule(ac.currentTime + 1.5); }, 350);
  }

  const ramp = (g, v, t = 1.2) => { if (ac && g) g.gain.setTargetAtTime(v, ac.currentTime, t / 3); };

  // ушли на другую вкладку или свернули окно — тишина; вернулись — звук продолжается
  document.addEventListener('visibilitychange', () => {
    if (!ac) return;
    if (document.hidden) ac.suspend(); else ac.resume();
  });

  // отклики на действия: короткие, тихие и не одной и той же нотой
  const SOFT = [523.3, 587.3, 659.3, 784, 880];
  let lastHover = 0, lastZone = null, charger = null;

  return {
    start,
    setHour(h) { hour = h; engine?.setHour(h); },
    get enabled() { return enabled; },
    toggle() {
      enabled = !enabled;
      if (ac) { ac.resume(); ramp(engine.master, level(), .5); }
      return enabled;
    },
    duck(on) { ducked = on; if (engine) ramp(engine.master, level(), 1.1); },
    train(p) { if (engine) ramp(engine.buses.train, p * p * .16, .5); },
    // квартал ИИ и инфраструктуры вместо постоянного гула отзывается одним коротким переливом
    zone(id) {
      if (id === lastZone) return;
      lastZone = id;
      if (!engine || (id !== 'ai' && id !== 'infra')) return;
      [659.3, 987.8, 1318.5].forEach((f, i) => engine.tone(f, ac.currentTime + i * .09, 1.4, .022, engine.buses.ui, 'sine', null, .03));
    },
    hover() {
      if (!engine || ac.currentTime - lastHover < 1.1) return;
      lastHover = ac.currentTime;
      engine.tone(pick(SOFT), ac.currentTime, .4, .03, engine.buses.ui, 'sine', null, .008);
    },
    click() {
      if (!engine) return;
      const f = pick(SOFT);
      engine.tone(f, ac.currentTime, .45, .07, engine.buses.ui, 'sine', null, .006);
      engine.tone(f * 1.5, ac.currentTime + .07, .6, .05, engine.buses.ui, 'sine', null, .006);
    },
    whoosh() {
      if (!engine) return;
      const g = engine.gain(0, engine.buses.ui), t = ac.currentTime;
      const f = engine.hiss('bandpass', 250, .8, g, t, t + 1.8);
      f.frequency.exponentialRampToValueAtTime(1500, t + .8);
      f.frequency.exponentialRampToValueAtTime(200, t + 1.6);
      g.gain.linearRampToValueAtTime(.32, t + .6);
      g.gain.linearRampToValueAtTime(0, t + 1.6);
      setTimeout(() => g.disconnect(), 1900);
    },
    charge(p) {
      if (!engine) return;
      if (!charger) {
        charger = engine.gain(0, engine.buses.ui);
        charger.voices = [1, 1.5].map(m => { const o = ac.createOscillator(); o.type = 'triangle'; o.frequency.value = 110 * m; o.connect(charger); o.start(); return [o, m]; });
      }
      charger.gain.setTargetAtTime(p > 0 ? .04 + p * .16 : 0, ac.currentTime, .06);
      charger.voices.forEach(([o, m]) => o.frequency.setTargetAtTime((110 + p * 260) * m, ac.currentTime, .06));
    },
    seal() { if (engine) [293.7, 440, 587.3, 880].forEach((f, i) => engine.tone(f, ac.currentTime + i * .06, 3, .12, engine.buses.ui, 'sine', null, .01)); },
    eagle() {
      if (!engine) return;
      engine.tone(2100, ac.currentTime, .5, .06, engine.buses.ui, 'sawtooth', 1300, .04);
      engine.tone(2300, ac.currentTime + .55, .7, .05, engine.buses.ui, 'sawtooth', 1200, .05);
    },
    /* запись пробы без колонок: тот же звук, что услышит посетитель, за seconds секунд в указанный час */
    async sample(seconds, atHour) {
      const off = new OfflineAudioContext(2, 44100 * seconds, 44100);
      const test = makeEngine(off);
      test.setHour(atHour);
      test.master.gain.value = .78;
      test.schedule(seconds);
      return off.startRendering();
    },
  };
})();
