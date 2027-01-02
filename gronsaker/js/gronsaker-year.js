/* ==========================================================================
   GRÖNSAKSLANDET: THE MONTH, THE YEAR, AND A DAY TO GO TO

   A calendar where a day is the greener the more sorts there were on it, with
   its colours in a ribbon under the date. Twelve of them, small, are a year.
   And the same calendar in a box is for whoever wants to write down what was
   eaten on another day, or to see which one was forgotten.

     month      what there is under Veckan for a month
     year       and for a year
     choose     the box, which the day's name over the garden opens

   How green a day is says how it was beside the best one of that month or
   year, and not whether it was enough. A day without notes is left blank and
   nothing is said of it. And here all of the family is one: what each of them
   had is told of under the week.
   ========================================================================== */
(function (root) {
  'use strict';

  const { $, h, icon, button, shut, stray, renew, say, aim } = root.GR_DOM;
  const P = root.GR_PICS, S = root.GR_STORE, G = root.GR_GAME, W = root.GR_WEEK, V = root.GR_VEG, { DAYS, MONTHS, SHORT, SHORTMONTH } = root.GR_SCENE;

  let app;
  const sorts = n => `${n} ${n === 1 ? 'sort' : 'sorter'}`, large = t => t.replace(/^./, c => c.toUpperCase()), low = id => S.veg(app.all, id).name.toLowerCase();
  const oldest = () => Object.keys(app.all.days).sort()[0] || app.today();

  // ── The calendar ─────────────────────────────────────────────────────────

  /** 0 for nothing, and 1 to 4 for how much of the best day there was. (Where the best is a few sorts it is not the greenest there is.) */
  const green = (n, most) => (n ? Math.max(1, Math.ceil(4 * n / Math.max(8, most))) : 0);
  const ribbon = colours => h('span', { class: 'gr-ribbon', 'aria-hidden': 'true' }, V.COLOURS.map(c => h('i', { 'data-c': c.id, class: colours.includes(c.id) ? 'is-on' : null })));

  /**
   * One month. days: what G.day gives of each, by its key; on: the one that is open; from: the first that can be pressed;
   * act: what a press on one does; turn: another month, for the keys that walk out of this one: turn(the day they came to).
   */
  function calendar({ m, days, on, from, act, turn }) {
    const today = app.today(), can = d => d >= from && d <= today, cells = [...Array(S.weekday(m.days[0])).fill(null), ...m.days], rows = [], most = Math.max(...m.days.map(d => days.get(d).set.size));
    while (cells.length % 7) cells.push(null);
    for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
    // One of them is on the way of whoever goes by the keys, and the arrows lead on from there.
    const mine = m.days.filter(can), way = mine.includes(on) ? on : mine[mine.length - 1];
    const cell = d => {
      const { set, colours, rainbow } = days.get(d), n = set.size, at = S.dateOf(d), what = d > today ? 'inte än' : n ? sorts(n) + (rainbow ? ', hela regnbågen' : '') : 'inget uppskrivet';
      return h('span', { role: 'gridcell' }, h('button', {
        type: 'button', class: 'gr-date' + (d === today ? ' is-today' : ''), 'data-day': d, 'data-k': 'day-' + d, 'data-green': green(n, most), disabled: !can(d), tabindex: d === way ? 0 : -1,
        'aria-label': `${DAYS[S.weekday(d)]} ${at.getDate()} ${MONTHS[at.getMonth()]}: ${what}`, 'aria-current': d === today ? 'date' : null, 'aria-pressed': on ? String(d === on) : null, on: { click: e => { if (!stray(e)) act(d); } },
      }, h('b', { text: String(at.getDate()) }), n ? ribbon(colours) : null));
    };
    function walk(e) {
      const from_ = e.target.closest('[data-day]'), by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
      if (!from_ || !(by || ['Home', 'End', 'PageUp', 'PageDown'].includes(e.key)) || e.altKey || e.ctrlKey || e.metaKey) return;
      const now = from_.dataset.day, wd = S.weekday(now), far = n => { const d = S.dateOf(now), last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate(); return S.keyOf(new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last), 12)); };
      let to = by ? S.plus(now, by) : e.key === 'Home' ? S.plus(now, -wd) : e.key === 'End' ? S.plus(now, 6 - wd) : far(e.key === 'PageUp' ? -1 : 1);
      e.preventDefault();
      if (to > today) to = today;
      if (to < from) to = from;
      if (S.month(to).key !== m.key) { turn(to); return; }
      for (const b of box.querySelectorAll('[data-day]')) b.tabIndex = b.dataset.day === to ? 0 : -1;
      aim(box.querySelector(`[data-day="${to}"]`));
    }
    const box = h('div', { class: 'gr-cal', role: 'grid', 'aria-label': `${MONTHS[m.month - 1]} ${m.year}`, on: { keydown: walk } },
      h('div', { class: 'gr-cal-row is-head', role: 'row' }, h('span', { role: 'columnheader', 'aria-label': 'vecka', text: 'v.' }), SHORT.map((s, i) => h('span', { role: 'columnheader', 'aria-label': DAYS[i], text: s }))),
      rows.map(r => { const { week } = S.week(r.find(Boolean)); return h('div', { class: 'gr-cal-row', role: 'row' }, h('span', { class: 'gr-cal-week', role: 'rowheader', 'aria-label': `vecka ${week}`, text: String(week) }), r.map(d => (d ? cell(d) : h('span', { role: 'gridcell' })))); }));
    return box;
  }

  /** What stands over it: which month or year it is, and the way to the one before and the one after. */
  function head(title, under, before, after, go) {
    const step = (by, off, text) => h('button', { type: 'button', class: 'gr-iconbtn', 'data-k': 'step', disabled: off, 'aria-label': text, on: { click: () => go(by) } }, icon(by < 0 ? 'back' : 'next'));
    return h('div', { class: 'gr-weeknav' }, step(-1, before.off, before.text), h('div', {}, h('h2', { text: title }), under ? h('span', { text: under }) : null), step(1, after.off, after.text));
  }

  // ── What a month or a year has given ─────────────────────────────────────

  /** Some sorts, each a way to its packet. of: [[id, a word to it], …]. */
  const packets = of => h('div', { class: 'gr-row gr-own-sorts' }, of.map(([id, word]) => { const v = S.veg(app.all, id); return h('button', { type: 'button', class: 'gr-chip', 'data-k': 'veg-' + id, on: { click: e => { if (!stray(e)) app.packet(id); } } }, P.vegImg(v), v.name, word ? h('small', { text: word }) : null); }));
  /** those: a month or a year; began: whether anything had been noted before it, for in the first one everything is new. */
  function given(those, { than, began, most, line, file, label }) {
    const { oftest, fresh } = those, over = fresh.length - most * 3;
    return [
      h('section', { class: 'gr-card' }, h('h2', { text: `Allt ${app.you('ni', 'du')} har ätit` }), W.hero(those, { than, began })),
      h('section', { class: 'gr-card' }, h('h2', { text: 'Oftast' }), packets(oftest.slice(0, most).map(([id, n]) => [id, n === 1 ? '1 dag' : `${n} dagar`]))),
      began && fresh.length ? h('section', { class: 'gr-card' }, h('h2', { text: fresh.length === 1 ? 'Ny smak' : 'Nya smaker' }), packets(fresh.slice(0, most * 3).map(id => [id])), over > 0 ? h('p', { class: 'gr-dim', text: `Och ${over} till.` }) : null) : null,
      h('div', { class: 'gr-row' }, button({ icon: 'share', label, act: (e, b) => W.share(those, b, line, file) })),
    ];
  }

  // ── A month ──────────────────────────────────────────────────────────────

  /** day: one of its days, or null for this month. go: shows it for another day. Gives { kids, text }: what there is on the page, and what it says in a line. */
  function month(day, go) {
    const { all } = app, today = app.today(), first = oldest(), now = S.month(today), m = S.month(day && day < now.days[0] ? day : today), g = G.month(all, m.days[0]), days = new Map(g.days.map(d => [d.key, d]));
    const mine = m.key === now.key, name = `${MONTHS[m.month - 1]} ${m.year}`, n = g.set.size, last = m.days[m.days.length - 1];
    return {
      day: mine ? null : m.days[0], text: `${mine ? 'Den här månaden, ' : ''}${name}: ${n ? sorts(n) : 'inget uppskrivet'}`,
      kids: [
        h('section', { class: 'gr-card gr-calcard' },
          head(mine ? 'Den här månaden' : large(MONTHS[m.month - 1]), mine ? name : String(m.year), { off: m.days[0] <= first, text: 'Månaden innan' }, { off: mine, text: 'Månaden efter' }, by => go(by < 0 ? S.plus(m.days[0], -1) : S.plus(last, 1))),
          calendar({ m, days, from: first, act: d => { app.setDay(d); app.show('today'); }, turn: d => go(d, d) }),
          n ? h('p', { class: 'gr-dim' }, 'Ju grönare dag, desto fler sorter. Remsan under datumet är dagens färger.', h('span', { class: 'gr-press', text: ' Tryck på en dag för att gå dit.' })) : h('p', { class: 'gr-dim', text: `Inget uppskrivet den ${mine ? 'här månaden än' : 'månaden'}.` })),
        ...(n ? given(g, { than: 'månaden innan', began: first < m.days[0], most: 8, line: name, file: `gronsaker-${m.key}.png`, label: 'Spara månaden som bild' }) : []),
      ],
    };
  }

  // ── A year ───────────────────────────────────────────────────────────────

  /** open: shows one of its months. The year that they began in begins with the month that they began in: a phone would show nothing but blank ones. */
  function year(day, go, open) {
    const { all } = app, today = app.today(), first = oldest(), at = Number((day || today).slice(0, 4)), g = G.year(all, at), n = g.set.size, mine = today.startsWith(at + '-');
    const most = Math.max(...g.months.flatMap(m => m.days.map(([, k]) => k)));
    const small = m => {
      const some = m.set.size, off = !some, name = MONTHS[m.month - 1];
      return h('button', { type: 'button', class: 'gr-yearmonth', 'data-k': 'month-' + m.key, disabled: off, 'aria-label': `${name}: ${some ? sorts(some) : m.days[0][0] > today ? 'inte än' : 'inget uppskrivet'}`, on: { click: e => { if (!stray(e)) open(m.days[0][0]); } } },
        h('b', { text: large(SHORTMONTH[m.month - 1]) }), h('span', { class: 'gr-yeardays', style: `--lead:${S.weekday(m.days[0][0]) + 1}`, 'aria-hidden': 'true' }, m.days.map(([d, k]) => h('i', { 'data-green': green(k, most), class: d === today ? 'is-today' : null }))));
    };
    return {
      day: mine ? null : `${at}-12-31`, text: `${at}: ${n ? sorts(n) : 'inget uppskrivet'}`,
      kids: [
        h('section', { class: 'gr-card gr-calcard is-year' },
          head(String(at), '', { off: `${at}-01-01` <= first, text: 'Året innan' }, { off: mine, text: 'Året efter' }, by => go(by < 0 ? `${at - 1}-12-31` : `${at + 1}-01-01`)),
          h('div', { class: 'gr-yearmonths' }, g.months.filter(m => m.days[m.days.length - 1][0] >= first).map(small)),
          n ? h('p', { class: 'gr-dim' }, 'En ruta för varje dag. Ju grönare, desto fler sorter.', h('span', { class: 'gr-press', text: ' Tryck på en månad för att öppna den.' })) : h('p', { class: 'gr-dim', text: `Inget uppskrivet ${mine ? 'i år än' : 'det året'}.` })),
        ...(n ? given(g, { than: 'året innan', began: first < `${at}-01-01`, most: 10, line: String(at), file: `gronsaker-${at}.png`, label: 'Spara året som bild' }) : []),
      ],
    };
  }

  // ── Another day ──────────────────────────────────────────────────────────

  const BACK = 400;                    // days: as far as the arrow beside the day's name goes
  /** act is told of the day that is pressed; without it the page goes to that day. */
  function choose(act = app.setDay) {
    const { all } = app, today = app.today(), far = S.plus(today, -BACK), first = [oldest(), far].sort()[0], box = h('div', { class: 'gr-choose' }), to = d => { shut('sheet'); act(d); };
    let at = S.month(app.day);
    const draw = (focus = null) => {
      const last = at.days[at.days.length - 1], show = (d, focus) => { at = S.month(d); draw(focus); say(`${MONTHS[at.month - 1]} ${at.year}`); };
      renew(box, [head(large(MONTHS[at.month - 1]), String(at.year), { off: at.days[0] <= first, text: 'Månaden innan' }, { off: last >= today, text: 'Månaden efter' }, by => show(by < 0 ? S.plus(at.days[0], -1) : S.plus(last, 1))),
        calendar({ m: at, days: new Map(at.days.map(d => [d, G.day(all, d)])), on: app.day, from: first, act: to, turn: d => show(d, d) })]);
      if (focus) { const b = box.querySelector(`[data-day="${focus}"]`); for (const x of box.querySelectorAll('[data-day]')) x.tabIndex = x === b ? 0 : -1; aim(b); }
    };
    draw();
    app.sheet('Välj dag', [box, h('p', { class: 'gr-dim', text: 'De gröna dagarna har något uppskrivet.' }), app.day === today ? null : h('div', { class: 'gr-row' }, button({ icon: 'sprout', label: 'Till i dag', act: () => to(today) }))], () => choose(act));
    aim(box.querySelector('[data-day][tabindex="0"]'));
  }

  root.GR_YEAR = { build: a => { app = a; }, month, year, choose, green };
})(window);
