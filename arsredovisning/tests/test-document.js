#!/usr/bin/env node
/* ==========================================================================
   ARSREDOVISNING.HTML, THE DOCUMENTS

   The iXBRL document the page writes, read back out of its text by a strict
   XML reader (dom.js) and by rules written again here: that everything a tag
   points at is there, that the amounts are the model's and add up both as a
   computer reads them and as they are printed, that the wordings the law and
   the taxonomy ask for are there to the letter. Then the page's own checker, on
   the right documents and on copies with one fault each; the reader of last
   year's report, from iXBRL, Word and PDF; and the Word and PDF copies, taken
   apart again.

       node arsredovisning/tests/test-document.js [--verbose]

   Exit status is 0 when every check passes. Whether the document is valid XBRL
   by its taxonomy is a question for a validator: README.md says how to ask one.
   ========================================================================== */
'use strict';

const zlib = require('zlib');

const { TAXONOMI: T, BYGG: B, NOTER: N, LASARE: L, MODELL: M, EXPORT: X, KONTROLL: K } = require('./load.js');
const { cp437, consultant, workshop, newcomer } = require('./books.js');
const { FIELDS, EVERYTHING: ALL, NEWCOMER, PEOPLE } = require('./fields.js');
const { parse } = require('./dom.js');
const { check, same, section, text, plain, done } = require('./check.js');

const IX = 'http://www.xbrl.org/2013/inlineXBRL';
const XBRLI = 'http://www.xbrl.org/2003/instance';
const bytes = (xhtml) => new TextEncoder().encode(xhtml);

/** A company's document: its books, what is filled in, who signs. */
function write(books, fields, { years, people = PEOPLE, own } = {}) {
  const k = M.rakna(B.parseSie(B.decodeSie(cp437(books.sie({ years }))).text), own);
  const m = M.modell(k, fields, people);
  return { k, m, xhtml: B.buildIxbrl(m) };
}

const TWO = [...PEOPLE, { tilltalsnamn: 'Alex Maria', efternamn: 'af Berg', roll: 'Verkställande direktör', datum: '2026-02-23' }];

const DOCUMENTS = {
  'the consultant\'s': write(consultant(), FIELDS, { years: 4 }),
  'the workshop\'s': write(workshop(), ALL, { people: TWO }),
  'the newcomer\'s': write(newcomer(), NEWCOMER),
  'a liquidator\'s, with no meeting held yet': write(consultant(), { ...FIELDS, 'bygg-avgivande': 'likvidator', 'bygg-intyg-arsstamma': '' }, { people: [{ ...PEOPLE[0], roll: 'Likvidator' }] }),
};
const [CONSULTANT, WORKED, NEW, WOUND] = Object.values(DOCUMENTS);

// ── Reading the document back ───────────────────────────────────────────────

const local = (name) => String(name || '').split(':').pop();

/** What stands before an element on the page: the minus of an amount is there. */
const before = (el) => {
  const all = el.parentElement.childNodes;
  const at = all.indexOf(el);
  return at && all[at - 1].nodeType === 3 ? all[at - 1].data : '';
};

/** The tagged facts, by rules of the test's own. */
function facts(xhtml) {
  const doc = parse(xhtml);
  return doc.getElementsByTagNameNS(IX, '*').filter((el) => /^non/.test(el.localName)).map((el) => {
    const words = el.textContent;
    const fact = { el, name: el.getAttribute('name'), local: local(el.getAttribute('name')), context: el.getAttribute('contextRef'), words, tuple: el.getAttribute('tupleRef') };
    if (el.localName !== 'nonFraction') return fact;
    const form = { numspacecomma: /^\d{1,3}(\u00a0\d{3})*(,\d+)?$/, numcomma: /^\d+(,\d+)?$/ }[local(el.getAttribute('format'))];
    return { ...fact, number: true, wellWritten: !!form && form.test(words), minus: /-$/.test(before(el)),
      printed: Number(words.replace(/\u00a0/g, '').replace(',', '.')) * (/-$/.test(before(el)) ? -1 : 1),
      value: Number(words.replace(/\u00a0/g, '').replace(',', '.')) * 10 ** Number(el.getAttribute('scale')) * (el.getAttribute('sign') === '-' ? -1 : 1) };
  });
}

/** The table under a heading: its rows as cells of text, and as printed amounts. */
function table(xhtml, heading, nth = 0) {
  const all = [...parse(xhtml).descendants()];
  const at = all.findIndex((el) => /^h[1-4]$/.test(el.localName) && (typeof heading === 'string' ? el.textContent === heading : heading.test(el.textContent)));
  if (at < 0) return null;
  const found = all.slice(at).filter((el) => el.localName === 'table')[nth];
  return found.getElementsByTagName('tr').map((tr) => ({ kind: tr.getAttribute('class') || '', cells: tr.children.map((td) => td.textContent.replace(/^\u00a0+/, '')) }));
}
const number = (cell) => (cell.trim() === '' ? 0 : Number(cell.replace(/\u00a0/g, '').replace(',', '.')));

/* ======================================================================
   1. As a computer reads it
   ====================================================================== */
section('as a computer reads it');

for (const [whose, { m, xhtml }] of Object.entries(DOCUMENTS)) {
  const doc = parse(xhtml);
  const all = facts(xhtml);
  const years = [m.rakenskapsar, m.foregaende, ...m.tidigareAr].filter(Boolean);
  same(`${whose}: a period and a balance sheet day for each year, and no other`,
    doc.getElementsByTagNameNS(XBRLI, 'context').map((c) => [c.getAttribute('id'), ...c.getElementsByTagNameNS(XBRLI, 'period')[0].children.map((d) => `${d.localName} ${d.textContent}`)]),
    years.flatMap((y, i) => [[`period${i}`, `startDate ${y.from}`, `endDate ${y.tom}`], [`balans${i}`, `instant ${y.tom}`]]));
  same(`${whose}: the company is the same in each, under the register's name`,
    [...new Set(doc.getElementsByTagNameNS(XBRLI, 'identifier').map((el) => `${el.getAttribute('scheme')} ${el.textContent}`))], [`http://www.bolagsverket.se ${B.orgnummer(m.orgnr)}`]);
  const ids = doc.querySelectorAll('[id]').map((el) => el.getAttribute('id'));
  const tuples = doc.getElementsByTagNameNS(IX, 'tuple').map((el) => el.getAttribute('tupleID'));
  const lost = all.filter((f) => !ids.includes(f.context) || (f.number && !ids.includes(f.el.getAttribute('unitRef'))) || (f.tuple && !tuples.includes(f.tuple)));
  check(`${whose}: what the ${all.length} tags point at is there, and nothing twice`, !lost.length && new Set([...ids, ...tuples]).size === ids.length + tuples.length, text(lost.map((f) => f.name)));
  check(`${whose}: every group of facts has some, in its order from one`, tuples.every((id) => {
    const order = all.filter((f) => f.tuple === id).map((f) => Number(f.el.getAttribute('order')));
    return order.length > 1 && order.every((n, i) => !i || n > order[i - 1]) && order[0] === 1;
  }), text(tuples));
  check(`${whose}: the amounts are written as their format says`, all.filter((f) => f.number).every((f) => f.wellWritten), text(all.filter((f) => f.number && !f.wellWritten).map((f) => [f.local, f.words])));

  const byPlace = new Map();
  for (const f of all.filter((g) => g.number && !g.tuple)) byPlace.set(`${f.local} ${f.context}`, [...(byPlace.get(`${f.local} ${f.context}`) || []), f]);
  const differing = [...byPlace].filter(([, list]) => list.some((f) => Math.abs(f.value - list[0].value) > (list.some((g) => g.el.getAttribute('scale') === '3') ? 500 : 0)));
  same(`${whose}: an amount given twice is the same twice`, differing.map(([place]) => place), []);
  const exact = new Map([...byPlace].map(([place, list]) => [place, (list.find((f) => f.el.getAttribute('scale') === '0') || list[0]).value]));
  let tried = 0;
  const wrong = [];
  for (const [sum, parts] of Object.entries(T.CALC)) {
    for (const [place, value] of exact) {
      const [name, context] = place.split(' ');
      const there = parts.filter(([part]) => exact.has(`${part} ${context}`));
      if (name !== sum || !there.length || (years.length > 2 && /[23]$/.test(context))) continue;
      tried += 1;
      const got = there.reduce((total, [part, weight]) => total + weight * exact.get(`${part} ${context}`), 0);
      if (got !== value) wrong.push([place, value, got]);
    }
  }
  check(`${whose}: each of the ${tried} sums is the sum of its parts, to the krona`, tried > 15 && !wrong.length, text(wrong));
  for (const [values, year] of [[m.is, 0], [m.isFg, 1], [m.bs, 0], [m.bsFg, 1]]) {
    for (const [name, value] of values) {
      const got = exact.get(`${name} ${B.META.get(name).t === 'instant' ? 'balans' : 'period'}${year}`);
      if (got !== value && (year === 0 || m.foregaende)) wrong.push([name, year, value, got]);
    }
  }
  same(`${whose}: and every amount of the statements is in it, as the books have it`, wrong, []);
  same(`${whose}: the checker has nothing to say against it`, K.granska(K.oppna(bytes(xhtml)), { orgnr: m.orgnr }).filter((s) => s.niva === 'error' || (s.niva === 'warn' && m.faststallelseintyg)).map((s) => s.rubrik), []);
  check(`${whose}: nothing in it is fetched or run`, !/<script|<img|<link[ >]|@import|url\(|\son\w+=/.test(xhtml.replace(/<link:schemaRef[^>]*>/g, '')), '');
}
{
  const all = facts(CONSULTANT.xhtml);
  const hidden = all.filter((f) => f.el.closest('*|hidden')).map((f) => [f.local, f.words]);
  same('what is said of the document itself is there, unseen', hidden, [['SprakHandlingUpprattadList', 'se-mem-base:SprakSvenskaMember'], ['LandForetagetsSateList', 'se-mem-base:LandSverigeMember'],
    ['RedovisningsvalutaHandlingList', 'se-mem-base:ValutaSvenskaKronorMember'], ['BeloppsformatList', 'se-mem-base:BeloppsformatNormalformMember'],
    ['FinansiellRapportList', 'se-mem-base:FinansiellRapportStyrelsenAvgerArsredovisningMember'], ['RakenskapsarForstaDag', '2025-07-01'], ['RakenskapsarSistaDag', '2026-06-30']]);
  same('a managing director or a liquidator gives it, where they do', [WORKED, WOUND].map((d) => facts(d.xhtml).find((f) => f.local === 'FinansiellRapportList').words),
    ['se-mem-base:FinansiellRapportStyrelsenVerkstallandeDirektorenAvgerArsredovisningMember', 'se-mem-base:FinansiellRapportLikvidatornAvgerArsredovisningMember']);
  check('the head is out of sight', parse(CONSULTANT.xhtml).getElementsByTagNameNS(IX, 'header')[0].parentElement.getAttribute('style') === 'display:none', '');
  same('the language is told as XHTML tells it', [parse(CONSULTANT.xhtml).documentElement.getAttribute('xml:lang'), parse(CONSULTANT.xhtml).documentElement.hasAttribute('lang')], ['sv', false]);
  const get = (name, context) => all.filter((f) => f.local === name && f.context === context).map((f) => [f.words, f.value, f.el.getAttribute('decimals')]);
  same('the overview is in thousands and says so, the solidity a ratio printed as per cent', [plain(text(get('Nettoomsattning', 'period0'))), get('Nettoomsattning', 'period3').map(([w, v]) => [w, v]), all.filter((f) => f.local === 'Soliditet').map((f) => [f.words, Math.round(f.value * 1e6) / 1e6, f.el.getAttribute('unitRef')])],
    ['[["2 215",2215000,"-3"],["2 214 601",2214601,"INF"]]', [['812', 812000]], [['91,5', 0.915, 'procent'], ['95,9', 0.959, 'procent'], ['92,5', 0.925, 'procent'], ['89,2', 0.892, 'procent']]]);
  same('half an employee is not one', facts(WORKED.xhtml).filter((f) => f.local === 'MedelantaletAnstallda').map((f) => [f.words, f.value, f.context]), [['3,5', 3.5, 'period0'], ['2', 2, 'period1']]);
}

/* ======================================================================
   2. As it is printed
   ====================================================================== */
section('as it is printed');

for (const [whose, { m, xhtml }] of Object.entries(DOCUMENTS)) {
  /* Read down the page with the signs that are printed, the rows that are no
     sums make the result, and each side of the balance sheet its total. */
  const rows = table(xhtml, 'Resultaträkning').filter((r) => /lvl/.test(r.kind));
  const columns = m.foregaende ? [2, 3] : [2];
  const loose = (list, column) => list.filter((r) => !/delsumma/.test(r.kind)).reduce((sum, r) => sum + number(r.cells[column]), 0);
  same(`${whose}: read down the page the income statement comes to the result`, columns.map((c) => loose(rows, c)), columns.map((c) => number(rows.find((r) => r.cells[0] === 'Årets resultat').cells[c])));
  const sheet = table(xhtml, 'Balansräkning').filter((r) => /lvl/.test(r.kind));
  const middle = sheet.findIndex((r) => r.cells[0] === 'SUMMA TILLGÅNGAR');
  same(`${whose}: and each side of the balance sheet to its total`, columns.flatMap((c) => [loose(sheet.slice(0, middle), c), loose(sheet.slice(middle + 1), c)]),
    columns.flatMap((c) => [number(sheet[middle].cells[c]), number(sheet[middle].cells[c])]));
  const equity = table(xhtml, 'Förändring av eget kapital');
  const [body, end] = [equity.slice(1, -1), equity[equity.length - 1]];
  same(`${whose}: the change in equity, column by column and row by row`, [end.cells.slice(1).map((_, i) => body.reduce((sum, r) => sum + number(r.cells[i + 1]), 0)), equity.slice(1).filter((r) => r.cells.slice(1, -1).reduce((sum, c) => sum + number(c), 0) !== number(r.cells[r.cells.length - 1]))],
    [end.cells.slice(1).map(number), []]);
  const uneven = [];
  let notes = 0;
  for (const h of parse(xhtml).getElementsByTagName('h3').map((el) => el.textContent)) {
    const post = m.noter.anlaggningar.find((n) => h.endsWith(` ${n.rubrik}`));
    if (!post || !/^Not \d/.test(h)) continue;
    notes += 1;
    const lines = table(xhtml, h).slice(1);
    let run = 0;
    let closing = 0;
    for (const { cells: [label, amount], kind } of lines.slice(0, -1)) {
      if (/delsumma/.test(kind)) { if (number(amount) !== run) uneven.push([h, label, amount, run]); closing += run; run = 0; } else run += number(amount);
    }
    if (number(lines[lines.length - 1].cells[1]) !== closing) uneven.push([h, 'the value', closing]);
  }
  check(`${whose}: the ${notes} notes on fixed assets, from the opening amount to the value`, notes === m.noter.anlaggningar.length && !uneven.length, text(uneven));
}
{
  const income = table(WORKED.xhtml, 'Resultaträkning').map((r) => r.cells.map(plain));
  const line = (label) => income.find((cells) => cells[0] === label);
  same('costs are printed with a minus and income without, and the note that says more is named', [line('Handelsvaror')[2], line('Nettoomsättning')[2], line('Personalkostnader')[1], line('Övriga rörelsekostnader')[1]], ['-3 855 000', '7 500 000', '2', '3']);
  same('the headings of the notes, numbered', parse(WORKED.xhtml).getElementsByTagName('h3').map((el) => el.textContent).filter((h) => /^Not /.test(h)), [
    'Not 1 Redovisningsprinciper', 'Not 2 Medelantalet anställda', 'Not 3 Exceptionella intäkter och kostnader', 'Not 4 Hyresrätter och liknande rättigheter', 'Not 5 Byggnader och mark',
    'Not 6 Maskiner och andra tekniska anläggningar', 'Not 7 Inventarier, verktyg och installationer', 'Not 8 Pågående nyanläggningar och förskott avseende materiella anläggningstillgångar',
    'Not 9 Andra långfristiga värdepappersinnehav', 'Not 10 Andra långfristiga fordringar', 'Not 11 Långfristiga skulder', 'Not 12 Skulder som avser flera poster', 'Not 13 Ställda säkerheter',
    'Not 14 Eventualförpliktelser', 'Not 15 Lån, säkerheter och åtaganden till förmån för ledande befattningshavare', 'Not 16 Uppgift om moderföretag', 'Not 17 Väsentliga händelser efter räkenskapsårets slut', 'Not 18 Övriga upplysningar']);
  const numbers = table(WORKED.xhtml, 'Balansräkning').filter((r) => r.cells[1] && r.cells.length > 2 && /^\d/.test(r.cells[1])).map((r) => [r.cells[0], r.cells[1]]);
  const named = new Map(parse(WORKED.xhtml).getElementsByTagName('h3').map((el) => /^Not (\d+) (.*)$/.exec(el.textContent)).filter(Boolean).map(([, nr, name]) => [nr, name]));
  check('and the rows of the balance sheet point at the notes of their own name', numbers.length > 6 && numbers.every(([row, nr]) => nr.split(', ').some((n) => named.get(n) === row || /Långfristiga skulder|flera poster/.test(named.get(n)))), text(numbers));
  const words = (d) => plain(parse(d.xhtml).getElementsByTagName('body')[0].textContent.replace(/\s+/g, ' '));
  const says = (d, ...all) => all.filter((sentence) => !words(d).includes(sentence));
  same('the consultant\'s sentences', says(CONSULTANT, 'Styrelsen för Exempelkonsult i Uppsala AB avger följande årsredovisning för räkenskapsåret 2025-07-01 – 2026-06-30.', 'Företaget har sitt säte i Uppsala.',
    'Styrelsen föreslår att till förfogande stående vinstmedel:', 'disponeras så att till aktieägare utdelas (200 kronor per aktie)200 000', 'i ny räkning överföres1 148 054', 'Utdelningen är försvarlig.', 'Uppsala den 2026-10-05', 'Kim Ek', 'Styrelseledamot'), []);
  same('the workshop\'s', says(WORKED, 'Styrelsen och verkställande direktören för', '(66,67 kronor per aktie)', 'Årsredovisningens innehåll bestämdes den 2026-02-18.', 'Uppsala den 2026-02-20', 'Alex Maria af Berg Verkställande direktör 2026-02-23', 'Kim Ek Styrelseledamot 2026-02-20',
    'Företagets intäkter från uppdrag till fast pris redovisas enligt huvudregeln.', 'Skulder till kreditinstitut: Långfristiga skulder', 'Skulder till kreditinstitut: Kortfristiga skulder', 'Summa ställda säkerheter2 500 000', 'Taxeringsvärde 3 000 000 kr.', 'Byggnader och mark25–50', 'Ingen utdelning lämnas.'), []);
  same('the newcomer\'s: a loss is dealt with, not paid out', [says(NEW, 'Styrelsen föreslår att den ansamlade förlusten:', 'behandlas så att i ny räkning överföres'), /utdelas|vinstmedel/.test(words(NEW))], [[], false]);
  same('the liquidator\'s: one who gives and proposes it, and no certificate', [says(WOUND, 'Likvidatorn för Exempelkonsult i Uppsala AB avger', 'Likvidatorn föreslår att till förfogande stående vinstmedel:'), /Fastställelseintyg/.test(words(WOUND))], [[], false]);

  /* The wordings are those the taxonomy's schema lists (se-bol-base), and any
     other makes the document invalid. They are written out here as well, so that
     a list wrong in the page's data is seen. */
  const certificate = (d) => facts(d.xhtml).filter((f) => /^se-bol-base:/.test(f.name) || f.local in T.INTYG).map((f) => [f.local, f.words.replace(/\s+/g, ' ')]);
  same('the certificate, word for word', certificate(CONSULTANT), [
    ['FaststallelseResultatBalansrakning', 'Jag intygar att resultaträkningen och balansräkningen har fastställts på årsstämma'], ['Arsstamma', '2026-10-28'],
    ['ArsstammaResultatDispositionGodkannaStyrelsensForslag', 'Årsstämman beslöt att godkänna styrelsens förslag till vinstdisposition.'],
    ['IntygandeOriginalInnehall', 'Jag intygar att innehållet i dessa elektroniska handlingar överensstämmer med originalen och att originalen undertecknats av samtliga personer som enligt lag ska underteckna dessa.'],
    ['UnderskriftFaststallelseintygElektroniskt', 'Elektroniskt underskriven av'], ['UnderskriftFaststallelseintygForetradareTilltalsnamn', 'Kim'], ['UnderskriftFaststallelseintygForetradareEfternamn', 'Ek'],
    ['UnderskriftFaststallelseintygForetradareForetradarroll', 'Styrelseledamot'], ['UnderskriftFastallelseintygDatum', '2026-10-28']]);
  same('a loss has its own sentence, and so has a proposal not approved', [certificate(NEW).find(([name]) => /Godkanna/.test(name))[1], certificate(WORKED).filter(([name]) => /Disposition/.test(name)).map(([, w]) => w)],
    ['Årsstämman beslöt att godkänna styrelsens förslag till behandling av ansamlad förlust.', ['Årsstämman beslöt att inte godkänna styrelsens förslag till vinstdisposition.', 'Ingen utdelning lämnas.']]);
  same('each who signs is a group of four, the day and the role with the name', facts(WORKED.xhtml).filter((f) => /^underskrift/.test(f.tuple || '')).map((f) => [f.tuple, f.local, f.words]), [
    ['underskrift1', 'UnderskriftHandlingTilltalsnamn', 'Kim'], ['underskrift1', 'UnderskriftHandlingEfternamn', 'Ek'], ['underskrift1', 'UnderskriftHandlingRoll', 'Styrelseledamot'], ['underskrift1', 'UndertecknandeDatum', '2026-02-20'],
    ['underskrift2', 'UnderskriftHandlingTilltalsnamn', 'Alex Maria'], ['underskrift2', 'UnderskriftHandlingEfternamn', 'af Berg'], ['underskrift2', 'UnderskriftHandlingRoll', 'Verkställande direktör'], ['underskrift2', 'UndertecknandeDatum', '2026-02-23']]);
}
{
  const typed = 'Vi säljer "skor" & <hattar>.\nOch\u0001 mer:\u0000 \ud83d\udc52 \ud83d 5 < 6';
  const { xhtml } = write(consultant(), { ...FIELDS, 'bygg-verksamhet': typed, 'bygg-foretagsnamn': 'A & B <AB>' });
  same('what is typed stands as it was typed, but for what XML cannot hold', [facts(xhtml).find((f) => f.local === 'AllmantVerksamheten').words, parse(xhtml).getElementsByTagName('title')[0].textContent],
    ['Vi säljer "skor" & <hattar>.\nOch mer: \ud83d\udc52  5 < 6', '559999-9983 A & B <AB> - Årsredovisning']);
  same('and its lines are lines', facts(xhtml).find((f) => f.local === 'AllmantVerksamheten').el.getElementsByTagName('br').length, 1);
}
{
  /* An amount below nought is a plus in the tag's own direction with a sign on
     it, and what is seen is the other way about for a cost. */
  const seen = (html) => { const el = parse(`<a xmlns:ix="${IX}">${html}</a>`).documentElement; return [el.textContent, el.children[0].getAttribute('sign')]; };
  same('signs: income, income below nought, a cost, a cost that is one the wrong way, nought', [B.fact('Nettoomsattning', 0, 5), B.fact('Nettoomsattning', 0, -5), B.fact('Personalkostnader', 0, 5), B.fact('Personalkostnader', 0, -5), B.fact('Personalkostnader', 0, 0)].map(seen),
    [['5', null], ['-5', '-'], ['-5', null], ['5', '-'], ['0', null]]);
  same('a dividend is a plus that is printed with a minus', seen(B.fact('ForandringEgetKapitalBalanseratResultatUtdelning', 0, 7, { visaTecken: -1 })), ['-7', null]);
  same('less than half a thousand is nought with no sign', seen(B.fact('ResultatEfterFinansiellaPoster', 0, -0.4, { scale: 3, decimals: '-3' })), ['0', null]);
}

/* ======================================================================
   3. The checker, on documents with one fault each
   ====================================================================== */
section('the checker');

/** What the checker says of a document that is an error or a warning, by its headings. */
const remarks = (data, opts) => K.granska(K.oppna(typeof data === 'string' ? bytes(data) : data), { orgnr: '559999-9983', ...opts }).filter((s) => s.niva === 'error' || s.niva === 'warn');
const heads = (list) => list.map((s) => `${s.niva === 'error' ? '!' : '?'} ${plain(s.rubrik)}`);
const WHOLE = CONSULTANT.xhtml;
/** A copy with the first (or the nth) place of a text changed; the text has to be there. */
function changed(from, to, nth = 0) {
  let at = -1;
  for (let i = 0; i <= nth; i++) { at = WHOLE.indexOf(from, at + 1); if (at < 0) throw new Error(`no ${nth} of ${from}`); }
  return WHOLE.slice(0, at) + to + WHOLE.slice(at + from.length);
}
/** The whole element of a fact, the nth of its name and context. */
function tag(name, context, nth = 0) {
  const all = [...WHOLE.matchAll(new RegExp(`<ix:non(Fraction|Numeric) contextRef="${context}" name="[\\w-]+:${name}"[^>]*>[^<]*</ix:non\\1>`, 'g'))];
  if (!all[nth]) throw new Error(`no ${nth} of ${name} in ${context}`);
  return all[nth][0];
}
const amount = (name, context, value, nth) => { const el = tag(name, context, nth); return changed(el, el.replace(/>[^<]*</, `>${value}<`), 0); };
const attribute = (name, context, from, to, nth) => { const el = tag(name, context, nth); if (!el.includes(from)) throw new Error(`no ${from} in ${el}`); return changed(el, el.replace(from, to), 0); };

same('the right document: nothing but what is good, and that it has no auditor\'s report', K.granska(K.oppna(bytes(WHOLE)), { orgnr: '559999-9983' }).filter((s) => s.niva !== 'ok').map((s) => [s.niva, s.rubrik]), [['info', 'Filen har ingen revisionsberättelse']]);
check('and each thing it looked at is named, with a tick', K.granska(K.oppna(bytes(WHOLE)), {}).filter((s) => s.niva === 'ok').length === 20, String(K.granska(K.oppna(bytes(WHOLE)), {}).filter((s) => s.niva === 'ok').length));

same('which numbers are percentages goes by what their unit measures, whatever it is called', [WHOLE, WHOLE.replaceAll('"procent"', '"u2"').replaceAll('"SEK"', '"procent"')]
  .map((x) => K.oppna(bytes(x)).fakta.filter((f) => f.procent).map((f) => [f.namn, L.iProcent(f)])), Array(2).fill([['Soliditet', '91,5'], ['Soliditet', '95,9'], ['Soliditet', '92,5'], ['Soliditet', '89,2']]));

const latin = Uint8Array.from([...WHOLE.replace('UTF-8', 'ISO-8859-1')].map((c) => c.codePointAt(0) & 0xff));
for (const [what, data, want, opts] of [
  // the file
  ['bytes that are not UTF-8', latin, ['! Filen är inte sparad som UTF-8']],
  ['a file that says it is another encoding', changed('encoding="UTF-8"', 'encoding="ISO-8859-1"'), ['! Filen säger att den är ISO-8859-1, men är sparad som UTF-8']],
  ['an unseen mark before the first character', '\uFEFF' + WHOLE, ['? Filen börjar med ett osynligt tecken, en BOM']],
  ['a tag not closed', changed('</table>', ''), ['! Filen är trasig: den är inte giltig XHTML']],
  ['no tags at all', '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>x</title></head><body><p>Hej</p></body></html>', ['! Filen har inga taggar']],
  ['the tags of an older Inline XBRL', WHOLE.replace('http://www.xbrl.org/2013/inlineXBRL', 'http://www.xbrl.org/2008/inlineXBRL'), ['? Taggarna är Inline XBRL 1.0']],
  ['no taxonomy named', WHOLE.replace(/<link:schemaRef[^>]*>/g, ''), ['! Filen säger inte vilken taxonomi den följer']],
  ['a taxonomy on somebody\'s disk', WHOLE.replace(/xlink:href="[^"]*"/, 'xlink:href="C:\\taxonomi\\k2.xsd"'), ['! Taxonomin pekas ut som en fil på en dator']],
  ['a head that is seen', changed('<div style="display:none">', '<div>'), ['? Uppgifter som ska vara dolda syns på sidan']],
  ['a head hidden by a class of the style sheet', changed('<div style="display:none">', '<div class="dold">').replace('</style>', '.dold { color: red; display : none }</style>'), []],
  ['the currency left out', changed(tag('RedovisningsvalutaHandlingList', 'period0'), ''), ['? Handlingen säger inte allt om sig själv: valutan saknas']],
  ['a script', changed('</body>', '<script>1</script></body>'), ['! Handlingen innehåller sådant som kör eller tar emot något']],
  ['a script in an attribute', changed('<body>', '<body onload="1">'), ['! Handlingen innehåller skript']],
  ['a link that is a script', changed('</body>', '<p><a href=" java&#10;script:alert(1)">a</a></p></body>'), ['! Handlingen innehåller skript']],
  ['a picture from elsewhere', changed('</body>', '<p><img src="https://example.org/a.png" alt=""/></p></body>'), ['! Handlingen hämtar något utifrån']],
  ['a picture from elsewhere in an element\'s own style', changed('<body>', '<body style="background: url(https://example.org/a.png)">'), ['! Handlingen hämtar något utifrån']],
  ['a picture in the file, and a link in the text', changed('</body>', '<p><img src="data:image/png;base64,AA==" alt=""/><a href="https://example.org">a</a></p></body>'), []],
  ['a style sheet from elsewhere', changed('</style>', '@import url("https://example.org/a.css");</style>'), ['! Handlingen hämtar något utifrån']],
  // the company and the year
  ['the number of another company in the field', WHOLE, ['! Organisationsnumret i fältet matchar inte filen'], { orgnr: '559999-9991' }],
  ['a wrong check digit all through', WHOLE.replaceAll('559999-9983', '559999-9984'), ['! Organisationsnumret stämmer inte'], { orgnr: '' }],
  ['a number without its hyphen', WHOLE.replaceAll('559999-9983', '5599999983'), ['! Organisationsnumret är fel skrivet']],
  ['one period about another company', changed('>559999-9983</xbrli:identifier>', '>559999-9991</xbrli:identifier>', 3), ['! Filen pekar ut mer än ett företag']],
  ['the number under another register', changed('scheme="http://www.bolagsverket.se"', 'scheme="http://www.scb.se"'), ['! Organisationsnumret är utpekat på fel sätt']],
  ['another number in the text than in the tags', amount('Organisationsnummer', 'period0', '559999-9991'), ['! Organisationsnumret i texten är ett annat än det i taggarna']],
  ['a year of nineteen months', WHOLE.replaceAll('2025-07-01', '2024-12-01').replaceAll('2025-06-30', '2024-11-30'), ['! Räkenskapsåret är längre än 18 månader']],
  ['a year the amounts do not belong to', amount('RakenskapsarForstaDag', 'period0', '2025-08-01'), ['! Beloppen hör till ett annat år än det filen säger', '? Jämförelseåret slutar inte dagen före räkenskapsårets början']],
  ['a year that ends before it begins', amount('RakenskapsarForstaDag', 'period0', '2026-07-01'), ['! Räkenskapsårets datum är fel']],
  // the tags
  ['a minus inside the tag', attribute('Personalkostnader', 'period0', '>', '>-'), ['! Minustecknet står inuti taggen på 1 belopp', '! Summa rörelsekostnader är inte summan av sina delar']],
  ['an amount that is no number', amount('Personalkostnader', 'period0', 'okänt'), ['! 1 belopp går inte att läsa som tal', '! Summa rörelsekostnader är inte summan av sina delar']],
  ['an amount with spaces and no format', attribute('Personalkostnader', 'period0', ' format="ixt:numspacecomma"', ''), ['! 1 belopp är skrivet med mellanslag eller komma utan att taggen säger det']],
  ['a period that is not there', attribute('Personalkostnader', 'period0', 'period0', 'period9'), ['! 1 uppgift hör till en period som inte finns i filen', '! Summa rörelsekostnader är inte summan av sina delar']],
  ['a unit that is not there', attribute('Personalkostnader', 'period0', 'unitRef="SEK"', 'unitRef="EUR"'), ['! 1 belopp saknar enhet']],
  ['no word of how exact it is', attribute('Personalkostnader', 'period0', ' decimals="INF"', ''), ['! 1 belopp säger inte hur noggrant det är']],
  ['an id used twice', changed('<xbrli:unit id="procent">', '<xbrli:unit id="SEK">'), ['! 4 belopp saknar enhet', '! Samma id används mer än en gång']],
  ['a year one day more than eighteen months', WHOLE.replaceAll('2025-07-01', '2024-12-30').replaceAll('2025-06-30', '2024-12-29'), ['! Räkenskapsåret är längre än 18 månader']],
  ['one of eighteen months to the day', WHOLE.replaceAll('2025-07-01', '2025-01-01').replaceAll('2025-06-30', '2024-12-31'), []],
  ['a period that ends before it begins', WHOLE.replace('<xbrli:startDate>2022-07-01<', '<xbrli:startDate>2023-07-01<'), ['! 1 period i filen slutar innan den börjar']],
  ['years in the overview that overlap', WHOLE.replace('<xbrli:endDate>2023-06-30<', '<xbrli:endDate>2023-12-31<'), ['? Åren i flerårsöversikten går in i varandra']],
  ['less than nought employees', attribute('MedelantaletAnstallda', 'period0', ' decimals=', ' sign="-" decimals='), ['! Medelantalet anställda är mindre än noll']],
  // the amounts
  ['a cost a hundred kronor off', attribute('Personalkostnader', 'period0', '>', '>9'), ['! Summa rörelsekostnader är inte summan av sina delar']],
  ['a total that differs from the other side', amount('Tillgangar', 'balans0', '1\u00a0527\u00a0688'), ['! Summa tillgångar är inte summan av sina delar', '! Balansräkningen går inte ihop']],
  ['a result that differs between the statements', amount('AretsResultat', 'period0', '599\u00a0121'), ['! Årets resultat är inte summan av sina delar', '! Årets resultat är olika i de två räkningarna']],
  ['an overview that says another turnover', amount('Nettoomsattning', 'period0', '2\u00a0216'), ['! Nettoomsättning har olika värden på olika ställen']],
  ['a proposal that leaves something out', amount('ForslagDisposition', 'balans0', '1\u00a0348\u00a0000'), ['! Förslaget till disposition är inte hela beloppet', '! Förslaget till disposition är inte summan av sina delar']],
  ['a proposal that carries forward too little', amount('ForslagDispositionBalanserasINyRakning', 'balans0', '1\u00a0148\u00a0000'), ['! Förslaget till disposition är inte summan av sina delar']],
  // who signed, and the certificate
  ['nobody\'s name', WHOLE.replace(/<ix:nonNumeric[^>]*UnderskriftHandling[^>]*>[^<]*<\/ix:nonNumeric>/g, ''), ['? Inga underskrifter är taggade']],
  ['no date', changed(tag('UndertecknandeArsredovisningDatum', 'period0'), ''), ['? Årsredovisningens datum är inte taggat']],
  ['a date before the year has ended', amount('UndertecknandeArsredovisningDatum', 'period0', '2026-06-30'), ['! Årsredovisningen är daterad före räkenskapsårets slut']],
  ['one signing with no first name', changed(tag('UnderskriftHandlingTilltalsnamn', 'period0'), ''), ['? Någon som skriver under saknar tilltalsnamn eller roll']],
  ['one signing with an empty role', amount('UnderskriftHandlingRoll', 'period0', ' '), ['? Någon som skriver under saknar tilltalsnamn eller roll']],
  ['one signing with a title instead', changed(tag('UnderskriftHandlingRoll', 'period0'), tag('UnderskriftHandlingRoll', 'period0').replace('HandlingRoll', 'HandlingTitel')), []],
  ['a certificate without the first name of who signs it', changed(tag('UnderskriftFaststallelseintygForetradareTilltalsnamn', 'period0'), ''), ['? Fastställelseintyget säger inte allt om den som skriver under: tilltalsnamn saknas']],
  ['somebody signing before it was written', amount('UndertecknandeDatum', 'period0', '2026-10-04'), ['? Någon har skrivit under innan årsredovisningen var klar']],
  ['a word changed in the certificate', changed('har fastställts på årsstämma', 'fastställdes på årsstämma'), ['! Fel lydelse i fastställelseintyget: räkningarna är fastställda']],
  ['a meeting before the year has ended', amount('Arsstamma', 'balans0', '2026-06-30'), ['! Årsstämman är daterad före räkenskapsårets slut', '! Årsredovisningen är daterad efter årsstämman']],
  ['a certificate before the meeting', amount('UnderskriftFastallelseintygDatum', 'balans0', '2026-10-27'), ['! Fastställelseintyget är daterat före årsstämman']],
  ['half a certificate', changed(tag('IntygandeOriginalInnehall', 'balans0'), ''), ['! Fastställelseintyget är inte helt: intyget om att innehållet är originalets saknas']],
  ['no certificate yet', WOUND.xhtml, ['? Fastställelseintyget saknas']],
  ['an auditor\'s report asked for that is not there', WHOLE, ['! Filen har ingen revisionsberättelse'], { typ: 'revisionsberattelse' }],
  // of other programs
  ['another taxonomy besides', changed('</ix:references>', '<link:schemaRef xlink:type="simple" xlink:href="https://example.org/egen.xsd"/></ix:references>'), ['? Filen följer också en taxonomi som inte finns på taxonomier.se']],
  ['a company with no name', WHOLE.replace(/(<ix:nonNumeric[^>]*name="[\w-]+:)ForetagetsNamn"/g, '$1Annat"'), ['! Företagets namn är inte taggat']],
  ['a balance sheet of the day before the year\'s last', WHOLE.replaceAll('<xbrli:instant>2026-06-30<', '<xbrli:instant>2026-06-29<'), ['! Balansräkningen är inte daterad till årets sista dag']],
  ['a movement in equity that is not what it changed by', amount('ForandringEgetKapitalBalanseratResultatBalanserasNyRakning', 'period0', '475\u00a0000'), ['? Förändringen av balanserat resultat går inte ihop']],
  ['a proposal that draws on a fund, which programs write with either sign', amount('ForslagDispositionBalanserasINyRakning', 'balans0', '1\u00a0153\u00a0055').replace('</body>', `<p>${tag('ForslagDispositionBalanserasINyRakning', 'balans0').replace('ForslagDispositionBalanserasINyRakning', 'ForslagDispositionIanspraktagandeReservfond').replace(/>[^<]*</, '>5\u00a0000<')}</p></body>`), []],
  ['a cost three hundred kronor off, with the overview\'s thousands last in the file', amount('Personalkostnader', 'period0', plain(tag('Personalkostnader', 'period0')).match(/>([^<]*)</)[1].replace(/^(\d+) (\d{3}) (\d{3})$/, (all, m, t, k) => `${m}\u00a0${t}\u00a0${String(Number(k) + 300).padStart(3, '0').slice(-3)}`))
    .replace('</body>', `<p>${tag('Personalkostnader', 'period0').replace('decimals="INF"', 'decimals="-3"').replace('scale="0"', 'scale="3"').replace(/>[^<]*</, `>${'\u00a0'}<`).replace(/>\u00a0</, '>1\u00a0170<')}</p></body>`), ['! Summa rörelsekostnader är inte summan av sina delar']],
  ['the auditor\'s report in the file when it was to come by itself', changed('</body>', `<p>${tag('UndertecknandeArsredovisningOrt', 'period0').replace('UndertecknandeArsredovisningOrt', 'RevisionsberattelseText')}</p></body>`), ['? Revisionsberättelsen finns redan i filen'], { typ: 'arsredovisning_kompletteras' }],
]) {
  let got;
  try { got = heads(remarks(data, opts)); } catch (error) { got = [`threw ${error.message}`]; }
  same(what, got, want);
}

{
  const good = (data) => K.granska(K.oppna(bytes(data)), {}).filter((s) => s.niva === 'ok').map((s) => s.rubrik.replace(/\d+/g, '#'));
  const whole = good(WHOLE);
  const without = (data) => { const now = good(data); return whole.filter((s) => !now.includes(s)); };
  same('what is told of is not also said to be in order: a certificate half signed, and a link that is a script', [without(changed(tag('UnderskriftFaststallelseintygForetradareForetradarroll', 'period0'), '')), without(changed('</body>', '<p><a href="vbscript:x">a</a></p></body>'))],
    [['Fastställelseintyget är helt och har rätt lydelse'], ['Handlingen klarar sig själv']]);
  const auditor = `<p><ix:tuple name="se-gen-base:UnderskriftRevisorspateckningRevisorTuple" tupleID="r1"/>${tag('UnderskriftHandlingEfternamn', 'period0').replace(/tupleRef="[^"]*"/, 'tupleRef="r1"')}</p>`;
  same('an auditor who signs in the same file is not asked for a role', heads(remarks(changed('</body>', `${auditor}</body>`))), []);
}
{
  const read = (attributes, words = '') => { const el = parse(`<a ${attributes}>${words}</a>`).documentElement; return [K.belopp(el), K.osakerhet(el)]; };
  same('an amount by its format, its scale and its sign', [read('format="ixt:numdash"', '\u2013'), read('format="ixt:fixed-zero"', 'inga'), read('format="ixt:num-comma-decimal"', '1.234,5'), read('format="ixt4:num-dot-decimal"', '1,234.5'), read('format="ixt:numspacecomma"', '1\u00a0234,5'),
    read('', '1.234,5'), read('', '1,234.5'), read('scale="3" sign="-"', '7'), read('', 'sju')].map(([v]) => (Number.isNaN(v) ? 'none' : v)), [0, 0, 1234.5, 1234.5, 1234.5, 1234.5, 1234.5, -7000, 'none']);
  same('and how far off it may be: not at all in kronor, five hundred in thousands, whether the tag says so or its scale does', [read('decimals="INF" scale="0"', '7'), read('decimals="0"', '7'), read('decimals="-3" scale="3"', '7'), read('decimals="INF" scale="3"', '7'), read('scale="3"', '7'), read('decimals="4" scale="-2"', '7')].map(([, u]) => u), [0, 0.5, 500, 500, 500, 0.00005]);
  const { fakta } = K.oppna(bytes(WHOLE));
  const inHead = parse(WHOLE).getElementsByTagNameNS(IX, 'hidden')[0].getElementsByTagNameNS(IX, '*').filter((el) => /^non/.test(el.localName)).length;
  same('the facts of the head are said to be hidden, and no others', [fakta.filter((f) => f.dold).length, fakta.slice(0, inHead).every((f) => f.dold)], [inHead, true]);
  const empty = K.oppna(bytes(changed(tag('Personalkostnader', 'period1'), tag('Personalkostnader', 'period1').replace(/ format="[^"]*"/, ' xsi:nil="true"').replace(/>[^<]*</, '><')).replace('<html ', '<html xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ')));
  same('a figure said to be none is no number that cannot be read', K.granska(empty, {}).filter((f) => /går inte att läsa|hur noggrant/.test(f.rubrik)).length, 0);
}

/* ======================================================================
   4. The copies: the document as blocks, as Word and as PDF
   ====================================================================== */

/* The same documents with the texts a real one has, which are longer. */
const REAL = {
  'bygg-verksamhet': 'Bolaget bedriver konsultverksamhet inom teknik & miljö, och utbildning i grupper med <15 deltagare. Uppdragen utförs i Uppsala och Stockholm, åt kommuner, regioner och mindre företag.',
  'bygg-principer': 'Årsredovisningen är upprättad i enlighet med årsredovisningslagen (1995:1554) och Bokföringsnämndens allmänna råd (BFNAR 2016:10) om årsredovisning i mindre företag. Principerna är oförändrade jämfört med föregående år.',
  'bygg-nyckeltal': 'Soliditet: justerat eget kapital i procent av balansomslutningen.',
  'bygg-yttrande': 'Styrelsen anser att förslaget är förenligt med försiktighetsregeln i 17 kap. 3 § aktiebolagslagen. Utdelningen är försvarlig med hänsyn till bolagets ställning.',
};
const FULL = { consultant: write(consultant(), { ...FIELDS, ...REAL }, { years: 4 }), workshop: write(workshop(), { ...ALL, ...REAL }, { people: TWO }) };
const bare = (s) => String(s).replace(/[\s\u00a0]+/g, '');
/** All the text of a list of blocks, in order. */
const blockText = (blocks) => blocks.map((b) => (b.type === 'table' ? b.head.concat(b.rows).flatMap((r) => r.celler.map((c) => c.text)).join(' ')
  : b.rader ? b.rader.map((r) => r.text).join(' ') : [b.punkt, b.runin, b.text].filter(Boolean).join(' '))).join(' ');

section('the document as blocks');
for (const [whose, { xhtml }] of Object.entries(FULL)) {
  const got = X.blocksFromIxbrl(xhtml);
  const body = parse(xhtml).getElementsByTagName('body')[0];
  const hidden = body.children[0].textContent;
  same(`the ${whose}'s: every word that is seen, in its order, and none that is not`, bare(blockText(got.blocks)), bare(body.textContent.slice(body.textContent.indexOf(hidden) + hidden.length)));
  same(`the ${whose}'s: its title, name and number`, [got.title, got.namn, got.orgnr], [`${xhtml.match(/<title>(\d{6}-\d{4})/)[1]} Exempelkonsult i Uppsala AB - Årsredovisning`, 'Exempelkonsult i Uppsala AB', xhtml.match(/<title>(\d{6}-\d{4})/)[1]]);
}
{
  const page = (inner) => X.blocksFromIxbrl(`<html xmlns="http://www.w3.org/1999/xhtml" xmlns:ix="${IX}"><head><title>T</title><style>p { x: y }</style></head><body>${inner}</body></html>`).blocks;
  same('text however deep it lies, and loose text, as another program may have it', page('<div><div><section><p>A</p></section><ix:continuation id="a"><p>B</p></ix:continuation></div>lös <b>text</b></div><div style="display: none">gömd</div>').map((b) => [b.type, b.text]), [['para', 'A'], ['para', 'B'], ['para', 'lös text']]);
  same('two paragraphs in a tag stay two, and what is hidden by its attribute is left out', page('<ix:nonNumeric name="a:b" contextRef="c"><p>A</p><p>B</p></ix:nonNumeric><p hidden="hidden">gömd</p>').map((b) => [b.type, b.text]), [['para', 'A'], ['para', 'B']]);
  same('lists and page breaks', page('<ul><li>a</li><li>b</li></ul><ol><li>c</li></ol><div style="page-break-before: always"><h2>D</h2></div>').map((b) => [b.type, b.punkt || '', b.text || '']), [['para', '•', 'a'], ['para', '•', 'b'], ['para', '1.', 'c'], ['sida', '', ''], ['heading', '', 'D']]);
  const [block] = page('<table><tr><th colspan="2">R</th></tr><tr><td>a</td><td style="text-align: right">1</td></tr><tr class="summa"><td>s</td><td>2\u00a0000</td></tr><tr><td>i<table><tr><td>j</td></tr></table></td><td>-3</td></tr></table>');
  same('a table of another program\'s: which cells are amounts, how wide it is, one table within another', [block.columns, block.rows.map((r) => [r.rubrik, r.summa, r.celler.map((c) => [c.text, c.right, c.span])])],
    [2, [[true, false, [['R', false, 2]]], [false, false, [['a', false, 1], ['1', true, 1]]], [false, true, [['s', false, 1], ['2\u00a0000', true, 1]]], [false, false, [['i\nj', false, 1], ['-3', true, 1]]]]]);
}

section('the Word copy');
const words = async (blob) => {
  const zip = new Uint8Array(await blob.arrayBuffer());
  const files = new Map();
  for (const file of L.zipfiler(zip)) files.set(file.namn, await file.las());
  return { zip, files };
};
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
/* In the order the schema wants them. */
const ORDER = { pPr: ['pStyle', 'keepNext', 'pBdr', 'tabs', 'spacing', 'ind', 'jc'], rPr: ['b', 'i', 'sz'], tcPr: ['tcW', 'gridSpan', 'tcBorders', 'vAlign'], tblPr: ['tblW', 'tblLayout', 'tblCellMar'], sectPr: ['footerReference', 'pgSz', 'pgMar', 'titlePg'] };

/* ======================================================================
   5. Last year's report
   ====================================================================== */
const file = (name, data) => new File([data], name);
/* What next year's report of the consultant's has to know. */
const NEED = {
  orgnr: '559999-9983', fg: { from: '2025-07-01', tom: '2026-06-30' }, avskrivning: [{ post: 'InventarierVerktygInstallationer', rubrik: 'Inventarier, verktyg och installationer' }],
  aldre: [{ index: 2, from: '2024-07-01', tom: '2025-06-30' }, { index: 3, from: '2023-07-01', tom: '2024-06-30' }],
};
const offered = (from, need = NEED) => { const { rader, noteringar, annat, osaker } = L.foresla(from, need); return { fields: Object.fromEntries(rader.map((r) => [r.id, plain(r.varde)])), how: Object.fromEntries(rader.map((r) => [r.id, r.kalla])), notes: noteringar.map(plain), annat, osaker, people: (rader.find((r) => r.id === 'underskrifter') || {}).personer }; };
const FROM_CONSULTANT = {
  'bygg-verksamhet': REAL['bygg-verksamhet'], 'bygg-sate': 'Uppsala', 'bygg-principer': REAL['bygg-principer'], 'bygg-nyckeltal': REAL['bygg-nyckeltal'], 'bygg-yttrande': REAL['bygg-yttrande'], 'bygg-ort': 'Uppsala',
  'bygg-antal-aktier': '1000', 'bygg-ar2-netto': '1 987', 'bygg-ar2-resultat': '599', 'bygg-ar2-soliditet': '95,9', 'bygg-ar3-netto': '1 265', 'bygg-ar3-resultat': '179', 'bygg-ar3-soliditet': '92,5',
  'bygg-anstallda-fg': '2', 'bygg-avskr-ar-InventarierVerktygInstallationer': '5', underskrifter: 'Kim Ek (Styrelseledamot)',
};

/** The texts of a PDF of ours, page by page, with where they stand: { str, x, y, bredd, grad, font }. */
function pdfText(source) {
  const letters = Object.fromEntries([...((/\/Differences \[([^\]]*)\]/.exec(source) || [])[1] || '').matchAll(/(\d+) \/(\w+)/g)].map(([, code, glyph]) => [code, { ccaron: '\u010d', Zdotaccent: '\u017b', minus: '\u2212' }[glyph] || `<${glyph}>`]));
  const decode = (raw) => [...raw.replace(/\\([\\()])/g, '$1')].map((c) => (c.charCodeAt(0) < 32 ? letters[c.charCodeAt(0)] : new TextDecoder('windows-1252').decode(Uint8Array.of(c.charCodeAt(0))))).join('');
  return [...source.matchAll(/stream\n([\s\S]*?)\nendstream/g)].map(([, ops]) => ({
    texts: [...ops.matchAll(/BT \/F(\d) ([\d.]+) Tf 1 0 0 1 ([\d.-]+) ([\d.-]+) Tm \(((?:\\.|[^\\)])*)\) Tj ET/g)].map(([, font, size, x, y, raw]) => {
      const str = decode(raw);
      return { str, x: Number(x), y: Number(y), grad: Number(size), font: ['', 'roman', 'bold', 'italic'][font], bredd: X.textWidth(str, ['', 'roman', 'bold', 'italic'][font], Number(size)) };
    }),
    lines: [...ops.matchAll(/^([\d.]+) w ([\d.-]+) ([\d.-]+) m ([\d.-]+) \3 l S$/gm)].map(([, w, x1, y, x2]) => ({ x1: Number(x1), x2: Number(x2), y: Number(y) })),
    count: ops.split('\n').length,
  }));
}
const pdfSource = async (blob) => Buffer.from(await blob.arrayBuffer()).toString('latin1');

(async () => {
  for (const [whose, { xhtml }] of Object.entries(FULL)) {
    const doc = X.blocksFromIxbrl(xhtml);
    const { zip, files } = await words(X.buildDocx(doc));
    same(`the ${whose}'s: the parts a Word file has`, [...files.keys()], ['[Content_Types].xml', '_rels/.rels', 'docProps/core.xml', 'word/document.xml', 'word/styles.xml', 'word/footer1.xml', 'word/_rels/document.xml.rels']);
    const parts = new Map([...files].map(([name, data]) => { try { return [name, parse(new TextDecoder().decode(data))]; } catch (error) { return [name, error.message]; } }));
    check(`the ${whose}'s: each is XML that can be read`, [...parts.values()].every((part) => typeof part !== 'string'), text([...parts].filter(([, part]) => typeof part === 'string')));
    const targets = ['_rels/.rels', 'word/_rels/document.xml.rels'].flatMap((name) => parts.get(name).documentElement.children.map((r) => (name.startsWith('word') ? 'word/' : '') + r.getAttribute('Target')));
    const typed = parts.get('[Content_Types].xml').documentElement.children.filter((el) => el.localName === 'Override').map((el) => el.getAttribute('PartName').slice(1));
    check(`the ${whose}'s: what they point at is there`, [...targets, ...typed].every((name) => files.has(name)), text([...targets, ...typed].filter((name) => !files.has(name))));
    const main = parts.get('word/document.xml');
    same(`the ${whose}'s: the same words as the document`, bare(main.documentElement.textContent), bare(blockText(doc.blocks)));
    const tables = main.getElementsByTagNameNS(W, 'tbl');
    const odd = tables.flatMap((tbl, n) => {
      const grid = tbl.getElementsByTagNameNS(W, 'gridCol').map((g) => Number(g.getAttribute('w:w')));
      return tbl.children.filter((el) => el.localName === 'tr').filter((tr) => {
        let at = 0;
        return !tr.children.filter((el) => el.localName === 'tc').every((tc) => {
          const span = Number((tc.getElementsByTagNameNS(W, 'gridSpan')[0] || { getAttribute: () => 1 }).getAttribute('w:val') || 1);
          const wide = grid.slice(at, at + span).reduce((a, b) => a + b, 0);
          at += span;
          return Number(tc.getElementsByTagNameNS(W, 'tcW')[0].getAttribute('w:w')) === wide;
        }) || at !== grid.length;
      }).map((tr) => [n, tr.textContent]).concat(grid.reduce((a, b) => a + b, 0) === 9354 && grid.every((w) => w > 0) ? [] : [[n, grid]]);
    });
    check(`the ${whose}'s: the ${tables.length} tables are whole, each cell as wide as its columns, the page's width in all`, tables.length === doc.blocks.filter((b) => b.type === 'table').length && !odd.length, text(odd.slice(0, 5)));
    const jumbled = [...main.descendants(), ...parts.get('word/footer1.xml').descendants()].filter((el) => ORDER[el.localName]).filter((el) => {
      const at = el.children.map((c) => ORDER[el.localName].indexOf(c.localName));
      return at.some((n, i) => n < 0 || (i && n < at[i - 1]));
    });
    check(`the ${whose}'s: properties in the order Word asks for`, !jumbled.length, text(jumbled.slice(0, 3).map((el) => [el.nodeName, el.children.map((c) => c.localName)])));
    const inWord = (el, name, space = W) => (el.getElementsByTagNameNS(space, name)[0] || { getAttribute: () => '' }).getAttribute('w:val') || '';
    const cellsOf = doc.blocks.filter((b) => b.type === 'table').flatMap((b) => b.head.concat(b.rows).flatMap((r) => r.celler));
    same(`the ${whose}'s: amounts to the right, the notes' numbers in the middle, each cell`, main.getElementsByTagNameNS(W, 'tc').map((tc) => inWord(tc, 'jc')), cellsOf.map((c) => (c.right ? 'right' : c.center ? 'center' : '')));
    const numbered = doc.blocks.filter((b) => b.type === 'table' && b.head.some((r) => r.celler.some((c) => c.text === 'Not'))).flatMap((b) => { const at = b.head.at(-1).celler.findIndex((c) => c.text === 'Not'); return b.rows.map((r) => r.celler[at]).filter((c) => c && c.text); });
    check(`the ${whose}'s: a note's number is no amount`, numbered.length > 1 && numbered.every((c) => c.center && !c.right), text(numbered));
    same(`the ${whose}'s: a table's heading comes again on its next page`, main.getElementsByTagNameNS(W, 'tr').filter((tr) => tr.getElementsByTagNameNS(W, 'tblHeader').length).length, doc.blocks.reduce((n, b) => n + (b.type === 'table' ? b.head.length : 0), 0));
    const bold = main.getElementsByTagNameNS(W, 'body')[0].children.filter((el) => el.localName === 'p').flatMap((el) => el.getElementsByTagNameNS(W, 'r')).filter((r) => r.getElementsByTagNameNS(W, 'b').length).map((r) => r.textContent.trim());
    same(`the ${whose}'s: what begins a paragraph as its heading is bold, and so is the title`, bold.filter((t) => !doc.blocks[0].rader.some((r) => r.text === t)), doc.blocks.filter((b) => b.runin).map((b) => b.runin));
    check('  of which there are some', doc.blocks.filter((b) => b.runin).length > 0 && bold.length > doc.blocks.filter((b) => b.runin).length, text(bold));
    /* What a paragraph is kept with is the next one, down to the last signature's day. */
    const body = main.getElementsByTagNameNS(W, 'body')[0].children;
    const keeps = (el) => el.getElementsByTagNameNS(W, 'keepNext').length > 0 || /^Heading/.test(inWord(el, 'pStyle'));
    const loose = [];
    body.forEach((el, i) => { if (el.localName === 'p' && /:$/.test(el.textContent) && !keeps(el)) loose.push(el.textContent); });
    for (const heading of ['Underskrifter', 'Fastställelseintyg']) {
      const from = body.findIndex((el) => el.textContent === heading);
      const to = body.findIndex((el, i) => i > from && (/^Heading/.test(inWord(el, 'pStyle')) || el.localName === 'sectPr'));
      const part = body.slice(from, to);
      while (!part.at(-1).textContent) part.pop();
      loose.push(...part.slice(0, -1).filter((el) => !keeps(el)).map((el) => `${heading}: ${el.textContent}`), ...(part.length > 4 && !keeps(part.at(-1)) ? [] : [heading]));
    }
    same(`the ${whose}'s: a line that ends in a colon is kept with what follows, and so is all of the signatures and of the certificate`, loose, []);
    const cut = tables.filter((tbl) => tbl.children.filter((el) => el.localName === 'tr').length <= 40)
      .flatMap((tbl) => tbl.children.filter((el) => el.localName === 'tr').slice(0, -1).filter((tr) => !tr.getElementsByTagNameNS(W, 'keepNext').length).map((tr) => tr.textContent));
    check(`the ${whose}'s: no table that fits on a page is cut in two`, tables.length > 5 && !cut.length, text(cut.slice(0, 5)));
    /* The archive, against another reader's sums: name, length and check of every file. */
    const view = Buffer.from(zip);
    let at = 0;
    const bad = [];
    for (const [name, data] of files) {
      if (view.readUInt32LE(at) !== 0x04034b50 || view.readUInt32LE(at + 14) !== zlib.crc32(data) || view.readUInt32LE(at + 22) !== data.length) bad.push(name);
      at += 30 + view.readUInt16LE(at + 26) + view.readUInt16LE(at + 28) + data.length;
    }
    same(`the ${whose}'s: every file in the archive with its right sum`, bad, []);
    same(`the ${whose}'s: written twice it is the same file`, Buffer.compare(view, Buffer.from(await X.buildDocx(doc).arrayBuffer())), 0);
  }

  {
    const cell = (s) => ({ text: s, right: false, center: false, bold: false, span: 1, indent: 0 });
    const row = (...cells) => ({ summa: false, delsumma: false, grupp: false, rubrik: false, celler: cells.map(cell) });
    const { files } = await words(X.buildDocx({ title: 'A & B', namn: 'N', orgnr: '1', blocks: [{ type: 'para', text: 'a\u0001b' }, { type: 'table', columns: 3, head: [], rows: [row('a', 'b', 'c'), row('d')] }] }));
    const [main, core] = ['word/document.xml', 'docProps/core.xml'].map((name) => parse(new TextDecoder().decode(files.get(name))));
    same('a row with too few cells is filled up, a control character left out, and an ampersand in the title is one', [main.getElementsByTagNameNS(W, 'tr').map((tr) => tr.children.filter((c) => c.localName === 'tc').reduce((n, tc) => n + (Number((tc.getElementsByTagNameNS(W, 'gridSpan')[0] || { getAttribute: () => 1 }).getAttribute('w:val')) || 1), 0)),
      main.getElementsByTagNameNS(W, 't')[0].textContent, core.documentElement.textContent.startsWith('A & B')], [[3, 3], 'ab', true]);
  }

  section('the PDF copy');
  for (const [whose, { xhtml }] of Object.entries(FULL)) {
    const doc = X.blocksFromIxbrl(xhtml);
    const blob = X.buildPdf(doc);
    const source = await pdfSource(blob);
    const start = Number(/startxref\n(\d+)/.exec(source)[1]);
    const entries = [...source.slice(start).matchAll(/^(\d{10}) 00000 n $/gm)].map(([, offset]) => Number(offset));
    check(`the ${whose}'s: its table of contents points at each object, and each stream is as long as it says`, source.startsWith('xref', start) && entries.length > 10 && entries.every((offset, i) => source.startsWith(`${i + 1} 0 obj`, offset))
      && [...source.matchAll(/\/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/g)].every(([, length, stream]) => Number(length) === stream.length), '');
    const pages = pdfText(source);
    const count = Number(/\/Type \/Pages \/Count (\d+)/.exec(source)[1]);
    check(`the ${whose}'s: ${count} pages, all of what is on them read here`, count === pages.length && pages.every((p) => p.texts.length + p.lines.length === p.count), text(pages.map((p) => [p.texts.length, p.lines.length, p.count])));
    const footer = (t) => t.y < 50;
    same(`the ${whose}'s: the name and the page's number under every page but the first`, pages.map((p) => p.texts.filter(footer).map((t) => t.str)), pages.map((_, i) => (i ? [`Exempelkonsult i Uppsala AB, ${doc.orgnr}`, `${i + 1} (${count})`] : [])));
    /* In a table's row the cells are written one by one, so the words are compared as a heap. */
    const heap = (s) => plain(s).split(/\s+/).filter(Boolean).sort().join(' ');
    const heads = doc.blocks.filter((b) => b.type === 'table');
    const written = pages.flatMap((p) => p.texts.filter((t) => !footer(t)).map((t) => t.str)).join(' ');
    check(`the ${whose}'s: every word of the document`, doc.blocks.every((b) => heap(blockText([b])).split(' ').every((w) => plain(written).includes(w))) && heap(written).split(' ').length >= heap(blockText(doc.blocks)).split(' ').length, `${heap(written).split(' ').length} ${heap(blockText(doc.blocks)).split(' ').length} ${heads.length}`);
    same(`the ${whose}'s: nothing outside the margins`, pages.flatMap((p) => p.texts.filter((t) => t.x < 59.9 || t.x + t.bredd > 539.4 || t.y > 841.89 - 59 || (!footer(t) && t.y < 65))).map((t) => t.str), []);
    const over = pages.flatMap((p) => p.texts.flatMap((a, i) => p.texts.slice(i + 1).filter((b) => Math.abs(a.y - b.y) < Math.min(a.grad, b.grad) * 0.8 && a.x < b.x + b.bredd - 0.2 && b.x < a.x + a.bredd - 0.2).map((b) => [a.str, b.str])));
    same(`the ${whose}'s: no text on another`, over, []);
    const struck = pages.flatMap((p) => p.lines.flatMap((l) => p.texts.filter((t) => t.x < l.x2 && t.x + t.bredd > l.x1 && l.y > t.y - 1 && l.y < t.y + t.grad * 0.6).map((t) => t.str)));
    same(`the ${whose}'s: no line through a text`, struck, []);
    const last = pages.slice(0, -1).map((p) => p.texts.filter((t) => !footer(t)).reduce((a, b) => (b.y < a.y ? b : a)));
    same(`the ${whose}'s: no heading left at the foot of a page`, last.filter((t) => t.font === 'bold').map((t) => t.str), []);
    /* A line more at the start each time, until every part has stood at the foot of a page. */
    const parted = new Set();
    const [title, ...rest] = doc.blocks;
    const headings = new Set(rest.filter((b) => b.type === 'heading').map((b) => b.text));
    const signed = rest.map((b, i) => (b.type === 'signature' && (rest[i + 1] || {}).type !== 'signature' ? b.rader.at(-1).text : '')).filter(Boolean);
    for (let more = 0; more < 40; more += 1) {
      const moved = pdfText(await pdfSource(X.buildPdf({ ...doc, blocks: [title, ...Array(more).fill({ type: 'para', text: 'x' }), ...rest] }))).map((p) => p.texts.filter((t) => !footer(t)));
      const low = moved.slice(0, -1).map((p) => p.reduce((a, b) => (b.y < a.y ? b : a)));
      low.filter((t) => headings.has(t.str) || /:$/.test(t.str)).forEach((t) => parted.add(`${more}: ${t.str}`));
      if (whose === 'consultant' && !moved.some((p) => ['Balansräkning', 'SUMMA EGET KAPITAL OCH SKULDER'].every((s) => p.some((t) => t.str === s)))) parted.add(`${more}: Balansräkning`);
      ['Underskrifter', 'Fastställelseintyg'].forEach((heading, i) => { if (!moved.some((p) => p.some((t) => t.str === heading) && p.some((t) => t.str === signed[i]))) parted.add(`${more}: ${heading}`); });
    }
    same(`the ${whose}'s: wherever the pages break, a heading and a line that ends in a colon have what they are about below them, and the signatures, the certificate and a balance sheet that has room are each on one page`, [...parted], []);
    same(`the ${whose}'s: a name and who it is on one page`, pages.filter((p) => p.texts.some((t) => t.str === 'Kim Ek') !== p.texts.some((t) => t.font === 'italic' && t.str === 'Styrelseledamot')).length, 0);
    same(`the ${whose}'s: what begins a paragraph as its heading is bold`, doc.blocks.filter((b) => b.runin).map((b) => pages.some((p) => p.texts.some((t) => t.str === b.runin && t.font === 'bold'))), doc.blocks.filter((b) => b.runin).map(() => true));
    check(`the ${whose}'s: no letter it lacks`, blob.saknas.length === 0, text(blob.saknas));
    /* The amounts of a table's column end at one line. */
    const ends = new Set(pages.flatMap((p) => p.texts.filter((t) => t.grad === 9.5 && /^-?\d[\d\u00a0]*$/.test(t.str) && t.x + t.bredd > 500)).map((t) => (t.x + t.bredd).toFixed(1)));
    same(`the ${whose}'s: the amounts end at one line`, ends.size, 1);
  }
  {
    const doc = (blocks) => ({ title: 'T (1) \\ č', namn: 'N', orgnr: '1', blocks });
    const strange = X.buildPdf(doc([{ type: 'para', text: 'Kovač & Żuk \u2212 5 (a\\b) \u4e2d \u201cx\u201d \u2013' }]));
    const source = await pdfSource(strange);
    same('letters beyond the common ones are in it under their names, and one no font has is a question mark that is told', [pdfText(source)[0].texts.map((t) => t.str).join(' '), strange.saknas], ['Kovač & Żuk \u2212 5 (a\\b) ? \u201cx\u201d \u2013', ['\u4e2d']]);
    const [, title] = /\/Title \(\xfe\xff((?:\\.|[^\\)])*)\)/.exec(source) || ['', ''];
    const letters = title.replace(/\\([\\()rn])/g, (all, c) => ({ r: '\r', n: '\n' })[c] || c);
    same('the title is in it in full', letters.replace(/([^])([^])/g, (pair, high, low) => String.fromCharCode(high.charCodeAt(0) * 256 + low.charCodeAt(0))), 'T (1) \\ č');
    const cell = (s, right = false) => ({ text: s, right, center: false, bold: false, span: 1, indent: 0 });
    const row = (cells, more = {}) => ({ summa: false, delsumma: false, grupp: false, rubrik: false, celler: cells, ...more });
    const long = { type: 'table', columns: 2, head: [row([cell('Rad'), cell('Kronor', true)])], rows: [...Array(120).keys()].map((i) => row([cell(`Rad ${i}`), cell(String(i), true)], { summa: i === 119 })) };
    const pages = pdfText(await pdfSource(X.buildPdf(doc([long]))));
    same('a table longer than a page has its head on each, every row once, and its sum not alone', [pages.map((p) => p.texts.filter((t) => t.str === 'Kronor').length), pages.flatMap((p) => p.texts.filter((t) => /^Rad \d/.test(t.str)).map((t) => Number(t.str.slice(4)))).every((n, i) => n === i), pages[pages.length - 1].texts.some((t) => t.str === 'Rad 118')],
      [pages.map(() => 1), true, true]);
    const near = pdfText(await pdfSource(X.buildPdf(doc([...Array(46).fill({ type: 'para', text: 'x' }), { type: 'heading', level: 2, text: 'Rubrik' }, { type: 'heading', level: 3, text: 'Under' }, { type: 'para', text: 'y' }]))));
    const signer = (i) => ({ type: 'signature', rader: [{ klass: 'namn', text: `Namn ${i}` }, { klass: 'roll', text: `Roll ${i}` }, { klass: 'dag', text: `Dag ${i}` }] });
    const board = (above, count) => [...Array(above).fill({ type: 'para', text: 'x' }), { type: 'heading', level: 2, text: 'Underskrifter' }, { type: 'para', text: 'Innehållet bestämdes.' }, { type: 'para', text: 'Uppsala den 1 maj' }, ...[...Array(count).keys()].map(signer)];
    const onPages = async (blocks) => pdfText(await pdfSource(X.buildPdf(doc(blocks)))).map((p) => p.texts.filter((t) => t.y > 50 && t.str !== 'x').map((t) => t.str)).filter((l) => l.length);
    const [few, many] = [await onPages(board(30, 5)), await onPages(board(30, 14))];
    check('five signatures go to the next page with their heading; of more than a page holds the first stands with the heading and the place, and each is whole', few.length === 1 && few[0].length === 18
      && many.length > 1 && ['Underskrifter', 'Uppsala den 1 maj', 'Namn 0', 'Dag 0'].every((s) => many[0].includes(s)) && [...Array(14).keys()].every((i) => many.some((p) => [`Namn ${i}`, `Roll ${i}`, `Dag ${i}`].every((s) => p.includes(s)))), text([few, many]));
    same('headings one after another go together to the page their text is on', near.map((p) => ['Rubrik', 'Under', 'y'].filter((s) => p.texts.some((t) => t.str === s))).filter((l) => l.length), [['Rubrik', 'Under', 'y']]);
    const wide = { type: 'table', columns: 9, head: [row([cell(''), ...Array(8).fill(0).map((_, i) => cell(`Kolumn ${i} med namn`, true))])], rows: [row([cell('Belopp vid årets ingång'), ...Array(8).fill(cell('-12\u00a0345\u00a0678', true))])] };
    const { grad, kolumner } = X.kolumnbredder(wide, 479, 9.5);
    check('a table of many columns gets smaller letters, and every amount has room', grad < 9.5 && grad >= 5.5 && Math.abs(kolumner.reduce((a, b) => a + b, 0) - 479) < 1e-6 && kolumner.slice(1).every((w) => w > X.textWidth('-12\u00a0345\u00a0678', 'roman', grad)), text([grad, kolumner]));
  }
  {
    const table1252 = new TextDecoder('windows-1252');
    const wrong = [];
    for (let code = 0x20; code < 0x100; code++) {
      if ([0x7f, 0x81, 0x8d, 0x8f, 0x90, 0x9d, 0xad].includes(code)) continue;
      const got = X.winAnsi(table1252.decode(Uint8Array.of(code)));
      if (got.length !== 1 || got[0] !== code) wrong.push([code, got]);
    }
    same('each letter of the common set by its own code', wrong, []);
    same('narrow spaces and unbreakable hyphens are written as the ones the font has', X.winAnsi('a\u202fb\u2009c\u2011d\u2010'), [97, 160, 98, 160, 99, 45, 100, 45]);
    same('letters\' widths, as the font\'s maker gives them', [X.textWidth('A', 'roman', 1000), X.textWidth('A', 'bold', 1000), X.textWidth('W', 'roman', 1000), X.textWidth('\u00e5', 'roman', 1000), X.textWidth('0', 'bold', 1000), X.textWidth('č', 'roman', 1000), X.textWidth('\u2013', 'roman', 1000)], [722, 722, 944, 444, 500, 444, 500]);
    const long = `${REAL['bygg-principer']}\n\n${'Donaudampfschiffahrtsgesellschaftskapitän '.repeat(3)}12\u00a0345\u00a0678`;
    const lines = X.wrap(long, 160, 'roman', 10);
    check('a text is broken between words, within its width, and nothing is lost', bare(lines.join(' ')) === bare(long) && lines.every((l) => X.textWidth(l, 'roman', 10) <= 160 || !l.includes(' ')) && lines.some((l) => l.includes('12\u00a0345\u00a0678')), text(lines.slice(0, 3)));
    const packed = X.zipStore([{ name: 'a.txt', data: bytes('Hej') }]);
    same('the sum of an archive\'s file, against another program\'s', [X.crc32(bytes('Årsredovisning')), Buffer.from(packed).readUInt32LE(14)], [zlib.crc32(Buffer.from('Årsredovisning')), zlib.crc32(Buffer.from('Hej'))]);
  }

  section('last year\'s report');
  {
    const { xhtml } = FULL.consultant;
    const doc = X.blocksFromIxbrl(xhtml);
    const tagged = await L.las(file('a.xhtml', xhtml));
    const got = offered(tagged);
    same('iXBRL: everything it has, from its tags', [got.fields, got.notes, got.annat], [FROM_CONSULTANT, [], false]);
    same('and each says where it is from', Object.entries(got.how).filter(([, how]) => how !== 'taggat'), [['bygg-antal-aktier', 'räknat ur kronor per aktie']]);
    const word = await L.las(file('a.DOCX', await X.buildDocx(doc).arrayBuffer()));
    const fromWord = offered(word);
    same('Word: the same, from the text', [fromWord.fields, fromWord.notes], [FROM_CONSULTANT, []]);
    const pdf = pdfText(await pdfSource(X.buildPdf(doc))).map((p) => L.raderUr(p.texts).join('\n')).join('\n');
    const fromPdf = offered({ slag: 'PDF', text: pdf, fakta: [], perioder: new Map() });
    same('PDF: the same, from where its texts stand', [fromPdf.fields, fromPdf.notes], [FROM_CONSULTANT, []]);
    same('its people as the fields want them', [got.people, fromWord.people, fromPdf.people], Array(3).fill([{ tilltalsnamn: 'Kim', efternamn: 'Ek', roll: 'Styrelseledamot' }]));
    same('and the year it is about', [tagged, word].map((h) => L.handlingensAr(h)), [{ from: '2025-07-01', tom: '2026-06-30' }, { from: '2025-07-01', tom: '2026-06-30' }]);
    const made = FULL.workshop;
    const several = { orgnr: '559999-9991', fg: { from: '2025-01-01', tom: '2025-12-31' }, aldre: [], avskrivning: N.skrivsAv(made.k.noter) };
    const times = async (name, data) => Object.fromEntries(Object.entries(offered(await L.las(file(name, data)), several).fields).filter(([id]) => /avskr-/.test(id)));
    const TIMES = Object.fromEntries(Object.entries({ ...ALL }).filter(([id]) => /^bygg-avskr-/.test(id)));
    same('the times of several kinds of assets are each kind\'s own, from tags and from text', [await times('a.xhtml', made.xhtml), await times('a.docx', await X.buildDocx(X.blocksFromIxbrl(made.xhtml)).arrayBuffer())].map((t) => text(Object.entries(t).sort())), Array(2).fill(text(Object.entries(TIMES).sort())));
    /* Everything the page can write in the notes on principles, and the parent company. */
    const NOTES = ['bygg-principer', 'bygg-nyckeltal', 'bygg-avskrivning-kommentar', 'bygg-moderforetag'];
    const notes = (handling, fields = ALL) => { const { fields: f } = offered(handling, several); return NOTES.map((id) => f[id] === fields[id] || [id, f[id]]); };
    const copies = async (fields) => {
      const { xhtml: x } = write(workshop(), fields, { people: TWO });
      const blocks = X.blocksFromIxbrl(x);
      const pages = pdfText(await pdfSource(X.buildPdf(blocks))).map((p) => L.raderUr(p.texts).join('\n')).join('\n');
      return [notes(await L.las(file('a.xhtml', x)), fields), notes(await L.las(file('a.docx', await X.buildDocx(blocks).arrayBuffer())), fields), notes({ slag: 'PDF', text: pages, fakta: [], perioder: new Map() }, fields)];
    };
    same('the texts of the notes, from tags, Word and PDF: the principles end where the next heading is, the comment under the depreciation times and the parent company are found', await copies(ALL), Array(3).fill([true, true, true, true]));
    const plainer = { ...ALL, 'bygg-avskr-ar-HyresratterLiknandeRattigheter': '', 'bygg-avskr-ar-ByggnaderMark': '', 'bygg-avskr-procent-MaskinerAndraTekniskaAnlaggningar': '', 'bygg-avskr-ar-InventarierVerktygInstallationer': '', 'bygg-avskrivning-kommentar': '', 'bygg-nyckeltal': '' };
    same('  with no depreciation between the principles and the next heading too, and nothing found where nothing is', (await copies(plainer)).map((r) => r.map((v, i) => (v === true ? v : [NOTES[i], (v[1] === undefined && !plainer[NOTES[i]])]))), Array(3).fill([true, ['bygg-nyckeltal', true], ['bygg-avskrivning-kommentar', true], true]));

    const other = offered(tagged, { ...NEED, orgnr: '559999-9991' });
    same('another company\'s is said to be that', [other.annat, other.notes], [true, ['Filen gäller Exempelkonsult i Uppsala AB, 559999-9983, och inte bolaget i bokföringen.']]);
    const own = { ...NEED, foretagsnamn: 'Exempelkonsult i Uppsala AB' };
    const verdict = (handling, need) => { const r = offered(handling, need); return [r.annat, r.osaker, r.notes]; };
    const SURE = [false, false, []];
    const UNSURE = 'Kontrollera att det är bolagets egen årsredovisning.';
    same('a Word file of another company\'s is known by its number as an iXBRL file is', [verdict(word, { ...own, orgnr: '559999-9991', foretagsnamn: 'Verkstaden AB' }), verdict(word, own)],
      [[true, false, ['Filen gäller 559999-9983, och inte bolaget i bokföringen.']], SURE]);
    same('with the books\' name and another number it is not sure, and says so', verdict(word, { ...own, orgnr: '559999-9991' }), [false, true, [`Filen har organisationsnumret 559999-9983, och bolaget i bokföringen 559999-9991. ${UNSURE}`]]);
    same('books without a number go by the name, in the tags and in the text', [verdict(tagged, { ...own, orgnr: '', foretagsnamn: 'Verkstaden AB' }), verdict(tagged, { ...own, orgnr: '', foretagsnamn: 'EXEMPELKONSULT I UPPSALA Aktiebolag' }), verdict(word, { ...own, orgnr: '' }), verdict(word, { ...own, orgnr: '', foretagsnamn: 'Verkstaden AB' }), verdict(word, { ...NEED, orgnr: '' })],
      [[true, false, ['Filen gäller Exempelkonsult i Uppsala AB, 559999-9983, och inte bolaget i bokföringen.']], SURE, SURE, [false, true, [`Filen nämner inte bolaget i bokföringen. ${UNSURE}`]], SURE]);
    const said = (...lines2) => verdict({ slag: 'Word', fakta: [], perioder: new Map(), text: lines2.join('\n') }, { ...own, aldre: [] });
    same('the first number is the report\'s own: a parent\'s that names the company is not the company\'s, a parent named further down is no matter; nor is a signer\'s own number, a wrong one or a date', [
      said('Moder AB', '559888-8880', 'Dotterbolag: Exempelkonsult i Uppsala AB, 559999-9983'), said('Exempelkonsult i Uppsala AB', '559999-9983', 'Moderföretag: Moder AB, 559888-8880'),
      said('Exempelkonsult i Uppsala AB', 'Kim Ek 800101-1236', '559999-9984', '20250701-20260630'), said('En bokslutsfil')],
    [[false, true, [`Filen nämner 559888-8880 före bolagets eget organisationsnummer. ${UNSURE}`]], SURE, SURE, [false, true, [`Filen nämner inte bolaget i bokföringen. ${UNSURE}`]]]);
    same('one of an older year too', offered(tagged, { ...NEED, fg: { from: '2026-07-01', tom: '2027-06-30' } }).notes, ['Filen gäller räkenskapsåret som slutade 2026-06-30. Förra året slutade 2027-06-30.']);
    same('years it does not have are said to be missing', offered(word, { ...NEED, aldre: [{ index: 2, from: '2019-07-01', tom: '2020-06-30' }] }).notes, ['Filens flerårsöversikt visar 2025/26, 2024/25, 2023/24, 2022/23. Inget av åren är 2019/20, som fattas här.']);
    const noughts = (s) => s.replace(/(<tr><td>(?:Nettoomsättning|Resultat efter finansiella poster|Soliditet \(%\))<\/td>)([\s\S]*?)(<\/tr>)/g, (all, a, b, c) => a + b.replace(/(contextRef="(?:period|balans)[23]"[^>]*>)[^<]*</g, '$10<') + c);
    const empty = offered(await L.las(file('a.xhtml', noughts(xhtml))), { ...NEED, aldre: [{ index: 2, from: '2023-07-01', tom: '2024-06-30' }, { index: 3, from: '2022-07-01', tom: '2023-06-30' }] });
    same('years of noughts are years nobody filled in', [Object.keys(empty.fields).filter((id) => /ar[23]/.test(id)), empty.notes], [[], ['I filens flerårsöversikt har 2023/24 och 2022/23 bara nollor. De hämtas inte.']]);

    const s = FULL.consultant.k.statements;
    const nextYear = { isFg: s.is, bsFg: s.bs };
    same('last year\'s figures are those of the books', L.jamfor(tagged, '2026-06-30', nextYear), { antal: L.jamfor(tagged, '2026-06-30', nextYear).antal, olika: [] });
    const moved = new Map(s.bs).set('KundfordringarMm', 1).set('Kundfordringar', (s.bs.get('Kundfordringar') || 0) + 500).set('KassaBank', s.bs.get('KassaBank') + 1);
    same('a figure changed since is named with both, a krona of rounding is not', L.jamfor(tagged, '2026-06-30', { isFg: s.is, bsFg: moved }).olika.map((o) => [o.namn, o.har - o.dar]), [['Kundfordringar', 500]]);
    const fewer = new Map(s.bs); fewer.set('Kundfordringar', 0).set('OvrigaFordringarKortfristiga', 700);
    same('an item only the books have is a difference too', L.jamfor({ ...tagged, fakta: tagged.fakta.filter((f) => f.namn !== 'OvrigaFordringarKortfristiga') }, '2026-06-30', { isFg: s.is, bsFg: fewer }).olika.map((o) => [o.namn, o.dar, o.har]).filter(([n]) => /Fordringar/.test(n)), [['OvrigaFordringarKortfristiga', 0, 700]]);
    const grown = { ...nextYear, isFg: new Map(s.is).set('Nettoomsattning', s.is.get('Nettoomsattning') + 200) };
    same('the statement\'s kronor are compared and not the overview\'s thousands, whichever stands first; where there are only thousands, they are enough', [
      ...[tagged.fakta, [...tagged.fakta].reverse()].map((fakta) => L.jamfor({ ...tagged, fakta }, '2026-06-30', grown).olika.map((o) => o.namn)),
      L.jamfor({ ...tagged, fakta: tagged.fakta.filter((f) => f.namn === 'Nettoomsattning' && f.el.getAttribute('scale') === '3') }, '2026-06-30', { isFg: new Map([['Nettoomsattning', s.is.get('Nettoomsattning')]]), bsFg: new Map() }).olika], [['Nettoomsattning'], ['Nettoomsattning'], []]);
    same('and a file without tags is not compared', L.jamfor(word, '2026-06-30', nextYear), null);

    const refused = async (name, data) => { try { await L.las(file(name, data)); return 'read'; } catch (error) { return error instanceof L.Lasfel ? error.message : `threw ${error}`; } };
    same('what it cannot read it says, each in its own words', [await refused('a.doc', ''), await refused('a.txt', ''), await refused('a.docx', 'inget'), await refused('a.docx', X.zipStore([{ name: 'a', data: bytes('a') }])), await refused('a.xhtml', '<a>'), await refused('a.xhtml', '<html xmlns="http://www.w3.org/1999/xhtml"><body/></html>')], [
      'Det äldre Word-formatet .doc läses inte. Spara filen som .docx.', 'Sidan läser årsredovisningar som iXBRL (.xhtml), Word (.docx) och PDF.', 'Filen är inte en zip-fil.', 'Filen är inte ett Word-dokument.',
      'Filen går inte att läsa: den är inte giltig XHTML.', 'Filen har inga taggade uppgifter. Är det en årsredovisning i formatet iXBRL?']);
    /* A Word file from Word is compressed, and its archive has a comment. */
    const store = await words(X.buildDocx(doc));
    const deflated = (() => {
      const parts = [];
      const central = [];
      let at = 0;
      for (const [name, data] of store.files) {
        const small = zlib.deflateRawSync(data);
        const head = Buffer.alloc(30 + name.length + 4);
        head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(8, 8); head.writeUInt32LE(zlib.crc32(data), 14); head.writeUInt32LE(small.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(name.length, 26); head.writeUInt16LE(4, 28); head.write(name, 30);
        const dir = Buffer.alloc(46 + name.length + 5 + 3);
        dir.writeUInt16LE(5, 30); dir.writeUInt16LE(3, 32);          // what else a program writes there: five bytes and a comment of three
        dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt16LE(8, 10); dir.writeUInt32LE(small.length, 20); dir.writeUInt32LE(data.length, 24); dir.writeUInt16LE(name.length, 28); dir.writeUInt32LE(at, 42); dir.write(name, 46);
        parts.push(head, small); central.push(dir); at += head.length + small.length;
      }
      const end = Buffer.alloc(22 + 9);
      end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length, 8); end.writeUInt16LE(central.length, 10); end.writeUInt32LE(Buffer.concat(central).length, 12); end.writeUInt32LE(at, 16); end.writeUInt16LE(9, 20); end.write('kommentar', 22);
      return Buffer.concat([...parts, ...central, end]);
    })();
    same('a compressed Word file is the same file', (await L.las(file('a.docx', deflated))).text, word.text);
    const falsified = (offset, value) => { const copy = Buffer.from(deflated); copy.writeUInt32LE(value, copy.indexOf(Buffer.from('PK\x01\x02')) + offset); return copy; };
    const whole = Buffer.from(store.zip);          // ours, whose files are not packed: nothing but the length tells that one is cut
    whole.writeUInt32LE(9e6, whole.indexOf(Buffer.from('PK\x01\x02')) + 20);
    const first = async (data) => { try { return (await L.zipfiler(new Uint8Array(data))[0].las()).length; } catch (error) { return error instanceof L.Lasfel ? error.message : `threw ${error}`; } };
    const BROKEN = 'Zip-filen är skadad.';
    same('one cut short, one that says a file is longer than all of it or lies past its end, and one packed in another way are told of, not read as something', [
      await refused('a.docx', Buffer.concat([deflated.subarray(0, 40), deflated.subarray(200)])), await first(falsified(20, 9e6)), await first(whole), await first(falsified(42, 9e6)), await first(falsified(10, 12)), await first(deflated) > 100],
      [BROKEN, BROKEN, BROKEN, BROKEN, 'Zip-filen är packad på ett sätt som sidan inte läser.', true]);
  }
  {
    /* Reports of other programs and other hands. */
    const old = { slag: 'Word', fakta: [], perioder: new Map() };
    const report = ['Årsredovisning för', 'Exempel AB', '559999-9983', 'Räkenskapsåret 2024-01-01 - 2024-12-31', 'Förvaltningsberättelse', 'Verksamhetens art och inriktning', 'Bolaget säljer skor.', 'Bolaget har sitt säte i Umeå.', 'Flerårsöversikt',
      '\t2024\t2023\t2022\t2021', 'Nettoomsättning, tkr\t900\t800\t700\t600', 'Resultat efter finansiella poster, tkr\t90\t-80\t70\t60', 'Soliditet, %\t50\t45,5\t40\t35', 'Resultatdisposition', 'till aktieägare utdelas (66,67 kronor per aktie)\t200 000',
      'Not 1 Redovisningsprinciper', 'Allmänna upplysningar', 'Årsredovisningen följer K2.', 'Avskrivning', 'Inventarier, verktyg och installationer\t3-5 år', 'Not 2 Medelantalet anställda', '\t2024-12-31\t2023-12-31', 'Medelantalet anställda\t2,5\t2', 'Umeå den 3 mars 2025', '', 'Anna-Karin von Essen\tBo Öberg', 'Styrelseordförande\tVD'].join('\n');
    const need = { orgnr: '', fg: { from: '2024-01-01', tom: '2024-12-31' }, aldre: [{ index: 2, from: '2023-01-01', tom: '2023-12-31' }, { index: 3, from: '2022-01-01', tom: '2022-12-31' }], avskrivning: NEED.avskrivning };
    const got = offered({ ...old, text: report }, need);
    same('a report of another program\'s, as Word gives it', [got.fields, got.notes], [{
      'bygg-verksamhet': 'Bolaget säljer skor.', 'bygg-sate': 'Umeå', 'bygg-principer': 'Årsredovisningen följer K2.', 'bygg-ort': 'Umeå', 'bygg-antal-aktier': '3000', 'bygg-ar2-netto': '800', 'bygg-ar2-resultat': '-80', 'bygg-ar2-soliditet': '45,5',
      'bygg-ar3-netto': '700', 'bygg-ar3-resultat': '70', 'bygg-ar3-soliditet': '40', 'bygg-anstallda-fg': '2,5', 'bygg-avskr-ar-InventarierVerktygInstallationer': '3-5', underskrifter: 'Anna-Karin von Essen (Styrelseordförande), Bo Öberg (Verkställande direktör)' }, []]);
    /* An iXBRL report as another program writes one: a text in two pieces with a page's foot in between, amounts in
       thousands, a loss, a dash for nothing, last year's columns first, and an auditor who signs too. */
    const context = (id, from, to) => `<xbrli:context id="${id}"><xbrli:entity><xbrli:identifier scheme="http://www.bolagsverket.se">559999-9983</xbrli:identifier></xbrli:entity><xbrli:period>${from ? `<xbrli:startDate>${from}</xbrli:startDate><xbrli:endDate>${to}</xbrli:endDate>` : `<xbrli:instant>${to}</xbrli:instant>`}</xbrli:period></xbrli:context>`;
    const words2 = (name, when, inner, more = '') => `<ix:nonNumeric name="se-gen-base:${name}" contextRef="${when}"${more}>${inner}</ix:nonNumeric>`;
    const number = (name, when, inner, more = '') => `<ix:nonFraction name="se-gen-base:${name}" contextRef="${when}" unitRef="SEK" decimals="INF" ${more}>${inner}</ix:nonFraction>`;
    const signs = (id, of, first, last, role) => `<ix:tuple name="se-gen-base:${of}" tupleID="${id}"/>${[['UnderskriftHandlingTilltalsnamn', first], ['UnderskriftHandlingEfternamn', last], ['UnderskriftHandlingRoll', role]].map(([name, v]) => words2(name, 'p24', v, ` tupleRef="${id}"`)).join(' ')}`;
    const years = (id, of, v) => `<ix:tuple name="se-gen-base:AvskrivningsprincipMateriellaAnlaggningstillgangar${of}Tuple" tupleID="${id}"/>${words2('AvskrivningsprincipMateriellAnlaggningstillgangNyttjandeperiod', 'p24', v, ` tupleRef="${id}"`)}`;
    const other = (body) => L.textFromIxbrl(`<html xmlns="http://www.w3.org/1999/xhtml" xmlns:ix="${IX}" xmlns:xbrli="http://www.xbrl.org/2003/instance"><head><title>T</title></head><body><div style="display:none"><ix:header><ix:resources>${
      context('p23', '2023-01-01', '2023-12-31')}${context('p24', '2024-01-01', '2024-12-31')}${context('p22', '2022-01-01', '2022-12-31')}${context('b24', '', '2024-12-31')}${context('b23', '', '2023-12-31')}${context('b22', '', '2022-12-31')}</ix:resources></ix:header></div>${body}</body></html>`);
    const report2 = other(`<p>${words2('RakenskapsarSistaDag', 'p24', '2024-12-31')}</p><p>${words2('ForetagetsSate', 'p23', 'Luleå')}</p><p>${words2('ForetagetsSate', 'p24', 'Umeå')}</p>
      <div>${words2('AllmantVerksamheten', 'p24', '<p>Bolaget säljer<br/>skor <ix:exclude>(forts.)</ix:exclude>i Umeå.</p>', ' continuedAt="c2" escape="true"')}<p>Sidan 2</p><ix:continuation id="c2"><p>Det säljer kläder också.</p></ix:continuation></div>
      <table><tr><td>Nettoomsättning</td><td>${number('Nettoomsattning', 'p23', '1 200', 'scale="3"')}</td><td>${number('Nettoomsattning', 'p22', '–')}</td></tr>
      <tr><td>Resultat</td><td>-${number('ResultatEfterFinansiellaPoster', 'p23', '80', 'scale="3" sign="-"')}</td><td>${number('ResultatEfterFinansiellaPoster', 'p22', '-')}</td></tr>
      <tr><td>Soliditet</td><td>${number('Soliditet', 'b23', '45,5')}</td><td>${number('Soliditet', 'b22', '–')}</td></tr></table>
      <p>${words2('MedelantaletAnstallda', 'p24', '2,5')}</p><p>${years('d1', 'Byggnader', '50 år')} ${years('d2', 'InventarierVerktygInstallationer', '10 år')} ${years('d3', 'InventarierVerktygInstallationer', '3 år')}</p>
      <p>${signs('t1', 'UnderskriftArsredovisningForetradareTuple', 'Anna', 'Ek', 'Styrelseledamot')}</p><p>${signs('t2', 'UnderskriftRevisorspateckningRevisorTuple', 'Rut', 'Revisor', 'Auktoriserad revisor')}</p>`);
    const got2 = offered({ slag: 'iXBRL', ...report2 }, { ...need, orgnr: '559999-9983' });
    same('an iXBRL report of another program\'s: texts in two pieces, this year\'s and not the first, thousands, a loss, a percentage, several depreciation times, and no auditor among the signers', [got2.fields, got2.people], [{
      'bygg-verksamhet': 'Bolaget säljer\nskor i Umeå.\nDet säljer kläder också.', 'bygg-sate': 'Umeå', 'bygg-ar2-netto': '1 200', 'bygg-ar2-resultat': '-80', 'bygg-ar2-soliditet': '45,5', 'bygg-anstallda-fg': '2,5',
      'bygg-avskr-ar-InventarierVerktygInstallationer': '3–10', underskrifter: 'Anna Ek (Styrelseledamot)' }, [{ tilltalsnamn: 'Anna', efternamn: 'Ek', roll: 'Styrelseledamot' }]]);
    const written = (inner, more) => L.textFromIxbrl(`<html xmlns="http://www.w3.org/1999/xhtml" xmlns:ix="${IX}"><head><title>T</title></head><body><p>${number('Nettoomsattning', 'p23', inner, more)}</p></body></html>`).fakta[0].varde;
    same('an amount is read as its format says it is written', [written('1,234,567', 'format="ixt:numdotdecimal"'), written('1,234.50', 'format="ixt:num-dot-decimal"'), written('1.234', 'format="ixt:numdotdecimal"'), written('1.234.567', 'format="ixt:numcommadecimal"'),
      written('1,234', 'format="ixt:numdotdecimal" sign="-" scale="3"'), written('ingen', 'format="ixt:fixed-zero"'), written('12.5'), written('1 234,5'), written('(80)', 'sign="-"'), written('–')],
    [1234567, 1234.5, 1.234, 1234567, -1234000, 0, 12.5, 1234.5, -80, 0]);
    same('and a year with a dash for every figure is one nobody filled in', got2.notes, ['I filens flerårsöversikt har 2022 bara nollor. De hämtas inte.']);
    same('its year is the one its last day is in, wherever that stands among the periods', [L.handlingensAr(report2), L.handlingensAr({ ...report2, fakta: report2.fakta.filter((f) => f.namn !== 'RakenskapsarSistaDag') })], [{ from: '2024-01-01', tom: '2024-12-31' }, { from: '2024-01-01', tom: '2024-12-31' }]);
    /* Word files as other programs and hands make them. */
    const wp = (inner) => `<w:p>${inner}</w:p>`;
    const run = (t) => `<w:r><w:t xml:space="preserve">${t}</w:t></w:r>`;
    const cells = (...inner) => `<w:tr>${inner.map((c) => `<w:tc>${c}</w:tc>`).join('')}</w:tr>`;
    const docx = (inner) => new Uint8Array(X.zipStore([{ name: 'word/document.xml', data: bytes(`<w:document xmlns:w="${W}"><w:body>${inner}</w:body></w:document>`) }]));
    same('a Word file\'s text: tabs and line breaks, two paragraphs in a cell as one, a table within a table, and each table once', (await L.textFromDocx(docx(
      wp(`${run('Flerårs')}${run('översikt')}`) + wp(`<w:r><w:tab/><w:t>2024</w:t></w:r><w:r><w:tab/><w:t>2023</w:t></w:r>`) + wp('') + wp(`${run('en')}<w:r><w:br/></w:r>${run('två')}`)
      + `<w:tbl>${cells(wp(run('Resultat efter')) + wp(run('finansiella poster')), wp(run('5')))}${cells(`${wp(run('i'))}<w:tbl>${cells(wp(run('j')), wp(run('k')))}</w:tbl>`, wp(run('6')))}</w:tbl>` + wp(run('efter'))))).split('\n'),
      ['Flerårsöversikt', '2024\t2023', 'en', 'två', 'Resultat efter finansiella poster\t5', 'i\t6', 'j\tk', 'efter']);
    same('and cells that lie in a frame of Word\'s own', await L.textFromDocx(docx(`<w:tbl>${`<w:sdt><w:sdtContent>${cells(wp(run('a')), wp(run('b')))}</w:sdtContent></w:sdt>`}<w:tr><w:sdt><w:sdtContent><w:tc>${wp(run('c'))}</w:tc></w:sdtContent></w:sdt><w:tc>${wp(run('d'))}</w:tc></w:tr></w:tbl>`)), 'a\tb\nc\td');
    const of = (...lines2) => offered({ ...old, text: lines2.join('\n') }, need).fields;
    const only = (fields, ...ids) => ids.map((id) => fields[id]);
    same('what the business is ends before the seat, on the same line too', only(of('Verksamheten', 'Bolaget säljer skor. Bolaget har sitt säte i Umeå.'), 'bygg-verksamhet', 'bygg-sate'), ['Bolaget säljer skor.', 'Umeå']);
    same('the financial year is no place it was signed at, with nobody\'s name in the file either', only(of('Räkenskapsåret 2024-01-01 - 2024-12-31', 'Umeå den 3 mars 2025', 'Underskrifter på papper'), 'bygg-ort'), ['Umeå']);
    same('nor is the certificate\'s, which has one name under it', only(of('Räkenskapsåret 2024-01-01 - 2024-12-31', 'Fastställelseintyg', 'Solna 2025-04-01', 'Anna Ek', 'Årsredovisning', 'Umeå 2025-03-03', 'Anna Ek', 'Bo Öberg'), 'bygg-ort', 'underskrifter'), ['Umeå', 'Anna Ek, Bo Öberg']);
    same('those who sign in a place each are all there', only(of('Umeå 2025-03-03', 'Anna Ek', 'Styrelseledamot', 'Solna 2025-03-04', 'Bo Öberg', 'Styrelseledamot'), 'bygg-ort', 'underskrifter'), ['Umeå', 'Anna Ek (Styrelseledamot), Bo Öberg (Styrelseledamot)']);
    same('the overview ends where its table does: a later table\'s row is not its own', only(of('\t2024\t2023\t2022', 'Nettoomsättning\t900\t800\t700', 'En kommentar.', 'Soliditet\t1\t2\t3', '\t2024\t2023\t2022', 'Soliditet\t4\t5\t6'), 'bygg-ar2-netto', 'bygg-ar2-soliditet'), ['800', undefined]);
    const staff = (...lines2) => offered({ ...old, text: ['Räkenskapsåret 2024-01-01 - 2024-12-31', ...lines2].join('\n') }, { ...need, fg: { from: '2023-01-01', tom: '2023-12-31' } }).fields['bygg-anstallda-fg'];
    same('the number of employees of the year asked for: by the heading over it, with its first cell empty or left out, and by the report\'s own year where there is none', [
      staff('\t2024-12-31\t2023-12-31', 'Medelantalet anställda\t4\t3'), staff('2024-01-01 - 2024-12-31\t2023-01-01 - 2023-12-31', 'Medelantal anställda\t4\t3'), staff('Medelantalet anställda\t4\t3'),
      only(of('Räkenskapsåret 2024-01-01 - 2024-12-31', 'Medelantalet anställda\t4\t3'), 'bygg-anstallda-fg')[0], only(of('2024-12-31', 'Medelantalet anställda\t4'), 'bygg-anstallda-fg')[0]], ['3', '3', undefined, '4', '4']);
    const wear = (...lines2) => only(of(...lines2), 'bygg-avskr-ar-InventarierVerktygInstallationer', 'bygg-avskr-procent-InventarierVerktygInstallationer');
    same('a depreciation time under a heading of years or per cent, and none where the row has not a cell for each', [wear('Tillgång\tÅr\tProcent per år', 'Inventarier, verktyg och installationer\t5\t20'), wear('År\tProcent', 'Inventarier, verktyg och installationer\t5')], [[undefined, undefined], [undefined, undefined]]);
    same('names of more than two words', ['Anna-Karin von Essen', 'Kim Ek', 'Alex Maria af Berg', 'Bo'].map((n) => Object.values(L.delaNamn(n))), [['Anna-Karin', 'von Essen'], ['Kim', 'Ek'], ['Alex Maria', 'af Berg'], ['', 'Bo']]);
    same('how many shares: only when no other number gives the same amount', ['(200 kronor per aktie) 200 000', '(66,67 kronor per aktie) 200 000', '(0,33 kr per aktie) 100 000', '(200 kronor per aktie)', 'inget'].map((s) => L.antalAktier(s)), [1000, 3000, undefined, undefined, undefined]);
    same('those who sign, the role after the name or under it, and not the heading after them', [L.underskrifter('Uppsala 2026-02-20\nKim Ek, styrelseledamot\nBo Öberg\nVD\nFastställelseintyg\nJag Intygar'), L.underskrifter('ingen ort')],
      [[{ tilltalsnamn: 'Kim', efternamn: 'Ek', roll: 'Styrelseledamot' }, { tilltalsnamn: 'Bo', efternamn: 'Öberg', roll: 'Verkställande direktör' }], []]);
    same('a section ends where the next one begins, and not at a blank inside it', [L.avsnitt('Verksamheten\nEn rad\ntill.\nFlerårsöversikt\nx', 'Verksamheten'), L.avsnitt('Verksamheten: En.\n\nTvå.', 'Verksamheten'), L.avsnitt('x', 'Verksamheten')], ['En rad till.', 'En.', '']);
    const bit = (str, x, y, bredd = str.length * 5) => ({ str, x, y, bredd, grad: 10 });
    same('a PDF\'s loose bits are lines by their height and columns by their gaps', L.raderUr([bit('800', 300, 700), bit('Netto', 50, 700.4), bit('omsättning', 75, 700), bit('år', 129, 700), bit('Under', 50, 680)]), ['Nettoomsättning år\t800', 'Under']);
  }

  done();
})();
