/* ==========================================================================
   sru-exempel.js — en påhittad bokföring att prova sidan med

   En för varje deklaration: ett aktiebolag, en förening, ett handelsbolag och
   en enskild firma. Företagen och siffrorna är påhittade, numren ligger utanför
   dem som delas ut, och personnumret är det Skatteverket själv räknar på i sin
   broschyr om personnummer.

   Bokföringen skrivs som en SIE-fil för det räkenskapsår som hör till vald
   beskattningsperiod, så att exemplet går samma väg genom sidan som en riktig
   fil. Resultatet, skatten och banksaldot räknas fram, så att året är avslutat
   och balansräkningen går ihop vilket år det än är.
   ========================================================================== */

const KVOT_SRU_EXEMPEL = (() => {
  'use strict';

  const iNode = typeof KVOT_SRU === 'undefined';
  const R = iNode ? require('./sru-rakna.js') : KVOT_SRU_RAKNA;
  const F = iNode ? require('./sru-forslag.js') : KVOT_SRU_FORSLAG;

  /*
    Kontona som [konto, namn, i år, förra året]. Balanskontona har saldot vid
    årets slut, resultatkontona årets belopp; plus är debet. {n} i namnet är
    året n år tillbaka. Banken, eget kapital och resultatet står inte här: de
    räknas fram.
  */
  const FORETAG = Object.freeze({
    INK2: {
      namn: 'Exempelbolaget AB', orgnr: '559999-9991', form: 'AB', plan: 'EUBAS97',
      balans: [
        [1220, 'Inventarier och verktyg', 200000, 200000],
        [1229, 'Ackumulerade avskrivningar på inventarier', -120000, -80000],
        [1460, 'Lager av handelsvaror', 110000, 90000],
        [1510, 'Kundfordringar', 210000, 150000],
        [1630, 'Avräkning för skatter och avgifter', 15200, 14000],
        [2081, 'Aktiekapital', -50000, -50000],
        [2123, 'Periodiseringsfond {3}', -100000, -100000],
        [2126, 'Periodiseringsfond {0}', -60000, 0],
        [2440, 'Leverantörsskulder', -65000, -80000],
        [2510, 'Skatteskulder', -18400, -30000],
        [2650, 'Redovisningskonto för moms', -52000, -40000],
        [2710, 'Personalens källskatt', -14000, -10000],
        [2731, 'Avräkning sociala avgifter', -13200, -14000],
        [2893, 'Skulder till närstående personer', -25000, -25000],
        [2920, 'Upplupna semesterlöner', -32000, -20000],
      ],
      resultat: [
        [3001, 'Försäljning varor 25 % moms', -1850000, -1620000],
        [4010, 'Inköp av varor', 640000, 560000],
        [4990, 'Förändring av varulager', -20000, -10000],
        [5010, 'Lokalhyra', 180000, 174000],
        [6072, 'Representation, ej avdragsgill', 4500, 2000],
        [6110, 'Kontorsmaterial', 18100, 21000],
        [6212, 'Mobiltelefon', 9600, 9000],
        [6530, 'Redovisningstjänster', 32000, 30000],
        [6982, 'Föreningsavgifter, ej avdragsgilla', 3000, 3000],
        [7010, 'Löner', 420000, 396000],
        [7090, 'Förändring av semesterlöneskuld', 12000, 2000],
        [7412, 'Premier för tjänstepension', 36000, 30000],
        [7510, 'Arbetsgivaravgifter', 131964, 124423],
        [7533, 'Särskild löneskatt på pensionskostnader', 8733, 7278],
        [7832, 'Avskrivningar på inventarier', 40000, 40000],
        [8314, 'Skattefria ränteintäkter', -1200, -600],
        [8410, 'Räntekostnader', 6500, 8000],
        [8811, 'Avsättning till periodiseringsfond', 60000, 0],
      ],
      bank: [1930, 'Företagskonto'],
      kapital: [2091, 'Balanserad vinst'],
      resultatet: [2099, 'Årets resultat'],
      skatt: { konto: [8910, 'Skatt på årets resultat'], tillbaka: [6072, 6982, 8314], fond: 2123 },
    },
    INK3: {
      namn: 'Exempelföreningen', orgnr: '802999-9995', form: 'I', plan: 'EUBAS97',
      balans: [
        [1220, 'Inventarier', 85000, 85000],
        [1229, 'Ackumulerade avskrivningar på inventarier', -51000, -34000],
        [1460, 'Lager i kiosken', 6000, 5000],
        [1510, 'Kundfordringar', 14000, 9000],
        [2440, 'Leverantörsskulder', -17000, -12000],
        [2990, 'Upplupna kostnader', -11000, -9000],
      ],
      resultat: [
        [3010, 'Försäljning i kiosken', -96000, -88000],
        [3110, 'Entréavgifter', -42000, -39000],
        [3890, 'Medlemsavgifter', -118000, -112000],
        [3985, 'Kommunala bidrag', -75000, -70000],
        [3990, 'Hyra för klubbhuset', -36000, -36000],
        [4010, 'Inköp till kiosken', 51000, 47000],
        [5010, 'Hallhyra', 124000, 118000],
        [6110, 'Kontorsmaterial', 7000, 8000],
        [6310, 'Försäkringar', 15000, 14000],
        [7010, 'Arvoden till tränare', 92000, 86000],
        [7510, 'Arbetsgivaravgifter', 21000, 20000],
        [7832, 'Avskrivningar på inventarier', 17000, 17000],
        [8310, 'Ränteintäkter', -1500, -2000],
      ],
      bank: [1930, 'Bankkonto'],
      kapital: [2067, 'Balanserat kapital'],
      resultatet: [2069, 'Årets resultat'],
    },
    INK4: {
      namn: 'Exempelbolaget HB', orgnr: '969999-9992', form: 'HB', plan: 'EUBAS97',
      balans: [
        [1220, 'Inventarier', 140000, 140000],
        [1229, 'Ackumulerade avskrivningar på inventarier', -84000, -56000],
        [1510, 'Kundfordringar', 96000, 71000],
        [2013, 'Egna uttag, delägare 1', 240000, 0],
        [2023, 'Egna uttag, delägare 2', 215000, 0],
        [2440, 'Leverantörsskulder', -31000, -28000],
        [2650, 'Redovisningskonto för moms', -44000, -39000],
      ],
      resultat: [
        [3041, 'Konsultarvoden', -912000, -858000],
        [4010, 'Material', 88000, 81000],
        [5010, 'Lokalhyra', 96000, 93000],
        [5800, 'Resor', 41000, 38000],
        [6072, 'Representation, ej avdragsgill', 2600, 1400],
        [6212, 'Mobiltelefon', 11000, 10500],
        [6310, 'Företagsförsäkringar', 9400, 9000],
        [6982, 'Föreningsavgifter, ej avdragsgilla', 1800, 1800],
        [7832, 'Avskrivningar på inventarier', 28000, 28000],
        [8410, 'Räntekostnader', 2200, 2900],
      ],
      bank: [1930, 'Företagskonto'],
      kapital: [2010, 'Ingående kapital'],
      resultatet: [2019, 'Årets resultat'],
    },
    NE: {
      namn: 'Alex Exempelsson', orgnr: '640823-3234', form: 'E', plan: 'NE2007',
      balans: [
        [1220, 'Kamera och ljus', 72000, 72000],
        [1229, 'Ackumulerade avskrivningar', -48000, -33600],
        [1510, 'Kundfordringar', 28000, 19000],
        [2013, 'Egna uttag', 295000, 0],
        [2440, 'Leverantörsskulder', -6400, -8100],
        [2650, 'Redovisningskonto för moms', -21500, -18300],
      ],
      resultat: [
        [3001, 'Fotouppdrag 25 % moms', -486000, -452000],
        [3100, 'Kurser, momsfria', -38000, -31000],
        [4000, 'Material och framkallning', 52000, 47000],
        [5010, 'Ateljéhyra', 66000, 64000],
        [5800, 'Resor', 14300, 12800],
        [6072, 'Representation, ej avdragsgill', 1200, 800],
        [6212, 'Mobiltelefon', 5400, 5200],
        [6310, 'Företagsförsäkring', 4800, 4600],
        [7830, 'Avskrivningar på inventarier', 14400, 14400],
        [8314, 'Skattefria ränteintäkter', -150, -100],
        [8410, 'Räntekostnader', 850, 1200],
      ],
      bank: [1930, 'Företagskonto'],
      kapital: [2010, 'Eget kapital'],
      resultatet: [2019, 'Årets resultat'],
    },
  });

  /* Banksaldot förra året; årets följer av att balansräkningen går ihop. */
  const BANK = Object.freeze({ INK2: 310000, INK3: 74000, INK4: 118000, NE: 62000 });

  const summa = (rader, i) => rader.reduce((n, r) => n + r[i], 0);

  /** Förra årets sista dag och årets första: räkenskapsåret är kalenderåret. */
  function ar(period) {
    const y = Number(String(period).slice(0, 4));
    return { y, fran: `${y}0101`, till: `${y}1231`, forra: [`${y - 1}0101`, `${y - 1}1231`] };
  }

  /**
   * Bokföringen för ett räkenskapsår.
   *
   * @param {string} deklaration - INK2, INK3, INK4 eller NE
   * @param {string} period - till exempel 2026P4; räkenskapsåret är
   *   kalenderåret som perioden hör till
   * @returns {Object} { rader: [[konto, namn, slag, i år, förra året]], …företaget }
   */
  function bokforing(deklaration, period) {
    const f = FORETAG[deklaration];
    const { y } = ar(period);
    const resultat = f.resultat.map(r => [...r]);
    /* Resultatet före skatt är intäkterna minus kostnaderna: debet är plus,
       så det är summan med omvänt tecken. */
    if (f.skatt) {
      const { konto, tillbaka, fond } = f.skatt;
      const skatt = [2, 3].map((i, n) => {
        const ranta = F.STATSLANERANTA[y - n] || 0;
        const schablon = Math.floor(-f.balans.find(r => r[0] === fond)[3] * ranta / 100);
        const justering = summa(f.resultat.filter(r => tillbaka.includes(r[0])), i);
        return R.skatt(-summa(f.resultat, i) + justering + schablon);
      });
      resultat.push([...konto, ...skatt]);
    }
    const vinst = [2, 3].map(i => -summa(resultat, i));
    const balans = f.balans.map(([konto, namn, nu, da]) => [konto,
      namn.replace(/\{(\d)\}/, (_, n) => y - Number(n)), nu, da]);
    /* Förra året: det egna kapitalet är det som fattas. I år har förra årets
       resultat lagts till det, och banken är det som fattas. */
    const kapitalDa = -(summa(balans, 3) + BANK[deklaration] - vinst[1]);
    const kapitalNu = kapitalDa - vinst[1];
    const bankNu = -(summa(balans, 2) + kapitalNu - vinst[0]);
    balans.push([...f.bank, bankNu, BANK[deklaration]], [...f.kapital, kapitalNu, kapitalDa],
      [...f.resultatet, -vinst[0], -vinst[1]]);
    resultat.push([8999, 'Årets resultat', vinst[0], vinst[1]]);
    const ordna = (a, b) => a[0] - b[0];
    return { namn: f.namn, orgnr: f.orgnr, form: f.form, plan: f.plan,
      rader: [...balans.sort(ordna).map(([k, n, a, b]) => [k, n, 'balans', a, b]),
        ...resultat.sort(ordna).map(([k, n, a, b]) => [k, n, 'resultat', a, b])] };
  }

  /**
   * Bokföringen som en SIE-fil.
   *
   * @param {string} deklaration
   * @param {string} period
   * @returns {string}
   */
  function sie(deklaration, period) {
    const b = bokforing(deklaration, period);
    const { y, fran, till, forra } = ar(period);
    const kr = (n) => n.toFixed(2);
    const saldon = b.rader.flatMap(([konto, , slag, nu, da]) => (slag === 'balans'
      ? [da && `#IB 0 ${konto} ${kr(da)}`, nu && `#UB 0 ${konto} ${kr(nu)}`]
      : [nu && `#RES 0 ${konto} ${kr(nu)}`, da && `#RES -1 ${konto} ${kr(da)}`]));
    return ['#FLAGGA 0', '#PROGRAM "Påhittat exempel" 1.0', '#FORMAT PC8', `#GEN ${y + 1}0131`, '#SIETYP 1',
      `#ORGNR ${b.orgnr}`, `#FNAMN "${b.namn}"`, `#FTYP ${b.form}`, `#RAR 0 ${fran} ${till}`,
      `#RAR -1 ${forra.join(' ')}`, `#KPTYP ${b.plan}`,
      ...b.rader.map(([konto, namn]) => `#KONTO ${konto} "${namn}"`),
      ...saldon.filter(Boolean)].join('\r\n') + '\r\n';
  }

  return { sie };
})();

if (typeof module === 'object' && module.exports) module.exports = KVOT_SRU_EXEMPEL;
