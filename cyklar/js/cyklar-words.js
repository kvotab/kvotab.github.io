/* ==========================================================================
   UTE OCH CYKLAR - THE WORDS (cyklar-words.js)

   Categories of things to draw, in Swedish and English. An entry is
   'svenska|english'; a slash adds other words that count as the same when
   the cyclist guesses ('lastbil|lorry/truck'). The game says the category
   to everyone and the word to all but the cyclist. A star at the end marks
   a word that is left out when the host asks for easy ones: what a child
   of seven or so may not know, or can not well show with a few lines.

     CY_WORDS.CATS             [{id, sv, en, words: [[sv[], en[], hard], ...]}]
     CY_WORDS.picker(lang, cats, own, recent, fold, easy)
                               -> pick(rnd, used) -> {cat, word, alts}
     CY_WORDS.ownList(text)    the host's own words, one a line or comma
     CY_WORDS.ownCount(text)   how many of them there are, and which were cut
   ========================================================================== */

const CY_WORDS = (() => {
  'use strict';

  const RAW = [
    ['animals', 'Djur', 'Animals', `
      katt|cat; hund|dog; häst|horse; ko|cow; gris|pig/hog; får|sheep/lamb; höna|hen/chicken; anka|duck;
      kanin|rabbit/bunny; mus|mouse; elefant|elephant; giraff|giraffe; lejon|lion; tiger|tiger; zebra|zebra;
      apa|monkey/ape; björn|bear; räv|fox; älg|elk/moose; igelkott|hedgehog; ekorre|squirrel; uggla|owl;
      pingvin|penguin; krokodil|crocodile/alligator; orm|snake; sköldpadda|tortoise/turtle; groda|frog;
      fjäril|butterfly; spindel|spider; snigel|snail; bläckfisk|octopus/squid; haj|shark; val|whale;
      krabba|crab; kamel|camel; känguru|kangaroo; fladdermus|bat; nyckelpiga|ladybird/ladybug; bi|bee;
      papegoja|parrot; flamingo|flamingo; säl|seal; myra|ant; mask|worm`],
    ['food', 'Mat och dryck', 'Food and drink', `
      banan|banana; äpple|apple; päron|pear; jordgubbe|strawberry; vattenmelon|watermelon/melon;
      ananas|pineapple; citron|lemon; morot|carrot; majs|corn/sweetcorn; svamp|mushroom; pizza|pizza;
      hamburgare|hamburger/burger; korv|sausage/hot dog; pannkaka|pancake; glass|ice cream; tårta|cake/gateau;
      kanelbulle|cinnamon bun/cinnamon roll; smörgås/macka|sandwich; ägg|egg; ost|cheese; bröd|bread/loaf;
      spagetti|spaghetti/pasta; popcorn|popcorn; klubba|lollipop; kaka|biscuit/cookie; munk|doughnut/donut;
      sushi|sushi*; taco|taco; soppa|soup; pommes frites/pommes|chips/fries/french fries; mjölk|milk; kaffe|coffee;
      lök|onion; tomat|tomato; druvor/druva/vindruvor|grapes/grape; körsbär|cherries/cherry;
      paprika|pepper/bell pepper; potatis|potato; nötter/nöt|nuts/nut*`],
    ['home', 'Saker hemma', 'Things at home', `
      stol|chair; bord|table; säng|bed; soffa|sofa/couch; lampa|lamp; klocka|clock; spegel|mirror;
      dörr|door; fönster|window; nyckel|key; kudde|pillow/cushion; tandborste|toothbrush; sax|scissors;
      paraply|umbrella; kastrull|saucepan/pan/pot*; gaffel|fork; sked|spoon; kopp|cup/mug; tekanna|teapot;
      kylskåp|fridge/refrigerator; tv|television/tv; telefon|telephone/phone; dator|computer/laptop;
      glasögon|glasses/spectacles; ljus|candle; badkar|bath/bathtub; toalett|toilet/loo; dammsugare|vacuum cleaner/hoover;
      strykjärn|iron*; hink|bucket/pail; tvål|soap; handduk|towel; kam|comb; tandkräm|toothpaste;
      blomkruka|flowerpot/plant pot; tavla|picture/painting; trappa|stairs/staircase`],
    ['jobs', 'Yrken', 'Jobs', `
      läkare|doctor; brandman|firefighter/fireman; polis|police officer/policeman/police; kock|cook/chef;
      lärare|teacher*; pilot|pilot; frisör|hairdresser/barber; bonde|farmer; tandläkare|dentist;
      målare|painter/decorator; astronaut|astronaut; clown|clown; trollkarl|magician/wizard; fotograf|photographer;
      sjuksköterska|nurse*; snickare|carpenter*; fiskare|fisherman/fisher; dykare|diver; brevbärare|postman/postwoman/mail carrier*;
      sångare|singer; dansare|dancer; bagare|baker; domare|referee/judge*; kapten|captain/sea captain;
      byggarbetare|builder/construction worker*; städare|cleaner*; forskare|scientist/researcher*; detektiv|detective*;
      veterinär|vet/veterinarian*; servitör|waiter/waitress*`],
    ['sport', 'Sport och lek', 'Sport and play', `
      fotboll|football/soccer; tennis|tennis; simning|swimming; skidor|skiing/skis; skridskor|skating/ice skates;
      basket|basketball; golf|golf; boxning|boxing*; ridning|horse riding/riding; bowling|bowling;
      gymnastik|gymnastics*; surfing|surfing*; hopprep|skipping rope/jump rope; gunga|swing; rutschkana|slide;
      studsmatta|trampoline; schack|chess*; pingis|table tennis/ping-pong*; fiske|fishing; klättring|climbing;
      skateboard|skateboard; ishockey|ice hockey/hockey; karate|karate*; bågskytte|archery*;
      dart|darts*; kulor|marbles*; tärning|dice/die; sandslott|sandcastle; snöbollskrig|snowball fight; dragkamp|tug of war*`],
    ['vehicles', 'Fordon', 'Vehicles', `
      bil|car; buss|bus; tåg|train; flygplan|aeroplane/airplane/plane; helikopter|helicopter; båt|boat;
      segelbåt|sailing boat/sailboat/yacht; cykel|bicycle/bike; motorcykel|motorbike/motorcycle; traktor|tractor;
      raket|rocket/spaceship; ubåt|submarine; ambulans|ambulance; brandbil|fire engine/fire truck; polisbil|police car;
      lastbil|lorry/truck; grävmaskin|digger/excavator; sparkcykel|scooter/kick scooter; snöskoter|snowmobile*;
      luftballong/varmluftsballong/ballong|hot-air balloon/balloon; spårvagn|tram/streetcar*; taxi|taxi/cab*; barnvagn|pram/pushchair/stroller;
      rullstol|wheelchair*; kanot|canoe/kayak*; kran|crane*; skepp|ship*; husvagn|caravan/trailer*; släde|sledge/sleigh/sled*;
      tunnelbana|underground/subway/metro*`],
    ['nature', 'Natur och väder', 'Nature and weather', `
      sol|sun; måne|moon; stjärna|star; moln|cloud; regn|rain; snöflinga|snowflake; blixt|lightning;
      regnbåge|rainbow; berg|mountain; vulkan|volcano; ö|island; träd|tree; blomma|flower; kaktus|cactus;
      löv|leaf; sjö|lake*; vattenfall|waterfall*; strand|beach; tornado/tromb|tornado/whirlwind*; snögubbe|snowman;
      istapp|icicle*; grotta|cave*; flod|river*; eld|fire/flames; solnedgång|sunset*; planet|planet*;
      gran|fir tree/spruce; sten|stone/rock; våg|wave; komet|comet*; palm|palm tree/palm; ros|rose; solros|sunflower`],
    ['clothes', 'Kläder', 'Clothes', `
      hatt|hat/top hat; mössa|woolly hat/beanie/bobble hat; keps|cap/baseball cap; halsduk|scarf; vantar|mittens/mitten;
      handskar|gloves/glove*; strumpa|sock/socks; sko|shoe/shoes; stövlar|boots/wellies/wellingtons; byxor|trousers/pants;
      shorts|shorts; kjol|skirt; klänning|dress; tröja|jumper/sweater; skjorta|shirt*; slips|tie/necktie*; jacka|jacket/coat;
      regnrock|raincoat*; baddräkt|swimsuit/swimming costume*; pyjamas|pyjamas/pajamas; solglasögon|sunglasses;
      ryggsäck|rucksack/backpack; handväska|handbag/purse*; krona|crown; förkläde|apron*; bälte|belt*;
      t-shirt|t-shirt/tee; sandaler|sandals/sandal*; kalsonger|underpants/boxer shorts; luva|hood/hoodie*`],
    ['places', 'Platser och byggnader', 'Places and buildings', `
      slott|castle/palace; kyrka|church; sjukhus|hospital*; skola|school; fyr|lighthouse; bro|bridge; tält|tent;
      iglo|igloo; koja|den/hut/treehouse; torn|tower; pyramid|pyramid; fängelse|prison/jail*; zoo/djurpark|zoo;
      flygplats|airport*; lekplats|playground; bondgård|farm; järnvägsstation|railway station/station*; bibliotek|library*;
      simhall|swimming pool/pool; affär|shop/store; restaurang|restaurant/café*; tivoli|funfair/amusement park/fair*;
      öken|desert*; djungel|jungle/rainforest*; hamn|harbour/harbor/port*; skog|forest/wood; stuga|cottage/cabin;
      skyskrapa|skyscraper*; väderkvarn|windmill*; trädgård|garden/yard*`],
    ['fantasy', 'Sagor och fantasi', 'Fairy tales and fantasy', `
      drake|dragon; troll|troll; häxa|witch; spöke|ghost; enhörning|unicorn; sjöjungfru|mermaid; robot|robot;
      utomjording|alien/ufo; prinsessa|princess; riddare|knight; pirat|pirate; trollstav|magic wand/wand;
      skattkista|treasure chest/treasure; vampyr|vampire; jätte|giant; ängel|angel; superhjälte|superhero;
      zombie|zombie; mumie|mummy*; flygande matta|flying carpet/magic carpet; kristallkula|crystal ball*;
      varulv|werewolf*; fe|fairy; kung|king; drottning|queen; skattkarta|treasure map/map; flaska med brev|message in a bottle*;
      trollkarlshatt|wizard hat*; svärd|sword; sköld|shield`],
    ['music', 'Musik', 'Music', `
      gitarr|guitar; piano|piano; trumma|drum/drums; fiol|violin/fiddle; trumpet|trumpet; flöjt|flute/recorder;
      saxofon|saxophone/sax*; harpa|harp*; mikrofon|microphone/mic; hörlurar|headphones/earphones;
      dragspel|accordion*; xylofon|xylophone*; tuba|tuba*; banjo|banjo*; tamburin|tambourine*; triangel|triangle;
      maracas|maracas*; högtalare|loudspeaker/speaker*; radio|radio; skivspelare|record player/turntable*;
      dirigent|conductor*; kör|choir*; munspel|harmonica/mouth organ*; ukulele|ukulele*; noter|music/sheet music/notes*`],
    ['tools', 'Verktyg och prylar', 'Tools and gadgets', `
      hammare|hammer; spik|nail; skruvmejsel|screwdriver*; såg|saw; stege|ladder; spade|spade/shovel; kratta|rake;
      borrmaskin|drill*; skottkärra|wheelbarrow; ficklampa|torch/flashlight; magnet|magnet; förstoringsglas|magnifying glass;
      kompass|compass*; kikare|binoculars*; kamera|camera; batteri|battery; glödlampa|light bulb/bulb;
      väckarklocka|alarm clock; tejp|sticky tape/tape; gem|paper clip*; blyertspenna|pencil/pen; suddgummi|eraser/rubber;
      linjal|ruler; häftapparat|stapler*; pensel|paintbrush/brush;
      hänglås|padlock/lock*; vattenkanna|watering can`],
    ['party', 'Högtider och fest', 'Holidays and parties', `
      julgran|christmas tree; påskägg|easter egg; midsommarstång|maypole/midsummer pole; födelsedagstårta|birthday cake;
      fyrverkeri|fireworks; pumpa|pumpkin/jack-o-lantern; julklapp|christmas present; tomteluva|santa hat/elf hat;
      ren|reindeer; pepparkaka|gingerbread/gingerbread man; luciakrona|lucia crown/candle crown; adventsljusstake|advent candlestick/advent candles*;
      påskkyckling|easter chick/chick; påskhare|easter bunny/easter hare; hjärta|heart; konfetti|confetti*;
      partyhatt|party hat; serpentin|streamer/streamers*; julstrumpa|christmas stocking/stocking; snölykta|snow lantern*;
      smällkaramell|cracker/christmas cracker*; flagga|flag; kräftor|crayfish*; maskeraddräkt|fancy dress/costume*;
      godispåse|sweet bag/candy bag/goodie bag; tårtljus|birthday candles/birthday candle;
      ballong|balloon/party balloon; present|present/gift/parcel`],
    ['body', 'Kroppen', 'The body', `
      hand|hand; fot|foot/feet; näsa|nose; öra|ear/ears; öga|eye/eyes; mun|mouth; tand|tooth/teeth; tunga|tongue;
      knä|knee; armbåge|elbow*; hår|hair; skägg|beard; mustasch|moustache/mustache; finger|finger/fingers; tumme|thumb;
      tå|toe/toes; arm|arm; ben|leg; hals|neck/throat*; mage|stomach/tummy/belly; navel|belly button/navel*;
      ögonbryn|eyebrow/eyebrows*; läppar|lips/lip; muskel/muskler|muscle/muscles*; skelett|skeleton; hjärna|brain*;
      dödskalle/skalle|skull*; fräknar|freckles*; fotspår/fotavtryck|footprint/footprints; fingeravtryck|fingerprint*;
      nagel/naglar|nail/nails/fingernail*; rumpa/stjärt|bottom/bum`],
    ['school', 'Skolan', 'School', `
      bok|book; skolväska|school bag/satchel; skolbänk/bänk|desk/school desk*; pennvässare|pencil sharpener/sharpener*;
      pennfodral/pennskrin|pencil case*; jordglob/glob|globe; karta|map*; passare|pair of compasses/compasses*;
      miniräknare|calculator*; lim/limstift|glue/glue stick; krita/kritor|crayon/crayons/chalk; mikroskop|microscope*;
      skolmatsal/matsal|canteen/dining hall/cafeteria*; gymnastiksal/idrottshall|gym/sports hall*; läxa|homework*;
      skolbuss|school bus; skolgård|schoolyard/school playground; alfabet|alphabet; bokstav|letter;
      siffra/siffror|number/digit/numbers; klassrum|classroom*; diplom|diploma/certificate*; provrör|test tube*;
      frågetecken|question mark*; plustecken/plus|plus sign/plus*; bokhylla|bookshelf/bookcase*; pussel|jigsaw puzzle/jigsaw/puzzle;
      matlåda|lunch box; vattenfärger/färglåda|paint box/watercolours/watercolors*; pappersflygplan|paper plane/paper aeroplane;
      skåp|locker*; studentmössa|student cap/graduation cap*`],
    ['space', 'Rymden', 'Space', `
      saturnus|saturn; jorden/jordklotet|the earth/earth; mars|mars*; satellit|satellite*; teleskop/stjärnkikare|telescope*;
      flygande tefat/tefat|flying saucer/ufo; svart hål|black hole*; meteorit/meteor|meteorite/meteor/asteroid*; galax|galaxy*;
      stjärnfall|shooting star/falling star; månlandare|moon lander/lunar lander*; månbil|moon buggy/moon rover/lunar rover*;
      rymdstation|space station*; rymddräkt|spacesuit; krater/månkrater|crater/moon crater*; solförmörkelse|solar eclipse/eclipse*;
      karlavagnen|big dipper/plough*; norrsken|northern lights/aurora; nedräkning|countdown*; fallskärm|parachute;
      halvmåne/månskära|crescent moon/half moon/crescent; solsystemet/solsystem|solar system; rymdhund|space dog;
      stjärnbild|constellation*; uppskjutning|rocket launch/launch/lift-off*; parabolantenn/parabol|satellite dish/dish*;
      solpanel/solcell|solar panel*; vintergatan|milky way*; tyngdlöshet|weightlessness/zero gravity*`],
    ['sea', 'Havet', 'The sea', `
      delfin|dolphin; sjöhäst|seahorse; manet|jellyfish; sjöstjärna|starfish; hummer|lobster*; fisk|fish;
      snäcka/snäckskal|seashell/shell; mussla|mussel/clam*; ankare|anchor; fiskenät/nät|fishing net/net*;
      metspö/fiskespö|fishing rod; livboj|lifebuoy/life ring/lifebelt; flytväst|life jacket; mås/fiskmås|seagull/gull;
      ratt/skeppsratt|ship's wheel/wheel*; åra/åror|oar/oars/paddle*; flotte|raft; simfötter|flippers/fins*;
      cyklop/dykmask|diving mask/goggles*; snorkel|snorkel*; surfbräda|surfboard; vattenskidor|water skis/water skiing*;
      tång/sjögräs|seaweed*; korallrev/korall|coral reef/coral*; isberg|iceberg; valross|walrus*; rocka|stingray/ray*;
      blåsfisk|pufferfish/blowfish*; pärla|pearl; piratflagga/sjörövarflagga|pirate flag/jolly roger; brygga|jetty/pier*;
      färja|ferry*; skeppsvrak/vrak|shipwreck/wreck*`],
  ];

  function splitAlts(s) {
    return s.split('/').map((x) => x.trim()).filter(Boolean);
  }

  const CATS = RAW.map(([id, sv, en, text]) => {
    const seen = new Set();
    const words = [];
    for (const item of text.split(';')) {
      const hard = item.trim().endsWith('*');
      const t = item.trim().replace(/\*$/, '');
      if (!t) continue;
      const [a, b] = t.split('|');
      const sva = splitAlts(a);
      const ena = splitAlts(b || a);
      if (seen.has(sva[0])) continue;
      seen.add(sva[0]);
      words.push([sva, ena, hard]);
    }
    return { id, sv, en, words };
  });

  // The host's own words, one a line or separated by commas; a slash adds
  // other words that count ("katt / kisse").
  function ownList(text) {
    return ownCount(text).list;
  }

  // The same with what was not kept of it, for the page to say: words of
  // more than OWN_LONG letters are cut, and those after the first OWN_MOST
  // are left out.
  const OWN_LONG = 30;
  const OWN_MOST = 300;
  function ownCount(text) {
    const out = [];
    const seen = new Set();
    let cut = 0;
    for (const item of String(text || '').split(/[\n,;]+/)) {
      const whole = splitAlts(item);
      const alts = whole.map((w) => w.slice(0, OWN_LONG));
      if (!alts.length) continue;
      const key = alts[0].toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(alts);
      if (whole.some((w) => w.length > OWN_LONG)) cut++;
    }
    return { list: out.slice(0, OWN_MOST), cut, over: Math.max(0, out.length - OWN_MOST) };
  }

  // A pick(rnd, used) for the match: a random category among the chosen
  // (the host's own words being one more), a random word in it not used
  // in this match yet; `recent` (folded words of earlier matches) are
  // taken only when nothing else is left. `easy`: of the game's own only
  // those without a star.
  function picker(lang, cats, own, recent, fold, easy) {
    const l = lang === 'en' ? 1 : 0;
    const f = fold || ((s) => s.toLowerCase());
    const pools = [];
    for (const c of CATS) {
      if (cats && !cats.includes(c.id)) continue;
      pools.push({ cat: lang === 'en' ? c.en : c.sv, catId: c.id, words: c.words.filter((w) => !(easy && w[2])).map((w) => w[l]) });
    }
    const mine = ownList(own);
    if (mine.length) pools.push({ cat: lang === 'en' ? 'Our own words' : 'Egna ord', catId: 'own', words: mine });
    const old = new Set(recent || []);
    return (rnd, used) => {
      const done = new Set(used || []);
      for (const avoidOld of [true, false]) {
        const open = pools
          .map((p) => ({ p, left: p.words.filter((w) => !done.has(f(w[0])) && !(avoidOld && old.has(f(w[0])))) }))
          .filter((x) => x.left.length);
        if (!open.length) continue;
        const { p, left } = open[Math.floor(rnd() * open.length)];
        const w = left[Math.floor(rnd() * left.length)];
        return { cat: p.cat, catId: p.catId, word: w[0], alts: w.slice(1) };
      }
      return null;
    };
  }

  // How many of the game's own words there are, or how many easy ones.
  function count(easy) {
    return CATS.reduce((n, c) => n + c.words.filter((w) => !(easy && w[2])).length, 0);
  }

  return { CATS, OWN_LONG, OWN_MOST, ownList, ownCount, picker, count };
})();

if (typeof module !== 'undefined') module.exports = CY_WORDS;
