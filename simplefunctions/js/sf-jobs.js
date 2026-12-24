/* ==========================================================================
   SIMPLEFUNCTIONS.HTML: THE LONG CALCULATIONS, IN STEPS

   What takes longer than a page may stand still, each as a job that is done
   a step at a time:

     run      the Monte Carlo, with the figures of every element
     split    the groundwater alone and the constants alone
     fits     a normal and a skew-normal distribution to every element
     read     the waters of a table that was opened (SFTable.read), which
              takes its time where ionic strengths and free HCO3- have to be
              worked out for thousands of them
     waters   every water of a table by itself: what it leaves out, whether
              it adds up, and its solubilities at the nominal constants

   start(kind, input) gives {total, done, step(ms), result(), transfer(r)}.
   sf-worker.js does a job from beginning to end off the page's thread; the
   page does it itself, a slice at a time, where a worker cannot be started
   (as under file://). Both load this file, so the numbers are the same.

   No page in it: simplefunctions/tests/test-rules.js runs it under Node.
   One global, SFJobs.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./sf-model.js') : root.SFModel, node ? require('./sf-water.js') : root.SFWater,
    node ? require('./sf-results.js') : root.SFResults, node ? require('./sf-table.js') : root.SFTable);
  if (node) module.exports = api;
  root.SFJobs = api;
}(typeof self !== 'undefined' ? self : this, function (SFModel, SFWater, SFResults, SFTable) {
  'use strict';

  function planOf({ data, options }) {
    const plan = SFModel.compile(data, options);
    const error = plan.issues.find((i) => i.severity === 'error');
    if (error) throw new Error(`${error.where}: ${error.message}`);
    return plan;
  }

  /** `one` called until `ms` have gone by or there is no more: whether there is none. */
  function until(ms, more, one) {
    const t = Date.now();
    while (more()) { one(); if (Date.now() - t >= ms) break; }
    return !more();
  }

  /** A run as far as it has come: its realisations, some at a time, and then the figures of one element after another. */
  function running(plan, waters, cfg) {
    const runner = SFModel.createRunner(plan, waters, cfg);
    const summary = [];
    let res = null;
    return {
      summary,
      get res() { return res; },
      get more() { return summary.length < plan.elements.length; },
      get progress() { return 0.95 * runner.progress + 0.05 * summary.length / plan.elements.length; },
      one() {
        if (runner.done < runner.n) { runner.step(200); return; }
        if (!res) res = runner.result();
        summary.push(SFResults.summaryOf(plan, res, summary.length));
      },
    };
  }

  const KINDS = {
    run(input) {
      const plan = planOf(input);
      const r = running(plan, input.waters, input.cfg);
      return {
        total: 1,
        get done() { return r.progress; },
        step: (ms) => until(ms, () => r.more, r.one),
        result: () => ({ res: r.res, summary: r.summary }),
        transfer: ({ res, summary }) => [...res.S, ...res.control, res.waterIndex, res.diag.siCalcite, res.diag.Eh, res.diag.Fe, ...(res.inputs ? res.inputs.values : []), ...summary.map((s) => s.q)],
      };
    },

    split(input) {
      const plan = planOf(input);
      const cfg = { ...input.cfg, keepInputs: false };
      // One after the other: a long run is some hundred megabytes while it is made.
      const out = [];
      let now = running(plan, input.waters, { ...cfg, varyTD: false });
      return {
        total: 2,
        get done() { return out.length + (now ? now.progress : 0); },
        step: (ms) => until(ms, () => !!now, () => {
          now.one();
          if (now.more) return;
          out.push(now.summary);
          now = out.length < 2 ? running(plan, input.waters, { ...cfg, varyTD: true, draw: 'fixed', fixedWater: input.row }) : null;
        }),
        result: () => ({ row: input.row, water: out[0], constants: out[1] }),
        transfer: (r) => [...r.water, ...r.constants].map((s) => s.q),
      };
    },

    fits({ samples }) {
      const fits = [];
      return {
        total: samples.length,
        get done() { return fits.length; },
        step: (ms) => until(ms, () => fits.length < samples.length, () => fits.push(samples[fits.length] ? SFModel.fitDistribution(samples[fits.length]) : null)),
        result: () => fits,
        transfer: () => [],
      };
    },

    read(input) {
      const plan = planOf(input);
      let out = null;
      return {
        total: 1,
        get done() { return out ? 1 : 0; },
        step() { out = SFTable.read(input.table, { ...input.how, plan }); return true; },
        result: () => out,
        transfer: () => [],
      };
    },

    waters(input) {
      const plan = planOf(input);
      const n = input.waters.length;
      const keys = ['I', 'balance', 'Eh', 'pe', 'Fe2', 'calcite', 'siderite'];
      const out = Object.fromEntries(keys.map((k) => [k, new Float64Array(n).fill(NaN)]));
      out.flags = Array.from({ length: n }, () => []);
      out.logS = plan.elements.map(() => new Float64Array(n).fill(NaN));
      out.control = plan.elements.map(() => new Uint8Array(n).fill(255));
      let i = 0;
      return {
        total: n,
        get done() { return i; },
        step: (ms) => until(ms, () => i < n, () => {
          const w = input.waters[i];
          const r = SFWater.report(plan, w);
          out.I[i] = r.I;
          out.balance[i] = r.balance;
          out.flags[i] = r.flags.map((f) => f.key);
          if (r.gw) {
            out.Eh[i] = r.gw.Eh; out.pe[i] = r.gw.pe; out.calcite[i] = r.gw.siCalcite; out.siderite[i] = r.siderite;
            out.Fe2[i] = r.gw.lig[SFModel.LIG.Fe];
            SFModel.evaluateWater(plan, w, plan.nominal, false).elements.forEach((x, e) => { out.logS[e][i] = Math.log10(x.S); if (x.control >= 0) out.control[e][i] = x.control; });
          }
          i++;
        }),
        result: () => out,
        transfer: (r) => [...keys.map((k) => r[k]), ...r.logS, ...r.control],
      };
    },
  };

  function start(kind, input) {
    if (!Object.prototype.hasOwnProperty.call(KINDS, kind)) throw new Error(`there is no such calculation: ${kind}`);
    return KINDS[kind](input);
  }

  /** The buffers behind a list of arrays, each once: what a message hands over instead of copying. */
  const buffers = (arrays) => [...new Set(arrays.filter((a) => a && a.buffer).map((a) => a.buffer))];

  return Object.freeze({ start, buffers });
}));
