#!/usr/bin/env node
/*
  ensdf.html: what the Help says is so.

      node ensdf/tests/test-help.js

  The Help stands in ensdf.html itself, in #nzHelpText. It names nuclides,
  energies, shares, counts and dates, and it names buttons, menus and messages
  of the page: when a release of ENSDF is put on the site, or a part of the
  page is changed, the Help has to follow, and this test says where it does
  not. Four parts, none of which needs a browser:

    1. Its subjects, and what leads to them: each has an id, which is its
       address, and each link, each (i) of the page and each button that names
       a subject names one that is there. The buttons in the text ask for
       what the page knows, and the links go somewhere.
    2. How it is written: a nuclide's mass number is raised, nothing is said
       of what the page once was, and each table's rows have a head.
    3. Its figures. Each is worked out from the release on the site with the
       page's own modules, put into the words of the Help, and looked for in
       the subject where it stands. A figure that is no longer so is said with
       what it ought to be, beside the nearest sentence of the Help.
    4. The page's parts: each control and each message the Help names is in
       the page, each limit is the one the page has, and the table of what
       Save has goes with the menus.

  The comparison with ICRP Publication 107 that the Help tells of is made, and
  held to its words, in test-parse.js.

  Exit status 0 when every check passes.
*/
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const use = (name) => require(path.join(ROOT, 'ensdf/js', `ensdf-${name}.js`));
const C = use('core'), P = use('parse'), L = use('lines'), PEAKS = use('peaks'), LIB = use('library'), SEL = use('select');
const CITE = use('cite'), SET = use('settings'), AM = use('amounts'), S = use('scheme'), CO = use('coincidence'), V = use('derive'), T = use('trends');

let checks = 0;
const failures = [];
function check(label, got, want) {
  checks++;
  const ok = typeof want === 'function' ? want(got) : JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failures.push(label);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)}${typeof want === 'function' ? '' : ` (expected ${JSON.stringify(want)})`}`}`);
}
const none = (list) => list.length === 0;

/* ---------------------------------------------------------- the texts */
const PAGE = fs.readFileSync(path.join(ROOT, 'ensdf.html'), 'utf8');
const from = PAGE.indexOf('id="nzHelpText"'), to = PAGE.indexOf('class="nz-help-foot"');
const HELP = PAGE.slice(PAGE.indexOf('>', from) + 1, to).replace(/<!--[\s\S]*?-->/g, '');
const SCRIPTS = fs.readdirSync(path.join(ROOT, 'ensdf/js')).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(ROOT, 'ensdf/js', f), 'utf8'));
/** The page and its scripts without the Help, for what the Help names of them. */
const REST = [PAGE.slice(0, from) + PAGE.slice(to), ...SCRIPTS].join('\n');

const ENTITY = { lt: '<', gt: '>', amp: '&', quot: '"', nbsp: ' ' };
const decoded = (t) => t.replace(/&(\w+);/g, (m, name) => ENTITY[name] ?? m);
/** What a reader sees of a piece of markup, in one line. */
const plain = (html) => decoded(html.replace(/<\/(?:p|li|h[2-4]|t[dhr]|table|ul|ol)>/g, ' ').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

const topics = new Map();
for (const [, html] of HELP.matchAll(/<section class="nz-topic">([\s\S]*?)<\/section>/g)) {
  const h = /<h3 id="([\w-]+)"[^>]*>([\s\S]*?)<\/h3>/.exec(html);
  topics.set(h ? h[1] : `without an id, ${topics.size}`, { heading: h ? plain(h[2]) : '', html, text: plain(html) });
}

/** The sentence of a text that has most words in common with some others: where the Help says something else. */
function nearest(text, words) {
  const wanted = new Set(words.split(/\s+/));
  let best = '', most = 0;
  for (const s of text.split(/(?<=[.:;]) /)) {
    const n = s.split(/\s+/).filter((w) => wanted.has(w)).length;
    if (n > most) { most = n; best = s; }
  }
  return best;
}
/** That a subject of the Help has these words, which the release or the page has given. */
function says(id, words) {
  checks++;
  const topic = topics.get(id), ok = !!topic && topic.text.includes(words);
  if (!ok) failures.push(`${id}: ${words}`);
  console.log(ok ? `ok    ${id}: ${words}` : `FAIL  ${id}: it is so that “${words}”, and the Help has “${topic ? nearest(topic.text, words) : 'no such subject'}”`);
}

/* ---------------------------------------------------------- the release */
const load = (name) => { let got = null; new Function('KVOT_ENSDF_DATA', fs.readFileSync(path.join(ROOT, 'ensdf/data', name), 'utf8'))((id, part, p) => { got = p; }); return got; };
const REL = load('releases.js')[0].id;
const idx = C.index(load(`${REL}/summary.js`));
const rd = L.ready(load(`${REL}/lines.js`));
const massFiles = new Map();
const detailOf = (a) => { if (!massFiles.has(a)) massFiles.set(a, load(`${REL}/a/${String(a).padStart(3, '0')}.js`)); return massFiles.get(a); };
const LABEL = idx.summary.release.label;
const Y = C.YEAR_S;

/** A state by its name, "99mTc", with its nuclide. */
function state(name) {
  const s = C.findState(idx, name);
  if (!s) throw new Error(`${name} is not in ${LABEL}`);
  const nuc = idx.get(s.z, s.a);
  return { z: s.z, a: s.a, k: s.k, nuc, st: nuc.s[s.k], key: `${s.z},${s.a},${s.k}` };
}
const nameOf = (o) => C.name(o.z, o.a, o.k, idx.get(o.z, o.a)).text;
const chainOf = (name, opt) => { const s = state(name); return C.buildChain(idx, s.z, s.a, s.k, opt); };
/** The arrow of a chain from one member to another. */
const arrow = (chain, a, b) => { const p = state(a).key, q = state(b).key; return [...chain.edges].find((e) => e.from.key === p && e.to.key === q); };
/** The share of the decays of one state that goes straight to another, %. */
const feeds = (a, b) => arrow(chainOf(a, {}), a, b).pct;
const via = (e) => e.via.map((v) => C.asciiText(v.name));
/** "A, B and C". */
const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
const found = (energies, life = 0) => L.find(rd, idx, { kind: 'g', energies, tol: 1, minI: 0, minLifeS: life }).groups;

/* ---------------------------------------------------------------- 1 */
console.log('\n1. Its subjects, and what leads to them');
check('the Help has its subjects, each with a heading and an address the page takes for one', [...topics].filter(([id, t]) => !/^(?:help-|nzHelp)[\w-]*$/.test(id) || !t.heading).map(([id]) => id), none);
check('... twenty-one of them, in four parts', [topics.size, (HELP.match(/class="nz-help-part"/g) || []).length], [21, 4]);
{
  const all = [PAGE, ...SCRIPTS].join('\n');
  const named = [...all.matchAll(/data-topic="([\w-]+)"/g), ...all.matchAll(/more: \{ label: '[^']*', id: '([\w-]+)' \}/g), ...all.matchAll(/href="#((?:help-|nzHelp)[\w-]+)"/g)].map((m) => m[1]);
  check('each subject that a link, a button or an (i) names is there', [named.length > 15, [...new Set(named)].filter((id) => !topics.has(id))], [true, []]);
  const labels = [...all.matchAll(/more: \{ label: '([^']*)', id: '([\w-]+)' \}/g)];
  check('... and an (i) that leads to one has its heading', [labels.length > 8, labels.filter(([, label, id]) => topics.has(id) && topics.get(id).heading !== label).map((m) => m[1])], [true, []]);
  check('... and a link’s address is that of the subject its press opens', [...all.matchAll(/href="#([\w-]+)" data-on-click="nz:helpGo" data-topic="([\w-]+)"/g)].filter((m) => m[1] !== m[2]).map((m) => m[0]), none);
}
{
  const buttons = [...HELP.matchAll(/<button [^>]*data-on-click="nz:(\w+)"[^>]*>/g)].map(([tag, does]) => ({ does, data: Object.fromEntries([...tag.matchAll(/data-(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]])) }));
  const livesOf = new Set(['any', ...C.LIFE_OPTIONS.filter((o) => o.life >= 1).map((o) => o.id)]);
  const bad = buttons.filter(({ does, data }) => {
    if (data.life !== undefined && !livesOf.has(data.life)) return true;
    if (data.view !== undefined && !SET.VIEWS.includes(data.view)) return true;
    if (data.tab !== undefined && !SET.TABS.includes(data.tab)) return true;
    if (data.quantity !== undefined && !T.QUANTITIES.includes(data.quantity)) return true;
    if (does === 'goName') return !C.findState(idx, data.name || '');
    if (does === 'findOpen') return !SET.FINDERS.includes(data.way);
    if (does === 'linesExample') return !/^[ga]$/.test(data.kind) || none(L.energies(data.text).list);
    if (does === 'peaksExample') return none(PEAKS.read(data.text).list);
    return true;
  });
  check(`each of the ${buttons.length} buttons in the text asks for what the page knows`, bad, none);
}
{
  const links = [...HELP.matchAll(/<a href="([^"#][^"]*)"([^>]*)>/g)];
  check('each link to a page of this site has it', links.filter(([, url]) => url.startsWith('./') && !fs.existsSync(path.join(ROOT, url))).map((m) => m[1]), none);
  check('... and each to another site opens beside the page, and tells it nothing of where it came from', links.filter(([, url, rest]) => /^https?:/.test(url) && !(url.startsWith('https:') && /target="_blank"/.test(rest) && /rel="noopener noreferrer"/.test(rest))).map((m) => m[1]), none);
  check('... and there is no other kind of link', links.filter(([, url]) => !/^(?:\.\/|https:)/.test(url)).map((m) => m[1]), none);
}

/* ---------------------------------------------------------------- 2 */
console.log('\n2. How it is written');
const SYMBOLS = new Set(C.ELEMENTS.map((e) => e[0]));
for (const [what, bad] of [
  ['a mass number is raised, but in what is typed', (html) => [...plain(html.replace(/<(code|sup|button)\b[\s\S]*?<\/\1>/g, ' ')).matchAll(/(?<![\w.])\d{1,3}m?\d?([A-Z][a-z]?)\b/g)].filter((m) => SYMBOLS.has(m[1])).map((m) => m[0])],
  ['... by <sup>, which can be searched and copied, and not by the raised figures of a font', (html) => html.match(/[⁰¹²³⁴⁵⁶⁷⁸⁹ᵐ]/g) || []],
  ['nothing is said of what the page was before', (html) => plain(html).match(/\b(?:used to|no longer|formerly|previously|until now|as of version|in earlier versions|has been (?:added|changed|removed|improved)|newly|now (?:also|has|shows))\b/gi) || []],
  ['nor of what is not the reader’s: a file of the source, a note to do', (html) => plain(html).match(/\bsrc\/|\bTODO\b|\bFIXME\b|\bEcolego\b|\bensdf-[a-z-]+\.js\b/gi) || []],
  ['no box of words comes up over it by the pointer alone', (html) => html.match(/ title="/g) || []],
  ['each row of a table has a head', (html) => [...html.matchAll(/<tr>(?!<th scope="row">)/g)].map((m) => html.slice(m.index, m.index + 60))],
]) check(what, [...topics].flatMap(([id, t]) => bad(t.html).map((x) => `${id}: ${x}`)), none);

/* ---------------------------------------------------------------- 3 */
console.log(`\n3. Its figures, by ${LABEL}`);
/* A release is named where a figure is of that release alone. */
check('each release the Help names is the one on the site', [...new Set([...topics.values()].flatMap((t) => t.text.match(/ENSDF \d{4}-\d\d-\d\d/g) || []))], [LABEL]);

/* Names */
says('help-start', '137Cs, Cs-137 and caesium-137 are the same one');
check('... and they are, as the page finds nuclides', ['137Cs', 'Cs-137', 'caesium-137'].map((n) => state(n).key), Array(3).fill('55,137,0'));
says('help-start', 'Tritium, deuterium, radiocarbon, thoron and actinon are known by those names too');
check('... and they are', ['tritium', 'deuterium', 'radiocarbon', 'thoron', 'actinon'].map((n) => nameOf(state(n))), ['3H', '2H', '14C', '220Rn', '219Rn']);
check('an energy in keV in the field at the top is an energy', [(L.typed('661.7 keV') || {}).list, topics.get('help-start').text.includes('661.7 keV')], [[661.7], true]);

/* Step by step */
{
  const one = found([661.7]);
  says('help-tasks', `the strongest line first: ${nameOf(one[0])}, and ${nameOf(one[1])}, which it follows`);
  check('... the second carries the first', [nameOf(one[0]), nameOf(one[1]), feeds('137Cs', '137mBa') > 90], ['137mBa', '137Cs', true]);
  says('help-tasks', `Only nuclides with both are left, ${nameOf(found([1173.2, 1332.5])[0])} first`);
  const radium = found([609.3, 351.9], Y);
  says('help-tasks', `then finds ${nameOf(radium[0])}, by the lines of ${listed(['214Bi', '214Pb'])}`);
  check('... the strongest at each energy', [0, 1].map((ask) => nameOf(radium[0].lines.find((l) => l.ask === ask).from)), ['214Bi', '214Pb']);
  says('nzHelpLines', `609.3 and 351.9 keV find ${nameOf(radium[0])}, “via” 214Bi and 214Pb. They do not find 238U`);
  check('... nor do they', radium.map(nameOf), (names) => names.length > 0 && !names.includes('238U'));
  says('nzHelpLines', '234U, 230Th and 226Ra, which live longer than a year, stand between');
  check('... and they do', ['234U', '230Th', '226Ra'].map((n) => state(n).st.ts > Y), [true, true, true]);
}
{
  const typed = /data-on-click="nz:peaksExample" data-text="([^"]*)" data-life="([^"]*)"/.exec(topics.get('help-tasks').html);
  const peaks = PEAKS.read(typed[1]).list;
  const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen'];
  says('help-tasks', `A calibration source has ${NUMBERS[peaks.length]}`);
  const r = PEAKS.explain(rd, idx, { peaks, tol: 1, from: 50, to: 3000, minLifeS: C.LIFE_OPTIONS.find((o) => o.id === typed[2]).life });
  check('... all of which the nuclides of such a source explain', [r.found.map(nameOf).sort(), r.left.length], [['109Cd', '113Sn', '137Cs', '139Ce', '241Am', '57Co', '60Co', '85Sr', '88Y'], 0]);
}
{
  const rad = detailOf(60).nuc[27].rad.find((r) => r.mode === 'B-' && !r.s), scheme = S.scheme(rad, detailOf(60).nuc[28]);
  const p = CO.pairs(scheme, 28).list[0], [one, two] = [p.i, p.j].map((i) => String(scheme.rays[i].row[0]));
  says('help-tasks', `the decay scheme of 60Co. Under the drawing are the γ rays that are given off in one decay, two by two: ${one} and ${two} keV in ${p.p.toFixed(2)} of 100 decays`);
  says('help-tasks', `the energy at which a detector sees the two as one, here ${(Number(one) + Number(two)).toFixed(3)} keV`);
}
{
  const ch = chainOf('238U', { minBranch: 0.1, minHalfLifeS: Y, minIsomerS: Y });
  const names = ch.nodes.map(nameOf);
  says('help-tasks', `set Branches to ≥ 0.1 % and Members to T½ ≥ 1 y. Left are ${names.slice(0, -1).join(', ')} and the stable ${names[names.length - 1]}`);
  check('... the page has those two settings, and the last is stable', [C.BRANCH_OPTIONS.some((o) => o.text === 'branches ≥ 0.1 %'), C.LIFE_OPTIONS.some((o) => o.text === 'T½ ≥ 1 y'), !!ch.nodes[ch.nodes.length - 1].st.st], [true, true, true]);
  says('help-chain', `With members from a year up, 238U goes to 234U via ${listed(via(arrow(ch, '238U', '234U')))}`);
}
{
  const mo = state('99Mo'), ch = chainOf('99Mo', { minIsomerS: 1 }), sys = C.decaySystem(ch);
  const lambda = Math.LN2 / mo.st.ts;
  const start = sys.members.map((nd) => (nd.key === mo.key ? 1 / lambda : 0));
  const day = C.decayAt(sys, start, [AM.readTime('24 h', 'd').s]).A[0];
  const of = (name) => day[sys.members.findIndex((nd) => nd.key === state(name).key)].toFixed(3);
  says('help-tasks', `Of 1 Bq, ${of('99Mo')} Bq of 99Mo is left, and there is ${of('99mTc')} Bq of 99mTc`);
}
{
  const ra = state('226Ra');
  const { lines } = L.spectrum(ra, LIB.taken(idx, ra, '1y'), detailOf, 'g');
  const line = lines.filter((l) => Math.abs(l.e - 609.3) < 0.1).sort((p, q) => q.i - p.i)[0];
  says('help-tasks', `set the menu that says by itself to with daughters under 1 y. For 100 decays of 226Ra, the 609.3 keV line of ${nameOf(line.from)} then has ${Math.round(line.i)}`);
  const daughters = [...new Set(lines.filter((l) => l.i > 1).map((l) => nameOf(l.from)))];
  says('nzHelpRadiation', 'With those that live less than a year, 226Ra has the lines of 214Pb and 214Bi');
  check('... and it has', ['214Pb', '214Bi'].filter((n) => !daughters.includes(n)), none);
}
{
  const typed = /<code>(60Co [^<]*)<\/code>/.exec(topics.get('help-tasks').html)[1];
  check('the names the Help has typed into the list of nuclides are read', LIB.names(typed, idx).list.map(nameOf), typed.split(' '));
}

/* Notation */
{
  /* A value as the page writes it, and what the Help says it means: the uncertainty in the value's last figures. */
  const cs = C.halfLifeParts(state('137Cs').st), co = C.halfLifeParts(state('60Co').st), at = C.halfLifeParts(state('190At').st);
  const spread = (v, u) => (Number(u) * 10 ** -(v.split('.')[1] || '').length).toFixed((v.split('.')[1] || '').length);
  says('help-terms', `${cs.value} ${cs.unit} ${cs.unc} ${cs.value} ± ${spread(cs.value, cs.unc)} years`);
  says('help-terms', `${co.value} ${co.unit} ${co.unc} is ${co.value} ± ${spread(co.value, co.unc)} days`);
  says('help-terms', `${at.value} ${at.unit} +${at.plus} −${at.minus} An uncertainty that is larger one way than the other: here ${spread(at.value, at.plus)} up and ${spread(at.value, at.minus)} down`);
  const beta = detailOf(137).nuc[55].rad.find((r) => r.mode === 'B-').b.map((b) => ({ level: b[5], logft: b[6] }));
  const level = Number(state('137mBa').st.e);
  says('help-terms', `It is ${Number(beta.find((b) => Math.abs(Number(b.level) - level) < 0.1).logft).toFixed(1)} for 137Cs to 137mBa`);
}
{
  /* Each way of writing that is explained is met with in the release: 1 of its mass numbers in 7 is looked through. */
  const seen = { spin: 0, parity: 0, x: 0, square: 0, round: 0, syst: 0, calc: 0 };
  for (let a = 60; a <= 253; a += 7) {
    for (const nuc of Object.values(detailOf(a).nuc)) {
      for (const l of nuc.lv || []) { if (/^0\.0\+X$/.test(l[0])) seen.x++; if (l[2] === '(5/2+)') seen.spin++; if (l[2] === '(3/2)-') seen.parity++; }
      for (const g of nuc.gm || []) { if (g[5] === '[E2]') seen.square++; if (g[5] === '(E2)') seen.round++; }
    }
  }
  for (const n of idx.list) for (const i of [1, 3, 5, 7]) { const u = String((n.q || [])[i] || '').toUpperCase(); if (u === 'SY') seen.syst++; if (u === 'CA') seen.calc++; }
  check('each way of writing in the table of notation is met with', Object.entries(seen).filter(([, n]) => !n), none);
  const keys = ['1977We02', '1963Sc14'];
  const named = (key) => [137, 60].some((a) => Object.values(detailOf(a).nuc).some((nuc) => (nuc.ds || []).some((d) => String(d[2] || '').toUpperCase().includes(key.toUpperCase()))));
  check('the papers whose keys the Help shows are ones that data sets name', [keys.every(named), keys.filter((k) => ![...topics.values()].some((t) => t.text.includes(k)))], [true, []]);
}

/* The chart, the Nuclide tab and the chain */
{
  const magic = /const MAGIC = \[([^\]]*)\]/.exec(SCRIPTS.join('\n'))[1].split(',').map((x) => x.trim());
  says('help-chart', `the magic numbers ${listed(magic)}`);
  const has = (id) => !!C.COLOUR_MODES[id];
  check('the chart is coloured by what the Help lists', [['halflife', 'mode', 'qb', 'qe', 'qa', 'q2b', 'qbn', 'sn', 'sp', 's2n', 's2p', 'e2', 'year'].every(has), Object.keys(C.COLOUR_MODES).length], [true, 13]);
}
{
  const cs = state('137Cs');
  says('help-nuclide', '137Cs has next to no photons, since the 661.7 keV γ ray is that of 137mBa');
  check('... and it has not', [cs.st.emit[2] < 1e-3 * cs.st.emit[1], Math.abs(Number(state('137mBa').st.e) - 661.7) < 0.05], [true, true]);
  const hour = arrow(chainOf('137Cs', { minHalfLifeS: 3600, minIsomerS: 3600 }), '137Cs', '137Ba');
  says('help-chain', `with members from an hour up, 137Cs goes to 137Ba by one arrow of ${hour.pct} %, and ${hour.skippedPct.toFixed(1)} % of it is through ${listed(hour.skipped.map((s) => C.asciiText(s.name)))}`);
  const up = chainOf('226Ra', { up: true });
  says('help-chain', `226Ac comes to 226Ra by its ${arrow(up, '226Ac', '226Ra').pct.toFixed(0)} % of electron capture, and its β⁻ decay to 226Th is left out`);
  check('... it has that other way, and the chain up from 226Ra has not', [feeds('226Ac', '226Th') > 50, up.nodes.some((nd) => nd.key === state('226Th').key), arrow(up, '226Ac', '226Ra').mode], [true, false, 'EC']);
  const settings = SET.fresh();
  says('help-chain', `${C.LIFE_OPTIONS.find((o) => o.id === settings.chainOpt.life).text.replace(/^a/, 'A')} is what the page begins with`);
  says('nzHelpScheme', 'so that the two ways 40K decays are in one drawing');
  check('... which it does, to an element on each side', [feeds('40K', '40Ca') > 0, feeds('40K', '40Ar') > 0], [true, true]);
}

/* Levels, radiation, data sets */
{
  const cs = detailOf(137).nuc[55], g = cs.gm.find((x) => x[1] === '455.490');
  says('nzHelpRadiation', `γ ${g[1]} ${g[2]} (${g[3]}) ${g[5]} → ${cs.lv[g[10]][0]}`);
  const examples = [...topics.get('nzHelpRadiation').html.matchAll(/<code>([^<]*(?:&lt;)?[^<]*)<\/code>/g)].map((m) => decoded(m[1]));
  const det = { lv: [['0.0', '', '2+', 'STABLE'], ['550', '', '4+', '2 NS'], ['1147.0', '', '(1,2)+', '0.5 NS'], ['1200', '', '3-', '1 PS']], gm: [[3, '1147.2', '', '100']] };
  const finds = (t) => { const r = SEL.levels(det, t); return r && [[...r.levels].sort(), [...r.gammas]]; };
  for (const [text, want, what] of [
    ['1147', [[2, 3], [0]], 'the level at that energy, and the one a γ ray of it leaves'],
    ['500-600', [[1], []], 'what lies between'],
    ['2+', [[0, 2], []], 'the levels that may have that spin and parity'],
    ['1 ns', [[0, 1], []], 'those that live that long or longer'],
    ['< 1 ns', [[2, 3], []], 'those that live shorter'],
  ]) check(`Find on the Levels tab, ${text}: ${what}`, [examples.includes(text), finds(text)], [true, want]);
  const both = detailOf(108).nuc[49].rad.find((r) => r.s === -1);
  says('nzHelpRadiation', `Two isomers may have been measured together, as 108In and 108mIn were in ${both.dsid}`);
  check('... it is of the two of them', both.par.map((p) => p[0]), [0, 1]);
  const lead = detailOf(206).nuc[82].rad.find((r) => r.s === -1);
  const [, e, , , life] = lead.par[0], [v, unit] = life.split(' ');
  says('nzHelpRadiation', `such as that of 206Pb at ${Math.round(Number(e))} keV, which lives ${v} ${unit.toLowerCase()}`);
}

/* Finding, and the inventory */
{
  const y = (t) => SEL.time(t) / Y;
  check('the half-lives and elements typed in the Help are read as it says', [
    ['30 d', '5.3 h', '2.1 My', 'Cs Ba', '57-71', '661,7'].filter((t) => !topics.get('nzHelpLines').html.includes(`<code>${t}</code>`)),
    [y('30 d') * 365.2422, y('5.3 h') * 365.2422 * 24, y('2.1 My') / 1e6, y('10')].map((x) => +x.toFixed(3)),
    [...SEL.elements('Cs Ba').set], SEL.elements('57-71').set.size, L.energies('661,7').list,
  ], [[], [30, 5.3, 2.1, 10], [55, 56], 15, [661.7]]);
  const fission = SEL.select(idx, { decay: 'sf', share: 1 }).map(nameOf);
  says('nzHelpLines', 'Spontaneous fission in 1 % or more finds 252Cf');
  check('... and it does, and not 238U', [fission.includes('252Cf'), fission.includes('238U')], [true, false]);
  const { list } = AM.readList('Cs-137 5 MBq', idx, 'Bq');
  says('help-inventory', 'Type or paste them one on each line: Cs-137 5 MBq');
  check('... which is read as that much of it', list.map((x) => [nameOf(x), x.v, x.unit]), [['137Cs', 5, 'MBq']]);
}

/* Trends */
{
  const at = (name, what) => { const s = state(name); return T.valueOf(idx, s.z, s.a, what).v; };
  const mev = (keV) => (keV / 1000).toFixed(1);
  const line = (way, no, what) => T.along(idx, way, no, what).filter((p) => p.value && !p.value.doubt);
  says('help-tasks', `After 132Sn it takes a step down, from ${mev(at('132Sn', 's2n'))} MeV to ${mev(at('134Sn', 's2n'))} MeV two neutrons on: with ${T.placeOf('isotopes', 50, 132)} neutrons a shell is full`);
  const step = (z, n) => { const [p, q] = [n, n + 2].map((m) => T.valueOf(idx, z, z + m, 's2n')); return p && q ? p.v - q.v : NaN; };
  says('help-tasks', 'It sinks evenly with each pair of neutrons that is added');
  check('... up to there: by less than a fifth of that step', Array.from({ length: 15 }, (_, i) => step(50, 52 + 2 * i)).filter(Number.isFinite), (steps) => steps.length > 10 && steps.every((d) => d > 0 && d < step(50, 82) / 5));
  const next = T.beside(idx, 'isotopes', 50, 's2n');
  says('help-tasks', `Tick the box with ${listed(next.map((z) => T.tagged('isotopes', z)))}`);
  check('... which take the step at the same place', next.map((z) => step(z, 82) > 3 * step(z, 78)), Array(4).fill(true));
  says('help-trends', `${Math.round(at('132Sn', 'e2'))} keV for 132Sn, and low where nuclei are far from round, ${Math.round(at('238U', 'e2'))} keV for 238U`);
  says('help-trends', `In ${LABEL} there are ${V.doubts(idx)} such Q-values and separation energies`);
  const { q } = state('177Au').nuc, about = V.doubtful(idx, 79, 177, 'qa').about;
  says('help-trends', `The Q(α) of 177Au, for one, is given as ${q[6]} keV, where the neighbours tell of about ${(Math.round(about / 100) * 100).toLocaleString('en')}`);

  /* The rules that it tells of, along every line of the chart. */
  const median = (list) => list.slice().sort((p, r) => p - r)[list.length >> 1];
  for (const [what, way, from, to] of [['s2n', 'isotopes', 20, 92], ['s2p', 'isotones', 20, 150]]) {
    const usual = [], past = [];
    for (let no = from; no <= to; no++) { const m = new Map(line(way, no, what).map((p) => [p.at, p.value.v])); for (const [k, v] of m) if (k % 2 === 0 && m.has(k + 2)) (T.MAGIC.includes(k) ? past : usual).push(v - m.get(k + 2)); }
    check(`${what} along ${way}: less with each pair, and ${(median(past) / median(usual)).toFixed(1)} times the usual step past a full shell`, [usual.concat(past).filter((d) => d < 0).length / usual.length < 0.02, median(past) > 2 * median(usual)], [true, true]);
  }
  const above = (what, way, from, to, odd) => { let n = 0, more = 0; for (let no = from; no <= to; no += way === 'isobars' ? 2 : 1) { const m = new Map(line(way, no, what).map((p) => [p.at, p.value.v])); for (const [k, v] of m) if (k % 2 === odd && m.has(k - 1) && m.has(k + 1)) { n++; if (v > (m.get(k - 1) + m.get(k + 1)) / 2) more++; } } return [n > 500, n - more]; };
  check('S(n) along isotopes: a neutron with a partner is held harder, everywhere', above('sn', 'isotopes', 8, 100, 0), [true, 0]);
  check('Q(β⁻) along isobars with an even mass number: an odd Z has more, everywhere', above('qb', 'isobars', 16, 256, 1), [true, 0]);
  const wrong = [];
  let looked = 0;
  for (let a = 15; a <= 209; a += 2) {
    const p = line('isobars', a, 'qb'), stable = p.filter((x) => x.stable).map((x) => x.at);
    if (p.some((x, i) => i && x.value.v >= p[i - 1].value.v)) wrong.push(`${a} rises`);
    if (!stable.length) continue;
    looked++;
    if (p.some((x) => (x.at >= Math.max(...stable) ? x.value.v >= 0 : x.at < Math.min(...stable) && x.value.v <= 0))) wrong.push(`${a} is not below zero from the stable one on`);
  }
  check('... with an odd one it falls all the way, and is below zero from the stable one on', [looked > 90, wrong], [true, []]);
  /* Decades of half-life for each step, from the first unstable one to the last on either side of the stable ones. */
  const rate = (way, from, to) => {
    const out = [];
    for (let no = from; no <= to; no++) {
      const p = line(way, no, 'halflife'), stable = p.filter((x) => x.stable).map((x) => x.at);
      for (const side of stable.length ? [-1, 1] : []) {
        const far = p.filter((x) => (side < 0 ? x.at < Math.min(...stable) : x.at > Math.max(...stable)));
        if (side < 0) far.reverse();
        if (far.length > 3) out.push(Math.log10(far[0].value.v / far[far.length - 1].value.v) / Math.abs(far[0].at - far[far.length - 1].at));
      }
    }
    return median(out);
  };
  const [bars, topes] = [rate('isobars', 40, 209), rate('isotopes', 18, 83)];
  check(`half-lives shrink by ${bars.toFixed(2)} powers of ten a step along isobars, and by ${topes.toFixed(2)} along isotopes`, [bars > 0.7 && bars < 1.4, topes < 0.7 * bars], [true, true]);
}

/* Databases and citing */
{
  const { releases } = load('nndc.js');
  const year = (r) => 2000 + Number(r.id.slice(0, 2));
  says('help-databases', `every release in the NNDC ENSDF archive, back to ${Math.min(...releases.map(year))}`);
  const oneFile = releases.filter((r) => r.files.length === 1);
  const since = Math.max(...releases.filter((r) => r.files.length > 1).map(year)) + 1;
  says('help-databases', `Releases from ${since} on are one zip file. Most earlier ones are in parts by mass number`);
  const earlier = releases.filter((r) => year(r) < since);
  check('... and most are', earlier.filter((r) => !oneFile.includes(r)).length > earlier.length / 2, true);
  const [, , , aut, cit] = state('137Cs').nuc.ev;
  says('help-cite', `For 137Cs that is ${CITE.evaluation({ authors: aut, cit }).replace(/\.$/, '')}`);
  says('help-cite', CITE.database(idx.summary.release));
  says('help-cite', `Chart of Nuclides, Kvot AB, https://kvotab.se/ensdf.html, with ${LABEL}`);
}

/* Where the numbers come from */
{
  /* The states that live long and that the evaluators did not flag. */
  const y90 = state('90mY').st, rb90 = state('90mRb').st;
  says('help-numbers', `in ${LABEL} the ${C.halfLifeText(y90)} isomer of 90Y and the ${C.halfLifeText(rb90)} isomer of 90Rb carry no flag, and both decay by β⁻ as well as by IT`);
  check('... no flag, and both ways', [y90, rb90].map((st) => [!!st.ms, st.br.map((b) => b[0]).sort()]), Array(2).fill([false, ['B-', 'IT']]));
  says('help-numbers', `So 234Th feeds 234mPa by ${feeds('234Th', '234mPa').toFixed(2)} %, 99Mo feeds 99mTc by ${feeds('99Mo', '99mTc').toFixed(1)} %, and 137Cs feeds 137mBa by ${feeds('137Cs', '137mBa').toFixed(1)} %`);
  const bi = detailOf(212).nuc[83], near = bi.lv.find((l) => l[0] === '238.632'), iso = state('212mBi').st;
  says('help-numbers', `212Pb feeds a level of 212Bi at ${Number(near[0]).toFixed(1)} keV that lives picoseconds and lies within a keV of the ${Number(C.halfLifeParts(iso).value)}-minute isomer`);
  check('... picoseconds, and within a keV', [/ PS$/.test(near[3]), Math.abs(Number(iso.e) - Number(near[0])) < 1], [true, true]);
}
{
  let ground = 0, isomers = 0;
  const own = [];
  for (const n of idx.list) n.s.forEach((s, k) => { if ((s.br || []).some((b) => b[3] === 2)) { if (k) isomers++; else { ground++; own.push(nameOf({ z: n.z, a: n.a, k })); } } });
  says('help-numbers', `in ${LABEL} for ${ground} ground states, 127Te and 128La among them, and ${isomers} isomers`);
  check('... and those two are', ['127Te', '128La'].filter((n) => !own.includes(n)), none);
  const fm = state('251Fm').st;
  says('help-numbers', `251Fm lists its ${fm.br.find((b) => b[0] === 'A')[1]} % of α decay, and not its electron capture`);
  check('... which the page infers', fm.br.filter((b) => b[3] === 1).map((b) => b[0]), ['EC+B+']);
  const fr = state('210Fr').st, sets = detailOf(210).nuc[87].rad.filter((r) => r.mode === 'A').map((r) => Math.round(100 * (Number(r.br) > 1.5 ? Number(r.br) / 100 : Number(r.br))));
  says('help-numbers', `the α decay of 210Fr by ${fr.br.find((b) => b[0] === 'A')[1]} %, not ${sets[0]} %`);
  const y91 = state('91mY').st;
  says('help-numbers', `so the β⁻ decay of 91mY, under ${y91.br.find((b) => b[0] === 'B-')[1]} % beside about ${y91.br.find((b) => b[0] === 'IT')[1]} % of isomeric transition, counts for nothing`);
  check('... an upper limit, beside an approximate value', y91.br.map((b) => [b[0], b[4]]), [['IT', '~'], ['B-', '<']]);
  says('help-numbers', 'has a ≥: 120mI is one. Where the data do not tell at all, as for 132Pr, or all decays are fission, as those of 256Cf, none is given');
  check('... and they are so', [state('120mI').st.emitx & 1, state('132Pr').st.emit, state('256Cf').st.emit, state('256Cf').st.br.find((b) => b[0] === 'SF')[1]], [1, undefined, undefined, 100]);
}

/* Limits of the data */
{
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const dates = idx.shown.map((n) => n.ev && n.ev[1]).filter((d) => /^\d{6}$/.test(d)).sort();
  const half = dates[Math.ceil(dates.length / 2) - 1];
  says('help-checks', `In ${LABEL} half of the nuclides were last entered in ${MONTHS[Number(half.slice(4)) - 1]} ${half.slice(0, 4)} or before, the oldest in ${dates[0].slice(0, 4)}`);
  let values = 0, notMeasured = 0, states = 0, uncertain = 0;
  for (const n of idx.shown) {
    for (const i of [0, 2, 4, 6]) {
      if (!String((n.q || [])[i] || '').trim()) continue;
      values++;
      if (/^(?:SY|CA)$/i.test(String(n.q[i + 1] || '').trim())) notMeasured++;
    }
    for (const s of n.s) { states++; if (s.j && (!/^\d+(?:\/2)?[+-]$/.test(s.j))) uncertain++; }
  }
  says('help-checks', `In ${LABEL} more than a quarter of the Q-values and separation energies are from systematics or calculated, and more than a third of the states have a spin or parity that is not certain`);
  check(`... ${(100 * notMeasured / values).toFixed(1)} % of ${values} values, and ${(100 * uncertain / states).toFixed(1)} % of ${states} states`, [notMeasured / values, uncertain / states], ([q, j]) => q > 0.25 && q < 0.33 && j > 1 / 3 && j < 0.45);
}

/* ---------------------------------------------------------------- 4 */
console.log('\n4. The page’s own parts');
{
  /* What stands in <b> or <i> in the Help and is the name of a control: the page has to have it by that name. */
  const CONTROLS = ['Find nuclides', 'Intensity', 'Half-life', 'Measured from', 'Half-life at least', 'Chain', 'Branches', 'Members', 'Direction', 'Save', 'Show on chart', 'Show all',
    'Values at', 'Show', 'Run through', 'When is a value reached?', 'Integrated over time', 'By dates', 'Inventory of', 'the chain on show', 'several nuclides', 'Add to my list', 'Database', 'Colour by', 'State',
    'Zoom in to read', 'Start the chain here', 'End the chain here', 'γ rays', 'Find', 'Open ENSDF…', 'Opened…', 'Copy link', 'Print…', 'Report a problem', 'Load the page again', 'Try again', 'Forget',
    'grid', 'series', 'parents', 'daughters', 'isotopes', 'isotones', 'isobars', 'by itself', 'any', 'Nuclides listed', 'At NNDC: download, then open', 'Evaluation date', 'Elsewhere', 'Specific activity', 'Decay heat', 'Energy per decay', 'To cite'];
  const marked = new Set([...HELP.matchAll(/<(b|i)>([\s\S]*?)<\/\1>/g)].map((m) => plain(m[2]).replace(/\.$/, '')));
  check('each control listed in this test is one the Help names', CONTROLS.filter((c) => !marked.has(c)), none);
  const there = decoded(REST).toLowerCase();
  check('... and is in the page by that name', CONTROLS.filter((c) => !there.includes(c.toLowerCase())), none);
  check('a menu that the Help has the reader set by its words has them', ['with daughters under', 'a whole spectrum', 'my list of nuclides', 'differences'].filter((c) => !there.includes(c)), none);
}
{
  const quoted = [...topics.get('help-trouble').html.matchAll(/“([^”]+)”/g)].map((m) => decoded(m[1]));
  const lit = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  check(`each of the ${quoted.length} messages explained under When something goes wrong is one the page gives`, [quoted.length > 6, quoted.filter((q) => !new RegExp(q.split(/ ?… ?/).map(lit).join('[\\s\\S]{0,60}?'), 'i').test(REST))], [true, []]);
}
{
  check('the limits are the page’s: energies, peaks, nuclides', [L.MAX_ENERGIES, PEAKS.MOST, SET.MOST_OWN], [6, 100, 60]);
  says('nzHelpLines', 'With several, up to six, a nuclide is listed only if it has a line at every one');
  says('nzHelpLines', `Type or paste up to ${PEAKS.MOST} peaks`);
  says('nzHelpLines', `Up to ${SET.MOST_OWN} nuclides that you put together yourself`);
  says('help-trouble', 'Files of more than 1 GB together are not read');
  check('... and that is the most the page reads', /kvotFileTooLarge\([^;]*1024 \* 1024 \* 1024\)/.test(SCRIPTS.join('\n')), true);
}
{
  /* The table of what Save has: a row for each menu, with a picture where the menu has one. */
  const PLACE = { Chart: 'chart', 'Decay chain': 'chain', 'Decay scheme': 'scheme', 'Find nuclides': 'found', Nuclide: 'nuclide', Levels: 'levels', Radiation: 'radiation', 'Data sets': 'datasets', Inventory: 'inventory', Trends: 'trends' };
  const rows = [...topics.get('help-files').html.matchAll(/<th scope="row">([^<]*)<\/th><td>([^<]*)<\/td>/g)].map((m) => [m[1], PLACE[m[1]], /\ba picture\b/.test(m[2]), /\ba table\b/.test(m[2])]);
  const menus = [...PAGE.matchAll(/data-save="(\w+)"/g)].map((m) => m[1]);
  check('the table of what Save has goes through the page’s menus', rows.map((r) => r[1]), menus);
  const given = (place) => { const text = SCRIPTS.find((s) => s.includes(`saves('${place}', {`)) || ''; const at = text.indexOf(`saves('${place}', {`); const next = text.indexOf("\n  saves('", at + 1); const end = text.indexOf('\n  });', at); const one = text.slice(at, next > 0 && next < end ? next : end); return [/\bpicture\b/.test(one), /\btables\b/.test(one)]; };
  check('... with a picture and a table where they have one', rows.map(([, place, picture, table]) => [place, picture, table]), rows.map(([, place]) => [place, ...given(place)]));
}

console.log(`\n${checks - failures.length} of ${checks} checks pass`);
if (failures.length) {
  console.log('FAILED:\n  ' + failures.join('\n  '));
  process.exitCode = 1;
}
