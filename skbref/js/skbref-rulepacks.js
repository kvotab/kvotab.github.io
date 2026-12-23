/* ==========================================================================
   SKB REFERENCE CHECKER — rulepacks

   Loading, storing and exporting the project terminology rule packs, and
   the panel they are managed in.

   The three official SKB guides are built in and always apply. Everything
   beyond them is project-specific: extra terminology and house preferences
   that differ between, say, a PSAR and an FSAR. Those live in rule packs,
   which are plain JSON files that can be kept in version control, reviewed
   and swapped per project without touching this page.

   A pack is either a bare array of rules or an object:
     { "name": "PSAR PSU 2026", "description": "...", "rules": [ ... ] }
   and each rule is
     { "pattern": "\\bflux\\b", "description": "Use release",
       "enabled": true, "flags": "gu", "language": "en", "severity": "review" }
   A pack the page exported also has "switches", the rules of the page that
   were switched on or off by hand, by their ids.

   The rules written on the page (skbref-rules-view.js) are a pack too, by
   the name in OWN_PACK_NAME.

   One of the skbref-*.js classic scripts, which share one global scope; the
   four-space indent is deliberate (README-skbref.md says why).
   ========================================================================== */
'use strict';

    const RULE_PACK_STORAGE_KEY = 'skbref-rule-packs';
    const BUILT_IN_PACK_NAME = 'Project terminology (built in)';
    const OWN_PACK_NAME = 'Rules of your own';

    let loadedRulePacks = [];

    function readStoredRulePacks() {
      try {
        const raw = localStorage.getItem(RULE_PACK_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
      } catch (error) {
        console.warn('Could not read stored rule packs:', error);
        return [];
      }
    }

    function storeRulePacks() {
      try {
        localStorage.setItem(RULE_PACK_STORAGE_KEY, JSON.stringify(loadedRulePacks.map(pack => ({
          name: pack.name, description: pack.description, enabled: pack.enabled, rules: pack.rules
        }))));
      } catch (error) {
        console.warn('Could not store rule packs:', error);
      }
    }

    function normaliseRulePack(raw, fallbackName) {
      const body = Array.isArray(raw) ? { rules: raw } : (raw && typeof raw === 'object' ? raw : null);
      if (!body || !Array.isArray(body.rules)) {
        throw new Error('It is not a rule pack: that is a list of rules, or an object with a "rules" list.');
      }
      const rules = body.rules
        .filter(rule => rule && typeof rule.pattern === 'string' && rule.pattern.trim())
        .map(rule => ({ enabled: rule.enabled !== false, ...rule }));
      if (!rules.length) throw new Error('It has no rules in it.');
      for (const rule of rules) {
        try {
          ruleExpression(rule.pattern, rule.flags || 'gu');
        } catch (error) {
          throw new Error(`Its rule “${rule.pattern}” is not a regular expression: ${error.message}`);
        }
      }
      const name = String(body.name || fallbackName || 'Rule pack').trim();
      const pack = { name, description: String(body.description || ''), enabled: body.enabled !== false, rules };
      ensureRuleMetadata(pack.rules, 'review', { category: 'terminology', severity: 'review', flags: 'gu' });
      for (const rule of pack.rules) rule.packName = name;
      const switches = body.switches && typeof body.switches === 'object' ? Object.entries(body.switches).filter(([, on]) => typeof on === 'boolean') : [];
      return Object.assign(pack, switches.length ? { switches } : {});
    }

    /* Built-in rules first, then every enabled pack in load order. */
    function activeReviewRules() {
      const rules = settings.terminology ? FORBIDDEN_WORD_RULES.map(rule => ({ ...rule, packName: rule.packName || BUILT_IN_PACK_NAME })) : [];
      for (const pack of loadedRulePacks) {
        if (pack.enabled === false) continue;
        rules.push(...pack.rules);
      }
      return rules;
    }

    function activeRulePackNames() {
      return [...(settings.terminology ? [BUILT_IN_PACK_NAME] : []), ...loadedRulePacks.filter(pack => pack.enabled !== false).map(pack => pack.name)];
    }

    function renderRulePackList() {
      const list = $('rule-pack-list');
      const row = (input, name, rules, more = '') => `<li class="rule-pack-row"><label class="sr-check"><input type="checkbox" ${input}> <span>${escHtml(name)}</span></label><span class="rule-pack-count">${plural(rules.filter(rule => rule.enabled !== false).length, 'rule')}</span>${more}</li>`;
      list.innerHTML = row(`data-pack="built-in"${settings.terminology ? ' checked' : ''}`, BUILT_IN_PACK_NAME, FORBIDDEN_WORD_RULES)
        + loadedRulePacks.map((pack, index) => row(`data-pack="${index}"${pack.enabled === false ? '' : ' checked'}`, pack.name, pack.rules,
          `<button type="button" class="sr-link rule-pack-remove" data-remove-pack="${index}" aria-label="Remove ${escHtml(pack.name)}">Remove</button>${pack.description ? `<p class="rule-pack-note">${escHtml(pack.description)}</p>` : ''}`)).join('');
      const active = activeRulePackNames().length;
      $('rule-pack-summary').textContent = `Rule packs, ${active || 'none'} in use`;
    }

    /* What the panel says of the last pack opened. */
    function sayRulePacks(message, error = false) {
      const status = $('rule-pack-status');
      status.textContent = message;
      status.classList.toggle('error', error);
    }

    async function addRulePackFiles(files) {
      if (!files.length) return;
      const added = [], failed = [];
      for (const file of files) {
        try {
          const { switches = [], ...pack } = normaliseRulePack(JSON.parse(await file.text()), file.name.replace(/\.json$/i, ''));
          const existing = loadedRulePacks.findIndex(item => item.name === pack.name);
          if (existing >= 0) loadedRulePacks[existing] = pack; else loadedRulePacks.push(pack);
          for (const [id, on] of switches) ruleSwitches.set(id, on);
          if (switches.length) keepWrite('rules', Object.fromEntries(ruleSwitches));
          added.push(`${pack.name}, ${plural(pack.rules.length, 'rule')}${switches.length ? `, with ${plural(switches.length, 'rule')} switched on or off` : ''}`);
        } catch (error) {
          failed.push(`${file.name}: ${error instanceof SyntaxError ? 'it is not a JSON file' : error.message}.`.replace(/\.\.$/, '.'));
        }
      }
      sayRulePacks([added.length ? `Opened: ${added.join('; ')}.` : '', failed.join(' ')].filter(Boolean).join(' '), failed.length > 0);
      if (added.length) await rulePacksChanged();
    }

    /* A rule pack added, switched, changed or removed: it is kept, and the
       open document is checked again. */
    async function rulePacksChanged() {
      storeRulePacks();
      rulesChanged();
      renderRulePackList();
      viewsChanged('rules');
      await checkCurrentDocument();
    }

    function initialiseRulePackControls() {
      loadedRulePacks = readStoredRulePacks()
        .map(pack => { try { return normaliseRulePack(pack, pack.name); } catch (error) { return null; } })
        .filter(Boolean);
      rulesChanged();
      renderRulePackList();

      const input = $('rule-pack-input');
      $('rule-pack-load').addEventListener('click', () => input.click());
      input.addEventListener('change', async () => {
        const files = [...input.files];
        input.value = '';
        await addRulePackFiles(files);
      });
      $('rule-pack-export').addEventListener('click', exportRulePacks);
      $('rule-pack-list').addEventListener('change', async event => {
        const pack = event.target.dataset.pack;
        if (pack === undefined) return;
        if (pack === 'built-in') changeSetting('terminology', event.target.checked);
        else loadedRulePacks[Number(pack)].enabled = event.target.checked;
        await rulePacksChanged();
      });
      $('rule-pack-list').addEventListener('click', async event => {
        const button = event.target.closest('[data-remove-pack]');
        if (!button) return;
        const pack = loadedRulePacks[Number(button.dataset.removePack)];
        const answer = await askDialog({
          title: `Remove ${pack.name}?`, body: `<p>${plural(pack.rules.length, 'rule')} ${pack.rules.length === 1 ? 'goes' : 'go'} from this browser. ${pack.name === OWN_PACK_NAME ? 'Export the rules in use first if you may want them again.' : 'The file the pack came from is not touched.'}</p>`,
          buttons: [['cancel', 'Keep it'], ['remove', 'Remove', true]]
        });
        if (!answer) return;
        loadedRulePacks.splice(loadedRulePacks.indexOf(pack), 1);
        sayRulePacks('');
        await rulePacksChanged();
      });
    }

    function exportRulePacks() {
      const payload = {
        name: 'skbref active rules',
        description: 'The review rules in use, exported from the SKB Reference Checker.',
        exported: new Date().toISOString().slice(0, 10),
        rules: activeReviewRules().map(rule => ({
          pattern: rule.pattern,
          description: rule.description || '',
          enabled: ruleIsOn(rule),
          ...(rule.flags && rule.flags !== 'gu' ? { flags: rule.flags } : {}),
          ...(rule.language ? { language: rule.language } : {}),
          ...(rule.severity && rule.severity !== 'review' ? { severity: rule.severity } : {}),
          ...(rule.custom ? { custom: rule.custom } : {}),
          ...(rule.packName ? { pack: rule.packName } : {})
        })),
        ...(ruleSwitches.size ? { switches: Object.fromEntries(ruleSwitches) } : {})
      };
      downloadFile(JSON.stringify(payload, null, 2), 'application/json', 'skbref-rules.json');
    }
