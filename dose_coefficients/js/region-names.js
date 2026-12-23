/*
  dose_coefficients.html: the source regions in words.

  The publications' and DCAL's tables name the places in the body where
  activity decays by codes: St-cont, Bronchi-q, BBi-seq, T-bone-V. The page
  writes them out where a reader meets them (the Decay chain tab, what e is
  made of) with the code beside. The ICRP 103 system's are those of
  Publication 133 (its Table A.3), the ICRP 60 system's those of DCAL
  (regions.js). Pure: dose_coefficients/tests/test-numbers.mjs reads it too.
*/

const NAMES = {
  /* ---- ICRP 103: Publication 133 ---- */
  'O-cavity': 'Oral cavity', 'O-mucosa': 'Oral mucosa', 'Teeth-S': 'Teeth, surface', 'Teeth-V': 'Teeth, volume', Tongue: 'Tongue', Tonsils: 'Tonsils',
  'Oesophag-s': 'Oesophagus, slow transit', 'Oesophag-f': 'Oesophagus, fast transit', 'Oesophag-w': 'Oesophagus wall',
  'St-cont': 'Stomach contents', 'St-mucosa': 'Stomach mucosa', 'St-wall': 'Stomach wall',
  'SI-cont': 'Small intestine contents', 'SI-mucosa': 'Small intestine mucosa', 'SI-wall': 'Small intestine wall', 'SI-villi': 'Small intestine villi',
  'RC-cont': 'Right colon contents', 'RC-mucosa': 'Right colon mucosa', 'RC-wall': 'Right colon wall',
  'LC-cont': 'Left colon contents', 'LC-mucosa': 'Left colon mucosa', 'LC-wall': 'Left colon wall',
  'RS-cont': 'Rectosigmoid colon contents', 'RS-mucosa': 'Rectosigmoid colon mucosa', 'RS-wall': 'Rectosigmoid colon wall',
  'ET1-sur': 'Front of the nose, surface', 'ET2-sur': 'Back of the nose and throat, surface', 'ET2-bnd': 'Back of the nose and throat, bound', 'ET2-seq': 'Back of the nose and throat, sequestered',
  'LN-ET': 'Lymph nodes of the nose and throat', Bronchi: 'Bronchi, surface', 'Bronchi-b': 'Bronchi, bound', 'Bronchi-q': 'Bronchi, sequestered',
  Brchiole: 'Bronchioles, surface', 'Brchiole-b': 'Bronchioles, bound', 'Brchiole-q': 'Bronchioles, sequestered', ALV: 'Alveolar-interstitial region',
  'LN-Th': 'Lymph nodes of the thorax', Lungs: 'Lungs', Adrenals: 'Adrenals', Blood: 'Blood',
  'C-bone-S': 'Cortical bone, surface', 'C-bone-V': 'Cortical bone, volume', 'T-bone-S': 'Trabecular bone, surface', 'T-bone-V': 'Trabecular bone, volume',
  'C-marrow': 'Marrow of cortical bone', 'T-marrow': 'Marrow of trabecular bone', 'R-marrow': 'Red (active) marrow', 'Y-marrow': 'Yellow (inactive) marrow',
  Brain: 'Brain', Breast: 'Breast', 'Eye-lens': 'Lens of the eye', 'GB-wall': 'Gallbladder wall', 'GB-cont': 'Gallbladder contents', 'Ht-wall': 'Heart wall',
  Kidneys: 'Kidneys', Liver: 'Liver', 'LN-Sys': 'Systemic lymph nodes', Ovaries: 'Ovaries', Pancreas: 'Pancreas', 'P-gland': 'Pituitary gland', Prostate: 'Prostate',
  'S-glands': 'Salivary glands', Skin: 'Skin', Spleen: 'Spleen', Testes: 'Testes', Thymus: 'Thymus', Thyroid: 'Thyroid', Ureters: 'Ureters',
  'UB-wall': 'Urinary bladder wall', 'UB-cont': 'Urinary bladder contents', Uterus: 'Uterus', Adipose: 'Adipose tissue', Cartilage: 'Cartilage', Muscle: 'Muscle',
  'ET1-wall': 'Front of the nose, wall', 'ET2-wall': 'Back of the nose and throat, wall', 'Lung-Tis': 'Lung tissue', 'RT-air': 'Air of the respiratory tract',
  // What a systemic model does not name.
  Other: 'All other tissues',
  /* ---- ICRP 60: DCAL ---- */
  UB_Cont: 'Urinary bladder contents', UB_Wall: 'Urinary bladder wall',
  'C_Bone-S': 'Cortical bone, surface', 'C_Bone-V': 'Cortical bone, volume', 'T_Bone-S': 'Trabecular bone, surface', 'T_Bone-V': 'Trabecular bone, volume',
  Breasts: 'Breasts', St_Cont: 'Stomach contents', St_Wall: 'Stomach wall', SI_Cont: 'Small intestine contents', SI_Wall: 'Small intestine wall',
  ULI_Cont: 'Upper large intestine contents', ULI_Wall: 'Upper large intestine wall', LLI_Cont: 'Lower large intestine contents', LLI_Wall: 'Lower large intestine wall',
  'BBi-gel': 'Bronchi, fast mucus', 'BBi-sol': 'Bronchi, slow mucus', 'BBi-bnd': 'Bronchi, bound', 'BBi-seq': 'Bronchi, sequestered',
  'bbe-gel': 'Bronchioles, fast mucus', 'bbe-sol': 'Bronchioles, slow mucus', 'bbe-bnd': 'Bronchioles, bound', 'bbe-seq': 'Bronchioles, sequestered',
  AI: 'Alveolar-interstitial region', Lng_Cont: 'Air of the lungs', Lng_Tiss: 'Lung tissue', NP_Cont: 'Nasopharynx', TB_Cont: 'Trachea and bronchi', P_Cont: 'Pulmonary region',
  LN_Lung: 'Lymph nodes of the lungs', R_Marrow: 'Red (active) marrow', GB_Cont: 'Gallbladder contents', GB_Wall: 'Gallbladder wall', Ht_Cont: 'Heart contents', Ht_Wall: 'Heart wall', Ut_Cont: 'Uterus contents', Ut_Wall: 'Uterus wall',
  Body_Tis: 'The whole body', 'BT-Soft': 'The body’s soft tissues',
};

/** A source region in words; one the lists do not have, as it is written. */
export const regionName = (code) => (Object.hasOwn(NAMES, code) ? NAMES[code] : String(code ?? ''));
/** Whether the words say more than the code does: 'Liver' is its own name. */
export const regionCoded = (code) => Object.hasOwn(NAMES, code) && NAMES[code].toLowerCase() !== String(code).toLowerCase();
