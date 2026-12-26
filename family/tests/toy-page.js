/* The page of the test games (toy-game.js): what it keeps in the browser, and
   how it gives that to the family link, as README.md asks of a game. toy.html
   is the page; test-page.mjs runs it in a browser that is none.

   ?one     the game for one; else the one for many
   ?en      in English
   ?few     it has room for one list only
   ?deaf    a game that does not do as it should: it does not look at what
            another tab has kept, and writes its old copy over it */

'use strict';

const one = location.search.includes('one'), deaf = location.search.includes('deaf'), kind = one ? TOY.one : TOY.many;
const KEY = one ? 'toy.one' : 'toy.many', SHELF = 'toy.models'; // the models lie by themselves

/* What the browser has kept is what holds, whoever wrote it and when. What it had no room for is only here, and stays. */
let store = null, shelf = null, busy = false, jag = false, taken = 0; // busy: somebody is in the middle of something; jag: somebody has done something without a name
const seen = [null, null];
const made = (text, fresh) => { try { return Object.assign(fresh(), JSON.parse(text)); } catch (e) { return fresh(); } };
function reread() {
  const [a, b] = [KEY, SHELF].map(key => localStorage.getItem(key));
  if (!store || (!deaf && a !== seen[0])) store = made(a, kind.fresh);
  if (!shelf || (!deaf && b !== seen[1])) shelf = made(b, TOY.one.models.fresh);
  seen[0] = a; seen[1] = b;
}
function draw() { const at = document.getElementById('shown'); if (at) at.textContent = JSON.stringify(one ? [store, shelf] : store, null, 1); }
function save() {
  for (const [i, key, it] of one ? [[0, KEY, store], [1, SHELF, shelf]] : [[0, KEY, store]]) {
    const text = JSON.stringify(it);
    try { localStorage.setItem(key, text); seen[i] = text; } catch (e) { /* no room */ }
  }
  draw();
  KVOT_FAMILY.changed(one ? 'toy1' : 'toy');
}
/** Somebody does something. */
function doing(f) { reread(); f(store, shelf); save(); }

reread();
draw();
addEventListener('storage', e => { if (e.key === KEY || e.key === SHELF) { reread(); draw(); } });

const the = () => { reread(); return store; }, ours = () => { reread(); return shelf; }, isBusy = () => busy;
KVOT_FAMILY.game({
  id: one ? 'toy1' : 'toy', title: 'Toy', lang: () => (location.search.includes('en') ? 'en' : 'sv'), single: one,
  untouched: () => one && kind.untouched(the(), ours()),
  parts: [{
    rules: kind.rules, out: kind.out, into: one ? kind.into : kind.into(location.search.includes('few') ? 1 : 99), meet: kind.meet, busy: isBusy, nameless: () => jag,
    store: the, mark: () => the().mark || '',
    fresh: () => (one ? kind.clean(store) : kind.fresh()),
    stamp: mark => { store.mark = mark; save(); },
    take: (next, mark) => { store = next; store.mark = mark; taken++; save(); },
  }, ...(one ? [{
    ...kind.models, box: 'models', busy: isBusy,
    store: ours, mark: () => ours().mark || '',
    stamp: mark => { shelf.mark = mark; save(); },
    take: (next, mark) => { shelf = next; shelf.mark = mark; taken++; save(); },
  }, {
    ...kind.songs, box: 'songs', common: true, busy: isBusy,
    store: the, mark: () => the().songMark || '', fresh: () => ({ ...store, songs: {}, songMark: '' }),
    stamp: mark => { store.songMark = mark; save(); },
    take: (next, mark) => { store = next; store.songMark = mark; taken++; save(); },
  }] : [])],
});
