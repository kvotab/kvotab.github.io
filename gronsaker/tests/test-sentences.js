/*
  How well the field reads what families write: 2,801 everyday sentences, each
  with the reading that is wanted, in sentences.json. They are messages typed
  with a thumb, speech that a phone takes down, and all that somebody did not
  eat. Seven hundred of them were written, and read twice, by others than
  whoever built the reader; nearly as many were written by its builder, and read
  again by others, who did not see what was wanted. The last fourteen
  hundred were written by whoever mended it, and read again by nobody. The others
  say how good the reader is; these say, like test-text.js, that it does what
  it was made to do.

  The reader has been mended by means of them, so nearly all of them go right.
  What it makes of a sentence that it has never seen is another matter: of three
  hundred such, written by others, it read 266 as they were meant, nearly nine
  in ten. Of 347 that whoever had mended it wrote afterwards it read 309 so at
  the first reading, and 18 wrongly.

  Run: node gronsaker/tests/test-sentences.js            does everything go right that did before?
       node gronsaker/tests/test-sentences.js --show     and what goes wrong, and how

  One sentence:
    { "f": "A", "t": "Alla åt gurka men inte Nils", "w": { "gurka": "Mamma Pappa Elsa" } }
      f      the family, one of FAMILIES below
      t      what is written
      w      what is wanted: a sort, and the names of those who had it; "alla" is the whole family
    and where it is needed
      d      dishes, in the same way, that are given back as dishes
      q      words that have to be asked about, in small letters
      n      notes that have to come: ["potatis"]
      day    the day that is spoken of, as read() gives it
      when   ... or what says that it was another day, and not which: "i helgen"; wherever that is not here nobody may be asked for the day
      now    those who are ticked
      calls  how somebody is called: { "barnen": "Elsa Nils", "jag": "Mamma" }
      ok     other readings that are as good
      why    a few words, where it is not plain
*/
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const V = require('../js/gronsaker-veg.js'), T = require('../js/gronsaker-text.js');

const FAMILIES = { A: ['Mamma', 'Pappa', 'Elsa', 'Nils'], B: ['Mamma', 'Eva', 'Oliver'], C: ['Sara', 'Johan', 'Maja', 'Ebba', 'Vincent'], D: ['Karin'], E: ['Mormor', 'Olle', 'Alma'], F: ['Anna-Karin', 'Lasse', 'My', 'Bo'], G: ['Mamma Eva', 'Mamma Lisa', 'Sixten'] };
const LIST = JSON.parse(fs.readFileSync(path.join(__dirname, 'sentences.json'), 'utf8'));

/*
  What is not read as it should be, by the first words of the sentence. When one
  of them comes right it is taken away from here; none is added without a good
  reason. A wrong reading that looks right is the worst, so those are counted.
*/
const KNOWN = [
  'mellanmål på jobbet: morot o hummus',             // of Pappa nothing is known
  'Gurkan gick hem hos alla, tomaten bara hos',      // "hos Elsa" is where one was, but for this way of saying that it was liked
  'Nils klass var på bondgård',                      // asks who "de" are
];
const MOST_WRONG = 1;

let n = 0;
const ok = (value, message) => { n++; assert.ok(value, message); };

/** "Elsa Nils" -> ['Elsa', 'Nils']; a name may be a part of another one. */
function names(family, some) {
  if (some === 'alla') return family.slice();
  let left = ` ${some} `;
  const got = [];
  for (const name of [...family].sort((a, b) => b.length - a.length)) if (left.includes(` ${name} `)) { got.push(name); left = left.replace(` ${name} `, ' '); }
  assert.equal(left.trim(), '', `nobody in the family is called ${left}`);
  return family.filter(name => got.includes(name));
}

/** What the reader makes of a sentence, and how good that is. */
function judge(it) {
  const family = FAMILIES[it.f], people = family.map((name, i) => ({ id: 'p' + i, name })), ids = some => names(family, some).map(name => 'p' + family.indexOf(name));
  const calls = Object.fromEntries(Object.entries(it.calls || {}).map(([word, some]) => [word, ids(some)]));
  const r = T.read(it.t, { family: people, now: it.now ? ids(it.now) : people.map(m => m.id), calls });
  const each = list => list.flatMap(x => x.who.map(id => `${x.id}: ${family[+id.slice(1)]}`)), got = [...each(r.list), ...each(r.dishes)], asked = r.unknown.map(u => u.word);
  const readings = [it, ...(it.ok || [])].map(o => {
    const want = Object.entries({ ...o.w, ...o.d }).flatMap(([id, some]) => names(family, some).map(name => `${id}: ${name}`)), ask = o.q || [];
    return { extra: got.filter(x => !want.includes(x)), gone: want.filter(x => !got.includes(x)), needless: asked.filter(w => !ask.includes(w)), unasked: ask.filter(w => !asked.includes(w)) };
  });
  const cost = o => o.extra.length * 9 + o.gone.length * 3 + o.unasked.length * 3 + o.needless.length, best = readings.sort((a, b) => cost(a) - cost(b))[0];
  const day = !it.day || JSON.stringify(r.days.map(({ past, ...d }) => d)) === JSON.stringify([it.day]), notes = (it.n || []).every(id => r.notes.some(x => x.id === id)), when = (it.when || '') === (r.days.length ? '' : r.when.join());
  // wrong: somebody has what they did not have. lost: something is missing, and nothing is said of it. asks: it is asked about. nags: all is right, but for a needless question.
  const how = best.extra.length ? 'wrong' : best.gone.length ? (asked.length ? 'asks' : 'lost') : best.unasked.length || !day || !notes || !when ? 'lost' : best.needless.length ? 'nags' : 'right';
  return { how, best, got, asked, day, notes, when };
}

// The sentences themselves are in order.
const sorts = new Set([...V.VEG, ...V.DISHES].map(x => x.id)), noted = new Set(V.NOTES.map(x => x.id));
for (const it of LIST) {
  ok(FAMILIES[it.f] && it.t.trim(), `a family and a sentence: ${JSON.stringify(it)}`);
  for (const o of [it, ...(it.ok || [])]) {
    for (const id of Object.keys({ ...o.w, ...o.d })) ok(sorts.has(id), `”${it.t}”: there is no ${id}`);
    for (const id of o.n || []) ok(noted.has(id), `”${it.t}”: there is no note ${id}`);
    for (const word of o.q || []) ok(it.t.toLowerCase().includes(word), `”${it.t}”: ”${word}” is not in it`);
  }
}

const sum = { right: 0, nags: 0, asks: 0, lost: 0, wrong: 0 }, worse = [], better = [], used = new Set();
for (const it of LIST) {
  const r = judge(it), known = KNOWN.find(k => it.t.startsWith(k));
  n++; sum[r.how]++;
  if (known) used.add(known);
  if (r.how !== 'right' && !known) worse.push(`${r.how}: ${JSON.stringify(it.t)}  ${[r.best.extra.length ? 'too much ' + r.best.extra.join(', ') : '', r.best.gone.length ? 'missing ' + r.best.gone.join(', ') : '', r.best.needless.length ? 'asks about ' + r.best.needless.join(', ') : '', r.best.unasked.length ? 'does not ask about ' + r.best.unasked.join(', ') : '', r.day ? '' : 'another day', r.when ? '' : 'asks for the day, or does not', r.notes ? '' : 'no note'].filter(Boolean).join('; ')}`);
  if (r.how === 'right' && known) better.push(known);
  if (process.argv.includes('--show') && r.how !== 'right') console.log(`${r.how.padEnd(5)} ${it.f}${it.now ? ' (' + it.now + ')' : ''} ${JSON.stringify(it.t)}\n        too much: ${r.best.extra.join(', ') || '-'}   missing: ${r.best.gone.join(', ') || '-'}   needless questions: ${r.best.needless.join(', ') || '-'}`);
}
const line = `${LIST.length} sentences: ${sum.right} right (${(100 * sum.right / LIST.length).toFixed(1)} %), ${sum.nags} with a needless question, ${sum.asks} asked about, ${sum.lost} with something lost, ${sum.wrong} wrong`;
if (better.length) console.log(`These are read rightly now, and can go from KNOWN:\n  ${better.join('\n  ')}`);
assert.equal(worse.length, 0, `${line}\nThese went right before, or are new:\n  ${worse.join('\n  ')}\n`);
assert.deepEqual(KNOWN.filter(k => !used.has(k)), [], 'every line of KNOWN is the beginning of a sentence');
ok(sum.wrong <= MOST_WRONG, `no more than ${MOST_WRONG} are wrong: ${sum.wrong}`);
console.log(`ok: ${n} checks; ${line}`);
