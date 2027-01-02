/* ==========================================================================
   arsred-bygg-ui.js — gränssnittet för del A, att skapa handlingen

   Bokföringen läses in, räknas om och ritas; det som skrivs i formuläret
   läggs till; och ur det blir det en modell, en lista på vad som fattas och
   till slut en handling. Själva räkningen finns i arsred-bygg.js,
   arsred-noter.js, arsred-modell.js och arsred-rad.js, som inget av dem rör
   sidan och därför går att köra utan den.

   Kontokopplingen visas alltid, även när förslaget är rätt. Den kommer till
   största delen ur taxonomins egen tabell, men några konton har sidan fått
   placera själv, och en gissning som ingen ser kan ingen rätta.

   Handlingen skrivs när allt som krävs är ifyllt. Därefter följer den med:
   ändras något skrivs den om, och fattas något igen går den inte att hämta
   förrän det är tillbaka. En fil som säger något annat än formuläret finns
   aldrig kvar att hämta.
   ========================================================================== */

const KVOT_ARSRED_BYGG_UI = (() => {
  'use strict';

  const B = KVOT_ARSRED_BYGG;
  const T = KVOT_ARSRED_TAXONOMI;
  const M = KVOT_ARSRED_MODELL;
  const R = KVOT_ARSRED_RAD;
  const S = KVOT_ARSRED_SIDA;
  const K = KVOT_ARSRED_KALLA;
  const esc = kvotEscapeHtml;
  const $ = (id) => document.getElementById(id);

  /* Det som räknas ur bokföringen när ingen är inläst. */
  const TOMT = () => ({ rows: [], omforingar: [], statements: null, noter: [], egetKapital: null });
  /* Det som rättats för hand. */
  const EGET = () => ({ koppling: new Map(), egnaRader: [], egnaNoter: {}, minne: {}, olasliga: new Map() });

  const state = {
    book: null,            // bokföringen, från SIE eller CSV
    exempel: false,        // det påhittade bolaget
    visa: 'alla',          // vilka konton som visas
    oppna: new Set(),      // poster vars konton visas i uppställningen
    modell: null,          // det som skrivs ut
    forsokt: false,        // någon har försökt skriva handlingen
    skriven: false,        // den är skriven och följer med ändringarna
    ixbrl: '',             // handlingen, tom när något fattas
    filnamn: '',
    ...TOMT(),
    ...EGET(),
  };

  const dagens = () => {
    const nu = new Date();
    return new Date(nu.getTime() - nu.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  };
  const lista = (texter, klass) => (texter.length
    ? `<ul class="ar-problem ${klass || ''}">${texter.map(text => `<li>${esc(text)}</li>`).join('')}</ul>` : '');

  // ── Läsa in ───────────────────────────────────────────────────────────────

  const nyckel = (book) => ({ orgnr: book.orgnr.replace(/\D/g, '').slice(-10),
                              tom: book.rakenskapsar ? book.rakenskapsar.tom : '' });

  /** En fil med bokföring till en bok, eller ett fel att visa. Är den andra
      halvan av en bok som redan är läst är halva den boken. */
  async function tolka(fil, tidigare) {
    const bytes = new Uint8Array(await fil.arrayBuffer());
    if (/\.(se|si|sie)$/i.test(fil.name) || /^\s*#\w/.test(new TextDecoder('windows-1252').decode(bytes.subarray(0, 64)))) {
      const { text, encoding } = B.decodeSie(bytes);
      const book = B.parseSie(text);
      if (!book.ub.size && !book.res.size) {
        return { fel: `${fil.name} har inga saldon. Exportera en SIE-fil av typ 4 med hela året, och inte bara verifikationer.` };
      }
      book.kodning = encoding;
      return { book };
    }
    /* Spiris skriver balans- och resultaträkningen i var sin fil. Den andra
       hör ihop med den första när bolaget och året är desamma. */
    const { text, encoding } = B.decodeSie(bytes);
    let book = B.parseSpirisCsv(text);
    if (!book.ub.size && !book.res.size) {
      return { fel: `${fil.name} innehåller ingen bokföring som sidan känner igen. Den läser SIE-filer, och `
        + 'balans- och resultaträkningar som CSV från Spiris.' };
    }
    const halva = tidigare.find(annan => annan && annan.kalla === 'Spiris CSV'
      && nyckel(annan).tom === nyckel(book).tom && B.sammaBolag(annan, book) !== false);
    if (halva) book = B.parseSpirisCsv(text, halva);
    book.kodning = encoding;
    return { book, halva };
  }

  let ko = Promise.resolve();      // filer läses i den ordning de kom
  let omgang = 0;                  // en till när någon börjar om

  /**
   * Läs filerna som släppts eller valts, efter dem som redan läses. Den som
   * börjar om under tiden vill inte ha dem.
   *
   * @param {File[]} filer
   * @param {File[]} [utkast] - de av dem som är utkast
   */
  function lasFiler(filer, utkast = filer.filter(fil => /\.json$/i.test(fil.name))) {
    const min = omgang;
    const galler = () => min === omgang;
    const klar = ko.then(() => (galler() ? lasDem(filer, utkast, galler) : undefined));
    ko = klar.catch(() => {});
    /* En PDF kan ta lång tid. Nästa fil väntar inte på den. */
    return klar.then(rapport => (rapport ? KVOT_ARSRED_TIDIGARE.las(rapport) : undefined));
  }

  const RAPPORT = /\.(xhtml|html?|xml|docx|pdf)$/i;

  /**
   * Flera filer på en gång är ett bolags böcker för flera år, eller de två
   * halvorna av en CSV-export. Ett utkast och förra årets årsredovisning
   * känns igen och lämnas till den som läser sådana. Utkastet öppnas först, så
   * att böckerna läses in i det.
   *
   * @param {File[]} filer
   * @param {File[]} utkast - de av dem som är utkast
   * @param {Function} galler - vill någon fortfarande ha dem?
   * @returns {Promise<File|undefined>} förra årets årsredovisning, när den är med
   */
  async function lasDem(filer, utkast, galler) {
    const texter = [];
    const fel = (text) => { showFailureBanner(text, 'error'); return undefined; };
    const rapporter = filer.filter(fil => RAPPORT.test(fil.name));
    if (utkast.length > 1) return fel('Filerna är flera utkast. Öppna ett i taget. Inget av dem är öppnat, och inga andra filer är lästa.');
    if (utkast.length) {
      const besked = await KVOT_ARSRED_UTKAST.oppnaFil(utkast[0], filer.length > 1 ? 'De andra filerna är inte lästa.' : '');
      if (besked === null || !galler()) return undefined;
      if (besked) texter.push(besked);
    }
    let ny = null;
    for (const fil of filer) {
      if (utkast.includes(fil) || RAPPORT.test(fil.name)) continue;
      if (S.forStor(fil, 64)) return undefined;
      const { book, fel: oklart, halva } = await tolka(fil, [ny, state.exempel ? null : state.book]);
      if (!galler()) return undefined;
      if (oklart) return fel(oklart);
      if (!ny || ny === halva) { ny = book; continue; }
      const samman = B.laggSamman(ny, book);
      if (samman.annat) return fel('Filerna hör till olika bolag. Läs in dem ett bolag i taget.');
      ny = samman.book;
      if (samman.text) texter.push(samman.text);
    }
    if (rapporter.length > 1) texter.push(`Av årsredovisningarna läses ${rapporter[0].name}, och ingen annan.`);
    if (ny) await ta(ny, texter);
    else if (texter.length) notifyUser(texter.join(' '), { tone: 'success' });
    return rapporter[0];
  }

  /**
   * Ta emot en ny bok.
   *
   * Samma bolag och år: siffrorna byts och allt som skrivits står kvar. En
   * äldre fil fyller i flerårsöversikten. Ett nyare år tar med sig det som
   * brukar vara likadant från år till år. Ett annat bolag börjar från början,
   * och arbetet med det förra finns kvar bland utkasten. Går det inte att spara
   * dit frågas den som skrivit det först.
   */
  async function ta(ny, texter = []) {
    if (state.exempel) tom();
    /* Finns bara förra årets utkast fortsätter arbetet från det. */
    const urForra = !state.book && !KVOT_ARSRED_UTKAST.finns(ny) && KVOT_ARSRED_UTKAST.oppnaForra(ny);
    const forra = state.book;
    let besked = '';
    let nyttArbete = true;
    if (forra) {
      const { book, text, annat } = B.laggSamman(forra, ny);
      nyttArbete = annat || nyckel(book).tom !== nyckel(forra).tom;
      let sparat = false;
      if (nyttArbete && !urForra) {
        const svar = await KVOT_ARSRED_UTKAST.lamna();
        if (!svar) return;
        sparat = svar === 'sparat';
      } else if (!urForra) KVOT_ARSRED_UTKAST.spara();
      if (annat) {
        tom();
        besked = `${ny.foretagsnamn || 'Bolaget'} är inläst.${sparat ? ` Arbetet med ${forra.foretagsnamn || 'det förra bolaget'} finns kvar bland utkasten.` : ''}`;
      } else if (nyttArbete) {
        nastaAr();
        besked = `Räkenskapsåret som slutar ${nyckel(book).tom} är inläst. Texterna från året före följer med, och det som hör till året är tomt.`;
      } else {
        KVOT_ARSRED_NOTER_UI.klart();
        besked = text || 'Siffrorna är uppdaterade. Det du har skrivit står kvar.';
      }
      state.book = book;
    } else {
      state.book = ny;
    }
    efterBokforing({ ny: true });
    const fanns = nyttArbete ? KVOT_ARSRED_UTKAST.fortsatt(state.book) : '';
    const sags = [...texter, fanns, fanns && nyttArbete && forra ? '' : besked].filter(Boolean);
    if (sags.length) notifyUser(sags.join(' '), { tone: 'success' });
    KVOT_ARSRED_UTKAST.sparaSnart();
    KVOT_ARSRED_TIDIGARE.bokenFinns();
  }

  /** Det nya året börjar med det som brukar stå kvar från det förra. */
  function nastaAr() {
    const kvar = M.tillNastaAr(falt());
    const folk = personer().map(person => ({ ...person, datum: '' }));
    const koppling = state.koppling;
    tom();
    state.koppling = koppling;
    laggIn(kvar, folk, 'forra');
  }

  // ── Formuläret ────────────────────────────────────────────────────────────

  const EJ_FALT = new Set(['file', 'button', 'submit', 'reset', 'image']);
  const arFalt = (el) => /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) && !EJ_FALT.has(el.type);
  const faltlista = () => [...document.querySelectorAll('#del-a-steg [id^="bygg-"]')].filter(arFalt);

  /** Fältens innehåll, id -> text eller ja/nej. Samma form som i ett utkast. */
  function falt() {
    return Object.fromEntries(faltlista().map(el => [el.id, el.type === 'checkbox' ? el.checked : el.value]));
  }

  function personer() {
    return [...document.querySelectorAll('#bygg-underskrifter .bygg-person')].map(block => ({
      tilltalsnamn: block.querySelector('.bygg-tilltalsnamn').value,
      efternamn: block.querySelector('.bygg-efternamn').value,
      roll: block.querySelector('.bygg-roll').value,
      datum: block.querySelector('.bygg-person-datum').value,
    }));
  }

  /* Fälten i noterna ritas efter bokföringen: ett per post som skrivs av, ett
     per anläggningsnot. Deras innehåll minns state.minne tills de finns. */
  const ritasSenare = (id) => /^bygg-(avskr|exceptionell|not-kommentar)-/.test(id);

  /**
   * Skriv in värden i fälten, och säg var de kommer ifrån.
   *
   * @param {Object} varden - fältets id -> innehåll
   * @param {Object[]|null} folk - de som skriver under, eller null
   * @param {string|Object} kalla - en för alla, eller fältets id -> källa. Ett
   *   fält utan källa får ingen märkning: det har kvar det sidan började med.
   */
  function laggIn(varden, folk, kalla) {
    for (const [id, varde] of Object.entries(varden || {})) {
      const el = $(id);
      const varifran = typeof kalla === 'string' ? kalla : kalla[id];
      /* En härledd avskrivningstid räknas fram på nytt. */
      if (ritasSenare(id)) { if (varifran !== 'harlett') state.minne[id] = varde; }
      else if (!el || !arFalt(el)) continue;
      if (el && el.type === 'checkbox') el.checked = !!varde;
      else if (el) el.value = varde;
      if (typeof varde === 'string' && varde.trim() && varifran) K.satt(id, varifran); else K.glomFalt(id);
    }
    if (folk && folk.length) ritaPersoner(folk);
  }

  /**
   * Fyll i det bokföringen svarar på. Det som skrivits för hand rörs inte, och
   * ett fält som någon tömt fylls inte i igen förrän en ny bok läses in.
   */
  function fyllUrBokforingen(ny) {
    const book = state.book;
    const satt = (id, varde, kalla = 'bokforing') => {
      const el = $(id);
      const egen = !['bokforing', 'harlett'].includes(K.kalla(id));
      if (egen && (el.value.trim() || !ny)) return;
      el.value = varde || '';
      if (varde) K.satt(id, kalla); else K.glomFalt(id);
    };
    satt('bygg-orgnr', B.orgnummer(book.orgnr) || book.orgnr);
    satt('bygg-foretagsnamn', book.foretagsnamn);
    for (const [namn, period] of [['ar', book.rakenskapsar], ['fg', book.foregaende]]) {
      satt(`bygg-${namn}-from`, period && period.from);
      satt(`bygg-${namn}-tom`, period && period.tom);
    }
    M.aldreAr(book, state.rows).forEach((year, index) => {
      for (const del of ['from', 'tom']) satt(`bygg-ar${index + 2}-${del}`, year[del], year.bokfort ? 'bokforing' : 'harlett');
      for (const del of ['netto', 'resultat', 'soliditet']) satt(`bygg-ar${index + 2}-${del}`, year[del]);
    });
    /* Kontrollen i del B jämför med samma nummer. */
    const iB = $('orgnr');
    if (iB && (!iB.value || iB.dataset.ifylld === '1') && book.orgnr) {
      iB.value = nyckel(book).orgnr;
      iB.dataset.ifylld = '1';
      iB.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  // ── Räkna om och rita ─────────────────────────────────────────────────────

  /**
   * Bokföringen, eller något rättat i den, har ändrats.
   *
   * @param {Object} [vad] - { ny: true } när en bok just lästs in, { konto }
   *   när bara en rads koppling är ändrad
   */
  function efterBokforing(vad = {}) {
    Object.assign(state, state.book ? M.rakna(state.book, state) : TOMT());
    const steg = $('del-a-steg');
    steg.hidden = !state.book;
    $('ar-steg').hidden = !state.book;
    $('bygg-inget-an').hidden = !!state.book;
    if (state.book) fyllUrBokforingen(vad.ny);
    ritaBoken();
    if (vad.konto) ritaRad(vad.konto); else ritaKoppling();
    ritaUppstallning();
    KVOT_ARSRED_NOTER_UI.rita();
    KVOT_ARSRED_TIDIGARE.jamfor();
    efterFalt();
  }

  /** Något i formuläret har ändrats. */
  function efterFalt() {
    const m = M.modell(state, falt(), personer());
    if (m) for (const [id, { text }] of state.olasliga) m.olasliga.push({ id, text });
    state.modell = m;
    const saknas = R.brister(m);
    visaRaknat(m);
    renderBrister(saknas);
    const rad = m ? R.rad(m, state, dagens()) : [];
    $('bygg-rad-ruta').hidden = !rad.length;
    $('bygg-rad').innerHTML = rad.map(radpunkt).join('');
    S.kvar(m ? saknas.map(s => s.id) : []);
    skriv(saknas);
    visaSnart();
  }

  /** Det som räknas fram bredvid fälten. */
  function visaRaknat(m) {
    const visa = (id, text) => { $(id).textContent = text; };
    const d = m ? m.resultatdisposition : {};
    const kr = (v) => (v === undefined ? '' : B.fmt(v));
    $('bygg-disp-overkursfond-rad').hidden = !d.overkursfond;
    visa('bygg-disp-overkursfond', kr(d.overkursfond));
    visa('bygg-disp-balanserat', kr(d.balanserat));
    visa('bygg-disp-arets', kr(d.aretsResultat));
    visa('bygg-disp-summa', kr(d.summa));
    visa('bygg-disp-nyrakning', kr(d.balanserasINyRakning));
    const perAktie = d.antalAktier && d.utdelning > 0 ? d.utdelning / d.antalAktier : 0;
    visa('bygg-per-aktie', perAktie ? `${B.belopp(perAktie, Number.isInteger(perAktie) ? 0 : 2)} kronor per aktie.` : '');
    $('bygg-yttrande-ruta').hidden = !(d.utdelning > 0);
    const nekad = $('bygg-intyg-godkant').value === 'nej';
    $('bygg-intyg-beslut-ruta').hidden = !nekad;
    $('bygg-intyg-ruta').hidden = !$('bygg-intyg-arsstamma').value;

    for (const index of [0, 1]) {
      const y = m && m.flerarsoversikt[index];
      const v = y ? y.varden : {};
      const tkr = (tal) => (tal === undefined ? '' : B.fmt(tal / 1000));
      visa(`bygg-fler${index}-ar`, y ? y.rubrik : '');
      visa(`bygg-fler${index}-netto`, tkr(v.Nettoomsattning));
      visa(`bygg-fler${index}-resultat`, tkr(v.ResultatEfterFinansiellaPoster));
      visa(`bygg-fler${index}-soliditet`, v.Soliditet === undefined ? '' : B.belopp(v.Soliditet, 1));
      $(`bygg-fler${index}`).hidden = !y;
    }

    const dagar = m && R.datum(m);
    $('bygg-dagar').innerHTML = dagar ? `Årsstämman ska hållas senast <b>${dagar.stamma}</b>. Handlingen ska ha kommit in till `
      + `Bolagsverket inom en månad från stämman${dagar.inlamning ? `, alltså senast <b>${dagar.inlamning}</b>` : ''}. `
      + `Kommer den in efter <b>${dagar.avgift}</b> tas en förseningsavgift ut.` : '';
  }

  const radpunkt = ({ text, id }) => `<li>${esc(text)}${id && $(id)
    ? ` <button type="button" class="ar-lank" data-on-click="bygg:till-falt" data-falt="${esc(id)}">Visa</button>` : ''}</li>`;

  /** Listan på vad som fattas, och markeringen av fälten: när någon försökt,
      och direkt när det som står där inte går att läsa. */
  function renderBrister(saknas = R.brister(state.modell)) {
    const nagot = !!state.book;
    $('bygg-brister-ruta').hidden = !nagot || !saknas.length;
    $('bygg-brister').innerHTML = nagot ? saknas.map(radpunkt).join('') : '';
    $('bygg-komplett').hidden = !nagot || !!saknas.length;
    const ids = new Set([...(state.forsokt ? saknas : []), ...(state.modell ? state.modell.olasliga : [])].map(s => s.id));
    for (const el of document.querySelectorAll('#del-a-steg .saknas')) {
      if (ids.has(el.id)) continue;
      el.classList.remove('saknas');
      el.removeAttribute('aria-invalid');
    }
    for (const id of ids) {
      const el = $(id);
      if (!el || !el.closest('#del-a-steg')) continue;
      el.classList.add('saknas');
      if (arFalt(el)) el.setAttribute('aria-invalid', 'true');
    }
  }

  function ritaBoken() {
    const ruta = $('bygg-kalla');
    const book = state.book;
    ruta.hidden = !book;
    $('bygg-forra-ruta').hidden = !book;
    $('bygg-arbete').hidden = !book;
    $('exempel-knapp').hidden = !!book;
    $('exempel-besked').hidden = !state.exempel;
    if (!book) { ruta.innerHTML = ''; return; }
    const period = (p) => (p ? `${p.from} – ${p.tom}` : '');
    ruta.innerHTML = `
      <dl class="ar-facts">
        <dt>Företag</dt><dd>${esc(book.foretagsnamn || '—')} ${esc(B.orgnummer(book.orgnr) || book.orgnr)}</dd>
        <dt>Räkenskapsår</dt><dd>${esc(period(book.rakenskapsar) || '—')}</dd>
        <dt>Året före</dt><dd>${esc(period(book.foregaende) || 'finns inte i filen')}</dd>
        ${book.aldre.length ? `<dt>Äldre år</dt><dd>${esc(book.aldre.map(period).join(', '))}</dd>` : ''}
        <dt>Konton med saldo</dt><dd>${state.rows.length}</dd>
        <dt>Källa</dt><dd>${esc([book.kalla, book.program].filter(Boolean).join(', '))}${
          book.kodning ? ` <span class="ar-note-inline">${esc(book.kodning)}</span>` : ''}</dd>
      </dl>
      ${lista(book.varningar)}`;
  }

  // ── Kontona ───────────────────────────────────────────────────────────────

  const KALLA = { b: 'taxonomin', s: 'INK2', e: 'sidans förslag' };
  const harSaldo = (row) => row.ub || row.ubFg || row.res || row.resFg;
  const utanPost = (row) => !row.element && !B.arResultatrad(row.konto) && !!harSaldo(row);
  const URVAL = {
    alla: ['Alla', () => true],
    /* Programmets egen resultatrad räknas fram i varje bolag, och är inget att ta ställning till. */
    se: ['Att se över', row => utanPost(row) || (row.kalla === 'e' && !row.egen && !B.arResultatrad(row.konto))],
    egna: ['Ändrade', row => row.egen],
  };

  /* Posterna ett konto kan höra till, i uppställningens ordning, under den
     rubrik de står. Två poster kan heta lika — Övriga fordringar är både lång-
     och kortfristiga — och då är det rubriken som skiljer dem. */
  const VALBARA = (() => {
    const grupper = (layout) => {
      const ut = [];
      const rubriker = [];
      for (const row of layout) {
        if (row.a) { rubriker.length = row.d; rubriker[row.d] = row.l; continue; }
        if (!B.POSTER.has(row.n)) continue;
        const rubrik = rubriker.slice(1, row.d).filter(Boolean).slice(-1)[0] || rubriker[0];
        if (!ut.length || ut[ut.length - 1].rubrik !== rubrik) ut.push({ rubrik, poster: [] });
        ut[ut.length - 1].poster.push(row);
      }
      return ut;
    };
    return { resultat: grupper(T.IS), balans: grupper(T.BS) };
  })();

  const alternativ = (row) => `<option value="">— lämnas utanför —</option>` + VALBARA[row.typ].map(({ rubrik, poster }) =>
    `<optgroup label="${esc(rubrik)}">${poster.map(post =>
      `<option value="${post.n}">${esc(post.l)}</option>`).join('')}</optgroup>`).join('');

  /* En lista har alla sina val först när den öppnas. Hundra konton med femtio
     val vardera är femtusen element som ingen tittar på. */
  function fyllVal(select) {
    if (!select || select.dataset.fylld) return;
    const row = state.rows.find(r => r.konto === select.dataset.konto);
    if (!row) return;
    select.innerHTML = alternativ(row);
    select.value = row.element;
    select.dataset.fylld = '1';
  }

  function kontorad(row) {
    const [nu, fg] = row.typ === 'resultat' ? [row.res, row.resFg] : [row.ub, row.ubFg];
    const post = row.element ? B.labelOf(row.element) : B.arResultatrad(row.konto) ? 'räknas fram' : '— lämnas utanför —';
    return `<tr data-konto="${esc(row.konto)}"${utanPost(row) ? ' class="bygg-okopplad"' : ''}>
      <td class="konto">${esc(row.konto)}</td>
      <td class="namn">${esc(row.namn)}</td>
      <td class="belopp">${B.fmt(nu)}</td>
      <td class="belopp">${B.fmt(fg)}</td>
      <td class="post"><select data-konto="${esc(row.konto)}" data-on-change="bygg:koppla"
            aria-label="Post för konto ${esc(row.konto)} ${esc(row.namn)}"><option value="${esc(row.element)}">${esc(post)}</option></select></td>
      <td class="kalla">${row.egen
        ? `ditt val <button type="button" class="ar-lank" data-on-click="bygg:forslaget" data-konto="${esc(row.konto)}">återställ</button>`
        : B.arResultatrad(row.konto) ? '' : KALLA[row.kalla] || ''}</td>
    </tr>`;
  }

  function ritaKoppling() {
    const ruta = $('bygg-koppling');
    if (!state.rows.length) { ruta.innerHTML = ''; return; }
    const antal = Object.fromEntries(Object.entries(URVAL).map(([namn, [, galler]]) => [namn, state.rows.filter(galler).length]));
    if (!antal[state.visa]) state.visa = 'alla';
    ruta.innerHTML = `
      <div id="bygg-omforingar"></div>
      <div class="ar-verktyg">
        <div class="ar-val" role="group" aria-label="Vilka konton som visas">
          ${Object.entries(URVAL).map(([namn, [text]]) => `<button type="button" data-visa="${namn}" data-on-click="bygg:visa"
            aria-pressed="${namn === state.visa}"><span class="text">${text}</span> <span class="antal">${antal[namn]}</span></button>`).join('')}
        </div>
      </div>
      <div class="ar-table-wrap ar-rulle" tabindex="0" role="region" aria-label="Kontona och deras poster">
        <table class="ar-table bygg-konton">
          <thead><tr><th>Konto</th><th>Namn</th><th class="belopp">Saldo</th><th class="belopp">Året före</th>
            <th>Post i årsredovisningen</th><th>Förslaget från</th></tr></thead>
          <tbody>${state.rows.filter(URVAL[state.visa][1]).map(kontorad).join('')}</tbody>
        </table>
      </div>`;
    ritaOmforingar();
  }

  function ritaOmforingar() {
    const utan = state.rows.filter(utanPost);
    $('bygg-omforingar').innerHTML = lista(state.omforingar, 'ar-info-list')
      + (utan.length ? lista([`${utan.map(row => `${row.konto} ${row.namn}`.trim()).join(', ')} har saldo men ingen post, och räknas inte med.`]) : '');
  }

  /* En ändrad rad ritas om där den står, också när den inte längre hör till
     urvalet: den som ändrat den ska se vad det blev. */
  function ritaRad(konto) {
    const rad = document.querySelector(`#bygg-koppling tr[data-konto="${CSS.escape(konto)}"]`);
    if (!rad) return ritaKoppling();
    const hadeFokus = rad.contains(document.activeElement);
    rad.outerHTML = kontorad(state.rows.find(row => row.konto === konto));
    if (hadeFokus) document.querySelector(`#bygg-koppling select[data-konto="${CSS.escape(konto)}"]`).focus({ preventScroll: true });
    for (const knapp of document.querySelectorAll('#bygg-koppling [data-visa]')) {
      knapp.querySelector('.antal').textContent = state.rows.filter(URVAL[knapp.dataset.visa][1]).length;
    }
    ritaOmforingar();
    return undefined;
  }

  // ── Uppställningen ────────────────────────────────────────────────────────

  /** Kontona bakom en post, med sina belopp i postens riktning. */
  function kontonFor(post) {
    const tecken = B.BALANCE.get(post) === 'credit' ? -1 : 1;
    return state.rows.map(row => {
      const [nu, fg] = row.typ === 'resultat' ? [row.res, row.resFg] : [row.ub, row.ubFg];
      return { konto: row.konto, namn: row.namn,
               nu: B.postFor(row, 'nu') === post ? nu * tecken : 0,
               fg: B.postFor(row, 'fg') === post ? fg * tecken : 0 };
    }).filter(rad => rad.nu || rad.fg);
  }

  /** Vilka rader i en uppställning som visas: de med belopp, och rubrikerna över dem. */
  function synliga(layout, nu, fg) {
    const visas = new Set();
    layout.forEach((row, i) => {
      if (row.a || (!nu.has(row.n) && !fg.has(row.n))) return;
      visas.add(i);
      let djup = row.d;
      for (let j = i - 1; j >= 0 && djup > 0; j--) {
        if (layout[j].d < djup) { visas.add(j); djup = layout[j].d; }
      }
    });
    return layout.filter((row, i) => visas.has(i) && !(row.a && row.d === 0));
  }

  function rakning(layout, nu, fg, titel, huvud) {
    const rader = synliga(layout, nu, fg).map(row => {
      const djup = `style="--djup:${Math.max(0, row.d - 1)}"`;
      if (row.a) return `<tr class="rubrik"><th colspan="3" ${djup}>${esc(row.l)}</th></tr>`;
      const tecken = B.displaySign(row.n);
      const cell = (karta) => `<td class="belopp">${karta.has(row.n) ? B.fmt(karta.get(row.n) * tecken) : ''}</td>`;
      const konton = B.POSTER.has(row.n) ? kontonFor(row.n) : [];
      const oppen = state.oppna.has(row.n);
      const namn = konton.length ? `<button type="button" class="ar-oppna" aria-expanded="${oppen}" data-post="${row.n}"
        data-on-click="bygg:konton">${esc(row.l)}</button>` : esc(row.l);
      return `<tr class="${T.CALC[row.n] ? 'summa' : ''}"><td ${djup}>${namn}</td>${cell(nu)}${cell(fg)}</tr>`
        + (oppen ? konton.map(rad => `<tr class="konton"><td ${djup}>${esc(rad.konto)} ${esc(rad.namn)}</td>
            <td class="belopp">${rad.nu ? B.fmt(rad.nu * tecken) : ''}</td><td class="belopp">${rad.fg ? B.fmt(rad.fg * tecken) : ''}</td></tr>`).join('') : '');
    }).join('');
    return `<div><h4>${titel}</h4><div class="ar-table-wrap"><table class="ar-table bygg-uppst">
      <thead><tr><th></th><th class="belopp">${esc(huvud[0])}</th><th class="belopp">${esc(huvud[1])}</th></tr></thead>
      <tbody>${rader}</tbody></table></div></div>`;
  }

  function ritaUppstallning() {
    const ruta = $('bygg-uppstallning');
    const s = state.statements;
    if (!s) { ruta.innerHTML = ''; return; }
    const { rakenskapsar: ar, foregaende: fg } = state.book;
    const dag = (p) => (p ? p.tom : '');
    ruta.innerHTML = `
      ${s.avvikelser.length ? lista(s.avvikelser)
        : '<p class="ar-ok-mark">Räkningarna går ihop: tillgångarna är lika med eget kapital och skulder, och årets resultat är detsamma i båda.</p>'}
      ${lista(s.avvikelserFg.map(text => `Året före: ${text}`), 'ar-info-list')}
      ${lista(s.noteringar, 'ar-info-list')}
      <div class="bygg-rakningar">
        ${rakning(T.IS, s.is, s.isFg, 'Resultaträkning', [dag(ar), dag(fg)])}
        ${rakning(T.BS, s.bs, s.bsFg, 'Balansräkning', [dag(ar), dag(fg)])}
      </div>`;
  }

  /** Kontona under sina poster, som en Excel-fil. */
  async function underlag() {
    await S.skript('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
                   'sha384-+mbV2IY1Zk/X1p/nWllGySJSUN8uMs+gUAN10Or95UBH0fpj6GfKgPmgC5EXieXG');
    await S.skript('./resources/js/xlsxwrite.js?v=20261004');
    const bok = new XlsxWriter('underlag.xlsx');
    const fet = bok.addFormat({ bold: true });
    const oren = bok.addFormat({ num_format: '#,##0.00' });
    const kronor = bok.addFormat({ num_format: '#,##0', bold: true });
    /* En cell som börjar med ett likhetstecken blir en formel i Excel. */
    const text = (varde) => (/^=/.test(varde) ? ` ${varde}` : varde);
    const s = state.statements;
    const { rakenskapsar: ar, foregaende: fg } = state.book;
    for (const [flik, layout, nu, forra] of [['Resultaträkning', T.IS, s.is, s.isFg], ['Balansräkning', T.BS, s.bs, s.bsFg]]) {
      let nummer = 0;
      const rad = (celler, ...format) => {
        celler.forEach((cell, kolumn) => bok.write(nummer, kolumn, cell, format[Math.min(kolumn, format.length - 1)], flik));
        nummer++;
      };
      const kol = (karta, name, tecken) => (karta.has(name) ? karta.get(name) * tecken : '');
      rad(['Post', 'Konto', 'Namn', ar ? ar.tom : '', fg ? fg.tom : ''], fet);
      for (const row of synliga(layout, nu, forra)) {
        if (row.a) { rad([row.l], fet); continue; }
        const tecken = B.displaySign(row.n);
        for (const konto of B.POSTER.has(row.n) ? kontonFor(row.n) : []) {
          rad([row.l, Number(konto.konto), text(konto.namn), konto.nu * tecken, konto.fg * tecken], null, null, null, oren);
        }
        rad([row.l, '', '', kol(nu, row.n, tecken), kol(forra, row.n, tecken)], fet, fet, fet, kronor);
      }
      [38, 8, 38, 16, 16].forEach((bredd, kolumn) => bok.setColumn(kolumn, kolumn, bredd, null, {}, flik));
      bok.freezePanes(flik, 1);
    }
    S.spara(new Blob([await bok.save()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
            `${M.filnamn(state.modell)}-konton.xlsx`);
  }

  // ── Handlingen ────────────────────────────────────────────────────────────

  let visning = null;
  let vantar = 0;

  /**
   * Håll filen lika med formuläret: skriven om när något ändrats, och borta
   * när något fattas.
   */
  function skriv(saknas) {
    const klar = state.skriven && !saknas.length;
    state.ixbrl = klar ? B.buildIxbrl(state.modell) : '';
    state.filnamn = klar ? M.filnamn(state.modell) + '.xhtml' : '';
    for (const id of ['bygg-hamta-knapp', 'bygg-anvand']) $(id).disabled = !klar;
    const ruta = $('bygg-resultat');
    ruta.hidden = !state.skriven;
    const en = saknas.length === 1;
    ruta.innerHTML = !state.skriven ? '' : klar
      ? `<p class="ar-ok-mark">Handlingen är skriven: ${esc(state.filnamn)}, ${kvotFormatBytes(new Blob([state.ixbrl]).size)}.</p>
        <p class="ar-note-inline">Ändrar du något ovan skrivs den om.</p>`
      : `<p class="ar-bad-mark">Handlingen är inte komplett längre. Den går att hämta igen när ${en ? 'uppgiften'
        : `de ${saknas.length} uppgifterna`} ovan är ${en ? 'ifylld' : 'ifyllda'}.</p>`;
  }

  /** Förhandsvisningen, som går att öppna långt innan handlingen är klar. */
  function visaHandlingen() {
    clearTimeout(vantar);
    if (state.modell && $('bygg-visning').open) visning.visa(state.ixbrl || B.buildIxbrl(state.modell));
  }

  function visaSnart() {
    clearTimeout(vantar);
    vantar = setTimeout(visaHandlingen, 250);
  }

  const nullstallHandling = () => Object.assign(state, { forsokt: false, skriven: false, ixbrl: '', filnamn: '' });

  // ── Personerna ────────────────────────────────────────────────────────────

  let nummer = 0;

  function personBlock(person = {}) {
    const id = `person${++nummer}`;
    const ruta = (klass, etikett, falt2) => `<div class="ar-field"><label for="${id}-${klass}">${etikett}</label>${falt2}</div>`;
    const text = (klass, varde, extra = '') => `<input type="text" id="${id}-${klass}" class="bygg-${klass}" value="${esc(varde || '')}"
      data-on-input="bygg:falt" autocomplete="off" ${extra}>`;
    return `<div class="bygg-person">
      ${ruta('tilltalsnamn', 'Tilltalsnamn', text('tilltalsnamn', person.tilltalsnamn))}
      ${ruta('efternamn', 'Efternamn', text('efternamn', person.efternamn))}
      ${ruta('roll', 'Roll', text('roll', person.roll, 'list="bygg-roller"'))}
      ${ruta('person-datum', 'Datum, om ett annat', `<input type="date" id="${id}-person-datum" class="bygg-person-datum"
        value="${esc(person.datum || '')}" data-on-input="bygg:falt">`)}
      <button type="button" class="ar-btn" data-on-click="bygg:ta-bort-person" aria-label="Ta bort underskriften">Ta bort</button>
    </div>`;
  }

  function ritaPersoner(folk) {
    $('bygg-underskrifter').innerHTML = (folk.length ? folk : [{}]).map(personBlock).join('');
  }

  /* Den som skriver under intyget är oftast den som skriver under först. */
  function fyllIntygare() {
    const [forst] = personer().filter(person => person.efternamn.trim());
    if (!forst || !$('bygg-intyg-arsstamma').value) return;
    if ($('bygg-intyg-efternamn').value || $('bygg-intyg-tilltalsnamn').value) return;
    const roll = [...$('bygg-intyg-roll').options].find(val => val.value.toLowerCase() === forst.roll.trim().toLowerCase());
    laggIn({ 'bygg-intyg-tilltalsnamn': forst.tilltalsnamn.trim(), 'bygg-intyg-efternamn': forst.efternamn.trim(),
             ...(roll ? { 'bygg-intyg-roll': roll.value } : {}) }, null, 'harlett');
  }

  // ── Handlingar ────────────────────────────────────────────────────────────

  S.handlingar({
    'bygg:koppla': (event, select) => {
      const row = state.rows.find(r => r.konto === select.dataset.konto);
      if (select.value === row.forslag) state.koppling.delete(row.konto);
      else state.koppling.set(row.konto, select.value);
      efterBokforing({ konto: row.konto });
    },
    'bygg:forslaget': (event, knapp) => {
      const { konto } = knapp.dataset;
      state.koppling.delete(konto);
      efterBokforing({ konto });
      document.querySelector(`#bygg-koppling select[data-konto="${CSS.escape(konto)}"]`).focus({ preventScroll: true });
      KVOT_ARSRED_UTKAST.sparaSnart();
    },
    'bygg:visa': (event, knapp) => {
      state.visa = knapp.dataset.visa;
      ritaKoppling();
      const vald = document.querySelector(`#bygg-koppling [data-visa="${state.visa}"]`);
      if (vald) vald.focus({ preventScroll: true });
    },
    'bygg:konton': (event, knapp) => {
      const { post } = knapp.dataset;
      if (!state.oppna.delete(post)) state.oppna.add(post);
      ritaUppstallning();
      document.querySelector(`#bygg-uppstallning [data-post="${post}"]`).focus({ preventScroll: true });
    },
    'bygg:underlag': underlag,

    'bygg:falt': () => efterFalt(),
    'bygg:minne': (event, el) => {
      state.minne[el.id] = el.type === 'checkbox' ? el.checked : el.value;
      efterFalt();
    },
    'bygg:stamma': () => { fyllIntygare(); efterFalt(); },
    'bygg:till-falt': (event, knapp) => S.tillFalt(knapp.dataset.falt),

    'bygg:lagg-till-person': () => {
      $('bygg-underskrifter').insertAdjacentHTML('beforeend', personBlock());
      $('bygg-underskrifter').lastElementChild.querySelector('input').focus();
      efterFalt();
    },
    'bygg:ta-bort-person': (event, knapp) => {
      knapp.closest('.bygg-person').remove();
      if (!document.querySelector('.bygg-person')) ritaPersoner([]);
      $('bygg-lagg-till').focus();
      efterFalt();
      KVOT_ARSRED_UTKAST.sparaSnart();
    },

    'bygg:generera': () => {
      state.forsokt = true;
      const saknas = R.brister(state.modell);
      if (!saknas.length) state.skriven = true;
      renderBrister(saknas);
      skriv(saknas);
      if (saknas.length) $('bygg-brister-rubrik').focus();
      else $('bygg-visning').open = true;
    },
    'bygg:taggar': (event, ruta) => visning.taggar(ruta.checked),

    'bygg:hamta': () => S.spara(new Blob([state.ixbrl], { type: 'application/xhtml+xml;charset=utf-8' }), state.filnamn),
    'bygg:docx': () => KVOT_ARSRED_EXPORT.exportDocument(state.ixbrl, 'docx', state.filnamn),
    'bygg:pdf': () => KVOT_ARSRED_EXPORT.exportDocument(state.ixbrl, 'pdf', state.filnamn),

    /* Del B får handlingen som en fil, precis som om den kommit från disken. */
    'bygg:anvand': async () => {
      await KVOT_ARSRED.las(new File([state.ixbrl], state.filnamn, { type: 'application/xhtml+xml' }));
      S.tillFalt('del-b', 'start');
    },

    'bygg:rensa': async () => {
      if (!await KVOT_ARSRED_UTKAST.lamna()) return;
      omgang++;
      tom();
      KVOT_ARSRED_UTKAST.ritaLista();
      $('bygg-drop').focus();
    },
  });

  /** Töm sidan: inget inläst, och fälten som när den öppnades. */
  function tom() {
    Object.assign(state, { book: null, exempel: false, visa: 'alla', oppna: new Set(), modell: null }, TOMT(), EGET());
    nullstallHandling();
    for (const el of faltlista()) {
      if (el.type === 'checkbox') el.checked = el.defaultChecked;
      else if (el.tagName === 'SELECT') el.selectedIndex = Math.max(0, [...el.options].findIndex(val => val.defaultSelected));
      else el.value = el.defaultValue;
    }
    /* Numret i del B går samma väg som det kom. */
    if ($('orgnr').dataset.ifylld) {
      $('orgnr').value = '';
      delete $('orgnr').dataset.ifylld;
      $('orgnr').dispatchEvent(new Event('input', { bubbles: true }));
    }
    ritaPersoner([]);
    K.borja();
    KVOT_ARSRED_TIDIGARE.tom();
    $('bygg-visning').open = false;
    visning.tom();
    efterBokforing();
  }

  // ── Utkast ────────────────────────────────────────────────────────────────

  /** Har någon gjort något här som bokföringen inte ger tillbaka? */
  const egetArbete = () => state.koppling.size > 0 || state.egnaRader.length > 0 || Object.keys(state.egnaNoter).length > 0
    || Object.values(state.minne).some(Boolean) || personer().some(person => person.tilltalsnamn || person.efternamn)
    || Object.values(K.alla()).some(kalla => !['bokforing', 'harlett', 'forval', 'exempel'].includes(kalla));

  /*
    Bokföringen och det som rättats i den står inte i fälten, så det är vad
    utkastet hämtar härifrån. En Map blir en lista på vägen ut och en Map igen
    på vägen in: JSON kan inte bära en Map.
  */
  const KARTOR = ['kontonamn', 'ib', 'ub', 'ubFg', 'res', 'resFg'];

  function snapshot() {
    if (!state.book) return null;
    const book = { ...state.book };
    for (const namn of KARTOR) book[namn] = [...(state.book[namn] || [])];
    book.aldre = state.book.aldre.map(year => ({ ...year, ub: [...year.ub], res: [...year.res] }));
    return { book, koppling: state.rows.map(row => [row.konto, row.element]),
             egnaRader: M.rattadeRader(state.book, state), egnaNoter: M.rattadeNoter(state.book, state) };
  }

  /**
   * Det som rättats för hand i ett utkast, så långt det hör hemma här.
   *
   * Utkastet kan komma ur en fil som någon annan skrivit. Bara det sidan själv
   * kunde ha sparat tas med.
   */
  function rattat(data, book) {
    const from = book.rakenskapsar ? book.rakenskapsar.from : '';
    const heltal = (celler, finns) => Object.fromEntries(Object.entries(celler || {})
      .filter(([namn, varde]) => finns(namn) && Number.isFinite(varde)).map(([namn, varde]) => [namn, Math.round(varde)]));
    const egnaNoter = {};
    for (const [post, delar] of Object.entries(data.egnaNoter || {})) {
      const mall = KVOT_ARSRED_NOTER.POST.get(post);
      if (!mall || !delar) continue;
      egnaNoter[post] = Object.fromEntries(mall.delar.filter(del => delar[del.slag]).map(del => [del.slag, {
        ib: Math.round(Number(delar[del.slag].ib) || 0),
        rorelser: heltal(delar[del.slag].rorelser, element => del.rorelser.some(r => r.element === element)),
      }]));
    }
    return {
      koppling: new Map((data.koppling || []).filter(([konto, element]) =>
        element !== B.defaultElement(konto, from) && (!element || B.POSTER.has(element)))),
      egnaRader: (data.egnaRader || []).filter(rad => rad && T.RORELSER.some(([namn]) => namn === rad.nyckel))
        .map(rad => ({ nyckel: rad.nyckel, borta: rad.borta === true, celler: heltal(rad.celler, kolumn => B.EK.has(kolumn)) })),
      egnaNoter,
    };
  }

  /** Bokföringen ur ett utkast, och det som rättats i den. */
  function restore(data) {
    const book = { program: '', orgnr: '', foretagsnamn: '', varningar: [], verifikationer: [], ...data.book };
    for (const namn of KARTOR) book[namn] = new Map(data.book[namn] || []);
    /* Utkast från sidans första version har inga ingående balanser. */
    if (!book.ib.size) book.ib = new Map(book.ubFg);
    book.aldre = (data.book.aldre || []).map(year => ({ ...year, ub: new Map(year.ub), res: new Map(year.res) }));
    Object.assign(state, { book }, rattat(data, book));
  }

  // ── Start ─────────────────────────────────────────────────────────────────

  function init() {
    visning = S.visning('bygg-ram');
    S.slappyta('bygg-drop', 'bygg-file-input', lasFiler);
    for (const type of ['pointerdown', 'focusin']) {
      $('bygg-koppling').addEventListener(type, (event) => {
        if (event.target.matches && event.target.matches('select[data-konto]')) fyllVal(event.target);
      });
    }
    $('bygg-visning').addEventListener('toggle', visaHandlingen);
    ritaPersoner([]);
    efterBokforing();
  }

  return { init, state, falt, personer, laggIn, tom, egetArbete, snapshot, restore, rattat, lasFiler, ta, efterBokforing, efterFalt };
})();
