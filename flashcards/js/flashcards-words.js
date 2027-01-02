/* ==========================================================================
   GLOSOR - THE WORDS, AND HOW AN ANSWER IS READ

   Everything flashcards.html knows about English and Spanish lives here,
   apart from the page, so it can be tested in Node (flashcards/tests):
   the themes and their words, the cards made from them, how a
   typed answer is judged, the pupil's own word lists and the links that
   share them, and the Leitner boxes that say when a word is due again. How
   words are written apart from that - short forms, American spelling, words
   that sound alike, letters and tiles - is in flashcards-spell.js.

   A WORD is one line of a theme: the Swedish, the English and the Spanish,
   and a picture where one helps. Either language may be missing (Spanish
   says "tener hambre" where Swedish and English have an adjective). In a
   field, "|" separates answers that are all right ("mum|mom|mother"); the
   first is the one shown. " / " is shown as it is, and each side of it is
   right on its own ("mormor / farmor").

   A CARD is a word asked one way: "till" (Swedish on the front, the
   language on the back - producing the word, the harder skill) or "fran"
   (the other way round - recognising it). A few themes ask something else:
   the forms of an English irregular verb, el or la for a Spanish noun, and
   a Spanish verb in the present tense.

   Progress is kept per card KEY. The key is made from the words
   themselves, so "hund = dog" in the pupil's own list is the same card as
   in the theme Djur.
   ========================================================================== */

const FC_WORDS = (() => {
  'use strict';

  const S = typeof FC_SPELL !== 'undefined' ? FC_SPELL : require('./flashcards-spell.js');

  const LANGS = {
    en: { name: 'engelska', Name: 'Engelska', speech: ['en-GB', 'en-US', 'en-AU', 'en'] },
    es: { name: 'spanska', Name: 'Spanska', speech: ['es-ES', 'es-MX', 'es-US', 'es'] },
  };

  /* ── The themes ──────────────────────────────────────────────────────────
     w(svenska, english, español, picture): a picture is an emoji, or a
     colour for the theme Färger. null for a language leaves the word out of
     that language.                                                        */
  const w = (sv, en, es, pic) => ({ sv, en, es, pic: pic || null });

  const SV_NUMBERS = ['noll', 'ett|en', 'två', 'tre', 'fyra', 'fem', 'sex', 'sju', 'åtta', 'nio', 'tio', 'elva', 'tolv',
    'tretton', 'fjorton', 'femton', 'sexton', 'sjutton', 'arton', 'nitton', 'tjugo'];
  const SV_TENS = { 20: 'tjugo', 30: 'trettio', 40: 'fyrtio', 50: 'femtio', 60: 'sextio', 70: 'sjuttio', 80: 'åttio', 90: 'nittio' };
  const EN_NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
    'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
  const EN_TENS = { 20: 'twenty', 30: 'thirty', 40: 'forty', 50: 'fifty', 60: 'sixty', 70: 'seventy', 80: 'eighty', 90: 'ninety' };
  const ES_NUMBERS = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce',
    'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte'];
  const ES_VEINTI = ['veinte', 'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis',
    'veintisiete', 'veintiocho', 'veintinueve'];
  const ES_TENS = { 30: 'treinta', 40: 'cuarenta', 50: 'cincuenta', 60: 'sesenta', 70: 'setenta', 80: 'ochenta', 90: 'noventa' };

  /** A number from 0 to 100 as a word. Swedish gives "ett|en" and similar. */
  function numberWord(n, lang) {
    if (!Number.isInteger(n) || n < 0 || n > 100) throw new RangeError(`numberWord: ${n}`);
    const tens = Math.floor(n / 10) * 10, ones = n % 10;
    if (lang === 'sv') {
      if (n <= 20) return SV_NUMBERS[n];
      if (n === 100) return 'hundra|etthundra';
      if (!ones) return SV_TENS[tens];
      return ones === 1 ? `${SV_TENS[tens]}ett|${SV_TENS[tens]}en` : SV_TENS[tens] + SV_NUMBERS[ones];
    }
    if (lang === 'en') {
      if (n <= 20) return EN_NUMBERS[n];
      if (n === 100) return 'one hundred|a hundred|hundred';
      return ones ? `${EN_TENS[tens]}-${EN_NUMBERS[ones]}` : EN_TENS[tens];
    }
    if (lang === 'es') {
      if (n <= 20) return ES_NUMBERS[n];
      if (n < 30) return ES_VEINTI[ones];
      if (n === 100) return 'cien';
      return ones ? `${ES_TENS[tens]} y ${ES_NUMBERS[ones]}` : ES_TENS[tens];
    }
    throw new Error(`numberWord: no language ${lang}`);
  }

  const numbers = list => list.map(n => w(`${n}|${numberWord(n, 'sv')}`, numberWord(n, 'en'), numberWord(n, 'es')));

  const GROUPS = [
    {
      id: 'forsta', title: 'Första orden', color: 'green', grade: { en: 'åk 1–3', es: 'åk 6' },
      desc: 'Färger, siffror, djur, familjen, kroppen och kläder – orden man börjar med.',
      topics: [
        {
          id: 'farger', title: 'Färger',
          words: [
            w('röd', 'red', 'rojo', '#e53935'), w('blå', 'blue', 'azul', '#1e6fd9'), w('gul', 'yellow', 'amarillo', '#fdd835'),
            w('grön', 'green', 'verde', '#43a047'), w('svart', 'black', 'negro', '#212121'), w('vit', 'white', 'blanco', '#ffffff'),
            w('rosa', 'pink', 'rosa', '#f48fb1'), w('lila', 'purple|violet', 'morado|lila|violeta', '#8e44ad'),
            w('orange', 'orange', 'naranja|anaranjado', '#fb8c00'), w('brun', 'brown', 'marrón|café', '#795548'),
            w('grå', 'grey|gray', 'gris', '#9e9e9e'),
          ],
        },
        { id: 'siffror', title: 'Siffror 0–20', words: numbers([...Array(21).keys()]) },
        {
          id: 'husdjur', title: 'Djur hemma och på gården',
          words: [
            w('hund', 'dog', 'el perro', '🐶'), w('katt', 'cat', 'el gato', '🐱'), w('häst', 'horse', 'el caballo', '🐴'),
            w('ko', 'cow', 'la vaca', '🐄'), w('gris', 'pig', 'el cerdo', '🐷'), w('får', 'sheep', 'la oveja', '🐑'),
            w('höna', 'hen|chicken', 'la gallina', '🐔'), w('tupp', 'rooster|cock', 'el gallo', '🐓'), w('anka|and', 'duck', 'el pato', '🦆'),
            w('kanin', 'rabbit|bunny', 'el conejo', '🐰'), w('mus', 'mouse', 'el ratón', '🐭'), w('hamster', 'hamster', 'el hámster', '🐹'),
            w('fågel', 'bird', 'el pájaro', '🐦'), w('fisk', 'fish', 'el pez', '🐟'), w('get', 'goat', 'la cabra', '🐐'),
            w('sköldpadda', 'turtle|tortoise', 'la tortuga', '🐢'),
          ],
        },
        {
          id: 'familj', title: 'Familjen',
          words: [
            w('mamma|mor', 'mum|mom|mother|mummy|mommy', 'la mamá|la madre', '👩'), w('pappa|far', 'dad|father|daddy', 'el papá|el padre', '👨'),
            w('syster', 'sister', 'la hermana'), w('bror', 'brother', 'el hermano'),
            w('syskon', 'brothers and sisters|siblings', 'los hermanos'), w('mormor / farmor', 'grandmother|grandma|granny', 'la abuela', '👵'),
            w('morfar / farfar', 'grandfather|grandpa|grandad|granddad', 'el abuelo', '👴'), w('föräldrar', 'parents', 'los padres'),
            w('familj', 'family', 'la familia', '👪'), w('bebis|baby', 'baby', 'el bebé', '👶'),
            w('barn', 'child|kid|children|kids', null, '🧒'), w('barn|pojke', null, 'el niño|la niña|los niños', '🧒'),
            w('kusin', 'cousin', 'el primo|la prima'), w('moster / faster', 'aunt', 'la tía'), w('morbror / farbror', 'uncle', 'el tío'),
            w('dotter', 'daughter', 'la hija'), w('son', 'son', 'el hijo'),
          ],
        },
        {
          id: 'kropp', title: 'Kroppen',
          words: [
            w('huvud', 'head', 'la cabeza'), w('öga', 'eye', 'el ojo', '👁️'), w('öra', 'ear', 'la oreja', '👂'),
            w('näsa', 'nose', 'la nariz', '👃'), w('mun', 'mouth', 'la boca', '👄'), w('tand', 'tooth', 'el diente', '🦷'),
            w('hår', 'hair', 'el pelo|el cabello'), w('hand', 'hand', 'la mano', '✋'), w('arm', 'arm', 'el brazo', '💪'),
            w('ben', 'leg', 'la pierna', '🦵'), w('fot', 'foot', 'el pie', '🦶'), w('finger', 'finger', 'el dedo', '☝️'),
            w('knä', 'knee', 'la rodilla'), w('mage', 'stomach|tummy|belly', 'el estómago|la barriga|la tripa'),
            w('rygg', 'back', 'la espalda'), w('hals|nacke', 'neck|throat', 'el cuello|la garganta'), w('axel', 'shoulder', 'el hombro'),
            w('ansikte', 'face', 'la cara', '🙂'),
          ],
        },
        {
          id: 'klader', title: 'Kläder',
          words: [
            w('tröja', 'sweater|jumper|pullover', 'el jersey|el suéter'), w('byxor', 'trousers|pants', 'los pantalones', '👖'),
            w('klänning', 'dress', 'el vestido', '👗'), w('kjol', 'skirt', 'la falda'), w('skor', 'shoes', 'los zapatos', '👞'),
            w('strumpor', 'socks', 'los calcetines', '🧦'), w('mössa|hatt', 'hat|woolly hat|beanie', null), w('mössa', null, 'el gorro'),
            w('keps', 'cap', 'la gorra', '🧢'), w('jacka', 'jacket', 'la chaqueta', '🧥'),
            w('vantar|handskar', 'mittens|gloves', 'las manoplas|los guantes', '🧤'), w('halsduk', 'scarf', 'la bufanda', '🧣'),
            w('skjorta', 'shirt', 'la camisa', '👔'), w('t-shirt|t-tröja', 't-shirt|tee', 'la camiseta', '👕'),
            w('shorts', 'shorts', 'los pantalones cortos', '🩳'), w('stövlar', 'boots', 'las botas', '👢'),
            w('pyjamas', 'pyjamas|pajamas', 'el pijama'),
          ],
        },
      ],
    },
    {
      id: 'vardag', title: 'Vardagen', color: 'blue', grade: { en: 'åk 3–6', es: 'åk 6–7' },
      desc: 'Mat, skolan, hemma, klockan, dagar och månader, och vädret.',
      topics: [
        {
          id: 'mat', title: 'Mat och dryck',
          words: [
            w('bröd', 'bread', 'el pan', '🍞'), w('smör', 'butter', 'la mantequilla', '🧈'), w('ost', 'cheese', 'el queso', '🧀'),
            w('mjölk', 'milk', 'la leche', '🥛'), w('vatten', 'water', 'el agua', '💧'), w('juice', 'juice', 'el zumo|el jugo', '🧃'),
            w('ägg', 'egg', 'el huevo', '🥚'), w('kyckling', 'chicken', 'el pollo', '🍗'), w('kött', 'meat', 'la carne', '🥩'),
            w('ris', 'rice', 'el arroz', '🍚'), w('pasta', 'pasta', 'la pasta', '🍝'), w('soppa', 'soup', 'la sopa', '🍲'),
            w('glass', 'ice cream', 'el helado', '🍦'), w('tårta', 'cake', 'la tarta|el pastel', '🍰'),
            w('kaka|kex|småkaka', 'biscuit|cookie', 'la galleta', '🍪'), w('godis|sötsaker|karameller', 'sweets|candy', 'los caramelos|los dulces|las golosinas', '🍬'),
            w('pizza', 'pizza', 'la pizza', '🍕'), w('frukost', 'breakfast', 'el desayuno'), w('lunch', 'lunch', 'el almuerzo|la comida'),
            w('middag|kvällsmat', 'dinner|supper', 'la cena'), w('socker', 'sugar', 'el azúcar'), w('salt', 'salt', 'la sal', '🧂'),
          ],
        },
        {
          id: 'frukt', title: 'Frukt och grönsaker',
          words: [
            w('äpple', 'apple', 'la manzana', '🍎'), w('banan', 'banana', 'el plátano|la banana', '🍌'),
            w('apelsin', 'orange', 'la naranja', '🍊'), w('päron', 'pear', 'la pera', '🍐'), w('jordgubbe', 'strawberry', 'la fresa|la frutilla', '🍓'),
            w('vindruva|druva', 'grape', 'la uva', '🍇'), w('citron', 'lemon', 'el limón', '🍋'), w('melon', 'melon', 'el melón', '🍈'),
            w('ananas', 'pineapple', 'la piña', '🍍'), w('körsbär', 'cherry', 'la cereza', '🍒'), w('tomat', 'tomato', 'el tomate', '🍅'),
            w('gurka', 'cucumber', 'el pepino', '🥒'), w('morot', 'carrot', 'la zanahoria', '🥕'), w('potatis', 'potato', 'la patata|la papa', '🥔'),
            w('lök', 'onion', 'la cebolla', '🧅'), w('sallad', 'lettuce|salad', 'la lechuga|la ensalada', '🥬'), w('majs', 'corn|maize', 'el maíz', '🌽'),
            w('svamp', 'mushroom', 'la seta|el champiñón', '🍄'),
          ],
        },
        {
          id: 'skola', title: 'Skolan',
          words: [
            w('skola', 'school', 'la escuela|el colegio', '🏫'), w('lärare', 'teacher', 'el profesor|la profesora|el maestro|la maestra', '🧑‍🏫'),
            w('elev', 'pupil|student', 'el alumno|la alumna'), w('klassrum', 'classroom', 'la clase|el aula'),
            w('blyertspenna', 'pencil', 'el lápiz', '✏️'), w('penna|kulspetspenna|bläckpenna', 'pen', 'el bolígrafo|el boli', '🖊️'),
            w('suddgummi|sudd|radergummi', 'rubber|eraser', 'la goma|la goma de borrar'), w('linjal', 'ruler', 'la regla', '📏'),
            w('bok', 'book', 'el libro', '📕'), w('papper', 'paper', 'el papel', '📄'), w('sax', 'scissors', 'las tijeras', '✂️'),
            w('lim', 'glue', 'el pegamento'), w('ryggsäck / skolväska', 'backpack|schoolbag|rucksack|bag', 'la mochila', '🎒'),
            w('bänk|skolbänk|skrivbord', 'desk', 'el pupitre|la mesa'), w('tavla', 'board|whiteboard|blackboard', 'la pizarra'),
            w('dator', 'computer|PC', 'el ordenador|la computadora', '💻'), w('rast|paus', 'break|breaktime|recess|playtime', 'el recreo'),
            w('läxa|läxor', 'homework', 'los deberes|la tarea'), w('lektion', 'lesson|class', 'la clase|la lección'),
          ],
        },
        {
          id: 'hemma', title: 'Hemma',
          words: [
            w('hus', 'house', 'la casa', '🏠'), w('lägenhet', 'flat|apartment', 'el piso|el apartamento', '🏢'),
            w('kök', 'kitchen', 'la cocina'), w('sovrum', 'bedroom', 'el dormitorio|la habitación'),
            w('badrum', 'bathroom', 'el cuarto de baño|el baño', '🛁'), w('vardagsrum', 'living room|sitting room|lounge', 'el salón|la sala de estar'),
            w('dörr', 'door', 'la puerta', '🚪'), w('fönster', 'window', 'la ventana', '🪟'), w('bord', 'table', 'la mesa'),
            w('stol', 'chair', 'la silla', '🪑'), w('säng', 'bed', 'la cama', '🛏️'), w('soffa', 'sofa|couch', 'el sofá', '🛋️'),
            w('lampa', 'lamp|light', 'la lámpara', '💡'), w('kylskåp|kyl', 'fridge|refrigerator', 'la nevera|el frigorífico|el refrigerador'),
            w('trappa|trappor', 'stairs|staircase', 'la escalera'), w('golv', 'floor', 'el suelo'), w('tak', 'roof|ceiling', 'el techo|el tejado'),
            w('toalett|toa', 'toilet', 'el váter|el inodoro', '🚽'), w('trädgård', 'garden|yard', 'el jardín', '🌷'),
          ],
        },
        {
          id: 'dagar', title: 'Veckodagar',
          words: [
            w('måndag', 'Monday', 'lunes'), w('tisdag', 'Tuesday', 'martes'), w('onsdag', 'Wednesday', 'miércoles'),
            w('torsdag', 'Thursday', 'jueves'), w('fredag', 'Friday', 'viernes'), w('lördag', 'Saturday', 'sábado'),
            w('söndag', 'Sunday', 'domingo'),
          ],
        },
        {
          id: 'manader', title: 'Månader',
          words: [
            w('januari', 'January', 'enero'), w('februari', 'February', 'febrero'), w('mars', 'March', 'marzo'),
            w('april', 'April', 'abril'), w('maj', 'May', 'mayo'), w('juni', 'June', 'junio'), w('juli', 'July', 'julio'),
            w('augusti', 'August', 'agosto'), w('september', 'September', 'septiembre|setiembre'), w('oktober', 'October', 'octubre'),
            w('november', 'November', 'noviembre'), w('december', 'December', 'diciembre'),
          ],
        },
        {
          id: 'tid', title: 'I dag, i morgon och ibland',
          words: [
            w('dag', 'day', 'el día'), w('vecka', 'week', 'la semana'), w('månad', 'month', 'el mes'), w('år', 'year', 'el año'),
            w('timme|timma', 'hour', 'la hora'), w('minut', 'minute', 'el minuto'), w('helg|veckoslut', 'weekend', 'el fin de semana'),
            w('i dag|idag', 'today', 'hoy'), w('i morgon|imorgon', 'tomorrow', 'mañana'), w('i går|igår', 'yesterday', 'ayer'),
            w('morgon', 'morning', 'la mañana', '🌅'), w('eftermiddag', 'afternoon', 'la tarde'), w('kväll', 'evening', 'la noche|la tarde'),
            w('natt', 'night', 'la noche', '🌃'), w('nu', 'now', 'ahora'), w('sedan|sen|då', 'then|later|afterwards', 'luego|después'),
            w('snart', 'soon', 'pronto'), w('tidigt', 'early', 'temprano|pronto'), w('sent|sen', 'late', 'tarde'), w('alltid', 'always', 'siempre'),
            w('ofta', 'often', 'a menudo|muchas veces'), w('ibland', 'sometimes', 'a veces'), w('aldrig', 'never', 'nunca|jamás'),
          ],
        },
        {
          id: 'klockan', title: 'Vad är klockan?',
          words: [
            w('vad är klockan?|hur mycket är klockan?', "what time is it?|what's the time?", '¿qué hora es?', '🕰️'),
            w('klockan är ett|klockan är 1', "it's one o'clock|it's one", 'es la una', '🕐'), w('klockan är tre|klockan är 3', "it's three o'clock|it's three", 'son las tres', '🕒'),
            w('halv fem|halv 5', 'half past four', 'las cuatro y media', '🕟'), w('halv ett|halv 1', 'half past twelve', 'las doce y media', '🕧'),
            w('kvart över två|kvart över 2', 'quarter past two|a quarter past two', 'las dos y cuarto'),
            w('kvart i sex|kvart i 6', 'quarter to six|a quarter to six', 'las seis menos cuarto'),
            w('fem över sju|5 över 7', 'five past seven', 'las siete y cinco'), w('tio över åtta|10 över 8', 'ten past eight', 'las ocho y diez'),
            w('tio i nio|10 i 9', 'ten to nine', 'las nueve menos diez'), w('tjugo i tre|20 i 3', 'twenty to three', 'las tres menos veinte'),
            w('tjugo över elva|20 över 11', 'twenty past eleven', 'las once y veinte'),
            w('åtta på morgonen|klockan åtta på morgonen|klockan 8 på morgonen|8 på morgonen', "eight o'clock in the morning|eight in the morning", 'las ocho de la mañana'),
            w('mitt på dagen', 'midday|noon', 'el mediodía|a mediodía'), w('midnatt', 'midnight', 'la medianoche'),
          ],
        },
        {
          id: 'vader', title: 'Väder och årstider',
          words: [
            w('sol', 'sun', 'el sol', '☀️'), w('regn', 'rain', 'la lluvia', '🌧️'), w('snö', 'snow', 'la nieve', '❄️'),
            w('vind', 'wind', 'el viento', '💨'), w('moln', 'cloud', 'la nube', '☁️'), w('åska|åskväder', 'thunder|thunderstorm', 'el trueno|la tormenta', '⛈️'),
            w('dimma', 'fog|mist', 'la niebla', '🌫️'), w('regnbåge', 'rainbow', 'el arcoíris|el arco iris', '🌈'), w('is', 'ice', 'el hielo', '🧊'),
            w('vår', 'spring', 'la primavera', '🌸'), w('sommar', 'summer', 'el verano', '🏖️'), w('höst', 'autumn|fall', 'el otoño', '🍂'),
            w('vinter', 'winter', 'el invierno', '⛄'),
          ],
        },
      ],
    },
    {
      id: 'fritid', title: 'Fritid och världen', color: 'yellow', grade: { en: 'åk 4–6', es: 'åk 7' },
      desc: 'Djur och natur, sport, staden, yrken, länder, högtider, känslor och större tal.',
      topics: [
        {
          id: 'vilda', title: 'Vilda djur',
          words: [
            w('björn', 'bear', 'el oso', '🐻'), w('varg', 'wolf', 'el lobo', '🐺'), w('räv', 'fox', 'el zorro', '🦊'),
            w('älg', 'elk|moose', 'el alce'), w('lejon', 'lion', 'el león', '🦁'), w('tiger', 'tiger', 'el tigre', '🐯'),
            w('elefant', 'elephant', 'el elefante', '🐘'), w('giraff', 'giraffe', 'la jirafa', '🦒'), w('apa', 'monkey|ape', 'el mono', '🐒'),
            w('orm', 'snake', 'la serpiente', '🐍'), w('krokodil', 'crocodile', 'el cocodrilo', '🐊'), w('zebra', 'zebra', 'la cebra', '🦓'),
            w('uggla', 'owl', 'el búho', '🦉'), w('igelkott', 'hedgehog', 'el erizo', '🦔'), w('ekorre', 'squirrel', 'la ardilla', '🐿️'),
            w('val', 'whale', 'la ballena', '🐳'), w('haj', 'shark', 'el tiburón', '🦈'), w('pingvin', 'penguin', 'el pingüino', '🐧'),
          ],
        },
        {
          id: 'natur', title: 'Naturen',
          words: [
            w('skog', 'forest|wood|woods', 'el bosque', '🌲'), w('träd', 'tree', 'el árbol', '🌳'), w('blomma', 'flower', 'la flor', '🌼'),
            w('gräs', 'grass', 'la hierba|el césped'), w('löv / blad', 'leaf', 'la hoja', '🍃'), w('berg|fjäll', 'mountain', 'la montaña', '⛰️'),
            w('sjö', 'lake', 'el lago'), w('flod|älv|å', 'river', 'el río'), w('hav|ocean', 'sea|ocean', 'el mar|el océano', '🌊'),
            w('strand', 'beach', 'la playa', '🏖️'), w('ö', 'island', 'la isla', '🏝️'), w('sten', 'stone|rock', 'la piedra', '🪨'),
            w('himmel', 'sky', 'el cielo'), w('stjärna', 'star', 'la estrella', '⭐'), w('måne', 'moon', 'la luna', '🌙'),
            w('jorden', 'the Earth|Earth', 'la Tierra', '🌍'), w('eld', 'fire', 'el fuego', '🔥'), w('luft', 'air', 'el aire'),
            w('fjäril', 'butterfly', 'la mariposa', '🦋'), w('bi', 'bee', 'la abeja', '🐝'), w('spindel', 'spider', 'la araña', '🕷️'),
            w('myra', 'ant', 'la hormiga', '🐜'), w('groda', 'frog', 'la rana', '🐸'), w('mygga', 'mosquito', 'el mosquito', '🦟'),
          ],
        },
        {
          id: 'sport', title: 'Fritid och sport',
          words: [
            w('fotboll', 'football|soccer', 'el fútbol', '⚽'), w('handboll', 'handball', 'el balonmano', '🤾'), w('tennis', 'tennis', 'el tenis', '🎾'),
            w('ishockey', 'ice hockey|hockey', 'el hockey sobre hielo|el hockey', '🏒'), w('simning', 'swimming', 'la natación', '🏊'),
            w('ridning', 'riding|horse riding', 'la equitación', '🏇'), w('dans', 'dance|dancing', 'el baile|la danza', '💃'),
            w('musik', 'music', 'la música', '🎵'), w('film', 'film|movie', 'la película', '🎬'),
            w('datorspel|dataspel|tv-spel|videospel', 'computer game|video game', 'el videojuego', '🎮'), w('gitarr', 'guitar', 'la guitarra', '🎸'),
            w('piano', 'piano', 'el piano', '🎹'), w('boll', 'ball', 'la pelota|el balón'), w('skidåkning', 'skiing', 'el esquí', '⛷️'),
          ],
        },
        {
          id: 'staden', title: 'Fordon och staden',
          words: [
            w('bil', 'car', 'el coche|el carro|el auto', '🚗'), w('buss', 'bus', 'el autobús|el bus', '🚌'), w('tåg', 'train', 'el tren', '🚆'),
            w('cykel', 'bike|bicycle', 'la bicicleta|la bici', '🚲'), w('båt', 'boat', 'el barco', '⛵'),
            w('flygplan', 'plane|aeroplane|airplane', 'el avión', '✈️'), w('lastbil', 'lorry|truck', 'el camión', '🚚'),
            w('tunnelbana', 'underground|tube|subway|metro', 'el metro', '🚇'), w('gata', 'street', 'la calle'),
            w('affär|butik', 'shop|store', 'la tienda', '🏪'), w('sjukhus', 'hospital', 'el hospital', '🏥'), w('bibliotek', 'library', 'la biblioteca'),
            w('park', 'park', 'el parque', '🌳'), w('station', 'station', 'la estación', '🚉'), w('kyrka', 'church', 'la iglesia', '⛪'),
            w('restaurang', 'restaurant', 'el restaurante', '🍽️'), w('torg', 'square|market square', 'la plaza'), w('bro', 'bridge', 'el puente', '🌉'),
          ],
        },
        {
          id: 'yrken', title: 'Yrken',
          words: [
            w('jobb / arbete', 'job|work', 'el trabajo'), w('läkare|doktor', 'doctor', 'el médico|la médica|el doctor|la doctora', '🧑‍⚕️'),
            w('sjuksköterska|sjukskötare', 'nurse', 'la enfermera|el enfermero'), w('tandläkare', 'dentist', 'el dentista|la dentista'),
            w('polis', 'police officer|policeman|policewoman|police', 'el policía|la policía', '👮'),
            w('brandman', 'firefighter|fireman', 'el bombero|la bombera', '🧑‍🚒'), w('kock', 'cook|chef', 'el cocinero|la cocinera', '🧑‍🍳'),
            w('bagare', 'baker', 'el panadero|la panadera'), w('bonde|lantbrukare', 'farmer', 'el granjero|la granjera|el agricultor|la agricultora', '🧑‍🌾'),
            w('frisör', 'hairdresser', 'el peluquero|la peluquera'), w('snickare', 'carpenter', 'el carpintero|la carpintera'),
            w('bilmekaniker', 'mechanic|car mechanic', 'el mecánico|la mecánica', '🧑‍🔧'), w('pilot', 'pilot', 'el piloto|la piloto', '🧑‍✈️'),
            w('busschaufför|bussförare', 'bus driver', 'el conductor de autobús|la conductora de autobús'),
            w('servitör / servitris', 'waiter|waitress', 'el camarero|la camarera'),
            w('expedit|butiksbiträde|affärsbiträde|försäljare', 'shop assistant|sales assistant', 'el dependiente|la dependienta|el vendedor|la vendedora'),
            w('sångare|sångerska', 'singer', 'el cantante|la cantante', '🧑‍🎤'), w('skådespelare|skådespelerska', 'actor|actress', 'el actor|la actriz'),
            w('författare', 'writer|author', 'el escritor|la escritora'), w('konstnär', 'artist', 'el artista|la artista', '🧑‍🎨'),
            w('forskare|vetenskapsman|vetenskapskvinna', 'scientist|researcher', 'el científico|la científica', '🧑‍🔬'), w('advokat', 'lawyer', 'el abogado|la abogada'),
            w('veterinär|djurläkare', 'vet|veterinarian', 'el veterinario|la veterinaria'), w('astronaut', 'astronaut', 'el astronauta|la astronauta', '🧑‍🚀'),
          ],
        },
        {
          id: 'lander', title: 'Länder och språk',
          words: [
            w('Sverige', 'Sweden', 'Suecia', '🇸🇪'), w('svenska', 'Swedish', 'el sueco'), w('Storbritannien', 'Great Britain|Britain|the United Kingdom|the UK', 'Gran Bretaña|el Reino Unido', '🇬🇧'),
            w('England', 'England', 'Inglaterra'), w('engelska', 'English', 'el inglés'), w('Skottland', 'Scotland', 'Escocia'), w('Irland', 'Ireland', 'Irlanda', '🇮🇪'),
            w('USA', 'the USA|the US|the United States|America', 'los Estados Unidos|Estados Unidos', '🇺🇸'),
            w('Spanien', 'Spain', 'España', '🇪🇸'), w('spanska', 'Spanish', 'el español'), w('Mexiko', 'Mexico', 'México', '🇲🇽'),
            w('Norge', 'Norway', 'Noruega', '🇳🇴'), w('Danmark', 'Denmark', 'Dinamarca', '🇩🇰'), w('Finland', 'Finland', 'Finlandia', '🇫🇮'),
            w('Tyskland', 'Germany', 'Alemania', '🇩🇪'), w('tyska', 'German', 'el alemán'), w('Frankrike', 'France', 'Francia', '🇫🇷'),
            w('franska', 'French', 'el francés'), w('Italien', 'Italy', 'Italia', '🇮🇹'), w('Grekland', 'Greece', 'Grecia', '🇬🇷'),
            w('Polen', 'Poland', 'Polonia', '🇵🇱'), w('Kina', 'China', 'China', '🇨🇳'), w('land', 'country', 'el país'),
            w('huvudstad', 'capital|capital city', 'la capital'), w('Europa', 'Europe', 'Europa'), w('världen', 'the world', 'el mundo'),
          ],
        },
        {
          id: 'hogtider', title: 'Jul, påsk och fest',
          words: [
            w('jul', 'Christmas', 'la Navidad'), w('julafton', 'Christmas Eve', 'la Nochebuena'), w('juldagen', 'Christmas Day', 'el día de Navidad'),
            w('julgran', 'Christmas tree', 'el árbol de Navidad', '🎄'), w('jultomten|tomten|jultomte|tomte', 'Santa Claus|Father Christmas|Santa', 'Papá Noel', '🎅'),
            w('julklapp / present|gåva', 'present|gift|Christmas present', 'el regalo', '🎁'), w('ljus', 'candle', 'la vela', '🕯️'),
            w('ängel', 'angel', 'el ángel', '👼'), w('snögubbe', 'snowman', 'el muñeco de nieve', '⛄'),
            w('god jul!', 'merry Christmas!|happy Christmas!', '¡feliz Navidad!'), w('nyårsafton', "New Year's Eve", 'la Nochevieja', '🎆'),
            w('gott nytt år!', 'happy New Year!', '¡feliz año nuevo!'), w('påsk', 'Easter', 'la Pascua|la Semana Santa', '🐣'),
            w('påskägg', 'Easter egg', 'el huevo de Pascua'), w('midsommar', 'Midsummer', null), w('halloween', 'Halloween', 'Halloween', '🎃'),
            w('födelsedag', 'birthday', 'el cumpleaños', '🎂'), w('grattis på födelsedagen!', 'happy birthday!', '¡feliz cumpleaños!'),
            w('fest / kalas', 'party', 'la fiesta', '🎉'), w('ballong', 'balloon', 'el globo', '🎈'), w('fira', 'celebrate', 'celebrar'),
            w('lov / semester', 'holiday|holidays|vacation', 'las vacaciones'),
          ],
        },
        {
          id: 'kanslor', title: 'Känslor',
          words: [
            w('glad|lycklig|nöjd', 'happy|glad|cheerful', 'contento|contenta|feliz', '😊'), w('ledsen|sorgsen', 'sad|unhappy|upset', 'triste', '😢'),
            w('arg|ilsken', 'angry|cross|mad', 'enfadado|enfadada|enojado|enojada', '😠'), w('rädd|skrämd', 'scared|afraid|frightened', 'asustado|asustada', '😨'),
            w('trött', 'tired', 'cansado|cansada', '😴'), w('hungrig', 'hungry', null, '😋'), w('törstig', 'thirsty', null),
            w('sjuk', 'ill|sick', 'enfermo|enferma', '🤒'), w('nervös', 'nervous', 'nervioso|nerviosa', '😬'),
            w('förvånad|överraskad', 'surprised', 'sorprendido|sorprendida', '😲'), w('uttråkad', 'bored', 'aburrido|aburrida', '🥱'),
            w('lugn', 'calm', 'tranquilo|tranquila', '😌'), w('stolt', 'proud', 'orgulloso|orgullosa'), w('kär|förälskad', 'in love', 'enamorado|enamorada', '😍'),
          ],
        },
        { id: 'tal', title: 'Tal 20–100', words: numbers([...Array(10).keys()].map(i => 20 + i).concat([30, 34, 40, 45, 50, 56, 60, 67, 70, 78, 80, 89, 90, 92, 100])) },
        {
          id: 'ordning', title: 'Första, andra, tredje',
          words: [
            w('första', 'first', 'primero|primera|primer', '🥇'), w('andra', 'second', 'segundo|segunda', '🥈'), w('tredje', 'third', 'tercero|tercera|tercer', '🥉'),
            w('fjärde', 'fourth', 'cuarto|cuarta'), w('femte', 'fifth', 'quinto|quinta'), w('sjätte', 'sixth', 'sexto|sexta'),
            w('sjunde', 'seventh', 'séptimo|séptima'), w('åttonde', 'eighth', 'octavo|octava'), w('nionde', 'ninth', 'noveno|novena'),
            w('tionde', 'tenth', 'décimo|décima'), w('elfte', 'eleventh', null), w('tolfte', 'twelfth', null), w('trettonde', 'thirteenth', null),
            w('tjugonde', 'twentieth', null), w('tjugoförsta', 'twenty-first', null), w('trettionde', 'thirtieth', null),
            w('sista', 'last', 'último|última'), w('nästa', 'next', 'próximo|próxima|siguiente'),
          ],
        },
      ],
    },
    {
      id: 'meningar', title: 'Ord som bygger meningar', color: 'red', grade: { en: 'åk 4–6', es: 'åk 7–8' },
      desc: 'Verb, motsatser, frågeord, pronomen, småord och fraser – det som behövs för att säga något själv.',
      topics: [
        {
          id: 'verb', title: 'Vanliga verb',
          words: [
            w('vara', 'be', 'ser|estar'), w('ha', 'have', 'tener'), w('göra', 'do|make', 'hacer'), w('gå|åka', 'go|walk', 'ir|andar|caminar'),
            w('komma', 'come', 'venir'), w('se', 'see', 'ver'), w('äta', 'eat', 'comer'), w('dricka', 'drink', 'beber|tomar'),
            w('sova', 'sleep', 'dormir'), w('springa', 'run', 'correr'), w('simma', 'swim', 'nadar'), w('läsa', 'read', 'leer'),
            w('skriva', 'write', 'escribir'), w('prata|tala', 'talk|speak', 'hablar'), w('lyssna', 'listen', 'escuchar'),
            w('spela|leka', 'play', 'jugar|tocar'), w('köpa', 'buy', 'comprar'), w('bo|leva', 'live', 'vivir'), w('tycka om|gilla', 'like', 'gustar'),
            w('hjälpa', 'help', 'ayudar'), w('arbeta / jobba', 'work', 'trabajar'), w('sjunga', 'sing', 'cantar'), w('dansa', 'dance', 'bailar'),
            w('rita|teckna', 'draw', 'dibujar'), w('öppna', 'open', 'abrir'), w('stänga', 'close|shut', 'cerrar'), w('ta', 'take', 'tomar|coger'),
            w('ge', 'give', 'dar'),
          ],
        },
        {
          id: 'motsatser', title: 'Motsatser',
          words: [
            w('stor', 'big|large', 'grande'), w('liten|små', 'small|little', 'pequeño|pequeña'), w('lång', 'long|tall', 'largo|larga|alto|alta'),
            w('kort', 'short', 'corto|corta|bajo|baja'), w('gammal', 'old', 'viejo|vieja|mayor'), w('ung', 'young', 'joven'),
            w('ny', 'new', 'nuevo|nueva'), w('varm', 'warm|hot', 'caliente|cálido|cálida'), w('kall', 'cold', 'frío|fría'),
            w('snabb|fort', 'fast|quick', 'rápido|rápida'), w('långsam', 'slow', 'lento|lenta'), w('lätt|enkel', 'easy|light|simple', 'fácil|ligero|ligera'),
            w('svår', 'difficult|hard', 'difícil'), w('tung', 'heavy', 'pesado|pesada'), w('ren', 'clean', 'limpio|limpia'),
            w('smutsig', 'dirty', 'sucio|sucia'), w('öppen', 'open', 'abierto|abierta'), w('stängd', 'closed|shut', 'cerrado|cerrada'),
            w('full', 'full', 'lleno|llena'), w('tom', 'empty', 'vacío|vacía'), w('dyr', 'expensive', 'caro|cara'),
            w('billig', 'cheap', 'barato|barata'), w('rik', 'rich', 'rico|rica'), w('fattig', 'poor', 'pobre'),
            w('bra|god', 'good', 'bueno|buena|bien'), w('dålig', 'bad', 'malo|mala|mal'),
            w('fin / vacker|snygg|söt', 'beautiful|pretty|nice|lovely', 'bonito|bonita|hermoso|hermosa|guapo|guapa'), w('ful', 'ugly', 'feo|fea'),
          ],
        },
        {
          id: 'fragor', title: 'Frågeord',
          words: [
            w('vad', 'what', 'qué'), w('vem', 'who', 'quién'), w('var', 'where', 'dónde'), w('när', 'when', 'cuándo'),
            w('varför', 'why', 'por qué'), w('hur', 'how', 'cómo'), w('vilken / vilket|vilka', 'which', 'cuál'),
            w('hur många', 'how many', 'cuántos|cuántas'), w('hur mycket', 'how much', 'cuánto|cuánta'), w('hur gammal', 'how old', null),
          ],
        },
        {
          id: 'pronomen', title: 'Jag, mig och min',
          words: [
            w('jag', 'I', 'yo'), w('du', 'you', 'tú'), w('han', 'he', 'él'), w('hon', 'she', 'ella'), w('den / det', 'it', null),
            w('vi', 'we', 'nosotros|nosotras'), w('ni', 'you', 'vosotros|vosotras|ustedes'), w('de / dom', 'they', 'ellos|ellas'),
            w('mig', 'me', null), w('honom', 'him', null), w('henne', 'her', null), w('oss', 'us', null), w('dem|dom', 'them', null),
            w('min / mitt / mina', 'my', 'mi|mis'), w('din / ditt / dina', 'your', 'tu|tus'), w('hans', 'his', 'su|sus'), w('hennes', 'her', 'su|sus'),
            w('vår / vårt / våra', 'our', 'nuestro|nuestra|nuestros|nuestras'), w('deras', 'their', 'su|sus'),
            w('alla', 'everybody|everyone|all', 'todos|todas'), w('någon|nån', 'somebody|someone', 'alguien'), w('något|någonting|nåt|nånting', 'something', 'algo'),
            w('ingen', 'nobody|no one', 'nadie'), w('ingenting|inget', 'nothing', 'nada'),
          ],
        },
        {
          id: 'smaord', title: 'Småord: var är det?',
          words: [
            w('i', 'in', 'en'), w('på', 'on', 'en|sobre|encima de'), w('under', 'under|below|underneath|beneath', 'debajo de|bajo'),
            w('bakom', 'behind', 'detrás de'), w('framför', 'in front of', 'delante de'), w('bredvid|intill', 'next to|beside', 'al lado de'),
            w('mellan', 'between', 'entre'), w('över|ovanför', 'over|above', 'encima de|sobre'), w('med', 'with', 'con'), w('utan', 'without', 'sin'),
            w('från', 'from', 'de|desde'), w('till', 'to', 'a|hacia'),
          ],
        },
        {
          id: 'fraser', title: 'Fraser',
          words: [
            w('hej|hallå|hejsan', 'hello|hi|hey', 'hola', '👋'), w('hej då|hejdå|adjö|vi ses', 'goodbye|bye|see you|bye-bye', 'adiós|hasta luego|chao'),
            w('tack', 'thank you|thanks', 'gracias'), w('tack så mycket', 'thank you very much|thanks a lot|thank you so much', 'muchas gracias'),
            w('varsågod|var så god|ingen orsak', "you're welcome|here you are", 'de nada|aquí tienes'), w('förlåt|förlåt mig|jag är ledsen', "sorry|I'm sorry|I am sorry", 'perdón|lo siento'),
            w('ursäkta|ursäkta mig', 'excuse me', 'perdone|disculpe|perdona|disculpa'), w('ja', 'yes', 'sí'), w('nej', 'no', 'no'),
            w('snälla', 'please', 'por favor'), w('god morgon|godmorgon', 'good morning', 'buenos días'), w('god natt|godnatt', 'good night', 'buenas noches'),
            w('vad heter du?', "what's your name?|what is your name?", '¿cómo te llamas?'), w('jag heter …', 'my name is …|I am called …|I\'m called …', 'me llamo …'),
            w('hur mår du?|hur är det?', 'how are you?', '¿cómo estás?|¿qué tal?'), w('jag mår bra|det är bra', "I'm fine|I am fine|I'm good|I am good|I'm OK", 'estoy bien|bien'),
            w('hur gammal är du?', 'how old are you?', '¿cuántos años tienes?'),
            w('jag är tolv år|jag är 12 år', "I'm twelve|I am twelve|I'm twelve years old|I am twelve years old|I'm 12|I am 12|I'm 12 years old|I am 12 years old",
              'tengo doce años|tengo 12 años'),
            w('var bor du?', 'where do you live?', '¿dónde vives?'), w('jag bor i Sverige', 'I live in Sweden', 'vivo en Suecia'),
            w('jag förstår inte', "I don't understand|I do not understand", 'no entiendo|no comprendo'),
            w('jag är hungrig', "I'm hungry|I am hungry", 'tengo hambre'), w('jag är törstig', "I'm thirsty|I am thirsty", 'tengo sed'),
            w('jag fryser', "I'm cold|I am cold", 'tengo frío'), w('jag är rädd', "I'm scared|I am scared|I'm afraid", 'tengo miedo'),
          ],
        },
      ],
    },
    {
      id: 'grammatik', title: 'Grammatik', color: 'purple', grade: { en: 'åk 5–9', es: 'åk 7–9' },
      desc: {
        en: 'Oregelbundna verb: de tre formerna ska sitta – go, went, gone. Och ord som ändrar sig när de blir flera.',
        es: 'El eller la, och verben i presens och preteritum: soy, eres, es …',
      },
      topics: [
        { id: 'irr1', title: 'Oregelbundna verb 1', lang: 'en', kind: 'forms', verbs: 'IRR1' },
        { id: 'irr2', title: 'Oregelbundna verb 2', lang: 'en', kind: 'forms', verbs: 'IRR2' },
        { id: 'irr3', title: 'Oregelbundna verb 3', lang: 'en', kind: 'forms', verbs: 'IRR3' },
        { id: 'plural', title: 'En child, två children', lang: 'en', kind: 'konj', plurals: true },
        { id: 'genus', title: 'El eller la?', lang: 'es', kind: 'genus' },
        { id: 'konj1', title: 'Ser, estar och tener', lang: 'es', kind: 'konj', verbs: ['ser', 'estar', 'tener'] },
        { id: 'konj2', title: 'Ir och regelbundna verb', lang: 'es', kind: 'konj', verbs: ['ir', 'hablar', 'comer', 'vivir'] },
        { id: 'konj3', title: 'Hacer, querer och poder', lang: 'es', kind: 'konj', verbs: ['hacer', 'querer', 'poder'] },
        { id: 'pret1', title: 'Preteritum: vad hände?', lang: 'es', kind: 'konj', past: true, verbs: ['ir', 'hablar', 'comer', 'tener', 'hacer'] },
      ],
    },
  ];

  /* English irregular verbs: Swedish, the base form, the past tense
     (preteritum) and the past participle (perfekt particip), the most used
     first. */
  const IRREGULAR = {
    IRR1: [
      ['vara', 'be', 'was|were', 'been'], ['ha', 'have', 'had', 'had'], ['göra', 'do', 'did', 'done'], ['gå, åka', 'go', 'went', 'gone'],
      ['komma', 'come', 'came', 'come'], ['se', 'see', 'saw', 'seen'], ['äta', 'eat', 'ate', 'eaten'], ['dricka', 'drink', 'drank', 'drunk'],
      ['ge', 'give', 'gave', 'given'], ['ta', 'take', 'took', 'taken'], ['få', 'get', 'got', 'got|gotten'], ['göra, tillverka', 'make', 'made', 'made'],
      ['säga', 'say', 'said', 'said'], ['veta, känna till', 'know', 'knew', 'known'], ['tänka, tycka', 'think', 'thought', 'thought'],
      ['skriva', 'write', 'wrote', 'written'], ['läsa', 'read', 'read', 'read'], ['springa', 'run', 'ran', 'run'], ['simma', 'swim', 'swam', 'swum'],
      ['sjunga', 'sing', 'sang', 'sung'], ['börja', 'begin', 'began', 'begun'], ['köpa', 'buy', 'bought', 'bought'],
      ['ta med sig', 'bring', 'brought', 'brought'], ['hitta', 'find', 'found', 'found'], ['sova', 'sleep', 'slept', 'slept'],
    ],
    IRR2: [
      ['sitta', 'sit', 'sat', 'sat'], ['stå', 'stand', 'stood', 'stood'], ['tala', 'speak', 'spoke', 'spoken'], ['ha sönder', 'break', 'broke', 'broken'],
      ['flyga', 'fly', 'flew', 'flown'], ['glömma', 'forget', 'forgot', 'forgotten'], ['förlora, tappa bort', 'lose', 'lost', 'lost'],
      ['träffa', 'meet', 'met', 'met'], ['betala', 'pay', 'paid', 'paid'], ['lägga, sätta', 'put', 'put', 'put'], ['berätta', 'tell', 'told', 'told'],
      ['förstå', 'understand', 'understood', 'understood'], ['vinna', 'win', 'won', 'won'], ['välja', 'choose', 'chose', 'chosen'],
      ['falla, ramla', 'fall', 'fell', 'fallen'], ['känna', 'feel', 'felt', 'felt'], ['höra', 'hear', 'heard', 'heard'], ['behålla', 'keep', 'kept', 'kept'],
      ['lämna, gå', 'leave', 'left', 'left'], ['skicka', 'send', 'sent', 'sent'], ['lära ut', 'teach', 'taught', 'taught'],
      ['ha på sig', 'wear', 'wore', 'worn'], ['köra', 'drive', 'drove', 'driven'], ['rida, åka', 'ride', 'rode', 'ridden'], ['kasta', 'throw', 'threw', 'thrown'],
    ],
    IRR3: [
      ['bli', 'become', 'became', 'become'], ['bita', 'bite', 'bit', 'bitten'], ['blåsa', 'blow', 'blew', 'blown'], ['bygga', 'build', 'built', 'built'],
      ['fånga', 'catch', 'caught', 'caught'], ['kosta', 'cost', 'cost', 'cost'], ['skära, klippa', 'cut', 'cut', 'cut'], ['rita', 'draw', 'drew', 'drawn'],
      ['drömma', 'dream', 'dreamt|dreamed', 'dreamt|dreamed'], ['slåss', 'fight', 'fought', 'fought'], ['växa', 'grow', 'grew', 'grown'],
      ['hänga', 'hang', 'hung', 'hung'], ['gömma sig', 'hide', 'hid', 'hidden'], ['slå', 'hit', 'hit', 'hit'], ['hålla', 'hold', 'held', 'held'],
      ['skada', 'hurt', 'hurt', 'hurt'], ['lära sig', 'learn', 'learnt|learned', 'learnt|learned'], ['låna ut', 'lend', 'lent', 'lent'], ['låta', 'let', 'let', 'let'],
      ['betyda, mena', 'mean', 'meant', 'meant'], ['ringa', 'ring', 'rang', 'rung'], ['sälja', 'sell', 'sold', 'sold'], ['visa', 'show', 'showed', 'shown|showed'],
      ['stjäla', 'steal', 'stole', 'stolen'], ['vakna', 'wake', 'woke', 'woken'],
    ],
  };

  /* English nouns that change when there are more of them: Swedish, one,
     several, and three ways it is often written wrong, to choose among. */
  const PLURALS = [
    ['barn', 'child', 'children', 'childs childes childrens'], ['man', 'man', 'men', 'mans mens manen'], ['kvinna', 'woman', 'women', 'womans womens womanen'],
    ['person', 'person', 'people|persons', 'peoples personen peopels'], ['fot', 'foot', 'feet', 'foots feets footes'], ['tand', 'tooth', 'teeth', 'tooths teeths toothes'],
    ['mus', 'mouse', 'mice', 'mouses mices mousen'], ['gås', 'goose', 'geese', 'gooses geeses goosen'], ['får', 'sheep', 'sheep', 'sheeps sheepes sheepen'],
    ['kniv', 'knife', 'knives', 'knifes knifves knifs'], ['liv', 'life', 'lives', 'lifes lifves lifs'], ['löv', 'leaf', 'leaves', 'leafs leafes leavs'],
    ['varg', 'wolf', 'wolves', 'wolfs wolfes wolvs'], ['halva', 'half', 'halves', 'halfs halfes halvs'], ['tjuv', 'thief', 'thieves', 'thiefs thiefes thievs'],
    ['bebis', 'baby', 'babies', 'babys babyes babeys'], ['stad', 'city', 'cities', 'citys cityes citeys'], ['fest', 'party', 'parties', 'partys partyes parteys'],
    ['berättelse', 'story', 'stories', 'storys storyes storis'], ['leksak', 'toy', 'toys', 'toies toyes tois'], ['nyckel', 'key', 'keys', 'keies keyes keis'],
    ['låda', 'box', 'boxes', 'boxs boxies boxen'], ['kyrka', 'church', 'churches', 'churchs churchies churchen'], ['potatis', 'potato', 'potatoes', 'potatos potatoe potatois'],
    ['tomat', 'tomato', 'tomatoes', 'tomatos tomatoe tomatois'],
  ];

  /* Spanish verbs in the present tense, yo … ellos, and what happened
     (pretérito indefinido). Ser and ir are the same then: fui. */
  const PERSONS = ['yo', 'tú', 'él / ella', 'nosotros', 'vosotros', 'ellos / ellas'];
  const PERSONS_SV = ['jag', 'du', 'han / hon', 'vi', 'ni', 'de'];
  const CONJ = {
    ser: { sv: 'vara', forms: ['soy', 'eres', 'es', 'somos', 'sois', 'son'] },
    estar: { sv: 'vara, befinna sig', forms: ['estoy', 'estás', 'está', 'estamos', 'estáis', 'están'] },
    tener: { sv: 'ha', forms: ['tengo', 'tienes', 'tiene', 'tenemos', 'tenéis', 'tienen'] },
    ir: { sv: 'gå, åka', forms: ['voy', 'vas', 'va', 'vamos', 'vais', 'van'] },
    hablar: { sv: 'prata', forms: ['hablo', 'hablas', 'habla', 'hablamos', 'habláis', 'hablan'] },
    comer: { sv: 'äta', forms: ['como', 'comes', 'come', 'comemos', 'coméis', 'comen'] },
    vivir: { sv: 'bo, leva', forms: ['vivo', 'vives', 'vive', 'vivimos', 'vivís', 'viven'] },
    hacer: { sv: 'göra', forms: ['hago', 'haces', 'hace', 'hacemos', 'hacéis', 'hacen'] },
    querer: { sv: 'vilja, älska', forms: ['quiero', 'quieres', 'quiere', 'queremos', 'queréis', 'quieren'] },
    poder: { sv: 'kunna', forms: ['puedo', 'puedes', 'puede', 'podemos', 'podéis', 'pueden'] },
  };
  const PAST = {
    ir: ['fui', 'fuiste', 'fue', 'fuimos', 'fuisteis', 'fueron'],
    hablar: ['hablé', 'hablaste', 'habló', 'hablamos', 'hablasteis', 'hablaron'],
    comer: ['comí', 'comiste', 'comió', 'comimos', 'comisteis', 'comieron'],
    tener: ['tuve', 'tuviste', 'tuvo', 'tuvimos', 'tuvisteis', 'tuvieron'],
    hacer: ['hice', 'hiciste', 'hizo', 'hicimos', 'hicisteis', 'hicieron'],
  };

  /* ── Reading an answer ───────────────────────────────────────────────── */

  const ARTICLES = {
    en: ['a', 'an', 'the', 'to'],
    sv: ['en', 'ett', 'att'],
    es: ['el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas'],
  };
  const ES_PRONOUNS = ['yo', 'tu', 'el', 'ella', 'usted', 'nosotros', 'nosotras', 'vosotros', 'vosotras', 'ellos', 'ellas', 'ustedes'];

  /** Alternatives of a field: "a|b" and "c / d" are each right on their own. */
  function alternatives(field) {
    const out = [];
    for (const part of String(field).split('|')) {
      out.push(part.trim());
      if (part.includes(' / ')) for (const side of part.split(' / ')) out.push(side.trim());
    }
    return [...new Set(out.filter(Boolean))];
  }

  const shown = field => String(field).split('|')[0].trim();

  /** A field without alternatives that are empty: "|mom" is "mom". */
  const tidy = field => String(field).split('|').map(s => s.trim()).filter(Boolean).join('|');

  /* Diacritics, for the languages where a missing one is a spelling slip:
     é for e, ñ for n, ü for u. Never for Swedish, where å, ä and ö are
     letters of their own. */
  const stripAccents = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC');

  /* An emoji, with what belongs to it (skin, sex, the parts of a flag). */
  const EMOJI = /(?:\p{Extended_Pictographic}|\p{Regional_Indicator})[\p{Extended_Pictographic}\p{Regional_Indicator}\u200d\ufe0f\u20e3\u{1F3FB}-\u{1F3FF}\u{E0020}-\u{E007F}]*/gu;

  /** A sentence with its full stop, which one that ends in a phrase with a mark of its own has already. */
  const ended = text => (/[.?!…]$/.test(text) ? text : `${text}.`);

  /**
   * An answer as it is compared: lower case, no punctuation, apostrophes
   * dropped ("what's" = "whats"), dashes as spaces ("twenty-one"), and the
   * "…" that marks a gap in a phrase gone, like a picture beside a word.
   */
  function normalize(s) {
    return String(s ?? '')
      .normalize('NFC')
      .replace(EMOJI, ' ')
      .toLocaleLowerCase('sv')
      .replace(/[’‘'`´]/g, '')
      .replace(/[-‐-―]/g, ' ')
      .replace(/[.,!?¡¿;:"«»()…“”]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function splitArticle(s, lang) {
    const words = s.split(' ');
    if (words.length > 1 && (ARTICLES[lang] || []).includes(words[0])) return { article: words[0], core: words.slice(1).join(' ') };
    return { article: '', core: s };
  }

  /* Edits between two words, a swap of two neighbours counting as one: "wnet"
     is one slip from "went", as a child would see it. */
  function levenshtein(a, b) {
    if (a === b) return 0;
    const m = a.length, n = b.length;
    if (!m) return n;
    if (!n) return m;
    const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
    for (let j = 0; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
    return d[m][n];
  }

  /* How far off a word may be and still be "almost": one letter from four
     letters on, two from ten. */
  const slack = s => (s.length >= 10 ? 2 : s.length >= 4 ? 1 : 0);

  /* What stands in brackets, round or square. */
  const BRACKETS = /\([^)]*\)?|\[[^\]]*\]?/g;

  /* The ways an answer in a list may be written: what stands in brackets may
     be left out or come along - "brother(s)" is brother or brothers, "walk
     (till fots)" is walk, and "dog [dɒg]" is dog. */
  function writings(raw, lang) {
    if (!/[()[\]]/.test(raw)) return [raw];
    /* "niño(a)" is niño and niña. */
    const ending = raw.replace(/(\p{L})\(-?([ao]s?)\)/giu, '$1/$2');
    const forms = lang === 'es' && ending !== raw ? answersIn(ending, lang).flat() : [];
    return [raw, raw.replace(BRACKETS, ' '), raw.replace(/[()[\]]/g, ''), ...forms].filter(form => normalize(form));
  }

  /* A slash as it is compared: "km / h" is "km/h". */
  const closed = s => s.replace(/\s*\/\s*/g, '/');

  /* A text with signs in it that normalize leaves out, as they are: "!", or an emoji. */
  const signs = s => String(s ?? '').normalize('NFC').replace(/[\s\ufe0e\ufe0f]/g, '');

  /**
   * Judge a typed answer against the accepted ones.
   *
   * @param {string} typed
   * @param {string[]} accepted - every right answer; the first is the one shown
   * @param {Object} opts
   * @param {'sv'|'en'|'es'} opts.lang - the language of the answer
   * @param {'valfri'|'krav'} [opts.accents] - Spanish accents: may be left out, or must be there
   * @param {'valfri'|'krav'} [opts.article] - Spanish articles: may be left out, or must be there
   * @param {boolean} [opts.heard] - the word was heard, not seen: one that sounds the same is heard right
   * @param {boolean} [opts.capitals] - false where a capital is the list's way of writing, not the word's
   * @returns {{ok: boolean, verdict: string, best: string, note: string}}
   *   verdict: 'right', 'accent', 'article', 'almost', 'empty' or 'wrong'.
   *   ok says whether it counts as right; note says what to learn from it.
   */
  function check(typed, accepted, opts = {}) {
    const lang = opts.lang || 'en';
    const t = closed(normalize(typed));
    if (!t) {
      /* "utropstecken = !": where the answer is a sign, or a picture, the sign is read as it is. */
      const marks = signs(typed) ? accepted.filter(raw => !normalize(raw)) : [];
      const same = marks.find(raw => signs(raw) === signs(typed));
      if (same) return { ok: true, verdict: 'right', best: same, note: '' };
      return { ok: false, verdict: marks.length ? 'wrong' : 'empty', best: accepted[0], note: '' };
    }
    /* Several answers that are each right, with a slash between: "mum/mom". */
    const sides = t.split('/').filter(Boolean);
    if (sides.length && t.includes('/') && !accepted.some(raw => closed(normalize(raw)) === t)) {
      const each = answersIn(String(typed), lang).flat().flatMap(s => s.split('/')).filter(side => normalize(side)).map(side => check(side, accepted, opts));
      if (each.every(res => res.ok)) return { ...each[0], note: (each.find(res => res.note) || each[0]).note };
    }
    const accentsMatter = lang === 'es' && opts.accents === 'krav';
    const articleMatters = lang === 'es' && opts.article === 'krav';
    const foldable = lang !== 'sv';
    const tSplit = splitArticle(t, lang);
    /* English one way: "I am" for "I'm", "colour" for "color". */
    const plain = s => (lang === 'en' ? normalize(S.plainEnglish(s)) : normalize(s));
    const tPlain = plain(typed);
    let almost = null;
    let accentMiss = null;
    let articleMiss = null;
    let otherWay = null;
    let alike = null;

    for (const raw of accepted) for (const form of writings(raw, lang)) {
      const a = closed(normalize(form));
      const aPlain = plain(form);
      if (t === a) return caseNote(typed, raw, lang === 'en' && opts.capitals !== false);
      /* "jag heter …": the name is the child's own. A gap may be written with three dots too. */
      if (/…|\.{3}/.test(raw) && a && (t.startsWith(`${a} `) || tPlain.startsWith(`${aPlain} `))) {
        return { ok: true, verdict: 'right', best: raw, note: '' };
      }
      const aSplit = splitArticle(a, lang);
      const tCore = splitArticle(tPlain, lang).core, aCore = splitArticle(aPlain, lang).core;
      if (!otherWay && tCore === aCore && tSplit.core !== aSplit.core) otherWay = raw;
      const sameCore = tSplit.core === aSplit.core;
      const foldedCore = foldable && stripAccents(tSplit.core) === stripAccents(aSplit.core);
      if (sameCore || foldedCore) {
        const articleOk = tSplit.article === aSplit.article || (!tSplit.article && !articleMatters) || (!aSplit.article && !!tSplit.article);
        if (!articleOk) {
          if (!articleMiss) articleMiss = { raw, missing: !tSplit.article };
          continue;
        }
        if (sameCore) {
          const note = aSplit.article && !tSplit.article && lang === 'es' ? `Rätt! Med artikel: ${raw}.` : '';
          return { ok: true, verdict: 'right', best: raw, note };
        }
        if (!accentMiss) accentMiss = raw;
        continue;
      }
      const bare = foldable ? stripAccents : (s => s);
      if (!alike && opts.heard && S.soundsLike(bare(tSplit.core), bare(aSplit.core), lang)) alike = raw;
      for (const [x, y] of [[tSplit.core, aSplit.core], [tCore, aCore]]) {
        const d = levenshtein(bare(x), bare(y));
        if (d <= slack(y) && (!almost || d < almost.d)) almost = { raw, d };
      }
    }
    if (otherWay) return { ok: true, verdict: 'right', best: otherWay, note: ended(`Rätt! Det går också att skriva ${otherWay}`) };
    if (accentMiss) {
      return accentsMatter
        ? { ok: false, verdict: 'accent', best: accentMiss, note: ended(`Nästan! Accenten fattas: ${accentMiss}`) }
        : { ok: true, verdict: 'right', best: accentMiss, note: ended(`Rätt! Det stavas ${accentMiss}`) };
    }
    if (alike) return { ok: true, verdict: 'right', best: alike, note: ended(`Rätt hört! Här skrivs det ${alike}`) };
    if (articleMiss) {
      return {
        ok: false, verdict: 'article', best: articleMiss.raw,
        note: ended(articleMiss.missing ? `Glöm inte artikeln: ${articleMiss.raw}` : `Fel artikel – det heter ${articleMiss.raw}`),
      };
    }
    if (almost) return { ok: false, verdict: 'almost', best: almost.raw, note: ended(`Nästan! Det stavas ${almost.raw}`) };
    return { ok: false, verdict: 'wrong', best: accepted[0], note: '' };
  }

  /* Right, and the case differs where it matters: English days, months and
     "I" have capitals, and a child should see how they are written. */
  function caseNote(typed, raw, matters) {
    const only = s => String(s).replace(/[^\p{L}]/gu, '');   // the letters
    const missed = matters && /[A-Z]/.test(raw) && only(typed) !== only(raw);
    return { ok: true, verdict: 'right', best: raw, note: missed ? ended(`Rätt! Det skrivs ${raw}`) : '' };
  }

  /** The forms of an irregular verb, typed in one go: "went gone", "was/were, been". */
  function checkForms(typed, card) {
    let tokens = normalize(typed).replace(/\//g, ' ').split(' ').filter(Boolean);
    if (tokens.length > 2 && tokens[0] === normalize(card.base)) tokens = tokens.slice(1);
    const past = card.past.map(normalize), part = card.part.map(normalize);
    const best = `${card.past[0]} – ${card.part[0]}`;
    if (!tokens.length) return { ok: false, verdict: 'empty', best, note: '' };
    if (tokens.length < 2) return { ok: false, verdict: 'wrong', best, note: 'Skriv båda formerna: dåtid och perfekt particip.' };
    /* Either of the two may have several forms, as the card writes them: "was/were – been", "showed – shown/showed". */
    const each = same => tokens.some((_, i) => i && tokens.every((x, j) => (j < i ? past : part).some(y => same(x, y))));
    if (each((x, y) => x === y)) return { ok: true, verdict: 'right', best, note: '' };
    if (each((x, y) => levenshtein(x, y) <= slack(y))) {
      return { ok: false, verdict: 'almost', best, note: `Nästan! Det stavas ${card.base} – ${best}.` };
    }
    return { ok: false, verdict: 'wrong', best, note: '' };
  }

  /** El or la: the first word is what counts, so "el perro" is right too. */
  function checkGenus(typed, card) {
    const first = normalize(typed).split(' ')[0];
    if (!first) return { ok: false, verdict: 'empty', best: card.answer, note: '' };
    const ok = first === card.answer;
    return { ok, verdict: ok ? 'right' : 'wrong', best: card.answer, note: '' };
  }

  /* The pronouns in front of a verb form, "yo" in "yo tengo", and the rest. */
  function withoutPronoun(typed) {
    const rest = String(typed).trim().split(/\s+/), pronouns = [];
    while (rest.length > 1 && ES_PRONOUNS.includes(stripAccents(normalize(rest[0])))) pronouns.push(rest.shift());
    return { pronouns: pronouns.join(' '), form: rest.join(' ') };
  }

  /** A Spanish verb form, with or without its pronoun: "tengo", "yo tengo". An English plural as it is. */
  function checkKonj(typed, card, opts) {
    return check(card.answerLang === 'es' ? withoutPronoun(typed).form : typed, card.accept, { ...opts, lang: card.answerLang });
  }

  /* A word as it is looked up: normalised, without its article or accents,
     and English spelt one way. */
  function wordKey(text, lang) {
    const c = splitArticle(normalize(lang === 'en' ? S.plainEnglish(text) : text), lang).core;
    return lang === 'sv' ? c : stripAccents(c);
  }

  /**
   * Every word of some themes and lists, to look an answer up in: what a
   * word typed by mistake means, and whether it is right after all.
   *
   * @returns {{x: Map, sv: Map}} from a word's key to what it is on the
   *   other side: [{text, keys}], the text as shown and all its keys
   */
  function wordbook(topics, lang) {
    const book = { x: new Map(), sv: new Map() };
    const add = (map, key, text, keys) => {
      if (!key) return;
      const list = map.get(key) || [];
      if (!list.some(entry => entry.text === text)) list.push({ text, keys });
      map.set(key, list);
    };
    for (const topic of topics) if (!topic.kind) for (const c of cardsFor(topic, lang, 'till')) {
      const xs = alternatives(c.word[lang]), svs = alternatives(c.word.sv);
      const xKeys = xs.map(a => wordKey(a, lang)), svKeys = svs.map(a => wordKey(a, 'sv'));
      for (const key of xKeys) add(book.x, key, shown(c.word.sv), svKeys);
      for (const key of svKeys) add(book.sv, key, shown(c.word[lang]), xKeys);
    }
    return book;
  }

  /* A miss that is another word the book has. It may be right: "orange" is a
     colour in one theme and a fruit in another, and a list may ask for
     "jumper" where the theme has "sweater". If not, it helps to hear what it
     does mean. */
  function otherWord(card, typed, res, opts) {
    const sv = card.answerLang === 'sv';
    const found = opts.book[sv ? 'sv' : 'x'].get(wordKey(typed, card.answerLang));
    if (!found) return res;
    const asked = wordKey(card.front.text, card.front.lang);
    if (found.some(entry => entry.keys.includes(asked)) && (sv || !opts.heard)) {
      return { ok: true, verdict: 'right', best: card.answer, note: ended(`Rätt! Det ${sv ? 'betyder' : 'heter'} också ${card.answer}`) };
    }
    if (sv && opts.heard && found.some(entry => entry.keys.some(key => S.soundsLike(key, asked, card.lang)))) {
      return { ok: true, verdict: 'right', best: card.answer, note: ended(`Rätt hört! Här var det ${card.front.text}: ${card.answer}`) };
    }
    const word = String(typed).trim(), { text } = found[0];
    /* "lunch" is lunch: nothing to tell. */
    const same = word.toLowerCase() === text.toLowerCase();
    return {
      ok: false, verdict: 'other', best: res.best,
      note: same ? '' : sv ? `”${word}” heter ${text} på ${LANGS[card.lang].name}.` : ended(`”${word}” betyder ${text}`),
    };
  }

  /**
   * Judge an answer to any card. With opts.heard the word was read out, not
   * shown: what counts is the word that was said. With opts.book (from
   * wordbook) a miss is looked up; its verdict is then 'other', and its note
   * says what the word typed means.
   */
  function judge(card, typed, opts = {}) {
    if (card.kind === 'forms') return checkForms(typed, card);
    if (card.kind === 'genus') return checkGenus(typed, card);
    if (card.kind === 'konj') return checkKonj(typed, card, opts);
    const accepted = opts.heard && card.dir === 'till' ? alternatives(card.say) : card.accept;
    const res = check(typed, accepted, { ...opts, lang: card.answerLang, capitals: card.capitals });
    if (!opts.book || !['almost', 'wrong'].includes(res.verdict)) return res;
    return otherWord(card, typed, res, opts);
  }

  /* The accepted answer nearest to what was typed. */
  function nearest(card, typed) {
    const t = normalize(typed);
    let best = null;
    for (const raw of card.accept || [card.answer]) {
      const d = levenshtein(t, normalize(raw));
      if (!best || d < best.d) best = { raw, d };
    }
    return best.raw;
  }

  /**
   * A miss beside the right word, letter by letter (FC_SPELL.marks), or null
   * where the two are too unlike for the letters to say anything. An article
   * left out is marked only where it had to be there.
   *
   * @returns {{typed: Array, right: ?Array, best: string}|null} best is the
   *   accepted answer it is compared with; a verb's two forms have no right
   */
  function compare(card, typed, opts = {}) {
    const said = String(typed ?? '').trim();
    if (!said || card.kind === 'genus') return null;
    if (card.kind === 'forms') {
      const words = normalize(said).replace(/\//g, ' ').split(' ').filter(Boolean);
      if (words.length !== 2) return null;
      const parts = [card.past, card.part].map((forms, i) => (forms.map(normalize).includes(words[i]) ? [[words[i], true]]
        : (S.marks(words[i], forms[0]) || { typed: [[words[i], false]] }).typed));
      return { typed: [...parts[0], [' ', true], ...parts[1]], right: null, best: card.answer };
    }
    const lang = card.answerLang;
    if (card.kind === 'konj' && lang === 'es') {
      const { pronouns, form } = withoutPronoun(said);
      const best = nearest(card, form), m = S.marks(form, best);
      return m && { typed: pronouns ? [[`${pronouns} `, true], ...m.typed] : m.typed, right: m.right, best };
    }
    const best = opts.heard && card.dir === 'till' ? card.say : nearest(card, said);
    const article = text => (splitArticle(normalize(text), lang).article ? /^\S+\s+/.exec(text.trim())[0] : '');
    const lead = article(said) || (lang === 'es' && opts.article === 'krav') ? '' : article(best);
    const m = S.marks(said, best.slice(lead.length));
    return m && { typed: m.typed, right: lead ? [[lead, true], ...m.right] : m.right, best };
  }

  /* ── Cards ───────────────────────────────────────────────────────────── */

  /** The core of an answer, for keys: normalized, without article or accents. */
  function core(field, lang) {
    const n = normalize(shown(field));
    const c = splitArticle(n, lang).core;
    return lang === 'sv' ? c : stripAccents(c);
  }

  /* A word without what says how it is pronounced: "dog" of "dog [dɒg]". */
  const bareWord = text => text.replace(/\[[^\]]*\]?/g, ' ').replace(/\s+/g, ' ').trim() || text;

  /** One word, one way round. */
  function wordCard(word, lang, dir, topic) {
    const x = word[lang];
    const base = { topic, kind: 'word', dir, lang, pic: word.pic || null, word };
    const key = `${lang}|${dir}|${core(x, lang)}|${core(word.sv, 'sv')}`;
    if (dir === 'till') {
      return Object.assign(base, {
        key, front: { text: shown(word.sv), lang: 'sv' }, ask: LANGS[lang].name,
        accept: alternatives(x), answer: shown(x), answerLang: lang, say: bareWord(shown(x)),
      });
    }
    return Object.assign(base, {
      key, front: { text: shown(x), lang }, ask: 'svenska',
      accept: alternatives(word.sv), answer: shown(word.sv), answerLang: 'sv', say: bareWord(shown(x)),
    });
  }

  function formsCards(topic) {
    return IRREGULAR[topic.verbs].map(([sv, base, past, part]) => ({
      topic: topic.id, kind: 'forms', dir: 'form', lang: 'en', key: `en|form|${base}`,
      front: { text: base, lang: 'en' }, sub: sv, ask: 'dåtid och perfekt particip',
      base, past: alternatives(past), part: alternatives(part),
      answer: `${shown(past)} – ${shown(part)}`, full: `${base} – ${alternatives(past).join('/')} – ${alternatives(part).join('/')}`,
      answerLang: 'en', say: `${base}, ${shown(past)}, ${shown(part)}`,
    }));
  }

  /* El or la: every singular Spanish noun with el or la in front of it,
     save the few feminine nouns that take el (el agua, el aula) and those
     that take either (el dentista, la dentista). */
  const EL_FEMININE = ['agua', 'aula'];
  function genusCards() {
    const seen = new Set(), out = [];
    for (const g of GROUPS) for (const t of g.topics) for (const word of t.words || []) {
      if (!word.es) continue;
      const first = shown(word.es);
      const m = /^(el|la) (.+)$/.exec(first);
      if (!m || EL_FEMININE.includes(m[2]) || seen.has(m[2])) continue;
      if (alternatives(word.es).includes(`${m[1] === 'el' ? 'la' : 'el'} ${m[2]}`)) continue;
      seen.add(m[2]);
      out.push({
        topic: 'genus', kind: 'genus', dir: 'genus', lang: 'es', key: `es|genus|${stripAccents(m[2])}`,
        front: { text: m[2], lang: 'es' }, sub: shown(word.sv), ask: 'el eller la?', pic: word.pic || null,
        accept: [m[1]], answer: m[1], answerLang: 'es', say: first, options: ['el', 'la'],
      });
    }
    return out;
  }

  /* A word in another form: a Spanish verb for yo … ellos, now or then. */
  function konjCards(topic) {
    if (topic.plurals) return pluralCards(topic);
    return topic.verbs.flatMap((verb) => {
      const forms = topic.past ? PAST[verb] : CONJ[verb].forms;
      return forms.map((form, i) => ({
        topic: topic.id, kind: 'konj', dir: 'konj', lang: 'es', key: `es|${topic.past ? 'pret' : 'konj'}|${verb}|${i}`,
        front: { text: verb, lang: 'es' }, sub: CONJ[verb].sv, person: PERSONS[i], who: PERSONS_SV[i],
        ask: topic.past ? `${PERSONS[i]} … i preteritum` : `${PERSONS[i]} …`,
        accept: [form], answer: form, answerLang: 'es', say: `${PERSONS[i].split(' / ')[0]} ${form}`,
        others: forms.filter(f => f !== form),
      }));
    });
  }

  /* … and an English noun when there are several. */
  function pluralCards(topic) {
    return PLURALS.map(([sv, one, several, wrong]) => ({
      topic: topic.id, kind: 'konj', dir: 'plural', lang: 'en', key: `en|plural|${one}`,
      front: { text: one, lang: 'en' }, sub: sv, person: 'flera', ask: 'flera …',
      accept: alternatives(several), answer: shown(several), answerLang: 'en', say: shown(several),
      others: wrong.split(' '),
    }));
  }

  /* ── Pictures for the pupil's own words ─────────────────────────────── */

  const pictureOf = text => (String(text).match(EMOJI) || [''])[0];
  const withoutPicture = text => String(text).replace(EMOJI, ' ').split('|').map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean).join('|');

  /* The themes' pictures, by the pair of words: "ben" is a leg and a bone,
     so the Swedish word alone does not say which picture is meant. */
  let themePictures = null;
  function themePicture(sv, x, lang) {
    if (!themePictures) {
      themePictures = new Map();
      for (const g of GROUPS) for (const t of g.topics) for (const word of t.words || []) if (word.pic) {
        for (const l of Object.keys(LANGS)) if (word[l]) for (const a of alternatives(word.sv)) for (const b of alternatives(word[l])) {
          themePictures.set(`${l}|${wordKey(a, 'sv')}|${wordKey(b, l)}`, word.pic);
        }
      }
    }
    for (const a of alternatives(sv)) for (const b of alternatives(x)) {
      const pic = themePictures.get(`${lang}|${wordKey(a, 'sv')}|${wordKey(b, lang)}`);
      if (pic) return pic;
    }
    return null;
  }

  /* A pair of a list as a word: an emoji written beside either word is its
     picture (and its own, for a list made of the word to have too); without
     one, a pair that a theme has gets the theme's. */
  function listWord([sv, x], lang) {
    const own = pictureOf(sv) || pictureOf(x);
    if (!own) return { sv, [lang]: x, pic: themePicture(sv, x, lang) };
    const words = [withoutPicture(sv), withoutPicture(x)];
    /* "🐶 = dog": the picture is the question, and not shown once more above it. */
    return { sv: words[0] || sv, [lang]: words[1] || x, ...(words[0] && words[1] ? { pic: own, own } : { pic: null }) };
  }

  /* The way a word of a list is asked: nobody can be asked to write a picture,
     so "🐶 = dog" goes from the picture to the word, whichever way is chosen. */
  const drawn = field => !!pictureOf(field) && !withoutPicture(field);
  function wayOf(word, lang, dir) {
    const sides = [drawn(word.sv), drawn(word[lang])];
    return sides[0] === sides[1] ? dir : sides[0] ? 'till' : 'fran';
  }

  /* A list out of a word processor often begins every word with a capital:
     "Hund = Dog". Where most words of a list do, the capital is no part of
     the word - unless a theme writes it with one too, as it does Monday. */
  let themeCapitals = null;
  function capitalsMeant(words) {
    if (2 * words.filter(word => /^\p{Lu}/u.test(word.en)).length <= words.length) return () => true;
    if (!themeCapitals) {
      const all = GROUPS.flatMap(g => g.topics).flatMap(t => t.words || []).flatMap(word => alternatives(word.en || ''));
      themeCapitals = new Set(all.filter(a => /[A-Z]/.test(a)).map(normalize));
    }
    return word => alternatives(word.en).some(a => themeCapitals.has(normalize(a)));
  }

  /** Which themes a language has, as they are drawn: grammar only where it belongs. */
  function topicsFor(lang) {
    return GROUPS.map(g => ({
      ...g,
      desc: typeof g.desc === 'string' ? g.desc : g.desc[lang],
      topics: g.topics.filter(t => (t.lang ? t.lang === lang : (t.words || []).some(word => word[lang]))),
    })).filter(g => g.topics.length);
  }

  /**
   * The cards of a theme or a list, asked one way or the other.
   *
   * @param {Object} topic - a theme from GROUPS, or a list {id, words: [{sv, x}], lang}
   * @param {'en'|'es'} lang
   * @param {'till'|'fran'} dir - words only; the grammar themes ask their own way
   */
  function cardsFor(topic, lang, dir) {
    if (topic.kind === 'forms') return formsCards(topic);
    if (topic.kind === 'genus') return genusCards();
    if (topic.kind === 'konj') return konjCards(topic);
    if (!topic.list) return (topic.words || []).filter(word => word[lang]).map(word => wordCard(word, lang, dir, topic.id));
    const words = topic.words.map(pair => listWord(pair, lang));
    const meant = lang === 'en' ? capitalsMeant(words) : () => true;
    return words.map(word => Object.assign(wordCard(word, lang, wayOf(word, lang, dir), topic.id), { capitals: meant(word) }));
  }

  /* ── Hints ───────────────────────────────────────────────────────────── */

  /**
   * The first letter of each word and a line for every other letter, or
   * figure: "d _ _", "i _ _   c _ _ _ _", "¿ q _ _ …". A Spanish article is
   * given as it is. A word is kept on one line. Of an answer that would be
   * told by this, "I" or "!", there are only the lines.
   */
  function letters(answer, lang) {
    const words = String(answer).split(' ');
    const given = lang === 'es' && words.length > 1 && ARTICLES.es.includes(words[0].toLowerCase()) ? 1 : 0;
    const told = /[\p{L}\p{N}]/u;
    const lines = first => words.map((part, i) => {
      if (i < given) return part;
      let seen = !first;
      return [...part].map((ch) => {
        if (!told.test(ch)) return ch;
        const line = seen;
        seen = true;
        return line ? '_' : ch;
      }).join('\u00a0');
    }).join('   ');
    const some = [lines(true), lines(false)].find(text => text.includes('_'));
    return some || words.map(() => '_').join('   ');
  }

  function hint(card) {
    if (card.kind === 'genus') return 'Slutar ordet på -o är det oftast el, på -a oftast la – men inte alltid.';
    if (card.kind === 'forms') return `${card.base} – ${letters(card.past[0], 'en')} – ${letters(card.part[0], 'en')}`;
    /* A number in figures is told by its word: "s _ _ _ _ _" for 60. */
    const figures = /^\d+$/.test(card.answer) && card.accept.find(a => /\p{L}/u.test(a));
    return letters(figures || bareWord(card.answer), card.answerLang);
  }

  /* ── Building the word ───────────────────────────────────────────────── */

  /**
   * The answer of a card as tiles to put in order (FC_SPELL.tiles), or null
   * where there is nothing to build: a verb's two forms, el or la, a number
   * in digits, a word of one letter. Of "mormor / farmor" the first is built,
   * and what a list has in brackets is left out.
   */
  function build(card) {
    if (card.kind === 'forms' || card.kind === 'genus') return null;
    const whole = card.answer.split(' / ')[0];
    const target = whole.replace(BRACKETS, ' ').replace(/\s+/g, ' ').trim() || whole;
    if (/^[\d\s]+$/.test(target)) return null;
    const words = target.split(' ');
    const given = card.answerLang === 'es' && words.length > 1 && ARTICLES.es.includes(words[0].toLowerCase()) ? 1 : 0;
    const t = S.tiles(target, given);
    return t.pieces.length > 1 ? { ...t, target } : null;
  }

  /* ── Choosing among four ─────────────────────────────────────────────── */

  /**
   * Four answers to choose from: the right one and three others from the
   * same pile, none of them also right for this card.
   *
   * @param {Object} card
   * @param {Object[]} pool - cards of the same kind to take the others from
   * @param {function(): number} random
   * @param {Object[]} [more] - where to go for the rest, when the pile has too few
   */
  function options(card, pool, random, more = []) {
    if (card.options) return card.options.slice();
    const name = s => normalize(s) || signs(s);
    const right = card.answer, taken = new Set([name(right)]);
    /* Nothing that is right too: "leka" and "spela" are both "play", "la
       clase" is both a classroom and a lesson, and "tu" counts for "tú". */
    const asked = normalize(card.front.text);
    const others = list => list.filter(c => c.kind === card.kind && c.answerLang === card.answerLang && c.key !== card.key
      && normalize(c.front.text) !== asked).map(c => c.answer);
    const picked = [];
    for (const candidates of card.kind === 'konj' ? [card.others] : [others(pool), others(more)]) {
      const shuffled = candidates.map(c => [random(), c]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
      for (const c of shuffled) {
        if (picked.length === 3) break;
        const n = name(c);
        if (!n || taken.has(n) || judge(card, c).ok) continue;
        taken.add(n);
        picked.push(c);
      }
    }
    const all = [right, ...picked];
    return all.map(o => [random(), o]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
  }

  /* ── The pupil's own lists ───────────────────────────────────────────── */

  const LIMITS = Object.freeze({ words: 200, field: 80, name: 40, lists: 200 });

  /* The colon in "kl. 12:30", in "1:a" and "3:e", and in "EU:s flagga - the EU
     flag": the ending of a word, if there is something else to split at later. */
  const COLON_OF_A_NUMBER = /^:(?:\d|[ae](?!\p{L}))/u;
  const ENDING = /^:(?:s|n|t|en|et|ar|er|or|na|arna|erna|orna|ns|ts|ens|ets|ars|ers|arnas|ernas)(?!\p{L}).*(?:[;:]|\s[-–—]\s)/u;

  /* The two sides of a line, either of which may be empty, or null: split at
     its first tab or =, or where it has neither at the first " - ", ";" or ":". */
  function sidesOf(line) {
    const s = String(line);
    let at = s.search(/[\t=]/), end = at + 1;
    if (at < 0) {
      for (let i = 1; i < s.length && at < 0; i++) {
        const rest = s.slice(i);
        const inWord = s[i] === ':' && ((/\d/.test(s[i - 1]) && COLON_OF_A_NUMBER.test(rest)) || (/\p{L}/u.test(s[i - 1]) && ENDING.test(rest)));
        if (s[i] === ';' || (s[i] === ':' && !inWord)) { at = i; end = i + 1; }
        else if (/^\s[-–—](?:\s|$)/.test(rest)) { at = i; end = i + 3; }
      }
    }
    return at < 0 ? null : [s.slice(0, at).trim(), s.slice(end).trim()];
  }

  /** The two words of a line, or null where it has not got both. */
  function pairOf(line) {
    const pair = sidesOf(line);
    return pair && pair[0] && pair[1] ? pair : null;
  }

  /* What a slash belongs to: a fraction or a date, a speed or a price, and a few words that have one. */
  const WITH_SLASH = new RegExp(`^[("”“']*(?:${[
    '\\d+(?:[.,]\\d+)?(?:/\\d+(?:[.,]\\d+)?)+',
    '(?:[kcdm]?m|mil|miles?|[kmc]?g|[cdm]?l|kr|ord|varv|slag|st)/(?:h|tim|min|s|sek|dag|dygn|år|m|km|mil|kg|hg|g|l|dl|st)',
    'and/or|och/eller|y/o|w/o|w/e|c/o|n/a|a/c|ac/dc|i/o|a/s|hiv/aids',
  ].join('|')})[)"”“'.,!?]*$`, 'iu');

  /*
    A Spanish word with the ending of its other form after it: "niño/a",
    "cansado/-a", "profesor/ra", "inglés, -esa". The ending is no answer by
    itself: the two are "niño" and "niña", and in a phrase the whole phrase
    each way, "el/la niño/a" as "el niño" and "la niña".
  */

  /* What goes before a noun, and changes with it. */
  const BEFORE = [
    ['el', 'la'], ['los', 'las'], ['un', 'una'], ['unos', 'unas'], ['del', 'de la'], ['al', 'a la'], ['este', 'esta'], ['estos', 'estas'],
    ['ese', 'esa'], ['esos', 'esas'], ['aquel', 'aquella'], ['aquellos', 'aquellas'], ['nuestro', 'nuestra'], ['nuestros', 'nuestras'],
    ['vuestro', 'vuestra'], ['vuestros', 'vuestras'], ['otro', 'otra'], ['otros', 'otras'], ['algún', 'alguna'], ['ningún', 'ninguna'],
    ['todos', 'todas'], ['muchos', 'muchas'], ['pocos', 'pocas'],
  ];

  /* "Niña" like "Niño", and "NIÑA" like "NIÑO". */
  const writtenLike = (word, as) => (as.length > 1 && as === as.toLocaleUpperCase('es') ? word.toLocaleUpperCase('es')
    : /^\p{Lu}/u.test(as) ? word[0].toLocaleUpperCase('es') + word.slice(1) : word);

  /* The form that goes with "la" of a word that goes with "el", or '' for one that is not known to have any. */
  function feminine(w) {
    const own = { el: 'la', él: 'ella', lo: 'la', aquel: 'aquella' }[w];
    if (own) return own;
    if (/^(?:un|algún|ningún|primer|tercer|dios|juez|colegial)$|\p{L}{2}(?:or|ol|uz)$|\p{L}(?:án|ín|ón|és)$/u.test(w)) return `${w.replace(/[áéíóú](?=[ns]$)/, stripAccents)}a`;
    if (/\p{L}{2}o$|nte$|^(?:[eé]st?e|jefe|nene|monje)$/u.test(w)) return `${w.slice(0, -1)}a`;
    if (/\p{L}os$/u.test(w)) return `${w.slice(0, -2)}as`;
    if (/\p{L}{2}ces$/u.test(w)) return `${w.slice(0, -3)}zas`;
    return /\p{L}{3}es$/u.test(w) ? `${w.slice(0, -2)}as` : '';
  }

  /* The word that is meant by an ending after another word - "niña" by the a of "niño/a", "niño" by the o of "niña/o" -
     or by the word itself, "niño/niña"; or '' where the two are two answers. loose: the next word comes right after it. */
  function otherForm(word, ending, loose) {
    const w = word.toLocaleLowerCase('es'), e = ending.toLocaleLowerCase('es'), plain = stripAccents(e);
    const whole = feminine(w) === e || feminine(e) === w;
    if (whole) return ending;
    /* "-ora" and "-esa" belong to "profesor" and "inglés"; "no" and "ella" are words, whatever they come after. */
    const mayEnd = /[^aeiouáéíóús]$|és$/.test(w) ? /^(?:[aeio]?[^aeiou]{1,2})?as?$/ : /^[^aeiou]{0,2}[ao]s?$/;
    if (loose || !mayEnd.test(plain) || /^(?:no|yo|ya|dos)$/.test(e)) return '';
    const other = /\p{L}{2}a$/u.test(w) && !/ora$/.test(w) ? `${w.slice(0, -1)}o` : /\p{L}as$/u.test(w) ? `${w.slice(0, -2)}os` : feminine(w);
    return other && stripAccents(other).endsWith(plain) ? writtenLike(other, word) : '';
  }

  const AND = '\u0001';   // between the two forms of a word, while a field is read

  /* After these an "a" is the word: "a la playa", "a veces", "a comprar". */
  const AFTER_A = /^(?:l[ao]s?|una?|mi|tu|su|casa|clase|veces|menudo|pie|mano|caballo|tiempo|mediodía|medianoche|partir|pesar|través|menos|donde|ver|eso|ti|mí|(?!ayer)\p{L}+[aei]r)$/iu;

  function joinForms(text) {
    const at = text.split(AND).join(' ').split(/(\p{L}+)/u);   // every other one a word
    for (let i = 1; i + 2 < at.length; i += 2) {
      if (!/^\s*(?:\/\s*[-–‐]?|,\s*[-–‐])$/.test(at[i + 1])) continue;
      /* "el abuelo/la abuela" and "al baño / a la playa" are two answers: what stands there is a word, and goes on. */
      const next = /^\s+$/.test(at[i + 3]) && at[i + 4];
      const loose = !!next && (/^\s|\/\s/.test(at[i + 1]) || /^l[ao]s?$/i.test(at[i + 2]) || (/^a$/i.test(at[i + 2]) && AFTER_A.test(next)));
      const other = otherForm(at[i], at[i + 2], loose);
      if (other) at.splice(i, 3, at[i] + AND + other);
    }
    return at.join('');
  }

  const BOTH = new RegExp(`(^|[^\\p{L}])((?:(?:${BEFORE.flat().join('|')})\\s+)*)(\\p{L}+)${AND}(\\p{L}+)`, 'giu');

  /* A phrase with such words in it, the one way and the other. */
  function eachForm(phrase) {
    if (!phrase.includes(AND)) return [phrase];
    const other = phrase.replace(BOTH, (all, start, before, one, two) => {
      const to = feminine(one.toLocaleLowerCase('es')) === two.toLocaleLowerCase('es') ? 1 : 0;
      return start + before.replace(/\p{L}+/gu, (w) => {
        const pair = BEFORE.find(both => both[1 - to] === w.toLocaleLowerCase('es'));
        return pair ? writtenLike(pair[to], w) : w;
      }) + two;
    });
    return [phrase.replace(BOTH, '$1$2$3'), other.replace(/(^|\s)(de|a) el(?=\s)/gi, '$1$2l')];
  }

  /* The answers in a text, each with the forms it has: a slash stands between two of them, but for the one in "km/h" or "1/2". */
  function answersIn(text, lang) {
    const answers = (lang === 'es' ? joinForms(text) : text).replace(/\s+\/\s*|\/\s+/g, '|').split(/([\s|]+)/)
      .map(s => (WITH_SLASH.test(s) ? s : s.replace(/\//g, '|'))).join('').split('|');
    return answers.map(a => (lang === 'es' ? eachForm(a) : [a]));
  }

  /* One side of a pair as a list keeps it: "|" between answers that are all
     right. In the text that is a slash, "mum / mom" or "mum/mom" (answersIn),
     and between words also a semicolon, "dog; hound". Where a Spanish phrase
     has no room both ways, it is kept the way it begins. */
  function fieldOf(side, lang) {
    const pieces = side.split(';').map(s => s.trim());
    const apart = pieces.length > 1 && pieces.every(s => s && s.split(/\s+/).length <= 3) ? pieces : [side];
    const answers = apart.flatMap(piece => answersIn(piece, lang));
    const all = tidy(answers.flat().join('|'));
    return all.length <= LIMITS.field ? all : tidy(cut(answers.map(forms => forms[0]).join('|'), LIMITS.field));
  }

  /** A Spanish field of a list with an ending for an answer, "niño|a", with the word that is meant - as long as what the
      card shows, and is known by, stays the same. */
  function wholeWords(field) {
    if (!/\|-?[ao]s?(?:\||$)/i.test(field)) return field;
    const whole = fieldOf(field.replace(/\|/g, ' / '), 'es');
    return shown(whole) === shown(field) ? whole : field;
  }

  /* One picture, all that it is made of: a family of four, a flag, a hand with its skin, a figure in a box. */
  const ONE_PICTURE = new RegExp('\\p{Regional_Indicator}{2}|[0-9#*]\\ufe0f?\\u20e3'
    + '|\\p{Extended_Pictographic}[\\ufe0f\\u{1F3FB}-\\u{1F3FF}\\u{E0020}-\\u{E007F}]*'
    + '(?:\\u200d\\p{Extended_Pictographic}[\\ufe0f\\u{1F3FB}-\\u{1F3FF}]*)*', 'gu');

  /** No longer than this, and never with half a picture at the end: the one that has no room goes as a whole. */
  function cut(s, max) {
    if (s.length <= max) return s.trim();
    let end = max;
    for (const { 0: { length }, index } of s.matchAll(ONE_PICTURE)) if (index < max && index + length > max) end = index;
    return s.slice(0, end).replace(/[\uD800-\uDBFF]$/, '').trim();
  }

  /* The number in front of a line of a numbered list: "1 ", "1. ", "1) ",
     "(1) ", "1: ", or a number and a tab, as from a table. */
  const LIST_NUMBER = /^\(?(\d{1,3})(?:[.):]\)?\s*|\s+)(?=\S)/;

  /* A line without its number - if what is left is still a pair: "7 20 =
     twenty" is "20 = twenty", and "20 = twenty" keeps its 20. */
  function unnumbered(line) {
    const m = LIST_NUMBER.exec(line);
    if (!m) return line;
    const rest = line.slice(m[0].length);
    return pairOf(rest) ? rest : line;
  }

  /* A numbered list: two pairs or more with a number in front, more than
     half of the pairs, and the numbers mostly counting up one at a time (a
     gap, or a new start at 1, is no matter). "3 äpplen = 3 apples" and
     "5 bananer = 5 bananas" are no numbered list. */
  function isNumbered(lines) {
    const pairs = lines.map(l => l.trim()).filter(l => l && !l.startsWith('#') && pairOf(l));
    const nums = pairs.map(l => LIST_NUMBER.exec(l)).filter(Boolean).map(m => Number(m[1]));
    if (nums.length < 2 || 2 * nums.length <= pairs.length) return false;
    return nums.slice(1).filter((n, i) => n === nums[i] + 1).length >= (nums.length - 1) / 2;
  }

  /**
   * A word list as a teacher writes it, one pair a line, Swedish first:
   *   hund = dog     hund - dog     hund – dog     hund<TAB>dog     hund; dog     hund: dog
   * Lines starting with # are comments; "/" separates answers that are all
   * right (fieldOf). The numbers of a numbered list ("1 hund – dog", "2. katt
   * = cat") are left out.
   *
   * @param {string} text
   * @param {'en'|'es'} [lang] - the other language, where more is asked than how many pairs there are
   * @returns {{words: string[][], errors: {line: number, text: string, half: boolean}[], over: number[]}}
   *   errors: the lines that are no pair, half where one of the two words is
   *   there; over: the lines of the pairs that a list has no room for
   */
  function parseList(text, lang) {
    const words = [], errors = [], over = [];
    const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
    const inOrder = isNumbered(lines);
    lines.forEach((raw, i) => {
      let line = raw.trim();
      if (!line || line.startsWith('#')) return;
      if (inOrder) line = unnumbered(line);
      const sides = sidesOf(line), pair = sides && [fieldOf(sides[0], 'sv'), fieldOf(sides[1], lang)];
      if (!pair || !pair[0] || !pair[1]) errors.push({ line: i + 1, text: cut(line, 60), half: !!pair });
      else if (words.length >= LIMITS.words) over.push(i + 1);
      else words.push(pair);
    });
    return { words, errors, over };
  }

  /**
   * The list with the two words of every pair changed round - for a list
   * written the other language first. The numbers of a numbered list go: they
   * would end up in the middle of the line. A line that is no pair stays as it
   * is, and nothing in the new first word can be read as a separator.
   */
  function swapList(text) {
    return dropNumbers(text).replace(/\r\n?/g, '\n').split('\n').map((raw) => {
      const line = raw.trim();
      if (!line || line.startsWith('#')) return raw;
      const pair = pairOf(line);
      if (!pair) return raw;
      /* An = is what splits the new line, so none may stand in its first word. */
      return `${pair[1].replace(/\s*[\t=]\s*/g, ' ').trim()} = ${pair[0]}`;
    }).join('\n');
  }

  /* "big, large": two words or more with a comma between, none longer than
     two words. Teachers write answers that are each right that way, and also
     what belongs together ("go, went, gone"), so the pupil is asked. "niño, -a"
     is one word with its ending (fieldOf). */
  const commaWords = side => side.includes(',') && side.split(',').every(s => s.trim() && !/^[-–‐]/.test(s.trim()) && s.trim().split(/\s+/).length <= 2);

  /** The first side of a list's lines that has words with commas between, or ''. */
  function commaExample(text) {
    for (const raw of String(text ?? '').split(/\r\n?|\n/)) {
      const pair = raw.trim().startsWith('#') ? null : pairOf(raw.trim());
      const side = pair && [pair[1], pair[0]].find(commaWords);
      if (side) return side;
    }
    return '';
  }

  /** The list with those commas turned into the slash between answers that are each right. */
  function commasToSlashes(text) {
    return String(text ?? '').replace(/\r\n?/g, '\n').split('\n').map((raw) => {
      const line = raw.trim();
      const pair = !line || line.startsWith('#') ? null : pairOf(line);
      if (!pair || !pair.some(commaWords)) return raw;
      return pair.map(side => (commaWords(side) ? side.split(',').map(s => s.trim()).join(' / ') : side)).join(' = ');
    }).join('\n');
  }

  /* A heading that names the week: "Glosor vecka 42", "Läxa i engelska åk 6
     v 42: ord från texten …", "v. 42", "Week 42". */
  const WEEK = /(?:^|[^\p{L}])(?:vecka|v|week|w|semana)\.?\s*(\d{1,2})(?!\d)/iu;

  /** "Vecka 42" from a heading that names the week, or ''. */
  function weekName(text) {
    const m = WEEK.exec(String(text ?? ''));
    const n = m ? Number(m[1]) : 0;
    return n >= 1 && n <= 53 ? `Vecka ${n}` : '';
  }

  /* A line above a list that names the week, also one that could be a pair, "Glosor v 42 - engelska". Where the line
     has an =, or the same week on both sides, "vecka 5 - week 5", it is a word of the list. */
  function isWeekHeading(line) {
    const pair = pairOf(line);
    return !!weekName(line) && !(pair && (line.includes('=') || sameWeek(...pair)));
  }

  /** Whether two texts name the same week: "vecka 5" and "week 5". */
  const sameWeek = (a, b) => !!weekName(a) && weekName(a) === weekName(b);

  /**
   * A list pasted in - from the school's app, say - as it should go into
   * the box: the numbers of a numbered list taken off, and what comes
   * before the list left out, as the photo reader leaves it out. Before the
   * list are the heading, which names the week ("Läxa i engelska åk 6 v 42:
   * ord från texten …", a pair by its colon), and a line that tells what to
   * do ("Lär dig orden på engelska:"). A numbered list starts at its first
   * number; any other list at its first pair that is no heading, and above
   * that only a short line that is no pair is kept (a pair with its
   * separator missing). The week a heading names is a name for the list.
   * Text without a pair in it comes back as it was.
   *
   * @returns {{text: string, name: string}}
   */
  function pastedList(text) {
    const all = String(text ?? '');
    const lines = all.replace(/\r\n?/g, '\n').split('\n');
    const inOrder = isNumbered(lines);
    const isPair = line => !!pairOf(line);
    const start = lines.findIndex((raw) => {
      const line = raw.trim();
      if (!line || line.startsWith('#')) return false;
      return inOrder ? unnumbered(line) !== line : isPair(line) && !isWeekHeading(line);
    });
    if (start < 0) return { text: all, name: '' };
    const before = lines.slice(0, start);
    const name = before.map(weekName).find(Boolean) || '';
    const kept = before.filter((raw) => {
      const line = raw.trim();
      return line && !inOrder && !weekName(line) && !line.endsWith(':') && line.split(/\s+/).length < 6;
    });
    const body = lines.slice(start).map((raw) => {
      const line = raw.trim();
      if (!inOrder || !line || line.startsWith('#')) return raw;
      const out = unnumbered(line);
      return out === line ? raw : out;
    });
    const out = [...kept, ...body].join('\n');
    return { text: out === lines.join('\n') ? all : out, name };
  }

  /**
   * A numbered list without its numbers, as the editor reads it anyway:
   * for a list pasted in, so that the box shows what will be saved. Any
   * other text comes back as it was.
   */
  function dropNumbers(text) {
    const all = String(text ?? '');
    const lines = all.replace(/\r\n?/g, '\n').split('\n');
    if (!isNumbered(lines)) return all;
    return lines.map((raw) => {
      const line = raw.trim();
      if (!line || line.startsWith('#')) return raw;
      const out = unnumbered(line);
      return out === line ? raw : out;
    }).join('\n');
  }

  /** The list back as text, for editing. */
  function listText(words) {
    return words.map(([sv, x]) => `${sv.replace(/\|/g, ' / ')} = ${x.replace(/\|/g, ' / ')}`).join('\n');
  }

  /* A list travels in the address after #glosor=, as base64url of its JSON.
     The longest there can be: three bytes for every sign, and four signs of
     the address for every three bytes. */
  const LONGEST_LINK = Math.ceil((4 / 3) * (LIMITS.words * (2 * 3 * LIMITS.field + 7) + 3 * LIMITS.name + 40));

  function encodeShare(list) {
    const json = JSON.stringify({ n: list.name, l: list.lang, w: list.words });
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  /**
   * A shared list from a link, or null. The link came from anybody, so every
   * field is checked and capped; nothing in it is ever more than text.
   */
  function decodeShare(str) {
    try {
      if (typeof str !== 'string' || str.length > LONGEST_LINK || !/^[A-Za-z0-9_-]+$/.test(str)) return null;
      const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
      const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
      const json = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
      const data = JSON.parse(json);
      if (!data || typeof data !== 'object' || !Object.keys(LANGS).includes(data.l) || typeof data.n !== 'string' || !Array.isArray(data.w)) return null;
      const words = data.w
        .filter(p => Array.isArray(p) && p.length === 2 && p.every(s => typeof s === 'string'))
        .map(pair => pair.map(s => tidy(cut(s.trim(), LIMITS.field))))
        .filter(pair => pair[0] && pair[1])
        .slice(0, LIMITS.words)
        .map(([sv, x]) => [sv, data.l === 'es' ? wholeWords(x) : x]);
      if (!words.length) return null;
      return { name: cut(data.n.trim(), LIMITS.name) || 'Delad lista', lang: data.l, words };
    } catch (e) {
      return null;
    }
  }

  /* ── When a word is due: Leitner's boxes ─────────────────────────────── */

  /* Box 1: not known, every day. Box 2: nearly, again after two days.
     Box 3: known, again after a week. Right moves a card up a box - straight
     to 3 if it has never been missed - and wrong sends it back to 1. A known
     word that is still known when its week is over waits three weeks the next
     time, and then two months (st.s, the steps it has taken in box 3). Asked
     before it is due it is asked for practice: that is no proof that it lasts,
     so the wait begins again and grows no longer. An answer from a day that has
     not come was given while some clock was wrong: nobody knows when that word
     is due, so it is due now, and that it is known proves nothing. */
  const WAIT = { 1: [0], 2: [2], 3: [7, 21, 60] };

  function nextStat(stat, right, today) {
    const st = stat ? { ...stat } : { n: 0, w: 0, box: 0, d: '' };
    const lasted = st.box === 3 && isDue(stat, today) && !(st.d > today);
    st.n += 1;
    if (right) {
      if (lasted) st.s = Math.min(WAIT[3].length - 1, (st.s || 0) + 1);
      st.box = st.w === 0 ? 3 : Math.min(3, (st.box || 1) + 1);
    } else {
      st.box = 1;
      st.w += 1;
      delete st.s;
    }
    st.d = today;
    return st;
  }

  const dayNumber = iso => Math.floor(Date.parse(`${iso}T12:00:00Z`) / 86400000);

  /** Days until a word is due: 0 when it is, null when it was never practised. */
  function dueIn(stat, today) {
    if (!stat || !stat.box) return null;
    if (stat.box === 1 || !stat.d || stat.d > today) return 0;
    const wait = WAIT[stat.box];
    return Math.max(0, wait[Math.min(wait.length - 1, stat.box === 3 ? stat.s || 0 : 0)] - (dayNumber(today) - dayNumber(stat.d)));
  }

  const isDue = (stat, today) => dueIn(stat, today) === 0;

  const STATUS = { 0: 'none', 1: 'ova', 2: 'nara', 3: 'kan' };
  const statusOf = stat => STATUS[(stat && stat.box) || 0];

  return {
    LANGS, GROUPS, IRREGULAR, CONJ, PERSONS, LIMITS,
    numberWord, alternatives, shown, tidy, normalize, stripAccents, levenshtein,
    check, checkForms, checkGenus, checkKonj, judge, compare, wordKey, wordbook, topicsFor, cardsFor, hint, letters, ended, build, options,
    WEEK, weekName, sameWeek, cut, pairOf, fieldOf, wholeWords, parseList, pastedList, dropNumbers, swapList, commaExample, commasToSlashes, listText,
    encodeShare, decodeShare, nextStat, dueIn, isDue, dayNumber, statusOf,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = FC_WORDS;
