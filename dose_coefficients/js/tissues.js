/*
  The ages and the tissues of the effective dose, for the engines and the
  page alike: the six ages of intake of the ICRP's coefficients for members
  of the public and their commitment periods, the tissue weighting factors of Publications 60 and 103
  with their remainder tissues, and the rows of a tissue table in the order
  the page shows them. Nothing here reads data or computes: dose60.js,
  dose103.js and external.js make the effective dose from these, and the
  tables and the Batch tab list the same tissues by the same weights.
*/

/** The ages of intake, days: 3 months, 1, 5, 10 and 15 years, and the adult. */
export const AGES = [100, 365, 1825, 3650, 5475, 7300];
/** The ages of the reference individuals (phantoms), days: the newborn first. */
export const PHANTOM_AGES = [0, 365, 1825, 3650, 5475, 7300];
/* 9125 days: the adult of an element whose model takes 25 years as the adult age. */
export const AGE_LABEL = { 100: '3 months', 365: '1 year', 1825: '5 years', 3650: '10 years', 5475: '15 years', 7300: 'Adult', 9125: 'Adult' };
/** The commitment period of an intake at an age, days: to age 70 for a child, 50 years for an adult. */
export const commitment = (intakeAge) => (intakeAge < 7300 ? 25550 - intakeAge : 18250);

/* ---- ICRP 60 -------------------------------------------------------------------- */
export const W_60 = {
  Gonads: 0.20, 'Red marrow': 0.12, Colon: 0.12, Lung: 0.12, Stomach: 0.12, Bladder: 0.05, Breast: 0.05,
  Liver: 0.05, Oesophagus: 0.05, Thyroid: 0.05, Skin: 0.01, 'Bone surface': 0.01,
};
export const W_REMAINDER_60 = 0.05;

/* Remainder tissues and their masses in grams at the reference ages (newborn,
   1, 5, 10 and 15 years, adult), as the ICRP's database of dose coefficients
   weights them (read off its remainder and tissue doses; README): the
   phantoms' organ masses, ICRP 23's for the adult, but the muscle 40 % of a
   body of 3.4, 9.8, 19, 32, 52.5 and 70 kg (the phantoms' own: 0.76, 2.5, 5,
   11, 22 and 28 kg) and the ET airways 1.2 to 15 g. The 3-month-old's are
   100/365 of the way from the newborn's to the 1-year-old's. (A mean shows
   the ratios of its weights only: the newborn's muscle and airways are the
   ones that make the 3-month-old's ratios so.) No thymus: its dose is the
   oesophagus's, which has a weighting factor of its own. */
export const REMAINDER_60 = {
  Adrenals: [5.83, 3.52, 5.27, 7.22, 10.5, 14], Brain: [352, 884, 1260, 1360, 1410, 1400],
  ET: [1.2, 2.1, 4.1, 6.8, 11, 15], 'Small intestine': [32.6, 84.9, 169, 286, 516, 640],
  Kidneys: [22.9, 62.9, 116, 173, 248, 310], Muscle: [1360, 3920, 7600, 12800, 21000, 28000],
  Pancreas: [2.8, 10.3, 23.6, 30, 64.9, 100], Spleen: [9.11, 25.5, 48.3, 77.4, 123, 180],
  Uterus: [3.85, 1.45, 2.7, 4.16, 80, 80],
};
/* External exposure by Federal Guidance Report 12: the remainder of ICRP 72
   without the extrathoracic airways, which the report's phantom has no dose
   for, and with the thymus (the phantom has an oesophagus of its own):
   mass-weighted with the adult masses, grams, and the splitting rule. */
export const REMAINDER_FGR12 = { Adrenals: 14, Brain: 1400, 'Small intestine': 640, Kidneys: 310, Muscle: 28000, Pancreas: 100, Spleen: 180, Thymus: 20, Uterus: 80 };

/* ---- ICRP 103 ------------------------------------------------------------------- */
export const W_103 = {
  'Red marrow': 0.12, Colon: 0.12, Lung: 0.12, Stomach: 0.12, Breast: 0.12, Gonads: 0.08, Bladder: 0.04,
  Oesophagus: 0.04, Liver: 0.04, Thyroid: 0.04, 'Bone surface': 0.01, Brain: 0.01, 'Salivary glands': 0.01, Skin: 0.01,
};
export const W_REMAINDER_103 = 0.12;
/* The remainder: the mean of these thirteen (the prostate of the male, the uterus of the female). */
export const REMAINDER_103 = ['Adrenals', 'Extrathoracic region', 'Gallbladder', 'Heart', 'Kidneys', 'Lymphatic nodes',
  'Muscle', 'Oral mucosa', 'Pancreas', 'Prostate/uterus', 'Small intestine', 'Spleen', 'Thymus'];

/* ---- the rows of a tissue table ------------------------------------------------ */
/* weighted: [tissue, weighting factor]; remainder: its tissues; other: the
   rows outside the effective dose or behind one of its terms.

   External exposure's tissues (ext): the reports' phantoms are hermaphrodite.
   FGR 15 has the ICRP 103 tissues but the eye lens and ureters, and the
   testes, ovaries, prostate and uterus apart; FGR 12 the ICRP 60 ones but
   the extrathoracic airways, and the gallbladder and the heart besides --
   with an oesophagus of its own, so that the thymus is one of the remainder. */
const ROWS_60 = {
  weighted: Object.entries(W_60), remainder: Object.keys(REMAINDER_60),
  other: ['Testes', 'Ovaries', 'Upper large intestine', 'Lower large intestine', 'Thymus'],
};
const ROWS_103 = { weighted: Object.entries(W_103), remainder: REMAINDER_103, other: ['Eye lens', 'Ureters'] };
export const TISSUE_ROWS = {
  60: ROWS_60,
  103: ROWS_103,
  ext: {
    60: { ...ROWS_60, remainder: Object.keys(REMAINDER_FGR12), other: ['Testes', 'Ovaries', 'Upper large intestine', 'Lower large intestine', 'Gallbladder', 'Heart'] },
    103: { ...ROWS_103, other: ['Testes', 'Ovaries', 'Prostate', 'Uterus'] },
  },
};
