/*
  The copy for writing without a connection: which files a page is made of,
  when two pages are of the same version, and what the worker answers with when
  the network is there, is gone, is silent or is in trouble. The worker runs
  here in a small world of its own, with a clock that is moved by hand;
  test-offline.py has it in a browser.
  Run: node bokstaver/tests/test-offline.js
*/
'use strict';
const assert = require('node:assert');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const OFF = require('../js/bokstaver-offline.js');
const SITE = path.join(__dirname, '..', '..'), read = f => fs.readFileSync(path.join(SITE, f), 'utf8');
const HTML = read('bokstaver.html'), WORKER = read('bokstaver-sw.js');
let checks = 0;
const same = (what, a, b) => { checks++; assert.deepStrictEqual(a, b, what); };
const ok = (what, cond, more) => { checks++; if (!cond) assert.fail(what + (more !== undefined ? ': ' + more : '')); };

// ── What a page is made of ──────────────────────────────────────────────────
{
  const parts = OFF.partsOf(HTML), file = p => p.replace(/^\.\//, '').replace(/\?.*$/, '');
  ok('the page is made of scripts, styles and pictures', ['js', 'css', 'svg', 'png', 'webmanifest'].every(x => parts.some(p => file(p).endsWith('.' + x))), parts.join(' '));
  same('all of them lie where the page says', parts.filter(p => !fs.existsSync(path.join(SITE, file(p)))), []);
  same('every script that the page loads is among them', [...HTML.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map(m => m[1]).filter(s => !parts.includes(s)), []);
  same('and every style', [...HTML.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map(m => m[1]).filter(s => !parts.includes(s)), []);
  same('its own scripts and styles tell their version', parts.filter(p => /^\.\/bokstaver\//.test(p) && !/\?v=\w+$/.test(p)), []);
  same('none is named twice', parts.length, new Set(parts).size);
  same('the page asks nothing of another place', [...HTML.matchAll(/<(script|link|img|iframe)\b[^>]*\s(?:src|href)="(?:https?:)?\/\/[^"]+"[^>]*>/g)].map(m => m[0]).filter(t => !t.startsWith('<link rel="canonical"')), []);

  const open = new Set(parts);
  same('the page is of the same version as itself', OFF.sameParts(HTML, open), true);
  same('also with something more in it, that a script has put there', OFF.sameParts(HTML, new Set([...parts, './more.js?v=1'])), true);
  const newer = HTML.replace(/(bokstaver-play\.js\?v=)\w+/, '$1other');
  same('one script of another version makes it another', [newer === HTML, OFF.sameParts(newer, open)], [false, false]);
  same('a picture without a version is no matter', OFF.sameParts(HTML + '<img src="./other.png">', open), true);
  same('a page that names nothing is not this one', [OFF.sameParts('', open), OFF.sameParts('<p>Välkommen till nätverket</p>', open), OFF.sameParts(null, open)], [false, false, false]);
}

// ── The app ─────────────────────────────────────────────────────────────────
{
  const m = JSON.parse(read('bokstaver/bokstaver.webmanifest')), at = p => new URL(p, 'https://x.se/bokstaver/bokstaver.webmanifest').pathname;
  same('it opens the page, and stays in it', [at(m.start_url), at(m.scope), m.id], ['/bokstaver.html', '/bokstaver', '/bokstaver.html']);
  same('its pictures are there', m.icons.filter(i => !fs.existsSync(path.join(SITE, at(i.src)))), []);
  same('one of them for a round frame', m.icons.filter(i => i.purpose === 'maskable').length, 1);
}

// ── The short address ───────────────────────────────────────────────────────
{
  // A program that shows a picture and a few words of a link reads them where the link leads, and goes no further.
  const SHORT = read('bokstaver/index.html'), tags = t => [...t.matchAll(/<title>[^<]*<\/title>|<meta (?:property="og:|name="twitter:)[^>]+>/g)].map(m => m[0]);
  same('the folder says of the page what the page says of itself', [tags(SHORT).length, tags(SHORT)], [11, tags(HTML)]);
  const pic = fs.readFileSync(path.join(SITE, new URL(/property="og:image" content="([^"]+)"/.exec(HTML)[1]).pathname));
  same('the picture is as large as it is said to be', [pic.readUInt32BE(16), pic.readUInt32BE(20)].map(String), ['width', 'height'].map(k => new RegExp(`og:image:${k}" content="(\\d+)"`).exec(HTML)[1]));
}

// ── A worker's world ────────────────────────────────────────────────────────
const HOME = 'https://x.se/', PAGE = HOME + 'bokstaver.html', NEXT = PAGE + '?next', JS = HOME + 'bokstaver/js/bokstaver.js?v=1', PIC = HOME + 'resources/images/a.png';
const DAY = 24 * 3600e3;

function world() {
  const stores = new Map(), asked = [], on = {}, rings = [], clock = { now: Date.parse('2026-12-27T10:00:00Z') };
  let net = null, n = 0;
  const cacheOf = m => ({
    match: async key => { const hit = m.get(typeof key === 'string' ? key : key.url); return hit ? hit.clone() : undefined; },
    put: async (key, res) => { box.wrote.push(key); m.set(key, res); },
    delete: async key => m.delete(key), keys: async () => [...m.keys()].map(url => ({ url })),
  });
  const store = name => { if (!stores.has(name)) stores.set(name, new Map()); return stores.get(name); };
  class Clock extends Date { static now() { return clock.now; } }
  const box = {
    wrote: [], asked, stores, clock,
    self: { location: new URL(HOME + 'bokstaver-sw.js'), skipWaiting() {}, clients: { claim: async () => { box.claimed = true; } }, addEventListener: (k, f) => { on[k] = f; } },
    caches: { open: async name => cacheOf(store(name)), keys: async () => [...stores.keys()], delete: async name => stores.delete(name) },
    fetch: async (r, opt = {}) => { const url = typeof r === 'string' ? r : r.url; asked.push(opt.cache ? `${url} ${opt.cache}` : url); return net(url); },
    setTimeout: (f, ms = 0) => { rings.push({ id: ++n, at: clock.now + ms, f }); return n; },
    clearTimeout: id => { const k = rings.findIndex(q => q.id === id); if (k >= 0) rings.splice(k, 1); },
    Date: Clock, URL, Response, Promise, TypeError, Set, console,
  };
  vm.runInNewContext(WORKER + '\nself.__cache = CACHE;', box);
  /** Everything that can happen without the clock going on has happened. */
  const still = async () => { for (let k = 0; k < 12; k++) await new Promise(r => setImmediate(r)); };
  const w = {
    CACHE: box.self.__cache, box, asked, still, kept: () => store(w.CACHE), rings,
    net: f => { net = f; },
    async pass(ms) { const to = clock.now + ms; await still(); for (;;) { rings.sort((a, b) => a.at - b.at); if (!rings.length || rings[0].at > to) break; const q = rings.shift(); clock.now = q.at; q.f(); await still(); } clock.now = to; await still(); },
    /** Something is asked for: what came of it is in the answer once it has settled. */
    ask(url, { mode = 'no-cors', cache = 'default', method = 'GET', headers = {} } = {}) {
      const a = { mine: false, done: false, text: null, lost: null }, waits = [];
      on.fetch({ request: { url, mode, cache, method, headers: new Headers(headers) }, waitUntil: p => waits.push(p), respondWith: p => { a.mine = true; Promise.resolve(p).then(async r => { a.status = r.status; a.to = r.headers.get('location'); a.text = await r.text(); a.done = true; }, e => { a.lost = String(e); a.done = true; }); } });
      a.waits = waits;
      return a;
    },
    go: (url = PAGE, more = {}) => w.ask(url, { mode: 'navigate', ...more }),
    event: async k => { const waits = []; on[k]({ waitUntil: p => waits.push(p) }); await Promise.all(waits); },
  };
  return w;
}
/** An answer of the site's own. */
const said = (text, { status = 200, age = 0, now = Date.parse('2026-12-27T10:00:00Z'), type = 'basic', redirected = false } = {}) => {
  const r = new Response(text, { status, headers: { date: new Date(now - age).toUTCString() } });
  Object.defineProperty(r, 'type', { value: type }); Object.defineProperty(r, 'redirected', { value: redirected });
  return r;
};
const NONE = () => Promise.reject(new TypeError('Failed to fetch')), SILENT = () => new Promise(() => {});

async function main() {
  same('the page and the worker keep it in the same place', world().CACHE, OFF.CACHE);

  // ── What is none of its concern ───────────────────────────────────────────
  {
    const w = world(); w.net(async () => said('net'));
    const no = [w.go(PAGE, { method: 'POST' }), w.ask(JS, { headers: { range: 'bytes=0-1' } }), w.ask('https://y.se/x.js?v=1'), w.ask(PAGE, { mode: 'cors' }), w.ask(HOME + 'bokstaver', { mode: 'same-origin' })];
    same('what is sent, a piece of a file, other places, and what the page asks of itself', no.map(a => a.mine), [false, false, false, false, false]);
    w.kept().set(PAGE, said('kept'));
    w.box.stores.set('bokstaver-v0', new Map()); w.box.stores.set('rb-v1', new Map()); w.box.stores.set('sudoku-v2', new Map());
    await w.event('activate');
    same('its own earlier copies go, and nobody else\'s', [...w.box.stores.keys()], [w.CACHE, 'rb-v1', 'sudoku-v2']);
    same('and it answers for the pages that are open', w.box.claimed, true);
  }

  // ── The page ──────────────────────────────────────────────────────────────
  {
    const w = world(); w.net(async () => said('the new'));
    w.kept().set(PAGE, said('the kept'));
    let a = w.go(); await w.still();
    same('with a network the page is what the site has', a.text, 'the new');
    same('it is put beside the copy, as the next one', [await w.kept().get(PAGE).clone().text(), await w.kept().get(NEXT).clone().text()], ['the kept', 'the new']);
    a = w.go(HOME + 'bokstaver'); await w.still();
    same('the shorter address is the same page', [a.text, [...w.kept().keys()]], ['the new', [PAGE, NEXT]]);
    const n = w.asked.length, b = w.go(HOME + 'bokstaver/'); a = w.go(HOME + 'bokstaver/index.html?x=1'); await w.still();
    same('its folder leads on to it, and nothing is asked for on the way', [b.status, b.to, a.status, a.to, w.asked.length - n], [302, PAGE, 302, PAGE + '?x=1', 0]);
    w.net(NONE);
    a = w.go(); await w.still();
    same('without a network the copy answers, not the one that has not taken its place', a.text, 'the kept');
    a = w.go(HOME + 'bokstaver?x=1#y'); await w.still();
    same('whatever stands after its name', a.text, 'the kept');
    w.kept().delete(PAGE);
    a = w.go(); await w.still();
    same('but that one is better than none', a.text, 'the new');
    w.kept().clear();
    a = w.go(); await w.still();
    ok('with nothing kept there is nothing to answer', a.lost && a.lost.includes('Failed to fetch'), a.lost);
  }
  for (const status of [500, 502, 503, 504]) {
    const w = world(); w.net(async () => said('trouble', { status }));
    let a = w.go(); await w.still();
    same(`${status}, and nothing kept: what the server says`, [a.status, a.text], [status, 'trouble']);
    w.kept().set(PAGE, said('the kept'));
    a = w.go(); await w.still();
    same(`${status}: the copy`, [a.status, a.text], [200, 'the kept']);
    same('and what the server said is not kept', [...w.kept().keys()], [PAGE]);
  }
  {
    const w = world(); w.kept().set(PAGE, said('the kept')); w.net(async () => said('not here', { status: 404 }));
    const a = w.go(); await w.still();
    same('a page that is not there any more is not one in trouble', [a.status, [...w.kept().keys()]], [404, [PAGE]]);
    w.net(async () => said('Log in to the hotel', { redirected: true }));
    w.go(); await w.still();
    same('what was asked for here and came from elsewhere is not kept', [...w.kept().keys()], [PAGE]);
    w.net(async () => said(''));
    w.go(); await w.still();
    same('nor is an empty page', [...w.kept().keys()], [PAGE]);
  }

  // ── A network that takes the request and never answers ────────────────────
  {
    const w = world(); w.kept().set(PAGE, said('the kept')); w.net(SILENT);
    let a = w.go();
    await w.pass(3900);
    same('it is waited for', a.done, false);
    await w.pass(200);
    same('for four seconds', a.text, 'the kept');
    a = w.go(); await w.pass(0);
    same('the next time it is not waited for at all', a.text, 'the kept');
    const pic = w.ask(PIC); await w.pass(3900);
    same('one that is not kept is waited for', pic.done, false);
    await w.pass(26000);
    a = w.go(); await w.pass(0);
    same('nor half a minute after the last that went unanswered', a.text, 'the kept');
    await w.pass(35000);
    a = w.go(); await w.pass(100);
    same('after that it is asked again', a.done, false);
    await w.pass(4000);
    same('and waited for as before', a.text, 'the kept');
    w.net(async () => said('the new'));
    a = w.go(); await w.still();
    same('one that answers at once is heard, also while it is thought to be silent', a.text, 'the new');
    await w.pass(0);
    w.net(SILENT);
    a = w.go(); await w.pass(100);
    same('and once it has answered it is waited for again', a.done, false);
    await w.pass(4000);
    w.net(async () => said('a picture that the browser itself has kept')); w.ask(PIC); await w.still();
    w.net(SILENT);
    a = w.go(); await w.pass(0);
    same('a picture that comes at once is no sign that the network answers', a.text, 'the kept');
    await w.pass(4000);
    same('no bell is left ringing', w.rings.length, 0);
  }
  {
    const w = world(); let give; w.net(() => new Promise(r => { give = r; }));
    const a = w.go(); await w.pass(60000);
    same('with nothing kept it is waited for, for as long as it takes', a.done, false);
    give(said('at last')); await w.still();
    same('and heard when it comes', a.text, 'at last');
    same('and kept', [...w.kept().keys()], [NEXT]);
  }
  {
    const w = world(); let give; w.net(() => new Promise(r => { give = r; }));
    w.kept().set(PAGE, said('the kept'));
    const a = w.go(); await w.pass(5000);
    give(said('late, and new')); await w.still();
    same('what comes after the copy has answered is kept for the next time', [a.text, await w.kept().get(NEXT).clone().text()], ['the kept', 'late, and new']);
  }

  // ── Its files ─────────────────────────────────────────────────────────────
  {
    const w = world(); w.net(async () => said('the file'));
    let a = w.ask(JS); await w.still();
    same('one that is not kept is fetched, and kept', [a.text, [...w.kept().keys()], w.asked.length], ['the file', [JS], 1]);
    w.net(async () => said('another'));
    a = w.ask(JS); await w.still();
    same('after that nobody is asked', [a.text, w.asked.length], ['the file', 1]);
    await w.pass(DAY + 1000);
    w.net(async () => said('mended on the site', { now: w.box.clock.now }));
    a = w.ask(JS); await w.still();
    same('a copy more than a day old answers all the same, and is compared behind the writer\'s back', [a.text, w.asked.at(-1)], ['the file', JS + ' no-cache']);
    a = w.ask(JS); await w.still();
    same('so that a file that was changed there is not kept for ever', [a.text, w.asked.length], ['mended on the site', 2]);
    await w.pass(DAY + 1000);
    w.net(NONE);
    a = w.ask(JS); await w.still();
    same('without a network that comparison is nothing to anybody', a.text, 'mended on the site');
    a = w.ask(JS.replace('v=1', 'v=2')); await w.still();
    ok('another version of it does not stand in', a.lost, a.text);
  }
  {
    const w = world(); w.net(async () => said(''));
    let a = w.ask(JS); await w.still();
    same('an empty file is given as it is, and not kept', [a.text, w.kept().size], ['', 0]);
    w.net(async () => said('half', { status: 500 })); w.ask(JS); await w.still();
    w.net(async () => said('elsewhere', { type: 'opaque' })); w.ask(JS); await w.still();
    same('nor is a mistake of the server\'s, or what nobody may read', w.kept().size, 0);
    w.net(async () => said('for the page'));
    a = w.ask(JS, { headers: { accept: '*/*, x-bokstaver/keep' } }); await w.still();
    same('what the page fetches to keep, it keeps itself', [a.text, w.kept().size], ['for the page', 0]);
    a = w.ask(PIC, { headers: { accept: '*/*, x-bokstaver/keep' } }); await w.still();
    same('whatever it is', [a.text, w.kept().size], ['for the page', 0]);
  }
  {
    const w = world(); w.net(async () => said('whole'));
    w.kept().set(JS, said('broken'));
    const a = w.ask(JS, { cache: 'reload' }); await w.still();
    same('a part that did not arrive as it should is asked for past the copy, and put in its place', [a.text, await w.kept().get(JS).clone().text()], ['whole', 'whole']);
  }
  {
    const w = world(); w.net(async () => said('a picture'));
    let a = w.ask(PIC); await w.still();
    same('a file without a version is asked for as the page is', [a.text, w.asked.length, [...w.kept().keys()]], ['a picture', 1, [PIC]]);
    a = w.ask(PIC); await w.still();
    same('each time', w.asked.length, 2);
    w.net(NONE);
    a = w.ask(PIC); await w.still();
    same('and the copy answers without a network', a.text, 'a picture');
  }
  {
    const w = world(), give = []; w.net(() => new Promise(r => give.push(r)));
    w.ask(JS); w.ask(JS); w.ask(JS); await w.still();
    for (const g of give) g(said('the file')); await w.still();
    same('three that ask for the same file at once: it is written once', w.box.wrote, [JS]);
  }
}

main().then(() => console.log(`${checks} checks: the page has what it needs without a network.`), e => { console.error(e); process.exitCode = 1; });
