/* ==========================================================================
   sru-arbete.js — arbetet, och allt som kan hända med det

   Ett arbete är en deklaration som håller på att fyllas i: vem och vilket år,
   bokföringen, blanketterna och det som är skrivet på dem.

     { id, deklaration, period, k1, ident, ar, arEget, bok, konton, kontoval,
       forraFil, block: [{ id, namn, ident, egna }], nasta, godtagna,
       leverantor }

   Varje handling tar ett arbete och ger ett nytt. Det gamla ändras aldrig, så
   att ångra är att gå tillbaka till det.
   ========================================================================== */

const KVOT_SRU_ARBETE = (() => {
  'use strict';

  const iNode = typeof KVOT_SRU === 'undefined';
  const S = iNode ? require('./sru.js') : KVOT_SRU;
  const P = iNode ? require('./sru-prova.js') : KVOT_SRU_PROVA;
  const K = iNode ? require('./sru-koppling.js') : KVOT_SRU_KOPPLING;
  const R = iNode ? require('./sru-rakna.js') : KVOT_SRU_RAKNA;
  const D = iNode ? require('./sru-data.js') : KVOT_SRU_DATA;

  /* Uppgifterna om den som skickar filerna. */
  const LEVERANTOR = Object.freeze(['orgnr', 'namn', 'adress', 'postnr', 'postort', 'kontakt', 'email', 'telefon']);

  /* Blanketterna som är med från början. Ett handelsbolag har minst två
     delägare, och varje delägare sin INK4DU. */
  const FORVAL = Object.freeze({
    INK2: ['INK2', 'INK2R', 'INK2S'], INK3: ['INK3R', 'INK3S'],
    INK4: ['INK4R', 'INK4S', 'INK4DU', 'INK4DU'], NE: ['NE'],
  });

  /* Företagsformerna i SIE-filens #FTYP och deklarationen de lämnar. */
  const FORMER = Object.freeze({
    ...Object.fromEntries(['AB', 'BAB', 'FAB', 'OFB', 'SE', 'EK', 'KHF', 'BRF', 'BF', 'SF', 'MB', 'SB', 'SCE',
      'FL', 'BFL'].map(f => [f, 'INK2'])),
    HB: 'INK4', KB: 'INK4', E: 'NE', I: 'INK3', S: 'INK3', TSF: 'INK3',
  });

  const slump = () => Math.random().toString(36).slice(2, 10);

  /**
   * Räkenskapsåret som är vanligast i en period: tolv månader som slutar med
   * periodens sista dag, för P4 kalenderåret.
   */
  function rakenskapsar(period) {
    const del = S.PERIODER.find(p => String(period).endsWith(p.p));
    if (!del) return { fran: '', till: '' };
    const ar = Number(String(period).slice(0, 4));
    if (del.p === 'P4') return { fran: `${ar}-01-01`, till: `${ar}-12-31` };
    const manad = Number(del.till.slice(0, 2)) + 1;
    return { fran: `${ar - 1}-${String(manad).padStart(2, '0')}-01`, till: `${ar}-${del.till}` };
  }

  /** Perioden att börja med: den senaste P4 som det går att testa filer för. */
  function standardperiod(idag) {
    const p4 = D.PERIODER.filter(p => p[0].endsWith('P4'));
    const oppna = p4.filter(p => p[1] <= idag);
    return (oppna[oppna.length - 1] || p4[0])[0];
  }

  const blanka = (blanketter) => blanketter.map((namn, i) => ({ id: `b${i + 1}`, namn, ident: null, egna: {} }));

  /** Ett tomt arbete. */
  function nytt(deklaration, period, id = slump()) {
    const block = blanka(FORVAL[deklaration]);
    return {
      id, deklaration, period, k1: true,
      ident: { orgnr: '', namn: '' },
      ar: rakenskapsar(period), arEget: false,
      bok: null, konton: [], kontoval: {}, forraFil: null,
      block, nasta: block.length + 1, godtagna: {},
      leverantor: { samma: true, ...Object.fromEntries(LEVERANTOR.map(k => [k, ''])) },
    };
  }

  /** Är något skrivet på blanketterna? */
  const harEget = (d) => d.block.some(b => Object.keys(b.egna).length || b.ident);

  /** Är något gjort som är värt att spara? */
  function harInnehall(d) {
    return !!(d.bok || d.forraFil || harEget(d) || d.ident.orgnr.trim() || d.ident.namn.trim()
      || LEVERANTOR.some(k => String(d.leverantor[k] || '').trim()));
  }

  // ── Det som skrivs ────────────────────────────────────────────────────────

  const bytBlock = (d, id, ny) => ({ ...d, block: d.block.map(b => (b.id === id ? ny(b) : b)) });

  const utan = (o, nyckel) => {
    const { [nyckel]: _, ...rest } = o;
    return rest;
  };

  /**
   * Skriv i ett fält. Ett tomt fält som inte har något uträknat värde är inte
   * ifyllt; har det ett är det tömt med flit.
   *
   * @param {string} auto - det uträknade värdet, '' när det inte finns
   */
  function skriv(d, id, kod, text, auto = '') {
    return bytBlock(d, id, b => ({ ...b,
      egna: String(text).trim() === '' && !auto ? utan(b.egna, kod) : { ...b.egna, [kod]: String(text) } }));
  }

  /** Ta bort det skrivna, så att det uträknade gäller igen. */
  const aterstall = (d, id, kod) => bytBlock(d, id, b => ({ ...b, egna: utan(b.egna, kod) }));

  /**
   * När fältet lämnas: ett värde som är detsamma som det uträknade är inget
   * eget värde, och ett som går att läsa skrivs som det visas.
   *
   * @param {Object} cell - fältet ur KVOT_SRU_RAKNA
   */
  function lamna(d, id, kod, cell) {
    const b = d.block.find(x => x.id === id);
    if (!b || !(kod in b.egna) || !cell || cell.fel) return d;
    if (cell.varde && cell.varde === cell.auto) return aterstall(d, id, kod);
    const f = S.faltkod(b.namn, kod, d.period);
    return cell.varde && f ? skriv(d, id, kod, P.visa(f, cell.varde), cell.auto) : d;
  }

  /**
   * Kryssa i eller ur. Ja och Nej på samma fråga utesluter varandra.
   */
  function kryssa(d, id, kod, ja, auto = '') {
    const b = d.block.find(x => x.id === id);
    const f = S.faltkod(b.namn, kod, d.period);
    const ny = skriv(d, id, kod, ja && auto !== 'X' ? 'X' : '', ja ? '' : auto);
    return ja && f && f.par ? aterstall(ny, id, f.par) : ny;
  }

  // ── Blanketterna ──────────────────────────────────────────────────────────

  /** Lägg till en blankett, efter dem av samma sort. */
  function laggTill(d, namn) {
    const ny = { id: `b${d.nasta}`, namn, ident: null, egna: {} };
    const sist = d.block.map(b => b.namn).lastIndexOf(namn);
    const block = [...d.block];
    block.splice(sist < 0 ? block.length : sist + 1, 0, ny);
    return { arbete: { ...d, block, nasta: d.nasta + 1 }, id: ny.id };
  }

  const taBort = (d, id) => ({ ...d, block: d.block.filter(b => b.id !== id) });

  /** Vem blanketten gäller; null är den deklarationen gäller. */
  const medIdent = (d, id, ident) => bytBlock(d, id, b => ({ ...b, ident }));

  /** INK3R: sätt den andra kolumnen till den första där den är tom. */
  function kopieraKolumn(d, r, id, bara = '') {
    const b = r.block.find(x => x.id === id);
    let ny = d;
    for (const f of b.def.falt) {
      if (!f.forsta || (bara && f.forsta !== bara)) continue;
      const [ena, andra] = [r.hamta(b, f.forsta), r.hamta(b, f.kod)];
      if (ena.varde && !andra.varde) ny = skriv(ny, id, f.kod, P.visa(f, ena.varde));
    }
    return ny;
  }

  // ── Deklarationen, perioden och räkenskapsåret ────────────────────────────

  /** Byt deklaration: andra blanketter, samma bokföring och uppgifter. */
  function medDeklaration(d, deklaration) {
    if (deklaration === d.deklaration) return d;
    const block = blanka(FORVAL[deklaration]);
    return { ...d, deklaration, block, nasta: block.length + 1, kontoval: {}, godtagna: {} };
  }

  /** Byt period. Räkenskapsåret följer med så länge ingen har bestämt det. */
  const medPeriod = (d, period) => ({ ...d, period, ar: d.arEget ? d.ar : rakenskapsar(period) });

  /** Skriv räkenskapsårets början eller slut; perioden följer slutet. */
  function medAr(d, falt, text) {
    const s = P.datum(text);
    const ar = { ...d.ar, [falt]: s ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}` : '' };
    const period = falt === 'till' && ar.till ? S.periodFor(ar.till) : '';
    return { ...d, ar, arEget: true, period: period || d.period };
  }

  // ── Bokföringen ───────────────────────────────────────────────────────────

  /** Deklarationen som bokföringen hör till, eller '' när det inte går att veta. */
  function deklarationFor(bok) {
    if (FORMER[bok.ftyp]) return FORMER[bok.ftyp];
    const n = S.nummer(bok.orgnr);
    if (n.slag === 'person' || n.slag === 'samordning' || n.slag === 'dodsbo') return 'NE';
    return { 5: 'INK2', 7: 'INK2', 8: 'INK3', 9: 'INK4' }[(n.id || '')[2]] || (/^NE/.test(bok.kptyp) ? 'NE' : '');
  }

  /** Numret arbetet gäller, med tolv siffror, eller ''. */
  const numret = (d) => S.nummer(d.ident.orgnr || (d.bok || {}).orgnr).id;

  /**
   * Gäller filen något annat än det som är påbörjat?
   *
   * @returns {string} 'annan' för ett annat företag, 'ar' för ett annat år,
   *   '' när den hör dit eller när inget är påbörjat
   */
  function skiljer(d, bok) {
    if (!d.bok && !harEget(d)) return '';
    const nu = numret(d);
    const ny = S.nummer(bok.orgnr).id;
    if (nu && ny && nu !== ny) return 'annan';
    if (bok.ar && d.ar.till && (d.bok || d.arEget) && bok.ar.till !== d.ar.till) return 'ar';
    return '';
  }

  /**
   * Lägg in en bokföring.
   *
   * @param {Object} d
   * @param {Object} bok - från KVOT_SRU_SIE.las()
   * @param {Object[]} konton - från KVOT_SRU_SIE.konton()
   * @param {string} fil - filens namn
   * @param {string} kodning
   */
  function medBok(d, bok, konton, fil, kodning = '') {
    const deklaration = deklarationFor(bok);
    /* Det som är skrivet på blanketterna går före vad filen säger om formen. */
    let ny = deklaration && !harEget(d) ? medDeklaration(d, deklaration) : d;
    if (bok.ar) ny = { ...ny, ar: bok.ar, arEget: true, period: S.periodFor(bok.ar.till) || ny.period };
    const k1 = ny.deklaration === 'NE' ? !bok.kptyp || /^NE/.test(bok.kptyp) : ny.k1;
    const nummer = S.nummer(bok.orgnr);
    return { ...ny, k1, konton, bok: { fil, kodning, program: bok.program, orgnr: nummer.id ? S.visaNummer(nummer.id) : bok.orgnr,
      namn: bok.namn, ar: bok.ar, kptyp: bok.kptyp, varningar: bok.varningar },
    ident: { orgnr: ny.ident.orgnr.trim() || (nummer.id ? S.visaNummer(nummer.id) : ''),
      namn: ny.ident.namn.trim() || bok.namn } };
  }

  const utanBok = (d) => ({ ...d, bok: null, konton: [], kontoval: {}, godtagna: {} });

  /** Flytta ett konto till en annan rad; '' är det BAS säger, '-' ingen rad. */
  function flytta(d, konto, kod) {
    if (!kod) return { ...d, kontoval: utan(d.kontoval, konto) };
    const dek = S.deklaration(d.deklaration);
    const par = kod !== '-' && K.partners(S.blankett(dek.rakenskapsschema, d.period)).get(kod);
    return { ...d, kontoval: { ...d.kontoval, [konto]: par ? par[0] : kod } };
  }

  // ── SRU-filerna ───────────────────────────────────────────────────────────

  /** Deklarationen som flest av blanketterna hör till. */
  function gissaDeklaration(block) {
    const poang = D.DEKLARATIONER.map(d => [block.filter(b => d.blanketter.includes(b.namn)).length, d.id]);
    const [n, id] = poang.reduce((a, b) => (b[0] > a[0] ? b : a));
    if (n) return id;
    return block.some(b => (S.beskrivning(b.namn) || {}).vem === 'fysisk') ? 'NE' : 'INK2';
  }

  /** Blanketten som säger vem en fil gäller: den första av deklarationens egna. */
  const huvudet = (block, deklaration) => block.find(b => S.deklaration(deklaration).blanketter.includes(b.namn)) || block[0];

  /**
   * Har filen en förlust på 3.27 där raderna ger en vinst på 3.26 ska inte båda
   * stå där. En uträknad rad som inte är i filen, och som inte får finnas
   * tillsammans med en som är det, töms: filen gäller tills man ändrar det.
   */
  function utanMotsatta(d, med) {
    let ny = d;
    /* Det som töms på en blankett kan ge en annan summa på nästa. */
    for (let varv = 0; varv < 4; varv++) {
      const fore = ny;
      const r = R.rakna(ny);
      r.block.forEach((b, i) => {
        const iFilen = (kod) => med[i].varden.get(kod);
        for (const [kod, cell] of b.falt) {
          const f = b.def && b.def.avKod.get(kod);
          if (!f || cell.eget || !cell.varde || iFilen(kod)) continue;
          if (P.bryter(f, iFilen).some(x => x.slag === 'uteslut')) ny = skriv(ny, b.id, kod, '', cell.auto);
        }
      });
      if (ny === fore) break;
    }
    return ny;
  }

  /**
   * Öppna en BLANKETTER.SRU för att fortsätta på den.
   *
   * @param {Object[]} block - från KVOT_SRU.lasBlanketterSru()
   * @returns {{arbete: Object, utanfor: string[]}} utanfor är blanketter som
   *   inte kom med för att de gäller en annan period
   */
  function oppnaBlanketter(block) {
    const deklaration = gissaDeklaration(block);
    const huvud = huvudet(block, deklaration);
    const med = block.filter(b => b.period === huvud.period);
    let d = nytt(deklaration, huvud.period);
    d.ident = { orgnr: S.visaNummer(S.identitet(huvud.orgnr)), namn: huvud.vem };
    d.k1 = !med.some(b => b.namn === 'NE' && b.varden.get('7023'));
    const visa = (b, kod, varde) => {
      const f = S.faltkod(b.namn, kod, b.period);
      return f ? P.visa(f, varde) : varde;
    };
    d.block = med.map((b, i) => ({ id: `b${i + 1}`, namn: b.namn,
      ident: S.identitet(b.orgnr) === S.identitet(huvud.orgnr) ? null
        : { orgnr: S.visaNummer(S.identitet(b.orgnr)), namn: b.vem },
      egna: Object.fromEntries([...b.varden].map(([kod, varde]) => [kod, visa(b, kod, varde)])) }));
    d.nasta = d.block.length + 1;
    const datum = med.map(b => [b.varden.get('7011'), b.varden.get('7012')]).find(([a, b]) => P.datum(a) && P.datum(b));
    if (datum) {
      d = medAr(medAr(d, 'fran', datum[0]), 'till', datum[1]);
      d.period = huvud.period;
    }
    /* Det som sidan ändå räknar fram ska den räkna fram, så att en summa följer
       med när en rad ändras. */
    const r = R.rakna(d);
    for (const b of r.block) {
      for (const [kod, cell] of b.falt) {
        if (cell.eget && cell.auto && cell.varde === cell.auto) d = aterstall(d, b.id, kod);
      }
    }
    d = utanMotsatta(d, med);
    const andra = block.filter(b => b.period !== huvud.period);
    return { arbete: d, utanfor: andra.map(b => `${b.namn} för ${b.period}`) };
  }

  /**
   * Lägg till förra årets fil, för jämförelse och det som förs vidare. Den som
   * filen gäller är den som deklarationen avser, om inget nummer är skrivet.
   */
  function medForra(d, block, fil) {
    const { orgnr, vem } = huvudet(block, d.deklaration) || {};
    const id = S.nummer(orgnr).id;
    return { ...d, forraFil: { fil, block }, ident: d.ident.orgnr.trim() || !id ? d.ident
      : { orgnr: S.visaNummer(id), namn: d.ident.namn.trim() || vem } };
  }

  // ── Från ett år till nästa ────────────────────────────────────────────────

  /**
   * Är ett arbete samma företags deklaration för räkenskapsåret närmast före,
   * med något på blanketterna? Ett personnummer sparas inte, och då är det
   * namnet som avgör.
   */
  function arForegangare(d, gammalt) {
    const namnet = (x) => (x.ident.namn || (x.bok || {}).namn || '').trim().toLowerCase();
    const [nu, da] = [numret(d), numret(gammalt)];
    return gammalt.deklaration === d.deklaration && !!(gammalt.bok || harEget(gammalt))
      && Date.parse(d.ar.fran) - Date.parse(gammalt.ar.till) === 24 * 3600 * 1000
      && (nu && da ? nu === da : !!namnet(d) && namnet(d) === namnet(gammalt));
  }

  /**
   * Ta med förra årets arbete: beloppen på dess blanketter blir förra årets,
   * raderna som valdes för kontona gäller också i år, och den som skickar är
   * densamma. Det som redan är valt eller skrivet i år står kvar.
   *
   * Säger inte bokföringen om årsbokslutet är förenklat gäller också det som
   * valdes förra året: det avgör vilken rad flera konton hör till.
   *
   * @returns {{arbete: Object, med: string[]}} med är vad som följde med, i ord
   */
  function medForraArbetet(d, gammalt) {
    /* `egen` i stället för numret: det kan vara ett som ännu inte är skrivet. */
    const block = R.filblock(R.rakna(underlag(gammalt, ''))).map(b => ({ namn: b.namn, period: b.period, varden: b.varden,
      ...(b.ident ? { orgnr: b.ident.orgnr, vem: b.ident.namn } : { orgnr: '', vem: d.ident.namn, egen: true }) }));
    const kontona = d.konton.filter(k => k.saldo && k.konto in gammalt.kontoval && !(k.konto in d.kontoval)).length;
    const uppgifter = LEVERANTOR.some(k => gammalt.leverantor[k]) && !LEVERANTOR.some(k => d.leverantor[k]);
    const k1 = d.deklaration === 'NE' && !(d.bok || {}).kptyp ? gammalt.k1 : d.k1;
    return {
      arbete: { ...d, k1, forraFil: block.length ? { fil: 'Arbetet på den här sidan', block } : d.forraFil,
        kontoval: { ...gammalt.kontoval, ...d.kontoval }, leverantor: uppgifter ? gammalt.leverantor : d.leverantor },
      med: [block.length ? 'beloppen' : '', kontona ? (kontona === 1 ? 'raden du valde för ett konto' : `raderna du valde för ${kontona} konton`) : '',
        uppgifter ? 'uppgifterna om den som skickar' : '', k1 !== d.k1 ? `att årsbokslutet ${k1 ? '' : 'inte '}är förenklat` : ''].filter(Boolean),
    };
  }

  /** Uppgifterna om den som skickar, ur en INFO.SRU. */
  function medInfo(d, info) {
    const samma = !!S.nummer(info.orgnr).id && S.identitet(info.orgnr) === S.identitet(d.ident.orgnr);
    return { ...d, leverantor: { ...Object.fromEntries(LEVERANTOR.map(k => [k, info[k] || ''])), samma,
      orgnr: S.nummer(info.orgnr).id ? S.visaNummer(S.identitet(info.orgnr)) : info.orgnr || '' } };
  }

  // ── Till uträkningen ──────────────────────────────────────────────────────

  /** Underlaget som KVOT_SRU_RAKNA och KVOT_SRU_KONTROLL vill ha det. */
  function underlag(d, idag) {
    const l = d.leverantor;
    return { ...d, leverantor: l.samma ? { ...l, orgnr: d.ident.orgnr, namn: d.ident.namn } : l, idag };
  }

  return { LEVERANTOR, nytt, rakenskapsar, standardperiod, harEget, harInnehall, skriv, aterstall, lamna, kryssa,
    laggTill, taBort, medIdent, kopieraKolumn, medDeklaration, medPeriod, medAr, deklarationFor, skiljer, medBok, utanBok,
    flytta, oppnaBlanketter, medForra, arForegangare, medForraArbetet, medInfo, underlag };
})();

if (typeof module === 'object' && module.exports) module.exports = KVOT_SRU_ARBETE;
