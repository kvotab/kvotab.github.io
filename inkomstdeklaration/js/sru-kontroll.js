/* ==========================================================================
   sru-kontroll.js — pröva allt innan filerna lämnas

   Skatteverket prövar filen i två steg. Är något fel med INFO.SRU, posternas
   ordning eller ett nummer avvisas allt. Är ett värde fel avvisas blanketten.
   Kontrollen här går igenom detsamma, och därtill det Skatteverket inte kan
   se: att balansräkningen går ihop, att blanketterna säger samma sak och att
   inget konto har blivit utan rad.

   En anmärkning är { niva, text, block, kod, mal }. Nivån är
     fel      Skatteverket avvisar filen eller blanketten
     varning  det går att lämna, men något ser fel ut
     info     bra att veta
   block och kod pekar ut fältet, mal en annan plats på sidan.
   ========================================================================== */

const KVOT_SRU_KONTROLL = (() => {
  'use strict';

  const iNode = typeof KVOT_SRU === 'undefined';
  const S = iNode ? require('./sru.js') : KVOT_SRU;
  const P = iNode ? require('./sru-prova.js') : KVOT_SRU_PROVA;
  const F = iNode ? require('./sru-forslag.js') : KVOT_SRU_FORSLAG;
  const R = iNode ? require('./sru-rakna.js') : KVOT_SRU_RAKNA;

  const kr = P.visaTal;

  /* Blanketter det bara får finnas en av för varje deklaration. En verksamhet
     utanför EES ska ha en egen NE, så där får det finnas två. */
  const ENSAMMA = new Set(['INK1', 'INK2', 'INK2R', 'INK2S', 'INK3R', 'INK3S', 'INK3K', 'INK3SUF',
    'INK3SUS', 'INK4R', 'INK4S', 'NE']);

  /* Blanketterna som hör ihop. Saknas en av dem är deklarationen inte hel. */
  const HELA = Object.freeze({ INK2: ['INK2', 'INK2R', 'INK2S'], INK4: ['INK4R', 'INK4S', 'INK4DU'] });

  /* Vad organisationsnumrets första siffra säger om företagsformen. */
  const FORMER = Object.freeze({
    5: ['ett aktiebolag', 'INK2'], 7: ['en ekonomisk förening', 'INK2'],
    8: ['en ideell förening eller stiftelse', 'INK3'], 9: ['ett handelsbolag', 'INK4'],
  });

  /* Eget kapital får vara negativt utan att det är något att säga om. */
  const KAPITAL = new Set(['7300', '7301', '7302', '7310', '7311', '7314', '8735']);

  const LEVERANTOR = [['orgnr', 'person- eller organisationsnummer'], ['namn', 'namn'],
    ['postnr', 'postnummer'], ['postort', 'postort']];

  const uppraknat = (lista) => (lista.length < 2 ? lista.join('')
    : `${lista.slice(0, -1).join(', ')} och ${lista[lista.length - 1]}`);
  const punkten = (f) => (f.punkt && f.punkt !== '–' ? `${f.punkt} ${f.text}` : f.text).slice(0, 70);
  const medDatum = (d) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;

  /**
   * Gå igenom allt.
   *
   * @param {Object} u - underlaget, som till KVOT_SRU_RAKNA.rakna(), och
   *   leverantor, bok och idag (ÅÅÅÅ-MM-DD)
   * @param {Object} r - resultatet av rakna(u)
   * @returns {Object[]} anmärkningarna, de allvarligaste först
   */
  function kontrollera(u, r) {
    const ut = [];
    const not = (niva, text, plats = {}) => {
      if (!ut.some(n => n.text === text && n.block === plats.block)) ut.push({ niva, text, ...plats });
    };
    const innehall = R.harInnehall;
    const ifyllda = r.block.filter(b => b.def && innehall(b));
    const namnet = (b) => {
      const lika = r.block.filter(x => x.namn === b.namn);
      return lika.length > 1 ? `${b.namn} nr ${lika.indexOf(b) + 1}` : b.namn;
    };
    const faltet = (b, f) => {
      const kort = f.text.length > 60 ? `${f.text.slice(0, f.text.lastIndexOf(' ', 58))} …` : f.text;
      return `${namnet(b)}${f.punkt && f.punkt !== '–' ? ` ${f.punkt}` : ''} ${kort}`;
    };
    const tal = (b, kod) => ((b && r.hamta(b, kod)) || {}).tal || 0;
    const varde = (b, kod) => ((b && r.hamta(b, kod)) || {}).varde || '';
    /* Det filen inte kan ha i ett namn eller en annan text. `texter` är
       [[text, plats]], och anmärkningen leder till den första som har det. */
    const tecknen = (vad, texter) => {
      const frammande = texter.map(([text, plats]) => [S.filtext(text).frammande, plats]).filter(([t]) => t.length);
      if (frammande.length) {
        not('varning', `${vad} har tecken som inte går att skriva i filen: ${
          [...new Set(frammande.flatMap(([t]) => t))].join(' ')}.`, frammande[0][1]);
      }
      const nummer = texter.find(([text]) => String(text ?? '').includes('#'));
      if (nummer) not('fel', `${vad} får inte innehålla tecknet #.`, nummer[1]);
    };
    const forst = (namn, vem) => r.block.find(b => b.namn === namn && b.def && (vem === undefined || b.vem === vem));

    vem();
    perioden();
    leverantoren();
    blanketterna();
    for (const b of r.block) if (b.def) blanketten(b);
    mellanBlanketterna();
    fonderna();
    bokforingen();

    const ordning = { fel: 0, varning: 1, info: 2 };
    return ut.map((n, i) => [n, i]).sort((a, b) => ordning[a[0].niva] - ordning[b[0].niva] || a[1] - b[1])
      .map(([n]) => n);

    // ── Den deklarationen avser ─────────────────────────────────────────────

    function vem() {
      tecknen('Namnet', [[(u.ident || {}).namn, { mal: 'sru-namn' }]]);
      const plats = { mal: 'orgnr' };
      const text = String((u.ident || {}).orgnr || '').trim();
      if (!text) { not('fel', 'Skriv numret för den som deklarationen avser.', plats); return; }
      const n = S.nummer(text);
      if (!n.id) { not('fel', `Numret för den som deklarationen avser: ${n.fel}.`, plats); return; }
      if (n.fel) not('varning', `Numret för den som deklarationen avser: ${n.fel}.`, plats);
      const fysisk = r.deklaration && r.deklaration.krets === 'fysisk';
      if (fysisk && n.slag === 'org') {
        not('varning', 'Blanketten NE lämnas av en person, men numret är ett organisationsnummer.', plats);
      } else if (!fysisk && n.slag !== 'org') {
        not('varning', `Numret är ett personnummer. ${r.deklaration.namn} lämnas för ett företag eller `
          + 'en förening med organisationsnummer.', plats);
      } else if (!fysisk) {
        const [form, dekl] = FORMER[n.id[2]] || [];
        if (form && dekl !== u.deklaration) {
          not('varning', `Organisationsnumret börjar på ${n.id[2]}, som för ${form}. `
            + `Vald deklaration är ${r.deklaration.namn}.`, plats);
        }
      }
    }

    // ── Perioden och räkenskapsåret ─────────────────────────────────────────

    function perioden() {
      const plats = { mal: 'period' };
      const utg = S.utgavaFor(u.period);
      if (!utg.exakt) {
        not('varning', `Sidan har inte fältkoderna för ${u.period}. Den närmaste utgåvan, ${utg.id}, `
          + 'används. Jämför med Skatteverkets fältlista för perioden innan du lämnar filen.', plats);
      }
      const tider = S.tider(u.period);
      if (tider && u.idag && u.idag < tider.produktion) {
        not('info', u.idag < tider.test
          ? `Skatteverket tar emot filer för ${u.period} från ${tider.produktion}. Testinlämningen öppnar ${tider.test}.`
          : `Skatteverket tar emot filer för ${u.period} från ${tider.produktion}. Testinlämningen är öppen.`, plats);
      }
      const utan = ifyllda.filter(b => b.def.avKod.has('7012') && (!varde(b, '7011') || !varde(b, '7012')));
      if (utan.length) {
        not('varning', `Räkenskapsårets datum saknas på ${uppraknat(utan.map(namnet))}.`,
          u.ar.till && u.ar.fran ? { block: utan[0].id, kod: '7011' } : { mal: 'ar' });
      }
      const del = S.PERIODER.find(p => String(u.period).endsWith(p.p));
      const sedda = new Set();
      for (const b of ifyllda) {
        const [fran, till] = [varde(b, '7011'), varde(b, '7012')];
        if (!b.def.avKod.has('7012') || !till || sedda.has(fran + till)) continue;
        sedda.add(fran + till);
        const har = r.hamta(b, '7012').eget ? { block: b.id, kod: '7012' } : { mal: 'ar' };
        if (S.periodFor(medDatum(till)) !== u.period) {
          not('fel', `Räkenskapsåret slutar ${medDatum(till)} men beskattningsperioden är ${u.period}, `
            + `för år som slutar ${del.text} ${u.period.slice(0, 4)}.`, har);
        }
        if (fran && fran >= till) not('fel', 'Räkenskapsåret börjar efter att det slutar.', har);
        const [a, m, d] = [till.slice(0, 4), till.slice(4, 6), till.slice(6)].map(Number);
        if (d !== new Date(Date.UTC(a, m, 0)).getUTCDate()) {
          not('varning', `Räkenskapsåret slutar ${medDatum(till)}. Ett räkenskapsår slutar den sista i en månad.`, har);
        }
        if (fran && fran < till) {
          const manader = (a - Number(fran.slice(0, 4))) * 12 + m - Number(fran.slice(4, 6)) + 1;
          if (manader > 18) not('varning', `Räkenskapsåret är ${manader} månader. Det får vara högst 18.`, har);
        }
      }
    }

    // ── Uppgiftslämnaren, det vill säga INFO.SRU ────────────────────────────

    function leverantoren() {
      const l = u.leverantor || {};
      const saknas = LEVERANTOR.filter(([k]) => !String(l[k] || '').trim() && !(l.samma && k === 'orgnr'));
      if (l.samma && saknas.length && saknas[0][0] === 'namn') {
        saknas.shift();
        not('fel', 'Skriv namnet på den som deklarationen avser.', { mal: 'sru-namn' });
      }
      if (saknas.length) {
        not('fel', `Uppgifter om den som skickar filerna saknas: ${uppraknat(saknas.map(([, t]) => t))}.`,
          { mal: `lev-${saknas[0][0]}` });
      }
      /* Numret och namnet är redan prövade när det är samma som skickar. */
      if (!l.samma && String(l.orgnr || '').trim()) {
        const n = S.nummer(l.orgnr);
        if (n.fel) not(n.id ? 'varning' : 'fel', `Numret för den som skickar filerna: ${n.fel}.`, { mal: 'lev-orgnr' });
      }
      const postnr = String(l.postnr || '').replace(/\s/g, '');
      if (postnr && !/^\d{5}$/.test(postnr)) not('fel', 'Postnumret ska ha fem siffror.', { mal: 'lev-postnr' });
      if (String(l.telefon || '').trim().length > 15) {
        not('varning', 'Telefonnumret får ha högst 15 tecken i filen. Resten kommer inte med.', { mal: 'lev-telefon' });
      }
      if (l.email && !/^\S+@\S+\.\S+$/.test(String(l.email).trim())) {
        not('varning', 'E-postadressen ser inte ut som en e-postadress.', { mal: 'lev-email' });
      }
      tecknen('Uppgifterna om den som skickar', [...(l.samma ? [] : ['namn']), 'adress', 'postort', 'kontakt', 'telefon', 'email']
        .map(k => [l[k], { mal: `lev-${k}` }]));
    }

    // ── Vilka blanketter som är med ─────────────────────────────────────────

    function blanketterna() {
      for (const b of r.block) {
        if (!b.def) {
          not('fel', `${b.namn} finns inte för ${u.period}. Ta bort blanketten.`, { block: b.id });
        } else if (!innehall(b)) {
          not('info', `${namnet(b)} är tom och kommer inte med i filen.`, { block: b.id });
        }
        const n = S.nummer(b.ident.orgnr);
        if (b.egetNummer && n.fel) {
          not(n.id ? 'varning' : 'fel', `Numret för den som ${namnet(b)} avser: ${n.fel}.`,
            { block: b.id, mal: 'blad-orgnr' });
        }
        if (b.egetNummer) tecknen(`Namnet på den som ${namnet(b)} avser`, [[b.ident.namn, { block: b.id, mal: 'blad-namn' }]]);
        /* En delägares K10 i bolagets fil, till exempel. Deklarationens egna
           blanketter är redan prövade mot numret. */
        const egen = !b.egetNummer && r.deklaration.blanketter.includes(b.namn);
        if (b.def && innehall(b) && n.id && !egen && b.def.vem === (n.slag === 'org' ? 'fysisk' : 'juridisk')) {
          not('varning', `${namnet(b)} lämnas ${n.slag === 'org' ? 'av en person, men numret är ett organisationsnummer'
            : 'för ett företag eller en förening, men numret är ett personnummer'}.`
            + (b.egetNummer ? '' : ' Välj ”Gäller någon annan” på blanketten och skriv rätt nummer.'), { block: b.id });
        }
      }
      if (!ifyllda.length) not('fel', 'Ingen blankett är ifylld än.', { mal: 'underlag' });
      const sedda = new Set();
      for (const b of ifyllda) {
        const nyckel = `${b.namn} ${b.vem} ${b.namn === 'NE' ? varde(b, '7024') : ''}`;
        if (ENSAMMA.has(b.namn) && sedda.has(nyckel)) {
          not('fel', `${b.namn} är med två gånger för samma nummer. Ta bort den ena${b.namn === 'NE'
            ? ', eller kryssa för på den ena att verksamheten bedrivs utanför EES' : ''}.`, { block: b.id });
        }
        sedda.add(nyckel);
      }
      const hel = HELA[u.deklaration];
      if (hel && ifyllda.some(b => hel.includes(b.namn))) {
        const saknas = hel.filter(namn => !ifyllda.some(b => b.namn === namn));
        if (saknas.length) {
          not('varning', `${uppraknat(saknas)} saknas eller är ${saknas.length > 1 ? 'tomma' : 'tom'}. `
            + `${uppraknat(hel)} lämnas tillsammans.`, { mal: 'blanketter' });
        }
      }
    }

    // ── Fälten på en blankett ───────────────────────────────────────────────

    function blanketten(b) {
      const har = innehall(b);
      const hamta = (kod) => varde(b, kod);
      for (const [kod, cell] of b.falt) {
        const f = b.def.avKod.get(kod);
        const plats = { block: b.id, kod };
        if (!f) {
          not('fel', `${namnet(b)} har en uppgift med fältkoden ${kod}, som inte finns på blanketten för ${u.period}.`, plats);
          continue;
        }
        if (cell.fel && !P.oprovat(f, hamta)) {
          const siffran = /kontrollsiffran/.test(cell.fel);
          not(siffran ? 'varning' : 'fel', `${faltet(b, f)}: ${cell.fel}.`, plats);
        }
        if (f.obl && !cell.varde && har && !P.oprovat(f, hamta)) {
          not('fel', `${faltet(b, f)} måste fyllas i.`, plats);
        }
        if (!cell.varde) continue;
        for (const brott of P.bryter(f, hamta)) {
          const andra = brott.koder.map(k => b.def.avKod.get(k)).filter(Boolean);
          if (brott.slag === 'krav') {
            not('fel', `${faltet(b, f)} kräver att också ${uppraknat(andra.map(x => punkten(x)))} är ifyllt.`, plats);
          } else if (f.svar) {
            if (f.svar === 'Ja') {
              not('fel', `${namnet(b)}: både Ja och Nej är ikryssade. ”${f.fraga}”`, plats);
            }
          } else if (!andra.some(x => x.kod < kod)) {
            /* Båda fälten har samma regel mot varandra: säg det en gång. */
            not('fel', `${faltet(b, f)} och ${uppraknat(andra.map(x => punkten(x)))} kan inte båda vara ifyllda.`, plats);
          }
        }
        if (cell.tal < 0 && f.tecken === '*' && /[TS]/.test(f.sida) && !KAPITAL.has(kod)) {
          not('info', `${faltet(b, f)} är negativt, ${kr(cell.tal)}. `
            + (f.sida === 'T' ? 'En tillgång' : 'En skuld') + ' är annars positiv.', plats);
        }
        if (cell.eget && cell.auto && cell.varde !== cell.auto && cell.varde
            && cell.delar.some(d => d.slag === 'summa' || d.slag === 'overford')) {
          const d = cell.delar[0];
          not('varning', `${faltet(b, f)}: du har skrivit ${kr(cell.tal)}, men `
            + (d.slag === 'overford' ? `${d.namn} ${d.punkt} ger ${kr(Number(cell.auto))}.`
              : `${d.av} ger ${kr(Number(cell.auto))}.`), plats);
        }
      }
      if (har) {
        for (const f of b.def.falt) {
          if (f.par && f.svar === 'Ja' && !hamta(f.kod) && !hamta(f.par)) {
            not('varning', `${namnet(b)}: en fråga är obesvarad. ”${f.fraga}” Kryssa i Ja eller Nej.`,
              { block: b.id, kod: f.kod });
          }
        }
      }
    }

    // ── Mellan blanketterna, och gränserna i lagen ──────────────────────────

    function mellanBlanketterna() {
      for (const b of ifyllda) {
        if (b.namn === 'INK2S') bolaget(b);
        if (b.namn === 'NE') naringsidkaren(b);
      }
      delagarna();
    }

    /* Mer än lagen låter dra av på raden. */
    function gransen(b, kod, marginal) {
      const g = b && r.hogst(b, kod);
      if (g && tal(b, kod) > g.belopp + marginal) {
        not('varning', `${faltet(b, b.def.avKod.get(kod))}: ${kr(tal(b, kod))} är för mycket. `
          + `Högst ${g.av}: ${kr(g.belopp)}.`, { block: b.id, kod });
      }
    }

    function bolaget(b) {
      gransen(forst('INK2R', b.vem), '7525', R.AVRUNDNING);
      gavorna(forst('INK2', b.vem));
      const aktier = -tal(b, '7756') + tal(b, '7657') + tal(b, '7658') - tal(b, '7757');
      if (aktier < 0) {
        not('varning', 'Summan av 4.7c–4.7f får inte vara negativ. En kapitalförlust på delägarrätter dras av '
          + 'bara mot vinster på delägarrätter, och resten sparas.', { block: b.id, kod: '7757' });
      }
    }

    function gavorna(b) {
      const gava = tal(b, '1581');
      const plats = { block: b && b.id, kod: '1581' };
      if (gava > R.GAVOTAK) {
        not('varning', `${faltet(b, b.def.avKod.get('1581'))}: ${kr(gava)} är för mycket. `
          + `Underlaget är högst ${kr(R.GAVOTAK)} för ett kalenderår.`, plats);
      } else if (gava > 0 && gava < 2000) {
        not('varning', `${faltet(b, b.def.avKod.get('1581'))}: en gåva under 2 000 kronor ger ingen skattereduktion.`, plats);
      }
    }

    function naringsidkaren(b) {
      for (const kod of ['7708', '7709', '7710', '7714']) gransen(b, kod, 1);
      if (tal(b, '7612') > 100000) {
        not('varning', `${faltet(b, b.def.avKod.get('7612'))}: ${kr(tal(b, '7612'))} är för mycket. `
          + 'Det allmänna avdraget är högst 100 000.', { block: b.id, kod: '7612' });
      }
      if (u.k1) {
        const med = ['7320', '7330'].filter(k => varde(b, k));
        if (med.length) {
          not('varning', 'Ett förenklat årsbokslut har inga obeskattade reserver eller avsättningar. '
            + `${uppraknat(med.map(k => b.def.avKod.get(k).punkt))} ska vara tomma.`, { block: b.id, kod: med[0] });
        }
        const omsattning = tal(b, '7400') + tal(b, '7401');
        if (omsattning > 3000000) {
          not('varning', `Omsättningen är ${kr(omsattning)}. Ett förenklat årsbokslut får göras när den `
            + 'normalt är högst 3 000 000.', { mal: 'k1' });
        }
      }
    }

    /* Ett handelsbolag beskattas inte: resultatet delas ut på INK4DU. */
    function delagarna() {
      const s = forst('INK4S');
      const du = ifyllda.filter(b => b.namn === 'INK4DU');
      if (!s || !innehall(s) || !du.length) return;
      if (du.length === 1) {
        not('varning', 'Ett handelsbolag har minst två delägare. Lägg till en INK4DU för var och en.', { block: du[0].id });
      }
      const summa = (plus, minus) => du.reduce((n, b) => n + tal(b, plus) - tal(b, minus), 0);
      const resultat = tal(s, '7670') - tal(s, '7770');
      if (Math.abs(summa('8101', '8102') - resultat) > du.length) {
        not('varning', `Delägarnas överskott och underskott är tillsammans ${kr(summa('8101', '8102'))}, `
          + `men bolagets resultat på INK4S är ${kr(resultat)}.`, { block: du[0].id, kod: '8101' });
      }
      const schema = forst('INK4R', s.vem);
      if (schema && varde(schema, '7311')
          && Math.abs(summa('8103', '8104') - tal(schema, '7311')) > du.length) {
        not('varning', `Delägarnas tillskott minus uttag är tillsammans ${kr(summa('8103', '8104'))}, `
          + `men INK4R 2.20 är ${kr(tal(schema, '7311'))}.`, { block: du[0].id, kod: '8103' });
      }
    }

    /* 30 kap. 7 § inkomstskattelagen: senast det sjätte året efter avsättningen.
       Bara när årtalet står i kontots namn; slutsiffran i numret är en gissning. */
    function fonderna() {
      const kod = r.bokblock && F.FONDRAD[r.bokblock.namn];
      if (!kod || !u.ar.till) return;
      for (const k of r.koppling.konton) {
        const fond = k.kod === kod && k.saldo < -0.5 && F.fondar(k, u.ar);
        if (!fond || !fond.namnet || fond.slutade + 6 > Number(u.ar.till.slice(0, 4))) continue;
        not('varning', `Konto ${k.konto} ${k.namn} har ${kr(k.belopp)} kvar. Fonden ska återföras senast `
          + `räkenskapsåret som slutar ${fond.slutade + 6}, det sjätte efter avsättningen.`, { block: r.bokblock.id, kod });
      }
    }

    // ── Bokföringen ─────────────────────────────────────────────────────────

    function bokforingen() {
      for (const a of r.avstamning) {
        if (a.lage === 'fel') {
          not('varning', `${a.titel} går inte ihop. ${a.rader.map(([t, n]) => `${t}: ${kr(n)}`).join('. ')}. `
            + `Skillnad: ${kr(a.skillnad)}.${a.text ? ` ${a.text}` : ''}`, { block: a.block, mal: 'avstamning' });
        }
      }
      const utan = r.koppling.okopplade;
      if (utan.length) {
        not('varning', `${utan.length === 1 ? 'Konto' : 'Kontona'} ${uppraknat(utan.slice(0, 6).map(k => k.konto))}`
          + `${utan.length > 6 ? ' med flera' : ''} har ingen rad på blanketten. Välj rad, eller räkna bort `
          + `${utan.length === 1 ? 'det' : 'dem'}.`, { mal: 'konton' });
      }
      const { bok } = u;
      if (!bok) return;
      const boken = S.nummer(bok.orgnr);
      const nu = S.nummer((u.ident || {}).orgnr);
      if (boken.id && nu.id && boken.id !== nu.id) {
        not('varning', `Bokföringen är för ${S.visaNummer(boken.id)}, men deklarationen avser ${S.visaNummer(nu.id)}.`,
          { mal: 'orgnr' });
      }
      if (bok.ar && u.ar.till && bok.ar.till !== u.ar.till) {
        not('varning', `Bokföringen är för året som slutar ${bok.ar.till}, men räkenskapsåret som deklareras `
          + `slutar ${u.ar.till}.`, { mal: 'ar' });
      }
    }
  }

  /** Vad som hindrar att filerna skapas: inga blanketter eller inget nummer. */
  function hinder(u, r) {
    const ut = [];
    const fil = R.filblock(r);
    const l = u.leverantor || {};
    const saknas = LEVERANTOR.filter(([k]) => {
      const v = String(l[k] || '').trim();
      return !v || (k === 'orgnr' && !S.nummer(v).id);
    }).map(([k, text]) => ({ k, text: { orgnr: 'numret', namn: 'namnet' }[k] || text }));
    /* Är det samma som skickar är det deklarationens nummer och namn som fattas. */
    const samma = l.samma ? saknas.filter(x => x.k === 'orgnr' || x.k === 'namn') : [];
    const nummer = fil.some(b => !b.ident) && !S.nummer((u.ident || {}).orgnr).id;
    const egna = [...new Set([...(nummer ? ['numret'] : []), ...samma.map(x => x.text)])];
    if (egna.length) ut.push(`${uppraknat(egna)} för den som deklarationen avser`);
    for (const b of fil) {
      if (b.ident && !S.nummer(b.ident.orgnr).id) ut.push(`numret för den som ${b.namn} avser`);
    }
    const andra = saknas.filter(x => !samma.includes(x));
    if (andra.length) ut.push(`${uppraknat(andra.map(x => x.text))} för den som skickar`);
    if (!fil.length) ut.push('en ifylld blankett');
    return ut;
  }

  return { kontrollera, hinder, uppraknat };
})();

if (typeof module === 'object' && module.exports) module.exports = KVOT_SRU_KONTROLL;
