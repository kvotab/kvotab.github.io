/* ==========================================================================
   GRÖNSAKSLANDET: THE GARDEN AT THE TOP OF THE DAY

   A raised bed for each in the family, with the animal they have chosen
   looking over its edge and what they have eaten that day planted in it. Over
   it the sky with a rainbow in five bands, one for each colour a sort can have;
   between them, on the grass, whatever the family has watered forth.

     build      puts it into the page
     refresh    makes it show a day as it stands; what is there already stays
                where it is, so that only what is new moves
     feed       a sort goes from where it was pressed to those who ate it
     cheer      flowers, for a goal or a whole rainbow
     point      shows once more what has just come to the garden

   The sky follows the clock and the year: it is dark at five in December and
   light at ten in June. Another day than today is always seen by day.
   ========================================================================== */
(function (root) {
  'use strict';

  const { $, h, icon, stray, calm, aim } = root.GR_DOM, P = root.GR_PICS, S = root.GR_STORE, G = root.GR_GAME, B = root.GR_BRUSH;
  const { C, solid, flat, line, frill, leafShape, oval, dots } = B;

  // ── Light and season ─────────────────────────────────────────────────────

  // When the sun rises and sets where most of Sweden lives, in the middle of each month, by the clock on the wall.
  const SUN = [[8.5, 15.3], [7.4, 16.7], [6.1, 17.8], [5.6, 20.1], [4.3, 21.3], [3.5, 22.1], [4, 21.8], [5.2, 20.5], [6.4, 19], [7.6, 17.6], [7.8, 15.3], [8.6, 14.8]];
  /** dawn, day, dusk or night. */
  function light(now) {
    const t = now.getHours() + now.getMinutes() / 60, [up, down] = SUN[now.getMonth()];
    if (t < up - 0.7 || t > down + 0.8) return 'night';
    return t < up + 0.9 ? 'dawn' : t > down - 0.9 ? 'dusk' : 'day';
  }
  const season = month => (month === 12 || month < 3 ? 'winter' : month < 6 ? 'spring' : month < 9 ? 'summer' : 'autumn');

  const SKY = { dawn: ['#9fbdea', '#ffdcc0'], day: ['#84c9ef', '#ddf2fb'], dusk: ['#7a8bd0', '#ffc39c'], night: ['#17204a', '#4a5b94'] };
  const LAND = {             // far hill, near hill, grass
    winter: ['#dbe8ef', '#e9f1f5', '#f6fafb'],
    spring: ['#b7dc93', '#a2d27a', '#8cc665'],
    summer: ['#a3d27d', '#86c263', '#72b352'],
    autumn: ['#dcc588', '#c5b364', '#a9ab57'],
  };
  const mix = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
  const DIM = { dawn: 0.06, day: 0, dusk: 0.16, night: 0.52 };

  // ── Trees ────────────────────────────────────────────────────────────────

  const spruce = snow => flat('M46 84h8v14h-8z', C.soil[0])
    + [[52, 90, 27], [34, 68, 23], [14, 46, 18]].map(([top, foot, w]) => solid(`M50 ${top}C54 ${top + 10} ${50 + w * 0.8} ${foot - 8} ${50 + w} ${foot - 3}Q50 ${foot + 7} ${50 - w} ${foot - 3}C${50 - w * 0.8} ${foot - 8} 46 ${top + 10} 50 ${top}Z`, 'ink', { off: [-4, -2] })
      + (snow ? flat(`M50 ${top}C53 ${top + 8} ${50 + w * 0.4} ${top + 15} ${50 + w * 0.56} ${top + 19}Q${50 + w * 0.3} ${top + 16} 53 ${top + 21}Q48 ${top + 16} ${50 - w * 0.25} ${top + 21}Q${50 - w * 0.4} ${top + 16} ${50 - w * 0.6} ${top + 20}C${50 - w * 0.4} ${top + 15} 47 ${top + 8} 50 ${top}Z`, '#fff') : '')).join('');
  const CROWN = { spring: ['#c5e08a', '#a3c867', '#e2f1b8'], summer: 'leaf', autumn: ['#eda13a', '#cf7c22', '#ffc978'] };
  const tree = at => {
    const trunk = line('M50 98V56M50 74L36 60M50 70L64 56', C.brown[1], 5);
    if (at === 'winter') return trunk + line('M50 60V34M50 58L38 42M50 52L62 38M38 60L26 54M62 57L74 50M42 47L34 44M58 43L66 40', C.brown[1], 3) + line('M27 52.5l8 4M63 54l9-5M51 33v6M37 41l6 7', '#fff', 2);
    return trunk + solid(frill(50, 38, 34, 30, 11, 4, 8), CROWN[at], { off: [-5, -5] })
      + (at === 'spring' ? dots([[34, 30, 2.6], [48, 20, 2.6], [62, 30, 2.6], [54, 40, 2.6], [38, 46, 2.6], [68, 44, 2.6]], '#f7a8bd') : at === 'autumn' ? dots([[36, 32, 2], [58, 24, 2], [64, 42, 2], [44, 48, 2]], '#c9622f') : dots([[37, 30, 3], [60, 27, 3], [66, 44, 3], [45, 47, 3]], '#e4453a'));
  };

  // ── Where things stand: the middle in hundredths of the width, the foot over the grass, how large ─

  // (Clear of the day's name to the left and of the ring to the right.)
  const PLACE = {
    vaderkvarn: [50, 21, 46], vaxthus: [78, 27, 52], ballong: [61.5, 48, 44], appeltrad: [12, 15, 54],
    fagelholk: [37, 8, 46], fagelskramma: [24, 5, 56], barbuske: [66, 14, 38], bikupa: [71, 6, 44], solrosor: [92, 3, 50],
    damm: [50, 0, 52], vattenkanna: [7, 0, 36], vindsnurra: [60.5, 2, 36], tomte: [80.5, 0, 34], notskrika: [33, 0, 28],
    fjaril1: [48.5, 62, 22], fjaril2: [70, 54, 22], fjaril3: [17, 4, 22],
  };
  const BANDS = { rod: '#e4453a', gul: '#fdb92f', gron: '#4fa63f', lila: '#8f4fa3', vit: '#fffaf0' };

  let app, el = {}, beds = new Map(), shown = new Set(), timers = new Set();
  const later = (ms, fn) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };

  // ── Into the page ────────────────────────────────────────────────────────

  function build(a) {
    app = a;
    const arc = i => { const k = i * 10.5, d = `M${10 + k} 126A${190 - k} ${116 - k} 0 0 1 ${390 - k} 126`; return `<path class="b-ghost" d="${d}"/><path class="b-band" data-c="${G.RAINBOW[i]}" pathLength="1" d="${d}"/>`; };
    el = {
      sky: h('div', { class: 'gr-sky', 'aria-hidden': 'true' }),
      stars: h('div', { class: 'gr-stars' }), sun: h('i', { class: 'gr-sun' }),
      bow: h('div', { class: 'gr-bow', html: `<svg viewBox="0 0 400 126" preserveAspectRatio="none" focusable="false">${G.RAINBOW.map((c, i) => arc(i)).join('')}</svg>` }),
      land: h('div', { class: 'gr-land' }), things: h('div', { class: 'gr-things' }), air: h('div', { class: 'gr-air' }),
      beds: h('div', { class: 'gr-beds', role: 'group' }),
      day: h('div', { class: 'gr-day' }), everyone: h('button', { type: 'button', class: 'gr-everyone', hidden: true, on: { click: () => app.selectAll() } }, 'Välj alla'), next: h('button', { type: 'button', class: 'gr-next', on: { click: e => { if (!stray(e)) app.things(); } } }),
    };
    const clouds = [1, 2, 3].map(n => h('i', { class: 'gr-cloud gr-cloud-' + n, html: '<svg viewBox="0 0 100 40"><path d="M16 38a13 13 0 0 1-1-26 19 19 0 0 1 35-5 15 15 0 0 1 25 7 12 12 0 0 1 9 24z" fill="#fff"/></svg>' }));
    el.sky.append(el.stars, el.sun, ...clouds, el.bow, el.land, el.things, el.air);
    // The stars are strewn, no two of them close together, and they stand where they stood yesterday.
    const rnd = G.chance(23), sky = [];
    for (let n = 0; n < 400 && sky.length < 26; n++) { const x = rnd() * 100, y = 3 + rnd() * 58; if (sky.every(([a, b]) => Math.hypot((a - x) * 3.9, (b - y) * 1.26) > 19)) sky.push([x, y]); }
    sky.forEach(([x, y], i) => el.stars.append(h('i', { style: `left:${x.toFixed(1)}%;top:${y.toFixed(1)}%;--d:${(i % 7) * 0.6}s;--s:${1 + (i % 3) * 0.7}px` })));
    $('scene').replaceChildren(el.sky, h('div', { class: 'gr-scene-top' }, el.day, el.everyone, el.next), el.beds);
    // (A frame later: what it changes is as high as it is wide, and a browser says so as an error when it happens at once.)
    new ResizeObserver(() => requestAnimationFrame(size)).observe($('scene'));
    // What moves by itself stands still while nobody can see it.
    new IntersectionObserver(l => { const on = l[l.length - 1].isIntersecting; $('scene').classList.toggle('is-away', !on); }).observe($('scene'));
    size();
    // With its own letters a name may be wider than with those that stood in for them.
    if (document.fonts) document.fonts.addEventListener('loadingdone', () => fitNames(true));
  }

  let columns = 0;
  /** How large things are, and how many beds go in a row. On a phone on its side they are smaller, so that the garden is seen whole. */
  function size() {
    const w = $('scene').clientWidth;
    if (!w) return;
    const low = window.innerHeight <= 500 && window.innerWidth > 500, u = Math.max(0.82, Math.min(1.5, w / 390, low ? window.innerHeight / 300 : 2)), n = beds.size || 1, wide = w >= 640;
    const c = low && n <= w / 100 ? n : wide ? Math.min(n, n > 5 ? Math.ceil(n / 2) : 5) : n <= 5 ? n : n === 6 ? 3 : n <= 8 ? 4 : 5;
    $('scene').style.setProperty('--u', u.toFixed(3));
    if (c !== columns) { columns = c; el.beds.style.setProperty('--cols', c); }
    el.beds.dataset.n = n < 3 ? n : n === 6 && !wide ? 'six' : 'more';
    el.beds.classList.toggle('is-narrow', c === 5 && !wide);
    fitNames();
  }

  /*
    Every name is read whole. One that is too long for its plank is written
    smaller, down to letters of eleven pixels; one of two parts goes on two
    lines before it becomes much smaller. (Whoever has asked the phone for
    large letters may get smaller ones here than elsewhere, but all of them.)
  */
  const SMALLEST = 11, BREAKS = 0.84;
  const words = document.createRange();
  let fitted = '';
  function fitNames(anew = false) {
    // (A bed is as wide as the window is high allows: a phone that is turned may change that after its width.)
    const list = [...beds.values()], key = [el.beds.clientWidth, list.length && list[0].name.parentElement.clientWidth, columns, ...list.map(b => b.m.name)].join('|');
    if (!list.length || !el.beds.clientWidth || (key === fitted && !anew)) return;
    fitted = key;
    const room = ({ name: e }) => {
      const s = getComputedStyle(e);
      words.selectNodeContents(e);
      return Math.max(SMALLEST / parseFloat(s.fontSize), (e.getBoundingClientRect().width - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)) / words.getBoundingClientRect().width);
    };
    for (const { name: e } of list) { e.style.removeProperty('--fit'); e.style.textOverflow = 'clip'; e.classList.remove('is-two'); }
    const one = list.map(room);
    list.forEach((b, i) => b.name.classList.toggle('is-two', one[i] < BREAKS && /[ -]/.test(b.m.name)));
    const now = list.map((b, i) => (b.name.classList.contains('is-two') ? room(b) : one[i]));
    list.forEach(({ name: e }, i) => { if (now[i] < 0.9999) e.style.setProperty('--fit', (now[i] * 0.99).toFixed(3)); e.style.textOverflow = ''; });
    // No nails where a name comes near them.
    el.beds.classList.toggle('is-tight', now.some(f => f < 1.16));
  }

  // ── The sky and the land ─────────────────────────────────────────────────

  let was = '';
  function weather(now) {
    const today = app.day === app.today(), l = today ? light(now) : 'day', month = Number(app.day.slice(5, 7)), s = season(month);
    if (was === l + s) return;
    was = l + s;
    const box = $('scene'), dim = c => mix(c, '#1b2550', DIM[l]);
    box.dataset.light = l; box.dataset.season = s;
    const sky = s === 'winter' && l === 'day' ? ['#9fcde8', '#e6f2f8'] : SKY[l], [far, near, grass] = LAND[s].map(dim);
    box.style.setProperty('--sky1', sky[0]); box.style.setProperty('--sky2', sky[1]); box.style.setProperty('--grass', grass); box.style.setProperty('--near', near);
    el.land.innerHTML = `<svg viewBox="0 0 400 100" preserveAspectRatio="none" focusable="false"><path d="M0 46C50 22 100 26 160 44S290 58 400 24V100H0Z" fill="${far}"/><path d="M0 66C70 46 150 74 230 62S350 46 400 60V100H0Z" fill="${near}"/><path d="M0 84C90 74 180 90 270 82S370 78 400 82V100H0Z" fill="${grass}"/></svg>`;
    const put = (x, y, w, body) => h('span', { class: 'gr-tree', style: `left:${x}%;bottom:${y}%;--w:${w}`, html: `<svg viewBox="0 0 100 100" focusable="false">${B.paint('tr' + x, body)}</svg>` });
    el.land.append(put(3, 52, 30, () => spruce(s === 'winter')), put(9.5, 48, 38, () => spruce(s === 'winter')), put(95, 56, 40, () => tree(s)), put(57, 44, 32, () => tree(s)));
    el.air.replaceChildren(...(s === 'winter' ? Array.from({ length: 16 }, (_, i) => h('i', { class: 'gr-flake', style: `left:${(i * 61.8) % 100}%;--t:${7 + (i % 5) * 1.7}s;--d:${-(i * 1.37) % 12}s;--s:${3 + (i % 3) * 1.5}px;--x:${(i % 2 ? 1 : -1) * (8 + i % 4 * 5)}px` }))
      : s === 'autumn' ? Array.from({ length: 6 }, (_, i) => h('i', { class: 'gr-fall', style: `left:${(i * 61.8 + 12) % 100}%;--t:${9 + (i % 3) * 2}s;--d:${-i * 2.3}s;--x:${(i % 2 ? 1 : -1) * 34}px;--c:${['#e08a2c', '#c9622f', '#e6b23a'][i % 3]}` })) : []));
  }

  // ── The beds ─────────────────────────────────────────────────────────────

  // Where the plants stand: for so many in a row, their middles; rows from the back to the front.
  // The first one stands to the left, where the next leaves it alone: in the middle it would hide the animal's mouth.
  const MOST = 18;
  function rows(n) {
    const per = n <= 5 ? [n] : n <= 12 ? [Math.floor(n / 2), Math.ceil(n / 2)] : [Math.floor(n / 3), Math.floor((n + 1) / 3), Math.ceil(n / 3)];
    const widest = Math.max(...per), s = n <= 2 ? 44 : n === 3 ? 37 : n === 4 ? 32 : n === 5 ? 28.5 : widest <= 3 ? 30 : widest === 4 ? 26 : widest === 5 ? 24 : 21.5;
    const out = [];
    per.forEach((k, r) => { const up = per.length - 1 - r; for (let i = 0; i < k; i++) out.push({ x: k === 1 ? (n === 1 ? 23 : 50) : s / 2 + 1 + (98 - s) * (i + (per.length > 1 && k < widest ? 0.5 * (widest - k) : 0)) / Math.max(1, (k < widest ? widest : k) - 1), y: up * (per.length > 2 ? 15 : 17), s: s * (1 - up * 0.06), z: r + 1 }); });
    return out;
  }

  function makeBed(m) {
    const b = {
      m, plants: new Map(), head: h('span', { class: 'gr-bed-head' }), rowsEl: h('span', { class: 'gr-plants' }), more: h('span', { class: 'gr-bed-more', hidden: true }),
      name: h('b'), sum: h('span', { class: 'gr-plank-sum' }), animal: '',
    };
    b.el = h('button', { type: 'button', class: 'gr-bed', 'data-who': m.id, on: { click: e => { const t = before(b, e); if (t) { poke(t); return; } hop(b); app.select(m.id); } } },
      h('span', { class: 'gr-bed-top' }, h('span', { class: 'gr-soil' }), b.head, b.rowsEl, b.more),
      h('span', { class: 'gr-plank' }, b.name, b.sum, h('span', { class: 'gr-bed-tick' }, icon('check'))));
    return b;
  }

  function dress(b, m) {
    b.m = m;
    if (b.animal !== m.animal) { b.animal = m.animal; b.head.innerHTML = P.alive(m.animal); b.el.style.setProperty('--c', P.animal(m.animal).colour); b.el.style.setProperty('--blink', `${(m.id.charCodeAt(m.id.length - 1) % 9) * 0.7}s`); }
    if (b.name.textContent !== m.name) b.name.textContent = m.name;
  }

  function plant(b, list, wait) {
    const now = list.slice(-MOST), at = rows(now.length);
    for (const [id, img] of b.plants) if (!now.includes(id)) { b.plants.delete(id); img.classList.add('is-gone'); if (calm()) img.remove(); else later(260, () => img.remove()); }
    now.forEach((id, i) => {
      const v = S.veg(app.all, id), p = at[i];
      let img = b.plants.get(id);
      if (!img) {
        img = P.vegImg(v, { happy: app.all.set.faces, cls: 'gr-plant' });
        if (wait >= 0) { img.classList.add('is-new'); img.style.setProperty('--wait', wait + 'ms'); }
        b.plants.set(id, img); b.rowsEl.append(img);
      }
      img.style.left = p.x.toFixed(1) + '%'; img.style.bottom = p.y.toFixed(1) + '%'; img.style.width = p.s.toFixed(1) + '%'; img.style.zIndex = p.z;
    });
    b.more.hidden = list.length <= MOST; b.more.textContent = b.more.hidden ? '' : '+' + (list.length - MOST);
  }

  // ── A day as it stands ───────────────────────────────────────────────────

  /** o.wait: so many ms until what is new comes up, or -1 for at once and without a word. */
  function refresh(o = {}) {
    const { all, day } = app, d = G.day(all, day), wait = o.wait === undefined ? -1 : o.wait, here = all.here.length ? S.here(all) : null, alone = all.family.length === 1;
    const goals = G.goals(all, day), today = app.today(), weekly = S.weekly(all), begun = weekly ? S.week(day).key === S.week(today).key : day === today;
    weather(new Date());
    // Beds: those that are there stay, in the family's order.
    for (const [id, b] of beds) if (!all.family.some(m => m.id === id)) { b.el.remove(); beds.delete(id); }
    all.family.forEach((m, i) => {
      let b = beds.get(m.id);
      if (!b) beds.set(m.id, b = makeBed(m));
      dress(b, m);
      if (el.beds.children[i] !== b.el) el.beds.insertBefore(b.el, el.beds.children[i] || null);
      const e = d.each[i], on = !!here && here.includes(m.id), { goal, n, done } = goals[i];
      if (o.anew) { b.rowsEl.replaceChildren(); b.plants.clear(); }
      plant(b, e.list, wait);
      // Past the goal there is nothing to count down to; and a day or a week that is over, with nothing noted, is left at that. In the bed is what they had that day: a number for the week says so.
      b.sum.replaceChildren(...(n ? [n > goal ? `${n} sorter` : `${n} av ${goal}`, ...(weekly ? ['i veckan'] : [])] : [begun ? 'Inget än' : '\u00A0']).flatMap((text, k) => [k ? ' ' : '', h('span', { text })]));
      b.el.classList.toggle('is-in', on); b.el.classList.toggle('is-out', !!here && !on); b.el.classList.toggle('is-won', done);
      // There is nobody to choose among for one who is alone.
      if (alone) b.el.removeAttribute('aria-pressed'); else b.el.setAttribute('aria-pressed', String(on));
      const had = e.list.length;
      b.el.setAttribute('aria-label', `${m.name}, ${weekly ? `${had ? `${had} ${had === 1 ? 'sort' : 'sorter'}` : 'inget'} ${dayWhen(day, today)}, ${n} av ${goal} i veckan` : `${n} av ${goal} sorter`}${done ? ', målet är nått' : ''}`);
    });
    el.beds.classList.toggle('is-one', alone);
    el.beds.setAttribute('aria-label', alone ? 'Din odlingslåda' : 'Vem åt? Välj en eller flera, eller ingen för alla');
    const left = !here && document.activeElement === el.everyone;
    el.everyone.hidden = !here;
    if (left) aim(el.beds.firstElementChild);
    size();
    for (const band of el.bow.querySelectorAll('.b-band')) band.classList.toggle('is-on', d.colours.includes(band.dataset.c));
    el.bow.classList.toggle('is-whole', d.rainbow);
    dayPill();
    garden(wait >= 0);
  }

  // ── The day ──────────────────────────────────────────────────────────────

  const SHORT = ['mån', 'tis', 'ons', 'tors', 'fre', 'lör', 'sön'], SHORTMONTH = ['jan', 'feb', 'mars', 'april', 'maj', 'juni', 'juli', 'aug', 'sept', 'okt', 'nov', 'dec'];
  const DAYS = ['måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag'], MONTHS = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
  /** { name: 'I dag', date: 'fredag 25 december', short: 'fre 25 dec' }. With the year when it was half a year ago or more. */
  function dayName(key, today) {
    const d = S.dateOf(key), year = key < S.plus(today, -180) ? ' ' + d.getFullYear() : '', long = `${DAYS[S.weekday(key)]} ${d.getDate()} ${MONTHS[d.getMonth()]}${year}`;
    return { name: key === today ? 'I dag' : key === S.plus(today, -1) ? 'I går' : key === S.plus(today, -2) ? 'I förrgår' : null, date: long, short: `${SHORT[S.weekday(key)]} ${d.getDate()} ${SHORTMONTH[d.getMonth()]}${year}` };
  }
  /** As one says it in a sentence: "i dag", "i går", "i måndags", "den 17 december". */
  function dayWhen(key, today) {
    const n = dayName(key, today), [first, ...rest] = n.date.split(' ');
    return n.name ? n.name.toLowerCase() : key > S.plus(today, -7) ? `i ${first}s` : 'den ' + rest.join(' ');
  }
  function dayPill() {
    const today = app.today(), n = dayName(app.day, today), old = app.day <= S.plus(today, -400);
    const go = by => e => { if (e.detail > 1 && by > 0 && app.day === app.today()) return; app.setDay(S.plus(app.day, by)); };
    if (!el.day.children.length) {
      el.day.append(h('button', { type: 'button', class: 'gr-day-step', 'aria-label': 'Dagen innan', on: { click: go(-1) } }, icon('back')),
        h('button', { type: 'button', class: 'gr-day-name', 'aria-haspopup': 'dialog', on: { click: e => { if (!stray(e)) root.GR_YEAR.choose(); } } }, h('b', {}, h('span'), icon('down')), h('span')),
        h('button', { type: 'button', class: 'gr-day-step', 'aria-label': 'Dagen efter', on: { click: go(1) } }, icon('next')));
    }
    const [prev, mid, next] = el.day.children, on = document.activeElement;
    prev.disabled = old; next.disabled = app.day >= today;
    if (on === next && next.disabled) aim(prev); else if (on === prev && old) aim(next);
    mid.firstChild.firstChild.textContent = n.name || n.date.split(' ')[0].replace(/^./, c => c.toUpperCase());
    mid.lastChild.textContent = n.name ? n.short : n.short.split(' ').slice(1).join(' ');
    mid.classList.toggle('is-past', app.day !== today);
    mid.setAttribute('aria-label', `${n.name ? n.name + ', ' : ''}${n.date}. Välj en annan dag`);
  }

  // ── The things ───────────────────────────────────────────────────────────

  function garden(anew) {
    const n = G.points(app.all), have = G.things(n).map(t => t.id);
    for (const e of [...el.things.children]) if (!have.includes(e.dataset.id)) { shown.delete(e.dataset.id); e.remove(); }
    for (const id of have) {
      if (shown.has(id) || !root.GR_GARDEN[id]) continue;
      shown.add(id);
      const all = id === 'fjaril' ? [1, 2, 3].map(k => id + k) : [id];
      all.forEach((k, i) => {
        const [x, y, w] = PLACE[k];
        // What stands further down stands in front; what flies is in front of all.
        el.things.append(h('span', { class: `gr-thing gr-thing-${id}${anew ? ' is-new' : ''}`, 'data-id': id, on: { click: () => poke(id) }, style: `left:${x}%;bottom:${y}%;z-index:${id === 'fjaril' ? 50 : Math.max(0, 40 - y)};--w:${w};--n:${i}`, html: P.thingAlive(k) }));
      });
    }
    // What comes next is a shadow in a ring that fills. When all have come it is the last of them, and still the way to the list.
    const next = G.next(n), thing = next ? next.thing : G.THINGS[G.THINGS.length - 1], r = 20, round = 2 * Math.PI * r;
    if (el.next.dataset.id !== thing.id) {
      el.next.dataset.id = thing.id;
      el.next.innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><circle class="n-back" cx="24" cy="24" r="${r}"/><circle class="n-part" cx="24" cy="24" r="${r}" transform="rotate(-90 24 24)" stroke-dasharray="${round.toFixed(1)}"/></svg>`;
      el.next.append(P.img(P.thing(thing.id), 'n-pic'));
    }
    el.next.classList.toggle('is-done', !next);
    el.next.querySelector('.n-part').style.strokeDashoffset = (round * (1 - (next ? next.part : 1))).toFixed(1);
    el.next.setAttribute('aria-label', next ? `Nästa sak i landet: ${next.left} ${next.left === 1 ? 'droppe' : 'droppar'} kvar. Visa alla saker` : 'Allt har kommit. Visa alla saker');
  }

  // ── What moves when something happens ────────────────────────────────────

  /** Somebody goes to look at what has come: it grows once more where it stands. */
  function point(id) {
    later(250, () => { for (const e of el.things.children) if (e.dataset.id === id) { e.classList.remove('is-new'); void e.offsetWidth; e.classList.add('is-new'); burst(e.getBoundingClientRect(), 14, 60); } });
  }
  const again = (e, cls, ms) => { e.classList.remove(cls); void e.offsetWidth; e.classList.add(cls); later(ms, () => e.classList.remove(cls)); };
  function hop(b) { if (!calm()) again(b.head, 'is-hopping', 420); }

  /*
    What has come to the garden answers when it is pressed: the can pours, the
    mill turns, butterflies fly up. It gives nothing and is noted nowhere. A
    thing may stand before the upper part of a bed, where the bed has nothing
    of its own: a press there is for the thing.
  */
  const turned = (...list) => list.map(d => ({ transform: `rotate(${d}deg)` })), moved = (...list) => list.map(([x, y]) => ({ transform: `translate(${x}%, ${y}%)` }));
  const SWAY = [turned(0, -7, 6, -4, 2, 0), 900], HOP = [moved([0, 0], [0, -20], [0, 0], [0, -7], [0, 0]), 640];
  const ANSWER = { vattenkanna: [turned(0, -26, -30, -30, 0), 1500], fjaril: [moved([0, 0], [45, -80], [-25, -140], [-50, -60], [0, 0]), 2400], ballong: [moved([0, 0], [5, -38], [0, 0]), 3200], solrosor: SWAY, fagelskramma: SWAY, appeltrad: SWAY, barbuske: SWAY };
  function poke(id) {
    root.GR_SOUND.play('click');
    if (calm()) return;
    const [frames, duration] = ANSWER[id] || HOP;
    [...el.things.children].filter(t => t.dataset.id === id).forEach((t, i) => {
      const art = t.firstElementChild, mill = art.querySelector('.t-turn');
      if (mill) mill.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(1080deg)' }], { duration: 2800, easing: 'cubic-bezier(.2, .6, .3, 1)', composite: 'add' });
      else art.animate(frames, { duration, delay: i * 120, easing: 'ease-in-out' });
      if (id === 'vattenkanna') later(420, () => pour(art.getBoundingClientRect()));
    });
  }
  /** Some drops out of the can, that fall on the grass and are gone. */
  function pour(box) {
    for (let i = 0; i < 9; i++) {
      const p = h('i', { class: 'gr-drip' });
      p.style.cssText = `left:${box.left + box.width * (0.02 + (i % 3) * 0.055)}px;top:${box.top + box.height * (0.66 - (i % 3) * 0.03)}px`;
      $('sky').append(p);
      p.animate([{ transform: 'translate(0, 0) scale(.6)', opacity: 0 }, { transform: 'translate(-1px, 5px)', opacity: 1, offset: 0.2 }, { transform: `translate(${-3 - (i % 3) * 3}px, ${box.height * 0.45}px)`, opacity: 0.9 }], { duration: 420, delay: i * 90, easing: 'ease-in', fill: 'backwards' }).onfinish = () => p.remove();
    }
  }
  const covers = (e, box) => e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom;
  /** The thing that was pressed where it stands before a bed, or null. */
  function before(b, e) {
    if (!(e.detail > 0) || e.clientY > el.sky.getBoundingClientRect().bottom || covers(e, b.head.getBoundingClientRect())) return null;
    const t = [...el.things.children].filter(x => covers(e, x.getBoundingClientRect())).sort((x, y) => y.style.zIndex - x.style.zIndex)[0];
    return t ? t.dataset.id : null;
  }

  /** Where somebody is to be found just now: their bed, or their head in the bar when the garden is out of sight. */
  function placeOf(id) {
    const b = beds.get(id), box = b && b.head.getBoundingClientRect(), bar = document.querySelector(`#gr-who:not([hidden]) [data-who="${CSS.escape(id)}"] .gr-head`);
    if (bar && !(b && box.bottom > $('content').getBoundingClientRect().top + 20)) return { box: bar.getBoundingClientRect(), bar };
    return b ? { box, bed: b } : null;
  }

  const FLIGHT = 430;
  /** A sort goes from a rectangle to each of them, who chews. Gives how long it is on its way. */
  function feed(who, v, from) {
    if (calm() || !from) return 0;
    const src = P.veg(v, app.all.set.faces);
    who.forEach((id, i) => {
      const to = placeOf(id);
      if (!to) return;
      const s = Math.min(from.width, 58), x0 = from.left + from.width / 2 - s / 2, y0 = from.top + from.height / 2 - s / 2;
      const dx = to.box.left + to.box.width / 2 - s / 2 - x0, dy = to.box.top + to.box.height * 0.68 - s / 2 - y0, wait = i * 45;
      const fly = P.img(src, 'gr-fly');
      fly.style.cssText = `left:${x0}px;top:${y0}px;width:${s}px;height:${s}px`;
      $('sky').append(fly);
      const lift = Math.min(90, 30 + Math.abs(dx) * 0.25);
      const a = fly.animate([
        { transform: 'translate(0,0) scale(1)', opacity: 1 },
        { transform: `translate(${dx * 0.5}px,${dy * 0.5 - lift}px) scale(.92) rotate(${dx > 0 ? 14 : -14}deg)`, opacity: 1, offset: 0.5 },
        { transform: `translate(${dx}px,${dy}px) scale(.34)`, opacity: 0.9 },
      ], { duration: FLIGHT, delay: wait, easing: 'cubic-bezier(.35,.05,.5,1)', fill: 'both' });
      const done = () => { fly.remove(); if (to.bed) again(to.bed.head, 'is-eating', 1250); else again(to.bar, 'is-fed', 500); };
      a.onfinish = done; a.oncancel = () => fly.remove();
    });
    return FLIGHT;
  }

  const PETALS = ['#ee6f8e', '#ffd24a', '#ffffff', '#8a4a9c', '#56a845', '#f6892b'], LEAVES = ['#57ad46', '#a9d97c', '#2f7d4a', '#ffffff', '#8cc665', '#ffd24a'];
  /** Petals in the air round an element. */
  function burst(box, n = 22, reach = 120, colours = PETALS) {
    if (calm() || !box) return;
    const x = box.left + box.width / 2, y = box.top + box.height / 2;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 2 * Math.PI + (i % 3) * 0.2, r = reach * (0.55 + ((i * 37) % 10) / 18), p = h('i', { class: 'gr-petal' });
      p.style.cssText = `left:${x}px;top:${y}px;background:${colours[i % colours.length]}`;
      $('sky').append(p);
      p.animate([
        { transform: 'translate(-50%,-50%) scale(.2) rotate(0deg)', opacity: 1 },
        { transform: `translate(calc(-50% + ${Math.cos(a) * r}px), calc(-50% + ${Math.sin(a) * r * 0.8 - 20}px)) scale(1) rotate(${120 + i * 40}deg)`, opacity: 1, offset: 0.45, easing: 'ease-in' },
        { transform: `translate(calc(-50% + ${Math.cos(a) * r * 1.15}px), calc(-50% + ${Math.sin(a) * r * 0.8 + 90}px)) scale(.8) rotate(${260 + i * 60}deg)`, opacity: 0 },
      ], { duration: 1500 + (i % 5) * 120, easing: 'cubic-bezier(.15,.7,.4,1)' }).onfinish = () => p.remove();
    }
  }
  /** For somebody's goal: at their head. For a rainbow, a row or a clover: over the garden. Where another tab lies over it: by the line that tells of it. */
  function cheer(id = null, what = '') {
    const to = !$('scene').getClientRects().length ? ($('toast').hidden ? null : { box: $('toast').getBoundingClientRect() }) : id ? placeOf(id) : { box: el.bow.getBoundingClientRect() }, green = what === 'clover';
    if (to) burst(to.box, id ? 16 : 30, id ? 74 : 170, green ? LEAVES : PETALS);
    if (!id && !green && !calm()) again(el.bow, 'is-cheering', 1800);
  }

  root.GR_SCENE = { build, refresh, feed, cheer, point, burst, dayName, dayWhen, DAYS, MONTHS, SHORT, SHORTMONTH, light, season, look: () => ({ beds: beds.size, things: [...shown], light: $('scene').dataset.light, season: $('scene').dataset.season }) };
})(window);
