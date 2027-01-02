/* ==========================================================================
   arsred-utkast.js — spara och återuppta påbörjat arbete

   En årsredovisning skrivs sällan i ett svep. Arbetet sparas i webbläsarens
   eget utrymme medan det görs, ett utkast per bolag och räkenskapsår, och kan
   läggas i en fil att flytta mellan datorer eller skicka till den som ska
   titta på siffrorna.

   Läses samma bolags bok in igen fortsätter arbetet där det var, med de nya
   siffrorna. Läses nästa års bok in följer det med som brukar stå kvar från år
   till år.

   Inget utkast skriver över ett annat. Öppnas ett ur en fil, och webbläsaren
   redan har ett för samma bolag och år som säger något annat, läggs det undan
   och finns kvar i listan. Och går arbetet på sidan inte att spara frågas den
   som skrivit det innan något annat tar dess plats.

   Personnummer sparas aldrig, varken i webbläsaren eller i filen. Sidan frågar
   inte efter några, men spärren finns: ett utkast är också någonstans, och den
   dag ett sådant fält kommer till ska det inte följa med av bara farten.
   ========================================================================== */

const KVOT_ARSRED_UTKAST = (() => {
  'use strict';

  const BORJAN = 'kvot-arsred-utkast';
  const VERSION = 2;
  const B = KVOT_ARSRED_BYGG;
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

  /* Ett bolag utan organisationsnummer skiljs från de andra av sitt namn. */
  const bolag = ({ orgnr, foretagsnamn }) => String(orgnr || '').replace(/\D/g, '').slice(-10) || B.bolagsnamn(foretagsnamn);
  const nyckelFor = (vem, tom) => `${BORJAN}:${bolag(vem)}:${tom || ''}`;
  const nyckelForBok = (book) => nyckelFor(book, book.rakenskapsar && book.rakenskapsar.tom);
  /* Ett utkast som lagts undan har sin vanliga plats, det här och när det sparades. */
  const UNDAN = ':undan:';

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
        if (data) ut.push({ nyckel, data, undan: nyckel.includes(UNDAN) });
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
      localStorage.setItem(nyckelForBok(UI.state.book), JSON.stringify(data));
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

  /* Vad ett utkast säger, oavsett när det sparades och i vilken ordning. */
  const sager = ({ sparat, ...data }) => JSON.stringify(data, (namn, varde) => (varde && typeof varde === 'object' && !Array.isArray(varde)
    ? Object.fromEntries(Object.entries(varde).sort(([a], [b]) => (a < b ? -1 : 1))) : varde));

  /**
   * Lägg undan utkastet på en plats som ett annat ska ha.
   *
   * @param {string} nyckel - platsen
   * @param {Object} data - det som ska dit
   * @returns {Object|null|false} det undanlagda; null när platsen var ledig
   *   eller hade samma sak; false när det inte gick
   */
  function laggUndan(nyckel, data) {
    const kvar = hamta(nyckel);
    if (!kvar || sager(kvar) === sager(data)) return null;
    try {
      localStorage.setItem(nyckel + UNDAN + kvar.sparat, localStorage.getItem(nyckel));
      return kvar;
    } catch (error) {
      ignoreFailure('arsred-utkast.undan', error);
      return false;
    }
  }

  /** Ett undanlagt utkast tillbaka på sin plats. Det som låg där läggs undan. */
  function bytPlats(fran, data) {
    const till = nyckelForBok(data.bok.book);
    const text = localStorage.getItem(fran);
    /* Två får kanske inte plats, men aldrig mer än förut: det här tas bort först. */
    localStorage.removeItem(fran);
    try {
      if (laggUndan(till, data) === false) throw new Error('det som ligger på platsen gick inte att lägga undan');
      localStorage.setItem(till, text);
      return true;
    } catch (error) {
      ignoreFailure('arsred-utkast.byt', error);
      localStorage.setItem(fran, text);
      return false;
    }
  }

  /**
   * Får det som står på sidan bytas ut?
   *
   * @returns {Promise<string>} 'sparat' när det ligger bland utkasten, 'ja' när
   *   inget går förlorat eller den som skrivit det säger så, och annars tomt
   */
  async function lamna() {
    if (!UI.state.book || UI.state.exempel) return 'ja';
    if (spara()) return 'sparat';
    if (!UI.egetArbete()) return 'ja';
    const svar = await S.fraga('Arbetet är inte sparat',
      `Webbläsaren kunde inte spara det du har skrivit för ${UI.falt()['bygg-foretagsnamn'] || 'bolaget'}. Går du vidare är det borta från sidan.`,
      [['fil', 'Spara till en fil och gå vidare'], ['ja', 'Gå vidare utan att spara'], ['', 'Avbryt']]);
    if (svar === 'fil') tillFil();
    return svar && 'ja';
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
    const data = book.foregaende && bolag(book) && hamta(nyckelFor(book, book.foregaende.tom));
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
      ...lista,
      ...(UI.state.book ? [] : [...borttagna].map(([nyckel, data]) => ({ nyckel, data, borta: true, undan: nyckel.includes(UNDAN) }))),
    ];
    $('utkast-ruta').hidden = !rader.length;
    $('utkast-lista').innerHTML = rader.map(({ nyckel, data, borta, undan }) => {
      const namn = `${data.foretag || 'Utan namn'}${data.rakenskapsar ? `, ${data.rakenskapsar}` : ''}`;
      const knapp = (text, handling, klass = '') => `<button type="button" class="ar-btn liten ${klass}" data-on-click="${handling}"
        data-nyckel="${esc(nyckel)}" aria-label="${text} ${esc(namn)}${undan ? `, undanlagt, sparat ${esc(klocka(data.sparat))}` : ''}">${text}</button>`;
      return `<li><span class="namn"><b>${esc(namn)}</b> <span class="ar-note-inline">${borta ? 'borttaget'
        : `sparat ${esc(klocka(data.sparat))}${undan ? ', undanlagt för ett ur en fil' : ''}`}</span></span>
        ${borta ? knapp('Ångra', 'utkast:angra') : knapp('Fortsätt', 'utkast:aterta', 'primary') + knapp('Ta bort', 'utkast:slang')}</li>`;
    }).join('');
  }

  /* Den första versionen hade ett enda utkast. Det får sin egen plats. Den andra
     hade en enda per år för alla bolag utan organisationsnummer. */
  function flyttaGammalt() {
    try {
      const data = hamta(BORJAN);
      if (data) {
        const bok = (data.bok && data.bok.book) || {};
        const falt = data.falt || {};
        const nyckel = nyckelFor({ orgnr: bok.orgnr || falt['bygg-orgnr'], foretagsnamn: bok.foretagsnamn || falt['bygg-foretagsnamn'] },
                                 (bok.rakenskapsar && bok.rakenskapsar.tom) || data.rakenskapsar);
        if (!localStorage.getItem(nyckel)) localStorage.setItem(nyckel, JSON.stringify(data));
      }
      localStorage.removeItem(BORJAN);
      for (const gammal of Object.keys(localStorage).filter(namn => namn.startsWith(`${BORJAN}::`))) {
        const utan = hamta(gammal);
        const ny = utan && utan.bok && utan.bok.book ? nyckelForBok(utan.bok.book) : gammal;
        if (ny === gammal) continue;
        localStorage.setItem(localStorage.getItem(ny) ? ny + UNDAN + utan.sparat : ny, localStorage.getItem(gammal));
        localStorage.removeItem(gammal);
      }
    } catch (error) {
      ignoreFailure('arsred-utkast.flytta', error);
    }
  }

  /**
   * Öppna ett utkast ur en fil, i stället för det som står på sidan.
   *
   * @param {File} fil
   * @param {string} [annars] - vad som också ska sägas om den inte går att öppna
   * @returns {Promise<string|null>} vad som gjordes, i ord; null när den inte är öppnad
   */
  async function oppnaFil(fil, annars = '') {
    const nej = (text) => { showFailureBanner([text, annars].filter(Boolean).join(' '), 'error'); return null; };
    let data = null;
    try { data = JSON.parse(await fil.text()); } catch (error) { ignoreFailure('arsred-utkast.fil', error); }
    if (!duger(data)) return nej('Filen är inte ett utkast från den här sidan.');
    if (!await lamna()) return null;
    const undan = data.bok && data.bok.book ? laggUndan(nyckelForBok(data.bok.book), data) : null;
    if (undan === false) {
      return nej(`${fil.name} är inte öppnad. Webbläsaren har redan ett annat utkast för samma bolag och år, och inte plats för båda. `
        + 'Spara det till en fil, ta bort det och öppna filen igen.');
    }
    restore(data);
    if (!UI.state.book) return '';
    spara();
    return `${fil.name} är öppnad.${undan ? ` Webbläsaren hade ett annat utkast för samma bolag och år, sparat ${klocka(undan.sparat)}. `
      + 'Det är undanlagt och finns kvar bland utkasten.' : ''}`;
  }

  function tillFil() {
    const data = snapshot();
    const namn = (data.foretag || 'utan-namn').toLowerCase().replace(/[åä]/g, 'a').replace(/ö/g, 'o')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    S.spara(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json;charset=utf-8' }),
            ['arsredovisning-utkast', namn, data.rakenskapsar].filter(Boolean).join('-') + '.json');
  }

  // ── Handlingar ────────────────────────────────────────────────────────────

  S.handlingar({
    'utkast:aterta': (event, knapp) => {
      const { nyckel } = knapp.dataset;
      const data = hamta(nyckel);
      if (data && nyckel.includes(UNDAN) && !bytPlats(nyckel, data)) {
        showFailureBanner('Webbläsaren har inte plats för båda utkasten för det året. Ta bort ett av dem eller något annat först.', 'error');
        return;
      }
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
    'utkast:till-fil': tillFil,
    'utkast:oppna': () => $('utkast-file-input').click(),
  });

  // ── Start ─────────────────────────────────────────────────────────────────

  function init() {
    flyttaGammalt();
    ritaLista();
    const valjare = $('utkast-file-input');
    valjare.addEventListener('change', () => {
      const [fil] = valjare.files;
      if (fil) UI.lasFiler([fil], [fil]).catch(error => reportFailure('arsred-utkast.fil', error, { userMessage: 'Utkastet gick inte att öppna.' }));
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

  return { init, snapshot, restore, spara, sparaSnart, last, lamna, finns, fortsatt, oppnaForra, oppnaFil, ritaLista, ALDRIG };
})();
