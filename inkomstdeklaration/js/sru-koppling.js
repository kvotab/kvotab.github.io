/* ==========================================================================
   sru-koppling.js — från bokföringens konton till blankettens fältkoder

   BAS kopplingstabell säger vilken rad varje konto hör till. För de flesta
   konton är det en rad. För resten är det två, av två olika slag:

     Ett par med plus och minus förtryckt. 3.2 har en rad för en ökning och en
     för en minskning, 3.26 är en vinst och 3.27 en förlust. Kontona i paret
     räknas ihop, och summans tecken avgör vilken av raderna som får beloppet.
     Det hamnar på den ena, aldrig på båda.

     Ett val. Konto 4010 kan vara råvaror (3.5) eller handelsvaror (3.6), och
     tabellen lämnar åt företaget att veta vilket. Då gäller, i tur och
     ordning: användarens eget val, fältkoden i SIE-filen, vad kontonamnet
     säger, och sist den rad som står först.

   Fältkoden i SIE-filen (#SRU) avgör bara där BAS inte gör det: i ett val, och
   för ett konto som BAS inte har. Den kan vara ett medvetet eget val, men lika
   gärna en kod från en äldre blankett, där samma nummer var en annan rad. När
   den säger något annat än BAS står det i `avviker`, så att det syns.

   Tecknen: SIE är debetpositivt, blanketten positiv i radens egen riktning. En
   tillgång är positiv i debet, en skuld och en intäkt i kredit, en kostnad i
   debet eftersom minustecknet står förtryckt. Konto 8990–8999 är tvärtom mot
   andra resultatkonton: där bokas en vinst i debet.
   ========================================================================== */

const KVOT_SRU_KOPPLING = (() => {
  'use strict';

  const iNode = typeof KVOT_SRU === 'undefined';
  const S = iNode ? require('./sru.js') : KVOT_SRU;
  const D = iNode ? require('./sru-data.js') : KVOT_SRU_DATA;

  /* Raderna för vinst och förlust har var sin punkt på blanketten men är ett
     par ändå. */
  const RESULTATPAR = Object.freeze([['7450', '7550'], ['8663', '8763'], ['7312', '7313']]);

  /** BAS-tabellen för en deklaration. k1 gäller NE: förenklat årsbokslut. */
  function tabell(deklarationId, k1) {
    const d = S.deklaration(deklarationId);
    if (!d) return [];
    return D.BAS[d.bas === 'NE' && k1 ? 'NE_K1' : d.bas] || [];
  }

  /**
   * Fältkoderna BAS ger ett konto, ingen, en eller två.
   *
   * @param {string|number} konto - ett underkonto, 19301, följer sitt konto
   * @param {Array[]} tab - [[från, till, kod, …], …] utan överlapp
   * @returns {string[]}
   */
  function kopplingarFor(konto, tab) {
    const m = /^(\d{4})\d*$/.exec(String(konto).trim());
    if (!m) return [];
    const nummer = Number(m[1]);
    let a = 0;
    let b = tab.length - 1;
    while (a <= b) {
      const mitt = (a + b) >> 1;
      if (nummer < tab[mitt][0]) b = mitt - 1;
      else if (nummer > tab[mitt][1]) a = mitt + 1;
      else return tab[mitt].slice(2);
    }
    return [];
  }

  const arResultatkonto = (konto) => /^899/.test(konto);

  /** Saldot i radens egen riktning, i samma enhet som det kom i. */
  function belopp(rad, saldo, falt) {
    if (falt.sida === 'T') return saldo;
    const kredit = arResultatkonto(rad.konto) ? saldo : -saldo;
    return falt.tecken === '-' ? -kredit : kredit;
  }

  /* Hela kronor. Halvor avrundas uppåt i storlek, för ett minusbelopp som för
     ett plusbelopp. */
  const kronor = (ore) => Math.sign(ore) * Math.round(Math.abs(ore) / 100) || 0;

  /* Vad ett kontonamn säger när BAS lämnar valet öppet, eller — för
     föreningarnas tre rader 6.1 till 6.3 — inte har några konton alls. */
  const NAMN = Object.freeze({
    INK2: [['7512', /handelsvar|vidareförsälj/i, ['7511', '7512']]],
    INK4: [['7512', /handelsvar|vidareförsälj/i, ['7511', '7512']]],
    NE: [['7401', /momsfri|ej moms|utan moms|skattefri/i, ['7400', '7401']],
      ['7504', /byggnad|markanläggning/i, ['7504', '7505']],
      ['7505', /maskin|inventari|immateriell|goodwill/i, ['7504', '7505']]],
    INK3: [['8650', /medlemsavgift/i, ['8653', '8654']], ['8651', /serviceavgift/i, ['8653', '8654']],
      ['8652', /gåv|gåvor|bidrag|donation/i, ['8653', '8654']]],
  });

  /* Raden som gäller när inget annat avgör ett val: den första av de två,
     utom för avskrivningar, som oftast är på maskiner och inventarier (7505).
     BAS tabell för förenklat årsbokslut lägger vinst vid avyttring (3970) och
     erhållna bidrag (3980) på R2, momsfria intäkter. Kontona betyder detsamma
     i den vanliga kontoplanen, där tabellen lämnar valet öppet. */
  const forval = (konto, koder) => {
    if (koder.includes('7401') && /^39[78]/.test(konto)) return '7401';
    return koder.includes('7505') ? '7505' : koder[0];
  };

  /* Rader som är summor av andra rader och inte tar emot några konton: det
     utgående kapitalet på INK4R och det justerade resultatet på INK3R. */
  const SUMMARADER = new Set(['7314', '8685', '8785']);

  /**
   * Räkna om kontona till fältkoder.
   *
   * @param {Object[]} rader - ur KVOT_SRU_SIE.konton()
   * @param {Object} val - { deklaration, period, k1, kontoval }, där kontoval är
   *   konto -> fältkod för de konton användaren flyttat, och '-' för ett konto
   *   som ska räknas bort
   * @returns {{varden: Map, konton: Object[], okopplade: Object[]}}
   *   varden är fältkod -> { belopp, forra, konton }, i hela kronor. konton är
   *   raderna med { koder, grund, bas, kod, belopp, avviker }. grund är 'bas',
   *   'eget', 'fil', 'namn', 'forval', 'utanfor' för ett konto som användaren
   *   räknat bort, 'intern' för kontoklass 9 och '' för ett konto som inte
   *   hör till någon rad.
   */
  function koppla(rader, val) {
    const d = S.deklaration(val.deklaration);
    const schema = d && S.blankett(d.rakenskapsschema, val.period);
    const tom = { varden: new Map(), konton: [], okopplade: [] };
    if (!schema) return tom;
    const tab = tabell(val.deklaration, val.k1);
    const kontoval = val.kontoval || {};
    const parFor = partners(schema);

    /* Raderna ett konto får stå på: balanskonton i balansräkningen och
       resultatkonton i resultaträkningen. */
    const duger = (rad, kod) => {
      const f = schema.avKod.get(kod);
      if (!f || f.forsta || SUMMARADER.has(kod)) return false;
      return rad.slag === 'balans' ? f.sida === 'T' || f.sida === 'S' : f.sida === 'R';
    };

    const konton = rader.map(rad => {
      const bas = kopplingarFor(rad.konto, tab).filter(k => duger(rad, k));
      const ut = { ...rad, bas, koder: [], grund: '', avviker: '' };
      const eget = kontoval[rad.konto];
      if (eget === '-') { ut.grund = 'utanfor'; return ut; }
      if (eget && duger(rad, eget)) {
        ut.koder = parFor.get(eget) || [eget];
        ut.grund = 'eget';
        return ut;
      }
      const ettVal = bas.length === 2
        && schema.avKod.get(bas[0]).tecken === schema.avKod.get(bas[1]).tecken;
      const iFilen = (rad.sru || []).filter(k => duger(rad, k));
      const filens = iFilen.find(k => bas.includes(k)) || iFilen[0] || '';
      if (filens && (!bas.length || (ettVal && bas.includes(filens)))) {
        ut.koder = parFor.get(filens) || [filens];
        ut.grund = 'fil';
        return ut;
      }
      if (filens && !bas.includes(filens)) ut.avviker = filens;
      for (const [kod, uttryck, galler] of NAMN[val.deklaration] || []) {
        if (!galler.some(k => bas.includes(k)) || (bas.length > 1 && !bas.includes(kod))) continue;
        if (val.deklaration !== 'INK3' && !ettVal) continue;
        if (uttryck.test(rad.namn)) { ut.koder = [kod]; ut.grund = 'namn'; return ut; }
      }
      if (ettVal) {
        ut.koder = [forval(rad.konto, bas)];
        ut.grund = 'forval';
        return ut;
      }
      ut.koder = bas;
      /* Kontoklass 9 är företagets interna redovisning och hör inte till
         bokslutet. */
      ut.grund = bas.length ? 'bas' : /^9/.test(rad.konto) ? 'intern' : '';
      return ut;
    });

    /* Summorna i öre, så att avrundningen görs en gång per rad. */
    const summa = new Map();
    const lagg = (kod, falt, ore, konto) => {
      if (!summa.has(kod)) summa.set(kod, { saldo: 0, forra: 0, konton: [] });
      const s = summa.get(kod);
      s[falt] += ore;
      if (konto && !s.konton.includes(konto)) s.konton.push(konto);
    };
    const ore = (tal) => Math.round((Number(tal) || 0) * 100);
    const par = new Map();
    for (const rad of konton) {
      if (!rad.koder.length) continue;
      if (rad.koder.length === 1) {
        const f = schema.avKod.get(rad.koder[0]);
        rad.kod = f.kod;
        rad.belopp = kronor(belopp(rad, ore(rad.saldo), f));
        lagg(f.kod, 'saldo', belopp(rad, ore(rad.saldo), f), rad);
        lagg(f.kod, 'forra', belopp(rad, ore(rad.forra), f), rad);
        continue;
      }
      /* I NE prövas varje konto för sig: en ränteintäkt och en räntekostnad
         ska inte kvittas mot varandra för att de delar intervall. */
      const nyckel = rad.koder.join('/') + (val.deklaration === 'NE' ? rad.konto : '');
      if (!par.has(nyckel)) par.set(nyckel, []);
      par.get(nyckel).push(rad);
    }
    for (const medlemmar of par.values()) {
      const falten = medlemmar[0].koder.map(k => schema.avKod.get(k));
      const plus = falten.find(f => f.tecken !== '-');
      const minus = falten.find(f => f.tecken === '-');
      for (const ar of ['saldo', 'forra']) {
        const netto = medlemmar.reduce((n, rad) => n + belopp(rad, ore(rad[ar]), plus), 0);
        const f = netto >= 0 ? plus : minus;
        for (const rad of medlemmar) {
          const b = belopp(rad, ore(rad[ar]), f);
          if (ar === 'saldo') { rad.kod = f.kod; rad.belopp = kronor(b); }
          if (b) lagg(f.kod, ar, b, rad);
        }
      }
    }

    const varden = new Map();
    for (const f of schema.falt) {
      const s = summa.get(f.kod);
      if (!s) continue;
      const rad = { belopp: kronor(s.saldo), forra: kronor(s.forra),
        konton: s.konton.filter(k => k.saldo && k.kod === f.kod) };
      if (rad.belopp || rad.forra || rad.konton.length) varden.set(f.kod, rad);
    }
    return { varden, konton, okopplade: konton.filter(k => !k.koder.length && k.saldo && !k.grund) };
  }

  /** Fältkod -> [plus, minus] för de rader som är två halvor av samma punkt. */
  function partners(schema) {
    const ut = new Map();
    const satt = (a, b) => {
      const plus = a.tecken === '-' ? b : a;
      const minus = plus === a ? b : a;
      ut.set(a.kod, [plus.kod, minus.kod]);
      ut.set(b.kod, [plus.kod, minus.kod]);
    };
    /* INK3R har den andra kolumnen insprängd mellan plus och minus, så den
       läggs undan innan grannarna jämförs. */
    const egna = schema.falt.filter(f => !f.forsta && f.sida === 'R');
    for (let i = 1; i < egna.length; i++) {
      const [a, b] = [egna[i - 1], egna[i]];
      if (a.punkt === b.punkt && a.tecken !== b.tecken) satt(a, b);
    }
    for (const [p, m] of RESULTATPAR) {
      if (schema.avKod.has(p) && schema.avKod.has(m)) satt(schema.avKod.get(p), schema.avKod.get(m));
    }
    return ut;
  }

  /**
   * Raderna ett konto kan flyttas till, för en väljare.
   *
   * @param {string} slag - 'balans' eller 'resultat'
   * @param {Object} val - { deklaration, period }
   * @returns {Object[]} { rubrik, rader: [{ kod, punkt, text }] }
   */
  function alternativ(slag, val) {
    const d = S.deklaration(val.deklaration);
    const schema = d && S.blankett(d.rakenskapsschema, val.period);
    if (!schema) return [];
    const parFor = partners(schema);
    const ut = [];
    let rubrik = '';
    for (const f of schema.falt) {
      if (f.rubrik) rubrik = f.rubrik.split(' / ').pop();
      const ratt = slag === 'balans' ? f.sida === 'T' || f.sida === 'S' : f.sida === 'R';
      if (!ratt || f.forsta || SUMMARADER.has(f.kod)) continue;
      const halva = parFor.get(f.kod);
      if (halva && halva[1] === f.kod) continue;
      if (!ut.length || ut[ut.length - 1].rubrik !== rubrik) ut.push({ rubrik, rader: [] });
      ut[ut.length - 1].rader.push({ kod: f.kod, punkt: f.punkt, text: f.text });
    }
    return ut;
  }

  return { tabell, koppla, partners, alternativ, kronor };
})();

if (typeof module === 'object' && module.exports) module.exports = KVOT_SRU_KOPPLING;
