/* ==========================================================================
   logn.html: THE PAGE

   The page holds up to eight lognormal distributions, each given by two
   numbers, a data set or a product of the others. This file has them, their
   tabs, the metrics they are given by and the fields those are typed into;
   the parts that show what comes out are handed `page` and draw from it:

       logn-ui-results.js   the numbers, the comparison, other programs
       logn-ui-chart.js     the chart
       logn-ui-table.js     a pasted table, converted
       logn-ui-keep.js      what is kept between visits, and the link
       logn-ui-paper.js     the page as it is printed

   Only the selected distribution has fields on the screen, so each keeps
   what is typed for it in a store of its own, `values`, by metric and panel.
   Everything is worked out from the stores by logn-model.js, never from the
   fields: the distributions that are not selected have none.
   ========================================================================== */
(function () {
  'use strict';

  const M = window.LognModel, N = window.LognNumber, L = window.LognLink, C = window.LognChart, P = window.LognParts;
  const { byId, el, METRICS } = P;

  /* ---- What the page holds --------------------------------------------------- */

  const dists = [];
  let activeLetter = 'A';
  const settings = { ...L.SETTINGS };

  function made({ letter, name, metrics, order, values, pick, visible }) {
    return {
      letter, name: name ?? letter, metrics: metrics.slice(), order: (order || metrics).slice(),
      values: structuredClone(values || {}), pick: pick || 0, visible: visible !== false,
      /* `outcome` is what the numbers come to and `shown` what is on the
         screen, which can be a moment behind while someone types; `last` is
         the last lognormal they gave, which a metric newly chosen starts
         from. */
      outcome: {}, shown: {}, last: null,
    };
  }

  const held = () => ({ dists: dists.map(({ letter, name, metrics, order, values, pick, visible }) => ({ letter, name, metrics, order, values, pick, visible })), active: activeLetter, settings });
  const FRESH = L.clean({ dists: [{ letter: 'A', metrics: ['mu', 'sigma'], values: { 'mu@1': { mu: '0' }, 'sigma@2': { sigma: '1' } } }] });
  const MOST_PERCENTILES = 20;

  const page = {
    dists, settings,
    active: () => dists.find((dist) => dist.letter === activeLetter) || dists[0],
    byLetter: (letter) => dists.find((dist) => dist.letter === letter),
    several: () => dists.length > 1,
    limit: L.LETTERS.length,
    name: (dist) => dist.name.trim() || dist.letter,
    index: (dist) => L.LETTERS.indexOf(dist.letter),
    dark: () => document.documentElement.getAttribute('data-theme') === 'dark',
    colour: (dist) => C.COLOURS[page.dark() ? 'dark' : 'light'][page.index(dist)],

    digits: () => Number(settings.digits),
    number: (v) => M.format(v, page.digits()),
    /** A number that was typed, in a name: with all its digits. */
    exact: (v) => N.write(v),
    unit: () => settings.unit.trim(),
    /** The unit to a power: mg/L, and (mg/L)² for a variance. */
    unitOf(power) {
      const unit = page.unit();
      if (!unit || !power) return '';
      return power === 1 ? unit : /^[\p{L}%]+$/u.test(unit) ? `${unit}²` : `(${unit})²`;
    },
    /** The percentiles asked for, and what is wrong with the rest. */
    percentiles() {
      const all = N.percentiles(settings.percentiles), good = [...new Set(all.filter((p) => p !== null && p > 0 && p < 100))];
      const wrong = all.some((p) => p === null || !(p > 0 && p < 100)) ? 'A percentile is a number above 0 and below 100.'
        : good.length > MOST_PERCENTILES ? `The first ${MOST_PERCENTILES} are shown.` : '';
      return { list: good.slice(0, MOST_PERCENTILES), wrong };
    },
    shareLimits: () => results.shareLimits(),
    decimalComma: () => ({ text: 'Decimal comma', hint: '1,5 in copies and files', ticked: () => settings.mark === ',', run: () => page.set('mark', settings.mark === ',' ? '.' : ',') }),

    /* What the page keeps between visits and puts in a link. */
    fresh: () => structuredClone(FRESH),
    state: () => L.clean(held()),
    /* All of it, for an Undo and for a link: no data set is too large. */
    snapshot: () => structuredClone(held()),
    view: () => ({
      open: Object.fromEntries([...document.querySelectorAll('#logn details[id]')].map((section) => [section.id, section.open])),
      chartSettings: !byId('chart-settings').hidden, program: byId('program').value, table: table.state(),
    }),
    keep: () => keep.viewed(),
    /** The distributions whose data the browser has no room for; and whether
        it has none for the pasted table. */
    unkept(letters) { if (letters.join() !== unkept.join()) { unkept = letters; drawStatus(); } },
    unkeptTable: (is) => table.tooMany(is),

    /** A setting that is right whatever it is: taken at once. */
    set(key, value) {
      settings[key] = value;
      page.changed();
      if (key === 'digits' || key === 'percentiles') table.draw();
    },
    /** Take up another state in the place of what the page holds. */
    open(state) { forgetUndo(); page.restore(state); },
    undoable: (...given) => undoable(...given),
    /** The visitor has changed something. */
    changed() {
      forgetUndo();
      refresh();
      keep.changed();
    },
    /** The pasted table is another one; nothing else on the page follows it. */
    pasted() {
      forgetUndo();
      drawStartAgain();
      keep.viewed();
    },
    /** Take up a whole state: a link's, one from before, a new page's. */
    restore(state) {
      dists.splice(0, dists.length, ...state.dists.map(made));
      activeLetter = state.active;
      Object.assign(settings, state.settings);
      swapNote = '';
      results.fill();
      chart.fill();
      drawTabs();
      drawSelection();
      refresh(true);
      table.draw();
    },
    select(letter) {
      if (letter === activeLetter || !page.byLetter(letter)) return;
      activeLetter = letter;
      swapNote = '';
      drawTabs();
      drawSelection();
      page.changed();
    },
    /** One more distribution, selected; its letter, or null when the page is full. */
    add(given) {
      const free = [...L.LETTERS].filter((one) => !page.byLetter(one));
      if (!free.length) { P.say(`The page holds ${page.limit} distributions at most. Remove one first.`); return null; }
      /* a letter that a product still names would make this one its factor */
      const namedIn = (letter) => dists.filter((dist) => letter in (M.parseProduct((dist.values['product@1'] || {}).product).powers || {}));
      const letter = free.find((one) => !namedIn(one).length) || free[0], products = namedIn(letter).filter(({ metrics }) => metrics[0] === 'product');
      dists.push(made({ ...given, letter, name: L.cut(given.name || letter, L.NAME_LENGTH) }));
      page.select(letter);
      const into = products.length ? `, which ${P.prose(products.map(page.name))} ${products.length > 1 ? 'are' : 'is'} made from` : '';
      if (given.name || into) P.say(`${given.name ? page.name(page.active()) : 'The distribution'} is added as ${letter}${into}.`);
      return letter;
    },
  };

  /* Something can be undone, until the next change: the state there was
     before it, the pasted table, or what else `back` puts back. */
  let undoing = false, unkept = [];
  function forgetUndo() { if (undoing) { undoing = false; P.hush(); } }
  function undoable(text, before, pasted, back) {
    P.say(text, { label: 'Undo', run: () => { undoing = false; if (before) page.restore(before); if (pasted) table.restore(pasted); if (back) back(); if (before) keep.changed(); } });
    undoing = true;
  }

  /* ---- The run --------------------------------------------------------------------- */

  /* Bad news waits this long while someone types: on the way to 0.5 a field
     holds 0 and then "0.", and the results would come and go. */
  const HOLD = 600;
  let typing = null, holding = 0;

  /** Work out every distribution and show what they come to. */
  function refresh(now) {
    clearTimeout(holding);
    M.resolveAll(dists, page.digits(), { typing }).forEach((outcome, i) => {
      dists[i].outcome = outcome;
      if (outcome.stats) dists[i].last = { mu: outcome.stats.mu, sigma: outcome.stats.sigma };
    });
    const waits = (dist) => typing && !now && dist.shown.stats && !dist.outcome.stats;
    if (dists.some(waits)) holding = setTimeout(() => refresh(true), HOLD);
    for (const dist of dists) if (!waits(dist)) dist.shown = dist.outcome;
    draw();
  }

  function draw() {
    refreshTabs();
    drawStatus();
    results.draw();
    chart.draw();
    /* an open (i) that marks a current choice or value follows it */
    KvotInfo.refresh();
  }

  /* ---- The tabs of the distributions ----------------------------------------------- */

  function drawTabs() {
    P.renew(byId('dist-tabs'), ...dists.map((dist) => {
      const { letter } = dist, active = dist === page.active();
      return el('li', null, el('span', { class: 'dist-tab', 'data-letter': letter },
        el('button', { type: 'button', class: 'dot', 'data-letter': letter, 'data-on-click': 'showInChart' }),
        /* the selected one's name can be typed in; any other selects it */
        active ? el('input', { type: 'text', class: 'dist-name', maxlength: L.NAME_LENGTH, size: Math.max(3, dist.name.length), 'aria-label': 'Name of this distribution', autocomplete: 'off', spellcheck: 'false', 'data-letter': letter, 'data-on-input': 'rename', value: dist.name })
          : el('button', { type: 'button', class: 'dist-name', 'data-letter': letter, 'data-on-click': 'select', text: page.name(dist) }),
        dists.length > 1 && el('button', { type: 'button', class: 'dist-close', 'data-letter': letter, 'data-on-click': 'remove', text: '×' })));
    }));
    byId('dist-add').disabled = dists.length >= page.limit;
  }

  /* What of a tab changes while someone types; rebuilding it would replace
     the name under the cursor. */
  function refreshTabs() {
    for (const tab of byId('dist-tabs').querySelectorAll('.dist-tab')) {
      const dist = page.byLetter(tab.dataset.letter), name = page.name(dist);
      tab.classList.toggle('is-active', dist === page.active());
      tab.classList.toggle('is-wrong', !!dist.shown.error);
      tab.classList.toggle('is-hidden', !dist.visible);
      tab.style.setProperty('--dist-colour', page.colour(dist));
      /* the dot and the × have no text: what they do is in their titles */
      const dot = tab.querySelector('.dot'), what = `${dist.visible ? 'Hide' : 'Show'} ${name} in the chart`;
      dot.title = what;
      dot.setAttribute('aria-label', what);
      dot.setAttribute('aria-pressed', String(dist.visible));
      const close = tab.querySelector('.dist-close');
      if (close) { close.title = `Remove ${name}`; close.setAttribute('aria-label', `Remove ${name}`); }
    }
    drawStartAgain();
  }

  /* A page as new has nothing to start again from. */
  function drawStartAgain() {
    byId('start-again').disabled = JSON.stringify(page.state()) === JSON.stringify(FRESH) && !table.state().text;
  }

  registerActions({
    select(event, element) {
      const { letter } = element.dataset;
      page.select(letter);
      /* the button is a field now, with the name to type over */
      byId('dist-tabs').querySelector(`input[data-letter="${letter}"]`).focus({ preventScroll: true });
    },
    /* A copy of the selected one: its curve starts on top of the one that is
       worked on, and the axis stays where it is. */
    addDistribution() {
      const { metrics, order, values, pick } = page.active();
      page.add({ metrics, order, values, pick });
    },
    remove(event, element) {
      if (dists.length < 2) return;
      const before = page.snapshot(), dist = page.byLetter(element.dataset.letter), at = dists.indexOf(dist), wasActive = dist === page.active();
      dists.splice(at, 1);
      if (!dists.some((other) => other.visible)) dists[0].visible = true;
      if (wasActive) { activeLetter = dists[Math.min(at, dists.length - 1)].letter; swapNote = ''; }
      /* to the × of the one that is in its place now */
      P.passOn(() => {
        drawTabs();
        if (wasActive) drawSelection();
        page.changed();
      }, () => byId('dist-tabs').querySelectorAll('.dist-close')[Math.min(at, dists.length - 1)], () => byId('dist-add'));
      undoable(`${page.name(dist)} is removed.`, before);
    },
    showInChart(event, element) {
      const dist = page.byLetter(element.dataset.letter);
      if (dist.visible && dists.filter((other) => other.visible).length === 1) { P.say('One distribution always stays in the chart.'); return; }
      dist.visible = !dist.visible;
      page.changed();
    },
    rename(event, element) {
      const dist = page.byLetter(element.dataset.letter);
      dist.name = element.value;
      element.size = Math.max(3, element.value.length);
      page.changed();
    },
    copyLink: () => keep.copyLink(),
    startAgain() {
      const before = page.snapshot(), pasted = table.state();
      P.passOn(() => {
        page.restore(page.fresh());
        table.restore({});
        keep.changed();
      }, () => byId('copy-link'));
      undoable('What was on the page is cleared.', before, pasted);
    },
  });

  /* ---- The metrics ---------------------------------------------------------------------- */

  byId('metrics').append(...P.GROUPS.map(([name, list]) => el('div', { class: 'pill-group', role: 'group', 'aria-label': name },
    el('span', { class: 'pill-label', 'aria-hidden': 'true', text: name }),
    ...list.map(({ id, pill, title }) => el('button', { type: 'button', class: 'pill', 'data-id': id, 'aria-label': pill === title.toLowerCase() ? null : `${pill}: ${title}`, text: pill })))));
  const rovePills = P.roving(byId('metrics'), '.pill');

  /* Two percentile points are a percentile chosen alone. */
  const isPair = (metrics) => metrics.length === 1 && metrics[0] === 'percentile';
  const isChosen = (metrics, id) => (id === 'pair' ? isPair(metrics) : metrics.includes(id) && !(id === 'percentile' && isPair(metrics)));

  /* What the last click on a metric put out, in words; '' when there is
     nothing to say. */
  let swapNote = '';
  const saidOf = (metrics) => P.prose(isPair(metrics) ? ['the two percentiles'] : metrics.map((id) => METRICS[id].said));

  function noteOf({ metrics, out, why }, id, was) {
    const now = saidOf(metrics), said = METRICS[id].said, gone = P.prose(out.map((metric) => METRICS[metric].said));
    switch (why) {
      case 'same': return `Now with ${said} instead of ${gone}: each of them gives the ${['mu', 'GM'].includes(id) ? 'median' : 'spread'}.`;
      case 'oldest': return `Now with ${said} instead of ${gone}: two numbers fix a lognormal, and ${gone} was chosen first.`;
      case 'alone': return id === 'data' ? 'A data set is fitted to a lognormal of its own.' : id === 'product' ? 'A product is worked out from other distributions.'
        : `${id === 'pair' ? 'Two percentiles fix' : 'An interval fixes'} a lognormal without another metric.`;
      case 'whole': return was === 'data' ? `The lognormal fitted to the data, now given by ${now}. The data are kept under data.` : `The same lognormal, now given by ${now}.`;
      case 'point': return `The first percentile stays, with ${said} for the second.`;
      default: return '';
    }
  }

  /* The percentile a text is, or NaN. */
  const percentOf = (text) => { const { state, value } = N.read(text, 'percent'); return state === 'number' && value > 0 && value < 100 ? value : NaN; };
  /* A percentile point: its value in the distribution as it last was. */
  const pointOf = ({ last }, p, stored) => ({ p, x: last ? N.write(M.percentile(last.mu, last.sigma, percentOf(p))) : stored.x ?? '' });

  /*
    What a metric newly chosen starts from: the distribution as it last was,
    so that changing how it is given moves nothing. The percentile and the
    probability that were last typed for it stay; a data set and a product
    keep their text, which nothing can rebuild.
  */
  function startOf(dist, metric, slot, beside) {
    const stored = dist.values[M.storeKey(metric, slot)] || {}, { last } = dist;
    if (metric === 'data') return { data: '', data_method: 'MLE', data_comma: '', ...stored };
    if (metric === 'product') return { product: stored.product || dists.filter((other) => other !== dist).map((other) => other.letter).join(' × ') };
    if (metric === 'percentile') {
      /* the 50th is the median, which μ and gm already give */
      const p = percentOf(stored.p), good = p > 0 && !(p === 50 && ['mu', 'GM'].includes(beside));
      return pointOf(dist, good ? stored.p : '95', stored);
    }
    if (metric === 'minmax') {
      const p = percentOf(stored.p) > 0 ? stored.p : '90', tail = (100 - percentOf(p)) / 2, at = (percent) => (last ? N.write(M.percentile(last.mu, last.sigma, percent)) : undefined);
      return { min: at(tail) ?? stored.min ?? '', max: at(100 - tail) ?? stored.max ?? '', p };
    }
    const field = M.METRIC_FIELD[metric];
    return { [field]: last ? N.write(M.statsFrom(last.mu, last.sigma)[M.STAT_OF_FIELD[field]]) : stored[field] ?? '' };
  }

  /* The stores of a new selection: a metric that stays keeps what is typed,
     also where it moves to the other panel. */
  function carry(dist, metrics) {
    const { values } = dist, before = M.slotMetrics(dist.metrics), after = M.slotMetrics(metrics), next = {};
    const kept = before.map((metric, i) => ({ metric, store: { ...values[M.storeKey(metric, i + 1)] } }));
    const take = (metric) => { const at = kept.findIndex((one) => one.metric === metric); return at < 0 ? null : kept.splice(at, 1)[0].store; };
    if (isPair(metrics)) {
      /* a low one and a high one, as last typed; a point there was is one of them */
      const point = take('percentile'), isHigh = point && percentOf(point.p) >= 50, [one, two] = [1, 2].map((slot) => values[M.storeKey('percentile', slot)] || {});
      next[M.storeKey('percentile', 1)] = point && !isHigh ? point : pointOf(dist, percentOf(one.p) < 50 ? one.p : '5', one);
      next[M.storeKey('percentile', 2)] = isHigh ? point : pointOf(dist, percentOf(two.p) > 50 ? two.p : '95', two);
    } else {
      after.forEach((metric, i) => { if (metric) next[M.storeKey(metric, i + 1)] = take(metric) || startOf(dist, metric, i + 1, after[1 - i]); });
    }
    Object.assign(values, next);
  }

  /** A click on a metric. */
  function choose(id) {
    const dist = page.active(), [was] = dist.metrics, sigma = dist.last && dist.last.sigma;
    if (id === 'product' && dists.length < 2) { P.say('A product is made of other distributions: add one first.'); return; }
    const next = M.choose(dist.metrics, dist.order, id);
    carry(dist, next.metrics);
    dist.metrics = next.metrics;
    dist.order = next.order;
    /* where the new numbers fit several lognormals, the one there was */
    const { solutions } = M.resolve(dist.metrics, dist.values, page.digits());
    dist.pick = solutions && sigma ? solutions.reduce((best, { sigma: s }, i) => (Math.abs(s - sigma) < Math.abs(solutions[best].sigma - sigma) ? i : best), 0) : 0;
    swapNote = noteOf(next, id, was);
    drawSelection();
    page.changed();
  }

  byId('metrics').addEventListener('click', (event) => {
    const pill = event.target.closest('.pill');
    if (!pill) return;
    const { id } = pill.dataset;
    choose(id);
    /* A mouse is on its way to the field; the keyboard stays where it is,
       and a finger does not want the screen's keyboard yet. */
    if (!event.detail || !isChosen(page.active().metrics, id) || !window.matchMedia('(pointer: fine)').matches) return;
    const slot = M.slotMetrics(page.active().metrics).indexOf(id === 'pair' ? 'percentile' : id) + 1, field = byId('metric-panels').querySelector(`[data-slot="${slot}"][data-field]`);
    if (field) { field.focus({ preventScroll: true }); if (field.tagName === 'INPUT') field.select(); }
  });

  /* ---- The fields ---------------------------------------------------------------------- */

  /* One field, holding what the distribution has for it. */
  function field(dist, metric, slot, name, props) {
    const store = dist.values[M.storeKey(metric, slot)] || {};
    return el('input', {
      id: `field-${slot}-${name}`, type: 'text', class: 'field', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
      'data-slot': slot, 'data-field': name, 'aria-describedby': `hint-${slot} input-status`, value: store[name] ?? '', ...props,
    });
  }
  const numberField = (dist, metric, slot, name) => {
    const kind = metric === 'percentile' || metric === 'minmax' ? (name === 'p' ? 'percent' : '') : M.kindOf(name);
    return field(dist, metric, slot, name, {
      'data-range': kind === 'percent' ? 'percent' : METRICS[metric].range || 'positive', 'data-kind': kind || null,
      /* a phone's number pad has no E and no minus, which only a percentile does without */
      inputmode: kind === 'percent' ? 'decimal' : null,
    });
  };
  const named = (text, input) => el('label', { class: 'named' }, el('span', { text }), input);

  function dataFields(dist) {
    const store = dist.values['data@1'] || (dist.values['data@1'] = startOf(dist, 'data', 1));
    const area = el('textarea', {
      id: 'field-1-data', class: 'field', rows: 6, spellcheck: 'false', autocapitalize: 'off', 'data-slot': 1, 'data-field': 'data', 'aria-label': 'The values', 'aria-describedby': 'hint-1 input-status',
      placeholder: 'Type, paste or drop the values: 3.2  4.7  12 …\n<1.5 is a value below 1.5', value: store.data,
    });
    const select = (name, value, options) => el('select', { 'data-slot': 1, 'data-field': name, value }, ...options.map(([v, text]) => el('option', { value: v, text })));
    return el('div', { class: 'data-fields' }, P.takesFiles(area), el('div', { class: 'data-how' },
      named('Fit by', select('data_method', store.data_method || 'MLE', [['MLE', 'maximum likelihood'], ['N1', 'the sample sd, n − 1'], ['MOM', 'mean and variance']])),
      el('span', { id: 'commas', hidden: true }, named('A comma is', select('data_comma', '', [['decimal', 'a decimal mark'], ['thousands', 'between thousands'], ['separator', 'between values']])))));
  }

  /** The panel of one metric: its name, its (i), its fields and a hint. */
  function panel(dist, metric, slot) {
    if (!metric) return el('div', { class: 'metric-panel is-empty' }, el('p', { text: slot === 1 ? 'Choose two metrics above: the two numbers you have.' : 'Choose a second metric above.' }));
    const pair = isPair(dist.metrics), { title, hint } = METRICS[metric], info = KvotInfo.slot(`metric:${pair ? 'pair' : metric}`), id = `panel-${slot}`;
    const box = (...children) => el('div', { class: 'metric-panel', role: 'group', 'aria-labelledby': id, 'data-metric': metric }, ...children);
    const head = (text, of) => el('div', { class: 'panel-head' }, el(of ? 'label' : 'span', { id, class: 'panel-title', for: of, text }), info);
    const foot = (text) => el('p', { class: 'hint', id: `hint-${slot}`, 'data-hint': text, text });
    if (metric === 'data') return box(head(title), dataFields(dist), foot(''));
    if (metric === 'product') return box(head(title, 'field-1-product'), field(dist, metric, 1, 'product', { placeholder: 'A × B' }), foot('Letters, numbers, ×, /, powers, brackets and sqrt: 1000 × A, A × B / C^2.'));
    if (metric === 'percentile') {
      return box(head(pair ? ['One percentile', 'Another percentile'][slot - 1] : title), el('div', { class: 'fields' }, named('Percentile, %', numberField(dist, metric, slot, 'p')), named('Its value', numberField(dist, metric, slot, 'x'))), foot(hint));
    }
    if (metric === 'minmax') {
      return box(head(title), el('div', { class: 'fields' }, named('Min', numberField(dist, metric, 1, 'min')), named('Max', numberField(dist, metric, 1, 'max')), named('Probability between, %', numberField(dist, metric, 1, 'p'))), foot(hint));
    }
    const name = M.METRIC_FIELD[metric];
    return box(head(title, `field-${slot}-${name}`), numberField(dist, metric, slot, name), foot(hint));
  }

  /** The pills and the panels, for what the selected distribution is given by. */
  function drawSelection() {
    const dist = page.active(), slots = M.slotMetrics(dist.metrics), whole = !slots[1] && slots[0] !== null && ['data', 'minmax', 'product'].includes(slots[0]);
    typing = null;
    for (const pill of byId('metrics').querySelectorAll('.pill')) pill.setAttribute('aria-pressed', String(isChosen(dist.metrics, pill.dataset.id)));
    rovePills();
    byId('metric-panels').replaceChildren(...(whole ? [slots[0]] : slots).map((metric, i) => panel(dist, metric, i + 1)));
    byId('metric-panels').classList.toggle('is-whole', whole);
  }

  function typed(event) {
    const input = event.target.closest('[data-field]');
    if (!input) return;
    const dist = page.active(), slot = Number(input.dataset.slot), key = M.storeKey(M.slotMetrics(dist.metrics)[slot - 1], slot);
    (dist.values[key] || (dist.values[key] = {}))[input.dataset.field] = input.value;
    /* what a comma is was said of another text */
    if (input.dataset.field === 'data' && !input.value.includes(',')) dist.values[key].data_comma = '';
    swapNote = '';
    typing = event.type === 'input' && input.tagName !== 'SELECT' ? { letter: dist.letter, slot, field: input.dataset.field } : null;
    page.changed();
  }
  byId('metric-panels').addEventListener('input', typed);
  /* Left, or Enter: what is there is what is meant. */
  for (const type of ['change', 'focusout']) {
    byId('metric-panels').addEventListener(type, () => { if (typing) { typing = null; refresh(true); } });
  }

  /* ---- What the fields say, and what is wrong with them ------------------------------- */

  /* A number typed in a way of its own is read back: 1,5 and 3×10⁻⁵. */
  function readBack(box) {
    const read = [...box.querySelectorAll('input[data-range]')].map((input) => {
      const text = input.value.trim(), { state, value } = N.read(text, input.dataset.kind);
      return state !== 'number' || Number(input.dataset.kind === 'percent' ? text.replace(/\s*%$/, '') : text) === value ? '' : String(value);
    }).filter(Boolean);
    const product = box.querySelector('[data-field="product"]');
    if (product) read.push(...(M.parseProduct(product.value).readAs || []).map(String));
    return read.length ? `Read as ${P.prose(read)}.` : '';
  }

  /* A few pieces of a text, for a message. */
  function some(pieces) {
    const short = pieces.slice(0, 3).map((piece) => `“${piece.length > 16 ? `${piece.slice(0, 15)}…` : piece}”`);
    return P.prose(pieces.length > 3 ? [...short, `${(pieces.length - 3).toLocaleString('en')} more`] : short);
  }
  function dataRead({ values, below, zero, text, thousands }) {
    const n = values.length + below.length;
    return [`${n.toLocaleString('en')} ${n === 1 ? 'value' : 'values'}${below.length ? `, ${below.length.toLocaleString('en')} of them below a limit` : ''}.`,
      unkept.includes(activeLetter) ? 'They are more than the browser keeps: the next visit has the lognormal fitted to them.' : '',
      thousands ? `“${thousands.text}” is read as ${thousands.value}.` : '', zero.length ? `Left out, as they are not above 0: ${some(zero)}.` : '', text.length ? `Left out, as they are no numbers: ${some(text)}.` : ''].filter(Boolean).join(' ');
  }

  /* What is still to be filled in. */
  function stillMissing(dist, missing) {
    const [metric] = M.slotMetrics(dist.metrics), fields = missing.filter(({ field: name }) => name);
    if (metric === 'data') return 'A fit takes two values above 0, or more.';
    if (metric === 'product') return 'Write the product with the letters of the distributions, such as A × B.';
    /* the empty panel says what is to be chosen */
    if (!fields.length) return '';
    const names = { p: 'the percentile', x: 'the value of the percentile', min: 'min', max: 'max' };
    return `Still to fill in: ${P.prose(fields.map(({ slot, field: name }) => (metric === 'minmax' && name === 'p' ? 'the probability' : names[name] || METRICS[M.slotMetrics(dist.metrics)[slot - 1]].said)))}.`;
  }

  /** The line under the fields: why there is no lognormal, that there are
      several, what is missing, or what the last click changed. */
  function drawStatus() {
    const dist = page.active(), { shown, outcome } = dist, box = byId('input-status');
    const several = shown.solutions && shown.solutions.length > 1 ? shown.solutions : null;
    const text = shown.error || (several ? `${several.length === 2 ? 'Two' : 'Three'} lognormals fit these numbers. This is the one with σ = ${page.number(shown.stats.sigma)}.` : shown.missing ? stillMissing(dist, shown.missing) : swapNote);
    const others = several ? several.map(({ sigma }, i) => [i, `Show σ = ${page.number(sigma)}`]).filter(([i]) => i !== shown.pick) : [];
    const says = JSON.stringify([text, others]);
    if (box.dataset.says !== says) {
      const back = box.contains(document.activeElement);
      box.dataset.says = says;
      box.className = shown.error ? 'is-error' : several ? 'is-choice' : '';
      box.replaceChildren(el('span', { text }), ...others.map(([i, name]) => el('button', { type: 'button', class: 'btn small', text: name, on: { click: () => { dist.pick = i; page.changed(); } } })));
      if (back && others.length) box.querySelector('button').focus({ preventScroll: true });
    }

    const wrong = shown.bad || [];
    for (const input of byId('metric-panels').querySelectorAll('[data-field]')) {
      input.setAttribute('aria-invalid', String(wrong.some(({ slot, field: name }) => String(slot) === input.dataset.slot && name === input.dataset.field)));
    }
    for (const one of byId('metric-panels').querySelectorAll('.metric-panel[data-metric]')) {
      const hint = one.querySelector('.hint'), { metric } = one.dataset;
      hint.textContent = metric === 'data' ? (outcome.data ? dataRead(outcome.data) : '') : readBack(one) || hint.dataset.hint;
    }
    const commas = byId('commas');
    if (commas) {
      const role = outcome.data && outcome.data.comma;
      commas.hidden = !role;
      if (role) commas.querySelector('select').value = role;
    }
  }

  /* ---- Start ------------------------------------------------------------------------------ */

  const results = lognResults(page), chart = lognChartView(page), table = lognTableView(page), keep = lognKeep(page);

  /* The sections as they were left, before anything is drawn in them. */
  const view = keep.view();
  for (const section of document.querySelectorAll('#logn details[id]')) {
    if (view.open && typeof view.open[section.id] === 'boolean') section.open = view.open[section.id];
    section.addEventListener('toggle', () => keep.viewed());
  }
  if ([...byId('program').options].some(({ value }) => value === view.program)) byId('program').value = view.program;
  if (view.chartSettings === true) chart.openSettings(true);

  /* The text of the (i) panels is in logn-info.js; the panels of the fields
     need it, so it is set up before they are drawn. */
  const state = keep.start();
  dists.push(...state.dists.map(made));
  KvotInfo.setup({
    topics: lognInfoTopics(page),
    /* "Read more" goes to the equations, which start folded; the page has no
       Help of its own. */
    morePrefix: 'Read more: ',
    onMore: () => { byId('equations-details').open = true; },
  });
  page.restore(state);
  if (view.table && typeof view.table === 'object') table.restore(view.table);
  keep.ready();

  document.documentElement.addEventListener('kvot-theme-change', draw);
  lognPaper({ draw, resized: chart.resized, address: keep.address });
  /* every part is there: logn.html says so where one is not */
  window.lognReady = true;
}());
