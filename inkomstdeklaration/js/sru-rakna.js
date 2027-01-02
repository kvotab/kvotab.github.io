/* ==========================================================================
   sru-rakna.js — räkna fram blanketterna

   In kommer kontona ur SIE-filen, blanketterna som ska lämnas och det
   användaren själv har skrivit. Ut kommer varje fält på varje blankett, med
   var beloppet kommer ifrån.

   Ett fält räknas ihop av delar: konton ur bokföringen, en rad från en annan
   blankett, en summa av rader ovanför, ett förslag som användaren har godtagit.
   Det användaren skrivit själv går före delarna, och det är det gällande
   värdet som förs vidare: skriver man om 3.26 på räkenskapsschemat följer 4.1
   på nästa blankett med. Därför räknas ett fält ut när det frågas efter, och
   frågar i sin tur efter dem det bygger på. Ordningen mellan blanketterna
   spelar ingen roll.

   Summorna är de som står på blanketten: 3.26 är summan av 3.1–3.25, 4.15 av
   4.1–4.14. Tecknet framför raden avgör om den läggs till eller dras av, och
   en rad utan förtryckt tecken räknas med sitt eget.

   Inget här rör sidan. En fil, ett underlag in, ett resultat ut.
   ========================================================================== */

const KVOT_SRU_RAKNA = (() => {
  'use strict';

  const iNode = typeof KVOT_SRU === 'undefined';
  const S = iNode ? require('./sru.js') : KVOT_SRU;
  const K = iNode ? require('./sru-koppling.js') : KVOT_SRU_KOPPLING;
  const P = iNode ? require('./sru-prova.js') : KVOT_SRU_PROVA;
  const F = iNode ? require('./sru-forslag.js') : KVOT_SRU_FORSLAG;

  /* Bolagsskatten, 65 kap. 10 § inkomstskattelagen, och särskild löneskatt på
     pensionskostnader, i hundradels procent. */
  const BOLAGSSKATT = 2060;
  const LONESKATT = 2426;

  /* Skatt anges i hela kronor så att öretalet faller bort, 22 kap. 1 §
     skatteförfarandeförordningen. */
  const skattPa = (underlag, sats) => Math.floor(underlag * sats / 10000);

  /* En skillnad på några kronor är avrundning: varje rad avrundas för sig. */
  const AVRUNDNING = 5;

  /*
    Raderna för årets resultat på varje räkenskapsschema, med raden för eget
    kapital där resultatet också ska ligga. INK4R delar upp det egna kapitalet
    och har en egen rad för årets resultat, i två halvor.
  */
  const RESULTAT = Object.freeze({
    INK2R: { plus: '7450', minus: '7550', kapital: ['7302', '7302'] },
    INK3R: { plus: '8663', minus: '8763', kapital: ['8735', '8735'] },
    INK4R: { plus: '7450', minus: '7550', kapital: ['7312', '7313'] },
    NE: { plus: '7440', minus: '', kapital: ['7300', '7300'] },
    NEA: { plus: '7440', minus: '', kapital: ['7300', '7300'] },
  });

  /* Summaraderna: [plusraden, minusraden, raderna]. En lista med rader räknas
     som den står; 'J' är alla skattemässiga justeringar på blanketten. */
  const SUMMOR = Object.freeze({
    INK2S: [['7670', '7770', 'J']],
    INK3S: [['8695', '8795', 'J']],
    INK4S: [['7670', '7770', 'J']],
    NE: [['7630', '7730', 'J']],
    NEA: [['7680', '7780', 'J']],
    INK3K: [['8610', '8710', ['8602', '8703', '8600', '8601', '8700', '8701', '8702', '8704', '8603',
      '8705', '8607', '8611', '8604', '8605', '8706', '8707']]],
    N3B: [
      ['7830', '7930', ['7800', '7900', '7802', '7902', '7803', '7903', '7810', '7911', '7904',
        '7804', '7905', '7805']],
      ['7809', '7909', ['7806', '7807', '7808', '7907', '7908']],
    ],
  });

  /*
    Raderna som förs över: fältet, blanketten det kommer från och koderna där.
    `alla` är sant när beloppet är summan av alla blanketter av den sorten:
    ett bolag kan ha andelar i flera handelsbolag och har då flera N3B.
  */
  const OVERFORT = Object.freeze({
    INK2S: { 7650: ['INK2R', ['7450']], 7750: ['INK2R', ['7550']], 7651: ['INK2R', ['7528']],
      7659: ['N3B', ['7830'], 'alla'], 7759: ['N3B', ['7930'], 'alla'] },
    INK2: { 7104: ['INK2S', ['7670']], 7114: ['INK2S', ['7770', '7672']] },
    INK3S: { 8686: ['INK3R', ['8685']], 8786: ['INK3R', ['8785']] },
    INK3K: { 8602: ['N3B', ['7830'], 'alla'], 8703: ['N3B', ['7930'], 'alla'] },
    INK4S: { 7650: ['INK4R', ['7450']], 7750: ['INK4R', ['7550']],
      7642: ['N3B', ['7830'], 'alla'], 7742: ['N3B', ['7930'], 'alla'] },
    NE: { 7600: ['', ['7440']], 7603: ['NEA', ['7680'], 'alla'], 7702: ['NEA', ['7780'], 'alla'] },
    NEA: { 7600: ['', ['7440']] },
    N3B: { 7807: ['', ['7830']], 7908: ['', ['7930']] },
  });

  /* Raden för pensionskostnader som ingår i personalkostnaderna: konto 74xx,
     utan den särskilda löneskatten. */
  const PENSION = Object.freeze({ INK2S: ['8022', 'INK2R', '7514'], INK3S: ['8037', 'INK3R', '8752'],
    INK4S: ['8022', 'INK4R', '7514'] });

  /*
    Näringsbilagorna och Inkomstdeklaration 1. Raderna på bilagorna säger själva
    vart de ska: "Överförs till INK1 sidan 2, p. 10.1 eller 10.3". Skatteverket
    gör det inte när bilagan lämnas med fil till en deklaration som redan finns
    på Mina sidor, så beloppen visas också för den som inte lämnar INK1 med fil.
    Aktiv eller passiv avgörs av kryssrutan 7021 på bilagan.
  */
  const INK1 = Object.freeze({
    1200: [['NE', '7630', 'aktiv']], 1201: [['N3A', '6520', 'aktiv']],
    1202: [['NE', '7730', 'aktiv']], 1203: [['N3A', '6621', 'aktiv']],
    1250: [['NE', '7630', 'passiv']], 1251: [['N3A', '6520', 'passiv']],
    1252: [['NE', '7730', 'passiv']], 1253: [['N3A', '6621', 'passiv']],
    1301: [['NE', '7711'], ['N3A', '6612']], 1570: [['NE', '7708'], ['N3A', '6609']],
    1571: [['NE', '7607'], ['N3A', '6509']], 1310: [['NE', '7710'], ['N3A', '6611']],
    1311: [['NE', '7609'], ['N3A', '6513']], 1510: [['NE', '7612'], ['N3A', '6521']],
  });

  /*
    Delsummorna på NE som står på blanketten men inte har någon fältkod: raden
    de står efter, punkten och texten. De räknas ut för den som jämför med
    pappret och för gränserna som är satta efter dem.
  */
  const DELSUMMOR = Object.freeze({
    NE: { 7701: ['R17', 'Sammanlagt resultat av verksamheten'],
      7703: ['R21', 'Min andel av resultatet från verksamheten'],
      7707: ['R29', 'Överskott eller underskott före räntefördelning'],
      7608: ['R33', 'Överskott eller underskott före avsättning till periodiseringsfond'],
      7709: ['R35', 'Överskott eller underskott före ökning av expansionsfond'],
      7713: ['R42', 'Överskott eller underskott före årets avdrag för egenavgifter och särskild löneskatt'] },
  });

  /*
    Vägen från det bokförda resultatet till det som beskattas: blanketten,
    raderna den börjar och slutar med, och delsumman på vägen.
  */
  const VAGEN = Object.freeze({
    INK2: ['INK2S', ['7650', '7750'], ['7670', '7770']],
    INK3: ['INK3S', ['8686', '8786'], ['8695', '8795']],
    INK4: ['INK4S', ['7650', '7750'], ['7670', '7770']],
    NE: ['NE', ['7600'], ['7630', '7730']],
  });

  /* Huvudblanketten till Inkomstdeklaration 3 går inte att lämna med fil. */
  const INK3 = Object.freeze([
    ['1.1', 'Överskott av näringsverksamhet', [['INK3S', '8695'], ['INK3K', '8610']]],
    ['1.2', 'Underskott av näringsverksamhet', [['INK3S', '8795'], ['INK3K', '8710']]],
  ]);

  /* Avdraget för den särskilda löneskatten på egna pensionspremier följer av
     premien på raden före. */
  const LONESKATTEN = Object.freeze({ NE: ['7712', '7711'], N3A: ['6613', '6612'] });

  /*
    Gränserna i lagen för det som får dras av på NE: andelen, och av vad. Det
    räknas på summan fram till raden. Bolagets periodiseringsfond har sin gräns
    i hogst(): avsättningen står på räkenskapsschemat, och underlaget på INK2S.
  */
  const GRANSER = Object.freeze({
    7708: [1, 'överskottet före räntefördelningen, R29'], 7709: [0.3, '30 % av R33'],
    7710: [1, 'överskottet före ökningen, R35'], 7714: [0.25, '25 % av R42'],
  });
  const BOLAGETS_FOND = 0.25;

  /* Gåvorna som ger skattereduktion, högst så mycket för ett kalenderår
     (inkomstskattelagen 67 kap.). Reduktionen är lika stor del som skatten. */
  const GAVOTAK = 800000;

  const tal = (cell) => (cell && cell.tal) || 0;
  const tecknad = (falt, belopp) => (falt.tecken === '-' ? -belopp : belopp);
  const ren = (datum) => String(datum || '').replace(/\D/g, '');

  /**
   * Räkna fram blanketterna.
   *
   * @param {Object} u - underlaget:
   *   deklaration, period  inlämningen och beskattningsperioden
   *   k1                   NE: förenklat årsbokslut
   *   ident                { orgnr, namn } för den deklarationen avser
   *   ar                   { fran, till } som ÅÅÅÅ-MM-DD, '' när det saknas
   *   konton               kontona ur KVOT_SRU_SIE.konton(), eller []
   *   kontoval             konto -> fältkod, eller '-' för att räkna bort
   *   block                [{ id, namn, ident, egna: { kod: text } }]; ident är
   *                        null när blanketten avser den deklarationen gäller
   *   godtagna             { id: true } för förslagen som är inlagda
   *   forraFil             förra årets blanketter, { fil, block } med blocken ur
   *                        KVOT_SRU.lasBlanketterSru(), eller null
   * @returns {Object} { block, koppling, bokblock, forslag, avstamning, attForaIn,
   *   resultat, utfall, hamta, hogst, period, deklaration }
   *   Ett block är { id, namn, def, ident, egetNummer, falt: Map(kod -> cell),
   *   bokfort, delsummor: Map(kod -> { punkt, text, belopp }) }. En cell är
   *   { varde, tal, auto, delar, eget, text, fel, forra }: varde är det som
   *   skrivs i filen, delar det som auto är summan av.
   *   forslag är grupperna ur KVOT_SRU_FORSLAG.lista(), med beloppen uträknade.
   */
  function rakna(u) {
    const dek = S.deklaration(u.deklaration);
    const schemanamn = dek ? dek.rakenskapsschema : '';
    const koppling = K.koppla(u.konton || [], { deklaration: u.deklaration, period: u.period,
      k1: u.k1, kontoval: u.kontoval });
    const nyckel = (ident) => S.identitet((ident || {}).orgnr) || '';
    const huvud = nyckel(u.ident);
    const block = (u.block || []).map(b => {
      /* En blankett för någon annan hör inte ihop med de övriga ens medan
         numret saknas. */
      const egetNummer = !!b.ident;
      return { id: b.id, namn: b.namn, def: S.blankett(b.namn, u.period), egna: b.egna || {},
        ident: egetNummer ? b.ident : u.ident || {}, egetNummer,
        vem: egetNummer ? nyckel(b.ident) || `? ${b.id}` : huvud, falt: new Map(), delsummor: new Map(),
        bokfort: false };
    });
    /* Bokföringen hör till den deklarationen avser: den första blanketten med
       räkenskapsschemat som inte har ett annat nummer. */
    const bokblock = (u.konton || []).length
      ? block.find(b => b.namn === schemanamn && b.def && b.vem === huvud) : null;
    if (bokblock) bokblock.bokfort = true;

    const syskon = (b, namn) => (namn ? block.filter(x => x.namn === namn && x.vem === b.vem && x.def) : [b]);
    /* Förra årets blankett av en viss sort, för den som b gäller. Finns det
       flera går det inte att veta vilken som är vilken. Ett personnummer sparas
       inte; `egen` säger att blanketten gällde den som deklarationen avser. */
    const forraBlankett = (b, namn) => {
      const samma = (x) => !b.vem || (x.orgnr ? S.identitet(x.orgnr) === b.vem : !!x.egen && b.vem === huvud);
      const gamla = u.forraFil ? u.forraFil.block.filter(x => x.namn === namn && x.period < u.period && samma(x)) : [];
      return gamla.length === 1 && syskon(b, b.namn).length === 1 ? gamla[0] : null;
    };
    const forraBlocken = new Map(block.map(b => [b, forraBlankett(b, b.namn)]));
    const pagar = new Set();
    const godtagna = u.godtagna || {};
    const boken = (kod) => koppling.varden.get(kod);
    let forslag = [];
    forslag = F.lista({ u, koppling, bokblock, block, syskon, forraBlankett, hamta, summaFore, bokfortResultat,
      radresultat: (b) => nettot(b, resultatrader(b)).netto, RESULTAT });
    /* Listan frågar efter några fält innan de godtagna förslagen är kända.
       De räknas om, med förslagen. */
    for (const b of block) b.falt.clear();

    function hamta(b, kod) {
      if (!b || !b.def) return null;
      if (b.falt.has(kod)) return b.falt.get(kod);
      const falt = b.def.avKod.get(kod);
      if (!falt && !(kod in b.egna)) return null;
      const vag = `${b.id}/${kod}`;
      /* Reglerna går i en riktning, så detta händer inte. Skulle en ny regel
         gå i ring blir fältet tomt i stället för att sidan stannar. */
      if (pagar.has(vag)) return null;
      pagar.add(vag);
      const cell = falt ? rakna1(b, falt) : okand(b, kod);
      pagar.delete(vag);
      b.falt.set(kod, cell);
      return cell;
    }

    /* En kod som inte finns på blanketten, ur en fil från ett annat program. */
    function okand(b, kod) {
      const text = String(b.egna[kod] ?? '');
      return { varde: S.filtext(text).text, tal: null, auto: '', delar: [], eget: true, text, fel: '', forra: null };
    }

    function rakna1(b, falt) {
      const delar = (delarna(b, falt) || []).filter(Boolean);
      const numerisk = P.arTal(falt);
      let auto = '';
      if (delar.length) {
        if (numerisk) {
          const summa = delar.reduce((n, d) => n + d.belopp, 0);
          /* En rad vars konton tar ut varandra är tom på blanketten. En
             uträknad summa som är noll är ett besked och står kvar. */
          if (summa || delar.some(d => d.slag === 'summa' || (d.slag === 'overford' && d.noll))) {
            auto = String(summa);
          }
        } else auto = delar[delar.length - 1].varde || '';
      }
      const cell = { varde: auto, tal: numerisk && auto ? Number(auto) : null, auto, delar,
        eget: false, text: '', fel: '', forra: forraAret(b, falt) };
      if (falt.kod in b.egna) {
        const last = P.tolka(falt, b.egna[falt.kod]);
        cell.eget = true;
        cell.text = String(b.egna[falt.kod]);
        cell.varde = last.varde;
        cell.tal = last.tal;
        cell.fel = last.fel;
      } else if (auto && numerisk) {
        cell.fel = P.tolka(falt, auto).fel;
      }
      return cell;
    }

    /** Förra årets belopp: ur den inlämnade filen, annars ur bokföringen. */
    function forraAret(b, falt) {
      const gammalt = forraBlocken.get(b);
      if (gammalt) {
        const varde = gammalt.varden.get(falt.kod);
        return P.arTal(falt) && /^-?\d+$/.test(varde || '') ? Number(varde) : null;
      }
      if (b !== bokblock || !P.arTal(falt)) return null;
      const rad = koppling.varden.get(falt.kod);
      return (rad && rad.forra) || forraResultat(falt.kod) || null;
    }

    /* Förra årets resultat ur raderna, när det inte är bokfört. */
    function forraResultat(kod) {
      const r = RESULTAT[bokblock.namn];
      if (kod !== r.plus && kod !== r.minus) return 0;
      let netto = 0;
      for (const f of bokblock.def.falt) {
        const rad = f.sida === 'R' && !f.forsta && koppling.varden.get(f.kod);
        if (rad && f.kod !== r.plus && f.kod !== r.minus) netto += tecknad(f, rad.forra);
      }
      if (!r.minus) return netto;
      if ((koppling.varden.get(r.plus) || {}).forra || (koppling.varden.get(r.minus) || {}).forra) return 0;
      return kod === r.plus ? Math.max(netto, 0) : Math.max(-netto, 0);
    }

    /** Delarna som ett fält räknas ihop av, utan det användaren skrivit. */
    function delarna(b, falt) {
      const { kod } = falt;
      if (!P.arTal(falt)) {
        if (kod === '7011' && u.ar.fran) return [{ slag: 'ar', varde: ren(u.ar.fran) }];
        if (kod === '7012' && u.ar.till) return [{ slag: 'ar', varde: ren(u.ar.till) }];
        /* "Jag har inte tillämpat reglerna om förenklat årsbokslut". */
        if (kod === '7023' && b.namn === 'NE' && u.k1 === false) return [{ slag: 'val', varde: 'X' }];
        return [];
      }
      const ut = [];
      if (kod === '7014') {
        /* "Numrering vid flera K10 för samma företag": då är det bara de med
           samma företag, fält 4530, som räknas. */
        const foretag = (x) => (/samma företag/.test(falt.text) ? (hamta(x, '4530') || {}).varde : 'alla');
        const lika = foretag(b) ? syskon(b, b.namn).filter(x => foretag(x) === foretag(b)) : [];
        return lika.length > 1 ? [{ slag: 'nummer', belopp: lika.indexOf(b) + 1 }] : [];
      }
      if (b === bokblock) ut.push(...urBoken(b, falt));
      else if (RESULTAT[b.namn]) ut.push(...urRaderna(b, falt));
      ut.push(...justerat(b, falt));
      const over = (OVERFORT[b.namn] || {})[kod];
      if (over) ut.push(...overforing(b, over));
      if (b.namn === 'INK1' && INK1[kod]) ut.push(...urBilagorna(b, INK1[kod]));
      const skatt = LONESKATTEN[b.namn];
      if (skatt && skatt[0] === kod) {
        const premie = tal(hamta(b, skatt[1]));
        if (premie) ut.push({ slag: 'beraknad', belopp: skattPa(premie, LONESKATT), text: '24,26 % av raden ovan' });
      }
      const summa = (SUMMOR[b.namn] || []).find(s => s[0] === kod || s[1] === kod);
      if (summa) ut.push(...summering(b, kod, summa));
      const pension = PENSION[b.namn];
      if (pension && pension[0] === kod) ut.push(...pensionen(b, pension));
      for (const g of forslag) {
        if (g.block !== b.id || g.kod !== kod) continue;
        for (const p of g.poster) {
          const belopp = godtagna[p.id] ? p.belopp() : 0;
          if (belopp) ut.push({ slag: 'forslag', id: p.id, belopp, text: p.text });
        }
      }
      return ut;
    }

    // ── Räkenskapsschemat ───────────────────────────────────────────────────

    function urBoken(b, falt) {
      const r = RESULTAT[b.namn];
      /* Eget kapital på NE är enligt blanketten tillgångar minus skulder. */
      if (falt.kod === '7300' && /^NE/.test(b.namn)) return kapitalet(b);
      if (falt.kod === '7314') return utgaende(b);
      if (falt.kod === r.plus || falt.kod === r.minus) {
        if (bokfortResultat()) {
          const rad = boken(falt.kod);
          return rad && rad.belopp ? [{ slag: 'konton', belopp: rad.belopp, konton: rad.konton }] : [];
        }
        return radernasResultat(b, falt.kod);
      }
      const rad = boken(falt.kod);
      return rad ? [{ slag: 'konton', belopp: rad.belopp, konton: rad.konton }] : [];
    }

    /* Ett räkenskapsschema som fylls i för hand får ändå sina summor. */
    function urRaderna(b, falt) {
      const r = RESULTAT[b.namn];
      if (falt.kod === '7314') return utgaende(b);
      if (falt.kod === '7300' && /^NE/.test(b.namn)) return kapitalet(b);
      if (falt.kod === r.plus || falt.kod === r.minus) return radernasResultat(b, falt.kod);
      return [];
    }

    /** Har året avslutats i bokföringen, med årets resultat på 8999? */
    function bokfortResultat() {
      const r = RESULTAT[schemanamn];
      return !!(boken(r.plus) || r.minus && boken(r.minus))
        && koppling.konton.some(k => k.saldo && (k.kod === r.plus || k.kod === r.minus));
    }

    /** Raderna i resultaträkningen, utan resultatet självt. */
    function resultatrader(b) {
      const r = RESULTAT[b.namn];
      return b.def.falt.filter(f => f.sida === 'R' && !f.forsta && f.kod !== r.plus && f.kod !== r.minus
        && f.kod !== '8685' && f.kod !== '8785');
    }

    function nettot(b, falten) {
      let netto = 0;
      let nagot = false;
      for (const f of falten) {
        const cell = hamta(b, f.kod);
        if (cell && cell.varde) nagot = true;
        netto += tecknad(f, tal(cell));
      }
      return { netto, nagot };
    }

    /** Raderna i de skattemässiga justeringarna ovanför en rad, räknade ihop. */
    function summaFore(b, kod) {
      const rader = b.def.falt.filter(f => f.sida === 'J');
      return nettot(b, rader.slice(0, rader.findIndex(f => f.kod === kod)));
    }

    /**
     * Så mycket som högst får dras av på en rad, eller null när det inte finns
     * någon gräns eller inget att räkna den på.
     *
     * @returns {{belopp: number, av: string}|null}
     */
    function hogst(b, kod) {
      if (b.namn === 'NE' && GRANSER[kod]) {
        const [andel, av] = GRANSER[kod];
        const { netto, nagot } = summaFore(b, kod);
        return nagot ? { belopp: Math.floor(Math.max(netto, 0) * andel), av } : null;
      }
      if (b.namn !== 'INK2R' || kod !== '7525') return null;
      const s = syskon(b, 'INK2S')[0];
      if (!s || !(hamta(s, '7670').varde || hamta(s, '7770').varde)) return null;
      const underlag = tal(hamta(s, '7670')) - tal(hamta(s, '7770')) + tal(hamta(b, '7525'));
      return { belopp: Math.floor(Math.max(underlag, 0) * BOLAGETS_FOND), av: '25 % av överskottet före avdraget' };
    }

    function radernasResultat(b, kod) {
      const r = RESULTAT[b.namn];
      const { netto, nagot } = nettot(b, resultatrader(b));
      if (!nagot) return [];
      if (!r.minus) return [{ slag: 'summa', belopp: netto, av: 'raderna ovan' }];
      const har = kod === r.plus ? netto >= 0 : netto < 0;
      return har ? [{ slag: 'summa', belopp: Math.abs(netto), av: 'raderna ovan' }] : [];
    }

    function kapitalet(b) {
      const { netto: t, nagot: nt } = nettot(b, b.def.falt.filter(f => f.sida === 'T'));
      const { netto: s, nagot: ns } = nettot(b, b.def.falt.filter(f => f.sida === 'S' && f.kod !== '7300'));
      return nt || ns ? [{ slag: 'summa', belopp: t - s, av: 'tillgångarna minus skulderna' }] : [];
    }

    function utgaende(b) {
      const falten = ['7310', '7311', '7312', '7313'].map(k => b.def.avKod.get(k)).filter(Boolean);
      const { netto, nagot } = nettot(b, falten);
      return nagot ? [{ slag: 'summa', belopp: netto, av: '2.19–2.22' }] : [];
    }

    // ── INK3R, den andra kolumnen ───────────────────────────────────────────

    function justerat(b, falt) {
      if (b.namn !== 'INK3R' || (falt.kod !== '8685' && falt.kod !== '8785')) return [];
      const { netto, nagot } = nettot(b, b.def.falt.filter(f => f.forsta));
      if (!nagot || (falt.kod === '8685' ? netto < 0 : netto >= 0)) return [];
      return [{ slag: 'summa', belopp: Math.abs(netto), av: 'kolumnen "som ska tas upp/dras av"' }];
    }

    // ── Överföringar, summor och pension ────────────────────────────────────

    const del = (k, kod) => {
      const cell = hamta(k, kod);
      return cell && cell.varde && cell.tal !== null
        ? { slag: 'overford', belopp: cell.tal, noll: cell.tal === 0, block: k.id, namn: k.namn, kod,
          punkt: k.def.avKod.get(kod).punkt } : null;
    };

    function overforing(b, [namn, koder, alla]) {
      /* En verksamhet utanför EES har en egen NE, och dess NEA förs dit. */
      const utanfor = (x) => !!(hamta(x, '7024') || {}).varde;
      const delat = b.namn === 'NE' && namn === 'NEA' && syskon(b, 'NE').some(x => utanfor(x) !== utanfor(b));
      const kallor = syskon(b, namn).filter(x => !delat || utanfor(x) === utanfor(b));
      return (alla ? kallor : kallor.slice(0, 1)).flatMap(k => koder.map(kod => del(k, kod))).filter(Boolean);
    }

    function urBilagorna(b, kallor) {
      return kallor.flatMap(([namn, kod, sort]) => syskon(b, namn)
        .filter(k => !sort || (sort === 'passiv') === !!(hamta(k, '7021') || {}).varde)
        .map(k => del(k, kod))).filter(d => d && d.belopp);
    }

    /**
     * Det som ska föras in på huvudblanketten för hand, för att den inte går
     * eller inte brukar lämnas med fil.
     */
    function attForaIn() {
      if (!dek || block.some(b => b.namn === 'INK1')) return null;
      const huvudet = { namn: '', vem: huvud, id: '' };
      const rad = (punkt, text, kallor) => {
        const delar = urBilagorna(huvudet, kallor);
        return delar.length ? { punkt, text, belopp: delar.reduce((n, d) => n + d.belopp, 0), delar } : null;
      };
      if (dek.id === 'NE') {
        const ink1 = S.blankett('INK1', u.period);
        const rader = ink1.falt.filter(f => INK1[f.kod]).map(f => rad(f.punkt, f.text, INK1[f.kod]));
        return { blankett: 'Inkomstdeklaration 1', rader: rader.filter(Boolean) };
      }
      if (dek.id === 'INK3') {
        return { blankett: 'Inkomstdeklaration 3', rader: INK3.map(r => rad(...r)).filter(Boolean) };
      }
      return null;
    }

    function summering(b, kod, [plus, minus, rader]) {
      const falten = rader === 'J'
        ? b.def.falt.filter(f => f.sida === 'J' && f.kod !== plus && f.kod !== minus)
        : rader.map(k => b.def.avKod.get(k)).filter(Boolean);
      const { netto, nagot } = nettot(b, falten);
      if (!nagot || (kod === plus ? netto < 0 : netto >= 0)) return [];
      return [{ slag: 'summa', belopp: Math.abs(netto), av: 'raderna ovan' }];
    }

    function pensionen(b, [, schema, rad]) {
      if (!bokblock || bokblock !== syskon(b, schema)[0]) return [];
      const konton = koppling.konton.filter(k => /^74/.test(k.konto) && k.kod === rad && k.saldo);
      if (!konton.length) return [];
      const belopp = K.kronor(Math.round(konton.reduce((n, k) => n + k.saldo * 100, 0)));
      return belopp ? [{ slag: 'konton', belopp, konton }] : [];
    }

    // ── Alla fält ───────────────────────────────────────────────────────────

    for (const b of block) {
      if (!b.def) continue;
      for (const f of b.def.falt) hamta(b, f.kod);
      for (const kod of Object.keys(b.egna)) hamta(b, kod);
      for (const [kod, [punkt, text]] of Object.entries(DELSUMMOR[b.namn] || {})) {
        const nasta = b.def.falt[b.def.falt.findIndex(f => f.kod === kod) + 1];
        const { netto, nagot } = summaFore(b, nasta.kod);
        if (nagot) b.delsummor.set(kod, { punkt, text, belopp: netto });
      }
    }

    const ut = { block, koppling, bokblock, hamta, hogst, period: u.period, deklaration: dek };
    ut.forslag = forslag.map(g => ({ ...g, eget: g.kod in block.find(b => b.id === g.block).egna,
      text: typeof g.text === 'function' ? g.text() : g.text,
      poster: g.poster.map(p => ({ ...p, belopp: p.belopp(), inlagd: !!godtagna[p.id] }))
        .filter(p => p.belopp || p.inlagd) })).filter(g => g.poster.length);
    ut.resultat = bokblock ? resultatet(bokblock) : null;
    ut.avstamning = avstamningar(ut);
    ut.attForaIn = attForaIn();
    ut.utfall = utfallet();
    return ut;

    /**
     * Från bokfört resultat till det som beskattas, i några rader: { text,
     * punkt, belopp, block, kod, slag }. slag är 'rad' för en rad på
     * blanketten, 'uträknat' för en som inte står där och 'summa' för slutet.
     */
    function utfallet() {
      const vagen = VAGEN[u.deklaration];
      const b = vagen && block.find(x => x.namn === vagen[0] && x.def && x.vem === huvud);
      if (!b) return [];
      const [, borjan, slutet] = vagen;
      const netto = (koder) => koder.reduce((n, k) => n + tecknad(b.def.avKod.get(k), tal(hamta(b, k))), 0);
      const ifylld = (koder) => koder.find(k => (hamta(b, k) || {}).varde);
      const sist = ifylld(slutet);
      if (!sist) return [];
      const rad = (text, kod, belopp, slag = 'rad') => ({ text, belopp, slag, block: b.id, kod,
        punkt: b.def.avKod.get(kod).punkt });
      const forst = ifylld(borjan) || borjan[0];
      const lista = [rad(u.deklaration === 'INK3' ? 'Justerat resultat' : 'Bokfört resultat', forst, netto(borjan))];
      const slut = netto(slutet);
      if (u.deklaration === 'NE') {
        const fore = summaFore(b, '7714').netto;
        const avdrag = tal(hamta(b, '7714'));
        const efter = slut - fore + avdrag;
        lista.push({ text: 'Justeringar', belopp: fore - netto(borjan), slag: 'uträknat' });
        if (avdrag) lista.push(rad('Avdrag för egenavgifter', '7714', -avdrag));
        if (efter) lista.push({ text: 'Raderna efter', punkt: 'R44–R46', belopp: efter, slag: 'uträknat' });
      } else {
        lista.push({ text: 'Skattemässiga justeringar', belopp: slut - netto(borjan), slag: 'uträknat' });
      }
      lista.push(rad(slut < 0 ? 'Underskott' : 'Överskott', sist, slut, 'summa'));
      if (u.deklaration === 'INK2') {
        lista.push({ text: 'Skatt, 20,6 %', belopp: berakna(slut), slag: 'uträknat' });
        const ink2 = syskon(b, 'INK2')[0];
        const gava = gavan(b, berakna(slut));
        if (gava) {
          lista.push({ text: 'Skattereduktion för gåva', punkt: '1.16', belopp: -gava, slag: 'uträknat', block: ink2.id, kod: '1581' });
        }
        const underlag = ink2 ? tal(hamta(ink2, '7132')) : 0;
        if (underlag) {
          lista.push({ text: 'Särskild löneskatt, 24,26 %', belopp: skattPa(underlag, LONESKATT), slag: 'uträknat' });
        }
      }
      return lista;
    }

    /** Skattereduktionen för gåvorna i 1.16 på INK2. Den blir aldrig större än skatten. */
    function gavan(b, skatt) {
      const ink2 = syskon(b, 'INK2')[0];
      const underlag = ink2 ? Math.max(tal(hamta(ink2, '1581')), 0) : 0;
      return Math.min(skattPa(Math.min(underlag, GAVOTAK), BOLAGSSKATT), skatt);
    }

    /** Resultatet enligt raderna, och om det är bokfört, för den som stämmer av. */
    function resultatet(b) {
      return { raderna: nettot(b, resultatrader(b)).netto, bokfort: bokfortResultat() };
    }

    // ── Avstämningen ────────────────────────────────────────────────────────

    /*
      Det som ska gå ihop. Varje avstämning är { id, block, titel, rader:
      [[text, belopp]], skillnad, lage, text }, där läget är 'ok', 'fel' eller
      'obs' för något som kan vara rätt men bör tittas på.
    */
    function avstamningar({ resultat }) {
      const lista = [];
      for (const b of block) {
        if (!b.def || !RESULTAT[b.namn]) continue;
        const kapitaldelar = b.namn === 'INK4R' ? ['7310', '7311', '7312', '7313'] : [];
        const t = nettot(b, b.def.falt.filter(f => f.sida === 'T'));
        const s = nettot(b, b.def.falt.filter(f => f.sida === 'S' && !kapitaldelar.includes(f.kod)));
        if (!t.nagot && !s.nagot) continue;
        const skillnad = t.netto - s.netto;
        const rad = { id: 'balans', block: b.id, titel: 'Balansräkningen',
          rader: [['Tillgångar', t.netto], ['Eget kapital och skulder', s.netto]], skillnad,
          lage: Math.abs(skillnad) <= AVRUNDNING ? 'ok' : 'fel', text: '' };
        const obokfort = b === bokblock && !resultat.bokfort ? resultat.raderna : 0;
        const orsak = skrivna(b, /[TS]/) || (b === bokblock ? bortraknade('balans') : '');
        if (rad.lage === 'fel' && obokfort && Math.abs(skillnad - obokfort) <= AVRUNDNING) {
          rad.orsak = 'resultat';
          rad.text = 'Skillnaden är årets resultat. Det är inte bokfört på konto 8999 och 2099 än.';
        } else if (rad.lage === 'fel' && orsak) rad.text = orsak;
        else if (rad.lage === 'fel' && b === bokblock && koppling.okopplade.length) {
          rad.text = 'Konton i filen saknar rad på blanketten.';
        }
        lista.push(rad);
      }
      if (bokblock && resultat.bokfort) {
        const r = RESULTAT[bokblock.namn];
        const paRaden = tal(hamta(bokblock, r.plus)) - (r.minus ? tal(hamta(bokblock, r.minus)) : 0);
        const skillnad = paRaden - resultat.raderna;
        lista.push({ id: 'resultat', block: bokblock.id, titel: 'Resultaträkningen',
          rader: [['Raderna tillsammans', resultat.raderna], ['Årets resultat', paRaden]], skillnad,
          lage: Math.abs(skillnad) <= AVRUNDNING ? 'ok' : 'fel',
          text: Math.abs(skillnad) <= AVRUNDNING ? ''
            : skrivna(bokblock, /R/) || bortraknade('resultat')
              || 'Årets resultat på konto 8999 är inte summan av de andra resultatkontona.' });
      }
      lista.push(...skatten(), ...pensionsskatten());
      return lista;
    }

    /* Det användaren själv har ändrat är det första att titta på när något inte
       går ihop: raderna som är skrivna för hand, och kontona som är bortvalda. */
    function skrivna(b, sidor) {
      const rader = b.def.falt.filter(f => sidor.test(f.sida) && !f.forsta && hamta(b, f.kod).eget).map(f => f.punkt);
      return b === bokblock && rader.length ? `Du har själv skrivit ${rader.slice(0, 6).join(', ')}${rader.length > 6 ? ' med flera' : ''}.` : '';
    }

    function bortraknade(slag) {
      const konton = koppling.konton.filter(k => k.grund === 'utanfor' && k.saldo && k.slag === slag).map(k => k.konto);
      return konton.length ? `Du har räknat bort ${konton.length > 1 ? 'kontona' : 'konto'} ${konton.join(', ')}.` : '';
    }

    /* Bokförd skatt mot 20,6 procent av det skattemässiga resultatet. */
    function skatten() {
      const ut2 = [];
      for (const b of block) {
        if (b.namn !== 'INK2S' || !b.def) continue;
        const schema = syskon(b, 'INK2R')[0];
        const over = tal(hamta(b, '7670'));
        const bokford = schema ? tal(hamta(schema, '7528')) : 0;
        if (!hamta(b, '7670').varde && !hamta(b, '7770').varde) continue;
        if (!over && !bokford) continue;
        const skatt = berakna(over);
        const gava = gavan(b, skatt);
        const skillnad = bokford - (skatt - gava);
        ut2.push({ id: 'skatt', block: b.id, titel: 'Skatten',
          rader: [['20,6 % av överskottet', skatt], ...(gava ? [['Skattereduktion för gåva, 1.16', -gava]] : []),
            ['Bokförd skatt, 3.25', bokford]], skillnad,
          lage: Math.abs(skillnad) <= AVRUNDNING ? 'ok' : 'obs',
          text: Math.abs(skillnad) <= AVRUNDNING ? '' : bokford
            ? 'Den bokförda skatten bygger på ett annat resultat än 4.15, eller innehåller skatt '
              + 'för ett annat år.'
            : 'Ingen skatt är bokförd på årets resultat. Den bokförs på konto 8910, med 2512 som motkonto.' });
      }
      return ut2;
    }

    /* Bokförd särskild löneskatt, konto 7530–7539, mot 24,26 procent av
       underlaget i 1.4. */
    function pensionsskatten() {
      const b = bokblock && syskon(bokblock, 'INK2')[0];
      const underlag = b ? tal(hamta(b, '7132')) : 0;
      if (!underlag) return [];
      const bokford = K.kronor(Math.round(koppling.konton.filter(k => /^753/.test(k.konto))
        .reduce((n, k) => n + k.saldo * 100, 0)));
      const skatt = skattPa(underlag, LONESKATT);
      const skillnad = bokford - skatt;
      return [{ id: 'loneskatt', block: b.id, titel: 'Särskild löneskatt',
        rader: [['24,26 % av underlaget i 1.4', skatt], ['Bokfört på konto 753x', bokford]], skillnad,
        lage: Math.abs(skillnad) <= AVRUNDNING ? 'ok' : 'obs',
        text: Math.abs(skillnad) <= AVRUNDNING ? '' : bokford
          ? 'Skatten kan vara bokförd på ett annat underlag, eller avse ett annat år.'
          : 'Ingen särskild löneskatt är bokförd på årets pensionskostnader. Den bokförs på konto 7533, med '
            + '2514 som motkonto.' }];
    }
  }

  /** Bolagsskatten på ett överskott, som först avrundas nedåt till tiotal. */
  function berakna(overskott) {
    return overskott > 0 ? skattPa(Math.floor(overskott / 10) * 10, BOLAGSSKATT) : 0;
  }

  /* Det som står på en blankett utan att någon har fyllt i den. */
  const AV_SIG_SJALVT = new Set(['ar', 'nummer', 'val']);

  /** Är något ifyllt på blanketten, utöver räkenskapsårets datum? */
  function harInnehall(b) {
    return [...b.falt].some(([kod, cell]) => cell.varde !== '' && !/^70(11|12|14)$/.test(kod)
      && (cell.eget || cell.delar.some(d => !AV_SIG_SJALVT.has(d.slag))));
  }

  /**
   * Blocken som de ska stå i filen: bara de fält som är ifyllda, och bara de
   * blanketter som har något annat än datum.
   *
   * @param {Object} resultat - från rakna()
   * @returns {Object[]} för KVOT_SRU.blanketterSru()
   */
  function filblock(resultat) {
    return resultat.block.filter(b => b.def && harInnehall(b)).map(b => {
      const varden = new Map();
      for (const [kod, cell] of b.falt) {
        if (cell.varde !== '') varden.set(kod, cell.varde);
      }
      return { namn: b.namn, period: resultat.period, varden, id: b.id,
        ident: b.egetNummer ? b.ident : null };
    });
  }

  return { rakna, filblock, harInnehall, skatt: berakna, AVRUNDNING, GAVOTAK };
})();

if (typeof module === 'object' && module.exports) module.exports = KVOT_SRU_RAKNA;
