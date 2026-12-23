/*
  dose_coefficients.html: numbers as people type them, amounts in the unit
  that suits them, and the arithmetic of an intake or a stay.

  Pure (no page): dose_coefficients/tests/test-numbers.mjs runs it in Node.
*/

const SMALL = { '⁻': '-', '⁺': '+', '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9' };

/**
 * A number as it is typed or pasted, or NaN where the text is none. Blanks
 * between digits are dropped; a comma or a point is the decimal mark, and a
 * single comma always is (1,500 is one and a half), as half of Europe writes
 * it. Marks that can only part thousands are read so: 1,000,000 and
 * 1.000.000, 12,500.5 and 12.500,5. A power of ten is E or e, or written out:
 * 3E-8, 3 × 10⁻⁸, 3·10^-8, 10^6.
 */
export function readNumber(text) {
  let s = String(text ?? '').replace(/[\s\u00a0\u2009\u202f']+/g, '').replace(/[⁻⁺⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (r) => `^${[...r].map((c) => SMALL[c]).join('')}`).replace(/[−–]/g, '-');
  let power = 0;
  const p = /^(.*?)(?:[x×·*]?)10\^([+-]?\d{1,3})$/i.exec(s);
  if (p && (p[1] === '' || /^[+-]$/.test(p[1]) || /[x×·*]10\^/i.test(s))) { power = Number(p[2]); s = /^[+-]?$/.test(p[1]) ? `${p[1]}1` : p[1]; }
  if (/^[+-]?\d{1,3}(,\d{3})+\.\d*$/.test(s) || /^[+-]?\d{1,3}(,\d{3}){2,}$/.test(s)) s = s.replace(/,/g, '');
  else if (/^[+-]?\d{1,3}(\.\d{3})+,\d*$/.test(s) || /^[+-]?\d{1,3}(\.\d{3}){2,}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(',', '.');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d{1,3})?$/i.test(s)) return NaN;
  const v = Number(power ? `${s}e${power}`.replace(/e([+-]?\d+)e([+-]?\d+)$/i, (_, a, b) => `e${Number(a) + Number(b)}`) : s);
  return Number.isFinite(v) ? v : NaN;
}

/** A number to d significant figures, written plainly where that is short and with a power of ten (1.3E-08) where it is not. */
export function plain(x, d = 3) {
  if (!Number.isFinite(x)) return '–';
  if (x === 0) return '0';
  const a = Math.abs(x);
  if (a >= 1e5 || a < 1e-3) {
    const [m, e] = x.toExponential(d - 1).split('e');
    return `${m}E${Number(e) < 0 ? '-' : '+'}${String(Math.abs(Number(e))).padStart(2, '0')}`;
  }
  // Whole figures beyond the significant ones are noughts: 12345 to three is 12300.
  const r = Number(x.toPrecision(d));
  return r.toFixed(Math.max(0, d - 1 - Math.floor(Math.log10(Math.abs(r)))));
}

/* ---- units ------------------------------------------------------------------ */
/** The units each kind of amount is written in, smallest first: [name, its size in the first unit of the SI]. */
export const UNITS = {
  dose: [['pSv', 1e-12], ['nSv', 1e-9], ['µSv', 1e-6], ['mSv', 1e-3], ['Sv', 1]],
  activity: [['mBq', 1e-3], ['Bq', 1], ['kBq', 1e3], ['MBq', 1e6], ['GBq', 1e9], ['TBq', 1e12]],
  // The lengths of a stay, in seconds; a year as the page's dose rates have it.
  time: [['hours', 3600], ['days', 86400], ['years', 365.25 * 86400]],
};
/** The size of a unit of a kind; 1 where there is none of the name. */
export const unitSize = (kind, name) => UNITS[kind].find(([n]) => n === name)?.[1] ?? 1;
/** The unit in which the largest of these amounts is between 1 and 1000, or the nearest to it: [name, size]. */
export function unitFor(kind, values) {
  const top = values.reduce((m, v) => (Number.isFinite(v) && Math.abs(v) > m ? Math.abs(v) : m), 0);
  const units = UNITS[kind];
  if (!(top > 0)) return units[Math.min(units.length - 1, units.findIndex(([, f]) => f === 1))];
  let best = units[0];
  for (const u of units) if (top >= u[1] * (1 - 1e-12)) best = u;
  return best;
}

/* ---- an intake, or a stay -------------------------------------------------------- */
/**
 * The doses of an amount taken in, or the amounts that give a dose, with the
 * dose coefficients e: `what` 'dose' (amount in Bq) or 'amount' (dose in Sv).
 * For external exposure e is a dose rate per unit concentration and `seconds`
 * how long the stay is: then an amount is a concentration. An age whose
 * coefficient is nought takes no dose, and no amount gives it one.
 */
export function doseOrAmount(what, value, e, seconds = 1) {
  return e.map((c) => {
    if (!Number.isFinite(c) || !Number.isFinite(value) || !Number.isFinite(seconds)) return NaN;
    if (what === 'dose') return value * c * seconds;
    return c * seconds > 0 ? value / (c * seconds) : NaN;
  });
}
