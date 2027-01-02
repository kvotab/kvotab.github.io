/* ==========================================================================
   sru-utkast.js — hur arbetet sparas

   En deklaration skrivs sällan i ett svep. Arbetet ligger kvar i webbläsaren
   medan man skriver, och kan läggas i en fil att flytta mellan datorer. Varje
   arbete har sin egen plats, så att den som har två företag öppna i var sin
   flik inte skriver över det ena med det andra.

   Personnummer sparas aldrig i webbläsaren, var de än står: i fälten för den
   deklarationen avser, den som skickar och delägarna, eller mitt i en text, ett
   kontonamn eller namnet på en fil. I utkastet som fil följer allt med: den
   lägger man själv någonstans, och där står det att numren är med.

   Ett utkast ur en fil är text någon annan kan ha skrivit. Därför prövas
   varje del när det packas upp, och det som inte har rätt form lämnas.
   ========================================================================== */

const KVOT_SRU_UTKAST = (() => {
  'use strict';

  const iNode = typeof KVOT_SRU === 'undefined';
  const S = iNode ? require('./sru.js') : KVOT_SRU;
  const P = iNode ? require('./sru-prova.js') : KVOT_SRU_PROVA;
  const A = iNode ? require('./sru-arbete.js') : KVOT_SRU_ARBETE;

  const PLATS = 'kvot-sru-utkast:';
  const SLAG = 'kvot-inkomstdeklaration';
  const VERSION = 1;
  /* Så många arbeten ligger kvar. När ett till kommer får det äldsta ge plats. */
  const MANGA = 10;

  const { LEVERANTOR } = A;

  // ── Personnumren ──────────────────────────────────────────────────────────

  /* Som det skrivs, och som momsregistreringsnummer: SE, tio siffror och 01. */
  const MONSTER = /(?<!\d)(?:SE\d{10}01|(?:18|19|20)?\d{6}[-+ ]?\d{4})(?!\d)/gi;
  const arPerson = (text) => {
    const n = S.nummer(text);
    return !!n.id && (n.slag === 'person' || n.slag === 'samordning' || n.slag === 'dodsbo');
  };

  /** Ett nummerfält utan personnummer: organisationsnumret, eller tomt. */
  const utanNummer = (text) => (S.nummer(text).slag === 'org' ? String(text) : '');

  /* I en löpande text byts bara det som är ett personnummer, med en
     kontrollsiffra som stämmer: tio siffror i rad kan vara så mycket annat. */
  const utanText = (text) => String(text).replace(MONSTER,
    t => (arPerson(t) && !S.nummer(t).fel ? '(personnummer)' : t));

  /** Allt i ett objekt: varje text, och fälten som heter orgnr. */
  function utanAllt(v) {
    if (typeof v === 'string') return utanText(v);
    if (Array.isArray(v)) return v.map(utanAllt);
    if (!v || typeof v !== 'object') return v;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'orgnr' ? utanNummer(x) : utanAllt(x)]));
  }

  /** Det som står på en blankett. Ett belopp kan råka se ut som ett nummer. */
  function utanVarden(namn, period, varden) {
    return Object.fromEntries(Object.entries(varden).map(([kod, text]) => {
      const f = S.faltkod(namn, kod, period);
      if (f && /^Orgnr/.test(f.typ)) return [kod, utanNummer(text)];
      return [kod, f && P.arTal(f) && P.tolka(f, text).tal !== null ? text : utanText(text)];
    }).filter(([kod, text]) => text !== '' || varden[kod] === ''));
  }

  function utanPersonnummer(p) {
    const { block, forraFil, ...resten } = p;
    /* Numret på förra årets blankett går bort, men inte att den gällde samma
       person: annars går den inte att känna igen när numret är skrivet igen. */
    const egen = (b) => (arPerson(b.orgnr) && S.identitet(b.orgnr) === S.identitet(p.ident.orgnr) ? { egen: true } : {});
    return {
      ...utanAllt(resten),
      block: block.map(({ egna, ...b }) => ({ ...utanAllt(b), egna: utanVarden(b.namn, p.period, egna) })),
      forraFil: forraFil && { fil: utanText(forraFil.fil), block: forraFil.block.map(({ varden, ...b }) => ({
        ...utanAllt(b), ...egen(b), varden: utanVarden(b.namn, b.period, varden) })) },
    };
  }

  // ── Packa och packa upp ───────────────────────────────────────────────────

  /**
   * Arbetet som ett vanligt objekt, för JSON.
   *
   * @param {Object} d - arbetet
   * @param {boolean} medNummer - med personnummer; sant bara för en fil
   */
  function packa(d, medNummer) {
    const p = {
      slag: SLAG, version: VERSION, id: d.id, sparat: new Date().toISOString(),
      deklaration: d.deklaration, period: d.period, k1: !!d.k1,
      ident: d.ident, ar: d.ar, arEget: !!d.arEget,
      bok: d.bok, konton: d.konton, kontoval: d.kontoval,
      forraFil: d.forraFil ? { fil: d.forraFil.fil, block: d.forraFil.block.map(b => ({ ...b,
        varden: Object.fromEntries(b.varden) })) } : null,
      block: d.block, nasta: d.nasta, godtagna: d.godtagna, leverantor: d.leverantor,
    };
    return medNummer ? { ...p, medNummer: true } : utanPersonnummer(p);
  }

  const text = (v, max = 4000) => (typeof v === 'string' ? v.slice(0, max) : typeof v === 'number' ? String(v) : '');
  const tal = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  const lista = (v, max = 20000) => (Array.isArray(v) ? v.slice(0, max) : []);
  const objekt = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const karta = (v, nyckel, varde) => Object.fromEntries(Object.entries(objekt(v))
    .filter(([k]) => nyckel.test(k)).map(([k, x]) => [k, varde(x)]));
  const datum = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
  const KONTO = /^\d{1,10}$/;
  const KOD = /^\d{2,4}$/;
  const PERIOD = /^\d{4}P[1-4]$/;
  const ID = /^[a-z0-9]{1,16}$/;
  const vem = (v) => (v && typeof v === 'object' ? { orgnr: text(v.orgnr, 40), namn: text(v.namn, 250) } : null);
  const ar = (v) => ({ fran: datum(objekt(v).fran), till: datum(objekt(v).till) });

  /**
   * Arbetet ur det packade objektet. Kastar ett fel med ett besked till
   * användaren när det inte är ett utkast.
   */
  function packaUpp(ut) {
    const p = objekt(ut);
    if (p.slag !== SLAG) throw new Error('Filen är inte ett utkast från den här sidan.');
    if (p.version !== VERSION) {
      throw new Error('Utkastet är sparat med en nyare version av sidan. Ladda om sidan och försök igen.');
    }
    if (!S.deklaration(p.deklaration) || !PERIOD.test(p.period)) {
      throw new Error('Utkastet går inte att läsa: deklarationen eller perioden saknas.');
    }
    const block = lista(p.block, 500).map(objekt).filter(b => /^[A-Z0-9]{1,10}$/.test(b.namn))
      .map((b, i) => ({ id: `b${i + 1}`, namn: b.namn, ident: vem(b.ident), egna: karta(b.egna, KOD, x => text(x, 20000)) }));
    const bok = p.bok ? objekt(p.bok) : null;
    const forra = lista(objekt(p.forraFil).block, 500).map(objekt)
      .filter(b => /^[A-Z0-9]{1,10}$/.test(b.namn) && PERIOD.test(b.period))
      .map(b => ({ namn: b.namn, period: b.period, orgnr: text(b.orgnr, 40), vem: text(b.vem, 250), ...(b.egen ? { egen: true } : {}),
        varden: new Map(Object.entries(karta(b.varden, KOD, x => text(x, 20000)))) }));
    return {
      id: ID.test(p.id) ? p.id : A.nytt(p.deklaration, p.period).id,
      deklaration: p.deklaration, period: p.period, k1: !!p.k1,
      ident: vem(p.ident) || { orgnr: '', namn: '' },
      ar: ar(p.ar), arEget: !!p.arEget,
      bok: bok && { fil: text(bok.fil, 250), kodning: text(bok.kodning, 20), program: text(bok.program, 250),
        orgnr: text(bok.orgnr, 40), namn: text(bok.namn, 250), ar: bok.ar ? ar(bok.ar) : null,
        kptyp: text(bok.kptyp, 40), varningar: lista(bok.varningar, 20).map(v => text(v, 500)) },
      konton: lista(p.konton).map(objekt).filter(k => KONTO.test(k.konto)).map(k => ({
        konto: k.konto, namn: text(k.namn, 250), slag: k.slag === 'resultat' ? 'resultat' : 'balans',
        saldo: tal(k.saldo), forra: tal(k.forra), sru: lista(k.sru, 10).filter(x => /^\d{4}$/.test(x)) })),
      kontoval: Object.fromEntries(Object.entries(objekt(p.kontoval))
        .filter(([k, v]) => KONTO.test(k) && (v === '-' || KOD.test(v)))),
      forraFil: forra.length ? { fil: text(p.forraFil.fil, 250), block: forra } : null,
      block, nasta: block.length + 1,
      godtagna: karta(p.godtagna, /^[\w:]{1,60}$/, Boolean),
      leverantor: { samma: objekt(p.leverantor).samma !== false,
        ...Object.fromEntries(LEVERANTOR.map(k => [k, text(objekt(p.leverantor)[k], 250)])) },
    };
  }

  // ── Webbläsarens lagring ──────────────────────────────────────────────────

  /* localStorage kastar i en del privata lägen, och när det är fullt. */

  /* När det som ligger på en plats sparades, enligt den här fliken: när den
     senast skrev eller läste det. Stämmer det inte har en annan flik varit där. */
  const sedda = new Map();
  const nar = (text) => { try { return JSON.parse(text).sparat; } catch { return undefined; } };

  /** Är platsen tom, eller som den här fliken lämnade den? */
  function orord(id) {
    const ligger = localStorage.getItem(PLATS + id);
    return ligger === null || nar(ligger) === sedda.get(id);
  }

  /** Den här fliken har det som ligger på platsen framme. */
  const laser = (p) => sedda.set(p.id, p.sparat);

  /**
   * Spara arbetet på sin plats.
   *
   * @param {Object} d - arbetet
   * @param {Object} [val] - { behall: id } för ett arbete som inte får ge plats,
   *   { undan } som kallas med det som fick göra det: { id, kvar } för
   *   laggTillbaka(), och det packade arbetet som p
   * @returns {string} 'sparat', 'tomt' när det inte finns något att spara,
   *   'nej' när webbläsaren inte tillåter det, och 'annan' när en annan flik har
   *   sparat något på platsen som den här inte har läst: då är inget gjort
   */
  function spara(d, { behall = '', undan = () => {} } = {}) {
    try {
      if (!orord(d.id)) return 'annan';
      if (!A.harInnehall(d)) { localStorage.removeItem(PLATS + d.id); return 'tomt'; }
      const nytt = localStorage.getItem(PLATS + d.id) === null;
      const p = packa(d, false);
      localStorage.setItem(PLATS + d.id, JSON.stringify(p));
      laser(p);
      const alla = nytt ? sparade() : [];
      if (alla.length > MANGA) {
        const aldst = alla.filter(x => x.id !== d.id && x.id !== behall).pop();
        undan({ id: aldst.id, kvar: slang(aldst.id), p: aldst });
      }
      return 'sparat';
    } catch {
      return 'nej';
    }
  }

  /** Ligger arbetet i webbläsaren, i den här flikens lydelse eller en annans? */
  function finns(id) {
    try { return localStorage.getItem(PLATS + id) !== null; } catch { return false; }
  }

  /** De sparade arbetena, packade, det senaste först. */
  function sparade() {
    try {
      const ut = [];
      for (let i = 0; i < localStorage.length; i++) {
        const plats = localStorage.key(i);
        if (!plats.startsWith(PLATS)) continue;
        try {
          const p = JSON.parse(localStorage.getItem(plats));
          if (p && p.slag === SLAG && p.version === VERSION && PLATS + p.id === plats) ut.push(p);
        } catch { /* skadat: visas inte */ }
      }
      return ut.sort((a, b) => (a.sparat < b.sparat ? 1 : -1));
    } catch {
      return [];
    }
  }

  const innehallet = (d) => JSON.stringify({ ...packa(d, false), sparat: '' });

  /**
   * Arbetet ur en fil, färdigt att sparas. Ligger ett annat innehåll redan på
   * dess plats, som när man har arbetat vidare sedan filen sparades, får det
   * en egen. Då finns båda kvar.
   */
  function fristaende(d) {
    const kvar = sparade().find(p => p.id === d.id);
    if (kvar && innehallet(packaUpp(kvar)) !== innehallet(d)) return { ...d, id: A.nytt(d.deklaration, d.period).id };
    if (kvar) laser(kvar);
    return d;
  }

  /** Släng ett arbete. Det som låg där ges tillbaka, för den som ångrar sig. */
  function slang(id) {
    try {
      const kvar = localStorage.getItem(PLATS + id);
      localStorage.removeItem(PLATS + id);
      return kvar;
    } catch {
      return null;   /* ingen lagring: då finns inget att slänga */
    }
  }

  /** Släng arbetet om ingen annan flik har sparat något i det. */
  function slangEget(id) {
    try { if (orord(id)) slang(id); } catch { /* ingen lagring */ }
  }

  function laggTillbaka(id, kvar) {
    try { localStorage.setItem(PLATS + id, kvar); } catch { /* det gick att slänga, så det händer inte */ }
  }

  /* Vilket arbete den här fliken har framme, och vilken blankett. Det följer
     fliken och inte webbläsaren: laddas sidan om fortsätter den där den var. */
  const OPPET = 'kvot-sru-oppet';

  function minns(id, flik) {
    try { sessionStorage.setItem(OPPET, JSON.stringify([id, flik])); } catch { /* utan lagring börjar sidan om */ }
  }

  /** Det sparade arbetet som fliken hade framme: { utkast, flik }, eller null. */
  function framme() {
    try {
      const [id, flik] = JSON.parse(sessionStorage.getItem(OPPET)) || [];
      const utkast = sparade().find(p => p.id === id);
      return utkast ? { utkast, flik: Number.isInteger(flik) ? flik : 0 } : null;
    } catch {
      return null;
    }
  }

  return { packa, packaUpp, spara, sparade, finns, laser, fristaende, slang, slangEget, laggTillbaka, minns, framme, PLATS };
})();

if (typeof module === 'object' && module.exports) module.exports = KVOT_SRU_UTKAST;
