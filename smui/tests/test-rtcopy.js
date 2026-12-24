#!/usr/bin/env node
/* A report's table in the forms it is copied in (SM.rtcopy in
   smui/js/smui-rtcopy.js), outside the browser: the writers know nothing of
   the page. How a table is read off the page, and what lands on the
   clipboard, is in test-ui-reportbar.py.

   Checked: the text (a tab between cells, plain minus signs, a place that a
   wide cell covers left empty), the HTML (headings with their spans, rules
   above and below them and at the foot, the alignment, true minus signs when
   asked for, texts that are markup written as texts), Markdown (several lines
   of headings made one, | and * and _ in a cell), LaTeX (its own characters,
   Greek letters, wide headings, negative numbers), and a report table's
   numbers with all their digits.

       node smui/tests/test-rtcopy.js

   Exit status 0 when every check passes. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const JS = path.join(__dirname, '..', 'js');
const sandbox = { console };
sandbox.self = sandbox;
vm.createContext(sandbox);
for (const f of ['smui-util.js', 'smui-rtcopy.js']) vm.runInContext(fs.readFileSync(path.join(JS, f), 'utf8'), sandbox, { filename: f });
const C = sandbox.SM.rtcopy;

let n = 0;
const failed = [];
function check(label, got, want = true) {
  n++;
  const a = JSON.stringify(got), b = JSON.stringify(want);
  const ok = a === b;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${a} (expected ${b})`}`);
  if (!ok) failed.push(label);
}

// a cell: a text, or [text, columns wide, rows high]; null where another covers the place
const cell = (x) => (x === null ? null : Array.isArray(x) ? { text: x[0], span: x[1] || 1, down: x[2] || 1 } : { text: x, span: 1, down: 1 });
const table = (head, body, left) => ({ head: head.map((r) => r.map(cell)), body: body.map((r) => r.map(cell)), left });

const plain = table([['Term', 'Estimate', 'Prob>|t|']], [['Intercept', '−4.5', '<.0001*'], ['age', '0.25', '0.8472'], ['a − b', '−∞', '']], [true, false, false]);
const wide = table([[['sex', 1, 2], ['Mean', 2], null], [null, 'F', 'M']], [['young', '1', '2'], ['old', '−3', '4']], [true, false, false]);

/* ---- text ---- */
check('text: a tab between two cells, a line a row, the minus sign of a number as a keyboard has it, that of a text left alone',
  C.text(plain), 'Term\tEstimate\tProb>|t|\nIntercept\t-4.5\t<.0001*\nage\t0.25\t0.8472\na − b\t-∞\t');
check('... the places that a wide or a high heading covers are empty', C.text(wide), 'sex\tMean\t\n\tF\tM\nyoung\t1\t2\nold\t-3\t4');

/* ---- HTML ---- */
{
  const h = C.html(plain);
  check('HTML: a table with its headings and its rows', [/^<meta charset="utf-8"><table /.test(h), (h.match(/<tr>/g) || []).length, (h.match(/<th /g) || []).length, (h.match(/<td /g) || []).length], [true, 4, 3, 9]);
  check('... numbers to the right and texts to the left', [...h.matchAll(/<t[hd] style="[^"]*text-align:(\w+)[^"]*">/g)].map((m) => m[1]).slice(0, 6), ['left', 'right', 'right', 'left', 'right', 'right']);
  const rules = (tag, edge) => (h.match(new RegExp(`<${tag} [^>]*border-${edge}:1px solid`, 'g')) || []).length;
  check('... ruled above and below the headings and at the foot, and nowhere else', [rules('th', 'top'), rules('th', 'bottom'), rules('td', 'top'), rules('td', 'bottom')], [3, 3, 0, 3]);
  check('... a plain minus sign, unless a true one is asked for', [h.includes('>-4.5<'), h.includes('−4.5'), C.html(plain, { minus: '−' }).includes('>−4.5<')], [true, false, true]);
  check('... a text that looks like markup is a text', C.html(table([['<b>x</b>']], [['<img src=x onerror="a()">'], ['a & b']], [true])).match(/>([^<]*)<\/t[hd]>/g), ['>&lt;b&gt;x&lt;/b&gt;</th>', '>&lt;img src=x onerror=&quot;a()&quot;&gt;</td>', '>a &amp; b</td>']);
  const w = C.html(wide);
  check('... headings over several columns or lines keep their spans', [/rowspan="2"[^>]*>sex</.test(w), /colspan="2"[^>]*text-align:center[^>]*>Mean</.test(w), (w.match(/<th /g) || []).length], [true, true, 4]);
  check('... and the rule under the headings goes under a high one too', /rowspan="2"[^>]*border-bottom[^>]*>sex</.test(w), true);
  const bare = C.html(table([], [['Mean', '4'], ['N', '7']], [true, false]));
  check('... a list with no headings is ruled above its first row and below its last', [bare.includes('<thead>'), (bare.match(/border-top/g) || []).length, (bare.match(/border-bottom/g) || []).length], [false, 2, 2]);
}

/* ---- Markdown ---- */
check('Markdown: the headings, the alignment and the rows; what Markdown would take for its own is escaped',
  C.markdown(plain), '| Term | Estimate | Prob>\\|t\\| |\n| :-- | --: | --: |\n| Intercept | -4.5 | \\<.0001\\* |\n| age | 0.25 | 0.8472 |\n| a − b | -∞ |  |\n');
check('... several lines of headings are one', C.markdown(wide).split('\n')[0], '| sex | Mean F | Mean M |');
check('... a list with no headings has empty ones, which Markdown asks for', C.markdown(table([], [['a_b', '4']], [true, false])), '|  |  |\n| :-- | --: |\n| a\\_b | 4 |\n');

/* ---- LaTeX ---- */
check('LaTeX: a tabular with its rules, and its own characters written so that they print',
  C.latex(table([['Term', 'Value (%)', 'χ²']], [['a_b & c', '−4.5', '≤ 3'], ['{x}~#^\\', '1.2e−05', '$5']], [true, false, false])),
  '\\begin{tabular}{lrr}\n\\hline\nTerm & Value (\\%) & $\\chi^2$ \\\\\n\\hline\na\\_b \\& c & $-4.5$ & $\\le$ 3 \\\\\n\\{x\\}\\textasciitilde{}\\#\\textasciicircum{}\\textbackslash{} & 1.2e$-$05 & \\$5 \\\\\n\\hline\n\\end{tabular}\n');
check('... a dollar sign beside a sign that needs dollars keeps to itself', C.latex(table([], [['$≤ αβ²', '±$']], [true, false])).split('\n')[2], '\\$$\\le$ $\\alpha\\beta^2$ & $\\pm$\\$ \\\\');
check('... a wide heading is a \\multicolumn', C.latex(wide).split('\n').slice(2, 4), ['sex & \\multicolumn{2}{c}{Mean} \\\\', ' & F & M \\\\']);

/* ---- all digits ---- */
{
  const rt = { columns: [{ key: 't', label: 'Term', fmt: 'text' }, { key: 'e', label: 'Estimate' }, { key: 'p', fmt: 'p' }], rows: [{ t: 'x', e: -1 / 3, p: 1.234e-12 }, { t: 'y\nz', e: 'Infinity', p: NaN }, { t: null, e: 1234567.125, p: null }] };
  check('all digits: each number whole, a missing one empty, an infinite one ∞, the headings those of the table',
    C.text(C.digits(rt)), 'Term\tEstimate\tp\nx\t-0.3333333333333333\t1.234e-12\ny z\t∞\t\n\t1234567.125\t');
  check('... a list of two columns has no headings', C.text(C.digits({ columns: rt.columns.slice(0, 2), rows: rt.rows.slice(0, 1) }, { header: false })), 'x\t-0.3333333333333333');
  check('... the columns of texts are the ones set to the left', C.digits(rt).left, [true, false, false]);
}

console.log(`\n${n - failed.length} of ${n} checks passed`);
if (failed.length) console.log(`failed:\n  ${failed.join('\n  ')}`);
process.exitCode = failed.length ? 1 : 0;
