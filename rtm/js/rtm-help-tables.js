/* ==========================================================================
   RTM.HTML: THE HELP'S TABLES THAT ARE MADE FROM THE PAGE ITSELF

   What the Help says of a setting's default, of the solver's settings and of
   the examples is read from the page's own tables when the Help is first
   shown, so that it cannot say another thing than the page does:

     settingFacts(name, SETTINGS)   a setting's unit and its default, for the
                                    row the Help's text has for it
     solverRows(keys, topics)       the solver's settings, by their (i) panels
     exampleRows(examples)          the examples, by their groups

   Here are the rules, with no page in them; rtm-ui-help.js puts what they
   give into the Help, and rtm/tests/test-help.js holds the Help's text
   against the same tables in Node.

   One global, RtmHelpTables.
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  root.RtmHelpTables = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** What each setting that is a number is in, {unit} standing for the model's time unit. */
  const UNITS = {
    CELLS: 'cells', LENGTH: 'm', GRID_RATIO: 'times', GRID_POWER: 'none', FACES: 'm', SURFACE_LAYER: 'm', INNER_RADIUS: 'm',
    VELOCITY: 'm per {unit}', POROSITY: 'a share, 0 to 1', EXTRA_CELLS: 'cells',
    TEND: '{unit}', MAX_STEP: '{unit}', TRAVEL_TIME: '{unit}', RTOL: 'a share', ATOL: 'as the amounts are',
    TEMPERATURE: '°C', PRESSURE: 'atm', GAS_VOLUME: 'litres per kg of water', GAS_PRESSURE: 'atm', EVAPORATION: 'a share per {unit}',
    MATRIX_CELLS: 'layers', MATRIX_DEPTH: 'm', MATRIX_FIRST: 'm', MATRIX_POROSITY: 'a share, 0 to 1', MATRIX_DENSITY: 'kg/m³',
    WETTED_SURFACE: 'm² per m³ of water', APERTURE: 'm', TRANSPORT_RESISTANCE: '{unit} per m', PECLET: 'none',
  };

  /** What a setting is without a line of its own, where its number, a nought or nothing, does not say it. */
  const WITHOUT = {
    FACES: 'not given', SURFACE_LAYER: 'as GRID gives it', EXTRA_CELLS: 'worked out', MAX_STEP: 'the solver’s choice',
    METHOD: 'ndf', RTOL: '1e-6', ATOL: '1e-20',
    CLOCK: 'time', CONC_UNIT: 'not said', GAS_VOLUME: 'no gas', GAS_PRESSURE: 'no gas', EVAPORATION: 'none',
    MATRIX_CELLS: 'no rock; 12 once the text says anything of it', MATRIX_DEPTH: 'not given', MATRIX_FIRST: 'worked out', MATRIX_POROSITY: 'not given',
    WETTED_SURFACE: 'not given', APERTURE: 'not given', TRANSPORT_RESISTANCE: 'not given', TRAVEL_TIME: 'by VELOCITY', PECLET: 'by D= alone',
  };

  /** A setting's unit, a blank where it has none, and what it is unless the text says otherwise. */
  function settingFacts(name, SETTINGS) {
    const s = SETTINGS[name];
    if (!s) return null;
    const unit = UNITS[name] === undefined || UNITS[name] === 'none' ? '' : UNITS[name].replace('{unit}', 'time unit');
    return { unit, def: WITHOUT[name] !== undefined ? WITHOUT[name] : String(s.def) };
  }

  /** A panel's text as it reads: `code` and **bold** are marks of the panel's own. */
  const plain = (text) => String(text == null ? '' : text).replace(/\*\*/g, '').replace(/`/g, '');

  /** What the two are unless changed whose panels list choices, or read the text, in place of a default. */
  const UNLESS = { 'set:method': 'NDF', 'set:tend': 'the text’s TEND' };

  /** The solver's settings: { key, name, says, def, allowed }, from the panels of the keys given, in their order. */
  function solverRows(keys, topics) {
    const out = [];
    for (const key of keys) {
      const t = topics[key];
      const topic = typeof t === 'function' ? t() : t;
      if (!topic) continue;
      const fact = (name) => {
        const f = (topic.facts || []).find(([label]) => label === name);
        return f && f[1] !== null && f[1] !== undefined ? plain(f[1]) : '';
      };
      const lead = Array.isArray(topic.lead) ? topic.lead[0] : topic.lead;
      out.push({ key, name: plain(topic.title), says: plain(lead), def: fact('Default') || UNLESS[key] || '', allowed: fact('Allowed') || fact('Least') });
    }
    return out;
  }

  /** The examples by their groups, in their order: [{ group, items: [{ id, label, card }] }]. */
  function exampleRows(examples) {
    const groups = [];
    for (const e of examples) {
      let g = groups.find((x) => x.group === e.group);
      if (!g) { g = { group: e.group, items: [] }; groups.push(g); }
      g.items.push({ id: e.id, label: e.label, card: e.card || e.about || '' });
    }
    return groups;
  }

  /** What an (i) panel says, as one text, for the Help's search: its title, its lead and its sections; not its facts, which go with the state. */
  function panelText(topic) {
    const parts = [topic.title];
    const add = (x) => { if (Array.isArray(x)) x.forEach(add); else if (x !== null && x !== undefined && x !== '') parts.push(String(x)); };
    add(topic.lead);
    for (const s of topic.sections || []) {
      add(s.heading);
      add(s.text);
      add(s.list);
      for (const c of s.choices || []) add([c[0], c[1]]);
    }
    return plain(parts.join(' · '));
  }

  return { UNITS, WITHOUT, UNLESS, settingFacts, solverRows, exampleRows, panelText, plain };
}));
