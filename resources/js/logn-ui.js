/* ==========================================================================
   logn.html: THE PAGE

   The page holds several distributions at once. Each one owns a metric
   selection and the values typed into its panels; the chart draws them
   together and the comparison table lists them side by side.

   Only the selected distribution has panels on screen, so each one keeps its
   values in a store of its own: the panels write to it as they are typed in
   and are filled from it when they are drawn. Everything is computed from
   the stores, by resources/js/logn-model.js, never from the fields -- the
   distributions not on screen have no fields to read.
   ========================================================================== */
(function () {
  'use strict';

  const M = window.LognModel;
  const byId = (id) => document.getElementById(id);

  /* ---- Distributions ---------------------------------------------------- */

  /*
    The first colour is the site accent, so a page holding one distribution
    looks exactly as it did before there could be several. Colours and
    letters are handed out by first-free rather than by count, so removing B
    of A/B/C leaves C alone instead of renaming it.
  */
  const DIST_COLOURS = ['#f3b87b', '#6aa9d8', '#7fbf6a', '#d98fb0',
                        '#a99bd4', '#e0c65a', '#5fc2b4', '#c98a6a'];
  const DIST_LETTERS = 'ABCDEFGH';
  const DIST_LIMIT = DIST_COLOURS.length;

  const DISTRIBUTIONS = [];
  let activeDistId = null;

  /** A new distribution, with these metrics and a copy of these values. */
  function createDistribution(metrics, values) {
    const letter = [...DIST_LETTERS].find((candidate) => !DISTRIBUTIONS.some((dist) => dist.letter === candidate));
    const colour = DIST_COLOURS.find((candidate) => !DISTRIBUTIONS.some((dist) => dist.colour === candidate));
    return {
      id: 'dist-' + letter + '-' + Date.now().toString(36),
      letter, name: letter, colour,
      metrics: metrics.slice(),
      values: JSON.parse(JSON.stringify(values || {})),
      visible: true,
      /* `result` is what the values say now and `lastGood` the last time
         they said anything at all, which a newly chosen metric starts from;
         `data` is the data set and its fit. */
      result: null, lastGood: null, error: '', data: null,
    };
  }

  /** The distribution whose panels are on screen. */
  function activeDistribution() {
    return DISTRIBUTIONS.find((dist) => dist.id === activeDistId) || DISTRIBUTIONS[0];
  }

  function distById(id) {
    return DISTRIBUTIONS.find((dist) => dist.id === id) || null;
  }

  /** The name to show, falling back to the letter while the field is empty. */
  function distLabel(dist) {
    return (dist.name || '').trim() || dist.letter;
  }

  /*
    A stored value for one field, preferring the slot it is being restored
    into. The fallback across slots carries a value over when its metric
    moves from one panel to the other: deselecting μ of μ and σ puts σ in the
    first panel.
  */
  function storedField(dist, metric, slot, name) {
    for (const from of [slot, 1, 2]) {
      const store = dist.values[M.storeKey(metric, from)];
      const value = store && store[name];
      if (value !== undefined && value !== '') return value;
    }
    return undefined;
  }

  /** The values on screen, written to the store of the selected distribution. */
  function keepPanelValues() {
    const dist = activeDistribution();
    M.slotMetrics(dist.metrics).forEach((metric, index) => {
      if (!metric) return;
      const key = M.storeKey(metric, index + 1);
      const store = dist.values[key] || (dist.values[key] = {});
      for (const el of byId(`metric${index + 1}-content`).querySelectorAll('[data-field]')) {
        store[el.dataset.field] = el.value;
      }
    });
  }

  /* ---- The distribution tab bar ------------------------------------------ */

  function renderDistTabs() {
    const list = byId('dist-tabs');
    list.textContent = '';

    for (const dist of DISTRIBUTIONS) {
      const item = document.createElement('li');
      const tab = document.createElement('span');
      tab.className = 'dist-tab'
        + (dist.id === activeDistId ? ' selected' : '')
        + (dist.error ? ' invalid' : '')
        + (dist.visible ? '' : ' chart-hidden');
      tab.dataset.distId = dist.id;

      const swatch = document.createElement('button');
      swatch.type = 'button';
      swatch.className = 'dist-swatch';
      swatch.style.setProperty('--dist-colour', dist.colour);
      swatch.dataset.distId = dist.id;
      swatch.dataset.onClick = 'toggleDistributionVisible';

      /* The name is editable in place on the selected tab, and a button that
         selects the distribution on every other one. */
      let label;
      if (dist.id === activeDistId) {
        label = document.createElement('input');
        label.type = 'text';
        label.className = 'dist-name';
        label.value = dist.name;
        label.maxLength = 24;
        label.size = Math.max(3, dist.name.length);
        label.setAttribute('aria-label', 'Name of this distribution');
        label.dataset.distId = dist.id;
        label.dataset.onInput = 'renameDistribution';
      } else {
        label = document.createElement('button');
        label.type = 'button';
        label.className = 'dist-name';
        label.textContent = distLabel(dist);
        label.dataset.distId = dist.id;
        label.dataset.onClick = 'selectDistribution';
      }
      tab.append(swatch, label);

      if (DISTRIBUTIONS.length > 1) {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'dist-close';
        remove.textContent = '×';
        remove.dataset.distId = dist.id;
        remove.dataset.onClick = 'removeDistribution';
        tab.append(remove);
      }
      item.append(tab);
      list.append(item);
    }

    byId('dist-add').disabled = DISTRIBUTIONS.length >= DIST_LIMIT;
    refreshDistTabState();
  }

  /*
    Everything about a tab that changes while typing -- whether the
    distribution resolves, whether it is drawn -- without rebuilding the tab.
    Rebuilding would replace the name field under the cursor.
  */
  function refreshDistTabState() {
    for (const dist of DISTRIBUTIONS) {
      const tab = document.querySelector(`#dist-tabs .dist-tab[data-dist-id="${dist.id}"]`);
      if (!tab) continue;
      const name = distLabel(dist);
      tab.classList.toggle('invalid', !!dist.error);
      tab.classList.toggle('chart-hidden', !dist.visible);
      /* The dot and the × have no text, so they keep a name of their own;
         what the tab's parts do is in the (i) of the Distributions bar. */
      const swatch = tab.querySelector('.dist-swatch');
      const what = dist.visible ? `Hide ${name} in the chart` : `Show ${name} in the chart`;
      swatch.title = what;
      swatch.setAttribute('aria-label', what);
      swatch.setAttribute('aria-pressed', dist.visible ? 'true' : 'false');
      const remove = tab.querySelector('.dist-close');
      if (remove) {
        remove.title = `Remove ${name}`;
        remove.setAttribute('aria-label', `Remove distribution ${name}`);
      }
    }
  }

  /** Make another distribution the one whose panels are shown. */
  function activateDistribution(id) {
    const dist = distById(id);
    if (!dist || dist.id === activeDistId) return;
    activeDistId = dist.id;
    renderDistTabs();
    renderSelection();
    update();
  }

  /*
    A new distribution copies the selected one. Starting from the μ = 0,
    σ = 1 defaults instead would drop a curve on the chart that is nowhere
    near the one being worked on, and the shared x-axis would stretch to
    cover both.
  */
  function addDistribution() {
    if (DISTRIBUTIONS.length >= DIST_LIMIT) {
      showMetricInfo(`At most ${DIST_LIMIT} distributions can be compared at once.`);
      return;
    }
    const source = activeDistribution();
    const dist = createDistribution(source.metrics, source.values);
    DISTRIBUTIONS.push(dist);
    activeDistId = dist.id;
    renderDistTabs();
    renderSelection();
    update();
  }

  registerActions({
    selectDistribution: (event, element) => activateDistribution(element.dataset.distId),

    addDistribution: () => addDistribution(),

    removeDistribution: (event, element) => {
      if (DISTRIBUTIONS.length <= 1) return;
      const index = DISTRIBUTIONS.findIndex((dist) => dist.id === element.dataset.distId);
      if (index === -1) return;
      const wasActive = DISTRIBUTIONS[index].id === activeDistId;
      DISTRIBUTIONS.splice(index, 1);
      if (wasActive) activeDistId = DISTRIBUTIONS[Math.min(index, DISTRIBUTIONS.length - 1)].id;
      renderDistTabs();
      if (wasActive) renderSelection();
      update();
    },

    toggleDistributionVisible: (event, element) => {
      const dist = distById(element.dataset.distId);
      if (!dist) return;
      if (dist.visible && DISTRIBUTIONS.filter((other) => other.visible).length === 1) {
        showMetricInfo('At least one distribution has to stay visible in the chart.');
        return;
      }
      dist.visible = !dist.visible;
      refreshDistTabState();
      renderComparison();
      drawChart();
      KvotInfo.refresh();
    },

    /* Renaming redraws the labels but not the tabs: rebuilding them would
       replace the field being typed into. */
    renameDistribution: (event, element) => {
      const dist = distById(element.dataset.distId);
      if (!dist) return;
      dist.name = element.value;
      element.size = Math.max(3, element.value.length);
      refreshDistTabState();
      markActiveDistribution(dist);
      renderComparison();
      drawChart();
      KvotInfo.refresh();
    },

    downloadComparison: () => downloadComparisonCsv(),
  });

  /* ---- The metrics and their panels ------------------------------------------ */

  const PILLS = Array.from(document.querySelectorAll('#tabs-header a[data-id]'));
  const LABELS = Object.fromEntries(PILLS.map((a) => [a.dataset.id, a.textContent.trim()]));
  const label = (id) => LABELS[id] || id;

  /*
    Why a metric cannot be chosen now, or '' when it can. A greyed-out pill
    says it when clicked, under the pills; the (i) of the pills lists every
    such metric.
  */
  function unavailableReason(id) {
    const selection = activeDistribution().metrics;
    if (selection.includes(id)) return '';
    if (selection.length >= M.SLOT_COUNT) return 'Only two metrics can be selected. Deselect one first.';
    const conflict = selection.find((chosen) => !M.pairAllowed(chosen, id));
    if (!conflict) return '';
    return conflict === 'data' || id === 'data'
      ? 'A data set is fitted to a distribution of its own. Deselect what is selected first, or add a distribution for it.'
      : `"${label(id)}" cannot be combined with "${label(conflict)}".`;
  }

  function renderPills() {
    const selection = activeDistribution().metrics;
    for (const a of PILLS) {
      const selected = selection.includes(a.dataset.id);
      const disabled = !!unavailableReason(a.dataset.id);
      a.classList.toggle('selected', selected);
      a.classList.toggle('disabled', disabled);
      a.setAttribute('aria-selected', selected ? 'true' : 'false');
      if (disabled) a.setAttribute('aria-disabled', 'true');
      else a.removeAttribute('aria-disabled');
    }
  }

  /* The (i) in a panel's heading is about the metric the panel holds. */
  function setPanelInfo(panel, metric) {
    const current = panel.querySelector('h4 .metric-info');
    const key = metric ? `metric:${metric}` : '';
    if ((current.dataset.infoKey || '') === key && (!key || current.firstChild)) return;
    const next = key ? KvotInfo.slot(key) : document.createElement('span');
    next.classList.add('kvot-info-slot', 'metric-info');
    current.replaceWith(next);
  }

  /* A metric's fields, from its template, holding what the distribution has
     for them. */
  function panelFields(dist, slots, slot) {
    const metric = slots[slot - 1];
    const fields = byId(`tabs-${metric}`).cloneNode(true);
    fields.removeAttribute('id');
    fields.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
    fields.hidden = false;
    for (const el of fields.querySelectorAll('[data-field]')) {
      const stored = storedField(dist, metric, slot, el.dataset.field);
      if (stored !== undefined) el.value = stored;
      /* Where the distribution has nothing of its own, a metric that μ and σ
         rebuild starts from the distribution as it last stood. Only there: a
         stored value is what the user typed, and rewriting 50 as the 50 that
         comes back out of exp(ln(50)) is not an improvement. */
      else if (dist.lastGood && el.dataset.field in M.STAT_OF_FIELD) {
        el.value = dist.lastGood[M.STAT_OF_FIELD[el.dataset.field]];
      }
    }
    /* The second point of a percentile pair starts at the other end of the
       distribution, so the two points are not the same point. */
    if (metric === 'percentile' && slot === 2 && slots[0] === 'percentile') {
      const p = fields.querySelector('[data-field="p"]');
      if (p.value === '5') p.value = 95;
      const x = fields.querySelector('[data-field="x"]');
      if (x.value === '' || x.value === '1') x.value = 10;
    }
    return fields;
  }

  function renderPanels() {
    const dist = activeDistribution();
    const slots = M.slotMetrics(dist.metrics);

    /*
      A metric that has just left the selection would otherwise keep the
      value it held when it left, and that value goes stale as soon as the
      distribution moves. Those are exactly the values μ and σ can rebuild,
      so they are dropped. Data, percentile pairs and min/max are kept:
      nothing can reconstruct them, and losing a pasted data set to a
      mis-click would be worse than showing it again.
    */
    const live = new Set(slots.filter(Boolean));
    for (const key of Object.keys(dist.values)) {
      const metric = M.metricOfKey(key);
      if (M.REBUILDABLE.has(metric) && !live.has(metric)) delete dist.values[key];
    }

    /* min/max needs all three of its fields on one line, so it takes the
       whole row. The reset matters as much as the set: without it the panel
       stayed full width after moving on to another metric. */
    byId('metric1-panel').style.flex = slots[0] === 'minmax' ? '1 1 100%' : '';

    document.querySelectorAll('#metric-panels .metric-panel').forEach((panel, index) => {
      const metric = slots[index];
      const content = panel.querySelector('.metric-content');
      panel.style.display = metric ? '' : 'none';
      panel.querySelector('.metric-title').textContent = metric
        ? label(metric) : (index === 0 ? 'Primary metric' : 'Secondary metric');
      setPanelInfo(panel, metric);
      if (!metric) {
        content.textContent = 'No metric selected.';
        return;
      }
      const fields = panelFields(dist, slots, index + 1);
      content.replaceChildren(fields);
      KvotInfo.mount(fields);
      fields.classList.add('attach-anim');
      setTimeout(() => fields.classList.remove('attach-anim'), 300);
    });

    keepPanelValues();
  }

  /** The pills and the panels, for the selected distribution's metrics. */
  function renderSelection() {
    renderPills();
    renderPanels();
  }

  let metricInfoTimer = 0;
  function showMetricInfo(message) {
    const el = byId('metric-info');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(metricInfoTimer);
    metricInfoTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  for (const a of PILLS) {
    a.setAttribute('role', 'tab');
    a.setAttribute('tabindex', '0');
    a.setAttribute('aria-selected', 'false');
  }

  /* Space and Enter choose a pill; the arrows move between the pills that
     can be chosen. */
  const ARROW_STEP = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
  byId('tabs-header').addEventListener('keydown', (event) => {
    const a = event.target.closest('a[data-id]');
    if (!a) return;
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      a.click();
      return;
    }
    const step = ARROW_STEP[event.key];
    if (!step) return;
    const from = PILLS.indexOf(a);
    let i = from;
    do { i = (i + step + PILLS.length) % PILLS.length; } while (PILLS[i].classList.contains('disabled') && i !== from);
    PILLS[i].focus();
    event.preventDefault();
  });

  byId('tabs-header').addEventListener('click', (event) => {
    const a = event.target.closest('a[data-id]');
    if (!a) return;
    event.preventDefault();
    const id = a.dataset.id;
    const selection = activeDistribution().metrics;
    const at = selection.indexOf(id);
    if (at >= 0) {
      selection.splice(at, 1);
    } else {
      const why = unavailableReason(id);
      if (why) {
        a.classList.add('disabled-flash');
        setTimeout(() => a.classList.remove('disabled-flash'), 260);
        showMetricInfo(why);
        return;
      }
      selection.push(id);
    }
    renderSelection();
    update();
  });

  byId('metric-panels').addEventListener('input', (event) => {
    if (!event.target.closest('[data-field]')) return;
    keepPanelValues();
    update();
  });

  /* ---- Display and chart settings --------------------------------------------- */

  const digits = () => Number(byId('precisionSelect').value);

  /** The title of the x-axis: the unit, or its log10 in the log10(x) view. */
  function axisTitle() {
    const unit = byId('unitInput').value.trim();
    return byId('logViewToggle').checked ? (unit ? `log₁₀(${unit})` : 'log₁₀(x)') : (unit || 'x');
  }

  /*
    The chart's percentiles and the switches of the band and the reference
    line, which are checked together. What the chart draws is the last set
    that passed: one that does not is never drawn, whatever else changes
    meanwhile. To begin with that is the markup's.
  */
  function readChartLimits(initial) {
    const number = (id) => Number(initial ? byId(id).defaultValue : byId(id).value);
    const ticked = (id) => (initial ? byId(id).defaultChecked : byId(id).checked);
    return {
      min: number('chartMinPct'), max: number('chartMaxPct'),
      band: ticked('shadeBand'), from: number('shadeLower'), to: number('shadeUpper'),
      reference: ticked('referenceLine'), at: number('referencePct'),
    };
  }
  let chartLimits = readChartLimits(true);

  /** Check the chart's percentiles, say what is wrong, and take them if they pass. */
  function checkChartSettings() {
    const typed = readChartLimits(false);
    /* A percentile that only describes a switched-off part of the chart is
       greyed out, which says which number belongs to which switch. */
    byId('shadeLower').disabled = byId('shadeUpper').disabled = !typed.band;
    byId('referencePct').disabled = !typed.reference;

    const { min, max, from, to, at } = typed;
    const rangeOK = Number.isFinite(min) && Number.isFinite(max) && min > 0 && max < 100 && min < max;
    /* Nothing that is not being drawn can be wrong. */
    const shadeOK = !typed.band || (Number.isFinite(from) && Number.isFinite(to)
      && rangeOK && from >= min && to <= max && from < to);
    const referenceOK = !typed.reference || (Number.isFinite(at) && rangeOK && at >= min && at <= max);

    const flag = (ids, ok) => ids.forEach((id) => byId(id).setAttribute('aria-invalid', ok ? 'false' : 'true'));
    flag(['chartMinPct', 'chartMaxPct'], rangeOK);
    flag(['shadeLower', 'shadeUpper'], shadeOK);
    flag(['referencePct'], referenceOK);

    let message = '';
    if (!rangeOK) message = 'Chart percentiles must satisfy 0 < minimum < maximum < 100.';
    else if (!shadeOK) message = `The shaded band must remain within P${min} to P${max}, with its lower value below its upper value.`;
    else if (!referenceOK) message = `The reference-line percentile must be between P${min} and P${max}.`;
    const warning = byId('chartSettingsWarning');
    warning.textContent = message;
    warning.classList.toggle('show', !!message);

    if (message) return false;
    chartLimits = typed;
    return true;
  }

  /* The settings that cannot be wrong apply at once. A change to the chart's
     percentiles applies once they pass together; until then the (i)s follow
     what is typed. */
  for (const id of ['precisionSelect', 'unitInput', 'logViewToggle', 'curveMode', 'showRawData']) {
    byId(id).addEventListener(byId(id).type === 'text' ? 'input' : 'change', update);
  }
  for (const id of ['chartMinPct', 'chartMaxPct', 'shadeBand', 'shadeLower', 'shadeUpper', 'referenceLine', 'referencePct']) {
    byId(id).addEventListener(byId(id).type === 'checkbox' ? 'change' : 'input', () => {
      if (checkChartSettings()) update();
      else KvotInfo.refresh();
    });
  }

  /* ---- The selected distribution's results ---------------------------------- */

  const RESULT_FIELDS = [
    ['res-mu', 'mu'], ['res-sigma', 'sigma'], ['res-mean', 'mean'], ['res-median', 'median'],
    ['res-mode', 'mode'], ['res-sd', 'sd'], ['res-variance', 'variance'], ['res-gsd', 'gsd'],
    ['res-cv', 'cv'], ['res-ef', 'error_factor'], ['res-skew', 'skewness'],
    ['res-kurt', 'kurtosis'], ['res-entropy', 'entropy'],
    ['res-p5', 'p5'], ['res-p25', 'p25'], ['res-p50', 'p50'], ['res-p75', 'p75'], ['res-p95', 'p95'],
  ];

  /*
    Computed results shows one distribution at a time, so with several on
    the page it takes that one's colour down its left edge and names it in
    the heading -- the same colour as its curve, its tab and its column in
    the comparison. Only when there are several: one distribution is
    unambiguous.
  */
  function markActiveDistribution(dist) {
    const section = byId('computed-details');
    const chip = byId('computed-for');
    const several = DISTRIBUTIONS.length > 1;
    section.classList.toggle('has-active-dist', several);
    chip.hidden = !several;
    if (!several) return;
    section.style.setProperty('--active-dist-colour', dist.colour);
    chip.style.setProperty('--dist-colour', dist.colour);
    byId('computed-for-name').textContent = distLabel(dist);
  }

  function renderActiveResult(dist) {
    const errorEl = byId('result-error');
    const detailsEl = byId('result-details');
    const dataEl = byId('result-data-stats');

    if (!dist.result) {
      /* Clearing the four headline cards matters: they sit outside
         #result-details, so hiding that left the previous distribution's
         numbers on screen beside the message explaining this one. */
      for (const [id] of RESULT_FIELDS) byId(id).textContent = '—';
      dataEl.style.display = 'none';
      detailsEl.style.display = 'none';
      /* The messages are the model's own text, with <sup> in two of them. */
      errorEl.innerHTML = dist.error;
      errorEl.style.display = dist.error ? 'block' : 'none';
      return;
    }

    errorEl.style.display = 'none';
    const sig = digits();
    for (const [id, key] of RESULT_FIELDS) byId(id).textContent = M.format(dist.result[key], sig);
    if (dist.data) {
      dataEl.innerHTML = `<strong>Data</strong>: n&nbsp;=&nbsp;${dist.data.n}, method&nbsp;=&nbsp;${kvotEscapeHtml(dist.data.method)}`
        + ` &nbsp;&middot;&nbsp; <strong>KS</strong>&nbsp;=&nbsp;${dist.data.ks.toFixed(4)}`;
      dataEl.style.display = '';
    } else {
      dataEl.style.display = 'none';
    }
    detailsEl.style.display = 'block';
  }

  /* ---- Comparing the distributions ---------------------------------------------- */

  const COMPARE_ROWS = [
    ['μ', 'mu'], ['σ', 'sigma'], ['Mean', 'mean'], ['Median', 'median'], ['Mode', 'mode'],
    ['Std dev', 'sd'], ['GSD', 'gsd'], ['CV', 'cv'], ['Error factor', 'error_factor'],
    ['P5', 'p5'], ['P50', 'p50'], ['P95', 'p95'],
  ];

  /* The size of a distribution's data set, and the KS distance of its fit
     once there is one; undefined where there is none. */
  const dataN = (dist) => (dist.data ? dist.data.n : undefined);
  const dataKs = (dist) => (dist.data ? dist.data.ks : undefined);

  function renderComparison() {
    const section = byId('compare-details');
    const table = byId('compare-table');

    /* One distribution is not a comparison. */
    section.style.display = DISTRIBUTIONS.length > 1 ? '' : 'none';
    if (DISTRIBUTIONS.length <= 1) return;

    table.textContent = '';
    const head = table.createTHead().insertRow();
    head.insertCell().textContent = 'Statistic';
    for (const dist of DISTRIBUTIONS) {
      const cell = head.insertCell();
      const swatch = document.createElement('span');
      swatch.className = 'cmp-swatch';
      swatch.style.background = dist.colour;
      const name = document.createElement('span');
      /* textContent, not innerHTML: the name is whatever the user typed. */
      name.textContent = distLabel(dist);
      cell.append(swatch, name);
      cell.className = 'cmp-head' + (dist.id === activeDistId ? ' cmp-active' : '');
      cell.style.setProperty('--dist-colour', dist.colour);
    }

    const body = table.createTBody();
    const state = body.insertRow();
    state.className = 'cmp-state';
    state.insertCell().textContent = '';
    for (const dist of DISTRIBUTIONS) {
      const cell = state.insertCell();
      if (dist.error) { cell.textContent = dist.error.replace(/<[^>]*>/g, ''); cell.className = 'cmp-error'; }
      else if (!dist.result) { cell.textContent = 'incomplete'; cell.className = 'cmp-error'; }
      else if (!dist.visible) cell.textContent = 'hidden in chart';
    }

    const sig = digits();
    const row = (title, text) => {
      const tr = body.insertRow();
      tr.insertCell().textContent = title;
      for (const dist of DISTRIBUTIONS) tr.insertCell().textContent = text(dist);
    };
    for (const [title, key] of COMPARE_ROWS) row(title, (dist) => (dist.result ? M.format(dist.result[key], sig) : '—'));
    /* Only worth a row when at least one distribution was given data. */
    if (DISTRIBUTIONS.some((dist) => dist.data)) {
      row('Data n', (dist) => (dataN(dist) === undefined ? '—' : String(dataN(dist))));
      row('KS', (dist) => (dataKs(dist) === undefined ? '—' : dataKs(dist).toFixed(4)));
    }
  }

  /*
    The export carries full precision rather than what the display rounds to:
    the numbers are going somewhere else to be worked with, and the display
    precision is a reading aid.
  */
  function comparisonCsv() {
    const column = (text) => DISTRIBUTIONS.map((dist) => {
      const value = text(dist);
      return value === undefined ? '' : String(value);
    });
    const rows = [
      ['Statistic', ...DISTRIBUTIONS.map(distLabel)],
      ...COMPARE_ROWS.map(([title, key]) => [title, ...column((dist) => (dist.result ? dist.result[key] : undefined))]),
      ['Data n', ...column(dataN)],
      ['KS', ...column(dataKs)],
    ];
    return '\uFEFF' + rows.map((cells) => cells.map(kvotCsvCell).join(',')).join('\r\n');
  }

  function downloadComparisonCsv() {
    const url = URL.createObjectURL(new Blob([comparisonCsv()], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'lognormal-comparison.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    /* Not at once: the browser may not have read the file yet. */
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ---- Chart ---------------------------------------------------------------------- */

  /** The three channels of a hex colour. @returns {number[]} */
  function rgbOf(colour) {
    const hex = String(colour).replace('#', '');
    const value = parseInt(hex.length === 3 ? hex.replace(/./g, (c) => c + c) : hex, 16);
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  }

  /** '#f3b87b' at some opacity, for a fill under its own line. */
  function withAlpha(colour, alpha) {
    const [red, green, blue] = rgbOf(colour);
    return `rgba(${red},${green},${blue},${alpha})`;
  }

  /** Hue in degrees, for judging whether two colours will read as one. */
  function hueOf(colour) {
    const [red, green, blue] = rgbOf(colour).map((channel) => channel / 255);
    const high = Math.max(red, green, blue), low = Math.min(red, green, blue);
    const span = high - low;
    if (!span) return 0;
    let hue;
    if (high === red) hue = ((green - blue) / span) % 6;
    else if (high === green) hue = (blue - red) / span + 2;
    else hue = (red - green) / span + 4;
    hue *= 60;
    return hue < 0 ? hue + 360 : hue;
  }

  /** Degrees between two hues, the short way round. */
  function hueGap(first, second) {
    const gap = Math.abs(first - second) % 360;
    return gap > 180 ? 360 - gap : gap;
  }

  /*
    The CDF of a single distribution is drawn in a colour of its own, so the
    two curves and the two y-axes can be told apart. Blue is the first
    choice, which fails for the distribution that is itself blue and nearly
    fails for the teal one: the first candidate clearly distinct from the
    curve's own colour wins, and if none is, the furthest does.
  */
  const CDF_COLOURS = ['#6baed6', '#9a7bd0', '#c2603f'];
  const CDF_MIN_HUE_GAP = 40;

  function cdfColourFor(pdfColour) {
    const pdfHue = hueOf(pdfColour);
    let furthest = CDF_COLOURS[0], widest = -1;
    for (const candidate of CDF_COLOURS) {
      const gap = hueGap(pdfHue, hueOf(candidate));
      if (gap >= CDF_MIN_HUE_GAP) return candidate;
      if (gap > widest) { widest = gap; furthest = candidate; }
    }
    return furthest;
  }

  /* The chart's size, measured from its parent so that a stale Plotly width
     cannot skew it. */
  function chartSize(chartEl) {
    return [chartEl.parentElement.clientWidth || chartEl.clientWidth || 640, chartEl.clientHeight || 420];
  }
  /* The size the chart was last drawn at, or null while nothing is drawn. */
  let drawnSize = null;

  function drawChart() {
    const chartEl = byId('chart');
    /* A closed <details> has no dimensions, and Plotly would size to them. */
    if (!byId('chart-details').open) return;

    const drawn = DISTRIBUTIONS.filter((dist) => dist.visible && dist.result);
    if (!drawn.length) {
      if (drawnSize) { Plotly.purge(chartEl); drawnSize = null; }
      return;
    }

    const single = drawn.length === 1;
    const logView = byId('logViewToggle').checked;
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const themeBG = getComputedStyle(document.documentElement).getPropertyValue('--bg-primary').trim() || '#ffffff';
    const gridClr = isDark ? '#2c343d' : '#dbe0e6';
    const axisClr = isDark ? '#e4e8ec' : '#161b22';
    const nPts = 800;

    /*
      With one distribution the colours name the two curves, so the axis
      titles carry them. With several they name the distributions, and
      colouring the axis titles would claim one of them is the PDF axis.
    */
    const soloColour = single ? drawn[0].colour : null;
    const soloCdfColour = single ? cdfColourFor(soloColour) : null;

    const limits = chartLimits;
    const chartPMin = limits.min / 100, chartPMax = limits.max / 100;
    const shadePMin = limits.from / 100, shadePMax = limits.to / 100;
    const referenceP = limits.at / 100;
    const curves = byId('curveMode').value;
    const showPdf = curves !== 'cdf', showCdf = curves !== 'pdf';
    const showRaw = byId('showRawData').checked;

    /* Faint enough to see one distribution through another. One on its own
       keeps the weight it has always had. */
    const bandAlpha = single ? .55 : .20;
    const outerAlpha = single ? .12 : .05;

    const grid = M.linspace(chartPMin, chartPMax, nPts);
    const shadeLoIndex = Math.max(0, Math.min(nPts - 2, Math.round((shadePMin - chartPMin) / (chartPMax - chartPMin) * (nPts - 1))));
    const shadeHiIndex = Math.max(shadeLoIndex + 1, Math.min(nPts - 1, Math.round((shadePMax - chartPMin) / (chartPMax - chartPMin) * (nPts - 1))));

    const traces = [], cdfTraces = [];
    let axisMin = Infinity, axisMax = -Infinity;

    for (const dist of drawn) {
      const { mu, sigma } = dist.result;
      const sigmaPlot = sigma > 0 ? sigma : 1e-6;
      const colour = dist.colour, name = distLabel(dist), group = dist.id;
      const values = dist.data && dist.data.values;

      /* log10 x is normal with mean mu/ln 10 and sd sigma/ln 10. */
      const mu10 = mu / Math.LN10, sigma10 = sigmaPlot / Math.LN10;

      const x = grid.map((p) => (logView ? M.norminv(mu10, sigma10, p) : M.logninv(mu, sigmaPlot, p)));
      const y = x.map((v) => (logView ? M.normpdf(mu10, sigma10, v) : M.lognpdf(mu, sigmaPlot, v)));
      axisMin = Math.min(axisMin, x[0]);
      axisMax = Math.max(axisMax, x[nPts - 1]);

      /* One legend entry per distribution, carried by its first curve and
         shared by the rest, so clicking it hides that distribution whole. */
      let legendTaken = false;
      const claimLegend = () => {
        if (single || legendTaken) return false;
        legendTaken = true;
        return true;
      };

      if (showPdf && showRaw && values) {
        traces.push({
          x: logView ? values.map((v) => Math.log10(v)) : values,
          type: 'histogram', histnorm: 'probability density',
          opacity: single ? (logView ? .45 : .4) : .28,
          marker: { color: single ? (logView ? 'rgba(96,96,96,.25)' : 'rgba(96,96,96,.22)') : colour },
          nbinsx: Math.min(50, Math.max(5, Math.round(Math.sqrt(dist.data.n)))),
          hovertemplate: (logView ? '%{x:.4f}: %{y:.4f}' : '%{x}: %{y:.4f}')
            + `<extra>${single ? (logView ? 'log₁₀(data)' : 'data') : name + ' data'}</extra>`,
          name: single ? (logView ? 'Empirical (log₁₀)' : 'Empirical') : `${name} data`,
          legendgroup: group, showlegend: false,
        });
      }

      if (showPdf) {
        /* A fill under an area is not something to hover; the value at a
           point is. With several distributions the hover is the only way to
           tell which curve is under the pointer, so it is kept there. */
        const shape = {
          type: 'scatter', fill: 'tozeroy', legendgroup: group,
          ...(single ? { hoverinfo: 'skip' }
                     : { hovertemplate: `%{x}: %{y:.4g}<extra>${name}</extra>` }),
        };
        if (limits.band) {
          traces.push({ ...shape, x: x.slice(0, shadeLoIndex + 1), y: y.slice(0, shadeLoIndex + 1),
            fillcolor: withAlpha(colour, outerAlpha), line: { color: colour, width: 1 },
            name: single ? 'Outer PDF' : name, showlegend: claimLegend() });
          traces.push({ ...shape, x: x.slice(shadeLoIndex, shadeHiIndex + 1), y: y.slice(shadeLoIndex, shadeHiIndex + 1),
            fillcolor: withAlpha(colour, bandAlpha), line: { color: colour, width: 2 },
            name: single ? 'Shaded PDF' : name, showlegend: claimLegend() });
          traces.push({ ...shape, x: x.slice(shadeHiIndex), y: y.slice(shadeHiIndex),
            fillcolor: withAlpha(colour, outerAlpha), line: { color: colour, width: 1 },
            name: single ? 'Outer PDF' : name, showlegend: claimLegend() });
        } else {
          traces.push({ ...shape, x, y, mode: 'lines',
            fillcolor: withAlpha(colour, outerAlpha), line: { color: colour, width: 2 },
            name: single ? 'PDF' : name, showlegend: claimLegend() });
        }
      }

      if (showPdf && limits.reference) {
        const refX = logView ? M.norminv(mu10, sigma10, referenceP) : M.logninv(mu, sigmaPlot, referenceP);
        const refY = logView ? M.normpdf(mu10, sigma10, refX) : M.lognpdf(mu, sigmaPlot, refX);
        const refName = `P${M.format(limits.at, 5)}`;
        traces.push({
          x: [refX, refX], y: [0, refY], mode: 'lines',
          line: { color: colour, dash: 'dash', width: 1.5 },
          hovertext: refName, name: single ? refName : `${name} ${refName}`,
          legendgroup: group, showlegend: false,
        });
      }

      if (showCdf) {
        cdfTraces.push({
          x, y: grid.slice(), mode: 'lines',
          line: single ? (logView ? { color: soloCdfColour } : { color: soloCdfColour, width: 1.5 })
                       : { color: colour, width: 1.5, dash: 'dot' },
          name: single ? 'CDF (theoretical)' : `${name} CDF`,
          yaxis: 'y2', legendgroup: group, showlegend: claimLegend(),
        });
        if (showRaw && values) {
          const sorted = (logView ? values.map((v) => Math.log10(v)) : values.slice()).sort((a, b) => a - b);
          cdfTraces.push({
            x: sorted, y: sorted.map((_, index) => (index + 1) / sorted.length), mode: 'lines',
            line: single ? (logView ? { color: 'rgba(96,96,96,.7)', shape: 'hv' }
                                   : { color: 'rgba(96,96,96,.65)', shape: 'hv', width: 1.5 })
                         : { color: colour, shape: 'hv', width: 1.5 },
            name: single ? 'CDF (empirical)' : `${name} CDF (data)`,
            yaxis: 'y2', legendgroup: group, showlegend: false,
          });
        }
      }
    }

    const [cw, ch] = chartSize(chartEl);
    const lM = cw < 480 ? 42 : 56, rM = 68, bM = cw < 480 ? 50 : 42, tM = 16;
    const axisStyle = { gridcolor: gridClr, zerolinecolor: gridClr, linecolor: gridClr, color: axisClr };

    Plotly.react(chartEl, traces.concat(cdfTraces), {
      width: cw, height: ch, showlegend: !single, barmode: 'overlay',
      legend: { x: 1, y: 1, xanchor: 'right', yanchor: 'top', bgcolor: themeBG,
                bordercolor: gridClr, borderwidth: 1, font: { size: 11, color: axisClr } },
      xaxis: { type: 'lin', range: [axisMin, axisMax], automargin: true,
               title: { text: axisTitle(), standoff: 6 }, ...axisStyle },
      yaxis: { automargin: true, rangemode: 'tozero',
               title: { text: 'PDF', standoff: 6, font: { color: single ? soloColour : axisClr } }, ...axisStyle },
      yaxis2: { overlaying: 'y', side: 'right', range: [0, 1], automargin: true, rangemode: 'tozero',
                title: { text: 'CDF', standoff: 14, font: { color: single ? soloCdfColour : axisClr } }, ...axisStyle },
      margin: { t: tM, r: rM, b: bM, l: lM, autoexpand: false },
      paper_bgcolor: themeBG, plot_bgcolor: themeBG,
      shapes: [{ type: 'rect', xref: 'paper', yref: 'paper', x0: 0, y0: 0, x1: 1, y1: 1,
                 line: { color: gridClr, width: 1 }, fillcolor: 'rgba(0,0,0,0)' }],
    }, {
      modeBarButtonsToAdd: [{
        name: 'Toggle log10(x) view', title: 'Toggle normal / log₁₀-x view',
        icon: { width: 448, height: 512, path: 'M246.6 41.4c-12.5-12.5-32.8-12.5-45.3 0l-160 160c-12.5 12.5-12.5 32.8 0 45.3s32.8 12.5 45.3 0L224 109.3 361.4 246.6c12.5 12.5 32.8 12.5 45.3 0s12.5-32.8 0-45.3l-160-160zm160 352l-160-160c-12.5-12.5-32.8-12.5-45.3 0l-160 160c-12.5 12.5-12.5 32.8 0 45.3s32.8 12.5 45.3 0L224 301.3 361.4 438.6c12.5 12.5 32.8 12.5 45.3 0s12.5-32.8 0-45.3z' },
        click: () => { const box = byId('logViewToggle'); box.checked = !box.checked; update(); },
      }],
      responsive: false,
    });
    drawnSize = [cw, ch];
  }

  /* The chart is drawn only while its section is open, and again when it is
     opened. */
  byId('chart-details').addEventListener('toggle', () => { if (byId('chart-details').open) drawChart(); });
  document.documentElement.addEventListener('kvot-theme-change', () => drawChart());

  /*
    Plotly is given the chart's size, so it does not follow its box: the
    chart is drawn again when the box changes size -- a narrower window, the
    full window, a phone turned. In the next frame, since drawing inside the
    observer's callback would be a change it has to report again.
  */
  let resizeFrame = 0;
  new ResizeObserver(() => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => {
      if (!drawnSize) return;
      const [width, height] = chartSize(byId('chart'));
      if (width !== drawnSize[0] || height !== drawnSize[1]) drawChart();
    });
  }).observe(byId('chart'));

  /* ---- The run ------------------------------------------------------------------- */

  /** Resolve every distribution and show what they come to. */
  function update() {
    const sig = digits();
    for (const dist of DISTRIBUTIONS) {
      const outcome = M.resolve(dist.metrics, dist.values, sig);
      dist.result = outcome.stats || null;
      dist.error = outcome.error || '';
      dist.data = outcome.data || null;
      /* A half-filled form is not a reason to forget what the distribution
         was; one that no lognormal fits is. */
      if (outcome.stats) dist.lastGood = outcome.stats;
      else if (outcome.error) dist.lastGood = null;
    }
    const active = activeDistribution();
    refreshDistTabState();
    markActiveDistribution(active);
    renderActiveResult(active);
    renderComparison();
    drawChart();
    /* An open (i) that marks a current choice or value follows it. */
    KvotInfo.refresh();
  }

  /* ---- Start ----------------------------------------------------------------------- */

  /* The first distribution, which the (i)s read as soon as they are set up. */
  DISTRIBUTIONS.push(createDistribution(['mu', 'sigma']));
  activeDistId = DISTRIBUTIONS[0].id;

  /*
    The text of the (i) panels is in resources/js/logn-info.js; this is what
    it reads. Set up before the panels are drawn, because the panels' own (i)s
    need the topics.
  */
  KvotInfo.setup({
    topics: lognInfoTopics({
      limit: DIST_LIMIT,
      distributions: () => DISTRIBUTIONS.map((dist) => ({
        name: distLabel(dist), visible: dist.visible, active: dist.id === activeDistId, result: dist.result,
      })),
      selection: () => activeDistribution().metrics.slice(),
      slots: () => M.slotMetrics(activeDistribution().metrics),
      ids: () => PILLS.map((a) => a.dataset.id),
      label,
      pairAllowed: M.pairAllowed,
      fitMethod: () => storedField(activeDistribution(), 'data', 1, 'data_method') || 'MLE',
      result: () => activeDistribution().result,
      fmt: M.format,
      axisTitle,
    }),
    /* "Read more" goes to the equations, which start folded; the page has no
       Help of its own. */
    morePrefix: 'Read more: ',
    onMore: () => { byId('equations-details').open = true; },
  });

  checkChartSettings();
  renderDistTabs();
  renderSelection();
  update();
}());
