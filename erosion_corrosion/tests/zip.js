/* A small zip writer and reader on Node's zlib, for the tests.

   The page reads zips and Excel workbooks with JSZip, which it has from a
   CDN and the repository does not hold. `Zip` here answers the few calls of
   JSZip that ec-tables.js and ec-hydro.js make; zip() and workbook() make
   the files, so that nothing has to be kept as a binary. */
'use strict';

const zlib = require('zlib');

const bytes = (x) => (Buffer.isBuffer(x) ? x : Buffer.from(x));

/** A zip of { name: content }, deflated, or stored where `stored` names the file. */
function zip(files, stored = []) {
  const local = [];
  const central = [];
  let at = 0;
  for (const [name, content] of Object.entries(files)) {
    const raw = bytes(content);
    const method = stored.includes(name) ? 0 : 8;
    const data = method ? zlib.deflateRawSync(raw) : raw;
    const title = Buffer.from(name, 'utf8');
    const head = Buffer.alloc(26);
    head.writeUInt16LE(20, 0);                       // version
    head.writeUInt16LE(0x0800, 2);                   // names in UTF-8
    head.writeUInt16LE(method, 4);
    head.writeUInt32LE(zlib.crc32(raw), 10);
    head.writeUInt32LE(data.length, 14);
    head.writeUInt32LE(raw.length, 18);
    head.writeUInt16LE(title.length, 22);
    local.push(Buffer.from('PK\x03\x04', 'latin1'), head, title, data);
    const entry = Buffer.alloc(16);
    entry.writeUInt32LE(at, 12);
    central.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), head, entry.subarray(2), title);
    at += 30 + title.length + data.length;
  }
  const list = Buffer.concat(central);
  const end = Buffer.alloc(18);
  const n = Object.keys(files).length;
  end.writeUInt16LE(n, 4);
  end.writeUInt16LE(n, 6);
  end.writeUInt32LE(list.length, 8);
  end.writeUInt32LE(at, 12);
  return Buffer.concat([...local, list, Buffer.from('PK\x05\x06', 'latin1'), end]);
}

/** JSZip's loadAsync(), file(path), files and async(type), no more. */
class Zip {
  static async loadAsync(buf) {
    const b = Buffer.from(buf);
    const end = b.lastIndexOf('PK\x05\x06', undefined, 'latin1');
    if (end < 0) throw new Error('no zip');
    const z = new Zip();
    z.files = {};
    let p = b.readUInt32LE(end + 16);
    for (let k = 0; k < b.readUInt16LE(end + 10); k++) {
      const [method, size, nameLength, extra, comment, at] = [b.readUInt16LE(p + 10), b.readUInt32LE(p + 20), b.readUInt16LE(p + 28), b.readUInt16LE(p + 30), b.readUInt16LE(p + 32), b.readUInt32LE(p + 42)];
      const name = b.toString('utf8', p + 46, p + 46 + nameLength);
      const from = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28);
      const data = b.subarray(from, from + size);
      const read = () => (method ? zlib.inflateRawSync(data) : data);
      z.files[name] = { name, dir: name.endsWith('/'), async: async (type) => { const raw = read(); return type === 'string' ? raw.toString('utf8') : type === 'uint8array' ? Uint8Array.from(raw) : Uint8Array.from(raw).buffer; } };
      p += 46 + nameLength + extra + comment;
    }
    return z;
  }

  file(path) { return this.files[path] || null; }
}

const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const column = (j) => (j < 26 ? '' : String.fromCharCode(64 + Math.floor(j / 26))) + String.fromCharCode(65 + (j % 26));

/** An .xlsx of [[sheet, rows], ...]: texts shared, an empty cell left out, true and false as such. */
function workbook(sheets) {
  const shared = [];
  const text = (s) => { let i = shared.indexOf(s); if (i < 0) i = shared.push(s) - 1; return i; };
  const cell = (v, at) => (v === '' || v === null || v === undefined ? '' : typeof v === 'number' ? `<c r="${at}"><v>${v}</v></c>` : typeof v === 'boolean' ? `<c r="${at}" t="b"><v>${Number(v)}</v></c>` : `<c r="${at}" t="s"><v>${text(v)}</v></c>`);
  const files = {};
  sheets.forEach(([, rows], k) => {
    files[`xl/worksheets/sheet${k + 1}.xml`] = `<?xml version="1.0"?><worksheet><sheetData>${rows.map((r, i) => `<row r="${i + 1}">${r.map((v, j) => cell(v, `${column(j)}${i + 1}`)).join('')}</row>`).join('')}</sheetData></worksheet>`;
  });
  files['xl/sharedStrings.xml'] = `<?xml version="1.0"?><sst>${shared.map((s) => `<si><t>${xml(s)}</t></si>`).join('')}</sst>`;
  files['xl/workbook.xml'] = `<?xml version="1.0"?><workbook><sheets>${sheets.map(([name], k) => `<sheet name="${xml(name)}" sheetId="${k + 1}" r:id="rId${k + 1}"/>`).join('')}</sheets></workbook>`;
  files['xl/_rels/workbook.xml.rels'] = `<?xml version="1.0"?><Relationships>${sheets.map((s, k) => `<Relationship Id="rId${k + 1}" Type="worksheet" Target="worksheets/sheet${k + 1}.xml"/>`).join('')}</Relationships>`;
  return zip(files);
}

/** What the readers take: a file as the browser gives it. */
const fileOf = (name, content) => ({ name, text: async () => bytes(content).toString('utf8'), arrayBuffer: async () => Uint8Array.from(bytes(content)).buffer });

module.exports = { zip, Zip, workbook, fileOf };
