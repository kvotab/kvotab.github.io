/* ==========================================================================
   RADIONUCLIDE DECAY CHAINS (rdc.html): A NUCLIDE'S CARD

   What the database in use says of one member of the chain, beside the
   chain: its half-life and specific activity, what it decays to and what
   decays to it, the energies of a decay, its dose coefficients, and its part
   in this chain. Opened by a click on its circle, or from its menu; the
   nuclides named in it are ways on, to another member of the chain or to a
   chain of their own. The map of the page's scripts is in rdc.js.
   ========================================================================== */

var CARD = document.getElementById('nuclideCard');
var cardName = null;

function cardIsOpen() {
    return !CARD.hidden;
}

/* The mark on the graph goes with it; the arrow keys go on from its member.
   A chain moved for the card alone, to show the member beside it, moves back. */
var cardMoved = null;   // {from, to}: where the chain was before the card, and since
function hideCard(toGraph) {
    if (CARD.hidden) return;
    /* A browser that gives a pressed button no keyboard (Safari) has it nowhere. */
    var hadFocus = toGraph === true || CARD.contains(document.activeElement);
    CARD.hidden = true;
    cardName = null;
    CY.nodes('.current').removeClass('current');
    var at = CY.pan();
    if (cardMoved && at.x === cardMoved.to.x && at.y === cardMoved.to.y) CY.pan(cardMoved.from);
    cardMoved = null;
    if (hadFocus) GRAPH.focus({ preventScroll: true });
}

/* Any nuclide by its name: where it is in the chain on show, the card goes on
   to it there; otherwise its own chain is drawn. */
function cardWay(name, text) {
    var inChain = !CY.getElementById(name).empty();
    var button = make('button', 'card-way', text || name);
    button.type = 'button';
    if (!inChain) button.classList.add('card-way-out');
    button.setAttribute('aria-label', inChain ? 'To ' + name + ' in this chain' : 'Draw the chain of ' + name);
    button.addEventListener('click', function () {
        if (inChain) goToMember(name);
        else if (!selectExactTreeNode(name, { userInitiated: true })) notifyUser(name + ' has no half-life in ' + DB.label + ', so no chain can start from it.');
    });
    return button;
}

/* A way in or out: the nuclide, how, and the share of the decays. */
function cardBranch(name, mode, share, beside) {
    var row = make('li', 'card-branch');
    row.append(make('span', 'card-mode', modeText(mode)), name === 'SF' ? make('span', 'card-fission', 'fission') : cardWay(name), make('span', 'card-share', share));
    if (beside) row.append(make('span', 'card-beside', beside));
    return row;
}

function cardFacts(facts) {
    var list = make('dl', 'card-facts');
    facts.forEach(function (fact) {
        if (fact[1] === null || fact[1] === undefined) return;
        list.append(make('dt', '', fact[0]), make('dd', '', fact[1]));
    });
    return list;
}

function cardSection(title, content, key) {
    var heading = make('h4', '', title);
    if (key) heading.append(KvotInfo.slot(key));
    return make('section', 'card-section', [heading].concat(content));
}

/* What decays straight to the member, anywhere in the database in use. */
function cardParents(rec) {
    var k = rec.k !== undefined ? rec.k : RE.ICRP_TAGS.indexOf(rec.state);
    var parents = RE.parents(DB.ensdf || icrpData(), rec.Z, rec.A, Math.max(0, k));
    if (!parents.length) return make('p', 'card-none', 'None in ' + DB.label + '.');
    return make('ul', 'card-branches', parents.map(function (parent) {
        return cardBranch(parent.name, parent.mode, branchText(DB.ensdf ? parent : { br: parent.br }), plainLife(parent.life));
    }));
}

/* The energies of a decay, in MeV: what is not given says so rather than 0,
   and what the data sets give only a part of is at least so much. What a
   fission's fragments and neutrons carry has a line where there are fissions. */
function cardEnergies(rec) {
    var whole = rec.energyKnown !== false, fission = fissionEnergy(rec), all = energyPerDecay(rec);
    if (!whole && !(all > 0)) return [make('p', 'card-none', 'The decay data sets give no energies.')];
    var sign = !whole ? '\u2265 ' : rec.energyEstimated ? '\u2248 ' : '';
    var line = function (value, mark) { return value > 0 ? mark + numberText(value, 4) + ' MeV' : '\u2013'; };
    var unsure = rec.fissionKnown === false && !(fission > 0);
    return [cardFacts([['Alpha', line(rec.Alpha_energy, sign)], ['Electrons, beta too', line(rec.Electron_energy, sign)], ['Photons', line(rec.Photon_energy, sign)],
        ['Fission fragments, neutrons', unsure ? 'not known' : fission > 0 ? line(fission, DB.ensdf ? '\u2248 ' : '') : null],
        ['Together', line(all, unsure ? '\u2265 ' : sign)]])];
}

/* The share of the start's decays that come through a member, in words: one
   on a way with no percentage has at least what the other ways bring. */
function reachedText(system, start, name) {
    var i = system.at.get(name), share = Math.min(1, sharesReaching(system, start)[i]), open = sharesOpen(system, start)[i] && share < 0.99995;
    if (open && !(share > 0)) return 'a share of ' + start + '\u2019s decays that is not known';
    return (open ? '\u2265 ' : '') + (share > 0 ? formatBR(share) : '0%') + ' of ' + start + '\u2019s decays';
}

/* The member's part in this chain: how much of the start's decays comes
   through it, and the members counted with it because they are left out. */
function cardPart(rec) {
    var start = CY.nodes().first().id();
    var out = [];
    if (rec.name !== start) {
        out.push(['Reached by', reachedText(systemShown(), start, rec.name)]);
    }
    if (rec.carried && rec.carried.length) {
        var carried = rec.carried.slice().sort(function (a, b) { return b.share - a.share; });
        out.push(['Counted with it', carried.slice(0, 6).map(function (c) { return c.name + ' ' + formatBR(c.share); }).join(', ')
            + (carried.length > 6 ? ' and ' + (carried.length - 6) + ' more' : '')]);
    }
    return out;
}

/* What there is of it, at the start and at the time the circles show. */
function cardAmounts(rec) {
    if (!inventoryGiven()) return [];
    var select = document.getElementById('chartunit'), unit = select.value;
    var now = valuesNow(), i = now.names.indexOf(rec.name);
    var total = now.values.reduce(function (sum, v) { return sum + v; }, 0);
    var text = !decays(rec) && !isAmount(unit) ? '\u2013'
        : numberText(now.values[i], 4) + ' ' + QUANTITY_UNITS[unit] + (total > 0 ? ' (' + (now.values[i] > 0 ? formatBR(now.values[i] / total) : '0%') + ' of the chain\u2019s)' : '');
    var facts = [];
    if (decays(rec)) facts.push(['At the start', numberText(CY.getElementById(rec.name).data('IC'), 4) + ' Bq']);
    facts.push([now.time > 0 ? 'After ' + timeText(now.time) : 'In the circle', text]);
    return facts;
}

function cardAction(text, run) {
    var button = make('button', 'card-action', text);
    button.type = 'button';
    button.addEventListener('click', run);
    return button;
}

/* The Chart of Nuclides' address of the same nuclide: the ICRP 107 file's
   second isomer, n, is m2 there. */
function chartOfNuclidesLink(rec) {
    var link = make('a', 'card-action card-link', 'Chart of Nuclides');
    link.href = './ensdf.html#' + encodeURIComponent(rec.name.replace(/n$/, 'm2'));
    return link;
}

/** The card of a member of the chain on show. */
function showCard(name) {
    var rec = getRn(name);
    if (!rec || CY.getElementById(name).empty()) return;
    closeNodeMenu();
    hideElementInformation();
    cardName = name;
    markMember(name);
    var element = ENSDF_CORE.ELEMENTS[rec.Z];
    var body = document.getElementById('cardBody');
    document.getElementById('cardTitle').textContent = name;
    document.getElementById('cardElement').textContent = (element ? element[1].charAt(0).toUpperCase() + element[1].slice(1) : '') + ' \u00b7 Z\u2009=\u2009' + rec.Z + ', A\u2009=\u2009' + rec.A;

    var radioactive = decays(rec);
    var lambda = radioactive ? Math.LN2 / (rec.Halflife_y * perYear('second')) : 0;
    var facts = [['Half-life', rec.Halflife === '?' ? 'not in ' + DB.label : plainLife(rec.Halflife)]];
    if (radioactive) {
        facts.push(['Decay constant', numberText(lambda, 4) + ' s\u207b\u00b9'],
            ['Specific activity', numberText(1 / quantityFactor(rec, 'Mass'), 4) + ' Bq/g']);
    }
    var content = [cardFacts(facts.concat(cardPart(rec))), make('div', 'card-amounts')];
    if (radioactive) {
        var ways = make('ul', 'card-branches');
        (rec.Progenies || []).forEach(function (progeny) {
            var lines = branchText(progeny).split('\n'), to = progeny.name === 'SF' ? null : getRn(progeny.name);
            ways.append(cardBranch(progeny.name, progeny.mode, lines[0], lines[1] || (to ? plainLife(to.Halflife) : '')));
        });
        content.push(cardSection('Decays to', ways.children.length ? ways : make('p', 'card-none', 'No branch in this chain.')));
    }
    content.push(cardSection('Comes from', cardParents(rec)));
    if (radioactive) {
        content.push(cardSection('Energy of a decay', cardEnergies(rec)));
        content.push(cardSection('Dose coefficients', [cardFacts([
            ['Ingestion, adult', rec.DCC_ing > 0 ? numberText(rec.DCC_ing, 3) + ' Sv/Bq' : 'none'],
            ['External, soil', rec.DCC_ext > 0 ? numberText(rec.DCC_ext, 3) + ' (Sv/s)/(Bq/m\u00b3)' : 'none'],
            ['Taken from', rec.icrp && rec.icrp !== rec.name ? 'ICRP 107\u2019s ' + rec.icrp : null],
        ])], 'sec:dose'));
    }
    body.replaceChildren.apply(body, content);

    var actions = document.getElementById('cardActions');
    actions.replaceChildren();
    if (radioactive) actions.append(cardAction('Initial amount\u2026', function () { updateIC(CY.getElementById(name)); }));
    if (radioactive && name !== CY.nodes().first().id()) {
        actions.append(cardAction('Start the chain here', function () { selectExactTreeNode(name, { userInitiated: true }); }));
    }
    if (radioactive) actions.append(cardAction('Find in the list', function () { findInList(name); }));
    actions.append(chartOfNuclidesLink(rec));
    refreshCard();
    CARD.hidden = false;
    body.scrollTop = 0;
    var from = Object.assign({}, CY.pan());
    showMember(name);
    var to = Object.assign({}, CY.pan());
    if (to.x !== from.x || to.y !== from.y) cardMoved = { from: cardMoved && cardMoved.to.x === from.x && cardMoved.to.y === from.y ? cardMoved.from : from, to: to };
}

/* The amounts follow the inventory, the quantity and the time. */
function refreshCard() {
    if (!cardName) return;
    var facts = cardAmounts(getRn(cardName));
    CARD.querySelector('.card-amounts').replaceChildren.apply(CARD.querySelector('.card-amounts'), facts.length ? [cardFacts(facts)] : []);
}

document.getElementById('cardClose').addEventListener('click', function () { hideCard(true); });
