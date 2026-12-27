/* The words of tangent.html (tangent-words.js), in Node:

     node tangent/tests/test-words.js

   Both languages say the same things: the same keys, the same names in
   braces, a help of the same parts. Every word the page asks for is there,
   and every word there is, is asked for. (The keys the page puts together,
   'mode_' and a game's name say, are put together here too, from the lists
   the page goes by.) And what a text may not have: a name in braces that no
   one fills in, straight quotation marks, blanks at its ends, the page's own
   history.
*/
'use strict';

const fs = require('fs');
const path = require('path');
const G = require('../js/tangent-game.js');
const T = require('../js/tangent-steps.js');
const { WORDS, HELP, HELP_PARTS } = require('../js/tangent-words.js');
const { check, part, run } = require('./harness.js');

const ROOT = path.resolve(__dirname, '../..');
const page = fs.readFileSync(path.join(ROOT, 'tangent.html'), 'utf8'), code = fs.readFileSync(path.join(ROOT, 'tangent/js/tangent.js'), 'utf8');
const book = fs.readFileSync(path.join(ROOT, 'tangent/js/tangent-book.js'), 'utf8');
const LANGS = Object.keys(WORDS);
const keys = Object.keys(WORDS.en);
const names = (s) => (String(s).match(/\{\w+\}/g) || []).sort().filter((n, k, a) => a.indexOf(n) === k).join('');
const with2 = (list, ends) => list.flatMap(k => ends.map(e => k + e));

/* The keys the page puts together, each from what it goes by. */
const WAYS = [{ buttons: 1, hold: false }, { buttons: 1, hold: true }, { buttons: 2, hold: false }, { buttons: 2, hold: true }];
const steps = [...new Set(WAYS.flatMap(w => T.list(w)))], DID = [...new Set([...book.matchAll(/out\.push\(\['(\w+)'/g)].map(m => m[1]))];
const TITLES = [...new Set([...book.matchAll(/'(comeback|streak|near|bouncy|bumper|quick|calm)'/g)].map(m => m[1]))];
const MADE = [
  ...with2(['mode_', 'desc_'], G.MODES.concat('mix')), ...with2(['shape_'], ['circle', 'square', 'triangle', 'diamond', 'star', 'hexagon', 'plus', 'cross']),
  ...with2(['mouse', 'click'], [0, 1, 2, 3, 4]), ...with2(['teamName'], [0, 1]), ...with2(['up_'], G.EXTRAS), ...with2(DID.map(k => 'did_' + k), ['', '1']),
  ...with2(['ti_', 'tw_'], TITLES), ...with2(['ctl1', 'ctl2'], ['tap', 'hold']), 'ctl_slow', 'ctl_fast', ...with2(['do', 'hold', 'left', 'right'], ['Keys', 'Touch', 'Both']),
  ...with2(['st_'], steps), ...with2(['good_'], ['circle', 'let', 'straight', 'stars', 'spheres', 'duel']), ...with2(['leadTouch', 'leadKeys', 'leadTryTouch', 'leadTryKeys'], ['', '2']),
];

part('both', () => {
  check('two languages', LANGS, ['en', 'sv']);
  check('the same keys in both', LANGS.map(l => Object.keys(WORDS[l]).filter(k => !(k in WORDS.en)).concat(keys.filter(k => !(k in WORDS[l])))), [[], []]);
  check('... with the same names to fill in', keys.filter(k => names(WORDS.en[k]) !== names(WORDS.sv[k])), []);
  const SAME = ['mode_race', 'shape_plus', 'version'];   // the same word in both
  check('... none left in English', keys.filter(k => WORDS.en[k] === WORDS.sv[k] && !SAME.includes(k) && /[a-z]{4}/i.test(WORDS.en[k].replace(/\{\w+\}/g, ''))), []);
  const shape = (v) => (Array.isArray(v) ? v.map(shape) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v);
  check('the help has the same parts in both, as much in each', JSON.stringify(shape(HELP.en)) === JSON.stringify(shape(HELP.sv)), true);
  check('... the parts there are, no more', LANGS.map(l => Object.keys(HELP[l]).sort().join()), Array(2).fill(HELP_PARTS.slice().sort().join()));
  check('... and a text and a tip for every game', LANGS.map(l => G.MODES.concat('mix').filter(m => G.MODES.includes(m) && !(HELP[l].games.games[m] || []).every(Boolean))), [[], []]);
});

part('used', () => {
  const quoted = new Set([...code.matchAll(/'([A-Za-z]\w*)'/g)].map(m => m[1])), marked = [...page.matchAll(/data-t(?:-label|-name)?="(\w+)"/g)].map(m => m[1]);
  check('every word the page is marked with is there', marked.filter(k => !(k in WORDS.en)), []);
  const asked = [...code.matchAll(/\bt\('(\w+)'(?=[,)])/g)].map(m => m[1]).concat([...code.matchAll(/\bt\([^'()]*\? '(\w+)' : '(\w+)'/g)].flatMap(m => [m[1], m[2]]), [...code.matchAll(/(?:asking\([^,]*|oops\(|why_|\[)'(why_\w+|oops\w+)'/g)].map(m => m[1]));
  check(`every word the code asks for is there (${asked.length} times)`, [...new Set(asked)].filter(k => !(k in WORDS.en)), []);
  check('... and every one it puts together', MADE.filter(k => !(k in WORDS.en)), []);
  const used = new Set([...marked, ...MADE]);
  check('every word there is, is used', keys.filter(k => !used.has(k) && !quoted.has(k)), []);
  // and what stands in the page before the script has filled it in says the same
  const said = [...page.matchAll(/<(\w+)[^>]*data-t="(\w+)"[^>]*>([^<]*)</g)].filter(m => m[3].replace(/&amp;/g, '&').replace(/&rsquo;/g, '’') !== WORDS.en[m[2]]).map(m => [m[2], m[3]]);
  check('the page itself has the English words, for a browser that has not yet run it', said, []);
});

part('texts', () => {
  const all = [];
  const walk = (v, at) => { if (typeof v === 'string') all.push([at, v]); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, at + '.' + k); };
  walk(WORDS, 'words'); walk(HELP, 'help');
  const having = (re) => all.filter(([, s]) => re.test(s)).map(([at]) => at);
  check(`none is empty or has blanks at its ends or twice running (${all.length} texts)`, having(/^$|^\s|\s$| {2}/), []);
  check('no straight quotation mark or apostrophe, no three dots', having(/["']|\.\.\./), []);
  check('no long dash', having(/[\u2013\u2014]/), []);
  check('no name in braces in the help, which fills none in', all.filter(([at, s]) => at.startsWith('help') && /[{}]/.test(s)).map(q => q[0]), []);
  check('no pair of ** without its other half', all.filter(([, s]) => (s.match(/\*\*/g) || []).length % 2).map(q => q[0]), []);
  check('nothing of what the page was before', having(/\b(now also|no longer|new in|used to|previously|nytt i|numera|tidigare|inte längre)\b/i), []);
});

run(__filename);
