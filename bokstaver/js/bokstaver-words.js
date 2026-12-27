/* ==========================================================================
   BOKSTÄVER: WORDS TO WRITE, AND RIDDLES

   What there is to write besides single letters. The words are chosen so
   that every small letter of the Swedish alphabet turns up often enough to
   be practised; pick() takes those that have the letters somebody is busy
   learning. The riddles are old ones that nobody owns, told anew.

   Three of the lists have capitals, or figures: they are for whoever
   practises those (needs). And there is one sentence that is written now and
   then, always the same, so that one time can be held up against another.

   Pure: no page, no browser. Node runs it in tests/test-words.js.
   ========================================================================== */
(function (root) {
  'use strict';

  const node = typeof module !== 'undefined' && module.exports;
  const GL = node ? require('./bokstaver-glyphs.js') : root.BK_GLYPHS;
  const S = node ? require('./bokstaver-store.js') : root.BK_STORE;

  const list = t => t.trim().split(/\s*,\s*/);
  /** The sentence of every time: 25 different letters, all of the common ones. Never to be changed: then the times would not be of the same thing. */
  const SAME = 'jag såg en räv cykla förbi oss med hatt på huvudet';

  const THEMES = [
    { id: 'djur', name: 'Djur', words: list('katt, hund, häst, räv, björn, älg, uggla, ekorre, igelkott, lodjur, fladdermus, sköldpadda, giraff, zebra, panda, delfin, haj, val, bläckfisk, ödla, orm, groda, myra, humla, fjäril, spindel, varg, hare, grävling, utter, korp, örn, säl, lama, kamel, gås, axolotl, iguana, hyena, tupp, get, igel, tiger') },
    { id: 'mat', name: 'Mat', words: list('pizza, tacos, glass, pannkaka, våffla, köttbulle, äpple, banan, jordgubbe, choklad, popcorn, smörgås, pasta, soppa, gurka, morot, melon, kanelbulle, semla, lakrits, kex, yoghurt, mango, citron, avokado, lax, chips, wok, hamburgare, ostkaka, päron, blåbär, saft, vindruvor') },
    { id: 'sport', name: 'Sport och spel', words: list('fotboll, hockey, skateboard, simning, handboll, judo, ridning, klättring, cykel, längdskidor, tennis, basket, gymnastik, parkour, karate, padel, boxning, innebandy, curling, schack, sudoku, domare, målvakt, straff, vinst, squash, segling, quiz') },
    { id: 'rymd', name: 'Rymden', words: list('måne, stjärna, planet, raket, komet, galax, astronaut, meteor, jorden, mars, jupiter, saturnus, venus, neptunus, rymdskepp, satellit, teleskop, solsystem, krater, svart hål, vintergatan, månlandning, tyngdkraft, rymddräkt') },
    { id: 'natur', name: 'Natur och väder', words: list('regnbåge, åska, snöflinga, vulkan, öken, vattenfall, tornado, grotta, dimma, mossa, blåsippa, maskros, kotte, norrsken, istapp, lövhög, stenbumling, hagel, vind, gyttja, klippa, björk, solnedgång, jordbävning, kvist, våg, tjärn, höst, vår, tundra') },
    { id: 'skola', name: 'Skolan', words: list('penna, suddgummi, matsal, rast, läxa, bibliotek, klassrum, vikarie, linjal, matte, engelska, fritids, uppsats, stavning, skåp, ryggsäck, glosor, utflykt, slöjd, sax, kompis, jympa, krita, högläsning, kvart, pennvässare, julavslutning, quizfråga, extrarast') },
    { id: 'skumt', name: 'Skumma ord', words: list('zickzack, abrakadabra, hokuspokus, kackerlacka, krumelur, snorkel, gurkburk, pyjamaspizza, zombiezebra, spökspaghetti, limpmacka, trollgröt, monsterquiz, knasboll, tåfis, drakägg, vampyrvante, ninjawok, bubbelplast, xylofonväxel, mumiemys, slemkanon, jordnötsjazz') },
    { id: 'svart', name: 'Knepiga', words: list('xylofon, jazz, taxi, yxa, exakt, pyjamas, zoo, kiwi, webb, wifi, quinoa, sjuksköterska, rytm, symfoni, schema, giraffhals, överraskning, självklart, häftklammer, dagsljus, tjugosju, bokhylla, qigong') },
    { id: 'mening', name: 'Meningar', words: list('jag åt en banan, vi ses på lördag, kan du hålla en hemlighet, glöm inte att köpa mjölk, nu är det snart sommar, katten sover i soffan, min cykel är snabbast, det snöar i öknen, vem åt upp min glass, räven raskar över isen, flygande bäckasiner söka hwila på mjuka tuvor, jag skriver fortare än du tror, bli inte rädd om det spökar, zebran äter pizza på zoo, igelkotten har glömt sin mössa, farmor vann på innebandy, det bor en drake i vår källare, jag kan stå på händer, i natt drömde jag om en val, har du matat krokodilen, min strumpa har rymt igen, ugglan läser under täcket, vi bygger en koja av kuddar, sköldpaddan kom först i mål, tårtan blev lite för hög, spindeln stickar en halsduk, det luktar nybakat bröd, vem har tagit min penna, månen ser ut som en ost, en snigel åker skateboard, jag vill ha extra lakrits, hoppa inte i den pölen') },
    { id: 'namn', needs: 'big', name: 'Namn och platser', words: list('Alva, Borås, Cesar, Dalarna, Elsa, Falun, Greta, Hugo, Island, Jonas, Kiruna, Lund, Malmö, Nils, Orsa, Petra, Quebec, Rut, Signe, Tokyo, Umeå, Visby, Wilma, Xerxes, Ystad, Zelda, Åland, Ängelholm, Östersund, Egypten, Folke, Vera, Olle, Norrköping, Uppsala, Italien, Kanada, Japan, Peru, Haparanda, Gotland, Dublin, Berlin, Zagreb, Åsa, Örebro, Yngve, Warszawa') },
    { id: 'stormening', needs: 'big', name: 'Stor bokstav och punkt', words: 'Jag heter inte Pelle.|Vi åker till Öland i sommar.|Kalle kom på en fredag.|Månen lyser över sjön.|Nu är klockan snart tolv.|Elsa har en röd cykel.|Det snöar i Kiruna.|Hunden Bosse äter allt.|Fråga Wilma om hon vet.|På Gotland växer rosor.|Åsa och Örjan spelar kort.|Under bron bor ett troll.|Titta, en räv på taket.|Yngve simmar varje dag.|Först äter vi, sedan leker vi.|Tåget till Umeå är sent.|Zebran bor på ett zoo.|I Rom finns en gammal borg.|Ropa inte, viska.|Quinn skrev ett brev till Greta.|Lisa, Omar och Max bakar.|Ät inte min smörgås.'.split('|') },
    { id: 'tal', needs: 'figure', name: 'Tal och datum', words: list('1234567890, 365 dagar, 24 timmar, 7 mars, 60 minuter, 112, 3 av 10, 17 maj, 6 juni, 24 december, 100 meter, 99 ballonger, 52 veckor, 1000 kronor, 12 månader, 8 ben, 29 bokstäver, 45 minuter, 2 liter mjölk, 90 grader, 31 oktober, 500 gram, 4 hjul, 76 år, 85 procent') },
  ];
  /** The lists for somebody: those that need nothing but what is practised. */
  const themesFor = w => THEMES.filter(t => !t.needs || w.sets.includes(t.needs));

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
    { ask: 'Vad kastar man ut när det ska användas och tar in igen när man är klar?', answer: 'ankare', hint: 'Det hör till en båt.' },
    { ask: 'Vad har ben, rygg och armar men kan inte gå?', answer: 'stol', hint: 'Du sitter kanske på den nu.' },
    { ask: 'Vad är lättare än en fjäder men går ändå inte att hålla länge?', answer: 'andan', hint: 'Man gör det när man dyker.' },
    { ask: 'Vad har vingar men kan inte flyga?', answer: 'kvarn', hint: 'Den gör mjöl när det blåser.' },
    { ask: 'Vad har en krona men är ingen kung, och en stam men är ingen familj?', answer: 'träd', hint: 'Fåglar bygger bo i det.' },
    { ask: 'Ju mer det finns av det, desto mindre ser du. Vad är det?', answer: 'mörker', hint: 'Tänd lampan, så är det borta.' },
    { ask: 'Vad kan du aldrig äta till frukost?', answer: 'middag', hint: 'Det äter man på kvällen.' },
    { ask: 'Vad har hatt men inget huvud, och fot men ingen sko?', answer: 'svamp', hint: 'Den växer i skogen.' },
    { ask: 'Vad kommer alltid ner men går aldrig upp?', answer: 'regn', hint: 'Ta med ett paraply.' },
    { ask: 'Vad gör att man kan se rakt genom en vägg?', answer: 'fönster', hint: 'Det är gjort av glas.' },
    { ask: 'Hur många av årets månader har 28 dagar?', answer: 'alla', hint: 'Hur många dagar har mars? Finns den tjugoåttonde med?' },
    { ask: 'Vad har en tunga men kan inte prata?', answer: 'sko', hint: 'Den sitter på foten.' },
    { ask: 'Vad har många ringar men inga fingrar?', answer: 'stubbe', hint: 'Räkna dem, så vet du hur gammalt trädet blev.' },
    { ask: 'Vem bär sitt hus på ryggen och har aldrig bråttom hem?', answer: 'snigel', hint: 'Den lämnar ett blankt spår efter sig.' },
    { ask: 'Vad ligger mellan himmel och jord?', answer: 'och', hint: 'Titta på orden i frågan.' },
    { ask: 'Vad finns mitt i havet men aldrig i en sjö?', answer: 'v', hint: 'Titta på ordet havet.' },
    { ask: 'Vilket ord blir kortare när man lägger till tre bokstäver?', answer: 'kort', hint: 'Lägg till a, r och e på slutet.' },
  ];

  /** The letters of a word that are written the way they are taught here. */
  const lettersOf = w => [...new Set([...w].filter(c => GL.has(c) && GL.setOf(c)))];

  /*
    A word to write: from a theme, not one of `was`, and rather one with the
    letters in `want`. `rnd` gives numbers from 0 up to 1. 'alla' is all the
    single words that have only small letters.
  */
  function pick(theme, want = [], was = [], rnd = Math.random, most = 99) {
    const from = theme === 'alla' ? THEMES.filter(t => t.id !== 'mening' && !t.needs).flatMap(t => t.words) : (THEMES.find(t => t.id === theme) || THEMES[0]).words;
    let pool = from.filter(w => w.length <= most && !was.includes(w));
    if (!pool.length) pool = from.filter(w => w.length <= most);
    if (!pool.length) pool = from;
    const worth = w => { const own = lettersOf(w); return want.filter(c => own.includes(c)).length; };
    const best = Math.max(...pool.map(worth)), good = best ? pool.filter(w => worth(w) >= Math.max(1, best - 1)) : pool;
    return good[Math.floor(rnd() * good.length)];
  }

  /** Which list the word at the end of a pass comes from, by the letters that were practised: a name for a capital, a number for a figure. */
  const listFor = chars => { const is = set => chars.some(ch => GL.setOf(ch) === set); return is('small') || !chars.length ? 'alla' : is('big') ? 'namn' : 'tal'; };

  /** The letters for a minute's writing: the ones that are known, the shaky ones oftener, and none again before some others have been written. */
  function shower(w, n, rnd = Math.random) {
    let pool = S.known(w).filter(ch => w.sets.includes(GL.setOf(ch)));
    if (pool.length < 6) pool = [...new Set([...pool, ...'oancledi'])];
    const bag = pool.flatMap(ch => { const s = S.peek(w, ch), k = s.level < 3 ? 3 : 2; return Array(k + (S.often(ch) < 12 ? 1 : 0)).fill(ch); }), out = [], apart = Math.min(8, Math.floor(pool.length / 2));
    while (out.length < n) { const near = out.slice(-apart), free = bag.filter(ch => !near.includes(ch)); out.push(free[Math.floor(rnd() * free.length)]); }
    return out;
  }

  const api = { SAME, THEMES, RIDDLES, themesFor, lettersOf, pick, listFor, shower };
  if (node) module.exports = api;
  root.BK_WORDS = api;
})(typeof window !== 'undefined' ? window : globalThis);
