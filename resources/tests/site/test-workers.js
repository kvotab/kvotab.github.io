/*
  The site's service workers (each `<tool>-sw.js` at the top of the
  repository) on a network that takes a request and never answers: the page
  comes out of the copy that is kept after four seconds, and at once the next
  time, for half a minute.

  A file that comes at once meanwhile says nothing of the network: the browser
  may have had it itself. Only the page, which is asked for anew each time,
  does. Three workers took any answer for the network's, and every start on
  such a network took its four seconds again.

    node resources/tests/site/test-workers.js

  Every worker there is is tried, one that comes later too. What else each does
  is tested in its tool's own folder.
*/
'use strict';

const fs = require('fs'), path = require('path');

const SITE = path.join(__dirname, '..', '..', '..'), HOME = 'https://x.test/';
let checks = 0, bad = 0;
function same(what, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  checks++; if (!ok) bad++;
  console.log(`${ok ? 'ok   ' : 'FAIL '} ${what}${ok ? '' : `: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`}`);
}

/** A worker in a world where the clock goes only when it is told to, and the network says what net() was given. */
function world(file) {
  let now = 1e12, n = 0, net = null;
  const bells = new Map(), hears = {}, stores = new Map();
  const at = key => String(key.url || key);
  const store = () => {
    const m = new Map();
    return {
      match: async (key, how = {}) => { const bare = u => u.split('?')[0], k = at(key); for (const [u, r] of m) if (u === k || (how.ignoreSearch && bare(u) === bare(k))) return r.clone(); },
      put: async (key, res) => { m.set(at(key), res); }, delete: async key => m.delete(at(key)), keys: async () => [...m.keys()].map(url => ({ url })),
    };
  };
  const caches = { open: async name => { if (!stores.has(name)) stores.set(name, store()); return stores.get(name); }, has: async name => stores.has(name), keys: async () => [...stores.keys()], delete: async name => stores.delete(name), match: async () => undefined };
  const self = { location: new URL(HOME + file), addEventListener: (what, f) => { hears[what] = f; }, skipWaiting() {}, clients: { claim: async () => {} }, registration: {} };
  const D = class extends Date { static now() { return now; } };
  const set = (f, ms = 0, ...a) => { bells.set(++n, { at: now + ms, ring: () => f(...a) }); return n; }, clear = id => bells.delete(id);
  const text = fs.readFileSync(path.join(SITE, file), 'utf8');
  // A copy that the page begins, and the worker only adds to when it is there, is begun.
  if (text.includes('caches.has(COPY)')) stores.set(/^const COPY = '(.+?)'/m.exec(text)[1], store());
  new Function('self', 'caches', 'fetch', 'setTimeout', 'clearTimeout', 'Date', text)(self, caches, req => net(req), set, clear, D);
  const still = () => new Promise(ok => setTimeout(ok, 5));
  return {
    net(f) { net = f; },
    /** A page that has come is put beside the copy as the next one, and takes its place when all its files are kept: the page does that itself. */
    async settle() { for (const s of stores.values()) for (const { url } of await s.keys()) if (url.endsWith('?next')) await s.put(url.replace('?next', ''), await s.match(url)); },
    /** Time goes, bell by bell. */
    async pass(ms) {
      const end = now + ms;
      for (await still(); ;) {
        const next = [...bells].filter(b => b[1].at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        now = next[1].at; bells.delete(next[0]); next[1].ring(); await still();
      }
      now = end;
    },
    ask(name, mode = 'no-cors') {
      const answer = { text: null }, req = { url: HOME + name, method: 'GET', mode, cache: 'default', destination: mode === 'navigate' ? 'document' : 'image', headers: new Headers() };
      const e = { request: req, waitUntil: p => { Promise.resolve(p).catch(() => {}); }, respondWith: p => { Promise.resolve(p).then(async r => { answer.text = await r.text(); }, () => { answer.text = 'lost'; }); } };
      hears.fetch(e);
      return answer;
    },
  };
}
const said = text => { const r = new Response(text, { headers: { date: new Date(1e12).toUTCString() } }); Object.defineProperty(r, 'type', { value: 'basic' }); return r; };
const says = text => async () => said(text), SILENT = () => new Promise(() => {});

async function tryOne(file) {
  const tool = file.replace('-sw.js', ''), page = `${tool}.html`, picture = 'resources/images/a.png', w = world(file);
  w.net(says('the new')); let a = w.ask(page, 'navigate'); await w.pass(0);
  same(`${tool}: with a network the page is what the site has`, a.text, 'the new');
  await w.settle(); w.net(SILENT); a = w.ask(page, 'navigate'); await w.pass(3900);
  same(`${tool}: a silent one is waited for`, a.text, null);
  await w.pass(200);
  same(`${tool}: for four seconds, and then the copy answers`, a.text, 'the new');
  w.net(says('a picture')); a = w.ask(picture); await w.pass(0);
  same(`${tool}: a picture that the browser has itself comes at once`, a.text, 'a picture');
  w.net(SILENT); a = w.ask(page, 'navigate'); await w.pass(0);
  same(`${tool}: and is not taken for the network: the page is not waited for again`, a.text, 'the new');
  // (that one's own four seconds of silence go, and then the half minute)
  await w.pass(40000); a = w.ask(page, 'navigate'); await w.pass(100);
  same(`${tool}: half a minute later the network is asked again`, a.text, null);
  await w.pass(4000);
  w.net(says('the newer')); a = w.ask(page, 'navigate'); await w.pass(0);
  same(`${tool}: one that answers is heard, also while it is thought to be silent`, a.text, 'the newer');
  w.net(SILENT); a = w.ask(page, 'navigate'); await w.pass(100);
  same(`${tool}: and after that it is waited for as before`, a.text, null);
}

(async () => {
  const files = fs.readdirSync(SITE).filter(f => f.endsWith('-sw.js')).sort();
  same('there are workers to try', files.length > 0, true);
  for (const f of files) await tryOne(f);
  console.log(`\n${checks - bad} of ${checks} checks passed.`);
  process.exitCode = bad ? 1 : 0;
})();
