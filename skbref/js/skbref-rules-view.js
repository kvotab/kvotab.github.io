/* ==========================================================================
   SKB REFERENCE CHECKER — rules view

   Every rule the page has, by what it is about: what it says, the guide and
   section it is from, how often the open report breaks it, and whether it
   is used. Rules of the visitor's own are written, changed and removed here.

   One of the skbref-*.js classic scripts, which share one global scope
   (README-skbref.md has the load order).
   ========================================================================== */
'use strict';

const rulesView = { topic: 'all', search: '', show: 'all' };

/*
  The words a pattern looks for, as well as a pattern can be read as words:
  \b[Ff]lux(?:es)?\b is flux(es). One that says more than words is shown as
  it is.
*/
function patternWords(pattern) {
  const words = pattern
    .replace(/\(\?<?[!=](?:[^()]|\([^()]*\))*\)/g, '').replace(/\\b/g, '')
    .replace(/\[(\p{L})(\p{L})\]/gu, (all, a, b) => a.toLowerCase() === b.toLowerCase() ? b.toLowerCase() : all)
    .replace(/\(\?:([^()|]*)\)\?/g, '($1)').replace(/(?:\\s|\[\\s\\u00a0\]|\[ \\u00a0\])[+*]?/g, ' ').replace(/\(\?:/g, '(').replace(/\\([.()/\-])/g, '$1').trim();
  return /[\\[\]{}^$*+?]/.test(words) ? pattern : words;
}

function ownPack() { return loadedRulePacks.find(pack => pack.name === OWN_PACK_NAME); }
const isOwnRule = rule => rule.packName === OWN_PACK_NAME;

function rulesLookedAt(without = '') {
  const { topic, search, show } = rulesView, words = search.toLowerCase().split(/\s+/).filter(Boolean), found = foundByRule();
  return [...ruleCatalogue().values()].filter(rule => (without === 'topic' || topic === 'all' || rule.topic === topic)
    && (show === 'all' || (show === 'off' ? !ruleIsOn(rule.rule) : show === 'on' ? ruleIsOn(rule.rule) : found.has(rule.id)))
    && words.every(word => `${rule.name} ${rule.description} ${rule.guide} ${rule.rule.pattern || ''}`.toLowerCase().includes(word)));
}

/* How many places in the open report break each rule. */
function foundByRule() {
  const found = new Map();
  for (const finding of analysis?.findings || []) found.set(finding.ruleId, (found.get(finding.ruleId) || 0) + findingPlaces(finding));
  return found;
}

function ruleRow(rule, count) {
  const { id, topic, level, guide, family, rule: own } = rule, says = rule.description === '?' ? 'To be looked at.' : rule.description || rule.name;
  const words = family === 'review' ? own.text || patternWords(own.pattern) : '';
  const language = { en: 'in English text', sv: 'in Swedish text' }[own.language];
  return `<li class="sr-rule${ruleIsOn(own) ? '' : ' off'}" data-rule="${escHtml(id)}">
      <label class="sr-check"><input type="checkbox" data-switch${ruleIsOn(own) ? ' checked' : ''}> <span>${words ? `<code>${escHtml(truncate(words, 90))}</code> ` : ''}${escHtml(says)}</span></label>
      <div class="sr-rule-about">${LEVELS[level].label} · ${escHtml(guide)}${language ? ` · ${language}` : ''}
        ${count ? `<button type="button" class="sr-link" data-found>${plural(count, 'place')} in this report</button>` : ''}
        ${isOwnRule(own) ? '<button type="button" class="sr-link" data-edit>Change…</button><button type="button" class="sr-link" data-remove>Remove</button>' : ''}</div>
    </li>`;
}

function buildRulesPane() {
  const pane = $('pane-rules');
  pane.innerHTML = `<div class="sr-toolbar">
      <div class="sr-filters">
        <input type="search" id="rules-search" placeholder="Search the rules" aria-label="Search the rules" autocomplete="off" spellcheck="false">
        <select id="rules-show" aria-label="Which rules"><option value="all">Every rule</option><option value="on">Rules in use</option><option value="off">Switched off</option><option value="found">Broken by this report</option></select>
        <button type="button" class="sr-btn small secondary" id="rules-as-they-come">All as they come</button>
        <button type="button" class="sr-btn small secondary" id="rules-new">New rule…</button>
      </div>
      <span class="kvot-info-slot" data-info-key="tab:rules"></span>
    </div>
    <div class="sr-chips" id="rules-topics" role="group" aria-label="What the rules are about"></div>
    <div class="sr-scroll" id="rules-list"></div>`;
  KvotInfo.mount(pane);
  let waiting = 0;
  $('rules-search').addEventListener('input', event => { clearTimeout(waiting); waiting = setTimeout(() => { rulesView.search = event.target.value.trim(); drawRules(); }, 160); });
  $('rules-show').addEventListener('change', event => { rulesView.show = event.target.value; drawRules(); });
  $('rules-topics').addEventListener('click', event => { const chip = event.target.closest('[data-topic]'); if (chip) { rulesView.topic = chip.dataset.topic; drawRules(); } });
  $('rules-new').addEventListener('click', () => editOwnRule());
  $('rules-as-they-come').addEventListener('click', async () => {
    ruleSwitches.clear();
    keepWrite('rules', {});
    drawRules();
    await checkCurrentDocument();
  });
  $('rules-list').addEventListener('change', async event => {
    const topic = event.target.dataset.switchTopic;
    if (topic) for (const rule of rulesLookedAt().filter(item => item.topic === topic)) switchRule(rule.rule, event.target.checked);
    else if ('switch' in event.target.dataset) switchRule(ruleCatalogue().get(event.target.closest('[data-rule]').dataset.rule).rule, event.target.checked);
    else return;
    /* The rows stay as they are under the pointer; the numbers follow. */
    drawRules();
    await checkCurrentDocument();
  });
  $('rules-list').addEventListener('click', async event => {
    const rule = ruleCatalogue().get(event.target.closest('[data-rule]')?.dataset.rule);
    if (!rule) return;
    if (event.target.closest('[data-found]')) showRule(rule);
    if (event.target.closest('[data-edit]')) editOwnRule(rule.rule);
    if (event.target.closest('[data-remove]')) await removeOwnRule(rule.rule);
  });
}

/* How many rules were switched off by hand, said in the settings column. */
function countRulesOff() {
  const off = [...ruleSwitches].filter(([id, on]) => !on && ruleCatalogue().has(id)).length;
  $('rules-off').textContent = off ? `, ${off.toLocaleString('en')} switched off` : '';
}

/* A rule's places in the report, under Findings. */
function showRule(rule) {
  const finding = analysis.findings.find(item => item.ruleId === rule.id && !findingIsDone(item)) || analysis.findings.find(item => item.ruleId === rule.id);
  findingsView.by = 'rule';
  showFindings({}, finding);
}

function drawRules() {
  if (!$('rules-list')) buildRulesPane();
  const list = rulesLookedAt(), among = groupBy(rulesLookedAt('topic'), rule => rule.topic), found = foundByRule();
  const chip = (topic, label, count) => `<button type="button" class="sr-chip" data-topic="${topic}" aria-pressed="${topic === rulesView.topic}">${escHtml(label)}<span class="sr-count">${count.toLocaleString('en')}</span></button>`;
  $('rules-topics').innerHTML = chip('all', 'Every rule', [...among.values()].reduce((sum, rules) => sum + rules.length, 0)) + Object.entries(RULE_TOPICS).map(([topic, label]) => chip(topic, label, among.get(topic)?.length || 0)).join('');
  $('rules-show').value = rulesView.show;
  $('rules-show').querySelector('[value="found"]').disabled = !analysis;
  $('rules-as-they-come').disabled = !ruleSwitches.size;
  countRulesOff();
  const topics = groupBy(list, rule => rule.topic);
  $('rules-list').innerHTML = Object.entries(RULE_TOPICS).filter(([topic]) => topics.has(topic)).map(([topic, label]) => {
    const rules = topics.get(topic), on = rules.filter(rule => ruleIsOn(rule.rule)).length;
    return `<section class="sr-rule-topic"><h3>${escHtml(label)} <label class="sr-check"><input type="checkbox" data-switch-topic="${topic}"${on === rules.length ? ' checked' : ''}${on && on < rules.length ? ' data-some' : ''}> <span>${on === rules.length ? 'all in use' : `${on} of ${rules.length} in use`}</span></label></h3><ul>${rules.map(rule => ruleRow(rule, found.get(rule.id) || 0)).join('')}</ul></section>`;
  }).join('') || (rulesView.topic === 'own' && !rulesView.search && rulesView.show === 'all'
    ? '<p class="sr-empty">A rule of your own looks for a word or an expression and says what you want said about it. It is kept in this browser, and can be sent to a colleague as a rule pack. <button type="button" class="sr-link" data-new>Write one</button></p>'
    : '<p class="sr-empty">No rule passes this filter and search.</p>');
  for (const box of $('rules-list').querySelectorAll('[data-some]')) box.indeterminate = true;
  $('rules-list').querySelector('[data-new]')?.addEventListener('click', () => editOwnRule());
}

/* ── Rules of one's own ───────────────────────────────────────────────────── */

/* What a rule written in the form looks for, as a pattern and its flags. */
function ownRulePattern({ text, whole, capitals, expression }) {
  const words = expression ? text : escapeRegExp(text.trim()).replace(/\s+/g, '[\\s\\u00a0]+');
  return { pattern: whole && !expression ? `(?<![\\p{L}\\d])${words}(?![\\p{L}\\d])` : words, flags: capitals ? 'gu' : 'giu' };
}

/* Where the open report has what a rule being written looks for. */
function tryOwnRule(fields) {
  const { pattern, flags } = ownRulePattern(fields), expression = ruleExpression(pattern, flags), found = [];
  let count = 0;
  for (const paragraph of analysis?.all || []) {
    if (paragraph.isReferenceList || !paragraph.text) continue;
    for (const match of ruleMatches(expression, paragraph.text)) {
      if (!match[0]) continue;
      count++;
      if (found.length < 3) found.push(markedText(paragraph.text, match.index, match.index + match[0].length, 60));
    }
  }
  return { count, found };
}

/* The form for a new rule, or for one there is. */
async function editOwnRule(rule = null) {
  const now = rule || { text: '', whole: true, capitals: false, expression: false, description: '', severity: 'review', language: '' };
  const option = (value, label, chosen) => `<option value="${value}"${value === chosen ? ' selected' : ''}>${label}</option>`;
  const read = form => ({ text: form.elements.text.value, whole: form.elements.whole.checked, capitals: form.elements.capitals.checked, expression: form.elements.expression.checked });
  const answer = await askDialog({
    title: rule ? 'Change the rule' : 'A rule of your own',
    body: `<div class="sr-row"><label for="own-text">Look for</label><input id="own-text" name="text" required value="${escHtml(now.text || now.pattern || '')}" autocomplete="off" spellcheck="false"></div>
      <div class="sr-checks"><label class="sr-check"><input type="checkbox" name="whole"${now.whole ? ' checked' : ''}> <span>Whole words</span></label>
      <label class="sr-check"><input type="checkbox" name="capitals"${now.capitals ? ' checked' : ''}> <span>Capitals as written</span></label>
      <label class="sr-check"><input type="checkbox" name="expression"${now.expression || rule && !now.text ? ' checked' : ''}> <span>A regular expression</span></label></div>
      <div class="sr-row"><label for="own-says">Say about it</label><input id="own-says" name="says" required value="${escHtml(now.description === '?' ? '' : now.description)}" placeholder="Write “release rate”" autocomplete="off"></div>
      <div class="sr-two"><div class="sr-row"><label for="own-weight">It is something</label><select id="own-weight" name="severity">${option('review', 'to judge', now.severity)}${option('warning', 'to correct', now.severity)}${option('info', 'minor', now.severity)}</select></div>
      <div class="sr-row"><label for="own-language">In text that is</label><select id="own-language" name="language">${option('', 'in any language', now.language || '')}${option('en', 'in English', now.language)}${option('sv', 'in Swedish', now.language)}</select></div></div>
      <div class="sr-own-tried" id="own-tried" role="status"></div>`,
    buttons: [['cancel', 'Cancel'], ['save', rule ? 'Save the change' : 'Add the rule', true]],
    ready: dialog => {
      const form = dialog.querySelector('form'), tried = dialog.querySelector('#own-tried'), text = form.elements.text;
      const show = () => {
        const fields = read(form), report = analysis && escHtml(analysis.document.filename);
        text.setCustomValidity('');
        tried.innerHTML = `<p>${report ? `The places in ${report}` : 'With a report open, the places in it'} are shown here as you write.</p>`;
        if (!fields.text.trim()) return;
        try {
          const { count, found } = tryOwnRule(fields);
          if (report) tried.innerHTML = `<p>${count ? `${plural(count, 'place')} in ${report}${count > found.length ? ', the first of them' : ''}:` : `Nowhere in ${report}.`}</p>${found.map(place => `<p class="sr-finding-text">${place}</p>`).join('')}`;
        } catch (error) {
          text.setCustomValidity('This is not a regular expression.');
          tried.innerHTML = `<p class="error">This is not a regular expression: ${escHtml(error.message.replace(/^Invalid regular expression: /, ''))}</p>`;
        }
      };
      form.addEventListener('input', show);
      show();
      text.focus();
    }
  });
  if (!answer) return;
  const fields = read(answer.form), written = {
    ...ownRulePattern(fields), ...fields, description: answer.form.elements.says.value.trim(),
    severity: answer.form.elements.severity.value, language: answer.form.elements.language.value, enabled: true
  };
  if (!written.language) delete written.language;
  const rules = (ownPack()?.rules || []).filter(item => item.id !== rule?.id).map(({ id, label, legacyIds, ...item }) => item);
  await keepOwnRules([...rules, written]);
  rulesView.topic = 'own';
  drawRules();
}

/* The own rules are a pack like any other, made anew when one changes. */
async function keepOwnRules(rules) {
  const at = loadedRulePacks.findIndex(pack => pack.name === OWN_PACK_NAME);
  if (!rules.length) { if (at >= 0) loadedRulePacks.splice(at, 1); } else {
    const pack = normaliseRulePack({ name: OWN_PACK_NAME, enabled: true, rules }, OWN_PACK_NAME);
    if (at >= 0) loadedRulePacks[at] = pack; else loadedRulePacks.push(pack);
  }
  await rulePacksChanged();
}

async function removeOwnRule(rule) {
  const answer = await askDialog({ title: 'Remove this rule?', body: `<p>“${escHtml(rule.text || rule.pattern)}”: ${escHtml(rule.description)}</p>`, buttons: [['cancel', 'Keep it'], ['remove', 'Remove', true]] });
  if (answer) await keepOwnRules(ownPack().rules.filter(item => item.id !== rule.id).map(({ id, label, legacyIds, ...item }) => item));
}

VIEWS.rules = drawRules;
