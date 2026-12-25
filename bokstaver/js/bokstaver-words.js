/* ==========================================================================
   BOKSTÄVER: WORDS TO WRITE, AND RIDDLES

   What there is to write besides single letters. The words are chosen so
   that every small letter of the Swedish alphabet turns up often enough to
   be practised; pick() takes those that have the letters somebody is busy
   learning. The riddles are old ones that nobody owns, told anew.

   Pure: no page, no browser. Node runs it in tests/test-words.js.
   ========================================================================== */
(function (root) {
  'use strict';

  const node = typeof module !== 'undefined' && module.exports;
  const GL = node ? require('./bokstaver-glyphs.js') : root.BK_GLYPHS;
  const S = node ? require('./bokstaver-store.js') : root.BK_STORE;

  const list = t => t.trim().split(/\s*,\s*/);
  const THEMES = [
    { id: 'djur', name: 'Djur', words: list('katt, hund, häst, räv, björn, älg, uggla, ekorre, igelkott, lodjur, fladdermus, sköldpadda, giraff, zebra, panda, delfin, haj, val, bläckfisk, ödla, orm, groda, myra, humla, fjäril, spindel, varg, hare, grävling, utter, korp, örn, säl, lama, kamel, gås, axolotl, iguana, hyena, tupp, get, igel, tiger') },
    { id: 'mat', name: 'Mat', words: list('pizza, tacos, glass, pannkaka, våffla, köttbulle, äpple, banan, jordgubbe, choklad, popcorn, smörgås, pasta, soppa, gurka, morot, melon, kanelbulle, semla, lakrits, kex, yoghurt, mango, citron, avokado, lax, chips, wok, hamburgare, ostkaka, päron, blåbär, saft, vindruvor') },
    { id: 'sport', name: 'Sport och spel', words: list('fotboll, hockey, skateboard, simning, handboll, judo, ridning, klättring, cykel, längdskidor, tennis, basket, gymnastik, parkour, karate, padel, boxning, innebandy, curling, schack, sudoku, domare, målvakt, straff, vinst, squash, segling, quiz') },
    { id: 'rymd', name: 'Rymden', words: list('måne, stjärna, planet, raket, komet, galax, astronaut, meteor, jorden, mars, jupiter, saturnus, venus, neptunus, rymdskepp, satellit, teleskop, solsystem, krater, svart hål, vintergatan, månlandning, tyngdkraft, rymddräkt') },
    { id: 'skumt', name: 'Skumma ord', words: list('zickzack, abrakadabra, hokuspokus, kackerlacka, krumelur, snorkel, gurkburk, pyjamaspizza, zombiezebra, spökspaghetti, limpmacka, trollgröt, monsterquiz, knasboll, tåfis, drakägg, vampyrvante, ninjawok, bubbelplast, xylofonväxel, mumiemys, slemkanon, jordnötsjazz') },
    { id: 'svart', name: 'Knepiga', words: list('xylofon, jazz, taxi, yxa, exakt, pyjamas, zoo, kiwi, webb, wifi, quinoa, sjuksköterska, rytm, symfoni, schema, giraffhals, överraskning, självklart, häftklammer, dagsljus, tjugosju, bokhylla, qigong') },
    { id: 'mening', name: 'Meningar', words: list('jag åt en banan, vi ses på lördag, kan du hålla en hemlighet, glöm inte att köpa mjölk, nu är det snart sommar, katten sover i soffan, min cykel är snabbast, det snöar i öknen, vem åt upp min glass, räven raskar över isen, flygande bäckasiner söka hwila på mjuka tuvor, jag skriver fortare än du tror, bli inte rädd om det spökar, zebran äter pizza på zoo') },
  ];

  /*
    Old riddles. `hint` is given to somebody who asks for it. The answers are
    written letter by letter, so they are single words.
  */
  const RIDDLES = [
    { ask: 'Vad blir blötare ju mer den torkar?', answer: 'handduk', hint: 'Den hänger i badrummet.' },
    { ask: 'Vad har tänder men kan inte bita?', answer: 'kam', hint: 'Du använder den i håret.' },
    { ask: 'Vad har händer men kan inte klappa?', answer: 'klocka', hint: 'Den ena är kort och den andra är lång.' },
    { ask: 'Vad blir större ju mer man tar bort?', answer: 'hål', hint: 'Du kan gräva ett.' },
    { ask: 'Vad har hals men inget huvud?', answer: 'flaska', hint: 'Den kan ha en kork.' },
    { ask: 'Vad är ditt, men används mest av andra?', answer: 'namn', hint: 'Det står på din skolbok.' },
    { ask: 'Vad kan resa jorden runt och ändå stanna i sitt hörn?', answer: 'frimärke', hint: 'Det sitter på ett kuvert.' },
    { ask: 'Vad är fullt av hål men håller ändå vatten?', answer: 'svamp', hint: 'Den kan ligga vid diskhon.' },
    { ask: 'Vad har många blad men är inget träd?', answer: 'bok', hint: 'Du läser den.' },
    { ask: 'Vad har öga men kan inte se?', answer: 'nål', hint: 'Man trär en tråd genom det.' },
    { ask: 'Vad går sönder så fort man säger dess namn?', answer: 'tystnad', hint: 'Schh!' },
    { ask: 'Vad har städer utan hus, skogar utan träd och sjöar utan vatten?', answer: 'karta', hint: 'Du viker ihop den när du har hittat fram.' },
    { ask: 'Ju fler du tar, desto fler lämnar du efter dig. Vad är det?', answer: 'steg', hint: 'De syns bäst i snö.' },
    { ask: 'Vad kan fylla ett helt rum utan att ta någon plats?', answer: 'ljus', hint: 'Det kommer från en lampa.' },
    { ask: 'Vad kan man bryta utan att ens röra vid det?', answer: 'löfte', hint: 'Man ger det till någon.' },
    { ask: 'Vad går upp och ner men står alltid still?', answer: 'trappa', hint: 'Den finns mellan två våningar.' },
    { ask: 'Vad följer dig hela dagen men försvinner när det blir mörkt?', answer: 'skugga', hint: 'Den är längst på kvällen.' },
    { ask: 'Vad är alltid framför dig men går aldrig att se?', answer: 'framtiden', hint: 'Den kommer snart.' },
    { ask: 'Vad kan du fånga men aldrig kasta?', answer: 'snuva', hint: 'Då behöver du en näsduk.' },
    { ask: 'Vad har en huvudända och en fotända men ingen mage?', answer: 'säng', hint: 'Du ligger i den.' },
    { ask: 'Vad kommer alltid, men är aldrig här i dag?', answer: 'morgondagen', hint: 'Sov, så kommer den.' },
    { ask: 'Vad har fyra ben men kan inte gå?', answer: 'bord', hint: 'Du sitter vid det.' },
    { ask: 'Vad har en bädd men sover aldrig?', answer: 'flod', hint: 'Den rinner ut i havet.' },
    { ask: 'Vad är svart när den är ren och vit när den är smutsig?', answer: 'tavla', hint: 'Man skriver på den med krita.' },
    { ask: 'Jag flyger utan vingar och gråter utan ögon. Vad är jag?', answer: 'moln', hint: 'Ibland ser det ut som ett får.' },
    { ask: 'Vad kan du ha i fickan fast fickan är tom?', answer: 'hål', hint: 'Då ramlar allt annat ut.' },
  ];

  /** The letters of a word that are written the way they are taught here. */
  const lettersOf = w => [...new Set([...w].filter(c => GL.has(c) && GL.setOf(c)))];

  /*
    A word to write: from a theme, not one of `was`, and rather one with the
    letters in `want`. `rnd` gives numbers from 0 up to 1.
  */
  function pick(theme, want = [], was = [], rnd = Math.random, most = 99) {
    const from = theme === 'alla' ? THEMES.filter(t => t.id !== 'mening').flatMap(t => t.words) : (THEMES.find(t => t.id === theme) || THEMES[0]).words;
    let pool = from.filter(w => w.length <= most && !was.includes(w));
    if (!pool.length) pool = from.filter(w => w.length <= most);
    if (!pool.length) pool = from;
    const worth = w => { const own = lettersOf(w); return want.filter(c => own.includes(c)).length; };
    const best = Math.max(...pool.map(worth)), good = best ? pool.filter(w => worth(w) >= Math.max(1, best - 1)) : pool;
    return good[Math.floor(rnd() * good.length)];
  }

  /** The letters for a minute's writing: the ones that are known, the shaky ones oftener, and none again before some others have been written. */
  function shower(w, n, rnd = Math.random) {
    let pool = S.known(w).filter(ch => w.sets.includes(GL.setOf(ch)));
    if (pool.length < 6) pool = [...new Set([...pool, ...'oancledi'])];
    const bag = pool.flatMap(ch => { const s = S.peek(w, ch), k = s.level < 3 ? 3 : 2; return Array(k + (S.often(ch) < 12 ? 1 : 0)).fill(ch); }), out = [], apart = Math.min(8, Math.floor(pool.length / 2));
    while (out.length < n) { const near = out.slice(-apart), free = bag.filter(ch => !near.includes(ch)); out.push(free[Math.floor(rnd() * free.length)]); }
    return out;
  }

  const api = { THEMES, RIDDLES, lettersOf, pick, shower };
  if (node) module.exports = api;
  root.BK_WORDS = api;
})(typeof window !== 'undefined' ? window : globalThis);
