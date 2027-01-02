/* ==========================================================================
   RADIONUCLIDE DECAY CHAINS (rdc.html): WHAT THE (i) SAY

   The panel the (i) beside a setting opens (kvot-info.js), topic by topic.
   Each ends in a link to the section of the help that says more, by its
   heading's id. The map of the page's scripts is in rdc.js.
   ========================================================================== */

KvotInfo.setup({
    onMore: function (more) { openHelp(more.id); },
    topics: {
        'set:chain': function () {
            var usual = defaultChainSettings(dbKind());
            return {
                kicker: 'Chain settings', title: 'What a chain leaves out',
                lead: 'A chain can hold more members than one wants to see: isomers that live for microseconds, branches that one decay in a million takes. Two settings leave them out of the drawing.',
                sections: [
                    { heading: 'Smallest branch', text: 'A branch smaller than this share of its parent\u2019s decays is not drawn, and neither is what only it leads to. Its decays are then missing from the chart: what is left out this way is lost, not moved.' },
                    { heading: 'Shortest half-life', text: ['A member that lives less than this is left out, and the arrows go straight on to what it decays to, their text saying what they passed through. Nothing is lost: its energies and its dose coefficients are counted with the member that decays to it.',
                        'The nuclide the chain starts from always stays, and so do stable ones.'] },
                ],
                facts: [['The database in use', DB.label], ['Its usual settings', ENSDF_CORE.LIFE_OPTIONS.find(function (o) { return o.id === usual.life; }).text + ', all branches']],
                more: { label: 'The chain settings', id: 'help-settings' },
            };
        },
        'set:quantity': {
            kicker: 'Chart and table', title: 'The quantity shown',
            lead: 'The activity of each member of the chain, or what comes of it. The same quantity fills the circles, each to its member\u2019s share of the whole.',
            sections: [
                { heading: 'How much there is', choices: [
                    ['Activity (Bq)', 'Decays a second.'],
                    ['Amount (mol), mass (g)', 'How much of each nuclide there is. The stable members collect here, and have lines of their own.'],
                ] },
                { heading: 'What it can do to people', choices: [
                    ['Radiotoxicity on ingestion (Sv)', 'The committed effective dose to an adult who swallowed all of it.'],
                    ['External radiotoxicity (Sv\u00b7m\u00b3/s)', 'The activity times the coefficient for standing on soil contaminated to an infinite depth, (Sv/s)/(Bq/m\u00b3). Divided by the volume of the soil it is spread in, it is a dose rate.'],
                ] },
                { heading: 'What it gives off', choices: [
                    ['Energy emission rates (MeV/s)', 'By alpha particles, electrons (beta particles, conversion and Auger electrons), photons, or all of it: these three, and what the fragments and the neutrons of spontaneous fission carry.'],
                    ['Decay heat (W)', 'All of it as a power, as if all of it stayed in the material.'],
                ] },
            ],
            more: { label: 'Dose coefficients and energies', id: 'help-coefficients' },
        },
        'sec:chart': {
            kicker: 'Chart', title: 'Reading and drawing the chart',
            lead: 'One line for each member of the chain, from the initial amounts to the time horizon.',
            sections: [
                { heading: 'On the chart', list: [
                    'The pointer over it fills the circles of the chain to their shares at that time, and lights the circles whose lines it is on.',
                    'A click, or a tap, holds the circles at that time: a dashed line marks it, and the slider under the chain moves it.',
                    'Drag a box to zoom; a double-click shows everything again.',
                    'A click on a name in the legend puts its line away or brings it back, a double-click leaves only that one.',
                ] },
                { heading: 'How it is drawn', choices: [
                    ['Log time', 'Time by powers of ten: a chain has members of days beside members of millennia.'],
                    ['Log quantity', 'The quantity by powers of ten, twelve of them below the greatest value.'],
                    ['Sum', 'A line for all the members together.'],
                ] },
                { text: 'The three are kept for the next visit. The line of a member has its colour and dash from the nuclide\u2019s menu, by a right-click or a tap on its circle.' },
            ],
            more: { label: 'Decay over time', id: 'help-decay' },
        },
        'sec:table': {
            kicker: 'Table', title: 'The start, and the values after it',
            lead: 'A row for each line of the chart: what the nuclide starts with, which can be typed there, and its value at each of the times, in the quantity chosen.',
            sections: [
                { heading: 'The start', list: [
                    'A number in becquerels; in moles or grams where those are the quantity shown. 6.21E12, 6,21e12 and 6 210 000 all read.',
                    'Enter and the arrow keys go up and down the column.',
                    '**1 Bq of** the nuclide the chain starts from, and nothing else.',
                    '**Daughters in equilibrium** gives each daughter that lives shorter than the start the activity it settles at beside it.',
                ] },
                { heading: 'The times', text: 'As many as sixty, with a space between them, in the unit chosen. Left as they are they follow the chart\u2019s time horizon.' },
            ],
            more: { label: 'The table', id: 'help-table' },
        },
        'sec:time': {
            kicker: 'The chain', title: 'The time the circles show',
            lead: 'Each circle is filled to its member\u2019s share of the quantity shown: at the start, or at the time the slider stands at.',
            sections: [
                { list: [
                    'The slider runs from the start to the chart\u2019s time horizon, by powers of ten where the time axis is logarithmic.',
                    'The button before it plays the decay from there to the end.',
                    'A click or a tap on the chart sets the time too.',
                ] },
                { text: 'A stable member has a share only of an amount, in moles or grams.' },
            ],
            more: { label: 'The time in the circles', id: 'help-time' },
        },
        'sec:dose': {
            kicker: 'A nuclide\u2019s data', title: 'Dose coefficients',
            lead: 'Both are the effective dose to an adult, from one becquerel of the nuclide itself: its daughters are members of the chain with coefficients of their own.',
            sections: [
                { choices: [
                    ['Ingestion', 'The dose committed over fifty years by a becquerel swallowed, from ICRP Publication 72. It holds what the daughters that grow in inside the body give.'],
                    ['External, soil', 'The dose rate from soil contaminated evenly to an infinite depth with a becquerel in every cubic metre, from Federal Guidance Report 15 (revised July 2025).'],
                ] },
                { text: 'The same coefficients are used whatever the database. A state that ENSDF has and ICRP 107 does not has none. Where the chain settings leave a member out, its coefficients are counted with the one that decays to it.' },
            ],
            more: { label: 'Dose coefficients and energies', id: 'help-coefficients' },
        },
    },
});
KvotInfo.mount();
