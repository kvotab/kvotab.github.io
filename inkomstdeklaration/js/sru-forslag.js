/* ==========================================================================
   sru-forslag.js — det bokföringen säger om de skattemässiga justeringarna

   Resultatet i bokföringen är inte det som beskattas. Representation och
   böter är kostnader men får inte dras av, räntan på skattekontot är en
   intäkt men tas inte upp, och periodiseringsfonderna ger en intäkt som inte
   bokförs alls. Mycket av det går att läsa ur kontona: konto 6072 heter
   "Representation, ej avdragsgill", och fondernas ingående balans är allt som
   behövs för schablonintäkten.

   Men det är företagets sak att avgöra. Därför är varje förslag en kryssruta
   som är tom från början, med kontot, beloppet och skälet bredvid. Först när
   rutan kryssas i läggs beloppet till på raden, och beloppet räknas om när
   bokföringen eller en annan rad ändras.

   Reglerna: inkomstskattelagen 9 kap. (kostnader som inte får dras av),
   24 kap. (utdelning på näringsbetingade andelar), 30 kap. 6 a och 7 §§ med
   punkt 5 i övergångsbestämmelserna till 2018:1206 (periodiseringsfonder) och
   16 kap. 29 § (egenavgifter), och Skatteverkets anvisningar, SKV 294.
   ========================================================================== */

const KVOT_SRU_FORSLAG = (() => {
  'use strict';

  const iNode = typeof KVOT_SRU === 'undefined';
  const S = iNode ? require('./sru.js') : KVOT_SRU;

  /* Statslåneräntan i procent den 30 november året före det år då räkenskaps-
     året slutar (riksgalden.se). Lägst 0,5 används vid beräkningen. */
  const STATSLANERANTA = Object.freeze({ 2023: 1.94, 2024: 2.62, 2025: 1.96, 2026: 2.55, 2027: 2.88 });

  /* Den som är född det året eller senare betalar fulla egenavgifter för året
     (skatteverket.se). För ett år som inte står här föreslås båda avdragen,
     utan att det sägs vilket som är det troliga. */
  const FULLA_AVGIFTER = Object.freeze({ 2025: 1959, 2026: 1959 });

  /* Var förslagen läggs in på varje blankett. */
  const RADER = Object.freeze({
    INK2S: { kostnad: '7653', intakt: '7754', nedskrivning: '7652', utdelning: '7753',
      schablon: '7654', upprakning: '7673', lan: '8026' },
    INK4S: { kostnad: '7653', intakt: '7754', nedskrivning: '7652' },
    INK3S: { schablon: '8688', upprakning: '8696' },
    INK3K: { schablon: '8605', upprakning: '8611' },
    NE: { kostnad: '7601', intakt: '7700' },
    NEA: { kostnad: '7601', intakt: '7700' },
  });

  /* Raden för periodiseringsfonder på räkenskapsschemat. */
  const FONDRAD = Object.freeze({ INK2R: '7321', INK3R: '8736' });

  /*
    Vad som förs vidare från förra årets blankett: [årets blankett, fält,
    förra årets blankett, dess fält med tecken, text].
  */
  const VIDARE = Object.freeze([
    ['INK2S', '7763', 'INK2', { 7114: 1 }, 'Underskottet i punkt 1.2 på förra årets blankett'],
    ['INK3S', '8787', 'INK3S', { 8795: 1 }, 'Underskottet i punkt 7.10 på förra årets blankett'],
    ['INK3K', '8705', 'INK3K', { 8710: 1 }, 'Underskottet i punkt 2.17 på förra årets blankett'],
    ['NE', '7705', 'NE', { 7730: 1 }, 'Underskottet i R48 på förra årets blankett'],
    ['NE', '7610', 'NE', { 7714: 1 }, 'Avdraget i R43 på förra årets blankett'],
    ['N3B', '7905', 'N3B', { 7805: 1 }, 'Underskottet som sparades i punkt 9 förra året'],
    ['N3B', '7806', 'N3B', { 7809: 1, 7909: -1 }, 'Den justerade anskaffningsutgiften, punkt 16 eller 17 förra året'],
  ]);

  /* Konton i BAS vars kostnad inte får dras av. Namnet i filen går före: heter
     kontot "avdragsgill" är det det. */
  const EJ_AVDRAG = new Set(['6072', '6982', '6992', '6993', '7622', '7632', '8423']);
  const EJ_AVDRAG_NAMN = /(\b(ej|icke|inte)\s+(skattemässigt\s+)?avdragsg|oavdragsg)/i;
  const AVDRAG_NAMN = /avdragsg/i;
  const BOTER_NAMN = /böter|parkeringsbot|p-bot|skattetillägg|förseningsavgift|kontrollavgift/i;
  const SKATTEFRI_NAMN = /\b(skattefri|(ej|icke|inte)\s+skattepliktig)/i;

  /**
   * Räkenskapsåret en periodiseringsfond är satt av.
   *
   * "Periodiseringsfond 2020/21" säger när det började och slutade. Ett ensamt
   * årtal är året då det slutade; i ett brutet räkenskapsår började det året
   * före. Utan årtal gäller kontonumrets slutsiffra.
   *
   * @param {Object} rad - kontot, { konto, namn }
   * @param {Object} ar - årets räkenskapsår, { fran, till }
   * @returns {{borjade: number, slutade: number, namnet: boolean}|null} namnet
   *   är sant när årtalet står i kontots namn
   */
  function fondar(rad, ar) {
    const tva = /\b20(\d\d)\s*[/–-]\s*(?:20)?(\d\d)\b/.exec(rad.namn);
    if (tva && Number(tva[2]) === Number(tva[1]) + 1) {
      return { borjade: 2000 + Number(tva[1]), slutade: 2000 + Number(tva[2]), namnet: true };
    }
    const brutet = !!ar.fran && !ar.fran.endsWith('-01-01');
    const satt = (slutade, namnet) => ({ borjade: slutade - (brutet ? 1 : 0), slutade, namnet });
    const ett = /\b(20\d\d)\b/.exec(rad.namn);
    if (ett) return satt(Number(ett[1]), true);
    const siffra = /^21[23](\d)$/.exec(rad.konto.slice(0, 4));
    const slutar = Number(ar.till.slice(0, 4));
    if (!siffra || !slutar) return null;
    /* En fond finns i högst sex år, så slutsiffran räcker. */
    const tillbaka = ((slutar - Number(siffra[1])) % 10 + 10) % 10;
    return tillbaka <= 7 ? satt(slutar - tillbaka, false) : null;
  }

  /** Räkenskapsårets längd i månader. */
  function manader(ar) {
    const [fran, till] = [ar.fran, ar.till].map(d => d.split('-').map(Number));
    const dagar = new Date(Date.UTC(till[0], till[1], 0)).getUTCDate();
    return (till[0] - fran[0]) * 12 + (till[1] - fran[1]) + till[2] / dagar - (fran[2] - 1) / 30;
  }

  const procent = (tal) => String(tal).replace('.', ',');

  /* 8070, 8170, 8270 och 8370 är nedskrivningar av aktier och andelar, 8010
     och 8110 utdelning från koncern- och intresseföretag. */
  const nedskrivning = (k) => /^8[0-3]7/.test(k.konto) || k.kod === '7521';
  const utdelning = (k) => /^8[01]1/.test(k.konto);

  /**
   * Förslagen som underlaget ger.
   *
   * @param {Object} c - från sru-rakna.js: { u, koppling, bokblock, block,
   *   syskon, forraBlankett, hamta, summaFore, radresultat, bokfortResultat }
   * @returns {Object[]} grupper, en per rad på en blankett: { id, block, namn,
   *   kod, rubrik, text, slag: 'kryss'|'val', poster: [{ id, text, konto,
   *   belopp }] }, där belopp är en funktion som räknas när den behövs
   */
  function lista(c) {
    const { u, koppling, bokblock } = c;
    const ut = [];
    const kr = (n) => Math.sign(n) * Math.round(Math.abs(n)) || 0;
    const grupp = (block, kod, rubrik, text, poster, extra) => {
      if (!poster.length || !block.def.avKod.has(kod)) return;
      ut.push({ id: `${block.namn}:${kod}`, block: block.id, namn: block.namn, kod,
        punkt: block.def.avKod.get(kod).punkt, rubrik, text, slag: 'kryss', poster, ...extra });
    };
    const forst = (namn) => c.block.find(b => b.namn === namn && b.def
      && (!bokblock || b.vem === bokblock.vem));

    if (bokblock) {
      resultatet();
      for (const namn of Object.keys(RADER)) {
        const b = forst(namn);
        if (b) urKontona(b, RADER[namn]);
      }
      loneskatten();
      gavorna();
    }
    franForra();
    egenavgifterna();
    return ut;

    // ── Årets resultat, när året inte är avslutat ───────────────────────────

    function resultatet() {
      if (c.bokfortResultat() || bokblock.namn.startsWith('NE')) return;
      const { kapital } = c.RESULTAT[bokblock.namn];
      const kod = () => (c.radresultat(bokblock) < 0 ? kapital[1] : kapital[0]);
      const delad = kapital[0] !== kapital[1];
      grupp(bokblock, kod(), 'Årets resultat är inte bokfört',
        'Bokföringen är exporterad innan året avslutades, så resultatet saknas i det egna '
        + 'kapitalet och balansräkningen går inte ihop. Lägg in det här, eller bokför det på '
        + '8999 och 2099 och hämta filen igen.',
        [{ id: 'resultat', text: 'Årets resultat enligt resultaträkningen',
          belopp: () => (delad ? Math.abs(c.radresultat(bokblock)) : c.radresultat(bokblock)) }]);
    }

    // ── Justeringarna som syns på ett konto ─────────────────────────────────

    function urKontona(b, rad) {
      const kontona = koppling.konton.filter(k => k.saldo && k.koder.length);
      const poster = (kod, test, tecken) => kontona.filter(k => {
        return tecken * k.saldo > 0 && ((k.sru || []).includes(kod) || test(k));
      }).map(k => ({ id: `${kod}:${k.konto}`, konto: k.konto,
        text: `${k.konto} ${k.namn}`.trim(), belopp: () => kr(tecken * k.saldo) }));
      const resultat = (k) => k.slag === 'resultat' && !/^89/.test(k.konto);

      if (rad.kostnad) {
        grupp(b, rad.kostnad, 'Kostnader som inte får dras av',
          'Kryssa för det som inte är avdragsgillt. Beloppet läggs tillbaka till resultatet.',
          poster(rad.kostnad, k => resultat(k) && !(rad.nedskrivning && nedskrivning(k)) && (EJ_AVDRAG_NAMN.test(k.namn)
            || BOTER_NAMN.test(k.namn)
            || (EJ_AVDRAG.has(k.konto.slice(0, 4)) && !AVDRAG_NAMN.test(k.namn))), 1));
      }
      if (rad.nedskrivning) {
        grupp(b, rad.nedskrivning, 'Nedskrivning av finansiella tillgångar',
          'En nedskrivning av aktier, andelar och liknande tillgångar får som regel inte dras av '
          + 'förrän de säljs.',
          poster(rad.nedskrivning, k => resultat(k) && nedskrivning(k), 1));
      }
      if (rad.intakt) {
        grupp(b, rad.intakt, 'Intäkter som inte ska beskattas',
          'Till exempel ränta på skattekontot och vinster på svenska lotterier.',
          poster(rad.intakt, k => resultat(k) && !(rad.utdelning && utdelning(k)) && (SKATTEFRI_NAMN.test(k.namn)
            || k.konto.slice(0, 4) === '8314'), -1));
      }
      if (rad.utdelning) {
        grupp(b, rad.utdelning, 'Skattefri utdelning',
          'Utdelning på näringsbetingade andelar är skattefri. Dit hör onoterade aktier, och '
          + 'noterade som företaget äger minst tio procent av och har haft i minst ett år.',
          poster(rad.utdelning, k => resultat(k) && utdelning(k), -1));
      }
      if (rad.lan) {
        grupp(b, rad.lan, 'Lån från aktieägare',
          'Lån från en fysisk person som är aktieägare, vid räkenskapsårets utgång. '
          + 'Leverantörsskulder ska inte vara med.',
          poster(rad.lan, k => /^(2393|2893)/.test(k.konto), -1));
      }
      if (rad.schablon) schablonen(b, rad.schablon);
      if (rad.upprakning) upprakningen(b, rad.upprakning);
    }

    // ── Periodiseringsfonderna ──────────────────────────────────────────────

    function fonderna() {
      const kod = FONDRAD[bokblock.namn];
      return koppling.konton.filter(k => k.koder.includes(kod));
    }

    function schablonen(b, kod) {
      const ar = Number(u.ar.till.slice(0, 4));
      const ingang = -fonderna().reduce((n, k) => n + k.forra, 0);
      if (!(ingang > 0) || !u.ar.fran) return;
      const ranta = STATSLANERANTA[ar];
      if (!ranta) return;
      const langd = manader(u.ar);
      const helt = Math.abs(langd - 12) < 0.05;
      grupp(b, kod, 'Schablonintäkt på periodiseringsfonder',
        `Statslåneräntan ${procent(ranta)} % på fonderna vid årets ingång`
        + (helt ? '.' : `, för ett räkenskapsår på ${procent(Math.round(langd * 10) / 10)} månader.`)
        + ' Intäkten bokförs inte.',
        [{ id: `${kod}:schablon`, text: `${procent(ranta)} % av ${visa(ingang)} kr`,
          belopp: () => Math.floor(ingang * Math.max(ranta, 0.5) / 100 * (helt ? 1 : langd / 12) + 1e-6) }]);
    }

    function upprakningen(b, kod) {
      const poster = [];
      for (const k of fonderna()) {
        const aterfort = -k.forra + k.saldo;
        const fond = fondar(k, u.ar);
        if (!(aterfort > 0.5) || !fond || fond.borjade > 2020) continue;
        const sats = fond.borjade < 2019 ? 6 : 4;
        poster.push({ id: `${kod}:${k.konto}`, konto: k.konto,
          text: `${k.konto} ${k.namn}: ${sats} % av ${visa(aterfort)} kr`,
          belopp: () => Math.floor(aterfort * sats / 100 + 1e-6) });
      }
      grupp(b, kod, 'Uppräkning av återförd periodiseringsfond',
        'Fonder från åren med högre bolagsskatt räknas upp när de återförs: 4 % för en fond som '
        + 'sattes av ett räkenskapsår som började 2019 eller 2020, 6 % för en äldre.', poster);
    }

    // ── Särskild löneskatt på pensionskostnader ─────────────────────────────

    function loneskatten() {
      const b = forst('INK2');
      if (!b) return;
      const poster = koppling.konton.filter(k => /^74/.test(k.konto) && k.saldo && k.kod === '7514')
        .map(k => ({ id: `7132:${k.konto}`, konto: k.konto, text: `${k.konto} ${k.namn}`.trim(),
          belopp: () => kr(k.saldo) }));
      grupp(b, '7132', 'Underlag för särskild löneskatt',
        'Pensionskostnaderna är underlaget. Skatten, 24,26 %, räknar Skatteverket ut.', poster);
    }

    // ── Gåvor som ger skattereduktion ───────────────────────────────────────

    function gavorna() {
      const b = forst('INK2');
      if (!b) return;
      const poster = koppling.konton.filter(k => k.saldo > 0 && k.koder.length
        && (/^6993/.test(k.konto) || (/^69/.test(k.konto) && /\bgåv(a|or)\b/i.test(k.namn))))
        .map(k => ({ id: `1581:${k.konto}`, konto: k.konto, text: `${k.konto} ${k.namn}`.trim(), belopp: () => kr(k.saldo) }));
      grupp(b, '1581', 'Gåvor som ger skattereduktion',
        'Gåvor i pengar, minst 2 000 kronor vid varje tillfälle, till mottagare som Skatteverket har godkänt. '
        + 'Skatten minskar med 20,6 % av beloppet, men gåvan får inte dras av.'
        + (manader(u.ar) === 12 && u.ar.till.endsWith('-12-31') ? '' : ' Det är gåvorna under kalenderåret som räknas, inte under räkenskapsåret.'), poster);
    }

    // ── Det som förs vidare från förra årets blanketter ─────────────────────

    function franForra() {
      for (const [namn, kod, fran, koder, text] of VIDARE) {
        const b = c.block.find(x => x.namn === namn && x.def);
        const gammal = b && c.forraBlankett(b, fran);
        if (!gammal) continue;
        const belopp = Object.entries(koder)
          .reduce((n, [k, tecken]) => n + tecken * (Number(gammal.varden.get(k)) || 0), 0);
        if (!belopp) continue;
        grupp(b, kod, 'Från förra årets deklaration',
          'Har Skatteverket ändrat förra årets beslut är det beloppet i beslutet som gäller.',
          [{ id: `${namn}:${kod}:forra`, text, belopp: () => belopp }]);
      }
    }

    // ── Schablonavdraget för egenavgifter ───────────────────────────────────

    function egenavgifterna() {
      for (const b of c.block) {
        if (b.namn !== 'NE' || !b.def) continue;
        /* En verksamhet utanför EES har en egen NE. Avdraget hör till den andra. */
        const egna = c.syskon(b, 'NE');
        if ((egna.find(x => !(c.hamta(x, '7024') || {}).varde) || egna[0]) !== b) continue;
        /* R42, summan av R12–R41. Under 1 000 kronor tas inga avgifter ut. */
        const underlag = () => {
          const { netto } = c.summaFore(b, '7714');
          return netto < 1000 ? 0 : netto;
        };
        const passiv = !!(c.hamta(b, '7021') || {}).varde;
        const n = S.nummer(b.ident.orgnr);
        const fodd = n.slag === 'person' || n.slag === 'samordning' ? Number(n.id.slice(0, 4)) : 0;
        const fran = FULLA_AVGIFTER[u.ar.till.slice(0, 4)];
        const satser = passiv || n.slag === 'dodsbo'
          ? [[20, 'passiv näringsverksamhet och dödsbon']]
          : fran
            ? [[25, `född ${fran} eller senare`],
              [10, `född 1938–${fran - 1}, eller med hel sjuk- eller aktivitetsersättning eller hel ålderspension`]]
            : [[25, 'fulla egenavgifter'], [10, 'bara ålderspensionsavgift']];
        const ratt = !fodd || passiv ? 0 : fodd < 1938 ? -1 : !fran ? 0 : fodd >= fran ? 25 : 10;
        if (ratt === -1) continue;
        grupp(b, '7714', 'Schablonavdrag för egenavgifter',
          () => `Avdraget räknas på summan av R12–R41, som är ${visa(underlag())} kr.`,
          satser.map(([sats, vem]) => ({ id: `7714:${sats}`, text: `${sats} %: ${vem}`,
            troligt: sats === ratt, belopp: () => Math.floor(underlag() * sats / 100) })),
          { slag: 'val' });
      }
    }
  }

  const visa = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');

  return { lista, STATSLANERANTA, FULLA_AVGIFTER, FONDRAD, fondar, manader };
})();

if (typeof module === 'object' && module.exports) module.exports = KVOT_SRU_FORSLAG;
