/* ==========================================================================
   sru-dom.js — byt innehåll utan att röra det som används

   Varje ändring räknar om alla blanketter, och sidan ritas om efter varje
   tecken man skriver. Att byta innerHTML skulle ta bort fältet man står i, och
   en knapp som byts ut mellan att musen trycks ned och släpps får inget klick.

   byt() jämför i stället det nya innehållet med det som står där och ändrar
   bara det som skiljer. Ett element med data-nyckel eller id följs även när
   något före det kommer till eller försvinner. Fältet som har fokus behåller
   sin text; allt annat i det, som klass och beskrivning, följer med.
   ========================================================================== */

const KVOT_SRU_DOM = (() => {
  'use strict';

  const visat = new WeakMap();
  const nyckel = (n) => (n.nodeType === 1 ? n.getAttribute('data-nyckel') || n.id || '' : '');

  /**
   * Sätt innehållet i ett element.
   *
   * @param {Element} el
   * @param {string} html
   */
  function byt(el, html) {
    if (!el || visat.get(el) === html) return;
    visat.set(el, html);
    const mall = document.createElement('template');
    mall.innerHTML = html;
    barnen(el, mall.content);
  }

  function barnen(gammalt, nytt) {
    const nya = [...nytt.childNodes];
    const kvar = new Set(nya.map(nyckel).filter(Boolean));
    const kanda = new Map([...gammalt.childNodes].filter(nyckel).map(n => [nyckel(n), n]));
    let plats = gammalt.firstChild;
    /* Ett element flyttas aldrig om det inte måste: en flytt tar fokus. Det
       som inte ska vara kvar tas därför bort i stället för att gås förbi. */
    const forbi = () => {
      while (plats && nyckel(plats) && !kvar.has(nyckel(plats))) {
        const bort = plats;
        plats = plats.nextSibling;
        bort.remove();
      }
    };
    for (const n of nya) {
      forbi();
      const k = nyckel(n);
      const passar = k ? kanda.get(k) : plats && !nyckel(plats) ? plats : null;
      if (!passar || passar.nodeName !== n.nodeName) {
        gammalt.insertBefore(n, plats);
        continue;
      }
      if (passar === plats) plats = plats.nextSibling;
      else gammalt.insertBefore(passar, plats);
      synka(passar, n);
    }
    while (plats) {
      const bort = plats;
      plats = plats.nextSibling;
      bort.remove();
    }
  }

  function synka(a, b) {
    if (a.nodeType !== 1) {
      if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue;
      return;
    }
    for (const { name, value } of [...b.attributes]) {
      if (a.getAttribute(name) !== value) a.setAttribute(name, value);
    }
    for (const { name } of [...a.attributes]) {
      /* Om en <details> är öppen bestämmer den som läser. */
      if (!b.hasAttribute(name) && name !== 'open') a.removeAttribute(name);
    }
    const fokus = a === document.activeElement;
    if (a.nodeName === 'TEXTAREA') {
      if (!fokus && a.value !== b.value) a.value = b.value;
      return;
    }
    if (a.nodeName === 'INPUT') {
      if (/^(checkbox|radio)$/.test(a.type)) a.checked = b.hasAttribute('checked');
      else if (!fokus && a.value !== b.value) a.value = b.value;
      return;
    }
    barnen(a, b);
    if (a.nodeName === 'SELECT') {
      const vald = [...a.options].findIndex(o => o.hasAttribute('selected'));
      a.selectedIndex = Math.max(vald, 0);
    }
  }

  return { byt };
})();
