/* ==========================================================================
   GRÖNSAKSLANDET: THE WEEK

   A wheelbarrow with all the week has given, a chart whose bars are the sorts
   themselves, one square for each of a day, and what each in the family has
   had. The whole of it can be sent on as a picture. The month and the year
   are shown in the same place (gronsaker-year.js), and all three are of the
   day that somebody has gone back to.

   A week is set beside the one before it only when that is a pleasure: with
   more sorts than then. Nobody is set beside anybody else: the family stands
   in its own order, each with what they ate and a word of their own, and a
   number, or how often the goal was reached, is told of one at a time, to
   whoever opens it.
   ========================================================================== */
(function (root) {
  'use strict';

  const { $, h, icon, button, seg, shut, toast, keepFile, names, stray, renew, say, swapped, aim, lost } = root.GR_DOM;
  const P = root.GR_PICS, S = root.GR_STORE, G = root.GR_GAME, V = root.GR_VEG, { DAYS, MONTHS } = root.GR_SCENE;

  let app, view = 'week', at = null;   // week, month or year; and a day of the one that is shown, null for the one we are in
  const veg = id => S.veg(app.all, id);
  const sorts = n => `${n} ${n === 1 ? 'sort' : 'sorter'}`;

  /** "21–27 december", or "28 december–3 januari". */
  function range(days) {
    const a = S.dateOf(days[0]), b = S.dateOf(days[6]);
    return a.getMonth() === b.getMonth() ? `${a.getDate()}–${b.getDate()} ${MONTHS[b.getMonth()]}` : `${a.getDate()} ${MONTHS[a.getMonth()]}–${b.getDate()} ${MONTHS[b.getMonth()]}`;
  }

  // ── The heap ─────────────────────────────────────────────────────────────

  const ROOM = 34;                     // so many can be seen in a wheelbarrow
  const RIM = 49;                      // how high over the barrow's foot they lie, a little under its edge
  /**
   * Where n of them lie on a heap of at most four layers: middle x and foot
   * y in hundredths of the barrow's width, size, turn. The first are the ones
   * behind, at the top.
   */
  function heap(n) {
    n = Math.min(n, ROOM);
    let base = Math.min(n, 3);
    while (4 * base - 6 < n && base * (base + 1) / 2 < n || base > 4 && 4 * base - 6 < n) base++;
    const rows = [];
    for (let left = n, k = base; left > 0; k--) { rows.push(Math.min(k, left)); left -= k; }
    const s = [30, 30, 30, 27, 24, 21.5, 20, 18.5, 17.5, 16.5, 16][base] || 16, step = Math.min(s * 0.76, 54 / Math.max(1, base - 1)), out = [];
    rows.forEach((k, r) => { for (let i = 0; i < k; i++) out.push({ x: 45 + (i - (k - 1) / 2) * step + (r % 2 ? 1.2 : -0.8), y: RIM + r * s * 0.55, s, turn: ((i * 47 + r * 31) % 50) - 25 }); });
    return out.reverse();
  }

  function barrow(ids) {
    const list = heap(ids.length), over = Math.max(0, ...list.map(p => p.y + p.s - 100));
    return h('div', { class: 'gr-barrow', style: `--over:${over.toFixed(1)}%`, 'aria-hidden': 'true' }, h('div', {},
      list.map((p, i) => { const img = P.vegImg(veg(ids[i]), { happy: app.all.set.faces }); img.style.cssText = `left:${(p.x - p.s / 2).toFixed(1)}%;bottom:${p.y.toFixed(1)}%;width:${p.s}%;rotate:${p.turn}deg;--i:${list.length - i}`; return img; }),
      P.img(P.thing('skottkarra'), 'gr-barrow-pic')));
  }

  // ── The chart ────────────────────────────────────────────────────────────

  /*
    One square for each sort, the same size on every day, so that the height of
    a column is how many there were. They lie in the rainbow's order.
  */
  const inOrder = ids => ids.sort((a, b) => G.RAINBOW.indexOf(G.colourOf(app.all, a)) - G.RAINBOW.indexOf(G.colourOf(app.all, b)));
  function chart(w) {
    const most = Math.max(1, ...w.days.map(d => d.set.size)), across = most <= 14 ? 2 : most <= 27 ? 3 : 4, today = app.today();
    return h('div', { class: 'gr-chart', style: `--across:${across};--rows:${Math.max(3, Math.ceil(most / across))}` }, w.days.map((d, i) => {
      const n = d.set.size, later = d.key > today, ids = inOrder([...d.set]);
      return h('button', { type: 'button', class: 'gr-col' + (d.key === today ? ' is-today' : '') + (later ? ' is-later' : ''), disabled: later, 'aria-label': `${DAYS[i]}: ${later ? 'inte än' : n ? sorts(n) + (d.rainbow ? ', hela regnbågen' : '') + ': ' + names(ids.map(id => veg(id).name.toLowerCase())) : 'inget uppskrivet'}`, on: { click: e => { if (stray(e)) return; app.setDay(d.key); app.show('today'); } } },
        h('span', { class: 'gr-col-n' }, d.rainbow ? h('span', { class: 'gr-minibow', html: bow }) : null, n ? h('b', { text: String(n) }) : later ? null : h('b', { class: 'is-none', text: '–' })),
        h('span', { class: 'gr-col-cells' }, ids.map(id => h('i', { 'data-c': veg(id).colour, title: veg(id).name }, P.vegImg(veg(id))))),
        h('span', { class: 'gr-col-day', text: DAYS[i].slice(0, 3).replace('tor', 'tors') }));
    }));
  }
  const bow = `<svg viewBox="0 0 24 13" width="24" height="13" aria-hidden="true">${['#e8574a', '#fdb92f', '#57ad46', '#9a5bb0'].map((c, i) => `<path d="M${2 + i * 2.2} 13A${10 - i * 2.2} ${10 - i * 2.2} 0 0 1 ${22 - i * 2.2} 13" fill="none" stroke="${c}" stroke-width="2.3"/>`).join('')}</svg>`;

  // ── The page ─────────────────────────────────────────────────────────────

  const KINDS = { gront: ['grönsak', 'grönsaker'], frukt: ['frukt', 'frukter'], bar: ['bär', 'bär'], notter: ['nöt', 'nötter'], fron: ['frö', 'frön'], both: ['', 'nötter och frön'] };
  /** How many there were of each kind: its picture and a number. */
  function kindRow(w) {
    const { all } = app, have = w.kinds.filter(([, n]) => n).map(([k, n]) => {
      const mine = [...w.set].map(veg).filter(v => v.kind === k), seeds = mine.filter(v => v.group === 'fron').length, words = KINDS[k !== 'notter' || !seeds ? k : seeds === n ? 'fron' : 'both'];
      // (Of what is left out of the game there is no picture to stand for the rest.)
      const [pic] = G.kind(all, k).pics;
      return { n, text: `${n} ${words[n === 1 ? 0 : 1]}`, pic: pic ? V.BY[pic] : mine[0] };
    });
    return h('li', { class: 'gr-kindrow', role: 'img', 'aria-label': names(have.map(x => x.text)) }, have.map(x => h('span', { title: x.text }, P.vegImg(x.pic), h('b', { text: String(x.n) }))));
  }

  // ── Each of them ─────────────────────────────────────────────────────────

  const low = id => veg(id).name.toLowerCase();
  const pictures = ids => h('span', { class: 'gr-each-pics', role: 'img', 'aria-label': names(ids.map(low)) }, ids.map(id => { const p = P.vegImg(veg(id)); p.title = veg(id).name; return p; }));
  /** A word of their own, and never one that can be set beside somebody else's. before: whether the family had begun before that week, for in the first one everything is new. */
  function word(e, before) {
    if (!e.set.size) return 'Inget uppskrivet';
    if (before && e.fresh.length) return e.fresh.length > 2 ? `Nya smaker: ${names(e.fresh.slice(0, 2).map(low), 'och')} med flera` : `${e.fresh.length > 1 ? 'Nya smaker' : 'Ny smak'}: ${names(e.fresh.map(low))}`;
    return e.often ? `Oftast ${low(e.often)}` : '';
  }
  /** The days that have been, with a mark where the goal was reached; or, where the goal is for the week, how far it is. */
  function goals(w, i) {
    const { all } = app, on = key => G.goals(all, key)[i], { goal, n, done } = on(w.days[0].key);
    if (S.weekly(all)) return h('div', { class: 'gr-each-goal is-week' }, h('div', { class: 'gr-meter is-green', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.min(100, n / goal * 100).toFixed(1)}%` })),
      h('p', { text: `${done ? 'Veckans mål är nått. Det är' : 'Veckans mål är'} ${goal === 1 ? 'en sort' : `${goal} olika sorter`}.` }));
    const days = w.days.filter(d => d.key <= app.today()).map(d => on(d.key).done), times = days.filter(Boolean).length;
    return h('p', { class: 'gr-each-goal' }, h('span', { class: 'gr-goaldots', 'aria-hidden': 'true' }, days.map(d => h('i', { class: d ? 'is-on' : null }))),
      h('span', { text: times ? `Målet nått ${onDays(times)}. Det är ${sorts(goal)} om dagen.` : `Målet är ${sorts(goal)} om dagen.` }));
  }
  /** One of them alone: what they had that week, how much of it, and when the goal was reached. */
  function person(w, id, before) {
    const i = w.each.findIndex(e => e.id === id), e = w.each[i], m = app.all.family[i], ids = inOrder([...e.set]), say = word(e, before);
    app.sheet(m.name, [
      h('div', { class: 'gr-own-week' }, P.headImg(m.animal), h('p', { class: 'gr-big' }, h('b', { text: String(ids.length) }), h('span', { text: `${ids.length === 1 ? 'sort' : 'olika sorter'}, vecka ${w.week}` }))),
      say ? h('p', { text: say + '.' }) : null, goals(w, i),
      h('div', { class: 'gr-row gr-own-sorts' }, ids.map(x => h('button', { type: 'button', class: 'gr-chip', on: { click: ev => { if (stray(ev)) return; shut('sheet'); app.packet(x); } } }, P.vegImg(veg(x)), veg(x).name))),
    ]);
  }
  const onDays = n => `${n} ${n === 1 ? 'dag' : 'dagar'}`;
  /**
   * What some days have given: a barrow with all of it, how many sorts, and what else there is to be glad of. than: what they
   * are held against; began: whether the family had noted anything before them; rows: how many the week's card has.
   */
  function hero(w, { than, began, rows = 0 }) {
    const n = w.set.size, more = n - w.before;
    return h('div', { class: 'gr-weekhero' }, barrow([...w.set]), h('div', { class: 'gr-weeksum' }, h('p', { class: 'gr-big' }, h('b', { text: String(n) }), h('span', { text: n === 1 ? 'sort' : 'olika sorter' })),
      h('ul', { class: 'gr-facts' }, kindRow(w), [
        w.before && more > 0 ? [icon('sprout'), `${more} fler än ${than}`] : null,
        w.fresh.length && began ? [icon('star'), `${w.fresh.length} ${w.fresh.length === 1 ? 'ny' : 'nya'} för ${app.you('er', 'dig')}`] : null,
        w.rainbows ? [h('span', { class: 'gr-minibow', html: bow }), `${w.rainbows} ${w.rainbows === 1 ? 'regnbåge' : 'regnbågar'}`] : [h('span', { class: 'gr-bowdots is-small', 'aria-hidden': 'true' }, V.COLOURS.map(c => h('i', { 'data-c': c.id, class: w.colours.includes(c.id) ? 'is-on' : null }))), w.colours.length === V.COLOURS.length ? 'alla fem färgerna' : `${w.colours.length} av 5 färger`],
        ...[[4, 'fyrklöver'], [3, 'treklöver']].map(([k, name]) => [k, name, w.clovers.filter(c => c === k).length]).map(([k, name, days]) => (days ? [h('span', { class: 'gr-clover', html: P.clover(Array(k).fill(true)) }), `${days} ${name}`] : null)),
        rows ? [icon('play'), `${rows} ${rows === 1 ? 'bingorad' : 'bingorader'}`] : null,
      ].filter(Boolean).map(l => h('li', {}, ...l)))));
  }

  const VIEWS = [['week', 'Vecka'], ['month', 'Månad'], ['year', 'År']];
  /** Another of the three, or another day in it, that the keys may have come to. */
  function go(to, day = at, focus = null) {
    const same = to === view;
    view = to; at = day;
    say(refresh());
    if (!same) { swapped(); $('content').scrollTop = 0; }
    if (focus) aim($('week').querySelector(`[data-day="${focus}"]`));
  }
  /** Gives what is shown in a line, for whoever does not see it change. */
  function refresh() {
    const first = Object.keys(app.all.days).sort()[0], some = !!first, Y = root.GR_YEAR;
    if (!some) view = 'week';
    // Out of a year or a month nobody comes to a week before they began.
    if (some && at && at < first) at = first;
    const shows = view === 'month' ? Y.month(at, (d, focus) => go('month', d, focus)) : view === 'year' ? Y.year(at, d => go('year', d), d => { go('month', d); if (lost()) aim($('week').querySelector('[data-day][tabindex="0"]')); }) : week();
    at = shows.day;
    $('week').dataset.view = view;
    renew($('week'), [some ? h('div', { class: 'gr-views' }, seg('Visa', VIEWS, view, v => { if (v !== view) go(v); })) : null, ...shows.kids].filter(Boolean));
    return shows.text;
  }
  function week() {
    const { all } = app, today = app.today(), now = S.week(today), day = at && at < now.days[0] ? at : today, w = G.week(all, day), mine = w.key === now.key;
    const keys = w.days.map(d => d.key), first = Object.keys(all.days).sort()[0] || today, oldest = S.monday(first), n = w.set.size;
    const step = (by, off, text) => h('button', { type: 'button', class: 'gr-iconbtn', 'data-k': 'step', disabled: off, 'aria-label': text, on: { click: () => go('week', S.plus(keys[0], by * 7)) } }, icon(by < 0 ? 'back' : 'next'));
    const rows = G.card(all, w.key).rows.length, began = first < keys[0];
    const kids = [
      h('section', { class: 'gr-card gr-weekcard' + (n ? '' : ' is-alone') },
        h('div', { class: 'gr-weeknav' }, step(-1, keys[0] <= oldest, 'Veckan innan'), h('div', {}, h('h2', { text: mine ? 'Den här veckan' : `Vecka ${w.week}` }), h('span', { text: range(keys) })), step(1, mine, 'Veckan efter')),
        n ? hero(w, { than: 'veckan innan', began, rows })
          : h('div', { class: 'gr-weekhero is-empty' }, barrow([]), h('p', { class: 'gr-dim', text: mine ? 'Skottkärran är tom än så länge. Det som skrivs upp i Landet hamnar här.' : 'Inget uppskrivet den veckan.' }))),
      n ? h('section', { class: 'gr-card gr-chartcard' }, h('h2', { text: 'Dag för dag' }), chart(w), h('p', { class: 'gr-dim' }, 'En ruta för varje sort.', h('span', { class: 'gr-press', text: ' Tryck på en dag för att gå dit.' }))) : null,
      n && all.family.length > 1 ? h('section', { class: 'gr-card' }, h('h2', { text: 'Var och en' }), h('ul', { class: 'gr-each' }, w.each.map((e, i) => {
        const m = all.family[i], text = word(e, began), inner = [P.headImg(m.animal), h('span', { class: 'gr-each-name' }, h('b', { text: m.name }), text ? h('span', { text }) : null)];
        if (!e.set.size) return h('li', {}, h('div', { class: 'gr-each-row' }, inner));
        return h('li', {}, h('button', { type: 'button', class: 'gr-each-row', 'data-k': 'each-' + m.id, 'aria-label': `${m.name}: ${[text, names(inOrder([...e.set]).map(low))].filter(Boolean).join('. ')}`, on: { click: ev => { if (!stray(ev)) person(w, m.id, began); } } }, inner, icon('next'), pictures(inOrder([...e.set]))));
      }))) : null,
      n && all.family.length === 1 ? h('section', { class: 'gr-card' }, h('h2', { text: 'Din vecka' }), ...[word(w.each[0], began)].filter(Boolean).map(t => h('p', { text: t + '.' })), goals(w, 0), pictures(inOrder([...w.set]))) : null,
      n || mine ? h('div', { class: 'gr-row' }, n ? button({ icon: 'share', label: 'Spara veckan som bild', act: (e, b) => share(w, b, `vecka ${w.week}, ${range(keys)}`, `gronsaker-vecka-${w.week}.png`) }) : null, mine ? button({ icon: 'print', label: 'Papper till kylskåpet', act: () => root.GR_PAPER.choose() }) : null) : null,
    ];
    return { kids, day: mine ? null : keys[0], text: `${mine ? 'Den här veckan' : 'Vecka ' + w.week}, ${range(keys)}: ${n ? sorts(n) : 'inget uppskrivet'}` };
  }

  // ── As a picture ─────────────────────────────────────────────────────────

  const FONT = 'ui-rounded, "SF Pro Rounded", "IBM Plex Sans", sans-serif';
  let waits = null;                    // a picture that is done and waits for a press: { of, blob }
  /** w: a week, a month or a year; line: what stands under the number; file: what the picture is called. */
  async function share(w, b, line, file) {
    const of = JSON.stringify([line, [...w.set], app.all.family.map(m => m.animal), app.all.set.faces]), again = !!waits && waits.of === of;
    b.disabled = true;
    try {
      const blob = again ? waits.blob : await picture(w, line), kept = await keepFile(blob, file, !again);
      waits = kept === null ? { of, blob } : null;
      if (kept === null) toast('Bilden är klar. Tryck en gång till.'); else if (kept && !matchMedia('(pointer: coarse)').matches) toast('Bilden är sparad.');
    } catch (e) { toast('Det gick inte att göra bilden.'); } finally { b.disabled = false; }
  }
  /** 1080 by 1350: the shape that messages and albums show whole. Animals, but no names. */
  async function picture(w, line) {
    const X = 1080, Y = 1350, c = document.createElement('canvas'), g = c.getContext('2d'), { all } = app, ids = [...w.set], list = heap(ids.length), happy = all.set.faces;
    c.width = X; c.height = Y;
    try { await Promise.all([document.fonts.load('700 60px "IBM Plex Sans"'), document.fonts.load('500 40px "IBM Plex Sans"')]); } catch (e) { /* another face, then */ }
    const [cart, ...rest] = await Promise.all([P.ready(P.thing('skottkarra')), ...list.map((p, i) => P.ready(P.veg(veg(ids[i]), happy))), ...all.family.map(m => P.ready(P.head(m.animal)))]);
    const pics = rest.slice(0, list.length), heads = rest.slice(list.length);
    // Sky, rainbow, hill, grass.
    const sky = g.createLinearGradient(0, 0, 0, 900);
    sky.addColorStop(0, '#84c9ef'); sky.addColorStop(1, '#e8f6fc');
    g.fillStyle = sky; g.fillRect(0, 0, X, Y);
    V.COLOURS.forEach((col, i) => { g.beginPath(); g.ellipse(X / 2, 1010, 500 - i * 34, 640 - i * 34, 0, Math.PI, 2 * Math.PI); g.lineWidth = 34.5; g.strokeStyle = w.colours.includes(col.id) ? { rod: '#e8574a', gul: '#fdb92f', gron: '#57ad46', lila: '#9a5bb0', vit: '#fffaf0' }[col.id] : 'rgba(255,255,255,.32)'; g.stroke(); });
    g.fillStyle = '#a2d27a'; g.beginPath(); g.ellipse(300, 1180, 900, 270, 0, 0, 2 * Math.PI); g.fill();
    g.fillStyle = '#8cc665'; g.beginPath(); g.ellipse(760, 1290, 1000, 320, 0, 0, 2 * Math.PI); g.fill();
    // The wheelbarrow and its heap.
    const W = 700, left = 215, foot = 1120;
    list.forEach((p, i) => { const s = W * p.s / 100; g.save(); g.translate(left + W * p.x / 100, foot - W * p.y / 100 - s / 2); g.rotate(p.turn * Math.PI / 180); g.drawImage(pics[i], -s / 2, -s / 2, s, s); g.restore(); });
    g.drawImage(cart, left, foot - W, W, W);
    // The words.
    g.textAlign = 'center'; g.fillStyle = '#22301c';
    const n = String(ids.length), end = ids.length === 1 ? 'sort' : 'olika sorter';
    g.font = `800 170px ${FONT}`; g.fillText(n, X / 2, 190);
    g.font = `700 60px ${FONT}`; g.fillText(end, X / 2, 262);
    g.font = `500 38px ${FONT}`; g.fillText(line, X / 2, 318);
    const s = Math.min(130, 900 / heads.length), x0 = X / 2 - heads.length * s / 2;
    heads.forEach((im, i) => g.drawImage(im, x0 + i * s + 4, 1168, s - 8, s - 8));
    g.font = `500 28px ${FONT}`; g.fillStyle = '#2c4420'; g.fillText('Grönsakslandet, kvotab.se', X / 2, 1330);
    return new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('no picture'))), 'image/png'));
  }

  root.GR_WEEK = { build: a => { app = a; }, refresh, hero, share, picture, heap, range };
})(window);
