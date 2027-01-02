#!/usr/bin/env node
/*
  The words of flashcards.html, without a page: the themes hold what they
  should, a typed answer is judged the way a teacher would (another spelling
  of the same word is right, another word is said to be one), a word can be
  built of its letters, four answers to choose from hold one right one, the
  pupil's own lists are read as teachers write them (numbered or not, with
  times and commas and pictures in them, and turned round when written the
  other way), a shared link carries a list and nothing else, and the Leitner
  boxes send words back when they should.

      node flashcards/tests/test-words.js

  Exit status 0 when every check passes.
*/
'use strict';
const path = require('path');
const W = require(path.join(__dirname, '../js/flashcards-words.js'));

let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`}`);
  if (!ok) failures.push(label);
}

const cards = {};
for (const lang of ['en', 'es']) {
  cards[lang] = {};
  for (const g of W.topicsFor(lang)) for (const t of g.topics) cards[lang][t.id] = { topic: t, till: W.cardsFor(t, lang, 'till'), fran: W.cardsFor(t, lang, 'fran') };
}
const all = lang => Object.values(cards[lang]).flatMap(c => c.till.concat(c.topic.kind ? [] : c.fran));

// --- the themes ------------------------------------------------------------
check('five groups in both languages', ['en', 'es'].map(l => W.topicsFor(l).length), [5, 5]);
check('grammar belongs to its language',
  [Object.keys(cards.en).filter(id => /irr|genus|konj|pret|plural/.test(id)), Object.keys(cards.es).filter(id => /irr|genus|konj|pret|plural/.test(id))],
  [['irr1', 'irr2', 'irr3', 'plural'], ['genus', 'konj1', 'konj2', 'konj3', 'pret1']]);
check('no two themes with one id, or one title', ['id', 'title'].map((k) => { const all = W.GROUPS.flatMap(g => g.topics.map(t => t[k])); return all.length - new Set(all).size; }), [0, 0]);
/* A child's progress is kept by these: a word whose key changes is a word never practised. */
check('the keys of the cards are what they always were', [
  ['en', 'husdjur', 'till', 'hund'], ['en', 'familj', 'fran', 'mum'], ['es', 'mat', 'till', 'ägg'], ['es', 'husdjur', 'fran', 'el ratón'], ['en', 'fraser', 'till', 'tack så mycket'],
].map(([l, id, dir, front]) => (cards[l][id][dir].find(c => c.front.text === front) || {}).key).concat(['en|form|go', 'es|genus|perro', 'es|konj|tener|0'].filter(k => all(k.slice(0, 2)).some(c => c.key === k))),
['en|till|dog|hund', 'en|fran|mum|mamma', 'es|till|huevo|ägg', 'es|fran|raton|mus', 'en|till|thank you very much|tack så mycket', 'en|form|go', 'es|genus|perro', 'es|konj|tener|0']);
check('every theme has at least seven cards', Object.values(cards.en).concat(Object.values(cards.es)).filter(c => c.till.length < 7).map(c => c.topic.id), []);
check('no key twice in a pile, either way round',
  ['en', 'es'].flatMap(l => Object.values(cards[l]).filter(c => { const keys = c.till.concat(c.topic.kind ? [] : c.fran).map(x => x.key); return new Set(keys).size !== keys.length; }).map(c => c.topic.id)), []);
check('a word in two piles is one card: 20 in Siffror and in Tal',
  cards.en.siffror.till.find(c => c.front.text === '20').key, cards.en.tal.till.find(c => c.front.text === '20').key);
check('every card has a front, an answer, something to accept and something to say',
  ['en', 'es'].flatMap(l => all(l).filter(c => !c.front.text || !c.answer || !c.say || (c.kind === 'forms' ? !c.past.length || !c.part.length : !c.accept?.length))).map(c => c.key), []);
check('no field has stray spaces or empty alternatives',
  W.GROUPS.flatMap(g => g.topics.flatMap(t => (t.words || []).flatMap(w => ['sv', 'en', 'es'].filter(k => w[k] != null)
    .filter(k => w[k] !== w[k].trim() || w[k].split('|').some(a => !a.trim() || a !== a.trim()))
    .map(k => `${t.id}:${w.sv}:${k}`)))), []);
check('Spanish nouns carry their article, the days and months do not',
  [cards.es.husdjur.till.every(c => /^(el|la|los|las) /.test(c.answer)), cards.es.dagar.till.every(c => !/^(el|la) /.test(c.answer))], [true, true]);
check('a noun with either article is no question of el or la', ['dentista', 'policía', 'piloto', 'perro'].map(n => cards.es.genus.till.some(c => c.front.text === n)), [false, false, false, true]);
check('every group says what it is about, in either language', ['en', 'es'].flatMap(l => W.topicsFor(l)).filter(g => typeof g.desc !== 'string' || g.desc.length < 4).map(g => g.title), []);
check('Tal goes from 20 to 100', [cards.en.tal.till[0], cards.en.tal.till[9], cards.en.tal.till.at(-1)].map(c => `${c.front.text} ${c.answer}`), ['20 twenty', '29 twenty-nine', '100 one hundred']);
check('a word with no Spanish is left out of Spanish only',
  [cards.en.kanslor.till.some(c => c.answer === 'hungry'), cards.es.kanslor.till.some(c => c.front.text === 'hungrig')], [true, false]);
check('pictures are emoji or a colour', W.GROUPS.flatMap(g => g.topics.flatMap(t => (t.words || []).filter(w => w.pic && !/^#[0-9a-f]{6}$/.test(w.pic) && w.pic.length > 8).map(w => w.sv))), []);

// --- numbers ----------------------------------------------------------------
check('English numbers', [0, 13, 20, 21, 45, 99, 100].map(n => W.numberWord(n, 'en')),
  ['zero', 'thirteen', 'twenty', 'twenty-one', 'forty-five', 'ninety-nine', 'one hundred|a hundred|hundred']);
check('Spanish numbers, accents and all', [1, 16, 21, 22, 23, 26, 31, 45, 100].map(n => W.numberWord(n, 'es')),
  ['uno', 'dieciséis', 'veintiuno', 'veintidós', 'veintitrés', 'veintiséis', 'treinta y uno', 'cuarenta y cinco', 'cien']);
check('Swedish numbers', [1, 18, 21, 34, 100].map(n => W.numberWord(n, 'sv')), ['ett|en', 'arton', 'tjugoett|tjugoen', 'trettiofyra', 'hundra|etthundra']);
check('whole tens in all three', ['en', 'es', 'sv'].map(l => [20, 30, 90].map(n => W.numberWord(n, l))), [['twenty', 'thirty', 'ninety'], ['veinte', 'treinta', 'noventa'], ['tjugo', 'trettio', 'nittio']]);
check('and none outside 0 to 100', [-1, 101, 1.5].map((n) => { try { return W.numberWord(n, 'en'); } catch (e) { return e.name; } }), Array(3).fill('RangeError'));
const seven = cards.en.siffror.fran.find(c => c.front.text === 'seven');
check('the number cards show the digits, and take the digits or the word back', [cards.en.siffror.till[7].front.text, W.check('7', seven.accept, { lang: 'sv' }).ok, W.check('sju', seven.accept, { lang: 'sv' }).ok],
  ['7', true, true]);

// --- judging an answer ---------------------------------------------------------
const J = (typed, accepted, opts) => { const r = W.check(typed, accepted, opts); return [r.ok, r.verdict]; };
check('case, spaces and punctuation do not matter', [J('  Dog ', ['dog'], { lang: 'en' }), J('dog!', ['dog'], { lang: 'en' })], [[true, 'right'], [true, 'right']]);
check('the English article and "to" may come along', [J('a dog', ['dog'], { lang: 'en' }), J('to eat', ['eat'], { lang: 'en' }), J('an apple', ['apple'], { lang: 'en' })],
  [[true, 'right'], [true, 'right'], [true, 'right']]);
check('the Swedish article and "att" may come along', [J('en hund', ['hund'], { lang: 'sv' }), J('att tycka om', ['tycka om'], { lang: 'sv' })], [[true, 'right'], [true, 'right']]);
check('every alternative is right', [J('mom', ['mum', 'mom', 'mother'], { lang: 'en' }), J('gray', W.alternatives('grey|gray'), { lang: 'en' })], [[true, 'right'], [true, 'right']]);
check('each side of " / " is right on its own', [J('farmor', W.alternatives('mormor / farmor'), { lang: 'sv' }), J('mormor / farmor', W.alternatives('mormor / farmor'), { lang: 'sv' })],
  [[true, 'right'], [true, 'right']]);
check('twenty-one with or without the hyphen', [J('twenty one', ['twenty-one'], { lang: 'en' }), J('twenty-one', ['twenty-one'], { lang: 'en' })], [[true, 'right'], [true, 'right']]);
check('nor do several of them, nor several marks or spaces', [J('merry go round', ['merry-go-round'], { lang: 'en' }), J("mums and dads car", ["mum's and dad's car"], { lang: 'en' }), J('  the   big   red   bus ', ['the big red bus'], { lang: 'en' }), J('como esta usted', ['¿cómo está usted?'], { lang: 'es' })],
  Array(4).fill([true, 'right']));
check('a word that is an article is a word: a is not the, el is not la', [J('a', ['the'], { lang: 'en' }), J('el', ['la'], { lang: 'es' }), J('en', ['ett'], { lang: 'sv' }), J('a', ['a'], { lang: 'en' })].map(r => r[0]), [false, false, false, true]);
check('the answer shown is the first, whether something was written or not', [W.check('', ['mum', 'mom'], { lang: 'en' }), W.check('xyzzy', ['mum', 'mom'], { lang: 'en' })].map(r => r.best), ['mum', 'mum']);
check('apostrophes do not matter', [J('whats your name', ["what's your name?"], { lang: 'en' }), J("I'm fine", ["I'm fine"], { lang: 'en' })], [[true, 'right'], [true, 'right']]);
const monday = W.check('monday', ['Monday'], { lang: 'en' });
check('a lower-case Monday is right, with a word on how it is written', [monday.ok, monday.note], [true, 'Rätt! Det skrivs Monday.']);
check('and so is a phrase, with or without its mark', ['merry christmas!', 'merry christmas', "i'm hungry", 'MERRY CHRISTMAS'].map(t => W.check(t, [/hungry/.test(t) ? "I'm hungry" : 'merry Christmas!'], { lang: 'en' }).note),
  ['Rätt! Det skrivs merry Christmas!', 'Rätt! Det skrivs merry Christmas!', "Rätt! Det skrivs I'm hungry.", 'Rätt! Det skrivs merry Christmas!']);
check('nor where only the marks are missing', W.check('Im fine thanks', ["I'm fine, thanks!"], { lang: 'en' }).note, '');
check('no word on capitals where they are right, or where the answer is Swedish or Spanish',
  [W.check('Monday', ['Monday'], { lang: 'en' }), W.check('Dog', ['dog'], { lang: 'en' }), W.check('hund', ['Hund'], { lang: 'sv' }), W.check('madrid', ['Madrid'], { lang: 'es' })].map(r => [r.ok, r.note]), Array(4).fill([true, '']));
const typedLow = (...words) => W.cardsFor({ id: 'l', list: true, words }, 'en', 'till').map(c => W.judge(c, c.answer.toLowerCase()).note);
check('a list where every word begins with a capital says so of Monday only, not of Dog',
  typedLow(['Hund', 'Dog'], ['Dock', 'However'], ['Måndag', 'Monday']), ['', '', 'Rätt! Det skrivs Monday.']);
check('a list where few do says so of those', typedLow(['Island', 'Iceland'], ['dock', 'however'], ['flagga', 'flag']), ['Rätt! Det skrivs Iceland.', '', '']);
check('one letter off is almost, and does not count', [J('dgo', ['dog'], { lang: 'en' }), J('wiht', ['with'], { lang: 'en' }), J('bredvd', ['bredvid'], { lang: 'sv' })],
  [[false, 'wrong'], [false, 'almost'], [false, 'almost']]);
check('a swap of two letters is one slip', W.levenshtein('wnet', 'went'), 1);
check('how far apart two words are', [['', 'abc'], ['abc', ''], ['a', 'b'], ['ab', 'ba'], ['kitten', 'sitting'], ['dog', 'dog'], ['abcd', 'dabc']].map(([a, b]) => W.levenshtein(a, b)), [3, 3, 1, 1, 3, 0, 2]);
check('three letters are too few to be almost', J('cot', ['cat'], { lang: 'en' }), [false, 'wrong']);
check('two letters off is almost from ten letters on, three never',
  [J('fh', ['fish'], { lang: 'en' }), J('butiful', ['beautiful'], { lang: 'en' }), J('restorant', ['restaurant'], { lang: 'en' }), J('restorent', ['restaurant'], { lang: 'en' })].map(r => r[1]),
  ['wrong', 'wrong', 'almost', 'wrong']);
check('å, ä and ö are letters, not accents: häst is not hast', [J('hast', ['häst'], { lang: 'sv' }), J('häst', ['häst'], { lang: 'sv' })], [[false, 'almost'], [true, 'right']]);
check('nor is får nearly far, and neither is the key of the other', [J('far', ['får'], { lang: 'sv' }), W.wordKey('får', 'sv'), W.wordKey('la canción', 'es'), W.wordKey('my colour', 'en') === W.wordKey('my color', 'en')], [[false, 'wrong'], 'får', 'cancion', true]);
check('a slip in a Spanish word with an accent is one slip, not two', J('ratn', ['el ratón'], { lang: 'es' }), [false, 'almost']);
const raton = W.check('raton', ['el ratón'], { lang: 'es', accents: 'valfri' });
check('a missing Spanish accent is right by default, and says how it is spelt', [raton.ok, raton.note], [true, 'Rätt! Det stavas el ratón.']);
check('unless accents must be right', J('raton', ['el ratón'], { lang: 'es', accents: 'krav' }), [false, 'accent']);
check('ñ without its tilde is an accent too', [J('pina', ['la piña'], { lang: 'es', accents: 'valfri' }), J('pina', ['la piña'], { lang: 'es', accents: 'krav' })],
  [[true, 'right'], [false, 'accent']]);
const perro = W.check('perro', ['el perro'], { lang: 'es', article: 'valfri' });
check('a Spanish noun without its article is right by default, and shows the article', [perro.ok, perro.note], [true, 'Rätt! Med artikel: el perro.']);
check('only of a Spanish one, and only where the list has one', [W.check('apple', ['an apple'], { lang: 'en' }), W.check('hund', ['en hund'], { lang: 'sv' }), W.check('el rojo', ['rojo'], { lang: 'es' })].map(r => [r.ok, r.note]), Array(3).fill([true, '']));
check('unless the article must be there', J('perro', ['el perro'], { lang: 'es', article: 'krav' }), [false, 'article']);
const laPerro = W.check('la perro', ['el perro'], { lang: 'es' });
check('the wrong article is wrong, and says which one', [laPerro.ok, laPerro.verdict, laPerro.note], [false, 'article', 'Fel artikel – det heter el perro.']);
check('the right alternative wins over a wrong article', J('la niña', W.alternatives('el niño|la niña'), { lang: 'es' }), [true, 'right']);
check('Spanish question marks do not matter, nor do the accents by default', J('como te llamas', ['¿cómo te llamas?'], { lang: 'es' }), [true, 'right']);
check('a gap in a phrase takes the child’s own name', [J('jag heter Anna', ['jag heter …'], { lang: 'sv' }), J('my name is Anna', ['my name is …'], { lang: 'en' })],
  [[true, 'right'], [true, 'right']]);
check('but not anything at all, nor more words where there is no gap', [J('hello Anna', ['my name is …'], { lang: 'en' }), J('dog house', ['dog'], { lang: 'en' })].map(r => r[0]), [false, false]);
check('an empty answer is not judged', J('   ', ['dog'], { lang: 'en' }), [false, 'empty']);
check('something else is wrong', J('katt', ['hund'], { lang: 'sv' }), [false, 'wrong']);

// --- one word written in two ways ---------------------------------------------------
check('British and American are each right for the other', [J('color', ['colour'], { lang: 'en' }), J('colour', ['color'], { lang: 'en' }), J('my favorite colour', ['my favourite color'], { lang: 'en' })],
  [[true, 'right'], [true, 'right'], [true, 'right']]);
check('and the page says how the list has it', W.check('color', ['colour'], { lang: 'en' }).note, 'Rätt! Det går också att skriva colour.');
check('a short form is the long one, both ways', [J('I am hungry', ["I'm hungry"], { lang: 'en' }), J("i'm hungry", ['I am hungry'], { lang: 'en' }), J('do not', ["don't"], { lang: 'en' }), J("my name's Kim", ['my name is …'], { lang: 'en' })],
  Array(4).fill([true, 'right']));
check('a slip in one is still a slip', J('I am hungri', ["I'm hungry"], { lang: 'en' }), [false, 'almost']);
check('and none of it is Spanish or Swedish: color is a word in both', [J('colour', ['el color'], { lang: 'es' }), J('colour', ['color'], { lang: 'sv' })].map(r => r[0]), [false, false]);
check('what stands in brackets may be left out or come along',
  [J('i go to school', ['I go (walk) to school (every day)'], { lang: 'en' }), J('brother', ['brother(s)'], { lang: 'en' }), J('brothers', ['brother(s)'], { lang: 'en' }), J('walk', ['walk (till fots)'], { lang: 'en' }), J('höra', ['höra (hörde)'], { lang: 'sv' })], Array(5).fill([true, 'right']));
check('but a word in brackets is no answer by itself', J('hörde', ['höra (hörde)'], { lang: 'sv' })[0], false);
check('nothing but brackets is still a word to write', J('sic', ['(sic)'], { lang: 'en' }), [true, 'right']);

// --- a miss that is another word ----------------------------------------------------
const topicsOf = l => W.topicsFor(l).flatMap(g => g.topics);
const mine = { id: 'l1', list: true, lang: 'en', words: [['tröja', 'jumper'], ['stor', 'big, large']] };
const book = { en: W.wordbook([...topicsOf('en'), mine], 'en'), es: W.wordbook(topicsOf('es'), 'es') };
const find = (l, id, dir, front) => cards[l][id][dir].find(c => c.front.text === front);
const say = (c, typed, opts = {}) => { const r = W.judge(c, typed, { book: book[c.lang], ...opts }); return [r.ok, r.verdict, r.note]; };
check('a real word in the wrong place is not a slip of the pen: its meaning is told', say(find('en', 'husdjur', 'till', 'häst'), 'house'), [false, 'other', '”house” betyder hus.']);
check('unless it is the same word in Swedish, whatever its capitals', [say(find('en', 'husdjur', 'till', 'häst'), 'Lunch'), say(find('es', 'husdjur', 'till', 'häst'), 'europa')], Array(2).fill([false, 'other', '']));
check('a sentence that ends in a phrase with a mark of its own gets no full stop after it', [W.ended('Det heter dog'), W.ended('Det heter How are you?'), W.ended('Det heter Stop!'), W.ended('Jag är …')],
  ['Det heter dog.', 'Det heter How are you?', 'Det heter Stop!', 'Jag är …']);
check('the other way round it is told what that is called', say(find('en', 'husdjur', 'fran', 'horse'), 'hus'), [false, 'other', '”hus” heter house på engelska.']);
check('a slip that is no word is almost, as it was', say(find('en', 'husdjur', 'till', 'häst'), 'hors'), [false, 'almost', 'Nästan! Det stavas horse.']);
check('orange is the colour and the fruit, whichever theme asked', [say(find('en', 'frukt', 'fran', 'orange'), 'orange'), say(find('en', 'farger', 'fran', 'orange'), 'apelsin')].map(r => r[0]), [true, true]);
check('a word from a theme is right for a list that has another', say(W.cardsFor(mine, 'en', 'till')[0], 'sweater'), [true, 'right', 'Rätt! Det heter också jumper.']);
const bones = [['ben', 'bone'], ['knota', 'bone']];
check('of two words that are written alike, either meaning will do: ben is a leg and a bone',
  (() => { const c = W.cardsFor({ id: 'l3', list: true, words: bones }, 'en', 'fran')[1], b = W.wordbook([...topicsOf('en'), { id: 'l3', list: true, words: bones }], 'en');
    return [c.answer, W.judge(c, 'ben', { book: b }).note, W.judge(c, 'hund', { book: b }).note]; })(), ['knota', 'Rätt! Det betyder också knota.', '”hund” heter dog på engelska.']);
check('without a book a miss is only a miss', [W.judge(find('en', 'husdjur', 'till', 'häst'), 'qqqq').verdict, W.judge(find('en', 'husdjur', 'till', 'häst'), 'house').verdict], ['wrong', 'almost']);
check('a wrong Spanish article is about the article, not another word', say(find('es', 'husdjur', 'till', 'katt'), 'la gato').slice(0, 2), [false, 'article']);

// --- a word that was heard, not seen ------------------------------------------------
const ear = { heard: true };
check('what sounds the same is heard right: sun for son, pair for pear, I for eye',
  [say(find('en', 'familj', 'till', 'son'), 'sun', ear), say(find('en', 'frukt', 'till', 'päron'), 'pair', ear), say(find('en', 'kropp', 'till', 'öga'), 'I', ear)].map(r => r[0]), [true, true, true]);
check('and the page says how it is written here', say(find('en', 'familj', 'till', 'son'), 'sun', ear)[2], 'Rätt hört! Här skrivs det son.');
check('seen, it is another word', say(find('en', 'familj', 'till', 'son'), 'sun')[0], false);
check('heard into Swedish: the meaning of either word is right', say(find('en', 'familj', 'fran', 'son'), 'sol', ear), [true, 'right', 'Rätt hört! Här var det son: son.']);
check('and so is the word itself', [say(find('en', 'husdjur', 'fran', 'dog'), 'hund', ear), say(find('en', 'husdjur', 'fran', 'dog'), 'katt', ear).slice(0, 2)], [[true, 'right', ''], [false, 'other']]);
check('and a meaning it has among others', W.judge(find('en', 'familj', 'fran', 'son'), 'sol', { ...ear, book: W.wordbook([{ id: 'l4', list: true, words: [['sol', 'light'], ['sol', 'sun']] }], 'en') }).ok, true);
check('mum was read out, so mother is not what was said - but mom is', [say(find('en', 'familj', 'till', 'mamma'), 'mother', ear), say(find('en', 'familj', 'till', 'mamma'), 'mom', ear)].map(r => r[0]), [false, true]);
check('in Spanish b and v, and a silent h, sound the same', [W.check('baca', ['la vaca'], { lang: 'es', heard: true }).ok, W.check('ola', ['¡hola!'], { lang: 'es', heard: true }).ok], [true, true]);

// --- letter by letter ---------------------------------------------------------------
const marked = (c, typed, opts) => { const m = W.compare(c, typed, opts); const f = l => l && l.map(([t, ok]) => (ok ? t : `[${t}]`)).join(''); return m && [f(m.typed), f(m.right)]; };
check('which letters were wrong, and which were missed', marked(find('en', 'husdjur', 'till', 'häst'), 'house'), ['ho[u]se', 'ho[r]se']);
check('nothing written has no letters, and el or la is one or the other', [W.compare(find('en', 'husdjur', 'till', 'häst'), ' '), W.compare(cards.es.genus.till[0], 'la')], [null, null]);
check('of a word that was heard, with the word that was said: mothr is nothing like mum', [marked(find('en', 'familj', 'till', 'mamma'), 'mothr', ear), marked(find('en', 'husdjur', 'fran', 'dog'), 'hnd', ear)], [null, ['hnd', 'h[u]nd']]);
check('compared with the answer it is nearest to', marked(find('en', 'familj', 'till', 'mamma'), 'mothr'), ['mothr', 'moth[e]r']);
check('two words with nothing in common have no letters to mark', marked(find('en', 'husdjur', 'till', 'hund'), 'elephant'), null);
check('an article left out is no fault unless it must be there',
  [marked(find('es', 'husdjur', 'till', 'hund'), 'pero'), marked(find('es', 'husdjur', 'till', 'hund'), 'pero', { article: 'krav' })], [['pero', 'el per[r]o'], ['pero', '[el ]per[r]o']]);
check('a verb with its pronoun is marked in the verb only', marked(cards.es.konj1.till.find(c => c.key === 'es|konj|tener|0'), 'yo tengu'), ['yo teng[u]', 'teng[o]']);
check('of an irregular verb, the form that is wrong, or the whole of another word', ['went goen', 'went house', 'went/goen'].map(t => marked(cards.en.irr1.till.find(c => c.base === 'go'), t)[0]), ['went go[en]', 'went [house]', 'went go[en]']);

// --- the grammar cards ------------------------------------------------------------
const go = cards.en.irr1.till.find(c => c.base === 'go');
const forms = t => { const r = W.judge(go, t); return [r.ok, r.verdict]; };
check('irregular verbs: the two forms in any way of writing them',
  ['went gone', 'went, gone', 'went - gone', 'went – gone', 'go went gone', 'Went Gone'].map(forms), Array(6).fill([true, 'right']));
check('one form alone is not enough, and says so', [forms('went'), W.judge(go, 'went').note], [[false, 'wrong'], 'Skriv båda formerna: dåtid och perfekt particip.']);
check('a spelling slip in a form is almost, in both too, but not beside another word', ['wnet gone', 'went goen', 'wnet goen', 'wnet eaten', 'eat gone'].map(forms), ['almost', 'almost', 'almost', 'wrong', 'wrong'].map(v => [false, v]));
check('and the two forms are what is shown', ['', 'went', 'went gone', 'xyz'].map(t => W.judge(go, t).best), Array(4).fill('went – gone'));
check('nothing written is not judged, whatever the card asks for', [W.judge(go, ' '), W.judge(cards.es.genus.till[0], ''), W.judge(cards.es.konj1.till[0], ' ')].map(r => [r.ok, r.verdict]), Array(3).fill([false, 'empty']));
const be = cards.en.irr1.till.find(c => c.base === 'be');
check('be: was, were or both', ['was been', 'were been', 'was/were been', 'was were been', 'was/were/been'].map(t => W.judge(be, t).ok), Array(5).fill(true));
check('but not one of them beside something else', ['was house been', 'was wer been'].map(t => W.judge(be, t).verdict), ['wrong', 'almost']);
const read = cards.en.irr1.till.find(c => c.base === 'read');
check('read – read – read, however many times it is written', ['read read', 'read read read'].map(t => W.judge(read, t).ok), [true, true]);
const get = cards.en.irr1.till.find(c => c.base === 'get');
check('get – got – got or gotten', ['got got', 'got gotten'].map(t => W.judge(get, t).ok), [true, true]);
const genusPerro = cards.es.genus.till.find(c => c.front.text === 'perro');
check('el or la: the article, or the article and the noun',
  ['el', 'El perro', 'la'].map(t => { const r = W.judge(genusPerro, t); return [r.ok, r.verdict]; }), [[true, 'right'], [true, 'right'], [false, 'wrong']]);
check('and the picture of the noun comes with it', genusPerro.pic, '🐶');
check('la mano is la, though it ends in -o', cards.es.genus.till.find(c => c.front.text === 'mano').answer, 'la');
check('el agua is left out of el or la', cards.es.genus.till.some(c => c.front.text === 'agua'), false);
const tengo = cards.es.konj1.till.find(c => c.key === 'es|konj|tener|0');
check('verb forms with or without the pronoun', ['tengo', 'yo tengo', 'tienes'].map(t => W.judge(tengo, t).ok), [true, true, false]);
check('the pronoun alone is no answer', W.judge(tengo, 'yo').verdict, 'wrong');
const fue = cards.es.pret1.till.find(c => c.key === 'es|pret|ir|2');
check('what is asked, in which time, and what is read out: one pronoun with its form', [tengo.ask, tengo.say, fue.ask, fue.say], ['yo …', 'yo tengo', 'él / ella … i preteritum', 'él fue']);
const estas = cards.es.konj1.till.find(c => c.key === 'es|konj|estar|1');
check('estás: the accent may be missing unless it must be there',
  [W.judge(estas, 'tu estas', { accents: 'valfri' }).ok, W.judge(estas, 'estas', { accents: 'krav' }).verdict], [true, 'accent']);

// --- keys: the same word is the same card ------------------------------------------
const listCards = W.cardsFor({ id: 'l1', list: true, words: [['hund', 'dog'], ['katt', 'cat']] }, 'en', 'till');
check('"hund = dog" in a list of one’s own is the same card as in Djur', listCards[0].key, cards.en.husdjur.till[0].key);
check('the two ways round are two cards', [cards.en.husdjur.till[0].key, cards.en.husdjur.fran[0].key], ['en|till|dog|hund', 'en|fran|dog|hund']);

// --- hints -------------------------------------------------------------------------
const tip = (...words) => words.map(word => [...word].join('\u00a0')).join('   ');   // no line is broken inside a word
check('the hint is the first letter and a line for the rest', [W.letters('dog', 'en'), W.letters('ice cream', 'en')], [tip('d__'), tip('i__', 'c____')]);
check('a Spanish article is given in the hint', [W.letters('el perro', 'es'), W.letters('El perro', 'es')], [`el   ${tip('p____')}`, `El   ${tip('p____')}`]);
check('but not another first word, and not an article that is the answer', [W.letters('buenos días', 'es'), W.letters('la', 'es')], [tip('b_____', 'd___'), tip('l_')]);
check('the verb hint shows the base form and a start of each', W.hint(go), `go – ${tip('w___')} – ${tip('g___')}`);
const leaks = ['en', 'es'].flatMap(l => all(l).filter(c => c.kind !== 'genus' && !W.hint(c).includes('_')).map(c => c.key));
check('no hint is the whole answer', leaks, []);
check('a number in figures is told by its word, and not with its figures', ['1', '20', '100'].map(n => W.hint(cards.en.siffror.fran.concat(cards.en.tal.fran).find(c => c.answer === n))),
  [tip('e__'), tip('t____'), tip('h_____')]);
check('an answer of one letter, or one sign, is not told at all', [W.letters('I', 'en'), W.letters('å', 'sv'), W.letters('!', 'en')], ['_', '_', '_']);
check('a sign before the word is no letter of it: the first letter is there too', [W.letters('¿qué hora es?', 'es'), W.letters('¡feliz Navidad!', 'es'), W.letters('12:30', 'en')],
  [tip('¿q__', 'h___', 'e_?'), tip('¡f____', 'N______!'), tip('1_:__')]);

// --- four to choose from ----------------------------------------------------------------
let seed = 1;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const pool = cards.en.verb.till;
const spela = pool.find(c => c.front.text === 'spela');
const opts = W.options(spela, pool, rnd);
check('four options, the right one among them, all different', [opts.length, opts.includes('play'), new Set(opts.map(W.normalize)).size], [4, true, 4]);
check('and it may stand in any of the four places', new Set(Array.from({ length: 200 }, () => W.options(spela, pool, rnd).indexOf('play'))).size, 4);
check('the others are not the same three every time', new Set(Array.from({ length: 200 }, () => W.options(spela, pool, rnd)).flat()).size > 10, true);
check('of a verb form, the other forms of the same verb', W.options(tengo, cards.es.konj1.till, rnd).filter(o => !['tengo', ...tengo.others].includes(o)).concat(tengo.others.includes('tengo') ? ['tengo'] : [], tengo.others.length), [5]);
const oneRight = (card, pile) => {
  const o = W.options(card, pile, rnd);
  return o.includes(card.answer) && new Set(o.map(W.normalize)).size === o.length && o.filter(x => W.judge(card, x).ok).length === 1;
};
const allFour = ['en', 'es'].flatMap(l => Object.values(cards[l]).flatMap(c => [c.till, c.topic.kind ? [] : c.fran].flatMap(pile => pile.filter(card => !oneRight(card, pile))))).map(c => c.key);
check('in every pile, either way round, exactly one of the options is right', allFour, []);
check('nor is another way of writing it among them: tú and tu, mañana and la mañana', [['pronomen', 'du'], ['pronomen', 'din / ditt / dina'], ['tid', 'i morgon'], ['tid', 'kväll']]
  .map(([id, front]) => Array.from({ length: 200 }, () => oneRight(find('es', id, 'till', front), cards.es[id].till)).filter(ok => !ok).length), [0, 0, 0, 0]);
check('nor two that are both right for the word asked, however often it is asked', (() => {
  const c = find('es', 'skola', 'fran', 'la clase');
  return Array.from({ length: 200 }, () => W.options(c, cards.es.skola.fran, rnd)).filter(o => o.includes('klassrum') && o.includes('lektion')).length;
})(), 0);
const two = W.cardsFor({ id: 'l2', list: true, words: [['hund', 'dog'], ['katt', 'cat']] }, 'en', 'till');
const more = topicsOf('en').filter(t => !t.kind).flatMap(t => W.cardsFor(t, 'en', 'till'));
check('a list of two words still gets four, the others from the themes', [W.options(two[0], two, rnd).length, W.options(two[0], two, rnd, more).length], [2, 4]);
check('and its own other word is among them', W.options(two[0], two, rnd, more).includes('cat'), true);
check('el or la has just the two', W.options(genusPerro, cards.es.genus.till, rnd).sort(), ['el', 'la']);

// --- a word to build ------------------------------------------------------------------------
const built = (c) => { const b = W.build(c); return b && b.parts.map(p => (typeof p === 'number' ? `{${b.pieces[p]}}` : p)).join(''); };
check('letters for a word, words for a phrase, and el, the space and the question mark given',
  [built(find('en', 'mat', 'till', 'glass')), built(find('es', 'husdjur', 'till', 'hund')), built(find('en', 'fraser', 'till', 'vad heter du?'))],
  ['{i}{c}{e} {c}{r}{e}{a}{m}', 'el {p}{e}{r}{r}{o}', "{what's} {your} {name}?"]);
const listed = (sv, x, lang) => W.cardsFor({ id: 'l', list: true, words: [[sv, x]] }, lang, 'till')[0];
check('of "mormor / farmor" the first, and nothing in brackets', [built(find('en', 'familj', 'fran', 'grandmother')), built(listed('gå', 'walk (till fots)', 'en')), built(listed('gå', '(to) walk (till fots)', 'en'))],
  ['{m}{o}{r}{m}{o}{r}', '{w}{a}{l}{k}', '{w}{a}{l}{k}']);
check('only an article is given, and a word of two letters can be built', [built(listed('god dag', 'buenos días', 'es')), built(listed('hunden', 'El perro', 'es')), built(listed('nej', 'no', 'es')), built(listed('den', 'la', 'es')), built(listed('gå', 'go', 'en'))],
  ['{b}{u}{e}{n}{o}{s} {d}{í}{a}{s}', 'El {p}{e}{r}{r}{o}', '{n}{o}', '{l}{a}', '{g}{o}']);
check('digits, one letter, el or la and two verb forms are not for building',
  [find('en', 'siffror', 'fran', 'seven'), find('es', 'smaord', 'till', 'till'), genusPerro, go].map(W.build), [null, null, null, null]);
check('built in the right order it is the right answer, in every theme', ['en', 'es'].flatMap(l => all(l).filter((c) => {
  const b = W.build(c);
  return b && !W.judge(c, b.parts.map(p => (typeof p === 'number' ? b.pieces[p] : p)).join('')).ok;
}).map(c => c.key)), []);

// --- lists of one's own ---------------------------------------------------------------------
const parsed = W.parseList('# vecka 12\nhund = dog\nkatt - cat\nhäst – horse\nko\tcow\nfår; sheep\nget: goat\nmamma = mum / mom\n\nbara ett ord\n');
check('a list as teachers write it', parsed.words, [['hund', 'dog'], ['katt', 'cat'], ['häst', 'horse'], ['ko', 'cow'], ['får', 'sheep'], ['get', 'goat'], ['mamma', 'mum|mom']]);
check('a line without a pair is reported with its number', parsed.errors, [{ line: 10, text: 'bara ett ord', half: false }]);
check('three answers that are all right, or more', W.parseList('mamma = mum / mom/mother /mam').words, [['mamma', 'mum|mom|mother|mam']]);
check('a word of one letter is a word', ['å - river', 'ö: island', 'i; in', 'å = river'].map(W.pairOf), [['å', 'river'], ['ö', 'island'], ['i', 'in'], ['å', 'river']]);
check('lines end as they do on any computer, and in none of it is a return left', [W.parseList('hund = dog\r\nkatt = cat\r\nko = cow').words.length, W.parseList('hund = dog\rkatt = cat\rko = cow').words.length,
  ...[W.swapList, W.commasToSlashes].map(f => f('a\r\nb\r\nc = d\r\ne').includes('\r'))], [3, 3, false, false]);
check('a hyphen inside a word is not a separator', W.parseList('t-shirt = t-shirt\nhej då - goodbye').words, [['t-shirt', 't-shirt'], ['hej då', 'goodbye']]);
check('and back to text for editing, however many answers', W.listText([['mamma', 'mum|mom'], ['farmor|mormor|mommo', 'grandmother|grandma|granny']]), 'mamma = mum / mom\nfarmor / mormor / mommo = grandmother / grandma / granny');
const long = W.parseList(Array.from({ length: 205 }, (_, i) => `ord${i} = word${i}`).join('\n'));
check('at most 200 words, and it is told which lines were too many', [long.words.length, long.errors, long.over], [200, [], [201, 202, 203, 204, 205]]);
const backwards = 'dog = hund\n# vecka 12\ncat - katt\nmum / mom = mamma\nbara ett ord\n\nan apple;ett äpple';
check('a list written the other way round is turned, line by line, the rest left as it is',
  W.swapList(backwards), 'hund = dog\n# vecka 12\nkatt = cat\nmamma = mum / mom\nbara ett ord\n\nett äpple = an apple');
check('a comment is not turned, even where it is a pair', W.swapList('# djur = animals\nhund = dog'), '# djur = animals\ndog = hund');
check('and turned twice is as it was, but for the separators', W.parseList(W.swapList(W.swapList(backwards))).words, W.parseList(backwards).words);
const school = 'Läxa i engelska åk 6 v 42: ord från texten\nLär dig orden:\n1 svarade – replied\n2 nickade – nodded\n3. klaga - complain\n'
  + '4) faktiskt = actually\n(5) citat = quote\n6\tväder\tweather\n7 20 = twenty';
check('a numbered list: the numbers are no part of the words, however they are written', W.parseList(school).words.slice(1),
  [['svarade', 'replied'], ['nickade', 'nodded'], ['klaga', 'complain'], ['faktiskt', 'actually'], ['citat', 'quote'], ['väder', 'weather'], ['20', 'twenty']]);
check('a number that is the word stays: 20 = twenty', W.parseList('20 = twenty\nhund = dog').words[0], ['20', 'twenty']);
check('numbers that do not count one by one are words too', W.parseList('3 äpplen = 3 apples\n5 bananer = 5 bananas').words,
  [['3 äpplen', '3 apples'], ['5 bananer', '5 bananas']]);
check('lines that are comments do not count among the pairs', W.parseList('# djur = animals\n# mat = food\n# färg = colour\n1 hund = dog\n2 katt = cat').words, [['hund', 'dog'], ['katt', 'cat']]);
check('a number left out is no matter, but half the lines without one is', ['1 hund = dog\n2 katt = cat\n4 ko = cow', '1 hund = dog\n2 katt = cat\nko = cow\nget = goat'].map(t => W.parseList(t).words[0][0]), ['hund', '1 hund']);
check('one numbered line is no numbered list', W.parseList('1 hund = dog').words, [['1 hund', 'dog']]);
check('pasted in, the numbers come off the lines and nothing else changes',
  W.dropNumbers('Lär dig orden:\r\n1 svarade – replied\r\n2 nickade – nodded'), 'Lär dig orden:\nsvarade – replied\nnickade – nodded');
check('text that is no numbered list comes back as it was', W.dropNumbers('hund = dog\r\nkatt = cat'), 'hund = dog\r\nkatt = cat');
check('the week a heading names', ['Glosor vecka 42', 'Läxa i engelska åk 6 v 42: ord från texten', 'Week 7', 'v.12', 'TV 4', 'av 3 ord', 'vecka 60'].map(W.weekName),
  ['Vecka 42', 'Vecka 42', 'Vecka 7', 'Vecka 12', '', '', '']);
check('a year has the weeks 1 to 53', ['vecka 0', 'vecka 1', 'vecka 53', 'vecka 54'].map(W.weekName), ['', 'Vecka 1', 'Vecka 53', '']);
check('an assignment pasted from the school\'s app: the heading (a pair by its colon) and what to do are left out, the numbers too, and the week names it',
  W.pastedList('Läxa i engelska åk 6 v 42: ord från texten "Rainy Days"\r\nLär dig att säga och skriva orden på engelska:\r\n1 svarade – replied\r\n2 nickade – nodded'),
  { text: 'svarade – replied\nnickade – nodded', name: 'Vecka 42' });
check('above a list without numbers, a short line that is no pair stays: it may be a pair with its separator missing',
  W.pastedList('Glosor vecka 7\nLär dig orden till fredag:\nhund dog\nkatt = cat'), { text: 'hund dog\nkatt = cat', name: 'Vecka 7' });
check('of two weeks in the headings the first, and a comment above the list is kept',
  [W.pastedList('Glosor vecka 7\nProv vecka 8\nhund = dog'), W.pastedList('# djur = animals\nLär dig orden:\nhund = dog')], [{ text: 'hund = dog', name: 'Vecka 7' }, { text: '# djur = animals\nhund = dog', name: '' }]);
check('a list on its own, and a heading on its own, come back as they were',
  [W.pastedList('hund = dog\r\nkatt = cat'), W.pastedList('Glosor vecka 42')],
  [{ text: 'hund = dog\r\nkatt = cat', name: '' }, { text: 'Glosor vecka 42', name: '' }]);
check('nothing in the new first word is read as a separator', W.parseList(W.swapList('kl. 3 = three: o\'clock')).words, [["three: o'clock", 'kl. 3']]);
check('an = in it is taken out, since it would be', ['likhet\ta = b', 'likhet\ta = b = c'].map(t => W.parseList(W.swapList(t)).words[0]), [['a b', 'likhet'], ['a b c', 'likhet']]);
check('the colon of a time or of an ordinal separates nothing', W.parseList('1:a = first\n12:30 – half past twelve\nkl. 12:30: half past twelve\n3:e: third\n20: twenty').words,
  [['1:a', 'first'], ['12:30', 'half past twelve'], ['kl. 12:30', 'half past twelve'], ['3:e', 'third'], ['20', 'twenty']]);
check('a tab or an = goes before any other separator in the line', W.parseList('a - b = c\nett: två\tone: two').words, [['a - b', 'c'], ['ett: två', 'one: two']]);
check('half a pair is no pair, and is told from a line with nothing between its words', W.parseList('= dog\nhund =\nhund = dog\nmamma = /\nkatt -\nbara ett ord').errors.map(e => [e.line, e.half]),
  [[1, true], [2, true], [4, true], [5, true], [6, false]]);

check('words with commas between: the pupil is asked, of short words only',
  ['hund = dog\nstor = big, large', 'ja tack = yes, please', 'big, large = stor', 'hej = hello, how are you my friend', '# stor = big, large', 'hund = dog'].map(W.commaExample),
  ['big, large', 'yes, please', 'big, large', '', '', '']);
check('two words each at the most, and the foreign side before the Swedish', ['stor hund = big dog, large dog', 'stor = very very big, large', 'stor, tjock = big, fat'].map(W.commaExample), ['big dog, large dog', '', 'big, fat']);
check('and then the commas are slashes, in those lines only', W.commasToSlashes('hund = dog\r\n# a, b\nstor - big, large\nhej = hello, how are you my friend'),
  'hund = dog\n# a, b\nstor = big / large\nhej = hello, how are you my friend');
check('a pair in a comment is left alone', W.commasToSlashes('# stor = big, large\nstor = big, large'), '# stor = big, large\nstor = big / large');

const pictured = (...pair) => { const c = W.cardsFor({ id: 'l', list: true, words: [pair] }, 'en', 'till')[0]; return [c.front.text, c.answer, c.pic, c.key]; };
check('an emoji beside either word is its picture, and no part of the word or its key',
  [pictured('hund 🐶', 'dog'), pictured('hund', 'dog 🐶'), pictured('Sverige', 'Sweden 🇸🇪'), pictured('hund', 'doggy 🐕‍🦺')],
  [['hund', 'dog', '🐶', 'en|till|dog|hund'], ['hund', 'dog', '🐶', 'en|till|dog|hund'], ['Sverige', 'Sweden', '🇸🇪', 'en|till|sweden|sverige'], ['hund', 'doggy', '🐕‍🦺', 'en|till|doggy|hund']]);
check('without one, a pair that a theme has gets the theme\'s: ben is a leg, not a bone', [pictured('ben', 'leg')[2], pictured('ben', 'bone')[2], pictured('mamma', 'mother')[2]], ['🦵', null, '👩']);
check('an emoji alone is the question', pictured('🐶', 'dog').slice(0, 3), ['🐶', 'dog', null]);
check('an emoji typed along with the answer does not matter', J('dog 🐶', ['dog'], { lang: 'en' }), [true, 'right']);

// --- sharing a list ----------------------------------------------------------------------------
const list = { name: 'Vecka 12 – åäö', lang: 'es', words: [['hund', 'el perro'], ['år', 'el año'], ['hej', '¡hola!']] };
const link = W.encodeShare(list);
check('a shared list survives the link, åäö, ñ and ¡ included', W.decodeShare(link), list);
check('the link is safe in an address', /^[A-Za-z0-9_-]+$/.test(link), true);
const odd = { name: 'Frågor ????????? >>>>>>>>>', lang: 'en', words: [['va ?????????', 'what >>>>>>>>>']] }, oddLink = W.encodeShare(odd);
check('also with many of the characters an address has no room for', [oddLink.split('-').length > 4, oddLink.split('_').length > 4, /^[A-Za-z0-9_-]+$/.test(oddLink), W.decodeShare(oddLink)], [true, true, true, odd]);
const enc = obj => W.encodeShare({ name: obj.n, lang: obj.l, words: obj.w });
check('nonsense is not a list', ['', '!!!', 'aGVq', enc({ n: 'x', l: 'en', w: [] }), ...['fr', 'constructor', ['en']].map(l => enc({ n: 'x', l, w: [['a', 'b']] }))].map(W.decodeShare), Array(7).fill(null));
check('nor are bytes that are no text', W.decodeShare(Buffer.from('{"n":"\xff","l":"en","w":[["a","b"]]}', 'latin1').toString('base64url')), null);
const hostile = W.decodeShare(enc({ n: 'x'.repeat(500), l: 'en', w: [['<img src=x onerror=alert(1)>', 'y'.repeat(500)], [1, 2], ['ok', 'fine']] }));
check('a hostile list is cut down to text of a sane size',
  [hostile.name.length, hostile.words.length, hostile.words[0][0], hostile.words[0][1].length], [40, 2, '<img src=x onerror=alert(1)>', 80]);
check('a pair with a side missing is left out, and a list without a name gets one',
  W.decodeShare(enc({ n: ' ', l: 'en', w: [['a', ''], ['', 'b'], ['c', 2], ['d', '  '], ['e', 'f', 'g'], ['h'], ['ok', 'fine']] })), { name: 'Delad lista', lang: 'en', words: [['ok', 'fine']] });

// --- Leitner's boxes -------------------------------------------------------------------------------
let st = W.nextStat(null, true, '2026-09-30');
check('right the first time: known at once (box 3)', [st.box, W.statusOf(st)], [3, 'kan']);
st = W.nextStat(st, false, '2026-09-30');
check('wrong: back to box 1, due every day', [st.box, W.isDue(st, '2026-09-30')], [1, true]);
st = W.nextStat(st, true, '2026-09-30');
check('then right: box 2, not due again for two days', [st.box, W.isDue(st, '2026-10-01'), W.isDue(st, '2026-10-02')], [2, false, true]);
st = W.nextStat(st, true, '2026-10-02');
check('right again: box 3, due after a week', [st.box, W.isDue(st, '2026-10-08'), W.isDue(st, '2026-10-09')], [3, false, true]);
check('a word never practised is not due', W.isDue(undefined, '2026-10-01'), false);
const after = (...answers) => answers.reduce((s, right, i) => W.nextStat(s, right, `${2026 + i}-01-01`), null);   // a year between
check('how often a word was asked, and how often it was missed', [after(true, false, true, false), after(true, true, true)].map(s => [s.n, s.w]), [[4, 2], [3, 0]]);
check('box 3 is the last one, and two months the longest wait', [after(false, true, true, true, true, true, true, true), after(true, true, true, true, true, true)].map(s => [s.box, s.s]), [[3, 2], [3, 2]]);
check('what was given is left as it was', (() => { const s = { n: 1, w: 0, box: 3, d: '2026-01-01' }; W.nextStat(s, false, '2026-01-02'); return s; })(), { n: 1, w: 0, box: 3, d: '2026-01-01' });
check('a word without a day is due', W.dueIn({ n: 2, w: 0, box: 3 }, '2026-01-01'), 0);
check('and steps there are none of count as the last', W.dueIn({ n: 9, w: 0, box: 3, s: 9, d: '2026-01-01' }, '2026-01-02'), 59);
const ahead = { n: 3, w: 0, box: 3, d: '2027-06-01', s: 1 };
check('one answered on a day that has not come is due now, and to be right then proves nothing', [W.dueIn(ahead, '2026-12-25'), W.nextStat(ahead, true, '2026-12-25')], [0, { ...ahead, n: 4, d: '2026-12-25' }]);
check('what the boxes are called', [undefined, { box: 1 }, { box: 2 }, { box: 3 }].map(W.statusOf), ['none', 'ova', 'nara', 'kan']);

/* right or wrong on a day, and then how many days it rests */
const rests = (...asked) => { let s = null; return asked.map(([day, right]) => { s = W.nextStat(s, right, day); return W.dueIn(s, day); }); };
check('known when its week is over: three weeks, then two months, and never longer',
  rests(['2026-01-01', true], ['2026-01-08', true], ['2026-01-29', true], ['2026-03-30', true]), [7, 21, 60, 60]);
check('asked before it is due it proves nothing, and rests as long as before', rests(['2026-01-01', true], ['2026-01-03', true], ['2026-01-10', true], ['2026-01-20', true]), [7, 7, 21, 21]);
check('missed, it starts again from the first box', rests(['2026-01-01', true], ['2026-01-08', true], ['2026-01-29', false], ['2026-01-29', true], ['2026-01-31', true]), [7, 21, 0, 2, 7]);
check('how long is left, day by day', ['2026-01-01', '2026-01-04', '2026-01-08', '2026-02-01'].map(day => W.dueIn(W.nextStat(null, true, '2026-01-01'), day)), [7, 4, 0, 0]);
check('across the change to summer time a day is a day', W.dueIn(W.nextStat(null, true, '2026-03-27'), '2026-04-02'), 1);
check('what was known before the longer waits rests its week', W.dueIn({ n: 3, w: 0, box: 3, d: '2026-01-01' }, '2026-01-02'), 6);

// --- right answers that are not to be refused ------------------------------------------------
/* Typed as a child would, on the card of the theme: each is as right as the word that is shown. */
const taken = (l, dir, rows) => rows.split('\n').map(r => r.trim()).filter(Boolean).flatMap((row) => {
  const [front, more] = row.split(': '), of = Object.values(cards[l]).filter(t => !t.topic.kind).flatMap(t => t[dir]).filter(c => c.front.text === front);
  return more.split(', ').filter(a => !of.some(c => { const res = W.judge(c, a); return res.verdict === 'right' && !/stavas|artikel/.test(res.note); })).map(a => `${front}: ${a}`);
});
check('the Swedish as it is also written, and the other word for it', taken('en', 'fran', `
  today: i dag, idag
  tomorrow: i morgon, imorgon
  yesterday: i går, igår
  goodbye: hej då, hejdå, adjö
  good morning: god morgon, godmorgon
  good night: god natt, godnatt
  hello: hej, hallå
  you're welcome: varsågod, var så god, ingen orsak
  excuse me: ursäkta mig
  like: tycka om, gilla
  live: bo, leva
  talk: prata, tala
  go: gå, åka
  play: spela, leka
  doctor: läkare, doktor
  shop: affär, butik
  desk: bänk, skolbänk, skrivbord
  rubber: suddgummi, sudd
  break: rast, paus
  homework: läxa, läxor
  stairs: trappa, trappor
  biscuit: kaka, småkaka, kex
  sweets: godis, sötsaker
  dinner: middag, kvällsmat
  t-shirt: t-tröja
  hat: mössa, hatt
  computer game: datorspel, dataspel, tv-spel
  easy: lätt, enkel
  fast: snabb, fort
  small: liten, små
  good: bra, god
  happy: glad, lycklig
  surprised: förvånad, överraskad
  mountain: berg, fjäll
  river: flod, älv, å
  singer: sångare, sångerska
  scientist: forskare, vetenskapsman
  present: present, julklapp, gåva
  something: något, någonting
  then: sedan, sen, då
  it's one o'clock: klockan är ett, klockan är 1
  half past four: halv fem, halv 5`), []);
check('and the English', taken('en', 'till', `
  lila: purple, violet
  barn: child, children, a child
  hals: neck, throat
  middag: dinner, supper
  lektion: lesson, class
  polis: police officer, the police
  ledsen: sad, unhappy
  under: under, underneath
  hej: hello, hey
  förlåt: sorry, I'm sorry, I am sorry
  jag är tolv år: I'm 12, I am 12 years old`), []);
check('a word that is right in one of the languages only is so there: "el niño" is a boy, "a child" is not', [
  ...taken('es', 'fran', 'el niño: barn, pojke\n la garganta: hals').map(x => x.split(':')[0]), ...taken('en', 'fran', 'child: pojke'), ...taken('es', 'fran', 'el gorro: hatt')],
['la garganta', 'child: pojke', 'el gorro: hatt']);
check('another word of the theme is still another word', taken('en', 'fran', 'cake: kaka\n sorry: ursäkta\n sea: sjö\n sad: arg'), ['cake: kaka', 'sorry: ursäkta', 'sea: sjö', 'sad: arg']);

// --- a slash that belongs to the word, and answers that are signs --------------------------------
const pairs = text => W.parseList(text).words;
const own = (line, dir = 'till', l = 'en') => W.cardsFor({ id: 'l1', list: true, words: pairs(line) }, l, dir)[0];
const ofList = (line, typed, dir) => W.judge(own(line, dir), typed).verdict;
check('a slash stands between two answers, but not in a speed, a fraction or a date', pairs('mamma = mum/mom\nen/ett = a/an\nkm i timmen = km/h\nen halv = 1/2\njulafton = 24/12\noch/eller = and/or\nhalv = 1/2 / half'),
  [['mamma', 'mum|mom'], ['en|ett', 'a|an'], ['km i timmen', 'km/h'], ['en halv', '1/2'], ['julafton', '24/12'], ['och/eller', 'and/or'], ['halv', '1/2|half']]);
check('such a word is asked whole', [own('fart = km/h').answer, ofList('fart = km/h', 'km/h'), ofList('fart = km/h', 'km / h'), ofList('fart = km/h', 'km'), ofList('en halv = 1/2', '1/2')],
  ['km/h', 'right', 'right', 'wrong', 'right']);
check('and comes back out of the editor as it went in', ['fart = km/h', 'halv = 1/2 / half', 'mamma = mum / mom'].map(t => W.listText(pairs(t))), ['fart = km/h', 'halv = 1/2 / half', 'mamma = mum / mom']);
const kmOrH = W.cardsFor({ id: 'l1', list: true, words: [['fart', 'km|h']] }, 'en', 'till')[0];
check('several right answers with a slash between are right, and with a wrong one among them are not',
  [['mum/mom'], ['mom / mum'], ['mum/dad'], ['mum/']].map(([t]) => ofList('mamma = mum / mom', t)).concat(W.judge(kmOrH, 'km/h').verdict), ['right', 'right', 'wrong', 'right', 'right']);
check('so is the whole of a word with a slash in it', ['mormor / farmor', 'mormor/farmor', 'farmor'].map(t => W.judge(cards.en.familj.fran.find(c => c.answer === 'mormor / farmor'), t).verdict), ['right', 'right', 'right']);
check('an alternative that is empty is none', [pairs('mamma = / mom\nhund / = dog'), own('mamma = / mom').answer, ofList('mamma = / mom', 'mom')], [[['mamma', 'mom'], ['hund', 'dog']], 'mom', 'right']);
check('a semicolon between words in the answer stands between two answers, and in a sentence it does not', pairs('hund = dog; hound\nhund; dog; hound\nhej = hello there; how are you doing'),
  [['hund', 'dog|hound'], ['hund', 'dog|hound'], ['hej', 'hello there; how are you doing']]);
check('an answer that is a sign is read as it is', [['!', '!'], ['!', '?'], ['!', ' '], ['?!', '? !'], ['+', '+']].map(([x, t]) => ofList(`tecken = ${x}`, t)), ['right', 'wrong', 'empty', 'right', 'right']);
check('but a sign is no answer to a word', ofList('hund = dog', '!'), 'empty');
check('of four signs to choose from all four are there', W.options(own('a = !'), W.cardsFor({ id: 'l1', list: true, words: [['a', '!'], ['b', '?'], ['c', ';'], ['d', ':']] }, 'en', 'till'), rnd).sort(), ['!', ':', ';', '?']);
check('a word is asked from its picture, whichever way is chosen', ['till', 'fran'].flatMap(dir => ['🐶 = dog', 'hund = 🐶', 'hund 🐶 = dog'].map(l => own(l, dir)).map(c => `${c.front.text}-${c.answer}`)),
  ['🐶-dog', '🐶-hund', 'hund-dog', '🐶-dog', '🐶-hund', 'dog-hund']);
const picturesOnly = W.wordbook([{ id: 'l1', list: true, words: [['hund', '🐶'], ['🐱', 'cat'], ['katt', 'cat']] }], 'en');
check('and is found as the word it is', [picturesOnly.sv.get('katt').map(e => e.text), picturesOnly.x.get('cat').map(e => e.text)], [['cat'], ['🐱', 'katt']]);
check('how a word is pronounced need not be written, and is not read out', ['dog', 'dog dɒg', 'cat'].map(t => ofList('hund = dog [dɒg]', t)).concat(own('hund = dog [dɒg]').say, W.hint(own('hund = dog [dɒg]'))),
  ['right', 'right', 'wrong', 'dog', tip('d__')]);
check('a gap written with three dots is a gap', ['my name is Kim', 'my name'].map(t => ofList('jag heter ... = my name is ...', t)), ['right', 'wrong']);

// --- a colon in a word, and a numbered list turned round --------------------------------------------
check('the colon of an ending does not split the line where something else can', pairs("EU:s flagga - the EU flag\nTV:n: the TV\nUSA:s president; the president of the US\nhund: dog"),
  [['EU:s flagga', 'the EU flag'], ['TV:n', 'the TV'], ['USA:s president', 'the president of the US'], ['hund', 'dog']]);
check('and does where nothing else can', pairs('hund:en'), [['hund', 'en']]);
check('a numbered list turned round has no numbers among its words', W.swapList('1. dog = hund\n2. cat = katt\n\n3. cow = ko'), 'hund = dog\nkatt = cat\n\nko = cow');
check('and figures that are no numbers of a list stay', W.swapList('3 apples = 3 äpplen\n5 bananas = 5 bananer'), '3 äpplen = 3 apples\n5 bananer = 5 bananas');

// --- verbs as the card writes them ------------------------------------------------------------------
const verb = (base, typed) => W.judge(cards.en.irr1.till.concat(cards.en.irr2.till, cards.en.irr3.till).find(c => c.base === base), typed).verdict;
const several = ['irr1', 'irr2', 'irr3'].flatMap(id => cards.en[id].till).filter(c => c.past.length > 1 || c.part.length > 1);
check('all the forms of a verb that has several, as its card writes them', [several.length > 2, several.filter(c => W.judge(c, c.full).verdict !== 'right' || W.judge(c, `${c.past.join('/')} ${c.part.join('/')}`).verdict !== 'right').map(c => c.base)], [true, []]);
check('with a letter wrong it is nearly right, and the other way about it is wrong', [verb('be', 'was/were ben'), verb('go', 'gone went'), verb('go', 'went gone')], ['almost', 'wrong', 'right']);
check('each row of a verb in six persons says which person it is', cards.es.konj1.till.slice(0, 6).map(c => c.who), ['jag', 'du', 'han / hon', 'vi', 'ni', 'de']);

// --- a Spanish word with the ending of its other form -----------------------------------------------
const es = text => W.parseList(`x = ${text}`, 'es').words[0][1];
const ENDINGS = {
  'niño/a': 'niño|niña', 'niña/o': 'niña|niño', 'niños/as': 'niños|niñas', 'cansado/-a': 'cansado|cansada', 'cansado/da': 'cansado|cansada', 'niño / a': 'niño|niña', 'Niño/a': 'Niño|Niña', 'NIÑO/A': 'NIÑO|NIÑA',
  'profesor/a': 'profesor|profesora', 'profesor/ra': 'profesor|profesora', 'profesor, -ora': 'profesor|profesora', 'inglés/a': 'inglés|inglesa', 'inglés, -esa': 'inglés|inglesa', 'alemán/a': 'alemán|alemana',
  'campeón/ona': 'campeón|campeona', 'español/a': 'español|española', 'españoles/as': 'españoles|españolas', 'jueces/as': 'jueces|juezas', 'presidente/a': 'presidente|presidenta', 'este/a': 'este|esta', 'un/a': 'un|una', 'primer/a': 'primer|primera', 'muchacho/cha': 'muchacho|muchacha',
};
check('a word with the ending of its other form is the two words', Object.keys(ENDINGS).map(t => [t, es(t)]), Object.entries(ENDINGS));
const PHRASES = {
  'el/la niño/a': 'el niño|la niña', 'el niño/a': 'el niño|la niña', 'la niña/o': 'la niña|el niño', 'todos los niños/as': 'todos los niños|todas las niñas', 'del niño/a': 'del niño|de la niña', 'de la niña/o': 'de la niña|del niño',
  'estoy cansado/a': 'estoy cansado|estoy cansada', '¿Estás cansado/a?': '¿Estás cansado?|¿Estás cansada?', 'soy alto/a y rubio/a': 'soy alto y rubio|soy alta y rubia', 'estaba cansado/a ayer': 'estaba cansado ayer|estaba cansada ayer', 'mi hermano/a mayor': 'mi hermano mayor|mi hermana mayor', 'con un amigo/a': 'con un amigo|con una amiga',
  'el/la estudiante': 'el estudiante|la estudiante', 'los/las jóvenes': 'los jóvenes|las jóvenes', 'él/ella es': 'él es|ella es', 'estoy cansado/cansada': 'estoy cansado|estoy cansada', 'guapo/a / bonito/a': 'guapo|guapa|bonito|bonita',
  'niño/a; chico/a': 'niño|niña|chico|chica', 'niño/a 🧒': 'niño 🧒|niña 🧒',
};
check('and a phrase with one is the whole phrase each way, with the article that goes with it', Object.keys(PHRASES).map(t => [t, es(t)]), Object.entries(PHRASES));
const TWO = {
  'el abuelo/la abuela': 'el abuelo|la abuela', 'el abuelo / la abuela': 'el abuelo|la abuela', 'al baño / a la playa': 'al baño|a la playa', 'al baño/a la playa': 'al baño|a la playa', 'de vez en cuando/a veces': 'de vez en cuando|a veces', 'a caballo/a pie': 'a caballo|a pie',
  'voy al médico/a comprar': 'voy al médico|a comprar', 'mañana/no': 'mañana|no', 'el cuello/ella': 'el cuello|ella', 'todas/dos': 'todas|dos', 'ellas/los pantalones': 'ellas|los pantalones', 'hacia/a': 'hacia|a', 'por/a': 'por|a', 'en/a': 'en|a',
  'casa/hogar': 'casa|hogar', 'plato/lata': 'plato|lata', 'el/la': 'el|la', 'coche/auto/carro': 'coche|auto|carro', 'y/o': 'y/o', '60 km/h': '60 km/h', '1/2': '1/2',
};
check('what is two answers, or has a slash of its own, is as it was', Object.keys(TWO).map(t => [t, es(t)]), Object.entries(TWO));
check('back in the editor and read once more they are the same', [ENDINGS, PHRASES, TWO].flatMap(Object.values).filter(field => W.parseList(W.listText([['x', field]]), 'es').words[0][1] !== field), []);
check('only in Spanish: not in an English list, nor in the Swedish of a Spanish one', [W.parseList('en, ett = an/a\nden = the/a', 'en').words.map(p => p[1]), W.parseList('niño/a = niño', 'es').words[0][0]], [['an|a', 'the|a'], 'niño|a']);
const tired = 'estoy muy cansado/a porque he trabajado mucho hoy en casa';
check('a phrase too long to be kept both ways is kept as it begins, whole', es(tired), tired.replace('/a', ''));
check('a word with its ending after a comma is not asked about: it is no word with another beside it', ['x = niño, -a', 'x = guapo, bonito'].map(W.commaExample), ['', 'guapo, bonito']);

const listCard = (field, lang = 'es') => W.cardsFor({ id: 'l1', list: true, words: [['x', field]] }, lang, 'till')[0];
const judged = (field, typed) => typed.map(t => W.judge(listCard(field), t).verdict);
check('each of the two is right, and both as they stand on the sheet, but not the ending alone',
  [judged(es('niño/a'), ['niño', 'niña', 'niño/a', 'niña/o', 'niño / niña', 'a']), judged(es('estoy cansado/a'), ['estoy cansado', 'estoy cansada', 'estoy cansado/a', 'cansada'])],
  [['right', 'right', 'right', 'right', 'right', 'wrong'], ['right', 'right', 'right', 'wrong']]);
check('with the ending in brackets too, and the card keeps its name', [judged('niño(a)', ['niño', 'niña', 'niño(a)']), judged('el niño(a)', ['la niña', 'el niña']), listCard('niño(a)').key], [['right', 'right', 'right'], ['right', 'article'], 'es|till|nino a|x']);
check('a list kept, or shared, with the ending for an answer gets the word, and no card another name',
  [W.decodeShare(W.encodeShare({ name: 'x', lang: 'es', words: [['barn', 'niño|a'], ['trött', 'estoy cansado|a'], ['till', 'hacia|a']] })).words.map(p => p[1]), listCard('niño|a').key === listCard(W.wholeWords('niño|a')).key,
    ['el|la niño|a', 'niño|niña', 'casa'].map(W.wholeWords), W.decodeShare(W.encodeShare({ name: 'x', lang: 'en', words: [['en', 'one|a']] })).words],
  [['niño|niña', 'estoy cansado|estoy cansada', 'hacia|a'], true, ['el|la niño|a', 'niño|niña', 'casa'], [['en', 'one|a']]]);

// --- a list whose first word is a week ---------------------------------------------------------------
const WEEKS = ['vecka 5 = week 5\nvecka 6 = week 6\nhund = dog', 'vecka 5 - week 5\nhund - dog', 'vecka 5\tweek 5\nhund\tdog', 'i vecka 5 = in week five\nhund = dog', 'vecka 5: semana 5\nhund: perro'];
check('a pair that names a week is a word of the list, and no heading', WEEKS.map(W.pastedList), WEEKS.map(text => ({ text, name: '' })));
check('below a heading too', W.pastedList('Glosor v 42 - engelska\nvecka 5 = week 5\nhund = dog'), { text: 'vecka 5 = week 5\nhund = dog', name: 'Vecka 42' });
check('a heading is still one, though it could be a pair', ['Glosor v 42 - engelska', 'Vecka 42: djur', 'v 42 - v 43', 'Läxa v: 42'].map(h => W.pastedList(`${h}\nhund = dog`).text), ['hund = dog', 'hund = dog', 'hund = dog', 'Läxa v: 42\nhund = dog']);

// --- a text cut to its room, and the longest list there can be ------------------------------------------
const PICTURES = ['👨‍👩‍👧‍👦', '🇸🇪', '👍🏽', '1️⃣', '🏴󠁧󠁢󠁳󠁣󠁴󠁿', '❤️', '🧒', '👩🏾‍🚒'];
check('a text that is cut never ends in half a picture: it has the whole of it, or nothing',
  PICTURES.map(pic => Array.from({ length: pic.length + 2 }, (_, i) => W.cut(`ab${pic}cd`, i + 1)).filter(t => !['a', 'ab', `ab${pic}`, `ab${pic}c`].includes(t))), PICTURES.map(() => []));
check('of several beside each other those that have room stay', [W.cut('🐶🐱🐭', 5), W.cut('🇸🇪🇪🇸', 6), W.cut('  hund  ', 40)], ['🐶🐱', '🇸🇪', 'hund']);
const longest = sign => ({ name: sign.repeat(40), lang: 'es', words: Array.from({ length: 200 }, (_, i) => [0, 1].map(side => `${i}${side}`.padEnd(80, sign))) });
check('the longest list there can be survives the link, in any letters', ['a', 'å', '€', '語', '"', '\\'].filter(sign => JSON.stringify(W.decodeShare(W.encodeShare(longest(sign)))) !== JSON.stringify(longest(sign))), []);
check('and what is longer than any list is not read at all', W.decodeShare('A'.repeat(200000)), null);

console.log(`\n${checks - failures.length} of ${checks} checks passed.`);
process.exit(failures.length ? 1 : 0);
