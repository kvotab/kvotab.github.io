/* ==========================================================================
   logn.html: THE NUMBERS

   What the selected distribution comes to -- its statistics, the
   percentiles and the shares asked for, what a fit or a product is judged
   by -- with the comparison of all of them and the selected one written for
   other programs. Every number on show can be copied with all its digits.
   The page (logn-ui.js) calls draw() whenever anything has changed.
   ========================================================================== */
(function (root) {
  'use strict';

  const M = root.LognModel, N = root.LognNumber, T = root.LognTable, P = root.LognParts;
  const { byId, el } = P;

  /* The statistics on show: the key in LognModel.statsFrom, what it is
     called, a few words on it, and the power of the unit it has. */
  const CARDS = [
    ['mu', 'μ', 'mean of ln x', 0], ['sigma', 'σ', 'sd of ln x', 0],
    ['mean', 'Mean', 'arithmetic', 1], ['median', 'Median', '= geometric mean', 1],
  ];
  const OTHERS = [
    ['mode', 'Mode', '', 1], ['sd', 'Std dev', '', 1], ['variance', 'Variance', '', 2],
    ['gsd', 'GSD', '', 0], ['cv', 'CV', '', 0], ['error_factor', 'Error factor', '', 0],
    ['skewness', 'Skewness', '', 0], ['kurtosis', 'Excess kurtosis', '', 0], ['entropy', 'Entropy', '', 0],
  ];
  const STATISTICS = [...CARDS, ...OTHERS];

  /** @param {Object} page  what logn-ui.js hands its parts */
  function lognResults(page) {
    const { settings } = page;

    /* ---- One number on show ------------------------------------------------ */

    /* The number behind each value's button, and what it is called. */
    const behind = new WeakMap();

    /** A value: its name with its unit, its number, and a few words. */
    function value(id, card, sub) {
      const label = el('span', { class: 'value-name' }), unit = el('span', { class: 'value-unit' });
      const number = el('span', { class: 'value-number', id: id ? `res-${id}` : null });
      const button = el('button', { type: 'button', class: card ? 'value card' : 'value', 'aria-describedby': 'copy-hint' },
        el('span', { class: 'value-label' }, label, unit), number, sub && el('span', { class: 'value-sub', text: sub }));
      return {
        button,
        /** `after` stands after the number: a percent sign. */
        set(name, power, v, after = '') {
          const has = typeof v === 'number' && Number.isFinite(v), u = page.unitOf(power);
          label.textContent = name;
          unit.textContent = u ? ` ${u}` : '';
          number.textContent = has ? page.number(v) + after : '—';
          button.setAttribute('aria-disabled', String(!has));
          behind.set(button, has ? { name, v } : null);
        },
      };
    }

    byId('results').addEventListener('click', async (event) => {
      const button = event.target.closest('.value'), what = button && behind.get(button);
      if (!what) return;
      const text = T.cellText(what.v, settings.mark), copied = await P.copyText(text);
      P.say(copied ? `${what.name} copied: ${text}` : 'The browser did not let the page copy.');
    });

    /* A row of values whose number changes: kept while it is as long, so
       that the keyboard stays where it is. */
    function valueRow(box) {
      let made = [];
      const rove = P.roving(box, '.value');
      return (list) => {
        if (made.length !== list.length) {
          made = list.map(() => value());
          box.replaceChildren(...made.map(({ button }) => button));
          rove();
        }
        list.forEach(([name, power, v, after, chosen], i) => {
          made[i].set(name, power, v, after);
          made[i].button.classList.toggle('is-median', !!chosen);
        });
      };
    }

    const statistics = STATISTICS.map(([key, name, sub, power], i) => {
      const made = value(key, i < CARDS.length, sub);
      byId(i < CARDS.length ? 'cards' : 'others').append(made.button);
      return { key, name, power, made };
    });
    P.roving(byId('numbers'), '.value')();
    const percentileRow = valueRow(byId('percentile-values')), dataRow = valueRow(byId('data-values')), productRow = valueRow(byId('product-values'));
    const shares = ['below', 'between', 'above'].map((which) => {
      const made = value(`share-${which}`);
      byId(`share-${which}`).append(made.button);
      return made;
    });

    /* ---- The settings on the results' own bar and in their bands --------------- */

    byId('results-end').append(P.menu('Copy', [
      { text: 'For a spreadsheet', hint: 'every number, a row each', run: () => P.copy(T.forSpreadsheet(resultRows(), settings.mark), 'The results are'), off: () => !page.active().shown.stats },
      { text: 'In a sentence', hint: 'for a report', run: () => P.copy(root.LognCode.sentence(page.active().shown.stats, page.number, page.unit()), 'The sentence is'), off: () => !page.active().shown.stats },
      '-',
      page.decimalComma(),
    ], 'copy-results'));

    for (const [id, key] of [['digits', 'digits'], ['unit', 'unit'], ['percentiles', 'percentiles'], ['share-a', 'a'], ['share-b', 'b']]) {
      byId(id).addEventListener(byId(id).tagName === 'SELECT' ? 'change' : 'input', () => page.set(key, byId(id).value));
      /* what was half typed is judged once the field is left */
      byId(id).addEventListener('change', () => draw());
    }

    /** The numbers the shares are taken at, each undefined where none is
        given, and which field is wrong. */
    function shareLimits() {
      const got = [N.read(settings.a), N.read(settings.b)];
      const wrong = got.map((g, i) => g.state === 'bad' || (g.state === 'partial' && document.activeElement !== byId(i ? 'share-b' : 'share-a')));
      const [a, b] = got.map((g) => (g.state === 'number' ? g.value : undefined));
      if (a !== undefined && b !== undefined && !(a < b)) wrong[1] = true;
      return { a, b: wrong[1] ? undefined : b, wrong, order: a !== undefined && b !== undefined && !(a < b) };
    }

    /* ---- The rows of the comparison, and of what is copied and saved ------------- */

    /** What a distribution is given by, in short: `gm = 3, gsd = 2`; what is
        still to be filled in is left out. The numbers are as they were typed,
        with `mark` for a copy or a file; without, on the page, one that is
        longer than a column has room for has the digits of the results. */
    function givenBy({ metrics, values, shown }, mark) {
      const written = (v) => { const all = T.cellText(v, mark); return mark || all.length <= 8 ? all : page.number(v); };
      return M.slotMetrics(metrics).map((metric, i) => {
        const store = values[M.storeKey(metric, i + 1)] || {};
        const typed = (field, kind) => { const got = N.read(store[field], kind); return got.state === 'number' ? written(got.value) : ''; };
        const said = (name, value) => (value ? `${name} = ${value}` : '');
        if (!metric) return '';
        if (metric === 'data') return shown.data ? `${shown.data.n} values${shown.data.below.length ? `, ${shown.data.below.length} below a limit` : ''}` : '';
        if (metric === 'product') return String(store.product || '').trim();
        if (metric === 'percentile') return typed('p', 'percent') && said(`P${typed('p', 'percent')}`, typed('x'));
        if (metric === 'minmax') return [said('min', typed('min')), said('max', typed('max')), typed('p', 'percent') && `${typed('p', 'percent')} % between`].filter(Boolean).join(', ');
        const field = M.METRIC_FIELD[metric];
        return said(P.METRICS[metric].pill, typed(field, M.kindOf(field)));
      }).filter(Boolean).join(', ');
    }

    /**
     * Every row: its name, the power of the unit it has, its number for a
     * distribution, and what comes after the number.
     */
    function rows(dists) {
      const of = (f) => (dist) => (dist.shown.stats ? f(dist.shown.stats, dist) : undefined);
      const list = STATISTICS.map(([key, name, , power]) => ({ name, power, of: of((stats) => stats[key]) }));
      for (const p of page.percentiles().list) list.push({ name: `P${page.exact(p)}`, power: 1, of: of(({ mu, sigma }) => M.percentile(mu, sigma, p)) });
      const { a, b } = shareLimits(), share = (name, f) => list.push({ name, power: 0, percent: true, of: of(({ mu, sigma }) => 100 * f(mu, sigma)) });
      const low = a ?? b, high = b ?? a;
      if (low !== undefined) {
        share(`Below ${page.exact(low)}`, (mu, sigma) => M.below(mu, sigma, low));
        if (low !== high) share(`${page.exact(low)} to ${page.exact(high)}`, (mu, sigma) => M.between(mu, sigma, low, high));
        share(`Above ${page.exact(high)}`, (mu, sigma) => M.above(mu, sigma, high));
      }
      if (dists.some((dist) => dist.shown.data && dist.shown.stats)) {
        const data = (f) => of((stats, dist) => (dist.shown.data ? f(dist.shown.data) : undefined));
        list.push({ name: 'Data, n', power: 0, of: data(({ n }) => n) }, { name: 'KS distance', power: 0, of: data(({ ks }) => ks) },
          { name: 'Anderson–Darling, p', power: 0, of: data(({ ad }) => (ad ? ad.p : undefined)) });
      }
      return list;
    }

    /* The selected distribution, a row for each number: name, number, unit. */
    function resultRows() {
      const dist = page.active();
      return rows([dist]).map(({ name, power, percent, of }) => [name, of(dist), percent ? '%' : page.unitOf(power)]).filter(([, v]) => v !== undefined);
    }

    /* The comparison, a column for each distribution. */
    function comparison() {
      const withUnit = ({ name, power, percent }) => (percent ? `${name}, %` : page.unitOf(power) ? `${name}, ${page.unitOf(power)}` : name);
      return [['Statistic', ...page.dists.map(page.name)], ['Given by', ...page.dists.map((dist) => givenBy(dist, settings.mark))], ...rows(page.dists).map((row) => [withUnit(row), ...page.dists.map(row.of)])];
    }

    byId('compare-end').append(P.menu('Export', [
      { text: 'Copy', hint: 'for a spreadsheet', run: () => P.copy(T.forSpreadsheet(comparison(), settings.mark), 'The comparison is') },
      { text: 'CSV', hint: 'as a file', run: () => P.save('lognormal-comparison.csv', T.csv(comparison(), settings.mark, root.kvotCsvCell), 'text/csv;charset=utf-8') },
      { text: 'Excel', hint: 'as a workbook', run: () => P.saveExcel('lognormal-comparison.xlsx', 'Comparison', comparison()) },
      '-',
      page.decimalComma(),
    ], 'export-comparison'));

    /* ---- Drawing ------------------------------------------------------------------- */

    /* With several distributions the results take the selected one's colour
       down their left edge and name it in their heading: the colour of its
       curve, its tab and its column in the comparison. */
    function drawHeading(dist) {
      const chip = byId('computed-for');
      chip.hidden = !page.several();
      byId('computed-for-name').textContent = page.name(dist);
      document.documentElement.style.setProperty('--active-colour', page.colour(dist));
      byId('logn').classList.toggle('several', page.several());
    }

    function drawShares(stats) {
      const { a, b, wrong, order } = shareLimits(), low = a ?? b, high = b ?? a;
      const fields = [byId('share-a'), byId('share-b')];
      fields.forEach((field, i) => field.setAttribute('aria-invalid', String(wrong[i])));
      byId('share-values').classList.toggle('is-asked', low !== undefined);
      byId('share-values').classList.toggle('is-between', low !== undefined && low !== high);
      const percent = (f) => (stats && low !== undefined ? 100 * f(stats.mu, stats.sigma) : undefined);
      shares[0].set('below', 0, percent((mu, sigma) => M.below(mu, sigma, low)), ' %');
      shares[1].set('between', 0, low !== high ? percent((mu, sigma) => M.between(mu, sigma, low, high)) : undefined, ' %');
      shares[2].set('above', 0, percent((mu, sigma) => M.above(mu, sigma, high)), ' %');
      note('share-note', wrong[0] || (wrong[1] && !order) ? 'A value is a number, such as 0.5 or 3e-5.' : order ? 'The second value must be above the first.' : '');
    }

    function note(id, text) { const box = byId(id); box.textContent = text; box.hidden = !text; }

    function drawResults(dist) {
      const { stats, data, product } = dist.shown;
      for (const { key, name, power, made } of statistics) made.set(name, power, stats ? stats[key] : undefined);
      byId('results').classList.toggle('many-digits', page.digits() > 5);

      const { list, wrong } = page.percentiles();
      byId('percentiles').setAttribute('aria-invalid', String(!!wrong));
      note('percentile-note', wrong);
      percentileRow(list.map((p) => [`P${page.exact(p)}`, 1, stats ? M.percentile(stats.mu, stats.sigma, p) : undefined, '', p === 50]));
      drawShares(stats);

      byId('data-band').hidden = !(data && stats);
      if (data && stats) {
        dataRow([
          ['Values', 0, data.n], ...(data.below.length ? [['Below a limit', 0, data.below.length]] : []), ['Least', 1, data.least], ['Greatest', 1, data.greatest],
          ...(data.ks === undefined ? [] : [['KS distance', 0, data.ks]]), ...(data.ad ? [['Anderson–Darling', 0, data.ad.a2], ['its p-value', 0, data.ad.p]] : []),
        ]);
      }
      byId('product-band').hidden = !(product && stats);
      if (product && stats) {
        productRow(product.terms.map(({ letter, power, share }) => {
          const name = page.name(page.byLetter(letter));
          return [power === 1 ? name : `${name}, power ${M.format(power, 4)}`, 0, 100 * share, ' %'];
        }));
      }
    }

    /** The comparison, which one distribution is not. */
    function drawComparison() {
      byId('compare-sec').hidden = !page.several();
      if (!page.several()) return;
      const head = (dist) => {
        const { shown } = dist;
        const state = shown.error ? shown.error : !shown.stats ? 'Not given yet.' : dist.visible ? '' : 'Hidden in the chart.';
        return el('th', { scope: 'col', class: dist === page.active() ? 'is-active' : null, style: `--dist-colour:${page.colour(dist)}` },
          el('button', { type: 'button', class: 'compare-name', 'data-letter': dist.letter, 'aria-pressed': String(dist === page.active()) }, el('span', { class: 'dot' }), page.name(dist)),
          state && el('span', { class: shown.error ? 'compare-state is-error' : 'compare-state', text: state }));
      };
      const focused = document.activeElement && document.activeElement.closest && document.activeElement.closest('#compare-table .compare-name');
      const back = focused && focused.dataset.letter;
      P.renew(byId('compare-table'),
        el('thead', null, el('tr', null, el('td'), ...page.dists.map(head))),
        el('tbody', null, el('tr', { class: 'given' }, el('th', { scope: 'row', text: 'Given by' }), ...page.dists.map((dist) => el('td', { text: givenBy(dist) || '—' }))), ...rows(page.dists).map(({ name, power, percent, of }) => el('tr', null,
          el('th', { scope: 'row' }, name, page.unitOf(power) && el('span', { class: 'value-unit', text: ` ${page.unitOf(power)}` })),
          ...page.dists.map((dist) => { const v = of(dist); return el('td', { text: typeof v === 'number' && Number.isFinite(v) ? page.number(v) + (percent ? ' %' : '') : '—' }); })))),
      );
      /* a column before it can have come or gone */
      if (back) { const at = byId('compare-table').querySelector(`[data-letter="${back}"]`); if (at && at !== document.activeElement) at.focus({ preventScroll: true }); }
    }
    byId('compare-table').addEventListener('click', (event) => {
      const button = event.target.closest('.compare-name');
      if (button) page.select(button.dataset.letter);
    });

    /* ---- The selected distribution written for other programs --------------------------- */

    byId('program').append(...root.LognCode.list.map(({ id, name }) => el('option', { value: id, text: name })));
    byId('program').addEventListener('change', () => { drawCode(); page.keep(); });

    function codeLines() {
      return root.LognCode.lines(byId('program').value, page.active().shown.stats, { comma: settings.mark === ',' });
    }
    let written = [];   // the lines on show, each with its Copy button
    function drawCode() {
      const lines = codeLines(), { stats } = page.active().shown;
      byId('copy-code').disabled = !lines;
      byId('code-note').textContent = lines ? lines.note
        : !stats ? 'The lines are written once the distribution is given by two numbers.'
          : stats.sigma > 0 ? 'The numbers of this distribution are too large or too small for these programs.' : 'With no spread this is no lognormal in any of these programs.';
      written = lines ? [...lines.lines, { what: 'In words', code: root.LognCode.sentence(stats, page.number, page.unit()), words: true }] : [];
      P.renew(byId('code-lines'), ...written.map(({ what, code, words }, i) => el('div', { class: 'code-line' },
        el('span', { class: 'code-what', text: what }), el(words ? 'span' : 'code', { class: words ? 'code-words' : null, text: code }),
        el('button', { type: 'button', class: 'btn small', 'data-line': i, 'aria-label': `Copy: ${what}`, text: 'Copy' }))));
    }
    byId('code-lines').addEventListener('click', (event) => {
      const button = event.target.closest('[data-line]');
      if (button) P.copy(written[Number(button.dataset.line)].code, `“${written[Number(button.dataset.line)].what}” is`);
    });
    byId('copy-code').addEventListener('click', () => { const lines = codeLines(); if (lines) P.copy(lines.lines.map(({ code }) => code).join('\n'), 'The lines are'); });

    /** Everything here, from what the page holds now. */
    function draw() {
      const dist = page.active();
      drawHeading(dist);
      drawResults(dist);
      drawComparison();
      drawCode();
    }

    /** The fields as the settings have them: after a link, or a new start. */
    function fill() {
      for (const [id, key] of [['digits', 'digits'], ['unit', 'unit'], ['percentiles', 'percentiles'], ['share-a', 'a'], ['share-b', 'b']]) byId(id).value = settings[key];
    }

    return Object.freeze({ draw, fill, shareLimits });
  }

  root.lognResults = lognResults;
}(typeof self !== 'undefined' ? self : this));
