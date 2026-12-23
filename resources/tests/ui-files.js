/* ==========================================================================
   A PAGE'S SCRIPT FILES KEEP TO THEIR RULES

   For a page whose script is several files that share one object, as
   rtm.html's (RtmUI) and ensdf.html's (EnsdfUI) are. The first of the files
   (rtm-ui-core.js, ensdf-ui-core.js) lists them and says how a file takes
   what it uses of the others; each page's test-ui-files.js gives
   checkUiFiles() what is its own -- the page, the files' names, the object,
   the actions' prefix, and the names the files may use that they neither
   declare nor take from ui -- and the checks are made here. Nothing is run.
   The files are read, and checked to keep to the rules:

     * the page loads every one of them, once, with a version stamp, in the
       order the first of them lists them;
     * each is one function given the object as `ui`, in strict mode;
     * what a file takes from ui at its top is given by the file named over
       it there, which is loaded before it, and no name is given by two;
     * what a file reads as ui.name is given by a file after it, and is read
       inside a function, not while the files load;
     * ui is used in no other way, and written only where a file gives its
       names, at its end;
     * nothing is taken that the file does not use, nothing given that no
       other file uses, and nothing declared at a file's top that nothing
       uses;
     * a name a file gives is not assigned again: a name taken from ui is the
       value it had when the file loaded, so what changes and is shared is a
       field of `state`;
     * no name is used that the file neither declares nor takes from ui, but
       the language's, the browser's and those of the page's other scripts,
       as the page's test lists them; each of the last is in the script it is
       listed under, which the page loads, and is used;
     * each action in the page's markup (data-on-click="rtm:..." in rtm.html)
       is registered, by one file, and each one registered is used. A page
       that makes its buttons in its script, as svensk_text.html does, may
       name an action there as a string of its own ('st:keep').

   All but the first three need the files parsed. Node carries a parser
   (acorn) and lends it when started with --expose-internals, so the page's
   test is started again that way; an `acorn` installed where Node finds it
   is used before that. With neither, those checks are skipped and the last
   line says so.

   The exit status is 0 when every check passed.
   ========================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..', '..');
const NODES_OWN = 'internal/deps/acorn/acorn/dist/acorn';

const acorn = (() => {
  try { return require('acorn'); } catch (e) { /* none installed: Node's own, then */ }
  try { return require(NODES_OWN); } catch (e) { return null; }
})();

/** A list of names written as one string, one or more spaces apart. */
const words = (s) => s.split(/\s+/).filter(Boolean);
const isName = (s) => /^[\w$]+$/.test(s);

/* ---------------------------------------------------------------------
   The files parsed: how ui and every other name is used
   --------------------------------------------------------------------- */
const FUNCTIONS = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);
/** A node's child nodes. */
function children(node) {
  const out = [];
  for (const key of Object.keys(node)) {
    const v = node[key];
    if (Array.isArray(v)) { for (const x of v) if (x && typeof x.type === 'string') out.push(x); }
    else if (v && typeof v.type === 'string') out.push(v);
  }
  return out;
}
/** The identifiers a pattern binds or assigns: of `{ a, b: [c = 1, ...d] }`, a, c and d. */
function bound(p, out = []) {
  if (!p) return out;
  if (p.type === 'Identifier') out.push(p);
  else if (p.type === 'ObjectPattern') for (const q of p.properties) bound(q.type === 'RestElement' ? q.argument : q.value, out);
  else if (p.type === 'ArrayPattern') for (const q of p.elements) bound(q, out);
  else if (p.type === 'AssignmentPattern') bound(p.left, out);
  else if (p.type === 'RestElement') bound(p.argument, out);
  return out;
}
/** What a function's body declares, anywhere in it but inside the functions within: a block's let counts for the whole function. */
function declares(node, into) {
  for (const c of children(node)) {
    if (c.type === 'VariableDeclaration') for (const d of c.declarations) for (const id of bound(d.id)) into.add(id.name);
    if ((c.type === 'FunctionDeclaration' || c.type === 'ClassDeclaration' || c.type === 'ClassExpression') && c.id) into.add(c.id.name);
    if (c.type === 'CatchClause') for (const id of bound(c.param)) into.add(id.name);
    if (!FUNCTIONS.has(c.type)) declares(c, into);
  }
}

/**
 * One file read: the names it uses and declares nowhere (`free`, with the line of the first use), what its own
 * function declares (`top`) and how often each of those is used (`used`) and where assigned (`assigned`), how it
 * uses ui (`taken`, `given`, `reads`, `misuse`), and the actions it registers.
 */
function analyse(file, text) {
  const ast = acorn.parse(text, { ecmaVersion: 'latest', sourceType: 'script', locations: true });
  const out = { free: new Map(), top: new Set(), used: new Map(), assigned: new Map(), taken: [], given: [], reads: [], misuse: [], actions: [], strings: [] };
  const last = ast.body[ast.body.length - 1];
  const own = last && last.type === 'ExpressionStatement' && last.expression.type === 'CallExpression'
    && FUNCTIONS.has(last.expression.callee.type) ? last.expression.callee : null;
  if (!own) { out.misuse.push('the file is not one function, called'); return out; }
  const line = (node) => node.loc.start.line;
  const isUi = (node) => node.type === 'Identifier' && node.name === 'ui';
  const isUiMember = (node) => node.type === 'MemberExpression' && isUi(node.object);

  // The two places a file may use ui whole: `const { ... } = ui;` among its own statements, and `Object.assign(ui, { ... });` as the last of them.
  const statements = own.body.body;
  const takeAt = new Set();
  for (const s of statements) {
    if (s.type !== 'VariableDeclaration') continue;
    for (const d of s.declarations) if (d.init && isUi(d.init) && d.id.type === 'ObjectPattern') takeAt.add(d);
  }
  const end = statements[statements.length - 1];
  const call = end && end.type === 'ExpressionStatement' ? end.expression : null;
  const giveAt = call && call.type === 'CallExpression' && call.callee.type === 'MemberExpression' && !call.callee.computed
    && call.callee.object.name === 'Object' && call.callee.property.name === 'assign' && call.arguments.length === 2
    && isUi(call.arguments[0]) && call.arguments[1].type === 'ObjectExpression' ? call : null;
  const plain = (props, list, what) => {
    for (const p of props) {
      if (p.type === 'Property' && p.shorthand && !p.computed) list.push(p.key.name);
      else out.misuse.push(`line ${line(p)}: ${what} under another name, or spread`);
    }
  };

  const written = new Set();    // the ui.name that are assigned to, or deleted
  const find = (name, scope) => { let s = scope; while (s && !s.names.has(name)) s = s.up; return s; };
  const assign = (target, scope) => {
    if (isUiMember(target)) { written.add(target); return; }
    for (const id of bound(target)) {
      const s = find(id.name, scope);
      if (s && s.own) out.assigned.set(id.name, [...(out.assigned.get(id.name) || []), line(id)]);
    }
  };
  const enter = (fn, scope, calledNow) => {
    const inner = { names: new Set(), up: scope, own: fn === own, loading: calledNow && scope.loading };
    if (fn.type === 'FunctionExpression' && fn.id) inner.names.add(fn.id.name);
    if (fn.type !== 'ArrowFunctionExpression') inner.names.add('arguments');
    for (const p of fn.params) for (const id of bound(p)) inner.names.add(id.name);
    declares(fn.body, inner.names);
    if (inner.own) for (const n of inner.names) if (n !== 'ui' && n !== 'arguments') out.top.add(n);
    for (const p of fn.params) binding(p, inner);
    visit(fn.body, inner);
  };
  // A pattern that declares: the names it binds are no uses of them; its defaults and computed keys are read.
  const binding = (p, scope) => {
    if (!p || p.type === 'Identifier') return;
    if (p.type === 'ObjectPattern') {
      for (const q of p.properties) {
        if (q.type === 'RestElement') binding(q.argument, scope);
        else { if (q.computed) visit(q.key, scope); binding(q.value, scope); }
      }
    } else if (p.type === 'ArrayPattern') for (const q of p.elements) binding(q, scope);
    else if (p.type === 'AssignmentPattern') { binding(p.left, scope); visit(p.right, scope); }
    else if (p.type === 'RestElement') binding(p.argument, scope);
    else visit(p, scope);
  };
  function visit(node, scope) {
    switch (node.type) {
      case 'Identifier': {
        const s = find(node.name, scope);
        if (!s) { if (!out.free.has(node.name)) out.free.set(node.name, line(node)); return; }
        if (!s.own) return;
        if (node.name === 'ui') out.misuse.push(`line ${line(node)}: ui used whole`);
        else out.used.set(node.name, (out.used.get(node.name) || 0) + 1);
        return;
      }
      case 'FunctionDeclaration': case 'FunctionExpression': case 'ArrowFunctionExpression':
        enter(node, scope, false);
        return;
      case 'CallExpression':
        if (node === giveAt) {
          plain(node.arguments[1].properties, out.given, 'a name given');
          visit(node.callee, scope);
          visit(node.arguments[1], scope);
          return;
        }
        if (node.callee.type === 'Identifier' && node.callee.name === 'registerActions' && !find('registerActions', scope)) {
          const arg = node.arguments[0];
          if (node.arguments.length !== 1 || arg.type !== 'ObjectExpression') out.misuse.push(`line ${line(node)}: registerActions given something other than a list of actions`);
          else {
            for (const p of arg.properties) {
              if (p.type === 'Property' && !p.computed && p.key.type === 'Literal' && typeof p.key.value === 'string') out.actions.push(p.key.value);
              else out.misuse.push(`line ${line(p)}: an action registered under a name that is not written out`);
            }
          }
        }
        // A function called where it is written runs when what is around it does.
        if (FUNCTIONS.has(node.callee.type)) enter(node.callee, scope, true);
        else visit(node.callee, scope);
        for (const a of node.arguments) visit(a, scope);
        return;
      case 'VariableDeclarator':
        if (takeAt.has(node)) { plain(node.id.properties, out.taken, 'a name taken'); return; }
        binding(node.id, scope);
        if (node.init) visit(node.init, scope);
        return;
      case 'CatchClause':
        binding(node.param, scope);
        visit(node.body, scope);
        return;
      case 'MemberExpression':
        if (isUi(node.object) && (find('ui', scope) || {}).own) {
          out.reads.push({ name: node.computed || node.property.type !== 'Identifier' ? null : node.property.name,
            line: line(node), loading: scope.loading, written: written.has(node) });
        } else visit(node.object, scope);
        if (node.computed) visit(node.property, scope);
        return;
      case 'Literal': if (typeof node.value === 'string') out.strings.push(node.value); return;
      case 'Property': case 'MethodDefinition': case 'PropertyDefinition':
        if (node.computed) visit(node.key, scope);
        if (node.value) visit(node.value, scope);
        return;
      case 'ClassDeclaration': case 'ClassExpression':
        if (node.superClass) visit(node.superClass, scope);
        visit(node.body, scope);
        return;
      case 'LabeledStatement': visit(node.body, scope); return;
      case 'BreakStatement': case 'ContinueStatement': case 'MetaProperty': return;
      case 'AssignmentExpression': assign(node.left, scope); break;
      case 'UpdateExpression': assign(node.argument, scope); break;
      case 'UnaryExpression': if (node.operator === 'delete') assign(node.argument, scope); break;
      case 'ForInStatement': case 'ForOfStatement': if (node.left.type !== 'VariableDeclaration') assign(node.left, scope); break;
      default:
    }
    for (const c of children(node)) visit(c, scope);
  }
  const program = { names: new Set(), up: null, own: false, loading: true };
  declares(ast, program.names);
  for (const s of ast.body) {
    if (s === last) { enter(own, program, true); for (const a of last.expression.arguments) visit(a, program); } else visit(s, program);
  }
  return out;
}

/**
 * The checks, made on one page's files; the results are printed, and the
 * exit status set.
 *
 * @param {Object} page
 * @param {string} page.html - the page, from the site's root: 'rtm.html'
 * @param {string} page.prefix - the files' names: rtm-ui.js and rtm-ui-*.js for 'rtm-ui'
 * @param {string} [page.dir] - their folder, from the site's root: 'rtm/js' (by default 'resources/js')
 * @param {string} page.shared - the object they share: 'RtmUI'
 * @param {string} page.action - the prefix of the page's actions: 'rtm' for data-on-click="rtm:..."
 * @param {boolean} [page.actionStrings] - whether the files name actions as strings, for the buttons they make
 * @param {string[]} page.language - the language's names the files use
 * @param {string[]} page.browser - the browser's
 * @param {Array<[string, string]>} page.otherScripts - [script, name] for each name of the page's other
 *   scripts the files use: a script of the site by its path, read here; another's by what the page's
 *   tag for it holds
 */
function checkUiFiles(page) {
  // The page's test again, with the parser Node lends: it prints what is printed.
  if (!acorn && !process.execArgv.includes('--expose-internals')) {
    const flag = ['--expose-internals'];
    if (spawnSync(process.execPath, [...flag, '-e', `require('${NODES_OWN}')`]).status === 0) {
      const again = spawnSync(process.execPath, [...flag, process.argv[1]], { stdio: 'inherit' });
      process.exitCode = again.status === null ? 1 : again.status;
      return;
    }
  }

  const failures = [];
  let checks = 0;
  /** One check: `bad` is what breaks it, a line each; none is a pass. */
  function check(what, bad) {
    checks++;
    if (!bad.length) { console.log(`  ok    ${what}`); return; }
    console.log(`  FAIL  ${what}:`);
    for (const b of bad) console.log(`          ${b}`);
    failures.push(what);
  }
  const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

  /* ---------------------------------------------------------------------
     The files, and the order they are loaded in
     --------------------------------------------------------------------- */
  const html = read(page.html);
  const FILE = `${page.prefix}(?:-[\\w-]+)?\\.js`;
  const dir = page.dir || 'resources/js';
  const DIR = dir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const onDisk = fs.readdirSync(path.join(root, dir)).filter((f) => new RegExp(`^${FILE}$`).test(f)).sort();
  const stamped = [...html.matchAll(new RegExp(`<script src="\\./${DIR}/(${FILE})\\?v=\\w+"></script>`, 'g'))].map((m) => m[1]);
  const asked = [...html.matchAll(new RegExp(`<script\\b[^>]*\\bsrc="[^"]*/(${FILE})[^"]*"`, 'g'))].map((m) => m[1]);
  const texts = new Map(onDisk.map((f) => [f, read(`${dir}/${f}`)]));
  const CORE = `${page.prefix}-core.js`, LAST = `${page.prefix}.js`;
  const coreText = texts.get(CORE) || '';
  const listed = [...coreText.slice(0, coreText.indexOf('*/')).matchAll(new RegExp(`^ {5}(${page.prefix}(?:-[\\w-]+)?) {2,}\\S`, 'gm'))].map((m) => `${m[1]}.js`);

  check(`${page.html} loads each of the ${onDisk.length} ${page.prefix} files once, with a version stamp`, [
    ...onDisk.filter((f) => stamped.filter((s) => s === f).length !== 1).map((f) => `${f}: ${stamped.filter((s) => s === f).length} times`),
    ...stamped.filter((f) => !onDisk.includes(f)).map((f) => `${f}: asked for, and not in ${dir}`),
    ...(asked.length !== stamped.length ? [`${asked.length} tags name one of the files, ${stamped.length} as ./${dir}/<file>?v=<stamp>`] : []),
  ]);
  // The page and the first file, as two lines that line up.
  const pad = (s) => `${s}:`.padEnd(Math.max(page.html.length, CORE.length) + 3);
  check(`in the order ${CORE} lists them: ${CORE} first, ${LAST} last`, [
    ...(stamped.join(' ') === listed.join(' ') ? [] : [`${pad(page.html)}${stamped.join(' ')}`, `${pad(CORE)}${listed.join(' ')}`]),
    ...(stamped[0] === CORE && stamped[stamped.length - 1] === LAST ? [] : [`first ${stamped[0]}, last ${stamped[stamped.length - 1]}`]),
  ]);
  // The order the rest is checked against: the page's.
  const order = stamped.filter((f) => texts.has(f));
  const at = (file) => order.indexOf(file);

  /* ---------------------------------------------------------------------
     Each file's shape, and what it takes and gives, as its text has them
     --------------------------------------------------------------------- */
  const takes = new Map();    // file → Map(name → the file it says the name is from)
  const gives = new Map();    // file → [names]
  {
    const shape = [];
    const lists = [];
    for (const file of order) {
      const text = texts.get(file);
      const open = text.match(new RegExp(`^\\/\\*[\\s\\S]*?\\*\\/\\n(const ${page.shared} = \\{\\};\\n)?\\(function \\(ui\\) \\{\\n {2}'use strict';\\n`));
      if (!open) shape.push(`${file}: does not begin, after its heading, with (function (ui) { and 'use strict';`);
      else if (!!open[1] !== (file === CORE)) shape.push(`${file}: ${page.shared} is declared by ${CORE}, and only there`);
      if (!text.endsWith(`\n}(${page.shared}));\n`)) shape.push(`${file}: does not end with }(${page.shared}));`);

      const taken = new Map();
      const blocks = [...text.matchAll(/\n {2}const \{\n([\s\S]*?)\n {2}\} = ui;\n/g)];
      if (blocks.length > 1) lists.push(`${file}: takes from ui in ${blocks.length} places`);
      let from = null;
      for (const line of blocks.length ? blocks[0][1].split('\n') : []) {
        const head = line.match(new RegExp(`^ {4}// (${FILE})$`));
        if (head) { from = head[1]; continue; }
        for (const name of line.split(',').map((s) => s.trim()).filter(Boolean)) {
          if (!isName(name)) lists.push(`${file}: takes "${name}", which is not a plain name`);
          else if (!from) lists.push(`${file}: takes ${name} with no file named over it`);
          else if (taken.has(name)) lists.push(`${file}: takes ${name} twice`);
          else taken.set(name, from);
        }
      }
      takes.set(file, taken);

      const given = text.match(new RegExp(`\\n {2}Object\\.assign\\(ui, \\{\\n([\\s\\S]*?)\\n {2}\\}\\);\\n\\}\\(${page.shared}\\)\\);\\n$`));
      const names = given ? given[1].split(',').map((s) => s.trim()).filter(Boolean) : [];
      for (const name of names) if (!isName(name)) lists.push(`${file}: gives "${name}", which is not a plain name`);
      gives.set(file, names.filter(isName));
    }
    check(`each is one function given ${page.shared} as \`ui\`, in strict mode`, shape);
    check('what each takes from ui and gives it is a list of plain names, the taken under the file they are from', lists);
  }
  const giver = new Map();    // name → the file that gives it
  {
    const twice = [];
    for (const file of order) {
      for (const name of gives.get(file)) {
        if (giver.has(name)) twice.push(`${name}: given by ${giver.get(name)} and by ${file}`);
        else giver.set(name, file);
      }
    }
    check(`no name is given by two files (${giver.size} names)`, twice);

    const wrong = [];
    let n = 0;
    for (const file of order) {
      for (const [name, from] of takes.get(file)) {
        n++;
        if (giver.get(name) !== from) wrong.push(`${file}: takes ${name} as from ${from}, which ${giver.has(name) ? `${giver.get(name)} gives` : 'no file gives'}`);
        else if (at(from) >= at(file)) wrong.push(`${file}: takes ${name} at its top from ${from}, which is loaded after it`);
      }
    }
    check(`what a file takes at its top, the file named over it gives, and is loaded before it (${n} names)`, wrong);
  }

  // How many of the checks need the files parsed: said in the last line where they could not be.
  const NEED_PARSER = 8;
  if (acorn) {
    const before = checks;
    const seen = new Map(order.map((f) => [f, analyse(f, texts.get(f))]));
    const each = (fn) => { const bad = []; for (const f of order) fn(f, seen.get(f), (text) => bad.push(`${f}: ${text}`)); return bad; };
    const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

    check('the files parsed say the same: one taking at the top, one giving as the last statement', each((f, a, bad) => {
      for (const m of a.misuse) bad(m);
      if (!same(a.taken, [...takes.get(f).keys()])) bad(`takes ${a.taken.length} names where its text lists ${takes.get(f).size}`);
      if (!same(a.given, gives.get(f))) bad(`gives ${a.given.length} names where its text lists ${gives.get(f).length}`);
    }));

    let reads = 0;
    check('what a file reads as ui.name is given by a file after it, inside a function, and never written', each((f, a, bad) => {
      for (const r of a.reads) {
        reads++;
        const where = `line ${r.line}: ui.${r.name === null ? '[…]' : r.name}`;
        if (r.name === null) bad(`${where} is not a name written out`);
        else if (r.written) bad(`${where} is written: ui is given names only at a file's end`);
        else if (!giver.has(r.name)) bad(`${where} is given by no file`);
        else if (at(giver.get(r.name)) <= at(f)) bad(`${where} is ${giver.get(r.name) === f ? "the file's own" : `from ${giver.get(r.name)}, loaded before it: taken at the top instead`}`);
        else if (r.loading) bad(`${where} is read while the files load, when ${giver.get(r.name)} has not given it yet`);
      }
    }));

    check('nothing is taken that the file does not use, and nothing declared at its top that nothing uses', each((f, a, bad) => {
      for (const name of a.taken) if (!a.used.get(name)) bad(`takes ${name} and does not use it`);
      for (const name of a.top) if (!a.used.get(name) && !a.taken.includes(name)) bad(`declares ${name}, which nothing uses`);
    }));

    const wanted = new Set();
    for (const f of order) { for (const name of seen.get(f).taken) wanted.add(name); for (const r of seen.get(f).reads) wanted.add(r.name); }
    check('nothing is given that no other file uses', each((f, a, bad) => {
      for (const name of a.given) if (!wanted.has(name)) bad(`gives ${name}, which no file takes or reads`);
    }));

    check('a name given is not assigned again, nor one taken: what changes and is shared is a field of state', each((f, a, bad) => {
      for (const name of [...a.given, ...a.taken]) {
        if (a.assigned.has(name)) bad(`${name} is ${a.given.includes(name) ? 'given' : 'taken'}, and assigned on line ${a.assigned.get(name).join(', ')}`);
      }
    }));

    const known = new Set([...page.language, ...page.browser, ...page.otherScripts.map(([, name]) => name), page.shared]);
    const outside = new Set();
    check('no name is used that the file neither declares nor takes from ui, but those listed in this test', each((f, a, bad) => {
      for (const [name, where] of a.free) {
        outside.add(name);
        if (!known.has(name)) bad(`line ${where}: ${name}`);
      }
    }));
    const loaders = [html, ...order.map((f) => texts.get(f))];
    check('each name listed here is used, and each of another script is in that script, which the page loads', [
      ...[...known].filter((name) => !outside.has(name)).map((name) => `${name}: listed, and no file uses it`),
      ...page.otherScripts.flatMap(([file, name]) => {
        const ours = !file.startsWith('/');
        if (ours && !fs.existsSync(path.join(root, file))) return [`${file}: not there`];
        if (ours && !new RegExp(`(?<![\\w$])${name}(?![\\w$])`).test(read(file))) return [`${file}: does not hold ${name}`];
        return loaders.some((t) => t.includes(file)) ? [] : [`${file}: neither ${page.html} nor a file of the page asks for it`];
      }),
    ]);

    const registered = new Map();   // action → the files that register it
    for (const f of order) for (const name of seen.get(f).actions) registered.set(name, [...(registered.get(name) || []), f]);
    const inMarkup = new Set();
    for (const m of html.matchAll(new RegExp(`\\bdata-on-[a-z]+="(${page.action}:[\\w-]+)"`, 'g'))) inMarkup.add(m[1]);
    for (const f of order) {
      for (const m of texts.get(f).matchAll(new RegExp(`\\bdata-on-[a-z]+=\\\\?"(${page.action}:[\\w-]+)\\\\?"|\\bdataset\\.on[A-Z][a-z]+ = '(${page.action}:[\\w-]+)'`, 'g'))) inMarkup.add(m[1] || m[2]);
    }
    if (page.actionStrings) for (const f of order) for (const s of seen.get(f).strings) if (new RegExp(`^${page.action}:[\\w-]+$`).test(s)) inMarkup.add(s);
    check(`each action of the page is registered, by one file, and each one registered is used (${registered.size} actions)`, [
      ...[...inMarkup].filter((name) => !registered.has(name)).map((name) => `${name}: in the markup, and registered by no file`),
      ...[...registered].filter(([, files]) => files.length > 1).map(([name, files]) => `${name}: registered by ${files.join(' and ')}`),
      ...[...registered.keys()].filter((name) => !inMarkup.has(name)).map((name) => `${name}: registered, and nothing in the markup asks for it`),
    ]);
    if (checks - before !== NEED_PARSER) check(`this file counts ${NEED_PARSER} checks that need a parser`, [`there are ${checks - before}`]);
    console.log(`\n  ${order.length} files, ${giver.size} names given, ${reads} read as ui.name, ${registered.size} actions`);
  }

  console.log(`\n${checks - failures.length} of ${checks} checks passed`
    + (acorn ? '' : `; ${NEED_PARSER} more need a parser, and were skipped: this Node lends none (--expose-internals), and no acorn is installed`));
  process.exitCode = failures.length ? 1 : 0;
}

module.exports = { checkUiFiles, words };
