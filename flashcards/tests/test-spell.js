#!/usr/bin/env node
/*
  How words are written, and who reads them out: the two files of
  flashcards.html that know nothing of its words. English that can be written
  in two ways is the same English, words that sound alike are heard as each
  other, the letters that are wrong in an answer are the ones marked, a word
  comes apart into tiles that make it again, and of the voices a computer has
  the one that sounds like a person reads.

      node flashcards/tests/test-spell.js

  Exit status 0 when every check passes.
*/
'use strict';
const path = require('path');
const S = require(path.join(__dirname, '../js/flashcards-spell.js'));
const V = require(path.join(__dirname, '../js/flashcards-voices.js'));

let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`}`);
  if (!ok) failures.push(label);
}

// --- English in two ways ------------------------------------------------------------
const plain = list => list.map(S.plainEnglish);
check('short forms are written out', plain(["I'm hungry", "we're", "they've", "she'll", "I'd", "isn't", "don't"]),
  ['i am hungry', 'we are', 'they have', 'she will', 'i would', 'is not', 'do not']);
check('the odd ones too', plain(["won't", "can't", 'cannot', "Let’s go", "shan't"]), ['will not', 'can not', 'can not', 'let us go', 'shall not']);
check("'s is \"is\" after it, what and name, and somebody's after anybody else", plain(["it's", "What's your name?", "My name's Kim", "mum's car", "the dog's tail"]),
  ['it is', 'what is your name?', 'my name is kim', "mum's car", "the dog's tail"]);
check("o'clock stays", S.plainEnglish("it's one o'clock"), "it is one o'clock");
check('without an apostrophe only where it can be nothing else', plain(['dont', 'im', 'whats', 'its', 'were', 'well', 'shed', 'ill']),
  ['do not', 'i am', 'what is', 'its', 'were', 'well', 'shed', 'ill']);
check('American spelling is written the British way', plain(['my favorite color', 'gray', 'Mom', 'movie theater', 'traveling', 'realized']),
  ['my favourite colour', 'grey', 'mum', 'movie theatre', 'travelling', 'realised']);
check('and British English is left alone, as is what only looks like it', plain(['colour', 'colorado', 'graysons', 'momentum']), ['colour', 'colorado', 'graysons', 'momentum']);
check('any apostrophe will do, and more than one', plain(["I’m", 'I´m', 'I`m', 'I‘m', "I’m sure it’s mine and they’re not"]), [...Array(4).fill('i am'), 'i am sure it is mine and they are not']);
check('nothing is nothing', plain(['', null, undefined]), ['', '', '']);

// --- words that sound the same --------------------------------------------------------
const alike = (a, b, l = 'en') => S.soundsLike(a, b, l);
check('sun and son, pair and pear, two and too and to', [alike('sun', 'son'), alike('pair', 'pear'), alike('two', 'too'), alike('to', 'two')], [true, true, true, true]);
check('word for word in a phrase, every one of them', [alike('the sun', 'the son'), alike('the red son', 'the read sun'), alike('the sun', 'sun'), alike('the red sun', 'the blue son')], [true, true, false, false]);
check('what does not sound the same does not', [alike('sin', 'son'), alike('bear', 'pear'), alike('sun', 'sum')], [false, false, false]);
check('a word in two groups belongs to both, and joins them not', [alike('some', 'sum'), alike('sun', 'some')], [true, false]);
check('a word sounds like itself, known or not', alike('elephant', 'elephant'), true);
check('Spanish has its own, and Swedish none', [alike('ola', 'hola', 'es'), alike('vaca', 'baca', 'es'), alike('sun', 'son', 'es'), alike('sun', 'son', 'sv')], [true, true, false, false]);

// --- which letters are wrong ------------------------------------------------------------
const marks = (typed, right) => { const m = S.marks(typed, right); const f = l => l.map(([t, ok]) => (ok ? t : `[${t}]`)).join(''); return m && `${f(m.typed)} | ${f(m.right)}`; };
check('one letter for another', marks('house', 'horse'), 'ho[u]se | ho[r]se');
check('a letter missing is marked in the right word', marks('elephnt', 'elephant'), 'elephnt | eleph[a]nt');
check('a letter too many is marked in the answer, the second of two', marks('beautifull', 'beautiful'), 'beautiful[l] | beautiful');
check('two letters that changed places', marks('wnet', 'went'), 'w[ne]t | w[en]t');
check('in the middle of a long word, and at its end', [marks('recieve', 'receive'), marks('pepole', 'people'), marks('tabel', 'table')], ['rec[ie]ve | rec[ei]ve', 'pe[po]le | pe[op]le', 'tab[el] | tab[le]']);
check('and in a word of two, where they are all there is', marks('no', 'on'), '[no] | [on]');
check('a missing accent', marks('raton', 'ratón'), 'rat[o]n | rat[ó]n');
check('two faults and more, each where it is', [marks('beatifull', 'beautiful'), marks('manana', 'mañana'), marks('raton', 'el ratón'), marks('becuase', 'because'), marks('diffrent', 'different'), marks('wensday', 'Wednesday')],
  ['beatiful[l] | bea[u]tiful', 'ma[n]ana | ma[ñ]ana', 'rat[o]n | [el ]rat[ó]n', 'bec[ua]se | bec[au]se', 'diffrent | diff[e]rent', 'wensday | We[d]n[e]sday']);
check('a space that should be there', marks('icecream', 'ice cream'), 'icecream | ice[ ]cream');
check('capitals and punctuation are never marked', [marks('monday', 'Monday'), marks('how are you', 'how are you?')], ['monday | Monday', 'how are you | how are you?']);
check('a word shifted a step: the letters they have in common are right', marks('ten', 'end'), '[t]en | en[d]');
check('of words with too little in common no letter is marked', [marks('cat', 'dog'), marks('qqqq', 'horse'), marks('black', 'blue'), marks('s', 'snow')], [null, null, null, null]);
check('nor of nothing', [marks('', 'dog'), marks('dog', ''), marks('?', 'dog')], [null, null, null]);
check('nor of more than anybody writes', marks('a'.repeat(200), 'a'.repeat(200)), null);
let seed = 7;
const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const word = n => Array.from({ length: n }, () => 'abcdeåñ é'[Math.floor(random() * 9)]).join('');
const joined = [];
for (let i = 0; i < 2000; i++) {
  const a = word(1 + Math.floor(random() * 9)), b = word(1 + Math.floor(random() * 9)), m = S.marks(a, b);
  if (m && (m.typed.map(x => x[0]).join('') !== a.normalize('NFC') || m.right.map(x => x[0]).join('') !== b.normalize('NFC'))) joined.push([a, b]);
  /* What is not marked is the same in both, letter for letter - but for two that changed places. */
  if (m) {
    const kept = l => l.filter(x => x[1]).map(x => x[0]).join('');
    if (kept(m.typed) !== kept(m.right)) joined.push(['kept', a, b, kept(m.typed), kept(m.right)]);
  }
}
check('two thousand pairs made up: the pieces make the two words again, and what is unmarked is the same in both', joined.slice(0, 3), []);

// --- tiles --------------------------------------------------------------------------------
const tiles = (answer, given) => { const t = S.tiles(answer, given); return t.parts.map(p => (typeof p === 'number' ? `{${t.pieces[p]}}` : p)).join('') + (t.words ? ' words' : ''); };
check('a word comes apart into its letters', [tiles('dog'), tiles('ice cream'), tiles('twenty-one'), tiles('t-shirt')], ['{d}{o}{g}', '{i}{c}{e} {c}{r}{e}{a}{m}', '{t}{w}{e}{n}{t}{y}-{o}{n}{e}', '{t}-{s}{h}{i}{r}{t}']);
check('three words or more into its words', [tiles("what's your name?"), tiles('¿cómo te llamas?'), tiles('thank you very much')], ["{what's} {your} {name}? words", '¿{cómo} {te} {llamas}? words', '{thank} {you} {very} {much} words']);
check('a word of more than sixteen letters into bits of two, the last longer where it does not come out even',
  [tiles('sustainable development'), tiles('extracurricularly'), tiles('los pantalones cortos', 1), S.tiles('dog').bits, S.tiles('sustainable development').bits, S.tiles("what's your name?").bits],
  ['{su}{st}{ai}{na}{ble} {de}{ve}{lo}{pm}{ent}', '{ex}{tr}{ac}{ur}{ri}{cu}{la}{rly}', 'los {p}{a}{n}{t}{a}{l}{o}{n}{e}{s} {c}{o}{r}{t}{o}{s}', false, true, false]);
const manyLetters = Array.from({ length: 300 }, () => Array.from({ length: 1 + Math.floor(random() * 2) }, () => Array.from({ length: 1 + Math.floor(random() * 40) }, () => 'aåbcdeéñ-’1'[Math.floor(random() * 11)]).join('')).join(' ')).filter(w => /[a-zåéñ1]/.test(w));
check('however long, its bits make it again and are not many', manyLetters.filter((w) => {
  const t = S.tiles(w), letters = [...w].filter(ch => /[a-zåéñ1]/.test(ch)).length, runs = w.match(/[a-zåéñ1]+/g).length;
  return t.parts.map(p => (typeof p === 'number' ? t.pieces[p] : p)).join('') !== w || t.pieces.length > 16 + runs || t.bits !== letters > 16;
}).slice(0, 3), []);
check('a gap is no word', tiles('my name is …'), '{my} {name} {is} … words');
check('the article is given, and does not count', [tiles('el perro', 1), tiles('el cuarto de baño', 1)], ['el {p}{e}{r}{r}{o}', 'el {cuarto} {de} {baño} words']);
check('letters of two parts are one', tiles('cafe\u0301'), '{c}{a}{f}{é}');
check('what is given between two places is one piece of text', [S.tiles('my name is …').parts, S.tiles('¿qué?').parts], [[0, ' ', 1, ' ', 2, ' …'], ['¿', 0, 1, 2, '?']]);
const order = S.mixed([...'horse'], random);
check('mixed, all are there and not in the right order', [order.slice().sort(), order.join() === '0,1,2,3,4'], [[0, 1, 2, 3, 4], false]);
check('never in the right order, a word of two letters neither', Array.from({ length: 300 }, () => S.mixed(['g', 'å'], random).join()).filter(o => o === '0,1').length, 0);
const orders = {};
for (let i = 0; i < 5000; i++) { const o = S.mixed(['a', 'b', 'c'], random).join(''); orders[o] = (orders[o] || 0) + 1; }
check('and every other order as often as the next', [Object.keys(orders).sort(), Object.values(orders).every(n => n > 800 && n < 1200)], [['021', '102', '120', '201', '210'], true]);
check('unless there is no other: aa', S.mixed(['a', 'a'], random).length, 2);

// --- the voices -----------------------------------------------------------------------------
/* As a Mac hands them over: by name, the machine voices among the rest. */
const MAC = [
  { name: 'Albert', lang: 'en-US' }, { name: 'Alva', lang: 'sv-SE' }, { name: 'Daniel', lang: 'en-GB' }, { name: 'Eddy (engelska (Storbritannien))', lang: 'en-GB' },
  { name: 'Eddy (spanska (Spanien))', lang: 'es-ES' }, { name: 'Flo (spanska (Mexiko))', lang: 'es-MX' }, { name: 'Mónica', lang: 'es-ES' }, { name: 'Paulina', lang: 'es-MX' },
  { name: 'Samantha', lang: 'en-US' }, { name: 'Zarvox', lang: 'en-US' },
].map(v => ({ ...v, voiceURI: `com.apple.voice.${v.name}.${v.lang}` }));
const EN = ['en-GB', 'en-US', 'en-AU', 'en'], ES = ['es-ES', 'es-MX', 'es-US', 'es'];
const names = (voices, wanted) => V.ranked(voices, wanted).map(v => v.name.replace(/ \(.*/, ''));
check('a voice that sounds like a person comes before one that does not, though it is from another country', names(MAC, ES), ['Mónica', 'Paulina', 'Eddy', 'Flo']);
check('and then the country that is wanted most', names(MAC, EN), ['Daniel', 'Samantha', 'Eddy', 'Albert', 'Zarvox']);
check('the best reads if nobody has chosen', V.pick(MAC, ES, '').name, 'Mónica');
check('or the one chosen, a machine too', [V.pick(MAC, ES, V.idOf(MAC[7])).name, V.pick(MAC, ES, V.idOf(MAC[4])).name.slice(0, 4)], ['Paulina', 'Eddy']);
check('a voice of another computer, or of another language, is not read by', [V.pick(MAC, ES, 'com.elsewhere').name, V.pick(MAC, ES, V.idOf(MAC[2])).name], ['Mónica', 'Mónica']);
check('no voice for the language is no voice', [V.pick(MAC, ['fr-FR', 'fr'], ''), V.pick([], EN, ''), V.pick(undefined, EN, '')], [null, null, null]);
check('a machine voice reads where there is no other', V.pick(MAC.filter(v => v.name.startsWith('Eddy')), EN, '').lang, 'en-GB');
const better = [{ name: 'Daniel', lang: 'en-GB', voiceURI: 'compact' }, { name: 'Daniel (förbättrad)', lang: 'en-GB', voiceURI: 'com.apple.voice.enhanced.en-GB.Daniel' }];
check('of two Daniels the better recording', V.pick(better, EN, '').voiceURI, 'com.apple.voice.enhanced.en-GB.Daniel');
check('to choose between: the good ones, with their country in Swedish', V.choices(MAC, ES).map(c => c.label), ['Mónica (Spanien)', 'Paulina (Mexiko)']);
check('and the better recording said to be it', V.choices(better, EN).map(c => c.label), ['Daniel (Storbritannien, bättre ljud)', 'Daniel (Storbritannien)']);
check('a country nobody has thought of comes last, but comes', names([{ name: 'Tessa', lang: 'en-ZA' }, { name: 'Karen', lang: 'en-AU' }], EN), ['Karen', 'Tessa']);
check('voices as good as each other stay in the order the browser has them', names(['Rosa', 'Ana', 'Luz', 'Eva'].map(name => ({ name, lang: 'es-ES' })), ES), ['Rosa', 'Ana', 'Luz', 'Eva']);
check('Latin America is a place too, and a voice without a name is none to choose', V.choices([{ name: 'Juan', lang: 'es-419' }, { lang: 'es-ES' }], ES).map(c => c.label), ['Juan (Latinamerika)']);
check('Android writes en_GB', V.pick([{ name: 'a', lang: 'en_US' }, { name: 'b', lang: 'en_GB' }], EN, '').name, 'b');
check('a voice listed twice is one to choose', V.choices([better[0], { ...better[0] }], EN).length, 1);

console.log(`\n${checks - failures.length} of ${checks} checks passed.`);
process.exitCode = failures.length ? 1 : 0;
