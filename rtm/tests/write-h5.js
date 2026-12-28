#!/usr/bin/env node
/* ==========================================================================
   WRITE A RUN AS AN HDF5 FILE, THE WAY THE PAGE DOES

   Runs a model through the page's own worker handler and hands the reply to
   rtm-hdf5.js, so that what lands on disk is byte for byte what rtm.html
   sends the Data Browser. test-hdf5.py opens the result with h5py.

     node rtm/tests/write-h5.js out.h5                 # the built-in model
     node rtm/tests/write-h5.js out.h5 --example batch-first
     node rtm/tests/write-h5.js out.h5 --text model.rtm --tend 100
     node rtm/tests/write-h5.js out.h5 --example farfield --cell right
     node rtm/tests/write-h5.js out.h5 --text model.rtm --steps 40       # allowed no more: what it had come to

   Prints one line of JSON about the run, for the caller to check against.
   ========================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');

const jsDir = path.join(__dirname, '..', '..', 'resources', 'js');
const facDir = path.join(__dirname, '..', '..', 'facsimile', 'js');
const rtmDir = path.join(__dirname, '..', 'js');
global.FacsimileModel = require(path.join(facDir, 'facsimile-model.js'));
global.FacsimileODE = require(path.join(jsDir, 'facsimile-solver.js'));
global.RtmModel = require(path.join(rtmDir, 'rtm-model.js'));
global.FacsimileOdeJulia = require(path.join(facDir, 'facsimile-ode-julia.js'));
global.RtmAccount = require(path.join(rtmDir, 'rtm-account.js'));
global.RtmEdit = require(path.join(rtmDir, 'rtm-edit.js'));
global.RtmChecks = require(path.join(rtmDir, 'rtm-checks.js'));
global.RtmProblems = require(path.join(rtmDir, 'rtm-problems.js'));
const { RTM_DEFAULT_MODEL } = require(path.join(rtmDir, 'rtm-default.js'));
const { RTM_EXAMPLES } = require(path.join(rtmDir, 'rtm-examples.js'));
const RtmHDF5 = require(path.join(rtmDir, 'rtm-hdf5.js'));
const { handleRtmMessage } = require(path.join(rtmDir, 'rtm-worker.js'));

const args = process.argv.slice(2);
const out = args.shift();
if (!out) { console.error('usage: write-h5.js <out.h5> [--example id] [--text file] [--tend t]'); process.exit(2); }
const opt = { cell: 0, layer: 0 };
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--example') opt.example = args[++i];
  else if (a === '--text') opt.textFile = args[++i];
  else if (a === '--tend') opt.tend = Number(args[++i]);
  else if (a === '--steps') opt.steps = Number(args[++i]);
  // A cell by number, or an end of the column: left or right.
  else if (a === '--cell') { const c = args[++i]; opt.cell = c === 'left' || c === 'right' ? c : Number(c); }
  else if (a === '--layer') opt.layer = Number(args[++i]);
  else { console.error(`unknown argument ${a}`); process.exit(2); }
}

let text = RTM_DEFAULT_MODEL;
let title = 'Reactive transport';
if (opt.example) {
  const e = RTM_EXAMPLES.find((x) => x.id === opt.example);
  if (!e) { console.error(`no example "${opt.example}"`); process.exit(2); }
  text = e.text;
  title = e.label;
}
if (opt.textFile) text = fs.readFileSync(opt.textFile, 'utf8');

// The solver options the panel would send, and the same defaults it starts on.
const solver = {
  method: 'ndf', tend: opt.tend, rtol: 1e-6, atol: 1e-20, matrix: 'auto', norm: 'max',
  maxSteps: opt.steps || 500000, maxPoints: 4000, nonNegative: true,
};

let reply = null;
handleRtmMessage({ type: 'run', id: 1, text, solver }, (msg) => {
  if (msg.type === 'result') reply = msg;
  else if (msg.type === 'error' && opt.steps && msg.partial) reply = msg.partial;
  else if (msg.type === 'error') { console.error(`${msg.stage}: ${msg.error}`); process.exit(1); }
});
if (!reply) { console.error('the run produced nothing'); process.exit(1); }

const bytes = RtmHDF5.resultFile(reply, {
  solver, text, cell: opt.cell, layer: opt.layer, title,
});
fs.writeFileSync(out, bytes);
console.log(JSON.stringify({
  bytes: bytes.length,
  points: reply.n,
  species: reply.model.species.length,
  cells: reply.model.cells,
  fracture: reply.model.fracture,
  stride: reply.model.stride,
  extra: reply.model.extra ? reply.model.extra.n : 0,
  transport: reply.model.transport,
  tend: reply.t[reply.n - 1],
  timeUnit: reply.model.timeUnit,
}));
