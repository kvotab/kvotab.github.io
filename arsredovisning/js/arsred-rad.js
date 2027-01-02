/* ==========================================================================
   arsred-rad.js — vad som fattas i årsredovisningen, och vad som är värt att
   se över

   Två listor, och skillnaden mellan dem är viktig. En brist är något som
   handlingen inte kan vara utan, och så länge en finns går den inte att hämta.
   Ett råd är något som brukar vara fel, eller som lagen kräver i vissa fall
   som sidan inte kan avgöra: det syns, men hindrar ingen.

   Allt räknas ur modellen, samma som skrivs ut, och ingenting här rör sidan.
   Varje rad kan bära id:t på fältet den gäller, så att listan också kan visa
   var det är.
   ========================================================================== */

const KVOT_ARSRED_RAD = (() => {
  'use strict';

  const B = KVOT_ARSRED_BYGG;
  const N = KVOT_ARSRED_NOTER;

  // ── Datum ─────────────────────────────────────────────────────────────────

  const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
  const arDatum = (iso) => ISO.test(iso || '') && !Number.isNaN(Date.parse(iso + 'T00:00:00Z'));

  /**
   * Ett datum ett antal månader senare. Finns inte dagen i den månaden blir det
   * månadens sista.
   *
   * @param {string} iso - ÅÅÅÅ-MM-DD
   * @param {number} manader
   * @param {boolean} [slut] - räkna från månadens sista dag till månadens sista
   * @returns {string}
   */
  function flytta(iso, manader, slut) {
    const [, ar, manad, dag] = ISO.exec(iso).map(Number);
    const forsta = new Date(Date.UTC(ar, manad - 1 + manader, 1));
    const sista = new Date(Date.UTC(forsta.getUTCFullYear(), forsta.getUTCMonth() + 1, 0)).getUTCDate();
    forsta.setUTCDate(slut ? sista : Math.min(dag, sista));
    return forsta.toISOString().slice(0, 10);
  }

  const skiftDag = (iso, steg) => new Date(Date.parse(iso + 'T00:00:00Z') + steg * 86400000).toISOString().slice(0, 10);
  const dagEfter = (iso) => skiftDag(iso, 1);

  /** Den sista dag ett räkenskapsår kan ha: det får vara högst 18 månader. */
  function langst(from) {
    const dag = flytta(from, 18);
    /* Fanns dagen inte i månaden är dess sista redan inom tiden. */
    return dag.slice(8) < from.slice(8) ? dag : skiftDag(dag, -1);
  }

  /**
   * Dagarna som följer av räkenskapsårets slut och av stämman.
   *
   * Årsstämman hålls inom sex månader (7 kap. 10 § aktiebolagslagen),
   * handlingen ska ha kommit in inom en månad från att den fastställts, och
   * förseningsavgift tas ut när det gått mer än sju månader (8 kap. 3 och 6 §§
   * årsredovisningslagen).
   *
   * @param {Object} m
   * @returns {{stamma: string, inlamning: string, avgift: string}|null}
   */
  function datum(m) {
    const tom = m.rakenskapsar && m.rakenskapsar.tom;
    if (!arDatum(tom)) return null;
    const manadsslut = dagEfter(tom).slice(8) === '01';
    const intyg = m.faststallelseintyg;
    return {
      stamma: flytta(tom, 6, manadsslut),
      inlamning: intyg && arDatum(intyg.datumArsstamma) ? flytta(intyg.datumArsstamma, 1) : '',
      avgift: flytta(tom, 7, manadsslut),
    };
  }

  // ── Kontrollsiffran ───────────────────────────────────────────────────────

  /** Går organisationsnumrets kontrollsiffra ut? */
  function luhn(orgnr) {
    const siffror = String(orgnr || '').replace(/\D/g, '').slice(-10);
    if (siffror.length !== 10) return false;
    let summa = 0;
    [...siffror].forEach((siffra, index) => {
      const tal = Number(siffra) * (index % 2 ? 1 : 2);
      summa += tal > 9 ? tal - 9 : tal;
    });
    return summa % 10 === 0;
  }

  // ── Bristerna ─────────────────────────────────────────────────────────────

  /**
   * Vad som måste finnas innan handlingen går att skriva ut.
   *
   * @param {Object} m - modellen, eller null när ingen bokföring är inläst
   * @returns {Array<{text: string, id: string}>}
   */
  function brister(m) {
    if (!m || !m.bs) return [{ text: 'Ingen bokföring är inläst.', id: 'bygg-drop' }];
    const ut = [];
    const kravs = (varde, id, text) => { if (!varde) ut.push({ text, id }); };
    const d = m.resultatdisposition || {};
    const n = m.noter || {};

    if (m.avvikelser && m.avvikelser.length) {
      ut.push({ text: 'Räkningarna går inte ihop. Något konto saknar post, eller har fel post.',
                id: 'bygg-uppstallning' });
    }
    /* Året före skrivs ut det också, och granskas på samma sätt. */
    if (m.foregaende && m.avvikelserFg && m.avvikelserFg.length) {
      ut.push({ text: 'Räkningarna för året före går inte ihop. Något konto saknar post, eller så fattas saldon för det året '
        + 'i filen. Exportera då bokföringen igen med båda åren.', id: 'bygg-uppstallning' });
    }
    kravs(m.foretagsnamn, 'bygg-foretagsnamn', 'Företagets namn saknas.');
    kravs(/^\d{6}-\d{4}$/.test(B.orgnummer(m.orgnr)), 'bygg-orgnr',
          m.orgnr ? 'Organisationsnumret ska ha tio siffror.' : 'Organisationsnummer saknas.');
    kravs(m.sate, 'bygg-sate', 'Säte saknas. Det ska stå i förvaltningsberättelsen.');
    const ar = m.rakenskapsar;
    kravs(ar.from, 'bygg-ar-from', 'Räkenskapsårets första dag saknas.');
    kravs(ar.tom, 'bygg-ar-tom', 'Räkenskapsårets sista dag saknas.');
    if (ar.from && ar.tom && ar.from >= ar.tom) {
      ut.push({ text: 'Räkenskapsåret slutar innan det börjar.', id: 'bygg-ar-tom' });
    }
    if (m.foregaende && m.foregaende.from >= m.foregaende.tom) {
      ut.push({ text: 'Det föregående året slutar innan det börjar.', id: 'bygg-fg-tom' });
    }
    for (const year of m.tidigareAr || []) {
      if (year.from >= year.tom) ut.push({ text: `Året i flerårsöversikten som slutar ${year.tom} slutar innan det börjar.`, id: `${year.falt}-tom` });
    }
    for (const id of m.aldreUtanDagar || []) {
      ut.push({ text: `Ett år i flerårsöversikten har siffror, men dess ${/from$/.test(id) ? 'första' : 'sista'} dag saknas.`, id });
    }
    if (!m.foregaende && [...m.bsFg.values(), ...m.isFg.values()].some(Boolean)) {
      ut.push({ text: 'Bokföringen har ett föregående år, men dess första och sista dag saknas.',
                id: 'bygg-fg-from' });
    }
    kravs(m.verksamhet, 'bygg-verksamhet',
          'Allmänt om verksamheten saknas. Det ska stå i förvaltningsberättelsen.');

    if (d.utdelning < 0) {
      ut.push({ text: 'Den föreslagna utdelningen är negativ.', id: 'bygg-disp-utdelning' });
    } else if (d.utdelning > Math.max(0, d.summa)) {
      ut.push({ text: `Den föreslagna utdelningen är större än det som står till förfogande, `
        + `${B.fmt(Math.max(0, d.summa))} kr.`, id: 'bygg-disp-utdelning' });
    }
    /* En krona hit eller dit är avrundningen, och hindrar ingen. */
    const skiljer = (m.egetKapital ? m.egetKapital.skillnader : []).filter(rad => Math.abs(rad.belopp) > 1);
    if (skiljer.length) {
      ut.push({ text: 'Raderna i förändringen av eget kapital går inte ihop: '
        + skiljer.map(rad => `${B.EK.get(rad.kolumn).rubrik} skiljer ${B.fmt(rad.belopp)} kr`)
          .join(', ') + '.', id: 'bygg-eget-kapital' });
    }

    kravs(m.redovisningsprinciper, 'bygg-principer', 'Redovisningsprinciperna saknas.');
    if (!Number.isFinite(m.medelantalAnstallda) && !(m.olasliga || []).some(({ id }) => id === 'bygg-anstallda')) {
      ut.push({ text: 'Medelantalet anställda saknas. Det ska stå i en not, också när det är 0.',
                id: 'bygg-anstallda' });
    }
    const tider = new Map((n.avskrivning || []).map(tid => [tid.post, tid]));
    for (const not of N.skrivsAv(n.anlaggningar || [])) {
      const tid = tider.get(not.post);
      if (tid && (tid.ar || tid.procent)) continue;
      ut.push({ text: `Avskrivningstid saknas för ${not.rubrik.toLowerCase()}.`, id: `bygg-avskr-ar-${not.post}` });
    }
    for (const not of n.anlaggningar || []) {
      if (!not.skillnad) continue;
      ut.push({ text: `Noten om ${not.rubrik.toLowerCase()} slutar på ${B.fmt(not.summa)} kr, men `
        + `balansräkningen har ${B.fmt(not.summa - not.skillnad)} kr.`, id: `bygg-not-${not.post}` });
    }

    kravs(m.ort, 'bygg-ort', 'Ort för underskriften saknas.');
    kravs(m.datum, 'bygg-datum', 'Datum för underskriften saknas.');
    if ((m.utanEfternamn || []).length) {
      ut.push({ text: `Efternamn saknas på ${m.utanEfternamn.filter(Boolean).join(' och ') || 'den'} som skriver under.`, id: 'bygg-underskrifter' });
    } else if (!(m.underskrifter || []).some(person => person.efternamn)) {
      ut.push({ text: 'Minst en underskrift behövs.', id: 'bygg-underskrifter' });
    }
    const intyg = m.faststallelseintyg;
    if (intyg) {
      kravs(intyg.tilltalsnamn, 'bygg-intyg-tilltalsnamn', 'Tilltalsnamnet på den som skriver under fastställelseintyget saknas.');
      kravs(intyg.efternamn, 'bygg-intyg-efternamn', 'Efternamnet på den som skriver under fastställelseintyget saknas.');
      kravs(intyg.roll, 'bygg-intyg-roll', 'Rollen för den som skriver under fastställelseintyget saknas.');
      if (intyg.godkant === false) {
        kravs(intyg.beslut, 'bygg-intyg-beslut', 'Vad stämman beslutade i stället för styrelsens förslag saknas.');
      }
    }
    for (const { id, text } of m.olasliga || []) ut.push({ text, id });
    return ut;
  }

  // ── Råden ─────────────────────────────────────────────────────────────────

  /* Konton för lån till ägare och närstående. */
  const LAN = /^(136\d|168[45]|1687)/;

  /* Poster som får vara negativa utan att något är fel. */
  const FAR_VARA_NEGATIV = new Set(['BalanseratResultat', 'AretsResultatEgetKapital', 'Overkursfond',
    'FrittEgetKapital', 'EgetKapital', 'BundetEgetKapital']);

  /**
   * Det som är värt att se över.
   *
   * @param {Object} m - modellen
   * @param {Object} k - { rows } från bokföringen
   * @param {string} idag - ÅÅÅÅ-MM-DD
   * @returns {Array<{text: string, id: string}>}
   */
  function rad(m, k, idag) {
    if (!m || !m.bs) return [];
    const ut = [];
    const sag = (text, id = '') => ut.push({ text, id });
    const bs = (name) => m.bs.get(name) || 0;
    const is = (name) => m.is.get(name) || 0;
    const n = m.noter || {};
    const ar = m.rakenskapsar;
    const rows = k.rows || [];

    const utan = rows.filter(row => !row.element && !B.arResultatrad(row.konto)
      && (row.ub || row.ubFg || row.res || row.resFg));
    if (utan.length) {
      sag(`${utan.map(row => `${row.konto} ${row.namn}`.trim()).join(', ')} har saldo men ingen post, `
        + 'och är inte med i räkningarna.', 'bygg-koppling');
    }

    if (m.orgnr && /^\d{6}-\d{4}$/.test(B.orgnummer(m.orgnr)) && !luhn(m.orgnr)) {
      sag('Organisationsnumrets sista siffra stämmer inte. Kontrollera numret.', 'bygg-orgnr');
    }

    // ── Åren ──
    if (arDatum(ar.from) && arDatum(ar.tom)) {
      if (ar.tom > langst(ar.from)) sag('Räkenskapsåret är längre än 18 månader.', 'bygg-ar-from');
      if (ar.tom >= idag) sag(`Räkenskapsåret är inte slut än. Det slutar ${ar.tom}.`, 'bygg-ar-tom');
      const fg = m.foregaende;
      if (fg && arDatum(fg.tom) && dagEfter(fg.tom) !== ar.from) {
        sag(`Föregående år slutar ${fg.tom}, men räkenskapsåret börjar ${ar.from}.`, 'bygg-fg-tom');
      }
      (m.tidigareAr || []).forEach((year, i) => {
        const nasta = i ? m.tidigareAr[i - 1] : fg;
        if (!arDatum(year.tom) || !arDatum(nasta.from) || dagEfter(year.tom) === nasta.from) return;
        sag(`Åren i flerårsöversikten ${year.tom >= nasta.from ? 'går in i varandra' : 'följer inte på varandra'}: ett slutar `
          + `${year.tom}, och nästa börjar ${nasta.from}.`, `${year.falt}-tom`);
      });
    }

    // ── Bokföringen ──
    const olika = rows.filter(row => row.typ === 'balans' && !/^20/.test(row.konto)
      && Math.abs(row.ib - row.ubFg) >= 1);
    if (olika.length) {
      sag(`Ingående balans är inte densamma som förra årets utgående på konto `
        + `${olika.slice(0, 5).map(row => row.konto).join(', ')}${olika.length > 5 ? ' med flera' : ''}.`,
          'bygg-koppling');
    }
    const negativa = [];
    for (const [name, varde] of m.bs) {
      if (varde < 0 && B.POSTER.has(name) && !FAR_VARA_NEGATIV.has(name)) negativa.push(name);
    }
    if (negativa.length) {
      sag(`${negativa.map(name => `${B.labelOf(name)} (${B.fmt(bs(name))} kr)`).join(' och ')} är `
        + `negativ${negativa.length > 1 ? 'a' : ''} i balansräkningen. En skuld ska inte stå bland `
        + 'tillgångarna, och inte tvärtom.', 'bygg-uppstallning');
    }
    const foreSkatt = is('ResultatForeSkatt');
    if (foreSkatt > 0 && !is('SkattAretsResultat')) {
      sag(`Resultatet före skatt är ${B.fmt(foreSkatt)} kr, men ingen skatt är bokförd. Det stämmer bara `
        + 'om det finns underskott från tidigare år.', 'bygg-uppstallning');
    }

    // ── Förvaltningsberättelsen ──
    /* Hade bolaget balanserat resultat redan förra året fanns det också året
       före. Då är två år för få. */
    if (m.foregaende && !(m.tidigareAr || []).length && m.bsFg.get('BalanseratResultat')) {
      sag('Flerårsöversikten har två år. Den ska ha fyra, eller så många som bolaget har funnits (K2, punkt 5.5).',
        'bygg-ar2-netto');
    }
    if (!m.kommentarFlerarsoversikt) {
      const oms = (m.flerarsoversikt || []).map(y => ({ rubrik: y.rubrik, varde: y.varden.Nettoomsattning }));
      const hopp = oms.slice(0, -1).filter((y, i) => {
        const forra = oms[i + 1].varde;
        return y.varde !== undefined && forra && Math.abs(y.varde - forra) > 0.3 * Math.abs(forra);
      });
      if (hopp.length) {
        sag(`Nettoomsättningen ändrades med mer än 30 procent ${hopp.map(y => y.rubrik).join(' och ')}. `
          + 'Då ska flerårsöversikten kommenteras (K2, punkt 5.5).', 'bygg-kommentar-flerar');
      }
    }
    const kronan = (m.egetKapital ? m.egetKapital.skillnader : []).filter(rad => Math.abs(rad.belopp) === 1);
    if (kronan.length) {
      sag(`Raderna i förändringen av eget kapital skiljer en krona i kolumnen ${
        kronan.map(rad => B.EK.get(rad.kolumn).rubrik).join(' och i ')}. Det är avrundningen till hela kronor.`, 'bygg-eget-kapital');
    }
    const egna = m.egetKapital ? m.egetKapital.rader : [];
    const antagen = egna.find(r => ['utdelning', 'tillskott'].includes(r.nyckel) && !r.egen);
    if (antagen) {
      const belopp = Math.abs(antagen.celler[B.TOTALT]);
      sag(antagen.nyckel === 'utdelning'
        ? `Det balanserade resultatet har minskat med ${B.fmt(belopp)} kr under året. Det redovisas som utdelning. `
          + 'Var det något annat behöver raden rättas.'
        : `Det balanserade resultatet har ökat med ${B.fmt(belopp)} kr under året. Det redovisas som `
          + 'aktieägartillskott. Var det något annat behöver raden rättas.', 'bygg-eget-kapital');
    }
    const d = m.resultatdisposition || {};
    if (d.utdelning > 0 && !m.yttrandeVinstutdelning) {
      sag('Föreslås en utdelning ska styrelsen yttra sig om att den är försvarlig '
        + '(18 kap. 4 § aktiebolagslagen).', 'bygg-yttrande');
    }
    const eget = B.justeratEgetKapital(m.bs);
    if (bs('Aktiekapital') > 0 && eget < bs('Aktiekapital') / 2) {
      sag(`Eget kapital är ${B.fmt(eget)} kr${bs('ObeskattadeReserver') ? ' med de obeskattade reservernas del' : ''}, mindre än hälften `
        + 'av aktiekapitalet. Då ska styrelsen genast upprätta en kontrollbalansräkning (25 kap. 13 § aktiebolagslagen).', 'bygg-uppstallning');
    }

    // ── Noterna ──
    const noter = n.anlaggningar || [];
    const ungefar = noter.filter(not => not.ungefar);
    if (ungefar.length) {
      sag(`Noten om ${ungefar.map(not => not.rubrik.toLowerCase()).join(' och om ')} visar bara hur mycket kontona `
        + 'ändrats: verifikationerna saknas i filen. Har något sålts under året behöver raderna delas upp.',
          `bygg-not-${ungefar[0].post}`);
    }
    const avskrivet = is('AvskrivningarNedskrivningarMateriellaImmateriellaAnlaggningstillgangar');
    const iNoterna = N.aretsAvskrivningar(noter);
    if (noter.length && Math.abs(avskrivet - iNoterna) > noter.length + 1) {
      sag(`Årets av- och nedskrivningar är ${B.fmt(avskrivet)} kr i resultaträkningen och `
        + `${B.fmt(iNoterna)} kr i noterna.`, `bygg-not-${noter[0].post}`);
    }
    const lan = rows.filter(row => LAN.test(row.konto) && row.ub > 0);
    if ((lan.length || bs('LanDelagareNarstaende')) && !n.narstaende) {
      sag(`${lan.length ? `Konto ${lan.map(row => `${row.konto} ${row.namn}`.trim()).join(', ')}` : 'Balansräkningen'} `
        + 'ser ut att innehålla lån till ägare eller närstående. Lån till styrelseledamöter och VD ska stå i en '
        + 'not (5 kap. 18 § årsredovisningslagen), och många sådana lån är förbjudna (21 kap. aktiebolagslagen).',
          'bygg-narstaende');
    }
    if (bs('Uppskrivningsfond') && !n.ovrigt) {
      sag('Uppskrivningsfonden ska beskrivas i en not: fondens storlek vid årets början och slut, och vad '
        + 'tillgångarna varit värda utan uppskrivning (5 kap. 11 § årsredovisningslagen).', 'bygg-ovrigt');
    }
    if (is('Personalkostnader') > 0 && m.medelantalAnstallda === 0) {
      sag('Det finns personalkostnader, men medelantalet anställda är 0.', 'bygg-anstallda');
    }
    if (bs('LangfristigaSkulder') && !n.langfristiga5 && !n.langfristiga5Text) {
      sag('Finns skulder som ska betalas senare än fem år efter balansdagen ska beloppet stå i en not '
        + '(5 kap. 13 § årsredovisningslagen).', 'bygg-langfristiga5');
    }
    const kredit = ['OvrigaLangfristigaSkulderKreditinstitut', 'OvrigaKortfristigaSkulderKreditinstitut',
                    'CheckrakningskreditLangfristig', 'CheckrakningskreditKortfristig'].some(bs);
    if (kredit && !Object.values(n.sakerheter || {}).some(Boolean)) {
      sag('Bolaget har lån i bank. Har säkerheter ställts för dem ska de stå i en not '
        + '(5 kap. 14 § årsredovisningslagen).', 'bygg-sak-foretagsinteckningar');
    }

    // ── Underskrifterna och stämman ──
    const dagar = datum(m);
    const intyg = m.faststallelseintyg;
    if (arDatum(m.datum) && arDatum(ar.tom) && m.datum <= ar.tom) {
      sag('Årsredovisningen är undertecknad innan räkenskapsåret var slut.', 'bygg-datum');
    }
    if (arDatum(m.klartDatum) && arDatum(m.datum) && m.klartDatum > m.datum) {
      sag('Innehållet bestämdes enligt fälten efter att årsredovisningen skrevs under.', 'bygg-klart-datum');
    }
    if (intyg && dagar) {
      if (intyg.datumArsstamma > dagar.stamma) {
        sag(`Årsstämman hölls mer än sex månader efter räkenskapsårets slut. Den skulle ha hållits senast `
          + `${dagar.stamma} (7 kap. 10 § aktiebolagslagen).`, 'bygg-intyg-arsstamma');
      }
      if (arDatum(m.datum) && intyg.datumArsstamma < m.datum) {
        sag('Årsstämman hölls enligt fälten innan årsredovisningen skrevs under.', 'bygg-intyg-arsstamma');
      }
      if (intyg.datum && intyg.datum < intyg.datumArsstamma) {
        sag('Fastställelseintyget är daterat före årsstämman.', 'bygg-intyg-datum');
      }
    }
    const folk = m.underskrifter || [];
    for (const person of folk) {
      if (!arDatum(person.datum)) continue;
      const vem = `${person.tilltalsnamn} ${person.efternamn}`.trim();
      if (arDatum(m.klartDatum) && person.datum < m.klartDatum) {
        sag(`${vem} skrev enligt fälten under ${person.datum}, innan innehållet var bestämt ${m.klartDatum}.`, 'bygg-underskrifter');
      } else if (intyg && arDatum(intyg.datumArsstamma) && person.datum > intyg.datumArsstamma) {
        sag(`${vem} skrev enligt fälten under ${person.datum}, efter årsstämman ${intyg.datumArsstamma}.`, 'bygg-underskrifter');
      }
    }
    /* Det som inte har hänt än går inte att intyga. Är inte året slut än är
       det sagt ovan. */
    const framtid = ar.tom >= idag ? [] : [
      [m.klartDatum !== m.datum && m.klartDatum, 'Dagen då innehållet bestämdes', 'bygg-klart-datum'],
      [m.datum, 'Dagen för underskriften', 'bygg-datum'],
      ...folk.map(person => [person.datum, `Dagen då ${`${person.tilltalsnamn} ${person.efternamn}`.trim()} skrev under`, 'bygg-underskrifter']),
      ...(intyg ? [[intyg.datumArsstamma, 'Dagen för årsstämman', 'bygg-intyg-arsstamma'],
        [intyg.datum !== intyg.datumArsstamma && intyg.datum, 'Dagen för fastställelseintyget', 'bygg-intyg-datum']] : []),
    ].filter(([dag]) => arDatum(dag) && dag > idag);
    for (const [dag, vad, id] of framtid) sag(`${vad}, ${dag}, har inte varit än.`, id);
    for (const [del, vad] of [['tilltalsnamn', 'Tilltalsnamn'], ['roll', 'Roll']]) {
      const utanDet = folk.filter(person => !person[del]);
      if (utanDet.length) sag(`${vad} saknas för ${utanDet.map(person => person.efternamn).join(' och ')}, som skriver under.`, 'bygg-underskrifter');
    }
    const roller = folk.map(person => person.roll || '').join('|');
    if (m.avgivande === 'vd' && roller && !/verkställande|\bvd\b/i.test(roller)) {
      sag('Årsredovisningen avges av styrelsen och verkställande direktören, men ingen av dem som skriver '
        + 'under är VD.', 'bygg-underskrifter');
    } else if (m.avgivande === 'styrelsen' && /verkställande|\bvd\b/i.test(roller)) {
      sag('En VD skriver under, men årsredovisningen avges bara av styrelsen.', 'bygg-avgivande');
    }
    return ut;
  }

  return { brister, rad, datum, flytta, langst, luhn };
})();

/* Så att samma kod kan köras i Node för test. */
if (typeof module === 'object' && module.exports) module.exports = KVOT_ARSRED_RAD;
