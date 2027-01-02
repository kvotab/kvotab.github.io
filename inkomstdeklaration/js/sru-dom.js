/* ==========================================================================
   sru-dom.js — byt innehåll utan att röra det som används

   Varje ändring räknar om alla blanketter, och sidan ritas om efter varje
   tecken man skriver. Att byta innerHTML skulle ta bort fältet man står i, och
   en knapp som byts ut mellan att musen trycks ned och släpps får inget klick.

   byt() jämför i stället det nya innehållet med det som står där och ändrar
   bara det som skiljer. Ett element med data-nyckel eller id följs även när
   något före det kommer till eller försvinner. Fältet man skriver i behåller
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
   * @param {function(Element): boolean} skrivsI - är det här fältet ett som
   *   man skriver i, så att texten ska stå kvar? Annars det som har fokus
   */
  function byt(el, html, skrivsI = (falt) => falt === document.activeElement) {
    if (!el || visat.get(el) === html) return;
    visat.set(el, html);
    const mall = document.createElement('template');
    mall.innerHTML = html;
    barnen(el, mall.content, skrivsI);
  }

  function barnen(gammalt, nytt, skrivsI) {
    const nya = [...nytt.childNodes];
    const sorter = new Map(nya.filter(nyckel).map(n => [nyckel(n), n.nodeName]));
    /* De som följs och ännu inte har fått sin plats. */
    const kanda = new Map([...gammalt.childNodes].filter(n => nyckel(n) && sorter.get(nyckel(n)) === n.nodeName)
      .map(n => [nyckel(n), n]));
    const foljs = (n) => kanda.get(nyckel(n)) === n;
    const harFokus = (n) => n.contains(document.activeElement);
    let plats = gammalt.firstChild;
    const taBort = () => {
      const bort = plats;
      plats = plats.nextSibling;
      bort.remove();
    };
    /* Ett element flyttas aldrig om det inte måste: den som skriver i det blir
       av med fokus. Det som står i vägen för det och inte ska vara kvar tas
       därför bort, och byter två plats flyttas det som man inte står i. */
    const framTill = (el) => {
      while (plats !== el) {
        if (!foljs(plats) && !harFokus(plats)) taBort();
        else if (harFokus(el)) {
          const flyttas = plats;
          plats = plats.nextSibling;
          gammalt.insertBefore(flyttas, el.nextSibling);
        } else {
          gammalt.insertBefore(el, plats);
          return;
        }
      }
      plats = plats.nextSibling;
    };
    for (const n of nya) {
      while (plats && nyckel(plats) && !foljs(plats)) taBort();
      const k = nyckel(n);
      const passar = k ? kanda.get(k) : plats && !nyckel(plats) && plats.nodeName === n.nodeName ? plats : null;
      if (!passar) {
        gammalt.insertBefore(n, plats);
        continue;
      }
      framTill(passar);
      kanda.delete(k);
      synka(passar, n, skrivsI);
    }
    while (plats) taBort();
  }

  function synka(a, b, skrivsI) {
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
    if (a.nodeName === 'TEXTAREA') {
      if (a.value !== b.value && !skrivsI(a)) a.value = b.value;
      return;
    }
    if (a.nodeName === 'INPUT') {
      if (/^(checkbox|radio)$/.test(a.type)) a.checked = b.hasAttribute('checked');
      else if (a.value !== b.value && !skrivsI(a)) a.value = b.value;
      return;
    }
    barnen(a, b, skrivsI);
    if (a.nodeName === 'SELECT') {
      const vald = [...a.options].findIndex(o => o.hasAttribute('selected'));
      a.selectedIndex = Math.max(vald, 0);
    }
  }

  return { byt };
})();
