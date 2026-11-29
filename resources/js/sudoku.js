/* ==========================================================================
   SUDOKU - THE PAGE (sudoku.html)

   Views: home, the game, the library, the daily puzzles, the techniques and
   a lesson with its practice, bringing a puzzle in from a picture or text,
   typing one in, statistics. Everything is kept in this browser
   (localStorage sudoku.v1): settings, the game in progress and the ones
   left half done, what has been solved, the daily puzzles, the training.

   The logic lives in the other sudoku-*.js files: SU_CORE (the grid and the
   exact solver), SU_LOGIC (solving as a person does), SU_TEXT (the words of
   the hints), SU_LESSONS, SU_BOARD (drawing) and SU_SCAN (reading a
   picture). The library is resources/data/sudoku (see
   scripts/gen-sudoku-library.mjs).

   For the tests: SU.inspect() tells the state; SU.test has shortcuts.
   ========================================================================== */

const SU = (() => {
  'use strict';

  const C = SU_CORE, L = SU_LOGIC, X = SU_TEXT, LS = SU_LESSONS, B = SU_BOARD;
  const $ = (id) => document.getElementById(id);
  const BIT = C.BIT, ALL = C.ALL, POP = C.POP, DIGITS = C.DIGITS;
  const DATA = './resources/data/sudoku/';

  // ── Words ────────────────────────────────────────────────────────────────

  const WORDS = {
    en: {
      sudoku: 'Sudoku', back: 'Back', pause: 'Pause', resumeTitle: 'Resume', menu: 'Game menu', help: 'Help', settings: 'Settings',
      newGame: 'New game', daily: 'Daily puzzles', library: 'Library', librarySub: '70,000 puzzles in seven levels',
      training: 'Techniques', trainingSub: 'Lessons and practice, X-Wing and beyond', import: 'From a photo', importSub: 'Camera, picture or text',
      create: 'Enter a puzzle', createSub: 'Type it in, check it, solve it', stats: 'Statistics',
      resume: 'Resume', close: 'Close', hintLesson: 'Lesson', hintMore: 'Show more', hintApply: 'Do it',
      undo: 'Undo', erase: 'Erase', notes: 'Notes', colour: 'Colour', hint: 'Hint', redo: 'Redo', fillNotes: 'Fill in notes',
      analysis: 'Solution path', pathTab: 'Path from here', allTab: 'All steps here',
      nextUnplayed: 'Next unplayed', randomNew: 'New random', print: 'Print', previous: 'Previous', next: 'Next', goTo: 'Go to',
      trainLead: 'Each lesson shows a technique on a real position. Then practise it: positions where it is the next step, or whole puzzles that need it.',
      showAnswer: 'Show the answer', check: 'Check', nextPosition: 'Next position', showPattern: 'Show the pattern', showStep: 'Show what it does',
      practise: 'Practise', playWith: 'Play a puzzle with it',
      importLead: 'Take a photo of a sudoku in a newspaper or a book, pick a picture or a screenshot, or paste the puzzle as text. The picture is read here on your device; it is never sent anywhere.',
      takePhoto: 'Take a photo', takePhotoSub: 'Opens the camera', pickPicture: 'Choose a picture', pickPictureSub: 'A photo or a screenshot',
      liveCamera: 'Live camera', liveCameraSub: 'Finds the grid as you aim', pasteText: 'Paste text', pasteTextSub: '81 digits, 0 or . for empty',
      importTip: 'Tips: hold the camera straight above the puzzle, in good light, with the whole grid in the picture. You can also drop or paste a picture anywhere on this page.',
      cancel: 'Cancel', capture: 'Capture', adjustCorners: 'Adjust the corners', rotate: 'Turn', tryAnother: 'Another picture', play: 'Play',
      cornersLead: 'Drag the four handles to the corners of the grid.', readAgain: 'Read the grid',
      createLead: 'Type the puzzle’s digits: pick a cell and a digit, or use the keyboard. The page checks as you go.',
      clearAll: 'Clear', resetStats: 'Reset statistics',
      newSameLevel: 'New game, same level', restart: 'Start again', checkBoard: 'Check the board', revealCell: 'Reveal this cell',
      placeSingles: 'Place every single', clearNotes: 'Clear all notes', showSolution: 'Show the solution', savePoint: 'Set a save point',
      backToSave: 'Back to the save point', share: 'Share the puzzle', copyText: 'Copy as text', printPuzzle: 'Print the puzzle',
      solved: 'Solved!', home: 'Home', nextPuzzle: 'Next puzzle', dropHere: 'Drop the picture to read the puzzle',
      lv1: 'Beginner', lv2: 'Easy', lv3: 'Medium', lv4: 'Hard', lv5: 'Expert', lv6: 'Master', lv7: 'Extreme',
      lvd1: 'Hidden singles, many clues', lvd2: 'Singles only', lvd3: 'Pairs, triples, locked candidates', lvd4: 'X-Wing, Swordfish, XY-Wing',
      lvd5: 'Colouring, rectangles, fins', lvd6: 'Chains and almost locked sets', lvd7: 'Forcing chains',
      continueTitle: 'Carry on', continueGo: 'Continue', progress: '{p} % done', libNo: '{level} #{n}', dailyNo: 'Daily · {date}',
      imported: 'From a picture', typedIn: 'Your puzzle', shared: 'Shared puzzle', generated: '{level} · new', practiceGame: '{level} #{n} · {tech}',
      libCount: '{n} puzzles · {s} solved', solvedOf: '{s} of {n} solved', pageInfo: '{a}–{b} of {n}',
      dailySub: 'Three new puzzles every day', dailySubStreak: 'A {n}-day streak', dailyLead: 'Three puzzles a day, the same for everyone who plays here: an easy, a hard and an expert one.',
      dailyEasy: 'Easy', dailyHard: 'Hard', dailyExpert: 'Expert', dailyDone: 'Solved in {time}', dailyStart: 'Not started', dailyGoing: 'Started',
      statsSub: '{n} solved', statsSubNone: 'Nothing solved yet',
      timeShort: 'Time', mistakes: 'Mistakes', hintsUsed: 'Hints', solvedWhat: '{name}, solved in {time}.', revealedWhat: 'The solution is filled in.',
      noHint: 'The board is complete.', loading: 'Loading…', loadFailed: 'The library could not be loaded. Check the connection and try again.',
      makeFailed: 'No puzzle came out in time; here is one from the library instead.', making: 'Making a new puzzle…',
      hintCount: 'Step {n} of 4', notesOn: 'ON', notesOff: 'OFF',
      savedPoint: 'Save point set.', noSavePoint: 'No save point yet.', backAtSave: 'Back at the save point.',
      copied: 'Copied.', copyFailed: 'Could not copy: {text}', linkCopied: 'Link copied.',
      checkOk: 'Everything on the board is right so far.', checkBad: '{n} wrong. They are marked.', checkBadOne: 'One wrong. It is marked.',
      revealPick: 'Pick an empty cell first.', singlesNone: 'No singles to place.', singlesDone: '{n} singles placed.',
      askRestart: 'Start this puzzle again?', askRestartText: 'Your digits, notes and colours go; the time starts again.',
      askSolve: 'Show the solution?', askSolveText: 'The puzzle is filled in and is not counted as solved.',
      askReset: 'Reset the statistics?', askResetText: 'Solved puzzles, times and streaks are forgotten. Games in progress stay.',
      askResetAll: 'Forget everything?', askResetAllText: 'Settings, games, statistics and training are removed from this browser.',
      yes: 'Yes', no: 'No', ok: 'OK',
      pasteTitle: 'Paste a puzzle', pasteHelp: '81 cells in reading order: digits, and 0 or . for an empty cell. Spaces, line breaks and grid lines are fine.',
      pasteBad: 'That is not 81 cells. Found {n}.', open: 'Open',
      none: 'No solution: some of the digits cannot all be right.', many: 'More than one solution. A proper sudoku has exactly one.', unique: 'One solution. {level}: {techs}.',
      tooFew: 'Keep typing: {n} digits so far.', clash: 'Two of the same digit in a row, column or box.', checking: 'Checking…', notProper: 'This puzzle has {what}; it can be shown solved, but not played.',
      showOne: 'Show a solution', practiceTask: 'Find the {tech} and do what it does.', practiceTaskPlace: 'Find the {tech} and place its digit.',
      practiceRemove: 'Pick a cell, then the digits to remove (tap again to put one back). Then Check.', practicePlace: 'Pick the cell and its digit. Then Check.',
      practiceGood: 'Right! That is the {tech}.', practiceGoodMore: 'Right so far: there is more it removes.', practiceWrongElim: '{c} can still be {d}: this {tech} does not remove it.',
      practiceWrongPlace: 'Not that one: look for a {tech}.', practiceNothing: 'Remove or place something first.', practiceDone: '{n} found without help',
      practiceNone: 'No position for this technique was found.', lessonNoExample: 'The example is loading…',
      lessonExample: 'In the position on the left, a {tech} is the next step.', lessonSteps: 'Use “Show the pattern” to see it, step by step.',
      mastered: 'mastered', sumNeeds: 'Needs: {list}.', sumLevel: 'Level: {level}.', sumSteps: '{n} steps', allNone: 'No steps: the board is complete.',
      allCount: '{n} steps found', previewBack: 'Back to my game', stepPlace: '{cell} = {d}', stepElim: '−{list}',
      scanReading: 'Reading the picture…', scanNoGrid: 'No sudoku grid was found in the picture. Try another, or adjust the corners by hand.',
      scanRead: '{n} digits read. Tap a cell to correct it; cells the reader was unsure of are marked.', scanCheck: 'Check the digits against the picture.',
      scanTidied: '{n} doubtful digits were left out, as they made the puzzle impossible: each shows small in its cell. Tap the cell and the digit to put one back.',
      scanTidiedOne: 'One doubtful digit was left out, as it made the puzzle impossible: it shows small in its cell. Tap the cell and the digit to put it back.',
      scanUnique: 'One solution: ready to play.', scanNone: 'No solution: some digit is read wrong. Compare with the picture.', scanMany: 'More than one solution: a digit may be missing.',
      cameraNo: 'The camera is not available here. Take a photo instead.', cameraAim: 'Aim at the sudoku: the whole grid, straight on.', cameraFound: 'Grid found: hold still…',
      photoCaption: 'The grid as read', modelLoading: 'Loading the digit reader…',
      setLang: 'Language', setMistakes: 'Mistakes', setMistakesHelp: 'Wrong digits are known from the solution; clashes are the same digit twice in a row, column or box.',
      mistakesShow: 'Show at once', mistakesClash: 'Clashes only', mistakesNever: 'Never',
      setHelpers: 'Helpers', setPeers: 'Light up the row, column and box', setSame: 'Light up the same digit', setAutoNotes: 'Remove notes when a digit is placed',
      setCounts: 'Show how many of each digit are left', setTimer: 'Show the timer', setCoords: 'Number the rows and columns', setCelebrate: 'Light up a finished row, column or box',
      setNotesStart: 'Notes at the start', notesEmpty: 'Empty', notesAll: 'All candidates', setHints: 'Hints', hintsSteps: 'Step by step', hintsAll: 'The whole step at once',
      setData: 'Data', resetAll: 'Forget everything', theme: 'Theme', themeHelp: 'Light and dark follow the site’s switch.',
      wordsCell: 'Row {r}, column {c}', wordsEmpty: 'empty', wordsGiven: 'given', wordsNotes: 'notes {list}',
      printWhat: 'What', printThis: 'This puzzle', printLib: 'From the library', printLevel: 'Level', printPer: 'Puzzles a page', printPages: 'Pages',
      printSolutions: 'Add the solutions', printGo: 'Print', printFooter: 'kvotab.se/sudoku', solution: 'Solution',
      streak: 'Daily streak', bestStreak: 'Best streak', totalSolved: 'Solved', totalTime: 'Time played', perLevel: 'Level', played: 'Played', best: 'Best',
      average: 'Average', noHints: 'No hints', lessonsDone: 'Techniques practised',
      levelUnknown: 'Unknown', solvedToast: 'Solved in {time}!', unitDone: '', newPuzzle: 'New puzzle', puzzleNo: 'Puzzle {n}', whatNone: 'no solution', whatMany: 'more than one solution',
      mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun',
    },
    sv: {
      sudoku: 'Sudoku', back: 'Tillbaka', pause: 'Pausa', resumeTitle: 'Fortsätt', menu: 'Spelmeny', help: 'Hjälp', settings: 'Inställningar',
      newGame: 'Nytt spel', daily: 'Dagens pussel', library: 'Bibliotek', librarySub: '70 000 pussel i sju nivåer',
      training: 'Tekniker', trainingSub: 'Lektioner och träning, X-Wing och mer', import: 'Från ett foto', importSub: 'Kamera, bild eller text',
      create: 'Skriv in ett pussel', createSub: 'Skriv in, kontrollera, lös', stats: 'Statistik',
      resume: 'Fortsätt', close: 'Stäng', hintLesson: 'Lektion', hintMore: 'Visa mer', hintApply: 'Gör det',
      undo: 'Ångra', erase: 'Sudda', notes: 'Anteckna', colour: 'Färg', hint: 'Ledtråd', redo: 'Gör om', fillNotes: 'Fyll i anteckningar',
      analysis: 'Lösningsväg', pathTab: 'Vägen härifrån', allTab: 'Alla steg här',
      nextUnplayed: 'Nästa ospelade', randomNew: 'Nytt slumpat', print: 'Skriv ut', previous: 'Föregående', next: 'Nästa', goTo: 'Gå till',
      trainLead: 'Varje lektion visar en teknik på en riktig ställning. Öva den sedan: ställningar där den är nästa steg, eller hela pussel som behöver den.',
      showAnswer: 'Visa svaret', check: 'Kontrollera', nextPosition: 'Nästa ställning', showPattern: 'Visa mönstret', showStep: 'Visa vad det gör',
      practise: 'Öva', playWith: 'Spela ett pussel med den',
      importLead: 'Fotografera ett sudoku i en tidning eller en bok, välj en bild eller en skärmbild, eller klistra in pusslet som text. Bilden läses här på din enhet; den skickas aldrig någonstans.',
      takePhoto: 'Ta ett foto', takePhotoSub: 'Öppnar kameran', pickPicture: 'Välj en bild', pickPictureSub: 'Ett foto eller en skärmbild',
      liveCamera: 'Kamera direkt', liveCameraSub: 'Hittar rutnätet medan du siktar', pasteText: 'Klistra in text', pasteTextSub: '81 siffror, 0 eller . för tom',
      importTip: 'Tips: håll kameran rakt ovanför pusslet, i bra ljus, med hela rutnätet i bilden. Du kan också släppa eller klistra in en bild var som helst på sidan.',
      cancel: 'Avbryt', capture: 'Ta bild', adjustCorners: 'Justera hörnen', rotate: 'Vrid', tryAnother: 'En annan bild', play: 'Spela',
      cornersLead: 'Dra de fyra handtagen till rutnätets hörn.', readAgain: 'Läs rutnätet',
      createLead: 'Skriv in pusslets siffror: välj en ruta och en siffra, eller använd tangentbordet. Sidan kontrollerar medan du skriver.',
      clearAll: 'Rensa', resetStats: 'Nollställ statistiken',
      newSameLevel: 'Nytt spel, samma nivå', restart: 'Börja om', checkBoard: 'Kontrollera brädet', revealCell: 'Visa den här rutan',
      placeSingles: 'Fyll i alla singlar', clearNotes: 'Sudda alla anteckningar', showSolution: 'Visa lösningen', savePoint: 'Spara en punkt',
      backToSave: 'Tillbaka till sparpunkten', share: 'Dela pusslet', copyText: 'Kopiera som text', printPuzzle: 'Skriv ut pusslet',
      solved: 'Löst!', home: 'Start', nextPuzzle: 'Nästa pussel', dropHere: 'Släpp bilden för att läsa pusslet',
      lv1: 'Nybörjare', lv2: 'Lätt', lv3: 'Medel', lv4: 'Svår', lv5: 'Expert', lv6: 'Mästare', lv7: 'Extrem',
      lvd1: 'Gömda singlar, många ledtrådar', lvd2: 'Bara singlar', lvd3: 'Par, tripplar, låsta kandidater', lvd4: 'X-Wing, Swordfish, XY-Wing',
      lvd5: 'Färgning, rektanglar, fenor', lvd6: 'Kedjor och nästan låsta grupper', lvd7: 'Tvingande kedjor',
      continueTitle: 'Fortsätt där du var', continueGo: 'Fortsätt', progress: '{p} % klart', libNo: '{level} nr {n}', dailyNo: 'Dagens · {date}',
      imported: 'Från en bild', typedIn: 'Ditt pussel', shared: 'Delat pussel', generated: '{level} · nytt', practiceGame: '{level} nr {n} · {tech}',
      libCount: '{n} pussel · {s} lösta', solvedOf: '{s} av {n} lösta', pageInfo: '{a}–{b} av {n}',
      dailySub: 'Tre nya pussel varje dag', dailySubStreak: '{n} dagar i rad', dailyLead: 'Tre pussel om dagen, samma för alla som spelar här: ett lätt, ett svårt och ett för experter.',
      dailyEasy: 'Lätt', dailyHard: 'Svår', dailyExpert: 'Expert', dailyDone: 'Löst på {time}', dailyStart: 'Inte påbörjat', dailyGoing: 'Påbörjat',
      statsSub: '{n} lösta', statsSubNone: 'Inget löst än',
      timeShort: 'Tid', mistakes: 'Misstag', hintsUsed: 'Ledtrådar', solvedWhat: '{name}, löst på {time}.', revealedWhat: 'Lösningen är ifylld.',
      noHint: 'Brädet är fullt.', loading: 'Laddar…', loadFailed: 'Biblioteket kunde inte laddas. Kontrollera anslutningen och försök igen.',
      makeFailed: 'Inget pussel blev klart i tid; här är ett ur biblioteket i stället.', making: 'Gör ett nytt pussel…',
      hintCount: 'Steg {n} av 4', notesOn: 'PÅ', notesOff: 'AV',
      savedPoint: 'Sparpunkten är satt.', noSavePoint: 'Ingen sparpunkt än.', backAtSave: 'Tillbaka vid sparpunkten.',
      copied: 'Kopierat.', copyFailed: 'Kunde inte kopiera: {text}', linkCopied: 'Länken är kopierad.',
      checkOk: 'Allt på brädet stämmer hittills.', checkBad: '{n} fel. De är markerade.', checkBadOne: 'Ett fel. Det är markerat.',
      revealPick: 'Välj en tom ruta först.', singlesNone: 'Inga singlar att fylla i.', singlesDone: '{n} singlar ifyllda.',
      askRestart: 'Börja om pusslet?', askRestartText: 'Dina siffror, anteckningar och färger försvinner; tiden börjar om.',
      askSolve: 'Visa lösningen?', askSolveText: 'Pusslet fylls i och räknas inte som löst.',
      askReset: 'Nollställ statistiken?', askResetText: 'Lösta pussel, tider och svit glöms. Påbörjade spel finns kvar.',
      askResetAll: 'Glöm allt?', askResetAllText: 'Inställningar, spel, statistik och träning tas bort ur den här webbläsaren.',
      yes: 'Ja', no: 'Nej', ok: 'OK',
      pasteTitle: 'Klistra in ett pussel', pasteHelp: '81 rutor i läsordning: siffror, och 0 eller . för en tom ruta. Mellanslag, radbrytningar och rutnätslinjer går bra.',
      pasteBad: 'Det är inte 81 rutor. Hittade {n}.', open: 'Öppna',
      none: 'Ingen lösning: några av siffrorna kan inte alla stämma.', many: 'Mer än en lösning. Ett riktigt sudoku har exakt en.', unique: 'En lösning. {level}: {techs}.',
      tooFew: 'Fortsätt skriva: {n} siffror hittills.', clash: 'Två likadana siffror i en rad, kolumn eller box.', checking: 'Kontrollerar…', notProper: 'Pusslet har {what}; det kan visas löst men inte spelas.',
      showOne: 'Visa en lösning', practiceTask: 'Hitta ${tech} och gör det den gör.', practiceTaskPlace: 'Hitta ${tech} och ställ ut dess siffra.',
      practiceRemove: 'Välj en ruta och sedan siffrorna som ska bort (tryck igen för att lägga tillbaka). Kontrollera sedan.', practicePlace: 'Välj rutan och dess siffra. Kontrollera sedan.',
      practiceGood: 'Rätt! Det är {tech}.', practiceGoodMore: 'Rätt hittills: den tar bort mer.', practiceWrongElim: '{c} kan fortfarande vara {d}: den här tekniken tar inte bort den.',
      practiceWrongPlace: 'Inte den: leta efter {tech}.', practiceNothing: 'Ta bort eller ställ ut något först.', practiceDone: '{n} hittade utan hjälp',
      practiceNone: 'Ingen ställning för tekniken hittades.', lessonNoExample: 'Exemplet laddas…',
      lessonExample: 'I ställningen till vänster är {tech} nästa steg.', lessonSteps: 'Använd ”Visa mönstret” för att se det, steg för steg.',
      mastered: 'klar', sumNeeds: 'Behöver: {list}.', sumLevel: 'Nivå: {level}.', sumSteps: '{n} steg', allNone: 'Inga steg: brädet är fullt.',
      allCount: '{n} steg hittade', previewBack: 'Tillbaka till mitt spel', stepPlace: '{cell} = {d}', stepElim: '−{list}',
      scanReading: 'Läser bilden…', scanNoGrid: 'Inget sudokurutnät hittades i bilden. Prova en annan, eller justera hörnen för hand.',
      scanRead: '{n} siffror lästa. Tryck på en ruta för att rätta; rutor som läsaren var osäker på är markerade.', scanCheck: 'Jämför siffrorna med bilden.',
      scanTidied: '{n} osäkra siffror togs bort, eftersom pusslet inte gick att lösa med dem: var och en syns liten i sin ruta. Tryck på rutan och siffran för att sätta tillbaka en.',
      scanTidiedOne: 'En osäker siffra togs bort, eftersom pusslet inte gick att lösa med den: den syns liten i sin ruta. Tryck på rutan och siffran för att sätta tillbaka den.',
      scanUnique: 'En lösning: klart att spela.', scanNone: 'Ingen lösning: någon siffra är fel läst. Jämför med bilden.', scanMany: 'Mer än en lösning: en siffra kan saknas.',
      cameraNo: 'Kameran går inte att använda här. Ta ett foto i stället.', cameraAim: 'Sikta på pusslet: hela rutnätet, rakt framifrån.', cameraFound: 'Rutnätet hittat: håll still…',
      photoCaption: 'Rutnätet som det lästes', modelLoading: 'Laddar sifferläsaren…',
      setLang: 'Språk', setMistakes: 'Misstag', setMistakesHelp: 'Fel siffror känns igen från lösningen; krockar är samma siffra två gånger i en rad, kolumn eller box.',
      mistakesShow: 'Visa direkt', mistakesClash: 'Bara krockar', mistakesNever: 'Aldrig',
      setHelpers: 'Hjälp på brädet', setPeers: 'Lys upp rad, kolumn och box', setSame: 'Lys upp samma siffra', setAutoNotes: 'Ta bort anteckningar när en siffra ställs ut',
      setCounts: 'Visa hur många av varje siffra som är kvar', setTimer: 'Visa tiden', setCoords: 'Numrera rader och kolumner', setCelebrate: 'Lys upp en fylld rad, kolumn eller box',
      setNotesStart: 'Anteckningar från start', notesEmpty: 'Tomma', notesAll: 'Alla kandidater', setHints: 'Ledtrådar', hintsSteps: 'Steg för steg', hintsAll: 'Hela steget direkt',
      setData: 'Data', resetAll: 'Glöm allt', theme: 'Tema', themeHelp: 'Ljust och mörkt följer webbplatsens knapp.',
      wordsCell: 'Rad {r}, kolumn {c}', wordsEmpty: 'tom', wordsGiven: 'given', wordsNotes: 'anteckningar {list}',
      printWhat: 'Vad', printThis: 'Det här pusslet', printLib: 'Ur biblioteket', printLevel: 'Nivå', printPer: 'Pussel per sida', printPages: 'Sidor',
      printSolutions: 'Lägg till lösningarna', printGo: 'Skriv ut', printFooter: 'kvotab.se/sudoku', solution: 'Lösning',
      streak: 'Dagar i rad', bestStreak: 'Längsta svit', totalSolved: 'Lösta', totalTime: 'Speltid', perLevel: 'Nivå', played: 'Spelade', best: 'Bäst',
      average: 'Snitt', noHints: 'Utan ledtrådar', lessonsDone: 'Övade tekniker',
      levelUnknown: 'Okänd', solvedToast: 'Löst på {time}!', unitDone: '', newPuzzle: 'Nytt pussel', puzzleNo: 'Pussel {n}', whatNone: 'ingen lösning', whatMany: 'mer än en lösning',
      mon: 'mån', tue: 'tis', wed: 'ons', thu: 'tor', fri: 'fre', sat: 'lör', sun: 'sön',
    },
  };
  let lang = 'en';
  function t(key, vars) {
    let s = (WORDS[lang] && WORDS[lang][key]);
    if (s === undefined) s = WORDS.en[key];
    if (s === undefined) return key;
    if (vars) s = s.replace(/\$?\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : ''));
    return s;
  }
  const levelName = (lv) => (lv >= 1 && lv <= 7 ? t('lv' + lv) : t('levelUnknown'));
  const techName = (id, step) => X.name(id, lang, step);

  // ── Icons ────────────────────────────────────────────────────────────────

  const P = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const ICONS = {
    back: P('<path d="M15 5l-7 7 7 7"/>'),
    left: P('<path d="M15 5l-7 7 7 7"/>'),
    right: P('<path d="M9 5l7 7-7 7"/>'),
    pause: P('<path d="M9 6v12M15 6v12"/>'),
    play: P('<path d="M8 5.5v13l10-6.5z"/>'),
    more: P('<circle cx="5.5" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="18.5" cy="12" r="1.2" fill="currentColor"/>'),
    help: P('<circle cx="12" cy="12" r="9"/><path d="M9.4 9.3a2.7 2.7 0 0 1 5.2.9c0 1.8-2.6 2.2-2.6 3.9"/><path d="M12 17.3v.1"/>'),
    settings: P('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
    close: P('<path d="M6 6l12 12M18 6L6 18"/>'),
    undo: P('<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
    redo: P('<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>'),
    erase: P('<path d="M20 20H9.5"/><path d="M4.5 15.5l9-9a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L11 19H8.5z"/><path d="M9 11l5 5"/>'),
    pencil: P('<path d="M4 20l1.2-4.8L16 4.4a2 2 0 0 1 2.8 0l.8.8a2 2 0 0 1 0 2.8L8.8 18.8z"/><path d="M14 6.5l3.5 3.5"/>'),
    palette: P('<path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.7-.9 1.7-1.8 0-.5-.2-.9-.5-1.2-.3-.4-.5-.8-.5-1.3 0-1 .8-1.7 1.8-1.7H16a5 5 0 0 0 5-5c0-3.9-4-7-9-7z"/><circle cx="7.5" cy="11" r="1.1" fill="currentColor"/><circle cx="10.5" cy="7" r="1.1" fill="currentColor"/><circle cx="15" cy="7.5" r="1.1" fill="currentColor"/>'),
    bulb: P('<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/>'),
    calendar: P('<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
    grid: P('<rect x="3.5" y="3.5" width="17" height="17" rx="2"/><path d="M9.2 3.5v17M14.8 3.5v17M3.5 9.2h17M3.5 14.8h17"/>'),
    cap: P('<path d="M2.5 9.5L12 5l9.5 4.5L12 14z"/><path d="M6.5 11.5v4.3c1.5 1.5 3.5 2.2 5.5 2.2s4-.7 5.5-2.2v-4.3"/><path d="M21.5 9.5v5"/>'),
    camera: P('<path d="M4 8h3l1.6-2.4h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.6"/>'),
    edit: P('<rect x="3.5" y="3.5" width="17" height="17" rx="2.5"/><path d="M8 16l.6-2.6 5.8-5.8a1.4 1.4 0 0 1 2 2l-5.8 5.8z"/>'),
    chart: P('<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>'),
    print: P('<path d="M7 9V3.5h10V9"/><rect x="3.5" y="9" width="17" height="8" rx="2"/><path d="M7 14h10v6.5H7z"/>'),
    refresh: P('<path d="M20 11a8 8 0 0 0-14.6-4.4L4 8"/><path d="M4 3.5V8h4.5"/><path d="M4 13a8 8 0 0 0 14.6 4.4L20 16"/><path d="M20 20.5V16h-4.5"/>'),
    restart: P('<path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5"/><path d="M4 3.5v5h5"/>'),
    check: P('<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.6 2.6L16.5 9"/>'),
    eye: P('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>'),
    bolt: P('<path d="M13 2.5L5 13.5h6L10 21.5l8-11h-6z"/>'),
    flag: P('<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>'),
    bookmark: P('<path d="M6 3.5h12v17l-6-4-6 4z"/>'),
    bookmarkBack: P('<path d="M6 3.5h12v17l-6-4-6 4z"/><path d="M14 9.5h-4l1.5-1.5M10 9.5l1.5 1.5"/>'),
    share: P('<path d="M12 3v12M7.5 7.5L12 3l4.5 4.5"/><path d="M5 12v7a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-7"/>'),
    copy: P('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>'),
    image: P('<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 16l-5-5-8.5 8.5"/>'),
    scan: P('<path d="M3.5 8V5.5a2 2 0 0 1 2-2H8M16 3.5h2.5a2 2 0 0 1 2 2V8M20.5 16v2.5a2 2 0 0 1-2 2H16M8 20.5H5.5a2 2 0 0 1-2-2V16"/><path d="M7.5 12h9"/>'),
    paste: P('<rect x="5" y="4.5" width="14" height="16.5" rx="2"/><path d="M9 4.5V3h6v1.5"/><path d="M8.5 10h7M8.5 13.5h7M8.5 17h4"/>'),
    list: P('<path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.8" cy="6.5" r="1" fill="currentColor"/><circle cx="4.8" cy="12" r="1" fill="currentColor"/><circle cx="4.8" cy="17.5" r="1" fill="currentColor"/>'),
  };
  function icons(root) {
    for (const el of (root || document).querySelectorAll('[data-icon]')) {
      if (el.dataset.iconDone) continue;
      const svg = ICONS[el.dataset.icon];
      if (!svg) continue;
      el.dataset.iconDone = '1';
      el.insertAdjacentHTML('afterbegin', svg);
    }
  }

  // ── Levels and colours ───────────────────────────────────────────────────

  const LV_COLOUR = (lv) => `var(--su-l${lv})`;
  const LEVEL_IDS = [1, 2, 3, 4, 5, 6, 7];

  // ── Storage ──────────────────────────────────────────────────────────────

  const KEY = 'sudoku.v1';
  const DEFAULTS = {
    lang: '', mistakes: 'clash', peers: true, same: true, autoNotes: true, counts: true, timer: true,
    coords: false, celebrate: true, notesStart: 'empty', hintStyle: 'steps',
  };
  let store = blank();
  function blank() {
    return {
      settings: Object.assign({}, DEFAULTS), current: null, games: {}, solved: {}, times: {},
      stats: {}, daily: {}, training: {}, savedAt: 0,
    };
  }
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return;
      const o = JSON.parse(raw);
      if (!o || typeof o !== 'object') return;
      store = Object.assign(blank(), o);
      store.settings = Object.assign({}, DEFAULTS, o.settings || {});
    } catch (e) { /* unreadable: start afresh */ }
  }
  let saveTimer = 0;
  function save(now) {
    clearTimeout(saveTimer);
    const write = () => {
      try {
        if (game && !game.done) store.games[game.id] = serialise(game);
        store.savedAt = Date.now();
        localStorage.setItem(KEY, JSON.stringify(store));
      } catch (e) { /* full or blocked: kept for this visit */ }
    };
    if (now) write(); else saveTimer = setTimeout(write, 250);
  }
  const S = () => store.settings;

  // Solved library puzzles: a bit per puzzle, per level, as base64.
  function solvedBits(level) {
    const s = store.solved[level] || '';
    const n = 1250;
    const bytes = new Uint8Array(n);
    try { const bin = atob(s); for (let i = 0; i < Math.min(n, bin.length); i++) bytes[i] = bin.charCodeAt(i); } catch (e) { /* none */ }
    return bytes;
  }
  function isSolvedLib(level, n) { return !!(solvedBits(level)[(n - 1) >> 3] & (1 << ((n - 1) & 7))); }
  function markSolvedLib(level, n) {
    const b = solvedBits(level);
    b[(n - 1) >> 3] |= 1 << ((n - 1) & 7);
    let bin = '';
    let last = b.length;
    while (last > 0 && !b[last - 1]) last--;
    for (let i = 0; i < last; i++) bin += String.fromCharCode(b[i]);
    store.solved[level] = btoa(bin);
  }
  function solvedCount(level) {
    let n = 0;
    for (const x of solvedBits(level)) n += POP[x];
    return n;
  }

  // ── Time and dates ───────────────────────────────────────────────────────

  function fmtTime(ms) {
    const s = Math.floor(ms / 1000);
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
  }
  const todayKey = (d) => {
    const x = d || new Date();
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  };
  const dayNumber = (key) => Math.round(Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10)) / 86400000);
  function fmtDate(key) {
    const d = new Date(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10));
    try { return d.toLocaleDateString(lang === 'sv' ? 'sv-SE' : 'en-GB', { day: 'numeric', month: 'long' }); } catch (e) { return key; }
  }

  // ── The library ──────────────────────────────────────────────────────────

  const LIB = { index: null, loading: null, chunks: new Map() };
  async function libIndex() {
    if (LIB.index) return LIB.index;
    if (!LIB.loading) {
      LIB.loading = fetch(DATA + 'index.json?v=20261129').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then((j) => { LIB.index = j; return j; })
        .catch((e) => { LIB.loading = null; throw e; });
    }
    return LIB.loading;
  }
  async function libChunk(level, c) {
    const key = level + ':' + c;
    if (!LIB.chunks.has(key)) {
      const p = fetch(`${DATA}l${level}-${String(c).padStart(2, '0')}.txt?v=20261129`).then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); })
        .then((text) => text.split('\n').filter(Boolean).map((line) => ({ p: line.slice(0, 81), score: parseFloat(line.slice(82)) || 0 })))
        .catch((e) => { LIB.chunks.delete(key); throw e; });
      LIB.chunks.set(key, p);
    }
    return LIB.chunks.get(key);
  }
  async function libPuzzle(level, n) {
    const idx = await libIndex();
    const chunk = idx.chunk || 1000;
    const list = await libChunk(level, Math.floor((n - 1) / chunk));
    const e = list[(n - 1) % chunk];
    if (!e) throw new Error('no such puzzle');
    return { puzzle: C.parse(e.p), score: e.score };
  }
  const libCount = (level) => (LIB.index && LIB.index.levels[level] ? LIB.index.levels[level].count : 10000);

  // ── The game ─────────────────────────────────────────────────────────────

  let game = null;
  let sel = -1, lock = 0, mode = 'pen';
  let hint = null;        // { step, level, key }
  let preview = null;     // { values, notes, step, label } shown instead of the game
  let flash = new Set();
  let reveal = new Set();
  let wrongShown = new Set();
  let paused = false;
  let lastTick = 0;
  let timerHandle = 0;

  function newGameObject(puzzle, meta) {
    const givens = Int8Array.from(puzzle);
    const sol = C.solve(givens, { limit: 2 });
    const g = {
      id: meta.id, kind: meta.kind, level: meta.level || 0, n: meta.n || 0, date: meta.date || '', tier: meta.tier || '', tech: meta.tech || '',
      score: meta.score || 0, title: meta.title || '',
      givens, solution: sol.solution, unique: sol.count === 1,
      values: Int8Array.from(givens), notes: new Uint16Array(81), colours: new Uint8Array(81),
      elapsed: 0, mistakes: 0, hints: 0, hinted: {}, checks: 0, revealed: false, done: false, started: Date.now(),
      undo: [], redo: [], save: null,
    };
    if (S().notesStart === 'all') g.notes = C.candidates(g.values);
    return g;
  }

  function serialise(g) {
    return {
      id: g.id, kind: g.kind, level: g.level, n: g.n, date: g.date, tier: g.tier, tech: g.tech, score: g.score, title: g.title,
      givens: C.format(g.givens), values: C.format(g.values),
      notes: Array.from(g.notes).map((m) => m.toString(36)).join(','), colours: Array.from(g.colours).join(''),
      elapsed: g.elapsed, mistakes: g.mistakes, hints: g.hints, checks: g.checks, revealed: g.revealed, done: g.done, started: g.started,
      undo: g.undo.slice(-300), save: g.save, at: Date.now(),
    };
  }
  function deserialise(o) {
    if (!o || !o.givens) return null;
    const givens = C.parse(o.givens);
    if (!givens) return null;
    const sol = C.solve(givens, { limit: 2 });
    const notes = (o.notes || '').split(',');
    const g = {
      id: o.id, kind: o.kind, level: o.level || 0, n: o.n || 0, date: o.date || '', tier: o.tier || '', tech: o.tech || '', score: o.score || 0, title: o.title || '',
      givens, solution: sol.solution, unique: sol.count === 1,
      values: C.parse(o.values) || Int8Array.from(givens),
      notes: Uint16Array.from({ length: 81 }, (_, i) => parseInt(notes[i] || '0', 36) || 0),
      colours: Uint8Array.from({ length: 81 }, (_, i) => +((o.colours || '')[i] || 0)),
      elapsed: o.elapsed || 0, mistakes: o.mistakes || 0, hints: o.hints || 0, hinted: {}, checks: o.checks || 0,
      revealed: !!o.revealed, done: !!o.done, started: o.started || Date.now(), undo: Array.isArray(o.undo) ? o.undo : [], redo: [], save: o.save || null,
    };
    for (let i = 0; i < 81; i++) if (g.givens[i]) g.values[i] = g.givens[i];
    return g;
  }

  // The bar's words beside the level's chip: the chip names the level.
  function barTitle(g) {
    switch (g.kind) {
      case 'lib': return t('puzzleNo', { n: g.n });
      case 'daily': return t('dailyNo', { date: fmtDate(g.date) });
      case 'gen': return t('newPuzzle');
      case 'practice': return `#${g.n} · ${techName(g.tech)}`;
      default: return gameTitle(g);
    }
  }
  // The level of a puzzle that did not come from the library, by the
  // library's rule: Beginner also needs 36 clues or more.
  function gradeOf(p, solution) {
    const r = L.rate(p, { solution });
    let level = r.level;
    if (level === 1 && C.filled(p) < 36) level = 2;
    return { level, score: r.score };
  }

  function gameTitle(g) {
    switch (g.kind) {
      case 'lib': return t('libNo', { level: levelName(g.level), n: g.n });
      case 'daily': return t('dailyNo', { date: fmtDate(g.date) });
      case 'gen': return t('generated', { level: levelName(g.level) });
      case 'imp': return t('imported');
      case 'own': return t('typedIn');
      case 'shared': return t('shared');
      case 'practice': return t('practiceGame', { level: levelName(g.level), n: g.n, tech: techName(g.tech) });
      default: return t('sudoku');
    }
  }

  function startGame(g) {
    if (game && !game.done && game.id !== g.id) store.games[game.id] = serialise(game);
    game = g;
    store.current = g.id;
    sel = -1; lock = 0; mode = 'pen'; hint = null; preview = null; paused = false;
    flash = new Set(); reveal = new Set(); wrongShown = new Set();
    pruneGames();
    save();
    show('game');
    renderAll();
  }

  function pruneGames() {
    const ids = Object.keys(store.games);
    if (ids.length <= 30) return;
    ids.sort((a, b) => (store.games[a].at || 0) - (store.games[b].at || 0));
    for (const id of ids.slice(0, ids.length - 30)) if (id !== store.current) delete store.games[id];
  }

  async function openLibrary(level, n, extra) {
    const id = `lib:${level}:${n}`;
    if (store.games[id] && !(extra && extra.fresh)) {
      const g = deserialise(store.games[id]);
      if (g && !g.done) { startGame(Object.assign(g, extra && extra.kind ? { kind: extra.kind, date: extra.date, tier: extra.tier, tech: extra.tech } : {})); return; }
    }
    try {
      toast(t('loading'), 900);
      const { puzzle, score } = await libPuzzle(level, n);
      const g = newGameObject(puzzle, Object.assign({ id, kind: 'lib', level, n, score }, extra || {}));
      startGame(g);
    } catch (e) {
      toast(t('loadFailed'), 4000);
    }
  }

  // The next puzzle of a level nobody has finished here, in the library's
  // order (gentlest first).
  async function nextUnplayed(level, from) {
    await libIndex().catch(() => null);
    const count = libCount(level);
    const bits = solvedBits(level);
    for (let n = from || 1; n <= count; n++) {
      if (bits[(n - 1) >> 3] & (1 << ((n - 1) & 7))) continue;
      if (store.games[`lib:${level}:${n}`] && store.games[`lib:${level}:${n}`].done) continue;
      return n;
    }
    return 1 + Math.floor(Math.random() * count);
  }

  async function newAtLevel(level) {
    // a half-done game of this level first
    const going = Object.values(store.games).filter((o) => o.kind === 'lib' && o.level === level && !o.done && o.values !== o.givens)
      .sort((a, b) => (b.at || 0) - (a.at || 0))[0];
    if (going && going.id !== (game && game.id)) {
      const g = deserialise(going);
      if (g) { startGame(g); return; }
    }
    const n = await nextUnplayed(level);
    openLibrary(level, n);
  }

  // ── Moves ────────────────────────────────────────────────────────────────
  //
  // A move is a list of changes [cell, field, before, after] (field 'v'
  // value, 'n' notes, 'k' colour), undone as one.

  function commit(changes, opts) {
    if (!changes.length) return;
    game.undo.push(changes);
    if (game.undo.length > 500) game.undo.shift();
    game.redo = [];
    afterMove(changes, opts);
  }
  function applyChanges(changes, back) {
    for (const [i, f, a, b] of changes) {
      const v = back ? a : b;
      if (f === 'v') game.values[i] = v; else if (f === 'n') game.notes[i] = v; else game.colours[i] = v;
    }
  }
  function afterMove(changes, opts) {
    hint = null;
    wrongShown = new Set();
    const placed = changes.filter((c) => c[1] === 'v' && c[3]);
    for (const [i] of placed) reveal.add(i);
    if (placed.length && S().celebrate && !(opts && opts.quiet)) {
      for (const [i] of placed) for (const u of C.CELL_UNITS[i]) {
        if (C.UNITS[u].every((j) => game.values[j])) for (const j of C.UNITS[u]) flash.add(j);
      }
    }
    for (const [i, , , d] of placed) {
      if (game.solution && game.solution[i] !== d && !game.givens[i]) game.mistakes++;
    }
    renderAll();
    reveal = new Set();
    flash = new Set();
    checkDone();
    save();
  }

  function setDigit(i, d) {
    if (game.done || game.givens[i]) return;
    const ch = [];
    if (game.values[i] === d) {
      ch.push([i, 'v', d, 0]);
    } else {
      ch.push([i, 'v', game.values[i], d]);
      if (game.notes[i]) ch.push([i, 'n', game.notes[i], 0]);
      if (S().autoNotes) {
        for (const j of C.PEERS[i]) if (!game.values[j] && (game.notes[j] & BIT[d])) ch.push([j, 'n', game.notes[j], game.notes[j] & ~BIT[d]]);
      }
    }
    applyChanges(ch, false);
    commit(ch);
  }
  function toggleNote(i, d) {
    if (game.done || game.values[i]) return;
    const ch = [[i, 'n', game.notes[i], game.notes[i] ^ BIT[d]]];
    applyChanges(ch, false);
    commit(ch);
  }
  function eraseCell(i) {
    if (game.done || i < 0 || game.givens[i]) return;
    const ch = [];
    if (mode === 'colour') { if (game.colours[i]) ch.push([i, 'k', game.colours[i], 0]); }
    else if (game.values[i]) ch.push([i, 'v', game.values[i], 0]);
    else if (game.notes[i]) ch.push([i, 'n', game.notes[i], 0]);
    else if (game.colours[i]) ch.push([i, 'k', game.colours[i], 0]);
    applyChanges(ch, false);
    commit(ch);
  }
  function setColour(i, k) {
    if (i < 0 || game.done) return;
    const ch = [[i, 'k', game.colours[i], game.colours[i] === k ? 0 : k]];
    applyChanges(ch, false);
    commit(ch);
  }
  function undo() {
    if (!game || !game.undo.length || game.done) return;
    const ch = game.undo.pop();
    applyChanges(ch, true);
    game.redo.push(ch);
    hint = null;
    renderAll();
    save();
  }
  function redo() {
    if (!game || !game.redo.length || game.done) return;
    const ch = game.redo.pop();
    applyChanges(ch, false);
    game.undo.push(ch);
    hint = null;
    renderAll();
    save();
  }

  function fillNotes() {
    if (!game || game.done) return;
    const cands = C.candidates(game.values);
    const ch = [];
    for (let i = 0; i < 81; i++) if (!game.values[i] && game.notes[i] !== cands[i]) ch.push([i, 'n', game.notes[i], cands[i]]);
    applyChanges(ch, false);
    commit(ch, { quiet: true });
  }
  function clearNotes() {
    const ch = [];
    for (let i = 0; i < 81; i++) if (game.notes[i]) ch.push([i, 'n', game.notes[i], 0]);
    applyChanges(ch, false);
    commit(ch, { quiet: true });
  }

  function checkDone() {
    if (!game || game.done) return;
    for (let i = 0; i < 81; i++) if (!game.values[i]) return;
    if (C.conflicts(game.values).size) return;
    if (game.solution && game.unique) { for (let i = 0; i < 81; i++) if (game.values[i] !== game.solution[i]) return; }
    finish();
  }

  function finish() {
    game.done = true;
    tick();
    const ms = game.elapsed;
    if (!game.revealed) {
      const st = store.stats[game.level] || (store.stats[game.level] = { played: 0, solved: 0, time: 0, best: 0, clean: 0 });
      st.solved++;
      st.time += ms;
      if (!st.best || ms < st.best) st.best = ms;
      if (!game.hints) st.clean++;
      if ((game.kind === 'lib' || game.kind === 'daily') && game.n) markSolvedLib(game.level, game.n);
      if (game.kind === 'lib' || game.kind === 'daily') store.times[`${game.level}:${game.n}`] = Math.round(ms / 1000);
      const keys = Object.keys(store.times);
      if (keys.length > 400) for (const k of keys.slice(0, keys.length - 400)) delete store.times[k];
      if (game.kind === 'daily') {
        const d = store.daily[game.date] || (store.daily[game.date] = {});
        d[game.tier] = Math.round(ms / 1000);
      }
    }
    delete store.games[game.id];
    store.current = null;
    save(true);
    // a wave across the board, then the card
    const last = sel >= 0 ? sel : 40;
    const cells = board.cells;
    cells.forEach((el, i) => {
      const dist = Math.abs(C.ROW[i] - C.ROW[last]) + Math.abs(C.COL[i] - C.COL[last]);
      el.style.animationDelay = `${dist * 45}ms`;
      el.classList.add('is-flash');
    });
    setTimeout(() => { cells.forEach((el) => { el.classList.remove('is-flash'); el.style.animationDelay = ''; }); }, 1500);
    renderAll();
    setTimeout(showSolved, game.revealed ? 200 : 900);
  }

  function showSolved() {
    if (!game) return;
    const d = $('su-solved');
    $('su-solved-title').textContent = game.revealed ? t('showSolution') : t('solved');
    $('su-solved-what').textContent = game.revealed ? t('revealedWhat') : t('solvedWhat', { name: gameTitle(game), time: fmtTime(game.elapsed) });
    const stats = $('su-solved-stats');
    stats.textContent = '';
    for (const [k, v] of [['timeShort', fmtTime(game.elapsed)], ['mistakes', game.mistakes], ['hintsUsed', game.hints]]) {
      const div = document.createElement('div');
      const dt = document.createElement('dt'); dt.textContent = t(k);
      const dd = document.createElement('dd'); dd.textContent = String(v);
      div.append(dt, dd);
      stats.appendChild(div);
    }
    stats.hidden = game.revealed;
    openDialog(d);
  }

  // ── Timer ────────────────────────────────────────────────────────────────

  function tick() {
    const now = performance.now();
    if (game && !game.done && !paused && view === 'game' && !document.hidden && lastTick) game.elapsed += now - lastTick;
    lastTick = now;
    if (game) { const tx = fmtTime(game.elapsed); $('su-time').textContent = tx; $('su-time2').textContent = tx; }
  }
  function setPaused(p) {
    if (!game || game.done) p = false;
    tick();
    paused = p;
    $('su-paused').hidden = !p;
    const btn = $('su-timer');
    btn.querySelector('.su-timer-icon').innerHTML = p ? ICONS.play : ICONS.pause;
    btn.setAttribute('aria-label', p ? t('resumeTitle') : t('pause'));
    btn.title = p ? t('resumeTitle') : t('pause');
    renderBoard();
  }

  // ── Drawing the game ─────────────────────────────────────────────────────

  let board = null;
  function cellWords(i, d, given, notes) {
    const r = C.ROW[i] + 1, c = C.COL[i] + 1;
    let s = t('wordsCell', { r, c }) + ', ';
    if (d) s += d + (given ? ', ' + t('wordsGiven') : '');
    else s += notes ? t('wordsNotes', { list: DIGITS[notes].join(' ') }) : t('wordsEmpty');
    return s;
  }

  function wrongCells() {
    const out = new Set();
    if (!game.solution) return out;
    for (let i = 0; i < 81; i++) if (game.values[i] && !game.givens[i] && game.values[i] !== game.solution[i]) out.add(i);
    return out;
  }

  function renderBoard() {
    if (!board || !game) return;
    if (preview) {
      board.update({ values: preview.values, givens: game.givens, notes: preview.notes, colours: new Uint8Array(81), selected: -1, hint: { step: preview.step, level: 4 } });
      return;
    }
    const m = S().mistakes;
    const wrong = m === 'show' ? wrongCells() : wrongShown;
    const conflicts = m === 'never' ? new Set() : C.conflicts(game.values);
    board.update({
      values: game.values, givens: game.givens, notes: game.notes, colours: game.colours,
      selected: paused ? -1 : sel, focus: paused ? 0 : (lock || 0), peers: S().peers, same: S().same,
      wrong, conflicts, hint: hint && !paused ? { step: hint.step, level: hint.level } : null,
      reveal, flash, dim: !!lock,
    });
  }

  function renderPad() {
    const counts = new Array(10).fill(0);
    if (game) for (let i = 0; i < 81; i++) if (game.values[i]) counts[game.values[i]]++;
    for (const key of $('su-pad').children) {
      const d = +key.dataset.d;
      const left = 9 - counts[d];
      key.classList.toggle('is-done', left <= 0);
      key.classList.toggle('is-lock', lock === d);
      key.querySelector('small').textContent = left > 0 ? String(left) : '';
      key.setAttribute('aria-pressed', String(lock === d));
    }
    $('su-pad').hidden = mode === 'colour';
    $('su-colours').hidden = mode !== 'colour';
  }

  function renderTools() {
    if (!game) return;
    $('su-undo').disabled = !game.undo.length || game.done;
    $('su-redo').disabled = !game.redo.length || game.done;
    $('su-notes').setAttribute('aria-pressed', String(mode === 'notes'));
    $('su-notes-state').textContent = mode === 'notes' ? t('notesOn') : t('notesOff');
    $('su-colour').setAttribute('aria-pressed', String(mode === 'colour'));
    $('su-hintbtn').disabled = game.done;
    $('su-erase').disabled = game.done;
    const filled = C.filled(game.values), given = C.filled(game.givens);
    $('su-progress-bar').style.width = `${Math.round(100 * (filled - given) / Math.max(1, 81 - given))}%`;
    document.getElementById('su').classList.toggle('notes-mode', mode === 'notes');
  }

  function renderHeader() {
    if (!game) return;
    for (const chip of [$('su-level-chip'), $('su-level-chip2')]) {
      chip.textContent = game.level ? levelName(game.level) : '';
      chip.style.setProperty('--chip', game.level ? LV_COLOUR(game.level) : '');
    }
    $('su-play').style.setProperty('--chip', game.level ? LV_COLOUR(game.level) : '');
    if (view === 'game') setTitle(barTitle(game));
    $('su-timer').classList.toggle('is-hidden', !S().timer);
    $('su-timer2').classList.toggle('is-hidden', !S().timer);
  }

  function renderAll() {
    renderBoard();
    renderPad();
    renderTools();
    renderHeader();
    renderHint();
  }

  // ── Input ────────────────────────────────────────────────────────────────

  function press(d) {
    if (!game || game.done || preview) return;
    if (paused) setPaused(false);
    if (sel >= 0 && !lock) {
      if (game.givens[sel]) { lock = lock === d ? 0 : d; renderAll(); return; }
      if (mode === 'notes') toggleNote(sel, d); else setDigit(sel, d);
      return;
    }
    lock = lock === d ? 0 : d;
    if (lock) sel = -1;
    renderAll();
  }

  function tapCell(i, ev) {
    if (!game || game.done || preview) return;
    if (paused) setPaused(false);
    if (mode === 'colour') { sel = i; renderAll(); return; }
    if (lock) {
      if (!game.givens[i]) {
        const asNote = mode === 'notes' || (ev && (ev.shiftKey || ev.altKey));
        if (asNote) toggleNote(i, lock); else setDigit(i, lock);
      }
      return;
    }
    // a fine pointer on a note's place, in notes mode, toggles that note
    if (mode === 'notes' && ev && ev.pointerType === 'mouse' && !game.values[i]) {
      const d = noteAt(i, ev);
      if (d && sel === i) { toggleNote(i, d); return; }
    }
    sel = i;
    renderAll();
  }
  function noteAt(i, ev) {
    const r = board.cellRect(i);
    const x = Math.floor((ev.clientX - r.left) / r.width * 3), y = Math.floor((ev.clientY - r.top) / r.height * 3);
    if (x < 0 || x > 2 || y < 0 || y > 2) return 0;
    return y * 3 + x + 1;
  }

  function move(dr, dc, jump) {
    if (sel < 0) { sel = 40; renderAll(); return; }
    let r = C.ROW[sel], c = C.COL[sel];
    for (let k = 0; k < 9; k++) {
      r = (r + dr + 9) % 9;
      c = (c + dc + 9) % 9;
      if (!jump || !game.values[r * 9 + c]) break;
    }
    sel = r * 9 + c;
    renderAll();
  }

  function onKey(e) {
    if (e.defaultPrevented) return;
    const tag = (e.target && e.target.tagName) || '';
    if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
    if (document.querySelector('dialog[open]')) return;
    if (!$('su-menu').hidden) { if (e.key === 'Escape') { closeMenu(); e.preventDefault(); } return; }
    if (view === 'create') { createKey(e); return; }
    if (view === 'lesson' && practice) { practiceKey(e); return; }
    if (view === 'import' && review) { reviewKey(e); return; }
    if (view !== 'game' || !game) return;
    const k = e.key, code = e.code || '';
    const mod = e.metaKey || e.ctrlKey;
    if (mod && (k === 'z' || k === 'Z')) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if (mod && (k === 'y' || k === 'Y')) { e.preventDefault(); redo(); return; }
    if (mod) return;
    if (preview) { if (k === 'Escape') { endPreview(); e.preventDefault(); } return; }
    const dm = /^(?:Digit|Numpad)([1-9])$/.exec(code);
    const digit = dm ? +dm[1] : (/^[1-9]$/.test(k) ? +k : 0);
    if (digit) {
      e.preventDefault();
      if (paused) setPaused(false);
      if (mode === 'colour') { if (sel >= 0 && digit <= 6) setColour(sel, digit); return; }
      if (sel >= 0 && !game.givens[sel]) {
        if (mode === 'notes' || e.shiftKey || e.altKey) toggleNote(sel, digit); else setDigit(sel, digit);
      } else press(digit);
      return;
    }
    switch (k) {
      case 'ArrowUp': e.preventDefault(); move(-1, 0, e.shiftKey); return;
      case 'ArrowDown': e.preventDefault(); move(1, 0, e.shiftKey); return;
      case 'ArrowLeft': e.preventDefault(); move(0, -1, e.shiftKey); return;
      case 'ArrowRight': e.preventDefault(); move(0, 1, e.shiftKey); return;
      case 'Home': e.preventDefault(); if (sel >= 0) { sel = C.ROW[sel] * 9; renderAll(); } return;
      case 'End': e.preventDefault(); if (sel >= 0) { sel = C.ROW[sel] * 9 + 8; renderAll(); } return;
      case 'Backspace': case 'Delete': case '0': e.preventDefault(); eraseCell(sel); return;
      case ' ': case 'n': case 'N': e.preventDefault(); setMode(mode === 'notes' ? 'pen' : 'notes'); return;
      case 'c': case 'C': e.preventDefault(); setMode(mode === 'colour' ? 'pen' : 'colour'); return;
      case 'h': case 'H': e.preventDefault(); askHint(); return;
      case 'p': case 'P': e.preventDefault(); setPaused(!paused); return;
      case 'f': case 'F': e.preventDefault(); fillNotes(); return;
      case 'Escape':
        e.preventDefault();
        if (hint) { hint = null; renderAll(); } else if (lock) { lock = 0; renderAll(); } else if (sel >= 0) { sel = -1; renderAll(); } else if (mode !== 'pen') setMode('pen');
        return;
      case 'Enter': if (hint) { e.preventDefault(); if (hint.level < 4) moreHint(); else applyHint(); } return;
      default:
    }
  }

  function setMode(m) {
    mode = m;
    if (m === 'colour') lock = 0;
    renderAll();
  }

  // ── Hints ────────────────────────────────────────────────────────────────

  function effectiveCands() {
    const rule = C.candidates(game.values);
    const out = new Uint16Array(81);
    for (let i = 0; i < 81; i++) if (!game.values[i]) out[i] = game.notes[i] ? rule[i] & game.notes[i] : rule[i];
    return out;
  }

  function computeHint() {
    const v = game.values, sol = game.solution;
    if (sol) {
      for (let i = 0; i < 81; i++) {
        if (v[i] && !game.givens[i] && v[i] !== sol[i]) return { t: 'mistake', place: [], elim: [], hl: { cells: [i], units: [18 + C.BOX[i]] }, x: { cell: i, digit: v[i] } };
      }
      for (let i = 0; i < 81; i++) {
        if (!v[i] && game.notes[i] && !(game.notes[i] & BIT[sol[i]])) return { t: 'missingNote', place: [], elim: [], hl: { cells: [i], units: [18 + C.BOX[i]] }, x: { cell: i, digit: sol[i] } };
      }
    }
    // a note that clashes with a placed digit (typed by hand, or left while
    // notes were not tidied) is worth clearing before anything else
    const rule = C.candidates(v);
    const stale = [];
    for (let i = 0; i < 81; i++) if (!v[i] && game.notes[i] & ~rule[i]) for (const d of DIGITS[game.notes[i] & ~rule[i]]) stale.push([i, d]);
    if (stale.length) return { t: 'staleNote', place: [], elim: stale, hl: { cells: [...new Set(stale.map((e) => e[0]))] }, x: {} };
    const s = L.makeState(v, effectiveCands());
    if (L.isSolved(s)) return null;
    return L.nextStep(s, { best: true, solution: sol, unique: game.unique });
  }

  function hintState() { return L.makeState(game.values, effectiveCands()); }

  function askHint() {
    if (!game || game.done || preview) return;
    if (paused) setPaused(false);
    if (hint) { moreHint(); return; }
    const step = computeHint();
    if (!step) { toast(t('noHint')); return; }
    const first = S().hintStyle === 'all' ? 4 : 1;
    hint = { step, level: first, state: hintState() };
    const key = step.t + JSON.stringify(step.place) + JSON.stringify(step.elim);
    if (!game.hinted[key]) { game.hinted[key] = 1; game.hints++; }
    renderAll();
  }
  function moreHint() {
    if (!hint) return;
    hint.level = Math.min(4, hint.level + 1);
    renderAll();
  }
  function applyHint() {
    if (!hint || !game) return;
    const st = hint.step;
    const ch = [];
    if (st.t === 'mistake') ch.push([st.x.cell, 'v', game.values[st.x.cell], 0]);
    else if (st.t === 'missingNote') ch.push([st.x.cell, 'n', game.notes[st.x.cell], game.notes[st.x.cell] | BIT[st.x.digit]]);
    else {
      const eff = effectiveCands();
      const notes = new Map();
      for (const [i, d] of st.elim) {
        const base = notes.has(i) ? notes.get(i) : (game.notes[i] || eff[i]);
        notes.set(i, base & ~BIT[d]);
      }
      for (const [i, m] of notes) if (m !== game.notes[i]) ch.push([i, 'n', game.notes[i], m]);
      for (const [i, d] of st.place) {
        if (game.values[i]) continue;
        ch.push([i, 'v', game.values[i], d]);
        if (game.notes[i]) ch.push([i, 'n', game.notes[i], 0]);
        if (S().autoNotes) for (const j of C.PEERS[i]) if (!game.values[j] && (game.notes[j] & BIT[d])) ch.push([j, 'n', game.notes[j], game.notes[j] & ~BIT[d]]);
      }
    }
    hint = null;
    // apply in order, later changes to a cell winning
    applyChanges(ch, false);
    commit(ch);
    if (st.place.length && st.place.length === 1) sel = st.place[0][0];
    renderAll();
  }

  function renderHint() {
    const box = $('su-hint');
    if (!hint || preview) { box.hidden = true; $('su-tools').hidden = false; return; }
    box.hidden = false;
    const h = X.hint(hint.step, hint.level, lang, hint.state);
    $('su-hint-title').textContent = h.title;
    setRich($('su-hint-text'), h.text);
    const dots = $('su-hint-steps').children;
    for (let k = 0; k < 4; k++) dots[k].classList.toggle('on', k < hint.level);
    $('su-hint-steps').setAttribute('title', t('hintCount', { n: hint.level }));
    $('su-hint-more').hidden = hint.level >= 4;
    $('su-hint-apply').hidden = hint.level < 4 && S().hintStyle === 'steps' && hint.level < 2;
    const lesson = LS.OF_TECH[hint.step.t];
    $('su-hint-lesson').hidden = !lesson;
  }

  function setRich(el, text) {
    el.textContent = '';
    const parts = String(text).split(/\*\*/);
    parts.forEach((p, k) => {
      if (!p) return;
      if (k % 2) { const b = document.createElement('b'); b.textContent = p; el.appendChild(b); } else el.appendChild(document.createTextNode(p));
    });
  }

  // ── The menu ─────────────────────────────────────────────────────────────

  function openMenu(anchor) {
    const menu = $('su-menu');
    menu.hidden = false;
    menu.querySelector('[data-act="back"]').disabled = !(game && game.save);
    menu.querySelector('[data-act="redo"]').disabled = !(game && game.redo.length) || game.done;
    menu.querySelector('[data-act="reveal"]').disabled = !(game && sel >= 0 && !game.values[sel] && game.solution);
    menu.querySelectorAll('[data-act="check"],[data-act="solve"],[data-act="singles"]').forEach((b) => { b.disabled = !(game && game.solution) || game.done; });
    const r = anchor.getBoundingClientRect();
    const w = menu.offsetWidth;
    menu.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w))}px`;
    menu.style.top = `${r.bottom + 6}px`;
    anchor.setAttribute('aria-expanded', 'true');
    const first = menu.querySelector('.su-menu-item:not(:disabled)');
    if (first) first.focus({ preventScroll: true });
  }
  function closeMenu() {
    $('su-menu').hidden = true;
    $('su-menubtn').setAttribute('aria-expanded', 'false');
  }
  function menuAct(act) {
    closeMenu();
    if (!game) return;
    switch (act) {
      case 'newSame': {
        if (game.kind === 'lib' || game.kind === 'daily') nextUnplayed(game.level, game.kind === 'lib' ? game.n + 1 : 1).then((n) => openLibrary(game.level, n));
        else if (game.level) makeNew(game.level);
        else show('home');
        break;
      }
      case 'restart':
        ask(t('askRestart'), t('askRestartText'), [[t('no')], [t('yes'), () => {
          game.values = Int8Array.from(game.givens);
          game.notes = S().notesStart === 'all' ? C.candidates(game.values) : new Uint16Array(81);
          game.colours = new Uint8Array(81);
          game.undo = []; game.redo = []; game.elapsed = 0; game.mistakes = 0; game.hints = 0; game.hinted = {}; game.revealed = false;
          hint = null; sel = -1; lock = 0;
          renderAll(); save();
        }, true]]);
        break;
      case 'check': {
        game.checks++;
        wrongShown = wrongCells();
        const n = wrongShown.size;
        toast(n ? (n === 1 ? t('checkBadOne') : t('checkBad', { n })) : t('checkOk'));
        renderBoard();
        break;
      }
      case 'reveal':
        if (sel >= 0 && !game.values[sel] && game.solution) { game.hints++; setDigit(sel, game.solution[sel]); }
        else toast(t('revealPick'));
        break;
      case 'singles': {
        const s = L.makeState(game.values, effectiveCands());
        const ch = [];
        let n = 0;
        for (let k = 0; k < 81; k++) {
          const st = L.nextStep(s, { maxLevel: 2, unique: game.unique });
          if (!st) break;
          for (const [i, d] of st.place) {
            if (game.values[i]) continue;
            ch.push([i, 'v', 0, d]);
            if (game.notes[i]) ch.push([i, 'n', game.notes[i], 0]);
            n++;
          }
          L.apply(s, st);
        }
        if (!n) { toast(t('singlesNone')); break; }
        if (S().autoNotes) {
          const vals = Int8Array.from(game.values);
          for (const c of ch) if (c[1] === 'v') vals[c[0]] = c[3];
          for (let i = 0; i < 81; i++) {
            if (vals[i] || !game.notes[i]) continue;
            let m = game.notes[i];
            for (const j of C.PEERS[i]) if (vals[j]) m &= ~BIT[vals[j]];
            if (m !== game.notes[i]) ch.push([i, 'n', game.notes[i], m]);
          }
        }
        game.hints++;
        applyChanges(ch, false);
        commit(ch, { quiet: true });
        toast(t('singlesDone', { n }));
        break;
      }
      case 'clearNotes': clearNotes(); break;
      case 'redo': redo(); break;
      case 'fillNotes': fillNotes(); break;
      case 'analysis': openAnalysis(false); break;
      case 'solve':
        ask(t('askSolve'), t('askSolveText'), [[t('no')], [t('yes'), () => {
          const ch = [];
          for (let i = 0; i < 81; i++) if (game.values[i] !== game.solution[i]) ch.push([i, 'v', game.values[i], game.solution[i]]);
          for (let i = 0; i < 81; i++) if (game.notes[i]) ch.push([i, 'n', game.notes[i], 0]);
          game.revealed = true;
          applyChanges(ch, false);
          commit(ch, { quiet: true });
        }, true]]);
        break;
      case 'save':
        game.save = { values: C.format(game.values), notes: Array.from(game.notes).join(','), colours: Array.from(game.colours).join('') };
        toast(t('savedPoint'));
        save();
        break;
      case 'back': {
        if (!game.save) { toast(t('noSavePoint')); break; }
        const vals = C.parse(game.save.values);
        const notes = game.save.notes.split(',').map(Number);
        const cols = game.save.colours;
        const ch = [];
        for (let i = 0; i < 81; i++) {
          if (game.values[i] !== vals[i]) ch.push([i, 'v', game.values[i], vals[i]]);
          if (game.notes[i] !== (notes[i] || 0)) ch.push([i, 'n', game.notes[i], notes[i] || 0]);
          if (game.colours[i] !== +(cols[i] || 0)) ch.push([i, 'k', game.colours[i], +(cols[i] || 0)]);
        }
        applyChanges(ch, false);
        commit(ch, { quiet: true });
        toast(t('backAtSave'));
        break;
      }
      case 'share': sharePuzzle(); break;
      case 'copy': copyText(C.format(game.givens)); break;
      case 'print': openPrint('this'); break;
      case 'help': openHelp(); break;
      case 'settings': openSettings(); break;
      default:
    }
  }

  // ── Analysis: the solution path and every step here ─────────────────────

  let analysisTab = 'path';
  let analysisSteps = [];
  function openAnalysis(fromStart) {
    if (!game) return;
    $('su-analysis-panel').hidden = false;
    analysisFromStart = !!fromStart;
    renderAnalysis();
  }
  let analysisFromStart = false;
  function closeAnalysis() {
    $('su-analysis-panel').hidden = true;
    endPreview();
  }
  function stepSummary(st) {
    const W = X.words[lang];
    if (st.place.length) return st.place.map(([i, d]) => t('stepPlace', { cell: W.cell(i), d })).join(', ');
    return t('stepElim', { list: W.elims(st.elim) });
  }
  function renderAnalysis() {
    const list = $('su-steps');
    list.textContent = '';
    for (const b of $('su-analysis-tabs').children) b.setAttribute('aria-selected', String(b.dataset.tab === analysisTab));
    const base = analysisFromStart ? L.makeState(game.givens) : L.makeState(game.values, effectiveCands());
    const sum = $('su-analysis-summary');
    if (analysisTab === 'path') {
      const startValues = Int8Array.from(base.v), startCands = Uint16Array.from(base.c);
      const r = L.solve(startValues, { cands: startCands, solution: game.solution, unique: game.unique });
      analysisSteps = [];
      const s = L.makeState(startValues, startCands);
      for (const st of r.steps) { analysisSteps.push({ step: st, values: Int8Array.from(s.v), notes: Uint16Array.from(s.c) }); L.apply(s, st); }
      const counts = {};
      for (const st of r.steps) if (L.TECH[st.t].level >= 3) counts[st.t] = (counts[st.t] || 0) + 1;
      const needs = Object.entries(counts).sort((a, b) => L.TECH[b[0]].score - L.TECH[a[0]].score).map(([id, n]) => `${techName(id)}${n > 1 ? ' × ' + n : ''}`);
      sum.textContent = (r.level ? t('sumLevel', { level: levelName(r.level) }) + ' ' : '') + (needs.length ? t('sumNeeds', { list: needs.join(', ') }) + ' ' : '') + t('sumSteps', { n: r.steps.length });
    } else {
      const steps = L.allSteps(base, { unique: game.unique, limit: 300 });
      analysisSteps = steps.map((st) => ({ step: st, values: Int8Array.from(base.v), notes: Uint16Array.from(base.c) }));
      sum.textContent = steps.length ? t('allCount', { n: steps.length }) : t('allNone');
    }
    analysisSteps.forEach((a, k) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'su-step';
      b.dataset.k = String(k);
      const n = document.createElement('span'); n.className = 'su-step-n'; n.textContent = String(k + 1);
      const body = document.createElement('span');
      const name = document.createElement('b');
      const dot = document.createElement('i'); dot.className = 'su-lvdot'; dot.style.setProperty('--lv', LV_COLOUR(L.TECH[a.step.t].level));
      name.append(dot, document.createTextNode(techName(a.step.t, a.step)));
      const small = document.createElement('small'); small.textContent = stepSummary(a.step);
      body.append(name, small);
      b.append(n, body);
      li.appendChild(b);
      list.appendChild(li);
    });
  }
  function previewStep(k) {
    const a = analysisSteps[k];
    if (!a) return;
    preview = { values: a.values, notes: a.notes, step: a.step, k };
    for (const b of $('su-steps').querySelectorAll('.su-step')) b.setAttribute('aria-current', String(+b.dataset.k === k));
    renderBoard();
    renderHint();
    toast(X.hint(a.step, 4, lang, L.makeState(a.values, a.notes)).text, 6000);
  }
  function endPreview() {
    if (!preview) return;
    preview = null;
    for (const b of $('su-steps').querySelectorAll('.su-step')) b.setAttribute('aria-current', 'false');
    renderAll();
  }

  // ── Views ────────────────────────────────────────────────────────────────

  let view = 'home';
  const VIEWS = ['home', 'game', 'library', 'daily', 'train', 'lesson', 'import', 'create', 'stats'];
  const backStack = [];
  function setTitle(s) { $('su-title').textContent = s; }
  function show(v, opts) {
    const o = opts || {};
    if (view !== v && !o.noHistory) backStack.push(view);
    if (view === 'import' && v !== 'import') stopCamera();
    if (view === 'game' && v !== 'game') { tick(); closeAnalysis(); closeMenu(); save(); }
    view = v;
    for (const id of VIEWS) $('su-' + id).hidden = id !== v;
    $('su').dataset.view = v;
    lastTick = performance.now();
    if (v === 'home') { backStack.length = 0; setTitle(t('sudoku')); renderHome(); }
    else if (v === 'library') { setTitle(t('library')); renderLibrary(); }
    else if (v === 'daily') { setTitle(t('daily')); renderDaily(); }
    else if (v === 'train') { setTitle(t('training')); renderLessons(); }
    else if (v === 'import') setTitle(t('import'));
    else if (v === 'create') setTitle(t('create'));
    else if (v === 'stats') { setTitle(t('stats')); renderStats(); }
    else if (v === 'game') { renderAll(); }
    if (!o.noPush) try { history.pushState({ su: v }, ''); } catch (e) { /* no history */ }
    $('su-' + v).scrollTop = 0;
  }
  function goBack() {
    if (view === 'lesson' && practice) { endPractice(); return; }
    const prev = backStack.pop() || 'home';
    if (prev === 'game' && !game) show('home', { noHistory: true }); else show(prev, { noHistory: true });
  }

  // ── Home ─────────────────────────────────────────────────────────────────

  function renderHome() {
    const cont = $('su-continue');
    const cur = game && !game.done ? game : (store.current && store.games[store.current] ? deserialise(store.games[store.current]) : null);
    if (cur && !cur.done) {
      cont.hidden = false;
      cont.textContent = '';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'su-continue';
      const mini = document.createElement('span');
      mini.className = 'su-continue-mini';
      mini.innerHTML = B.svg(cur.values, { givens: cur.givens, size: 180, ink: getVar('--su-given'), user: getVar('--su-user'), noteInk: getVar('--su-note'), thick: 3, thin: 1 });
      const text = document.createElement('span');
      text.className = 'su-continue-text';
      const b = document.createElement('b'); b.textContent = t('continueTitle');
      const s1 = document.createElement('span'); s1.textContent = gameTitle(cur);
      const filled = C.filled(cur.values) - C.filled(cur.givens), total = 81 - C.filled(cur.givens);
      const s2 = document.createElement('span'); s2.textContent = `${t('progress', { p: Math.round(100 * filled / Math.max(1, total)) })} · ${fmtTime(cur.elapsed)}`;
      const go = document.createElement('span'); go.className = 'su-btn su-btn-go su-continue-go'; go.textContent = t('continueGo');
      text.append(b, s1, s2, go);
      btn.append(mini, text);
      btn.addEventListener('click', () => { if (game && game.id === cur.id) show('game'); else startGame(cur); });
      cont.appendChild(btn);
    } else cont.hidden = true;
    const box = $('su-levels');
    box.textContent = '';
    for (const lv of LEVEL_IDS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'su-level';
      b.dataset.level = String(lv);
      b.style.setProperty('--lv', LV_COLOUR(lv));
      const dot = document.createElement('span'); dot.className = 'su-level-dot';
      const txt = document.createElement('span');
      const name = document.createElement('b'); name.textContent = levelName(lv);
      const desc = document.createElement('small'); desc.textContent = t('lvd' + lv);
      txt.append(name, desc);
      const cnt = document.createElement('span'); cnt.className = 'su-level-count';
      const n = solvedCount(lv);
      cnt.textContent = n ? `✓ ${n}` : '';
      b.append(dot, txt, cnt);
      b.addEventListener('click', () => newAtLevel(lv));
      box.appendChild(b);
    }
    const streak = dailyStreak();
    $('su-daily-sub').textContent = streak.current ? t('dailySubStreak', { n: streak.current }) : t('dailySub');
    const total = Object.values(store.stats).reduce((n, s) => n + (s.solved || 0), 0);
    $('su-stats-sub').textContent = total ? t('statsSub', { n: total }) : t('statsSubNone');
  }
  function getVar(name) {
    return getComputedStyle(document.body).getPropertyValue(name).trim() || '#161b22';
  }

  // ── Library view ─────────────────────────────────────────────────────────

  let libLevel = 1, libPage = 0;
  const PER_PAGE = 100;
  async function renderLibrary() {
    const seg = $('su-lib-levels');
    seg.textContent = '';
    for (const lv of LEVEL_IDS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'su-seg-btn';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(lv === libLevel));
      b.dataset.level = String(lv);
      const dot = document.createElement('i'); dot.className = 'su-lvdot'; dot.style.setProperty('--lv', LV_COLOUR(lv));
      b.append(dot, document.createTextNode(levelName(lv)));
      b.addEventListener('click', () => { libLevel = lv; libPage = 0; renderLibrary(); });
      seg.appendChild(b);
    }
    const grid = $('su-lib-grid');
    grid.style.setProperty('--lv', LV_COLOUR(libLevel));
    try { await libIndex(); } catch (e) { grid.textContent = t('loadFailed'); return; }
    const count = libCount(libLevel);
    const pages = Math.ceil(count / PER_PAGE);
    libPage = Math.max(0, Math.min(pages - 1, libPage));
    const a = libPage * PER_PAGE + 1, b = Math.min(count, a + PER_PAGE - 1);
    $('su-lib-count').textContent = t('libCount', { n: count.toLocaleString(lang === 'sv' ? 'sv-SE' : 'en-GB'), s: solvedCount(libLevel) });
    $('su-lib-pageinfo').textContent = t('pageInfo', { a, b, n: count });
    $('su-lib-prev').disabled = libPage <= 0;
    $('su-lib-nextpage').disabled = libPage >= pages - 1;
    const bits = solvedBits(libLevel);
    grid.textContent = '';
    const frag = document.createDocumentFragment();
    for (let n = a; n <= b; n++) {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'su-libcell';
      cell.setAttribute('role', 'listitem');
      cell.dataset.n = String(n);
      cell.style.setProperty('--rank', `${Math.round(100 * n / count)}%`);
      const solved = !!(bits[(n - 1) >> 3] & (1 << ((n - 1) & 7)));
      const started = !solved && !!store.games[`lib:${libLevel}:${n}`];
      if (solved) cell.classList.add('is-solved');
      if (started) cell.classList.add('is-started');
      cell.textContent = String(n);
      const time = store.times[`${libLevel}:${n}`];
      cell.title = `${levelName(libLevel)} #${n}` + (time ? ` · ${fmtTime(time * 1000)}` : '');
      frag.appendChild(cell);
    }
    grid.appendChild(frag);
  }

  // ── Daily puzzles ────────────────────────────────────────────────────────

  const TIERS = [['easy', 2, 'dailyEasy'], ['hard', 4, 'dailyHard'], ['expert', 5, 'dailyExpert']];
  function dailyRef(key, tier) {
    const [, level] = TIERS.find((x) => x[0] === tier);
    const day = dayNumber(key);
    const count = libCount(level);
    const offset = { easy: 1234, hard: 4321, expert: 2468 }[tier];
    return { level, n: ((day * 7919 + offset) % count + count) % count + 1 };
  }
  function dailyStreak() {
    let current = 0, best = 0, run = 0;
    const days = Object.keys(store.daily).filter((k) => Object.keys(store.daily[k] || {}).length).sort();
    let prev = null;
    for (const k of days) {
      const n = dayNumber(k);
      run = prev !== null && n === prev + 1 ? run + 1 : 1;
      if (run > best) best = run;
      prev = n;
    }
    const today = dayNumber(todayKey());
    if (prev !== null && (prev === today || prev === today - 1)) current = run;
    return { current, best };
  }
  async function renderDaily() {
    const key = todayKey();
    $('su-daily-lead').textContent = `${fmtDate(key)}. ${t('dailyLead')}`;
    const box = $('su-daily-cards');
    box.textContent = '';
    try { await libIndex(); } catch (e) { box.textContent = t('loadFailed'); return; }
    for (const [tier, level, word] of TIERS) {
      const ref = dailyRef(key, tier);
      const done = store.daily[key] && store.daily[key][tier];
      const going = !done && store.games[`lib:${ref.level}:${ref.n}`];
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'su-daily-card' + (done ? ' is-done' : '');
      card.style.setProperty('--lv', LV_COLOUR(level));
      const head = document.createElement('span');
      const chip = document.createElement('span'); chip.className = 'su-chip'; chip.style.setProperty('--chip', LV_COLOUR(level)); chip.textContent = t(word);
      head.appendChild(chip);
      const mini = document.createElement('span');
      const small = document.createElement('small');
      small.textContent = done ? t('dailyDone', { time: fmtTime(done * 1000) }) : going ? t('dailyGoing') : t('dailyStart');
      card.append(head, mini, small);
      libPuzzle(ref.level, ref.n).then(({ puzzle }) => {
        mini.innerHTML = B.svg(puzzle, { size: 270, ink: getVar('--su-given'), thick: 3, thin: 1 });
      }).catch(() => {});
      card.addEventListener('click', () => openLibrary(ref.level, ref.n, { kind: 'daily', date: key, tier }));
      box.appendChild(card);
    }
    renderCalendar(key);
  }
  function renderCalendar(key) {
    const cal = $('su-cal');
    cal.textContent = '';
    const y = +key.slice(0, 4), m = +key.slice(5, 7) - 1;
    const head = document.createElement('div');
    head.className = 'su-cal-head';
    const title = document.createElement('span');
    try { title.textContent = new Date(y, m, 1).toLocaleDateString(lang === 'sv' ? 'sv-SE' : 'en-GB', { month: 'long', year: 'numeric' }); } catch (e) { title.textContent = key.slice(0, 7); }
    const streak = dailyStreak();
    const st = document.createElement('small');
    st.textContent = `${t('streak')}: ${streak.current} · ${t('bestStreak')}: ${streak.best}`;
    head.append(title, st);
    const grid = document.createElement('div');
    grid.className = 'su-cal-grid';
    for (const d of ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']) { const s = document.createElement('span'); s.className = 'su-cal-dow'; s.textContent = t(d); grid.appendChild(s); }
    const first = new Date(y, m, 1);
    const lead = (first.getDay() + 6) % 7;
    for (let k = 0; k < lead; k++) grid.appendChild(document.createElement('span'));
    const days = new Date(y, m + 1, 0).getDate();
    for (let d = 1; d <= days; d++) {
      const k = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const cell = document.createElement('span');
      cell.className = 'su-cal-day' + (k === key ? ' is-today' : '');
      cell.textContent = String(d);
      const marks = document.createElement('span');
      marks.className = 'su-cal-marks';
      for (const [tier, level] of TIERS) {
        if (store.daily[k] && store.daily[k][tier]) { const i = document.createElement('i'); i.style.setProperty('--lv', LV_COLOUR(level)); marks.appendChild(i); }
      }
      cell.appendChild(marks);
      grid.appendChild(cell);
    }
    cal.append(head, grid);
  }

  // ── New puzzles made here (a worker, or this thread) ─────────────────────

  let worker = null;
  let workerJobs = new Map();
  let workerSeq = 0;
  function getWorker() {
    if (worker !== null) return worker;
    try {
      worker = new Worker('./resources/js/sudoku-worker.js?v=20261129b');
      worker.onmessage = (e) => {
        const job = workerJobs.get(e.data.id);
        if (!job) return;
        workerJobs.delete(e.data.id);
        if (e.data.error) job.reject(new Error(e.data.error)); else job.resolve(e.data.result);
      };
      worker.onerror = () => { for (const j of workerJobs.values()) j.reject(new Error('worker')); workerJobs.clear(); worker = false; };
    } catch (e) { worker = false; }
    return worker;
  }
  function inWorker(msg, timeout) {
    const w = getWorker();
    if (!w) return Promise.reject(new Error('no worker'));
    return new Promise((resolve, reject) => {
      const id = ++workerSeq;
      workerJobs.set(id, { resolve, reject });
      w.postMessage(Object.assign({ id }, msg));
      if (timeout) setTimeout(() => { if (workerJobs.has(id)) { workerJobs.delete(id); reject(new Error('timeout')); } }, timeout);
    });
  }
  async function makeNew(level) {
    toast(t('making'), 20000);
    const seed = (Math.random() * 4294967296) >>> 0;
    let made = null;
    try {
      made = await inWorker({ make: level, seed }, 20000);
    } catch (e) {
      if (typeof SU_GEN !== 'undefined') { const p = SU_GEN.make(level, C.rng(seed), { tries: 60 }); if (p) made = { puzzle: C.format(p.puzzle), score: p.score }; }
    }
    hideToast();
    if (!made) { toast(t('makeFailed'), 3500); newAtLevel(level); return; }
    const puzzle = C.parse(made.puzzle);
    startGame(newGameObject(puzzle, { id: 'gen:' + made.puzzle, kind: 'gen', level, score: made.score }));
  }

  // ── Lessons and practice ─────────────────────────────────────────────────

  function lessonStars(id) {
    const tr = store.training[id] || {};
    return Math.min(3, Math.floor((tr.clean || 0) / 3));
  }
  function renderLessons() {
    const box = $('su-lessons');
    box.textContent = '';
    for (const lv of [1, 2, 3, 4, 5, 6, 7]) {
      const lessons = LS.LESSONS.filter((l) => l.level === lv);
      if (!lessons.length) continue;
      const group = document.createElement('section');
      group.className = 'su-lesson-group';
      const h = document.createElement('h2');
      const dot = document.createElement('i'); dot.className = 'su-lvdot'; dot.style.setProperty('--lv', LV_COLOUR(lv));
      h.append(dot, document.createTextNode(levelName(lv)));
      const list = document.createElement('div');
      list.className = 'su-lesson-list';
      for (const l of lessons) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'su-lessoncard';
        b.dataset.lesson = l.id;
        const name = document.createElement('b'); name.textContent = l.title[lang === 'sv' ? 1 : 0];
        const desc = document.createElement('small'); desc.textContent = X.short(l.techs[0], lang);
        const stars = document.createElement('span'); stars.className = 'su-stars';
        const n = lessonStars(l.id);
        stars.textContent = n ? '★'.repeat(n) + '☆'.repeat(3 - n) : '';
        b.append(name, desc, stars);
        b.addEventListener('click', () => openLesson(l.id));
        list.appendChild(b);
      }
      group.append(h, list);
      box.appendChild(group);
    }
  }

  let lessonBoard = null;
  let lesson = null;    // { def, values, notes, step, level }
  let practice = null;  // { def, values, notes, steps, removed: Map cell->mask, placed: Map, sel, hintLevel, found }

  // A position in a library puzzle where one of the techniques is the next
  // step (the k-th such step when there are several, for singles).
  async function positionFor(techs, ref, pick) {
    const [lv, n] = ref.split(':').map(Number);
    const { puzzle } = await libPuzzle(lv, n);
    const s = L.makeState(puzzle);
    const hits = [];
    for (let k = 0; k < 400 && !L.isSolved(s); k++) {
      const st = L.nextStep(s, {});
      if (!st) break;
      if (techs.includes(st.t)) {
        hits.push({ values: Int8Array.from(s.v), notes: Uint16Array.from(s.c), step: st, puzzle, ref });
        if (!pick || hits.length > pick) break;
      }
      L.apply(s, st);
    }
    return hits.length ? hits[Math.min(hits.length - 1, pick || 0)] : null;
  }

  function lessonRefs(def) {
    const idx = LIB.index;
    if (!idx) return [];
    const refs = [];
    for (const tid of def.techs) if (idx.uses[tid]) refs.push(...idx.uses[tid].split(',').filter(Boolean));
    return refs;
  }

  async function openLesson(id) {
    const def = LS.BY_ID[id];
    if (!def) return;
    practice = null;
    show('lesson');
    setTitle(def.title[lang === 'sv' ? 1 : 0]);
    $('su-practice').hidden = true;
    $('su-lesson-actions').hidden = false;
    renderLessonText(def, null);
    if (!lessonBoard) lessonBoard = B.create($('su-lesson-boardhost'), { id: 'lesson', mini: false });
    lesson = { def, values: new Int8Array(81), notes: new Uint16Array(81), step: null, level: 1 };
    lessonBoard.update({ values: lesson.values, givens: lesson.values, notes: lesson.notes, colours: null, selected: -1 });
    try {
      const idx = await libIndex();
      let ref = null;
      for (const tid of def.techs) if (idx.examples[tid]) { ref = idx.examples[tid]; break; }
      if (!ref) return;
      const pos = await positionFor(def.techs, ref, 0);
      if (!pos || !lesson || lesson.def !== def) return;
      lesson.values = pos.values; lesson.notes = pos.notes; lesson.step = pos.step; lesson.level = 1; lesson.givens = pos.puzzle;
      drawLesson();
      renderLessonText(def, pos.step);
    } catch (e) { /* the text stands alone */ }
  }

  function drawLesson() {
    if (!lesson) return;
    // singles are found by looking at the digits; notes from naked singles on
    const showNotes = L.TECH[lesson.step ? lesson.step.t : 'fullHouse'].level >= 2;
    lessonBoard.update({
      values: lesson.values, givens: lesson.givens || lesson.values, notes: showNotes ? lesson.notes : new Uint16Array(81), colours: null,
      selected: -1, hint: lesson.step ? { step: lesson.step, level: lesson.level } : null,
    });
    $('su-lesson-step').textContent = lesson.level >= 4 ? t('showPattern') : lesson.level >= 3 ? t('showStep') : t('showPattern');
  }

  function renderLessonText(def, step) {
    const box = $('su-lesson-text');
    box.textContent = '';
    const chip = document.createElement('span');
    chip.className = 'su-chip';
    chip.style.setProperty('--chip', LV_COLOUR(def.level));
    chip.textContent = levelName(def.level);
    const h = document.createElement('h2');
    h.textContent = def.title[lang === 'sv' ? 1 : 0];
    box.append(chip, h);
    for (const para of def.text[lang === 'sv' ? 'sv' : 'en']) {
      const p = document.createElement('p');
      p.textContent = para;
      box.appendChild(p);
    }
    const now = document.createElement('p');
    now.className = 'su-lesson-now';
    if (step) {
      const hh = X.hint(step, Math.max(2, lesson ? lesson.level : 2), lang, L.makeState(lesson.values, lesson.notes));
      now.textContent = lesson && lesson.level >= 2 ? hh.text : `${t('lessonExample', { tech: techName(step.t, step) })} ${t('lessonSteps')}`;
    } else now.textContent = t('lessonNoExample');
    box.appendChild(now);
  }

  function lessonNext() {
    if (!lesson || !lesson.step) return;
    lesson.level = lesson.level >= 4 ? 1 : lesson.level + 1;
    drawLesson();
    renderLessonText(lesson.def, lesson.step);
  }

  async function startPractice() {
    if (!lesson) return;
    const def = lesson.def;
    try { await libIndex(); } catch (e) { toast(t('loadFailed')); return; }
    const refs = lessonRefs(def);
    if (!refs.length) { toast(t('practiceNone')); return; }
    const tr = store.training[def.id] || (store.training[def.id] = { done: 0, clean: 0, next: 0 });
    let pos = null;
    for (let k = 0; k < 6 && !pos; k++) {
      const ref = refs[(tr.next + k * 7) % refs.length];
      const isSingle = L.TECH[def.techs[0]].level <= 2;
      pos = await positionFor(def.techs, ref, isSingle ? 2 + ((tr.next * 5) % 20) : 0).catch(() => null);
      tr.next = (tr.next + 1) % refs.length;
    }
    if (!pos) { toast(t('practiceNone')); return; }
    const all = L.allSteps(L.makeState(pos.values, pos.notes), { only: new Set(def.techs), limit: 200 });
    practice = { def, values: pos.values, notes: pos.notes, givens: pos.puzzle, steps: all.length ? all : [pos.step], step: pos.step, removed: new Map(), placed: new Map(), sel: -1, hintLevel: 0, helped: false, solved: false };
    lesson.step = null;
    $('su-practice').hidden = false;
    $('su-lesson-actions').hidden = true;
    const placing = practice.steps.some((s) => s.place.length);
    $('su-practice-task').textContent = (placing ? t('practiceTaskPlace', { tech: techName(pos.step.t, pos.step) }) : t('practiceTask', { tech: techName(pos.step.t, pos.step) }));
    sayPractice(placing ? t('practicePlace') : t('practiceRemove'));
    $('su-practice-next').hidden = true;
    $('su-practice-check').hidden = false;
    $('su-practice-show').hidden = false;
    $('su-practice-hint').hidden = false;
    const done = $('su-lesson-text').querySelector('.su-lesson-now');
    if (done) done.textContent = t('practiceDone', { n: tr.clean || 0 });
    drawPractice();
    save();
  }
  function endPractice() {
    practice = null;
    $('su-practice').hidden = true;
    $('su-lesson-actions').hidden = false;
    if (lesson) openLesson(lesson.def.id);
  }
  function sayPractice(text, cls) {
    const el = $('su-practice-say');
    el.textContent = text;
    el.className = 'su-practice-say' + (cls ? ' ' + cls : '');
  }
  function practiceNotes() {
    const notes = Uint16Array.from(practice.notes);
    for (const [i, m] of practice.removed) notes[i] &= ~m;
    return notes;
  }
  function drawPractice() {
    if (!practice) return;
    const values = Int8Array.from(practice.values);
    for (const [i, d] of practice.placed) values[i] = d;
    const showNotes = L.TECH[practice.step.t].level >= 2;
    const h = practice.hintLevel ? { step: practice.step, level: practice.hintLevel } : null;
    lessonBoard.update({ values, givens: practice.givens, notes: showNotes ? practiceNotes() : new Uint16Array(81), colours: null, selected: practice.sel, peers: true, hint: h });
    const pad = $('su-practice-pad');
    for (const key of pad.children) {
      const d = +key.dataset.d;
      const i = practice.sel;
      const on = i >= 0 && !values[i] && (practice.notes[i] & BIT[d]) && !((practice.removed.get(i) || 0) & BIT[d]);
      key.classList.toggle('is-notes', !on && i >= 0 && !(practice.notes[i] & BIT[d]));
    }
  }
  function practiceTap(i) {
    if (!practice || practice.solved) return;
    practice.sel = i;
    drawPractice();
  }
  function practicePress(d) {
    if (!practice || practice.solved || practice.sel < 0) return;
    const i = practice.sel;
    if (practice.values[i]) return;
    const placing = practice.steps.some((s) => s.place.length);
    if (placing) {
      if (practice.placed.get(i) === d) practice.placed.delete(i); else { practice.placed.clear(); practice.placed.set(i, d); }
    } else {
      if (!(practice.notes[i] & BIT[d])) return;
      const m = (practice.removed.get(i) || 0) ^ BIT[d];
      if (m) practice.removed.set(i, m); else practice.removed.delete(i);
    }
    drawPractice();
  }
  function practiceKey(e) {
    const dm = /^(?:Digit|Numpad)([1-9])$/.exec(e.code || '');
    if (dm) { e.preventDefault(); practicePress(+dm[1]); return; }
    const p = practice;
    if (!p) return;
    const mv = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    if (mv) {
      e.preventDefault();
      const i = p.sel < 0 ? 40 : p.sel;
      p.sel = ((C.ROW[i] + mv[0] + 9) % 9) * 9 + (C.COL[i] + mv[1] + 9) % 9;
      drawPractice();
    } else if (e.key === 'Enter') { e.preventDefault(); if (p.solved) startPractice(); else practiceCheck(); }
  }
  function practiceCheck() {
    const p = practice;
    if (!p || p.solved) return;
    const W = X.words[lang];
    const name = techName(p.step.t, p.step);
    const placing = p.steps.some((s) => s.place.length);
    if (placing) {
      if (!p.placed.size) { sayPractice(t('practiceNothing'), 'is-bad'); return; }
      const [[i, d]] = [...p.placed];
      const ok = p.steps.some((s) => s.place.some(([c, e]) => c === i && e === d));
      if (!ok) { sayPractice(t('practiceWrongPlace', { tech: name }), 'is-bad'); p.helped = true; return; }
      const st = p.steps.find((s) => s.place.some(([c, e]) => c === i && e === d));
      practiceSolved(st);
      return;
    }
    const removed = [];
    for (const [i, m] of p.removed) for (const d of DIGITS[m]) removed.push([i, d]);
    if (!removed.length) { sayPractice(t('practiceNothing'), 'is-bad'); return; }
    const union = new Set();
    for (const s of p.steps) for (const [i, d] of s.elim) union.add(i * 10 + d);
    const bad = removed.find(([i, d]) => !union.has(i * 10 + d));
    if (bad) { sayPractice(t('practiceWrongElim', { c: W.cell(bad[0]), d: bad[1], tech: name }), 'is-bad'); p.helped = true; return; }
    const got = new Set(removed.map(([i, d]) => i * 10 + d));
    const full = p.steps.find((s) => s.elim.every(([i, d]) => got.has(i * 10 + d)));
    if (!full) { sayPractice(t('practiceGoodMore'), 'is-good'); return; }
    practiceSolved(full);
  }
  function practiceSolved(st) {
    const p = practice;
    p.solved = true;
    p.step = st;
    p.hintLevel = 4;
    const tr = store.training[p.def.id] || (store.training[p.def.id] = { done: 0, clean: 0, next: 0 });
    tr.done++;
    if (!p.helped && p.hintLevel <= 4 && !p.usedHint) tr.clean++;
    save();
    sayPractice(t('practiceGood', { tech: techName(st.t, st) }) + ' ' + X.hint(st, 4, lang, L.makeState(p.values, p.notes)).text, 'is-good');
    $('su-practice-check').hidden = true;
    $('su-practice-show').hidden = true;
    $('su-practice-hint').hidden = true;
    $('su-practice-next').hidden = false;
    const done = $('su-lesson-text').querySelector('.su-lesson-now');
    if (done) done.textContent = t('practiceDone', { n: tr.clean || 0 });
    drawPractice();
    $('su-practice-next').focus({ preventScroll: true });
  }
  function practiceHint() {
    const p = practice;
    if (!p) return;
    p.usedHint = true;
    p.hintLevel = Math.min(3, (p.hintLevel || 1) + 1);
    const h = X.hint(p.step, p.hintLevel, lang, L.makeState(p.values, p.notes));
    sayPractice(h.text);
    drawPractice();
  }
  function practiceShow() {
    const p = practice;
    if (!p) return;
    p.helped = true;
    p.usedHint = true;
    p.solved = true;
    p.hintLevel = 4;
    sayPractice(X.hint(p.step, 4, lang, L.makeState(p.values, p.notes)).text);
    $('su-practice-check').hidden = true;
    $('su-practice-show').hidden = true;
    $('su-practice-hint').hidden = true;
    $('su-practice-next').hidden = false;
    drawPractice();
  }

  async function playWithLesson() {
    if (!lesson) return;
    try { await libIndex(); } catch (e) { toast(t('loadFailed')); return; }
    const refs = lessonRefs(lesson.def);
    if (!refs.length) { toast(t('practiceNone')); return; }
    const tr = store.training[lesson.def.id] || (store.training[lesson.def.id] = { done: 0, clean: 0, next: 0 });
    const ref = refs[(tr.play = ((tr.play || 0) + 1)) % refs.length];
    const [lv, n] = ref.split(':').map(Number);
    openLibrary(lv, n, { tech: lesson.def.techs[0] });
  }

  // ── Typing a puzzle in ───────────────────────────────────────────────────

  let createBoard = null;
  const create = { values: new Int8Array(81), sel: 0, timer: 0, result: null };
  function openCreate() {
    show('create');
    if (!createBoard) createBoard = B.create($('su-create-boardhost'), { id: 'create' });
    drawCreate();
    checkCreate();
  }
  function drawCreate() {
    const conflicts = C.conflicts(create.values);
    createBoard.update({ values: create.values, givens: create.values, notes: new Uint16Array(81), colours: null, selected: create.sel, peers: true, conflicts });
  }
  // From the keys: a digit fills the cell and moves on. From the pad: the
  // same digit again empties the cell, and the cell stays picked.
  function createSet(d, typed) {
    if (create.sel < 0) return;
    if (typed) {
      create.values[create.sel] = d;
      if (create.sel < 80) create.sel++;
    } else create.values[create.sel] = create.values[create.sel] === d ? 0 : d;
    drawCreate();
    checkCreate();
  }
  // Typing a puzzle row by row: a digit, or 0, . or a space for an empty
  // cell, fills the cell and moves on; Backspace goes back.
  function createKey(e) {
    const dm = /^(?:Digit|Numpad)([0-9])$/.exec(e.code || '');
    const mv = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    const blank = (dm && dm[1] === '0') || e.key === '.' || e.key === ' ' || e.key === ',';
    if (dm && dm[1] !== '0') { e.preventDefault(); createSet(+dm[1], true); }
    else if (blank) { e.preventDefault(); create.values[create.sel] = 0; if (create.sel < 80) create.sel++; drawCreate(); checkCreate(); }
    else if (e.key === 'Backspace') { e.preventDefault(); if (!create.values[create.sel] && create.sel > 0) create.sel--; create.values[create.sel] = 0; drawCreate(); checkCreate(); }
    else if (e.key === 'Delete') { e.preventDefault(); create.values[create.sel] = 0; drawCreate(); checkCreate(); }
    else if (mv) { e.preventDefault(); create.sel = ((C.ROW[create.sel] + mv[0] + 9) % 9) * 9 + (C.COL[create.sel] + mv[1] + 9) % 9; drawCreate(); }
  }
  function sayCreate(text, cls) {
    const el = $('su-create-say');
    el.textContent = text;
    el.className = 'su-create-say' + (cls ? ' ' + cls : '');
  }
  function checkCreate() {
    clearTimeout(create.timer);
    create.result = null;
    $('su-create-play').disabled = true;
    const n = C.filled(create.values);
    if (C.conflicts(create.values).size) { sayCreate(t('clash'), 'is-bad'); return; }
    if (n < 17) { sayCreate(t('tooFew', { n })); return; }
    sayCreate(t('checking'));
    create.timer = setTimeout(() => {
      const r = C.solve(create.values, { limit: 2, nodeCap: 200000 });
      if (r.count === 0) { sayCreate(t('none'), 'is-bad'); return; }
      if (r.count !== 1) { sayCreate(r.count === -1 ? t('many') : t('many'), 'is-bad'); create.result = { many: true, solution: r.solution }; showOneButton(true); return; }
      const g = L.solve(create.values, { keepSteps: true, solution: r.solution });
      const counts = {};
      for (const st of g.steps) if (L.TECH[st.t].level >= 3) counts[st.t] = 1;
      const techs = Object.keys(counts).sort((a, b) => L.TECH[b].score - L.TECH[a].score).slice(0, 4).map((id) => techName(id));
      const level = g.level === 1 && C.filled(create.values) < 36 ? 2 : g.level;
      create.result = { level, score: g.score, solution: r.solution };
      sayCreate(t('unique', { level: levelName(level), techs: techs.length ? techs.join(', ') : techName(g.level >= 2 ? 'nakedSingle' : 'hiddenSingleBox') }), 'is-good');
      $('su-create-play').disabled = false;
      showOneButton(false);
    }, 120);
  }
  function showOneButton() { /* the result line says it all; Play opens only a proper puzzle */ }
  function createPlay() {
    if (!create.result || !create.result.level) return;
    const p = Int8Array.from(create.values);
    startGame(newGameObject(p, { id: 'own:' + C.format(p), kind: 'own', level: create.result.level, score: create.result.score }));
  }

  // ── Import: pictures and text ────────────────────────────────────────────

  let review = null;   // { image, corners, digits, conf, sel, warped }
  let reviewBoard = null;
  function openImport() {
    show('import');
    importStage('start');
  }
  function importStage(stage) {
    for (const s of ['start', 'camera', 'review', 'corners']) $('su-' + (s === 'start' ? 'import-start' : s)).hidden = s !== stage;
    if (stage === 'start') review = null;
  }

  function askPaste() {
    ask(t('pasteTitle'), t('pasteHelp'), [[t('cancel')], [t('open'), (text) => {
      const p = C.parse(text || '');
      if (!p) {
        const n = ((text || '').match(/[0-9.]/g) || []).length;
        toast(t('pasteBad', { n }), 3500);
        return;
      }
      openPuzzleText(p, 'imp');
    }, true]], true);
  }

  function openPuzzleText(p, kind) {
    const r = C.solve(p, { limit: 2, nodeCap: 300000 });
    if (r.count !== 1) {
      toast(t('notProper', { what: r.count === 0 ? t('whatNone') : t('whatMany') }), 4500);
      // let them see and fix it in the typing view
      create.values = Int8Array.from(p);
      openCreate();
      return;
    }
    const g = gradeOf(p, r.solution);
    startGame(newGameObject(p, { id: (kind || 'imp') + ':' + C.format(p), kind: kind || 'imp', level: g.level, score: g.score }));
  }

  async function fileChosen(file) {
    if (!file || !/^image\//.test(file.type || 'image/')) return;
    if (view !== 'import') show('import');
    importStage('review');
    sayReview(t('scanReading'));
    try {
      const img = await loadImage(file);
      await scanImage(img);
    } catch (e) {
      sayReview(t('scanNoGrid'), 'is-bad');
    }
  }
  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const url = typeof src === 'string' ? src : URL.createObjectURL(src);
      const img = new Image();
      img.onload = () => { resolve(img); if (typeof src !== 'string') setTimeout(() => URL.revokeObjectURL(url), 1000); };
      img.onerror = () => reject(new Error('image'));
      img.src = url;
    });
  }
  // The picture as grey levels, its long side at most `max` pixels.
  function imageGray(img, max, rotate) {
    const w0 = img.naturalWidth || img.videoWidth || img.width, h0 = img.naturalHeight || img.videoHeight || img.height;
    const k = Math.min(1, max / Math.max(w0, h0));
    let w = Math.round(w0 * k), h = Math.round(h0 * k);
    const turn = ((rotate || 0) % 4 + 4) % 4;
    const cw = turn % 2 ? h : w, ch = turn % 2 ? w : h;
    const cv = document.createElement('canvas');
    cv.width = cw; cv.height = ch;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.translate(cw / 2, ch / 2);
    cx.rotate(turn * Math.PI / 2);
    cx.drawImage(img, -w / 2, -h / 2, w, h);
    const data = cx.getImageData(0, 0, cw, ch);
    return { gray: SU_SCAN.toGray(data.data, cw, ch), w: cw, h: ch, canvas: cv };
  }

  async function scanImage(img, corners, rotate) {
    review = review && review.image === img ? review : { image: img, rotate: 0 };
    if (rotate !== undefined) review.rotate = rotate;
    const pic = imageGray(img, 1600, review.rotate);
    review.pic = pic;
    sayReview(SU_SCAN.ready() ? t('scanReading') : t('modelLoading'));
    await loadModel();
    let res = null;
    try {
      res = await inWorker({ scan: { gray: pic.gray, w: pic.w, h: pic.h, corners: corners || null } }, 30000);
    } catch (e) {
      res = SU_SCAN.scan(pic.gray, pic.w, pic.h, corners || null);
    }
    if (!res || !res.digits) {
      review.corners = corners || defaultCorners(pic.w, pic.h);
      sayReview(t('scanNoGrid'), 'is-bad');
      drawReviewPhoto(null);
      return;
    }
    review.corners = res.corners;
    const tidy = tidyReading(res.digits, res.conf);
    review.digits = tidy.digits;
    review.removed = tidy.removed;
    review.conf = Float32Array.from(res.conf);
    review.warped = res.warped;
    review.sel = -1;
    drawReviewPhoto(res.warped);
    if (!reviewBoard) reviewBoard = B.create($('su-review-boardhost'), { id: 'review' });
    drawReview();
    judgeReview();
  }
  function defaultCorners(w, h) {
    const m = Math.min(w, h) * 0.1;
    return [[m, m], [w - m, m], [w - m, h - m], [m, h - m]];
  }
  let modelPromise = null;
  function loadModel() {
    if (SU_SCAN.ready()) return Promise.resolve();
    if (!modelPromise) {
      modelPromise = fetch(DATA + 'digits.json?v=20261129b').then((r) => r.json()).then((m) => {
        SU_SCAN.setModel(m);
        return inWorker({ model: m }, 10000).catch(() => null);
      }).catch(() => { modelPromise = null; });
    }
    return modelPromise;
  }
  function drawReviewPhoto(warped) {
    const cv = $('su-review-canvas');
    const cx = cv.getContext('2d');
    if (warped) {
      cv.width = warped.size; cv.height = warped.size;
      const id = cx.createImageData(warped.size, warped.size);
      for (let i = 0; i < warped.data.length; i++) { const v = warped.data[i]; id.data[i * 4] = v; id.data[i * 4 + 1] = v; id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255; }
      cx.putImageData(id, 0, 0);
      $('su-review-caption').textContent = t('photoCaption');
    } else if (review && review.pic) {
      cv.width = review.pic.canvas.width; cv.height = review.pic.canvas.height;
      cx.drawImage(review.pic.canvas, 0, 0);
      $('su-review-caption').textContent = '';
    }
  }
  const tidyReading = (digits, conf) => C.tidyReading(digits, conf);

  function drawReview() {
    if (!review || !review.digits) return;
    const unsure = new Set();
    const notes = new Uint16Array(81);
    for (let i = 0; i < 81; i++) if (review.digits[i] && review.conf[i] < 0.9) unsure.add(i);
    if (review.removed) for (const [i, dg] of review.removed) if (!review.digits[i]) { notes[i] = BIT[dg]; unsure.add(i); }
    reviewBoard.update({ values: review.digits, givens: review.digits, notes, colours: null, selected: review.sel, peers: false, conflicts: C.conflicts(review.digits), unsure });
  }
  function sayReview(text, cls) {
    const el = $('su-review-say');
    el.textContent = text;
    el.className = 'su-review-say' + (cls ? ' ' + cls : '');
  }
  function judgeReview() {
    const n = C.filled(review.digits);
    let left = 0;
    if (review.removed) for (const [i] of review.removed) if (!review.digits[i]) left++;
    const read = t('scanRead', { n }) + (left ? ' ' + (left === 1 ? t('scanTidiedOne') : t('scanTidied', { n: left })) : '');
    $('su-review-play').disabled = true;
    if (C.conflicts(review.digits).size) { sayReview(read + ' ' + t('clash'), 'is-bad'); return; }
    const r = C.solve(review.digits, { limit: 2, nodeCap: 200000 });
    if (r.count === 1) { sayReview(read + ' ' + t('scanUnique'), 'is-good'); $('su-review-play').disabled = false; }
    else if (r.count === 0) sayReview(read + ' ' + t('scanNone'), 'is-bad');
    else sayReview(read + ' ' + t('scanMany'), 'is-bad');
  }
  function reviewTap(i) { if (!review) return; review.sel = i; drawReview(); }
  function reviewPress(d) {
    if (!review || review.sel < 0) return;
    review.digits[review.sel] = review.digits[review.sel] === d ? 0 : d;
    review.conf[review.sel] = 1;
    if (review.removed) review.removed.delete(review.sel);
    drawReview();
    judgeReview();
  }
  function reviewKey(e) {
    const dm = /^(?:Digit|Numpad)([0-9])$/.exec(e.code || '');
    if (dm && review && review.sel >= 0) { e.preventDefault(); const d = +dm[1]; if (d) reviewPress(d); else { review.digits[review.sel] = 0; drawReview(); judgeReview(); } return; }
    if ((e.key === 'Backspace' || e.key === 'Delete') && review && review.sel >= 0) { e.preventDefault(); review.digits[review.sel] = 0; drawReview(); judgeReview(); return; }
    const mv = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    if (mv && review) { e.preventDefault(); const i = review.sel < 0 ? 40 : review.sel; review.sel = ((C.ROW[i] + mv[0] + 9) % 9) * 9 + (C.COL[i] + mv[1] + 9) % 9; drawReview(); }
  }
  function reviewPlay() {
    if (!review || !review.digits) return;
    const p = Int8Array.from(review.digits);
    const r = C.solve(p, { limit: 2 });
    if (r.count !== 1) return;
    const g = gradeOf(p, r.solution);
    stopCamera();
    startGame(newGameObject(p, { id: 'imp:' + C.format(p), kind: 'imp', level: g.level, score: g.score }));
  }

  // Corners by hand
  let cornerDrag = -1;
  function openCorners() {
    if (!review || !review.pic) return;
    importStage('corners');
    drawCorners();
  }
  function drawCorners() {
    const cv = $('su-corners-canvas');
    const pic = review.pic;
    cv.width = pic.w; cv.height = pic.h;
    const cx = cv.getContext('2d');
    cx.drawImage(pic.canvas, 0, 0);
    const q = review.corners || defaultCorners(pic.w, pic.h);
    review.corners = q;
    const s = Math.max(pic.w, pic.h) / 600;
    cx.lineWidth = 3 * s;
    cx.strokeStyle = '#f08a4b';
    cx.fillStyle = 'rgba(240, 138, 75, 0.12)';
    cx.beginPath();
    q.forEach(([x, y], k) => (k ? cx.lineTo(x, y) : cx.moveTo(x, y)));
    cx.closePath();
    cx.fill();
    cx.stroke();
    for (const [x, y] of q) {
      cx.beginPath();
      cx.arc(x, y, 14 * s, 0, Math.PI * 2);
      cx.fillStyle = 'rgba(240, 138, 75, 0.9)';
      cx.fill();
      cx.lineWidth = 2 * s;
      cx.strokeStyle = '#fff';
      cx.stroke();
    }
  }
  function cornerPoint(ev) {
    const cv = $('su-corners-canvas');
    const r = cv.getBoundingClientRect();
    return [(ev.clientX - r.left) / r.width * cv.width, (ev.clientY - r.top) / r.height * cv.height];
  }

  // The live camera
  let stream = null, camTimer = 0, camStable = 0, camLast = null;
  async function startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast(t('cameraNo'), 3500); return; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    } catch (e) { toast(t('cameraNo'), 3500); return; }
    importStage('camera');
    const video = $('su-video');
    video.srcObject = stream;
    try { await video.play(); } catch (e) { /* plays when it can */ }
    $('su-camera-say').textContent = t('cameraAim');
    camStable = 0; camLast = null;
    loadModel();
    camTimer = setInterval(cameraLook, 220);
  }
  function stopCamera() {
    clearInterval(camTimer);
    camTimer = 0;
    if (stream) { for (const tr of stream.getTracks()) tr.stop(); stream = null; }
    const v = $('su-video');
    if (v) v.srcObject = null;
  }
  function cameraLook() {
    const video = $('su-video');
    if (!video.videoWidth) return;
    const pic = imageGray(video, 480, 0);
    const q = SU_SCAN.locate(pic.gray, pic.w, pic.h);
    const ov = $('su-camera-overlay');
    const r = ov.getBoundingClientRect();
    ov.width = Math.round(r.width * (window.devicePixelRatio || 1));
    ov.height = Math.round(r.height * (window.devicePixelRatio || 1));
    const cx = ov.getContext('2d');
    cx.clearRect(0, 0, ov.width, ov.height);
    if (!q) { camStable = 0; camLast = null; $('su-camera-say').textContent = t('cameraAim'); return; }
    // object-fit: cover mapping from video pixels to the overlay
    const k = Math.max(ov.width / pic.w, ov.height / pic.h);
    const ox = (ov.width - pic.w * k) / 2, oy = (ov.height - pic.h * k) / 2;
    cx.lineWidth = 4;
    cx.strokeStyle = '#3fb86e';
    cx.beginPath();
    q.forEach(([x, y], n) => (n ? cx.lineTo(ox + x * k, oy + y * k) : cx.moveTo(ox + x * k, oy + y * k)));
    cx.closePath();
    cx.stroke();
    const moved = camLast ? Math.max(...q.map(([x, y], n) => Math.hypot(x - camLast[n][0], y - camLast[n][1]))) : 1e9;
    camLast = q;
    camStable = moved < pic.w * 0.02 ? camStable + 1 : 0;
    $('su-camera-say').textContent = t('cameraFound');
    if (camStable >= 4) cameraShoot();
  }
  // How sharp a frame is: the energy of its edges (a Laplacian) on a small
  // grey copy. A hand's shake blurs digits into smudges and specks.
  function sharpness(canvas) {
    const w = 320, h = Math.max(1, Math.round(canvas.height * 320 / canvas.width));
    const small = document.createElement('canvas');
    small.width = w; small.height = h;
    const cx = small.getContext('2d', { willReadFrequently: true });
    cx.drawImage(canvas, 0, 0, w, h);
    const g = SU_SCAN.toGray(cx.getImageData(0, 0, w, h).data, w, h);
    let e = 0;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w];
      e += l * l;
    }
    return e / (w * h);
  }
  async function cameraShoot() {
    const video = $('su-video');
    if (!video.videoWidth) return;
    clearInterval(camTimer);
    // three frames a moment apart, and the sharpest of them
    let cv = null, best = -1;
    for (let k = 0; k < 3; k++) {
      if (k) await new Promise((r) => setTimeout(r, 110));
      const frame = document.createElement('canvas');
      frame.width = video.videoWidth; frame.height = video.videoHeight;
      frame.getContext('2d').drawImage(video, 0, 0);
      const sh = sharpness(frame);
      if (sh > best) { best = sh; cv = frame; }
    }
    stopCamera();
    const img = await loadImage(cv.toDataURL('image/jpeg', 0.92));
    importStage('review');
    sayReview(t('scanReading'));
    await scanImage(img);
  }

  // ── Statistics ───────────────────────────────────────────────────────────

  function renderStats() {
    const cards = $('su-stat-cards');
    cards.textContent = '';
    const all = Object.values(store.stats);
    const solved = all.reduce((n, s) => n + (s.solved || 0), 0);
    const time = all.reduce((n, s) => n + (s.time || 0), 0);
    const streak = dailyStreak();
    const lessons = Object.values(store.training).filter((x) => x.done).length;
    for (const [v, k] of [[solved, 'totalSolved'], [fmtTime(time), 'totalTime'], [streak.current, 'streak'], [streak.best, 'bestStreak'], [lessons, 'lessonsDone']]) {
      const d = document.createElement('div'); d.className = 'su-stat';
      const b = document.createElement('b'); b.textContent = String(v);
      const s = document.createElement('small'); s.textContent = t(k);
      d.append(b, s);
      cards.appendChild(d);
    }
    const tbl = $('su-stat-table');
    tbl.textContent = '';
    const head = document.createElement('tr');
    for (const k of ['perLevel', 'totalSolved', 'best', 'average', 'noHints']) { const th = document.createElement('th'); th.textContent = t(k); head.appendChild(th); }
    const thead = document.createElement('thead'); thead.appendChild(head);
    const tbody = document.createElement('tbody');
    for (const lv of LEVEL_IDS) {
      const s = store.stats[lv] || {};
      const tr = document.createElement('tr');
      const name = document.createElement('td');
      const dot = document.createElement('i'); dot.className = 'su-lvdot'; dot.style.setProperty('--lv', LV_COLOUR(lv));
      name.append(dot, document.createTextNode(levelName(lv)));
      tr.appendChild(name);
      for (const v of [s.solved || 0, s.best ? fmtTime(s.best) : '–', s.solved ? fmtTime(s.time / s.solved) : '–', s.clean || 0]) {
        const td = document.createElement('td'); td.textContent = String(v); tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    tbl.append(thead, tbody);
  }

  // ── Settings ─────────────────────────────────────────────────────────────

  function openSettings() {
    const body = $('su-settings-body');
    body.textContent = '';
    const seg = (title, help, key, options) => {
      const box = document.createElement('div'); box.className = 'su-set';
      const h = document.createElement('div'); h.className = 'su-set-title'; h.textContent = title;
      box.appendChild(h);
      if (help) { const p = document.createElement('div'); p.className = 'su-set-help'; p.textContent = help; box.appendChild(p); }
      const g = document.createElement('div'); g.className = 'su-seg'; g.setAttribute('role', 'radiogroup'); g.setAttribute('aria-label', title);
      for (const [value, label] of options) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'su-seg-btn';
        b.setAttribute('role', 'radio');
        b.dataset.set = key;
        b.dataset.value = value;
        b.setAttribute('aria-checked', String((key === 'lang' ? lang : S()[key]) === value));
        b.setAttribute('aria-selected', String((key === 'lang' ? lang : S()[key]) === value));
        b.textContent = label;
        if (key === 'lang') b.lang = value;
        b.addEventListener('click', () => {
          if (key === 'lang') setLang(value); else { S()[key] = value; save(); applySettings(); }
          openSettings();
        });
        g.appendChild(b);
      }
      box.appendChild(g);
      body.appendChild(box);
    };
    seg(t('setLang'), '', 'lang', [['en', 'English'], ['sv', 'Svenska']]);
    seg(t('setMistakes'), t('setMistakesHelp'), 'mistakes', [['show', t('mistakesShow')], ['clash', t('mistakesClash')], ['never', t('mistakesNever')]]);
    const helpers = document.createElement('div'); helpers.className = 'su-set';
    const hh = document.createElement('div'); hh.className = 'su-set-title'; hh.textContent = t('setHelpers');
    helpers.appendChild(hh);
    for (const [key, word] of [['peers', 'setPeers'], ['same', 'setSame'], ['autoNotes', 'setAutoNotes'], ['counts', 'setCounts'], ['timer', 'setTimer'], ['coords', 'setCoords'], ['celebrate', 'setCelebrate']]) {
      const label = document.createElement('label'); label.className = 'su-check';
      const input = document.createElement('input'); input.type = 'checkbox'; input.checked = !!S()[key]; input.dataset.set = key;
      input.addEventListener('change', () => { S()[key] = input.checked; save(); applySettings(); });
      const span = document.createElement('span'); span.textContent = t(word);
      label.append(input, span);
      helpers.appendChild(label);
    }
    body.appendChild(helpers);
    seg(t('setNotesStart'), '', 'notesStart', [['empty', t('notesEmpty')], ['all', t('notesAll')]]);
    seg(t('setHints'), '', 'hintStyle', [['steps', t('hintsSteps')], ['all', t('hintsAll')]]);
    const data = document.createElement('div'); data.className = 'su-set';
    const dh = document.createElement('div'); dh.className = 'su-set-title'; dh.textContent = t('setData');
    const reset = document.createElement('button'); reset.type = 'button'; reset.className = 'su-btn'; reset.textContent = t('resetAll');
    reset.addEventListener('click', () => ask(t('askResetAll'), t('askResetAllText'), [[t('no')], [t('yes'), () => {
      try { localStorage.removeItem(KEY); } catch (e) { /* none */ }
      store = blank();
      game = null;
      closeDialog($('su-settings'));
      applySettings();
      show('home');
    }, true]]));
    data.append(dh, reset);
    body.appendChild(data);
    if (!$('su-settings').open) openDialog($('su-settings'));
  }
  function applySettings() {
    const root = $('su');
    root.classList.toggle('show-coords', !!S().coords);
    root.classList.toggle('hide-counts', !S().counts);
    renderAll();
  }

  // ── Language ─────────────────────────────────────────────────────────────

  function setLang(l) {
    lang = l === 'sv' ? 'sv' : 'en';
    S().lang = lang;
    document.documentElement.lang = lang;
    save();
    translate();
    if (view === 'home') renderHome();
    else if (view === 'library') renderLibrary();
    else if (view === 'daily') renderDaily();
    else if (view === 'train') renderLessons();
    else if (view === 'stats') renderStats();
    else if (view === 'lesson' && lesson && !practice) openLesson(lesson.def.id);
    else if (view === 'game') renderAll();
    const titles = { home: 'sudoku', library: 'library', daily: 'daily', train: 'training', import: 'import', create: 'create', stats: 'stats' };
    if (titles[view]) setTitle(t(titles[view]));
  }
  function translate() {
    for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
    for (const el of document.querySelectorAll('[data-t-label]')) {
      const w = t(el.dataset.tLabel);
      el.setAttribute('aria-label', w);
      el.title = w;
    }
    $('su-pad').setAttribute('aria-label', lang === 'sv' ? 'Siffror' : 'Digits');
  }

  // ── Help ─────────────────────────────────────────────────────────────────

  const HELP = {
    en: [
      ['How to play', [
        'Fill the grid so that every row, every column and every 3 × 3 box holds each of the digits 1 to 9 exactly once. The puzzle’s own digits (the clues) stand in bold; yours are blue.',
        'Pick a cell, then a digit. Or pick a digit first (with no cell picked) and tap every cell it goes in: the digit stays chosen, and every place where it is or may go lights up.',
        'Notes: turn on Notes (or hold Shift) to jot the candidates a cell may hold. Fill in notes writes them all at once. With “Remove notes when a digit is placed” on, the notes tidy themselves.',
        'Colour: paint cells in six colours, for colouring techniques or to mark ideas. Undo and Redo go back and forth through every move; a save point lets you try something and return.',
      ]],
      ['Hints', [
        'A hint comes in four steps: the name of the technique, where to look, the pattern drawn on the board, and what it does and why. Press Show more for each step, and Do it to carry it out. A hint first points out a wrong digit or a note that leaves out the right digit.',
        'Solution path lists every step from here to the end, the technique of each and the level; tap a step to see it on the board. All steps here lists every step there is in the position now, from every technique.',
      ]],
      ['Levels', [
        'Every puzzle has one solution and is graded by the hardest technique it needs when it is solved one easiest step at a time: Beginner (hidden singles, 36 or more clues), Easy (singles), Medium (locked candidates, pairs, triples), Hard (quads, X-Wing, Swordfish, Skyscraper, 2-String Kite, XY-Wing, XYZ-Wing), Expert (turbot fish, empty rectangle, W-Wing, colouring, unique rectangles, BUG+1, finned fish, Jellyfish), Master (chains, Sue de Coq, almost locked sets) and Extreme (forcing chains).',
        'The library has 10,000 puzzles of each level, made and graded for this page by its own generator and solver, numbered from the gentlest to the hardest of the level. New random makes a fresh one on the spot.',
      ]],
      ['Techniques', [
        'Each lesson explains a technique and shows it on a real position. Practise serves positions where it is the next step: remove the candidates it removes (or place its digit) and press Check. Play a puzzle with it starts a whole puzzle that needs it.',
        'The techniques are known by the names the solving community uses for them, as on HoDoKu’s technique pages (hodoku.sourceforge.net).',
      ]],
      ['From a photo', [
        'Take a photo of a printed sudoku, choose a picture or a screenshot, or aim the live camera: the page finds the grid, straightens it and reads the digits. The live camera takes the sharpest of three frames once the grid holds still. Marks much fainter than the printed digits (the paper’s grain, the other side of a newspaper showing through) are not taken for digits, and a digit that would make the puzzle impossible is left out and shown small in its cell, ringed, to be put back with a tap if it is really there. Check the digits against the picture, correct a cell by tapping it, and play. If the grid is not found, drag its corners by hand. The picture is read on your device and never sent anywhere.',
        'Paste text: 81 cells in reading order, with 0 or . for an empty cell.',
      ]],
      ['Keys', [
        '<kbd>1</kbd>–<kbd>9</kbd> a digit · <kbd>Shift</kbd>+digit a note · <kbd>arrows</kbd> move (with <kbd>Shift</kbd>: to the next empty cell) · <kbd>Backspace</kbd> erase · <kbd>N</kbd> or <kbd>Space</kbd> notes on/off · <kbd>C</kbd> colour · <kbd>F</kbd> fill in notes · <kbd>H</kbd> hint (again for more) · <kbd>Enter</kbd> carry out the hint · <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>Z</kbd> undo, with <kbd>Shift</kbd> redo · <kbd>P</kbd> pause · <kbd>Esc</kbd> close or deselect.',
      ]],
      ['Your data', [
        'Games, statistics, settings and training are kept in this browser only. The daily puzzles are the same for everyone who plays here.',
      ]],
    ],
    sv: [
      ['Så spelar du', [
        'Fyll rutnätet så att varje rad, varje kolumn och varje 3 × 3-box har var och en av siffrorna 1 till 9 exakt en gång. Pusslets egna siffror (ledtrådarna) står i fetstil; dina är blå.',
        'Välj en ruta och sedan en siffra. Eller välj en siffra först (utan vald ruta) och tryck på varje ruta där den ska stå: siffran förblir vald, och varje plats där den står eller kan stå lyser upp.',
        'Anteckningar: slå på Anteckna (eller håll Shift) för att skriva upp kandidaterna en ruta kan ha. Fyll i anteckningar skriver alla på en gång. Med ”Ta bort anteckningar när en siffra ställs ut” påslaget städar anteckningarna sig själva.',
        'Färg: måla rutor i sex färger, för färgningstekniker eller för att markera idéer. Ångra och Gör om går fram och tillbaka genom varje drag; en sparpunkt låter dig pröva något och komma tillbaka.',
      ]],
      ['Ledtrådar', [
        'En ledtråd kommer i fyra steg: teknikens namn, var du ska titta, mönstret ritat på brädet, och vad det gör och varför. Tryck Visa mer för varje steg, och Gör det för att utföra det. En ledtråd pekar först ut en felaktig siffra eller en anteckning som saknar rätt siffra.',
        'Lösningsväg listar varje steg härifrån till slutet, med teknik och nivå; tryck på ett steg för att se det på brädet. Alla steg här listar varje steg som finns i ställningen nu, från alla tekniker.',
      ]],
      ['Nivåer', [
        'Varje pussel har en lösning och graderas efter den svåraste teknik det behöver när det löses ett lättaste steg i taget: Nybörjare (gömda singlar, 36 ledtrådar eller fler), Lätt (singlar), Medel (låsta kandidater, par, tripplar), Svår (kvartetter, X-Wing, Swordfish, Skyscraper, 2-String Kite, XY-Wing, XYZ-Wing), Expert (turbot fish, empty rectangle, W-Wing, färgning, unika rektanglar, BUG+1, fiskar med fena, Jellyfish), Mästare (kedjor, Sue de Coq, nästan låsta grupper) och Extrem (tvingande kedjor).',
        'Biblioteket har 10 000 pussel av varje nivå, gjorda och graderade för den här sidan av dess egen generator och lösare, numrerade från det mildaste till det svåraste i nivån. Nytt slumpat gör ett nytt på stället.',
      ]],
      ['Tekniker', [
        'Varje lektion förklarar en teknik och visar den på en riktig ställning. Öva ger ställningar där den är nästa steg: ta bort kandidaterna den tar bort (eller ställ ut dess siffra) och tryck Kontrollera. Spela ett pussel med den startar ett helt pussel som behöver den.',
        'Teknikerna har de namn som lösare världen över använder, som på HoDoKus tekniksidor (hodoku.sourceforge.net).',
      ]],
      ['Från ett foto', [
        'Fotografera ett tryckt sudoku, välj en bild eller en skärmbild, eller sikta med kameran direkt: sidan hittar rutnätet, rätar upp det och läser siffrorna. Kameran tar den skarpaste av tre bilder när rutnätet står still. Märken som är mycket svagare än de tryckta siffrorna (papperets struktur, en tidnings baksida som lyser igenom) tas inte för siffror, och en siffra som skulle göra pusslet olösligt lämnas bort och visas liten i sin ruta, inringad, så att du kan sätta tillbaka den med ett tryck om den verkligen står där. Jämför med bilden, rätta en ruta genom att trycka på den, och spela. Hittas inte rutnätet kan du dra hörnen för hand. Bilden läses på din enhet och skickas aldrig någonstans.',
        'Klistra in text: 81 rutor i läsordning, med 0 eller . för en tom ruta.',
      ]],
      ['Tangenter', [
        '<kbd>1</kbd>–<kbd>9</kbd> en siffra · <kbd>Shift</kbd>+siffra en anteckning · <kbd>pilar</kbd> flytta (med <kbd>Shift</kbd>: till nästa tomma ruta) · <kbd>Backsteg</kbd> sudda · <kbd>N</kbd> eller <kbd>mellanslag</kbd> anteckna av/på · <kbd>C</kbd> färg · <kbd>F</kbd> fyll i anteckningar · <kbd>H</kbd> ledtråd (igen för mer) · <kbd>Enter</kbd> utför ledtråden · <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>Z</kbd> ångra, med <kbd>Shift</kbd> gör om · <kbd>P</kbd> paus · <kbd>Esc</kbd> stäng eller avmarkera.',
      ]],
      ['Dina uppgifter', [
        'Spel, statistik, inställningar och träning sparas bara i den här webbläsaren. Dagens pussel är samma för alla som spelar här.',
      ]],
    ],
  };
  function openHelp() {
    const body = $('su-help-body');
    body.textContent = '';
    for (const [head, paras] of HELP[lang]) {
      const h = document.createElement('h3');
      h.textContent = head;
      body.appendChild(h);
      for (const para of paras) {
        const p = document.createElement('p');
        // only <kbd> is markup here, and the text is the page's own
        const parts = para.split(/(<kbd>.*?<\/kbd>)/);
        for (const part of parts) {
          const m = /^<kbd>(.*)<\/kbd>$/.exec(part);
          if (m) { const k = document.createElement('kbd'); k.textContent = m[1]; p.appendChild(k); } else if (part) p.appendChild(document.createTextNode(part));
        }
        body.appendChild(p);
      }
    }
    openDialog($('su-help'));
  }

  // ── Printing ─────────────────────────────────────────────────────────────

  const printOpts = { what: 'this', level: 3, per: 4, pages: 1, solutions: false };
  function openPrint(what) {
    printOpts.what = what || (game ? 'this' : 'lib');
    if (view === 'library') { printOpts.what = 'lib'; printOpts.level = libLevel; }
    renderPrint();
    openDialog($('su-print'));
  }
  function renderPrint() {
    const body = $('su-print-body');
    body.textContent = '';
    const seg = (title, key, options) => {
      const box = document.createElement('div'); box.className = 'su-set';
      const h = document.createElement('div'); h.className = 'su-set-title'; h.textContent = title;
      const g = document.createElement('div'); g.className = 'su-seg';
      for (const [value, label] of options) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'su-seg-btn';
        b.setAttribute('aria-selected', String(printOpts[key] === value));
        b.textContent = label;
        b.addEventListener('click', () => { printOpts[key] = value; renderPrint(); });
        g.appendChild(b);
      }
      box.append(h, g);
      body.appendChild(box);
    };
    if (game) seg(t('printWhat'), 'what', [['this', t('printThis')], ['lib', t('printLib')]]);
    if (printOpts.what === 'lib') {
      seg(t('printLevel'), 'level', LEVEL_IDS.map((lv) => [lv, levelName(lv)]));
      seg(t('printPer'), 'per', [[1, '1'], [2, '2'], [4, '4'], [6, '6']]);
      seg(t('printPages'), 'pages', [[1, '1'], [2, '2'], [3, '3'], [5, '5']]);
    }
    const box = document.createElement('div'); box.className = 'su-set';
    const label = document.createElement('label'); label.className = 'su-check';
    const input = document.createElement('input'); input.type = 'checkbox'; input.checked = printOpts.solutions;
    input.addEventListener('change', () => { printOpts.solutions = input.checked; });
    const span = document.createElement('span'); span.textContent = t('printSolutions');
    label.append(input, span);
    box.appendChild(label);
    body.appendChild(box);
    const foot = document.createElement('div'); foot.className = 'su-row su-row-end';
    const go = document.createElement('button'); go.type = 'button'; go.className = 'su-btn su-btn-go'; go.id = 'su-print-go';
    go.innerHTML = ICONS.print;
    go.appendChild(document.createTextNode(t('printGo')));
    go.addEventListener('click', doPrint);
    foot.appendChild(go);
    body.appendChild(foot);
  }
  async function doPrint() {
    const items = [];
    if (printOpts.what === 'this' && game) items.push({ values: game.givens, caption: gameTitle(game), solution: game.solution });
    else {
      const per = printOpts.per, count = per * printOpts.pages;
      let n = await nextUnplayed(printOpts.level);
      for (let k = 0; k < count; k++, n++) {
        try {
          const { puzzle } = await libPuzzle(printOpts.level, n);
          items.push({ values: puzzle, caption: `${levelName(printOpts.level)} #${n}`, solution: C.solve(puzzle, { limit: 1 }).solution });
        } catch (e) { break; }
      }
    }
    const out = $('su-printout');
    out.textContent = '';
    const per = printOpts.what === 'this' ? 1 : printOpts.per;
    const pageOf = (list, sol) => {
      for (let k = 0; k < list.length; k += per) {
        const page = document.createElement('div');
        page.className = `su-printpage n${per}`;
        for (const it of list.slice(k, k + per)) {
          const fig = document.createElement('figure');
          fig.innerHTML = B.svg(sol ? it.solution : it.values, { size: 450, ink: '#111', user: '#111', thick: 3, thin: 1, givens: sol ? it.values : null });
          const cap = document.createElement('figcaption');
          cap.textContent = (sol ? t('solution') + ' · ' : '') + it.caption + ' · ' + t('printFooter');
          fig.appendChild(cap);
          page.appendChild(fig);
        }
        out.appendChild(page);
      }
    };
    pageOf(items, false);
    if (printOpts.solutions) pageOf(items, true);
    closeDialog($('su-print'));
    setTimeout(() => window.print(), 50);
  }

  // ── Sharing and copying ──────────────────────────────────────────────────

  function shareLink(p) {
    return `${location.origin}${location.pathname}#p=${C.format(p, '0')}`;
  }
  async function sharePuzzle() {
    const url = shareLink(game.givens);
    if (navigator.share) {
      try { await navigator.share({ title: 'Sudoku', text: gameTitle(game), url }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    copyText(url, t('linkCopied'));
  }
  async function copyText(text, done) {
    try {
      await navigator.clipboard.writeText(text);
      toast(done || t('copied'));
    } catch (e) {
      ask(t('copyText'), '', [[t('ok')]], false, text);
    }
  }

  // ── Little UI pieces ─────────────────────────────────────────────────────

  let toastTimer = 0;
  function toast(text, ms) {
    const el = $('su-toast');
    el.textContent = text;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, ms || 2200);
  }
  function hideToast() { $('su-toast').hidden = true; }

  function openDialog(d) {
    if (d.open) return;
    try { d.showModal(); } catch (e) { d.setAttribute('open', ''); }
  }
  function closeDialog(d) {
    if (d.open) d.close();
  }

  // ask(title, text, [[label, fn, primary]...], withInput, inputValue)
  function ask(title, text, buttons, withInput, value) {
    const d = $('su-ask');
    $('su-ask-title').textContent = title;
    $('su-ask-text').textContent = text;
    $('su-ask-text').hidden = !text;
    const input = $('su-ask-input');
    input.hidden = !withInput && value === undefined;
    input.value = value || '';
    const foot = $('su-ask-foot');
    foot.textContent = '';
    for (const [label, fn, primary] of buttons) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'su-btn' + (primary ? ' su-btn-go' : '');
      b.textContent = label;
      b.addEventListener('click', () => { closeDialog(d); if (fn) fn(input.value); });
      foot.appendChild(b);
    }
    openDialog(d);
    if (!input.hidden) setTimeout(() => { input.focus(); if (value) input.select(); }, 30);
  }

  // A dialog closed by a pointer leaves the focus on nothing in particular,
  // so Enter does not reopen it (a click's detail is > 0).
  function blurAfterPointer(e) {
    if (e.detail > 0 && e.currentTarget && e.currentTarget.blur) e.currentTarget.blur();
  }

  // ── Wiring ───────────────────────────────────────────────────────────────

  function buildPads() {
    const make = (host, onPress, withCount) => {
      host.textContent = '';
      for (let d = 1; d <= 9; d++) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'su-key';
        b.dataset.d = String(d);
        b.textContent = String(d);
        if (withCount) b.appendChild(document.createElement('small'));
        b.addEventListener('click', (e) => { onPress(d); blurAfterPointer(e); });
        host.appendChild(b);
      }
    };
    make($('su-pad'), press, true);
    make($('su-practice-pad'), practicePress, false);
    make($('su-review-pad'), reviewPress, false);
    make($('su-create-pad'), createSet, false);
    const sw = $('su-colours');
    sw.textContent = '';
    for (let k = 0; k <= 6; k++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'su-swatch';
      b.dataset.k = String(k);
      b.setAttribute('aria-label', k ? `${t('colour')} ${k}` : t('erase'));
      b.addEventListener('click', () => { if (!game || sel < 0) return; if (k) setColour(sel, k); else if (game.colours[sel]) setColour(sel, game.colours[sel]); });
      sw.appendChild(b);
    }
  }

  function wire() {
    board = B.create($('su-board'), { id: 'game', label: 'Sudoku', words: cellWords });
    board.root.addEventListener('pointerdown', (e) => {
      const i = board.cellOfEvent(e);
      if (i < 0) return;
      e.preventDefault();
      tapCell(i, e);
    });
    $('su-back').addEventListener('click', () => { if (history.state && history.state.su) history.back(); else goBack(); });
    $('su-helpbtn').addEventListener('click', openHelp);
    $('su-setbtn').addEventListener('click', openSettings);
    $('su-menubtn').addEventListener('click', (e) => { e.stopPropagation(); if ($('su-menu').hidden) openMenu(e.currentTarget); else closeMenu(); });
    $('su-menu').addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) menuAct(b.dataset.act); });
    document.addEventListener('pointerdown', (e) => { if (!$('su-menu').hidden && !e.target.closest('#su-menu') && !e.target.closest('#su-menubtn, #su-menubtn2')) closeMenu(); }, true);
    $('su-timer').addEventListener('click', (e) => { setPaused(!paused); blurAfterPointer(e); });
    $('su-timer2').addEventListener('click', (e) => { setPaused(!paused); blurAfterPointer(e); });
    $('su-back2').addEventListener('click', () => $('su-back').click());
    $('su-menubtn2').addEventListener('click', (e) => { e.stopPropagation(); if ($('su-menu').hidden) openMenu(e.currentTarget); else closeMenu(); });
    $('su-resume').addEventListener('click', () => setPaused(false));
    $('su-undo').addEventListener('click', (e) => { undo(); blurAfterPointer(e); });
    $('su-redo').addEventListener('click', (e) => { redo(); blurAfterPointer(e); });
    $('su-erase').addEventListener('click', (e) => { eraseCell(sel); blurAfterPointer(e); });
    $('su-notes').addEventListener('click', (e) => { setMode(mode === 'notes' ? 'pen' : 'notes'); blurAfterPointer(e); });
    $('su-colour').addEventListener('click', (e) => { setMode(mode === 'colour' ? 'pen' : 'colour'); blurAfterPointer(e); });
    $('su-hintbtn').addEventListener('click', (e) => { askHint(); blurAfterPointer(e); });
    $('su-hint-more').addEventListener('click', moreHint);
    $('su-hint-apply').addEventListener('click', applyHint);
    $('su-hint-close').addEventListener('click', () => { hint = null; renderAll(); });
    $('su-hint-lesson').addEventListener('click', () => { if (hint) { const id = LS.OF_TECH[hint.step.t]; hint = null; if (id) openLesson(id); } });
    $('su-fillnotes').addEventListener('click', fillNotes);
    $('su-analysis').addEventListener('click', () => openAnalysis(false));
    $('su-analysis-close').addEventListener('click', closeAnalysis);
    $('su-analysis-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (!b) return; analysisTab = b.dataset.tab; endPreview(); renderAnalysis(); });
    $('su-steps').addEventListener('click', (e) => { const b = e.target.closest('.su-step'); if (b) previewStep(+b.dataset.k); });
    // tapping beside the board lets go of the cell and the digit
    $('su-game').addEventListener('pointerdown', (e) => {
      if (e.target.closest('.su-board, .su-panel, .su-analysis, button')) return;
      if (sel >= 0 || lock) { sel = -1; lock = 0; renderAll(); }
    });

    // home
    $('su-tile-daily').addEventListener('click', () => show('daily'));
    $('su-tile-library').addEventListener('click', () => show('library'));
    $('su-tile-train').addEventListener('click', () => show('train'));
    $('su-tile-import').addEventListener('click', openImport);
    $('su-tile-create').addEventListener('click', openCreate);
    $('su-tile-stats').addEventListener('click', () => show('stats'));

    // library
    $('su-lib-grid').addEventListener('click', (e) => { const b = e.target.closest('.su-libcell'); if (b) openLibrary(libLevel, +b.dataset.n); });
    $('su-lib-prev').addEventListener('click', () => { libPage--; renderLibrary(); });
    $('su-lib-nextpage').addEventListener('click', () => { libPage++; renderLibrary(); });
    $('su-lib-next').addEventListener('click', async () => openLibrary(libLevel, await nextUnplayed(libLevel)));
    $('su-lib-random').addEventListener('click', () => makeNew(libLevel));
    $('su-lib-print').addEventListener('click', () => openPrint('lib'));
    $('su-lib-jump').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const n = parseInt(e.target.value, 10);
      if (n >= 1 && n <= libCount(libLevel)) openLibrary(libLevel, n);
    });

    // lessons
    $('su-lesson-step').addEventListener('click', lessonNext);
    $('su-lesson-practise').addEventListener('click', startPractice);
    $('su-lesson-play').addEventListener('click', playWithLesson);
    $('su-practice-check').addEventListener('click', practiceCheck);
    $('su-practice-hint').addEventListener('click', practiceHint);
    $('su-practice-show').addEventListener('click', practiceShow);
    $('su-practice-next').addEventListener('click', startPractice);
    $('su-lesson-boardhost').addEventListener('pointerdown', (e) => {
      if (!lessonBoard || !practice) return;
      const i = lessonBoard.cellOfEvent(e);
      if (i >= 0) { e.preventDefault(); practiceTap(i); }
    });

    // create
    $('su-create-boardhost').addEventListener('pointerdown', (e) => {
      if (!createBoard) return;
      const i = createBoard.cellOfEvent(e);
      if (i >= 0) { e.preventDefault(); create.sel = i; drawCreate(); }
    });
    $('su-create-clear').addEventListener('click', () => { create.values = new Int8Array(81); create.sel = 0; drawCreate(); checkCreate(); });
    $('su-create-paste').addEventListener('click', () => ask(t('pasteTitle'), t('pasteHelp'), [[t('cancel')], [t('open'), (text) => {
      const p = C.parse(text || '');
      if (!p) { toast(t('pasteBad', { n: ((text || '').match(/[0-9.]/g) || []).length }), 3500); return; }
      create.values = p; drawCreate(); checkCreate();
    }, true]], true));
    $('su-create-play').addEventListener('click', createPlay);

    // import
    for (const id of ['su-file-camera', 'su-file-pick']) {
      $(id).addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) fileChosen(f); });
    }
    $('su-live').addEventListener('click', startCamera);
    $('su-paste-text').addEventListener('click', askPaste);
    $('su-camera-cancel').addEventListener('click', () => { stopCamera(); importStage('start'); });
    $('su-camera-shoot').addEventListener('click', cameraShoot);
    $('su-review-boardhost').addEventListener('pointerdown', (e) => {
      if (!reviewBoard) return;
      const i = reviewBoard.cellOfEvent(e);
      if (i >= 0) { e.preventDefault(); reviewTap(i); }
    });
    $('su-review-play').addEventListener('click', reviewPlay);
    $('su-review-again').addEventListener('click', () => importStage('start'));
    $('su-review-rotate').addEventListener('click', () => { if (review && review.image) { importStage('review'); sayReview(t('scanReading')); scanImage(review.image, null, (review.rotate || 0) + 1); } });
    $('su-review-corners').addEventListener('click', openCorners);
    $('su-corners-cancel').addEventListener('click', () => importStage('review'));
    $('su-corners-read').addEventListener('click', () => { importStage('review'); sayReview(t('scanReading')); scanImage(review.image, review.corners); });
    const cv = $('su-corners-canvas');
    cv.addEventListener('pointerdown', (e) => {
      if (!review || !review.corners) return;
      const [x, y] = cornerPoint(e);
      let best = -1, bd = Infinity;
      review.corners.forEach(([cx, cy], k) => { const d = Math.hypot(cx - x, cy - y); if (d < bd) { bd = d; best = k; } });
      cornerDrag = best;
      cv.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    cv.addEventListener('pointermove', (e) => {
      if (cornerDrag < 0) return;
      const [x, y] = cornerPoint(e);
      review.corners[cornerDrag] = [Math.max(0, Math.min(cv.width, x)), Math.max(0, Math.min(cv.height, y))];
      drawCorners();
    });
    cv.addEventListener('pointerup', () => { cornerDrag = -1; });

    // stats
    $('su-stats-reset').addEventListener('click', () => ask(t('askReset'), t('askResetText'), [[t('no')], [t('yes'), () => {
      store.stats = {}; store.solved = {}; store.times = {}; store.daily = {};
      save(); renderStats();
    }, true]]));

    // solved card
    $('su-solved-home').addEventListener('click', () => { closeDialog($('su-solved')); show('home'); });
    $('su-solved-path').addEventListener('click', () => { closeDialog($('su-solved')); openAnalysis(true); });
    $('su-solved-next').addEventListener('click', async () => {
      closeDialog($('su-solved'));
      const g = game;
      if (!g) { show('home'); return; }
      if (g.kind === 'daily') { show('daily'); return; }
      if (g.kind === 'lib') { openLibrary(g.level, await nextUnplayed(g.level, g.n + 1)); return; }
      if (g.kind === 'gen' && g.level) { makeNew(g.level); return; }
      if (g.level) { newAtLevel(g.level); return; }
      show('home');
    });

    // dialogs: close buttons, and blur after a pointer
    for (const d of document.querySelectorAll('.su-dialog')) {
      d.addEventListener('click', (e) => {
        const b = e.target.closest('[data-close]');
        if (b) { closeDialog(d); if (e.detail > 0 && document.activeElement) document.activeElement.blur(); }
        else if (e.target === d) closeDialog(d);
      });
      d.addEventListener('close', () => { if (view === 'game') renderAll(); });
    }

    document.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', () => { tick(); if (document.hidden) save(true); });
    window.addEventListener('pagehide', () => { tick(); save(true); });
    window.addEventListener('popstate', () => {
      if (document.querySelector('dialog[open]')) { for (const d of document.querySelectorAll('dialog[open]')) closeDialog(d); try { history.pushState({ su: view }, ''); } catch (e) { /* none */ } return; }
      if (view !== 'home') goBackFromHistory();
    });

    // pictures from anywhere: paste and drop
    document.addEventListener('paste', (e) => {
      if (/INPUT|TEXTAREA/.test((e.target && e.target.tagName) || '')) return;
      const items = e.clipboardData ? [...e.clipboardData.items] : [];
      const img = items.find((it) => it.type && it.type.startsWith('image/'));
      if (img) { e.preventDefault(); fileChosen(img.getAsFile()); return; }
      const text = e.clipboardData ? e.clipboardData.getData('text') : '';
      const p = C.parse(text || '');
      if (p) { e.preventDefault(); openPuzzleText(p, 'imp'); }
    });
    let dragDepth = 0;
    document.addEventListener('dragenter', (e) => { if (e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files')) { dragDepth++; $('su-drop').hidden = false; } });
    document.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) $('su-drop').hidden = true; });
    document.addEventListener('dragover', (e) => { if (e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files')) e.preventDefault(); });
    document.addEventListener('drop', (e) => {
      dragDepth = 0;
      $('su-drop').hidden = true;
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f && /^image\//.test(f.type)) { e.preventDefault(); fileChosen(f); }
    });

    timerHandle = setInterval(tick, 500);
  }
  function goBackFromHistory() {
    if (view === 'lesson' && practice) { endPractice(); try { history.pushState({ su: view }, ''); } catch (e) { /* none */ } return; }
    const prev = backStack.pop() || 'home';
    show(prev === 'game' && !game ? 'home' : prev, { noHistory: true, noPush: true });
  }

  // A puzzle named in the address: #p=<81 cells>, #lib=<level>-<number>.
  function fromAddress() {
    const h = location.hash || '';
    let m = /[#&]p=([0-9.]{81})/.exec(h);
    if (m) {
      const p = C.parse(m[1]);
      if (p) { openPuzzleText(p, 'shared'); return true; }
    }
    m = /[#&]lib=([1-7])-(\d{1,5})/.exec(h);
    if (m) { openLibrary(+m[1], +m[2]); return true; }
    return false;
  }

  function init() {
    load();
    lang = S().lang || (/^sv\b/i.test(navigator.language || '') ? 'sv' : 'en');
    document.documentElement.lang = lang;
    icons();
    buildPads();
    icons();
    translate();
    wire();
    applySettings();
    if (store.current && store.games[store.current]) {
      const g = deserialise(store.games[store.current]);
      if (g && !g.done) game = g;
    }
    try { history.replaceState({ su: 'home' }, ''); } catch (e) { /* none */ }
    show('home', { noHistory: true, noPush: true });
    if (!fromAddress()) libIndex().then(() => { if (view === 'home') renderHome(); }).catch(() => {});
    lastTick = performance.now();
  }

  // ── For the tests ────────────────────────────────────────────────────────

  function inspect() {
    return {
      view, lang, sel, lock, mode, paused,
      game: game ? {
        id: game.id, kind: game.kind, level: game.level, n: game.n, givens: C.format(game.givens), values: C.format(game.values),
        notes: Array.from(game.notes), colours: Array.from(game.colours).join(''), unique: game.unique, done: game.done, revealed: game.revealed,
        elapsed: Math.round(game.elapsed), mistakes: game.mistakes, hints: game.hints, undo: game.undo.length, redo: game.redo.length,
        solution: game.solution ? C.format(game.solution) : null, save: !!game.save,
      } : null,
      hint: hint ? { t: hint.step.t, level: hint.level, place: hint.step.place, elim: hint.step.elim } : null,
      preview: preview ? { t: preview.step.t, k: preview.k } : null,
      settings: Object.assign({}, S()),
      practice: practice ? { tech: practice.step.t, steps: practice.steps.length, solved: practice.solved, sel: practice.sel, removed: [...practice.removed].map(([i, m]) => [i, DIGITS[m]]), placed: [...practice.placed] } : null,
      lesson: lesson ? { id: lesson.def.id, step: lesson.step ? lesson.step.t : null, level: lesson.level } : null,
      review: review && review.digits ? { digits: C.format(review.digits), corners: review.corners, removed: review.removed ? [...review.removed] : [] } : null,
      create: { values: C.format(create.values), sel: create.sel, result: create.result ? { level: create.result.level } : null },
      libLevel, libPage, analysisSteps: analysisSteps.length,
    };
  }
  const test = {
    start(p, meta) { const v = C.parse(p); startGame(newGameObject(v, Object.assign({ id: 'test:' + p, kind: 'own', level: 0 }, meta || {}))); return true; },
    solveAll() { for (let i = 0; i < 81; i++) if (!game.values[i]) setDigit(i, game.solution[i]); return game.done; },
    fillButOne() { let last = -1; for (let i = 0; i < 81; i++) if (!game.values[i]) last = i; for (let i = 0; i < 81; i++) if (!game.values[i] && i !== last) { game.values[i] = game.solution[i]; } renderAll(); return last; },
    store() { return JSON.parse(JSON.stringify(store)); },
    lib: () => LIB.index,
    tick,
    practiceAnswer() { return practice ? practice.steps.map((s) => ({ place: s.place, elim: s.elim })) : null; },
    review: (digits) => { review = review || {}; review.digits = C.parse(digits); review.conf = new Float32Array(81).fill(1); review.removed = new Map(); if (!reviewBoard) reviewBoard = B.create($('su-review-boardhost'), { id: 'review' }); importStage('review'); drawReview(); judgeReview(); return true; },
    tidy: (digits, conf) => { const r = tidyReading(C.parse(digits), Float32Array.from(conf)); return { digits: C.format(r.digits), removed: [...r.removed] }; },
  };

  return { init, inspect, test, t };
})();
