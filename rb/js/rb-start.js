/* ==========================================================================
   THE START

   What the page shows before anything is looked at. While no file is open it
   has the start screen (#rbStart in rb.html) in place of the tree and the
   panel beside it: the ways in, the files opened before (rb-recent.js), and
   what opens here; or, of a file that is on its way from another page or from
   the address in a link, that it is (expectFile). With files open and nothing
   of them selected, the panel says what can be done, and lists the files with
   what each of them holds (showNothingSelected).
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/** The start screen while no file is open; the tree and its panel once one is (the stylesheet hides the other). */
function showStart() {
  document.documentElement.classList.toggle('rb-has-files', fileOrder.length > 0);
  if (selectionNow().mode === 'none') showNothingSelected();
}

/**
 * A file is on its way that was not asked for here: from another page
 * (rb-handoff.js), or from the address in a link (openFromPageAddress). The
 * page's head puts the class there first, before anything is painted.
 *
 * @param {string} text - What is waited for; '' once it has come, or will not
 */
function expectFile(text) {
  document.documentElement.classList.toggle('rb-expecting', text !== '');
  document.getElementById('rbExpected').textContent = text;
}

/** How many of a file's members are asked for their kind, to count them: more are counted as items. */
const START_COUNTED = 200;

/** What is said of each file at its top, once it has been read (aboutFile). @type {WeakMap<Object, {holds: string, title: string}>} */
const _aboutFiles = new WeakMap();

/**
 * What a file has at its top, in words, and what it says that it is.
 *
 * @param {Object} file
 * @returns {{holds: string, title: string}} '4 groups, 1 dataset', and one line without mark-up; '' for what cannot be told
 */
function aboutFile(file) {
  if (_aboutFiles.has(file)) return _aboutFiles.get(file);
  const about = { holds: '', title: '' };
  try {
    const root = FileService.get(file, '/');
    const keys = FileService.keys(root) || [];
    const kind = (key) => {
      try { return String((root.get(key) || {}).type || ''); } catch (e) { ignoreFailure('aboutFile', e); return ''; }
    };
    if (keys.length > START_COUNTED) about.holds = countedAs(keys.length, 'item', 'items');
    else if (keys.length) about.holds = memberCounts(keys.map(kind)).join(', ');
    else if (!root.unlisted) about.holds = 'empty';
    const attrs = getAllAttrs(root);
    const names = Object.keys(attrs);
    for (const wanted of ['title', 'information', 'description', 'summary']) {
      const name = names.find(n => n.toLowerCase() === wanted);
      const text = name && typeof attrs[name] === 'string' ? kvotSanitizeHtml(attrs[name]).textContent.replace(/\s+/g, ' ').trim() : '';
      if (!text) continue;
      about.title = text.length > 220 ? `${text.slice(0, 219).trimEnd()}…` : text;
      break;
    }
  } catch (e) { ignoreFailure('aboutFile', e); }
  _aboutFiles.set(file, about);
  return about;
}

/** The panel while files are open and nothing in them is selected: what a selection gives, and the files, each a way to its top. */
function nothingSelected() {
  const box = _el('div', 'rb-nothing');
  const files = getEnabledFiles().filter(key => getFileOrNull(key));
  if (!files.length) {
    box.append(_el('h3', '', 'No file is ticked'), _el('p', '', 'Tick one in the bar at the top, and what it holds is in the tree.'));
    return box;
  }
  box.append(_el('h3', '', 'Select something in the tree'));
  const ways = _el('dl', 'rb-nothing-ways');
  for (const [what, gives] of [
    ['A dataset', 'its chart, its values as a table, its statistics and its attributes'],
    ['A group', 'what it holds, and one chart of its series over time where it has some'],
    ['Several', `${MAC_KEYS ? '⌘' : 'Ctrl'}-click one after another, or Shift-click for all in between, to draw them together`],
  ]) {
    const way = _el('div');
    way.append(_el('dt', '', what), _el('dd', '', gives));
    ways.append(way);
  }
  box.append(ways);

  const list = _el('ul', 'rb-nothing-files');
  for (const key of files) {
    const { holds, title } = aboutFile(loadedFiles[key]);
    const { was = null } = sourceOf(key) || {};
    const go = _el('button', 'rb-contents-go', key);
    go.type = 'button';
    go.title = 'The top of the file: its attributes, and what it holds';
    go.addEventListener('click', () => { goToTreeItem('/', key); });
    const row = _el('li');
    row.append(go, _el('span', 'rb-nothing-facts', [was && was.size >= 0 ? kvotFormatBytes(was.size) : '', holds].filter(Boolean).join(' · ')));
    if (title) row.append(_el('span', 'rb-nothing-title', title));
    list.append(row);
  }
  box.append(_el('h4', '', files.length === 1 ? 'The file' : 'The files'), list);
  return box;
}

/** Nothing is selected: the panel says so, with a way on. */
function showNothingSelected() {
  const info = document.getElementById('info');
  if (info) info.replaceChildren(...(fileOrder.length ? [nothingSelected()] : []));
  const heading = document.getElementById('datasetInfoHeading');
  if (heading) heading.style.display = 'none';
}
