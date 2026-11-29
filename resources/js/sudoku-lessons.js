/* ==========================================================================
   SUDOKU - THE LESSONS

   One lesson for each technique, or family of techniques, of sudoku.html,
   in English and Swedish: what it is, why it works and how to spot it. A
   lesson names the logic solver's techniques it covers (`techs`); the page
   shows it on a real position from the library where one of them is the
   next step, and its practice serves such positions.
   ========================================================================== */

const SU_LESSONS = (() => {
  'use strict';

  // [id, level, techs, title [en, sv], paragraphs { en: [...], sv: [...] }]
  const L = [
    ['fullHouse', 1, ['fullHouse'], ['Full house', 'Sista rutan'], {
      en: [
        'Every row, every column and every box holds each digit from 1 to 9 exactly once. When a unit has only one empty cell left, that cell must take the one digit the unit is still missing.',
        'It is the easiest step of all: look for rows, columns and boxes that are nearly full.',
      ],
      sv: [
        'Varje rad, varje kolumn och varje box har var och en av siffrorna 1 till 9 exakt en gång. När en enhet bara har en tom ruta kvar måste den rutan få den enda siffra som enheten fortfarande saknar.',
        'Det är det lättaste steget av alla: leta efter rader, kolumner och boxar som nästan är fulla.',
      ],
    }],
    ['hiddenSingle', 1, ['hiddenSingleBox', 'hiddenSingleLine'], ['Hidden singles', 'Gömda singlar'], {
      en: [
        'Pick a digit and a box. Every copy of that digit already on the board rules it out of its own row, its column and its box. Draw those lines through the box in your mind: when only one empty cell is left that the digit can reach, the digit goes there.',
        'The same works in a row or a column. Scanning a digit across the board like this (cross-hatching) is how most sudokus are started, and the easiest levels need nothing else.',
      ],
      sv: [
        'Välj en siffra och en box. Varje exemplar av siffran som redan står på brädet utesluter den från sin rad, sin kolumn och sin box. Dra de linjerna genom boxen i tanken: när bara en tom ruta finns kvar som siffran kan nå, hamnar siffran där.',
        'Samma sak fungerar i en rad eller en kolumn. Att söka av brädet siffra för siffra så här är hur de flesta sudokun börjar, och de lättaste nivåerna behöver inget annat.',
      ],
    }],
    ['nakedSingle', 2, ['nakedSingle'], ['Naked singles', 'Nakna singlar'], {
      en: [
        'Look at one cell instead of one digit: collect the digits in its row, its column and its box. If eight different digits are there, only the ninth can go in the cell.',
        'With notes filled in, a naked single is a cell with a single note left.',
      ],
      sv: [
        'Titta på en ruta i stället för en siffra: samla siffrorna i dess rad, kolumn och box. Står åtta olika siffror där kan bara den nionde stå i rutan.',
        'Med anteckningar ifyllda är en naken singel en ruta med bara en anteckning kvar.',
      ],
    }],
    ['locked', 3, ['pointing', 'claiming'], ['Locked candidates', 'Låsta kandidater'], {
      en: [
        'Pointing: when, inside a box, all the places for a digit lie in one row (or one column), the box will put that digit in that row. The rest of the row, outside the box, cannot have it.',
        'Claiming works the other way round: when, in a row or column, all the places for a digit lie inside one box, the row gets the digit in that box, and the box’s other cells cannot have it.',
        'Neither places a digit by itself, but the candidates it removes often open up a single somewhere else.',
      ],
      sv: [
        'Pekande: när alla platser för en siffra inne i en box ligger i samma rad (eller kolumn), kommer boxen att ställa siffran i den raden. Resten av raden, utanför boxen, kan inte ha den.',
        'Det omvända: när alla platser för en siffra i en rad eller kolumn ligger inne i samma box, får raden siffran i den boxen, och boxens övriga rutor kan inte ha den.',
        'Ingen av dem ställer ut en siffra själv, men kandidaterna de tar bort öppnar ofta en singel någon annanstans.',
      ],
    }],
    ['nakedSubsets', 3, ['nakedPair', 'nakedTriple', 'nakedQuad'], ['Naked pairs, triples and quads', 'Nakna par, tripplar och kvartetter'], {
      en: [
        'Two cells in a unit that both hold just the same two candidates, say 4 and 7, must share those two digits between them. No other cell of the unit can be 4 or 7.',
        'The same goes for three cells that hold only three candidates between them (not every cell needs all three: 2 7, 2 9 and 7 9 is a triple), and for four cells with four.',
        'Look for cells with few candidates that share a row, a column or a box.',
      ],
      sv: [
        'Två rutor i en enhet som båda bara har samma två kandidater, säg 4 och 7, måste dela de två siffrorna mellan sig. Ingen annan ruta i enheten kan vara 4 eller 7.',
        'Samma sak gäller tre rutor som tillsammans bara har tre kandidater (alla behöver inte ha alla tre: 2 7, 2 9 och 7 9 är en trippel), och fyra rutor med fyra.',
        'Leta efter rutor med få kandidater som delar rad, kolumn eller box.',
      ],
    }],
    ['hiddenSubsets', 3, ['hiddenPair', 'hiddenTriple', 'hiddenQuad'], ['Hidden pairs, triples and quads', 'Gömda par, tripplar och kvartetter'], {
      en: [
        'Turn a naked subset around: if two digits can only go in the same two cells of a unit, those two cells must hold those two digits, whatever else is noted in them. Every other candidate in the two cells can go.',
        'Three digits confined to three cells, or four to four, work the same way. They are “hidden” because the cells’ other candidates hide the pattern.',
      ],
      sv: [
        'Vänd på en naken grupp: om två siffror bara kan stå i samma två rutor i en enhet, måste de rutorna ha de två siffrorna, vad som än står antecknat i dem. Alla andra kandidater i de två rutorna kan tas bort.',
        'Tre siffror som bara får plats i tre rutor, eller fyra i fyra, fungerar likadant. De är ”gömda” eftersom rutornas andra kandidater döljer mönstret.',
      ],
    }],
    ['xWing', 4, ['xWing'], ['X-Wing', 'X-Wing'], {
      en: [
        'Take one digit. Find two rows where it has exactly two places each, and those places sit in the same two columns. The four cells make the corners of a rectangle.',
        'Each of the two rows needs the digit once, and both must put it in those two columns, on opposite corners. Either way the two columns get their digit from these two rows, so the digit can be removed from every other cell of the two columns.',
        'It works with rows and columns swapped, too. Scan one digit at a time and look for rows (or columns) where it has only two places.',
      ],
      sv: [
        'Ta en siffra. Hitta två rader där den har exakt två platser var, och platserna står i samma två kolumner. De fyra rutorna bildar hörnen i en rektangel.',
        'Var och en av raderna behöver siffran en gång, och båda måste ställa den i de två kolumnerna, i motsatta hörn. Hur det än blir får de två kolumnerna sin siffra från de här raderna, så siffran kan tas bort ur alla andra rutor i kolumnerna.',
        'Det fungerar lika bra med rader och kolumner ombytta. Sök av en siffra i taget och leta efter rader (eller kolumner) där den bara har två platser.',
      ],
    }],
    ['bigFish', 4, ['swordfish', 'jellyfish'], ['Swordfish and Jellyfish', 'Swordfish och Jellyfish'], {
      en: [
        'An X-Wing grown by one: three rows where a digit’s places all lie within the same three columns (each row with two or three of them). The three rows need three copies of the digit, and they can only come from the three columns, so the columns’ other cells lose the digit.',
        'With four rows and four columns it is called a Jellyfish. These patterns are rarer and harder to see; filling in notes and looking at one digit at a time helps.',
      ],
      sv: [
        'En X-Wing som vuxit med ett: tre rader där en siffras platser alla ligger inom samma tre kolumner (två eller tre i varje rad). De tre raderna behöver tre exemplar av siffran, och de kan bara komma från de tre kolumnerna, så kolumnernas övriga rutor förlorar siffran.',
        'Med fyra rader och fyra kolumner kallas det en Jellyfish. Mönstren är ovanligare och svårare att se; att fylla i anteckningar och titta på en siffra i taget hjälper.',
      ],
    }],
    ['skyscraper', 4, ['skyscraper'], ['Skyscraper', 'Skyscraper'], {
      en: [
        'Two rows where a digit has exactly two places each. One end of each pair stands in the same column (the base of the two towers); the other ends do not line up (the tops).',
        'The two cells at the base share a column, so at most one of them holds the digit. So at least one top holds it, and any cell that sees both tops cannot.',
      ],
      sv: [
        'Två rader där en siffra har exakt två platser var. En ände av varje par står i samma kolumn (tornens fot); de andra ändarna står inte i linje (topparna).',
        'De två rutorna vid foten delar kolumn, så högst en av dem har siffran. Alltså har minst en topp den, och en ruta som ser båda topparna kan inte ha den.',
      ],
    }],
    ['twoStringKite', 4, ['twoStringKite'], ['2-String Kite', '2-String Kite'], {
      en: [
        'A row and a column where a digit has exactly two places each, with one cell of each pair in the same box (but not the same cell). Like two strings tied together in that box.',
        'The two cells in the box cannot both hold the digit, so one of the far ends does. The cell where the far ends’ row and column cross sees both, and loses the digit.',
      ],
      sv: [
        'En rad och en kolumn där en siffra har exakt två platser var, med en ruta av varje par i samma box (men inte samma ruta). Som två snören knutna ihop i boxen.',
        'De två rutorna i boxen kan inte båda ha siffran, så en av de bortre ändarna har den. Rutan där de bortre ändarnas rad och kolumn korsas ser båda, och förlorar siffran.',
      ],
    }],
    ['yWing', 4, ['yWing'], ['XY-Wing', 'XY-Wing'], {
      en: [
        'Three cells with two candidates each: a pivot with x and y, and two cells it sees (the pincers), one with x and z, the other with y and z.',
        'If the pivot is x, the first pincer must be z; if it is y, the second pincer must be z. Either way one pincer is z, so a cell that sees both pincers cannot be z.',
        'Look for cells with two candidates, and for three of them whose digits close a triangle.',
      ],
      sv: [
        'Tre rutor med två kandidater var: en mittruta med x och y, och två rutor den ser (tångarna), den ena med x och z, den andra med y och z.',
        'Är mittrutan x måste den första tången vara z; är den y måste den andra vara z. Hur det än blir är en tång z, så en ruta som ser båda tångarna kan inte vara z.',
        'Leta efter rutor med två kandidater, och tre av dem vars siffror sluter en triangel.',
      ],
    }],
    ['xyzWing', 4, ['xyzWing'], ['XYZ-Wing', 'XYZ-Wing'], {
      en: [
        'An XY-Wing whose pivot holds three candidates, x, y and z, while the pincers hold x z and y z. Now the pivot itself may be the z.',
        'Whichever digit the pivot takes, one of the three cells is z, so only a cell that sees all three cells loses z. Such cells lie in the pivot’s box, next to it.',
      ],
      sv: [
        'En XY-Wing vars mittruta har tre kandidater, x, y och z, medan tångarna har x z och y z. Nu kan mittrutan själv vara z.',
        'Vilken siffra mittrutan än får är en av de tre rutorna z, så bara en ruta som ser alla tre förlorar z. Sådana rutor ligger i mittrutans box, intill den.',
      ],
    }],
    ['turbotFish', 5, ['turbotFish'], ['Turbot fish', 'Turbot fish'], {
      en: [
        'A strong link says that of two candidates at least one is true: a digit with only two places in a unit. A weak link says at most one is true: the same digit in two cells that see each other.',
        'A turbot fish is three links on one digit: strong, weak, strong. If the first end is not the digit, the strong link makes the next cell true, the weak link makes the third false, and the last strong link makes the far end true. So one of the two ends holds the digit, and cells that see both ends lose it.',
        'The Skyscraper and the 2-String Kite are turbot fish with names of their own.',
      ],
      sv: [
        'En stark länk säger att av två kandidater är minst en sann: en siffra med bara två platser i en enhet. En svag länk säger att högst en är sann: samma siffra i två rutor som ser varandra.',
        'En turbot fish är tre länkar för en siffra: stark, svag, stark. Är den första änden inte siffran gör den starka länken nästa ruta sann, den svaga gör den tredje falsk, och den sista starka länken gör den bortre änden sann. Alltså har en av ändarna siffran, och rutor som ser båda ändarna förlorar den.',
        'Skyscraper och 2-String Kite är turbot fish med egna namn.',
      ],
    }],
    ['emptyRectangle', 5, ['emptyRectangle'], ['Empty rectangle', 'Empty rectangle'], {
      en: [
        'Inside one box, every place for a digit lies in one row or one column of the box: an L, a T or a cross, with an empty corner of four cells.',
        'Add a strong link outside the box whose one end lies in the cross’s row (or column). If the cell where the other end’s line crosses the cross’s other line held the digit, the two together would leave the box with no place for it. So that cell cannot.',
      ],
      sv: [
        'Inne i en box ligger varje plats för en siffra i en av boxens rader eller kolumner: ett L, ett T eller ett kors, med ett tomt hörn på fyra rutor.',
        'Lägg till en stark länk utanför boxen med en ände i korsets rad (eller kolumn). Om rutan där den andra ändens linje korsar korsets andra linje hade siffran, skulle de två tillsammans lämna boxen utan plats för den. Så den rutan kan inte ha den.',
      ],
    }],
    ['wWing', 5, ['wWing'], ['W-Wing', 'W-Wing'], {
      en: [
        'Two cells far apart with the same two candidates, x and y, and a strong link on x whose two ends see one cell each.',
        'If the first cell is not y, it is x; then the strong link’s end beside it is not x, so its other end is x, and the second cell cannot be x: it is y. So one of the two cells is y, and anything that sees both cannot be.',
      ],
      sv: [
        'Två rutor långt ifrån varandra med samma två kandidater, x och y, och en stark länk på x vars ändar ser var sin ruta.',
        'Är den första rutan inte y är den x; då är länkens ände bredvid den inte x, så dess andra ände är x, och den andra rutan kan inte vara x: den är y. Alltså är en av de två rutorna y, och det som ser båda kan inte vara det.',
      ],
    }],
    ['remotePair', 5, ['remotePair'], ['Remote pairs', 'Remote pairs'], {
      en: [
        'A chain of cells that all hold just the same two candidates, each seeing the next. Along the chain the two digits must alternate.',
        'So two cells an odd number of steps apart (the first and the fourth, say) hold different digits: one x, one y. A cell that sees both of them can be neither.',
      ],
      sv: [
        'En kedja av rutor som alla bara har samma två kandidater, där varje ruta ser nästa. Längs kedjan måste de två siffrorna växla.',
        'Två rutor ett udda antal steg isär (den första och den fjärde, till exempel) har alltså olika siffror: en x och en y. En ruta som ser båda kan inte vara någon av dem.',
      ],
    }],
    ['simpleColouring', 5, ['simpleColouring'], ['Simple colouring', 'Enkel färgning'], {
      en: [
        'Take one digit and follow its strong links (units where it has only two places) from cell to cell, colouring them in turn: blue, orange, blue... Along every link one end is true and the other false, so either every blue cell holds the digit or every orange one does.',
        'Colour trap: a cell outside the chain that sees a blue and an orange cell cannot hold the digit. Colour wrap: if two cells of one colour see each other, that colour is false, and the digit goes from all its cells.',
      ],
      sv: [
        'Ta en siffra och följ dess starka länkar (enheter där den bara har två platser) från ruta till ruta, och färga dem om vartannat: blå, orange, blå... Längs varje länk är den ena änden sann och den andra falsk, så antingen har alla blå rutor siffran eller alla orange.',
        'Färgfälla: en ruta utanför kedjan som ser en blå och en orange ruta kan inte ha siffran. Färgkrock: om två rutor med samma färg ser varandra är den färgen falsk, och siffran tas bort ur alla dess rutor.',
      ],
    }],
    ['uniqueRect', 5, ['uniqueRect1', 'uniqueRect2', 'uniqueRect3', 'uniqueRect4', 'uniqueRect6', 'hiddenRect'], ['Unique rectangles', 'Unika rektanglar'], {
      en: [
        'A proper sudoku has one solution. Four cells in two rows, two columns and two boxes that ended up as x y / y x could swap their digits and give a second solution, so that can never be the end of a proper puzzle.',
        'Type 1: three of the cells hold just x and y; the fourth has more. It must not become x or y, so both go from it. Type 2: the two extra cells hold one same extra digit z; one of them must be z. Type 3: the extra digits act like one cell in a naked subset. Type 4: one of x and y has a strong link along the extra cells, so the other digit goes from both. Type 6 and the hidden rectangle use strong links the same way.',
        'These steps rely on the puzzle having one solution. Every puzzle in the library does; a puzzle you type in is checked first.',
      ],
      sv: [
        'Ett riktigt sudoku har en lösning. Fyra rutor i två rader, två kolumner och två boxar som slutade som x y / y x kunde byta siffror och ge en andra lösning, så det kan aldrig bli slutet på ett riktigt pussel.',
        'Typ 1: tre av rutorna har bara x och y; den fjärde har fler. Den får inte bli x eller y, så båda tas bort ur den. Typ 2: de två extra rutorna har samma extra siffra z; en av dem måste vara z. Typ 3: de extra siffrorna fungerar som en ruta i en naken grupp. Typ 4: en av x och y har en stark länk längs de extra rutorna, så den andra siffran tas bort ur båda. Typ 6 och den gömda rektangeln använder starka länkar på samma sätt.',
        'Stegen bygger på att pusslet har en lösning. Alla pussel i biblioteket har det; ett pussel du skriver in kontrolleras först.',
      ],
    }],
    ['bugPlusOne', 5, ['bugPlusOne'], ['BUG+1', 'BUG+1'], {
      en: [
        'A bivalue universal grave: every empty cell has exactly two candidates and every digit two places in every unit. Such a board always has more than one solution.',
        'When all empty cells but one have two candidates, and that one has three, the odd cell must take the digit that would otherwise leave three places in its row, column and box. Otherwise the board would be such a grave.',
      ],
      sv: [
        'En ”bivalue universal grave”: varje tom ruta har exakt två kandidater och varje siffra två platser i varje enhet. Ett sådant bräde har alltid mer än en lösning.',
        'När alla tomma rutor utom en har två kandidater, och den har tre, måste den udda rutan få den siffra som annars skulle ha tre platser i sin rad, kolumn och box. Annars blev brädet en sådan grav.',
      ],
    }],
    ['finnedFish', 5, ['finnedXWing', 'finnedSwordfish', 'finnedJellyfish'], ['Finned fish', 'Fiskar med fena'], {
      en: [
        'An X-Wing (or Swordfish, or Jellyfish) that would work if it were not for one or two extra candidates in a base row: the fin. The fin lies in one box.',
        'Either a fin holds the digit, or the fish works without it. Cells that lose the digit both ways are the cover columns’ cells inside the fin’s box. When the fin replaces a corner of the fish altogether it is called sashimi.',
      ],
      sv: [
        'En X-Wing (eller Swordfish, eller Jellyfish) som skulle fungera om det inte vore för en eller två extra kandidater i en basrad: fenan. Fenan ligger i en box.',
        'Antingen har fenan siffran, eller så fungerar fisken utan den. Rutor som förlorar siffran åt båda hållen är täckkolumnernas rutor inne i fenans box. När fenan helt ersätter ett hörn i fisken kallas den sashimi.',
      ],
    }],
    ['multiColouring', 6, ['multiColouring'], ['Multi-colouring', 'Multifärgning'], {
      en: [
        'Colour two separate chains of strong links on one digit, each in its own pair of colours. Each chain has one true colour.',
        'When a colour of the first chain sees a colour of the second, those two cannot both be true, so one of the other two colours is. Cells that see both of those lose the digit; and a colour that sees both colours of the other chain is false.',
      ],
      sv: [
        'Färga två skilda kedjor av starka länkar för en siffra, var och en i sitt färgpar. Varje kedja har en sann färg.',
        'När en färg i den första kedjan ser en färg i den andra kan de två inte båda vara sanna, så en av de andra två färgerna är det. Rutor som ser båda de färgerna förlorar siffran; och en färg som ser båda färgerna i den andra kedjan är falsk.',
      ],
    }],
    ['xChain', 6, ['xChain'], ['X-Chains', 'X-kedjor'], {
      en: [
        'A longer turbot fish: a chain on one digit whose links alternate strong and weak, starting and ending with a strong link. If the first cell is not the digit, the links force the last cell to be it, so one of the two ends holds the digit, and any cell that sees both ends loses it.',
        'A link may also run to two or three cells of one box and one line taken together (a group): the digit is in one of them.',
      ],
      sv: [
        'En längre turbot fish: en kedja för en siffra vars länkar växlar mellan stark och svag, och som börjar och slutar med en stark länk. Är den första rutan inte siffran tvingar länkarna den sista att vara det, så en av ändarna har siffran, och varje ruta som ser båda ändarna förlorar den.',
        'En länk kan också gå till två eller tre rutor i samma box och linje tagna tillsammans (en grupp): siffran står i en av dem.',
      ],
    }],
    ['xyChain', 6, ['xyChain'], ['XY-Chains', 'XY-kedjor'], {
      en: [
        'A chain of cells with two candidates each, each cell seeing the next and sharing a digit with it. If the first cell is not x, it is its other digit, which the next cell then cannot be, so that cell is its other digit, and so on down the chain.',
        'When the last cell is forced to x, either the first cell or the last is x, and cells that see both lose x. An XY-Wing is the shortest XY-Chain.',
      ],
      sv: [
        'En kedja av rutor med två kandidater var, där varje ruta ser nästa och delar en siffra med den. Är den första rutan inte x är den sin andra siffra, som nästa ruta då inte kan vara, så den rutan är sin andra siffra, och så vidare längs kedjan.',
        'När den sista rutan tvingas bli x är antingen den första eller den sista rutan x, och rutor som ser båda förlorar x. En XY-Wing är den kortaste XY-kedjan.',
      ],
    }],
    ['aic', 6, ['aic'], ['Alternating inference chains', 'Alternerande kedjor'], {
      en: [
        'The general chain: strong and weak links in turn, through any digit and any cell. Inside a cell, two candidates form a strong link when they are the only two; across cells, a digit forms one when it has only two places in a unit.',
        'Either the chain’s first candidate or its last is true. With the same digit at both ends, cells that see both lose it; with different digits in cells that see each other, each end loses the other’s digit.',
      ],
      sv: [
        'Den allmänna kedjan: starka och svaga länkar om vartannat, genom vilken siffra och vilken ruta som helst. Inne i en ruta bildar två kandidater en stark länk när de är de enda två; mellan rutor bildar en siffra en när den bara har två platser i en enhet.',
        'Antingen är kedjans första eller sista kandidat sann. Med samma siffra i båda ändar förlorar rutor som ser båda den; med olika siffror i rutor som ser varandra förlorar varje ände den andras siffra.',
      ],
    }],
    ['als', 6, ['alsXZ', 'alsXYWing'], ['Almost locked sets', 'Nästan låsta grupper'], {
      en: [
        'An almost locked set (ALS) is n cells of one unit with n + 1 candidates between them. Take any one of those digits away, and the rest are locked into the cells.',
        'ALS-XZ: two such sets share a digit X that every copy in one set sees every copy in the other, so at most one set gets X, and the other is locked. If both also hold Z, one of them holds Z, and cells that see every Z in both sets lose it. ALS-XY-Wing joins three sets in the same way.',
      ],
      sv: [
        'En nästan låst grupp (ALS) är n rutor i en enhet med n + 1 kandidater tillsammans. Ta bort en av siffrorna, så är resten låsta i rutorna.',
        'ALS-XZ: två sådana grupper delar en siffra X där varje exemplar i den ena ser varje exemplar i den andra, så högst en grupp får X och den andra är låst. Har båda också Z har en av dem Z, och rutor som ser varje Z i båda grupperna förlorar den. ALS-XY-Wing förenar tre grupper på samma sätt.',
      ],
    }],
    ['sueDeCoq', 6, ['sueDeCoq'], ['Sue de Coq', 'Sue de Coq'], {
      en: [
        'Two or three empty cells where a box meets a line, holding at least two candidates more than they have cells. Find a set of cells in the rest of the line, and another in the rest of the box, that account for those candidates with no digit in common.',
        'Then the line set’s digits are locked in the line and the box set’s digits in the box: the rest of the line loses the first, the rest of the box the second.',
      ],
      sv: [
        'Två eller tre tomma rutor där en box möter en linje, med minst två kandidater fler än rutor. Hitta en grupp rutor i resten av linjen, och en annan i resten av boxen, som täcker de kandidaterna utan någon gemensam siffra.',
        'Då är linjegruppens siffror låsta i linjen och boxgruppens i boxen: resten av linjen förlorar de första, resten av boxen de andra.',
      ],
    }],
    ['forcing', 7, ['forcingChain', 'forcingNet'], ['Forcing chains', 'Tvingande kedjor'], {
      en: [
        'When nothing else helps: suppose a candidate is true and follow the singles that come of it. If the board breaks (a cell with no candidate left, a digit with no place in a unit), the supposition was wrong.',
        'Or follow every candidate of one cell (or every place of a digit in a unit): what all of them lead to is true. A forcing net follows more than singles along the way. Extreme puzzles need these steps.',
      ],
      sv: [
        'När inget annat hjälper: anta att en kandidat är sann och följ singlarna som följer av det. Går brädet sönder (en ruta utan kandidater, en siffra utan plats i en enhet) var antagandet fel.',
        'Eller följ varje kandidat i en ruta (eller varje plats för en siffra i en enhet): det som alla leder till är sant. Ett tvingande nät följer mer än singlar på vägen. Extrema pussel behöver de här stegen.',
      ],
    }],
  ];

  const LESSONS = L.map(([id, level, techs, title, text]) => ({ id, level, techs, title, text }));
  const BY_ID = {};
  for (const l of LESSONS) BY_ID[l.id] = l;
  const OF_TECH = {};
  for (const l of LESSONS) for (const t of l.techs) OF_TECH[t] = l.id;

  return { LESSONS, BY_ID, OF_TECH };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = SU_LESSONS;
