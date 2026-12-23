/* ==========================================================================
   SUDOKU - THE WORDS FOR THE TECHNIQUES

   Names, one-line descriptions and the hints of sudoku.html, in English and
   Swedish, apart from the page so that Node can check that every technique
   can be put in words (sudoku/tests).

   A hint comes in four steps, each telling more than the last:

     1  vague      the technique's name and what it is about;
     2  concrete   where to look (a unit, a digit);
     3  pattern    the pattern itself, drawn on the board and in words;
     4  step       what it places or removes, and why.

   hint(step, level, lang, state) gives { title, text } for one of them;
   the state is the board the step was found on (the chains' words name the
   unit a strong link lives in). Text may hold **bold**; nothing in it
   comes from outside the page, but the page sets it as text all the same.

   Cells are named r3c5 (row 3, column 5); boxes are numbered 1-9 in
   reading order. refs(text) finds those names in a text again, with the
   cells each of them means.
   ========================================================================== */

const SU_TEXT = ((C) => {
  'use strict';

  const { ROW, COL, BOX, UNITS, DIGITS, BIT } = C;

  // ── Names and one-liners ────────────────────────────────────────────────

  const NAMES = {
    fullHouse: ['Full house', 'Sista rutan'],
    hiddenSingleBox: ['Hidden single (box)', 'Gömd singel (box)'],
    hiddenSingleLine: ['Hidden single (row or column)', 'Gömd singel (rad eller kolumn)'],
    nakedSingle: ['Naked single', 'Naken singel'],
    pointing: ['Locked candidates: pointing', 'Låsta kandidater: pekande'],
    claiming: ['Locked candidates: claiming', 'Låsta kandidater: rad eller kolumn'],
    nakedPair: ['Naked pair', 'Naket par'],
    hiddenPair: ['Hidden pair', 'Gömt par'],
    nakedTriple: ['Naked triple', 'Naken trippel'],
    hiddenTriple: ['Hidden triple', 'Gömd trippel'],
    nakedQuad: ['Naked quad', 'Naken kvartett'],
    hiddenQuad: ['Hidden quad', 'Gömd kvartett'],
    xWing: ['X-Wing', 'X-Wing'],
    swordfish: ['Swordfish', 'Swordfish'],
    jellyfish: ['Jellyfish', 'Jellyfish'],
    finnedXWing: ['Finned X-Wing', 'X-Wing med fena'],
    finnedSwordfish: ['Finned Swordfish', 'Swordfish med fena'],
    finnedJellyfish: ['Finned Jellyfish', 'Jellyfish med fena'],
    skyscraper: ['Skyscraper', 'Skyscraper'],
    twoStringKite: ['2-String Kite', '2-String Kite'],
    turbotFish: ['Turbot fish', 'Turbot fish'],
    emptyRectangle: ['Empty rectangle', 'Empty rectangle'],
    yWing: ['XY-Wing', 'XY-Wing'],
    xyzWing: ['XYZ-Wing', 'XYZ-Wing'],
    wWing: ['W-Wing', 'W-Wing'],
    remotePair: ['Remote pair', 'Remote pair'],
    simpleColouring: ['Simple colouring', 'Enkel färgning'],
    multiColouring: ['Multi-colouring', 'Multifärgning'],
    uniqueRect1: ['Unique rectangle, type 1', 'Unik rektangel, typ 1'],
    uniqueRect2: ['Unique rectangle, type 2', 'Unik rektangel, typ 2'],
    uniqueRect3: ['Unique rectangle, type 3', 'Unik rektangel, typ 3'],
    uniqueRect4: ['Unique rectangle, type 4', 'Unik rektangel, typ 4'],
    uniqueRect6: ['Unique rectangle, type 6', 'Unik rektangel, typ 6'],
    hiddenRect: ['Hidden rectangle', 'Gömd rektangel'],
    bugPlusOne: ['BUG+1', 'BUG+1'],
    xChain: ['X-Chain', 'X-kedja'],
    xyChain: ['XY-Chain', 'XY-kedja'],
    aic: ['Alternating inference chain', 'Alternerande kedja (AIC)'],
    sueDeCoq: ['Sue de Coq', 'Sue de Coq'],
    alsXZ: ['ALS-XZ', 'ALS-XZ'],
    alsXYWing: ['ALS-XY-Wing', 'ALS-XY-Wing'],
    forcingChain: ['Forcing chain', 'Tvingande kedja'],
    forcingNet: ['Forcing net', 'Tvingande nät'],
    trial: ['Trial and error', 'Prova dig fram'],
    mistake: ['A mistake', 'Ett misstag'],
    missingNote: ['A missing note', 'En anteckning saknas'],
    staleNote: ['Notes to clean up', 'Anteckningar att städa'],
  };

  const SHORT = {
    fullHouse: ['A row, column or box with just one empty cell left.', 'En rad, kolumn eller box med bara en tom ruta kvar.'],
    hiddenSingleBox: ['A digit that has only one place left in a box.', 'En siffra som bara har en plats kvar i en box.'],
    hiddenSingleLine: ['A digit that has only one place left in a row or column.', 'En siffra som bara har en plats kvar i en rad eller kolumn.'],
    nakedSingle: ['A cell where only one digit is still possible.', 'En ruta där bara en siffra fortfarande är möjlig.'],
    pointing: ['In a box, a digit’s places all lie in one row or column.', 'I en box ligger alla platser för en siffra i samma rad eller kolumn.'],
    claiming: ['In a row or column, a digit’s places all lie in one box.', 'I en rad eller kolumn ligger alla platser för en siffra i samma box.'],
    nakedPair: ['Two cells of a unit with the same two candidates and nothing else.', 'Två rutor i en enhet med samma två kandidater och inga andra.'],
    hiddenPair: ['Two digits that can only go in the same two cells of a unit.', 'Två siffror som bara kan stå i samma två rutor i en enhet.'],
    nakedTriple: ['Three cells of a unit that hold only three candidates between them.', 'Tre rutor i en enhet som tillsammans bara har tre kandidater.'],
    hiddenTriple: ['Three digits that can only go in the same three cells of a unit.', 'Tre siffror som bara kan stå i samma tre rutor i en enhet.'],
    nakedQuad: ['Four cells of a unit that hold only four candidates between them.', 'Fyra rutor i en enhet som tillsammans bara har fyra kandidater.'],
    hiddenQuad: ['Four digits that can only go in the same four cells of a unit.', 'Fyra siffror som bara kan stå i samma fyra rutor i en enhet.'],
    xWing: ['A digit with its places in two rows confined to the same two columns (or the other way round).', 'En siffra vars platser i två rader ligger i samma två kolumner (eller tvärtom).'],
    swordfish: ['An X-Wing with three rows and three columns.', 'En X-Wing med tre rader och tre kolumner.'],
    jellyfish: ['An X-Wing with four rows and four columns.', 'En X-Wing med fyra rader och fyra kolumner.'],
    finnedXWing: ['An X-Wing with one or two extra candidates (a fin) in one box.', 'En X-Wing med en eller två extra kandidater (en fena) i en box.'],
    finnedSwordfish: ['A Swordfish with extra candidates (a fin) in one box.', 'En Swordfish med extra kandidater (en fena) i en box.'],
    finnedJellyfish: ['A Jellyfish with extra candidates (a fin) in one box.', 'En Jellyfish med extra kandidater (en fena) i en box.'],
    skyscraper: ['Two rows (or columns) where a digit has two places each, one end of each sharing a column.', 'Två rader (eller kolumner) där en siffra har två platser var, med en ände av varje i samma kolumn.'],
    twoStringKite: ['A row and a column where a digit has two places each, joined inside one box.', 'En rad och en kolumn där en siffra har två platser var, som möts i en box.'],
    turbotFish: ['A chain of three links on one digit: strong, weak, strong.', 'En kedja med tre länkar för en siffra: stark, svag, stark.'],
    emptyRectangle: ['In a box a digit fits in one row and one column; a strong link outside meets them.', 'I en box får en siffra plats i en rad och en kolumn; en stark länk utanför möter dem.'],
    yWing: ['A cell with two candidates and two cells it sees that close a triangle of three digits.', 'En ruta med två kandidater och två rutor den ser, som sluter en triangel av tre siffror.'],
    xyzWing: ['A cell with three candidates and two cells it sees, all sharing one digit.', 'En ruta med tre kandidater och två rutor den ser, som alla delar en siffra.'],
    wWing: ['Two cells with the same two candidates, joined by a strong link on one of them.', 'Två rutor med samma två kandidater, förenade av en stark länk på en av dem.'],
    remotePair: ['A chain of cells that all hold the same two candidates.', 'En kedja av rutor som alla har samma två kandidater.'],
    simpleColouring: ['Colour a digit’s strong links in two alternating colours: one colour is all true.', 'Färga en siffras starka länkar i två växlande färger: den ena färgen är helt sann.'],
    multiColouring: ['Two separate colourings of one digit that touch each other.', 'Två skilda färgningar av en siffra som rör vid varandra.'],
    uniqueRect1: ['Four cells that must not end with the same two digits, or the puzzle would have two solutions.', 'Fyra rutor som inte får sluta med samma två siffror, annars skulle pusslet få två lösningar.'],
    uniqueRect2: ['A unique rectangle whose extra cells share one extra digit.', 'En unik rektangel där de extra rutorna delar en extra siffra.'],
    uniqueRect3: ['A unique rectangle whose extra digits form a naked subset with other cells.', 'En unik rektangel vars extra siffror bildar en naken grupp med andra rutor.'],
    uniqueRect4: ['A unique rectangle with a strong link on one of its digits.', 'En unik rektangel med en stark länk på en av sina siffror.'],
    uniqueRect6: ['A unique rectangle whose digit sits on one diagonal.', 'En unik rektangel vars siffra hamnar på en diagonal.'],
    hiddenRect: ['A unique rectangle seen from one corner, through strong links.', 'En unik rektangel sedd från ett hörn, genom starka länkar.'],
    bugPlusOne: ['Every empty cell has two candidates but one, which has three.', 'Varje tom ruta har två kandidater utom en, som har tre.'],
    xChain: ['A chain on one digit, strong and weak links in turn.', 'En kedja för en siffra, starka och svaga länkar om vartannat.'],
    xyChain: ['A chain of cells with two candidates each, each seeing the next.', 'En kedja av rutor med två kandidater var, där varje ruta ser nästa.'],
    aic: ['Strong and weak links in turn, through cells and digits alike.', 'Starka och svaga länkar om vartannat, genom både rutor och siffror.'],
    sueDeCoq: ['Where a box meets a line, cells matched by sets in the rest of the line and the box.', 'Där en box möter en linje, rutor som matchas av grupper i resten av linjen och boxen.'],
    alsXZ: ['Two almost locked sets joined by a digit they cannot both hold.', 'Två nästan låsta grupper förenade av en siffra de inte båda kan ha.'],
    alsXYWing: ['Three almost locked sets, two joined through the third.', 'Tre nästan låsta grupper, två förenade genom den tredje.'],
    forcingChain: ['Suppose a digit and follow where it leads.', 'Anta en siffra och följ vart det leder.'],
    forcingNet: ['A forcing chain that follows more than singles.', 'En tvingande kedja som följer mer än singlar.'],
    trial: ['No technique here finds the next step.', 'Ingen teknik här hittar nästa steg.'],
    mistake: ['Something on the board is wrong.', 'Något på brädet är fel.'],
    missingNote: ['A cell’s notes leave out a digit it can still hold.', 'En rutas anteckningar saknar en siffra den fortfarande kan ha.'],
    staleNote: ['Some notes clash with digits already placed.', 'Några anteckningar krockar med siffror som redan står.'],
  };

  // ── Words ───────────────────────────────────────────────────────────────

  const W = {
    en: {
      and: 'and', or: 'or',
      row: 'row', rows: 'rows', col: 'column', cols: 'columns', box: 'box', boxes: 'boxes',
      colours: ['blue', 'orange', 'green', 'purple'],
    },
    sv: {
      and: 'och', or: 'eller',
      row: 'rad', rows: 'raderna', col: 'kolumn', cols: 'kolumnerna', box: 'box', boxes: 'boxarna',
      colours: ['blå', 'orange', 'grön', 'lila'],
    },
  };

  function makeWords(lang) {
    const w = W[lang];
    const list = (items, conj) => {
      const a = items.map(String);
      if (a.length <= 1) return a.join('');
      return a.slice(0, -1).join(', ') + ' ' + (conj || w.and) + ' ' + a[a.length - 1];
    };
    const cell = (i) => {
      if (Array.isArray(i)) {
        if (i.length === 1) return cell(i[0]);
        if (i.every((k) => ROW[k] === ROW[i[0]])) return `r${ROW[i[0]] + 1}c${i.map((k) => COL[k] + 1).join('')}`;
        if (i.every((k) => COL[k] === COL[i[0]])) return `r${i.map((k) => ROW[k] + 1).join('')}c${COL[i[0]] + 1}`;
        return i.map(cell).join('/');
      }
      return `r${ROW[i] + 1}c${COL[i] + 1}`;
    };
    const cells = (a, conj) => list(a.map(cell), conj);
    const unit = (u) => (u < 9 ? `${w.row} ${u + 1}` : u < 18 ? `${w.col} ${u - 8}` : `${w.box} ${u - 17}`);
    const units = (a) => {
      if (!a.length) return '';
      if (a.length === 1) return unit(a[0]);
      const kind = (u) => (u < 9 ? 0 : u < 18 ? 1 : 2);
      if (a.every((u) => kind(u) === kind(a[0]))) {
        const k = kind(a[0]);
        const nums = a.map((u) => (k === 0 ? u + 1 : k === 1 ? u - 8 : u - 17)).sort((x, y) => x - y);
        return `${[w.rows, w.cols, w.boxes][k]} ${list(nums)}`;
      }
      return list(a.map(unit));
    };
    const digits = (a, conj) => list(a, conj);
    // "4 from r1c2 and r5c6; 7 and 9 from r2c2": digits with the same cells
    // go together.
    const elims = (el) => {
      const by = new Map();
      for (const [i, d] of el) { if (!by.has(d)) by.set(d, []); by.get(d).push(i); }
      const groups = new Map();
      for (const [d, cs] of [...by.entries()].sort((a, b) => a[0] - b[0])) {
        const key = cs.slice().sort((a, b) => a - b).join(',');
        if (!groups.has(key)) groups.set(key, { ds: [], cs });
        groups.get(key).ds.push(d);
      }
      const from = lang === 'sv' ? 'från' : 'from';
      return [...groups.values()].map((g) => `${list(g.ds)} ${from} ${cells(g.cs)}`).join('; ');
    };
    const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
    return { w, list, cell, cells, unit, units, digits, elims, cap };
  }
  const WORDS = { en: makeWords('en'), sv: makeWords('sv') };

  // ── Chains in words ─────────────────────────────────────────────────────

  const flat = (c) => (Array.isArray(c) ? c : [c]);

  // The unit in which two nodes of one digit are the only places for it.
  function strongUnit(s, a, b, d) {
    const cells = flat(a).concat(flat(b));
    for (let u = 0; u < 27; u++) {
      const U = UNITS[u];
      if (!cells.every((i) => U.includes(i))) continue;
      if (!s) return u;
      const places = U.filter((i) => s.c[i] & BIT[d]);
      if (places.length === cells.length) return u;
    }
    return -1;
  }

  // "If r1c2 is not 5, r1c7 is 5 (the only other 5 in row 1), so r4c7 is
  // not 5, ..." for a chain [[cell, digit, 'off'|'on'], ...] from its start.
  function chainWords(chain, lang, s) {
    const X = WORDS[lang];
    const sv = lang === 'sv';
    const parts = [];
    const [c0, d0] = chain[0];
    parts.push(sv ? `Om ${X.cell(c0)} inte är ${d0}` : `If ${X.cell(c0)} is not ${d0}`);
    for (let k = 1; k < chain.length; k++) {
      const [pc, pd] = chain[k - 1];
      const [c, d, role] = chain[k];
      const sameCell = !Array.isArray(c) && !Array.isArray(pc) && c === pc;
      if (role === 'on') {
        // "then" (Swedish: the verb first) for the first, "so" after that
        const lead = k === 1 ? (sv ? '' : 'then ') : (sv ? 'så ' : 'so ');
        if (sameCell) parts.push(sv ? `${lead}är ${X.cell(c)} ${d} (dess enda andra kandidat)` : `${lead}${X.cell(c)} is ${d} (its only other candidate)`);
        else {
          const u = strongUnit(s, pc, c, d);
          const where = u >= 0 ? (sv ? ` i ${X.unit(u)}` : ` in ${X.unit(u)}`) : '';
          const isGroup = Array.isArray(c);
          parts.push(sv
            ? `${lead}är ${isGroup ? 'en av ' + X.cell(c) : X.cell(c)} ${d} (den enda andra platsen för ${d}${where})`
            : `${lead}${isGroup ? 'one of ' + X.cell(c) : X.cell(c)} is ${d} (the only other place for ${d}${where})`);
        }
      } else {
        if (sameCell) parts.push(sv ? `så är ${X.cell(c)} inte ${d}` : `so ${X.cell(c)} is not ${d}`);
        else parts.push(sv ? `så är ${X.cell(c)} inte ${d} (den ser ${X.cell(pc)})` : `so ${X.cell(c)} is not ${d} (it sees ${X.cell(pc)})`);
      }
    }
    return parts.join(', ') + '.';
  }

  function chainEnds(step, lang) {
    const X = WORDS[lang];
    const ch = step.x.chain;
    const [a, ad] = ch[0], [b, bd] = ch[ch.length - 1];
    const sv = lang === 'sv';
    const either = sv
      ? `Så är ${X.cell(a)} ${ad} eller ${X.cell(b)} ${bd}, minst det ena.`
      : `So ${X.cell(a)} is ${ad} or ${X.cell(b)} is ${bd}, at least one of them.`;
    let then;
    if (ad === bd) then = sv ? `Det som ser båda kan inte vara ${ad}: ta bort ${X.elims(step.elim)}.` : `Anything that sees both cannot be ${ad}: remove ${X.elims(step.elim)}.`;
    else if (!Array.isArray(a) && a === b) then = sv ? `Rutan har en av de två: ta bort ${X.elims(step.elim)}.` : `The cell holds one of the two: remove ${X.elims(step.elim)}.`;
    else then = sv ? `De ser varandra, så ta bort ${X.elims(step.elim)}.` : `They see each other, so remove ${X.elims(step.elim)}.`;
    return either + ' ' + then;
  }

  // ── Forcing chains in words ─────────────────────────────────────────────

  function logWords(log, lang) {
    const X = WORDS[lang];
    const sv = lang === 'sv';
    const out = [];
    for (const [i, d, why, u] of log) {
      if (i < 0) { out.push(`(${NAMES[why] ? NAMES[why][sv ? 1 : 0] : why})`); continue; }
      if (why === 'naked') out.push(sv ? `${X.cell(i)} = ${d} (enda kandidaten)` : `${X.cell(i)} = ${d} (only candidate)`);
      else out.push(sv ? `${X.cell(i)} = ${d} (enda platsen i ${X.unit(u)})` : `${X.cell(i)} = ${d} (only place in ${X.unit(u)})`);
    }
    return out.join(', ');
  }

  // What breaks, worded to follow "Then" (in Swedish "Då", with the verb
  // first).
  function brokenWords(b, lang) {
    const X = WORDS[lang];
    const sv = lang === 'sv';
    if (!b) return '';
    if (b.kind === 'noCandidate') return sv ? `skulle ${X.cell(b.cell)} inte ha någon kandidat kvar` : `${X.cell(b.cell)} would have no candidate left`;
    if (b.kind === 'noPlace') return sv ? `skulle ${X.unit(b.unit)} inte ha någon plats för ${b.digit}` : `${X.unit(b.unit)} would have no place for ${b.digit}`;
    return sv ? `skulle ${X.unit(b.unit)} få ${b.digit} två gånger` : `${X.unit(b.unit)} would hold ${b.digit} twice`;
  }

  // ── The hints ───────────────────────────────────────────────────────────
  //
  // H[id](x, X, step, s, sv) -> [concrete, pattern, result]; X is the
  // language's words, sv true for Swedish.

  const fishWord = (k, sv) => (sv ? ['', '', 'två', 'tre', 'fyra'] : ['', '', 'two', 'three', 'four'])[k];

  const H = {
    fullHouse: (x, X, st, s, sv) => [
      sv ? `Titta på ${X.unit(x.unit)}.` : `Look at ${X.unit(x.unit)}.`,
      sv ? `${X.cap(X.unit(x.unit))} har bara ${X.cell(x.cell)} tom.` : `${X.cap(X.unit(x.unit))} has only ${X.cell(x.cell)} empty.`,
      sv ? `Den enda siffran som saknas i ${X.unit(x.unit)} är ${x.digit}, så ${X.cell(x.cell)} är ${x.digit}.` : `The only digit missing from ${X.unit(x.unit)} is ${x.digit}, so ${X.cell(x.cell)} is ${x.digit}.`,
    ],
    hiddenSingleBox: (x, X, st, s, sv) => H.hiddenSingleLine(x, X, st, s, sv),
    hiddenSingleLine: (x, X, st, s, sv) => [
      sv ? `Titta på var ${x.digit} kan stå i ${X.unit(x.unit)}.` : `Look at where ${x.digit} can go in ${X.unit(x.unit)}.`,
      sv ? `De ${x.digit}:or som redan står utesluter ${x.digit} från alla andra tomma rutor i ${X.unit(x.unit)}.` : `The ${x.digit}s already placed rule ${x.digit} out of every other empty cell of ${X.unit(x.unit)}.`,
      sv ? `${x.digit} får bara plats i ${X.cell(x.cell)} i ${X.unit(x.unit)}, så ${X.cell(x.cell)} är ${x.digit}.` : `${x.digit} fits only in ${X.cell(x.cell)} in ${X.unit(x.unit)}, so ${X.cell(x.cell)} is ${x.digit}.`,
    ],
    nakedSingle: (x, X, st, s, sv) => {
      const others = DIGITS[0x1ff & ~BIT[x.digit]];
      return [
        sv ? `Titta i ${X.unit(18 + BOX[x.cell])}.` : `Look in ${X.unit(18 + BOX[x.cell])}.`,
        sv ? `${X.cell(x.cell)} ser ${X.digits(others)} i sin rad, kolumn och box.` : `${X.cell(x.cell)} sees ${X.digits(others)} in its row, column and box.`,
        sv ? `Bara ${x.digit} är kvar för ${X.cell(x.cell)}, så ${X.cell(x.cell)} är ${x.digit}.` : `Only ${x.digit} is left for ${X.cell(x.cell)}, so ${X.cell(x.cell)} is ${x.digit}.`,
      ];
    },
    pointing: (x, X, st, s, sv) => [
      sv ? `Titta på ${x.digit}:orna i ${X.unit(x.box)}.` : `Look at the ${x.digit}s in ${X.unit(x.box)}.`,
      sv ? `I ${X.unit(x.box)} kan ${x.digit} bara stå i ${X.unit(x.line)} (${X.cells(x.cells)}).` : `In ${X.unit(x.box)}, ${x.digit} can only go in ${X.unit(x.line)} (${X.cells(x.cells)}).`,
      sv ? `Vilken av dem det än blir, får ${X.unit(x.line)} sin ${x.digit} inne i ${X.unit(x.box)}. Ta bort ${X.elims(st.elim)}.` : `Whichever of them it is, ${X.unit(x.line)} gets its ${x.digit} inside ${X.unit(x.box)}. Remove ${X.elims(st.elim)}.`,
    ],
    claiming: (x, X, st, s, sv) => [
      sv ? `Titta på ${x.digit}:orna i ${X.unit(x.line)}.` : `Look at the ${x.digit}s in ${X.unit(x.line)}.`,
      sv ? `I ${X.unit(x.line)} kan ${x.digit} bara stå i ${X.unit(x.box)} (${X.cells(x.cells)}).` : `In ${X.unit(x.line)}, ${x.digit} can only go in ${X.unit(x.box)} (${X.cells(x.cells)}).`,
      sv ? `Så får ${X.unit(x.box)} sin ${x.digit} i ${X.unit(x.line)}, och resten av boxen kan inte ha den. Ta bort ${X.elims(st.elim)}.` : `So ${X.unit(x.box)} gets its ${x.digit} in ${X.unit(x.line)}, and the rest of the box cannot hold it. Remove ${X.elims(st.elim)}.`,
    ],
    nakedPair: (x, X, st, s, sv) => nakedWords(x, X, st, sv, 2),
    nakedTriple: (x, X, st, s, sv) => nakedWords(x, X, st, sv, 3),
    nakedQuad: (x, X, st, s, sv) => nakedWords(x, X, st, sv, 4),
    hiddenPair: (x, X, st, s, sv) => hiddenWords(x, X, st, sv),
    hiddenTriple: (x, X, st, s, sv) => hiddenWords(x, X, st, sv),
    hiddenQuad: (x, X, st, s, sv) => hiddenWords(x, X, st, sv),
    xWing: (x, X, st, s, sv) => fishWords(x, X, st, sv),
    swordfish: (x, X, st, s, sv) => fishWords(x, X, st, sv),
    jellyfish: (x, X, st, s, sv) => fishWords(x, X, st, sv),
    finnedXWing: (x, X, st, s, sv) => finnedWords(x, X, st, sv),
    finnedSwordfish: (x, X, st, s, sv) => finnedWords(x, X, st, sv),
    finnedJellyfish: (x, X, st, s, sv) => finnedWords(x, X, st, sv),
    skyscraper: (x, X, st, s, sv) => [
      sv ? `Titta på ${x.digit}:orna i ${X.units(x.lines)}.` : `Look at the ${x.digit}s in ${X.units(x.lines)}.`,
      sv ? `I ${X.units(x.lines)} har ${x.digit} två platser var. ${X.cells(x.base)} delar ${X.unit(x.shared)}, så högst en av dem är ${x.digit}.` : `In ${X.units(x.lines)}, ${x.digit} has two places each. ${X.cells(x.base)} share ${X.unit(x.shared)}, so at most one of them is ${x.digit}.`,
      sv ? `Då är ${X.cell(x.roof[0])} eller ${X.cell(x.roof[1])} ${x.digit}, och en ruta som ser båda kan inte vara det. Ta bort ${X.elims(st.elim)}.` : `So ${X.cell(x.roof[0])} or ${X.cell(x.roof[1])} is ${x.digit}, and a cell that sees both cannot be. Remove ${X.elims(st.elim)}.`,
    ],
    twoStringKite: (x, X, st, s, sv) => [
      sv ? `Titta på ${x.digit}:orna i ${X.unit(x.row)} och ${X.unit(x.col)}.` : `Look at the ${x.digit}s in ${X.unit(x.row)} and ${X.unit(x.col)}.`,
      sv ? `${x.digit} har två platser i ${X.unit(x.row)} och två i ${X.unit(x.col)}. ${X.cells(x.inner)} ligger i ${X.unit(x.box)}, så högst en av dem är ${x.digit}.` : `${x.digit} has two places in ${X.unit(x.row)} and two in ${X.unit(x.col)}. ${X.cells(x.inner)} lie in ${X.unit(x.box)}, so at most one of them is ${x.digit}.`,
      sv ? `Då är ${X.cell(x.ends[0])} eller ${X.cell(x.ends[1])} ${x.digit}, och ${X.cell(st.elim[0][0])}, som ser båda, kan inte vara ${x.digit}.` : `So ${X.cell(x.ends[0])} or ${X.cell(x.ends[1])} is ${x.digit}, and ${X.cell(st.elim[0][0])}, which sees both, cannot be ${x.digit}.`,
    ],
    turbotFish: (x, X, st, s, sv) => chainHints(x, X, st, s, sv),
    xChain: (x, X, st, s, sv) => chainHints(x, X, st, s, sv),
    xyChain: (x, X, st, s, sv) => chainHints(x, X, st, s, sv),
    aic: (x, X, st, s, sv) => chainHints(x, X, st, s, sv),
    remotePair: (x, X, st, s, sv) => [
      sv ? `Titta på rutorna som bara har ${X.digits(x.digits)}.` : `Look at the cells that hold only ${X.digits(x.digits)}.`,
      sv ? `${X.cells(x.chain)} har alla bara ${X.digits(x.digits)}, och varje ruta ser nästa: siffrorna växlar längs kedjan.` : `${X.cells(x.chain)} all hold only ${X.digits(x.digits)}, and each sees the next: the digits alternate along the chain.`,
      sv ? `${X.cell(x.chain[0])} och ${X.cell(x.chain[x.chain.length - 1])} får olika siffror, en ${x.digits[0]} och en ${x.digits[1]}. ${X.cell(x.target)} ser båda och kan inte ha någon av dem. Ta bort ${X.elims(st.elim)}.` : `${X.cell(x.chain[0])} and ${X.cell(x.chain[x.chain.length - 1])} end with different digits, one ${x.digits[0]} and one ${x.digits[1]}. ${X.cell(x.target)} sees both and can hold neither. Remove ${X.elims(st.elim)}.`,
    ],
    emptyRectangle: (x, X, st, s, sv) => {
      const t = st.elim[0][0];
      return [
        sv ? `Titta på ${x.digit}:orna i ${X.unit(x.box)}.` : `Look at the ${x.digit}s in ${X.unit(x.box)}.`,
        sv ? `I ${X.unit(x.box)} står varje ${x.digit} i ${X.unit(x.row)} eller ${X.unit(x.col)}. ${X.cells(x.link)} är de enda ${x.digit}:orna i ${X.unit(x.linkUnit)}.` : `In ${X.unit(x.box)}, every ${x.digit} is in ${X.unit(x.row)} or ${X.unit(x.col)}. ${X.cells(x.link)} are the only ${x.digit}s in ${X.unit(x.linkUnit)}.`,
        sv ? `Om ${X.cell(t)} vore ${x.digit} kunde ${X.cell(x.link[1])} inte vara det, så ${X.cell(x.link[0])} vore ${x.digit}. Tillsammans tog de då bort varje ${x.digit} i ${X.unit(x.box)}. Så ${X.cell(t)} är inte ${x.digit}.` : `If ${X.cell(t)} were ${x.digit}, ${X.cell(x.link[1])} could not be, so ${X.cell(x.link[0])} would be. Between them they would leave no ${x.digit} in ${X.unit(x.box)}. So ${X.cell(t)} is not ${x.digit}.`,
      ];
    },
    yWing: (x, X, st, s, sv) => [
      sv ? `Titta på rutor med två kandidater runt ${X.cell(x.pivot)}.` : `Look at the cells with two candidates around ${X.cell(x.pivot)}.`,
      sv ? `${X.cell(x.pivot)} har ${x.x} eller ${x.y}. ${X.cell(x.pincers[0])}, som den ser, har ${x.x} eller ${x.z}; ${X.cell(x.pincers[1])} har ${x.y} eller ${x.z}.` : `${X.cell(x.pivot)} holds ${x.x} or ${x.y}. ${X.cell(x.pincers[0])}, which it sees, holds ${x.x} or ${x.z}; ${X.cell(x.pincers[1])} holds ${x.y} or ${x.z}.`,
      sv ? `Är ${X.cell(x.pivot)} ${x.x} blir ${X.cell(x.pincers[0])} ${x.z}; är den ${x.y} blir ${X.cell(x.pincers[1])} ${x.z}. En av dem är alltså ${x.z}: ta bort ${X.elims(st.elim)}.` : `If ${X.cell(x.pivot)} is ${x.x}, ${X.cell(x.pincers[0])} is ${x.z}; if it is ${x.y}, ${X.cell(x.pincers[1])} is ${x.z}. Either way one of them is ${x.z}: remove ${X.elims(st.elim)}.`,
    ],
    xyzWing: (x, X, st, s, sv) => [
      sv ? `Titta på ${X.cell(x.pivot)} och rutorna den ser.` : `Look at ${X.cell(x.pivot)} and the cells it sees.`,
      sv ? `${X.cell(x.pivot)} har ${X.digits(x.digits, 'eller')}. ${X.cells(x.pincers)} har två av dem var, båda med ${x.z}.` : `${X.cell(x.pivot)} holds ${X.digits(x.digits, 'or')}. ${X.cells(x.pincers)} hold two of them each, both with ${x.z}.`,
      sv ? `Vad mittrutan än blir är en av de tre rutorna ${x.z}. En ruta som ser alla tre kan inte vara ${x.z}: ta bort ${X.elims(st.elim)}.` : `Whatever the middle cell holds, one of the three cells is ${x.z}. A cell that sees all three cannot be ${x.z}: remove ${X.elims(st.elim)}.`,
    ],
    wWing: (x, X, st, s, sv) => [
      sv ? `Titta på rutorna som bara har ${x.x} och ${x.y}.` : `Look at the cells that hold only ${x.x} and ${x.y}.`,
      sv ? `${X.cells(x.cells)} har båda bara ${x.x} och ${x.y}. ${X.cells(x.link)} är de enda ${x.x}:orna i ${X.unit(x.unit)}; ${X.cell(x.link[0])} ser ${X.cell(x.cells[0])} och ${X.cell(x.link[1])} ser ${X.cell(x.cells[1])}.` : `${X.cells(x.cells)} both hold only ${x.x} and ${x.y}. ${X.cells(x.link)} are the only ${x.x}s in ${X.unit(x.unit)}; ${X.cell(x.link[0])} sees ${X.cell(x.cells[0])} and ${X.cell(x.link[1])} sees ${X.cell(x.cells[1])}.`,
      sv ? `Är ${X.cell(x.cells[0])} inte ${x.y} är den ${x.x}; då är ${X.cell(x.link[0])} inte ${x.x}, så ${X.cell(x.link[1])} är det, och ${X.cell(x.cells[1])} blir ${x.y}. En av dem är ${x.y}: ta bort ${X.elims(st.elim)}.` : `If ${X.cell(x.cells[0])} is not ${x.y} it is ${x.x}; then ${X.cell(x.link[0])} is not ${x.x}, so ${X.cell(x.link[1])} is, and ${X.cell(x.cells[1])} is ${x.y}. One of them is ${x.y}: remove ${X.elims(st.elim)}.`,
    ],
    simpleColouring: (x, X, st, s, sv) => {
      const c = X.w.colours;
      const res = x.kind === 'wrap'
        ? (sv ? `${X.cells(x.clash)} har samma färg (${c[x.falseColour]}) och ser varandra, så den färgen kan inte vara sann. Ta bort ${x.digit} ur alla ${c[x.falseColour]} rutor.` : `${X.cells(x.clash)} have the same colour (${c[x.falseColour]}) and see each other, so that colour cannot be the true one. Remove ${x.digit} from every ${c[x.falseColour]} cell.`)
        : (sv ? `En ruta som ser båda färgerna kan inte vara ${x.digit}, vilken färg som än är sann. Ta bort ${X.elims(st.elim)}.` : `A cell that sees both colours cannot be ${x.digit}, whichever colour is true. Remove ${X.elims(st.elim)}.`);
      return [
        sv ? `Titta på ${x.digit}:orna och deras starka länkar.` : `Look at the ${x.digit}s and their strong links.`,
        sv ? `${x.digit}:orna som förenas av starka länkar får två färger om vartannat: antingen är alla ${c[0]} ${x.digit} eller alla ${c[1]}.` : `The ${x.digit}s joined by strong links take two colours in turn: either every ${c[0]} one is ${x.digit}, or every ${c[1]} one.`,
        res,
      ];
    },
    multiColouring: (x, X, st, s, sv) => {
      const c = X.w.colours;
      return [
        sv ? `Titta på ${x.digit}:orna och deras starka länkar.` : `Look at the ${x.digit}s and their strong links.`,
        sv ? `Två skilda grupper av ${x.digit}:or har två färger var (${c[0]}/${c[1]} och ${c[2]}/${c[3]}). En färg i den ena ser en färg i den andra, så de två kan inte båda vara sanna.` : `Two separate groups of ${x.digit}s have two colours each (${c[0]}/${c[1]} and ${c[2]}/${c[3]}). A colour of one sees a colour of the other, so those two cannot both be true.`,
        x.kind === 'wrap'
          ? (sv ? `En färg som ser båda färgerna i den andra gruppen är falsk. Ta bort ${X.elims(st.elim)}.` : `A colour that sees both colours of the other group is false. Remove ${X.elims(st.elim)}.`)
          : (sv ? `Då är en av de andra två färgerna sann, och en ruta som ser båda kan inte vara ${x.digit}. Ta bort ${X.elims(st.elim)}.` : `So one of the other two colours is true, and a cell that sees both cannot be ${x.digit}. Remove ${X.elims(st.elim)}.`),
      ];
    },
    uniqueRect1: (x, X, st, s, sv) => [
      sv ? `Titta på fyra rutor med ${X.digits(x.digits)} i två rader, två kolumner och två boxar.` : `Look for four cells with ${X.digits(x.digits)} in two rows, two columns and two boxes.`,
      sv ? `${X.cells(x.cells)} har alla ${X.digits(x.digits)}; tre av dem inget annat.` : `${X.cells(x.cells)} all hold ${X.digits(x.digits)}; three of them nothing else.`,
      sv ? `Blev ${X.cell(x.target)} ${x.digits[0]} eller ${x.digits[1]} kunde de fyra rutorna byta ${x.digits[0]} och ${x.digits[1]} och ge en andra lösning. Så ${X.cell(x.target)} är ingen av dem: ta bort ${X.elims(st.elim)}.` : `If ${X.cell(x.target)} were ${x.digits[0]} or ${x.digits[1]}, the four cells could swap ${x.digits[0]} and ${x.digits[1]} for a second solution. So ${X.cell(x.target)} is neither: remove ${X.elims(st.elim)}.`,
    ],
    uniqueRect2: (x, X, st, s, sv) => [
      sv ? `Titta på fyra rutor med ${X.digits(x.digits)} i två rader, två kolumner och två boxar.` : `Look for four cells with ${X.digits(x.digits)} in two rows, two columns and two boxes.`,
      sv ? `Alla fyra har ${X.digits(x.digits)}; ${X.cells(x.roof)} har dessutom bara ${x.z}.` : `All four hold ${X.digits(x.digits)}; ${X.cells(x.roof)} also hold ${x.z}, and nothing more.`,
      sv ? `Utan ${x.z} skulle rektangeln ge två lösningar, så en av ${X.cells(x.roof)} är ${x.z}. Det som ser dem alla kan inte vara ${x.z}: ta bort ${X.elims(st.elim)}.` : `Without ${x.z} the rectangle would give two solutions, so one of ${X.cells(x.roof)} is ${x.z}. Whatever sees them all cannot be ${x.z}: remove ${X.elims(st.elim)}.`,
    ],
    uniqueRect3: (x, X, st, s, sv) => [
      sv ? `Titta på fyra rutor med ${X.digits(x.digits)} i två rader, två kolumner och två boxar.` : `Look for four cells with ${X.digits(x.digits)} in two rows, two columns and two boxes.`,
      sv ? `${X.cells(x.roof)} måste ha en av sina extra siffror, annars ger rektangeln två lösningar. Tillsammans är de som en ruta som, med ${X.cells(x.subset)}, bara har ${X.digits(x.subsetDigits)} i ${X.unit(x.unit)}.` : `${X.cells(x.roof)} must hold one of their extra digits, or the rectangle gives two solutions. Together they act as one cell that, with ${X.cells(x.subset)}, holds only ${X.digits(x.subsetDigits)} in ${X.unit(x.unit)}.`,
      sv ? `Det är en naken grupp: de siffrorna kan inte stå någon annanstans i ${X.unit(x.unit)}. Ta bort ${X.elims(st.elim)}.` : `That is a naked subset: those digits cannot go anywhere else in ${X.unit(x.unit)}. Remove ${X.elims(st.elim)}.`,
    ],
    uniqueRect4: (x, X, st, s, sv) => [
      sv ? `Titta på fyra rutor med ${X.digits(x.digits)} i två rader, två kolumner och två boxar.` : `Look for four cells with ${X.digits(x.digits)} in two rows, two columns and two boxes.`,
      sv ? `I ${X.unit(x.unit)} kan ${x.strong} bara stå i ${X.cells(x.roof)}.` : `In ${X.unit(x.unit)}, ${x.strong} can only go in ${X.cells(x.roof)}.`,
      sv ? `En av dem är ${x.strong}. Vore den andra ${x.removed} skulle rektangeln ge två lösningar. Så ingen av dem är ${x.removed}: ta bort ${X.elims(st.elim)}.` : `One of them is ${x.strong}. If the other were ${x.removed}, the rectangle would give two solutions. So neither is ${x.removed}: remove ${X.elims(st.elim)}.`,
    ],
    uniqueRect6: (x, X, st, s, sv) => [
      sv ? `Titta på fyra rutor med ${X.digits(x.digits)} i två rader, två kolumner och två boxar.` : `Look for four cells with ${X.digits(x.digits)} in two rows, two columns and two boxes.`,
      sv ? `${x.strong} har ingen plats i ${X.units(x.lines)} utanför rektangeln, så den står på en av rektangelns diagonaler.` : `${x.strong} has no place in ${X.units(x.lines)} outside the rectangle, so it lies on one of the rectangle's diagonals.`,
      sv ? `På diagonalen ${X.cells(x.roof)} skulle den lämna de två andra rutorna med bara ${X.digits(x.digits)}: två lösningar. Ta bort ${X.elims(st.elim)}.` : `On the diagonal ${X.cells(x.roof)} it would leave the other two cells with only ${X.digits(x.digits)}: two solutions. Remove ${X.elims(st.elim)}.`,
    ],
    hiddenRect: (x, X, st, s, sv) => [
      sv ? `Titta på fyra rutor med ${X.digits(x.digits)} i två rader, två kolumner och två boxar.` : `Look for four cells with ${X.digits(x.digits)} in two rows, two columns and two boxes.`,
      sv ? `${X.cell(x.corner)} har bara ${X.digits(x.digits)}. I raden och kolumnen genom ${X.cell(x.target)} kan ${x.strong} bara stå i rektangeln.` : `${X.cell(x.corner)} holds only ${X.digits(x.digits)}. In the row and column through ${X.cell(x.target)}, ${x.strong} can only go in the rectangle.`,
      sv ? `Vore ${X.cell(x.target)} ${x.removed} skulle ${x.strong} hamna i de två andra hörnen, och rektangeln ge två lösningar. Ta bort ${X.elims(st.elim)}.` : `If ${X.cell(x.target)} were ${x.removed}, ${x.strong} would land in the two other corners and the rectangle would give two solutions. Remove ${X.elims(st.elim)}.`,
    ],
    bugPlusOne: (x, X, st, s, sv) => [
      sv ? `Titta på rutan med tre kandidater.` : `Look at the cell with three candidates.`,
      sv ? `Varje tom ruta har två kandidater utom ${X.cell(x.cell)}, som har tre.` : `Every empty cell has two candidates except ${X.cell(x.cell)}, which has three.`,
      sv ? `Vore ${X.cell(x.cell)} inte ${x.digit} skulle varje siffra ha två platser i varje enhet: ett mönster med två lösningar. Så ${X.cell(x.cell)} är ${x.digit}.` : `If ${X.cell(x.cell)} were not ${x.digit}, every digit would have two places in every unit: a pattern with two solutions. So ${X.cell(x.cell)} is ${x.digit}.`,
    ],
    alsXZ: (x, X, st, s, sv) => [
      sv ? `Titta efter två grupper där n rutor har n + 1 kandidater.` : `Look for two sets of n cells with n + 1 candidates.`,
      sv ? `${X.cells(x.a)} har ${X.digits(x.aDigits)}; ${X.cells(x.b)} har ${X.digits(x.bDigits)}. Varje ${x.x} i den ena ser varje ${x.x} i den andra.` : `${X.cells(x.a)} hold ${X.digits(x.aDigits)}; ${X.cells(x.b)} hold ${X.digits(x.bDigits)}. Every ${x.x} in one sees every ${x.x} in the other.`,
      sv ? `Bara en av grupperna kan få ${x.x}, och den andra blir då låst med ${x.z}. Så en av dem har ${x.z}: det som ser varje ${x.z} i båda kan inte vara ${x.z}. Ta bort ${X.elims(st.elim)}.` : `Only one set can have the ${x.x}, and the other is then locked, ${x.z} included. So one of them holds ${x.z}: whatever sees every ${x.z} in both cannot be ${x.z}. Remove ${X.elims(st.elim)}.`,
    ],
    alsXYWing: (x, X, st, s, sv) => [
      sv ? `Titta efter tre grupper där n rutor har n + 1 kandidater.` : `Look for three sets of n cells with n + 1 candidates.`,
      sv ? `${X.cells(x.c)} förenas med ${X.cells(x.a)} av ${x.x} och med ${X.cells(x.b)} av ${x.y}: de kan inte båda ha siffran.` : `${X.cells(x.c)} is joined to ${X.cells(x.a)} by ${x.x} and to ${X.cells(x.b)} by ${x.y}: they cannot both hold that digit.`,
      sv ? `Mittgruppen kan inte ha både ${x.x} och ${x.y}, så en av de yttre grupperna blir låst och har ${x.z}. Ta bort ${X.elims(st.elim)}.` : `The middle set cannot hold both ${x.x} and ${x.y}, so one of the outer sets is locked and holds ${x.z}. Remove ${X.elims(st.elim)}.`,
    ],
    sueDeCoq: (x, X, st, s, sv) => [
      sv ? `Titta där ${X.unit(x.box)} möter ${X.unit(x.line)}.` : `Look where ${X.unit(x.box)} meets ${X.unit(x.line)}.`,
      sv ? `${X.cells(x.cells)} har ${X.digits(x.digits)}. ${X.cells(x.lineCells)} i linjen har bara ${X.digits(x.lineDigits)}, ${X.cells(x.boxCells)} i boxen bara ${X.digits(x.boxDigits)}.` : `${X.cells(x.cells)} hold ${X.digits(x.digits)}. ${X.cells(x.lineCells)} in the line ${x.lineCells.length === 1 ? 'holds' : 'hold'} only ${X.digits(x.lineDigits)}, ${X.cells(x.boxCells)} in the box only ${X.digits(x.boxDigits)}.`,
      sv ? `Tillsammans måste de rymma alla de siffrorna, så linjens siffror stannar i linjens del och boxens i boxens. Ta bort ${X.elims(st.elim)}.` : `Together they must hold all of those digits, so the line's digits stay in the line's part and the box's in the box's. Remove ${X.elims(st.elim)}.`,
    ],
    forcingChain: (x, X, st, s, sv) => forcingWords(x, X, st, sv),
    forcingNet: (x, X, st, s, sv) => forcingWords(x, X, st, sv),
    trial: (x, X, st, s, sv) => [
      sv ? `Titta på ${X.cell(x.cell)}.` : `Look at ${X.cell(x.cell)}.`,
      sv ? `Ingen teknik i den här appen hittar nästa steg här.` : `No technique in this app finds the next step here.`,
      sv ? `${X.cell(x.cell)} är ${x.digit} (taget ur lösningen).` : `${X.cell(x.cell)} is ${x.digit} (taken from the solution).`,
    ],
    mistake: (x, X, st, s, sv) => [
      sv ? `Kontrollera ${X.unit(18 + BOX[x.cell])}.` : `Check ${X.unit(18 + BOX[x.cell])}.`,
      sv ? `${X.cell(x.cell)} stämmer inte.` : `${X.cell(x.cell)} is not right.`,
      sv ? `${x.digit} i ${X.cell(x.cell)} är fel. Ta bort den.` : `The ${x.digit} in ${X.cell(x.cell)} is wrong. Take it away.`,
    ],
    missingNote: (x, X, st, s, sv) => [
      sv ? `Kontrollera anteckningarna i ${X.unit(18 + BOX[x.cell])}.` : `Check the notes in ${X.unit(18 + BOX[x.cell])}.`,
      sv ? `Anteckningarna i ${X.cell(x.cell)} saknar en siffra.` : `The notes in ${X.cell(x.cell)} leave a digit out.`,
      sv ? `${X.cell(x.cell)} kan fortfarande vara ${x.digit}: lägg tillbaka den anteckningen.` : `${X.cell(x.cell)} can still be ${x.digit}: put that note back.`,
    ],
    staleNote: (x, X, st, s, sv) => [
      sv ? `Kontrollera anteckningarna.` : `Check your notes.`,
      sv ? `Några anteckningar har en siffra som redan står i samma rad, kolumn eller box.` : `Some notes hold a digit already placed in the same row, column or box.`,
      sv ? `Ta bort ${X.elims(st.elim)}.` : `Remove ${X.elims(st.elim)}.`,
    ],
  };

  function nakedWords(x, X, st, sv, k) {
    return [
      sv ? `Titta på ${X.unit(x.unit)} och dess rutor med få kandidater.` : `Look at ${X.unit(x.unit)} and its cells with few candidates.`,
      sv ? `${X.cells(x.cells)} har tillsammans bara ${X.digits(x.digits)}.` : `${X.cells(x.cells)} hold only ${X.digits(x.digits)} between them.`,
      sv ? `De ${k} siffrorna måste fylla de ${k} rutorna, så de kan inte stå någon annanstans i ${X.units(x.units)}. Ta bort ${X.elims(st.elim)}.` : `Those ${k} digits must fill those ${k} cells, so they cannot go anywhere else in ${X.units(x.units)}. Remove ${X.elims(st.elim)}.`,
    ];
  }

  function hiddenWords(x, X, st, sv) {
    const k = x.cells.length;
    return [
      sv ? `Titta på ${X.unit(x.unit)}.` : `Look at ${X.unit(x.unit)}.`,
      sv ? `I ${X.unit(x.unit)} kan ${X.digits(x.digits)} bara stå i ${X.cells(x.cells)}.` : `In ${X.unit(x.unit)}, ${X.digits(x.digits)} can only go in ${X.cells(x.cells)}.`,
      sv ? `De ${k} rutorna måste rymma de ${k} siffrorna, så alla andra kandidater i dem kan tas bort: ${X.elims(st.elim)}.` : `Those ${k} cells must hold those ${k} digits, so every other candidate in them can go: ${X.elims(st.elim)}.`,
    ];
  }

  function fishWords(x, X, st, sv) {
    const k = x.base.length;
    return [
      sv ? `Titta på ${x.digit}:orna i ${X.units(x.base)}.` : `Look at the ${x.digit}s in ${X.units(x.base)}.`,
      sv ? `I ${X.units(x.base)} kan ${x.digit} bara stå i ${X.units(x.cover)}.` : `In ${X.units(x.base)}, ${x.digit} can only go in ${X.units(x.cover)}.`,
      sv ? `${X.cap(X.units(x.base))} behöver ${fishWord(k, sv)} ${x.digit}:or, och alla måste stå i ${X.units(x.cover)}. Då får ${X.units(x.cover)} sina ${x.digit}:or där, och inga andra rutor i dem kan vara ${x.digit}. Ta bort ${X.elims(st.elim)}.` : `${X.cap(X.units(x.base))} need ${fishWord(k, sv)} ${x.digit}s, and all of them must go in ${X.units(x.cover)}. So ${X.units(x.cover)} get their ${x.digit}s there, and no other cell of theirs can be ${x.digit}. Remove ${X.elims(st.elim)}.`,
    ];
  }

  function finnedWords(x, X, st, sv) {
    return [
      sv ? `Titta på ${x.digit}:orna i ${X.units(x.base)}.` : `Look at the ${x.digit}s in ${X.units(x.base)}.`,
      sv ? `I ${X.units(x.base)} kan ${x.digit} bara stå i ${X.units(x.cover)}, utom fenan ${X.cells(x.fins)} i ${X.unit(x.finBox)}.` : `In ${X.units(x.base)}, ${x.digit} can only go in ${X.units(x.cover)}, except for the fin ${X.cells(x.fins)} in ${X.unit(x.finBox)}.`,
      sv ? `Antingen är fenan ${x.digit}, eller så håller fisken. Båda vägarna tar bort ${x.digit} från de rutor i ${X.units(x.cover)} som ligger i ${X.unit(x.finBox)}: ${X.elims(st.elim)}.` : `Either the fin is ${x.digit}, or the fish holds. Both ways remove ${x.digit} from the cells of ${X.units(x.cover)} inside ${X.unit(x.finBox)}: ${X.elims(st.elim)}.`,
    ];
  }

  function chainHints(x, X, st, s, sv) {
    const lang = sv ? 'sv' : 'en';
    const d = x.digit;
    const first = d
      ? (sv ? `Följ ${d}:ornas starka länkar.` : `Follow the strong links of the ${d}s.`)
      : (sv ? `Följ starka och svaga länkar genom rutor och siffror.` : `Follow strong and weak links through cells and digits.`);
    return [first, chainWords(x.chain, lang, s), chainEnds(st, lang)];
  }

  function forcingWords(x, X, st, sv) {
    const lang = sv ? 'sv' : 'en';
    if (x.kind === 'contradiction') {
      const [i, d] = x.premise;
      return [
        sv ? `Pröva vad ${X.cell(i)} = ${d} leder till.` : `Try where ${X.cell(i)} = ${d} leads.`,
        sv ? `Om ${X.cell(i)} vore ${d}: ${logWords(x.log, lang) || '…'}.` : `If ${X.cell(i)} were ${d}: ${logWords(x.log, lang) || '…'}.`,
        sv ? `Då ${brokenWords(x.broken, lang)}. Så ${X.cell(i)} är inte ${d}.` : `Then ${brokenWords(x.broken, lang)}. So ${X.cell(i)} is not ${d}.`,
      ];
    }
    const [j, e] = x.target;
    const branches = x.branches.map((b) => {
      const [i, d] = b.premise;
      return (sv ? `Om ${X.cell(i)} = ${d}: ` : `If ${X.cell(i)} = ${d}: `) + logWords(b.log, lang) + '.';
    }).join(' ');
    const head = x.kind === 'cell'
      ? (sv ? `${X.cell(x.cell)} kan bara vara ${X.digits(x.branches.map((b) => b.premise[1]), 'eller')}. Följ varje möjlighet.` : `${X.cell(x.cell)} can only be ${X.digits(x.branches.map((b) => b.premise[1]), 'or')}. Follow each possibility.`)
      : (sv ? `${x.digit} kan bara stå i ${X.cells(x.branches.map((b) => b.premise[0]), 'eller')} i ${X.unit(x.unit)}. Följ varje möjlighet.` : `${x.digit} can only go in ${X.cells(x.branches.map((b) => b.premise[0]), 'or')} in ${X.unit(x.unit)}. Follow each possibility.`);
    return [head, branches, sv ? `Alla vägar leder till ${X.cell(j)} = ${e}, så ${X.cell(j)} är ${e}.` : `Every way leads to ${X.cell(j)} = ${e}, so ${X.cell(j)} is ${e}.`];
  }

  function name(id, lang, step) {
    const k = lang === 'sv' ? 1 : 0;
    if (step && step.x && step.x.sashimi && /^finned/.test(id)) {
      const base = { finnedXWing: 'X-Wing', finnedSwordfish: 'Swordfish', finnedJellyfish: 'Jellyfish' }[id];
      return lang === 'sv' ? `Sashimi-${base}` : `Sashimi ${base}`;
    }
    if (id === 'uniqueRect2' && step && step.x && step.x.type === 5) return k ? 'Unik rektangel, typ 5' : 'Unique rectangle, type 5';
    if (id === 'aic' && step && step.x && step.x.grouped) return k ? 'Alternerande kedja med grupper' : 'Grouped alternating inference chain';
    if (id === 'xChain' && step && step.x && step.x.grouped) return k ? 'X-kedja med grupper' : 'Grouped X-Chain';
    if (id === 'nakedPair' && step && step.x && step.x.locked) return k ? 'Låst par' : 'Locked pair';
    if (id === 'nakedTriple' && step && step.x && step.x.locked) return k ? 'Låst trippel' : 'Locked triple';
    return (NAMES[id] || [id, id])[k];
  }

  const short = (id, lang) => (SHORT[id] || ['', ''])[lang === 'sv' ? 1 : 0];

  // hint(step, level 1-4, lang, state) -> { title, text }
  function hint(step, level, lang, state) {
    const L = lang === 'sv' ? 'sv' : 'en';
    const title = name(step.t, L, step);
    if (level <= 1) return { title, text: short(step.t, L) };
    const f = H[step.t];
    const parts = f ? f(step.x, WORDS[L], step, state, L === 'sv') : ['', '', ''];
    return { title, text: parts[Math.min(level, 4) - 2] };
  }

  // ── The names in the words ──────────────────────────────────────────────

  // A text cut at the cells and units it names: [{ text, cells }], `cells`
  // the cells meant, or null for the words between. The number after a
  // comma belongs to the name only in the plural: 'In box 8, 1 and 5 can
  // only go in ...' names one box and two digits.
  const NAMED = /\b(?:r[1-9]+c[1-9]+(?:\/r[1-9]+c[1-9]+)*|(?:rows|columns|boxes|raderna|kolumnerna|boxarna) [1-9](?:, [1-9])*(?: (?:and|och) [1-9])?|(?:row|column|box|rad|kolumn) [1-9])(?![0-9])/gi;
  function refs(text) {
    const out = [];
    let at = 0;
    for (const m of String(text).matchAll(NAMED)) {
      if (m.index > at) out.push({ text: text.slice(at, m.index), cells: null });
      out.push({ text: m[0], cells: cellsOf(m[0]) });
      at = m.index + m[0].length;
    }
    if (at < text.length) out.push({ text: text.slice(at), cells: null });
    return out;
  }
  function cellsOf(name) {
    const out = new Set();
    if (/^r[1-9]+c/i.test(name)) {
      for (const one of name.split('/')) {
        const [, rows, cols] = /^r([1-9]+)c([1-9]+)$/i.exec(one);
        for (const r of rows) for (const c of cols) out.add((r - 1) * 9 + (c - 1));
      }
    } else {
      const first = /^r/i.test(name) ? 0 : /^[ck]/i.test(name) ? 9 : 18;
      for (const n of name.match(/[1-9]/g)) for (const i of UNITS[first + (n - 1)]) out.add(i);
    }
    return [...out].sort((a, b) => a - b);
  }

  return { NAMES, SHORT, name, short, hint, words: WORDS, chainWords, logWords, refs };
})(typeof SU_CORE !== 'undefined' ? SU_CORE : require('./sudoku-core.js'));

if (typeof module !== 'undefined' && module.exports) module.exports = SU_TEXT;
