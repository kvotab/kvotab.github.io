/* ==========================================================================
   SUDOKU - THE FIRST STEPS (SU_STEPS)

   How sudoku is played, for somebody who never has: six steps on one board
   that the player fills in, each going on where the one before it left off,
   in English and Swedish. The first three ask for the one digit that a row,
   a column and a box lack; the fourth for the cell where a digit must go;
   the fifth for the two digits that a cell may hold, as notes; the sixth
   shows what the Hint button does.

     STEPS               [{ id, ask: 'digit' | 'cell' | 'notes' | 'hint', unit: [kind, n] or
                         nothing, cell, digit or digits }]
     boardAt(k)          the 81 digits as step k begins (0 for an empty cell)
     units(kind, n)      the cells of a row, a column or a box ('row', 'col', 'box')
     judge(k, answer)    what an answer is: { ok } or { why, at }; `why` is
                         'row', 'col' or 'box' (which has the digit already, in
                         the cell `at`), 'given' (the cell has a digit) or 'else'
                         (elsewhere than where the step is). answer: { digit },
                         { cell } or { notes: a mask }
     words(k, lang)      { head, text, right, stuck }: the step in words, what is
                         said when it is done, and what `Show me` says

   The board is a puzzle of the library's own (Easy 37), part filled. That
   every step has one answer, and that the words are true of the board, is
   proved by sudoku/tests/test-steps.js.
   ========================================================================== */
const SU_STEPS = (() => {
  'use strict';

  const START = '3.4.8...928639.7..791.54.32..38.5.1.91.726348.4.9136..53.17..9...8.392..1...6.5.3';
  const STEPS = [
    { id: 'row', ask: 'digit', unit: ['row', 4], cell: 38, digit: 5 },
    { id: 'col', ask: 'digit', unit: ['col', 4], cell: 31, digit: 4 },
    { id: 'box', ask: 'digit', unit: ['box', 0], cell: 1, digit: 5 },
    { id: 'where', ask: 'cell', unit: ['box', 6], cell: 74, digit: 9 },
    { id: 'notes', ask: 'notes', cell: 3, digits: [2, 6] },
    { id: 'hint', ask: 'hint', unit: ['box', 1], cell: 5, digit: 7 },
  ];

  const rowOf = (i) => (i / 9) | 0, colOf = (i) => i % 9, boxOf = (i) => ((rowOf(i) / 3) | 0) * 3 + ((colOf(i) / 3) | 0);
  const KINDS = { row: rowOf, col: colOf, box: boxOf };
  const ALL = Array.from({ length: 81 }, (_, i) => i);
  const units = (kind, n) => ALL.filter((i) => KINDS[kind](i) === n);

  function boardAt(k) {
    const v = Int8Array.from(START, (c) => (c === '.' ? 0 : +c));
    for (const s of STEPS.slice(0, k)) if (s.digit) v[s.cell] = s.digit;
    return v;
  }

  function judge(k, answer) {
    const s = STEPS[k], v = boardAt(k);
    if (s.ask === 'notes') return { ok: answer.notes === s.digits.reduce((m, d) => m | 1 << (d - 1), 0) };
    const cell = s.ask === 'digit' ? s.cell : answer.cell, digit = s.ask === 'digit' ? answer.digit : s.digit;
    if (cell === s.cell && digit === s.digit) return { ok: true };
    if (v[cell]) return { why: 'given', at: cell };
    if (s.unit && KINDS[s.unit[0]](cell) !== s.unit[1]) return { why: 'else' };
    // which line has the digit already: the unit that is asked about first
    for (const kind of [...new Set([s.unit ? s.unit[0] : 'row', 'row', 'col', 'box'])]) {
      const at = units(kind, KINDS[kind](cell)).find((i) => v[i] === digit);
      if (at !== undefined) return { why: kind, at };
    }
    return { why: 'else' };
  }

  const WORDS = {
    en: {
      row: ['Every row has the digits 1 to 9', 'A sudoku has nine rows, nine columns and nine boxes. Each of them is to have the digits 1 to 9, once each. This row lacks one of them. Which?',
        'Right: 5 was the one digit that the row lacked.', 'The row has 9, 1, 7, 2, 6, 3, 4 and 8. The digit that is not there is 5.'],
      col: ['So has every column', 'The same goes for the columns. This one lacks one digit. Which?',
        'Right: 4 was the one that the column lacked.', 'The column has 8, 9, 5, 2, 1, 7, 3 and 6. The digit that is not there is 4.'],
      box: ['And every box', 'The boxes are the nine squares with a thick line around them. This box lacks one digit. Which?',
        'Right. That is the whole rule: once each in every row, every column and every box.', 'The box has 3, 4, 2, 8, 6, 7, 9 and 1. The digit that is not there is 5.'],
      where: ['Look for where a digit can go', 'Mostly a box lacks several digits. Then take one digit at a time, here 9. A row or a column that has a 9 already cannot have another. In which cell of this box can the 9 go? Press it.',
        'Right. To look for a digit’s place like this, box by box, is how most sudokus are begun.', 'The upper and the middle row of the box have a 9 already, and so have its first two columns. One cell is left.'],
      notes: ['Write down what is possible', 'This cell can only be 2 or 6: every other digit is in its row, its column or its box. Which of the two cannot be told yet, so write both as small notes. Press 2 and 6.',
        'Right. In a game the Notes button changes between digits and notes.', 'Here they are: 2 and 6. In a game the Notes button changes between digits and notes.'],
      hint: ['When you are stuck', 'Press Hint. It gives away a little at a time: where to look, which technique it is, how it works, and at the fourth press it does it.',
        'And there the 7 went. Hints are nothing to be ashamed of: they are how the techniques are learned.', ''],
      end: ['That is all you need', 'Now you can play the first levels. Two of the same digit in a row, a column or a box turn red, and Undo takes back every move, so there is nothing to be afraid of. For the harder levels there is a lesson in each technique.', '', ''],
    },
    sv: {
      row: ['Varje rad har siffrorna 1 till 9', 'Ett sudoku har nio rader, nio kolumner och nio boxar. Var och en av dem ska ha siffrorna 1 till 9, en gång var. I den här raden saknas en. Vilken?',
        'Rätt: 5 var den enda siffra som raden saknade.', 'Raden har 9, 1, 7, 2, 6, 3, 4 och 8. Siffran som inte finns där är 5.'],
      col: ['Det har varje kolumn också', 'Samma sak gäller kolumnerna. I den här saknas en siffra. Vilken?',
        'Rätt: 4 var den som kolumnen saknade.', 'Kolumnen har 8, 9, 5, 2, 1, 7, 3 och 6. Siffran som inte finns där är 4.'],
      box: ['Och varje box', 'Boxarna är de nio kvadraterna med en tjock linje omkring. I den här boxen saknas en siffra. Vilken?',
        'Rätt. Det är hela regeln: en gång var i varje rad, varje kolumn och varje box.', 'Boxen har 3, 4, 2, 8, 6, 7, 9 och 1. Siffran som inte finns där är 5.'],
      where: ['Leta efter var en siffra kan stå', 'Oftast saknar en box flera siffror. Ta då en siffra i taget, här 9. En rad eller en kolumn som redan har en 9:a kan inte få en till. I vilken ruta i den här boxen kan 9:an stå? Tryck på den.',
        'Rätt. Att leta efter en siffras plats så här, box för box, är så de flesta sudokun börjar.', 'Boxens översta och mellersta rad har redan en 9:a, och det har också dess två första kolumner. En ruta är kvar.'],
      notes: ['Skriv upp vad som är möjligt', 'Den här rutan kan bara vara 2 eller 6: alla andra siffror finns i dess rad, kolumn eller box. Vilken av dem det är går inte att säga än, så skriv båda som små anteckningar. Tryck på 2 och 6.',
        'Rätt. I ett spel växlar knappen Anteckna mellan siffror och anteckningar.', 'Här är de: 2 och 6. I ett spel växlar knappen Anteckna mellan siffror och anteckningar.'],
      hint: ['När du kör fast', 'Tryck på Ledtråd. Den avslöjar lite i taget: var du ska titta, vilken teknik det är, hur den fungerar, och vid fjärde trycket görs det.',
        'Och där hamnade 7:an. Ledtrådar är inget att skämmas för: det är så teknikerna lärs in.', ''],
      end: ['Det är allt du behöver', 'Nu kan du spela de första nivåerna. Två likadana siffror i en rad, en kolumn eller en box blir röda, och Ångra tar tillbaka varje drag, så det finns inget att vara rädd för. För de svårare nivåerna finns en lektion i varje teknik.', '', ''],
    },
  };
  // (k as long as STEPS: the last page, when all of them are done)
  function words(k, lang) {
    const [head, text, right, stuck] = (WORDS[lang] || WORDS.en)[k < STEPS.length ? STEPS[k].id : 'end'];
    return { head, text, right, stuck };
  }

  return { STEPS, boardAt, units, judge, words, WORDS };
})();
if (typeof module !== 'undefined') module.exports = SU_STEPS;
