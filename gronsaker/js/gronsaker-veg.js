/* ==========================================================================
   GRÖNSAKSLANDET: WHAT GROWS THERE

   Seventy-two vegetables, thirty-two fruits, fifteen berries and nineteen nuts and
   seeds. What counts is where one finds it in a Swedish shop and what people
   call it, not what a botanist would say: a tomato is a berry, a mushroom no
   plant at all, a peanut a pea and a cherry no berry. Fresh herbs count
   together as one, since a leaf of basil is not a helping. Potatoes and juice
   are left out, as Livsmedelsverket leaves them out (see NOTES).

   The code and its comments say vegetable of any of them.

     id        for ever: what is kept in the browser names vegetables by it
     name      as it is written on a tile, with soft hyphens where a narrow
               tile may break it
     group     where it stands among the others (GROUPS), and with that its
               kind (KINDS): grönsaker, frukt, bär or nötter
     colour    its band of the rainbow (COLOURS); one each, the colour of what
               is eaten or, where that says little, the one it is known by
     easy      3 in every shop, 2 in most, 1 one has to look for it
     words     other names and forms, for the search and for the text one
               writes or dictates; several words in one name are joined by _

   What is told of each on its seed packet is in gronsaker-facts.js.

   Pure. Node reads it in the tests.
   ========================================================================== */
(function (root) {
  'use strict';

  const COLOURS = [
    { id: 'rod', name: 'Rött', some: 'något rött' },
    { id: 'gul', name: 'Gult och orange', some: 'något gult eller orange' },
    { id: 'gron', name: 'Grönt', some: 'något grönt' },
    { id: 'lila', name: 'Blått och lila', some: 'något blått eller lila' },
    { id: 'vit', name: 'Vitt och brunt', some: 'något vitt eller brunt' },
  ];
  /*
    The four kinds: name on its drawer, whole in a sentence, one of them, and
    those that look out of the drawer, the first of them in front. As a family
    has them in its game: GR_GAME.kind().
  */
  const KINDS = [
    { id: 'gront', name: 'Grön\u00ADsaker', whole: 'Grönsaker', one: 'en grönsak', pics: ['morot', 'tomat', 'broccoli'] },
    { id: 'frukt', name: 'Frukt', whole: 'Frukt', one: 'en frukt', pics: ['apple', 'banan', 'paron'] },
    { id: 'bar', name: 'Bär', whole: 'Bär', one: 'ett bär', pics: ['jordgubbar', 'blabar', 'hallon'] },
    { id: 'notter', name: 'Nötter och frön', whole: 'Nötter och frön', one: 'nötter eller frön', pics: ['hasselnotter', 'mandel', 'solrosfron'] },
  ];
  const GROUPS = [
    { id: 'gurkor', kind: 'gront', name: 'Tomat, gurka och paprika' },
    { id: 'rot', kind: 'gront', name: 'Rotfrukter' },
    { id: 'blad', kind: 'gront', name: 'Sallad och blad' },
    { id: 'kal', kind: 'gront', name: 'Kål' },
    { id: 'balja', kind: 'gront', name: 'Ärter, bönor och linser' },
    { id: 'lok', kind: 'gront', name: 'Lök' },
    { id: 'ovrigt', kind: 'gront', name: 'Stjälkar, svamp och annat' },
    { id: 'karnfrukt', kind: 'frukt', name: 'Äpplen, päron och plommon' },
    { id: 'citrus', kind: 'frukt', name: 'Citrusfrukter' },
    { id: 'melon', kind: 'frukt', name: 'Meloner och druvor' },
    { id: 'sydfrukt', kind: 'frukt', name: 'Från varmare länder' },
    { id: 'skogsbar', kind: 'bar', name: 'Bär från skogen' },
    { id: 'tradgardsbar', kind: 'bar', name: 'Bär från trädgården' },
    { id: 'notter', kind: 'notter', name: 'Nötter' },
    { id: 'fron', kind: 'notter', name: 'Frön' },
  ];
  /*
    What a family can leave out as a whole (GR_STORE.isOn), with a picture of
    each: nuts and seeds one by one, for whoever cannot have the one can often
    have the other. (g is for group: a kind may have the same id.)
  */
  const WHOLE = [
    { id: 'gnotter', name: 'Nötter', pic: 'hasselnotter' },
    { id: 'gfron', name: 'Frön', pic: 'solrosfron' },
    { id: 'frukt', name: 'Frukt', pic: 'apple' },
    { id: 'bar', name: 'Bär', pic: 'jordgubbar' },
  ];

  const T = [
    // id, name, group, colour, easy, words
    ['tomat', 'Tomat', 'gurkor', 'rod', 3, 'tomaten tomater tomaterna körsbärstomat körsbärstomater cocktailtomat cocktailtomater plommontomat plommontomater kvisttomat kvisttomater bifftomat bifftomater småtomat småtomater minitomat minitomater tomatsås tomatsåsen tomatsoppa krossade_tomater soltorkade_tomater'],
    ['gurka', 'Gurka', 'gurkor', 'gron', 3, 'gurkan gurkor gurkorna gurkstav gurkstavar gurkskivor gurkbitar slanggurka slanggurkor minigurka minigurkor ättiksgurka ättiksgurkor saltgurka saltgurkor smörgåsgurka pressgurka inlagd_gurka'],
    ['rodpaprika', 'Röd paprika', 'gurkor', 'rod', 3, 'paprika paprikan paprikor paprikorna röda_paprikor röda_paprikan rödpaprika paprikastavar paprikabitar spetspaprika spetspaprikor snackpaprika snackpaprikor minipaprika minipaprikor'],
    ['gulpaprika', 'Gul paprika', 'gurkor', 'gul', 3, 'gula_paprikor gula_paprikan gulpaprika orange_paprika orange_paprikor'],
    ['gronpaprika', 'Grön paprika', 'gurkor', 'gron', 3, 'gröna_paprikor gröna_paprikan grönpaprika'],
    ['majs', 'Majs', 'gurkor', 'gul', 3, 'majsen majskolv majskolven majskolvar majskolvarna majskorn minimajs'],
    ['zucchini', 'Zucchini', 'gurkor', 'gron', 2, 'zucchinin zucchinis zuccini zucchinibiffar squash squashen'],
    ['aubergine', 'Auber\u00ADgine', 'gurkor', 'lila', 2, 'auberginen auberginer äggplanta äggplantan'],
    ['avokado', 'Avokado', 'gurkor', 'gron', 3, 'avokadon avokador avocado avocadon avokadomacka guacamole guacamolen'],
    ['pumpa', 'Pumpa', 'gurkor', 'gul', 2, 'pumpan pumpor pumporna butternut butternutpumpa butternutpumpan hokkaido hokkaidopumpa muskotpumpa pumpasoppa spagettipumpa'],
    ['chili', 'Chili', 'gurkor', 'rod', 2, 'chilin chilipeppar chilifrukt chilifrukter jalapeno jalapenos jalapeño jalapeños'],
    ['oliver', 'Oliver', 'gurkor', 'gron', 3, 'oliv oliven oliverna svarta_oliver gröna_oliver'],

    ['morot', 'Morot', 'rot', 'gul', 3, 'moroten morötter morötterna morotsstav morotsstavar morotsslantar morotsbitar morotssoppa minimorot minimorötter morotssallad'],
    ['rodbeta', 'Rödbeta', 'rot', 'lila', 3, 'rödbetan rödbetor rödbetorna rödbetssallad rödbetsbiffar rödbetssoppa'],
    ['gulbeta', 'Gulbeta', 'rot', 'gul', 1, 'gulbetan gulbetor gulbetorna gul_beta gula_betor'],
    ['polkabeta', 'Polka\u00ADbeta', 'rot', 'rod', 1, 'polkabetan polkabetor polkabetorna'],
    ['radisa', 'Rädisa', 'rot', 'rod', 3, 'rädisan rädisor rädisorna'],
    ['palsternacka', 'Palster\u00ADnacka', 'rot', 'vit', 3, 'palsternackan palsternackor palsternackorna palsternackssoppa'],
    ['kalrot', 'Kålrot', 'rot', 'gul', 2, 'kålroten kålrötter kålrötterna rotmos rotmoset'],
    ['rotselleri', 'Rot\u00ADselleri', 'rot', 'vit', 2, 'rotsellerin'],
    ['jordartskocka', 'Jordärt\u00ADskocka', 'rot', 'vit', 1, 'jordärtskockan jordärtskockor jordärtskockorna jordärtskockssoppa'],
    ['majrova', 'Majrova', 'rot', 'vit', 1, 'majrovan majrovor majrovorna rova rovor'],
    ['svartrot', 'Svartrot', 'rot', 'vit', 1, 'svartroten svartrötter svartrötterna'],
    ['sotpotatis', 'Söt\u00ADpotatis', 'rot', 'gul', 3, 'sötpotatisen sötpotatisar sötpotatisarna söt_potatis batat bataten sötpotatispommes sötpotatisfries sötpotatismos sötpotatissoppa'],

    ['gronsallad', 'Grön\u00ADsallad', 'blad', 'gron', 3, 'grönsalladen sallad salladen salladsblad salladsbladet plocksallad plocksalladen krispsallad krispsalladen huvudsallad huvudsalladen bladsallad eksallad ekbladssallad lollo_rosso machesallad machésallad mâchesallad'],
    ['isbergssallad', 'Isbergs\u00ADsallad', 'blad', 'gron', 3, 'isbergssalladen isberg isbergsallad'],
    ['romansallad', 'Roman\u00ADsallad', 'blad', 'gron', 3, 'romansalladen hjärtsallad cosmopolitansallad caesarsallad'],
    ['rosesallad', 'Rosé\u00ADsallad', 'blad', 'lila', 1, 'rosésalladen rosesallad radicchio radicchion'],
    ['spenat', 'Spenat', 'blad', 'gron', 3, 'spenaten babyspenat babyspenaten bladspenat spenatsoppa stuvad_spenat'],
    ['ruccola', 'Ruccola', 'blad', 'gron', 3, 'ruccolan rucola rukola ruccolasallad'],
    ['mangold', 'Mangold', 'blad', 'gron', 1, 'mangolden'],
    ['krasse', 'Krasse', 'blad', 'gron', 2, 'krassen smörgåskrasse smörgåskrassen vattenkrasse'],
    ['nasslor', 'Nässlor', 'blad', 'gron', 1, 'nässla nässlan nässlorna brännässla brännässlor nässelsoppa nässelsoppan'],

    ['broccoli', 'Broccoli', 'kal', 'gron', 3, 'broccolin brocoli broccolli broccolibukett broccolibuketter broccolisoppa broccolini sparrisbroccoli bellaverde'],
    ['blomkal', 'Blomkål', 'kal', 'vit', 3, 'blomkålen blomkålsbukett blomkålsbuketter blomkålssoppa blomkålsgratäng blomkålsris'],
    ['vitkal', 'Vitkål', 'kal', 'vit', 3, 'vitkålen kål kålen vitkålssallad pizzasallad pizzasalladen coleslaw surkål surkålen kåldolme kåldolmen kåldolmar kåldolmarna kålpudding'],
    ['rodkal', 'Rödkål', 'kal', 'lila', 3, 'rödkålen rödkålssallad'],
    ['gronkal', 'Grönkål', 'kal', 'gron', 2, 'grönkålen långkål långkålen grönkålschips grönkålssoppa grönkålssallad'],
    ['svartkal', 'Svartkål', 'kal', 'gron', 1, 'svartkålen palmkål'],
    ['brysselkal', 'Bryssel\u00ADkål', 'kal', 'gron', 2, 'brysselkålen'],
    ['spetskal', 'Spets\u00ADkål', 'kal', 'gron', 2, 'spetskålen'],
    ['salladskal', 'Sallads\u00ADkål', 'kal', 'gron', 2, 'salladskålen kinakål kinakålen kimchi kimchin'],
    ['savojkal', 'Savojkål', 'kal', 'gron', 1, 'savojkålen savoykål'],
    ['kalrabbi', 'Kålrabbi', 'kal', 'gron', 1, 'kålrabbin kålrabbistavar'],
    ['pakchoi', 'Pak choi', 'kal', 'gron', 2, 'pakchoi pak_choy pakchoy bok_choy bokchoy bok_choi'],
    ['romanesco', 'Roma\u00ADnesco', 'kal', 'gron', 1, 'romanescon romanescokål'],

    ['arter', 'Ärter', 'balja', 'gron', 3, 'ärt ärten ärta ärtan ärterna ärtor ärtorna gröna_ärter gröna_ärtor gula_ärtor gula_ärter ärtsoppa ärtsoppan ärtpuré ärtmos'],
    ['sockerarter', 'Socker\u00ADärter', 'balja', 'gron', 2, 'sockerärt sockerärta sockerärtor sockerärterna sockerärtorna snöärter sugar_snaps sugarsnaps salladsärter salladsärtor'],
    ['gronabonor', 'Gröna bönor', 'balja', 'gron', 3, 'grön_böna gröna_bönorna haricots_verts haricot_verts haricots_vert haricot_vert haricotsverts haricotverts haricoverts haricovert brytbönor brytböna skärbönor vaxbönor'],
    ['edamame', 'Eda\u00ADmame\u00ADbönor', 'balja', 'gron', 2, 'edamame edamamen edamameböna sojabönor sojaböna sojabönorna'],
    ['bondbonor', 'Bond\u00ADbönor', 'balja', 'gron', 1, 'bondböna bondbönan bondbönorna favabönor'],
    ['kidneybonor', 'Kidney\u00ADbönor', 'balja', 'rod', 3, 'kidneyböna kidneybönorna röda_bönor röda_bönorna'],
    ['vitabonor', 'Vita bönor', 'balja', 'vit', 3, 'vit_böna vita_bönorna cannellinibönor cannellini smörbönor'],
    ['svartabonor', 'Svarta bönor', 'balja', 'lila', 3, 'svart_böna svarta_bönorna'],
    ['brunabonor', 'Bruna bönor', 'balja', 'vit', 2, 'brun_böna bruna_bönorna borlottibönor'],
    ['kikarter', 'Kikärter', 'balja', 'vit', 3, 'kikärt kikärta kikärtor kikärterna kikärtorna hummus hummusen hoummus falafel falafeln falaflar'],
    ['linser', 'Linser', 'balja', 'gul', 3, 'lins linsen linserna röda_linser gröna_linser gula_linser svarta_linser belugalinser linsbiffar'],

    ['gullok', 'Gul lök', 'lok', 'gul', 3, 'gula_lökar gula_löken gullök lök löken lökar lökringar rostad_lök schalottenlök schalottenlökar schalottenlöken syltlök syltlökar steklök'],
    ['rodlok', 'Rödlök', 'lok', 'lila', 3, 'rödlöken rödlökar röd_lök picklad_rödlök syrad_rödlök'],
    ['vitlok', 'Vitlök', 'lok', 'vit', 3, 'vitlöken vitlökar vitlöksklyfta vitlöksklyftor'],
    ['purjolok', 'Purjolök', 'lok', 'gron', 3, 'purjolöken purjolökar purjo purjon'],
    ['salladslok', 'Sallads\u00ADlök', 'lok', 'gron', 3, 'salladslöken salladslökar vårlök vårlökar knipplök'],
    ['ramslok', 'Ramslök', 'lok', 'gron', 1, 'ramslöken ramslökspesto'],

    ['sparris', 'Sparris', 'ovrigt', 'gron', 2, 'sparrisen sparrisar grön_sparris vit_sparris sparrisknoppar'],
    ['selleri', 'Selleri', 'ovrigt', 'gron', 3, 'sellerin blekselleri bleksellerin stjälkselleri selleristav selleristavar selleristjälk selleristjälkar'],
    ['fankal', 'Fänkål', 'ovrigt', 'vit', 2, 'fänkålen fänkålssallad'],
    ['kronartskocka', 'Kronärt\u00ADskocka', 'ovrigt', 'gron', 1, 'kronärtskockan kronärtskockor kronärtskockorna kronärtskockshjärtan kronärtskockshjärta'],
    ['rabarber', 'Rabar\u00ADber', 'ovrigt', 'rod', 2, 'rabarbern rabarberkräm rabarberpaj rabarberkompott'],
    ['groddar', 'Groddar', 'ovrigt', 'vit', 2, 'grodd groddarna böngroddar böngrodd alfalfa alfalfagroddar mungbönsgroddar ärtskott'],
    ['champinjoner', 'Cham\u00ADpin\u00ADjoner', 'ovrigt', 'vit', 3, 'champinjon champinjonen champinjonerna kastanjechampinjon kastanjechampinjoner svamp svampen svampar skogschampinjon skogschampinjoner portabello portobello svampsås'],
    ['kantareller', 'Kanta\u00ADreller', 'ovrigt', 'gul', 2, 'kantarell kantarellen kantarellerna kantarellsås trattkantarell trattkantareller'],
    ['orter', 'Färska örter', 'ovrigt', 'gron', 3, 'örter örterna ört basilika basilikan persilja persiljan dill dillen koriander koriandern mynta myntan timjan oregano rosmarin salvia gräslök gräslöken citronmeliss dragon körvel'],

    ['apple', 'Äpple', 'karnfrukt', 'rod', 3, 'äpplet äpplen äpplena äppelklyfta äppelklyftor äppelklyftorna äppelbit äppelbitar äppelskiva äppelskivor äppelringar äppelmos äppelmoset äppelpaj äppelpajen grönt_äpple gröna_äpplen rött_äpple röda_äpplen'],
    ['paron', 'Päron', 'karnfrukt', 'gron', 3, 'päronet päronen päronklyfta päronklyftor päronbit päronbitar päronhalva päronhalvor'],
    ['plommon', 'Plommon', 'karnfrukt', 'lila', 2, 'plommonet plommonen mirabell mirabeller krikon'],
    ['katrinplommon', 'Katrin\u00ADplommon', 'karnfrukt', 'lila', 3, 'katrinplommonet katrinplommonen sviskon sviskonet sviskonen torkat_plommon torkade_plommon torkade_plommonen plommonspäckad plommonspäckat plommonspäckade'],
    ['persika', 'Persika', 'karnfrukt', 'gul', 2, 'persikan persikor persikorna persikoklyfta persikoklyftor persikohalva persikohalvor'],
    ['nektarin', 'Nektarin', 'karnfrukt', 'rod', 2, 'nektarinen nektariner nektarinerna'],
    ['aprikos', 'Aprikos', 'karnfrukt', 'gul', 2, 'aprikosen aprikoser aprikoserna'],

    ['apelsin', 'Apelsin', 'citrus', 'gul', 3, 'apelsinen apelsiner apelsinerna apelsinklyfta apelsinklyftor apelsinskiva apelsinskivor blodapelsin blodapelsinen blodapelsiner'],
    ['clementin', 'Clemen\u00ADtin', 'citrus', 'gul', 3, 'clementinen clementiner clementinerna clementinklyfta clementinklyftor klementin klementiner mandarin mandarinen mandariner mandarinerna satsuma satsumas satsumor'],
    ['citron', 'Citron', 'citrus', 'gul', 3, 'citronen citroner citronerna citronklyfta citronklyftor citronskiva citronskivor'],
    ['lime', 'Lime', 'citrus', 'gron', 3, 'limen limes limefrukt limefrukter limeklyfta limeklyftor'],
    ['grapefrukt', 'Grape\u00ADfrukt', 'citrus', 'rod', 2, 'grapefrukten grapefrukter grapefrukterna grape grapen blodgrape'],
    ['pomelo', 'Pomelo', 'citrus', 'gul', 2, 'pomelon pomelos pomeloklyfta pomeloklyftor'],

    ['vattenmelon', 'Vatten\u00ADmelon', 'melon', 'rod', 3, 'vattenmelonen vattenmeloner vattenmelonerna'],
    ['honungsmelon', 'Honungs\u00ADmelon', 'melon', 'gul', 3, 'honungsmelonen honungsmeloner honungsmelonerna gul_melon'],
    ['natmelon', 'Nät\u00ADmelon', 'melon', 'gul', 2, 'nätmelonen nätmeloner nätmelonerna cantaloupe cantaloupemelon cantaloupmelon galia galiamelon galiamelonen'],
    ['vindruvor', 'Vin\u00ADdruvor', 'melon', 'gron', 3, 'vindruva vindruvan vindruvorna druva druvan druvor druvorna gröna_druvor blå_druvor röda_druvor gröna_vindruvor blå_vindruvor röda_vindruvor'],
    ['russin', 'Russin', 'melon', 'vit', 3, 'russinet russinen korint korinten korinter korinterna sultanrussin sultanrussinen torkade_vindruvor torkade_druvor'],

    ['banan', 'Banan', 'sydfrukt', 'gul', 3, 'bananen bananer bananerna bananskiva bananskivor bananbit bananbitar'],
    ['kiwi', 'Kiwi', 'sydfrukt', 'gron', 3, 'kiwin kiwis kiwier kiwifrukt kiwifrukter kiwiskiva kiwiskivor minikiwi'],
    ['mango', 'Mango', 'sydfrukt', 'gul', 3, 'mangon mangor mangos mangobit mangobitar mangokuber mangoskivor'],
    ['ananas', 'Ananas', 'sydfrukt', 'gul', 3, 'ananasen ananaser ananasring ananasringar ananasbit ananasbitar ananasskivor'],
    ['granatapple', 'Granat\u00ADäpple', 'sydfrukt', 'rod', 2, 'granatäpplet granatäpplen granatäpplena granatäppelkärnor granatäppelkärnorna'],
    ['fikon', 'Fikon', 'sydfrukt', 'lila', 2, 'fikonet fikonen'],
    ['dadlar', 'Dadlar', 'sydfrukt', 'vit', 3, 'dadel dadeln dadlarna medjooldadel medjooldadlar'],
    ['passionsfrukt', 'Passions\u00ADfrukt', 'sydfrukt', 'lila', 2, 'passionsfrukten passionsfrukter passionsfrukterna maracuja'],
    ['papaya', 'Papaya', 'sydfrukt', 'gul', 2, 'papayan papayor papayabit papayabitar'],
    ['litchi', 'Litchi', 'sydfrukt', 'vit', 1, 'litchin litchier litchis litchiplommon lychee lychees'],
    ['kaki', 'Kaki', 'sydfrukt', 'gul', 2, 'kakin kakifrukt kakifrukter kakiplommon persimon persimonen persimoner sharon sharonfrukt sharonfrukter'],
    ['physalis', 'Physalis', 'sydfrukt', 'gul', 2, 'physalisen fysalis kapkrusbär'],
    ['drakfrukt', 'Drak\u00ADfrukt', 'sydfrukt', 'rod', 1, 'drakfrukten drakfrukter pitahaya pitaya dragonfruit'],
    ['stjarnfrukt', 'Stjärn\u00ADfrukt', 'sydfrukt', 'gul', 1, 'stjärnfrukten stjärnfrukter carambola karambola'],

    ['blabar', 'Blåbär', 'skogsbar', 'lila', 3, 'blåbäret blåbären blåbärspaj blåbärspajen blåbärssoppa blåbärssoppan'],
    ['lingon', 'Lingon', 'skogsbar', 'rod', 3, 'lingonet lingonen rårörda_lingon'],
    ['hallon', 'Hallon', 'skogsbar', 'rod', 3, 'hallonet hallonen'],
    ['smultron', 'Smultron', 'skogsbar', 'rod', 1, 'smultronet smultronen'],
    ['hjortron', 'Hjortron', 'skogsbar', 'gul', 1, 'hjortronet hjortronen'],
    ['tranbar', 'Tranbär', 'skogsbar', 'rod', 2, 'tranbäret tranbären'],
    ['bjornbar', 'Björnbär', 'skogsbar', 'lila', 2, 'björnbäret björnbären'],
    ['nypon', 'Nypon', 'skogsbar', 'rod', 2, 'nyponet nyponen nyponsoppa nyponsoppan'],

    ['jordgubbar', 'Jord\u00ADgubbar', 'tradgardsbar', 'rod', 3, 'jordgubbe jordgubben jordgubbarna'],
    ['korsbar', 'Körsbär', 'tradgardsbar', 'rod', 2, 'körsbäret körsbären bigarrå bigarråer moreller klarbär surkörsbär'],
    ['svartavinbar', 'Svarta vinbär', 'tradgardsbar', 'lila', 2, 'svart_vinbär svarta_vinbären svartvinbär svartvinbären'],
    ['rodavinbar', 'Röda vinbär', 'tradgardsbar', 'rod', 2, 'rött_vinbär röda_vinbären rödvinbär rödvinbären vita_vinbär vitvinbär'],
    ['krusbar', 'Krusbär', 'tradgardsbar', 'gron', 2, 'krusbäret krusbären'],
    ['havtorn', 'Havtorn', 'tradgardsbar', 'gul', 1, 'havtornet havtornen havtornsbär'],
    ['aronia', 'Aronia', 'tradgardsbar', 'lila', 1, 'aronian aroniabär aroniabären'],

    ['mandel', 'Mandel', 'notter', 'vit', 3, 'mandeln mandlar mandlarna sötmandel mandelspån'],
    ['hasselnotter', 'Hassel\u00ADnötter', 'notter', 'vit', 3, 'hasselnöt hasselnöten hasselnötterna'],
    ['valnotter', 'Val\u00ADnötter', 'notter', 'vit', 3, 'valnöt valnöten valnötterna'],
    ['cashewnotter', 'Cashew\u00ADnötter', 'notter', 'vit', 3, 'cashewnöt cashewnöten cashewnötterna cashew cashews'],
    ['jordnotter', 'Jord\u00ADnötter', 'notter', 'vit', 3, 'jordnöt jordnöten jordnötterna jordnötssmör jordnötssmöret'],
    ['pistagenotter', 'Pistage\u00ADnötter', 'notter', 'gron', 3, 'pistagenöt pistagenöten pistagenötterna pistage pistasch pistaschnöt pistaschnötter pistaschmandel pistaschmandlar'],
    ['pekannotter', 'Pekan\u00ADnötter', 'notter', 'vit', 2, 'pekannöt pekannöten pekannötterna pecannöt pecannötter'],
    ['paranotter', 'Para\u00ADnötter', 'notter', 'vit', 2, 'paranöt paranöten paranötterna'],
    ['macadamianotter', 'Maca\u00ADdamia\u00ADnötter', 'notter', 'vit', 2, 'macadamianöt macadamianöten macadamianötterna macadamia makadamianöt makadamianötter'],
    ['pinjenotter', 'Pinje\u00ADnötter', 'notter', 'vit', 2, 'pinjenöt pinjenötterna pinjekärna pinjekärnor'],
    ['kastanjer', 'Kastan\u00ADjer', 'notter', 'vit', 1, 'kastanj kastanjen kastanjerna'],
    ['kokos', 'Kokos', 'notter', 'vit', 3, 'kokosen kokosnöt kokosnöten kokosnötter kokosflingor kokosbit kokosbitar kokoschips'],

    ['solrosfron', 'Solros\u00ADfrön', 'fron', 'vit', 3, 'solrosfrö solrosfröna solroskärna solroskärnor solroskärnorna'],
    ['pumpafron', 'Pumpa\u00ADfrön', 'fron', 'gron', 3, 'pumpafrö pumpafröna pumpakärna pumpakärnor pumpakärnorna'],
    ['sesamfron', 'Sesam\u00ADfrön', 'fron', 'vit', 3, 'sesamfrö sesamfröna'],
    ['linfron', 'Linfrön', 'fron', 'vit', 3, 'linfrö linfröna'],
    ['chiafron', 'Chiafrön', 'fron', 'vit', 3, 'chiafrö chiafröna chia chiapudding chiapuddingen'],
    ['hampafron', 'Hampa\u00ADfrön', 'fron', 'vit', 2, 'hampafrö hampafröna hampahjärtan skalade_hampafrön'],
    ['vallmofron', 'Vallmo\u00ADfrön', 'fron', 'lila', 2, 'vallmofrö vallmofröna birkes blå_vallmofrön'],
  ];

  /*
    Three that the page never proposes, on no bingo card, no wheel and among no
    ideas: small children are advised against them, or somebody with an illness
    must not have them (see SOURCES.md). They lie in their drawers and among the
    seed packets, where one can wish for them, and count like all the others
    when somebody has had them.
  */
  const QUIET = ['paranotter', 'hampafron', 'stjarnfrukt'];

  const soft = s => s.replace(/\u00AD/g, '');
  const VEG = T.map(([id, name, group, colour, easy, words], at) => ({ id, at, shown: name, name: soft(name), group, kind: GROUPS.find(g => g.id === group).kind, colour, easy, quiet: QUIET.includes(id), words: words.split(' ').filter(Boolean).map(w => w.replace(/_/g, ' ')) }));
  const BY = Object.create(null);
  VEG.forEach(v => { BY[v.id] = v; });

  /*
    What people ask for that is not here, and what to say. `words` begin with
    what was asked for, `ends` are what it may end with; the first note that
    fits is given. Those with `first` are looked for before any sort, and
    `stems` are how their words begin: an apricot kernel is no apricot, and
    this is where the page hears that somebody has eaten one.
  */
  const NOTES = [
    { id: 'giftigt', first: true, words: [], stems: ['aprikoskärn', 'persikokärn', 'persikekärn', 'rabarberblad', 'hästkastanj', 'flugsvamp', 'giftsvamp'], ends: ['flugsvamp', 'flugsvampen', 'flugsvampar', 'flugsvamparna'], text: 'Det är giftigt och ingen mat. Har någon ätit det, ring Giftinformationscentralen, 010-456 67 00, eller 112 om det är akut.' },
    { id: 'bittermandel', first: true, words: [], stems: ['bittermand'], text: 'Bittermandel är en krydda i bakverk och räknas inte här. Har någon ätit mer än ett par, ring Giftinformationscentralen, 010-456 67 00.' },
    { id: 'potatis', words: 'potatis pommes klyftpotatis bakpotatis färskpotatis nypotatis mandelpotatis potatismos'.split(' '), text: 'Potatis är gott, men Livsmedelsverket räknar den inte till frukt och grönt. Därför får den inget eget frö här.' },
    { id: 'juice', words: ['juice', 'juicen', 'saft', 'saften'], ends: ['juice', 'juicen', 'saft', 'saften', 'äppelmust'], text: 'Juice och saft räknas inte här, för där är det mesta av fibrerna borta. En smoothie går bra.' },
    // For other food (GR_TEXT.FOOD), and for what may have had something in it (GR_TEXT.MIXED).
    { id: 'annat', words: [], text: 'Här räknas grönsaker, frukt, bär, nötter och frön.' },
    { id: 'blandat', words: [], text: 'Vad var det i? Skriv det, till exempel ”morot och purjolök”.' },
  ];

  /*
    Words for several of them at once: which one was it? `ids` are all that it
    may have been, the first of them those that are offered.
  */
  const all = test => VEG.filter(test).sort((a, b) => b.easy - a.easy || a.at - b.at).map(v => v.id);
  const SEVERAL = [
    ['frukt frukten frukter frukterna fruktbit fruktbitar fruktfat fruktfatet', 'Vilken frukt var det?', ['apple', 'banan', 'paron', 'apelsin', 'clementin', 'vindruvor'], v => v.kind === 'frukt'],
    ['rotfrukt rotfrukten rotfrukterna rotsak rotsaken rotsakerna', 'Vilka rotfrukter var det?', ['morot', 'palsternacka', 'rodbeta'], v => v.group === 'rot'],
    ['bär bären skogsbär bärmix bärblandning', 'Vilka bär var det?', ['jordgubbar', 'blabar', 'hallon', 'lingon', 'bjornbar', 'korsbar'], v => v.kind === 'bar'],
    ['nöt nöten nötter nötterna', 'Vilka nötter var det?', ['mandel', 'cashewnotter', 'jordnotter', 'hasselnotter', 'valnotter', 'pistagenotter'], v => v.group === 'notter'],
    ['frö fröet frön fröna fröblandning frömix', 'Vilka frön var det?', ['solrosfron', 'pumpafron', 'sesamfron', 'linfron', 'chiafron', 'vallmofron'], v => v.group === 'fron'],
    ['böna bönan bönor bönorna', 'Vilka bönor var det?', ['gronabonor', 'kidneybonor', 'svartabonor', 'vitabonor', 'brunabonor', 'edamame'], v => v.group === 'balja' && /bönor/i.test(v.name)],
    ['melon melonen meloner melonerna melonbit melonbitar melonskiva melonskivor', 'Vilken melon var det?', [], v => /melon$/.test(v.id)],
    ['vinbär vinbären', 'Vilka vinbär var det?', [], v => /vinbar$/.test(v.id)],
    ['citrus citrusfrukt citrusfrukter', 'Vilken citrusfrukt var det?', [], v => v.group === 'citrus'],
  ].map(([words, ask, first, test]) => ({ words: words.split(' '), ask, ids: [...new Set([...first, ...all(test)])] }));

  /*
    Dishes to begin with: one press, and a list of what may be in it, with the
    first `sure` of them ticked. `month` is when a dish is offered; the rest are
    there all year.
  */
  const DISHES = [
    { id: 'tacos', name: 'Tacos', words: ['taco', 'tacon', 'tacofredag', 'fredagstacos', 'tacomiddag'], veg: ['tomat', 'gurka', 'majs', 'isbergssallad', 'rodlok', 'rodpaprika', 'avokado', 'svartabonor', 'ananas', 'mango'], sure: 6 },
    { id: 'kottfarssas', name: 'Köttfärssås', words: ['köttfärssåsen', 'bolognese', 'lasagne', 'lasagnen'], veg: ['tomat', 'gullok', 'vitlok', 'morot', 'selleri'], sure: 4 },
    { id: 'sallad', name: 'Blandad sallad', words: ['blandade sallad', 'blandsallad'], veg: ['gronsallad', 'tomat', 'gurka', 'rodpaprika', 'majs', 'rodlok', 'avokado', 'solrosfron'], sure: 4 },
    { id: 'fruktsallad', name: 'Fruktsallad', words: ['fruktsalladen'], veg: ['apple', 'banan', 'apelsin', 'vindruvor', 'kiwi', 'paron', 'mango', 'ananas'], sure: 4 },
    { id: 'smoothie', name: 'Smoothie', words: ['smoothien', 'smoothies', 'fruktsmoothie', 'bärsmoothie'], veg: ['banan', 'jordgubbar', 'blabar', 'hallon', 'mango', 'apple', 'spenat', 'avokado'], sure: 2 },
    { id: 'filmedbar', name: 'Fil med bär', words: ['fil med bären', 'yoghurt med bär', 'yoghurten med bär', 'gröt med bär', 'gröten med bär'], veg: ['blabar', 'hallon', 'jordgubbar', 'lingon', 'banan', 'mandel', 'solrosfron'], sure: 1 },
    { id: 'musli', name: 'Müsli', words: ['müslin', 'musli', 'fruktmüsli', 'nötmüsli', 'granola', 'granolan'], veg: ['solrosfron', 'russin', 'pumpafron', 'mandel', 'hasselnotter', 'linfron', 'kokos', 'apple'], sure: 1 },
    { id: 'wok', name: 'Wok', words: ['woken', 'kycklingwok'], veg: ['broccoli', 'morot', 'rodpaprika', 'salladslok', 'sockerarter', 'vitlok', 'pakchoi', 'champinjoner', 'cashewnotter'], sure: 4 },
    { id: 'gronsakssoppa', name: 'Grönsakssoppa', words: ['grönsakssoppan'], veg: ['morot', 'palsternacka', 'purjolok', 'gullok', 'kalrot', 'rotselleri', 'vitkal', 'orter'], sure: 4 },
    { id: 'rotsaker', name: 'Rotsaker i ugn', words: ['rotsaker', 'rotfrukter', 'ugnsrostade rotsaker'], veg: ['morot', 'palsternacka', 'rodbeta', 'gullok', 'kalrot', 'sotpotatis', 'rotselleri'], sure: 4 },
    { id: 'linssoppa', name: 'Linssoppa', words: ['linssoppan', 'linsgryta', 'linsgrytan'], veg: ['linser', 'morot', 'gullok', 'vitlok', 'tomat', 'orter'], sure: 5 },
    { id: 'pizza', name: 'Pizza', words: ['pizzan', 'pizzor'], veg: ['tomat', 'champinjoner', 'gullok', 'rodpaprika', 'oliver', 'ruccola'], sure: 1 },
    { id: 'hamburgare', name: 'Hamburgare', words: ['hamburgaren', 'burgare', 'burgaren'], veg: ['isbergssallad', 'tomat', 'rodlok', 'gurka'], sure: 3 },
    { id: 'poke', name: 'Poke bowl', words: ['poke', 'pokebowl', 'poké'], veg: ['edamame', 'avokado', 'gurka', 'morot', 'salladslok', 'rodkal', 'radisa', 'mango', 'sesamfron'], sure: 4 },
    { id: 'grekisk', name: 'Grekisk sallad', veg: ['tomat', 'gurka', 'rodlok', 'oliver', 'gronpaprika'], sure: 4 },
    { id: 'notblandning', name: 'Nötblandning', words: ['nötblandningen', 'nötmix', 'nötmixen', 'studentmix', 'studentblandning', 'studentblandningen'], veg: ['cashewnotter', 'mandel', 'hasselnotter', 'russin', 'jordnotter', 'valnotter', 'paranotter', 'pistagenotter', 'solrosfron', 'pumpafron'], sure: 3 },
    { id: 'froknacke', name: 'Fröknäcke', words: ['fröknäcket', 'fröknäckebröd', 'fröknäckebrödet', 'frökex', 'fröbröd'], veg: ['solrosfron', 'pumpafron', 'sesamfron', 'linfron', 'chiafron'], sure: 4 },
    { id: 'julbord', name: 'Julbord', veg: ['rodkal', 'gronkal', 'brysselkal', 'rodbeta', 'vitkal', 'gullok', 'apple', 'clementin', 'lingon', 'hasselnotter'], sure: 2, month: [12] },
    { id: 'midsommar', name: 'Midsommar', veg: ['radisa', 'gronsallad', 'gurka', 'sparris', 'orter', 'jordgubbar'], sure: 2, month: [6] },
  ];

  const api = { COLOURS, KINDS, GROUPS, WHOLE, VEG, BY, NOTES, SEVERAL, DISHES, soft };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GR_VEG = api;
})(typeof window !== 'undefined' ? window : globalThis);
