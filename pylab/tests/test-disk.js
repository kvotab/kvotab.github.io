#!/usr/bin/env node
/* A folder of the computer in step with the one in memory (DiskStore of pylab-store.mjs), in Node (no packages), on a
   file system and a disk made here in memory:

   - by hand: opened with the bytes read when they are asked for; made, changed, renamed and deleted on either side; what a
     text was is among the versions; both changed; what is left alone; a disk that does not tell a from A; many deleted at
     once; a disk that takes its time; what is seen of the disk before a program runs; a file the disk will not have; the
     disk gone and back;
   - at random: two programs at work at once, one here and one on the disk, in the midst of each other's syncs, some
     thousand steps: in the end both sides are alike, and no text is lost that nobody had written over or deleted.

       node pylab/tests/test-disk.js [seed]
       TRAIL=1 node pylab/tests/test-disk.js [seed]      with every step of a round at random that went wrong

   (With the browser's own files and the page around it: test-ui-disk.py.) Exit status 0 when every check passes. */
'use strict';
const path = require('path');

let n = 0;
const failed = [];
function check(label, got, want = true) {
  n += 1;
  const a = JSON.stringify(got), b = JSON.stringify(want);
  console.log(`${a === b ? 'ok  ' : 'FAIL'}  ${label}${a === b ? '' : `: ${a} (expected ${b})`}`);
  if (a !== b) failed.push(label);
}

const enc = (t) => new TextEncoder().encode(t), dec = (b) => new TextDecoder().decode(b);
const tick = () => new Promise((r) => setImmediate(r));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const err = (name) => Object.assign(new Error(name), { name });

/* ---- the file system in memory: Emscripten's, as far as the store asks -------------------------------------- */
class ErrnoError extends Error { constructor(e) { super(`errno ${e}`); this.errno = e; } }
class MemFS {
  constructor() {
    this.ErrnoError = ErrnoError;
    this.ids = 1;
    this.stream = {
      llseek: () => 0, mmap: () => null, msync: () => 0,
      read: (s, buffer, offset, length, position) => { const c = s.node.contents, k = Math.max(0, Math.min(s.node.usedBytes - position, length)); buffer.set(c.subarray(position, position + k), offset); return k; },
      write: (s, buffer, offset, length, position) => { const c = new Uint8Array(Math.max(s.node.usedBytes, position + length)); c.set(s.node.contents.subarray(0, s.node.usedBytes)); c.set(buffer.subarray(offset, offset + length), position); s.node.contents = c; s.node.usedBytes = c.length; s.node.mtime = Date.now(); return length; },
    };
    this.ops = { getattr: () => null, setattr: (node, a) => { if (a.size !== undefined) { const c = new Uint8Array(a.size); c.set(node.contents.subarray(0, Math.min(a.size, node.usedBytes))); node.contents = c; node.usedBytes = a.size; } if (a.mtime !== undefined) node.mtime = a.mtime; }, rename: (x, dir, name) => { delete x.parent.contents[x.name]; x.name = name; dir.contents[name] = x; } };
    this.top = this._node(null, '', 16895);
  }

  _node(parent, name, mode) { const dir = (mode & 61440) === 16384; const x = { id: this.ids++, parent, name, mode, mtime: Date.now(), contents: dir ? {} : new Uint8Array(0), usedBytes: 0, stream_ops: this.stream, node_ops: this.ops }; if (parent) parent.contents[name] = x; return x; }
  isDir(m) { return (m & 61440) === 16384; }
  isFile(m) { return (m & 61440) === 32768; }
  lookupPath(p) { let x = this.top; for (const s of p.split('/').filter(Boolean)) { x = this.isDir(x.mode) ? x.contents[s] : undefined; if (!x) throw new ErrnoError(44); } return { node: x }; }
  _of(p) { return this.lookupPath(p).node; }
  _has(p) { try { return this._of(p); } catch (e) { return null; } }
  readdir(p) { const x = this._of(p); if (!this.isDir(x.mode)) throw new ErrnoError(54); return ['.', '..', ...Object.keys(x.contents)]; }
  lstat(p) { const x = this._of(p); return { mode: x.mode, mtime: new Date(x.mtime), size: this.isDir(x.mode) ? 4096 : x.usedBytes, ino: x.id }; }
  readFile(p) { const x = this._of(p); if (this.isDir(x.mode)) throw new ErrnoError(31); const out = new Uint8Array(x.usedBytes); x.stream_ops.read({ node: x }, out, 0, out.length, 0); return out; }
  writeFile(p, data) {
    const cut = p.lastIndexOf('/'), dir = this._of(p.slice(0, cut) || '/'), name = p.slice(cut + 1);
    let x = dir.contents[name];
    if (x && this.isDir(x.mode)) throw new ErrnoError(31);
    if (!x) x = this._node(dir, name, 33206); else x.node_ops.setattr(x, { size: 0 });
    x.stream_ops.write({ node: x }, typeof data === 'string' ? enc(data) : data, 0, typeof data === 'string' ? enc(data).length : data.length, 0);
    x.mtime = Date.now();
  }
  mkdirTree(p) { let x = this.top; for (const s of p.split('/').filter(Boolean)) { if (!this.isDir(x.mode)) throw new ErrnoError(54); x = x.contents[s] || this._node(x, s, 16895); } if (!this.isDir(x.mode)) throw new ErrnoError(20); }
  chmod() {}
  utime(p, a, t) { this._of(p).mtime = t; }
  unlink(p) { const x = this._of(p); if (this.isDir(x.mode)) throw new ErrnoError(31); delete x.parent.contents[x.name]; }
  rmdir(p) { const x = this._of(p); if (!this.isDir(x.mode)) throw new ErrnoError(54); if (Object.keys(x.contents).length) throw new ErrnoError(55); delete x.parent.contents[x.name]; }
  rename(from, to) {
    const x = this._of(from), cut = to.lastIndexOf('/'), dir = this._of(to.slice(0, cut) || '/'), name = to.slice(cut + 1), old = dir.contents[name];
    if (old && this.isDir(old.mode)) throw new ErrnoError(20);
    x.parent.node_ops.rename(x, dir, name);
    x.parent = dir;
  }
  text(p) { return dec(this.readFile(p)); }
  rm(p) { const x = this._of(p); if (this.isDir(x.mode)) { for (const k of Object.keys(x.contents)) this.rm(`${p}/${k}`); this.rmdir(p); } else this.unlink(p); }
  // every file and folder under a path, by its path from there; the files' texts
  all(root) { const out = {}; const walk = (d, at) => { for (const [k, x] of Object.entries(this._of(d).contents)) { const q = at ? `${at}/${k}` : k; if (this.isDir(x.mode)) { out[q] = null; walk(`${d}/${k}`, q); } else out[q] = this.text(`${d}/${k}`); } }; walk(root, ''); return out; }
}

/* ---- the disk: folders and files that other programs change too; the browser's handles go by the path --------------- */
class Disk {
  constructor({ fold = false, now = false } = {}) { this.fold = fold; this.real = now; this.top = { dir: new Map(), name: 'Work' }; this.t = Date.now() - 1e7; this.shut = null; this.pause = async () => {}; this.no = () => null; this.note = () => {}; }
  key(name) { return this.fold ? name.toLowerCase() : name; }
  now() { this.t = this.real ? Math.max(this.t + 1, Date.now()) : this.t + 1000; return this.t; }           // (never one time twice)
  find(p) { let x = this.top; for (const s of p.split('/').filter(Boolean)) { x = x.dir && x.dir.get(this.key(s)); if (!x) return null; } return x; }
  write(p, text) { const parts = p.split('/'), name = parts.pop(); let x = this.top; for (const s of parts) { let y = x.dir.get(this.key(s)); if (!y) { y = { dir: new Map(), name: s }; x.dir.set(this.key(s), y); } x = y; } const was = x.dir.get(this.key(name)); if (was) { was.data = enc(text); was.t = this.now(); } else x.dir.set(this.key(name), { name, data: enc(text), t: this.now() }); }
  text(p) { const x = this.find(p); return x && x.data ? dec(x.data) : null; }
  rm(p) { const cut = p.lastIndexOf('/'), d = this.find(p.slice(0, Math.max(0, cut))); if (d && d.dir) d.dir.delete(this.key(p.slice(cut + 1))); }
  mv(a, b) { const x = this.find(a), cut = b.lastIndexOf('/'), d = this.find(b.slice(0, Math.max(0, cut))); if (!x || !d || !d.dir) return false; this.rm(a); x.name = b.slice(cut + 1); d.dir.set(this.key(x.name), x); return true; }
  all() { const out = {}; const walk = (d, at) => { for (const x of d.dir.values()) { const q = at ? `${at}/${x.name}` : x.name; if (x.dir) { out[q] = null; walk(x, q); } else out[q] = dec(x.data); } }; walk(this.top, ''); return out; }
  handle(p = '', name = this.top.name) {
    const disk = this;
    const at = () => { if (disk.shut) throw err(disk.shut); const x = disk.find(p); if (!x) throw err('NotFoundError'); return x; };
    const child = (s) => (p ? `${p}/${s}` : s);
    const entry = (x) => (x.dir ? disk.handle(child(x.name), x.name) : disk.fileHandle(child(x.name), x.name));
    return {
      kind: 'directory', name,
      async* values() { if (disk.barred && disk.barred === p) throw err('NotReadableError'); const list = [...at().dir.values()]; for (const x of list) { await disk.pause(); yield entry(x); } },
      async queryPermission() { return disk.shut === 'NotAllowedError' ? 'prompt' : 'granted'; },
      async* keys() { for (const x of [...at().dir.values()]) yield x.name; },
      async getFileHandle(s, o = {}) { await disk.pause(); const x = at().dir.get(disk.key(s)); if (x && x.dir) throw err('TypeMismatchError'); if (!x) { if (!o.create) throw err('NotFoundError'); const no = disk.no(child(s)); if (no) throw no; at().dir.set(disk.key(s), { name: s, data: new Uint8Array(0), t: disk.now() }); } return disk.fileHandle(child(s), s); },
      async getDirectoryHandle(s, o = {}) { await disk.pause(); const x = at().dir.get(disk.key(s)); if (x && !x.dir) throw err('TypeMismatchError'); if (!x) { if (!o.create) throw err('NotFoundError'); at().dir.set(disk.key(s), { name: s, dir: new Map() }); } return disk.handle(child(s), s); },
      async removeEntry(s, o = {}) { const x = at().dir.get(disk.key(s)); if (!x) throw err('NotFoundError'); if (x.dir && x.dir.size && !o.recursive) throw err('InvalidModificationError'); at().dir.delete(disk.key(s)); disk.note('   page deletes there', child(s), x.data ? dec(x.data) : ''); await disk.pause(); },
    };
  }
  fileHandle(p, name) {
    const disk = this;
    const at = () => { if (disk.shut) throw err(disk.shut); const x = disk.find(p); if (!x || x.dir) throw err('NotFoundError'); return x; };
    return {
      kind: 'file', name,
      async getFile() { await disk.pause(); const x = at(), t = x.t, data = x.data; const sync = () => { const y = disk.find(p); if (!y || y.t !== t || !y.data) throw err('NotReadableError'); return data.slice().buffer; }; return { lastModified: t, size: data.length, sync, async arrayBuffer() { await disk.pause(); return sync(); } }; },
      async createWritable() { await disk.pause(); at(); const no = disk.no(p); if (no) throw no; let got = null; return { async write(d) { got = d.slice(); await disk.pause(); }, async close() { const x = at(); disk.note('   page writes there', p, dec(got), 'over', dec(x.data)); x.data = got; x.t = disk.now(); await disk.pause(); }, async abort() {} }; },
    };
  }
}

const files = new Map();
globalThis.FileReaderSync = class { readAsArrayBuffer(f) { const b = f.sync(); files.set('read', (files.get('read') || 0) + 1); return b; } };
globalThis.BroadcastChannel = undefined;

/* What files were: all of it kept, in memory. */
class Kept {
  constructor() { this.MOST_TEXT = 1e6; this.list = []; this.note = () => {}; this.pause = async () => {}; }
  wants(p, size, why) { return size <= (why === 'deleted' ? 2e7 : 1e6) && !/\.dat$/.test(p); }
  async add(items) { await this.pause(); for (const { path: p, entry, why } of items) { this.list.push([p, dec(entry.contents), why]); this.note('   version', p, dec(entry.contents), why); } await this.pause(); }
  async moved(pairs) { for (const [a, b] of pairs) for (const v of this.list) if (v[0] === a) v[0] = b; }
}

async function main() {
  const { DiskStore } = await import(path.join(__dirname, '..', 'js', 'pylab-store.mjs'));
  const R = '/disk/Work';

  const open = async (disk, more = {}) => {
    const FS = new MemFS(), told = { files: [], states: [], asked: [] }, versions = new Kept();
    const s = new DiskStore({ FS, root: R, handle: disk.handle(), versions, onChange: (d) => told.files.push(d), onState: (x, e) => { if (told.states[told.states.length - 1] !== x) told.states.push(x); if (e) told.error = e.message; }, onAsk: (p) => told.asked.push(p), ...more });
    const count = await s.load();
    return { FS, s, told, versions, count };
  };
  const quiet = async (s) => { for (let i = 0; i < 60; i++) { await wait(4); const d = await s.look(); if (!s.again && !s.timer && d && !d.got.length && !d.gone.length && !d.sent.length && !d.dropped.length) return true; clearTimeout(s.timer); s.timer = 0; s.due = Infinity; } return false; };

  /* ---- opened ---- */
  {
    const d = new Disk();
    d.write('a.m', 'x = 1;'); d.write('sub/b.m', 'y = 2;'); d.write('big.dat', 'z'.repeat(5000)); d.write('.git/config', 'secret'); d.write('node_modules/p/i.js', 'js'); d.write('~$sheet.xlsx', 'lock'); d.write('empty.txt', '');
    const apart = 'mätdata.txt'.normalize('NFD');             // (the letter and its dots by themselves, as some disks have it)
    d.write(apart, 'åäö');
    files.clear();
    const { FS, s, count } = await open(d);
    check('opened: its files and folders are here, not those of other programs’ making', [Object.keys(FS._of(R).contents).sort(), count], [['a.m', 'big.dat', 'empty.txt', 'mätdata.txt', 'sub'], { files: 5, folders: 1 }]);
    check('opened: no file has been read', files.get('read') || 0, 0);
    check('opened: ... and each has its size and time all the same', [FS.lstat(`${R}/big.dat`).size, FS.lstat(`${R}/a.m`).mtime.getTime() === d.find('a.m').t], [5000, true]);
    check('opened: a file read has its bytes', [FS.text(`${R}/a.m`), FS.text(`${R}/a.m`), files.get('read')], ['x = 1;', 'x = 1;', 1]);
    check('opened: a name is the same however its letters are put together', FS.text(`${R}/mätdata.txt`), 'åäö');
    const r = await s.sync();
    check('opened: nothing is written by that', [r.sent, r.dropped, d.all()['a.m']], [[], [], 'x = 1;']);
    FS.writeFile(`${R}/mätdata.txt`, 'ÅÄÖ');
    await s.settle();
    check('opened: ... and is written to the file it came from', [d.text(apart), [...d.find('').dir.keys()].filter((k) => k.normalize('NFC') === 'mätdata.txt').length], ['ÅÄÖ', 1]);
    s.close();
  }

  /* ---- changed here ---- */
  {
    const d = new Disk();
    d.write('a.m', 'one'); d.write('b.m', 'bee'); d.write('sub/c.m', 'sea'); d.write('.DS_Store', 'mac'); d.write('sub/.DS_Store', 'mac');
    const { FS, s, versions, told } = await open(d);
    FS.writeFile(`${R}/a.m`, 'two');
    FS.writeFile(`${R}/new.m`, 'new');
    FS.mkdirTree(`${R}/made/deep`);
    FS.writeFile(`${R}/made/deep/d.m`, 'dee');
    await s.settle(`${R}/a.m`);
    check('here: written, made, and folders with it', d.all(), { 'a.m': 'two', 'b.m': 'bee', sub: null, 'sub/c.m': 'sea', 'sub/.DS_Store': 'mac', '.DS_Store': 'mac', 'made': null, 'made/deep': null, 'made/deep/d.m': 'dee', 'new.m': 'new' });
    check('here: what the text was is kept', versions.list, [[`${R}/a.m`, 'one', 'changed']]);
    check('here: it is told that it is being written, and that it is there', told.states, ['writing', 'kept']);
    // the same text again: nothing is written
    const t = d.find('b.m').t;
    FS.writeFile(`${R}/b.m`, 'bee');
    await s.settle();
    check('here: a file written with the same text is left as it is', [d.find('b.m').t === t, versions.list.length], [true, 1]);
    // renamed, unread; then the old name used again for something else
    FS.rename(`${R}/sub/c.m`, `${R}/sub/e.m`);
    FS.writeFile(`${R}/sub/c.m`, 'another');
    await s.settle();
    check('here: renamed, and its old name used again', [d.text('sub/e.m'), d.text('sub/c.m')], ['sea', 'another']);
    // moved out of the folder, unread: its bytes come along before it goes from the disk
    d.write('out.m', 'outside');
    await s.look();
    FS.mkdirTree('/home/user');
    FS.rename(`${R}/out.m`, '/home/user/out.m');
    await s.settle();
    check('here: moved out of the folder: gone there, and its bytes are here', [d.text('out.m'), FS.text('/home/user/out.m')], [null, 'outside']);
    // deleted, and a folder with what the system has put in it
    FS.rm(`${R}/a.m`);
    FS.rm(`${R}/sub`);
    await s.settle();
    check('here: deleted: gone there, the folder too, and kept among the versions', [d.find('a.m'), d.find('sub'), versions.list.filter((v) => v[2] === 'deleted').map((v) => v[1]).sort()], [null, null, ['another', 'outside', 'sea', 'two']]);
    s.close();
  }

  /* ---- changed there ---- */
  {
    const d = new Disk();
    d.write('a.m', 'one'); d.write('b.m', 'bee'); d.write('f/c.m', 'sea');
    const { FS, s, told, versions } = await open(d);
    FS.text(`${R}/b.m`);
    d.write('a.m', 'uno'); d.rm('b.m'); d.write('g/n.m', 'new'); d.rm('f');
    let r = await s.look();
    check('there: changed, deleted and made: here too', [FS.all(R), r.got.sort(), r.gone.sort()], [{ 'a.m': 'uno', g: null, 'g/n.m': 'new' }, [`${R}/a.m`, `${R}/g`, `${R}/g/n.m`], [`${R}/b.m`, `${R}/f`, `${R}/f/c.m`]]);
    check('there: a text read here and deleted there is among the versions', versions.list, [[`${R}/b.m`, 'bee', 'deleted']]);
    check('there: ... and the page is told', told.files.length, 1);
    // a text that was read or written here, and written over there: what it was is kept, once
    FS.text(`${R}/a.m`); FS.text(`${R}/g/n.m`);
    versions.list = [];
    d.write('a.m', 'tre, four'); d.write('g/n.m', 'neu');
    await s.look();
    check('there: a text read here and written over there is among the versions', [FS.text(`${R}/a.m`), versions.list.sort()], ['tre, four', [[`${R}/a.m`, 'uno', 'changed'], [`${R}/g/n.m`, 'new', 'changed']]]);
    versions.list = [];
    d.write('g/n.m', 'neuer');
    await s.look();
    check('there: ... of one that was not read here nothing is known', versions.list, []);
    d.write('a.m', 'tre, four');
    r = await s.look();
    check('there: ... and one written again with the same text has no version', [r.got, versions.list], [[`${R}/a.m`], []]);
    d.write('a.m', 'uno');
    await s.look();
    FS.text(`${R}/a.m`);
    versions.list = [];
    // changed there without a look: a sync of what is here does not take it for its own
    d.write('a.m', 'dos');
    FS.writeFile(`${R}/z.m`, 'zed');
    await s.sync();
    check('there: a sync without a look leaves the others alone', [d.text('a.m'), d.text('z.m'), FS.text(`${R}/a.m`)], ['dos', 'zed', 'uno']);
    // told by the browser: only that path
    s._told([{ type: 'modified', relativePathComponents: ['a.m'], changedHandle: { kind: 'file' } }]);
    clearTimeout(s.timer); s.timer = 0;
    r = await s.sync();
    check('there: told of by the browser: that one is looked at', [FS.text(`${R}/a.m`), r.got], ['dos', [`${R}/a.m`]]);
    // changed there after the look, read here for the first time: an error of reading, then the new one
    d.write('late.m', 'early');
    await s.look();
    d.write('late.m', 'later');
    let e = null;
    try { FS.text(`${R}/late.m`); } catch (x) { e = x.errno; }
    clearTimeout(s.timer); s.timer = 0;
    await s.sync();
    check('there: a file changed since the look cannot be read as it was, and is read as it is after the next', [e, FS.text(`${R}/late.m`)], [29, 'later']);
    s.close();
  }

  /* ---- changed on both sides ---- */
  {
    const d = new Disk({ now: true });
    d.write('a.m', 'one'); d.write('b.m', 'bee'); d.write('c.m', 'sea'); d.write('d.m', 'dee'); d.write('e.m', 'same');
    const { FS, s, versions } = await open(d);
    d.write('a.m', 'there'); await wait(5); FS.writeFile(`${R}/a.m`, 'here');
    FS.writeFile(`${R}/b.m`, 'here'); await wait(5); d.write('b.m', 'there');
    FS.rm(`${R}/c.m`); d.write('c.m', 'changed there');
    d.rm('d.m'); FS.writeFile(`${R}/d.m`, 'changed here');
    d.write('e.m', 'alike'); FS.writeFile(`${R}/e.m`, 'alike');
    const r = await s.look();
    const all = [['a.m', 'here'], ['b.m', 'there'], ['c.m', 'changed there'], ['d.m', 'changed here'], ['e.m', 'alike']];
    check('both: the later one stands', [Object.entries(FS.all(R)).sort(), Object.entries(d.all()).sort()], [all, all]);
    check('both: the other is among the versions, and it is told', [versions.list.sort(), r.clashes.sort()], [[[`${R}/a.m`, 'there', 'clash'], [`${R}/b.m`, 'here', 'clash']], [`${R}/a.m`, `${R}/b.m`]]);
    s.close();
  }

  /* ---- what is left alone ---- */
  {
    const d = new Disk();
    d.write('a.m', 'one'); d.write('p/.git/config', 'secret'); d.write('p/x.m', 'ex');
    const { FS, s } = await open(d);
    FS.writeFile(`${R}/.notes`, 'mine');
    FS.rm(`${R}/p`);
    await s.settle();
    check('alone: a file whose name begins with a dot is not written there', d.find('.notes'), null);
    check('alone: a folder that holds what is left alone stays', [d.text('p/.git/config'), d.text('p/x.m')], ['secret', null]);
    s.close();
  }

  /* ---- a disk that does not tell a from A ---- */
  {
    const d = new Disk({ fold: true });
    d.write('Model.m', 'one'); d.write('other.m', 'two');
    const { FS, s, told } = await open(d);
    FS.rename(`${R}/Model.m`, `${R}/model.m`);
    await s.settle();
    check('case: a new case for a name: the file is there, by its new name', d.all(), { 'other.m': 'two', 'model.m': 'one' });
    FS.writeFile(`${R}/Other.m`, 'beside');
    let why = '';
    try { await s.settle(`${R}/Other.m`); } catch (e) { why = e.message; }
    check('case: a file that differs in case only is not written over the other, and it is said', [d.all(), why, FS.text(`${R}/Other.m`), told.files.pop().refused.length], [{ 'other.m': 'two', 'model.m': 'one' }, 'on this disk it cannot be beside other.m', 'beside', 1]);
    await s.look();
    check('case: ... and both stay here', Object.keys(FS.all(R)).sort(), ['Other.m', 'model.m', 'other.m']);
    FS.unlink(`${R}/other.m`);
    await s.settle(`${R}/Other.m`);
    check('case: ... until the other is gone: then it is written', [d.all(), s.refused.size], [{ 'model.m': 'one', 'Other.m': 'beside' }, 0]);
    // folders: another case for one, with all that is in it; and one beside another
    d.write('Dir/a.m', 'in it'); d.write('Dir/Sub/b.m', 'below'); d.write('Dir/.DS_Store', 'mac');
    await s.look();
    FS.rename(`${R}/Dir`, `${R}/dir`);
    await s.settle(`${R}/dir`);
    check('case: a folder in another case: it and its files are there', Object.entries(d.all()).sort(), [['Other.m', 'beside'], ['dir', null], ['dir/Sub', null], ['dir/Sub/b.m', 'below'], ['dir/a.m', 'in it'], ['model.m', 'one']]);
    FS.mkdirTree(`${R}/DIR`);
    FS.writeFile(`${R}/DIR/c.m`, 'see');
    why = '';
    try { await s.settle(`${R}/DIR/c.m`); } catch (e) { why = e.message; }
    check('case: a folder beside one that differs in case only: said, also of a file in it', [why, d.find('dir/c.m'), Object.keys(FS.all(R)).length], ['on this disk it cannot be beside dir', null, 8]);
    const r = await s.look();
    check('case: ... once', [r.sent, r.refused, s.again], [[], [], false]);
    s.close();
    const e = new Disk();
    e.write('a.m', 'small');
    const two = await open(e);
    two.FS.writeFile(`${R}/A.m`, 'large');
    await two.s.settle(`${R}/A.m`);
    check('case: on a disk that tells them apart both are there', e.all(), { 'a.m': 'small', 'A.m': 'large' });
    two.s.close();
  }

  /* ---- many deleted at once ---- */
  {
    const d = new Disk();
    for (let i = 0; i < 14; i++) d.write(`r/f${i}.m`, `text ${i}`);
    d.write('one.m', '1');
    const { FS, s, told, versions } = await open(d);
    FS.rm(`${R}/r`);
    FS.rm(`${R}/one.m`);
    await s.settle();
    check('many: a program has deleted many files: they are asked about, and still there', [told.asked.length, told.asked[0].length, Object.keys(d.all()).length], [1, 15, 16]);
    await s.look();
    check('many: ... once', [told.asked.length, Object.keys(FS.all(R)).length], [1, 0]);
    await s.answer(false);
    check('many: they are to stay: all of them are back', [Object.keys(FS.all(R)).length, FS.text(`${R}/r/f7.m`), Object.keys(d.all()).length], [16, 'text 7', 16]);
    FS.rm(`${R}/r`);
    await s.settle();
    await s.answer(true);
    check('many: they are to go: they are gone, and among the versions', [told.asked.length, d.all(), versions.list.filter((v) => v[2] === 'deleted').length], [2, { 'one.m': '1' }, 14]);
    for (let i = 0; i < 14; i++) d.write(`q/f${i}.m`, `more ${i}`);
    await s.look();
    s.allow(`${R}/q`);
    FS.rm(`${R}/q`);
    await s.settle();
    check('many: deleted by the person in the desktop: not asked again', [told.asked.length, d.find('q')], [2, null]);
    for (let i = 0; i < 14; i++) d.write(`m/f${i}.m`, `moved ${i}`);
    await s.look();
    FS.rename(`${R}/m`, `${R}/n`);
    await s.settle();
    check('many: a folder renamed is no deletion', [told.asked.length, d.find('m'), d.text('n/f3.m')], [2, null, 'moved 3']);
    FS.rm(R);
    await s.settle();
    check('many: the whole folder deleted by a program: asked too, and there again', [told.asked.length, told.asked[2].length, Object.keys(FS.all(R)).length, d.text('n/f3.m')], [3, 15, 0, 'moved 3']);
    await s.answer(false);
    check('many: ... with all of its files', [FS.text(`${R}/n/f3.m`), FS.text(`${R}/one.m`), s.unsent()], ['moved 3', '1', []]);
    s.close();
  }

  /* ---- a disk that takes its time ---- */
  {
    const d = new Disk();
    for (let i = 0; i < 150; i++) d.write(`f${i}.m`, `text ${i}`);
    const { FS, s, told } = await open(d);
    d.pause = () => wait(12);
    const looks = s.look();
    await wait(400);
    check('slow: all is looked at, and nothing was changed here: nothing is told', [!!s.busy, told.states], [true, []]);
    FS.writeFile(`${R}/result.txt`, '42');
    s.soon(0);
    await wait(400);
    check('slow: a program writes a file meanwhile: it is told that it is on its way', [!!s.busy, told.states, d.text('result.txt')], [true, ['writing'], null]);
    let first = null;
    s.onState = (x) => { if (first === null && x !== 'writing') first = [x, d.text('result.txt')]; };
    await looks;
    d.pause = async () => {};
    for (let i = 0; i < 200 && !first; i++) await wait(10);
    check('slow: ... until it is there', first, ['kept', '42']);
    d.pause = () => wait(12);
    const more = s.look();
    FS.rm(R);
    await wait(400);
    d.pause = async () => {};
    await more;
    await s.settle();
    check('slow: the folder itself deleted by a program meanwhile: nothing breaks, and it is asked about', [told.asked.length, told.asked[0] && told.asked[0].length, Object.keys(d.all()).length], [1, 151, 151]);
    s.close();
  }

  /* ---- a program that is to run, while the disk is looked at ---- */
  {
    const d = new Disk();
    d.write('first.m', 'old');
    for (let i = 0; i < 40; i++) d.write(`sub/g${i}.m`, `text ${i}`);
    const { FS, s } = await open(d);
    let k = 0, go = null, there = null;
    const text = () => { try { return FS.text(`${R}/first.m`); } catch (e) { return `cannot be read: ${e.message}`; } };
    // (a look that stands still in the middle of the folder, long past the first file, until it is let go on)
    const stopped = () => { k = 0; const gate = new Promise((r) => { go = r; }); there = new Promise((r) => { d.pause = async () => { k += 1; if (k === 20) { r(); await gate; } }; }); };
    stopped();
    let looks = s.look();
    await there;
    d.write('first.m', 'new');
    looks = Promise.all([looks, s.look()]);
    let ready = s.looked().then(text);
    await wait(20);
    go();
    check('run: changed while the disk was looked at, and asked for again: here before a program runs', await ready, 'new');
    await looks;
    stopped();
    looks = s.look();
    await there;
    d.write('first.m', 'newer');
    s._told([{ type: 'modified', changedHandle: { kind: 'file' }, relativePathComponents: ['first.m'] }]);
    ready = s.looked().then(text);
    go();
    check('run: ... told of by the browser meanwhile: the same', await ready, 'newer');
    await looks;
    d.pause = async () => {};
    for (let i = 0; i < 200 && (s.busy || s.timer); i++) await wait(10);
    d.write('first.m', 'newest');
    s.stale = true;
    s.soon(0);
    await wait(60);
    const before = text();
    await s.looked();
    check('run: ... a look that is due when there is time: not at once, but before a program runs', [before, text(), s.unseen], ['newer', 'newest', false]);
    for (let i = 0; i < 200 && (s.busy || s.timer); i++) await wait(10);
    const asked = s.looked();
    check('run: nothing to be looked at: nothing is waited for', [s.unseen, !!s.busy], [false, false]);
    await asked;
    d.shut = 'NotFoundError';
    await s.look().catch(() => {});
    let tries = 0;
    s.onState = () => { tries += 1; };
    check('run: a disk that is gone holds no program up, and is asked once', [await Promise.race([s.looked().then(() => 'runs'), wait(2000).then(() => 'waits')]), tries], ['runs', 1]);
    d.shut = null;
    s.close();
  }

  /* ---- the disk will not ---- */
  {
    const d = new Disk();
    d.write('a.m', 'one'); d.write('b.m', 'two');
    const { FS, s, told } = await open(d);
    d.no = (p) => (/bad/.test(p) ? new TypeError('Name is not allowed.') : null);
    FS.writeFile(`${R}/bad:name.m`, 'x');
    FS.writeFile(`${R}/a.m`, 'uno');
    let why = '';
    try { await s.settle(`${R}/bad:name.m`); } catch (e) { why = e.message; }
    check('refused: a name the disk will not have: said, and the others are written', [why, d.text('a.m'), FS.text(`${R}/bad:name.m`)], ['nothing can have that name there', 'uno', 'x']);
    const before = told.files.length;
    await s.look();
    check('refused: ... said once', told.files.length, before);
    // the permission is gone: nothing is lost here, and it is tried again
    d.shut = 'NotAllowedError';
    FS.writeFile(`${R}/a.m`, 'dos');
    FS.rm(`${R}/b.m`);
    let e = null;
    try { await s.settle(); } catch (x) { e = x.name; }
    check('closed: the disk is not to be had: it is told', [e, told.states[told.states.length - 1]], ['NotAllowedError', 'closed']);
    d.shut = null;
    await s.look();
    check('closed: ... and once it is, all is as here', [d.text('a.m'), d.text('b.m')], ['dos', null]);
    // the folder itself gone: nothing here is deleted for it
    d.shut = 'NotFoundError';
    try { await s.look(); } catch (x) { e = x.name; }
    check('closed: the folder gone from the disk: what is here stays', [e, FS.all(R)['a.m']], ['NotFoundError', 'dos']);
    d.shut = null;
    // a folder in it that cannot be read for a while; and one file that is shut to the page
    d.write('in/x.m', 'ex');
    await s.look();
    d.barred = 'in';
    d.write('c.m', 'see');
    let r = await s.look();
    check('closed: a folder in it cannot be read now: what is known of it stays, and the rest goes on', [FS._has(`${R}/in/x.m`) !== null, r.gone, r.got], [true, [], [`${R}/c.m`]]);
    d.barred = '';
    r = await s.look();
    check('closed: ... and it is as before after that', [FS.text(`${R}/in/x.m`), r.got, r.gone], ['ex', [], []]);
    d.no = (p) => (p === 'c.m' ? err('NotAllowedError') : null);
    FS.writeFile(`${R}/c.m`, 'sea');
    FS.writeFile(`${R}/e.m`, 'he');
    r = await s.look();
    check('closed: one file is shut to the page: said, and the others are written', [r.refused, d.text('e.m'), d.text('c.m')], [[[`${R}/c.m`, 'the browser does not let the page into it']], 'he', 'see']);
    d.no = (p) => (p === 'a.m' ? err('QuotaExceededError') : null);
    FS.writeFile(`${R}/a.m`, 'tres');
    try { await s.settle(); } catch (x) { e = x.name; }
    d.no = () => null;
    await s.look();
    check('full: a full disk: the text is written once there is room', [e, d.text('a.m')], ['QuotaExceededError', 'tres']);
    // too many files
    const big = new Disk();
    for (let i = 0; i < 40; i++) big.write(`f${i}.m`, 'x');
    const st = new DiskStore({ FS: new MemFS(), root: R, handle: big.handle() });
    st.MOST = 30;
    let much = '';
    try { await st.load(); } catch (x) { much = x.message; }
    check('many: a folder with too many files is not opened', much, 'it holds more than 30 files');
    s.close();
  }

  /* ---- at random ---- */
  let seed = Number(process.argv[2]) || 20261225;
  const rnd = (k) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * k); };
  for (const fold of [false, true]) {
    let bad = '', steps = 0, clashes = 0, taken = 0;
    for (let round = 0; round < 60 && !bad; round++) {
      const from = seed, d = new Disk({ fold, now: true });
      const names = fold ? ['a.m', 'A.m', 'b.m', 'd/e.m', 'D/e.m', 'd/f.m'] : ['a.m', 'b.m', 'c.m', 'd/e.m', 'd/f.m', 'd/g/h.m', 'i/j.m'];
      let made = 0;
      const texts = [], known = new Set();
      const fresh = (who) => { const t = `${who}${round}-${made++}`; texts.push(t); return t; };
      for (const p of names) if (rnd(2)) { if (d.text(p) !== null) known.add(d.text(p)); d.write(p, fresh('s')); }
      const trail = [], began = performance.now(), note = (...a) => trail.push(`${(performance.now() - began).toFixed(2).padStart(8)} ${a.join(' ')}`);
      note('there', JSON.stringify(d.all()));
      const { FS, s, versions } = await open(d, { onChange: (x) => { clashes += x.clashes.length; taken += x.got.length; note('   page told', JSON.stringify(x)); } });
      d.note = versions.note = note;
      d.pause = versions.pause = async () => { if (rnd(3) === 0) await tick(); };
      const here = (p) => { const x = FS._has(`${R}/${p}`); return x && !FS.isDir(x.mode) ? x : null; };
      const see = (t) => { if (t !== null) known.add(t); };
      const seeThere = (t) => { if (t !== null && !t.startsWith('h')) known.add(t); };         // (a text written here is kept, whatever is done to it there)
      const lazyText = (p) => { try { return FS.text(`${R}/${p}`); } catch (e) { return null; } };
      const inFolder = (p) => names.filter((q) => q.startsWith(`${p}/`));
      for (let k = 0; k < 40 && !bad; k++) {
        steps += 1;
        const p = names[rnd(names.length)], q = names[rnd(names.length)], what = rnd(16);
        try {
          if (what < 4) { if (here(p)) see(lazyText(p)); FS.mkdirTree(`${R}/${p}`.replace(/\/[^/]*$/, '')); const t = fresh('h'); note('here writes', p, t); FS.writeFile(`${R}/${p}`, t); }
          else if (what < 6) { if (here(p)) { see(lazyText(p)); note('here deletes', p, lazyText(p)); FS.unlink(`${R}/${p}`); } }
          else if (what === 6) { if (here(p) && p !== q && FS._has(`${R}/${q}`.replace(/\/[^/]*$/, ''))) { if (here(q)) see(lazyText(q)); note('here renames', p, q, lazyText(p)); FS.rename(`${R}/${p}`, `${R}/${q}`); } }
          else if (what === 7) { if (FS._has(`${R}/d`)) { for (const x of inFolder('d')) if (here(x)) { see(lazyText(x)); note('here deletes', x, lazyText(x)); } FS.rm(`${R}/d`); } }
          else if (what === 8) lazyText(p);
          else if (what < 12) { seeThere(d.text(p)); if (!(d.find(p) || {}).dir) { const t = fresh('d'); note('there writes', p, t, 'over', d.text(p)); d.write(p, t); } }
          else if (what < 14) { seeThere(d.text(p)); if ((d.find(p) || {}).data) { note('there deletes', p, d.text(p)); d.rm(p); } }
          else if (what === 14) { const y = d.find(q); if ((d.find(p) || {}).data && !(fold && p.toLowerCase() === q.toLowerCase()) && !(y && y.dir) && p !== q) { const t = d.text(q); if (d.find(q.replace(/\/?[^/]*$/, ''))) seeThere(t); note('there moves', p, q, d.text(p), 'over', t); d.mv(p, q); } }
        } catch (e) { if (!e.errno) bad = `round ${round} (seed ${from}), step ${k}: ${e.stack}`; }
        const z = rnd(6);
        if (z < 2) note(z ? 'looks' : 'syncs', s.busy ? '(one is under way)' : '');
        if (z === 0) s.sync().catch((e) => { bad = `round ${round} (seed ${from}): ${e.stack}`; });
        else if (z === 1) s.look().catch((e) => { bad = `round ${round} (seed ${from}): ${e.stack}`; });
        if (rnd(4) === 0) await tick();
        if (rnd(12) === 0) await wait(rnd(5));
      }
      if (bad) break;
      if (s.asking) await s.answer(true);
      if (!(await quiet(s))) { bad = `round ${round} (seed ${from}): it never comes to rest`; break; }
      const a = FS.all(R), b = d.all();
      const no = new Set([...s.refused.keys()].map((p) => p.slice(R.length + 1)));
      const norm = (o, but) => JSON.stringify(Object.keys(o).filter((p) => !but.has(p) && !(fold && o[p] === null)).sort().map((p) => [fold ? p.toLowerCase() : p, o[p]]));
      // (a file renamed here to a name that the disk will not have stays there under its old one)
      const mine = s._local(), held = new Set([...s.base].filter(([p, x]) => !x.dir && !mine.has(p) && [...mine].some(([q, l]) => l.ino === x.ino && s.refused.has(q))).map(([p]) => p.slice(R.length + 1)));
      if (norm(a, no) !== norm(b, held)) bad = `round ${round} (seed ${from}): not alike: here ${JSON.stringify(a)}, there ${JSON.stringify(b)}, refused ${[...no]}`;
      const now = new Set([...Object.values(a), ...Object.values(b)]), old = new Set(versions.list.map((v) => v[1]));
      const lost = texts.filter((t) => !now.has(t) && !known.has(t) && !old.has(t));
      if (!bad && lost.length) bad = `round ${round} (seed ${from}): lost ${lost.join(', ')}; here ${JSON.stringify(a)}, there ${JSON.stringify(b)}`;
      if (bad && process.env.TRAIL) console.log(trail.join('\n'));
      s.close();
    }
    check(`random${fold ? ', a disk that does not tell a from A' : ''}: both sides alike in the end, and nothing lost`, bad, '');
    check(`random: ... with something to do (${steps} steps, ${taken} taken in, ${clashes} changed on both sides)`, steps > 2000 && taken > 100 && clashes > 10);
  }

  console.log(`\n${n - failed.length} of ${n} checks passed`);
  if (failed.length) console.log(`failed:\n  ${failed.join('\n  ')}`);
  process.exitCode = failed.length ? 1 : 0;
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
