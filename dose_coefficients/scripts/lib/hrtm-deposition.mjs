/*
  The deposition model of the Human Respiratory Tract Model: Publication 66
  (ICRP, 1994) Chapter 5 and Annex D, with its errata in Publication 71 and in
  Supporting Guidance 3 (the mean free path and the viscosity of air), and the
  nasal deposit shared 65 : 35 between ET1 and ET2 as in Publication 130
  (para A15).

  dose_coefficients/scripts/gen-dose-icrp103.mjs uses it for the one deposition Publication 158
  needs and does not tabulate: thoron progeny's accumulation mode at home
  (AMTD 200 nm, σg 1.8). Table C.1's 200 nm row is radon progeny's (σg 2.0).
  For the aerosols of Table C.1 it reproduces the table to 0.4 % (root mean
  square of its 120 values; within 1 % for the 200 nm rows, 2 % for all). The
  particles are those of Table 32.2: grown by the hygroscopic growth factor as
  they enter the nose, with unit density and shape factor, so that their
  aerodynamic and thermodynamic diameters are one; the unattached clusters
  (1 nm, σg 1.3) likewise. Only breathing through the nose is modelled, at
  sleep, sitting and light exercise: the time budget at home has no heavy
  exercise, the one level at which a nose breather breathes through the mouth
  too.
*/

/* Publication 66 Table 15, the male subjects: the functional residual
   capacity and the dead spaces of the ET, BB and bb regions (mL), the scaling
   factors of the airways (SFt, SFb, SFA), and at each level of exercise the
   tidal volume (mL), the ventilation rate (m3 h-1) and the inspiratory flow
   (mL s-1). The females' functional residual capacities are FRC_FEMALE. */
export const SUBJECTS = {
  '3 mo': { FRC: 148, ET: 2.6, BB: 4.5, bb: 6.8, SFt: 2.68, SFb: 1.67, SFA: 2.58, levels: { sleep: [39, 0.09, 50], light: [66, 0.19, 106] } },
  '1 y': { FRC: 244, ET: 4.7, BB: 6.8, bb: 8.7, SFt: 2.20, SFb: 1.55, SFA: 2.30, levels: { sleep: [74, 0.15, 83], sitting: [102, 0.22, 122], light: [127, 0.35, 194] } },
  '5 y': { FRC: 767, ET: 13.3, BB: 15.5, bb: 16.7, SFt: 1.55, SFb: 1.30, SFA: 1.63, levels: { sleep: [174, 0.24, 133], sitting: [213, 0.32, 178], light: [244, 0.57, 317] } },
  '10 y': { FRC: 1484, ET: 25, BB: 26, bb: 26, SFt: 1.26, SFb: 1.16, SFA: 1.31, levels: { sleep: [304, 0.31, 172], sitting: [333, 0.38, 211], light: [583, 1.12, 622] } },
  '15 y': { FRC: 2677, ET: 45, BB: 44, bb: 41, SFt: 1.04, SFb: 1.03, SFA: 1.07, levels: { sleep: [500, 0.42, 233], sitting: [533, 0.48, 267], light: [1000, 1.38, 767] } },
  adult: { FRC: 3301, ET: 50, BB: 49, bb: 47, SFt: 1, SFb: 1, SFA: 1, levels: { sleep: [625, 0.45, 250], sitting: [750, 0.54, 300], light: [1250, 1.5, 833] } },
};
export const FRC_FEMALE = { '15 y': 2325, adult: 2681 };
export const REGIONS = ['ET1', 'ET2', 'BB', 'bb', 'AI'];

const KB = 1.380658e-16; // erg K-1
const TEMPERATURE = 310.15; // K
const MU = 1.88e-4; // P, the viscosity of air
const LAMBDA = 0.0683; // um, the mean free path of air
// Eq. D.14: the slip correction, d in um.
const slip = (d) => 1 + (LAMBDA / d) * (2.514 + 0.8 * Math.exp(-0.55 * d / LAMBDA));
// Eq. D.11: the diffusion coefficient, cm2 s-1, with Eq. D.15's diameter in the slip correction.
const diffusion = (d) => KB * TEMPERATURE * slip(d * (1 + 3 * Math.exp(-2.2e3 * d))) / (3 * Math.PI * MU * d * 1e-4);
// Eq. 12: the inhalability in still air.
const inhalability = (d) => 1 - 0.5 * (1 - 1 / (7.6e-4 * d ** 2.8 + 1));
// Eq. D.44: the enhancement of thermodynamic deposition in the bronchi by their non-laminar flow (Ψth of Tables 12 and 13).
const psi = (d) => 1 + 100 * Math.exp(-(Math.log10(100 + 10 / d ** 0.9) ** 2));
const e1 = (a, r, p) => 1 - Math.exp(-a * r ** p);
const e2 = (a, r, p) => 1 - 1 / (a * r ** p + 1);

/* The filters of the nasal pathway, in and out, for a particle of diameter d
   (um) and diffusion coefficient D, as [region, efficiency, share of the
   tidal air that reaches it]: the aerodynamic and thermodynamic efficiencies
   of Table 12, combined as the root of the sum of their squares, and the
   dead spaces and residence times of Eqs. 13-16. */
function filters(s, [VT, , flow], d, D) {
  const grow = 1 + VT / s.FRC, half = 1 + 0.5 * VT / s.FRC;
  const tB = s.BB / flow * half, tb = s.bb / flow * half, tA = (VT - s.ET - (s.BB + s.bb) * grow) / flow;
  const both = (a, t) => Math.sqrt(a * a + t * t);
  const et1 = both(0.5 * e2(3.0e-4, d * d * flow * s.SFt ** 3, 1), 0.5 * e1(18, D * (flow * s.SFt) ** -0.25, 0.5));
  const et2 = both(e2(5.5e-5, d * d * flow * s.SFt ** 3, 1.17), e1(15.1, D * (flow * s.SFt) ** -0.25, 0.538));
  const bbThermo = e1(22.02 * s.SFt ** 1.24 * psi(d), D * tB, 0.6391);
  const BBin = both(e1(4.08e-6, d * d * flow * s.SFt ** 2.3, 1.152), bbThermo);
  const BBout = both(e1(2.04e-6, d * d * flow * s.SFt ** 2.3, 1.152), bbThermo);
  const bb = both(e1(0.1147, (0.056 + tb ** 1.5) * d ** (tb ** -0.25), 1.173), e1(-76.8 + 167 * s.SFb ** 0.65, D * tb, 0.5676));
  const AI = both(e1(0.146 * s.SFA ** 0.98, d * d * tA, 0.6495), e1(170 + 103 * s.SFA ** 2.13, D * tA, 0.6101));
  const toBB = 1 - s.ET / VT, tobb = 1 - (s.ET + s.BB * grow) / VT, toAI = 1 - (s.ET + (s.BB + s.bb) * grow) / VT;
  return [['ET1', et1, 1], ['ET2', et2, 1], ['BB', BBin, toBB], ['bb', bb, tobb], ['AI', AI, toAI],
    ['bb', bb, tobb], ['BB', BBout, toBB], ['ET2', et2, 1], ['ET1', et1, 1]];
}

/* Eq. 5: what each region takes of what is left of the inhaled particles. */
function deposit(s, level, d) {
  const out = { ET1: 0, ET2: 0, BB: 0, bb: 0, AI: 0 };
  let pass = inhalability(d);
  for (const [region, eff, share] of filters(s, level, d, diffusion(d))) { out[region] += share * eff * pass; pass *= 1 - eff; }
  return out;
}

/**
 * Regional deposition (fractions of the inhaled activity) of an aerosol whose
 * activity is log-normal in diameter with median `median` (um) and geometric
 * standard deviation `sigma`, for subject `sub` (a key of SUBJECTS) at one
 * level of exercise. The log-normal is integrated on 801 points over seven
 * standard deviations either side; the nasal deposit is shared 65 : 35.
 */
export function levelDeposition(sub, level, median, sigma) {
  const s = SUBJECTS[sub], br = s.levels[level];
  if (!br) throw new Error(`hrtm-deposition: no ${level} for ${sub}`);
  const out = { ET1: 0, ET2: 0, BB: 0, bb: 0, AI: 0 };
  const n = 801, span = 7, ls = Math.log(sigma);
  let wsum = 0;
  for (let i = 0; i < n; i++) {
    const z = -span + 2 * span * i / (n - 1), w = Math.exp(-z * z / 2);
    const r = deposit(s, br, median * Math.exp(z * ls));
    for (const k of REGIONS) out[k] += w * r[k];
    wsum += w;
  }
  for (const k of REGIONS) out[k] /= wsum;
  const et = out.ET1 + out.ET2;
  out.ET1 = 0.65 * et;
  out.ET2 = 0.35 * et;
  return out;
}

/**
 * The deposition averaged over a time budget, weighted by the volume breathed
 * at each level: `hours` = { sleep, sitting, light } (any unit of time).
 */
export function budgetDeposition(sub, hours, median, sigma) {
  const out = { ET1: 0, ET2: 0, BB: 0, bb: 0, AI: 0 };
  let total = 0;
  for (const [level, h] of Object.entries(hours)) {
    if (!h) continue;
    const w = h * SUBJECTS[sub].levels[level][1], r = levelDeposition(sub, level, median, sigma);
    for (const k of REGIONS) out[k] += w * r[k];
    total += w;
  }
  for (const k of REGIONS) out[k] /= total;
  return out;
}
