/* ==========================================================================
   arsred-kontroll.js — kontrollen av en iXBRL-årsredovisning

   Handlingen läses en gång, till en lista med taggade uppgifter, och varje
   kontroll går igenom den. De tittar på två saker: att filen är hel, så som
   Bolagsverkets egen kontroll kräver, och att den säger samma sak överallt.
   Summorna ska vara summan av sina delar, i varje räkning och varje år, och
   samma uppgift ska ha samma värde var den än står.

   Det som kräver Bolagsverkets register går inte att kontrollera här: om
   företaget måste ha revisor, om den som skriver under är behörig, om en
   årsredovisning för året redan kommit in.

   Den här filen rör inte sidan. Den får en handling och svarar med en lista.
   ========================================================================== */

const KVOT_ARSRED_KONTROLL = (() => {
  'use strict';

  const B = KVOT_ARSRED_BYGG;
  const T = KVOT_ARSRED_TAXONOMI;
  const L = KVOT_ARSRED_LASARE;
  const N = KVOT_ARSRED_NOTER;

  const NS = Object.freeze({
    xhtml: 'http://www.w3.org/1999/xhtml',
    ix11: 'http://www.xbrl.org/2013/inlineXBRL',
    ix10: 'http://www.xbrl.org/2008/inlineXBRL',
    xbrli: 'http://www.xbrl.org/2003/instance',
    link: 'http://www.xbrl.org/2003/linkbase',
    xlink: 'http://www.w3.org/1999/xlink',
    xsi: 'http://www.w3.org/2001/XMLSchema-instance',
  });

  /* Så ska organisationsnumret vara utpekat i varje kontext. */
  const SCHEMA = 'http://www.bolagsverket.se';

  /* Uppgifterna om själva handlingen. De syns inte, så ingen märker när de
     fattas. */
  const DOLDA = Object.freeze([
    ['SprakHandlingUpprattadList', 'språket'],
    ['LandForetagetsSateList', 'landet där företaget har sitt säte'],
    ['RedovisningsvalutaHandlingList', 'valutan'],
    ['BeloppsformatList', 'beloppsformatet'],
    ['FinansiellRapportList', 'vem som avger årsredovisningen'],
  ]);

  const INTYG = Object.freeze([
    ['FaststallelseResultatBalansrakning', 'intyget om att räkningarna är fastställda'],
    ['Arsstamma', 'årsstämmans datum'],
    ['IntygandeOriginalInnehall', 'intyget om att innehållet är originalets'],
  ]);
  const INTYGARE = Object.freeze([['Tilltalsnamn', 'tilltalsnamn'], ['Efternamn', 'efternamn'], ['Foretradarroll', 'roll']]);
  /* Taxonomins eget namn är felstavat. Båda duger. */
  const INTYGSDATUM = ['UnderskriftFastallelseintygDatum', 'UnderskriftFaststallelseintygDatum'];

  /* En inlämnad handling är ett papper. Det som hämtar eller kör något gör den
     till något annat. */
  const FORBJUDNA = ['script', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'form', 'input', 'button',
                     'textarea', 'select', 'audio', 'video', 'source', 'track', 'canvas', 'base'];

  const lokalt = (qname) => String(qname || '').split(':').pop();
  const fmt = (v) => (Number.isInteger(v) ? B.fmt(v) : v.toLocaleString('sv-SE', { maximumFractionDigits: 2 }));
  const arDatum = (text) => /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text));

  // ── Läsa handlingen ───────────────────────────────────────────────────────

  /**
   * Beloppet i ett ix:nonFraction.
   *
   * Texten är skriven för en läsare, 7 773 000 eller 1 485 i tusental. Formatet
   * säger vilket tecken som är decimaltecken, skalan hur många nollor som är
   * underförstådda, och minustecknet är ett attribut.
   *
   * @param {Element} el
   * @returns {number} NaN när texten inte är ett tal
   */
  function belopp(el) {
    const varde = L.skrivetTal(el.textContent, el.getAttribute('format')) * 10 ** (Number(el.getAttribute('scale')) || 0);
    return el.getAttribute('sign') === '-' ? -varde : varde;
  }

  /**
   * Hur långt från det skrivna beloppet det rätta kan ligga.
   *
   * Ett belopp i tusental är avrundat till närmaste tusental, och två sådana
   * får skilja sig utan att något är fel.
   */
  function osakerhet(el) {
    const decimaler = el.getAttribute('decimals');
    const skala = Number(el.getAttribute('scale')) || 0;
    const steg = decimaler === null || decimaler === 'INF' ? (skala > 0 ? skala : null) : -Number(decimaler);
    return steg === null || Number.isNaN(steg) ? 0 : 0.5 * 10 ** steg;
  }

  /**
   * Läs en handling.
   *
   * Den tolkas som XHTML och inte som HTML. En HTML-läsare lagar nästan vad som
   * helst, och en fil med en trasig tagg hade sett hel ut här och fallit hos
   * Bolagsverket.
   *
   * @param {Uint8Array} bytes
   * @returns {Object} { bytes, text, doc, fel, ns, fakta, perioder }
   */
  function oppna(bytes) {
    const handling = { bytes, text: null, doc: null, fel: '', ns: null, fakta: [], perioder: new Map() };
    try {
      handling.text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes);
    } catch (error) {
      ignoreFailure('arsred-kontroll.utf8', error);
      return handling;
    }
    const doc = new DOMParser().parseFromString(handling.text, 'application/xhtml+xml');
    const fel = doc.getElementsByTagName('parsererror')[0];
    if (fel) {
      handling.fel = (fel.textContent || '').replace(/^This page contains the following errors:/, '')
        .replace(/Below is a rendering of the page.*$/s, '').replace(/\s+/g, ' ').trim();
      return handling;
    }
    handling.doc = doc;
    handling.ns = [NS.ix11, NS.ix10].find(ns => doc.getElementsByTagNameNS(ns, '*').length) || null;
    if (!handling.ns) return handling;

    const { fakta, perioder } = L.faktaUr(doc);
    handling.perioder = perioder;
    /* En enhet kan heta vad som helst. Vad den mäter säger om talet är en
       procentsats. */
    const procent = new Set([...doc.getElementsByTagNameNS(NS.xbrli, 'unit')].filter(el => /(^|:)pure$/.test(el.textContent.trim()))
      .map(el => el.getAttribute('id')));
    handling.fakta = fakta.filter(({ el }) => el.namespaceURI === handling.ns).map(({ el, text, tupel, grupp }, index) => {
      const siffra = el.localName === 'nonFraction';
      const qname = el.getAttribute('name') || '';
      return {
        index, el, qname, namn: lokalt(qname), kontext: el.getAttribute('contextRef') || '',
        period: perioder.get(el.getAttribute('contextRef')) || null,
        text, siffra, varde: siffra ? belopp(el) : undefined, osakerhet: siffra ? osakerhet(el) : 0,
        enhet: el.getAttribute('unitRef') || '', procent: siffra && procent.has(el.getAttribute('unitRef')), tupel, grupp,
        nil: el.getAttributeNS(NS.xsi, 'nil') === 'true',
        dold: !!el.closest('*|hidden'),
      };
    });
    return handling;
  }

  /* Det som taxonomin saknar ett svenskt namn på, eller kallar något som bara
     går att förstå på sin plats i handlingen. */
  const NAMN = (() => {
    const map = new Map(Object.entries({
      BeloppsformatList: 'Beloppsformat',
      RakenskapsarForstaDag: 'Räkenskapsårets första dag',
      RakenskapsarSistaDag: 'Räkenskapsårets sista dag',
      ForetagetsNamn: 'Företagets namn',
      TillgangarAvsattningarSkulderTuple: 'Tillgång eller skuld som hör till flera poster',
      FaststallelseResultatBalansrakning: 'Intyg: räkningarna är fastställda',
      Arsstamma: 'Intyg: årsstämmans datum',
      ArsstammaResultatDispositionGodkannaStyrelsensForslag: 'Intyg: stämman godkände förslaget',
      ArsstammaResultatDispositionInteGodkannaStyrelsensForslag: 'Intyg: stämman godkände inte förslaget',
      ArsstammaResultatDispositionBeslutstext: 'Intyg: stämmans eget beslut',
      IntygandeOriginalInnehall: 'Intyg: innehållet är originalets',
      UnderskriftFaststallelseintygElektroniskt: 'Intyg: elektroniskt underskrivet',
      UnderskriftFaststallelseintygForetradareTilltalsnamn: 'Intyg: tilltalsnamn',
      UnderskriftFaststallelseintygForetradareEfternamn: 'Intyg: efternamn',
      UnderskriftFaststallelseintygForetradareForetradarroll: 'Intyg: roll',
      UnderskriftFastallelseintygDatum: 'Intyg: datum',
      UnderskriftFaststallelseintygDatum: 'Intyg: datum',
    }));
    /* I en not heter raden bara Inköp. Här behöver den säga av vad. */
    for (const { rubrik, kommentar, delar } of N.POST.values()) {
      if (kommentar) map.set(kommentar, `${rubrik}: kommentar`);
      for (const { slag, element, rorelser } of delar) {
        map.set(element, `${rubrik}: ${N.NAMN[slag]}`);
        for (const r of rorelser) map.set(r.element, `${rubrik}: ${r.etikett.toLowerCase()}`);
      }
    }
    for (const [post, tupel] of T.AVSKRIVNING) map.set(tupel, `Avskrivningsprincip: ${B.labelOf(post).toLowerCase()}`);
    return map;
  })();

  /** Vad en taggad uppgift heter för en människa. */
  const etikett = (faktum) => {
    const namn = typeof faktum === 'string' ? faktum : faktum.namn;
    return NAMN.get(namn) || B.labelOf(namn);
  };

  const periodtext = (p) => (!p ? 'okänd period' : p.from ? `${p.from} – ${p.tom}` : p.tom);

  // ── Kontrollerna ──────────────────────────────────────────────────────────

  /**
   * Granska en handling.
   *
   * @param {Object} handling - från oppna()
   * @param {Object} [mot] - { orgnr: det skrivna numret, typ: vad filen innehåller }
   * @returns {Object[]} { niva: 'error'|'warn'|'info'|'ok', rubrik, detalj, fakta }
   */
  function granska(handling, { orgnr = '', typ = 'arsredovisning_komplett' } = {}) {
    const svar = [];
    const sag = (niva, rubrik, detalj = '', fakta = []) => svar.push({ niva, rubrik, detalj, fakta: fakta.map(f => f.index) });
    const { bytes, text, doc, fakta, perioder } = handling;

    if (text === null) {
      sag('error', 'Filen är inte sparad som UTF-8', 'Bolagsverket tar bara emot UTF-8. Spara om filen med den teckenkodningen.');
      return svar;
    }
    teckenkodning();
    if (!doc) {
      sag('error', 'Filen är trasig: den är inte giltig XHTML', handling.fel);
      return svar;
    }
    if (!markup()) return svar;

    const har = new Map();
    for (const f of fakta) { if (!har.has(f.namn)) har.set(f.namn, []); har.get(f.namn).push(f); }
    const forsta = (namn) => (har.get(namn) || [])[0];
    const textFor = (namn) => (forsta(namn) ? forsta(namn).text : '');

    const k2 = taxonomi();
    foretaget();
    const slut = rakenskapsar();
    periodernas();
    doldaUppgifter();
    belopptaggar();
    referenser();
    dubbletter();
    if (typ !== 'revisionsberattelse') {
      summor();
      omslutning();
      if (k2) { egetKapital(); disposition(); }
      underskrifter();
      anstallda();
    }
    intyget();
    fristaende();
    return svar;

    // ── Filen ───────────────────────────────────────────────────────────────

    function teckenkodning() {
      const uppgiven = /^\uFEFF?<\?xml[^>]*encoding\s*=\s*["']([^"']+)["']/i.exec(text);
      if (uppgiven && !/^utf-?8$/i.test(uppgiven[1])) {
        sag('error', `Filen säger att den är ${uppgiven[1]}, men är sparad som UTF-8`, 'Den som läser filen följer det den säger, och får fel tecken. Första raden ska ange UTF-8.');
      } else sag('ok', 'Teckenkodningen är UTF-8');
      if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
        sag('warn', 'Filen börjar med ett osynligt tecken, en BOM', 'Det är tillåtet, men alla program klarar det inte. Spara filen utan BOM om den avvisas.');
      }
    }

    function markup() {
      const rot = doc.documentElement;
      if (rot.namespaceURI !== NS.xhtml || rot.localName !== 'html') {
        sag('error', 'Filen är inte en XHTML-sida', `Den börjar med <${rot.nodeName}>.`);
      } else sag('ok', 'Filen är giltig XHTML');
      if (handling.ns === NS.ix11) { sag('ok', 'Taggarna är Inline XBRL 1.1'); return true; }
      if (handling.ns === NS.ix10) {
        sag('warn', 'Taggarna är Inline XBRL 1.0', 'Bolagsverkets taxonomier är gjorda för version 1.1.');
        return true;
      }
      sag('error', 'Filen har inga taggar', 'Den går att läsa, men ingen uppgift i den är utpekad för en dator. Då är den ingen årsredovisning i formatet iXBRL.');
      return false;
    }

    function taxonomi() {
      const adresser = [...doc.getElementsByTagNameNS(NS.link, 'schemaRef')]
        .map(el => (el.getAttributeNS(NS.xlink, 'href') || el.getAttribute('href') || '').trim());
      if (!adresser.length) {
        sag('error', 'Filen säger inte vilken taxonomi den följer', 'En link:schemaRef ska peka ut den i ix:references.');
        return true;
      }
      const lokal = adresser.filter(href => !/^https?:\/\//i.test(href));
      if (lokal.length) sag('error', 'Taxonomin pekas ut som en fil på en dator', `${lokal.join('\n')}\nBolagsverket behöver taxonomins publicerade adress.`);
      const annan = adresser.filter(href => /^https?:\/\//i.test(href) && !/^https?:\/\/([\w-]+\.)*taxonomier\.se\//i.test(href));
      if (annan.length) sag('warn', 'Filen följer också en taxonomi som inte finns på taxonomier.se', annan.join('\n'));
      const svensk = adresser.map(href => /\/gaap\/(k2|k3)[\w-]*\/.*?(\d{4}-\d{2}-\d{2})/i.exec(href)).find(Boolean);
      if (svensk) sag('ok', `Taxonomin är ${svensk[1].toUpperCase()}, version ${svensk[2]}`, adresser.join('\n'));
      else if (!lokal.length) sag('info', 'Taxonomin är varken K2 eller K3', adresser.join('\n'));
      return !svensk || svensk[1].toUpperCase() === 'K2';
    }

    // ── Företaget och året ──────────────────────────────────────────────────

    function foretaget() {
      const nummer = [...doc.getElementsByTagNameNS(NS.xbrli, 'identifier')];
      const olika = [...new Set(nummer.map(el => (el.textContent || '').trim()))];
      if (!olika.length) {
        sag('error', 'Filen säger inte vilket företag den gäller', 'Varje xbrli:context ska ha en xbrli:identifier med organisationsnumret.');
        return;
      }
      const [egetNummer] = olika;
      const siffror = egetNummer.replace(/\D/g, '');
      if (olika.length > 1) sag('error', 'Filen pekar ut mer än ett företag', olika.join(', '));
      if (!/^\d{6}-\d{4}$/.test(egetNummer)) {
        sag('error', 'Organisationsnumret är fel skrivet', `”${egetNummer}” ska ha formen NNNNNN-NNNN.`);
      } else if (!KVOT_ARSRED_RAD.luhn(siffror)) {
        sag('error', 'Organisationsnumret stämmer inte', `Den sista siffran i ${egetNummer} är en kontrollsiffra, och den är fel.`);
      } else sag('ok', `Organisationsnumret är ${egetNummer}`);

      const scheman = [...new Set(nummer.map(el => el.getAttribute('scheme') || ''))].filter(s => s !== SCHEMA);
      if (scheman.length) sag('error', 'Organisationsnumret är utpekat på fel sätt', `scheme="${scheman.join('", "')}" ska vara ${SCHEMA}.`);

      const skrivet = String(orgnr || '').replace(/\D/g, '').slice(-10);
      if (skrivet.length === 10 && siffror !== skrivet) {
        sag('error', 'Organisationsnumret i fältet matchar inte filen', `Fältet: ${skrivet}. Filen: ${egetNummer}.`);
      }
      const taggat = har.get('Organisationsnummer') || [];
      const avviker = taggat.filter(f => f.text.replace(/\D/g, '').slice(-10) !== siffror.slice(-10));
      if (avviker.length) sag('error', 'Organisationsnumret i texten är ett annat än det i taggarna', `Texten: ${avviker[0].text}. Taggarna: ${egetNummer}.`, avviker);
      if (!textFor('ForetagetsNamn')) sag('error', 'Företagets namn är inte taggat', 'ForetagetsNamn saknas.');
    }

    function rakenskapsar() {
      const from = textFor('RakenskapsarForstaDag');
      const tom = textFor('RakenskapsarSistaDag');
      const hela = [...perioder.values()].filter(p => p.from);
      const senaste = hela.length ? hela.reduce((a, b) => (b.tom > a.tom ? b : a)) : null;
      if (!from || !tom) {
        sag('warn', 'Räkenskapsårets första och sista dag är inte taggade', 'RakenskapsarForstaDag och RakenskapsarSistaDag säger vilket år filen gäller.');
        return senaste ? senaste.tom : '';
      }
      if (!arDatum(from) || !arDatum(tom) || from >= tom) {
        sag('error', 'Räkenskapsårets datum är fel', `${from} – ${tom}`);
        return tom;
      }
      if (hela.some(p => p.from === from && p.tom === tom)) sag('ok', `Räkenskapsåret är ${from} – ${tom}`);
      else sag('error', 'Beloppen hör till ett annat år än det filen säger', `Räkenskapsåret är ${from} – ${tom}, men filens perioder är ${[...new Set(hela.map(periodtext))].join(', ') || 'inga'}.`);
      if (tom > KVOT_ARSRED_RAD.langst(from)) sag('error', 'Räkenskapsåret är längre än 18 månader', `${from} – ${tom}`);
      const dagar = new Set([...perioder.values()].filter(p => !p.from).map(p => p.tom));
      if (!dagar.has(tom)) sag('error', 'Balansräkningen är inte daterad till årets sista dag', `Ingen balansdag i filen är ${tom}.`);
      const fore = [...perioder.values()].map(p => p.tom).filter(dag => dag < tom).sort();
      const dagenFore = new Date(Date.parse(from) - 86400000).toISOString().slice(0, 10);
      if (!fore.length) sag('info', 'Filen har inget jämförelseår', 'Det är rätt för ett bolags första räkenskapsår, och annars fel.');
      else if (!fore.includes(dagenFore)) sag('warn', 'Jämförelseåret slutar inte dagen före räkenskapsårets början', `Året börjar ${from}. Närmaste år före slutar ${fore.pop()}.`);
      return tom;
    }

    /** Filens perioder: ingen baklänges, och inga år i flerårsöversikten som går in i varandra. */
    function periodernas() {
      const bakvanda = [...perioder.values()].filter(p => p.from && p.from > p.tom);
      if (bakvanda.length) {
        sag('error', `${antal(bakvanda.length, 'period i filen slutar', 'perioder i filen slutar')} innan den börjar`, bakvanda.map(periodtext).join('\n'));
        return;
      }
      const aren = [...new Map(['Nettoomsattning', 'ResultatEfterFinansiellaPoster'].flatMap(namn => har.get(namn) || [])
        .filter(f => !f.tupel && f.period && f.period.from).map(f => [periodtext(f.period), f])).values()]
        .sort((a, b) => (a.period.from < b.period.from ? -1 : 1));
      const krock = aren.flatMap((f, i) => (i && f.period.from <= aren[i - 1].period.tom ? [[aren[i - 1], f]] : []));
      if (krock.length) {
        sag('warn', 'Åren i flerårsöversikten går in i varandra', krock.map(par => par.map(f => periodtext(f.period)).join(' och ')).join('\n'), krock.flat());
      }
    }

    function doldaUppgifter() {
      const saknas = DOLDA.filter(([namn]) => !har.has(namn));
      if (saknas.length) {
        sag('warn', `Handlingen säger inte allt om sig själv: ${saknas.map(([, vad]) => vad).join(', ')} saknas`, saknas.map(([namn]) => namn).join(', '));
      } else sag('ok', 'Språk, land, valuta och beloppsformat är angivna');

      /* Sidhuvudet bär uppgifter som inte ska läsas av människor. */
      const huvud = doc.getElementsByTagNameNS(handling.ns, 'header')[0];
      if (!huvud) { sag('error', 'Filen saknar ix:header', 'Perioderna, enheterna och taxonomin ska stå i den.'); return; }
      const stilar = [...doc.getElementsByTagNameNS(NS.xhtml, 'style')].map(el => el.textContent).join('\n');
      let gomd = false;
      for (let el = huvud.parentElement; el && el.localName !== 'body'; el = el.parentElement) {
        const klass = (el.getAttribute('class') || '').split(/\s+/).filter(Boolean);
        gomd = gomd || /display\s*:\s*none/i.test(el.getAttribute('style') || '') || el.hasAttribute('hidden')
          || klass.some(k => new RegExp(`\\.${k.replace(/[^\w-]/g, '')}\\b[^{}]*\\{[^}]*display\\s*:\\s*none`, 'i').test(stilar));
      }
      if (!gomd) sag('warn', 'Uppgifter som ska vara dolda syns på sidan', 'ix:header behöver ligga i ett element med display:none. Annars står språk och valuta som lös text i handlingen.');
    }

    // ── Taggarna ────────────────────────────────────────────────────────────

    function belopptaggar() {
      const siffror = fakta.filter(f => f.siffra && !f.nil);
      const olasliga = siffror.filter(f => Number.isNaN(f.varde));
      if (olasliga.length) {
        sag('error', `${antal(olasliga.length, 'belopp går', 'belopp går')} inte att läsa som tal`,
          radlista(olasliga, f => `${etikett(f)}: ”${f.text}”`), olasliga);
      }
      const minus = siffror.filter(f => /^\s*[-\u2212\u2013]\s*\d/.test(f.el.textContent) && !/dash/i.test(f.el.getAttribute('format') || ''));
      if (minus.length) {
        sag('error', `Minustecknet står inuti taggen på ${antal(minus.length, 'belopp', 'belopp')}`,
          `Tecknet ska stå utanför, och taggen ha sign="-".\n${radlista(minus, f => `${etikett(f)}: ${f.text}`)}`, minus);
      }
      const utan = siffror.filter(f => !f.el.getAttribute('format') && !/^\s*\d+(\.\d+)?\s*$/.test(f.el.textContent) && !minus.includes(f) && !olasliga.includes(f));
      if (utan.length) {
        sag('error', `${antal(utan.length, 'belopp är skrivet', 'belopp är skrivna')} med mellanslag eller komma utan att taggen säger det`,
          `Taggen behöver ett format, till exempel ixt:numspacecomma.\n${radlista(utan, f => `${etikett(f)}: ${f.text}`)}`, utan);
      }
      if (!olasliga.length && !minus.length && !utan.length && siffror.length) sag('ok', `Alla ${siffror.length} belopp går att läsa`);
    }

    function referenser() {
      const kontexter = new Set([...doc.getElementsByTagNameNS(NS.xbrli, 'context')].map(el => el.getAttribute('id')));
      const enheter = new Set([...doc.getElementsByTagNameNS(NS.xbrli, 'unit')].map(el => el.getAttribute('id')));
      const utanKontext = fakta.filter(f => !kontexter.has(f.kontext));
      const utanEnhet = fakta.filter(f => f.siffra && !enheter.has(f.enhet));
      const utanDecimaler = fakta.filter(f => f.siffra && !f.nil && !f.el.hasAttribute('decimals') && !f.el.hasAttribute('precision'));
      if (utanKontext.length) sag('error', `${antal(utanKontext.length, 'uppgift hör', 'uppgifter hör')} till en period som inte finns i filen`, radlista(utanKontext, f => `${etikett(f)}: contextRef="${f.kontext}"`), utanKontext);
      if (utanEnhet.length) sag('error', `${antal(utanEnhet.length, 'belopp saknar', 'belopp saknar')} enhet`, radlista(utanEnhet, f => `${etikett(f)}: unitRef="${f.enhet}"`), utanEnhet);
      if (utanDecimaler.length) sag('error', `${antal(utanDecimaler.length, 'belopp säger', 'belopp säger')} inte hur noggrant det är`, `decimals saknas.\n${radlista(utanDecimaler, etikett)}`, utanDecimaler);
      const ids = [...doc.querySelectorAll('[id]')].map(el => el.getAttribute('id'));
      const dubbla = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
      if (dubbla.length) sag('error', 'Samma id används mer än en gång', dubbla.slice(0, 10).join(', '));
      if (!utanKontext.length && !utanEnhet.length && !utanDecimaler.length && !dubbla.length) sag('ok', `Alla ${fakta.length} taggar pekar rätt`, `${kontexter.size} perioder och ${enheter.size} enheter.`);
    }

    /** Samma uppgift för samma tid, med olika värden. */
    function dubbletter() {
      const grupper = new Map();
      for (const f of fakta) {
        if (f.tupel || f.nil || !f.namn) continue;
        const nyckel = `${f.namn}|${f.kontext}|${f.enhet}`;
        if (!grupper.has(nyckel)) grupper.set(nyckel, []);
        grupper.get(nyckel).push(f);
      }
      const rent = (t) => t.replace(/\s+/g, ' ').trim();
      let flera = 0;
      let fel = 0;
      for (const lista of grupper.values()) {
        if (lista.length < 2) continue;
        flera++;
        const [a] = lista;
        const olika = lista.filter(b => (a.siffra
          ? Math.abs(a.varde - b.varde) > a.osakerhet + b.osakerhet + 1e-6
          : rent(a.text) !== rent(b.text)));
        if (!olika.length) continue;
        fel++;
        const skrivet = [...new Set(lista.map(f => (f.siffra ? fmt(f.varde) : f.text)))];
        sag('error', `${etikett(a)} har olika värden på olika ställen`, `${periodtext(a.period)}: ${skrivet.join(' och ')}`, [a, ...olika]);
      }
      if (flera && !fel) sag('ok', 'Uppgifter som står på flera ställen är desamma överallt', `${flera} uppgifter.`);
    }

    // ── Räkningarna ─────────────────────────────────────────────────────────

    /** Beloppen per period: periodens nyckel -> Map namn -> faktum. */
    function perPeriod() {
      const ut = new Map();
      for (const f of fakta) {
        if (!f.siffra || f.tupel || f.nil || Number.isNaN(f.varde) || !f.period) continue;
        const nyckel = periodtext(f.period);
        if (!ut.has(nyckel)) ut.set(nyckel, new Map());
        const finns = ut.get(nyckel).get(f.namn);
        /* Flerårsöversikten är i tusental. Räkningens egen rad är noggrannare. */
        if (!finns || f.osakerhet < finns.osakerhet) ut.get(nyckel).set(f.namn, f);
      }
      return ut;
    }

    function summor() {
      let provade = 0;
      let fel = 0;
      for (const [period, belopp2] of perPeriod()) {
        for (const [summa, delar] of Object.entries(T.CALC)) {
          const hel = belopp2.get(summa);
          const finns = delar.map(([namn, vikt]) => [belopp2.get(namn), vikt]).filter(([f]) => f);
          /* K3 har andra rader än K2, och de fattas i delarna här. */
          if (!k2 || !hel || !finns.length) continue;
          provade++;
          const rakna = finns.reduce((sum, [f, vikt]) => sum + f.varde * vikt, 0);
          const tal = 0.5 * (finns.length + 1) + hel.osakerhet + finns.reduce((sum, [f]) => sum + f.osakerhet, 0);
          if (Math.abs(rakna - hel.varde) <= tal) continue;
          fel++;
          sag('error', `${etikett(summa)} är inte summan av sina delar`,
            `${period}: delarna blir ${fmt(rakna)}, men det står ${fmt(hel.varde)}.\n${finns.map(([f, vikt]) => `${vikt < 0 ? '−' : '+'} ${etikett(f)} ${fmt(f.varde)}`).join('\n')}`
            + '\nAntingen är ett belopp fel, eller så är en rad inte taggad.', [hel, ...finns.map(([f]) => f)]);
        }
      }
      if (provade && !fel) sag('ok', `Alla ${provade} summor i räkningarna stämmer`);
      if (!provade && k2) sag('info', 'Räkningarnas summor gick inte att kontrollera', 'Varken resultaträkningens eller balansräkningens delar är taggade.');
    }

    function omslutning() {
      const perDag = [...perPeriod()];
      let provade = 0;
      for (const [period, belopp2] of perDag) {
        const par = (a, b, rubrik, ok) => {
          const [x, y] = [belopp2.get(a), belopp2.get(b)];
          if (!x || !y) return;
          provade++;
          const skillnad = x.varde - y.varde;
          if (Math.abs(skillnad) > Math.max(x.osakerhet + y.osakerhet, 0.5)) {
            sag('error', rubrik, `${period}: ${etikett(a)} är ${fmt(x.varde)} och ${etikett(b)} är ${fmt(y.varde)}. Det skiljer ${fmt(Math.abs(skillnad))}.`, [x, y]);
          } else sag('ok', ok, `${period}: ${fmt(x.varde)}`);
        };
        par('Tillgangar', 'EgetKapitalSkulder', 'Balansräkningen går inte ihop', 'Balansräkningen går ihop');
      }
      /* Årets resultat står i resultaträkningen för året och i balansräkningen
         på dess sista dag. */
      for (const [, belopp2] of perDag) {
        const iRes = belopp2.get('AretsResultat');
        if (!iRes) continue;
        const dag = perDag.find(([period]) => period === iRes.period.tom);
        const iBal = dag && dag[1].get('AretsResultatEgetKapital');
        if (!iBal) continue;
        if (Math.abs(iRes.varde - iBal.varde) > Math.max(iRes.osakerhet + iBal.osakerhet, 0.5)) {
          sag('error', 'Årets resultat är olika i de två räkningarna', `${periodtext(iRes.period)}: resultaträkningen säger ${fmt(iRes.varde)}, balansräkningen ${fmt(iBal.varde)}.`, [iRes, iBal]);
        } else sag('ok', 'Årets resultat är detsamma i båda räkningarna', `${periodtext(iRes.period)}: ${fmt(iRes.varde)}`);
      }
      if (!provade) sag('warn', 'Balansomslutningen är inte taggad', 'Tillgangar och EgetKapitalSkulder behövs för att se att balansräkningen går ihop.');
    }

    /** Från årets början till dess slut, kolumn för kolumn. */
    function egetKapital() {
      const alla = perPeriod();
      const ar = [...alla].find(([, m]) => [...m.values()].some(f => f.period.from && f.period.tom === slut && f.namn === 'AretsResultat'));
      if (!ar) return;
      const { from } = ar[1].get('AretsResultat').period;
      const dagenFore = new Date(Date.parse(from) - 86400000).toISOString().slice(0, 10);
      const [in2, ut] = [alla.get(dagenFore), alla.get(slut)];
      if (!in2 || !ut) return;
      let provade = 0;
      let fel = 0;
      for (const [kolumn, { rubrik, rorelser }] of B.EK) {
        const rader = [...rorelser.values()].map(r => [ar[1].get(r.element), r.riktning]).filter(([f]) => f);
        const [ib, ub] = [in2.get(kolumn), ut.get(kolumn)];
        if (!rader.length || !ub) continue;
        provade++;
        const rakna = (ib ? ib.varde : 0) + rader.reduce((sum, [f, riktning]) => sum + f.varde * riktning, 0);
        if (Math.abs(rakna - ub.varde) <= 0.5 * (rader.length + 2)) continue;
        fel++;
        sag('warn', `Förändringen av ${rubrik.toLowerCase()} går inte ihop`, `Raderna ger ${fmt(rakna)} vid årets slut, men det står ${fmt(ub.varde)}.`, [ub, ...rader.map(([f]) => f)]);
      }
      if (provade && !fel) sag('ok', 'Förändringen av eget kapital går ihop');
    }

    function disposition() {
      const dag = perPeriod().get(slut);
      if (!dag) return;
      const [medel, forslag] = [dag.get('FrittEgetKapital'), dag.get('ForslagDisposition')];
      if (!medel || !forslag) return;
      let fel = false;
      if (Math.abs(medel.varde - forslag.varde) > 0.5) {
        fel = true;
        sag('error', 'Förslaget till disposition är inte hela beloppet', `Till förfogande finns ${fmt(medel.varde)}, och förslaget omfattar ${fmt(forslag.varde)}.`, [medel, forslag]);
      }
      /* Taxonomin säger inte vad summan är summan av. Tas en fond i anspråk
         skrivs den med plus av somliga och minus av andra. */
      const delar = ['Utdelning', 'Fondemission', 'AvsattningReservfond', 'BalanserasINyRakning'].map(namn => dag.get(`ForslagDisposition${namn}`)).filter(Boolean);
      const fond = [...dag.keys()].some(namn => namn.startsWith('ForslagDispositionIanspraktagande'));
      const rakna = delar.reduce((sum, f) => sum + f.varde, 0);
      if (delar.length && !fond && Math.abs(rakna - forslag.varde) > 0.5) {
        fel = true;
        sag('error', 'Förslaget till disposition är inte summan av sina delar',
          `Delarna blir ${fmt(rakna)}, men det står ${fmt(forslag.varde)}.\n${delar.map(f => `+ ${etikett(f)} ${fmt(f.varde)}`).join('\n')}`, [forslag, ...delar]);
      }
      if (!fel) sag('ok', 'Resultatdispositionen omfattar hela beloppet', fmt(medel.varde));
    }

    // ── Underskrifterna och intyget ─────────────────────────────────────────

    function underskrifter() {
      const datum = textFor('UndertecknandeArsredovisningDatum');
      const folk = (har.get('UnderskriftHandlingEfternamn') || []).length;
      if (!folk) sag('warn', 'Inga underskrifter är taggade', 'Namnet på var och en som skriver under årsredovisningen ska vara taggat.');
      if (!datum) sag('warn', 'Årsredovisningens datum är inte taggat', 'UndertecknandeArsredovisningDatum saknas.');
      else if (arDatum(datum) && slut && datum <= slut) sag('error', 'Årsredovisningen är daterad före räkenskapsårets slut', `Daterad ${datum}. Året slutar ${slut}.`, [forsta('UndertecknandeArsredovisningDatum')]);
      else if (folk) sag('ok', `Årsredovisningen är undertecknad av ${folk} och daterad ${datum}`);
      const tidiga = (har.get('UndertecknandeDatum') || []).filter(f => arDatum(f.text) && arDatum(datum) && f.text < datum);
      if (tidiga.length) sag('warn', 'Någon har skrivit under innan årsredovisningen var klar', `Daterad ${datum}. Underskriven ${tidiga.map(f => f.text).join(', ')}.`, tidiga);
      /* Revisorn skriver under med samma taggar, och har en titel i stället för en roll. */
      const halva = [];
      for (const f of har.get('UnderskriftHandlingEfternamn') || []) {
        if (!f.tupel || /Revisor/i.test(f.grupp)) continue;
        const fattas = [['tilltalsnamn', 'Tilltalsnamn'], ['roll', 'Roll', 'Titel']].filter(([, ...namnen]) =>
          !namnen.some(namn => (har.get(`UnderskriftHandling${namn}`) || []).some(g => g.tupel === f.tupel && g.text))).map(([vad]) => vad);
        if (fattas.length) halva.push([f, `${f.text}: ${fattas.join(' och ')} saknas`]);
      }
      if (halva.length) sag('warn', 'Någon som skriver under saknar tilltalsnamn eller roll', halva.map(([, vad]) => vad).join('\n'), halva.map(([f]) => f));
    }

    function anstallda() {
      const negativa = (har.get('MedelantaletAnstallda') || []).filter(f => f.varde < 0);
      if (negativa.length) sag('error', 'Medelantalet anställda är mindre än noll', negativa.map(f => `${periodtext(f.period)}: ${fmt(f.varde)}`).join('\n'), negativa);
    }

    function intyget() {
      const revision = fakta.some(f => /^Revisionsberattelse|^Revisorspateckning|^UnderskriftRevis/i.test(f.namn));
      if (typ === 'revisionsberattelse') {
        if (revision) sag('ok', 'Filen har en taggad revisionsberättelse');
        else sag('error', 'Filen har ingen revisionsberättelse', 'Inget i den är taggat som en revisionsberättelse.');
        return;
      }
      const saknas = INTYG.filter(([namn]) => !har.has(namn)).map(([, vad]) => vad);
      const datum = INTYGSDATUM.find(namn => har.has(namn));
      if (!datum) saknas.push('intygets datum');
      if (saknas.length === INTYG.length + 1) {
        sag('warn', 'Fastställelseintyget saknas', 'Det skrivs efter årsstämman, och måste finnas när årsredovisningen lämnas in.');
      } else if (saknas.length) {
        sag('error', `Fastställelseintyget är inte helt: ${saknas.join(', ')} saknas`);
      }
      const namnlost = saknas.length > INTYG.length ? [] : INTYGARE.filter(([namn]) => !textFor(`UnderskriftFaststallelseintygForetradare${namn}`)).map(([, vad]) => vad);
      if (namnlost.length) sag('warn', `Fastställelseintyget säger inte allt om den som skriver under: ${namnlost.join(', ')} saknas`);

      /* Intygets meningar står i taxonomin. En annan lydelse avvisas. */
      const rent = (t) => t.replace(/\s+/g, ' ').trim();
      let fel = 0;
      for (const [namn, lydelser] of Object.entries(T.INTYG)) {
        for (const f of har.get(namn) || []) {
          if (lydelser.includes(rent(f.text))) continue;
          fel++;
          sag('error', `Fel lydelse i fastställelseintyget: ${etikett(f).replace(/^Intyg: /, '').toLowerCase()}`, `Det står: ${rent(f.text)}\nDet ska stå: ${lydelser.join('\neller: ')}`, [f]);
        }
      }
      const stamma = textFor('Arsstamma');
      if (arDatum(stamma) && slut) {
        if (stamma <= slut) { fel++; sag('error', 'Årsstämman är daterad före räkenskapsårets slut', `Stämman: ${stamma}. Året slutar ${slut}.`, [forsta('Arsstamma')]); }
        const intygat = datum ? textFor(datum) : '';
        if (arDatum(intygat) && intygat < stamma) { fel++; sag('error', 'Fastställelseintyget är daterat före årsstämman', `Intyget: ${intygat}. Stämman: ${stamma}.`, [forsta(datum)]); }
        const avgiven = textFor('UndertecknandeArsredovisningDatum');
        if (arDatum(avgiven) && avgiven > stamma) { fel++; sag('error', 'Årsredovisningen är daterad efter årsstämman', `Daterad ${avgiven}. Stämman: ${stamma}.`); }
      }
      if (!saknas.length && !namnlost.length && !fel) sag('ok', 'Fastställelseintyget är helt och har rätt lydelse');

      if (typ === 'arsredovisning_komplett' && !revision) {
        sag('info', 'Filen har ingen revisionsberättelse', 'Det är rätt för ett bolag utan revisor. Kommer den i en egen fil, välj det ovan.');
      }
      if (typ === 'arsredovisning_kompletteras' && revision) {
        sag('warn', 'Revisionsberättelsen finns redan i filen', 'Du har valt att den kommer för sig.');
      }
    }

    // ── Innehållet ──────────────────────────────────────────────────────────

    function fristaende() {
      const aktivt = FORBJUDNA.map(namn => [namn, doc.getElementsByTagNameNS(NS.xhtml, namn).length]).filter(([, n]) => n)
        .map(([namn, n]) => `${n} <${namn}>`);
      const hamtar = new Set();
      let handelser = 0;
      let skriptadresser = 0;
      for (const el of doc.getElementsByTagName('*')) {
        if (el.namespaceURI === NS.link) continue;
        if (el.namespaceURI === NS.xhtml && el.localName === 'meta' && /^refresh$/i.test(el.getAttribute('http-equiv') || '')) aktivt.push('<meta http-equiv="refresh">');
        for (const { name, value } of el.attributes) {
          if (/^on/i.test(name)) { handelser++; continue; }
          /* En adress som själv är ett skript kör när någon klickar på den. Webbläsaren bryr sig inte om mellanrum i den. */
          if (/^(href|xlink:href|src|action|formaction|data)$/i.test(name) && /^(javascript|vbscript):/i.test(value.replace(/[\u0000-\u0020]/g, ''))) { skriptadresser++; continue; }
          /* En länk i texten hämtar inget förrän någon klickar på den. */
          if (/^(src|href|xlink:href|data|poster)$/i.test(name) && !(el.localName === 'a' && name === 'href')
            && value.trim() && !/^(data:|#)/i.test(value.trim())) hamtar.add(`${el.localName}: ${value.trim()}`);
          if (name === 'style') for (const [, adress] of value.matchAll(/url\(\s*["']?(?!data:|#)([^"')]+)/gi)) hamtar.add(`stil: ${adress}`);
        }
      }
      for (const stil of doc.getElementsByTagNameNS(NS.xhtml, 'style')) {
        for (const [, adress] of stil.textContent.matchAll(/(?:@import\s+(?:url\()?|url\()\s*["']?(?!data:|#)([^"')\s]+)/gi)) hamtar.add(`stilmall: ${adress}`);
      }
      if (aktivt.length) sag('error', 'Handlingen innehåller sådant som kör eller tar emot något', `${aktivt.join(', ')}\nEn inlämnad årsredovisning ska vara stilla, som ett papper.`);
      if (handelser || skriptadresser) {
        sag('error', 'Handlingen innehåller skript', [handelser && `${handelser} attribut som börjar på on.`,
          skriptadresser && `${antal(skriptadresser, 'adress', 'adresser')} som är ett skript, javascript: eller vbscript:.`].filter(Boolean).join('\n'));
      }
      if (hamtar.size) sag('error', 'Handlingen hämtar något utifrån', `${[...hamtar].slice(0, 10).join('\n')}${hamtar.size > 10 ? `\noch ${hamtar.size - 10} till` : ''}\nBilder och stilar ska ligga i filen.`);
      if (!aktivt.length && !handelser && !skriptadresser && !hamtar.size) sag('ok', 'Handlingen klarar sig själv', 'Inga skript, och inget som hämtas utifrån.');
    }
  }

  const antal = (n, en, flera) => `${n} ${n === 1 ? en : flera}`;
  const radlista = (lista, skriv) => lista.slice(0, 8).map(f => skriv(f)).join('\n') + (lista.length > 8 ? `\noch ${lista.length - 8} till` : '');

  return { oppna, granska, belopp, osakerhet, etikett, periodtext, NS };
})();
