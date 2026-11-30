/* Медальоны: список, рисунок рельефа и форма монеты.
   Чтобы поставить на медальон свой знак или логотип партнёра, добавьте image: 'assets/logos/имя.png'
   (белый рисунок на прозрачном фоне). Чужой логотип ставьте только с правом на это. */
window.COINS = (() => {
  const directions = [
    { label: 'ИНТЕЛЛЕКТ', title: 'ИИ и вычисления', zone: 'ai', icon: 'mind' },
    { label: 'ГОСУДАРСТВО', title: 'Государству и корпорациям', zone: 'enterprise', icon: 'temple' },
    { label: 'РАЗРАБОТКА', title: 'Мастерская разработки', zone: 'dev', icon: 'gear' },
    { label: 'ИНФРАСТРУКТУРА', title: 'Инфраструктура и поставки', zone: 'infra', icon: 'aqueduct' },
    { label: 'СТАРТАПЫ', title: 'Стартапы и венчур', zone: 'ventures', icon: 'rocket' },
    { label: 'АКАДЕМИЯ', title: 'Академия', zone: 'academy', icon: 'book' },
    { label: 'ЛАБОРАТОРИЯ', title: 'Лаборатория будущего', zone: 'lab', icon: 'atom' },
  ];
  const industries = [
    { label: 'ЭНЕРГЕТИКА', icon: 'bolt' }, { label: 'ТРАНСПОРТ', icon: 'wheel' }, { label: 'МЕДИЦИНА', icon: 'staff' },
    { label: 'СТРОИТЕЛЬСТВО', icon: 'column' }, { label: 'ФИНАНСЫ', icon: 'scales' }, { label: 'АГРОСЕКТОР', icon: 'wheat' },
    { label: 'ПРОМЫШЛЕННОСТЬ', icon: 'anvil' }, { label: 'КОСМОС', icon: 'planet' }, { label: 'БЕЗОПАСНОСТЬ', icon: 'shield' },
  ];

  /* every icon is drawn around (0,0) inside a circle of radius 100 */
  function icon(c, name) {
    const line = (...pts) => { c.beginPath(); pts.forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](x, y)); c.stroke(); };
    const poly = (...pts) => { c.beginPath(); pts.forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](x, y)); c.closePath(); c.fill(); };
    const disc = (x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
    const ring = (x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke(); };
    const oval = (x, y, rx, ry, a = 0, fill = false) => { c.beginPath(); c.ellipse(x, y, rx, ry, a, 0, 7); fill ? c.fill() : c.stroke(); };
    c.lineWidth = 13; c.lineCap = c.lineJoin = 'round';
    const draw = {
      mind() {
        const nodes = Array.from({ length: 6 }, (_, i) => [Math.cos(i * Math.PI / 3 - Math.PI / 2) * 82, Math.sin(i * Math.PI / 3 - Math.PI / 2) * 82]);
        c.lineWidth = 9;
        nodes.forEach((n, i) => { line([0, 0], n); line(n, nodes[(i + 1) % 6]); });
        nodes.forEach(([x, y]) => disc(x, y, 16));
        disc(0, 0, 30);
      },
      temple() {
        poly([-92, -34], [0, -92], [92, -34]);
        c.fillRect(-88, -24, 176, 16);
        for (const x of [-66, -22, 22, 66]) c.fillRect(x - 11, 0, 22, 62);
        c.fillRect(-84, 66, 168, 13); c.fillRect(-96, 83, 192, 13);
      },
      gear() {
        c.beginPath();
        for (let i = 0; i < 40; i++) {
          const a = i / 40 * Math.PI * 2, r = i % 4 < 2 ? 90 : 68;
          c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        c.closePath(); c.moveTo(36, 0); c.arc(0, 0, 36, 0, 7, true); c.fill('evenodd');
        disc(0, 0, 14);
      },
      aqueduct() {
        c.fillRect(-96, -62, 192, 16); c.fillRect(-96, 70, 192, 16);
        for (const x of [-64, 0, 64]) { c.beginPath(); c.moveTo(x - 27, 70); c.lineTo(x - 27, 14); c.arc(x, 14, 27, Math.PI, 0); c.lineTo(x + 27, 70); c.stroke(); }
        for (let x = -72; x <= 72; x += 36) { c.beginPath(); c.arc(x, -28, 13, Math.PI, 0); c.lineTo(x + 13, -14); c.moveTo(x - 13, -28); c.lineTo(x - 13, -14); c.stroke(); }
      },
      rocket() {
        c.save(); c.rotate(.62);
        c.beginPath(); c.moveTo(0, -98); c.bezierCurveTo(46, -60, 40, 8, 28, 44); c.lineTo(-28, 44); c.bezierCurveTo(-40, 8, -46, -60, 0, -98); c.fill();
        poly([-30, 6], [-60, 58], [-28, 46]); poly([30, 6], [60, 58], [28, 46]);
        poly([-17, 56], [0, 98], [17, 56]);
        c.globalCompositeOperation = 'destination-out'; disc(0, -34, 17); c.restore();
      },
      book() {
        for (const s of [-1, 1]) {
          c.beginPath(); c.moveTo(0, -42); c.quadraticCurveTo(s * 44, -72, s * 92, -52); c.lineTo(s * 92, 52); c.quadraticCurveTo(s * 44, 34, 0, 64); c.closePath(); c.stroke();
          for (const y of [-24, 0, 24]) { c.lineWidth = 7; c.beginPath(); c.moveTo(s * 18, y); c.quadraticCurveTo(s * 46, y - 14, s * 72, y - 7); c.stroke(); c.lineWidth = 13; }
        }
        line([0, -42], [0, 64]);
      },
      atom() { c.lineWidth = 9; for (const a of [0, Math.PI / 3, -Math.PI / 3]) oval(0, 0, 94, 34, a); disc(0, 0, 19); },
      bolt() { poly([22, -98], [-52, 14], [-4, 14], [-26, 98], [56, -24], [6, -24]); },
      wheel() { ring(0, 0, 86); ring(0, 0, 62); disc(0, 0, 20); c.lineWidth = 9; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; line([0, 0], [Math.cos(a) * 64, Math.sin(a) * 64]); } },
      staff() {
        c.fillRect(-7, -86, 14, 180); disc(0, -92, 15);
        c.beginPath(); c.moveTo(30, -66); c.bezierCurveTo(-62, -58, -56, -22, 0, -12); c.bezierCurveTo(58, -2, 52, 32, 0, 40); c.bezierCurveTo(-40, 46, -34, 68, 8, 74); c.stroke();
        oval(38, -66, 17, 11, 0, true);
      },
      column() {
        c.fillRect(-72, -78, 144, 14);
        c.lineWidth = 11; for (const s of [-1, 1]) { ring(s * 54, -48, 20); disc(s * 54, -48, 6); }
        for (const x of [-30, -10, 10, 30]) c.fillRect(x - 6, -46, 12, 112);
        c.fillRect(-46, 68, 92, 13); c.fillRect(-64, 85, 128, 13);
      },
      scales() {
        c.fillRect(-7, -82, 14, 164); c.fillRect(-48, 82, 96, 14); disc(0, -90, 13); line([-76, -56], [76, -56]);
        for (const s of [-1, 1]) { c.lineWidth = 7; line([s * 76, -56], [s * 48, 14]); line([s * 76, -56], [s * 104, 14]); c.beginPath(); c.arc(s * 76, 14, 30, 0, Math.PI); c.fill(); c.lineWidth = 13; }
      },
      wheat() {
        line([0, 98], [0, -40]);
        for (let i = 0; i < 4; i++) for (const s of [-1, 1]) oval(s * 24, 28 - i * 33, 28, 12, s * -.9, true);
        oval(0, -84, 12, 25, 0, true);
      },
      anvil() {
        poly([-94, -18], [-42, -18], [-42, -34], [84, -34], [84, -4], [38, 10], [28, 42], [62, 72], [-50, 72], [-16, 42], [-26, 12], [-62, 6]);
        c.save(); c.translate(6, -74); c.rotate(-.42); c.fillRect(-42, -17, 50, 34); c.fillRect(4, -7, 72, 14); c.restore();
      },
      planet() { disc(0, 0, 46); c.lineWidth = 10; oval(0, 0, 96, 28, -.42); disc(66, -70, 10); disc(-72, 56, 7); },
      shield() {
        c.beginPath(); c.moveTo(0, -94); c.lineTo(78, -66); c.bezierCurveTo(78, 24, 46, 70, 0, 96); c.bezierCurveTo(-46, 70, -78, 24, -78, -66); c.closePath(); c.stroke();
        line([-34, 0], [-8, 30], [40, -28]);
      },
    };
    draw[name]?.();
  }

  function arcText(c, text, radius, size) {
    c.font = `700 ${size}px "Cormorant Garamond", Georgia, serif`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    const gap = size * .13;
    const widths = [...text].map(ch => c.measureText(ch).width + gap);
    const total = widths.reduce((a, b) => a + b, 0);
    let angle = -Math.PI / 2 - total / radius / 2;
    [...text].forEach((ch, i) => {
      angle += widths[i] / radius / 2;
      c.save(); c.translate(Math.cos(angle) * radius, Math.sin(angle) * radius); c.rotate(angle + Math.PI / 2); c.fillText(ch, 0, 0); c.restore();
      angle += widths[i] / radius / 2;
    });
  }

  /* height map atlas: dark is stone, light is raised gold */
  function atlas(images = {}) {
    const sheet = document.createElement('canvas');
    sheet.width = sheet.height = 2048;
    const out = sheet.getContext('2d');
    out.fillStyle = '#333'; out.fillRect(0, 0, 2048, 2048);
    const tile = document.createElement('canvas');
    tile.width = tile.height = 512;
    const c = tile.getContext('2d');
    [...directions, ...industries].forEach((m, i) => {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, 512, 512);
      c.translate(256, 256);
      c.fillStyle = c.strokeStyle = '#fff';
      c.lineWidth = 7; c.beginPath(); c.arc(0, 0, 244, 0, 7); c.stroke();
      for (let k = 0; k < 76; k++) { const a = k / 76 * Math.PI * 2; c.beginPath(); c.arc(Math.cos(a) * 227, Math.sin(a) * 227, 5.5, 0, 7); c.fill(); }
      arcText(c, m.label, 183, m.label.length > 12 ? 40 : 46);
      for (const dir of [1, -1]) {
        c.lineWidth = 5; c.beginPath(); c.arc(0, 0, 180, Math.PI / 2 + dir * .1, Math.PI / 2 + dir * 1.35, dir < 0); c.stroke();
        for (let k = 0; k < 6; k++) {
          const a = Math.PI / 2 + dir * (.24 + k * .21);
          for (const side of [-1, 1]) {
            c.save(); c.translate(Math.cos(a) * (180 + side * 13), Math.sin(a) * (180 + side * 13)); c.rotate(a + dir * Math.PI / 2 + side * dir * -.55);
            c.beginPath(); c.ellipse(0, 0, 18, 6.5, 0, 0, 7); c.fill(); c.restore();
          }
        }
      }
      c.save(); c.translate(0, 6); c.scale(1.12, 1.12);
      if (m.image && images[m.image]) c.drawImage(images[m.image], -96, -96, 192, 192);
      else icon(c, m.icon);
      c.restore();
      out.filter = 'blur(1.7px)';
      out.drawImage(tile, (i % 4) * 512, Math.floor(i / 4) * 512);
      out.filter = 'none';
    });
    return sheet;
  }

  /* a coin turned on a lathe: raised rim, flat faces that carry the relief */
  function geometry(radius = 1, half = .115) {
    const face = radius * .865;
    const profile = [[0, half], [face, half], [radius * .895, half + .045], [radius * .965, half + .045], [radius * .998, half + .008],
      [radius, half - .03], [radius, -half + .03], [radius * .998, -half - .008], [radius * .965, -half - .045], [radius * .895, -half - .045], [face, -half], [0, -half]];
    const SEG = 96, data = [], index = [];
    for (let k = 0; k < profile.length - 1; k++) {
      const [r0, z0] = profile[k], [r1, z1] = profile[k + 1];
      let nr = z0 - z1, nz = r1 - r0;
      const len = Math.hypot(nr, nz) || 1; nr /= len; nz /= len;
      const side = k === 0 ? 1 : k === profile.length - 2 ? -1 : 0;
      const base = data.length / 9;
      for (let s = 0; s <= SEG; s++) {
        const a = s / SEG * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        for (const [r, z] of [[r0, z0], [r1, z1]]) {
          const x = ca * r, y = sa * r;
          data.push(x, y, z, ca * nr, sa * nr, nz, (side < 0 ? -x : x) / face / 2 + .5, y / face / 2 + .5, side);
        }
      }
      for (let s = 0; s < SEG; s++) {
        const i = base + s * 2;
        index.push(i, i + 1, i + 3, i, i + 3, i + 2);
      }
    }
    return { data: new Float32Array(data), index: new Uint32Array(index) };
  }

  return { directions, industries, atlas, geometry, icon };
})();
