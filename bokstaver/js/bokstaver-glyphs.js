/* ==========================================================================
   BOKSTÄVER: THE LETTERS, AND THE WAY EACH ONE IS WRITTEN

   A letter here is not a picture but a movement: strokes in the order they
   are made, each a path from where the pen is put down to where it is
   lifted. A stroke is made of parts, one for every movement in it ("runt",
   "upp", "ner"), and a part has the word that is said for it, the name of
   what it draws, and its path.

   Where the pen begins, which way it goes and in what order the strokes come
   follows the Finnish National Agency for Education's model letters of 2016
   (Utbildningsstyrelsen, Modellbokstäver_skrivriktning.pdf), the one official
   sheet there is of Swedish letters with their writing directions. Sweden has
   had none since 1985. Where that sheet itself says it goes its own way (A, K,
   M, N, Y, 1, 7, q and z; "avviker från det västerländska skrivsättet"), the
   usual way is the one taught here, and the sheet's is as good: every way
   under `also` is taken as right. The shapes are drawn for this page.

   UNITS. The baseline is y = 0 and y grows downwards, as on a screen. A small
   letter is 100 high, a capital, a figure and a tall letter 160, and a tail
   goes 60 below the line.

   PATHS. M x y, L x y and C x1 y1 x2 y2 x y as in SVG, always in absolute
   numbers; O cx cy rx ry from to is a piece of an ellipse, by angle, 0 being
   to the right and 90 straight up, so that a growing angle is anticlockwise;
   D x y is a dot.

   Pure: no page, no browser. Node runs it in tests/test-glyphs.js.
   ========================================================================== */
(function (root) {
  'use strict';

  const X = 100;          // the height of a small letter
  const CAP = 160;        // of a capital, a figure, a tall letter
  const DEEP = 60;        // how far a tail goes below the line

  /*
    One movement. `say` is what is said while it is made, `name` what it is
    called when something about it has to be explained. The options:

      lane   where the guide line runs beside the middle of the track, in
             units to the right: the pen that goes down a stem and up again
             would otherwise hide its own way back
      hook   the part ends on the baseline, and gets a small hook there when
             the letters are written with one (style.hook)
      bar    a crossbar: somebody left-handed may draw it from the right
      dot    a dot, or the ring over å: small, and judged as such
  */
  const p = (say, name, d, opt) => Object.assign({ say, name, d }, opt);

  // The bowl a, d, g and q have in common, and the way up its right side.
  const BOWL = 'M 82 -86 C 74 -96 62 -100 48 -100 C 22 -100 6 -78 6 -48 C 6 -20 20 0 42 0 C 64 0 82 -22 82 -54';
  const bowl = () => p('runt', 'rundeln', BOWL);

  // Down, up the same way, and over: n, h, and the first of m.
  const ARCH = 'C 8 -80 24 -100 46 -100 C 66 -100 74 -86 74 -64 L 74 0';
  const BELLY = 'C 8 -82 24 -100 46 -100 C 70 -100 84 -78 84 -50 C 84 -22 70 0 46 0 C 26 0 14 -8 8 -20';
  const CUP = 'M 8 -100 L 8 -36 C 8 -14 16 0 36 0 C 58 0 74 -20 74 -50';

  const dots = (x1, x2, y) => [
    [p('prick', 'den första pricken', `D ${x1} ${y}`, { dot: true })],
    [p('prick', 'den andra pricken', `D ${x2} ${y}`, { dot: true })],
  ];
  const ring = (x, y, r) => [p('ring', 'ringen', `O ${x} ${y} ${r} ${r} 60 420`, { dot: true })];

  const a = () => [bowl(), p('upp', 'strecket', 'L 82 -100', { lane: -4 }), p('ner', 'strecket', 'L 82 0', { lane: 4, hook: true })];
  const o = () => [p('runt hela vägen', 'rundeln', 'O 46 -50 40 50 55 415')];
  const A = () => [
    [p('snett ner', 'det vänstra benet', 'M 58 -160 L 4 0', { lane: -3 })],
    [p('snett ner', 'det högra benet', 'M 58 -160 L 112 0', { lane: 3 })],
    [p('streck', 'tvärstrecket', 'M 22 -54 L 94 -54', { bar: true })],
  ];
  const A_UP = () => [
    [p('upp', 'det vänstra benet', 'M 4 0 L 58 -160'), p('ner', 'det högra benet', 'L 112 0')],
    [p('streck', 'tvärstrecket', 'M 22 -54 L 94 -54', { bar: true })],
  ];
  const O = () => [p('runt hela vägen', 'rundeln', 'O 66 -80 58 80 55 415')];

  const stem = (say = 'ner') => p(say, 'stapeln', `M 10 -${CAP} L 10 0`, { lane: -3 });
  // Up the stem again without lifting, for those who write a capital in one go.
  const again = () => p('upp igen', 'stapeln', `L 10 -${CAP}`, { lane: 4 });

  const P_BELLY = `L 50 -${CAP} C 78 -160 92 -144 92 -118 C 92 -92 78 -76 50 -76 L 10 -76`;
  const D_BELLY = `L 42 -${CAP} C 86 -160 110 -128 110 -80 C 110 -32 86 0 42 0 L 10 0`;
  const B_TOP = `L 48 -${CAP} C 74 -160 88 -146 88 -123 C 88 -100 74 -86 48 -86 L 14 -86`;
  const B_LOW = 'L 52 -86 C 82 -86 98 -70 98 -44 C 98 -16 82 0 52 0 L 10 0';
  const R_TOP = `L 50 -${CAP} C 78 -160 92 -145 92 -121 C 92 -97 78 -82 50 -82 L 16 -82`;

  /*
    Every letter: its strokes, a word of advice about its shape, and the other
    ways of writing it that are just as good. `also` may hold another shape as
    well (a y with straight arms, a 7 with a bar): what somebody writes well
    already is nothing to unlearn.
  */
  const SMALL = {
    a: { s: [a()], tip: 'Stäng rundeln ända upp. Annars ser det ut som ett u.' },
    b: {
      s: [[p('ner', 'stapeln', `M 8 -${CAP} L 8 0`, { lane: -4 }), p('upp', 'stapeln', 'L 8 -54', { lane: 4 }), p('och runt', 'magen', BELLY)]],
      tip: 'Börja högst upp med stapeln. Då blandar du inte ihop det med d.',
    },
    c: { s: [[p('runt åt vänster', 'bågen', 'O 46 -50 40 50 42 318')]], tip: 'Lämna en öppning, annars blir det ett o.' },
    d: {
      s: [[bowl(), p('högt upp', 'stapeln', `L 82 -${CAP}`, { lane: -4 }), p('ner', 'stapeln', 'L 82 0', { lane: 4, hook: true })]],
      tip: 'Börja som ett c. Då blir det aldrig ett b.',
    },
    e: {
      s: [[p('streck', 'strecket', 'M 9 -48 L 66 -52'), p('upp och runt', 'bågen', 'C 82 -53 87 -62 82 -74 C 76 -91 64 -100 46 -100 C 22 -100 6 -78 6 -50 C 6 -20 22 0 48 0 C 62 0 73 -6 80 -17')]],
      tip: 'Börja mitt i bokstaven, med strecket.',
    },
    f: {
      s: [[p('krok', 'kroken', 'M 62 -150 C 57 -157 50 -160 43 -160 C 29 -160 22 -149 22 -132'), p('ner', 'stapeln', 'L 22 0')],
        [p('streck', 'tvärstrecket', 'M 2 -100 L 50 -100', { bar: true })]],
      also: [[[p('krok', 'kroken', 'M 62 -150 C 57 -157 50 -160 43 -160 C 29 -160 22 -149 22 -132'), p('ner', 'stapeln', `L 22 ${DEEP}`)],
        [p('streck', 'tvärstrecket', 'M 2 -100 L 50 -100', { bar: true })]]],
      tip: 'Tvärstrecket sitter lika högt som toppen på ett a.',
    },
    g: {
      s: [[bowl(), p('upp', 'strecket', 'L 82 -100', { lane: -4 }), p('ner och krok', 'svansen', 'L 82 22 C 82 46 68 60 45 60 C 30 60 18 55 10 46', { lane: 4 })]],
      tip: 'Rundeln står på linjen och svansen går under den.',
    },
    h: {
      s: [[p('ner', 'stapeln', `M 8 -${CAP} L 8 0`, { lane: -4 }), p('upp', 'stapeln', 'L 8 -50', { lane: 4 }), p('och över', 'bågen', ARCH, { hook: true })]],
      tip: 'Stapeln ska vara mycket högre än bågen. Annars ser det ut som ett n.',
    },
    i: { s: [[p('ner', 'strecket', 'M 8 -100 L 8 0', { hook: true })], [p('prick', 'pricken', 'D 8 -134', { dot: true })]], tip: 'Pricken kommer sist, rakt över strecket.' },
    j: {
      s: [[p('ner och krok', 'strecket', 'M 40 -100 L 40 24 C 40 48 30 60 12 60 C 6 60 1 58 -3 55')], [p('prick', 'pricken', 'D 40 -134', { dot: true })]],
      tip: 'Dra ner under linjen innan du svänger.',
    },
    k: {
      s: [[p('ner', 'stapeln', `M 8 -${CAP} L 8 0`)], [p('in', 'armen', 'M 66 -100 L 10 -44'), p('ut', 'benet', 'L 70 0')]],
      also: [[[p('ner', 'stapeln', `M 8 -${CAP} L 8 0`)], [p('in', 'armen', 'M 66 -100 L 10 -44')], [p('ut', 'benet', 'M 10 -44 L 70 0')]],
        [[p('ner', 'stapeln', `M 8 -${CAP} L 8 0`)], [p('in', 'armen', 'M 66 -100 L 10 -44')], [p('ut', 'benet', 'M 28 -62 L 70 0')]]],
      tip: 'Stapeln är hög, armen och benet är låga. Annars ser det ut som ett stort K.',
    },
    l: { s: [[p('ner och sväng', 'stapeln', `M 8 -${CAP} L 8 -22 C 8 -7 16 0 27 0 C 30 0 33 -1 35 -2`)]], tip: 'Börja högst upp. Den lilla svängen gör att det inte ser ut som ett I.' },
    m: {
      s: [[p('ner', 'strecket', 'M 8 -100 L 8 0', { lane: -4 }), p('upp', 'strecket', 'L 8 -54', { lane: 4 }), p('och över', 'den första bågen', 'C 8 -82 20 -100 38 -100 C 55 -100 62 -88 62 -68 L 62 0', { lane: -4 }),
        p('upp', 'den första bågen', 'L 62 -54', { lane: 4 }), p('och över', 'den andra bågen', 'C 62 -82 74 -100 92 -100 C 109 -100 116 -88 116 -68 L 116 0', { hook: true })]],
      tip: 'Två lika stora bågar, och alla benen ända ner till linjen.',
    },
    n: {
      s: [[p('ner', 'strecket', 'M 8 -100 L 8 0', { lane: -4 }), p('upp', 'strecket', 'L 8 -50', { lane: 4 }), p('och över', 'bågen', ARCH, { hook: true })]],
      tip: 'Studsa upp samma väg innan du svänger. Då blir det en båge och ingen spets.',
    },
    o: { s: [o()], tip: 'Börja uppe till höger, och sluta precis där du började.' },
    p: {
      s: [[p('ner i källaren', 'stapeln', `M 8 -100 L 8 ${DEEP}`, { lane: -4 }), p('upp', 'stapeln', 'L 8 -54', { lane: 4 }), p('och runt', 'magen', BELLY)]],
      tip: 'Magen står på linjen, och stapeln går ner under den.',
    },
    q: {
      s: [[bowl(), p('upp', 'strecket', 'L 82 -100', { lane: -4 }), p('ner i källaren', 'stapeln', `L 82 ${DEEP}`, { lane: 4 })]],
      also: [[[bowl(), p('upp', 'strecket', 'L 82 -100', { lane: -4 }), p('ner i källaren', 'stapeln', `L 82 ${DEEP}`, { lane: 4 })],
        [p('streck', 'tvärstrecket', 'M 62 32 L 104 32', { bar: true })]]],
      tip: 'Som ett a, men med ett långt streck rakt ner.',
    },
    r: {
      s: [[p('ner', 'strecket', 'M 8 -100 L 8 0', { lane: -4 }), p('upp', 'strecket', 'L 8 -50', { lane: 4 }), p('och lite över', 'bågen', 'C 8 -80 22 -100 43 -100 C 49 -100 54 -99 58 -96')]],
      tip: 'Sluta bågen däruppe. Går den ner blir det ett n.',
    },
    s: {
      s: [[p('åt vänster', 'den övre bågen', 'M 66 -84 C 61 -94 51 -100 38 -100 C 21 -100 9 -90 9 -76 C 9 -60 23 -55 39 -50'), p('och tillbaka', 'den nedre bågen', 'C 56 -45 70 -39 70 -25 C 70 -9 56 0 38 0 C 22 0 11 -6 5 -17')]],
      tip: 'Börja uppe till höger och åk åt vänster, precis som i ett c.',
    },
    t: {
      s: [[p('ner och sväng', 'stapeln', 'M 24 -138 L 24 -22 C 24 -7 32 0 44 0 C 49 0 53 -1 57 -4')], [p('streck', 'tvärstrecket', 'M 2 -100 L 50 -100', { bar: true })]],
      tip: 'Stapeln först och strecket sist.',
    },
    u: {
      s: [[p('ner och runt', 'skålen', CUP), p('upp', 'strecket', 'L 74 -100', { lane: -4 }), p('ner', 'strecket', 'L 74 0', { lane: 4, hook: true })]],
      also: [[[p('ner och runt', 'skålen', CUP), p('upp', 'strecket', 'L 74 -100')]]],
      tip: 'Rund nertill och öppen upptill.',
    },
    v: { s: [[p('snett ner', 'det första snedstrecket', 'M 4 -100 L 40 0'), p('snett upp', 'det andra snedstrecket', 'L 76 -100')]], tip: 'Spetsig nertill. Blir den rund ser det ut som ett u.' },
    w: {
      s: [[p('ner', 'det första snedstrecket', 'M 4 -100 L 32 0'), p('upp', 'det andra snedstrecket', 'L 60 -100'), p('ner', 'det tredje snedstrecket', 'L 88 0'), p('upp', 'det fjärde snedstrecket', 'L 116 -100')]],
      tip: 'Två v på rad, i ett enda drag.',
    },
    x: {
      s: [[p('snett ner', 'det första snedstrecket', 'M 6 -100 L 72 0')], [p('kors', 'det andra snedstrecket', 'M 72 -100 L 6 0')]],
      also: [[[p('snett ner', 'det första snedstrecket', 'M 72 -100 L 6 0')], [p('kors', 'det andra snedstrecket', 'M 6 -100 L 72 0')]]],
      tip: 'Båda strecken börjar uppe, och de möts på mitten.',
    },
    y: {
      s: [[p('ner och runt', 'skålen', CUP), p('upp', 'strecket', 'L 74 -100', { lane: -4 }), p('ner och krok', 'svansen', 'L 74 22 C 74 46 62 60 40 60 C 26 60 14 55 7 46', { lane: 4 })]],
      also: [[[p('snett ner', 'det korta strecket', 'M 6 -100 L 40 -6')], [p('långt ner', 'det långa strecket', `M 74 -100 L 20 ${DEEP}`)]],
        [[p('snett ner', 'det korta strecket', 'M 6 -100 L 40 -6'), p('upp', 'det långa strecket', 'L 74 -100'), p('långt ner', 'det långa strecket', `L 20 ${DEEP}`)]]],
      tip: 'Som ett u, men med svans under linjen.',
    },
    z: {
      s: [[p('streck', 'det övre strecket', 'M 6 -100 L 72 -100'), p('snett ner', 'snedstrecket', 'L 6 0'), p('streck', 'det nedre strecket', 'L 74 0')]],
      also: [[[p('streck', 'det övre strecket', 'M 6 -100 L 72 -100'), p('snett ner', 'snedstrecket', 'L 6 0'), p('streck', 'det nedre strecket', 'L 74 0')],
        [p('streck', 'tvärstrecket', 'M 18 -50 L 60 -50', { bar: true })]]],
      tip: 'Raka streck och skarpa hörn. Blir det runt ser det ut som en tvåa.',
    },
    å: { s: [a(), ring(46, -132, 13)], tip: 'Hela a:et först, sedan ringen.' },
    ä: { s: [a(), ...dots(30, 62, -132)], tip: 'Hela a:et först, sedan prickarna från vänster till höger.' },
    ö: { s: [o(), ...dots(30, 62, -132)], tip: 'Hela o:et först, sedan prickarna från vänster till höger.' },
  };

  const BIG = {
    A: { s: A(), also: [A_UP()], tip: 'Benen börjar i samma topp, och tvärstrecket kommer sist.' },
    B: {
      s: [[stem()], [p('en mage', 'den övre magen', `M 10 -${CAP} ${B_TOP}`, { lane: 0 }), p('en till', 'den nedre magen', B_LOW)]],
      also: [[[stem(), again(), p('en mage', 'den övre magen', B_TOP), p('en till', 'den nedre magen', B_LOW)]]],
      tip: 'Den nedre magen är lite större än den övre.',
    },
    C: { s: [[p('runt åt vänster', 'bågen', 'O 64 -80 56 80 44 316')]], tip: 'Som ett litet c, men högt.' },
    D: {
      s: [[stem()], [p('en stor mage', 'magen', `M 10 -${CAP} ${D_BELLY}`)]],
      also: [[[stem(), again(), p('en stor mage', 'magen', D_BELLY)]]],
      tip: 'Stapeln först, sedan en enda mage från topp till botten.',
    },
    E: {
      s: [[stem()], [p('streck', 'det övre strecket', `M 10 -${CAP} L 84 -${CAP}`, { bar: true })], [p('streck', 'det mellersta strecket', 'M 10 -84 L 70 -84', { bar: true })],
        [p('streck', 'det nedre strecket', 'M 10 0 L 86 0', { bar: true })]],
      also: [
        [[stem(), p('streck', 'det nedre strecket', 'L 86 0')], [p('streck', 'det övre strecket', `M 10 -${CAP} L 84 -${CAP}`, { bar: true })], [p('streck', 'det mellersta strecket', 'M 10 -84 L 70 -84', { bar: true })]],
        [[stem()], [p('streck', 'det nedre strecket', 'M 10 0 L 86 0', { bar: true })], [p('streck', 'det övre strecket', `M 10 -${CAP} L 84 -${CAP}`, { bar: true })], [p('streck', 'det mellersta strecket', 'M 10 -84 L 70 -84', { bar: true })]],
        [[stem()], [p('streck', 'det övre strecket', `M 10 -${CAP} L 84 -${CAP}`, { bar: true })], [p('streck', 'det nedre strecket', 'M 10 0 L 86 0', { bar: true })], [p('streck', 'det mellersta strecket', 'M 10 -84 L 70 -84', { bar: true })]],
        [[p('streck', 'det övre strecket', `M 84 -${CAP} L 10 -${CAP}`), p('ner', 'stapeln', 'L 10 0'), p('streck', 'det nedre strecket', 'L 86 0')], [p('streck', 'det mellersta strecket', 'M 10 -84 L 70 -84', { bar: true })]],
      ],
      tip: 'Stapeln först, sedan strecken uppifrån och ner.',
    },
    F: {
      s: [[stem()], [p('streck', 'det övre strecket', `M 10 -${CAP} L 82 -${CAP}`, { bar: true })], [p('streck', 'det mellersta strecket', 'M 10 -84 L 66 -84', { bar: true })]],
      also: [[[p('streck', 'det övre strecket', `M 82 -${CAP} L 10 -${CAP}`), p('ner', 'stapeln', 'L 10 0')], [p('streck', 'det mellersta strecket', 'M 10 -84 L 66 -84', { bar: true })]]],
      tip: 'Som ett E utan golv.',
    },
    G: {
      s: [[p('runt åt vänster', 'bågen', 'O 64 -80 56 80 44 338'), p('upp', 'det lilla strecket', 'L 117 -74'), p('in', 'tvärstrecket', 'L 70 -74')]],
      also: [
        [[p('runt åt vänster', 'bågen', 'O 64 -80 56 80 44 338')], [p('streck', 'tvärstrecket', 'M 70 -74 L 117 -74'), p('ner', 'det lilla strecket', 'L 117 -10')]],
        [[p('runt åt vänster', 'bågen', 'O 64 -80 56 80 44 338')], [p('streck', 'tvärstrecket', 'M 70 -74 L 117 -74')]],
        [[p('runt åt vänster', 'bågen', 'O 64 -80 56 80 44 338')], [p('ner', 'det lilla strecket', 'M 117 -74 L 117 0')], [p('streck', 'tvärstrecket', 'M 70 -74 L 117 -74', { bar: true })]],
        [[p('runt åt vänster', 'bågen', 'O 64 -80 56 80 44 338'), p('upp', 'det lilla strecket', 'L 117 -74')], [p('streck', 'tvärstrecket', 'M 70 -74 L 117 -74', { bar: true })]],
      ],
      tip: 'Ett stort C, och så in med ett litet streck.',
    },
    H: {
      s: [[p('ner', 'den vänstra stapeln', `M 10 -${CAP} L 10 0`)], [p('ner', 'den högra stapeln', `M 100 -${CAP} L 100 0`)], [p('streck', 'tvärstrecket', 'M 10 -82 L 100 -82', { bar: true })]],
      also: [[[p('ner', 'den vänstra stapeln', `M 10 -${CAP} L 10 0`)], [p('streck', 'tvärstrecket', 'M 10 -82 L 100 -82', { bar: true })], [p('ner', 'den högra stapeln', `M 100 -${CAP} L 100 0`)]]],
      tip: 'Två lika höga staplar, och strecket sist.',
    },
    I: {
      s: [[p('ner', 'stapeln', `M 10 -${CAP} L 10 0`)]],
      also: [[[p('ner', 'stapeln', `M 34 -${CAP} L 34 0`)], [p('streck', 'det övre strecket', `M 6 -${CAP} L 62 -${CAP}`, { bar: true })], [p('streck', 'det nedre strecket', 'M 6 0 L 62 0', { bar: true })]],
        [[p('streck', 'det övre strecket', `M 6 -${CAP} L 62 -${CAP}`, { bar: true })], [p('ner', 'stapeln', `M 34 -${CAP} L 34 0`)], [p('streck', 'det nedre strecket', 'M 6 0 L 62 0', { bar: true })]]],
      tip: 'Uppifrån och rakt ner.',
    },
    J: {
      s: [[p('ner och krok', 'stapeln', `M 62 -${CAP} L 62 -42 C 62 -14 50 0 30 0 C 16 0 6 -6 0 -18`)]],
      also: [[[p('ner och krok', 'stapeln', `M 62 -${CAP} L 62 -42 C 62 -14 50 0 30 0 C 16 0 6 -6 0 -18`)], [p('streck', 'tvärstrecket', `M 28 -${CAP} L 96 -${CAP}`, { bar: true })]],
        [[p('streck', 'tvärstrecket', `M 28 -${CAP} L 96 -${CAP}`, { bar: true })], [p('ner och krok', 'stapeln', `M 62 -${CAP} L 62 -42 C 62 -14 50 0 30 0 C 16 0 6 -6 0 -18`)]]],
      tip: 'Stora J står på linjen. Det är bara det lilla som går under.',
    },
    K: {
      s: [[stem()], [p('in', 'armen', `M 92 -${CAP} L 12 -72`), p('ut', 'benet', 'L 98 0')]],
      also: [[[stem()], [p('in', 'armen', `M 92 -${CAP} L 12 -72`)], [p('ut', 'benet', 'M 12 -72 L 98 0')]],
        [[stem()], [p('in', 'armen', `M 92 -${CAP} L 12 -72`)], [p('ut', 'benet', 'M 40 -100 L 98 0')]]],
      tip: 'In till stapeln och ut igen, i ett drag.',
    },
    L: { s: [[p('ner', 'stapeln', `M 10 -${CAP} L 10 0`), p('och ut', 'golvet', 'L 82 0')]], tip: 'Ett enda drag med ett skarpt hörn.' },
    M: {
      s: [[p('ner', 'den vänstra stapeln', `M 10 -${CAP} L 10 0`, { lane: -3 })], [p('snett ner', 'det första snedstrecket', `M 10 -${CAP} L 70 -6`), p('snett upp', 'det andra snedstrecket', `L 130 -${CAP}`, { lane: -3 }), p('ner', 'den högra stapeln', 'L 130 0', { lane: 3 })]],
      also: [[[p('upp', 'den vänstra stapeln', `M 10 0 L 10 -${CAP}`), p('snett ner', 'det första snedstrecket', 'L 70 -6'), p('snett upp', 'det andra snedstrecket', `L 130 -${CAP}`), p('ner', 'den högra stapeln', 'L 130 0')]],
        [[p('ner', 'den vänstra stapeln', `M 10 -${CAP} L 10 0`), p('upp igen', 'den vänstra stapeln', `L 10 -${CAP}`), p('snett ner', 'det första snedstrecket', 'L 70 -6'), p('snett upp', 'det andra snedstrecket', `L 130 -${CAP}`), p('ner', 'den högra stapeln', 'L 130 0')]]],
      tip: 'Börja uppe båda gångerna.',
    },
    N: {
      s: [[p('ner', 'den vänstra stapeln', `M 10 -${CAP} L 10 0`, { lane: -3 })], [p('snett ner', 'snedstrecket', `M 10 -${CAP} L 102 0`, { lane: 2 }), p('rakt upp', 'den högra stapeln', `L 102 -${CAP}`)]],
      also: [[[p('upp', 'den vänstra stapeln', `M 10 0 L 10 -${CAP}`), p('snett ner', 'snedstrecket', 'L 102 0'), p('rakt upp', 'den högra stapeln', `L 102 -${CAP}`)]],
        [[p('ner', 'den vänstra stapeln', `M 10 -${CAP} L 10 0`), p('upp igen', 'den vänstra stapeln', `L 10 -${CAP}`), p('snett ner', 'snedstrecket', 'L 102 0'), p('rakt upp', 'den högra stapeln', `L 102 -${CAP}`)]],
        [[p('ner', 'den vänstra stapeln', `M 10 -${CAP} L 10 0`)], [p('snett ner', 'snedstrecket', `M 10 -${CAP} L 102 0`)], [p('ner', 'den högra stapeln', `M 102 -${CAP} L 102 0`)]],
        [[p('ner', 'den vänstra stapeln', `M 10 -${CAP} L 10 0`)], [p('ner', 'den högra stapeln', `M 102 -${CAP} L 102 0`)], [p('snett ner', 'snedstrecket', `M 10 -${CAP} L 102 0`)]]],
      tip: 'Snedstrecket går från hörn till hörn.',
    },
    O: { s: [O()], tip: 'Samma väg som ett litet o: börja uppe till höger och åk åt vänster.' },
    P: {
      s: [[stem()], [p('en mage', 'magen', `M 10 -${CAP} ${P_BELLY}`)]],
      also: [[[stem(), again(), p('en mage', 'magen', P_BELLY)]]],
      tip: 'Magen slutar på mitten.',
    },
    Q: { s: [O(), [p('svans', 'svansen', 'M 82 -44 L 122 4')]], tip: 'Ett O med en liten svans till höger.' },
    R: {
      s: [[stem()], [p('en mage', 'magen', `M 10 -${CAP} ${R_TOP}`), p('och ut', 'benet', 'L 96 0')]],
      also: [[[stem(), again(), p('en mage', 'magen', R_TOP), p('och ut', 'benet', 'L 96 0')]],
        [[stem()], [p('en mage', 'magen', `M 10 -${CAP} ${R_TOP}`)], [p('och ut', 'benet', 'M 40 -82 L 96 0')]]],
      tip: 'Som ett P, och så ett ben snett ut.',
    },
    S: {
      s: [[p('åt vänster', 'den övre bågen', 'M 90 -134 C 82 -151 68 -160 50 -160 C 27 -160 11 -145 11 -122 C 11 -98 30 -90 51 -82'), p('och tillbaka', 'den nedre bågen', 'C 74 -73 94 -65 94 -40 C 94 -15 76 0 50 0 C 28 0 12 -10 5 -28')]],
      tip: 'Samma väg som ett litet s.',
    },
    T: {
      s: [[p('ner', 'stapeln', `M 56 -${CAP} L 56 0`)], [p('streck', 'taket', `M 4 -${CAP} L 108 -${CAP}`, { bar: true })]],
      also: [[[p('streck', 'taket', `M 4 -${CAP} L 108 -${CAP}`, { bar: true })], [p('ner', 'stapeln', `M 56 -${CAP} L 56 0`)]]],
      tip: 'Taket ligger mitt på stapeln.',
    },
    U: {
      s: [[p('ner, runt och upp', 'skålen', `M 10 -${CAP} L 10 -54 C 10 -18 26 0 52 0 C 78 0 94 -18 94 -54 L 94 -${CAP}`)]],
      also: [[[p('ner, runt och upp', 'skålen', `M 10 -${CAP} L 10 -54 C 10 -18 26 0 52 0 C 78 0 94 -18 94 -54 L 94 -${CAP}`), p('ner', 'strecket', 'L 94 0')]]],
      tip: 'Rund nertill, och lika hög på båda sidor.',
    },
    V: { s: [[p('snett ner', 'det första snedstrecket', `M 4 -${CAP} L 56 0`), p('snett upp', 'det andra snedstrecket', `L 108 -${CAP}`)]], tip: 'Spetsig nertill.' },
    W: {
      s: [[p('ner', 'det första snedstrecket', `M 4 -${CAP} L 40 0`), p('upp', 'det andra snedstrecket', `L 76 -${CAP}`), p('ner', 'det tredje snedstrecket', 'L 112 0'), p('upp', 'det fjärde snedstrecket', `L 148 -${CAP}`)]],
      tip: 'Två V på rad, i ett enda drag.',
    },
    X: {
      s: [[p('snett ner', 'det första snedstrecket', `M 8 -${CAP} L 98 0`)], [p('kors', 'det andra snedstrecket', `M 98 -${CAP} L 8 0`)]],
      also: [[[p('snett ner', 'det första snedstrecket', `M 98 -${CAP} L 8 0`)], [p('kors', 'det andra snedstrecket', `M 8 -${CAP} L 98 0`)]]],
      tip: 'Båda strecken börjar uppe.',
    },
    Y: {
      s: [[p('snett in', 'den vänstra armen', `M 4 -${CAP} L 54 -78`)], [p('snett in', 'den högra armen', `M 104 -${CAP} L 54 -78`), p('och ner', 'stapeln', 'L 54 0')]],
      also: [[[p('snett in', 'den vänstra armen', `M 4 -${CAP} L 54 -78`), p('ut', 'den högra armen', `L 104 -${CAP}`)], [p('ner', 'stapeln', 'M 54 -78 L 54 0')]],
        [[p('snett in', 'den vänstra armen', `M 4 -${CAP} L 54 -78`)], [p('snett in', 'den högra armen', `M 104 -${CAP} L 54 -78`)], [p('ner', 'stapeln', 'M 54 -78 L 54 0')]],
        [[p('snett in', 'den vänstra armen', `M 4 -${CAP} L 54 -70`)], [p('långt ner', 'det långa strecket', `M 104 -${CAP} L 16 0`)]]],
      tip: 'Armarna möts på mitten, och sedan rakt ner.',
    },
    Z: {
      s: [[p('streck', 'det övre strecket', `M 8 -${CAP} L 96 -${CAP}`), p('snett ner', 'snedstrecket', 'L 6 0'), p('streck', 'det nedre strecket', 'L 98 0')]],
      also: [[[p('streck', 'det övre strecket', `M 8 -${CAP} L 96 -${CAP}`), p('snett ner', 'snedstrecket', 'L 6 0'), p('streck', 'det nedre strecket', 'L 98 0')], [p('streck', 'tvärstrecket', 'M 24 -80 L 78 -80', { bar: true })]]],
      tip: 'Raka streck och skarpa hörn.',
    },
    Å: { s: [...A(), ring(58, -187, 13)], also: [[...A_UP(), ring(58, -187, 13)]], tip: 'Hela A:et först, sedan ringen.' },
    Ä: { s: [...A(), ...dots(34, 82, -182)], also: [[...A_UP(), ...dots(34, 82, -182)]], tip: 'Hela A:et först, sedan prickarna.' },
    Ö: { s: [O(), ...dots(46, 86, -186)], tip: 'Hela O:et först, sedan prickarna.' },
  };

  const FIGURES = {
    0: { s: [[p('runt hela vägen', 'rundeln', 'O 48 -80 42 80 58 418')]], tip: 'Samma väg som ett o, men smalare.' },
    1: {
      s: [[p('lite upp', 'flaggan', `M 8 -128 L 42 -${CAP}`), p('ner', 'stapeln', 'L 42 0')]],
      also: [[[p('ner', 'stapeln', `M 10 -${CAP} L 10 0`)]],
        [[p('lite upp', 'flaggan', `M 8 -128 L 42 -${CAP}`), p('ner', 'stapeln', 'L 42 0')], [p('streck', 'foten', 'M 10 0 L 74 0', { bar: true })]]],
      tip: 'En liten flagga och en rak stapel.',
    },
    2: { s: [[p('över', 'bågen', 'M 10 -124 C 13 -147 28 -160 48 -160 C 72 -160 86 -146 86 -122 C 86 -92 56 -66 8 0'), p('streck', 'golvet', 'L 92 0')]], tip: 'Börja till vänster, åk över och ner till golvet.' },
    3: {
      s: [[p('en båge', 'den övre bågen', 'M 12 -138 C 18 -152 31 -160 47 -160 C 70 -160 83 -147 83 -125 C 83 -102 67 -88 40 -88'), p('en till', 'den nedre bågen', 'C 72 -88 89 -71 89 -45 C 89 -17 71 0 45 0 C 25 0 11 -9 4 -25')]],
      also: [[[p('streck', 'det övre strecket', `M 10 -${CAP} L 82 -${CAP}`), p('snett in', 'snedstrecket', 'L 40 -96'), p('runt', 'bågen', 'C 72 -96 89 -76 89 -47 C 89 -17 71 0 45 0 C 25 0 11 -9 4 -25')]]],
      tip: 'Två bågar åt höger, den nedre lite större.',
    },
    4: {
      s: [[p('snett ner', 'snedstrecket', `M 60 -${CAP} L 6 -48`), p('och ut', 'tvärstrecket', 'L 96 -48')], [p('ner', 'stapeln', 'M 72 -104 L 72 0')]],
      also: [[[p('snett ner', 'snedstrecket', `M 72 -${CAP} L 6 -48`), p('och ut', 'tvärstrecket', 'L 96 -48')], [p('ner', 'stapeln', `M 72 -${CAP} L 72 0`)]],
        [[p('ner', 'det korta strecket', `M 16 -${CAP} L 10 -66`), p('och ut', 'tvärstrecket', 'L 92 -66')], [p('ner', 'stapeln', `M 72 -${CAP} L 72 0`)]]],
      tip: 'Snett ner och ut först, stapeln sist.',
    },
    5: {
      s: [[p('ner', 'det korta strecket', `M 20 -${CAP} L 14 -92`), p('och runt', 'magen', 'C 24 -100 36 -104 48 -104 C 76 -104 90 -82 90 -53 C 90 -21 72 0 44 0 C 26 0 12 -8 4 -22')], [p('streck', 'taket', `M 20 -${CAP} L 82 -${CAP}`, { bar: true })]],
      also: [[[p('streck', 'taket', `M 82 -${CAP} L 20 -${CAP}`), p('ner', 'det korta strecket', 'L 14 -92'), p('och runt', 'magen', 'C 24 -100 36 -104 48 -104 C 76 -104 90 -82 90 -53 C 90 -21 72 0 44 0 C 26 0 12 -8 4 -22')]]],
      tip: 'Taket kommer sist.',
    },
    6: { s: [[p('ner och runt', 'bågen', 'M 74 -158 C 36 -138 8 -100 8 -52 C 8 -20 24 0 49 0 C 74 0 90 -20 90 -49 C 90 -77 75 -96 51 -96 C 30 -96 14 -80 9 -58')]], tip: 'Börja högst upp och rulla ihop den nertill.' },
    7: {
      s: [[p('streck', 'taket', `M 8 -${CAP} L 90 -${CAP}`), p('snett ner', 'snedstrecket', 'L 34 0')]],
      also: [[[p('streck', 'taket', `M 8 -${CAP} L 90 -${CAP}`), p('snett ner', 'snedstrecket', 'L 34 0')], [p('streck', 'tvärstrecket', 'M 30 -84 L 90 -84', { bar: true })]]],
      tip: 'Ett rakt tak och ett snett streck. Vill du ha ett streck på mitten går det bra.',
    },
    8: {
      s: [[p('som ett s', 'den första bågen', 'M 79 -139 C 74 -153 62 -160 48 -160 C 28 -160 14 -147 14 -125 C 14 -101 32 -92 48 -84 C 68 -74 88 -64 88 -40 C 88 -15 72 0 48 0'),
        p('och upp igen', 'vägen tillbaka', 'C 24 0 8 -15 8 -40 C 8 -64 28 -74 48 -84 C 64 -92 82 -101 82 -125 C 82 -130 81 -135 79 -139')]],
      also: [[[p('åt andra hållet', 'den första bågen', 'M 17 -139 C 22 -153 34 -160 48 -160 C 68 -160 82 -147 82 -125 C 82 -101 64 -92 48 -84 C 28 -74 8 -64 8 -40 C 8 -15 24 0 48 0'),
        p('och upp igen', 'vägen tillbaka', 'C 72 0 88 -15 88 -40 C 88 -64 68 -74 48 -84 C 32 -92 14 -101 14 -125 C 14 -130 15 -135 17 -139')]]],
      tip: 'Börja som ett s och åk upp igen. Inte två ringar ovanpå varandra.',
    },
    9: { s: [[p('runt', 'rundeln', 'M 86 -140 C 78 -153 65 -160 49 -160 C 24 -160 8 -140 8 -112 C 8 -84 23 -66 45 -66 C 69 -66 86 -87 86 -118'), p('upp', 'stapeln', `L 86 -${CAP}`, { lane: -4 }), p('ner', 'stapeln', 'L 82 0', { lane: 4 })]],
      also: [[[p('runt', 'rundeln', 'M 86 -140 C 78 -153 65 -160 49 -160 C 24 -160 8 -140 8 -112 C 8 -84 23 -66 45 -66 C 69 -66 86 -87 86 -118'), p('ner och runt', 'svansen', 'C 88 -60 70 -10 26 0')]]],
      tip: 'En rundel som ett litet a, uppe i luften, och så rakt ner.' },
  };

  /*
    What else a written line needs. None of it is taught or judged: it is here
    so that a message in one's own hand can end with a full stop.
  */
  const SIGNS = {
    '.': 'D 8 -4', ',': 'M 12 -6 L 4 20', '!': 'M 8 -160 L 8 -44 D 8 -4', '-': 'M 6 -54 L 50 -54', '–': 'M 6 -54 L 74 -54',
    '?': 'M 8 -130 C 11 -150 25 -160 43 -160 C 65 -160 78 -146 78 -126 C 78 -92 40 -92 40 -46 D 40 -4',
    ':': 'D 8 -78 D 8 -4', ';': 'D 12 -78 M 12 -6 L 4 20', '\'': 'M 8 -160 L 6 -128', '"': 'M 8 -160 L 6 -128 M 28 -160 L 26 -128',
    '(': 'M 34 -170 C 4 -120 4 -30 34 22', ')': 'M 6 -170 C 36 -120 36 -30 6 22', '+': 'M 38 -112 L 38 -36 M 2 -74 L 74 -74',
    '=': 'M 4 -92 L 72 -92 M 4 -56 L 72 -56', '/': 'M 62 -160 L 4 10', '*': 'M 26 -150 L 26 -102 M 6 -138 L 46 -114 M 46 -138 L 6 -114',
    '&': 'M 100 0 L 28 -108 C 14 -130 22 -160 46 -160 C 70 -160 76 -132 58 -112 L 22 -78 C -6 -50 4 0 42 0 C 74 0 92 -28 96 -62',
    '%': 'O 26 -126 22 34 60 420 M 96 -160 L 18 0 O 90 -34 22 34 60 420',
  };

  // ── The families ─────────────────────────────────────────────────────────

  /*
    Letters that begin with the same movement are learnt together: whoever has
    the c has the beginning of eleven more. Within a family the order is that
    of learning, the easiest first.
  */
  const FAMILIES = [
    { id: 'varv', set: 'small', name: 'Vänstervarvet', text: 'Börjar uppe till höger och åker åt vänster, precis som ett c.', chars: ['c', 'o', 'a', 'd', 'g', 'q', 'e', 's', 'f', 'å', 'ä', 'ö'] },
    { id: 'ner', set: 'small', name: 'Rakt ner', text: 'Börjar uppe och går rakt ner.', chars: ['l', 'i', 't', 'j', 'u', 'y'] },
    { id: 'studs', set: 'small', name: 'Studsarna', text: 'Ner, upp samma väg och över. Pennan lyfter inte.', chars: ['r', 'n', 'm', 'h', 'b', 'p', 'k'] },
    { id: 'sick', set: 'small', name: 'Sicksack', text: 'Raka snedstreck med skarpa hörn.', chars: ['v', 'w', 'x', 'z'] },
    { id: 'STAPEL', set: 'big', name: 'Stapeln först', text: 'Börjar uppe till vänster med en rak stapel.', chars: ['L', 'I', 'T', 'E', 'F', 'H', 'D', 'P', 'B', 'R', 'K', 'N', 'M', 'U', 'J'] },
    { id: 'VARV', set: 'big', name: 'Vänstervarvet', text: 'Börjar uppe till höger och åker åt vänster.', chars: ['C', 'O', 'G', 'Q', 'S', 'Ö'] },
    { id: 'SNED', set: 'big', name: 'Sneda streck', text: 'Snedstreck uppifrån och ner.', chars: ['V', 'W', 'X', 'Y', 'Z', 'A', 'Å', 'Ä'] },
    { id: 'siffra', set: 'figure', name: 'Siffrorna', text: 'Alla börjar uppe.', chars: ['1', '7', '4', '0', '6', '9', '2', '3', '5', '8'] },
  ];
  const ALPHABET = 'abcdefghijklmnopqrstuvwxyzåäö';
  const SETS = {
    small: ALPHABET.split(''),
    big: ALPHABET.toUpperCase().split(''),
    figure: '0123456789'.split(''),
  };

  // ── From paths to points ─────────────────────────────────────────────────

  const RAD = Math.PI / 180;
  const words = d => d.match(/[A-Z]|-?\d+(?:\.\d+)?/g) || [];

  /** A path as pieces: lines and cubic curves, each beginning where the last one ended. */
  function pieces(d, at) {
    const t = words(d), out = [];
    let i = 0, x = at ? at.x : 0, y = at ? at.y : 0;
    const num = () => Number(t[i++]);
    while (i < t.length) {
      const op = t[i++];
      if (op === 'M') { x = num(); y = num(); out.push({ op, x, y }); continue; }
      if (op === 'D') { x = num(); y = num(); out.push({ op, x, y }); continue; }
      if (op === 'L') { const q = { op, x0: x, y0: y, x: num(), y: num() }; out.push(q); x = q.x; y = q.y; continue; }
      if (op === 'C') { const q = { op, x0: x, y0: y, x1: num(), y1: num(), x2: num(), y2: num(), x: num(), y: num() }; out.push(q); x = q.x; y = q.y; continue; }
      if (op === 'O') {
        const cx = num(), cy = num(), rx = num(), ry = num(), from = num(), to = num();
        out.push({ op: 'M', x: cx + rx * Math.cos(from * RAD), y: cy - ry * Math.sin(from * RAD) });
        // An eighth of a turn at a time, each as a cubic curve.
        const n = Math.max(1, Math.ceil(Math.abs(to - from) / 45)), step = (to - from) / n * RAD, k = 4 / 3 * Math.tan(step / 4);
        for (let j = 0; j < n; j++) {
          const u = from * RAD + j * step, v = u + step;
          const c = { op: 'C', x0: cx + rx * Math.cos(u), y0: cy - ry * Math.sin(u), x: cx + rx * Math.cos(v), y: cy - ry * Math.sin(v) };
          c.x1 = c.x0 - k * rx * Math.sin(u); c.y1 = c.y0 - k * ry * Math.cos(u);
          c.x2 = c.x + k * rx * Math.sin(v); c.y2 = c.y + k * ry * Math.cos(v);
          out.push(c); x = c.x; y = c.y;
        }
        continue;
      }
      throw new Error(`An unknown letter in a path: ${op} (${d})`);
    }
    return out;
  }

  const along = (q, t) => {
    if (q.op === 'L') return { x: q.x0 + (q.x - q.x0) * t, y: q.y0 + (q.y - q.y0) * t };
    const s = 1 - t, a = s * s * s, b = 3 * s * s * t, c = 3 * s * t * t, e = t * t * t;
    return { x: a * q.x0 + b * q.x1 + c * q.x2 + e * q.x, y: a * q.y0 + b * q.y1 + c * q.y2 + e * q.y };
  };

  /** A path as a run of points, close together; dots as a single point. */
  function points(d, at) {
    const out = [];
    for (const q of pieces(d, at)) {
      if (q.op === 'M' || q.op === 'D') { out.push({ x: q.x, y: q.y }); continue; }
      if (!out.length) out.push({ x: q.x0, y: q.y0 });
      const size = q.op === 'L' ? Math.hypot(q.x - q.x0, q.y - q.y0)
        : Math.hypot(q.x1 - q.x0, q.y1 - q.y0) + Math.hypot(q.x2 - q.x1, q.y2 - q.y1) + Math.hypot(q.x - q.x2, q.y - q.y2);
      const n = q.op === 'L' ? Math.max(1, Math.ceil(size / 6)) : Math.max(4, Math.ceil(size / 4));
      for (let j = 1; j <= n; j++) out.push(along(q, j / n));
    }
    return out;
  }

  // ── The letter in a style ────────────────────────────────────────────────

  /*
    A style is { slant, hook }: how many units a line leans to the right for
    every unit it rises, and whether a letter that ends on the baseline ends in
    a small hook, the beginning of writing joined up.
  */
  const PLAIN = { slant: 0, hook: false };
  const HOOK = 24;      // how far above the baseline the hook begins

  /** The last way down of a part, `L x 0`, turned into one that ends in a hook. */
  function hooked(d) {
    return d.replace(/L (-?[\d.]+) 0$/, (all, x) => {
      const at = Number(x);
      return `L ${at} -${HOOK} C ${at} -8 ${at + 7} 0 ${at + 17} 0 C ${at + 20} 0 ${at + 23} -1 ${at + 25} -3`;
    });
  }

  const find = ch => SMALL[ch] || BIG[ch] || FIGURES[ch] || null;
  const cache = new Map();

  /*
    A letter ready to use: its strokes, each with its points and its parts, the
    guide line beside it and the arrows on that, the box around it. The points of a stroke run on
    from one part to the next, and `from` and `to` say which are whose.
  */
  function build(strokes, style) {
    const lean = q => ({ x: q.x - q.y * style.slant, y: q.y });
    const out = strokes.map((parts, index) => {
      const pts = [], lanes = [], list = [];
      for (const part of parts) {
        const d = style.hook && part.hook ? hooked(part.d) : part.d;
        const run = points(d, pts.length ? pts[pts.length - 1].raw : null);
        const from = Math.max(0, pts.length - 1);
        // A part goes on from where the last one ended: its first point is there already.
        const fresh = pts.length ? run.slice(1) : run;
        for (const q of fresh) { pts.push(Object.assign(lean(q), { raw: q })); lanes.push(part.lane || 0); }
        list.push({ say: part.say, name: part.name, bar: !!part.bar, dot: !!part.dot, from, to: pts.length - 1 });
      }
      let far = 0;
      const dist = [0];
      for (let i = 1; i < pts.length; i++) { far += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); dist.push(far); }
      const guide = beside(pts, lanes, dist, list);
      const first = pts[0], last = pts[pts.length - 1];
      return {
        index, parts: list, points: pts.map(q => ({ x: q.x, y: q.y })), guide, dist, length: far,
        dot: list.every(q => q.dot), tap: pts.length === 1, bar: list.every(q => q.bar),
        closed: far > 40 && Math.hypot(first.x - last.x, first.y - last.y) < 16,
      };
    });
    arrows(out);
    // What it is without its dots; a full stop is nothing but one.
    const main = out.some(s => !s.dot) ? out.filter(s => !s.dot) : out, lists = main.map(s => s.points);
    return { strokes: out, box: boxOf(out.map(s => s.points)), body: boxOf(lists), storeys: storeys(lists) };
  }

  /*
    The guide line: the points of a stroke, each moved sideways into its lane.
    From one lane to the next it slides over some 60 units; where the pen turns
    and goes back the way it came it goes round in a narrow bend, with the way
    there on one side of it and the way back on the other.

    Every point knows how far along the stroke it is (`at`), for the arrows.
  */
  function beside(pts, lanes, dist, parts) {
    const turns = parts.slice(1).map(q => q.from).filter(i => {
      const a = pts[Math.max(0, i - 2)], b = pts[i], c = pts[Math.min(pts.length - 1, i + 3)];
      return (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y) < -0.5 * Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(c.x - b.x, c.y - b.y);
    });
    const out = [], slide = 30;
    const lane = (i, lo, hi) => {
      let sum = 0, n = 0;
      for (let j = i; j >= lo && dist[i] - dist[j] < slide; j--) { sum += lanes[j]; n++; }
      for (let j = i + 1; j <= hi && dist[j] - dist[i] < slide; j++) { sum += lanes[j]; n++; }
      return sum / n;
    };
    pts.forEach((q, i) => {
      // The stretch between two turns this point is in; its own lane is kept inside it.
      const before = turns.filter(t => t < i), after = turns.filter(t => t >= i), lo = before.length ? before[before.length - 1] + 1 : 0, hi = after.length ? after[0] : pts.length - 1;
      const r = t => Math.abs(lanes[t + 1] - lanes[t]) / 2;
      // What lies inside the bend is cut away, and the bend put there instead.
      if (turns.includes(i)) {
        const k = r(i), from = lanes[i], p0 = pts[Math.max(0, i - 2)], m = Math.hypot(q.x - p0.x, q.y - p0.y) || 1, dx = (q.x - p0.x) / m, dy = (q.y - p0.y) / m, mid = (lanes[i] + lanes[i + 1]) / 2, side = Math.sign(lanes[i + 1] - from);
        for (let s = 0; s <= 8; s++) { const u = Math.PI * s / 8, a = -Math.cos(u) * k * side, h = Math.sin(u) * k - k; out.push({ x: q.x + mid + a + dx * h, y: q.y + dy * h, at: dist[i] }); }
        return;
      }
      if (before.length && dist[i] - dist[before[before.length - 1]] <= r(before[before.length - 1])) return;
      if (after.length && dist[after[0]] - dist[i] <= r(after[0])) return;
      out.push({ x: q.x + lane(i, lo, hi), y: q.y, at: dist[i] });
    });
    return out;
  }

  /*
    Where the arrows of the guide line sit: one on every movement that is long
    enough, two on a long one, and one at the end of the stroke; none where
    another stroke passes, if it can be helped, since two arrows on top of each
    other point nowhere. Each is { x, y, ux, uy }.
  */
  function arrows(strokes) {
    strokes.forEach((s, k) => {
      s.heads = [];
      if (s.dot) return;
      const run = s.guide, others = strokes.filter((o, i) => i !== k && !o.dot).flatMap(o => o.points);
      const near = d => { let lo = 0; for (let i = 1; i < run.length; i++) if (Math.abs(run[i].at - d) < Math.abs(run[lo].at - d)) lo = i; return lo; };
      const put = i => { const a = run[Math.max(0, i - 3)], b = run[Math.min(run.length - 1, i + 1)], m = Math.hypot(b.x - a.x, b.y - a.y) || 1; s.heads.push({ x: run[i].x, y: run[i].y, ux: (b.x - a.x) / m, uy: (b.y - a.y) / m }); };
      const free = i => Math.min(Infinity, ...others.map(q => Math.hypot(q.x - run[i].x, q.y - run[i].y)));
      for (const p of s.parts) {
        const a = s.dist[p.from], n = s.dist[p.to] - a;
        if (n < 26) continue;
        for (const list of n > 175 ? [[0.38, 0.3, 0.46], [0.78, 0.7, 0.86]] : [[0.55, 0.42, 0.68, 0.3, 0.8]]) {
          const spots = list.map(f => near(a + n * f)), best = spots.find(i => free(i) > 17);
          put(best === undefined ? spots.reduce((x, y) => (free(y) > free(x) + 3 ? y : x)) : best);
        }
      }
      put(run.length - 1);
      // One in the middle of a movement is not needed right behind the last.
      const last = s.heads[s.heads.length - 1];
      s.heads = s.heads.filter(q => q === last || Math.hypot(q.x - last.x, q.y - last.y) > 20);
    });
  }

  function boxOf(lists) {
    const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const l of lists) for (const q of l) {
      if (q.x < b.x0) b.x0 = q.x; if (q.x > b.x1) b.x1 = q.x;
      if (q.y < b.y0) b.y0 = q.y; if (q.y > b.y1) b.y1 = q.y;
    }
    b.w = b.x1 - b.x0; b.h = b.y1 - b.y0;
    return b;
  }

  /*
    How far ink goes to the left and to the right above the middle line,
    between the lines, and below the one it stands on; null where there is
    none. Letters stand apart where they meet: the tail of a j may well reach
    in under the letter before it.
  */
  const STOREYS = [[-1e6, -X - 4], [-X - 4, 4], [4, 1e6]];
  function storeys(lists) {
    return STOREYS.map(([a, b]) => {
      let x0 = Infinity, x1 = -Infinity;
      for (const run of lists) run.forEach((p, i) => {
        const q = run[i + 1] || p, top = Math.max(a, Math.min(p.y, q.y)), low = Math.min(b, Math.max(p.y, q.y)), dy = q.y - p.y;
        if (top > low) return;
        for (const x of Math.abs(dy) < 1e-9 ? [p.x, q.x] : [top, low].map(y => p.x + (q.x - p.x) * (y - p.y) / dy)) { if (x < x0) x0 = x; if (x > x1) x1 = x; }
      });
      return x1 >= x0 ? { x0, x1 } : null;
    });
  }
  /** What of it stands on the line and above; all of it, if that is nothing. */
  function standing(st) {
    const on = [st[0], st[1]].filter(Boolean), own = on.length ? on : [st[2]];
    return { x0: Math.min(...own.map(q => q.x0)), x1: Math.max(...own.map(q => q.x1)) };
  }

  /** The letter as it is taught, in a style. */
  function glyph(ch, style = PLAIN) {
    const own = find(ch);
    if (!own) return null;
    const key = `${ch}|${style.slant}|${style.hook ? 1 : 0}`;
    let g = cache.get(key);
    if (!g) {
      g = Object.assign(build(own.s, style), { char: ch, tip: own.tip, set: setOf(ch) });
      g.also = (own.also || []).map(s => build(s, style));
      cache.set(key, g);
    }
    return g;
  }

  /** A sign, or a letter that has one: only for writing out a line. */
  function sign(ch, style = PLAIN) {
    const d = SIGNS[ch];
    if (!d) return null;
    const key = `sign ${ch}|${style.slant}`;
    let g = cache.get(key);
    if (!g) {
      const strokes = d.split(/(?=[MDO])/).map(s => [p('', '', s.trim(), { dot: s.startsWith('D') })]);
      g = Object.assign(build(strokes, { slant: style.slant, hook: false }), { char: ch, set: 'sign' });
      cache.set(key, g);
    }
    return g;
  }

  /** A letter as it can be written here: an accent that no letter of the alphabet has is left out. */
  const plain = ch => (find(ch) || SIGNS[ch] ? ch : ch.normalize('NFD')[0]);

  const setOf = ch => (SMALL[ch] ? 'small' : BIG[ch] ? 'big' : FIGURES[ch] ? 'figure' : SIGNS[ch] ? 'sign' : null);
  const familyOf = ch => FAMILIES.find(f => f.chars.includes(ch)) || null;

  /** Which of the three storeys a letter uses, for the lines it is written on. */
  function reach(ch) {
    const g = glyph(ch) || sign(ch);
    if (!g) return null;
    return { top: g.body.y0 < -X - 12 ? 'loft' : 'room', low: g.body.y1 > 20 };
  }

  const api = { X, CAP, DEEP, PLAIN, ALPHABET, SETS, FAMILIES, glyph, sign, reach, setOf, familyOf, boxOf, storeys, standing, plain, points, pieces, has: ch => !!find(ch), signs: Object.keys(SIGNS) };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BK_GLYPHS = api;
})(typeof window !== 'undefined' ? window : globalThis);
