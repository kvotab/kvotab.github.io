/*
  The list of what counts, the dishes and what is told of each.
  Run: node gronsaker/tests/test-veg.js
*/
'use strict';
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const V = require('../js/gronsaker-veg.js');
const F = require('../js/gronsaker-facts.js');
let checks = 0;
const ok = (what, cond, more) => { checks++; if (!cond) assert.fail(what + (more ? ': ' + more : '')); };
const same = (what, a, b) => { checks++; assert.deepStrictEqual(a, b, what); };

/*
  What is kept in people's browsers names vegetables by these. One may be
  added in its group; none may ever be renamed or taken away.
*/
const FOR_EVER = ('tomat gurka rodpaprika gulpaprika gronpaprika majs zucchini aubergine avokado pumpa chili oliver '
  + 'morot rodbeta gulbeta polkabeta radisa palsternacka kalrot rotselleri jordartskocka majrova svartrot sotpotatis '
  + 'gronsallad isbergssallad romansallad rosesallad spenat ruccola mangold krasse nasslor '
  + 'broccoli blomkal vitkal rodkal gronkal svartkal brysselkal spetskal salladskal savojkal kalrabbi pakchoi romanesco '
  + 'arter sockerarter gronabonor edamame bondbonor kidneybonor vitabonor svartabonor brunabonor kikarter linser '
  + 'gullok rodlok vitlok purjolok salladslok ramslok '
  + 'sparris selleri fankal kronartskocka rabarber groddar champinjoner kantareller orter '
  + 'apple paron plommon katrinplommon persika nektarin aprikos apelsin clementin citron lime grapefrukt pomelo vattenmelon honungsmelon natmelon vindruvor russin '
  + 'banan kiwi mango ananas granatapple fikon dadlar passionsfrukt papaya litchi kaki physalis drakfrukt stjarnfrukt '
  + 'blabar lingon hallon smultron hjortron tranbar bjornbar nypon jordgubbar korsbar svartavinbar rodavinbar krusbar havtorn aronia '
  + 'mandel hasselnotter valnotter cashewnotter jordnotter pistagenotter pekannotter paranotter macadamianotter pinjenotter kastanjer kokos '
  + 'solrosfron pumpafron sesamfron linfron chiafron hampafron vallmofron').split(' ');
same('a hundred and thirty-eight of them', [FOR_EVER.length, V.VEG.length], [138, 138]);
same('every one that has been noted is still there', FOR_EVER.filter(id => !V.BY[id]), []);

ok('each once', new Set(V.VEG.map(v => v.id)).size === V.VEG.length);
ok('no two of the same name', new Set(V.VEG.map(v => v.name.toLowerCase())).size === V.VEG.length);
function IDS_OF(list) { return list.map(x => x.id); }
const groups = new Set(V.GROUPS.map(g => g.id)), colours = new Set(V.COLOURS.map(c => c.id));
for (const v of V.VEG) {
  ok(v.id + ': an id that can be kept', /^[a-z]{4,23}$/.test(v.id));
  ok(v.id + ': a group, a colour, how easy it is found', groups.has(v.group) && colours.has(v.colour) && [1, 2, 3].includes(v.easy));
  ok(v.id + ': the name begins with a capital', /^[A-ZÅÄÖ]/.test(v.name) && v.name === v.name.trim());
  // A tile on a narrow phone holds some ten letters in a line.
  for (const part of v.shown.split(/[\u00AD -]/)) ok(v.id + ': a long name has a place to break: ' + part, part.length <= 8, String(part.length));
  ok(v.id + ': soft hyphens only where it is shown', !/\u00AD/.test(v.name) && V.soft(v.shown) === v.name);
}
for (const g of V.GROUPS) ok('a group of a fair size: ' + g.id, V.VEG.filter(v => v.group === g.id).length >= 4);
// A family's list of what it has left out holds kinds and single sorts side by side.
const kinds = V.KINDS.map(k => k.id);
same('no sort and no dish is called what a kind is called', [...IDS_OF(V.VEG), ...IDS_OF(V.DISHES)].filter(id => kinds.includes(id)), []);
same('as many of each kind as the page says', kinds.map(k => V.VEG.filter(v => v.kind === k).length), [72, 32, 15, 19]);
const PAGE = fs.readFileSync(path.join(__dirname, '../../gronsaker.html'), 'utf8');
same('as many seed packets as the page says: all of them where it is described, those that are proposed in the help', [/ (\d+) fröpåsar att samla\./, /<b>Fröpåsarna<\/b> är (\d+), /].map(re => Number((re.exec(PAGE) || [])[1])), [V.VEG.length, V.VEG.filter(v => !v.quiet).length]);
same('the kinds lie one after the other', [...new Set(V.GROUPS.map(g => g.kind))], kinds);
same('what can be left out as a whole: all but the vegetables, nuts and seeds one by one', [V.WHOLE.map(w => w.id).sort(), V.WHOLE.map(w => w.name).sort()], [[...kinds.filter(k => k !== 'gront' && k !== 'notter'), ...V.GROUPS.filter(g => g.kind === 'notter').map(g => 'g' + g.id)].sort(), ['Bär', 'Frukt', 'Frön', 'Nötter']]);
same('with a picture of its own', V.WHOLE.map(w => [V.BY[w.pic].kind, 'g' + V.BY[w.pic].group].includes(w.id)), [true, true, true, true]);
same('and no sort is called what they are', [...IDS_OF(V.VEG), ...IDS_OF(V.DISHES)].filter(id => V.WHOLE.some(w => w.id === id)), []);
same('a kind is said once for all of its groups', V.GROUPS.map(g => g.kind).filter((k, i, a) => k !== a[i - 1]), kinds);
for (const k of V.KINDS) ok(k.id + ': three of its own look out of the drawer', k.pics.length === 3 && k.pics.every(id => V.BY[id].kind === k.id && V.BY[id].easy === 3), k.pics.join());
same('what the page never proposes', V.VEG.filter(v => v.quiet).map(v => v.id), ['stjarnfrukt', 'paranotter', 'hampafron']);
for (const c of V.COLOURS) ok('every colour can be had in every shop: ' + c.id, V.VEG.filter(v => v.colour === c.id && v.easy === 3).length >= 3);
let last = -1;
for (const v of V.VEG) { const at = V.GROUPS.findIndex(g => g.id === v.group); ok('groups lie together, in their order', at >= last, v.id); last = at; }

for (const d of V.DISHES) {
  ok(d.id + ': only vegetables that are here, each once', d.veg.every(id => V.BY[id]) && new Set(d.veg).size === d.veg.length, d.veg.filter(id => !V.BY[id]).join());
  ok(d.id + ': some of them ticked', d.sure >= 1 && d.sure <= d.veg.length);
  ok(d.id + ': an id that can be kept', /^[a-z]{3,23}$/.test(d.id));
}
ok('dishes each once', new Set(V.DISHES.map(d => d.id)).size === V.DISHES.length);
for (const n of V.NOTES) ok('a note is a sentence or two: ' + n.id, /^[A-ZÅÄÖ].*\.$/.test(n.text) && n.text.length < 170 && (n.words.length > 3 || (n.first ? n.stems.length > 0 : ['annat', 'blandat'].includes(n.id))));
// What is looked for before any sort says whom to ring, and stands in the way of no sort.
{
  const first = V.NOTES.filter(n => n.first), names = V.VEG.flatMap(v => [v.name, ...v.words]).map(w => w.toLowerCase());
  same('what is poisonous, and the bitter almond, before anything else', [first.map(n => n.id), V.NOTES.indexOf(first[1])], [['giftigt', 'bittermandel'], 1]);
  for (const n of first) {
    ok(n.id + ': whom to ring', n.text.includes('Giftinformationscentralen, 010-456 67 00'), n.text);
    same(n.id + ': no name of a sort begins or ends so', names.filter(w => n.stems.some(s => w.startsWith(s)) || (n.ends || []).some(s => w.endsWith(s))), []);
  }
}
for (const s of V.SEVERAL) ok(s.words[0] + ': asked with some to choose among, the usual ones first', /^Vilk(a|en) .*\?$/.test(s.ask) && s.ids.length >= 2 && s.ids.every(id => V.BY[id]) && !s.ids.slice(0, 3).some(id => V.BY[id].easy < 2 || V.BY[id].quiet), s.ids.join());

// ── What is told of each ────────────────────────────────────────────────────

const IDS = V.VEG.map(v => v.id);
for (const [what, list] of [['facts', F.FACTS], ['a season', F.SEASON]]) {
  same(what + ' for every vegetable', IDS.filter(id => !list[id]), []);
  same(what + ' for nothing else', Object.keys(list).filter(id => !V.BY[id]), []);
}
const seen = new Map();
for (const [id, f] of Object.entries(F.FACTS)) {
  same(id + ': a fact, one more, and a tip', Object.keys(f), ['fact', 'more', 'tip']);
  for (const [k, text] of Object.entries(f)) {
    ok(`${id}: ${k} is whole sentences`, /^[A-ZÅÄÖ].*[.!]$/.test(text) && !/ {2}|undefined|\.\.| [.,]/.test(text), text);
    ok(`${id}: ${k} is no longer than one reads aloud at a table`, text.length <= (k === 'tip' ? 100 : 110), `${text.length}: ${text}`);
    ok(`${id}: ${k} is told once`, !seen.has(text), seen.get(text));
    seen.set(text, id);
  }
}
for (const [id, s] of Object.entries(F.SEASON)) {
  const [fresh, kept, note] = s, all = [...fresh, ...kept];
  ok(id + ': months of the year, each once', all.every(m => Number.isInteger(m) && m >= 1 && m <= 12) && new Set(all).size === all.length, all.join());
  ok(id + ': nothing from the store that was never harvested', !kept.length || fresh.length > 0);
  ok(id + ': a word on it where there are no months', fresh.length > 0 || !!note);
  if (note) ok(id + ': the word is whole sentences', /^[A-ZÅÄÖ].*\.$/.test(note) && note.length <= 130, note);
  // What is harvested in one row of months is kept from the month after.
  if (kept.length) ok(id + ': kept from the month after the harvest', kept.includes(fresh[fresh.length - 1] % 12 + 1) && kept[0] === fresh[fresh.length - 1] % 12 + 1, all.join());
}

/*
  What a tip is not to leave out. Raw beans, raw mushrooms and raw sprouts make
  people ill, beets and sugar peas have done so, ramsons are taken for lilies of
  the valley, and rhubarb has leaves that are no food (SOURCES.md).
*/
const tip = id => F.FACTS[id].tip, COOKED = /\b(kokt|kokta|kokar|koka|koken|färdigkokta|stek|stekt|rosta|baka|värm|förväll|mjuka)\b/i;
for (const v of V.VEG) if (v.group === 'balja') ok(v.id + ': beans, peas and lentils are cooked', COOKED.test(tip(v.id)), tip(v.id));
for (const id of ['champinjoner', 'kantareller', 'groddar', 'rodbeta', 'gulbeta', 'polkabeta', 'nasslor', 'jordartskocka', 'svartrot', 'kronartskocka', 'rabarber']) ok(id + ': is cooked', COOKED.test(tip(id)), tip(id));
for (const [id, what] of [['rabarber', 'Bladen ska aldrig ätas.'], ['ramslok', 'köpt ramslök'], ['nasslor', 'med handskar'], ['chili', 'Låt en vuxen'], ['groddar', 'rykande heta'], ['tomat', 'i klyftor'], ['oliver', 'urkärnade']]) ok(id + ': says ' + what, tip(id).includes(what), tip(id));
for (const id of ['kidneybonor', 'vitabonor', 'svartabonor', 'brunabonor']) ok(id + ': boiled already', tip(id).includes('färdigkokta'), tip(id));
/*
  Hard nuts choke small children, frozen raspberries from abroad have carried a
  virus, crushed linseed is not for children, and for some people a grapefruit,
  a star fruit, a brazil nut or hemp seeds are the wrong thing altogether.
*/
for (const v of V.VEG) if (v.group === 'notter' && !['kastanjer', 'kokos'].includes(v.id)) ok(v.id + ': never whole', /\b(Finmal|Mixa|Hacka fint|hacka|Riv|slätt)\b/.test(tip(v.id)), tip(v.id));
for (const id of ['pumpafron', 'solrosfron']) ok(id + ': shelled', /skalade/.test(tip(id)), tip(id));
for (const [id, what] of [['vindruvor', 'på längden, i fyra bitar till små barn'], ['hallon', 'Koka frysta från andra länder en minut'], ['nektarin', 'färska hallon'], ['linfron', 'fröknäcke med linfrön'], ['kastanjer', 'Köp ätliga kastanjer. Låt en vuxen'],
  ['blabar', 'med en vuxen som kan bär'], ['smultron', 'med en vuxen som kan bär'], ['bjornbar', 'med en vuxen som kan bär'], ['vallmofron', 'Strö lite vallmofrön'], ['mandel', 'sötmandel'], ['kiwi', 'på mitten'],
  ['chiafron', 'banan'], ['edamame', 'en i taget'], ['kalrot', 'Riv den till små barn.'], ['majrova', 'Riv den till små barn.'], ['kalrabbi', 'Riv den till små barn.'], ['stjarnfrukt', 'Den som är njursjuk ska inte äta stjärnfrukt.'], ['paranotter', 'Barn ska helst inte äta paranötter.'], ['hampafron', 'Inte till barn under fyra år.']]) ok(id + ': says ' + what, tip(id).includes(what), tip(id));
for (const id of ['plommon', 'katrinplommon', 'persika', 'nektarin', 'korsbar', 'litchi', 'dadlar', 'papaya']) ok(id + ': the stone is taken out', /kärn/i.test(tip(id)), tip(id));
// What stands in a box of its own on a packet: what to be careful with.
const care = id => F.care(V.BY[id]);
for (const v of V.VEG) ok(v.id + ': whole nuts, and small children', (v.group === 'notter') === /fastna i halsen. Barn under fem år/.test(F.care(v)), F.care(v));
for (const [id, what] of [['kokos', 'riven'], ['kastanjer', 'mosade'], ['mandel', 'slätt nötsmör'], ['grapefrukt', 'Fråga på apoteket först.'], ['pomelo', 'Fråga på apoteket först.'], ['bondbonor', 'G6PD'], ['kantareller', 'en vuxen säkert vet är ätlig']]) ok(id + ': take care, ' + what, care(id).includes(what), care(id));
same('of the others nothing', V.VEG.filter(v => F.care(v) && v.group !== 'notter').map(v => v.id), ['bondbonor', 'kantareller', 'grapefrukt', 'pomelo']);
same('why some are never proposed', Object.keys(F.WHY).sort(), V.VEG.filter(v => v.quiet).map(v => v.id).sort());
same('a sort of their own: nothing', F.care({ id: 'e1', own: true, kind: 'notter', group: 'egna' }), '');
// What somebody weighs is no measure for anybody.
for (const [id, f] of Object.entries(F.FACTS)) ok(id + ': nothing is as heavy as a person', !/(väg|vikt|kilo)[^]*(människa|vuxen|vuxna|barn)\b/i.test(f.fact) && !/(väg|vikt|kilo)[^]*(människa|vuxen|vuxna|barn)\b/i.test(f.more), f.fact + ' ' + f.more);
ok('hasselnotter: whose the bush is', F.SEASON.hasselnotter[2].includes('Fråga markägaren'));
for (const [id, f] of Object.entries(F.FACTS)) ok(id + ': nothing that sends anybody to bitter almonds, kernels or crushed linseed', !/bittermand|aprikoskärn|krossa\w* (lin|chia|hampa)/i.test(f.fact + f.more + f.tip));

console.log(`ok: ${checks} checks`);
