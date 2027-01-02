/* ==========================================================================
   arsred-modell.js — från bokföringen och formuläret till modellen

   Två steg, och inget av dem rör sidan. rakna() tar bokföringen och det som
   rättats för hand och ger räkningarna, noterna och förändringen av eget
   kapital. modell() lägger till det som skrivits i formuläret och ger den
   modell som skrivs ut, granskas och förhandsvisas.

   Formuläret kommer hit som ett vanligt objekt, fältets id -> dess innehåll,
   alltså precis det ett utkast sparar. Därför går det att skriva handlingen ur
   ett utkast utan att sidan är öppen, och därför kan hela vägen köras i Node.
   ========================================================================== */

const KVOT_ARSRED_MODELL = (() => {
  'use strict';

  const B = KVOT_ARSRED_BYGG;
  const N = KVOT_ARSRED_NOTER;

  // ── Räkningarna ───────────────────────────────────────────────────────────

  /**
   * Allt som följer av bokföringen, med det som rättats för hand.
   *
   * @param {Object} book - från parseSie() eller parseSpirisCsv()
   * @param {Object} [egna] - { koppling: Map konto -> post, egnaRader, egnaNoter }
   * @returns {Object} { rows, omforingar, statements, noter, egetKapital }
   */
  function rakna(book, { koppling = new Map(), egnaRader = [], egnaNoter = {} } = {}) {
    const rows = B.accounts(book);
    for (const row of rows) {
      row.forslag = row.element;
      const vald = koppling.get(row.konto);
      /* En post som inte längre finns, eller en summa, är inget val. */
      if (vald === undefined || vald === row.element || (vald && !B.POSTER.has(vald))) continue;
      row.element = vald;
      row.egen = true;
    }
    const slut = [book.rakenskapsar && book.rakenskapsar.tom, book.foregaende && book.foregaende.tom];
    const omforingar = B.reclassify(rows, slut);
    const statements = B.statements(rows, slut);
    return {
      rows, omforingar, statements,
      noter: N.anlaggningsnoter(rows, book, statements, egnaNoter),
      egetKapital: B.egetKapitalMatris(statements, egnaRader),
    };
  }

  /* Beloppen i en rad eller en del av en not, utan det som är noll. */
  const belopp = (celler) => Object.entries(celler || {}).filter(([namn, v]) => v && namn !== B.TOTALT)
    .map(([namn, v]) => `${namn} ${v}`).sort().join(', ');

  /**
   * Alla rader i förändringen av eget kapital, öppnade för rättning.
   *
   * De som redan är rättade står som de är. De andra tas över som sidan räknade
   * dem, och minns vad det var: den som ingen ändrar är inte rättad.
   *
   * @param {Object[]} egnaRader - de som är rättade
   * @param {Object} egetKapital - från rakna(), med dem
   * @returns {Object[]}
   */
  function oppnadeRader(egnaRader, egetKapital) {
    const egna = new Set(egnaRader.map(rad => rad.nyckel));
    return [...egnaRader, ...egetKapital.rader.filter(rad => rad.nyckel && !egna.has(rad.nyckel)).map(({ nyckel, celler }) => {
      const { [B.TOTALT]: bort, ...sidans } = celler;
      return { nyckel, celler: { ...sidans }, sidans };
    })];
  }

  /**
   * De rader i förändringen av eget kapital som någon har ändrat, av dem som
   * öppnats för rättning.
   *
   * Det som står som sidan räknade det är inte rättat. Det ska följa med när
   * bokföringen läses in på nytt och inte stå kvar på de gamla beloppen.
   *
   * @param {Object} book
   * @param {Object} eget - det som rakna() tar emot
   * @returns {Object[]}
   */
  function rattadeRader(book, eget) {
    if (!eget.egnaRader.length) return eget.egnaRader;
    const { statements, egetKapital } = rakna(book, { koppling: eget.koppling });
    const raknad = new Map(egetKapital.rader.map(rad => [rad.nyckel, belopp(rad.celler)]));
    const skilda = (mot) => eget.egnaRader.filter(rad => belopp(rad.celler) !== mot(rad));
    const urBoken = (rad) => raknad.get(rad.nyckel) || '';
    /* Räknas en orörd rad annorlunda bredvid de ändrade står allt kvar. */
    const bild = (rader) => JSON.stringify(B.egetKapitalMatris(statements, rader).rader.map(rad => belopp(rad.celler)));
    /* Bredvid en rättad rad kan sidan ha räknat en annan än ur boken ensam. */
    return [skilda(rad => rad.sidans ? belopp(rad.sidans) : urBoken(rad)), skilda(urBoken)]
      .find(andrade => bild(andrade) === bild(eget.egnaRader)) || eget.egnaRader;
  }

  /**
   * De noter som någon har ändrat, av dem som öppnats för rättning.
   *
   * @param {Object} book
   * @param {Object} eget - det som rakna() tar emot
   * @returns {Object} post -> dess egna tal
   */
  function rattadeNoter(book, eget) {
    if (!Object.keys(eget.egnaNoter).length) return eget.egnaNoter;
    const raknade = new Map(rakna(book, { koppling: eget.koppling }).noter.map(not => [not.post, N.tillEgen(not)]));
    const bild = (delar) => Object.entries(delar || {}).map(([slag, del]) => [slag, del.ib || 0, belopp(del.rorelser)])
      .filter(([, ib, rorelser]) => ib || rorelser).map(String).sort().join('; ');
    return Object.fromEntries(Object.entries(eget.egnaNoter).filter(([post, delar]) => bild(delar) !== bild(raknade.get(post))));
  }

  // ── Åren ──────────────────────────────────────────────────────────────────

  /**
   * Ett datum flyttat ett helt antal år.
   *
   * Dagen och månaden står stilla, vilket är rätt för ett räkenskapsår som inte
   * lagts om. Månadens sista dag blir månadens sista dag, så att den 28
   * februari 2025 blir den 29 februari 2024.
   *
   * @param {string} iso - ÅÅÅÅ-MM-DD
   * @param {number} steg
   * @returns {string}
   */
  function skiftAr(iso, steg) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (!m) return '';
    const sista = (ar) => new Date(Date.UTC(ar, Number(m[2]), 0)).getUTCDate();
    const ar = Number(m[1]) + steg;
    const dag = Number(m[3]) === sista(Number(m[1])) ? sista(ar) : Math.min(Number(m[3]), sista(ar));
    return `${ar}-${m[2]}-${String(dag).padStart(2, '0')}`;
  }

  /**
   * Kortnamn för ett räkenskapsår, som i en flerårsöversikt: 2025/26 för ett
   * brutet år och bara årtalet för ett kalenderår.
   *
   * @param {{from: string, tom: string}} period
   * @returns {string}
   */
  function periodEtikett(period) {
    const from = String(period.from || '');
    const tom = String(period.tom || '');
    if (!from || !tom) return (tom || from).slice(0, 4);
    return from.slice(0, 4) === tom.slice(0, 4) ? tom.slice(0, 4)
      : `${from.slice(0, 4)}/${tom.slice(2, 4)}`;
  }

  const dag = (iso, steg) => (iso ? new Date(Date.parse(iso + 'T00:00:00Z') + steg * 86400000).toISOString().slice(0, 10) : '');

  /**
   * Åren före de två som räkningarna visar: vad fälten ska innehålla enligt
   * bokföringen, i tusental kronor.
   *
   * Ett år som inte finns i bokföringen antas vara tolv månader långt och ta
   * slut dagen innan nästa börjar. Det gäller också när nästa är förlängt eller
   * förkortat.
   *
   * @param {Object} book
   * @param {Object[]} rows - från rakna(), för kopplingen
   * @returns {Object[]} två år: { from, tom, netto, resultat, soliditet, bokfort }
   */
  function aldreAr(book, rows) {
    if (!book.foregaende) return [];
    const koppling = new Map(rows.map(row => [row.konto, row.element]));
    const ut = [];
    let nasta = book.foregaende.from;
    while (ut.length < 2) {
      const dagenFore = dag(nasta, -1);
      const year = book.aldre.find(y => y.tom === dagenFore);
      if (year) {
        const matt = B.nyckeltal(year, koppling);
        const tkr = (v) => {
          const helt = v === undefined ? undefined : Math.round(v / 1000);
          return helt === undefined ? '' : (helt < 0 ? '-' : '') + B.belopp(helt);
        };
        ut.push({ from: year.from, tom: year.tom, bokfort: true, netto: tkr(matt.Nettoomsattning),
                  resultat: tkr(matt.ResultatEfterFinansiellaPoster),
                  soliditet: matt.Soliditet === undefined ? '' : String(matt.Soliditet).replace('.', ',') });
      } else {
        ut.push({ from: dag(skiftAr(dagenFore, -1), 1), tom: dagenFore, bokfort: false, netto: '', resultat: '', soliditet: '' });
      }
      nasta = ut[ut.length - 1].from;
    }
    return ut;
  }

  // ── Modellen ──────────────────────────────────────────────────────────────

  const TJANSTEUPPDRAG = {
    huvudregeln: 'Företagets intäkter från uppdrag till fast pris redovisas enligt huvudregeln.',
    alternativregeln: 'Företagets intäkter från uppdrag till fast pris redovisas enligt alternativregeln.',
  };

  /**
   * Modellen som skrivs ut.
   *
   * @param {Object} bok - från rakna()
   * @param {Object} falt - fältets id -> innehåll, som i ett utkast
   * @param {Object[]} personer - { tilltalsnamn, efternamn, roll, datum }
   * @returns {Object|null} null när ingen bokföring är inläst
   */
  function modell(bok, falt, personer) {
    const s = bok && bok.statements;
    if (!s) return null;

    const text = (id) => String(falt[id] ?? '').trim();
    /* Ett tal som inte går att läsa är inte noll, och inte heller tomt. Det
       säger modellen till om, med fältets id. */
    const olasliga = [];
    const tal = (id, vad) => {
      const varde = B.tal(falt[id]);
      if (!Number.isNaN(varde)) return varde;
      olasliga.push({ id, text: `”${text(id)}” går inte att läsa som ett tal (${vad}).` });
      return undefined;
    };
    /* Ett antal som ingen kan ha är inte heller något att räkna med. */
    const antal = (id, vad, duger, krav) => {
      const varde = tal(id, vad);
      if (varde === undefined || duger(varde)) return varde;
      olasliga.push({ id, text: `”${text(id)}” kan inte vara ${vad}: det ska vara ${krav}.` });
      return undefined;
    };
    const kronor = (id, vad) => {
      const varde = tal(id, vad);
      return varde === undefined ? undefined : Math.round(varde);
    };
    const period = (namn) => ({ from: text(`bygg-${namn}-from`), tom: text(`bygg-${namn}-tom`) });
    const hel = (p) => (p.from && p.tom ? p : null);

    const ar = period('ar');
    const fg = hel(period('fg'));

    /* Flerårsöversikten är i tusental i formuläret, som i förra årets
       årsredovisning. Modellen håller kronor hela vägen. */
    const matt = (is, bs) => ({
      Nettoomsattning: is.get('Nettoomsattning'),
      ResultatEfterFinansiellaPoster: is.get('ResultatEfterFinansiellaPoster'),
      Soliditet: B.soliditet(bs),
    });
    const flerarsoversikt = [{ ar: 0, rubrik: periodEtikett(ar), varden: matt(s.is, s.bs) }];
    const tidigareAr = [];
    const utanDagar = [];
    if (fg) {
      flerarsoversikt.push({ ar: 1, rubrik: periodEtikett(fg), varden: matt(s.isFg, s.bsFg) });
      for (const index of [2, 3]) {
        const year = hel(period(`ar${index}`));
        const tkr = (id, vad) => {
          const varde = tal(id, vad);
          return varde === undefined ? undefined : Math.round(varde * 1000);
        };
        const varden = {
          Nettoomsattning: tkr(`bygg-ar${index}-netto`, 'nettoomsättning i flerårsöversikten'),
          ResultatEfterFinansiellaPoster: tkr(`bygg-ar${index}-resultat`, 'resultat i flerårsöversikten'),
          Soliditet: tal(`bygg-ar${index}-soliditet`, 'soliditet i flerårsöversikten'),
        };
        /* Ett år utan siffror fanns inte, eller har inte fyllts i. */
        if (Object.values(varden).every(v => v === undefined)) continue;
        if (!year) { utanDagar.push(['from', 'tom'].map(del => `bygg-ar${index}-${del}`).find(id => !text(id))); continue; }
        flerarsoversikt.push({ ar: 2 + tidigareAr.length, rubrik: periodEtikett(year), varden });
        tidigareAr.push({ ...year, falt: `bygg-ar${index}` });
      }
    }

    const bs = (name) => s.bs.get(name) || 0;
    const utdelning = kronor('bygg-disp-utdelning', 'föreslagen utdelning') || 0;
    const antalAktier = antal('bygg-antal-aktier', 'antal aktier', v => v > 0 && Number.isInteger(v), 'ett helt tal större än noll');
    const anstallda = (id, vad) => antal(id, vad, v => v >= 0, 'noll eller mer');
    const summa = bs('Overkursfond') + bs('BalanseratResultat') + bs('AretsResultatEgetKapital');

    const datum = text('bygg-datum');
    const stamma = text('bygg-intyg-arsstamma');
    const godkant = text('bygg-intyg-godkant') !== 'nej';

    return {
      orgnr: text('bygg-orgnr'),
      foretagsnamn: text('bygg-foretagsnamn'),
      sate: text('bygg-sate'),
      rakenskapsar: ar,
      foregaende: fg,
      tidigareAr,
      aldreUtanDagar: utanDagar,
      avgivande: text('bygg-avgivande') || 'styrelsen',
      verksamhet: text('bygg-verksamhet'),
      vasentligaHandelser: text('bygg-handelser'),
      flerarsoversikt,
      kommentarFlerarsoversikt: text('bygg-kommentar-flerar'),
      egetKapital: bok.egetKapital,
      kommentarEgetKapital: text('bygg-kommentar-eget-kapital'),
      resultatdisposition: {
        overkursfond: bs('Overkursfond'), balanserat: bs('BalanseratResultat'),
        aretsResultat: bs('AretsResultatEgetKapital'), summa,
        utdelning, balanserasINyRakning: summa - utdelning,
        antalAktier,
      },
      yttrandeVinstutdelning: utdelning ? text('bygg-yttrande') : '',
      redovisningsprinciper: text('bygg-principer'),
      nyckeltalsdefinitioner: text('bygg-nyckeltal'),
      medelantalAnstallda: anstallda('bygg-anstallda', 'medelantalet anställda'),
      medelantalAnstalldaFg: fg ? anstallda('bygg-anstallda-fg', 'medelantalet anställda föregående år') : undefined,
      /* Årsredovisningen dateras med dagen då innehållet bestämdes, och det är
         senast när den skrivs under (2 kap. 7 § årsredovisningslagen). */
      klartDatum: text('bygg-klart-datum') || datum,
      ort: text('bygg-ort'),
      datum,
      underskrifter: (personer || []).filter(person => (person.efternamn || '').trim()).map(person => ({
        tilltalsnamn: (person.tilltalsnamn || '').trim(), efternamn: person.efternamn.trim(),
        roll: (person.roll || '').trim(), datum: person.datum || '',
      })),
      /* De som inte skrivs ut, för att efternamnet fattas. */
      utanEfternamn: (personer || []).filter(person => !(person.efternamn || '').trim()
        && ['tilltalsnamn', 'roll', 'datum'].some(del => (person[del] || '').trim()))
        .map(person => (person.tilltalsnamn || '').trim() || (person.roll || '').trim()),
      faststallelseintyg: stamma ? {
        datumArsstamma: stamma,
        godkant,
        beslut: godkant ? '' : text('bygg-intyg-beslut'),
        tilltalsnamn: text('bygg-intyg-tilltalsnamn'),
        efternamn: text('bygg-intyg-efternamn'),
        roll: text('bygg-intyg-roll'),
        datum: text('bygg-intyg-datum') || stamma,
      } : null,
      noter: noter(bok, falt, { text, tal, kronor }),
      is: s.is, isFg: s.isFg, bs: s.bs, bsFg: s.bsFg,
      avvikelser: s.avvikelser,
      avvikelserFg: s.avvikelserFg,
      olasliga,
      programversion: '2',
    };
  }

  /* En avskrivningstid skrivs ofta som ett spann, 5–10, så den är text. Orden
     efter talet står redan i kolumnens rubrik. */
  const tid = (varde) => varde.replace(/\s*(år|%|procent)\.?$/i, '');

  function noter(bok, falt, { text, kronor }) {
    const avskr = (post, del) => text(`bygg-avskr-${del}-${post}`);
    return {
      anlaggningar: bok.noter,
      anlaggningKommentar: Object.fromEntries(bok.noter
        .map(not => [not.post, text(`bygg-not-kommentar-${not.post}`)]).filter(([, varde]) => varde)),
      avskrivning: N.skrivsAv(bok.noter).map(not => ({
        post: not.post, benamning: avskr(not.post, 'namn') || not.rubrik,
        ar: tid(avskr(not.post, 'ar')), procent: tid(avskr(not.post, 'procent')),
      })),
      avskrivningKommentar: text('bygg-avskrivning-kommentar'),
      tjansteuppdrag: TJANSTEUPPDRAG[text('bygg-tjansteuppdrag')] || '',
      andradePrinciper: text('bygg-andrade-principer'),
      exceptionella: {
        text: text('bygg-exceptionella'),
        poster: Object.keys(falt).filter(id => falt[id] === true && /^bygg-exceptionell-/.test(id))
          .map(id => id.slice('bygg-exceptionell-'.length)),
      },
      langfristiga5: kronor('bygg-langfristiga5', 'skulder efter fem år'),
      langfristiga5Text: text('bygg-langfristiga5-text'),
      utanDelade: falt['bygg-delade-utelamna'] === true,
      sakerheter: {
        ...Object.fromEntries(N.SAKERHETER.map(([nyckel, , etikett]) =>
          [nyckel, kronor(`bygg-sak-${nyckel}`, etikett.toLowerCase())])),
        kommentar: text('bygg-sak-kommentar'),
      },
      eventual: kronor('bygg-eventual', 'eventualförpliktelser'),
      eventualText: text('bygg-eventual-text'),
      narstaende: text('bygg-narstaende'),
      moderforetag: text('bygg-moderforetag'),
      handelserEfter: text('bygg-handelser-efter'),
      ovrigt: text('bygg-ovrigt'),
    };
  }

  // ── Från ett år till nästa ────────────────────────────────────────────────

  /* Det som brukar stå kvar från ett år till nästa. Resten hör till året:
     händelser, datum, utdelning och belopp som ändras. */
  const BESTAR = new Set(['bygg-sate', 'bygg-avgivande', 'bygg-verksamhet', 'bygg-principer', 'bygg-nyckeltal',
    'bygg-yttrande', 'bygg-tjansteuppdrag', 'bygg-avskrivning-kommentar', 'bygg-antal-aktier', 'bygg-ort',
    'bygg-moderforetag']);

  /**
   * Fälten ett nytt räkenskapsår börjar med, ur det förra årets.
   *
   * @param {Object} falt - förra årets fält
   * @returns {Object} fältets id -> innehåll
   */
  function tillNastaAr(falt) {
    const ut = {};
    for (const [id, varde] of Object.entries(falt || {})) {
      if ((BESTAR.has(id) || /^bygg-avskr-/.test(id)) && varde) ut[id] = varde;
    }
    if (falt['bygg-anstallda']) ut['bygg-anstallda-fg'] = falt['bygg-anstallda'];
    for (const del of ['from', 'tom', 'netto', 'resultat', 'soliditet']) {
      if (falt[`bygg-ar2-${del}`]) ut[`bygg-ar3-${del}`] = falt[`bygg-ar2-${del}`];
    }
    return ut;
  }

  /** Filnamnet handlingen får: arsredovisning-5569999997-2025-12-31. */
  function filnamn(m) {
    return ['arsredovisning', String(m.orgnr).replace(/\D/g, ''), m.rakenskapsar.tom].filter(Boolean).join('-');
  }

  return { rakna, oppnadeRader, rattadeRader, rattadeNoter, modell, aldreAr, skiftAr, periodEtikett, tillNastaAr, filnamn, TJANSTEUPPDRAG };
})();

/* Så att samma kod kan köras i Node för test. */
if (typeof module === 'object' && module.exports) module.exports = KVOT_ARSRED_MODELL;
