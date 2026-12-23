/* ==========================================================================
   arsred-utkast.js — spara och återuppta påbörjat arbete

   En årsredovisning skrivs sällan i ett svep. Arbetet sparas i webbläsarens
   eget utrymme medan det görs, ett utkast per bolag och räkenskapsår, och kan
   läggas i en fil att flytta mellan datorer eller skicka till den som ska
   titta på siffrorna.

   Läses samma bolags bok in igen fortsätter arbetet där det var, med de nya
   siffrorna. Läses nästa års bok in följer det med som brukar stå kvar från år
   till år.

   Personnummer sparas aldrig, varken i webbläsaren eller i filen. Sidan frågar
   inte efter några, men spärren finns: ett utkast är också någonstans, och den
   dag ett sådant fält kommer till ska det inte följa med av bara farten.
   ========================================================================== */

const KVOT_ARSRED_UTKAST = (() => {
  'use strict';

  const BORJAN = 'kvot-arsred-utkast';
  const VERSION = 2;
  const UI = KVOT_ARSRED_BYGG_UI;
  const K = KVOT_ARSRED_KALLA;
  const S = KVOT_ARSRED_SIDA;
  const esc = kvotEscapeHtml;
  const $ = (id) => document.getElementById(id);

  const ALDRIG = Object.freeze(['pnr', 'undertecknare', 'token']);

  /* Formuleringen som var förvald i den första versionen. Den som aldrig rört
     den ska ha den som gäller nu. */
  const GAMLA_PRINCIPER = 'Årsredovisningen är upprättad i enlighet med årsredovisningslagen och BFNAR 2016:10 Årsredovisning i mindre företag.';

  let timer = 0;
  let vantande = null;      // ett utkast utan bokföring, tills den läses in
  const borttagna = new Map();

  // ── Vad ett utkast består av ──────────────────────────────────────────────

  /**
   * Allt som utgör det påbörjade arbetet.
   *
   * @returns {Object|null} null när ingen bokföring är inläst
   */
  function snapshot() {
    const bok = UI.snapshot();
    if (!bok) return null;
    const falt = UI.falt();
    for (const id of ALDRIG) delete falt[id];
    const kallor = Object.fromEntries(Object.entries(K.alla()).filter(([id]) => id in falt));
    return {
      version: VERSION,
      sparat: new Date().toISOString(),
      foretag: falt['bygg-foretagsnamn'] || bok.book.foretagsnamn || '',
      orgnr: bok.book.orgnr || '',
      rakenskapsar: bok.book.rakenskapsar ? bok.book.rakenskapsar.tom : '',
      falt,
      kallor,
      personer: UI.personer().filter(p => p.tilltalsnamn || p.efternamn || p.roll),
      bok,
    };
  }

  const duger = (data) => !!data && typeof data === 'object' && (data.version === 1 || data.version === VERSION);

  /** Lägg in texterna ur ett utkast. Bokens egna uppgifter gäller före utkastets. */
  function laggTexter(data, { baraTexter } = {}) {
    const falt = { ...data.falt };
    for (const id of ALDRIG) delete falt[id];
    if (falt['bygg-principer'] === GAMLA_PRINCIPER) delete falt['bygg-principer'];
    const kallor = data.kallor || {};
    if (baraTexter) {
      for (const id of Object.keys(falt)) {
        const urBoken = data.kallor ? ['bokforing', 'harlett'].includes(kallor[id])
          : /^bygg-(orgnr|foretagsnamn|(ar|fg)-(from|tom))$/.test(id);
        if (urBoken) delete falt[id];
      }
    }
    /* Den första versionen antecknade inte var något kom ifrån. */
    UI.laggIn(falt, data.personer, data.kallor ? kallor : 'utkast');
  }

  /**
   * Öppna ett utkast på sidan, i stället för det som står där.
   *
   * @param {Object} data
   * @returns {boolean}
   */
  function restore(data) {
    if (!duger(data)) {
      showFailureBanner('Filen är inte ett utkast från den här sidan.', 'error');
      return false;
    }
    UI.tom();
    if (!data.bok || !data.bok.book) {
      vantande = data;
      notifyUser('Utkastet har bara texter. Läs in bokföringen, så läggs de in.');
      return true;
    }
    UI.restore(data.bok);
    UI.efterBokforing({ ny: !data.kallor });
    laggTexter(data, { baraTexter: !data.kallor });
    UI.efterBokforing();
    ritaLista();
    return true;
  }

  // ── Webbläsarens eget utrymme ─────────────────────────────────────────────

  const nyckelFor = (orgnr, tom) => `${BORJAN}:${String(orgnr || '').replace(/\D/g, '').slice(-10)}:${tom || ''}`;
  const nyckelForBok = (book) => nyckelFor(book.orgnr, book.rakenskapsar && book.rakenskapsar.tom);

  /*
    localStorage kastar i vissa privatlägen och under file://, och kan vara
    full. Ett utkast som inte går att spara är en olägenhet, inte ett haveri —
    men det ska synas, annars tror man att arbetet ligger kvar när det inte gör
    det.
  */
  function hamta(nyckel) {
    try {
      const data = JSON.parse(localStorage.getItem(nyckel) || 'null');
      return duger(data) ? data : null;
    } catch (error) {
      ignoreFailure('arsred-utkast.hamta', error);
      return null;
    }
  }

  function alla() {
    const ut = [];
    try {
      for (const nyckel of Object.keys(localStorage)) {
        if (!nyckel.startsWith(BORJAN + ':')) continue;
        const data = hamta(nyckel);
        if (data) ut.push({ nyckel, data });
      }
    } catch (error) {
      ignoreFailure('arsred-utkast.alla', error);
    }
    return ut.sort((a, b) => (a.data.sparat < b.data.sparat ? 1 : -1));
  }

  function spara() {
    clearTimeout(timer);
    timer = 0;
    if (UI.state.exempel) return false;
    const data = snapshot();
    if (!data) return false;
    try {
      localStorage.setItem(nyckelFor(data.orgnr, data.rakenskapsar), JSON.stringify(data));
      visaStatus(`Sparat i webbläsaren ${klocka(data.sparat).slice(-5)}.`);
      return true;
    } catch (error) {
      ignoreFailure('arsred-utkast.spara', error);
      visaStatus('Arbetet sparas inte: webbläsaren tillåter inte lagring här. Spara utkastet till en fil.');
      return false;
    }
  }

  /** Spara, men inte vid varje tangenttryckning. */
  function sparaSnart() {
    clearTimeout(timer);
    timer = setTimeout(spara, 800);
  }

  /** Det senast sparade utkastet. */
  function last() {
    const [forst] = alla();
    return forst ? forst.data : null;
  }

  const finns = (book) => !!vantande || !!hamta(nyckelForBok(book));

  /**
   * Lägg in texterna ur utkastet för en bok som just lästs in.
   *
   * @param {Object} book
   * @returns {string} vad som gjordes, i ord
   */
  function fortsatt(book) {
    const data = vantande || hamta(nyckelForBok(book));
    vantande = null;
    if (!data) return '';
    if (data.bok) Object.assign(UI.state, UI.rattat(data.bok, book));
    laggTexter(data, { baraTexter: true });
    UI.efterBokforing();
    return `Texterna från utkastet ${klocka(data.sparat)} är inlagda.`;
  }

  /** Öppna förra årets utkast, om det finns, inför det nya årets bok. */
  function oppnaForra(book) {
    const data = book.foregaende && book.orgnr && hamta(nyckelFor(book.orgnr, book.foregaende.tom));
    return !!data && !!data.bok && restore(data);
  }

  function klocka(iso) {
    const tid = new Date(iso);
    return Number.isNaN(tid.getTime()) ? '' : tid.toLocaleString('sv-SE', {
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    });
  }

  function visaStatus(text) { $('utkast-status').textContent = text; }

  // ── Listan över påbörjat arbete ───────────────────────────────────────────

  function ritaLista() {
    const lista = UI.state.book ? [] : alla();
    const rader = [
      ...lista.map(({ nyckel, data }) => ({ nyckel, data, borta: false })),
      ...(UI.state.book ? [] : [...borttagna].map(([nyckel, data]) => ({ nyckel, data, borta: true }))),
    ];
    $('utkast-ruta').hidden = !rader.length;
    $('utkast-lista').innerHTML = rader.map(({ nyckel, data, borta }) => {
      const namn = `${data.foretag || 'Utan namn'}${data.rakenskapsar ? `, ${data.rakenskapsar}` : ''}`;
      const knapp = (text, handling, klass = '') => `<button type="button" class="ar-btn liten ${klass}" data-on-click="${handling}"
        data-nyckel="${esc(nyckel)}" aria-label="${text} ${esc(namn)}">${text}</button>`;
      return `<li><span class="namn"><b>${esc(namn)}</b> <span class="ar-note-inline">${borta ? 'borttaget'
        : `sparat ${esc(klocka(data.sparat))}`}</span></span>
        ${borta ? knapp('Ångra', 'utkast:angra') : knapp('Fortsätt', 'utkast:aterta', 'primary') + knapp('Ta bort', 'utkast:slang')}</li>`;
    }).join('');
  }

  /* Den första versionen hade ett enda utkast. Det får sin egen plats. */
  function flyttaGammalt() {
    try {
      const data = hamta(BORJAN);
      if (data) {
        const bok = (data.bok && data.bok.book) || {};
        const nyckel = nyckelFor(bok.orgnr || (data.falt || {})['bygg-orgnr'],
                                 (bok.rakenskapsar && bok.rakenskapsar.tom) || data.rakenskapsar);
        if (!localStorage.getItem(nyckel)) localStorage.setItem(nyckel, JSON.stringify(data));
      }
      localStorage.removeItem(BORJAN);
    } catch (error) {
      ignoreFailure('arsred-utkast.flytta', error);
    }
  }

  async function oppnaFil(fil) {
    let data = null;
    try { data = JSON.parse(await fil.text()); } catch (error) { ignoreFailure('arsred-utkast.fil', error); }
    if (UI.state.book) spara();
    if (restore(data) && UI.state.book) {
      spara();
      notifyUser(`${fil.name} är öppnad.`, { tone: 'success' });
    }
  }

  // ── Handlingar ────────────────────────────────────────────────────────────

  S.handlingar({
    'utkast:aterta': (event, knapp) => {
      const data = hamta(knapp.dataset.nyckel);
      if (data && restore(data) && UI.state.book) {
        borttagna.clear();
        visaStatus(`Sparat i webbläsaren ${klocka(data.sparat)}.`);
        $('ar-steg').querySelector('a').focus({ preventScroll: true });
      }
    },
    'utkast:slang': (event, knapp) => {
      const { nyckel } = knapp.dataset;
      borttagna.set(nyckel, hamta(nyckel));
      localStorage.removeItem(nyckel);
      ritaLista();
      document.querySelector(`#utkast-lista [data-nyckel="${CSS.escape(nyckel)}"]`).focus();
    },
    'utkast:angra': (event, knapp) => {
      const { nyckel } = knapp.dataset;
      localStorage.setItem(nyckel, JSON.stringify(borttagna.get(nyckel)));
      borttagna.delete(nyckel);
      ritaLista();
      document.querySelector(`#utkast-lista [data-nyckel="${CSS.escape(nyckel)}"]`).focus();
    },
    'utkast:till-fil': () => {
      const data = snapshot();
      const namn = (data.foretag || 'utan-namn').toLowerCase().replace(/[åä]/g, 'a').replace(/ö/g, 'o')
        .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      S.spara(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json;charset=utf-8' }),
              ['arsredovisning-utkast', namn, data.rakenskapsar].filter(Boolean).join('-') + '.json');
    },
    'utkast:oppna': () => $('utkast-file-input').click(),
  });

  // ── Start ─────────────────────────────────────────────────────────────────

  function init() {
    flyttaGammalt();
    ritaLista();
    const valjare = $('utkast-file-input');
    valjare.addEventListener('change', () => {
      const [fil] = valjare.files;
      if (fil) oppnaFil(fil).catch(error => reportFailure('arsred-utkast.fil', error, { userMessage: 'Utkastet gick inte att öppna.' }));
      valjare.value = '';
    });
    for (const type of ['input', 'change']) {
      $('del-a-steg').addEventListener(type, sparaSnart, true);
    }
    /* Den som stänger fliken direkt efter sista bokstaven ska ha den kvar. */
    const nu = () => { if (timer) spara(); };
    addEventListener('pagehide', nu);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') nu(); });
  }

  return { init, snapshot, restore, spara, sparaSnart, last, finns, fortsatt, oppnaForra, oppnaFil, ritaLista, ALDRIG };
})();
