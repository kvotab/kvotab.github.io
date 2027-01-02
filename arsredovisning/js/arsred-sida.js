/* ==========================================================================
   arsred-sida.js — det som sidans delar delar på

   Ytorna man släpper filer på, frågerutan, menyerna, stegraden överst,
   förhandsvisningen och skript som hämtas först när de behövs. Ingenting här vet något om
   årsredovisningar.
   ========================================================================== */

const KVOT_ARSRED_SIDA = (() => {
  'use strict';

  const $ = (id) => document.getElementById(id);

  // ── Handlingar ────────────────────────────────────────────────────────────

  /**
   * Som registerActions, men med felet på svenska när en knapp inte gör det
   * den ska.
   *
   * @param {Object<string, Function>} lista
   */
  function handlingar(lista) {
    const ut = {};
    for (const [namn, gor] of Object.entries(lista)) {
      const fel = (error) => reportFailure(`action:${namn}`, error, { userMessage: 'Det gick inte att slutföra.' });
      ut[namn] = (event, element) => {
        try {
          const svar = gor(event, element);
          return svar && typeof svar.catch === 'function' ? svar.catch(fel) : svar;
        } catch (error) {
          return fel(error);
        }
      };
    }
    registerActions(ut);
  }

  // ── Filer ─────────────────────────────────────────────────────────────────

  /**
   * För stor för att läsas? Då säger sidan det, och svaret är ja.
   *
   * @param {File} fil
   * @param {number} megabyte
   * @returns {boolean}
   */
  function forStor(fil, megabyte) {
    if (fil.size <= megabyte * 1024 * 1024) return false;
    showFailureBanner(`${fil.name} är ${kvotFormatBytes(fil.size)}. Sidan läser filer upp till ${megabyte} MB.`, 'error');
    return true;
  }

  /**
   * En yta att släppa filer på, som också öppnar filväljaren.
   *
   * @param {string} ytaId
   * @param {string} valjareId - <input type="file">
   * @param {Function} las - (File[]) => Promise
   */
  function slappyta(ytaId, valjareId, las) {
    const yta = $(ytaId);
    const valjare = $(valjareId);
    if (!yta || !valjare) return;
    const lamna = (filer) => {
      if (!filer.length) return;
      Promise.resolve().then(() => las(filer)).catch(error =>
        reportFailure(`arsred.${ytaId}`, error, { userMessage: `Det gick inte att läsa ${filer.map(f => f.name).join(', ')}.` }));
    };
    yta.addEventListener('click', () => valjare.click());
    yta.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      valjare.click();
    });
    for (const type of ['dragenter', 'dragover']) {
      yta.addEventListener(type, (event) => { event.preventDefault(); yta.classList.add('dragging'); });
    }
    yta.addEventListener('dragleave', (event) => {
      if (!yta.contains(event.relatedTarget)) yta.classList.remove('dragging');
    });
    yta.addEventListener('drop', (event) => {
      event.preventDefault();
      yta.classList.remove('dragging');
      lamna([...((event.dataTransfer && event.dataTransfer.files) || [])]);
    });
    valjare.addEventListener('change', () => {
      const filer = [...(valjare.files || [])];
      /* Samma fil går att välja igen, t.ex. efter en ny export. */
      valjare.value = '';
      lamna(filer);
    });
  }

  /**
   * Filen som läses där bara en kan läsas åt gången. Är de flera sägs det.
   *
   * @param {File[]} filer
   * @returns {File}
   */
  function enda(filer) {
    if (filer.length > 1) notifyUser(`Här läses en fil i taget. Av de ${filer.length} läses ${filer[0].name}.`);
    return filer[0];
  }

  /* En fil som hamnar bredvid ytan får inte öppnas i sidans ställe: då är allt
     som skrivits borta. */
  function fangaSlapp() {
    const filer = (event) => event.dataTransfer && [...event.dataTransfer.types].includes('Files');
    document.addEventListener('dragover', (event) => { if (filer(event)) event.preventDefault(); });
    document.addEventListener('drop', (event) => {
      if (!filer(event) || event.defaultPrevented) return;
      event.preventDefault();
      notifyUser('Släpp filen i rutan den hör till.');
    });
  }

  /** Lämna en fil till den som läser sidan. */
  function spara(blob, namn) {
    const url = URL.createObjectURL(blob);
    const lank = document.createElement('a');
    lank.href = url;
    lank.download = namn;
    document.body.appendChild(lank);
    lank.click();
    lank.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  const hamtade = new Map();

  /** Ett skript som hämtas när det behövs, och bara en gång. */
  function skript(src, integrity) {
    if (!hamtade.has(src)) {
      hamtade.set(src, new Promise((klart, fel) => {
        const element = document.createElement('script');
        element.src = src;
        if (integrity) { element.integrity = integrity; element.crossOrigin = 'anonymous'; }
        element.onload = () => klart();
        element.onerror = () => {
          hamtade.delete(src);
          element.remove();
          fel(new Error(`${new URL(src, location.href).pathname.split('/').pop()} gick inte att hämta`));
        };
        document.head.appendChild(element);
      }));
    }
    return hamtade.get(src);
  }

  // ── Frågan ────────────────────────────────────────────────────────────────

  /**
   * Fråga innan något som inte går att få tillbaka.
   *
   * @param {string} rubrik
   * @param {string} text
   * @param {Array<string[]>} svar - [vad svaret heter här, vad som står på
   *   knappen]. Det första är det förvalda
   * @returns {Promise<string>} svaret, och tomt när frågan stängs utan
   */
  function fraga(rubrik, text, svar) {
    const ruta = $('ar-fraga');
    $('ar-fraga-rubrik').textContent = rubrik;
    $('ar-fraga-text').textContent = text;
    $('ar-fraga-svar').replaceChildren(...svar.map(([varde, namn], i) => {
      const knapp = document.createElement('button');
      knapp.type = 'button';
      knapp.className = `ar-btn${i ? '' : ' primary'}`;
      knapp.textContent = namn;
      knapp.addEventListener('click', () => ruta.close(varde));
      return knapp;
    }));
    return new Promise(klart => {
      ruta.returnValue = '';
      ruta.addEventListener('close', () => klart(ruta.returnValue), { once: true });
      ruta.showModal();
    });
  }

  // ── Menyerna ──────────────────────────────────────────────────────────────

  /* En meny är en popover, öppnad och stängd av webbläsaren. Här läggs den
     under sin knapp, eller över den när det saknas plats, och piltangenterna
     går mellan valen. */
  function menyer() {
    const alla = [...document.querySelectorAll('.ar-meny[popover]')];
    if (!alla.length || typeof HTMLElement.prototype.showPopover !== 'function') return;
    const val = (meny) => [...meny.querySelectorAll('.ar-menyval')].filter(knapp => !knapp.hidden && !knapp.disabled);
    for (const meny of alla) {
      const knapp = document.querySelector(`[popovertarget="${meny.id}"]`);
      meny.addEventListener('beforetoggle', (event) => {
        if (event.newState !== 'open') return;
        const ruta = knapp.getBoundingClientRect();
        meny.style.top = `${Math.round(ruta.bottom + 4)}px`;
        meny.style.left = `${Math.round(ruta.left)}px`;
      });
      meny.addEventListener('toggle', (event) => {
        if (event.newState !== 'open') return;
        const egen = meny.getBoundingClientRect();
        if (egen.bottom > innerHeight - 4) {
          meny.style.top = `${Math.max(4, Math.round(knapp.getBoundingClientRect().top - 4 - egen.height))}px`;
        }
        if (egen.right > document.documentElement.clientWidth - 4) {
          meny.style.left = `${Math.max(4, Math.round(document.documentElement.clientWidth - 4 - egen.width))}px`;
        }
        const forsta = val(meny)[0];
        if (forsta) forsta.focus({ preventScroll: true });
      });
      meny.addEventListener('click', (event) => { if (event.target.closest('.ar-menyval')) meny.hidePopover(); });
      meny.addEventListener('keydown', (event) => {
        const lista = val(meny);
        const nu = lista.indexOf(document.activeElement);
        const till = { ArrowDown: nu + 1, ArrowUp: nu - 1, Home: 0, End: lista.length - 1 }[event.key];
        if (till === undefined || !lista.length) return;
        event.preventDefault();
        lista[(till + lista.length) % lista.length].focus();
      });
    }
    document.addEventListener('scroll', (event) => {
      for (const meny of alla) if (meny.matches(':popover-open') && !meny.contains(event.target)) meny.hidePopover();
    }, true);
  }

  // ── Stegraden ─────────────────────────────────────────────────────────────

  const synligt = (element) => !!element && element.getClientRects().length > 0;

  /** Markera steget man är vid. */
  function markeraSteg() {
    const rad = $('ar-steg');
    if (!synligt(rad)) return;
    const lankar = [...rad.querySelectorAll('a')];
    const grans = rad.getBoundingClientRect().bottom + innerHeight * 0.25;
    let nu = null;
    for (const lank of lankar) {
      const steg = $(lank.hash.slice(1));
      if (synligt(steg) && steg.getBoundingClientRect().top <= grans) nu = lank;
    }
    for (const lank of lankar) {
      if (lank === nu) lank.setAttribute('aria-current', 'step'); else lank.removeAttribute('aria-current');
    }
    /* På en telefon är raden bredare än fönstret. Den rullas själv, inte
       sidan. */
    if (nu && rad.scrollWidth > rad.clientWidth) {
      const hoger = nu.offsetLeft + nu.offsetWidth;
      if (nu.offsetLeft < rad.scrollLeft + 24) rad.scrollLeft = nu.offsetLeft - 24;
      else if (hoger > rad.scrollLeft + rad.clientWidth - 24) rad.scrollLeft = hoger - rad.clientWidth + 24;
    }
  }

  /**
   * Hur många uppgifter som fattas i varje steg.
   *
   * @param {string[]} ids - fälten som saknas
   */
  function kvar(ids) {
    const antal = new Map();
    for (const id of ids) {
      const steg = $(id) && $(id).closest('.ar-step');
      if (steg) antal.set(steg.id, (antal.get(steg.id) || 0) + 1);
    }
    for (const lank of document.querySelectorAll('#ar-steg a')) {
      const ruta = lank.querySelector('.ar-kvar');
      if (!ruta) continue;
      const n = antal.get(lank.hash.slice(1)) || 0;
      ruta.hidden = !n;
      ruta.innerHTML = n ? `${n}<span class="ar-dold"> ${n === 1 ? 'uppgift' : 'uppgifter'} kvar</span>` : '';
    }
  }

  /**
   * Gå till ett fält: öppna det som döljer det, rulla dit och ställ markören där.
   *
   * @param {string} id
   * @param {string} [block] - var i fönstret det hamnar
   */
  function tillFalt(id, block = 'center') {
    const mal = $(id);
    if (!mal) return;
    for (let el = mal.closest('details'); el; el = el.parentElement.closest('details')) el.open = true;
    mal.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block });
    const falt = mal.matches('input, select, textarea, button, [tabindex]') ? mal
      : mal.querySelector('input, select, textarea, button');
    if (falt) falt.focus({ preventScroll: true });
  }

  // ── Förhandsvisningen ─────────────────────────────────────────────────────

  const XHTML = 'http://www.w3.org/1999/xhtml';

  /* Ramen har inga skript, och får inte hämta något. Handlingen kan komma från
     vem som helst. */
  const SPARR = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:";

  const TAGGSTIL = `
    @namespace ix url("http://www.xbrl.org/2013/inlineXBRL");
    ix|nonFraction { background: rgba(243, 184, 123, .45); outline: 1px solid rgba(176, 104, 42, .55); }
    ix|nonNumeric { background: rgba(120, 165, 210, .28); outline: 1px solid rgba(80, 120, 165, .45); }
    ix|header ix|nonNumeric { background: none; outline: none; }
`;

  /* Det man letat upp syns också när taggarna inte visas. */
  const HARSTIL = '.kvot-har { outline: 3px solid #b4533f !important; outline-offset: 2px; }';

  function rensad(xhtml) {
    const dokument = new DOMParser().parseFromString(xhtml, 'application/xhtml+xml');
    if (dokument.querySelector('parsererror') || !dokument.body || !dokument.head) return null;
    for (const element of dokument.querySelectorAll('script, iframe, object, embed, base, link, meta[http-equiv]')) element.remove();
    for (const element of dokument.querySelectorAll('*')) {
      for (const { name, value } of [...element.attributes]) {
        if (/^on/i.test(name) || (/^(href|action|formaction)$/i.test(name) && !value.startsWith('#'))) element.removeAttribute(name);
      }
    }
    const sparr = dokument.createElementNS(XHTML, 'meta');
    sparr.setAttribute('http-equiv', 'Content-Security-Policy');
    sparr.setAttribute('content', SPARR);
    dokument.head.prepend(sparr);
    const har = dokument.createElementNS(XHTML, 'style');
    har.textContent = HARSTIL;
    dokument.head.append(har);
    return dokument;
  }

  /**
   * Visa en handling i en ram.
   *
   * Ramen laddas en gång. Därefter byts bara innehållet, så att den som läser
   * långt ned i handlingen är kvar där medan fälten ändras.
   *
   * @param {string} ramId
   * @returns {{visa: Function, tom: Function, taggar: Function, nar: Function, hitta: Function}}
   */
  function visning(ramId) {
    const ram = $(ramId);
    let klar = false;
    let vantar = null;
    let medTaggar = false;
    let sedan = [];

    const stil = () => {
      const dokument = ram.contentDocument;
      if (!dokument || !dokument.head) return;
      const finns = dokument.getElementById('kvot-taggar');
      if (finns) finns.remove();
      if (!medTaggar) return;
      const element = dokument.createElementNS(XHTML, 'style');
      element.id = 'kvot-taggar';
      element.textContent = TAGGSTIL;
      dokument.head.append(element);
    };

    ram.addEventListener('load', () => {
      if (!vantar) return;
      URL.revokeObjectURL(vantar);
      vantar = null;
      klar = !!(ram.contentDocument && ram.contentDocument.body);
      stil();
      const nu = sedan;
      sedan = [];
      for (const gor of nu) gor();
    });

    return {
      /**
       * @param {string} xhtml
       * @param {boolean} [ny] - en annan handling, som visas från början
       * @returns {boolean} false när handlingen inte går att visa
       */
      visa(xhtml, ny) {
        const dokument = rensad(xhtml);
        if (!dokument) return false;
        if (klar && !ny) {
          const mal = ram.contentDocument;
          const plats = mal.scrollingElement ? mal.scrollingElement.scrollTop : 0;
          mal.body.replaceWith(mal.importNode(dokument.body, true));
          if (mal.scrollingElement) mal.scrollingElement.scrollTop = plats;
          return true;
        }
        klar = false;
        if (vantar) URL.revokeObjectURL(vantar);
        vantar = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(dokument)], { type: 'application/xhtml+xml' }));
        ram.src = vantar;
        return true;
      },
      tom() { klar = false; vantar = null; sedan = []; ram.removeAttribute('src'); },
      taggar(pa) { medTaggar = pa; stil(); },
      /** Gör något med handlingen: nu, eller när den är framme. */
      nar(gor) { if (klar) gor(); else sedan.push(gor); },
      /**
       * Märk ut några fakta och rulla till det första som syns.
       *
       * @param {number[]} platser - i den ordning de står i handlingen
       * @returns {boolean} false när inget av dem syns
       */
      hitta(platser) {
        const dokument = ram.contentDocument;
        if (!klar || !dokument) return false;
        for (const element of dokument.querySelectorAll('.kvot-har')) element.classList.remove('kvot-har');
        const fakta = [...dokument.getElementsByTagNameNS('*', '*')].filter(el => /inlineXBRL$/.test(el.namespaceURI || '')
          && /^non(Fraction|Numeric)$/.test(el.localName));
        const syns = platser.map(plats => fakta[plats]).filter(el => el && el.getClientRects().length);
        for (const el of syns) el.classList.add('kvot-har');
        if (syns.length) syns[0].scrollIntoView({ block: 'center' });
        return syns.length > 0;
      },
    };
  }

  // ── Start ─────────────────────────────────────────────────────────────────

  function init() {
    menyer();
    fangaSlapp();
    let bokad = false;
    const snart = () => {
      if (bokad) return;
      bokad = true;
      requestAnimationFrame(() => { bokad = false; markeraSteg(); });
    };
    addEventListener('scroll', snart, { passive: true });
    addEventListener('resize', snart);
    snart();
  }

  return { init, handlingar, forStor, slappyta, enda, fraga, spara, skript, kvar, tillFalt, markeraSteg, visning };
})();
