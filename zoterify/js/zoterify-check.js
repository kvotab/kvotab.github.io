/* ==========================================================================
   ZOTERIFY.HTML: THE SAVED DOCUMENT, READ BACK

   Before a document is given out it is opened again from its own bytes,
   beside the original's, and held to what the page promises of it:

     - with the page's changes rejected it is the original again: every
       paragraph, every character with its formatting, every table and mark,
       and other people's changes as they were;
     - with them accepted it reads as the original does, word for word;
     - the citations meant are there, each a Zotero field that can be read,
       with its items, the places and the words that stand with them, and its
       text; those that were there before still are;
     - every comment has its place and every change an id of its own;
     - the parts of the file the page has no business with are the same,
       byte for byte.

   It reads the file by itself. What a part is with the changes rejected is
   worked out here (spell), and what the package holds from the zip file's
   directory (zoterify-file.js), so that a mistake of the writer's is not
   made twice. Only the citations are read as the writer reads them.

     ZFCheck.check(job, JSZip) -> { faults, facts }

   A fault is a clause, "the part word/media/image1.png has changed": with
   none, the document is as promised. `facts` says how much was looked at.

   Needs DOMParser: the browser. Tried in zoterify/tests/test-copy.py, on
   files with a fault put into them.
   ========================================================================== */
(function (root) {
  'use strict';

  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const is = (el, local) => el.localName === local && el.namespaceURI === W;
  const kids = (el) => { const all = []; for (let c = el.firstElementChild; c; c = c.nextElementSibling) all.push(c); return all; };
  const val = (el, name) => el.getAttributeNS(W, name);
  const parse = (text) => new DOMParser().parseFromString(text, 'application/xml');

  /* ---------------------------------------------------------------------
     A part spelled out
     --------------------------------------------------------------------- */
  // What may stand in pieces where it was whole: Word reads neighbours that are alike as one.
  const PIECES = new Set(['ins', 'hyperlink', 'smartTag', 'customXml', 'dir', 'bdo']);
  const CHANGES = new Set(['ins', 'del', 'moveFrom', 'moveTo', 'rPrChange', 'pPrChange']);

  /** An element with all that is in it, as a string; the ids of changes, which are given anew, left out. */
  function whole(el) {
    let inside = '';
    for (let n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 1) inside += whole(n); else if (n.nodeType === 3 && n.data.trim()) inside += n.data;
    return `<${tag(el)}>${inside}</>`;
  }
  function tag(el) {
    const name = el.namespaceURI === W ? el.localName : `${el.namespaceURI} ${el.localName}`;
    if (!el.hasAttributes()) return name;
    const own = CHANGES.has(el.localName) && el.namespaceURI === W;
    const attrs = Array.from(el.attributes).filter((a) => a.prefix !== 'xmlns' && a.name !== 'xmlns' && !(own && a.localName === 'id'))
      .map((a) => `${a.namespaceURI === W ? '' : a.namespaceURI || ''} ${a.localName}=${a.value}`).sort();
    return attrs.length ? `${name} ${attrs.join(' ')}` : name;
  }

  /**
   * A part as strings: `frame`, all that is outside its paragraphs, and
   * `paras`, a string for each paragraph in the order they stand, a drawing
   * or a text box in it as it is. Runs of one look are one, wherever they
   * are cut. What was changed under an id of `since` or later
   * is taken back: what was put in is left out, what was taken out is there.
   * `pieces` are ids that are later and not the page's: a change of somebody
   * else's that was cut in two gets one for its other piece.
   */
  function spell(doc, since, pieces) {
    const paras = [];
    const frame = [];
    const ours = (el) => { const id = Number(val(el, 'id') || NaN); return id >= since && id < 2e9 && !pieces.has(id); };

    function paragraph(p) {
      const out = []; // strings, and { look, text } for the text of runs
      /** A run's text and what else is in it; `back`: it is in a deletion that is taken back. */
      function run(r, back) {
        const props = kids(r).find((c) => is(c, 'rPr'));
        const look = props ? whole(props) : '';
        for (const c of kids(r)) {
          if (c === props || (is(c, 'commentReference') && ours(c))) continue;
          const text = is(c, 't') || (back && is(c, 'delText')) ? c.textContent
            : is(c, 'instrText') || (back && is(c, 'delInstrText')) ? `\u0001${c.textContent}\u0002`
              : `\u0003${whole(c)}\u0004`;
          const last = out[out.length - 1];
          if (last && last.look === look) last.text += text; else out.push({ look, text });
        }
      }
      function walk(el, back, but) {
        for (const c of kids(el)) {
          if (but.includes(c)) continue;
          if (is(c, 'r')) { run(c, back); continue; }
          if (c.namespaceURI === W && ours(c)) {
            if (is(c, 'ins') || is(c, 'commentRangeStart') || is(c, 'commentRangeEnd')) continue;
            if (is(c, 'del')) { walk(c, true, []); continue; }
          }
          if (!c.getElementsByTagNameNS(W, 'r').length) { if (!(PIECES.has(c.localName) && c.namespaceURI === W)) out.push(whole(c)); continue; }
          const joins = c.namespaceURI === W && PIECES.has(c.localName);
          const props = joins ? kids(c).filter((k) => /Pr$/u.test(k.localName)) : [];
          const open = `<${tag(c)}${props.map(whole).join('')}>`;
          // Another piece of what has just ended goes on with it.
          if (joins && out[out.length - 1] === `</${open}`) out.pop(); else out.push(open);
          walk(c, back, props);
          if (joins && out[out.length - 1] === open) out.pop(); // nothing in it
          else out.push(`</${open}`);
        }
      }
      walk(p, false, []);
      paras.push(out.map((o) => (typeof o === 'string' ? o : `[${o.look}]${o.text}`)).join('\n'));
    }
    /** What is outside paragraphs: tables, sections, notes, with a number where a paragraph stands. */
    function block(el) {
      for (const c of kids(el)) {
        if (is(c, 'p')) { frame.push(`P${paras.length}`); paragraph(c); continue; }
        if (!c.getElementsByTagNameNS(W, 'p').length) { frame.push(whole(c)); continue; }
        frame.push(`<${tag(c)}>`);
        block(c);
        frame.push('</>');
      }
    }
    frame.push(`<${tag(doc.documentElement)}>`);
    block(doc.documentElement);
    return { frame: frame.join('\n'), paras };
  }

  /** Whether all of `before`'s children are in `after`, in their order and as they were. */
  function hasAll(before, after, but) {
    const [old, now] = [before, after].map((doc) => kids(doc.documentElement).filter((c) => !but(c)).map(whole));
    let at = 0;
    for (const s of now) if (at < old.length && s === old[at]) at++;
    return at === old.length;
  }

  /* ---------------------------------------------------------------------
     The check
     --------------------------------------------------------------------- */
  const flat = (s) => s.replace(/[\t\n]/gu, ' ').replace(/\ufffc/gu, '');

  /**
   * job: { original, saved }  the bytes of the two
   *      { parts, since, pieces }   what was edited: ZFDocx.edits
   *      { result }           what was written: ZFDocx.writeCitations
   *      { track, recode }    how
   */
  async function check(job, JSZip) {
    const faults = [];
    const facts = { paragraphs: 0, citations: job.result.written.length, others: 0, comments: 0 };
    const fault = (what) => { if (!faults.includes(what)) faults.push(what); };

    let before;
    let after;
    try {
      before = await ZFDocx.open(job.original, JSZip);
      after = await ZFDocx.open(job.saved, JSZip);
    } catch (e) {
      return { faults: [`it cannot be opened again (${e.message})`], facts };
    }
    await sameFiles(job, before, after, fault, facts);

    const docOf = async (pkg, path) => {
      if (pkg.parts.has(path)) return pkg.parts.get(path).doc;
      const f = pkg.zip.file(path);
      return f ? parse(await ZFDocx.partText(f)) : null;
    };
    const both = (path) => Promise.all([before, after].map((pkg) => docOf(pkg, path)));
    const read = [before, after].map((pkg) => ZFDocx.analyse(pkg, { recode: {} }));
    sameText(job, read, fault, facts);

    // The parts with text, with the changes taken back.
    const touched = new Set(job.result.written.map((w) => w.group.para));
    for (const [path, story] of [[before.mainPath, 'body'], [before.footnotesPath, 'footnote'], [before.endnotesPath, 'endnote']]) {
      if (!path || !job.parts.includes(path)) continue;
      const [old, now] = await both(path);
      const [a, b] = [spell(old, Infinity, job.pieces), spell(now, job.since, job.pieces)];
      if (a.frame !== b.frame || a.paras.length !== b.paras.length) { fault(`what stands around the paragraphs of ${path} is not what it was`); continue; }
      const changed = a.paras.filter((s, k) => s !== b.paras[k]).length;
      // Changes that are not tracked cannot be taken back: the paragraphs they are in differ, and no others.
      const may = job.track ? 0 : [...touched].filter((k) => read[0].models[k] && read[0].models[k].story === story).length;
      if (changed > may) fault(job.track ? 'with the changes rejected it is not the original again' : 'a paragraph without a citation has changed');
    }

    // The others that were edited: all that was in them still is.
    for (const path of job.parts) {
      if ([before.mainPath, before.footnotesPath, before.endnotesPath].includes(path)) continue;
      const [old, now] = await both(path);
      const but = path === before.settingsPath ? (c) => is(c, 'trackRevisions') : () => false;
      if (old && !hasAll(old, now, but)) fault(`something that was in ${path} is gone`);
    }
    await ownIds(job, after, fault, facts);
    return { faults, facts };
  }

  /** Every part there was is there, and what was not edited is byte for byte the same. */
  async function sameFiles(job, before, after, fault, facts) {
    const [old, now] = [job.original, job.saved].map((bytes) => ZFFile.entries(bytes));
    if (!old || !now) { fault('its directory cannot be read'); return; }
    const at = new Map(now.map((e) => [e.name, e]));
    if (at.size !== now.length) fault('a part is in it twice');
    const edited = new Set(job.parts);
    const part = (bytes, e) => bytes.subarray(e.at, e.at + e.packed);
    for (const e of old) {
      if (e.name.endsWith('/')) continue;
      const n = at.get(e.name);
      if (!n) { fault(`the part ${e.name} is gone`); continue; }
      if (edited.has(e.name)) continue;
      facts.others++;
      if (e.size === n.size && e.method === n.method && alike(part(job.original, e), part(job.saved, n))) continue;
      const [a, b] = await Promise.all([before, after].map((pkg) => pkg.zip.file(e.name).async('uint8array')));
      if (!alike(a, b)) fault(`the part ${e.name} has changed`);
    }
    const had = new Set(old.map((e) => e.name));
    for (const e of now) if (!had.has(e.name) && !edited.has(e.name) && !e.name.endsWith('/')) fault(`it has a part it did not have, ${e.name}`);
  }
  function alike(a, b) {
    if (a.length !== b.length) return false;
    for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) return false;
    return true;
  }

  const says = (...parts) => parts.filter(Boolean).join(' ').replace(/\s+/gu, '');
  /** What a citation is to cite and say: each work of the group, and one that is in it twice only where something else is said of it -- after itself, and with words alone, in the words after it. */
  function meantItems({ items, refs, text, start }) {
    const out = [];
    const had = new Set();
    items.forEach(({ uri }, k) => {
      const { locator, locatorLabel, prefix, suffix, span } = refs[k];
      const said = says(prefix, locator && locatorLabel, locator, suffix);
      if (had.has(said ? `${uri} ${said}` : uri)) return;
      had.add(uri).add(`${uri} ${said}`);
      const last = out[out.length - 1];
      if (said && !locator && last && last.uri === uri) last.said += says(';', prefix, text.slice(span[0] - start, span[1] - start), suffix);
      else out.push({ uri, said });
    });
    return out;
  }
  /** What one of a field's items says, in the same form; a hyphen that is part of a number is written "\-" there. */
  const saidIn = (ci) => says(ci.prefix, ci.label, (ci.locator || '').replace(/\\-/gu, '-'), ci.suffix);

  /** It reads as it did, and the citations meant are where they were meant. */
  function sameText(job, [old, now], fault, facts) {
    facts.paragraphs = now.models.length;
    if (old.models.length !== now.models.length) { fault('it has not as many paragraphs as the original'); return; }
    if (old.models.some((m, k) => flat(m.shown) !== flat(now.models[k].shown))) fault('it does not read as the original does');
    const cited = (read) => read.fields.filter((f) => f.kind === 'zotero');
    const had = new Set(cited(old).map((f) => f.instr));
    const kept = cited(now).filter((f) => had.has(f.instr));
    if (!job.recode.zotero && kept.length !== cited(old).length) fault('a Zotero citation that was there before is gone');
    const fresh = cited(now).filter((f) => !had.has(f.instr));
    const meant = job.result.written.slice().sort((a, b) => (a.group.para - b.group.para) || (a.group.start - b.group.start));
    if (fresh.length !== meant.length) { fault(`it has ${fresh.length} new citations, not ${meant.length}`); return; }
    fresh.forEach((f, k) => {
      const { group, inserted } = meant[k];
      const model = f.beginModel;
      const read = ZFZotero.readCitationField(f.instr);
      if (!read) { fault('a citation in it cannot be read'); return; }
      const toCite = meantItems(group);
      if (model.index !== group.para) fault('a citation is in another paragraph than was meant');
      else if (f.resultStart === null || f.resultEnd === null || model.shown.slice(f.resultStart, f.resultEnd) !== inserted) fault('a citation does not show the text it is to show');
      if (read.items.map((i) => i.uri).join(' ') !== toCite.map((i) => i.uri).join(' ')) fault('a citation does not cite the items it was meant to');
      else if (read.data.citationItems.some((ci, i) => saidIn(ci) !== toCite[i].said)) fault('a citation does not say where in a work, or the words, that stand in it');
      if ((read.data.properties || {}).plainCitation !== inserted) fault('a citation does not know the text it shows');
    });
  }

  /** Every change has an id of its own; every comment its text, its place and its mark. */
  async function ownIds(job, after, fault, facts) {
    const ids = new Set();
    const marks = new Map(); // a comment's id -> what there is of it
    const note = (id, what) => marks.set(id, [...(marks.get(id) || []), what]);
    for (const path of [after.mainPath, after.footnotesPath, after.endnotesPath, after.commentsPath]) {
      const part = path && after.parts.get(path);
      if (!part) continue;
      for (const el of part.doc.getElementsByTagNameNS(W, '*')) {
        const id = Number(val(el, 'id') || NaN);
        if (!(id >= job.since && id < 2e9)) continue;
        if (CHANGES.has(el.localName)) { if (ids.has(id)) fault('two changes have one id'); ids.add(id); }
        else if (/^comment/u.test(el.localName)) note(id, el.localName);
      }
    }
    for (const [id, all] of marks) {
      if (ids.has(id) || all.slice().sort().join(' ') !== 'comment commentRangeEnd commentRangeStart commentReference') fault('a comment has lost its text or its place');
    }
    facts.comments = marks.size;
    const { skipped, summarised } = job.result;
    if (marks.size !== skipped.filter((s) => s.commented).length + (summarised ? 1 : 0)) fault('a comment is missing');
  }

  root.ZFCheck = Object.freeze({ check });
}(typeof self !== 'undefined' ? self : this));
