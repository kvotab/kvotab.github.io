/* ==========================================================================
   sru-hjalp.js — vad som ska stå på raderna

   En eller två meningar till de rader där blankettens egen text inte räcker,
   för den som fyller i med blanketten framför sig. Skrivet efter Skatte-
   verkets anvisningar: Skatteregler för aktie- och handelsbolag (SKV 294)
   och vägledningen till NE-bilagan på skatteverket.se.

   Nyckeln är blankettens namn och fältkoden. En text som är densamma på flera
   blanketter står en gång.
   ========================================================================== */

const KVOT_SRU_HJALP = (() => {
  'use strict';

  const BITRADE = 'Med uppdragstagare menas någon som inte är anställd och som har betalt för att hjälpa '
    + 'till, till exempel en redovisningskonsult. Ett råd i en enstaka fråga räknas inte. Frågan gäller '
    + 'bokslutet, inte deklarationen.';
  const REVISION = 'Med revision menas en granskning av en revisor enligt lag.';
  const BYGGNADER = 'Alla värdeminskningsavdrag till och med i år på de byggnader som finns kvar. De tas '
    + 'upp till beskattning när byggnaden säljs.';
  const MARKANLAGGNINGAR = 'Alla värdeminskningsavdrag till och med i år på de markanläggningar som finns '
    + 'kvar. De tas upp till beskattning när fastigheten säljs.';
  const EJ_BOKFORD_KOSTNAD = 'En avdragsgill kostnad som inte har minskat det bokförda resultatet, till '
    + 'exempel emissionskostnader som bokförts mot eget kapital.';
  const ACKORD = 'En bokförd ackordsvinst som är skattefri. Finns det ett underskott från tidigare år ska '
    + 'det minskas med lika mycket.';
  const FONDANDELAR = '0,4 % av fondandelarnas värde vid kalenderårets ingång. Beloppet är detsamma även '
    + 'när räkenskapsåret är kortare eller längre än tolv månader.';
  const AVSKRIVNING = 'När avdraget i deklarationen är ett annat än avskrivningen i bokföringen: den '
    + 'bokförda avskrivningen läggs till på plusraden och avdraget dras av på minusraden.';
  const EJ_AVDRAG = 'Till exempel representation över avdragsramen, föreningsavgifter, gåvor, böter, '
    + 'skattetillägg och räntan på skattekontot.';
  const avGava = (period) => EJ_AVDRAG + (period >= '2026P4'
    ? ' Gåvor i pengar till mottagare som Skatteverket har godkänt kan ge skattereduktion, i 1.16.'
    : period >= '2026P2' ? ' Gåvor i pengar som lämnats 2026 till mottagare som Skatteverket har godkänt kan ge '
      + 'skattereduktion. Den begärs som en övrig upplysning, på blankett FRI.' : '');
  const SKATTEFRIA = 'Till exempel intäktsränta på skattekontot och vinster på svenska lotterier.';

  /* En text som skiljer sig mellan åren är en funktion av perioden. */
  const TEXTER = {
    INK2: {
      1581: 'Gåvor i pengar, minst 2 000 kronor vid varje tillfälle, till mottagare som Skatteverket har godkänt. '
        + 'Skriv det som betalades under kalenderåret före det då deklarationen ska lämnas, högst 800 000 '
        + 'kronor. Skatten minskar med 20,6 % av beloppet. Det som inte går att utnyttja i år går inte att spara.',
      7104: 'Överskottet från 4.15 på INK2S. Skatten är 20,6 % av beloppet, sedan det avrundats nedåt '
        + 'till närmaste tiotal.',
      7114: 'Underskottet från 4.16 på INK2S, med det som spärrats i 4.14c. Nästa år skrivs beloppet i 4.14a.',
      7131: 'Bara för kreditinstitut vars skulder överstiger ett gränsvärde på nära 200 miljarder kronor.',
      7132: 'Underlaget, inte skatten: årets premier för tjänstepension, avsättningar enligt '
        + 'tryggandelagen, överföringar till en pensionsstiftelse och direktpension som betalats ut. '
        + 'Skatten är 24,26 %.',
      7133: 'Fylls i här i stället för i 1.4 när underlaget är negativt.',
      7153: 'Bland annat för den som har gjort avsättningar till pensioner enligt tryggandelagen.',
      7154: 'För den som har en pensionsförsäkring hos en utländsk försäkringsgivare.',
      7156: 'För den som har en kapitalförsäkring hos en utländsk försäkringsgivare.',
    },
    INK2R: {
      7301: 'Aktiekapital, uppskrivningsfond, reservfond och fond för utvecklingsutgifter.',
      7302: 'Balanserat resultat, överkursfond och årets resultat. Årets resultat ska vara med.',
      7321: 'Fonderna ger en schablonintäkt i 4.6a. En fond ska återföras senast det sjätte året efter '
        + 'avsättningen.',
      7368: 'Företagets inkomstskatt och särskilda löneskatt. Moms och arbetsgivaravgifter står i 2.48.',
      7410: 'Försäljning av varor och tjänster, utan moms och efter rabatter.',
      7411: 'Har lagret av egna produkter eller pågående arbeten ökat står ökningen här. En minskning står '
        + 'på minusraden.',
      7510: 'Har lagret av egna produkter eller pågående arbeten minskat står minskningen här. En ökning '
        + 'står på plusraden.',
      7511: 'Material till egen tillverkning, legoarbeten och underentreprenader. BAS lämnar åt företaget '
        + 'att skilja 3.5 från 3.6.',
      7512: 'Varor som säljs vidare utan att bearbetas. BAS lämnar åt företaget att skilja 3.5 från 3.6.',
      7513: 'Lokaler, resor, reklam, försäkringar, konsulter och det mesta annat i kontoklass 5 och 6.',
      7514: 'Löner, arbetsgivaravgifter, pensioner och särskild löneskatt. Pensionskostnaderna anges också '
        + 'för sig, i 4.21.',
      7515: 'Avskrivningar enligt plan och nedskrivningar. Är avdraget i deklarationen ett annat justeras '
        + 'det i 4.9.',
      7517: 'Till exempel kursförluster på rörelsens fordringar och förlust när inventarier säljs.',
      7521: 'Nedskrivningen får som regel inte dras av, och läggs då tillbaka i 4.3b.',
      7524: 'Koncernbidrag som bokförts i resultaträkningen. Ett som bokförts mot eget kapital dras av i 4.4a.',
      7419: 'Koncernbidrag som bokförts i resultaträkningen. Ett som bokförts mot eget kapital tas upp i 4.6c.',
      7420: 'En fond från ett räkenskapsår som började före 2021 räknas dessutom upp, i 4.6d.',
      7525: 'Högst 25 % av överskottet före avdraget.',
      7421: 'Överavskrivningarna har minskat. En ökning står på minusraden.',
      7526: 'Överavskrivningarna har ökat. En minskning står på plusraden.',
      7528: 'Skatten är inte avdragsgill. Den läggs tillbaka i 4.3a på INK2S.',
      7450: 'Summan av 3.1–3.25 när den är positiv. Den flyttas till 4.1 på INK2S.',
      7550: 'Summan av 3.1–3.25 när den är negativ, skriven utan minus. Den flyttas till 4.2 på INK2S.',
    },
    INK2S: {
      7650: 'Vinsten från 3.26 på INK2R.',
      7750: 'Förlusten från 3.27 på INK2R.',
      7651: 'Den bokförda skatten från 3.25 på INK2R. Den är en kostnad i bokföringen men inte avdragsgill.',
      7652: 'Nedskrivning av aktier, andelar och liknande i 3.17 som inte är avdragsgill.',
      7653: avGava,
      7751: 'Bara koncernbidrag som bokförts direkt mot eget kapital. Står bidraget i 3.19 är det redan '
        + 'avdraget.',
      7764: EJ_BOKFORD_KOSTNAD,
      7752: `${ACKORD} Det görs i 4.14b.`,
      7753: 'Utdelning på näringsbetingade andelar är skattefri. Dit hör onoterade aktier, och noterade som '
        + 'företaget äger minst tio procent av och har haft i minst ett år.',
      7754: SKATTEFRIA,
      7654: 'Statslåneräntan i slutet av november året före det kalenderår då räkenskapsåret slutar, gånger '
        + 'fonderna vid årets ingång. Räntan räknas som lägst 0,5 %. Intäkten bokförs inte.',
      7668: FONDANDELAR,
      7655: 'Bara koncernbidrag som bokförts direkt mot eget kapital. Står bidraget i 3.20 är det redan med.',
      7673: 'En återförd fond räknas upp med 4 % om den sattes av ett räkenskapsår som började 2019 eller '
        + '2020, och med 6 % om den är äldre. Här står bara uppräkningen.',
      7665: 'En skattepliktig intäkt som inte bokförts i resultaträkningen, till exempel för att '
        + 'Skatteverket har ändrat ett tidigare år utan att bokslutet rättats.',
      7755: 'Hela den bokförda vinsten på sålda aktier dras av här. Den skattepliktiga delen tas upp i 4.7e.',
      7656: 'Hela den bokförda förlusten på sålda aktier läggs till här. Den avdragsgilla delen dras av i 4.7f.',
      7756: 'Uppskovet som begärs på blankett N4, i avsnitt A2.',
      7657: 'Uppskovet som återförs på blankett N4.',
      7658: 'Den del av vinsten på sålda aktier som är skattepliktig. För näringsbetingade andelar är den noll.',
      7757: 'Den del av förlusten som får dras av. 4.7c–4.7f får tillsammans inte bli negativa: resten av '
        + 'förlusten sparas och dras av mot vinster ett senare år.',
      7758: 'Det som bokförts som intäkt eller vinst av andelen i handelsbolaget. Det tas bort här, och det '
        + 'skattemässiga resultatet från N3B kommer i stället.',
      7659: 'Överskottet i punkt 10 på blankett N3B.',
      7660: 'Det som bokförts som kostnad eller förlust på andelen i handelsbolaget. Det läggs tillbaka här.',
      7759: 'Underskottet i punkt 10 på blankett N3B.',
      7666: AVSKRIVNING,
      7765: AVSKRIVNING,
      7661: 'Skillnaden mellan det bokförda och det skattemässiga resultatet av försäljningen, när det '
        + 'skattemässiga är högre. Återförda avdrag står i 4.12.',
      7760: 'Skillnaden mellan det bokförda och det skattemässiga resultatet av försäljningen, när det '
        + 'skattemässiga är lägre.',
      7761: 'Avdraget ska också specificeras på blankett N8.',
      7662: 'De avdrag för värdeminskning, skog, substansminskning och värdehöjande reparationer som gjorts '
        + 'under innehavet av en såld fastighet.',
      7663: 'Det som inte hör hemma i någon annan punkt.',
      7762: 'Det som inte hör hemma i någon annan punkt.',
      7763: 'Hela underskottet från förra årets 1.2. Har det glömts bort ett år går det inte att ta upp '
        + 'nu: då måste det året omprövas.',
      7671: 'Den del av underskottet som faller bort för gott, till exempel efter ett ägarbyte eller ett ackord.',
      7672: 'Den del av underskottet som är spärrad tills vidare, till exempel efter en koncernbidragsspärr. '
        + 'Den följer med till 1.2.',
      7670: 'Summan av raderna ovanför när den är positiv. Den flyttas till 1.1 på INK2.',
      7770: 'Summan av raderna ovanför när den är negativ, skriven utan minus. Den flyttas till 1.2 på INK2.',
      8020: BYGGNADER,
      8021: MARKANLAGGNINGAR,
      8023: 'Hela den bokförda kostnad för avskrivning, nedskrivning, försäljning och utrangering som lagts '
        + 'tillbaka i 4.9.',
      8026: 'Lån som en aktieägare som är fysisk person har lämnat till företaget, BAS-kontona 2393 och '
        + '2893. Leverantörsskulder ska inte vara med.',
      8022: 'Alla pensionskostnader i 3.8, men inte den särskilda löneskatten.',
      8028: 'Hur mycket av underskottet i 1.2 som är spärrat. Uppgiften är frivillig.',
      8040: BITRADE,
      8044: REVISION,
    },
    INK4R: {
      7310: 'Delägarnas sammanlagda kapital när året började. Ett underskott av kapital skrivs med minus.',
      7311: 'Allt som delägarna satt in minus allt de tagit ut under året. Är uttagen störst skrivs beloppet '
        + 'med minus.',
      7314: 'Summan av 2.19–2.22.',
      7450: 'Summan av 3.1–3.17 när den är positiv. Den flyttas till 4.1 på INK4S.',
      7550: 'Summan av 3.1–3.17 när den är negativ, skriven utan minus. Den flyttas till 4.2 på INK4S.',
    },
    INK4S: {
      7652: 'Nedskrivning av aktier, andelar och liknande som inte är avdragsgill.',
      7653: EJ_AVDRAG,
      7761: 'Avdraget ska också specificeras på blankett N8.',
      7764: EJ_BOKFORD_KOSTNAD,
      7752: ACKORD,
      7754: SKATTEFRIA,
      7662: 'De avdrag för värdeminskning, skog och substansminskning som gjorts på en såld fastighet.',
      7668: FONDANDELAR,
      7766: 'Uttag som bolaget bokfört som intäkt dras av här. Delägaren tar själv upp dem på blankett N3A '
        + 'eller N3B.',
      7741: 'Det som bokförts som intäkt av en andel i ett annat handelsbolag. Det skattemässiga resultatet '
        + 'från N3B kommer i stället.',
      7641: 'Det som bokförts som kostnad för en andel i ett annat handelsbolag.',
      7666: AVSKRIVNING,
      7765: AVSKRIVNING,
      7767: 'Vinsten på en såld fastighet beskattas hos delägarna och dras därför av här.',
      7669: 'Förlusten på en såld fastighet dras av hos delägarna och läggs därför tillbaka här.',
      7768: 'Vinsten på sålda värdepapper beskattas hos delägarna och dras därför av här.',
      7643: 'Förlusten på sålda värdepapper dras av hos delägarna och läggs därför tillbaka här.',
      7670: 'Summan av raderna ovanför när den är positiv. Den delas ut på delägarna, på INK4DU.',
      7770: 'Summan av raderna ovanför när den är negativ, skriven utan minus. Den delas ut på delägarna, '
        + 'på INK4DU.',
      8020: BYGGNADER,
      8021: MARKANLAGGNINGAR,
      8022: 'Alla pensionskostnader i 3.8, men inte den särskilda löneskatten.',
      8040: BITRADE,
      8044: REVISION,
    },
    INK4DU: {
      8100: 'En blankett för varje delägare. Är delägaren ett utländskt bolag utan svenskt nummer kryssas '
        + 'rutan ovanför i.',
      8101: 'Delägarens del av överskottet i 4.12 på INK4S.',
      8102: 'Delägarens del av underskottet i 4.13 på INK4S.',
      8103: 'Det delägaren har satt in under året.',
      8104: 'Det delägaren har tagit ut under året.',
    },
    INK3R: {
      8650: 'Medlemsavgifter är inte skattepliktiga. Raden har därför ingen andra kolumn.',
      8651: 'I den första kolumnen står allt som bokförts, i den andra bara det som hör till den '
        + 'skattepliktiga verksamheten.',
      8653: 'I den andra kolumnen står bara den del som hör till den skattepliktiga verksamheten.',
      8663: 'Summan av den första kolumnen när den är positiv. Den flyttas inte vidare.',
      8763: 'Summan av den första kolumnen när den är negativ. Den flyttas inte vidare.',
      8685: 'Summan av den andra kolumnen när den är positiv. Den flyttas till 7.1 på INK3S.',
      8785: 'Summan av den andra kolumnen när den är negativ. Den flyttas till 7.2 på INK3S.',
    },
    INK3S: {
      8787: 'Underskottet från förra årets 7.10.',
      8688: 'Statslåneräntan i slutet av november året före det kalenderår då räkenskapsåret slutar, gånger '
        + 'fonderna vid årets ingång.',
      8693: FONDANDELAR,
      8696: 'En återförd fond räknas upp med 4 % om den sattes av ett räkenskapsår som började 2019 eller '
        + '2020, och med 6 % om den är äldre.',
      8695: 'Summan av raderna ovanför. Den förs till 1.1 på huvudblanketten, som inte går att lämna med fil.',
      8795: 'Summan av raderna ovanför. Den förs till 1.2 på huvudblanketten, som inte går att lämna med fil.',
      8040: BITRADE,
      8044: REVISION,
    },
    INK3K: {
      8705: 'Underskottet från förra årets 2.17.',
      8607: FONDANDELAR,
      8610: 'Summan av raderna ovanför. Den förs till 1.1 på huvudblanketten, som inte går att lämna med fil.',
      8710: 'Summan av raderna ovanför. Den förs till 1.2 på huvudblanketten, som inte går att lämna med fil.',
    },
    N3B: {
      7030: 'En blankett för varje handelsbolag.',
      7015: 'Handelsbolagets räkenskapsår, som kan vara ett annat än delägarens.',
      7800: 'Uppgiften kommer från handelsbolaget, som lämnar den på INK4DU.',
      7900: 'Uppgiften kommer från handelsbolaget, som lämnar den på INK4DU.',
      7911: 'Till exempel en utdelning som handelsbolaget tagit upp och som hade varit skattefri för delägaren '
        + 'själv.',
      7905: 'Underskottet som sparades i punkt 9 förra året.',
      7805: 'En kommanditdelägare får dra av underskott med högst det belopp som har satts in eller utfästs. '
        + 'Resten sparas här till nästa år.',
      7830: 'Summan av punkt 1–9. Den förs till 4.8b på INK2S eller INK4S.',
      7930: 'Summan av punkt 1–9. Den förs till 4.8d på INK2S eller INK4S.',
      7806: 'Punkt 11–17 fylls bara i av ett handelsbolag som äger andel i ett annat handelsbolag.',
      8080: 'Det belopp som kommanditdelägarens ansvar är begränsat till.',
    },
    NE: {
      7020: 'Vad verksamheten går ut på, i några ord.',
      7021: 'Verksamheten är passiv om du har arbetat i den mindre än en tredjedel av en heltid. Då är '
        + 'överskottet inte underlag för egenavgifter utan för särskild löneskatt.',
      7023: 'Förenklat årsbokslut får göras när omsättningen normalt är högst tre miljoner kronor. Rutan '
        + 'kryssas i av den som gjort ett vanligt årsbokslut.',
      7025: 'Bara när verksamheten drivs tillsammans med någon annan: den som redovisar alla tillgångar, '
        + 'skulder, intäkter och kostnader.',
      7240: 'Är lagret värt högst 5 000 kronor behöver det inte tas upp.',
      7300: 'Tillgångarna minus skulderna.',
      7320: 'Ska vara tom i ett förenklat årsbokslut.',
      7330: 'Ska vara tom i ett förenklat årsbokslut.',
      7400: 'Försäljning som det är moms på, utan momsen.',
      7401: 'Försäljning utan moms, till exempel vård, utbildning och viss kultur, och bidrag.',
      7402: 'Värdet av att privat använda verksamhetens bil eller bostad, om det är bokfört.',
      7500: 'Har lagret ökat minskas beloppet med ökningen. Har det minskat ökas det med minskningen.',
      7501: 'Lokaler, bil, telefon, reklam, försäkringar och andra kostnader.',
      7440: 'Summan av R1–R10. Den flyttas till R12.',
      7600: 'Resultatet från R11.',
      7601: 'Till exempel representation, föreningsavgifter, böter, skattetillägg, räntan på skattekontot och '
        + 'egna pensionspremier som bokförts som kostnad.',
      7700: 'Till exempel intäktsränta på skattekontot och ränta på skogskonto.',
      7602: 'En inkomst som ska beskattas i år men som inte är bokförd som intäkt.',
      7701: 'En avdragsgill utgift som inte är bokförd som kostnad. Egna pensionspremier dras av i R38.',
      7702: 'Drivs verksamheten med någon annan: den andres del av överskottet, eller din del av ett '
        + 'underskott som den andre har redovisat.',
      7603: 'Drivs verksamheten med någon annan: den andres del av underskottet, eller din del av ett '
        + 'överskott som den andre har redovisat.',
      7614: 'Fylls i av den som är medhjälpande make: den del av överskottet som du beskattas för.',
      7703: 'Den del av överskottet som din medhjälpande make beskattas för.',
      7704: (period) => 'Till exempel resor mellan bostaden och arbetet, för den del som överstiger '
        + `${period >= '2026P4' ? '15 000' : '11 000'} kronor.`,
      7604: 'En bokförd kostnad som inte får dras av, eller en intäkt som inte bokförts, när ingen annan rad '
        + 'passar.',
      7705: 'Underskottet i R48 på förra årets blankett.',
      7706: 'Avdraget bokförs inte. Det ska också specificeras på blankett N8.',
      7605: 'Avdrag för värdeminskning, skog och substansminskning på en såld näringsfastighet.',
      7606: 'Det som tagits ut från kontot under året ska beskattas nu.',
      7707: 'Pengarna ska vara insatta senast den dag deklarationen ska lämnas.',
      7708: 'Frivillig. Fördelningsbeloppet räknas ut på hjälpblankett SKV 2196. Samma belopp tas upp på '
        + 'Inkomstdeklaration 1, punkt 11.1.',
      7607: 'Tvingande när kapitalunderlaget är tillräckligt negativt. Samma belopp dras av på '
        + 'Inkomstdeklaration 1, punkt 11.2.',
      7608: 'En fond ska återföras senast det sjätte året efter avsättningen.',
      7709: 'Högst 30 % av överskottet i R33.',
      7710: 'Högst överskottet i R35. Samma belopp tas upp på Inkomstdeklaration 1, punkt 12.1.',
      7609: 'Samma belopp tas upp på Inkomstdeklaration 1, punkt 12.2.',
      7711: 'Premierna ska vara bokförda som eget uttag, inte som kostnad. Samma belopp tas upp på '
        + 'Inkomstdeklaration 1, punkt 10.6.',
      7712: '24,26 % av beloppet i R38.',
      7610: 'Avdraget i R43 på förra årets blankett. Det ersätts av de avgifter som påfördes, i R41.',
      7713: 'Avgifterna enligt förra årets slutskattebesked.',
      7714: 'Högst 25 % av överskottet i R42, 20 % i en passiv verksamhet. Den som bara betalar '
        + 'ålderspensionsavgift, på grund av sin ålder, hel ålderspension eller hel sjuk- eller '
        + 'aktivitetsersättning, får dra av högst 10 %.',
      7611: 'Bara sjukpenning som grundar sig på inkomsten av den här verksamheten. Den ska inte vara bokförd.',
      7612: 'Underskott i en verksamhet som är konstnärlig eller högst fem år gammal kan dras av som allmänt '
        + 'avdrag, med högst 100 000 kronor om året. Samma belopp tas upp på Inkomstdeklaration 1, punkt 14.1.',
      7613: 'Underskott som dras av mot en vinst på fastighet eller bostadsrätt i näringsverksamheten.',
      7630: 'Summan av R12–R46 när den är positiv. Den ska föras in på Inkomstdeklaration 1, punkt 10.1 eller, '
        + 'för en passiv verksamhet, 10.3.',
      7730: 'Summan av R12–R46 när den är negativ, skriven utan minus. Den ska föras in på '
        + 'Inkomstdeklaration 1, punkt 10.2 eller 10.4, och nästa år i R24.',
      8000: 'Kryssas inte i för en privat bil som dragits av enligt schablon.',
      8002: 'Avdraget för resor i verksamheten med en bil som är din privata.',
      8003: 'Beloppet ska samtidigt tas bort från det som är förifyllt på Inkomstdeklaration 1, punkt 8.1.',
      8006: BYGGNADER,
      8007: MARKANLAGGNINGAR,
      8009: 'Fylls i när R30 är ifylld eller när det sparade fördelningsbeloppet har ökat. Från SKV 2196.',
      8010: 'Fylls i när R31 är ifylld. Från SKV 2196.',
      8011: 'Från SKV 2196.',
      8012: 'Fylls i när det finns en expansionsfond kvar. Från SKV 2196.',
      8046: BITRADE,
    },
    FRI: {
      99: 'Skriv vilken blankett och punkt det gäller.',
    },
  };

  /* NEA har samma rader som den första sidan av NE. */
  TEXTER.NEA = Object.fromEntries(['7020', '7025', '7240', '7300', '7320', '7330', '7400', '7401', '7402',
    '7500', '7501', '7440', '7600', '7601', '7700', '7602', '7701'].map(k => [k, TEXTER.NE[k]]));
  Object.assign(TEXTER.NEA, {
    7014: 'Numret sätts när det finns flera blanketter NEA.',
    7680: 'Förs till R19 på blankett NE.',
    7780: 'Förs till R18 på blankett NE.',
  });

  /** Hjälptexten till en rad på blanketten för en period, eller ''. */
  function hjalp(namn, kod, period) {
    const text = (TEXTER[namn] || {})[kod] || '';
    return typeof text === 'function' ? text(period) : text;
  }

  return { hjalp };
})();

if (typeof module === 'object' && module.exports) module.exports = KVOT_SRU_HJALP;
