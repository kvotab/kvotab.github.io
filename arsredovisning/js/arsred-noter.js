/* ==========================================================================
   arsred-noter.js — noterna till årsredovisningen

   Två sorters noter. De om anläggningstillgångarna räknas fram ur bokföringen:
   ingående och utgående anskaffningsvärde och avskrivningar står i saldona,
   och vad som är inköp, försäljning, omklassificering och årets avskrivning
   framgår av verifikationerna, när bokföringsfilen har några. De övriga är
   uppgifter som ingen bokföring har, och de skrivs i formuläret.

   Beloppen i en anläggningsnot hålls här som de står i noten: ett tal med plus
   ökar det redovisade värdet, ett med minus minskar det. Taxonomin räknar
   annorlunda — ackumulerade avskrivningar är ett positivt tal, och en
   försäljning också — så varje rad bär sitt tecken, och omräkningen sker på ett
   enda ställe, när raden skrivs ut.

   Noterna numreras i den ordning K2 vill ha dem: principerna först, sedan de
   som hör till poster i räkningarna, i räkningarnas ordning, och sist de
   övriga (BFNAR 2016:10, punkt 18.2).
   ========================================================================== */

const KVOT_ARSRED_NOTER = (() => {
  'use strict';

  const T = KVOT_ARSRED_TAXONOMI;
  const B = KVOT_ARSRED_BYGG;

  /* Avskrivningar och nedskrivningar är positiva tal i taxonomin och dras från
     det redovisade värdet. */
  const TECKEN = { anskaffning: 1, avskrivning: -1, uppskrivning: 1, nedskrivning: -1 };

  const NAMN = {
    anskaffning: 'anskaffningsvärden', avskrivning: 'avskrivningar',
    uppskrivning: 'uppskrivningar', nedskrivning: 'nedskrivningar',
  };

  /** Anläggningsposterna: post -> { rubrik, kommentar, delar }, ur taxonomin. */
  const POST = new Map(T.ANLAGGNING.map(not => [not.post, {
    rubrik: not.rubrik,
    kommentar: not.kommentar,
    delar: not.delar.map(([slag, element, rorelser]) => ({
      slag,
      element,
      rorelser: rorelser.map(([namn, etikett, riktning]) => ({
        element: namn, etikett, tecken: riktning * TECKEN[slag],
      })),
    })),
  }]));

  /*
    Vad en förändring är, och vad den heter i noten. Etiketterna skiljer sig
    mellan posterna: en maskin köps in och utrangeras, en fordran tillkommer och
    regleras. Den första etiketten som finns i noten gäller.
  */
  const RORELSE = {
    anskaffning: {
      upp: ['Inköp', 'Nedlagda utgifter', 'Utbetalda förskott', 'Tillkommande fordringar',
            'Årets lämnade lån', 'Rörelseförvärv'],
      bort: ['Försäljningar/utrangeringar', 'Försäljningar', 'Återbetalda förskott',
             'Reglerade fordringar', 'Årets amorteringar'],
    },
    avskrivning: { ner: ['Årets avskrivningar'], bort: ['Försäljningar/utrangeringar'] },
    uppskrivning: {
      upp: ['Årets uppskrivningar'], ner: ['Årets avskrivningar på uppskrivet belopp'],
      bort: ['Försäljningar/utrangeringar'],
    },
    nedskrivning: {
      ner: ['Årets nedskrivningar'], ater: ['Återförda nedskrivningar'],
      bort: ['Försäljningar/utrangeringar', 'Försäljningar', 'Reglerade fordringar',
             'Årets amorteringar', 'Bortskrivna förskott'],
    },
  };

  function rorelseFor(del, sort) {
    if (sort === 'om') return del.rorelser.find(r => r.etikett === 'Omklassificeringar');
    for (const etikett of RORELSE[del.slag][sort] || []) {
      const rorelse = del.rorelser.find(r => r.etikett === etikett);
      if (rorelse) return rorelse;
    }
    return undefined;
  }

  // ── Anläggningsnoterna ur bokföringen ─────────────────────────────────────

  /**
   * Vad ett konto bär: anskaffningsvärden, avskrivningar, upp- eller
   * nedskrivningar.
   *
   * Namnet avgör. Säger det ingenting gäller BAS: ett tillgångskonto med
   * kreditsaldo som slutar på 9 är ackumulerade avskrivningar, på 8
   * ackumulerade nedskrivningar.
   *
   * @param {Object} row - från accounts()
   * @param {Object} mall - postens rad i POST
   * @returns {string}
   */
  function slagFor(row, mall) {
    const har = (slag) => mall.delar.some(del => del.slag === slag);
    const saldo = row.ub || row.ib || row.ubFg;
    let slag = 'anskaffning';
    if (/uppskriv/i.test(row.namn)) slag = 'uppskrivning';
    else if (/nedskr/i.test(row.namn) && !/\bav-?\s*(och|&|\/)\s*nedskr/i.test(row.namn)) slag = 'nedskrivning';
    else if (/(avskr(?!ivningsbar)|av-?\s*(och|&|\/)\s*nedskr|värdeminsk)/i.test(row.namn)) slag = 'avskrivning';
    else if (saldo < 0 && /^\d{3}9/.test(row.konto)) slag = 'avskrivning';
    else if (saldo < 0 && /^\d{3}8/.test(row.konto)) slag = 'nedskrivning';
    if (slag === 'avskrivning' && !har(slag)) slag = 'nedskrivning';
    return har(slag) ? slag : 'anskaffning';
  }

  /**
   * Bokför en verifikation som rörelser i noterna.
   *
   * Tar tillgången och dess avskrivningar bort i samma verifikation är det en
   * försäljning eller utrangering. Flyttas värdet till en annan post är det en
   * omklassificering. Det övriga är inköp och årets avskrivning.
   *
   * @param {Object} ver - från parseSie()
   * @param {Map} plats - konto -> { post, slag }
   * @param {Function} lagg - (post, slag, sort, öre)
   */
  function tolkaVerifikation(ver, plats, lagg) {
    const poster = new Map();
    for (const [konto, kronor] of ver.rader) {
      const hem = plats.get(konto);
      if (!hem) continue;
      if (!poster.has(hem.post)) poster.set(hem.post, {});
      const delar = poster.get(hem.post);
      const del = delar[hem.slag] || (delar[hem.slag] = { upp: 0, ner: 0 });
      const oren = B.ore(kronor);
      if (oren > 0) del.upp += oren; else del.ner += oren;
    }
    const netto = (delar, slag) => (delar[slag] ? delar[slag].upp + delar[slag].ner : 0);

    /* Mellan två poster. Den som lämnar en post med sina avskrivningar utan att
       de dyker upp på den andra är såld, inte flyttad. */
    const flyttar = (slag, uteslut) => {
      const till = [...poster].filter(([, delar]) => netto(delar, slag) > 0);
      const fran = [...poster].filter(([, delar]) => netto(delar, slag) < 0 && !uteslut(delar));
      const summa = (lista) => lista.reduce((sum, [, delar]) => sum + Math.abs(netto(delar, slag)), 0);
      let belopp = Math.min(summa(till), summa(fran));
      const flyttat = belopp > 0;
      for (const [lista, tecken] of [[till, 1], [fran, -1]]) {
        let kvar = belopp;
        for (const [post, delar] of lista) {
          const tag = Math.min(kvar, Math.abs(netto(delar, slag)));
          if (!tag) continue;
          lagg(post, slag, 'om', tecken * tag);
          delar[slag][tecken > 0 ? 'upp' : 'ner'] -= tecken * tag;
          kvar -= tag;
        }
      }
      return flyttat;
    };
    const avskrivningarFlyttar = [...poster.values()].some(delar => netto(delar, 'avskrivning') < 0)
      && [...poster.values()].some(delar => netto(delar, 'avskrivning') > 0);
    if (poster.size > 1) {
      const flyttat = flyttar('anskaffning',
        delar => netto(delar, 'avskrivning') > 0 && !avskrivningarFlyttar);
      if (flyttat) for (const slag of ['avskrivning', 'uppskrivning', 'nedskrivning']) flyttar(slag, () => false);
    }

    for (const [post, delar] of poster) {
      const kostnad = delar.anskaffning || { upp: 0, ner: 0 };
      const avgar = kostnad.ner < 0;
      const ackumulerat = ['avskrivning', 'nedskrivning'].some(slag => delar[slag] && delar[slag].upp > 0);
      /* Den gamla ut och den nya in i samma verifikation är två rörelser.
         Annars är plus och minus på samma post en rättelse. */
      if (avgar && ackumulerat) {
        lagg(post, 'anskaffning', 'upp', kostnad.upp);
        lagg(post, 'anskaffning', 'bort', kostnad.ner);
      } else {
        const rest = kostnad.upp + kostnad.ner;
        lagg(post, 'anskaffning', rest > 0 ? 'upp' : 'bort', rest);
      }
      for (const slag of ['avskrivning', 'nedskrivning', 'uppskrivning']) {
        const del = delar[slag];
        if (!del) continue;
        const bort = slag === 'uppskrivning' ? 'ner' : 'upp';
        const till = slag === 'uppskrivning' ? 'upp' : 'ner';
        if (avgar && del[bort]) {
          lagg(post, slag, 'bort', del[bort]);
          lagg(post, slag, till, del[till]);
          continue;
        }
        const rest = del.upp + del.ner;
        if (slag === 'avskrivning') lagg(post, slag, rest < 0 ? 'ner' : 'vantar', rest);
        else if (slag === 'nedskrivning') lagg(post, slag, rest < 0 ? 'ner' : 'ater', rest);
        else lagg(post, slag, rest > 0 ? 'upp' : 'ner', rest);
      }
    }
  }

  /**
   * Anläggningsnoterna så som bokföringen ger dem.
   *
   * @param {Object[]} rows - från accounts()
   * @param {Object} book - bokföringsmodellen, för verifikationerna
   * @param {Object} s - från statements(), för beloppen noterna ska landa på
   * @returns {Map} post -> not
   */
  function franBokforingen(rows, book, s) {
    const poster = new Map();
    const plats = new Map();
    for (const row of rows) {
      const mall = row.typ === 'balans' && POST.get(row.element);
      if (!mall) continue;
      const slag = slagFor(row, mall);
      plats.set(row.konto, { post: row.element, slag });
      if (!poster.has(row.element)) {
        poster.set(row.element, { konton: [], ungefar: false, delar: new Map(mall.delar.map(del =>
          [del.slag, { mall: del, ib: 0, ub: 0, konton: [], rorelser: new Map(), vantar: 0 }])) });
      }
      const post = poster.get(row.element);
      const del = post.delar.get(slag);
      post.konton.push(row.konto);
      del.konton.push(row);
      del.ib += B.ore(row.ib);
      del.ub += B.ore(row.ub);
    }

    const lagg = (post, slag, sort, oren) => {
      if (!oren) return;
      const del = poster.get(post).delar.get(slag);
      if (sort === 'vantar') { del.vantar += oren; return; }
      const rorelse = rorelseFor(del.mall, sort);
      del.rorelser.set(rorelse.element, (del.rorelser.get(rorelse.element) || 0) + oren);
    };
    for (const ver of book.verifikationer || []) tolkaVerifikation(ver, plats, lagg);

    const noter = new Map();
    for (const [namn, post] of poster) {
      const anskaffning = post.delar.get('anskaffning');
      const bort = rorelseFor(anskaffning.mall, 'bort');
      for (const [slag, del] of post.delar) {
        /* Avskrivningar som återförts i en egen verifikation: hör till det som
           sålts, om något har sålts, och är annars en rättelse av årets. */
        if (del.vantar) {
          lagg(namn, slag, bort && anskaffning.rorelser.get(bort.element) ? 'bort' : 'ner', del.vantar);
        }
        for (const [element, oren] of del.rorelser) if (!oren) del.rorelser.delete(element);
        const summa = [...del.rorelser.values()].reduce((sum, oren) => sum + oren, 0);
        if (summa === del.ub - del.ib) continue;
        /* Verifikationerna saknas eller är inte alla. Då syns bara vad varje
           konto har förändrats med. */
        del.rorelser.clear();
        post.ungefar = true;
        for (const row of del.konton) {
          const oren = B.ore(row.ub) - B.ore(row.ib);
          const sorter = { anskaffning: ['upp', 'bort'], avskrivning: ['bort', 'ner'],
                           uppskrivning: ['upp', 'ner'], nedskrivning: ['ater', 'ner'] }[slag];
          lagg(namn, slag, sorter[oren > 0 ? 0 : 1], oren);
        }
      }
      const not = helaNoten(namn, post, s);
      if (not.delar.length) noter.set(namn, not);
    }
    return noter;
  }

  /* De hela kronor ett belopp i öre kan visas som, och vad det kostar: lite för
     varje öre från värdet, minst för ett stort belopp, så att det är det som
     ger efter av två lika, och mycket för det som är jämna kronor i böckerna.
     Ett köp för 25 000 kr är inte 24 999 kr, och det som inte fanns i fjol har
     inget ingående värde på en krona. */
  const avrundningar = (oren) => [0, 1, -1].map(steg => {
    const varde = B.helKrona(oren) + steg;
    const avstand = Math.abs(varde * 100 - oren);
    const litet = 100 / (100 + Math.abs(oren));
    return { varde, pris: avstand * (1 + litet) + (steg ? litet : 0) + (avstand && oren % 100 === 0 ? 1e4 : 0) };
  });

  /**
   * Det billigaste sättet att nå varje summa med ett val ur var lista.
   *
   * @param {Object[][]} listor - val: { summor: number[], pris }
   * @returns {Map} summorna som text -> { summor, pris, val }
   */
  function kombinera(listor) {
    let satt = new Map([['', { summor: [], pris: 0, val: [] }]]);
    for (const lista of listor) {
      const nya = new Map();
      for (const fore of satt.values()) {
        for (const val of lista) {
          const summor = val.summor.map((tal, i) => tal + (fore.summor[i] || 0));
          const pris = fore.pris + val.pris;
          const nyckel = summor.join(' ');
          if (nya.has(nyckel) && nya.get(nyckel).pris <= pris) continue;
          nya.set(nyckel, { summor, pris, val: [...fore.val, val] });
        }
      }
      satt = nya;
    }
    return satt;
  }

  /**
   * Noten i hela kronor, så att den går jämnt ut.
   *
   * De utgående värdena ska summera till balansräkningens belopp, de ingående
   * till förra årets, och varje grupp ska gå från det ena till det andra. Av
   * alla sätt att avrunda raderna väljs det som rubbar dem minst. Går det inte
   * att komma dit väljs raderna för sig, och summera() säger hur mycket som
   * skiljer.
   */
  function helaNoten(namn, post, s) {
    const delar = [...post.delar.values()].filter(del => del.ib || del.ub || del.rorelser.size);
    const val = delar.map(del => {
      const mallar = del.mall.rorelser.filter(r => del.rorelser.has(r.element));
      const ut = avrundningar(del.ub);
      /* En grupp utan rörelser har samma värde in som ut. */
      if (!mallar.length) return ut.map(({ varde, pris }) => ({ summor: [varde, varde], pris, rorelser: [] }));
      const vagar = kombinera(mallar.map(({ element, etikett, tecken }) =>
        avrundningar(del.rorelser.get(element)).map(({ varde, pris }) =>
          ({ summor: [varde], pris, rad: { element, etikett, tecken, belopp: varde } }))));
      return ut.flatMap(ub => avrundningar(del.ib).map(ib => ({ ub, ib, vag: vagar.get(String(ub.varde - ib.varde)) })))
        .filter(({ vag }) => vag)
        .map(({ ub, ib, vag }) => ({ summor: [ub.varde, ib.varde], pris: ub.pris + ib.pris + vag.pris,
                                     rorelser: vag.val.map(({ rad }) => rad) }));
    });
    const mal = [s.bs, s.bsFg].map(karta => karta.get(namn) || 0);
    const pris = (satt) => satt.pris + satt.summor.filter((summa, i) => summa !== mal[i]).length * 1e8;
    const bast = [...kombinera(val).values()].reduce((a, b) => (pris(b) < pris(a) ? b : a));

    return summera({
      post: namn, rubrik: POST.get(namn).rubrik, konton: post.konton, ungefar: post.ungefar, egen: false,
      delar: bast.val.map(({ summor: [, ib], rorelser }, i) =>
        ({ slag: delar[i].mall.slag, element: delar[i].mall.element, ib, rorelser })),
    }, s);
  }

  /** Räkna ut de utgående värdena, och jämför noten med balansräkningen. */
  function summera(not, s) {
    for (const del of not.delar) {
      del.ub = del.rorelser.reduce((sum, rorelse) => sum + rorelse.belopp, del.ib);
    }
    not.summa = not.delar.reduce((sum, del) => sum + del.ub, 0);
    not.ingaende = not.delar.reduce((sum, del) => sum + del.ib, 0);
    not.skillnad = not.summa - (s.bs.get(not.post) || 0);
    not.skillnadFg = not.ingaende - (s.bsFg.get(not.post) || 0);
    return not;
  }

  /**
   * En not som skrivits om för hand.
   *
   * @param {string} post
   * @param {Object} egen - slag -> { ib, rorelser: { element: belopp } }
   * @param {Object} s
   * @returns {Object}
   */
  function egenNot(post, egen, s) {
    const mall = POST.get(post);
    const delar = mall.delar.filter(del => egen[del.slag]).map(del => ({
      slag: del.slag, element: del.element, ib: egen[del.slag].ib || 0,
      rorelser: del.rorelser.filter(r => egen[del.slag].rorelser[r.element])
        .map(r => ({ ...r, belopp: egen[del.slag].rorelser[r.element] })),
    })).filter(del => del.ib || del.rorelser.length);
    return summera({ post, rubrik: mall.rubrik, konton: [], ungefar: false, egen: true, delar }, s);
  }

  /** Noten som egna tal, till formuläret och utkastet. */
  function tillEgen(not) {
    return Object.fromEntries(not.delar.map(del => [del.slag, {
      ib: del.ib, rorelser: Object.fromEntries(del.rorelser.map(r => [r.element, r.belopp])),
    }]));
  }

  /**
   * Alla anläggningsnoter, i balansräkningens ordning, med de egna talen där
   * sådana finns.
   *
   * @param {Object[]} rows
   * @param {Object} book
   * @param {Object} s
   * @param {Object} [egna] - post -> slag -> { ib, rorelser }
   * @returns {Object[]}
   */
  function anlaggningsnoter(rows, book, s, egna = {}) {
    const raknade = franBokforingen(rows, book, s);
    const noter = [];
    for (const post of POST.keys()) {
      const raknad = raknade.get(post);
      if (egna[post]) {
        const not = egenNot(post, egna[post], s);
        if (raknad) not.konton = raknad.konton;
        if (raknad || not.delar.length) noter.push(not);
      } else if (raknad) {
        noter.push(raknad);
      }
    }
    return noter;
  }

  // ── Avskrivningstiderna ───────────────────────────────────────────────────

  const TUPEL = new Map(T.AVSKRIVNING.map(([post, tupel, prefix]) => [post, { tupel, prefix }]));

  const arets = (not, etikett) => not.delar.flatMap(del => del.rorelser)
    .filter(r => r.etikett === etikett).reduce((sum, r) => sum + r.belopp, 0);

  /** Posterna som skrivs av, och vars avskrivningstid ska stå i noten. */
  function skrivsAv(noter) {
    return noter.filter(not => TUPEL.has(not.post)
      && not.delar.some(del => del.slag === 'avskrivning' && (del.ib || del.rorelser.length)));
  }

  /**
   * Avskrivningstiden som bokföringen tyder på.
   *
   * Går anskaffningsvärdet delat med årets avskrivning jämnt upp i år är det en
   * rimlig gissning. Gör det inte det sägs ingenting: en post kan rymma flera
   * tillgångar med var sin tid, och några kan vara helt avskrivna.
   *
   * @param {Object} not
   * @returns {number} hela år, eller 0
   */
  function avskrivningstid(not) {
    const avskrivning = -arets(not, 'Årets avskrivningar');
    const anskaffning = not.delar.find(del => del.slag === 'anskaffning');
    if (avskrivning <= 0 || !anskaffning) return 0;
    for (const varde of [anskaffning.ub, anskaffning.ib]) {
      const ar = Math.round(varde / avskrivning);
      if (ar >= 2 && ar <= 100 && Math.abs(varde / avskrivning - ar) < 0.02) return ar;
    }
    return 0;
  }

  /** Årets av- och nedskrivningar enligt noterna, som ett positivt belopp. */
  function aretsAvskrivningar(noter) {
    return -noter.filter(not => TUPEL.has(not.post) || /Forskott/.test(not.post))
      .reduce((sum, not) => sum + arets(not, 'Årets avskrivningar') + arets(not, 'Årets nedskrivningar')
        + arets(not, 'Återförda nedskrivningar') + arets(not, 'Årets avskrivningar på uppskrivet belopp'), 0);
  }

  // ── Skulder som står på två ställen ───────────────────────────────────────

  /* En skuld med en lång- och en kortfristig del tas upp i två poster, och då
     ska det stå hur de hör ihop (3 kap. 4 § årsredovisningslagen). Övriga
     skulder är inte med: den kortfristiga posten bär moms och skatter. */
  const DELADE = [
    ['Skulder till kreditinstitut', 'OvrigaLangfristigaSkulderKreditinstitut', 'OvrigaKortfristigaSkulderKreditinstitut'],
    ['Skulder till koncernföretag', 'SkulderKoncernforetagLangfristiga', 'SkulderKoncernforetagKortfristiga'],
    ['Skulder till intresseföretag och gemensamt styrda företag',
     'SkulderIntresseforetagGemensamtStyrdaForetagLangfristiga', 'SkulderIntresseforetagGemensamtStyrdaForetagKortfristiga'],
    ['Skulder till övriga företag som det finns ett ägarintresse i',
     'SkulderOvrigaForetagAgarintresseLangfristiga', 'SkulderOvrigaForetagAgarintresseKortfristiga'],
  ];

  function deladeSkulder(bs) {
    return DELADE.filter(([, lang, kort]) => bs.get(lang) && bs.get(kort))
      .map(([namn, lang, kort]) => ({ namn, poster: [lang, kort] }));
  }

  // ── Utskriften ────────────────────────────────────────────────────────────

  const { fact, textFact, tupel, esc } = B;

  const stycke = (html) => (html ? `    <p>${html}</p>` : '');
  const underrubrik = (text) => `    <h4>${esc(text)}</h4>`;
  const tabell = (rubriker, rader) => `    <table>
      <thead><tr><th></th>${rubriker.map(r => `<th class="belopp">${r}</th>`).join('')}</tr></thead>
      <tbody>
${rader.filter(Boolean).join('\n')}
      </tbody>
    </table>`;
  const rad = (etikett, celler, klass) => `        <tr${klass ? ` class="${klass}"` : ''}><td>${etikett}</td>`
    + celler.map(cell => `<td class="belopp">${cell}</td>`).join('') + '</tr>';

  /** Redovisningsprinciperna, med avskrivningstiderna. */
  function principer(m, n) {
    const tider = (n.avskrivning || []).filter(t => TUPEL.has(t.post) && (t.ar || t.procent));
    const kolumner = [['ar', 'År', 3, 'Nyttjandeperiod'], ['procent', 'Procent per år', 2, 'Avskrivningsprocent']]
      .filter(([falt]) => tider.some(t => t[falt]));
    return [
      stycke(textFact('RedovisningsVarderingsprinciper', 0, m.redovisningsprinciper)),
      ...(tider.length ? [
        underrubrik('Avskrivningar'),
        '    <p>Tillämpade avskrivningstider:</p>',
        tabell(kolumner.map(([, rubrik]) => rubrik), tider.map((tid, index) => {
          const id = `avskrivning${index + 1}`;
          const { tupel: namn, prefix } = TUPEL.get(tid.post);
          return rad(tupel(namn, id) + textFact(prefix + 'Benamning', 0, tid.benamning || POST.get(tid.post).rubrik,
                                                { tupel: id, plats: 1 }),
                     kolumner.map(([falt, , plats, element]) => (tid[falt]
                       ? textFact(prefix + element, 0, tid[falt], { tupel: id, plats }) : '')));
        })),
      ] : []),
      stycke(textFact('AvskrivningarMateriellaAnlaggningstillgangarKommentar', 0, n.avskrivningKommentar)),
      ...(n.tjansteuppdrag ? [underrubrik('Tjänste- och entreprenaduppdrag'),
        stycke(textFact('RedovisningsprinciperTjansteOchEntreprenaduppdrag', 0, n.tjansteuppdrag))] : []),
      ...(n.andradePrinciper ? [underrubrik('Bristande jämförbarhet'),
        stycke(textFact('RedovisningsprinciperBristandeJamforbarhetAndradePrinciper', 0, n.andradePrinciper))] : []),
      ...(m.nyckeltalsdefinitioner ? [underrubrik('Nyckeltalsdefinitioner'),
        stycke(textFact('Nyckeltalsdefinitioner', 0, m.nyckeltalsdefinitioner))] : []),
    ].filter(Boolean).join('\n');
  }

  function anstallda(m) {
    const fg = m.foregaende && m.medelantalAnstalldaFg !== undefined;
    return tabell([esc(m.rakenskapsar.tom), ...(fg ? [esc(m.foregaende.tom)] : [])], [
      rad('Medelantalet anställda', [fact('MedelantaletAnstallda', 0, m.medelantalAnstallda),
        ...(fg ? [fact('MedelantaletAnstallda', 1, m.medelantalAnstalldaFg)] : [])]),
    ]);
  }

  function anlaggning(not, m, kommentar) {
    const rader = [];
    for (const del of not.delar) {
      const tecken = TECKEN[del.slag];
      const varde = (ar, belopp) => fact(del.element, ar, belopp * tecken, { visaTecken: tecken });
      const grupp = [
        ...(m.foregaende ? [[`Ingående ${NAMN[del.slag]}`, varde(1, del.ib)]] : []),
        ...del.rorelser.map(rorelse => [esc(rorelse.etikett),
          fact(rorelse.element, 0, rorelse.belopp * rorelse.tecken, { visaTecken: rorelse.tecken })]),
        [`Utgående ${NAMN[del.slag]}`, varde(0, del.ub), 'delsumma'],
      ];
      grupp.forEach(([etikett, cell, klass], index) => rader.push(rad(etikett, [cell],
        [rader.length && !index ? 'grupp' : '', klass].filter(Boolean).join(' '))));
    }
    rader.push(rad('Redovisat värde', [fact(not.post, 0, not.summa)], 'grupp summa'));
    return [tabell([esc(m.rakenskapsar.tom)], rader),
            stycke(textFact(POST.get(not.post).kommentar, 0, kommentar))].filter(Boolean).join('\n');
  }

  const SAKERHETER = [
    ['foretagsinteckningar', 'StalldaSakerheterForetagsinteckningar', 'Företagsinteckningar'],
    ['fastighetsinteckningar', 'StalldaSakerheterFastighetsinteckningar', 'Fastighetsinteckningar'],
    ['aganderattsforbehall', 'StalldaSakerheterTillgangarAganderattsforbehall', 'Tillgångar med äganderättsförbehåll'],
    ['belanade', 'StalldaSakerheterBelanadeFordringar', 'Belånade fordringar'],
    ['andra', 'StalldaSakerheterAndraStalldaSakerheter', 'Andra ställda säkerheter'],
  ];

  function sakerheter(m, s) {
    const rader = SAKERHETER.filter(([falt]) => s[falt]);
    const summa = rader.reduce((sum, [falt]) => sum + s[falt], 0);
    return [
      rader.length ? tabell([esc(m.rakenskapsar.tom)], [
        ...rader.map(([falt, element, etikett]) => rad(esc(etikett), [fact(element, 0, s[falt])])),
        rad('Summa ställda säkerheter', [fact('StalldaSakerheter', 0, summa)], 'summa'),
      ]) : '',
      stycke(textFact('NotStalldaSakerheterKommentarer', 0, s.kommentar)),
    ].filter(Boolean).join('\n');
  }

  function delade(m, skulder) {
    if (!skulder.length) return '';
    let nummer = 0;
    return '    <p>Följande skulder redovisas under mer än en post i balansräkningen.</p>\n'
      + tabell([esc(m.rakenskapsar.tom)], skulder.flatMap(({ namn, poster }) =>
        poster.map((post, index) => {
          const id = `delad${++nummer}`;
          return rad(tupel('TillgangarAvsattningarSkulderTuple', id)
            + textFact('TillgangarAvsattningarSkulderPost', 0, namn, { tupel: id, plats: 1 }) + ': '
            + textFact('TillgangarAvsattningarSkulderBalanspost', 0,
                       index ? 'Kortfristiga skulder' : 'Långfristiga skulder', { tupel: id, plats: 2 }),
            [fact('TillgangarAvsattningarSkulderPerTyp', 0, m.bs.get(post), { tupel: id, plats: 3 })]);
        })));
  }

  /**
   * Noterna i ordning, med sina nummer.
   *
   * @param {Object} m - modellen, se buildIxbrl
   * @returns {{nummer: Map, lista: Object[]}} nummer: post -> notnumren som
   *   text, för Not-kolumnen; lista: { nr, rubrik, html }
   */
  function noter(m) {
    const n = m.noter || {};
    const lista = [];
    const till = (rubrik, html, poster = []) => { if (html) lista.push({ rubrik, html, poster }); };

    till('Redovisningsprinciper', principer(m, n) || ' ');
    if (Number.isFinite(m.medelantalAnstallda)) {
      till('Medelantalet anställda', anstallda(m), ['Personalkostnader']);
    }
    const exceptionella = n.exceptionella || {};
    till('Exceptionella intäkter och kostnader',
         stycke(textFact('NotExceptionellaIntakterKostnaderKommentar', 0, exceptionella.text)), exceptionella.poster);
    for (const not of n.anlaggningar || []) {
      till(not.rubrik, anlaggning(not, m, (n.anlaggningKommentar || {})[not.post]), [not.post]);
    }
    if (n.langfristiga5 || n.langfristiga5Text) {
      till('Långfristiga skulder', [
        n.langfristiga5 ? tabell([esc(m.rakenskapsar.tom)], [
          rad('Skulder som förfaller till betalning senare än fem år efter balansdagen',
              [fact('LangfristigaSkulderForfallerSenare5Ar', 0, n.langfristiga5)])]) : '',
        stycke(textFact('NotLangfristigaSkulderKommentar', 0, n.langfristiga5Text)),
      ].filter(Boolean).join('\n'), ['LangfristigaSkulder']);
    }
    const skulder = n.utanDelade ? [] : deladeSkulder(m.bs);
    till('Skulder som avser flera poster', delade(m, skulder), skulder.flatMap(skuld => skuld.poster));
    till('Ställda säkerheter', sakerheter(m, n.sakerheter || {}));
    if (n.eventual || n.eventualText) {
      till('Eventualförpliktelser', [
        n.eventual ? tabell([esc(m.rakenskapsar.tom)], [
          rad('Eventualförpliktelser', [fact('EventualForpliktelser', 0, n.eventual)])]) : '',
        stycke(textFact('NotEventualForpliktelserKommentar', 0, n.eventualText)),
      ].filter(Boolean).join('\n'));
    }
    till('Lån, säkerheter och åtaganden till förmån för ledande befattningshavare',
         stycke(textFact('NotLanSakerheterAtagandenFormanLedandeBefattningshavare', 0, n.narstaende)),
         ['LanDelagareNarstaende']);
    till('Uppgift om moderföretag', stycke(textFact('NotUpplysningModerforetagKommentar', 0, n.moderforetag)));
    till('Väsentliga händelser efter räkenskapsårets slut',
         stycke(textFact('NotVasentligaHandelserRakenskapsaretsSlut', 0, n.handelserEfter)));
    till('Övriga upplysningar', stycke(textFact('NotAndraOvrigaUpplysningar', 0, n.ovrigt)));

    const nummer = new Map();
    lista.forEach((not, index) => {
      not.nr = index + 1;
      for (const post of not.poster || []) {
        nummer.set(post, nummer.has(post) ? `${nummer.get(post)}, ${not.nr}` : String(not.nr));
      }
    });
    return { nummer, lista };
  }

  return { anlaggningsnoter, franBokforingen, egenNot, tillEgen, slagFor, skrivsAv, avskrivningstid,
           aretsAvskrivningar, deladeSkulder, noter, POST, NAMN, TECKEN, SAKERHETER };
})();

/* Så att samma kod kan köras i Node för test. */
if (typeof module === 'object' && module.exports) module.exports = KVOT_ARSRED_NOTER;
