/* ==========================================================================
   test-page.js

   What the page, its stylesheet and its scripts ask of one another, read
   without running them: a name that nothing declares, an id that is nowhere,
   an action that nobody registers or a class without a rule shows itself in a
   browser only when somebody comes to that very part.

     node ensdf/tests/test-page.js

     1. the modules and the workers: each name they use is declared, or is the
        language's, the browser's or another script's that is listed here
        (test-ui-files.js has the same for the ensdf-ui files); nothing is
        declared at a module's top that nothing uses
     2. the ids: none twice; each that the scripts, the page's own labels and
        its (i) buttons refer to is in the page, or made by a script
     3. the classes: each that is used has a rule, but those listed here that
        only mark a place; each rule is of a class that is used
     4. the custom properties of the stylesheet: each used is set
     5. the stamps: a file has one stamp wherever it is asked for

   The parser is acorn, or the copy inside Node: without either, part 1 says
   that it is left out. The exit status is 0 when every check passed.
   ========================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = process.env.SITE_ROOT || path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

const NODES_OWN = 'internal/deps/acorn/acorn/dist/acorn';
const acorn = (() => {
  try { return require('acorn'); } catch (e) { /* none installed: Node's own, then */ }
  try { return require(NODES_OWN); } catch (e) { return null; }
})();
if (!acorn && !process.execArgv.includes('--expose-internals')) {
  /* The test again, with the parser that Node lends: it prints what is printed. */
  const r = spawnSync(process.execPath, ['--expose-internals', '--no-warnings', __filename], { stdio: 'inherit', env: process.env });
  process.exit(r.status === null ? 1 : r.status);
}

let made = 0, failed = 0;
function check(what, bad) {
  made++;
  const list = bad === true ? [] : bad === false ? ['no'] : bad;
  if (list.length) failed++;
  console.log(`  ${list.length ? 'FAIL' : 'ok  '}  ${what}`);
  for (const x of list.slice(0, 12)) console.log(`          ${x}`);
  if (list.length > 12) console.log(`          and ${list.length - 12} more`);
}

const SCRIPTS = fs.readdirSync(path.join(root, 'ensdf/js')).filter((f) => f.endsWith('.js')).sort();
const MODULES = SCRIPTS.filter((f) => !/^ensdf-ui/.test(f));
const page = read('ensdf.html');
const css = read('ensdf/css/ensdf.css');
/** A script without its comments, which name what they like: a line that is only a comment, and a block that begins a line. */
const bare = (t) => t.replace(/^[ \t]*\/\*[\s\S]*?\*\//gm, '').replace(/^[ \t]*\/\/.*$/gm, '');
const text = new Map(SCRIPTS.map((f) => [f, bare(read(`ensdf/js/${f}`))]));

/* ---------------------------------------------------------------------
   1. Names
   --------------------------------------------------------------------- */
const LANGUAGE = 'Array ArrayBuffer Boolean DataView Date Error Float64Array Infinity Int32Array JSON Map Math NaN Number Object Promise Reflect RegExp Set String Symbol TypeError Uint8Array Uint16Array Uint32Array WeakMap encodeURIComponent decodeURIComponent isFinite isNaN parseFloat parseInt undefined globalThis Intl RangeError';
const BROWSER = 'AbortController AbortSignal Blob CSS DOMException DOMParser DecompressionStream Event File FileReader HTMLElement IDBKeyRange Image MutationObserver Node Path2D ResizeObserver Response SVGElement TextDecoder TextEncoder URL Worker XMLSerializer cancelAnimationFrame clearInterval clearTimeout console devicePixelRatio document fetch getComputedStyle importScripts indexedDB location matchMedia navigator performance postMessage requestAnimationFrame self setInterval setTimeout structuredClone window';
/* `module` and `require` are Node's, where a module is run by itself. */
const NODES = 'module require process';
/* The page's other scripts, and what of them the modules use. */
const OTHERS = { 'resources/js/kvot-errors.js': 'ignoreFailure notifyUser reportFailure', 'resources/js/kvot-safe.js': 'kvotCsvCell kvotEscapeHtml kvotFileTooLarge kvotFormatBytes', 'resources/js/kvot-actions.js': 'registerActions' };

const FUNCTIONS = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);
function children(node) {
  const out = [];
  for (const key of Object.keys(node)) {
    const v = node[key];
    if (Array.isArray(v)) { for (const x of v) if (x && typeof x.type === 'string') out.push(x); } else if (v && typeof v.type === 'string') out.push(v);
  }
  return out;
}
/* The names a pattern binds: of `{ a, b: [c = 1, ...d] }`, a, c and d. */
function bound(p, out = []) {
  if (!p) return out;
  if (p.type === 'Identifier') out.push(p.name);
  else if (p.type === 'ObjectPattern') for (const q of p.properties) bound(q.type === 'RestElement' ? q.argument : q.value, out);
  else if (p.type === 'ArrayPattern') for (const q of p.elements) bound(q, out);
  else if (p.type === 'AssignmentPattern') bound(p.left, out);
  else if (p.type === 'RestElement') bound(p.argument, out);
  return out;
}
/* What a function's body declares, but inside the functions in it. */
function declares(node, into) {
  for (const c of children(node)) {
    if (c.type === 'VariableDeclaration') for (const d of c.declarations) for (const n of bound(d.id)) into.set(n, 0);
    if ((c.type === 'FunctionDeclaration' || c.type === 'ClassDeclaration') && c.id) into.set(c.id.name, 0);
    if (c.type === 'CatchClause') for (const n of bound(c.param)) into.set(n, 1);
    if (!FUNCTIONS.has(c.type)) declares(c, into);
  }
}
/**
 * The names a file uses and declares nowhere, with the line of the first use;
 * and those declared at the top of its own function that nothing uses.
 */
function names(code) {
  const ast = acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'script', locations: true });
  const free = new Map(), scopes = [];
  const use = (name, scope, line) => {
    let s = scope;
    while (s && !s.names.has(name)) s = s.up;
    if (s) s.names.set(name, s.names.get(name) + 1); else if (!free.has(name)) free.set(name, line);
  };
  function enter(fn, scope) {
    const inner = { names: new Map(), up: scope, depth: scope.depth + 1, body: fn };
    if (fn.type === 'FunctionExpression' && fn.id) inner.names.set(fn.id.name, 1);
    if (fn.type !== 'ArrowFunctionExpression') inner.names.set('arguments', 1);
    for (const p of fn.params) for (const n of bound(p)) inner.names.set(n, 1);
    declares(fn.body, inner.names);
    scopes.push(inner);
    for (const p of fn.params) pattern(p, inner);
    visit(fn.body, inner);
  }
  /* A pattern that declares: its names are no uses of them; its defaults and computed keys are read. */
  function pattern(p, scope) {
    if (!p || p.type === 'Identifier') return;
    if (p.type === 'ObjectPattern') for (const q of p.properties) { if (q.type === 'RestElement') pattern(q.argument, scope); else { if (q.computed) visit(q.key, scope); pattern(q.value, scope); } }
    else if (p.type === 'ArrayPattern') for (const q of p.elements) pattern(q, scope);
    else if (p.type === 'AssignmentPattern') { pattern(p.left, scope); visit(p.right, scope); }
    else if (p.type === 'RestElement') pattern(p.argument, scope);
  }
  function visit(node, scope) {
    switch (node.type) {
      case 'Identifier': use(node.name, scope, node.loc.start.line); return;
      case 'FunctionDeclaration': case 'FunctionExpression': case 'ArrowFunctionExpression': enter(node, scope); return;
      case 'VariableDeclarator': pattern(node.id, scope); if (node.init) visit(node.init, scope); return;
      case 'CatchClause': pattern(node.param, scope); visit(node.body, scope); return;
      case 'MemberExpression': visit(node.object, scope); if (node.computed) visit(node.property, scope); return;
      case 'Property': case 'MethodDefinition': case 'PropertyDefinition': if (node.computed) visit(node.key, scope); if (node.value) visit(node.value, scope); return;
      case 'LabeledStatement': visit(node.body, scope); return;
      case 'BreakStatement': case 'ContinueStatement': case 'MetaProperty': return;
      default: for (const c of children(node)) visit(c, scope);
    }
  }
  const program = { names: new Map(), up: null, depth: 0 };
  declares(ast, program.names);
  for (const s of ast.body) visit(s, program);
  /* The function that holds the module: the longest of those in the file. */
  const top = scopes.filter((s) => s.depth <= 2).sort((a, b) => (b.body.end - b.body.start) - (a.body.end - a.body.start)).find((s) => s.names.size > 3);
  const idle = top ? [...top.names].filter(([n, times]) => !times && n !== 'arguments').map(([n]) => n) : [];
  return { free, idle };
}

console.log('\n1. Names\n');
if (!acorn) console.log('  left out: there is no parser here');
else {
  const known = new Set([LANGUAGE, BROWSER, NODES, ...Object.values(OTHERS)].join(' ').split(' '));
  const wrong = [], idle = [], met = new Set();
  for (const f of MODULES) {
    const r = names(read(`ensdf/js/${f}`));
    for (const [n, line] of r.free) { met.add(n); if (!known.has(n) && !/^KVOT_/.test(n)) wrong.push(`${f}:${line}  ${n}`); }
    for (const n of r.idle) idle.push(`${f}  ${n}`);
  }
  check(`the ${MODULES.length} modules use no name that nothing declares`, wrong);
  check('nothing is declared at a module’s top that it does not use', idle);
  check('each name of the page’s other scripts that is listed here is one of theirs',
    Object.entries(OTHERS).flatMap(([f, list]) => { const t = read(f); return list.split(' ').filter((n) => !new RegExp(`\\bfunction ${n}\\b|window\\.${n}\\s*=`).test(t)).map((n) => `${n} is not in ${f}`); }));
}

/* ---------------------------------------------------------------------
   2. Ids
   --------------------------------------------------------------------- */
console.log('\n2. Ids and actions\n');
const all = (re, t) => [...t.matchAll(re)].map((m) => m[1]);
const inPage = all(/\bid="([^"]+)"/g, page), has = new Set(inPage), byScript = new Set();
for (const t of text.values()) { for (const id of all(/\bid="([A-Za-z][\w-]*)"/g, t)) byScript.add(id); for (const id of all(/\.id = '([A-Za-z][\w-]*)'/g, t)) byScript.add(id); }
/* Two that the inventory's makers of a field and of a foot are given: day('nzInvOn', …), foot('nzInvTotal', …). */
for (const id of all(/\b(?:day|foot)\('(nz[\w-]*)'/g, text.get('ensdf-ui-inventory.js'))) byScript.add(id);
/* The panel that an (i) opens is kvot-info.js's, the site's menu site.js's. */
for (const id of ['kvot-info-panel', 'menu']) byScript.add(id);
const there = (id) => has.has(id) || byScript.has(id);
check(`none of the page’s ${inPage.length} ids is there twice`, inPage.filter((x, i) => inPage.indexOf(x) !== i));
check('each id that a script asks for is in the page, or made by one', [...text].flatMap(([f, t]) => [...new Set(all(/(?:\$|getElementById)\('([A-Za-z][\w-]*)'\)/g, t))].filter((id) => !there(id)).map((id) => `${f}  ${id}`)));
check('each selector of a script that begins with an id has it', [...text].flatMap(([f, t]) => [...new Set(all(/(?:querySelector|querySelectorAll|closest|matches)\('#([A-Za-z][\w-]*)/g, t))].filter((id) => !there(id)).map((id) => `${f}  #${id}`)));
check('each label, description and control that the page’s markup refers to is there',
  [...new Set(all(/\b(?:aria-controls|aria-labelledby|aria-describedby|(?<![-\w])for)="([^"]+)"/g, page).flatMap((v) => v.split(/\s+/)))].filter((id) => !there(id)));
check('each id that has rules is in the page, or made by a script', [...new Set(all(/#([A-Za-z][\w-]*)/g, css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/#[0-9a-f]{3,8}\b/gi, '')))].filter((id) => !there(id)));
const registered = new Set([...text.values()].flatMap((t) => all(/^\s*'(nz:[A-Za-z]+)'\s*(?::|\()/gm, t)));
check(`each action of the page and of what the scripts write is registered (${registered.size})`,
  [...new Set([...all(/data-on-[a-z]+="(nz:[^"]+)"/g, page), ...[...text.values()].flatMap((t) => all(/data-on-[a-z]+="(nz:[A-Za-z]+)"/g, t))])].filter((a) => !registered.has(a)));

/* ---------------------------------------------------------------------
   3. Classes
   --------------------------------------------------------------------- */
console.log('\n3. Classes\n');
/* What only marks a place, for a script or a test to find it by, and has its looks from another class or none at all. */
const MARKS = new Set(`nz-chainview nz-chartview nz-edge-label nz-help-keys nz-hot-ring nz-inv-badrow nz-kind- nz-pop-open nz-rad-notes nz-ray-head
  nz-ray-line nz-scheme-parent nz-schemeview nz-skips nz-spec-brush nz-spec-kind nz-spec-mark nz-tabof nz-topic nz-trend-beside nz-trend-here
  nz-trend-line nz-trend-mark nz-trend-names nz-trend-off`.split(/\s+/).filter(Boolean));
/* Written in two parts: nz-kind-${kind}. */
const PUT_TOGETHER = /^nz-kind-(adopted|decay|reaction)$/;
const PROPERTIES = new Set(all(/(--nz-[\w-]+)/g, css + page + [...text.values()].join('\n')).map((p) => p.slice(2)));
const usedClasses = new Map();
for (const [f, t] of [['ensdf.html', page.replace(/<!--[\s\S]*?-->/g, '')], ...text]) {
  for (const c of all(/(?<![\w#/-])(nz-[a-z][a-z0-9-]*)/g, t)) if (!PROPERTIES.has(c)) usedClasses.set(c, f);
}
const styled = new Set([...all(/\.(nz-[a-z][a-z0-9-]*)/g, css.replace(/\/\*[\s\S]*?\*\//g, '')), ...all(/::highlight\((nz-[\w-]+)\)/g, css)]);
check(`each class that is used has a rule (${usedClasses.size})`, [...usedClasses].filter(([c]) => !styled.has(c) && !MARKS.has(c)).map(([c, f]) => `${c}  <- ${f}`));
check('each class with a rule is used', [...styled].filter((c) => !usedClasses.has(c) && !PUT_TOGETHER.test(c)));
check('each class listed here as a mark alone is one', [...MARKS].filter((c) => styled.has(c) || !usedClasses.has(c)));

/* ---------------------------------------------------------------------
   4. Custom properties
   --------------------------------------------------------------------- */
console.log('\n4. Colours and measures\n');
const shared = read('resources/css/kvot.css') + (fs.existsSync(path.join(root, 'resources/css/kvot-info.css')) ? read('resources/css/kvot-info.css') : '');
const setHere = new Set([...all(/(--[\w-]+)\s*:/g, css), ...all(/(--[\w-]+)\s*:/g, shared), ...[...text.values()].flatMap((t) => [...all(/setProperty\('(--[\w-]+)'/g, t), ...all(/(--[\w-]+):\$\{/g, t)])]);
check('each custom property the stylesheet uses without a value to fall back on is set', [...new Set(all(/var\((--[\w-]+)\)/g, css))].filter((p) => !setHere.has(p)));
check('each colour a script asks the page for is set', [...new Set([...text.values()].flatMap((t) => all(/cssVar\('(--[\w-]+)'/g, t)))].filter((p) => !setHere.has(p)));

/* ---------------------------------------------------------------------
   5. Stamps
   --------------------------------------------------------------------- */
console.log('\n5. Stamps\n');
const stamps = new Map();
const others = ['rdc.html', 'canister_inventory.html', 'dose_coefficients.html'].filter((f) => fs.existsSync(path.join(root, f)));
const says = [['ensdf.html', page], ...text, ...others.map((f) => [f, read(f)])];
for (const [f, t] of says) {
  for (const m of t.matchAll(/([\w./-]*?)(ensdf(?:-[\w-]+\.js|\.css))\?v=(\w+)/g)) {
    if (!stamps.has(m[2])) stamps.set(m[2], new Map());
    stamps.get(m[2]).set(m[3], [...(stamps.get(m[2]).get(m[3]) || []), f]);
  }
}
check(`each of the tool’s ${stamps.size} files that carry one has the same stamp wherever it is asked for`,
  [...stamps].filter(([, s]) => s.size > 1).map(([file, s]) => `${file}: ${[...s].map(([v, by]) => `${v} in ${[...new Set(by)].join(', ')}`).join('; ')}`));
check('each script of the tool is asked for by the page or by another of its scripts, with a stamp', SCRIPTS.filter((f) => !stamps.has(f)));

console.log(`\n${made - failed} of ${made} checks pass`);
process.exitCode = failed ? 1 : 0;
