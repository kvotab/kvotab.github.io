/* ==========================================================================
   sru-ui.js — sidan: knapparna, fälten och filerna

   Arbetet ligger i `arbete` och ändras bara genom sru-arbete.js, som ger ett
   nytt varje gång. Efter varje ändring räknas allt om och sidan ritas, i den
   ordningen: uppdatera() är det enda stället där det sker.

   Handlingarna hör till data-on-* i sidan (resources/js/kvot-actions.js).
   ========================================================================== */

const KVOT_SRU_UI = (() => {
  'use strict';

  const S = KVOT_SRU;
  const A = KVOT_SRU_ARBETE;
  const U = KVOT_SRU_UTKAST;
  const V = KVOT_SRU_VISA;
  const { byt } = KVOT_SRU_DOM;
  const $ = (id) => document.getElementById(id);

  const STORST = 20 * 1024 * 1024;
  /* Skatteverket tar emot högst 5 MB. */
  const STORST_FIL = 5 * 1000 * 1000;
  /* Safari, och andra webbläsare med samma motor som i en iPhone, slänger det
     en sida har sparat sju dagar efter det senaste besöket
     (webkit.org/tracking-prevention). */
  const SJU_DAGAR = /^Apple/.test(navigator.vendor);

  let arbete = null;
  let underlag = null;
  let resultat = null;
  let noter = [];
  /* Hur sidan visas: vald flik, sökningen, vilka rader som är utfällda och
     fältet man står i, som inte får anmärkningar medan man skriver. */
  const vy = { flik: '', sok: '', ifyllda: false, oppna: new Set(), allaKonton: false, allaNoter: false, i: '' };
  let fokus = null;
  let ritar = false;
  /* Anmärkningen som musen trycktes ned på. */
  let tryckt = null;
  /* Beskedet som är framme, och arbetena som har fått ge plats för ett nytt. */
  let sagt = { text: '', fore: null };
  let undan = [];
  /* Har något ändrats sedan arbetet senast sparades? I så fall är `sparas`
     klockan som räknar ned till att det sker, om det går. */
  let osparat = false;
  let sparas = 0;
  /* De andra sparade arbetena, uppackade. */
  let andra = [];
  /* Arbeten som en annan flik också har öppna, med platsen de sparas på härifrån. */
  const egenPlats = new Map();

  const idag = () => {
    const d = new Date();
    return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  };

  // ── Räkna och rita ────────────────────────────────────────────────────────

  /**
   * Sätt arbetet, räkna om och rita.
   *
   * @param {Object} [nytt] - det nya arbetet; utelämnat ritas det gamla om
   * @param {Object} [val] - { spara: false } när inget har ändrats av den som
   *   använder sidan, { behall: true } när ett besked med Ångra ska stå kvar
   */
  function uppdatera(nytt = arbete, { spara = true, behall = false } = {}) {
    const andrat = nytt !== arbete;
    const annat = !!arbete && medPlats(nytt).id !== arbete.id;
    if (andrat && !behall) stangBesked();
    if (annat) lamnaArbetet();
    arbete = medPlats(nytt);
    if (annat) osparat = false;
    if (!arbete.block.some(b => b.id === vy.flik)) vy.flik = arbete.block.length ? arbete.block[0].id : '';
    underlag = A.underlag(arbete, idag());
    resultat = KVOT_SRU_RAKNA.rakna(underlag);
    noter = KVOT_SRU_KONTROLL.kontrollera(underlag, resultat).filter(n => !vy.i
      || (n.mal !== vy.i && `${n.block}/${n.kod}` !== vy.i));
    ritar = true;
    try { rita(); } finally { ritar = false; }
    U.minns(arbete.id, arbete.block.findIndex(b => b.id === vy.flik));
    if (spara && andrat) sparaSnart();
    if (!fokus) return;
    /* Försvann fältet man stod i när sidan ritades har man lämnat det. */
    if (fokus.el !== document.activeElement) lamnat();
    else if (!fokus.skrivet) fokus = faltet(fokus.el);
  }

  /** Arbetet med den plats det har härifrån, när en annan flik har tagit dess egen. */
  function medPlats(d) {
    let { id } = d;
    while (egenPlats.has(id)) id = egenPlats.get(id);
    return id === d.id ? d : { ...d, id };
  }

  /* Ett annat arbete tar över sidan, och fälten på den. */
  function lamnaArbetet() {
    if (sparas) sparaNu();
    vy.i = '';
    if (fokus) fokus.skrivet = false;
    vy.oppna.clear();
    for (const falt of ['fran', 'till']) $(`sru-ar-${falt}`).removeAttribute('aria-invalid');
  }

  function kort(id, html) {
    $(id).hidden = !html;
    byt($(id), html);
  }

  function rita() {
    const c = { u: underlag, r: resultat, noter, vy, tomt: !A.harInnehall(arbete) };
    ritaUnderlaget(c);
    byt($('sru-konton'), V.kontona(c));
    byt($('sru-flikar'), V.flikarna(c));
    byt($('sru-lagg-till'), V.attLaggaTill(underlag));
    $('sru-blad').setAttribute('aria-labelledby', vy.flik ? `flik-${vy.flik}` : '');
    byt($('sru-blad'), V.blad(c), skrivsI);
    byt($('sru-genvagar'), V.genvagar(c));
    kort('sru-kort-utfall', V.utfallet(c));
    kort('sru-kort-avstamning', V.avstamningen(c));
    kort('sru-kort-forslag', V.forslagen(c));
    kort('sru-kort-kontroll', V.kontrollen(c));
    kort('sru-kort-forain', V.attForaIn(c));
    ritaFilerna(c);
  }

  /* Ett fält man skriver i får inte sin text utbytt, inte heller medan man är
     i ett annat fönster. Står man bara i det följer det med. */
  const skrivsI = (el) => el === document.activeElement && !(fokus && fokus.el === el && !fokus.skrivet);

  function visaFalt(el, varde) {
    if (el.value !== varde && !skrivsI(el)) el.value = varde;
  }

  function ritaUnderlaget(c) {
    const { u } = c;
    const dek = S.deklaration(u.deklaration);
    const fysisk = dek.krets === 'fysisk';
    const kallor = V.kallkort(c);
    $('sru-kallor').hidden = !kallor;
    byt($('sru-kallor'), kallor);
    $('sru-drop').classList.toggle('liten', !!u.bok);
    $('sru-drop').hidden = !!(u.bok && u.forraFil);
    $('sru-valj').classList.toggle('primar', !u.bok);
    $('sru-exempel').hidden = !c.tomt;
    ritaForraArbetet();
    $('sru-deklaration').value = u.deklaration;
    byt($('sru-period'), S.perioder(u.ar.till).map(p => {
      const del = S.PERIODER.find(x => p.endsWith(x.p));
      return `<option value="${p}"${p === u.period ? ' selected' : ''}>${p}, året slutar ${del.kort}</option>`;
    }).join(''));
    byt($('sru-orgnr-text'), fysisk ? 'Personnummer' : 'Organisationsnummer');
    visaFalt($('sru-orgnr'), u.ident.orgnr);
    visaFalt($('sru-namn'), u.ident.namn);
    ritaAret(u.ar);
    $('sru-k1-rad').hidden = u.deklaration !== 'NE';
    $('sru-k1').checked = u.k1;
    byt($('sru-periodnot'), V.esc(V.periodtext(u, u.idag)));
    const l = arbete.leverantor;
    $('lev-samma').checked = l.samma;
    for (const k of A.LEVERANTOR) visaFalt($(`lev-${k}`), u.leverantor[k]);
    $('lev-orgnr').disabled = $('lev-namn').disabled = l.samma;
    $('sru-borja-om').hidden = c.tomt;
    byt($('sru-underskrift'), V.underskriften(u.deklaration));
  }

  /** Samma företags arbete för förra året, när det inte redan är med. */
  const forraArbetet = () => (arbete.forraFil ? null : andra.find(d => A.arForegangare(arbete, d)) || null);

  function ritaForraArbetet() {
    const forra = forraArbetet();
    $('sru-forra-arbetet').hidden = !forra;
    $('sru-forra-arbetet').textContent = forra ? `Hämta ur arbetet för ${forra.period}` : '';
  }

  /* Ett datum som inte går att läsa står kvar tills det är rättat. */
  function ritaAret(ar) {
    for (const falt of ['fran', 'till']) {
      const el = $(`sru-ar-${falt}`);
      if (ar[falt]) el.removeAttribute('aria-invalid');
      if (!el.hasAttribute('aria-invalid')) visaFalt(el, ar[falt]);
    }
    const fel = !!document.querySelector('.sru-ar [aria-invalid]');
    $('sru-ar-fel').textContent = fel ? 'Skriv datumet som 2026-12-31.' : '';
    $('sru-ar-fel').hidden = !fel;
  }

  function ritaFilerna({ tomt }) {
    const saknas = KVOT_SRU_KONTROLL.hinder(underlag, resultat);
    for (const id of ['sru-hamta', 'sru-hamta-info', 'sru-hamta-blanketter', 'sru-mapp']) $(id).disabled = !!saknas.length;
    const fel = noter.filter(n => n.niva === 'fel').length;
    const { bytes } = filerna();
    let text = '';
    if (tomt) text = 'Filerna görs av det som står på blanketterna. När de är ifyllda går filerna att hämta här.';
    else if (saknas.length) text = `Filerna kan inte skapas än. Det som fattas är ${KVOT_SRU_KONTROLL.uppraknat(saknas)}.`;
    else if (bytes.length > STORST_FIL) text = 'BLANKETTER.SRU är större än 5 MB, och Skatteverket tar inte emot den.';
    else if (fel) {
      text = `Filerna går att hämta, men Skatteverket avvisar dem så länge ${fel === 1 ? 'ett fel är kvar' : `${fel} fel är kvar`} i kontrollen.`;
    } else text = 'Filerna är klara att hämta.';
    byt($('sru-klart'), V.esc(text));
    $('sru-klart').className = saknas.length || fel ? 'sru-klart inte' : 'sru-klart';
    ritaForhandsvisning();
  }

  /** De två filerna, som text och som byte. */
  function filerna() {
    const stampel = S.stampel();
    const info = S.infoSru({ ...underlag.leverantor, ...stampel });
    const blanketter = S.blanketterSru(KVOT_SRU_RAKNA.filblock(resultat), { ...underlag.ident, ...stampel });
    return { info, blanketter, bytes: S.latin1(blanketter) };
  }

  /* Texten skrivs bara när den syns: den är lång och ändras vid varje tecken. */
  function ritaForhandsvisning() {
    if (!$('sru-visa-filer').open) return;
    const { info, blanketter } = filerna();
    $('sru-text-info').textContent = info;
    $('sru-text-blanketter').textContent = blanketter;
  }

  // ── Spara i webbläsaren ───────────────────────────────────────────────────

  function sparaSnart() {
    osparat = true;
    clearTimeout(sparas);
    sparas = setTimeout(sparaNu, 800);
  }

  /** Spara arbetet. `behall` är id:t för ett annat som inte får ge plats för det. */
  function sparaNu(behall = '') {
    clearTimeout(sparas);
    sparas = 0;
    const borta = [];
    const val = { behall, undan: (u) => borta.push(u) };
    let svar = U.spara(arbete, val);
    if (svar === 'annan') {
      /* En annan flik har ändrat samma arbete. Det som står här får en egen
         plats, så att ingen av dem skriver över den andra. */
      const { id } = A.nytt(arbete.deklaration, arbete.period);
      egenPlats.set(arbete.id, id);
      arbete = medPlats(arbete);
      U.minns(id, arbete.block.findIndex(b => b.id === vy.flik));
      svar = U.spara(arbete, val);
      ritaUtkasten();
    }
    osparat = svar === 'nej';
    const klocka = new Date().toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' });
    byt($('sru-sparat'), V.esc(svar === 'sparat' ? (SJU_DAGAR ? `Sparat ${klocka}. Webbläsaren behåller det i sju dagar.` : `Sparat i webbläsaren ${klocka}`)
      : svar === 'nej' ? 'Webbläsaren tillåter inte att arbetet sparas här. Spara ett utkast som fil.' : ''));
    if (borta.length) {
      undan.push(...borta);
      ritaBesked();
      ritaUtkasten();
    }
    return svar;
  }

  /**
   * Se till att arbetet ligger i webbläsaren, innan något annat tar över sidan.
   * Är inget ändrat här skrivs det inte om: en annan flik kan ha kommit längre.
   *
   * @returns {boolean} false när det inte går
   */
  const sakra = (behall) => (!osparat && U.finns(arbete.id)) || sparaNu(behall) === 'sparat';

  /* En annan flik har sparat eller slängt något. Är det arbetet som är framme
     här, med något som inte är sparat, får det en egen plats på en gång. */
  function annanFlik(e) {
    if (e.key !== null && !e.key.startsWith(U.PLATS)) return;
    if (e.key === U.PLATS + arbete.id && e.newValue && sparas) sparaNu();
    ritaUtkasten();
  }

  function ritaUtkasten() {
    const lista = U.sparade().filter(p => p.id !== arbete.id);
    const html = V.utkasten(lista);
    $('sru-aterta').hidden = !html;
    byt($('sru-aterta'), html);
    andra = lista.flatMap(p => { try { return [U.packaUpp(p)]; } catch { return []; } });
    ritaForraArbetet();
  }

  // ── Besked och frågor ─────────────────────────────────────────────────────

  /**
   * Ett besked längst ned. Med `fore` går det att ångra, tills nästa ändring:
   * { arbete, flik, ny } är det som ska vara framme igen, där ny säger att det
   * som är framme nu inte fanns innan, och { ater } är en funktion.
   */
  function besked(text, fore = null) {
    sagt = { text, fore };
    ritaBesked();
  }

  const stangBesked = () => besked('');

  /* Att ett arbete har fått ge plats står kvar tills man har stängt eller
     ångrat det: det kan hända mitt i ett ord. */
  function ritaBesked() {
    const delar = [sagt.text, ...undan.map(({ p }) => `Sidan sparar tio arbeten, så det äldsta fick ge plats: ${V.utkastnamn(p)}, ${p.period}.`)]
      .filter(Boolean);
    $('sru-besked').hidden = !delar.length;
    if (!delar.length) return;
    $('sru-angra').hidden = !sagt.fore && !undan.length;
    $('sru-besked-text').textContent = delar.join(' ');
  }

  /** Byt till ett nytt arbete, med ett besked om det och Ångra. */
  function byta(nytt, text, flik = vy.flik) {
    if (sparas && medPlats(nytt).id !== arbete.id) sparaNu();
    const fore = { arbete, flik: vy.flik, osparat, ny: !U.finns(nytt.id) };
    vy.flik = flik;
    uppdatera(nytt);
    besked(text, fore);
  }

  /**
   * Fråga något. En ruta på sidan och inte webbläsarens egen, som inte går att
   * visa i helskärm och bara har två svar.
   *
   * @param {string} titel
   * @param {string} text
   * @param {Array[]} svar - [[id, text]]; Avbryt finns alltid
   * @returns {Promise<string>} det valda id:t, eller '' för avbrutet
   */
  function fraga(titel, text, svar) {
    const ruta = $('sru-fraga');
    $('sru-fraga-titel').textContent = titel;
    $('sru-fraga-text').textContent = text;
    byt($('sru-fraga-svar'), `${svar.map(([id, ord], i) => `<button type="button" class="sru-knapp${i ? '' : ' primar'}" data-svar="${id}">${V.esc(ord)}</button>`).join('')}
      <button type="button" class="sru-knapp" data-svar="">Avbryt</button>`);
    ruta.returnValue = '';
    ruta.showModal();
    return new Promise(klar => {
      const klick = (e) => {
        const knapp = e.target.closest('[data-svar]');
        if (knapp) ruta.close(knapp.dataset.svar);
      };
      ruta.addEventListener('click', klick);
      ruta.addEventListener('close', () => {
        ruta.removeEventListener('click', klick);
        klar(ruta.returnValue);
      }, { once: true });
    });
  }

  // ── Öppna filer ───────────────────────────────────────────────────────────

  const hamtatUr = (gammalt, vad) => (vad.length ? `Hämtat ur arbetet för ${gammalt.period}: ${KVOT_SRU_KONTROLL.uppraknat(vad)}.`
    : `Arbetet för ${gammalt.period} har inga belopp att hämta.`);

  /* Utkastet först, sedan bokföringen: det som kommer efter läggs till det. */
  const ORDNING = { utkast: 0, sie: 1, blanketter: 2, info: 3, '': 4 };

  async function oppna(filer) {
    const lasta = [];
    for (const fil of filer) {
      if (fil.size > STORST) {
        showFailureBanner(`${fil.name} är större än 20 MB och öppnas inte.`);
        continue;
      }
      const bytes = new Uint8Array(await fil.arrayBuffer());
      const text = S.avkoda(bytes);
      lasta.push({ namn: fil.name, bytes, text, slag: S.filslag(text) });
    }
    lasta.sort((a, b) => ORDNING[a.slag] - ORDNING[b.slag]);
    for (const fil of lasta) await OPPNA[fil.slag](fil);
  }

  const OPPNA = {
    '': (fil) => showFailureBanner(`${fil.namn} är inte en fil som sidan känner igen. Den läser SIE-filer, `
      + 'BLANKETTER.SRU, INFO.SRU och utkast som är sparade härifrån.'),

    utkast(fil) {
      if (sparas) sparaNu();
      let nytt;
      try {
        nytt = U.fristaende(U.packaUpp(JSON.parse(fil.text)));
        egenPlats.delete(nytt.id);
      } catch (fel) {
        showFailureBanner(fel instanceof SyntaxError ? `${fil.namn} går inte att läsa som ett utkast.` : fel.message);
        return;
      }
      byta(nytt, `${fil.namn} är öppnad.`);
      ritaUtkasten();
    },

    async sie(fil) {
      const { text, kodning } = KVOT_SRU_SIE.avkoda(fil.bytes);
      const bok = KVOT_SRU_SIE.las(text);
      if (bok.fel) {
        showFailureBanner(`${fil.namn}: ${bok.fel}`);
        return;
      }
      const konton = KVOT_SRU_SIE.konton(bok);
      let grund = arbete;
      let forra = null;
      const skillnad = A.skiljer(arbete, bok);
      if (skillnad) {
        const ny = { ...A.nytt(skillnad === 'ar' ? arbete.deklaration : 'INK2', arbete.period), leverantor: arbete.leverantor };
        const foljer = A.arForegangare(A.medBok(ny, bok, konton, fil.namn), arbete);
        const svar = await fraga(skillnad === 'annan' ? 'Filen är från ett annat företag' : 'Filen är för ett annat år',
          `${fil.namn} gäller ${[bok.namn, bok.ar && `året som slutar ${bok.ar.till}`].filter(Boolean).join(', ')}. `
          + `Det du har påbörjat gäller ${[arbete.ident.namn, `året som slutar ${arbete.ar.till}`].filter(Boolean).join(', ')}.`
          + (foljer ? ' Börjar du på en ny visas de beloppen som förra årets, och raderna du har valt för kontona gäller också i år.' : ''),
          [['nytt', 'Börja på en ny deklaration'], ['behall', 'Behåll det jag har skrivit']]);
        if (!svar) return;
        /* Numret och namnet kommer ur filen: det är den som gäller. */
        grund = svar === 'nytt' ? ny : { ...arbete, ident: { orgnr: '', namn: '' } };
        if (svar === 'nytt' && foljer) forra = arbete;
      }
      const hade = !!arbete.bok || A.harEget(arbete);
      let nytt = A.medBok(grund, bok, konton, fil.namn, kodning);
      let hamtat = '';
      if (forra) {
        const { arbete: med, med: vad } = A.medForraArbetet(nytt, forra);
        nytt = med;
        hamtat = hamtatUr(forra, vad);
      }
      const schema = nytt.block.find(b => b.namn === S.deklaration(nytt.deklaration).rakenskapsschema);
      const flik = schema ? schema.id : vy.flik;
      if (hade) byta(nytt, [`${fil.namn} är inläst.`, hamtat].filter(Boolean).join(' '), flik);
      else {
        vy.flik = flik;
        uppdatera(nytt);
      }
      ritaUtkasten();
    },

    async blanketter(fil) {
      const { block, fel } = S.lasBlanketterSru(fil.text);
      if (!block.length) {
        showFailureBanner(`${fil.namn}: ${fel[0]}`);
        return;
      }
      const perioder = [...new Set(block.map(b => b.period))].sort();
      const aldre = perioder[perioder.length - 1] < arbete.period;
      const paborjat = A.harInnehall(arbete);
      let svar = 'oppna';
      if (aldre || paborjat) {
        svar = await fraga(`${fil.namn} är en deklaration för ${perioder.join(', ')}`,
          aldre ? `Använd den som förra årets, så visas beloppen bredvid årets och det som ska föras vidare till ${arbete.period} föreslås. `
            + 'Eller öppna den för att fortsätta på den.'
            : sakra() ? 'Det du har påbörjat ligger kvar som ett utkast om du öppnar filen.'
              : 'Det du har påbörjat går förlorat om du öppnar filen. Spara det först som ett utkast, under Spara mer.',
          aldre ? [['forra', 'Använd som förra årets'], ['oppna', 'Öppna den']] : [['oppna', 'Öppna den']]);
      }
      if (!svar) return;
      if (svar === 'forra') {
        byta(A.medForra(arbete, block, fil.namn), `${fil.namn} används som förra årets deklaration.`);
        return;
      }
      const { arbete: nytt, utanfor } = A.oppnaBlanketter(block);
      const leverantor = paborjat ? nytt.leverantor : arbete.leverantor;
      byta({ ...nytt, leverantor }, [`${fil.namn} är öppnad.`,
        utanfor.length ? `Den har också ${KVOT_SRU_KONTROLL.uppraknat(utanfor)}, som inte är med här.` : '', ...fel.slice(0, 2)].filter(Boolean).join(' '));
      ritaUtkasten();
    },

    info(fil) {
      byta(A.medInfo(arbete, S.lasInfoSru(fil.text)), `Uppgifterna om den som skickar är hämtade ur ${fil.namn}.`);
    },
  };

  /* En fil som släpps var som helst på sidan öppnas. Utan det här går
     webbläsaren till filen, och sidan är borta. */
  function lyssnaPaSlapp() {
    const harFiler = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
    let slut = 0;
    /* dragover kommer flera gånger i sekunden så länge filen är över sidan.
       Att den har lämnat fönstret, eller att man ångrat sig, sägs inte alltid. */
    const over = (ja) => {
      clearTimeout(slut);
      document.documentElement.classList.toggle('sru-slapp', ja);
      if (ja) slut = setTimeout(over, 700, false);
    };
    document.addEventListener('dragover', (e) => {
      if (!harFiler(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      over(true);
    });
    document.addEventListener('drop', (e) => {
      if (!harFiler(e)) return;
      e.preventDefault();
      over(false);
      if ($('sru-fraga').open) return;
      oppna([...e.dataTransfer.files]).catch(fel => reportFailure('sru:oppna', fel));
    });
  }

  // ── Fälten på bladet ──────────────────────────────────────────────────────

  const falten = () => [...$('sru-blad').querySelectorAll('.sru-tabell input[type="text"], .sru-tabell select:not(.sru-flytta)')];
  const cellen = (id, kod) => resultat.hamta(resultat.block.find(b => b.id === id), kod);
  const auto = (kod) => (cellen(vy.flik, kod) || {}).auto || '';

  /** Fältet man står i, och det som stod i det innan man skrev. */
  function faltet(el) {
    const kod = el.closest('#sru-blad') && el.dataset.kod;
    const b = arbete.block.find(x => x.id === vy.flik);
    return { el, kod, flik: vy.flik, fore: kod && b ? b.egna[kod] : undefined, skrivet: false };
  }

  function kommerIn(e) {
    const el = e.target;
    if (/^(INPUT|TEXTAREA)$/.test(el.tagName) && el.type !== 'checkbox' && el.type !== 'radio') fokus = faltet(el);
  }

  function skriver(e) {
    if (fokus && e.target === fokus.el) fokus.skrivet = true;
  }

  /* En webbläsare säger till mitt i ritningen när fältet tas bort. Då är det
     uppdatera() som ser till att det är lämnat, när allt är ritat. */
  function lamnar(e) {
    if (fokus && e.target === fokus.el && !ritar) lamnat();
  }

  function lamnat() {
    const { el, kod, flik } = fokus;
    fokus = null;
    if (!vy.i) return;
    vy.i = '';
    if (kod && arbete.block.some(b => b.id === flik)) {
      uppdatera(A.lamna(arbete, flik, kod, cellen(flik, kod)), { behall: true });
      /* Texten är uppdaterad utom i ett fält som fortfarande har fokus, som när
         man byter fönster. */
      const cell = cellen(flik, kod);
      const f = S.faltkod(arbete.block.find(b => b.id === flik).namn, kod, arbete.period);
      if (cell && f && el.isConnected && el !== document.activeElement) el.value = V.visat(f, cell);
      return;
    }
    uppdatera(arbete);
  }

  /** Visa en blankett. Sökningen gällde den förra, om inget annat sägs. */
  function visaBlankett(id, { sok = '' } = {}) {
    vy.flik = id;
    vy.sok = sok;
    uppdatera(arbete);
    if ($('sru-sok')) $('sru-sok').value = sok;
  }

  /** Gå till ett fält, på vilken blankett det än står. */
  function gaTill(block, kod) {
    vy.ifyllda = false;
    visaBlankett(block);
    /* En kod som inte finns på blanketten har ingen ruta, bara en knapp. */
    const el = $(`f-${block}-${kod}`) || document.querySelector(`#sru-blad [data-kod="${kod}"]`);
    if (el) fram(el);
  }

  /** Visa ett element mitt i fönstret, sätt fokus och låt det synas. */
  function fram(el) {
    const gomd = el.closest('details');
    if (gomd) gomd.open = true;
    el.scrollIntoView({ block: 'center' });
    el.focus({ preventScroll: true });
    if (el.matches('input[type="text"]')) el.select();
    const rad = el.closest('tr, .sru-falt, .sru-kort') || el;
    rad.classList.remove('blink');
    void rad.offsetWidth;
    rad.classList.add('blink');
  }

  /* Vart en anmärkning leder när den inte gäller ett fält på en blankett. */
  const MAL = { orgnr: 'sru-orgnr', period: 'sru-period', ar: 'sru-ar-till', k1: 'sru-k1', underlag: 'sru-valj',
    blanketter: 'sru-lagg-till' };

  function gaTillNot(n) {
    if (n.block && n.block !== vy.flik) visaBlankett(n.block);
    if (n.kod) gaTill(n.block, n.kod);
    else if (n.mal === 'konton') {
      const rad = document.querySelector('#sru-konton tr.fel select') || $('sru-konton');
      rad.scrollIntoView({ block: 'center' });
      rad.focus({ preventScroll: true });
    } else if (n.mal === 'avstamning') $('sru-kort-avstamning').scrollIntoView({ block: 'nearest' });
    else if (n.mal) {
      const el = $(MAL[n.mal] || n.mal);
      if (el) fram(el);
    } else $('sru-blad').scrollIntoView({ block: 'start' });
  }

  // ── Hämta och spara ───────────────────────────────────────────────────────

  function ner(namn, innehall, typ) {
    const url = URL.createObjectURL(innehall instanceof Blob ? innehall : new Blob([innehall], { type: typ }));
    const a = document.createElement('a');
    a.href = url;
    a.download = namn;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  const TYP = 'application/octet-stream';

  /* Safari hoppar över den andra av två nedladdningar i samma ögonblick. */
  function hamta(vad) {
    const { info, bytes } = filerna();
    if (vad !== 'blanketter') ner('INFO.SRU', S.latin1(info), TYP);
    if (vad === 'info') return;
    if (vad === 'blanketter') ner('BLANKETTER.SRU', bytes, TYP);
    else setTimeout(() => ner('BLANKETTER.SRU', bytes, TYP), 400);
  }

  /* En mapp: filerna får rätt namn även när det redan finns två med samma
     namn, där en vanlig nedladdning blir "INFO (1).SRU". */
  async function tillMapp() {
    let mapp;
    try {
      mapp = await window.showDirectoryPicker({ id: 'sru', mode: 'readwrite' });
    } catch (fel) {
      if (fel.name === 'AbortError') return;
      throw fel;
    }
    const { info, bytes } = filerna();
    for (const [namn, data] of [['INFO.SRU', S.latin1(info)], ['BLANKETTER.SRU', bytes]]) {
      const skriv = await (await mapp.getFileHandle(namn, { create: true })).createWritable();
      await skriv.write(data);
      await skriv.close();
    }
    besked(`INFO.SRU och BLANKETTER.SRU ligger i mappen ${mapp.name}.`);
  }

  const filnamn = (slut) => {
    const namn = (arbete.ident.namn || 'deklaration').normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60);
    return `${namn || 'deklaration'}-${arbete.period}${slut}`;
  };

  const skript = new Map();
  function ladda(src, integrity) {
    if (!skript.has(src)) {
      skript.set(src, new Promise((klar, fel) => {
        const s = document.createElement('script');
        s.src = src;
        if (integrity) { s.integrity = integrity; s.crossOrigin = 'anonymous'; }
        s.onload = klar;
        s.onerror = () => { skript.delete(src); fel(new Error(`${src} gick inte att hämta`)); };
        document.head.append(s);
      }));
    }
    return skript.get(src);
  }

  async function tillExcel() {
    try {
      /* xlsxwrite.js läser JSZip när den laddas, så ordningen är given. */
      await ladda('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
        'sha384-+mbV2IY1Zk/X1p/nWllGySJSUN8uMs+gUAN10Or95UBH0fpj6GfKgPmgC5EXieXG');
      await ladda('./resources/js/xlsxwrite.js?v=20261004');
    } catch (fel) {
      showFailureBanner('Excelfilen kunde inte skapas: det som skriver den gick inte att hämta. Är datorn uppkopplad?');
      ignoreFailure('sru:excel', fel);
      return;
    }
    ner(filnamn('.xlsx'), await KVOT_SRU_UNDERLAG.excel(underlag, resultat, noter, XlsxWriter));
  }

  const tillPapper = () => { $('sru-papper').innerHTML = KVOT_SRU_UNDERLAG.html(underlag, resultat, noter, idag()); };

  const stangMenyn = () => { $('sru-spara-meny').open = false; };

  // ── Handlingarna ──────────────────────────────────────────────────────────

  registerActions({
    // Underlaget
    'sru:valj-fil': () => $('sru-fil').click(),
    'sru:filer': (e, el) => {
      const filer = [...el.files];
      el.value = '';
      return oppna(filer);
    },
    'sru:exempel': () => {
      const { deklaration, period } = arbete;
      const text = KVOT_SRU_EXEMPEL.sie(deklaration, period);
      return OPPNA.sie({ namn: 'exempel.se', bytes: new TextEncoder().encode(text) });
    },
    'sru:ta-bort-fil': () => byta(A.utanBok(arbete), 'Bokföringen är borttagen. Det du har skrivit själv är kvar.'),
    'sru:forra-arbetet': () => {
      const gammalt = forraArbetet();
      if (!gammalt) return;
      const { arbete: nytt, med } = A.medForraArbetet(arbete, gammalt);
      byta(nytt, hamtatUr(gammalt, med));
    },
    'sru:ta-bort-forra': () => byta({ ...arbete, forraFil: null }, 'Förra årets deklaration är borttagen.'),
    'sru:deklaration': (e, el) => {
      const nytt = A.medDeklaration(arbete, el.value);
      const valt = [arbete.kontoval, arbete.godtagna].some(x => Object.keys(x).length);
      if (valt || A.harEget(arbete)) byta(nytt, 'Blanketterna är utbytta mot dem för den valda deklarationen.');
      else uppdatera(nytt);
    },
    'sru:period': (e, el) => uppdatera(A.medPeriod(arbete, el.value)),
    'sru:ident': (e, el) => {
      vy.i = el.dataset.falt === 'orgnr' ? 'orgnr' : el.id;
      uppdatera({ ...arbete, ident: { ...arbete.ident, [el.dataset.falt]: el.value } });
    },
    'sru:ar': (e, el) => {
      const nytt = A.medAr(arbete, el.dataset.falt, el.value);
      const datum = nytt.ar[el.dataset.falt];
      if (datum) el.value = datum;
      if (datum || !el.value.trim()) el.removeAttribute('aria-invalid');
      else el.setAttribute('aria-invalid', 'true');
      uppdatera(nytt);
    },
    'sru:k1': (e, el) => uppdatera({ ...arbete, k1: el.checked }),
    'sru:flytta': (e, el) => uppdatera(A.flytta(arbete, el.dataset.konto, el.value)),
    'sru:folj': (e, el) => uppdatera(A.flytta(arbete, el.dataset.konto, el.dataset.kod)),
    'sru:alla-konton': () => { vy.allaKonton = !vy.allaKonton; uppdatera(arbete); },

    // Blanketterna
    'sru:flik': (e, el) => visaBlankett(el.dataset.block),
    'sru:flik-tangent': (e, el) => {
      const flikar = [...$('sru-flikar').children];
      const i = flikar.indexOf(el);
      const till = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: flikar.length - 1 }[e.key];
      if (till === undefined) return;
      e.preventDefault();
      const mal = flikar[(till + flikar.length) % flikar.length];
      visaBlankett(mal.dataset.block);
      mal.focus();
      mal.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    },
    'sru:lagg-till': (e, el) => {
      const namn = el.value;
      el.value = '';
      if (!namn) return;
      const { arbete: nytt, id } = A.laggTill(arbete, namn);
      vy.flik = id;
      uppdatera(nytt);
      $(`flik-${id}`).scrollIntoView({ block: 'nearest', inline: 'nearest' });
    },
    'sru:ta-bort-blankett': () => {
      const b = resultat.block.find(x => x.id === vy.flik);
      const i = arbete.block.findIndex(x => x.id === vy.flik);
      const namn = V.namnet(resultat, b);
      const fore = { arbete, flik: vy.flik };
      const nytt = A.taBort(arbete, vy.flik);
      vy.flik = (nytt.block[Math.min(i, nytt.block.length - 1)] || { id: '' }).id;
      uppdatera(nytt);
      besked(`${namn} är borttagen.`, fore);
    },
    'sru:annan': () => {
      uppdatera(A.medIdent(arbete, vy.flik, { orgnr: '', namn: '' }));
      $('blad-orgnr').focus();
    },
    'sru:annan-bort': () => uppdatera(A.medIdent(arbete, vy.flik, null)),
    'sru:annan-skriv': (e, el) => {
      vy.i = el.id;
      const b = arbete.block.find(x => x.id === vy.flik);
      uppdatera(A.medIdent(arbete, vy.flik, { ...b.ident, [el.dataset.falt]: el.value }));
    },
    'sru:sok': (e, el) => { vy.sok = el.value; uppdatera(arbete); },
    'sru:sok-dar': (e, el) => {
      visaBlankett(el.dataset.block, { sok: vy.sok });
      $('sru-sok').focus();
    },
    'sru:ifyllda': (e, el) => { vy.ifyllda = el.checked; uppdatera(arbete); },
    'sru:skriv': (e, el) => {
      const { kod } = el.dataset;
      if (el.tagName !== 'SELECT') vy.i = `${vy.flik}/${kod}`;
      uppdatera(A.skriv(arbete, vy.flik, kod, el.value, auto(kod)));
    },
    'sru:kryss': (e, el) => uppdatera(A.kryssa(arbete, vy.flik, el.dataset.kod, el.checked, auto(el.dataset.kod))),
    'sru:tangent': (e, el) => {
      if (e.key === 'Escape' && fokus && vy.i) {
        const { kod, flik, fore } = fokus;
        e.preventDefault();
        vy.i = '';
        fokus.skrivet = false;
        uppdatera(fore === undefined ? A.aterstall(arbete, flik, kod) : A.skriv(arbete, flik, kod, fore, auto(kod)));
        const cell = cellen(flik, kod);
        el.value = V.visat(S.faltkod(arbete.block.find(b => b.id === flik).namn, kod, arbete.period), cell);
        el.select();
        return;
      }
      const steg = { Enter: e.shiftKey ? -1 : 1, ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (!steg || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      /* I samma kolumn: INK3R har två. */
      const kolumn = (x) => x.closest('td').cellIndex;
      const alla = falten().filter(x => kolumn(x) === kolumn(el));
      const nasta = alla[alla.indexOf(el) + steg];
      if (!nasta) return;
      nasta.focus();
      if (nasta.select) nasta.select();
    },
    'sru:mer': (e, el) => vaxla(el.dataset.kod),
    'sru:rad': (e, el) => {
      /* Raden runt fältet är också en knapp, för musen. */
      if (e.target.closest('input, select, textarea, button, a, label') || String(getSelection())) return;
      vaxla(el.dataset.kod);
    },
    'sru:ga': (e, el) => gaTill(el.dataset.block, el.dataset.kod),
    'sru:aterstall': (e, el) => uppdatera(A.aterstall(arbete, vy.flik, el.dataset.kod)),
    'sru:lika': (e, el) => uppdatera(A.kopieraKolumn(arbete, resultat, vy.flik, el.dataset.kod)),
    'sru:kopiera-kolumn': () => byta(A.kopieraKolumn(arbete, resultat, vy.flik),
      'Beloppen är kopierade till den andra kolumnen, där den var tom.'),

    // Panelen
    'sru:forslag': (e, el) => {
      const { id, grupp } = el.dataset;
      const godtagna = { ...arbete.godtagna };
      if (el.type === 'radio') for (const p of resultat.forslag.find(g => g.id === grupp).poster) delete godtagna[p.id];
      if (el.checked) godtagna[id] = true;
      else delete godtagna[id];
      uppdatera({ ...arbete, godtagna });
    },
    'sru:forslag-bort': (e, el) => {
      const { [el.dataset.id]: _, ...godtagna } = arbete.godtagna;
      uppdatera({ ...arbete, godtagna });
    },
    'sru:forslag-inget': (e, el) => {
      const godtagna = { ...arbete.godtagna };
      for (const p of resultat.forslag.find(g => g.id === el.dataset.grupp).poster) delete godtagna[p.id];
      uppdatera({ ...arbete, godtagna });
    },
    /* Lämnas ett fält när man trycker ned ritas listan om innan man släpper. */
    'sru:not': (e, el) => {
      const n = (e.detail && tryckt) || noter[Number(el.dataset.nr)];
      tryckt = null;
      gaTillNot(n);
    },
    'sru:alla-noter': () => { vy.allaNoter = !vy.allaNoter; uppdatera(arbete); },
    'sru:till-kort': (e, el) => $(el.dataset.mal).scrollIntoView({ block: 'start' }),

    // Filerna
    'sru:samma': (e, el) => {
      const l = arbete.leverantor;
      /* När rutan kryssas ur står det gemensamma numret kvar att ändra. */
      uppdatera({ ...arbete, leverantor: el.checked ? { ...l, samma: true }
        : { ...l, samma: false, orgnr: arbete.ident.orgnr, namn: arbete.ident.namn } });
    },
    'sru:lev': (e, el) => {
      vy.i = el.id;
      uppdatera({ ...arbete, leverantor: { ...arbete.leverantor, [el.dataset.falt]: el.value } });
    },
    'sru:hamta': (e, el) => { stangMenyn(); hamta(el.dataset.vad); },
    'sru:mapp': tillMapp,
    'sru:excel': () => { stangMenyn(); return tillExcel(); },
    'sru:skriv-ut': () => { stangMenyn(); tillPapper(); window.print(); },
    'sru:spara-utkast': () => {
      stangMenyn();
      ner(filnamn('.json'), JSON.stringify(U.packa(arbete, true), null, 1), 'application/json');
    },
    'sru:ateruppta': (e, el) => {
      const p = U.sparade().find(x => x.id === el.dataset.id);
      if (!p) { ritaUtkasten(); return; }
      /* Det som är framme finns kvar bland utkasten, om det gick att spara. */
      const fore = A.harInnehall(arbete) && !sakra(p.id) ? { arbete, flik: vy.flik, osparat: true } : null;
      ateruppta(p);
      if (fore) besked('Det du höll på med gick inte att spara.', fore);
    },
    'sru:slang': (e, el) => {
      const { id } = el.dataset;
      const kvar = U.slang(id);
      ritaUtkasten();
      if (kvar) besked('Utkastet är slängt.', { ater: () => U.laggTillbaka(id, kvar) });
    },
    'sru:borja-om': () => {
      const kvar = sakra();
      byta(A.nytt(arbete.deklaration, arbete.period),
        `Sidan är tom igen.${kvar ? ' Det du höll på med ligger kvar som ett utkast.' : ''}`);
      ritaUtkasten();
      window.scrollTo(0, 0);
    },
    'sru:angra': () => {
      const { fore } = sagt;
      for (const { id, kvar } of undan) U.laggTillbaka(id, kvar);
      undan = [];
      if (!fore || fore.ater) {
        if (fore) fore.ater();
        stangBesked();
      } else {
        const { id } = arbete;
        const forra = medPlats(fore.arbete);
        const annat = forra.id !== id;
        /* Det ångrade arbetet ska inte ligga kvar bland utkasten. */
        if (annat && fore.ny) {
          clearTimeout(sparas);
          sparas = 0;
          U.slangEget(id);
        }
        vy.flik = fore.flik;
        /* Det andra är redan sparat, om det gick. */
        uppdatera(forra, { spara: !annat || fore.osparat || !U.finns(forra.id) });
      }
      ritaUtkasten();
    },
    'sru:stang-besked': () => { undan = []; stangBesked(); },
  });

  /** Fortsätt på ett sparat arbete, med räkenskapsschemat eller den blankett som var framme. */
  function ateruppta(p, flik = -1) {
    const nytt = U.packaUpp(p);
    U.laser(p);
    egenPlats.delete(nytt.id);
    const forst = nytt.block[flik] || nytt.block.find(b => b.namn === S.deklaration(nytt.deklaration).rakenskapsschema);
    vy.flik = forst ? forst.id : '';
    uppdatera(nytt, { spara: false });
    ritaUtkasten();
    if (nytt.deklaration === 'NE' && !nytt.ident.orgnr) besked('Personnummer sparas inte. Skriv det igen.');
  }

  function vaxla(kod) {
    const id = `${vy.flik}/${kod}`;
    if (!vy.oppna.delete(id)) vy.oppna.add(id);
    uppdatera(arbete);
  }

  // ── Starten ───────────────────────────────────────────────────────────────

  function init() {
    byt($('sru-deklaration'), KVOT_SRU_DATA.DEKLARATIONER.map(d => `<option value="${d.id}">${V.esc(`${d.namn}: ${d.vem.charAt(0).toLowerCase()}${d.vem.slice(1)}`)}</option>`).join(''));
    byt($('sru-perioder'), V.perioderna());
    $('sru-mapp').hidden = typeof window.showDirectoryPicker !== 'function';
    const forra = U.framme();
    uppdatera(A.nytt('INK2', A.standardperiod(idag())), { spara: false });
    if (forra) ateruppta(forra.utkast, forra.flik);
    else ritaUtkasten();
    lyssnaPaSlapp();
    document.addEventListener('focusin', kommerIn);
    document.addEventListener('input', skriver, true);
    document.addEventListener('focusout', lamnar);
    $('sru-visa-filer').addEventListener('toggle', ritaForhandsvisning);
    document.addEventListener('pointerdown', (e) => {
      const el = e.target.closest('[data-on-click="sru:not"]');
      tryckt = el && noter[Number(el.dataset.nr)];
    }, true);
    window.addEventListener('beforeprint', tillPapper);
    window.addEventListener('storage', annanFlik);
    window.addEventListener('pagehide', () => { if (sparas) sparaNu(); });
    window.addEventListener('beforeunload', (e) => {
      if (sparas) sparaNu();
      /* Bara när arbetet verkligen går förlorat. */
      if (osparat && A.harInnehall(arbete)) e.preventDefault();
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('#sru-spara-meny')) stangMenyn();
    });
    $('sru-spara-meny').addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !$('sru-spara-meny').open) return;
      stangMenyn();
      $('sru-spara-meny').querySelector('summary').focus();
    });
  }

  return { init, get arbete() { return arbete; }, get resultat() { return resultat; }, filerna };
})();
