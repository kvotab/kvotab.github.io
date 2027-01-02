/* ==========================================================================
   arsred-exempel.js — det påhittade bolaget

   Den som vill se vad sidan gör innan bokföringen är exporterad får ett bolag
   som inte finns, med fyra års böcker och färdiga texter. Bokföringen läses ur
   en SIE-fil, precis som en egen. Den skrivs av arsredovisning/tests/books.js.

   Inget av det sparas. När en egen bok läses in, eller när någon börjar om, är
   det borta.
   ========================================================================== */

const KVOT_ARSRED_EXEMPEL = (() => {
  'use strict';

  const B = KVOT_ARSRED_BYGG;
  const S = KVOT_ARSRED_SIDA;
  const UI = KVOT_ARSRED_BYGG_UI;
  const $ = (id) => document.getElementById(id);

  const FIL = './arsredovisning/exempel/exempelkonsult.se';

  const FALT = Object.freeze({
    'bygg-sate': 'Uppsala',
    'bygg-verksamhet': 'Bolaget säljer konsulttjänster inom projektledning till företag och kommuner i Uppsala län.',
    'bygg-handelser': 'Bolaget har under året skrivit avtal med två nya kunder.',
    'bygg-kommentar-flerar': 'Nettoomsättningen ökade med mer än 30 procent 2023/24 och 2024/25, när bolaget anställde och tog större uppdrag.',
    'bygg-disp-utdelning': '200 000',
    'bygg-antal-aktier': '1 000',
    'bygg-anstallda': '2',
    'bygg-anstallda-fg': '2',
    'bygg-ort': 'Uppsala',
    'bygg-datum': '2026-10-05',
    'bygg-intyg-arsstamma': '2026-10-28',
    'bygg-intyg-tilltalsnamn': 'Kim',
    'bygg-intyg-efternamn': 'Exempelsson',
    'bygg-intyg-roll': 'Styrelseledamot',
  });

  const PERSONER = Object.freeze([
    { tilltalsnamn: 'Kim', efternamn: 'Exempelsson', roll: 'Styrelseledamot' },
    { tilltalsnamn: 'Robin', efternamn: 'Exempelsson', roll: 'Styrelseledamot' },
  ]);

  async function visa() {
    const svar = await fetch(FIL);
    if (!svar.ok) throw new Error(`${FIL}: ${svar.status}`);
    const { text, encoding } = B.decodeSie(new Uint8Array(await svar.arrayBuffer()));
    /* Den som läst in sin egen bokföring under tiden ska ha den kvar. */
    if (UI.state.book) return;
    const book = B.parseSie(text);
    book.kodning = encoding;
    UI.tom();
    Object.assign(UI.state, { book, exempel: true });
    UI.efterBokforing({ ny: true });
    UI.laggIn(FALT, PERSONER, 'exempel');
    UI.efterBokforing();
    KVOT_ARSRED_UTKAST.ritaLista();
    $('utkast-status').textContent = '';
    $('ar-steg').querySelector('a').focus({ preventScroll: true });
  }

  S.handlingar({ 'exempel:visa': visa });

  return { visa, FALT, PERSONER };
})();
