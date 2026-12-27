/* ==========================================================================
   GRÖNSAKSLANDET: WHAT WAS WRITTEN, OR SAID TO THE PHONE

   One field takes three things: the beginning of a word (a search), a list
   ("morot, gurka och majs"), and whole sentences with names in them, as one
   says them to the microphone of the phone's own keyboard or gets them in a
   message:

       Alla åt gurka och tomat, Elsa åt broccoli också.
       Alla utom Nils åt broccoli. Nils åt inte lök.

     find(text)        vegetables whose name begins with, or has, what was
                       written; the likeliest first
     sure(text)        the one that is meant when a word is all there is, or
                       null: "ost" is not the onion that is "rostad"
     read(text, who)   what a list or a sentence says: which vegetables, and
                       for whom

   Nothing is guessed in silence: what read() makes of a text is shown, with
   its pictures and names, before anything is noted, and a word that it does
   not know, or that may be several of them ("frukt"), is given back. By what
   rules a sentence is read is told in tests/SENTENCES.md, and thirteen hundred
   of them are in tests/sentences.json, with what is meant by each.

   Pure. Node runs it in tests/test-text.js.
   ========================================================================== */
(function (root) {
  'use strict';

  const node = typeof module !== 'undefined' && module.exports;
  const V = node ? require('./gronsaker-veg.js') : root.GR_VEG;

  /** Å ä ö are kept, other accents go. */
  const bare = s => String(s || '').normalize('NFC').replace(/\u00AD/g, '')
    .replace(/[^åäöÅÄÖ\u0000-\u007f]/g, c => c.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
  /** As it is compared: in small letters too. */
  const fold = s => bare(s).toLowerCase();

  /** How many letters differ: one put in, left out, changed or two that have changed places. No more than `most`. */
  function apart(a, b, most) {
    if (Math.abs(a.length - b.length) > most) return most + 1;
    let old = null, was = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const now = [i];
      let least = i;
      for (let j = 1; j <= b.length; j++) {
        now[j] = Math.min(was[j] + 1, now[j - 1] + 1, was[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (old && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) now[j] = Math.min(now[j], old[j - 2] + 1);
        least = Math.min(least, now[j]);
      }
      if (least > most) return most + 1;
      old = was; was = now;
    }
    return was[b.length];
  }
  const slack = n => (n >= 9 ? 2 : n >= 5 ? 1 : 0);

  /** A name as it sounds. A phone that takes down what is said has its own way to spell it: Oskar for Oscar, Filip for Philip, Tomas for Thomas. */
  const heard = w => w.replace(/ph/g, 'f').replace(/th/g, 't').replace(/c(?=[eiy])/g, 's').replace(/ch|ck|c|q/g, 'k').replace(/x/g, 'ks').replace(/w/g, 'v').replace(/z/g, 's').replace(/y/g, 'i').replace(/h$/, '').replace(/(.)\1+/g, '$1');

  // ── The dictionary: every form of every name ─────────────────────────────

  /** own: the family's own vegetables, [{ id, name }]. */
  function dictionary(own = []) {
    const map = new Map();
    const add = (word, id) => { const k = fold(word).trim(); if (k && !map.has(k)) map.set(k, id); };
    // One's own first: whoever has made an "Okra" means that one. In a sentence "Ost-chips" is two words.
    for (const o of own) { add(o.name, o.id); add(wordsOf(o.name).join(' '), o.id); }
    for (const v of V.VEG) add(v.name, v.id);
    for (const v of V.VEG) for (const w of v.words) add(w, v.id);
    return map;
  }
  const plain = dictionary();
  /** Dishes by name: the page's own and the family's. A dish is never taken for its vegetables; one is asked what was in it. */
  function menu(dishes) {
    const map = new Map();
    for (const d of dishes) for (const w of [d.name, ...(d.words || [])]) { const k = fold(w).trim(); if (k && !map.has(k)) map.set(k, d.id); }
    return map;
  }

  const several = new Map(V.SEVERAL.flatMap(s => s.words.map(w => [fold(w), s])));

  const whole = text => fold(text).trim().replace(/\s+/g, ' ');
  const BEGUN = 6, SLIP = 10;          // from here on the word is only a piece of the name, or not in it
  /** [id, how far off] for what a word may be: 0 it is the name, then other names, the beginnings of names, pieces, slips. */
  function hits(text, own = []) {
    const q = whole(text);
    if (!q) return [];
    const best = new Map(), put = (id, score) => { if (!best.has(id) || best.get(id) > score) best.set(id, score); }, dict = own.length ? dictionary(own) : plain;
    // A few letters from the middle of a name say nothing, and what is another food is no piece of a vegetable: "ris" in sparris.
    const piece = word => !IDLE.has(q) && (q.length >= 4 ? word.includes(q) : q.length === 3 && word.endsWith(q));
    for (const [word, id] of dict) {
      const v = V.BY[id], named = v ? fold(v.name) === word : true;
      if (word === q) put(id, named ? 0 : 1);
      else if (word.startsWith(q)) put(id, named ? 2 : 3);
      else if (word.split(' ').some(w => w.startsWith(q))) put(id, named ? 4 : 5);
      else if (piece(word)) put(id, named ? BEGUN : BEGUN + 1);
    }
    if (several.has(q)) several.get(q).ids.forEach(id => put(id, 3));
    // Nothing at all: a slip of the finger.
    if (!best.size && q.length >= 4 && !IDLE.has(q)) for (const [word, id] of dict) {
      const d = apart(word.slice(0, q.length + 1), q, slack(q.length) || 1), e = apart(word, q, slack(q.length) || 1), m = Math.min(d, e);
      if (m <= (slack(q.length) || 1)) put(id, SLIP + m);
    }
    const order = id => (V.BY[id] ? V.BY[id].at - V.BY[id].easy * 100 : -1000);
    return [...best].sort((a, b) => a[1] - b[1] || order(a[0]) - order(b[0]));
  }
  /** Vegetables for the beginning of a word, or a piece of it, the likeliest first. All berries for "bär". */
  const find = (text, own = []) => hits(text, own).map(([id]) => id);
  /**
   * The one that somebody means who writes a word and presses Enter: the one of
   * that name, or the first whose name begins so. null when that is a guess: a
   * word that has a vegetable in it but is something else, or that may be
   * several of them.
   */
  function sure(text, own = []) {
    const q = whole(text), dict = own.length ? dictionary(own) : plain;
    if (firstNote(q)) return null;
    if (dict.has(q)) return dict.get(q);
    if (q.length < 2 || IDLE.has(q) || several.has(q) || noteFor(q)) return null;
    const [first] = hits(q, own), is = !first || first[1] >= SLIP ? strange(lexicon(own, V.DISHES), q) : {};
    return is.k === 'veg' ? is.id : first && first[1] < BEGUN ? first[0] : null;
  }

  /** A note that comes before any sort: the stone of an apricot is not the apricot. */
  const firstNote = q => V.NOTES.find(n => n.first && ((n.stems || []).some(w => q.startsWith(fold(w))) || (n.ends || []).some(w => q.endsWith(fold(w))))) || null;
  /** What to say of something that is not a vegetable here: a note of NOTES, or null. */
  function noteFor(text) {
    const q = whole(text), first = firstNote(q);
    if (first || q.length < 3) return first;
    if (oneOf(FOOD, q)) return V.NOTES.find(n => n.id === 'annat');
    if (oneOf(MIXED, q)) return V.NOTES.find(n => n.id === 'blandat');
    // "Mandel" is an almond, and no beginning of a "mandelpotatis".
    const sort = [...plain.keys()].some(k => k.startsWith(q)), note = V.NOTES.find(n => !n.first && (n.words.some(w => w === q || (!sort && q.length >= 4 && (w.startsWith(q) || w.length > 6 && (q.startsWith(w) || q.endsWith(w))))) || (n.ends || []).some(w => q.endsWith(w))));
    if (note || q.includes(' ')) return note || null;
    const of = sortOf(MIXED, q) ? 'blandat' : sortOf(FOOD, q) ? 'annat' : '';
    return of && !like(q).length ? V.NOTES.find(n => n.id === of) : null;
  }

  /**
   * What an unknown word may have to do with: what find() says, and else the
   * vegetable that is a part of it. The last part of a Swedish word says what
   * it is ("vildhallon"), the first what is in it ("hallonsylt", "äppelkaka").
   */
  const like = (word, own = [], n = 6) => { const hits = find(word, own); return (hits.length ? hits : partsOf(word, own)).slice(0, n); };
  function partsOf(word, own = []) {
    const q = fold(word).trim(), dict = own.length ? dictionary(own) : plain;
    if (q.length < 6) return [];
    // "Bärpaj", "bönbiffar", but not "nötkött".
    const some = (sortOf(MIXED, q) || sortOf(FOOD, q)) && !/kött|färs|(?:stek|biff|yoghurt)$/.test(q) && V.SEVERAL.find(s => s.words.some(w => w.length > 2 && q.startsWith(fold(w).replace(/a$/, ''))));
    if (some) return some.ids;
    const parts = [...dict].filter(([k]) => k.length > 2 && !k.includes(' ')), longest = list => [...new Set(list.sort((a, b) => b[0].length - a[0].length).map(([, id]) => id))].slice(0, 2);
    const last = longest(parts.filter(([k]) => k.length > 3 && q.endsWith(k))), first = longest(parts.filter(([k]) => q.startsWith(k)));
    if (last.length || first.length) return [...new Set([...last.slice(0, 1), ...first.slice(0, 1)])];
    const shared = k => { let i = 0; while (i < k.length && k[i] === q[i]) i++; return i; }, near = parts.map(([k, id]) => [shared(k), id]).filter(([m]) => m > 4), most = Math.max(0, ...near.map(([m]) => m));
    return [...new Set(near.filter(([m]) => m === most).map(([, id]) => id))];
  }

  // ── The words of a sentence ──────────────────────────────────────────────

  // Words that say nothing about which or for whom.
  const SAYS_NOTHING = ('ha smaka prova testa ta få ville kunde skulle ska vill blir bli vara varit gillade gillar tyckte tycker om lagade lagat gjorde gjort köpte köpt serverade bjöd bakade kokade stekte delade delat '
    + 'en ett två tre fyra fem sex sju åtta nio tio elva tolv lite litet liten några någon nån nåt något någonting nånting sak saken saker sakerna grej grejen grejer många mycket massor massa mer mera mest hel hela halv halva stor stora små all allt allting annan annat andra annars varje var varsin varsitt båda första gången gånger sort sorter sorters '
    + 'och samt plus med också även dessutom både bara igen sen sedan så då nu där här av i på till vid under efter innan hos från som att det den de dem är blev ju nog för eller upp själv själva tillsammans ute inne samma '
    + 'min mina mitt din dina ditt hans hennes hens sin sina sitt vår våra vårt er era ert deras '
    + 'dag idag igår går kväll kvällen ikväll morse morgon middag middagen lunch lunchen frukost frukosten mellanmål mellanmålet kvällsmat kvällsmaten mat maten skolan skollunch skollunchen fritids förskolan dagis hemma '
    + 'förrätt förrätten huvudrätt huvudrätten efterrätt efterrätten tillbehör tillbehöret jobbet jobb kalas kalaset picknick picknicken utflykt utflykten restaurang restaurangen ugn ugnen grill grillen matlåda matlådan '
    + 'fika fikan fikat fikade koka kokar kokas kokat riven rivna rivet kokt kokta torkad torkade blötlagd blötlagda krossad krossade malen malda saltad saltade osaltad osaltade skalad skalade pressad stekt stekta ugnsbakad ugnsbakade ugnsrostad ugnsrostade rostad rostade grillad grillade wokad wokade ångad ångade färsk färska fryst frysta rå råa inlagd inlagda hackad hackade skivad skivade strimlad strimlade stuvad stuvade '
    + 'kall kallt kalla varm varmt varma god gott goda jättegott färdig färdiga ren rent rena klar klart klara vild vilda rosa bit bitar tugga tuggan tuggor stav stavar skiva skivor klyfta klyftor bukett buketter näve skål portion sked skedar st stycken '
    + 'hej tack ja jo besök grönsaker grönsakerna grönsak grönt '
    // What people put in without thinking of it, and where and when it was.
    + 'redan precis nyss nyligen faktiskt förresten sant hög överbliven överblivet överblivna ganska väldigt otroligt verkligen riktigt riktig helt alldeles nästan typ kanske ungefär cirka ca minst åtminstone ändå visst äntligen först sist sista tidigare senare direkt snabbt genast extra ibland ofta alltid efteråt gärna glatt bäst bästa bra älskade älskar längtade fler flera flest färre än resten rest rester resterna kvar '
    + 'brunch brunchen förmiddag förmiddagen eftermiddag eftermiddagen natt natten morgonen helg helgen klockan kl skolmat skolmaten mellis melliset frulle kvällis matsäck matsäcken lunchlåda lunchlådan låda lådan ask asken korg korgen kartong kartongen tallrik tallriken tallrikar bord bordet kylen kylskåpet frysen köket skogen trädgård trädgården odlingen balkongen landet torget affären butiken marknaden stan stugan parken stranden vägen väg hem borta bilen tåget båten solen soffan planen rasten träning träningen matchen '
    + 'klase klasar påse påsen påsar par burk burken burkar paket paketet glas glaset mugg muggen kopp koppen flaska skålen skålar fat fatet nypa gram kg hg dl cl ml msk tsk deciliter matsked matskedar tesked teskedar ur ner upp in fram bort över stjälk stjälken stjälkar stjälkarna skal skalet skalen kärna kärnan kärnor kärnorna kärnhus kärnhuset blast blasten fruktkött fruktköttet mellan bredvid ovanpå '
    + 'plocka plockade plockat plockad skörda skördade skördat skördad odla odlade odlat odlad gjord gjorda bakat bakad bakta köpta köpa handlade hämtade hämtat gav ge ger gett beställde beställt la lade lagt sig finns fanns låg ingick innehåller innehöll mixade mixat mixad blandade blandat blandad fyllde fylld fyllda delad '
    + 'god fin fina fint söt sött söta sur surt sura syrlig syrliga salta mogen moget mogna mjuk mjukt mjuka hård hårt hårda stark starkt starka knaprig knapriga krispig krispiga nyttig nyttiga nyttigt vanlig vanliga vanligt ekologisk ekologiska ekologiskt eko svensk svenska svenskt sjuk sjuka frisk friska ny nya nytt aptit aptiten egen eget egna allas stackarn stackars stackare gumman gubben hungrig hungriga mätt mätta trött trötta '
    + 'dan man väl max högst drygt stång stången rubbet högen bunten huvudet dagen dagar dagarna veckan veckor år året timme timmar timmen minut minuter iaf ens någonsin osv mm etc tex skräp varenda vin vinet öl heller längre fort tyst noga säkert desto ensam ensamma ont hur vad '
    + 'recept receptet favorit favoriten favoriter viss vissa mums nam namnam sätt sättet gaffel gaffeln kniv kniven pinnar händerna handen fingrarna glädje nöje absolut utomhus inomhus just numera nuförtiden strax snart sällan jämt oftast hittills fortfarande ännu knappt knappast helst minst lagom alldeles alltför rätt ganska visserligen egentligen såklart förstås givetvis tydligen möjligen eventuellt plötsligt ändå dessvärre tyvärr annars åter tillbaka runt omkring utanför inuti därute därinne hemifrån bortrest '
    + 'nöjd nöjda glad glada pigg pigga arg arga ledsen ledsna sugen sugna nyfiken nyfikna seg sega sen sena tidig tidiga ledig lediga haha hahaha hihi hehe lol wow jaha jaja jasså ok okej ops hoppsan hurra heja puh usch blä urk fy äsch blomma blommor ros rosor ljus stolt stolta kräsen kräsna duktig duktiga modig modiga rädd rädda magsjuk magsjuka förkyld förkylda febrig febriga helnöjd supernöjd överens borta vaken vakna').split(' ');
  // Food that may have had something in it, and food that has not. Without "-en", "-et" and "-na".
  const MIXED = new Set(('soppa soppor gryta grytor gratäng paj pajer macka mackor smörgås smörgåsar sås såser dipp mos puré kräm kompott omelett risotto sylt marmelad gelé pytt pytteipanna pyttipanna curry råkost röra pesto wrap wraps muffins muffin vårrulle vårrullar '
    + 'tortilla tortillas quesadilla quesadillas burrito burritos enchiladas nachos ratatouille paella minestrone gazpacho pirog piroger piroge calzone tapas buffé plockmat ostbricka bricka brickor bowl tzatziki chutney barnmat pudding hamburgarna').split(' ').map(fold));
  const FOOD = new Set(('pasta spaghetti spagetti makaroner nudlar ris bulgur couscous quinoa matvete polenta gnocchi ravioli tortellini cannelloni penne tagliatelle ramen '
    + 'bröd knäckebröd knäcke tunnbröd limpa baguette fralla frallor toast bagel croissant skorpa skorpor kex digestive riskaka riskakor majskaka majskakor naan flingor cornflakes gröt välling pitabröd pita '
    + 'kött färs köttbulle köttbullar fläsk kotlett kotletter karré kassler skinka bacon salami korv korvar chorizo carpaccio råbiff skaldjur isterband lamm kalv stek biff biffar entrecote filé kebab gyros kyckling nuggets kalkon anka vilt hjort älg renskav rådjur vildsvin lever leverpastej blodpudding pölsa palt kroppkakor kalops schnitzel stroganoff revben revbensspjäll pastrami wallenbergare '
    + 'fisk lax torsk sej kolja rödspätta gös abborre gädda sik röding öring makrill sill strömming böckling ansjovis sardiner tonfisk räka räkor kräfta kräftor krabba hummer musslor ostron bläckfisk kaviar löjrom fiskpinne fiskpinnar fiskbullar skagen sushi sashimi maki lutfisk surströmming '
    + 'mjölk fil yoghurt kefir kvarg skyr keso ost mozzarella parmesan feta halloumi brie cheddar gorgonzola ricotta mascarpone philadelphia smör grädde gräddfil ägg '
    + 'tofu tempeh quorn seitan vegofärs vegokorv vegobullar thai thaimat kinamat '
    + 'godis choklad glass kaka kakor bulle bullar wienerbröd langos tårta pepparkaka pepparkakor våffla våfflor pannkaka pannkakor raggmunk raggmunkar crepes plättar semla semlor lussekatt lussekatter knäck kola kolor klubba klubbor lakrits geléhallon chokladboll chokladbollar maräng maränger brownie brownies cookies cupcakes cheesecake tiramisu marsipan sockervadd popcorn chips ostbågar puffar raclette fondue ceviche chark pålägg '
    + 'salt peppar kanel kardemumma saffran ingefära gurkmeja vanilj curry socker honung sirap ketchup senap majonnäs dressing olja olivolja vinäger soja sriracha bearnaise bea hollandaise aioli remoulad '
    + 'vatten läsk must julmust dryck te kaffe kakao cola cider lemonad glögg milkshake').split(' ').map(fold));
  const IDLE = new Set([...SAYS_NOTHING.map(fold), ...MIXED, ...FOOD]);
  // "Jättegod", "hemodlade", "nyskördad", "finhackad": as the word without its beginning.
  const LEAD = /^(?:jätte|super|extra|pytte|hem|egen|ny|färdig|fin|grov)(?=.{3})/;
  // Of the short ones only these are looked for at the end of a word, and a kompost is no cheese.
  const SHORT = /^(?:sås|paj|mos|lax|ost|ris|ägg|fil)$/;
  /** "Kycklinggrytan": a word, and the same without its ending. */
  const stems = w => [w, ...['n', 't', 'en', 'et', 'na'].filter(e => w.length > e.length + 2 && w.endsWith(e)).map(e => w.slice(0, -e.length))];
  /** Is it one of these words, FOOD or MIXED; or only its last part, "havregrynsgröt"? */
  const oneOf = (words, w) => stems(w).some(s => words.has(s));
  const sortOf = (words, w) => w !== 'kompost' && stems(w).some(s => [...words].some(f => (f.length > 3 || SHORT.test(f)) && s.length > f.length + (f.length > 3 ? 1 : 2) && s.endsWith(f)));

  // "Gurkbit", "morotsstavar", "vindruvshalva": a piece of it is still that sort.
  const PIECE = /s?-?(?:bit|stav|skiv|klyft|ring|kub|tärning|halv|slant|bukett|stjälk)(?:a|an|ar|arna|en|er|erna|or|orna)?$/;

  // Never something one eats, whether or not somebody in the family is called so: one, and several.
  const KIN = new Set(('mamma mamman pappa pappan mormor morfar farmor farfar moster faster morbror farbror kusin kusinen bror brorsan broder syster syrran storebror lillebror storasyster lillasyster son sonen dotter dottern '
    + 'barnet pojke pojken flicka flickan tjejen killen lillan lillen minstingen bebis bebisen kompis kompisen vän vännen gäst gästen granne grannen barnvakt barnvakten sambon maken frun').split(' '));
  const KINS = new Set(('barn barnen barna pojkar pojkarna flickor flickorna tjejer tjejerna killar killarna söner sönerna döttrar döttrarna tvillingar tvillingarna syskon syskonen kusiner kusinerna mammor pappor föräldrar föräldrarna vuxna '
    + 'kompisar kompisarna vänner vännerna gäster gästerna').split(' '));

  // Those of them who live with one: when they did not have what the others had, it has to be known who they are.
  const OURS = /^(?:barn(?:en|a|et)?|(?:pojk|grabb|kill|tjej|syskon|tvilling|dött|sön)\p{L}*|flick(?:an|orna|or)|lill(?:an|en)|minstingen|bebisen|sonen|dottern|(?:stor|lill)ebror|(?:stora|lilla)syster|brorsan|syrran|vuxna|föräldrarna)$/u;

  // Who cannot be "hon", and who cannot be "han".
  const MAN = /^(?:pappa|farfar|morfar|farbror|morbror|(?:stor|lill)?bror|brorsan|son)(?: |$)/, WOMAN = /^(?:mamma|farmor|mormor|moster|faster|(?:stora|lilla)?syster|syrran|dotter)(?: |$)/;

  // First names that people have: not to be taken for something one eats, nor passed over when they are written without a capital.
  const NAMES = new Set(('alice maja vera alma selma elsa lilly astrid wilma vilma freja olivia ella ebba signe stella agnes molly ines edith livia elvira hedvig isabelle sigrid julia ellie emma lova alva linnea ellen tyra elise thea tuva tilde tilda moa ida hanna emilia sofia sara lisa anna elin matilda amanda felicia nellie siri svea märta majken cornelia jasmin greta stina tove hilda filippa ronja '
    + 'noah william liam hugo lucas lukas adam matteo elias leo oscar oskar walter valter ludvig alfred adrian nils leon theo arvid harry axel charlie alexander vincent benjamin otto edvin viktor victor albin isak emil gustav olle sixten josef gabriel john melvin filip elliot viggo ivar melker milo malte simon sigge ebbe vidar jakob samuel noel kevin anton linus rasmus jonathan erik carl karl kalle hampus felix sebastian david daniel '
    + 'lars lasse mikael anders johan peter thomas tomas jan hans fredrik mattias bengt jonas magnus stefan ulf henrik marcus markus björn niklas christer christian martin patrik leif håkan mats sven roger robert joakim tommy göran andreas morten '
    + 'maria eva karin kristina christina lena kerstin ingrid annika malin marie jenny birgitta margareta ulla susanne inger monica gunilla marianne helena johanna carina petra helen camilla charlotte jessica therese pernilla cecilia caroline katarina mona louise barbro berit frida mia lotta lycke talia').split(' '));

  /*
    Every word that has a part to play is of one kind. "_" is a space, and
    "smak+" is smaka, smakar, smakade, smakat.
      eat    it was had                     get    so it was too, but one may "få" and "ha" anything
      like   ... if it is said what         make   it was for others, or for all: not the doer's own
      treat  so too, for those who are      no     it was not eaten
             being told of                  will   what was done comes after it
      be     nobody does it                 do     that has nothing to do with eating
      plan   ... and never was done         dis    only what somebody thinks of it
  */
  const KIND = new Map(), VERBS = new Set(['eat', 'get', 'like', 'make', 'treat', 'no', 'will', 'plan', 'dis', 'be', 'do', 'act']);
  for (const [k, list] of Object.entries({
    eat: 'kunde_inte_sluta_äta kan_inte_sluta_äta åt at äter äta ätit ätits rörde drack dricker dricka druckit käk+ smak+ prov+ test+ mums+ knapr+ smask+ sluk+ svalde sväljer svälja svalt gnagde gnager gnaga moff+ glufs+ tuggade tuggar tuggat frossade snask+ kalasade fick_i_sig få_i_sig fått_i_sig',
    get: 'fick får få fått tog tar ta tagit hade har ha haft valde väljer välja valt del+ snodde snor norp+ behöll lån+ fir+',
    like: 'kan_inte_få_nog får_inte_nog gill+ älsk+ tyckte_bäst_om tyckte_mest_om tyckte_om tycker_om tycka_om tyckt_om föredrog föredrar uppskatt+',
    make: 'gav ger ge gett skal+ skar skär skära skurit lag+ gjorde gör göra gjort kok+ stekte steker steka stekt bak+ bredde brer breda brett fix+ köpte köper köpa köpt hämt+ plock+ server+ beställde beställer beställa beställt mat+ la lade lägger lägga lagt hack+ rev river riva rivit grill+ rost+ wok+ mix+ bland+ press+ mos+ hällde häller hälla strödde strör duk+ pack+ skick+ skickade_med skickar_med skicka_med ordn+ förberedde tin+ sköljde tvätt+ skörd+ odl+ handl+ hitt+ rens+ skivade strimlade värmde delade_upp delade_ut räckte lur+ fick_i få_i fått_i trugade lurade_i lura_i trugade_i stoppade_i smuggl+ smög_in smyga_in smög_ner gömde gömma gömt rörde_ihop rörde_i rörde_om ställde_fram ställer_fram satte_fram tog_fram tar_fram',
    treat: 'bjöd bjuder bjuda bjudit bjöd_på bjuder_på kom_med',
    no: 'slutade slutar sluta slutat sa_nej säger_nej sorterade_ut sorterade_bort kom_hem_igen kom_tillbaka följde_med_hem la_undan lade_undan lägger_undan sköt_undan åt_runt äter_runt hällde_ut häller_ut valde_bort väljer_bort vägr+ rat+ lämn+ strunt+ slängde slänger slänga slängt spott+ pet+ hoppade_över hoppar_över hoppa_över hoppat_över skipp+ avstod avstår avstå nobb+ diss+ undvek undviker slapp slipper slippa tapp+ nek+ spar+ kast+ miss+ skrap+ pill+ lät låter lät_bli låta_bli tackade_nej la_tillbaka lade_tillbaka gav_tillbaka stod_över bytte byter byta bytt',
    will: 'önsk+ ville vill velat kunde kan kunnat ork+ våg+ hann hinner hunnit behövde behöver försökte försöker började börjar börja börjat måste råk+ lyckades lyckats',
    plan: 'skulle ska bruk+ tänkte tänker tänkt välja_mellan valde_mellan väljer_mellan glömde glömmer glömma glömt', dis: 'hat+ ogill+ avskyr avskydde tål allergisk_mot allergi_mot känslig_mot rädd_för less_på trött_på',
    be: 'tog_slut tar_slut tagit_slut försvann gick_åt gick_ner slank_ner gick_det_åt gick_det_ner slank_det_ner blev blir bli blivit var är vara varit fanns finns funnits ingick innehöll innehåller serverades',
    do: 'gick går gå gått kom kommer komma kommit satt sitter sitta stod står stå låg ligger ligga sov sover sova sprang springer såg ser se sett sa sade säger säga sagt höll håller hålla skrev skriver skriva läste läser läsa sjöng vann vinner åkte åker åka åkt körde kör köra bad+ lek+ lekte leker spel+ jobb+ ring+ ringde red rider rida rit+ mål+ prat+ titt+ let+ koll+ vänt+ följde följer hörde hör höra undr+ visste vet veta trodde tror kände känner känns fråg+ bråk+ gräl+ tjafs+ tjat+ slogs slåss träff+ mådde mår frös fryser längt+ planter+ vattn+ sådde sått växte växer drömde raml+ trän+ somn+ vakn+ såg_ut räcker räcka räckt sprack bodde bor hopp+ hjälpte hjälper hjälpa log ler skratt+ grät gråter skrek skriker spydde föll slog tyckte tycker tycka',
    not: 'inte ej icke aldrig varken', none: 'ingen inget inga ingenting noll nej_tack', less: 'utan', but: 'utom förutom',
    only: 'bara endast enbart', also: 'också oxå okså även dessutom likaså lika_så', same: 'lika_många lika_mycket dubbelt_så_många dubbelt_så_mycket hälften_så_många hälften_så_mycket samma samma_sak detsamma likadant likadan dito', copy: 'precis_som likadant_som samma_som liksom',
    and: 'och o å samt plus eller tillsammans_med ihop_med', men: 'men fast dock däremot', so: 'så sen sedan därefter efteråt då till_slut till_sist',
    when: 'när medan innan tills eftersom för_att därför_att trots_att efter_att så_att', som: 'som', than: 'än', rather: 'hellre',
    instead: 'istället_för i_stället_för ist_för', ist: 'istället i_stället ist',
    to: 'till', for: 'för', with: 'med m', by: 'av från hos mot bredvid hem_till hemma_hos', in: 'i på vid under efter före framför bakom ur över mellan kring genom längs trots enligt bland inom utanför intill runt',
    we: 'vi oss vi_alla alla_vi hela_familjen familjen var_och_en', all: 'alla allihop allihopa samtliga', both: 'båda bägge båda_två de_båda de_två', he: 'han hon hen honom henne', they: 'de dom dem', it: 'den det detta denna', me: 'jag du mig mej dig dej',
    rest: 'resten_av_oss de_andra dom_andra vi_andra alla_andra de_övriga övriga resten_av_familjen resten_av_gänget de_andra_två de_andra_tre alla_vi_andra',
    every: 'allt alltihop alltsammans allting båda_delarna bägge_delarna av_varje varenda_ett varenda_en', left: 'resten hälften andra_halvan det_mesta det_sista',
    n: 'en ett två tre fyra fem sex sju åtta nio tio elva tolv tretton fjorton femton sexton sjutton arton nitton tjugo trettio fyrtio femtio sextio sjuttio åttio nittio hundra tusen halv halva halvt några lite varsin varsitt varsina var_sin var_sitt var_sina portion portioner bit bitar tugga tuggor st stycken skål skålar tallrik tallrikar näve nävar klase skiva skivor klyfta klyftor sked skedar slev slevar burk burkar påse påsar ask askar glas kopp koppar mugg muggar bunke knippe knippa korg hink kolv kolvar liter fler flera en_ny ett_nytt nya dubbel dubbelt dubbla blad bladet hög högar',
    own: 'sin sitt sina min mitt mina din ditt dina vår vårt våra hans hennes hens deras', some: 'upp hela helt mycket mer mera särskilt speciellt', off: 'bort ut', turn: 'tvärtom tvärt_om', what: 'vad', idle: 'lägg_till lägg_in lägg skriv_upp skriv anteckna notera som_tur_var som_tur_är till_och_med i_alla_fall i_varje_fall i_vart_fall ja_du jo_du nej_du vet_du du_vet hör_du ser_du tänk_dig', sig: 'i_sig', self: 'varandra',
    yes: 'ja jo japp', oops: 'nej_förlåt nej_förresten nej förlåt menar menade jag_menar oj nej_det_var nej_vänta', hi: 'hej hejsan hallå tack kram kramar puss hälsningar mvh vh', later: 'imorgon i_morgon övermorgon', gone: 'slut dålig dåliga möglig mögliga rutten ruttna', other: 'allt_möjligt chili_con_carne chili_sin_carne',
    meal: 'frukost frukosten frulle lunch lunchen skollunch skollunchen brunch brunchen middag middagen kvällsmat kvällsmaten mellanmål mellanmålet mellis melliset fika fikan fikat kvällis förmiddag förmiddagen eftermiddag eftermiddagen kväll kvällen morgon morgonen förrätt varmrätt huvudrätt efterrätt dessert tillbehör',
  })) for (const word of fold(list).split(' ')) for (const w of word.endsWith('+') ? ['a', 'ar', 'ade', 'at'].map(e => word.slice(0, -1) + e) : [word.replace(/_/g, ' ')]) if (!KIND.has(w)) KIND.set(w, k);
  // A verb that only goes on with the one before it: "ville äta", "har ätit".
  const LATER = /^(?!(?:sa|la|ska)$)(?:\p{L}*(?:a|at|it)|få|ge|gå|se|bli|stå|fått|gett|gått|sett|gjort|köpt|lagt|brett|stekt|haft|valt|sagt|tyckt|glömt|slängt|svalt|tänkt)(?: |$)/u;
  // How the food was made, or what somebody did; the second ones also after "hade": "hade kokt ägg".
  const LOOKS = /^(?:rost|grill|bland|hack|mos|press|stek|kok|wok|skiv|skal|mix|bak|riv|tin|plock|strimla)/, COOKED = /^(?:rost|grill|bland|hack|mos|press|stek|kok|riv)/;
  // "På tåget till Stockholm" goes somewhere, and is for nobody.
  const TRAVEL = /^(?:väg|vägen|tåg|tåget|buss|bussen|bilen|flyget|båten|färjan|resan|resa|utflykt|hem|in|ut|ner|upp|bort|fram|tillbaka)$/;
  // Where one eats something else than the others did.
  const AWAY = /^(?:hos|hemma|borta|skolan?|förskolan|dagis|fritids|jobbet|stan|restaurang|restaurangen|kalas|kalaset)$/;
  // "Hela asken": what was in it.
  const BOX = /^(?:stången|rubbet|högen|bunten|huvudet|asken|burken|påsen|skålen|paketet|korgen|lådan|kartongen|klasen|portionen|tallriken)$/;
  // A verb that nobody here knows, by its end.
  const VERBISH = /...(?:ade|dde|tte|[lnrs]de|[kps]te)s?$/;
  // A colour alone is that of what was told of last: "röd paprika, Elsa åt gul".
  const COLOUR = /^(?:(?:röd|gul|grön|svart|vit|brun|blå)a?|rött|gult|grönt|vitt|brunt)$/;
  // Who says no to something without saying to what: "men Nils vägrade".
  const REFUSED = /^(?:vägr|rat|avst|nobb|diss|skipp|hopp|strunt|tackade|stod|spott|glöm)/;
  // "Inte någonting", "utan något".
  const NOTHING = /^(?:någonting|nånting|något|nåt)$/;
  // How it tasted: whoever says so has tasted it.
  const LIKED = /^(?:\p{L}+ )?(?:att )?(?:den|det|de|dom) (?:var|är|blev) (?:(?:jätte|super|helt|riktigt|ganska|rätt|faktiskt|för|lite) ?)?(?:ok|okej|go[dt]\p{L}*|bäst\p{L}*|bra|himmelsk\p{L}*|(?:besk|bitt|stark|sur|salt|söt)\p{L}*)(?: |$)/u;
  // What is made of something: "soppa på okra", but not "mackan på prov".
  const MADE_OF = /(?:soppa|gryta|mos|pure|kräm|sås|sylt|sallad|smoothie|pesto|kompott|röra|risotto|gratäng|saft|juice)n?$/;
  // How, and not what: "åt snabbt", "åt sittande".
  const SILENT = /(?:iga?|igt|iskt?|iska|samma?|samt|öjda?|ligen|ande|ende|ades|ade|dde|tte|are|aste|vis|gång|gånger|stans|[^l]ad|het(?:en)?|ning(?:en|ar)?|tion(?:en|er)?|bart?|löst?|fullt?|allt)$/;
  // A heading that is nobody: "Huvudrätt: ...".
  const THING = /(?:rätt|rätten|lista|listan|meny|menyn|skolan|dagen|veckan|rester|tillbehör|extra|obs|ps)$/;
  // Not to be eaten, though it begins or ends as something that is: "cykelbanan", "fruktskålen", "tomatplantor".
  const NO_FOOD = /(?:banan|bord(?:et)?|disk(?:en)?|fat(?:et)?|skål(?:en|ar)?|[hm]ärt\p{L}+|buffen?|bar(?:en)?|träd(?:et|en)?|busk\p{L}+|skal(?:en|et)?|land(?:et)?|odling\p{L}*|plant\p{L}+|blad\p{L}*|kniv\p{L}*|burk\p{L}*)$/u;
  // "Klasskompisen", "barnbarnen"; and those who eat too, but are never asked about.
  const STRANGER = /.(?:mamma|pappa|kompis(?:en|ar|arna)?|barn(?:en)?|kusin(?:en|er|erna)?|syskon(?:en)?|vänner(?:na)?|syster|bror|grannar(?:na)?)$|^(?:grannar(?:na)?|kolleg(?:a|an|or|orna)|fröken|personalen)$/, BEAST = /^(?:hund|valp|katt|häst|ponny|kanin|marsvin|hamster|höns|hönor|fåg(?:el|lar)|anka|ankor|änder|and|duv(?:a|or)|gås|gäss)(?:en|et|ar|arna|n|na|erna)?$/;

  // ── Marks, days and slips ────────────────────────────────────────────────

  /** A name as it is looked for among the words: "Anna-Karin" is two of them. */
  const wordsOf = s => (fold(s).match(/[\p{L}\p{N}]+/gu) || []);

  /**
   * The words, and the marks between them. A full stop ends a sentence, and so
   * do a new line and a smiley. big: written with a capital, though no sentence
   * begins there.
   */
  function tokensOf(text) {
    // "/Jonna, Alvas mamma", at the end, is whoever wrote it.
    const s = bare(text).replace(/(^|[.!?)\n])[ \t]*\/{1,2}[ \t]*\p{Lu}[^\n/]{0,40}$/u, '$1').replace(/\([!?. ]*\)/g, '').replace(/ *[,(] *\d{1,2} ?(?:år|mån(?:ader)?)(?: gammal)? *[,)]/g, '').replace(/[\u2716-\u2718\u274C]/g, ' inte '), loud = !/\p{Ll}/u.test(s), out = [];
    const all = /(:-?[()|/DP]+(?![\p{L}\p{N}])|;-?\)+|[.!?;•·\r\n]+)|(\d{1,2}\/\d{1,2}(?![\p{L}\p{N}/]))|(\d+(?:[.,:-]\d+)*(?::?[ae])?(?![\p{L}\p{N}]))|((?:\p{L}{1,2}\.){1,2}\p{L}{1,2}(?!\p{L})\.?|(?:ca|kl|ev|st|osv|etc|enl|inkl)\.(?=\s*[\p{Ll}\p{N},])|[\p{L}\p{N}]+(?:(?:['’´]|:(?=[nst](?!\p{L})))\p{L}{1,2}(?!\p{L}))?)|([/+&])|([,:=→()[\]]|->)|([-–—]+)/gu;
    for (const m of s.matchAll(all)) {
      const prev = out[out.length - 1], first = !prev || prev.mark === '.', w = m[0].toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
      if (m[1]) out.push({ mark: '.', line: m[0].includes('\n') });
      else if (m[2]) out.push({ w, date: m[2].split('/').map(Number) });
      else if (m[3]) out.push({ w, num: parseInt(m[3], 10), nth: /[ae]$/.test(m[3]) });
      else if (m[4]) out.push({ w, cap: m[0][0] !== m[0][0].toLowerCase(), big: !loud && m[0][0] !== m[0][0].toLowerCase() && !first && !(prev.mark && prev.mark !== ',') });
      else if (m[5]) out.push({ w: 'och' });
      else if (m[6]) out.push({ mark: { '=': ':', '→': ':', '->': ':', '[': '(', ']': ')' }[m[0]] || m[0] });
      // One within a word is none, and one that a line begins with is only a dot before it.
      else if (!first && !(m[7] === '-' && /\S/.test(s[m.index - 1]) && /\S/.test(s[m.index + 1]))) out.push({ mark: '-' });
    }
    return out;
  }

  const WEEK = ['måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag'], MONTH = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
  // How many days back; the second is for what is written in two words, "i går".
  const BACK = new Map([['förrgår', 2], ['iförrgår', 2], ['igår', 1], ['idag', 0], ['ikväll', 0], ['imorse', 0]]), AFTER_I = new Map([['förrgår', 2], ['går', 1], ['dag', 0], ['kväll', 0], ['morse', 0]]);
  const FEAST = new Map([['julafton', [24, 12]], ['juldagen', [25, 12]], ['annandagen', [26, 12]], ['nyårsafton', [31, 12]], ['nyårsdagen', [1, 1]], ['trettondagen', [6, 1]], ['lucia', [13, 12]]]);
  const COUNT = ['', 'en', 'två', 'tre', 'fyra', 'fem', 'sex', 'sju'];
  /** The day that the words from i on speak of: { n words, day }. What is "från i går" was eaten today: then day is null. */
  function dayAt(ts, i) {
    const t = ts[i], w = j => (ts[j] && ts[j].w) || '', prev = ts[i - 1], next = ts[i + 1], is = (n, day) => ({ n, day: w(i - 1) === 'från' ? null : day });
    const month = j => (w(j).length > 2 ? MONTH.findIndex(m => w(j) === m || w(j) === m.slice(0, 3)) + 1 : 0), begins = !prev || prev.mark === '.';
    if (t.date) {
      const [date, m] = t.date;
      // "1/2 avokado" is half of one, but not at the beginning of a line: "1/2 åt vi ...", "1/2: ...".
      const half = date < m && m < 5 && !(w(i - 1) === 'den' || begins && next && (next.mark || VERBS.has(KIND.get(next.w))));
      return date && date < 32 && m && m < 13 && !half ? is(1, { date, month: m }) : null;
    }
    const den = t.w === 'den' ? 1 : 0, d = ts[i + den];
    if (d && d.num && d.num < 32) {
      if (month(i + den + 1)) return is(den + 2, { date: d.num, month: month(i + den + 1) });
      const after = ts[i + 2];
      if (den && (d.nth || !after || after.mark || VERBS.has(KIND.get(after.w)))) return is(2, { date: d.num });
    }
    const ago = t.w === 'för' ? i + 1 : i, many = (ts[ago] && ts[ago].num) || COUNT.indexOf(w(ago)), unit = /^dag(?:ar)?$/.test(w(ago + 1)) ? 1 : /^veck(?:a|or)$/.test(w(ago + 1)) ? 7 : 0;
    if (many > 0 && unit && /^se(?:dan|n)$/.test(w(ago + 2))) return is(ago + 3 - i, { back: many * unit });
    if (t.w === 'i' && AFTER_I.has(w(i + 1))) return is(2, { back: AFTER_I.get(w(i + 1)) });
    if (BACK.has(t.w)) return is(1, { back: BACK.get(t.w) });
    if (FEAST.has(t.w)) { const [date, m] = FEAST.get(t.w); return is(1, { date, month: m }); }
    const j = t.w === 'i' ? i + 1 : i, day = w(j), short = day.length > 2 && day.length < 5 && (j > i || begins || (prev.mark || w(i - 1) === 'på'));
    const at = WEEK.findIndex(d => day === d || day === d + 's' || day === d + 'en' || day.startsWith(d + 'skväll') || (short && d.startsWith(day)));
    return at < 0 ? null : is(j - i + 1, day === WEEK[at] + 's' || w(i - 1) === 'förra' ? { weekday: at, past: true } : { weekday: at });
  }

  // Letters that lie side by side, or that one takes for one another.
  const NEAR = new Set('åo oå äe eä aå åa aä äa oö öo ou uo cs sc ck kc iy yi ij ji eo oe ea ae oa ao dt td pb bp'.split(' '));
  ['qwertyuiopå', 'asdfghjklöä', 'zxcvbnm'].forEach((row, y, rows) => [...row].forEach((a, x) => {
    for (const b of [row[x + 1], (rows[y + 1] || '')[x], (rows[y + 1] || '')[x - 1]]) if (b) { NEAR.add(a + b); NEAR.add(b + a); }
  }));
  /**
   * Is a an attempt to write k? One letter too many or too few beside its like,
   * two that have changed places, or the key next to the right one; and any
   * letter in a long word. "Badat" is no batat, and "tomten" no tomat.
   */
  function slipped(a, k) {
    if (Math.abs(a.length - k.length) > 1) return false;
    let i = 0, p = a.length, q = k.length;
    while (i < a.length && a[i] === k[i]) i++;
    while (p > i && q > i && a[p - 1] === k[q - 1]) { p--; q--; }
    const x = a.slice(i, p), y = k.slice(i, q), long = k.length > 7;
    if (x.length + y.length === 1) { const s = x ? a : k; return long || s[i - 1] === s[i] || s[i + 1] === s[i]; }
    return x.length === 1 && y.length === 1 ? long || NEAR.has(x + y) : x.length === 2 && y.length === 2 && x[0] === y[1] && x[1] === y[0];
  }
  // Words that people do write, and that are only such a slip from a sort or a dish. Where one of them stands for food it is asked about.
  const ORDINARY = new Set(('arten balladen banen banna benan borgare botat brodd broddar broddarna bulgaren båtat bärgaren dalarna dragen driva dussin duvorna fiken foreller gralen gropen gruvorna hagtorn hallen halon kamin kliven kliver kolen krassa krossen kåken kälen köken kölen '
    + 'liken likes limmen loken lumen lumpor löjen manga mangan mantel manteln mantlar modeller mynten målen nylon nylonen nylonet nypan nypen orter pimpa pompa pumla pumorna pumpar pumparna pumpen pumps pålroten pålrötter pålrötterna pären '
    + 'revor roddarna rätan rödbenor salladsskål salladsskålen salladsskålar sadel sadeln sadlar sadlarna senaten spanat spejat spenar tadel tadlar temat tovor nektarn ärgen ärren ätten ätter ätterna örten').split(' '));

  // What is looked up again for every letter that is typed: the dictionaries, how their words sound, and what a strange word was taken for.
  let kept = null;
  function lexicon(own, dishes) {
    const key = JSON.stringify([own.map(o => [o.id, o.name]), dishes === V.DISHES || dishes.map(d => [d.id, d.name, d.words])]);
    if (kept && kept.key === key) return kept;
    const dict = own.length ? dictionary(own) : plain, food = menu(dishes), words = new Set([dict, food].flatMap(map => [...map.keys()].flatMap(k => k.split(' ')))), sound = new Map(), flat = new Map(), keys = [];
    for (const [map, as] of [[dict, 'veg'], [food, 'dish']]) for (const [k, id] of map) if (!k.includes(' ')) { keys.push([k, { k: as, id }]); if (!sound.has(heard(k))) sound.set(heard(k), { k: as, id }); flat.set(k.replace(/[åä]/g, 'a').replace(/ö/g, 'o'), { k: as, id }); }
    return kept = { key, dict, food, words, sound, flat, keys, seen: new Map(), own };
  }
  /** "Tomatsallad", "vildhallon": is a sort the first or the last part of a word? But "cykelbanan" is no banana, and "fruktskålen" has no cabbage. */
  const madeOf = (dict, w) => w.length > 5 && [...dict.keys()].some(k => k.length > 2 && w.length > k.length + 2 && !k.includes(' ') && (w.startsWith(k) || k.length > 3 && w.endsWith(k)));
  /** What a word is that is in no list: a sort or a dish with a slip in it, a note, other food, or a word that nobody knows. */
  function strange(lex, w) {
    if (lex.seen.has(w)) return lex.seen.get(w);
    if (lex.seen.size > 3000) lex.seen.clear();
    let is = null;
    // "Kålpuddingen", where only the "kålpudding" is known.
    const plainly = w.length > 8 && stems(w).slice(1).find(s => lex.dict.has(s));
    if (plainly) is = { k: 'veg', id: lex.dict.get(plainly) };
    else if (w.length > 4 && !ORDINARY.has(w)) {
      is = lex.sound.get(heard(w)) || lex.flat.get(w) || null;
      if (!is) { const near = new Map(); for (const [k, as] of lex.keys) if (slipped(w, k)) near.set(as.id, as); if (near.size === 1) is = [...near.values()][0]; }
    }
    if (!is && PIECE.test(w)) {
      const stem = w.replace(PIECE, '').replace(/el$/, 'l'), ids = stem.length < 3 ? [] : lex.dict.has(stem) ? [lex.dict.get(stem)] : stem.length < 4 ? [] : [...new Set([...lex.dict].filter(([k]) => k.startsWith(stem) && k.length < stem.length + 4 && !k.includes(' ')).map(([, id]) => id))];
      if (ids.length === 1) is = { k: 'veg', id: ids[0] };
    }
    if (!is) {
      const note = noteFor(w), dish = [...lex.food].find(([k]) => k.length > 2 && w.length > k.length + 1 && w.endsWith(k)), food = dish || sortOf(MIXED, w) || sortOf(FOOD, w);
      if (note && !/^(?:annat|blandat)$/.test(note.id)) is = { k: 'note', note };
      else if (!NO_FOOD.test(w) && (madeOf(lex.dict, w) || food && ![...FOOD, ...MIXED].some(f => f.length > 3 && w.startsWith(f)) && partsOf(w, lex.own).length)) is = { k: 'word', made: true };
      else if (dish) is = { k: 'dish', id: dish[1] };
      else is = { k: food ? 'other' : 'word' };
    }
    lex.seen.set(w, is);
    return is;
  }

  // Under which word somebody is remembered: "mig" is who "jag" is.
  const OBJECT = new Map([['mig', 'jag'], ['mej', 'jag'], ['dig', 'du'], ['dej', 'du'], ['honom', 'han'], ['henne', 'hon'], ['dom', 'de'], ['dem', 'de']]);
  const caller = word => OBJECT.get(word) || word;

  // ── A sentence ───────────────────────────────────────────────────────────

  /**
   * What a text says. About whom it may be: family [{ id, name }], and now, the
   * ones that are ticked, who get what nobody is named for. own and dishes are
   * the family's own; calls is what else somebody is called here, { barnen: [ids] };
   * skip is words that have been passed over, and are not asked about again.
   *
   * Gives { list: [{ id, who: [ids] }], dishes: [{ id, who }],
   * unknown: [{ word, like: [ids] }], or with person: true for somebody that
   * nobody in the family is called, self: true for "jag", many: true for
   * "barnen" and among: [ids] for "hon", those it may be; with either: true it
   * may be somebody or something one eats, and with ask, the question, it is a
   * word for several of them ("frukt").
   * called: those of calls that were used, [{ word, who }], notes: [NOTES],
   * days: what is said of the day, [{ back: 1 }] for yesterday, [{ weekday: 0 }]
   * for a Monday, with past: true for the one before today, and
   * [{ date: 23, month: 12 }], without the month when it is not said; named:
   * somebody was named, plain: this is a list or a sentence, and not only the
   * beginning of a word to look for }.
   */
  function read(text, { family = [], now = [], own = [], dishes = V.DISHES, calls = {}, skip = [] } = {}) {
    const lex = lexicon(own, dishes), { dict, food } = lex, people = new Map(), alias = new Map(), passed = new Set(skip.map(whole));
    for (const m of family) { const k = wordsOf(m.name).join(' '); if (k && !people.has(k)) people.set(k, [m.id]); }
    const everybody = family.map(m => m.id), ticked = now.length ? now : everybody;
    for (const [w, ids] of Object.entries(calls)) {
      const who = everybody.filter(id => ids.includes(id));
      if (!who.length || people.has(w)) continue;
      alias.set(w, who); if (!/^(?:he|they|me)$/.test(KIND.get(w))) people.set(w, who);
    }
    const most = Math.max(1, ...[people, dict, food].flatMap(map => [...map.keys()].map(k => k.split(' ').length)));
    const tokens = tokensOf(text), run = (i, n) => { const r = tokens.slice(i, i + n); return r.length === n && r.every(t => t.w) ? r.map(t => t.w).join(' ') : null; };

    // A name that is spelled in another way is the family's, if it sounds as one of theirs and is no word that is known.
    const ears = new Map(), known = w => people.has(w) || lex.words.has(w) || KIND.has(w) || IDLE.has(w) || several.has(w);
    for (const k of people.keys()) if (k.length > 2 && !k.includes(' ')) { const s = heard(k); ears.set(s, ears.has(s) ? null : k); }
    for (const t of tokens) {
      if (t.w === 'm') t.w = 'med';
      if (!t.w || t.w.length < 3 || known(t.w)) continue;
      // "Oskars gurka" is Oscar's.
      const one = ears.get(heard(t.w)), stem = t.w.endsWith('s') && !people.has(t.w.slice(0, -1)) ? ears.get(heard(t.w.slice(0, -1))) : null;
      if (one) t.w = one; else if (stem) t.w = stem + 's';
    }

    // ── 1. What each word is ──

    const kindAt = j => (tokens[j] && tokens[j].w ? KIND.get(tokens[j].w) || '' : ''), isSort = w => dict.has(w) || food.has(w) || several.has(w), isEaten = w => isSort(w) || !!w && (oneOf(FOOD, w) || oneOf(MIXED, w));
    /**
     * Oliver may be a child, and what lies on a pizza; Klara may be a child, and
     * how it is when one is done. It is the child where they do something or get
     * something, and where the name has a capital though the food has none.
     */
    const isChild = (i, n) => {
      const me = run(i, n), sort = isSort(me), at = j => tokens[j] || {}, eats = j => { while (at(j).num || !k(j) && IDLE.has(at(j).w) && !isEaten(at(j).w) && !person(j)) j++; return isEaten(at(j).w); }, k = j => (at(j).num ? 'n' : kindAt(j)), prev = at(i - 1), next = at(i + n), left = k(i - 1), right = k(i + n);
      const person = j => people.has(at(j).w) || NAMES.has(at(j).w) || KIN.has(at(j).w) || KINS.has(at(j).w) || /^(?:we|all|rest|he|me|they)$/.test(k(j)), does = j => VERBS.has(k(j)) || !k(j) && VERBISH.test(at(j).w || '');
      if (at(i).big && !tokens.some((t, j) => t.big && (j < i || j >= i + n) && isSort(t.w))) return true;
      let from = i; while (tokens[from - 1] && tokens[from - 1].mark !== '.') from--;
      const before = tokens.slice(from, Math.max(from, i - 1)), named = before.some((t, j) => person(from + j));
      if (VERBS.has(left)) return !named || left === 'make' || prev.w === 'åt' && !person(i - 2) && before.some(t => isSort(t.w) && !people.has(t.w));
      if (/^(?:to|for|copy|som)$/.test(left) || left === 'by' && prev.w !== 'av') return true;
      if (k(i) === 'own' && (KIN.has(next.w) || KINS.has(next.w)) && !people.has(next.w)) return false;                    // "mina barn"
      // "Alla åt majs utom oliver", but "allt utom oliver".
      if (/^(?:but|not)$/.test(left) && (sort ? !before.some(t => /^(?:get|will|every|all)$/.test(KIND.get(t.w)) && !/^alla/.test(t.w) || food.has(t.w)) : !isEaten(next.w))) return true;
      if (left === 'with' && !sort && !next.w) return true;
      if (does(i + n) || /^(?:also|only|not|none|same|meal|som|every)$/.test(right) || next.mark === ':' || right === 'n' && named) return true;
      // Where a line, or what was had at one meal, begins: "oliver nuggets", "frukost: mina banan", "oliver hemma".
      const begins = i === from || !sort && prev.mark || prev.mark === ':' && !isEaten(at(i - 2).w) || left === 'meal';
      if (begins && (isEaten(next.w) || /^(?:n|in|by|less|left|day)$/.test(right) || next.mark === '-' || next.mark === ',' && k(i + n + 1) === 'som' || IDLE.has(next.w) && !right)) return true;
      if ((/^(?:and|men|so)$/.test(left) || prev.mark && prev.mark !== ':' || !sort && isEaten(prev.w)) && eats(i + n) || !sort && isEaten(prev.w) && !next.w || left === 'and' && person(i - 2)) return true;
      // Alone on a line, over what she had.
      if (i === from && next.mark === '.' && (!sort || at(i).cap && tokens.some(t => isSort(t.w) && !t.cap))) return true;
      // "Mango: mina love mamma".
      let j = i; while (person(j - 1) || at(j - 1).mark === ',' || k(j - 1) === 'and') j--;
      if (/^[:(]$/.test(at(j - 1).mark) && isSort(at(j - 2).w)) return true;
      for (j = i + n; j < tokens.length; j++) {
        if (at(j).mark === ':' || does(j)) return true;
        // Named again before anything is done: then this one was on the pizza.
        if (run(j, n) === me) return false;
        // "Mina o love äpple", "hans o klara varsin morot".
        if ((isEaten(at(j).w) && !person(j) || k(j) === 'n') && person(j - 1) && k(j - 2) === 'and') return true;
        if (at(j).mark !== ',' && k(j) !== 'and' && !person(j)) return false;
      }
      return false;
    };
    /** The longest name that begins here. */
    const nameAt = i => {
      for (let n = most; n >= 1; n--) {
        const k = run(i, n);
        if (k === null) continue;
        const ids = people.get(k), id = dict.has(k) || n < 2 ? dict.get(k) : dict.get(k.replace(/e?n$/, '')), also = id !== undefined || food.has(k) || KIND.has(k) || IDLE.has(k);
        if (ids && (!also || isChild(i, n))) return { k: 'name', n, w: k, ids, call: alias.has(k) };
        if (id !== undefined) return { k: 'veg', n, id, noun: tokens[i + n - 1].w };
        if (food.has(k)) return { k: 'dish', n, id: food.get(k) };
      }
      return null;
    };
    const items = [];
    const itemAt = i => {
      const t = tokens[i], w = t.w, it = { n: 1, w, big: t.big, noun: w };
      if (t.mark) return { k: t.mark, n: 1, line: t.line };
      const day = !people.has(w) && !people.has(w.replace(/s$/, '')) && dayAt(tokens, i);          // Tor may be a child, and Maj too
      if (day) return { ...it, k: 'day', ...day };
      const first = firstNote(w);
      if (first) return { ...it, k: 'note', note: first };
      const named = n => { const k = run(i, n); return KIND.has(k) ? { ...it, k: KIND.get(k), n, w: k } : null; };
      for (let n = 4; n > 1; n--) if (named(n)) return named(n);
      // "Farmor Lena", "Elsas kompis Tuva": one person.
      const kin = w => KIN.has(w) || KINS.has(w) || STRANGER.test(w), after = tokens[i + 1] && tokens[i + 1].w;
      if (after && KIN.has(w) && (people.has(after) !== people.has(w) || !people.has(w)) && (people.has(after) && !KIN.has(after) || NAMES.has(after))) return people.has(after) ? { ...it, k: 'name', n: 2, w: after, ids: people.get(after) } : people.has(w) ? { ...it, k: 'name', n: 2, ids: people.get(w) } : { ...it, k: 'odd', n: 2, w: after };
      // "Två av barnen": it is not said which.
      if ((t.num || kindAt(i) === 'n') && after === 'av' && tokens[i + 2] && (/^(?:oss|dem|dom)$/.test(run(i + 2, 1)) || alias.has(run(i + 2, 1)) || KINS.has(run(i + 2, 1)))) return people.has(run(i, 3)) ? { ...it, k: 'name', n: 3, w: run(i, 3), ids: people.get(run(i, 3)), call: true } : { ...it, k: 'odd', n: 3, w: run(i, 3), many: true, some: true };
      const hit = nameAt(i), next = run(i, 2) && tokens[i + 1].w, joined = next && w + next, a = dict.get(w), id = dict.get(joined);
      // "Vatten melon", "röd kål": the phone writes in two words what is one. But a white onion is no garlic, and is asked about.
      if (next && w.length > 1 && !(hit && hit.ids) && !(hit && hit.n > 1) && joined !== 'vitlök') {
        if (id !== undefined && (a === undefined || a === id || !dict.has(next))) return { ...it, k: 'veg', n: 2, id };
        if (food.has(joined) && !hit) return { ...it, k: 'dish', n: 2, id: food.get(joined) };
      }
      if (hit) return { ...it, ...hit };
      if (COLOUR.test(w)) {
        const was = items.slice().reverse().find(x => x.k === 'veg'), id = was && [w, w + 'a', w.replace(/a$/, '')].map(c => dict.get(c + ' ' + was.noun)).find(x => x !== undefined);
        if (id !== undefined) return { ...it, k: 'veg', id, noun: was.noun };
        if ((items[items.length - 1] || {}).k === 'n') return { ...it, k: 'n' };                 // "ett grönt äpple och Elsa ett rött"
      }
      if (named(1)) return named(1);
      if (several.has(w)) return { ...it, k: 'several', some: several.get(w) };
      // "Elsas gurka", "mormors soppa", "Alvas mamma".
      const stem = w.endsWith('s') ? w.slice(0, -1) : '';
      if (stem && next && !IDLE.has(w) && (kin(next) || KIN.has(next))) return people.has(stem) && people.has(next) ? { ...it, k: 'name', n: 2, w: next, ids: people.get(next) } : { ...it, k: 'odd', n: NAMES.has(run(i + 2, 1)) ? 3 : 2, w: NAMES.has(run(i + 2, 1)) ? run(i + 2, 1) : people.has(stem) || kin(stem) ? next : run(i, 2), many: KINS.has(next) };
      for (let n = most; n; n--) { const of = (run(i, n) || '').replace(/s$/, ''); if (of !== run(i, n) && people.has(of)) return { ...it, k: 'gen', n, ids: people.get(of) }; }
      if (kin(stem) || NAMES.has(stem)) return { ...it, k: 'gen' };
      if (kin(w) || w === 'man' && kindAt(i - 1) === 'own') return { ...it, k: 'odd', many: KINS.has(w) || !KIN.has(w) && /(?:ar|er|na|barn|barnen)$/.test(w) };
      if (NAMES.has(w)) return { ...it, k: 'odd', name: true };
      if (BEAST.test(w)) return { ...it, k: 'odd', quiet: true };
      if (w.length < 2 && !/\d/.test(w) || /^x\d+$/.test(w)) return { ...it, k: 'idle' };
      if (/^\p{N}/u.test(w)) return { ...it, k: /^0+$/.test(w) ? 'none' : 'n' };
      if (oneOf(MIXED, w) || oneOf(FOOD, w) || w.startsWith('grönsaks')) return { ...it, k: 'other' };
      if (IDLE.has(w) || (LEAD.test(w) && IDLE.has(w.replace(LEAD, '')))) return { ...it, k: 'idle' };
      return { ...it, ...strange(lex, w) };
    };
    for (let i = 0; i < tokens.length;) { const it = itemAt(i); if (passed.has(it.w)) it.quiet = true; items.push(it); i += it.n; }
    items.forEach((t, i) => {
      const prev = items[i - 1] || {}, next = items[i + 1] || {}, after = items[i + 2] || {}, back = items.slice(0, i).reverse();
      if (t.w === 'sig' && (/^(?:to|for)$/.test(prev.k) || prev.w === 'åt' && back.some(x => x.k === 'make'))) t.k = 'self';          // "gjorde sallad till sig själv"
      // "Alma cyklade till mormor": a verb, by its end, where one belongs.
      if (t.k === 'word' && VERBISH.test(t.w) && (/^(?:name|odd|we|he|me|they|it|som|also|so)$/.test(prev.k) || /^(?:name|odd|we|he|me|they)$/.test(next.k) || /^(?:and|men)$/.test(prev.k) && !isSort(next.w))) t.k = 'act';
      if (t.k === 'and' && /med$/.test(t.w) && !/^(?:name|we|all|rest|he|they|me)$/.test(next.k)) t.k = 'with';      // "ihop med farfar"
      // "Nils åt samma som vanligt", "samma som igår": what that was is not told here, and it is not yesterday that is told of.
      if (t.k === 'copy' && /^(?:samma|likadan)/.test(t.w) && !/^(?:name|odd|we|all|rest|he|me|they)$/.test(next.k)) { t.k = next.k === 'day' || /^(?:vanlig|alltid|förr|sist|senast)/.test(next.w || '') ? 'other' : 'same'; if (next.k === 'day') { next.k = 'idle'; next.day = null; } }
      // "Chiligryta, för starkt för Eva".
      if (t.k === 'for' && after.k === 'for' && /^(?:stark|het|salt|besk|bitter|sur|söt|krydd|konstig|äcklig|mycket|svår|hård|seg)/.test(next.w || '')) { t.k = 'strong'; next.k = 'idle'; }
      if (t.k === 'they' && /^(?:var|är)$/.test(next.w) && back.slice(0, 2).some(x => /^tyck/.test(x.w))) t.k = 'it';                 // "tyckte de var starka"
      // "... tror jag", "... sa hon".
      if (/^(?:tror|trodde|tyck(?:te|er)|sa|sade|säger|minns)$/.test(t.w) && /^(?:name|odd|he|me)$/.test(next.k) && (!after.k || /^[.,)]$/.test(after.k)) && !/^(?:[.,]|he|me|and|som)$/.test(prev.k || '.') && !(/^(?:name|odd)$/.test(prev.k) && next.k !== 'me')) t.k = next.k = 'idle';
      // Oliver, whom nobody here is called: "Oliver åt gurka".
      if (t.w === 'oliver' && t.k === 'veg' && /^(?:eat|get|no|like|will)$/.test(next.k) && !/^(?:name|odd|we|all|he|me|they)$/.test(after.k)) t.k = 'odd';
      if (t.w === 'var' && /^(?:n|veg|dish|several|note|other|word)$/.test(prev.k) && (!next.k || /^(?:[.,)]|and|men|so)$/.test(next.k))) t.k = 'idle';   // "tre plommon var"
      // "Rostade kikärter", "hackad", "stekt": what was done, and how the food is, look the same.
      if (t.k === 'make' && /(?:ade|[aeo]t|kt|vit)$/.test(t.w) && LOOKS.test(t.w)) {
        const doer = /^(?:name|odd|we|all|he|me|som|rest|both|they)$/, aux = back.find(x => x.k !== 'idle' && !doer.test(x.k));
        const did = t.w.endsWith('ade') ? doer.test(prev.k) || doer.test(next.k) || !prev.k || prev.k === '.' || prev.k === 'and' && VERBS.has((items[i - 2] || {}).k) : aux && (COOKED.test(t.w) ? aux.w === 'har' : /^ha(?:r|de)?$/.test(aux.w)) || prev.k === 'som' || (items[i - 2] || {}).k === 'som';
        if (!did) t.k = 'idle';
      }
    });

    // ── 2. Who ──

    const isFood = t => !!t && /^(?:veg|dish|several|note|other)$/.test(t.k), rows = [], unknown = [], notes = [], days = [], called = [], seen = [];
    /*
      A clause: s who, v the kind of verb, f what there was to eat (those since
      the last comma from `part` on), to whom it was given, neg the word that
      says that it was not, and what else is said of it.
    */
    const fresh = more => ({ s: null, v: '', f: [], part: 0, to: null, neg: '', ...more });
    let c = fresh(), sentence = 0;
    let cur = null, subj = null, topic = null, last = [], meal = 0, label = '', used = new Set(), rested = -1, groups = new Set(), begun = false, head = null, held = null, self = [], bound = new Set(), plate = false, creamed = false, odd = null, nay = null, verb0 = '';
    const sex = { han: [...(alias.get('han') || [])], hon: [...(alias.get('hon') || [])] };

    const size = w => w.ids.length + w.odd.length, who = (ids, more) => ({ ids, odd: [], call: [], ...more }), all = () => who(everybody, { all: true });
    const both = (a, b) => ({ ids: everybody.filter(id => a.ids.includes(id) || b.ids.includes(id)), odd: [...a.odd, ...b.odd], call: [...a.call, ...b.call], all: a.all || b.all, me: a.me || b.me });
    const isWho = t => !!t && /^(?:name|odd|we|all|both|rest|he|they|me|self)$/.test(t.k), isVerb = t => !!t && VERBS.has(t.k);
    /** What stands at k, or beyond the little words there. */
    const beyond = (k, by = 1) => { while (items[k] && /^(?:idle|n|own)$/.test(items[k].k)) k += by; return items[k] || {}; };
    /** The little word before i, "till", "hos" or "utom", also when "sin" stands between; and before somebody unknown more than that: "med en ny kompis". */
    const prepAt = i => {
      const far = (items[i] || {}).k === 'odd';
      let j = i - 1; while (items[j] && (items[j].k === 'own' || far && /^(?:idle|n|word)$/.test(items[j].k))) j--;
      return items[j] && /^(?:to|for|with|by|in|than|but|not|hi|copy|instead)$/.test(items[j].k) ? items[j].k : '';
    };
    /**
     * Whom "hon" or "de" may speak of: those that were named last, in this
     * sentence or before it, without some that it cannot be. Who only was there
     * is one of them too, but not a stranger that was.
     */
    const named = not => {
      const some = seen.filter(s => !s.w.all).map(s => ({ ...s.w, at: s.at, aside: s.aside, ids: s.w.ids.filter(id => !not.includes(id)), odd: s.w.odd.filter(o => !o.pro) })).filter(size);
      const main = some.filter(w => !w.aside), at = Math.max(...(main.length ? main : some).map(w => w.at));
      return some.filter(w => w.at === at).map(w => (w.aside && main.length ? { ...w, odd: [] } : w));
    };
    /** "Hon": the one who has been named. If it may be two of them, that has to be said. */
    const heIs = (t, giver) => {
      const w = caller(t.w), told = alias.get(w), never = [...self, ...giver], near = named(never), may = near.reduce(both, who([]));
      may.odd = may.odd.filter(o => !o.many);                                 // "hon" is not "barnen"
      // "Jag" is not "hon", whoever was "hon" is not "han", and nobody's mother is; but two who both ate have to be asked about.
      never.push(...(sex[{ han: 'hon', hon: 'han' }[w]] || []));
      if (size(near.filter(w => /^(?:eat|get|like|)$/.test(w.did)).reduce(both, who([]))) < 2) never.push(...family.filter(m => (w === 'hon' ? MAN : w === 'han' ? WOMAN : /^$/).test(fold(m.name))).map(m => m.id));
      const but = { ...may, ids: may.ids.filter(id => !never.includes(id)) };
      if (told && (size(may) !== 1 || !size(but)) && (!but.ids.length || told.every(id => but.ids.includes(id)))) return who(told, { call: [w] });
      const one = size(but) ? but : named(never).reduce(both, who([]));
      if (self.length && self.length === everybody.length) return who([]);
      if (size(one) === 1) { if (one.ids.length && sex[w]) sex[w].push(...one.ids); return one; }
      if (!size(may) && ticked.length === 1) return who(ticked);
      return who([], { odd: [{ ...t, pro: true, among: one.ids.length ? one.ids : everybody.filter(id => !never.includes(id)) }] });
    };
    /** "De": the last ones who were several, or else those who were named one by one. */
    const theyAre = (t, giver) => {
      const lots = list => list.reverse().find(({ w }) => !w.all && (size(w) > 1 || w.odd.some(o => o.many)) && !w.ids.some(id => giver.includes(id))), many = lots(seen.filter(s => !s.aside)) || lots(seen.slice()), each = named(giver), one = each.reduce(both, who([]));
      if (many && !(many.aside && !many.w.ids.length && one.ids.length)) return many.w;
      if (many || each.length > 1) return one;                                // "Eva hade kompisar hemma och de åt": nobody asks about them
      if (!seen.length && now.length > 1) return who(now);
      return alias.has('de') ? who(alias.get('de'), { call: ['de'] }) : who([], { odd: [{ ...t, pro: true, many: true }] });
    };
    /** "Jag" is the only one that is ticked, unless that one is spoken of by name; or whoever it was said to be. */
    const meIs = t => {
      const w = caller(t.w);
      const one = family.length < 2 ? everybody : now.length === 1 && !items.some(x => x.k === 'name' && !x.call && x.ids.includes(now[0])) ? now : null;
      self = one || alias.get(w) || [];
      return { ...(one ? who(one) : self.length ? who(self, { call: [w] }) : who([], { odd: [{ ...t, pro: true, self: true }] })), me: true };
    };
    /** "Vi", after "Elsa och jag" or "vi andra", at the same meal: they, and else all. */
    const weAre = () => { const { w, at, meal: when } = seen[seen.length - 1] || {}; return w && w.me && size(w) > 1 && when === meal && at >= sentence - (w.rest ? 0 : 1) ? who(w.ids, { odd: w.odd }) : null; };
    /** "Båda": the two who were named last. */
    const twoAre = t => {
      let two = who([]);
      for (let j = seen.length - 1; j >= 0 && two.ids.length + two.odd.length < 2; j--) if (!seen[j].w.all && !seen[j].w.odd.some(o => o.pro)) two = both(two, seen[j].w);
      return two.ids.length + two.odd.length === 2 ? two : ticked.length === 2 ? who(ticked) : who([], { odd: [{ ...t, pro: true, many: true }] });
    };
    /** "Alla" speaks of the food in "Nils åt alla sina ärtor" and "åt upp allihop", and else of everybody. */
    const ofPeople = i => {
      const next = items[i + 1] || {}, prev = items[i - 1] || {};
      if (/^(?:to|for|by|but|than)$/.test(prepAt(i)) || isVerb(next) || next.k === 'but' || !c.v) return true;
      if (/^(?:own|they|it)$/.test(next.k)) return false;
      if (/^(?:[.,(:]|men|so)$/.test(prev.k) || prev.k === 'and' && !isFood(next)) return true;
      return c.s ? c.v === 'make' && isVerb(prev) : !!c.lead;
    };
    /**
     * What a word that nobody here knows may be, by where it stands. 'who' is
     * somebody: "Johan åt broccoli", "Johan och Elsa åt", "I går åt Johan tomat",
     * "Johan: tomat". 'either' may be that or something one eats: "Elsa åt tomat
     * och okra och Nils åt majs".
     */
    const role = i => {
      const t = items[i], prev = items[i - 1] || {}, next = items[i + 1] || {}, prep = prepAt(i);
      if (!t.big && (prev.k === 'be' || prev.k === 'it' && (items[i - 2] || {}).k === 'be')) return '';      // "var prinsessa och åt gurka", "blev det bråk och Nils åt"
      if (/^(?:eat|get|make|like)$/.test(prev.k)) return !c.s && c.lead && !SILENT.test(t.w) && next.k && !/^[.,)]$/.test(next.k) ? 'who' : '';
      // "Broccoli till fiskgrytan" is no name. A name has a capital when the phone has written it, and is nearly right when somebody has.
      if (prep === 'to' && TRAVEL.test((items[i - 2] || {}).w)) return '';
      if (prep === 'to' || prep === 'for') return t.big || [...people.keys()].some(k => k.length > 3 && apart(k, t.w, 1) <= 1) ? 'who' : '';
      if (prep || isWho(prev) || /(?:ade|dde|tte|[lnr]de|ligen|igt)$/.test(t.w)) return '';                                     // "Elsa sprang och Nils åt"
      if (next.k === ':') return c.v || THING.test(t.w) || !/^(?:[.,]|and)$/.test(prev.k || '.') ? '' : 'who';
      if (t.big && begun && /^(?:,|and)$/.test(prev.k) && isFood(next) && !next.big) return 'either';      // "Elsa åt gurka och Johan tomat"
      if (/^(?:n|own|some|word|with|gen)$/.test(prev.k) || prev.k === 'idle' && !isVerb(next)) return '';                // "hela dagen och Nils åt"
      let end = '', listed = false;
      for (let j = i + 1; j < items.length; j++) {
        const x = items[j];
        if (isVerb(x)) {
          if (isWho(items[j + 1])) return '';
          if (/^(?:do|be)$/.test(x.k) && !items.slice(j).some((y, n, a) => y.k === 'and' && a[n + 1] && /^(?:eat|get)$/.test(a[n + 1].k))) return '';
          return j === i + 1 || !(begun || listed) ? 'who' : 'either';
        }
        if (x.k === ',' && !begun) { listed = true; end = ','; }
        else if (x.k === 'and') end = 'och';
        else if (end && isWho(x) && !x.name) end = '';
        else return '';
      }
      return '';
    };
    /** Who is named at i, one name: { ids, odd: strangers, call: the words of calls, end }. */
    const oneAt = i => {
      const t = items[i], next = items[i + 1] || {}, is = (w, n = 1) => (w ? { ...w, end: i + n } : null), prep = prepAt(i);
      if (!t) return null;
      // Nobody gives something to themselves: "Elsa var hungrig. Pappa gav henne en banan".
      const giver = /^(?:honom|henne|dem|dom)$/.test(t.w) && !isVerb(next) ? (c.s || c.v && subj || {}).ids || [] : [];
      // "Alla barnen", "vi vuxna", "båda barnen" are those and no others.
      if (/^(?:all|we|both|they|rest)$/.test(t.k) && (next.k === 'odd' || next.k === 'name' && next.call)) return oneAt(i + 1);
      // "Elsa: Mamma, jag har ätit två morötter!", "Elsa sa mamma jag åt gurka".
      const me = next.k === ',' ? 2 : 1;
      if (/^(?:name|odd)$/.test(t.k) && (items[i + me] || {}).k === 'me' && c.s && ((items[i - 1] || {}).k === ':' || /^(?:sa|säger|ropa|skrek)/.test(c.word))) return is(c.s, me + 1);
      switch (t.k) {
        case 'name': return is(who(t.ids, { call: t.call ? [t.w] : [], one: t.ids.length === 1 }));
        case 'odd': return is(who([], { odd: [t.name && role(i) === 'either' ? { ...t, either: true } : t] }));
        case 'own': return next.k === 'odd' ? oneAt(i + 1) : /^mi/.test(t.w) && next.k === 'meal' && (items[i + 2] || {}).k === ':' ? is(meIs({ ...t, w: 'jag' }), 2) : null;
        case 'word': { const r = role(i); return r && !(t.quiet && r === 'either') ? is(who([], { odd: [{ ...t, either: r === 'either' }] })) : null; }
        case 'we': return is(/^(?:vi|oss)$/.test(t.w) && weAre() || all(), next.k === 'both' ? 2 : 1);
        case 'all': return ofPeople(i) ? is(all()) : null;
        case 'self': return is(c.s || subj);
        case 'he': return is(heIs(t, giver));
        case 'me': return is((items[i - 1] || {}).k === ':' && c.s || meIs(t));                 // 'Maja: "jag vill ha majs"'
        // "Elsa åt gurka och resten åt majs", but "resten åt Nils" and "resten fick vara" speak of the food.
        case 'left': { const x = items[i + 2]; return (isFood(next) ? c.s && c.f.length && (items[i - 1] || {}).k === ',' : /^(?:eat|get|like|will|no)$/.test(next.k)) && !isWho(x) && !(x && /^(?:be|do)$/.test(x.k)) && (!c.v || /^(?:and|,|men|so)$/.test((items[i - 1] || {}).k)) ? is(who(everybody.filter(id => !used.has(id)), { rest: true })) : null; }
        case 'rest': {
          const but = next.k === 'than' && whoAt(i + 2, true);
          if (but) return { ...who(everybody.filter(id => !but.ids.includes(id))), ex: but, end: but.end };
          // "Vi andra åt majs medan Nils sov."
          if (!used.size) for (let j = i; items[j] && items[j].k !== '.'; j++) if (items[j].k === 'name') items[j].ids.forEach(id => used.add(id));
          return c.s && c.v && !isVerb(next) && !prep && !/^(?:and|,|men|so|when)$/.test((items[i - 1] || {}).k) ? null : is(who(everybody.filter(id => !used.has(id)), { rest: true, me: /vi/.test(t.w) }));
        }
        // "I går åt båda morötter", but "till lunch åt båda morötterna slut".
        case 'both': return isVerb(next) || prep && prep !== 'in' || c.v && !c.s && !(isFood(next) && /(?:na|en)$/.test(next.w) && !dict.has(next.w.slice(0, -1))) ? is(twoAre(t)) : null;
        case 'they': return isVerb(next) && !(/^(?:eat|get|will|like|no)$/.test(next.k) && isWho(items[i + 2])) || /^(?:to|for|by|with)$/.test(prep) || c.v && !c.s && c.lead && !isVerb(next) || /^(?:also|only|not)$/.test(next.k) && isVerb(items[i + 2]) || /^(?:gav|ger|gett|bjöd|mata)/.test((items[i - 1] || {}).w) && isFood(items[i + 1 + /^(?:n|idle|also)$/.test(next.k)]) ? is(theyAre(t, giver)) : null;
        default: return null;
      }
    };
    /** Is what stands at j had by whoever is named before it? Not in "tomat till Elsa": then by whoever comes after. */
    const theirs = j => {
      for (; items[j] && !/^[.,:(]$/.test(items[j].k); j++) {
        if (/^(?:so|men|when)$/.test(items[j].k)) return true;
        if (items[j].k === 'to' || isVerb(items[j])) return !isWho(items[j + 1]);
        if (isWho(items[j])) return true;
      }
      return true;
    };
    /**
     * "Rödlök till Mamma och Pappa, Elsa åt morot": does somebody new begin
     * here? One name, after a comma several, and right after them a verb or
     * something that they had.
     */
    const begins = (j, listed, foods) => {
      for (;;) {
        const one = oneAt(j), t = one && items[one.end];
        if (!t) return false;
        if (one.all || one.rest) return true;
        if (isVerb(t)) return t.k !== 'be' || (items[one.end + 1] || {}).k !== 'it';               // "till mamma och pappa blev det majs"
        if (/^(?:also|only|not|none)$/.test(t.k) || t.k === ':' && listed || (items[one.end + 1] || {}).k === ':') return true;
        if (isFood(t) || t.k === 'n' || t.k === 'word' && !SILENT.test(t.w)) return foods && theirs(one.end);
        if (!listed || t.k !== ',' && t.k !== 'and') return false;
        j = one.end + 1;
      }
    };
    /** Everybody who is named from i on, without those after an "utom". */
    function whoAt(i, after, foods) {
      const w = listAt(i, after, foods), k = n => (items[n] || {}).k;
      if (!w || !(w.all || w.rest || w.ids.length > 1)) return w;
      const j = k(w.end) === 'but' ? w.end + 1 : /^(?:men|,)$/.test(k(w.end)) && k(w.end + 1) === 'not' ? w.end + 2 : 0, ex = j && whoAt(j, after);
      return ex ? { ...w, ids: w.ids.filter(id => !ex.ids.includes(id)), all: false, ex, end: ex.end } : w;
    }
    /** ... one after the other. After a verb or a "till" (after) the list ends where somebody new begins. */
    function listAt(i, after, foods) {
      let w = null, ands = [];
      for (let at = i; ;) {
        const one = oneAt(at);
        if (!one) return w;
        w = w ? { ...both(w, one), end: one.end } : one; at = one.end; ands.push(w);
        // "Nils, han åt tomat".
        if (!after && !prepAt(i) && w.ids.length + w.odd.length === 1) { const he = (items[at] || {}).k === ',' ? at + 1 : at; if ((items[he] || {}).k === 'he' && isVerb(items[he + 1])) return { ...w, end: he + 1 }; }
        // "Elsa (snart 8 år)".
        if ((items[at] || {}).k === '(') { const to = items.slice(at, at + 5).findIndex(t => t.k === ')'); if (to > 0 && !items.slice(at, at + to).some(t => isFood(t) || isWho(t))) w.end = at = at + to + 1; }
        let j = at; while (items[j] && j < at + 2 && /^(?:,|and)$/.test(items[j].k)) j++;
        const more = oneAt(j);
        if (!more) return w;
        // "Hos farmor och Elsa och Nils delade ...", "till alla och Elsa fick ...".
        // "För Elsa och Nils och mamma och pappa åt ...": two and two.
        if (after && (w.all || begins(j, items[at].k === ',' || !w.ids.length && more.ids.length > 0, foods))) return ands.length === 3 && w.end === i + 5 && items[at].k === 'and' ? ands[1] : w;
        // "Mamma gav Elsa": two that nothing stands between are only a list where nothing has been done yet.
        if (j === at && after && c.v === 'make' && !c.s) return w;
        at = j;
      }
    }
    const say = (w, aside) => {
      for (const word of w.call) if (!called.some(c => c.word === word)) called.push({ word, who: alias.get(word) });
      if (rested >= 0 && rested < sentence) { used = new Set(); rested = -1; }
      if (w.rest) rested = sentence;
      if (!w.all && !w.rest) w.ids.forEach(id => used.add(id));
      seen.push({ w: w.ex ? { ...w, all: true } : w, at: sentence, meal, aside });
      if (w.ex) { seen.push({ w: w.ex, at: sentence, aside }); doubt(w.ex, [null]); }
    };

    // ── 3. What is said of them ──

    const ask = (t, more) => { if (!t.quiet && !unknown.some(u => u.word === t.w)) unknown.push({ word: t.w, like: [], ...more }); };
    const strangers = odd => { for (const o of odd) ask(o, o.either ? { like: like(o.w, own), person: true, either: true } : { person: true, ...(o.many ? { many: true } : {}), ...(o.self ? { self: true } : {}), ...(o.among ? { among: o.among } : {}) }); };
    const wonder = x => { if (x.k === 'word') ask(x, { like: like(x.w, own), ...x.more }); else if (x.k === 'several') ask(x, { like: x.some.ids.slice(0, 6), ask: x.some.ask }); else if (x.k === 'note' && !notes.includes(x.note)) notes.push(x.note); };
    const take = (ids, which) => { for (const r of rows) if (r.meal === meal && which(r)) ids.forEach(id => r.who.delete(id)); };
    const doubts = [], refused = [], still = (w, x) => (w.all || w.rest ? w.ids.filter(id => !refused.some(r => r.meal === meal && r.ids.includes(id) && alike(r.x, x))) : w.ids);
    const vague = w => !!(w.all || w.loose || w.rest || w.ex), alike = (a, b) => a.k === b.k && a.id === b.id || b.k === 'several' && a.k === 'veg' && b.some.ids.includes(a.id);

    /** "Alla åt gurka men barnen ville inte ha den": who are they? Only asked when somebody has it who may be one of them. */
    const doubt = (w, of) => { const odd = w.odd.filter(o => OURS.test(o.w)); if (odd.length) for (const x of of) doubts.push({ odd, x, meal }); };
    /** What was told last, said of somebody else: "Nils också", "Nils åt två", "den ville hon inte ha". */
    const again = w => {
      // "Jordgubbar med grädde, Nils utan": he had none of the cream.
      if (c.neg === 'less' && creamed) { c.neg = ''; c.also = true; }
      const { v, neg } = c, no = neg || v === 'no' || v === 'plan';
      if (c.what) return;                                                     // "vet inte vad Nils åt på kalaset"
      // "Bo åt skinkan och lämnade resten": of what the others had he had only that.
      if (c.leaves) { take(w.ids, r => r.any && !last.includes(r)); return; }
      // "Alla smakade, Elsa gillade det, Nils inte": he had it all the same. But who would not have it has not tasted it either.
      if (no && !v && verb0 === 'like' || v === 'like' && nay && w.ids.every(id => nay.ids.includes(id))) return;
      if (nay && !no) {
        // "Nils petade bort oliverna men åt resten": what that was has been told.
        if (/^rest/.test(c.left || '') && w.ids.every(id => nay.ids.includes(id))) return;
        // "Elsa skrapade bort kålen och då gjorde Nils likadant": and what she had, he had.
        if ((c.too || c.same) && !c.men && /^(?:|eat|get)$/.test(v)) {
          for (const r of rows) if (r.meal === meal && r.at === nay.at && r.how === 'had' && !r.dead && nay.ids.every(id => r.who.has(id))) w.ids.forEach(id => r.who.add(id));
          take(w.ids, r => nay.xs.some(x => alike(r, x))); return;
        }
      }
      // "Elsa åt majs men inte ärtor, Nils tvärtom"
      if (c.turn) { for (const r of rows) if (r.meal === meal && r.at === rows[rows.length - 1].at) { if (r.no) { r.who = new Set(w.ids); r.dead = r.no = false; } else w.ids.forEach(id => r.who.delete(id)); } strangers(w.odd); return; }
      if (/^(?:do|act|be|plan|dis|treat)$/.test(v) && !(v === 'plan' && REFUSED.test(c.word)) || (v === 'make' && !c.it) || c.some || neg === 'never' || v === 'like' && c.solo) return;
      // "Pappa gav Elsa en kiwi men hon ville inte ha den": only one of them had it.
      const pro = w.odd.find(o => o.among), had = pro ? pro.among.filter(id => last.some(r => r.who.has(id) && !/^(?:made|bare)$/.test(r.how))) : [];
      if (had.length === 1) w = who(had);
      if (no) {
        if (v === 'like' || c.other && neg !== 'less' || v === 'no' && !c.it && !REFUSED.test(c.word)) return;
        // "Olle åt noll" is none of what was told last, and "Olle åt inget" nothing at all. "Bara Nils tackade nej": then the others had it.
        doubt(w, last);
        if (c.solo) for (const r of last) r.who = new Set(ticked.filter(id => !w.ids.includes(id)));
        else take(w.ids, neg === 'none' && !c.few ? r => r.who.size > w.ids.length : r => last.includes(r) || last.some(x => x.k !== 'several' && alike(r, x)));
        nay = { ids: w.ids, xs: last, at: sentence };
        return;
      }
      const plainly = /^(?:eat|get|like)$/.test(v) && !c.other && !c.place && !(c.thing && (v === 'get' || last.every(r => r.how === 'had'))) || w.ex, more = c.also || c.same || c.left || c.n;
      if (!(more || c.it || c.every || plainly) || c.other && !c.also && !(c.it && v !== 'make')) return;
      // "Mormor lagade klimpärta och alla åt": what did they have?
      if (!last.length && odd && v === 'eat' && plainly) { ask(odd, { like: like(odd.w, own) }); return; }
      const here = rows.filter(r => r.meal === meal), now = here.filter(r => r.at === sentence);
      let from = c.as ? here.filter(r => c.as.ids.some(id => r.who.has(id))) : !c.every ? last : c.every !== 'all' ? last : now.length ? now : here;
      // "Elsa åt majs och halva äpplet, resten åt Nils".
      if (c.left && from.some(r => r.half)) from = from.filter(r => r.half);
      // "Elsa skrek efter mer gurka så hon fick": what was only wished for.
      if (from.some(r => !r.dead) || !more && !c.it && !c.every && v !== 'eat' && !/^f[iå]/.test(c.word)) from = from.filter(r => !r.dead);
      if (!c.s && !more && from.some(r => r.how === 'given')) return;           // "Pappa gav Nils majs och var glad"
      if (!from.length) return;
      if (pro && had.length === pro.among.length) return;                       // whoever "hon" is, she had it
      strangers(w.odd);
      // "Pappa gjorde soppa på majrova, Elsa och Nils åt": they, and not everybody.
      // "Nils fick ett äpple men Elsa åt upp det".
      const instead = c.it && !c.also && from.every(r => c.up && /^f[iå]|^ha/.test(r.word) || r.wish) || v !== 'like' && !/^(?:smak|prov|test)/.test(c.word) && from.every(r => r.how !== 'had' && r.how !== 'all') && (!more || c.solo || from.every(r => r.how === 'made')) && (!c.every || c.up || from.every(r => r.by === w.ids.join()));
      for (const r of from) { if (instead || c.solo) { r.who = new Set(still(w, r)); r.how = 'had'; } else still(w, r).forEach(id => r.who.add(id)); r.any = r.any || vague(w); r.dead = false; wonder(r); }
      cur = w;
    };
    /** What somebody only wanted: "men de var slut", "sen ändrade hon sig". */
    const unwish = (some = last) => { for (const r of some) if (r.wish) { r.who = new Set(); r.dead = true; } };
    /** What a clause says, once it is at its end. */
    const tell = () => {
      if (c.later) return;
      const { v, f, to, neg } = c, made = v === 'make' || v === 'treat';
      // "Elsa ville ha pasta och Nils pizza, det blev falafel".
      if ((c.fresh || v === 'be') && !c.s && !to && groups.size > 1 && !head) { cur = topic = null; groups = new Set(); if (v === 'be') subj = null; }
      if (v === 'be' && !c.s && subj && !/^(?:eat|get|will|no|like)$/.test(subj.did)) subj = null;
      const s = c.s || subj, chose = c.pick && !f.length;                     // "Elsa fick välja, det blev paj": for all
      if (c.s) c.s.did = c.eats ? 'eat' : chose ? 'make' : v;
      let w = to || (made && !(s && s.all) ? (v === 'treat' || s && !s.ids.length) && (topic || cur) || who(ticked, { loose: true }) : s || v && v !== 'be' && topic || cur || who(ticked, { loose: true }));
      if (c.but) w = { ...w, ids: w.ids.filter(id => !c.but.ids.includes(id)) };
      if (c.as && f.length) w = both(w, c.as);
      if (to && s && (c.left || c.own && f.some(x => x.half))) w = both(w, s);  // "gav hälften av sin banan till Nils"
      // "Nej förlåt, det var en clementin": they had that and not the other.
      if (c.oops && f.length && last.length) { const was = c.s ? last.find(r => f.some(x => alike(r, x))) : last.pop(); if (was) { if (!c.s) w = { ...w, ids: [...was.who], loose: false }; was.who = new Set(); } }
      // "Nej, det var Nils": he, and not who was said to have had it.
      if (c.oops && !f.length && c.s && !c.also && !c.same && !neg && (c.it || !v || v === 'eat')) { for (const r of last) { r.who = new Set(w.ids); r.dead = false; } strangers(last.length ? w.odd : []); }
      // "Eva drack smoothie, den var på mango": then it is said what was in it.
      if (c.it && v === 'be' && f.length && !/^bl/.test(c.word)) for (const r of last) if (r.k === 'dish') { w = { ...w, ids: [...r.who] }; r.dead = true; }
      // "Nils ville ha pizza och det blev pasta med gurka", "Elsa ville ha en banan men fick ett äpple".
      if (c.it && v === 'be' && f.length) unwish(rows.filter(r => r.at === sentence)); else if (c.men && /^f[iå]/.test(c.word) && f.some(x => !x.neg)) unwish();
      if (c.same && !c.as && f.length && c.s) again(w);                        // "Nils samma + ärtor"
      // "Elsa beställde pizza med lök och Nils en med svamp", "... och Nils tog en vårrulle": each their own.
      if (c.s && !c.s.all && (f.length || c.other) && /^(?:|eat|get)$/.test(v) && !neg && !c.only) for (const r of rows) if (r.meal === meal && r.at === sentence && r.how === 'made' && r.by && /^beställ/.test(r.word)) r.who = new Set(r.by.split(','));
      if (f.length) {
        const how = to ? 'given' : made || w.loose && v === 'be' && !/^bl/.test(c.word) ? 'made' : w.loose ? 'bare' : w.all ? 'all' : 'had', told = [];
        if (/^(?:bare|made)$/.test(how) || how === 'all' && /^ha/.test(c.word)) w = { ...w, ids: w.ids.filter(id => !bound.has(id)) };
        for (const x of f) {
          const not = x.neg || v === 'no' || x.front && neg || c.nobody, nothing = /^(?:do|plan|dis)$/.test(v) && !x.front && !x.neg || x.neg === 'never';
          const row = { ...x, word: c.word, who: new Set(not || nothing ? [] : still(w, x)), how, by: made && s ? s.ids.join() : '', may: v === 'plan' ? w.ids : null, meal, at: sentence, wish: c.wish, any: vague(w), no: !!not, dead: not || nothing };
          if (not && !nothing) {
            // "Det var bara Nils som inte ville ha gurka": then the others had it.
            if (c.solo && !rows.some(r => alike(r, x))) { row.who = new Set(ticked.filter(id => !w.ids.includes(id))); row.dead = false; } else { take(w.ids, r => alike(r, x)); doubt(w, [x]); if (!w.all && !w.loose && !w.rest) refused.push({ x: { ...x }, ids: w.ids, meal }); }
          }
          if (!not && !nothing) {
            if (c.solo) for (const r of rows) if (r.meal === meal && alike(r, x) && r.how !== 'had') r.who = new Set();
            if (to && s && (c.own || x.front)) take(s.ids, r => alike(r, x));
            // "Nils fick lax med lök, men löken åt pappa".
            if ((to || x.front && (v === 'eat' || c.eats)) && !c.also && !c.left && !c.n && !c.own && stems(x.w).slice(1).some(s => dict.has(s))) take(everybody, r => alike(r, x));
            strangers(w.odd);
            wonder(x);
          }
          told.push(row);
        }
        rows.push(...told); last = told; nay = told.every(r => r.no) ? { ids: w.ids, xs: told, at: sentence } : null;
      } else if ((c.s || v || c.also || c.few) && !to && !w.loose) again(w);
      if ((f.some(x => !x.neg) || (c.other || c.n) && c.s) && v !== 'do') groups.add(w.loose || w.all ? 'all' : w.ids.join());
      // "Nils åt bara gurka": what all of them had at this meal, he had not.
      if ((c.only || c.ist) && (f.some(x => !x.neg) || c.other) && !w.all && !w.loose && !c.after) { if (!c.fresh) take(w.ids, r => (!last.includes(r) || !f.length) && (r.who.size > w.ids.length || r.how === 'made' || !r.word) && (r.at === sentence || !/^(?:had|given)$/.test(r.how) || r.at === sentence - 1 && c.other === 'def' || rows.some(q => q.at === r.at && f.some(x => alike(q, x))))); if (c.only) w.ids.forEach(id => bound.add(id)); }
      if (plate && f.length && !w.loose) take(w.ids, r => r.k === 'dish' && !last.includes(r));
      if (!f.length && c.other && c.s && !c.it) last = [];
      if (to) cur = made || v === 'be' ? to : null;
      else if (c.s && !chose && (/^(?:eat|get|like|will|no|)$/.test(v) || v === 'act' && f.length)) cur = c.s;
      if (c.s && !made && !chose) topic = c.s;
      if (f.length) odd = null;
      if (f.length || c.other) creamed = !!c.cream;
      if (v) verb0 = v;
    };
    const flush = more => { tell(); c = fresh(more); };
    const said = () => c.f.length || c.v || c.it || c.n || c.also || c.same || c.every || c.left || c.other || c.neg || c.only;

    const subject = (w, i) => {
      const prev = items[i - 1] || {}, next = items[w.end];
      held = null;
      // "gurka elsa, tomat nils", "10 jordgubbar elsa 5 jordgubbar nils"
      let end = w.end; while (items[end] && !/^[.:(]$/.test(items[end].k) && !isVerb(items[end])) end++;
      if (c.f.length && !c.s && !c.v && !c.to && (isFood(prev) || prev.k === 'word') && (!next || /^[.,)]$|^(?:and|men|but)$/.test(next.k) || !isVerb(items[end]) && isWho(items[end - 1]))) { give(w); return; }
      // "Vi hade gäster", "Elsa träffade Nils": somebody was there.
      if (c.v && c.s && c.v !== 'make' && c.v !== 'treat' && isVerb(prev) && !isVerb(next)) {
        say(w, true);
        if (c.v === 'act' && (next || {}).k === 'with') c.to = w;               // "tröstade Nils med en kiwi"
        return;
      }
      // "Elsa fick äta upp Nils gurka"
      if (/^(?:eat|get|no|will)$/.test(c.v) && c.s && !c.f.length && prev.k !== 'and' && prev.k !== ',' && /s$/.test(items[w.end - 1].w) && next && (isFood(next) || /^(?:idle|word|own|n)$/.test(next.k))) return;
      say(w);
      // "5 jordgubbar Elsa, 3 Nils"
      if (prev.k === 'n' && last.length && !said() && !c.s && !c.to && (!next || /^[.,)]$|^(?:and|men)$/.test(next.k))) { for (const r of last) w.ids.forEach(id => r.who.add(id)); strangers(w.odd); c = fresh(); return; }
      // "Bjöd grannen på fika": nobody says who did.
      if (/^(?:make|treat)$/.test(c.v) && !c.s && !c.lead && isVerb(prev) && !c.f.length) { c.to = w; return; }
      // "Mamma gav Nils en banan"
      if (/^(?:make|treat)$/.test(c.v) && c.s && !c.f.length && !c.to) { let j = i - 1; while (items[j] && /^(?:idle|also|sig|so)$/.test(items[j].k)) j--; if (isVerb(items[j])) { c.to = w; return; } }
      if (!(c.v && !c.s && (!c.f.length || c.front) && !/^(?:and|,)$/.test(prev.k)) && (said() || c.to) && (c.s || c.v || c.f.length || !c.also)) flush();
      c.s = subj = w; c.nobody = c.nobody || false;
      if (prev.k === 'and' && (!next || /^[.)]$/.test(next.k))) c.also = true;
    };
    /** "Gurka till Elsa", "skalade en morot åt Elsa", "Gurka: Elsa". */
    const give = w => {
      const { v } = c, s = c.s || subj, made = v === 'make' || v === 'treat' || v === 'be', from = s && !made ? c.part : 0;
      // "En smoothie till Elsa på hallon och banan".
      if (made && c.f.length && !c.to && /^(?:with|in)$/.test((items[w.end] || {}).k)) { say(w); c.to = w; if (c.dish) c.dish.at = w.end - 1; return; }
      if (c.to && c.f.length) flush({ v, s });
      else if (c.f.length > from && (from || !s || v !== 'eat')) {
        say(w);
        const part = c.f.splice(from), own = c.own;
        if (from) { c.own = false; tell(); }
        // "Kokade ägg och skar gurka till Elsa": all of it.
        if (v === 'make') for (const r of rows) if (r.how === 'made' && r.at === sentence && !r.dead && r.by === (s ? s.ids.join() : '')) { r.who = new Set(w.ids); r.how = 'given'; }
        c = fresh({ ...(from ? { v, s } : c), own, f: part, to: w }); tell(); subj = made ? subj : null;
        c = fresh(made ? { v, s } : {});
        return;
      }
      say(w, /^(?:do|act|will|eat)$/.test(v));
      if ((v === 'make' || /^del/.test(c.word)) && s && last.length && (c.it || c.left || c.every || c.own || c.n || v !== 'make')) {
        // "Gav den till Elsa": then the giver had it no longer, but for "resten" and "en bit".
        const some = c.left || c.n || v !== 'make', pro = s.odd.find(o => o.among), giver = pro ? pro.among.filter(id => last.some(r => r.who.has(id))) : s.ids;
        for (const r of last) { r.who = new Set([...(/^(?:made|bare)$/.test(r.how) ? c.left ? giver : [] : [...r.who].filter(id => some || !giver.includes(id))), ...w.ids]); r.how = 'given'; r.dead = false; }
        strangers(w.odd); c = fresh(); cur = w;
      } else if (!v && last.length && (c.n || c.also || c.same)) { for (const r of last) w.ids.forEach(id => r.who.add(id)); c = fresh(); }        // "6 jordgubbar till Elsa, 4 till Nils"
      else if (!/^(?:do|act|will|eat|get)$/.test(v)) c.to = w;
    };
    /** "Alla utom Nils", "alla men inte Nils": the others. What comes after it is said of all again. */
    const except = w => {
      say(w); doubt(w, c.f.length ? c.f : [null]);
      if (c.nobody) { c.s = subj = w; c.nobody = false; c.neg = ''; c.solo = true; for (const x of c.f) x.neg = ''; }                  // "ingen åt utom Elsa"
      else if (c.s && !c.f.length) c.s = subj = { ...c.s, ids: c.s.ids.filter(id => !w.ids.includes(id)), all: false, ex: w };
      else if (c.f.length) { c.but = w; flush(); }
      else for (const r of last) w.ids.forEach(id => r.who.delete(id));
    };
    const verb = (t, i) => {
      const next = items[i + 1], whole = !LATER.test(t.w), prev = items[i - 1] || {};
      if (c.s) begun = true;
      // "Slängde äpplet efter en tugga": there was a bite.
      const more = items.slice(i + 1, i + 9), on = more.findIndex(x => !x.w);
      if (t.k === 'no' && /(?:^| )efter (?:bara )?(?:en|ett|två|tre|några|första|halva)(?: (?:par|enda|liten|små))? (?:tugg|bit|sked)/.test(more.slice(0, on < 0 ? 9 : on).map(x => x.w).join(' '))) t.k = 'eat';
      if (held && whole && c.v && prev.k !== 'and') { flush(); c.s = subj = held; held = null; }
      // "Eva tyckte den var god": then she had some.
      const says = j => LIKED.test(items.slice(j, j + 8).map(x => x.w).join(' '));
      if (/^tyck/.test(t.w) && says(i)) { t.k = 'like'; c.it = true; }
      // "Eva tyckte att gurkan var god": so did she.
      let of = i + 1; while (items[of] && /^(?:idle|own)$/.test(items[of].k)) of++;
      if (/^tyck/.test(t.w) && isFood(items[of]) && LIKED.test('den ' + items.slice(of + 1, of + 7).map(x => x.w).join(' '))) t.k = 'like';
      // "Vi skulle göra paj med äpple och den blev jättegod".
      if (prev.k === 'it' && says(i - 1)) for (const r of last) if (r.may) { r.who = new Set(r.may); r.dead = false; }
      if ((prev.k === 'it' || isFood(prev)) && /^smaka(?:r|de)$/.test(t.w) && !isWho(next)) t.k = 'be';   // "den smakade ingenting", "selleri smakar tvål"
      // "Ville ha", "har ätit", "vägrade äta" is one verb.
      if (/^(?:lämn|spar)/.test(t.w) && next && (next.k === 'left' || /^(?:halv[at]?|lite|några|två|tre|fyra|fem)$/.test(next.w) || next.w === 'en' && /^(?:bit|del|tugga|skiva|klyfta)$/.test((items[i + 2] || {}).w))) t.k = 'eat';
      if (t.k === 'will') c.wish = true;
      if (/^(?:välj|valde|valt|önsk)/.test(t.w)) c.pick = true;
      if (/^(?:ändra|ångra)/.test(t.w)) unwish();
      if (!whole && c.wish && c.neg === 'not' && /^(?:titt|se$|lukt|känn|rör)/.test(t.w)) t.k = 'no';
      if (!whole) { if (!c.v || !/^(?:no|plan|dis)$/.test(c.v) && !c.f.length) { c.v = t.k; c.word = t.w; } else if (/^(?:eat|get)$/.test(t.k)) c.eats = true; return; }
      if (c.f.length > c.part && !c.v && !c.s && c.f[c.f.length - 1].neg !== 'not') c.front = true;                          // "Tomat åt alla", "gurkan ville hon inte ha"
      else if (c.f.length > 1 && (isFood(prev) || prev.asked) && isWho(next) && !/^(?:do|be|act)$/.test(t.k) && (c.part && c.part < c.f.length || isFood(items[i - 2]))) { const f = c.f.splice(isFood(items[i - 2]) ? -1 : c.part); flush(); c.f = f; c.front = true; }
      // "Medan Elsa spelade fotboll åt Nils gurka".
      else if (c.s && !c.f.length && /^(?:do|act|be)$/.test(c.v) && /^(?:eat|get|will|like|no)$/.test(t.k) && prev.k !== 'and' && isWho(next)) { flush(); c.lead = true; subj = null; }
      else if (c.f.length || c.s && !c.v && (c.also || c.same) && prev.k === 'and' || c.v && (c.to || c.n || c.it || c.also || c.same || c.every || c.left || c.other || c.neg && /^(?:eat|get|will|no)$/.test(c.v) || prev.k === 'and' && (c.v === 'no' || c.v === 'eat' && /^(?:do|act|be)$/.test(t.k)))) flush();
      else if (c.v || /^(?:instead|less|than)$/.test(c.neg)) c.neg = '';                       // "I stället för chips fick de majs"
      if (c.front) for (const x of c.f) x.front = true;
      if (!c.s && !c.lead) c.lead = !!items[i - 1] && !/^(?:[.:-]|and|men)$/.test(items[i - 1].k);
      c.n = false; c.v = t.k; c.word = t.w; begun = true; c.leaves = /^(?:lämn|spar|släng)/.test(t.w) && !!next && next.w === 'resten';
      if (c.it && /^gj?[oö]r/.test(t.w) && !c.f.length) { c.v = 'get'; c.also = true; }                    // "det gjorde Nils också"
    };
    /** Where the verbs that begin at i end: "fick faktiskt smaka". */
    const past = i => { for (let j = i; ;) { if (isVerb(items[j])) i = ++j; else if (items[j] && /^(?:idle|also|so)$/.test(items[j].k)) j++; else return i; } };
    /** "När Elsa kom hem åt hon gurka": what is only said of the time or the reason, up to its verb. Where to go on, or 0 if somebody eats something there. */
    const meanwhile = i => {
      const w = whoAt(i + 1);
      let j = w ? w.end : 0; while (j && items[j] && /^(?:idle|not|also|so|only|in|some|word|both|it)$/.test(items[j].k)) j++;
      if (!j || !isVerb(items[j])) return 0;
      const first = items[j]; j = past(j) - 1;
      // "Innan han hade rört sina ärtor": then he had none.
      if (items[i].w === 'innan') while (items[j + 1] && !/^(?:[.,)]|and|men|so)$/.test(items[j + 1].k)) j++;
      let k = j + 1; while (items[k] && !isVerb(items[k]) && !isFood(items[k]) && !isWho(items[k]) && !/^(?:[.,)]|and|men|so)$/.test(items[k].k)) k++;
      // "Eftersom Nils är allergisk mot nötter".
      if (items.slice(w.end, j + 1).some(t => /^(?:dis|not|no)$/.test(t.k))) while (items[k] && !isVerb(items[k]) && !/^(?:[.,)]|men|so)$/.test(items[k].k)) k++;
      else if (/^(?:eat|get)$/.test(first.k) && isFood(items[k])) return 0;
      say(w); return k;
    };
    /** Does the sentence have one more verb, after the one that comes next? */
    const goesOn = i => {
      while (items[i] && !isVerb(items[i])) i++;
      do i++; while (isVerb(items[i]) && LATER.test(items[i].w));
      for (; items[i] && !/^(?:\.|men|so|when)$/.test(items[i].k) && !isWho(items[i]); i++) if (isVerb(items[i]) && items[i - 1].k !== 'and') return true;
      return false;
    };
    /** "Utom Nils som åt majs", "en gryta som pappa gjort", "det var Elsa som åt". Where to go on. */
    const which = i => {
      const w = whoAt(i + 1), before = items[i - 1] && items[i - 1].k === ',' ? i - 2 : i - 1;
      // "Åt som en häst".
      if ((items[i + 1] || {}).k === 'n' && items[i + 2] && !isVerb(items[i + 2])) return i + 3;
      if (w) {
        let j = w.end; while (items[j] && /^(?:idle|not|also|so|only|some|in|word)$/.test(items[j].k)) j++;
        if (/^del/.test((items[j] || {}).w) && c.f.length && (items[j + 1] || {}).k === 'with') { say(w, true); c.word = items[j].w; return j + 1; }          // "som han delade med Elsa"
        if (c.same || !isVerb(items[j])) { if (c.same) c.as = w; say(w, true); return w.end; }
        // "Aubergine som alla åt av": they had what has just been told.
        let k = past(j) - 1; while (items[k + 1] && items[k + 1].k === 'and' && isVerb(items[k + 2])) k = past(k + 2) - 1;
        const chain = items.slice(j, k + 1).map(t => t.k), ate = chain.includes('eat') || chain[0] === 'get' && !chain.includes('make');
        if (ate && !chain.includes('no') && !items.slice(w.end, j).some(t => t.k === 'not') && (/^(?:make|treat|be|do|act|)$/.test(c.v) || c.v === 'get' && (chain.includes('eat') || /^del/.test(items[j].w)))) { const also = c.v === 'get'; flush(); say(w); c.s = subj = w; c.v = 'eat'; c[/^(?:word|other)$/.test((items[before] || {}).k) ? 'other' : 'it'] = true; c.also = also; return k + 1; }
        j = k;
        say(w, true); return j + 1;
      }
      if (isWho(items[before]) && isVerb(items.slice(i + 1).find(t => t.k !== 'idle' && t.k !== 'only' && t.k !== 'not' && t.k !== 'also'))) {
        if (c.v === 'be' || c.oops && !c.v) { c.v = ''; return i + 1; }                         // "det var bara Elsa som åt"
        const last = seen[seen.length - 1].w;
        // "Alla utom Nils, som var sjuk, åt gurka": what they did comes after it.
        if (c.s && c.s.ex && !c.v && !c.f.length && goesOn(i + 1)) { held = c.s; c = fresh(); } else flush();
        c.s = subj = last; return i + 1;
      }
      return isVerb(items[i + 1]) && !/^(?:plan|no|dis|will)$/.test(items[i + 1].k) ? i + 2 : i + 1;
    };
    /** What stands before i, whatever lies between: "en pizza på stan med lök". */
    const behind = i => { while (items[--i] && (/^(?:idle|own|n|word|some|day|meal|so)$/.test(items[i].k) || items[i].k === ',' && items[i + 1].k === 'n')); return i; };
    /** Does a word that nobody here knows stand where something to eat would? */
    const eatable = i => {
      const t = items[i], next = items[i + 1] || { k: '.' };
      if (t.made) return true;
      if (SILENT.test(t.w) || /^(?:not|only|also)$/.test(next.k) || (items[i - 1] || {}).k === 'it' && (items[i - 2] || {}).k !== 'be') return false;
      if (t.big && !items.some(x => x.big && isFood(x))) return false;          // a name of something
      if (t.w === 'vit' && next.w === 'lök') return true;
      let j = i - 1; while (items[j] && /^(?:idle|n|own|also|only|some|sig|it|gen)$/.test(items[j].k)) j--;
      const head = items[j] && items[j].k === ':' && (items[j - 1] || {}).k === 'day', p = head ? { k: '.' } : items[j] || { k: '.' }, food = x => isFood(x) || !!x && x.k === 'word' && x.asked, ends = /^(?:[.,)]|and|men|with|to|for|day|meal)$/.test(next.k);
      if (isFood(next) && !food(items[i - 1])) return false;                     // "karamelliserad lök"
      const beyond = k => { while (items[k] && /^(?:idle|n|own|,|and)$/.test(items[k].k)) k++; return items[k]; };
      const to = items[j - 1] || {};
      // "Pasta med okra", but not "gurka med tårar i ögonen".
      const thing = !/(?:en|et|an|na)$/.test(t.w);                              // "på mötet", "med klassen"
      if (p.k === 'with') { const what = items[behind(j)] || {}; return thing && (/^(?:dish|other)$/.test(what.k) || what.id === 'gronsallad'); }
      // "Soppa på okra", "smakade på okra", "åt av okran"; but not "åt på balkongen".
      if (p.k === 'in' || p.k === 'by') return thing && MADE_OF.test(to.w || '') && /^(?:på|av)$/.test(p.w) || p.w === 'av' && /^(?:eat|get)$/.test(to.k) || p.w === 'på' && (c.v === 'treat' || to.k === 'eat' && !/^[åä]/.test(to.w));
      if (p.k === 'eat') return true;
      if (/^(?:köp|hämt|handl|hitt|plock|beställ)/.test(c.word)) return false;
      if (/^(?:get|make|treat|like|will|be)$/.test(p.k)) return ends && food(beyond(i + 1)) && /^(?:,|and)$/.test(next.k);
      if (food(p)) return j === i - 1 && (!c.v || food(next));
      if (p.k === 'and' || p.k === ',') { let k = j - 1; while (items[k] && /^(?:idle|n|and|,|\))$/.test(items[k].k)) k--; return food(items[k]) && ends || food(items[k]) && isWho(next) || !c.v && !c.f.length && ends && food(beyond(i + 1)); }
      if (/^[:(-]$/.test(p.k)) return !c.f.length && ends;
      if (isWho(p)) return !c.v && ends;
      if (p.k === 'meal' || p.k === 'day') return !c.v && ends;
      if (p.k === '.') return !c.v && ((/^(?:to|for)$/.test(next.k) || next.w === 'åt') && !!whoAt(i + 2) || /^(?:,|and)$/.test(next.k) && food(beyond(i + 1)));
      return false;
    };
    /** "Löken" is the red onion that was told of, and "bönorna" the black beans. */
    const refer = t => {
      const stem = (t.w.match(/^(\p{L}{3,}?)(?:arna|orna|erna|en|na|n)$/u) || [])[1];
      if (!stem || t.k !== 'veg' && t.k !== 'several' || rows.some(r => r.k === 'veg' && r.id === t.id)) return;
      const was = rows.concat(c.f).reverse().find(r => r.k === 'veg' && V.BY[r.id] && (t.k === 'several' ? t.some.ids.includes(r.id) : r.id !== t.id && new RegExp(stem + 'a?$').test(fold(V.BY[r.id].name))));
      if (was) { t.k = 'veg'; t.id = was.id; }
    };
    /** "Bytte sin banan mot Nils äpple": he has the banana now. */
    const swap = ids => { for (const r of last) { ids.forEach(id => r.who.add(id)); r.dead = false; } };
    /** Is there nothing to eat, and nobody, in what comes at i? "Utan skal", "utom sista biten". */
    const empty = i => { let j = i; while (items[j] && /^(?:idle|n|own|some|gen|word)$/.test(items[j].k)) j++; return j > i && !isFood(items[j]) && !isWho(items[j]) && !NOTHING.test(items[i].w); };
    /** Something to eat. "En smoothie med blåbär": it is said what was in it, and the dish need not be asked about. */
    const food_ = (t, i) => {
      c.cream = t.k === 'other' && c.f.length > 0 && (items[i - 1] || {}).k === 'with';
      // "Elsa 1 + en halv banan", "samma som Elsa plus majs": first what was told, then this.
      if (c.s && !c.v && !c.f.length && (c.n && last.length || c.same && c.as)) { const s = c.s; flush(); c.s = subj = s; }
      if (t.k === 'other' && c.s && !c.f.length && (c.left || c.same || c.it || c.n) && beyond(i - 1, -1).k === 'with') return;          // "Oliver tog resten med socker på"
      if (t.k === 'other') { c.other = stems(t.w).slice(1).some(s => FOOD.has(s) || MIXED.has(s)) ? 'def' : c.other || true; return; }
      if (c.dish && c.dish.with && !c.neg && t.k !== 'dish') { c.f = c.f.filter(x => x !== c.dish.row); c.part = Math.min(c.part, c.f.length); }
      refer(t);
      let of = i - 1; while (items[of] && /^(?:own|idle|by)$/.test(items[of].k)) of--;
      const row = { k: t.k, id: t.id, w: t.w, some: t.some, note: t.note, quiet: t.quiet, made: t.made, neg: c.neg, half: /^(?:halv[at]?|hälften)$/.test((items[of] || {}).w) };
      // "Ananas på sin pizza", "lök i tacosen": the dish is only where it lay.
      if (t.k === 'dish' && (c.f.length || c.other) && /^(?:in|by)$/.test(prepAt(i))) { if (c.v !== 'no') take((c.s || subj || who([])).ids, r => alike(r, row)); return; }
      c.f.push(row);
      if (t.k === 'dish') c.dish = { row, at: i, with: false }; else if (c.dish && !c.dish.with) c.dish = null;
    };

    for (const { day } of items) if (day && !days.some(d => JSON.stringify(d) === JSON.stringify(day))) days.push(day);
    for (let i = 0; i < items.length;) {
      const t = items[i], prev = items[i - 1] || { k: '.' }, next = items[i + 1] || { k: '.' };
      let j;
      if (t.w === 'åt' && prev.k !== 'and' && c.v !== 'no' && (c.f.length || c.v === 'make')) {
        // "Gurka åt Elsa", "skalade en morot åt Elsa": here it is a "till".
        const w = whoAt(i + 1, true, true), then = w && (items[w.end] || { k: '.' }), plain = c.v !== 'make' && c.v !== 'treat';
        if (w && !(plain && c.s && !c.part) && !((plain || c.f.length) && (then.k === 'n' || isFood(then) && theirs(w.end)))) t.k = 'to';
      }
      const prep = prev.k === 'less' ? 'less' : prepAt(i), after = isVerb(prev) || c.v && !c.s && /^(?:only|also|idle)$/.test(prev.k) || prep && !(prep === 'to' && !said()) && prev.w !== 'varken' && !(prep === 'for' && c.s && /^(?:eat|get|no|will|like)$/.test(c.v)), w = whoAt(i, after, !isVerb(prev) || c.it || c.f.length > 0);
      if (w) {
        const start = i, then = items[w.end] || { k: '.' };
        i = w.end;
        if (prep === 'for' && isVerb(then)) {
          const j = past(i);
          // "För han var trött" is only the reason, but not "för Elsa hade ätit upp alla".
          if (items.slice(i, j).some(t => t.k === 'eat') && /^(?:some|it|all|every|veg)$/.test((items[j] || {}).k)) { flush(); say(w); c.s = subj = w; } else { say(w, true); i = j; }
        }
        // "Och till Elsa blev det majs", "henne gav jag majs".
        else if (prep === 'to' && isVerb(then) && said() && /^(?:and|,)$/.test((items[start - 2] || {}).k) || !prep && then.k === 'make' && /^(?:honom|henne|m[ie][gj]|d[ie][gj]|oss)$/.test(t.w)) { if (said()) flush(); say(w); c.to = w; }
        else if (prep === 'to' || prev.w === 'på' && c.f.length && !c.v && !c.s || prep === 'for' && (c.f.length > (c.s ? c.part : 0) || !c.v && !c.s)) give(w);
        else if (prep === 'not' && !c.v && (isVerb(then) || isFood(then) && !c.f.length && !c.s)) { const his = c.s && !c.f.length; subject(w, start); if (!his) c.neg = 'not'; }     // "varken Elsa eller Nils åt", but "Elsa inte, Nils åt"
        else if (prep === 'less' && isWho(items[start - 2]) && prepAt(start - 2) === 'not') { subject(w, start); c.neg = ''; c.oops = c.it = true; }           // "nej, inte Elsa utan Nils"
        else if (prep === 'not' && !c.v && !c.f.length && verb0 === 'like') { say(w); c = fresh(); }          // "Elsa tyckte om den, men inte Nils"
        else if (prep === 'but' || prep === 'not' && !(c.v && !c.s) || prep === 'less') { if (!c.nobody) c.neg = ''; except(w); }
        else if (prep === 'copy') { if (c.f.length) { say(w); c.s = both(c.s || subj || cur || who(ticked), w); } else { c.as = w; c.same = true; say(w, true); } }
        else if (prep === 'with' && /^del/.test(c.word) && (c.s || subj)) { say(w); c.s = subj = both(c.s || subj, w); }
        else if (prep && prep !== 'not') { if (c.swap) swap(w.ids); say(w, true); if (prep === 'than') while (isVerb(items[i])) i++; }        // "fler än de rensade"
        else subject(w, start);
        continue;
      }
      i++;
      switch (t.k) {
        case '.':
          tell();
          if (c.s && !c.v && !c.f.length && t.line) head = c.s;
          c = fresh(); subj = held = null; bound = new Set(); plate = false; sentence++; begun = false; break;
        case ',': c.part = c.f.length; if (c.neg === 'none' && prev.k === 'meal' || c.neg === 'less' && prev.k !== 'less' && !isFood(next) || c.neg === 'instead' || c.neg === 'than') c.neg = ''; break;
        case ':': case '-': case '(': {
          c.part = c.f.length;
          let j = i; while (items[j] && /^(?:only|idle)$/.test(items[j].k)) j++;
          // "Fruktbricka: äpple och druvor": then it is said what was in it.
          if (isFood(items[j]) && (c.f[c.f.length - 1] || {}).made) c.f.pop(); else if (isFood(items[j]) && t.k !== '-' && c.dish && c.dish.at === i - 2) c.dish.with = true;
          // "Här kommer Nils dag: ..."
          if (t.k === ':' && !c.f.length && /^(?:do|be|will|plan)$/.test(c.v)) { const s = c.s; flush(); c.s = subj = s; }
          if (c.v) c.list = true;
          const his = t.k === '(' && (c.s || c.v) && c.f.length ? whoAt(j) : null;
          // "Elsa och Nils åt morot, ärtor (Nils) och majs".
          if (his && (items[his.end] || {}).k === ')') { const was = c; say(his, true); c = fresh({ v: 'get', f: c.f.splice(-1), to: his }); tell(); c = was; i = his.end + 1; break; }
          const some = c.s && (c.s.all || c.s.odd.some(o => o.some));
          if (!c.f.length || c.s && !some || c.v && !some || c.to) break;
          if ((items[j] || {}).k === 'none') { for (const x of c.f) x.neg = 'none'; i = j + 1; break; }
          const w = whoAt(j), then = w && (items[w.end] || { k: '.' });
          if (w && /^[.,)]$/.test(then.k)) { if (c.s) { say(w); c.s = subj = w; } else give(w); i = w.end; }
          break;
        }
        case 'day': case 'meal': {
          const name = t.k === 'day' ? JSON.stringify(t.day) : t.w.slice(0, 3), front = !c.f.length && !c.s && !c.v || prev.k === ',' && (isFood(next) || next.k === ':' || isWho(next) || isVerb(next)) || !!c.v && c.f.length > 0 && isVerb(next) || /^(?:,|and)$/.test((items[i - 3] || {}).k) && /^(?:to|in)$/.test(prev.k) && (c.f.length > 0 && !/^(?:[.,)]|and)$/.test(next.k) || isVerb(next));
          if (prev.k === 'for' || t.k === 'day' && !t.day) break;
          if (front && said()) flush();
          if (front) c.fresh = true;
          if (front && name !== label) { label = name; meal++; }
          if (!front && c.v && t.k === 'meal' && !/^(?:to|in|when)$/.test(prev.k)) c.other = c.other || !c.f.length;   // "ville inte ha någon middag"
          break;
        }
        case 'men': flush({ men: true }); break;
        // "Hon åt inte gurkan. Eller tomaten."; "hon fick välja: morot eller gurka".
        case 'and': if (t.w === 'eller') { if (!said() && last.length && last.every(r => r.dead)) c.neg = 'not'; else if (c.pick) c.v = 'plan'; } break;
        case 'so': if (/^(?:se|däre|efteråt)/.test(t.w)) bound = new Set(); if (/^(?:some|with)$/.test(next.k) || isVerb(prev) && !isWho(next) || t.w === 'efteråt' && !isVerb(next) && !isWho(next) || next.k === 'idle' && !isVerb(items[i + 1]) && !isWho(items[i + 1])) break; if (said()) flush({ after: true }); else c.after = true; c.lead = isVerb(next); break;
        case 'when': j = t.w === 'medan' && said() ? 0 : meanwhile(i - 1); if (j) i = j; else { if (said()) flush(); while (isVerb(items[i]) && LATER.test(items[i].w)) i++; } break;        // "för att fira"
        case 'som': i = which(i - 1); break;
        case 'eat': case 'get': case 'like': case 'make': case 'treat': case 'no': case 'will': case 'be': case 'do': case 'act': case 'plan': case 'dis': verb(t, i - 1); break;
        case 'not':
          if (next.k === 'only') { i++; c.more = true; } else if (/^(?:some|every|all)$/.test(next.k) || next.k === 'so' && items[i + 1] && items[i + 1].k !== 'n') { i++; c.some = true; c.wish = false; while (/^(?:some|idle)$/.test((items[i] || {}).k)) i++; } else c.neg = /^aldrig$/.test(t.w) ? 'never' : 'not';
          break;
        case 'none': {
          const w = /^(?:by|in)$/.test(next.k) ? whoAt(i + 1) : null, but = next.k === 'but' ? whoAt(i + 1) : null;
          // "Vi åt majs och ingen utom Elsa åt gurka", "Elsa sov, ingen åt gurka": somebody else is told of.
          if (c.f.length && !c.v && !c.s && isVerb(next) || (w || but || t.w === 'ingen' && isVerb(next)) && /^(?:and|,)$/.test(prev.k) && said()) flush();
          if (/^(?:annat|annan|mer|mera|fler)$/.test(next.w || '')) { i++; if ((items[i] || {}).k === 'than') { i++; c.only = true; } break; }
          if (!c.s && (w || but)) { say(w || but); c.s = subj = w || but; if (w) { c.neg = 'not'; c.nobody = w.all; } else c.solo = true; i = (w || but).end; break; }
          if (!c.s && (isVerb(next) || c.v && !c.f.length && c.lead) && t.w === 'ingen') { c.s = all(); c.nobody = true; c.neg = 'not'; break; }
          c.few = !/^inget|^ingenting/.test(t.w); c.neg = 'none'; break;
        }
        case 'less':
          if (empty(i)) break;
          if (next.k === 'also') { i++; c.neg = ''; } else if (c.neg === 'not') { c.neg = ''; const w = whoAt(i); if (w && last.length) { say(w); c.s = subj = w; c.oops = true; i = w.end; } } else if (!isVerb(next) && next.w !== 'att') c.neg = 'less';
          break;
        case 'but': if (empty(i)) break; if (c.v === 'no' || /^(?:none|not)$/.test(c.neg)) { c.only = c.only || !c.f.length; c.neg = ''; c.v = 'eat'; } else c.neg = 'but'; break;            // "ratade allt utom majs"
        // "Imorgon blir det majs", but not "det räcker till imorgon".
        case 'later': if (prev.k === 'to' || prev.k === 'for') break; if (/^(?:and|,)$/.test(prev.k) && said()) flush(); c.later = !said() || /^(?:blir|äter|ska|får|tar)$/.test(c.word); break;
        case 'only': {
          const w = whoAt(/^(?:to|for)$/.test(next.k) ? i + 1 : i);
          if (/^(?:and|,)$/.test(prev.k) && said() && (w || c.v === 'no')) flush();
          c.neg = ''; c[w ? 'solo' : 'only'] = true; break;
        }
        case 'also': if (isWho(next) && /^(?:and|,)$/.test(prev.k) && said()) flush(); c.also = c.too = true; break;
        case 'both': if (!isFood(next)) c.every = 'all'; break;
        case 'every': case 'it':
          // "Åt upp det Elsa lämnade", "åt allt vi hade hemma: ..."
          if (c.s && c.v) { const w = whoAt(i), j = w && past(w.end); if (w && j > w.end && !isFood(beyond(j))) { say(w, true); i = j; if (t.k === 'it' || (items[i] || {}).k !== '.') break; } }
          if (t.k === 'every') { c.every = /^(?:allt|båd|bäg)/.test(t.w) ? 'all' : true; break; }
          if ((c.f.length || c.other) && isVerb(next)) flush(); c.it = true; break;            // "... och det gjorde Nils också"
        case 'left': if (c.f.length && isVerb(next)) flush(); c.left = t.w; break;
        case 'same': c.same = true; if (/^gj?[oö]r/.test(c.word) && !c.f.length && !isFood(next)) c.v = 'get'; break;         // "då gjorde Nils likadant"

        case 'all': if (!isFood(next) && !/^(?:own|they|it)$/.test(next.k)) c.every = true; break;
        case 'they': if (!isFood(next) && next.k !== 'idle' && next.k !== 'word') c.it = true; break;
        case 'n': { let j = i; while (items[j] && /^(?:n|idle)$/.test(items[j].k)) j++; if (j === i || items[j - 1].k === 'n') c.n = c.n || !items[j] || /^(?:[.,)]|and|men|so|when|to|by|also|in|day|meal|only|not|than)$/.test(items[j].k) || items[j].k === 'with' && !/^(?:veg|dish|several|word)$/.test(beyond(j + 1).k); break; }          // but "Nils en med svamp" is another one
        case 'own':
          c.own = true;
          if (/^(?:på|i)$/.test(prev.w) && c.v === 'make' && c.f.length && !c.to) c.v = 'get';              // "Elsa la ananas på sin"
          // "Elsa hade ananas på sin": then it is known what was on hers.
          if (prev.k === 'in') plate = plate || (c.f.length > 0 || !!c.other) && !isFood(next); else if (/^(?:[.,]|and|men|day|idle|to|in)$/.test(next.k)) c.it = true;
          break;
        case 'some': if (t.w === 'upp') c.up = true; else if (/^mera?$/.test(t.w)) c.wish = false; else if (t.w === 'hela' && /^(?:[.,)]|and|men|so|in|day)$/.test(next.k)) c.it = true; break;
        case 'gone': if (next.w === 'på') c.neg = 'not'; else if (c.v === 'be' && c.f.length) c.nobody = true; else if (c.v === 'be') unwish(); break;
        case 'idle':
          // "Bjöd grannen på paj, tog två bitar själv."
          if (t.w === 'själv' && c.v && !c.s && !subj) { const w = meIs({ w: 'jag' }); if (w.ids.length) { say(w); c.s = subj = w; } }
          if (/^själva?$/.test(t.w) && c.v === 'make' && c.s && !c.f.length) c.v = 'get';              // "gjorde lunch själva"
          if (t.w === 'kvar') { if (/^f[ai]nn/.test(c.word)) c.v = 'plan'; else if (c.it && !c.f.length && /^ha/.test(c.word)) c.v = 'no'; }
          if (AWAY.test(t.w)) c.place = true; else if (/^favorit/.test(t.w) && c.s && !c.f.length) c.v = 'like'; else if (BOX.test(t.w) && /^(?:hela|halva|upp)$/.test(prev.w)) c.it = true; else if (/^(?:kärn|skal|stjälk|blast)/.test(t.w)) c.other = true; else if (c.neg === 'not' && !c.f.length && NOTHING.test(t.w)) c.neg = 'none'; break;
        case 'off': if (/^(?:make|get|no|eat)$/.test(c.v) && (t.w === 'bort' || /^(?:plock|pet|pill|skrap)/.test(c.word))) c.v = 'no'; break;
        case 'what': if (isWho(next)) { if (said() || c.s) flush(); c.what = true; } break;
        case 'turn': c.turn = true; break;
        case 'sig': if (c.v) c.v = 'eat'; break;
        case 'ist': c.ist = true; break;
        // "För starkt för Eva": she had none of it.
        case 'strong': { const w = whoAt(i + 2, true); if (w) { if (said()) flush(); say(w); c = fresh({ s: w, v: 'no', it: true, word: 'ratade' }); flush(); i = w.end; } break; }
        case 'instead': c.neg = 'instead'; break;
        case 'rather': c.rather = true; break;
        case 'than': if (c.rather) c.neg = 'than'; else if (/^(?:not|none)$/.test(c.neg) && /^(?:annat|annan|andra|mer|mera)$/.test(prev.w)) { c.neg = ''; c.only = true; } break;
        case 'with':
          if (c.dish && behind(i - 1) === c.dish.at) c.dish.with = true;
          if (c.neg === 'less') c.neg = '';
          if (/^(?:satt|sitt|låg|ligg|stod|står|gick|går)/.test(c.word)) c.v = 'act';                    // "satt med en skål hallon"
          if ((c.s && !c.v || c.it) && !isFood(next) && !isWho(next) && !/^(?:word|own|n|some|gen)$/.test(next.k)) c.also = c.too = true;
          break;
        case 'in': if (next.k === 'word' && !/^(?:framför|bredvid|kring|runt|under|över)$/.test(t.w)) c.place = true; if (c.dish && t.w === 'på' && behind(i - 1) === c.dish.at) c.dish.with = true; break;
        case 'by':
          if (t.w === 'mot' && /^byt/.test(c.word || '')) { const s = c.s; flush(); c.s = s; c.v = 'get'; c.swap = true; } else if (AWAY.test(t.w)) c.place = true; else if (c.dish && t.w === 'av' && behind(i - 1) === c.dish.at) c.dish.with = true;
          break;
        case 'gen':
          if (t.ids && c.swap) swap(t.ids);
          if (t.ids && c.v === 'make' && prev.k === 'in' && c.f.length) c.to = who(t.ids);
          if (prev.k === '.' || prev.k === ',' && !c.list || prev.k === ':' && !said() || prev.k === 'in' && !said() && items.slice(i, i + 3).some(x => x.k === ':')) { if (said()) flush(); if (t.ids) { const w = who(t.ids); say(w); c.s = subj = w; } } else if (t.ids) seen.push({ w: who(t.ids), at: sentence, aside: true }); break;
        case 'yes': if (c.s && !c.v && !c.f.length && !isFood(next)) c.it = true; break;               // "gurka: elsa ja, nils nej"
        case 'oops':
          if (t.w === 'nej' && isFood(prev) && !c.v && /^(?:[.,)]|and|men)$/.test(next.k)) { for (const x of c.f.slice(c.part)) x.neg = 'none'; break; }             // "gurka ja, tomat nej"
          if (t.w === 'nej' && !c.f.length && !isFood(next) && (c.s || c.v || next.k === '.')) { c.neg = 'none'; c.few = true; } else { flush(); c.oops = true; } break;
        case 'veg': case 'dish': case 'several': case 'note': case 'other': food_(t, i - 1); break;
        case 'word': if (eatable(i - 1)) { t.asked = true; food_(t, i - 1); } else if (!SILENT.test(t.w)) { c.thing = c.thing || prev.k !== 'in'; if (/^(?:make|get|like|n)$/.test(prev.k)) odd = t; } break;
      }
    }
    tell();
    for (const { odd, x, meal: at } of doubts) if (rows.some(r => !r.dead && r.any && r.who.size && r.meal === at && (!x || alike(r, x)))) strangers(odd);

    // "Frukt: äpple och banan": then it is said which.
    for (const u of unknown.filter(u => u.ask)) {
      const said = new Set(rows.filter(r => r.k === 'veg' && several.get(u.word).ids.includes(r.id)).flatMap(r => [...r.who]));
      if (rows.every(r => r.w !== u.word || said.size && [...r.who].every(id => said.has(id)))) unknown.splice(unknown.indexOf(u), 1);
    }
    // The same one twice is once, for all who had it.
    const once = k => {
      const list = new Map();
      for (const r of rows) if (r.k === k && !r.dead) list.set(r.id, new Set([...(list.get(r.id) || []), ...r.who]));
      return [...list].map(([id, had]) => ({ id, who: everybody.filter(p => had.has(p)) })).filter(r => r.who.length || !family.length);
    };
    const count = k => items.filter(t => t.k === k).length, veg = count('veg');
    return {
      list: once('veg'), dishes: once('dish'), unknown, called, notes, days, named: seen.length > 0,
      plain: veg > 1 || (items.some(t => t.k === 'eat' || t.k === 'get') && unknown.length + notes.length > 0) || (veg === 1 && items.length > 1),
    };
  }

  /** What kind something is that the page does not know, by its name: the last part of a Swedish word says what it is. null when that says nothing. */
  function kindOf(word) {
    const q = whole(word), hit = V.VEG.flatMap(v => [v.name, ...v.words].map(w => [fold(w), v.kind])).filter(([w]) => w.length > 3 && q.endsWith(w)).sort((a, b) => b[0].length - a[0].length)[0];
    const end = [[/(bär|bären|bäret)$/, 'bar'], [/(nöt|nöten|nötter|frö|frön|fröna|kärnor|kärna|mandel|mandlar)$/, 'notter'], [/(frukt|frukter|melon|meloner|äpple|äpplen|päron|citron|druva|druvor|plommon)$/, 'frukt']].find(([re]) => re.test(q));
    return end ? end[1] : hit ? hit[1] : null;
  }

  const api = { IDLE, FOOD, MIXED, KIN, fold, find, like, sure, read, noteFor, kindOf, dictionary, wordsOf, caller };
  if (node) module.exports = api;
  root.GR_TEXT = api;
})(typeof window !== 'undefined' ? window : globalThis);
