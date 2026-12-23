#!/usr/bin/env node
/*
  The subtitle work of svensk_text.html, without a page and without a
  translator: reading .srt, .vtt and .ass, leaving out what subtitles for the
  deaf carry, the English made ready for the translator, the Swedish put back
  over the subtitles and mended, the names it lost, when each subtitle comes
  and goes, the check of every subtitle, and the file that is saved.

      node svensk_text/tests/test-core.js

  Exit status 0 when every check passes.
*/
'use strict';
const path = require('path');
const C = require(path.join(__dirname, '../js/svensk_text-core.js'));

let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`}`);
  if (!ok) failures.push(label);
}

const O = { cps: 17, maxLen: 42, dash: 'nospace', extend: true, sdh: 'remove', fillers: true, encoding: 'utf8bom' };

// --- reading subtitle files -------------------------------------------------
const parsed = C.parseSubtitles(C.SAMPLE_SRT);
check('the sample has 24 subtitles', parsed.length, 24);
check('times in milliseconds', [parsed[1].start, parsed[1].end], [2800, 5100]);
check('a subtitle keeps its lines', parsed[3].raw, "- At two in the morning?\n- I'm sorry, okay?");
{
  const s = '﻿1\r\n00:00:01,000 --> 00:00:02,000\r\nHello\r\n2\r\n00:00:03,000 --> 00:00:04,500\r\nWorld\r\n\r\n\r\n3\r\n00:00:05,000 --> 00:00:06,000 X1:10 X2:20\r\nLast line\r\n';
  const r = C.parseSubtitles(s);
  check('CRLF, a BOM, a missing blank line and coordinates after the time', r.map(x => x.raw), ['Hello', 'World', 'Last line']);
}
{
  const r = C.parseSubtitles('WEBVTT\n\nNOTE a note\n\nid-1\n00:01.000 --> 00:02.500 align:start\n<v Roger>Hi there\n\n01:00:00.000 --> 01:00:01.000\n<c.yellow>Yes</c>');
  check('a line with a blank in it does not end a WebVTT subtitle, an empty one does', C.parseSubtitles('WEBVTT\n\n00:01.000 --> 00:02.000\n \nHi\n\nid-2\n00:03.000 --> 00:04.000\nYou').map(c => c.raw), ['Hi', 'You']);
  check('WebVTT: short times, cue settings, notes and ids', [r.length, r[0].start, r[0].end, r[1].start], [2, 1000, 2500, 3600000]);
  check('WebVTT voice and class tags go', [C.normalizeCue(r[0].raw).text, C.normalizeCue(r[1].raw).text], ['Hi there', 'Yes']);
}
{
  const r = C.parseSubtitles('1\n00:00:01,000 --> 00:00:02,000\nOne line\n\nand one after a blank\n\n2\n00:00:03,000 --> 00:00:04,000\n\n3\n00:00:05,000 --> 00:00:06,000\n<i></i>\n\n4\n00:00:07,000 --> 00:00:08,000\nLast');
  check('.srt: a blank line inside the text is the subtitle’s, and one without text is none', r.map(x => x.raw), ['One line\nand one after a blank', 'Last']);
  check('.vtt: there a blank line ends it', C.parseSubtitles('WEBVTT\n\n00:01.000 --> 00:02.000\nOne\n\nNOTE two\n\n00:03.000 --> 00:04.000\nNext').map(x => x.raw), ['One', 'Next']);
}
{
  const ass = (format, ...lines) => ['[Script Info]', 'ScriptType: v4.00+', '', '[V4+ Styles]', 'Format: Name, Fontname', 'Style: Default,Arial', '', '[Events]', format, ...lines, '', '[Fonts]', 'fontname: x'].join('\r\n');
  const F = 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text';
  const r = C.parseSubtitles(ass(F, 'Dialogue: 0,0:00:04.00,0:00:05.25,Top,,0,0,0,,{\\an8\\i1}On the radio{\\i0} now', 'Dialogue: 0,0:00:01.50,0:00:03.00,Default,Ann,0,0,0,,Hello, you.\\NAre you\\hthere?',
    'Dialogue: 1,0:00:01.50,0:00:03.00,Default,Ann,0,0,0,,Hello, you.\\NAre you\\hthere?', 'Dialogue: 0,0:00:06.00,0:00:07.00,Default,,0,0,0,,{\\p1}m 0 0 l 100 0 100 100{\\p0}', 'Comment: 0,0:00:08.00,0:00:09.00,Default,,0,0,0,,not said',
    'Dialogue: 0,0:00:10.00,0:00:11.00,Default,,0,0,0,,{\\i1\\blur2}Left open'));
  check('.ass: the text with its commas, its lines, its italics and its place; not what is drawn, a comment, or a second layer', r,
    [{ start: 4000, end: 5250, raw: '{\\an8}<i>On the radio</i> now' }, { start: 1500, end: 3000, raw: 'Hello, you.\nAre you there?' }, { start: 10000, end: 11000, raw: '<i>Left open</i>' }]);
  check('.ssa: its fields are what its Format line says', C.parseSubtitles(ass('Format: Marked, Start, End, Style, Name, Text', 'Dialogue: Marked=0,0:00:01.00,1:00:02.50,Default,Ann,Yes, please.')), [{ start: 1000, end: 3602500, raw: 'Yes, please.' }]);
}
check('UTF-8', C.decodeBytes(new TextEncoder().encode('Hej på dig')), 'Hej på dig');
check('Windows-1252 when it is not UTF-8', C.decodeBytes(Uint8Array.from([0x48, 0xE5, 0x6C])), 'Hål');
check('UTF-16 with a BOM', C.decodeBytes(new Uint8Array(Buffer.from('﻿Hej', 'utf16le'))), 'Hej');
{
  const n = C.normalizeCue('{\\an8}<i>Hello\nthere</i>');
  check('a position tag and italics over the whole subtitle are taken out and remembered', [n.pos, n.ital, n.text], ['{\\an8}', true, 'Hello\nthere']);
  check('font tags go, tag case is evened', C.normalizeCue('<font color="#ffff00">Hi</font> <I>you</I>').text, 'Hi <i>you</i>');
  check('what a web page writes with an ampersand is read', C.normalizeCue('Tom &amp; Jerry &lt;3 &#39;n&#39;&nbsp;more &gt;&gt;').text, "Tom & Jerry <3 'n' more >>");
  check('every line in italics is the whole subtitle in italics', C.normalizeCue('<i>one</i>\n<i>two</i>').ital, true);
}

// --- what subtitles for the deaf carry ---------------------------------------
for (const [a, b] of [
  ['[door slams]', ''],
  ["(SIGHS) You sold Dad's car?", "You sold Dad's car?"],
  ['JOHN: Hello there.', 'Hello there.'],
  ['- MAN #2: Hey!\n- WOMAN: What?', '- Hey!\n- What?'],
  ['- [gasps]\n- What was that?', 'What was that?'],
  ['♪ ♪', ''],
  ['♪ Happy birthday to you ♪', '♪ Happy birthday to you ♪'],
  ['Meet me at 3:30.', 'Meet me at 3:30.'],
  ['I: am fine', 'I: am fine'],
  ['DR. SMITH (ON TV): The results are in.', 'The results are in.'],
  ['<i>[man on radio] Breaking news.</i>', '<i>Breaking news.</i>'],
  ['Man: Wait!', 'Wait!'],
  ['Woman on TV: Now the weather.', 'Now the weather.'],
  ['Hope: Wait!', 'Hope: Wait!'],
  ['>> Where is he? >> In here.', '- Where is he?\n- In here.'],
  ['>> Thank you.', 'Thank you.'],
]) check(`sound description: ${JSON.stringify(a)}`, C.cleanSDH(a), b);
{
  const labels = C.speakerLabels(['Hope: You know.', '- Will: What?\n- Hope: That.', 'Will: No.', '<i>Hope: Yes.</i>', 'Will: Oh.', 'Listen: it works.', 'Listen: again.', 'Listen: and again.', 'Anna: once.', 'Bo: once.', 'Bo: twice.', 'My dear: a', 'My dear: b', 'My dear: c']);
  check('names before a colon three times or more say who speaks; "Listen:" does not', [...labels], ['Hope', 'Will']);
  check('and are left out where they do', [C.cleanSDH('Hope: Wait!', labels), C.cleanSDH('Anna: Wait!', labels), C.cleanSDH('- Will: Yes.\n- Hope: No.', labels)], ['Wait!', 'Anna: Wait!', '- Yes.\n- No.']);
}

// --- captions that roll ----------------------------------------------------------
{
  // YouTube's: the line before over the one being said, whose words have times, and a moment with the new one alone.
  const tube = C.parseSubtitles(`WEBVTT\nKind: captions\nLanguage: en\n\n${[['00:01.000', '00:03.000', ' ', 'so<00:01.500><c> hello</c><00:02.000><c> everyone</c>'], ['00:03.000', '00:03.010', 'so hello everyone', ' '],
    ['00:03.010', '00:05.000', 'so hello everyone', 'welcome<00:04.000><c> back</c>'], ['00:05.000', '00:05.010', 'welcome back', ' '], ['00:05.010', '00:07.000', 'welcome back', 'yeah'], ['00:07.000', '00:07.010', 'yeah', ' '],
    ['00:07.010', '00:09.000', 'yeah', 'yeah'], ['00:09.000', '00:09.010', 'yeah', ' ']].map(([a, b, ...l]) => `${a} --> ${b} align:start position:0%\n${l.join('\n')}`).join('\n\n')}\n`);
  check('captions that roll, as YouTube has them: each line once, for as long as it is the last', tube.map(c => [c.start, c.end, c.raw]),
    [[1000, 3010, 'so hello everyone'], [3010, 5010, 'welcome back'], [5010, 7010, 'yeah'], [7010, 9010, 'yeah']]);
  const lines = ['ONE.', 'TWO.', 'THREE.', 'FOUR.', 'FIVE.', 'SIX.', 'SEVEN.'], live = lines.map((l, i) => ({ start: i * 1000, end: i * 1000 + 1000, raw: lines.slice(Math.max(0, i - 2), i + 1).join('\n') }));
  check('and as live television has them, three lines at a time', C.unroll(live).map(c => c.raw), lines);
  const film = ['No.', 'No.', 'I said no.', '- No.\n- Yes.', '- Yes.\n- Go home.', 'Go home.', 'Now.', 'Please.', 'Go.'].map((raw, i) => ({ start: i * 2000, end: i * 2000 + 1500, raw }));
  check('a film where somebody says a thing twice is as it was', C.unroll(film) === film);
  const few = live.slice(0, 5);
  check('and so are a few subtitles that are alike', C.unroll(few) === few);
}

// --- what is not from the film -----------------------------------------------------
check('adverts, and who made the subtitles', ['Subtitles by somebody', 'www.example.com', 'Visit us at http://example.co.uk/today', 'Sync and corrections by n17\nwww.example.com', '-= Synced & corrected by nobody =-', 'Downloaded from\nEXAMPLE.MX', 'Please rate this subtitle at https://example.org/x1',
  'Support us and become a VIP member\nat Example-Subtitles.org', '<i>Captioned by the Institute</i>', 'English subtitles: J. Smith', '♪ Captions by EXAMPLE ♪'].filter(t => !C.isAdvert(t)), []);
check('are not what somebody says', ['It was translated by monks.', 'Correction: it was Tuesday.', 'I bought it on eBay.com.', 'We saw the movie.Net worth?', 'Subtitles? By whom?', 'I need subtitles to follow it.', 'We downloaded it.', 'By the way, stand by.', '[door slams]',
  'Are there subtitles for this movie, by any chance?'].filter(C.isAdvert), []);

// --- a file all in capitals ----------------------------------------------------
{
  // Enough before the lines that are looked at for the file to be known by, and long before them.
  const before = Array.from({ length: 4 }, (_, i) => ({ raw: 'THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG.', start: i * 3000, end: i * 3000 + 2000 }));
  const low = (...raws) => (C.ordinaryLetters([...before, ...raws.map((raw, i) => ({ raw, start: 100000 + i * 2100, end: 102000 + i * 2100 }))]) || []).slice(before.length);
  for (const [what, a, b] of [
    ['a sentence begins with a capital and goes on without',
      ['WE LEFT AT', 'THREE. IT RAINED.', "- WHO'S HE?\n- MY SON.", 'WELL... SO WHAT?', 'I THOUGHT...', 'AND THEN', '...IT CAME.', 'HE SAID, "COME HERE."', '4 MEN CAME.'],
      ['We left at', 'three. It rained.', "- Who's he?\n- My son.", 'Well... so what?', 'I thought...', 'And then', '...it came.', 'He said, "Come here."', '4 men came.']],
    ['a hyphen that opens a line is a new speaker, a dash is not, nor is a new line', ['WHERE ARE\nYOU GOING', '-- WITH HIM?', '>> HOME', '- NOW\n- YES'], ['Where are\nyou going', '-- with him?', '>> Home', '- Now\n- Yes']],
    ['I, what is said letter by letter, and numerals keep theirs', ["I'M ON TV, AREN'T I?", "I-I'LL CALL THE FBI AT 10 P.M.", 'IN THE 1950S, MI6 KNEW OF WORLD WAR II.'], ["I'm on TV, aren't I?", "I-I'll call the FBI at 10 P.M.", 'In the 1950s, MI6 knew of world war II.']],
    ['a title gives a name away, here and everywhere', ['MR. LOREN CALLED.', "IT'S FOR LOREN'S WIFE.", "MRS. O'BRIEN AND DR MCCARTHY, SIR.", "WE SAW O'BRIEN AT 9 O'CLOCK."], ['Mr. Loren called.', "It's for Loren's wife.", "Mrs. O'Brien and Dr McCarthy, sir.", "We saw O'Brien at 9 o'clock."]],
    ['but not a word that is as good a word', ['MR. AND MRS. LOREN ARE HERE.', 'YOU AND I KNOW DR. NO.', 'OH, NO. MR. WHITE!', 'THE WHITE HOUSE IS WHITE.'], ['Mr. and Mrs. Loren are here.', 'You and I know Dr. No.', 'Oh, no. Mr. White!', 'The white house is white.']],
    ['a label of who speaks stays, and its name is a name', ['ROGER: HELLO.', 'ROGER: YES.', 'ROGER: IT WAS', 'ROGER: ME. ASK ROGER.', 'MAN ON RADIO: THE NEWS.'], ['ROGER: Hello.', 'ROGER: Yes.', 'ROGER: It was', 'ROGER: Me. Ask Roger.', 'MAN ON RADIO: The news.']],
    ['one that is there once is one where others are, "Listen:" is not', ['ROGER: HI.', 'ROGER: YES.', 'ROGER: NO.', 'OFFICER: YOUR NAME?', 'LISTEN: GO.', 'HE SAID', 'NOTHING: NOT A WORD.'], ['ROGER: Hi.', 'ROGER: Yes.', 'ROGER: No.', 'OFFICER: Your name?', 'Listen: go.', 'He said', 'nothing: not a word.']],
    ['and where there are none it is what somebody says', ['GOOD NEWS: HE LIVES.'], ['Good news: he lives.']],
    ['"Will:" and "you will"', ['WILL: I WILL GO.', 'WILL: YOU WILL.', 'WILL: SO WILL HE.'], ['WILL: I will go.', 'WILL: You will.', 'WILL: So will he.']],
    ['a sound description is small, and what is said goes on around it', ['[DOOR SLAMS]\nWHO IS IT?', 'I [SIGHS] KNOW', '(LAUGHING)', 'HIM. (I DO. I DO.)', '(LAUGHING)', 'WE DO.', '♪ OH, MY LOVE ♪'], ['[door slams]\nWho is it?', 'I [sighs] know', '(laughing)', 'him. (I do. I do.)', '(laughing)', 'We do.', '♪ Oh, my love ♪']],
    ['tags are left as they are', ['<i>I WENT</i>', '<i>HOME.</i> <b>YOU?</b>'], ['<i>I went</i>', '<i>home.</i> <b>You?</b>']],
  ]) check(`all capitals: ${what}`, low(...a), b);
  check('after a long pause a new sentence begins', C.ordinaryLetters([...before, { raw: 'WE WENT', start: 20000, end: 22000 }, { raw: 'HOME', start: 24500, end: 26000 }, { raw: 'AND SLEPT', start: 28501, end: 30000 }]).slice(4), ['We went', 'home', 'And slept']);
  check('a file in ordinary letters is not touched, with some capitals in it either, nor one too short to tell', [
    C.ordinaryLetters(parsed), C.ordinaryLetters([...before, ...before.map(c => ({ ...c, raw: 'The quick brown fox jumps over the dog.' }))]), C.ordinaryLetters([before[0]])], [null, null, null]);

  // The sample scene in capitals, and what of it does not come back as it was.
  const as = raws => parsed.map((c, i) => ({ ...c, raw: C.normalizeCue(raws ? raws[i] : c.raw).text }));
  const loud = as(parsed.map(c => c.raw.toUpperCase())), back = loud.map((c, i) => ({ ...c, raw: C.ordinaryLetters(loud)[i] })), words = s => s.split(/\s+/);
  check('the sample in capitals comes back but for names that nothing gives away', as().flatMap((c, i) => words(c.raw).filter((w, k) => w !== words(back[i].raw)[k])), ['Carter.', 'Will?', '(SIGHS)', "Dad's", 'Hope.', 'Will.']);
  const units = cues => C.buildUnits(cues.map((c, i) => ({ ...c, n: i + 1, en: C.cleanSDH(c.raw) })), O).map(u => u.text.toLowerCase());
  check('and its sentences go over the same subtitles', units(back), units(as()));
}

// --- the English made ready ---------------------------------------------------
for (const [a, b] of [
  ['Um, well, you know... I got held up at work.', 'I got held up at work.'],
  ["That the company you've been killing yourself for is being sold for, like, two billion dollars", "That the company you've been killing yourself for is being sold for two billion dollars"],
  ['Do you know what I mean?', 'Do you know what I mean?'],
  ["I-I-I don't know.", "I don't know."],
  ['W-What?', 'What?'],
  ["Well, that's that.", "That's that."],
  ['So, uh, where were we?', 'Where were we?'],
  ['You know, I like you.', 'I like you.'],
  ['I like you, you know?', 'I like you.'],
  ['Uh...', ''],
  ['Er, hello?', 'Hello?'],
  ['Her umbrella is here.', 'Her umbrella is here.'],
  ['It was, like, huge.', 'It was huge.'],
  ['Th-that is mine.', 'That is mine.'],
  ['He has a yo-yo.', 'He has a yo-yo.'],
  ['Only so-so, ha-ha.', 'Only so-so, ha-ha.'],
]) check(`filler: ${JSON.stringify(a)}`, C.preClean(a), b);

const cues = parsed.map((c, i) => {
  const nc = C.normalizeCue(c.raw), en = C.cleanSDH(nc.text);
  return { n: i + 1, start: c.start, end: c.end, raw: nc.text, en, ital: nc.ital, pos: nc.pos, removed: !en, sv: null };
});
const units = C.buildUnits(cues, { fillers: true });
check('the sample is 23 sentences', units.length, 23);
check('two of them run over two subtitles: 6 and 7, 15 and 16', units.filter(u => u.parts.length > 1).map(u => u.parts.map(p => p.n)), [[6, 7], [15, 16]]);
check('every sentence is either in Google’s sample output or in the phrasebook',
  units.filter(u => u.text && !C.phrasebook(u.text) && !(u.text in C.SAMPLE_GOOGLE)).map(u => u.text), []);
{
  const kept = C.buildUnits(cues.map(c => ({ ...c, en: c.raw, removed: !c.raw })), { fillers: true });
  check('with the sound descriptions translated, 24 sentences, all in Google’s sample output or the phrasebook',
    [kept.length, kept.filter(u => u.text && !C.phrasebook(u.text) && !(u.text in C.SAMPLE_GOOGLE)).map(u => u.text)], [24, []]);
  const u = C.buildUnits([{ n: 1, start: 0, end: 1000, en: 'If you had answered,' }, { n: 2, start: 1100, end: 2000, en: '[door slams]' },
    { n: 3, start: 2100, end: 3000, en: "we wouldn't have driven." }], { fillers: true });
  check('a sound description kept in mid-sentence is a sentence of its own', u.map(x => x.text), ['If you had answered,', '[door slams]', "we wouldn't have driven."]);
}
check('what looks like a filler and is in the phrasebook stays whole', C.buildUnits([{ n: 1, start: 0, end: 1000, en: 'Well, well.' }], { fillers: true }).map(u => [u.text, C.phrasebook(u.text)]), [['Well, well.', 'Ser man på.']]);
check('a sentence ending in a comma goes on', C.continues('If you go,', 'I go too.', 300), true);
check('one that trails off goes on into "..."', C.continues('I was going to...', '...say something.', 300), true);
check('but not into a new sentence', C.continues('I was going to...', 'Never mind.', 300), false);
check('nor across a pause of three seconds', C.continues('and then the', 'car stopped.', 3000), false);
check('nor after a full stop', C.continues('He said.', 'and left.', 100), false);
check('nor without punctuation into a capital', C.continues('Hello', 'How are you?', 300), false);
{
  const u = C.buildUnits([{ n: 1, start: 0, end: 1000, en: '- Hi.\n- Hello.' }, { n: 2, start: 1100, end: 2000, en: 'Fine.' }], { fillers: true });
  check('each speaker’s line is a sentence of its own', u.map(x => x.text), ['Hi.', 'Hello.', 'Fine.']);
}
check('sentences, with Dr. and Mr. not ending one', [C.splitSentences('Dr. Patel? Are you sick?'), C.splitSentences("Hi, this is Dr. Patel's office calling for Mr. William Carter.").length], [['Dr. Patel?', 'Are you sick?'], 1]);
{
  const names = C.collectNames(cues);
  check('names: the capitals in mid-sentence, not a greeting', [...names].sort(), ['Carter', 'Dr', 'Hope', 'Mr', 'Mrs', 'Ms', 'Patel', 'Will', 'William']);
  check('a name on its own is not sent to the translator', ['Will!', 'Dr. Patel?', 'Dad!', 'Where is Will?'].map(s => C.isNamesOnly(s, names)), [true, true, false, false]);
  check('nor is one a word with a Swedish of its own a name', C.isNamesOnly('Judge!', new Set(['Judge'])), false);
}

// --- the Swedish put back ------------------------------------------------------
{
  const u67 = units.find(u => u.parts[0].n === 6), u1516 = units.find(u => u.parts[0].n === 15);
  check('one sentence divided where Google itself would break it',
    C.splitForParts('Om du hade svarat i telefonen bara en enda gång hade vi inte behövt köra åtta mil för att leta efter dig.', u67.parts.map(p => C.visLen(p.clean))),
    ['Om du hade svarat i telefonen bara en enda gång', 'hade vi inte behövt köra åtta mil för att leta efter dig.']);
  check('a dash at the break goes',
    C.splitForParts('Att företaget du har slitit ihjäl dig för säljs för två miljarder dollar – och att du inte får någonting.', u1516.parts.map(p => C.visLen(p.clean))),
    ['Att företaget du har slitit ihjäl dig för säljs för två miljarder dollar', 'och att du inte får någonting.']);
  const three = 'Jag tänkte att vi kunde åka till stugan i helgen, om du vill, och bada i sjön.';
  const r = C.splitForParts(three, [20, 15, 25]);
  check('three ways, in order, nothing lost', [r.length, r.join(' ') === three, r.every(Boolean)], [3, true, true]);
}
check('a good two-line break is kept', C.rebreak('hade vi inte kört åtta mil\nför att hitta dig.', 42), 'hade vi inte kört åtta mil\nför att hitta dig.');
check('a long line is broken within the limit', C.rebreak('Jag trodde att du skulle komma hem tidigare i kväll, men du gjorde inte det.', 42).split('\n').every(l => C.visLen(l) <= 42), true);
check('not after a preposition', /\s(i|på|och)\n/.test(C.rebreak('Hon har bott i Stockholm i många år och tänker aldrig flytta.', 42)), false);
check('nor between a number and what it counts', C.rebreak('hade vi inte behövt köra åtta mil för att leta efter dig.', 42), 'hade vi inte behövt köra\nåtta mil för att leta efter dig.');
check('two speakers keep a line each', C.rebreak('-Kommer du?\n-Ja.', 42), '-Kommer du?\n-Ja.');
check('speaker hyphens, one ellipsis character', C.polish('- Kommer du?\n– Ja...', O), '-Kommer du?\n-Ja…');
check('or with a space', C.polish('-Kommer du?\n-Ja.', { ...O, dash: 'space' }), '- Kommer du?\n- Ja.');
check('straight quotes', C.polish('Han sa ”hej”.', O), 'Han sa "hej".');
for (const [a, b] of [["I'm sorry.", 'Förlåt.'], ['Sorry?', 'Ursäkta?'], ['Hey!', 'Hallå!'], ['Hey.', 'Hej.'], ['What the hell?!', 'Vad fan?'], ['Okay...', 'Okej…'],
  ["Let's just call it a night.", 'Nu räcker det för i kväll.'], ['Oh, my God.', 'Herregud.'], ['Thank you, Will.', null], ['Mom?', 'Mamma?']]) {
  check(`phrasebook: ${a}`, C.phrasebook(a), b);
}
for (const [sv, en, want] of [
  ['Jag är ledsen, okej?', "I'm sorry, okay?", 'Förlåt, okej?'],
  ['Jag är ledsen för din förlust.', "I'm sorry for your loss.", 'Jag är ledsen för din förlust.'],
  ['Eventuellt måste du berätta.', "Eventually you'll have to tell.", 'Till slut måste du berätta.'],
  ['Det kostar två biljoner dollar.', 'It costs two billion dollars.', 'Det kostar två miljarder dollar.'],
  ['Vi körde 50 mil.', 'We drove 50 miles.', 'Vi körde 80 km.'],
  ['Vi körde femtio mil.', 'We drove fifty miles.', 'Vi körde 80 km.'],
  ['Vi körde åttio mil.', 'We drove eighty miles.', 'Vi körde 130 km.'],
  ['Vi körde fem mil.', 'We drove fifty miles.', 'Vi körde 80 km.'],
  ['Det är två mil dit.', "It's two miles away.", 'Det är 3 km dit.'],
  ['Vi körde åtta mil.', 'We drove fifty miles.', 'Vi körde åtta mil.'],
  ['Vi körde 50 km.', 'We drove 50 miles.', 'Vi körde 80 km.'],
  ['Hej killar!', 'Hey, guys!', 'Hej allihop!'],
  ['Åh min Gud!', 'Oh my God!', 'Herregud!'],
  ['Jag har 3 barn och 12 katter.', 'I have 3 kids and 12 cats.', 'Jag har tre barn och 12 katter.'],
  ['3 dagar kvar.', '3 days left.', 'Tre dagar kvar.'],
  ['Vi ses <3', 'See you <3', 'Vi ses <3'],
  ['Kom kl. 3 den 5 maj.', 'Come at 3 on May 5.', 'Kom kl. 3 den 5 maj.'],
  ['Det kostar 10 000 kronor.', 'It costs 10,000 kronor.', 'Det kostar 10 000 kronor.'],
  ['Ses vid 3:30.', 'See you at 3:30.', 'Ses vid 3.30.'],
  ['Prata med Dr. Patel och Mr. Smith.', 'Talk to Dr. Patel and Mr. Smith.', 'Prata med dr Patel och mr Smith.'],
  ['Dr. Patel? Är du sjuk?', 'Dr. Patel? Are you sick?', 'Dr Patel? Är du sjuk?'],
  ['Det kostar $50.', 'It costs $50.', 'Det kostar 50 dollar.'],
  ['Äh, jag vet inte.', "Uh, I don't know.", 'Jag vet inte.'],
  ['Han körde i 70 mph.', 'He was doing 70 mph.', 'Han körde i 115 km/h.'],
  ['Den är 30 fot lång.', 'It is 30 feet long.', 'Den är 9,1 meter lång.'],
  ['Fråga herr Loren.', 'Ask Mr. Loren.', 'Fråga mr Loren.'],
  ['Fråga herrn där borta.', 'Ask the gentleman over there.', 'Fråga herrn där borta.'],
  ['Hon är tjugofem år.', 'She is twenty-five.', 'Hon är 25 år.'],
  ['Tjugofem år.', 'Twenty-five years.', 'Tjugofem år.'],
  ['Ses vid tolv.', 'See you at twelve.', 'Ses vid tolv.'],
  ['Två av tolv.', 'Two of twelve.', 'Två av tolv.'],
  ['Kom idag eller imorgon.', 'Come today or tomorrow.', 'Kom i dag eller i morgon.'],
]) check(`mended: ${sv}`, C.postFix(sv, en, []), want);
{
  const notes = [];
  check('what was mended is noted', [C.postFix('Fråga herr Loren om 50 mil.', 'Ask Mr. Loren about 50 miles.', notes), notes.length > 0, notes.every(n => typeof n === 'string' && n)], ['Fråga mr Loren om 80 km.', true, true]);
  check('for who has asked for the fillers they stay', C.postFix('Äh, jag vet, typ, inte.', "Uh, I, like, don't know.", [], true), 'Äh, jag vet, typ, inte.');
}
for (const [sv, en, want] of [
  ['fortsätt.', 'Go on.', 'Fortsätt.'],
  ['STOPP.', 'Stop.', 'Stopp.'],
  ['JA, MR LOREN.', 'Yes, Mr Loren.', 'Ja, Mr Loren.'],
  ['FBI!', 'FBI, open up!', 'FBI!'],
  ['STOPP.', 'STOP.', 'STOPP.'],
  ['Det... Det var inte jag.', "It... it wasn't me.", 'Det... det var inte jag.'],
  ['hans bror.', 'his brother.', 'hans bror.'],
]) check(`as the English has it: ${sv}`, C.likeEnglish(sv, en), want);

// --- names the translator took for words ---------------------------------------------
{
  const cue = (n, en, sv, more) => ({ n, start: n * 3000, end: n * 3000 + 2000, en, sv, by: 'google', ...more });
  const film = [cue(1, 'Have you seen Red today?', 'Har du sett Red i dag?'), cue(2, 'I saw Red there.', 'Jag såg Red där.'), cue(3, 'Red, come here at once.', 'Röd, kom hit genast.'), cue(4, 'Is it Friday, Lance?', 'Är det fredag, Lance?'),
    cue(5, 'Poor old Red.', 'Stackars gamla röda.'), cue(6, 'Ask Lance about Friday.', 'Fråga Lans om fredag.'), cue(7, 'We gave it to Red.', 'Vi gav den till honom.', { by: 'you' }), cue(8, 'I trust Lance.', 'Jag litar på Lance.'), cue(9, 'He is at the Embassy.', 'Han är på ambassaden.')];
  const names = C.collectNames(film), lost = C.lostNames(film, names);
  check('a name that stays in most places and is gone in a few was translated there; one that is nowhere is a word, and your own Swedish is yours', [...lost], [[3, ['Red']], [5, ['Red']], [6, ['Lance']]]);
  const over = [cue(1, 'I saw Red there.', 'Jag såg Red där.'), { ...cue(2, 'When Red comes home,', 'När han kommer hem,'), end: 8900 }, cue(3, 'we will all eat.', 'ska Red och vi äta.'), cue(4, 'Red is late.', 'Röd är sen.')];
  check('in a sentence over two subtitles it may be in the other one; in a sentence beside it, it is not', [...C.lostNames(over, new Set(['Red'])).keys()], [4]);
  for (const [en, sv, name, want] of [
    ['Red, come here at once.', 'Röd, kom hit genast.', 'Red', 'Red, kom hit genast.'],
    ['Ask Lance about it.', 'Fråga Lans om det.', 'Lance', 'Fråga Lance om det.'],
    ["You know Noah's welfare.", 'Du känner till Noas välfärd.', 'Noah', 'Du känner till Noahs välfärd.'],
    ['What do you say, Hope?', 'Vad säger du, hoppet?', 'Hope', 'Vad säger du, Hope?'],
    ["-Red's my dog.\n-Please.", '-Röd är min hund.\n-Snälla.', 'Red', '-Red är min hund.\n-Snälla.'],
    ['Rusty, come here.', 'Rostig, kom hit.', 'Rusty', 'Rusty, kom hit.'],
    ['Come here, Rusty!', 'Kom hit, rostig!', 'Rusty', 'Kom hit, Rusty!'],
    ['Poor old Rex.', 'Stackars gamla kungen.', 'Rex', null],
    ['Give it to Rose.', 'Ge den till rosorna.', 'Rose', null],
  ]) check(`put back: ${sv.replace('\n', ' / ')}`, C.putNameBack(en, sv, name), want);
}

// --- when each subtitle comes and goes -----------------------------------------------
{
  const plan = (rows, more) => C.planTimes(rows.map(([start, end, chars], i) => ({ n: i + 1, start, end, en: 'x', sv: 'x'.repeat(chars) })), { ...O, ...more }).map(x => [x.start, x.end]);
  check('one too fast to read stays into the pause after it, for a second at most', plan([[0, 1000, 25], [5000, 6000, 60]]), [[0, 1471], [5000, 7000]]);
  check('not without the rule', plan([[0, 1000, 25], [5000, 6000, 60]], { extend: false }), [[0, 1000], [5000, 6000]]);
  check('two frames before the next, and seven seconds in all', [plan([[0, 1000, 60], [1500, 3000, 5]])[0], plan([[0, 6800, 130]])[0]], [[0, 1416], [0, 7000]]);
  check('one there for a moment stays long enough to be seen', plan([[0, 400, 4]]), [[0, 833]]);
  check('it borrows from the next, which starts that much later', plan([[0, 2000, 38], [2000, 5000, 30]], { borrow: true }), [[0, 2235], [2235, 5000]]);
  check('a quarter of a second and no more', plan([[0, 2000, 60], [2000, 6000, 20]], { borrow: true }), [[0, 2250], [2250, 6000]]);
  check('or from the one before', plan([[0, 3000, 20], [3000, 5000, 38], [5000, 6000, 17]], { borrow: true, extend: false }), [[0, 2765], [2765, 5000], [5000, 6000]]);
  check('or starts earlier, where there is a pause before it', plan([[0, 1000, 5], [2000, 3000, 21], [3084, 4084, 17]], { borrow: true, extend: false }), [[0, 1000], [1765, 3000], [3084, 4084]]);
  check('never from one that needs all it has', plan([[0, 2000, 34], [2000, 4000, 40], [4000, 6000, 34]], { borrow: true, extend: false }), [[0, 2000], [2000, 4000], [4000, 6000]]);

  // Three hundred lists of twenty, made up by a generator that always says the same.
  let seed = 20261222;
  const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * n); };
  const wrong = [];
  for (let k = 0; k < 300; k++) {
    let at = rnd(400);
    const rows = Array.from({ length: 20 }, (_, i) => { const start = at, end = start + 500 + rnd(3500); at = end + [0, 0, 42, 84, 300, 900, 3000][rnd(7)]; return { n: i + 1, start, end, en: 'x', sv: 'x'.repeat(1 + rnd(80)) }; });
    const o = { ...O, borrow: true, extend: k % 3 > 0 }, was = C.planTimes(rows, { ...o, borrow: false }), now = C.planTimes(rows, o), need = c => Math.max(c.sv.length / o.cps * 1000, 833);
    rows.forEach((c, i) => {
      const a = now[i], nx = now[i + 1], at_ = `list ${k}, ${c.n}`;
      if (a.start < c.start - 250 || a.start > c.start + 250 || a.start < 0) wrong.push(`${at_} starts more than a quarter of a second away`);
      if (a.end > c.end + 1250 || a.end < c.end - 250) wrong.push(`${at_} ends too far away`);
      if (a.end - a.start > Math.max(7000, c.end - c.start) + 1) wrong.push(`${at_} is on screen for more than seven seconds`);
      if (nx && a.end > Math.max(nx.start - 84, nx.start - (rows[i + 1].start - c.end)) + 1) wrong.push(`${at_} runs into the next`);
      if (was[i].end - was[i].start >= need(c) && a.end - a.start < need(c) - 1) wrong.push(`${at_} had time enough, and has not after lending`);
    });
  }
  check('over 6,000 of them: none moved too far, over another, or left with too little for having lent', wrong.slice(0, 5), []);
}


// --- the check of every subtitle -------------------------------------------------
{
  const c = { n: 1, start: 57400, end: 59300, en: '- Night, Will.\n- Night, sis.', sv: '-God natt, Will.\n-God natt, syrran.' };
  const q = C.computeQA(c, null, O);
  check('34 characters in 1.9 s: lengthened into the pause to 2.0 s, 17 a second', [q.chars, q.end, q.cps.toFixed(2), q.level], [34, 59400, '17.00', 'ok']);
  check('without lengthening it is a little fast', C.computeQA(c, null, { ...O, extend: false }).level, 'warn');
  check('lengthening stops short of the next subtitle', C.computeQA({ n: 1, start: 0, end: 1000, en: 'x', sv: 'a'.repeat(30) }, { start: 1200 }, O).end, 1116);
  const codes = (en, sv) => C.computeQA({ n: 1, start: 0, end: 6000, en, sv }, null, O).issues.map(i => i.code);
  check('a line over 42 and a lost number', codes('I have 25 cats', 'Jag har katter och det är en väldigt lång rad som inte får plats'), ['len', 'num']);
  check('English left as it was', codes('What is this thing you have?', 'What is this thing you have?'), ['english']);
  check('an italics tag left open', codes('Hi', '<i>Hej'), ['tags']);
  check('a wrong time', codes('Call us before 3:30 tomorrow.', 'Ring oss före halv nio i morgon.'), ['time']);
  check('a right time, as digits or as Swedish speaks it', [C.timeKept('Ring före 15.30 i morgon.', 3, 30), C.timeKept('Ring före halv fyra i morgon.', 3, 30), C.timeKept('Vi ses kvart i fem.', 4, 45)], [true, true, true]);
  check('thousands and clock times are not lost numbers', C.missingNumbers('It costs $2,000 at 3:30', 'Det kostar 2 000 dollar halv fyra'), []);
  check('nor one in words, a century, or a measure that became another', [C.missingNumbers('I am 25.', 'Jag är tjugofem.'), C.missingNumbers('the 16th century', '1500-talet'), C.missingNumbers('It is 30 feet.', 'Den är 9 meter.')], [[], [], []]);
  const qa = (en, sv, ms, more, o) => C.computeQA({ n: 1, start: 0, end: ms, en, sv, ...more }, null, { ...O, ...o }), msgs = q => q.issues.map(i => i.msg);
  check('how many characters are too many, and for how long', [msgs(qa('x', 'x'.repeat(40), 2000, {}, { extend: false })), msgs(qa('x', 'x'.repeat(41), 1000, {}, { extend: false })), msgs(qa('x', 'x'.repeat(35), 2000, {}, { extend: false }))],
    [['A little fast: 6 characters too many for 2.0 s.'], ['Too fast to read: 24 characters too many for 1.0 s.'], ['A little fast: 1 character too many for 2.0 s.']]);
  check('three lines, and seven seconds', msgs(qa('x', 'Ett.\nTvå.\nTre.', 9000)), ['3 lines. The limit is 2.', '9.0 s on screen. The limit is 7.']);
  check('too short to be seen', msgs(qa('x', 'Hej.', 500, {}, { extend: false })), ['Only 0.50 s on screen. A subtitle needs about 0.8 s to be seen.']);
  check('a measure left as it was is said in Swedish measures', ['He is six feet tall.|Han är sex fot lång.', 'Give me 20 pounds.|Ge mig 20 pund.', "It's 90 degrees.|Det är 90 grader.", "It's a hundred degrees.|Det är hundra grader.", 'My feet are cold.|Jag fryser om fötterna.']
    .map(x => msgs(qa(...x.split('|'), 6000)).join()), ['6 feet is about 1.8 metres.', 'If this is a weight, 20 pounds is about 9 kg.', '', 'If this is a temperature, 100 °F is about 38 °C.', '']);
  check('a name that is gone is said', msgs(C.computeQA({ n: 3, start: 0, end: 4000, en: 'Ask Red.', sv: 'Fråga honom.' }, null, { ...O, lost: new Map([[3, ['Red']]]) })), ['The name Red is not in the Swedish.']);
  check('a number may be in the other half of the sentence', [msgs(qa('I am 25', 'Jag är', 3000)), msgs(qa('I am 25', 'Jag är', 3000, {}, { near: () => '25 år.' }))], [['Check the number 25.'], []]);
  check('two names, the same in both languages, are not left in English', [codes('Will Carter?', 'Will Carter?'), C.computeQA({ n: 1, start: 0, end: 3000, en: 'Will Carter?', sv: 'Will Carter?' }, null, { ...O, names: new Set(['Will', 'Carter']) }).issues], [['english'], []]);
  const fine = qa('What is this thing you have?', 'What is this thing you have?', 6000, { ok: 'What is this thing you have?' });
  check('what you have said is all right keeps what was wrong with it, and is not among those to look at', [fine.level, fine.fine, fine.issues.length], ['ok', true, 1]);
  check('until its Swedish is another', qa('What is this thing you have?', 'What is this thing?', 6000, { ok: 'What is this thing you have?' }).fine, false);
  check('nothing translated, and nothing to be', [qa('Hi.', null, 1000).level, C.computeQA({ n: 1, start: 0, end: 1000, en: '', sv: null, removed: true }, null, O).level], ['todo', 'off']);
  check('one the translator had no answer for', msgs(qa('Hi.', null, 1000, { err: 'empty' })), ['Not translated. The translator gave nothing back for it.']);
}

// --- the sample, start to end ---------------------------------------------------------
{
  const pieces = {};
  for (const u of units) {
    let sv = C.phrasebook(u.text);
    if (!sv) sv = u.text ? C.postFix(C.SAMPLE_GOOGLE[u.text], u.text, []) : '';
    const live = u.parts.filter(p => p.clean);
    const ps = live.length > 1 ? C.splitForParts(sv, live.map(p => C.visLen(p.clean))) : [sv];
    live.forEach((p, i) => { (pieces[p.n] = pieces[p.n] || {})[p.k] = ps[i]; });
  }
  for (const c of cues) {
    if (c.removed) continue;
    const kept = Object.keys(pieces[c.n]).sort().map(k => pieces[c.n][k]).filter(Boolean);
    c.sv = C.polish(kept.length > 1 ? kept.map(x => '-' + x).join('\n') : (kept[0] || ''), O);
  }
  const qa = cues.map(c => C.computeQA(c, C.nextActiveIn(cues, c.n), O));
  check('every subtitle but the door gets Swedish', cues.filter(c => c.sv).length, 23);
  check('two speakers in subtitle 4', cues[3].sv, '-Klockan två på natten?\n-Förlåt, okej?');
  check('"call it a night" from the phrasebook, not Google’s "Vi säger god natt nu"', cues[22].sv, 'Nu räcker det för i kväll.');
  check('the subtitles to look at are the ones Google left too long', qa.map((q, i) => (q.level === 'warn' || q.level === 'bad') ? i + 1 : 0).filter(Boolean), [6, 7, 9, 12, 13, 15, 22]);
  const srt = C.buildSRT(cues, qa, O);
  check('the .srt starts at subtitle 2, numbered 1', srt.split('\n').slice(0, 3), ['1', '00:00:02,800 --> 00:00:05,100', 'Will! Vart i helvete har du hållit hus?']);
  check('the voicemail stays in italics', srt.includes('<i>Hej, det här är dr Patels mottagning\nsom söker William Carter.</i>'), true);
  check('23 subtitles in it', srt.trim().split('\n\n').length, 23);
}
{
  const film = [{ n: 1, start: 1000, end: 2000, en: 'Tom & Jerry <3', sv: 'Tom & Jerry <3', pos: '{\\an8}' }, { n: 2, start: 3000, end: 4000, en: '', sv: null, removed: true }, { n: 3, start: 5000, end: 6000, en: 'Leave a\nmessage.', sv: 'Lämna ett\nmeddelande. ♪', ital: true },
    { n: 4, start: 7000, end: 8000, en: 'Not yet.', sv: null }, { n: 5, start: 9000, end: 9500, en: '- Yes?\n- No.', sv: '-Ja?\n-Nej.' }, { n: 6, start: 9600, end: 9900, en: 'Um.', sv: '' }];
  const qa = film.map(() => null);
  qa[4] = { start: 8900, end: 10000 };
  const body = more => C.buildFile(film, qa, { ...O, ...more });
  check('.srt: numbered anew, the place and the italics on, the times as planned, what is not translated in English', body(), '1\n00:00:01,000 --> 00:00:02,000\n{\\an8}Tom & Jerry <3\n\n2\n00:00:05,000 --> 00:00:06,000\n<i>Lämna ett\nmeddelande. ♪</i>\n\n3\n00:00:07,000 --> 00:00:08,000\nNot yet.\n\n4\n00:00:08,900 --> 00:00:10,000\n-Ja?\n-Nej.\n');
  check('.vtt: its own times, its own place, and the signs it reads as its own written out', body({ format: 'vtt' }).split('\n\n').slice(0, 3), ['WEBVTT', '1\n00:00:01.000 --> 00:00:02.000 line:0\nTom &amp; Jerry &lt;3', '2\n00:00:05.000 --> 00:00:06.000\n<i>Lämna ett\nmeddelande. ♪</i>']);
  check('with the English under it, in one line, or one for each speaker', body({ both: true }).trim().split('\n\n').slice(1).map(b => b.split('\n').slice(2)), [['<i>Lämna ett', 'meddelande. ♪</i>', '<i>Leave a message.</i>'], ['Not yet.'], ['-Ja?', '-Nej.', '- Yes?', '- No.']]);
  check('for an old television the note is a #', body({ encoding: 'cp1252' }).includes('meddelande. #</i>'));
}
{
  const u = C.encodeText('1\r\n', 'utf8bom');
  check('UTF-8 with a BOM', [...u.bytes.slice(0, 3)], [0xEF, 0xBB, 0xBF]);
  const w = C.encodeText('Åsa – ”hej” … ♪', 'cp1252');
  check('Windows-1252, with a "?" for what it lacks', [[...w.bytes], w.bad], [[0xC5, 0x73, 0x61, 0x20, 0x96, 0x20, 0x94, 0x68, 0x65, 0x6A, 0x94, 0x20, 0x85, 0x20, 0x3F], 1]);
  const ch = C.chunkUnits(Array.from({ length: 30 }, (_, i) => ({ text: 'x'.repeat(i === 5 ? 1400 : 50) })), 12, 1500);
  check('requests of at most twelve sentences, none lost', [ch.every(c => c.length <= 12), ch.flat().length], [true, 30]);
  check('the saved name says Swedish, and is the film’s', ['Movie.Name.2023.en.srt', 'Show S01E02.eng.sdh.srt', 'film.vtt', 'Film.2010.mkv', 'Film.sv.srt', 'Forced.en.forced.ass', '.srt', ''].map(x => C.outName(x)),
    ['Movie.Name.2023.sv.srt', 'Show S01E02.sv.srt', 'film.sv.srt', 'Film.2010.sv.srt', 'Film.sv.srt', 'Forced.sv.srt', 'subtitles.sv.srt', 'subtitles.sv.srt']);
  check('and what is in it', [C.outName('Film.en.srt', { both: true }), C.outName('Film.en.srt', { format: 'vtt' }), C.outName('Film.en.srt', { both: true, format: 'vtt' })], ['Film.sv-en.srt', 'Film.sv.vtt', 'Film.sv-en.vtt']);
}

console.log(`\n${checks - failures.length} of ${checks} checks passed`);
if (failures.length) {
  console.log('FAILED:\n  ' + failures.join('\n  '));
  process.exitCode = 1;
}
