/* ==========================================================================
   GRÖNSAKSLANDET: WHAT IS TOLD OF EACH SORT

     SEASON   [the months when it is harvested in Sweden, those when Swedish
              ones are still to be had from the store, a word more]; no months
              for what is not grown here to be sold
     FACTS    fact   what the seed packet says from the beginning
              more   what it says when somebody has tasted
              tip    a way to eat it that a child can like
     CARE     what to be careful with: a nut that small children can choke on,
              a fruit that changes a medicine, a mushroom from the wood
     WHY      why the page never proposes a sort (quiet in GR_VEG)

   Where each of them comes from is in SOURCES.md. The months are those that
   most of the season guides, growers and wholesalers there give; weather and
   latitude move them by weeks. Beans that are dried have none: they are to be
   had all year.

   Some tips say a thing for safety, and it is to stay: dried and fresh beans,
   mushrooms and sprouts are eaten cooked, beets as well, sugar peas are given
   a quick boil, ramsons are bought and not picked, and the leaves of rhubarb
   are no food. Hard nuts are ground, chopped or a smooth paste, never whole;
   grapes are cut for the small ones; linseed is in bread or crispbread, never
   crushed; frozen raspberries from abroad are boiled; berries are picked with
   somebody who knows them; and brazil nuts, hemp seeds, grapefruit and star
   fruit say for whom they are not. tests/test-veg.js asks for it.

   Pure. Node reads it in the tests.
   ========================================================================== */
(function (root) {
  'use strict';

  const ALL_YEAR = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const FROM_ABROAD = 'De flesta i butiken kommer från andra länder.';
  const A_FEW = 'Det odlas lite i svenska växthus. ' + FROM_ABROAD;

  const SEASON = {
    tomat: [[4, 5, 6, 7, 8, 9, 10], [], 'Växer i växthus.'],
    gurka: [[3, 4, 5, 6, 7, 8, 9, 10], [], 'Växer i växthus, och på sommaren även ute.'],
    rodpaprika: [[7, 8, 9], [], A_FEW],
    gulpaprika: [[7, 8, 9], [], A_FEW],
    gronpaprika: [[7, 8, 9], [], A_FEW],
    majs: [[8, 9, 10], []],
    zucchini: [[7, 8, 9, 10], []],
    aubergine: [[7, 8, 9, 10], [], A_FEW],
    avokado: [[], [], 'Avokado odlas inte i Sverige. Den kommer från varmare länder.'],
    pumpa: [[9, 10], [11, 12]],
    chili: [[8, 9, 10], [], 'Det odlas lite i svenska växthus.'],
    oliver: [[], [], 'Oliverna i butiken kommer från varmare länder.'],
    morot: [[6, 7, 8, 9, 10, 11], [12, 1, 2, 3, 4, 5]],
    rodbeta: [[6, 7, 8, 9, 10], [11, 12, 1, 2, 3, 4, 5]],
    gulbeta: [[6, 7, 8, 9, 10], [11, 12, 1, 2, 3]],
    polkabeta: [[6, 7, 8, 9, 10], [11, 12, 1, 2, 3]],
    radisa: [[5, 6, 7, 8, 9], []],
    palsternacka: [[7, 8, 9, 10, 11, 12], [1, 2, 3, 4, 5]],
    kalrot: [[7, 8, 9, 10, 11], [12, 1, 2, 3, 4]],
    rotselleri: [[8, 9, 10, 11], [12, 1, 2, 3, 4]],
    jordartskocka: [[9, 10, 11], [12, 1, 2, 3]],
    majrova: [[7, 8, 9, 10], []],
    svartrot: [[9, 10, 11], [12, 1, 2]],
    sotpotatis: [[9, 10], [], 'Den odlas lite i södra Sverige. ' + FROM_ABROAD],
    gronsallad: [ALL_YEAR, [], 'I kruka från växthus, och på sommaren från fälten.'],
    isbergssallad: [[5, 6, 7, 8, 9, 10], []],
    romansallad: [[5, 6, 7, 8, 9, 10], []],
    rosesallad: [[6, 7, 8, 9, 10], []],
    spenat: [[5, 6, 7, 8, 9], []],
    ruccola: [[5, 6, 7, 8, 9, 10], []],
    mangold: [[7, 8, 9, 10], []],
    krasse: [ALL_YEAR, [], 'Växer i växthus.'],
    nasslor: [[4, 5, 6], [], 'De växer vilda.'],
    gronkal: [[9, 10, 11, 12, 1, 2], []],
    svartkal: [[9, 10, 11, 12, 1], []],
    vitkal: [[6, 7, 8, 9, 10, 11], [12, 1, 2, 3]],
    rodkal: [[8, 9, 10, 11], [12, 1, 2, 3]],
    spetskal: [[6, 7, 8, 9, 10, 11], [12]],
    salladskal: [[6, 7, 8, 9, 10, 11], [12]],
    savojkal: [[9, 10, 11, 12], []],
    broccoli: [[6, 7, 8, 9, 10], []],
    blomkal: [[6, 7, 8, 9, 10, 11], []],
    romanesco: [[7, 8, 9, 10], []],
    brysselkal: [[9, 10, 11, 12, 1, 2], []],
    kalrabbi: [[6, 7, 8, 9, 10], [11, 12]],
    pakchoi: [[5, 6, 7, 8, 9, 10], []],
    arter: [[6, 7, 8, 9], [], 'Frysta svenska ärter finns hela året.'],
    sockerarter: [[6, 7, 8, 9], []],
    gronabonor: [[7, 8, 9], []],
    edamame: [[], [], 'Edamamebönorna i butiken kommer från andra länder och är oftast frysta.'],
    bondbonor: [[7, 8, 9], []],
    kidneybonor: [[], [], 'Kidneybönor växer på Öland. De skördas i september och torkas, så de finns hela året.'],
    vitabonor: [[], [], 'Vita bönor växer på Öland. De skördas i september och torkas, så de finns hela året.'],
    svartabonor: [[], [], 'Svarta bönor växer på Öland och i Skåne. De skördas i september och torkas, så de finns hela året.'],
    brunabonor: [[], [], 'Bruna bönor växer på Öland. De skördas i september och torkas, så de finns hela året.'],
    kikarter: [[], [], 'De flesta kikärter kommer från andra länder, men några växer på Öland. De torkas, så de finns hela året.'],
    linser: [[], [], 'De flesta linser kommer från andra länder, men några växer på Gotland och i Skåne. De torkas, så de finns hela året.'],
    gullok: [[6, 7, 8, 9], [10, 11, 12, 1, 2, 3, 4]],
    rodlok: [[6, 7, 8, 9], [10, 11, 12, 1, 2, 3, 4]],
    vitlok: [[6, 7, 8], [9, 10, 11, 12], FROM_ABROAD],
    purjolok: [[6, 7, 8, 9, 10, 11, 12], []],
    salladslok: [[5, 6, 7, 8], []],
    ramslok: [[4, 5], []],
    sparris: [[5, 6], []],
    selleri: [[7, 8, 9, 10], []],
    fankal: [[7, 8, 9, 10], []],
    kronartskocka: [[7, 8, 9, 10], [], FROM_ABROAD],
    rabarber: [[5, 6, 7, 8], []],
    groddar: [ALL_YEAR, [], 'Växer inomhus.'],
    champinjoner: [ALL_YEAR, [], 'Växer inomhus. ' + FROM_ABROAD],
    kantareller: [[7, 8, 9, 10], [], 'De växer vilda i skogen.'],
    orter: [ALL_YEAR, [], 'I kruka från växthus, och på sommaren även ute.'],

    apple: [[8, 9, 10], [11, 12, 1, 2, 3, 4, 5], 'Äpplen som plockas på hösten kan ligga i kalla lager och säljas långt in på våren.'],
    paron: [[8, 9, 10], [11, 12], 'De flesta päron i butiken kommer från andra länder, men på hösten finns det svenska.'],
    plommon: [[8, 9, 10], [], 'Det odlas bara lite plommon i Sverige, så passa på när de är mogna.'],
    katrinplommon: [[], [], 'Katrinplommon kommer mest från Chile. Det går åt ungefär tre kilo plommon till ett kilo katrinplommon.'],
    persika: [[], [], 'Persikor behöver mycket värme och kommer ofta från Spanien.'],
    nektarin: [[], [], 'Nektariner behöver mycket värme och kommer ofta från Spanien eller Italien.'],
    aprikos: [[], [], 'Aprikoser kommer ofta från Spanien eller Italien.'],
    apelsin: [[], [], 'Apelsiner kommer mest från Spanien, och de är som godast på vintern.'],
    clementin: [[], [], 'Clementiner kommer mest från Spanien, och det finns flest på vintern.'],
    citron: [[], [], 'Citroner kommer ofta från Spanien.'],
    lime: [[], [], 'Lime växer i varma länder och kommer ofta från Brasilien.'],
    grapefrukt: [[], [], 'Grapefrukt kommer från varma länder, till exempel Spanien och Sydafrika.'],
    pomelo: [[], [], 'Pomelo kommer ofta från Kina.'],
    vattenmelon: [[], [], 'Vattenmeloner kommer mest från Spanien, för de behöver mycket sol.'],
    honungsmelon: [[], [], 'Honungsmeloner kommer ofta från Spanien.'],
    natmelon: [[8, 9], [], 'Några få nätmeloner odlas i Sverige, men de flesta kommer från varmare länder som Spanien.'],
    vindruvor: [[], [], 'Druvorna i butiken kommer ofta från Italien eller Spanien, och svenska druvor blir mest vin.'],
    russin: [[], [], 'Russin kommer mest från USA och Turkiet, och druvorna får ofta torka i solen.'],
    banan: [[], [], 'Bananer växer i varma länder, och de flesta kommer från Ecuador.'],
    kiwi: [[], [], 'Kiwi kommer ofta från Italien, men minikiwi kan växa i svenska trädgårdar.'],
    mango: [[], [], 'Mango växer i varma länder, till exempel Brasilien och Peru.'],
    ananas: [[], [], 'Ananas växer i varma länder, och de flesta kommer från Costa Rica.'],
    granatapple: [[], [], 'Granatäpplen kommer från varma länder, till exempel Turkiet.'],
    fikon: [[], [], 'Fikon kommer ofta från Turkiet och Spanien, men det går att odla egna i en svensk trädgård.'],
    dadlar: [[], [], 'Dadlar växer på palmer i varma länder, till exempel Iran och Tunisien.'],
    passionsfrukt: [[], [], 'Passionsfrukt växer i varma länder och kommer ofta från Colombia.'],
    papaya: [[], [], 'Papaya växer i varma länder och kommer ofta från Brasilien.'],
    litchi: [[], [], 'Litchi växer i varma länder, till exempel på ön Madagaskar.'],
    kaki: [[], [], 'Kaki kommer mest från Spanien.'],
    physalis: [[], [], 'Physalis kommer ofta från Colombia i Sydamerika.'],
    drakfrukt: [[], [], 'Drakfrukt växer i varma länder, till exempel Vietnam.'],
    stjarnfrukt: [[], [], 'Stjärnfrukt växer i varma länder, till exempel Malaysia.'],
    blabar: [[7, 8, 9], [], 'Blåbär växer vilt i skogen, och frysta finns hela året.'],
    lingon: [[8, 9, 10], [], 'Lingon växer vilt i skogen, och de flesta plockas i september.'],
    hallon: [[7, 8, 9], [], 'Hallon växer både vilt och i odlingar, och frysta finns hela året.'],
    smultron: [[6, 7], [], 'Smultron växer vilt och säljs nästan aldrig i butiken.'],
    hjortron: [[7, 8], [], 'Hjortron växer vilt på myrar, mest i Norrland.'],
    tranbar: [[9, 10, 11], [], 'Tranbär växer vilt på myrar, men de i butiken kommer ofta från Nordamerika.'],
    bjornbar: [[8, 9], [], 'Björnbär växer vilt och odlas också, och frysta finns hela året.'],
    nypon: [[9, 10, 11], [], 'Nypon växer vilt på rosenbuskar, och nyponsoppa kan man äta hela året.'],
    jordgubbar: [[6, 7, 8, 9], [], 'Flest svenska jordgubbar finns i juni och juli, och frysta finns hela året.'],
    korsbar: [[7, 8], [], 'Det odlas bara lite körsbär i Sverige, men det finns körsbärsträd i många trädgårdar.'],
    svartavinbar: [[7, 8], [], 'Svarta vinbär odlas mest i norra Sverige, och frysta finns hela året.'],
    rodavinbar: [[7, 8], [], 'Röda vinbär växer i många trädgårdar.'],
    krusbar: [[7, 8], [], 'Krusbär växer i många trädgårdar.'],
    havtorn: [[8, 9, 10], [], 'Havtorn är sura orange bär som både växer vilt och odlas i Sverige.'],
    aronia: [[8, 9], [], 'Det odlas lite aronia i Sverige, och bären blir ofta saft.'],
    mandel: [[], [], 'Mandel kommer mest från USA.'],
    hasselnotter: [[9, 10], [], 'Hassel växer vilt i Sverige, men nötterna i butiken kommer mest från Turkiet. Fråga markägaren innan du plockar från busken.'],
    valnotter: [[], [], 'Valnötter kommer från andra länder, till exempel Kina, Chile och USA.'],
    cashewnotter: [[], [], 'Cashewnötter kommer ofta från Vietnam.'],
    jordnotter: [[], [], 'Jordnötter växer under jorden i varma länder, till exempel Argentina.'],
    pistagenotter: [[], [], 'Pistagenötter kommer ofta från USA.'],
    pekannotter: [[], [], 'Pekannötter kommer ofta från Sydafrika och USA.'],
    paranotter: [[], [], 'Paranötter kommer från Sydamerika, mest från Bolivia.'],
    macadamianotter: [[], [], 'Macadamianötter kommer ofta från Sydafrika.'],
    pinjenotter: [[], [], 'Pinjenötter kommer ofta från Kina.'],
    kastanjer: [[], [], 'Ätliga kastanjer kommer från varmare länder som Italien, och hästkastanjer får man inte äta.'],
    kokos: [[], [], 'Kokosnötter växer på palmer i varma länder, till exempel Filippinerna.'],
    solrosfron: [[], [], 'Solrosfrön i butiken kommer ofta från Bulgarien.'],
    pumpafron: [[], [], 'Pumpafrön i butiken kommer ofta från Kina eller Österrike.'],
    sesamfron: [[], [], 'Sesamfrön växer i varma länder och kommer ofta från Indien.'],
    linfron: [[8, 9], [], 'Linfrön odlas i Sverige, till exempel i Östergötland.'],
    chiafron: [[], [], 'Chia kommer från Mexiko och Guatemala. I dag odlas den också i Sydamerika.'],
    hampafron: [[9], [], 'Hampafrön odlas i Sverige, bland annat på Gotland och i Skåne, men en del kommer från andra länder.'],
    vallmofron: [[], [], 'Vallmofröna i butiken kommer från andra länder, till exempel Tjeckien.'],
  };

  const FACTS = {
    tomat: {
      fact: 'I svenska växthus jobbar humlor. De biter sig fast i tomatblomman och skakar loss pollenet.',
      more: 'Förr hette tomaten kärleksäpple på svenska. År 1903 kunde man köpa frön till 16 sorter.',
      tip: 'Dela små tomater i klyftor och lägg dem på en ostmacka.' },
    gurka: {
      fact: 'År 2022 växte en gurka i England till 113 centimeter. Så lång är ungefär en femåring.',
      more: 'Gurkan är ett bär, och den är släkt med både melonen och pumpan.',
      tip: 'Skär i stavar och doppa i en kall yoghurtsås.' },
    rodpaprika: {
      fact: 'Om hönor får röd paprika i maten blir äggulorna mer orange.',
      more: 'Columbus tyckte att chilin var stark som peppar. Därför heter paprika pepper på engelska.',
      tip: 'Skär i båtar och fyll dem med färskost.' },
    gulpaprika: {
      fact: 'När Livsmedelsverket mätte C-vitamin i grönsaker vann gul paprika. Röd kom tvåa.',
      more: 'Den milda gula paprikan och den starka jalapeñon är samma sorts växt.',
      tip: 'Skär i ringar och stek ett ägg i varje ring.' },
    gronpaprika: {
      fact: 'Grön paprika är plockad omogen. Fick den sitta kvar skulle den bli röd, gul eller orange.',
      more: 'Näsan är expert på grön paprika. Doftämnet känns fast det är utspätt en miljard gånger.',
      tip: 'Fyll paprikan med kokt ris, tomatsås och ost. Baka i ugnen tills den är mjuk.' },
    majs: {
      fact: 'Räkna raderna på en majskolv. Det blir nästan alltid ett jämnt antal.',
      more: 'Majs är ett gräs, precis som det i gräsmattan. Men majsen kan bli fyra meter hög.',
      tip: 'Koka kolven, låt den svalna lite och gnag som en bäver.' },
    zucchini: {
      fact: 'Zucchini betyder små pumpor på italienska. Och den är faktiskt en sorts pumpa.',
      more: 'I Italien växte en zucchini till nästan två och en halv meter.',
      tip: 'Skala långa band med potatisskalaren och blanda i spagettin.' },
    aubergine: {
      fact: 'Auberginen kallas också äggplanta, för det finns vita sorter som ser ut som hönsägg.',
      more: 'Auberginen är släkt med både tomaten och potatisen.',
      tip: 'Skiva, pensla med olja och grädda i ugnen som minipizzor med tomatsås och ost.' },
    avokado: {
      fact: 'Avokadons blommor öppnar sig två gånger: första dagen är de honor, andra dagen hanar.',
      more: 'Avokadon är släkt med kanelen i bullarna. Båda kommer från träd i samma växtfamilj.',
      tip: 'Mosa på en macka och pressa över lite citron.' },
    pumpa: {
      fact: 'År 2026 vägde en pumpa i USA 1 431 kilo. Det är ungefär lika mycket som två kor.',
      more: 'Förr gjordes halloweenlyktor av rovor på Irland. Det var i Amerika man bytte till pumpor.',
      tip: 'Rosta klyftor i ugnen tills de blir mjuka och söta.' },
    chili: {
      fact: 'Chili är inte varm på riktigt. Den lurar hjärnan att tro att munnen brinner.',
      more: 'Fåglar bryr sig inte om att vild chili är stark. De äter den och bajsar ut fröna.',
      tip: 'Låt en vuxen hacka lite mild chili till tacosåsen. Tvätta händerna efteråt!' },
    oliver: {
      fact: 'Gröna oliver är omogna. Får de hänga kvar på trädet blir de mörka, nästan svarta.',
      more: 'På månen ligger en liten olivkvist av guld. Astronauter lämnade den där 1969 som en fredshälsning.',
      tip: 'Skiva urkärnade oliver och blanda dem i pastan med lite ost.' },

    morot: {
      fact: 'De första odlade morötterna var lila och gula. Orange morötter kom flera hundra år senare.',
      more: 'Får en morot växa ett år till slår den ut i blom. Sedan kniper blomman ihop sig som ett fågelbo.',
      tip: 'Riv en morot och blanda med russin och lite apelsinjuice.' },
    rodbeta: {
      fact: 'Rödbetor doftar lite jord, av samma ämne som gör att det luktar så gott när det regnar på torr mark.',
      more: 'Av rödbetor gör man röd färg som får användas i glass, läsk och tuggummi.',
      tip: 'Baka betan hel i ugnen, dra av skalet och smula över lite fetaost.' },
    gulbeta: {
      fact: 'Gulbetan är en beta som inte kan göra rött. Därför är det bara den gula färgen som syns.',
      more: 'Gulbeta, mangold och sockerbeta ser olika ut men är samma art. Av sockerbetan gör man socker.',
      tip: 'Koka, skiva och lägg på smörgåsen. Den färgar inte fingrarna röda.' },
    polkabeta: {
      fact: 'Polkabetans röda och vita ränder försvinner i grytan. Kokar man den blir den rosa.',
      more: 'Betor har ringar inuti, nästan som träd. Trädet gör en ring om året, men betan gör många på en sommar.',
      tip: 'Baka betan hel i ugnen, skiva den och lägg de rosa skivorna på salladen.' },
    radisa: {
      fact: 'Ordet rädisa kommer av latinets ord för rot. Men den runda kulan är mest en tjock bit stjälk.',
      more: 'Den 23 december varje år tävlar folk i Oaxaca i Mexiko om vem som snidar finast figurer av rädisor.',
      tip: 'Skiva tunt och lägg på en smörgås med färskost.' },
    palsternacka: {
      fact: 'I kall jord börjar palsternackan göra socker. Därför smakar den sötare efter frosten.',
      more: 'År 2017 mättes en palsternacka i England till 6,55 meter. Den var längre än en vanlig bil.',
      tip: 'Skär i stavar och rosta i ugnen tills de är gyllene som pommes frites.' },
    kalrot: {
      fact: 'I England heter kålrot swede, alltså svensk. I USA säger man rutabaga, efter västgötarnas rotabagge.',
      more: 'Kålrot och raps är samma art. Den blev till när släktingar till kål och rova korsades.',
      tip: 'Skär i stavar och ät dem råa. De är krispiga och lite söta. Riv den till små barn.' },
    rotselleri: {
      fact: 'Rotselleri och blekselleri är samma art. På den ena äter man knölen, på den andra stjälkarna.',
      more: 'Selleri kan växa vilt vid havet. I Sverige är den så ovanlig att man har räknat plantorna.',
      tip: 'Riv fint och blanda med rivet äpple och lite yoghurt.' },
    jordartskocka: {
      fact: 'Jordärtskockan är en sorts solros. Den kan bli tre meter hög och får gula blommor.',
      more: 'På engelska heter den Jerusalem artichoke, men den kommer från Nordamerika.',
      tip: 'Skiva tunt och rosta i ugnen till små chips.' },
    majrova: {
      fact: 'På Irland karvade man förr sina halloweenlyktor av rovor och kålrötter, inte av pumpor.',
      more: 'Majrova, salladskål och pak choi är samma art. På majrovan äter man roten, på de andra bladen.',
      tip: 'Skala, skär i klyftor och ät rå som ett krispigt äpple. Riv den till små barn.' },
    svartrot: {
      fact: 'Förr kallades svartroten ormemörda. I Spanien trodde man att den hjälpte mot ormbett.',
      more: 'Skalet är nästan svart, men inuti är svartroten vit. Den har en klibbig saft som ser ut som mjölk.',
      tip: 'Koka mjuk, dra av det svarta skalet och ät med smält smör.' },
    sotpotatis: {
      fact: 'Sötpotatisen är knappt släkt med potatis. Den är släkt med åkervindan och får blommor som små trattar.',
      more: 'År 2025 gav en enda sötpotatisplanta i Schweiz en klunga på 43 kilo. Så mycket väger ungefär 40 liter mjölk.',
      tip: 'Skär i klyftor och rosta i ugnen tills kanterna blir krispiga.' },

    gronsallad: {
      fact: 'Förr kallades sallad också laktuk, efter latinets ord för mjölk. Bryter man stjälken kommer vit saft.',
      more: 'Låter man salladen blomma får den gula blommor och frön som flyger, precis som maskrosen.',
      tip: 'Rulla in ost och gurka i ett stort salladsblad.' },
    isbergssallad: {
      fact: 'På 1920-talet åkte isbergssallad tåg genom USA, packad i is.',
      more: 'Isbergssallad är nästan bara vatten. Det är vattnet som gör bladen så spända och krispiga.',
      tip: 'Använd ett krispigt blad som tacoskal och fyll det med det du gillar.' },
    romansallad: {
      fact: 'År 2015 åt astronauter romansallad som de hade odlat i rymden. En av dem lade den på sin hamburgare.',
      more: 'Caesarsallad görs på romansallad. Namnet kommer från krögaren Caesar Cardini, inte från kejsaren.',
      tip: 'Fyll de långa bladen som små båtar med ost eller en god röra.' },
    rosesallad: {
      fact: 'Rosésallad är samma art som cikorian, den blå blomman som växer i vägkanten.',
      more: 'I Italien får en sorts rosésallad stå i mörker med rötterna i källvatten. Då blir den krispig.',
      tip: 'Blanda några strimlor med söta apelsinbitar.' },
    spenat: {
      fact: 'I staden Crystal City i Texas står en staty av Karl-Alfred, sjömannen som äter spenat.',
      more: 'Spenatplantor kan vara hanar eller honor, ungefär som djur.',
      tip: 'Mixa en näve i pannkakssmeten så blir pannkakorna gröna.' },
    ruccola: {
      fact: 'En miljon ruccolafrön har varit i rymden. Sedan fick skolbarn i Storbritannien odla dem.',
      more: 'På svenska heter ruccola egentligen senapskål, och den är släkt med rädisan.',
      tip: 'Strö en näve över pizzan när den kommer ut ur ugnen.' },
    mangold: {
      fact: 'Mangold är en sorts beta, precis som rödbetan. Men på mangolden är det bladen man äter.',
      more: 'Mangoldens stjälkar kan vara vita, gula, orange, rosa eller röda. Några är till och med randiga.',
      tip: 'Stek strimlade blad och stjälkar i smör och lägg i en omelett.' },
    krasse: {
      fact: 'Krasse växer på fönsterbrädan och går att äta efter en vecka eller två.',
      more: 'Greken Xenofon skrev för 2 400 år sedan att pojkar i Persien tog med bröd och krasse till skolan.',
      tip: 'Klipp över en macka med ägg eller färskost.' },
    nasslor: {
      fact: 'Nässlans hår är som pyttesmå sprutor. Rör man dem går spetsen av, och då bränns det.',
      more: 'Av nässlor kan man göra tyg. Det gjorde man i Europa redan för 2 800 år sedan.',
      tip: 'Plocka späda nässlor med handskar. Förväll och mixa dem till en len, grön soppa.' },

    gronkal: {
      fact: 'Kyla gör grönkålen sötare. Den kan klara ner till ungefär 15 minusgrader.',
      more: 'Grönkål, broccoli, blomkål och brysselkål är samma art, fast de ser så olika ut.',
      tip: 'Riv bladen i bitar, gnid in lite olja och rosta dem till chips i ugnen.' },
    svartkal: {
      fact: 'På engelska kallas svartkål ibland dinosauriekål, för att bladen är så knottriga.',
      more: 'Svartkål är en sorts grönkål från Toscana i Italien. Där har den odlats sedan 1700-talet.',
      tip: 'Strimla bladen och låt dem koka med i en tomatsoppa eller pastasås.' },
    vitkal: {
      fact: 'Kålhuvudet är växtens matsäck. Får det stå kvar kan växten blomma året därpå.',
      more: 'Ett kålhuvud i Alaska vägde nästan 63 kilo år 2012. Så mycket kan ett får väga.',
      tip: 'Strimla fint och blanda med riven morot, äpple och lite yoghurt.' },
    rodkal: {
      fact: 'Rödkål kan byta färg. Med ättika i kokvattnet blir den klarröd, i kalkrikt vatten blir den blå.',
      more: 'I södra Tyskland och Österrike säger många Blaukraut om rödkål, och det betyder blåkål.',
      tip: 'Skiva tunt och pressa över lite citron till en krispig, rosa sallad.' },
    spetskal: {
      fact: 'Förr kallades den sockertoppskål. Socker såldes då i spetsiga toppar med samma form.',
      more: 'På en kålfest i Tyskland 2024 åkte skolbarn ikapp på jätteskidor med hjul, lastade med spetskål.',
      tip: 'Skär i klyftor, stek dem i smör och strö över lite ost.' },
    salladskal: {
      fact: 'I Korea syras salladskål till kimchi. Förr grävde man ner krukorna i jorden för att få lagom temperatur.',
      more: 'Salladskål och majrova är samma art. Den ena odlades fram för bladen, den andra för roten.',
      tip: 'Blanda tunna strimlor med apelsin eller ananas till en krispig sallad.' },
    savojkal: {
      fact: 'Savojkål har fått sitt namn efter Savojen i Alperna. Förr kunde den heta sofiekål på svenska.',
      more: 'Savojkålen tål kyla och kan stå ute långt in på hösten. Smaken är mild och lite söt.',
      tip: 'Rulla in ris och stekt färs i ett mjukkokt blad, som ett litet paket.' },
    broccoli: {
      fact: 'Broccoli är en bukett av blomknoppar. Får de stå kvar slår de ut i gula blommor.',
      more: 'Namnet är italienska och betyder små skott. Redan romarna åt kålens späda blomskott för 2 000 år sedan.',
      tip: 'Doppa kokta buketter i dipp och lek att du är en jätte som äter små träd.' },
    blomkal: {
      fact: 'Bladen runt blomkålen skymmer solen och håller huvudet vitt. I stark sol blir det lätt gulaktigt.',
      more: 'En blomkål från England slog världsrekord år 2014. Den vägde över 27 kilo.',
      tip: 'Rosta små buketter i ugnen med olja och lite salt tills de blir gyllene.' },
    romanesco: {
      fact: 'Titta noga. Varje liten topp är byggd av ännu mindre toppar med samma form som hela huvudet.',
      more: 'Varje knopp försöker bli en blomma men blir nya knoppar i stället, om och om igen. Det visade forskare 2021.',
      tip: 'Koka kort så att topparna håller formen och ät med lite smör och salt.' },
    brysselkal: {
      fact: 'Brysselkål växer som små knoppar runt en hög stjälk. Stjälken kan bli en meter hög.',
      more: 'Förr smakade brysselkål bittrare. På 1990-talet fick en holländsk forskare fram mildare sorter.',
      tip: 'Halvera och rosta i ugnen med olja tills de blir bruna och söta.' },
    kalrabbi: {
      fact: 'Kålrabbi ser ut som en rot men är en stjälk. Den sväller till en boll ovanför jorden.',
      more: 'År 2024 vägde en kålrabbi i England 47 kilo. Det var världsrekord.',
      tip: 'Skala, skär i stavar och ät dem råa med dipp. Riv den till små barn.' },
    pakchoi: {
      fact: 'En astronaut har odlat pak choi på rymdstationen och ätit den med soja och vitlök.',
      more: 'På ett museum i Taiwan finns en berömd kål som är snidad i jade, en grön sten. På den sitter en gräshoppa.',
      tip: 'Stek snabbt i pannan med lite soja och ät med nudlar.' },

    arter: {
      fact: 'Munken Gregor Mendel korsade ärter i klosterträdgården. Så kom han på hur färg och form går i arv.',
      more: 'En ärtplanta kan klättra över tre meter högt. Den håller sig fast med tunna klängen.',
      tip: 'Mosa kokta ärter med potatis och lite smör så blir potatismoset grönt.' },
    sockerarter: {
      fact: 'Vanliga ärtskidor har en seg hinna inuti. Sockerärten saknar den, så hela skidan går att äta.',
      more: 'På franska kan de heta mange-tout. Det betyder ungefär ät allt, för man äter skidan också.',
      tip: 'Koka dem hastigt, skölj kallt och ät dem som krispiga snacks med en god dipp.' },
    gronabonor: {
      fact: 'Det finns lila sorter som blir gröna i kastrullen. Den gröna färgen fanns där hela tiden, under den lila.',
      more: 'Haricots verts är samma art som bruna och vita bönor, men skidan plockas innan bönorna har mognat.',
      tip: 'Koka dem mjuka, strö på lite salt och ät dem med fingrarna som pommes frites.' },
    edamame: {
      fact: 'Edamame är japanska och betyder ungefär böna på kvist. På kinesiska heter den hårig böna.',
      more: 'Tofu, sojasås och edamame kommer alla från sojabönan. Edamame plockas medan bönan är grön.',
      tip: 'Koka baljorna, strö på lite salt, tryck ut bönorna och ät dem en i taget.' },
    bondbonor: {
      fact: 'I Frankrike bakade man förr in en bondböna i trettondagskakan. Den som hittade bönan fick vara kung.',
      more: 'Bondbönan är en sorts vicker. Den är släkt med den blålila kråkvickern på ängen.',
      tip: 'Kläm ut kokta bönor ur skalet och mosa dem till en röra på bröd.' },
    kidneybonor: {
      fact: 'Kidney är engelska och betyder njure. Bönan har fått sitt namn för att den ser ut som en liten njure.',
      more: 'I New Orleans äter många röda bönor och ris på måndagar. Förr kokade grytan medan man tvättade kläder.',
      tip: 'Blanda färdigkokta bönor med majs och tomat och fyll en taco.' },
    vitabonor: {
      fact: 'I USA kallas små vita bönor navy beans, flottans bönor. Sjömännen åt dem på 1800-talet.',
      more: 'Bönor som de här kommer från Amerika, där de har odlats i flera tusen år. Till Europa kom de på 1500-talet.',
      tip: 'Värm färdigkokta bönor i tomatsås och ät dem på rostat bröd.' },
    svartabonor: {
      fact: 'I Costa Rica äter många ris med svarta bönor till frukost. Rätten heter gallo pinto, prickig tupp.',
      more: 'Bönorna är svarta, men plantan de växer på har lila blommor.',
      tip: 'Lägg färdigkokta bönor och ost i en tortilla och värm i stekpannan.' },
    brunabonor: {
      fact: 'Bruna bönor från Öland har namn som i en skolklass: Karin, Katja, Bonita och Stella.',
      more: 'Höstsolen på Öland gör bönan guldbrun. Regnar det mycket blir den gråare och mörkare.',
      tip: 'Värm färdigkokta bruna bönor och ät dem med stekt potatis.' },
    kikarter: {
      fact: 'Vrid och vänd på en kikärta. Den har samma form som huvudet på en liten bagge.',
      more: 'Romaren Ciceros namn kommer av kikärta. En gammal släkting sägs ha haft en skåra i näsan, som ärtan har.',
      tip: 'Mixa kokta kikärter med olja och citron till hummus att doppa bröd i.' },
    linser: {
      fact: 'Linsen i en kikare har fått sitt namn efter linsen man äter. De har samma form.',
      more: 'I varje linsskida ligger bara ett eller två frön. Redan på stenåldern kände man till linser.',
      tip: 'Låt röda linser koka mjuka i tomatsås och häll över pasta.' },

    gullok: {
      fact: 'När man skär i en lök bildas en gas som svider i ögonen. Så försvarar sig löken mot insekter.',
      more: 'Med skal från gul lök kan man färga både garn och påskägg. De blir orange eller rödbruna.',
      tip: 'Stek länge på svag värme tills löken blir brun och söt. Lägg den på en varm macka.' },
    rodlok: {
      fact: 'Rödlök kan byta färg. Med något surt blir den rödare, men i en omelett kan den bli blågrön.',
      more: 'I skolan tittar man ofta på lök i mikroskop. Cellerna i den tunna hinnan är stora och lätta att se.',
      tip: 'Lägg tunna ringar i 1-2-3-lag tills de blir rosa, och strö dem på tacon.' },
    vitlok: {
      fact: 'En hel vitlök luktar inte så mycket. Den starka doften bildas först när man krossar eller skär den.',
      more: 'Stick ner en vitlöksklyfta i jorden på hösten. Till sommaren har den blivit en hel ny vitlök.',
      tip: 'Rosta hela klyftor i ugnen tills de är mjuka och söta. Bred dem på bröd.' },
    purjolok: {
      fact: 'I Wales är purjolöken en symbol för landet. Den 1 mars bär många en purjolök eller påsklilja på jackan.',
      more: 'Purjolökens vita skaft är ingen stjälk. Det är många blad som ligger tätt runt varandra.',
      tip: 'Strimla fint, stek mjuk i smör och rör ner i pastan.' },
    salladslok: {
      fact: 'Salladslök kan växa ut igen. Ställ den vita delen med rötter i lite vatten, så kommer nya blad.',
      more: 'Salladslökens blad är ihåliga som sugrör. Klipp av ett och kika in.',
      tip: 'Klipp med sax över tacos, nudlar eller omelett.' },
    ramslok: {
      fact: 'När ramslökens blad växer vrider de sig ett halvt varv, så att baksidan hamnar uppåt.',
      more: 'Ramslökens latinska namn betyder ungefär björnlök. Förr sa man att björnen åt den efter vintersömnen.',
      tip: 'Mixa köpt ramslök med olja och ost till grön pesto, och rör ner den i pastan.' },

    sparris: {
      fact: 'Vit sparris är vit för att den har vuxit under jorden. I solljus börjar den bli grön.',
      more: 'På en enda dag kan en sparris växa fem centimeter, ungefär så långt som ett lillfinger.',
      tip: 'Rosta i ugnen med lite olja och ost, och ät med fingrarna.' },
    selleri: {
      fact: 'Ställ en selleristjälk i vatten med karamellfärg. Efter några dagar har färgen klättrat upp i bladen.',
      more: 'Den som vann i Nemea i antikens Grekland fick en krans av vild selleri i stället för medalj.',
      tip: 'Fyll rännan i stjälken med färskost och lägg russin på rad, som myror på en stock.' },
    fankal: {
      fact: 'Maratonloppet har sitt namn efter Marathon i Grekland, och Marathon betyder platsen med mycket fänkål.',
      more: 'Fänkålens knöl är ingen lök. Det är bladskaft som har blivit tjocka nertill och ligger omlott.',
      tip: 'Skiva supertunt och ät rå med apelsin. Den smakar lite som lakrits.' },
    kronartskocka: {
      fact: 'Det man äter på kronärtskockan är en blomknopp. Får den sitta kvar blir den en stor lila blomma.',
      more: 'En del människor tycker att vatten smakar sött när de nyss har ätit kronärtskocka.',
      tip: 'Koka mjuk. Doppa bladen i smält smör och dra av det mjuka med tänderna.' },
    rabarber: {
      fact: 'I Yorkshire i England växer rabarber i mörka skjul. Där skördas den i skenet av levande ljus.',
      more: 'Rabarber blir till paj och kräm som en frukt, men den är en grönsak. Vi äter bladens långa skaft.',
      tip: 'Koka stjälkarna till kräm och ät med mjölk. Bladen ska aldrig ätas.' },
    groddar: {
      fact: 'Böngroddar får växa i mörker, och därför är de så bleka. I ljuset hade de blivit gröna.',
      more: 'Alfalfa är samma växt som blålusern, som bönder odlar till foder åt sina djur.',
      tip: 'Stek böngroddar tills de är rykande heta, med nudlar och lite soja.' },
    champinjoner: {
      fact: 'Portabello är ingen egen svamp. Det är en brun champinjon som har fått växa sig stor.',
      more: 'Svampar är inga växter. En champinjon är närmare släkt med dig än med en morot.',
      tip: 'Stek skivorna gyllene i smör och lägg dem på en varm macka.' },
    kantareller: {
      fact: 'Kantarell betyder liten bägare. Titta på svampen från sidan, så ser du varför.',
      more: 'Kantareller är svåra att odla, för de lever ihop med träden. De byter mat med trädens rötter.',
      tip: 'Stek dem länge i smör och lägg dem på rostat bröd med lite salt.' },
    orter: {
      fact: 'Basilika har ett kungligt namn. Det kommer av ett grekiskt ord som betyder just kunglig.',
      more: 'Vild gräslök finns på fler ställen i världen än någon annan lök. I Norden växer den mest vid kusten.',
      tip: 'Klipp gräslök och dill över potatis, ägg eller smörgås.' },

    apple: {
      fact: 'Äpplets vilda förfader växer i bergen i Centralasien, bland annat i Kazakstan.',
      more: 'Sår man en kärna från ett rött äpple kan trädet ge helt andra äpplen. Varje kärna är som ett nytt syskon.',
      tip: 'Skär i tunna klyftor och doppa i yoghurt med lite kanel.' },
    paron: {
      fact: 'Lägg ett hårt päron bredvid en banan. Bananen släpper ut en gas som får päronet att mogna.',
      more: 'Trä från päronträd är fint att snida i. Det blir möbler, slevar och instrument som man blåser i.',
      tip: 'Skiva ett moget päron och lägg det på en ostmacka.' },
    plommon: {
      fact: 'Det blågrå på plommonet är ett tunt lager vax. Gnugga lite, så ser du den mörka färgen under.',
      more: 'Krikon är små, runda plommon som oftast är blå. Mirabeller är små, gula och söta krikon.',
      tip: 'Dela, ta bort kärnan och lägg bitarna i fil eller yoghurt.' },
    katrinplommon: {
      fact: 'Katrinplommon är torkade plommon. De har troligen fått sitt namn efter ett helgon som hette Katarina.',
      more: 'Ett annat namn är sviskon. I Kalle Anka finns det en medlem av Björnligan som älskar sviskon.',
      tip: 'Köp urkärnade, skär dem i små bitar och lägg i gröten. Äter man många kan magen bli lös.' },
    persika: {
      fact: 'Förr trodde man att persikan kom från Persien. Därför heter den så. Men den kommer från Kina.',
      more: 'Persikan hör till samma släkte som mandeln. Det gör också häggen, med sina vita blommor.',
      tip: 'Kärna ur, skär i klyftor och ät med en klick vaniljyoghurt.' },
    nektarin: {
      fact: 'Nektarinen är en persika utan ludd. Ibland växer det nektariner på ett vanligt persikoträd.',
      more: 'Ordet nektarin kommer av nektar, som var gudarnas dryck i de gamla grekiska sagorna.',
      tip: 'Skär i klyftor runt kärnan och blanda med färska hallon i en skål.' },
    aprikos: {
      fact: 'Astronauterna på Apollo 15 åt aprikosstänger på månen. Stängerna satt inne i hjälmen, nära munnen.',
      more: 'Ordet aprikos har rest genom latin, grekiska och arabiska. Från början betydde det tidigt mogen.',
      tip: 'Klipp torkade aprikoser i små bitar och strö dem på gröten.' },
    apelsin: {
      fact: 'Ordet apelsin betyder äpple från Kina. Det kom till svenskan från tyskan och holländskan.',
      more: 'I riktigt varma länder kan en apelsin vara alldeles grön fast den är mogen.',
      tip: 'Skär apelsinen i båtar med skalet kvar. Bit i en båt, så får du ett orange leende.' },
    clementin: {
      fact: 'Clementinen har fått sitt namn efter broder Clément, som skötte fruktträden vid ett barnhem i Algeriet.',
      more: 'Räkna klyftorna i en clementin. Det brukar bli någonstans mellan sju och fjorton.',
      tip: 'Skala, dela i klyftor och lägg dem som en sol på tallriken.' },
    citron: {
      fact: 'Citronsaft kan bli osynligt bläck. Skriften syns först när en vuxen värmer pappret.',
      more: 'I Menton i Frankrike bygger man jättefigurer av citroner och apelsiner. Det går åt mer än hundra ton frukt.',
      tip: 'Pressa lite citron i vatten med is och några skivor gurka.' },
    lime: {
      fact: 'Limen i butiken är oftast plockad grön. Får den mogna klart på trädet kan den bli gul.',
      more: 'Brittiska sjömän fick limesaft ombord på fartygen. Därför kallas britter ibland för limeys.',
      tip: 'Pressa lime över mango eller melon och smaka hur det blir.' },
    grapefrukt: {
      fact: 'Grapefrukten kom till av en slump på ön Barbados, när en apelsin och en pomelo korsades.',
      more: 'Grape är engelska och betyder vindruva. Namnet kommer kanske av att frukterna hänger i klasar, som druvor.',
      tip: 'Skala, ta bort de beska hinnorna och blanda med apelsin.' },
    pomelo: {
      fact: 'Pomelon är den största citrusfrukten. De allra största blir bredare än en fotboll.',
      more: 'På månfesten i Taiwan brukar barn få ha pomeloskal som hatt.',
      tip: 'Skala tjockt, dra av hinnorna och ät de saftiga bitarna med fingrarna.' },
    vattenmelon: {
      fact: 'I Japan finns fyrkantiga vattenmeloner. De växer i en låda och får samma form som den.',
      more: 'År 2013 vägde en vattenmelon i USA 159 kilo. Så mycket kan en lejonhona väga.',
      tip: 'Tryck ut stjärnor med en pepparkaksform och ät dem riktigt kalla.' },
    honungsmelon: {
      fact: 'Honungsmelonen är närmare släkt med gurkan än med vattenmelonen.',
      more: 'I Kina kallas honungsmelonen ibland Wallace, efter en amerikansk politiker som sägs ha kommit dit med frön.',
      tip: 'Skär i tärningar och ät dem kalla med lite limesaft över.' },
    natmelon: {
      fact: 'Nätet på skalet är som sårskorpor. Skalet spricker när melonen växer, och sprickorna läker.',
      more: 'Cantaloupen är en släkting till nätmelonen. Den fick troligen sitt namn efter Cantalupo, en plats i Italien.',
      tip: 'Gröp ur en halv melon med sked och fyll den med yoghurt och färska bär.' },
    vindruvor: {
      fact: 'Vid slottet Hampton Court i England växer en vinranka som är över 250 år. Den ger druvor än i dag.',
      more: 'Vinrankans blad går också att äta. Man lindar dem runt en fyllning och kallar det dolma.',
      tip: 'Dela druvorna på längden, i fyra bitar till små barn. Ät dem gärna med ost.' },
    russin: {
      fact: 'Russin är torkade vindruvor. Det går åt mer än fyra kilo druvor till ett kilo russin.',
      more: 'Lägg några russin i bubbelvatten, så dansar de. Bubblor lyfter dem, och när bubblorna spricker sjunker de.',
      tip: 'Koka russin i gröten, så blir de runda och mjuka igen.' },
    banan: {
      fact: 'Under en UV-lampa lyser en mogen, gul banan blått. Det upptäckte forskare år 2008.',
      more: 'Bananplantan ser ut som ett träd men är en jättestor ört. Stammen är blad som ligger tätt runt varandra.',
      tip: 'Skiva, frys in bitarna och mixa dem till en len glass.' },
    kiwi: {
      fact: 'Förr hette kiwin kinesiskt krusbär. År 1959 började en firma i Nya Zeeland kalla den kiwifrukt.',
      more: 'Kiwin växer på en klätterväxt som kan ta sig högt upp i träden. De unga skotten har röda hår.',
      tip: 'Dela kiwin på mitten och ät den med sked, som ett ägg i äggkopp.' },
    mango: {
      fact: 'Mangon är släkt med cashewnöten och pistagenöten. De hör till samma växtfamilj.',
      more: 'Mangoträdets nya blad är ofta rosa eller vinröda. Sedan blir de mörkgröna.',
      tip: 'Skär rutor i en mangohalva och tryck upp den underifrån, så får du en igelkott att äta.' },
    ananas: {
      fact: 'Ananasen är många små bär som har vuxit ihop. De kommer från över hundra blommor på samma stjälk.',
      more: 'Gelé med färsk ananas stelnar inte. Ananasen har ett ämne som klipper sönder gelatinet.',
      tip: 'Stek ananasskivor i pannan tills de blir gyllene, och ät dem varma.' },
    granatapple: {
      fact: 'I ett granatäpple kan det ligga flera hundra kärnor. Var och en har sitt eget saftiga hölje.',
      more: 'Den röda ädelstenen granat kan ha fått sitt namn efter granatäpplets glänsande röda kärnor.',
      tip: 'Strö de röda kärnorna över yoghurt eller gröt. De är saftiga och knastrar.' },
    fikon: {
      fact: 'Fikonträdet blommar i hemlighet. De små blommorna sitter gömda på insidan av fikonet.',
      more: 'Fikonträdet hör till samma släkte som benjaminfikusen, krukväxten som finns i många svenska hem.',
      tip: 'Skiva färska eller torkade fikon och lägg dem på en ostmacka.' },
    dadlar: {
      fact: 'Ordet dadel kommer från ett grekiskt ord som också betyder finger.',
      more: 'År 2005 fick forskare en 2 000 år gammal dadelkärna att gro. Palmen fick heta Metusalem.',
      tip: 'Dela på längden, ta bort kärnan och fyll dadeln med färskost.' },
    passionsfrukt: {
      fact: 'Passion kan betyda lidande. Spanska missionärer tyckte att blomman hade en törnekrona, som Jesus.',
      more: 'Några av passionsfruktens släktingar har låtsasägg på bladen. Då lägger fjärilar ofta äggen någon annanstans.',
      tip: 'Dela på mitten och gröp ur med sked, eller häll allt över vaniljyoghurt.' },
    papaya: {
      fact: 'Papayan är avlägset släkt med kål, senap och rädisor. De hör till samma ordning i växtriket.',
      more: 'Papayan är en ört, precis som bananen, fast den kan bli tio meter hög.',
      tip: 'Skrapa bort kärnorna, skär i bitar och pressa över lite lime.' },
    litchi: {
      fact: 'Litchi hör till samma växtfamilj som lönnen och hästkastanjen.',
      more: 'Det sägs att ryttare i det gamla Kina red dag och natt med färsk litchi till kejsarens älskade Yang Guifei.',
      tip: 'Skala, ta bort den stora kärnan, dela i bitar och blanda i en fruktsallad.' },
    kaki: {
      fact: 'Kakiträdet är släkt med ebenholtsträdet. De svarta tangenterna på ett piano kan vara av ebenholts.',
      more: 'I Japan hängs skalade kakifrukter på tork under takkanten. De ser ut som orange gardiner.',
      tip: 'Låt frukten bli riktigt mjuk och ät den med sked, som en burk marmelad.' },
    physalis: {
      fact: 'Physalis växer i en egen lykta. När blomman har vissnat växer foderbladen och sluter sig runt bäret.',
      more: 'Namnet physalis kommer från ett grekiskt ord för blåsa. Det passar bra till det uppblåsta höljet.',
      tip: 'Ta bort höljet, dela bären i klyftor och lägg dem på gröten eller tårtan.' },
    drakfrukt: {
      fact: 'Drakfrukten växer på en kaktus. Den klättrar i träd och kan nå åtta till tio meter upp.',
      more: 'Drakfruktens vita blommor kan bli stora som tallrikar. De slår ut på natten och får besök av fladdermöss.',
      tip: 'Dela på mitten och ät med sked direkt ur skalet, som ur en skål.' },
    stjarnfrukt: {
      fact: 'Stjärnfrukten hör till samma växtfamilj som harsyran, den lilla vita blomman i skogen.',
      more: 'På natten fäller stjärnfruktsträdet ihop sina blad. Det gör det också om någon skakar det.',
      tip: 'Skiva tvärs över, så blir det stjärnor. Den som är njursjuk ska inte äta stjärnfrukt.' },
    blabar: {
      fact: 'På hösten äter svenska björnar mest bär, och blåbär är en favorit. De äter upp sig inför vintersömnen.',
      more: 'Skogens blåbär är röda inuti och färgar tungan blå. Stora amerikanska blåbär är ljusa inuti.',
      tip: 'Plocka med en vuxen som kan bär. Rör ner dem i gröten, så blir den lila.' },
    lingon: {
      fact: 'Förr kunde man spara lingon hela vintern i bara vatten, utan socker. Det kallades vattlingon.',
      more: 'Någon enstaka gång får lingon och blåbär barn ihop. Växten kallas blingon och har violetta bär.',
      tip: 'Rör lingon med lite socker och ät till pannkakor eller köttbullar.' },
    hallon: {
      fact: 'När man plockar ett hallon blir en liten tapp kvar på busken. Därför är hallonet ihåligt som en mössa.',
      more: 'Namnet hallon kan komma av hall, som betyder häll. Hallon trivs i steniga backar.',
      tip: 'Mosa färska hallon på en macka. Koka frysta från andra länder en minut först.' },
    smultron: {
      fact: 'Smultronplantan skickar ut långa revor över marken. Där de slår rot växer det upp nya plantor.',
      more: 'Ett smultronställe kan vara en plats där man är extra glad, även om det inte växer ett enda smultron där.',
      tip: 'Plocka med en vuxen som kan bär och trä dem på ett grässtrå.' },
    hjortron: {
      fact: 'Hjortronet är rött när det är omoget och hårt. När det mognar blir det gult och mjukt.',
      more: 'Titta på ett tvåeuromynt från Finland. På ena sidan brukar det finnas hjortron och hjortronblommor.',
      tip: 'Värm hjortronsylt och häll den över glass eller våfflor.' },
    tranbar: {
      fact: 'Tranbär har fyra små luftfickor inuti. Därför flyter de i vatten och studsar om man tappar dem.',
      more: 'Tranbärets engelska namn, cranberry, handlar också om tranan. Den fågeln heter crane på engelska.',
      tip: 'Strö torkade tranbär över gröten eller blanda dem i müslin.' },
    bjornbar: {
      fact: 'Ett rött björnbär är omoget. På engelska heter omogen ofta green, så där är björnbär röda när de är gröna.',
      more: 'Björnbärsbusken kan vandra. En lång gren böjer sig ner, spetsen slår rot och en ny buske växer upp.',
      tip: 'Plocka med en vuxen som kan bär och baka en smulpaj med vaniljsås.' },
    nypon: {
      fact: 'Inuti nyponet, runt kärnorna, sitter små styva hår. Peta inte ut dem, för de kliar.',
      more: 'På nyponbuskar kan det sitta mossiga bollar, sömntorn. Förr lade man dem under kudden för att sova gott.',
      tip: 'Värm nyponsoppa och ät den med en klick vaniljglass.' },
    jordgubbar: {
      fact: 'År 2021 vägde en jordgubbe i Israel 322 gram. Det är ungefär lika mycket som två äpplen.',
      more: 'Jordgubben föddes i Frankrike på 1700-talet. Föräldrarna var två smultronarter från Chile och Nordamerika.',
      tip: 'Skiva och lägg på en macka med färskost.' },
    korsbar: {
      fact: 'Fågeln stenknäck har så stark näbb att den kan knäcka körsbärskärnor.',
      more: 'Vilda körsbärsträd kallas fågelbär och kan bli 20 meter höga. Många fåglar äter bären.',
      tip: 'Dela, ta bort kärnan och ät körsbären med yoghurt.' },
    svartavinbar: {
      fact: 'I USA var det länge förbjudet att odla svarta vinbär. Busken kunde sprida en sjukdom till tallar.',
      more: 'Ett gammalt namn på svarta vinbär är tistron. Hela busken doftar starkt, inte bara bären.',
      tip: 'Rör ner dem i muffinssmeten och grädda tills bären spricker.' },
    rodavinbar: {
      fact: 'I Bar-le-Duc i Frankrike petar man ut vinbärens kärnor med en gåspenna, ett bär i taget.',
      more: 'Vita vinbär är samma art som röda. De saknar bara den röda färgen, och smakar lite sötare.',
      tip: 'Dra färska bär av kvisten med en gaffel och strö dem över vaniljglass.' },
    krusbar: {
      fact: 'År 2025 vägde ett krusbär i England nästan 66 gram. Det är ungefär som ett stort hönsägg.',
      more: 'På franska heter krusbär ungefär makrillvinbär. Förr gjorde man nämligen sås av bären till makrill.',
      tip: 'Halvera bären och baka en smulpaj med krispigt täcke.' },
    havtorn: {
      fact: 'Vid Billudden i Uppland stiger nytt land ur havet. På de nya stränderna växer täta snår av havtorn.',
      more: 'När frosten kommer kalasar trastar, finkar och mesar på havtornens bär, trots alla vassa taggar.',
      tip: 'Koka bären med äpple till en orange kräm och sila bort kärnorna.' },
    aronia: {
      fact: 'Aronia ser ut som ett bär men är byggd som ett pyttelitet äpple.',
      more: 'Från början växte aronia i blöta skogar och kärr i Nordamerika. På hösten blir bladen knallröda.',
      tip: 'Koka mos av aronia och äpple. Det blir mörklila.' },
    mandel: {
      fact: 'I hjärnan finns amygdala, som har med känslor att göra. Namnet kommer av det grekiska ordet för mandel.',
      more: 'När mandelträden blommar i Kalifornien behövs över två miljoner bikupor. Många körs dit från andra delstater.',
      tip: 'Finmal sötmandel och baka mjuka små kakor.' },
    hasselnotter: {
      fact: 'Nötkråkan gömmer hasselnötter på hösten. Den minns var de ligger, även när snön har täckt dem.',
      more: 'Hasseln blommar innan den får blad. Honblomman är så liten att man mest ser några röda trådar.',
      tip: 'Mixa rostade nötter med banan och kakao till en slät kräm att breda på bröd.' },
    valnotter: {
      fact: 'Val i valnöt betyder utländsk. Nöten som redan växte här var hasselnöten.',
      more: 'Valnötens gröna ytterskal färgar fingrarna bruna. Man kan färga tyg med det också.',
      tip: 'Hacka fint och rör ner i gröten med lite kanel.' },
    cashewnotter: {
      fact: 'Cashewnöten växer utanpå frukten. Den hänger längst ner på ett rött eller gult cashewäpple.',
      more: 'I Pirangi i Brasilien står ett cashewträd som breder ut sig över en yta större än en fotbollsplan.',
      tip: 'Mixa nötterna med lite vatten till en len sås och blanda med nudlar.' },
    jordnotter: {
      fact: 'När jordnöten har blommat växer ett skaft från blomman ner i marken. Där nere blir nötterna till.',
      more: 'Sedan 1964 äter man jordnötter på ett av NASA:s labb när en rymdsond ska i väg. Det ska ge tur.',
      tip: 'Bred ett tunt lager slätt jordnötssmör på äppelskivor.' },
    pistagenotter: {
      fact: 'När pistagenöten mognar spricker det hårda skalet upp av sig självt. Det ser ut som ett litet leende.',
      more: 'Pistagenöten är grön av klorofyll. Det är samma ämne som gör ärter och gurkor gröna.',
      tip: 'Hacka fint och rulla bananbitar i det gröna strösslet.' },
    pekannotter: {
      fact: 'En påse pekannötter åkte med på månresan Apollo 16 år 1972. Ingen åt upp dem, så de kom hem igen.',
      more: 'Ordet pekan kommer från urfolk i Nordamerika. Det är där pekanträdet hör hemma.',
      tip: 'Hacka fint och baka in i en mjuk äppelkaka.' },
    paranotter: {
      fact: 'Paranötter ligger tätt i en hård kapsel, som klyftor i en apelsin. Kapseln kan väga två kilo.',
      more: 'Agutin, en stor gnagare, gräver ner paranötter i regnskogen. En del av dem blir nya träd.',
      tip: 'Riv lite av en nöt över de vuxnas pasta, som ost. Barn ska helst inte äta paranötter.' },
    macadamianotter: {
      fact: 'Många av världens odlade macadamiaträd kan komma från ett enda träd i Australien.',
      more: 'Macadamianötens skal är så hårt att få fåglar klarar det. Den stora blå hyacintaran är en av dem.',
      tip: 'Hacka fint och baka in i småkakor med vit choklad.' },
    pinjenotter: {
      fact: 'Pinjenötter är frön ur tallkottar. Vid Medelhavet växer pinjen, och kottarna mognar först efter tre år.',
      more: 'Pinjeträdet ser ut som ett uppfällt paraply. På franska heter det pin parasol, parasolltall.',
      tip: 'Rosta dem gyllene i torr panna, hacka dem och strö över pastan.' },
    kastanjer: {
      fact: 'Ätliga kastanjer är släkt med ek och bok. Hästkastanjen är ett helt annat träd, och den äter man inte.',
      more: 'Vid vulkanen Etna står ett jättelikt kastanjeträd. Hundra ryttare sägs ha fått skydd där i ett åskväder.',
      tip: 'Köp ätliga kastanjer. Låt en vuxen snitta skalen, rosta kastanjerna i ugnen och skala dem.' },
    kokos: {
      fact: 'Kokosnöten har tre gropar som liknar ett ansikte. Namnet kan komma av coco, ett spöke i Portugal.',
      more: 'I andra världskriget ristade John F. Kennedy ett nödrop i en kokosnöt. Han räddades och blev senare president.',
      tip: 'Mixa dadlar och havregryn, rulla bollar och vänd dem i riven kokos.' },
    solrosfron: {
      fact: 'Unga solrosor följer solen från öster till väster. På natten vrider de sig tillbaka och väntar på morgonen.',
      more: 'År 2025 mättes en solros i USA till nästan elva meter. Så högt är ett hus med tre våningar.',
      tip: 'Baka frallor med skalade solrosfrön i degen.' },
    pumpafron: {
      fact: 'På 1800-talet fick några pumpor av en slump frön utan hårt skal. Sådana odlas nu i Österrike.',
      more: 'I en grotta i Mexiko har man hittat frön av pumpor som människor odlade för ungefär 10 000 år sedan.',
      tip: 'Rosta skalade frön i torr panna, hacka dem och strö över soppan.' },
    sesamfron: {
      fact: 'Sesamfrön ligger i en kapsel som spricker upp när de är mogna. Kanske säger man därför ”Sesam, öppna dig”.',
      more: 'I staden Harappa, i dagens Pakistan, odlade människor sesam för ungefär 4 000 år sedan.',
      tip: 'Rulla laxbitar i sesamfrön och stek dem gyllene.' },
    linfron: {
      fact: 'Ordet linje kommer av ett latinskt ord för lintråd. Spänner man en tråd blir den alldeles rak.',
      more: 'Av linets stjälkar gör man linnetyg. I det gamla Egypten lindades mumier i sådant tyg.',
      tip: 'Bred färskost på fröknäcke med linfrön och lägg på gurkskivor.' },
    chiafron: {
      fact: 'I USA säljs lerfigurer som man sår chiafrön på. När fröna gror ser det ut som grön päls eller grönt hår.',
      more: 'Chiafrön kan suga åt sig ungefär tio gånger sin egen vikt i vatten. Då blir de som gelé.',
      tip: 'Rör ner lite chiafrön i mjölk, låt svälla i kylen över natten och toppa med skivad banan.' },
    hampafron: {
      fact: 'Hampa växer fort. På en sommar kan den bli upp till fyra meter hög, mer än dubbelt så hög som en vuxen.',
      more: 'I Karlskrona gjorde man rep av hampa till flottans segelfartyg, i ett trähus som är 300 meter långt.',
      tip: 'Strö lite skalade hampafrön över gröten. Inte till barn under fyra år.' },
    vallmofron: {
      fact: 'Vild vallmo har en kapsel som en ströburk. När den vajar i vinden skakas fröna ut genom små hål.',
      more: 'I Danmark heter vallmofrön birkes. Ordet hör troligen ihop med ett hebreiskt ord för välsignelse.',
      tip: 'Strö lite vallmofrön på frallorna innan de gräddas i ugnen.' },
  };

  /*
    What to be careful with. The first stands wherever nuts lie: on their
    packets, over their drawer, under the wheel's answer and in the bingo box.
    A few sorts have words of their own.
  */
  const CHOKE = 'Hela nötter kan fastna i halsen. Barn under fem år får dem malda, finhackade eller som slätt nötsmör.';
  const CARE = {
    kokos: 'Hårda bitar av kokos kan fastna i halsen. Barn under fem år får kokosen riven.',
    kastanjer: 'Hela kastanjer kan fastna i halsen. Barn under fem år får dem mosade.',
    grapefrukt: 'Grapefrukt kan ändra hur en medicin verkar. Tar du medicin? Fråga på apoteket först.',
    pomelo: 'Pomelo kan ändra hur en medicin verkar. Tar du medicin? Fråga på apoteket först.',
    bondbonor: 'Den som har brist på enzymet G6PD ska inte äta bondbönor.',
    kantareller: 'Plocka bara svamp som en vuxen säkert vet är ätlig. Det minsta osäker? Låt den stå.',
  };
  /** v: a sort of GR_VEG, or one of the family's own. */
  const care = v => CARE[v.id] || (v.group === 'notter' ? CHOKE : '');

  const WHY = {
    paranotter: 'Barn ska helst inte äta paranötter.',
    hampafron: 'Barn under fyra år ska inte äta hampafrön.',
    stjarnfrukt: 'Den som är njursjuk ska inte äta stjärnfrukt.',
  };

  const api = { SEASON, FACTS, CHOKE, care, WHY };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GR_FACTS = api;
})(typeof window !== 'undefined' ? window : globalThis);
