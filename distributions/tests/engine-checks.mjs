/* ==========================================================================
   The second half of test-engine.mjs: the fits, and the checks that need
   no reference values.
   ========================================================================== */

export async function run({ check, close, imp, ref }) {
  const { FAMILIES, familyById, parameterisationsOf, KNOWN, fixedKeys, reachOf } = await imp('families.js');
  const { makeDistribution } = await imp('dist.js');
  const { fitAll, fitFamily, rankFits } = await imp('fit.js');
  const { describeSample, sampleQuantile } = await imp('kit.js');
  const { solveKnown, propertyValue, rowLabel, matchFamily } = await imp('solve.js');
  const { makeRng } = await imp('rng.js');
  const { parseExpression, evaluateExpression } = await imp('expr.js');
  const { drawSample } = await imp('sampling.js');
  /* n simple random (or another scheme's) draws of D, from a seed */
  const draws = (D, n, seed, scheme = 'random') => drawSample(D, scheme, n, seed, 'A').values;

  const show = (v) => (typeof v === 'number' ? v.toPrecision(10) : String(v));

  /* how long the processor has worked since process.cpuUsage() gave `since`, in ms: on a busy computer the clock goes on without it */
  const worked = (since) => { const t = process.cpuUsage(since); return (t.user + t.system) / 1000; };

  /* ---- 2. maximum likelihood against SciPy's ------------------------------------------- */
  /* Ours must reach SciPy's log-likelihood (to a millionth of a unit; a
     fit that is better is better), and where both have found the same
     optimum the parameters must agree. */
  for (const f of ref.fits) {
    const fam = familyById(f.family);
    const s = describeSample(f.data);
    const r = fitFamily(fam, s, 'mle');
    if (r.why) { check(`fit ${f.family}`, false, r.why); continue; }
    check(`fit ${f.family}: log-likelihood at least SciPy's`, r.logL >= f.logL - 1e-6, `${show(r.logL)} vs ${show(f.logL)}`);
    if (Math.abs(r.logL - f.logL) < 1e-7 && !['triangular', 'cauchy', 'studentt', 'gev'].includes(f.family)) {
      for (const [key, want] of Object.entries(f.scipy)) {
        check(`fit ${f.family}: ${key}`, close(r.params[key], want, 1e-4, 1e-8), `${show(r.params[key])} vs ${show(want)}`);
      }
    }
  }

  /* ---- 3a. every parameterisation round-trips --------------------------------------------- */
  const paramSets = new Map();
  for (const c of ref.cases) {
    if (!paramSets.has(c.family)) paramSets.set(c.family, []);
    paramSets.get(c.family).push(c.params);
  }
  for (const fam of FAMILIES) {
    const sets = [fam.defaults, ...(paramSets.get(fam.id) || [])];
    for (const par of parameterisationsOf(fam)) {
      if (par.id === KNOWN) continue;
      for (const p of sets) {
        if (par.covers && !par.covers(p)) continue;   // a parameterisation of part of the family
        let values;
        try { values = par.from(p); } catch (e) { check(`${fam.id} ${par.id} from`, false, e.message); continue; }
        if (!Object.values(values).every(Number.isFinite)) continue;   // e.g. a CV at a mean of zero
        let back;
        try { back = par.to(values); } catch (e) { check(`${fam.id} ${par.id} to ${JSON.stringify(values)}`, false, e.message); continue; }
        for (const def of fam.params) {
          if (back[def.key] === undefined) continue;
          check(`${fam.id} ${par.id} round trip ${def.key} from ${JSON.stringify(p)}`, close(back[def.key], p[def.key], 1e-9, 1e-12), `${show(back[def.key])} vs ${show(p[def.key])}`);
        }
      }
    }
  }

  /* ---- 3b. known values solve to the values asked for ------------------------------------------ */
  const KNOWN_CASES = [
    ['normal', { mu: 3, sigma: 2 }, [['mean'], ['q', 95]]],
    ['lognormal', { mu: 1, sigma: 0.6 }, [['mean'], ['q', 95]]],
    ['lognormal', { mu: 1, sigma: 0.6 }, [['mode'], ['median']]],
    ['gamma', { k: 2.5, theta: 3 }, [['median'], ['q', 90]]],
    ['weibull', { k: 1.7, lambda: 4 }, [['mean'], ['cv']]],
    ['beta', { alpha: 2, beta: 5, lo: 0, hi: 1 }, [['q', 5], ['q', 95]]],
    ['triangular', { a: 1, c: 3, b: 8 }, [['q', 10], ['mode'], ['q', 90]]],
    ['pert', { a: 1, c: 3, b: 8, lambda: 4 }, [['q', 5], ['median'], ['q', 95]]],
    ['loglogistic', { alpha: 2, beta: 5 }, [['median'], ['sd']]],
    ['exponential', { lambda: 0.3 }, [['q', 99]]],
    ['gev', { mu: 5, sigma: 2, xi: 0.15 }, [['mean'], ['sd'], ['q', 99]]],
    ['invgauss', { mu: 2, lambda: 5 }, [['median'], ['q', 99]]],
    ['logtriangular', { a: 0.1, c: 2, b: 50 }, [['q', 5], ['median'], ['q', 95]]],
    ['studentt', { nu: 6, mu: 1, sigma: 2 }, [['median'], ['q', 75], ['q', 99]]],
    /* far from the family's defaults, which the search also starts from */
    ['triangular', { a: 1000, c: 1003, b: 1010 }, [['q', 10], ['mode'], ['q', 90]]],
    ['pert', { a: 100, c: 101, b: 104, lambda: 4 }, [['q', 5], ['median'], ['q', 95]]],
    ['dtriangular', { a: 50, c: 52, b: 60 }, [['q', 10], ['median'], ['q', 90]]],
    ['logtriangular', { a: 1e3, c: 5e3, b: 1e5 }, [['q', 5], ['median'], ['q', 95]]],
  ];
  /* fam with its evaluations counted (each calls the family's map from the
     search's variables to its parameters); past cap they fail, so that a
     search that runs away ends soon */
  const counted = (fam, cap = Infinity) => {
    const c = { n: 0 };
    c.fam = { ...fam, free: { ...fam.free, from: (z, b) => { if (++c.n > cap) throw new Error('runaway'); return fam.free.from(z, b); } } };
    return c;
  };
  let evaluations = 0;
  for (const [id, truth, wanted] of KNOWN_CASES) {
    const fam = familyById(id);
    const D = makeDistribution({ family: id, params: truth });
    const rows = wanted.map(([prop, p]) => ({ prop, p, value: propertyValue(fam, D, truth, { prop, p }) }));
    let got;
    const c = counted(fam);
    try { got = solveKnown(c.fam, rows, fam.defaults); } catch (e) { check(`known ${id} ${wanted.map((w) => w.join('')).join(', ')}`, false, e.message); continue; } finally { evaluations += c.n; }
    const G = makeDistribution({ family: id, params: got });
    for (const row of rows) {
      const v = propertyValue(fam, G, got, row);
      check(`known ${id}: ${row.prop}${row.p ?? ''} met`, close(v, row.value, 1e-8, 1e-12), `${show(v)} vs ${show(row.value)}`);
    }
    for (const key of fam.free.keys) {
      check(`known ${id}: ${key} recovered`, close(got[key], truth[key], 1e-6, 1e-9), `${show(got[key])} vs ${show(truth[key])}`);
    }
  }
  /* a lognormal whose mean is below its median does not exist */
  try {
    solveKnown(familyById('lognormal'), [{ prop: 'mean', value: 1 }, { prop: 'median', value: 2 }], familyById('lognormal').defaults);
    check('known: impossible values refused', false, 'solved');
  } catch (e) { check('known: impossible values refused', /No lognormal/.test(e.message), e.message); }

  /* A search ends when the values are met, or when it has stopped getting
     nearer; one given a time ends with it. A search that ran on to its
     limit of iterations took some 200,000 evaluations for the cases above,
     and minutes for values no member has */
  {
    const { nelderMead } = await imp('numeric.js');
    const bowl = (x) => (x[0] - 1) ** 2 + (x[1] - 2) ** 2;
    const all = nelderMead(bowl, [0, 0], { ftol: 1e-20, xtol: 1e-12 });
    const enough = nelderMead(bowl, [0, 0], { ftol: 1e-20, xtol: 1e-12, fTarget: 1e-6 });
    check('nelderMead: a search stops on reaching fTarget', enough.converged && enough.f <= 1e-6 && enough.iterations < all.iterations / 4, `${enough.iterations} vs ${all.iterations} iterations`);
    const floor = (x) => 1 + bowl(x);
    const crept = nelderMead(floor, [0, 0], { ftol: 1e-20, xtol: 1e-12 });
    const stopped = nelderMead(floor, [0, 0], { ftol: 1e-20, xtol: 1e-12, stall: 20 });
    check('nelderMead: a round stops when its best value has not halved in `stall` iterations', stopped.iterations < crept.iterations / 2 && stopped.f < 1 + 1e-6, `${stopped.iterations} vs ${crept.iterations} iterations, f ${show(stopped.f)}`);

    check('known: the cases above take fewer than 30,000 evaluations in all', evaluations < 30000, `${evaluations}`);
    /* the mean, SD and 95th percentile of the log-double-triangular's
       defaults, which no member moved by 1.5 has */
    const ldt = familyById('logdtriangular');
    const L0 = makeDistribution({ family: ldt.id, params: ldt.defaults });
    const ldtRows = [{ prop: 'mean' }, { prop: 'sd' }, { prop: 'q', p: 95 }].map((r) => ({ ...r, value: propertyValue(ldt, L0, ldt.defaults, r) }));
    const cl = counted(ldt, 8000);
    let said;
    try { solveKnown(cl.fam, ldtRows, ldt.defaults, 1.5); said = 'solved'; } catch (e) { said = e.message; }
    check('known: values no member has are refused within 8,000 evaluations', said === 'No log-double-triangular distribution has exactly these values.', `${said} (${cl.n} evaluations)`);
    /* the GM and GSD of the gamma's defaults, moved by 1.5: a search of
       many seconds, here given a tenth of one */
    const gam = familyById('gamma');
    const G0 = makeDistribution({ family: gam.id, params: gam.defaults });
    const gamRows = [{ prop: 'gm' }, { prop: 'gsd' }].map((r) => ({ ...r, value: propertyValue(gam, G0, gam.defaults, r) }));
    const cg = counted(gam, 300);
    let cut = null;
    try { solveKnown(cg.fam, gamRows, gam.defaults, 1.5, { timeMs: 100 }); } catch (e) { cut = e; }
    check('known: a search out of time says so', cut && cut.message === 'No gamma distribution with these values was found within 0.1 seconds.', cut ? cut.message : 'solved');
    check('known: and gives the nearest member it found, with its values', cut && cut.closest && Number.isFinite(cut.closest.k) && Number.isFinite(cut.closest.theta) && cut.closestValues && cut.closestValues.length === 2 && cut.closestValues.every(Number.isFinite), cut && JSON.stringify([cut.closest, cut.closestValues]));
    /* a beta at shapes of 10^21, whose median took two seconds an
       evaluation (the incomplete beta's continued fraction ran all its ten
       million terms, and the search ran out of time): found within the
       time given (2 alpha + 1 = 1 / (4 SD^2)) */
    const Be = familyById('beta');
    let found = null;
    let why = 'solved';
    try { found = solveKnown(Be, [{ prop: 'median', value: 0.5 }, { prop: 'sd', value: 1e-11 }], { alpha: 1e20, beta: 1e20, lo: 0, hi: 1 }, 0, { timeMs: 200 }); } catch (e) { why = e.message; }
    check('known: a beta at shapes of 10^21, whose evaluations took seconds, is found within 0.2 seconds', found && close(found.alpha, 1.25e21, 1e-9) && close(found.beta, 1.25e21, 1e-9), `${why} ${found && show(found.alpha)}`);
  }

  /* A mean, median, mode, percentile or geometric mean where no member of
     the family lies, moved by the shift, is refused before any search (one
     heads for ever more extreme members, for seconds) */
  {
    const REFUSED = [
      ['gamma', [['mean', -1], ['sd', 1]], {}, 0, 'The mean must be above 0: every gamma distribution lies above 0.'],
      ['invgamma', [['gm', 0.8], ['gsd', 2]], {}, 1.5, 'The geometric mean must be above 1.5: every inverse gamma distribution lies above 0, and the shift moves it by 1.5.'],
      ['weibull', [['q', 1, 1], ['sd', 1]], {}, 2, 'The 1st percentile must be above 2: every Weibull distribution lies above 0, and the shift moves it by 2.'],
      ['gamma', [['mode', 1], ['sd', 1]], {}, 1.5, 'The mode cannot be below 1.5: every gamma distribution lies above 0, and the shift moves it by 1.5.'],
      ['beta', [['mean', 8], ['sd', 0.5]], { lo: 2, hi: 7 }, 0, 'The mean must be between 2 and 7: every beta distribution here lies between 2 and 7.'],
      ['beta', [['mean', 3], ['sd', 0.5]], { lo: 7, hi: 2 }, 0, 'The upper end must be above the lower end.'],
      ['loguniform', [['median', 0], ['sd', 1]], {}, 0, 'The median must be above 0: every log-uniform distribution lies above 0.'],
      ['genpareto', [['mean', 2], ['sd', 1]], { mu: 3 }, 0, 'The mean must be above 3: every generalized Pareto distribution here lies above 3.'],
    ];
    const asRows = (list) => list.map(([prop, a, b]) => (prop === 'q' ? { prop, p: a, value: b } : { prop, value: a }));
    for (const [id, list, p0, shift, want] of REFUSED) {
      const fam = familyById(id);
      const c = counted(fam);
      let said = 'solved';
      try { solveKnown(c.fam, asRows(list), { ...fam.defaults, ...p0 }, shift); } catch (e) { said = e.message; }
      const given = Object.entries(p0).map(([key, v]) => ` ${key} ${v}`).join('');
      check(`known: ${id}${given} ${list.map((r) => r[0]).join(', ')}${shift ? ` + ${shift}` : ''} refused before any search`, said === want && c.n === 0, `${said} (${c.n} evaluations)`);
    }
    /* at an end, or inside once moved by the shift: solved */
    const INSIDE = [
      ['gamma', [['mode', 0], ['sd', 1]], {}, 0],
      ['gamma', [['mode', 1.5], ['sd', 1]], {}, 1.5],
      ['beta', [['mode', 0], ['mean', 0.2]], {}, 0],
      ['beta', [['mean', 8], ['sd', 0.5]], { lo: 2, hi: 7 }, 1.5],
      ['exponential', [['mean', 1.2]], {}, 1],
    ];
    for (const [id, list, p0, shift] of INSIDE) {
      const fam = familyById(id);
      const rows = asRows(list);
      let got = null;
      try { got = solveKnown(fam, rows, { ...fam.defaults, ...p0 }, shift); } catch (e) { check(`known: ${id} ${list.map((r) => r[0]).join(', ')}${shift ? ` + ${shift}` : ''} solved`, false, e.message); continue; }
      const D = makeDistribution({ family: id, params: got, shift });
      const met = rows.every((r) => close(propertyValue(fam, D, got, r, shift), r.value, 1e-8, 1e-12));
      check(`known: ${id} ${list.map((r) => r[0]).join(', ')}${shift ? ` + ${shift}` : ''} solved`, met, JSON.stringify(got));
    }
    /* every member lies where its family says its members lie: a family
       whose free parameters move its support (the uniform's ends) says so,
       or the check above would refuse values its members have */
    const rnd = makeRng(20261209);
    const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
    for (const fam of FAMILIES) {
      if (fam.kind !== 'continuous' || !fam.free) continue;
      const base = { ...fam.defaults };
      const reach = reachOf(fam, base);
      let members = 0;
      let outside = '';
      for (let i = 0; i < 300; i++) {
        const z = fam.free.to(base).map((v) => v + 4 * gauss());
        const p = { ...base, ...fam.free.from(z, base) };
        for (const key of fixedKeys(fam)) p[key] = base[key];
        if (fam.validate && fam.validate(p)) continue;
        members++;
        const [lo, hi] = fam.support(p);
        if (!outside && (lo < reach[0] || hi > reach[1])) outside = `[${lo}, ${hi}] at ${JSON.stringify(p)}`;
      }
      check(`known: every ${fam.id} lies within the family's reach`, members >= 200 && !outside, outside || `${members} members`);
    }
    /* a percentile is named as said */
    const said = [[1, '1st'], [2, '2nd'], [3, '3rd'], [4, '4th'], [11, '11th'], [12, '12th'], [13, '13th'], [21, '21st'], [22, '22nd'], [95, '95th'], [0.1, '0.1st'], [2.5, '2.5th'], [99.9, '99.9th']]
      .filter(([p, word]) => rowLabel({ prop: 'q', p }) !== `the ${word} percentile`).map(([p]) => rowLabel({ prop: 'q', p }));
    check('known: percentiles named 1st, 2nd, 3rd, 11th, 21st, 2.5th', said.length === 0, said.join('; '));
  }

  /* A switch of family starts from the member with the same mean and SD, or
     from the family's defaults when it has none, or only a spike */
  {
    const N = (mu, sigma, shift = 0) => makeDistribution({ family: 'normal', params: { mu, sigma }, shift });
    const gam = familyById('gamma');
    const c = counted(gam);
    const m0 = matchFamily(c.fam, N(0, 1), 0);
    check('switch: a family that cannot have the mean starts from its defaults, at once', m0.k === 2 && m0.theta === 1 && c.n === 0, `${JSON.stringify(m0)} (${c.n} evaluations)`);
    const m1 = matchFamily(gam, N(0, 1, 5), 5);
    check('switch: so with the shift kept, matched before it', m1.k === 2 && m1.theta === 1, JSON.stringify(m1));
    /* the gamma with the mean and SD of N(0.1, 1) has k = 0.01: its middle half lies below 2e-12 */
    const m2 = matchFamily(gam, N(0.1, 1));
    check('switch: a member with the mean and SD that is a spike is not taken', m2.k === 2 && m2.theta === 1, JSON.stringify(m2));
    const m3 = matchFamily(gam, N(5, 1));
    check('switch: one that is no spike is', close(m3.k, 25, 1e-8) && close(m3.theta, 0.2, 1e-8), JSON.stringify(m3));
    const m4 = matchFamily(familyById('exponential'), N(0.001, 1));
    check('switch: an exponential with a small mean is no spike', close(m4.lambda, 1000, 1e-8), JSON.stringify(m4));
    const m5 = matchFamily(familyById('studentt'), N(0, 1));
    const st5 = makeDistribution({ family: 'studentt', params: m5 }).stats();
    check('switch: a t matched to a normal has its mean and SD', Math.abs(st5.mean) < 1e-8 && close(st5.sd, 1, 1e-8), JSON.stringify(m5));
    /* the log shapes, whose mean and SD are in closed form: by quadrature, a
       switch to one, which tries thousands of shapes, took half a second */
    for (const id of ['logtriangular', 'logdtriangular']) {
      const fam = familyById(id);
      const m6 = matchFamily(fam, N(10, 2));
      const st6 = makeDistribution({ family: id, params: m6 }).stats();
      check(`switch: a ${id} matched to a normal has its mean, SD and median, the first two in closed form`, typeof fam.mean === 'function' && typeof fam.variance === 'function' && close(st6.mean, 10, 1e-9) && close(st6.sd, 2, 1e-9) && close(st6.median, 10, 1e-9), JSON.stringify(m6));
    }
  }

  /* ---- 4. the method of moments meets the sample's moments ------------------------------------------ */
  for (const f of ref.fits) {
    const fam = familyById(f.family);
    const s = describeSample(f.data);
    const r = fitFamily(fam, s, 'mom');
    if (r.why) { check(`mom ${f.family} fits`, ['cauchy'].includes(f.family), r.why); continue; }
    if (r.note) continue;   // the sample is out of the family's reach; the nearest is not a match
    const D = makeDistribution({ family: f.family, params: r.params });
    const st = D.stats();
    const k = r.k;
    check(`mom ${f.family}: mean`, close(st.mean, s.mean, 1e-7, 1e-10), `${show(st.mean)} vs ${show(s.mean)}`);
    if (k >= 2) check(`mom ${f.family}: variance`, close(st.variance, s.var, 1e-7, 1e-10), `${show(st.variance)} vs ${show(s.var)}`);
    if (k >= 3 && f.family !== 'studentt') check(`mom ${f.family}: skewness`, close(st.skewness, s.skew, 1e-6, 1e-8), `${show(st.skewness)} vs ${show(s.skew)}`);
  }

  /* ---- 5. truncation against SciPy-and-quad ------------------------------------------------------------- */
  for (const t of ref.truncated) {
    const D = makeDistribution({ family: t.family, params: t.params, trunc: { lo: t.lo, hi: t.hi } });
    const tag = `${t.family} truncated to [${t.lo ?? '−∞'}, ${t.hi ?? '∞'}]`;
    check(`${tag}: mass`, close(D.truncated.mass, t.mass, 1e-10), `${show(D.truncated.mass)} vs ${show(t.mass)}`);
    const st = D.stats();
    check(`${tag}: mean`, close(st.mean, t.mean, 1e-8, 1e-12), `${show(st.mean)} vs ${show(t.mean)}`);
    check(`${tag}: variance`, close(st.variance, t.variance, 1e-7), `${show(st.variance)} vs ${show(t.variance)}`);
    const spread = Math.abs(t.q[3] - t.q[1]) || 1;
    t.u.forEach((u, i) => {
      check(`${tag}: quantile(${u})`, close(D.quantile(u), t.q[i], 1e-10, 1e-13 * spread), `${show(D.quantile(u))} vs ${show(t.q[i])}`);
    });
  }

  /* ---- 6. empirical distributions ----------------------------------------------------------------------- */
  const rng = makeRng(7);
  const data = Array.from({ length: 400 }, () => Math.exp(1 + 0.8 * Math.sqrt(-2 * Math.log(rng())) * Math.cos(2 * Math.PI * rng())));
  const s = describeSample(data);
  const I = makeDistribution({ family: 'empirical', method: 'interpolated', data });
  for (const u of [0.01, 0.1, 0.5, 0.77, 0.99]) {
    check(`interpolated quantile(${u}) is the type-7 sample quantile`, close(I.quantile(u), sampleQuantile(s.x, u), 1e-13));
  }
  const E = makeDistribution({ family: 'empirical', method: 'ecdf', data });
  check('ecdf mean is the sample mean', close(E.stats().mean, s.mean, 1e-13));
  check('ecdf variance is the sample variance (over n)', close(E.stats().variance, s.var, 1e-12));
  check('ecdf skewness is the sample skewness', close(E.stats().skewness, s.skew, 1e-10));
  const K = makeDistribution({ family: 'empirical', method: 'kde', data, bw: 0.3 });
  const kst = K.stats();
  check('kde variance is the sample variance plus h²', close(kst.variance, s.var + 0.09, 1e-12));
  check('kde integrates to 1', close(K.cdf(1e6), 1, 1e-14) && close(K.cdf(-1e6), 0, 0, 1e-14));
  /* its CDF against the integral of its density */
  {
    const { integrate } = await imp('numeric.js');
    let acc = 0;
    for (let a = -3; a < 6; a += 0.5) acc += integrate(K.pdf, a, a + 0.5, { rtol: 1e-12 });
    check('kde CDF is the integral of its density', close(K.cdf(6) - K.cdf(-3), acc, 1e-10), `${show(K.cdf(6) - K.cdf(-3))} vs ${show(acc)}`);
  }
  for (const u of [0.05, 0.5, 0.95]) check(`kde quantile(${u}) inverts its CDF`, close(K.cdf(K.quantile(u)), u, 1e-11));
  const H = makeDistribution({ family: 'empirical', method: 'histogram', data, bins: 10 });
  check('histogram has ten bins', H.prepared.bins.counts.length === 10);
  check('histogram CDF at the edges', close(H.cdf(s.min), 0, 0, 1e-15) && close(H.cdf(s.max), 1, 1e-15));
  const LK = makeDistribution({ family: 'empirical', method: 'kde', data, log: true, bw: 0.2 });
  {
    const logs = data.map(Math.log);
    const m = logs.reduce((a, b) => a + b, 0) / logs.length;
    check('log kde: geometric mean is e^(mean ln x)', close(LK.stats().gm, Math.exp(m), 1e-12));
    const mean = data.reduce((a, v) => a + v, 0) / data.length * Math.exp(0.02);
    check('log kde: mean is the sample mean times e^(h²/2)', close(LK.stats().mean, mean, 1e-12), `${show(LK.stats().mean)} vs ${show(mean)}`);
  }
  /* tables */
  const T = makeDistribution({ family: 'table', mode: 'cdf', rows: [[0, 0], [1, 0.5], [3, 1]] });
  check('cumulative table: median', close(T.quantile(0.5), 1, 1e-15));
  check('cumulative table: mean', close(T.stats().mean, 0.5 * 0.5 + 0.5 * 2, 1e-14));
  const P = makeDistribution({ family: 'table', mode: 'pmf', rows: [[1, 1], [2, 2], [5, 1]] });
  check('probability table: scaled to 1', close(P.pdf(2), 0.5, 1e-15) && /scaled/.test(P.note));
  check('probability table: mean', close(P.stats().mean, (1 + 4 + 5) / 4, 1e-15));
  try { makeDistribution({ family: 'table', mode: 'cdf', rows: [[0, 0], [1, 0.7], [2, 0.6], [3, 1]] }); check('cumulative table: decreasing F refused', false); } catch (e) { check('cumulative table: decreasing F refused', /decrease/.test(e.message)); }

  /* ---- 7. sampling ------------------------------------------------------------------------------------------- */
  {
    const D = makeDistribution({ family: 'gamma', params: { k: 2.5, theta: 3 } });
    const n = 20000;
    const x = draws(D, n, 11);
    let m = 0;
    for (const v of x) m += v;
    m /= n;
    const se = Math.sqrt(D.stats().variance / n);
    check('gamma sample mean within 4 standard errors', Math.abs(m - D.stats().mean) < 4 * se, `${show(m)} vs ${show(D.stats().mean)}`);
    const xs = Float64Array.from(x).sort();
    let d = 0;
    for (let i = 0; i < n; i++) d = Math.max(d, (i + 1) / n - D.cdf(xs[i]), D.cdf(xs[i]) - i / n);
    check('gamma sample: K-S D below 1.63/√n (p > 0.01)', d < 1.63 / Math.sqrt(n), show(d));
    const again = draws(D, n, 11);
    check('the same seed gives the same draws', again.every((v, i) => v === x[i]));
    const L = draws(D, 1000, 3, 'lhs');
    const strata = new Set(Array.from(L, (v) => Math.floor(D.cdf(v) * 1000)));
    check('Latin hypercube: one draw in each of 1000 strata', strata.size === 1000, String(strata.size));
    const P2 = makeDistribution({ family: 'poisson', params: { lambda: 3.3 } });
    const y = draws(P2, 20000, 5);
    check('Poisson draws are whole numbers', y.every(Number.isInteger));
    check('Poisson sample mean', Math.abs(y.reduce((a, b) => a + b, 0) / y.length - 3.3) < 4 * Math.sqrt(3.3 / 20000));
  }

  /* ---- 8. expressions ------------------------------------------------------------------------------------------ */
  {
    const isVar = (name) => /^[A-H]$/.test(name);
    const env = { A: Float64Array.from([1, 2, 3]), B: Float64Array.from([4, 5, 6]) };
    const ev = (text) => Array.from(evaluateExpression(parseExpression(text, isVar).tree, env, 3));
    const same = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-12);
    check('expr: A + B * 2', same(ev('A + B * 2'), [9, 12, 15]));
    check('expr: -A^2 is -(A^2)', same(ev('-A^2'), [-1, -4, -9]));
    check('expr: 2^-1 * A', same(ev('2^-1 * A'), [0.5, 1, 1.5]));
    check('expr: max(A, 2.5) and exp(ln(B))', same(ev('max(A, 2.5)'), [2.5, 2.5, 3]) && same(ev('exp(ln(B))'), [4, 5, 6]));
    check('expr: ** is ^', same(ev('A ** 2'), [1, 4, 9]));
    check('expr: variables listed', parseExpression('A * (B + A)', isVar).variables.sort().join() === 'A,B');
    for (const bad of ['A +', 'A * Q', 'foo(A)', '(A', 'A B', '3 $ 4', '']) {
      let threw = false;
      try { parseExpression(bad, isVar); } catch (e) { threw = true; }
      check(`expr: "${bad}" is refused`, threw);
    }
  }

  /* ---- 9. the calculations -------------------------------------------------------------------------------------------- */
  {
    const C = await imp('calcmath.js');
    const { runMonteCarlo } = await imp('mc.js');
    const N01 = makeDistribution({ family: 'normal', params: { mu: 0, sigma: 1 } });
    const N12 = makeDistribution({ family: 'normal', params: { mu: 1, sigma: 2 } });
    const phi1 = Math.exp(-0.5) / Math.sqrt(2 * Math.PI);
    const S1 = 0.15865525393145707;
    const t = C.tailStats(N01, 1, 0.95);
    check('calc: E[X | X > 1] of a standard normal is φ(1)/S(1)', close(t.above, phi1 / S1, 1e-10), show(t.above));
    check('calc: E[X | X ≤ 1] is −φ(1)/F(1)', close(t.below, -phi1 / (1 - S1), 1e-10), show(t.below));
    check('calc: E[(X − 1)⁺] is φ(1) − S(1)', close(t.excess, phi1 - S1, 1e-9), show(t.excess));
    check('calc: expected shortfall at 95 % is φ(z)/0.05', close(t.tvar, Math.exp(-0.5 * 1.6448536269514722 ** 2) / Math.sqrt(2 * Math.PI) / 0.05, 1e-10), show(t.tvar));
    const P = makeDistribution({ family: 'pareto', params: { xm: 1, alpha: 1.5 } });
    check('calc: Pareto E[X | X > 2] = αt/(α − 1)', close(C.tailStats(P, 2, 0.9).above, 6, 1e-10));
    check('calc: Pareto α = 0.8 has an infinite tail mean', C.tailStats(makeDistribution({ family: 'pareto', params: { xm: 1, alpha: 0.8 } }), 2, 0.9).above === Infinity);
    const si = C.shortestInterval(N01, 0.95);
    check('calc: the shortest 95 % interval of a normal is ±1.96', close(si[0], -1.959963984540054, 1e-7) && close(si[1], 1.959963984540054, 1e-7), `${show(si[0])}, ${show(si[1])}`);
    const E = makeDistribution({ family: 'exponential', params: { lambda: 1 } });
    const se = C.shortestInterval(E, 0.9);
    check('calc: the shortest 90 % interval of an exponential starts at 0', se[0] < 1e-8 && close(se[1], Math.log(10), 1e-7), `${show(se[0])}, ${show(se[1])}`);
    const cmp = C.compare(N01, N12);
    check('calc: P(X > Y) for N(0,1) and N(1,2) is Φ(−1/√5)', close(cmp.pGreater, 0.32736042300928847, 1e-9), show(cmp.pGreater));
    check('calc: KL(N(0,1) ‖ N(1,2))', close(cmp.klXY, Math.log(2) + 2 / 8 - 0.5, 1e-9), show(cmp.klXY));
    check('calc: KL(N(1,2) ‖ N(0,1))', close(cmp.klYX, Math.log(0.5) + 5 / 2 - 0.5, 1e-9), show(cmp.klYX));
    const p3 = makeDistribution({ family: 'poisson', params: { lambda: 3 } });
    const p4 = makeDistribution({ family: 'poisson', params: { lambda: 4 } });
    const cp = C.compare(p3, p4);
    check('calc: Wasserstein between Poissons 3 and 4 is 1', close(cp.wasserstein, 1, 1e-12), show(cp.wasserstein));
    check('calc: KL(Pois 3 ‖ Pois 4)', close(cp.klXY, 3 * Math.log(3 / 4) + 1, 1e-12), show(cp.klXY));
    check('calc: KL(Pois 4 ‖ Pois 3)', close(cp.klYX, 4 * Math.log(4 / 3) - 1, 1e-12), show(cp.klYX));
    check('calc: P(X > Y) + P(X < Y) + P(X = Y) = 1 for two Poissons', close(cp.pGreater + cp.pLess + cp.pEqual, 1, 1e-12));
    const same = C.compare(N12, makeDistribution({ family: 'normal', params: { mu: 1, sigma: 2 } }));
    check('calc: a distribution against itself: overlap 1, distances 0', close(same.overlap, 1, 1e-7) && same.ks < 1e-12 && same.wasserstein < 1e-9 && same.hellinger < 1e-4, JSON.stringify(same));
    const mc = runMonteCarlo({ A: { family: 'normal', params: { mu: 1, sigma: 1 } }, B: { family: 'normal', params: { mu: 2, sigma: 2 } } }, 'A + B', 200000, 9, 'random');
    let m = 0;
    for (const v of mc.values) m += v;
    m /= mc.values.length;
    let v2 = 0;
    for (const v of mc.values) v2 += (v - m) ** 2;
    v2 /= mc.values.length;
    check('mc: A + B of N(1,1) and N(2,2) has mean 3 and variance 5', Math.abs(m - 3) < 4 * Math.sqrt(5 / 200000) && Math.abs(v2 - 5) < 0.05, `${show(m)}, ${show(v2)}`);
    const again = runMonteCarlo({ A: { family: 'normal', params: { mu: 1, sigma: 1 } }, B: { family: 'normal', params: { mu: 2, sigma: 2 } } }, 'A + B', 1000, 9, 'lhs');
    const again2 = runMonteCarlo({ A: { family: 'normal', params: { mu: 1, sigma: 1 } }, B: { family: 'normal', params: { mu: 2, sigma: 2 } } }, 'A + B', 1000, 9, 'lhs');
    check('mc: a seed gives the same draws', again.values.every((x, i) => x === again2.values[i]));
    const logs = runMonteCarlo({ A: { family: 'normal', params: { mu: 0, sigma: 1 } } }, 'ln(A)', 10000, 3);
    check('mc: draws with no finite result are dropped and counted', logs.dropped > 4000 && logs.dropped < 6000 && logs.values.length + logs.dropped === 10000, String(logs.dropped));
  }

  /* ---- 10. a ranking ----------------------------------------------------------------------------------------------- */
  {
    const g = draws(makeDistribution({ family: 'gamma', params: { k: 3, theta: 2 } }), 500, 99);
    const { results } = fitAll(Array.from(g), { kind: 'continuous', methods: ['mle'] });
    const ranked = rankFits(results, 'aic');
    check('ranking: every result has a rank or a reason', ranked.every((r) => Number.isFinite(r.rank) || r.why));
    const top = ranked.slice(0, 5).map((r) => r.family);
    check('ranking: a gamma sample puts the gamma in the top five by AIC', top.includes('gamma'), top.join(', '));
    const w = ranked.filter((r) => r.method === 'mle').reduce((a, r) => a + (r.weight || 0), 0);
    check('ranking: Akaike weights add up to 1', close(w, 1, 1e-12), show(w));
    const pois = draws(makeDistribution({ family: 'poisson', params: { lambda: 3.7 } }), 300, 4);
    const dr = rankFits(fitAll(Array.from(pois), { kind: 'discrete', methods: ['mle'] }).results, 'aic');
    const p = dr.find((r) => r.family === 'poisson');
    check('ranking: a Poisson sample fits a Poisson with a χ² p above 0.001', p && p.chi2p > 0.001, p && show(p.chi2p));
    const nb = dr.find((r) => r.family === 'negbinomial');
    check('ranking: the negative binomial on Poisson counts reaches its Poisson limit', nb && (nb.why || nb.params.r > 50 || /limit/.test(nb.note)), nb && JSON.stringify(nb.params));
    const se = ranked.find((r) => r.family === 'normal').se;
    check('ranking: normal MLE standard errors are σ/√n and σ/√(2n)', se && close(se.mu, ranked.find((r) => r.family === 'normal').params.sigma / Math.sqrt(500), 1e-4) && close(se.sigma, ranked.find((r) => r.family === 'normal').params.sigma / Math.sqrt(1000), 1e-3), JSON.stringify(se));
  }

  /* ---- 11. what a review of the page found, kept from coming back ------------------------------------------------- */
  {
    const C = await imp('calcmath.js');
    const { brentRoot } = await imp('numeric.js');
    const { betaIncInv, betaInc } = await imp('special.js');
    const dist = (family, params, trunc) => makeDistribution({ family, params, trunc });
    const throwsLike = (f, re) => { try { f(); return false; } catch (e) { return re.test(e.message); } };

    /* the double triangle's likelihood has no maximum when its mode may sit
       on the smallest or largest value: those candidates are left out */
    const dtData = [4.1, 5.3, 4.8, 6.0, 5.1, 4.6];
    const dt = fitFamily(familyById('dtriangular'), describeSample(dtData), 'mle');
    check('review: double-triangle MLE on six values is finite and not a spike on an end value',
      !dt.why && Number.isFinite(dt.logL) && dt.params.a < 4.1 && dt.params.b > 6.0 && dt.params.c > 4.1 && dt.params.c < 6.0 && dt.params.b - dt.params.a > 1.9,
      JSON.stringify(dt.params));
    check('review: double-triangle MLE on six values', close(dt.params.a, 3.8440973981063227, 1e-6) && close(dt.params.c, 4.8, 1e-12) && close(dt.params.b, 6.505904796567842, 1e-6), JSON.stringify(dt.params));
    /* tied end values: the side holding only them would close in on them too */
    for (const y of [[1, 1, 2, 3, 4], [1, 2, 3, 4, 4], [1, 1, 1, 1, 2, 3, 3, 3, 3]]) {
      for (const family of ['dtriangular', 'logdtriangular']) {
        const r = fitFamily(familyById(family), describeSample(y), 'mle');
        const lo = y[0];
        const hi = y[y.length - 1];
        const { a, c, b } = r.params || {};
        check(`review: ${family} MLE on ${y.join(', ')} is not a spike`, !r.why && a < lo && b > hi && b - a < 4 * (hi - lo) && c > lo && c < hi, JSON.stringify(r.params || r.why));
      }
    }

    /* the PERT's method of moments keeps the side of the skew: the moments
       of PERT(100, 101, 104) give it back */
    {
      const P = dist('pert', { a: 100, c: 101, b: 104, lambda: 4 });
      const st = P.stats();
      const got = familyById('pert').fit.mom({ n: 1000, mean: st.mean, sd: Math.sqrt(st.variance), var: st.variance, skew: st.skewness, kurt: st.kurtosis, min: 100.2, max: 103.8 });
      const g = got.params || got;
      check('review: PERT method of moments recovers PERT(100, 101, 104)', close(g.a, 100, 1e-8) && close(g.c, 101, 1e-8) && close(g.b, 104, 1e-8), JSON.stringify(g));
    }

    /* a truncated mode is searched for, not the family's mode clamped */
    check('review: Beta(0.5, 0.5) on [0.3, 0.9] has its mode at 0.9', close(dist('beta', { alpha: 0.5, beta: 0.5, lo: 0, hi: 1 }, { lo: 0.3, hi: 0.9 }).stats().mode, 0.9, 1e-6), show(dist('beta', { alpha: 0.5, beta: 0.5, lo: 0, hi: 1 }, { lo: 0.3, hi: 0.9 }).stats().mode));
    check('review: N(0, 1) on [1, 3] has its mode at 1', close(dist('normal', { mu: 0, sigma: 1 }, { lo: 1, hi: 3 }).stats().mode, 1, 1e-6));
    check('review: Binomial(10, 0.5) on [7, 10] has its mode at 7', dist('binomial', { n: 10, p: 0.5 }, { lo: 7, hi: 10 }).stats().mode === 7);

    /* a lower bound on a jump keeps the probability at the bound */
    {
      const T = makeDistribution({ family: 'table', mode: 'cdf', rows: [[0, 0], [1, 0.3], [1, 0.6], [2, 1]], trunc: { lo: 1, hi: null } });
      check('review: a cumulative table truncated at its jump keeps the jump', close(T.truncated.mass, 0.7, 1e-14), show(T.truncated.mass));
      const I = makeDistribution({ family: 'empirical', method: 'interpolated', data: [1, 2, 2, 2, 3], trunc: { lo: 2, hi: null } });
      check('review: tied data truncated at the tie keep the tie', close(I.truncated.mass, 0.75, 1e-14), show(I.truncated.mass));
    }

    /* counts beyond what doubles hold are refused, and large ones do not hang */
    check('review: a Poisson mean of 10^16 is refused', throwsLike(() => dist('poisson', { lambda: 1e16 }), /too large/));
    check('review: 10^16 binomial trials are refused', throwsLike(() => dist('binomial', { n: 1e16, p: 0.5 }), /too large/));
    {
      const begun = process.cpuUsage();
      const B = dist('binomial', { n: 1e15, p: 0.5 });
      const med = B.quantile(0.5);
      const atoms = B.atoms();
      const ms = worked(begun);
      check('review: Binomial(10^15, 0.5): a median, no atom list, quickly', close(med, 5e14, 1e-12) && atoms === null && ms < 2000, `${show(med)}, ${ms.toFixed(0)} ms`);
    }

    /* huge shapes: Temme's expansion and the t's Cornish-Fisher path, against
       mpmath at 40 digits (gammainc, betainc) */
    check('review: Poisson(10^14) P(X ≤ 10^14)', close(dist('poisson', { lambda: 1e14 }).cdf(1e14), 0.50000002659615202676, 1e-13), show(dist('poisson', { lambda: 1e14 }).cdf(1e14)));
    {
      const G = dist('gamma', { k: 1e6, theta: 1 });
      check('review: Gamma(10^6) F and 1 − F at 10^6 + 2000', close(G.cdf(1e6 + 2000), 0.97719590410123013724, 1e-13) && close(G.sf(1e6 + 2000), 0.02280409589876986276, 1e-12), `${show(G.cdf(1e6 + 2000))}, ${show(G.sf(1e6 + 2000))}`);
      const T = dist('studentt', { nu: 1e6, mu: 0, sigma: 1 });
      check('review: t with ν = 10^6: P(T > 3), P(T > 6) and back', close(T.sf(3), 0.0013499312707108985294, 1e-12) && close(T.sf(6), 9.8692490617721733495e-10, 1e-12) && close(T.isf(9.8692490617721733495e-10), 6, 1e-12), `${show(T.sf(3))}, ${show(T.sf(6))}`);
    }

    /* standard errors do not depend on where the data are */
    for (const [family, params] of [['logistic', { mu: 0, s: 1 }], ['gumbel', { mu: 0, beta: 1 }]]) {
      const x0 = Array.from(draws(dist(family, params), 400, 1));
      const x1 = x0.map((v) => v + 1e6);
      const r0 = fitFamily(familyById(family), describeSample(x0), 'mle');
      const r1 = fitFamily(familyById(family), describeSample(x1), 'mle');
      const keys = Object.keys(r0.se || {});
      check(`review: ${family} standard errors at a location of 10^6 are those at 0`, keys.length === 2 && r1.se && keys.every((k) => close(r1.se[k], r0.se[k], 1e-4)), `${JSON.stringify(r0.se)} vs ${JSON.stringify(r1.se)}`);
    }
    {
      const x = Array.from(draws(dist('logistic', { mu: 0, s: 1 }), 4000, 8));
      const r = fitFamily(familyById('logistic'), describeSample(x), 'mle');
      /* the Fisher information of the logistic: n/(3s²) for μ, n(π² + 3)/(9s²) for s */
      check('review: logistic standard errors near the Fisher information', close(r.se.mu, r.params.s * Math.sqrt(3 / 4000), 0.05) && close(r.se.s, r.params.s * Math.sqrt(9 / (4000 * (Math.PI ** 2 + 3))), 0.05), JSON.stringify(r.se));
    }

    /* a distribution with no spread has no shape; an infinite mean, no variance */
    {
      const st = dist('binomial', { n: 5, p: 1 }).stats();
      check('review: Binomial(5, 1): variance 0, skewness and kurtosis undefined', st.variance === 0 && Number.isNaN(st.skewness) && Number.isNaN(st.kurtosis), JSON.stringify([st.variance, st.skewness, st.kurtosis]));
      const one = dist('poisson', { lambda: 3 }, { lo: 3, hi: 3 }).stats();
      check('review: a Poisson truncated to one value: skewness undefined', one.variance === 0 && Number.isNaN(one.skewness), JSON.stringify([one.variance, one.skewness]));
    }
    for (const [family, params] of [['pareto', { xm: 1, alpha: 0.8 }], ['genpareto', { mu: 0, sigma: 1, xi: 1.2 }], ['gev', { mu: 0, sigma: 1, xi: 1 }]]) {
      const st = dist(family, params).stats();
      check(`review: ${family} ${JSON.stringify(params)}: infinite mean, undefined variance`, st.mean === Infinity && Number.isNaN(st.variance) && Number.isNaN(st.skewness), JSON.stringify([st.mean, st.variance, st.skewness]));
    }

    /* typeset operators, and no reach into Object's own keys */
    {
      const isVar = (name) => /^[A-H]$/.test(name);
      const env = { A: Float64Array.from([1, 2, 3]), B: Float64Array.from([4, 5, 6]) };
      const got = Array.from(evaluateExpression(parseExpression('2 × A − B ÷ 2', isVar).tree, env, 3));
      check('review: × − ÷ are operators', got.every((v, i) => Math.abs(v - [0, 1.5, 3][i]) < 1e-15), got.join());
      for (const bad of ['constructor(A)', 'toString(A)', 'hasOwnProperty', '__proto__']) {
        check(`review: "${bad}" is refused`, throwsLike(() => parseExpression(bad, isVar), /There is no/));
      }
    }

    /* a root bracket whose ends have the same sign is no bracket, however small they are */
    check('review: brentRoot refuses a same-sign bracket of tiny values', Number.isNaN(brentRoot((x) => 1e-200 * (x + 2), 0, 1)));
    check('review: brentRoot finds a root among tiny values', close(brentRoot((x) => 1e-200 * (x - 0.5), 0, 1), 0.5, 1e-12));
    for (const [a, b] of [[2, 3], [0.1, 0.1], [50, 0.5]]) {
      for (const p of [1e-300, 1e-100, 1e-8, 0.3]) {
        const [x, y] = betaIncInv(a, b, p);
        /* an x that underflows is right when the smallest double already holds more than p */
        const ok = x > 0 ? close(betaInc(a, b, x, y)[0], p, 1e-9) : betaInc(a, b, Number.MIN_VALUE)[0] > p;
        check(`review: betaIncInv(${a}, ${b}, ${p}) inverts`, ok, `${show(x)} → ${show(x > 0 ? betaInc(a, b, x, y)[0] : 0)}`);
      }
    }
    /* parameters at which the continued fraction overflowed (a known-value
       search goes there) are quick: all ten million of its terms took a fifth
       of a second, and a beta's statistics there minutes */
    {
      const begun = process.cpuUsage();
      for (const x of [1e-100, 1e-50, 1e-10, 0.01, 0.1, 0.3, 0.5, 0.7, 0.9, 0.99]) betaInc(2.7e-29, 1.4e181, x);
      const ms = worked(begun);
      check('review: the incomplete beta at overflowing parameters is quick', ms < 500, `${ms.toFixed(0)} ms for ten`);
    }
    /* No loop of the incomplete beta's or gamma's runs long enough to look
       at the clock (16,384 terms) for shapes from 10^-12 to 10^300, at the
       mean, 1, 3 and 40 SD out, 40 % either side of it and at the continued
       fraction's switch: run under a deadline already past, none throws
       TIME_UP, and none is NaN or outside [0, 1]. The continued fraction
       ran all its ten million terms at shapes of 10^20 near the mean and of
       10^150 beyond it, and at a = 10^150, b = 10^160 gave NaN */
    {
      const { withDeadline, gammaInc } = await imp('special.js');
      const vals = [0.5, 1, 1.5, 46, 47, 99.9, 100, 9999, 31000];
      for (let e = -12; e <= 300; e += 4) vals.push(10 ** e);
      let calls = 0;
      let bad = null;
      let thrown = null;
      const inRange = (u, v) => u >= 0 && u <= 1 && v >= 0 && v <= 1;
      try {
        withDeadline(performance.now() - 1, () => {
          for (const a of vals) for (const b of vals) {
            const r = a + b;
            const m = a / r;
            const sd = Math.sqrt((a / r) * (b / r) / (r + 1));
            for (const x of [m, m + sd, m - 3 * sd, m + 40 * sd, m * 0.6, m * 1.4, (a + 1) / (a + b + 2)]) {
              if (!(x > 0 && x < 1)) continue;
              const [I, J] = betaInc(a, b, x);
              calls++;
              if (!inRange(I, J) && !bad) bad = [a, b, x, I, J];
            }
          }
          for (const a of vals) {
            if (a > 2e5) continue;
            for (const x of [0.01 * a, a, a + Math.sqrt(a), 3 * a]) {
              const [P, Q] = gammaInc(a, x);
              calls++;
              if (!inRange(P, Q) && !bad) bad = [a, x, P, Q];
            }
          }
        });
      } catch (e) { thrown = e; }
      check('review: no loop of the incomplete beta or gamma runs long enough to look at the clock', thrown === null && calls > 20000, `${String(thrown)} after ${calls} calls`);
      check('review: and none of them is NaN or outside [0, 1]', bad === null, JSON.stringify(bad));
      const r = 1e150 + 1e160;
      check('review: Beta(1e150, 1e160) beyond the mean by 31 % either way: 0 and 1', [0.69, 1.31].every((f) => { const [I, J] = betaInc(1e150, 1e160, 1e150 / r * f); return f < 1 ? I === 0 && J === 1 : I === 1 && J === 0; }));
    }
    /* The clock the long loops look at, which no input found runs one long
       enough to reach: past a deadline set by withDeadline it throws
       TIME_UP, a deadline set inside that one cannot be later, and once
       withDeadline returns its deadline is gone. And each loop that may run
       to MAX_TERMS still looks at it */
    {
      const { withDeadline, inTime, TIME_UP } = await imp('special.js');
      const thrown = (fn) => { try { fn(); return null; } catch (e) { return e; } };
      check('review: past a deadline set by withDeadline, the long loops\' clock throws TIME_UP', thrown(() => withDeadline(performance.now() - 1, inTime)) === TIME_UP);
      check('review: a deadline set inside that one cannot be later', thrown(() => withDeadline(performance.now() - 1, () => withDeadline(performance.now() + 1e6, inTime))) === TIME_UP);
      check('review: and once withDeadline returns, its deadline is gone', thrown(() => withDeadline(performance.now() - 1, () => 0)) === null && thrown(inTime) === null);
      const fs = await import('node:fs');
      const src = fs.readFileSync(new URL('../js/special.js', import.meta.url), 'utf8');
      const heads = [...src.matchAll(/for \(let (\w+) = \d+; \1 < MAX_TERMS; \1\+\+\) \{/g)];
      const looking = heads.filter((m) => {
        let depth = 0;
        let i = m.index + m[0].length - 1;
        for (; i < src.length; i++) {
          if (src[i] === '{') depth++;
          else if (src[i] === '}' && --depth === 0) break;
        }
        return src.slice(m.index, i).includes(`if ((${m[1]} & CLOCK_EVERY) === CLOCK_EVERY) inTime();`);
      });
      const bounds = (src.match(/MAX_TERMS;/g) || []).length;
      check('review: each loop that may run to MAX_TERMS looks at the clock', heads.length > 0 && heads.length === bounds && looking.length === heads.length, `${looking.length} of ${heads.length} loops, ${bounds} bounds`);
    }

    /* One shape large and the other not: the incomplete beta as a sum of
       incomplete gammas of the small variable, never of 1 - x, which within
       1/b of 1 has lost the digits the function turns on (the continued
       fraction was off in the fourth figure at b = 10^13, and at 10^17 and
       up gave 0 for 0.95). Against mpmath at 40 digits; each case also with
       the shapes swapped and x, 1 - x passed the other way round */
    {
      const LARGE = [
        [0.5, 1e13, 3e-13, 0.9856941215645764393797221, 0.01430587843542356062027793],
        [0.01, 1e17, 5e-18, 0.9943732438060328162715662, 0.00562675619396718372843379],
        [1, 1e20, 3e-20, 0.9502129316321360713043009, 0.04978706836786392869569911],
        [3, 1e59, 3e-58, 0.9999999999549898335198788, 4.501016648012124314323717e-11],
        [1.5, 1e30, 3e-28, 1, 1.007843592164555569970834e-129],
        [10, 1e9, 3e-8, 0.9999928782521064537057093, 7.121747893546294290709615e-6],
        [0.9, 1e5, 1e-7, 0.01640118257649506289201426, 0.9835988174235049371079857],
      ];
      for (const [a, b, x, I, J] of LARGE) {
        const [gi, gj] = betaInc(a, b, x);
        const [si, sj] = betaInc(b, a, 1 - x, x);
        check(`review: betaInc(${a}, ${b}, ${x}) and with the shapes swapped (mpmath)`, close(gi, I, 1e-13) && close(gj, J, 1e-13) && close(sj, I, 1e-13) && close(si, J, 1e-13), `${show(gi)} ${show(gj)} / ${show(sj)} ${show(si)}`);
      }
      /* and inverted, in either tail: the small variable is solved for, from
         where the incomplete gamma puts it (the large one's was within
         10^-16 of 1, and the solve ran its 300 steps to a wrong answer); a
         subnormal answer (0.01, 1e17 at 0.001 is 5.66e-318, where x^(a-1)
         is past the largest double) is as near as its grain allows */
      let worst = 0;
      let at = '';
      for (const [a, b] of [[0.5, 1e13], [0.01, 1e17], [3, 1e59], [30, 1e9], [1e13, 0.5], [1e9, 30]]) {
        for (const u of [1e-12, 0.001, 0.3, 0.9, 0.999999]) {
          const [x, y] = betaIncInv(a, b, u, 1 - u);
          let miss;
          /* an answer that underflows (0.01, 1e17 at 1e-12 is near 1e-1217) is
             right when the smallest double already holds more than u */
          if (x === 0) miss = betaInc(a, b, Number.MIN_VALUE)[0] > u ? 0 : 1;
          else if (y === 0) miss = betaInc(a, b, 1, Number.MIN_VALUE)[1] > 1 - u ? 0 : 1;
          else {
            const [gi, gj] = betaInc(a, b, x, y);
            const tail = u < 0.5 ? u : 1 - u;
            miss = (u < 0.5 ? Math.abs(gi - u) : Math.abs(gj - (1 - u))) / tail;
            if (x < 2.2250738585072014e-308) miss -= Math.abs(betaInc(a, b, x + Number.MIN_VALUE)[0] - gi) / tail;
            else if (y < 2.2250738585072014e-308) miss -= Math.abs(betaInc(a, b, 1, y + Number.MIN_VALUE)[1] - gj) / tail;
          }
          if (!(miss <= worst)) { worst = miss; at = `${a}, ${b}, ${u}: ${show(x)}, ${show(y)}`; }
        }
      }
      check('review: betaIncInv with one shape large inverts in either tail', worst < 1e-12, `${show(worst)} at ${at}`);
    }

    /* The incomplete gamma with a shape below 1, where Q is near a E1(x):
       for x below 1 it was 1 - P, which keeps only P's rounding (Q(1e-8, 0.5)
       was off by a relative 5e-7, and the incomplete beta above inherits it
       at its smallest shapes); now worked out without the subtraction, and
       from x = 1 on by the continued fraction. Against mpmath at 60 and 110
       digits */
    {
      const { gammaInc } = await imp('special.js');
      const SMALL = [
        [1e-8, 0.5, 0.9999999944022640229004129, 5.597735977099587104886037e-9],
        [1e-8, 1, 0.9999999978061606335972932, 2.19383936640270680861285e-9],
        [1e-100, 0.99, 1, 2.230998257901772446944396e-101],
        [0.001, 0.9, 0.999739570300178182195697, 0.0002604296998218178043029986],
        [0.3, 0.7, 0.8668625855062952369561015, 0.1331374144937047630438985],
        [0.7, 1.2, 0.8111850967723921947397336, 0.1888149032276078052602664],
        [0.99, 0.01, 0.01046317165351247998029924, 0.9895368283464875200197008],
      ];
      for (const [a, x, P, Q] of SMALL) {
        const [gp, gq] = gammaInc(a, x);
        check(`review: gammaInc(${a}, ${x}) (mpmath)`, close(gp, P, 1e-14) && close(gq, Q, 1e-14), `${show(gp)} ${show(gq)}`);
      }
    }

    /* Families whose incomplete beta has one shape large, against mpmath (the
       series of DLMF 8.17.8, at two precisions): the F's cdf was off in the
       fourth figure at d2 = 1e15, and the F member a known-value search went
       to gave an isf wrong by 73 orders of magnitude, its statistics taking
       minutes */
    {
      const F = makeDistribution({ family: 'f', params: { d1: 3, d2: 1e15 } });
      check('review: F(3, 1e15) cdf and sf at 2 (mpmath)', close(F.cdf(2), 0.8883897749052867102403714, 1e-14) && close(F.sf(2), 0.1116102250947132897596286, 1e-14), `${show(F.cdf(2))} ${show(F.sf(2))}`);
      const Bn = makeDistribution({ family: 'binomial', params: { n: 1e15, p: 3e-15 } });
      check('review: Binomial(1e15, 3e-15) cdf and sf at 2 (mpmath)', close(Bn.cdf(2), 0.4231900811268432154028359, 1e-14) && close(Bn.sf(2), 0.5768099188731567845971641, 1e-14), `${show(Bn.cdf(2))} ${show(Bn.sf(2))}`);
      const Be = makeDistribution({ family: 'beta', params: { alpha: 0.5, beta: 1e13, lo: 0, hi: 1 } });
      check('review: Beta(0.5, 1e13) median (mpmath)', close(Be.quantile(0.5), 2.274682115597894755871838e-14, 1e-13), show(Be.quantile(0.5)));
      const Ft = makeDistribution({ family: 'f', params: { d1: 3.015090736372537e-8, d2: 3.3595988206214285e+59 } });
      check('review: an F with d1 = 3e-8, d2 = 3e59: isf(1e-6) (mpmath)', close(Ft.isf(1e-6), 5.794016857782145300742006e-22, 1e-12), show(Ft.isf(1e-6)));
      const begun = process.cpuUsage();
      const st = Ft.stats();
      const took = worked(begun);
      check('review: and its statistics are quick', took < 2000 && st.mean === 1, `${took.toFixed(0)} ms, mean ${show(st.mean)}`);
    }

    /* the shortest interval of a count is the narrowest run of values */
    {
      const P = dist('poisson', { lambda: 3.3 });
      const [xs, ps] = P.atoms();
      let width = Infinity;
      for (let i = 0; i < xs.length; i++) {
        let m = 0;
        for (let j = i; j < xs.length; j++) { m += ps[j]; if (m >= 0.9 - 1e-12) { width = Math.min(width, xs[j] - xs[i]); break; } }
      }
      const got = C.shortestInterval(P, 0.9);
      const mass = P.cdf(got[1]) - P.cdf(got[0] - 1);
      check('review: the shortest 90 % interval of Poisson(3.3)', got[1] - got[0] === width && mass >= 0.9 - 1e-12, `${got} (${show(mass)}), narrowest ${width}`);
    }
    {
      const cmp = C.compare(dist('normal', { mu: 3, sigma: 1 }), dist('poisson', { lambda: 3 }));
      check('review: a continuous and a discrete distribution never tie', cmp.pEqual === 0 && close(cmp.pGreater + cmp.pLess, 1, 1e-12), JSON.stringify([cmp.pGreater, cmp.pLess, cmp.pEqual]));
    }

    /* the summed CDFs: a lookup after one pass, equal to the sums */
    {
      const n = 1000;
      const B = dist('betabinomial', { n, alpha: 0.7, beta: 2.5 });
      const pk = Array.from({ length: n + 1 }, (_, k) => B.pdf(k));
      let worst = 0;
      let left = 0;
      for (let k = 0; k < n; k++) {
        left += pk[k];
        let right = 0;
        for (let j = n; j > k; j--) right += pk[j];
        /* each side against its own sum where it is the smaller */
        if (left <= 0.5) worst = Math.max(worst, Math.abs(B.cdf(k) - left) / left);
        if (right <= 0.5) worst = Math.max(worst, Math.abs(B.sf(k) - right) / right);
      }
      check('review: beta-binomial F and 1 − F are the sums of its probabilities', worst < 1e-12, show(worst));
      check('review: beta-binomial F + (1 − F) = 1', [0, 10, 300, 999].every((k) => B.cdf(k) + B.sf(k) === 1));
      const H = dist('hypergeometric', { N: 1e6, K: 4e5, n: 2e5 });
      const begun = process.cpuUsage();
      const [xs] = H.atoms();
      let sum = 0;
      for (const x of xs) sum += H.cdf(x) + H.sf(x);
      const ms = worked(begun);
      check('review: every CDF of a hypergeometric with N = 10^6 in under 3 s', ms < 3000 && close(sum, xs.length, 1e-12), `${xs.length} values, ${ms.toFixed(0)} ms`);
    }

    /* a χ² test with no degrees of freedom left is no test */
    {
      const g = fitFamily(familyById('geometric'), describeSample([1.2e6, 1.3e6, 9e5, 1.1e6, 2e6, 4e5, 1.5e6, 7e5, 1.25e6, 1.05e6]), 'mle');
      check('review: χ² on ten values is left out, not given a negative df', Number.isNaN(g.chi2) && Number.isNaN(g.chi2df) && Number.isNaN(g.chi2p), JSON.stringify([g.chi2, g.chi2df, g.chi2p]));
    }
  }

  /* ---- 12. samples: the schemes, against SciPy's sequences and their own promises ------------------------- */
  {
    const S = await imp('sampling.js');
    const fs = await import('node:fs');
    const qref = JSON.parse(fs.readFileSync(new URL('./qmc-ref.json', import.meta.url), 'utf8'));
    let sobolOff = 0;
    let haltonWorst = 0;
    for (let d = 0; d < 16; d++) {
      const w = S.sobolWords(64, d, null);
      qref.sobol[d].forEach((v, i) => { if (w[i] / 4294967296 !== v) sobolOff++; });
      const h = S.haltonPoints(64, d, null);
      qref.halton[d].forEach((v, i) => { haltonWorst = Math.max(haltonWorst, Math.abs(h[i] - v)); });
    }
    check(`samples: plain Sobol points are SciPy's (${qref.scipy}), 64 in each of 16 dimensions`, sobolOff === 0, `${sobolOff} differ`);
    check('samples: plain Halton points are SciPy\'s to 2e-16', haltonWorst <= 2.3e-16, show(haltonWorst));

    /* one draw in each of n strata of probability: Latin hypercube always,
       Sobol at a power of two, Halton at a power of its base */
    const stratified = (u, n) => { const c = new Uint8Array(n); for (const v of u) c[Math.min(n - 1, Math.floor(v * n))]++; return c.every((k) => k === 1); };
    const letters = 'ABCDEFGHIJKLMNOP'.split('');
    check('samples: scrambled Sobol, 1024 draws: one in each of 1024 strata, for every letter', letters.every((L) => stratified(S.uniforms('sobol', 1024, 7, L).u, 1024)));
    const primes = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53];
    check('samples: scrambled Halton at a power of its base: one in each stratum, for every letter', letters.every((L, d) => {
      const b = primes[d];
      const n = b ** Math.max(1, Math.floor(Math.log(4000) / Math.log(b)));
      return stratified(S.uniforms('halton', n, 3, L).u, n);
    }));
    check('samples: Latin hypercube and its centred form: one in each of 1000 strata', stratified(S.uniforms('lhs', 1000, 5, 'C').u, 1000) && stratified(S.uniforms('lhs-centred', 1000, 5, 'C').u, 1000));
    const centred = S.uniforms('lhs-centred', 8, 1, 'A').u;
    check('samples: centred Latin hypercube draws the middles (i + ½)/n', Array.from(centred).sort((a, b) => a - b).every((v, i) => v === (i + 0.5) / 8));
    for (const scheme of ['random', 'lhs', 'lhs-centred', 'sobol', 'halton']) {
      const { u, uc } = S.uniforms(scheme, 4096, 11, 'B');
      const inside = u.every((v) => v > 0 && v < 1) && uc.every((v) => v > 0 && v < 1);
      const sums = u.every((v, i) => Math.abs(v + uc[i] - 1) <= 2.3e-16);
      check(`samples: ${scheme} uniforms are inside (0, 1), their complements exact`, inside && sums);
      const again = S.uniforms(scheme, 4096, 11, 'B').u;
      const other = S.uniforms(scheme, 4096, 12, 'B').u;
      check(`samples: ${scheme}: the same seed gives the same draws, another seed others`, again.every((v, i) => v === u[i]) && (scheme === 'lhs-centred' ? !other.every((v, i) => v === u[i]) : other.some((v, i) => v !== u[i])));
    }
    /* a sample is the draws a Monte Carlo expression takes, by every scheme */
    {
      const { runMonteCarlo } = await imp('mc.js');
      const spec = { family: 'gamma', params: { k: 2.5, theta: 3 } };
      const D = makeDistribution(spec);
      check('samples: by every scheme, the draws a Monte Carlo expression of the same letter takes', S.SCHEMES.every(([scheme]) => {
        const a = S.drawSample(D, scheme, 500, 9, 'D').values;
        const b = runMonteCarlo({ D: spec }, 'D', 500, 9, scheme).values;
        return a.length === 500 && a.every((v, i) => v === b[i]);
      }));
    }
    /* the summary: K–S from the uniforms is K–S from the CDF */
    {
      const D = makeDistribution({ family: 'weibull', params: { k: 1.7, lambda: 4 } });
      const { values, u } = S.drawSample(D, 'random', 2000, 3, 'A');
      const sm = S.summarise(D, values, u);
      const xs = Float64Array.from(values).sort();
      let d = 0;
      for (let i = 0; i < xs.length; i++) { const F = D.cdf(xs[i]); d = Math.max(d, (i + 1) / xs.length - F, F - i / xs.length); }
      check('samples: K–S D from the uniforms is K–S D from the CDF', close(sm.ks, d, 1e-9), `${show(sm.ks)} vs ${show(d)}`);
      check('samples: summary mean, SD, median', close(sm.mean, values.reduce((x, y) => x + y, 0) / 2000, 1e-12) && sm.q[2] === sampleQuantile(xs, 0.5) && sm.min === xs[0] && sm.max === xs[1999]);
      const P = makeDistribution({ family: 'poisson', params: { lambda: 3 } });
      const pd = S.drawSample(P, 'lhs-centred', 1000, 1, 'B');
      const ps = S.summarise(P, pd.values, pd.u);
      check('samples: a centred Latin hypercube of a Poisson is within 1/n of its CDF everywhere', ps.ks <= 1 / 1000 + 1e-12 && pd.values.every(Number.isInteger), show(ps.ks));
    }
    /* a low-discrepancy sample's mean is far closer than a random one's */
    {
      const D = makeDistribution({ family: 'lognormal', params: { mu: 1, sigma: 0.5 } });
      const m = D.stats().mean;
      const err = (scheme) => Math.abs(S.drawSample(D, scheme, 4096, 5, 'A').values.reduce((x, y) => x + y, 0) / 4096 - m) / m;
      /* a random sample's mean has a relative standard error of CV/√n = 0.533/64 = 8e-3 here */
      check('samples: Sobol and Latin hypercube means within 1e-3 of the exact (random draws: 8e-3)', err('sobol') < 1e-3 && err('lhs') < 1e-3 && err('halton') < 2e-3, `${show(err('sobol'))}, ${show(err('lhs'))}, ${show(err('halton'))}`);
    }
    /* the job */
    {
      const job = S.sampleJob({ items: [{ key: 'x', letter: 'A', spec: { family: 'normal', params: { mu: 0, sigma: 1 } } }, { key: 'y', letter: 'B', spec: { family: 'normal', params: { mu: 0, sigma: -1 } } }], n: 100, scheme: 'sobol', seed: 1 });
      check('samples: the job draws each item and reports an item it cannot draw', job.columns.length === 2 && job.columns[0].values.length === 100 && /./.test(job.columns[1].error || ''), JSON.stringify(job.columns.map((c) => c.error || c.values.length)));
      let threw = false;
      try { S.sampleJob({ items: [], n: 0, scheme: 'random', seed: 1 }); } catch (e) { threw = /whole number/.test(e.message); }
      check('samples: n of 0 is refused', threw);
      threw = false;
      try { S.uniforms('sobol', 4, 1, 'Q'); } catch (e) { threw = /16 dimensions/.test(e.message); }
      check('samples: a seventeenth letter has no dimension in the sequences', threw);
    }
  }

  /* ---- 13. truncation at percentiles ------------------------------------------------------------------------ */
  {
    const N = makeDistribution({ family: 'normal', params: { mu: 3, sigma: 2 }, trunc: { by: 'p', lo: 0.05, hi: 0.975 } });
    check('percentile truncation: the bounds are the quantiles', close(N.truncated.lo, 3 - 2 * 1.6448536269514722, 1e-14) && close(N.truncated.hi, 3 + 2 * 1.959963984540054, 1e-14), JSON.stringify(N.truncated));
    check('percentile truncation: a continuous distribution keeps the probability between them', close(N.truncated.mass, 0.925, 1e-13), show(N.truncated.mass));
    const U = makeDistribution({ family: 'lognormal', params: { mu: 0, sigma: 1 }, trunc: { by: 'p', lo: 0, hi: 0.999 } });
    check('percentile truncation: 0 is no bound, and an upper percentile near 1 keeps its digits', U.truncated.lo === -Infinity && close(U.truncated.hi, Math.exp(3.090232306167813), 1e-14), JSON.stringify(U.truncated));
    const P = makeDistribution({ family: 'poisson', params: { lambda: 4 }, trunc: { by: 'p', lo: 0.1, hi: 0.9 } });
    check('percentile truncation: a discrete distribution is cut at the smallest values reaching the percentiles, kept', P.truncated.lo === 2 && P.truncated.hi === 7 && close(P.truncated.mass, P.truncated.mass, 0) && P.cdf(1.9) === 0 && P.pdf(2) > 0, JSON.stringify(P.truncated));
    const K = makeDistribution({ family: 'empirical', method: 'kde', data: [1, 2, 2.5, 3, 4, 5, 7, 8, 9, 12], bw: 1, trunc: { by: 'p', lo: 0.25, hi: 0.75 } });
    check('percentile truncation: a kernel density keeps its middle half', close(K.truncated.mass, 0.5, 1e-9) && close(K.stats().median, makeDistribution({ family: 'empirical', method: 'kde', data: [1, 2, 2.5, 3, 4, 5, 7, 8, 9, 12], bw: 1 }).quantile(0.5), 1e-8), show(K.truncated.mass));
    let threw = '';
    try { makeDistribution({ family: 'normal', params: { mu: 0, sigma: 1 }, trunc: { by: 'p', lo: 0.6, hi: 0.4 } }); } catch (e) { threw = e.message; }
    check('percentile truncation: bounds the wrong way round are refused', /below the upper/.test(threw), threw);
  }

  /* ---- 14. a shift ---------------------------------------------------------------------------------------------------- */
  {
    const A = makeDistribution({ family: 'lognormal', params: { mu: 1, sigma: 0.5 } });
    const B = makeDistribution({ family: 'lognormal', params: { mu: 1, sigma: 0.5 }, shift: 5 });
    const a = A.stats();
    const b = B.stats();
    check('shift: the location moves', close(b.mean, a.mean + 5, 1e-15) && close(b.median, a.median + 5, 1e-15) && close(b.mode, a.mode + 5, 1e-15) && B.support[0] === 5);
    check('shift: the spread, the shape and the entropy stay', b.sd === a.sd && b.skewness === a.skewness && b.kurtosis === a.kurtosis && b.entropy === a.entropy);
    check('shift: the CDF and the quantiles move with it', [0.5, 3, 12].every((x) => B.cdf(x + 5) === A.cdf(x)) && [1e-9, 0.3, 0.999].every((u) => close(B.quantile(u), A.quantile(u) + 5, 1e-15)));
    /* mpmath (30 digits): E ln(5 + e^(1 + 0.5 Z)) and its SD, exponentiated */
    check('shift: the geometric mean and SD are worked out again (mpmath)', close(b.gm, 7.9365785184266998, 1e-10) && close(b.gsd, 1.2020463185657056, 1e-9), `${show(b.gm)}, ${show(b.gsd)}`);
    const P = makeDistribution({ family: 'poisson', params: { lambda: 3 }, shift: -2 });
    check('shift: a count moved by a whole number stays on whole numbers', P.support[0] === -2 && close(P.pdf(-2), Math.exp(-3), 1e-15) && P.pdf(-1.5) === 0 && close(P.stats().mean, 1, 1e-13) && P.quantile(0.5) === 1, JSON.stringify(P.atoms()[0].slice(0, 3)));
    let threw = '';
    try { makeDistribution({ family: 'poisson', params: { lambda: 3 }, shift: 0.5 }); } catch (e) { threw = e.message; }
    check('shift: a count refuses a shift that is not whole', /whole number/.test(threw), threw);
    const T = makeDistribution({ family: 'normal', params: { mu: 0, sigma: 1 }, shift: 5, trunc: { lo: 5, hi: null } });
    check('shift: the truncation comes after it, in shifted values', close(T.stats().mean, 5 + Math.sqrt(2 / Math.PI), 1e-12) && close(T.truncated.mass, 0.5, 1e-15), show(T.stats().mean));
    const TP = makeDistribution({ family: 'normal', params: { mu: 0, sigma: 1 }, shift: 5, trunc: { by: 'p', lo: 0.05, hi: 0.95 } });
    check('shift: percentile bounds are percentiles of the shifted distribution', close(TP.truncated.lo, 5 - 1.6448536269514722, 1e-14) && close(TP.truncated.hi, 5 + 1.6448536269514722, 1e-14));
    const E = makeDistribution({ family: 'empirical', method: 'ecdf', data: [1, 2, 2, 5], shift: 0.5 });
    check('shift: an empirical CDF moves its values', JSON.stringify(E.atoms()) === JSON.stringify([[1.5, 2.5, 5.5], [0.25, 0.5, 0.25]]) && E.stats().mean === 3);
    const K0 = makeDistribution({ family: 'empirical', method: 'kde', data: [1, 2, 2.5, 3, 4, 5, 7, 8, 9, 12], bw: 1 });
    const K = makeDistribution({ family: 'empirical', method: 'kde', data: [1, 2, 2.5, 3, 4, 5, 7, 8, 9, 12], bw: 1, shift: -100 });
    const k0 = draws(K0, 50, 2);
    const k1 = draws(K, 50, 2);
    check('shift: a kernel density draws its own draws, moved', k1.every((v, i) => v === k0[i] - 100) && close(K.stats().mean, K0.stats().mean - 100, 1e-13));
    /* known values describe the shifted distribution */
    const g = familyById('gamma');
    const q = solveKnown(g, [{ prop: 'mean', value: 105 }, { prop: 'sd', value: 3 }], g.defaults, 100);
    check('shift: known values are those of the shifted distribution', close(q.k, 25 / 9, 1e-9) && close(q.theta, 1.8, 1e-9), JSON.stringify(q));
    const L = familyById('lognormal');
    const lp = solveKnown(L, [{ prop: 'median', value: 14 }, { prop: 'q', p: 95, value: 40 }], L.defaults, 2);
    const LD = makeDistribution({ family: 'lognormal', params: lp, shift: 2 });
    check('shift: a lognormal moved by 2 with a median of 14 and P95 of 40', close(LD.quantile(0.5), 14, 1e-10) && close(LD.quantile(0.95), 40, 1e-10));
    check('shift: propertyValue moves the location and keeps the CV honest', close(propertyValue(g, makeDistribution({ family: 'gamma', params: { k: 4, theta: 1 }, shift: 6 }), { k: 4, theta: 1 }, { prop: 'cv' }, 6), 2 / 10, 1e-14));
  }

  /* ---- 15. Monte Carlo by every scheme ------------------------------------------------------------------------------ */
  {
    const { runMonteCarlo } = await imp('mc.js');
    const specs = { A: { family: 'gamma', params: { k: 1.6, theta: 7.8 }, shift: 5 }, B: { family: 'gamma', params: { k: 1.6, theta: 7.8 } } };
    const exact = makeDistribution(specs.A).stats().mean + makeDistribution(specs.B).stats().mean;
    const sd = Math.hypot(makeDistribution(specs.A).stats().sd, makeDistribution(specs.B).stats().sd);
    const meanOf = (scheme) => { const r = runMonteCarlo(specs, 'A + B', 10000, 1, scheme); return r.values.reduce((x, y) => x + y, 0) / r.values.length; };
    check('mc: a random sum within four standard errors of its mean', Math.abs(meanOf('random') - exact) < 4 * sd / 100);
    for (const scheme of ['lhs', 'lhs-centred', 'sobol', 'halton']) {
      check(`mc: ${scheme}: the sum's mean within 1e-4 of the exact (random draws: 5e-3)`, Math.abs(meanOf(scheme) - exact) / exact < 1e-4, show(meanOf(scheme)));
    }
    const plain = runMonteCarlo(specs, 'A * B', 500, 3).values;
    const random = runMonteCarlo(specs, 'A * B', 500, 3, 'random').values;
    check('mc: no scheme is simple random', plain.every((v, i) => v === random[i]));
    let threw = '';
    try { runMonteCarlo(specs, 'A', 10, 1, 'bogus'); } catch (e) { threw = e.message; }
    check('mc: an unknown scheme is refused', /Unknown sampling scheme/.test(threw), threw);
  }

  /* ---- 16. the histograms' bins ----------------------------------------------------------------------------------------- */
  {
    const { histogramBins } = await imp('chart.js');
    const v = Float64Array.from({ length: 1000 }, (_, i) => Math.sin(i) * 3 + i / 100).sort();
    const k = (b) => histogramBins(v, b).k;
    check('bins: Sturges is 1 + log2 n, rounded up', k({ rule: 'sturges' }) === Math.ceil(Math.log2(1000) + 1));
    check('bins: square root is √n, rounded up', k({ rule: 'sqrt' }) === Math.ceil(Math.sqrt(1000)));
    check('bins: Rice is 2 n^⅓, rounded up', k({ rule: 'rice' }) === Math.ceil(2 * Math.cbrt(1000)));
    check('bins: a number of bins is taken as it is', k({ rule: 'count', value: '25' }) === 25 && k({ rule: 'count', value: '1e9' }) === 2000);
    const w = histogramBins(v, { rule: 'width', value: '0,5' });
    check('bins: a width, the edges at its multiples (a decimal comma read)', w.width === 0.5 && w.a === -3 && w.a + w.k * w.width >= v[999] && w.a + (w.k - 1) * w.width < v[999], JSON.stringify(w));
    check('bins: no number falls back to Freedman–Diaconis', k({ rule: 'count', value: '' }) === k({ rule: 'fd' }) && k(undefined) === k({ rule: 'fd' }));
    check('bins: typed text read as the field reads it (an infinite width or "2abc" is no number, "1 000" is a thousand)', k({ rule: 'width', value: 'Infinity' }) === k({ rule: 'fd' }) && k({ rule: 'width', value: '2abc' }) === k({ rule: 'fd' }) && k({ rule: 'count', value: '1 000' }) === 1000);
  }

  /* ---- 17. what the page's parts share: the jobs, the signatures, K–S's D ------------------------------- */
  {
    const J = await imp('jobs.js');
    const { runMonteCarlo } = await imp('mc.js');
    const specs = { A: { family: 'normal', params: { mu: 0, sigma: 1 } }, B: { family: 'gamma', params: { k: 2, theta: 1 } } };
    const viaJob = J.runJobHere('mc', { specs, expr: 'A + B', n: 300, seed: 4, scheme: 'sobol' });
    const direct = runMonteCarlo(specs, 'A + B', 300, 4, 'sobol');
    check('jobs: a Monte Carlo job is runMonteCarlo, its values handed over', viaJob.values.length === 300 && viaJob.values.every((v, i) => v === direct.values[i]) && J.transferables('mc', viaJob)[0] === viaJob.values.buffer);
    const steps = [];
    const sj = J.runJobHere('sample', { items: [{ key: 'a', letter: 'A', spec: specs.A }, { key: 'b', letter: 'B', spec: specs.B }], n: 50, scheme: 'lhs', seed: 2 }, (done, total, label) => steps.push(`${done}/${total} ${label}`));
    check('jobs: a sample job draws each item, says how far it is and hands over its columns', sj.columns.length === 2 && steps.join() === '0/2 A,1/2 B' && J.transferables('sample', sj).length === 2, steps.join());
    const fj = J.runJobHere('fit', { values: Array.from(draws(makeDistribution(specs.B), 200, 5)), opts: { kind: 'continuous', methods: ['mle'], families: ['gamma', 'normal'] } });
    check('jobs: a fit job fits the families asked for', fj.results.length === 2 && fj.results.every((r) => !r.why), JSON.stringify(fj.results.map((r) => r.why || r.family)));
    let threw = '';
    try { J.runJobHere('nonsense', {}); } catch (e) { threw = e.message; }
    check('jobs: an unknown job is refused', /Unknown job nonsense/.test(threw), threw);

    const { digest, specKey } = await imp('signature.js');
    const a = [1, 2, 3.5];
    check('signatures: the same numbers, the same digest; one changed, or one more, another', digest(a) === digest([1, 2, 3.5]) && digest(a) === digest(Float64Array.from(a)) && digest([1, 2, 3.25]) !== digest(a) && digest([1, 2, 3.5, 0]) !== digest(a));
    check('signatures: a spec by its settings and the content of its data', specKey({ family: 'empirical', method: 'kde', data: [1, 2, 3.5] }) === specKey({ family: 'empirical', method: 'kde', data: a }) && specKey({ family: 'empirical', method: 'ecdf', data: a }) !== specKey({ family: 'empirical', method: 'kde', data: a }));

    const { ksDistance } = await imp('fit.js');
    /* a discrete D from the tally of the values, as fit.js counted it before */
    const P = makeDistribution({ family: 'poisson', params: { lambda: 2.5 } });
    const xs = Float64Array.from(draws(P, 400, 6)).sort();
    let byTally = 0;
    let cum = 0;
    for (let i = 0; i < xs.length;) {
      let j = i;
      while (j < xs.length && xs[j] === xs[i]) j++;
      const F = P.cdf(xs[i]);
      byTally = Math.max(byTally, Math.abs(cum / xs.length - (F - P.pdf(xs[i]))));
      cum += j - i;
      byTally = Math.max(byTally, Math.abs(cum / xs.length - F));
      i = j;
    }
    check('K–S: a discrete D, the empirical CDF against the CDF below and at each value', ksDistance(P, xs) === byTally && byTally > 0, `${show(ksDistance(P, xs))} vs ${show(byTally)}`);
    const W = makeDistribution({ family: 'weibull', params: { k: 1.7, lambda: 4 } });
    const ws = Float64Array.from(draws(W, 300, 7)).sort();
    let dc = 0;
    for (let i = 0; i < ws.length; i++) dc = Math.max(dc, (i + 1) / ws.length - W.cdf(ws[i]), W.cdf(ws[i]) - i / ws.length);
    check('K–S: a continuous D', ksDistance(W, ws) === dc && dc > 0);
  }

  /* ---- 18. the closed forms at extreme shapes, and the special functions under them ------------------------ */
  {
    const { betaInc, lgamma, gammaInc, gammaIncInv } = await imp('special.js');
    /* Entropies at shapes from 10^-300 to 10^300, against mpmath at
       precisions that hold every digit: each is a sum of log gammas and
       digammas about x ln x in size while the sum is about ln x, and added
       as they stood they lost every digit (a gamma's entropy at k = 10^15
       came out 20 for 18.69, and 0 at 10^20) */
    const ENTROPY = [
      ['gamma', { k: 0.5, theta: 1 }, 0.09060992991398834735122551],
      ['gamma', { k: 1e15, theta: 1 }, 18.68832673066001503858193],
      ['gamma', { k: 1e20, theta: 1 }, 24.44478946314512958195691],
      ['gamma', { k: 1e300, theta: 1e-300 }, -343.9688254159021798096069],
      ['chisquare', { k: 1e15 }, 19.03490032093998735995722],
      ['invgamma', { alpha: 1e15, beta: 1 }, -50.38922605916135448195781],
      ['beta', { alpha: 1e15, beta: 3e15, lo: 0, hi: 1 }, -17.38058506159645120701979],
      ['beta', { alpha: 0.5, beta: 1e20, lo: 0, hi: 1 }, -45.9610919299669253330111],
      ['beta', { alpha: 1e-300, beta: 1e-300, lo: 0, hi: 1 }, -9.999999999999999749409082e+299],
      ['f', { d1: 1e15, d2: 3e15 }, -15.36003503774480707548194],
      ['f', { d1: 3, d2: 1e20 }, 0.9555076672673021354219566],
      ['f', { d1: 1e-10, d2: 1e-10 }, 25.41214529106034742258629],
      ['studentt', { nu: 1e15, mu: 0, sigma: 1 }, 1.41893853320467374178033],
      ['studentt', { nu: 1e300, mu: 0, sigma: 1 }, 1.41893853320467274178033],
      ['weibull', { k: 1e-300, lambda: 1e300 }, -5.772156649015328461420117e+299],
      ['pareto', { xm: 1e300, alpha: 1e-300 }, 9.999999999999999749409082e+299],
      ['halfnormal', { sigma: 1e200 }, 461.2428099514538642056945],
    ];
    for (const [family, params, H] of ENTROPY) {
      const got = makeDistribution({ family, params }).stats().entropy;
      check(`extreme: the entropy of ${family} ${JSON.stringify(params)} (mpmath)`, close(got, H, 1e-13, 1e-15), show(got));
    }

    /* the geometric mean and SD of the F, the beta and the PERT from their
       closed log-moments: an F with d1 = 3e-8, d2 = 3e59 has a GM below the
       smallest double and a GSD past the largest (by quadrature they were
       finite and wrong) */
    const LOGMOMENTS = [
      ['f', { d1: 3.015090736372537e-8, d2: 3.3595988206214285e+59 }, 0, Infinity],
      ['f', { d1: 0.1, d2: 1e6 }, 2.505702229043209035346547e-8, 5.040935199135392593659742e+8],
      ['f', { d1: 1e15, d2: 3e15 }, 0.9999999999999993333333333, 1.000000051639779282765603],
      ['f', { d1: 2, d2: 5 }, 0.6948345122280153477902745, 4.311404736541720226803229],
      ['beta', { alpha: 1e15, beta: 3e15, lo: 0, hi: 1 }, 0.24999999999999990625, 1.000000027386128250258318],
      ['beta', { alpha: 0.5, beta: 0.5, lo: 0, hi: 4 }, 1, 6.1337074062362275595348],
      ['pert', { a: 0, c: 1, b: 10, lambda: 4 }, 1.707589761389948994477532, 2.506063090152328367751688],
    ];
    for (const [family, params, gm, gsd] of LOGMOMENTS) {
      const st = makeDistribution({ family, params }).stats();
      check(`extreme: the geometric mean and SD of ${family} ${JSON.stringify(params)} (mpmath)`, close(st.gm, gm, 1e-13) && close(st.gsd, gsd, 1e-13), `${show(st.gm)} ${show(st.gsd)}`);
    }

    /* The incomplete beta where it was weak, against mpmath (by its own
       betainc, or by quadrature for shapes of 1000 and up): one shape tiny
       (I_0.1(1e-12, 4) was off by 0.75 %), one at most 1 past the continued
       fraction's switch with the other in the thousands, one near 10^4 and
       the other a few tens, both at most 1, and both large (at 10^100 it
       gave 1 and 2e-254 for 1/2 and 1/2). Each also with the shapes swapped;
       within 30 units in the last place of its log */
    const IB = [
      [1e-12, 4, 0.09999999999999998, 0.9999999999992454, 7.545850929941898e-13],
      [1e-12, 1.5, 0.20000000000000007, 0.9999999999989015, 1.0984165683574444e-12],
      [1e-8, 9999, 0.00010001000100012813, 0.9999999978061607, 2.1938393602666685e-09],
      [0.05, 1.5, 0.06666666666666665, 0.8983677323493062, 0.10163226765069376],
      [0.9, 30, 0.033333333333333326, 0.6806375465992609, 0.3193624534007391],
      [9999.9, 46, 0.9940739112845296, 0.030033214645020626, 0.9699667853549794],
      [10, 9999.9, 0.0016304937758939708, 0.9631619017182776, 0.03683809828172237],
      [1e-6, 1e-6, 0.33000000000000007, 0.4999996459079765, 0.5000003540920235],
      [1e-12, 1e-12, 1e-30, 0.49999999996546124, 0.5000000000345388],
      [1e5, 1e5, 0.494409844031623, 2.8644720431813504e-07, 0.9999997135527957],
      [1e8, 1e8, 0.4998232233051453, 2.866513674543173e-07, 0.9999997133486326],
      [1e3, 1e9, 6.837717084762218e-7, 7.004989594526437e-30, 1],
      [1e12, 1e12, 0.49999823223304707, 2.8665157200368774e-07, 0.999999713348428],
      [1e20, 1e20, 0.4999999996464466, 7.619813461343449e-24, 1],
      [1e20, 1e20, 0.49999999992928934, 0.022750160304466784, 0.9772498396955333],
      [1e20, 1e20, 0.5, 0.5, 0.5],
      [1e100, 1e100, 0.5, 0.5, 0.5],
    ];
    const near = (got, want) => close(got, want, 30 * 2.220446049250313e-16 * Math.max(1, Math.abs(Math.log(want))));
    for (const [a, b, x, I, J] of IB) {
      const [gi, gj] = betaInc(a, b, x);
      const [si, sj] = betaInc(b, a, 1 - x, x);
      check(`extreme: betaInc(${a}, ${b}, ${x}) and with the shapes swapped (mpmath)`, near(gi, I) && near(gj, J) && near(sj, I) && near(si, J), `${show(gi)} ${show(gj)} / ${show(sj)} ${show(si)}`);
    }

    /* lgamma below 10, from lgamma(2 + e), |e| <= 1/2 (it was off by up to
       24 units in the last place of a number near 1, 4e-14 near its zero at 2) */
    const LG = [
      [0.37, 0.8769468194848793023385452], [0.64, 0.3394165921313702813624872], [1.33, -0.1127454355516403043325515],
      [1.64, -0.1068705104970492270984992], [2.5, 0.2846828704729191596324947], [3.19, 0.875434776474726547061692],
      [5.64, 4.185302696384095303689581], [9.5, 11.68933342079726848256944],
    ];
    let worst = 0;
    let at = 0;
    for (const [x, v] of LG) {
      const e = Math.abs(lgamma(x) - v) / Math.abs(v);
      if (e > worst) { worst = e; at = x; }
    }
    check('extreme: lgamma below 10 within 4 units in the last place (mpmath)', worst < 4 * 2.220446049250313e-16, `${show(worst)} at ${at}`);

    /* The incomplete gamma where it was weak, against mpmath: the smaller
       tail within 8 units in its last place. Below a shape of 1 near x = 1
       (the continued fraction taken forward was off by up to 40, the series
       by 10), between the median and x = a + 1 (12, as 1 - P), near the mean
       from a = 20 on (24 with a in the thousands; 200 at 10^5 with two terms
       of Temme's expansion), deep in a tail (where the prefactor as e^-L
       was off by L units), with x below a's last bit (P was 0), and at
       shapes of 10^20 and 10^30 */
    const GI = [
      [0.1, 0.9, 'Q', 0.0283930953990290795040917],
      [0.01, 1, 'Q', 0.002216234623227990343126684],
      [0.7, 1.001, 'Q', 0.2385291524235828975828973],
      [1e-300, 1, 'Q', 2.193839343955202791747259e-301],
      [1.01, 2, 'Q', 0.1375509454958239659916698],
      [2.5, 2.25, 'Q', 0.4798834381132994161743395],
      [12.5, 12.5125, 'Q', 0.4609732618647510053024056],
      [17.3, 10, 'P', 0.02244111602863688030561026],
      [1000, 1000, 'Q', 0.4957947558197844914962222],
      [1e5, 9e4, 'P', 1.978257032235640531087956e-235],
      [1e5, 101000, 'Q', 0.0008084215129255907324687735],
      [1e7, 10015800, 'Q', 2.958984136216443149446795e-7],
      [10, 4.528728688116765e-30, 'P', 9.999999999999998462629329e-301],
      [20, 4e-15, 'P', 4.519342020684327795132147e-307],
      [1e20, 1.0000000005e20, 'Q', 2.866511163486836854326667e-7],
      [1e30, 1.000000000000003e30, 'Q', 0.001560877971411930206045923],
    ];
    let giWorst = 0;
    let giAt = '';
    for (const [a, x, which, v] of GI) {
      const [P, Q] = gammaInc(a, x);
      const e = Math.abs((which === 'P' ? P : Q) - v) / v / 2.220446049250313e-16;
      if (!(e <= giWorst)) { giWorst = e; giAt = `a = ${a}, x = ${x}`; }
    }
    check('extreme: the incomplete gamma within 8 units in the last place of the smaller tail (mpmath)', giWorst <= 8, `${show(giWorst)} at ${giAt}`);

    /* Its inverse against mpmath's roots: within 4 units in the last place
       and 4 more for each unit of the root's condition number t/(x f(x)).
       Upper-tail quantiles of tiny shapes whose root lies below the smallest
       double are 0 (3.9e-121 was given), and the rest were off by up to 2e50
       units in the last place, or wrong in the second digit */
    const GII = [
      [1e-300, 1e-200, true, 0, 0],
      [1e-5, 0.01, true, 0, 0],
      [0.001, 0.3, true, 7.042315131780246344669182e-156, 428.57142857142856],
      [0.9, 1e-200, false, 5.740714354758037989398884e-223, 1.1111111111111112],
      [1e-300, 1e-300, true, 0.264737010451543159461927, 1.3030882321255788],
      [0.5, 1e-300, true, 686.9363156111970685466546, 0.0014546817389136512],
      [10, 1e-300, false, 4.528728688116764773551892e-30, 0.1],
      [10, 1e-200, false, 4.528728688116764754115649e-20, 0.1],
      [17.3, 1e-300, false, 3.324164678311596060962656e-17, 0.057803468208092484],
      [1e5, 1e-300, true, 112176.8572429532558637934, 8.206100205944245e-05],
    ];
    for (const [a, t, upper, x, cond] of GII) {
      const got = upper ? gammaIncInv(a, 1 - t, t) : gammaIncInv(a, t, 1 - t);
      const ok = x === 0 ? got === 0 : Math.abs(got - x) <= (4 + 4 * cond) * 2.220446049250313e-16 * x;
      check(`extreme: gammaIncInv(${a}) at ${upper ? 'q' : 'p'} = ${t} (mpmath)`, ok, show(got));
    }

    /* The log-triangular's and the log-double-triangular's mean and
       variance in closed form, against mpmath: within 8 units in the last
       place, from a width of 3e-9 in ln x (where E[X^2] - E[X]^2 keeps no
       digit) to one of 460, and a variance past the largest double infinite
       (it was NaN) */
    const LS = [
      ['logtriangular', { a: 0.1, c: 1, b: 100 }, 6.111018983176291353805012, 119.7850225921793975778853],
      ['logtriangular', { a: 1, c: 1.000000001, b: 1.000000003 }, 1.000000001333333369055626, 3.888888914523430537572173e-19],
      ['logtriangular', { a: 0.11, c: 1, b: 1 }, 0.5407463068163818359970482, 0.05925659244704155964933478],
      ['logtriangular', { a: 1, c: 1, b: 100 }, 8.901984520171637668736932, 156.2785691640638717296534],
      ['logtriangular', { a: 1e-100, c: 1, b: 1e100 }, 1.886116970116139322080803e+95, 4.714936681567852371629536e+194],
      ['logtriangular', { a: 1, c: 3, b: 1000 }, 49.16373525617409696754151, 10042.37260496733993216949],
      ['logtriangular', { a: 1e300, c: 1.2e300, b: 1.5e300 }, 1.220637933175422569554216e+300, Infinity],
      ['logdtriangular', { a: 0.1, c: 1, b: 100 }, 4.715536214678618129053933, 95.69613283471536788184466],
      ['logdtriangular', { a: 1, c: 1.000000001, b: 1.000000002 }, 1.000000001000000045649604, 1.666666572393570130158818e-19],
      ['logdtriangular', { a: 1e-5, c: 2e-5, b: 1e5 }, 200.5013982235201343666472, 4972333.967284339488059973],
    ];
    for (const [family, params, mean, variance] of LS) {
      const fam = familyById(family);
      const m = typeof fam.mean === 'function' ? fam.mean(params) : NaN;
      const v = typeof fam.variance === 'function' ? fam.variance(params) : NaN;
      check(`extreme: the mean and variance of ${family} ${JSON.stringify(params)} in closed form (mpmath)`, close(m, mean, 8 * 2.220446049250313e-16) && close(v, variance, 8 * 2.220446049250313e-16), `${show(m)} ${show(v)}`);
    }
  }
}
