/* The page's rule files in Node. Each is a script of a page, one const that the
   next one reads, so they are run one after another in a context of their own
   and handed back under their names.

   ARSRED_JS names another folder to read them from: a copy with a fault planted
   in it, to see that the tests notice. */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const { DOMParser } = require('./dom.js');

const DIR = process.env.ARSRED_JS || path.join(__dirname, '..', 'js');

/* In the order the page loads them. None of them touches the page; the last two
   read documents, with the reader of dom.js. */
const FILES = {
  TAXONOMI: 'arsred-taxonomi.js', BYGG: 'arsred-bygg.js', NOTER: 'arsred-noter.js', LASARE: 'arsred-lasare.js',
  MODELL: 'arsred-modell.js', RAD: 'arsred-rad.js', EXPORT: 'arsred-export.js', KONTROLL: 'arsred-kontroll.js',
};

const context = vm.createContext({ console, TextDecoder, TextEncoder, Blob, DecompressionStream, DOMParser, ignoreFailure() {} });
for (const [name, file] of Object.entries(FILES)) {
  vm.runInContext(fs.readFileSync(path.join(DIR, file), 'utf8'), context, { filename: file });
  module.exports[name] = vm.runInContext(`KVOT_ARSRED_${name}`, context);
}
