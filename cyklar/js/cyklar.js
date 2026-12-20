/* ==========================================================================
   UTE OCH CYKLAR - THE PAGE (cyklar.js)

   One page, several roles. Opened plainly on a computer it is the big
   screen: it shows the picture and the scores, runs the match
   (cyklar-game.js), and lets the phones in. Opened from a game's QR code
   (#j=... in the address) it is a phone: a drawing board, the player's
   secret card, the votes. Opened plainly on a phone it asks which: the
   big screen, or a game run on that phone (#p), with no big screen at
   all. Then the phone is the referee and a player in one page: what the
   big screen would run, with nothing of it shown, and a phone beside it
   talking to it over a link within the page (CY_NET.pair).

   Joining, in two scans (cyklar-net.js): the phone's camera reads the
   game's code, which opens this page with the game's half of the
   handshake; the phone then shows its own half as a code, and a camera of
   the game's reads it. That is the big screen's camera, or the camera of
   any phone that is in ("Let a player in": the phone shows a code of its
   own from the game, reads the answer and passes it on). With no camera
   at hand the phone's half goes as a link: pasted on the big screen, or
   opened in its browser (#a=..., a page that hands it to the game's tab
   over a BroadcastChannel). From then on they talk directly over the
   Wi-Fi. The game is the referee: the phones send what their players
   do, and get back what they may see.

   By a room's code (cyklar-net.js, "Through a relay"), where the site has
   a relay: the game opens a room there under four letters, and a phone
   comes in by them (#r=XXXX in the address, scanned or typed) in one
   step. What they say then goes through the relay, and a phone or a game
   that loses its connection finds its way back by itself; the game holds
   the phone's place meanwhile. The two scans over the Wi-Fi are then the
   other way in, chosen under the code, and what the game falls back on
   when the relay cannot be reached.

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
  const DOOR_FRESH_MS = 60000;   // a phone that lets others in shows the same code this long
  const DOOR_ASK_MS = 50000;     // and asks for its code again this often
  const HOLD_MS = 8000;          // a phone that came by the room's code and lost its connection: its place is held this long
  const ROOM_WAIT_MS = 5000;     // the relay has this long to open the room before the phones are let in over the Wi-Fi
  const INK_GRACE_MS = 1500;
  const PIC_PTS = 8000;         // numbers of one line in one message of a picture (40 KB)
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
      camNone: 'No camera found. The phones can join all the same: see “No camera?” below.',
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
      setSummary: '{rounds} rounds · {turns} · {ink} · {time}',
      turnsEach: '{n} turns each', turnsEach1: '1 turn each',
      inkWord_little: 'a little ink', inkWord_some: 'some ink', inkWord_lots: 'lots of ink', inkWord_line: 'one line a turn',
      timeEach: '{s} s a turn', timeNone: 'no clock',
      choosing: 'choosing a name…',
      away: 'away',
      remove: 'Remove {name}',
      vip: 'starts the game',
      round: 'Round {n} of {of}',
      categoryIs: 'Category: {cat}',
      revealTitle: 'Look at your phone',
      revealText: 'Hold your finger on the card to see the word. One of you gets no word: that one is out cycling, and draws as if they knew.',
      goOn: 'Go on without them',
      drawsNow: '{name} draws',
      turnOf: 'Turn {n} of {of}',
      ink: 'Ink',
      oneLine: 'One line, until the finger lifts',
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
      askNo: 'Keep playing',
      pause: 'Pause',
      paused: 'Paused',
      resume: 'Play on',
      letIn: 'Let a phone back in',
      rejoinTitle: 'Back in the game',
      rejoinText: 'Scan the code, then hold the phone up to the camera.',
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
      inkOpt_little: 'A little', inkOpt_some: 'Some', inkOpt_lots: 'Lots', inkOpt_line: 'One line',
      lineNote: 'No end of ink, but one line a turn: the turn ends when the finger lifts.',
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
      refused_removed: 'You were taken out of the game.',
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
      yourLine: 'Your turn: one line!',
      lineHint: 'Lift your finger and the turn is over.',
      pass: 'Pass',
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
      pointsShort: '{n} pts',
      pointsShort1: '1 pt',
      youGotAway: 'You got away!',
      youCaught: 'You got caught!',
      theyGotAway: '{name} got away.',
      theyCaught: '{name} got caught.',
      youWon: 'You won!',
      placeIs: 'Place {n} of {of}, with {s}',
      lostTitle: 'Lost contact',
      lostText: 'This phone lost contact with the game. To come back, scan the code on the big screen again, or one on the phone of a player who is in: you keep your place and your points.',
      lostTextDoor: 'This phone lost contact with the game. To come back, scan a code on the phone of a player who is in (Let a player back in): you keep your place and your points.',
      badTitle: 'This link does not work',
      badText: 'Scan the game’s code again.',
      and: '{a} and {b}',
      // joining without the big screen's camera
      noCam: 'No camera?',
      noCamText: 'On the phone, press “Copy as a link” under its code, get the link to this computer (a shared clipboard, a message to yourself) and paste it here, or open it in this browser. One player in is enough: they can let the others in from their phone.',
      pasteLabel: 'A phone’s link',
      pastePh: 'Paste a phone’s link here',
      pasteGo: 'Let in',
      pasteBad: 'That is not a phone’s link. On the phone, press “Copy as a link” under its code.',
      pasteJoin: 'That is the link to join by. It is the link from the phone’s own code that goes here.',
      showCodeDoor: 'Show this code to the phone whose code you scanned.',
      connWaitDoor: 'Waiting for that phone to read it.',
      connSlowDoor: 'Not read yet? Hold the phones still, 15 to 30 cm apart, with this screen turned up bright.',
      connOldDoor: 'This code has gone old. Scan the other phone’s code again.',
      noCamPhone: 'No camera on the big screen?',
      copyLink: 'Copy as a link',
      sendLink: 'Send…',
      copied: 'Copied. Paste it on the big screen, under “No camera?”.',
      copyHere: 'Copy this link, and paste it on the big screen under “No camera?”:',
      shareText: 'Ute och cyklar: open this link in the browser that shows the game.',
      // letting a player in from a phone
      doorOpen: 'Let a player in',
      doorBack: 'Let a player back in',
      doorStep1: 'The new player scans this code with their phone’s camera.',
      doorStep2: 'Their phone then shows a code of its own: point this phone’s camera at it.',
      doorWait: 'Getting a code…',
      doorReady: 'Point the camera at the code on their phone.',
      doorGot: 'Got it: connecting…',
      doorIn: 'In! The code above is a new one, for the next player.',
      doorOld: 'That code was too old. Let them scan the code above again.',
      doorTaken: 'Another phone used the same code. Let them scan the code above again.',
      doorOther: 'That code belongs to another game.',
      doorNoContact: 'Their phone could not be reached. Are the phones on the same Wi-Fi? Guest networks often keep devices apart.',
      doorJoin: 'That is a code to join by. The camera should see the code that their phone shows after scanning the one above.',
      doorCamDenied: 'The camera was not allowed. Allow it for this page in the browser, then try again.',
      doorCamNone: 'This phone’s camera can not be used here. Another player who is in can let them in.',
      doorWho: 'In the game: {list}',
      // with phones only
      startLead: 'A drawing game for 3 to 10 players, each on a phone of their own.',
      startPocket: 'Start a game on this phone',
      startPocketNote: 'With phones only: the others join by scanning a code on this phone.',
      startTv: 'This is the big screen',
      startTvNote: 'For a tablet or a computer that shows the picture to everyone.',
      startJoinNote: 'To join a game that is going, scan its code with the camera.',
      roomOr: 'Or go to {addr} on the phone and type the code',
      roomNeeds: 'The phones need the internet; they need not be on the same Wi-Fi.',
      roomOpening: 'Opening a room…',
      roomLost: 'No contact with the game’s server. Trying again…',
      wayDirect: 'No internet? Join over the Wi-Fi instead',
      wayRoom: 'Join by a room code instead',
      wayFell: 'The game’s server cannot be reached, so the phones join over the Wi-Fi.',
      wayRetry: 'Try the server again',
      rejoinRoom: 'A phone that still has the game open comes back by itself. One that does not: scan the code, or go to {addr} and type {code}.',
      roomConn: 'Connecting to the game…',
      awayLost: 'No contact with the game. Trying again…',
      awayHost: 'The game is away. Waiting for it to come back…',
      lostTextRoom: 'This phone could not reach the game. Check that the phone has an internet connection, then try again: you keep your place and your points.',
      goneEnded: 'The game is over, or its page was closed.',
      goneReplaced: 'Another page took over your place in the game.',
      tryAgain: 'Try again',
      codeLabel: 'Join a game: type the code on the big screen',
      codeField: 'The game’s code',
      codeGo: 'Join',
      codeBad: 'A code is four letters.',
      codeNone: 'No game has the code {code}. Check it on the big screen.',
      doorRoom: 'Or they go to {addr} on their phone and type the code',
      letInFirst: 'Let the others in: at least {n} players are needed.',
      hostBtn: 'The game',
      hostTitle: 'The game',
      hostKeep: 'This phone runs the game: keep it awake and on this page until the game is over.',
      hostLobby: 'The waiting room',
      votedSoFar: 'Voted: {n} of {of}.',
      // the players' own words
      setSource: 'The words',
      sourceGame: 'The game’s',
      sourcePlayers: 'The players’ own',
      sourceNote: 'Each player writes categories and words on their phone in the waiting room. Whoever wrote a round’s word is never the one out cycling in it.',
      sumOwn: 'the players’ own words',
      roundN: 'Round {n}',
      wordsTitle: 'Your words',
      wordsLead: 'Write a category and a word in it, for the others to draw. With a word of yours you are never the one out cycling. Keep it to yourself!',
      wordCat: 'Category',
      wordWord: 'Word',
      wordAdd: 'Add',
      wordTake: 'Take back the word in {cat}',
      wordsNone: 'no word yet', wordsOne: '1 word', wordsMany: '{n} words',
      needWords: 'Waiting for words from {list}.',
      needWordsN: 'Waiting for words from {n} players.',
      needYourWord: 'Write at least one word: the game can not start without it.',
      ownEnough: 'The words are enough for {r}.',
      rounds1: '1 round', roundsN: '{n} rounds', roundsRange: '{a} to {b} rounds',
      ownNone: 'None of the words can be used: write new ones.',
      word_ok: 'Added.',
      word_empty: 'Write both a category and a word.',
      word_full: '{n} words waiting is the most.',
      word_same: 'You have that word already.',
      word_used: 'That word has been played: write another.',
      word_started: 'The game has started.',
      wordBy: 'The word came from {name}.',
      wordByYou: 'The word was yours.',
      // a phone's link opened in a browser
      passTitle: 'A phone’s link',
      passSending: 'Passing the link to the game in this browser…',
      passTaking: 'The game has the link: connecting…',
      passDone: 'The phone is in. You can close this tab.',
      passNoGame: 'No game is open in this browser. Open the link in the browser that shows the game, or paste it there under “No camera?”.',
      passOld: 'The link is too old. On the phone, scan the game’s code again.',
      passTaken: 'Another phone used the same code. On the phone, scan the game’s code again.',
      passNoContact: 'The phone could not be reached. Is it on the same Wi-Fi as this computer? Guest networks often keep devices apart.',
    },
    sv: {
      title: 'Ute och cyklar',
      joinTitle: 'Var med från din telefon',
      step1: 'Skanna koden med telefonens kamera.',
      step2: 'Telefonen visar då en egen kod: håll upp den mot den här kameran.',
      camOn: 'Slå på kameran',
      camWhy: 'Kameran läser bara telefonernas koder: inget spelas in eller skickas någonstans.',
      camStarting: 'Kameran startar…',
      camNone: 'Ingen kamera hittades. Telefonerna kan vara med ändå: se ”Ingen kamera?” nedan.',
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
      setSummary: '{rounds} rundor · {turns} · {ink} · {time}',
      turnsEach: '{n} drag var', turnsEach1: '1 drag var',
      inkWord_little: 'lite bläck', inkWord_some: 'lagom med bläck', inkWord_lots: 'mycket bläck', inkWord_line: 'ett streck per drag',
      timeEach: '{s} s per drag', timeNone: 'ingen klocka',
      choosing: 'väljer namn…',
      away: 'borta',
      remove: 'Ta bort {name}',
      vip: 'startar spelet',
      round: 'Runda {n} av {of}',
      categoryIs: 'Kategori: {cat}',
      revealTitle: 'Titta på telefonen',
      revealText: 'Håll fingret på kortet för att se ordet. En av er får inget ord: den är ute och cyklar och ritar som om den visste.',
      goOn: 'Fortsätt utan dem',
      drawsNow: '{name} ritar',
      turnOf: 'Drag {n} av {of}',
      ink: 'Bläck',
      oneLine: 'Ett streck, tills fingret lyfts',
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
      askNo: 'Fortsätt spela',
      pause: 'Paus',
      paused: 'Pausat',
      resume: 'Fortsätt',
      letIn: 'Släpp in en telefon igen',
      rejoinTitle: 'Tillbaka i spelet',
      rejoinText: 'Skanna koden och håll sedan upp telefonen mot kameran.',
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
      inkOpt_little: 'Lite', inkOpt_some: 'Lagom', inkOpt_lots: 'Mycket', inkOpt_line: 'Ett streck',
      lineNote: 'Bläcket tar aldrig slut, men det blir ett streck per drag: draget tar slut när fingret lyfts.',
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
      refused_removed: 'Du togs bort ur spelet.',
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
      yourLine: 'Din tur: ett streck!',
      lineHint: 'Lyft fingret och draget är slut.',
      pass: 'Stå över',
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
      pointsShort: '{n} p',
      pointsShort1: '1 p',
      youGotAway: 'Du kom undan!',
      youCaught: 'Du åkte fast!',
      theyGotAway: '{name} kom undan.',
      theyCaught: '{name} åkte fast.',
      youWon: 'Du vann!',
      placeIs: 'Plats {n} av {of}, med {s}',
      lostTitle: 'Kontakten bröts',
      lostText: 'Telefonen tappade kontakten med spelet. Skanna koden på storskärmen igen, eller en kod på telefonen hos en spelare som är med, för att komma tillbaka: du behåller din plats och dina poäng.',
      lostTextDoor: 'Telefonen tappade kontakten med spelet. Skanna en kod på telefonen hos en spelare som är med (Släpp in en spelare igen) för att komma tillbaka: du behåller din plats och dina poäng.',
      badTitle: 'Länken fungerar inte',
      badText: 'Skanna spelets kod igen.',
      and: '{a} och {b}',
      noCam: 'Ingen kamera?',
      noCamText: 'Tryck på ”Kopiera som länk” under koden på telefonen, få över länken till den här datorn (delat urklipp, ett meddelande till dig själv) och klistra in den här, eller öppna den i den här webbläsaren. Det räcker att en spelare kommer in: den spelaren kan sedan släppa in de andra från sin telefon.',
      pasteLabel: 'En telefons länk',
      pastePh: 'Klistra in en telefons länk här',
      pasteGo: 'Släpp in',
      pasteBad: 'Det där är ingen länk från en telefon. Tryck på ”Kopiera som länk” under koden på telefonen.',
      pasteJoin: 'Det där är länken man går med via. Här ska länken från telefonens egen kod in.',
      showCodeDoor: 'Visa koden för telefonen vars kod du skannade.',
      connWaitDoor: 'Väntar på att den telefonen ska läsa den.',
      connSlowDoor: 'Inte läst än? Håll telefonerna stilla, 15 till 30 cm isär, med den här skärmen ljust inställd.',
      connOldDoor: 'Koden har blivit för gammal. Skanna den andra telefonens kod igen.',
      noCamPhone: 'Har storskärmen ingen kamera?',
      copyLink: 'Kopiera som länk',
      sendLink: 'Skicka…',
      copied: 'Kopierad. Klistra in den på storskärmen, under ”Ingen kamera?”.',
      copyHere: 'Kopiera länken och klistra in den på storskärmen, under ”Ingen kamera?”:',
      shareText: 'Ute och cyklar: öppna länken i webbläsaren som visar spelet.',
      doorOpen: 'Släpp in en spelare',
      doorBack: 'Släpp in en spelare igen',
      doorStep1: 'Den nya spelaren skannar koden med sin telefons kamera.',
      doorStep2: 'Spelarens telefon visar då en egen kod: rikta den här telefonens kamera mot den.',
      doorWait: 'Hämtar en kod…',
      doorReady: 'Rikta kameran mot koden på den nya spelarens telefon.',
      doorGot: 'Uppfattat: ansluter…',
      doorIn: 'Inne! Koden ovan är ny, för nästa spelare.',
      doorOld: 'Koden var för gammal. Låt spelaren skanna koden ovan igen.',
      doorTaken: 'En annan telefon hann använda samma kod. Låt spelaren skanna koden ovan igen.',
      doorOther: 'Den koden hör till ett annat spel.',
      doorNoContact: 'Telefonen gick inte att nå. Är telefonerna på samma wifi? Gästnätverk håller ofta isär enheterna.',
      doorJoin: 'Det där är en kod att gå med via. Kameran ska se koden som den nya spelarens telefon visar när den har skannat koden ovan.',
      doorCamDenied: 'Kameran fick inte användas. Tillåt den för sidan i webbläsaren och försök igen.',
      doorCamNone: 'Den här telefonens kamera går inte att använda här. En annan spelare som är med kan släppa in nya spelare.',
      doorWho: 'Med i spelet: {list}',
      startLead: 'Ett ritspel för 3 till 10 spelare, var och en på sin egen telefon.',
      startPocket: 'Starta ett spel på den här telefonen',
      startPocketNote: 'Med bara telefoner: de andra går med genom att skanna en kod på den här telefonen.',
      startTv: 'Det här är storskärmen',
      startTvNote: 'För en surfplatta eller dator som visar bilden för alla.',
      startJoinNote: 'För att gå med i ett spel som pågår: skanna dess kod med kameran.',
      roomOr: 'Eller gå till {addr} på telefonen och skriv koden',
      roomNeeds: 'Telefonerna behöver internet; de behöver inte vara på samma wifi.',
      roomOpening: 'Öppnar ett rum…',
      roomLost: 'Ingen kontakt med spelets server. Försöker igen…',
      wayDirect: 'Inget internet? Gå med över wifi i stället',
      wayRoom: 'Gå med med en rumskod i stället',
      wayFell: 'Spelets server går inte att nå, så telefonerna går med över wifi.',
      wayRetry: 'Försök med servern igen',
      rejoinRoom: 'En telefon som har spelet öppet kommer tillbaka av sig själv. Annars: skanna koden, eller gå till {addr} och skriv {code}.',
      roomConn: 'Ansluter till spelet…',
      awayLost: 'Ingen kontakt med spelet. Försöker igen…',
      awayHost: 'Spelet är borta. Väntar på att det kommer tillbaka…',
      lostTextRoom: 'Telefonen nådde inte spelet. Kontrollera att telefonen har internet och försök igen: du behåller din plats och dina poäng.',
      goneEnded: 'Spelet är slut, eller så har dess sida stängts.',
      goneReplaced: 'En annan sida tog över din plats i spelet.',
      tryAgain: 'Försök igen',
      codeLabel: 'Gå med i ett spel: skriv koden på storskärmen',
      codeField: 'Spelets kod',
      codeGo: 'Gå med',
      codeBad: 'En kod är fyra bokstäver.',
      codeNone: 'Inget spel har koden {code}. Kontrollera den på storskärmen.',
      doorRoom: 'Eller så går de till {addr} på sin telefon och skriver koden',
      letInFirst: 'Släpp in de andra: det behövs minst {n} spelare.',
      hostBtn: 'Spelet',
      hostTitle: 'Spelet',
      hostKeep: 'Den här telefonen sköter spelet: håll den vaken och kvar på sidan tills spelet är slut.',
      hostLobby: 'Väntrummet',
      votedSoFar: 'Har röstat: {n} av {of}.',
      setSource: 'Orden',
      sourceGame: 'Spelets',
      sourcePlayers: 'Spelarnas egna',
      sourceNote: 'Varje spelare skriver kategorier och ord på sin telefon i väntrummet. Den som skrev rundans ord är aldrig den som är ute och cyklar i den.',
      sumOwn: 'spelarnas egna ord',
      roundN: 'Runda {n}',
      wordsTitle: 'Dina ord',
      wordsLead: 'Skriv en kategori och ett ord i den, som de andra ska rita. Med ett ord som är ditt är du aldrig den som är ute och cyklar. Håll det för dig själv!',
      wordCat: 'Kategori',
      wordWord: 'Ord',
      wordAdd: 'Lägg till',
      wordTake: 'Ta tillbaka ordet i {cat}',
      wordsNone: 'inget ord än', wordsOne: '1 ord', wordsMany: '{n} ord',
      needWords: 'Väntar på ord från {list}.',
      needWordsN: 'Väntar på ord från {n} spelare.',
      needYourWord: 'Skriv minst ett ord: spelet kan inte börja utan det.',
      ownEnough: 'Orden räcker till {r}.',
      rounds1: '1 runda', roundsN: '{n} rundor', roundsRange: '{a} till {b} rundor',
      ownNone: 'Inget av orden går att använda: skriv nya.',
      word_ok: 'Tillagt.',
      word_empty: 'Skriv både en kategori och ett ord.',
      word_full: '{n} ord som väntar är max.',
      word_same: 'Det ordet har du redan.',
      word_used: 'Det ordet har redan spelats: skriv ett annat.',
      word_started: 'Spelet har börjat.',
      wordBy: 'Ordet kom från {name}.',
      wordByYou: 'Ordet var ditt.',
      passTitle: 'En telefons länk',
      passSending: 'Lämnar över länken till spelet i den här webbläsaren…',
      passTaking: 'Spelet har fått länken: ansluter…',
      passDone: 'Telefonen är med. Du kan stänga den här fliken.',
      passNoGame: 'Inget spel är öppet i den här webbläsaren. Öppna länken i webbläsaren som visar spelet, eller klistra in den där under ”Ingen kamera?”.',
      passOld: 'Länken är för gammal. Skanna spelets kod igen med telefonen.',
      passTaken: 'En annan telefon hann använda samma kod. Skanna spelets kod igen med telefonen.',
      passNoContact: 'Telefonen gick inte att nå. Är den på samma wifi som datorn? Gästnätverk håller ofta isär enheterna.',
    },
  };

  const HELP = {
    en: [
      ['The game', `
        <p>A drawing game for 3 to 10 players. Each player draws on their own phone. A big screen (a computer, best on a TV) shows the picture and the scores, or you play with the phones only.</p>
        <p>Every round has a category and a word. Everyone sees the category; everyone but one sees the word. That one is <b>out cycling</b> (<i>ute och cyklar</i>, the Swedish for having no idea what is going on), and no one knows who it is.</p>`],
      ['Joining', `
        <p>Open this page on the computer that shows the game. Each player scans the big screen’s code with the phone’s camera, which opens the game on the phone. The phone then shows a code of its own: hold it up to the computer’s camera. That is all: the phone is in.</p>
        <p><b>Without a camera on the computer</b> the first phone gets in by a link: press <i>Copy as a link</i> (or <i>Send…</i>) under the phone’s code, get the link to the computer, and paste it under <i>No camera?</i>, or open it in the browser that shows the game. After that, anyone who is in can let the others in from their phone: <i>Let a player in</i> shows a code for the new player to scan, and reads the code that their phone then shows, with the phone’s own camera.</p>
        <p>The phones and the computer talk to each other directly over the Wi-Fi, so all must be on the same network. No server is used and nothing is sent anywhere else. Guest networks and some work or school networks keep devices apart; a home network works.</p>
        <p>The first player in starts the game from their phone, or anyone at the computer presses Start.</p>`, `
        <p>Open this page on the computer that shows the game. Each player scans the big screen’s code with the phone’s camera, which opens the game on the phone: the phone is in. Or go to {addr} on the phone and type the four letters shown beside the code.</p>
        <p>The phones and the computer then talk through a small server on the internet, which passes their messages on and keeps none of them. Every device needs the internet; they need not be on the same network.</p>
        <p><b>Without the internet</b>, choose <i>No internet? Join over the Wi-Fi instead</i> under the code (the game does so by itself when the server cannot be reached). The phones and the computer then talk directly over the Wi-Fi and must be on the same network: a home network works, while guest networks and some work or school networks keep devices apart. Joining takes two steps that way: the phone scans the big screen’s code and then shows a code of its own, which is held up to the computer’s camera. With no camera on the computer the first phone gets in by a link (<i>Copy as a link</i> or <i>Send…</i> under the phone’s code, pasted under <i>No camera?</i> or opened in the browser that shows the game), and anyone who is in can then let the others in from their phone: <i>Let a player in</i>.</p>
        <p>The first player in starts the game from their phone, or anyone at the computer presses Start.</p>`],
      ['With phones only', `
        <p>Open this page on a phone and choose <i>Start a game on this phone</i>. That phone runs the game and plays in it; the others join through <i>Let a player in</i>, on that phone or on the phone of anyone who is in. Every phone shows the picture, the votes and the scores.</p>
        <p>The phone that runs the game must stay awake and on this page until the game is over: if the page is closed there, the game is gone. Its button at the top (the gear) has the settings and what the big screen otherwise does: skipping a turn, a pause, ending the game.</p>`, `
        <p>Open this page on a phone and choose <i>Start a game on this phone</i>. That phone runs the game and plays in it; the others join through <i>Let a player in</i>, on that phone or on the phone of anyone who is in: it shows a code to scan, and the four letters to type at {addr}. Every phone shows the picture, the votes and the scores.</p>
        <p>The phone that runs the game must stay awake and on this page until the game is over: if the page is closed there, the game is gone. Its button at the top (the gear) has the settings and what the big screen otherwise does: skipping a turn, a pause, ending the game.</p>`],
      ['A round', `
        <ol>
          <li><b>Your card.</b> Hold your finger on the card on your phone to see the word, or that you are out cycling. Keep it to yourself.</li>
          <li><b>Drawing.</b> In turn, each player adds to the one picture with a little ink. Lift your finger and draw again while the ink lasts; Undo takes a line back. With <i>One line</i> chosen in the settings the ink has no end, but a turn is one line: it ends when you lift your finger, and nothing is taken back (a tap alone leaves no mark and costs no turn). Everyone has the same number of turns, in an order drawn at random: anyone may start, the one out cycling too.</li>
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
      ['Your own words', `
        <p>In the settings, <i>The words</i> can be <i>The players’ own</i>. Then everyone writes categories and words on their phone in the waiting room, at least one each and ${G.MAX_OWN} at the most, and the game can start when all have. In each round the one out cycling is drawn among all the players, whether they have words left or not, and the word then comes from one of the others, picked at random among those who have words left. So whoever wrote the word knows it, and is never the one out cycling; who it was is told when the round is over.</p>
        <p>A round is played while at least ${G.OWN_WRITERS} players have words left: with fewer, someone could work out whose word it is, and so who is not out cycling. The game ends when the rounds set have been played or the words run out, whichever comes first.</p>`],
      ['Hints', `
        <p>If you know the word, draw something that shows you know it, but not so much that the one out cycling can guess it.</p>
        <p>If you are out cycling, watch the others’ lines closely, and draw something that could belong to almost anything in the category.</p>`],
      ['If a phone loses contact', `
        <p>A phone that is locked, or leaves the page, loses contact after a few seconds. To come back, scan the game’s code again: the big screen shows it when someone is away, and so does the phone of any player who is in (<i>Let a player back in</i>, at the top). You are back with your points. While someone is away the game goes on: their turn can be skipped, and the votes are counted without them.</p>`, `
        <p>A phone that is locked, or leaves the page, loses contact after a few seconds, and finds its way back by itself when the page is shown again: you are back with your points. If the page was closed, scan the game’s code again or type its letters: the big screen shows them when someone is away (<i>Let a phone back in</i>), and so does the phone of any player who is in (<i>Let a player back in</i>, at the top). While someone is away the game goes on: their turn can be skipped, and the votes are counted without them.</p>
        <p>A phone that joined over the Wi-Fi does not come back by itself: it scans the game’s code again.</p>`],
      ['Settings', `
        <p>The gear button sets the number of rounds, the turns each player gets in a round, the ink a turn (or one line a turn, with no end of ink), the time a turn, and where the words come from: the game’s categories, a list of your own written there, or words that the players write on their phones. The settings are kept on the device that runs the game.</p>`],
    ],
    sv: [
      ['Spelet', `
        <p>Ett ritspel för 3 till 10 spelare. Var och en ritar på sin egen telefon. En storskärm (en dator, gärna kopplad till tv:n) visar bilden och poängen, eller så spelar ni med bara telefonerna.</p>
        <p>Varje runda har en kategori och ett ord. Alla ser kategorin; alla utom en ser ordet. Den som inte vet är <b>ute och cyklar</b>, och ingen vet vem det är.</p>`],
      ['Att vara med', `
        <p>Öppna sidan på datorn som visar spelet. Varje spelare skannar storskärmens kod med telefonens kamera, och spelet öppnas på telefonen. Telefonen visar då en egen kod: håll upp den mot datorns kamera. Klart: telefonen är med.</p>
        <p><b>Har datorn ingen kamera</b> kommer den första telefonen in med en länk: tryck på <i>Kopiera som länk</i> (eller <i>Skicka…</i>) under telefonens kod, få över länken till datorn och klistra in den under <i>Ingen kamera?</i>, eller öppna den i webbläsaren som visar spelet. Sedan kan alla som är med släppa in de andra från sin telefon: <i>Släpp in en spelare</i> visar en kod som den nya spelaren skannar, och läser sedan med telefonens egen kamera den kod som spelarens telefon visar.</p>
        <p>Telefonerna och datorn pratar med varandra direkt över wifi, så alla måste vara på samma nätverk. Ingen server används och inget skickas någon annanstans. Gästnätverk och en del jobb- och skolnätverk håller isär enheterna; ett hemnätverk fungerar.</p>
        <p>Den som kom med först startar spelet från sin telefon, eller så trycker någon vid datorn på Starta.</p>`, `
        <p>Öppna sidan på datorn som visar spelet. Varje spelare skannar storskärmens kod med telefonens kamera, och spelet öppnas på telefonen: telefonen är med. Eller gå till {addr} på telefonen och skriv de fyra bokstäverna som står bredvid koden.</p>
        <p>Telefonerna och datorn pratar sedan via en liten server på internet, som skickar deras meddelanden vidare och inte sparar något av dem. Alla enheter behöver internet; de behöver inte vara på samma nätverk.</p>
        <p><b>Utan internet</b>: välj <i>Inget internet? Gå med över wifi i stället</i> under koden (spelet gör det självt när servern inte går att nå). Då pratar telefonerna och datorn direkt över wifi och måste vara på samma nätverk: ett hemnätverk fungerar, medan gästnätverk och en del jobb- och skolnätverk håller isär enheterna. Att gå med tar då två steg: telefonen skannar storskärmens kod och visar sedan en egen kod, som hålls upp mot datorns kamera. Har datorn ingen kamera kommer den första telefonen in med en länk (<i>Kopiera som länk</i> eller <i>Skicka…</i> under telefonens kod, inklistrad under <i>Ingen kamera?</i> eller öppnad i webbläsaren som visar spelet), och sedan kan alla som är med släppa in de andra från sin telefon: <i>Släpp in en spelare</i>.</p>
        <p>Den som kom med först startar spelet från sin telefon, eller så trycker någon vid datorn på Starta.</p>`],
      ['Med bara telefoner', `
        <p>Öppna sidan på en telefon och välj <i>Starta ett spel på den här telefonen</i>. Den telefonen sköter spelet och är själv med; de andra går med via <i>Släpp in en spelare</i>, på den telefonen eller på telefonen hos någon som redan är med. Varje telefon visar bilden, rösterna och poängen.</p>
        <p>Telefonen som sköter spelet måste vara vaken och kvar på sidan tills spelet är slut: stängs sidan där är spelet borta. Knappen högst upp på den (kugghjulet) har inställningarna och det som storskärmen annars gör: hoppa över ett drag, paus, avsluta spelet.</p>`, `
        <p>Öppna sidan på en telefon och välj <i>Starta ett spel på den här telefonen</i>. Den telefonen sköter spelet och är själv med; de andra går med via <i>Släpp in en spelare</i>, på den telefonen eller på telefonen hos någon som redan är med: där visas en kod att skanna, och de fyra bokstäverna att skriva på {addr}. Varje telefon visar bilden, rösterna och poängen.</p>
        <p>Telefonen som sköter spelet måste vara vaken och kvar på sidan tills spelet är slut: stängs sidan där är spelet borta. Knappen högst upp på den (kugghjulet) har inställningarna och det som storskärmen annars gör: hoppa över ett drag, paus, avsluta spelet.</p>`],
      ['En runda', `
        <ol>
          <li><b>Ditt kort.</b> Håll fingret på kortet i telefonen för att se ordet, eller att du är ute och cyklar. Visa det inte för någon.</li>
          <li><b>Ritandet.</b> I tur och ordning ritar var och en vidare på samma bild, med lite bläck. Lyft fingret och rita igen så länge bläcket räcker; Ångra tar tillbaka ett streck. Med <i>Ett streck</i> valt i inställningarna tar bläcket aldrig slut, men ett drag är ett enda streck: det tar slut när du lyfter fingret, och inget går att ångra (ett tryck utan streck lämnar inget märke och kostar inget drag). Alla får lika många drag, i en ordning som lottas: vem som helst kan börja, även den som är ute och cyklar.</li>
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
      ['Egna ord', `
        <p>I inställningarna kan <i>Orden</i> vara <i>Spelarnas egna</i>. Då skriver alla kategorier och ord på sin telefon i väntrummet, minst ett var och högst ${G.MAX_OWN}, och spelet kan starta när alla har gjort det. I varje runda lottas den som är ute och cyklar bland alla spelare, oavsett om de har ord kvar eller inte, och ordet tas sedan från en av de andra, slumpad bland dem som har ord kvar. Den som skrev ordet kan det alltså, och är aldrig den som är ute och cyklar; vem det var berättas när rundan är slut.</p>
        <p>En runda spelas så länge minst ${G.OWN_WRITERS} spelare har ord kvar: med färre kunde någon räkna ut vems ordet är, och därmed vem som inte är ute och cyklar. Spelet tar slut när det inställda antalet rundor har spelats eller orden tar slut, vilket som kommer först.</p>`],
      ['Tips', `
        <p>Vet du ordet: rita något som visar att du vet, men inte så mycket att den som cyklar kan gissa det.</p>
        <p>Är du ute och cyklar: titta noga på de andras streck, och rita något som kan höra till nästan vad som helst i kategorin.</p>`],
      ['Om en telefon tappar kontakten', `
        <p>En telefon som låses, eller lämnar sidan, tappar kontakten efter några sekunder. Skanna spelets kod igen för att komma tillbaka: storskärmen visar den när någon är borta, och det gör också telefonen hos varje spelare som är med (<i>Släpp in en spelare igen</i>, högst upp). Då är du tillbaka med dina poäng. Spelet fortsätter medan någon är borta: den spelarens drag kan hoppas över, och rösterna räknas ändå.</p>`, `
        <p>En telefon som låses, eller lämnar sidan, tappar kontakten efter några sekunder och hittar tillbaka av sig själv när sidan visas igen: då är du tillbaka med dina poäng. Har sidan stängts: skanna spelets kod igen eller skriv dess bokstäver. Storskärmen visar dem när någon är borta (<i>Släpp in en telefon igen</i>), och det gör också telefonen hos varje spelare som är med (<i>Släpp in en spelare igen</i>, högst upp). Spelet fortsätter medan någon är borta: den spelarens drag kan hoppas över, och rösterna räknas ändå.</p>
        <p>En telefon som gick med över wifi kommer inte tillbaka av sig själv: den skannar spelets kod igen.</p>`],
      ['Inställningar', `
        <p>Kugghjulet ställer in antalet rundor, hur många drag var och en får i en runda, bläcket per drag (eller ett streck per drag, utan slut på bläcket), tiden per drag, och varifrån orden kommer: spelets kategorier, en egen lista som skrivs där, eller ord som spelarna skriver på sina telefoner. Inställningarna sparas på enheten som sköter spelet.</p>`],
    ],
  };

  let lang = root.lang === 'sv' ? 'sv' : 'en';

  function t(key, vars) {
    let s = (WORDS[lang] && WORDS[lang][key]) != null ? WORDS[lang][key] : WORDS.en[key];
    if (s == null) {
      // no such text: the key stands in for it, and the tests are told
      s = String(key);
      if (!test.missed.includes(s)) test.missed.push(s);
    }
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
    document.querySelectorAll('[data-t-ph]').forEach((el) => { el.placeholder = t(el.getAttribute('data-t-ph')); });
  }

  function wordsText(n) {
    return n === 1 ? t('wordsOne') : n ? t('wordsMany', { n }) : t('wordsNone');
  }

  // Whose words the game waits for: by name while they are few.
  function waitingFor(names) {
    return names.length > 4 ? t('needWordsN', { n: names.length }) : t('needWords', { list: listText(names) });
  }

  // "4 rounds", or "3 to 5 rounds" where it depends on who is picked.
  function roundsText(r) {
    if (r.least !== r.most) return t('roundsRange', { a: r.least, b: r.most });
    return r.most === 1 ? t('rounds1') : t('roundsN', { n: r.most });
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
    reader: null,
    lastRead: '',
    lastReadAt: 0,
    joinUrl: '',
    rotateTimer: null,
    boardSize: 0,
    paintQueued: false,
    recent: [],
    pocket: false,          // the game runs on a phone: nothing of the big screen is shown
    lobbyWhy: '',           // why the last Start did not start (a key of WORDS)
    bc: null,
    relay: null,            // the game's end of the relay, where the site has one
    room: '',               // the room's code there
    way: 'direct',          // how the phones are let in now: 'room' (by the code) or 'direct' (over the Wi-Fi)
    wantDirect: false,      // the Wi-Fi was chosen
    roomWait: false,        // the room is given a moment to open
    roomTimer: null,
    held: new Map(),        // player id -> the timer of a place held
    offerUrl: '',
    offerNum: null,
  };

  function tvSettings() {
    const s = loadStore(STORE);
    const d = G.DEFAULTS;
    const x = s.settings || {};
    const pickNum = (v, list, def) => (list.includes(v) ? v : def);
    return {
      rounds: pickNum(x.rounds, [3, 4, 5, 6, 8, 10], d.rounds),
      turns: pickNum(x.turns, [1, 2, 3], d.turns),
      ink: ['little', 'some', 'lots', 'line'].includes(x.ink) ? x.ink : d.ink,
      timer: pickNum(x.timer, [0, 20, 30, 45, 60, 90], d.timer),
      cats: Array.isArray(x.cats) ? x.cats.filter((id) => W.CATS.some((c) => c.id === id)) : null,
      custom: typeof x.custom === 'string' ? x.custom.slice(0, 6000) : '',
      source: x.source === 'players' ? 'players' : 'game',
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

  // The same as someone types it.
  // (without the .html: the folder of the game's files answers at that
  // address, cyklar/index.html, and sends a phone on to the page)
  function joinShort() {
    return joinBase().replace(/^https?:\/\//, '').replace(/\.html$/, '');
  }

  // What runs a game, on the big screen or on a phone: the match, the
  // offers, the clock.
  function startHost() {
    tv.settings = tvSettings();
    tv.recent = Array.isArray(loadStore(STORE).recent) ? loadStore(STORE).recent : [];
    tv.m = G.createMatch({ seed: CY.test.seed || ((Math.random() * 2 ** 32) >>> 0), settings: tv.settings });
    tv.m.settings.lang = lang;
    tv.host = new N.Host({ onOffer: showOffer, onUsed: offerUsed });
    // a room at the relay, where the site has one: the phones come in by its code
    if (N.relayAddress()) {
      tv.relay = new N.RelayHost({
        onLink: wireLink,
        onRoom: (code) => { tv.room = code; applyWay(); },
        onState: (state) => {
          if (state === 'lost' && tv.way === 'room') waitForRoom();
          applyWay();
        },
      });
      tv.way = 'room';
      waitForRoom();
      tv.relay.open();
      // the page goes: so does the room, and its phones are told
      window.addEventListener('pagehide', (e) => { if (!e.persisted) tv.relay.close(); });
    }
    tv.clock = setInterval(tvTick, 200);
    listenForLinks();
    window.addEventListener('beforeunload', (e) => {
      if (tv.m.phase !== 'lobby' || tv.links.size > (tv.pocket ? 1 : 0)) { e.preventDefault(); e.returnValue = ''; }
    });
  }

  function startTv() {
    byId('cy-ph').hidden = true;
    byId('cy-tv').hidden = false;
    startHost();
    tv.reader = new Reader(byId('cy-video'), { facing: 'user', onText: readCode });
    tv.host.fresh();
    tv.rotateTimer = setInterval(() => { if (tv.m.phase === 'lobby' || offlineCount() > 0) tv.host.fresh(); }, ROTATE_MS);
    wireDialogs();
    wireTv();
    renderTv();
    camIfAllowed();
    new ResizeObserver(() => sizeBoard()).observe(byId('cy-boardwrap'));
  }

  /* ── Offers and the QR code ──────────────────────────────────────────── */

  function showOffer(entry) {
    if (tv.pocket) return;
    tv.offerUrl = joinBase() + '#j=' + entry.packed;
    tv.offerNum = entry.num;
    showWay();
  }

  /* ── The way in: by the room's code, or over the Wi-Fi ───────────────── */

  function roomOn() {
    return !!(tv.relay && tv.relay.state === 'open' && tv.room);
  }

  function roomUrl() {
    return joinBase() + '#r=' + tv.room;
  }

  // The room where there is one, or will be in a moment, unless the Wi-Fi
  // was chosen.
  function wayNow() {
    if (!tv.relay || tv.wantDirect) return 'direct';
    return roomOn() || tv.roomWait ? 'room' : 'direct';
  }

  function waitForRoom() {
    tv.roomWait = true;
    clearTimeout(tv.roomTimer);
    tv.roomTimer = setTimeout(() => { tv.roomWait = false; applyWay(); }, ROOM_WAIT_MS);
  }

  // After anything that may have changed it: the room opened or was lost,
  // its moment ran out, the other way was chosen.
  function applyWay() {
    const way = wayNow();
    const changed = way !== tv.way;
    tv.way = way;
    if (tv.pocket) { if (tv.m) sendViews(); return; }
    if (changed && tv.reader) {
      const panel = !byId('cy-rejoin').hidden;
      if (panel) closeRejoin();
      camNote('');
      if (way === 'room') camStop();
      else if (tv.m.phase === 'lobby') camIfAllowed();
      if (panel) openRejoin();
      renderCam();
    }
    showWay();
    if (tv.m) sendViews();
  }

  // "Or go to <the page> on the phone and type the code", the page's
  // address standing out.
  function orGoTo(box, key) {
    const parts = t(key, { addr: '\u0001' }).split('\u0001');
    box.textContent = '';
    box.append(parts[0], el('strong', { class: 'cy-roomaddr', text: joinShort() }), parts[1] || '');
  }

  // The join card and the rejoin panel, for the way in that is open now.
  function showWay() {
    if (tv.pocket) return;
    const room = tv.way === 'room';
    const on = roomOn();
    const url = room ? (on ? roomUrl() : '') : tv.offerUrl;
    tv.joinUrl = url;
    const box = byId('cy-qr');
    const shown = lang + ' ' + url;
    if (box.dataset.shown !== shown) {
      const svg = url ? CY_QR.svg(CY_QR.encode(url, { level: 'M' }), { border: 3, label: t('step1') }) : '';
      box.innerHTML = svg;
      byId('cy-qr2').innerHTML = svg;
      box.dataset.shown = shown;
    }
    if (room) delete box.dataset.num;
    else if (tv.offerNum != null) box.dataset.num = tv.offerNum;
    byId('cy-qrnote').textContent = !room ? (url ? t('qrNote') : '') : on ? '' : t(tv.relay.state === 'lost' ? 'roomLost' : 'roomOpening');
    const code = on ? tv.room : '····';
    byId('cy-join').dataset.way = tv.way;
    byId('cy-step2').hidden = room;
    byId('cy-step-code').hidden = !room;
    orGoTo(byId('cy-roomtext'), 'roomOr');
    byId('cy-roomcode').textContent = code;
    // the other way
    byId('cy-wayline').hidden = !tv.relay;
    if (tv.relay) {
      const fell = !room && !tv.wantDirect;
      byId('cy-waytext').textContent = fell ? t('wayFell') : '';
      byId('cy-waybtn').textContent = t(room ? 'wayDirect' : fell ? 'wayRetry' : 'wayRoom');
    }
    // a phone coming back during the game
    byId('cy-rejoin').dataset.way = tv.way;
    byId('cy-rejoin-text').textContent = room ? t('rejoinRoom', { addr: joinShort(), code }) : t('rejoinText');
    byId('cy-cam-slot2').hidden = room;
    byId('cy-rejoin-code').hidden = !room;
    byId('cy-rejoin-code').textContent = code;
  }

  function otherWay() {
    if (!tv.relay) return;
    if (tv.way === 'room') tv.wantDirect = true;
    else {
      tv.wantDirect = false;
      waitForRoom();
      tv.relay.nudge();
    }
    applyWay();
  }

  function offlineCount() {
    return tv.m.players.filter((p) => !p.online).length;
  }

  /* ── Reading codes with a camera ─────────────────────────────────────── */

  // The browser's own reader of codes where it has one, else jsQR, fetched
  // when a camera first needs it.
  const scan = { detector: null, jsqr: null };

  async function scanner() {
    if (scan.detector || scan.jsqr) return true;
    if (typeof BarcodeDetector !== 'undefined' && !CY.test.noDetector) {
      try {
        const f = await BarcodeDetector.getSupportedFormats();
        if (f.includes('qr_code')) { scan.detector = new BarcodeDetector({ formats: ['qr_code'] }); return true; }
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
    if (typeof jsQR !== 'undefined') { scan.jsqr = jsQR; return true; }
    return false;
  }

  // A camera that looks for handshakes: the big screen's, which looks at
  // the phones, and a phone's, which looks at another phone. onText gets
  // each handshake it sees, as the text of its code.
  class Reader {
    constructor(video, opts) {
      this.video = video;
      this.facing = opts.facing;   // 'user' (towards the room) or 'environment' (a phone's back)
      this.onText = opts.onText;
      this.state = 'off';          // off | starting | on | denied | none
      this.stream = null;
      this.timer = null;
      this.canvas = null;
    }

    // Resolves to where it got: 'on', 'denied' or 'none', or 'off' when it
    // was stopped while starting.
    async start() {
      if (this.state === 'on' || this.state === 'starting') return this.state;
      this.state = 'starting';
      const md = navigator.mediaDevices;
      if (!md || !md.getUserMedia) { this.state = 'none'; return this.state; }
      let stream;
      try {
        stream = await md.getUserMedia({ video: { facingMode: this.facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      } catch (e) {
        if (this.state === 'starting') this.state = e && (e.name === 'NotFoundError' || e.name === 'OverconstrainedError') ? 'none' : 'denied';
        return this.state;
      }
      if (this.state !== 'starting') { stream.getTracks().forEach((tr) => tr.stop()); return this.state; }
      this.stream = stream;
      // a camera that faces its user is shown as a mirror: a phone moved left moves left
      let facing = this.facing;
      try { facing = stream.getVideoTracks()[0].getSettings().facingMode || facing; } catch (e) { /* as asked for */ }
      this.video.classList.toggle('cy-mirror', facing === 'user');
      this.video.srcObject = stream;
      try { await this.video.play(); } catch (e) { /* plays when it can */ }
      if (this.state !== 'starting') return this.state;
      this.state = 'on';
      this.loop();
      return this.state;
    }

    stop() {
      clearTimeout(this.timer);
      this.timer = null;
      if (this.stream) this.stream.getTracks().forEach((tr) => tr.stop());
      this.stream = null;
      this.video.srcObject = null;
      if (this.state === 'on' || this.state === 'starting') this.state = 'off';
    }

    async loop() {
      clearTimeout(this.timer);
      if (this.state !== 'on') return;
      const v = this.video;
      try {
        if (v.readyState >= 2 && v.videoWidth && await scanner()) {
          let texts = [];
          if (scan.detector) {
            const r = await scan.detector.detect(v);
            texts = (r || []).map((x) => x.rawValue).filter(Boolean);
          } else if (scan.jsqr) {
            const scale = Math.min(1, 800 / v.videoWidth);
            const w = Math.round(v.videoWidth * scale);
            const h = Math.round(v.videoHeight * scale);
            if (!this.canvas) this.canvas = document.createElement('canvas');
            this.canvas.width = w;
            this.canvas.height = h;
            const ctx = this.canvas.getContext('2d', { willReadFrequently: true });
            ctx.drawImage(v, 0, 0, w, h);
            const r = scan.jsqr(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
            if (r && r.data) texts = [r.data];
          }
          // of several codes in view: a phone's own before one to join by
          const hands = texts.filter((x) => N.carried(x));
          const text = hands.find((x) => N.carried(x).info.kind === 'a') || hands[0];
          if (text && this.state === 'on') await this.onText(text);
        }
      } catch (e) { /* a frame that could not be read */ }
      if (this.state === 'on') this.timer = setTimeout(() => this.loop(), scan.detector ? 150 : 250);
    }
  }

  /* ── The big screen's camera ─────────────────────────────────────────── */

  // (by a room's code no camera is needed: it stays off)
  async function camStart() {
    if (tv.pocket || tv.way === 'room' || tv.camState === 'on' || tv.camState === 'starting') return;
    tv.camState = 'starting';
    camNote(t('camStarting'));
    renderCam();
    const s = await tv.reader.start();
    if (s === 'off') return;   // turned off while it started
    tv.camState = s;
    if (s !== 'on') {
      camNote(t(s === 'none' ? 'camNone' : 'camDenied'), 'bad');
      renderCam();
      return;
    }
    camNote(t('camReady'));
    renderCam();
    // with the camera allowed, the browser offers its real address on the
    // network rather than a .local name: a new offer, easier to reach
    tv.host.fresh();
  }

  function camStop() {
    if (tv.pocket) return;
    tv.reader.stop();
    if (tv.camState === 'on' || tv.camState === 'starting') tv.camState = 'off';
    renderCam();
  }

  function camNote(text, kind) {
    tv.camNote = text;
    tv.camNoteKind = kind || '';
    const n = byId('cy-camnote');
    n.textContent = text;
    n.dataset.kind = kind || '';
    // by a room's code there is no camera to say it beside
    const r = byId('cy-roomnote');
    r.textContent = text;
    r.dataset.kind = kind || '';
  }

  // A camera allowed before starts by itself.
  function camIfAllowed() {
    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions.query({ name: 'camera' }).then((p) => { if (p.state === 'granted') camStart(); }).catch(() => {});
    }
  }

  function renderCam() {
    const on = tv.camState === 'on';
    byId('cy-camview').hidden = !on && tv.camState !== 'starting';
    byId('cy-camon').hidden = on || tv.camState === 'starting';
    const n = byId('cy-camnote');
    if (!tv.camNote && !on) n.textContent = t('camWhy');
    const box = byId('cy-cam');
    // no camera to be had: the way in without one is laid open
    if (box.dataset.state !== tv.camState && (tv.camState === 'none' || tv.camState === 'denied')) byId('cy-nocam').open = true;
    box.dataset.state = tv.camState;
  }

  /* ── A phone's half of the handshake ─────────────────────────────────── */

  // However it came: read by a camera (the big screen's, or a phone's that
  // passed it on), pasted, or in a link opened in this browser. Resolves
  // to {ok: true}, or {ok: false, why}.
  async function takeAnswer(text) {
    const c = N.carried(text);
    if (!c) return { ok: false, why: 'unreadable' };
    if (c.info.kind !== 'a') return { ok: false, why: 'not an answer' };
    const r = await tv.host.accept(c.packed);
    if (r.ok) wireLink(r.link);
    return r.ok ? { ok: true } : { ok: false, why: r.why };
  }

  const TAKE_WHY = {
    'too old': 'camOld', taken: 'camTaken', 'another room': 'camOther', 'no contact': 'camNoContact', refused: 'camNoContact',
    unreadable: 'pasteBad', 'not an answer': 'pasteJoin',
  };

  // What became of it, on the big screen. (A phone that got in says so
  // itself when it has said who it is.)
  function noteTaken(r) {
    if (r.ok || r.why === 'again') return;
    camNote(t(TAKE_WHY[r.why] || 'camOld'), 'bad');
  }

  // A code read off a phone by the big screen's camera.
  async function readCode(text) {
    const now = Date.now();
    if (text === tv.lastRead && now - tv.lastReadAt < 6000) return;
    tv.lastRead = text;
    tv.lastReadAt = now;
    const c = N.carried(text);
    if (!c || c.info.kind !== 'a') return;
    camNote(t('camGot'), 'busy');
    noteTaken(await takeAnswer(c.packed));
  }

  // A phone's link pasted on the big screen.
  async function pasteCode(text) {
    const c = N.carried(text);
    if (c && c.info.kind === 'a') camNote(t('camGot'), 'busy');
    const r = await takeAnswer(text);
    noteTaken(r);
    return r;
  }

  // A phone's link opened in this browser (cyklar.html#a=...) is handed
  // over by its tab: the game takes it, and says what became of it.
  function listenForLinks() {
    if (typeof BroadcastChannel === 'undefined') return;
    const bc = new BroadcastChannel('cyklar');
    bc.onmessage = async (e) => {
      const d = e.data;
      if (!d || d.t !== 'answer' || typeof d.text !== 'string') return;
      const c = N.carried(d.text);
      if (!c || c.info.kind !== 'a') return;
      if (c.info.tag.slice(0, 4).join() !== tv.host.room.join()) return;   // another game's, in another tab
      bc.postMessage({ t: 'taking', text: c.packed });
      camNote(t('camGot'), 'busy');
      const r = await takeAnswer(c.packed);
      noteTaken(r);
      bc.postMessage({ t: 'took', text: c.packed, ok: r.ok, why: r.ok ? '' : r.why });
    };
    tv.bc = bc;
  }

  /* ── Phones that let others in ───────────────────────────────────────── */

  // A phone asks for a code to show: an offer of its own from the game.
  // The same one while it is fresh, so that a phone that puts its code
  // away and shows it again shows the one someone may just have scanned;
  // two at most are kept for a phone.
  async function doorOpen(link) {
    link.door = true;
    link.spares = (link.spares || []).filter((e) => !e.used && tv.host.offers.get(e.num) === e);
    let e = link.spares[link.spares.length - 1];
    if (!e || Date.now() - e.made > DOOR_FRESH_MS) {
      if (link.sparing) return;   // one is on its way
      link.sparing = true;
      try { e = await tv.host.spare(); } finally { link.sparing = false; }
      if (link.closed) { tv.host.drop(e); return; }
      link.spares.push(e);
      while (link.spares.length > 2) tv.host.drop(link.spares.shift());
    }
    if (link.door) link.send({ t: 'offer', url: joinBase() + '#j=' + e.packed, num: e.num });
  }

  // An offer has been answered: a phone that shows it gets another.
  function offerUsed(entry) {
    for (const link of tv.links.values()) {
      if (link.door && link.spares && link.spares.includes(entry)) doorOpen(link);
    }
  }

  // An answer that a phone's camera read, passed on by the phone.
  async function relay(link, text) {
    if (typeof text !== 'string' || text.length > 600) return;
    const r = await takeAnswer(text);
    if (r.why === 'again') return;
    link.send({ t: 'relayed', ok: r.ok, why: r.ok ? '' : r.why });
  }

  /* ── Phones: messages in ─────────────────────────────────────────────── */

  // A link through the relay that went by itself (its phone's connection,
  // or the game's own): the phone finds its way back, and says who it is
  // again on a new link. Its place is held meanwhile, so that a second
  // without contact costs no one a turn. A phone that the game has not
  // heard from for a while ('silent') has had its time already.
  const HELD = new Set(['left', 'replaced', 'relay lost']);

  function wireLink(link) {
    link.pid = null;
    link.onmessage = (msg) => fromPhone(link, msg);
    link.onclose = (why) => {
      link.door = false;
      for (const e of link.spares || []) tv.host.drop(e);
      link.spares = [];
      const pid = link.pid;
      if (!pid || tv.links.get(pid) !== link) return;
      tv.links.delete(pid);
      lineCut(pid);
      if (link.relay && HELD.has(why)) {
        clearTimeout(tv.held.get(pid));
        tv.held.set(pid, setTimeout(() => { tv.held.delete(pid); playerGone(pid); }, HOLD_MS));
      } else playerGone(pid);
    };
  }

  // One line a turn: a line that its phone was drawing when its contact
  // went is taken back. The turn stays the player's (while their place is
  // held, or when the phone is back on a new link), to draw the line anew.
  function lineCut(pid) {
    if (!G.cutLine(tv.m, pid)) return;
    broadcast({ t: 'un', id: pid }, pid);
    paintSoon();
    renderTurnSoon();
    sendSoon();
  }

  function playerGone(pid) {
    if (tv.links.has(pid)) return;
    G.leave(tv.m, pid, Date.now());
    if (tv.m.phase === 'lobby') delete tv.avatars[pid];
    afterChange();
  }

  function unhold(pid) {
    const held = tv.held.has(pid);
    clearTimeout(tv.held.get(pid));
    tv.held.delete(pid);
    return held;
  }

  function fromPhone(link, msg) {
    const m = tv.m;
    if (msg.t === 'hi') {
      const pid = typeof msg.pid === 'string' ? msg.pid.slice(0, 24) : randomId();
      const old = tv.links.get(pid);
      if (old && old !== link) { old.pid = null; old.close('replaced'); }
      const held = unhold(pid);   // back before its place was let go: it never left
      lineCut(pid);               // (a page opened anew in the middle of its line)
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
      if (!held) camNote(p.name ? t(r.back ? 'camBack' : 'camWelcome', { name: p.name }) : t('camPhoneIn'), 'good');
      link.send({ t: 'welcome', pid, back: r.back, named: !!p.name, colours: G.COLOURS });
      // the others' faces, and this one's to the others
      for (const [id, a] of Object.entries(tv.avatars)) if (id !== pid) link.send({ t: 'av', id, a });
      if (tv.avatars[pid]) broadcast({ t: 'av', id: pid, a: tv.avatars[pid] }, pid);
      if (m.cur) for (const msg of picMessages()) link.send(msg);
      // words of their own that the phone kept (its page was opened anew
      // in the waiting room): handed in again
      if (m.phase === 'lobby' && Array.isArray(msg.words)) {
        for (const w of msg.words.slice(0, G.MAX_OWN)) {
          if (w && typeof w.cat === 'string' && typeof w.word === 'string') G.addWord(m, pid, w.cat, w.word);
        }
      }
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
      case 'se': {
        // (with one line a turn: the turn ends with the line, and a tap is taken back)
        const how = G.strokeEnd(m, pid, Date.now());
        if (how === 'turn') changed = true;
        else if (how === 'tap') { broadcast({ t: 'un', id: pid }, pid); paintSoon(); changed = 'ink'; }
        else if (how) {
          broadcast({ t: 'se', id: pid }, pid);
          if (m.cur.ink <= 0) inkOut(pid);
          changed = 'ink';
        }
        break;
      }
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
      case 'word': {
        const r = typeof msg.cat === 'string' && typeof msg.word === 'string' ? G.addWord(m, pid, msg.cat, msg.word) : { ok: false, why: 'empty' };
        link.send({ t: 'worded', ok: r.ok, why: r.ok ? '' : r.why });
        changed = r.ok;
        break;
      }
      case 'unword':
        changed = G.takeWord(m, pid, Number(msg.k));
        break;
      case 'door':
        if (msg.on) doorOpen(link);
        else link.door = false;
        break;
      case 'relay':
        relay(link, msg.text);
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
      v.pocket = tv.pocket;   // no big screen: the phones show the picture and the scores too
      v.room = tv.way === 'room' && roomOn() ? tv.room : '';   // the code a phone can let others in by
      if (tv.m.phase === 'lobby' && tv.m.settings.source === 'players') v.own = G.ownRounds(tv.m);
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
    const flush = () => {
      out.push({ t: out.length ? 'pic+' : 'pic', s: part });
      part = [];
      size = 0;
    };
    for (const st of G.strokesOf(tv.m)) {
      // (one line a turn can be longer than a message holds: its points go
      // in pieces, each after the first marked as more of the same line)
      for (let at = 0, first = true; first || at < st.pts.length; first = false) {
        const pts = st.pts.slice(at, at + PIC_PTS);
        at += pts.length;
        const n = pts.length * 5 + 40;
        if (part.length && size + n > 48000) flush();
        part.push(first ? { id: st.id, pts, turn: st.turn } : { id: st.id, pts, turn: st.turn, more: true });
        size += n;
      }
    }
    flush();
    return out;
  }

  function keepPicture() {
    const h = tv.m.history[tv.m.history.length - 1];
    if (!h) return;
    const colours = {};
    const names = {};
    tv.m.players.forEach((p) => { colours[p.id] = p.color; names[p.id] = p.name; });
    tv.gallery.push({ n: h.n, word: h.word, cat: tv.m.cur.cat, cyclist: names[h.cyclist] || '', strokes: h.strokes, colours });
    // the game's words are left alone for some games; the players' own are theirs to keep
    if (!h.by) {
      tv.recent.push(G.fold(h.word));
      saveTv();
    }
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

  // The waiting room says what is missing (too few players, a player
  // with no word handed in); tv.lobbyWhy what else stopped a start.
  function tvStart() {
    const m = tv.m;
    if (m.phase !== 'lobby') return false;
    m.settings = Object.assign({}, tv.settings, { lang });
    tv.lobbyWhy = '';
    if (!G.canStart(m).ok) {
      renderTv();
      return false;
    }
    // a player still choosing a name gets one
    m.players.forEach((p, k) => { if (!p.name) G.profile(m, p.id, { name: (lang === 'sv' ? 'Spelare ' : 'Player ') + (k + 1) }); });
    tv.gallery = [];
    tv.paused = false;
    const r = G.start(m, picker());
    if (!r.ok) {
      if (r.why === 'words') tv.lobbyWhy = m.settings.source === 'players' ? 'ownNone' : 'needCat';
      afterChange();
      return false;
    }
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

  // The same players once more: at once where the game can start, else
  // from the waiting room (too few are left, or words are to be written).
  function tvAgain() {
    const m = tv.m;
    if (m.phase !== 'final') return false;
    G.toLobby(m);
    for (const id of Object.keys(tv.avatars)) if (!G.player(m, id)) delete tv.avatars[id];
    if (!tvStart()) openLobby();
    return true;
  }

  function tvToLobby() {
    G.toLobby(tv.m);
    openLobby();
  }

  function openLobby() {
    tv.paused = false;
    afterChange();
    if (tv.pocket) return;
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

  function ownWords() {
    return tv.m.settings.source === 'players';
  }

  function roundLine() {
    const m = tv.m;
    return (ownWords() ? t('roundN', { n: m.round }) : t('round', { n: m.round, of: m.settings.rounds })) + ' · ' + t('categoryIs', { cat: m.cur ? m.cur.cat : '' });
  }

  function renderTv() {
    if (tv.pocket) { renderHost(); return; }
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
    else status.textContent = roundLine();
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
    const own = ownWords();
    const list = byId('cy-plist');
    list.textContent = '';
    m.players.forEach((p, k) => {
      // under the name: with the players' own words how many each has
      // handed in (never which), first as a narrow line cuts its end; and
      // who starts the game
      const sub = [];
      if (own && p.name) sub.push(wordsText(G.wordsOf(m, p.id).length));
      if (k === 0) sub.push(t('vip'));
      const li = el('li', { class: 'cy-pl' + (p.online ? '' : ' cy-off') },
        face(p, tv.avatars, 44),
        el('span', { class: 'cy-pl-who' },
          el('span', { class: 'cy-pl-name', text: p.name || t('choosing') }),
          sub.length ? el('span', { class: 'cy-pl-vip', text: sub.join(' · ') }) : null),
        el('button', {
          type: 'button', class: 'cy-iconbtn cy-pl-x', 'aria-label': t('remove', { name: p.name || '?' }), title: t('remove', { name: p.name || '?' }),
          onclick: () => removePlayer(p.id),
        }, '✕'));
      li.style.setProperty('--c', p.color);
      list.append(li);
    });
    byId('cy-empty').hidden = m.players.length > 0;
    byId('cy-count').textContent = m.players.length ? t('count', { n: m.players.length, max: G.MAX_PLAYERS }) : '';
    byId('cy-setsum').textContent = settingsLine();
    const c = G.canStart(m);
    byId('cy-start').disabled = !c.ok;
    byId('cy-note').textContent = lobbyNote(c);
  }

  function settingsLine() {
    const s = tv.settings;
    return t('setSummary', {
      rounds: s.rounds, turns: s.turns === 1 ? t('turnsEach1') : t('turnsEach', { n: s.turns }), ink: t('inkWord_' + s.ink), time: s.timer ? t('timeEach', { s: s.timer }) : t('timeNone'),
    }) + (s.source === 'players' ? ' · ' + t('sumOwn') : '');
  }

  // Under Start: what the game waits for, or how far the words will go.
  function lobbyNote(c) {
    const m = tv.m;
    if (!c.ok) {
      if (c.why === 'words') return waitingFor(c.missing.map((id) => playerById(id).name || '…'));
      return m.players.length ? t('needMore', { n: G.MIN_PLAYERS }) : '';
    }
    if (tv.lobbyWhy) return t(tv.lobbyWhy);
    return ownWords() ? t('ownEnough', { r: roundsText(G.ownRounds(m)) }) : '';
  }

  function removePlayer(id) {
    const link = tv.links.get(id);
    if (link) { link.send({ t: 'no', why: 'removed' }); link.close('removed'); }
    tv.links.delete(id);
    unhold(id);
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
    if (turnQueued || tv.pocket) return;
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
      if (c.line) box.append(el('div', { class: 'cy-inkrow cy-linerow' }, el('span', { text: t('oneLine') })));
      else box.append(el('div', { class: 'cy-inkrow' }, el('span', { text: t('ink') }), inkBar(c.ink, c.inkFull)));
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
      box.append(el('button', { type: 'button', class: 'cy-linkbtn cy-endgame', text: t('endGame'), onclick: () => askEnd() }));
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
        c.by && G.player(m, c.by) ? el('p', { class: 'cy-sub cy-result-by', text: t('wordBy', { name: nameOf(c.by) }) }) : null,
        el('p', { text: c.guess ? t(c.right ? (c.exact ? 'guessRight' : 'guessCounted') : 'guessWrong', { name: who, guess: c.guess }) : t('guessNone', { name: who }) }),
        el('ul', { class: 'cy-gains' }, c.ids.filter((id) => c.points[id] > 0).map((id) => {
          const p = playerById(id);
          return el('li', { style: `--c:${p.color}` }, dot(p.color), p.name, el('b', { text: ' +' + c.points[id] }));
        })),
        el('button', { type: 'button', class: 'cy-btn cy-go', id: 'cy-next', text: t(G.more(m) ? 'nextRound' : 'toFinal'), onclick: () => tvNext() }));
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
    if (tv.paintQueued || tv.pocket) return;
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
    showWay();
    if (tv.way === 'room') return;   // the code and its letters: no camera
    byId('cy-cam-slot2').append(byId('cy-cam'));
    tv.host.fresh();
    camStart();
  }

  function closeRejoin() {
    const panel = byId('cy-rejoin');
    panel.hidden = true;
    byId('cy-step2').append(byId('cy-cam'));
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
    byId('cy-waybtn').addEventListener('click', () => otherWay());
    wireFullscreen();
    // a phone's link: typed or dropped into the field and let in with the
    // button, or pasted, in the field or anywhere on the page
    const field = byId('cy-paste');
    byId('cy-pasteform').addEventListener('submit', (e) => {
      e.preventDefault();
      const text = field.value;
      if (!text.trim()) { field.focus(); return; }
      field.value = '';
      pasteCode(text);
    });
    document.addEventListener('paste', (e) => {
      const at = e.target;
      const typing = at && at !== field && (/^(INPUT|TEXTAREA)$/.test(at.tagName || '') || at.isContentEditable);
      if (typing || tv.pocket || document.querySelector('.cy-dialog[open]')) return;
      const text = e.clipboardData ? e.clipboardData.getData('text') : '';
      if (!N.carried(text)) return;   // something else: pasted as usual
      e.preventDefault();
      field.value = '';
      pasteCode(text);
    });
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
  }

  // The dialogs close at their buttons and at a click beside them; the
  // settings are read when theirs closes. Once, whatever the page is.
  let dialogsWired = false;
  function wireDialogs() {
    if (dialogsWired) return;
    dialogsWired = true;
    document.querySelectorAll('.cy-dialog').forEach((d) => {
      d.addEventListener('click', (e) => {
        if (e.target.closest('[data-close]')) d.close();
        else if (e.target === d) d.close();
      });
    });
    byId('cy-settings').addEventListener('close', () => {
      if (!tv.m) return;
      readSettings();
      renderTv();
    });
    byId('cy-ask-yes').addEventListener('click', () => {
      byId('cy-ask').close();
      if (tv.m && tv.m.phase !== 'lobby' && tv.m.phase !== 'final') tvToLobby();
    });
  }

  // "End the game now?", asked by the page itself. The browser's own box
  // for a question (confirm) stops the page until it is answered, and
  // Safari in full screen never showed it: the screen went blank and stayed
  // so.
  function askEnd() {
    const d = byId('cy-ask');
    if (d.open) return;
    d.showModal();
    byId('cy-ask-no').focus();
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
    segment(byId('cy-set-ink'), 'cy-ink', ['little', 'some', 'lots', 'line'].map((k) => [k, t('inkOpt_' + k)]), s.ink);
    segment(byId('cy-set-timer'), 'cy-timer', [[20, '20 s'], [30, '30 s'], [45, '45 s'], [60, '60 s'], [90, '90 s'], [0, t('timerOff')]], s.timer);
    segment(byId('cy-set-lang'), 'cy-lang', [['sv', 'Svenska'], ['en', 'English']], lang);
    segment(byId('cy-set-source'), 'cy-source', [['game', t('sourceGame')], ['players', t('sourcePlayers')]], s.source);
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
    // with the players' own words the game's categories and list are not asked for
    const source = byId('cy-set-source');
    const showSource = () => {
      const own = (source.querySelector('input:checked') || {}).value === 'players';
      byId('cy-set-cats').hidden = own;
      byId('cy-set-ownbox').hidden = own;
      source.querySelectorAll('p').forEach((p) => p.remove());
      if (own) source.append(el('p', { class: 'cy-setnote', text: t('sourceNote') }));
    };
    source.onchange = showSource;
    showSource();
    // one line a turn is another way to draw, not an amount of ink: said under it
    const ink = byId('cy-set-ink');
    const showInk = () => {
      ink.querySelectorAll('p').forEach((p) => p.remove());
      if ((ink.querySelector('input:checked') || {}).value === 'line') ink.append(el('p', { class: 'cy-setnote', text: t('lineNote') }));
    };
    ink.onchange = showInk;
    showInk();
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
      s.source = val('cy-source') === 'players' ? 'players' : 'game';
      // the waiting room goes by them at once: the phones ask for words, or not
      tv.m.settings = Object.assign({}, s, { lang });
      tv.lobbyWhy = '';
    }
    if (newLang && newLang !== lang) {
      lang = newLang;
      tv.m.settings.lang = lang;
      applyWords();
      if (tv.host.current) showOffer(tv.host.current);
    }
    saveTv();
    sendViews();
  }

  function openHelp() {
    const body = byId('cy-help-body');
    body.textContent = '';
    // (a part's second text is the one for a site with a relay, where the
    // phones come in by a room's code)
    const room = !!N.relayAddress();
    const addr = joinShort().replace(/[&<>"]/g, '');
    for (const [head, plain, byRoom] of HELP[lang]) {
      const html = (room && byRoom ? byRoom : plain).replace(/\{addr\}/g, addr);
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
    room: '',           // the game's, as its offers name it
    relay: null,        // by a room's code: this phone's end of the relay
    code: '',           // and the code
    answerLink: '',     // the phone's half of the handshake, as a link
    copied: false,
    wordNote: '',       // what became of the last word handed in (a key of WORDS)
    wordsKept: '',
    thumbBig: false,
  };

  // "Let a player in": this phone shows a code of its own from the game,
  // and reads the new phone's answer with its camera.
  const door = { open: false, phase: '', url: '', num: 0, room: '', reader: null, cam: 'off', note: '', kind: '', last: '', lastAt: 0, timer: null };

  function phoneMe() {
    const s = loadStore(PHONE_STORE);
    if (!s.pid) s.pid = randomId();
    s.name = typeof s.name === 'string' ? s.name.slice(0, 16) : '';
    s.avatar = Array.isArray(s.avatar) ? s.avatar : null;
    s.words = s.words && typeof s.words.room === 'string' && Array.isArray(s.words.list) ? s.words : null;
    saveStore(PHONE_STORE, s);
    return s;
  }

  function savePhone() {
    saveStore(PHONE_STORE, { pid: ph.me.pid, name: ph.me.name, color: ph.me.color, avatar: ph.me.avatar, words: ph.me.words });
  }

  // The words of its own that this phone has waiting in this game: kept,
  // so that a page opened anew in the waiting room hands them in again.
  function storedWords() {
    const w = ph.me.words;
    if (!w || w.room !== ph.room) return [];
    return w.list.filter((x) => x && typeof x.cat === 'string' && typeof x.word === 'string').slice(0, G.MAX_OWN);
  }

  function keepWords(v) {
    const list = (v.mine || []).map((w) => ({ cat: w.cat, word: w.word }));
    const now = JSON.stringify([ph.room, list]);
    if (now === ph.wordsKept) return;
    ph.wordsKept = now;
    ph.me.words = list.length ? { room: ph.room, list } : null;
    savePhone();
  }

  function connNote(text) {
    byId('cy-ph-connote').textContent = text;
  }

  function startPhone() {
    byId('cy-tv').hidden = true;
    byId('cy-ph').hidden = false;
    ph.me = phoneMe();
    wireDialogs();
    wirePhone();
    if (/^#r=/.test(location.hash)) { startRoomPhone(location.hash.slice(3)); return; }
    const packed = location.hash.replace(/^#j=/, '');
    try {
      ph.guest = new N.Guest(packed);
    } catch (e) {
      show('bad');
      return;
    }
    ph.room = ph.guest.room;
    // the code scanned was on a phone: that phone reads the answer
    const dr = ph.guest.door;
    byId('cy-ph-connlead').setAttribute('data-t', dr ? 'showCodeDoor' : 'showCode');
    byId('cy-ph-connlead').textContent = t(dr ? 'showCodeDoor' : 'showCode');
    show('connect');
    connNote('');
    ph.guest.answer().then((answer) => {
      const qr = CY_QR.encode(answer, { level: 'L' });
      byId('cy-ph-qr').innerHTML = CY_QR.svg(qr, { border: 3 });
      byId('cy-ph-qr').setAttribute('aria-label', t(dr ? 'showCodeDoor' : 'showCode'));
      byId('cy-ph-qr').dataset.answer = answer;
      // for a big screen with no camera: the same as a link
      ph.answerLink = joinBase() + '#a=' + answer;
      byId('cy-ph-linkrow').hidden = dr;
      byId('cy-ph-send').hidden = !navigator.share;
      connNote(t(dr ? 'connWaitDoor' : 'connWait'));
      ph.connTimer = setTimeout(() => { if (!ph.link && !ph.copied) connNote(t(dr ? 'connSlowDoor' : 'connSlow')); }, 25000);
      setTimeout(() => { if (!ph.link) connNote(t(dr ? 'connOldDoor' : 'connOld')); }, 170000);
      return ph.guest.opened;
    }).then((link) => {
      clearTimeout(ph.connTimer);
      connNote(t('connLink'));
      byId('cy-ph-linkrow').hidden = true;
      linked(link);
    }).catch(() => show('bad'));
  }

  // By a room's code (#r=XXXX, scanned or typed): through the relay, in
  // one step. The phone's end there keeps the connection up, and hands
  // over a link each time there is one: when the phone comes in, and when
  // it, or the game, has found its way back.
  function startRoomPhone(text) {
    byId('cy-ph-qr').hidden = true;
    byId('cy-ph-linkrow').hidden = true;
    if (!N.relayAddress()) { show('bad'); return; }
    const code = N.roomTyped(text);
    if (!code) {
      startChoice();
      codeNote(t('codeBad'));
      return;
    }
    ph.code = code;
    ph.room = 'r' + code;
    const lead = byId('cy-ph-connlead');
    lead.setAttribute('data-t', 'roomConn');
    lead.textContent = t('roomConn');
    show('connect');
    connNote('');
    ph.relay = new N.RelayGuest(code, { onLink: linked, onState: () => renderAway(), onGone: relayGone });
    ph.relay.open();
  }

  // The relay's last word: no game has the code (or has it any more), the
  // game closed this phone's connection, or the relay was out of reach for
  // minutes.
  function relayGone(why) {
    if (ph.lost) return;   // the game said why itself
    if (why === 'no room' && !ph.link) {
      const code = ph.code;
      ph.relay = null;
      startChoice();
      codeNote(t('codeNone', { code }));
      return;
    }
    if (why === 'full') { refused('refused_full'); return; }
    lostContact(why === 'no room' ? 'goneEnded' : why === 'removed' ? 'goneReplaced' : 'lostTextRoom');
  }

  // While the way to the game is being found again nothing can be said to
  // it: the phone says so, over whatever it shows.
  function renderAway() {
    const s = ph.relay && !ph.lost ? ph.relay.state : '';
    const out = s === 'lost' || s === 'waiting';
    const text = out ? t(s === 'waiting' ? 'awayHost' : 'awayLost') : '';
    if (ph.relay && !ph.lost && ph.screen === 'connect' && !ph.link) connNote(text);
    byId('cy-ph-away').hidden = !out || !ph.link || ['connect', 'start', 'lost', 'bad', 'pass'].includes(ph.screen);
    byId('cy-ph-awaytext').textContent = text;
  }

  // In contact with the game: over the Wi-Fi, through the relay, or within
  // the page when the game runs on this phone. A link through the relay
  // that goes is followed by another; any other is gone for good.
  function linked(link) {
    const again = !!ph.link;
    ph.link = link;
    link.onmessage = (msg) => fromTv(msg);
    link.onclose = () => {
      if (!link.relay) { lostContact(); return; }
      if (ph.pad) ph.pad.cancel();
      closeDoor();
      renderAway();
    };
    // (the game's picture and ink are taken anew by a phone that is back)
    if (again) ph.turnKey = '';
    else if (link.relay) connNote(t('connLink'));
    link.send({ t: 'hi', pid: ph.me.pid, name: ph.me.name, color: ph.me.color, avatar: ph.me.avatar, ready: ph.profileDone, words: storedWords() });
  }

  // The phone's half of the handshake as a link, for a big screen with no
  // camera: on the clipboard, or to another app.
  async function copyLink(link, field, done) {
    if (!link) return;
    let ok = false;
    try {
      await navigator.clipboard.writeText(link);
      ok = true;
    } catch (e) { /* not allowed: the link is shown, to be copied by hand */ }
    field.hidden = ok;
    if (!ok) {
      field.value = link;
      field.focus();
      field.select();
    }
    done(ok);
  }

  function sendLink() {
    if (!navigator.share || !ph.answerLink) return;
    const p = navigator.share({ title: t('title'), text: t('shareText'), url: ph.answerLink });
    if (p && p.catch) p.catch(() => {});
  }

  function lostContact(why) {
    if (ph.lost) return;
    ph.lost = true;
    if (ph.pad) ph.pad.cancel();
    closeDoor();
    // where the way back is: a game with no big screen has its codes on the phones
    const key = why || ((ph.v ? ph.v.pocket : ph.guest && ph.guest.door) ? 'lostTextDoor' : 'lostText');
    byId('cy-ph-losttext').setAttribute('data-t', key);
    byId('cy-ph-losttext').textContent = t(key);
    // by a room's code the way back is the same address: the page opened anew
    byId('cy-ph-retry').hidden = !ph.code;
    show('lost');
    releaseWake();
  }

  // The game will not have this phone, or not now.
  function refused(key) {
    closeDoor();
    connNote(t(key));
    show('connect');
    byId('cy-ph-qr').textContent = '';
    byId('cy-ph-connlead').hidden = true;
    byId('cy-ph-linkrow').hidden = true;
    ph.lost = true;
    renderAway();
  }

  function show(name) {
    ph.screen = name;
    document.querySelectorAll('.cy-ph-screen').forEach((s) => { s.hidden = s.dataset.screen !== name; });
    byId('cy-ph-top').hidden = ['connect', 'bad', 'lost', 'start', 'pass'].includes(name);
    root.dataset.screen = name;
    if (name === 'board') sizePhoneBoard();
    if (ph.relay) renderAway();
  }

  function fromTv(msg) {
    switch (msg.t) {
      case 'welcome':
        ph.colours = msg.colours || G.COLOURS;
        // (a phone whose place was held is back in the waiting room too:
        // with a name it goes on from where it was, without one it has
        // its name to choose)
        if (!ph.profileDone && (!msg.back || msg.named === false)) { if (ph.screen !== 'profile') toProfile(); }
        else if (!ph.profileDone && ph.screen !== 'profile') ph.profileDone = true;
        if (ph.profileDone) keepAwake();
        break;
      case 'no':
        refused(msg.why === 'full' ? 'refused_full' : msg.why === 'removed' ? 'refused_removed' : 'refused_started');
        break;
      case 'v':
        ph.v = msg.v;
        ph.vAt = performance.now();
        if (msg.v.lang && msg.v.lang !== lang) { lang = msg.v.lang; applyWords(); }
        keepWords(msg.v);
        renderPhone();
        break;
      case 'worded':
        // a word handed in: taken (the field is free for the next), or why not
        ph.wordNote = msg.ok ? 'word_ok' : 'word_' + msg.why;
        if (msg.ok) byId('cy-ph-wword').value = '';
        if (ph.screen === 'wait') renderWords();
        break;
      case 'offer':
        door.url = typeof msg.url === 'string' ? msg.url : '';
        door.num = msg.num;
        renderDoor();
        break;
      case 'relayed':
        doorNote(t(msg.ok ? 'doorIn' : DOOR_WHY[msg.why] || 'doorOld'), msg.ok ? 'good' : 'bad');
        break;
      case 'av':
        ph.avatars[msg.id] = msg.a;
        if (ph.screen === 'wait' || ph.screen === 'vote') renderPhone();
        break;
      case 'pic':
      case 'pic+': {
        if (msg.t === 'pic') ph.pic = [];
        for (const s of Array.isArray(msg.s) ? msg.s : []) {
          const pts = Array.isArray(s.pts) ? s.pts : [];
          const last = ph.pic[ph.pic.length - 1];
          // (more of a line too long for one message)
          if (s.more && last && last.id === s.id) for (const n of pts) last.pts.push(n);
          else ph.pic.push({ id: s.id, pts, turn: s.turn });
        }
        paintPhone();
        break;
      }
      case 'sb':
        ph.pic.push({ id: msg.id, pts: [msg.x, msg.y] });
        paintPhone();
        break;
      case 'sm': {
        const s = lastOf(msg.id);
        if (s && Array.isArray(msg.p)) { for (const n of msg.p) s.pts.push(n); paintPhoneSoon(); }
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

  // My points in the top line: in full where the line has room for that,
  // else in few letters (the buttons of a phone that runs the game, and the
  // one for letting someone back in, take room from them).
  function fitInfo() {
    const el = byId('cy-ph-info');
    const v = ph.v;
    const me = v && myPlayer();
    if (!me || v.phase === 'lobby') { el.textContent = ''; return; }
    const one = me.score === 1;
    el.textContent = one ? t('pointsAll1') : t('pointsAll', { n: me.score });
    // (a text cut by less than a pixel is as wide as its box in whole pixels: measured as text)
    const text = document.createRange();
    text.selectNodeContents(el);
    if (text.getBoundingClientRect().width > el.getBoundingClientRect().width + 0.05) {
      el.textContent = one ? t('pointsShort1') : t('pointsShort', { n: me.score });
    }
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
    }
    const inRound = v.role != null;
    byId('cy-ph-peek').hidden = !inRound || !['draw', 'vote'].includes(v.phase);
    // a code shown to let someone in is put away when the game moves on,
    // or wants this player's line
    if (door.open && (door.phase !== v.phase || door.room !== (v.room || '') || (v.phase === 'draw' && v.who === ph.me.pid))) closeDoor();
    else if (door.open) renderDoor();
    // someone is away: any phone can let them back in
    const away = v.phase !== 'lobby' && v.phase !== 'final' && v.players.some((p) => !p.online);
    byId('cy-ph-doorbtn').hidden = !away;
    byId('cy-ph-hostbtn').hidden = role !== 'pocket';
    fitInfo();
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

  function ownWordsOn(v) {
    return !!v.settings && v.settings.source === 'players';
  }

  function renderWait() {
    const v = ph.v;
    const me = myPlayer();
    show('wait');
    const own = ownWordsOn(v);
    const on = v.players.filter((p) => p.online);
    const enough = on.length >= G.MIN_PLAYERS;
    // with the players' own words: those who have handed in none yet
    const missing = own ? on.filter((p) => !p.words) : [];
    byId('cy-ph-waith').textContent = t('youreIn', { name: (me && me.name) || ph.me.name || '' });
    byId('cy-ph-waittext').textContent = v.pocket && !enough ? t('letInFirst', { n: G.MIN_PLAYERS }) : v.vip ? t('youStart') : t('waitStart');
    const ul = byId('cy-ph-plist');
    ul.textContent = '';
    for (const p of v.players) {
      ul.append(el('li', { style: `--c:${p.color}` }, face(p, Object.assign({}, ph.avatars, { [ph.me.pid]: ph.me.avatar }), 30),
        el('span', { class: 'cy-ph-pname', text: p.name || t('choosing') }),
        own && p.name ? el('span', { class: 'cy-ph-pwords' + (p.words ? '' : ' cy-none'), text: wordsText(p.words) }) : null));
    }
    byId('cy-ph-words').hidden = !own;
    if (own) renderWords();
    // with no big screen the phones are the way in: the first thing to do while too few are in
    byId('cy-ph-door').classList.toggle('cy-go', !!v.pocket && !enough);
    const start = byId('cy-ph-start');
    start.hidden = !v.vip;
    start.disabled = !enough || missing.length > 0;
    let note = '';
    if (v.vip && !enough) note = v.pocket ? '' : t('needMore', { n: G.MIN_PLAYERS });   // (with no big screen the line above says it)
    else if (own && me && !me.words) note = t('needYourWord');
    else if (v.vip && missing.length) note = waitingFor(missing.map((p) => p.name || '…'));
    else if (v.vip && own && v.own) note = t('ownEnough', { r: roundsText(v.own) });
    byId('cy-ph-waitnote').textContent = note;
    // the phone that runs the game has its settings here too
    const host = role === 'pocket';
    byId('cy-ph-setline').hidden = !host;
    if (host) byId('cy-ph-setsum').textContent = settingsLine();
  }

  // The player's own words that wait: the categories only, as the phone
  // lies in the open. A word is seen while it is written, then no more.
  function renderWords() {
    const v = ph.v;
    const mine = (v && v.mine) || [];
    const ul = byId('cy-ph-wordlist');
    ul.textContent = '';
    for (const w of mine) {
      const label = t('wordTake', { cat: w.cat });
      ul.append(el('li', {}, el('span', { class: 'cy-ph-wcat', text: w.cat }), el('span', { class: 'cy-ph-wdots', 'aria-hidden': 'true', text: '•••' }),
        el('button', { type: 'button', class: 'cy-iconbtn cy-pl-x', 'data-k': String(w.k), 'aria-label': label, title: label }, '✕')));
    }
    const full = mine.length >= G.MAX_OWN;
    byId('cy-ph-wadd').disabled = full;
    const key = full ? 'word_full' : ph.wordNote;
    const note = byId('cy-ph-wordnote');
    note.textContent = key ? t(key, { n: G.MAX_OWN }) : '';
    note.dataset.kind = !key || key === 'word_ok' ? '' : 'bad';
    // the game's categories, to pick one from
    const list = byId('cy-ph-catlist');
    if (list.dataset.lang !== lang) {
      list.dataset.lang = lang;
      list.textContent = '';
      for (const c of W.CATS) list.append(el('option', { value: lang === 'sv' ? c.sv : c.en }));
    }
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
    // with the players' own words the rounds are as many as the words allow
    byId('cy-ph-revh').textContent = (ownWordsOn(v) ? t('roundN', { n: v.round }) : t('round', { n: v.round, of: v.rounds })) + ' · ' + t('categoryIs', { cat: v.cat });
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
        // (lines of this turn already in the picture: a phone back in the middle of its turn)
        ph.myStrokes = ph.pic.filter((s) => s.id === ph.me.pid && s.turn === v.turn).map((s) => s.pts);
        if (navigator.vibrate) { try { navigator.vibrate(120); } catch (e) { /* no buzz */ } }
      }
    }
    show('board');
    root.classList.toggle('cy-myturn', mine);
    const who = v.who ? v.players.find((p) => p.id === v.who) : null;
    const line = byId('cy-ph-turn');
    line.textContent = '';
    if (v.phase === 'draw' && who) {
      // with no big screen: how far the round has come, too
      line.append(dot(who.color), mine ? t(ph.ink <= 0 ? 'outOfInk' : oneLine() ? 'yourLine' : 'yourTurn') : t('theirTurn', { name: who.name }) + (v.pocket ? ' · ' + t('turnOf', { n: v.turn + 1, of: v.turns }) : ''));
    } else if (v.phase === 'reveal') line.append(t('revealTitle'));
    else if (v.phase === 'vote') line.append(t('voteTitle'));
    byId('cy-ph-tools').hidden = !mine;
    // one line a turn: no ink to show and nothing to take back; the button passes
    const one = oneLine();
    byId('cy-ph-ink').hidden = one;
    byId('cy-ph-undo').hidden = one;
    byId('cy-ph-linehint').hidden = !one;
    byId('cy-ph-done').textContent = t(one ? 'pass' : 'done');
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

  // While a line grows, under the finger or as it comes from another phone:
  // the picture painted once a frame at most (with one line a turn a line can
  // have thousands of points, and a finger moves more often than a frame).
  function paintPhoneSoon() {
    if (ph.paintQueued) return;
    ph.paintQueued = true;
    requestAnimationFrame(() => { ph.paintQueued = false; paintPhone(); });
  }

  function paintPhone() {
    const c = byId('cy-ph-board');
    if (!ph.v || !c.width) return;
    const colours = {};
    ph.v.players.forEach((p) => { colours[p.id] = p.color; });
    B.paint(c, ph.pic, (id) => colours[id] || '#333');
    const th = byId('cy-ph-thumb');
    if (!th.hidden) B.paint(byId('cy-ph-thumbc'), ph.pic, (id) => colours[id] || '#333');
  }

  // With no big screen the picture is on the phones while they vote, guess
  // and see how it went: a small one after the element `after`, bigger at
  // a tap. Nothing where there is a big screen (after: null puts it away).
  function placeThumb(after) {
    const th = byId('cy-ph-thumb');
    const on = !!after && !!ph.v && !!ph.v.pocket;
    th.hidden = !on;
    if (!on) return;
    const a = byId(after);
    if (a.nextElementSibling !== th) a.after(th);
    sizeThumb();
  }

  function sizeThumb() {
    const th = byId('cy-ph-thumb');
    if (th.hidden) return;
    const r = byId('cy-ph-body').getBoundingClientRect();
    const size = Math.floor(Math.max(110, Math.min(r.width - 36, 460, r.height * (ph.thumbBig ? 0.78 : 0.36))));
    B.fit(byId('cy-ph-thumbc'), size, size);
    th.setAttribute('aria-pressed', ph.thumbBig ? 'true' : 'false');
    paintPhone();
  }

  function canDraw() {
    const v = ph.v;
    if (!v || ph.lost || v.phase !== 'draw' || v.who !== ph.me.pid || v.paused) return false;
    return !(oneLine() && ph.myStrokes.length);   // one line a turn: it is drawn
  }

  // Whether the game is played with one line a turn (and no end of ink).
  function oneLine() {
    return !!(ph.v && ph.v.settings && ph.v.settings.ink === 'line');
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
    placeThumb('cy-ph-votelead');
    const note = byId('cy-ph-votenote');
    if (v.myVote) {
      const p = v.players.find((q) => q.id === v.myVote);
      // with no big screen: how many have voted, too
      const voters = (v.ids || []).filter((id) => (v.players.find((q) => q.id === id) || {}).online || (v.voted || []).includes(id)).length;
      note.textContent = t('youVoted', { name: p ? p.name : '?' }) + (v.pocket ? ' ' + t('votedSoFar', { n: (v.voted || []).length, of: voters }) : '');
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
      }
    } else {
      byId('cy-ph-guessh').textContent = t('guessing');
      byId('cy-ph-guesslead').textContent = t('othersGuess');
    }
    // with no big screen: where the votes fell, and the picture to guess from
    const accused = v.accused ? v.players.find((p) => p.id === v.accused) : null;
    byId('cy-ph-guessnote').textContent = !v.pocket ? '' : accused ? t('votesFell', { name: accused.name }) : t('noOneOut');
    placeThumb('cy-ph-guesslead');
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
      byId('cy-ph-guessnote').textContent = '';
      placeThumb('cy-ph-guesslead');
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
    // a word of the players' own: whose it was is told now
    const writer = v.by ? v.players.find((p) => p.id === v.by) : null;
    if (v.by === me) lines.push(t('wordByYou'));
    else if (writer) lines.push(t('wordBy', { name: writer.name }));
    if (v.guess) lines.push(t(v.right ? (v.exact ? 'guessRight' : 'guessCounted') : 'guessWrong', { name: cyclist ? cyclist.name : '?', guess: v.guess }));
    byId('cy-ph-restext').textContent = lines.join(' ');
    // with no big screen: the picture, and everyone's points
    placeThumb('cy-ph-restext');
    const board = byId('cy-ph-resboard');
    board.hidden = !v.pocket;
    board.textContent = '';
    if (v.pocket) {
      for (const p of v.players.slice().sort((a, b) => b.score - a.score)) {
        const gain = v.points ? v.points[p.id] : 0;
        board.append(el('li', { style: `--c:${p.color}`, class: p.online ? '' : 'cy-off' }, dot(p.color), el('span', { text: p.name }),
          p.id === v.cyclist ? bikeIcon('cy-mark-bike') : null, gain ? el('em', { text: '+' + gain }) : null, el('b', { text: String(p.score) })));
      }
    }
    const next = byId('cy-ph-next');
    next.hidden = !v.vip;
    next.textContent = t(v.more ? 'nextRound' : 'toFinal');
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
    // the phone that runs the game has the match's pictures
    byId('cy-ph-hostfinal').hidden = role !== 'pocket';
  }

  /* ── Letting a player in from this phone ─────────────────────────────── */

  const DOOR_WHY = { 'too old': 'doorOld', taken: 'doorTaken', 'another room': 'doorOther', 'no contact': 'doorNoContact', refused: 'doorNoContact' };

  function openDoor() {
    if (door.open || !ph.link || !ph.link.open || ph.lost || !ph.v) return;
    door.open = true;
    door.phase = ph.v.phase;
    door.note = '';
    door.kind = '';
    door.last = '';
    // a game with a room: its code, which needs no answer read (a code of
    // the other kind is not shown meanwhile)
    const room = ph.v.room || '';
    if (room || door.room) door.url = '';
    door.room = room;
    byId('cy-door-title').textContent = t(ph.v.phase === 'lobby' ? 'doorOpen' : 'doorBack');
    byId('cy-door').showModal();
    if (room) {
      door.url = joinBase() + '#r=' + room;
      renderDoor();
      return;
    }
    renderDoor();
    // the game sends a code to show, the same one while it is fresh
    const ask = () => { if (ph.link) ph.link.send({ t: 'door', on: true }); };
    ask();
    door.timer = setInterval(ask, DOOR_ASK_MS);
    doorCam();
  }

  function closeDoor() {
    if (!door.open) return;
    door.open = false;
    clearInterval(door.timer);
    if (door.reader) door.reader.stop();
    door.cam = 'off';
    if (ph.link && !door.room) ph.link.send({ t: 'door', on: false });
    const d = byId('cy-door');
    if (d.open) d.close();
  }

  function doorNote(text, kind) {
    door.note = text;
    door.kind = kind || '';
    renderDoor();
  }

  // The phone's camera, at the back where it has one, looks for the new
  // phone's code.
  async function doorCam() {
    if (!door.reader) door.reader = new Reader(byId('cy-door-video'), { facing: 'environment', onText: doorRead });
    if (door.cam === 'on' || door.cam === 'starting') return;
    door.cam = 'starting';
    doorNote('');
    const s = await door.reader.start();
    if (!door.open) { door.reader.stop(); return; }
    if (s === 'off') return;
    door.cam = s;
    doorNote(s === 'denied' ? t('doorCamDenied') : s === 'none' ? t('doorCamNone') : '', 'bad');
  }

  // A code the camera read: a phone's answer is passed on to the game; a
  // code to join by (the camera is on the wrong code) is told to be one.
  async function doorRead(text) {
    const now = Date.now();
    if (text === door.last && now - door.lastAt < 6000) return;
    door.last = text;
    door.lastAt = now;
    const c = N.carried(text);
    if (!c || !door.open || !ph.link) return;
    if (c.info.kind !== 'a') { doorNote(t('doorJoin'), 'bad'); return; }
    doorNote(t('doorGot'), 'busy');
    ph.link.send({ t: 'relay', text: c.packed });
  }

  function renderDoor() {
    const box = byId('cy-door-qr');
    if (!door.url) {
      box.textContent = '';
      box.dataset.url = '';
    } else if (box.dataset.url !== door.url) {
      box.innerHTML = CY_QR.svg(CY_QR.encode(door.url, { level: 'M' }), { border: 3, label: t('doorStep1') });
      box.dataset.url = door.url;
    }
    const v = ph.v;
    byId('cy-door-who').textContent = v ? t('doorWho', { list: listText(v.players.filter((p) => p.online).map((p) => p.name || '…')) }) : '';
    // by the room's code: the letters to type beside it, and no camera
    const room = !!door.room;
    byId('cy-door-body').dataset.way = room ? 'room' : 'direct';
    byId('cy-door-camstep').hidden = room;
    byId('cy-door-codestep').hidden = !room;
    if (room) {
      orGoTo(byId('cy-door-codetext'), 'doorRoom');
      byId('cy-door-code').textContent = door.room;
      return;
    }
    const cam = door.cam;
    byId('cy-door-camview').hidden = cam !== 'on' && cam !== 'starting';
    byId('cy-door-camon').hidden = cam === 'on' || cam === 'starting';
    const n = byId('cy-door-note');
    n.textContent = door.note || (!door.url ? t('doorWait') : cam === 'on' ? t('doorReady') : cam === 'starting' ? t('camStarting') : t('camWhy'));
    n.dataset.kind = door.note ? door.kind : '';
  }

  /* ── The phone that runs the game ────────────────────────────────────── */

  // What the big screen's buttons do, on the phone that runs a game with
  // no big screen: in a sheet behind the gear at the top.
  function openHost() {
    byId('cy-hostsheet').showModal();
    renderHost();
  }

  function renderHost() {
    const d = byId('cy-hostsheet');
    if (!d.open) return;
    const m = tv.m;
    const c = m.cur;
    const body = byId('cy-host-body');
    body.textContent = '';
    const btn = (id, text, fn) => el('button', { type: 'button', class: 'cy-btn', id, text, onclick: () => { d.close(); fn(); } });
    if (m.phase !== 'final') body.append(el('p', { class: 'cy-host-status', id: 'cy-host-status', text: m.phase === 'lobby' || !c ? t('hostLobby') : roundLine() }));
    if (['reveal', 'vote', 'guess', 'judge'].includes(m.phase)) body.append(btn('cy-host-skip', t('goOn'), tvSkip));
    if (m.phase === 'draw') {
      body.append(btn('cy-host-skip', t('skipTurn'), tvSkip));
      if (m.settings.timer) body.append(btn('cy-host-pause', t(tv.paused ? 'resume' : 'pause'), () => setPause(!tv.paused)));
    }
    if (m.phase === 'final') {
      body.append(btn('cy-host-save', t('savePics'), savePictures), btn('cy-host-new', t('newPlayers'), tvToLobby));
    }
    if (m.phase === 'lobby') {
      // the others, to take one out
      const others = m.players.filter((p) => p.id !== ph.me.pid);
      if (others.length) {
        body.append(el('ul', { class: 'cy-host-players' }, others.map((p) => {
          const label = t('remove', { name: p.name || '?' });
          return el('li', { style: `--c:${p.color}` }, dot(p.color), el('span', { text: p.name || t('choosing') }),
            el('button', { type: 'button', class: 'cy-iconbtn cy-pl-x', 'aria-label': label, title: label, onclick: () => removePlayer(p.id) }, '✕'));
        })));
      }
    }
    body.append(btn('cy-host-settings', t('settings'), openSettings), btn('cy-host-help', t('help'), openHelp));
    if (m.phase !== 'lobby' && m.phase !== 'final') {
      body.append(btn('cy-host-end', t('endGame'), () => askEnd()));
    }
    body.append(el('p', { class: 'cy-host-keep', text: t('hostKeep') }));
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

  let phoneWired = false;
  function wirePhone() {
    if (phoneWired) return;
    phoneWired = true;
    // the phone's code as a link, for a big screen with no camera
    byId('cy-ph-copy').addEventListener('click', () => copyLink(ph.answerLink, byId('cy-ph-linktext'), (ok) => {
      ph.copied = true;
      connNote(t(ok ? 'copied' : 'copyHere'));
    }));
    byId('cy-ph-send').addEventListener('click', sendLink);
    byId('cy-ph-retry').addEventListener('click', () => location.reload());
    // letting others in
    byId('cy-ph-door').addEventListener('click', openDoor);
    byId('cy-ph-doorbtn').addEventListener('click', openDoor);
    byId('cy-door').addEventListener('close', closeDoor);
    byId('cy-door-camon').addEventListener('click', doorCam);
    byId('cy-ph-help').addEventListener('click', () => openHelp());
    // words of one's own
    byId('cy-ph-wordform').addEventListener('submit', (e) => {
      e.preventDefault();
      const cat = byId('cy-ph-wcat').value.replace(/\s+/g, ' ').trim();
      const word = byId('cy-ph-wword').value.replace(/\s+/g, ' ').trim();
      if (!cat || !word) {
        ph.wordNote = 'word_empty';
        renderWords();
        byId(cat ? 'cy-ph-wword' : 'cy-ph-wcat').focus();
        return;
      }
      if (ph.link) ph.link.send({ t: 'word', cat, word });
    });
    byId('cy-ph-wordlist').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-k]');
      if (b && ph.link) ph.link.send({ t: 'unword', k: Number(b.dataset.k) });
    });
    // the picture beside the votes, bigger at a tap
    byId('cy-ph-thumb').addEventListener('click', () => { ph.thumbBig = !ph.thumbBig; sizeThumb(); });
    new ResizeObserver(() => sizeThumb()).observe(byId('cy-ph-body'));
    // the phone that runs the game
    byId('cy-ph-hostbtn').addEventListener('click', openHost);
    byId('cy-ph-setbtn').addEventListener('click', () => openSettings());
    byId('cy-ph-savepics').addEventListener('click', () => savePictures());
    byId('cy-ph-newplayers').addEventListener('click', () => tvToLobby());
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
      onDraw: () => paintPhoneSoon(),
      onEnd: (pts) => {
        if (ph.link) ph.link.send({ t: 'se' });
        if (oneLine() && B.inkOf(pts) - B.DOT < G.TAP) {
          // a tap is no line (the rules take it back too): nothing is left, and the turn goes on
          ph.myStrokes = ph.myStrokes.filter((s) => s !== pts);
          ph.pic = ph.pic.filter((s) => s.pts !== pts);
          ph.ink = ph.v.inkFull;
          renderInk();
          paintPhone();
        } else if (ph.ink <= 0) byId('cy-ph-turn').textContent = t('outOfInk');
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
    new ResizeObserver(() => fitInfo()).observe(byId('cy-ph-top'));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && ph.profileDone && !ph.lost) keepAwake();
    });
  }

  /* ══ STARTING ═══════════════════════════════════════════════════════ */

  let role = '';

  // A game with no big screen: this phone runs it, with nothing of the big
  // screen shown, and plays in it over a link within the page. The others
  // come in through the codes that the phones show (Let a player in).
  function startPocket() {
    role = 'pocket';
    root.classList.add('cy-phone');
    byId('cy-tv').hidden = true;
    byId('cy-ph').hidden = false;
    tv.pocket = true;
    startHost();
    ph.me = phoneMe();
    ph.room = tv.host.room.map((x) => x.toString(16).padStart(2, '0')).join('');
    wireDialogs();
    wirePhone();
    const [near, far] = N.pair();
    wireLink(far);
    linked(near);
  }

  // Opened plainly on a phone: a game on this phone, or the big screen.
  // Where the site has a relay, a game that is going is joined here too,
  // by its code typed.
  let choiceWired = false;
  function startChoice() {
    byId('cy-tv').hidden = true;
    byId('cy-ph').hidden = false;
    wireDialogs();
    show('start');
    byId('cy-ph-codeform').hidden = !N.relayAddress();
    codeNote('');
    if (choiceWired) return;
    choiceWired = true;
    const mark = (hash) => { try { history.replaceState(null, '', hash); } catch (e) { /* the address stays */ } };
    byId('cy-ph-pocket').addEventListener('click', () => { mark('#p'); startPocket(); }, { once: true });
    byId('cy-ph-astv').addEventListener('click', () => {
      mark('#tv');
      role = 'tv';
      root.classList.remove('cy-phone');
      startTv();
    }, { once: true });
    byId('cy-ph-help0').addEventListener('click', () => openHelp());
    byId('cy-ph-codeform').addEventListener('submit', (e) => {
      e.preventDefault();
      const field = byId('cy-ph-code');
      const code = N.roomTyped(field.value);
      if (!code) {
        codeNote(t('codeBad'));
        field.focus();
        return;
      }
      // the page is opened anew for the code, as for one scanned
      const hash = '#r=' + code;
      if (location.hash === hash) location.reload();
      else location.hash = hash;
    });
  }

  function codeNote(text) {
    byId('cy-ph-codenote').textContent = text;
  }

  // A phone's link opened in a browser (cyklar.html#a=...): its handshake
  // is handed to the game's tab in the same browser, which says what
  // became of it. With no game there, the link is shown, to be taken to
  // the browser that has one.
  const PASS_WHY = { 'too old': 'passOld', taken: 'passTaken', 'no contact': 'passNoContact', refused: 'passNoContact' };

  function startPass() {
    byId('cy-tv').hidden = true;
    byId('cy-ph').hidden = false;
    const c = N.carried(location.hash);
    if (!c || c.info.kind !== 'a') { show('bad'); return; }
    show('pass');
    const note = byId('cy-ph-passnote');
    const say = (key, kind) => {
      note.setAttribute('data-t', key);
      note.textContent = t(key);
      note.dataset.kind = kind || '';
    };
    const noGame = () => {
      say('passNoGame', 'bad');
      const link = joinBase() + '#a=' + c.packed;
      const field = byId('cy-ph-passlink');
      field.value = link;
      field.hidden = false;
      const copy = byId('cy-ph-passcopy');
      copy.hidden = false;
      copy.addEventListener('click', () => copyLink(link, field, () => { field.hidden = false; }));
    };
    say('passSending');
    if (typeof BroadcastChannel === 'undefined') { noGame(); return; }
    const bc = new BroadcastChannel('cyklar');
    let heard = false;
    bc.onmessage = (e) => {
      const d = e.data;
      if (!d || d.text !== c.packed) return;
      if (d.t === 'taking') {
        if (!heard) say('passTaking');
        heard = true;
      } else if (d.t === 'took' && d.why !== 'again') {
        heard = true;
        say(d.ok ? 'passDone' : PASS_WHY[d.why] || 'passOld', d.ok ? 'good' : 'bad');
      }
    };
    // said a few times: the game's tab may be busy, or just opening
    let n = 0;
    const post = () => {
      if (heard) return;
      if (n++ >= 6) { noGame(); return; }
      bc.postMessage({ t: 'answer', text: c.packed });
      setTimeout(post, 600);
    };
    post();
  }

  function init() {
    applyWords();
    const h = location.hash;
    if (/^#[jr]=/.test(h)) role = 'phone';
    else if (/^#a=/.test(h)) role = 'pass';
    else if (h === '#p') role = 'pocket';
    else if (h === '#tv') role = 'tv';
    else role = root.classList.contains('cy-phone') ? 'choose' : 'tv';
    root.classList.toggle('cy-phone', role !== 'tv');
    if (role === 'phone') startPhone();
    else if (role === 'pass') startPass();
    else if (role === 'pocket') startPocket();
    else if (role === 'choose') startChoice();
    else startTv();
    // another code scanned into the same tab changes only what follows the
    // # of the address: the page is opened anew for it, unless it runs a game
    window.addEventListener('hashchange', () => {
      if (role !== 'tv' && role !== 'pocket' && /^#[jar]=/.test(location.hash)) location.reload();
    });
  }

  /* ── For the tests ───────────────────────────────────────────────────── */

  function inspect() {
    if (role === 'tv') return inspectGame();
    const out = {
      role,
      screen: ph.screen,
      connected: !!(ph.link && ph.link.open),
      lost: ph.lost,
      answer: byId('cy-ph-qr').dataset.answer || '',
      link: ph.answerLink,
      viaPhone: !!(ph.guest && ph.guest.door),
      code: ph.code,
      relay: ph.relay ? ph.relay.state : '',
      away: !byId('cy-ph-away').hidden,
      pid: ph.me && ph.me.pid,
      v: ph.v,
      pic: ph.pic.map((s) => ({ id: s.id, n: s.pts.length / 2 })),
      ink: ph.ink,
      door: { open: door.open, url: door.url, room: door.room, cam: door.cam, note: door.note, kind: door.kind },
      pass: byId('cy-ph-passnote').getAttribute('data-t') || '',
      lang,
    };
    if (role === 'pocket') out.tv = inspectGame();
    return out;
  }

  // The game, where this page runs one: the big screen, or a phone.
  function inspectGame() {
    const m = tv.m;
    return {
      role,
      phase: m.phase,
      round: m.round,
      joinUrl: tv.joinUrl,
      way: tv.way,
      room: tv.room,
      relay: tv.relay ? tv.relay.state : '',
      held: [...tv.held.keys()],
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
      source: m.settings.source,
      words: m.players.map((p) => G.wordsOf(m, p.id).length),
      lang,
    };
  }

  const test = {
    base: null,
    seed: null,
    noDetector: false,
    read: (text) => readCode(text),
    paste: (text) => pasteCode(text),
    tv: () => tv,
    ph: () => ph,
    words: () => WORDS,
    missed: [],          // texts asked for that do not exist
  };

  return { init, inspect, test, t };
})();
