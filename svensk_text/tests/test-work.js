#!/usr/bin/env node
/*
  What svensk_text.html does to the list of subtitles (svensk_text-work.js),
  without a page: the steps that can be taken back, the times moved and
  stretched, subtitles joined and split, a Swedish file laid beside the
  English, and which language a text is in.

      node svensk_text/tests/test-work.js

  Exit status 0 when every check passes.
*/
'use strict';
const path = require('path');
const C = require(path.join(__dirname, '../js/svensk_text-core.js'));
const W = require(path.join(__dirname, '../js/svensk_text-work.js'));

let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`}`);
  if (!ok) failures.push(label);
}

const O = { cps: 17, maxLen: 42, dash: 'nospace' };
// Subtitles of a list: [start, end, English, Swedish], and more to put in each.
const list = (rows, more = {}) => rows.map(([start, end, en, sv = null], i) => ({ n: i + 1, start, end, raw: en, en, sv, mt: sv, by: sv == null ? '' : 'google', why: '', err: '', removed: false, ital: false, pos: '', pieces: null, ...more[i + 1] }));
const says = (cues, ...keys) => cues.map(c => keys.map(k => c[k]));

// --- steps -------------------------------------------------------------------
{
  const p = { cues: list([[0, 1000, 'One.', 'Ett.'], [1000, 2000, 'Two.', 'Två.'], [2000, 3000, 'Three.', 'Tre.']]) }, first = JSON.stringify(p.cues);
  const st = W.step(p, 'an edit', [2], () => { p.cues[1].sv = 'Tvåan.'; p.cues[1].by = 'you'; p.cues[1].ok = 'Tvåan.'; });
  check('a step is what changed, and in which subtitles', st, { label: 'an edit', items: [{ n: 2, from: { sv: 'Två.', by: 'google' }, to: { sv: 'Tvåan.', by: 'you', ok: 'Tvåan.' } }] });
  W.back(p, st);
  check('taken back, everything is as it was, what was not there gone again', [JSON.stringify(p.cues) === first, 'ok' in p.cues[1]], [true, false]);
  W.again(p, st);
  check('and made again', [p.cues[1].sv, p.cues[1].by, p.cues[1].ok], ['Tvåan.', 'you', 'Tvåan.']);
  check('nothing changed is no step', W.step(p, 'nothing', [1, 2], () => { p.cues[0].sv = 'Ett.'; }), null);
  check('a change of what is inside a field is seen', W.step(p, 'inside', [1], () => { p.cues[0].pieces = { 0: 'x' }; }).items.length, 1);
  check('all of them, where none is named', W.step(p, 'all', null, () => { for (const c of p.cues) c.why = '!'; }).items.map(x => x.n), [1, 2, 3]);

  const was = JSON.stringify(p.cues), whole = W.step(p, 'another list', null, () => { p.cues = p.cues.slice(1).map((c, i) => ({ ...c, n: i + 1 })); });
  check('another list in its place is a step of its own kind', [Object.keys(whole), whole.before.length, whole.after.length], [['label', 'before', 'after'], 3, 2]);
  p.cues[0].sv = 'changed since';
  W.back(p, whole);
  check('that has the old list back whole', JSON.stringify(p.cues), was);
  W.again(p, whole);
  check('and the new one as it was then', [p.cues.length, p.cues[0].sv], [2, 'Tvåan.']);
  p.cues[0].sv = 'again';
  W.back(p, whole); W.again(p, whole);
  check('a step is not changed by what is done to the list after it', p.cues[0].sv, 'Tvåan.');
}
{
  const p = { cues: list([[0, 1000, 'One.', 'Ett.'], [1000, 2000, 'Two.', 'Två.']]) }, first = JSON.stringify(p.cues);
  const a = W.step(p, 'the first', [1], () => { p.cues[0].en = 'Won.'; p.cues[0].sv = null; }), b = W.step(p, 'and on with it', [1, 2], () => { p.cues[0].sv = 'Vann.'; p.cues[1].sv = 'Tvåan.'; });
  W.follow(a, b);
  check('a step that goes on with another is part of it', a.items, [{ n: 1, from: { en: 'One.', sv: 'Ett.' }, to: { en: 'Won.', sv: 'Vann.' } }, { n: 2, from: { sv: 'Två.' }, to: { sv: 'Tvåan.' } }]);
  W.back(p, a);
  check('and goes back with it', JSON.stringify(p.cues), first);
  const up = W.step(p, 'the time', [1], () => { p.cues[0].end = 1100; }), down = W.step(p, 'the time', [1], () => { p.cues[0].end = 1000; });
  check('there and back again is nothing', W.follow(up, down).items, []);
}

// --- times ---------------------------------------------------------------------
{
  const cues = list([[1000, 2000, 'a'], [3000, 4000, 'b'], [5000, 6000, 'c']]), before = JSON.stringify(cues);
  check('moved, all of them', says(W.retime(cues, { ms: 500 }).cues, 'start', 'end'), [[1500, 2500], [3500, 4500], [5500, 6500]]);
  check('or from one on', says(W.retime(cues, { ms: -900, from: 2 }).cues, 'start', 'end'), [[1000, 2000], [2100, 3100], [4100, 5100]]);
  check('to the very beginning, and not before it', [W.retime(cues, { ms: -1000 }).cues[0].start, W.retime(cues, { ms: -1001 }).why], [0, 'Subtitle 1 would start before the film does.']);
  check('nor past the one that stays', W.retime(cues, { ms: -2001, from: 2 }).why, 'Subtitle 2 would come before subtitle 1, which stays where it is.');
  check('nothing there to move', W.retime([], { ms: 5 }).why, 'There is no subtitle to move.');
  check('stretched, from one frame rate to another', says(W.retime(cues, { factor: 25 / 23.976 }).cues, 'start', 'end'), [[1043, 2085], [3128, 4171], [5214, 6256]]);
  check('the list it was given is not touched', JSON.stringify(cues), before);

  const line = W.through({ at: 10000, to: 12000 }, { at: 610000, to: 642000 }), at = t => Math.round(t * line.factor + line.ms);
  check('two places far apart set the pace, and both are met', [at(10000), at(610000), line.factor.toFixed(3)], [12000, 642000, '1.050']);
  check('one place, or two close together, only move', [W.through({ at: 10000, to: 12000 }), W.through({ at: 10000, to: 12000 }, { at: 69999, to: 75000 })], [{ factor: 1, ms: 2000 }, { factor: 1, ms: 2000 }]);

  const set = (n, s, e) => { const r = W.setTimes(cues, n, s, e); return r.why || [r.cues[n - 1].start, r.cues[n - 1].end]; };
  check('one subtitle’s own times', set(2, 2500, 4500), [2500, 4500]);
  check('may lie over the next, which some files want', set(2, 3000, 5500), [3000, 5500]);
  check('but it keeps its place and a third of a second', [set(1, -1, 2000), set(2, 3000, 3299), set(2, 3000, 3300), set(2, 999, 4000), set(2, 5001, 6000), set(9, 1, 2)],
    ['It would start before the film does.', 'It has to end at least 0.3 s after it starts.', [3000, 3300], 'It would start before subtitle 1.', 'It would start after subtitle 3.', 'There is no subtitle here.']);
  check('the others are the same ones', W.setTimes(cues, 2, 2500, 4500).cues[0] === cues[0]);
}

// --- joining ----------------------------------------------------------------------
{
  const cues = list([[1000, 2000, 'If you had\ncalled,', 'Om du hade\nringt,'], [2100, 3000, '[door slams]'], [3100, 5000, "we'd be there.", 'hade vi varit där.'], [5100, 6000, 'I know.', 'Jag vet.']],
    { 1: { ok: 'x', why: 'noted' }, 2: { removed: true, en: '', kept: false } });
  const r = W.join(cues, 1, O);
  check('two as one: the text run on, from the start of the first to the end of the second', says([r.cues[0]], 'n', 'start', 'end', 'en', 'sv', 'by'), [[1, 1000, 5000, "If you had called, we'd be there.", 'Om du hade ringt, hade vi varit där.', 'google']]);
  check('the sound description between them goes, and the rest are numbered on', says(r.cues, 'n', 'en'), [[1, "If you had called, we'd be there."], [2, 'I know.']]);
  check('what was said of the old ones does not hold for it', [r.cues[0].ok, r.cues[0].why, r.cues[0].mt], [undefined, '', null]);
  check('the list it was given is not touched', [cues.length, cues[0].sv], [4, 'Om du hade\nringt,']);
  check('as two speakers, a line each', says([W.join(cues, 3, O, true).cues[2]], 'en', 'sv'), [["- we'd be there.\n- I know.", '-hade vi varit där.\n-Jag vet.']]);
  check('the last has nobody to join', W.join(cues, 4, O).why, 'This is the last subtitle.');
  check('who has written one of them has written both', W.join(list([[0, 1000, 'a', 'A.'], [1000, 2000, 'b', 'B.']], { 2: { by: 'you' } }), 1, O).cues[0].by, 'you');

  const two = (a, b, more) => { const x = W.join(list([[0, 2000, ...a], [2100, 4000, ...b]], more), 1, O); return x.why || [x.cues[0].en, x.cues[0].sv, x.cues[0].ital]; };
  check('one that has two speakers already keeps its lines', two(['- Yes.\n- No.', '-Ja.\n-Nej.'], ['Maybe.', 'Kanske.']), ['- Yes.\n- No.\n- Maybe.', '-Ja.\n-Nej.\n-Kanske.', false]);
  check('italics over one of them go inside the text', two(['Hello?', 'Hallå?'], ['Leave a message.', 'Lämna ett meddelande.'], { 2: { ital: true } }), ['Hello? <i>Leave a message.</i>', 'Hallå? <i>Lämna ett meddelande.</i>', false]);
  check('over both they stay outside', two(['Hello.', 'Hej.'], ['Leave a message.', 'Lämna ett meddelande.'], { 1: { ital: true }, 2: { ital: true } })[2], true);
  check('one left empty gives the other’s text alone', two(['Um.', ''], ['No.', 'Nej.']), ['Um. No.', 'Nej.', false]);
  check('not when only one is translated', two(['a', 'A.'], ['b']), 'One of them is not translated yet.');
  check('neither translated is no hindrance', two(['a,'], ['b.']), ['a, b.', null, false]);
  check('seven seconds and not more', [W.pair(...list([[0, 3000, 'a'], [3000, 7000, 'b']]), O).why, W.pair(...list([[0, 3000, 'a'], [3000, 7001, 'b']]), O).why], [undefined, 'Together they would be on screen for 7.0 s. The limit is 7.']);
  check('nor one that is left out', W.pair(cues[0], cues[1], O).why, 'A subtitle that is left out can’t be joined.');
  check('the next one is the next that is there', [W.nextTo(cues, 1).n, W.nextTo(cues, 4)], [3, null]);
}

// --- splitting --------------------------------------------------------------------
{
  const cut = (row, more) => { const r = W.split(list([row, [90000, 91000, 'after']], { 1: more }), 1, O); return r.why || r.cues; };
  const talk = cut([1000, 5000, '- Where is he?\n- In Rome.', '-Var är han?\n-I Rom.']);
  check('two speakers, one each, without their hyphens', says(talk.slice(0, 2), 'n', 'en', 'sv'), [[1, 'Where is he?', 'Var är han?'], [2, 'In Rome.', 'I Rom.']]);
  check('the time shared out by the length of the text, two frames between', [talk[0].start, talk[1].end, talk[1].start - talk[0].end, talk[0].end - talk[0].start > talk[1].end - talk[1].start], [1000, 5000, 84, true]);
  check('and the rest numbered on', talk[2].n, 3);
  check('where a sentence ends', says(cut([0, 4000, 'I was at home. Nobody saw me there.', 'Jag var hemma. Ingen såg mig där.']).slice(0, 2), 'sv'), [['Jag var hemma.'], ['Ingen såg mig där.']]);
  const lean = cut([0, 4000, '<i>I was at home. Nobody saw me there.</i>', '<i>Jag var hemma. Ingen såg mig där.</i>']);
  check('a tag open over the division is closed and opened again', says(lean.slice(0, 2), 'sv'), [['<i>Jag var hemma.</i>'], ['<i>Ingen såg mig där.</i>']]);
  const uneven = cut([0, 2000, '- No.\n- I have never in all my life seen anything like it.', '-Nej.\n-Jag har aldrig i hela mitt liv sett något liknande.']);
  check('each long enough to be seen', uneven[0].end - uneven[0].start, 833);
  check('not translated yet, the English is divided', says(cut([0, 4000, 'I was at home. Nobody saw me there.']).slice(0, 2), 'en', 'sv'), [['I was at home.', null], ['Nobody saw me there.', null]]);
  check('not in 1.1 seconds, not one word, not one that is left out', [cut([0, 1100, 'a b', 'A b']), cut([0, 4000, 'Yes.', 'Ja.']), cut([0, 4000, 'a b', 'A b'], { removed: true })],
    ['It is on screen for 1.1 s, which is too short to split.', 'One word can’t be split.', 'There is no subtitle here to split.']);
  const whole = list([[1000, 5000, 'Where is he? In Rome.', 'Var är han? I Rom.']]), back = W.join(W.split(whole, 1, O).cues, 1, O).cues[0];
  check('split and joined again it is what it was', [back.start, back.end, back.en, back.sv], [1000, 5000, 'Where is he? In Rome.', 'Var är han? I Rom.']);
}

// --- a Swedish file beside the English ------------------------------------------------
{
  const en = list([[1000, 2500, 'Where were you?'], [2600, 4000, 'At home,'], [4100, 5500, 'all night.'], [9000, 10000, 'Oh.'], [12000, 13500, 'So he says.']]);
  const sv = [{ start: 1100, end: 2600, raw: 'Var var du?' }, { start: 2700, end: 5600, raw: '{\\an8}<i>Hemma,\nhela natten.</i>' }, { start: 7000, end: 8000, raw: 'Text: K. Karlsson' }, { start: 12100, end: 13400, raw: 'So he says.' }];
  const r = W.beside(en, sv);
  check('each English one beside the Swedish it shares the most time with', says(r.cues, 'n', 'raw', 'sv', 'by'), [
    [1, 'Where were you?', 'Var var du?', 'file'], [2, 'At home,\nall night.', 'Hemma,\nhela natten.', 'file'], [3, '', 'Text: K. Karlsson', 'file'], [4, 'Oh.', null, ''], [5, 'So he says.', null, '']]);
  check('at the Swedish file’s times, its italics and its place kept', says([r.cues[1]], 'start', 'end', 'ital', 'pos'), [[2700, 5600, true, '{\\an8}']]);
  check('how many found their English', [r.both, r.only], [3, 1]);
  const off = W.beside(list([[1000, 2000, 'A b.'], [3000, 4000, 'C d.']]), [{ start: 60000, end: 61000, raw: 'Ä ö.' }]);
  check('of two different films none does', [off.both, off.only, off.cues.length], [0, 1, 3]);
  check('one that starts with it but shares no time still counts', W.beside(list([[1000, 1200, 'Hey you.']]), [{ start: 1300, end: 2000, raw: 'Hör du.' }]).both, 1);
}

// --- which language ---------------------------------------------------------------------
{
  const says_ = { en: 'I don’t know what you mean. She was here with you, and that is all I have to say.', sv: 'Jag vet inte vad du menar. Hon var här med dig, och det är allt jag har att säga.',
    da: 'Jeg ved ikke, hvad du mener. Hun var her med dig, og det er alt, hvad jeg har at sige.', de: 'Weißt du, wo ich war? Ich habe den ganzen Abend hier gewartet, aber es ist keiner gekommen.', nl: 'Ik weet niet wat je bedoelt. Ze was hier met jou, en dat is alles wat ik te zeggen heb.' };
  check('English and Swedish are known, their neighbours are neither', Object.fromEntries(Object.entries(says_).map(([k, t]) => [k, W.language([t])])), { en: 'en', sv: 'sv', da: '', de: '', nl: '' });
  check('over a whole file too', [W.language(Array(20).fill(says_.sv)), W.language(Array(20).fill(says_.da)), W.language(Array(20).fill(says_.en))], ['sv', '', 'en']);
  check('nothing says nothing', [W.language([]), W.language(['12:30', '♪'])], ['', '']);
  check('the sample is English', W.language(C.parseSubtitles(C.SAMPLE_SRT).map(c => c.raw)), 'en');
}

console.log(`\n${checks - failures.length} of ${checks} checks passed`);
if (failures.length) {
  console.log('FAILED:\n  ' + failures.join('\n  '));
  process.exitCode = 1;
}
