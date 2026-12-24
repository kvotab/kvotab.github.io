/* ==========================================================================
   SKB QC SUMMARY: the calculation cases

   Each case with the parameter files it reads, the input sets they are built
   as and the QC of the rows those use; then the input sets of link.toml and
   the data files of data.toml.
   ========================================================================== */
'use strict';
/* eslint-disable no-unused-vars */

const openCases = new Set();
/* The QC state of the parameters in these rows, counted as the overview counts it, among the rows that match. */
const flaggedIn = (params) => { const { bits } = checksOf(); return params.filter((e) => bits[e.p] & ATTENTION_BITS).length; };
function tallyText(members) {
  const ps = paramsOfRows(members).params;
  if (!ps.length) return '<span class="muted">no QC rows</span>';
  const flagged = flaggedIn(ps);
  return esc(approvedText(ps)) + (flagged ? ` · ${fmt(flagged)} needing attention` : '');
}
function tallyCell(members, show, from) {
  if (!loadedFiles.length) return '<span class="muted">workbooks not read</span>';
  const ps = paramsOfRows(members).params;
  if (!ps.length) return `<span class="muted">${members.size ? 'no row matches' : 'no QC rows'}</span>`;
  const flagged = flaggedIn(ps);
  return `<div class="tally">${segBar(statusCounts(ps), { label: approvedText(ps) })}<div>${esc(approvedText(ps))}</div>`
    + (flagged ? `<div>${fmt(flagged)} needing attention</div>` : '') + (from ? `<div class="muted">${esc(from)}</div>` : '')
    + (show != null ? `<button type="button" class="link-btn" data-show="${show}">Filter to this case</button>` : '') + '</div>';
}
const isTableValue = (v) => v != null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date);
/* What a case says about itself, as the table shows it: the top-level values
   as chips, and each section on a line of its own. */
const CASE_OWN = new Set(['info', 'repositories', 'radionuclides', 'parameter_files']);
function settingsCell(toml) {
  const M = cases.model, chips = [], lines = [];
  for (const [key, value] of Object.entries(toml)) {
    if (CASE_OWN.has(key)) continue;
    if (isTableValue(value)) {
      const inner = Object.entries(value).filter(([k]) => k !== 'parameter_files');
      lines.push(`<div class="section-line" title="${esc(inner.map(([k, v]) => `${k} = ${M.shortValue(v)}`).join('\n'))}"><b>${esc(key)}</b> ${esc(inner.map(([, v]) => M.shortValue(v)).join(' · '))}</div>`);
    } else chips.push(`<span class="chip">${esc(key)} ${esc(M.shortValue(value))}</span>`);
  }
  return chips.join('') + lines.join('') || '<span class="muted">—</span>';
}
function listLine(label, value) {
  const all = cases.model.asList(value).map(String), text = !all.length ? '—' : all.length === 1 ? all[0] : `${all.length}: ${all.slice(0, 3).join(', ')}${all.length > 3 ? ', …' : ''}`;
  return `<div title="${esc(all.join(', '))}"><span class="muted">${label}</span> ${esc(text)}</div>`;
}
const noSet = (file) => `link.toml has no set called ${setNameOf(file)}`;
function parameterFilesCell(c) {
  if (!c.inputs.files.length) return '<span class="chip warn">none</span>';
  return c.inputs.files.map((pf) => {
    const key = setKey(setNameOf(pf.file)), stale = exportFiles.some((e) => e.stale && setKey(e.set) === key);
    return `<div class="pf"><span class="mono">${pf.domain ? `[${esc(pf.domain)}] ` : ''}${esc(pf.file)}</span> `
      + (pf.set ? `<span class="set">→ ${esc(pf.set)}</span>${pf.errors.length ? ` <span class="chip bad" title="${esc(pf.errors.join('\n'))}">does not resolve</span>` : ''}`
        : `<span class="chip warn" title="${esc(noSet(pf.file))}">not built by link.toml</span>`) + (stale ? ' <span class="chip bad">export out of date</span>' : '') + '</div>';
  }).join('');
}
/* A data file's workbook was read, or it has raw data to stand in for it, or it lacks it. */
const lacksWorkbook = (d) => d.entry && !d.found && !d.raw;
function dataFilesCell(c) {
  if (!c.data.length) return '';
  const undefinedCount = c.data.filter((d) => !d.entry).length;
  let text = plural(c.data.length, 'data file');
  if (loadedFiles.length) {
    const read = c.data.filter((d) => d.found).length, rawOnly = c.data.filter((d) => d.entry && !d.found && d.raw).length, missing = c.data.filter(lacksWorkbook).length;
    text += `, ${plural(read, 'workbook')} read` + (rawOnly ? `, ${rawOnly} from raw data only` : '') + (missing ? `, <span class="lvl warning">${plural(missing, 'workbook')} not read</span>` : '');
  }
  return `<div class="input-data">${text}` + (undefinedCount ? ` <span class="chip bad">${undefinedCount} not in data.toml</span>` : '') + '</div>';
}
function workbookCell(d) {
  if (!d.entry) return '<span class="chip bad">not in data.toml</span>';
  if (d.found) return `<span class="mono">${esc(d.found)}</span>` + (d.others.length ? ` <span class="chip warn" title="${esc(d.others.join('\n'))}">${d.others.length} more found</span>` : '');
  if (!loadedFiles.length) return `<span class="mono muted">${esc(d.workbook)}</span>`;
  return d.raw ? '<span class="muted">none: raw data only</span>' : `<span class="mono">${esc(d.workbook)}</span> <span class="chip warn">not read</span>`;
}
/* A data file's raw data, with the QC of the delivery it is from where the register has it. */
function rawCell(d) {
  if (!d.raw) return '<span class="muted">—</span>';
  const found = model.deliveries?.bySource(d);
  return `<span class="mono">${esc(d.raw)}</span>${found?.at ? ` ${badge(rows[found.at[0]].label)}` : ''}`;
}
function caseRow(c, i) {
  const t = c.file.toml, members = caseMembers(c), source = caseSource(c), open = openCases.has(c.key);
  const from = source === 'export' ? 'traced from the exports' : source === 'toml' && members.size ? 'by data.toml, whole sheets' : '';
  return `<tr data-case="${i}"><td><button type="button" class="case-name" aria-expanded="${open}" data-i="${i}">${esc(c.name)}</button>${cases.configs.length > 1 && c.config.folder ? `<span class="case-folder">${esc(c.config.folder)}</span>` : ''}</td>`
    + `<td><div class="case-info" data-info="${i}"></div></td><td>${parameterFilesCell(c)}${dataFilesCell(c)}</td>`
    + `<td>${c.data.length || members.size ? tallyCell(members, members.size ? i : null, from) : '<span class="muted">—</span>'}</td><td>${listLine('Repositories', t.repositories)}${listLine('Nuclides', t.radionuclides)}</td><td><div class="case-set">${settingsCell(t)}</div></td></tr>${open ? caseDetail(c, i) : ''}`;
}
/* The whole of a case, opened under its row: what it says, where its
   parameter files come from, and its data files one by one. */
function caseDetail(c, i) {
  const t = c.file.toml, M = cases.model;
  const settingRows = Object.entries(t).filter(([k]) => k !== 'info').map(([k, v]) => (isTableValue(v)
    ? Object.entries(v).map(([kk, vv]) => `<tr><th scope="row">[${esc(k)}] ${esc(kk)}</th><td>${esc(M.shortValue(vv))}</td></tr>`).join('')
    : `<tr><th scope="row">${esc(k)}</th><td>${esc(M.shortValue(v))}</td></tr>`)).join('');
  const chains = c.inputs.files.map((pf) => {
    const head = `<span class="mono">${esc(pf.file)}</span>${pf.domain ? ` (for ${esc(pf.domain)})` : ''}`;
    if (!pf.set) return `<p>${head}: <span class="chip warn">${esc(noSet(pf.file))}</span></p>`;
    const steps = pf.steps.map((s) => `<li><b>${esc(s.set)}</b>: ${s.base ? `from ${s.baseList ? 'the list ' : ''}${esc(s.base)}` : `${plural(s.files.length, 'data file')} listed`}`
      + (s.skip.length ? `, without ${esc(s.skip.join(', '))}` : '') + (s.add.length ? `, with ${esc(s.add.join(', '))}` : '') + (s.groups.length ? `; only the groups ${esc(s.groups.join(', '))}` : '') + '</li>').join('');
    return `<p>${head} is the input set <b>${esc(pf.set)}</b>, of ${plural(pf.sources.length, 'data file')}:</p><ol class="steps">${steps}</ol>${pf.errors.length ? `<p class="lvl error">${esc(pf.errors.join('; '))}</p>` : ''}`;
  }).join('');
  const link = (name, j) => (j >= 0 ? `<button type="button" class="link-btn" data-goto="${j}">${esc(name)}</button>` : `${esc(name)} <span class="chip warn">not read</span>`);
  const refs = M.caseReferences(t).map((r) => `${r.domain ? `[${esc(r.domain)}] ` : ''}${esc(r.key)}: ${link(r.name, cases.list.findIndex((x) => x.config === c.config && x.name === r.name))}`).join(' · ');
  const users = cases.list.map((x, j) => [x, j]).filter(([x]) => x.config === c.config && x !== c && M.caseReferences(x.file.toml).some((r) => r.name === c.name)).map(([x, j]) => link(x.name, j)).join(', ');
  const data = c.data.map((d) => `<tr><td class="mono">${esc(d.source)}</td><td>${workbookCell(d)}</td><td>${d.sheets ? esc(d.sheets.join(', ')) : '<span class="muted">all</span>'}</td>`
    + `<td>${rawCell(d)}</td><td>${d.found ? tallyText(rowsOfKeys(d.keys)) : '<span class="muted">—</span>'}</td></tr>`).join('');
  return `<tr class="case-detail" data-detail="${i}"><td colspan="6"><div class="detail-grid"><div><h3>Description</h3><div class="case-info-full" data-full="${i}"></div>`
    + (refs ? `<h3>Takes results from</h3><p>${refs}</p>` : '') + (users ? `<h3>Its results are taken by</h3><p>${users}</p>` : '')
    + `</div><div><h3>Settings in ${esc(c.file.path)}</h3><table class="kv"><tbody>${settingRows}</tbody></table></div></div>`
    + `<h3>Input</h3>${chains || '<p class="muted">No parameter file.</p>'}`
    + (data ? `<div class="kv-wrap"><table class="kv"><thead><tr><th>Data file</th><th>Workbook</th><th>Sheets</th><th>Raw data</th><th>QC</th></tr></thead><tbody>${data}</tbody></table></div>` : '')
    + `<div class="detail-actions">${caseMembers(c).size ? `<button type="button" class="btn small" data-list-case="${esc(c.key)}">Show its parameters</button><button type="button" class="btn small" data-show="${i}">Filter to ${esc(c.name)}</button>` : ''}${cases.list.length > 1 ? `<button type="button" class="btn small" data-compare-case="${esc(c.key)}">Compare with another</button>` : ''}</div></td></tr>`;
}
function renderChecks() {
  const items = cases.checks.flatMap(([config, list]) => list.map((x) => ({ ...x, folder: config.folder })));
  const box = $('cases-checks'), count = (level) => items.filter((x) => x.level === level).length, open = box.querySelector('details')?.open;
  box.classList.toggle('attention', count('error') + count('warning') > 0);
  if (!items.length) { box.innerHTML = '<p class="muted">Nothing in the configuration to look at.</p>'; return; }
  const parts = [['error', 'error'], ['warning', 'warning'], ['info', 'note']].filter(([l]) => count(l)).map(([l, w]) => plural(count(l), w));
  box.innerHTML = `<details${open ? ' open' : ''}><summary>${plural(items.length, 'thing')} in the configuration to look at: ${parts.join(', ')}</summary><ul>`
    + items.map((x) => `<li><span class="lvl ${x.level}">${x.level === 'info' ? 'note' : x.level}</span> ${esc(x.text)}${x.cases.length ? ` <span class="muted">(${esc(x.cases.join(', '))})</span>` : ''}${cases.configs.length > 1 ? ` <span class="muted">[${esc(x.folder || 'files added on their own')}]</span>` : ''}</li>`).join('') + '</ul></details>';
}
function renderLinkSets() {
  const M = cases.model, out = [];
  for (const config of cases.configs) {
    if (!config.link || config.link.borrowed) continue;
    const users = new Map();
    for (const c of cases.list) if (c.config.link?.path === config.link.path) for (const pf of c.inputs.files) if (pf.set) { if (!users.has(pf.set)) users.set(pf.set, new Set()); users.get(pf.set).add(c.name); }
    for (const set of Object.keys(config.link.defs)) {
      const r = M.setSources(config.link.defs, set, config.link.lists), own = r.steps[r.steps.length - 1];
      const built = own && own.base ? `${esc(own.base)}${own.skip.length ? `, without ${esc(own.skip.join(', '))}` : ''}${own.add.length ? `, with ${esc(own.add.join(', '))}` : ''}` : `${own ? own.files.length : 0} listed`;
      const used = [...(users.get(set) || [])], exported = exportFiles.some((e) => setKey(e.set) === setKey(set));
      out.push(`<tr><td class="mono">${esc(set)}</td><td>${built}${r.errors.length ? ` <span class="chip bad" title="${esc(r.errors.join('\n'))}">does not resolve</span>` : ''}</td>`
        + `<td title="${esc(r.sources.join(', '))}">${r.sources.length}</td><td>${used.length ? esc(used.join(', ')) : '<span class="muted">no case</span>'}</td><td>${loadedFiles.length ? tallyText(setMembers(setKey(set))) + (exported ? ' <span class="muted">(export)</span>' : '') : '<span class="muted">—</span>'}</td></tr>`);
    }
  }
  $('link-sets-body').innerHTML = out.join('') || '<tr><td colspan="5" class="muted">No link.toml was read.</td></tr>';
}
function renderDataFiles() {
  const M = cases.model, out = [], own = new Set(['path', 'sheet_names', 'raw_path', 'file_name']);
  for (const config of cases.configs) {
    if (!config.data || config.data.borrowed) continue;
    const inSets = new Map();
    if (config.link) for (const set of Object.keys(config.link.defs)) for (const src of M.setSources(config.link.defs, set, config.link.lists).sources) {
      const name = M.dataName(src, config.data.defs); if (!inSets.has(name)) inSets.set(name, new Set()); inSets.get(name).add(set);
    }
    for (const name of Object.keys(config.data.defs)) {
      const d = cases.resolveSource(config, M.dataSource(config.data.defs, name)), sets = [...(inSets.get(name) || [])];
      const other = Object.entries(d.entry).filter(([k]) => !own.has(k)).map(([k, v]) => `${k} ${M.shortValue(v)}`);
      out.push(`<tr><td class="mono">${esc(name)}</td><td>${workbookCell(d)}</td><td>${d.sheets ? esc(d.sheets.join(', ')) : '<span class="muted">all</span>'}</td>`
        + `<td>${rawCell(d)}</td><td>${other.length ? esc(other.join(' · ')) : '<span class="muted">—</span>'}</td>`
        + `<td title="${esc(sets.join(', '))}">${sets.length ? esc(sets.length > 3 ? `${sets.slice(0, 3).join(', ')}, … (${sets.length})` : sets.join(', ')) : '<span class="muted">none</span>'}</td>`
        + `<td>${d.found ? tallyText(rowsOfKeys(d.keys)) : '<span class="muted">—</span>'}</td></tr>`);
    }
  }
  $('data-files-body').innerHTML = out.join('') || '<tr><td colspan="7" class="muted">No data.toml was read.</td></tr>';
}
function renderCases() {
  $('cases').hidden = !cases;
  if (!cases) return;
  const ownCount = (kind) => cases.configs.reduce((n, c) => n + (c[kind] && !c[kind].borrowed ? Object.keys(c[kind].defs).length : 0), 0);
  const where = cases.configs.length > 1 ? `, in ${cases.configs.length} folders` : cases.configs[0]?.folder ? ` — ${cases.configs[0].folder}` : '';
  $('cases-info').textContent = `${plural(cases.list.length, 'calculation case')}, ${plural(ownCount('link'), 'input set')}, ${plural(ownCount('data'), 'data file')}${where}`;
  renderChecks();
  const chosen = filters.case.size ? cases.list.filter((c) => filters.case.has(c.key)).length : 0, body = $('cases-body');
  redraw(body, cases.list.map((c, i) => caseRow(c, i)).join('') || '<tr><td colspan="6" class="muted">No calculation case was read; link.toml and data.toml alone are below.</td></tr>');
  if (chosen) for (const [i, c] of cases.list.entries()) body.querySelector(`tr[data-case="${i}"]`)?.classList.toggle('is-open', filters.case.has(c.key));
  /* A description may carry markup (<b>, <i>): it is shown through the site's
     sanitiser, which keeps such tags and drops everything that could run. */
  for (const el of body.querySelectorAll('[data-info], [data-full]')) el.append(kvotSanitizeHtml(String(cases.list[+(el.dataset.info ?? el.dataset.full)].file.toml.info ?? '')));
  renderLinkSets(); renderDataFiles();
}
function toggleCase(i, open) {
  const c = cases.list[i];
  if (!c) return;
  if (open ?? !openCases.has(c.key)) openCases.add(c.key); else openCases.delete(c.key);
  render();
}
/* A case's rows are those of its input sets: the case filter keeps them, and
   the rest of the page follows the filter as it always does. */
function showCaseRows(i) {
  showWith('files', { case: [cases.list[i].key] });
}
/* A case opens under its row; a case named in another opens where it is; its filter button filters to it. */
function wireCases() {
  $('cases').addEventListener('click', (e) => {
    const button = e.target.closest('button');
    if (!button || !cases) return;
    if (button.classList.contains('case-name')) toggleCase(+button.dataset.i);
    else if (button.dataset.goto != null) { toggleCase(+button.dataset.goto, true); $('cases-body').querySelector(`tr[data-case="${button.dataset.goto}"]`)?.scrollIntoView({ block: 'nearest' }); }
    else if (button.dataset.show != null) showCaseRows(+button.dataset.show);
  });
}
