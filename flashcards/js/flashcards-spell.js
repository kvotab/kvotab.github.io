/* ==========================================================================
   GLOSOR - SPELLING

   What flashcards-words.js needs to know about how words are written, apart
   from the words themselves and apart from the page (Node runs it for the
   tests):

     plainEnglish  one way of writing for what English writes in two: "I'm"
                   is "I am", "color" is "colour"
     soundsLike    words that sound the same, "son" and "sun": by ear nobody
                   can tell which was said
     marks         which letters of an answer are wrong, and which letters of
                   the right word are missing in it
     tiles         a word cut into its letters, or a phrase into its words, to
                   be put in order again ("Bygg ordet")
   ========================================================================== */

const FC_SPELL = (() => {
  'use strict';

  /* ── English in two ways ─────────────────────────────────────────────── */

  /* The American spelling and the British one, which is what the themes use
     first. Only pairs that are one word written in two ways, or two words
     for the same thing that differ by country in a letter or so (mom, mum):
     a pair here is right for each other, whichever the list has. */
  const AMERICAN = new Map(`
    color colour, colors colours, colored coloured, colorful colourful, coloring colouring,
    favorite favourite, favorites favourites, favor favour, flavor flavour, flavors flavours,
    neighbor neighbour, neighbors neighbours, neighborhood neighbourhood, humor humour, honor honour,
    behavior behaviour, harbor harbour, labor labour, rumor rumour, rumors rumours, armor armour, vapor vapour,
    center centre, centers centres, theater theatre, theaters theatres, fiber fibre,
    meter metre, meters metres, kilometer kilometre, kilometers kilometres, centimeter centimetre,
    centimeters centimetres, millimeter millimetre, millimeters millimetres,
    liter litre, liters litres, deciliter decilitre, deciliters decilitres, milliliter millilitre,
    gray grey, mom mum, moms mums, mommy mummy, math maths, okay ok,
    airplane aeroplane, airplanes aeroplanes, aluminum aluminium, donut doughnut, donuts doughnuts,
    yogurt yoghurt, pajamas pyjamas, mustache moustache, omelet omelette, tire tyre, tires tyres,
    traveling travelling, traveled travelled, traveler traveller, travelers travellers,
    canceled cancelled, canceling cancelling, modeling modelling, labeled labelled, marvelous marvellous,
    jewelry jewellery, counselor counsellor, woolen woollen, skillful skilful, enroll enrol, fulfill fulfil,
    program programme, programs programmes, catalog catalogue, dialog dialogue, plow plough, cozy cosy, ax axe,
    defense defence, offense offence, license licence, practice practise, practicing practising, practiced practised,
    organize organise, organized organised, organizing organising, organizer organiser, organization organisation,
    organizations organisations, realize realise, realized realised, recognize recognise, recognized recognised,
    apologize apologise, apologized apologised, memorize memorise, criticize criticise, emphasize emphasise,
    summarize summarise, specialize specialise, civilization civilisation, analyze analyse, analyzed analysed,
    learned learnt, burned burnt, dreamed dreamt, spelled spelt, leaped leapt, smelled smelt, spilled spilt,
    toward towards, afterward afterwards, aging ageing, judgment judgement
  `.split(',').map(pair => pair.trim().split(' ')));

  /* "it's" is "it is"; "mum's" is not "mum is". */
  const BEFORE_IS = new Set(['it', 'he', 'she', 'that', 'this', 'there', 'here', 'what', 'who', 'where', 'when', 'how', 'why',
    'everything', 'something', 'nothing', 'everyone', 'someone', 'name']);
  const ODD_SHORT = { "won't": 'will not', "can't": 'can not', "shan't": 'shall not', "ain't": 'is not', "let's": 'let us' };
  const ENDINGS = { m: 'am', re: 'are', ve: 'have', ll: 'will', d: 'would' };

  /* Short forms typed without their apostrophe, where that is no other word:
     "dont" can only be "don't", but "were" and "its" are words. */
  const NO_APOSTROPHE = { im: 'i am', ive: 'i have', youre: 'you are', theyre: 'they are', whats: 'what is', thats: 'that is',
    wheres: 'where is', whos: 'who is', hes: 'he is', shes: 'she is', cant: 'can not', wont: 'will not', cannot: 'can not' };
  for (const stem of ['do', 'does', 'did', 'is', 'are', 'was', 'were', 'have', 'has', 'had', 'could', 'should', 'would', 'must', 'need']) {
    NO_APOSTROPHE[`${stem}nt`] = `${stem} not`;
  }
  const oneWay = new Map([...AMERICAN, ...Object.entries(NO_APOSTROPHE)]);

  function writtenOut(word) {
    if (ODD_SHORT[word]) return ODD_SHORT[word];
    if (word.endsWith("n't")) return `${word.slice(0, -3)} not`;
    const at = word.indexOf("'");
    const stem = word.slice(0, at), end = word.slice(at + 1);
    if (end === 's') return BEFORE_IS.has(stem) ? `${stem} is` : word;
    return ENDINGS[end] ? `${stem} ${ENDINGS[end]}` : word;
  }

  /**
   * English written one way, for comparing: short forms written out, and one
   * spelling of the words that have two. In lower case, the rest as it was.
   */
  function plainEnglish(text) {
    return String(text ?? '').toLowerCase()
      .replace(/[’‘`´]/g, "'")
      .replace(/[a-z]+(?:'[a-z]+)+/g, writtenOut)
      .replace(/[a-z]+/g, word => oneWay.get(word) || word);
  }

  /* ── Words that sound the same ───────────────────────────────────────── */

  /* Words a child meets. Accents are not here: "sí" and "si" are compared
     without them anyway. */
  const ALIKE = {
    en: `son sun, pear pair pare, eye i aye, hear here, see sea, two to too, four for fore, eight ate, one won, buy by bye,
      write right, red read, meat meet, week weak, flower flour, wear where ware, there their, your youre, no know, new knew,
      our hour, blue blew, through threw, wait weight, wood would, tail tale, bear bare, deer dear, hair hare, nose knows,
      night knight, mail male, sail sale, piece peace, plane plain, road rode rowed, whole hole, steel steal, break brake,
      which witch, whether weather, be bee, toe tow, pour paw, board bored, caught court, cent scent sent, cereal serial,
      find fined, fair fare, heel heal, hi high, horse hoarse, in inn, key quay, need knead, not knot, made maid, main mane,
      morning mourning, none nun, or oar ore, pale pail, pea pee, role roll, root route, scene seen, so sew sow, some sum,
      stairs stares, stair stare, tea tee, waist waste, way weigh, warn worn, missed mist, past passed, allowed aloud,
      berry bury, cell sell, die dye, father farther, great grate, guest guessed, lesson lessen, muscle mussel, peak peek,
      rain reign, sauce source, site sight, sole soul, sweet suite, team teem, toad towed, thrown throne, bean been,
      boy buoy, chilly chilli, creek creak, days daze, flea flee, hall haul, him hymn, lead led, loan lone,
      moose mousse, pause paws, prince prints, ring wring, shoes shoos, sum some, theirs theres, tied tide, wet whet, whale wail, wine whine`,
    es: `hola ola, vaca baca, tubo tuvo, hasta asta, hecho echo, vello bello, votar botar, casa caza, cien sien, vez ves,
      taza tasa, abrazar abrasar, cocer coser, haya halla, uso huso, bienes vienes, sumo zumo, rayo rallo, pollo poyo`,
  };
  const alike = {};
  for (const [lang, text] of Object.entries(ALIKE)) {
    alike[lang] = new Map();
    text.split(',').forEach((group, i) => {
      for (const word of group.trim().split(/\s+/)) alike[lang].set(word, [...(alike[lang].get(word) || []), i]);
    });
  }

  /** Whether two answers, both normalised, sound the same word for word. */
  function soundsLike(a, b, lang) {
    const groups = alike[lang];
    if (!groups) return false;
    const x = a.split(' '), y = b.split(' ');
    return x.length === y.length && x.every((word, i) => word === y[i]
      || (groups.get(word) || []).some(g => (groups.get(y[i]) || []).includes(g)));
  }

  /* ── Which letters are wrong ─────────────────────────────────────────── */

  const lower = ch => ch.toLocaleLowerCase('sv');
  const bareLetter = ch => lower(ch).normalize('NFD')[0];
  const counts = ch => /[\p{L}\p{N}\s]/u.test(ch); // punctuation is never judged, so never marked

  /**
   * The letters that differ between an answer and the right word: in the
   * answer the ones that are wrong, in the right word the ones it lacks. Two
   * letters that changed places are marked in both. Case is no fault; a
   * missing accent is.
   *
   * @returns {{typed: Array, right: Array}|null} each a list of [text, ok]
   *   in reading order, or null where the two have too little in common for
   *   the letters to say anything
   */
  function marks(typed, right) {
    const all = [String(typed ?? ''), String(right ?? '')].map(s => [...s.normalize('NFC')]);
    const [a, b] = all.map(list => list.map((ch, i) => [ch, i]).filter(([ch]) => counts(ch)));
    const m = a.length, n = b.length;
    if (!m || !n || m > 120 || n > 120) return null;
    const cost = (i, j) => (lower(a[i][0]) === lower(b[j][0]) ? 0 : bareLetter(a[i][0]) === bareLetter(b[j][0]) ? 0.5 : 1);
    const swapped = (i, j) => i > 0 && j > 0 && lower(a[i][0]) === lower(b[j - 1][0]) && lower(a[i - 1][0]) === lower(b[j][0])
      && lower(a[i][0]) !== lower(a[i - 1][0]);
    const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
    for (let j = 0; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
      d[i][j] = Math.min(d[i - 1][j - 1] + cost(i - 1, j - 1), d[i - 1][j] + 1, d[i][j - 1] + 1);
      if (swapped(i - 1, j - 1)) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    const okA = all[0].map(ch => !counts(ch)), okB = all[1].map(ch => !counts(ch));
    let same = 0;
    for (let i = m, j = n; i > 0 && j > 0;) {
      /* A letter too many or too few first: of two l's where one is right,
         the second is the one too many. */
      if (d[i][j] === d[i - 1][j] + 1) i--;
      else if (d[i][j] === d[i][j - 1] + 1) j--;
      else if (swapped(i - 1, j - 1) && d[i][j] === d[i - 2][j - 2] + 1) { same++; i -= 2; j -= 2; }
      else {
        if (!cost(i - 1, j - 1)) { okA[a[i - 1][1]] = okB[b[j - 1][1]] = true; same++; }
        i--; j--;
      }
    }
    if (2 * same < Math.max(m, n)) return null;
    const runs = (chars, ok) => {
      const out = [];
      chars.forEach((ch, i) => {
        if (out.length && out[out.length - 1][1] === ok[i]) out[out.length - 1][0] += ch;
        else out.push([ch, ok[i]]);
      });
      return out;
    };
    return { typed: runs(all[0], okA), right: runs(all[1], okB) };
  }

  /* ── A word in tiles ─────────────────────────────────────────────────── */

  const LETTER = /[\p{L}\p{N}]/u;

  /* As many letters as there is room to lay one by one, on a phone. */
  const MOST_LETTERS = 16;

  /**
   * A word as tiles to put in order: one for each letter, or for a phrase of
   * three words or more one for each word. A word of very many letters comes
   * in bits of two, or of more if there would still be too many: "sustainable"
   * is su, st, ai, na and ble. What is no letter - a space, a hyphen, a
   * question mark, the gap in "my name is …" - is given.
   *
   * @param {string} answer
   * @param {number} given - how many of its first words are given (el, la)
   * @returns {{words: boolean, bits: boolean, parts: Array, pieces: string[]}}
   *   parts in reading order: a string is given, a number is the place of
   *   that piece
   */
  function tiles(answer, given = 0) {
    const all = String(answer ?? '').normalize('NFC').trim().split(/\s+/);
    const rest = all.slice(given);
    const words = rest.filter(word => LETTER.test(word)).length >= 3;
    const size = words ? 1 : Math.max(1, Math.ceil([...rest.join('')].filter(ch => LETTER.test(ch)).length / MOST_LETTERS));
    const parts = [], pieces = [];
    const give = (s) => {
      if (!s) return;
      if (typeof parts[parts.length - 1] === 'string') parts[parts.length - 1] += s;
      else parts.push(s);
    };
    const piece = (s) => { parts.push(pieces.length); pieces.push(s); };
    if (given) give(`${all.slice(0, given).join(' ')} `);
    rest.forEach((word, i) => {
      if (i) give(' ');
      if (!words) {
        for (const run of word.match(/[\p{L}\p{N}]+|[^\p{L}\p{N}]+/gu) || []) {
          if (!LETTER.test(run)) { give(run); continue; }
          /* What does not come out even is in the last of them. */
          const row = [...run], n = Math.max(1, Math.floor(row.length / size));
          for (let k = 0; k < n; k++) piece(row.slice(k * size, k === n - 1 ? row.length : (k + 1) * size).join(''));
        }
        return;
      }
      const m = /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/su.exec(word);
      give(m[1]);
      if (m[2]) piece(m[2]);
      give(m[3]);
    });
    return { words, bits: size > 1, parts, pieces };
  }

  /** The pieces in another order than the right one, if there is one: a list of their numbers. */
  function mixed(pieces, random) {
    const order = pieces.map((_, i) => i);
    const right = pieces.join('\n');
    for (let round = 0; round < 20; round++) {
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      if (order.map(i => pieces[i]).join('\n') !== right) break;
    }
    return order;
  }

  return { plainEnglish, soundsLike, marks, tiles, mixed };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = FC_SPELL;
