/* ==========================================================================
   WINNETKAKORT - MINA FRAMSTEG

   Four tables, one for each way of counting, with a square for every fact
   and how it stands; and the calendar, with a square for every day. The
   squares are walked with the arrow keys: a table is one stop of the Tab
   key, not a hundred.
   ========================================================================== */

const WK_PROGRESS = (() => {
  'use strict';

  const S = WK_SETS, P = WK_PLAN;
  const $ = id => document.getElementById(id);
  const esc = kvotEscapeHtml;
  const sign = op => S.SIGNS[WK.settings().signs][op];

  /* ── The tables ──────────────────────────────────────────────────────── */

  const one2nine = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const one2ten = [...one2nine, 10];
  const TABLES = {
    plus: {
      name: 'Plus', rows: one2nine, cols: one2nine, corner: () => '+', row: r => r, col: c => c,
      key: (r, c) => `add:${r}:${c}`, shown: (r, c) => r + c,
      help: () => 'Raden plus kolumnen: 8 + 7 står i rad 8 och kolumn 7.',
    },
    minus: {
      name: 'Minus', rows: one2nine, cols: one2nine, corner: () => '−', row: r => `− ${r}`, col: c => `= ${c}`,
      key: (r, c) => `sub:${r + c}:${r}`, shown: (r, c) => r + c,
      help: () => 'Raden är talet som tas bort och kolumnen svaret: 15 − 8 = 7 står i rad 8 och kolumn 7.',
    },
    ganger: {
      name: 'Gånger', rows: one2ten, cols: one2ten, corner: () => sign('*'), row: r => r, col: c => c,
      key: (r, c) => `mul:${r}:${c}`, shown: (r, c) => r * c,
      help: () => `Raden gånger kolumnen: 6 ${sign('*')} 7 står i rad 6 och kolumn 7.`,
    },
    delat: {
      name: 'Delat', rows: one2ten.slice(1), cols: one2ten, corner: () => sign('/'), row: r => `${sign('/')} ${r}`, col: c => `= ${c}`,
      key: (r, c) => `div:${r * c}:${r}`, shown: (r, c) => r * c,
      help: () => `Raden är talet du delar med och kolumnen svaret: 42 ${sign('/')} 6 = 7 står i rad 6 och kolumn 7.`,
    },
  };
  const DAYS = 'dagar';
  const WEEKS = 6;
  const STATUS_WORDS = { none: 'inte övat än', ova: 'öva mer', nara: 'på gång', kan: 'kan' };

  let shown = 'plus'; // the table on show, or DAYS
  let picked = '';    // the square the line under the table tells about

  const keysOf = t => t.rows.flatMap(r => t.cols.map(c => t.key(r, c)));

  /** The cards of a table that are not known yet, as a pile. */
  function unknownPile(name) {
    const t = TABLES[name];
    return t && { id: WK.UNKNOWN + name, title: t.name, color: 'accent', facts: keysOf(t).filter(key => WK.statusOf(key) !== 'kan').map(key => S.factByKey[key]) };
  }

  /** The table of the pile somebody is at. */
  function start() {
    const last = WK.setOf(WK.profile().last || '') || S.setById[P.lastPile(S, WK.profile().facts)];
    const op = last && last.facts[0] && last.facts[0].op;
    shown = { '+': 'plus', '-': 'minus', '*': 'ganger', '/': 'delat' }[op] || 'plus';
    picked = '';
  }

  const cell = (id, attrs, text) => `<td><button type="button" class="wk-cell" data-key="${esc(id)}" tabindex="-1" aria-pressed="${picked === id}" ${attrs} data-on-click="wk:cell">${text}</button></td>`;

  function tableHtml(t) {
    const { signs } = WK.settings();
    const head = `<thead><tr><th scope="col" class="wk-grid-corner">${esc(t.corner())}</th>${t.cols.map(c => `<th scope="col">${esc(t.col(c))}</th>`).join('')}</tr></thead>`;
    const rows = t.rows.map(r => `<tr><th scope="row">${esc(t.row(r))}</th>${t.cols.map(c => {
      const key = t.key(r, c), status = WK.statusOf(key);
      return cell(key, `data-status="${status}" aria-label="${esc(`${S.plainText(S.statement(S.factByKey[key]).tokens, signs)}, ${STATUS_WORDS[status]}`)}"`, t.shown(r, c));
    }).join('')}</tr>`).join('');
    return `<table class="wk-grid" data-grid="${shown}">${head}<tbody>${rows}</tbody></table>`;
  }

  function renderTable() {
    const t = TABLES[shown], keys = keysOf(t);
    const kan = keys.filter(key => WK.statusOf(key) === 'kan').length, left = keys.length - kan;
    $('wk-grid').innerHTML = tableHtml(t);
    $('wk-grid-sum').textContent = `Du kan ${kan} av ${keys.length}. ${t.help()}`;
    const go = $('wk-grid-go');
    go.hidden = !left;
    go.textContent = `Öva på ${left === 1 ? 'det' : `de ${left}`} du inte kan än`;
  }

  /* ── The calendar ────────────────────────────────────────────────────── */

  const minutes = ms => { const m = Math.round(ms / 60000); return m < 1 ? 'mindre än en minut' : m === 1 ? 'en minut' : `${m} minuter`; };
  const LEVEL_WORDS = ['inget övat', 'några kort', 'en övningsdag', 'målet nått'];

  function calendarHtml() {
    const { days } = WK.profile(), today = WK.today(), { goal } = WK.settings();
    /* Without a goal a day of practice has the goal's colour, not its name. */
    const word = level => LEVEL_WORDS[goal ? level : Math.min(level, 2)];
    const rows = P.weeks(days, today, goal, WEEKS).map(w => `<tr><th scope="row"><abbr title="vecka">v.</abbr> ${w.week}</th>${w.days.map(d => (d.future ? '<td></td>'
      : cell(d.day, `data-level="${d.level}"${d.day === today ? ' data-today="1"' : ''} aria-label="${esc(`${P.dayName(d.day)}, ${d.n} kort, ${word(d.level)}`)}"`, +d.day.slice(8, 10)))).join('')}</tr>`).join('');
    return `<table class="wk-grid wk-cal"><thead><tr><td></td>${P.WEEKDAYS.map(d => `<th scope="col" abbr="${d}">${d.slice(0, 3)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
  }

  function renderCalendar() {
    const { days } = WK.profile();
    const all = Object.values(days), cards = all.reduce((sum, d) => sum + d.n, 0), row = P.longestRow(days);
    $('wk-grid').innerHTML = calendarHtml();
    $('wk-grid-sum').textContent = !all.length ? 'Här syns de dagar du övar.'
      : `Du har övat ${all.length === 1 ? 'en dag' : `${all.length} dagar`} och svarat på ${cards.toLocaleString('sv-SE')} kort.${row > 1 ? ` Längsta raden: ${row} dagar med minst ${P.PRACTISED} kort.` : ''}`;
    $('wk-grid-go').hidden = true;
  }

  /* ── What is on show ─────────────────────────────────────────────────── */

  function render() {
    const cal = shown === DAYS;
    if (cal) renderCalendar(); else renderTable();
    for (const tab of document.querySelectorAll('.wk-tabs [role=tab]')) {
      const on = tab.dataset.grid === shown;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
      if (on) $('wk-grid').setAttribute('aria-labelledby', tab.id);
    }
    $('wk-legend-cards').hidden = cal;
    $('wk-legend-days').hidden = !cal;
    /* The goal's square means nothing without a goal, nor a day short of it. */
    $('wk-legend-days').querySelector('[data-level="2"]').parentElement.hidden = !WK.settings().goal;
    $('wk-legend-goal').textContent = WK.settings().goal ? 'Målet nått' : `Minst ${P.PRACTISED} kort`;
    const cells = [...$('wk-grid').querySelectorAll('.wk-cell')];
    const first = cells.find(c => c.dataset.key === picked) || (cal ? cells[cells.length - 1] : cells[0]);
    if (first) first.tabIndex = 0;
    renderCaption();
  }

  function renderCaption() {
    const line = $('wk-grid-caption'), today = WK.today();
    if (!picked) {
      line.textContent = shown === DAYS ? 'Tryck på en dag för att se vad du gjorde då.' : 'Tryck på en ruta för att se hur det har gått.';
      return;
    }
    if (shown === DAYS) {
      const d = WK.profile().days[picked];
      line.textContent = `${P.dayName(picked)}: ${d ? `${d.n} kort, ${d.k} i Kan-högen, ${minutes(d.t)} att svara` : 'inget övat'}`;
      return;
    }
    const st = WK.record(picked);
    const parts = [S.plainText(S.statement(S.factByKey[picked]).tokens, WK.settings().signs), STATUS_WORDS[P.statusOf(st)]];
    if (st) {
      parts.push(`${st.n === 1 ? 'övat en gång' : `övat ${st.n} gånger`}, ${!st.w ? 'inga fel' : st.w === 1 ? 'en gång i Öva mer' : `${st.w} gånger i Öva mer`}`);
      if (P.isDay(st.d)) parts.push(`senast ${P.ago(st.d, today)}${st.t ? ` på ${WK.oneDecimal(st.t)} s` : ''}`);
      if (P.isDue(st, today)) parts.push('dags att repetera');
    }
    line.textContent = parts.join(' · ');
  }

  function pick(button) {
    for (const b of $('wk-grid').querySelectorAll('.wk-cell[aria-pressed=true]')) b.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-pressed', 'true');
    picked = button.dataset.key;
    stand(button);
    renderCaption();
  }

  /* ── Keys ────────────────────────────────────────────────────────────── */

  function stand(button) {
    for (const b of $('wk-grid').querySelectorAll('.wk-cell[tabindex="0"]')) b.tabIndex = -1;
    button.tabIndex = 0;
  }

  /* The table as rows of buttons, a day that is not come yet as nothing. */
  function onGridKey(e) {
    const at = e.target.closest('.wk-cell');
    if (!at || e.altKey || e.ctrlKey || e.metaKey) return;
    const rows = [...$('wk-grid').querySelectorAll('tbody tr')].map(tr => [...tr.querySelectorAll('td')].map(td => td.querySelector('.wk-cell')));
    const r = rows.findIndex(row => row.includes(at)), c = rows[r].indexOf(at);
    const [dr, dc] = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key] || [0, 0];
    let to = null;
    if (dr || dc) to = (rows[r + dr] || [])[c + dc];
    else if (e.key === 'Home') to = rows[r][0];
    else if (e.key === 'End') to = rows[r].filter(Boolean).pop();
    else return;
    e.preventDefault();
    if (!to) return;
    stand(to);
    to.focus();
  }

  function onTabKey(e) {
    const tabs = [...document.querySelectorAll('.wk-tabs [role=tab]')], i = tabs.indexOf(e.target);
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (i < 0 || to === undefined) return;
    e.preventDefault();
    const tab = tabs[(to + tabs.length) % tabs.length];
    show(tab.dataset.grid);
    tab.focus();
  }

  function show(name) {
    if (!TABLES[name] && name !== DAYS) return;
    shown = name;
    picked = '';
    render();
  }

  function init() {
    registerActions({
      'wk:grid': (e, el) => show(el.dataset.grid),
      'wk:cell': (e, el) => pick(el),
      'wk:gridGo': () => WK_ROUND.start([WK.UNKNOWN + shown]),
    });
    $('wk-grid').addEventListener('keydown', onGridKey);
    document.querySelector('.wk-tabs').addEventListener('keydown', onTabKey);
    start();
  }

  return { init, start, render, unknownPile };
})();
