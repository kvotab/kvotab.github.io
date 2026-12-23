#!/usr/bin/env node
/*
  The shorter wordings of svensk_text.html (svensk_text-shorter.js), without a
  page.

  Every rule has at least one example here, and every example is some rule's:
  a rule added without one, or one that no longer does what its example says,
  is a failed check. After them, what no rule may do: drop a denial or a swear
  word, turn a statement into a question, leave a sentence without its capital.

      node svensk_text/tests/test-shorter.js

  Exit status 0 when every check passes.
*/
'use strict';
const path = require('path');
const C = require(path.join(__dirname, '../js/svensk_text-core.js'));
const S = require(path.join(__dirname, '../js/svensk_text-shorter.js'));

let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`}`);
  if (!ok) failures.push(label);
}

const NAMES = new Set(['Will', 'Charles', 'Rankin', 'Hope']);
const ALL = [...S.RULES, ...S.nameRules(NAMES)];
const near = text => new Set(ALL.flatMap(r => S.steps(text, r)));         // every wording one step from it

// --- an example for each rule ------------------------------------------------
const EXAMPLES = `
Hon kommer att gå med oss senare. > Hon går med oss senare.
Kommer du inte att gå? > Går du inte?
De håller på att läsa. > De läser.
Det kommer att vara svårt. > Det blir svårt.
Jag kommer att skälla på honom. > Jag ska skälla på honom.
Då kommer vi att protestera. > Då ska vi protestera.
Han kommer att skämmas. > Han kommer skämmas.
Har du hört någonting? > Har du hört något?
Det var ingenting. > Det var inget.
Jag har aldrig någonsin sett den. > Jag har aldrig sett den.
Han är ute just nu. > Han är ute nu.
Säg det en gång till. > Säg det igen.
Väldigt många kom. > Många kom.
Alldeles för många kom. > För många kom.
Hon bor tillsammans med sin bror. > Hon bor med sin bror.
Han är uppenbarligen trött. > Han är tydligen trött.
Huset är fullständigt tomt. > Huset är helt tomt.
Kom hit omedelbart. > Kom hit genast.
Du är precis som din far. > Du är som din far.
Jag vet exakt var han är. > Jag vet var han är.
Prata inte med mig på det sättet. > Prata inte med mig så.
Det är möjligtvis sant. > Det är kanske sant.
Vad är det som är så roligt? > Vad är så roligt?
Vad är det som luktar? > Vad luktar?
Vad är det för fel på bilen? > Vad är fel på bilen?
Vad är det du gör? > Vad gör du?
Jag är tvungen att gå. > Jag måste gå.
Jag var tvungen att gå. > Jag måste gå.
Du kommer att vara tvungen att betala. > Du måste betala.
Får jag lov att komma in? > Får jag komma in?
Tack så mycket för hjälpen. > Tack för hjälpen.
Vi har känt varandra ända sedan skolan. > Vi har känt varandra sedan skolan.
Han ringer varenda dag. > Han ringer varje dag.
Samtliga passagerare klarade sig. > Alla passagerare klarade sig.
Han gick trots att det regnade. > Han gick fast det regnade.
Jag frågar därför att jag undrar. > Jag frågar för att jag undrar.
Det tar åtminstone två timmar. > Det tar minst två timmar.
Det tar ungefär två timmar. > Det tar cirka två timmar.
Ingen svarar i telefonen. > Ingen svarar.
Han sa bara en enda sak. > Han sa en enda sak.
Vi ses klockan 10. > Vi ses kl. 10.
Hon ringer hela tiden. > Hon ringer jämt.
Kom så fort som möjligt. > Kom snarast.
Det spelar ingen roll. > Strunt samma.
Jag sover inte över huvud taget. > Jag sover inte.
Jag har inte någon bil. > Jag har ingen bil.
Jag har inte någonting. > Jag har inget.
Det är inte något problem. > Det är inget problem.
Jag har inte några pengar. > Jag har inga pengar.
Vi har inte setts sedan i maj. > Vi har inte setts sen i maj.
Han har fortfarande inte ringt. > Han har ännu inte ringt.
Ni får komma båda två. > Ni får komma båda.
Det är helt och hållet mitt fel. > Det är helt mitt fel.
Han är min bror, när allt kommer omkring. > Han är min bror, trots allt.
Han log på ett sådant sätt att jag rodnade. > Han log så att jag rodnade.
Har du någon anledning att tvivla? > Har du något skäl att tvivla?
Du har ingen anledning att tvivla. > Du har inget skäl att tvivla.
Ge mig en anledning att stanna. > Ge mig ett skäl att stanna.
Jag bestämde mig för att stanna. > Jag valde att stanna.
Vad håller du på med? > Vad gör du?
Vi befinner oss i Rom. > Vi är i Rom.
Trevligt att träffa dig. > Trevligt att träffas.
Vad är ditt telefonnummer? > Vad är ditt nummer?
Jag har glömt telefonnumret. > Jag har glömt numret.
Har du en mobiltelefon? > Har du en mobil?
Stäng av mobiltelefonen. > Stäng av mobilen.
Jag har ett fotografi av dem. > Jag har ett foto av dem.
Titta på fotografiet. > Titta på fotot.
Här är alla fotografier. > Här är alla foton.
Vi måste bort från det här stället. > Vi måste bort härifrån.
Jag trivs på det här stället. > Jag trivs här.
Det är inte särskilt långt. > Det är inte så långt.
Jag skulle säga att det räcker. > Jag tror att det räcker.
Har du någonsin varit där? > Har du varit där?
Han bor ute i skogen. > Han bor i skogen.
Vad gör du i det här huset? > Vad gör du i huset?
Jag tror att han ljuger. > Jag tror han ljuger.
Hon sa att hon mår bra. > Hon sa hon mår bra.
Försök att sova. > Försök sova.
Du borde ha sagt det. > Du borde sagt det.
Skulle du kunna gå hem? > Kan du gå hem?
Skulle ni vilja sitta här? > Vill ni sitta här?
Jag skulle vilja ha kaffe. > Jag vill ha kaffe.
Det skulle kunna vara han. > Det kan vara han.
Kan jag få gå nu? > Får jag gå nu?
Det här är min bror. > Det är min bror.
Tala högre, så att vi hör. > Tala högre, så vi hör.
Jag har hört om honom, men jag har aldrig träffat honom. > Jag har hört om honom, men aldrig träffat honom.
Jag gick hem och jag såg ingen. > Jag gick hem och såg ingen.
Vänta, vänta. > Vänta.
Det är väldigt, väldigt sent. > Det är väldigt sent.
Han bara försvann liksom. > Han bara försvann.
Hon är typ alltid sen. > Hon är alltid sen.
Är du trött eller något? > Är du trött?
Jag kan helt enkelt inte. > Jag kan inte.
Det är ju sent. > Det är sent.
Jag är faktiskt hungrig. > Jag är hungrig.
Hon är väldigt snäll. > Hon är snäll.
Det är ganska kallt. > Det är kallt.
Du får förstås följa med. > Du får följa med.
Vi ses i morgon, alltså. > Vi ses i morgon.
Han har absolut rätt. > Han har rätt.
Du kan i alla fall försöka. > Du kan försöka.
Vi måste ut på något sätt. > Vi måste ut.
Han har förmodligen somnat. > Han har somnat.
Han är nog hemma. > Han är hemma.
Kan du snälla flytta dig? > Kan du flytta dig?
Släpp bara taget. > Släpp taget.
Vad gör vi då? > Vad gör vi?
Åh, det är du. > Det är du.
Jag menar, det är sent. > Det är sent.
Faktum är att jag vet. > Jag vet.
Hur som helst, vi måste gå. > Vi måste gå.
Snälla, hjälp mig. > Hjälp mig.
Okej, vi går. > Vi går.
Och jag vet varför. > Jag vet varför.
Men det är sent. > Det är sent.
Så du kommer i kväll? > Du kommer i kväll?
Ja, jag hör dig. > Jag hör dig.
Lyssna, vi måste gå. > Vi måste gå.
Nej, jag vet inte. > Jag vet inte.
Var snäll och sätt dig. > Sätt dig.
Du kommer, eller hur? > Du kommer, eller?
Vi går nu, okej? > Vi går nu.
Kallt, va? > Kallt?
Jag är inte dum, vet du. > Jag är inte dum.
Jag är inte dum vet du. > Jag är inte dum.
Sluta, snälla. > Sluta.
Var är bilen, Will? > Var är bilen?
Jag lovar, sir. > Jag lovar.
Hej, Will, kom in. > Hej, kom in.
Will, kom hit. > Kom hit.
Dr Rankin! Var har du varit? > Var har du varit?`.trim().split('\n').map(l => l.split(' > '));
{
  const used = new Set();
  for (const [from, to] of EXAMPLES) {
    const by = ALL.filter(r => S.steps(from, r).includes(to));
    by.forEach(r => used.add(r));
    check(`${from} > ${to}`, by.length > 0);
  }
  check('no rule is without an example', ALL.filter(r => !used.has(r)).map(r => r.re.source.slice(0, 90)), []);
}

// --- what no rule may do ------------------------------------------------------
for (const [text, never, why] of [
  ['Faktiskt är han här.', 'Är han här.', 'a statement would be a question'],
  ['Det är inte riktigt sant.', 'Det är inte sant.', '"not quite" is not "not"'],
  ['Jag är aldrig riktigt säker.', 'Jag är aldrig säker.', 'nor after "never"'],
  ['Jag kommer att sakna dig.', 'Jag saknar dig.', 'what one will feel is not felt now'],
  ['Han håller på att dö.', 'Han dör.', 'about to is not doing it'],
  ['Han är en sportig typ.', 'Han är en sportig.', '"typ" is a word of its own'],
  ['Det är bra nog.', 'Det är bra.', '"good enough"'],
  ['Nej, jag är trött.', 'Jag är trött.', 'a "no" stays where nothing else says it'],
  ['Min svärson, Charles Rankin.', 'Min svärson.', 'somebody presented by name'],
  ['Hope, Will och Charles kom.', 'Will och Charles kom.', 'a name in a row of names'],
  ['Det är kallt, väldigt kallt.', 'Det är kallt kallt.', 'the comma holds them apart'],
  ['Faktum är att jag inte vet.', 'Jag inte vet.', 'the order of the words is a clause’s'],
  ['Ja tack, gärna.', 'Tack, gärna.', '"yes, please"'],
  ['Vi har inte setts sedan dess.', 'Vi har inte setts sen dess.', '"sedan dess" is one word to the ear'],
  ['Har du sett inte någon gång?', 'Har du sett ingen gång?', '"någon gång" is not "någon"'],
]) check(`never "${text}" > "${never}": ${why}`, near(text).has(never), false);
check('a name only when it is known to be one', S.nameRules(new Set()).some(r => S.steps('Var är bilen, Will?', r).length), false);

// What Swedish there is to try them on: the examples, the phrasebook and the sample's translations.
const TEXTS = [...EXAMPLES.map(([a]) => a), ...Object.values(C.SAMPLE_GOOGLE), ...'riktigt verkligen faktiskt egentligen alldeles ganska väldigt absolut definitivt ju förstås helt fullt'.split(' ').flatMap(w => ['inte', 'aldrig', 'knappast'].map(d => `Det är ${d} ${w} sant.`)),
  'Vad fan är det som är så roligt?', 'Vad i helvete är det som luktar?', 'Det är ju för jävla sent.', 'Släpp bara den jävla väskan.', 'För helvete, Will, vi måste gå.', 'Ja, för fan, jag hör dig.', 'Fan, det är ju sent.', 'Jävlar, vad kallt det är.', 'Dra åt helvete, sir.', 'Du är faktiskt en jävla idiot, vet du.'];
const count = (t, re) => (t.match(re) || []).length;
const DENIAL = /(?<![\p{L}])(?:inte|aldrig|ingen(?:ting)?|inget|inga|ej|knappast|knappt|utan)(?![\p{L}])/giu, SWEAR = /(?<![\p{L}])(?:fan|helvete|jävla|jävlar)(?![\p{L}])/giu;
{
  const lost = { denial: [], swear: [], shape: [], word: [] };
  for (const t of TEXTS) for (const u of near(t)) {
    // "Strunt samma" says what "det spelar ingen roll" does.
    if (count(u, DENIAL) + count(u, /strunt samma/giu) < count(t, DENIAL)) lost.denial.push(`${t} > ${u}`);
    if (count(u, SWEAR) < count(t, SWEAR)) lost.swear.push(`${t} > ${u}`);
    if (/ {2}|^ | $| [,.!?…]|,[.!?…]|^\p{Ll}/u.test(u)) lost.shape.push(`${t} > ${u}`);
    if (!/\p{L}/u.test(u)) lost.word.push(`${t} > ${u}`);
  }
  check('no denial is ever dropped', lost.denial, []);
  check('nor a swear word', lost.swear, []);
  check('no blank too many, no comma before the mark, and a capital to start with', lost.shape, []);
  check('something is always left', lost.word, []);
  const softened = TEXTS.filter(t => / (?:inte|aldrig|knappast) (?:riktigt|verkligen|faktiskt|egentligen|alldeles|ganska|väldigt|absolut|definitivt|ju|förstås|helt|fullt) sant\.$/.test(t)).filter(t => [...near(t)].some(u => /(?:inte|aldrig|knappast) sant\.$/.test(u)));
  check('a word a denial stands before is never taken out', softened, []);
}

// --- the search -----------------------------------------------------------------
const short = (text, max, more) => { const r = S.shorten(text, { max, names: NAMES, ...more }); return r && [r.text, r.fits]; };
check('what fits needs nothing', short('Det är sent.', 12), null);
check('the cheapest first: the "ju" goes, the name stays', short('Det är ju sent, Will.', 18), ['Det är sent, Will.', true]);
check('the name too where that is not enough', short('Det är ju sent, Will.', 12), ['Det är sent.', true]);
check('steps one after the other', short('Åh, jag tror att det är ganska sent, Will.', 21), ['Jag tror det är sent.', true]);
check('what cannot be made to fit comes as short as it gets, and says so', short('Det är ju sent, Will.', 5), ['Det är sent.', false]);
check('nothing to take out, nothing offered', short('Bilen står i garaget.', 10), null);
check('characters are counted, and what comes of it said', S.shorten('Det är ju sent.', { max: 12 }), { text: 'Det är sent.', chars: 12, fits: true, cost: 1 });
check('a sentence over two lines is one', short('Jag tror att han\när hemma just nu.', 26), ['Jag tror han är hemma nu.', true]);
check('two speakers keep a line each', short('-Var är du, Will?\n-Jag är ju här.', 29), ['-Var är du, Will?\n-Jag är här.', true]);
check('italics are no characters, and stay', short('<i>Det är ju sent.</i>', 12), ['<i>Det är sent.</i>', true]);
check('it can be asked for more than a length', short('Det är ju sent, Will.', 18, { ok: t => !/Will/.test(t) }), ['Det är ju sent.', true]);
check('and gives up in time', short('Åh, jag tror att det är ganska sent, Will.', 21, { limit: 3 })[1], false);

// --- what goes and what comes -----------------------------------------------------
const marks = (a, b) => S.compare(a, b).map(x => x.k + x.t);
check('struck through and underlined, word by word', marks('Det är ju\nsent just nu.', 'Det är sent nu.'), ['Det är', '-ju', 'sent', '-just', 'nu.']);
check('a word for another', marks('Har du hört någonting?', 'Har du hört något?'), ['Har du hört', '-någonting?', '+något?']);
{
  const wrong = [];
  for (const t of TEXTS) for (const u of near(t)) {
    const d = S.compare(t, u), side = k => d.filter(x => x.k !== k).map(x => x.t).join(' '), flat = x => x.split(/\s+/).join(' ');
    if (side('+') !== flat(t) || side('-') !== flat(u)) wrong.push(`${t} > ${u}`);
  }
  check('both texts can be read out of it', wrong, []);
}

console.log(`\n${checks - failures.length} of ${checks} checks passed`);
if (failures.length) {
  console.log('FAILED:\n  ' + failures.join('\n  '));
  process.exitCode = 1;
}
