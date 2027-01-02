/*
  The field that takes a search, a list or whole sentences: which sorts are
  meant, and who ate them. By what rules a sentence is read is told in
  SENTENCES.md; more than two thousand are read by test-sentences.js.
  Run: node gronsaker/tests/test-text.js
*/
'use strict';
const assert = require('node:assert');
const T = require('../js/gronsaker-text.js');
const V = require('../js/gronsaker-veg.js');
let checks = 0;
const ok = (what, cond, more) => { checks++; if (!cond) assert.fail(what + (more ? ': ' + more : '')); };
const same = (what, a, b) => { checks++; assert.deepStrictEqual(a, b, what); };

const FAMILY = [{ id: 'M', name: 'Mamma' }, { id: 'P', name: 'Pappa' }, { id: 'E', name: 'Elsa' }, { id: 'N', name: 'Nils' }];
const OLIVER = [...FAMILY, { id: 'O', name: 'Oliver' }];
/** "gurka:MPEN tomat:E ?ord ¿johan !potatis @tacos:MP" — what was read, in one line; ¿ is somebody nobody is called, and ¿? may be that or something one eats. */
const line = (text, family = FAMILY, more = {}) => {
  const r = T.read(text, { family, ...more });
  return [...r.list.map(x => `${x.id}:${x.who.join('')}`), ...r.dishes.map(d => `@${d.id}:${d.who.join('')}`), ...r.unknown.map(u => (u.person ? '¿' : '?') + (u.either ? '?' : '') + u.word), ...r.notes.map(n => '!' + n.id)].join(' ');
};
const says = (text, want, family, more) => same(JSON.stringify(text), line(text, family, more), want);

// ── Lists: for those who are ticked, or for all ─────────────────────────────
says('morot gurka majs', 'morot:MPEN gurka:MPEN majs:MPEN');
says('morot, gurka', 'morot:E gurka:E', FAMILY, { now: ['E'] });
says('två morötter och lite gurka', 'morot:MPEN gurka:MPEN');
says('Pak-choi & pak choi + sallad', 'pakchoi:MPEN gronsallad:MPEN');
says('röda paprikor och haricots verts', 'rodpaprika:MPEN gronabonor:MPEN');
says('gul lök, röd lök, vit lök', 'gullok:MPEN rodlok:MPEN ?vit');
says('gröna ärter, gröna bönor, svarta bönor och vita bönor', 'arter:MPEN gronabonor:MPEN svartabonor:MPEN vitabonor:MPEN');
says('gurka gurka gurka', 'gurka:MPEN');

// Fruit, berries, nuts and seeds, as they are and in what is made of them.
says('två äpplen och en halv banan', 'apple:MPEN banan:MPEN');
says('russin, torkade aprikoser och katrinplommon', 'russin:MPEN aprikos:MPEN katrinplommon:MPEN');
says('torkade druvor, korinter och gröna druvor', 'russin:MPEN vindruvor:MPEN');
// Prunes by their other name, as dried plums, and written in two. But a Katrin in the family has had fresh ones.
says('Elsa åt tre sviskon, Nils ett plommon', 'katrinplommon:E plommon:N');
says('torkade plommon, krikon och mirabeller', 'katrinplommon:MPEN plommon:MPEN');
says('plommonspäckad fläskkarré med äppelmos', 'katrinplommon:MPEN apple:MPEN');
says('katrin plommon och banan', 'katrinplommon:MPEN banan:MPEN');
says('katrin plommon och banan', 'plommon:K banan:K', [...FAMILY, { id: 'K', name: 'Katrin' }]);
says('Katrin åt katrinplommon, Nils åt plommon', 'katrinplommon:K plommon:N', [...FAMILY, { id: 'K', name: 'Katrin' }]);
same('what is made of prunes is asked about with prunes, what is made of plums with plums', ['katrinplommonpuré', 'sviskonkräm', 'plommonpuré', 'plommonkräm'].map(w => T.read(w, { family: FAMILY }).unknown.map(u => u.like)), [[['katrinplommon']], [['katrinplommon']], [['plommon']], [['plommon']]]);
says('Elsa åt jordnötssmör på mackan, Nils åt blåbärssoppa', 'jordnotter:E blabar:N');
says('solroskärnor, pumpakärnor och chiapudding', 'solrosfron:MPEN pumpafron:MPEN chiafron:MPEN');
says('jordgubbar med mjölk', 'jordgubbar:MPEN');
says('röda vinbär, svarta vinbär och druvor', 'rodavinbar:MPEN svartavinbar:MPEN vindruvor:MPEN');
// Juice is none of it, whatever it is pressed of.
says('apelsinjuice och banan', 'banan:MPEN !juice');
says('Elsa åt morot, Nils drack äppeljuice', 'morot:E !juice');
// A word for several is asked about, and nobody gets anything until it is answered.
for (const [text, ask, first] of [['Elsa åt frukt', 'Vilken frukt var det?', 'apple'], ['Elsa åt bär', 'Vilka bär var det?', 'jordgubbar'], ['Elsa åt nötter', 'Vilka nötter var det?', 'mandel'], ['Elsa åt frön', 'Vilka frön var det?', 'solrosfron'], ['Elsa åt melon', 'Vilken melon var det?', 'vattenmelon'], ['Elsa åt vinbär', 'Vilka vinbär var det?', 'svartavinbar'], ['Elsa åt citrusfrukt', 'Vilken citrusfrukt var det?', 'apelsin']]) {
  const r = T.read(text, { family: FAMILY });
  same(text + ': ' + ask, [r.list, r.unknown.length, r.unknown[0].ask, r.unknown[0].like[0]], [[], 1, ask, first]);
}

// ── Sentences ───────────────────────────────────────────────────────────────
says('Alla åt gurka och tomat, Elsa åt broccoli också.', 'gurka:MPEN tomat:MPEN broccoli:E');
says('Alla utom Nils åt broccoli. Nils åt inte lök.', 'broccoli:MPE');
says('Elsa och Nils åt morot och gurka. Pappa åt gul lök', 'morot:EN gurka:EN gullok:P');
says('Alla åt broccoli men inte Nils', 'broccoli:MPE');
says('Alla åt broccoli, utom Nils och Elsa', 'broccoli:MP');
says('Nils åt inte broccoli, lök eller majs, men gurka', 'gurka:N');
says('Nils åt majs men inte broccoli, Elsa åt lök', 'majs:N gullok:E');
says('Elsa: morot, gurka\nNils: tomat', 'morot:E gurka:E tomat:N');
says('Elsa\nmorot\ngurka\n\nNils\ntomat', 'morot:E gurka:E tomat:N');
says('Tomat åt alla. Morot åt Elsa och gurka åt Nils och Pappa', 'tomat:MPEN morot:E gurka:PN');
says('Nils åt majs. Tomat åt alla.', 'majs:N tomat:MPEN');
says('Elsa åt morot. Och gurka.', 'morot:E gurka:E');
says('gurka till Elsa och morot till Nils', 'gurka:E morot:N');
says('ELSA ÅT MOROT OCH NILS ÅT GURKA', 'morot:E gurka:N');
says('Vi åt soppa med morötter, palsternacka och purjolök', 'morot:MPEN palsternacka:MPEN purjolok:MPEN');
says('Elsa åt morot, gurka', 'morot:E gurka:E', FAMILY, { now: ['N'] });
says('Elsa åt majs, gurka och tomat till Nils, lök till Pappa och Mamma', 'majs:E gurka:N tomat:N gullok:MP');
says('Mamma åt vita bönor i tomatsås, Pappa åt hummus', 'vitabonor:M tomat:M kikarter:P');

// ── Slips of the finger, and what is not known ──────────────────────────────
says('Elsa åt morrot och brocoli och spenatt', 'morot:E broccoli:E spenat:E');
says('Elsa åt gurja, tonat och mroot', 'gurka:E tomat:E morot:E');               // the key beside the right one, and two that have changed places
says('potatis och morot', 'morot:MPEN !potatis');
says('banan, blåbär och gurka', 'banan:MPEN blabar:MPEN gurka:MPEN');
same('an unknown word comes with what it may be', T.read('majs, bönor', { family: FAMILY }).unknown.map(u => [u.word, u.like.includes('gronabonor') && u.like.includes('vitabonor')]), [['bönor', true]]);
says('kidneybönor, bönor', 'kidneybonor:MPEN');                             // which ones has been said already
says('', ''); says(' ,. ', ''); says('och', ''); says('Elsa', '');
ok('a name without food says that somebody was named', T.read('Elsa', { family: FAMILY }).named);

// ── Somebody whom the family is not called ──────────────────────────────────
// What they ate goes to nobody: not to the one named before, and not to all.
says('Johan åt broccoli', '¿johan');
says('Elsa åt morot och gurka, johan åt broccoli.', 'morot:E gurka:E ¿johan');
says('Johan och Elsa åt broccoli', 'broccoli:E ¿johan');
says('Elsa och Johan åt broccoli', 'broccoli:E ¿johan');
says('Elsa, Johan och Nils åt majs', 'majs:EN ¿johan');
says('Elsa och hennes kompis åt majs', 'majs:E ¿kompis');
says('Morten åt gurka', '¿morten');                                          // one letter from "moroten"
says('mamma åt gurka', '¿mamma', [{ id: 'X', name: 'Anna' }]);
says('Barnen åt morot', '¿barnen');
says('Alla barnen åt gurka, mamma åt majs', 'majs:M ¿barnen');
says('Farmor och farfar åt sparris, Elsa åt ärter', 'arter:E ¿farmor ¿farfar');
says('gurka till mormor och majs till Elsa', 'majs:E ¿mormor');
says('Elsa åt gurka. Hon åt också tomat.', 'gurka:E tomat:E');
says('Elsa och Nils åt gurka. Hon åt tomat', 'gurka:EN ¿hon');
says('Hon åt tomat', '¿hon');
says('Elsa sprang och Nils åt majs', 'majs:N');
says('Elsa åt gurka och majs, supergott', 'gurka:E majs:E');
// "Jag" is whoever writes: the only one that is ticked, or somebody one has to ask for.
says('Elsa åt morot, jag åt broccoli', 'morot:E ¿jag');
says('Elsa åt morot, jag åt broccoli', 'morot:E broccoli:M', FAMILY, { now: ['M'] });
says('Elsa och jag åt majs', 'majs:E ¿jag');
says('Jag och Elsa åt majs', 'majs:ME', FAMILY, { now: ['M'] });
says('gurka till mig och majs till Elsa', 'majs:E ¿mig');
says('Jag åt broccoli', 'broccoli:X', [{ id: 'X', name: 'Anna' }]);
says('morot som jag och Elsa', 'morot:MPEN');
same('it is said that it is oneself', T.read('jag åt okra', { family: FAMILY }).unknown, [{ word: 'jag', like: [], person: true, self: true }, { word: 'okra', like: [] }]);
// What is not known is not always somebody, and has its place in the sentence like the rest.
says('Okra åt Elsa', '?okra');
says('Okra åt Elsa och Nils, majs åt alla', 'majs:MPEN ?okra');
says('Okra åt alla utom Nils, majs åt Elsa', 'majs:E ?okra');
says('Morot åt alla utom Nils, majs åt Elsa', 'morot:MPE majs:E');
says('Elsa åt okra och morot, Nils åt majs', 'morot:E majs:N ?okra');
says('Elsa okra, Nils majs', 'majs:N ?okra');
says('Elsa åt gurka, okra och Johan åt majs', 'gurka:E ?okra ¿johan');
says('Nils åt inte okra, gurka', '');
says('Elsa åt gurka men inte okra', 'gurka:E');
says('Alla åt okra och gurka men inte Nils', 'gurka:MPE ?okra');
says('Elsa åt potatis', '!potatis');
says('Elsa åt morot, gurka och okra, Nils åt tomat', 'morot:E gurka:E tomat:N ?okra');
says('Elsa åt morot gurka och okra Nils åt tomat', 'morot:E gurka:E tomat:N ?okra');
says('Elsa åt morot och gurkka och Nils åt tomat', 'morot:E gurka:E tomat:N');
says('Elsa åt morot och potatis och Nils åt tomat', 'morot:E tomat:N !potatis');
// It may be either: then it is asked in both ways.
says('Elsa åt gurka och okra och Nils åt tomat', 'gurka:E tomat:N ¿?okra');
says('Johan, Nils åt tomat', 'tomat:N ¿?johan');
says('Elsa åt gurka och Johan tomat', 'gurka:E ¿?johan');
says('Elsa åt Gurka och Okra och Tomat', 'gurka:E tomat:E ?okra');
says('broccoli till fiskgrytan', 'broccoli:MPEN');
says('broccoli till festen', 'broccoli:MPEN');
same('and with what it may be', T.read('Elsa åt morot och hallonsylt och Nils åt tomat', { family: FAMILY }).unknown.map(u => [u.either, u.like]), [[true, ['hallon']]]);
same('a word for several is nobody', T.read('Elsa åt morot och bönor och Nils åt tomat', { family: FAMILY }).unknown.map(u => [!!u.either, !!u.person, u.ask]), [[false, false, 'Vilka bönor var det?']]);
// What people say without thinking of it is not asked about: when, where, how much, how good, and what else was on the plate.
for (const [text, want] of [
  ['Elsa har redan ätit gurka', 'gurka:E'], ['Nils åt precis en banan', 'banan:N'], ['Vi åt faktiskt broccoli idag', 'broccoli:MPEN'], ['Nils åt jättemycket morötter', 'morot:N'],
  ['Pappa åt nästan hela blomkålen', 'blomkal:P'], ['Alla åt minst en morot', 'morot:MPEN'], ['På förmiddagen åt Elsa ett päron', 'paron:E'], ['Elsa åt skolmat med vitkål och morot', 'vitkal:E morot:E'],
  ['Nils tog en klase vindruvor', 'vindruvor:N'], ['Mamma tog en näve cashewnötter', 'cashewnotter:M'],
  ['Vi plockade blåbär i skogen', 'blabar:MPEN'], ['Elsa plockade och åt hallon i trädgården', 'hallon:E'], ['Vi köpte jordgubbar på torget', 'jordgubbar:MPEN'], ['Nils åt halva bananen och Elsa resten', 'banan:EN'],
  ['Pappa åt fler tomater än Nils', 'tomat:P'], ['Nils åt ett par tomater', 'tomat:N'], ['Vi åt hembakat bröd med solrosfrön och linfrön', 'solrosfron:MPEN linfron:MPEN'], ['Elsa åt knäckemacka med gurka', 'gurka:E'],
  ['Pappa åt salta pistagenötter', 'pistagenotter:P'], ['Elsa åt äppelklyftor till mellis', 'apple:E'],
  ['Elsa gillade faktiskt rödbetor', 'rodbeta:E'], ['Nils åt kikärter direkt ur burken', 'kikarter:N'], ['Elsa åt vattenmelon ute i solen', 'vattenmelon:E'], ['Pappa tog med sig ett äpple till träningen', 'apple:P'],
  ['Mamma lade lök i såsen', 'gullok:MPEN'], ['Det fanns tomat i såsen', 'tomat:MPEN'], ['Såsen innehöll lök och morot', 'gullok:MPEN morot:MPEN'], ['Elsa åt en jättestor morot', 'morot:E'], ['Vi åt hemodlade tomater', 'tomat:MPEN'],
  ['Elsa åt en jättegod morot och nyplockade hallon', 'morot:E hallon:E'], ['Elsa åt egenodlad sallad', 'gronsallad:E'], ['Vi åt kvällsmacka med tomat', 'tomat:MPEN'], ['Nils åt kycklinggryta med finhackad lök', 'gullok:N'], ['Nils åt en halv burk majs', 'majs:N'], ['Vi åt resterna av soppan med palsternacka', 'palsternacka:MPEN'],
  ['Nils åt en banan i bilen på vägen hem', 'banan:N'], ['Elsa åt sin broccoli utan att klaga', 'broccoli:E'],
  // Other ways to eat, and to be given.
  ['Pappa käkade banan', 'banan:P'], ['Elsa knaprade morötter och Nils mumsade på vindruvor', 'morot:E vindruvor:N'], ['Mamma gav Elsa morot och Nils fick gurka', 'morot:E gurka:N'],
  // What was left on the plate, and what somebody never had.
  ['Nils åt gurkan men lämnade tomaten', 'gurka:N'], ['Elsa petade i ärtorna men åt majsen', 'majs:E'], ['Elsa har aldrig ätit fänkål', ''], ['Nils vägrade äta broccoli men åt majs', 'majs:N'], ['Elsa åt ingenting', ''],
  // Whoever treats the others is not the only one who had it, and need not be of the family.
  ['Mormor bjöd på krusbär', 'krusbar:MPEN'], ['Farmor och farfar bjöd på vattenmelon', 'vattenmelon:MPEN'], ['Pappa bjöd på jordgubbar', 'jordgubbar:MPEN'],
  // Somebody new begins, though an "och" stands before the name.
  ['Vi var på kalas och Elsa åt popcorn och vindruvor', 'vindruvor:E'], ['Elsa var hungrig och Nils åt gurka', 'gurka:N'], ['Elsa och hennes kompis och Nils åt gurka', 'gurka:EN ¿kompis'], ['Elsa åt gurka, Nils också och Pappa åt majs', 'gurka:EN majs:P'], ['Vi båda, Elsa och Nils, åt gurka', 'gurka:MPEN'],
  // But this is asked about.
  ['Vi rostade rotsaker i ugnen', '@rotsaker:MPEN'], ['Nils åt en rotfrukt', '?rotfrukt'], ['Mamma åt nötmix', '@notblandning:M'], ['Elsa åt studentblandning', '@notblandning:E'], ['Vi åt skogsbär', '?skogsbär'], ['Elsa åt en påse nötter', '?nötter'], ['Elsa åt gröt med lingonsylt', '?lingonsylt'], ['Elsa åt kompost', '?kompost'],
]) says(text, want);
// Guests, who are neither eaten nor asked for.
says('Vi hade gäster och åt broccoli och morötter', 'broccoli:MPEN morot:MPEN');
says('Vi fick besök av mormor och åt sparris', 'sparris:MPEN');
says('Elsa åt mormors köttbullar och gurka', 'gurka:E');
says('Nils åt Elsas gurka', 'gurka:N');
says('Elsas gurka och morot', 'gurka:E morot:E');
says('Nils åt tomat och Elsas gurka', 'tomat:N gurka:N');
says('Nils åt tomat, Elsas morot', 'tomat:N morot:E');
says('Vi och gästerna åt majs', 'majs:MPEN ¿gästerna');
// What else there is on a plate says nothing.
says('Elsa åt fiskpinnar med morot och chips, Nils åt tomat och glass', 'morot:E tomat:N');
says('Pappa lagade broccoli', 'broccoli:MPEN');

// ── "Barnen", "mamma" and "jag", once it has been asked who they are ────────
{
  const calls = { barnen: ['E', 'N'], jag: ['M'], noa: ['N'], gone: ['Q'] }, more = { calls };
  says('Barnen åt broccoli', 'broccoli:EN', FAMILY, more);
  says('Alla barnen åt gurka, mamma åt majs', 'gurka:EN majs:M', FAMILY, more);
  says('Alla utom barnen åt lök', 'gullok:MP', FAMILY, more);
  says('morot till barnen och Pappa', 'morot:PEN', FAMILY, more);
  says('Jag åt lök och barnen åt gurka', 'gullok:M gurka:EN', FAMILY, more);
  says('Elsa och jag åt majs, gurka till mig', 'majs:ME gurka:M', FAMILY, more);
  says('Noa åt majs', 'majs:N', FAMILY, more);
  // Whoever is the only one that is ticked is still "jag".
  says('Jag åt lök', 'gullok:E', FAMILY, { calls, now: ['E'] });
  same('and it is said whom it was taken for', T.read('Alla barnen åt gurka och jag åt majs, barnen åt lök', { family: FAMILY, calls }).called, [{ word: 'barnen', who: ['E', 'N'] }, { word: 'jag', who: ['M'] }]);
  same('nothing is said where nobody was called so', T.read('Elsa åt gurka', { family: FAMILY, calls }).called, []);
  same('mig is who jag is, and so on', ['mig', 'mej', 'dig', 'dej', 'jag', 'barnen'].map(T.caller), ['jag', 'jag', 'du', 'du', 'jag', 'barnen']);
  says('gone åt gurka', '¿gone', FAMILY, more);
  // Whoever is called so has the name to themselves.
  says('Noa åt majs', 'majs:X', [...FAMILY, { id: 'X', name: 'Noa' }], more);
  same('several are asked for as several', T.read('Barnen åt gurka och mormor åt majs', { family: FAMILY }).unknown, [{ word: 'barnen', like: [], person: true, many: true }, { word: 'mormor', like: [], person: true }]);
}

// ── "Nils också" ────────────────────────────────────────────────────────────
says('Elsa åt gurka och tomat, Nils också', 'gurka:EN tomat:EN');
says('Elsa åt gurka och det gjorde Nils med. Pappa åt majs', 'gurka:EN majs:P');
says('Elsa åt gurka, Nils också, Pappa åt majs', 'gurka:EN majs:P');
says('Elsa åt gurka och Nils också åt tomat', 'gurka:E tomat:N');
says('Elsa åt gurka och Nils åt också tomat', 'gurka:E tomat:N');
says('Nils åt tomat, Elsa med sin kompis åt gurka', 'tomat:N gurka:E');

// ── A name that the phone spells in its own way ─────────────────────────────
{
  const four = [{ id: 'M', name: 'Mamma' }, { id: 'O', name: 'Oscar' }, { id: 'T', name: 'Thomas' }, { id: 'F', name: 'Philip' }];
  says('gurka till Oskar', 'gurka:O', four);
  says('Oskar: gurka och tomat', 'gurka:O tomat:O', four);
  says('gurka till Tomas', 'gurka:T', four);
  says('Tomas åt gurka och tomater, Filip och Oskar åt majs', 'gurka:T tomat:T majs:OF', four);
  says('Alla utom Filip åt lök', 'gullok:MOT', four);
  says('Oskars gurka och morot', 'gurka:O morot:O', four);
  says('Oskar åt gurka, Tomas morot', 'gurka:O morot:T', four);
  for (const [name, ...spelled] of ['Lucas Lukas', 'Karl Carl', 'Viktor Victor', 'Cecilia Sesilia', 'Sara Sarah', 'Hanna Hannah', 'Kristian Christian', 'Josef Joseph', 'Alexander Aleksander', 'Wilma Vilma', 'Isaac Isak Isac', 'Mathilda Matilda', 'Sofia Sophia', 'Zoe Zoé', 'Emmy Emmi', 'Eva Ewa', 'Rebecka Rebecca'].map(s => s.split(' '))) for (const s of spelled) says(`gurka till ${s}`, 'gurka:X', [...FAMILY, { id: 'X', name }]);
  // Further off it is asked, after "till" and before a colon as well.
  says('gurka till Noa', '¿noa', [{ id: 'A', name: 'Moa' }, { id: 'B', name: 'Bo' }]);
  says('Noa: gurka. Bo: majs', 'majs:B ¿noa', [{ id: 'A', name: 'Moa' }, { id: 'B', name: 'Bo' }]);
  says('gurka till elma', '¿elma', [{ id: 'A', name: 'Alma' }, { id: 'B', name: 'Bo' }]);
  // Two who sound alike are not told apart by a third way to spell it, but by their own.
  says('Karl åt gurka, Carl åt majs', 'gurka:A majs:B', [{ id: 'A', name: 'Karl' }, { id: 'B', name: 'Carl' }]);
  says('Kahrl åt gurka, Karll åt majs', '¿kahrl ¿karll', [{ id: 'A', name: 'Karl' }, { id: 'B', name: 'Carl' }]);
  // A word that means something is never taken for a name that sounds like it.
  says('en hel gurka', 'gurka:AB', [{ id: 'A', name: 'Hell' }, { id: 'B', name: 'Bo' }]);
  says('majs och gurka', 'majs:AB gurka:AB', [{ id: 'A', name: 'Hell' }, { id: 'B', name: 'Majjs' }]);
  // Nor for one that is a letter away.
  const near = [{ id: 'A', name: 'Alva' }, { id: 'N', name: 'Nina' }, { id: 'E', name: 'Ellen' }, { id: 'S', name: 'Sven' }, { id: 'H', name: 'Hanna' }];
  for (const [text, want] of [['en halva gurka', 'gurka'], ['sina morötter', 'morot'], ['gurka eller tomat', 'gurka tomat'], ['gurka och även tomat', 'gurka tomat']]) says(text, want.split(' ').map(id => id + ':ANESH').join(' '), near);
  says('gurka till Anna', '¿anna', near);
}

// ── Two of one name, and one letter for a name ──────────────────────────────
{
  const asks = (text, family, calls = {}) => T.read(text, { family, calls }).unknown.map(u => [u.word, u.among ? 'among' : u.of ? 'of' : '', (u.among || u.of || []).join('')]);
  const two = [{ id: 'E', name: 'Elsa' }, { id: 'F', name: 'Elsa' }, { id: 'M', name: 'Mamma' }, { id: 'N', name: 'Nils' }];
  // Two of them are called Elsa: nobody gets it until it is said which one, and that is asked again the next time.
  for (const [text, want] of [['Elsa åt gurka', ''], ['Elsa: gurka, Nils: majs', 'majs:N'], ['gurka till Elsa', ''], ['Elsas lunch: gurka', ''], ['Alla åt gurka utom Elsa', 'gurka:EFMN'], ['mamma åt gurka och Elsa majs', 'gurka:M']]) { says(text, (want + ' ¿elsa').trim(), two); same(`which one: ${text}`, asks(text, two), [['elsa', 'among', 'EF']]); }
  says('Alla åt gurka utom Elsa', 'gurka:EMN', two, { calls: { elsa: ['F'] } });
  says('Elsa åt gurka', 'gurka:F', two, { calls: { elsa: ['F'] } });
  for (const text of ['Nils åt Elsas gurka', 'Nils åt gurka hos Elsa']) { says(text, 'gurka:N', two); }
  // "Elsa A" and "Elsa B" can be told apart, and "Elsa" is one of them; where one is called only Elsa it is she.
  const ab = [{ id: 'A', name: 'Elsa A' }, { id: 'B', name: 'Elsa B' }, { id: 'N', name: 'Nils' }], ob = [{ id: 'E', name: 'Elsa' }, { id: 'B', name: 'Elsa B' }, { id: 'N', name: 'Nils' }];
  says('elsa b: gurka, elsa a: majs', 'gurka:B majs:A', ab); says('Alla åt gurka utom Elsa B', 'gurka:AN', ab); says('Elsa B:s gurka åt Nils', 'gurka:N', ab);
  same('Elsa is one of them', asks('Elsa åt gurka', ab), [['elsa', 'among', 'AB']]);
  says('Elsa åt gurka och Elsa B majs', 'gurka:E majs:B', ob);
  // Two mothers, and somebody's mother by name: in the family it is her whole name.
  const mothers = [{ id: 'E', name: 'Mamma Eva' }, { id: 'L', name: 'Mamma Lisa' }, { id: 'S', name: 'Sixten' }];
  says('Mamma Eva åt gurka, mamma Lisa majs', 'gurka:E majs:L', mothers); says('Sixten åt gurka men inte mamma Eva', 'gurka:S', mothers); says('mamma Lisa lagade ärtsoppa till Sixten', 'arter:S', mothers);
  same('mamma is one of the two', asks('Mamma åt gurka', mothers), [['mamma', 'among', 'EL']]);
  // "Vi två" are some of the family, and others the next time: it is asked in every text, unless it can be seen who they are.
  const some = (text, o = {}) => { const r = T.read(text, { family: FAMILY, ...o }); return [r.list.map(x => x.id + ':' + x.who.join('')).join(' '), ...r.unknown.map(u => [u.word, !!u.many, !!u.anew].join())]; };
  for (const w of ['Vi två', 'vi tre', 'Vi båda']) same(w, some(`${w} åt gurka`), ['', `${w.toLowerCase()},true,true`]);
  same('two of whom two are ticked', some('Vi två åt gurka', { now: ['E', 'N'] }), ['gurka:EN']);
  same('two who have just been named', some('Elsa och jag åkte till stan, vi två åt gurka', { calls: { jag: ['M'] } }), ['gurka:ME']);
  for (const t of ['Idag åt vi två gurkor', 'Vi fyra åt gurka']) same(t, some(t), ['gurka:MPEN']);
  same('whoever else is asked about is asked once', some('Alva åt gurka'), ['', 'alva,false,false']);
  says('Mormor Anna åt gurka och Olle majs', 'gurka:A majs:O', [{ id: 'A', name: 'Mormor Anna' }, { id: 'O', name: 'Olle' }]);
  says('nya potatisar och gurka', 'gurka:ON !potatis', [{ id: 'O', name: 'Nya Olle' }, { id: 'N', name: 'Nya Nora' }]);      // no name of theirs is a word one says

  // One letter: the one whose name begins with it. Where there are two it is asked once, and then remembered.
  const ee = [{ id: 'E', name: 'Elsa' }, { id: 'B', name: 'Ebba' }, { id: 'N', name: 'Nils' }];
  says('E: gurka, N: majs', 'gurka:E majs:N'); says('gurka (E o N)', 'gurka:EN'); says('M och P åt gurka', 'gurka:MP');
  same('E may be two of them', asks('E: gurka, N: majs', ee), [['e', 'of', 'EB']]);
  says('E: gurka, N: majs', 'majs:N ¿e', ee); says('E: gurka, N: majs', 'gurka:B majs:N', ee, { calls: { e: ['B'] } });
  same('and it is told who it was', T.read('E: gurka', { family: ee, calls: { e: ['B'] } }).called, [{ word: 'e', who: ['B'] }]);
  same('K is nobody here', asks('K: gurka, E: majs', FAMILY), [['k', '', '']]);
  // A letter that is a word, or a part of one, is no name.
  for (const [text, want] of [['Macka m gurka', 'gurka:MPEN'], ['MACKA M GURKA', 'gurka:MPEN'], ['gurka o tomat', 'gurka:MPEN tomat:MPEN'], ['I skolan åt Elsa gurka', 'gurka:E'], ['Elsa åt C-vitamin och en apelsin', 'apelsin:E'], ['Nils fick vitamin E och en banan', 'banan:N'], ['Nils e sjuk. Elsa åt gurka', 'gurka:E'], ['GURKA E GOTT', 'gurka:MPEN'], ['Elsa åt 2 st gurkor à 50 g', 'gurka:E']]) says(text, want);
  // (For one who is alone every letter is a letter.)
  says('K: gurka', 'gurka:K', [{ id: 'K', name: 'Karin' }]); says('E: gurka', 'gurka:K', [{ id: 'K', name: 'Karin' }]);
}

// ── The day ─────────────────────────────────────────────────────────────────
{
  const days = (text, family = FAMILY) => T.read(text, { family }).days, each = list => list.map(t => days(t)), when = text => T.read(text, { family: FAMILY }).when;
  same('yesterday, in one word or two', ['I går åt Elsa broccoli', 'igår åt Elsa broccoli', 'Elsa åt broccoli i går kväll'].map(t => days(t)), [[{ back: 1 }], [{ back: 1 }], [{ back: 1 }]]);
  same('the day before that', [days('i förrgår åt vi majs'), days('Förrgår: majs')], [[{ back: 2 }], [{ back: 2 }]]);
  same('today', [days('Idag åt vi majs'), days('vi åt majs i kväll'), days('majs i dag'), days('i morse åt Elsa gurka')], [[{ back: 0 }], [{ back: 0 }], [{ back: 0 }], [{ back: 0 }]]);
  same('a day of the week', [days('I måndags åt vi majs'), days('Tisdag: gurka'), days('på lördagen åt Elsa lök')], [[{ weekday: 0, past: true }], [{ weekday: 1 }], [{ weekday: 5 }]]);
  same('a date', [days('Den 23 december åt vi grönkål'), days('23/12: majs'), days('den 23:e åt Elsa majs'), days('På julafton åt vi brysselkål'), days('för två dagar sedan åt Elsa en kiwi')], [[{ date: 23, month: 12 }], [{ date: 23, month: 12 }], [{ date: 23 }], [{ date: 24, month: 12 }], [{ back: 2 }]]);
  same('but half of one is no date', [days('1/2 avokado till Elsa'), line('1/2 avokado till Elsa')], [[], 'avokado:E']);
  same('two of them, each once', days('Elsa åt gurka igår och tomat i dag, i går åt Nils majs'), [{ back: 1 }, { back: 0 }]);
  same('a date without the month', [days('Gurka den 23'), days('Den 23: gurka'), days('Den 23 åt vi gurka')], [[{ date: 23 }], [{ date: 23 }], [{ date: 23 }]]);
  same('what was the same yesterday is told of today', days('Alla åt gurka, samma som igår'), []);
  same('no day', [days('Elsa åt gurka från i går'), days('gurka från igår'), days('en dag åt vi gurka'), days('vi går och äter gurka'), days('constructor åt gurka')], [[], [], [], [], []]);
  // As it is said and typed: with the time of day in the same word, without an ending, with a slip of the finger.
  same('yesterday and before', each(['igårkväll åt vi gurka', 'i gårkväll: gurka', 'i förgår åt vi gurka', 'i förrigår gurka', 'i förrförrgår åt vi gurka']), [[{ back: 1 }], [{ back: 1 }], [{ back: 2 }], [{ back: 2 }], [{ back: 3 }]]);
  same('a day of the week with its evening', each(['i fredagskväll åt vi gurka', 'fredagkväll gurka', 'i söndagsmorse åt Elsa gurka', 'fredagsmys: gurka', 'Lördagens lunch: gurka']), [[{ weekday: 4, past: true }], [{ weekday: 4 }], [{ weekday: 6, past: true }], [{ weekday: 4 }], [{ weekday: 5 }]]);
  same('and as it is typed in a hurry', each(['i lördas åt vi gurka', 'på lördan åt vi gurka', 'i lördgas åt vi gurka', 'torsdgas: gurka', 'To: gurka', 'Må: gurka', 'torsd gurka']), [[{ weekday: 5, past: true }], [{ weekday: 5 }], [{ weekday: 5, past: true }], [{ weekday: 3 }], [{ weekday: 3 }], [{ weekday: 0 }], [{ weekday: 3 }]]);
  same('the week before this one', each(['i tisdags förra veckan åt vi gurka', 'förra veckan på tisdagen åt vi gurka', 'förra fredagen åt vi gurka']), [[{ weekday: 1, week: 1 }], [{ weekday: 1, week: 1 }], [{ weekday: 4, past: true }]]);
  const xmas = { date: 26, month: 12 }, eve = { date: 31, month: 12 };
  same('days with a name', each(['På annandag jul åt vi rödkål', 'Annandag jul: rödkål', 'På annandagen åt vi rödkål', 'På juldan åt vi gurka', 'på nyårsdan: gurka', 'på nyårsaftonen åt vi gurka', 'nyårsaftonskvällen åt vi gurka', 'Nyårsafton gurka']), [[xmas], [xmas], [{ ...xmas, or: { easter: 1 } }], [{ date: 25, month: 12 }], [{ date: 1, month: 1 }], [eve], [eve], [eve]]);
  same('also those that move', each(['På långfredagen åt vi gurka', 'annandag påsk: gurka', 'på midsommarafton åt vi jordgubbar', 'på mors dag fick mamma jordgubbar', 'första advent: gurka', 'alla hjärtans dag: jordgubbar']), [[{ easter: -2 }], [{ easter: 1 }], [{ weekday: 4, date: 19, month: 6 }], [{ weekday: 6, date: 25, month: 5 }], [{ weekday: 6, date: 27, month: 11 }], [{ date: 14, month: 2 }]]);
  same('the day before, and the day after', each(['dagen före nyårsafton åt vi gurka', 'dan före dopparedan: gurka', 'kvällen efter julafton åt vi gurka', 'I lördags åt vi gurka. Dagen efter åt vi tomat']), [[{ ...eve, plus: -1 }], [{ date: 24, month: 12, plus: -1 }], [{ date: 24, month: 12, plus: 1 }], [{ weekday: 5, past: true }, { weekday: 5, past: true, plus: 1 }]]);
  same('a date in words', each(['Den första januari åt vi gurka', 'trettioförsta december: gurka', 'den trettioförsta åt vi gurka', 'den trettio första åt vi gurka', 'den trettionde i tolfte: gurka', 'Den första åt vi gurka']), [[{ date: 1, month: 1 }], [eve], [{ date: 31 }], [{ date: 31 }], [{ date: 30, month: 12 }], [{ date: 1 }]]);
  const full = { date: 30, month: 12, year: 2026 };
  same('a date in numbers, with the year', each(['2026-12-30 åt vi gurka', '20261230 gurka', '261230: gurka', '30.12.2026: gurka', '30/12-26: gurka', '30/12 2026 åt vi gurka', '30 december 2026 åt vi gurka', '30-12-26 gurka']), Array(8).fill([full]));
  same('and without it', each(['30.12: gurka', '30-12 gurka', '12-30: gurka', '31 dec. åt vi gurka', '31 decmber åt vi gurka', '5-1: gurka', '01-05: gurka']), [[{ date: 30, month: 12 }], [{ date: 30, month: 12 }], [{ date: 30, month: 12 }], [eve], [eve], [{ date: 5, month: 1, or: { date: 1, month: 5 } }], [{ date: 1, month: 5, or: { date: 5, month: 1 } }]]);
  same('which may be a time of the day as well', each(['23.12: gurka', '12.10 åt Nils gurka']), [[{ date: 23, month: 12, maybe: true }], [{ date: 12, month: 10, maybe: true }]]);
  same('the date says more than the day of the week', each(['Fredagen den 25 december åt vi gurka', 'fre 25/12: gurka', 'fredag, 25 december: gurka']), Array(3).fill([{ date: 25, month: 12 }]));
  // So many, and no day.
  for (const t of ['2-3 gurkor', '10-12 hallon', 'Elsa åt 10-12 hallon', '1.5 äpple', '1,5 äpple', '3/4 gurka', 'Elsa åt 1/8 vattenmelon', 'Lunch 12.15: gurka', 'Kl 12.10 åt Nils gurka', 'den första gurkan åt Nils', 'Nils åt en banan. Den andra åt Elsa.', 'Elsa åt tomat, den andra åt gurka', 'på kvällen efter träningen åt Elsa gurka']) { same(`no day: ${t}`, [days(t), when(t)], [[], []]); ok(`and it is read: ${t}`, T.read(t, { family: FAMILY }).list.length > 0); }
  // It was another day, and it is not said which: then it has to be asked about, and is not noted on today.
  for (const [t, w] of [['Häromdagen åt vi rödkål', 'häromdagen'], ['I helgen åt vi rödkål', 'i helgen'], ['Vi åt rödkål i helgen', 'i helgen'], ['I julas åt vi rödkål', 'i julas'], ['Förra veckan åt vi rödkål', 'förra veckan'], ['för ett par dagar sen åt vi gurka', 'för ett par dagar sen'], ['för länge sen åt vi gurka', 'för länge sen'], ['Vecka 52: gurka, tomat', 'vecka 52'], ['v.52 gurka', 'v 52'], ['i december åt vi gurka', 'i december'], ['En kväll åt vi gurka', 'en kväll'], ['Dagen efter åt vi gurka', 'dagen efter'], ['31/11: gurka', '31/11'], ['den 30 februari åt vi gurka', 'den 30 februari'], ['Vi var hos farmor i helgen. Vi åt gurka.', 'i helgen']]) same(`which day: ${t}`, [days(t), when(t)], [[], [w]]);
  // But nobody asks where the sentence is about today, or nothing is noted.
  for (const t of ['Bo är hos farmor den här veckan. Vi åt gurka.', 'Elsa har varit sjuk hela veckan. Nu åt hon lite gurka.', 'Elsa åt gurka. Trevlig helg!', 'Elsa åt gurka. Vi ses i helgen!', 'Vi äter gurka en gång i veckan', 'gurka från förra veckan', 'Alla åt gurka, samma som förra veckan', 'Elsa åt årets första jordgubbar', 'I helgen var det kul']) same(`no question of the day: ${t}`, [days(t), when(t)], [[], []]);
  // What has not been yet is not noted at all.
  for (const t of ['I morron blir det gurka', 'På fredag blir det gurka', 'Vi äter gurka på måndag', 'Nästa lördag äter vi gurka', 'I helgen blir det gurka', 'Nästa vecka blir det majs']) { says(t, ''); same(`not yet: ${t}`, [days(t), when(t)], [[], []]); }
  says('I går åt Elsa broccoli', 'broccoli:E');
  says('Igår åt Johan broccoli', '¿johan');
  // "Har ätit" is one verb: what comes after it is something to eat, and nobody's name.
  for (const v of ['Har ätit', 'har redan ätit', 'Hade ätit', 'Har smakat på', 'Har testat']) says(`${v} okra och morot`, 'morot:MPEN ?okra');
  says('Har inte ätit okra', '');
  says('I dag har Johan ätit broccoli', '¿johan');
  says('I dag åt jag broccoli', '¿jag');
  says('I dag åt jag broccoli', 'broccoli:N', FAMILY, { now: ['N'] });
  const dag = [{ id: 'D', name: 'Dag' }, { id: 'E', name: 'Elsa' }];
  says('Elsa åt gurka i dag', 'gurka:E', dag);
  says('Dag åt gurka i dag, Elsa åt majs', 'gurka:D majs:E', dag);
}

// ── What was not eaten ──────────────────────────────────────────────────────
says('Elsa åt soppa utan lök men med morot', 'morot:E');
says('Elsa åt inte bara gurka utan också tomat', 'gurka:E tomat:E');
says('Nils åt varken lök eller gurka, Elsa åt majs', 'majs:E');
says('Elsa åt allt utom lök', '');
says('Alla utom Nils broccoli', 'broccoli:MPE');
says('Alla åt broccoli utom Nils, gurka', 'broccoli:MPE gurka:MPEN');
says('Nils åt inte tacos', '');

// ── A child called what one eats ────────────────────────────────────────────
says('Oliver åt morot och oliver', 'morot:O oliver:O', OLIVER);
says('Oliver och Elsa åt oliver', 'oliver:EO', OLIVER);
says('tomat, oliver och lök', 'tomat:MPENO oliver:MPENO gullok:MPENO', OLIVER);
says('Alla utom Oliver åt oliver', 'oliver:MPEN', OLIVER);
says('Elsa åt oliver, Oliver åt gurka', 'oliver:E gurka:O', OLIVER);
says('Elsa tranbär, oliver riven kokos', 'tranbar:E kokos:O', OLIVER);
says('Elsa pizza med lök, oliver och tomat', 'gullok:E oliver:E tomat:E', OLIVER);
says('Oliver och jag åt majs', 'majs:EO', OLIVER, { now: ['E'] });
says('oliver till Oliver', 'oliver:O', OLIVER);
says('Anna-Karin åt morot, Karin åt gurka', 'morot:A gurka:K', [{ id: 'A', name: 'Anna-Karin' }, { id: 'K', name: 'Karin' }]);
says('Åke åt ärter', 'arter:Q', [{ id: 'Q', name: 'Åke' }]);

// ── Dishes, and one's own ───────────────────────────────────────────────────
says('Alla åt tacos, Nils åt gurka', 'gurka:N @tacos:MPEN');
says('Elsa åt köttfärssås och broccoli', 'broccoli:E @kottfarssas:E');
says('pizza till Elsa', '@pizza:E');
says('Elsa åt tacos och Nils åt tacos', '@tacos:EN');
says('tacos och gurka åt Elsa, majs åt alla', 'gurka:E majs:MPEN @tacos:E');
says('Elsa åt okra', 'eg1:E', FAMILY, { own: [{ id: 'eg1', name: 'Okra' }] });
// What was in it is said with it: then it is not asked.
says('Mamma drack en smoothie med blåbär och banan', 'blabar:M banan:M');
says('Mamma åt müsli med lite russin och hasselnötter', 'russin:M hasselnotter:M');
says('Pappa åt pizza med champinjoner och paprika, Elsa åt pizza', 'champinjoner:P rodpaprika:P @pizza:E');
says('Vi åt en stor fruktsallad med kiwi, ananas och apelsin', 'kiwi:MPEN ananas:MPEN apelsin:MPEN');
says('Nils åt hamburgare med sallad tomat och lök', 'gronsallad:N tomat:N gullok:N');
says('Alla åt tacos med köttfärs och majs', 'majs:MPEN');
says('Elsa åt köttfärssås med morot', 'morot:E');
says('Elsa åt pizza med Nils', '@pizza:E');
says('Elsa åt pizza och morot', 'morot:E @pizza:E');
says('Elsa åt fil med bär och nötter', '@filmedbar:E ?nötter');
says('Elsa åt fil med bär med lite mandel', 'mandel:E');
// Of several words, with whatever stands between them, and however many they are.
says('Elsa åt ost-chips och majs', 'majs:E eg1:E'.split(' ').reverse().join(' '), FAMILY, { own: [{ id: 'eg1', name: 'Ost-chips' }] });
says('Ost-chips åt Elsa', 'eg1:E', FAMILY, { own: [{ id: 'eg1', name: 'Ost-chips' }] });
says('Alla åt mormors gröna från trädgårdens hörn och gurka', 'eg1:MPEN gurka:MPEN', FAMILY, { own: [{ id: 'eg1', name: 'Mormors gröna från trädgårdens hörn' }] });
says('Pappa åt Pappas gryta', '@r1:P', FAMILY, { dishes: [...V.DISHES, { id: 'r1', name: 'Pappas gryta', veg: ['morot'] }] });

// ── What SENTENCES.md takes for its examples ────────────────────────────────
for (const [text, want] of [
  ['Elsa åt en banan. Och en kiwi.', 'banan:E kiwi:E'], ['Nils åt alla sina ärtor', 'arter:N'], ['Elsa åt upp alla jordgubbar', 'jordgubbar:E'], ['smakade på alla sorter', ''],
  ['Nils åt majs och vi andra åt gurka', 'majs:N gurka:MPE'], ['Elsa åt gurka, Nils åt tomat och båda åt majs', 'gurka:E tomat:N majs:EN'], ['Elsa lekte med Alva och åt äpple', 'apple:E'],
  ['Mamma gav Nils en banan', 'banan:N'], ['Mamma skalade en morot till Elsa', 'morot:E'], ['Pappa skar gurka åt Elsa och Nils', 'gurka:EN'], ['Mamma matade Nils med banan', 'banan:N'], ['Elsa plockade och åt hallon', 'hallon:E'],
  ['Elsa fick ett äpple av pappa och en banan av mamma', 'apple:E banan:E'], ['Pappa tog med sig ett äpple till jobbet', 'apple:P'], ['Elsa delade ett äpple med Nils', 'apple:EN'], ['Elsa och Nils delade ett äpple', 'apple:EN'],
  ['Alla åt gurka och tomat men Nils åt inte tomat', 'gurka:MPEN tomat:MPE'], ['Vi åt gurka och tomat. Nils ratade tomaten.', 'gurka:MPEN tomat:MPE'], ['Alla åt broccoli, Nils inte', 'broccoli:MPE'], ['Alla åt broccoli men Nils vägrade', 'broccoli:MPE'],
  ['Nils åt ingen gurka, bara tomat', 'tomat:N'], ['Nils ville inte ha gurka, han åt tomat', 'tomat:N'], ['Nils lämnade gurkan och åt tomaten', 'tomat:N'], ['Elsa åt en macka utan smör, med gurka och paprika', 'gurka:E rodpaprika:E'],
  ['Elsa åt sallad utan dressing och Nils åt gurka', 'gronsallad:E gurka:N'], ['Nils åt inte lök, gurka eller majs', ''], ['Nils smakade på broccolin men gillade den inte', 'broccoli:N'], ['Nils åt inte upp sin broccoli', 'broccoli:N'],
  ['Nils åt inte hela gurkan', 'gurka:N'], ['Nils åt inte så mycket, bara lite gurka', 'gurka:N'], ['Nils åt nästan ingenting, bara majs', 'majs:N'], ['Nils lämnade halva äpplet', 'apple:N'], ['Nils lämnade lite broccoli', 'broccoli:N'],
  ['Nils åt inte gurka utan majs', 'majs:N'], ['Nils åt majs istället för gurka', 'majs:N'], ['Nils åt hellre majs än gurka', 'majs:N'], ['Varken Elsa eller Nils åt gurka', ''], ['Ingen åt gurka', ''], ['Ingen utom Elsa åt gurka', 'gurka:E'], ['Bara Elsa åt gurka', 'gurka:E'],
  ['Alla åt gurka och majs, men Nils vägrade allt utom majs', 'gurka:MPE majs:MPEN'], ['Alla åt gurka och majs, men Nils åt ingenting utom majs', 'gurka:MPE majs:MPEN'], ['Alla åt gurka och majs, Nils ville inte ha något annat än majs', 'gurka:MPE majs:MPEN'],
  ['Nils ville inte ha broccolin, så den åt vi upp', 'broccoli:MPE'], ['Alla förutom Nils åt gurka', 'gurka:MPE'], ['Alla men inte Nils åt gurka', 'gurka:MPE'], ['Alla andra än Nils åt gurka', 'gurka:MPE'], ['Tomat åt alla utom Nils', 'tomat:MPE'],
  ['Alla åt gurka utom Nils som åt majs', 'gurka:MPE majs:N'], ['Alla åt gurka utom Nils, han fick majs istället', 'gurka:MPE majs:N'], ['Alla åt gurka utom Elsa, Nils åt tomat', 'gurka:MPN tomat:N'], ['Alla åt gurka och tomat men Nils åt bara gurka', 'gurka:MPEN tomat:MPE'],
  ['Till lunch åt alla gurka. Till middag åt Nils bara majs.', 'gurka:MPEN majs:N'], ['Elsa åt gurka, även Nils', 'gurka:EN'], ['Elsa åt gurka, Nils oxå', 'gurka:EN'], ['Elsa åt gurka, Nils samma', 'gurka:EN'], ['Elsa åt gurka och Nils åt samma sak', 'gurka:EN'], ['Elsa åt gurka, Nils lika så', 'gurka:EN'],
  ['Elsa åt en banan och Nils en halv', 'banan:EN'], ['Elsa åt två äpplen och Nils ett', 'apple:EN'], ['Nils åt gurka precis som Elsa', 'gurka:EN'], ['Elsa: gurka, tomat. Nils: majs', 'gurka:E tomat:E majs:N'], ['elsa gurka nils majs', 'gurka:E majs:N'],
  ['Gurka: Elsa, Nils. Tomat: Pappa', 'gurka:EN tomat:P'], ['Gurka (Elsa, Nils), tomat (Pappa)', 'gurka:EN tomat:P'], ['gurka till Elsa, tomat till Nils', 'gurka:E tomat:N'], ['gurka för Elsa', 'gurka:E'], ['tomat åt alla', 'tomat:MPEN'], ['Elsa - gurka', 'gurka:E'],
  ['Elsa o Nils åt majs', 'majs:EN'], ['Elsa å Nils åt majs', 'majs:EN'], ['Elsa & Nils: majs', 'majs:EN'], ['Elsa/Nils: majs', 'majs:EN'], ['- Elsa gurka\n- Nils majs', 'gurka:E majs:N'], ['Elsa åt gurka. Nils åt majs. Till middag blev det ärtor', 'gurka:E majs:N arter:MPEN'],
  ['Elsa åt tomatsallad', '?tomatsallad'], ['Elsa åt äppelkaka', '?äppelkaka'], ['Vi åt tacos med majs och gurka', 'majs:MPEN gurka:MPEN'],
]) says(text, want);

// ── Who, once more ──────────────────────────────────────────────────────────
says('Elsa åt gurka, alla andra pizza', 'gurka:E @pizza:MPN');
says('Elsa åt gurka och resten åt majs', 'gurka:E majs:MPN');
says('Elsa åt gurka, resten majs', 'gurka:E majs:MPN');
says('Halva äpplet åt Elsa och resten åt Nils', 'apple:EN');
says('Mamma åt sallad och hälften av gurkan, resten åt vi andra upp', 'gronsallad:M gurka:MPEN');
says('Elsa gav hälften av sin banan till Nils', 'banan:EN');
says('Elsa gav sin banan till Nils', 'banan:N');
says('5 jordgubbar Elsa, 3 Nils', 'jordgubbar:EN');
says('Elsa: morot, gurka. Nils: samma som Elsa plus majs', 'morot:EN gurka:EN majs:N');
says('De åt majs', 'majs:EN', FAMILY, { now: ['E', 'N'] });
says('De åt majs', '¿de');
says('Elsa och Nils var hos mormor och farfar. De åt gurka', 'gurka:EN');
says('Mamma knäckte valnötter och alla satt och åt framför brasan', 'valnotter:MPEN');
says('Elsa plockade björnbär och åt fler än hon la i hinken', 'bjornbar:E');
says('Pappa skalade en apelsin som Elsa och Nils delade på', 'apelsin:EN');
says('Elsa bytte sin banan mot Nils äpple', 'banan:N apple:E');
says('Elsa och Nils bakade paj med rabarber, sen åt alla', 'rabarber:MPEN');
says('Elsa tyckte att gurkan var god', 'gurka:E');
says('Vet inte vad Nils åt på kalaset men Elsa åt gurka', 'gurka:E');
says('Elsa åt gurka. Vet inte vad Nils åt', 'gurka:E');
says('Vad åt Nils? Jo gurka', 'gurka:N');
says('Elsa berättade vad hon åt i skolan: morötter och majs', 'morot:E majs:E');
// "Hon" may be two of them: then it is said which, and an answer that has been given holds.
same('those whom it may be', T.read('Elsa åt gurka och Nils åt tomat. Hon åt majs', { family: FAMILY }).unknown, [{ word: 'hon', like: [], person: true, among: ['E', 'N'] }]);
says('Elsa åt gurka och Nils åt tomat. Hon åt majs', 'gurka:E tomat:N majs:E', FAMILY, { calls: { hon: ['E'] } });
// The children had none of it. Who are they? That has to be known where the others had it, but not where those are named.
says('Alla åt gurka men inte barnen', 'gurka:MPEN ¿barnen');
says('Alla utom barnen åt gurka', 'gurka:MPEN ¿barnen');
says('Vi åt gurka, lillan spottade ut den', 'gurka:MPEN ¿lillan');
says('Alla åt gurka men inte barnen', 'gurka:MP', FAMILY, { calls: { barnen: ['E', 'N'] } });
says('Mamma och Pappa åt gurka men barnen ville inte ha', 'gurka:MP');
says('Barnen ville inte ha gurka', '');
says('Alla åt gurka men gästerna ville inte ha', 'gurka:MPEN');

// ── What was not eaten, once more ───────────────────────────────────────────
says('Nils slängde äpplet', '');
says('Nils slängde äpplet efter en tugga', 'apple:N');
says('Alla åt broccoli men Nils ville inte ens titta på den', 'broccoli:MPE');
says('Vi åt lax med ärtor, Nils åt runt ärtorna', 'arter:MPE');
says('Elsa ville ha en banan men de var slut', '');
says('Elsa ville ha en banan men fick ett äpple', 'apple:E');
says('Elsa åt majs men inte ärtor, Nils tvärtom', 'majs:E arter:N');
says('Alla åt gurka men inte majs, Nils tvärtom', 'gurka:MPE majs:N');
says('Gurka ja, tomat nej, majs ja', 'gurka:MPEN majs:MPEN');
says('Gurka: Elsa ja, Nils nej', 'gurka:E');
says('Imorgon blir det majs', '');
// Whoever wrote it changes their mind.
says('Elsa åt gurka. Nej, det var Nils', 'gurka:N');
says('Elsa åt gurka. Nej det var Nils som åt gurkan', 'gurka:N');
says('Elsa åt gurka. Nej förlåt, tomat', 'tomat:E');
says('Elsa åt gurka och majs. Nej, Nils åt majsen', 'gurka:E majs:N');
says('Nej, ingen åt gurkan', '');

// ── Rare ways to say it ─────────────────────────────────────────────────────
{
  const WORDS = [...FAMILY, { id: 'I', name: 'Mina' }, { id: 'K', name: 'Klara' }, { id: 'H', name: 'Hans' }], KIN = [...FAMILY, { id: 'R', name: 'Mormor' }], known = calls => ({ calls });
  for (const [text, want, family, more] of [
    // A child called what one eats, or a word that has another meaning.
    ['elsa fick gurka från oliver', 'gurka:E', OLIVER], ['Elsa åt en röra av oliver', 'oliver:E', OLIVER], ['oliver, som var hungrig, åt gurka', 'gurka:O', OLIVER], ['Oliver åt gurka', '¿oliver'],
    ['mina åt gurka', 'gurka:I', WORDS], ['mina barn åt gurka', '¿barn', WORDS], ['alla utom mina åt gurka', 'gurka:MPENKH', WORDS], ['elsa delade en gurka med mina', 'gurka:EI', WORDS], ['elsa åt mina jordgubbar', 'jordgubbar:E', WORDS],
    ['elsa gurka mina tomat', 'gurka:E tomat:I', WORDS], ['gurka klara, tomat mina', 'gurka:K tomat:I', WORDS], ['hans o klara varsin morot', 'morot:KH', WORDS], ['mina o klara äpple', 'apple:IK', WORDS],
    // Kin with a name, somebody's mother, and some of the children.
    ['Mormor Lena åt gurka', 'gurka:R', KIN], ['Farbror Nils åt gurka', 'gurka:N'], ['Farmor Lena åt gurka', '¿lena'], ['Elsas mamma åt gurka', 'gurka:M'], ['Min man åt gurka', '¿man'],
    ['Två av barnen åt gurka', '¿två av barnen'], ['Två av barnen åt gurka', 'gurka:EN', FAMILY, known({ 'två av barnen': ['E', 'N'] })],
    // Of whom "hen", "hon", "de" and "båda" speak.
    ['Hen åt gurka', '¿hen'], ['Elsa åt gurka. Hen åt också tomat', 'gurka:E tomat:E'], ['Pappa åt gurka. Hon åt majs', 'gurka:P majs:E', FAMILY, known({ hon: ['E'] })], ['Elsa fick en banan. Hon gav den till Nils', 'banan:N'],
    ['Elsa åt gurka och Nils åt en tomat. Hon gav den till Pappa', 'gurka:E tomat:P'], ['De åt majs', 'majs:EN', FAMILY, known({ de: ['E', 'N'] })], ['Det fanns två äpplen, de åt Elsa och Nils', 'apple:EN'],
    ['Elsa och Nils var trötta, de bara åt gurka och sov', 'gurka:EN'], ['Elsa och Nils var hungriga. Mamma gav dem gurka', 'gurka:EN'], ['Elsa och Nils var hungriga. Mamma gav dem varsin banan', 'banan:EN'],
    ['Båda åt gurka', '¿båda'], ['Elsa och Nils var hungriga. Gurka till båda', 'gurka:EN'], ['Elsa och Nils kom hem. Då åt båda äpplen', 'apple:EN'], ['Till lunch åt båda morötterna slut', 'morot:MPEN'],
    // Of whom "jag" and "vi" speak: after "Elsa och jag" of the two, until the next meal.
    ['Min lunch: gurka och majs', 'gurka:E majs:E', FAMILY, { now: ['E'] }], ['Mitt mellanmål: äpple', '¿jag'], ['Elsa: Mamma, jag har ätit två morötter!', 'morot:E'], ['Elsa: Mamma jag har ätit två morötter', 'morot:E'], ['Elsa sa mamma jag åt gurka', 'gurka:E'],
    ['Jag och Elsa var på bio. Vi åt popcorn och majs', 'majs:ME', FAMILY, known({ jag: ['M'] })], ['Jag och Elsa var på bio. Till middag åt vi lax med ärtor', 'arter:MPEN', FAMILY, known({ jag: ['M'] })], ['Elsa och jag åt gurka. Vi åt också majs', 'gurka:E majs:E ¿jag'],
    ['Vi andra åt majs medan Nils sov', 'majs:MPE'], ['Nils åt en kiwi. Elsa åt de andra två', 'kiwi:EN'], ['Elsa åt gurka, resten åt majs. Nils åt tomat, resten åt lök', 'gurka:E majs:MPN tomat:N gullok:MPE'],
    ['Elsa skar gurka till sig själv', 'gurka:E'], ['Elsa kokade ägg och skar gurka till sig själv', 'gurka:E'], ['Skar gurka till varandra', 'gurka:MPEN'], ['Vi gav varandra jordgubbar', 'jordgubbar:MPEN'],
    // For whom it was.
    ['Gurka till Mamma, Elsa tomat men Nils åt majs', 'gurka:M tomat:E majs:N'], ['Gurka till Mamma och Elsa tomat till Nils', 'gurka:ME tomat:N'], ['Till Mamma och Pappa blev det majs', 'majs:MP'],
    ['Gurka till Elsa, till Mamma och Pappa blev det majs', 'gurka:E majs:MP'], ['Elsa åt gurka och till Mamma och Pappa blev det majs', 'gurka:E majs:MP'], ['Vi åt gurka och till Elsa blev det majs', 'gurka:MPEN majs:E'],
    ['Lagade broccoli till Elsa och Nils och Mamma och Pappa åt majs', 'broccoli:EN majs:MP'], ['Kokade broccoli och skar gurka till Elsa', 'broccoli:E gurka:E'], ['Kokade ägg och skar gurka till Elsa', 'gurka:E'], ['Igår gav Mamma Elsa en banan', 'banan:E'],
    ['gurka på Elsa, tomat på Nils', 'gurka:E tomat:N'], ['Pappa tröstade Nils med en kiwi', 'kiwi:N'], ['Nils åt en banan som han delade med Elsa', 'banan:EN'], ['Pappa gjorde en smoothie på mango och gav resten till Nils', 'mango:PN'],
    ['Nils fick ingen banan för Elsa hade ätit upp alla', 'banan:E'], ['Mormor lagade klimpärta och alla åt', '?klimpärta'], ['Mormor lagade kluns och alla åt', '?kluns'],
    // At a restaurant each has what they have ordered, but a pizza for the family is for all.
    ['Elsa beställde pizza med lök och Nils en med champinjoner', 'gullok:E champinjoner:N'], ['Pappa beställde pizza med lök och Nils tog en vårrulle', 'gullok:P'], ['Pappa beställde pizza med lök till alla, Nils tog gurka', 'gullok:MPEN gurka:N'], ['Pappa beställde pizza med lök, Nils petade bort löken', 'gullok:MPE'],
    // The same again, and the same no.
    ['Elsa åt gurka, Nils samma + ärtor', 'gurka:EN arter:N'], ['Nils åt gurka liksom Elsa', 'gurka:EN'], ['Nils åt gurka. Och tomat precis som Elsa', 'gurka:N tomat:EN'], ['Elsa åt en majskolv och Nils två med smör', 'majs:EN'],
    ['Elsa åt gurka, Nils samma som vanligt', 'gurka:E'], ['Alla åt gurka, samma som igår', 'gurka:MPEN'], ['Elsa åt gurka till lunch och till middag samma som till lunch', 'gurka:E'],
    ['Elsa ratade gurkan och det gjorde Nils också', ''], ['Alla åt gurka. Elsa ratade gurkan och det gjorde Nils också', 'gurka:MP'], ['Nils åt inte gurka, det gjorde Elsa', 'gurka:E'], ['Elsa åt majs men inte ärtor, Nils också', 'majs:EN'],
    // Not eaten, or not all of it.
    ['Elsa åt inte gurkan. Eller tomaten.', ''], ['Alla åt gurka och tomat. Elsa åt inte gurkan. Eller tomaten.', 'gurka:MPN tomat:MPN'], ['Varken Elsa eller Nils gurka', ''], ['Gurka ville ingen ha', ''], ['Vi åt majs och ingen utom Elsa åt gurka', 'majs:MPEN gurka:E'],
    ['Alla åt gurka. Det var bara Nils som inte ville ha gurka', 'gurka:MPE'], ['Alla åt gurka och majs, men Nils åt inget annat än gurka', 'gurka:MPEN majs:MPE'], ['Alla åt gurkan men Nils hade den kvar', 'gurka:MPE'], ['Nils: ingen frukost, gurka till lunch', 'gurka:N'],
    ['Nils lämnade en bit av gurkan', 'gurka:N'], ['Vi åt gurka, tomat och majs. Elsa åt majsen och lämnade resten', 'gurka:MPN tomat:MPN majs:MPEN'], ['Vi åt gurka och tomat. Nils ratade gurkan och åt resten', 'gurka:MPE tomat:MPEN'], ['Elsa åt gurka. Nils åt upp det Elsa lämnade', 'gurka:EN'],
    ['Vi åt chili, den var för stark för Nils', 'chili:MPE'], ['Tomatsoppan var för salt för Elsa', 'tomat:MPN'], ['Vi åt jordgubbar med grädde, Nils utan', 'jordgubbar:MPEN'], ['Elsa åt macka inte med ost utan med gurka', 'gurka:E'], ['Elsa åt macka utan ost med gurka', 'gurka:E'],
    ['Det var slut på gurka', ''], ['Gurkan var slut', ''], ['Gurkan var möglig', ''], ['Det finns gurka kvar', ''], ['Elsa åt gurka och imorgon blir det majs', 'gurka:E'], ['Elsa fick välja: morot eller gurka', ''], ['Elsa fick välja morot eller gurka. Hon tog morot', 'morot:E'],
    // Whoever says how it was has tasted it, unless they would not.
    ['Till middag blev det broccoli, Elsa gillade den', 'broccoli:MPEN'], ['Alla åt broccoli. Elsa gillade den, Nils inte', 'broccoli:MPEN'], ['Vi åt broccoli. Elsa tyckte om den men inte Nils', 'broccoli:MPEN'], ['Nils ville smaka men tyckte att mangolden var för besk', 'mangold:N'],
    ['Nils åt inte broccolin, han tyckte den var för besk', ''], ['Elsas favorit är gurka', 'gurka:E'], ['Vi skulle göra paj med äpple och den blev jättegod', 'apple:MPEN'],
    // Exceptions, and what is taken back.
    ['Alla utom Nils, som var sjuk, åt gurka', 'gurka:MPE'], ['Alla utom Nils som var sjuk åt gurka', 'gurka:MPE'], ['Alla utom Nils, som ville sova, åt gurka', 'gurka:MPE'], ['Alla utom Nils, som var sjuk och sov, åt gurka', 'gurka:MPE'], ['Alla utom Nils, som tyvärr var sjuk, åt gurka', 'gurka:MPE'],
    ['Alla åt gurka utan Nils', 'gurka:MPE'], ['Inte Elsa men Nils åt gurka', 'gurka:N'], ['Det var inte Elsa utan Nils som åt gurka', 'gurka:N'], ['Elsa åt gurka. Nej, Nils', 'gurka:N'], ['Elsa åt gurka. Nej, Nils åt', 'gurka:N'], ['Elsa åt gurka. Nej, inte Elsa utan Nils', 'gurka:N'],
    ['Elsa åt gurka. Nej, det var inte Elsa utan Nils', 'gurka:N'], ['Elsa åt gurka. Inte Elsa utan Nils', 'gurka:N'], ['Nej, det var Nils', ''],
    // What is said besides.
    ['Alla åt gurka tror jag', 'gurka:MPEN'], ['Elsa åt gurka sa hon', 'gurka:E'], ['Nils åt majs, tror Elsa', 'majs:N'], ['Elsa var prinsessa och åt gurka', 'gurka:E'], ['Johan sov och Elsa åt gurka', 'gurka:E'], ['Elsa sov och till middag åt Nils majs', 'majs:N'], ['Elsa (snart 8 år) åt gurka', 'gurka:E'],
    ['Eftersom Nils är allergisk mot nötter åt vi gurka', 'gurka:MPEN'], ['Elsa åt som en häst', ''], ['Det blev gurka som alla faktiskt åt', 'gurka:MPEN'], ['Det blev kyckling som alla åt', ''], ['Elsa åt gurka ihop med ris', 'gurka:E'], ['Elsa åt gurka tillsammans med ost och Nils åt majs', 'gurka:E majs:N'],
    // "Ingen" begins a clause of its own, whatever was told before it.
    ['Elsa sov och ingen utom Nils åt gurka', 'gurka:N'], ['Elsa sprang och ingen åt gurka', ''], ['Vi var på bio, ingen åt gurka', ''], ['Vi var hungriga men ingen av oss åt gurka', ''], ['Elsa sov och ingen av barnen åt gurka', ''],
    ['Elsa och ingen annan åt gurka', 'gurka:E'], ['Gurka ville ingen utom Elsa ha', 'gurka:E'], ['Elsa åt gurka och majs och ingen klagade', 'gurka:E majs:E'], ['Gurka precis som Elsa', 'gurka:EN', FAMILY, { now: ['N'] }],
    // Dishes, what was in them, and pieces of a sort.
    ['Elsa drack smoothie, den var på mango', 'mango:E'], ['Elsa åt en wok av broccoli och morot', 'broccoli:E morot:E'], ['Elsa åt en fruktbricka: äpple och vindruvor', 'apple:E vindruvor:E'], ['Elsa åt grönsaks soppa', '@gronsakssoppa:E'], ['Elsa åt pizza, två bitar med lök', 'gullok:E'],
    ['Alla åt pizza. Nils hade ananas på pizzan', 'ananas:N @pizza:MPE'], ['Lök på pizzan', 'gullok:MPEN'], ['Elsa kom hem och åt ananas på pizzan', 'ananas:E'], ['Elsa åt soppa på okra', '?okra'], ['Elsa smakade på okra', '?okra'],
    ['Elsa åt kålrotsbitar och en persikohalva', 'kalrot:E persika:E'], ['Nils åt broccolibuketter och kiwiskivor', 'broccoli:N kiwi:N'], ['äppelringar, päronhalvor och gurkslantar', 'apple:MPEN paron:MPEN gurka:MPEN'], ['Elsa åt ärt skott', 'groddar:E'],
    // Lists.
    ['Elsa och Nils åt morot, ärtor (Nils) och majs', 'arter:N morot:EN majs:EN'], ['På Elsas tallrik: gurka och majs', 'gurka:E majs:E'], ['Elsa åt allt hon fick: gurka och majs', 'gurka:E majs:E'], ['Vi åt gurka och majs. Nils åt allt han fick.', 'gurka:MPEN majs:MPEN'],
    ['Alla åt gurka till lunch och till middag åt Nils majs', 'gurka:MPEN majs:N'], ['Måndag: okra och gurka', 'gurka:MPEN ?okra'], ['Lunch okra, middag gurka', 'gurka:MPEN ?okra'], ['Till middag blev det okra och gurka', 'gurka:MPEN ?okra'], ['Till slut blev det bråk och Nils åt gurka', 'gurka:N'], ['gurka -', 'gurka:MPEN'],
    ['Elsa åt gurka och okra och Nils åt majs', 'gurka:E majs:N', FAMILY, { skip: ['okra'] }], ['gurka', 'gurka:X', [{ id: 'X', name: '👶' }]],
  ]) says(text, want, family, more);
}

// ── What has been passed over, and what comes before any sort ───────────────
says('Elsa åt gurka och okra', 'gurka:E', FAMILY, { skip: ['okra'] });
says('Johan åt gurka och Elsa åt majs', 'majs:E', FAMILY, { skip: ['johan'] });
same('a note of what is dangerous is no sort', [line('Nils åt en aprikoskärna'), line('Elsa åt bittermandel och mandel'), line('Vi åt flugsvamp')], ['!giftigt', 'mandel:E !bittermandel', '!giftigt']);
says('Elsa åt flugsvamp', '!giftigt', FAMILY, { own: [{ id: 'eg1', name: 'Flugsvamp' }] });                  // nor when somebody has made it one
same('whatever stands before it', [line('Vi åt panterflugsvamp'), ...['röd flugsvamp', 'Vita flugsvampar'].map(w => (T.noteFor(w) || {}).id)], ['!giftigt', 'giftigt', 'giftigt']);
same('and nothing is said of the beginning of a word', ['mandel', 'aprikos', 'flug'].map(w => (T.noteFor(w) || {}).id), [undefined, undefined, undefined]);
says('Elsa åt pak choien och Nils åt kålpuddingen', 'pakchoi:E vitkal:N');
// An ordinary word is never taken for a sort that is a letter away.
for (const w of ['badat', 'spelat', 'tomten', 'hallen', 'klassen', 'granen', 'handlar', 'pumpar', 'mantel', 'galen', 'driva', 'arten', 'orten', 'mynten', 'pumps', 'dragen', 'kolen', 'banen', 'Karin', 'Tomas', 'Tor', 'Majken'])
  for (const text of [`Elsa fick ${w} och majs`, `${w} och Elsa åt majs`]) ok(`"${w}" is no sort: ${text}`, !T.read(text, { family: FAMILY }).list.some(x => x.id !== 'majs'), line(text));

// ── A search or a list? ─────────────────────────────────────────────────────
for (const [text, is] of [['mor', false], ['morot', false], ['röd paprika', false], ['morot gurka', true], ['morot,', true], ['Elsa åt morot', true], ['Elsa', false], ['två morötter', true], ['jag åt okra', true], ['okra', false], ['röd okra', false], ['jag åt potatis', true], ['potatis', false]]) same(`"${text}" ${is ? 'says something' : 'looks for something'}`, T.read(text, { family: FAMILY }).plain, is);

// ── Search ──────────────────────────────────────────────────────────────────
same('the beginning of a name first', T.find('mor')[0], 'morot');
same('the usual one before the rare', T.find('gu')[0], 'gurka');
ok('beans by the middle of the word', ['gronabonor', 'vitabonor', 'svartabonor', 'kidneybonor'].every(id => T.find('bön').includes(id)));
ok('a colour', ['rodpaprika', 'rodlok', 'rodkal', 'rodbeta'].every(id => T.find('röd').includes(id)));
same('a slip', [T.find('gurkka')[0], T.find('broccli')[0], T.find('zuchini')[0]], ['gurka', 'broccoli', 'zucchini']);
same('nothing for nothing', [T.find(''), T.find('  '), T.find('qqqq')], [[], [], []]);
same('one\'s own is there', T.find('okr', [{ id: 'eg1', name: 'Okra' }]), ['eg1']);
same('and is what may have been in a soup of it', T.read('Elsa åt okrasoppa', { family: FAMILY, own: [{ id: 'eg1', name: 'Okra' }] }).unknown, [{ word: 'okrasoppa', like: ['eg1'] }]);
same('all of them for a word for several', ['mandel', 'hasselnotter', 'valnotter', 'pistagenotter', 'jordnotter'].filter(id => !T.find('nötter').includes(id)), []);
same('a new kind by its beginning', [T.find('jordg')[0], T.find('apel')[0], T.find('cash')[0], T.find('solr')[0]], ['jordgubbar', 'apelsin', 'cashewnotter', 'solrosfron']);
same('fresh plums before prunes, and both of them there', ['plommon', 'katrinplommon'].map(id => T.find('plommon').filter(x => x === 'plommon' || x === 'katrinplommon').indexOf(id)), [0, 1]);
// Enter notes a sort only where there is no doubt which: a whole word, the beginning of a name, or a slip in a long one.
for (const [text, id] of [['gurka', 'gurka'], ['tom', 'tomat'], ['brocoli', 'broccoli'], ['banan', 'banan'], ['jordgubbe', 'jordgubbar'], ['chia', 'chiafron'], ['morrot', 'morot'], ['gruka', 'gurka'], ['cykel', null], ['aprikoskärna', null], ['ost', null], ['ägg', null], ['ris', null], ['potatis', null], ['juice', null], ['frukt', null], ['bär', null], ['nötter', null], ['frön', null], ['pasta', null], ['', null], ['x', null]]) same(`Enter after "${text}"`, T.sure(text), id);
same('one\'s own by Enter', T.sure('okra', [{ id: 'eg1', name: 'Okra' }]), 'eg1');
same('what is said of what does not count', ['potatis', 'apelsinjuice', 'pasta', 'sylt', 'kycklinggryta', 'gräddsås', 'havregrynsgröt', 'puré', 'gurka', 'kompost', 'äppelpaj'].map(x => (T.noteFor(x) || {}).id), ['potatis', 'juice', 'annat', 'blandat', 'blandat', 'blandat', 'annat', 'blandat', undefined, undefined, undefined]);
// A sort of one's own: what it probably is, by the last part of its name.
for (const [name, kind] of [['Rambutan', null], ['Boysenbär', 'bar'], ['Vildhallon', 'bar'], ['Melonkärnor', 'notter'], ['Bokfrön', 'notter'], ['Guavafrukt', 'frukt'], ['Rödpäron', 'frukt'], ['Okra', null], ['Spetssallad', 'gront'], ['Rostade hampahjärtan', 'notter']]) same('a kind for ' + name, T.kindOf(name), kind);
for (const v of V.VEG) { ok('found by its whole name: ' + v.name, T.find(v.name)[0] === v.id, String(T.find(v.name).slice(0, 3))); ok('and read by it: ' + v.name, line(v.name, []) === v.id + ':', line(v.name, [])); }

// ── Every form of every name ────────────────────────────────────────────────
{
  const all = new Map();
  for (const v of V.VEG) for (const w of [v.name, ...v.words]) {
    const k = T.fold(w);
    ok(`"${w}" is a word of ${v.id} and of no other`, !all.has(k) || all.get(k) === v.id, all.get(k)); all.set(k, v.id);
    same(`"${w}" is read`, T.read(`${w}`, { family: [] }).list.map(r => r.id), [v.id]);
    same(`Elsa åt ${w}`, line(`Elsa åt ${w}`), `${v.id}:E`);
  }
  for (const d of V.DISHES) for (const w of [d.name, ...(d.words || [])]) ok(`the dish "${w}" is no vegetable`, !all.has(T.fold(w)), all.get(T.fold(w)));
  // A word that is passed over in silence is nothing one could have meant.
  const dishes = new Set(V.DISHES.flatMap(d => [d.name, ...(d.words || [])].map(T.fold)));
  for (const w of T.IDLE) ok(`"${w}" is passed over, and is no vegetable, no dish and nothing that is told of`, !all.has(w) && !dishes.has(w) && !V.NOTES.some(n => n.words.includes(w)));
  ok('there are many forms', all.size > 500, String(all.size));
}

// ── Nothing one can write upsets it ─────────────────────────────────────────
{
  let a = 7; const rnd = () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; };
  const words = ['alla', 'utom', 'inte', 'men', 'åt', 'till', 'och', ',', '.', ':', '\n', 'Elsa', 'Nils', 'Oliver', 'oliver', 'morot', 'gurka', 'röda', 'bönor', 'tacos', 'potatis', 'xyz', 'mormor', 'hon', 'alla utom', '7', '🥕', '<b>', 'constructor', '__proto__'];
  for (let n = 0; n < 4000; n++) {
    const text = Array.from({ length: 1 + Math.floor(rnd() * 12) }, () => words[Math.floor(rnd() * words.length)]).join(' '), r = T.read(text, { family: OLIVER, now: rnd() < 0.5 ? ['E'] : [] });
    ok('what comes back can be noted: ' + text, r.list.every(x => V.BY[x.id] && x.who.length && x.who.every(p => OLIVER.some(m => m.id === p))) && new Set(r.list.map(x => x.id)).size === r.list.length, JSON.stringify(r.list));
  }
  // By the processor's time, and not the clock's: the computer may have more to do.
  const spent = f => { const t0 = process.cpuUsage(); f(); const { user, system } = process.cpuUsage(t0); return (user + system) / 1000; };
  ok('and one of many words that nobody knows', T.read(Array.from({ length: 3200 }, (_, i) => 'x' + [...String(i)].map(d => 'bdfgkmprtv'[d]).join('u')).join(' ') + ' gurka', { family: FAMILY }).list.length === 1);
  ok('a very long text is read while one waits', spent(() => T.read('morot gurka tomatt xylofon '.repeat(400), { family: OLIVER })) < 4000);
  for (const w of ['Elsa som ', 'alla utom ', 'vägrade gurkan ', 'nej ', 'Oliver, ', 'barnen, ', 'efter en ']) ok(`and so is "${w.trim()}" said two thousand times`, spent(() => T.read(w.repeat(2000), { family: OLIVER })) < 4000);
}
console.log(`ok: ${checks} checks`);
