/* What somebody fills in on the page, for each of the made-up companies of
   books.js: the fields by their ids, as they are typed. */
'use strict';

/* The consultant's, with nothing left out. */
const FIELDS = Object.freeze({
  'bygg-orgnr': '559999-9983', 'bygg-foretagsnamn': 'Exempelkonsult i Uppsala AB', 'bygg-sate': 'Uppsala', 'bygg-avgivande': 'styrelsen',
  'bygg-ar-from': '2025-07-01', 'bygg-ar-tom': '2026-06-30', 'bygg-fg-from': '2024-07-01', 'bygg-fg-tom': '2025-06-30',
  'bygg-ar2-from': '2023-07-01', 'bygg-ar2-tom': '2024-06-30', 'bygg-ar2-netto': '1 265', 'bygg-ar2-resultat': '179', 'bygg-ar2-soliditet': '92,5',
  'bygg-ar3-from': '2022-07-01', 'bygg-ar3-tom': '2023-06-30', 'bygg-ar3-netto': '812', 'bygg-ar3-resultat': '291', 'bygg-ar3-soliditet': '89,2',
  'bygg-verksamhet': 'Bolaget säljer konsulttjänster.', 'bygg-kommentar-flerar': 'Bolaget har vuxit.', 'bygg-principer': 'K2.', 'bygg-anstallda': '2', 'bygg-anstallda-fg': '2',
  'bygg-avskr-ar-InventarierVerktygInstallationer': '5', 'bygg-disp-utdelning': '200 000', 'bygg-antal-aktier': '1000', 'bygg-yttrande': 'Utdelningen är försvarlig.',
  'bygg-ort': 'Uppsala', 'bygg-datum': '2026-10-05', 'bygg-intyg-arsstamma': '2026-10-28', 'bygg-intyg-godkant': 'ja', 'bygg-intyg-tilltalsnamn': 'Kim', 'bygg-intyg-efternamn': 'Ek', 'bygg-intyg-roll': 'Styrelseledamot',
});

const older = Object.fromEntries(Object.keys(FIELDS).filter((id) => /^bygg-ar[23]-/.test(id)).map((id) => [id, '']));

const WORKSHOP = Object.freeze({
  ...FIELDS, 'bygg-orgnr': '559999-9991', 'bygg-ar-from': '2025-01-01', 'bygg-ar-tom': '2025-12-31', 'bygg-fg-from': '2024-01-01', 'bygg-fg-tom': '2024-12-31',
  'bygg-ar2-from': '2023-01-01', 'bygg-ar2-tom': '2023-12-31', 'bygg-ar3-from': '2022-01-01', 'bygg-ar3-tom': '2022-12-31',
  'bygg-datum': '2026-02-20', 'bygg-intyg-arsstamma': '2026-05-10',
});

/* The workshop's again, with every field the page has filled in. */
const EVERYTHING = Object.freeze({
  ...WORKSHOP, 'bygg-avgivande': 'vd', 'bygg-handelser': 'Ny ateljé.', 'bygg-kommentar-eget-kapital': 'Uppskrivningen är årets.', 'bygg-nyckeltal': 'Soliditet: ...',
  'bygg-disp-utdelning': '200 000', 'bygg-antal-aktier': '3000', 'bygg-anstallda': '3,5', 'bygg-klart-datum': '2026-02-18',
  'bygg-avskr-ar-HyresratterLiknandeRattigheter': '10', 'bygg-avskr-ar-ByggnaderMark': '25–50', 'bygg-avskr-procent-MaskinerAndraTekniskaAnlaggningar': '20', 'bygg-avskrivning-kommentar': 'Restvärden.',
  'bygg-tjansteuppdrag': 'huvudregeln', 'bygg-andrade-principer': 'Inga jämförelsetal är omräknade.', 'bygg-exceptionella': 'En förlust.', 'bygg-exceptionell-OvrigaRorelsekostnader': true,
  'bygg-langfristiga5': '600 000', 'bygg-langfristiga5-text': 'Lån i bank.', 'bygg-sak-foretagsinteckningar': '1 000 000', 'bygg-sak-fastighetsinteckningar': '1 500 000', 'bygg-sak-kommentar': 'För lånen.',
  'bygg-eventual': '50 000', 'bygg-eventual-text': 'Borgen.', 'bygg-narstaende': 'Lån till ledamot.', 'bygg-moderforetag': 'Moder AB.', 'bygg-handelser-efter': 'Nytt avtal.', 'bygg-ovrigt': 'Övrigt.',
  'bygg-not-kommentar-ByggnaderMark': 'Taxeringsvärde 3 000 000 kr.',
  'bygg-intyg-godkant': 'nej', 'bygg-intyg-beslut': 'Ingen utdelning lämnas.', 'bygg-intyg-datum': '2026-05-12',
});

/* A company in its first year has no year before it, and no dividend after a loss. */
const NEWCOMER = Object.freeze({
  ...FIELDS, ...older, 'bygg-orgnr': '559888-8880', 'bygg-ar-from': '2025-03-10', 'bygg-ar-tom': '2025-12-31', 'bygg-fg-from': '', 'bygg-fg-tom': '',
  'bygg-anstallda-fg': '', 'bygg-disp-utdelning': '', 'bygg-yttrande': '', 'bygg-kommentar-flerar': '', 'bygg-datum': '2026-02-20', 'bygg-intyg-arsstamma': '2026-05-10',
});

const PEOPLE = Object.freeze([{ tilltalsnamn: 'Kim', efternamn: 'Ek', roll: 'Styrelseledamot', datum: '' }]);

module.exports = { FIELDS, WORKSHOP, EVERYTHING, NEWCOMER, PEOPLE };
