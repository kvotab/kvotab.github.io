/* ==========================================================================
   distributions.html: SPECIAL FUNCTIONS

   What the distributions need beneath their densities: the error function
   and the normal quantile, the gamma function and its relatives, the
   incomplete gamma and beta functions with their inverses, and the
   saddle-point terms that keep binomial and Poisson probabilities accurate
   for large counts.

   Methods followed (the code is written here):
   - erf, erfc, erfcx: W. J. Cody, "Rational Chebyshev approximations for the
     error function", Math. Comp. 23 (1969) 631-637; the coefficients of his
     CALERF (Netlib SPECFUN, public domain), with its IEEE double constants.
   - the normal quantile: M. J. Wichura, "Algorithm AS 241: the percentage
     points of the normal distribution", Appl. Statist. 37 (1988) 477-484,
     polished by one Halley step against erfc.
   - log Gamma, digamma, trigamma: Stirling's series and its derivatives
     after an upward recurrence; for log Gamma below 10 its Taylor series
     about 1 and 2 (DLMF 5.7.3) and the recurrence. The entropies of the
     gamma, beta, F and t shapes and the log-moments of the F and the beta
     from Stirling's series with their large terms taken out by hand.
   - stirlerr and bd0: C. Loader, "Fast and accurate computation of binomial
     probabilities" (2000), the method R's dbinom and dpois use.
   - the incomplete gamma function: its power series below a + 1 and its
     continued fraction above (DLMF 8.7.1, 8.9.2), evaluated by Lentz's
     method, and for a shape above 10^5 N. M. Temme's uniform asymptotic
     expansion ("The asymptotic expansion of the incomplete gamma
     functions", SIAM J. Math. Anal. 10 (1979) 757-766; DLMF 8.12).
   - the incomplete beta function: with both shapes 100 or more and x near
     the mean, Temme's uniform expansion ("Incomplete Laplace integrals:
     uniform asymptotic expansion with application to the incomplete beta
     function", SIAM J. Math. Anal. 18 (1987) 1638-1663; DLMF 8.18(ii));
     with one shape far larger than the other, or one at most 1, the sums
     of incomplete gammas and the series that A. R. DiDonato and A. H.
     Morris use in Algorithm 708 (ACM Trans. Math. Softw. 18 (1992)
     360-373); elsewhere its continued fraction (DLMF 8.17.22), two terms
     at a time and written in a - (a + b) x, on the side of the mean where
     it converges fast.
   - the inverses: a starting point from the normal approximation
     (Wilson-Hilferty for gamma, Abramowitz & Stegun 26.5.22 for beta) or
     from the power-law tails, then safeguarded Halley steps.
   ========================================================================== */

export const EPS = 2.220446049250313e-16;
export const LN_SQRT_2PI = 0.9189385332046727417803297;
export const LN_2PI = 1.8378770664093454835606594;
export const SQRT_2PI = 2.5066282746310005024157652;
export const EULER = 0.5772156649015328606065121;
export const LN2 = Math.LN2;
export const LN10 = Math.LN10;
const TINY = 1e-300;

/* ---- the error function (Cody's CALERF) ---------------------------------- */

const XSMALL = 1.11e-16;
const XBIG = 26.543;
const XHUGE = 6.71e7;
const XMAX = 2.53e307;
const XNEG = -26.628;
const SQRPI = 5.6418958354775628695e-1;   // 1/sqrt(pi)
const CA = [3.16112374387056560e0, 1.13864154151050156e2, 3.77485237685302021e2, 3.20937758913846947e3, 1.85777706184603153e-1];
const CB = [2.36012909523441209e1, 2.44024637934444173e2, 1.28261652607737228e3, 2.84423683343917062e3];
const CC = [5.64188496988670089e-1, 8.88314979438837594e0, 6.61191906371416295e1, 2.98635138197400131e2,
  8.81952221241769090e2, 1.71204761263407058e3, 2.05107837782607147e3, 1.23033935479799725e3, 2.15311535474403846e-8];
const CD = [1.57449261107098347e1, 1.17693950891312499e2, 5.37181101862009858e2, 1.62138957456669019e3,
  3.29079923573345963e3, 4.36261909014324716e3, 3.43936767414372164e3, 1.23033935480374942e3];
const CP = [3.05326634961232344e-1, 3.60344899949804439e-1, 1.25781726111229246e-1, 1.60837851487422766e-2,
  6.58749161529837803e-4, 1.63153871373020978e-2];
const CQ = [2.56852019228982242e0, 1.87295284992346047e0, 5.27905102951428412e-1, 6.05183413124413191e-2,
  2.33520497626869185e-3];

/* jint 0: erf, 1: erfc, 2: erfcx = exp(x^2) erfc(x). */
function calerf(x, jint) {
  let y = Math.abs(x);
  let result;
  if (y <= 0.46875) {
    const ysq = y > XSMALL ? y * y : 0;
    let xnum = CA[4] * ysq;
    let xden = ysq;
    for (let i = 0; i < 3; i++) {
      xnum = (xnum + CA[i]) * ysq;
      xden = (xden + CB[i]) * ysq;
    }
    result = x * (xnum + CA[3]) / (xden + CB[3]);
    if (jint !== 0) result = 1 - result;
    if (jint === 2) result *= Math.exp(ysq);
    return result;
  }
  if (y <= 4) {
    let xnum = CC[8] * y;
    let xden = y;
    for (let i = 0; i < 7; i++) {
      xnum = (xnum + CC[i]) * y;
      xden = (xden + CD[i]) * y;
    }
    result = (xnum + CC[7]) / (xden + CD[7]);
    if (jint !== 2) {
      const ysq = Math.trunc(y * 16) / 16;
      const del = (y - ysq) * (y + ysq);
      result = Math.exp(-ysq * ysq) * Math.exp(-del) * result;
    }
  } else {
    result = 0;
    let done = false;
    if (y >= XBIG) {
      if (jint !== 2 || y >= XMAX) done = true;
      else if (y >= XHUGE) { result = SQRPI / y; done = true; }
    }
    if (!done) {
      const ysq = 1 / (y * y);
      let xnum = CP[5] * ysq;
      let xden = ysq;
      for (let i = 0; i < 4; i++) {
        xnum = (xnum + CP[i]) * ysq;
        xden = (xden + CQ[i]) * ysq;
      }
      result = ysq * (xnum + CP[4]) / (xden + CQ[4]);
      result = (SQRPI - result) / y;
      if (jint !== 2) {
        const yt = Math.trunc(y * 16) / 16;
        const del = (y - yt) * (y + yt);
        result = Math.exp(-yt * yt) * Math.exp(-del) * result;
      }
    }
  }
  if (jint === 0) {
    result = (0.5 - result) + 0.5;
    if (x < 0) result = -result;
  } else if (jint === 1) {
    if (x < 0) result = 2 - result;
  } else if (x < 0) {
    if (x < XNEG) result = Infinity;
    else {
      const yt = Math.trunc(x * 16) / 16;
      const del = (x - yt) * (x + yt);
      y = Math.exp(yt * yt) * Math.exp(del);
      result = (y + y) - result;
    }
  }
  return result;
}

export function erf(x) { return Number.isNaN(x) ? NaN : calerf(x, 0); }
export function erfc(x) { return Number.isNaN(x) ? NaN : calerf(x, 1); }
export function erfcx(x) { return Number.isNaN(x) ? NaN : calerf(x, 2); }

/* ---- the standard normal ------------------------------------------------- */

export function normPdf(z) { return Math.exp(-0.5 * z * z - LN_SQRT_2PI); }
export function normLogPdf(z) { return -0.5 * z * z - LN_SQRT_2PI; }
export function normCdf(z) { return 0.5 * erfc(-z * Math.SQRT1_2); }
export function normSf(z) { return 0.5 * erfc(z * Math.SQRT1_2); }

/* ln Phi(z), finite far into the left tail where Phi itself underflows. */
export function normLogCdf(z) {
  if (z < -5) {
    const u = -z * Math.SQRT1_2;
    return Math.log(0.5 * erfcx(u)) - u * u;
  }
  if (z > 0) return Math.log1p(-normSf(z));
  return Math.log(normCdf(z));
}
export function normLogSf(z) { return normLogCdf(-z); }

const PA = [3.3871328727963666080e0, 1.3314166789178437745e2, 1.9715909503065514427e3, 1.3731693765509461125e4,
  4.5921953931549871457e4, 6.7265770927008700853e4, 3.3430575583588128105e4, 2.5090809287301226727e3];
const PB = [1, 4.2313330701600911252e1, 6.8718700749205790830e2, 5.3941960214247511077e3, 2.1213794301586595867e4,
  3.9307895800092710610e4, 2.8729085735721942674e4, 5.2264952788528545610e3];
const PC = [1.42343711074968357734e0, 4.63033784615654529590e0, 5.76949722146069140550e0, 3.64784832476320460504e0,
  1.27045825245236838258e0, 2.41780725177450611770e-1, 2.27238449892691845833e-2, 7.74545014278341407640e-4];
const PD = [1, 2.05319162663775882187e0, 1.67638483018380384940e0, 6.89767334985100004550e-1,
  1.48103976427480074590e-1, 1.51986665636164571966e-2, 5.47593808499534494600e-4, 1.05075007164441684324e-9];
const PE = [6.65790464350110377720e0, 5.46378491116411436990e0, 1.78482653991729133580e0, 2.96560571828504891230e-1,
  2.65321895265761230930e-2, 1.24266094738807843860e-3, 2.71155556874348757815e-5, 2.01033439929228813265e-7];
const PF = [1, 5.99832206555887937690e-1, 1.36929880922735805310e-1, 1.48753612908506148525e-2,
  7.86869131145613259100e-4, 1.84631831751005468180e-5, 1.42151175831644588870e-7, 2.04426310338993978564e-15];

function poly(c, x) {
  let s = c[c.length - 1];
  for (let i = c.length - 2; i >= 0; i--) s = s * x + c[i];
  return s;
}

/* The quantile of the lower half, p <= 0.5, to full precision. */
function normQuantileLower(p) {
  if (p <= 0) return -Infinity;
  const q = p - 0.5;
  let x;
  if (Math.abs(q) <= 0.425) {
    const r = 0.180625 - q * q;
    x = q * poly(PA, r) / poly(PB, r);
  } else {
    let r = Math.sqrt(-Math.log(p));
    if (r <= 5) { r -= 1.6; x = -poly(PC, r) / poly(PD, r); }
    else { r -= 5; x = -poly(PE, r) / poly(PF, r); }
  }
  /* One Halley step on Phi(x) = p, whose error erfc gives to full relative
     precision in this half. */
  if (x > -37) {
    const e = 0.5 * erfc(-x * Math.SQRT1_2) - p;
    const u = e * SQRT_2PI * Math.exp(0.5 * x * x);
    x -= u / (1 + 0.5 * x * u);
  }
  return x;
}

/* z with Phi(z) = p. For p above one half 1 - p is exact in floating point,
   so the upper half loses nothing by symmetry. */
export function normQuantile(p) {
  if (Number.isNaN(p) || p < 0 || p > 1) return NaN;
  if (p === 0) return -Infinity;
  if (p === 1) return Infinity;
  return p <= 0.5 ? normQuantileLower(p) : -normQuantileLower(1 - p);
}

/* z with 1 - Phi(z) = q, for upper-tail probabilities too small for p. */
export function normIsf(q) { return -normQuantile(q); }

/* ---- the gamma function and its relatives ---------------------------------- */

/* B_2k / (2k (2k - 1)), the coefficients of Stirling's series. */
const STIRLING = [1 / 12, -1 / 360, 1 / 1260, -1 / 1680, 1 / 1188, -691 / 360360, 1 / 156, -3617 / 122400];

/* lgamma(x) - [(x - 1/2) ln x - x + ln sqrt(2 pi)] for x >= 10. */
function stirlingCorrection(x) {
  const f = 1 / (x * x);
  let s = STIRLING[STIRLING.length - 1];
  for (let i = STIRLING.length - 2; i >= 0; i--) s = s * f + STIRLING[i];
  return s / x;
}

/* zeta(2) .. zeta(14); higher ones are summed. */
const ZETA = [0, 0, 1.6449340668482264365, 1.2020569031595942854, 1.0823232337111381915, 1.0369277551433699263,
  1.0173430619844491397, 1.0083492773819228268, 1.0040773561979443394, 1.0020083928260822144,
  1.0009945751278180853, 1.0004941886041194646, 1.0002460865533080483, 1.0001227133475784891,
  1.0000612481350587048];
for (let k = 15; k <= 26; k++) {
  let s = 1;
  for (let j = 2; j <= 7; j++) s += Math.pow(j, -k);
  ZETA[k] = s;
}

/* lgamma(1 + e) for |e| < 0.2: -gamma e + sum (-1)^k zeta(k) e^k / k. */
function lgamma1pSeries(e) {
  let s = 0;
  let pw = -e;
  for (let k = 2; k <= 26; k++) {
    pw *= -e;
    s += ZETA[k] * pw / k;
  }
  return -EULER * e + s;
}

/* zeta(k) - 1, k = 2 .. 14; higher ones are summed. */
const ZETA_M1 = [0, 0, 0.64493406684822643647, 0.2020569031595942854, 0.082323233711138191516,
  0.036927755143369926331, 0.017343061984449139715, 0.0083492773819228268398, 0.0040773561979443393787,
  0.0020083928260822144179, 0.00099457512781808533715, 0.0004941886041194645587, 0.00024608655330804829864,
  0.00012271334757848914675, 0.000061248135058704829259];
for (let k = 15; k <= 32; k++) {
  let s = 0;
  for (let j = 20; j >= 2; j--) s += Math.pow(j, -k);
  ZETA_M1[k] = s;
}
const ONE_MINUS_EULER = 0.42278433509846713939;

/* lgamma(2 + e) for |e| <= 1/2: (1 - gamma) e + sum (-1)^k (zeta(k) - 1) e^k / k
   (DLMF 5.7.3 with ln(1 + e) taken in), whose terms fall as (e/2)^k. */
function lgamma2pSeries(e) {
  let s = 0;
  for (let k = 32; k >= 2; k--) s = s * e + (k % 2 ? -ZETA_M1[k] : ZETA_M1[k]) / k;
  return ONE_MINUS_EULER * e + s * e * e;
}

export function lgamma(x) {
  if (Number.isNaN(x)) return NaN;
  if (x === Infinity) return Infinity;
  if (x <= 0) {
    if (Number.isInteger(x)) return Infinity;
    return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
  }
  if (x < 1e-8) return -Math.log(x) - EULER * x;
  if (Math.abs(x - 1) < 0.2) return lgamma1pSeries(x - 1);
  if (x >= 10) return (x - 0.5) * Math.log(x) - x + LN_SQRT_2PI + stirlingCorrection(x);
  /* Below 10 by the recurrence from lgamma(2 + e), |e| <= 1/2 (going up to
     10 instead and taking off the log of the product leaves the difference
     of two numbers near 13, off by up to 24 units in the last place) */
  if (x < 0.5) return lgamma2pSeries(x) - Math.log(x) - Math.log1p(x);
  if (x < 1.5) return lgamma2pSeries(x - 1) - Math.log(x);
  const n = Math.floor(x - 1.5);
  let prod = 1;
  for (let i = 1; i <= n; i++) prod *= x - i;   // each x - i exact
  return lgamma2pSeries(x - n - 2) + Math.log(prod);
}

/* Gamma(x) for the moments that need the function itself. */
export function gammaFn(x) {
  if (Number.isInteger(x) && x > 0 && x <= 171) {
    let r = 1;
    for (let i = 2; i < x; i++) r *= i;
    return r;
  }
  if (x > 0) return Math.exp(lgamma(x));
  if (Number.isInteger(x)) return NaN;
  // reflection: Gamma(x) Gamma(1 - x) = pi / sin(pi x)
  return Math.PI / (Math.sin(Math.PI * x) * gammaFn(1 - x));
}

/* Gamma(1 + a) for 0 <= a < 10 to about two units in its last place:
   e^lgamma(2 + e), e within 1/2 of 0, and the recurrence, its factors (each
   exact) multiplied in double-double. Math.exp(lgamma) is off by |lgamma|
   units in the last place. */
function gamma1p(a) {
  if (a < 0.2) return Math.exp(lgamma1pSeries(a));
  if (a < 0.5) return Math.exp(lgamma2pSeries(a)) / (1 + a);
  if (a < 1.5) return Math.exp(lgamma2pSeries(a - 1));
  const n = Math.floor(a - 0.5);
  let ph = a;
  let pl = 0;
  for (let i = 1; i < n; i++) {
    ph = ddMul(ph, pl, a - i, 0);
    pl = ddLo;
  }
  return (ph + pl) * Math.exp(lgamma2pSeries((a - n) - 1));
}

/* psi(x) = ln x - 1/(2x) - f digammaPoly(f) for x >= 10, f = 1/x^2:
   Stirling's series differentiated. */
function digammaPoly(f) {
  return 1 / 12 - f * (1 / 120 - f * (1 / 252 - f * (1 / 240 - f * (1 / 132 - f * (691 / 32760 - f / 12)))));
}

export function digamma(x) {
  if (Number.isNaN(x)) return NaN;
  if (x <= 0 && Number.isInteger(x)) return NaN;
  if (x < 0) return digamma(1 - x) - Math.PI / Math.tan(Math.PI * x);
  let r = 0;
  while (x < 10) { r -= 1 / x; x += 1; }
  const f = 1 / (x * x);
  const t = f * digammaPoly(f);
  return r + Math.log(x) - 0.5 / x - t;
}

/* psi(x) - ln x: about -1/(2x) for a large x, where digamma(x) - Math.log(x)
   has lost the digits. */
export function digammaMinusLog(x) {
  if (!(x >= 10)) return digamma(x) - Math.log(x);
  const f = 1 / (x * x);
  return -0.5 / x - f * digammaPoly(f);
}

/* (x - c)(psi(x) - ln x) for x >= 10, about -1/2, without forming x - c,
   which would round or overflow near the largest doubles. */
function digammaMinusLogTimes(x, c) {
  const u = 1 / x;
  return -(1 - c * u) * (0.5 + u * digammaPoly(u * u));
}

export function trigamma(x) {
  if (Number.isNaN(x)) return NaN;
  if (x <= 0 && Number.isInteger(x)) return NaN;
  if (x < 0) {
    const s = Math.sin(Math.PI * x);
    return -trigamma(1 - x) + (Math.PI * Math.PI) / (s * s);
  }
  let r = 0;
  while (x < 10) { r += 1 / (x * x); x += 1; }
  const f = 1 / (x * x);
  const t = f * (1 / 6 - f * (1 / 30 - f * (1 / 42 - f * (1 / 30 - f * (5 / 66 - f * (691 / 2730 - f * 7 / 6))))));
  return r + 1 / x + 0.5 * f + t / x;
}

/* ln B(a, b), kept accurate when a or b is large by differencing Stirling
   corrections instead of whole log gammas. */
export function lbeta(a, b) {
  if (a > b) { const t = a; a = b; b = t; }
  if (!(a > 0)) return a === 0 ? Infinity : NaN;
  if (a >= 10) {
    const corr = stirlingCorrection(a) + stirlingCorrection(b) - stirlingCorrection(a + b);
    return -0.5 * Math.log(b) + LN_SQRT_2PI + corr + (a - 0.5) * Math.log(a / (a + b)) + b * Math.log1p(-a / (a + b));
  }
  if (b >= 10) {
    const corr = stirlingCorrection(b) - stirlingCorrection(a + b);
    return lgamma(a) + corr + a - a * Math.log(a + b) + (b - 0.5) * Math.log1p(-a / (a + b));
  }
  return lgamma(a) + lgamma(b) - lgamma(a + b);
}

/* ln C(n, k) for real n >= k >= 0. */
export function lchoose(n, k) {
  if (k < 0 || k > n) return -Infinity;
  if (k === 0 || k === n) return 0;
  return -Math.log(n + 1) - lbeta(n - k + 1, k + 1);
}

/* ---- the entropies of the gamma, beta, F and t shapes ---------------------
   Each is a sum of log gammas and digammas whose terms, for a shape x in
   the millions, are each about x ln x while the sum is about ln x: added as
   written they lose the digits of the sum (a gamma's entropy at k = 1e15
   came out 20 for 18.69, and 0 at 1e20). For a shape of 10 and up each is
   written here with Stirling's series, ln Gamma(x) = (x - 1/2) ln x - x +
   ln sqrt(2 pi) + S(x), and with psi(x) = ln x + D(x), the large terms
   taken out by hand; what is left are terms of order 1 and less. Below 10
   the sums are as written. */

/* a + ln Gamma(a) + (m - a) psi(a) + lnScale: the entropy of a gamma
   (m = 1) or an inverse gamma (m = -1) of shape a and scale e^lnScale; for
   a >= 10, (m - 1/2) ln a + ln sqrt(2 pi) + S(a) + (m - a) D(a) + lnScale. */
export function gammaShapeEntropy(a, m, lnScale) {
  if (a < 10) return a + lnScale + lgamma(a) + (m - a) * digamma(a);
  return (m - 0.5) * Math.log(a) + LN_SQRT_2PI + stirlingCorrection(a) - digammaMinusLogTimes(a, m) + lnScale;
}

/* The entropy of a beta(a, b) on [0, 1],
   ln B(a, b) - (a - 1) psi(a) - (b - 1) psi(b) + (a + b - 2) psi(a + b);
   with b >= a and b >= 10, s = a + b, it is
   [a + ln Gamma(a) + (1 - a) psi(a)] - ln b - 3/2 ln(1 + a/b) + S(b) - S(s)
   - (b - 1) D(b) + (s - 2) D(s), the gamma's entropy that a beta with one
   shape large tends to, and the corrections. */
export function betaEntropy(a, b) {
  if (a < 10 && b < 10) return lbeta(a, b) - (a - 1) * digamma(a) - (b - 1) * digamma(b) + (a + b - 2) * digamma(a + b);
  if (a > b) { const t = a; a = b; b = t; }
  const s = a + b;
  return gammaShapeEntropy(a, 1, 0) - Math.log(b) - 1.5 * Math.log1p(a / b) + stirlingCorrection(b) - stirlingCorrection(s)
    - digammaMinusLogTimes(b, 1) + digammaMinusLogTimes(s, 2);
}

/* The entropy of an F(d1, d2); with a = d1/2, b = d2/2 and s = a + b,
   ln(b/a) + ln B(a, b) + (1 - a) psi(a) - (1 + b) psi(b) + s psi(s).
   For a >= 10 it is ln b + 1/2 ln(1 + b/a) + [b + ln Gamma(b) - (1 + b) psi(b)]
   + S(a) - S(s) + (1 - a) D(a) + s D(s), and for b >= 10 (a below 10)
   -ln a + [a + ln Gamma(a) + (1 - a) psi(a)] + 1/2 ln(1 + a/b) + S(b) - S(s)
   - (1 + b) D(b) + s D(s): the inverse gamma's and the gamma's entropies
   that the F tends to as a or b grows, and the corrections. With a or b
   below 1, psi(x) = psi(1 + x) - 1/x takes out the terms 1/a and 1/b that
   cancel when both are small:
   ln(b/a) + ln B(a, b) + (1 - a) psi(1 + a) - (1 + b) psi(1 + b)
   + s psi(1 + s) + 1 + (a - b)/(ab). */
export function fEntropy(d1, d2) {
  const a = d1 / 2;
  const b = d2 / 2;
  if (a >= 10) {
    const s = a + b;
    return Math.log(b) + 0.5 * Math.log1p(b / a) + gammaShapeEntropy(b, -1, 0) + stirlingCorrection(a) - stirlingCorrection(s)
      - digammaMinusLogTimes(a, 1) + digammaMinusLogTimes(s, 0);
  }
  if (b >= 10) {
    const s = a + b;
    return -Math.log(a) + gammaShapeEntropy(a, 1, 0) + 0.5 * Math.log1p(a / b) + stirlingCorrection(b) - stirlingCorrection(s)
      - digammaMinusLogTimes(b, -1) + digammaMinusLogTimes(s, 0);
  }
  if (a < 1 || b < 1) {
    const s = a + b;
    return Math.log(d2 / d1) + lbeta(a, b) + (1 - a) * digamma(1 + a) - (1 + b) * digamma(1 + b) + s * digamma(1 + s) + 1 + (a - b) / a / b;
  }
  return Math.log(d2 / d1) + lbeta(a, b) + (1 - a) * digamma(a) - (1 + b) * digamma(b) + ((d1 + d2) / 2) * digamma((d1 + d2) / 2);
}

/* The entropy of a standard Student t with nu degrees of freedom,
   (nu + 1)/2 [psi((nu + 1)/2) - psi(nu/2)] + 1/2 ln nu + ln B(nu/2, 1/2);
   with x = nu/2 >= 10 it is ln sqrt(2 pi) + 1/2 + 1/2 ln(1 + 1/(2x))
   + S(x) - S(x + 1/2) + (x + 1/2)[D(x + 1/2) - D(x)]: the normal's entropy
   and what the t's tails add to it. */
export function studentTEntropy(nu) {
  const x = nu / 2;
  if (x < 10) return (nu + 1) / 2 * (digamma((nu + 1) / 2) - digamma(nu / 2)) + 0.5 * Math.log(nu) + lbeta(nu / 2, 0.5);
  const h = x + 0.5;
  return LN_SQRT_2PI + 0.5 + 0.5 * Math.log1p(0.5 / x) + stirlingCorrection(x) - stirlingCorrection(h)
    + digammaMinusLogTimes(h, 0) - digammaMinusLogTimes(x, -0.5);
}

/* ---- Loader's saddle-point terms ------------------------------------------ */

/* ln Gamma(n + 1) - [(n + 1/2) ln n - n + ln sqrt(2 pi)]. */
export function stirlerr(n) {
  if (n >= 10) return stirlingCorrection(n);
  if (n <= 0) return n === 0 ? 0 : NaN;
  return lgamma(n + 1) - (n + 0.5) * Math.log(n) + n - LN_SQRT_2PI;
}

/* x ln(x / np) + np - x, without the cancellation when x is near np. */
export function bd0(x, np) {
  if (Math.abs(x - np) < 0.1 * (x + np)) {
    let v = (x - np) / (x + np);
    let s = (x - np) * v;
    if (Math.abs(s) < Number.MIN_VALUE) return s;
    let ej = 2 * x * v;
    v *= v;
    for (let j = 1; j < 1000; j++) {
      ej *= v;
      const s1 = s + ej / (2 * j + 1);
      if (s1 === s) return s1;
      s = s1;
    }
  }
  return x * Math.log(x / np) + np - x;
}

/* ln(lambda^x e^-lambda / Gamma(x + 1)) for real x >= 0. */
export function logDpoisRaw(x, lambda) {
  if (lambda === 0) return x === 0 ? 0 : -Infinity;
  if (!Number.isFinite(lambda) || x < 0) return -Infinity;
  if (x <= lambda * Number.MIN_VALUE) return -lambda;
  if (lambda < x * Number.MIN_VALUE) return -lambda + x * Math.log(lambda) - lgamma(x + 1);
  return -stirlerr(x) - bd0(x, lambda) - 0.5 * (LN_2PI + Math.log(x));
}

export function dpoisRaw(x, lambda) { return Math.exp(logDpoisRaw(x, lambda)); }

/* ln of the binomial probability of x in n with p (and q = 1 - p), for
   real x and n; nx = n - x when the caller knows it more accurately than
   n - x can be computed (n formed as x + nx has lost the digits of a small
   nx that x has more than nx). */
export function logDbinomRaw(x, n, p, q, nxIn) {
  const nx = nxIn === undefined ? n - x : nxIn;
  if (p === 0) return x === 0 ? 0 : -Infinity;
  if (q === 0) return x === n ? 0 : -Infinity;
  if (x === 0) {
    if (n === 0) return 0;
    return p < 0.1 ? -bd0(n, n * q) - n * p : n * Math.log(q);
  }
  if (x === n && !(nxIn > 0)) return q < 0.1 ? -bd0(n, n * p) - n * q : n * Math.log(p);
  if (x < 0 || x > n) return -Infinity;
  const lc = stirlerr(n) - stirlerr(x) - stirlerr(nx) - bd0(x, n * p) - bd0(nx, n * q);
  const lf = LN_2PI + Math.log(x) + (nxIn === undefined || x <= nx ? Math.log1p(-x / n) : Math.log(nx / n));
  return lc - 0.5 * lf;
}

/* ---- double-double arithmetic -------------------------------------------------
   A number carried as an unevaluated sum hi + lo, |lo| at most half a unit
   in the last place of hi: some 32 digits through sums and products (T. J.
   Dekker, "A floating-point technique for extending the available
   precision", Numer. Math. 18 (1971) 224-242). The incomplete gamma
   function's prefactor x^a e^-x / Gamma(a + 1) is e^-L with L up to 745:
   L to the last bit of a double is an error of L units in the last place
   of e^-L, and L in two doubles is none. The functions below return hi and
   leave lo in ddLo, to be read before the next one is called: a pair in an
   array, made at every step, took half their time. */
let ddLo = 0;

/* x y = hi + lo exactly (Dekker's product, with no fused multiply-add), for |x| and |y| below 1e300. */
const SPLITTER = 134217729;   // 2^27 + 1
function twoProduct(x, y) {
  const p = x * y;
  let t = SPLITTER * x;
  const xh = t - (t - x);
  const xl = x - xh;
  t = SPLITTER * y;
  const yh = t - (t - y);
  const yl = y - yh;
  ddLo = ((xh * yh - p) + xh * yl + xl * yh) + xl * yl;
  return p;
}

/* x + y = hi + lo exactly (Knuth's two-sum). */
function twoSum(x, y) {
  const s = x + y;
  const v = s - x;
  ddLo = (x - (s - v)) + (y - v);
  return s;
}

/* The sum and the product of two double-doubles. */
function ddAdd(ah, al, bh, bl) {
  const s = twoSum(ah, bh);
  const t = ddLo + al + bl;
  const h = s + t;
  ddLo = t - (h - s);
  return h;
}
function ddMul(ah, al, bh, bl) {
  const p = twoProduct(ah, bh);
  const t = ddLo + (ah * bl + al * bh);
  const h = p + t;
  ddLo = t - (h - p);
  return h;
}

const LN2_LO = 2.3190468138462996e-17;   // ln 2 - Math.LN2
/* 1/(2j + 1), j = 0 .. 3, as hi + lo */
const ODD_HI = [1, 1 / 3, 1 / 5, 1 / 7];
const ODD_LO = ODD_HI.map((h, j) => ((1 - twoProduct(h, 2 * j + 1)) - ddLo) / (2 * j + 1));

/* ln(th + tl) for a positive normal th, its lo in ddLo: ln t = k ln 2 +
   2 atanh(s), s = (m - 1)/(m + 1), m = t / 2^k within a factor sqrt 2
   of 1, atanh(s) = s (1 + u/3 + u^2/5 + ...), u = s^2 below 0.03: the
   first four terms in double-double, the rest in double. */
function lnDD(th, tl) {
  const k = Math.round(Math.log2(th));
  const scale = Math.pow(2, -k);
  const mh = th * scale;
  const ml = tl * scale;
  const nh = twoSum(mh - 1, ml);   // m - 1 (mh - 1 is exact)
  const nl = ddLo;
  const dh = ddAdd(mh, ml, 1, 0);  // m + 1
  const dl = ddLo;
  const sh = nh / dh;
  const ph = twoProduct(sh, dh);
  const sl = (((nh - ph) - ddLo) + nl - sh * dl) / dh;
  const uh = ddMul(sh, sl, sh, sl);
  const ul = ddLo;
  let hh = 0;
  for (let j = 16; j >= 4; j--) hh = 1 / (2 * j + 1) + uh * hh;
  let hl = 0;
  for (let j = 3; j >= 0; j--) {
    hh = ddMul(uh, ul, hh, hl);
    hh = ddAdd(ODD_HI[j], ODD_LO[j], hh, ddLo);
    hl = ddLo;
  }
  const lh = ddMul(sh, sl, hh, hl);
  const ll = ddLo;
  const kh = twoProduct(k, Math.LN2);
  return ddAdd(kh, ddLo + k * LN2_LO, 2 * lh, 2 * ll);
}

/* bd0(a, x) = a ln(a/x) + x - a to double-double precision, its lo in
   ddLo. With v = (a - x)/(a + x), ln(a/x) = 2 atanh v and
     bd0 = (a - x) v (1 + v (1 + v) S),  S = 1/3 + v^2/5 + v^4/7 + ...,
   (a - x) v nearly all of it and a - x exact (x/a between 1/2 and 2): so
   for |v| <= 0.3, at any a. There a ln(a/x) and x - a cancel to a part in
   sqrt(a) of their size, and a ln(a/x) to 32 digits would be an error of
   1e-32 a (10^4 units in the last place of e^-bd0 at a = 1e20). Beyond, bd0
   is above 800 once a passes 5000, and is a ln(a/x) + x - a with ln(a/x)
   in double-double. */
function bd0DD(a, x) {
  const d = a - x;
  if (!(Math.abs(d) <= 0.15 * a + 0.15 * x)) {
    const th = a / x;
    const ph = twoProduct(th, x);
    const lh = lnDD(th, ((a - ph) - ddLo) / x);   // ln(a/x), a/x = th + tl
    const ll = ddLo;
    const mh = twoProduct(a, lh);
    const ml = ddLo + a * ll;
    const sh = twoSum(x, -a);
    return ddAdd(mh, ml, sh, ddLo);
  }
  if (d === 0) {
    ddLo = 0;
    return 0;
  }
  const sc = a > 1e290 ? 2 ** -64 : 1;   // the products clear of overflow
  const ds = d * sc;
  const sh = twoSum(a * sc, x * sc);    // a + x
  const sl = ddLo;
  const vh = ds / sh;
  const ph = twoProduct(vh, sh);
  const vl = (((ds - ph) - ddLo) - vh * sl) / sh;   // v = vh + vl
  const uh = ddMul(vh, vl, vh, vl);
  const ul = ddLo;
  /* S = 1/3 + u (1/5 + u (1/7 + u R)), R = 1/9 + u/11 + ... in double */
  let R = 0;
  let pw = 1;
  for (let j = 3; j < 60; j++) {
    const t = pw / (2 * j + 3);
    R += t;
    if (t <= 1e-17 * R) break;
    pw *= uh;
  }
  let Sh = R;
  let Sl = 0;
  for (let j = 3; j >= 1; j--) {
    Sh = ddMul(uh, ul, Sh, Sl);
    Sh = ddAdd(ODD_HI[j], ODD_LO[j], Sh, ddLo);
    Sl = ddLo;
  }
  const wh = ddAdd(1, 0, vh, vl);                  // 1 + v
  const gh = ddMul(vh, vl, wh, ddLo);              // v (1 + v)
  const Gh = ddMul(gh, ddLo, Sh, Sl);              // v (1 + v) S
  const Fh = ddAdd(1, 0, Gh, ddLo);
  const Fl = ddLo;
  const qh = ddMul(ds, 0, vh, vl);                 // (a - x) v
  const bh = ddMul(qh, ddLo, Fh, Fl);
  ddLo /= sc;
  return bh / sc;
}

/* ---- Temme's uniform expansions: their coefficients --------------------------
   The incomplete gamma function near its mean, and the incomplete beta
   function with both shapes large, are an error function and a sum of
   G_k(zeta) / n^k, n their large parameter (the derivations are with each
   function below). The G_k come from one series: with
     zeta^2 = w^2 (1 + sum_(n>=3) d_n w^(n-2)),  d_n = 2((-1)^n + kappa^(n-1)) / (n (1 + kappa)),
   h = zeta / w(zeta) = sum_n c_n zeta^n, its coefficients found by
   Lagrange-Buermann inversion, and
     G_k(zeta) = sum_m (m+2)(m+4)...(m+2k) c_(m+2k+1) zeta^m.
   The beta's kappa is the ratio of its shapes; the gamma's is 0, where
   zeta^2 / 2 = w - ln(1 + w). */

const UNIFORM_K = 10;      // terms in 1/n
const UNIFORM_M = 20;      // terms of each G_k in zeta

function seriesTimes(A, B, n) {
  const C = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = 0; j <= i; j++) s += A[j] * B[i - j];
    C[i] = s;
  }
  return C;
}

/* g[k][m] = (m+2)(m+4)...(m+2k) c_(m+2k+1), the coefficients of G_k, for this kappa. */
function uniformRows(kappa) {
  const N = UNIFORM_M + 2 * UNIFORM_K;
  const q = new Float64Array(N);   // zeta^2 / w^2
  q[0] = 1;
  let kp = kappa;
  for (let n = 3; n < N + 2; n++) {
    kp *= kappa;
    q[n - 2] = 2 * ((n % 2 ? -1 : 1) + kp) / (n * (1 + kappa));
  }
  const U = new Float64Array(N);   // zeta / w = sqrt(q)
  U[0] = 1;
  for (let k = 1; k < N; k++) {
    let s = q[k];
    for (let j = 1; j < k; j++) s -= U[j] * U[k - j];
    U[k] = s / 2;
  }
  const V = new Float64Array(N);   // w / zeta
  V[0] = 1;
  for (let k = 1; k < N; k++) {
    let s = 0;
    for (let j = 1; j <= k; j++) s -= U[j] * V[k - j];
    V[k] = s;
  }
  /* c_n = [zeta^n] U(w(zeta)) = (1/n) [w^(n-1)] U'(w) V(w)^n */
  const c = new Float64Array(N);
  c[0] = 1;
  let Vn = V;
  for (let n = 1; n < N; n++) {
    if (n > 1) Vn = seriesTimes(Vn, V, N);
    let s = 0;
    for (let j = 0; j < n; j++) s += (j + 1) * U[j + 1] * Vn[n - 1 - j];
    c[n] = s / n;
  }
  const g = [];
  for (let k = 0; k < UNIFORM_K; k++) {
    const row = new Float64Array(UNIFORM_M);
    for (let m = 0; m < UNIFORM_M; m++) {
      let P = 1;
      for (let i = 1; i <= k; i++) P *= m + 2 * i;
      row[m] = P * c[m + 2 * k + 1];
    }
    g.push(row);
  }
  return g;
}

/* ---- the incomplete gamma function ------------------------------------------ */

const MAX_TERMS = 10000000;

/* A series or continued fraction that never converges runs all of
   MAX_TERMS, some 0.2 s a call, and what calls it may call it thousands of
   times: a beta's or an F's statistics took minutes where the incomplete
   beta's continued fraction did (at a = 1.5e-8 and b = 1.7e59, where
   1 - x rounds to 1, and with both shapes past 10^15). The functions
   below are kept from such places (a sweep of 8 million incomplete betas
   and gammas, at shapes from 10^-12 to 10^300, needs at most 1,500 terms
   of any loop); the three loops look at the clock all the same, every
   CLOCK_EVERY + 1 terms, for a case not foreseen: past a deadline that a
   caller who must answer in time set with withDeadline, they throw
   TIME_UP, for that caller to catch. With no deadline set they run as
   they always have. */
export const TIME_UP = Symbol('time up');
let deadline = Infinity;
const CLOCK_EVERY = 0x3fff;

/** fn(), with the long loops it reaches stopped at time t (in performance.now()'s time). */
export function withDeadline(t, fn) {
  const outer = deadline;
  deadline = Math.min(outer, t);
  try { return fn(); } finally { deadline = outer; }
}

/** Throws TIME_UP past the deadline withDeadline set: what the long loops look at. */
export function inTime() {
  if (performance.now() > deadline) throw TIME_UP;
}

/* Temme's uniform asymptotic expansion for a large and x near it (N. M.
   Temme, "The asymptotic expansion of the incomplete gamma functions",
   SIAM J. Math. Anal. 10 (1979); DLMF 8.12). With lambda = x/a and
   eta^2 / 2 = lambda - 1 - ln lambda, of the sign of lambda - 1,
   t^(a-1) e^-t dt = a^a e^-a e^(-a eta^2/2) h(eta) d eta with
   h = eta / (lambda - 1), and integrating by parts over and over,
     Q = erfc(eta sqrt(a/2))/2 + R,
     R = e^(-a eta^2/2) / (sqrt(2 pi a) Gamma*(a)) sum_k G_k(eta) / a^k,
   Gamma*(a) = e^stirlerr(a), the G_k the uniform expansions' with kappa = 0.
   From a = 20 on and for |eta| <= 0.5 (x/a from 0.58 to 1.47) their ten
   terms in 1/a and twenty in eta are within 3 units in the last place of
   the smaller tail, where the series and the continued fraction lose up to
   25 to their sums' rounding (a in the thousands and x near a). a eta^2 / 2
   is bd0(a, x), to double-double precision: the smaller tail is e^-bd0
   times erfcx(sqrt(bd0))/2 and R's sum, and bd0 to the last bit of a double
   would be an error of bd0 units in its last place. Null for |eta| > 0.5,
   which leaves a below 6400 (from there on such a tail is below the
   smallest double). */
const UNIFORM_GAMMA_MIN = 20;   // a at least this
const UNIFORM_GAMMA_ETA = 0.5;  // |eta| at most this
let uniformGammaRows = null;

function gammaIncUniform(a, x) {
  const b0 = bd0(a, x);   // to a few units in its last place, for the choices
  if (b0 > 800) return x < a ? [0, 1] : [1, 0];   // below the smallest double
  if (!(b0 <= 0.5 * UNIFORM_GAMMA_ETA * UNIFORM_GAMMA_ETA * a)) return null;
  const bh = bd0DD(a, x);
  const bl = ddLo;
  const eta = (x < a ? -1 : 1) * Math.sqrt(2 * bh / a);
  if (!uniformGammaRows) uniformGammaRows = uniformRows(0);
  let sum = 0;
  let pw = 1;
  for (let k = 0; k < UNIFORM_K; k++) {
    const row = uniformGammaRows[k];
    let G = 0;
    for (let m = UNIFORM_M - 1; m >= 0; m--) G = G * eta + row[m];
    const term = G * pw;
    sum += term;
    if (Math.abs(term) <= 1e-17 * Math.abs(sum)) break;
    pw /= a;
  }
  const E = Math.exp(-bh) * (1 - bl);
  const r = sum * Math.exp(-stirlerr(a)) / (SQRT_2PI * Math.sqrt(a));
  const s = Math.sqrt(bh);   // |eta| sqrt(a/2)
  if (eta >= 0) {
    const Q = Math.min(1, Math.max(0, E * (0.5 * erfcx(s) + r)));
    return [1 - Q, Q];
  }
  const P = Math.min(1, Math.max(0, E * (0.5 * erfcx(s) - r)));
  return [P, 1 - P];
}

/* x^a e^-x / Gamma(a + 1), the prefactor of P (a times it, Q's), to a few
   units in its last place. Below a = 10 from x^a, e^-x and Gamma(1 + a),
   each to its last bit or two whatever its size; from 10 on in Loader's
   form e^-(bd0 + stirlerr) / sqrt(2 pi a) with bd0 in double-double. As
   e^ln (dpoisRaw) it is off by |ln| units in its last place: 600 at 1e-260 */
function gammaPrefix(a, x) {
  if (a < 10) {
    if (x > 1500) return 0;
    const xa = Math.pow(x, a);
    const g = gamma1p(a);
    if (x <= 700) return xa * Math.exp(-x) / g;
    const e = Math.exp(-0.5 * x);   // e^-x is subnormal from 708 on
    return xa * e / g * e;
  }
  if (bd0(a, x) > 800) return 0;
  const bh = bd0DD(a, x);
  const bl = ddLo;
  const lh = twoSum(bh, stirlerr(a));
  return Math.exp(-lh) * (1 - (ddLo + bl)) / (SQRT_2PI * Math.sqrt(a));
}

/* P and Q for a < 1 and x < 0.75, where Q is near a E1(x) and so small
   when a is: 1 - P would keep only the 1e-16 of P's rounding (a relative
   5e-8 at a = 1e-8). By Abramowitz and Stegun 6.5.29,
   P = x^a / Gamma(1 + a) (1 + s) with s = a sum_n>=1 (-x)^n / (n! (a + n)),
   and Q = 1 - P is worked out as -(s + t + s t), t = x^a / Gamma(1 + a) - 1
   from expm1. Toward x = 1, s and t cancel to a third of their size, and Q
   was off by 10 units in its last place at a = 0.1, x = 0.9: the continued
   fraction takes over from 0.75, where it needs no more than 130 terms. */
function gammaIncSmall(a, x) {
  let s = 0;
  let c = a;
  for (let n = 1; n < 100; n++) {
    c *= -x / n;
    const term = c / (a + n);
    s += term;
    if (Math.abs(term) <= 1e-17 * Math.abs(s)) break;
  }
  const lf = a * Math.log(x) - (a < 0.2 ? lgamma1pSeries(a) : lgamma(1 + a));
  const t = Math.expm1(lf);
  /* P from x^a, which e^lf has lost |lf| units in the last place of (300 at x = 1e-300) */
  return [Math.min(1, Math.pow(x, a) / gamma1p(a) * (1 + s)), Math.min(1, Math.max(0, -(s + t + s * t)))];
}

/* [P(a, x), Q(a, x)], the regularized lower and upper incomplete gamma
   functions; the smaller of the two is computed directly: P by the series
   below x = a, Q by the continued fraction from there on (the median lies
   between a - 1/3 and a), and with a < 1, where the series would give Q
   as 1 - P, from x = 0.75 on. From a = 20 on, near x = a, Temme's
   expansion. */
export function gammaInc(a, x) {
  if (!(a > 0) || Number.isNaN(x)) return [NaN, NaN];
  if (x <= 0) return [0, 1];
  if (x === Infinity) return [1, 0];
  if (a >= UNIFORM_GAMMA_MIN) {
    const u = gammaIncUniform(a, x);
    if (u) return u;
  }
  if (a < 1 && x < 0.75) return gammaIncSmall(a, x);
  if (x < a && a >= 1) {
    let sum = 1;
    let term = 1;
    let ap = a;
    for (let n = 0; n < MAX_TERMS; n++) {
      ap += 1;
      term *= x / ap;
      sum += term;
      if (term <= sum * 1e-17) break;
      if ((n & CLOCK_EVERY) === CLOCK_EVERY) inTime();
    }
    const P = Math.min(1, gammaPrefix(a, x) * sum);
    return [P, 1 - P];
  }
  /* Q = e^lq h with h below 1: from lq = -750 on, Q is below the smallest
     double. That is the case for every x past 2^54 (a < 1e5 here), where
     the continued fraction's steps no longer change it (x + 2 rounds to x)
     and it never met its test, running all its terms */
  const lq = Math.log(a) + logDpoisRaw(a, x);
  if (lq < -750) return [1, 0];
  /* h = 1/(b_0 + a_1/(b_1 + a_2/(b_2 + ...))), b_k = x + 1 - a + 2k,
     a_k = k(a - k): its length found by Lentz's method, forward, and its
     value then taken backward from 10 terms further on. The forward
     products keep the rounding of every step, up to 40 units in the last
     place where the fraction takes 90 (x near 1); backward, each step damps
     the error of the last, and 3 units is the most */
  const b0 = x + 1 - a;
  let b = b0;
  let c = 1 / TINY;
  let d = 1 / b;
  let h = d;
  let n = 0;   // the fraction's length once it has met its test
  for (let i = 1; i < MAX_TERMS; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < TINY) d = TINY;
    c = b + an / c;
    if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-16) {
      n = i;
      break;
    }
    if ((i & CLOCK_EVERY) === CLOCK_EVERY) inTime();
  }
  if (n > 0) {
    let t = b0 + 2 * (n + 10);
    for (let k = n + 10; k >= 1; k--) t = (b0 + 2 * (k - 1)) + k * (a - k) / t;
    if (t > 0 && t < Infinity) h = 1 / t;
  }
  const Q = Math.min(1, a * gammaPrefix(a, x) * h);
  return [1 - Q, Q];
}

/* x with P(a, x) = p (and Q(a, x) = q, which is used instead of p when it is
   the smaller, so that upper-tail quantiles keep their precision). */
export function gammaIncInv(a, p, q = 1 - p) {
  if (!(a > 0) || Number.isNaN(p)) return NaN;
  if (p <= 0) return 0;
  if (q <= 0) return Infinity;
  const upper = q < p;
  const target = upper ? q : p;
  const lgA = lgamma(a);
  /* the starting point */
  let x;
  const z = upper ? -normQuantile(q) : normQuantile(p);
  if (a > 1) {
    const t = 1 / (9 * a);
    x = a * Math.pow(1 - t + z * Math.sqrt(t), 3);
  } else if (a < 1) {
    /* P ~ x^a / Gamma(a + 1) near 0, where a shape below 1 puts its mass:
       the start in either tail while it lies below 1. When it is below the
       smallest double, so is the answer (Q at the smallest double of a
       shape of 1e-20 is below 1e-17, and any q above it is 0's) */
    x = Math.exp(((upper ? Math.log1p(-q) : Math.log(p)) + lgamma(a + 1)) / a);
    if (x === 0) return 0;
    if (!(x < 1)) x = undefined;
  }
  if (!(x > 0)) {
    /* the tails: P ~ x^a / Gamma(a + 1) near 0, Q ~ x^(a-1) e^-x / Gamma(a) far out */
    if (!upper) {
      x = Math.exp((Math.log(p) + lgamma(a + 1)) / a);
      if (x === 0) return 0;   // below the smallest double
    } else {
      x = -Math.log(q) - lgA;
      for (let i = 0; i < 3 && x > 0; i++) x = -Math.log(q) - lgA + (a - 1) * Math.log(x);
      if (!(x > 0)) x = Math.max(a, 1);
    }
  }
  if (!Number.isFinite(x) || x <= 0) x = Math.max(a, 1e-3);
  let lo = 0;
  let hi = Infinity;
  const logTarget = Math.log(target);
  const sign = upper ? -1 : 1;   // T rises with x for the lower tail and falls for the upper one
  for (let it = 0; it < 200; it++) {
    const [P, Q] = gammaInc(a, x);
    const T = upper ? Q : P;
    if (upper ? T > target : T < target) lo = x; else hi = x;
    /* the density x^(a-1) e^-x / Gamma(a); past the largest double (a
       shape below 1 at a subnormal x) the step is taken in logs */
    const logDens = Math.log(a) - Math.log(x) + logDpoisRaw(a, x);
    const dens = Math.exp(logDens);
    const huge = dens === Infinity;
    let xn = NaN;
    if (T > 0 && dens > 0 && Number.isFinite(logDens)) {
      if (target < 1e-3) {
        /* Newton on ln T, which is close to linear in the far tails; ln of
           the ratio, as ln T - ln target near ln T = -690 resolves no less
           than 1e-13 of T and makes a step of nothing short of the root */
        const r = T / target;
        const g = r > 0 && r < Infinity ? Math.log(r) : Math.log(T) - logTarget;
        xn = x - sign * g * (huge ? Math.exp(Math.log(T) - logDens) : T / dens);
      } else {
        let dx = sign * (T - target) * (huge ? Math.exp(-logDens) : 1 / dens);
        const corr = 1 - 0.5 * dx * ((a - 1) / x - 1);
        if (corr > 0.5 && corr < 2) dx /= corr;
        xn = x - dx;
      }
      /* a step within the last bits ends it here: the test of the bracket
         below fails a step of nothing, x having just become one of its ends
         (among subnormals, the last bit is the least double) */
      if (Math.abs(xn - x) <= Math.max(4 * EPS * x, Number.MIN_VALUE)) return xn;
    }
    if (!(xn > lo && xn < hi)) {
      /* the mean in logs; split where lo hi would underflow */
      if (hi === Infinity) xn = Math.max(2 * x, x + 1);
      else if (lo > 0 && hi / lo > 4) xn = lo * hi > 1e-300 ? Math.sqrt(lo * hi) : Math.sqrt(lo) * Math.sqrt(hi);
      else if (lo === 0) xn = hi / 4;
      else xn = 0.5 * (lo + hi);
    }
    if (Math.abs(xn - x) <= 4 * EPS * xn || xn === x) return xn;
    x = xn;
  }
  return x;
}

/* ---- the incomplete beta function ------------------------------------------- */

/* The continued fraction for I_x(a, b), without its front factor
   x^a y^b / (a B(a, b)): 1/(1 + d1/(1 + d2/(1 + ...))) (DLMF 8.17.22),
     d2m = m (b - m) x / ((a + 2m - 1)(a + 2m)),
     d2m+1 = -(a + m)(a + b + m) x / ((a + 2m)(a + 2m + 1)),
   taken two terms at a time (its odd part):
     1/(b0 + a1/(b1 + a2/(b2 + ...))),  b0 = 1 + d1,  bm = 1 + d2m + d2m+1,  am = -d2m-1 d2m.
   Near x = a/(a + b), with a in the thousands, 1 + d1 and each 1 + d2m+1
   are small differences of numbers near 1, and the steps that formed them
   one by one lost their digits (an error of 4e-13 at a = 1e4, b = 46).
   In lam = a - (a + b) x, passed in from x or y, whichever is the smaller,
     b0 = (lam + 1)/(a + 1),
     1 + d2m+1 = (a (3m + 1) + 2m (2m + 1) - m (a + m) x + (a + m) lam) / ((a + 2m)(a + 2m + 1)),
   sums of positive terms below the switch, where lam > -1; there the b's
   are positive, and so are the a's for m < b, and nothing cancels. */
function betaContinuedFraction(a, b, x, lam) {
  let f = (lam + 1) / (a + 1);
  if (f < TINY) f = TINY;
  let c = f;
  let d = 0;
  for (let m = 1; m < MAX_TERMS; m++) {
    const a2 = a + 2 * m;
    const dEven = m * (b - m) * x / ((a2 - 1) * a2);
    const dOdd = -(a + (m - 1)) * (a + b + (m - 1)) * x / ((a2 - 2) * (a2 - 1));   // d2m-1
    const bm = dEven + (a * (3 * m + 1) + 2 * m * (2 * m + 1) - m * (a + m) * x + (a + m) * lam) / (a2 * (a2 + 1));
    const am = -dOdd * dEven;
    d = bm + am * d;
    if (Math.abs(d) < TINY) d = TINY;
    d = 1 / d;
    c = bm + am / c;
    if (Math.abs(c) < TINY) c = TINY;
    const del = c * d;
    f *= del;
    if (Math.abs(del - 1) <= 2.3e-16) break;
    /* a term that overflowed made f NaN, which no later term changes */
    if (Number.isNaN(f)) break;
    if ((m & CLOCK_EVERY) === CLOCK_EVERY) inTime();
  }
  return 1 / f;
}

/* One parameter large, q, and the other, p, not. In u = -ln(1 - t) the
   integral of t^(p-1) (1-t)^(q-1) is that of u^(p-1) e^(-wu) times
   [sinh(u/2) / (u/2)]^(p-1), w = q + (p-1)/2, and that factor's series in
   u^2 makes I_s(p, q) a sum of incomplete gammas at w ln(1/(1-s)):

     I = R sum_j c_j (p)_2j w^-2j P(p + 2j, z),   1 - I = the same with Q,
     z = -w log1p(-s),   R = Gamma(p + q) / (Gamma(q) w^p),

   c_j the coefficients of exp((p-1) ln(sinh(u/2)/(u/2))) in u^2j. A term is
   about (p^3 / 24w^2)^j / j! of the first, or (2j)! / (2 pi w)^2j for a small
   p; both tails come out directly, from s itself. It is the expansion
   Algorithm 708 uses for one parameter much larger than the other (A. R.
   DiDonato and A. H. Morris, ACM Transactions on Mathematical Software 18,
   1992); the coefficients here come from the series below. */

/* B_2n / (2n (2n)!), n = 1, 2, ...: ln(sinh(u/2) / (u/2)) = sum of these times u^2n */
const SINH_LOG = [1 / 24, -1 / 2880, 1 / 181440, -1 / 9676800, 1 / 479001600, -691 / 15692092416000,
  1 / 1046139494400, -3617 / 170729965486080000];

/* ln R by Stirling's series in w (with Bernoulli polynomials, Gamma(w + c)
   for c = (p+1)/2 and (1-p)/2), which has only even powers:
   ln R = -sum_m B_2m+1(1/2 + p/2) / (m (2m+1) w^2m). Row m holds that
   polynomial in y = p/2, divided by m (2m+1), highest power first. */
const ODD_BERNOULLI = [
  [1 / 3, -1 / 12],
  [1 / 10, -1 / 12, 7 / 480],
  [1 / 21, -1 / 12, 7 / 144, -31 / 4032],
  [1 / 36, -1 / 12, 49 / 480, -31 / 576, 127 / 15360],
  [1 / 55, -1 / 12, 7 / 40, -31 / 160, 127 / 1280, -511 / 33792],
];

/* Where the expansion is used: q this large, and p^3 below q^2 / 1000 */
const LARGE_Q = 1e4;

/* [I_s(p, q), 1 - I_s(p, q)] for a large q, from s (s = 1 - t of the
   large parameter's side is never formed: within 1/q of 1 it has lost the
   digits the function turns on). */
function betaIncLargeQ(p, q, s) {
  const w = q + (p - 1) / 2;
  const z = -w * Math.log1p(-s);
  const y = p / 2;
  let lnR = 0;
  let wm = 1;
  for (const row of ODD_BERNOULLI) {
    wm /= w * w;
    let v = 0;
    for (const k of row) v = v * y * y + k;
    lnR -= v * y * wm;
  }
  const R = Math.exp(lnR);
  const c = [1];
  let pw = 1;   // (p)_2j / w^2j
  let sumP = 0;
  let sumQ = 0;
  for (let j = 0; j <= SINH_LOG.length; j++) {
    if (j > 0) {
      let cj = 0;
      for (let n = 1; n <= j; n++) cj += n * SINH_LOG[n - 1] * c[j - n];
      c.push((p - 1) * cj / j);
      pw *= (p + (2 * j - 2)) * (p + (2 * j - 1)) / (w * w);   // p + 2j - 2 as written loses a small p's digits
    }
    const [P, Q] = gammaInc(p + 2 * j, z);
    const tP = c[j] * pw * P;
    const tQ = c[j] * pw * Q;
    sumP += tP;
    sumQ += tQ;
    if (Math.abs(tP) <= 1e-17 * Math.abs(sumP) && Math.abs(tQ) <= 1e-17 * Math.abs(sumQ)) break;
  }
  return [Math.min(1, R * sumP), Math.min(1, R * sumQ)];
}

/* One parameter, p, at most 1. I_s(p, q) is then near 1 for all but the
   smallest s (at p = 1e-8 it is above 0.999999 from s = 1e-40 on), and the
   continued fraction below would give 1 - I as 1 minus a number near 1, off
   in its leading digits (5e-7 at p = 1e-8, 7e-3 at 1e-12). Here 1 - I is
   summed directly, as Algorithm 708 does: for s below 0.3 by the expansion
   above, after q is raised to 20 or more by
     1 - I_s(p, q) = 1 - I_s(p, q + n) + sum_(i<n) s^p t^(q+i) / ((q+i) B(p, q+i))
   (DLMF 8.17.21; the terms are positive, each the one before times
   t (p+q+i)/(q+i+1)), and from s = 0.3 by the power series of
   1 - I_s(p, q) = I_t(q, p) in t = 1 - s,
     t^q / B(q, p) sum_j (1 - p)_j t^j / (j! (q + j)),
   whose terms are positive for p <= 1. */
function betaIncSmallP(p, q, s, t) {
  let J;
  if (s < 0.3) {
    const n = q < 20 ? Math.ceil(20 - q) : 0;
    J = betaIncLargeQ(p, q + n, s)[1];
    if (n > 0) {
      let term = Math.exp(p * Math.log(s) + q * Math.log1p(-s) - Math.log(q) - lbeta(p, q));
      for (let i = 0; i < n; i++) { J += term; term *= t * (p + q + i) / (q + i + 1); }
    }
  } else {
    let sum = 0;
    let c = 1;
    for (let j = 0; j < 2000; j++) {
      const term = c / (q + j);
      sum += term;
      if (term <= 1e-17 * sum) break;
      c *= t * (j + 1 - p) / (j + 1);
    }
    J = Math.exp(q * Math.log(t) - lbeta(q, p)) * sum;
  }
  J = Math.min(1, J);
  return [1 - J, J];
}

/* ---- both parameters large: Temme's uniform expansion -----------------------
   With a <= b (else the two swap), r = a + b, x0 = a/r and eta defined by
     r eta^2 / 2 = a ln(x0/t) + b ln((1 - x0)/(1 - t)),  of the sign of t - x0,
   the density in eta is sqrt(r/2pi) e^(-r eta^2/2) e^dS h(eta), with
   dS = S(r) - S(a) - S(b) from Stirling's corrections and
   h(eta) = sqrt(x0 (1 - x0)) eta / (t - x0), h(0) = 1. Integrating by parts
   over and over (N. M. Temme, "Incomplete Laplace integrals: uniform
   asymptotic expansion with application to the incomplete beta function",
   SIAM J. Math. Anal. 18 (1987); DLMF 8.18(ii)),
     I_x(a, b) = erfc(-eta sqrt(r/2))/2 - R,   1 - I = erfc(eta sqrt(r/2))/2 + R,
     R = e^dS e^(-r eta^2/2) / sqrt(2 pi r) sum_k g_k(eta) / r^k,
   g_0 = (h(eta) - 1)/eta, g_k+1 = (g_k'(eta) - g_k'(0))/eta. In
   w = t/x0 - 1 and zeta = eta / sqrt(kappa), kappa = a/b,
     zeta^2 = w^2 (1 + sum_(n>=3) d_n w^(n-2)),  d_n = 2((-1)^n + kappa^(n-1)) / (n (1 + kappa)),
   and h = zeta / w(zeta) = sum_n c_n zeta^n (its coefficients and the G_k's
   are the uniform expansions' section above); then
     R = e^dS e^(-r eta^2/2) / sqrt(2 pi kappa r) sum_k G_k(zeta) / (kappa r)^k,
     G_k(zeta) = sum_m (m+2)(m+4)...(m+2k) c_(m+2k+1) zeta^m.
   kappa r = a (1 + kappa) is at least a, so the terms fall as a^-k; the
   series in zeta converges for |zeta| to about 2.5 and is used for |w| up
   to 0.3, beyond which the continued fraction converges fast. The
   coefficients depend on kappa alone and are kept for the last kappa. */

const UNIFORM_MIN = 100;   // both parameters at least this
const UNIFORM_W = 0.3;     // |t/x0 - 1| at most this
let uniformLast = null;

/* The G_k's coefficients for this kappa, kept for the last kappa. */
function uniformCoefficients(kappa) {
  if (uniformLast && uniformLast.kappa === kappa) return uniformLast.g;
  uniformLast = { kappa, g: uniformRows(kappa) };
  return uniformLast.g;
}

/* v - ln(1 + v), by the series of atanh where the two would cancel:
   ln(1 + v) = 2 atanh(s), s = v/(2 + v), so v - ln(1 + v) = v s - 2(s^3/3 + s^5/5 + ...). */
function xMinusLog1p(v) {
  if (Math.abs(v) > 0.5) return v - Math.log1p(v);
  const s = v / (2 + v);
  const s2 = s * s;
  let pw = s * s2;
  let sum = 0;
  for (let k = 3; k < 200; k += 2) {
    const term = pw / k;
    sum += term;
    if (Math.abs(term) <= 1e-17 * Math.abs(sum)) break;
    pw *= s2;
  }
  return v * s - 2 * sum;
}

/* a - (a + b) x, from whichever of x and y = 1 - x is the smaller (the
   one known to its last bit), with the sum and the product kept exact: a
   rounding of (a + b) x is an error of eps a, which at a = 1e20 is a
   millionth of the distribution's spread. */
function meanOffset(a, b, x, y) {
  let scale = 1;
  if (a + b > 1e290) { scale = 2 ** 600; a /= scale; b /= scale; }   // clear of overflow in the splitting
  const r = a + b;
  const bv = r - a;
  const re = (a - (r - bv)) + (b - bv);   // a + b = r + re exactly
  if (x <= y) {
    const p = twoProduct(r, x);
    return ((a - p) - ddLo - re * x) * scale;
  }
  const p = twoProduct(r, y);
  return ((p - b) + ddLo + re * y) * scale;
}

/* [I_x(a, b), 1 - I_x(a, b)] for a and b both large and x near the mean,
   |x/x0 - 1| <= 0.3 on the side of the smaller parameter, or where the
   smaller tail underflows; null elsewhere. */
function betaIncUniform(a, b, x, y) {
  if (a > b) {
    const r = betaIncUniform(b, a, y, x);
    return r && [r[1], r[0]];
  }
  const lam = meanOffset(a, b, x, y);
  const w = -lam / a;
  const f = a * xMinusLog1p(w) + b * xMinusLog1p(lam / b);   // r eta^2 / 2
  if (!(Math.abs(w) <= UNIFORM_W)) {
    /* Beyond the expansion's reach the smaller tail is at most the density
       at x over its log's slope there (the log is concave), e^-f times a
       factor below 1/sqrt(a): from f = 750 on it is below the smallest
       double. There, with the shapes in the millions and up, the continued
       fraction never meets its test (its terms keep their size, and their
       product's rounding keeps it from 1) and runs all its terms; a b can
       also overflow in its front factor */
    if (f > 750) return w < 0 ? [0, 1] : [1, 0];
    return null;
  }
  const kappa = a / b;
  const kr = a * (1 + kappa);
  const zeta = (w < 0 ? -1 : 1) * Math.sqrt(2 * (f / a) / (1 + kappa));
  const g = uniformCoefficients(kappa);
  let sum = 0;
  let pw = 1;
  for (let k = 0; k < UNIFORM_K; k++) {
    const row = g[k];
    let G = 0;
    for (let m = UNIFORM_M - 1; m >= 0; m--) G = G * zeta + row[m];
    const term = G * pw;
    sum += term;
    if (Math.abs(term) <= 1e-17 * Math.abs(sum)) break;
    pw /= kr;
  }
  const dS = stirlingCorrection(a + b) - stirlingCorrection(a) - stirlingCorrection(b);
  const R = Math.exp(dS - f) / (SQRT_2PI * Math.sqrt(kr)) * sum;
  const tail = 0.5 * erfc(Math.sqrt(f));
  const clamp = (v) => Math.min(1, Math.max(0, v));
  return w < 0 ? [clamp(tail - R), clamp((1 - tail) + R)] : [clamp((1 - tail) - R), clamp(tail + R)];
}

/* [I_x(a, b), 1 - I_x(a, b)], with y = 1 - x passed in when the caller
   knows it more accurately than 1 - x can be computed. */
export function betaInc(a, b, x, y = 1 - x) {
  if (!(a > 0) || !(b > 0) || Number.isNaN(x)) return [NaN, NaN];
  if (x <= 0) return [0, 1];
  if (y <= 0) return [1, 0];
  if (a >= UNIFORM_MIN && b >= UNIFORM_MIN) {
    const u = betaIncUniform(a, b, x, y);
    if (u) return u;
  }
  /* One parameter large and the other not: the continued fractions below
     would work in 1 - x where the function changes within 1/b of x = 0
     (or in 1 - y, a the large one), where it has lost the digits needed */
  const large = Math.max(a, b);
  const small = Math.min(a, b);
  if (large >= LARGE_Q && small <= 0.1 * Math.pow(large, 2 / 3)) {
    if (b >= a) return betaIncLargeQ(a, b, x);
    const [J, I] = betaIncLargeQ(b, a, y);
    return [I, J];
  }
  /* One at most 1, p on s, the other q: the continued fraction is kept to
     where it gives I directly (s below its switch) and I is below about 0.7
     ((s q)^p, near I for a small s, at most 0.7, as in Algorithm 708), so
     that 1 - I keeps its digits. Past the switch it would give 1 - I
     itself, but slowly when q is in the thousands, its error growing to
     1e-12; the sums above give it to the last digits */
  if (small <= 1) {
    const onA = small === a;
    const s = onA ? x : y;
    if (s >= (small + 1) / (a + b + 2) || small * Math.log(s * Math.max(large, 1)) > -0.36) {
      const [Is, Js] = betaIncSmallP(small, large, s, onA ? y : x);
      return onA ? [Is, Js] : [Js, Is];
    }
  }
  /* The front factor x^a y^b / B(a, b). When both a and b are large it is
     the binomial probability of a in a + b (Loader's form) times ab/(a + b),
     which keeps its precision where a ln x + b ln y - ln B(a, b) would lose
     it to cancellation between terms of a million. With one of them small
     the direct form is the accurate one (ln B differences Stirling's
     corrections itself). */
  let front;
  if (Math.min(a, b) > 30) front = logDbinomRaw(a, a + b, x, y, b) + Math.log(a * b / (a + b));
  else {
    const lx = x < 0.5 ? Math.log(x) : Math.log1p(-y);
    const ly = y < 0.5 ? Math.log(y) : Math.log1p(-x);
    front = a * lx + b * ly - lbeta(a, b);
  }
  const lam = meanOffset(a, b, x, y);
  if (x < (a + 1) / (a + b + 2)) {
    const I = Math.min(1, Math.exp(front - Math.log(a)) * betaContinuedFraction(a, b, x, lam));
    return [I, 1 - I];
  }
  const J = Math.min(1, Math.exp(front - Math.log(b)) * betaContinuedFraction(b, a, y, -lam));
  return [1 - J, J];
}

/* ln of x^(a-1) (1-x)^(b-1) / B(a, b), the density. */
function betaLogDensity(a, b, x, y) {
  if (x <= 0 || y <= 0) return -Infinity;
  const lx = x < 0.5 ? Math.log(x) : Math.log1p(-y);
  const ly = y < 0.5 ? Math.log(y) : Math.log1p(-x);
  return (a - 1) * lx + (b - 1) * ly - lbeta(a, b);
}

/* Solve I_x(a, b) = p for x <= one half or so, starting from x0 (with
   upper, 1 - I_x(a, b) = p: the upper tail, in x all the same); returns x. */
function betaSolve(a, b, p, x0, upper = false) {
  let x = x0;
  let lo = 0;
  let hi = 1;
  const logP = Math.log(p);
  for (let it = 0; it < 300; it++) {
    const y = 1 - x;
    const [I, J] = betaInc(a, b, x, y);
    const T = upper ? J : I;
    /* T rises with x for the lower tail and falls for the upper one */
    if (upper ? T > p : T < p) lo = x; else hi = x;
    const logDens = betaLogDensity(a, b, x, y);
    const dens = Math.exp(logDens);
    const slope = upper ? -dens : dens;
    /* a density past the largest double (x^(a-1) with a < 1 at a subnormal
       x, below 1e-308) gives its step in logs */
    const sign = upper ? -1 : 1;
    const huge = dens === Infinity;
    let xn = NaN;
    if (T > 0 && dens > 0 && Number.isFinite(logDens)) {
      if (p < 1e-3) {
        /* ln of the ratio: ln T - ln p loses what the gamma's inverse does */
        const r = T / p;
        const g = r > 0 && r < Infinity ? Math.log(r) : Math.log(T) - logP;
        xn = x - (huge ? sign * g * Math.exp(Math.log(T) - logDens) : g / (slope / T));
      } else {
        let dx = huge ? sign * (T - p) * Math.exp(-logDens) : (T - p) / slope;
        const corr = 1 - 0.5 * dx * ((a - 1) / x - (b - 1) / y);
        if (corr > 0.5 && corr < 2) dx /= corr;
        xn = x - dx;
      }
      /* a step within the last bits ends it here: the test of the bracket
         below fails a step of nothing, x having just become one of its ends
         (among subnormals, the last bit is the least double) */
      if (Math.abs(xn - x) <= Math.max(4 * EPS * x, Number.MIN_VALUE)) return xn;
    }
    if (!(xn > lo && xn < hi)) {
      /* the mean in logs; split where lo hi would underflow */
      if (lo > 0 && hi / lo > 4) xn = lo * hi > 1e-300 ? Math.sqrt(lo * hi) : Math.sqrt(lo) * Math.sqrt(hi);
      else if (lo === 0) xn = hi / 4;
      else xn = 0.5 * (lo + hi);
    }
    if (Math.abs(xn - x) <= 4 * EPS * xn || xn === x) return xn;
    x = xn;
  }
  return x;
}

/* Far out in a tail a normal is no guide to x (it may be off by a hundred
   powers of ten), and x^a / (a B(a, b)), which I_x(a, b) begins with, is next
   to exact: the x that it makes p, or 0 for a p that is not so small. */
const farStart = (a, b, p) => (p < 1e-20 ? Math.exp((Math.log(p) + Math.log(a) + lbeta(a, b)) / a) : 0);

/* x with I_x(a, b) = p; returns [x, 1 - x] with the smaller of the two
   computed directly, so that quantiles near 1 keep their precision. */
export function betaIncInv(a, b, p, q = 1 - p) {
  if (!(a > 0) || !(b > 0) || Number.isNaN(p)) return [NaN, NaN];
  if (p <= 0) return [0, 1];
  if (q <= 0) return [1, 0];
  /* One parameter large: the variable on its side lies within 1/q of 1,
     past what a double holds, so the other variable is solved for, from
     either tail, starting where the leading incomplete gamma puts it */
  const large = Math.max(a, b);
  const small = Math.min(a, b);
  if (large >= LARGE_Q && small <= 0.1 * Math.pow(large, 2 / 3)) {
    const [ps, qs] = b >= a ? [p, q] : [q, p];   // the small variable's tails
    const w = large + (small - 1) / 2;
    /* below the smallest double where P(small, z) ~ z^small / Gamma(small + 1) is */
    const lnz = ((ps <= qs ? Math.log(ps) : Math.log1p(-qs)) + lgamma(small + 1)) / small;
    const s0 = lnz - Math.log(w) < -745 ? 0 : -Math.expm1(-gammaIncInv(small, ps, qs) / w);
    if (!(s0 > 0)) return b >= a ? [0, 1] : [1, 0];
    const s = ps <= qs ? betaSolve(small, large, ps, s0) : betaSolve(small, large, qs, s0, true);
    return b >= a ? [s, 1 - s] : [1 - s, s];
  }
  /* the starting point, and from it which variable to solve for */
  let x;
  let y;
  if (a >= 1 && b >= 1) {
    const z = p < q ? -normQuantile(p) : normQuantile(q);
    const lam = (z * z - 3) / 6;
    const h = 2 / (1 / (2 * a - 1) + 1 / (2 * b - 1));
    const w = z * Math.sqrt(h + lam) / h - (1 / (2 * b - 1) - 1 / (2 * a - 1)) * (lam + 5 / 6 - 2 / (3 * h));
    const e = Math.exp(2 * w);
    if (Number.isFinite(e)) {
      x = a / (a + b * e);
      y = b * e / (a + b * e);
    } else {
      x = 0;
      y = 1;
    }
  } else {
    const lnab = Math.log(a + b);
    const t = Math.exp(a * (Math.log(a) - lnab)) / a;
    const u = Math.exp(b * (Math.log(b) - lnab)) / b;
    const w = t + u;
    if (p < t / w) {
      x = Math.pow(a * w * p, 1 / a);
      if (x === 0) return [0, 1];   // below the smallest double
      y = 1 - x;
    } else {
      y = Math.pow(b * w * q, 1 / b);
      if (y === 0) return [1, 0];
      x = 1 - y;
    }
  }
  /* Solved against the smaller of p and q, which is the one that is exact:
     1 - 1e-100 is 1 in floating point, and a solve against it finds any x
     whose I rounds to 1. Each side starts from its own variable, which stays
     a good start when its complement rounds to 1. */
  if (p <= q) {
    const xs = betaSolve(a, b, p, farStart(a, b, p) || (x > 0 && x < 1 ? x : a / (a + b)));
    return [xs, 1 - xs];
  }
  const ys = betaSolve(b, a, q, farStart(b, a, q) || (y > 0 && y < 1 ? y : b / (a + b)));
  return [1 - ys, ys];
}

/* ---- small helpers ----------------------------------------------------------- */

/* ln(1 - e^x) for x < 0, accurate at both ends. */
export function log1mexp(x) {
  return x > -Math.LN2 ? Math.log(-Math.expm1(x)) : Math.log1p(-Math.exp(x));
}

/* ln(1 + e^x) without overflow. */
export function log1pexp(x) {
  if (x <= -37) return Math.exp(x);
  if (x <= 18) return Math.log1p(Math.exp(x));
  if (x <= 33.3) return x + Math.exp(-x);
  return x;
}
