/* ==========================================================================
   PREMIÄR - THE PAGE (premiar.js)

   One page in three roles, told apart by its address:

     premiar.html           the big screen: it runs the game, plays the
                            trailers and shows the line of the player on turn
     premiar.html#j=...     a phone joining: a player's remote control
     premiar.html#r=XXXX    the same, by a room's code
     premiar.html#a=...     a phone's half of the handshake opened as a link
                            in the game's browser, handed to the game's tab

   The big screen holds the match (premiar-game.js) and draws the films
   (premiar-deck.js). A player is a phone, or someone at the big screen with
   its mouse and keyboard. The phones talk to the big screen directly over
   the Wi-Fi (cyklar-net.js: WebRTC data channels opened by a handshake each
   side shows as a QR code, cyklar-qr.js; no server). The big screen tells
   each phone what to show (a view), a phone tells what its player does.
   Where the site has a relay (cyklar-net.js, "Through a relay") the game
   opens a room there under four letters, and a phone comes in by them in
   one step, scanned or typed; what they say then goes through the relay,
   and a phone or a game that loses its connection finds its way back by
   itself, the game holding the phone's place meanwhile. The two scans over
   the Wi-Fi are then the other way in, chosen under the code, and what
   the game falls back on when the relay cannot be reached.
   A trailer is a file at the Internet Archive or Wikimedia Commons, played
   from there by a video element; nothing of it is kept here.
   ========================================================================== */

const PM = (() => {
  'use strict';

  const G = PM_GAME;
  const N = CY_NET;
  const D = PM_DECK;
  const MU = PM_MUSIC;

  const STORE = 'premiar.v1';
  const CANONICAL = 'https://kvotab.se/premiar.html';
  const ROTATE_MS = 60000;       // the big screen's code is renewed this often
  const DOOR_FRESH_MS = 90000;   // a phone that lets others in shows the same code this long
  const DOOR_ASK_MS = 20000;
  const HOLD_MS = 8000;          // a phone that came by the room's code and lost its connection: its place is held this long
  const ROOM_WAIT_MS = 5000;     // the relay has this long to open the room before the phones are let in over the Wi-Fi
  const RECENT_MAX = 700;        // films remembered as shown, so that the next games show others
  const GAME_FILMS = 400;        // films drawn for a game
  const HOLD_BACK = 8;           // seconds at a trailer's end kept until the answer: the date is often there
  const SLOW_MS = 12000;         // a trailer not started by then can be swapped at no cost
  const FAILS_MAX = 6;           // trailers in a row that do not play before the game stops trying
  const YT_API = 'https://www.youtube.com/iframe_api';    // YouTube's player: asked for when a music video is first shown
  const YT_HOST = 'https://www.youtube-nocookie.com';     // its address that sets no cookie before a video plays
  const BLOCK_MS = 4000;         // a music video neither started nor refused by then: a Play button is shown

  const byId = (id) => document.getElementById(id);
  const root = document.documentElement;
  let role = 'tv';
  let lang = root.lang === 'sv' ? 'sv' : 'en';

  /* ── The words ───────────────────────────────────────────────────────── */

  const WORDS = {
    en: {
      title: 'Premiär',
      whatFilms: 'Film trailers', whatMusic: 'Music videos', setWhat: 'What is shown',
      ytTerms: 'YouTube’s Terms of Service', ytAnd: 'and', ytPrivacy: 'Google’s Privacy Policy', ytApply: 'apply to the player.',
      help: 'How to play', settings: 'Settings', close: 'Close', done: 'Done', change: 'Change', language: 'Language',
      fullscreen: 'Full screen', leaveFullscreen: 'Leave full screen',
      joinTitle: 'Join with your phone',
      step1: 'Scan this code with your phone’s camera.',
      step2: 'Your phone then shows a code of its own: hold it up to this camera.',
      camOn: 'Turn on the camera',
      noCam: 'No camera?',
      noCamText: 'On the phone, press “Copy as a link” under its code, get the link to this computer (a shared clipboard, a message to yourself) and paste it here, or open it in this browser. One player in is enough: they can let the others in from their phone.',
      pasteLabel: 'A phone’s link', pastePh: 'Paste a phone’s link here', pasteGo: 'Let in',
      wifiNote: 'The phones must be on the same Wi-Fi as this screen. They are the players’ remote controls; the trailers play here.',
      qrNote: 'The code is renewed every minute; one just scanned still works.',
      wifiNoteRoom: 'The phones need the internet; they need not be on the same Wi-Fi. They are the players’ remote controls; the trailers play here.',
      roomOr: 'Or go to {addr} on the phone and type the code',
      roomOpening: 'Opening a room…',
      roomLost: 'No contact with the game’s server. Trying again…',
      wayDirect: 'No internet? Join over the Wi-Fi instead',
      wayRoom: 'Join by a room code instead',
      wayFell: 'The game’s server cannot be reached, so the phones join over the Wi-Fi.',
      wayRetry: 'Try the server again',
      rejoinRoom: 'A phone that still has the game open comes back by itself. One that does not: scan the code, or go to {addr} and type {code}. You keep your place and your films.',
      roomConn: 'Connecting to the game…',
      awayLost: 'No contact with the game. Trying again…',
      awayHost: 'The game is away. Waiting for it to come back…',
      lostTextRoom: 'This phone could not reach the game. Check that the phone has an internet connection, then try again: you keep your place and your films.',
      goneEnded: 'The game is over, or its page was closed.',
      tryAgain: 'Try again',
      codeLabel: 'Here to join a game? Type its code:',
      codeTitle: 'Join a game', codeLabel2: 'Type the code on the big screen', codeField: 'The game’s code', codeGo: 'Join',
      codeBad: 'A code is four letters.',
      codeNone: 'No game has the code {code}. Check it on the big screen.',
      codeBig: 'This is the big screen',
      doorRoom: 'Or they go to {addr} on their phone and type the code',
      camWhy: 'The camera is used only to read the phones’ codes. Nothing is recorded or sent.',
      camStarting: 'Starting the camera…',
      camReady: 'Hold a phone’s code up to the camera.',
      camNone: 'No camera was found.',
      camDenied: 'The camera was not allowed. Allow it in the browser’s address field, or use a link (below).',
      camGot: 'A code is read: connecting…',
      camOld: 'That code is too old. Scan the code on this screen again.',
      camTaken: 'That code has been used. Scan the code on this screen again.',
      camOther: 'That code belongs to another game.',
      camNoContact: 'No contact with that phone. Is it on the same Wi-Fi as this screen?',
      pasteBad: 'That is not a phone’s link.',
      pasteJoin: 'That is the game’s own code. The link wanted is the one the phone shows after scanning it.',
      players: 'Players',
      noPlayers: 'No one yet: scan the code, or add a player who plays at this screen.',
      addLabel: 'Name of a player at this screen', addPh: 'A player at this screen', addGo: 'Add',
      atScreen: 'at the screen', onPhone: 'phone', offline: 'out of contact', noName: 'writing their name…',
      remove: 'Remove {name}',
      start: 'Start',
      credit: 'The trailers are streamed from the Internet Archive and Wikimedia Commons; the films and their years are Wikidata’s.',
      needPlayer: 'Add a player to start.',
      waitNames: 'Waiting for every phone’s player to write their name.',
      fewFilms: 'Too few films with these settings: widen them.',
      letIn: 'Let a phone in', endGame: 'End the game', endAsk: 'End the game now?', askNo: 'Keep playing',
      statusTurn: 'Round {r} · first to {goal} films',
      statusFull: '{name} has {goal} films: the round is played to its end',
      leadPlaceHere: 'Where does the film belong? Choose a place in the line, then “Place it”.',
      leadPhone: '{name} places the film on their phone.',
      leadOffline: '{name} is out of contact: place the film here.',
      leadDoubt: 'Placed. Does anyone doubt it?',
      leadDoubtArmed: '{name}: choose the place where the film belongs.',
      leadRight: 'Right! The film joins the line.',
      leadWrong: 'Wrong. No one gets the film.',
      leadTaken: 'Wrong, but {taker} doubted right and takes the film.',
      leadExact: '{name} named the year: a ticket.',
      takeOver: 'Place it here instead',
      yearGuess: 'The year, for a ticket', yearPh: 'optional',
      swap: 'Another trailer (1 ticket)',
      lock: 'Place it', revealNow: 'Show the answer', next: 'Next film',
      doubtLocal: '{name} doubts',
      slotFirst: 'Before {y}', slotLast: 'After {y}', slotMid: '{a} – {b}', slotSame: 'Also {a}',
      whereFirst: 'before {y}', whereLast: 'after {y}', whereMid: 'between {a} and {b}', whereSame: 'beside {a}',
      newFilm: 'The film', belongsHere: 'It belonged here',
      curtainLoading: 'The trailer is on its way…',
      curtainSlow: 'This trailer is slow to start.',
      curtainNone: 'The trailer would not play.',
      curtainOffline: 'No trailer can be reached. Is the internet there?',
      curtainHeld: 'Where does it belong?',
      curtainBlocked: 'The browser wants a press before it plays sound.',
      play: 'Play', watchAgain: 'Watch it again', otherTrailer: 'Another trailer',
      playPause: 'Play or pause', fromStart: 'From the start', mute: 'Sound on or off',
      progress: 'How far the trailer has played', trailer: 'The trailer',
      scores: 'The players',
      film1: '1 film', filmsN: '{n} films', ticket1: '1 ticket', ticketsN: '{n} tickets',
      overWin: '{name} wins!', overShared: '{names} share the win!', overSolo: 'A line of {n} films',
      overLead: '{shown} trailers were shown.', overLead1: 'One trailer was shown.',
      playAgain: 'Play again', newPlayers: 'Change players',
      rejoinTitle: 'Back in the game',
      rejoinText: 'Scan the code, then hold the phone up to the camera. You keep your place and your films.',
      and: 'and',
      showCode: 'Hold this code up to the camera of the big screen.',
      showCodeDoor: 'Show this code to the phone whose code you scanned.',
      connWait: 'Waiting for the big screen to read the code…',
      connWaitDoor: 'Waiting for the other phone to read the code…',
      connSlow: 'Still waiting. Is the camera on at the big screen? Hold the phone steady, a hand’s width or two from it.',
      connSlowDoor: 'Still waiting. Hold the phone steady in front of the other phone’s camera.',
      connOld: 'This code is getting old. If nothing happens, scan the game’s code again.',
      connLink: 'In contact!',
      noCamPhone: 'No camera on the big screen?',
      copyLink: 'Copy as a link', sendLink: 'Send…',
      copied: 'Copied. Paste it at the big screen, or open it in its browser.',
      copyFailed: 'Copy the link above by hand.',
      shareText: 'My code for Premiär',
      aboutYou: 'Who are you?', yourName: 'Your name', ready: 'I’m in',
      waitTitle: 'You are in',
      waitText: 'The game is started at the big screen.',
      waitTextVip: 'Start the game here, or at the big screen, when everyone is in.',
      startGame: 'Start the game', doorOpen: 'Let a player in', editMe: 'Change your name',
      phMyTurn: 'Your turn',
      phMyLead: 'Watch the trailer on the big screen. Where does the film belong in your line?',
      phOther: '{own} turn',
      phOtherLead: 'Watch the trailer on the big screen.',
      phPlaced: 'Placed', phPlacedLead: 'Now the others may doubt it.',
      phDoubt: 'Do you doubt it?',
      phDoubtLead: '{name} put the film {where}. If it belongs somewhere else, point at the place: a doubt costs a ticket.',
      phDoubtWait: 'Waiting for the answer',
      phDoubtWaitLead: '{name} put the film {where}.',
      doubtBtn: 'Doubt it (1 ticket)', pass: 'No, it fits',
      phRight: 'Right!', phRightLead: 'The film is yours.',
      phWrong: 'Wrong', phWrongLead: 'It belonged {where}.',
      phTakenMe: 'You doubted right: the film is yours!',
      phTakenOther: '{taker} doubted right and takes the film.',
      phOtherRight: '{name} was right', phOtherWrong: '{name} was wrong', phNoOne: 'No one gets the film.',
      phExact: 'You named the year: a ticket!',
      lineOf: '{own} line', yourLine: 'Your line',
      lostTitle: 'Lost contact',
      lostText: 'This phone lost contact with the game. To come back, scan the code on the big screen again (the button with a person and a plus sign shows it), or one on the phone of a player who is in: you keep your place and your films.',
      badTitle: 'This link does not work', badText: 'Scan the game’s code again.',
      refStarted: 'The game has started',
      refStartedText: 'This game started without you. Join the next one: scan the code when the big screen is back in the waiting room.',
      refFull: 'The game is full', refFullText: 'Ten players is the most.',
      refRemoved: 'You were taken out of the game', refRemovedText: 'To come back, scan the game’s code again.',
      refElsewhere: 'Playing somewhere else', refElsewhereText: 'This player has joined from another tab or phone.',
      passTitle: 'A phone’s link',
      passSending: 'Handing the link to the game in this browser…',
      passTaking: 'The game has it: connecting…',
      passDone: 'The phone is in. This tab can be closed.',
      passOld: 'That link is too old. Scan the game’s code again on the phone.',
      passTaken: 'That link has been used.',
      passNoContact: 'No contact with the phone. Is it on the same Wi-Fi?',
      passNoGame: 'No game is open in this browser. Open this link in the browser that shows the game, or paste it there.',
      doorStep1: 'The new player scans this code with their phone’s camera.',
      doorStep2: 'Their phone then shows a code of its own: point this phone’s camera at it.',
      doorWait: 'Getting a code from the game…',
      doorReady: 'Point the camera at the new phone’s code.',
      doorGot: 'A code is read: passing it on…',
      doorJoin: 'That is a code to join by. Point the camera at the code the new phone shows after scanning this one.',
      doorIn: 'In! The next player can scan the new code.',
      doorOld: 'That code is too old: the new player scans this one again.',
      doorTaken: 'That code has been used: the new player scans this one again.',
      doorOther: 'That code belongs to another game.',
      doorNoContact: 'No contact with that phone. Is it on the same Wi-Fi?',
      doorCamDenied: 'The camera was not allowed on this phone.',
      doorCamNone: 'This phone has no camera to read with.',
      setGoal: 'Films in a line to win',
      setTickets: 'Tickets each at the start', none: 'None',
      setDoubt: 'Time to doubt', secs: '{n} s',
      setPool: 'The films', poolKnown: 'The best known', poolAll: 'More films',
      setFrom: 'From the years', fromAll: 'All', fromOn: '{y} on',
      setHorror: 'Horror films', with: 'With', without: 'Without',
      setClip: 'How much of a trailer is shown first', clipAll: 'All but the end',
      setCount: '{n} films to draw from',
      setLocked: 'The game’s own settings can be changed in the waiting room, before a game starts.',
      sumGoal: 'First to {goal} films', sumNoTickets: 'no tickets', sumTickets: '{n} tickets each',
      helpBody: [
        ['The game', [
          'A trailer plays on the big screen. The player on turn decides where the film belongs in their line of films: before, between or after the films already there, by the year it came out. Then the title and the year are shown. If the film fits where it was put, it joins the line; if not, it is gone. A film of the same year as its neighbour fits on either side of it.',
          'Everyone starts with one film. The game ends when a line has as many films as set (ten, unless changed) and the round has been played to its end, so that everyone has had as many turns. The longest line wins.',
        ]],
        ['Tickets', [
          'Everyone starts with two tickets and can hold five. On your turn a ticket buys another trailer. Write the film’s year when you place it: named exactly, it wins you a ticket, whether the film stays or not.',
          'When someone else has placed a film, you can spend a ticket to doubt it: point at the place where you think it belongs in their line. If they were wrong and you right, the film is yours and goes into your own line. A place can be pointed at by one doubter only, the first; a ticket spent on a doubt is gone either way. The game can also be played with no tickets (Settings).',
        ]],
        ['Phones and the big screen', [
          // (the second text is the one for a site with a relay, where the phones come in by a room's code)
          ['A player needs a phone, or a seat at the big screen. With a phone: scan the code on the big screen, then hold the code the phone shows up to the big screen’s camera. The phone is then a remote control: it shows your line and its buttons. The phones and the big screen must be on the same Wi-Fi; they talk to each other directly, with no server between them.',
            'A player needs a phone, or a seat at the big screen. With a phone: scan the code on the big screen, or go to {addr} on the phone and type the four letters shown beside the code. The phone is then a remote control: it shows your line and its buttons. The phones and the big screen talk through a small server on the internet, which passes their messages on and keeps none of them, so each needs the internet; they need not be on the same network. A phone that is locked or leaves the page finds its way back by itself when the page is shown again. Without the internet, choose “No internet? Join over the Wi-Fi instead” under the code: the phone then scans the big screen’s code and holds the code it shows up to the big screen’s camera, and all must be on the same Wi-Fi.'],
          'At the big screen: write a name in the waiting room. On your turn, click a place in the line (or use the arrow keys), then “Place it” (Enter). To doubt, press the button with your name, then the place. Space pauses the trailer. Whoever is on turn can always be placed for at the big screen, should a phone lose contact.',
        ]],
        ['The trailers', [
          'Only the first part of a trailer is shown before the film is placed, and never its last seconds, where the date often is. The rest plays with the answer. A trailer that does not start can be swapped at no cost.',
          'The trailers are played from the Internet Archive (archive.org) and Wikimedia Commons as you watch; nothing of them is kept by this page. The films and their years are Wikidata’s: a film’s year is that of its first showing, which for some is the year before it reached the cinemas.',
          'The trailers are as they were made, and some are for films that are not for children. Horror films can be left out in Settings.',
        ]],
        ['Music videos', [
          'In Settings the game can show music videos instead of trailers. The lines are then of songs, placed by the year the song came out; everything else is the same.',
          'The videos are played in YouTube’s own player, straight from YouTube: YouTube’s Terms of Service (youtube.com/t/terms) and Google’s Privacy Policy (policies.google.com/privacy) apply to it, and it may show an advertisement first. The songs, their performers and their years are Wikidata’s: a song’s year is the year it first came out, as a single or on an album, which now and then is the year before its video.',
          'It is this page, not YouTube, that stops a video after the time chosen in Settings until the song is placed; the rest plays with the answer. The player shows the video’s name, so who sings is no secret: the year is. A video that YouTube will not play here is passed over at no cost.',
        ]],
      ],
    },
    sv: {
      title: 'Premiär',
      whatFilms: 'Filmtrailrar', whatMusic: 'Musikvideor', setWhat: 'Vad som visas',
      ytTerms: 'YouTubes användarvillkor', ytAnd: 'och', ytPrivacy: 'Googles integritetspolicy', ytApply: 'gäller för spelaren.',
      help: 'Så spelar ni', settings: 'Inställningar', close: 'Stäng', done: 'Klar', change: 'Ändra', language: 'Språk',
      fullscreen: 'Helskärm', leaveFullscreen: 'Lämna helskärm',
      joinTitle: 'Var med från mobilen',
      step1: 'Skanna koden med mobilens kamera.',
      step2: 'Mobilen visar sedan en egen kod: håll upp den mot den här kameran.',
      camOn: 'Slå på kameran',
      noCam: 'Ingen kamera?',
      noCamText: 'Tryck på ”Kopiera som länk” under koden på mobilen, få över länken till den här datorn (delat urklipp, ett meddelande till dig själv) och klistra in den här, eller öppna den i den här webbläsaren. Det räcker att en spelare kommer in: den kan släppa in de andra från sin mobil.',
      pasteLabel: 'En mobils länk', pastePh: 'Klistra in en mobils länk här', pasteGo: 'Släpp in',
      wifiNote: 'Mobilerna måste vara på samma wifi som den här skärmen. De är spelarnas fjärrkontroller; trailrarna visas här.',
      qrNote: 'Koden byts varje minut; en nyss skannad fungerar ändå.',
      wifiNoteRoom: 'Mobilerna behöver internet; de behöver inte vara på samma wifi. De är spelarnas fjärrkontroller; trailrarna visas här.',
      roomOr: 'Eller gå till {addr} på mobilen och skriv koden',
      roomOpening: 'Öppnar ett rum…',
      roomLost: 'Ingen kontakt med spelets server. Försöker igen…',
      wayDirect: 'Inget internet? Gå med över wifi i stället',
      wayRoom: 'Gå med med en rumskod i stället',
      wayFell: 'Spelets server går inte att nå, så mobilerna går med över wifi.',
      wayRetry: 'Försök med servern igen',
      rejoinRoom: 'En mobil som har spelet öppet kommer tillbaka av sig själv. Annars: skanna koden, eller gå till {addr} och skriv {code}. Du behåller din plats och dina filmer.',
      roomConn: 'Ansluter till spelet…',
      awayLost: 'Ingen kontakt med spelet. Försöker igen…',
      awayHost: 'Spelet är borta. Väntar på att det kommer tillbaka…',
      lostTextRoom: 'Mobilen nådde inte spelet. Kontrollera att mobilen har internet och försök igen: du behåller din plats och dina filmer.',
      goneEnded: 'Spelet är slut, eller så har dess sida stängts.',
      tryAgain: 'Försök igen',
      codeLabel: 'Ska du gå med i ett spel? Skriv dess kod:',
      codeTitle: 'Gå med i ett spel', codeLabel2: 'Skriv koden på den stora skärmen', codeField: 'Spelets kod', codeGo: 'Gå med',
      codeBad: 'En kod är fyra bokstäver.',
      codeNone: 'Inget spel har koden {code}. Kontrollera den på den stora skärmen.',
      codeBig: 'Det här är den stora skärmen',
      doorRoom: 'Eller så går de till {addr} på sin mobil och skriver koden',
      camWhy: 'Kameran används bara för att läsa mobilernas koder. Inget spelas in eller skickas.',
      camStarting: 'Startar kameran…',
      camReady: 'Håll upp en mobils kod mot kameran.',
      camNone: 'Ingen kamera hittades.',
      camDenied: 'Kameran tilläts inte. Tillåt den i webbläsarens adressfält, eller använd en länk (nedan).',
      camGot: 'En kod är läst: ansluter…',
      camOld: 'Den koden är för gammal. Skanna koden på den här skärmen igen.',
      camTaken: 'Den koden är redan använd. Skanna koden på den här skärmen igen.',
      camOther: 'Den koden hör till ett annat spel.',
      camNoContact: 'Ingen kontakt med den mobilen. Är den på samma wifi som den här skärmen?',
      pasteBad: 'Det där är ingen länk från en mobil.',
      pasteJoin: 'Det där är spelets egen kod. Länken som behövs är den som mobilen visar när den har skannat koden.',
      players: 'Spelare',
      noPlayers: 'Ingen än: skanna koden, eller lägg till en spelare som spelar vid den här skärmen.',
      addLabel: 'Namn på en spelare vid den här skärmen', addPh: 'En spelare vid skärmen', addGo: 'Lägg till',
      atScreen: 'vid skärmen', onPhone: 'mobil', offline: 'utan kontakt', noName: 'skriver sitt namn…',
      remove: 'Ta bort {name}',
      start: 'Starta',
      credit: 'Trailrarna strömmas från Internet Archive och Wikimedia Commons; filmerna och deras år är Wikidatas.',
      needPlayer: 'Lägg till en spelare för att starta.',
      waitNames: 'Väntar på att alla mobilers spelare ska skriva sitt namn.',
      fewFilms: 'För få filmer med de här inställningarna: vidga dem.',
      letIn: 'Släpp in en mobil', endGame: 'Avsluta spelet', endAsk: 'Avsluta spelet nu?', askNo: 'Fortsätt spela',
      statusTurn: 'Runda {r} · först till {goal} filmer',
      statusFull: '{name} har {goal} filmer: rundan spelas klart',
      leadPlaceHere: 'Var hör filmen hemma? Välj en plats i raden och sedan ”Placera”.',
      leadPhone: '{name} placerar filmen på sin mobil.',
      leadOffline: '{name} har ingen kontakt med spelet: placera filmen här.',
      leadDoubt: 'Placerad. Tvivlar någon?',
      leadDoubtArmed: '{name}: välj platsen där filmen hör hemma.',
      leadRight: 'Rätt! Filmen går in i raden.',
      leadWrong: 'Fel. Ingen får filmen.',
      leadTaken: 'Fel, men {taker} tvivlade rätt och tar filmen.',
      leadExact: '{name} prickade året: en biljett.',
      takeOver: 'Placera här i stället',
      yearGuess: 'Året, för en biljett', yearPh: 'frivilligt',
      swap: 'Byt trailer (1 biljett)',
      lock: 'Placera', revealNow: 'Visa svaret', next: 'Nästa film',
      doubtLocal: '{name} tvivlar',
      slotFirst: 'Före {y}', slotLast: 'Efter {y}', slotMid: '{a} – {b}', slotSame: 'Också {a}',
      whereFirst: 'före {y}', whereLast: 'efter {y}', whereMid: 'mellan {a} och {b}', whereSame: 'vid {a}',
      newFilm: 'Filmen', belongsHere: 'Den hörde hemma här',
      curtainLoading: 'Trailern är på väg…',
      curtainSlow: 'Den här trailern är seg i starten.',
      curtainNone: 'Trailern gick inte att spela.',
      curtainOffline: 'Ingen trailer går att nå. Finns internet?',
      curtainHeld: 'Var hör den hemma?',
      curtainBlocked: 'Webbläsaren vill ha ett tryck innan den spelar ljud.',
      play: 'Spela', watchAgain: 'Se den igen', otherTrailer: 'En annan trailer',
      playPause: 'Spela eller pausa', fromStart: 'Från början', mute: 'Ljud av eller på',
      progress: 'Hur långt trailern har spelat', trailer: 'Trailern',
      scores: 'Spelarna',
      film1: '1 film', filmsN: '{n} filmer', ticket1: '1 biljett', ticketsN: '{n} biljetter',
      overWin: '{name} vinner!', overShared: '{names} delar på segern!', overSolo: 'En rad på {n} filmer',
      overLead: '{shown} trailrar visades.', overLead1: 'En trailer visades.',
      playAgain: 'Spela igen', newPlayers: 'Ändra spelare',
      rejoinTitle: 'Tillbaka i spelet',
      rejoinText: 'Skanna koden och håll sedan upp mobilen mot kameran. Du behåller din plats och dina filmer.',
      and: 'och',
      showCode: 'Håll upp koden mot kameran på den stora skärmen.',
      showCodeDoor: 'Visa koden för mobilen vars kod du skannade.',
      connWait: 'Väntar på att den stora skärmen ska läsa koden…',
      connWaitDoor: 'Väntar på att den andra mobilen ska läsa koden…',
      connSlow: 'Väntar fortfarande. Är kameran på vid den stora skärmen? Håll mobilen stilla, en eller två handsbredder från den.',
      connSlowDoor: 'Väntar fortfarande. Håll mobilen stilla framför den andra mobilens kamera.',
      connOld: 'Den här koden börjar bli gammal. Händer inget, skanna spelets kod igen.',
      connLink: 'Kontakt!',
      noCamPhone: 'Ingen kamera på den stora skärmen?',
      copyLink: 'Kopiera som länk', sendLink: 'Skicka…',
      copied: 'Kopierad. Klistra in den vid den stora skärmen, eller öppna den i dess webbläsare.',
      copyFailed: 'Kopiera länken ovan för hand.',
      shareText: 'Min kod till Premiär',
      aboutYou: 'Vem är du?', yourName: 'Ditt namn', ready: 'Jag är med',
      waitTitle: 'Du är med',
      waitText: 'Spelet startas vid den stora skärmen.',
      waitTextVip: 'Starta spelet här, eller vid den stora skärmen, när alla är med.',
      startGame: 'Starta spelet', doorOpen: 'Släpp in en spelare', editMe: 'Byt namn',
      phMyTurn: 'Din tur',
      phMyLead: 'Titta på trailern på den stora skärmen. Var i din rad hör filmen hemma?',
      phOther: '{own} tur',
      phOtherLead: 'Titta på trailern på den stora skärmen.',
      phPlaced: 'Placerad', phPlacedLead: 'Nu får de andra tvivla.',
      phDoubt: 'Tvivlar du?',
      phDoubtLead: '{name} lade filmen {where}. Hör den hemma någon annanstans? Peka ut platsen: ett tvivel kostar en biljett.',
      phDoubtWait: 'Väntar på svaret',
      phDoubtWaitLead: '{name} lade filmen {where}.',
      doubtBtn: 'Tvivla (1 biljett)', pass: 'Nej, det stämmer',
      phRight: 'Rätt!', phRightLead: 'Filmen är din.',
      phWrong: 'Fel', phWrongLead: 'Den hörde hemma {where}.',
      phTakenMe: 'Du tvivlade rätt: filmen är din!',
      phTakenOther: '{taker} tvivlade rätt och tar filmen.',
      phOtherRight: '{name} hade rätt', phOtherWrong: '{name} hade fel', phNoOne: 'Ingen får filmen.',
      phExact: 'Du prickade året: en biljett!',
      lineOf: '{own} rad', yourLine: 'Din rad',
      lostTitle: 'Tappade kontakten',
      lostText: 'Den här mobilen tappade kontakten med spelet. För att komma tillbaka, skanna koden på den stora skärmen igen (knappen med en person och ett plustecken visar den), eller en på mobilen hos en spelare som är med: du behåller din plats och dina filmer.',
      badTitle: 'Länken fungerar inte', badText: 'Skanna spelets kod igen.',
      refStarted: 'Spelet har börjat',
      refStartedText: 'Det här spelet började utan dig. Var med i nästa: skanna koden när den stora skärmen är tillbaka i väntrummet.',
      refFull: 'Spelet är fullt', refFullText: 'Tio spelare är det mesta.',
      refRemoved: 'Du togs ur spelet', refRemovedText: 'För att komma tillbaka, skanna spelets kod igen.',
      refElsewhere: 'Spelar på annat håll', refElsewhereText: 'Den här spelaren har gått med från en annan flik eller mobil.',
      passTitle: 'En mobils länk',
      passSending: 'Lämnar länken till spelet i den här webbläsaren…',
      passTaking: 'Spelet har fått den: ansluter…',
      passDone: 'Mobilen är inne. Den här fliken kan stängas.',
      passOld: 'Den länken är för gammal. Skanna spelets kod igen med mobilen.',
      passTaken: 'Den länken är redan använd.',
      passNoContact: 'Ingen kontakt med mobilen. Är den på samma wifi?',
      passNoGame: 'Inget spel är öppet i den här webbläsaren. Öppna länken i webbläsaren som visar spelet, eller klistra in den där.',
      doorStep1: 'Den nya spelaren skannar koden med sin mobils kamera.',
      doorStep2: 'Mobilen visar sedan en egen kod: rikta den här mobilens kamera mot den.',
      doorWait: 'Hämtar en kod från spelet…',
      doorReady: 'Rikta kameran mot den nya mobilens kod.',
      doorGot: 'En kod är läst: lämnar den vidare…',
      doorJoin: 'Det där är en kod att gå med genom. Rikta kameran mot koden som den nya mobilen visar när den har skannat den här.',
      doorIn: 'Inne! Nästa spelare kan skanna den nya koden.',
      doorOld: 'Den koden är för gammal: den nya spelaren skannar den här igen.',
      doorTaken: 'Den koden är redan använd: den nya spelaren skannar den här igen.',
      doorOther: 'Den koden hör till ett annat spel.',
      doorNoContact: 'Ingen kontakt med den mobilen. Är den på samma wifi?',
      doorCamDenied: 'Kameran tilläts inte på den här mobilen.',
      doorCamNone: 'Den här mobilen har ingen kamera att läsa med.',
      setGoal: 'Filmer i raden för att vinna',
      setTickets: 'Biljetter var från början', none: 'Inga',
      setDoubt: 'Tid att tvivla', secs: '{n} s',
      setPool: 'Filmerna', poolKnown: 'De mest kända', poolAll: 'Fler filmer',
      setFrom: 'Från åren', fromAll: 'Alla', fromOn: '{y} och framåt',
      setHorror: 'Skräckfilmer', with: 'Med', without: 'Utan',
      setClip: 'Hur mycket av en trailer som visas först', clipAll: 'Allt utom slutet',
      setCount: '{n} filmer att dra bland',
      setLocked: 'Spelets egna inställningar ändras i väntrummet, innan ett spel startar.',
      sumGoal: 'Först till {goal} filmer', sumNoTickets: 'utan biljetter', sumTickets: '{n} biljetter var',
      helpBody: [
        ['Spelet', [
          'En trailer visas på den stora skärmen. Spelaren som är på tur bestämmer var filmen hör hemma i sin rad av filmer: före, mellan eller efter filmerna som redan ligger där, efter året den kom. Sedan visas titeln och året. Passar filmen där den lades går den in i raden; annars är den borta. En film från samma år som sin granne passar på båda sidor om den.',
          'Alla börjar med en film. Spelet är slut när en rad har så många filmer som är inställt (tio, om inget annat valts) och rundan är färdigspelad, så att alla har haft lika många turer. Längst rad vinner.',
        ]],
        ['Biljetter', [
          'Alla börjar med två biljetter och kan ha fem. På din tur köper en biljett en annan trailer. Skriv filmens år när du placerar den: prickar du det exakt vinner du en biljett, vare sig filmen stannar eller inte.',
          'När någon annan har placerat en film kan du lägga en biljett på att tvivla: peka ut platsen där du tror att den hör hemma i deras rad. Hade de fel och du rätt är filmen din, och går in i din egen rad. En plats kan bara pekas ut av en tvivlare, den första; en biljett som lagts på ett tvivel är borta hur det än går. Spelet kan också spelas utan biljetter (Inställningar).',
        ]],
        ['Mobiler och den stora skärmen', [
          ['En spelare behöver en mobil, eller en plats vid den stora skärmen. Med mobil: skanna koden på den stora skärmen och håll sedan upp koden som mobilen visar mot den stora skärmens kamera. Mobilen är sedan en fjärrkontroll: den visar din rad och dess knappar. Mobilerna och den stora skärmen måste vara på samma wifi; de pratar direkt med varandra, utan någon server emellan.',
            'En spelare behöver en mobil, eller en plats vid den stora skärmen. Med mobil: skanna koden på den stora skärmen, eller gå till {addr} på mobilen och skriv de fyra bokstäverna som står bredvid koden. Mobilen är sedan en fjärrkontroll: den visar din rad och dess knappar. Mobilerna och den stora skärmen pratar via en liten server på internet, som skickar deras meddelanden vidare och inte sparar något av dem, så alla behöver internet; de behöver inte vara på samma nätverk. En mobil som låses eller lämnar sidan hittar tillbaka av sig själv när sidan visas igen. Utan internet: välj ”Inget internet? Gå med över wifi i stället” under koden. Då skannar mobilen den stora skärmens kod och håller upp koden den visar mot den stora skärmens kamera, och alla måste vara på samma wifi.'],
          'Vid den stora skärmen: skriv ett namn i väntrummet. På din tur klickar du på en plats i raden (eller använder piltangenterna) och sedan på ”Placera” (Enter). För att tvivla trycker du på knappen med ditt namn och sedan på platsen. Mellanslag pausar trailern. Den som är på tur kan alltid placeras åt vid den stora skärmen, om en mobil skulle tappa kontakten.',
        ]],
        ['Trailrarna', [
          'Bara den första delen av en trailer visas innan filmen placeras, och aldrig dess sista sekunder, där datumet ofta står. Resten spelas med svaret. En trailer som inte startar kan bytas utan kostnad.',
          'Trailrarna spelas från Internet Archive (archive.org) och Wikimedia Commons medan ni tittar; inget av dem sparas av den här sidan. Filmerna och deras år är Wikidatas: en films år är året för dess första visning, som för en del är året innan den kom på bio.',
          'Trailrarna är som de gjordes, och en del är för filmer som inte är för barn. Skräckfilmer kan väljas bort i Inställningar.',
        ]],
        ['Musikvideor', [
          'I Inställningar kan spelet visa musikvideor i stället för trailrar. Raderna är då av låtar, som placeras efter året låten kom ut; allt annat är likadant.',
          'Videorna spelas i YouTubes egen spelare, direkt från YouTube: för den gäller YouTubes användarvillkor (youtube.com/t/terms) och Googles integritetspolicy (policies.google.com/privacy), och den kan visa reklam först. Låtarna, artisterna och åren är Wikidatas: en låts år är året den först kom ut, som singel eller på ett album, vilket ibland är året före videon.',
          'Det är den här sidan, inte YouTube, som stoppar en video efter den tid som valts i Inställningar tills låten är placerad; resten spelas med svaret. Spelaren visar videons namn, så vem som sjunger är ingen hemlighet: det är året. En video som YouTube inte vill spela här hoppas över utan kostnad.',
        ]],
      ],
    },
  };

  // A game of music videos says "song" where a game of trailers says
  // "film": these words take the place of those above, key for key.
  const SONG_WORDS = {
    en: {
      wifiNote: 'The phones must be on the same Wi-Fi as this screen. They are the players’ remote controls; the music videos play here.',
      wifiNoteRoom: 'The phones need the internet; they need not be on the same Wi-Fi. They are the players’ remote controls; the music videos play here.',
      rejoinRoom: 'A phone that still has the game open comes back by itself. One that does not: scan the code, or go to {addr} and type {code}. You keep your place and your songs.',
      lostTextRoom: 'This phone could not reach the game. Check that the phone has an internet connection, then try again: you keep your place and your songs.',
      credit: 'The music videos are played in YouTube’s own player; the songs and their years are Wikidata’s.',
      fewFilms: 'Too few songs with these settings: widen them.',
      statusTurn: 'Round {r} · first to {goal} songs',
      statusFull: '{name} has {goal} songs: the round is played to its end',
      leadPlaceHere: 'Where does the song belong? Choose a place in the line, then “Place it”.',
      leadPhone: '{name} places the song on their phone.',
      leadOffline: '{name} is out of contact: place the song here.',
      leadDoubtArmed: '{name}: choose the place where the song belongs.',
      leadRight: 'Right! The song joins the line.',
      leadWrong: 'Wrong. No one gets the song.',
      leadTaken: 'Wrong, but {taker} doubted right and takes the song.',
      swap: 'Another song (1 ticket)',
      next: 'Next song',
      newFilm: 'The song',
      curtainLoading: 'The video is on its way…',
      curtainSlow: 'This video is slow to start.',
      curtainNone: 'The video would not play.',
      curtainOffline: 'No video can be reached. Is the internet there, and is YouTube let through?',
      otherTrailer: 'Another song',
      progress: 'How far the video has played', trailer: 'The music video',
      film1: '1 song', filmsN: '{n} songs',
      overSolo: 'A line of {n} songs',
      overLead: '{shown} songs were played.', overLead1: 'One song was played.',
      rejoinText: 'Scan the code, then hold the phone up to the camera. You keep your place and your songs.',
      phMyLead: 'Watch the video on the big screen. Where does the song belong in your line?',
      phOtherLead: 'Watch the video on the big screen.',
      phDoubtLead: '{name} put the song {where}. If it belongs somewhere else, point at the place: a doubt costs a ticket.',
      phDoubtWaitLead: '{name} put the song {where}.',
      phRightLead: 'The song is yours.',
      phTakenMe: 'You doubted right: the song is yours!',
      phTakenOther: '{taker} doubted right and takes the song.',
      phNoOne: 'No one gets the song.',
      lostText: 'This phone lost contact with the game. To come back, scan the code on the big screen again (the button with a person and a plus sign shows it), or one on the phone of a player who is in: you keep your place and your songs.',
      setGoal: 'Songs in a line to win',
      setPool: 'The songs', poolAll: 'More songs',
      setClip: 'How much of a video is shown first', clipAll: 'All of it',
      setCount: '{n} songs to draw from',
      sumGoal: 'First to {goal} songs',
    },
    sv: {
      wifiNote: 'Mobilerna måste vara på samma wifi som den här skärmen. De är spelarnas fjärrkontroller; musikvideorna visas här.',
      wifiNoteRoom: 'Mobilerna behöver internet; de behöver inte vara på samma wifi. De är spelarnas fjärrkontroller; musikvideorna visas här.',
      rejoinRoom: 'En mobil som har spelet öppet kommer tillbaka av sig själv. Annars: skanna koden, eller gå till {addr} och skriv {code}. Du behåller din plats och dina låtar.',
      lostTextRoom: 'Mobilen nådde inte spelet. Kontrollera att mobilen har internet och försök igen: du behåller din plats och dina låtar.',
      credit: 'Musikvideorna spelas i YouTubes egen spelare; låtarna och deras år är Wikidatas.',
      fewFilms: 'För få låtar med de här inställningarna: vidga dem.',
      statusTurn: 'Runda {r} · först till {goal} låtar',
      statusFull: '{name} har {goal} låtar: rundan spelas klart',
      leadPlaceHere: 'Var hör låten hemma? Välj en plats i raden och sedan ”Placera”.',
      leadPhone: '{name} placerar låten på sin mobil.',
      leadOffline: '{name} har ingen kontakt med spelet: placera låten här.',
      leadDoubtArmed: '{name}: välj platsen där låten hör hemma.',
      leadRight: 'Rätt! Låten går in i raden.',
      leadWrong: 'Fel. Ingen får låten.',
      leadTaken: 'Fel, men {taker} tvivlade rätt och tar låten.',
      swap: 'Byt låt (1 biljett)',
      next: 'Nästa låt',
      newFilm: 'Låten',
      curtainLoading: 'Videon är på väg…',
      curtainSlow: 'Den här videon är seg i starten.',
      curtainNone: 'Videon gick inte att spela.',
      curtainOffline: 'Ingen video går att nå. Finns internet, och släpps YouTube igenom?',
      otherTrailer: 'En annan låt',
      progress: 'Hur långt videon har spelat', trailer: 'Musikvideon',
      film1: '1 låt', filmsN: '{n} låtar',
      overSolo: 'En rad på {n} låtar',
      overLead: '{shown} låtar spelades.', overLead1: 'En låt spelades.',
      rejoinText: 'Skanna koden och håll sedan upp mobilen mot kameran. Du behåller din plats och dina låtar.',
      phMyLead: 'Titta på videon på den stora skärmen. Var i din rad hör låten hemma?',
      phOtherLead: 'Titta på videon på den stora skärmen.',
      phDoubtLead: '{name} lade låten {where}. Hör den hemma någon annanstans? Peka ut platsen: ett tvivel kostar en biljett.',
      phDoubtWaitLead: '{name} lade låten {where}.',
      phRightLead: 'Låten är din.',
      phTakenMe: 'Du tvivlade rätt: låten är din!',
      phTakenOther: '{taker} tvivlade rätt och tar låten.',
      phNoOne: 'Ingen får låten.',
      lostText: 'Den här mobilen tappade kontakten med spelet. För att komma tillbaka, skanna koden på den stora skärmen igen (knappen med en person och ett plustecken visar den), eller en på mobilen hos en spelare som är med: du behåller din plats och dina låtar.',
      setGoal: 'Låtar i raden för att vinna',
      setPool: 'Låtarna', poolAll: 'Fler låtar',
      setClip: 'Hur mycket av en video som visas först', clipAll: 'Hela',
      setCount: '{n} låtar att dra bland',
      sumGoal: 'Först till {goal} låtar',
    },
  };

  // Whether the game is one of music videos: its words then speak of songs.
  function music() {
    if (role === 'tv') return !!(tv.m && tv.m.settings.what === 'music');
    return !!(ph.v && ph.v.what === 'music');
  }

  function t(key, vars) {
    let s = null;
    if (music()) {
      s = SONG_WORDS[lang] && SONG_WORDS[lang][key];
      if (s == null) s = SONG_WORDS.en[key];
    }
    if (s == null) s = WORDS[lang] && WORDS[lang][key];
    if (s == null) s = WORDS.en[key];
    if (s == null) {
      if (!test.missed.includes(key)) test.missed.push(key);
      return key;
    }
    if (vars && typeof s === 'string') s = s.replace(/\{(\w+)\}/g, (all, k) => (vars[k] == null ? '' : String(vars[k])));
    return s;
  }

  // "Anna's", "Annas": whose something is.
  function own(name) {
    const n = name || '…';
    if (lang === 'sv') return /[sxzSXZ]$/.test(n) ? n : n + 's';
    return /[sS]$/.test(n) ? n + '’' : n + '’s';
  }

  function listText(names) {
    if (names.length < 2) return names.join('');
    return names.slice(0, -1).join(', ') + ' ' + t('and') + ' ' + names[names.length - 1];
  }

  const filmsText = (n) => (n === 1 ? t('film1') : t('filmsN', { n }));
  const ticketsText = (n) => (n === 1 ? t('ticket1') : t('ticketsN', { n }));

  let wordsOf = null;      // whether the page's standing texts are those of a game of songs

  function applyWords() {
    root.lang = lang;
    wordsOf = music();
    // the look follows: a cinema's for films, a stage's for music
    root.dataset.pmWhat = wordsOf ? 'music' : 'films';
    document.querySelectorAll('[data-t]').forEach((e) => { e.textContent = t(e.getAttribute('data-t')); });
    document.querySelectorAll('[data-t-label]').forEach((e) => {
      const s = t(e.getAttribute('data-t-label'));
      e.setAttribute('aria-label', s);
      if (e.hasAttribute('title')) e.title = s;
    });
    document.querySelectorAll('[data-t-ph]').forEach((e) => { e.placeholder = t(e.getAttribute('data-t-ph')); });
  }

  function setLang(l) {
    if (l !== 'en' && l !== 'sv') return;
    if (l === lang) return;
    lang = l;
    applyWords();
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
    const s = byId('pm-say');
    if (s) s.textContent = text;
  }

  function dot(color) {
    return el('span', { class: 'pm-dot', style: `--c:${color}` });
  }

  // A ticket, drawn: a stub with a notch on each side.
  function ticketIcon() {
    const span = el('span', { class: 'pm-ticket', 'aria-hidden': 'true' });
    span.innerHTML = '<svg viewBox="0 0 20 14" width="20" height="14"><path d="M1.5 1.5h17v3.4a2.1 2.1 0 0 0 0 4.2v3.4h-17V9.1a2.1 2.1 0 0 0 0-4.2z" fill="currentColor"/><path d="M12.6 2.6v8.8" stroke="var(--pm-ticket-cut, #fff)" stroke-width="1.1" stroke-dasharray="1.6 1.5"/></svg>';
    return span;
  }

  // Where a place in a line is, in words: "before 1975", "between 1975 and 1988".
  function whereText(line, slot) {
    if (!line.length) return '';
    if (slot <= 0) return t('whereFirst', { y: line[0].y });
    if (slot >= line.length) return t('whereLast', { y: line[line.length - 1].y });
    const a = line[slot - 1].y;
    const b = line[slot].y;
    return a === b ? t('whereSame', { a }) : t('whereMid', { a, b });
  }

  function slotText(line, slot) {
    if (!line.length) return t('newFilm');
    if (slot <= 0) return t('slotFirst', { y: line[0].y });
    if (slot >= line.length) return t('slotLast', { y: line[line.length - 1].y });
    const a = line[slot - 1].y;
    const b = line[slot].y;
    return a === b ? t('slotSame', { a }) : t('slotMid', { a, b });
  }

  /* ── A line of films, drawn ──────────────────────────────────────────── */

  // The line of the player on turn as it was when the film was placed: a
  // film that went in is taken out again, and shown at its place as the
  // answer.
  function lineBefore(cur) {
    const base = cur.line.slice();
    if (cur.result && cur.result.right) base.splice(cur.result.at, 1);
    return base;
  }

  function cardEl(c, cls) {
    const name = c.by ? `${c.by}: ${c.t}` : c.t;
    const card = el('span', { class: 'pm-card-film' + (cls ? ' ' + cls : ''), title: c.t ? `${name} (${c.y})` : null },
      el('span', { class: 'pm-card-year', text: String(c.y) }),
      el('span', { class: 'pm-card-title', text: c.t || '' }));
    return card;
  }

  // Draws the line of the player on turn into `box`: its films, and between
  // them the places a film can go. opts.sel: the place pointed at (the
  // player's own choice before the game has it); opts.can(i): whether place
  // i can be pressed; opts.press(i); opts.names: player id -> {name, color}.
  function drawLine(box, v, opts) {
    const cur = v.cur;
    const o = opts || {};
    const base = lineBefore(cur);
    const res = cur.result;
    const sel = o.sel != null ? o.sel : cur.slot;
    box.textContent = '';
    box.dataset.n = String(base.length);
    box.dataset.size = base.length <= 5 ? 'l' : base.length <= 9 ? 'm' : 's';
    for (let i = 0; i <= base.length; i++) {
      const can = !!(o.can && o.can(i));
      const slot = el('button', {
        type: 'button', class: 'pm-slot', 'data-slot': i, disabled: !can,
        'aria-label': slotText(base, i), 'aria-pressed': can ? String(sel === i) : null,
      });
      slot.append(el('span', { class: 'pm-slot-label', text: slotText(base, i) }));
      if (res) {
        if (cur.slot === i) {
          slot.classList.add(res.right ? 'is-right' : 'is-wrong');
          slot.append(cardEl(res.card, res.right ? 'pm-card-right' : 'pm-card-wrong'));
        } else if (!res.right && res.at === i) {
          slot.classList.add('is-answer');
          slot.append(el('span', { class: 'pm-card-film pm-card-ghost' },
            el('span', { class: 'pm-card-year', text: String(res.card.y) }),
            el('span', { class: 'pm-card-title', text: t('belongsHere') })));
        }
      } else if (sel === i) {
        slot.classList.add('is-picked');
        if (cur.locked) slot.classList.add('is-locked');
        slot.append(el('span', { class: 'pm-card-film pm-card-new', 'aria-label': t('newFilm') },
          el('span', { class: 'pm-card-year', text: '?' })));
      }
      if (o.dsel === i) slot.classList.add('is-doubt');
      for (const d of cur.doubts) {
        if (d.slot !== i) continue;
        const who = o.names && o.names[d.pid];
        const chip = el('span', { class: 'pm-chip' + (res && res.taker === d.pid ? ' pm-chip-won' : '') },
          dot(who ? who.color : '#888'), el('span', { text: who ? who.name : '…' }));
        slot.append(chip);
        slot.classList.add('has-chip');
      }
      if (can) slot.addEventListener('click', () => o.press(i));
      box.append(slot);
      if (i < base.length) box.append(cardEl(base[i]));
    }
  }

  function namesOf(v) {
    const out = {};
    for (const p of v.players) out[p.id] = p;
    return out;
  }

  /* ══ THE BIG SCREEN ═════════════════════════════════════════════════ */

  const tv = {
    m: null,
    host: null,
    links: new Map(),       // player id -> link
    recent: [],
    reader: null,
    camState: 'off',
    camNote: '',
    camNoteKind: '',
    joinUrl: '',
    note: '',               // the waiting room's line under Start
    armed: null,            // a player at the screen who is pointing out their doubt
    takeover: -1,           // the film that is placed at the screen for a phone's player
    yearFor: -1,            // the film the year field belongs to
    doubtFor: -1,           // the film whose time to doubt is running
    doubtLeft: 0,
    doubtTotal: 0,
    doubtAt: 0,
    doubtTimer: null,
    rejoin: false,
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

  function saveTv() {
    const s = loadStore(STORE);
    s.lang = lang;
    s.settings = tv.m.settings;
    s.recent = tv.recent.slice(-RECENT_MAX);
    saveStore(STORE, s);
  }

  function joinBase() {
    if (test.base) return test.base;
    const l = location;
    const loop = /^(localhost|127\.|\[::1\]|::1)/.test(l.hostname);
    if ((l.protocol === 'https:' || l.protocol === 'http:') && !loop) return l.origin + l.pathname;
    return CANONICAL;
  }

  // The same as someone types it.
  // (without the .html: the folder of the game's files answers at that
  // address, premiar/index.html, and sends a phone on to the page)
  function joinShort() {
    return joinBase().replace(/^https?:\/\//, '').replace(/\.html$/, '');
  }

  function startTv() {
    byId('pm-ph').hidden = true;
    byId('pm-tv').hidden = false;
    const kept = loadStore(STORE);
    tv.recent = Array.isArray(kept.recent) ? kept.recent.filter((x) => typeof x === 'string') : [];
    tv.m = G.createMatch({ seed: test.seed == null ? undefined : test.seed, settings: kept.settings });
    tv.camHome = byId('pm-cam').parentNode;
    wireDialogs();
    wireTv();
    wireFilm();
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
    if (typeof RTCPeerConnection !== 'undefined') {
      tv.host = new N.Host({ onOffer: showOffer, onUsed: offerUsed });
      tv.reader = new Reader(byId('pm-camvideo'), { facing: 'user', onText: readCode });
      listenForLinks();
      tv.host.fresh();
      tv.rotateTimer = setInterval(() => { if (tv.m.phase === 'lobby' || tv.rejoin) tv.host.fresh(); }, ROTATE_MS);
      camIfAllowed();
    }
    showWay();
    window.addEventListener('beforeunload', (e) => {
      if (tv.m.phase !== 'lobby' && tv.m.phase !== 'over') { e.preventDefault(); e.returnValue = ''; }
    });
    renderTv();
  }

  /* ── Offers and the QR code ──────────────────────────────────────────── */

  function showOffer(entry) {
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
  // was chosen. (A browser with no WebRTC has the room only.)
  function wayNow() {
    if (!tv.relay) return 'direct';
    if (!tv.host) return 'room';
    if (tv.wantDirect) return 'direct';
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
    if (changed) {
      // (the panel for a phone coming back is laid out for the way in: it is opened again for the new one)
      const panel = tv.rejoin;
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
    box.append(parts[0], el('strong', { class: 'pm-roomaddr', text: joinShort() }), parts[1] || '');
  }

  // The join card and the panel for a phone coming back, for the way in
  // that is open now.
  function showWay() {
    const room = tv.way === 'room';
    const on = roomOn();
    const url = room ? (on ? roomUrl() : '') : tv.offerUrl;
    tv.joinUrl = url;
    const box = byId('pm-qr');
    const shown = lang + ' ' + url;
    if (box.dataset.shown !== shown) {
      const svg = url ? CY_QR.svg(CY_QR.encode(url, { level: 'M' }), { border: 3, label: t('step1') }) : '';
      box.innerHTML = svg;
      byId('pm-qr2').innerHTML = svg;
      box.dataset.shown = shown;
    }
    if (room) delete box.dataset.num;
    else if (tv.offerNum != null) box.dataset.num = tv.offerNum;
    byId('pm-qrnote').textContent = !room ? (url ? t('qrNote') : '') : on ? '' : t(tv.relay.state === 'lost' ? 'roomLost' : 'roomOpening');
    const code = on ? tv.room : '····';
    byId('pm-join').dataset.way = tv.way;
    byId('pm-step2').hidden = room;
    byId('pm-step-code').hidden = !room;
    orGoTo(byId('pm-roomtext'), 'roomOr');
    byId('pm-roomcode').textContent = code;
    const wifi = byId('pm-wifi');
    wifi.setAttribute('data-t', room ? 'wifiNoteRoom' : 'wifiNote');
    wifi.textContent = t(room ? 'wifiNoteRoom' : 'wifiNote');
    // the other way
    const both = !!(tv.relay && tv.host);
    byId('pm-wayline').hidden = !both;
    if (both) {
      const fell = !room && !tv.wantDirect;
      byId('pm-waytext').textContent = fell ? t('wayFell') : '';
      byId('pm-waybtn').textContent = t(room ? 'wayDirect' : fell ? 'wayRetry' : 'wayRoom');
    }
    // a phone coming back during the game
    byId('pm-rejoin').dataset.way = tv.way;
    byId('pm-rejoin-text').textContent = room ? t('rejoinRoom', { addr: joinShort(), code }) : t('rejoinText');
    byId('pm-cam-slot2').hidden = room;
    byId('pm-rejoin-code').hidden = !room;
    byId('pm-rejoin-code').textContent = code;
    // a game joined from this page, by its letters typed
    byId('pm-codeform').hidden = !tv.relay;
  }

  function otherWay() {
    if (!tv.relay || !tv.host) return;
    if (tv.way === 'room') tv.wantDirect = true;
    else {
      tv.wantDirect = false;
      waitForRoom();
      tv.relay.nudge();
    }
    applyWay();
  }

  // A game joined by its letters typed: the page is opened anew at the
  // address that a scanned code gives.
  function joinTyped(field, note) {
    const code = N.roomTyped(field.value);
    if (!code) {
      note.textContent = t('codeBad');
      field.focus();
      return;
    }
    try { history.replaceState(null, '', '#r=' + code); } catch (e) { location.hash = '#r=' + code; }
    location.reload();
  }

  /* ── Reading codes with a camera ─────────────────────────────────────── */

  // The browser's own reader of codes where it has one, else jsQR, fetched
  // when a camera first needs it.
  const scan = { detector: null, jsqr: null };

  async function scanner() {
    if (scan.detector || scan.jsqr) return true;
    if (typeof BarcodeDetector !== 'undefined' && !test.noDetector) {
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
      this.video.classList.toggle('pm-mirror', facing === 'user');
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
    if (!tv.reader || tv.way === 'room' || tv.camState === 'on' || tv.camState === 'starting') return;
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

  function camNote(text, kind) {
    tv.camNote = text;
    tv.camNoteKind = kind || '';
    const n = byId('pm-camnote');
    n.textContent = text;
    n.dataset.kind = kind || '';
  }

  function camStop() {
    if (!tv.reader) return;
    tv.reader.stop();
    if (tv.camState === 'on' || tv.camState === 'starting') tv.camState = 'off';
  }

  // A camera allowed before starts by itself.
  function camIfAllowed() {
    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions.query({ name: 'camera' }).then((p) => { if (p.state === 'granted') camStart(); }).catch(() => {});
    }
  }

  function renderCam() {
    const on = tv.camState === 'on';
    byId('pm-camview').hidden = !on && tv.camState !== 'starting';
    byId('pm-camon').hidden = on || tv.camState === 'starting';
    const n = byId('pm-camnote');
    if (!tv.camNote && !on) n.textContent = t('camWhy');
    const box = byId('pm-cam');
    // no camera to be had: the way in without one is laid open
    if (box.dataset.state !== tv.camState && (tv.camState === 'none' || tv.camState === 'denied')) byId('pm-nocam').open = true;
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

  function noteTaken(r) {
    if (r.why === 'again') return;
    if (r.ok) { camNote(tv.camState === 'on' ? t('camReady') : ''); return; }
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

  // A phone's link opened in this browser (premiar.html#a=...) is handed
  // over by its tab: the game takes it, and says what became of it.
  function listenForLinks() {
    if (typeof BroadcastChannel === 'undefined') return;
    const bc = new BroadcastChannel('premiar');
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
    if (!tv.host) return;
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
  // without contact does not show its player as out of contact. A phone
  // that the game has not heard from for a while ('silent') has had its
  // time already.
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
      if (link.relay && HELD.has(why)) {
        clearTimeout(tv.held.get(pid));
        tv.held.set(pid, setTimeout(() => { tv.held.delete(pid); playerGone(pid); }, HOLD_MS));
      } else playerGone(pid);
    };
  }

  function playerGone(pid) {
    if (tv.links.has(pid)) return;
    G.leave(tv.m, pid);
    afterChange();
  }

  function unhold(pid) {
    clearTimeout(tv.held.get(pid));
    tv.held.delete(pid);
  }

  // The first phone in: it may start the game, as the big screen may.
  function isVip(pid) {
    const first = tv.m.players.find((p) => p.kind === 'phone' && p.online);
    return !!first && first.id === pid;
  }

  function fromPhone(link, msg) {
    const m = tv.m;
    if (!msg || typeof msg.t !== 'string') return;
    if (msg.t === 'hi') {
      const pid = String(msg.pid || '').slice(0, 24);
      if (!pid) return;
      const was = G.player(m, pid);
      if (was && was.kind === 'local') return;
      unhold(pid);   // back before its place was let go: it never left
      const r = G.join(m, { id: pid, name: msg.name, kind: 'phone' });
      if (!r.ok) { link.send({ t: 'no', why: r.why }); return; }
      const old = tv.links.get(pid);
      if (old && old !== link) {
        old.pid = null;
        old.send({ t: 'bye', why: 'elsewhere' });
        setTimeout(() => old.close('replaced'), 300);
      }
      link.pid = pid;
      tv.links.set(pid, link);
      afterChange();
      return;
    }
    const pid = link.pid;
    if (!pid) return;
    if (msg.t === 'door') {
      if (msg.on) doorOpen(link);
      else link.door = false;
      return;
    }
    if (msg.t === 'relay') { relay(link, msg.text); return; }
    if (msg.t === 'name') { if (G.rename(m, pid, msg.name)) afterChange(); return; }
    if (msg.t === 'start') { if (m.phase === 'lobby' && isVip(pid)) tvStart(); return; }
    if (msg.t === 'again') { if (m.phase === 'over' && isVip(pid)) tvStart(); return; }
    // the rest is about the film on show: a press that crossed a newer film is dropped
    if (msg.film !== m.film) return;
    let changed = false;
    switch (msg.t) {
      case 'pick': changed = G.pick(m, pid, msg.slot); break;
      case 'guess': changed = G.guess(m, pid, msg.year); break;
      case 'swap': changed = G.swap(m, pid).ok; break;
      case 'lock': changed = G.lock(m, pid); break;
      case 'doubt': changed = G.doubt(m, pid, msg.slot).ok; break;
      case 'pass': changed = G.pass(m, pid); break;
      case 'next': if (m.phase === 'reveal') { tvNext(); } break;
      default: break;
    }
    if (changed) afterChange();
  }

  function sendViews() {
    const m = tv.m;
    for (const [pid, link] of tv.links) {
      link.send({
        t: 'v', v: G.view(m, pid), lang, vip: isVip(pid),
        left: m.phase === 'doubt' ? Math.max(0, tv.doubtLeft) : 0, total: tv.doubtTotal, held: !!tv.armed,
        room: tv.way === 'room' && roomOn() ? tv.room : '',   // the code a phone can let others in by
      });
    }
  }

  /* ── The game's course ───────────────────────────────────────────────── */

  // Every change to the match ends here: the clock for doubts, the screen,
  // the trailer, the phones.
  function afterChange() {
    const m = tv.m;
    root.classList.toggle('pm-playing', m.phase !== 'lobby');
    if (m.phase === 'lobby' || m.phase === 'over') closeRejoin();
    syncDoubt();
    syncFilm();
    renderTv();
    sendViews();
  }

  function deckOf(s) {
    return s && s.what === 'music' ? MU : D;
  }

  function gameCards() {
    if (test.cards) return test.cards.map((c) => Object.assign({}, c));
    return deckOf(tv.m.settings).draw(tv.m.settings, new Set(tv.recent), Math.random, GAME_FILMS);
  }

  function remember(id) {
    const at = tv.recent.indexOf(id);
    if (at >= 0) tv.recent.splice(at, 1);
    tv.recent.push(id);
  }

  function tvStart() {
    const m = tv.m;
    const r = G.start(m, gameCards());
    if (!r.ok) {
      tv.note = t(r.why === 'few films' ? 'fewFilms' : r.why === 'unnamed' ? 'waitNames' : 'needPlayer');
      renderTv();
      return;
    }
    tv.note = '';
    tv.takeover = -1;
    tv.armed = null;
    film.fails = 0;
    for (const p of m.players) remember(p.line[0].id);
    saveTv();
    afterChange();
  }

  function tvNext() {
    const m = tv.m;
    if (m.phase !== 'reveal') return;
    G.next(m);
    tv.armed = null;
    saveTv();
    afterChange();
  }

  function tvEnd() {
    if (!G.end(tv.m)) return;
    saveTv();
    afterChange();
  }

  // "End the game now?", asked by the page itself. The browser's own box
  // for a question (confirm) stops the page until it is answered, and
  // Safari in full screen never showed it: the screen went blank and stayed
  // so, the game still running under it.
  function askEnd() {
    const d = byId('pm-ask');
    if (d.open) return;
    d.showModal();
    byId('pm-ask-no').focus();
    coverChanged();
  }

  function tvToLobby() {
    G.toLobby(tv.m);
    tv.note = '';
    afterChange();
    if (tv.host) tv.host.fresh();
  }

  // Whether the film can be placed at the big screen now: by a player who
  // plays there, for a phone out of contact, or when asked to.
  function placeHere() {
    const m = tv.m;
    if (m.phase !== 'watch' || !m.cur || m.cur.locked) return false;
    const p = G.player(m, m.cur.who);
    return !!p && (p.kind === 'local' || !p.online || tv.takeover === m.film);
  }

  function localDoubters() {
    return G.doubters(tv.m).filter((p) => p.kind === 'local');
  }

  /* ── The time to doubt ───────────────────────────────────────────────── */

  function syncDoubt() {
    const m = tv.m;
    if (m.phase !== 'doubt') {
      clearInterval(tv.doubtTimer);
      tv.doubtTimer = null;
      tv.doubtFor = -1;
      tv.armed = null;
      return;
    }
    if (tv.armed && !localDoubters().some((p) => p.id === tv.armed)) tv.armed = null;
    if (tv.doubtFor === m.film) return;
    tv.doubtFor = m.film;
    tv.doubtTotal = m.settings.doubtSec * 1000;
    tv.doubtLeft = tv.doubtTotal;
    tv.doubtAt = Date.now();
    clearInterval(tv.doubtTimer);
    tv.doubtTimer = setInterval(doubtTick, 100);
  }

  // The clock stands still while someone at the screen is pointing.
  function doubtTick() {
    const now = Date.now();
    const dt = now - tv.doubtAt;
    tv.doubtAt = now;
    if (!tv.armed && !test.holdClock) tv.doubtLeft -= dt;
    renderClock();
    if (tv.doubtLeft <= 0 && tv.m.phase === 'doubt') {
      G.reveal(tv.m);
      afterChange();
    }
  }

  function renderClock() {
    const f = byId('pm-clock-fill');
    const share = tv.doubtTotal ? Math.max(0, Math.min(1, tv.doubtLeft / tv.doubtTotal)) : 0;
    f.style.width = (share * 100).toFixed(1) + '%';
  }

  /* ── What is shown ───────────────────────────────────────────────────── */

  // A film's trailer plays in the page's own <video>; a music video plays in
  // YouTube's player, which the page asks for when the first one is shown.
  // Both are driven alike: load, play, pause, restart, stop, time, duration,
  // mute. YouTube's player is never covered: whatever the page lays over
  // the picture (the curtain) is shown only while that player is hidden,
  // and the answer and the buttons are then under the picture, not on it.

  const film = {
    id: null,             // the film whose trailer is on the video
    card: null,
    state: 'idle',        // idle | loading | playing | paused | held | ended | failed | blocked
    fails: 0,             // trailers in a row that did not play
    slow: false,
    slowTimer: null,
    released: false,      // the answer is out: the rest of the trailer may play
    muted: false,
    pre: null,            // a video that fetches the start of the next film's trailer
    preId: null,
  };

  function video() {
    return byId('pm-video');
  }

  const reel = {
    load(card) {
      const v = video();
      v.muted = film.muted;
      v.src = card.u || D.url(card);
      reel.play();
    },
    play() {
      const p = video().play();
      if (p && p.catch) {
        p.catch((e) => {
          // a browser that has not been pressed yet refuses sound; a film swapped meanwhile aborts
          if (e && e.name === 'NotAllowedError') setFilmState('blocked');
        });
      }
    },
    pause() { video().pause(); },
    restart() {
      try { video().currentTime = 0; } catch (e) { /* not loaded yet */ }
      reel.play();
    },
    stop() {
      const v = video();
      try { v.pause(); } catch (e) { /* nothing playing */ }
      v.removeAttribute('src');
      try { v.load(); } catch (e) { /* nothing loaded */ }
    },
    time() { return video().currentTime || 0; },
    duration() {
      const d = video().duration;
      return Number.isFinite(d) && d > 0 ? d : 0;
    },
    mute(on) { video().muted = on; },
  };

  const tube = {
    player: null,
    ready: null,          // a promise: YouTube's player is in the page and answers
    on: false,            // the player has been handed the video on show
    resume: false,        // paused because something of the page's lay over it: to play on when that is gone
    timer: null,
    blockTimer: null,

    // YouTube's player, made once. test.YT stands in for YouTube's own script.
    ensure() {
      if (tube.ready) return tube.ready;
      tube.ready = new Promise((done, fail) => {
        const make = (YT) => {
          tube.player = new YT.Player('pm-yt', {
            host: YT_HOST,
            width: '100%',
            height: '100%',
            playerVars: { playsinline: 1, rel: 0, iv_load_policy: 3, hl: lang, origin: location.origin },
            events: {
              onReady: () => done(),
              onStateChange: (e) => tube.told(e.data),
              onError: () => { if (tube.shows()) filmFailed(); },
              onAutoplayBlocked: () => { if (tube.shows() && film.state === 'loading') setFilmState('blocked'); },
            },
          });
        };
        if (test.YT) { make(test.YT); return; }
        if (window.YT && window.YT.Player) { make(window.YT); return; }
        const before = window.onYouTubeIframeAPIReady;
        window.onYouTubeIframeAPIReady = () => {
          if (typeof before === 'function') before();
          make(window.YT);
        };
        const s = document.createElement('script');
        s.src = YT_API;
        s.onerror = () => { tube.ready = null; s.remove(); fail(new Error('YouTube’s player did not load')); };
        document.head.append(s);
      });
      return tube.ready;
    },
    shows() { return !!(film.card && film.card.v); },
    told(state) {
      if (!tube.shows() || !tube.on) return;
      if (state === 1) {
        onPlaying();
        if (covered()) { tube.resume = true; tube.player.pauseVideo(); }
      }
      else if (state === 2) onPaused();
      else if (state === 0) onEnded();
    },
    load(card) {
      tube.on = false;
      tube.resume = false;
      tube.ensure().then(() => {
        if (film.id !== card.id) return;
        tube.on = true;
        renderFilm();         // the player is in sight before it is asked to play
        tube.mute(film.muted);
        tube.player.loadVideoById(card.v);
        clearInterval(tube.timer);
        tube.timer = setInterval(() => { if (tube.shows() && tube.on) onTime(); }, 250);
        clearTimeout(tube.blockTimer);
        tube.blockTimer = setTimeout(() => {
          // neither started nor refused aloud: a browser that wants a press first
          const st = tube.player.getPlayerState ? tube.player.getPlayerState() : null;
          if (film.id === card.id && film.state === 'loading' && (st === -1 || st === 5)) setFilmState('blocked');
        }, test.blockMs || BLOCK_MS);
      }, () => { if (film.id === card.id) filmFailed(); });
    },
    play() {
      if (!tube.on) return;
      // from under the curtain: the player comes back into sight first
      if (film.state === 'blocked' || film.state === 'held' || film.state === 'ended') { film.state = 'loading'; renderFilm(); }
      tube.player.playVideo();
    },
    pause() { if (tube.on) tube.player.pauseVideo(); },
    restart() {
      if (!tube.on) return;
      if (film.state !== 'playing' && film.state !== 'paused') { film.state = 'loading'; renderFilm(); }
      tube.player.seekTo(0, true);
      tube.player.playVideo();
    },
    stop() {
      clearInterval(tube.timer);
      clearTimeout(tube.blockTimer);
      if (tube.on) { try { tube.player.stopVideo(); } catch (e) { /* nothing playing */ } }
      tube.on = false;
      tube.resume = false;
    },
    time() { return tube.on && tube.player.getCurrentTime ? tube.player.getCurrentTime() || 0 : 0; },
    duration() { return tube.on && tube.player.getDuration ? tube.player.getDuration() || 0 : 0; },
    mute(on) {
      if (!tube.player || !tube.player.mute) return;
      if (on) tube.player.mute(); else tube.player.unMute();
    },
  };

  // What plays the card on show.
  function screen() {
    return film.card && film.card.v ? tube : reel;
  }

  // Whether something of the page's lies over the picture: a dialog, or the
  // panel that lets a phone back in. YouTube's player is then paused and out
  // of sight, and plays on when it is gone. (A trailer plays on under them.)
  function covered() {
    return !!tv.rejoin || !!document.querySelector('dialog[open]');
  }

  function coverChanged() {
    if (role !== 'tv' || !tv.m) return;
    if (tube.shows() && tube.on) {
      if (covered()) {
        if (film.state === 'playing') { tube.resume = true; tube.player.pauseVideo(); }
      } else if (tube.resume) {
        tube.resume = false;
        renderFilm();
        if (film.state === 'paused') tube.player.playVideo();
        return;
      }
    }
    renderFilm();
  }

  function setFilmState(s) {
    film.state = s;
    renderFilm();
  }

  // How far a video plays before the film is placed. A trailer's last
  // seconds are kept too; a music video says no date at its end.
  function limitOf() {
    const clip = tv.m.settings.clip;
    if (screen() === tube) return clip || Infinity;
    const d = reel.duration() || (film.card && film.card.d) || 0;
    let lim = d > 0 ? Math.max(Math.min(d, 10), d - HOLD_BACK) : Infinity;
    if (clip) lim = Math.min(lim, clip);
    return lim;
  }

  function tryPlay() {
    screen().play();
  }

  function loadFilm(card) {
    const before = film.id != null ? screen() : null;
    film.id = card.id;
    film.card = card;
    if (before && before !== screen()) before.stop();
    film.released = false;
    film.slow = false;
    film.state = 'loading';
    clearTimeout(film.slowTimer);
    film.slowTimer = setTimeout(() => {
      if (film.id === card.id && film.state === 'loading') { film.slow = true; renderFilm(); }
    }, test.slowMs || SLOW_MS);
    remember(card.id);
    screen().load(card);
    preload();
  }

  function stopFilm() {
    clearTimeout(film.slowTimer);
    if (film.id != null) screen().stop();
    film.id = null;
    film.card = null;
    film.state = 'idle';
    // the next game starts behind a drawn curtain
    byId('pm-drapes').dataset.drawn = 'true';
    byId('pm-drapes').hidden = false;
  }

  // The next film's trailer is asked for ahead: its start is then at hand,
  // and one that does not load is taken out before it is drawn. A music
  // video is not: YouTube's player says whether it plays when it is shown.
  function preload() {
    const m = tv.m;
    const nextCard = G.upNext(m);
    if (!nextCard || nextCard.v || film.preId === nextCard.id || test.noPreload) return;
    if (!film.pre) {
      film.pre = document.createElement('video');
      film.pre.muted = true;
      film.pre.preload = 'metadata';
      film.pre.addEventListener('error', () => {
        const id = film.preId;
        film.preId = null;
        if (id != null && G.discard(tv.m, id)) preload();
      });
    }
    film.preId = nextCard.id;
    film.pre.src = nextCard.u || D.url(nextCard);
  }

  // The trailer on show did not play: another film at no cost, a few times.
  function filmFailed() {
    const m = tv.m;
    film.fails++;
    clearTimeout(film.slowTimer);
    if (m.phase === 'watch' && m.cur && !m.cur.locked && film.fails <= FAILS_MAX && G.skip(m)) {
      afterChange();
      return;
    }
    setFilmState('failed');
  }

  // Asked for at the screen: a trailer that is slow or did not play.
  function otherTrailer() {
    const m = tv.m;
    if (!(film.slow || film.state === 'failed')) return;
    film.fails = 0;
    if (G.skip(m)) afterChange();
  }

  function syncFilm() {
    const m = tv.m;
    const card = m.cur && m.cur.card;
    if (!card || m.phase === 'lobby' || m.phase === 'over') { stopFilm(); return; }
    if (film.id !== card.id) loadFilm(card);
    if (m.phase === 'reveal' && !film.released) {
      film.released = true;
      if (film.state === 'held') tryPlay();
    }
  }

  function togglePlay() {
    if (film.id == null) return;
    if (film.state === 'playing') screen().pause();
    else if (film.state === 'held' || film.state === 'ended') replay();
    else if (film.state !== 'failed') tryPlay();
  }

  function replay() {
    if (film.id == null || film.state === 'failed') return;
    screen().restart();
  }

  // What either player tells of the video on show.
  function onPlaying() {
    film.fails = 0;
    film.slow = false;
    clearTimeout(film.slowTimer);
    clearTimeout(tube.blockTimer);
    setFilmState('playing');
  }

  function onPaused() {
    if (film.state === 'playing') setFilmState('paused');
  }

  function onEnded() {
    setFilmState('ended');
  }

  function onTime() {
    if (!film.released && film.state === 'playing' && screen().time() >= limitOf()) {
      film.state = 'held';
      screen().pause();
      renderFilm();
    }
    renderTime();
  }

  function wireFilm() {
    const v = video();
    const mine = () => screen() === reel;
    v.addEventListener('playing', () => { if (mine()) onPlaying(); });
    v.addEventListener('pause', () => { if (mine() && !v.ended) onPaused(); });
    v.addEventListener('ended', () => { if (mine()) onEnded(); });
    v.addEventListener('error', () => { if (mine() && film.id != null && v.getAttribute('src')) filmFailed(); });
    v.addEventListener('timeupdate', () => { if (mine()) onTime(); });
    byId('pm-playbtn').addEventListener('click', () => togglePlay());
    byId('pm-againbtn').addEventListener('click', () => replay());
    byId('pm-mutebtn').addEventListener('click', () => {
      film.muted = !film.muted;
      screen().mute(film.muted);
      renderFilm();
    });
    byId('pm-skipbtn').addEventListener('click', () => otherTrailer());
    byId('pm-curtain-other').addEventListener('click', () => otherTrailer());
    byId('pm-curtain-btn').addEventListener('click', () => {
      if (film.state === 'held' || film.state === 'ended') replay();
      else tryPlay();
    });
  }

  function renderTime() {
    const d = screen().duration();
    const share = d ? Math.min(1, screen().time() / d) : 0;
    byId('pm-time-fill').style.width = (share * 100).toFixed(1) + '%';
    byId('pm-time').setAttribute('aria-valuenow', String(Math.round(share * 100)));
  }

  function renderFilm() {
    const m = tv.m;
    if (!m || m.phase === 'lobby' || m.phase === 'over') return;
    const s = film.state;
    const watching = m.phase === 'watch' || m.phase === 'doubt';
    const curtain = byId('pm-curtain');
    const text = byId('pm-curtain-text');
    const btn = byId('pm-curtain-btn');
    const other = byId('pm-curtain-other');
    let show = true;
    let label = '';
    let key = '';
    const yt = screen() === tube;
    if (s === 'loading') {
      // YouTube's player shows its own waiting, and nothing is laid over it
      if (yt && tube.on) show = false;
      else key = film.slow ? 'curtainSlow' : 'curtainLoading';
    }
    else if (s === 'blocked') { key = 'curtainBlocked'; label = t('play'); }
    else if (s === 'failed') key = film.fails > FAILS_MAX ? 'curtainOffline' : 'curtainNone';
    else if ((s === 'held' || s === 'ended') && watching) { key = 'curtainHeld'; label = t('watchAgain'); }
    else show = false;
    curtain.hidden = !show;
    curtain.dataset.state = s;
    // YouTube's player is out of sight whenever the curtain is drawn, and
    // the curtain's two halves are not there at all while it is in sight
    const drapes = byId('pm-drapes');
    drapes.dataset.drawn = String(show);
    drapes.hidden = yt && !show;
    byId('pm-stage').dataset.kind = yt ? 'yt' : 'film';
    byId('pm-ytbox').hidden = !yt;
    byId('pm-ytbox').style.visibility = show || (yt && covered()) ? 'hidden' : '';
    video().hidden = yt;
    text.textContent = key ? t(key) : '';
    btn.hidden = !label;
    btn.textContent = label;
    const canSkip = m.phase === 'watch' && m.cur && !m.cur.locked && (film.slow || s === 'failed');
    other.hidden = !canSkip;
    byId('pm-skipbtn').hidden = !canSkip;
    byId('pm-playbtn').classList.toggle('is-playing', s === 'playing');
    byId('pm-mutebtn').setAttribute('aria-pressed', String(film.muted));
    byId('pm-stage').dataset.state = s;
    // the answer, over the picture
    const res = m.phase === 'reveal' && m.cur && m.cur.result;
    const ans = byId('pm-answer');
    ans.hidden = !res;
    if (res) {
      const c = m.cur.card;
      byId('pm-answer-year').textContent = String(c.y);
      byId('pm-answer-title').textContent = c.t || '';
      const sub = c.by || (lang === 'sv' && c.sv && c.sv !== c.t ? c.sv : '');
      byId('pm-answer-sv').textContent = sub;
      byId('pm-answer-sv').hidden = !sub;
    }
  }

  /* ── The big screen, drawn ───────────────────────────────────────────── */

  function playerById(id) {
    return G.player(tv.m, id);
  }

  function renderTv() {
    const m = tv.m;
    if (wordsOf !== music()) applyWords();
    const lobby = m.phase === 'lobby';
    const over = m.phase === 'over';
    // (a question about a game that is over has no game to be about)
    if ((lobby || over) && byId('pm-ask').open) byId('pm-ask').close();
    byId('pm-lobby').hidden = !lobby;
    byId('pm-game').hidden = lobby || over;
    byId('pm-over').hidden = !over;
    byId('pm-letin').hidden = lobby || over || !(tv.host || tv.relay) || !m.players.some((p) => p.kind === 'phone');
    byId('pm-endbtn').hidden = lobby || over;
    byId('pm-rejoin').hidden = !tv.rejoin;
    let status = '';
    if (!lobby && !over) {
      const full = m.players.find((p) => p.line.length >= m.settings.goal);
      status = full && m.players.length > 1
        ? t('statusFull', { name: full.name, goal: m.settings.goal })
        : t('statusTurn', { r: m.round, goal: m.settings.goal });
    }
    byId('pm-status').textContent = status;
    // the marquee's bulbs run fast for a film placed right, and go red for one placed wrong
    const res = !lobby && !over && m.phase === 'reveal' && m.cur && m.cur.result;
    byId('pm-tv').dataset.mood = over ? 'over' : res ? (res.right ? 'right' : 'wrong') : '';
    if (!over) byId('pm-confetti').textContent = '';
    if (lobby) renderLobby();
    else if (over) renderOver();
    else {
      renderScores();
      renderTurn();
    }
    renderFilm();
  }

  function settingsLine() {
    const s = tv.m.settings;
    return [
      t(s.what === 'music' ? 'whatMusic' : 'whatFilms'),
      t('sumGoal', { goal: s.goal }),
      s.tickets ? t('sumTickets', { n: s.tickets }) : t('sumNoTickets'),
      t(s.pool === 'all' ? 'poolAll' : 'poolKnown') + (s.from ? ', ' + t('fromOn', { y: s.from }) : ''),
    ].join(' · ');
  }

  function renderLobby() {
    const m = tv.m;
    byId('pm-yt-terms').hidden = !music();
    const list = byId('pm-plist');
    list.textContent = '';
    for (const p of m.players) {
      const kind = p.kind === 'local' ? t('atScreen') : t('onPhone');
      list.append(el('li', { class: 'pm-player' + (p.name ? '' : ' pm-unnamed'), 'data-pid': p.id },
        dot(p.color),
        el('span', { class: 'pm-player-name', text: p.name || t('noName') }),
        el('span', { class: 'pm-player-kind', text: kind }),
        el('button', {
          type: 'button', class: 'pm-x', 'aria-label': t('remove', { name: p.name || '…' }), title: t('remove', { name: p.name || '…' }),
          onclick: () => removePlayer(p.id),
        }, '✕')));
    }
    byId('pm-count').textContent = m.players.length ? `${m.players.length}` : '';
    byId('pm-empty').hidden = m.players.length > 0;
    byId('pm-addform').hidden = m.players.length >= G.MAX_PLAYERS;
    byId('pm-setsum').textContent = settingsLine();
    const ready = m.players.length > 0 && m.players.every((p) => p.name);
    byId('pm-start').disabled = !ready;
    const note = tv.note || (!m.players.length ? t('needPlayer') : !ready ? t('waitNames') : '');
    byId('pm-note').textContent = note;
    byId('pm-join').hidden = !(tv.host || tv.relay);
    renderCam();
  }

  function removePlayer(id) {
    const link = tv.links.get(id);
    if (link) {
      tv.links.delete(id);
      link.pid = null;
      link.send({ t: 'bye', why: 'removed' });
      setTimeout(() => link.close('removed'), 300);
    }
    unhold(id);
    G.remove(tv.m, id);
    afterChange();
  }

  function addLocal(name) {
    const n = G.cleanName(name);
    if (!n) return false;
    const r = G.join(tv.m, { id: 'L' + randomId(), name: n, kind: 'local' });
    if (!r.ok) return false;
    tv.note = '';
    afterChange();
    return true;
  }

  function renderScores() {
    const m = tv.m;
    const list = byId('pm-score');
    list.textContent = '';
    list.dataset.n = String(m.players.length);
    for (const id of m.order) {
      const p = playerById(id);
      if (!p) continue;
      const on = m.cur && m.cur.who === id;
      const li = el('li', {
        class: 'pm-score-row' + (on ? ' is-on' : '') + (p.online ? '' : ' pm-off') + (p.line.length >= m.settings.goal ? ' is-full' : ''),
        'data-pid': id, 'aria-current': on ? 'true' : null, title: p.online ? null : `${p.name}: ${t('offline')}`,
      },
      dot(p.color),
      el('span', { class: 'pm-score-name', text: p.name }),
      el('span', { class: 'pm-score-count', 'aria-label': filmsText(p.line.length) },
        el('b', { text: String(p.line.length) }), el('span', { text: '/' + m.settings.goal })));
      if (m.settings.tickets) {
        li.append(el('span', { class: 'pm-score-tickets', 'aria-label': ticketsText(p.tickets) }, ticketIcon(), el('span', { text: String(p.tickets) })));
      }
      list.append(li);
    }
  }

  function renderTurn() {
    const m = tv.m;
    const c = m.cur;
    if (!c) return;
    const p = playerById(c.who);
    const v = G.view(m, null);
    const head = byId('pm-turn-head');
    head.textContent = '';
    head.append(dot(p ? p.color : '#888'), el('span', { text: t('lineOf', { own: own(p ? p.name : '') }) }));
    const here = placeHere();
    const armed = m.phase === 'doubt' && tv.armed ? playerById(tv.armed) : null;
    // the words over the line
    let lead = '';
    if (m.phase === 'watch') {
      lead = here ? t(p.kind === 'local' || tv.takeover === m.film ? 'leadPlaceHere' : 'leadOffline', { name: p.name })
        : t('leadPhone', { name: p.name });
    } else if (m.phase === 'doubt') {
      lead = armed ? t('leadDoubtArmed', { name: armed.name }) : t('leadDoubt');
    } else if (m.phase === 'reveal' && c.result) {
      const r = c.result;
      const taker = r.taker && playerById(r.taker);
      lead = r.right ? t('leadRight') : taker ? t('leadTaken', { taker: taker.name }) : t('leadWrong');
      if (r.ticket) lead += ' ' + t('leadExact', { name: p.name });
    }
    const leadEl = byId('pm-turn-lead');
    if (leadEl.textContent !== lead) leadEl.textContent = lead;
    byId('pm-turn').dataset.phase = m.phase;
    byId('pm-turn').dataset.right = c.result ? String(c.result.right) : '';
    // the line
    const free = m.phase === 'doubt' && armed ? G.freeSlots(m) : [];
    drawLine(byId('pm-line'), v, {
      names: namesOf(v),
      can: (i) => (here ? true : free.includes(i)),
      press: (i) => {
        if (placeHere()) { if (G.pick(m, c.who, i)) afterChange(); } else if (tv.armed) {
          const who = tv.armed;
          tv.armed = null;
          G.doubt(m, who, i);
          afterChange();
        }
      },
    });
    // what can be pressed under it
    const watch = m.phase === 'watch';
    byId('pm-takeover').hidden = !(watch && !c.locked && !here && p && p.kind === 'phone');
    const year = byId('pm-year');
    if (tv.yearFor !== m.film) {
      tv.yearFor = m.film;
      year.value = '';
    }
    byId('pm-yearbox').hidden = !(here && m.settings.tickets);
    const swap = byId('pm-swap');
    swap.hidden = !(here && m.settings.tickets);
    swap.disabled = !(p && p.tickets > 0 && m.deck.length > 0);
    swap.textContent = t('swap');
    const lock = byId('pm-lock');
    lock.hidden = !here;
    lock.disabled = c.slot == null;
    // the doubts
    const doubt = m.phase === 'doubt';
    byId('pm-doubtbox').hidden = !doubt;
    if (doubt) {
      const box = byId('pm-doubt-locals');
      box.textContent = '';
      for (const q of localDoubters()) {
        box.append(el('button', {
          type: 'button', class: 'pm-btn pm-doubtbtn', 'data-pid': q.id, 'aria-pressed': String(tv.armed === q.id), style: `--c:${q.color}`,
          onclick: () => { tv.armed = tv.armed === q.id ? null : q.id; afterChange(); },
        }, dot(q.color), el('span', { text: t('doubtLocal', { name: q.name }) })));
      }
      renderClock();
    }
    byId('pm-next').hidden = m.phase !== 'reveal';
  }

  function renderOver() {
    const m = tv.m;
    const names = m.winners.map((id) => (playerById(id) || {}).name || '…');
    const best = m.players.length ? Math.max(...m.players.map((p) => p.line.length)) : 0;
    byId('pm-over-head').textContent = m.players.length === 1 ? t('overSolo', { n: best })
      : names.length === 1 ? t('overWin', { name: names[0] }) : t('overShared', { names: listText(names) });
    byId('pm-over-lead').textContent = m.shown === 1 ? t('overLead1') : t('overLead', { shown: m.shown });
    const list = byId('pm-over-list');
    list.textContent = '';
    const ranked = m.players.slice().sort((a, b) => b.line.length - a.line.length);
    for (const p of ranked) {
      const line = el('span', { class: 'pm-over-line' });
      for (const c of p.line) line.append(cardEl(c));
      list.append(el('li', { class: 'pm-over-row' + (m.winners.includes(p.id) ? ' is-winner' : ''), 'data-pid': p.id },
        el('span', { class: 'pm-over-who' }, dot(p.color), el('span', { class: 'pm-over-name', text: p.name }),
          el('span', { class: 'pm-over-count', text: filmsText(p.line.length) })),
        line));
    }
    confetti(m.players.filter((p) => m.winners.includes(p.id)).map((p) => p.color));
  }

  // Paper falling over the end of a game, in the winners' colours and gold:
  // thrown once for each end, and not at all for someone who has asked their
  // device for less movement (the style sheet sees to that).
  function confetti(colors) {
    const box = byId('pm-confetti');
    if (box.childElementCount) return;
    const paints = colors.concat(['#f2c14e', '#fff3d0']);
    for (let i = 0; i < 44; i++) {
      const r = Math.random;
      box.append(el('i', {
        style: `--x:${(r() * 100).toFixed(1)}%;--w:${(0.45 + r() * 0.5).toFixed(2)}em;--fall:${(3.2 + r() * 3).toFixed(2)}s;`
          + `--wait:${(r() * 2.4).toFixed(2)}s;--turn:${Math.round(r() * 720 - 360)}deg;--sway:${(r() * 6 - 3).toFixed(1)}em;--c:${paints[i % paints.length]}`,
      }));
    }
  }

  /* ── The phone back in ───────────────────────────────────────────────── */

  function openRejoin() {
    if (!tv.host && !tv.relay) return;
    tv.rejoin = true;
    byId('pm-rejoin').hidden = false;
    showWay();
    // (by the room's code: the code and its letters, with no camera)
    if (tv.way !== 'room') {
      byId('pm-cam-slot2').append(byId('pm-cam'));
      tv.host.fresh();
      renderCam();
    }
    coverChanged();
  }

  function closeRejoin() {
    if (!tv.rejoin) return;
    tv.rejoin = false;
    byId('pm-rejoin').hidden = true;
    tv.camHome.append(byId('pm-cam'));
    coverChanged();
  }

  /* ── Buttons and keys ────────────────────────────────────────────────── */

  function wireTv() {
    byId('pm-camon').addEventListener('click', () => camStart());
    byId('pm-start').addEventListener('click', () => tvStart());
    byId('pm-setbtn').addEventListener('click', () => openSettings());
    byId('pm-setbtn2').addEventListener('click', () => openSettings());
    byId('pm-helpbtn').addEventListener('click', () => openHelp());
    byId('pm-letin').addEventListener('click', () => (tv.rejoin ? closeRejoin() : openRejoin()));
    byId('pm-rejoin-close').addEventListener('click', () => closeRejoin());
    byId('pm-waybtn').addEventListener('click', () => otherWay());
    byId('pm-codeform').addEventListener('submit', (e) => {
      e.preventDefault();
      joinTyped(byId('pm-code'), byId('pm-codenote'));
    });
    byId('pm-endbtn').addEventListener('click', () => { if (test.noAsk) tvEnd(); else askEnd(); });
    byId('pm-ask-yes').addEventListener('click', () => { byId('pm-ask').close(); tvEnd(); });
    byId('pm-again').addEventListener('click', () => tvStart());
    byId('pm-tolobby').addEventListener('click', () => tvToLobby());
    byId('pm-next').addEventListener('click', () => tvNext());
    byId('pm-reveal').addEventListener('click', () => { if (G.reveal(tv.m)) afterChange(); });
    byId('pm-takeover').addEventListener('click', () => { tv.takeover = tv.m.film; afterChange(); });
    byId('pm-lock').addEventListener('click', () => {
      const m = tv.m;
      if (placeHere() && G.lock(m, m.cur.who)) afterChange();
    });
    byId('pm-swap').addEventListener('click', () => {
      const m = tv.m;
      if (placeHere() && G.swap(m, m.cur.who).ok) afterChange();
    });
    // the year: taken as it is typed, the field itself never redrawn
    byId('pm-year').addEventListener('input', (e) => {
      const m = tv.m;
      const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
      if (digits !== e.target.value) e.target.value = digits;
      if (!placeHere()) return;
      if (G.guess(m, m.cur.who, digits.length === 4 ? Number(digits) : null)) sendViews();
    });
    byId('pm-addform').addEventListener('submit', (e) => {
      e.preventDefault();
      const field = byId('pm-addname');
      if (addLocal(field.value)) field.value = '';
      field.focus();
    });
    wireFullscreen();
    // a phone's link: typed or dropped into the field and let in with the
    // button, or pasted, in the field or anywhere on the page
    const field = byId('pm-paste');
    byId('pm-pasteform').addEventListener('submit', (e) => {
      e.preventDefault();
      const text = field.value;
      if (!text.trim()) { field.focus(); return; }
      field.value = '';
      pasteCode(text);
    });
    document.addEventListener('paste', (e) => {
      const at = e.target;
      const typing = at && at !== field && (/^(INPUT|TEXTAREA)$/.test(at.tagName || '') || at.isContentEditable);
      if (typing || !tv.host || document.querySelector('.pm-dialog[open]')) return;
      const text = e.clipboardData ? e.clipboardData.getData('text') : '';
      if (!N.carried(text)) return;   // something else: pasted as usual
      e.preventDefault();
      field.value = '';
      pasteCode(text);
    });
    document.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (document.querySelector('.pm-dialog[open]')) return;
      const m = tv.m;
      const at = e.target || {};
      const tag = at.tagName || '';
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(tag);
      const game = m.phase !== 'lobby' && m.phase !== 'over';
      if (e.key === ' ' && game && !typing && !/^(BUTTON|A|SUMMARY)$/.test(tag)) {
        e.preventDefault();
        togglePlay();
        return;
      }
      if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !typing && placeHere()) {
        const n = playerById(m.cur.who).line.length;
        const cur = m.cur.slot;
        const to = cur == null ? (e.key === 'ArrowLeft' ? 0 : n) : Math.max(0, Math.min(n, cur + (e.key === 'ArrowLeft' ? -1 : 1)));
        e.preventDefault();
        if (G.pick(m, m.cur.who, to)) afterChange();
        return;
      }
      if (e.key !== 'Enter') return;
      if (/^(BUTTON|A|SUMMARY)$/.test(tag)) return;      // their own press
      if (typing && at.id !== 'pm-year') return;
      const go = m.phase === 'lobby' ? byId('pm-start') : m.phase === 'watch' ? byId('pm-lock')
        : m.phase === 'doubt' ? byId('pm-reveal') : m.phase === 'reveal' ? byId('pm-next') : byId('pm-again');
      if (go && !go.hidden && !go.disabled && go.offsetParent !== null) { e.preventDefault(); go.click(); }
    });
  }

  // The dialogs close at their buttons and at a click beside them; the
  // settings are read when theirs closes. Once, whatever the page is.
  let dialogsWired = false;
  function wireDialogs() {
    if (dialogsWired) return;
    dialogsWired = true;
    document.querySelectorAll('.pm-dialog').forEach((d) => {
      d.addEventListener('click', (e) => {
        if (e.target.closest('[data-close]')) d.close();
        else if (e.target === d) d.close();
      });
      d.addEventListener('close', () => coverChanged());
    });
    byId('pm-settings').addEventListener('close', () => {
      if (!tv.m) return;
      readSettings();
      renderTv();
      sendViews();
    });
    byId('pm-settings').addEventListener('change', (e) => {
      if (!(tv.m && tv.m.phase === 'lobby')) return;
      if (e.target && e.target.name === 'pm-what') {
        // films or music: the other settings' words and numbers are those of the kind chosen
        G.setSettings(tv.m, pickedSettings());
        applyWords();
        fillSettings();
        renderTv();
        sendViews();   // the phones' words and look follow at once
        const now = document.querySelector('#pm-settings input[name="pm-what"]:checked');
        if (now) now.focus();
        return;
      }
      showCount(pickedSettings());
    });
    byId('pm-door').addEventListener('close', () => closeDoor());
  }

  function wireFullscreen() {
    const btn = byId('pm-fsbtn');
    const can = document.fullscreenEnabled || document.webkitFullscreenEnabled;
    btn.hidden = !can;
    const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
    const sync = () => {
      const f = isFull();
      btn.classList.toggle('pm-fs-on', f);
      const s = t(f ? 'leaveFullscreen' : 'fullscreen');
      btn.setAttribute('aria-label', s);
      btn.title = s;
      // a dialog opened before going full screen would lie under the page
      document.querySelectorAll('.pm-dialog[open]').forEach((d) => { d.close(); d.showModal(); });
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

  function segment(box, name, options, current, off) {
    box.querySelectorAll('label').forEach((l) => l.remove());
    for (const [value, label] of options) {
      const id = `${name}-${value}`;
      const input = el('input', { type: 'radio', name, value: String(value), id });
      input.checked = value === current;
      input.disabled = !!off;
      box.append(el('label', { for: id }, input, el('span', { text: label })));
    }
  }

  function picked(name) {
    const i = document.querySelector(`#pm-settings input[name="${name}"]:checked`);
    return i ? i.value : null;
  }

  function pickedSettings() {
    return G.cleanSettings({
      what: picked('pm-what'),
      goal: Number(picked('pm-goal')),
      tickets: Number(picked('pm-tickets')),
      doubtSec: Number(picked('pm-doubt')),
      pool: picked('pm-pool'),
      from: Number(picked('pm-from')),
      horror: picked('pm-horror') === 'true',
      clip: Number(picked('pm-clip')),
    });
  }

  function showCount(s) {
    byId('pm-set-count').textContent = test.cards ? '' : t('setCount', { n: deckOf(s).count(s) });
  }

  function fillSettings() {
    const s = tv.m ? tv.m.settings : G.cleanSettings(null);
    const off = !tv.m || tv.m.phase !== 'lobby';
    byId('pm-set-note').hidden = !off || !tv.m;
    segment(byId('pm-set-what'), 'pm-what', [['films', t('whatFilms')], ['music', t('whatMusic')]], s.what, off);
    byId('pm-set-horror').hidden = s.what === 'music';
    segment(byId('pm-set-goal'), 'pm-goal', G.GOALS.map((n) => [n, String(n)]), s.goal, off);
    segment(byId('pm-set-tickets'), 'pm-tickets', G.TICKETS.map((n) => [n, n ? String(n) : t('none')]), s.tickets, off);
    segment(byId('pm-set-doubt'), 'pm-doubt', G.DOUBT_SECS.map((n) => [n, t('secs', { n })]), s.doubtSec, off);
    segment(byId('pm-set-pool'), 'pm-pool', [['known', t('poolKnown')], ['all', t('poolAll')]], s.pool, off);
    segment(byId('pm-set-from'), 'pm-from', G.FROMS.map((y) => [y, y ? t('fromOn', { y }) : t('fromAll')]), s.from, off);
    segment(byId('pm-set-horror'), 'pm-horror', [[true, t('with')], [false, t('without')]], s.horror, off);
    segment(byId('pm-set-clip'), 'pm-clip', G.CLIPS.map((n) => [n, n ? t('secs', { n }) : t('clipAll')]), s.clip, off);
    segment(byId('pm-set-lang'), 'pm-lang', [['en', 'English'], ['sv', 'Svenska']], lang, false);
    showCount(s);
  }

  function openSettings() {
    fillSettings();
    byId('pm-settings').showModal();
    coverChanged();
  }

  function readSettings() {
    const l = picked('pm-lang');
    if (l) setLang(l);
    if (tv.m.phase === 'lobby') {
      G.setSettings(tv.m, pickedSettings());
      tv.note = '';
    }
    showWay();
    saveTv();
  }

  function openHelp() {
    const body = byId('pm-help-body');
    body.textContent = '';
    // (a paragraph in two texts: the second is for a site with a relay)
    const room = !!N.relayAddress();
    for (const [head, paras] of t('helpBody')) {
      body.append(el('h3', { text: head }));
      for (const p of paras) {
        const text = Array.isArray(p) ? p[room ? 1 : 0] : p;
        body.append(el('p', { text: text.replace(/\{addr\}/g, joinShort()) }));
      }
    }
    byId('pm-help').showModal();
    coverChanged();
  }

  /* ══ A PHONE ════════════════════════════════════════════════════════ */

  const ph = {
    me: null,          // {pid, name}: kept on the phone
    guest: null,
    link: null,
    v: null,           // the latest view from the game
    vip: false,
    screen: '',
    lost: false,
    gone: false,       // told to leave: not "lost contact"
    editing: false,    // at the name, by choice
    sel: null,         // the place pointed at, before the game has it
    selFilm: -1,
    dsel: null,        // the place a doubt points at, before it is sent
    dselFilm: -1,
    yearFor: -1,
    left: 0,           // ms left to doubt when the view came
    leftAt: 0,
    total: 0,
    held: false,
    clock: null,
    wake: null,
    relay: null,       // the phone's end of the relay, when it came by a room's code
    code: '',          // that code
    room: '',          // the code the game lets others in by now ('' over the Wi-Fi)
    fresh: false,      // on a new link: the game's next view is taken whatever its number
  };

  const door = { open: false, url: '', room: '', cam: 'off', note: '', kind: '', reader: null, timer: null, last: '', lastAt: 0 };

  function phoneMe() {
    const s = loadStore(STORE);
    const me = s.me && typeof s.me.pid === 'string' && s.me.pid ? s.me : { pid: randomId(), name: '' };
    me.name = G.cleanName(me.name);
    return me;
  }

  function savePhone() {
    const s = loadStore(STORE);
    s.me = { pid: ph.me.pid, name: ph.me.name };
    saveStore(STORE, s);
  }

  function connNote(text) {
    byId('pm-ph-connote').textContent = text;
  }

  function show(name) {
    ph.screen = name;
    document.querySelectorAll('.pm-ph-screen').forEach((s) => { s.hidden = s.dataset.screen !== name; });
    byId('pm-ph-top').hidden = !['wait', 'play', 'over'].includes(name);
    root.dataset.screen = name;
    if (ph.relay) renderAway();
  }

  function startPhone() {
    byId('pm-tv').hidden = true;
    byId('pm-ph').hidden = false;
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
    // the code scanned was on a phone: that phone reads the answer
    const dr = ph.guest.door;
    byId('pm-ph-connlead').setAttribute('data-t', dr ? 'showCodeDoor' : 'showCode');
    byId('pm-ph-connlead').textContent = t(dr ? 'showCodeDoor' : 'showCode');
    show('connect');
    connNote('');
    ph.guest.answer().then((answer) => {
      const qr = CY_QR.encode(answer, { level: 'L' });
      byId('pm-ph-qr').innerHTML = CY_QR.svg(qr, { border: 3 });
      byId('pm-ph-qr').setAttribute('aria-label', t(dr ? 'showCodeDoor' : 'showCode'));
      byId('pm-ph-qr').dataset.answer = answer;
      // for a big screen with no camera: the same as a link
      ph.answerLink = joinBase() + '#a=' + answer;
      byId('pm-ph-linkrow').hidden = dr;
      byId('pm-ph-send').hidden = !navigator.share;
      connNote(t(dr ? 'connWaitDoor' : 'connWait'));
      ph.connTimer = setTimeout(() => { if (!ph.link && !ph.copied) connNote(t(dr ? 'connSlowDoor' : 'connSlow')); }, 25000);
      setTimeout(() => { if (!ph.link) connNote(t('connOld')); }, 170000);
      return ph.guest.opened;
    }).then((link) => {
      clearTimeout(ph.connTimer);
      connNote(t('connLink'));
      byId('pm-ph-linkrow').hidden = true;
      linked(link);
    }).catch(() => show('bad'));
  }

  // By a room's code (#r=XXXX, scanned or typed): through the relay, in
  // one step. The phone's end there keeps the connection up, and hands
  // over a link each time there is one: when the phone comes in, and when
  // it, or the game, has found its way back.
  function startRoomPhone(text) {
    byId('pm-ph-qr').hidden = true;
    byId('pm-ph-linkrow').hidden = true;
    if (!N.relayAddress()) { show('bad'); return; }
    const code = N.roomTyped(text);
    if (!code) { toCode(t('codeBad'), text); return; }
    ph.code = code;
    const lead = byId('pm-ph-connlead');
    lead.setAttribute('data-t', 'roomConn');
    lead.textContent = t('roomConn');
    show('connect');
    connNote('');
    ph.relay = new N.RelayGuest(code, { onLink: linked, onState: () => renderAway(), onGone: relayGone });
    ph.relay.open();
  }

  // The code is typed again: no game has it, or it is no code.
  function toCode(note, typed) {
    byId('pm-ph-code').value = String(typed || '').replace(/[^A-Za-z]/g, '').slice(0, 8).toUpperCase();
    byId('pm-ph-codenote').textContent = note || '';
    show('code');
  }

  // The relay's last word: no game has the code (or has it any more), the
  // game closed this phone's connection, or the relay was out of reach for
  // minutes.
  function relayGone(why) {
    if (ph.lost || ph.gone) return;   // the game said why itself
    if (why === 'no room' && !ph.link) {
      const code = ph.code;
      ph.relay = null;
      toCode(t('codeNone', { code }), code);
      return;
    }
    if (why === 'full') { refused('full'); return; }
    if (why === 'removed') { refused('elsewhere'); return; }
    lostContact(why === 'no room' ? 'goneEnded' : 'lostTextRoom');
  }

  // While the way to the game is being found again nothing can be said to
  // it: the phone says so, over whatever it shows.
  function renderAway() {
    const on = !!ph.relay && !ph.lost && !ph.gone;
    const s = on ? ph.relay.state : '';
    const out = s === 'lost' || s === 'waiting';
    const text = out ? t(s === 'waiting' ? 'awayHost' : 'awayLost') : '';
    if (on && ph.screen === 'connect') connNote(out ? text : ph.link ? t('connLink') : '');
    byId('pm-ph-away').hidden = !out || !ph.link || !['profile', 'wait', 'play', 'over'].includes(ph.screen);
    byId('pm-ph-awaytext').textContent = text;
  }

  // In contact with the game: over the Wi-Fi, or through the relay. A link
  // through the relay that goes is followed by another; any other is gone
  // for good.
  function linked(link) {
    const again = !!ph.link;
    ph.link = link;
    ph.fresh = true;
    link.onmessage = (msg) => fromTv(msg);
    link.onclose = () => {
      if (!link.relay) { lostContact(); return; }
      closeDoor();
      renderAway();
    };
    if (!again && link.relay) connNote(t('connLink'));
    link.send({ t: 'hi', pid: ph.me.pid, name: ph.me.name });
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
    if (ph.lost || ph.gone) return;
    ph.lost = true;
    clearInterval(ph.clock);
    closeDoor();
    const key = why || 'lostText';
    const text = byId('pm-ph-losttext');
    text.setAttribute('data-t', key);
    text.textContent = t(key);
    // by a room's code the way back is the same address: the page opened anew
    byId('pm-ph-retry').hidden = !ph.code;
    show('lost');
    releaseWake();
  }

  function refused(why) {
    ph.gone = true;
    clearInterval(ph.clock);
    closeDoor();
    // (the phone's end of the relay stops looking for its way back)
    if (ph.relay) {
      const r = ph.relay;
      ph.relay = null;
      r.close();
    }
    byId('pm-ph-away').hidden = true;
    const key = why === 'full' ? 'refFull' : why === 'removed' ? 'refRemoved' : why === 'elsewhere' ? 'refElsewhere' : 'refStarted';
    byId('pm-ph-refh').textContent = t(key);
    byId('pm-ph-reftext').textContent = t(key + 'Text');
    byId('pm-ph-refh').dataset.key = key;
    show('refused');
    releaseWake();
  }

  function fromTv(msg) {
    if (!msg || typeof msg.t !== 'string') return;
    switch (msg.t) {
      case 'v':
        // (an older view that came late is dropped; the first on a new link is taken, the game may be a new one)
        if (!msg.v || (ph.v && !ph.fresh && msg.v.n < ph.v.n)) return;
        ph.fresh = false;
        if (msg.lang) setLang(msg.lang);
        ph.v = msg.v;
        ph.vip = !!msg.vip;
        ph.left = Number(msg.left) || 0;
        ph.total = Number(msg.total) || 0;
        ph.held = !!msg.held;
        ph.leftAt = Date.now();
        ph.room = typeof msg.room === 'string' ? msg.room : '';
        renderPhone();
        // (the way in changed under an open door: it is opened again for the new one)
        if (door.open) { if (door.room !== ph.room) closeDoor(); else renderDoor(); }
        break;
      case 'no': refused(msg.why); break;
      case 'bye': refused(msg.why); break;
      case 'offer':
        door.url = msg.url;
        renderDoor();
        break;
      case 'relayed':
        doorNote(msg.ok ? t('doorIn') : t(DOOR_WHY[msg.why] || 'doorOld'), msg.ok ? 'good' : 'bad');
        break;
      default: break;
    }
  }

  // What its player does, for the film on show.
  function act(type, more) {
    if (!ph.link || !ph.v) return;
    ph.link.send(Object.assign({ t: type, film: ph.v.film }, more || {}));
  }

  function renderPhone() {
    const v = ph.v;
    if (!v || ph.gone || ph.lost) return;
    if (wordsOf !== music()) applyWords();
    const me = v.me;
    if (!me) return;
    byId('pm-ph-dot').style.setProperty('--c', me.color);
    byId('pm-ph-name').textContent = me.name;
    const info = byId('pm-ph-info');
    info.textContent = '';
    if (v.phase !== 'lobby') {
      info.append(el('span', { class: 'pm-ph-count', 'aria-label': filmsText(me.line.length) },
        el('b', { text: String(me.line.length) }), el('span', { text: '/' + v.goal })));
      if (v.tickets) info.append(el('span', { class: 'pm-ph-tickets', 'aria-label': ticketsText(me.tickets) }, ticketIcon(), el('span', { text: String(me.tickets) })));
    }
    if (!me.name || ph.editing) {
      if (ph.screen !== 'profile') {
        byId('pm-ph-nameinput').value = me.name || ph.me.name || '';
        show('profile');
      }
      return;
    }
    if (me.name !== ph.me.name) { ph.me.name = me.name; savePhone(); }
    if (v.phase === 'lobby') { show('wait'); renderWait(); releaseWake(); return; }
    keepAwake();
    if (v.phase === 'over') { show('over'); renderPhOver(); return; }
    show('play');
    renderPlay();
  }

  function renderWait() {
    const v = ph.v;
    byId('pm-ph-waittext').textContent = t(ph.vip ? 'waitTextVip' : 'waitText');
    const list = byId('pm-ph-plist');
    list.textContent = '';
    for (const p of v.players) {
      list.append(el('li', { class: p.name ? '' : 'pm-unnamed' }, dot(p.color), el('span', { text: p.name || t('noName') })));
    }
    const start = byId('pm-ph-start');
    start.hidden = !ph.vip;
    start.disabled = !v.players.every((p) => p.name);
  }

  function chips(line) {
    const box = el('span', { class: 'pm-ph-years' });
    for (const c of line) box.append(el('span', { class: 'pm-ph-yearchip', title: c.t || null, text: String(c.y) }));
    return box;
  }

  function renderPlay() {
    const v = ph.v;
    const c = v.cur;
    if (!c) return;
    const me = v.me;
    const names = namesOf(v);
    const who = names[c.who] || { name: '…', color: '#888' };
    const mine = c.who === me.id;
    const res = c.result;
    const base = lineBefore(c);
    let head = '';
    let lead = '';
    let mood = '';
    if (v.phase === 'watch') {
      head = mine ? t('phMyTurn') : t('phOther', { own: own(who.name) });
      lead = mine ? t('phMyLead') : t('phOtherLead');
    } else if (v.phase === 'doubt') {
      const where = whereText(base, c.slot);
      if (mine) { head = t('phPlaced'); lead = t('phPlacedLead'); } else if (c.mayDoubt) {
        head = t('phDoubt');
        lead = t('phDoubtLead', { name: who.name, where });
      } else {
        head = t('phDoubtWait');
        lead = t('phDoubtWaitLead', { name: who.name, where });
      }
    } else if (res) {
      const taker = res.taker && names[res.taker];
      const parts = [];
      if (mine) {
        head = res.right ? t('phRight') : t('phWrong');
        mood = res.right ? 'good' : 'bad';
        parts.push(res.right ? t('phRightLead') : t('phWrongLead', { where: whereText(base, res.at) }));
        if (taker) parts.push(t('phTakenOther', { taker: taker.name }));
        if (res.ticket) parts.push(t('phExact'));
      } else {
        head = res.right ? t('phOtherRight', { name: who.name }) : t('phOtherWrong', { name: who.name });
        if (res.taker === me.id) { parts.push(t('phTakenMe')); mood = 'good'; } else if (taker) parts.push(t('phTakenOther', { taker: taker.name }));
        else if (!res.right) parts.push(t('phNoOne'));
        if (res.ticket) parts.push(t('leadExact', { name: who.name }));
      }
      lead = parts.join(' ');
    }
    byId('pm-ph-playh').textContent = head;
    const leadEl = byId('pm-ph-playlead');
    if (leadEl.textContent !== lead) leadEl.textContent = lead;
    const play = document.querySelector('.pm-ph-play');
    play.dataset.phase = v.phase;
    play.dataset.mood = mood;
    play.dataset.mine = String(mine);
    // the answer
    const ans = byId('pm-ph-answer');
    ans.hidden = !res;
    if (res) {
      byId('pm-ph-answer-year').textContent = String(res.card.y);
      const sv = lang === 'sv' && res.card.sv && res.card.sv !== res.card.t ? ` (${res.card.sv})` : '';
      byId('pm-ph-answer-title').textContent = (res.card.by ? res.card.by + ': ' : '') + (res.card.t || '') + sv;
    }
    // the line of the player on turn
    const placing = v.phase === 'watch' && mine && !c.locked;
    const doubting = v.phase === 'doubt' && c.mayDoubt;
    if (ph.selFilm !== v.film) { ph.sel = null; ph.selFilm = v.film; }
    if (ph.dselFilm !== v.film) { ph.dsel = null; ph.dselFilm = v.film; }
    if (!doubting) ph.dsel = null;
    else if (ph.dsel != null && !c.free.includes(ph.dsel)) ph.dsel = null;   // someone else got there first
    byId('pm-ph-lineh').textContent = mine ? t('yourLine') : t('lineOf', { own: own(who.name) });
    drawLine(byId('pm-ph-line'), v, {
      names,
      sel: placing && ph.sel != null ? ph.sel : null,
      dsel: doubting ? ph.dsel : null,
      can: (i) => placing || (doubting && c.free.includes(i)),
      press: (i) => {
        if (placing) {
          ph.sel = i;
          act('pick', { slot: i });
        } else ph.dsel = ph.dsel === i ? null : i;
        renderPlay();
      },
    });
    byId('pm-ph-line').dataset.live = String(placing || doubting);
    // the player's own line, when the one above is someone else's
    const mineH = byId('pm-ph-mineh');
    const mineBox = byId('pm-ph-mine');
    mineH.hidden = mine;
    mineBox.hidden = mine;
    if (!mine) {
      mineH.textContent = t('yourLine');
      mineBox.textContent = '';
      mineBox.append(chips(me.line));
    }
    // what can be pressed
    const year = byId('pm-ph-year');
    if (ph.yearFor !== v.film) { ph.yearFor = v.film; year.value = ''; }
    byId('pm-ph-yearbox').hidden = !(placing && v.tickets);
    const swap = byId('pm-ph-swap');
    swap.hidden = !(placing && v.tickets);
    swap.disabled = !c.canSwap;
    swap.textContent = t('swap');
    const lock = byId('pm-ph-lock');
    lock.hidden = !placing;
    lock.disabled = (ph.sel != null ? ph.sel : c.slot) == null;
    byId('pm-ph-pass').hidden = !doubting;
    const dbtn = byId('pm-ph-doubt');
    dbtn.hidden = !doubting;
    dbtn.disabled = ph.dsel == null;
    dbtn.textContent = t('doubtBtn');
    byId('pm-ph-next').hidden = v.phase !== 'reveal';
    // the time left to doubt
    const clock = byId('pm-ph-clock');
    clock.hidden = v.phase !== 'doubt';
    clearInterval(ph.clock);
    ph.clock = null;
    if (v.phase === 'doubt') {
      const tick = () => {
        const left = ph.held ? ph.left : ph.left - (Date.now() - ph.leftAt);
        const share = ph.total ? Math.max(0, Math.min(1, left / ph.total)) : 0;
        byId('pm-ph-clock-fill').style.width = (share * 100).toFixed(1) + '%';
      };
      tick();
      ph.clock = setInterval(tick, 100);
    }
  }

  function renderPhOver() {
    const v = ph.v;
    const me = v.me;
    const won = v.winners.includes(me.id);
    const names = v.winners.map((id) => (v.players.find((p) => p.id === id) || {}).name || '…');
    byId('pm-ph-overh').textContent = v.players.length === 1 ? t('overSolo', { n: me.line.length })
      : names.length === 1 ? t('overWin', { name: names[0] }) : t('overShared', { names: listText(names) });
    byId('pm-ph-overbig').textContent = filmsText(me.line.length);
    document.querySelector('.pm-ph-screen[data-screen="over"]').dataset.won = String(won);
    const list = byId('pm-ph-standings');
    list.textContent = '';
    const ranked = v.players.slice().sort((a, b) => b.count - a.count);
    for (const p of ranked) {
      list.append(el('li', { class: (v.winners.includes(p.id) ? 'is-winner' : '') + (p.id === me.id ? ' is-me' : '') },
        dot(p.color), el('span', { class: 'pm-ph-st-name', text: p.name }), el('span', { class: 'pm-ph-st-count', text: String(p.count) })));
    }
    byId('pm-ph-again').hidden = !ph.vip;
  }

  /* ── A phone that lets others in ─────────────────────────────────────── */

  const DOOR_WHY = { 'too old': 'doorOld', taken: 'doorTaken', 'another room': 'doorOther', 'no contact': 'doorNoContact', refused: 'doorNoContact' };

  function openDoor() {
    if (door.open || !ph.link || ph.lost || !ph.v) return;
    door.open = true;
    door.note = '';
    door.kind = '';
    door.last = '';
    door.room = ph.room;
    byId('pm-door').showModal();
    renderDoor();
    // by the room's code: the code and its letters, with nothing to ask for and nothing to read
    if (door.room) return;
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
    door.room = '';
    const d = byId('pm-door');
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
    if (!door.reader) door.reader = new Reader(byId('pm-door-video'), { facing: 'environment', onText: doorRead });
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
    if (!door.open) return;
    const room = door.room;
    const url = room ? joinBase() + '#r=' + room : door.url;
    const box = byId('pm-door-qr');
    if (!url) {
      box.textContent = '';
      box.dataset.url = '';
    } else if (box.dataset.url !== url) {
      box.innerHTML = CY_QR.svg(CY_QR.encode(url, { level: 'M' }), { border: 3, label: t('doorStep1') });
      box.dataset.url = url;
    }
    byId('pm-door-body').dataset.way = room ? 'room' : 'direct';
    byId('pm-door-camstep').hidden = !!room;
    byId('pm-door-codestep').hidden = !room;
    if (room) {
      orGoTo(byId('pm-door-codetext'), 'doorRoom');
      byId('pm-door-code').textContent = room;
      return;
    }
    const cam = door.cam;
    byId('pm-door-camview').hidden = cam !== 'on' && cam !== 'starting';
    byId('pm-door-camon').hidden = cam === 'on' || cam === 'starting';
    const n = byId('pm-door-note');
    n.textContent = door.note || (!door.url ? t('doorWait') : cam === 'on' ? t('doorReady') : cam === 'starting' ? t('camStarting') : t('camWhy'));
    n.dataset.kind = door.note ? door.kind : '';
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
    byId('pm-ph-copy').addEventListener('click', () => {
      copyLink(ph.answerLink, byId('pm-ph-linktext'), (ok) => {
        ph.copied = true;
        connNote(t(ok ? 'copied' : 'copyFailed'));
      });
    });
    byId('pm-ph-send').addEventListener('click', () => sendLink());
    byId('pm-ph-nameform').addEventListener('submit', (e) => {
      e.preventDefault();
      const n = G.cleanName(byId('pm-ph-nameinput').value);
      if (!n) { byId('pm-ph-nameinput').focus(); return; }
      ph.me.name = n;
      ph.editing = false;
      savePhone();
      if (ph.link) ph.link.send({ t: 'name', name: n });
      // shown at once: the game's word for it follows
      if (ph.v && ph.v.me) { ph.v.me.name = n; renderPhone(); }
    });
    byId('pm-ph-edit').addEventListener('click', () => {
      ph.editing = true;
      renderPhone();
      byId('pm-ph-nameinput').focus();
    });
    byId('pm-ph-help').addEventListener('click', () => openHelp());
    byId('pm-ph-start').addEventListener('click', () => { if (ph.link) ph.link.send({ t: 'start' }); });
    byId('pm-ph-again').addEventListener('click', () => { if (ph.link) ph.link.send({ t: 'again' }); });
    byId('pm-ph-door').addEventListener('click', () => openDoor());
    byId('pm-ph-doorbtn').addEventListener('click', () => openDoor());
    byId('pm-door-camon').addEventListener('click', () => doorCam());
    byId('pm-ph-retry').addEventListener('click', () => location.reload());
    byId('pm-ph-codeform').addEventListener('submit', (e) => {
      e.preventDefault();
      joinTyped(byId('pm-ph-code'), byId('pm-ph-codenote'));
    });
    // (this device is to be the big screen after all: the page without a code)
    byId('pm-ph-codebig').addEventListener('click', () => {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
      location.reload();
    });
    byId('pm-ph-lock').addEventListener('click', () => {
      const v = ph.v;
      if (!v || !v.cur) return;
      // the place is said again with the press: the first telling may still be on its way
      if (ph.sel != null) act('pick', { slot: ph.sel });
      const y = byId('pm-ph-year').value;
      if (v.tickets) act('guess', { year: /^\d{4}$/.test(y) ? Number(y) : null });
      act('lock');
    });
    byId('pm-ph-swap').addEventListener('click', () => act('swap'));
    byId('pm-ph-pass').addEventListener('click', () => act('pass'));
    byId('pm-ph-doubt').addEventListener('click', () => { if (ph.dsel != null) act('doubt', { slot: ph.dsel }); });
    byId('pm-ph-next').addEventListener('click', () => act('next'));
    byId('pm-ph-year').addEventListener('input', (e) => {
      const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
      if (digits !== e.target.value) e.target.value = digits;
      act('guess', { year: digits.length === 4 ? Number(digits) : null });
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && ph.v && ph.v.phase !== 'lobby' && !ph.lost && !ph.gone) keepAwake();
    });
  }

  /* ── A phone's link opened in a browser ──────────────────────────────── */

  // A phone's link opened in a browser (premiar.html#a=...): its handshake
  // is handed to the game's tab in the same browser, which says what
  // became of it. With no game there, the link is shown, to be taken to
  // the browser that has one.
  const PASS_WHY = { 'too old': 'passOld', taken: 'passTaken', 'no contact': 'passNoContact', refused: 'passNoContact' };

  function startPass() {
    byId('pm-tv').hidden = true;
    byId('pm-ph').hidden = false;
    const c = N.carried(location.hash);
    if (!c || c.info.kind !== 'a') { show('bad'); return; }
    show('pass');
    const note = byId('pm-ph-passnote');
    const tell = (key, kind) => {
      note.setAttribute('data-t', key);
      note.textContent = t(key);
      note.dataset.kind = kind || '';
    };
    const noGame = () => {
      tell('passNoGame', 'bad');
      const link = joinBase() + '#a=' + c.packed;
      const field = byId('pm-ph-passlink');
      field.value = link;
      field.hidden = false;
      const copy = byId('pm-ph-passcopy');
      copy.hidden = false;
      copy.addEventListener('click', () => copyLink(link, field, () => { field.hidden = false; }));
    };
    tell('passSending');
    if (typeof BroadcastChannel === 'undefined') { noGame(); return; }
    const bc = new BroadcastChannel('premiar');
    let heard = false;
    bc.onmessage = (e) => {
      const d = e.data;
      if (!d || d.text !== c.packed) return;
      if (d.t === 'taking') {
        if (!heard) tell('passTaking');
        heard = true;
      } else if (d.t === 'took' && d.why !== 'again') {
        heard = true;
        tell(d.ok ? 'passDone' : PASS_WHY[d.why] || 'passOld', d.ok ? 'good' : 'bad');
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

  /* ── The start ───────────────────────────────────────────────────────── */

  function init() {
    applyWords();
    const h = location.hash;
    if (/^#[jr]=/.test(h)) role = 'phone';
    else if (/^#a=/.test(h)) role = 'pass';
    else role = 'tv';
    root.classList.toggle('pm-phone', role !== 'tv');
    if (role === 'phone') startPhone();
    else if (role === 'pass') startPass();
    else startTv();
    // another code scanned into the same tab changes only what follows the
    // # of the address: the page is opened anew for it, unless it runs a game
    window.addEventListener('hashchange', () => {
      if (role !== 'tv' && /^#[jar]=/.test(location.hash)) location.reload();
    });
  }

  /* ── For the tests ───────────────────────────────────────────────────── */

  function inspect() {
    if (role !== 'tv') {
      return {
        role,
        screen: ph.screen,
        connected: !!(ph.link && ph.link.open),
        lost: ph.lost,
        gone: ph.gone,
        answer: byId('pm-ph-qr').dataset.answer || '',
        link: ph.answerLink || '',
        viaPhone: !!(ph.guest && ph.guest.door),
        pid: ph.me && ph.me.pid,
        vip: ph.vip,
        v: ph.v,
        sel: ph.sel,
        dsel: ph.dsel,
        door: { open: door.open, url: door.url, room: door.room, cam: door.cam, note: door.note, kind: door.kind },
        code: ph.code,
        room: ph.room,
        relay: ph.relay ? ph.relay.state : '',
        away: !byId('pm-ph-away').hidden,
        pass: byId('pm-ph-passnote').getAttribute('data-t') || '',
        lang,
      };
    }
    const m = tv.m;
    const c = m.cur;
    const v = video();
    return {
      role,
      phase: m.phase,
      round: m.round,
      turn: m.turn,
      order: m.order.slice(),
      film: m.film,
      shown: m.shown,
      deck: m.deck.length,
      joinUrl: tv.joinUrl,
      offer: tv.host && tv.host.current ? tv.host.current.packed : '',
      cam: tv.camState,
      camNote: tv.camNote,
      way: tv.way,
      room: tv.room,
      relay: tv.relay ? tv.relay.state : '',
      held: [...tv.held.keys()],
      links: [...tv.links.keys()],
      settings: Object.assign({}, m.settings),
      players: m.players.map((p) => ({
        id: p.id, name: p.name, kind: p.kind, color: p.color, online: p.online, tickets: p.tickets,
        line: p.line.map((x) => ({ id: x.id, y: x.y, t: x.t })),
      })),
      cur: c ? {
        who: c.who, card: c.card ? { id: c.card.id, y: c.card.y, t: c.card.t } : null, slot: c.slot, year: c.year, locked: c.locked,
        swaps: c.swaps, doubts: c.doubts.slice(), passed: c.passed.slice(), result: c.result,
      } : null,
      winners: m.winners.slice(),
      here: placeHere(),
      armed: tv.armed,
      doubtLeft: tv.doubtLeft,
      rejoin: tv.rejoin,
      recent: tv.recent.length,
      video: {
        state: film.state, id: film.id, src: v.getAttribute('src') || '', time: screen().time(), duration: screen().duration(),
        paused: v.paused, muted: v.muted, released: film.released, fails: film.fails, slow: film.slow, limit: film.id != null ? limitOf() : 0,
        pre: film.preId, kind: screen() === tube ? 'yt' : 'film', on: tube.on,
      },
      lang,
    };
  }

  const test = {
    base: null,          // the address a code leads to, instead of the page's own
    seed: null,
    cards: null,         // the films to play with, instead of the deck's
    noDetector: false,
    noPreload: false,
    noAsk: false,        // end the game without asking
    holdClock: false,    // the time to doubt stands still
    slowMs: 0,
    blockMs: 0,
    YT: null,            // stands in for YouTube's player script: an object with a Player
    read: (text) => readCode(text),
    paste: (text) => pasteCode(text),
    tv: () => tv,
    ph: () => ph,
    film: () => film,
    sync: () => afterChange(),   // after a test has changed the match by hand
    words: () => WORDS,
    songWords: () => SONG_WORDS,
    tube: () => tube,
    missed: [],          // texts asked for that do not exist
  };

  return { init, inspect, test, t };
})();
