#!/usr/bin/env node
/*
  What somebody's devices share of sudoku.html, in Node (SU_FAMILY,
  sudoku/js/sudoku-family.js): what goes out of the store and what stays,
  a game gone on with on another device, on two at once, solved on one while
  it is open on the other, and counted once; the statistics of two put
  together, emptied on one and brought back from an earlier day; how many
  games, times and solved puzzles there is room for; somebody else who takes
  over; and three devices that do things at random.

      node sudoku/tests/test-family.js [rounds] [seed]
*/
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '../..');
const file = (f) => path.join(ROOT, f);
const R = require(file('sudoku/js/sudoku-record.js'));
const F = require(file('sudoku/js/sudoku-family.js'));
const SYNC = require(file('family/js/family-sync.js'));
const tryPart = require(file('family/tests/adapter.js'));

const ROUNDS = +process.argv[2] || 60, SEED = +process.argv[3] || 1;
let checks = 0, failures = 0;
process.exitCode = 1;       // until the last line has been written: a promise never kept ends the run without a word
function check(label, got, want) {
  checks++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failures++;
  console.log(ok ? `ok    ${label}` : `FAIL  ${label}: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`);
}
const section = (name) => console.log(`\n# ${name}`);
const plain = (x) => JSON.parse(JSON.stringify(x));
const sorted = (x) => Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)));

// ── A page with no page ─────────────────────────────────────────────────────

// What it keeps goes through the page's own check each time, as it does in a
// browser. The clock is the family's, and goes on by itself.
let clock = Date.now() - 40 * 86400000;
const now = () => (clock += 1000);
function page(raw) {
  const here = { store: R.sound(plain(raw || null)), busy: false };
  here.part = F.part({
    store: () => here.store, busy: () => here.busy,
    stamp: (mark) => { here.store.mark = mark; }, take: (store) => { here.store = R.sound(plain(store)); },
  });
  return here;
}
const lines = {};
const clues = (level, n) => (lines[level] || (lines[level] = fs.readFileSync(file(`sudoku/data/l${level}-00.txt`), 'utf8').split('\n')))[n - 1].slice(0, 81);
const keep = (here, o) => { R.keepGame(here.store, o, now()); return o.id; };
const game = (here, id) => plain(here.store.games[id]);

// What somebody does, as the page does it. A puzzle opened: its number in
// the library's second level, or as `more` says.
const open = (here, n, more) => {
  const level = (more && more.level) || 2, givens = clues(level, n);
  return keep(here, Object.assign({
    id: `lib:${level}:${n}`, kind: 'lib', level, n, date: '', tier: '', tech: '', score: 1.2, title: '', givens, values: givens,
    notes: Array(81).fill('0').join(','), colours: '0'.repeat(81), marks: '', elapsed: 0, mistakes: 0, hints: 0, checks: 0, revealed: false, done: false,
    started: now(), beat: 0, undo: [], save: null,
  }, more));
};
// Digits in the next empty cells, ten seconds each.
const write = (here, id, digits = '5') => {
  const o = game(here, id);
  for (const d of String(digits)) {
    const i = o.values.indexOf('.');
    o.values = o.values.slice(0, i) + d + o.values.slice(i + 1);
    o.undo.push([[i, 'v', 0, +d]]);
    o.elapsed += 10000;
  }
  return keep(here, o);
};
const begin = (here, n, digits = '5', more) => write(here, open(here, n, more), digits);
// The clock runs on, and nothing is done.
const look = (here, id, secs = 60) => { const o = game(here, id); o.elapsed += secs * 1000; return keep(here, o); };
const count = (here, id, what) => { const o = game(here, id); for (const k of what) o[k]++; return keep(here, o); };
const solve = (here, id, secs) => { const o = game(here, id); if (secs) o.elapsed = secs * 1000; return R.addSolved(here.store, o, now()); };
const putAway = (here, id) => { delete here.store.games[id]; };
const again = (here, id) => { const o = game(here, id); return keep(here, Object.assign(o, { values: o.givens, elapsed: 0, mistakes: 0, hints: 0, checks: 0, undo: [], save: null, started: now() })); };
const reset = ({ store }) => Object.assign(store, { stats: {}, solved: {}, times: {}, daily: {}, dailyLate: {}, history: [] });
const practise = ({ store }, id, clean = true) => {
  const tr = store.training[id] || (store.training[id] = { done: 0, clean: 0, next: 0, play: 0 });
  tr.done++; tr.next++;
  if (!clean) return;
  tr.clean++;
  if (store.asked[id] > 1) store.asked[id]--; else delete store.asked[id];
};
const ask = ({ store }, id) => { store.asked[id] = (store.asked[id] || 0) + 1; };

// What there is to see.
const filled = (here, id) => (here.store.games[id] ? here.store.games[id].values.replace(/\./g, '').length - here.store.games[id].givens.replace(/\./g, '').length : null);
const going = (here) => R.inProgress(here.store.games).map((o) => o.id);
const sums = (here, level = 2) => { const s = here.store.stats[level]; return s ? [s.solved, s.time / 1000, s.best / 1000, s.clean] : null; };
const bitsOf = (here, level = 2) => { const b = R.unpackSolved(here.store.solved[level]), out = []; for (let n = 1; n <= 10000; n++) if (b[(n - 1) >> 3] & (1 << ((n - 1) & 7))) out.push(n); return out; };

// ── A person's devices ──────────────────────────────────────────────────────

// sync() brings them in step, one after another, as family.js does.
function family() {
  const server = { ver: 0, box: null, less: 0, went: 0 };     // how much was said to have been taken away the last time, and in all
  let n = 0;
  const newId = () => `id${9999 - ++n}`;     // each before the last one, so that the order of ids is not the order of things
  const at = (here) => {
    here.kept = here.kept || new Map();
    here.device = here.device || newId();
    const net = {
      get: async (box, not) => (server.ver && server.ver !== not ? { ver: server.ver, box: plain(server.box) } : { ver: server.ver }),
      put: async (box, ver, it, less) => {
        if (ver !== server.ver) return { ok: false, ver: server.ver, box: plain(server.box) };
        server.ver = ver + 1;
        server.box = plain(it);
        server.went += server.less = less;
        return { ok: true, ver: server.ver };
      },
      day: async () => [plain(server.then)],
    };
    return { device: here.device, newId, whose: 'kim', net, keep: { get: async (b) => here.kept.get(b) || null, put: async (b, it) => { here.kept.set(b, plain(it)); } } };
  };
  return {
    server,
    async sync(...pages) { for (const here of pages) here.said = await SYNC.run('box', here.part, at(here)); },
    // It asks, and nobody answers.
    asks: (here) => SYNC.run('box', here.part, Object.assign(at(here), { net: { get: async () => { throw new Error('no answer'); } } })).catch(() => {}),
    back: (here) => SYNC.bringBack('box', here.part, at(here), 1),
    turnTo: async (here, whose) => (await SYNC.turnTo('box', here.part, Object.assign(at(here), { whose })))(),
  };
}
// Devices that know each other, with what the first one has.
async function known(...pages) { const f = family(); await f.sync(...pages, ...pages); return f; }
// The same is on all of them, and there is nothing more to share.
const even = async (f, ...pages) => {
  const was = JSON.stringify([...pages.map((p) => p.store), f.server.ver]);
  await f.sync(...pages, ...pages);
  return pages.every((p) => p.said === 'even') && JSON.stringify([...pages.map((p) => p.store), f.server.ver]) === was;
};

(async () => {
  section('what goes and what stays');
  {
    const a = page(), b = page({ settings: { side: 'left', coords: true, lang: 'en' }, draft: '7' + '.'.repeat(80) });
    const one = begin(a, 14, '52', { notes: ['0', 'a'].concat(Array(79).fill('0')).join(','), colours: '3' + '0'.repeat(80), marks: ['0', '8'].concat(Array(79).fill('0')).join(','), hints: 1, mistakes: 2, beat: 300 });
    a.store.games[one].save = { values: clues(2, 14), notes: Array(81).fill(0).join(','), colours: '0'.repeat(81), marks: '' };
    solve(a, begin(a, 1, '123'), 300);
    solve(a, begin(a, 7, '1', { level: 4, kind: 'daily', date: R.dayKey(clock), tier: 'hard' }), 700);
    solve(a, begin(a, 9, '1', { level: 5, kind: 'daily', date: '2026-11-29', tier: 'expert' }), 900);
    ask(a, 'xWing'); ask(a, 'xWing'); practise(a, 'swordfish');
    Object.assign(a.store.settings, { lang: 'sv', side: 'right', timer: false, counts: false, awake: false, mistakes: 'show', shade: true, notesStart: 'all', newFrom: 'any', autoNotes: false });
    a.store.current = one;
    a.store.draft = clues(2, 3);
    const f = await known(a, b), mine = plain(a.store), its = plain(b.store);
    check('all that has been done is on the other device', ['solved', 'times', 'stats', 'daily', 'dailyLate', 'training', 'asked', 'history'].filter((k) => JSON.stringify(sorted(its[k])) !== JSON.stringify(sorted(mine[k]))), []);
    check('...so is the game that is in progress, as it stands, with the place to go back to', [Object.keys(mine.games[one]).filter((k) => JSON.stringify(mine.games[one][k]) !== JSON.stringify(its.games[one][k])), R.boardOf(mine.games[one]) === R.boardOf(its.games[one])], [['undo', 'save'], true]);
    check('...but for the list of its moves, which is the first device\'s own', [mine.games[one].undo.length, its.games[one].undo.length], [2, 0]);
    const habits = ['mistakes', 'peers', 'same', 'shade', 'autoNotes', 'celebrate', 'notesStart', 'hintStyle', 'newFrom'], screen = ['side', 'awake', 'lang', 'coords', 'timer', 'counts'];
    check('the settings that go with the player go along', habits.map((k) => its.settings[k]), habits.map((k) => mine.settings[k]));
    check('...those that go with the screen stay on each device', [a, b].map((x) => screen.map((k) => x.store.settings[k])), [['right', false, 'sv', false, false, false], ['left', true, 'en', true, true, true]]);
    check('...as do the game on the board and a puzzle being typed in', [a.store.current, b.store.current, a.store.draft, b.store.draft], [one, null, clues(2, 3), '7' + '.'.repeat(80)]);
    check('none of that is sent', /"(?:side|awake|lang|coords|timer|counts|current|draft|savedAt|undo|mark)"/.test(JSON.stringify(f.server.box.data)), false);
    check('the store is known by its mark, which says whose it is', [mine.mark.split('.')[0], its.mark.split('.')[0], mine.mark === its.mark], ['kim', 'kim', false]);
    check('...and which is in no file', [R.packFile(a.store).includes(mine.mark), 'mark' in R.readFile(JSON.stringify({ kind: R.FILE_KIND, store: mine }), R.DEFAULTS).store], [false, false]);
    check('nothing changes the second time', await even(f, a, b), true);
  }
  {
    const nothing = (how) => { const a = page(); how(a); return F.untouched(a.store); };
    check('where a puzzle has only been looked at nothing has been done', [nothing(() => {}), nothing((a) => { open(a, 3); a.store.training.xWing = { done: 0, clean: 0, next: 0, play: 0 }; a.store.settings.side = 'left'; a.store.draft = clues(2, 1); })], [true, true]);
    check('...a digit, a setting, a hint and a lesson practised are something', [nothing((a) => begin(a, 3)), nothing((a) => { a.store.settings.shade = true; }), nothing((a) => ask(a, 'xWing')), nothing((a) => practise(a, 'xWing', false))], [false, false, false, false]);
    const a = page(), b = page();
    open(a, 3); open(a, 4, { notes: Array.from(require(file('sudoku/js/sudoku-core.js')).candidates(require(file('sudoku/js/sudoku-core.js')).parse(clues(2, 4))), (m) => m.toString(36)).join(',') });
    solve(b, begin(b, 9), 100);
    const f = await known(a, b);
    check('a puzzle that has only been looked at stays where it is, with the notes that the page wrote in it', [sums(a), Object.keys(a.store.games).length, Object.keys(b.store.games).length, JSON.stringify(f.server.box.data.done.games)], [[1, 100, 100, 1], 2, 0, '{}']);
  }
  {
    // One of them plays as the page is from the start, the other has chosen.
    const a = page(), b = page({ settings: { mistakes: 'show', shade: true } });
    begin(a, 14); ask(a, 'xWing'); ask(a, 'xWing'); ask(a, 'xWing'); ask(b, 'xWing'); ask(b, 'xWing');
    const f = await known(a, b);
    check('what one has chosen is not undone by one who has chosen nothing, when they meet', [a, b].map((x) => [x.store.settings.mistakes, x.store.settings.shade]), Array(2).fill(['show', true]));
    check('...and hints asked for may be the same ones: the larger', [a.store.asked, b.store.asked], [{ xWing: 3 }, { xWing: 3 }]);
    // A page of a later version has been here.
    Object.assign(f.server.box.data, { later: 1 }).done.later = 2;
    f.server.box.data.done.games['lib:2:14'] = { later: 3 };
    f.server.box.data.done.games['lib:2:15'] = { later: 4 };
    f.server.ver++;
    write(a, 'lib:2:14', '12');
    await f.sync(a, b, a);
    const { later, done } = f.server.box.data;
    check('what a later version of the page has put there stays there', [later, done.later, done.games['lib:2:15']], [1, 2, { later: 4 }]);
    check('...and takes no game away that is here', [filled(a, 'lib:2:14'), filled(b, 'lib:2:14'), going(a).length], [3, 3, 1]);
  }

  section('the puzzles brought in');
  {
    const a = page(), b = page(), bring = (x, n, name) => R.keepMine(x.store, { givens: clues(3, n), kind: 'imp', level: 3, name }, now());
    const names = (x) => Object.values(x.store.mine).map((m) => m.name).sort().join();
    bring(a, 1, 'ett'); bring(a, 2, 'två'); bring(b, 3, 'tre'); a.store.seen.welcome = 1;
    const f = await known(a, b);
    check('those of both are on both when they meet', [names(a), names(b)], ['ett,tre,två', 'ett,tre,två']);
    check('...what the page has shown once is each device\'s own', [a.store.seen, b.store.seen], [{ welcome: 1 }, {}]);
    a.store.mine[clues(3, 1)].name = 'nytt namn'; delete b.store.mine[clues(3, 2)]; bring(b, 4, 'fyra');
    await f.sync(a, b, a);
    check('named on one, taken away and brought in on the other: so on both', [names(a), names(b)], ['fyra,nytt namn,tre', 'fyra,nytt namn,tre']);
    const id = begin(a, 14, '123');
    a.store.games[id].pace = [1, 25, 2, 35, 3, 45];
    await f.sync(a, b, a);
    check('when a game\'s digits came is known where they were written, and nowhere else', [game(a, id).pace.length, game(b, id).pace], [6, []]);
    write(b, id, '4');
    await f.sync(b, a);
    check('...and not of a board that has been gone on with elsewhere', game(a, id).pace, []);
  }

  section('a game on two devices');
  {
    const a = page(), b = page(), id = begin(a, 14, '123');
    const f = await known(a, b);
    write(b, id, '45');
    await f.sync(b, a);
    check('gone on with on the other device: it stands there as it does here', [filled(a, id), filled(b, id), game(a, id).elapsed], [5, 5, 50000]);
    check('...and the moves that led to another board are gone', [game(a, id).undo.length, game(b, id).undo.length], [0, 2]);
    b.busy = true;
    write(a, id, '6');
    await f.sync(a, b);
    check('not while somebody is in the middle of something', [b.said, filled(b, id)], ['waiting', 5]);
    b.busy = false;
    await f.sync(b);
    check('...but after it', [b.said, filled(b, id)], ['taken', 6]);
    look(a, id, 500);
    write(b, id, '7');
    await f.sync(b, a, b);
    check('a page that only lies open does not take back what is done on another device', [filled(a, id), filled(b, id)], [7, 7]);
    look(b, id, 5);
    write(a, id, '8');
    look(b, id, 5000);
    await f.sync(a, b, a);
    check('...whichever of them is heard first and whichever clock has gone on longer', [filled(a, id), filled(b, id)], [8, 8]);
    look(a, id, 100);
    await f.sync(a, b);
    check('...and the time goes along where nothing else is done', [game(b, id).elapsed, game(b, id).elapsed === game(a, id).elapsed, await even(f, a, b)], [game(a, id).elapsed, true, true]);
  }
  {
    const a = page(), b = page(), id = begin(a, 14, '123');
    const f = await known(a, b);
    write(a, id, '9'); count(a, id, ['mistakes', 'mistakes', 'checks']);
    write(b, id, '45'); count(b, id, ['mistakes', 'hints', 'hints']);
    write(a, id, '9');
    const board = game(a, id).values;
    await f.sync(a, b, a);
    check('gone on with on both: as it stands where it was gone on with last', [game(a, id).values, game(b, id).values], [board, board]);
    check('...never of both boards, and what has been counted is the higher of the two', [a, b].map((x) => [game(x, id).mistakes, game(x, id).hints, game(x, id).checks]), [[2, 2, 1], [2, 2, 1]]);
    const second = going(b).find((k) => k !== id);
    check('...and the other board is kept beside it: nothing that has been done is gone', [a, b].map((x) => [going(x).length, filled(x, id), game(x, second).values.replace(/\./g, '').length]), Array(2).fill([2, 5, clues(2, 14).replace(/\./g, '').length + 5]));
    check('...with the list of its moves where they were made', [game(b, second).undo.length, game(a, second).undo.length], [2, 0]);
    write(b, second, '7'); write(a, id, '8');
    await f.sync(a, b, a, b);
    check('...and each goes on with theirs, without a third', [a, b].map((x) => [going(x).length, filled(x, id), filled(x, second)]), Array(2).fill([2, 6, 6]));
    const shown = game(b, id);
    keep(b, Object.assign(shown, { revealed: true })); look(b, id, 9);
    write(a, id, '1');
    await f.sync(a, b, a);
    check('one whose solution has been shown on either device has been shown it', [game(a, id).revealed, game(b, id).revealed], [true, true]);
    solve(b, second, 900);
    await f.sync(b, a);
    check('one of the two solved: it was the same game, and neither is in progress', [a, b].map((x) => [going(x), sums(x)]), Array(2).fill([[], [1, 900, 900, 0]]));
    check('nothing more to share after that', await even(f, a, b), true);
  }
  {
    // The one that lay open goes on from where it stood, with what has been done on the other already.
    const C = require(file('sudoku/js/sudoku-core.js')), solution = [...C.solve(C.parse(clues(2, 14)), { limit: 1 }).solution];
    const notes = (o) => Object.assign(o, { notes: Array.from(C.candidates(C.parse(o.values)), (m) => m.toString(36)).join(',') });
    const right = (here, id, cells) => { const o = game(here, id), v = [...o.values]; for (const i of cells) v[i] = String(solution[i]); return keep(here, notes(Object.assign(o, { values: v.join(''), elapsed: o.elapsed + 9000 * cells.length }))); };
    const note = (here, id, f) => { const o = game(here, id), n = o.notes.split(','), i = empty[20]; n[i] = f(parseInt(n[i], 36)).toString(36); return keep(here, Object.assign(o, { notes: n.join(',') })); };
    const empty = [...clues(2, 14)].flatMap((d, i) => (d === '.' ? [i] : [])), at = (x, id) => going(x).filter((k) => R.sameName(k, id)).map((k) => filled(x, k)).sort((m, n) => m - n);
    for (const [what, first, done, want] of [
      ['a digit that is on the other board already: the board that has come further is the one', 0, () => {}, [5]],
      ['...whichever of them is heard first', 1, () => {}, [5]],
      ['...but not when there is another digit too', 0, (b, id) => right(b, id, [empty[9]]), [4, 5]],
      ['...nor when one that is on the other board has been rubbed out', 0, (b, id) => { const o = game(b, id), v = [...o.values]; v[empty[0]] = '.'; keep(b, Object.assign(o, { values: v.join('') })); }, [2, 5]],
      ['...or a note written', 1, (b, id) => note(b, id, (m) => m | 1), [3, 5]],
      ['...or one taken away', 0, (b, id) => note(b, id, (m) => m & (m - 1)), [3, 5]],
      ['...or a cell coloured', 0, (b, id) => keep(b, Object.assign(game(b, id), { colours: `4${'0'.repeat(80)}` })), [3, 5]],
      ['...or a note', 1, (b, id) => keep(b, Object.assign(game(b, id), { marks: ['8'].concat(Array(80).fill('0')).join(',') })), [3, 5]],
      ['...or a place kept to go back to', 0, (b, id) => { const o = game(b, id), { values, notes: n, colours, marks } = o; keep(b, Object.assign(o, { save: { values, notes: n, colours, marks } })); }, [3, 5]],
    ]) {
      const a = page(), b = page(), id = right(a, open(a, 14), empty.slice(0, 2)), f = await known(a, b);
      right(a, id, [empty[2], empty[3], empty[12]]);
      right(b, id, [empty[3]]);
      done(b, id);
      const board = game(a, id).values;
      await (first ? f.sync(b, a, b) : f.sync(a, b, a));
      check(what, [at(a, id), at(b, id), want.length > 1 || (game(a, id).values === board && game(b, id).values === board), await even(f, a, b)], [want, want, true, true]);
    }
  }
  {
    // The same puzzle begun on two devices that had not heard of each other.
    const a = page(), b = page(), id = begin(a, 14, '1234567');
    count(a, id, ['mistakes', 'hints']);
    begin(b, 14, '89');
    const f = await known(a, b);
    const boards = (x) => going(x).map((k) => filled(x, k)).sort();
    check('one puzzle begun twice is two games in progress', [boards(a), boards(b), new Set(going(a).map((k) => game(a, k).started)).size], [[2, 7], [2, 7], 2]);
    check('...each with what was counted in it', [a, b].map((x) => going(x).map((k) => game(x, k)).map((o) => [o.elapsed / 1000, o.mistakes, o.hints]).sort((m, n) => m[0] - n[0])), Array(2).fill([[20, 0, 0], [70, 1, 1]]));
    for (const k of going(a).slice()) if (k !== id) putAway(a, k);
    await f.sync(a, b);
    check('...one of them put away: one', [going(a), going(b)], [[id], [id]]);
    write(a, id, '1'); again(b, id); write(b, id, '9');
    await f.sync(b, a, b);
    check('begun again on the one while the other goes on with it: both', [boards(a), boards(b)], [[1, 3], [1, 3]]);
  }
  {
    const a = page(), b = page();
    begin(a, 14, '55', { notes: ['0', 'a'].concat(Array(79).fill('0')).join(',') }); begin(b, 14, '5555');
    await known(a, b);
    check('...also when all the digits of the one are in the other: it has notes and a time of its own', [a, b].map((x) => going(x).map((k) => filled(x, k)).sort()), Array(2).fill([2, 4]));
  }
  {
    const a = page(), b = page(), c = page(), id = begin(a, 14, '123'), f = await known(a, b, c);
    write(a, id, '4'); write(b, id, '56'); write(c, id, '789');
    await f.sync(a, b, c, a, b);
    check('gone on with on three: all three boards, on all three', [a, b, c].map((x) => going(x).map((k) => filled(x, k)).sort()), Array(3).fill([4, 5, 6]));
  }
  {
    const three = [page(), page(), page()], [a, b, c] = three, id = begin(a, 14, '123'), f = await known(...three);
    write(a, id, '4'); write(b, id, '56'); write(c, id, '789');
    for (const x of three) x.store.games[id].at = clock;
    await f.sync(a, b, c, a, b);
    check('...also when it was in the same moment', three.map((x) => going(x).map((k) => filled(x, k)).sort()), Array(3).fill([4, 5, 6]));
  }
  {
    // Two who play the same puzzle at the same time, and hear of each other now and then.
    const a = page(), b = page(), id = begin(a, 14, '1'), on = new Map([[a, id], [b, id]]), its = (x) => going(x).filter((k) => R.sameName(k, id));
    for (let n = 21; n <= 25; n++) begin(a, n, '12');
    const f = await known(a, b);
    for (let k = 0; k < 20; k++) {
      write(a, on.get(a), '6'); write(b, on.get(b), '7');
      for (const x of [a, b]) {
        const board = R.boardOf(game(x, on.get(x)));
        await f.sync(x);
        on.set(x, its(x).find((i) => R.boardOf(game(x, i)) === board));      // the page goes on with its board, whatever that is called now
      }
    }
    await f.sync(a, b);
    check('two who play the same puzzle at the same time have a game each, and no more come of it', [a, b].map((x) => [its(x).map((k) => filled(x, k)), going(x).length]), Array(2).fill([[21, 21], 7]));
  }
  for (const [what, done, want] of [['put away', putAway, [4]], ['begun again', (x, id) => { again(x, id); write(x, id, '7'); }, [1, 4]]]) {
    const a = page(), b = page(), id = begin(a, 14, '1'), f = await known(a, b);
    write(a, id, '2'); write(b, id, '345');
    await f.sync(a, b);
    done(a, id);
    await f.sync(a, b, a);
    check(`${what} before it was heard that the other device has kept it beside its own: so it is`, [a, b].map((x) => going(x).map((k) => filled(x, k)).sort()), Array(2).fill(want));
  }
  {
    const a = page(), b = page(), id = begin(a, 14, '1234567'), f = await known(a, b);
    again(b, id); write(b, id, '9');
    await f.sync(b, a);
    check('begun again on one of them only: begun again', [filled(a, id), filled(b, id), going(a).length], [1, 1, 1]);
    for (const [what, ahead, digits] of [['...also where it has lain open on the other', 0, '89'], ['...on one whose clock is days ahead, too', 3 * 86400000, '897']]) {
      again(b, id); write(b, id, digits);
      look(a, id);
      a.store.games[id].at += ahead;
      await f.sync(b, a, b);
      check(what, [filled(a, id), filled(b, id), going(a).length, going(b).length], [digits.length, digits.length, 1, 1]);
    }
  }
  {
    // An old copy of the store, whose games have been gone on with since.
    const a = page(), b = page(), id = begin(a, 14, '123');
    const f = await known(a, b), old = plain(b.store);
    write(a, id, '45');
    await f.sync(a, b);
    b.store = R.sound(R.readFile(R.packFile(old), R.DEFAULTS).store);
    await f.sync(b, a);
    check('a file from before they were gone on with: they are not there twice', [a, b].map((x) => [going(x), filled(x, id)]), Array(2).fill([[id], 5]));
    b.store = R.sound(R.readFile(R.packFile(old), R.DEFAULTS).store);
    write(b, id, '9');
    await f.sync(b, a);
    check('...but one that has been gone on with from there is', [a, b].map((x) => going(x).map((k) => filled(x, k)).sort()), [[4, 5], [4, 5]]);
  }
  {
    const a = page(), b = page(), id = begin(a, 14, '123'), other = begin(a, 15, '1');
    const f = await known(a, b);
    putAway(a, id);
    look(b, id);
    b.store.current = id;
    const was = plain(b.store);
    await f.sync(a, b, a);
    check('put away on one device: gone on the other, also where it has lain open', [going(a), going(b), F.into(f.server.box.data, was).current], [[other], [other], null]);
    putAway(a, other);
    write(b, other, '2');
    await f.sync(a, b, a);
    check('...but not one that somebody has gone on with there', [filled(a, other), filled(b, other)], [2, 2]);
  }

  section('a game solved');
  {
    const a = page(), b = page(), id = begin(a, 14, '123');
    const f = await known(a, b);
    solve(a, id, 200);
    look(b, id);
    await f.sync(a, b, a);
    check('solved on one device it is not in progress on the other', [going(a), going(b)], [[], []]);
    check('...where it is among the solved ones', [bitsOf(b), sums(b), b.store.history.length, b.store.times], [[14], [1, 200, 200, 1], 1, { '2:14': 200 }]);
  }
  {
    const a = page(), b = page(), id = begin(a, 14, '123');
    const f = await known(a, b);
    solve(a, id, 200);
    write(b, id, '45');
    await f.sync(a, b, a);
    check('gone on with on the other after it was solved: it does not come back', [going(a), going(b), sums(a), sums(b)], [[], [], [1, 200, 200, 1], [1, 200, 200, 1]]);
    begin(b, 14, '1');
    await f.sync(b, a);
    check('...but the same puzzle can be begun once more', [going(a), going(b)], [[id], [id]]);
    solve(b, id, 100);
    await f.sync(b, a);
    check('...and solved once more: that is another time', [sums(a), a.store.history.length, a.store.times, bitsOf(a)], [[2, 300, 100, 2], 2, { '2:14': 100 }, [14]]);
  }
  for (const first of ['the first', 'the second']) {
    const a = page(), b = page(), id = begin(a, 14, '123'), before = begin(a, 15, '1');
    solve(a, before, 500);
    const f = await known(a, b);
    solve(a, id, 200); solve(b, id, 300);
    solve(b, begin(b, 16, '1', { hints: 1 }), 400);
    await (first === 'the first' ? f.sync(a, b, a) : f.sync(b, a, b));
    check(`one game solved on both: it is counted once, and as it was solved first (${first} is heard first)`, [a, b].map((x) => [sums(x), x.store.history.map((e) => e.secs), x.store.times, bitsOf(x)]),
      Array(2).fill([[3, 1100, 200, 2], [500, 200, 400], { '2:14': 200, '2:15': 500, '2:16': 400 }, [14, 15, 16]].map((x, i) => (i === 2 ? a.store.times : x))));
    check('...in the time of the one that is in the list', [a.store.times['2:14'], b.store.times['2:14'], await even(f, a, b)], [200, 200, true]);
  }

  {
    const a = page({ stats: { 2: { solved: 40, time: 9e6, best: 1e5, clean: 30 } }, solved: { 2: '/w==' } }), b = page(), id = begin(a, 14, '123');
    const f = await known(a, b);
    solve(a, id, 200); solve(b, id, 300);
    await f.sync(b, a);
    begin(b, 15);
    await f.sync(b, a);
    check('...and what was counted before there was a list of them is not taken for emptied', [a, b].map((x) => [sums(x), bitsOf(x).length]), Array(2).fill([[41, 9200, 100, 31], 9]));
  }

  section('what two devices have counted');
  {
    const a = page(), b = page();
    solve(a, begin(a, 1), 300);
    const f = await known(a, b);
    solve(a, begin(a, 2), 250); solve(a, begin(a, 3, '5', { hints: 2 }), 400);
    solve(b, begin(b, 4), 200); solve(b, begin(b, 5, '1', { level: 6 }), 2000);
    ask(a, 'xWing'); ask(a, 'xWing'); ask(b, 'xWing'); practise(a, 'swordfish'); practise(b, 'swordfish', false);
    await f.sync(a, b, a);
    check('games solved on both are added up, by level', [a, b].map((x) => [sums(x), sums(x, 6), bitsOf(x), bitsOf(x, 6)]), Array(2).fill([[4, 1150, 200, 3], [1, 2000, 2000, 1], [1, 2, 3, 4], [5]]));
    check('...the list of them has them all, in order', [a, b].map((x) => x.store.history.map((e) => e.n)), Array(2).fill([1, 2, 3, 4, 5]));
    check('...so are hints asked for and positions practised', [a, b].map((x) => [x.store.asked, x.store.training.swordfish]), Array(2).fill([{ xWing: 3 }, { done: 2, clean: 1, next: 1, play: 0 }]));
    practise(a, 'xWing'); practise(b, 'xWing');
    await f.sync(a, b, a);
    check('...and practice makes up for the hints of both', [a.store.asked, b.store.asked], [{ xWing: 1 }, { xWing: 1 }]);
    practise(a, 'xWing'); ask(b, 'xWing');
    await f.sync(a, b, a);
    check('...one more there and one less here is as many as before', [a.store.asked, b.store.asked], [{ xWing: 1 }, { xWing: 1 }]);
    practise(a, 'xWing'); practise(b, 'xWing');
    await f.sync(a, b, a);
    check('...and never fewer than none', [a.store.asked, b.store.asked, await even(f, a, b)], [{}, {}, true]);
  }
  {
    // Counted in the days before there was a history.
    const a = page({ stats: { 2: { solved: 40, time: 9e6, best: 1e5, clean: 30 } }, solved: { 2: '/w==' } }), b = page({ stats: { 2: { solved: 10, time: 3e6, best: 9e4, clean: 4 } }, solved: { 2: 'AQE=' } });
    solve(a, begin(a, 21), 300); solve(b, begin(b, 22), 200);
    const f = await known(a, b);
    check('two that have never met: what the lists tell of is added up, and of the rest there is the larger', [sums(a), sums(b)], Array(2).fill([42, 9500, 90, 32]));
    check('...and the puzzles that either has solved are solved', [bitsOf(a), bitsOf(b)], Array(2).fill([1, 2, 3, 4, 5, 6, 7, 8, 9, 21, 22]));
    solve(b, begin(b, 23), 100);
    await f.sync(b, a);
    check('...from then on each game is one', [sums(a), sums(b)], Array(2).fill([43, 9600, 90, 33]));
  }
  {
    const a = page(), b = page(), f = family();
    await f.asks(b);
    for (const [x, ...puzzles] of [[a, 1, 2, 3], [b, 4, 5]]) for (const n of puzzles) { solve(x, begin(x, n), 60); practise(x, 'xWing', false); ask(x, 'swordfish'); }
    await f.sync(a, b, a);
    check('two that begin as the same person, where the one gets no answer at first: all that is done meanwhile is added up', [a, b].map((x) => [sums(x)[0], x.store.training.xWing.done, x.store.asked.swordfish]), Array(2).fill([5, 5, 5]));
  }
  {
    const a = page(), b = page();
    for (let n = 1; n <= 5; n++) solve(a, begin(a, n), 100 * n);
    const f = await known(a, b);
    solve(a, begin(a, 6), 600);
    // the file of the one read in on the other: it has no mark
    b.store = R.sound(R.readFile(R.packFile(a.store), R.DEFAULTS).store);
    solve(b, begin(b, 7), 700);
    await f.sync(b, a, b);
    check('a file from one device read in on the other: nothing is counted twice', [a, b].map((x) => [sums(x), x.store.history.length]), Array(2).fill([[7, 2800, 100, 7], 7]));
    b.store = R.sound(null);
    await f.sync(b, a);
    check('a browser that has forgotten everything takes nothing away, and gets all of it back', [a, b].map((x) => [sums(x), x.store.history.length, bitsOf(x).length]), Array(2).fill([[7, 2800, 100, 7], 7, 7]));
  }

  section('the days');
  {
    const a = page(), b = page(), days = (x) => [sorted(x.store.daily), sorted(x.store.dailyLate)];
    const day = R.dayKey(clock), one = { kind: 'daily', date: day, tier: 'easy' };
    solve(a, begin(a, 31, '1', Object.assign({}, one)), 300);
    const f = await known(a, b);
    solve(a, begin(a, 32, '1', Object.assign({}, one, { level: 4, tier: 'hard' })), 500);
    solve(b, begin(b, 32, '1', Object.assign({}, one, { level: 4, tier: 'hard' })), 400);
    solve(b, begin(b, 33, '1', Object.assign({}, one, { level: 5, tier: 'expert' })), 900);
    solve(b, begin(b, 34, '1', Object.assign({}, one, { date: '2026-11-29' })), 800);
    await f.sync(a, b, a);
    check('what is solved of a day on two devices is that day\'s, the one that both have solved in the shorter time', [days(a), days(b)], Array(2).fill([{ [day]: { easy: 300, hard: 400, expert: 900 } }, { '2026-11-29': { easy: 800 } }]));
  }

  section('the statistics emptied');
  const some = (x, from, to) => { for (let n = from; n <= to; n++) solve(x, begin(x, n, '1', { kind: 'daily', date: R.addDays('2026-12-01', n), tier: 'easy' }), 100 + n); };
  {
    const a = page(), b = page();
    some(a, 1, 6);
    const id = begin(a, 50, '12'), f = await known(a, b), { mark } = a.store;
    look(b, id);
    reset(a);
    check('to empty them keeps the mark, or nobody else would hear of it', a.store.mark, mark);
    await f.sync(a, b, a);
    check('emptied on one device they are so on the other', [a, b].map((x) => [sums(x), bitsOf(x), x.store.times, x.store.daily, x.store.dailyLate, x.store.history]), Array(2).fill([null, [], {}, {}, {}, []]));
    check('...but for the game in progress', [going(a), going(b)], [[id], [id]]);
  }
  for (const first of ['the one that empties them', 'the one that goes on']) {
    const a = page(), b = page();
    some(a, 1, 6);
    const f = await known(a, b);
    reset(a); some(b, 7, 8);
    await (first === 'the one that goes on' ? f.sync(b, a, b) : f.sync(a, b, a));
    check(`emptied while the other goes on: what is solved after they last met is there, and nothing else (${first} is heard first)`, [a, b].map((x) => [sums(x), bitsOf(x), Object.keys(x.store.times), x.store.history.map((e) => e.n)]),
      Array(2).fill([[2, 215, 107, 2], [7, 8], ['2:7', '2:8'], [7, 8]]));
  }
  {
    const a = page(), b = page();
    some(a, 1, 6);
    const f = await known(a, b);
    reset(a); some(a, 11, 13); reset(b); some(b, 12, 14);
    await f.sync(a, b, a);
    check('emptied on both: what each has solved since is there', [a, b].map((x) => [sums(x), bitsOf(x), x.store.history.length]), Array(2).fill([[6, 675, 111, 6], [11, 12, 13, 14], 6]));
  }
  {
    const a = page(), b = page();
    some(a, 1, 3);
    const f = await known(a, b);
    // emptied, and more solved since than there were
    reset(a); some(a, 11, 16); some(b, 21, 21);
    await f.sync(b, a, b);
    check('...also when there are more after it than there were before', [a, b].map((x) => [sums(x), bitsOf(x), Object.keys(x.store.dailyLate).length + Object.keys(x.store.daily).length]), Array(2).fill([[7, 802, 111, 7], [11, 12, 13, 14, 15, 16, 21], 7]));
  }
  {
    // Counted before there was a history: only the sums tell that they have been emptied.
    const a = page({ stats: { 2: { solved: 40, time: 9e6, best: 1e5, clean: 30 } }, solved: { 2: '/w==' } }), b = page(), f = await known(a, b);
    reset(a); some(b, 21, 21);
    await f.sync(a, b, a);
    check('...and when the list tells of nothing that there was', [a, b].map((x) => [sums(x), bitsOf(x)]), Array(2).fill([[1, 121, 121, 1], [21]]));
  }
  {
    // By mistake, and the family has what there was on another day.
    const a = page(), b = page(), id = begin(a, 60, '12');
    some(a, 1, 6);
    const f = await known(a, b);
    f.server.then = plain(f.server.box);
    reset(a); putAway(a, id);
    await f.sync(a, b);
    some(b, 7, 8);
    await f.sync(b, a);
    check('what was there comes back, with what has been done since', [await f.back(a), sums(a), bitsOf(a), a.store.history.map((e) => e.n), going(a)], [true, [8, 836, 101, 8], [1, 2, 3, 4, 5, 6, 7, 8], [1, 2, 3, 4, 5, 6, 7, 8], [id]]);
    some(b, 9, 9);
    await f.sync(a, b, a);
    check('...on all devices, and nothing twice', [a, b].map((x) => [sums(x), bitsOf(x).length, x.store.history.length]), Array(2).fill([[9, 945, 101, 9], 9, 9]));
    check('...and that is all there was', await f.back(a), false);
  }

  {
    // What has been done since that day stays as it is, also when that day's clock was ahead.
    const a = page(), b = page(), id = begin(a, 14, '555'), other = begin(a, 15, '123');
    a.store.games[id].at += 3 * 86400000;
    ask(a, 'xWing'); ask(a, 'xWing'); ask(a, 'xWing');
    Object.assign(a.store.settings, { shade: true, mistakes: 'show' });
    const f = await known(a, b);
    f.server.then = plain(f.server.box);
    const o = game(a, id), i = [...o.values].findLastIndex((d, k) => d !== o.givens[k]);
    keep(a, Object.assign(o, { values: `${o.values.slice(0, i)}7${o.values.slice(i + 1)}` }));
    again(a, other); write(a, other, '9');
    practise(a, 'xWing'); practise(a, 'xWing');
    Object.assign(a.store.settings, { shade: false, mistakes: 'never' });
    await f.sync(a, b);
    const now = game(a, id).values;
    check('a day before a game was gone on with, and another one begun again: the one of these that is gone comes back', [await f.back(a), going(a).filter((k) => R.sameName(k, id)), game(a, id).values === now, going(a).filter((k) => R.sameName(k, other)).map((k) => filled(a, k)).sort()], [true, [id], true, [1, 3]]);
    check('...and nothing that has been chosen or practised since is undone', [a.store.settings.shade, a.store.settings.mistakes, a.store.asked], [false, 'never', { xWing: 1 }]);
    await f.sync(a, b);
    check('...on both, and there is nothing more to bring back', [JSON.stringify(sorted(F.out(a.store).done.games)) === JSON.stringify(sorted(F.out(b.store).done.games)), going(b).length, await f.back(a), await f.back(b)], [true, 3, false, false]);
  }

  {
    // What comes and goes by itself: a setting that is as it was from the start again, and hints that practice has made up for.
    const a = page(), b = page();
    a.store.settings.shade = true; ask(a, 'xWing');
    const f = await known(a, b);
    a.store.settings.shade = false; practise(a, 'xWing');
    await f.sync(a, b);
    const quiet = f.server.less, id = begin(a, 14, '555');
    await f.sync(a, b);
    f.server.then = plain(f.server.box);
    putAway(b, id);
    await f.sync(b, a);
    check('a setting as it was from the start and a hint made up for are no loss, but a game that is put away is, and comes back', [quiet, f.server.less > 0, await f.back(a), going(a)], [0, true, true, [id]]);
  }
  {
    // The server is told how much somebody has taken away, and keeps the box from before that. What leaves by itself is not told.
    const a = page(), b = page(), f = await known(a, b);
    const told = async (...what) => { f.server.went = 0; for (const how of what) { how(); await f.sync(a, b, a); } return f.server.went; };
    const mark = (here, id, notes) => keep(here, Object.assign(game(here, id), { notes: Array(81).fill('0').map((n, i) => (i === 80 ? notes : n)).join(','), colours: notes === '0' ? '0'.repeat(81) : `${'0'.repeat(80)}3` }));
    let id, twin;
    check('what leaves by itself is no loss: notes and colours that are taken off a board', await told(() => { id = begin(a, 14, '55'); }, () => mark(a, id, '3'), () => mark(a, id, '0')), 0);
    check('...a board that is solved, also one that was solved on both', await told(() => solve(a, id, 100), () => begin(a, 15), () => { solve(a, 'lib:2:15', 90); solve(b, 'lib:2:15', 95); }), 0);
    check('...and one that gets another name, since the same puzzle is played on the other one too', [await told(() => { id = begin(a, 16, '12'); }, () => { write(a, id, '3'); write(b, id, '45'); }), twin = going(a).find((k) => k !== id), going(b).length], [0, twin, 2]);
    const size = await told(() => putAway(a, twin));
    check('a board that is put away is one, though another one of the same puzzle is there still', [size > 5, going(b)], [true, [id]]);
    check('...as is one that is begun again, whether anything has been done on it since or not', [await told(() => again(a, id)) > 5, await told(() => write(a, id, '7'), () => { again(b, id); write(b, id, '8'); }) > 5], [true, true]);
    check('...and statistics that are begun anew', await told(() => reset(a)) > 5, true);
    const many = await told(...Array.from({ length: 45 }, (_, n) => () => begin(n % 2 ? a : b, 100 + n)));
    check('of more boards than there is room for the oldest leaves by itself; one of the others does not', [many, going(a).length, await told(() => putAway(a, going(a)[3])) > 5], [0, 30, true]);
  }
  {
    const entry = (n) => ({ at: clock - 9e8 + n * 1000, kind: 'lib', level: 2, n, secs: 100, mistakes: 0, hints: 0, started: clock - 9e8 + n * 1000 - 500 });
    const a = page({ history: Array.from({ length: R.HISTORY_MAX }, (_, n) => entry(n + 1)), times: Object.fromEntries(Array.from({ length: R.TIMES_MAX }, (_, n) => [`2:${n + 1}`, 100])) }), b = page(), f = await known(a, b);
    solve(a, begin(a, 14, '5', { level: 3 }), 100);
    await f.sync(a, b);
    const quiet = [f.server.went, a.store.history.length, a.store.history[0].n, '2:1' in a.store.times];
    a.store.history.splice(500, 1);
    await f.sync(a, b);
    check('...and so it is with the list of what has been solved, and the times', [quiet, f.server.less > 0], [[0, R.HISTORY_MAX, 2, false], true]);
  }

  section('how much there is room for');
  {
    const a = page(), b = page();
    for (let n = 1; n <= 30; n++) begin(a, n);
    for (let n = 101; n <= 125; n++) begin(b, n);
    const f = await known(a, b), want = going(a);
    check('there are thirty games, the same ones on both, those played last', [going(a).length, JSON.stringify(going(a)) === JSON.stringify(going(b)), want.includes('lib:2:125'), want.includes('lib:2:26'), want.includes('lib:2:25')], [30, true, true, true, false]);
    check('...they do not come and go', await even(f, a, b), true);
    begin(a, 200);
    await f.sync(a, b);
    check('one more: the one that was played longest ago goes, on both', [a, b].map((x) => [going(x).length, going(x)[0], going(x).includes('lib:2:26')]), Array(2).fill([30, 'lib:2:200', false]));
    solve(a, 'lib:2:200', 100); solve(a, 'lib:2:27', 100);
    await f.sync(a, b, a);
    check('two solved: there is room again for two that had none', [a, b].map((x) => [going(x).length, going(x).includes('lib:2:25'), going(x).includes('lib:2:24'), going(x).includes('lib:2:23')]), Array(2).fill([30, true, true, false]));
    check('...and that is that', await even(f, a, b), true);
    const was = JSON.stringify(a.store);
    f.server.then = { gen: 'x', seen: {}, data: F.out((() => { const c = page(); for (let n = 301; n <= 330; n++) begin(c, n); return c.store; })()) };
    check('a day with other games does not come back in the place of those that are here', [await f.back(a), JSON.stringify(a.store) === was], ['full', true]);
    f.server.then.data.done.games = Object.fromEntries(Object.entries(f.server.then.data.done.games).slice(0, 3));
    for (const id of going(a).slice(0, 2)) putAway(a, id);
    check('...nor do three when there is room for two', [await f.back(a), going(a).length], ['full', 28]);
    putAway(a, going(a)[0]);
    check('...but when there is room for them', [await f.back(a), going(a).length, going(a).filter((id) => /:30\d$/.test(id)).length], [true, 30, 3]);
    await f.sync(a, b, a);
    check('...on both, and nobody has more than there is room for', [going(b).length, JSON.stringify(going(a)) === JSON.stringify(going(b)), await even(f, a, b)], [30, true, true]);
  }
  {
    const a = page(), b = page();
    for (let n = 1; n <= 390; n++) solve(a, begin(a, n), 100 + n);
    const f = await known(a, b);
    for (let n = 391; n <= 420; n++) { solve(a, begin(a, n), n); solve(b, begin(b, 100 + n), n); }
    solve(a, begin(a, 100), 77);
    await f.sync(a, b, a);
    const last = (x) => Object.keys(x.store.times).map((k) => +k.slice(2));
    check('there are four hundred times, the same on both, of the puzzles solved last', [last(a).length, JSON.stringify(last(a)) === JSON.stringify(last(b)), last(a).includes(50), last(a).includes(51), last(a).includes(520), a.store.times['2:100'], last(a)[399]], [400, true, false, true, true, 77, 100]);
    check('...and which they are does not go to and fro', [await even(f, a, b), Object.keys(f.server.box.data.done.times).length, sums(a)[0], bitsOf(b).length], [true, 400, 451, 450]);
    for (let k = 0; k < 600; k++) { solve(a, begin(a, 1 + k % 7), 50); solve(b, begin(b, 11 + k % 7), 60); }
    await f.sync(a, b, a);
    check('a thousand games are listed, the last ones, the same on both', [a, b].map((x) => [x.store.history.length, x.store.history[0].at === a.store.history[0].at, x.store.history.every((e, i, all) => !i || all[i - 1].at < e.at), sums(x)[0]]), Array(2).fill([1000, true, true, 1651]));
    check('...nor do they go to and fro', [await even(f, a, b), Object.keys(f.server.box.data.done.history).length], [true, 1000]);
    solve(b, begin(b, 21), 60);
    await f.sync(b, a);
    check('...and one more is one more', [a, b].map((x) => [x.store.history.length, sums(x)[0]]), Array(2).fill([1000, 1652]));
    const present = clock;
    clock -= 30 * 86400000;
    solve(b, begin(b, 21), 60);
    clock = present;
    solve(a, begin(a, 21), 60);
    await f.sync(b, a, b);
    check('...also one that is too old for the list, by a clock that is wrong', [a, b].map((x) => [x.store.history.length, sums(x)[0]]), Array(2).fill([1000, 1654]));
    f.server.then = plain(f.server.box);
    const old = R.packFile(b.store);
    for (let n = 22; n <= 26; n++) solve(a, begin(a, n), 60);
    await f.sync(a, b);
    check('...an earlier day has nothing that is gone, though the list has gone on', [await f.back(a), sums(a)[0]], [false, 1659]);
    b.store = R.sound(R.readFile(old, R.DEFAULTS).store);
    await f.sync(b, a, b);
    check('...nor is anything counted twice when a file from that day is read in', [sums(a)[0], sums(b)[0]], [1659, 1659]);
    check(`what is sent of the most there can be is not too much (${Math.round(JSON.stringify(f.server.box.data).length / 1024)} KB)`, JSON.stringify(f.server.box.data).length < 400000, true);
  }

  {
    // Things of one moment, and a box in which they lie in another order.
    const a = page(), b = page(), moment = now(), at = ([, x]) => Object.assign({}, x, { at: moment });
    for (let n = 1; n <= 20; n++) { begin(a, n); begin(b, 20 + n); solve(b, begin(b, 50 + n), 100); }
    const [one, two] = [a, b].map((x) => F.out(x.store).done), all = [one, two].flatMap((d) => Object.entries(d.games)).map((g) => [g[0], at(g)]), lines = Object.entries(two.history).map((e) => [`${moment} ${R.puzzleOf(e[1])}`, at(e)]);
    const [as, turned] = [(x) => x, (x) => [...x].reverse()].map((turn) => F.into({ done: { games: Object.fromEntries(turn(all)), history: Object.fromEntries(turn(lines)) } }, R.sound(null)));
    check('of things of one moment the same ones are here as on any other device', [Object.keys(as.games).length, JSON.stringify(Object.keys(as.games).sort()) === JSON.stringify(Object.keys(turned.games).sort()), as.history.length, JSON.stringify(as.history) === JSON.stringify(turned.history)], [30, true, 20, true]);
  }

  section('a clock that is wrong');
  {
    const a = page(), b = page(), right = clock;
    solve(a, begin(a, 1), 100);
    clock = Date.now() + 400 * 86400000;
    const far = begin(a, 2, '12');
    solve(a, begin(a, 3, '1', { level: 4, kind: 'daily', date: R.dayKey(clock), tier: 'hard' }), 300);
    clock = right;
    const f = await known(a, b);
    solve(b, begin(b, 4), 200);
    const last = begin(b, 5, '1');
    await f.sync(b, a);
    check('a game from a day that has not come is not the one played last for ever', [going(a), going(b)], Array(2).fill([last, far]));
    check('...nor does one solved then stand last in the list, or a day of it end the days in a row', [a, b].map((x) => [x.store.history.map((e) => e.n), R.streak(Object.assign({ [R.dayKey()]: { easy: 1 } }, x.store.daily), R.dayKey()).current]), Array(2).fill([[3, 1, 4], 1]));
    write(b, far, '3');
    await f.sync(b, a);
    check('...and it can be gone on with', [filled(a, far), going(a)[0]], [3, far]);
  }

  section('somebody else plays here');
  {
    const a = page({ settings: { side: 'left', lang: 'sv' } }), f = await known(a), id = begin(a, 14, '12');
    a.store.settings.shade = true; a.store.draft = clues(2, 9); a.store.current = id;
    solve(a, begin(a, 1), 100); ask(a, 'xWing'); open(a, 77);
    await f.sync(a);
    const box = f.server.box;
    f.server.ver = 0; f.server.box = null;                            // Bo has no box yet
    await f.turnTo(a, 'bo');
    const { settings, mark, draft, savedAt, ...left } = plain(a.store), { settings: s2, draft: d2, savedAt: at2, ...none } = R.sound(null);
    check('they begin from the beginning', [left, F.untouched(a.store), mark.split('.')[0]], [none, true, 'bo']);
    check('...with the settings of the screen, and not those of the player', [settings.side, settings.lang, settings.shade], ['left', 'sv', false]);
    f.server.ver = 9; f.server.box = box; a.kept.clear();
    await f.turnTo(a, 'kim');
    check('...and Kim goes on where Kim was', [filled(a, id), sums(a), a.store.asked, a.store.settings.shade, a.store.mark.split('.')[0]], [2, [1, 100, 100, 1], { xWing: 1 }, true, 'kim']);
  }

  section('three devices that do things in any order');
  // Each game solved is in the list and in the sums, once, is among the
  // solved puzzles, has a time and its day; and none is still in progress.
  const counted = (box) => {
    const { history, stats, games, solved, times } = box.done, told = {}, list = Object.values(history), attempts = list.map((e) => R.attemptOf(e));
    for (const e of list) { const s = told[e.level] || (told[e.level] = [0, 0, 0]); s[0]++; s[1] += e.secs * 1000; if (!e.hints) s[2]++; }
    return JSON.stringify(sorted(told)) === JSON.stringify(sorted(Object.fromEntries(Object.entries(stats).map(([lv, s]) => [lv, [s.solved || 0, s.time || 0, s.clean || 0]]))))
      && new Set(attempts).size === attempts.length && !Object.values(games).some((g) => attempts.includes(R.attemptOf(g)))
      && list.every((e) => R.unpackSolved(solved[e.level])[(e.n - 1) >> 3] & (1 << ((e.n - 1) & 7)) && times[R.puzzleOf(e)]
        && (e.kind !== 'daily' || (box.done[e.late ? 'dailyLate' : 'daily'][e.date] || {})[e.tier]));
  };
  const any = (list, rnd) => list[Math.floor(rnd() * list.length)];
  const chance = (seed) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const one = (x, rnd) => any(going(x), rnd);
  const DAY = R.dayKey(clock);
  const adds = [
    (x, rnd) => { const n = 1 + Math.floor(rnd() * 8), level = 2 + Math.floor(rnd() * 2), id = `lib:${level}:${n}`; if (!x.store.games[id]) begin(x, n, '5', { level, hints: rnd() < 0.5 ? 1 : 0 }); },
    (x, rnd) => { const id = one(x, rnd); if (id) write(x, id, 1 + Math.floor(rnd() * 9)); },
    (x, rnd) => { const id = one(x, rnd); if (id) look(x, id, Math.floor(rnd() * 600)); },
    (x, rnd) => { const id = one(x, rnd); if (id) solve(x, id, 30 + Math.floor(rnd() * 600)); },
    (x, rnd) => { const n = 20 + Math.floor(rnd() * 4), level = 4, id = `lib:4:${n}`; if (!x.store.games[id]) solve(x, begin(x, n, '1', { level, kind: 'daily', date: rnd() < 0.5 ? DAY : '2026-11-29', tier: 'hard' }), 100); },
    (x, rnd) => ask(x, any(['xWing', 'nakedPair'], rnd)),
    (x, rnd) => { const id = any(['xWing', 'nakedPair'], rnd); practise(x, id, false); },
    (x, rnd) => open(x, 40 + Math.floor(rnd() * 5)),
    (x, rnd) => { x.store.settings[any(['shade', 'peers', 'same'], rnd)] = rnd() < 0.5; },
  ];
  const acts = [
    (x, rnd) => { if (rnd() < 0.3) reset(x); },
    (x, rnd) => { const id = one(x, rnd); if (id) putAway(x, id); },
    (x, rnd) => { const id = one(x, rnd); if (id) again(x, id); },
    (x, rnd) => practise(x, any(['xWing', 'nakedPair'], rnd)),
    (x, rnd) => { const id = one(x, rnd); if (id) { const o = game(x, id), i = o.values.split('').findIndex((c, k) => c !== o.givens[k]); if (i >= 0) keep(x, Object.assign(o, { values: o.values.slice(0, i) + '.' + o.values.slice(i + 1) })); } },
  ];
  // How far a puzzle has come; one that is solved is filled in.
  const digits = ({ games, history }) => [...Object.values(games).map((g) => [R.puzzleOf(g), g.values.replace(/\./g, '').length - g.givens.replace(/\./g, '').length]), ...Object.values(history).map((e) => [R.puzzleOf(e), 60])]
    .flatMap(([puzzle, n]) => Array.from({ length: n }, (_, k) => `${k + 1} digits in ${puzzle}`));
  await tryPart({
    page, adds, acts, check, rounds: ROUNDS, seed: SEED,
    things: ({ settings, asked, training, done: d }) => [
      ...digits(d),
      ...Object.entries(d.history).map(([k, e]) => `solved ${R.attemptOf(e) || k}`), ...Object.entries(d.solved).map(([lv, s]) => R.unpackSolved(s).map((b, i) => (b ? i : 0)).join('') && `level ${lv}`),
      ...Object.values(d.games).map((g) => `puzzle ${R.puzzleOf(g)}`), ...Object.values(d.history).map((e) => `puzzle ${R.puzzleOf(e)}`),
      ...Object.keys(asked), ...Object.keys(training), ...Object.keys(d.daily), ...Object.keys(d.dailyLate), ...Object.keys(d.times),
      ...(counted({ done: d }) ? ['each game that is solved is counted once'] : []),
    ],
  });
  {
    // Nothing that is only played is told as taken away.
    let wrong = 0, puts = 0;
    const rnd = chance(SEED * 7919 + 11);
    for (let k = 0; k < ROUNDS; k++) {
      const pages = [page(), page(), page()], f = family();
      for (let i = 0; i < 90; i++) { const x = any(pages, rnd); if (rnd() < 0.6) any(adds, rnd)(x, rnd); else await f.sync(x); }
      await f.sync(...pages, ...pages);
      wrong += f.server.went; puts += f.server.ver;
    }
    check(`${ROUNDS} times ninety things on three devices, all of them played: nothing is told as taken away`, [wrong, puts > ROUNDS * 5], [0, true]);
  }
  {
    // Whatever is done, the sums say what the list does.
    let wrong = 0, uneven = 0, back = 0;
    const rnd = chance(SEED * 7919 + 13);
    for (let k = 0; k < ROUNDS; k++) {
      const pages = [page(), page(), page()], f = family();
      for (let i = 0; i < 60; i++) {
        const x = any(pages, rnd);
        if (rnd() < 0.7) any([...adds, ...acts], rnd)(x, rnd); else await f.sync(x);
        if (!counted(F.out(x.store))) wrong++;
      }
      await f.sync(...pages, ...pages, ...pages);
      if (!(await even(f, ...pages))) uneven++;
      if (new Set(pages.map((x) => JSON.stringify(sorted(F.out(x.store).done.stats)))).size > 1) back++;
    }
    check(`${ROUNDS} times sixty things on three devices: each game that is solved is counted once at every moment`, wrong, 0);
    check('...and all three end with the same', [uneven, back], [0, 0]);
  }
  {
    // One puzzle over and over, where games had been solved before there was a list of them.
    let wrong = 0, twice = 0;
    const rnd = chance(SEED * 7919 + 17);
    for (let k = 0; k < ROUNDS * 5; k++) {
      const pages = [page({ stats: { 2: { solved: 40, time: 9e6, best: 1e5, clean: 30 } } }), page(), page()], f = family(), id = begin(pages[0], 14, '12'), done = new Set();
      await f.sync(...pages, ...pages);
      for (let i = 0; i < 16; i++) {
        const x = any(pages, rnd), what = rnd(), o = any(Object.values(x.store.games), rnd);
        if (what < 0.5) await f.sync(x);
        else if (what < 0.8 && o) {
          if (done.has(o.started)) twice++;
          done.add(o.started);
          solve(x, o.id, 100 + Math.floor(rnd() * 900));
        } else if (x.store.games[id]) { again(x, id); write(x, id, '3'); } else begin(x, 14, '3');
        const { stats, history } = x.store;
        if (JSON.stringify([stats[2].solved, stats[2].time]) !== JSON.stringify([40 + history.length, 9e6 + history.reduce((n, e) => n + e.secs * 1000, 0)])) wrong++;
      }
      await f.sync(...pages, ...pages);
      if (pages.some((x) => x.store.stats[2].solved !== 40 + done.size)) wrong++;
    }
    check(`${ROUNDS * 5} times one puzzle over and over, solved on two devices now and then: each attempt is counted once, beside what was counted before there was a list`, [wrong, twice > ROUNDS], [0, true]);
  }

  console.log(`\n${checks - failures}/${checks} checks passed`);
  process.exitCode = failures ? 1 : 0;
})();
