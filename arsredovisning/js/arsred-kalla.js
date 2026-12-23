/* ==========================================================================
   arsred-kalla.js — var varje uppgift kommer ifrån

   En årsredovisning byggd här har flera sorters innehåll, och de är olika
   mycket värda att lita på: det som lästs ur bokföringen, det som härletts ur
   den, text som tolkats ur en tidigare årsredovisning, och det som skrivits in
   för hand. Den som ska skriva under behöver kunna se vilket som är vilket
   utan att minnas hur fältet blev ifyllt.

   Varje modul som fyller i ett fält säger till här. Den som skriver själv
   behöver inte anmäla det: ett event från ett tangentbord bär isTrusted, och
   ett som kommer från kod gör det inte. Det man skrivit själv får ingen
   märkning. Det vet man redan.
   ========================================================================== */

const KVOT_ARSRED_KALLA = (() => {
  'use strict';

  const TEXT = Object.freeze({
    bokforing: 'bokföringen',
    harlett: 'härlett',
    'fjolaret-taggat': 'fjolåret',
    'fjolaret-text': 'fjolåret, tolkat',
    forra: 'förra årets utkast',
    utkast: 'utkast',
    forval: 'förval',
    exempel: 'exempel',
  });

  const arFalt = (el) => /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) && !/^(file|checkbox|radio)$/.test(el.type);

  /** fält-id -> källa */
  const kallor = new Map();

  /**
   * Anteckna var ett fälts värde kommer ifrån.
   *
   * @param {string} id
   * @param {string} kalla - en nyckel i TEXT, eller 'manuellt'
   */
  function satt(id, kalla) {
    if (!TEXT[kalla] && kalla !== 'manuellt') return;
    kallor.set(id, kalla);
    rita(id);
  }

  const kalla = (id) => kallor.get(id) || null;

  /** Alla källor, till utkastet. */
  const alla = () => Object.fromEntries(kallor);

  function etikettFor(el) {
    const ruta = el.closest('.ar-field');
    return ruta && { ruta, etikett: ruta.querySelector(':scope > .ar-kalla') };
  }

  function sudda(id) {
    const el = document.getElementById(id);
    if (!el) return;
    delete el.dataset.kalla;
    const plats = etikettFor(el);
    if (plats && plats.etikett) plats.etikett.remove();
  }

  /**
   * Rita ut märkningen vid ett fält.
   *
   * Fält i en formulärruta får sin etikett bredvid rubriken. De som bor i en
   * tabellcell, flerårsöversiktens äldre år, får bara sin färg, eftersom en
   * etikett per cell skulle dränka tabellen. Stycket över den säger var åren
   * kommer ifrån.
   */
  function rita(id) {
    const el = document.getElementById(id);
    if (!el) return;
    const vald = kallor.get(id);
    if (!TEXT[vald]) { sudda(id); return; }
    el.dataset.kalla = vald;
    const plats = etikettFor(el);
    if (!plats) return;
    let { etikett } = plats;
    if (!etikett) {
      etikett = document.createElement('span');
      etikett.className = 'ar-kalla';
      const label = plats.ruta.querySelector(':scope > label');
      if (label) label.insertAdjacentElement('afterend', etikett);
      else plats.ruta.prepend(etikett);
    }
    etikett.textContent = TEXT[vald];
    etikett.dataset.kalla = vald;
  }

  function ritaAlla() { for (const id of kallor.keys()) rita(id); }

  /** Ett fält som tömts har ingen källa. */
  function glomFalt(id) {
    kallor.delete(id);
    sudda(id);
  }

  /** Börja om: bara sidans egna formuleringar har en källa. */
  function borja() {
    for (const id of [...kallor.keys()]) glomFalt(id);
    /* Den som inte vet att en formulering är ett förval låter den ofta stå
       kvar. Därför sägs det. */
    for (const el of document.querySelectorAll('#arsred textarea[id^="bygg-"]')) {
      if (el.value.trim()) satt(el.id, 'forval');
    }
  }

  function init() {
    borja();
    for (const type of ['input', 'change']) {
      document.addEventListener(type, (event) => {
        const el = event.target;
        if (!event.isTrusted || !el || !el.id || !arFalt(el) || !el.closest('#arsred')) return;
        if (el.value.trim()) satt(el.id, 'manuellt'); else glomFalt(el.id);
      }, true);
    }
  }

  return { init, borja, satt, kalla, alla, rita, ritaAlla, glomFalt, TEXT };
})();
