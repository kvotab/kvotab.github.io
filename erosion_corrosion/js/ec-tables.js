/* ==========================================================================
   EROSION_CORROSION.HTML: TABLES OUT OF FILES

   What ec-hydro.js and ec-hsdata.js both need to read a file: the cells of a
   line whatever stands between them, numbers as programs write them, and the
   sheets of an Excel workbook as rows of values.

   An .xlsx is a zip of XML, which needs JSZip: the page loads it, the tests
   hand it over by use().

   No DOM: runs in the page and under Node for the tests.
   ONE GLOBAL: ECTables.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.ECTables = api;
}(typeof self !== 'undefined' ? self : globalThis, function (root) {
  'use strict';

  /* ---------------------------------------------------------------------
     Numbers and lines
     --------------------------------------------------------------------- */

  /**
   * A cell as a number: a decimal comma when the cell has no point, Fortran's
   * D exponents, T and F as 1 and 0, blank as 0. NaN for anything else, "nan"
   * among it.
   */
  function toNumber(tok) {
    if (typeof tok === 'number') return tok;
    let s = String(tok ?? '').trim();
    if (!s) return 0;
    if (s === 'T' || s === 'TRUE' || s === 'True' || s === 'true') return 1;
    if (s === 'F' || s === 'FALSE' || s === 'False' || s === 'false') return 0;
    if (/^[-+]?\d+,\d+(?:[eEdD][-+]?\d+)?$/.test(s)) s = s.replace(',', '.');
    s = s.replace(/[dD](?=[-+]?\d+$)/, 'e');
    const x = Number(s);
    return Number.isFinite(x) ? x : NaN;
  }

  /** A heading without the byte-order mark, a leading # and the space around it. */
  const cleanHeader = (h) => String(h ?? '').replace(/^\ufeff/, '').replace(/^\s*#/, '').replace(/^"(.*)"$/, '$1').replace(/\s+/g, ' ').trim();

  /** Split one delimited line. Quotes are honoured only because Excel writes them. */
  function splitLine(line, delim) {
    if (delim instanceof RegExp) return line.trim().split(delim);
    if (!line.includes('"')) return line.split(delim);
    const out = [];
    let cur = '';
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') { q = !q; continue; }
      if (!q && ch === delim) { out.push(cur); cur = ''; continue; }
      cur += ch;
    }
    out.push(cur);
    return out;
  }

  /** The delimiter of a table's first line: comma, semicolon, tab or whitespace. A comma between two digits is a decimal one when anything else can part them. */
  function detectDelimiter(line) {
    const rest = line.replace(/\d,(?=\d)/g, '');
    const n = (d) => rest.split(d).length;
    const most = [',', ';', '\t'].reduce((a, b) => (n(b) > n(a) ? b : a));
    return n(most) > 1 || (line.includes(',') && !/\s/.test(line.trim())) ? most : /\s+/;
  }

  /* ---------------------------------------------------------------------
     Excel workbooks
     --------------------------------------------------------------------- */

  let zipper = null;
  /** The JSZip to use; without this the page's own global, or Node's. */
  const use = (JSZip) => { zipper = JSZip; };
  function jszip() {
    if (zipper) return zipper;
    if (root.JSZip) return root.JSZip;
    if (typeof require === 'function') { try { return require('jszip'); } catch (e) { return null; } }
    return null;
  }

  /** The zip in `buf`; `what` names what cannot be read without JSZip. */
  async function openZip(buf, what) {
    const Zip = jszip();
    if (!Zip) throw new Error(`${what} needs JSZip, which did not load.`);
    try { return await Zip.loadAsync(buf); } catch (e) { throw new Error('the file cannot be unpacked: it may be damaged, or protected by a password.'); }
  }

  const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
  const unxml = (s) => s.replace(/&(?:(lt|gt|amp|quot|apos)|#(\d+)|#x([0-9a-fA-F]+));/g, (m, name, dec, hex) => (name ? ENTITIES[name] : String.fromCodePoint(dec ? Number(dec) : parseInt(hex, 16))));

  function attrs(tag) {
    const out = {};
    for (const m of tag.matchAll(/([\w:]+)="([^"]*)"/g)) out[m[1]] = m[2];
    return out;
  }

  /** The column of a cell by its letters, from 0: 27 for AB. */
  function colIndex(letters) {
    let c = 0;
    for (let i = 0; i < letters.length; i++) c = c * 26 + letters.charCodeAt(i) - 64;
    return c - 1;
  }

  /** The texts of a string item, run after run; what is spelt out for reading aloud is left out. */
  const textOf = (xml) => unxml((xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').match(/<t\b[^>]*>[\s\S]*?<\/t>/g) || []).map((t) => t.replace(/<[^>]+>/g, '')).join(''));

  /** Of a cell's attributes the two that are needed, there can be a million cells: the letters of its place, and its type. */
  const PLACE = /(?:^|\s)r="([A-Z]+)/;
  const TYPE = /(?:^|\s)t="(\w+)"/;

  /** One worksheet's XML as rows of values: numbers, texts, booleans as TRUE and FALSE. */
  function sheetRows(xml, shared, most) {
    const rows = [];
    for (const rowM of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const cells = [];
      for (const cM of rowM[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const place = PLACE.exec(cM[1]);
        const type = (TYPE.exec(cM[1]) || [])[1];
        const inner = cM[2] || '';
        const ci = place ? colIndex(place[1]) : cells.length;
        let val = '';
        const vM = /<v>([\s\S]*?)<\/v>/.exec(inner);
        if (type === 's') val = shared[Number(vM ? vM[1] : -1)] ?? '';
        else if (type === 'inlineStr') val = textOf(inner);
        else if (type === 'b') val = vM && vM[1] === '1' ? 'TRUE' : 'FALSE';
        else if (type === 'str' || type === 'e') val = vM ? unxml(vM[1]) : '';
        else val = vM ? Number(vM[1]) : '';
        while (cells.length < ci) cells.push('');
        cells[ci] = val;
      }
      if (cells.some((c) => c !== '')) rows.push(cells);
      if (most && rows.length >= most) break;
    }
    return rows;
  }

  /**
   * The sheets of an .xlsx, in the order of its tabs: { names, rows(name,
   * most), texts() }, rows() reading a sheet when it is asked for. Rows
   * without a value are left out. texts() are the texts that its cells share.
   */
  async function workbook(buf) {
    const zip = await openZip(buf, 'Reading an Excel file');
    const part = async (path) => { const f = zip.file(path); return f ? (await f.async('string')).replace(/<(\/?)x:/g, '<$1') : null; };
    const wbXml = await part('xl/workbook.xml');
    const relXml = await part('xl/_rels/workbook.xml.rels');
    if (!wbXml || !relXml) throw new Error('it is not an Excel workbook of the .xlsx kind.');
    const target = {};
    for (const m of relXml.matchAll(/<Relationship\b([^>]*?)\/?>/g)) { const a = attrs(m[1]); target[a.Id] = a.Target; }
    const sheets = [];
    for (const m of wbXml.matchAll(/<sheet\b([^>]*?)\/?>/g)) {
      const a = attrs(m[1]);
      sheets.push({ name: unxml(a.name || ''), path: (target[a['r:id']] || '').replace(/^\/?(xl\/)?/, 'xl/') });
    }
    let shared = null;
    async function texts() {
      if (!shared) {
        const ss = await part('xl/sharedStrings.xml');
        shared = ss ? Array.from(ss.matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g), (m) => textOf(m[1] || '')) : [];
      }
      return shared;
    }
    async function rows(name, most) {
      const sheet = sheets.find((s) => s.name === name);
      const xml = sheet && await part(sheet.path);
      return xml ? sheetRows(xml, await texts(), most) : [];
    }
    return { names: sheets.map((s) => s.name), rows, texts };
  }

  return { toNumber, cleanHeader, splitLine, detectDelimiter, workbook, openZip, use };
}));
