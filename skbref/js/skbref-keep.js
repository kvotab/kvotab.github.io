/* ==========================================================================
   SKB REFERENCE CHECKER — keep

   What this browser remembers between visits: the page's settings, the
   findings ticked off, and the rules switched on or off. Nothing of a
   document is kept, only a number worked out from a finding's words.

   One of the skbref-*.js classic scripts, which share one global scope
   (README-skbref.md has the load order).
   ========================================================================== */
'use strict';

const KEEP_PREFIX = 'skbref.';

/* A value kept under name, or fallback: storage may be full, blocked or
   changed by hand, and the page works without it. */
function keepRead(name, fallback) {
  try {
    const raw = localStorage.getItem(KEEP_PREFIX + name);
    const value = raw === null ? undefined : JSON.parse(raw);
    const sameShape = value !== undefined && typeof value === typeof fallback && Array.isArray(value) === Array.isArray(fallback);
    return value !== null && sameShape ? value : fallback;
  } catch (error) {
    return fallback;
  }
}

function keepWrite(name, value) {
  try { localStorage.setItem(KEEP_PREFIX + name, JSON.stringify(value)); } catch (error) { /* not kept */ }
}

/* ── The page's settings ──────────────────────────────────────────────────── */

/*
  language: what the report is taken to be written in, 'auto', 'en' or 'sv'.
  comments: whether what Word comments say is checked too.
  tables: whether a rule about numbers or typography that a table breaks
  over and over is one finding for the table.
  terminology: whether the project terminology the page comes with is used.
*/
const DEFAULT_SETTINGS = Object.freeze({ language: 'auto', comments: false, tables: true, terminology: true });
const settings = { ...DEFAULT_SETTINGS, ...keepRead('settings', {}) };

function changeSetting(name, value) {
  settings[name] = value;
  keepWrite('settings', settings);
}

/* ── Rules switched on or off ─────────────────────────────────────────────── */

/* Rule id → true or false, for the rules that are not as they come. */
const ruleSwitches = new Map(Object.entries(keepRead('rules', {})).filter(([, on]) => typeof on === 'boolean'));

/* Whether a rule is used: as it was switched, else as it comes. */
function ruleIsOn(rule) { return ruleSwitches.get(rule.id) ?? rule.enabled !== false; }

function switchRule(rule, on) {
  if (on === (rule.enabled !== false)) ruleSwitches.delete(rule.id); else ruleSwitches.set(rule.id, on);
  keepWrite('rules', Object.fromEntries(ruleSwitches));
}

/* ── Findings ticked off ──────────────────────────────────────────────────── */

/* A finding's mark → the day it was ticked. The oldest go when there are
   more than fit well in the browser's storage. */
const DONE_MARKS_KEPT = 20000;
const doneMarks = new Map(Object.entries(keepRead('done', {})));

function today() { return Math.floor(Date.now() / 86400000); }

function findingIsDone(finding) { return doneMarks.has(finding.mark); }

function markFindings(findings, done) {
  for (const { mark } of findings) if (done) doneMarks.set(mark, today()); else doneMarks.delete(mark);
  if (doneMarks.size > DONE_MARKS_KEPT) {
    const oldest = [...doneMarks].sort((a, b) => a[1] - b[1]).slice(0, doneMarks.size - DONE_MARKS_KEPT);
    for (const [mark] of oldest) doneMarks.delete(mark);
  }
  keepWrite('done', Object.fromEntries(doneMarks));
}
