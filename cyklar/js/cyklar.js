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
   talking to it over a link within the page (CY_NET.pair). (That page can
   be asked for on any device, #start: a tablet that is to be drawn on.)
   And in practice (#try) a page plays the game alone, as such a phone
   does, with made-up players (cyklar-practice.js) at the other links.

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
   the phone's place meanwhile, and stands still where it can not go on
   without it ("Phones out of contact"). The two scans over the Wi-Fi are
   then the other way in, chosen under the code, and what the game falls
   back on when the relay cannot be reached.

   A game under way is written down in the browser after every change
   ("A game kept"): a page that was closed or loaded again asks whether to
   go on with it, and its phones find their way back.

   For the tests, CY.inspect() tells what is on the screen and CY.test
   holds a few levers.
   ========================================================================== */

const CY = (() => {
  'use strict';

  const G = CY_GAME;
  const N = CY_NET;
  const B = CY_BOARD;
  const W = CY_WORDS;
  const S = CY_SOUND;
  const P = CY_PRACTICE;
  const root = document.documentElement;
  const byId = (id) => document.getElementById(id);
  const STORE = 'cyklar.v1';
  const GAME_STORE = 'cyklar.game.v1';   // the game under way
  const PHONE_STORE = 'cyklar.phone.v1';
  const CANONICAL = 'https://kvotab.se/cyklar.html';
  const ROTATE_MS = 45000;
  const DOOR_FRESH_MS = 60000;   // a phone that lets others in shows the same code this long
  const DOOR_ASK_MS = 50000;     // and asks for its code again this often
  const HOLD_MS = 8000;          // a phone that came by the room's code and lost its connection: its place is held this long
  const ROOM_WAIT_MS = 5000;     // the relay has this long to open the room before the phones are let in over the Wi-Fi
  const KEPT_MS = 12 * 3600000;  // a game kept is offered again for this long,
  const KEPT_OVER_MS = 3600000;  // and one that was over (its pictures) for this long
  const BACK_ROOM_MS = 20000;    // a game taken up again waits this long for the phones in its room,
  const BACK_WIFI_MS = 180000;   // and this long where each has to scan its way back
  const STAND_MS = 1500;         // the game has stood still this long before the screens say why
  const SLEPT_MS = 4000;         // the page's clock this late: the computer was asleep, and no one's time went
  const HIDDEN_MS = 65000;       // (that of a tab behind others may tick no more than once a minute)
  const TAB_MS = 300;            // another tab that has the game says so within this
  const INK_KEPT_MS = 1500;      // while lines are drawn the game is written down this often
  const REACTIONS = ['👏', '😂', '😮', '🤔', '❤️'];
  const REACT_MS = 2600;         // what a player shows the others is seen this long,
  const REACT_GAP_MS = 350;      // and a phone sends no more than one in this time
  const STEP_HOLDS_MS = 700;     // a step has been on the screen this long before a button in it can end something
  const PRESS_MS = 1000;         // a press holds up the drawing of the big screen no longer than this
  const INK_GRACE_MS = 1500;
  const LAST_CALL_MS = 1200;    // so long before its time is up a phone sends what is chosen or written
  const LAST_WORD_MS = 250;     // what is said as this page leaves its game has this long to get away
  const READER_AGAIN_MS = 5000; // a reader of codes that could not be fetched is asked for again no sooner than this
  const THUMB_LEAST = 110;      // the picture on a phone beside the votes: no smaller than this (px)
  const PIC_PTS = 8000;         // numbers of one line in one message of a picture (40 KB)
  const OWN_TEXT = 6000;        // characters of the host's own list of words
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
      camNoReader: 'What reads the codes could not be fetched: is there internet? The phones can join all the same: see “No camera?” below.',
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
      qrNote: 'The code changes now and then; each code lets one phone in.',
      players: 'Players',
      count: '{n} of {max}',
      noPlayers: 'No one yet: scan the code to join.',
      start: 'Start',
      needMore: 'At least {n} players are needed.',
      change: 'Change',
      setSummary: '{rounds} rounds · {turns} · {ink} · {time}',
      about: 'about {n} min',
      turnsEach: '{n} turns each', turnsEach1: '1 turn each',
      inkWord_little: 'a little ink', inkWord_some: 'some ink', inkWord_lots: 'lots of ink', inkWord_line: 'one line a turn',
      timeEach: '{s} s a turn', timeNone: 'no clock',
      choosing: 'choosing a name…',
      away: 'away',
      gone: 'has left',
      remove: 'Take {name} out',
      takeOut: 'Take a player out',
      outConfirm: 'Take {name} out of the game?', outYes: 'Take out',
      cancel: 'Cancel',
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
      waitsShort: 'Waiting',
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
      savePics: 'Save the pictures', saveFailed: 'Not saved',
      endGame: 'End the game',
      endConfirm: 'End the game now?',
      closeConfirm: 'End the game? Its pictures go from all the phones: first save those you want to keep.',
      askNo: 'Keep playing',
      pause: 'Pause',
      paused: 'Paused',
      resume: 'Play on',
      letIn: 'Let a phone back in',
      rejoinTitle: 'Back in the game',
      rejoinText: 'Scan the code, then hold the phone up to the camera.',
      scores: 'Scores',
      pointsOne: '1 point', pointsMany: '{n} points',
      winsOne: '1 win', winsMany: '{n} wins',
      wasCyclist: 'was out cycling',
      picOf: 'Round {n}: {word}',
      picBy: 'out cycling: {name}',
      picCaught: '{name} was out cycling and got caught', picAway: '{name} was out cycling and got away',
      picPrev: 'The picture before', picNext: 'The next picture',
      savePic: 'Save',
      again: 'Show how it was drawn', againStop: 'Show all of it',
      linesOf: 'The lines of {name}',
      linesHint: 'Press a player to see their lines.',
      awards: 'What stood out',
      award_eye: 'Sharpest eye', awardWhy_eye: 'saw who was out cycling {n} times', awardWhy_eye1: 'saw who was out cycling once',
      award_sly: 'Slyest cyclist', awardWhy_sly: 'got away {n} times', awardWhy_sly1: 'got away once',
      award_word: 'Best guesser', awardWhy_word: 'worked out the word {n} times', awardWhy_word1: 'worked out the word once',
      award_suspect: 'Most suspected', awardWhy_suspect: 'got {n} votes but knew the word',
      award_pencil: 'Busiest pencil', awardWhy_pencil: '{n}% of all that was drawn',
      how1: 'Everyone but one sees the word on their phone.',
      how2: 'You take turns adding to one picture.',
      how3: 'Then you vote: who was out cycling?',
      copyRoom: 'Copy the link',
      copiedRoom: 'Copied',
      copyRoomHere: 'Copy here:',
      inviteText: 'Come and play Ute och cyklar: open the link on your phone.',
      // during a game
      deal: 'Deal new cards',
      dealConfirm: 'Deal the round again, with a new word? The picture is lost.',
      lateMark: 'next round',
      comesBack: 'on the way back',
      waitsBack: 'Waiting for the phones',
      standFor: 'Waiting for {list}', standForN: 'Waiting for {n} players',
      standRoom: 'The game stands still meanwhile. A phone that still has the game open comes back by itself.',
      standScan: 'The game stands still meanwhile. The phone comes back by scanning the game’s code.',
      standServerHead: 'No contact with the game’s server',
      standServer: 'The game stands still, and goes on by itself as soon as the contact is back.',
      standCode: 'Show the code',
      letinRoom: 'Scan the code with the phone’s camera, or go to {addr} on the phone and type {code}.',
      letinNew: 'A new player plays from the next round.',
      // a game that the browser kept
      backTitle: 'Go on with the game?',
      backText: 'The page was closed or loaded again in the middle of a game ({when}). It is as you left it.',
      backPhones: 'Phones that still have the game open come back by themselves.',
      backPhonesWifi: 'The phones come back by scanning a code again: it is shown when you go on.',
      backOver: 'Over, with its pictures kept',
      backGo: 'Go on', backNew: 'Start afresh',
      backChoice: 'Go on with the game',
      help: 'How to play',
      settings: 'Settings',
      sound: 'Sound',
      fullscreen: 'Full screen',
      leaveFullscreen: 'Leave full screen',
      close: 'Close',
      done: 'Done',
      language: 'Language',
      setLength: 'How long',
      setQuick: 'Quick choice',
      quick_short: 'Short', quick_usual: 'Usual', quick_long: 'Long',
      aboutWith: 'About {n} minutes with {p} players.',
      setRounds: 'Rounds',
      setTurns: 'Turns each in a round',
      setTimer: 'Time a turn',
      setThink: 'Time to vote, to guess and to judge a guess',
      setDraw: 'The drawing',
      setInk: 'Ink a turn',
      setWords: 'The words',
      setEasy: 'Easy words only',
      easyNote: 'Without the words that are harder to know or to draw: good with younger children.',
      setCats: 'Categories',
      catsAll: 'All', catsNone: 'None',
      setCount: '{n} words in the categories chosen.',
      setNoCats: 'No category is chosen: the game takes words from all of them.',
      setFew: 'There are words for {r} only.',
      setOwn: 'Your own words, one a line: they make a category of their own. Other answers that count go after a slash: cat / kitty',
      ownCount: '{n} words of your own.', ownCount1: '1 word of your own.',
      ownCut: 'Words of more than {n} characters are cut.',
      ownOver: 'Only the first {n} are used.',
      inkOpt_little: 'A little', inkOpt_some: 'Some', inkOpt_lots: 'Lots', inkOpt_line: 'One line',
      lineNote: 'No end of ink, but one line a turn: the turn ends when the finger lifts.',
      timerOff: 'None',
      needCat: 'Choose a category, or write some words of your own.',
      lockedInGame: 'The settings can be changed between games.',
      picture: 'The picture',
      camera: 'The camera',
      inkLeft: 'Ink left',
      yourFace: 'Your drawn face',
      faceFull: 'There is no room for more. Clear it to draw again.',
      endsFew: 'There are too few players left for another round.',
      endsWords: 'There are not enough words left for another round.',
      earlyFew: 'The match ended early: too few players were left.',
      earlyWords: 'The match ended early: there were no words left.',
      noDirect: 'This browser has no way of its own to let phones in. Open the page in another one, such as Chrome, Edge, Firefox or Safari.',
      oops: 'Something went wrong in the page. If it does not go on, load it again.',
      oopsKept: 'Something went wrong in the page. If the game does not go on, load the page again and choose “Go on”: the game is kept.',
      oopsPhone: 'Something went wrong in the page. If it does not go on, load it again: you keep your place and your points.',
      oopsGo: 'Load the page again',
      // the phone
      showCode: 'Hold this code up to the camera of the big screen.',
      connWait: 'Waiting for the big screen to read it.',
      connSlow: 'Not read yet? Hold the phone still, 20 to 40 cm from the camera, with the screen turned up bright.',
      connOld: 'This code has gone old. Scan the big screen’s code again.',
      connLink: 'Connected!',
      fullTitle: 'The game is full', refused_full: 'Ten players is the most. Try again when someone has left.',
      removedTitle: 'Out of the game', refused_removed: 'You were taken out of the game.',
      leftTitle: 'You have left the game', leftText: 'Your place and your points are kept for as long as the game goes on.',
      joinAgain: 'Join again',
      aboutYou: 'Who are you?',
      yourName: 'Your name',
      yourColour: 'Your colour',
      colRed: 'Red', colBlue: 'Blue', colGreen: 'Green', colOrange: 'Orange', colPurple: 'Purple',
      colPink: 'Pink', colTurquoise: 'Turquoise', colBrown: 'Brown', colLavender: 'Violet blue', colBlack: 'Black',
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
      youNext: 'You are next!',
      lateNote: 'You play from the next round.',
      watchReveal: 'The others are looking at their cards.',
      outOfInk: 'Out of ink: the turn ends.',
      yourLine: 'Your turn: one line!',
      lineHint: 'Lift your finger and the turn is over.',
      pass: 'Pass',
      undo: 'Undo',
      youVoted: 'You voted for {name}. Waiting for the others.',
      voteFor: 'Vote for {name}',
      voteNone: 'Choose a player',
      changeVote: 'Change my vote',
      reactRow: 'Show the others', react0: 'Applause', react1: 'Laughter', react2: 'Surprise', react3: 'Hmm', react4: 'A heart',
      voteLead: 'Tap the one you think did not know the word.',
      tieLead: 'A tie: vote again, between {list}.',
      guessTitle: 'You were out cycling: guess the word!',
      guessLead: 'Category: {cat}. A right guess gives you a point.',
      yourGuess: 'Your guess',
      guessIt: 'Guess',
      noIdea: 'I have no idea',
      judgeLead: '{name} guessed “{guess}”, and the word was “{word}”. Does it count?',
      judgeWait: 'The others are judging your guess.',
      thanks: 'Thanks! Waiting for the others.',
      yes: 'Yes', no: 'No',
      doesItCount: 'Does it count?',
      plusPoints: '+{n} points',
      plusPoint1: '+1 point',
      plusNone: 'No points',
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
      badDirect: 'This browser can only come in by the four letters of a game, not by this code. Try another browser, or let the big screen show the letters.',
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
      doorCamNone: 'This phone’s camera cannot be used here. Another player who is in can let them in.',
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
      goneTitle: 'The game is gone', goneEnded: 'The game is over, or its page was closed.',
      replacedTitle: 'Open somewhere else', goneReplaced: 'Another page took over your place in the game.',
      playHere: 'Play here instead',
      tryAgain: 'Try again',
      toStart: 'To the start page',
      codeLabel: 'Join a game: scan its code with the camera, or type it here',
      joinHere: 'Join a game from this device',
      helpList: 'The parts of the help',
      codeField: 'The game’s code',
      codeGo: 'Join',
      codeBad: 'A code is four letters.',
      codeNone: 'No game has the code {code}. Check it on the big screen.',
      doorRoom: 'Or they go to {addr} on their phone and type the code',
      letInFirst: 'Let the others in: at least {n} players are needed.',
      hostBtn: 'The game',
      hostTitle: 'The game',
      hostKeep: 'This phone runs the game: keep it awake and on this page until the game is over.',
      hostFirst: 'You were the first one in, so your phone can do what the buttons on the big screen do.',
      hostLobby: 'The waiting room',
      others: 'The other players',
      leave: 'Leave the game',
      leaveConfirm: 'Leave the game? You can come back to it, with your points.', leaveConfirm0: 'Leave the game?',
      stay: 'Stay',
      votedSoFar: 'Voted: {n} of {of}.',
      // the players' own words
      setSource: 'Whose words',
      sourceGame: 'The game’s',
      sourcePlayers: 'The players’ own',
      sourceNote: 'Each player writes categories and words on their phone in the waiting room. Whoever wrote a round’s word is never the one out cycling in it.',
      sumOwn: 'the players’ own words', sumEasy: 'easy words',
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
      needYourWord: 'Write at least one word: the game cannot start without it.',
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
      // practice
      tryLink: 'Practise on your own',
      tryTv: 'Never played it? Practise on your own, in a new tab',
      tryYou: 'You',
      tryAgain2: 'Practise again',
      tryDone: 'Done',
      tryEnd: 'End the practice',
      try_reveal1: 'This is practice, with three made-up players. Press and hold the card: you see the word, and one of the others does not.',
      try_watch1: 'Everyone adds to the same picture, one at a time. Watch: does each of them seem to know the word?',
      try_mine1: 'Show that you know the word, but not so plainly that the one who does not can guess it. The bar is your ink.',
      try_vote1: 'Who did not know the word? Press a player to see their lines in the picture, then vote.',
      try_tie: 'Two or more got the most votes: one more vote, between them.',
      try_guess1: 'Caught or not, the one out cycling now guesses the word. Press a face meanwhile: the others see it.',
      try_judge1: 'The guess is not the word itself, so you who knew it say whether it counts.',
      try_result1: 'A point for voting right, and one more if they were caught and guessed wrong. In the next round you are the one out cycling.',
      try_reveal2: 'Press and hold the card: this time you see only the category.',
      try_watch2: 'Watch closely: what can it be? The others know it.',
      try_mine2: 'Draw something that could fit almost anything in the category.',
      try_vote2: 'Vote as if you knew the word: no one can see that you do not.',
      try_guess2: 'Now guess the word: it gives you a point, caught or not.',
      try_judge2: 'Your guess was not the word itself: the others say whether it counts.',
      try_result2: 'Getting away gives two points, and the word one more. Go on, to see how a game ends.',
      try_final: 'That was the whole game. Now play it with others!',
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
      camNoReader: 'Det som läser koderna gick inte att hämta: finns det internet? Telefonerna kan vara med ändå: se ”Ingen kamera?” nedan.',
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
      qrNote: 'Koden byts då och då; varje kod släpper in en telefon.',
      players: 'Spelare',
      count: '{n} av {max}',
      noPlayers: 'Ingen än: skanna koden för att vara med.',
      start: 'Starta',
      needMore: 'Det behövs minst {n} spelare.',
      change: 'Ändra',
      setSummary: '{rounds} rundor · {turns} · {ink} · {time}',
      about: 'ca {n} min',
      turnsEach: '{n} drag var', turnsEach1: '1 drag var',
      inkWord_little: 'lite bläck', inkWord_some: 'lagom med bläck', inkWord_lots: 'mycket bläck', inkWord_line: 'ett streck per drag',
      timeEach: '{s} s per drag', timeNone: 'ingen klocka',
      choosing: 'väljer namn…',
      away: 'borta',
      gone: 'har gått',
      remove: 'Ta ut {name}',
      takeOut: 'Ta ut en spelare',
      outConfirm: 'Ta ut {name} ur spelet?', outYes: 'Ta ut',
      cancel: 'Avbryt',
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
      waitsShort: 'Väntar',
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
      savePics: 'Spara bilderna', saveFailed: 'Det gick inte',
      endGame: 'Avsluta spelet',
      endConfirm: 'Avsluta spelet nu?',
      closeConfirm: 'Avsluta spelet? Bilderna försvinner från alla telefoner: spara först dem ni vill ha kvar.',
      askNo: 'Fortsätt spela',
      pause: 'Paus',
      paused: 'Pausat',
      resume: 'Fortsätt',
      letIn: 'Släpp in en telefon igen',
      rejoinTitle: 'Tillbaka i spelet',
      rejoinText: 'Skanna koden och håll sedan upp telefonen mot kameran.',
      scores: 'Poäng',
      pointsOne: '1 poäng', pointsMany: '{n} poäng',
      winsOne: '1 vinst', winsMany: '{n} vinster',
      wasCyclist: 'var ute och cyklar',
      picOf: 'Runda {n}: {word}',
      picBy: 'ute och cyklar: {name}',
      picCaught: '{name} var ute och cyklar och åkte fast', picAway: '{name} var ute och cyklar och kom undan',
      picPrev: 'Föregående bild', picNext: 'Nästa bild',
      savePic: 'Spara',
      again: 'Visa hur den ritades', againStop: 'Visa hela bilden',
      linesOf: 'Det {name} ritade',
      linesHint: 'Tryck på en spelare för att se strecken.',
      awards: 'Det som stack ut',
      award_eye: 'Skarpaste ögat', awardWhy_eye: 'såg vem som var ute och cyklar {n} gånger', awardWhy_eye1: 'såg vem som var ute och cyklar en gång',
      award_sly: 'Slugaste cyklisten', awardWhy_sly: 'kom undan {n} gånger', awardWhy_sly1: 'kom undan en gång',
      award_word: 'Bästa gissaren', awardWhy_word: 'kom på ordet {n} gånger', awardWhy_word1: 'kom på ordet en gång',
      award_suspect: 'Mest misstänkt', awardWhy_suspect: 'fick {n} röster men visste ordet',
      award_pencil: 'Flitigaste pennan', awardWhy_pencil: '{n} % av allt som ritades',
      how1: 'Alla utom en ser ordet på sin telefon.',
      how2: 'Ni turas om att rita på samma bild.',
      how3: 'Sedan röstar ni: vem är ute och cyklar?',
      copyRoom: 'Kopiera länken',
      copiedRoom: 'Kopierad',
      copyRoomHere: 'Kopiera här:',
      inviteText: 'Kom och spela Ute och cyklar: öppna länken på telefonen.',
      deal: 'Dela ut nya kort',
      dealConfirm: 'Dela ut rundan igen, med ett nytt ord? Bilden försvinner.',
      lateMark: 'nästa runda',
      comesBack: 'på väg tillbaka',
      waitsBack: 'Väntar på telefonerna',
      standFor: 'Väntar på {list}', standForN: 'Väntar på {n} spelare',
      standRoom: 'Spelet står still så länge. En telefon som har spelet öppet kommer tillbaka av sig själv.',
      standScan: 'Spelet står still så länge. Telefonen kommer tillbaka genom att skanna spelets kod.',
      standServerHead: 'Ingen kontakt med spelets server',
      standServer: 'Spelet står still och fortsätter av sig självt så fort kontakten är tillbaka.',
      standCode: 'Visa koden',
      letinRoom: 'Skanna koden med telefonens kamera, eller gå till {addr} på telefonen och skriv {code}.',
      letinNew: 'En ny spelare är med från nästa runda.',
      backTitle: 'Fortsätta med spelet?',
      backText: 'Sidan stängdes eller laddades om mitt i ett spel ({when}). Allt är som ni lämnade det.',
      backPhones: 'Telefoner som har spelet öppet kommer tillbaka av sig själva.',
      backPhonesWifi: 'Telefonerna kommer tillbaka genom att skanna en kod igen: den visas när ni fortsätter.',
      backOver: 'Slut, med bilderna kvar',
      backGo: 'Fortsätt', backNew: 'Börja om',
      backChoice: 'Fortsätt med spelet',
      help: 'Så spelar ni',
      settings: 'Inställningar',
      sound: 'Ljud',
      fullscreen: 'Helskärm',
      leaveFullscreen: 'Lämna helskärm',
      close: 'Stäng',
      done: 'Klar',
      language: 'Språk',
      setLength: 'Speltid',
      setQuick: 'Snabbval',
      quick_short: 'Kort', quick_usual: 'Vanligt', quick_long: 'Långt',
      aboutWith: 'Ungefär {n} minuter med {p} spelare.',
      setRounds: 'Rundor',
      setTurns: 'Drag var i en runda',
      setTimer: 'Tid per drag',
      setThink: 'Tid för att rösta, gissa och bedöma en gissning',
      setDraw: 'Ritandet',
      setInk: 'Bläck per drag',
      setWords: 'Orden',
      setEasy: 'Bara lätta ord',
      easyNote: 'Utan de ord som är svårare att känna till eller att rita: bra med yngre barn.',
      setCats: 'Kategorier',
      catsAll: 'Alla', catsNone: 'Inga',
      setCount: '{n} ord i de valda kategorierna.',
      setNoCats: 'Ingen kategori är vald: spelet tar ord ur alla.',
      setFew: 'Orden räcker bara till {r}.',
      setOwn: 'Egna ord, ett per rad: de blir en egen kategori. Andra svar som räknas skrivs efter ett snedstreck: katt / kisse',
      ownCount: '{n} egna ord.', ownCount1: '1 eget ord.',
      ownCut: 'Ord på mer än {n} tecken kortas.',
      ownOver: 'Bara de första {n} används.',
      inkOpt_little: 'Lite', inkOpt_some: 'Lagom', inkOpt_lots: 'Mycket', inkOpt_line: 'Ett streck',
      lineNote: 'Bläcket tar aldrig slut, men det blir ett streck per drag: draget tar slut när fingret lyfts.',
      timerOff: 'Ingen',
      needCat: 'Välj en kategori, eller skriv några egna ord.',
      lockedInGame: 'Inställningarna kan ändras mellan spelen.',
      picture: 'Bilden',
      camera: 'Kameran',
      inkLeft: 'Bläck kvar',
      yourFace: 'Ditt ritade ansikte',
      faceFull: 'Här får inget mer plats. Sudda för att rita om.',
      endsFew: 'Det är för få spelare kvar för en runda till.',
      endsWords: 'Orden räcker inte till en runda till.',
      earlyFew: 'Matchen slutade i förtid: för få spelare var kvar.',
      earlyWords: 'Matchen slutade i förtid: orden tog slut.',
      noDirect: 'Den här webbläsaren kan inte släppa in telefoner på egen hand. Öppna sidan i en annan, till exempel Chrome, Edge, Firefox eller Safari.',
      oops: 'Något gick fel på sidan. Går den inte vidare: ladda om den.',
      oopsKept: 'Något gick fel på sidan. Går spelet inte vidare: ladda om sidan och välj ”Fortsätt”. Spelet är sparat.',
      oopsPhone: 'Något gick fel på sidan. Går den inte vidare: ladda om den. Du behåller din plats och dina poäng.',
      oopsGo: 'Ladda om sidan',
      showCode: 'Håll upp koden mot storskärmens kamera.',
      connWait: 'Väntar på att storskärmen ska läsa den.',
      connSlow: 'Inte läst än? Håll telefonen stilla, 20 till 40 cm från kameran, med skärmen ljust inställd.',
      connOld: 'Koden har blivit för gammal. Skanna storskärmens kod igen.',
      connLink: 'Ansluten!',
      fullTitle: 'Spelet är fullt', refused_full: 'Tio spelare är max. Försök igen när någon har gått.',
      removedTitle: 'Ute ur spelet', refused_removed: 'Du togs ut ur spelet.',
      leftTitle: 'Du har lämnat spelet', leftText: 'Din plats och dina poäng finns kvar så länge spelet pågår.',
      joinAgain: 'Gå med igen',
      aboutYou: 'Vem är du?',
      yourName: 'Ditt namn',
      yourColour: 'Din färg',
      colRed: 'Röd', colBlue: 'Blå', colGreen: 'Grön', colOrange: 'Orange', colPurple: 'Lila',
      colPink: 'Rosa', colTurquoise: 'Turkos', colBrown: 'Brun', colLavender: 'Blålila', colBlack: 'Svart',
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
      youNext: 'Du är näst på tur!',
      lateNote: 'Du är med från nästa runda.',
      watchReveal: 'De andra tittar på sina kort.',
      outOfInk: 'Bläcket är slut: draget tar slut.',
      yourLine: 'Din tur: ett streck!',
      lineHint: 'Lyft fingret och draget är slut.',
      pass: 'Stå över',
      undo: 'Ångra',
      youVoted: 'Du röstade på {name}. Väntar på de andra.',
      voteFor: 'Rösta på {name}',
      voteNone: 'Välj en spelare',
      changeVote: 'Ändra min röst',
      reactRow: 'Visa de andra', react0: 'Applåd', react1: 'Skratt', react2: 'Förvåning', react3: 'Hmm', react4: 'Ett hjärta',
      voteLead: 'Tryck på den du tror inte visste ordet.',
      tieLead: 'Lika: rösta igen, mellan {list}.',
      guessTitle: 'Du var ute och cyklar: gissa ordet!',
      guessLead: 'Kategori: {cat}. Rätt gissning ger dig en poäng.',
      yourGuess: 'Din gissning',
      guessIt: 'Gissa',
      noIdea: 'Jag har ingen aning',
      judgeLead: '{name} gissade ”{guess}”, och ordet var ”{word}”. Räknas det?',
      judgeWait: 'De andra bedömer din gissning.',
      thanks: 'Tack! Väntar på de andra.',
      yes: 'Ja', no: 'Nej',
      doesItCount: 'Räknas det?',
      plusPoints: '+{n} poäng',
      plusPoint1: '+1 poäng',
      plusNone: 'Inga poäng',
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
      badDirect: 'Den här webbläsaren kan bara komma in med ett spels fyra bokstäver, inte med den här koden. Prova en annan webbläsare, eller låt storskärmen visa bokstäverna.',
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
      goneTitle: 'Spelet finns inte kvar', goneEnded: 'Spelet är slut, eller så har dess sida stängts.',
      replacedTitle: 'Öppet på ett annat ställe', goneReplaced: 'En annan sida tog över din plats i spelet.',
      playHere: 'Spela här i stället',
      tryAgain: 'Försök igen',
      toStart: 'Till startsidan',
      codeLabel: 'Gå med i ett spel: skanna koden med kameran, eller skriv den här',
      joinHere: 'Gå med i ett spel från den här enheten',
      helpList: 'Hjälpens delar',
      codeField: 'Spelets kod',
      codeGo: 'Gå med',
      codeBad: 'En kod är fyra bokstäver.',
      codeNone: 'Inget spel har koden {code}. Kontrollera den på storskärmen.',
      doorRoom: 'Eller så går de till {addr} på sin telefon och skriver koden',
      letInFirst: 'Släpp in de andra: det behövs minst {n} spelare.',
      hostBtn: 'Spelet',
      hostTitle: 'Spelet',
      hostKeep: 'Den här telefonen sköter spelet: håll den vaken och kvar på sidan tills spelet är slut.',
      hostFirst: 'Du kom med först, så din telefon kan göra det som knapparna på storskärmen gör.',
      hostLobby: 'Väntrummet',
      others: 'De andra spelarna',
      leave: 'Lämna spelet',
      leaveConfirm: 'Lämna spelet? Du kan komma tillbaka, med dina poäng.', leaveConfirm0: 'Lämna spelet?',
      stay: 'Stanna kvar',
      votedSoFar: 'Har röstat: {n} av {of}.',
      setSource: 'Vems ord',
      sourceGame: 'Spelets',
      sourcePlayers: 'Spelarnas egna',
      sourceNote: 'Varje spelare skriver kategorier och ord på sin telefon i väntrummet. Den som skrev rundans ord är aldrig den som är ute och cyklar i den.',
      sumOwn: 'spelarnas egna ord', sumEasy: 'lätta ord',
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
      tryLink: 'Öva på egen hand',
      tryTv: 'Aldrig spelat? Öva på egen hand, i en ny flik',
      tryYou: 'Du',
      tryAgain2: 'Öva igen',
      tryDone: 'Klar',
      tryEnd: 'Avsluta övningen',
      try_reveal1: 'Det här är en övning med tre påhittade spelare. Håll kortet nertryckt: du ser ordet, men det gör inte en av de andra.',
      try_watch1: 'Alla ritar på samma bild, en i taget. Titta noga: verkar alla kunna ordet?',
      try_mine1: 'Visa att du kan ordet, men inte så tydligt att den som inte kan det listar ut det. Stapeln är ditt bläck.',
      try_vote1: 'Vem kunde inte ordet? Tryck på en spelare för att se strecken i bilden, och rösta sedan.',
      try_tie: 'Flera fick lika många röster: rösta en gång till, mellan dem.',
      try_guess1: 'Fast eller inte: den som var ute och cyklar gissar nu ordet. Tryck på ett ansikte så ser de andra det.',
      try_judge1: 'Gissningen är inte precis ordet, så ni som kunde det säger om den räknas.',
      try_result1: 'Rätt röst ger en poäng, och en till om den som cyklade åkte fast och gissade fel. I nästa runda är det du som är ute och cyklar.',
      try_reveal2: 'Håll kortet nertryckt: nu ser du bara kategorin.',
      try_watch2: 'Titta noga: vad kan det vara? De andra vet.',
      try_mine2: 'Rita något som kan höra till nästan vad som helst i kategorin.',
      try_vote2: 'Rösta som om du kunde ordet: ingen ser att du inte gör det.',
      try_guess2: 'Gissa ordet: rätt ger dig en poäng, fast eller inte.',
      try_judge2: 'Din gissning var inte precis ordet: de andra säger om den räknas.',
      try_result2: 'Den som kommer undan får två poäng, och rätt ord ger en till. Fortsätt, så ser du hur ett spel slutar.',
      try_final: 'Det var hela spelet. Nu är det dags att spela det med andra!',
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
      ['Practise on your own', `
        <p>Never played it? Practice is two rounds with three made-up players, and a few words at each step about what to do. In the first round you know the word, in the second you are the one out cycling. Nothing of it is sent anywhere or kept.</p>
        <p>On a phone, open this page ({addr}) and choose <i>Practise on your own</i>. On the big screen it is under <i>Players</i> while no one is in yet, and opens in a tab of its own.</p>`],
      ['Joining', `
        <p>Open this page on the computer that shows the game. Each player scans the big screen’s code with the phone’s camera, which opens the game on the phone. The phone then shows a code of its own: hold it up to the computer’s camera. That is all: the phone is in.</p>
        <p><b>Without a camera on the computer</b> the first phone gets in by a link: press <i>Copy as a link</i> (or <i>Send…</i>) under the phone’s code, get the link to the computer, and paste it under <i>No camera?</i>, or open it in the browser that shows the game. After that, anyone who is in can let the others in from their phone: <i>Let a player in</i> shows a code for the new player to scan, and reads the code that their phone then shows, with the phone’s own camera.</p>
        <p>The phones and the computer talk to each other directly over the Wi-Fi, so all must be on the same network. No server is used and nothing is sent anywhere else. Guest networks and some work or school networks keep devices apart; a home network works.</p>
        <p>The first player in starts the game from their phone, or anyone at the computer presses Start.</p>
        <p><b>During a game</b> a new player can come in too: <i>Let a player in</i>, under the players on the big screen, shows the code. They look on until the round is over, and play from the next.</p>`, `
        <p>Open this page on the computer that shows the game. Each player scans the big screen’s code with the phone’s camera, which opens the game on the phone: the phone is in. Or go to {addr} on the phone and type the four letters shown beside the code. (A tablet opens the page as a big screen: press <i>Join a game from this device</i> there first.)</p>
        <p>The phones and the computer then talk through a small server on the internet, which passes their messages on and keeps none of them. Every device needs the internet; they need not be on the same network.</p>
        <p><b>Without the internet</b>, choose <i>No internet? Join over the Wi-Fi instead</i> under the code (the game does so by itself when the server cannot be reached). The phones and the computer then talk directly over the Wi-Fi and must be on the same network: a home network works, while guest networks and some work or school networks keep devices apart. Joining takes two steps that way: the phone scans the big screen’s code and then shows a code of its own, which is held up to the computer’s camera. With no camera on the computer the first phone gets in by a link (<i>Copy as a link</i> or <i>Send…</i> under the phone’s code, pasted under <i>No camera?</i> or opened in the browser that shows the game), and anyone who is in can then let the others in from their phone: <i>Let a player in</i>.</p>
        <p>The first player in starts the game from their phone, or anyone at the computer presses Start.</p>
        <p><b>During a game</b> a new player can come in too: <i>Let a player in</i>, under the players on the big screen, shows the code. They look on until the round is over, and play from the next.</p>
        <p><b>To a player who is somewhere else</b>, send the link: <i>Copy the link</i> under the four letters copies it.</p>`],
      ['With phones only', `
        <p>Open this page on a phone and choose <i>Start a game on this phone</i>. That phone runs the game and plays in it; the others join through <i>Let a player in</i>, on that phone or on the phone of anyone who is in. Every phone shows the picture, the votes and the scores.</p>
        <p>The phone that runs the game must stay awake and on this page until the game is over. Its button at the top with three lines has the settings and what the big screen otherwise does: skipping a turn, a pause, new cards, letting a player in or taking one out, ending the game.</p>
        <p>If no one comes, or you have played enough: <i>End the game</i> in the waiting room leads back to the start page.</p>`, `
        <p>Open this page on a phone and choose <i>Start a game on this phone</i>. That phone runs the game and plays in it; the others join through <i>Let a player in</i>, on that phone or on the phone of anyone who is in: it shows a code to scan, and the four letters to type at {addr}. Every phone shows the picture, the votes and the scores.</p>
        <p>The phone that runs the game must stay awake and on this page until the game is over. Its button at the top with three lines has the settings and what the big screen otherwise does: skipping a turn, a pause, new cards, letting a player in or taking one out, ending the game.</p>
        <p>If no one comes, or you have played enough: <i>End the game</i> in the waiting room leads back to the start page.</p>`],
      ['A round', `
        <ol>
          <li><b>Your card.</b> Hold your finger on the card on your phone to see the word, or that you are out cycling. Keep it to yourself.</li>
          <li><b>Drawing.</b> In turn, each player adds to the one picture with a little ink. Lift your finger and draw again while the ink lasts; Undo takes a line back. With <i>One line</i> chosen in the settings the ink has no end, but a turn is one line: it ends when you lift your finger, and nothing is taken back (a tap alone leaves no mark and costs no turn). Everyone has the same number of turns, in an order drawn at random: anyone may start, the one out cycling too.</li>
          <li><b>Voting.</b> Everyone votes on their phone for who they think is out cycling. You can change your vote until everyone has voted. If two or more get the most votes, there is one more vote between them; a second tie means no one is caught.</li>
          <li><b>The guess.</b> Caught or not, the one out cycling guesses the word. If the guess is not the word itself, the others say on their phones whether it counts.</li>
        </ol>
        <p>The settings can give the vote, the guess and the judging a time each. The seconds left are then shown at the top of the phone, and when they are up a vote that is chosen, or a guess that is written, counts as given.</p>`],
      ['Who drew what', `
        <p>When the vote begins, the big screen shows how the picture was drawn, line by line, with the name of whoever drew each. <i>Show how it was drawn</i> does so once more, until the next round. Press a player in the list on the big screen and their lines stand out from the rest; press again for all of them. Where there is no room for names, in the order of the turns and in the count of the votes, a player is a dot with their initials.</p>
        <p>From the vote on the phones have the picture too: a tap makes it larger, and the button beside it shows how it was drawn. Whoever you choose in the vote has their lines stand out on your phone.</p>`],
      ['Points', `
        <ul>
          <li>Each player who knew the word and voted for the one out cycling: <b>1 point</b>.</li>
          <li>If the one out cycling was caught and guessed wrong: <b>1 more point</b> to everyone who knew the word.</li>
          <li>The one out cycling: <b>2 points</b> for getting away, <b>1 point</b> for guessing the word.</li>
        </ul>
        <p>Most points after the last round wins.</p>`],
      ['At the end', `
        <p>When the last round is over, the big screen and the phones show the points, what stood out in the game (the sharpest eye, the slyest cyclist, the busiest pencil) and the pictures. Press a picture to see it large, how it was drawn and whose lines are whose.</p>
        <p><i>Save the pictures</i> makes one image of them all, with their words; <i>Save</i> under a picture saves that one.</p>
        <p><i>Play again</i> starts another game with the same players, and <i>Change players</i> leads back to the waiting room. From the second game on, the list also says how many each player has won.</p>`],
      ['Your own words', `
        <p>In the settings, <i>Whose words</i> can be <i>The players’ own</i>. Then everyone writes categories and words on their phone in the waiting room, at least one each and ${G.MAX_OWN} at the most, and the game can start when all have. In each round the one out cycling is drawn among all the players, whether they have words left or not, and the word then comes from one of the others, picked at random among those who have words left. So whoever wrote the word knows it, and is never the one out cycling; who it was is told when the round is over.</p>
        <p>A round is played while at least ${G.OWN_WRITERS} players have words left: with fewer, someone could work out whose word it is, and so who is not out cycling. The game ends when the rounds set have been played or the words run out, whichever comes first.</p>`],
      ['Hints', `
        <p>If you know the word, draw something that shows you know it, but not so much that the one out cycling can guess it.</p>
        <p>If you are out cycling, watch the others’ lines closely, and draw something that could belong to almost anything in the category.</p>`],
      ['Leading the game', `
        <p>The big screen has buttons beside the picture for when the game waits: <i>Skip this turn</i>, <i>Go on without them</i>, and <i>Deal new cards</i>, which starts the round over with a new word and draws anew who is out cycling (someone does not know the word, or has seen another’s card). The button at the top with two bars stops the clock.</p>
        <p>The first player in can do the same from their phone: the button at the top with three lines, during a game.</p>
        <p><b>A player who has to go</b> chooses <i>Leave the game</i> behind the same button on their own phone. To take someone out, press the cross beside their name in the waiting room, or <i>Take a player out</i>, above <i>End the game</i>, during a game; the first player has the others listed behind the button with three lines. Whoever is out of a game keeps their points in the list, is not waited for, and may join again with the game’s code.</p>
        <p>Players who wait can press one of the faces on their phone: the others see it beside that player’s name for a moment.</p>`],
      ['If a phone loses contact', `
        <p>A phone that is locked, or leaves the page, loses contact after a few seconds. To come back, scan the game’s code again: the big screen shows it when someone is away, and so does the phone of any player who is in (<i>Let a player back in</i>, at the top). You are back with your points. While someone is away the game goes on: their turn can be skipped, and the votes are counted without them. With fewer than ${G.MIN_PLAYERS} players in contact it stands still instead, and its clock too: the screens say whom it waits for, and <i>Go on without them</i> goes on all the same.</p>`, `
        <p>A phone that is locked, or leaves the page, loses contact after a few seconds, and finds its way back by itself when the page is shown again: you are back with your points. If the page was closed, scan the game’s code again or type its letters: the big screen shows them when someone is away (<i>Let a phone back in</i>), and so does the phone of any player who is in (<i>Let a player back in</i>, at the top). While someone is away the game goes on: their turn can be skipped, and the votes are counted without them.</p>
        <p>With fewer than ${G.MIN_PLAYERS} players in contact, or none because the game itself has lost its server, it stands still instead, and its clock too: the screens say what it waits for, and <i>Go on without them</i> goes on all the same.</p>
        <p>A phone that joined over the Wi-Fi does not come back by itself: it scans the game’s code again.</p>`],
      ['If the game’s page is closed', `
        <p>The game is kept in the browser that runs it, and nowhere else. If its page was closed by mistake or loaded again, open it anew and choose <i>Go on</i>: the round, the points and the pictures are as they were. The phones come back by scanning a code again; the clock waits for them.</p>
        <p>A game is kept for twelve hours, one that is over for an hour, and until the players are back in the waiting room.</p>`, `
        <p>The game is kept in the browser that runs it, and nowhere else. If its page was closed by mistake or loaded again, open it anew and choose <i>Go on</i>: the round, the points and the pictures are as they were. Phones that still have the game open come back by themselves within ten minutes, and the clock waits for them; those that joined over the Wi-Fi scan a code again.</p>
        <p>A game is kept for twelve hours, one that is over for an hour, and until the players are back in the waiting room.</p>`],
      ['If something goes wrong', `
        <ul>
          <li><b>A phone does not get in:</b> it must be on the same Wi-Fi as the device that shows the game. Guest networks and some work or school networks keep devices apart. Scan the code once more: it changes now and then.</li>
          <li><b>A phone’s screen goes dark:</b> the page asks for it to stay on, but a phone that saves its battery may turn it off all the same. End the battery saving, or touch the screen now and then.</li>
          <li><b>Nothing is heard:</b> press a button on the big screen once, and see that the loudspeaker at the top is not crossed out.</li>
          <li><b>The page says that something went wrong, or does not go on:</b> load it again. A game under way is kept on the device that runs it, and a phone gets its place back.</li>
          <li><b>The page does not load completely:</b> check the internet connection. If that is not it, the browser may be too old: update it, or use another.</li>
        </ul>`, `
        <ul>
          <li><b>The code cannot be scanned:</b> go to {addr} on the phone and type the four letters.</li>
          <li><b>No game has the code:</b> check the letters on the screen that shows them, and that the game’s page is still open there. A page that is opened anew has a new code, except when it goes on with a game.</li>
          <li><b>No contact with the game’s server:</b> check the internet connection of the device that runs the game. The game waits for it, and phones can join over the Wi-Fi meanwhile.</li>
          <li><b>A phone’s screen goes dark:</b> the page asks for it to stay on, but a phone that saves its battery may turn it off all the same. End the battery saving, or touch the screen now and then.</li>
          <li><b>Nothing is heard:</b> press a button on the big screen once, and see that the loudspeaker at the top is not crossed out.</li>
          <li><b>The page says that something went wrong, or does not go on:</b> load it again. A game under way is kept on the device that runs it, and a phone gets its place back.</li>
          <li><b>The page does not load completely:</b> check the internet connection. If that is not it, the browser may be too old: update it, or use another.</li>
        </ul>`],
      ['Keys and sounds', `
        <p>On a computer that shows the game:</p>
        <ul>
          <li><kbd>Enter</kbd> or the space bar presses the button that the game waits at. While someone draws, the space bar stops the clock and starts it again.</li>
          <li><kbd>R</kbd> shows how the picture was drawn, <kbd>F</kbd> goes to full screen and back, <kbd>M</kbd> turns the sound off and on, and <kbd>?</kbd> opens this help.</li>
        </ul>
        <p>The big screen rings a bicycle bell when a round begins, and is heard when someone else is to draw, in the last seconds of a turn, at the vote and at the result. The button with a loudspeaker turns it off. A browser lets a page be heard only after the first press or key on it.</p>`],
      ['Settings', `
        <p>They are behind the gear on the big screen, and behind <i>Change</i> in the waiting room of a phone that runs the game.</p>
        <ul>
          <li><b>How long:</b> a short, a usual or a long game at one press, or one by one the rounds, the turns each player gets in a round, the time a turn, and the time to vote, to guess and to judge a guess. The page reckons about how long a game then takes with the players who are in.</li>
          <li><b>The drawing:</b> the ink a turn, or one line a turn with no end of ink.</li>
          <li><b>The words:</b> the game’s, from the categories chosen, or words that the players write on their phones. <i>Easy words only</i> leaves out those that are harder to know or to draw: good with younger children. A list of your own, one word a line, makes a category of its own; other answers that count go after a slash.</li>
          <li><b>The language</b> of the game, on all its screens.</li>
        </ul>
        <p>The settings are kept on the device that runs the game.</p>`],
    ],
    sv: [
      ['Spelet', `
        <p>Ett ritspel för 3 till 10 spelare. Var och en ritar på sin egen telefon. En storskärm (en dator, gärna kopplad till tv:n) visar bilden och poängen, eller så spelar ni med bara telefonerna.</p>
        <p>Varje runda har en kategori och ett ord. Alla ser kategorin; alla utom en ser ordet. Den som inte vet är <b>ute och cyklar</b>, och ingen vet vem det är.</p>`],
      ['Öva på egen hand', `
        <p>Aldrig spelat? Övningen är två rundor med tre påhittade spelare, och några ord i varje steg om vad man gör. I den första rundan kan du ordet, i den andra är det du som är ute och cyklar. Ingenting av det skickas någonstans eller sparas.</p>
        <p>På en telefon: öppna sidan ({addr}) och välj <i>Öva på egen hand</i>. På storskärmen finns den under <i>Spelare</i> så länge ingen är med än, och öppnas i en egen flik.</p>`],
      ['Att vara med', `
        <p>Öppna sidan på datorn som visar spelet. Varje spelare skannar storskärmens kod med telefonens kamera, och spelet öppnas på telefonen. Telefonen visar då en egen kod: håll upp den mot datorns kamera. Klart: telefonen är med.</p>
        <p><b>Har datorn ingen kamera</b> kommer den första telefonen in med en länk: tryck på <i>Kopiera som länk</i> (eller <i>Skicka…</i>) under telefonens kod, få över länken till datorn och klistra in den under <i>Ingen kamera?</i>, eller öppna den i webbläsaren som visar spelet. Sedan kan alla som är med släppa in de andra från sin telefon: <i>Släpp in en spelare</i> visar en kod som den nya spelaren skannar, och läser sedan med telefonens egen kamera den kod som spelarens telefon visar.</p>
        <p>Telefonerna och datorn pratar med varandra direkt över wifi, så alla måste vara på samma nätverk. Ingen server används och inget skickas någon annanstans. Gästnätverk och en del jobb- och skolnätverk håller isär enheterna; ett hemnätverk fungerar.</p>
        <p>Den som kom med först startar spelet från sin telefon, eller så trycker någon vid datorn på Starta.</p>
        <p><b>Under ett spel</b> kan en ny spelare också komma in: <i>Släpp in en spelare</i>, under spelarna på storskärmen, visar koden. Den nya tittar på tills rundan är slut och är med från nästa.</p>`, `
        <p>Öppna sidan på datorn som visar spelet. Varje spelare skannar storskärmens kod med telefonens kamera, och spelet öppnas på telefonen: telefonen är med. Eller gå till {addr} på telefonen och skriv de fyra bokstäverna som står bredvid koden. (En surfplatta öppnar sidan som storskärm: tryck först på <i>Gå med i ett spel från den här enheten</i> där.)</p>
        <p>Telefonerna och datorn pratar sedan via en liten server på internet, som skickar deras meddelanden vidare och inte sparar något av dem. Alla enheter behöver internet; de behöver inte vara på samma nätverk.</p>
        <p><b>Utan internet</b>: välj <i>Inget internet? Gå med över wifi i stället</i> under koden (spelet gör det självt när servern inte går att nå). Då pratar telefonerna och datorn direkt över wifi och måste vara på samma nätverk: ett hemnätverk fungerar, medan gästnätverk och en del jobb- och skolnätverk håller isär enheterna. Att gå med tar då två steg: telefonen skannar storskärmens kod och visar sedan en egen kod, som hålls upp mot datorns kamera. Har datorn ingen kamera kommer den första telefonen in med en länk (<i>Kopiera som länk</i> eller <i>Skicka…</i> under telefonens kod, inklistrad under <i>Ingen kamera?</i> eller öppnad i webbläsaren som visar spelet), och sedan kan alla som är med släppa in de andra från sin telefon: <i>Släpp in en spelare</i>.</p>
        <p>Den som kom med först startar spelet från sin telefon, eller så trycker någon vid datorn på Starta.</p>
        <p><b>Under ett spel</b> kan en ny spelare också komma in: <i>Släpp in en spelare</i>, under spelarna på storskärmen, visar koden. Den nya tittar på tills rundan är slut och är med från nästa.</p>
        <p><b>Till en spelare som är någon annanstans</b> skickar ni länken: <i>Kopiera länken</i> under de fyra bokstäverna kopierar den.</p>`],
      ['Med bara telefoner', `
        <p>Öppna sidan på en telefon och välj <i>Starta ett spel på den här telefonen</i>. Den telefonen sköter spelet och är själv med; de andra går med via <i>Släpp in en spelare</i>, på den telefonen eller på telefonen hos någon som redan är med. Varje telefon visar bilden, rösterna och poängen.</p>
        <p>Telefonen som sköter spelet måste vara vaken och kvar på sidan tills spelet är slut. Knappen högst upp på den med tre streck har inställningarna och det som storskärmen annars gör: hoppa över ett drag, paus, nya kort, släppa in en spelare eller ta ut en, avsluta spelet.</p>
        <p>Kommer ingen, eller har ni spelat klart: <i>Avsluta spelet</i> i väntrummet leder tillbaka till startsidan.</p>`, `
        <p>Öppna sidan på en telefon och välj <i>Starta ett spel på den här telefonen</i>. Den telefonen sköter spelet och är själv med; de andra går med via <i>Släpp in en spelare</i>, på den telefonen eller på telefonen hos någon som redan är med: där visas en kod att skanna, och de fyra bokstäverna att skriva på {addr}. Varje telefon visar bilden, rösterna och poängen.</p>
        <p>Telefonen som sköter spelet måste vara vaken och kvar på sidan tills spelet är slut. Knappen högst upp på den med tre streck har inställningarna och det som storskärmen annars gör: hoppa över ett drag, paus, nya kort, släppa in en spelare eller ta ut en, avsluta spelet.</p>
        <p>Kommer ingen, eller har ni spelat klart: <i>Avsluta spelet</i> i väntrummet leder tillbaka till startsidan.</p>`],
      ['En runda', `
        <ol>
          <li><b>Ditt kort.</b> Håll fingret på kortet i telefonen för att se ordet, eller att du är ute och cyklar. Visa det inte för någon.</li>
          <li><b>Ritandet.</b> I tur och ordning ritar var och en vidare på samma bild, med lite bläck. Lyft fingret och rita igen så länge bläcket räcker; Ångra tar tillbaka ett streck. Med <i>Ett streck</i> valt i inställningarna tar bläcket aldrig slut, men ett drag är ett enda streck: det tar slut när du lyfter fingret, och inget går att ångra (ett tryck utan streck lämnar inget märke och kostar inget drag). Alla får lika många drag, i en ordning som lottas: vem som helst kan börja, även den som är ute och cyklar.</li>
          <li><b>Rösterna.</b> Alla röstar på telefonen på den de tror är ute och cyklar. Du kan ändra din röst tills alla har röstat. Får flera flest röster röstar ni en gång till mellan dem; blir det lika igen åker ingen fast.</li>
          <li><b>Gissningen.</b> Fast eller inte, den som var ute och cyklar gissar ordet. Är gissningen inte precis ordet säger de andra på telefonerna om den räknas.</li>
        </ol>
        <p>I inställningarna kan rösterna, gissningen och bedömningen få en tid var. Sekunderna som är kvar visas då högst upp på telefonen, och när de är slut räknas en röst som är vald, eller en gissning som är skriven, som lämnad.</p>`],
      ['Vem ritade vad?', `
        <p>När röstningen börjar visar storskärmen hur bilden ritades, streck för streck, med namnet på den som ritade varje. <i>Visa hur den ritades</i> gör det en gång till, fram till nästa runda. Tryck på en spelare i listan på storskärmen så framträder den spelarens streck; tryck igen för att se alla. Där namnen inte får plats, i turordningen och i rösträkningen, är en spelare en prick med initialer.</p>
        <p>Från och med röstningen har telefonerna också bilden: ett tryck gör den större, och knappen bredvid visar hur den ritades. Den du väljer i röstningen får sina streck framhävda på din telefon.</p>`],
      ['Poäng', `
        <ul>
          <li>Var och en som visste ordet och röstade på den som var ute och cyklar: <b>1 poäng</b>.</li>
          <li>Åkte den som var ute och cyklar fast och gissade fel: <b>1 poäng till</b> åt alla som visste ordet.</li>
          <li>Den som var ute och cyklar: <b>2 poäng</b> för att komma undan, <b>1 poäng</b> för rätt ord.</li>
        </ul>
        <p>Flest poäng efter sista rundan vinner.</p>`],
      ['När spelet är slut', `
        <p>När sista rundan är slut visar storskärmen och telefonerna poängen, det som stack ut i spelet (skarpaste ögat, slugaste cyklisten, flitigaste pennan) och bilderna. Tryck på en bild för att se den stor, hur den ritades och vems streck som är vems.</p>
        <p><i>Spara bilderna</i> gör en bild av dem alla, med orden; <i>Spara</i> under en bild sparar just den.</p>
        <p><i>Spela igen</i> startar ett nytt spel med samma spelare, och <i>Byt spelare</i> leder tillbaka till väntrummet. Från och med det andra spelet står det i listan också hur många var och en har vunnit.</p>`],
      ['Egna ord', `
        <p>I inställningarna kan <i>Vems ord</i> vara <i>Spelarnas egna</i>. Då skriver alla kategorier och ord på sin telefon i väntrummet, minst ett var och högst ${G.MAX_OWN}, och spelet kan starta när alla har gjort det. I varje runda lottas den som är ute och cyklar bland alla spelare, oavsett om de har ord kvar eller inte, och ordet tas sedan från en av de andra, slumpad bland dem som har ord kvar. Den som skrev ordet kan det alltså, och är aldrig den som är ute och cyklar; vem det var berättas när rundan är slut.</p>
        <p>En runda spelas så länge minst ${G.OWN_WRITERS} spelare har ord kvar: med färre kunde någon räkna ut vems ordet är, och därmed vem som inte är ute och cyklar. Spelet tar slut när det inställda antalet rundor har spelats eller orden tar slut, vilket som kommer först.</p>`],
      ['Tips', `
        <p>Vet du ordet: rita något som visar att du vet, men inte så mycket att den som cyklar kan gissa det.</p>
        <p>Är du ute och cyklar: titta noga på de andras streck, och rita något som kan höra till nästan vad som helst i kategorin.</p>`],
      ['Att leda spelet', `
        <p>Storskärmen har knappar bredvid bilden för när spelet väntar: <i>Hoppa över draget</i>, <i>Fortsätt utan dem</i> och <i>Dela ut nya kort</i>, som börjar om rundan med ett nytt ord och lottar på nytt vem som är ute och cyklar (någon känner inte till ordet, eller har sett någon annans kort). Knappen högst upp med två streck stannar klockan.</p>
        <p>Den som kom med först kan göra samma sak från sin telefon: knappen högst upp med tre streck, under spelet.</p>
        <p><b>Den som måste gå</b> väljer <i>Lämna spelet</i> bakom samma knapp på sin egen telefon. För att ta ut någon: tryck på krysset vid namnet i väntrummet, eller på <i>Ta ut en spelare</i>, ovanför <i>Avsluta spelet</i>, medan ett spel pågår; den som kom med först har de andra i en lista bakom knappen med tre streck. Den som är ute ur ett spel har kvar sina poäng i listan, inväntas inte, och kan gå med igen med spelets kod.</p>
        <p>Den som väntar kan trycka på ett av ansiktena på sin telefon: de andra ser det en stund vid den spelarens namn.</p>`],
      ['Om en telefon tappar kontakten', `
        <p>En telefon som låses, eller lämnar sidan, tappar kontakten efter några sekunder. Skanna spelets kod igen för att komma tillbaka: storskärmen visar den när någon är borta, och det gör också telefonen hos varje spelare som är med (<i>Släpp in en spelare igen</i>, högst upp). Då är du tillbaka med dina poäng. Spelet fortsätter medan någon är borta: den spelarens drag kan hoppas över, och rösterna räknas ändå. Med färre än ${G.MIN_PLAYERS} spelare i kontakt står det i stället stilla, och klockan också: skärmarna säger vem det väntar på, och <i>Fortsätt utan dem</i> går vidare ändå.</p>`, `
        <p>En telefon som låses, eller lämnar sidan, tappar kontakten efter några sekunder och hittar tillbaka av sig själv när sidan visas igen: då är du tillbaka med dina poäng. Har sidan stängts: skanna spelets kod igen eller skriv dess bokstäver. Storskärmen visar dem när någon är borta (<i>Släpp in en telefon igen</i>), och det gör också telefonen hos varje spelare som är med (<i>Släpp in en spelare igen</i>, högst upp). Spelet fortsätter medan någon är borta: den spelarens drag kan hoppas över, och rösterna räknas ändå.</p>
        <p>Med färre än ${G.MIN_PLAYERS} spelare i kontakt, eller ingen för att spelet självt har tappat sin server, står det i stället stilla, och klockan också: skärmarna säger vad det väntar på, och <i>Fortsätt utan dem</i> går vidare ändå.</p>
        <p>En telefon som gick med över wifi kommer inte tillbaka av sig själv: den skannar spelets kod igen.</p>`],
      ['Om spelets sida stängs', `
        <p>Spelet sparas i webbläsaren som sköter det, och ingen annanstans. Har sidan stängts av misstag eller laddats om: öppna den igen och välj <i>Fortsätt</i>, så är rundan, poängen och bilderna som de var. Telefonerna kommer tillbaka genom att skanna en kod igen; klockan väntar på dem.</p>
        <p>Ett spel sparas i tolv timmar, ett som är slut i en timme, och tills spelarna är tillbaka i väntrummet.</p>`, `
        <p>Spelet sparas i webbläsaren som sköter det, och ingen annanstans. Har sidan stängts av misstag eller laddats om: öppna den igen och välj <i>Fortsätt</i>, så är rundan, poängen och bilderna som de var. Telefoner som har spelet öppet kommer tillbaka av sig själva inom tio minuter, och klockan väntar på dem; de som gick med över wifi skannar en kod igen.</p>
        <p>Ett spel sparas i tolv timmar, ett som är slut i en timme, och tills spelarna är tillbaka i väntrummet.</p>`],
      ['Om något krånglar', `
        <ul>
          <li><b>En telefon kommer inte med:</b> den måste vara på samma wifi som enheten som visar spelet. Gästnätverk och en del jobb- och skolnätverk håller isär enheterna. Skanna koden en gång till: den byts då och då.</li>
          <li><b>En telefons skärm släcks:</b> sidan ber den att hålla sig tänd, men en telefon som sparar batteri kan släcka ändå. Stäng av batterisparandet, eller rör vid skärmen då och då.</li>
          <li><b>Inget hörs:</b> tryck en gång på någon knapp på storskärmen, och se efter att högtalaren högst upp inte är överkorsad.</li>
          <li><b>Sidan säger att något gick fel, eller går inte vidare:</b> ladda om den. Ett spel som pågår är sparat på enheten som sköter det, och en telefon får tillbaka sin plats.</li>
          <li><b>Sidan laddas inte helt:</b> kontrollera internet. Är det inte det kan webbläsaren vara för gammal: uppdatera den, eller använd en annan.</li>
        </ul>`, `
        <ul>
          <li><b>Koden går inte att skanna:</b> gå till {addr} på telefonen och skriv de fyra bokstäverna.</li>
          <li><b>Inget spel har koden:</b> kontrollera bokstäverna på skärmen som visar dem, och att spelets sida fortfarande är öppen där. En sida som öppnas på nytt får en ny kod, utom när den fortsätter ett spel.</li>
          <li><b>Ingen kontakt med spelets server:</b> kontrollera internet på enheten som sköter spelet. Spelet väntar på den, och under tiden kan telefoner gå med över wifi.</li>
          <li><b>En telefons skärm släcks:</b> sidan ber den att hålla sig tänd, men en telefon som sparar batteri kan släcka ändå. Stäng av batterisparandet, eller rör vid skärmen då och då.</li>
          <li><b>Inget hörs:</b> tryck en gång på någon knapp på storskärmen, och se efter att högtalaren högst upp inte är överkorsad.</li>
          <li><b>Sidan säger att något gick fel, eller går inte vidare:</b> ladda om den. Ett spel som pågår är sparat på enheten som sköter det, och en telefon får tillbaka sin plats.</li>
          <li><b>Sidan laddas inte helt:</b> kontrollera internet. Är det inte det kan webbläsaren vara för gammal: uppdatera den, eller använd en annan.</li>
        </ul>`],
      ['Tangenter och ljud', `
        <p>På en dator som visar spelet:</p>
        <ul>
          <li><kbd>Enter</kbd> eller mellanslag trycker på knappen som spelet väntar vid. Medan någon ritar stannar mellanslag klockan och startar den igen.</li>
          <li><kbd>R</kbd> visar hur bilden ritades, <kbd>F</kbd> går till helskärm och tillbaka, <kbd>M</kbd> stänger av och sätter på ljudet, och <kbd>?</kbd> öppnar den här hjälpen.</li>
        </ul>
        <p>Storskärmen ringer i en cykelklocka när en runda börjar, och hörs när nästa ska rita, de sista sekunderna av ett drag, vid röstningen och vid resultatet. Knappen med en högtalare stänger av ljudet. En webbläsare låter en sida höras först efter ett första tryck eller en första tangent på den.</p>`],
      ['Inställningar', `
        <p>De finns bakom kugghjulet på storskärmen, och bakom <i>Ändra</i> i väntrummet på en telefon som sköter spelet.</p>
        <ul>
          <li><b>Hur länge:</b> ett kort, ett vanligt eller ett långt spel med ett tryck, eller var för sig rundorna, dragen var och en får i en runda, tiden per drag, och tiden för att rösta, gissa och bedöma en gissning. Sidan räknar ut ungefär hur länge ett spel då tar med spelarna som är med.</li>
          <li><b>Ritandet:</b> bläcket per drag, eller ett streck per drag utan slut på bläcket.</li>
          <li><b>Orden:</b> spelets, ur de valda kategorierna, eller ord som spelarna skriver på sina telefoner. <i>Bara lätta ord</i> tar bort dem som är svårare att känna till eller att rita: bra med yngre barn. En egen lista, ett ord per rad, blir en egen kategori; andra svar som räknas skrivs efter ett snedstreck.</li>
          <li><b>Språket</b> i spelet, på alla dess skärmar.</li>
        </ul>
        <p>Inställningarna sparas på enheten som sköter spelet.</p>`],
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

  // Whether the browser kept it (else it is there for this visit only).
  function saveStore(key, v) {
    try { localStorage.setItem(key, JSON.stringify(v)); return true; } catch (e) { return false; }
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

  // A part of the page drawn anew leaves the keyboard at the button it was at.
  function keepingFocus(box, draw) {
    const at = document.activeElement;
    const id = at && at !== document.body && box.contains(at) ? at.id : '';
    draw();
    const now = id && byId(id);
    if (now && box.contains(now)) now.focus({ preventScroll: true });
  }

  // Buttons on a phone are drawn anew only where `what` they show has
  // changed: the game tells the phones of all that happens, many times a
  // second while someone draws, and a button is not to go from under the
  // finger that presses it.
  const drawn = new WeakMap();
  function redraw(box, what, draw) {
    const key = JSON.stringify([lang, what]);
    if (drawn.get(box) === key) return;
    drawn.set(box, key);
    keepingFocus(box, () => {
      box.textContent = '';
      draw();
    });
  }

  // The step this page shows, and since when. The game goes from step to
  // step by itself too, and a press meant for the step before lands on a
  // button of the next: Go on, as the last vote comes in; the second click
  // of two; a finger on the faces as one's turn begins. So the buttons that
  // end something (the round's result, a turn, the cyclist's guess) count
  // only when their step has been there a moment.
  const shown = { step: null, at: -Infinity };

  function showStep(step) {
    if (step === shown.step) return;
    shown.step = step;
    shown.at = performance.now();
  }

  function meant(fn) {
    return () => { if (performance.now() - shown.at >= test.holds) fn(); };
  }

  // The same for what comes and goes by itself in the middle of a step: there
  // since `at()` (0: not there).
  function meantSince(at, fn) {
    return () => { if (at() && Date.now() - at() >= test.holds) fn(); };
  }

  // Nor is a button of the big screen to go from under the finger that
  // presses it, as a vote comes in or a player is back: from the press to its
  // click the screen is not drawn anew. If the game goes on to its next step
  // meanwhile, the press was for the last one, and does nothing.
  const press = { on: null, late: false };   // on: a timer, should no click come; late: there is something to draw

  function pressed(e) {
    if (!e.target.closest || !e.target.closest('button')) return;
    clearTimeout(press.on);
    press.on = setTimeout(released, test.press);
  }

  function released() {
    clearTimeout(press.on);
    press.on = null;
    if (press.late) renderTv();
  }

  function clicked(e) {
    if (!press.on) return;
    clearTimeout(press.on);
    press.on = null;   // (what the button does may draw the screen)
    if (!press.late) return;
    setTimeout(released);
    if (stepNow() !== shown.step && e.target.closest('#cy-score, #cy-over, #cy-turn')) {
      e.stopPropagation();
      e.preventDefault();
    }
  }

  // Asked for less movement, in the system's settings.
  function still() {
    try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
  }

  // The screen kept on. A browser may refuse, or let go of it when the page
  // is out of sight: asked again then.
  const awake = { lock: null, asking: false };

  async function keepAwake() {
    if (!('wakeLock' in navigator) || awake.lock || awake.asking) return;
    awake.asking = true;
    try {
      awake.lock = await navigator.wakeLock.request('screen');
      awake.lock.addEventListener('release', () => { awake.lock = null; });
    } catch (e) { /* not allowed now */ }
    awake.asking = false;
  }

  function releaseWake() {
    if (awake.lock) { awake.lock.release().catch(() => {}); awake.lock = null; }
  }

  // The characters of a text as one sees them: a flag, or a face with a
  // colour of its own, is one of them and several to JavaScript.
  const seer = typeof Intl === 'object' && Intl.Segmenter ? new Intl.Segmenter() : null;
  function lettersOf(text) {
    return seer ? [...seer.segment(text)].map((s) => s.segment) : [...text];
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
    } else box.append(el('span', { class: 'cy-initial', text: lettersOf(p.name || '?')[0].toLocaleUpperCase() }));
    return box;
  }

  function dot(color) {
    return el('span', { class: 'cy-dot', style: `--c:${color}` });
  }

  // The same with the player's initial in it, where there is no room for the
  // name: the colour alone tells some people too little.
  function initialed(p, inis) {
    return el('span', { class: 'cy-ini', style: `--c:${p.color}`, text: inis.get(p.id) || '?' });
  }

  // Each player's initial, by id. Those who have it in common get another
  // letter after it: the first of their name that sets it apart from the
  // others', or if there is none (Kim and Kima) the first that is free.
  function initialsOf(players) {
    const out = new Map();
    const letters = new Map(players.map((p) => [p.id, lettersOf((p.name || '?').replace(/\s+/g, ''))]));
    const first = (p) => letters.get(p.id)[0].toLocaleUpperCase();
    for (const p of players) {
      const like = players.filter((q) => q !== p && first(q) === first(p));
      const mine = letters.get(p.id);
      const at = mine.map((x, k) => k).slice(1);
      const apart = at.filter((k) => like.every((q) => letters.get(q.id)[k] !== mine[k]));
      const taken = [...out.values()];
      const k = apart.concat(at).find((i) => !taken.includes(first(p) + mine[i]));
      out.set(p.id, !like.length ? first(p) : first(p) + (k ? mine[k] : players.indexOf(p) + 1));
    }
    return out;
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
    view: null,             // the picture on the big screen (CY_BOARD.View)
    second: 0,              // the last second of the turn's clock that was seen
    reacts: new Map(),      // player id -> {k, at, timer}: what they show the others
    gameId: '',             // the game under way, as it is written down
    written: false,         // whether the browser keeps it
    keepTimer: null,
    left: false,            // another tab has taken this one's game over
    kept: null,             // a game kept, while the page asks whether to go on with it
    held: new Map(),        // player id -> the place held for one without contact (see "Phones out of contact")
    awaited: new Set(),     // of those: the ones that the game stands still for
    backPause: false,       // the clock stands still by itself, until they are back
    standAt: 0,             // since when the screens say so (0: they do not),
    standTimer: null,       // or when they will
    roomBackAt: 0,          // when the room was last open again
    tickAt: 0,              // when the page's clock last ticked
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
    practice: false,        // and it is practice: with made-up players, and nothing of it is kept
    words: null,            // the words of a practice's rounds,
    made: 0,                // and how many of its made-up players there are
    lobbyWhy: '',           // why the last Start did not start (a key of WORDS)
    bc: null,
    relay: null,            // the game's end of the relay, where the site has one
    room: '',               // the room's code there
    way: 'direct',          // how the phones are let in now: 'room' (by the code) or 'direct' (over the Wi-Fi)
    wantDirect: false,      // the Wi-Fi was chosen
    roomWait: false,        // the room is given a moment to open
    roomTimer: null,
    offerUrl: '',
    offerNum: null,
  };

  function tvSettings() {
    const s = loadStore(STORE);
    const d = G.DEFAULTS;
    const x = s.settings || {};
    const pickNum = (v, list, def) => (list.includes(v) ? v : def);
    const custom = typeof x.custom === 'string' ? ownText(x.custom) : '';
    const cats = Array.isArray(x.cats) ? x.cats.filter((id) => W.CATS.some((c) => c.id === id)) : [];
    return {
      rounds: pickNum(x.rounds, [3, 4, 5, 6, 8, 10], d.rounds),
      turns: pickNum(x.turns, [1, 2, 3], d.turns),
      ink: ['little', 'some', 'lots', 'line'].includes(x.ink) ? x.ink : d.ink,
      timer: pickNum(x.timer, [0, 20, 30, 45, 60, 90], d.timer),
      think: pickNum(x.think, [0, 30, 60, 90, 120], d.think),
      // (none of them only with words of one's own to draw instead)
      cats: cats.length || (Array.isArray(x.cats) && W.ownList(custom).length) ? cats : null,
      custom,
      easy: x.easy === true,
      source: x.source === 'players' ? 'players' : 'game',
    };
  }

  // Of the host's own list of words, what is kept: whole words, and no more
  // than a game kept may hold.
  function ownText(text) {
    return text.length <= OWN_TEXT ? text : text.slice(0, OWN_TEXT).replace(/[^\n,;]*$/, '');
  }

  function saveTv() {
    if (tv.practice) return;
    const s = loadStore(STORE);
    s.lang = lang;
    s.sound = S.on;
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
  // offers, the clock. The phones are let in when openGame is called.
  function startHost() {
    tv.settings = tvSettings();
    S.on = loadStore(STORE).sound !== false;
    tv.recent = Array.isArray(loadStore(STORE).recent) ? loadStore(STORE).recent : [];
    tv.m = G.createMatch({ seed: newSeed(), settings: tv.settings });
    tv.m.settings.lang = lang;
    tv.host = new N.Host({ onOffer: showOffer, onUsed: offerUsed });
    // a room at the relay, where the site has one: the phones come in by its code
    if (N.relayAddress()) {
      tv.relay = new N.RelayHost({
        onLink: wireLink,
        onRoom: (code) => { tv.room = code; applyWay(); keepGame(); },
        onState: (state) => {
          if (state === 'lost' && tv.way === 'room') waitForRoom();
          if (state === 'open') tv.roomBackAt = Date.now();
          applyWay();
          if (tv.awaited.size) changeSoon();
        },
      });
      tv.way = 'room';
    }
    tv.clock = setInterval(tvTick, 200);
    listenToTabs();
    // the page goes: so does the room, and its phones are told; but the
    // phones of a game that is kept wait there for the page to come back
    window.addEventListener('pagehide', (e) => {
      keepGame();
      if (tv.relay && !e.persisted && !tv.left && !(underWay() && tv.written)) tv.relay.close();
    });
    // The browser asks first where closing the page would cost something: a
    // game that could not be kept, or phones that must scan their way back.
    window.addEventListener('beforeunload', (e) => {
      const phones = [...tv.links.values()].filter((l) => !l.local);
      const costs = underWay() ? !tv.written || phones.some((l) => !l.relay) : phones.length > 0;
      if (costs && !tv.left) { e.preventDefault(); e.returnValue = ''; }
    });
  }

  function newSeed() {
    return CY.test.seed || ((Math.random() * 2 ** 32) >>> 0);
  }

  // `kept`: the game to go on with, where that has been chosen already
  // (startChoice), or null for none; left out, the page asks.
  function startTv(kept) {
    byId('cy-ph').hidden = true;
    byId('cy-tv').hidden = false;
    startHost();
    tv.view = new B.View(byId('cy-board'), {
      strokes: () => (tv.m.cur ? tv.m.cur.strokes : []),
      colourOf: (id) => playerById(id).color,
      onWho: (id) => { showWho(byId('cy-whotag'), id && playerById(id)); syncLook(); },
    });
    tv.reader = new Reader(byId('cy-video'), { facing: 'user', onText: readCode });
    newOffer();
    tv.rotateTimer = setInterval(() => { if (tv.m.phase === 'lobby' || !byId('cy-rejoin').hidden) newOffer(); }, ROTATE_MS);
    wireDialogs();
    wireTv();
    showWay();
    renderTv();
    camIfAllowed();
    // (in the next frame: the picture's size can change that of the place that
    // is watched, and the drawings, hidden or shown, the lobby's width)
    new ResizeObserver(() => requestAnimationFrame(sizeBoard)).observe(byId('cy-boardwrap'));
    new ResizeObserver(() => requestAnimationFrame(fitHow)).observe(byId('cy-lobby'));
    begin(kept);
  }

  function begin(kept) {
    if (kept === undefined) offerKept();
    else if (kept) { tv.kept = kept; takeUp(true); }
    else openGame();
  }

  // The game is open to its players: its room at the relay (for a game kept
  // the one it had, where its phones wait), and on a phone that runs the
  // game itself the link to its own player.
  function openGame(room) {
    if (tv.relay) {
      if (room && /^[\w-]{16,64}$/.test(room.key) && N.roomTyped(room.code)) {
        tv.relay.key = room.key;
        tv.relay.code = N.roomTyped(room.code);
      }
      waitForRoom();
      tv.relay.open();
      applyWay();
    }
    if (tv.pocket) {
      const [near, far] = N.pair();
      wireLink(far);
      linked(near);
    }
  }

  /* ── A game kept ─────────────────────────────────────────────────────── */

  // The game under way is written down in the browser after every change.
  // A page that was closed by mistake or loaded again, or that a tablet let
  // go of, asks on its return whether to go on with it.

  // (until the players are back in the waiting room: its pictures and its
  // points are there to look at when it is over)
  function underWay() {
    return tv.m.phase !== 'lobby';
  }

  function keepGame() {
    clearTimeout(tv.keepTimer);
    tv.keepTimer = null;
    if (tv.left || tv.practice) return;
    if (!underWay()) { dropGame(); return; }
    if (!tv.gameId) tv.gameId = randomId();
    const match = G.pack(tv.m, Date.now());
    if (tv.paused) match.cur.left = tv.pausedLeft;
    const out = {
      id: tv.gameId,
      at: Date.now(),
      pocket: tv.pocket,
      paused: halted(),
      wifi: [...tv.links.values()].some((l) => !l.relay && !l.local) || [...tv.held.values()].some((h) => !h.relay),
      room: tv.relay && tv.room ? { key: tv.relay.key, code: tv.relay.code } : null,
      match,
    };
    tv.written = saveStore(GAME_STORE, out);
    if (tv.written) return;
    // more than the browser keeps: without the pictures of the rounds before
    match.history = match.history.map((h, k, all) => (k < all.length - 1 ? Object.assign({}, h, { strokes: [] }) : h));
    tv.written = saveStore(GAME_STORE, out);
    if (!tv.written) forgetGame();   // (else an earlier state of it would be offered)
  }

  function keepSoon() {
    if (!tv.keepTimer) tv.keepTimer = setTimeout(keepGame, INK_KEPT_MS);
  }

  // (only this page's own: another tab may have a game of its own there)
  function dropGame() {
    if (!tv.gameId) return;
    if (loadStore(GAME_STORE).id === tv.gameId) forgetGame();
    tv.gameId = '';
    tv.written = false;
  }

  function forgetGame() {
    try { localStorage.removeItem(GAME_STORE); } catch (e) { /* nothing was kept */ }
  }

  function readKept() {
    const k = loadStore(GAME_STORE);
    if (typeof k.id !== 'string' || !k.id) return null;
    const age = Math.abs(Date.now() - k.at);
    const m = age < KEPT_MS ? G.unpack(k.match, newSeed(), Date.now()) : null;
    if (m && m.phase !== 'lobby' && (m.phase !== 'final' || age < KEPT_OVER_MS)) {
      return { id: k.id, at: k.at, m, left: k.match.cur.left, room: k.room || null, wifi: !!k.wifi, pocket: !!k.pocket, paused: !!k.paused };
    }
    forgetGame();
    return null;
  }

  // Whether its phones have to scan their way back: they came over the
  // Wi-Fi, or there is no relay for them to find it by.
  function byScan(kept) {
    return kept.wifi || !tv.relay;
  }

  // At the start: a game kept is offered, unless another tab has it open.
  // Nothing is open to the phones before that is answered.
  async function offerKept() {
    const kept = readKept();
    if (!kept || await runsElsewhere(kept.id, () => { if (tv.kept === kept) leaveKept(); })) { openGame(); return; }
    tv.kept = kept;
    const { m } = kept;
    byId('cy-back-text').textContent = t('backText', { when: whenText(kept.at) }) + ' ' + t(byScan(kept) ? 'backPhonesWifi' : 'backPhones');
    byId('cy-back-how').textContent = m.phase === 'final' ? t('backOver') : roundText(m);
    const list = byId('cy-back-list');
    list.textContent = '';
    for (const p of G.standings(m)) list.append(el('li', {}, dot(p.color), el('span', { text: p.name }), el('b', { text: pointsText(p.score) })));
    byId('cy-back').showModal();   // (the keyboard is at "Go on": autofocus)
  }

  // "18:42", with the day where it is not today's.
  function whenText(at) {
    const day = new Date(at).toDateString() === new Date().toDateString() ? {} : { weekday: 'long' };
    return new Intl.DateTimeFormat(lang === 'sv' ? 'sv-SE' : 'en-GB', Object.assign({ hour: '2-digit', minute: '2-digit' }, day)).format(at);
  }

  // The answer: the game goes on where it was, or its players are back in
  // the waiting room. Either way its room is opened again, and its phones
  // are waited for, with the turn's clock standing still, before they are
  // shown as away.
  function takeUp(goOn) {
    const { kept } = tv;
    if (!kept) return;
    tv.kept = null;
    if (byId('cy-back').open) byId('cy-back').close();
    if (tv.bc) tv.bc.postMessage({ t: 'taken', id: kept.id });
    const { m } = kept;
    tv.m = m;
    tv.gameId = kept.id;
    for (const p of m.players) if (p.avatar && p.avatar.length) tv.avatars[p.id] = p.avatar;
    if (!goOn) {
      G.toLobby(m);
      m.settings = Object.assign({}, tv.settings, { lang });
    }
    const scan = byScan(kept);
    for (const p of m.players) {
      if (!p.online) continue;
      hold(p.id, scan ? BACK_WIFI_MS : BACK_ROOM_MS, !scan);
      tv.awaited.add(p.id);
    }
    // (what was left of the step's time then: the time until the answer does not count)
    if (m.cur && kept.left != null) {
      tv.paused = true;
      tv.pausedLeft = kept.left;
      tv.backPause = !kept.paused;
    }
    openGame(kept.room);
    afterChange();
    if (!scan || !underWay() || m.phase === 'final') return;
    if (tv.pocket) ph.doorSoon = true;
    else openRejoin();
  }

  // Another tab has taken it up: this one is a game of its own.
  function leaveKept() {
    tv.kept = null;
    byId('cy-back').close();
    openGame();
  }

  // Whether another tab of this browser has the game open. One that is busy
  // may answer after the time it is given, and is heeded then too: `late`.
  function runsElsewhere(id, late) {
    if (typeof BroadcastChannel === 'undefined') return Promise.resolve(false);
    return new Promise((done) => {
      const bc = new BroadcastChannel('cyklar');
      let inTime = true;
      setTimeout(() => { inTime = false; done(false); }, TAB_MS);
      bc.onmessage = (e) => {
        if (!e.data || e.data.t !== 'running' || e.data.id !== id) return;
        bc.close();
        if (inTime) done(true);
        else late();
      };
      bc.postMessage({ t: 'running?', id });
    });
  }

  // What the other tabs of this browser say: a phone's link opened in one of
  // them (cyklar.html#a=...) is handed over by it, and a tab that finds a
  // game kept asks who has it. A tab that did not answer in time and finds
  // its game taken over lets go of it, and is opened anew.
  function listenToTabs() {
    if (typeof BroadcastChannel === 'undefined') return;
    const bc = new BroadcastChannel('cyklar');
    bc.onmessage = (e) => {
      const d = e.data;
      if (!d) return;
      if (d.t === 'answer') takeLink(bc, d);
      else if (d.t === 'running?') { if (tv.gameId && d.id === tv.gameId && underWay()) bc.postMessage({ t: 'running', id: d.id }); }
      else if (d.t === 'taken') {
        if (tv.kept && tv.kept.id === d.id) leaveKept();
        else if (tv.gameId && d.id === tv.gameId) { tv.left = true; location.reload(); }
      }
    };
    tv.bc = bc;
  }

  /* ── Offers and the QR code ──────────────────────────────────────────── */

  // Another code to let a phone in by over the Wi-Fi. (Not every browser can
  // connect to one by itself: where it can not, the room's code is the way.)
  function newOffer() {
    if (N.canPair()) tv.host.fresh();
  }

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
  // was chosen; and the room alone in a browser that can do nothing else.
  function wayNow() {
    if (tv.relay && !N.canPair()) return 'room';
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
    const none = !room && !N.canPair();   // (nothing to scan: only the line that says what to do)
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
    byId('cy-qrnote').textContent = none ? t('noDirect') : !room ? (url ? t('qrNote') : '') : on ? '' : t(tv.relay.state === 'lost' ? 'roomLost' : 'roomOpening');
    const code = on ? tv.room : '····';
    byId('cy-join').dataset.way = none ? 'none' : tv.way;
    byId('cy-step2').hidden = room || none;
    byId('cy-step-code').hidden = !room;
    orGoTo(byId('cy-roomtext'), 'roomOr');
    byId('cy-roomcode').textContent = code;
    byId('cy-copyrow').hidden = !on;
    // the way to the start page (shown only where there is a finger to draw with)
    byId('cy-hereline').hidden = false;
    put('cy-herebtn', tv.relay ? 'joinHere' : 'toStart');
    // the other way
    byId('cy-wayline').hidden = !tv.relay || !N.canPair();
    if (tv.relay) {
      const fell = !room && !tv.wantDirect;
      byId('cy-waytext').textContent = fell ? t('wayFell') : '';
      byId('cy-waybtn').textContent = t(room ? 'wayDirect' : fell ? 'wayRetry' : 'wayRoom');
    }
    // a phone that comes in during the game, new or back
    const back = !!tv.m && missing();
    byId('cy-rejoin').dataset.way = tv.way;
    byId('cy-rejoin-title').textContent = t(back ? 'rejoinTitle' : 'doorOpen');
    byId('cy-rejoin-text').textContent = (!room ? t('rejoinText') : t(back ? 'rejoinRoom' : 'letinRoom', { addr: joinShort(), code })) + ' ' + t('letinNew');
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

  // Whether a phone is out: away, or on its way back to a game taken up again.
  function missing() {
    return tv.awaited.size > 0 || tv.m.players.some((p) => !p.online && !p.out);
  }

  /* ── Reading codes with a camera ─────────────────────────────────────── */

  // The browser's own reader of codes where it has one, else jsQR, fetched
  // when a camera first needs it.
  const scan = { detector: null, jsqr: null, failedAt: 0 };

  async function scanner() {
    if (scan.detector || scan.jsqr) return true;
    if (typeof BarcodeDetector !== 'undefined' && !CY.test.noDetector) {
      try {
        const f = await BarcodeDetector.getSupportedFormats();
        if (f.includes('qr_code')) { scan.detector = new BarcodeDetector({ formats: ['qr_code'] }); return true; }
      } catch (e) { /* fall back */ }
    }
    if (typeof jsQR === 'undefined') {
      if (Date.now() - scan.failedAt < READER_AGAIN_MS) return false;
      await new Promise((resolve) => {
        const s = document.createElement('script');
        s.src = './vendors/js/jsQR-1.4.0.js';
        s.onload = resolve;
        s.onerror = resolve;
        document.head.append(s);
      });
    }
    if (typeof jsQR !== 'undefined') { scan.jsqr = jsQR; return true; }
    scan.failedAt = Date.now();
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
    if (tv.pocket || tv.way === 'room' || !N.canPair() || tv.camState === 'on' || tv.camState === 'starting') return;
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
    newOffer();
    if (!await scanner() && tv.camState === 'on') {
      camNote(t('camNoReader'), 'bad');
      byId('cy-nocam').open = true;
    }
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

  // A phone's link opened in this browser and handed over by its tab: the
  // game takes it, and says what became of it.
  async function takeLink(bc, d) {
    const c = typeof d.text === 'string' ? N.carried(d.text) : null;
    if (!c || c.info.kind !== 'a') return;
    if (c.info.tag.slice(0, 4).join() !== tv.host.room.join()) return;   // another game's, in another tab
    bc.postMessage({ t: 'taking', text: c.packed });
    camNote(t('camGot'), 'busy');
    const r = await takeAnswer(c.packed);
    noteTaken(r);
    bc.postMessage({ t: 'took', text: c.packed, ok: r.ok, why: r.ok ? '' : r.why });
  }

  /* ── Phones that let others in ───────────────────────────────────────── */

  // A phone asks for a code to show: an offer of its own from the game.
  // The same one while it is fresh, so that a phone that puts its code
  // away and shows it again shows the one someone may just have scanned;
  // two at most are kept for a phone.
  async function doorOpen(link) {
    if (!N.canPair()) return;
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
      // through the relay a phone finds its way back by itself, and says who
      // it is again on a new link. (One that the game has not heard from for
      // a while, 'silent', has had its time already.)
      hold(pid, link.relay && ['left', 'replaced'].includes(why) ? HOLD_MS : 0, !!link.relay);
      if (why === 'relay lost') waitFor(pid);
      else if (why === 'left' || why === 'replaced') changeSoon();
      else contactGone(pid);
    };
  }

  // A line that its phone was drawing when its contact went. With one line a
  // turn it is taken back: the turn stays the player's (while their place is
  // held, or when the phone is back on a new link), to draw the line anew.
  // With ink it is a line as far as it came, and if it took the last of the
  // ink the turn ends, as it does when the finger lifts.
  function lineCut(pid) {
    const { m } = tv;
    if (!G.cutLine(m, pid)) {
      if (m.phase !== 'draw' || m.cur.who !== pid || !m.cur.drawing) return;
      G.strokeEnd(m, pid, Date.now());
      if (!m.cur.ink) inkOut(pid);
      return;
    }
    broadcast({ t: 'un', id: pid }, pid);
    paintSoon();
    turnSoon();
    sendSoon();
    keepSoon();
  }

  /* ── Phones out of contact ───────────────────────────────────────────── */

  // A phone that loses its contact has its place held a moment, so that a
  // second without it costs no one a turn; while it is that phone's turn the
  // clock stands still. After that the game goes on without its player, who
  // is shown as away and can come back.
  //
  // But not where the game would be spoilt: when it is the game's own
  // contact with the relay that is gone, so that all phones are at once, or
  // when fewer than three of a round's players are in contact. Then the
  // game stands still, its clock too, and waits for as long as it takes. The
  // screens say for whom, and whoever is there may choose to go on without
  // them. (A player who left, or was taken out, is not waited for.)

  // In the middle of a match.
  function playing() {
    return underWay() && tv.m.phase !== 'final';
  }

  // The place of a player without contact, held for `ms` (0: until someone
  // says otherwise). relay: they came through it, and find their way back
  // by themselves.
  function hold(pid, ms, relay) {
    const was = tv.held.get(pid);
    if (was) clearTimeout(was.timer);
    tv.held.set(pid, { relay, timer: ms ? setTimeout(() => contactGone(pid), ms) : null });
  }

  // Whether the place was held.
  function unhold(pid) {
    const h = tv.held.get(pid);
    if (h) clearTimeout(h.timer);
    tv.held.delete(pid);
    tv.awaited.delete(pid);
    return !!h;
  }

  function relayLost() {
    return !!tv.relay && tv.relay.state !== 'open';
  }

  function tooFew() {
    return playing() && tv.m.cur.ids.filter((id) => tv.links.has(id)).length < G.MIN_PLAYERS;
  }

  // Whether the game can not do without this player just now.
  function needed(pid) {
    return (tv.held.get(pid).relay && relayLost()) || tooFew();
  }

  // The time that a place was held is over.
  function contactGone(pid) {
    if (tv.links.has(pid) || !tv.held.has(pid)) return;
    if (needed(pid)) waitFor(pid);
    else letGo([pid]);
  }

  // The game stands still for this player.
  function waitFor(pid) {
    hold(pid, 0, tv.held.get(pid).relay);
    tv.awaited.add(pid);
    changeSoon();
  }

  // The game goes on without them: they are away.
  function letGo(ids) {
    for (const pid of ids) {
      unhold(pid);
      if (tv.links.has(pid)) continue;
      G.leave(tv.m, pid, Date.now());
      if (!G.player(tv.m, pid)) delete tv.avatars[pid];
    }
    afterChange();
  }

  // Chosen by someone who is there.
  function goOnWithout() {
    if (standing() && anyoneIn()) letGo([...tv.awaited]);
  }

  function anyoneIn() {
    return tv.m.players.some((p) => tv.links.has(p.id));
  }

  // The game stands still. (Its clock does too while the phone that draws is
  // out of contact, though the game goes on for the others.)
  function standing() {
    return playing() && tv.awaited.size > 0;
  }

  // After any change: whether the game still has to wait for each of those
  // it waits for, whether its clock goes, and whether the screens say so (a
  // contact that is back at once is not worth a word).
  function syncStand() {
    const { m } = tv;
    for (const [pid, h] of tv.held) {
      const p = G.player(m, pid);
      if (!p || !p.online) unhold(pid);
      else if (tv.awaited.has(pid) && !h.timer && !needed(pid)) {
        // enough of them are back, or the room is: the others have a little more time
        hold(pid, Math.max(HOLD_MS, tv.roomBackAt + BACK_ROOM_MS - Date.now()), h.relay);
      }
    }
    // (a clock that someone stopped stays so: see setPause)
    const still = standing() || (m.phase === 'draw' && tv.held.has(m.cur.who));
    if (still && !tv.paused && m.cur.deadline != null) {
      stopClock();
      tv.backPause = true;
    } else if (!still && tv.backPause) goClock();
    if (!standing()) {
      clearTimeout(tv.standTimer);
      tv.standTimer = null;
      tv.standAt = 0;
    } else if (!tv.standAt && !tv.standTimer) {
      tv.standTimer = setTimeout(() => {
        tv.standTimer = null;
        tv.standAt = Date.now();
        sendViews();
        renderTv();
      }, test.stand);
    }
  }

  // Several phones go at once: one change of it all.
  let changeQueued = false;
  function changeSoon() {
    if (changeQueued) return;
    changeQueued = true;
    setTimeout(() => {
      changeQueued = false;
      afterChange();
    });
  }

  function fromPhone(link, msg) {
    const m = tv.m;
    // one who left while the phone was out of contact: said on its next link,
    // and nothing else
    if (msg.t === 'bye' && !link.pid && typeof msg.pid === 'string') {
      takeOut(msg.pid.slice(0, 24));
      link.close('removed');
      return;
    }
    if (msg.t === 'hi') {
      const pid = typeof msg.pid === 'string' ? msg.pid.slice(0, 24) : randomId();
      const old = tv.links.get(pid);
      if (old && old !== link) { old.pid = null; old.close('replaced'); }
      const waited = tv.awaited.has(pid);
      const held = unhold(pid);   // back before its place was let go: it never left
      lineCut(pid);               // (a page opened anew in the middle of its line)
      const r = G.join(m, { id: pid, name: msg.name, color: msg.color, avatar: msg.avatar, ready: !!msg.ready });
      if (!r.ok) {
        link.send({ t: 'no', why: r.why });
        camNote(t('camFull'), 'bad');
        setTimeout(() => link.close('refused'), 1500);
        return;
      }
      link.pid = pid;
      tv.links.set(pid, link);
      const p = G.player(m, pid);
      // (the face as it is now: one drawn while the phone had no contact comes with this)
      const faced = !!tv.avatars[pid];
      if (p.avatar) tv.avatars[pid] = p.avatar;
      else delete tv.avatars[pid];
      if (!held) camNote(p.name ? t(r.back ? 'camBack' : 'camWelcome', { name: p.name }) : t('camPhoneIn'), 'good');
      link.send({ t: 'welcome', pid, back: r.back, named: !!p.name, colours: G.COLOURS });
      // the others' faces, and this one's to the others
      for (const [id, a] of Object.entries(tv.avatars)) if (id !== pid) link.send({ t: 'av', id, a });
      if (p.avatar || faced) broadcast({ t: 'av', id: pid, a: p.avatar }, pid);
      if (m.cur) for (const msg of picMessages()) link.send(msg);
      // words of their own that the phone kept (its page was opened anew
      // in the waiting room): handed in again
      if (m.phase === 'lobby' && Array.isArray(msg.words)) {
        for (const w of msg.words.slice(0, G.MAX_OWN)) {
          if (w && typeof w.cat === 'string' && typeof w.word === 'string') G.addWord(m, pid, w.cat, w.word);
        }
      }
      // whoever was let in is in: the code is put away, unless another is still out
      if ((!held || waited) && !tv.pocket && !byId('cy-rejoin').hidden && !missing()) closeRejoin();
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
        if (named && named !== before) camNote(t('camWelcome', { name: named }), 'good');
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
      case 'host':
        // what the big screen's buttons do, asked for from a phone: only
        // while the step of the round it was asked for in lasts
        if (mayLead(link) && (msg.at === undefined || msg.at === stepNow())) hostDo(msg.do, msg.id);
        break;
      case 'pics':
        if (m.phase === 'final') for (const part of galleryMessages()) link.send(part);
        break;
      case 'react':
        react(pid, msg.k);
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
        changed = G.vote(m, pid, msg.id, Date.now());
        break;
      case 'guess':
        changed = G.makeGuess(m, pid, msg.text, Date.now());
        break;
      case 'judge':
        changed = G.judge(m, pid, msg.yes, Date.now());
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
      case 'bye':
        takeOut(pid);
        break;
      default:
        break;
    }
    if (changed === 'ink') { turnSoon(); sendSoon(); keepSoon(); }
    else if (changed) afterChange();
  }

  // What a player shows the others, beside their name for a moment: on the
  // big screen, or on every phone where there is none.
  function react(pid, k) {
    if (!Number.isInteger(k) || !REACTIONS[k] || !G.player(tv.m, pid)) return;
    const now = Date.now();
    const was = tv.reacts.get(pid);
    if (was && now - was.at < REACT_GAP_MS / 2) return;
    if (was) clearTimeout(was.timer);
    tv.reacts.set(pid, { k, at: now, timer: setTimeout(() => { tv.reacts.delete(pid); showReact(pid); }, REACT_MS) });
    if (tv.pocket) broadcast({ t: 'react', id: pid, k });
    else showReact(pid);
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
    const first = tv.m.players.find((p) => p.online && !tv.awaited.has(p.id));
    return !!first && first.id === pid;
  }

  // Whose phone can do what the big screen's buttons do: the first
  // player's, and the one that runs the game itself.
  function mayLead(link) {
    return !!link.local || isVip(link.pid);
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
      const v = G.phoneView(tv.m, id, now, asker());
      v.lang = lang;
      v.vip = isVip(id);
      v.lead = mayLead(link);
      v.mayDeal = v.lead && canDeal();
      v.paused = halted();                                  // whether someone has stopped the clock,
      v.held = tv.paused && tv.backPause;                   // or it stands still by itself;
      v.waits = tv.awaited.size ? [...tv.awaited] : null;   // whose phones are on their way back,
      v.still = standing();                                 // whether the game stands still for them,
      v.stand = tv.standAt ? { server: relayLost(), scan: scanBack(), go: v.lead } : null;   // and what to say of it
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
    const has = (...types) => events.some((e) => types.includes(e.type));
    if (has('turnEnd', 'round')) clearTimeout(tv.inkTimer);
    if (has('result')) keepWord();
    // a pause goes on over a step that is skipped, with all of the next
    // one's time, and is over where there is no clock
    if (tv.paused) {
      if (!m.cur || m.cur.deadline == null) { tv.paused = false; tv.pausedLeft = null; tv.backPause = false; }
      else if (has('turn', 'vote', 'tie', 'counted', 'judge')) tv.pausedLeft = Math.max(0, m.cur.deadline - Date.now());
    }
    syncStand();
    if (has('turnEnd', 'round', 'vote')) for (const msg of picMessages()) broadcast(msg);
    sendViews();
    if (tv.view && has('round', 'final', 'lobby')) tv.view.reset();
    renderTv();
    if (!tv.pocket) {
      events.forEach(hear);
      // before the votes: who drew what, once more
      if (events.some((e) => e.type === 'vote') && m.cur.strokes.length > 1 && !still()) tv.view.again();
    }
    keepGame();
    if (tv.practice && m.phase === 'lobby') fillPractice();
    if (tv.links.size || underWay()) keepAwake();
    else releaseWake();
  }

  const HEARD = { round: 'bell', turn: 'turn', vote: 'vote', tie: 'vote', final: 'end' };

  function hear(e) {
    const name = e.type === 'result' ? (e.caught ? 'caught' : 'away') : HEARD[e.type];
    if (name) S.play(name);
  }

  // Lines for a phone, in messages of at most 48 KB, as a channel may refuse
  // a longer one (Safari's limit is 64 KB): the first is `first` with the
  // lines, the others `then`.
  function inParts(strokes, first, then) {
    const out = [];
    let part = [];
    let size = 0;
    const flush = () => {
      out.push(Object.assign({}, out.length ? then : first, { s: part }));
      part = [];
      size = 0;
    };
    for (const st of strokes) {
      // (one line a turn can be longer than a message holds: its points go
      // in pieces, each after the first marked as more of the same line)
      for (let at = 0, start = true; start || at < st.pts.length; start = false) {
        const pts = st.pts.slice(at, at + PIC_PTS);
        at += pts.length;
        const n = pts.length * 5 + 40;
        if (part.length && size + n > 48000) flush();
        part.push(start ? { id: st.id, pts, turn: st.turn } : { id: st.id, pts, turn: st.turn, more: true });
        size += n;
      }
    }
    flush();
    return out;
  }

  // The whole picture, to set a phone's board right: the first message says
  // to start afresh, the others add to it.
  function picMessages() {
    return inParts(G.strokesOf(tv.m), { t: 'pic' }, { t: 'pic+' });
  }

  // And all the match's, when it is over, for a phone to look at and save.
  function galleryMessages() {
    const out = tv.m.history.flatMap((h, k) => inParts(h.strokes, {
      t: 'gal', k, n: h.n, cat: h.cat, word: h.word, cyclist: h.cyclist, caught: h.caught, ids: h.ids,
    }, { t: 'gal+', k }));
    return out.concat({ t: 'gals', of: tv.m.history.length });
  }

  // The game's words are left alone for some games when they have been
  // played; the players' own are theirs to keep.
  function keepWord() {
    const h = tv.m.history[tv.m.history.length - 1];
    if (h && !h.by) hadWord(h.word);
  }

  function hadWord(word) {
    tv.recent.push(G.wordKey(word));
    saveTv();
  }

  function tvTick() {
    const m = tv.m;
    const now = Date.now();
    const gap = tv.tickAt ? now - tv.tickAt : 0;
    tv.tickAt = now;
    if (tv.paused || !m.cur || m.cur.deadline == null) return;
    if (gap > (document.hidden && !tv.pocket ? HIDDEN_MS : SLEPT_MS)) { m.cur.deadline += gap; sendSoon(); }
    if (G.tick(m, now)) { afterChange(); return; }
    const s = Math.ceil((m.cur.deadline - now) / 1000);
    if (s !== tv.second && s > 0 && s <= 5 && !tv.pocket) S.play('tick');
    tv.second = s;
    turnSoon();
  }

  /* ── Host actions ────────────────────────────────────────────────────── */

  function picker() {
    if (tv.practice) return tv.words;
    const s = tv.settings;
    return W.picker(lang, s.cats, s.custom, tv.recent, G.wordKey, s.easy);
  }

  // The same for the rules to ask whether there is a word left for another
  // round, which is said in every view that is sent: looked for once for
  // each word played. (Practice has as many as it has rounds.)
  const left = { m: null, key: '', word: null };
  function asker() {
    const { m } = tv;
    if (tv.practice) return null;
    return () => {
      const key = [lang, m.deals, m.used.length].join();
      if (left.m !== m || left.key !== key) Object.assign(left, { m, key, word: picker()(() => 0, m.used) });
      return left.word;
    };
  }

  // Whether a game can start: with players enough, and enough of them in
  // contact.
  function canStart() {
    const c = G.canStart(tv.m);
    const on = tv.m.players.filter((p) => p.online && !tv.awaited.has(p.id));
    return c.ok && on.length < G.MIN_PLAYERS ? { ok: false, why: 'few', need: G.MIN_PLAYERS } : c;
  }

  // The waiting room says what is missing (too few players, a player
  // with no word handed in); tv.lobbyWhy what else stopped a start.
  function tvStart() {
    const m = tv.m;
    if (m.phase !== 'lobby') return false;
    // (the settings may be open on this screen as the first player starts
    // from a phone: what is chosen there by now is what is played)
    const choosing = byId('cy-settings').open;
    if (choosing) readSettings();
    m.settings = Object.assign({}, tv.settings, { lang });
    tv.lobbyWhy = '';
    if (!canStart().ok) {
      renderTv();
      return false;
    }
    // a player still choosing a name gets one
    m.players.forEach((p, k) => { if (!p.name) G.profile(m, p.id, { name: (lang === 'sv' ? 'Spelare ' : 'Player ') + (k + 1) }); });
    tv.paused = false;
    const r = G.start(m, picker());
    if (!r.ok) {
      if (r.why === 'words') tv.lobbyWhy = m.settings.source === 'players' ? 'ownNone' : 'needCat';
      afterChange();
      return false;
    }
    if (choosing) byId('cy-settings').close();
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
    if (tv.practice) { location.reload(); return false; }
    G.toLobby(m);
    for (const id of Object.keys(tv.avatars)) if (!G.player(m, id)) delete tv.avatars[id];
    if (!tvStart()) openLobby();
    return true;
  }

  function tvToLobby() {
    if (tv.practice) { endPractice(); return; }
    G.toLobby(tv.m);
    openLobby();
  }

  function tvEnd() {
    if (underWay() && tv.m.phase !== 'final') tvToLobby();
  }

  // The round dealt again, with another word and another cyclist: when
  // someone does not know the word there is, or has seen another's card.
  function canDeal() {
    const m = tv.m;
    return ['reveal', 'draw', 'vote'].includes(m.phase) && !G.noRound(m, asker());
  }

  function tvDeal() {
    const was = tv.m.cur;
    if (!canDeal() || !G.redeal(tv.m, picker()).ok) return;
    if (!was.by) hadWord(was.word);
    afterChange();
  }

  function openLobby() {
    tv.paused = false;
    afterChange();
    if (tv.pocket) return;
    newOffer();
    camStart();
  }

  function tvSkip() {
    const m = tv.m;
    G.settle(m, true, Date.now());
    afterChange();
  }

  // Whether someone has stopped the clock: it can stand still by itself too,
  // while the phone that draws, or too many of them, are out of contact
  // (syncStand), which is no pause to those who play.
  function halted() {
    return tv.paused && !tv.backPause;
  }

  function setPause(on) {
    const c = tv.m.cur;
    if (on === halted() || !c || c.deadline == null) return;
    if (!on) goClock();
    else if (tv.paused) tv.backPause = false;   // (it stands still already: now until someone lets it go)
    else stopClock();
    syncStand();
    sendViews();
    renderTv();
    keepGame();
  }

  // The clock of the step that is on, stopped and let go again.
  function stopClock() {
    tv.paused = true;
    tv.backPause = false;
    tv.pausedLeft = Math.max(0, tv.m.cur.deadline - Date.now());
  }

  function goClock() {
    const c = tv.m.cur;
    if (c && c.deadline != null) c.deadline = Date.now() + (tv.pausedLeft || 0);
    tv.paused = false;
    tv.backPause = false;
    tv.pausedLeft = null;
  }

  // The same, asked for from the first player's phone (hostDo there).
  const HOST_DO = {
    skip: () => tvSkip(),
    pause: () => setPause(true),
    play: () => setPause(false),
    deal: () => tvDeal(),
    away: () => goOnWithout(),
    out: (pid) => { if (typeof pid === 'string') takeOut(pid); },
    end: () => tvEnd(),
    lobby: () => { if (tv.m.phase === 'final') tvToLobby(); },
  };

  function hostDo(what, pid) {
    if (Object.keys(HOST_DO).includes(what)) HOST_DO[what](pid);
  }

  // Which step of which round it is: a skip asked for as the turn went by
  // itself is not to skip the next one.
  function stepOf(v) {
    return [v.deal, v.phase, v.turn, v.ballot].join(':');
  }

  function stepNow() {
    return stepOf(Object.assign({}, tv.m.cur, { phase: tv.m.phase }));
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

  // "Round 2 of 5"; with the players' own words the rounds are as many as
  // the words allow.
  function roundText(m) {
    return m.settings.source === 'players' ? t('roundN', { n: m.round }) : t('round', { n: m.round, of: m.settings.rounds });
  }

  function pointsText(n) {
    return n === 1 ? t('pointsOne') : t('pointsMany', { n });
  }

  function renderTv() {
    if (tv.pocket) return;
    if (press.on) { press.late = true; return; }
    press.late = false;
    const m = tv.m;
    showStep(stepNow());
    const inGame = underWay();
    root.classList.toggle('cy-playing', inGame);
    byId('cy-lobby').hidden = inGame;
    byId('cy-game').hidden = !inGame;
    // (one of the last match's pictures, open as the next is begun from a phone)
    if (m.phase !== 'final' && byId('cy-pic').open) byId('cy-pic').close();
    byId('cy-pausebtn').hidden = !m.cur || m.cur.deadline == null || standing();
    byId('cy-pausebtn').setAttribute('aria-pressed', halted() ? 'true' : 'false');
    byId('cy-soundbtn').setAttribute('aria-pressed', S.on ? 'true' : 'false');
    byId('cy-status').textContent = !inGame || m.phase === 'final' ? '' : roundText(m) + ' · ' + t('categoryIs', { cat: m.cur.cat });
    // a phone may come in, new or back, until the game is over
    const out = missing();
    const may = inGame && m.phase !== 'final' && (out || m.players.length < G.MAX_PLAYERS);
    byId('cy-letin').hidden = !may;
    byId('cy-letin').textContent = t(out ? 'letIn' : 'doorOpen');
    renderOuts();
    if (!byId('cy-rejoin').hidden) {
      if (may) showWay();
      else closeRejoin();
    }
    if (inGame) {
      renderScores();
      renderTurn();
      renderOver();
      paintSoon();
    } else renderLobby();
    renderCam();
    renderStand();
    const line = byId('cy-status').textContent;
    if (line && line !== tv.lastSay) { tv.lastSay = line; say(line); }
  }

  // For whom the game stands still, over the top of the picture. (Written
  // into the elements there are: its buttons stay under the finger.)
  function renderStand() {
    const on = tv.standAt > 0;
    byId('cy-stand').hidden = !on;
    if (!on) return;
    const server = relayLost();
    const put = (id, text) => { if (byId(id).textContent !== text) byId(id).textContent = text; };
    put('cy-stand-head', standHead([...tv.awaited].map(nameOf), server));
    put('cy-stand-text', t(server ? 'standServer' : scanBack() ? 'standScan' : 'standRoom'));
    // (with the server gone the room's code lets no one in, until the Wi-Fi takes over)
    byId('cy-stand-code').hidden = server && tv.way === 'room';
    byId('cy-stand-go').hidden = !anyoneIn();
  }

  function standHead(names, server) {
    if (server) return t('standServerHead');
    return names.length > 4 ? t('standForN', { n: names.length }) : t('standFor', { list: listText(names) });
  }

  // Whether one of those has to scan the way back: they came over the Wi-Fi.
  function scanBack() {
    return [...tv.awaited].some((id) => !tv.held.get(id).relay);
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
      const out = tv.awaited.has(p.id);
      if (out) sub.push(t('comesBack'));
      if (own && p.name) sub.push(wordsText(G.wordsOf(m, p.id).length));
      if (m.wins[p.id]) sub.push(winsText(m.wins[p.id]));
      if (k === 0) sub.push(t('vip'));
      const li = el('li', { class: 'cy-pl' + (out ? ' cy-off' : '') },
        face(p, tv.avatars, 44),
        el('span', { class: 'cy-pl-who' },
          el('span', { class: 'cy-pl-name', text: p.name || t('choosing') }),
          sub.length ? el('span', { class: 'cy-pl-vip', text: sub.join(' · ') }) : null),
        el('button', {
          type: 'button', class: 'cy-iconbtn cy-pl-x', 'aria-label': t('remove', { name: p.name || '?' }), title: t('remove', { name: p.name || '?' }),
          onclick: () => takeOut(p.id),
        }, '✕'));
      li.style.setProperty('--c', p.color);
      list.append(li);
    });
    byId('cy-empty').hidden = m.players.length > 0;
    byId('cy-tryline').hidden = m.players.length > 0;
    byId('cy-count').textContent = m.players.length ? t('count', { n: m.players.length, max: G.MAX_PLAYERS }) : '';
    byId('cy-setsum').textContent = settingsLine();
    byId('cy-setabout').textContent = aboutText();
    const c = canStart();
    byId('cy-start').disabled = !c.ok;
    byId('cy-note').textContent = lobbyNote(c);
    fitHow();
  }

  // What the game is, in three small drawings under the cards: where the
  // window has room for them.
  function fitHow() {
    const lobby = byId('cy-lobby');
    const how = byId('cy-how');
    if (lobby.hidden) return;
    how.hidden = false;
    how.hidden = lobby.scrollHeight > lobby.clientHeight + 1;
  }

  function settingsLine() {
    const s = tv.settings;
    return t('setSummary', {
      rounds: s.rounds, turns: s.turns === 1 ? t('turnsEach1') : t('turnsEach', { n: s.turns }), ink: t('inkWord_' + s.ink), time: s.timer ? t('timeEach', { s: s.timer }) : t('timeNone'),
    }) + (s.source === 'players' ? ' · ' + t('sumOwn') : s.easy ? ' · ' + t('sumEasy') : '');
  }

  // About how long a game takes as it is set, with the players who are in
  // (or five, while they are too few to go by) and the words that they have
  // handed in.
  function aboutLong(s) {
    const { m } = tv;
    const p = m.players.length >= G.MIN_PLAYERS ? m.players.length : 5;
    const own = s.source === 'players' ? G.ownRounds(m).most : 0;
    return { p, n: G.minutes(own ? Object.assign({}, s, { rounds: Math.min(own, s.rounds) }) : s, p) };
  }

  function aboutText() {
    return ' · ' + t('about', aboutLong(tv.settings));
  }

  function winsText(n) {
    return n === 1 ? t('winsOne') : t('winsMany', { n });
  }

  // Whether the end of a match says who has won how many: not after the
  // first one, which its heading tells of.
  function tellWins(standings) {
    return standings.reduce((a, e) => a + e.wins, 0) > standings.filter((e) => e.place === 1).length;
  }

  // Under Start: what the game waits for, or how far the words will go.
  function lobbyNote(c) {
    const m = tv.m;
    if (!c.ok) {
      if (c.why === 'words') return waitingFor(c.missing.map((id) => playerById(id).name || '…'));
      return tv.awaited.size && relayLost() ? t('roomLost') : t('needMore', { n: G.MIN_PLAYERS });
    }
    if (tv.lobbyWhy) return t(tv.lobbyWhy);
    return ownWords() ? t('ownEnough', { r: roundsText(G.ownRounds(m)) }) : '';
  }

  // A player is taken out, or has said goodbye. Out of the waiting room they
  // are gone; out of a game their row stays, with its points, and the game
  // does not wait for them.
  function takeOut(id) {
    if (!G.player(tv.m, id)) return;
    const link = tv.links.get(id);
    tv.links.delete(id);
    if (link) { link.send({ t: 'no', why: 'removed' }); link.close('removed'); }
    unhold(id);
    G.leave(tv.m, id, Date.now(), true);
    if (!G.player(tv.m, id)) delete tv.avatars[id];
    afterChange();
  }

  // During a game it is asked first.
  function askOut(p, act) {
    ask(t('outConfirm', { name: p.name || '?' }), t('outYes'), act, t('cancel'));
  }

  // The big screen's list of whom to take out, during a game.
  function openOuts() {
    byId('cy-outs').showModal();
    renderOuts();
  }

  function renderOuts() {
    const d = byId('cy-outs');
    if (!d.open) return;
    const list = tv.m.players.filter((p) => p.online);
    if (!playing() || !list.length) { d.close(); return; }
    const box = byId('cy-outs-body');
    redraw(box, list.map((p) => [p.id, p.name, p.color]), () => box.append(outList(list, (p) => {
      d.close();
      askOut(p, () => takeOut(p.id));
    })));
  }

  // Players in a sheet, each with a button that takes them out.
  function outList(list, act) {
    return el('ul', { class: 'cy-host-players' }, list.map((p) => {
      const label = t('remove', { name: p.name || '?' });
      return el('li', { style: `--c:${p.color}` }, dot(p.color), el('span', { text: p.name || t('choosing') }),
        el('button', { type: 'button', class: 'cy-iconbtn cy-pl-x', id: 'cy-out-' + p.id, 'aria-label': label, title: label, onclick: () => act(p) }, '✕'));
    }));
  }

  // From the votes on the picture is done, and can be looked at again: a
  // player pressed at the left has their lines stand out.
  const LOOKED_AT = ['vote', 'guess', 'judge', 'result'];

  function renderScores() {
    const m = tv.m;
    const c = m.cur;
    const ol = byId('cy-score');
    const order = m.players.slice().sort((a, b) => b.score - a.score);
    keepingFocus(ol, () => {
      ol.textContent = '';
      for (const p of order) {
        const marks = [];
        const out = !p.online || tv.awaited.has(p.id);
        if (out) marks.push(el('span', { class: 'cy-mark cy-mark-off', text: t(p.out ? 'gone' : 'away') }));
        else if (p.late) marks.push(el('span', { class: 'cy-mark cy-mark-off', text: t('lateMark') }));
        if (c && m.phase === 'reveal' && c.seen[p.id]) marks.push(el('span', { class: 'cy-mark', text: '✓' }));
        if (c && m.phase === 'vote' && c.votes[p.id]) marks.push(el('span', { class: 'cy-mark', text: '✓' }));
        if (c && m.phase === 'judge' && p.id in c.judges) marks.push(el('span', { class: 'cy-mark', text: '✓' }));
        if (c && (m.phase === 'result' || m.phase === 'final') && c.cyclist === p.id) marks.push(bikeIcon('cy-mark-bike'));
        const gain = c && m.phase === 'result' && c.points ? c.points[p.id] : null;
        const li = el('li', { class: 'cy-sc' + (c && c.who === p.id && m.phase === 'draw' ? ' cy-now' : '') + (out ? ' cy-off' : ''), 'data-pid': p.id },
          LOOKED_AT.includes(m.phase) && c.strokes.some((s) => s.id === p.id) ? linesBtn(p, tv.view, syncLook) : null,
          face(p, tv.avatars, 40),
          el('span', { class: 'cy-sc-name', text: p.name || t('choosing') }),
          el('span', { class: 'cy-sc-marks' }, marks),
          gain ? el('span', { class: 'cy-gain', text: '+' + gain }) : null,
          el('span', { class: 'cy-sc-pts', text: String(p.score) }));
        li.style.setProperty('--c', p.color);
        ol.append(li);
      }
    });
    for (const pid of tv.reacts.keys()) showReact(pid);
    syncLook();
  }

  // A button over a player's row: their lines in the picture of `view`, or
  // all of them again.
  function linesBtn(p, view, sync) {
    return el('button', {
      type: 'button', class: 'cy-lines', id: 'cy-lines-' + p.id, 'data-pid': p.id, 'aria-pressed': 'false', 'aria-label': t('linesOf', { name: p.name }),
      onclick: () => { view.light(view.lit === p.id ? null : p.id); sync(); },
    });
  }

  // Which of the buttons of `box` is pressed: the one whose lines stand out.
  function syncLines(box, view) {
    box.querySelectorAll('.cy-lines').forEach((b) => b.setAttribute('aria-pressed', b.dataset.pid === view.lit ? 'true' : 'false'));
  }

  // What goes with the picture as it is looked at again: the pressed row,
  // the words of the button, and a note over the picture out of its way.
  function syncLook() {
    const { view } = tv;
    syncLines(byId('cy-score'), view);
    const b = byId('cy-replay');
    if (b) b.textContent = t(view.running ? 'againStop' : 'again');
    byId('cy-over').classList.toggle('cy-aside', view.running || view.lit != null);
  }

  // Whose line is being drawn again, in the picture's corner.
  function showWho(tag, p) {
    tag.hidden = !p;
    if (!p) return;
    tag.textContent = '';
    tag.append(dot(p.color), p.name);
  }

  function lookAgain() {
    if (!LOOKED_AT.includes(tv.m.phase)) return;
    if (tv.view.running) tv.view.reset();
    else tv.view.again();
    syncLook();
  }

  function showReact(pid) {
    const row = byId('cy-score').querySelector(`[data-pid="${CSS.escape(pid)}"].cy-sc`);
    if (!row) return;
    const was = row.querySelector('.cy-react');
    if (was) was.remove();
    const r = tv.reacts.get(pid);
    if (r) row.append(el('span', { class: 'cy-react', role: 'img', 'aria-label': t('react' + r.k), text: REACTIONS[r.k] }));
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
  function turnSoon() {
    if (turnQueued || tv.pocket) return;
    turnQueued = true;
    requestAnimationFrame(() => { turnQueued = false; turnNow(); });
  }

  // The ink of a turn and the clock of any step, in the elements there are:
  // drawn anew with the rest of the column, five times a second, they took
  // its buttons from under the finger that pressed them.
  function turnNow() {
    const c = tv.m.cur;
    const box = byId('cy-turn');
    if (!c) return;
    const bar = box.querySelector('.cy-ink');
    if (bar) {
      const pct = c.inkFull > 0 ? Math.max(0, Math.min(100, (c.ink / c.inkFull) * 100)) : 0;
      bar.setAttribute('aria-valuenow', String(Math.round(pct)));
      bar.firstChild.style.width = pct + '%';
    }
    const clock = byId('cy-clock');
    if (clock && c.deadline != null) {
      const s = Math.ceil((tv.paused ? tv.pausedLeft : Math.max(0, c.deadline - Date.now())) / 1000);
      // (standing still by itself for a moment, it shows the second it stopped at)
      const word = tv.paused && (!tv.backPause || tv.standAt > 0);
      const text = word ? t(tv.backPause ? 'waitsBack' : 'paused') : t('timeLeft', { s });
      if (clock.textContent !== text) clock.textContent = text;
      clock.classList.toggle('cy-hurry', s <= 5 && !tv.paused);
      clock.classList.toggle('cy-clock-text', word);
    }
  }

  function inkBar() {
    return el('div', { class: 'cy-ink', role: 'meter', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-label': t('ink') }, el('span', { class: 'cy-ink-fill' }));
  }

  function chips(ids, marked) {
    return el('ul', { class: 'cy-chips' }, ids.map((id) => {
      const p = playerById(id);
      const li = el('li', { class: 'cy-chip' + (marked && marked.includes(id) ? ' cy-chip-done' : '') + (p.online ? '' : ' cy-off') }, dot(p.color), p.name);
      return li;
    }));
  }

  function renderTurn() {
    const box = byId('cy-turn');
    keepingFocus(box, () => {
      box.textContent = '';
      box.style.removeProperty('--c');
      if (tv.m.cur) fillTurn(box, tv.m, tv.m.cur);
    });
    turnNow();
    syncLook();
    fitsIn(box);
  }

  // Whether a box shows all that it holds. A scrollbar takes room from the
  // text beside it, and can be needed only because it is there: looked at
  // without one, and one that was not needed is gone.
  function fitsIn(box) {
    box.style.overflowY = 'hidden';
    const fits = box.scrollHeight <= box.clientHeight + 1;
    box.style.overflowY = '';
    return fits;
  }

  function fillTurn(box, m, c) {
    const link = (id, text, act) => el('button', { type: 'button', class: 'cy-linkbtn', id, text, onclick: act });
    // (while the game stands still the way on is the one over the picture)
    const skip = (text) => (standing() ? null : link('cy-skip', text, meant(tvSkip)));
    const clock = () => (c.deadline == null ? null : el('p', { class: 'cy-clock', id: 'cy-clock', role: 'timer' }));
    const add = (...parts) => box.append(...parts.filter(Boolean));
    if (m.phase === 'reveal') {
      const missing = c.ids.filter((id) => !c.seen[id]);
      box.append(el('h2', { text: t('revealTitle') }), el('p', { text: t('revealText') }), chips(c.ids, Object.keys(c.seen)));
      if (missing.length) add(skip(t('goOn')));
    } else if (m.phase === 'draw') {
      const p = playerById(c.who);
      box.style.setProperty('--c', p.color);
      box.append(el('div', { class: 'cy-now-head' }, face(p, tv.avatars, 64), el('h2', { text: t('drawsNow', { name: p.name }) })),
        el('p', { class: 'cy-sub', text: t('turnOf', { n: c.turn + 1, of: c.turns }) }));
      if (c.line) box.append(el('div', { class: 'cy-inkrow cy-linerow' }, el('span', { text: t('oneLine') })));
      else box.append(el('div', { class: 'cy-inkrow' }, el('span', { text: t('ink') }), inkBar()));
      add(clock());
      const nextId = G.upNext(m);
      if (nextId) box.append(el('p', { class: 'cy-sub', text: t('nextUp', { name: nameOf(nextId) }) }));
      // (for the eye: who comes next is said above)
      const inis = initialsOf(m.players);
      box.append(el('ol', { class: 'cy-order', 'aria-hidden': 'true' }, c.order.map((id) => {
        const q = playerById(id);
        return el('li', { class: id === c.who ? 'cy-order-now' : '', style: `--c:${q.color}`, title: q.name }, initialed(q, inis));
      })));
      add(skip(t('skipTurn')));
    } else if (m.phase === 'vote') {
      if (c.ballot === 2) box.append(el('h2', { text: t('tieTitle') }), el('p', { text: t('tieText', { list: listText(c.among.map(nameOf)) }) }));
      else box.append(el('h2', { text: t('voteTitle') }), el('p', { text: t('voteText') }));
      const voters = c.ids.filter((id) => playerById(id).online || id in c.votes);
      add(clock());
      box.append(el('p', { class: 'cy-sub', text: t('votedCount', { n: Object.keys(c.votes).length, of: voters.length }) }), chips(c.ids, Object.keys(c.votes)));
      if (Object.keys(c.votes).length < c.ids.length) add(skip(t('goOn')));
    } else if (m.phase === 'guess' || m.phase === 'judge') {
      box.append(tallyBox());
      if (m.phase === 'guess') box.append(el('p', { class: 'cy-big', text: t('guessing') }));
      else {
        box.append(el('h2', { text: t('judgeTitle') }),
          el('p', { text: t('judgeText', { name: nameOf(c.cyclist), guess: c.guess, word: c.word }) }),
          el('p', { class: 'cy-sub', text: t('judgeHow') }),
          chips(c.ids.filter((id) => id !== c.cyclist), Object.keys(c.judges)));
      }
      add(clock(), skip(t('goOn')));
    } else if (m.phase === 'result') box.append(tallyBox());
    else if (m.phase === 'final') {
      box.append(...awardsBox(G.awards(m), m.players));
      return;
    }
    // the picture once more, whose lines were whose
    if (LOOKED_AT.includes(m.phase) && c.strokes.length) {
      box.append(el('button', { type: 'button', class: 'cy-btn cy-replay', id: 'cy-replay', text: t('again'), onclick: lookAgain }));
      // (not again where the column is at its fullest)
      if (m.phase !== 'judge') box.append(el('p', { class: 'cy-sub', text: t('linesHint') }));
    }
    const foot = el('div', { class: 'cy-turnfoot' });
    if (canDeal()) foot.append(link('cy-deal', t('deal'), askDeal));
    foot.append(link('cy-takeout', t('takeOut'), openOuts), link('cy-end', t('endGame'), askEnd));
    box.append(foot);
  }

  // What stood out in the match, for its end.
  const AWARD_ICONS = {
    eye: '<path d="M4 16c6-9 18-9 24 0c-6 9-18 9-24 0z"/><circle cx="16" cy="16" r="4.4"/>',
    sly: '<circle cx="8" cy="21" r="5.6"/><circle cx="24" cy="21" r="5.6"/><path d="M8 21l5-9h7l4 9M12.5 12l3.5 9H8M20 12l-1.5-4H15"/>',
    word: '<path d="M4 6h24v15H16l-6 6v-6H4z"/><path d="M10 13.5l3.6 3.4l8-7"/>',
    suspect: '<circle cx="14" cy="13" r="8.2"/><path d="M20 19l8 8M11.6 10.6c.3-3.4 5.4-3 5 .2c-.2 1.6-2.4 1.9-2.4 3.7M14.1 17.4v.1"/>',
    pencil: '<path d="M6 26l2-7L22 5l5 5L13 24zM19 8l5 5M8 19l5 5"/>',
  };

  function awardsBox(list, players) {
    if (!list.length) return [];
    const who = (id) => players.find((p) => p.id === id) || { name: '?', color: '#888' };
    return [el('section', { class: 'cy-awards', 'aria-label': t('awards') },
      el('h2', { text: t('awards') }),
      el('ul', {}, list.map((a) => {
        const icon = document.createElementNS(SVGNS, 'svg');
        icon.setAttribute('viewBox', '0 0 32 32');
        icon.setAttribute('aria-hidden', 'true');
        icon.innerHTML = AWARD_ICONS[a.key];
        return el('li', { class: 'cy-award', style: `--c:${who(a.ids[0]).color}` }, icon,
          el('span', {}, el('b', { text: t('award_' + a.key) }),
            el('span', { class: 'cy-award-who' }, a.ids.map((id) => el('span', {}, dot(who(id).color), who(id).name))),
            el('span', { class: 'cy-award-why', text: t('awardWhy_' + a.key + (a.n === 1 ? '1' : ''), { n: a.n }) })));
      })))];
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
    const inis = initialsOf(tv.m.players);
    for (const id of ids) {
      const p = playerById(id);
      const voters = Object.entries(c.votes).filter(([, v]) => v === id).map(([k]) => playerById(k));
      ul.append(el('li', { class: 'cy-barrow', style: `--c:${p.color}` },
        el('span', { class: 'cy-bar-name', text: p.name }),
        el('span', { class: 'cy-barbox' }, el('span', { class: 'cy-barfill', style: `width:${(tally[id] / most) * 100}%` })),
        el('span', { class: 'cy-bar-n', text: String(tally[id]) }),
        el('span', { class: 'cy-bar-voters', role: 'img', 'aria-label': listText(voters.map((q) => q.name)) }, voters.map((q) => initialed(q, inis)))));
    }
    wrap.append(ul);
    return wrap;
  }

  // A round's result, and the end of the match over the picture.
  function renderOver() {
    const m = tv.m;
    const c = m.cur;
    const over = byId('cy-over');
    // (the end is drawn once: who comes and goes afterwards does not move it)
    const key = m.phase === 'final' ? lang + m.deals : '';
    if (key && over.dataset.key === key) return;
    over.dataset.key = key;
    over.textContent = '';
    over.className = 'cy-over';
    if (m.phase === 'result' && c) placeNote(resultNote(m, c));
    else if (m.phase === 'final') {
      over.classList.add('cy-over-final');
      over.append(finalCard(m));
    }
    syncLook();
  }

  // Why no other round follows, where there should have been one: after the
  // round, and at the match's end. (With the players' own words there are as
  // many rounds as the words last for: that end is no early one.)
  function endsText(why) {
    return why === 'few' ? t('endsFew') : why === 'words' ? t('endsWords') : '';
  }

  function earlyText(why, own) {
    return why === 'few' ? t('earlyFew') : why === 'words' && !own ? t('earlyWords') : '';
  }

  function resultNote(m, c) {
    const who = nameOf(c.cyclist);
    const ends = G.endsBy(m, asker());
    return el('div', { class: 'cy-card cy-result', id: 'cy-result' },
      el('div', { class: 'cy-result-head' }, bikeIcon('cy-result-bike'), el('h2', { text: t(c.caught ? 'caughtTitle' : 'escapedTitle', { name: who }) })),
      el('p', { class: 'cy-result-word', text: t('theWord', { word: c.word }) }),
      c.by && G.player(m, c.by) ? el('p', { class: 'cy-sub cy-result-by', text: t('wordBy', { name: nameOf(c.by) }) }) : null,
      el('p', { text: c.guess ? t(c.right ? (c.exact ? 'guessRight' : 'guessCounted') : 'guessWrong', { name: who, guess: c.guess }) : t('guessNone', { name: who }) }),
      el('ul', { class: 'cy-gains' }, c.ids.filter((id) => c.points[id] > 0).map((id) => {
        const p = playerById(id);
        return el('li', { style: `--c:${p.color}` }, dot(p.color), p.name, el('b', { text: ' +' + c.points[id] }));
      })),
      endsText(ends) ? el('p', { class: 'cy-sub cy-result-ends', text: endsText(ends) }) : null,
      el('button', { type: 'button', class: 'cy-btn cy-go', id: 'cy-next', text: t(ends ? 'toFinal' : 'nextRound'), onclick: meant(tvNext) }));
  }

  // The note with the result stands beside the picture, at the top of the
  // column, where all of the column then still fits, if need be without the
  // points gained (they stand in the list of players too); else it lies
  // over the picture's foot.
  function placeNote(note) {
    const side = byId('cy-turn');
    const over = byId('cy-over');
    side.prepend(note);
    if (!matchMedia('(max-width: 860px)').matches) {
      for (const brief of [false, true]) {
        note.classList.toggle('cy-brief', brief);
        if (fitsIn(side)) return;
      }
    }
    note.classList.remove('cy-brief');
    over.classList.add('cy-over-result');
    over.append(note);
  }

  function finalCard(m) {
    const st = G.standings(m);
    const top = st.filter((e) => e.place === 1);
    const wins = tellWins(st);
    const early = earlyText(m.early, ownWords());
    return el('div', { class: 'cy-card cy-final' },
      el('h2', { text: top.length === 1 ? t('finalTitle', { name: top[0].name }) : t('finalShared', { names: listText(top.map((e) => e.name)) }) }),
      early ? el('p', { class: 'cy-sub cy-final-early', text: early }) : null,
      el('ol', { class: 'cy-standings' }, st.map((e) => el('li', { style: `--c:${e.color}` }, el('span', { class: 'cy-place', text: String(e.place) }), face(playerById(e.id), tv.avatars, 36),
        el('span', { class: 'cy-st-name', text: e.name }), wins && e.wins ? el('span', { class: 'cy-wins', text: winsText(e.wins) }) : null,
        el('span', { class: 'cy-st-pts', text: pointsText(e.score) })))),
      galleryBox(tvPictures(), 390),
      el('div', { class: 'cy-final-btns' },
        el('button', { type: 'button', class: 'cy-btn cy-go', id: 'cy-again', text: t('playAgain'), onclick: meant(tvAgain) }),
        el('button', { type: 'button', class: 'cy-btn', id: 'cy-newplayers', text: t('newPlayers'), onclick: meant(tvToLobby) }),
        el('button', { type: 'button', class: 'cy-btn', id: 'cy-savepics', text: t('savePics'), onclick: () => savePictures(tvPictures(), byId('cy-savepics')) })));
  }

  /* ── The match's pictures ────────────────────────────────────────────── */

  // A round of the match's history as a picture to show: with the names and
  // colours of `players`.
  function asPicture(h, players) {
    const by = new Map(players.map((p) => [p.id, p]));
    const drew = new Set(h.strokes.map((s) => s.id));
    return {
      n: h.n, cat: h.cat, word: h.word, caught: h.caught, strokes: h.strokes,
      cyclist: (by.get(h.cyclist) || { name: '?' }).name,
      colourOf: (id) => (by.get(id) || { color: '#333' }).color,
      artists: h.ids.filter((id) => drew.has(id) && by.has(id)).map((id) => by.get(id)),
    };
  }

  function tvPictures() {
    return tv.m.history.map((h) => asPicture(h, tv.m.players));
  }

  // Small (drawn for `px` of them at the most), each with its word and who
  // was out cycling; larger when pressed.
  function galleryBox(list, px) {
    return el('div', { class: 'cy-gallery' }, list.map((g, k) => {
      const cv = el('canvas', { role: 'img', 'aria-label': t('picOf', { n: g.n, word: g.word }) });
      B.fit(cv, px, px);
      B.paint(cv, g.strokes, g.colourOf);
      return el('figure', {}, el('button', { type: 'button', class: 'cy-picbtn', onclick: () => openPic(list, k) }, cv),
        el('figcaption', {}, el('b', { text: g.word }), el('span', { text: t('picBy', { name: g.cyclist }) })));
    }));
  }

  // One of them, large: whose lines were whose, and drawn once more.
  const pic = { list: [], k: 0, view: null };

  function openPic(list, k) {
    if (!pic.view) {
      pic.view = new B.View(byId('cy-pic-board'), {
        strokes: () => (pic.list[pic.k] ? pic.list[pic.k].strokes : []),
        colourOf: (id) => pic.list[pic.k].colourOf(id),
        onWho: (id) => { showWho(byId('cy-pic-who'), id && pic.list[pic.k].artists.find((p) => p.id === id)); syncPic(); },
      });
    }
    pic.list = list;
    byId('cy-pic').showModal();
    turnPic(k);
  }

  function turnPic(k) {
    const g = pic.list[k];
    if (!g) return;
    pic.k = k;
    byId('cy-pic-title').textContent = t('picOf', { n: g.n, word: g.word });
    byId('cy-pic-board').setAttribute('aria-label', t('picOf', { n: g.n, word: g.word }));
    byId('cy-pic-cap').textContent = [t('categoryIs', { cat: g.cat }), t(g.caught ? 'picCaught' : 'picAway', { name: g.cyclist })].join(' · ');
    const names = byId('cy-pic-names');
    names.textContent = '';
    for (const p of g.artists) names.append(el('span', { class: 'cy-chip', style: `--c:${p.color}` }, linesBtn(p, pic.view, syncPic), dot(p.color), p.name));
    const had = document.activeElement;
    const [prev, next, again] = ['prev', 'next', 'again'].map((x) => byId('cy-pic-' + x));
    prev.disabled = k === 0;
    next.disabled = k === pic.list.length - 1;
    again.disabled = !g.strokes.length;
    // (one that had the keyboard and can no longer be pressed hands it on)
    if (had && had.disabled) (next.disabled ? prev : next).focus();
    sizePic();
    pic.view.reset();
    syncPic();
  }

  function syncPic() {
    syncLines(byId('cy-pic-names'), pic.view);
    byId('cy-pic-again').textContent = t(pic.view.running ? 'againStop' : 'again');
  }

  // As large as the window has room for beside the rest of the dialog.
  function sizePic() {
    const d = byId('cy-pic');
    if (!d.open) return;
    const c = byId('cy-pic-board');
    const body = d.querySelector('.cy-dialog-body');
    B.fit(c, 60, 60);
    const css = getComputedStyle(body);
    const beside = css.display === 'grid';   // in a wide window the rest stands beside it, 15 letters wide at the least
    const pad = parseFloat(css.paddingLeft) * 2;
    const wide = body.clientWidth - pad - (beside ? parseFloat(css.columnGap) + parseFloat(css.fontSize) * 15 : 0);
    const rest = beside ? 0 : body.scrollHeight - 60;
    const high = window.innerHeight * 0.94 - d.querySelector('.cy-dialog-head').offsetHeight - 4 - (beside ? pad : rest);
    const size = Math.floor(Math.max(160, Math.min(wide, high, 900)));
    B.fit(c, size, size);
    pic.view.paint();
  }

  // Pictures in one PNG, with their words and cyclists; at the top the
  // game's bicycle and name, and the day: it may be sent to someone who has
  // not seen the game, and be looked at again long after.
  function sheetOf(list) {
    const cell = 420;
    const capH = 70;
    const headH = 48;
    const cols = Math.min(3, list.length);
    const rows = Math.ceil(list.length / cols);
    const c = document.createElement('canvas');
    c.width = cols * cell + (cols + 1) * 20;
    c.height = headH + rows * (cell + capH) + (rows + 1) * 20;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#f3efe7';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.save();
    ctx.translate(20, 17);
    ctx.strokeStyle = '#b5381a';
    ctx.lineWidth = 2.8;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.stroke(new Path2D('M2 20a8 8 0 1 0 16 0a8 8 0 1 0-16 0M30 20a8 8 0 1 0 16 0a8 8 0 1 0-16 0M10 20l8-12h13l7 12M18 8l6 12h-14M31 8l-2-5h-5M24 20l7-12'));
    ctx.restore();
    ctx.fillStyle = '#161b22';
    ctx.font = '600 26px "IBM Plex Sans", sans-serif';
    ctx.fillText('Ute och cyklar', 82, 43);
    const nameW = ctx.measureText('Ute och cyklar').width;
    ctx.fillStyle = '#5d6773';
    ctx.font = '20px "IBM Plex Sans", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(new Intl.DateTimeFormat(lang === 'sv' ? 'sv-SE' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date()), c.width - 20, 43, c.width - 20 - 82 - nameW - 16);
    ctx.textAlign = 'left';
    list.forEach((g, k) => {
      const x = 20 + (k % cols) * (cell + 20);
      const y = headH + 20 + Math.floor(k / cols) * (cell + capH + 20);
      const one = document.createElement('canvas');
      one.width = one.height = cell;
      B.paint(one, g.strokes, g.colourOf);
      ctx.drawImage(one, x, y);
      ctx.strokeStyle = '#d5cfc3';
      ctx.strokeRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
      ctx.fillStyle = '#161b22';
      ctx.font = '600 26px "IBM Plex Sans", sans-serif';
      ctx.fillText(t('picOf', { n: g.n, word: g.word }), x, y + cell + 32, cell);
      ctx.fillStyle = '#5d6773';
      ctx.font = '20px "IBM Plex Sans", sans-serif';
      ctx.fillText(t('picBy', { name: g.cyclist }), x, y + cell + 60, cell);
    });
    return c;
  }

  // Saved as a file, or handed to the phone's own sheet for sending and
  // keeping pictures where it has one. The button `btn` says so if it fails.
  function savePictures(list, btn) {
    if (!list.length) return;
    const failed = (e) => {
      reportFailure('savePictures', e);
      said(btn, 'saveFailed', list.length === 1 ? 'savePic' : 'savePics');
    };
    try {
      sheetOf(list).toBlob((blob) => {
        if (blob) handOut(blob, list.length === 1 ? `ute-och-cyklar-${list[0].n}.png` : 'ute-och-cyklar.png').catch(failed);
        else failed(new Error('no image was made'));
      }, 'image/png');
    } catch (e) { failed(e); }
  }

  async function handOut(blob, name) {
    if (role !== 'tv' && typeof File === 'function' && navigator.canShare) {
      const files = [new File([blob], name, { type: 'image/png' })];
      if (navigator.canShare({ files })) {
        try {
          await navigator.share({ files });
          return;
        } catch (e) {
          if (e && e.name === 'AbortError') return;   // put away by the player
        }
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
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
      tv.view.paint();
    }
    fitsIn(byId('cy-turn'));
    // (the note with a result: beside the picture, or over it)
    const note = byId('cy-result');
    if (note) {
      byId('cy-over').classList.remove('cy-over-result');
      placeNote(note);
    }
  }

  function paintSoon() {
    if (tv.paintQueued || tv.pocket) return;
    tv.paintQueued = true;
    requestAnimationFrame(() => { tv.paintQueued = false; if (tv.boardSize) tv.view.paint(); });
  }

  /* ── The rejoin panel ────────────────────────────────────────────────── */

  function openRejoin() {
    const panel = byId('cy-rejoin');
    panel.hidden = false;
    showWay();
    if (tv.way === 'room') return;   // the code and its letters: no camera
    byId('cy-cam-slot2').append(byId('cy-cam'));
    newOffer();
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
    byId('cy-start').addEventListener('click', meant(tvStart));
    byId('cy-setbtn').addEventListener('click', () => openSettings());
    byId('cy-setbtn2').addEventListener('click', () => openSettings());
    byId('cy-helpbtn').addEventListener('click', () => openHelp());
    byId('cy-soundbtn').addEventListener('click', () => setSound(!S.on));
    byId('cy-pausebtn').addEventListener('click', () => setPause(!halted()));
    byId('cy-letin').addEventListener('click', () => openRejoin());
    byId('cy-rejoin-close').addEventListener('click', () => closeRejoin());
    byId('cy-stand-code').addEventListener('click', () => openRejoin());
    byId('cy-stand-go').addEventListener('click', meantSince(() => tv.standAt, goOnWithout));
    byId('cy-waybtn').addEventListener('click', () => otherWay());
    byId('cy-herebtn').addEventListener('click', toStart);
    byId('cy-trybtn').addEventListener('click', () => window.open(location.pathname + location.search + '#try', '_blank'));
    byId('cy-copyroom').addEventListener('click', () => copyLink(roomUrl(), byId('cy-roomlink'), (ok) => said(byId('cy-copyroom'), ok ? 'copiedRoom' : 'copyRoomHere', 'copyRoom')));
    wireFullscreen();
    byId('cy-tv').addEventListener('pointerdown', pressed, true);
    addEventListener('click', clicked, true);
    // a browser lets a page be heard, and keeps the screen on, from the first press or key
    for (const type of ['pointerdown', 'keydown']) {
      document.addEventListener(type, () => {
        S.wake();
        if (tv.links.size || underWay()) keepAwake();
      }, true);
    }
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && (tv.links.size || underWay())) keepAwake(); });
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
    document.addEventListener('keydown', screenKey);
  }

  // The keys of the big screen: Enter and the space bar press the button
  // the game waits at (the space bar stops the clock while someone draws),
  // and some letters do what buttons do.
  function screenKey(e) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (document.querySelector('.cy-dialog[open]')) return;
    const at = e.target && e.target.tagName ? e.target : document.body;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName) || at.isContentEditable) return;
    const m = tv.m;
    if (e.key === 'Enter' || e.key === ' ') {
      if (/^(BUTTON|A|SUMMARY)$/.test(at.tagName)) return;
      const go = m.phase === 'lobby' ? byId('cy-start') : m.phase === 'result' ? byId('cy-next') : m.phase === 'final' ? byId('cy-again')
        : m.phase === 'draw' && e.key === ' ' ? byId('cy-pausebtn') : null;
      if (!go || go.disabled || go.hidden) return;
      e.preventDefault();
      if (!e.repeat) go.click();   // (a key held down presses it once)
      return;
    }
    if (e.repeat) return;
    const act = { '?': openHelp, f: toggleFull, m: () => setSound(!S.on), r: lookAgain }[e.key.length === 1 ? e.key.toLowerCase() : ''];
    if (act) { e.preventDefault(); act(); }
  }

  function setSound(on) {
    S.on = on;
    S.wake();
    if (on) S.play('turn');
    byId('cy-soundbtn').setAttribute('aria-pressed', on ? 'true' : 'false');
    saveTv();
  }

  // A button that says for a moment what came of it, in words no longer than
  // its own and as wide as it was: what stands beside it stays where it is,
  // for the press that comes next.
  function said(btn, key, usual) {
    btn.style.minWidth = getComputedStyle(btn).width;
    btn.textContent = t(key);
    clearTimeout(btn.saidTimer);
    btn.saidTimer = setTimeout(() => {
      btn.textContent = t(usual);
      btn.style.minWidth = '';
    }, 2500);
  }

  // The dialogs close at their buttons and at a click beside them; the
  // settings are read when theirs closes. Once, whatever the page is.
  let dialogsWired = false;
  function wireDialogs() {
    if (dialogsWired) return;
    dialogsWired = true;
    document.querySelectorAll('.cy-dialog').forEach((d) => {
      // (a click beside them is pressed there too: a text marked with the
      // mouse, as in a list of words, is often let go of outside the box)
      const beside = (e) => {
        const r = d.getBoundingClientRect();
        return e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
      };
      let from = false;
      d.addEventListener('pointerdown', (e) => { from = beside(e); });
      d.addEventListener('click', (e) => {
        if (e.target.closest('[data-close]')) d.close();
        else if (from && beside(e) && !d.hasAttribute('data-firm')) d.close();
      });
      if (d.hasAttribute('data-firm')) d.addEventListener('cancel', (e) => e.preventDefault());
    });
    // (one that must be answered is not put away by Escape: a browser may
    // close it all the same, and it is then asked again)
    byId('cy-back').addEventListener('close', () => { if (tv.kept && !byId('cy-back').open) byId('cy-back').showModal(); });
    byId('cy-settings').addEventListener('close', () => {
      if (!tv.m) return;
      readSettings();
      renderTv();
    });
    byId('cy-ask-yes').addEventListener('click', () => {
      byId('cy-ask').close();
      if (asked) asked();
    });
    byId('cy-back-go').addEventListener('click', () => takeUp(true));
    byId('cy-back-new').addEventListener('click', () => takeUp(false));
    // the pictures of the match
    byId('cy-pic').addEventListener('close', () => pic.view.halt());
    byId('cy-pic-again').addEventListener('click', () => {
      if (pic.view.running) pic.view.reset();
      else pic.view.again();
      syncPic();
    });
    byId('cy-pic-prev').addEventListener('click', () => turnPic(pic.k - 1));
    byId('cy-pic-next').addEventListener('click', () => turnPic(pic.k + 1));
    byId('cy-pic-save').addEventListener('click', () => savePictures([pic.list[pic.k]], byId('cy-pic-save')));
    // (wherever the keyboard is: in Safari a button that is pressed does not get it)
    document.addEventListener('keydown', (e) => {
      if (!byId('cy-pic').open) return;
      if (e.key === 'ArrowLeft') turnPic(pic.k - 1);
      else if (e.key === 'ArrowRight') turnPic(pic.k + 1);
    });
    window.addEventListener('resize', sizePic);
  }

  // A question of the page's own, with a button for yes and one for no. The
  // browser's own box for a question (confirm) stops the page until it is
  // answered, and Safari in full screen never showed it: the screen went
  // blank and stayed so.
  let asked = null;
  function ask(question, yes, act, no) {
    const d = byId('cy-ask');
    if (d.open) return;
    asked = act;
    byId('cy-ask-title').textContent = question;
    byId('cy-ask-yes').textContent = yes;
    byId('cy-ask-no').textContent = no || t('askNo');
    d.showModal();
    byId('cy-ask-no').focus();
  }

  function askEnd() {
    ask(t('endConfirm'), t('endGame'), () => tvEnd());
  }

  function askDeal() {
    if (tv.m.cur && tv.m.cur.strokes.length) ask(t('dealConfirm'), t('deal'), () => tvDeal());
    else tvDeal();
  }

  const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);

  function toggleFull() {
    if (byId('cy-fsbtn').hidden) return;
    if (isFull()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else {
      const r = document.documentElement;
      const p = (r.requestFullscreen || r.webkitRequestFullscreen).call(r);
      if (p && p.catch) p.catch(() => {});
    }
  }

  function wireFullscreen() {
    const btn = byId('cy-fsbtn');
    btn.hidden = !(document.fullscreenEnabled || document.webkitFullscreenEnabled);
    const sync = () => {
      const f = isFull();
      btn.classList.toggle('cy-fs-on', f);
      const s = t(f ? 'leaveFullscreen' : 'fullscreen');
      btn.setAttribute('aria-label', s);
      btn.title = s;
      // a dialog opened before going full screen would lie under the page
      document.querySelectorAll('.cy-dialog[open]').forEach((d) => { d.close(); d.showModal(); });
    };
    btn.addEventListener('click', toggleFull);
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

  // The quick choices, and what each stands for.
  const QUICK = {
    short: { rounds: 3, turns: 1, timer: 30 },
    usual: { rounds: G.DEFAULTS.rounds, turns: G.DEFAULTS.turns, timer: G.DEFAULTS.timer },
    long: { rounds: 8, turns: 2, timer: 60 },
  };

  // The settings as they stand in the dialog.
  function chosen() {
    const d = byId('cy-settings');
    const s = tv.settings;
    const val = (name) => (d.querySelector(`input[name="${name}"]:checked`) || {}).value;
    const num = (name) => (val('cy-' + name) == null ? s[name] : Number(val('cy-' + name)));
    const custom = ownText(byId('cy-set-own').value);
    const on = [...d.querySelectorAll('#cy-set-cats input:checked')].map((i) => i.value);
    // (all of them are null, and so are none where there is nothing else to draw)
    const all = on.length === W.CATS.length || (!on.length && !W.ownList(custom).length);
    return {
      rounds: num('rounds'), turns: num('turns'), timer: num('timer'), think: num('think'), ink: val('cy-ink') || s.ink,
      source: val('cy-source') === 'players' ? 'players' : 'game', easy: byId('cy-set-easy').checked, cats: all ? null : on, custom,
    };
  }

  // What the dialog says of what is chosen in it, as it is chosen.
  function saySettings() {
    const d = byId('cy-settings');
    const s = chosen();
    const say = (id, ...parts) => {
      const text = parts.filter(Boolean).join(' ');
      if (byId(id).textContent !== text) byId(id).textContent = text;
    };
    const quick = Object.keys(QUICK).find((k) => Object.entries(QUICK[k]).every(([name, n]) => s[name] === n));
    d.querySelectorAll('input[name="cy-quick"]').forEach((i) => { i.checked = i.value === quick; });
    say('cy-set-about', t('aboutWith', aboutLong(s)));
    // a note under what needs one: there while that is chosen
    const under = (box, on, key) => {
      const p = box.querySelector('p');
      if (on && !p) box.append(el('p', { class: 'cy-setnote', text: t(key) }));
      else if (!on && p) p.remove();
    };
    // one line a turn is another way to draw, not an amount of ink
    under(byId('cy-set-ink'), s.ink === 'line', 'lineNote');
    // with the players' own words the game's categories and list are not asked for
    const own = s.source === 'players';
    under(byId('cy-set-source'), own, 'sourceNote');
    for (const id of ['cy-set-easybox', 'cy-set-cats', 'cy-set-count', 'cy-set-ownbox', 'cy-set-ownnote']) byId(id).hidden = own;
    const none = !d.querySelector('#cy-set-cats input:checked');
    const mine = W.ownCount(s.custom);
    const cut = mine.over > 0 || s.custom.length < byId('cy-set-own').value.length;
    const n = W.CATS.filter((c) => !s.cats || s.cats.includes(c.id)).reduce((a, c) => a + c.words.filter((w) => !(s.easy && w[2])).length, 0);
    const all = n + mine.list.length;
    say('cy-set-count', !none ? t('setCount', { n }) : s.cats ? '' : t('setNoCats'), all < s.rounds ? t('setFew', { r: roundsText({ least: all, most: all }) }) : '');
    say('cy-set-ownnote', mine.list.length === 1 ? t('ownCount1') : mine.list.length ? t('ownCount', { n: mine.list.length }) : '',
      mine.cut ? t('ownCut', { n: W.OWN_LONG }) : '', cut ? t('ownOver', { n: mine.list.length }) : '');
  }

  function openSettings() {
    const s = tv.settings;
    const locked = tv.m.phase !== 'lobby';
    const seconds = (...list) => list.map((n) => [n, t('timeLeft', { s: n })]).concat([[0, t('timerOff')]]);
    segment(byId('cy-set-quick'), 'cy-quick', Object.keys(QUICK).map((k) => [k, t('quick_' + k)]), '');
    segment(byId('cy-set-rounds'), 'cy-rounds', [3, 4, 5, 6, 8, 10].map((n) => [n, String(n)]), s.rounds);
    segment(byId('cy-set-turns'), 'cy-turns', [1, 2, 3].map((n) => [n, String(n)]), s.turns);
    segment(byId('cy-set-timer'), 'cy-timer', seconds(20, 30, 45, 60, 90), s.timer);
    segment(byId('cy-set-think'), 'cy-think', seconds(30, 60, 90, 120), s.think);
    segment(byId('cy-set-ink'), 'cy-ink', ['little', 'some', 'lots', 'line'].map((k) => [k, t('inkOpt_' + k)]), s.ink);
    segment(byId('cy-set-lang'), 'cy-lang', [['sv', 'Svenska'], ['en', 'English']], lang);
    segment(byId('cy-set-source'), 'cy-source', [['game', t('sourceGame')], ['players', t('sourcePlayers')]], s.source);
    byId('cy-set-easy').checked = s.easy;
    const cats = byId('cy-set-cats');
    cats.querySelectorAll('label, p').forEach((l) => l.remove());
    const tick = (on) => {
      cats.querySelectorAll('input').forEach((i) => { i.checked = on; });
      saySettings();
    };
    if (!locked) {
      cats.append(el('p', { class: 'cy-catall' },
        el('button', { type: 'button', class: 'cy-linkbtn', id: 'cy-cats-all', text: t('catsAll'), onclick: () => tick(true) }),
        el('button', { type: 'button', class: 'cy-linkbtn', id: 'cy-cats-none', text: t('catsNone'), onclick: () => tick(false) })));
    }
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
    body.oninput = (e) => {
      // a quick choice sets the three that it stands for
      const q = e.target.name === 'cy-quick' && QUICK[e.target.value];
      if (q) for (const [name, n] of Object.entries(q)) body.querySelector(`input[name="cy-${name}"][value="${n}"]`).checked = true;
      saySettings();
    };
    // (the notes are written anew in the language of now)
    for (const id of ['cy-set-ink', 'cy-set-source']) byId(id).querySelectorAll('p').forEach((p) => p.remove());
    saySettings();
    byId('cy-settings').showModal();
  }

  function readSettings() {
    const newLang = (byId('cy-settings').querySelector('input[name="cy-lang"]:checked') || {}).value;
    if (tv.m.phase === 'lobby') {
      Object.assign(tv.settings, chosen());
      // the waiting room goes by them at once: the phones ask for words, or not
      tv.m.settings = Object.assign({}, tv.settings, { lang });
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
    const list = el('ul', { class: 'cy-help-list' });
    body.append(el('nav', { 'aria-label': t('helpList') }, list));
    for (const [head, plain, byRoom] of HELP[lang]) {
      const html = (room && byRoom ? byRoom : plain).replace(/\{addr\}/g, addr);
      const h = el('h3', { text: head, tabindex: '-1' });
      const sec = el('section', {}, h);
      list.append(el('li', {}, el('button', {
        type: 'button', class: 'cy-linkbtn', text: head,
        onclick: () => { h.scrollIntoView({ block: 'start' }); h.focus({ preventScroll: true }); },
      })));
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
    picked: '',         // the colour last chosen, until the game has answered
    left: false,        // this player has left the game (leaveGame)
    ink: 0,
    turnKey: '',
    myStrokes: [],
    peeked: false,
    chosen: null,
    profileDone: false,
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
    thumbKey: null,     // the picture beside the votes: of which cards it is,
    thumbBig: false,    // whether it is large,
    lookStep: '',       // and in which step of the round it is looked at
    view: null,         // the picture on the phone once it is drawn (CY_BOARD.View)
    changing: false,    // a vote given is being changed
    gallery: [],        // the match's pictures, when it is over,
    asked: false,       // whether they have been asked for,
    galleryAll: false,  // and whether all of them have come
    reactAt: 0,
    bubbleTimer: null,
    doorSoon: false,    // a game taken up again whose phones scan their way back: the code is shown
    screenAt: 0,        // since when the screen shown has been there
    standAt: 0,         // since when it says that the game stands still (0: it does not)
    head: '',           // the shown screen's heading, where it has to be said
    headDue: false,     // a screen has come under an open dialog
    said: '',           // what was last said to one who does not see the screen
  };

  // "Let a player in": this phone shows a code of its own from the game,
  // and reads the new phone's answer with its camera.
  const door = { open: false, phase: '', mine: false, url: '', num: 0, room: '', reader: null, cam: 'off', note: '', kind: '', last: '', lastAt: 0, timer: null };

  function phoneMe() {
    const s = loadStore(PHONE_STORE);
    if (!s.pid) s.pid = randomId();
    s.name = typeof s.name === 'string' ? s.name.slice(0, 16) : '';
    // (one kept by an earlier version of the page may be longer than the way to the game can take)
    s.avatar = Array.isArray(s.avatar) && s.avatar.length ? slim(G.cleanStrokes(s.avatar, G.FACE_LINES, Infinity)) : null;
    s.words = s.words && typeof s.words.room === 'string' && Array.isArray(s.words.list) ? s.words : null;
    saveStore(PHONE_STORE, s);
    return s;
  }

  // A drawn face as it is kept and sent: none of its lines left out, nor the
  // end of one, as the game would if it had more points than it takes.
  function slim(lines) {
    return B.thin(lines, G.FACE_POINTS);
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
    if (tv.practice) return;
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
    if (!N.canPair()) {
      const say = byId('cy-ph-badtext');
      say.setAttribute('data-t', 'badDirect');
      say.textContent = t('badDirect');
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
      codeNote(noCode(text));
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
    stopped({ full: 'refused_full', 'no room': 'goneEnded', removed: 'goneReplaced' }[why] || 'lostTextRoom');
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
    // (this player has left, and the game has not heard it yet: it is all there is to say)
    if (ph.left) {
      link.send({ t: 'bye', pid: ph.me.pid });
      hangUp(link);
      return;
    }
    const again = !!ph.link;
    ph.link = link;
    link.onmessage = (msg) => fromTv(msg);
    link.onclose = () => {
      if (!link.relay) {
        // where the way back is: a game with no big screen has its codes on the phones
        stopped((ph.v ? ph.v.pocket : ph.guest && ph.guest.door) ? 'lostTextDoor' : 'lostText');
        return;
      }
      if (ph.pad) ph.pad.cancel();
      closeDoor();
      renderAway();
    };
    ph.asked = false;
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

  // Another text for good in a part of the page (one that has data-t).
  function put(id, key) {
    byId(id).setAttribute('data-t', key);
    byId(id).textContent = t(key);
  }

  // It is over for this phone, or it was not let in. What the text says ->
  // its heading, and the words of the button that goes in again by the
  // room's code. (Without one the way in is a code to scan; and from every
  // one of them there is a way to the start page.)
  const STOPPED = {
    lostText: ['lostTitle'], lostTextDoor: ['lostTitle'], lostTextRoom: ['lostTitle', 'tryAgain'],
    goneEnded: ['goneTitle', 'tryAgain'], goneReplaced: ['replacedTitle', 'playHere'],
    refused_full: ['fullTitle', 'tryAgain'], refused_removed: ['removedTitle', 'joinAgain'], leftText: ['leftTitle', 'joinAgain'],
  };

  function stopped(key) {
    if (ph.lost) return;
    ph.lost = true;
    if (ph.pad) ph.pad.cancel();
    closeDoor();
    for (const id of ['cy-hostsheet', 'cy-ask']) if (byId(id).open) byId(id).close();
    const [head, again] = STOPPED[key];
    put('cy-ph-losth', head);
    put('cy-ph-losttext', key);
    if (again) put('cy-ph-retry', again);
    byId('cy-ph-retry').hidden = !again || !ph.code;
    byId('cy-ph-tostart').classList.toggle('cy-go', byId('cy-ph-retry').hidden);
    show('lost');
    renderStrip();
    releaseWake();
  }

  // This phone's player leaves, when they have said so: the others are told,
  // and do not wait for them. A phone out of contact tells them when it has
  // found its way back (linked), for which its end of the relay goes on
  // trying as long as it does for one who plays.
  function leaveGame() {
    const { link } = ph;
    if (!link || ph.lost) return;
    ph.left = true;
    link.send({ t: 'bye' });
    stopped('leftText');
    hangUp(link);
  }

  // The game closes the link of one who has left, once it has heard it. If
  // not, the contact may be gone without showing it yet: it is asked after,
  // and where there is one all the same, this side closes the link.
  function hangUp(link) {
    setTimeout(() => {
      if (link.closed) return;
      if (ph.relay) ph.relay.nudge();
      else link.close('left');
      setTimeout(() => { if (ph.relay && !link.closed) ph.relay.close(); }, 4000);
    }, 1500);
  }

  // The game that this phone runs, ended where there is no round to end: in
  // the waiting room, or after the last one. It is asked first if that
  // takes something from someone.
  function askClose() {
    const others = tv.held.size > 0 || [...tv.links.values()].some((l) => !l.local);
    const question = tv.m.phase === 'final' ? t('closeConfirm') : others ? t('endConfirm') : '';
    if (question) ask(question, t('endGame'), closeGame, t('cancel'));
    else closeGame();
  }

  // The others are told that it is over, its room is closed, and nothing of
  // it is kept.
  function closeGame() {
    const links = [...tv.links.values()];
    tv.links.clear();
    for (const l of links) if (!l.local && !l.relay) l.send({ t: 'no', why: 'over' });
    G.toLobby(tv.m);
    dropGame();
    if (tv.relay) tv.relay.close();   // (which tells those who came by its code)
    outOfGame();
  }

  // Out again before a name is given: no one has seen this player yet, and
  // so nothing is asked.
  function backOut() {
    if (role === 'pocket') { askClose(); return; }
    if (ph.link) ph.link.send({ t: 'bye' });
    outOfGame();
  }

  function outOfGame() {
    ph.lost = true;
    show('');
    setTimeout(toStart, LAST_WORD_MS);
  }

  // The page opened anew where one chooses what it is to be: a game to join
  // by its code, one to run on this phone, or a big screen.
  function toStart() {
    openAs('#start');
  }

  // The same page opened anew, for what the address then says.
  function openAs(hash) {
    try { history.replaceState(null, '', location.pathname + location.search + hash); } catch (e) { location.hash = hash; }
    location.reload();
  }

  function show(name) {
    const from = ph.screen;
    ph.screen = name;
    document.querySelectorAll('.cy-ph-screen').forEach((s) => { s.hidden = s.dataset.screen !== name; });
    byId('cy-ph-top').hidden = ['', 'connect', 'bad', 'lost', 'start', 'pass'].includes(name);
    root.dataset.screen = name;
    if (name === 'board') sizePhoneBoard();
    if (ph.relay) renderAway();
    if (name !== from) { ph.head = ''; ph.screenAt = Date.now(); }
    if (from && name && name !== from) setTimeout(toHeading);   // (what it says is there by then)
  }

  // A new screen's heading gets the keyboard, and a screen reader with it,
  // where the last screen took what had it away. At a button in the top line
  // the keyboard stays, and the heading is said; under a dialog it waits
  // until that is closed.
  function toHeading() {
    const now = shownScreen();
    const h = now && now.querySelector('.cy-ph-title, .cy-ph-h, .cy-ph-turn');
    if (!h) return;
    ph.headDue = !!document.querySelector('dialog[open]');
    if (ph.headDue) return;
    const at = document.activeElement;
    if (at && at !== document.body && at.getClientRects().length) {
      if (!now.contains(at)) { ph.head = h.textContent; tellPhone(); }
      return;
    }
    h.tabIndex = -1;
    h.focus({ preventScroll: true });
  }

  // What changes on a screen that stays, and the heading of one that came
  // while the keyboard was elsewhere: said to one who does not see them.
  function tellPhone() {
    const v = ph.v || {};
    const text = v.paused && !v.stand ? t('paused') : ph.screen === 'vote' && v.ballot === 2 ? byId('cy-ph-votelead').textContent : ph.head;
    if (text === ph.said) return;
    ph.said = text;
    byId('cy-ph-say').textContent = text;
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
        stopped(msg.why === 'removed' ? 'refused_removed' : msg.why === 'over' ? 'goneEnded' : 'refused_full');
        break;
      case 'v':
        ph.v = msg.v;
        ph.vAt = performance.now();
        // (the colour chosen is someone's: this player's, or that of one who was faster)
        if (msg.v.players.some((p) => p.color === ph.picked)) ph.picked = '';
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
      case 'gal':
        ph.gallery[msg.k] = { n: msg.n, cat: String(msg.cat), word: String(msg.word), cyclist: msg.cyclist, caught: !!msg.caught, ids: Array.isArray(msg.ids) ? msg.ids : [], strokes: [] };
        addLines(ph.gallery[msg.k].strokes, msg.s);
        break;
      case 'gal+':
        if (ph.gallery[msg.k]) addLines(ph.gallery[msg.k].strokes, msg.s);
        break;
      case 'gals':
        // (all of them are here)
        ph.gallery.length = Math.min(ph.gallery.length, msg.of);
        ph.galleryAll = true;
        if (ph.screen === 'final') renderFinal();
        break;
      case 'react':
        showBubble(msg.id, msg.k);
        break;
      case 'pic':
        ph.pic = [];
        addLines(ph.pic, msg.s);
        paintPhone();
        break;
      case 'pic+':
        addLines(ph.pic, msg.s);
        paintPhone();
        break;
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

  // Lines in a message, added to a picture; more of a line too long for one
  // message goes on where the last one ended.
  function addLines(list, lines) {
    for (const s of Array.isArray(lines) ? lines : []) {
      const pts = Array.isArray(s.pts) ? s.pts : [];
      const last = list[list.length - 1];
      if (s.more && last && last.id === s.id) for (const n of pts) last.pts.push(n);
      else list.push({ id: s.id, pts, turn: s.turn });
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
    const me = myPlayer();
    byId('cy-ph-back').hidden = !!me && !!me.name;   // (changed later, it leads back to the waiting room)
    ph.face = Array.isArray(ph.me.avatar) ? ph.me.avatar.map((s) => s.slice()) : [];
    renderColours();
    sizeFace();
  }

  function myPlayer() {
    return ph.v ? ph.v.players.find((p) => p.id === ph.me.pid) : null;
  }

  // What the colours are called, for one who does not see them.
  const COLOUR_WORDS = {
    '#e5484d': 'colRed', '#0b7fd4': 'colBlue', '#2f9e44': 'colGreen', '#f08c00': 'colOrange', '#8e4ec6': 'colPurple',
    '#d6409f': 'colPink', '#0c9a8a': 'colTurquoise', '#8d5b2a': 'colBrown', '#5c6bc0': 'colLavender', '#3b4048': 'colBlack',
  };

  function renderColours() {
    const box = byId('cy-ph-colours');
    const key = lang + ' ' + ph.colours.join();
    if (box.dataset.key !== key) {
      box.dataset.key = key;
      box.querySelectorAll('button').forEach((b) => b.remove());
      for (const c of ph.colours) {
        box.append(el('button', {
          type: 'button', class: 'cy-swatch', role: 'radio', 'aria-label': t(COLOUR_WORDS[c]), 'data-c': c, style: `--c:${c}`,
          onclick: () => {
            ph.me.color = c;
            ph.picked = c;
            if (ph.link) ph.link.send({ t: 'me', color: c });
            renderColours();
            paintFace();
          },
        }));
      }
    }
    // (the buttons stay as the others choose theirs: one may be pressed just then)
    const v = ph.v;
    const current = myColour();
    const taken = v ? v.players.filter((p) => p.id !== ph.me.pid).map((p) => p.color) : [];
    for (const b of box.querySelectorAll('button')) {
      b.disabled = taken.includes(b.dataset.c);
      b.setAttribute('aria-checked', b.dataset.c === current ? 'true' : 'false');
    }
  }

  function sizeFace() {
    const c = byId('cy-ph-face');
    const w = Math.min(220, Math.round(window.innerWidth * 0.5));
    B.fit(c, w, w);
    paintFace();
  }

  // The colour this player has in the game, or has just chosen: the game's
  // answer is a moment behind the finger, longer on a slow network.
  function myColour() {
    const p = myPlayer();
    return ph.picked || (p && p.color) || ph.me.color || '#333';
  }

  function paintFace() {
    const c = myColour();
    if (c !== '#333') root.style.setProperty('--cy-me', c);
    B.paint(byId('cy-ph-face'), ph.face, null, { colour: c, width: 30 });
  }

  function readyUp() {
    const name = typedName();
    if (!name) {
      byId('cy-ph-nameinput').focus();
      byId('cy-ph-waitnote').textContent = '';
      byId('cy-ph-nameinput').setAttribute('aria-invalid', 'true');
      byId('cy-ph-nameinput').placeholder = t('needName');
      return;
    }
    byId('cy-ph-nameinput').removeAttribute('aria-invalid');
    sayWho(name);
    renderPhone();
  }

  // What this player has said of themselves, kept here and sent to the game.
  // (Without a name they keep the one that the game knows them by.)
  function sayWho(name) {
    if (name) ph.me.name = name;
    ph.me.avatar = ph.face.length ? slim(ph.face) : null;
    ph.me.color = myColour();
    savePhone();
    ph.profileDone = true;
    if (ph.link) ph.link.send({ t: 'me', name: name || undefined, color: ph.me.color, avatar: ph.me.avatar, ready: true });
    keepAwake();
  }

  function typedName() {
    return byId('cy-ph-nameinput').value.replace(/\s+/g, ' ').trim().slice(0, 16);
  }

  // My points in the top line: in full where the line has room for that,
  // else in few letters (the buttons of a phone that runs the game, and the
  // one for letting someone back in, take room from them).
  // While a vote, a guess or a judging has its time, that instead.
  function fitInfo() {
    const el = byId('cy-ph-info');
    const v = ph.v;
    const me = v && myPlayer();
    const timed = !!me && v.phase !== 'draw' && v.left != null;
    el.classList.toggle('cy-ph-count', timed);
    if (timed) { tickClock(); return; }
    el.classList.remove('cy-hurry');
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
    showStep(stepOf(v));
    const me = myPlayer();
    // the game has begun, and they in it, while they were choosing a name:
    // what they have written and drawn so far is theirs
    if (!ph.profileDone && ph.screen === 'profile' && v.phase !== 'lobby' && me && !me.late) sayWho(typedName());
    // the top line: who I am and my points
    if (me) {
      byId('cy-ph-dot').style.setProperty('--c', me.color);
      root.style.setProperty('--cy-me', me.color);
      byId('cy-ph-name').textContent = me.name || ph.me.name || '';
    }
    const inRound = v.role != null;
    byId('cy-ph-peek').hidden = !inRound || !['draw', 'vote'].includes(v.phase);
    // a code shown to let someone in is put away when the game moves on,
    // or comes to this player's turn
    if (door.open && (door.phase !== v.phase || door.room !== (v.room || '') || (myTurn(v) && !door.mine))) closeDoor();
    else if (door.open) renderDoor();
    // someone is away: any phone can let them back in
    const going = v.phase !== 'lobby' && v.phase !== 'final';
    byId('cy-ph-doorbtn').hidden = !(going && isOut(v));
    if (ph.doorSoon && going) { ph.doorSoon = false; openDoor(); }
    byId('cy-ph-hostbtn').hidden = !ph.profileDone;
    renderHost();
    renderStrip();
    fitInfo();
    if (v.phase !== 'final') {
      ph.gallery = [];
      ph.asked = false;
      if (byId('cy-pic').open) byId('cy-pic').close();
    }
    // one who has not said who they are: in the waiting room, and in a game
    // that they came to late, until they are dealt in
    if (!ph.profileDone && (v.phase === 'lobby' || (me && me.late))) {
      if (ph.screen !== 'profile') toProfile();
      else renderColours();
      return;
    }
    if (role === 'try') {
      if (v.phase === 'lobby') return;   // (its players are coming in)
      renderCoach();
    }
    if (v.phase === 'lobby') {
      ph.profileDone = true;
      renderWait();
    } else if (v.phase === 'draw' || (!inRound && (v.phase === 'reveal' || v.phase === 'vote'))) renderBoard();
    else if (v.phase === 'reveal') renderReveal();
    else if (v.phase === 'vote') renderVote();
    else if (v.phase === 'guess') renderGuess();
    else if (v.phase === 'judge') renderJudge();
    else if (v.phase === 'result') renderResult();
    else if (v.phase === 'final') renderFinal();
    placeReacts();
    tellPhone();
  }

  // The game stands still: for whom, over the top of what the phone shows,
  // and for one who leads the game the button that goes on without them.
  function renderStrip() {
    const v = ph.v;
    const s = v && !ph.lost ? v.stand : null;
    byId('cy-ph-stand').hidden = !s;
    if (!s) { ph.standAt = 0; return; }
    if (!ph.standAt) ph.standAt = Date.now();
    const names = (v.waits || []).map((id) => (v.players.find((p) => p.id === id) || {}).name || '?');
    const text = [standHead(names, s.server) + '.', t(s.server ? 'standServer' : s.scan ? 'standScan' : 'standRoom')].join(' ');
    if (byId('cy-ph-standtext').textContent !== text) byId('cy-ph-standtext').textContent = text;
    byId('cy-ph-standgo').hidden = !s.go;
  }

  // In practice: what this step of the round is about, above what the phone
  // shows in it.
  function renderCoach() {
    const v = ph.v;
    const step = v.phase === 'draw' ? (myTurn(v) ? 'mine' : 'watch') : v.phase === 'vote' && v.ballot === 2 ? 'tie' : v.phase;
    const text = t('try_' + step + (step === 'tie' || step === 'final' ? '' : v.round));
    const p = byId('cy-ph-coach');
    if (p.textContent !== text) p.textContent = text;
    p.hidden = false;
  }

  function shownScreen() {
    return document.querySelector(`.cy-ph-screen[data-screen="${ph.screen}"]`);
  }

  function myTurn(v) {
    return v.phase === 'draw' && v.who === ph.me.pid;
  }

  // Whether a phone is out: away, or on its way back.
  function isOut(v) {
    return !!v.waits || v.players.some((p) => !p.online && !p.out);
  }

  // What this player shows the others: a row of faces to press, on every
  // phone that has nothing else to do just now. (While the cyclist guesses
  // on all of them, the cyclist's too: a row missing there would tell who
  // it is.)
  function placeReacts() {
    const v = ph.v;
    const row = byId('cy-ph-reacts');
    const on = {
      draw: v.who !== ph.me.pid, vote: v.role == null || (!!v.myVote && !ph.changing), guess: true,
      judge: v.role !== 'artist' || v.myJudge != null, result: true, final: true,
    }[v.phase];
    row.hidden = !on;
    const at = ph.screen === 'board' ? byId('cy-ph-watch') : shownScreen();
    if (on && row.parentNode !== at) at.append(row);
    sizeThumb();
  }

  // With no big screen, what another player shows is seen here for a moment.
  function showBubble(pid, k) {
    const p = ph.v && ph.v.players.find((q) => q.id === pid);
    if (!p || !REACTIONS[k]) return;
    const b = byId('cy-ph-bubble');
    b.textContent = '';
    b.append(REACTIONS[k] + ' ', el('b', { text: p.name }));
    b.style.setProperty('--c', p.color);
    b.hidden = false;
    clearTimeout(ph.bubbleTimer);
    ph.bubbleTimer = setTimeout(() => { b.hidden = true; }, REACT_MS);
  }

  function ownWordsOn(v) {
    return !!v.settings && v.settings.source === 'players';
  }

  function renderWait() {
    const v = ph.v;
    const me = myPlayer();
    show('wait');
    const own = ownWordsOn(v);
    const on = v.players.filter((p) => p.online && !(v.waits || []).includes(p.id));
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
        p.wins ? el('span', { class: 'cy-wins', text: winsText(p.wins) }) : null,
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
    // the phone that runs the game has its settings here too, and its end
    const host = role === 'pocket';
    byId('cy-ph-setline').hidden = !host;
    byId('cy-ph-close').hidden = !host;
    if (host) {
      byId('cy-ph-setsum').textContent = settingsLine();
      byId('cy-ph-setabout').textContent = aboutText();
    }
  }

  // The player's own words that wait: the categories only, as the phone
  // lies in the open. A word is seen while it is written, then no more.
  function renderWords() {
    const v = ph.v;
    const mine = (v && v.mine) || [];
    const ul = byId('cy-ph-wordlist');
    redraw(ul, mine.map((w) => [w.k, w.cat]), () => {
      for (const w of mine) {
        const label = t('wordTake', { cat: w.cat });
        ul.append(el('li', {}, el('span', { class: 'cy-ph-wcat', text: w.cat }), el('span', { class: 'cy-ph-wdots', 'aria-hidden': 'true', text: '•••' }),
          el('button', { type: 'button', class: 'cy-iconbtn cy-pl-x', 'data-k': String(w.k), 'aria-label': label, title: label }, '✕')));
      }
    });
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
    const key = v.deal;
    if (ph.screen !== 'reveal' || ph.revealKey !== key) {
      ph.revealKey = key;
      ph.peeked = false;
      byId('cy-ph-seen').disabled = true;
      byId('cy-ph-revnote').textContent = '';
    }
    show('reveal');
    byId('cy-ph-revh').textContent = roundOf(v);
    const faceEl = byId('cy-ph-cardface');
    faceEl.textContent = '';
    faceEl.append(cardFace());
    const seen = v.seen.includes(ph.me.pid);
    byId('cy-ph-seen').hidden = seen;
    if (seen) byId('cy-ph-revnote').textContent = t('seenWait');
  }

  function renderBoard() {
    const v = ph.v;
    const mine = myTurn(v);
    const key = v.deal + ':' + v.turn;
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
      line.append(dot(who.color), mine ? t(ph.ink <= 0 ? 'outOfInk' : oneLine() ? 'yourLine' : 'yourTurn') : t('theirTurn', { name: who.name }) + ' · ' + t('turnOf', { n: v.turn + 1, of: v.turns }));
    } else line.append(t(v.phase === 'vote' ? 'voteTitle' : 'watchReveal'));
    // under the board, for those who look on: whether they are next, or in at all
    byId('cy-ph-watch').hidden = mine;
    byId('cy-ph-watchnote').textContent = v.role == null ? t('lateNote') : v.next === ph.me.pid ? t('youNext') : '';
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
    // (while the game stands still nothing is drawn: neither button would do anything)
    byId('cy-ph-undo').disabled = stands(v) || !ph.myStrokes.length;
    byId('cy-ph-done').disabled = stands(v);
  }

  // Whether the clock stands still, by someone's wish or by itself.
  function stands(v) {
    return !!(v.paused || v.held || v.still);
  }

  // The time that is left: of my turn beside the ink, of a vote, a guess or a
  // judging in the top line. As it runs out, what is chosen or written and
  // not yet sent is sent.
  function tickClock() {
    clearTimeout(ph.clockTimer);
    const v = ph.v;
    byId('cy-ph-time').textContent = '';
    if (!v || ph.lost || v.left == null) return;
    const box = byId(v.phase === 'draw' ? 'cy-ph-time' : 'cy-ph-info');
    const stopped = stands(v);
    box.classList.toggle('cy-hurry', !stopped && v.left <= 5000);
    // (standing still by itself, it shows the second it stopped at until the screens say for whom they wait)
    if (v.stand || v.paused) { box.textContent = t(v.stand ? 'waitsShort' : 'paused'); return; }
    const left = Math.max(0, v.left - (stopped ? 0 : performance.now() - ph.vAt));
    const s = Math.ceil(left / 1000);
    box.textContent = t('timeLeft', { s });
    if (stopped) return;
    box.classList.toggle('cy-hurry', s <= 5);
    if (left <= LAST_CALL_MS) lastCall();
    if (left > 0) ph.clockTimer = setTimeout(tickClock, 250);
  }

  function lastCall() {
    const v = ph.v;
    if (v.phase === 'vote' && ph.screen === 'vote' && ph.chosen && (!v.myVote || ph.changing)) giveVote();
    else if (v.phase === 'guess' && v.role === 'cyclist' && byId('cy-ph-guessinput').value.trim()) giveGuess();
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
    B.paint(c, ph.pic, colourHere);
    if (!byId('cy-ph-thumbbox').hidden) ph.view.paint();
  }

  function colourHere(id) {
    const p = ph.v.players.find((q) => q.id === id);
    return p ? p.color : '#333';
  }

  // The picture on the phone while its player votes, guesses and sees how
  // it went: after the element `after`, larger at a tap, with a button that
  // draws it once more.
  function placeThumb(after) {
    const box = byId('cy-ph-thumbbox');
    const a = byId(after);
    if (ph.thumbKey !== ph.v.deal) {
      ph.thumbKey = ph.v.deal;
      ph.thumbBig = false;
      ph.view.reset();
    }
    // (whose lines stood out in the last step: a vote chosen and not given)
    const step = stepOf(ph.v);
    if (ph.lookStep !== step) {
      ph.lookStep = step;
      if (ph.view.lit != null) ph.view.light(null);
    }
    box.hidden = !ph.pic.length;
    if (a.nextElementSibling !== box) a.after(box);
    syncThumb();
  }

  function syncThumb() {
    const b = byId('cy-ph-replay');
    const label = t(ph.view.running ? 'againStop' : 'again');
    b.classList.toggle('cy-on', ph.view.running);
    b.setAttribute('aria-label', label);
    b.title = label;
    syncLines(byId('cy-ph-resboard'), ph.view);
  }

  // As large as the screen has room for beside what else is on it, within
  // limits; with a tap, as wide as the phone. Where there is a big screen
  // too it gives way to the votes: all of those are in sight at once. On a
  // phone on its side it stands beside the rest, as high as the screen.
  function sizeThumb() {
    const box = byId('cy-ph-thumbbox');
    if (!ph.v || !ph.pic.length || box.parentElement !== shownScreen()) return;
    box.hidden = false;
    const c = byId('cy-ph-thumbc');
    const scr = box.parentElement;
    const css = getComputedStyle(scr);
    const beside = getComputedStyle(box).position === 'absolute';
    const widest = beside ? scr.clientWidth * 0.42 : scr.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
    let size = Math.min(widest, 460, scr.clientHeight * (beside ? 0.9 : 0.78));
    if (!ph.thumbBig && !beside) {
      const others = [...scr.children].filter((e) => e !== box && getComputedStyle(e).display !== 'none');
      const rest = others.reduce((a, e) => a + e.getBoundingClientRect().height + parseFloat(css.rowGap), parseFloat(css.paddingTop) + parseFloat(css.paddingBottom));
      const room = scr.clientHeight - rest;
      if (room < THUMB_LEAST && ph.screen === 'vote' && !ph.v.pocket) { box.hidden = true; return; }
      size = Math.min(size, Math.max(THUMB_LEAST, room));
    }
    size = Math.floor(size);
    scr.style.setProperty('--thumb', size + 'px');
    byId('cy-ph-thumb').setAttribute('aria-pressed', ph.thumbBig ? 'true' : 'false');
    if (Math.round(c.getBoundingClientRect().width) === size) return;
    B.fit(c, size, size);
    ph.view.paint();
  }

  function canDraw() {
    const v = ph.v;
    if (!v || ph.lost || !myTurn(v) || stands(v)) return false;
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
    const by = (id) => v.players.find((p) => p.id === id);
    byId('cy-ph-votelead').textContent = second ? t('tieLead', { list: listText((v.among || []).map((id) => (by(id) || { name: '?' }).name)) }) : t('voteLead');
    placeThumb('cy-ph-votelead');
    const key = v.deal + ':' + v.ballot;
    if (ph.voteKey !== key) { ph.voteKey = key; ph.chosen = null; ph.changing = false; }
    const box = byId('cy-ph-votes');
    const note = byId('cy-ph-votenote');
    if (v.myVote && !ph.changing) {
      redraw(box, null, () => {});
      // (until everyone has voted, a vote can be changed: the button stays as the count goes up beside it)
      redraw(note, 'voted', () => note.append(el('span'), ' ',
        el('button', { type: 'button', class: 'cy-linkbtn', id: 'cy-ph-revote', text: t('changeVote'), onclick: () => { ph.changing = true; ph.chosen = ph.v.myVote; ph.view.light(ph.chosen); renderPhone(); } })));
      const voters = (v.ids || []).filter((id) => (by(id) || {}).online || (v.voted || []).includes(id)).length;
      note.firstChild.textContent = t('youVoted', { name: (by(v.myVote) || { name: '?' }).name }) + ' ' + t('votedSoFar', { n: (v.voted || []).length, of: voters });
      return;
    }
    redraw(note, null, () => {});
    const list = (v.canVote || []).map(by).filter(Boolean);
    redraw(box, [key, ph.chosen, list.map((p) => [p.id, p.name, p.color, (ph.avatars[p.id] || []).length])], () => {
      for (const p of list) {
        const on = ph.chosen === p.id;
        // choosing someone shows what they have drawn
        box.append(el('button', {
          type: 'button', class: 'cy-votebtn' + (on ? ' cy-chosen' : ''), id: 'cy-vote-' + p.id, 'aria-pressed': on ? 'true' : 'false', style: `--c:${p.color}`,
          onclick: () => { ph.chosen = p.id; ph.view.light(p.id); renderPhone(); },
        }, face(p, ph.avatars, 40), el('span', { text: p.name })));
      }
      const p = ph.chosen && by(ph.chosen);
      box.append(el('button', {
        type: 'button', class: 'cy-btn cy-go cy-voteok', id: 'cy-ph-voteok', text: p ? t('voteFor', { name: p.name }) : t('voteNone'), disabled: !p, onclick: giveVote,
      }));
    });
  }

  function giveVote() {
    if (!ph.link || !ph.link.send({ t: 'vote', id: ph.chosen })) return;
    ph.v.myVote = ph.chosen;   // (the game's next view says so too)
    ph.changing = false;
    ph.view.light(null);
    renderPhone();
  }

  // What is written in the field, or with nothing there the field itself.
  function giveGuess() {
    const field = byId('cy-ph-guessinput');
    const text = field.value.trim();
    if (!text) { field.focus(); return; }
    if (ph.link) ph.link.send({ t: 'guess', text });
    field.blur();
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
      const key = 'g' + v.deal;
      if (ph.guessedKey !== key) {
        ph.guessedKey = key;
        byId('cy-ph-guessinput').value = '';
      }
    } else {
      byId('cy-ph-guessh').textContent = t('guessing');
      byId('cy-ph-guesslead').textContent = votesFell(v);
    }
    byId('cy-ph-guessnote').textContent = mine ? votesFell(v) : '';
    // (under the field of the one who writes: a phone's keyboard covers the lower half)
    placeThumb(mine ? 'cy-ph-guessnote' : 'cy-ph-guesslead');
  }

  function votesFell(v) {
    const p = v.accused && v.players.find((q) => q.id === v.accused);
    return p ? t('votesFell', { name: p.name }) : t('noOneOut');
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
    placeThumb('cy-ph-judgelead');
  }

  function renderResult() {
    const v = ph.v;
    show('result');
    const me = ph.me.pid;
    const cyclist = v.players.find((p) => p.id === v.cyclist);
    const isMe = v.cyclist === me;
    byId('cy-ph-resh').textContent = isMe ? t(v.caught ? 'youCaught' : 'youGotAway') : t(v.caught ? 'theyCaught' : 'theyGotAway', { name: cyclist ? cyclist.name : '?' });
    // (one who came during the round has no points of it)
    const pts = v.points ? v.points[me] : null;
    byId('cy-ph-respoints').textContent = pts == null ? '' : t(!pts ? 'plusNone' : pts === 1 ? 'plusPoint1' : 'plusPoints', { n: pts });
    const lines = [t('theWord', { word: v.word })];
    // a word of the players' own: whose it was is told now
    const writer = v.by ? v.players.find((p) => p.id === v.by) : null;
    if (v.by === me) lines.push(t('wordByYou'));
    else if (writer) lines.push(t('wordBy', { name: writer.name }));
    if (v.guess) lines.push(t(v.right ? (v.exact ? 'guessRight' : 'guessCounted') : 'guessWrong', { name: cyclist ? cyclist.name : '?', guess: v.guess }));
    if (pts == null && v.more) lines.push(t('lateNote'));
    lines.push(endsText(v.ends));
    byId('cy-ph-restext').textContent = lines.filter(Boolean).join(' ');
    // everyone's points, and whose lines are whose in the picture
    const board = byId('cy-ph-resboard');
    keepingFocus(board, () => {
      board.textContent = '';
      for (const p of v.players.slice().sort((a, b) => b.score - a.score)) {
        const gain = v.points ? v.points[p.id] : 0;
        board.append(el('li', { style: `--c:${p.color}`, class: p.online ? '' : 'cy-off' },
          ph.pic.some((s) => s.id === p.id) ? linesBtn(p, ph.view, syncThumb) : null, dot(p.color), el('span', { text: p.name || t('choosing') }),
          p.id === v.cyclist ? bikeIcon('cy-mark-bike') : null, gain ? el('em', { text: '+' + gain }) : null, el('b', { text: String(p.score) })));
      }
    });
    placeThumb('cy-ph-restext');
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
    byId('cy-ph-early').textContent = earlyText(v.early, ownWordsOn(v));
    const ol = byId('cy-ph-standings');
    ol.textContent = '';
    const wins = tellWins(st);
    for (const e of st) ol.append(el('li', { style: `--c:${e.color}` }, dot(e.color), el('span', { text: e.name }), wins && e.wins ? el('i', { class: 'cy-wins', text: winsText(e.wins) }) : null, el('b', { text: String(e.score) })));
    byId('cy-ph-again').hidden = !v.vip;
    byId('cy-ph-newplayers').hidden = !v.vip && role !== 'pocket';
    const awards = byId('cy-ph-awards');
    awards.textContent = '';
    awards.append(...awardsBox(v.awards || [], v.players));
    // the match's pictures, asked for once
    if (!ph.asked && ph.link) {
      ph.asked = true;
      ph.gallery = [];
      ph.galleryAll = false;
      ph.link.send({ t: 'pics' });
    }
    const all = ph.galleryAll && ph.gallery.length > 0;
    const strip = byId('cy-ph-gallery');
    const key = all ? lang + v.deal : '';
    if (strip.dataset.key !== key) {
      strip.dataset.key = key;
      strip.textContent = '';
      if (all) strip.append(galleryBox(phPictures(), 255));
    }
    byId('cy-ph-savepics').hidden = !all;
  }

  function phPictures() {
    return ph.gallery.map((h) => asPicture(h, ph.v.players));
  }

  /* ── Letting a player in from this phone ─────────────────────────────── */

  const DOOR_WHY = { 'too old': 'doorOld', taken: 'doorTaken', 'another room': 'doorOther', 'no contact': 'doorNoContact', refused: 'doorNoContact' };

  function openDoor() {
    if (door.open || !ph.link || !ph.link.open || ph.lost || !ph.v) return;
    door.open = true;
    door.phase = ph.v.phase;
    door.mine = myTurn(ph.v);
    door.note = '';
    door.kind = '';
    door.last = '';
    // a game with a room: its code, which needs no answer read (a code of
    // the other kind is not shown meanwhile)
    const room = ph.v.room || '';
    if (room || door.room) door.url = '';
    door.room = room;
    byId('cy-door-title').textContent = t(ph.v.phase !== 'lobby' && isOut(ph.v) ? 'doorBack' : 'doorOpen');
    byId('cy-door-linktext').hidden = true;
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
    if (s === 'on' && !await scanner() && door.open) doorNote(t('doorCamNone'), 'bad');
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
    byId('cy-door-who').textContent = !v ? '' : (v.phase === 'lobby' ? '' : t('letinNew') + ' ')
      + t('doorWho', { list: listText(v.players.filter((p) => p.online).map((p) => p.name || '…')) });
    // by the room's code: the letters to type beside it, and no camera
    const room = !!door.room;
    byId('cy-door-body').dataset.way = room ? 'room' : 'direct';
    byId('cy-door-camstep').hidden = room;
    byId('cy-door-codestep').hidden = !room;
    if (room) {
      orGoTo(byId('cy-door-codetext'), 'doorRoom');
      byId('cy-door-code').textContent = door.room;
      byId('cy-door-send').hidden = !navigator.share;
      return;
    }
    const cam = door.cam;
    byId('cy-door-camview').hidden = cam !== 'on' && cam !== 'starting';
    byId('cy-door-camon').hidden = cam === 'on' || cam === 'starting';
    const n = byId('cy-door-note');
    n.textContent = door.note || (!door.url ? t('doorWait') : cam === 'on' ? t('doorReady') : cam === 'starting' ? t('camStarting') : t('camWhy'));
    n.dataset.kind = door.note ? door.kind : '';
  }

  /* ── The game's sheet, on a phone ────────────────────────────────────── */

  // Behind the button at the top of every phone: the way in for another
  // player, the rules, and the way out. On the phone that runs a game with no
  // big screen, and on the first player's where there is one, also what the
  // big screen's buttons do.
  function openHost() {
    byId('cy-hostsheet').showModal();
    renderHost();
  }

  // Asked of the game: `at` is the step of the round that the player saw.
  function askHost(what) {
    if (ph.link) ph.link.send({ t: 'host', do: what, at: stepOf(ph.v) });
  }

  function renderHost() {
    const d = byId('cy-hostsheet');
    const v = ph.v;
    if (!d.open || !v) return;
    const pocket = role === 'pocket';
    const lead = !!v.lead;
    const playing = v.phase !== 'lobby' && v.phase !== 'final';
    // (whose turn it is too: the sheet lies over the line that says so)
    const who = v.phase === 'draw' && !myTurn(v) && v.players.find((p) => p.id === v.who);
    const status = v.phase === 'final' ? '' : v.phase === 'lobby' ? t('hostLobby') : roundOf(v) + (who ? ' · ' + t('theirTurn', { name: who.name }) : '');
    const room = v.phase !== 'final' && (isOut(v) || v.players.length < G.MAX_PLAYERS);
    const clock = v.left != null && !v.still;
    // the others, for the one who leads to take one out
    const others = lead && v.phase !== 'final' ? v.players.filter((p) => p.id !== ph.me.pid && p.online) : [];
    const body = byId('cy-host-body');
    // (anew at each step too: a skip pressed as the turn goes by is not for the next one)
    redraw(body, [stepOf(v), status, lead, clock, v.paused, v.still, !!v.stand, v.mayDeal, room, isOut(v), others.map((p) => [p.id, p.name, p.color])], () => {
      const btn = (id, text, fn, ends) => {
        const go = () => { d.close(); fn(); };
        body.append(el('button', { type: 'button', class: 'cy-btn', id, text, onclick: ends ? meant(go) : go }));
      };
      if (status) body.append(el('p', { class: 'cy-host-status', id: 'cy-host-status', text: status }));
      if (role === 'try') {
        btn('cy-host-help', t('help'), openHelp);
        btn('cy-host-end', t('tryEnd'), endPractice);
        return;
      }
      if (lead && v.stand) btn('cy-host-away', t('goOn'), () => askHost('away'), true);
      else if (lead && playing && v.phase !== 'result' && !v.still) btn('cy-host-skip', t(v.phase === 'draw' ? 'skipTurn' : 'goOn'), () => askHost('skip'), true);
      if (lead && playing && clock) btn('cy-host-pause', t(v.paused ? 'resume' : 'pause'), () => askHost(v.paused ? 'play' : 'pause'));
      if (v.mayDeal) {
        btn('cy-host-deal', t('deal'), () => {
          if (ph.pic.length) ask(t('dealConfirm'), t('deal'), () => askHost('deal'));
          else askHost('deal');
        });
      }
      if (room) btn('cy-host-door', t(isOut(v) ? 'doorBack' : 'doorOpen'), openDoor);
      if (lead && v.phase === 'final') btn('cy-host-new', t('newPlayers'), () => askHost('lobby'));
      if (pocket) btn('cy-host-settings', t('settings'), openSettings);
      btn('cy-host-help', t('help'), openHelp);
      if (lead && playing) btn('cy-host-end', t('endGame'), () => ask(t('endConfirm'), t('endGame'), () => askHost('end')));
      else if (pocket) btn('cy-host-end', t('endGame'), askClose);
      if (!pocket) btn('cy-host-leave', t('leave'), () => ask(t(playing ? 'leaveConfirm' : 'leaveConfirm0'), t('leave'), leaveGame, t('stay')));
      if (others.length) {
        body.append(el('h3', { class: 'cy-host-h', text: t('others') }), outList(others, (p) => {
          const go = () => { if (ph.link) ph.link.send({ t: 'host', do: 'out', id: p.id }); };
          if (!playing) { go(); return; }
          d.close();
          askOut(p, go);
        }));
      }
      if (lead) body.append(el('p', { class: 'cy-host-keep', text: t(pocket ? 'hostKeep' : 'hostFirst') }));
    });
  }

  function roundOf(v) {
    return (ownWordsOn(v) ? t('roundN', { n: v.round }) : t('round', { n: v.round, of: v.rounds })) + ' · ' + t('categoryIs', { cat: v.cat });
  }

  /* ── Holding the card ────────────────────────────────────────────────── */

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

  let phoneWired = false;
  function wirePhone() {
    if (phoneWired) return;
    phoneWired = true;
    document.addEventListener('close', () => { if (ph.headDue) setTimeout(toHeading); }, true);   // (a dialog's)
    // the phone's code as a link, for a big screen with no camera
    byId('cy-ph-copy').addEventListener('click', () => copyLink(ph.answerLink, byId('cy-ph-linktext'), (ok) => {
      ph.copied = true;
      connNote(t(ok ? 'copied' : 'copyHere'));
    }));
    byId('cy-ph-send').addEventListener('click', sendLink);
    // (by a room's code the way back is the same address: the page opened anew)
    byId('cy-ph-retry').addEventListener('click', () => location.reload());
    // letting others in
    byId('cy-ph-door').addEventListener('click', openDoor);
    byId('cy-ph-doorbtn').addEventListener('click', openDoor);
    byId('cy-door').addEventListener('close', closeDoor);
    byId('cy-door-camon').addEventListener('click', doorCam);
    // the way in as a link, for a player who is somewhere else
    byId('cy-door-copy').addEventListener('click', () => copyLink(door.url, byId('cy-door-linktext'), (ok) => said(byId('cy-door-copy'), ok ? 'copiedRoom' : 'copyRoomHere', 'copyRoom')));
    byId('cy-door-send').addEventListener('click', () => {
      const p = navigator.share({ title: t('title'), text: t('inviteText'), url: door.url });
      if (p && p.catch) p.catch(() => {});
    });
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
    // the picture beside the votes, bigger at a tap, and drawn once more
    ph.view = new B.View(byId('cy-ph-thumbc'), {
      strokes: () => ph.pic,
      colourOf: colourHere,
      onWho: (id) => { showWho(byId('cy-ph-who'), id && ph.v.players.find((p) => p.id === id)); syncThumb(); },
    });
    byId('cy-ph-thumb').addEventListener('click', () => { ph.thumbBig = !ph.thumbBig; sizeThumb(); });
    byId('cy-ph-replay').addEventListener('click', () => {
      if (ph.view.running) ph.view.reset();
      else ph.view.again();
      syncThumb();
    });
    // what a player shows the others
    REACTIONS.forEach((face, k) => byId('cy-ph-reacts').append(el('button', {
      type: 'button', class: 'cy-ph-reactbtn', 'data-t-label': 'react' + k, 'aria-label': t('react' + k),
      onclick: () => {
        const now = Date.now();
        if (!ph.link || now - ph.reactAt < REACT_GAP_MS) return;
        ph.reactAt = now;
        ph.link.send({ t: 'react', k });
      },
    }, face)));
    new ResizeObserver(() => sizeThumb()).observe(byId('cy-ph-body'));
    // the phone that runs the game
    byId('cy-ph-hostbtn').addEventListener('click', openHost);
    byId('cy-ph-standgo').addEventListener('click', meantSince(() => ph.standAt, () => askHost('away')));
    byId('cy-ph-setbtn').addEventListener('click', () => openSettings());
    // (not by the second of two quick presses on I'm ready)
    byId('cy-ph-close').addEventListener('click', meantSince(() => ph.screenAt, askClose));
    byId('cy-ph-back').addEventListener('click', backOut);
    byId('cy-ph-savepics').addEventListener('click', () => savePictures(phPictures(), byId('cy-ph-savepics')));
    byId('cy-ph-newplayers').addEventListener('click', meant(() => askHost('lobby')));
    byId('cy-ph-ready').addEventListener('click', readyUp);
    byId('cy-ph-nameinput').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); readyUp(); } });
    byId('cy-ph-faceclear').addEventListener('click', () => { ph.face = []; byId('cy-ph-facenote').hidden = true; paintFace(); });
    byId('cy-ph-edit').addEventListener('click', () => { ph.profileDone = false; toProfile(); });
    byId('cy-ph-start').addEventListener('click', meant(() => { if (ph.link) ph.link.send({ t: 'start' }); keepAwake(); }));
    byId('cy-ph-next').addEventListener('click', meant(() => { if (ph.link) ph.link.send({ t: 'next' }); }));
    byId('cy-ph-again').addEventListener('click', meant(() => { if (ph.link) ph.link.send({ t: 'again' }); }));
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
      ph.ink = G.inkLeft(ph.v.inkFull, ph.myStrokes);
      if (ph.link) ph.link.send({ t: 'undo' });
      renderInk();
      paintPhone();
    });
    byId('cy-ph-done').addEventListener('click', meant(() => {
      if (!canDraw()) return;
      if (ph.pad) ph.pad.cancel();
      if (ph.link) ph.link.send({ t: 'done' });
    }));
    byId('cy-ph-guessform').addEventListener('submit', (e) => { e.preventDefault(); giveGuess(); });
    byId('cy-ph-noidea').addEventListener('click', meant(() => { if (ph.link) ph.link.send({ t: 'guess', text: '' }); }));
    byId('cy-ph-yes').addEventListener('click', meant(() => { if (ph.link) ph.link.send({ t: 'judge', yes: true }); }));
    byId('cy-ph-no').addEventListener('click', meant(() => { if (ph.link) ph.link.send({ t: 'judge', yes: false }); }));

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
      canDraw: () => {
        const room = ph.face.length < G.FACE_LINES;
        byId('cy-ph-facenote').hidden = room;
        return room;
      },
      onBegin: (x, y, pts) => { ph.face.push(pts); paintFace(); },
      onDraw: () => paintFace(),
      onEnd: () => { ph.face = slim(ph.face); paintFace(); },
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
  function startPocket(kept) {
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
    show('');
    begin(kept);
  }

  // Practice: two rounds, with three made-up players. The page runs them as
  // a phone runs a game, by the same rules; but there is no room and no
  // relay, no other tab is asked, and nothing is kept.
  function startPractice() {
    root.classList.add('cy-phone', 'cy-trying');
    byId('cy-tv').hidden = true;
    byId('cy-ph').hidden = false;
    tv.pocket = true;
    tv.practice = true;
    tv.settings = Object.assign({}, G.DEFAULTS, P.SETTINGS);
    tv.words = P.pick(lang);
    tv.m = G.createMatch({ seed: P.seed(G, newSeed()), settings: tv.settings });
    tv.host = new N.Host({});
    ph.me = phoneMe();
    ph.me.name = ph.me.name || t('tryYou');
    ph.profileDone = true;
    wireDialogs();
    wirePhone();
    put('cy-ph-again', 'tryAgain2');
    put('cy-ph-newplayers', 'tryDone');
    show('');
    const [near, far] = N.pair();
    wireLink(far);
    linked(near);
  }

  // The made-up players come in one after another, in the order that the
  // match's seed was chosen for, and with the last of them it starts.
  function fillPractice() {
    const n = tv.m.players.length;
    if (n > P.WHO.length) tvStart();
    else if (tv.made < n) {
      const [near, far] = N.pair();
      wireLink(far);
      new P.Bot(tv.made++, near, { lang, pace: () => test.pace });
    }
  }

  // Back to where it was opened from: the big screen's page, whose tab is
  // then in front again, or the page as it opens plainly.
  function endPractice() {
    if (window.opener) window.close();
    if (!window.closed) openAs('');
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
    byId('cy-ph-joinnote').hidden = !!N.relayAddress();
    codeNote('');
    if (choiceWired) return;
    choiceWired = true;
    const mark = (hash) => { try { history.replaceState(null, '', hash); } catch (e) { /* the address stays */ } };
    const pocket = (kept) => { mark('#p'); startPocket(kept); };
    const screen = (kept) => {
      mark('#tv');
      role = 'tv';
      root.classList.remove('cy-phone');
      startTv(kept);
    };
    // a game kept here is the first thing to choose; whoever then starts
    // another is not asked about it again
    let offered;
    byId('cy-ph-pocket').addEventListener('click', () => pocket(offered && null), { once: true });
    byId('cy-ph-astv').addEventListener('click', () => screen(offered && null), { once: true });
    byId('cy-ph-goon').addEventListener('click', () => (offered.pocket ? pocket : screen)(offered), { once: true });
    const kept = readKept();
    const offer = (yes) => {
      if (role !== 'choose') return;
      offered = yes ? kept : undefined;
      byId('cy-ph-kept').hidden = !yes;
      byId('cy-ph-pocket').classList.toggle('cy-go', !yes);
    };
    if (kept) {
      byId('cy-ph-kepttext').textContent = [whenText(kept.at), kept.m.phase === 'final' ? t('backOver') : roundText(kept.m), listText(G.standings(kept.m).map((p) => p.name))].join(' · ');
      runsElsewhere(kept.id, () => offer(false)).then((yes) => offer(!yes));
    }
    byId('cy-ph-help0').addEventListener('click', () => openHelp());
    byId('cy-ph-try').addEventListener('click', () => { location.hash = '#try'; });
    byId('cy-ph-codeform').addEventListener('submit', (e) => {
      e.preventDefault();
      const field = byId('cy-ph-code');
      const code = N.roomTyped(field.value);
      if (!code) {
        codeNote(noCode(field.value));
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

  // What to say of a text that is no room's code. Four letters with one in
  // them that no code has (a vowel, a Y) are a code misread.
  function noCode(text) {
    const code = String(text).toUpperCase().replace(/[^A-Z]/g, '');
    return code.length === 4 ? t('codeNone', { code }) : t('codeBad');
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

  // Something went wrong in the game's own scripts that no one foresaw. The
  // page may go on as if nothing had happened, or not: it says so, once, and
  // what is lost by opening it anew (nothing). (What a browser's extensions
  // do in the page is not the game's.)
  const ours = (where) => /\/cyklar\/js\/cyklar/.test(String(where || ''));
  let oopsed = false;

  function oops() {
    if (oopsed) return;
    oopsed = true;
    const kept = (role === 'tv' || role === 'pocket') && !!tv.m && underWay() && tv.written;
    window.cyklarOops(t(kept ? 'oopsKept' : role === 'phone' ? 'oopsPhone' : 'oops'), true);
  }

  function watchFaults() {
    window.addEventListener('error', (e) => { if (ours(e.filename)) oops(); });
    window.addEventListener('unhandledrejection', (e) => { if (e.reason && ours(e.reason.stack)) oops(); });
  }

  // What the page is, by what follows the # of its address.
  function roleAt(h, small) {
    if (/^#[jr]=/.test(h)) return 'phone';
    if (/^#a=/.test(h)) return 'pass';
    return { '#p': 'pocket', '#tv': 'tv', '#try': 'try', '#start': 'choose' }[h] || (small ? 'choose' : 'tv');
  }

  function init() {
    watchFaults();
    applyWords();
    const small = root.classList.contains('cy-phone');   // (as the page's head found, for an address that does not say)
    role = roleAt(location.hash, small);
    root.classList.toggle('cy-phone', role !== 'tv');
    document.querySelectorAll('[data-tostart]').forEach((b) => b.addEventListener('click', toStart));
    if (role === 'phone') startPhone();
    else if (role === 'pass') startPass();
    else if (role === 'pocket') startPocket();
    else if (role === 'choose') startChoice();
    else if (role === 'try') startPractice();
    else startTv();
    // another code scanned into the same tab changes only what follows the
    // # of the address, and so do the ways to practice and back: the page is
    // opened anew for it, unless it runs a game
    window.addEventListener('hashchange', () => {
      const h = location.hash;
      if (role !== 'tv' && role !== 'pocket' && (/^#[jar]=/.test(h) || roleAt(h, small) !== role)) location.reload();
    });
  }

  /* ── For the tests ───────────────────────────────────────────────────── */

  function inspect() {
    if (role === 'tv') return inspectGame();
    const out = {
      role,
      screen: ph.screen,
      since: performance.now() - shown.at,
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
      view: ph.view ? { running: ph.view.running, lit: ph.view.lit } : null,
      gallery: ph.galleryAll ? ph.gallery.length : 0,
      lang,
    };
    if (role === 'pocket' || role === 'try') out.tv = inspectGame();
    return out;
  }

  // The game, where this page runs one: the big screen, or a phone.
  function inspectGame() {
    const m = tv.m;
    return {
      role,
      phase: m.phase,
      round: m.round,
      since: performance.now() - shown.at,
      joinUrl: tv.joinUrl,
      way: tv.way,
      room: tv.room,
      relay: tv.relay ? tv.relay.state : '',
      held: [...tv.held.keys()],
      stand: tv.standAt > 0,
      offer: tv.host.current ? tv.host.current.packed : '',
      offers: tv.host.offers.size,
      cam: tv.camState,
      camNote: tv.camNote,
      links: [...tv.links.keys()],
      players: m.players.map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score, online: p.online, ready: p.ready, late: p.late })),
      cur: m.cur ? {
        deal: m.cur.deal, cat: m.cur.cat, word: m.cur.word, cyclist: m.cur.cyclist, order: m.cur.order, turn: m.cur.turn, turns: m.cur.turns,
        who: m.cur.who, ink: m.cur.ink, strokes: m.cur.strokes.length, votes: Object.assign({}, m.cur.votes), ballot: m.cur.ballot,
        accused: m.cur.accused, caught: m.cur.caught, guess: m.cur.guess, right: m.cur.right, points: m.cur.points,
      } : null,
      gallery: m.history.length,
      paused: tv.paused,
      kept: tv.kept ? tv.kept.id : '',
      game: tv.gameId,
      written: tv.written,
      awaited: [...tv.awaited],
      reacts: [...tv.reacts].map(([id, r]) => [id, r.k]),
      view: tv.view ? { running: tv.view.running, lit: tv.view.lit } : null,
      source: m.settings.source,
      words: m.players.map((p) => G.wordsOf(m, p.id).length),
      lang,
    };
  }

  const test = {
    base: null,
    seed: null,
    noDetector: false,
    holds: STEP_HOLDS_MS,   // (longer for a test that presses at once,
    press: PRESS_MS,        // or keeps a button pressed while something happens)
    stand: STAND_MS,
    pace: 1,             // how long the pauses of practice's made-up players are
    read: (text) => readCode(text),
    paste: (text) => pasteCode(text),
    tv: () => tv,
    ph: () => ph,
    words: () => WORDS,
    fault: () => setTimeout(() => { throw new Error('a fault made by a test'); }),
    missed: [],          // texts asked for that do not exist
  };

  return { init, inspect, test, t };
})();
