/* ==========================================================================
   SVENSK TEXT - the subtitle work around the translator (svensk_text.html)

   Everything here is plain functions over strings and numbers, with no page
   and no translator in it, so test-core.js can run it in Node:

     - reading .srt, .vtt and .ass (UTF-8, UTF-16 or Windows-1252) and
       leaving out what subtitles for the deaf carry ([door slams], (SIGHS),
       NAME:);
     - the English made ready: hesitations and fillers out, and the
       subtitles that make up one sentence joined, so the translator sees
       whole sentences rather than the pieces a subtitle file cuts them into;
     - the Swedish put back: the sentence divided over its subtitles at
       phrase boundaries, a phrasebook for the commonest short lines, the
       usual machine-translation slips mended, names it lost put back, and
       lines broken bottom-heavy within the limit;
     - when each subtitle comes and goes: a moment more for one that is too
       fast to read, where there is a moment to take;
     - the check of every subtitle (two lines, 42 characters, 17 characters
       a second, as in Netflix's Swedish style guide) and the file written.

   A shorter wording for what is still too long is svensk_text-shorter.js's.

   SAMPLE_GOOGLE is what translate.google.com returned on 29 October 2026 for
   the prepared sentences of SAMPLE_SRT; the page shows it on a first visit.
   The sentences that only exist when sound descriptions are translated or
   fillers kept say beside them where they are from.
   ========================================================================== */

const ST_CORE = (() => {

  const SAMPLE_SRT = `1
00:00:01,000 --> 00:00:02,400
[door slams]

2
00:00:02,800 --> 00:00:05,100
Will! Where the hell have you been?

3
00:00:05,300 --> 00:00:07,600
Um, well, you know... I got held up at work.

4
00:00:07,900 --> 00:00:10,400
- At two in the morning?
- I'm sorry, okay?

5
00:00:10,800 --> 00:00:12,900
Mom's been calling you all night.

6
00:00:13,100 --> 00:00:15,600
If you had answered your phone even once,

7
00:00:15,700 --> 00:00:18,200
we wouldn't have driven
fifty miles looking for you.

8
00:00:18,600 --> 00:00:20,700
You guys drove into the city? Seriously?

9
00:00:21,200 --> 00:00:24,300
<i>Hi, this is Dr. Patel's office
calling for Mr. William Carter.</i>

10
00:00:24,500 --> 00:00:27,000
<i>Please call us back
before 3:30 tomorrow.</i>

11
00:00:27,400 --> 00:00:29,000
Dr. Patel? Are you sick?

12
00:00:29,200 --> 00:00:31,000
It's nothing. Just a checkup.

13
00:00:31,400 --> 00:00:33,600
Eventually you'll have to tell her.

14
00:00:33,800 --> 00:00:34,900
Tell her what?

15
00:00:35,100 --> 00:00:38,600
That the company you've been killing yourself for
is being sold for, like, two billion dollars

16
00:00:38,700 --> 00:00:40,400
and you're getting nothing.

17
00:00:40,800 --> 00:00:43,000
Actually, I'm getting a bonus.

18
00:00:43,300 --> 00:00:45,400
Where's the car, Will?

19
00:00:45,600 --> 00:00:47,200
I sold it.

20
00:00:47,500 --> 00:00:49,800
(SIGHS) You sold Dad's car?

21
00:00:50,000 --> 00:00:52,600
I'm sorry. I needed the money.

22
00:00:53,000 --> 00:00:55,400
Your audition's tomorrow, right?
Break a leg, Hope.

23
00:00:55,600 --> 00:00:57,200
Let's just call it a night.

24
00:00:57,400 --> 00:00:59,300
- Night, Will.
- Night, sis.
`;

  // What translate.google.com returned for the prepared sample sentences (English to Swedish, 29 October 2026).
  const SAMPLE_GOOGLE = {
    'Will! Where the hell have you been?': 'Will! Vart i helvete har du hållit hus?',
    'I got held up at work.': 'Jag blev kvar på jobbet.',
    'At two in the morning?': 'Klockan två på natten?',
    "I'm sorry, okay?": 'Förlåt, okej?',
    "Mom's been calling you all night.": 'Mamma har ringt dig hela natten.',
    "If you had answered your phone even once, we wouldn't have driven fifty miles looking for you.": 'Om du hade svarat i telefonen bara en enda gång hade vi inte behövt köra åtta mil för att leta efter dig.',
    'You guys drove into the city? Seriously?': 'Åkte ni in till stan? På allvar?',
    "Hi, this is Dr. Patel's office calling for Mr. William Carter.": 'Hej, det här är dr Patels mottagning som söker William Carter.',
    'Please call us back before 3:30 tomorrow.': 'Ring oss gärna före 15.30 i morgon.',
    'Dr. Patel? Are you sick?': 'Dr Patel? Är du sjuk?',
    "It's nothing. Just a checkup.": 'Det är inget. Bara en vanlig kontroll.',
    "Eventually you'll have to tell her.": 'Förr eller senare måste du berätta det för henne.',
    'Tell her what?': 'Berätta vadå?',
    "That the company you've been killing yourself for is being sold for two billion dollars and you're getting nothing.": 'Att företaget du har slitit ihjäl dig för säljs för två miljarder dollar – och att du inte får någonting.',
    "Actually, I'm getting a bonus.": 'Jag får faktiskt en bonus.',
    "Where's the car, Will?": 'Var är bilen, Will?',
    'I sold it.': 'Jag sålde den.',
    "You sold Dad's car?": 'Sålde du pappas bil?',
    "I'm sorry. I needed the money.": 'Förlåt. Jag behövde pengarna.',
    "Your audition's tomorrow, right? Break a leg, Hope.": 'Du har väl en provspelning i morgon? Lycka till, Hope.',
    "Let's just call it a night.": 'Vi säger god natt nu.',
    'Night, Will.': 'God natt, Will.',
    'Night, sis.': 'God natt, syrran.',
    // The two sentences that change when sound descriptions are translated, as Google's
    // translate endpoint (translate.googleapis.com) returned them on 29 October 2026.
    '[door slams]': '[dörren slår igen]',
    "(SIGHS) You sold Dad's car?": '(suckar) Du sålde pappas bil?',
    // The two that change when the fillers stay, as the translator in Chrome 159 gave them on 22 December 2026.
    'Um, well, you know... I got held up at work.': 'Um, du vet... Jag blev uppehållen på jobbet.',
    "That the company you've been killing yourself for is being sold for, like, two billion dollars and you're getting nothing.":
      'Att företaget du har tagit livet av dig för säljs för, typ, två miljarder dollar och du får ingenting.'
  };

  const TIME_RE = /(?:(\d{1,2}):)?(\d{1,2}):(\d{1,2})[,.](\d{1,3})\s*-->\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{1,2})[,.](\d{1,3})/;
  const TAG_RE = /<[^>]*>|\{\\[^}]*\}/g;

  function pad(n, w) { return String(n).padStart(w, '0'); }
  function toMs(h, m, s, f) { return ((+(h || 0)) * 3600 + (+m) * 60 + (+s)) * 1000 + (+String(f).padEnd(3, '0').slice(0, 3)); }
  function fmtSrtTime(ms) {
    ms = Math.max(0, Math.round(ms));
    return `${pad(Math.floor(ms / 3600000), 2)}:${pad(Math.floor(ms / 60000) % 60, 2)}:${pad(Math.floor(ms / 1000) % 60, 2)},${pad(ms % 1000, 3)}`;
  }
  function fmtClock(ms) {
    const t = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60;
    return h ? `${h}:${pad(m, 2)}:${pad(s, 2)}` : `${pad(m, 2)}:${pad(s, 2)}`;
  }
  function stripTags(s) { return String(s ?? '').replace(TAG_RE, ''); }
  function visLen(s) { return Array.from(stripTags(s)).length; }
  function wordCount(s) { return (stripTags(s).match(/[\p{L}\p{N}']+/gu) || []).length; }
  function isDlgLine(l) { return /^\s*(?:<[^>]+>\s*)*[-–—]/.test(l); }
  function isDialogue(t) { const ls = String(t).split('\n'); return ls.length >= 2 && ls.filter(isDlgLine).length >= 2; }

  function decodeBytes(input) {
    const b = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(b.subarray(2));
    if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(b.subarray(2));
    if (b.length > 3 && b[1] === 0 && b[3] === 0) return new TextDecoder('utf-16le').decode(b);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b).replace(/^﻿/, ''); }
    catch { return new TextDecoder('windows-1252').decode(b); }
  }

  // SRT, WebVTT and SSA/ASS: returns [{start, end, raw}] in file order. A subtitle without any text is no subtitle.
  function parseSubtitles(text) {
    const src = String(text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    if (/^\s*\[Script Info\]/i.test(src) || /^\[Events\]\s*$/im.test(src)) return parseASS(src);
    const lines = src.split('\n'), vtt = /^WEBVTT/.test(src), cues = [];
    let i = 0;
    while (i < lines.length) {
      const m = TIME_RE.exec(lines[i]);
      if (!m) { i++; continue; }
      const start = toMs(m[1], m[2], m[3], m[4]), end = toMs(m[5], m[6], m[7], m[8]);
      i++;
      const body = [];
      // In WebVTT an empty line ends the subtitle (YouTube's have lines with a blank in them, which do not). In an
      // .srt it should too, but some files have one inside the text, so there everything down to the next times is
      // the subtitle's, but for the next one's number.
      while (i < lines.length && !TIME_RE.test(lines[i]) && !(vtt && lines[i] === '')) body.push(lines[i++]);
      while (body.length && !body[body.length - 1].trim()) body.pop();
      if (body.length && /^\d+$/.test(body[body.length - 1].trim()) && i < lines.length && TIME_RE.test(lines[i])) body.pop();
      const raw = body.filter(l => l.trim()).join('\n').trim();
      if (stripTags(raw).trim()) cues.push({ start, end: Math.max(end, start), raw });
    }
    return unroll(cues);
  }
  // Captions that roll, as YouTube's automatic ones and those of live television do: a line stands there again above
  // the next one, or two. Each line once, from when it comes until the next does; any other file as it is.
  function unroll(cues) {
    const lines = cues.map(c => normalizeCue(c.raw).text.split('\n'));
    const over = (a, b) => { for (let k = Math.min(a.length, b.length); k > 0; k--) if (a.slice(-k).join('\n') === b.slice(0, k).join('\n')) return k; return 0; };
    const again = lines.map((l, i) => (i ? over(lines[i - 1], l) : 0));
    if (cues.length < 6 || again.filter(Boolean).length < 0.6 * cues.length) return cues;
    const out = [];
    cues.forEach((c, i) => {
      const fresh = lines[i].slice(again[i]).join('\n');
      if (fresh) out.push({ start: c.start, end: c.end, raw: fresh });
      else out[out.length - 1].end = Math.max(out[out.length - 1].end, c.end);
    });
    return out;
  }
  // The Dialogue lines of an SSA or ASS file. Of its styling only italics, bold, underline and the place at
  // the top are kept; a line that draws a shape (\\p1) is no text, and the same line in two layers is one.
  function parseASS(src) {
    const cues = [], seen = new Set();
    let fields = ['layer', 'start', 'end', 'style', 'name', 'marginl', 'marginr', 'marginv', 'effect', 'text'], events = false;
    const ms = t => { const m = /^\s*(\d+):(\d{1,2}):(\d{1,2})[.:](\d{1,3})/.exec(t || ''); return m ? toMs(m[1], m[2], m[3], m[4]) : null; };
    for (const line of src.split('\n')) {
      if (/^\s*\[/.test(line)) { events = /^\s*\[Events\]/i.test(line); continue; }
      const m = events && /^\s*(Format|Dialogue):\s*(.*)$/i.exec(line);
      if (!m) continue;
      if (/^f/i.test(m[1])) { fields = m[2].split(',').map(x => x.trim().toLowerCase()); continue; }
      const cue = assLine(m[2], fields);
      const start = ms(cue.start), end = ms(cue.end);
      if (start == null || end == null || !cue.raw) continue;
      const key = start + ' ' + end + ' ' + cue.raw;
      if (seen.has(key)) continue;
      seen.add(key);
      cues.push({ start, end: Math.max(end, start), raw: cue.raw });
    }
    return cues;
  }
  // One Dialogue line, or a block of an ASS track in a film: its fields and its text as this page writes text.
  function assLine(line, fields) {
    const at = [], out = {};
    let from = 0;
    for (let k = 0; k < fields.length - 1; k++) { const c = line.indexOf(',', from); if (c < 0) break; at.push(line.slice(from, c)); from = c + 1; }
    fields.forEach((f, k) => { out[f] = k < at.length ? at[k] : k === fields.length - 1 ? line.slice(from) : ''; });
    out.raw = assText(out.text || '');
    return out;
  }
  function assText(t) {
    if (/\{[^}]*\\p[1-9]/.test(t)) return '';
    let pos = '';
    const open = { i: false, b: false, u: false };
    t = t.replace(/\{([^}]*)\}/g, (m, codes) => {
      const an = /\\an?(\d+)/.exec(codes);
      if (an && !pos && /^\\an[789]/.test(an[0])) pos = '{\\an8}';
      let tags = '';
      for (const c of codes.matchAll(/\\([ibu])(\d*)(?![a-z])/g)) { const on = c[2] !== '' && +c[2] > 0; if (on !== open[c[1]]) { open[c[1]] = on; tags += on ? `<${c[1]}>` : `</${c[1]}>`; } }
      return tags;
    });
    for (const k of ['u', 'b', 'i']) if (open[k]) t += `</${k}>`;
    t = t.replace(/\\N/g, '\n').replace(/\\n/g, ' ').replace(/\\h/g, ' ').split('\n').map(l => l.trim()).filter(Boolean).join('\n');
    return stripTags(t).trim() ? pos + t : '';
  }

  // Strips styling cruft, pulls out a position tag and whole-subtitle italics.
  function normalizeCue(raw) {
    let t = String(raw);
    t = t.replace(/<v(?:\.[^\s>]*)?\s+[^>]*>/gi, '').replace(/<\/v>/gi, '').replace(/<\/?c(?:\.[^>]*)?>/gi, '').replace(/<\/?(?:ruby|rt|lang|span)[^>]*>/gi, '');
    t = t.replace(/<\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3}>/g, '');
    t = t.replace(/<\/?font[^>]*>/gi, '');
    t = t.replace(/<(\/?)([ibu])\s*>/gi, (m, s, n) => `<${s}${n.toLowerCase()}>`);
    let pos = '';
    t = t.replace(/\{\\an?\d+\}/g, (m) => { if (!pos) pos = m; return ''; });
    t = t.replace(/\{\\[^}]*\}/g, '');
    t = t.replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&gt;/g, '>').replace(/&lt;(?![a-z/])/gi, '<').replace(/&lrm;|&rlm;|[\u200E\u200F\u200B]/g, '').replace(/&amp;/g, '&');
    t = t.split('\n').map(l => l.replace(/[ \t ]+/g, ' ').trim()).filter(Boolean).join('\n');
    let ital = false;
    const m = /^<i>([\s\S]*)<\/i>$/.exec(t);
    if (m && !/<\/?i>/.test(m[1])) { ital = true; t = m[1].trim(); }
    else {
      const ls = t.split('\n');
      if (ls.length > 1 && ls.every(l => /^<i>[^<]*<\/i>$/.test(l))) { ital = true; t = ls.map(l => l.slice(3, -4)).join('\n'); }
    }
    return { pos, ital, text: t };
  }

  // Labels that are nobody's name, as "Man:" or "Woman on TV:", and what may stand before a colon without being one.
  const ROLE = /^(?:(?:young|old|older|little|male|female|automated|computer|recorded) )?(?:man|woman|boy|girl|guy|lady|kid|child|men|women|boys|girls|kids|children|voice|narrator|announcer|reporter|newsreader|newscaster|anchorman|anchorwoman|commentator|interviewer|operator|dispatcher|dispatch|intercom|recording|radio|tv|crowd|audience|chorus|all|both|everyone|together)(?:'s voice| voice)?(?: ?#? ?\d+| (?:on|over|in|through|from) [\p{L} ]{1,20})?$/iu;
  const NO_LABEL = new Set('listen look note remember question answer warning attention tip rule step fact example option first second third problem solution result conclusion breaking headline subject from to date time place address phone number reason truth point plus ps re yes no okay ok so and but or because well now then here there wait see say said ask hint result'.split(' '));
  // Names that open a line with a colon three times or more in the file ("Hope: You know what I mean"):
  // labels of who speaks. Once or twice may be a sentence ("Listen: ...").
  function speakerLabels(raws) {
    const n = new Map();
    for (const raw of raws) for (const l of stripTags(raw).split('\n')) {
      const m = /^\s*(?:[-–—]\s*)?(\p{Lu}[\p{L}.'’-]*(?: (?:\p{Lu}[\p{L}.'’-]*|#?\d+)){0,2}):\s+\S/u.exec(l);
      if (m && !NO_LABEL.has(m[1].toLowerCase()) && !/^(?:Dear|My|The|One|This|That|What)\b/.test(m[1])) n.set(m[1], (n.get(m[1]) || 0) + 1);
    }
    return new Set([...n].filter(([, k]) => k >= 3).map(([name]) => name));
  }

  // Lines that are not from the film: who made the subtitles, where they were fetched, an advert. A web address, by
  // itself or with a word for what is offered there, or "Subtitles by", "Synced and corrected by" at the beginning.
  function isAdvert(text) {
    const t = stripTags(text).replace(/\s+/g, ' ').trim();
    return /\bwww\.\w|\bhttps?:\/\//i.test(t)
      || (/[\w-]{2,}\.(?:com|org|net|mx|tv|info|COM|ORG|NET|MX|TV|INFO)\b/.test(t) && /\b(?:subtitles?|captions?|sync\w*|download\w*|torrents?|movies?|support us|advertis\w+|encoded|ripped)\b/i.test(t))
      || /^\W*(?:english )?(?:subtitles?|subtitling|captions)\b(?:[^.!?:]{0,40}\bby\b| ?:)/i.test(t)
      || /^\W*(?:captioned|(?:re)?sync(?:ed|hroni[sz]ed)?|corrected|corrections|transcribed|transcripts?|ripped|encoded)\b[^.!?:]{0,40}\bby\b/i.test(t);
  }
  // What is said letter by letter, and the numbers of kings and wars: capitals wherever they stand.
  const LETTERS = new Set('TV OK FBI CIA USA UK UFO DNA NYPD LAPD VIP CEO ID DJ PC CD DVD GPS SUV ATM DC SOS NASA NATO KGB BBC CNN II III IV VI VII VIII IX XI XII'.split(' '));
  // A file written in capitals throughout, as many old captions are: its texts in ordinary letters, or null for any
  // other file. Names, speakers and where a sentence goes on are told by the capitals everywhere else. They stay
  // where a sentence begins, in I, in the label of who speaks, and in a name that such a label or a title gives
  // away ("MR. LOREN"). Other names are left small; the translators know most of them.
  function ordinaryLetters(cues) {
    const texts = cues.map(c => stripTags(c.raw)), all = texts.join('\n'), count = re => (all.match(re) || []).length;
    if (count(/\p{Lu}/gu) < Math.max(60, 4 * count(/\p{Ll}/gu))) return null;
    const common = w => EN_HINT.has(w.toLowerCase()) || NO_LABEL.has(w.toLowerCase()), bare = w => w.replace(/['’]S?$/, '');
    const labels = speakerLabels(texts), names = new Set([...all.matchAll(/\b(?:MRS?|MS|DR)\b\.?\s+(\p{Lu}[\p{Lu}'’]+)/gu)].map(m => bare(m[1])));
    for (const l of labels) if (!ROLE.test(l)) for (const w of l.match(/\p{Lu}{2,}/gu) || []) names.add(w);
    // "Dr. No" and "Oh, no", "Mr. White" and "the white house", "Will:" and "you will": a name that is as good a word.
    for (const w of names) if (common(w) || 8 * count(new RegExp(`\\b(?:THE|AN?|MY|YOUR|VERY|TOO|I|YOU|HE|SHE|IT|WE|THEY)\\s+${w}(?!\\p{L})`, 'gu')) > count(new RegExp(`(?<!\\p{L})${w}(?!\\p{L})`, 'gu'))) names.delete(w);
    // Where three or more lines have the same label, one that is there once or twice is a label too.
    const isLabel = (s, first) => labels.has(s) || ROLE.test(s) || (first && labels.size > 0 && s.split(' ').length < 3 && !s.split(' ').some(common));
    const capital = w => (w[0].toUpperCase() + w.slice(1)).replace(/^(Mc|O['’])(\p{Ll})/u, (m, a, b) => a + b.toUpperCase());
    let start = true, end = 0;
    return cues.map((c, i) => {
      if (c.start - end > 2500) start = true;                 // as continues() has it
      end = c.end;
      let outside = start, titled = false;
      const out = c.raw.split('\n').map(line => {
        const lead = /^(?:<[^>]*>|[\s–—>-])*/.exec(line)[0], m = /^(\p{Lu}[^:<>]{0,40}):(?=\s|$)/u.exec(line.slice(lead.length));
        if (/^(?:[-–—]|>{2,})$/.test(stripTags(lead).trim())) start = true;
        const label = m && isLabel(m[1], start) ? lead + m[0] : '';
        if (label) start = true;
        return label + line.slice(label.length).replace(/<[^>]*>|[[(\])♪]|\.{2,}|…|\b(?:MRS?|MS|DR)\b\.?|[.!?]+(?=(?:["'”’)\]]|<[^>]*>)*(?:\s|$))|(?<=^|[,:]\s)["“]|(?:\p{L}\.){2,}|[\p{L}\d][\p{L}\p{M}\d'’]*/gu, t => {
          if (t[0] === '<') return t;
          if (t === '[' || t === '(') { outside = start; start = false; return t; }
          if (t === ']' || t === ')') { start = outside; return t; }
          if (!/^[\p{L}\d]/u.test(t)) { start = !/^(?:\.\.|…)/.test(t); return t; }
          const word = t.replace(/['’].*$/, ''), small = t.toLowerCase(), title = /^(?:MRS?|MS|DR)\.?$/.test(t), first = title || start || (titled && t !== 'AND');
          start = false;
          titled = title;
          if (/^(?:\p{L}\.)+$/u.test(t) || /^\p{L}+\d/u.test(t)) return t;
          if (word === 'I' || LETTERS.has(word)) return word + small.slice(word.length);
          return first || names.has(bare(t)) ? capital(small) : small;
        });
      }).join('\n');
      const said = texts[i].replace(/\[[^\]]*\]|\([^)]*\)/g, '').trim();
      start = said ? /[.!?…♪]["'”’)\]]*$/.test(said) : outside;
      return out;
    });
  }
  // Removes [sound], (sound) and the labels of who speaks, in capitals or as `labels` says, used in subtitles
  // for the deaf and hard of hearing; the >> of live captions, a new speaker, becomes a hyphen.
  function cleanSDH(text, labels) {
    let t = String(text).replace(/\[[^\]]*\]/g, ' ').replace(/\([^)]*\)/g, ' ');
    if (/>>/.test(t)) {
      const said = t.replace(/\n/g, ' ').split(/>{2,}/).map(x => x.replace(/^\s*[-–—]\s*/, '').replace(/\s[-–—]\s*$/, '').replace(/ {2,}/g, ' ').trim()).filter(x => /[\p{L}\p{N}]/u.test(stripTags(x)));
      t = said.length > 1 ? said.map(x => '- ' + x).join('\n') : t.replace(/>{2,} */g, '');
    }
    t = t.split('\n').map(line => line.replace(/^((?:\s*<[^>]+>)*\s*(?:[-–—]\s*)?(?:<[^>]+>\s*)*)([\p{Lu}][^:<>\n]{0,40}):\s+(?=\S)/u,
      (m, pre, name) => (ROLE.test(name.trim()) || (labels && labels.has(name.trim())) ? pre : m))).join('\n');
    t = t.split('\n').map(line => line.replace(
      /^((?:\s*<[^>]+>)*\s*(?:[-–—]\s*)?(?:<[^>]+>\s*)*)([A-ZÅÄÖÉ][A-ZÅÄÖÉ0-9 .'’#&-]*[A-ZÅÄÖÉ0-9.#])\s*:(?=\s|$)\s*/,
      (m, pre, name) => (/[A-ZÅÄÖÉ]{2}/.test(name) ? pre : m))).join('\n');
    let lines = t.split('\n').map(l => l.replace(/<([ibu])>\s*<\/\1>/g, '').replace(/[ \t]{2,}/g, ' ').trim().replace(/^((?:<[^>]+>)+)\s+/, '$1').replace(/\s+((?:<\/[^>]+>)+)$/, '$1'));
    lines = lines.filter(l => /[\p{L}\p{N}]/u.test(stripTags(l)));
    lines = lines.map(l => l.replace(/^((?:<[^>]+>)*)\s*([-–—])\s*[,.;:]\s*/, '$1$2 ').replace(/^((?:<[^>]+>)*)\s*[,.;:]\s+/, '$1'));
    if (lines.length === 1) lines[0] = lines[0].replace(/^((?:<[^>]+>)*)\s*[-–—]\s*/, '$1');
    return lines.join('\n').trim();
  }

  const STAMMER = new Set("i we he she you they the it is a an to in if but and what who".split(' '));
  // Removes hesitations, stutters and filler phrases before the English goes to the translator.
  function preClean(text) {
    const src = String(text).trim();
    const upper = /^[^\p{L}]*\p{Lu}/u.test(src);
    let t = src, prev = null;
    const lead = s => s.replace(/^\s*(?:(?:\.\.\.|…|[,;:])\s*)+/, '');
    for (let k = 0; k < 8 && t !== prev; k++) {
      prev = t;
      // A stutter starts the word that follows ("W-what", "th-that") or says a small word again ("I-I", "we-we");
      // "yo-yo", "so-so" and "ha-ha" are words.
      t = t.replace(/\b([a-z]{1,3})-(?=\1)([a-z']*)/gi, (m, a, b) => (b.length > a.length || a.length === 1 || STAMMER.has(a.toLowerCase()) ? b : m));
      t = lead(t.replace(/(^|[\s,.!?…-])(?:u+h+|u+m+|e+r+m*|h+m+)(?=$|[\s,.!?…])[,.…]*/gi, '$1'));
      t = t.replace(/,\s*you know\?\s*$/i, '.');
      t = t.replace(/(^|[.!?…]\s+|,\s*)you know(?:\s*,\s*|\s*(?=[.?!…])|\s*$)/gi, '$1');
      t = lead(t.replace(/(^|[.!?…]\s+)(?:well|so|okay so|I mean)(?:,|\.\.\.|…)\s*/gi, '$1'));
      t = t.replace(/,\s*(?:like|I mean),\s*/gi, ' ');
      t = t.replace(/\s+([,.!?…])/g, '$1').replace(/,\s*,/g, ',').replace(/,(?=[.!?…])/g, '').replace(/\s{2,}/g, ' ').trim();
    }
    if (!/[\p{L}\p{N}]/u.test(t)) return '';
    if (upper) t = t.replace(/^([^\p{L}]*)(\p{Ll})/u, (m, a, b) => a + b.toUpperCase());
    return t;
  }

  function endsSentence(t) { return /[.!?♪]["'”)\]]*$/.test(stripTags(t).trim()) && !/(\.\.\.|…)$/.test(stripTags(t).trim()); }
  const EN_OPEN = /\b(and|but|or|so|because|if|when|while|that|which|who|whom|whose|where|to|the|a|an|of|for|with|in|on|at|from|by|about|into|my|your|his|her|its|our|their|is|are|was|were|be|been|being|have|has|had|will|would|can|could|should|must|might|not|than|as|just|even|very)$/i;
  // Does a subtitle's last sentence continue in the next subtitle?
  function continues(a, b, gap) {
    if (gap > 2500) return false;
    const x = stripTags(a).trim(), y = stripTags(b).trim();
    if (!x || !y) return false;
    const yLower = /^(?:\.\.\.|…)?\s*[\p{Ll}]/u.test(y), yEll = /^(?:\.\.\.|…)/.test(y);
    if (/(\.\.\.|…)$/.test(x)) return yEll || yLower;
    if (/[.!?♪]["'”)\]]*$/.test(x)) return false;
    return yLower || yEll || /[,;:–—-]$/.test(x) || EN_OPEN.test(x);
  }

  // Splits subtitles into translation units: whole sentences, possibly running over several subtitles.
  // Each part knows which subtitle (n) and which speaker line (k) it came from. A subtitle that is
  // only a sound description ([door slams], kept to be translated) is a unit of its own.
  function buildUnits(cues, opts) {
    const units = [];
    let cur = null, last = null;
    for (const c of cues) {
      if (c.removed || !c.en) { cur = null; continue; }
      const dlg = isDialogue(c.en), sound = !stripTags(cleanSDH(c.en, opts.labels)).trim();
      const lines = dlg ? c.en.split('\n').map(l => l.replace(/^((?:<[^>]+>)*)\s*[-–—]\s*/, '$1')) : [c.en.split('\n').join(' ')];
      lines.forEach((raw, k) => {
        const text = stripTags(raw).replace(/\s+/g, ' ').trim();
        // "Well, well." and "Uh-uh." look like fillers and are not: what the phrasebook knows stays as it is.
        const clean = opts.fillers && !phrasebook(text) ? preClean(text) : text;
        const part = { n: c.n, k, en: text, clean };
        if (cur && k === 0 && !dlg && !sound && last && continues(last.en, text, c.start - last.end) && cur.parts.length < 4) cur.parts.push(part);
        else { cur = { parts: [part] }; units.push(cur); }
        if (dlg || sound || endsSentence(text)) cur = null;
      });
      last = { en: dlg ? '' : stripTags(c.en).replace(/\s+/g, ' ').trim(), end: c.end };
    }
    for (const u of units) {
      const live = u.parts.filter(p => p.clean);
      u.text = live.map((p, i) => {
        let t = p.clean;
        if (i < live.length - 1) t = t.replace(/\s*(?:\.\.\.|…)$/, '');
        if (i > 0) t = t.replace(/^(?:\.\.\.|…)\s*/, '');
        return t;
      }).join(' ').replace(/\s{2,}/g, ' ').trim();
    }
    return units;
  }

  const SV_NOEND = new Set('en ett den det de dom the min din sin vår er mitt ditt sitt mina dina sina våra era hans hennes deras i på till från med av för om under över efter mot vid hos utan genom inom bland åt ur kring att och men eller som så när har hade är var ska skulle kan kunde vill ville måste får fick inte mr mrs ms miss dr herr fru'.split(' '));
  const SV_START = new Set('och men eller så att som när om eftersom därför medan innan tills fast trots utan då där vilket vilken vad hur varför vem vart'.split(' '));
  const SV_NUMWORD = new Set('två tre fyra fem sex sju åtta nio tio elva tolv tjugo trettio fyrtio femtio sextio sjuttio åttio nittio hundra tusen'.split(' '));
  const lowWord = w => stripTags(w).toLowerCase().replace(/[^\p{L}]/gu, '');
  // A number should stay on the same line as what it counts ("åtta mil", "två miljarder").
  const isNumberWord = w => /^\d[\d\s.,]*$/.test(stripTags(w)) || SV_NUMWORD.has(lowWord(w));

  // Divides one translated sentence over the subtitles it came from, in proportion to the English,
  // preferring breaks after punctuation and before conjunctions.
  function splitForParts(sv, weights) {
    const k = weights.length;
    const words = String(sv).trim().split(/\s+/).filter(Boolean);
    if (k <= 1) return [words.join(' ')];
    if (words.length <= k) { const out = words.slice(); while (out.length < k) out.push(''); return out; }
    const pos = [0];
    for (let j = 0; j < words.length; j++) pos.push(pos[j] + visLen(words[j]) + (j ? 1 : 0));
    const total = pos[words.length], W = weights.reduce((a, b) => a + b, 0) || k;
    const targets = [];
    let acc = 0;
    for (let i = 0; i < k - 1; i++) { acc += weights[i] || 1; targets.push(total * acc / W); }
    const gap = j => {
      const prev = stripTags(words[j - 1]);
      let c = 0;
      if (/[.!?…]["'”)]*$/.test(prev)) c -= 16;
      else if (/[,;:]$/.test(prev) || /^[–—-]$/.test(prev)) c -= 10;
      if (SV_START.has(lowWord(words[j]))) c -= 6;
      if (SV_NOEND.has(lowWord(words[j - 1]))) c += 14;
      if (isNumberWord(words[j - 1]) && !/[,.!?]$/.test(prev)) c += 14;
      return c;
    };
    const n = words.length, INF = 1e9;
    const f = Array.from({ length: k - 1 }, () => new Array(n + 1).fill(INF));
    const from = Array.from({ length: k - 1 }, () => new Array(n + 1).fill(-1));
    for (let j = 1; j <= n - (k - 1); j++) f[0][j] = Math.abs(pos[j] - targets[0]) + gap(j);
    for (let i = 1; i < k - 1; i++) {
      for (let j = i + 1; j <= n - (k - 1 - i); j++) {
        const base = Math.abs(pos[j] - targets[i]) + gap(j);
        for (let p = i; p < j; p++) if (f[i - 1][p] + base < f[i][j]) { f[i][j] = f[i - 1][p] + base; from[i][j] = p; }
      }
    }
    let bj = -1, best = INF;
    for (let j = k - 1; j <= n - 1; j++) if (f[k - 2][j] < best) { best = f[k - 2][j]; bj = j; }
    const cuts = [bj];
    for (let i = k - 2; i > 0; i--) cuts.unshift(from[i][cuts[0]]);
    const out = [];
    let s = 0;
    for (const c of [...cuts, n]) { out.push(words.slice(s, c).join(' ')); s = c; }
    return out.map((t, i) => (i < k - 1 ? t.replace(/\s*[–—-]$/, '') : t).replace(/^[–—-]\s+/, '').trim());
  }

  // Standard Swedish subtitle wording for very common short lines: what a translator gets wrong when it sees
  // nothing else ("Hands up!" came back as "Det går väl upp!", "Us." as "USA."), and what Swedish says otherwise.
  // [English variants, Swedish, kind]: kind '?' questions, '!' exclamations, '.' statements and exclamations, '' any.
  // The Swedish gets the mark of the English, unless it has one of its own.
  const PHRASEBOOK = [
    ["i'm sorry|i am sorry|sorry|so sorry", 'Förlåt', '.'],
    ['sorry|pardon|pardon me|excuse me', 'Ursäkta', '?'],
    ['excuse me|pardon me', 'Ursäkta', '.'],
    ['thank you|thanks', 'Tack', ''],
    ['thank you so much|thank you very much|thanks a lot|thanks so much', 'Tack så mycket', ''],
    ["you're welcome", 'Ingen orsak', '.'],
    ['no problem', 'Inga problem', '.'],
    ['come on', 'Kom igen', '.'],
    ["let's go", 'Nu går vi', '.'],
    ["come on, let's go", 'Kom, så går vi', '.'],
    ["let's go home", 'Nu går vi hem', '.'],
    ["let's eat", 'Nu äter vi', '.'],
    ["let's see", 'Få se', '.'],
    ['let me see', 'Får jag se', '.'],
    ["let's do it|let's do this", 'Nu gör vi det', '.'],
    ["let's get out of here", 'Vi sticker härifrån', '.'],
    ['oh, my god|oh my god|my god|oh god|oh, god|oh, my gosh|oh my gosh|jesus|oh, jesus|jesus christ|oh, jesus christ', 'Herregud', '.'],
    ['thank god', 'Gudskelov', '.'],
    ['what the hell', 'Vad fan', ''],
    ['what the fuck', 'Vad i helvete', ''],
    ['damn it|dammit|goddamn it|goddammit|god damn it', 'Fan också', '.'],
    ['shit|oh, shit|oh shit|fuck|oh, fuck|oh fuck|damn', 'Fan', '.'],
    ['holy shit', 'Fy fan', '.'],
    ["i don't know", 'Jag vet inte', '.'],
    ['i know', 'Jag vet', '.'],
    ['i see', 'Jag förstår', '.'],
    ["i'm fine", 'Jag mår bra', '.'],
    ['okay|ok|all right|alright', 'Okej', ''],
    ['yeah|yes', 'Ja', ''],
    ['yep|yup', 'Japp', '.'],
    ['no|nope', 'Nej', ''],
    ['hey', 'Hallå', '!'],
    ['hey|hi|hello', 'Hej', '.'],
    ['hello', 'Hallå', '?'],
    ['bye|goodbye|good bye|good-bye|bye-bye|bye bye', 'Hej då', '.'],
    ["good night|goodnight|night|'night", 'God natt', '.'],
    ['good morning|morning', 'God morgon', '.'],
    ['good luck|break a leg', 'Lycka till', '.'],
    ['bless you', 'Prosit', '.'],
    ['here you go|here you are|there you go', 'Varsågod', '.'],
    ['hold on|hang on|wait a minute|wait a second|just a minute|just a second', 'Vänta lite', '.'],
    ['wait', 'Vänta', '.'],
    ['never mind', 'Strunt samma', '.'],
    ['forget it', 'Glöm det', '.'],
    ['calm down', 'Lugna dig', '.'],
    ['take care', 'Sköt om dig', '.'],
    ['be careful', 'Var försiktig', '.'],
    ["don't worry", 'Oroa dig inte', '.'],
    ['trust me', 'Lita på mig', '.'],
    ['me too|me, too|same here|so do i|so am i|so did i', 'Jag med', '.'],
    ['you too|you, too', 'Du med', '.'],
    ['same to you|likewise', 'Detsamma', '.'],
    ['me neither', 'Inte jag heller', '.'],
    ['of course', 'Självklart', '.'],
    ['sure', 'Visst', '.'],
    ['exactly', 'Precis', '.'],
    ['good', 'Bra', '.'],
    ['great', 'Toppen', '.'],
    ['perfect', 'Perfekt', '.'],
    ['good job|well done|nice work|nice job', 'Bra jobbat', '.'],
    ['please', 'Snälla', '.'],
    ['help', 'Hjälp', '.'],
    ['stop it', 'Sluta', '.'],
    ['shh|shush|hush', 'Tyst', '.'],
    ['oops|whoops', 'Hoppsan', '.'],
    ['ouch|ow', 'Aj', '.'],
    ['uh-huh|mm-hmm|mhm|mm-hm', 'Mm', ''],
    ['i love you', 'Jag älskar dig', '.'],
    ['i love you too', 'Jag älskar dig också', '.'],
    ['i miss you', 'Jag saknar dig', '.'],
    ['see you|see you later|see ya|see you around', 'Vi ses', '.'],
    ['see you tomorrow', 'Vi ses i morgon', '.'],
    ['happy birthday', 'Grattis på födelsedagen', '.'],
    ['congratulations|congrats', 'Grattis', '.'],
    ['merry christmas', 'God jul', '.'],
    ['happy new year', 'Gott nytt år', '.'],
    ["let's call it a night|let's just call it a night", 'Nu räcker det för i kväll', '.'],
    ["let's call it a day|let's just call it a day", 'Nu räcker det för i dag', '.'],
    ["i'm coming|coming", 'Jag kommer', '.'],
    ['come here', 'Kom hit', '.'],
    ['come in', 'Kom in', '.'],
    ['sit down', 'Sätt dig', '.'],
    ['get out', 'Ut', '.'],
    ['leave me alone', 'Lämna mig i fred', '.'],
    ['let me go', 'Släpp mig', '.'],
    ['hurry up|hurry', 'Skynda dig', '.'],
    ['i promise', 'Jag lovar', '.'],
    ['i swear', 'Jag svär', '.'],
    ["it's okay|it's ok|it's all right", 'Det är lugnt', '.'],
    ["it'll be fine|it'll be okay|it'll be all right|it's going to be okay|it's gonna be okay|it's going to be all right|it's gonna be all right|everything will be fine|everything will be okay|everything will be all right|everything's gonna be okay", 'Det ordnar sig', '.'],
    ['i have no idea|no idea|beats me', 'Ingen aning', '.'],
    ["i don't care", 'Jag bryr mig inte', '.'],
    ['whatever', 'Strunt samma', '.'],
    ['not now', 'Inte nu', ''],
    ['not yet', 'Inte än', ''],
    ['nothing', 'Ingenting', ''],
    ['what', 'Vad', '?'], ['why', 'Varför', '?'], ['who', 'Vem', '?'], ['where', 'Var', '?'], ['how', 'Hur', '?'], ['when', 'När', '?'],
    ['really', 'Verkligen', ''],
    ['seriously', 'Seriöst', ''],
    ['right', 'Eller hur', '?'],
    ['are you okay|are you ok|are you all right|you okay|you ok|you all right', 'Är du okej', '?'],
    ["what's going on", 'Vad händer', '?'],
    ["what's wrong|what's the matter", 'Vad är det', '?'],
    ['what happened', 'Vad hände', '?'],
    ['are you sure', 'Är du säker', '?'],
    ['what do you mean', 'Hur menar du', '?'],
    ['how are you', 'Hur mår du', '?'],
    ['how are you doing', 'Hur är det', '?'],
    ['you know what', 'Vet du vad', '?'],
    ['guess what', 'Gissa vad', '?'],
    ['mom', 'Mamma', ''], ['dad', 'Pappa', ''],
    // Orders and warnings.
    ['go|hit it', 'Kör', '!'],
    ['go, go, go|go, go', 'Kör, kör, kör', '.'],
    ['run', 'Spring', '.'],
    ['move', 'Flytta på dig', '!'],
    ['move over', 'Flytta på dig', '.'],
    ['move it', 'Sätt fart', '.'],
    ['go away|get lost|beat it', 'Försvinn', '.'],
    ['get away from me', 'Bort från mig', '.'],
    ['get off me|get off of me|get your hands off me', 'Släpp mig', '.'],
    ['stay back|keep back|stand back', 'Håll avstånd', '.'],
    ['get back', 'Backa', '!'],
    ['get down', 'Ner', '!'],
    ['get in', 'Hoppa in', '.'],
    ['freeze', 'Stå still', '!'],
    ['hands up|put your hands up|hands in the air|get your hands up', 'Upp med händerna', '.'],
    ['drop it', 'Släpp den', '!'], ['drop it', 'Släpp det', '.'],
    ['kill him', 'Döda honom', '.'], ['kill her', 'Döda henne', '.'], ['kill them', 'Döda dem', '.'],
    ['shoot|fire at will', 'Skjut', '!'],
    ['hold your fire|hold fire', 'Skjut inte', '.'],
    ['fall back', 'Dra er tillbaka', '!'],
    ['open up', 'Öppna', '.'],
    ['wake up', 'Vakna', '.'],
    ['attention', 'Giv akt', '!'],
    ['easy', 'Lugn', '.'], ['easy, easy|easy now|easy, now', 'Lugn, lugn', '.'],
    ['cut it out|knock it off|give me a break|gimme a break', 'Lägg av', '.'],
    ['enough', 'Det räcker', '.'],
    ['have a seat|take a seat', 'Slå dig ner', '.'],
    ['help yourself', 'Ta för dig', '.'],
    ['go to bed', 'Gå och lägg dig', '.'],
    ['go to sleep', 'Sov nu', '.'],
    ['sweet dreams', 'Dröm sött', '.'],
    ['speak up', 'Tala högre', '.'],
    ['somebody help me|someone help me|somebody help|someone help', 'Hjälp mig', '.'],
    ['hey, you|hey you', 'Du där', '.'],
    ['hey, man|hey man|hey, guys|hey guys|hi, guys|hi guys|hey, dude', 'Tjena', '.'],
    ['suit yourself|as you wish|as you like|whatever you say|whatever you want|have it your way', 'Som du vill', '.'],
    ["mind your own business|it's none of your business|that's none of your business|none of your business", 'Det angår dig inte', '.'],
    ['shame on you', 'Du borde skämmas', '.'],
    ['serves you right', 'Rätt åt dig', '.'],
    ['bring it on', 'Kom an', '.'],
    // Answers.
    ['uh-uh|nuh-uh|unh-unh|mm-mm', 'Nej', '.'],
    ['no way', 'Aldrig i livet', '.'],
    ['very well', 'Då så', '.'],
    ['fair enough', 'Okej då', '.'],
    ['makes sense|that makes sense', 'Det låter rimligt', '.'],
    ['deal|agreed|it\'s a deal', 'Överens', ''],
    ['got it|gotcha|roger|roger that|copy|copy that|understood', 'Uppfattat', ''],
    ["i got it|i've got it", 'Jag har det', '.'],
    ['you got it', 'Ska bli', '.'],
    ['you bet', 'Absolut', '.'],
    ['i bet', 'Det tror jag det', '.'],
    ['i can', 'Det kan jag', '.'], ['i am', 'Det är jag', '.'], ['i will', 'Det ska jag', '.'], ['i do', 'Det gör jag', '.'], ['i did', 'Det gjorde jag', '.'],
    ["i'm afraid so", 'Jag är rädd för det', '.'], ["i'm afraid not", 'Tyvärr inte', '.'],
    ["i mean it", 'Jag menar allvar', '.'],
    ["i told you so|told you so|i told you so, didn't i", 'Vad var det jag sa?', '.'],
    ['i told you', 'Jag sa ju det', '.'],
    ['i quit', 'Jag slutar', '.'],
    ["i'd love to|i would love to|i'd be happy to|i'd be glad to", 'Gärna', '.'],
    ["i'd like that|i would like that", 'Det vore trevligt', '.'],
    ["i'll be right back|i'll be right there|be right back|be right there|i'll be right with you", 'Jag kommer strax', '.'],
    ["i'll be fine|i'll be okay|i'll be all right", 'Jag klarar mig', '.'],
    ["i'll do it", 'Jag gör det', '.'],
    ["i'll get it", 'Jag tar det', '.'],
    ['i wish', 'Om det vore så väl', '.'], ['you wish', 'Det skulle du vilja', '.'],
    ["that'll be all|that will be all", 'Det var allt', '.'],
    ["that's it", 'Är det allt', '?'],
    ['here we go', 'Nu kör vi', '.'],
    ['nice to meet you|pleased to meet you|glad to meet you|good to meet you|a pleasure to meet you|pleasure to meet you', 'Trevligt att träffas', '.'],
    ['how do you do', 'God dag.', ''],
    ['my pleasure|the pleasure is mine|the pleasure is all mine', 'Nöjet är mitt', '.'],
    ['long time no see|long time, no see', 'Det var länge sen', '.'],
    ['good for you', 'Kul för dig', '.'],
    ['good boy', 'Duktig pojke', '.'], ['good girl', 'Duktig flicka', '.'],
    ['lucky you', 'Du har tur', '.'],
    ['never better', 'Bättre än någonsin', '.'],
    ['never again', 'Aldrig mer', '.'],
    ['well, well|well, well, well', 'Ser man på', '.'],
    ['big deal', 'Än sen?', '.'],
    ['speaking', 'Det är jag', '.'],
    ['beautiful', 'Vackert', '.'], ['crazy', 'Galet', '.'], ['us', 'Vi', '.'],
    ['sir', 'Sir', ''], ["ma'am", 'Frun', ''], ['doctor', 'Doktorn', ''], ['boss', 'Chefen', ''],
    // Questions.
    ['so|so what', 'Än sen', '?'],
    ['well', 'Nå', '?'],
    ['and then|then what', 'Och sen', '?'],
    ['now what|what now', 'Vad gör vi nu', '?'],
    ['what for', 'Varför det', '?'],
    ['what about you|how about you|and you', 'Och du', '?'],
    ['what about me|how about me', 'Och jag då', '?'],
    ['what can i get you', 'Vad vill du ha', '?'],
    ['come again', 'Vad sa du', '?'],
    ['is that so', 'Jaså', '?'],
    ['is that it', 'Är det allt', '?'],
    ['are you serious|you serious|are you for real', 'Menar du allvar', '?'],
    ['are you kidding|are you kidding me|you kidding|you kidding me|are you joking', 'Skämtar du', '?'],
    ['are you with me|you with me', 'Är du med', '?'],
    ['do you|you do', 'Gör du det', '?'], ['did you|you did', 'Gjorde du det', '?'], ['are you|you are', 'Är du det', '?'], ['will you|you will', 'Ska du det', '?'],
    ['promise|you promise|do you promise', 'Lovar du', '?'],
    // Said in anger. Subtitles do not soften it.
    ['fuck you|fuck off|screw you|go to hell|piss off|go fuck yourself|up yours', 'Dra åt helvete', '.'],
    ['you bastard|you son of a bitch|you motherfucker|you fucker', 'Din jävel', '.'],
    ['bastard|motherfucker', 'Jävel', '.'], ['son of a bitch', 'Jävlar', '!'],
    ['you bitch', 'Din subba', '.'], ['bitch', 'Subba', '.'],
    ['you asshole', 'Din skitstövel', '.'], ['asshole', 'Skitstövel', '.'],
    ['you liar', 'Din lögnare', '.'],
    // On the radio, in court, on the set.
    ['over', 'Kom', '.'], ['over and out', 'Klart slut', '.'],
    ['your honor|your honour', 'Ers nåd', ''], ['sustained', 'Bifalles', '.'], ['overruled', 'Avslås', '.'],
    ['order|order, order|order in the court', 'Ordning i salen', '!'], ['case dismissed', 'Målet avskrivs', '.'],
    ['cut', 'Bryt', '!'], ['action', 'Tagning', '!']
  ];
  const PB = (() => {
    const m = new Map();
    for (const [en, sv, kind] of PHRASEBOOK) for (const v of en.split('|')) { const key = v + '|' + kind; if (!m.has(key)) m.set(key, sv); }
    return m;
  })();
  function phrasebook(text) {
    const t = stripTags(text).toLowerCase().replace(/[‘’]/g, "'").replace(/["“”]/g, '').replace(/\s+/g, ' ').trim();
    const mm = /^(.*?)\s*([.!?…]+|\.\.\.)?$/.exec(t);
    if (!mm || !mm[1]) return null;
    const base = mm[1].replace(/[,;:]$/, ''), p = mm[2] || '';
    const kind = p.includes('?') ? '?' : p.includes('!') ? '!' : (p === '…' || p === '...') ? '…' : '.';
    const order = kind === '?' ? ['?', ''] : kind === '!' ? ['!', '.', ''] : ['.', ''];
    for (const k of order) {
      const sv = PB.get(base + '|' + k);
      if (sv) return /[.!?…]$/.test(sv) ? sv : sv + (kind === '?' ? '?' : kind === '!' ? '!' : kind === '…' ? '…' : '.');
    }
    return null;
  }

  const EN_NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, 'a hundred': 100 };
  const SV_NUMW = { en: 1, ett: 1, 'två': 2, tre: 3, fyra: 4, fem: 5, sex: 6, sju: 7, 'åtta': 8, nio: 9, tio: 10, elva: 11, tolv: 12, femton: 15, tjugo: 20, trettio: 30, fyrtio: 40, femtio: 50, sextio: 60, sjuttio: 70, 'åttio': 80, nittio: 90, hundra: 100 };
  const SV_DIGIT = { 2: 'två', 3: 'tre', 4: 'fyra', 5: 'fem', 6: 'sex', 7: 'sju', 8: 'åtta', 9: 'nio', 10: 'tio' };
  // A length said in another unit is said in round figures: half a kilometre under ten, two figures above
  // ("eighty miles" is "130 km", not 129).
  const comma = x => String(x).replace('.', ',');
  const round2 = x => { const e = 10 ** Math.max(0, Math.floor(Math.log10(x)) - 1); return Math.round(x / e) * e; };
  const km = x => `${comma(x < 10 ? Math.max(0.5, Math.round(x * 2) / 2) : round2(x))} km`;
  const metres = x => `${comma(x < 10 ? Math.round(x * 10) / 10 : round2(x))} meter`;
  const MILE = 1.609344;

  // The engine starts a short answer with a small letter ("Go on." - "fortsätt."), writes others in capitals
  // ("Stop." - "STOPP.") and takes "..." for the end of a sentence ("It... it was" - "Det... Det var"). The
  // English says how it should be. One sentence at a time.
  function likeEnglish(sv, en) {
    let t = String(sv ?? '').trim();
    const src = stripTags(en).trim(), letters = x => stripTags(x).replace(/[^\p{L}]/gu, '');
    const a = letters(src), b = letters(t);
    if (b.length > 2 && b === b.toUpperCase() && a !== a.toUpperCase() && !src.split(/[^\p{L}]+/u).includes(b)) {
      t = t.toLowerCase();
      for (const m of src.matchAll(/(?<=\p{L}[,;:]? )\p{Lu}[\p{L}'’-]*/gu)) if (m[0].length > 1) t = t.replace(new RegExp(`(?<![\\p{L}])${m[0].toLowerCase()}(?![\\p{L}])`, 'u'), m[0]);
    }
    if (/^[^\p{L}]*\p{Lu}/u.test(src) || /^[^\p{L}]*\d/u.test(src)) t = t.replace(/^([^\p{L}\d]*)(\p{Ll})/u, (m, x, y) => x + y.toUpperCase());
    const dots = /(?:\.\.\.|…)\s+["'(]?(\p{L})/gu, from = [...src.matchAll(dots)];
    if (from.length) {
      let i = 0;
      if ([...t.matchAll(dots)].length === from.length) t = t.replace(dots, m => { const e = from[i++][1]; return e === e.toLowerCase() || e === 'I' ? m.slice(0, -1) + m.slice(-1).toLowerCase() : m.slice(0, -1) + m.slice(-1).toUpperCase(); });
    }
    return t;
  }

  // Fixes typical machine-translation slips in Swedish subtitles. `notes` collects what changed. With `keep`
  // the hesitations stay, for who has asked for them.
  function postFix(sv, en, notes, keep) {
    let t = String(sv ?? '').trim();
    const src = String(en ?? '');
    const fix = (re, rep, note) => { const t2 = t.replace(re, rep); if (t2 !== t) { t = t2; if (note && !notes.includes(note)) notes.push(note); } };
    const cap = (m, word) => (m[0] === m[0].toUpperCase() ? word[0].toUpperCase() + word.slice(1) : word);
    // Swedish fillers that slipped through
    if (!keep) {
      fix(/^(?:Äh|Öh|Eh|Hm+|Ehm)[,.…]?\s+(\p{L})/u, (m, l) => l.toUpperCase(), 'Filler removed');
      fix(/,\s*(?:typ|liksom|du vet),\s*/g, ' ', 'Filler removed');
    }
    // An apology is "Förlåt"
    if (/\b(?:i'?m|i am)\s+(?:so\s+|really\s+|very\s+|truly\s+)?sorry\b(?!\s*(?:for|about|to|that|if|but)\b)/i.test(src)) fix(/\b[Jj]ag är (?:så |verkligen |väldigt )?ledsen\b(?!\s+för)/u, m => cap(m, 'förlåt'), '"I\'m sorry" as an apology is "Förlåt"');
    // False friends
    if (/\beventually\b/i.test(src)) fix(/\b[Ee]ventuellt\b/u, m => cap(m, 'till slut'), '"Eventually" is "till slut"');
    if (/\bactually\b/i.test(src)) fix(/\b[Aa]ktuellt\b/u, m => cap(m, 'faktiskt'), '"Actually" is "faktiskt"');
    if (/\bbillions?\b/i.test(src) && !/\btrillions?\b/i.test(src)) fix(/\b([Bb])iljon(er|en|erna)?\b/gu, (m, b, s) => (b === 'B' ? 'M' : 'm') + 'iljard' + (s || ''), 'A billion is a "miljard"');
    if (/\bguys\b/i.test(src) && !/\b(?:those|these|the|two|three|some|other|bad|good|nice|tough)\s+guys\b/i.test(src)) fix(/\bkillar\b/u, 'allihop', '"Guys" to a group is "allihop"');
    if (/\b(?:oh,?\s+)?my god\b/i.test(src)) fix(/(?<![\p{L}])(?:[ÅåOo]h?,?\s+)?[Mm]in [Gg]ud(?![\p{L}])/u, m => cap(m, 'herregud'), '"Oh my God" is "Herregud"');
    // Miles, feet and mph to metric, when the translator kept the English unit or the same number, or took a
    // mile for a kilometre ("fifty miles" as "fem mil", which is fifty kilometres)
    fix(/(\d+)\s*(?:mph|miles? i timmen|engelska mil i timmen|mil i timmen)\b/giu, (m, n) => `${Math.max(5, Math.round(n * MILE / 5) * 5)} km/h`, 'mph converted to km/h');
    fix(/(\d+(?:[.,]\d+)?)\s*(?:engelska\s+mil|miles?)\b/giu, (m, n) => km(parseFloat(n.replace(',', '.')) * MILE), 'Miles converted to km');
    const mileNums = [...src.matchAll(/\b(\d+(?:[.,]\d+)?|[a-z]+(?:-[a-z]+)?)\s+miles?\b/gi)].map(m => {
      const w = m[1].toLowerCase();
      if (/^\d/.test(w)) return parseFloat(w.replace(',', '.'));
      const [a, b] = w.split('-');
      return EN_NUM[a] != null ? EN_NUM[a] + (b && EN_NUM[b] ? EN_NUM[b] : 0) : NaN;
    }).filter(x => !Number.isNaN(x));
    if (mileNums.length) {
      fix(/(?<![\p{L}\d])(\d+(?:[.,]\d+)?|\p{L}+)\s+mil(?![\p{L}])/gu, (m, n) => {
        const v = /^\d/.test(n) ? parseFloat(n.replace(',', '.')) : SV_NUMW[n.toLowerCase()];
        const miles = v == null ? null : mileNums.includes(v) ? v : mileNums.includes(v * 10) ? v * 10 : null;
        return miles == null ? m : km(miles * MILE);
      }, 'Miles converted to km');
      fix(/(?<![\p{L}\d])(\d+(?:[.,]\d+)?)\s*km(?![\p{L}])/gu, (m, n) => {
        const v = parseFloat(n.replace(',', '.'));
        return mileNums.includes(v) ? km(v * MILE) : m;
      }, 'Miles converted to km');
    }
    fix(/(\d+(?:[.,]\d+)?)\s*(?:fot|feet)\b/giu, (m, n) => metres(parseFloat(n.replace(',', '.')) * 0.3048), 'Feet converted to metres');
    // Money, titles, clock times
    fix(/\$\s?(\d[\d\s.,]*\d|\d)(\s+(?:miljoner|miljarder|tusen))?/g, (m, n, mult) => `${n.trim()}${mult || ''} dollar`);
    // Titles as the film says them, all through it: the translator writes "mr Loren" here and "herr Loren" there
    for (const [e, title, from] of [[/\bMr\b/, 'mr', 'herr'], [/\bMrs\b/, 'mrs', 'fru'], [/\bMiss\b/, 'miss', 'fröken'], [/\bMs\b/, 'ms', 'fru|fröken']])
      if (e.test(src)) for (const m of src.matchAll(new RegExp(e.source + '\\.?\\s+(\\p{Lu}[\\p{L}\'’-]*)', 'gu'))) fix(new RegExp(`(?<![\\p{L}])(?:${from})(?=\\s+${m[1].replace(/['’]s?$/, '')})`, 'giu'), x => cap(x, title));
    fix(/\b(Mr|Mrs|Ms|Dr)\.?(?=\s+\p{Lu})/gu, (m, x, off, all) => (/(?:^|[.!?]\s+|["'(]\s*)$/.test(all.slice(0, off)) ? x : x.toLowerCase()));
    fix(/\b(\d{1,2}):(\d{2})\b/g, '$1.$2');
    // Numbers two to ten in words (Netflix Swedish style), except times, decimals, dates, units, labels and a heart (<3)
    fix(/(^|[^<\d.,:–/-])(?<!(?:kl\.|klockan|nummer|nr\.?|rum|sida|kapitel|avsnitt|säsong|plats|kanal|buss|linje|spår|våning|bord)\s)\b([2-9]|10)\b(?![.,:/–-]?\d|\s\d{3}\b|\s*(?:%|procent|°|kr\b|km|kg|cm|mm|m\b|januari|februari|mars|april|maj|juni|juli|augusti|september|oktober|november|december))/giu,
      (m, pre, d, off, all) => pre + ((off + pre.length === 0 || /[.!?]\s*$/.test(all.slice(0, off + pre.length))) ? SV_DIGIT[d][0].toUpperCase() + SV_DIGIT[d].slice(1) : SV_DIGIT[d]));
    // Above ten in figures (the same guide), but not where a sentence starts, in a row with smaller ones, or for the hour
    if (!SMALL_NUM.test(t)) fix(SV_BIGNUM, (m, w, off, all) => (!all.slice(0, off).trim() || /[.!?…:"]\s*$/.test(all.slice(0, off)) || /(?<![\p{L}])(?:klockan|kl\.|halv|kvart (?:i|över)|vid|till|före|efter|omkring|runt|strax|mellan|och)\s*$/iu.test(all.slice(0, off)) ? m : String(bigNum(w))));
    // One way to write them, the phrasebook's
    fix(/(?<![\p{L}\p{N}-])([Ii])(dag|kväll|morgon|går|morse|natt|fjol)(?![\p{L}\p{N}-])/gu, '$1 $2');
    fix(/(?<![\p{L}])([Hh])ejdå(?![\p{L}])/gu, '$1ej då');
    return t.replace(/\s{2,}/g, ' ').trim();
  }
  const SMALL_NUM = /(?<![\p{L}-])(?:två|tre|fyra|fem|sex|sju|åtta|nio|tio|hundra|tusen|miljon(?:er)?|miljard(?:er)?)(?![\p{L}-])/iu;
  const SV_ONES = { '': 0, en: 1, ett: 1, 'två': 2, tre: 3, fyra: 4, fem: 5, sex: 6, sju: 7, 'åtta': 8, nio: 9 };
  const SV_TEENS = { elva: 11, tolv: 12, tretton: 13, fjorton: 14, femton: 15, sexton: 16, sjutton: 17, arton: 18, nitton: 19 };
  const SV_TENS = { tjugo: 20, trettio: 30, fyrtio: 40, femtio: 50, sextio: 60, sjuttio: 70, 'åttio': 80, nittio: 90 };
  const SV_BIGNUM = new RegExp(`(?<![\\p{L}\\p{N}-])(${Object.keys(SV_TEENS).join('|')}|(?:${Object.keys(SV_TENS).join('|')})(?:${Object.keys(SV_ONES).filter(Boolean).join('|')})?)(?![\\p{L}\\p{N}-])`, 'giu');
  function bigNum(w) {
    w = w.toLowerCase();
    if (SV_TEENS[w]) return SV_TEENS[w];
    const ten = Object.keys(SV_TENS).find(k => w.startsWith(k));
    return SV_TENS[ten] + SV_ONES[w.slice(ten.length)];
  }

  // Rebreaks lines: keeps a good two-line break, otherwise finds the best one (bottom-heavy, at phrase boundaries).
  function rebreak(text, maxLen) {
    const lines = String(text).split('\n');
    if (isDialogue(text)) return text;
    if (lines.length <= 2 && lines.every(l => visLen(l) <= maxLen)) return text;
    const flat = lines.join(' ').replace(/\s+/g, ' ').trim();
    if (visLen(flat) <= maxLen) return flat;
    const words = flat.split(' ');
    let best = null;
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(' '), b = words.slice(i).join(' ');
      const la = visLen(a), lb = visLen(b), prevRaw = stripTags(words[i - 1]);
      let cost = (Math.max(0, la - maxLen) + Math.max(0, lb - maxLen)) * 100 + Math.abs(la - lb);
      if (la > lb) cost += (la - lb) * 0.6;
      if (/[.!?…]["'”]?$/.test(prevRaw)) cost -= 30;
      else if (/[,;:]$/.test(prevRaw)) cost -= 18;
      if (SV_START.has(lowWord(words[i]))) cost -= 10;
      if (SV_NOEND.has(lowWord(words[i - 1]))) cost += 25;
      if (isNumberWord(words[i - 1]) && !/[,.!?]$/.test(prevRaw)) cost += 20;
      if (i <= 2) cost += 14;
      if (i === words.length - 1) cost += 14;
      if (!best || cost < best.cost) best = { cost, a, b };
    }
    return best ? best.a + '\n' + best.b : flat;
  }

  // House style for one subtitle's Swedish text.
  function polish(sv, o) {
    let t = String(sv ?? '').replace(/\r\n?/g, '\n');
    t = t.replace(/\.{3}/g, '…').replace(/[“”„]/g, '"').replace(/[ \t ]{2,}/g, ' ');
    t = t.split('\n').map(l => l.trim()).filter(l => stripTags(l).trim()).join('\n');
    if (isDialogue(t)) {
      const d = o.dash === 'space' ? '- ' : '-';
      t = t.split('\n').map(l => isDlgLine(l) ? l.replace(/^((?:\s*<[^>]+>)*)\s*[-–—]\s*/, (m, tags) => tags + d) : l).join('\n');
    }
    return rebreak(t, o.maxLen);
  }

  function nums(s) {
    return (stripTags(s).replace(/\b\d{1,2}[:.]\d{2}\b/g, ' ').replace(/(\d)[,\s ](?=\d{3}\b)/g, '$1').match(/\d+(?:[.,]\d+)?/g) || []).map(x => x.replace(',', '.'));
  }
  function missingNumbers(en, sv) {
    const have = new Set(nums(sv).flatMap(x => (/^\d+00$/.test(x) ? [x, String(+x / 100 + 1)] : [x])));   // "the 16th century" is "1500-talet"
    const said = stripTags(en).replace(/\d[\d.,]*(?=[\s-]*(?:miles?|mph|feet|foot|yards?|inch(?:es)?|pounds?|lbs?|ounces?|gallons?|acres?)\b)/gi, ' ');
    return [...new Set(nums(said))].filter(x => parseFloat(x) > 10 && !have.has(x) && !bigInWords(sv, parseFloat(x)));
  }
  function bigInWords(sv, n) { return [...stripTags(sv).matchAll(SV_BIGNUM)].some(m => bigNum(m[1]) === n); }
  const EN_HINT = new Set(['the', 'you', 'your', 'and', 'is', 'are', 'was', 'what', 'this', 'that', 'with', 'have', "don't", "i'm", "it's", 'of', 'to', 'not', 'we', 'they', 'he', 'she', 'will', 'would', 'can', 'just', 'my', 'me', 'it']);
  function looksEnglish(sv, en, names) {
    const even = x => stripTags(x).toLowerCase().replace(/[^\p{L}\p{N}' \n]/gu, ' ').replace(/\s+/g, ' ').trim();
    const a = even(sv), words = a.match(/[\p{L}']+/gu) || [];
    if (words.length >= 2 && a === even(en)) return words.length >= 3 || !names || ![...names].some(x => words.includes(x.toLowerCase()));
    if (words.length < 4) return false;
    const hits = words.filter(w => EN_HINT.has(w)).length;
    return hits >= 2 && hits / words.length >= 0.3;
  }

  // An English measure still there in the Swedish, with what it is in Swedish measures: "Six feet" as "sex fot".
  const EN_NUM_RE = `(?:an?\\s+)?(?:\\d+(?:[.,]\\d+)*|(?:${Object.keys(EN_NUM).filter(x => !/ /.test(x)).join('|')})(?:[\\s-]+(?:and\\s+)?(?:${Object.keys(EN_NUM).filter(x => !/ /.test(x)).join('|')}))*)`;
  function enNumber(t) {
    t = t.toLowerCase().trim();
    const d = /\d[\d,]*(?:\.\d+)?/.exec(t);
    if (d) return parseFloat(d[0].replace(/,(?=\d{3})/g, '').replace(',', '.'));
    let sum = 0;
    for (const w of t.split(/[\s-]+/)) { const v = EN_NUM[w]; if (v == null) continue; sum = v === 100 ? Math.max(1, sum) * 100 : sum + v; }
    return sum;
  }
  const UNITS = [
    ['f(?:ee|oo)t', /(?<![\p{L}])fot(?![\p{L}])/iu, (x, n) => `${x} feet is about ${metres(n * 0.3048).replace('meter', 'metres').replace(',', '.')}.`],
    ['inch(?:es)?', /(?<![\p{L}])tum(?![\p{L}])/iu, (x, n) => `${x} inches is about ${round2(n * 2.54)} cm.`],
    ['yards?', /(?<![\p{L}])yards?(?![\p{L}])/iu, (x, n) => `${x} yards is about ${round2(n * 0.9144)} metres.`],
    ['pounds?', /(?<![\p{L}])pund(?![\p{L}])/iu, (x, n) => `If this is a weight, ${x} pounds is about ${round2(n * 0.4536)} kg.`],
    ['degrees?', /(?<![\p{L}])grader(?![\p{L}])/iu, (x, n) => (n > 45 && ![90, 180, 270, 360, 720].includes(n) ? `If this is a temperature, ${x} °F is about ${Math.round((n - 32) / 1.8)} °C.` : '')],
  ].map(([en, sv, say]) => ({ en: new RegExp(`(?<![\\p{L}\\d])(${EN_NUM_RE})[\\s-]+${en}(?![\\p{L}])`, 'iu'), sv, say }));
  function unitsLeft(en, sv) {
    const e = stripTags(en).replace(/\n/g, ' '), t = stripTags(sv).replace(/\n/g, ' '), out = [];
    for (const u of UNITS) { const m = u.sv.test(t) && u.en.exec(e); const n = m && enNumber(m[1]); if (n) { const say = u.say(comma(n).replace(',', '.'), n); if (say) out.push(say); } }
    return out;
  }

  /* ---------- names ---------- */
  const TITLE = new Set(['Mr', 'Mrs', 'Ms', 'Dr', 'Miss', 'St', 'The', 'You', 'And', 'But']);
  // Written with a capital in English and still words with a Swedish of their own, so never "just a name".
  const HAS_SWEDISH = new Set(('judge doctor professor captain father mother sister brother uncle aunt auntie sheriff officer detective inspector sergeant lieutenant '
    + 'colonel general major admiral commander corporal private marshal agent president senator governor mayor minister ambassador king queen prince princess duke duchess '
    + 'lord lady count countess baron emperor coach chief boss nurse reverend pastor bishop pope madam madame sir master mistress majesty highness honor honour excellency '
    + 'grandma grandpa grandmother grandfather granny papa mama pa ma pop daddy mommy mummy son daughter doc prof counselor counsellor '
    + 'monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december '
    + 'christmas easter thanksgiving halloween god lord heaven hell bible '
    + 'america american americans africa african europe european asia asian germany german germans poland polish france french spain spanish italy italian italians sweden swedish '
    + 'swede swedes norway norwegian denmark danish finland finnish iceland switzerland swiss austria austrian belgium belgian greece greek greeks turkey turkish russia russian '
    + 'russians china chinese japan japanese korea korean india indian indians egypt egyptian morocco brazil mexico mexican mexicans canada canadian cuba cuban ireland irish '
    + 'scotland scottish england english britain british wales welsh netherlands dutch hungary hungarian romania czechoslovakia yugoslavia ukraine rome roman romans vienna moscow '
    + 'copenhagen florence naples athens venice milan geneva prague warsaw brussels lisbon cologne munich crete sicily jew jews jewish nazi nazis christian christians muslim '
    + 'muslims catholic catholics protestant latin arabic hebrew arab arabs united states kingdom north south east west northern southern eastern western').split(' '));
  const properWords = t => (stripTags(t).match(/\p{Lu}[\p{L}'’-]*/gu) || []).map(w => w.replace(/['’]s?$/, '')).filter(w => w.length > 1);
  // Which names of the English are gone from the Swedish, as Map(n -> [name]). The file itself says which words
  // are names that stay: one that is there in most places and gone in a few was translated in those ("Red, come
  // here" as "Röd, kom hit"); one that is nowhere (Friday, German) is an ordinary word. What you wrote is yours.
  function lostNames(cues, names) {
    const seen = new Map(), miss = [], low = cues.map(c => ` ${stripTags(c.sv || '').toLowerCase().replace(/[^\p{L}\p{N}'’-]+|(?<!\p{L})-+|-+(?!\p{L})/gu, ' ').replace(/ {2,}/g, ' ')} `);
    for (const c of cues) {
      if (c.removed || !c.sv || !c.en || c.by === 'you' || c.by === 'file' || c.by === 'phrasebook') continue;
      const i = c.n - 1, over = k => { const [a, b] = k < i ? [cues[k], c] : [c, cues[k]]; return a && b && !a.removed && !b.removed && continues(a.en, b.en, b.start - a.end) ? low[k] : ''; };
      const near = low[i] + over(i - 1) + over(i + 1);
      for (const w of new Set(properWords(c.en))) {
        if (!names.has(w) || TITLE.has(w) || HAS_SWEDISH.has(w.toLowerCase())) continue;
        const l = w.toLowerCase(), s = seen.get(w) || { kept: 0, gone: 0 };
        seen.set(w, s);
        // In a sentence over two subtitles the name may have moved to the other one.
        if ([l, l + 's', l + "'s", l + '’s'].some(x => low[i].includes(` ${x} `))) s.kept++;
        else if (!near.includes(` ${l} `) && !near.includes(` ${l}s `)) { s.gone++; miss.push([c.n, w]); }
      }
    }
    const out = new Map();
    for (const [n, w] of miss) { const s = seen.get(w); if (s.kept >= s.gone) { if (!out.has(n)) out.set(n, []); out.get(n).push(w); } }
    return out;
  }
  function distance(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))); row = next; }
    return row[b.length];
  }
  // Puts a lost name back where it is certain which word stands in its place: one spelt almost as it is
  // ("Lans" for Lance), or the one called out at the same end of the line ("Röd, kom hit."). null when it is not.
  function putNameBack(en, sv, name) {
    const known = new Set((stripTags(en).toLowerCase().match(/[\p{L}'’-]+/gu) || []));
    const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let best = null;
    for (const m of stripTags(sv).matchAll(/(?<![\p{L}])\p{L}[\p{L}-]*/gu)) {
      const w = m[0].toLowerCase(), n = name.toLowerCase();
      if (w[0] !== n[0] || known.has(w) || w.length < 3) continue;
      const whole = distance(w, n), stem = /s$/.test(w) && !/s$/.test(n) ? distance(w.slice(0, -1), n) : Infinity, g = Math.min(whole, stem);
      if (g <= Math.ceil(n.length / 3) && (!best || g < best.g)) best = { g, w: m[0], own: stem < whole || (stem === whole && new RegExp(`${esc(name)}['’]s`, 'u').test(en)) };
    }
    if (best) return sv.replace(new RegExp(`(?<![\\p{L}])${esc(best.w)}(?![\\p{L}])`, 'u'), name + (best.own ? 's' : ''));
    const L = stripTags(en).split('\n'), S = String(sv).split('\n');
    for (const [e, i] of L.length === S.length ? L.map((l, i) => [l, i]) : [[L.join(' '), 0]]) {
      const line = L.length === S.length ? S[i] : S.join('\n');
      let t = line;
      if (new RegExp(`^\\s*(?:[-–—]\\s*)?${esc(name)}[,!]\\s`, 'u').test(e)) t = line.replace(/^(\s*(?:<[ibu]>)?(?:[-–—]\s*)?)\p{L}+(?=[,!]\s)/u, (m, a) => a + name);
      else if (new RegExp(`,\\s+${esc(name)}[.!?…]*\\s*$`, 'u').test(e)) t = line.replace(/(,\s+)\p{L}+(?=[.!?…]*(?:<\/[ibu]>)?\s*$)/u, (m, a) => a + name);
      if (t !== line) return L.length === S.length ? S.map((l, k) => (k === i ? t : l)).join('\n') : t;
    }
    return null;
  }

  /* ---------- when each subtitle comes and goes ---------- */
  const GAP = 84, LONGEST = 7000, SHORTEST = 833;   // two frames, seven seconds, five sixths of a second
  const chars = t => String(t || '').split('\n').reduce((n, l) => n + visLen(l), 0);
  // The times that go into the saved file, [{ start, end }] in the list's order. A subtitle too fast to read
  // stays up to a second longer where there is a pause after it (o.extend). With o.borrow it also takes up to a
  // quarter of a second from the subtitle it touches, first the one after and then the one before, when that
  // one has time to spare, or starts that much earlier in the pause before it.
  function planTimes(cues, o) {
    const out = cues.map(c => ({ start: c.start, end: c.end }));
    const act = [];
    cues.forEach((c, i) => { if (!c.removed && (c.en || c.sv)) { const n = c.sv ? chars(c.sv) : 0; act.push({ c, t: out[i], need: n ? Math.max(n / o.cps * 1000, SHORTEST) : 0 }); } });
    // The latest a subtitle may stay in the pause after it.
    const until = k => { const x = act[k], nx = act[k + 1]; return Math.max(x.t.end, Math.min(x.c.end + 1000, x.c.start + LONGEST, nx ? nx.t.start - GAP : Infinity)); };
    const lack = x => (x.need ? x.need - (x.t.end - x.t.start) : 0);
    if (o.extend) act.forEach((x, k) => { if (lack(x) > 0) x.t.end = Math.round(Math.min(x.t.start + x.need, until(k))); });
    if (o.borrow) {
      act.forEach((x, k) => {
        const nx = act[k + 1], pv = act[k - 1];
        if (lack(x) <= 0) return;
        if (nx && nx.need && nx.c.start - x.c.end < 500) {
          const more = o.extend ? until(k + 1) - nx.t.end : 0;
          const give = Math.round(Math.min(lack(x), 250 - (nx.t.start - nx.c.start), more - lack(nx)));
          if (give >= 20) { x.t.end += give; nx.t.start += give; if (lack(nx) > 0) nx.t.end = Math.round(nx.t.end + lack(nx)); }
        }
        const room = 250 - (x.c.start - x.t.start);
        if (lack(x) <= 0 || room < 20) return;
        const gap = pv ? x.t.start - pv.t.end : Infinity;
        if (gap > GAP) { const give = Math.round(Math.min(lack(x), room, gap - GAP, x.t.start)); if (give >= 20) x.t.start -= give; }
        else if (pv.need) { const give = Math.round(Math.min(lack(x), room, -lack(pv))); if (give >= 20) { x.t.start -= give; pv.t.end -= give; } }
      });
    }
    return out;
  }

  // How many characters can be read in so many milliseconds.
  const roomFor = (ms, o) => Math.floor((o.cps + 0.05) * ms / 1000 + 1e-9);

  // Reading speed, line lengths, display-time extension and issues for one subtitle. `at` is its place in
  // planTimes; without it the subtitle after is all that is asked. What you have said is all right as it
  // is (c.ok holds the Swedish it was said of) keeps its issues and is no longer among those to look at.
  function computeQA(c, next, o, at) {
    const q = { level: 'ok', cps: 0, chars: 0, over: 0, lens: [], start: c.start, end: c.end, ext: 0, early: 0, issues: [], fine: false };
    if (c.removed) { q.level = 'off'; return q; }
    if (c.sv == null) {
      if (c.err) { q.level = 'bad'; q.issues.push({ lv: 'bad', code: 'missing', msg: 'Not translated. The translator gave nothing back for it.' }); }
      else q.level = 'todo';
      return q;
    }
    const lines = c.sv ? c.sv.split('\n') : [];
    q.lens = lines.map(visLen);
    q.chars = q.lens.reduce((a, b) => a + b, 0);
    if (!q.chars) return q;
    at = at || planTimes(next ? [c, { start: next.start, end: next.end || next.start, en: ' ' }] : [c], { ...o, borrow: false })[0];
    q.start = at.start; q.end = at.end;
    q.ext = q.end - c.end; q.early = c.start - q.start;
    const dur = Math.max(1, q.end - q.start);
    q.cps = q.chars / (dur / 1000);
    const add = (lv, code, msg) => q.issues.push({ lv, code, msg });
    if (lines.length > 2) add('bad', 'lines', `${lines.length} lines. The limit is 2.`);
    const long = Math.max(...q.lens);
    if (long > o.maxLen) add('bad', 'len', `A line has ${long} characters. The limit is ${o.maxLen}.`);
    if (q.cps > o.cps + 0.05) {
      q.over = Math.max(1, q.chars - roomFor(dur, o));
      add(q.cps > o.cps + 3 ? 'bad' : 'warn', 'cps', `${q.cps > o.cps + 3 ? 'Too fast to read' : 'A little fast'}: ${q.over} character${q.over === 1 ? '' : 's'} too many for ${(dur / 1000).toFixed(1)} s.`);
    }
    if (dur > LONGEST + GAP) add('warn', 'long', `${(dur / 1000).toFixed(1)} s on screen. The limit is 7.`);
    if (dur < SHORTEST - 34) add('warn', 'short', `Only ${(dur / 1000).toFixed(2)} s on screen. A subtitle needs about 0.8 s to be seen.`);
    if ((c.sv.match(/<i>/g) || []).length !== (c.sv.match(/<\/i>/g) || []).length) add('bad', 'tags', 'An italics tag is not closed.');
    if (looksEnglish(c.sv, c.en, o.names)) add('bad', 'english', 'Looks untranslated.');
    const lost = o.lost && o.lost.get(c.n);
    if (lost) add('warn', 'name', `The name ${lost.join(' and ')} is not in the Swedish.`);
    // A sentence over two subtitles may have its number in the other one.
    const near = o.near ? '\n' + o.near(c) : '';
    const miss = missingNumbers(c.en, c.sv + near);
    if (miss.length) add('warn', 'num', `Check the number ${miss.join(', ')}.`);
    const times = (stripTags(c.en).match(/\b\d{1,2}:\d{2}\b/g) || []).filter(tm => !timeKept(c.sv + near, +tm.split(':')[0], +tm.split(':')[1]));
    if (times.length) add('warn', 'time', `Check the time ${times.join(', ')}.`);
    for (const m of unitsLeft(c.en, c.sv)) add('warn', 'unit', m);
    q.level = q.issues.some(x => x.lv === 'bad') ? 'bad' : q.issues.length ? 'warn' : 'ok';
    if (q.issues.length && c.ok != null && c.ok === c.sv) { q.level = 'ok'; q.fine = true; }
    return q;
  }
  function nextActiveIn(cues, n) {
    for (let k = n; k < cues.length; k++) if (!cues[k].removed && (cues[k].en || cues[k].sv)) return cues[k];
    return null;
  }

  // The file that is saved: .srt, or WebVTT for a web page (o.format 'vtt'), in Swedish or, with o.both, with
  // the English under it. What is not translated yet is there in English; `qa` has the times of planTimes.
  function buildFile(cues, qa, o) {
    const vtt = o.format === 'vtt', blocks = [], flat = t => String(t || '').split('\n').join(' ').replace(/ {2,}/g, ' ').trim();
    const stamp = t => (vtt ? fmtSrtTime(t).replace(',', '.') : fmtSrtTime(t));
    let k = 0;
    for (const c of cues) {
      if (c.removed) continue;
      const has = c.sv != null, sv = has ? c.sv : c.en;
      if (!stripTags(sv || '').trim()) continue;
      const it = t => (c.ital ? `<i>${t}</i>` : t);
      let t = it(sv);
      if (o.both && has && stripTags(c.en || '').trim()) t += '\n' + it(isDialogue(c.en) ? c.en : flat(c.en));
      if (o.encoding === 'cp1252' && !vtt) t = t.replace(/[♪♫]/g, '#');
      const top = /\\an?[789]/.test(c.pos || ''), q = (qa && qa[c.n - 1]) || c;
      if (vtt) t = t.replace(/&/g, '&amp;').replace(/<(?!\/?[ibu]>)/g, '&lt;').replace(/-->/g, '--&gt;');
      else if (c.pos) t = c.pos + t;
      blocks.push(`${++k}\n${stamp(q.start)} --> ${stamp(q.end)}${vtt && top ? ' line:0' : ''}\n${t}`);
    }
    return (vtt ? 'WEBVTT\n\n' : '') + blocks.join('\n\n') + '\n';
  }
  const buildSRT = (cues, qa, o) => buildFile(cues, qa, { ...o, format: 'srt', both: false });

  const CP1252 = { 0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F };
  function encodeText(str, enc) {
    if (enc === 'cp1252') {
      const out = new Uint8Array(str.length);
      let n = 0, bad = 0;
      for (const ch of str) {
        const cp = ch.codePointAt(0);
        let b;
        if (cp < 0x80 || (cp >= 0xA0 && cp <= 0xFF)) b = cp;
        else if (CP1252[cp] != null) b = CP1252[cp];
        else { b = 0x3F; bad++; }
        out[n++] = b;
      }
      return { bytes: out.slice(0, n), bad };
    }
    const u = new TextEncoder().encode(str);
    if (enc === 'utf8bom') { const o = new Uint8Array(u.length + 3); o.set([0xEF, 0xBB, 0xBF]); o.set(u, 3); return { bytes: o, bad: 0 }; }
    return { bytes: u, bad: 0 };
  }

  function splitSentences(text) {
    return String(text).split(/(?<!\b(?:Mr|Mrs|Ms|Dr|St|Jr|Sr|Prof|Mt|vs|etc|Lt|Sgt|Capt|Gen|Col)\.)(?<=[.!?…]["')\]]*)\s+(?=["'(\[]?[\p{Lu}\d])/u).map(s => s.trim()).filter(Boolean);
  }
  // Words written with a capital in the middle of a sentence somewhere in the file: almost always names.
  const NOT_NAMES = new Set(['I', "I'm", "I'll", "I've", "I'd", 'OK', 'TV', 'Mom', 'Mum', 'Dad', 'Mommy', 'Daddy', 'Grandma', 'Grandpa', 'Sis', 'Bro', 'God', 'Jesus', 'Christ', 'Sir', 'Ma’am', "Ma'am", 'Honey', 'Sweetie', 'Baby']);
  function collectNames(cues) {
    const names = new Set(['Mr', 'Mrs', 'Ms', 'Dr']);
    for (const c of cues) {
      if (c.removed || !c.en) continue;
      for (const s of stripTags(c.en).split('\n').flatMap(l => splitSentences(l.replace(/^\s*[-–—]\s*/, '')))) {
        s.split(/\s+/).forEach((w, i) => {
          const m = /^[("']*(\p{Lu}[\p{L}-]*?)(?:'s|’s)?[,.!?;:…")]*$/u.exec(w);
          if (m && i > 0 && !NOT_NAMES.has(m[1])) names.add(m[1]);
        });
      }
    }
    return names;
  }
  // "Will!" or "Dr. Patel?" on its own: nothing to translate, and a small model tends to invent a reply.
  function isNamesOnly(s, names) {
    const words = s.replace(/[.,!?;:…"]/g, ' ').split(/\s+/).filter(Boolean);
    return words.length > 0 && words.length <= 3 && words.every(w => names.has(w.replace(/(?:'s|’s)$/, '')) && !HAS_SWEDISH.has(w.replace(/(?:'s|’s)$/, '').toLowerCase()));
  }
  const SV_HOUR = ['tolv', 'ett', 'två', 'tre', 'fyra', 'fem', 'sex', 'sju', 'åtta', 'nio', 'tio', 'elva', 'tolv'];
  // Is the English clock time (h:mm) still there in the Swedish, as digits or as spoken Swedish ("halv fyra")?
  function timeKept(sv, h, mm) {
    const t = stripTags(sv).toLowerCase(), m2 = String(mm).padStart(2, '0');
    const hours = [h, h % 12, (h % 12) + 12].filter(x => x <= 24);
    if (hours.some(x => new RegExp(`(?<!\\d)0?${x}[.:]${m2}(?!\\d)`).test(t))) return true;
    const w = SV_HOUR[h % 12], next = SV_HOUR[(h % 12) + 1];
    const spoken = mm === 0 ? [`klockan ${w}`, `kl. ${w}`, ` ${w}`] : mm === 30 ? [`halv ${next}`] : mm === 15 ? [`kvart över ${w}`] : mm === 45 ? [`kvart i ${next}`] : [];
    return spoken.some(s => t.includes(s));
  }
  // Groups units for a run: what is asked for at a time, and how often the progress moves.
  function chunkUnits(units, maxUnits, maxChars) {
    const out = [];
    let cur = [], len = 0;
    for (const u of units) {
      if (cur.length && (cur.length >= maxUnits || len + u.text.length + 1 > maxChars)) { out.push(cur); cur = []; len = 0; }
      cur.push(u); len += u.text.length + 1;
    }
    if (cur.length) out.push(cur);
    return out;
  }

  // "Film.2010.en.srt" or "Film.2010.mkv" is saved as "Film.2010.sv.srt", the name a player looks for beside the film.
  function outName(name, o = {}) {
    let b = String(name || 'subtitles').replace(/\.(?:srt|vtt|txt|ass|ssa|sub|mkv|mk3d|webm|mp4|m4v|mov|avi)$/i, '');
    for (let k = 0; k < 3; k++) b = b.replace(/[._ -]+(?:sdh|hi|cc|forced|en|eng|english|en-us|en-gb|sv|swe|swedish|svenska)$/i, '');
    return (b || 'subtitles') + (o.both ? '.sv-en' : '.sv') + (o.format === 'vtt' ? '.vtt' : '.srt');
  }

  return {
    SAMPLE_SRT,
    SAMPLE_GOOGLE,
    fmtSrtTime,
    fmtClock,
    stripTags,
    visLen,
    wordCount,
    isDlgLine,
    isDialogue,
    decodeBytes,
    parseSubtitles,
    unroll,
    assLine,
    normalizeCue,
    speakerLabels,
    isAdvert,
    ordinaryLetters,
    cleanSDH,
    preClean,
    continues,
    buildUnits,
    splitForParts,
    PHRASEBOOK,
    phrasebook,
    likeEnglish,
    postFix,
    rebreak,
    polish,
    missingNumbers,
    looksEnglish,
    roomFor,
    computeQA,
    nextActiveIn,
    buildFile,
    buildSRT,
    encodeText,
    splitSentences,
    collectNames,
    isNamesOnly,
    timeKept,
    lostNames,
    putNameBack,
    planTimes,
    chunkUnits,
    outName,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = ST_CORE;
