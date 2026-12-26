/* ==========================================================================
   WHAT KIND OF FILE IT IS

   A file is known by how it begins, whatever it is called: a download loses
   its ending, and a program has one of its own. Here are the kinds this page
   opens beside HDF5, and those that are met where data are kept and that it
   does not open: of such a file the reader is told what it is, and what makes
   one of it that opens (whyNotOpened).
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/**
 * @typedef {Object} FileKind
 * @property {string} kind
 * @property {string[]} starts - What it begins with, a character for each byte
 * @property {number} [at] - Where that is, when it is not at once
 * @property {string} is - What it is, in words
 * @property {string} [way] - What makes one of it that opens here
 */

/** @type {readonly FileKind[]} */
const FILE_KINDS = Object.freeze([
  // What opens here, beside HDF5 (ingestFileBuffer, rb-file.js)
  { kind: 'netcdf', starts: ['CDF\x01', 'CDF\x02', 'CDF\x05'], is: 'a NetCDF file' },
  { kind: 'numpy', starts: ['\x93NUMPY'], is: 'a NumPy array' },
  { kind: 'gzip', starts: ['\x1f\x8b'], is: 'a file packed with gzip' },
  { kind: 'zip', starts: ['PK\x03\x04', 'PK\x05\x06'], is: 'a zip archive' },
  // Data of other kinds
  { kind: 'hdf4', starts: ['\x0e\x03\x13\x01'], is: 'an HDF4 file, an older format that shares little with HDF5 but its name',
    way: 'h4toh5, which The HDF Group gives away, writes it as HDF5.' },
  { kind: 'grib', starts: ['GRIB'], is: 'a GRIB file, as weather services write', way: 'grib_to_netcdf, a part of ecCodes, writes it as NetCDF, which opens here.' },
  { kind: 'fits', starts: ['SIMPLE  ='], is: 'a FITS file, as telescopes write', way: 'In Python, astropy reads it, and h5py writes what it holds as HDF5.' },
  { kind: 'parquet', starts: ['PAR1'], is: 'a Parquet table', way: 'In Python, pandas reads it and writes it as CSV, which opens here.' },
  { kind: 'arrow', starts: ['ARROW1', 'FEA1'], is: 'an Arrow table', way: 'In Python, pandas reads it and writes it as CSV, which opens here.' },
  { kind: 'sqlite', starts: ['SQLite format 3\0'], is: 'an SQLite database', way: 'A table of it saved as CSV opens here.' },
  { kind: 'root', starts: ['root\0\0'], is: 'a ROOT file', way: 'In Python, uproot reads it, and h5py writes what it holds as HDF5.' },
  { kind: 'pickle', starts: ['\x80\x02', '\x80\x03', '\x80\x04\x95', '\x80\x05\x95'], is: 'a Python pickle, which only Python can read',
    way: 'Saved from there with numpy.savez, or with h5py, the numbers in it open here.' },
  { kind: 'rdata', starts: ['RDX2\n', 'RDX3\n', 'RDA2\n', 'RDA3\n', 'X\n\0\0\0\x02', 'X\n\0\0\0\x03'], is: 'a file of R\'s own', way: 'A table that R writes with write.csv opens here.' },
  // Documents
  { kind: 'ole', starts: ['\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1'], is: 'a file of an older Excel, Word or PowerPoint', way: 'A sheet that Excel saves as CSV opens here.' },
  { kind: 'pdf', starts: ['%PDF-'], is: 'a PDF document' },
  // Pictures, sound and film
  { kind: 'png', starts: ['\x89PNG'], is: 'a picture (PNG)' },
  { kind: 'jpeg', starts: ['\xff\xd8\xff'], is: 'a picture (JPEG)' },
  { kind: 'gif', starts: ['GIF87a', 'GIF89a'], is: 'a picture (GIF)' },
  { kind: 'tiff', starts: ['II*\0', 'MM\0*', 'II+\0', 'MM\0+'], is: 'a picture (TIFF)' },
  { kind: 'mp4', starts: ['ftyp'], at: 4, is: 'a film or a picture of a phone\'s' },
  { kind: 'riff', starts: ['RIFF'], is: 'a picture, a film or a sound' },
  // Packed in ways this page cannot unpack
  { kind: 'bzip2', starts: ['BZh'], is: 'a file packed with bzip2', way: 'Unpacked, what is in it may open here.' },
  { kind: 'xz', starts: ['\xfd7zXZ'], is: 'a file packed with xz', way: 'Unpacked, what is in it may open here.' },
  { kind: 'zstd', starts: ['\x28\xb5\x2f\xfd'], is: 'a file packed with Zstandard', way: 'Unpacked, what is in it may open here.' },
  { kind: '7z', starts: ['7z\xbc\xaf\x27\x1c'], is: 'a 7-Zip archive', way: 'Unpacked, what is in it may open here.' },
  { kind: 'rar', starts: ['Rar!'], is: 'a RAR archive', way: 'Unpacked, what is in it may open here.' },
  { kind: 'tar', starts: ['ustar'], at: 257, is: 'a tar archive', way: 'Unpacked, what is in it may open here.' },
  // Programs
  { kind: 'program', starts: ['MZ', '\x7fELF', '\xcf\xfa\xed\xfe', '\xca\xfe\xba\xbe'], is: 'a program' },
]);

/** The kinds that open here beside HDF5, each read whole. */
const OPENED_KINDS = Object.freeze(['netcdf', 'numpy', 'gzip', 'zip']);

/** What this page opens, for a reader whose file it does not. */
const OPENS_WHAT = 'This page opens HDF5, NetCDF, MATLAB, NumPy, CSV, JSON, XML and Ecolego files, also packed with gzip or zip.';

/** How much of a file tells what it is: past where a tar archive says so. */
const KIND_HEAD = 1024;

/**
 * What a file is, by how it begins.
 *
 * @param {ArrayBuffer|Uint8Array} head - As much of it as KIND_HEAD, or all of it
 * @returns {FileKind|null} None where it is of no kind listed, or HDF5
 */
function fileKind(head) {
  const bytes = head instanceof Uint8Array ? head.subarray(0, KIND_HEAD) : new Uint8Array(head, 0, Math.min(KIND_HEAD, head.byteLength));
  const text = matLatin1(bytes);
  return FILE_KINDS.find(({ starts, at = 0 }) => starts.some(start => text.startsWith(start, at))) || null;
}

/** A zip archive that is a document of an office program, by what is in it. */
function officeKind(names) {
  if (names.some(name => /^xl\//.test(name))) return { kind: 'excel', is: 'an Excel workbook', way: 'A sheet of it that Excel saves as CSV opens here.' };
  if (names.some(name => /^word\//.test(name))) return { kind: 'word', is: 'a Word document' };
  if (names.some(name => /^ppt\//.test(name))) return { kind: 'powerpoint', is: 'a PowerPoint presentation' };
  if (names.includes('mimetype') && names.includes('content.xml')) return { kind: 'odf', is: 'an OpenDocument file', way: 'A spreadsheet saved as CSV opens here.' };
  return null;
}

/**
 * Whether bytes are text: no control characters but those between lines, and
 * hardly any that no encoding has.
 *
 * @param {ArrayBuffer} buffer
 * @returns {boolean}
 */
function isText(buffer) {
  const head = new Uint8Array(buffer, 0, Math.min(4096, buffer.byteLength));
  if (!head.length) return false;
  if ((head[0] === 0xff && head[1] === 0xfe) || (head[0] === 0xfe && head[1] === 0xff)) return true;
  return !head.some(b => b < 9 || (b > 13 && b < 32 && b !== 27) || b === 127);
}

/**
 * Why a file is not opened, in words: what it is, and what to do about it.
 *
 * @param {ArrayBuffer} buffer - The file, or how it begins
 * @param {FileKind|null} [kind] - Where that is known already
 * @returns {string} A sentence or two, to come after the file's name
 */
function whyNotOpened(buffer, kind = fileKind(buffer)) {
  // (a page in place of a file, or a pointer to one: said already of what is not HDF5)
  const { ok, reason } = validateHdf5Buffer(buffer);
  if (!ok && !reason.startsWith('Missing HDF5 signature')) return reason;
  if (kind && OPENED_KINDS.includes(kind.kind)) return `It is ${kind.is}, which has to be read whole, and is too large for that.`;
  if (kind) return `It is ${kind.is}. ${kind.way || OPENS_WHAT}`;
  if (isText(buffer)) return `It is text, and holds no table of numbers. ${OPENS_WHAT}`;
  return `It is of no kind this page knows. ${OPENS_WHAT}`;
}
