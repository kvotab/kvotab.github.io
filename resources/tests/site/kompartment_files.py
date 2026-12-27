"""Files in the page tests of Kompartment: gates that hold what takes its time, a file opened, saved and looked into.

The browser's own dialogs are answered by the driver's stand-ins (`files=True`). `GATES` goes in as a prelude, and from
then on a file read or written, a request, a message of a worker's can be held where it is, and let go.
"""
import json
from kompartment_driver import META, NOTICE

#: `__shut('write:a.json')` and `__open('write:a.json')`: a file read or written (`file:` before its drive gives it at all,
#: `read:`, `begin:` before the writing and `write:` before the end of it), a file asked for of the server (`fetch:`), the
#: dialog for where to save (`pick`), what is read in the browser's database (`db:` and the store), and a message of a
#: worker's by its type (`said:`). `__at` is whether something stands there, or as many as are asked for; `__sent` what the
#: workers were asked; and `__refuse` the name of a file that may not be written.
GATES = r"""(() => {
  const gates = new Map();
  window.__shut = (name) => { let go; const opened = new Promise((r) => { go = r; }); gates.set(name, { opened, go, at: 0 }); return true; };
  window.__at = (name, many = 1) => (gates.get(name)?.at ?? 0) >= many;
  window.__open = (name) => { const g = gates.get(name); gates.delete(name); g?.go(); return !!g?.at; };
  const through = async (name) => { const g = gates.get(name); if (g) { g.at += 1; await g.opened; } };
  const of = (b) => b.name ?? b.__of ?? '';
  const slice = Blob.prototype.slice;
  Blob.prototype.slice = function (...a) { const s = slice.apply(this, a); s.__of = of(this); return s; };
  for (const how of ['arrayBuffer', 'text']) {
    const real = Blob.prototype[how];
    Blob.prototype[how] = async function () { await through('read:' + of(this)); return real.call(this); };
  }
  const data = FileReader.prototype.readAsDataURL;
  FileReader.prototype.readAsDataURL = function (b) { through('read:' + of(b)).then(() => data.call(this, b)); };
  const give = FileSystemFileHandle.prototype.getFile;
  FileSystemFileHandle.prototype.getFile = async function () { await through('file:' + this.name); return give.call(this); };
  const write = FileSystemFileHandle.prototype.createWritable;
  FileSystemFileHandle.prototype.createWritable = async function (...a) {
    const { name } = this;
    await through('begin:' + name);
    if (window.__refuse === name) throw new DOMException('It may not be written.', 'NotAllowedError');
    const to = await write.apply(this, a), close = to.close.bind(to);
    to.close = async () => { await through('write:' + name); return close(); };
    return to;
  };
  const save = window.showSaveFilePicker;
  window.showSaveFilePicker = async (o) => { const h = await save(o); await through('pick'); return h; };
  const get = window.fetch;
  window.fetch = async (...a) => { const r = await get(...a); await through('fetch:' + String(a[0]?.url ?? a[0]).split('/').pop()); return r; };
  const ask = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function (stores, mode, ...a) {
    const tx = ask.call(this, stores, mode, ...a), g = mode === 'readonly' ? gates.get('db:' + stores) : null;
    if (g) {
      const wait = (e) => { e.stopImmediatePropagation(); tx.removeEventListener('complete', wait); g.at += 1; g.opened.then(() => tx.dispatchEvent(new Event('complete'))); };
      tx.addEventListener('complete', wait);
    }
    return tx;
  };
  const Real = Worker;
  window.__sent = [];
  window.Worker = class extends Real {
    constructor(...a) {
      super(...a);
      this.addEventListener('message', (e) => {
        const g = gates.get('said:' + e.data?.type);
        if (!g) return;
        g.at += 1;
        e.stopImmediatePropagation();
        g.opened.then(() => this.dispatchEvent(new MessageEvent('message', { data: e.data })));
      });
    }
    postMessage(m, ...more) { window.__sent.push(m?.type); super.postMessage(m, ...more); }
  };
})();"""

NAME = "document.querySelector('#model-name').value"
#: The Save button: what it says, and whether it has the mark of a change that is in no file.
SAVE = "((b) => b.textContent.trim() + (b.classList.contains('is-unsaved') ? ' *' : ''))(document.querySelector('#save'))"
WINDOWS = "[...document.querySelectorAll('dialog[open]')].map((d) => d.querySelector('.modal-title')?.textContent ?? '')"
SHUT = "!document.querySelector('dialog[open]')"
TITLE = "document.querySelector('#title').textContent"
#: The line above the tabs that offers a draft: what it says, or null; and its button of a name.
OFFER = "(() => { const b = document.querySelector('#draft-offer'); return b.hidden ? null : b.textContent; })()"
OFFER_BUTTON = "[...document.querySelectorAll('#draft-offer button')].find((b) => b.textContent === %s)"
#: What the browser's database holds of drafts, read as another page of the site would; and whether one of a name is among them.
DRAFTS = """(async () => {
  if (!(await indexedDB.databases()).some((d) => d.name === 'kompartment.drafts')) return [];
  const db = await new Promise((r) => { const q = indexedDB.open('kompartment.drafts'); q.onsuccess = () => r(q.result); q.onerror = () => r(null); });
  if (!db) return [];
  try {
    if (!db.objectStoreNames.length) return [];
    return await new Promise((r) => { const q = db.transaction('about').objectStore('about').getAll();
      setTimeout(() => r([{ title: 'the database gives no answer' }]), 5000);
      q.onsuccess = () => r(q.result.map((d) => ({ title: d.meta.title, unsaved: d.meta.unsaved, bytes: d.bytes }))); q.onerror = () => r([]); });
  } finally { db.close(); }
})()"""
HELD = "(async () => (await %s).some((d) => d.title === %%s))()" % DRAFTS


def words(text):
    return json.dumps(text, ensure_ascii=False)


def small(name):
    """A model of one compartment, as its file has it."""
    return words(json.dumps({'name': name, 'compartments': [{'name': 'A', 'initial': '1'}], 'simulation': {'end_time': 10}}))


async def shut(page, *gates):
    for gate in gates:
        await page.ev('window.__shut(%s)' % words(gate))


async def let(page, gate):
    """The gate opened, at which something stood."""
    if not await page.ev('window.__open(%s)' % words(gate)):
        raise AssertionError('nothing stood at %s; the page: %s' % (gate, await page.where()))


async def at(page, gate, what):
    await page.need('window.__at(%s)' % words(gate), what)


async def call(page, name):
    """The model given a name in the left panel, as a reader names one."""
    await page.click("document.querySelector('#title')")
    await page.need("document.activeElement?.id === 'model-name'", 'the name did not take the keyboard')
    await page.key('a', META)
    await page.type(name)
    await page.key('Enter')
    await page.need("document.title.startsWith(%s)" % words(name), 'the model does not go by the name it was given')


async def file_opened(page, name):
    """Open…, and a file chosen."""
    await page.ev('window.__next = %s; true' % words(name))
    await page.click("document.querySelector('#open')")


async def importing(page, path):
    """The import of blocks from a file on the disk, opened as a person opens it."""
    await page.click("document.querySelector('#import')")
    await page.need("!!document.querySelector('#file-picker')", 'the box for the file is not there')
    root = (await page.cmd('DOM.getDocument'))['result']['root']['nodeId']
    box = (await page.cmd('DOM.querySelector', {'nodeId': root, 'selector': '#file-picker'}))['result']['nodeId']
    await page.cmd('DOM.setFileInputFiles', {'files': [path], 'nodeId': box})
    press = "[...document.querySelectorAll('dialog[open] button')].find((b) => b.textContent.trim() === 'Import blocks…')"
    await page.need(press, 'what the file holds is not shown')
    await page.click(press)
    await page.need("!!document.querySelector('dialog[open] .imp-tree')", 'the import does not open')


async def save(page, name=None):
    """⌘S, with the file that its dialog would be answered with."""
    await page.ev('window.__files.length = 0; %s; true' % ('window.__next = %s' % words(name) if name else 'delete window.__next'))
    await page.key('s', META)


async def said(page, start, what):
    await page.need('%s.startsWith(%s)' % (NOTICE, words(start)), what)
    return await page.ev(NOTICE)


async def inside(page, name):
    return json.loads(await page.ev('window.__read(%s)' % words(name)))


async def offered(page, seconds=60):
    """What the line above the tabs offers, once the browser has said what it holds."""
    await page.wait(OFFER + ' !== null', seconds)
    return await page.ev(OFFER)
