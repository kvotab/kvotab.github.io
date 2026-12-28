#!/usr/bin/env node
/* ==========================================================================
   THE HELP HELD AGAINST THE PAGE (rtm.html's article, rtm/js/rtm-help-tables.js)

   What the Help says is only worth reading while it is so. With no browser,
   the Help's text read off rtm.html:

     every link in it goes to a section it has, and no section is named with
       "below" or "above" and no link;
     what an (i) panel calls the section it leads to is what the section is
       called;
     every button, choice, tab and line of the page that it or an (i) panel
       names is on the page by that name;
     every setting the model reads has its row, its unit and what it is when
       left out; every section of a model text is in the table of them;
     every whole model text it offers compiles and runs to its end, and what
       the lessons say comes out of them does;
     every water it has the reader give PHREEQC is given it, and what the
       page makes of it is what the Help says;
     no test, no file of the repository and no other program's work is named
       where a reader looks for what to do;
     and the addresses that links to the page have used are there.

       node rtm/tests/test-help.js [--verbose]

   Exit status is 0 when every check passes.
   ========================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const at = (...p) => path.join(root, ...p);
const T = require(at('rtm', 'js', 'rtm-help-tables.js'));
require(at('resources', 'js', 'ode-core.js'));
require(at('facsimile', 'js', 'facsimile-model.js'));
const ODE = require(at('resources', 'js', 'facsimile-solver.js'));
const RtmModel = require(at('rtm', 'js', 'rtm-model.js'));
const RtmWords = require(at('rtm', 'js', 'rtm-words.js'));
const RtmChecks = require(at('rtm', 'js', 'rtm-checks.js'));
const RtmProblems = require(at('rtm', 'js', 'rtm-problems.js'));

const verbose = process.argv.includes('--verbose');
let checks = 0;
const failures = [];
function check(label, ok, detail) {
  checks += 1;
  const good = ok === true;
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${detail && (verbose || !good) ? `: ${detail}` : ''}`);
  if (!good) failures.push(label);
}

const page = fs.readFileSync(at('rtm.html'), 'utf8');
const from = page.indexOf('>', page.indexOf('<article class="rtm-help-text"')) + 1;
const help = page.slice(from, page.indexOf('</article>', from)).replace(/<!--[\s\S]*?-->/g, '');
const ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: ' ', times: '×', minus: '−', middot: '·', rarr: '→', larr: '←', ndash: '–', mdash: '—', hellip: '…', deg: '°' };
const read = (s) => s.replace(/<[^>]+>/g, '').replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (all, e) => (e[0] === '#'
  ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e] === undefined ? all : ENT[e]));
const line = (s) => read(s).replace(/\s+/g, ' ').trim();
const heads = [...help.matchAll(/<h([234])[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/h\1>/g)].map((m) => ({ level: Number(m[1]), id: m[2], name: line(m[3]), at: m.index }));
const nameOf = new Map(heads.map((h) => [h.id, h.name]));
const sectionAt = (i) => { let cur = ''; for (const h of heads) { if (h.at > i) break; cur = h.name; } return cur; };

/* ======================================================================
   1. From one section to another
   ====================================================================== */
console.log('\n--- links ---');
{
  const links = [...help.matchAll(/<a [^>]*href="#([^"]*)"[^>]*>/g)];
  const astray = links.filter((m) => !nameOf.has(m[1]));
  check('every link in the Help goes to a section it has', links.length > 100 && astray.length === 0,
    astray.map((m) => `#${m[1]} in ${sectionAt(m.index)}`).join(', ') || `${links.length} links`);
  // "see <em>Minerals</em> below": a section named, and not to be pressed.
  const names = new Set(heads.map((h) => h.name));
  const dead = [...help.matchAll(/<em>([^<]+)<\/em>,?\s+(below|above)\b/g)].concat([...help.matchAll(/\b[Ss]ee\s+<em>([^<]+)<\/em>/g)])
    .filter((m) => names.has(line(m[1])));
  check('no section is spoken of as below or above, or to be seen, without being a link', dead.length === 0,
    dead.map((m) => `${line(m[1])} in ${sectionAt(m.index)}`).join(', '));
  const topics = fs.readFileSync(at('rtm', 'js', 'rtm-ui-topics.js'), 'utf8');
  const wrong = [...topics.matchAll(/more\('((?:[^'\\]|\\.)*)',\s*'([^']+)'\)/g)].map((m) => [m[1].replace(/\\'/g, "'"), m[2]])
    .filter(([label, id]) => nameOf.get(id) !== label);
  check('what an (i) panel calls the section it leads to is what the section is called', wrong.length === 0,
    [...new Set(wrong.map(([label, id]) => `${label} is ${nameOf.get(id) || 'no section'} (${id})`))].join('; '));
  // Addresses in use: in links people have, in the page's own files, in the line under the text.
  const words = JSON.stringify(RtmWords.HELP || []) + fs.readFileSync(at('rtm', 'js', 'rtm-words.js'), 'utf8');
  const lost = [...new Set([...words.matchAll(/'(help-[a-z-]+)'/g)].map((m) => m[1]))].filter((id) => !nameOf.has(id));
  check('every section the line under the text leads to is there', lost.length === 0, lost.join(', '));
  const OLD = ['top', 'reading', 'keys', 'page-and-phreeqc', 'model-text', 'cursor', 'find', 'rename', 'your-models', 'link', 'settings', 'species-section', 'reactions-section', 'phases',
    'sit-section', 'pitzer-section', 'llnl-section', 'volumes-section', 'conductance-section', 'gas-pairs-section', 'solid-solutions-section', 'output-section', 'data-section', 'time-unit',
    'ends', 'matrix', 'release', 'expressions', 'initial-section', 'inflow-section', 'parameters-section', 'table-section', 'a-surface', 'equilibrium-section', 'activity', 'sit', 'pitzer',
    'llnl', 'pressure', 'minerals', 'exchange', 'surface', 'redox', 'gas', 'evaporation', 'solid-solutions', 'temperature', 'skbrtm', 'solves', 'nernst-planck', 'charts', 'zoom',
    'composition', 'diagrams', 'tune', 'sweeps', 'fit', 'uncertainty', 'beside', 'export', 'phreeqc', 'phreeqc-water', 'phreeqc-run', 'phreeqc-inverse', 'phreeqc-transport', 'phreeqc-path',
    'phreeqc-batch', 'phreeqc-sf', 'phreeqc-mix', 'phreeqc-db', 'jacobian', 'solver', 'examples', 'builtin'];
  check('the addresses that links to the Help have used are all there', OLD.every((x) => nameOf.has(`help-${x}`)), OLD.filter((x) => !nameOf.has(`help-${x}`)).join(', '));
}

/* ======================================================================
   What things are called
   ====================================================================== */
console.log('\n--- names ---');
{
  // The page without its Help, a space where one thing on it ends and the next begins; and the texts of its scripts, but
  // for the (i) panels, which name things themselves.
  const rest = page.slice(0, from) + page.slice(page.indexOf('</article>', from));
  const shown = `${line(rest.replace(/<!--[\s\S]*?-->/g, '').replace(/<(option|button|label|summary|h[1-6]|span|th|td|p|div)\b/g, ' $&'))} ${
    [...rest.matchAll(/(?:aria-label|data-hint|placeholder)="([^"]*)"/g)].map((m) => read(m[1])).join(' ')}`;
  const js = (names) => names.map((f) => fs.readFileSync(at('rtm', 'js', f), 'utf8')).join('\n').replace(/\\'/g, "'");
  const files = fs.readdirSync(at('rtm', 'js')).filter((f) => f.endsWith('.js'));
  const said = js(files.filter((f) => f !== 'rtm-ui-topics.js'));
  // What is put together as it is said is asked of what says it.
  const faults = (text) => RtmProblems.findAll(text, RtmModel.compile, { now: () => 0 }).faults.map((f) => f.said).join(' ');
  const made = [faults('<SPECIES>\nA 1\nB 0\n\nA => B, k = 1\n'), faults('<SPECIES>\nA 1\nB 0\nC 0\n\n<REACTIONS>\nA => B, k = 1 B => C, k = 2\n')].join(' ');
  const has = (name) => [shown, said, made, heads.map((h) => h.name).join(' | ')].some((s) => s.includes(name));
  // With something of the model's in it: a button that says where it goes back to, a number, an end and a choice as they are listed, so much memory. And the title of a manual.
  const OTHER = [/^each constant, by how much it moves it$/, /^Back to …$/, /^k of \S+ =>$/, /^flux through the left end$/, /^would take some \d+ GB of memory$/, /^Description of input and examples for PHREEQC/];
  const strange = [...new Set([...help.matchAll(/<em>([\s\S]*?)<\/em>/g)].filter((m) => /\p{L}{3}/u.test(line(m[1])) && !has(line(m[1])) && !OTHER.some((x) => x.test(line(m[1]))))
    .map((m) => `“${line(m[1])}” in ${sectionAt(m.index)}`))];
  check('every button, choice, tab and line of the page that the Help names is on the page by that name', strange.length === 0, strange.join('; '));
  const bold = [...new Set([...js(['rtm-ui-topics.js']).matchAll(/\*\*([^*\n]+)\*\*/g)].map((m) => m[1]))];
  // Such as "Fit, Show: …", a choice with the way to it, and what begins a sentence there and is small on the page.
  const small = (s) => s.charAt(0).toLowerCase() + s.slice(1);
  const odd = bold.filter((name) => /\p{L}{3}/u.test(name) && !has(name) && !has(name.charAt(0).toUpperCase() + name.slice(1)) && !has(small(name))
    && !name.split(/, (?=\p{Lu})|: /u).every(has) && !OTHER.some((x) => x.test(name)) && name !== 'A thin line');
  check(`  and every one that an (i) panel names (${bold.length})`, bold.length > 150 && odd.length === 0, odd.join('; '));
}

/* ======================================================================
   2. The settings and the sections of a text
   ====================================================================== */
console.log('\n--- settings ---');
{
  const rows = [...help.matchAll(/<tr data-setting="([^"]*)"><td><code>([^<]*)<\/code><\/td><td>([\s\S]*?)<\/td><\/tr>/g)];
  const all = Object.keys(RtmModel.SETTINGS);
  const has = rows.map((m) => m[1]);
  check('every setting the model reads has one row in the Help, by its own name, and says something of it',
    all.every((x) => has.filter((y) => y === x).length === 1) && has.every((x) => all.includes(x)) && rows.every((m) => m[1] === m[2] && line(m[3]).length > 12),
    `missing: ${all.filter((x) => !has.includes(x)).join(', ') || 'none'}; not a setting: ${has.filter((x) => !all.includes(x)).join(', ') || 'none'}`);
  const NUMBER = new Set(['int', 'number', 'time', 'temperature']);
  const noUnit = all.filter((x) => NUMBER.has(RtmModel.SETTINGS[x].kind) && T.UNITS[x] === undefined);
  check('each that is a number has its unit, or is said to have none', noUnit.length === 0, noUnit.join(', '));
  const bare = all.filter((x) => RtmModel.SETTINGS[x].def === '' && !T.settingFacts(x, RtmModel.SETTINGS).def);
  check('and each says what it is when it is left out', bare.length === 0, bare.join(', '));
  check('no unit and no word for "left out" is kept of a setting there is not', Object.keys(T.UNITS).concat(Object.keys(T.WITHOUT)).every((x) => all.includes(x)),
    Object.keys(T.UNITS).concat(Object.keys(T.WITHOUT)).filter((x) => !all.includes(x)).join(', '));
  const f = (x) => { const g = T.settingFacts(x, RtmModel.SETTINGS); return `${g.unit}|${g.def}`; };
  // What the page solves with where neither the panel nor the text says anything: read out of the page's own script.
  const own = /const SOLVER_DEFAULTS = Object\.freeze\(\{ \.\.\.SOLVER_UNSET, method: '([^']*)', rtol: '([^']*)', atol: '([^']*)' \}\)/.exec(fs.readFileSync(at('rtm', 'js', 'rtm-ui-core.js'), 'utf8'));
  check('the method and the two tolerances are said to be, when left out, what the page takes', Boolean(own) && ['METHOD', 'RTOL', 'ATOL'].every((x, i) => T.settingFacts(x, RtmModel.SETTINGS).def === own[i + 1]),
    `${own && own.slice(1).join(', ')}; ${['METHOD', 'RTOL', 'ATOL'].map((x) => T.settingFacts(x, RtmModel.SETTINGS).def).join(', ')}`);
  check('as the row says them: VELOCITY, MODE, CELLS, GRID_RATIO, MAX_STEP',
    [f('VELOCITY'), f('MODE'), f('CELLS'), f('GRID_RATIO'), f('MAX_STEP')].join(' ; ') === 'm per time unit|0 ; |batch ; cells|20 ; times|1000 ; time unit|the solver’s choice',
    [f('VELOCITY'), f('MODE'), f('CELLS'), f('GRID_RATIO'), f('MAX_STEP')].join(' ; '));
  // Every value a setting takes by name is said in its row.
  const unsaid = [];
  for (const m of rows) {
    const s = RtmModel.SETTINGS[m[1]];
    if (!s) continue;
    const text = line(m[3]).toLowerCase();
    const names = [...(s.of || []), ...Object.keys(s.words || {})];
    if (['LEFT', 'RIGHT', 'TIME_UNIT', 'CONC_UNIT', 'ACTIVITY'].includes(m[1])) continue;
    for (const v of names) if (!text.includes(v)) unsaid.push(`${m[1]} = ${v}`);
  }
  check('every value a setting takes by name is in its row', unsaid.length === 0, unsaid.join(', '));
  const table = help.slice(help.indexOf('id="help-model-text"'), help.indexOf('</table>', help.indexOf('id="help-model-text"')));
  const missing = [...RtmModel.SECTIONS, 'TABLE name'].filter((x) => !table.includes(`&lt;${x}&gt;`));
  check('every section a text may have is in the table of them', missing.length === 0, missing.join(', '));
}

/* ======================================================================
   3. The texts to put in the page
   ====================================================================== */
console.log('\n--- texts to try ---');
/*
  At the tolerances of the page itself: what the Help says is what a reader
  sees who presses Run. Tighter ones have a column that something is washed
  out of take tens of thousands of steps, for digits that no text gives.
*/
const run = (m, tend = m.settings.TEND) => ODE.runModel(m, { solver: 'ndf', rtol: 1e-6, atol: 1e-20, tend, stagnationTol: 0.5, nonNegative: true });
// Moles of carbon dioxide over a kilogram of water, in a litre, that come to 33 atm once the water has its share.
const CO2_MOL = 2.58;
const texts = new Map([...help.matchAll(/<pre data-try="([^"]*)">([\s\S]*?)<\/pre>/g)].map((m) => [read(m[1]), read(m[2])]));
const models = new Map();
{
  const bad = [];
  for (const [name, text] of texts) {
    try {
      const m = RtmModel.compile(text);
      const r = run(m);
      const end = r.t[r.t.length - 1];
      if (Math.abs(end - m.settings.TEND) > 1e-9 * m.settings.TEND) bad.push(`${name}: came to ${end} of ${m.settings.TEND}`);
      models.set(name, { m, r, last: r.y[r.y.length - 1] });
    } catch (e) { bad.push(`${name}: ${e.message}`); }
  }
  check(`every whole text the Help offers compiles and runs to its end (${texts.size})`, texts.size >= 3 && bad.length === 0, bad.join('; '));
}
/** A species' number in a model's state, in its last cell; one that is held is stored as its logarithm. */
const value = ({ m, last }, name, held = false, cell = null) => {
  const n = m.speciesNames.length;
  const cells = Math.floor(last.length / n);
  const v = last[(cell === null ? cells - 1 : cell) * n + m.speciesNames.indexOf(name)];
  return held ? Math.exp(v) : v;
};
const near = (a, b, rel) => Math.abs(a - b) <= rel * Math.abs(b);
{
  const abc = models.get('A turns into B, and B into C');
  if (abc) {
    const top = abc.r.y.reduce((best, y, i) => (y[1] > best[0] ? [y[1], abc.r.t[i]] : best), [0, 0]);
    const sum = Math.max(...abc.r.y.map((y) => Math.abs(y[0] + y[1] + y[2] - 1)));
    check('the first lesson: B is at its highest, 0.50, after 1.4 s, and the three add up to 1 all along',
      near(top[0], 0.5, 1e-3) && Math.abs(top[1] - Math.log(2) / 0.5) < 0.1 && sum < 1e-7, `${top[0]} at ${top[1]}, ${sum}`);
    const two = RtmModel.compile(texts.get('A turns into B, and B into C').replace('0.5', '2'));
    const high = Math.max(...run(two).y.map((y) => y[1]));
    check('  with 2 in place of 0.5 it never comes above 0.25', near(high, 0.25, 2e-3), String(high));
  }
  const water = models.get('Limestone in water with carbon dioxide');
  if (water) {
    const I = 0.5 * water.m.speciesNames.reduce((s, x) => { const z = RtmModel.chargeOf(x); return s + (z ? z * z * value(water, x, x !== 'Ca+2') : 0); }, 0);
    const lg = (z) => -0.5092 * z * z * (Math.sqrt(I) / (1 + Math.sqrt(I)) - 0.3 * I);
    const pH = -Math.log10(value(water, 'H+', true)) - lg(1);
    const ca = value(water, 'Ca+2');
    const si = Math.log10(ca) + Math.log10(value(water, 'CO3-2', true)) + 2 * lg(2) + 8.48;
    check('the second: the calcium comes to 0.94 mmol/kgw, the pH to 7.7 and the saturation index to 0', near(ca, 0.94e-3, 0.01) && Math.abs(pH - 7.7) < 0.05 && Math.abs(si) < 0.005,
      `${ca}, pH ${pH}, SI ${si}`);
    const first = water.r.y[0];
    const h0 = Math.exp(first[water.m.speciesNames.indexOf('H+')]);
    check('  from a pH of 4.6', Math.abs(-Math.log10(h0) - 4.6) < 0.05, String(-Math.log10(h0)));
    const hco3 = value(water, 'HCO3-', true);
    check('  most of the carbon dioxide has become HCO3-, and it is over in two and a half days', value(water, 'CO2', true) < 0.1e-3 && hco3 > 1.5e-3
      && near(water.r.y[water.r.t.findIndex((t) => t >= 2.5)][water.m.speciesNames.indexOf('Ca+2')], ca, 0.01));
    const more = RtmModel.compile(texts.get('Limestone in water with carbon dioxide').replace(/CO2( +)1e-3/, 'CO2$11e-2'));
    const y = run(more, 60).y.pop();
    check('  ten times the carbon dioxide dissolves more and stops at a lower pH', y[more.speciesNames.indexOf('Ca+2')] > 2 * ca && Math.exp(y[more.speciesNames.indexOf('H+')]) > 2 * value(water, 'H+', true));
  }
  const column = models.get('Salt through a column of sand');
  if (column) {
    const { m, r } = column;
    const n = m.speciesNames.length;
    const out = r.y.map((y) => y[(Math.floor(y.length / n) - 1) * n]);
    const i = out.findIndex((c) => c >= 0.05);
    check('the third: the salt comes to half of what flows in after ten hours', Math.abs(r.t[i] - 10) < 0.7, String(r.t[i]));
    const said = (m.warnings || []).map((w) => (typeof w === 'string' ? w : w.message)).join(' ');
    check('  the warning under the text says that 50 cells would do', /\b50 cells\b/.test(said), said);
    check('  the cells spread it two and a half times as much as D= does', near((0.05 * 0.025) / 2 / 2.5e-4, 2.5, 1e-9));
    const limited = RtmModel.compile(texts.get('Salt through a column of sand').replace('CELLS = 20', 'CELLS = 20\nADVECTION_SCHEME = limited'));
    const width = (mm) => { const rr = run(mm); const o = rr.y.map((y) => y[(Math.floor(y.length / n) - 1) * n]); return rr.t[o.findIndex((c) => c >= 0.084)] - rr.t[o.findIndex((c) => c >= 0.016)]; };
    check('  ADVECTION_SCHEME = limited keeps the front sharper on the cells there are', width(limited) < 0.75 * width(m), `${width(limited)} h against ${width(m)} h`);
    const slow = RtmModel.compile(texts.get('Salt through a column of sand').replace('left=0.1', 'left=0.1 R=3').replace('TEND = 20', 'TEND = 60'));
    const rs = run(slow);
    const os = rs.y.map((y) => y[(Math.floor(y.length / n) - 1) * n]);
    check('  with R=3 it takes three times as long', Math.abs(rs.t[os.findIndex((c) => c >= 0.05)] / r.t[i] - 3) < 0.15);
  }
}

/* ----- the crack in rock: when half of each has come, and what decay in the rock takes ----- */
{
  const rock = texts.get('Along a crack in rock');
  const half = (m, r, name) => {
    const at = (m.fracture - 1) * m.stride * m.speciesNames.length + m.speciesNames.indexOf(name);
    const k = r.y.findIndex((y) => y[at] >= 0.5);
    return { t: k < 0 ? Infinity : r.t[k], end: r.y[r.y.length - 1][at] };
  };
  const m = RtmModel.compile(rock);
  const r = ODE.runModel(m, { solver: 'ndf', rtol: 1e-6, atol: 1e-20, tend: 1e9, stagnationTol: 0.5, nonNegative: true });
  const got = ['Dye', 'Iodide', 'Radium', 'Caesium'].map((x) => half(m, r, x).t);
  check('a crack in rock: half has come after 100 years, 1,800, 1.2 million and 26 million', [100, 1800, 1.2e6, 26e6].every((x, i) => near(got[i], x, 0.05)), got.map((x) => x.toPrecision(3)).join(', '));
  const left = (more) => { const d = RtmModel.compile(`${rock}\n<REACTIONS>\nCaesium => , k = log(2)/2.3e6${more}\n`);
    return half(d, ODE.runModel(d, { solver: 'ndf', rtol: 1e-6, atol: 1e-20, tend: 1e9, stagnationTol: 0.5, nonNegative: true }), 'Caesium').end; };
  const of = [left(', on = inventory'), left('')];
  check('  with decay of everything 9 % of the caesium comes, and of the dissolved alone 99.9 %', near(of[0], 0.09, 0.07) && near(of[1], 0.999, 1e-3), of.join(', '));
}

/* ----- the chemistry's own examples: what the text beside each says of its run ----- */
{
  /** A run of an example, its concentrations at each time kept, and the first time something holds in a cell. */
  const ran = (name, change = (x) => x) => {
    const m = RtmModel.compile(change(texts.get(name)));
    const r = ODE.runModel(m, { solver: 'ndf', rtol: 1e-7, atol: 1e-20, tend: m.settings.TEND, stagnationTol: 0.5, nonNegative: true });
    const n = m.speciesNames.length;
    const c = r.y.map((y, k) => (m.toConcentrations ? m.toConcentrations(y, r.t[k]) : y));
    const at = (k, cell, x) => c[k][cell * n + m.speciesNames.indexOf(x)];
    const when = (holds) => { const k = r.t.findIndex((t, i) => i > 0 && holds(i)); return k < 0 ? Infinity : r.t[k]; };
    const by = (t) => { const k = r.t.findIndex((x) => x >= t); return k < 0 ? r.t.length - 1 : k; };
    return { m, r, at, when, by, end: r.t.length - 1 };
  };
  {
    const g = ran('Gypsum washed out of a column');
    const gone = [0, 19, 39].map((cell) => g.when((k) => !(g.at(k, cell, 'Gypsum') > 0)));
    check('gypsum: gone from the first cell after 0.18 days, the middle after 4.5 and the last after 9.1',
      Math.abs(gone[0] - 0.18) < 0.02 && Math.abs(gone[1] - 4.5) < 0.05 && Math.abs(gone[2] - 9.1) < 0.05, gone.join(', '));
    check('  0.0108 mol dissolves at once, and as much comes out until the last has gone, and then none',
      near(0.05 - g.at(0, 0, 'Gypsum'), 0.0108, 0.005) && [1, 5, 9].every((t) => near(g.at(g.by(t), 39, 'Ca+2'), 0.0108, 0.005)) && g.at(g.end, 39, 'Ca+2') < 1e-4,
      `${0.05 - g.at(0, 0, 'Gypsum')}, at the end ${g.at(g.end, 39, 'Ca+2')}`);
  }
  {
    const e = ran('Calcium into a column with an exchanger');
    const half = e.when((k) => e.at(k, 39, 'Ca+2') >= 0.3e-3);
    check('the exchanger: the calcium takes 1.9 hours where the water takes one, 1 + 1.1/1.2', Math.abs(half - 1.9) < 0.05 && near(1 + 1.1 / 1.2, 1.9, 0.01), String(half));
    check('  sodium goes on coming out until then, though none flows in, and none after', near(e.at(e.by(1.5), 39, 'Na+'), 1.2e-3, 0.01) && e.at(e.end, 39, 'Na+') < 1e-6
      && !(e.m.warnings || []).length, `${e.at(e.by(1.5), 39, 'Na+')}, ${e.at(e.end, 39, 'Na+')}`);
  }
  {
    const z = ran('Zinc on iron oxide, as acid is taken away');
    // Davies at 25 degrees, in a water that keeps the ionic strength of its salt.
    const lg = -0.5092 * (Math.sqrt(0.1) / (1 + Math.sqrt(0.1)) - 0.03);
    const pH = (k) => -Math.log10(z.at(k, 0, 'H+')) - lg;
    const bound = (k) => (100 * z.at(k, 0, 'Hfo_wOZn+')) / (z.at(k, 0, 'Zn+2') + z.at(k, 0, 'Hfo_wOZn+'));
    const at = (want) => bound(z.r.t.findIndex((t, k) => pH(k) >= want));
    check('zinc on iron oxide: half a percent at pH 5.6, 46 % at 6.7, 82 % at 7.2 and 98 % at 8.0',
      Math.abs(at(5.6) - 0.5) < 0.15 && Math.abs(at(6.72) - 46) < 2 && Math.abs(at(7.17) - 82) < 2 && Math.abs(at(8) - 98) < 0.6, [5.6, 6.72, 7.17, 8].map((x) => at(x).toFixed(1)).join(', '));
  }
  {
    const f = ran('Oxygen let into water with iron');
    const pe = (k) => -Math.log10(f.at(k, 0, 'e-'));
    const jump = f.when((k) => pe(k) > 8);
    check('oxygen into water with iron: pe 1.0 after a day, 1.3 after three, on the fifth a jump to 12.8',
      Math.abs(pe(f.by(1)) - 1) < 0.06 && Math.abs(pe(f.by(3)) - 1.3) < 0.06 && Math.abs(jump - 5) < 0.06 && Math.abs(pe(f.by(5.02)) - 12.8) < 0.15,
      `${pe(f.by(1))}, ${pe(f.by(3))}, ${jump}, ${pe(f.by(5.02))}`);
    check('  the iron lies there as rust and the oxygen stays in the water', near(f.at(f.end, 0, 'Rust'), 1e-4, 1e-3) && near(f.at(f.end, 0, 'O2'), 2.5e-5, 0.01));
  }
  /** What a run can be read as beside its species: a quantity's value in the first cell at stored point k. */
  const read1 = (e, key, k) => {
    const i = e.m.quantities.findIndex((x) => x.key === key);
    const c = e.m.toConcentrations ? e.m.toConcentrations(e.r.y[k], e.r.t[k]) : e.r.y[k];
    return e.m.quantitiesAt(c, e.r.t[k], 0, Int32Array.of(i), new Float64Array(1))[0];
  };
  /** When the first event of a run that says these words came. */
  const came = (e, words) => (e.r.events.find((x) => (x.shown || x.expr).includes(words)) || { t: NaN }).t;
  {
    const b = ran('Acid and baking soda in a closed bottle');
    check('the bottle: the pressure goes from 1.0 to 1.9 atm in ten minutes', near(read1(b, 'P(gas)', 0), 1, 0.005) && near(read1(b, 'P(gas)', b.end), 1.9, 0.01),
      `${read1(b, 'P(gas)', 0)}, ${read1(b, 'P(gas)', b.end)}`);
    const text = texts.get('Acid and baking soda in a closed bottle');
    const m = RtmModel.compile(text.replace(/GAS_VOLUME = 0\.5[^\n]*/, 'GAS_PRESSURE = 1'));
    const e = { m, r: run(m) };
    check('  and with GAS_PRESSURE = 1 in place of its volume, a balloon from half a litre to 1.2', !text.includes('GAS_PRESSURE') && near(read1(e, 'V(gas)', 0), 0.5, 0.005)
      && near(read1(e, 'V(gas)', e.r.t.length - 1), 1.2, 0.04), `${read1(e, 'V(gas)', 0)}, ${read1(e, 'V(gas)', e.r.t.length - 1)}`);
  }
  {
    const p = ran('A pool that dries out');
    const t = came(p, 'Gypsum precipitates');
    check('the pool: gypsum from 7.3 days on, with 27 % of the water left', near(t, 7.3, 0.005) && near(1 - 0.1 * t, 0.27, 0.01), String(t));
    check('  on the ninth day 0.0117 of the 0.030 mol of calcium in a kilogram, and 0.018 as gypsum', near(p.at(p.end, 0, 'Ca+2'), 0.0117, 0.005)
      && near(p.at(p.end, 0, 'Gypsum'), 0.018, 0.02) && near(3e-3 / (1 - 0.1 * 9), 0.030, 1e-9), `${p.at(p.end, 0, 'Ca+2')}, ${p.at(p.end, 0, 'Gypsum')}`);
  }
  {
    // Clay with sand behind it: the steady state of layers one after the other, whose resistances add up.
    const x = ran('Clay with sand behind it');
    const clay = 0.35 / (0.43 * 0.004);
    const sand = 0.5 / (0.25 * 0.02);
    const N = x.m.grid.centres.length;
    // What goes out through the last cell's outer half, to a water that has none of it.
    const out = (t, s) => 0.25 * 0.02 * x.at(x.by(t), N - 1, s) / (0.025 / 2);
    check('layers: two thirds of the resistance in the clay, and 0.33 of the tracer left at the edge', near(clay / (clay + sand), 2 / 3, 0.01) && near(sand / (clay + sand), 0.33, 0.01));
    check('  the tracer has come to rest after fifty years, at what the two let through', near(out(50, 'Tracer'), 1 / (clay + sand), 0.005) && near(out(200, 'Tracer'), 1 / (clay + sand), 1e-3) && !near(out(30, 'Tracer'), 1 / (clay + sand), 0.01),
      `${out(30, 'Tracer')}, ${out(50, 'Tracer')}, ${out(200, 'Tracer')}; ${1 / (clay + sand)}`);
    check('  a little over a quarter as much of the cation after two hundred', near(out(200, 'Cation') / out(200, 'Tracer'), 0.276, 0.01), String(out(200, 'Cation') / out(200, 'Tracer')));
  }
  {
    // How much of the column a sharp front takes up when it has crossed it, from 16 to 84 % of its height: each number of the table.
    for (const scheme of ['upwind', 'limited']) {
      const row = new RegExp(`<tr data-front="${scheme}">(.*?)</tr>`).exec(help);
      const said = row ? [...row[1].matchAll(/<td>([\d.]+)&nbsp;%<\/td>/g)].map((m) => Number(m[1])) : [];
      const found = [10, 20, 50, 100, 200, 400].map((n) => {
        const m = RtmModel.compile(`<SETTINGS>\nMODE = transport\nLENGTH = 1\nCELLS = ${n}\nDIFFUSION = 0\nADVECTION = 1\nADVECTION_SCHEME = ${scheme}\nVELOCITY = 1\nLEFT = robin\nRIGHT = free\nTEND = 2.5\n<SPECIES>\nX 0 left=1\n`);
        const r = ODE.runModel(m, { solver: 'ndf', rtol: 1e-6, atol: 1e-12, nonNegative: true, tend: 2.5, stagnationTol: 0.5, maxSteps: 5e5, maxPoints: 1e9 });
        const at = (v) => { const k = r.y.findIndex((y) => y[n - 1] >= v); const [a, b] = [r.y[k - 1][n - 1], r.y[k][n - 1]]; return r.t[k - 1] + (v - a) / (b - a) * (r.t[k] - r.t[k - 1]); };
        return 100 * (at(0.8413) - at(0.1587));
      });
      check(`a sharp front on 10 to 400 cells, ${scheme}: as the table has it`, said.length === 6 && said.every((v, k) => Math.abs(v - found[k]) < (v < 5 ? 0.3 : 0.6)), found.map((v) => v.toFixed(1)).join(', '));
    }
  }
  {
    // The lesson with something measured: fitted as the Fit tab does it, then with the other reaction that it tries.
    Object.assign(global, { RtmModel, FacsimileODE: ODE });
    const { handleRtmMessage } = require(at('rtm', 'js', 'rtm-worker.js'));
    const whole = texts.get('A dye that fades in the light');
    const other = (/the line would be <code>([^<]*)<\/code>/.exec(help) || [])[1];
    const fit = (text) => {
      const k = RtmModel.tunables(text).find((x) => x.kind === 'rate');
      let out = null;
      handleRtmMessage({ type: 'fit', id: 1, text, params: [{ ...k, start: k.value }], solver: { solver: 'ndf', rtol: 1e-6, atol: 1e-20, nonNegative: true } }, (x) => { if (x.type !== 'progress') out = x; });
      return out;
    };
    const first = whole && fit(whole);
    const second = whole && other && fit(whole.replace(/^Dye => , k = 0\.1 .*$/m, read(other)));
    const p = first && first.params ? first.params[0] : { value: NaN, theta: NaN, se: NaN };
    const range = [-1.96, 1.96].map((z) => 10 ** (p.theta + z * p.se));
    check('the dye: 0.231 an hour, 0.227 to 0.235 with about 95 %, half of it gone in 3.0 hours', near(p.value, 0.231, 0.002) && near(range[0], 0.227, 0.002)
      && near(range[1], 0.235, 0.002) && near(Math.log(2) / p.value, 3, 0.01), `${p.value}, ${range.join(' to ')}`);
    check('  3 % off the line with the first reaction, some 40 % with the other', near(10 ** first.sd, 1.03, 0.003) && second && Math.abs(10 ** second.sd - 1.4) < 0.03,
      `${10 ** first.sd}, ${second && 10 ** second.sd}`);
  }
  {
    const x = ran('Radium that follows barium');
    const left = (t) => read1(x, 'left', x.by(t));
    // How much more radium it would take for a radium sulfate of its own: one over its saturation ratio at the start.
    const times = 10 ** -read1(x, 'SI(RaSO4)', 0);
    check('radium: 90 times as much would take a mineral of its own', near(times, 90, 0.02), String(times));
    check('  the first barite after 0.17 days; 9.5 % left after a day and 0.9 % after ten', near(came(x, 'BaRaSO4 precipitates'), 0.17, 0.01)
      && near(left(1), 9.5, 0.01) && near(left(10), 0.9, 0.01), `${came(x, 'BaRaSO4 precipitates')}, ${left(1)}, ${left(10)}`);
  }
  {
    const k = ran('Scale in a kettle');
    const t = came(k, 'Calcite precipitates');
    const lime = k.at(k.end, 0, 'Calcite');
    check('the kettle: calcite after a minute, at 20 degrees', Math.abs(t - 1) < 0.1 && Math.abs(10 + (85 / 8) * t - 20) < 0.5, String(t));
    check('  at 95 degrees 0.97 mmol of it, nearly half of the calcium, 97 mg to the kilogram', near(lime, 0.97e-3, 0.005) && lime / 2e-3 > 0.45 && lime / 2e-3 < 0.5
      && near(lime * 100.09 * 1000, 97, 0.005), String(lime));
  }
  {
    // Carbon dioxide on its own over water, real, at 33 atm: what the water sees of it over what there is.
    const m = RtmModel.compile(`<SETTINGS>\nTEND = 1\nCONC_UNIT = mol/kgw\nEQUILIBRATE = 1\nGAS_VOLUME = 1\n<SPECIES>\nCO2 0\nCO2(g) ${CO2_MOL} gas Tc=304.2 Pc=72.86 omega=0.225\n`
      + '<EQUILIBRIUM>\nCO2(g) <=> CO2, logK = -1.468\n<OUTPUT>\nseen = {CO2(g)}\n');
    const e = { m, r: run(m) };
    const p = read1(e, 'p(CO2(g))', 0);
    const phi = read1(e, 'seen', 0) / p;
    check('a real gas: at 33 atm the water sees 0.82 of the pressure of carbon dioxide', Math.abs(p - 33) < 1.5 && Math.abs(phi - 0.82) < 0.01, `${p} atm, ${phi}`);
  }
  {
    // The part that holds a pH with a mineral.
    const part = [...help.matchAll(/<pre data-part>([\s\S]*?)<\/pre>/g)].map((m) => read(m[1])).find((x) => /SI\(Fix_H\+\)/.test(x));
    const held = (t) => { const m = RtmModel.compile(part.replace('EQUILIBRATE = always', `EQUILIBRATE = always\nTEND = ${t}`)); const r = run(m, t);
      return m.toConcentrations(r.y[r.y.length - 1], t)[m.speciesNames.indexOf('H+')]; };
    check('a pH held at 8 by lye that dissolves as fast as acid comes in, until it runs out', near(held(90), 1e-8, 1e-6) && held(150) > 1e-3, `${held(90)}, ${held(150)}`);
  }
}

/* ----- what the sections of the model text say of their examples ----- */
console.log('\n--- the language, by its own examples ---');
{
  const ran = (name) => {
    const { m, r } = models.get(name) || {};
    const states = m.toConcentrations ? r.y.map((y, k) => m.toConcentrations(y, r.t[k])) : r.y;
    const n = m.speciesNames.length;
    const at = (t, cell, species) => {
      let k = r.t.findIndex((x) => x >= t * (1 - 1e-12));
      if (k < 0) k = r.t.length - 1;
      const i = cell * n + m.speciesNames.indexOf(species);
      if (!k || r.t[k] === t) return states[k][i];
      const f = (t - r.t[k - 1]) / (r.t[k] - r.t[k - 1]);
      return states[k - 1][i] + f * (states[k][i] - states[k - 1][i]);
    };
    return { m, r, at };
  };
  {
    const s = ran('Sugar eaten by microbes');
    check('the microbes: a straight line at 0.001 an hour, 0.0005 left after 11 hours and next to nothing after 13',
      near(0.010 - s.at(5, 0, 'Sugar'), 0.005, 0.07) && near(s.at(11, 0, 'Sugar'), 5e-4, 0.05) && s.at(13, 0, 'Sugar') < 3e-5,
      `${s.at(5, 0, 'Sugar')}, ${s.at(11, 0, 'Sugar')}, ${s.at(13, 0, 'Sugar')}`);
    // The law's own integral, which no solver has touched: km ln(S0/S) + S0 - S = vmax t.
    const S = s.at(8, 0, 'Sugar');
    check('  as the law integrates by hand', near(5e-4 * Math.log(0.010 / S) + 0.010 - S, 8e-3, 1e-3), String(S));
  }
  {
    const v = ran('Vinegar in water');
    const H = v.at(0, 0, 'H+');
    // x^2/(0.1 - x) = K, the water's own part left out.
    const K = 10 ** -4.76;
    const x = (-K + Math.sqrt(K * K + 0.4 * K)) / 2;
    check('vinegar: a pH of 2.88 with 1.3 % of it as ions', near(-Math.log10(H), 2.88, 0.002) && near(100 * v.at(0, 0, 'CH3COO-') / 0.1, 1.3, 0.01) && near(H, x, 1e-6), `${-Math.log10(H)}, ${H}, ${x}`);
    check('  and K = 1.74e-5 is the same as its logK', near(K, 1.74e-5, 2e-3));
  }
  {
    const p = ran('A spill that spreads');
    // Two error functions, the ends too far off to matter: erf(0.1/sqrt(4 D t)) in the middle.
    const erf = (z) => { let sum = 0; let term = z; for (let k = 0; k < 40; k++) { sum += term / (2 * k + 1); term *= -(z * z) / (k + 1); } return (2 / Math.sqrt(Math.PI)) * sum; };
    check('the spill: 0.52 is left of it in the middle after 100 days', near(p.at(100, 24, 'Spill'), 0.52, 0.004) && near(p.at(100, 24, 'Spill'), erf(0.5), 0.004), String(p.at(100, 24, 'Spill')));
  }
  {
    const q = ran('Salt for five hours, then fresh water');
    check('the pulse: half of the salt has come out after ten hours, half of it has gone after fifteen', near(q.at(10, 99, 'Salt'), 0.05, 0.1) && near(q.at(15, 99, 'Salt'), 0.05, 0.1)
      && near(q.at(12.5, 99, 'Salt'), 0.1, 0.01), `${q.at(10, 99, 'Salt')}, ${q.at(12.5, 99, 'Salt')}, ${q.at(15, 99, 'Salt')}`);
  }
  {
    // Least squares of the points as they stand in the text, by themselves: exp(-k t) against each, over its sd.
    const rows = texts.get('A dye that fades, and what was measured').split('<DATA>')[1].trim().split('\n').slice(1).map((l) => l.trim().split(/\s+/).map(Number));
    const misfit = (k) => rows.reduce((a, [t, d, sd]) => a + ((d - Math.exp(-k * t)) / sd) ** 2, 0);
    let [lo, hi] = [0.05, 0.6];
    for (let i = 0; i < 200; i++) { const a = lo + (hi - lo) / 3; const b = hi - (hi - lo) / 3; if (misfit(a) < misfit(b)) hi = b; else lo = a; }
    const sd = 1 / Math.sqrt(rows.reduce((a, [t, , s]) => a + (t * Math.exp(-lo * t) / s) ** 2, 0));
    check('the dye: the points ask for 0.247 a day, give or take 0.02', near(lo, 0.247, 0.002) && near(sd, 0.02, 0.05), `${lo}, ${sd}`);
    const d = ran('A dye that fades, and what was measured');
    check('  and with 0.3 the run falls below them', rows.slice(1).every(([t, v]) => d.at(t, 0, 'Dye') < v) && d.m.data.length === 1);
  }
  {
    check('a D of 1e-9 m2/s is 8.64e-5 a day and 0.0316 a year, and 1890 days are 163,296,000 s', near(1e-9 * 86400, 8.64e-5, 1e-12)
      && near(1e-9 * RtmModel.compile('<SETTINGS>\nTEND = 1 a\n<SPECIES>\nA 1\n').settings.TEND, 0.0316, 0.002)
      && RtmModel.compile('<SETTINGS>\nTEND = 1890 days\n<SPECIES>\nA 1\n').settings.TEND === 163296000);
    const slow = RtmModel.compile('<SETTINGS>\nTEND = 1\n<SPECIES>\nA 1 R=4\n<REACTIONS>\nA => , k = 1\n');
    check('R=4: a decay goes a fourth as fast', near(run(slow).y.pop()[0], Math.exp(-0.25), 1e-5));
    const both = RtmModel.compile('<SETTINGS>\nTEND = 1\nEQUILIBRATE = 1\n<SPECIES>\nH+ 1e-3\nOH- 1e-3\n<EQUILIBRIUM>\n<=> H+ + OH-, logK = -14\n');
    const c = run(both).y[0];
    check('H+ and OH- given as 1e-3 each become 1e-7 each', near(c[0], 1e-7, 1e-6) && near(c[1], 1e-7, 1e-6), Array.from(c).join(', '));
    const refused = (text) => { try { RtmModel.compile(text); return false; } catch (e) { return true; } };
    check('refused, as said: min, max and pow in a rate law, a balance with every species fixed, a parameter called t',
      ['min([A], 1)', 'max([A], 1)', 'pow([A], 2)'].every((law) => refused(`<SETTINGS>\nTEND = 1\n<SPECIES>\nA 1\n<REACTIONS>\nA => , r = ${law}\n`))
      && !refused('<SETTINGS>\nTEND = 1\n<SPECIES>\nA 1\n<REACTIONS>\nA => , r = ramp([A])*step([A])\n')
      && refused('<SETTINGS>\nTEND = 1\nEQUILIBRATE = 1\n<SPECIES>\nH+ 1e-3 fixed\nOH- 1e-3 fixed\n<EQUILIBRIUM>\n<=> H+ + OH-, logK = -14\n')
      && refused('<SETTINGS>\nTEND = 1\n<PARAMETERS>\nt all 1\n<SPECIES>\nA 1\n'));
  }
}

/* ----- the lines of the short answers: each goes under the sections it names, in a text with nothing else ----- */
// What is copied in from elsewhere: each of its two tables, a row at a time, as the page reads it and as its buttons write it.
{
  const start = help.indexOf('id="help-paste"');
  const [asItIs, asked] = [...help.slice(start, help.indexOf('<h3', start)).matchAll(/<table[\s\S]*?<\/table>/g)]
    .map((t) => [...t[0].matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((r) => [...r[1].matchAll(/<td>([\s\S]*?)<\/td>/g)]
      .map((c) => [...c[1].matchAll(/<code>([\s\S]*?)<\/code>/g)].map((x) => read(x[1])).filter((x) => !/^<[A-Z]+>$/.test(x)))).filter((r) => r.length));
  // A line that such a thing may stand on, in a text that has what else it needs.
  const textWith = (s) => (/^(?:kmax|LENGTH)/.test(s) ? `<${s.startsWith('kmax') ? 'PARAMETERS' : 'SETTINGS'}>\n${s}\n<SPECIES>\nA 1\n` : /[→⇌>]/.test(s) ? `<SPECIES>\nA 1\nB 0\n<REACTIONS>\n${s}, k = 1\n`
    : /[[*]/.test(s) ? `<SPECIES>\nA 1\nB 0\n<REACTIONS>\nA => B, r = ${s}\n` : /^[A-Z]/.test(s) ? `<SPECIES>\n${s}${/ /.test(s) ? '' : ' 1'}\n` : /cm/.test(s) ? `<SETTINGS>\nMODE = transport\nTEND = 1\nLENGTH = ${s}\n<SPECIES>\nA 1 D=1\n`
      : /^\d+[-–]\d+$/.test(s) ? `<SPECIES>\nA 1\n<INITIAL>\nA ${s} 2\n` : `<SPECIES>\nA ${s}\n`);
  const plain = (s) => RtmModel.textLines(textWith(s)).map((l) => { const p = l.section === 'PARAMETERS' && !l.header ? RtmModel.parameterLine(l.code) : null;
    return p ? `${p.name} ${p.cells || 'all'} ${p.value}` : l.code.replace(/([eE]-?)0+(?=\d)/g, '$1').replace(/\s*(<=>|=>)\s*/g, ' $1 ').replace(/\s+/g, ' ').trim(); }).join('\n');
  const other = (asItIs || []).flatMap(([written, meant]) => written.filter((w) => !meant.some((x) => plain(x) === plain(w))));
  check(`what is copied in from elsewhere: ${(asItIs || []).flatMap((r) => r[0]).length} ways of writing are read as the Help has it`, asItIs && asItIs.length >= 6 && !other.length, other.join('; '));
  /** What the buttons make of a text. */
  const made = (text) => {
    let said = [];
    try { said = RtmChecks.check(text, RtmModel.compile(text)); } catch (e) { said = RtmProblems.findAll(text, RtmModel.compile, { now: () => 0 }).faults; }
    return said.flatMap((p) => p.fixes).map((fix) => { const e = RtmChecks.applyFix(text, fix); return text.slice(0, e.from) + e.insert + text.slice(e.to); });
  };
  const not = (asked || []).flatMap(([written, meant]) => written.flatMap((w, i) => (written.length === meant.length ? [meant[i]] : meant.filter((x) => written.length === 1 || x[0] + x[1] === w[0] + w[1]))
    .filter((x) => !made(textWith(w)).some((t) => t.includes(x))).map((x) => `${w}: ${x}`)));
  check(`  and ${(asked || []).flatMap((r) => r[0]).length} are asked about, each with a button that writes what the Help has beside it`, asked && asked.length >= 7 && !not.length, not.join('; '));
}

console.log('\n--- the short answers ---');
{
  const COLUMN = '<SETTINGS>\nMODE = transport\nLENGTH = 0.1\nCELLS = 20\nADVECTION = 1\nVELOCITY = 1e-6\nLEFT = robin\nRIGHT = free\nTEND = 36000\n';
  const parts = [...help.matchAll(/<pre data-part(?:="([^"]*)")?>([\s\S]*?)<\/pre>/g)].map((m) => ({ column: m[1] === 'column', lines: read(m[2]), at: m.index }));
  const bad = [];
  const ran = new Map();
  for (const p of parts) {
    const first = p.lines.trim().split('\n').slice(0, 2).join(' / ');
    try {
      const m = RtmModel.compile((p.column ? COLUMN : '<SETTINGS>\nTEND = 10\n') + p.lines);
      const r = run(m);
      ran.set(p.lines, { m, r, last: r.y[r.y.length - 1] });
      if (Math.abs(r.t[r.t.length - 1] - m.settings.TEND) > 1e-9 * m.settings.TEND) bad.push(`${first}: stopped early`);
    } catch (e) { bad.push(`${first}: ${e.message}`); }
  }
  check(`the lines of every short answer make a model that runs (${parts.length})`, parts.length >= 8 && bad.length === 0, bad.join('; '));
  const of = (word) => [...ran].find(([lines]) => lines.includes(word));
  const decay = of('Parent');
  check('  half of the parent is gone after its half-life', decay && near(run(RtmModel.compile(`<SETTINGS>\nTEND = 5730\n${decay[0]}`), 5730).y.pop()[0], 0.5e-9, 1e-4));
  const both = of('kf = 0.2');
  const rest = both && run(RtmModel.compile(`<SETTINGS>\nTEND = 1000\n${both[0]}`)).y.pop();
  const pair = run(RtmModel.compile('<SETTINGS>\nTEND = 1000\n<SPECIES>\nA 1\nB\n<EQUILIBRIUM>\nA <=> B, K = 50, kf = 0.2\n')).y.pop();
  check('  a reaction both ways comes to rest at kf over kb, and so does the same line with its K under <EQUILIBRIUM>', rest && near(rest[1] / rest[0], 50, 1e-3) && near(pair[1] / pair[0], 50, 1e-3),
    `${rest && rest[1] / rest[0]}, ${pair[1] / pair[0]}`);
  const hot = of('Ea = 50000');
  check('  Arrhenius: at 60 degrees 8.3 times as fast as at 25', hot && near(-Math.log(hot[1].last[0]) / 10 / 0.1, Math.exp((-50000 / 8.314) * (1 / 333.15 - 1 / 298.15)), 1e-4)
    && near(Math.exp((-50000 / 8.314) * (1 / 333.15 - 1 / 298.15)), 8.3, 0.01), String(hot && -Math.log(hot[1].last[0])));
}

/* ----- a held inlet lets in more than the water carries: the numbers The two ends of the column gives ----- */
{
  const over = (left) => {
    const L = 0.1;
    const v = 1e-6;
    const m = RtmModel.compile(`<SETTINGS>\nMODE = transport\nLENGTH = ${L}\nCELLS = 40\nADVECTION = 1\nVELOCITY = ${v}\nLEFT = ${left}\nRIGHT = free\nTEND = 5e4\n<SPECIES>\nX 0 D=2e-8 left=1\n`);
    const r = run(m);
    const out = m.cells - 1;
    let brought = 0;
    for (let k = 1; k < r.t.length; k++) brought += v * (r.t[k] - r.t[k - 1]) * (1 - 0.5 * (r.y[k][out] + r.y[k - 1][out]));
    return r.y[r.y.length - 1].reduce((a, c, i) => a + c * m.grid.width[i], 0) / brought - 1;
  };
  const said = /Péclet number of 5, (\d+) % more has come in/.exec(line(help));
  check('a dirichlet inlet: as much more has come in at half a pore volume as the text says, and with robin nothing more',
    said !== null && Math.abs(100 * over('dirichlet') - Number(said[1])) < 0.6 && Math.abs(over('robin')) < 1e-4, `${over('dirichlet')}, ${over('robin')}`);
}

/* ======================================================================
   4. What a reader has no use for
   ====================================================================== */
console.log('\n--- the reader\'s text ---');
{
  const text = line(help);
  const files = [...text.matchAll(/\brtm\/(?:js|tests|scripts)\b[^ ]*|\btests' own\b|\btest column\b/g)].map((m) => m[0]);
  check('no test and no file of the repository is named', files.length === 0, files.join(', '));
  const old = [...text.matchAll(/\b(?:used to be|in earlier versions|previously|has been fixed|was fixed|now also)\b[^.]{0,40}/gi)].map((m) => m[0]);
  check('nothing is told of how the page came to be', old.length === 0, old.join(' | '));
}

/* ======================================================================
   5. The waters that the Help has the reader give PHREEQC
   ====================================================================== */
async function waters() {
  console.log('\n--- waters given to PHREEQC ---');
  const P = require(at('rtm', 'js', 'rtm-phreeqc.js'));
  const E = require(at('rtm', 'js', 'rtm-phreeqc-engine.js'));
  const dat = fs.readFileSync(at('vendors', 'phreeqc', 'phreeqc.dat'), 'latin1');
  const engine = await E.create(require(at('vendors', 'phreeqc', 'phreeqc.js')));
  engine.load(dat);
  const input = new Map([...help.matchAll(/<pre data-water="([^"]*)">([\s\S]*?)<\/pre>/g)].map((m) => [m[1], read(m[2])]));
  const written = new Map();
  const bad = [];
  for (const [name, text] of input) {
    // As the panel writes one with nothing changed in it.
    // Where the input asks for phases the lesson has the reader tick that they be kept.
    try { written.set(name, P.waterToModel({ engine, database: { name: 'phreeqc.dat', text: dat }, water: { name, text }, activity: true, exact: true, phases: /EQUILIBRIUM_PHASES/.test(text), redox: true })); } catch (e) { bad.push(`${name}: ${e.message}`); }
  }
  check(`every water that is shown is made into a model (${input.size})`, input.size >= 2 && bad.length === 0, bad.join('; '));
  const lines = (text, section) => text.split(`<${section}>`)[1].split('\n<')[0].trim().split('\n').filter((x) => x.trim() && !/^\s*#/.test(x));
  const well = written.get('well');
  if (well) {
    const species = lines(well.text, 'SPECIES');
    const relations = lines(well.text, 'EQUILIBRIUM');
    const said = /for the well above, (\d+) species and the (\d+) balances/.exec(line(help));
    check('  the well: as many species and balances as the text says', said && species.filter((x) => !/electron/.test(x)).length === Number(said[1]) && relations.length === Number(said[2]),
      `${species.length - 1} and ${relations.length}`);
    const o2 = Number(species.find((x) => /^O2\b/.test(x)).split(/\s+/)[1]);
    check('  its pe is 12.5, and hangs on 2.5e-13 mol/kgw of oxygen', near(Number((/, pe ([\d.]+),/.exec(well.text) || [])[1]), 12.5, 0.003) && near(o2, 2.5e-13, 0.01), `${(/, pe ([\d.]+),/.exec(well.text) || [])[1]}, ${o2}`);
  }
  // The lesson "A real water": the settings and the line that the reader writes, and what the text says is seen.
  const hard = written.get('hard');
  const air = read((/<pre data-air>([\s\S]*?)<\/pre>/.exec(help) || [])[1] || '');
  if (hard && air) {
    const species = lines(hard.text, 'SPECIES').filter((x) => !/electron|mineral/.test(x)).length;
    const text = `${hard.text.replace('TEND = 1\nTIME_UNIT = second', 'TEND = 12\nTIME_UNIT = hour')}\n${air}\n`;
    const m = RtmModel.compile(text);
    const r = ODE.runModel(m, { solver: 'ndf', rtol: 1e-6, atol: 1e-20, tend: m.settings.TEND, stagnationTol: 0.5, nonNegative: true });
    const y = r.y.map((v, k) => m.toConcentrations(v, r.t[k]));
    const calcite = m.speciesNames.indexOf('Calcite');
    const first = r.t[y.findIndex((v) => v[calcite] > 0)] * 60;
    const end = y.length - 1;
    const pH = (k) => m.quantitiesAt(y[k], r.t[k], 0, Int32Array.of(m.quantities.findIndex((q) => q.key === 'pH')), new Float64Array(1))[0];
    const grams = y[end][calcite] * 100.09 * 1e3;
    check('  the hard water: 26 species; calcite from the 38th minute on, 87 mg in 12 hours; the pH from 7.2 to 8.0',
      species === 26 && r.t[end] === 12 && near(first, 38, 0.02) && near(grams, 87, 0.005) && near(pH(0), 7.2, 1e-4) && Math.abs(pH(end) - 8) < 0.05,
      `${species}; ${first.toFixed(1)} min; ${grams.toFixed(1)} mg; pH ${pH(0).toFixed(3)} to ${pH(end).toFixed(3)}`);
    const inAir = engine.run(`SELECTED_OUTPUT 99\n -reset false\nUSER_PUNCH 99\n -headings co2\n 10 PUNCH MOL("CO2")\nEND\nSOLUTION 1\n temp 10\nEQUILIBRIUM_PHASES 1\n CO2(g) ${Math.log10(4.2e-4)} 10\nEND\n`);
    const held = Number((/\[CO2\] - ([\d.e-]+)/.exec(air) || [])[1]);
    check('  what water at 10 °C holds of carbon dioxide under 420 ppm of it is what the line says', near(held, inAir[inAir.length - 1][0], 0.03), `${held} and ${inAir[inAir.length - 1][0]}`);
  } else check('  the lesson "A real water" has its water and its line', false);
  const acid = written.get('acid');
  if (acid) {
    const m = RtmModel.compile(acid.text);
    check('  acid into it, in steps: the clock counts it, a mmol to each 1', m.settings.TEND === 5 && /^CLOCK = reaction added \(mmol\)$/m.test(acid.text));
    const r = ODE.runModel(m, { solver: 'ndf', rtol: 1e-6, atol: 1e-20, tend: 5, hmax: m.settings.MAX_STEP, stagnationTol: 0.5, nonNegative: true });
    const which = Int32Array.of(m.quantities.findIndex((q) => q.key === 'pH'));
    const pHs = r.t.map((t, k) => m.quantitiesAt(m.toConcentrations(r.y[k], t), t, 0, which, new Float64Array(1))[0]);
    const pH = (T) => { const k = Math.max(1, r.t.findIndex((t) => t >= T)); return pHs[k - 1] + (pHs[k] - pHs[k - 1]) * (T - r.t[k - 1]) / (r.t[k] - r.t[k - 1]); };
    const rows = engine.run(`SELECTED_OUTPUT 99\n -reset false\nUSER_PUNCH 99\n -headings pH\n 10 PUNCH -LA("H+")\nEND\n${input.get('acid')}`).slice(2).map((x) => x[0]);
    const off = rows.map((v, k) => Math.abs(pH(k) - v));
    check('  its pH is 5.6 with 3 mmol and 3.4 with 4, and passes within 0.001 of all six of PHREEQC\'s steps',
      rows.length === 6 && near(pH(3), 5.65, 1e-3) && near(pH(4), 3.45, 1e-3) && Math.max(...off) < 1e-3, `${[0, 1, 2, 3, 4, 5].map((x) => pH(x).toFixed(4)).join(' ')}; off by ${off.map((x) => x.toExponential(1)).join(' ')}`);
  }

  // The wells under "A batch over a table of waters": each row in turn, its values in the braces, as the Batch tab runs them.
  const wells = (/<pre data-table="wells">([\s\S]*?)<\/pre>/.exec(help) || [])[1];
  const ask = (/<pre data-batch="wells">([\s\S]*?)<\/pre>/.exec(help) || [])[1];
  check('the wells: a table and an input for it are shown', !!(wells && ask));
  if (!wells || !ask) return;
  const table = read(wells).trim().split('\n').map((x) => x.split(','));
  const names = table[0];
  const rowsOf = (template) => table.slice(1).map((row) => {
    const filled = template.replace(/\{([^{}\n]+)\}/g, (all, n) => { if (!names.includes(n)) throw new Error(`no column ${n}`); return row[names.indexOf(n)]; });
    const out = engine.run(`DELETE\n -all\nEND\n${filled.replace(/SELECTED_OUTPUT 1/, 'SELECTED_OUTPUT 99')}`);
    return Object.fromEntries(out[0].map((h, k) => [h, out[out.length - 1][k]]));
  });
  const base = read(ask);
  const si = rowsOf(base);
  const of = (word) => si.filter((x, k) => table[k + 1][0].startsWith(word)).map((x) => x.si_Calcite);
  check('  calcite: -3.5 in the first, near 0 on the slope, a little above from the plain on; the charges within 4 %',
    table.length === 13 && near(si[0].si_Calcite, -3.46, 0.005) && of('Slope').every((x) => x < 0 && x > -0.5)
    && [...of('Plain'), ...of('Shore')].every((x) => x > 0 && x < 0.4) && si.every((x) => Math.abs(x.pct_err) < 4),
    si.map((x) => `${x.si_Calcite.toFixed(2)} (${x.pct_err.toFixed(1)} %)`).join(', '));
  const water = base.slice(0, base.indexOf('SELECTED_OUTPUT'));
  const parts = [...help.matchAll(/<pre data-pqi>([\s\S]*?)<\/pre>/g)].map((m) => read(m[1]));
  const solid = parts.find((x) => /\{solid\}/.test(x));
  const lowest = ['Celestite', 'Strontianite'].map((x) => rowsOf(`${water}${solid.replace('{solid}', x)}\nEND\n`).map((r) => r['Sr(mol/kgw)'] * 1e3));
  const first = lowest[0].map((x, k) => (x < lowest[1][k] ? 'c' : 's')).join('');
  check('  strontium: celestite the lowest in the two most acid wells, at 0.66 and 0.68 mmol/kgw, strontianite in the ten others, down to 0.10',
    first === 'ccssssssssss' && near(lowest[0][0], 0.66, 0.01) && near(lowest[0][1], 0.68, 0.01) && near(Math.min(...lowest[1]), 0.1, 0.05), `${first}; ${lowest[0].slice(0, 2).map((x) => x.toFixed(3)).join(', ')}; ${Math.min(...lowest[1]).toFixed(3)}`);
  const drawn = parts.find((x) => /\{dBa\}/.test(x));
  const barium = (dBa) => rowsOf(`${dBa === null ? '' : drawn.replace('{dBa}', dBa)}\n${water}EQUILIBRIUM_PHASES 1\n Barite 0 10\nSELECTED_OUTPUT 1\n -reset false\n -totals Ba\nEND\n`).map((r) => r['Ba(mol/kgw)']);
  const [asItIs, atNone, more] = [barium(null), barium('0'), barium('0.1')];
  check('  barium: with dBa 0 what the database gives, with 0.1 1.26 times as much',
    asItIs.every((x, k) => near(atNone[k], x, 1e-6)) && more.slice(2).every((x, k) => near(x / atNone[k + 2], 1.26, 0.01)), more.map((x, k) => (x / atNone[k]).toFixed(3)).join(' '));
}

/* The figures: each as rtm/scripts/gen-help-figures.js would draw it from the texts of the Help as they stand now, with a caption and with words for whoever does not see it. */
async function figures() {
  const { stale, figuresOf, FIGURES } = require(at('rtm', 'scripts', 'gen-help-figures.js'));
  const there = figuresOf(help);
  check(`${there.size} figures, every one that the script draws, once each`, there.size === Object.keys(FIGURES).length && (help.match(/<figure /g) || []).length === there.size,
    Object.keys(FIGURES).filter((n) => !there.has(n)).join(', '));
  const bad = [...there].filter(([, body]) => {
    const drawings = body.match(/<svg [^>]*>/g) || [];
    return !drawings.length || !drawings.every((s) => /role="img" aria-label="[^"]{20,}"/.test(s)) || read((/<figcaption>([\s\S]*?)<\/figcaption>/.exec(body) || ['', ''])[1]).trim().length < 20;
  }).map(([name]) => name);
  check('  each has a caption, and each drawing says in words what is on it', !bad.length, bad.join(', '));
  const old = await stale(help);
  check('  they are as the script draws them now (node rtm/scripts/gen-help-figures.js)', !old.length, old.join(', '));
}

waters().catch((e) => check('the waters could be given to PHREEQC', false, e.stack)).then(figures).catch((e) => check('the figures could be drawn', false, e.stack)).then(() => {
  console.log(`\n${checks - failures.length} of ${checks} checks passed`);
  if (failures.length) console.log(`failed: ${failures.join(', ')}`);
  process.exitCode = failures.length ? 1 : 0;
});
