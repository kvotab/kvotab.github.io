/* ==========================================================================
   UTE OCH CYKLAR - THE PAGE (cyklar.js)

   One page, two roles. Opened plainly it is the big screen: it shows the
   picture and the scores, runs the match (cyklar-game.js), and lets the
   phones in. Opened from the big screen's QR code (#j=... in the address)
   it is a phone: a drawing board, the player's secret card, the votes.

   Joining, in two scans (cyklar-net.js): the phone's camera reads the big
   screen's code, which opens this page with the big screen's half of the
   handshake; the phone then shows its own half as a code, and the big
   screen's camera reads it. From then on they talk directly over the
   Wi-Fi. The big screen is the referee: the phones send what their
   players do, and get back what they may see.

   For the tests, CY.inspect() tells what is on the screen and CY.test
   holds a few levers.
   ========================================================================== */

const CY = (() => {
  'use strict';

  const G = CY_GAME;
  const N = CY_NET;
  const B = CY_BOARD;
  const W = CY_WORDS;
  const root = document.documentElement;
  const byId = (id) => document.getElementById(id);
  const STORE = 'cyklar.v1';
  const PHONE_STORE = 'cyklar.phone.v1';
  const CANONICAL = 'https://kvotab.se/cyklar.html';
  const ROTATE_MS = 45000;
  const INK_GRACE_MS = 1500;
  const SVGNS = 'http://www.w3.org/2000/svg';

  /* ── Words ───────────────────────────────────────────────────────────── */

  const WORDS = {
    en: {
      title: 'Ute och cyklar',
      joinTitle: 'Join with your phone',
      step1: 'Scan this code with your phone’s camera.',
      step2: 'Your phone then shows a code of its own: hold it up to this camera.',
      camOn: 'Turn on the camera',
      camWhy: 'The camera only reads the phones’ codes: nothing is recorded or sent anywhere.',
      camStarting: 'Starting the camera…',
      camNone: 'No camera found. This computer needs one to let the phones in.',
      camDenied: 'The camera was not allowed. Allow it for this page in the browser (the sign in the address bar), then try again.',
      camReady: 'Hold a phone’s code up to the camera.',
      camGot: 'Got it: connecting…',
      camOld: 'That code is too old: scan the big screen’s code again.',
      camTaken: 'Another phone used the same code: scan the big screen’s code again.',
      camOther: 'That code belongs to another game.',
      camNoContact: 'The phone could not reach this computer. Are both on the same Wi-Fi? Guest networks often keep devices apart.',
      camWelcome: '{name} is in!',
      camPhoneIn: 'A phone is in: its player is choosing a name.',
      camBack: '{name} is back!',
      camFull: 'The game is full: ten players is the most.',
      camStarted: 'The game has started: new players can join after it.',
      qrNote: 'The code changes now and then; each code lets one phone in.',
      players: 'Players',
      count: '{n} of {max}',
      noPlayers: 'No one yet: scan the code to join.',
      start: 'Start',
      needMore: 'At least {n} players are needed.',
      change: 'Change',
      setSummary: '{rounds} rounds · {turns} · {ink} ink · {time}',
      turnsEach: '{n} turns each', turnsEach1: '1 turn each',
      inkWord_little: 'a little', inkWord_some: 'some', inkWord_lots: 'lots of',
      timeEach: '{s} s a turn', timeNone: 'no clock',
      choosing: 'choosing a name…',
      away: 'away',
      remove: 'Remove {name}',
      vip: 'starts the game',
      round: 'Round {n} of {of}',
      categoryIs: 'Category: {cat}',
      revealTitle: 'Look at your phone',
      revealText: 'Hold your finger on the card to see the word. One of you gets no word: that one is out cycling, and draws as if they knew.',
      waitingFor: 'Waiting for {list}',
      goOn: 'Go on without them',
      drawsNow: '{name} draws',
      turnOf: 'Turn {n} of {of}',
      ink: 'Ink',
      timeLeft: '{s} s',
      skipTurn: 'Skip this turn',
      nextUp: 'Then: {name}',
      voteTitle: 'Who is out cycling?',
      voteText: 'Vote on your phones.',
      tieTitle: 'A tie: vote again',
      tieText: 'Between {list}.',
      votedCount: 'Voted: {n} of {of}',
      votesFell: 'Most votes: {name}',
      noOneOut: 'No one got the most votes.',
      guessing: 'The cyclist is guessing the word…',
      judgeTitle: 'Does the guess count?',
      judgeText: '{name} was out cycling and guessed “{guess}”. The word was “{word}”.',
      judgeHow: 'The others say yes or no on their phones.',
      caughtTitle: '{name} was out cycling, and got caught!',
      escapedTitle: '{name} was out cycling, and got away!',
      theWord: 'The word was “{word}”.',
      guessRight: '{name} guessed “{guess}”: right!',
      guessCounted: '{name} guessed “{guess}”: it counts.',
      guessWrong: '{name} guessed “{guess}”: wrong.',
      guessNone: '{name} did not guess.',
      nextRound: 'Next round',
      toFinal: 'See who won',
      finalTitle: '{name} wins!',
      finalShared: '{names} share the win!',
      playAgain: 'Play again',
      newPlayers: 'Change players',
      savePics: 'Save the pictures',
      endGame: 'End the game',
      endConfirm: 'End the game now?',
      pause: 'Pause',
      paused: 'Paused',
      resume: 'Play on',
      letIn: 'Let a phone back in',
      rejoinTitle: 'Back in the game',
      rejoinText: 'Scan the code, then hold the phone up to the camera.',
      phonePage: 'This is the big screen’s page: open it on the computer that shows the game. To play on a phone, scan the code on the big screen.',
      scores: 'Scores',
      pointsOne: '1 point', pointsMany: '{n} points',
      wasCyclist: 'was out cycling',
      picOf: 'Round {n}: {word}',
      picBy: 'out cycling: {name}',
      help: 'How to play',
      settings: 'Settings',
      fullscreen: 'Full screen',
      leaveFullscreen: 'Leave full screen',
      close: 'Close',
      done: 'Done',
      language: 'Language',
      setRounds: 'Rounds',
      setTurns: 'Turns each in a round',
      setInk: 'Ink a turn',
      setTimer: 'Time a turn',
      setCats: 'Categories',
      setOwn: 'Your own words (one a line; they make a category of their own)',
      inkOpt_little: 'A little', inkOpt_some: 'Some', inkOpt_lots: 'Lots',
      timerOff: 'None',
      needCat: 'Choose a category, or write some words of your own.',
      lockedInGame: 'The settings can be changed between games.',
      picture: 'The picture',
      // the phone
      showCode: 'Hold this code up to the camera of the big screen.',
      connWait: 'Waiting for the big screen to read it.',
      connSlow: 'Not read yet? Hold the phone still, 20 to 40 cm from the camera, with the screen turned up bright.',
      connOld: 'This code has gone old. Scan the big screen’s code again.',
      connLink: 'Connected!',
      refused_full: 'The game is full: ten players is the most.',
      refused_started: 'The game has already started. You can join when it is over.',
      aboutYou: 'Who are you?',
      yourName: 'Your name',
      yourColour: 'Your colour',
      drawYou: 'Draw yourself (or skip it)',
      clear: 'Clear',
      ready: 'I’m ready',
      needName: 'Write your name first.',
      youreIn: 'You’re in, {name}!',
      waitStart: 'Waiting for the game to start.',
      youStart: 'Start the game when everyone is in.',
      startGame: 'Start the game',
      editMe: 'Change name or colour',
      holdCard: 'Hold your finger here to see your card. Keep it hidden from the others!',
      theCategory: 'Category',
      theWordIs: 'The word',
      youCycle: 'You are out cycling!',
      youCycleText: 'You don’t know the word. Draw as if you did, work it out from the others’ lines, and don’t get caught.',
      seenIt: 'I’ve seen it',
      seenWait: 'Waiting for the others to look.',
      peek: 'Hold: your card',
      yourTurn: 'Your turn: add to the picture!',
      theirTurn: '{name} is drawing',
      outOfInk: 'Out of ink: the turn ends.',
      undo: 'Undo',
      youVoted: 'You voted for {name}. Waiting for the others.',
      voteFor: 'Vote for {name}',
      voteLead: 'Tap the one you think did not know the word.',
      tieLead: 'A tie: vote again, between {list}.',
      guessTitle: 'You were out cycling: guess the word!',
      guessLead: 'Category: {cat}. A right guess gives you a point.',
      yourGuess: 'Your guess',
      guessIt: 'Guess',
      noIdea: 'I have no idea',
      othersGuess: 'The cyclist is guessing the word.',
      judgeLead: '{name} guessed “{guess}”, and the word was “{word}”. Does it count?',
      judgeWait: 'The others are judging your guess.',
      thanks: 'Thanks! Waiting for the others.',
      yes: 'Yes', no: 'No',
      doesItCount: 'Does it count?',
      plusPoints: '+{n} points',
      plusPoint1: '+1 point',
      pointsAll: '{n} points in all',
      pointsAll1: '1 point in all',
      youGotAway: 'You got away!',
      youCaught: 'You got caught!',
      theyGotAway: '{name} got away.',
      theyCaught: '{name} got caught.',
      youWon: 'You won!',
      placeIs: 'Place {n} of {of}, with {s}',
      lostTitle: 'Lost contact',
      badTitle: 'This link does not work',
      you: 'you',
      and: '{a} and {b}',
    },
    sv: {
      title: 'Ute och cyklar',
      joinTitle: 'Var med från din telefon',
      step1: 'Skanna koden med telefonens kamera.',
      step2: 'Telefonen visar då en egen kod: håll upp den mot den här kameran.',
      camOn: 'Slå på kameran',
      camWhy: 'Kameran läser bara telefonernas koder: inget spelas in eller skickas någonstans.',
      camStarting: 'Kameran startar…',
      camNone: 'Ingen kamera hittades. Datorn behöver en för att släppa in telefonerna.',
      camDenied: 'Kameran fick inte användas. Tillåt den för sidan i webbläsaren (symbolen i adressfältet) och försök igen.',
      camReady: 'Håll upp en telefons kod mot kameran.',
      camGot: 'Uppfattat: ansluter…',
      camOld: 'Koden är för gammal: skanna storskärmens kod igen.',
      camTaken: 'En annan telefon hann använda samma kod: skanna storskärmens kod igen.',
      camOther: 'Den koden hör till ett annat spel.',
      camNoContact: 'Telefonen nådde inte datorn. Är båda på samma wifi? Gästnätverk håller ofta isär enheterna.',
      camWelcome: '{name} är med!',
      camPhoneIn: 'En telefon är med: spelaren väljer ett namn.',
      camBack: '{name} är tillbaka!',
      camFull: 'Spelet är fullt: tio spelare är max.',
      camStarted: 'Spelet har börjat: nya spelare kan vara med efteråt.',
      qrNote: 'Koden byts då och då; varje kod släpper in en telefon.',
      players: 'Spelare',
      count: '{n} av {max}',
      noPlayers: 'Ingen än: skanna koden för att vara med.',
      start: 'Starta',
      needMore: 'Det behövs minst {n} spelare.',
      change: 'Ändra',
      setSummary: '{rounds} rundor · {turns} · {ink} bläck · {time}',
      turnsEach: '{n} drag var', turnsEach1: '1 drag var',
      inkWord_little: 'lite', inkWord_some: 'lagom med', inkWord_lots: 'mycket',
      timeEach: '{s} s per drag', timeNone: 'ingen klocka',
      choosing: 'väljer namn…',
      away: 'borta',
      remove: 'Ta bort {name}',
      vip: 'startar spelet',
      round: 'Runda {n} av {of}',
      categoryIs: 'Kategori: {cat}',
      revealTitle: 'Titta på telefonen',
      revealText: 'Håll fingret på kortet för att se ordet. En av er får inget ord: den är ute och cyklar och ritar som om den visste.',
      waitingFor: 'Väntar på {list}',
      goOn: 'Fortsätt utan dem',
      drawsNow: '{name} ritar',
      turnOf: 'Drag {n} av {of}',
      ink: 'Bläck',
      timeLeft: '{s} s',
      skipTurn: 'Hoppa över draget',
      nextUp: 'Sedan: {name}',
      voteTitle: 'Vem är ute och cyklar?',
      voteText: 'Rösta på telefonerna.',
      tieTitle: 'Lika: rösta igen',
      tieText: 'Mellan {list}.',
      votedCount: 'Har röstat: {n} av {of}',
      votesFell: 'Flest röster: {name}',
      noOneOut: 'Ingen fick flest röster.',
      guessing: 'Cyklisten gissar ordet…',
      judgeTitle: 'Räknas gissningen?',
      judgeText: '{name} var ute och cyklar och gissade ”{guess}”. Ordet var ”{word}”.',
      judgeHow: 'De andra svarar ja eller nej på telefonerna.',
      caughtTitle: '{name} var ute och cyklar – och åkte fast!',
      escapedTitle: '{name} var ute och cyklar – och kom undan!',
      theWord: 'Ordet var ”{word}”.',
      guessRight: '{name} gissade ”{guess}”: rätt!',
      guessCounted: '{name} gissade ”{guess}”: det räknas.',
      guessWrong: '{name} gissade ”{guess}”: fel.',
      guessNone: '{name} gissade inte.',
      nextRound: 'Nästa runda',
      toFinal: 'Se vem som vann',
      finalTitle: '{name} vinner!',
      finalShared: '{names} delar på segern!',
      playAgain: 'Spela igen',
      newPlayers: 'Byt spelare',
      savePics: 'Spara bilderna',
      endGame: 'Avsluta spelet',
      endConfirm: 'Avsluta spelet nu?',
      pause: 'Paus',
      paused: 'Pausat',
      resume: 'Fortsätt',
      letIn: 'Släpp in en telefon igen',
      rejoinTitle: 'Tillbaka i spelet',
      rejoinText: 'Skanna koden och håll sedan upp telefonen mot kameran.',
      phonePage: 'Det här är storskärmens sida: öppna den på datorn som visar spelet. För att spela på en telefon: skanna koden på storskärmen.',
      scores: 'Poäng',
      pointsOne: '1 poäng', pointsMany: '{n} poäng',
      wasCyclist: 'var ute och cyklar',
      picOf: 'Runda {n}: {word}',
      picBy: 'ute och cyklar: {name}',
      help: 'Så spelar ni',
      settings: 'Inställningar',
      fullscreen: 'Helskärm',
      leaveFullscreen: 'Lämna helskärm',
      close: 'Stäng',
      done: 'Klar',
      language: 'Språk',
      setRounds: 'Rundor',
      setTurns: 'Drag var i en runda',
      setInk: 'Bläck per drag',
      setTimer: 'Tid per drag',
      setCats: 'Kategorier',
      setOwn: 'Egna ord (ett per rad; de blir en egen kategori)',
      inkOpt_little: 'Lite', inkOpt_some: 'Lagom', inkOpt_lots: 'Mycket',
      timerOff: 'Ingen',
      needCat: 'Välj en kategori, eller skriv några egna ord.',
      lockedInGame: 'Inställningarna kan ändras mellan spelen.',
      picture: 'Bilden',
      showCode: 'Håll upp koden mot storskärmens kamera.',
      connWait: 'Väntar på att storskärmen ska läsa den.',
      connSlow: 'Inte läst än? Håll telefonen stilla, 20 till 40 cm från kameran, med skärmen ljust inställd.',
      connOld: 'Koden har blivit för gammal. Skanna storskärmens kod igen.',
      connLink: 'Ansluten!',
      refused_full: 'Spelet är fullt: tio spelare är max.',
      refused_started: 'Spelet har redan börjat. Du kan vara med när det är slut.',
      aboutYou: 'Vem är du?',
      yourName: 'Ditt namn',
      yourColour: 'Din färg',
      drawYou: 'Rita dig själv (eller hoppa över)',
      clear: 'Sudda',
      ready: 'Jag är klar',
      needName: 'Skriv ditt namn först.',
      youreIn: 'Du är med, {name}!',
      waitStart: 'Väntar på att spelet ska börja.',
      youStart: 'Starta spelet när alla är med.',
      startGame: 'Starta spelet',
      editMe: 'Ändra namn eller färg',
      holdCard: 'Håll fingret här för att se ditt kort. Visa det inte för de andra!',
      theCategory: 'Kategori',
      theWordIs: 'Ordet',
      youCycle: 'Du är ute och cyklar!',
      youCycleText: 'Du vet inte ordet. Rita som om du visste, lista ut det från de andras streck och åk inte fast.',
      seenIt: 'Jag har sett det',
      seenWait: 'Väntar på att de andra ska titta.',
      peek: 'Håll: ditt kort',
      yourTurn: 'Din tur: rita vidare på bilden!',
      theirTurn: '{name} ritar',
      outOfInk: 'Bläcket är slut: draget tar slut.',
      undo: 'Ångra',
      youVoted: 'Du röstade på {name}. Väntar på de andra.',
      voteFor: 'Rösta på {name}',
      voteLead: 'Tryck på den du tror inte visste ordet.',
      tieLead: 'Lika: rösta igen, mellan {list}.',
      guessTitle: 'Du var ute och cyklar: gissa ordet!',
      guessLead: 'Kategori: {cat}. Rätt gissning ger dig en poäng.',
      yourGuess: 'Din gissning',
      guessIt: 'Gissa',
      noIdea: 'Jag har ingen aning',
      othersGuess: 'Cyklisten gissar ordet.',
      judgeLead: '{name} gissade ”{guess}”, och ordet var ”{word}”. Räknas det?',
      judgeWait: 'De andra bedömer din gissning.',
      thanks: 'Tack! Väntar på de andra.',
      yes: 'Ja', no: 'Nej',
      doesItCount: 'Räknas det?',
      plusPoints: '+{n} poäng',
      plusPoint1: '+1 poäng',
      pointsAll: '{n} poäng totalt',
      pointsAll1: '1 poäng totalt',
      youGotAway: 'Du kom undan!',
      youCaught: 'Du åkte fast!',
      theyGotAway: '{name} kom undan.',
      theyCaught: '{name} åkte fast.',
      youWon: 'Du vann!',
      placeIs: 'Plats {n} av {of}, med {s}',
      lostTitle: 'Kontakten bröts',
      badTitle: 'Länken fungerar inte',
      you: 'du',
      and: '{a} och {b}',
    },
  };

  const HELP = {
    en: [
      ['The game', `
        <p>A drawing game for 3 to 10 players. The big screen (a computer, best on a TV) shows the picture and the scores; each player draws on their own phone.</p>
        <p>Every round has a category and a word. Everyone sees the category; everyone but one sees the word. That one is <b>out cycling</b> (<i>ute och cyklar</i>, the Swedish for having no idea what is going on), and no one knows who it is.</p>`],
      ['Joining', `
        <p>Open this page on the computer that shows the game; it needs a camera. Each player scans the big screen’s code with the phone’s camera, which opens the game on the phone. The phone then shows a code of its own: hold it up to the computer’s camera. That is all: the phone is in.</p>
        <p>The phones talk to the computer directly over the Wi-Fi, so all must be on the same network. No server is used and nothing is sent anywhere else. Guest networks and some work or school networks keep devices apart; a home network works.</p>
        <p>The first player in starts the game from their phone, or anyone at the computer presses Start.</p>`],
      ['A round', `
        <ol>
          <li><b>Your card.</b> Hold your finger on the card on your phone to see the word, or that you are out cycling. Keep it to yourself.</li>
          <li><b>Drawing.</b> In turn, each player adds to the one picture with a little ink. Lift your finger and draw again while the ink lasts; Undo takes a line back. Everyone has the same number of turns. The one out cycling never draws first.</li>
          <li><b>Voting.</b> Everyone votes on their phone for who they think is out cycling. If two or more get the most votes, there is one more vote between them; a second tie means no one is caught.</li>
          <li><b>The guess.</b> Caught or not, the one out cycling guesses the word. If the guess is not the word itself, the others say on their phones whether it counts.</li>
        </ol>`],
      ['Points', `
        <ul>
          <li>Each player who knew the word and voted for the one out cycling: <b>1 point</b>.</li>
          <li>If the one out cycling was caught and guessed wrong: <b>1 more point</b> to everyone who knew the word.</li>
          <li>The one out cycling: <b>2 points</b> for getting away, <b>1 point</b> for guessing the word.</li>
        </ul>
        <p>Most points after the last round wins.</p>`],
      ['Hints', `
        <p>If you know the word, draw something that shows you know it, but not so much that the one out cycling can guess it.</p>
        <p>If you are out cycling, watch the others’ lines closely, and draw something that could belong to almost anything in the category.</p>`],
      ['If a phone loses contact', `
        <p>A phone that is locked, or leaves the page, loses contact after a few seconds. Scan the big screen’s code again (the big screen shows it when someone is away) and show the phone’s code to the camera: you are back with your points. While someone is away the game goes on: their turn can be skipped, and the votes are counted without them.</p>`],
      ['Settings', `
        <p>The gear button sets the number of rounds, the turns each player gets in a round, the ink a turn, the time a turn, which categories the words come from, and words of your own. The settings are kept on this computer.</p>`],
    ],
    sv: [
      ['Spelet', `
        <p>Ett ritspel för 3 till 10 spelare. Storskärmen (en dator, gärna kopplad till tv:n) visar bilden och poängen; var och en ritar på sin egen telefon.</p>
        <p>Varje runda har en kategori och ett ord. Alla ser kategorin; alla utom en ser ordet. Den som inte vet är <b>ute och cyklar</b>, och ingen vet vem det är.</p>`],
      ['Att vara med', `
        <p>Öppna sidan på datorn som visar spelet; den behöver en kamera. Varje spelare skannar storskärmens kod med telefonens kamera, och spelet öppnas på telefonen. Telefonen visar då en egen kod: håll upp den mot datorns kamera. Klart: telefonen är med.</p>
        <p>Telefonerna pratar med datorn direkt över wifi, så alla måste vara på samma nätverk. Ingen server används och inget skickas någon annanstans. Gästnätverk och en del jobb- och skolnätverk håller isär enheterna; ett hemnätverk fungerar.</p>
        <p>Den som kom med först startar spelet från sin telefon, eller så trycker någon vid datorn på Starta.</p>`],
      ['En runda', `
        <ol>
          <li><b>Ditt kort.</b> Håll fingret på kortet i telefonen för att se ordet, eller att du är ute och cyklar. Visa det inte för någon.</li>
          <li><b>Ritandet.</b> I tur och ordning ritar var och en vidare på samma bild, med lite bläck. Lyft fingret och rita igen så länge bläcket räcker; Ångra tar tillbaka ett streck. Alla får lika många drag. Den som är ute och cyklar ritar aldrig först.</li>
          <li><b>Rösterna.</b> Alla röstar på telefonen på den de tror är ute och cyklar. Får flera flest röster röstar ni en gång till mellan dem; blir det lika igen åker ingen fast.</li>
          <li><b>Gissningen.</b> Fast eller inte, den som var ute och cyklar gissar ordet. Är gissningen inte precis ordet säger de andra på telefonerna om den räknas.</li>
        </ol>`],
      ['Poäng', `
        <ul>
          <li>Var och en som visste ordet och röstade på den som var ute och cyklar: <b>1 poäng</b>.</li>
          <li>Åkte den som var ute och cyklar fast och gissade fel: <b>1 poäng till</b> åt alla som visste ordet.</li>
          <li>Den som var ute och cyklar: <b>2 poäng</b> för att komma undan, <b>1 poäng</b> för rätt ord.</li>
        </ul>
        <p>Flest poäng efter sista rundan vinner.</p>`],
      ['Tips', `
        <p>Vet du ordet: rita något som visar att du vet, men inte så mycket att den som cyklar kan gissa det.</p>
        <p>Är du ute och cyklar: titta noga på de andras streck, och rita något som kan höra till nästan vad som helst i kategorin.</p>`],
      ['Om en telefon tappar kontakten', `
        <p>En telefon som låses, eller lämnar sidan, tappar kontakten efter några sekunder. Skanna storskärmens kod igen (storskärmen visar den när någon är borta) och visa telefonens kod för kameran: då är du tillbaka med dina poäng. Spelet fortsätter medan någon är borta: deras drag kan hoppas över, och rösterna räknas utan dem.</p>`],
      ['Inställningar', `
        <p>Kugghjulet ställer in antalet rundor, hur många drag var och en får i en runda, bläcket och tiden per drag, vilka kategorier orden kommer från, och egna ord. Inställningarna sparas på datorn.</p>`],
    ],
  };

  let lang = root.lang === 'sv' ? 'sv' : 'en';

  function t(key, vars) {
    let s = (WORDS[lang] && WORDS[lang][key]) != null ? WORDS[lang][key] : (WORDS.en[key] != null ? WORDS.en[key] : key);
    if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
    return s;
  }

  function listText(names) {
    if (names.length <= 1) return names.join('');
    return t('and', { a: names.slice(0, -1).join(', '), b: names[names.length - 1] });
  }

  function applyWords() {
    root.lang = lang;
    document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t(el.getAttribute('data-t')); });
    document.querySelectorAll('[data-t-label]').forEach((el) => {
      const s = t(el.getAttribute('data-t-label'));
      el.setAttribute('aria-label', s);
      if (el.hasAttribute('title')) el.title = s;
    });
  }

  /* ── Small helpers ───────────────────────────────────────────────────── */

  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'style') e.setAttribute('style', v);
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(String(k)));
    return e;
  }

  function loadStore(key) {
    try { return JSON.parse(localStorage.getItem(key) || 'null') || {}; } catch (e) { return {}; }
  }

  function saveStore(key, v) {
    try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* for this visit only */ }
  }

  function randomId() {
    const b = new Uint8Array(9);
    crypto.getRandomValues(b);
    return N.b64encode(b);
  }

  function say(text) {
    const s = byId('cy-say');
    if (s) s.textContent = text;
  }

  // A player's face: their drawing in their colour, or their initial.
  function face(p, avatars, size) {
    const box = el('span', { class: 'cy-face', style: `--c:${p.color};width:${size}px;height:${size}px;font-size:${Math.round(size * 0.5)}px` });
    const strokes = avatars && avatars[p.id];
    if (strokes && strokes.length) {
      const c = el('canvas', { 'aria-hidden': 'true' });
      B.fit(c, size, size);
      B.paint(c, strokes, null, { colour: p.color, width: 34 });
      box.append(c);
    } else box.append(el('span', { class: 'cy-initial', text: (p.name || '?').slice(0, 1).toUpperCase() }));
    return box;
  }

  function dot(color) {
    return el('span', { class: 'cy-dot', style: `--c:${color}` });
  }

  /* ══ THE BIG SCREEN ═════════════════════════════════════════════════ */

  const tv = {
    m: null,
    host: null,
    links: new Map(),       // player id -> link
    avatars: {},            // player id -> strokes
    settings: null,
    paused: false,
    pausedLeft: null,
    inkTimer: null,
    clock: null,
    sendQueued: false,
    lastSay: '',
    gallery: [],
    camState: 'off',        // off | starting | on | denied | none
    camNote: '',
    camNoteKind: '',
    cam: null,
    joinUrl: '',
    rotateTimer: null,
    boardSize: 0,
    paintQueued: false,
    recent: [],
  };

  function tvSettings() {
    const s = loadStore(STORE);
    const d = G.DEFAULTS;
    const x = s.settings || {};
    const pickNum = (v, list, def) => (list.includes(v) ? v : def);
    return {
      rounds: pickNum(x.rounds, [3, 4, 5, 6, 8, 10], d.rounds),
      turns: pickNum(x.turns, [1, 2, 3], d.turns),
      ink: ['little', 'some', 'lots'].includes(x.ink) ? x.ink : d.ink,
      timer: pickNum(x.timer, [0, 20, 30, 45, 60, 90], d.timer),
      cats: Array.isArray(x.cats) ? x.cats.filter((id) => W.CATS.some((c) => c.id === id)) : null,
      custom: typeof x.custom === 'string' ? x.custom.slice(0, 6000) : '',
    };
  }

  function saveTv() {
    const s = loadStore(STORE);
    s.lang = lang;
    s.settings = tv.settings;
    s.recent = tv.recent.slice(-120);
    saveStore(STORE, s);
  }

  function joinBase() {
    if (CY.test.base) return CY.test.base;
    const l = location;
    const loop = /^(localhost|127\.|\[::1\]|::1)/.test(l.hostname);
    if ((l.protocol === 'https:' || l.protocol === 'http:') && !loop) return l.origin + l.pathname;
    return CANONICAL;
  }

  function startTv() {
    byId('cy-ph').hidden = true;
    byId('cy-tv').hidden = false;
    tv.settings = tvSettings();
    tv.recent = Array.isArray(loadStore(STORE).recent) ? loadStore(STORE).recent : [];
    tv.m = G.createMatch({ seed: CY.test.seed || ((Math.random() * 2 ** 32) >>> 0), settings: tv.settings });
    tv.m.settings.lang = lang;
    tv.host = new N.Host({ onOffer: showOffer });
    tv.host.fresh();
    tv.rotateTimer = setInterval(() => { if (tv.m.phase === 'lobby' || offlineCount() > 0) tv.host.fresh(); }, ROTATE_MS);
    tv.clock = setInterval(tvTick, 200);
    wireTv();
    renderTv();
    // a camera allowed before starts by itself
    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions.query({ name: 'camera' }).then((p) => { if (p.state === 'granted') camStart(); }).catch(() => {});
    }
    new ResizeObserver(() => sizeBoard()).observe(byId('cy-boardwrap'));
    window.addEventListener('beforeunload', (e) => {
      if (tv.m.phase !== 'lobby' || tv.links.size) { e.preventDefault(); e.returnValue = ''; }
    });
  }

  /* ── Offers and the QR code ──────────────────────────────────────────── */

  function showOffer(entry) {
    tv.joinUrl = joinBase() + '#j=' + entry.packed;
    const qr = CY_QR.encode(tv.joinUrl, { level: 'M' });
    const svg = CY_QR.svg(qr, { border: 3, label: t('step1') });
    byId('cy-qr').innerHTML = svg;
    byId('cy-qr2').innerHTML = svg;
    byId('cy-qr').dataset.num = entry.num;
    byId('cy-qrnote').textContent = t('qrNote');
  }

  function offlineCount() {
    return tv.m.players.filter((p) => !p.online).length;
  }

  /* ── The camera ──────────────────────────────────────────────────────── */

  const cam = {
    stream: null,
    detector: null,
    jsqr: null,
    loopTimer: null,
    busy: false,
    last: '',
    lastAt: 0,
    canvas: null,
  };

  async function camStart() {
    if (tv.camState === 'on' || tv.camState === 'starting') return;
    tv.camState = 'starting';
    camNote(t('camStarting'));
    renderCam();
    const md = navigator.mediaDevices;
    if (!md || !md.getUserMedia) { tv.camState = 'none'; camNote(t('camNone'), 'bad'); renderCam(); return; }
    try {
      cam.stream = await md.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    } catch (e) {
      tv.camState = e && (e.name === 'NotFoundError' || e.name === 'OverconstrainedError') ? 'none' : 'denied';
      camNote(t(tv.camState === 'none' ? 'camNone' : 'camDenied'), 'bad');
      renderCam();
      return;
    }
    const v = byId('cy-video');
    v.srcObject = cam.stream;
    try { await v.play(); } catch (e) { /* plays when it can */ }
    tv.camState = 'on';
    camNote(t('camReady'));
    renderCam();
    // with the camera allowed, the browser offers its real address on the
    // network rather than a .local name: a new offer, easier to reach
    tv.host.fresh();
    camLoop();
  }

  function camStop() {
    clearTimeout(cam.loopTimer);
    cam.loopTimer = null;
    if (cam.stream) cam.stream.getTracks().forEach((tr) => tr.stop());
    cam.stream = null;
    const v = byId('cy-video');
    v.srcObject = null;
    if (tv.camState === 'on' || tv.camState === 'starting') tv.camState = 'off';
    renderCam();
  }

  function camNote(text, kind) {
    tv.camNote = text;
    tv.camNoteKind = kind || '';
    const n = byId('cy-camnote');
    n.textContent = text;
    n.dataset.kind = kind || '';
  }

  async function detector() {
    if (cam.detector || cam.jsqr) return true;
    if (typeof BarcodeDetector !== 'undefined' && !CY.test.noDetector) {
      try {
        const f = await BarcodeDetector.getSupportedFormats();
        if (f.includes('qr_code')) { cam.detector = new BarcodeDetector({ formats: ['qr_code'] }); return true; }
      } catch (e) { /* fall back */ }
    }
    if (typeof jsQR === 'undefined') {
      await new Promise((resolve) => {
        const s = document.createElement('script');
        s.src = './vendors/js/jsQR-1.4.0.js';
        s.onload = resolve;
        s.onerror = resolve;
        document.head.append(s);
      });
    }
    if (typeof jsQR !== 'undefined') { cam.jsqr = jsQR; return true; }
    return false;
  }

  async function camLoop() {
    clearTimeout(cam.loopTimer);
    if (tv.camState !== 'on') return;
    const v = byId('cy-video');
    try {
      if (v.readyState >= 2 && v.videoWidth && await detector()) {
        let text = null;
        if (cam.detector) {
          const r = await cam.detector.detect(v);
          if (r && r.length) text = r.map((x) => x.rawValue).find((x) => x && !/^https?:/i.test(x)) || null;
        } else if (cam.jsqr) {
          const scale = Math.min(1, 800 / v.videoWidth);
          const w = Math.round(v.videoWidth * scale);
          const h = Math.round(v.videoHeight * scale);
          if (!cam.canvas) cam.canvas = document.createElement('canvas');
          cam.canvas.width = w;
          cam.canvas.height = h;
          const ctx = cam.canvas.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(v, 0, 0, w, h);
          const r = cam.jsqr(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
          if (r && r.data && !/^https?:/i.test(r.data)) text = r.data;
        }
        if (text) await readCode(text);
      }
    } catch (e) { /* a frame that could not be read */ }
    cam.loopTimer = setTimeout(camLoop, cam.detector ? 150 : 250);
  }

  // A code read off a phone (or handed over by a test).
  async function readCode(text) {
    const now = Date.now();
    if (text === cam.last && now - cam.lastAt < 6000) return;
    cam.last = text;
    cam.lastAt = now;
    let a;
    try { a = N.unpack(text); } catch (e) { return; }
    if (a.kind !== 'a') return;
    camNote(t('camGot'), 'busy');
    const r = await tv.host.accept(text);
    if (r.ok) {
      wireLink(r.link);
      return;
    }
    const why = { 'too old': 'camOld', taken: 'camTaken', 'another room': 'camOther', 'no contact': 'camNoContact', refused: 'camNoContact' }[r.why];
    if (r.why === 'again') return;
    camNote(t(why || 'camOld'), 'bad');
  }

  function renderCam() {
    const on = tv.camState === 'on';
    byId('cy-camview').hidden = !on && tv.camState !== 'starting';
    byId('cy-camon').hidden = on || tv.camState === 'starting';
    const n = byId('cy-camnote');
    if (!tv.camNote && !on) n.textContent = t('camWhy');
    byId('cy-cam').dataset.state = tv.camState;
  }

  /* ── Phones: messages in ─────────────────────────────────────────────── */

  function wireLink(link) {
    link.pid = null;
    link.onmessage = (msg) => fromPhone(link, msg);
    link.onclose = () => {
      if (link.pid && tv.links.get(link.pid) === link) {
        tv.links.delete(link.pid);
        G.leave(tv.m, link.pid, Date.now());
        if (tv.m.phase === 'lobby') delete tv.avatars[link.pid];
        afterChange();
      }
    };
  }

  function fromPhone(link, msg) {
    const m = tv.m;
    if (msg.t === 'hi') {
      const pid = typeof msg.pid === 'string' ? msg.pid.slice(0, 24) : randomId();
      const old = tv.links.get(pid);
      if (old && old !== link) { old.pid = null; old.close('replaced'); }
      const r = G.join(m, { id: pid, name: msg.name, color: msg.color, avatar: msg.avatar, ready: !!msg.ready });
      if (!r.ok) {
        link.send({ t: 'no', why: r.why });
        camNote(t(r.why === 'full' ? 'camFull' : 'camStarted'), 'bad');
        setTimeout(() => link.close('refused'), 1500);
        return;
      }
      link.pid = pid;
      tv.links.set(pid, link);
      if (!r.back && msg.avatar) tv.avatars[pid] = G.player(m, pid).avatar;
      else if (r.back && msg.avatar && !tv.avatars[pid]) tv.avatars[pid] = G.player(m, pid).avatar;
      const p = G.player(m, pid);
      camNote(p.name ? t(r.back ? 'camBack' : 'camWelcome', { name: p.name }) : t('camPhoneIn'), 'good');
      link.send({ t: 'welcome', pid, back: r.back, colours: G.COLOURS });
      // the others' faces, and this one's to the others
      for (const [id, a] of Object.entries(tv.avatars)) if (id !== pid) link.send({ t: 'av', id, a });
      if (tv.avatars[pid]) broadcast({ t: 'av', id: pid, a: tv.avatars[pid] }, pid);
      if (m.cur) for (const msg of picMessages()) link.send(msg);
      afterChange();
      return;
    }
    const pid = link.pid;
    if (!pid) return;
    let changed = false;
    switch (msg.t) {
      case 'me': {
        const before = G.player(m, pid).name;
        changed = G.profile(m, pid, { name: msg.name, color: msg.color, avatar: msg.avatar, ready: msg.ready });
        const named = G.player(m, pid).name;
        if (m.phase === 'lobby' && named && named !== before) camNote(t('camWelcome', { name: named }), 'good');
        if (msg.avatar !== undefined) {
          tv.avatars[pid] = G.player(m, pid).avatar;
          broadcast({ t: 'av', id: pid, a: tv.avatars[pid] }, pid);
        }
        break;
      }
      case 'start':
        if (isVip(pid)) changed = tvStart();
        break;
      case 'next':
        if (isVip(pid)) changed = tvNext();
        break;
      case 'again':
        if (isVip(pid)) changed = tvAgain();
        break;
      case 'seen':
        changed = G.seen(m, pid, Date.now());
        break;
      case 'sb': {
        const kept = G.strokeBegin(m, pid, msg.x, msg.y);
        if (kept) { broadcast({ t: 'sb', id: pid, x: kept[0], y: kept[1] }, pid); paintSoon(); changed = 'ink'; }
        break;
      }
      case 'sm': {
        const kept = G.strokeMore(m, pid, msg.p);
        if (kept.length) { broadcast({ t: 'sm', id: pid, p: kept }, pid); paintSoon(); changed = 'ink'; }
        break;
      }
      case 'se':
        if (G.strokeEnd(m, pid)) {
          broadcast({ t: 'se', id: pid }, pid);
          if (m.cur.ink <= 0) inkOut(pid);
          changed = 'ink';
        }
        break;
      case 'undo':
        if (G.undo(m, pid)) {
          broadcast({ t: 'un', id: pid }, pid);
          clearTimeout(tv.inkTimer);
          paintSoon();
          changed = true;
        }
        break;
      case 'done':
        if (G.endTurn(m, pid, 'done', Date.now())) { clearTimeout(tv.inkTimer); changed = true; }
        break;
      case 'vote':
        changed = G.vote(m, pid, msg.id);
        break;
      case 'guess':
        changed = G.makeGuess(m, pid, msg.text);
        break;
      case 'judge':
        changed = G.judge(m, pid, msg.yes);
        break;
      default:
        break;
    }
    if (changed === 'ink') { renderTurnSoon(); sendSoon(); }
    else if (changed) afterChange();
  }

  // Out of ink: the turn ends a moment after the finger lifts, unless the
  // player takes a line back.
  function inkOut(pid) {
    clearTimeout(tv.inkTimer);
    const turn = tv.m.cur.turn;
    tv.inkTimer = setTimeout(() => {
      const c = tv.m.cur;
      if (tv.m.phase === 'draw' && c && c.turn === turn && c.who === pid && c.ink <= 0 && !c.drawing) {
        G.endTurn(tv.m, pid, 'ink', Date.now());
        afterChange();
      }
    }, INK_GRACE_MS);
  }

  function isVip(pid) {
    const first = tv.m.players.find((p) => p.online);
    return !!first && first.id === pid;
  }

  /* ── Phones: views out ───────────────────────────────────────────────── */

  function broadcast(msg, except) {
    for (const [id, link] of tv.links) if (id !== except) link.send(msg);
  }

  function sendSoon() {
    if (tv.sendQueued) return;
    tv.sendQueued = true;
    setTimeout(() => {
      tv.sendQueued = false;
      sendViews();
    }, 30);
  }

  function sendViews() {
    const now = Date.now();
    for (const [id, link] of tv.links) {
      const v = G.phoneView(tv.m, id, now);
      v.lang = lang;
      v.vip = isVip(id);
      v.paused = tv.paused;
      if (tv.paused && tv.pausedLeft != null) v.left = tv.pausedLeft;
      link.send({ t: 'v', v });
    }
  }

  // After anything that changed the match: what happened, a sync of the
  // picture where a turn ended, the views, the screen.
  function afterChange() {
    const m = tv.m;
    const events = m.events.splice(0);
    let pic = false;
    for (const e of events) {
      if (e.type === 'turnEnd' || e.type === 'round' || e.type === 'vote') pic = true;
      if (e.type === 'turnEnd') clearTimeout(tv.inkTimer);
      if (e.type === 'result') keepPicture();
    }
    if (pic) for (const msg of picMessages()) broadcast(msg);
    sendViews();
    renderTv();
  }

  // The whole picture, to set a phone's board right: in parts of at most
  // 48 KB, as a channel may refuse a longer message (Safari's limit is
  // 64 KB). The first part says to start afresh, the others add to it.
  function picMessages() {
    const out = [];
    let part = [];
    let size = 0;
    for (const st of G.strokesOf(tv.m)) {
      const n = st.pts.length * 5 + 40;
      if (part.length && size + n > 48000) {
        out.push({ t: out.length ? 'pic+' : 'pic', s: part });
        part = [];
        size = 0;
      }
      part.push(st);
      size += n;
    }
    out.push({ t: out.length ? 'pic+' : 'pic', s: part });
    return out;
  }

  function keepPicture() {
    const h = tv.m.history[tv.m.history.length - 1];
    if (!h) return;
    const colours = {};
    const names = {};
    tv.m.players.forEach((p) => { colours[p.id] = p.color; names[p.id] = p.name; });
    tv.gallery.push({ n: h.n, word: h.word, cat: tv.m.cur.cat, cyclist: names[h.cyclist] || '', strokes: h.strokes, colours });
    tv.recent.push(G.fold(h.word));
    saveTv();
  }

  function tvTick() {
    const m = tv.m;
    if (m.phase === 'draw' && !tv.paused) {
      if (G.tick(m, Date.now())) { afterChange(); return; }
      renderTurnSoon();
    }
  }

  /* ── Host actions ────────────────────────────────────────────────────── */

  function picker() {
    const s = tv.settings;
    return W.picker(lang, s.cats, s.custom, tv.recent, G.fold);
  }

  function tvStart() {
    const m = tv.m;
    if (m.phase !== 'lobby') return false;
    const c = G.canStart(m);
    if (!c.ok) {
      byId('cy-note').textContent = t('needMore', { n: G.MIN_PLAYERS });
      return false;
    }
    // a player still choosing a name gets one
    m.players.forEach((p, k) => { if (!p.name) G.profile(m, p.id, { name: (lang === 'sv' ? 'Spelare ' : 'Player ') + (k + 1) }); });
    m.settings = Object.assign({}, tv.settings, { lang });
    tv.gallery = [];
    tv.paused = false;
    const r = G.start(m, picker());
    if (!r.ok) {
      byId('cy-note').textContent = r.why === 'words' ? t('needCat') : t('needMore', { n: G.MIN_PLAYERS });
      return false;
    }
    byId('cy-note').textContent = '';
    camStop();
    afterChange();
    return true;
  }

  function tvNext() {
    const m = tv.m;
    if (m.phase !== 'result') return false;
    G.next(m, picker());
    afterChange();
    return true;
  }

  function tvAgain() {
    const m = tv.m;
    if (m.phase !== 'final') return false;
    G.toLobby(m);
    for (const id of Object.keys(tv.avatars)) if (!G.player(m, id)) delete tv.avatars[id];
    tvStart();
    return true;
  }

  function tvToLobby() {
    G.toLobby(tv.m);
    tv.paused = false;
    afterChange();
    tv.host.fresh();
    camStart();
  }

  function tvSkip() {
    const m = tv.m;
    G.settle(m, true, Date.now());
    afterChange();
  }

  function setPause(on) {
    const c = tv.m.cur;
    if (on === tv.paused) return;
    tv.paused = on;
    if (c && c.deadline != null) {
      if (on) tv.pausedLeft = Math.max(0, c.deadline - Date.now());
      else c.deadline = Date.now() + (tv.pausedLeft || 0);
    }
    if (!on) tv.pausedLeft = null;
    sendViews();
    renderTv();
  }

  /* ── Drawing the big screen ──────────────────────────────────────────── */

  function playerById(id) {
    return G.player(tv.m, id) || { id, name: '?', color: '#888' };
  }

  function nameOf(id) {
    return playerById(id).name || '?';
  }

  function renderTv() {
    const m = tv.m;
    const inGame = m.phase !== 'lobby';
    root.classList.toggle('cy-playing', inGame);
    byId('cy-lobby').hidden = inGame;
    byId('cy-game').hidden = !inGame;
    byId('cy-pausebtn').hidden = m.phase !== 'draw' || !m.settings.timer;
    byId('cy-pausebtn').setAttribute('aria-pressed', tv.paused ? 'true' : 'false');
    const status = byId('cy-status');
    if (!inGame) status.textContent = '';
    else if (m.phase === 'final') status.textContent = '';
    else status.textContent = t('round', { n: m.round, of: m.settings.rounds }) + ' · ' + t('categoryIs', { cat: m.cur ? m.cur.cat : '' });
    if (inGame) {
      renderScores();
      renderTurn();
      renderOver();
      paintSoon();
      const away = offlineCount() > 0 && m.phase !== 'final';
      byId('cy-letin').hidden = !away;
      if (!away && !byId('cy-rejoin').hidden) closeRejoin();
    } else {
      renderLobby();
      if (!byId('cy-rejoin').hidden) closeRejoin();
    }
    renderCam();
    const line = byId('cy-status').textContent;
    if (line && line !== tv.lastSay) { tv.lastSay = line; say(line); }
  }

  function renderLobby() {
    const m = tv.m;
    const list = byId('cy-plist');
    list.textContent = '';
    m.players.forEach((p, k) => {
      const li = el('li', { class: 'cy-pl' + (p.online ? '' : ' cy-off') },
        face(p, tv.avatars, 44),
        el('span', { class: 'cy-pl-who' },
          el('span', { class: 'cy-pl-name', text: p.name || t('choosing') }),
          k === 0 ? el('span', { class: 'cy-pl-vip', text: t('vip') }) : null),
        el('button', {
          type: 'button', class: 'cy-iconbtn cy-pl-x', 'aria-label': t('remove', { name: p.name || '?' }), title: t('remove', { name: p.name || '?' }),
          onclick: () => removePlayer(p.id),
        }, '✕'));
      li.style.setProperty('--c', p.color);
      list.append(li);
    });
    byId('cy-empty').hidden = m.players.length > 0;
    byId('cy-count').textContent = m.players.length ? t('count', { n: m.players.length, max: G.MAX_PLAYERS }) : '';
    const s = tv.settings;
    byId('cy-setsum').textContent = t('setSummary', {
      rounds: s.rounds, turns: s.turns === 1 ? t('turnsEach1') : t('turnsEach', { n: s.turns }), ink: t('inkWord_' + s.ink), time: s.timer ? t('timeEach', { s: s.timer }) : t('timeNone'),
    });
    const ok = G.canStart(m).ok;
    byId('cy-start').disabled = !ok;
    if (ok && byId('cy-note').textContent === t('needMore', { n: G.MIN_PLAYERS })) byId('cy-note').textContent = '';
    if (!ok && m.players.length) byId('cy-note').textContent = t('needMore', { n: G.MIN_PLAYERS });
  }

  function removePlayer(id) {
    const link = tv.links.get(id);
    if (link) { link.send({ t: 'no', why: 'removed' }); link.close('removed'); }
    tv.links.delete(id);
    G.leave(tv.m, id, Date.now());
    delete tv.avatars[id];
    afterChange();
  }

  function renderScores() {
    const m = tv.m;
    const c = m.cur;
    const ol = byId('cy-score');
    ol.textContent = '';
    const order = m.players.slice().sort((a, b) => b.score - a.score);
    for (const p of order) {
      const marks = [];
      if (!p.online) marks.push(el('span', { class: 'cy-mark cy-mark-off', text: t('away') }));
      if (c && m.phase === 'reveal' && c.seen[p.id]) marks.push(el('span', { class: 'cy-mark', text: '✓' }));
      if (c && m.phase === 'vote' && c.votes[p.id]) marks.push(el('span', { class: 'cy-mark', text: '✓' }));
      if (c && m.phase === 'judge' && p.id in c.judges) marks.push(el('span', { class: 'cy-mark', text: '✓' }));
      if (c && (m.phase === 'result' || m.phase === 'final') && c.cyclist === p.id) marks.push(bikeIcon('cy-mark-bike'));
      const gain = c && m.phase === 'result' && c.points ? c.points[p.id] : null;
      const li = el('li', { class: 'cy-sc' + (c && c.who === p.id && m.phase === 'draw' ? ' cy-now' : '') + (p.online ? '' : ' cy-off') },
        face(p, tv.avatars, 40),
        el('span', { class: 'cy-sc-name', text: p.name }),
        el('span', { class: 'cy-sc-marks' }, marks),
        gain ? el('span', { class: 'cy-gain', text: '+' + gain }) : null,
        el('span', { class: 'cy-sc-pts', text: String(p.score) }));
      li.style.setProperty('--c', p.color);
      ol.append(li);
    }
  }

  function bikeIcon(cls) {
    const s = document.createElementNS(SVGNS, 'svg');
    s.setAttribute('viewBox', '0 0 48 30');
    s.setAttribute('class', 'cy-bike ' + (cls || ''));
    s.setAttribute('aria-label', t('wasCyclist'));
    s.setAttribute('role', 'img');
    s.innerHTML = '<circle cx="10" cy="20" r="8"/><circle cx="38" cy="20" r="8"/><path d="M10 20l8-12h13l7 12M18 8l6 12h-14M31 8l-2-5h-5M24 20l7-12"/>';
    return s;
  }

  let turnQueued = false;
  function renderTurnSoon() {
    if (turnQueued) return;
    turnQueued = true;
    requestAnimationFrame(() => { turnQueued = false; renderTurn(); });
  }

  function inkBar(left, full) {
    const pct = full > 0 ? Math.max(0, Math.min(100, (left / full) * 100)) : 0;
    const bar = el('div', { class: 'cy-ink', role: 'meter', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(pct)), 'aria-label': t('ink') },
      el('span', { class: 'cy-ink-fill', style: `width:${pct}%` }));
    return bar;
  }

  function chips(ids, marked) {
    return el('ul', { class: 'cy-chips' }, ids.map((id) => {
      const p = playerById(id);
      const li = el('li', { class: 'cy-chip' + (marked && marked.includes(id) ? ' cy-chip-done' : '') + (p.online ? '' : ' cy-off') }, dot(p.color), p.name);
      return li;
    }));
  }

  function renderTurn() {
    const m = tv.m;
    const c = m.cur;
    const box = byId('cy-turn');
    box.textContent = '';
    box.style.removeProperty('--c');
    if (!c) return;
    const now = Date.now();
    if (m.phase === 'reveal') {
      const missing = c.ids.filter((id) => !c.seen[id]);
      box.append(el('h2', { text: t('revealTitle') }), el('p', { text: t('revealText') }), chips(c.ids, Object.keys(c.seen)));
      if (missing.length) box.append(el('button', { type: 'button', class: 'cy-linkbtn', text: t('goOn'), onclick: tvSkip }));
    } else if (m.phase === 'draw') {
      const p = playerById(c.who);
      const left = tv.paused ? tv.pausedLeft : (c.deadline != null ? Math.max(0, c.deadline - now) : null);
      const head = el('div', { class: 'cy-now-head' }, face(p, tv.avatars, 64), el('h2', { text: t('drawsNow', { name: p.name }) }));
      box.style.setProperty('--c', p.color);
      box.append(head, el('p', { class: 'cy-sub', text: t('turnOf', { n: c.turn + 1, of: c.turns }) }));
      box.append(el('div', { class: 'cy-inkrow' }, el('span', { text: t('ink') }), inkBar(c.ink, c.inkFull)));
      if (left != null) {
        const s = Math.ceil(left / 1000);
        box.append(el('p', { class: 'cy-clock' + (s <= 5 ? ' cy-hurry' : ''), text: tv.paused ? t('paused') : t('timeLeft', { s }) }));
      }
      const nextId = c.turn + 1 < c.turns ? c.order[(c.turn + 1) % c.order.length] : null;
      if (nextId) box.append(el('p', { class: 'cy-sub', text: t('nextUp', { name: nameOf(nextId) }) }));
      box.append(el('ol', { class: 'cy-order' }, c.order.map((id) => {
        const q = playerById(id);
        return el('li', { class: id === c.who ? 'cy-order-now' : '', style: `--c:${q.color}`, title: q.name }, dot(q.color));
      })));
      box.append(el('button', { type: 'button', class: 'cy-linkbtn', text: t('skipTurn'), onclick: tvSkip }));
    } else if (m.phase === 'vote') {
      if (c.ballot === 2) box.append(el('h2', { text: t('tieTitle') }), el('p', { text: t('tieText', { list: listText(c.among.map(nameOf)) }) }));
      else box.append(el('h2', { text: t('voteTitle') }), el('p', { text: t('voteText') }));
      const voters = c.ids.filter((id) => playerById(id).online || id in c.votes);
      box.append(el('p', { class: 'cy-sub', text: t('votedCount', { n: Object.keys(c.votes).length, of: voters.length }) }), chips(c.ids, Object.keys(c.votes)));
      if (Object.keys(c.votes).length < c.ids.length) box.append(el('button', { type: 'button', class: 'cy-linkbtn', text: t('goOn'), onclick: tvSkip }));
    } else if (m.phase === 'guess' || m.phase === 'judge') {
      box.append(tallyBox());
      if (m.phase === 'guess') {
        box.append(el('p', { class: 'cy-big', text: t('guessing') }));
        box.append(el('button', { type: 'button', class: 'cy-linkbtn', text: t('goOn'), onclick: tvSkip }));
      } else {
        box.append(el('h2', { text: t('judgeTitle') }),
          el('p', { text: t('judgeText', { name: nameOf(c.cyclist), guess: c.guess, word: c.word }) }),
          el('p', { class: 'cy-sub', text: t('judgeHow') }),
          chips(c.ids.filter((id) => id !== c.cyclist), Object.keys(c.judges)));
        box.append(el('button', { type: 'button', class: 'cy-linkbtn', text: t('goOn'), onclick: tvSkip }));
      }
    } else if (m.phase === 'result') {
      box.append(tallyBox());
    }
    if (m.phase !== 'final') {
      box.append(el('button', { type: 'button', class: 'cy-linkbtn cy-endgame', text: t('endGame'), onclick: () => { if (confirm(t('endConfirm'))) tvToLobby(); } }));
    }
  }

  function tallyBox() {
    const c = tv.m.cur;
    const tally = c.tally || {};
    // those who had votes: with ten players a bar for each would push the
    // judging off a 720 px screen
    const ids = Object.keys(tally).filter((id) => tally[id] > 0).sort((a, b) => tally[b] - tally[a]);
    const most = Math.max(1, ...Object.values(tally));
    const wrap = el('div', { class: 'cy-tally' });
    wrap.append(el('p', { class: 'cy-sub', text: c.accused ? t('votesFell', { name: nameOf(c.accused) }) : t('noOneOut') }));
    const ul = el('ul', { class: 'cy-bars' });
    for (const id of ids) {
      const p = playerById(id);
      const voters = Object.entries(c.votes).filter(([, v]) => v === id).map(([k]) => playerById(k));
      ul.append(el('li', { class: 'cy-barrow', style: `--c:${p.color}` },
        el('span', { class: 'cy-bar-name', text: p.name }),
        el('span', { class: 'cy-barbox' }, el('span', { class: 'cy-barfill', style: `width:${(tally[id] / most) * 100}%` })),
        el('span', { class: 'cy-bar-n', text: String(tally[id]) }),
        el('span', { class: 'cy-bar-voters' }, voters.map((q) => dot(q.color)))));
    }
    wrap.append(ul);
    return wrap;
  }

  // Cards over the picture: the result of a round, the end of the match.
  function renderOver() {
    const m = tv.m;
    const c = m.cur;
    const over = byId('cy-over');
    over.textContent = '';
    over.className = 'cy-over';
    if (m.phase === 'result' && c) {
      over.classList.add('cy-over-result');
      const who = nameOf(c.cyclist);
      const card = el('div', { class: 'cy-card cy-result' },
        el('div', { class: 'cy-result-head' }, bikeIcon('cy-result-bike'), el('h2', { text: t(c.caught ? 'caughtTitle' : 'escapedTitle', { name: who }) })),
        el('p', { class: 'cy-result-word', text: t('theWord', { word: c.word }) }),
        el('p', { text: c.guess ? t(c.right ? (c.exact ? 'guessRight' : 'guessCounted') : 'guessWrong', { name: who, guess: c.guess }) : t('guessNone', { name: who }) }),
        el('ul', { class: 'cy-gains' }, c.ids.filter((id) => c.points[id] > 0).map((id) => {
          const p = playerById(id);
          return el('li', { style: `--c:${p.color}` }, dot(p.color), p.name, el('b', { text: ' +' + c.points[id] }));
        })),
        el('button', { type: 'button', class: 'cy-btn cy-go', id: 'cy-next', text: t(m.round >= m.settings.rounds ? 'toFinal' : 'nextRound'), onclick: () => tvNext() }));
      over.append(card);
    } else if (m.phase === 'final') {
      over.classList.add('cy-over-final');
      const st = G.standings(m);
      const top = st.filter((e) => e.place === 1);
      const card = el('div', { class: 'cy-card cy-final' },
        el('h2', { text: top.length === 1 ? t('finalTitle', { name: top[0].name }) : t('finalShared', { names: listText(top.map((e) => e.name)) }) }),
        el('ol', { class: 'cy-standings' }, st.map((e) => {
          const p = playerById(e.id);
          const li = el('li', { style: `--c:${e.color}` }, el('span', { class: 'cy-place', text: String(e.place) }), face(p, tv.avatars, 36),
            el('span', { class: 'cy-st-name', text: e.name }), el('span', { class: 'cy-st-pts', text: e.score === 1 ? t('pointsOne') : t('pointsMany', { n: e.score }) }));
          return li;
        })),
        galleryBox(),
        el('div', { class: 'cy-final-btns' },
          el('button', { type: 'button', class: 'cy-btn cy-go', id: 'cy-again', text: t('playAgain'), onclick: () => tvAgain() }),
          el('button', { type: 'button', class: 'cy-btn', id: 'cy-newplayers', text: t('newPlayers'), onclick: () => tvToLobby() }),
          el('button', { type: 'button', class: 'cy-btn', id: 'cy-savepics', text: t('savePics'), onclick: () => savePictures() })));
      over.append(card);
    }
  }

  function galleryBox() {
    const box = el('div', { class: 'cy-gallery' });
    for (const g of tv.gallery) {
      const cv = el('canvas', { role: 'img', 'aria-label': t('picOf', { n: g.n, word: g.word }) });
      B.fit(cv, 150, 150);
      B.paint(cv, g.strokes, (id) => g.colours[id] || '#333');
      box.append(el('figure', {}, cv, el('figcaption', {}, el('b', { text: g.word }), el('span', { text: t('picBy', { name: g.cyclist }) }))));
    }
    return box;
  }

  // All the match's pictures in one PNG, with their words and cyclists.
  function savePictures() {
    const list = tv.gallery;
    if (!list.length) return;
    const cell = 420;
    const capH = 70;
    const cols = Math.min(3, list.length);
    const rows = Math.ceil(list.length / cols);
    const c = document.createElement('canvas');
    c.width = cols * cell + (cols + 1) * 20;
    c.height = rows * (cell + capH) + (rows + 1) * 20;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#f3efe7';
    ctx.fillRect(0, 0, c.width, c.height);
    list.forEach((g, k) => {
      const x = 20 + (k % cols) * (cell + 20);
      const y = 20 + Math.floor(k / cols) * (cell + capH + 20);
      const pic = document.createElement('canvas');
      pic.width = pic.height = cell;
      B.paint(pic, g.strokes, (id) => g.colours[id] || '#333');
      ctx.drawImage(pic, x, y);
      ctx.strokeStyle = '#d5cfc3';
      ctx.strokeRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
      ctx.fillStyle = '#161b22';
      ctx.font = '600 26px "IBM Plex Sans", sans-serif';
      ctx.fillText(t('picOf', { n: g.n, word: g.word }), x, y + cell + 32);
      ctx.fillStyle = '#5d6773';
      ctx.font = '20px "IBM Plex Sans", sans-serif';
      ctx.fillText(t('picBy', { name: g.cyclist }), x, y + cell + 60);
    });
    c.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'ute-och-cyklar.png';
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    }, 'image/png');
  }

  function sizeBoard() {
    const wrap = byId('cy-boardwrap');
    const r = wrap.getBoundingClientRect();
    const size = Math.floor(Math.max(120, Math.min(r.width, r.height)));
    if (size !== tv.boardSize) {
      tv.boardSize = size;
      const paper = byId('cy-paper');
      paper.style.width = size + 'px';
      paper.style.height = size + 'px';
      B.fit(byId('cy-board'), size, size);
      paintBoard();
    }
  }

  function paintSoon() {
    if (tv.paintQueued) return;
    tv.paintQueued = true;
    requestAnimationFrame(() => { tv.paintQueued = false; paintBoard(); });
  }

  function paintBoard() {
    const m = tv.m;
    if (!m.cur || !tv.boardSize) return;
    const colours = {};
    m.players.forEach((p) => { colours[p.id] = p.color; });
    B.paint(byId('cy-board'), m.cur.strokes, (id) => colours[id] || '#333');
  }

  /* ── The rejoin panel ────────────────────────────────────────────────── */

  function openRejoin() {
    const panel = byId('cy-rejoin');
    panel.hidden = false;
    byId('cy-cam-slot2').append(byId('cy-cam'));
    tv.host.fresh();
    camStart();
  }

  function closeRejoin() {
    const panel = byId('cy-rejoin');
    panel.hidden = true;
    const step = byId('cy-lobby').querySelectorAll('.cy-step')[1];
    step.append(byId('cy-cam'));
    if (tv.m.phase !== 'lobby') camStop();
  }

  /* ── Wiring ──────────────────────────────────────────────────────────── */

  function wireTv() {
    byId('cy-camon').addEventListener('click', () => camStart());
    byId('cy-start').addEventListener('click', () => tvStart());
    byId('cy-setbtn').addEventListener('click', () => openSettings());
    byId('cy-setbtn2').addEventListener('click', () => openSettings());
    byId('cy-helpbtn').addEventListener('click', () => openHelp());
    byId('cy-pausebtn').addEventListener('click', () => setPause(!tv.paused));
    byId('cy-letin').addEventListener('click', () => openRejoin());
    byId('cy-rejoin-close').addEventListener('click', () => closeRejoin());
    wireFullscreen();
    document.querySelectorAll('.cy-dialog').forEach((d) => {
      d.addEventListener('click', (e) => {
        if (e.target.closest('[data-close]')) d.close();
        else if (e.target === d) d.close();
      });
    });
    byId('cy-settings').addEventListener('close', () => { readSettings(); renderTv(); });
    document.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (document.querySelector('.cy-dialog[open]')) return;
      const tag = (e.target && e.target.tagName) || '';
      if (/INPUT|TEXTAREA|SELECT|BUTTON|A/.test(tag)) return;
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const m = tv.m;
      const go = m.phase === 'lobby' ? byId('cy-start') : m.phase === 'result' ? byId('cy-next') : m.phase === 'final' ? byId('cy-again') : null;
      if (go && !go.disabled) { e.preventDefault(); go.click(); }
    });
    // a phone page shown on a phone by mistake: say what it is for
    if (matchMedia('(max-width: 600px)').matches) byId('cy-note').textContent = t('phonePage');
  }

  function wireFullscreen() {
    const btn = byId('cy-fsbtn');
    const can = document.fullscreenEnabled || document.webkitFullscreenEnabled;
    btn.hidden = !can;
    const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
    const sync = () => {
      const f = isFull();
      btn.classList.toggle('cy-fs-on', f);
      const s = t(f ? 'leaveFullscreen' : 'fullscreen');
      btn.setAttribute('aria-label', s);
      btn.title = s;
      // a dialog opened before going full screen would lie under the page
      document.querySelectorAll('.cy-dialog[open]').forEach((d) => { d.close(); d.showModal(); });
    };
    btn.addEventListener('click', () => {
      if (isFull()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else {
        const r = document.documentElement;
        const p = (r.requestFullscreen || r.webkitRequestFullscreen).call(r);
        if (p && p.catch) p.catch(() => {});
      }
    });
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync);
  }

  /* ── Settings and help ───────────────────────────────────────────────── */

  function segment(box, name, options, current) {
    box.querySelectorAll('label').forEach((l) => l.remove());
    for (const [value, text] of options) {
      box.append(el('label', { class: 'cy-segopt' },
        el('input', { type: 'radio', name, value: String(value), checked: String(value) === String(current) }),
        el('span', { text })));
    }
  }

  function openSettings() {
    const s = tv.settings;
    const locked = tv.m.phase !== 'lobby';
    segment(byId('cy-set-rounds'), 'cy-rounds', [3, 4, 5, 6, 8, 10].map((n) => [n, String(n)]), s.rounds);
    segment(byId('cy-set-turns'), 'cy-turns', [1, 2, 3].map((n) => [n, String(n)]), s.turns);
    segment(byId('cy-set-ink'), 'cy-ink', ['little', 'some', 'lots'].map((k) => [k, t('inkOpt_' + k)]), s.ink);
    segment(byId('cy-set-timer'), 'cy-timer', [[20, '20 s'], [30, '30 s'], [45, '45 s'], [60, '60 s'], [90, '90 s'], [0, t('timerOff')]], s.timer);
    segment(byId('cy-set-lang'), 'cy-lang', [['sv', 'Svenska'], ['en', 'English']], lang);
    const cats = byId('cy-set-cats');
    cats.querySelectorAll('label, p').forEach((l) => l.remove());
    for (const c of W.CATS) {
      cats.append(el('label', { class: 'cy-check' },
        el('input', { type: 'checkbox', value: c.id, checked: !s.cats || s.cats.includes(c.id) }),
        el('span', { text: lang === 'sv' ? c.sv : c.en })));
    }
    byId('cy-set-own').value = s.custom;
    const body = byId('cy-settings').querySelector('.cy-dialog-body');
    body.querySelectorAll('input, textarea').forEach((i) => {
      if (i.name !== 'cy-lang') i.disabled = locked;
    });
    let note = body.querySelector('.cy-locked');
    if (locked && !note) body.prepend(el('p', { class: 'cy-locked', text: t('lockedInGame') }));
    if (!locked && note) note.remove();
    byId('cy-settings').showModal();
  }

  function readSettings() {
    const d = byId('cy-settings');
    const val = (name) => { const r = d.querySelector(`input[name="${name}"]:checked`); return r ? r.value : null; };
    const newLang = val('cy-lang');
    if (tv.m.phase === 'lobby') {
      const s = tv.settings;
      s.rounds = Number(val('cy-rounds')) || s.rounds;
      s.turns = Number(val('cy-turns')) || s.turns;
      s.ink = val('cy-ink') || s.ink;
      const tm = val('cy-timer');
      s.timer = tm == null ? s.timer : Number(tm);
      const on = [...d.querySelectorAll('#cy-set-cats input:checked')].map((i) => i.value);
      s.custom = byId('cy-set-own').value.slice(0, 6000);
      s.cats = on.length === W.CATS.length ? null : on;
      if (!on.length && !W.ownList(s.custom).length) s.cats = null; // nothing to draw: all of them
    }
    if (newLang && newLang !== lang) {
      lang = newLang;
      tv.m.settings.lang = lang;
      applyWords();
      if (tv.host.current) showOffer(tv.host.current);
      sendViews();
    }
    saveTv();
  }

  function openHelp() {
    const body = byId('cy-help-body');
    body.textContent = '';
    for (const [head, html] of HELP[lang]) {
      const sec = el('section', {}, el('h3', { text: head }));
      const div = el('div');
      div.innerHTML = html; // our own text
      sec.append(div);
      body.append(sec);
    }
    byId('cy-help').showModal();
  }

  /* ══ A PHONE ════════════════════════════════════════════════════════ */

  const ph = {
    guest: null,
    link: null,
    me: null,           // {pid, name, color, avatar}
    v: null,            // the last view
    vAt: 0,
    screen: '',
    pic: [],            // [{id, pts}]
    avatars: {},
    pad: null,
    facePad: null,
    face: [],           // the drawn face being made
    ink: 0,
    turnKey: '',
    myStrokes: [],
    peeked: false,
    chosen: null,
    profileDone: false,
    wake: null,
    connTimer: null,
    lost: false,
    colours: G.COLOURS,
    clockTimer: null,
    judgedKey: '',
    guessedKey: '',
  };

  function phoneMe() {
    const s = loadStore(PHONE_STORE);
    if (!s.pid) s.pid = randomId();
    s.name = typeof s.name === 'string' ? s.name.slice(0, 16) : '';
    s.avatar = Array.isArray(s.avatar) ? s.avatar : null;
    saveStore(PHONE_STORE, s);
    return s;
  }

  function savePhone() {
    saveStore(PHONE_STORE, { pid: ph.me.pid, name: ph.me.name, color: ph.me.color, avatar: ph.me.avatar });
  }

  function startPhone() {
    byId('cy-tv').hidden = true;
    byId('cy-ph').hidden = false;
    ph.me = phoneMe();
    wirePhone();
    const packed = location.hash.replace(/^#j=/, '');
    try {
      ph.guest = new N.Guest(packed);
    } catch (e) {
      show('bad');
      return;
    }
    show('connect');
    byId('cy-ph-connote').textContent = '';
    ph.guest.answer().then((answer) => {
      const qr = CY_QR.encode(answer, { level: 'L' });
      byId('cy-ph-qr').innerHTML = CY_QR.svg(qr, { border: 3 });
      byId('cy-ph-qr').setAttribute('aria-label', t('showCode'));
      byId('cy-ph-qr').dataset.answer = answer;
      byId('cy-ph-connote').textContent = t('connWait');
      ph.connTimer = setTimeout(() => { if (!ph.link) byId('cy-ph-connote').textContent = t('connSlow'); }, 25000);
      setTimeout(() => { if (!ph.link) byId('cy-ph-connote').textContent = t('connOld'); }, 170000);
      return ph.guest.opened;
    }).then((link) => {
      clearTimeout(ph.connTimer);
      ph.link = link;
      byId('cy-ph-connote').textContent = t('connLink');
      link.onmessage = (msg) => fromTv(msg);
      link.onclose = () => lostContact();
      link.send({ t: 'hi', pid: ph.me.pid, name: ph.me.name, color: ph.me.color, avatar: ph.me.avatar, ready: false });
    }).catch(() => show('bad'));
  }

  function lostContact() {
    if (ph.lost) return;
    ph.lost = true;
    if (ph.pad) ph.pad.cancel();
    show('lost');
    releaseWake();
  }

  function show(name) {
    ph.screen = name;
    document.querySelectorAll('.cy-ph-screen').forEach((s) => { s.hidden = s.dataset.screen !== name; });
    byId('cy-ph-top').hidden = name === 'connect' || name === 'bad' || name === 'lost';
    root.dataset.screen = name;
    if (name === 'board') sizePhoneBoard();
  }

  function fromTv(msg) {
    switch (msg.t) {
      case 'welcome':
        ph.colours = msg.colours || G.COLOURS;
        if (!ph.profileDone && !msg.back) toProfile();
        else if (!ph.profileDone && msg.back) { ph.profileDone = true; }
        break;
      case 'no':
        byId('cy-ph-connote').textContent = t(msg.why === 'full' ? 'refused_full' : 'refused_started');
        show('connect');
        byId('cy-ph-qr').textContent = '';
        ph.lost = true;
        break;
      case 'v':
        ph.v = msg.v;
        ph.vAt = performance.now();
        if (msg.v.lang && msg.v.lang !== lang) { lang = msg.v.lang; applyWords(); }
        renderPhone();
        break;
      case 'av':
        ph.avatars[msg.id] = msg.a;
        if (ph.screen === 'wait' || ph.screen === 'vote') renderPhone();
        break;
      case 'pic':
      case 'pic+': {
        const add = (Array.isArray(msg.s) ? msg.s : []).map((s) => ({ id: s.id, pts: Array.isArray(s.pts) ? s.pts : [], turn: s.turn }));
        if (msg.t === 'pic') ph.pic = add;
        else for (const s of add) ph.pic.push(s);
        paintPhone();
        break;
      }
      case 'sb':
        ph.pic.push({ id: msg.id, pts: [msg.x, msg.y] });
        paintPhone();
        break;
      case 'sm': {
        const s = lastOf(msg.id);
        if (s && Array.isArray(msg.p)) { for (const n of msg.p) s.pts.push(n); paintPhone(); }
        break;
      }
      case 'se':
        break;
      case 'un': {
        for (let i = ph.pic.length - 1; i >= 0; i--) if (ph.pic[i].id === msg.id) { ph.pic.splice(i, 1); break; }
        paintPhone();
        break;
      }
      default:
        break;
    }
  }

  function lastOf(id) {
    for (let i = ph.pic.length - 1; i >= 0; i--) if (ph.pic[i].id === id) return ph.pic[i];
    return null;
  }

  /* ── The phone's screens ─────────────────────────────────────────────── */

  function toProfile() {
    show('profile');
    const input = byId('cy-ph-nameinput');
    input.value = ph.me.name || '';
    ph.face = Array.isArray(ph.me.avatar) ? ph.me.avatar.map((s) => s.slice()) : [];
    renderColours();
    sizeFace();
  }

  function myPlayer() {
    return ph.v ? ph.v.players.find((p) => p.id === ph.me.pid) : null;
  }

  function renderColours() {
    const box = byId('cy-ph-colours');
    box.querySelectorAll('button').forEach((b) => b.remove());
    const v = ph.v;
    const mine = myPlayer();
    const current = mine ? mine.color : ph.me.color;
    const taken = v ? v.players.filter((p) => p.id !== ph.me.pid).map((p) => p.color) : [];
    for (const c of ph.colours) {
      const b = el('button', {
        type: 'button', class: 'cy-swatch', role: 'radio', 'aria-checked': c === current ? 'true' : 'false',
        'aria-label': c, disabled: taken.includes(c), style: `--c:${c}`,
        onclick: () => {
          ph.me.color = c;
          if (ph.link) ph.link.send({ t: 'me', color: c });
          renderColours();
          paintFace();
        },
      });
      box.append(b);
    }
  }

  function sizeFace() {
    const c = byId('cy-ph-face');
    const w = Math.min(220, Math.round(window.innerWidth * 0.5));
    B.fit(c, w, w);
    paintFace();
  }

  function myColour() {
    const p = myPlayer();
    return (p && p.color) || ph.me.color || '#333';
  }

  function paintFace() {
    const c = myColour();
    if (c !== '#333') root.style.setProperty('--cy-me', c);
    B.paint(byId('cy-ph-face'), ph.face, null, { colour: c, width: 30 });
  }

  function readyUp() {
    const name = byId('cy-ph-nameinput').value.replace(/\s+/g, ' ').trim().slice(0, 16);
    if (!name) {
      byId('cy-ph-nameinput').focus();
      byId('cy-ph-waitnote').textContent = '';
      byId('cy-ph-nameinput').setAttribute('aria-invalid', 'true');
      byId('cy-ph-nameinput').placeholder = t('needName');
      return;
    }
    byId('cy-ph-nameinput').removeAttribute('aria-invalid');
    ph.me.name = name;
    ph.me.avatar = ph.face.length ? ph.face : null;
    ph.me.color = myColour();
    savePhone();
    ph.profileDone = true;
    if (ph.link) ph.link.send({ t: 'me', name, color: ph.me.color, avatar: ph.me.avatar, ready: true });
    keepAwake();
    renderPhone();
  }

  function renderPhone() {
    const v = ph.v;
    if (!v || ph.lost) return;
    const me = myPlayer();
    // the top line: who I am and my points
    if (me) {
      byId('cy-ph-dot').style.setProperty('--c', me.color);
      root.style.setProperty('--cy-me', me.color);
      byId('cy-ph-name').textContent = me.name || ph.me.name || '';
      byId('cy-ph-info').textContent = v.phase === 'lobby' ? '' : (me.score === 1 ? t('pointsAll1') : t('pointsAll', { n: me.score }));
    }
    const inRound = v.role != null;
    byId('cy-ph-peek').hidden = !inRound || !['draw', 'vote'].includes(v.phase);
    if (!ph.profileDone && v.phase === 'lobby') {
      if (ph.screen !== 'profile') toProfile();
      else renderColours();
      return;
    }
    if (v.phase === 'lobby') {
      ph.profileDone = true;
      renderWait();
    } else if (v.phase === 'reveal') {
      if (!inRound) return renderWatch();
      renderReveal();
    } else if (v.phase === 'draw') {
      renderBoard();
    } else if (v.phase === 'vote') {
      if (!inRound) return renderWatch();
      renderVote();
    } else if (v.phase === 'guess') {
      renderGuess();
    } else if (v.phase === 'judge') {
      renderJudge();
    } else if (v.phase === 'result') {
      renderResult();
    } else if (v.phase === 'final') {
      renderFinal();
    }
  }

  function renderWatch() {
    renderBoard();
  }

  function renderWait() {
    const v = ph.v;
    const me = myPlayer();
    show('wait');
    byId('cy-ph-waith').textContent = t('youreIn', { name: (me && me.name) || ph.me.name || '' });
    byId('cy-ph-waittext').textContent = v.vip ? t('youStart') : t('waitStart');
    const ul = byId('cy-ph-plist');
    ul.textContent = '';
    for (const p of v.players) {
      ul.append(el('li', { style: `--c:${p.color}` }, face(p, Object.assign({}, ph.avatars, { [ph.me.pid]: ph.me.avatar }), 30),
        el('span', { text: p.name || t('choosing') })));
    }
    const start = byId('cy-ph-start');
    start.hidden = !v.vip;
    const enough = v.players.filter((p) => p.online).length >= G.MIN_PLAYERS;
    start.disabled = !enough;
    byId('cy-ph-waitnote').textContent = v.vip && !enough ? t('needMore', { n: G.MIN_PLAYERS }) : '';
  }

  function cardFace() {
    const v = ph.v;
    const f = el('span', { class: 'cy-cardin' });
    if (v.role === 'cyclist') {
      const bike = bikeIcon('cy-card-bike');
      f.append(bike, el('b', { class: 'cy-card-title', text: t('youCycle') }),
        el('span', { class: 'cy-card-cat', text: t('theCategory') + ': ' + v.cat }),
        el('span', { class: 'cy-card-text', text: t('youCycleText') }));
    } else {
      f.append(el('span', { class: 'cy-card-cat', text: t('theCategory') + ': ' + v.cat }),
        el('span', { class: 'cy-card-label', text: t('theWordIs') }),
        el('b', { class: 'cy-card-word', text: v.secret || '' }));
    }
    return f;
  }

  function renderReveal() {
    const v = ph.v;
    const key = 'r' + v.round;
    if (ph.screen !== 'reveal' || ph.revealKey !== key) {
      ph.revealKey = key;
      ph.peeked = false;
      byId('cy-ph-seen').disabled = true;
      byId('cy-ph-revnote').textContent = '';
    }
    show('reveal');
    byId('cy-ph-revh').textContent = t('round', { n: v.round, of: v.rounds }) + ' · ' + t('categoryIs', { cat: v.cat });
    const faceEl = byId('cy-ph-cardface');
    faceEl.textContent = '';
    faceEl.append(cardFace());
    const seen = v.seen.includes(ph.me.pid);
    byId('cy-ph-seen').hidden = seen;
    if (seen) byId('cy-ph-revnote').textContent = t('seenWait');
  }

  function renderBoard() {
    const v = ph.v;
    const mine = v.phase === 'draw' && v.who === ph.me.pid;
    const key = v.round + ':' + v.turn;
    if (ph.turnKey !== key) {
      ph.turnKey = key;
      if (ph.pad) ph.pad.cancel();
      if (mine) {
        ph.ink = v.ink;
        ph.myStrokes = [];
        if (navigator.vibrate) { try { navigator.vibrate(120); } catch (e) { /* no buzz */ } }
      }
    }
    show('board');
    root.classList.toggle('cy-myturn', mine);
    const who = v.who ? v.players.find((p) => p.id === v.who) : null;
    const line = byId('cy-ph-turn');
    line.textContent = '';
    if (v.phase === 'draw' && who) {
      line.append(dot(who.color), mine ? t(ph.ink <= 0 ? 'outOfInk' : 'yourTurn') : t('theirTurn', { name: who.name }));
    } else if (v.phase === 'reveal') line.append(t('revealTitle'));
    else if (v.phase === 'vote') line.append(t('voteTitle'));
    byId('cy-ph-tools').hidden = !mine;
    renderInk();
    tickClock();
    paintPhone();
  }

  function renderInk() {
    const v = ph.v;
    if (!v) return;
    const full = v.inkFull || 1;
    const pct = Math.max(0, Math.min(100, (ph.ink / full) * 100));
    const bar = byId('cy-ph-ink');
    bar.querySelector('.cy-ink-fill').style.width = pct + '%';
    bar.setAttribute('aria-valuenow', String(Math.round(pct)));
    byId('cy-ph-undo').disabled = !ph.myStrokes.length;
  }

  function tickClock() {
    clearTimeout(ph.clockTimer);
    const v = ph.v;
    const box = byId('cy-ph-time');
    if (!v || v.phase !== 'draw' || v.left == null) { box.textContent = ''; return; }
    if (v.paused) { box.textContent = t('paused'); return; }
    const left = Math.max(0, v.left - (performance.now() - ph.vAt));
    const s = Math.ceil(left / 1000);
    box.textContent = t('timeLeft', { s });
    box.classList.toggle('cy-hurry', s <= 5);
    if (left > 0) ph.clockTimer = setTimeout(tickClock, 250);
  }

  function sizePhoneBoard() {
    const box = byId('cy-ph-boardbox');
    const r = box.getBoundingClientRect();
    const size = Math.floor(Math.max(100, Math.min(r.width, r.height)));
    const c = byId('cy-ph-board');
    B.fit(c, size, size);
    paintPhone();
  }

  function paintPhone() {
    const c = byId('cy-ph-board');
    if (!ph.v || !c.width) return;
    const colours = {};
    ph.v.players.forEach((p) => { colours[p.id] = p.color; });
    B.paint(c, ph.pic, (id) => colours[id] || '#333');
  }

  function canDraw() {
    const v = ph.v;
    return !!v && !ph.lost && v.phase === 'draw' && v.who === ph.me.pid && !v.paused;
  }

  function renderVote() {
    const v = ph.v;
    show('vote');
    const second = v.ballot === 2;
    byId('cy-ph-voteh').textContent = t('voteTitle');
    const names = (ids) => ids.map((id) => (v.players.find((p) => p.id === id) || {}).name || '?');
    byId('cy-ph-votelead').textContent = second ? t('tieLead', { list: listText(names(v.among || [])) }) : t('voteLead');
    const box = byId('cy-ph-votes');
    box.textContent = '';
    const note = byId('cy-ph-votenote');
    if (v.myVote) {
      const p = v.players.find((q) => q.id === v.myVote);
      note.textContent = t('youVoted', { name: p ? p.name : '?' });
      return;
    }
    note.textContent = '';
    const key = v.round + ':' + v.ballot;
    if (ph.voteKey !== key) { ph.voteKey = key; ph.chosen = null; }
    for (const id of v.canVote || []) {
      const p = v.players.find((q) => q.id === id);
      if (!p) continue;
      const b = el('button', {
        type: 'button', class: 'cy-votebtn' + (ph.chosen === id ? ' cy-chosen' : ''), 'aria-pressed': ph.chosen === id ? 'true' : 'false', style: `--c:${p.color}`,
        onclick: () => { ph.chosen = id; renderVote(); },
      }, face(p, ph.avatars, 40), el('span', { text: p.name }));
      box.append(b);
    }
    if (ph.chosen) {
      const p = v.players.find((q) => q.id === ph.chosen);
      box.append(el('button', {
        type: 'button', class: 'cy-btn cy-go cy-voteok', id: 'cy-ph-voteok', text: t('voteFor', { name: p ? p.name : '?' }),
        onclick: () => { if (ph.link) ph.link.send({ t: 'vote', id: ph.chosen }); },
      }));
    }
  }

  function renderGuess() {
    const v = ph.v;
    show('guess');
    const mine = v.role === 'cyclist';
    const form = byId('cy-ph-guessform');
    form.hidden = !mine;
    byId('cy-ph-noidea').hidden = !mine;
    if (mine) {
      byId('cy-ph-guessh').textContent = t('guessTitle');
      byId('cy-ph-guesslead').textContent = t('guessLead', { cat: v.cat });
      const key = 'g' + v.round;
      if (ph.guessedKey !== key) {
        ph.guessedKey = key;
        byId('cy-ph-guessinput').value = '';
        byId('cy-ph-guessnote').textContent = '';
      }
    } else {
      byId('cy-ph-guessh').textContent = t('guessing');
      byId('cy-ph-guesslead').textContent = t('othersGuess');
      byId('cy-ph-guessnote').textContent = '';
    }
  }

  function renderJudge() {
    const v = ph.v;
    const cyclist = v.players.find((p) => p.id === v.cyclist);
    if (v.role === 'cyclist' || !v.role) {
      show('guess');
      byId('cy-ph-guessform').hidden = true;
      byId('cy-ph-noidea').hidden = true;
      byId('cy-ph-guessh').textContent = t('judgeTitle');
      byId('cy-ph-guesslead').textContent = v.role === 'cyclist' ? t('judgeWait') : t('judgeText', { name: cyclist ? cyclist.name : '?', guess: v.guess, word: v.word });
      return;
    }
    show('judge');
    byId('cy-ph-judgelead').textContent = t('judgeLead', { name: cyclist ? cyclist.name : '?', guess: v.guess, word: v.word });
    const done = v.myJudge != null;
    byId('cy-ph-yes').hidden = done;
    byId('cy-ph-no').hidden = done;
    byId('cy-ph-judgenote').textContent = done ? t('thanks') : '';
  }

  function renderResult() {
    const v = ph.v;
    show('result');
    const me = ph.me.pid;
    const cyclist = v.players.find((p) => p.id === v.cyclist);
    const isMe = v.cyclist === me;
    byId('cy-ph-resh').textContent = isMe ? t(v.caught ? 'youCaught' : 'youGotAway') : t(v.caught ? 'theyCaught' : 'theyGotAway', { name: cyclist ? cyclist.name : '?' });
    const pts = v.points && v.points[me] != null ? v.points[me] : 0;
    byId('cy-ph-respoints').textContent = t(pts === 1 ? 'plusPoint1' : 'plusPoints', { n: pts });
    const lines = [t('theWord', { word: v.word })];
    if (v.guess) lines.push(t(v.right ? (v.exact ? 'guessRight' : 'guessCounted') : 'guessWrong', { name: cyclist ? cyclist.name : '?', guess: v.guess }));
    byId('cy-ph-restext').textContent = lines.join(' ');
    const next = byId('cy-ph-next');
    next.hidden = !v.vip;
    next.textContent = t(v.round >= v.rounds ? 'toFinal' : 'nextRound');
  }

  function renderFinal() {
    const v = ph.v;
    show('final');
    const st = v.standings || [];
    const mine = st.find((e) => e.id === ph.me.pid);
    const top = st.filter((e) => e.place === 1);
    byId('cy-ph-finh').textContent = mine && mine.place === 1 ? t('youWon') : (top.length === 1 ? t('finalTitle', { name: top[0].name }) : t('finalShared', { names: listText(top.map((e) => e.name)) }));
    byId('cy-ph-finplace').textContent = mine ? t('placeIs', { n: mine.place, of: st.length, s: mine.score === 1 ? t('pointsOne') : t('pointsMany', { n: mine.score }) }) : '';
    const ol = byId('cy-ph-standings');
    ol.textContent = '';
    for (const e of st) ol.append(el('li', { style: `--c:${e.color}` }, dot(e.color), el('span', { text: e.name }), el('b', { text: String(e.score) })));
    byId('cy-ph-again').hidden = !v.vip;
  }

  /* ── Holding the card, keeping the screen on ─────────────────────────── */

  function holdable(btn, onShow, onHide) {
    let held = false;
    const down = (e) => { e.preventDefault(); held = true; onShow(); };
    const up = () => { if (held) { held = false; onHide(); } };
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('pointerleave', up);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
    btn.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); held = true; onShow(); } });
    btn.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') up(); });
    btn.addEventListener('blur', up);
  }

  async function keepAwake() {
    if (!('wakeLock' in navigator) || ph.wake) return;
    try {
      ph.wake = await navigator.wakeLock.request('screen');
      ph.wake.addEventListener('release', () => { ph.wake = null; });
    } catch (e) { /* not allowed now */ }
  }

  function releaseWake() {
    if (ph.wake) { ph.wake.release().catch(() => {}); ph.wake = null; }
  }

  function wirePhone() {
    byId('cy-ph-ready').addEventListener('click', readyUp);
    byId('cy-ph-nameinput').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); readyUp(); } });
    byId('cy-ph-faceclear').addEventListener('click', () => { ph.face = []; paintFace(); });
    byId('cy-ph-edit').addEventListener('click', () => { ph.profileDone = false; toProfile(); });
    byId('cy-ph-start').addEventListener('click', () => { if (ph.link) ph.link.send({ t: 'start' }); keepAwake(); });
    byId('cy-ph-next').addEventListener('click', () => { if (ph.link) ph.link.send({ t: 'next' }); });
    byId('cy-ph-again').addEventListener('click', () => { if (ph.link) ph.link.send({ t: 'again' }); });
    byId('cy-ph-seen').addEventListener('click', () => {
      if (ph.link) ph.link.send({ t: 'seen' });
      byId('cy-ph-seen').hidden = true;
      byId('cy-ph-revnote').textContent = t('seenWait');
      keepAwake();
    });
    const card = byId('cy-ph-card');
    holdable(card, () => {
      card.classList.add('cy-shown');
      ph.peeked = true;
      byId('cy-ph-seen').disabled = false;
    }, () => card.classList.remove('cy-shown'));
    const peek = byId('cy-ph-peek');
    holdable(peek, () => {
      if (!ph.v || !ph.v.role) return;
      const o = byId('cy-ph-peekcard') || el('div', { class: 'cy-ph-peekcard', id: 'cy-ph-peekcard' });
      o.textContent = '';
      o.append(cardFace());
      document.body.append(o);
    }, () => { const o = byId('cy-ph-peekcard'); if (o) o.remove(); });
    byId('cy-ph-undo').addEventListener('click', () => {
      if (!canDraw() || !ph.myStrokes.length) return;
      const s = ph.myStrokes.pop();
      for (let i = ph.pic.length - 1; i >= 0; i--) if (ph.pic[i].pts === s) { ph.pic.splice(i, 1); break; }
      ph.ink = Math.min(ph.v.inkFull, ph.ink + B.inkOf(s));
      if (ph.link) ph.link.send({ t: 'undo' });
      renderInk();
      paintPhone();
    });
    byId('cy-ph-done').addEventListener('click', () => {
      if (!canDraw()) return;
      if (ph.pad) ph.pad.cancel();
      if (ph.link) ph.link.send({ t: 'done' });
    });
    byId('cy-ph-guessform').addEventListener('submit', (e) => {
      e.preventDefault();
      const text = byId('cy-ph-guessinput').value.trim();
      if (!text) { byId('cy-ph-guessinput').focus(); return; }
      if (ph.link) ph.link.send({ t: 'guess', text });
      byId('cy-ph-guessinput').blur();
    });
    byId('cy-ph-noidea').addEventListener('click', () => { if (ph.link) ph.link.send({ t: 'guess', text: '' }); });
    byId('cy-ph-yes').addEventListener('click', () => { if (ph.link) ph.link.send({ t: 'judge', yes: true }); });
    byId('cy-ph-no').addEventListener('click', () => { if (ph.link) ph.link.send({ t: 'judge', yes: false }); });

    // the board
    ph.pad = new B.Pad(byId('cy-ph-board'), {
      canDraw,
      ink: () => ph.ink,
      onBegin: (x, y, pts) => {
        ph.pic.push({ id: ph.me.pid, pts });
        ph.myStrokes.push(pts);
        if (ph.link) ph.link.send({ t: 'sb', x, y });
        paintPhone();
      },
      onMove: (p) => { if (ph.link) ph.link.send({ t: 'sm', p }); },
      onDraw: () => paintPhone(),
      onEnd: () => {
        if (ph.link) ph.link.send({ t: 'se' });
        if (ph.ink <= 0) byId('cy-ph-turn').textContent = t('outOfInk');
      },
      onInk: (left) => { ph.ink = left; renderInk(); },
      onEmpty: () => { byId('cy-ph-turn').textContent = t('outOfInk'); },
    });
    // the drawn face
    ph.facePad = new B.Pad(byId('cy-ph-face'), {
      every: 1000000,
      onBegin: (x, y, pts) => { if (ph.face.length < 40) ph.face.push(pts); paintFace(); },
      onDraw: () => paintFace(),
      onEnd: () => paintFace(),
    });
    new ResizeObserver(() => { if (ph.screen === 'board') sizePhoneBoard(); }).observe(byId('cy-ph-boardbox'));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && ph.profileDone && !ph.lost) keepAwake();
    });
  }

  /* ══ STARTING ═══════════════════════════════════════════════════════ */

  let role = '';

  function init() {
    applyWords();
    role = root.classList.contains('cy-phone') ? 'phone' : 'tv';
    if (role === 'phone') startPhone();
    else startTv();
  }

  /* ── For the tests ───────────────────────────────────────────────────── */

  function inspect() {
    if (role === 'phone') {
      return {
        role,
        screen: ph.screen,
        connected: !!(ph.link && ph.link.open),
        lost: ph.lost,
        answer: byId('cy-ph-qr').dataset.answer || '',
        pid: ph.me && ph.me.pid,
        v: ph.v,
        pic: ph.pic.map((s) => ({ id: s.id, n: s.pts.length / 2 })),
        ink: ph.ink,
        lang,
      };
    }
    const m = tv.m;
    return {
      role,
      phase: m.phase,
      round: m.round,
      joinUrl: tv.joinUrl,
      offer: tv.host.current ? tv.host.current.packed : '',
      offers: tv.host.offers.size,
      cam: tv.camState,
      camNote: tv.camNote,
      links: [...tv.links.keys()],
      players: m.players.map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score, online: p.online, ready: p.ready })),
      cur: m.cur ? {
        cat: m.cur.cat, word: m.cur.word, cyclist: m.cur.cyclist, order: m.cur.order, turn: m.cur.turn, turns: m.cur.turns,
        who: m.cur.who, ink: m.cur.ink, strokes: m.cur.strokes.length, votes: Object.assign({}, m.cur.votes), ballot: m.cur.ballot,
        accused: m.cur.accused, caught: m.cur.caught, guess: m.cur.guess, right: m.cur.right, points: m.cur.points,
      } : null,
      gallery: tv.gallery.length,
      paused: tv.paused,
      lang,
    };
  }

  const test = {
    base: null,
    seed: null,
    noDetector: false,
    read: (text) => readCode(text),
    tv: () => tv,
    ph: () => ph,
  };

  return { init, inspect, test, t };
})();
