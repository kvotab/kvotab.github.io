/* ==========================================================================
   BLOCKMODELLEN - HOW IT IS GOING (blockmodellen.html)

     calendar    the last five weeks, the days practised filled in
     kinds       how often each kind of problem is right the first time
     tests       the last tests handed in
     badgeEl     a badge, earned or not
     review      the problems of a run once more, each with its model, its
                 working and its answer

   All of it is drawn from what it is given: what is kept between visits
   (blockmodellen-game.js), or the problems of a run.
   ========================================================================== */

const BM_RESULTS = (() => {
  'use strict';

  const P = BM_PROBLEMS;
  const G = BM_GAME;
  const { h, sizedSvg, textEl, workEl, answerEl } = BM_DOM;

  /* ── Days in words ────────────────────────────────────────────────────── */

  const WEEK = ['måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag'];
  const MONTH = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
  const dateOf = key => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, 12); };
  const weekday = key => (dateOf(key).getDay() + 6) % 7;          // 0 is Monday
  /* 2026-12-22 -> "22 december"; the year too where it is not today's. */
  function dayText(key, today) {
    const d = dateOf(key);
    return `${d.getDate()} ${MONTH[d.getMonth()]}${today && today.slice(0, 4) !== key.slice(0, 4) ? ` ${d.getFullYear()}` : ''}`;
  }

  /* ── The days practised ───────────────────────────────────────────────── */

  const WEEKS = 5;
  const solvedText = n => (n ? `${n} ${n === 1 ? 'löst uppgift' : 'lösta uppgifter'}` : 'övat');
  /* How strongly a day is filled in: 1 to 3, by the problems solved. */
  const strength = n => (n >= 10 ? 3 : n >= 4 ? 2 : 1);

  function calendar(store, today) {
    const first = G.addDays(today, -weekday(today) - 7 * (WEEKS - 1));
    const keys = Array.from({ length: 7 * WEEKS }, (_, i) => G.addDays(first, i));
    const past = keys.filter(k => k <= today);
    const done = past.filter(k => store.days[k] !== undefined);
    const all = done.length ? `Du har övat ${done.length} av de senaste ${past.length} dagarna.` : 'Här fylls de dagar i som du övar.';
    const line = h('p', { class: 'bm-cal-line', role: 'status', text: all });
    const cell = k => {
      const n = store.days[k];
      const d = dateOf(k).getDate();
      const on = n !== undefined && k <= today;
      return h('td', { class: `${on ? `is-on is-${strength(n)}` : ''}${k > today ? ' is-later' : ''}`.trim() || null, 'data-day': k, 'aria-current': k === today ? 'date' : null },
        h('span', { class: 'bm-cal-day', 'aria-hidden': 'true', text: String(d) }),
        h('span', { class: 'bm-sr', text: `${dayText(k)}${on ? `: ${solvedText(n)}` : ''}` }));
    };
    const table = h('table', { class: 'bm-cal' },
      h('caption', { class: 'bm-sr', text: `Dagar du har övat, från ${dayText(first)} till ${dayText(today)}` }),
      h('thead', {}, h('tr', {}, ...WEEK.map(w => h('th', { scope: 'col' }, h('abbr', { title: w, text: w[0].toUpperCase() }))))),
      h('tbody', {}, ...Array.from({ length: WEEKS }, (_, w) => h('tr', {}, ...keys.slice(7 * w, 7 * w + 7).map(cell)))));
    // A day pointed at, or tapped, is said under the calendar.
    const say = e => {
      const td = e.target.closest('td[data-day]');
      const k = td && td.getAttribute('data-day');
      const n = k ? store.days[k] : undefined;
      line.textContent = k && k <= today ? `${P.cap(WEEK[weekday(k)])} ${dayText(k)}: ${n === undefined ? 'ingen övning' : solvedText(n)}.` : all;
    };
    table.addEventListener('pointerover', say);
    table.addEventListener('click', say);
    table.addEventListener('pointerleave', () => { line.textContent = all; });
    return h('div', { class: 'bm-calbox' }, table, line);
  }

  /* ── Bars, one to a row ───────────────────────────────────────────────── */

  /* rows: [{ name, right, of, more }] */
  const meters = rows => h('ul', { class: 'bm-meters' }, ...rows.map(r => h('li', { 'data-row': r.id || null },
    h('span', { class: 'bm-meter-name', text: r.name }),
    h('span', { class: 'bm-meter-bar', 'aria-hidden': 'true' }, (() => { const i = h('i'); i.style.width = `${Math.round(100 * r.right / r.of)}%`; return i; })()),
    h('span', { class: 'bm-meter-n', text: `${r.right} av ${r.of}` }),
    r.more || null)));

  /* Each kind tried: right the first time. A weak one can be practised
     from here. */
  function kinds(store) {
    const weak = G.weakTypes(store);
    const tried = P.TYPES.filter(t => store.types[t.id] && store.types[t.id].tries);
    if (!tried.length) return h('p', { class: 'bm-dim', text: 'Här syns hur det går för varje sort, när du har löst några uppgifter.' });
    return meters(tried.map(t => ({
      id: t.id, name: t.title, right: store.types[t.id].right, of: store.types[t.id].tries,
      more: weak.includes(t.id) ? h('button', { type: 'button', class: 'bm-textbtn', 'data-on-click': 'bm:practice', 'data-type': t.id, 'aria-label': `Öva ${t.title}`, text: 'Öva mer' }) : null,
    })));
  }
  const tests = (store, today) => meters(store.tests.slice(-5).reverse().map(t => ({ name: P.cap(dayText(t.day, today)), right: t.right, of: t.of })));

  function badgeEl(b, day, fresh, today) {
    return h('div', { class: `bm-badge${day ? ' is-got' : ''}${fresh ? ' is-new' : ''}` },
      h('span', { class: 'bm-badge-mark', icon: b.icon }),
      h('b', { text: b.title }),
      h('small', { text: day ? `Den ${dayText(day, today)}` : b.how }));
  }

  /* ── The problems of a run once more ──────────────────────────────────── */

  const HOW = {
    first: ['check', 'Rätt direkt'], later: ['check', 'Rätt till slut'], help: ['steps', 'Med hjälp'],
    shown: ['book', 'Visad'], wrong: ['cross', 'Fel'], none: ['minus', 'Inget svar'],
  };
  /* list: [{ p, how, answer }]; answer is what was answered last. */
  function review(list, test) {
    const item = (r, i) => {
      const [icon, said] = test && r.how === 'first' ? ['check', 'Rätt'] : HOW[r.how];
      const other = (r.how === 'wrong' || r.how === 'shown') && r.answer !== null;
      return h('details', { class: 'bm-rev', 'data-how': r.how },
        h('summary', {},
          h('span', { class: 'bm-rev-n', text: String(i + 1) }),
          h('span', { class: 'bm-rev-text', text: P.plainText(r.p) }),
          h('span', { class: 'bm-rev-how' }, h('span', { icon }), said)),
        h('div', { class: 'bm-rev-body' },
          h('p', { class: 'bm-rev-task' }, textEl(r.p)),
          h('div', { class: 'bm-rev-model' }, sizedSvg(P.doneModel(r.p, true), 'bm-rev-svg')),
          workEl(r.p), answerEl(r.p),
          other ? h('p', { class: 'bm-rev-yours', text: `Du svarade ${BM_OWN.show(r.answer)}.` }) : null));
    };
    return h('section', { class: 'bm-review' },
      h('h3', { text: list.length === 1 ? 'Uppgiften en gång till' : 'Uppgifterna en gång till' }),
      h('p', { class: 'bm-dim', text: 'Tryck på en uppgift för att se modellen och uträkningen.' }),
      ...list.map(item));
  }

  return { dayText, calendar, kinds, tests, badgeEl, review };
})();
