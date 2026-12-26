/* ==========================================================================
   SEARCH - what is looked for in the attributes

   A term that begins with @ looks in the attributes of what the files hold,
   and not in names alone:

     @unit          what has an attribute whose name holds "unit"
     @unit=Bq       what has one whose value holds "Bq"
     @unit="Bq"     what has one that is "Bq", and no more
     @=soil         any attribute whose value holds "soil"

   with * for any characters, as in names. The files are asked, since the tree
   holds the names of what is open in it alone: what they answer is kept for the
   filter (filterTree, rb-search.js), which shows beside each name what was
   found of it. The groups of the first of them are loaded as those of names
   are (rb-init.js, on 'search:changed').
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/** How many characters of an attribute's value stand beside a name. */
const ATTRIBUTE_SHOWN = 60;

/** How long the files are asked at a time, in ms, before the page has its turn. */
const ATTRIBUTE_TURN = 12;

/** What the last such search found: file -> Map of each path and what is said of it. */
let _attributeHits = { term: null, files: new Map() };

/** Whether a term has begun to say which attribute, and no more: the tree is shown whole, and the line under the box says how it goes on. */
function isAttributeTermBegun(term) {
  return /^\s*@\s*(=\s*"?\s*)?$/.test(term);
}

/**
 * What a term that begins with @ looks for.
 *
 * @param {string} term
 * @returns {{name: RegExp, value: RegExp, any: boolean}|null} `any`: in every attribute, whatever it is called.
 *   Null for a term that looks in names
 */
function attributeTerm(term) {
  const [, name, value = ''] = /^\s*@([^=]*)(?:=(.*))?$/s.exec(term) || [];
  if (name === undefined || isAttributeTermBegun(term)) return null;
  const sought = (text) => {
    const whole = /^"(.*)"$/s.exec(text);
    const { source } = wildcardToRegex(whole ? whole[1] : text.replace(/^"/, ''));   // (a quote not closed yet)
    return new RegExp(whole ? `^${source}$` : source, 'is');
  };
  return { name: sought(name.trim()), value: sought(value.trim()), any: !name.trim() };
}

/**
 * What is said beside the name of what was found: the attribute, and of a long
 * value the part that holds what was looked for.
 */
function attributeSaid(name, text, value) {
  const line = text.replace(/\s+/g, ' ').trim();
  if (line.length <= ATTRIBUTE_SHOWN) return `${name} = ${line}`;
  const found = value.exec(line);
  const from = Math.max(0, Math.min(found && found[0].length < ATTRIBUTE_SHOWN ? found.index - 15 : 0, line.length - ATTRIBUTE_SHOWN));
  return `${name} = ${from ? '…' : ''}${line.slice(from, from + ATTRIBUTE_SHOWN)}${from + ATTRIBUTE_SHOWN < line.length ? '…' : ''}`;
}

/** What a file's object has that is looked for: the first of its attributes that does, in words; null where none does. */
function attributeFound(file, path, sought) {
  const lazy = lazyStateOf(file);
  let names;
  let of;
  if (lazy) {
    const attrs = (path === '/' ? lazy.root : lazy.entity(path) || {}).attrs || {};
    names = Object.keys(attrs);
    of = (name) => attrs[name];
  } else {
    // (asked for by their names: a node's `attrs` has HDF5 look up every one of them)
    const { Module, Attribute } = window.h5wasm;
    names = Module.get_attribute_names(file.file_id, path);
    of = (name) => new Attribute(file.file_id, path, name);
  }
  for (const name of names) {
    // (whoever looks in all of them is after what is said of the values)
    if (!sought.name.test(name) || (sought.any && (name.startsWith('_') || name === 'DIMENSION_LIST' || name === 'REFERENCE_LIST'))) continue;
    let text;
    try { text = attributeText(attrValue(of(name)), true); } catch (e) { continue; }   // (it cannot be read)
    if (sought.value.test(text)) return attributeSaid(name, text, sought.value);
  }
  return null;
}

/**
 * Everything in some files that has what is looked for, kept for the filter.
 *
 * @param {string[]} fileKeys
 * @param {string} term - One that attributeTerm reads
 * @param {function(): boolean} wanted - Whether it is still looked for
 * @returns {Promise<[string, string][]|null>} The file and the path of each, in the files' order; null where it is not any more
 */
async function findInAttributes(fileKeys, term, wanted) {
  const sought = attributeTerm(term);
  const files = new Map();
  const found = [];
  let since = performance.now();
  for (const fileKey of fileKeys) {
    const file = loadedFiles[fileKey];
    if (!file) continue;
    const lazy = lazyStateOf(file);
    const hits = new Map();
    files.set(fileKey, hits);
    const look = (path) => {
      let said = null;
      try { said = attributeFound(file, path, sought); } catch (e) { return; }   // (damaged: its group says so)
      if (said === null) return;
      hits.set(path, said);
      found.push([fileKey, path]);
    };
    look('/');
    const stack = [{ node: file, at: '', above: ['/'] }];
    while (stack.length) {
      const { node, at, above } = stack.pop();
      // (of a file read a piece at a time a group's attributes come with it; one that cannot be reached is passed over)
      if (lazy) try { await lazy.ensureGroup(at || '/'); } catch (e) { continue; }
      let keys = [];
      try { keys = FileService.keys(node); } catch (e) { continue; }
      const below = [];
      for (const key of keys) {
        const path = `${at}/${key}`;
        look(path);
        try {
          const child = lazy || isGroupAt(node, path) ? node.get(key) : null;
          const into = child && child.type === 'Group' ? walkInto(child, path, above) : null;
          if (into) below.push({ node: child, at: path, above: into });
        } catch (e) { ignoreFailure('findInAttributes', e); }
        if (performance.now() - since > ATTRIBUTE_TURN) {
          await pause(0);
          since = performance.now();
          if (!wanted()) return null;
        }
      }
      stack.push(...below.reverse());
    }
  }
  if (!wanted()) return null;
  _attributeHits = { term, files };
  return found;
}

/**
 * What the last search of the attributes found of a row in the tree: of its
 * file, or of a row that is several files' the first that has it.
 *
 * @param {string} term - What the tree is filtered by
 * @returns {(function(Element): (string|undefined))|null} Null where the term looks in names, or has not been looked for yet
 */
function attributeHitsFor(term) {
  if (_attributeHits.term !== term) return null;
  const { files } = _attributeHits;
  return (row) => {
    const path = row.getAttribute('data-path');
    const fileKey = row.getAttribute('data-file');
    if (fileKey) return files.get(fileKey)?.get(path);
    for (const [key, hits] of files) if (fileStates[key] && hits.has(path)) return hits.get(path);
    return undefined;
  };
}

/** What was found of a row, beside its name; put away where nothing was. */
function sayAttributeFound(label, said) {
  let place = label.querySelector('.tree-attr-hit');
  if (said === undefined) {
    if (place) place.remove();
    return;
  }
  if (!place) label.appendChild(place = _el('span', 'tree-attr-hit'));
  place.textContent = said;
}
