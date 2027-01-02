/* ==========================================================================
   logn/js/logn-code.js, the distribution written for other programs

       node logn/tests/test-code.mjs

   The text for each program as its documentation has it, the numbers in it,
   and what those numbers mean: the lines for Python are run, where Python
   has SciPy (skipped with a line saying so where it has not), those for
   Kompartment are read by its own reader, kompartment/src/domain/pdf.js
   (skipped where that is not there), and Excel's meaning of its two numbers
   is the example its documentation gives.
   ========================================================================== */

import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const file = (rel) => fileURLToPath(new URL(rel, import.meta.url));
const page = vm.createContext({});
vm.runInContext(readFileSync(file('../../resources/js/erf.js'), 'utf8'), page, { filename: 'erf.js' });
for (const name of ['logn-number.js', 'logn-model.js', 'logn-code.js']) vm.runInContext(readFileSync(file(`../js/${name}`), 'utf8'), page, { filename: name });
const { LognModel: M, LognCode: C } = page;

let checks = 0;
const failures = [];
function check(label, ok, detail = '') {
  checks++;
  if (!ok) failures.push(`${label}${detail ? `: ${detail}` : ''}`);
}
const same = (label, got, want) => check(label, JSON.stringify(got) === JSON.stringify(want), `${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
const close = (label, got, want, tol = 1e-9) => check(label, Math.abs(got - want) <= tol * Math.abs(want), `${got}, not ${want}`);

const stats = M.statsFrom(0.5, 1.25);
const code = (id, options, of = stats) => C.lines(id, of, options).lines.map((line) => line.code);

same('the programs', C.list.map((p) => p.id), ['excel', 'scipy', 'numpy', 'r', 'matlab', 'julia', 'mathematica', 'stan', 'bugs', 'risk', 'kompartment']);
for (const { id, name } of C.list) {
  const got = C.lines(id, stats);
  check(`${name}: lines, each with what it is, and a note`, got && got.note.endsWith('.') && got.lines.length > 0 && got.lines.every((line) => line.what && line.code), JSON.stringify(got));
}
same('Excel', code('excel'), ['=LOGNORM.DIST(A1, 0.5, 1.25, FALSE)', '=LOGNORM.DIST(A1, 0.5, 1.25, TRUE)', '=LOGNORM.INV(0.95, 0.5, 1.25)', '=LOGNORM.INV(RAND(), 0.5, 1.25)']);
same('Excel with a decimal comma', code('excel', { comma: true })[2], '=LOGNORM.INV(0,95; 0,5; 1,25)');
same('R', code('r'), ['dlnorm(x, meanlog = 0.5, sdlog = 1.25)', 'plnorm(x, meanlog = 0.5, sdlog = 1.25)', 'qlnorm(0.95, meanlog = 0.5, sdlog = 1.25)', 'rlnorm(1000, meanlog = 0.5, sdlog = 1.25)']);
same('R has the point whatever the setting', code('r', { comma: true }), code('r'));
same('MATLAB', code('matlab')[3], 'lognrnd(0.5, 1.25, 1000, 1)');
same('Julia', code('julia')[1], 'pdf(LogNormal(0.5, 1.25), x)');
same('Mathematica', code('mathematica')[2], 'InverseCDF[LogNormalDistribution[0.5, 1.25], 0.95]');
same('Mathematica writes a power of ten its own way', code('mathematica', {}, M.statsFrom(1e-7, 1.25))[0], 'PDF[LogNormalDistribution[1*^-7, 1.25], x]');
same('Stan', code('stan'), ['x ~ lognormal(0.5, 1.25);', 'lognormal_rng(0.5, 1.25)']);
same('BUGS and JAGS take 1/σ²', code('bugs'), ['x ~ dlnorm(0.5, 0.64)']);
same('@RISK, from μ and σ', code('risk')[0], '=RiskLognorm2(0.5, 1.25)');
{
  const [, mean, sd] = /^=RiskLognorm\(([\d.]+), ([\d.]+)\)$/.exec(code('risk')[1]) || [];
  close('@RISK, from the arithmetic mean', Number(mean), stats.mean, 1e-11); close('and the arithmetic sd', Number(sd), stats.sd, 1e-11);
}
/* LOGNORM.INV(0.039084, 3.5, 1.2) is 4.0000252 and LOGNORM.DIST(4, 3.5, 1.2,
   TRUE) is 0.0390836, FALSE 0.0176176, in Microsoft's documentation. */
close('Excel\'s own example of a percentile', M.logninv(3.5, 1.2, 0.039084), 4.0000252, 1e-7);
close('of a share', M.logncdf(3.5, 1.2, 4), 0.0390836, 2e-6);
close('and of a density', M.lognpdf(3.5, 1.2, 4), 0.0176176, 1e-5);

check('lines for a small spread as for a large one', C.list.every(({ id }) => C.lines(id, M.statsFrom(0, .01)) !== null));
check('no lines without a spread', C.list.every(({ id }) => C.lines(id, M.statsFrom(0, 0)) === null));
check('none without a distribution, nor for a program that is not there', C.lines('excel', null) === null && C.lines('spss', stats) === null);
check('none where a number is past what a double holds', C.lines('risk', M.statsFrom(0, 40)) === null && C.lines('excel', M.statsFrom(0, 40)) !== null);
same('in words', C.sentence(stats, (v) => M.format(v, 3), 'mg/L'),
  'Lognormal distribution with geometric mean 1.65 mg/L and geometric standard deviation 3.49 (arithmetic mean 3.6 mg/L, standard deviation 6.99 mg/L; μ = 0.5 and σ = 1.25 for the natural logarithm).');

same('and without a mean or sd past what a double holds', C.sentence(M.statsFrom(0, 240), (v) => M.format(v, 3), 'mg/L'),
  'Lognormal distribution with geometric mean 1 mg/L and geometric standard deviation 1.7e+104 (μ = 0 and σ = 240 for the natural logarithm).');

/* ---- Read by Kompartment itself ------------------------------------------------ */

const KOMPARTMENT = file('../../kompartment/src/domain/pdf.js');
if (existsSync(KOMPARTMENT)) {
  const { parsePDF, quantile } = await import(KOMPARTMENT);
  for (const text of code('kompartment')) {
    const spec = parsePDF(text);
    /* its normal quantile is good to 2·10⁻⁹ */
    for (const p of [0.05, 0.5, 0.95]) close(`Kompartment, ${text}, at ${p}`, quantile(spec, p), M.logninv(0.5, 1.25, p), 1e-8);
  }
} else console.log('skip  Kompartment is not in this copy of the repository');

/* ---- Run by Python ------------------------------------------------------------- */

const lines = (id) => C.lines(id, stats).lines;
const [begin, ...scipy] = lines('scipy'), [np, draw] = lines('numpy');
const script = `import json, sys
try:
    ${begin.code}
    ${np.code}
except ImportError:
    print("none"); sys.exit()
x = 2.5
density, below, percentile, random = ${scipy.map((line) => line.code).join(', ')}
drawn = ${draw.code.replace('1000', '200000')}
print(json.dumps([float(density), float(below), float(percentile), len(random), float(np.log(drawn).mean()), float(np.log(drawn).std())]))
`;
let ran = 'none';
try { ran = execFileSync('python3', ['-c', script], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); } catch (error) { if (error.code !== 'ENOENT') failures.push(`Python stopped: ${String(error.stderr).slice(-400)}`); }
if (ran === 'none') console.log('skip  no Python with SciPy here');
else {
  const [density, below, percentile, count, mean, sd] = JSON.parse(ran);
  close('SciPy\'s density', density, M.lognpdf(0.5, 1.25, 2.5)); close('its share below', below, M.logncdf(0.5, 1.25, 2.5));
  close('its 95th percentile', percentile, M.logninv(0.5, 1.25, 0.95)); check('and a thousand values', count === 1000);
  check('NumPy\'s values have that μ and σ', Math.abs(mean - 0.5) < 0.015 && Math.abs(sd - 1.25) < 0.01, `${mean}, ${sd}`);
}

for (const f of failures) console.log(`FAIL  ${f}`);
console.log(`${checks - failures.length} of ${checks} checks passed`);
process.exitCode = failures.length ? 1 : 0;
