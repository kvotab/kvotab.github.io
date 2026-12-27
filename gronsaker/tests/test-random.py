#!/usr/bin/env python3
"""gronsaker.html under a visitor who does things at random.

test-ui.py does what somebody has thought of. This visitor presses, writes,
shuts boxes and goes from tab to tab as the dice fall, on the page or in
whatever box is open, now and then twice in a moment, and often before the page
is done with the last thing: the orders that nobody thinks of. Meanwhile the
strip goes, a new day begins, somebody writes something down in another window,
and the browser prints.

After every step the page has to be without a script error and without its box
for one; nothing that it says or calls a button may hold a "NaN", an
"undefined" or an "[object"; it is no wider than the window, and it comes to
rest. What the browser keeps is what the page has, and while the example is
looked at it is left alone. An Ångra that is pressed at once puts everything
back as it was. Now and then the page is loaded again and has to come back the
same; and at the end every box can be shut, and a vegetable be noted.

    python3 gronsaker/tests/test-random.py              four visitors, some forty seconds each
    python3 gronsaker/tests/test-random.py 41 42 43     these ones: the numbers are the seeds
    GR_SECONDS=120 python3 gronsaker/tests/test-random.py 7

The seed says who comes: one in four has two windows open at the same time, and
one in four has only the keys, and has to know all the while where they are.
What goes wrong is printed with the steps before it: a seed alone does the same
again only as far as the computer takes the same time over it.

Server and browser are those of test-ui.py (README.md), Safari's engine too.
"""
import asyncio
import json
import os
import random
import re
import sys
import time
from datetime import date, timedelta

sys.path[:0] = [os.path.dirname(os.path.abspath(__file__))]
import driver  # noqa: E402
from driver import family  # noqa: E402

SECONDS = float(os.environ.get('GR_SECONDS', '40'))
LEGS = 3                    # so many times the page is loaded again on the way
QUICK = 12                  # its clock goes so many times as fast

# What no page says, whoever has written what in it. (The visitor writes none of these words.)
ODD = r'\bNaN\b|\bundefined\b|\bnull\b|\[object |\bInfinity\b|\bfalse\b|\btrue\b|\$\{'

VISITOR = r"""
(() => {
  if (window.__visitor) return;
  let undone = 0, lines = 0, strips = 0;       // how often Ångra was pressed in the strip and in the line; and how many strips there have been
  const given = GR_BARS.given;
  GR_BARS.given = o => { if (o.undo) strips++; given(o); };
  const S = GR_STORE, ANIMALS = GR_PICS.ANIMALS.map(a => a.id), wall = () => performance.now() / __fast, wrong = [], last = [], met = {};
  addEventListener('error', e => { if (e.message) wrong.push(`error: ${e.message} ${((e.error && e.error.stack) || '').slice(0, 300)}`); });
  addEventListener('unhandledrejection', e => wrong.push(`rejected: ${String((e.reason && e.reason.stack) || e.reason).slice(0, 300)}`));
  // A box for files is the browser's own, and nothing in the page can shut it.
  const plain = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () { if (this.type !== 'file') plain.call(this); };

  let a = 0;                           // mulberry32
  const chance = () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const one = list => list[Math.floor(chance() * list.length)], frame = () => new Promise(r => requestAnimationFrame(r));

  const WORDS = ['gurka', 'tomat', 'vi åt morot, gurka och två äpplen till middag', 'Elsa åt broccoli men inte majs', 'alla utom Bo åt kål', 'kål', 'gröt', 'pappas gröt', 'zzzz', '<b>x</b>', 'å', 'igår åt vi majs', 'Tomatsoppa', 'x'.repeat(24), '🥕', '  ', '', 'nötter', 'Fredagswok', 'jag åt en banan & ett päron', "it's", 'gurka gurka gurka'];
  const NAMES = ['Mamma', 'Pappa', 'Elsa', 'Elsa', 'Bo', 'Å', 'Anna-Karin Lång-Berg', '<i>Eva</i>', '🥕', ' Dan ', '', 'Gurka', 'alla', 'x'.repeat(20)];

  // ── What is there ──────────────────────────────────────────────────────

  const boxes = () => [...document.querySelectorAll('dialog[open]')];
  /** The box on top. (Not the last one in the page: the settings stand after the one that opens over them.) */
  const over = () => { const e = boxes().length ? document.elementFromPoint(innerWidth / 2, innerHeight / 2) : null; return e ? e.closest('dialog[open]') : null; };
  const shown = e => e.getClientRects().length > 0 && !e.disabled && e.checkVisibility({ visibilityProperty: true });
  const name = e => (e.getAttribute('aria-label') || e.textContent || [...e.querySelectorAll('img')].map(i => i.alt).join(' ')).replace(/\s+/g, ' ').replace(/\u00AD/g, '').trim();
  const called = e => `${(e.id || e.classList[0] || e.tagName).replace('gr-', '')} "${name(e).slice(0, 34)}"`;
  // (What is the site's own, or the browser's, or leads away from the page.)
  const NOT = '.theme-toggle, .kvot-fullwin, .kvot-fullwin *, a[href], input[type=file]';
  const controls = () => {
    const box = over(), from = box ? [box] : [document.getElementById('gr'), document.getElementById('gr-given'), document.getElementById('gr-who'), document.getElementById('gr-toast')];
    return [...new Set(from.flatMap(f => [...(f ? f.querySelectorAll('button, input, summary') : [])]))].filter(e => !e.matches(NOT) && shown(e));
  };
  /** Among two hundred vegetables the other buttons would never be found: first the sort of thing, then which of them. */
  function some(list) {
    const kinds = new Map();
    for (const e of list) { const k = `${e.className.replace(/ ?is-\S+/g, '')} ${(e.parentElement.closest('[id]') || {}).id}`; if (!kinds.has(k)) kinds.set(k, []); kinds.get(k).push(e); }
    return kinds.size ? one(one([...kinds.values()])) : null;
  }

  // ── What is done ───────────────────────────────────────────────────────

  /** A finger: down, up, and a click on whatever it was on both times. */
  function tap(x, y, detail = 1) {
    const at = document.elementFromPoint(x, y);
    if (!at) return null;
    const o = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, button: 0, detail }, p = { ...o, pointerId: 1, isPrimary: true, pointerType: matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse' };
    at.dispatchEvent(new PointerEvent('pointerdown', { ...p, buttons: 1 })); at.dispatchEvent(new MouseEvent('mousedown', { ...o, buttons: 1 }));
    const on = at.closest('button, input, summary, a[href], [tabindex]');
    if (on) on.focus({ preventScroll: true }); else if (document.activeElement) document.activeElement.blur();
    at.dispatchEvent(new PointerEvent('pointerup', p)); at.dispatchEvent(new MouseEvent('mouseup', o));
    if (at.isConnected && document.elementFromPoint(x, y) === at) at.dispatchEvent(new PointerEvent('click', p));
    return at;
  }
  function key(e, k) {
    const o = { key: k, bubbles: true, cancelable: true };
    const go = e.dispatchEvent(new KeyboardEvent('keydown', o));
    if (go && k === 'Enter' && e.matches('button, summary')) e.click();
    if (e.isConnected) e.dispatchEvent(new KeyboardEvent('keyup', o));
  }
  function write(e) {
    const text = one(e.matches('#gr-who-0, #gr-who-1, [id^=gr-who], [id^=gr-set-], #gr-new-who') ? NAMES : WORDS);
    e.focus();
    e.value = text.slice(0, e.maxLength > 0 ? e.maxLength : 200);
    e.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' }));
    const how = chance();
    if (how < .35) key(e, 'Enter'); else if (how < .6) { e.dispatchEvent(new Event('change', { bubbles: true })); e.blur(); }
    return `${e.id.replace('gr-', '')} = ${JSON.stringify(text)}${how < .35 ? ' and Enter' : how < .6 ? ' and on' : ''}`;
  }
  /** Esc, as the browser has it. */
  function escape(d) { if (d.dispatchEvent(new Event('cancel', { cancelable: true }))) d.close(); return `Esc from ${d.id.replace('gr-', '')}`; }
  /** The same page in another window, that writes something down; this one hears of it at once, or only with the next thing. */
  let stale = false;
  function elsewhere() {
    const s = S.read(localStorage.getItem(S.KEY), ANIMALS).all;
    if (!s.family.length) return '';
    const m = one(s.family), what = chance(), day = S.plus(S.today(), -Math.floor(chance() * 4)), v = one(GR_VEG.VEG).id;
    if (what < .6) S.put(s, day, m.id, v, !S.has(s, day, m.id, v)); else if (what < .8) m.goal = 1 + Math.floor(chance() * 9); else m.name = one(['Mamma', 'Elsa', 'Nils', 'Farfar']);
    S.save(localStorage, s);
    stale = chance() < .25;
    if (!stale) dispatchEvent(new StorageEvent('storage', { key: S.KEY }));
    return `in another window: ${what < .6 ? `${m.name}, ${v}, ${day}` : m.name}${stale ? ' (not told)' : ''}`;
  }

  async function step() {
    const at = chance(), box = over();
    // (Whether something is to go is asked for, and half of the times it goes.)
    if (box && box.id === 'gr-ask' && at < .5) { const yes = [...box.querySelectorAll('.gr-btn-go')].pop(); if (yes) { yes.click(); return `yes to "${document.getElementById('gr-ask-title').textContent}"`; } }
    if (at < .05) { __late(); return 'a while goes by'; }
    if (at < .075) return elsewhere();
    if (at < .085) { __day(`${S.plus(S.today(), 1)}T0${4 + Math.floor(chance() * 6)}:20:00`); dispatchEvent(new Event('focus')); return `it is ${S.today()}`; }
    if (at < .095) { location.hash = one(['#veckan', '#fropasar', '#lek']); return `the address ${location.hash}`; }
    if (at < .11) { dispatchEvent(new Event('beforeprint')); if (chance() < .7) dispatchEvent(new Event('afterprint')); return 'it prints'; }
    if (at < .12) { dispatchEvent(new Event('resize')); return 'another size'; }
    if (box && at < .2) return escape(box);
    if (box && at < .22) { const e = document.elementFromPoint(3, innerHeight / 2); if (e === box) { tap(3, innerHeight / 2); return 'beside the box'; } }
    if (at < .3 && !box) { const t = one([...document.querySelectorAll('.gr-tabs [role=tab]')].filter(shown)); if (t) { t.click(); return `the tab ${t.dataset.tab}`; } }
    const e = some(controls());
    if (!e) { if (box) return escape(box); return ''; }
    met[`${e.classList[0]} ${(e.closest('[id]') || {}).id}`] = 1;
    if (e.tagName === 'INPUT' && e.type === 'text') return write(e);
    const says = called(e);
    if (chance() < .2) { e.focus({ preventScroll: true }); key(e, 'Enter'); return `Enter on ${says}`; }
    e.scrollIntoView({ block: 'center', inline: 'center' });
    const r = e.getBoundingClientRect(), x = r.left + r.width * (.3 + .4 * chance()), y = r.top + r.height * (.3 + .4 * chance()), on = document.elementFromPoint(x, y);
    // (Something may lie over it, or it lies outside: a finger does not come at it.)
    if (!on || !(e === on || e.contains(on))) return '';
    tap(x, y);
    if (chance() < .08) { if (chance() < .5) await frame(); tap(x, y, 2); return `${says}, twice`; }
    return says;
  }

  // ── What has to be so ──────────────────────────────────────────────────

  const sorted = v => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v), whole = v => JSON.stringify(sorted(v));
  /** Where two of them part. */
  const parting = (x, y) => { let i = 0; while (i < x.length && x[i] === y[i]) i++; return `${x.slice(Math.max(0, i - 50), i + 60)} | ${y.slice(Math.max(0, i - 50), i + 60)}`; };
  const all = () => GR.inspect().all, kept = () => localStorage.getItem(S.KEY);
  /** All that is the family's, the order of a day's sorts and empty days aside. own: with the sorts that they have made themselves. */
  function ours(own = true) {
    const s = all(), days = {};
    for (const [d, by] of Object.entries(s.days)) { const l = Object.entries(by).filter(([, v]) => v.length).map(([m, v]) => [m, [...v].sort()]); if (l.length) days[d] = Object.fromEntries(l); }
    // (How often a sort of their own has been noted is counted for the other phones, and never goes back.)
    return whole([s.family, days, own ? s.own.map(({ n, ...o }) => o) : [], s.dishes, s.taste, s.wish, s.off, s.per || 'day']);
  }
  /** An Ångra that can be pressed. */
  const back = () => [...document.querySelectorAll('.gr-toast-act, .gr-given-undo')].find(e => name(e) === 'Ångra' && shown(e) && (!over() || over().contains(e)));

  const ODD = new RegExp(__ODD__);
  function look() {
    const out = wrong.splice(0).slice(0, 2), oops = document.getElementById('gr-oops');
    if (!oops.hidden) { out.push(`the page says: ${oops.textContent.replace(/\s+/g, ' ').trim().slice(0, 90)}`); oops.hidden = true; }
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) { const { data, parentElement: p } = walk.currentNode; if (ODD.test(data) && !p.closest('script, style, noscript') && p.checkVisibility()) out.push(`it says: ${data.trim().slice(0, 70)}`); }
    for (const e of document.querySelectorAll('[aria-label], [title], img[alt], [placeholder]')) for (const k of ['aria-label', 'title', 'alt', 'placeholder']) if (ODD.test(e.getAttribute(k) || '')) out.push(`${k}: ${e.getAttribute(k).slice(0, 70)}`);
    const mute = controls().find(e => e.tagName !== 'INPUT' && !name(e) && !e.matches('[aria-hidden=true]'));
    if (mute) out.push(`a button without a name: ${mute.outerHTML.slice(0, 120)}`);
    // (The wheel is round, but its corners, that nobody sees, go outside as it turns.)
    for (const e of [document.documentElement, document.getElementById('gr-content'), ...boxes().flatMap(d => [d, ...d.querySelectorAll('.gr-dialog-body')])]) if (e && e.clientWidth && e.scrollWidth > e.clientWidth + 1 && !e.querySelector('dialog[open] .gr-wheel')) out.push(`wider than its place: ${e.id || e.className || e.tagName}, ${e.scrollWidth} of ${e.clientWidth}`);
    for (const d of boxes()) { const r = d.getBoundingClientRect(); if (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1) out.push(`${d.id} is not all in the window`); }
    return out;
  }
  function agrees() {
    if (stale || GR.app.trial) return [];
    const is = whole(all()), has = whole(S.read(kept(), ANIMALS).all);
    return is === has || !all().family.length ? [] : [`what is kept is not what the page has: ${parting(is, has)}`];
  }
  const still = () => GR_DOM.settled() && !GR_BARS.young() && !GR_BARS.due() && !__gliding();
  const pause = window.setTimeout, clock = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
  /** Until the page is done with it: true, or false after so many looks. (That a box has been shut the browser tells a little later.) */
  async function rest() { await frame(); await frame(); for (let i = 0; i < 1500; i++) { if (still()) return true; await frame(); } return false; }

  window.__visitor = {
    look, rest, whole, ours, all,
    async go(seed, ms, alone) {
      a = seed >>> 0;
      const began = wall(), found = [];
      let steps = 0, sure = true;      // sure: what was done before this step has come to its end
      const more = () => { const t = wall() - began; return t < ms || (steps < 25 && t < 5 * ms); };     // (a computer with too much to do gets more time)
      while (more() && found.length < 4) {
        const had = strips, act = document.querySelector('.gr-toast-act'), was = ours(), but = ours(false), trial = GR.app.trial, late = stale, held = kept(), sorts = all().own.length, ended = sure;
        const what = await step();
        if (!what) { await frame(); continue; }
        if (late && stale) stale = false;            // (whatever was done, it has gone on from there, or is told now)
        steps++; last.push(what); if (last.length > 9) last.shift();
        const calm = chance() < .75, done = calm ? await rest() : true;
        sure = calm && done;
        if (!calm) await clock();
        const bad = look();
        if (!done) bad.push('it does not come to rest');
        if (late) dispatchEvent(new Event('focus'));
        if (alone && calm) bad.push(...agrees());
        // (Not as it is opened, not while somebody tries things in it, and not as they leave it.)
        if (alone && (trial || GR.app.trial) && kept() !== held) bad.push('the example is kept');
        // What was done just now is undone: then all is as it was.
        const undo = calm && ended && alone && !late && !stale && !/window|while|it is|twice/.test(what) && trial === GR.app.trial && back(), rare = !!undo && undo.matches('.gr-toast-act');
        // (If it is this step that it is about, and not one before.)
        if (undo && (rare ? undo !== act : strips === had + 1) && ours() !== was && (rare || chance() < .4)) {
          const line = undo.closest('.gr-given, .gr-toast').textContent.trim().slice(0, 60);
          if (rare) lines++; else undone++;
          undo.scrollIntoView({ block: 'nearest' }); undo.click(); await rest();
          last.push(`Ångra (${line})`);
          // (A sort that somebody has just made themselves stays when the note is taken back: they may only have meant another day.)
          const made = all().own.length > sorts;
          if (made ? ours(false) !== but : ours() !== was) bad.push(`Ångra does not put it back: ${parting(made ? but : was, ours(!made))}`);
          bad.push(...look());
        }
        if (bad.length) found.push(`step ${steps}: ${bad.slice(0, 3).join('; ')} || after: ${last.join(' > ')}`);
      }
      return { steps, found, met: Object.keys(met).length, undone, lines };
    },
    /** All that is open is shut, as somebody would. */
    async shut() { for (let i = 0; i < 12 && over(); i++) { escape(over()); await rest(); } __late(); await rest(); return boxes().length; },
  };
})();
"""


def weeks(who, seed, n=24):
    """Some weeks that they have behind them."""
    dice, days, common = random.Random(seed), {}, 'gurka tomat morot majs apple banan broccoli blabar arter vitkal paron hasselnotter solrosfron ruccola lok'.split()
    for i in range(n):
        if dice.random() < .85:
            days[(date(2026, 12, 25) - timedelta(days=i)).isoformat()] = {m: dice.sample(common, dice.randint(1, 5)) for m in who}
    return days


def begins(seed):
    """What the browser has when they come: nothing, one who is alone, or a family of two to eight."""
    names = ['Mamma', 'Elsa', 'Pappa', 'Nils', 'Mormor Ingegerd', 'Bo', 'Maximilian', 'Farfar']
    n = (0, 4, 1, 2, 8, 3)[seed % 6]
    if not n:
        return None
    st = family(*names[:n], days=weeks([f'm{i + 1}' for i in range(n)], seed), saved='2026-12-20', wish=['mango', 'fankal'], off=['kiwi'],
                own=[{'id': 'eokra1', 'name': 'Okra', 'colour': 'gron', 'kind': 'gront'}, {'id': 'emormor', 'name': 'Mormors saft', 'colour': 'rod', 'kind': 'bar'}],
                dishes=[{'id': 'rtaco', 'name': 'Fredagstaco', 'veg': ['tomat', 'majs', 'isbergssallad']}], taste={'m1': {'gurka': 3, 'broccoli': 1}, **({'m2': {'tomat': 2}} if n > 1 else {})})
    st['seen'] = ['valj'] + (['lek', 'sak'] if seed % 2 else [])
    if seed % 5 == 0:
        st['per'] = 'week'
    return st


WINDOWS = [(390, 664, True), (1280, 760, False), (320, 480, True), (844, 340, True), (820, 1100, True)]
found, count = {}, [0]             # what went wrong, for each visitor


def ok(who, what, good, more=''):
    count[0] += 1
    if not good:
        found.setdefault(who, []).append(f'visitor {who}: {what}{": " + str(more) if more != "" else ""}')
    return good


async def visitor(p):
    await p.ev(VISITOR.replace('__ODD__', json.dumps(ODD)) + ' 1')


async def comes(p, who, st):
    """They come to the page, and it has all that the browser had."""
    await p.load(st)
    has, odd = await p.js('GR.inspect().all'), []
    for k, v in (st or {}).items():
        if k not in ('here', 'seen', 'cards') and has.get(k) != v:
            odd.append(f'{k}: {json.dumps(has.get(k), ensure_ascii=False)[:120]}, not {json.dumps(v, ensure_ascii=False)[:120]}')
    ok(who, 'it begins with what the browser had', not odd, '; '.join(odd))


async def anew(p, who):
    """The page is loaded again and comes back as it was. (It hears first of what another window wrote last.)"""
    await p.ev("dispatchEvent(new Event('focus')), __visitor.rest()")
    was, trial = await p.ev('__visitor.whole(__visitor.all())'), await p.ev('GR.app.trial')
    kept = await p.ev('localStorage.getItem(GR_STORE.KEY)')
    await p.reload()
    await visitor(p)
    now = await p.ev('__visitor.whole(__visitor.all())')
    if trial:
        ok(who, 'the example is over when the page is loaded again, and nothing of it is kept', not await p.ev('GR.app.trial') and (kept is None or await p.ev('localStorage.getItem(GR_STORE.KEY)') is not None))
        return
    # (Whoever is ticked, and what has been told of, may be another after a while away or on another day.)
    def plain(t):
        s = json.loads(t)
        for k in ('here', 'seen', 'cards'):
            s.pop(k, None)
        return json.dumps(s, sort_keys=True, ensure_ascii=False)
    x, y = plain(was), plain(now)
    i = next((k for k, (m, n) in enumerate(zip(x, y)) if m != n), min(len(x), len(y)))
    ok(who, 'it comes back as it was', x == y, f'{x[max(0, i - 60):i + 60]} | {y[max(0, i - 60):i + 60]}')


async def works(p, who):
    """At the end all that is open can be shut, and somebody can note something: nobody has got stuck."""
    ok(who, 'every box can be shut', await p.ev('__visitor.shut()') == 0)
    if not await p.ev('GR.inspect().all.family.length'):
        await p.ev("GR.app.show('today'), 1")
        await p.type('#gr-who-0', 'Mamma')
        await p.press('Börja odla')
        await p.when('GR.inspect().all.family.length > 0', 'a garden can be begun')
    await p.click('#gr-tab-today')
    await p.when("GR.inspect().tab === 'today'")
    if await p.ev("!!document.getElementById('gr-find').value"):
        await p.click('#gr-add .gr-clear')      # (what the page answers to what is written there lies in the place of the drawers)
        await p.when("!document.getElementById('gr-find').value", 'the field is empty')
    sel = await p.js("(t => t && t.dataset.veg)([...document.querySelectorAll('.gr-usual .gr-tile[data-veg], .gr-shelf .gr-tile[data-veg]')].find(e => e.getClientRects().length))")
    if not sel:
        await p.drawer('gront')
        sel = await p.js("(t => t && t.dataset.veg)([...document.querySelectorAll('.gr-shelf .gr-tile[data-veg]')].find(e => e.getClientRects().length))")
    count_ = "Object.values(GR.inspect().all.days[GR.inspect().day] || {}).filter(l => l.includes('%s')).length" % sel
    was = await p.ev(count_)
    await p.click(f'.gr-usual [data-veg="{sel}"], .gr-shelf [data-veg="{sel}"]')
    try:
        await p.when(f'{count_} !== {was}', f'{sel} is noted, or taken back')
    except TimeoutError as e:
        ok(who, 'a vegetable can be noted', False, e)


async def by_hand(b, seed):
    """One window, or two at the same time."""
    w, h, touch = WINDOWS[seed % len(WINDOWS)]
    two = seed % 4 == 3
    p = await b.page(w, h, touch=touch, fast=QUICK)
    await p.dark(seed % 3 == 0)
    pages = [p]
    try:
        await comes(p, seed, begins(seed))
        if seed % 12 == 6:
            held = await p.ev('localStorage.getItem(GR_STORE.KEY)')
            await p.press('Titta på ett exempel')
            await p.when('GR.app.trial')
            ok(seed, 'the example is not kept as it opens', await p.ev('localStorage.getItem(GR_STORE.KEY)') == held)
        if two:
            q = await b.page(390, 664, touch=True, fast=QUICK, beside=p)
            pages.append(q)
            await q.load()
        steps = met = undone = lines = 0
        for leg in range(LEGS):
            for x in pages:
                await visitor(x)
            got = await asyncio.gather(*(x.ev(f'__visitor.go({seed * 1009 + leg * 17 + i * 5}, {SECONDS * 1000 / LEGS}, {json.dumps(not two)})') for i, x in enumerate(pages)))
            for g in got:
                steps, met, undone, lines = steps + g['steps'], max(met, g['met']), undone + g['undone'], lines + g['lines']
                for f in g['found']:
                    ok(seed, f, False)
            if two:
                # Both are looked at again, and have the same: what the browser keeps.
                for x in pages:
                    await x.ev("dispatchEvent(new Event('focus')), __visitor.rest()")
                have = [await x.js('GR.app.trial ? null : GR.inspect().all') for x in pages]
                same = [json.dumps({k: v for k, v in s.items() if k not in ('here', 'seen', 'cards')}, sort_keys=True, ensure_ascii=False) for s in have if s]
                if len(same) == 2:
                    i = next((k for k, (m, n) in enumerate(zip(*same)) if m != n), min(map(len, same)))
                    ok(seed, 'both windows have the same', same[0] == same[1], f'{same[0][max(0, i - 60):i + 60]} | {same[1][max(0, i - 60):i + 60]}')
            else:
                await anew(p, seed)
            if seed in found:
                break
        ok(seed, 'there were enough steps to say so', steps >= 75 or seed in found, steps)
        if two:
            await pages.pop().close()
        await works(p, seed)
        return f'{steps} steps, {met} kinds of controls' + ('' if two else f', {undone + lines} times Ångra, {lines} of them for something that was gone')
    finally:
        for x in pages:
            ok(seed, 'nothing went wrong in the page', not x.errors, x.errors[:2])
            ok(seed, 'no box of the browser\'s own', not x.boxes)
        for x in reversed(pages):
            await x.close()


# Where the keys are: what has the focus, if it can be seen; and is it in the box that is open?
WHERE = """(() => { const e = document.activeElement, on = document.querySelector('dialog[open]') && document.elementFromPoint(innerWidth / 2, innerHeight / 2), d = on ? on.closest('dialog[open]') : null, r = e && e !== document.body && e.getClientRects().length ? e.getBoundingClientRect() : null;
  return { tag: e && e.tagName, text: e && e.matches('input[type=text]'), on: r ? (e.id || e.classList[0] || e.tagName) + ' "' + (e.getAttribute('aria-label') || e.textContent).replace(/\\s+/g, ' ').trim().slice(0, 30) + '"' : null,
    seen: !!r && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth, out: !!d && !d.contains(e), box: d ? d.id : null, away: !!e && !!e.closest('header, footer, nav') }; })()"""


async def by_keys(b, seed):
    """Somebody who has nothing but the keys: real ones, and where they are is always to be seen."""
    dice = random.Random(seed)
    w, h, _ = WINDOWS[1] if seed % 8 < 4 else (700, 620, False)
    p = await b.page(w, h, touch=False, fast=QUICK)
    await p.dark(seed % 3 == 0)
    last, steps, leafs = [], 0, False
    try:
        await comes(p, seed, begins(seed))
        await visitor(p)
        start = time.monotonic()
        more = lambda: time.monotonic() - start < SECONDS * (1 if steps >= 25 else 5)     # noqa: E731
        await p.key('Tab')
        while more() and seed not in found:
            # (The site's own menu takes a moment to go, and meanwhile a Tab still finds it: that is not this page's.)
            await p.when("(m => !m || m.classList.contains('open') || getComputedStyle(m).visibility === 'hidden')(document.getElementById('menu'))")
            at = await p.js(WHERE)
            roll = dice.random()
            if at['text'] and roll < .5:
                what = dice.choice(['gurka', 'Elsa', 'vi åt tomat och majs', 'zzz', 'kål'])
                await p.call('Input.insertText', {'text': what})
                what = f"{at['on']} = {await p.js('document.activeElement.value')}"
                if dice.random() < .5:
                    await p.key('Enter')
                    what += ' and Enter'
            elif roll < .5:
                n = dice.choice([1, 1, 2, 3, 5, 9])
                await p.key('Tab', n)
                what = f'Tab {n}'
            elif roll < .62:
                what = dice.choice(['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'])
                await p.key(what)
            elif roll < .68:
                await p.key('Escape')
                what = 'Escape'
            elif roll < .7:
                await p.ev('__late(), 1')
                what = 'a while goes by'
            elif at['on'] and not at['away'] and at['tag'] in ('BUTTON', 'SUMMARY'):
                what = 'Enter' if dice.random() < .7 else ' '
                await p.key(what)
                what = f"{what.replace(' ', 'space')} on {at['on']}"
            else:
                await p.key('Tab')
                what = 'Tab 1'
            steps += 1
            last = last[-8:] + [what]
            if dice.random() < .8:
                await p.ev('__visitor.rest()')
            bad = await p.js('__visitor.look()')
            now = await p.js(WHERE)
            # (The arrows leaf through the page, and may leave what has the focus behind.)
            leafs = now['on'] == at['on'] and (leafs or what.startswith('Arrow'))
            if now['tag'] == 'BODY' and at['on'] and not re.match(r'Tab|a while', what):
                bad.append('the keys are nowhere')
            elif now['on'] and not now['seen'] and not now['away'] and not leafs:
                await p.ev('__visitor.rest()')
                if not (await p.js(WHERE))['seen']:
                    bad.append(f"the keys are where nobody sees them: {now['on']}")
            if now['out'] and now['tag'] != 'BODY':
                bad.append(f"the keys are behind the box {now['box']}: {now['on']}")
            if bad:
                ok(seed, f"step {steps}: {'; '.join(bad[:3])} || after: {' > '.join(last)}", False)
        ok(seed, 'there were enough steps to say so', steps >= 25 or seed in found, steps)
        await anew(p, seed)
        await works(p, seed)
        return f'{steps} steps by the keys'
    finally:
        ok(seed, 'nothing went wrong in the page', not p.errors, p.errors[:2])
        await p.close()


async def main():
    seeds = [int(s) for s in sys.argv[1:]] or [1, 2, 3, 4]
    b, began = await driver.Browser().open(), time.monotonic()

    async def one(seed):
        try:
            said = await (by_keys if seed % 4 == 0 else by_hand)(b, seed)
        except Exception as e:                                  # noqa: BLE001 (whatever stops one visitor, the others go on)
            ok(seed, 'stopped', False, f'{type(e).__name__}: {e}')
            said = 'stopped'
        print(('FAIL  ' if seed in found else 'ok    ') + f'visitor {seed}: {said}', flush=True)
    await asyncio.gather(*(one(s) for s in seeds))
    await b.close()
    wrong = [f for s in seeds for f in found.get(s, [])]
    for f in wrong:
        print('      ' + f)
    print(f'{count[0]} checks in {time.monotonic() - began:.0f} s: ' + (f'{len(wrong)} not as they should be' if wrong else 'nothing went wrong'))
    return 1 if found else 0


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
