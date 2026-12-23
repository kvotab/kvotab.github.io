/* ==========================================================================
   BLOCKMODELLEN - THE CHEAT SHEET (blockmodellen.html)

   What a pupil may have beside a problem: the eight steps, the nine kinds
   of model with how each is recognised and worked out, the common
   mistakes, and the words. All of it on the page's own tab and on paper;
   in a lesson the kind the problem is of, or all nine, short, where the
   problem is to choose one.
   ========================================================================== */

const BM_SHEET = (() => {
  'use strict';

  const P = BM_PROBLEMS;
  const D = BM_DRAW;
  const { h, rich, sizedSvg } = BM_DOM;

  /* Each kind: its picture (a card of its chapter), the words it is known
     by, how to work it out, and which of the common mistakes are its own. */
  const SHEET = {
    delhel: { pic: ['delhel', 0], when: 'tillsammans, sammanlagt, totalt, kvar, resten', how: 'Vet du delarna: lägg ihop. Vet du helheten och en del: ta bort delen.', watch: [0] },
    jmf: { pic: ['jmf', 0], when: 'fler än, färre än, mer än, mindre än, skillnad', how: 'Blocken börjar på samma ställe. Skillnaden är biten som sticker ut.', watch: [1, 2] },
    lika: { pic: ['lika', 0], when: 'varje, var, per, styck, dela lika', how: 'En bit · antalet bitar = helheten. Helheten / antalet bitar = en bit.', watch: [3, 0] },
    ggr: { pic: ['ggr', 1], when: 'gånger så många, dubbelt så, hälften så', how: 'Räkna bitarna. 4 bitar → 48, då är 1 bit → 12.', watch: [0, 3] },
    sumdiff: { pic: ['sumdiff', 0], when: 'tillsammans … och … mer än', how: 'Ta bort skillnaden, så blir blocken lika långa. Dela sedan.', watch: [5] },
    brak: { pic: ['brak', 2], when: '[3/5] av …', how: 'Nämnaren: så många lika stora bitar. Täljaren: så många markerade.', watch: [4, 0] },
    rest: { pic: ['rest', 0], when: '… av resten', how: 'Rita ett extrablock under resten och dela det i delar.', watch: [4] },
    fore: { pic: ['fore', 0], when: 'från början, sedan, nu, kvar', how: 'Ett block före och ett efter. Leta efter det som är lika.', watch: [2] },
    forh: { pic: ['forh', 0], when: 'förhållandet 2 : 3, procent', how: '2 : 3 är 2 bitar mot 3. Hela blocket är 100 %.', watch: [0, 3] },
  };
  const MISTAKES = [
    '**Svara på rätt sak.** Har du räknat ut 1 bit? Kolla om frågan gäller 1 bit eller flera.',
    '**Fler än är inte gånger.** 17 fler är en bit till, inte dubbelt så långt.',
    '**Låt blocken börja på samma ställe** när du jämför, annars syns inte skillnaden.',
    '**Lika stora bitar ska se lika stora ut.** Annars lurar bilden dig.',
    '**Av vad?** [3/7] av pärlorna är inte samma sak som [3/7] av de blå pärlorna.',
    '**Dela inte summan mitt itu** när blocken är olika långa. Ta först bort skillnaden.',
  ];
  const WORDLIST = [
    ['Helhet', 'allt tillsammans: hela blocket.'],
    ['Del', 'en bit av helheten. Delar kan vara olika stora.'],
    ['Bit', 'en av flera lika stora delar. De lika stora bitarna är lika stora i alla block i modellen.'],
    ['Annan bit', 'en bit med en egen storlek, till exempel en skillnad.'],
    ['Skillnad', 'hur mycket mer det ena är än det andra: det som sticker ut.'],
    ['Täljare och nämnare', 'i [3/5] är 3 täljaren och 5 nämnaren.'],
    ['Förhållande', '2 : 3 betyder 2 lika stora bitar mot 3.'],
  ];

  /* A kind's small picture: its model without words or numbers. Before
     and after is drawn as a block, an arrow and the block it became. */
  function miniPic(type) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'bm-svg bm-mini is-mini');
    svg.setAttribute('aria-hidden', 'true');
    if (type === 'fore') {
      svg.setAttribute('viewBox', '0 0 72 24');
      svg.setAttribute('width', '72');
      svg.setAttribute('height', '24');
      svg.innerHTML = '<g class="bm-row bm-c0"><rect class="bm-pc is-bit" x="2" y="6" width="22" height="14" rx="2.5"/><rect class="bm-outline" x="2" y="6" width="22" height="14" rx="2.5"/></g>'
        + '<path d="M29 13h9M35 9.5l3.5 3.5-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>'
        + '<g class="bm-row bm-c0"><rect class="bm-pc is-bit" x="43" y="6" width="22" height="14"/><rect class="bm-pc is-del" x="54" y="6" width="16" height="14"/>'
        + '<line class="bm-div is-del" x1="54" y1="6" x2="54" y2="20"/><rect class="bm-outline" x="43" y="6" width="27" height="14" rx="2.5"/></g>';
      return svg;
    }
    const s = SHEET[type] || SHEET.jmf;
    const card = P.LEARN[s.pic[0]][s.pic[1]];
    D.render(svg, Object.assign({}, card.pic, { mini: true, values: {}, miniTotal: type === 'sumdiff' }), { width: 72 });
    return svg;
  }

  /* A kind's picture, how it is recognised and how it is worked out. */
  function about(kind) {
    const s = SHEET[kind];
    return [
      h('div', { class: 'bm-sheet-pic' }, sizedSvg(Object.assign({}, P.LEARN[s.pic[0]][s.pic[1]].pic), 'bm-sheet-svg')),
      h('p', {}, h('b', { text: 'Känn igen: ' }), rich(s.when)),
      h('p', {}, h('b', { text: 'Räkna: ' }), rich(s.how)),
    ];
  }

  /* The whole sheet, in its panel on the page and on paper. */
  function full() {
    const steps = h('ol', { class: 'bm-sheet-steps' }, ...P.STEPS.map(s => h('li', {}, h('span', { class: 'bm-stepnum', text: String(s.n) }), h('span', { text: s.title }))));
    const models = h('div', { class: 'bm-sheet-models' });
    for (const t of P.TYPES) {
      models.append(h('section', { class: 'bm-sheet-model' }, h('h3', { text: t.title }), ...about(t.id)));
    }
    return [
      h('div', { class: 'bm-sheet-head' },
        h('h2', { text: 'Fusklapp' }),
        h('button', { type: 'button', class: 'bm-btn bm-btn-quiet', 'data-on-click': 'bm:printSheet' }, h('span', { icon: 'print' }), 'Skriv ut')),
      h('section', { class: 'bm-sheet-sec' }, h('h3', { text: 'Arbetsgången' }), steps),
      h('section', { class: 'bm-sheet-sec' }, h('h3', { text: 'Modellerna' }), models),
      h('div', { class: 'bm-sheet-two' },
        h('section', { class: 'bm-sheet-sec' }, h('h3', { text: 'Vanliga misstag' }), h('ul', { class: 'bm-sheet-list' }, ...MISTAKES.map(t => h('li', {}, rich(t))))),
        h('section', { class: 'bm-sheet-sec' }, h('h3', { text: 'Ord att kunna' }), h('dl', { class: 'bm-sheet-words' }, ...WORDLIST.flatMap(([w, d]) => [h('dt', { text: w }), h('dd', {}, rich(d))])))),
    ];
  }

  /* Beside a problem of one kind: that kind, and what to look out for. */
  function beside(kind) {
    return h('div', { class: 'bm-cheat' },
      h('section', { class: 'bm-sheet-model' }, h('h3', { text: P.TYPES.find(t => t.id === kind).title }), ...about(kind)),
      h('ul', { class: 'bm-sheet-list' }, ...SHEET[kind].watch.map(i => h('li', {}, rich(MISTAKES[i])))));
  }
  /* Where the model is to be chosen: all nine, a line each. */
  function choosing() {
    return h('ul', { class: 'bm-cheat-all' }, ...P.TYPES.map(t => h('li', {},
      h('span', { class: 'bm-cheat-pic' }, miniPic(t.id)),
      h('span', {}, h('b', { text: t.title }), h('small', {}, rich(SHEET[t.id].when))))));
  }

  return { SHEET, miniPic, full, beside, choosing };
})();
