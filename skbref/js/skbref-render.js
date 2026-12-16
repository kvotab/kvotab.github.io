/* ==========================================================================
   SKB REFERENCE CHECKER — render

   Turning a finished analysis into the page: the summary cards, the rule
   findings and every result section.

   One of the skbref-*.js classic scripts, which share one global scope; the
   four-space indent is deliberate (README-skbref.md says why).
   ========================================================================== */
'use strict';

    /* ── Where a finding is ─────────────────────────────────────────────────── */

    /*
      A finding's text with the match in bold. The offsets are into the whole
      paragraph, so they are used only where the finding carries it; in a
      shorter context the match is looked for by its text.
    */
    function renderRuleContext(item) {
      const text = String(item?.fullContext || item?.context || item?.match || '');
      if (!text) return '';
      let start = Number.isFinite(item?.matchStart) ? item.matchStart : -1;
      let end = Number.isFinite(item?.matchEnd) ? item.matchEnd : -1;
      if (!item?.fullContext || start < 0 || end <= start || end > text.length) {
        const literal = String(item?.match || '');
        start = literal ? text.indexOf(literal) : -1;
        end = start >= 0 ? start + literal.length : -1;
      }
      if (start < 0 || end <= start || end > text.length) return escHtml(text);
      return `${escHtml(text.slice(0, start))}<strong class="rule-context-match">${escHtml(text.slice(start, end))}</strong>${escHtml(text.slice(end))}`;
    }

    function findingAnchorId(item, family = 'rule') {
      const part = stableRuleHash(item.sourcePart || item.sourceLabel || 'main');
      const paragraph = item.localIndex ?? item.paragraphIndex ?? item.paraIndex ?? 0;
      const start = Number.isFinite(item.matchStart) ? item.matchStart : 0;
      return `finding-${family}-${part}-${paragraph}-${start}-${stableRuleHash(item.ruleId || item.description || item.match || '')}`;
    }

    /* The part of the document a finding is in: "Main document", "Footnotes",
       "Header 2", "Page 4". */
    function findingPartLabel(item) {
      return item.sourceLabel || (item.sourcePart && item.sourcePart !== 'word/document.xml' ? item.sourcePart : 'Main document');
    }

    /* Where a finding or a citation is, as a reader of the document finds it:
       "Main document, paragraph 12", "Page 4, paragraph 2". The CSV says the
       same. */
    function findingPlaceText(item) {
      return `${findingPartLabel(item)}, paragraph ${(item.localIndex ?? item.paragraphIndex ?? item.paraIndex ?? 0) + 1}`;
    }

    function findingLocationLabel(item) {
      return `${findingPlaceText(item)}${item.section && item.section !== findingPartLabel(item) ? ` · ${item.section}` : ''}`;
    }

    function findingLocationLink(item, family) {
      const id = findingAnchorId(item, family);
      return `<a class="rule-location-link" href="#${escHtml(id)}" title="Jump to this finding in the results">${escHtml(findingLocationLabel(item))}</a>`;
    }

    function handleRuleLocationClick(event) {
      const link = event.target.closest('.rule-location-link');
      if (!link) return;
      const id = decodeURIComponent(link.getAttribute('href') || '').replace(/^#/, '');
      const target = id ? document.getElementById(id) : null;
      if (!target) return;
      event.preventDefault();
      let details = target.closest('details');
      while (details) {
        details.open = true;
        details = details.parentElement?.closest('details');
      }
      history.replaceState(null, '', `#${id}`);
      requestAnimationFrame(() => target.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    }

    function handleRuleSummaryFilter(event) {
      const summarySelect = event.target.closest('[data-rule-summary-filter]');
      if (summarySelect) {
        const container = summarySelect.closest('.rule-summary-container');
        if (!container) return;
        const family = container.querySelector('[data-rule-summary-filter="family"]')?.value || 'all';
        const severity = container.querySelector('[data-rule-summary-filter="severity"]')?.value || 'all';
        let shown = 0;
        container.querySelectorAll('.rule-summary-row').forEach(row => {
          row.hidden = !((family === 'all' || row.dataset.family === family) && (severity === 'all' || row.dataset.severity === severity));
          if (!row.hidden) shown++;
        });
        const count = container.querySelector('.rule-filter-count');
        if (count) count.textContent = `${shown} rule(s) shown`;
        return;
      }

      const detailSelect = event.target.closest('[data-rule-detail-filter]');
      if (!detailSelect) return;
      const container = detailSelect.closest('.rule-detail-container');
      if (!container) return;
      const severity = container.querySelector('[data-rule-detail-filter="severity"]')?.value || 'all';
      const ruleId = container.querySelector('[data-rule-detail-filter="rule"]')?.value || 'all';
      const part = container.querySelector('[data-rule-detail-filter="part"]')?.value || 'all';
      let shown = 0;
      container.querySelectorAll('.rule-detail-item').forEach(item => {
        item.hidden = !((severity === 'all' || item.dataset.severity === severity) &&
          (ruleId === 'all' || item.dataset.ruleId === ruleId) &&
          (part === 'all' || item.dataset.part === part));
        if (!item.hidden) shown++;
      });
      container.querySelectorAll('.rule-document-group').forEach(group => {
        const visible = [...group.querySelectorAll('.rule-detail-item')].some(item => !item.hidden);
        group.hidden = !visible;
        if (visible) group.open = true;
      });
      const count = container.querySelector('.rule-detail-filter-count');
      if (count) count.textContent = `${shown} finding(s) shown`;
    }

    function ruleDocumentPartKey(item) {
      return item.sourcePart || item.sourceLabel || 'word/document.xml';
    }

    /* Parts in the order of their names, numbers by value: Page 2 before Page 10. */
    function comparePartLabels(first, second) {
      return first.localeCompare(second, undefined, { numeric: true });
    }

    /* ── The rule findings ──────────────────────────────────────────────────── */

    const RULE_FAMILIES = Object.freeze([['official', 'Official SKB rule'], ['citation', 'Citation rule'], ['review', 'Review rule']]);

    /*
      How a finding of each family is shown: the class of its matched text,
      the severity it has when its rule gives none, whether it shows the
      language of the match, the guide it comes from, and the rule's pattern.
    */
    const FINDING_FAMILIES = Object.freeze({
      official: { matchClass: 'official-rule-match', severity: 'warning', language: true, source: true, pattern: false },
      citation: { matchClass: 'invalid-citation-match', severity: 'warning', language: false, source: false, pattern: true },
      review: { matchClass: 'forbidden-match', severity: 'review', language: true, source: false, pattern: true }
    });

    /* A rule's name, its id, and the ids it had before. */
    function ruleIdentityHtml(name, id, legacyIds = []) {
      return `<span class="rule-name">${escHtml(name)}</span><span class="rule-id">${escHtml(id)}</span>${legacyIds.length?`<span class="rule-legacy-id">Legacy: ${escHtml(legacyIds.join(', '))}</span>`:''}`;
    }

    /* One tag per severity with its count, in alphabetical order. */
    function severityTagsHtml(counts) {
      return [...counts].sort((a,b)=>a[0].localeCompare(b[0])).map(([severity,count]) => `<span class="tag">${escHtml(severity)}: <strong>${count}</strong></span>`).join('');
    }

    function findingArticle(item, family) {
      const shown = FINDING_FAMILIES[family];
      const severity = item.severity || shown.severity;
      return `
        <article id="${findingAnchorId(item, family)}" class="rule-detail-item rule-finding-row" data-part="${escHtml(ruleDocumentPartKey(item))}" data-severity="${escHtml(severity)}" data-rule-id="${escHtml(item.ruleId || 'unidentified-rule')}">
          <div class="rule-detail-head"><span class="${shown.matchClass}">${escHtml(item.match)}</span><span>${ruleIdentityHtml(item.ruleName||item.description, item.ruleId||'', item.legacyRuleIds||[])}</span><span class="tag">${escHtml(severity)}</span>${shown.language ? languageBadge(item.language, item.languageConfidence) : ''}</div>
          <div class="rule-detail-guidance">${escHtml(item.description)}${shown.source ? `<div class="official-rule-source">Source: ${escHtml(item.source)}</div>` : ''}</div>
          <div>${findingLocationLink(item, family)}</div>
          <div class="rule-full-context">${renderRuleContext(item)}</div>${languageIntervalsDetails(item)}${shown.pattern ? `
          <div class="forbidden-rule">${escHtml(item.pattern)}</div>` : ''}
        </article>`;
    }

    function buildRuleDetailFilters(items) {
      const severities = [...new Set(items.map(item => item.severity || 'review'))].sort();
      const rules = [...new Set(items.map(item => item.ruleId || 'unidentified-rule'))].sort();
      const parts = [...new Map(items.map(item => [ruleDocumentPartKey(item), findingPartLabel(item)])).entries()]
        .sort((a,b) => comparePartLabels(a[1], b[1]));
      return `<div class="rule-summary-filters">
        <label>Document part<select data-rule-detail-filter="part"><option value="all">All document parts</option>${parts.map(([value,label]) => `<option value="${escHtml(value)}">${escHtml(label)}</option>`).join('')}</select></label>
        <label>Severity<select data-rule-detail-filter="severity"><option value="all">All severities</option>${severities.map(value => `<option value="${escHtml(value)}">${escHtml(value)}</option>`).join('')}</select></label>
        <label>Rule ID<select data-rule-detail-filter="rule"><option value="all">All rule IDs</option>${rules.map(value => `<option value="${escHtml(value)}">${escHtml(value)}</option>`).join('')}</select></label>
        <span class="rule-detail-filter-count">${items.length} finding(s) shown</span>
      </div>`;
    }

    /* A family's findings, one group per part of the document. */
    function buildGroupedRuleDetails(items, family) {
      const groups = new Map();
      for (const item of items) {
        const key = ruleDocumentPartKey(item);
        if (!groups.has(key)) groups.set(key, { key, label: findingPartLabel(item), items: [] });
        groups.get(key).items.push(item);
      }
      return [...groups.values()].sort((a,b) => comparePartLabels(a.label, b.label)).map(group => `
        <details class="rule-document-group" data-part="${escHtml(group.key)}" open>
          <summary>${escHtml(group.label)} · ${group.items.length} finding(s)</summary>
          <div class="rule-document-group-body">${group.items.map(item => findingArticle(item, family)).join('')}</div>
        </details>`).join('');
    }

    function buildRuleFindingSummary(findings) {
      const all = RULE_FAMILIES.flatMap(([familyKey, family]) => findings[familyKey].map(item => ({ ...item, family, familyKey })));
      if (!all.length) return section('Rule findings summary', 0, '<p class="empty-notice">No rule findings were detected.</p>');
      const byRule = new Map(), bySeverity = new Map();
      for (const item of all) {
        const id = item.ruleId || 'unidentified-rule';
        const key = `${item.familyKey}\u0000${id}\u0000${item.severity || 'review'}`;
        if (!byRule.has(key)) byRule.set(key, { id, name:item.ruleName||item.description||item.issue||id, legacyIds:item.legacyRuleIds||[], severity: item.severity || 'review', family: item.family, familyKey: item.familyKey, description: item.description || item.issue || '', count: 0, examples: [] });
        const ruleGroup = byRule.get(key); ruleGroup.count++;
        if (ruleGroup.examples.length < 3) ruleGroup.examples.push(item);
        const severity = item.severity || 'review';
        bySeverity.set(severity, (bySeverity.get(severity) || 0) + 1);
      }
      const familyOptions = [['all','All families'], ...RULE_FAMILIES];
      const severities = [...new Set([...byRule.values()].map(item => item.severity))].sort();
      const filters = `<div class="rule-summary-filters">
        <label>Rule family<select data-rule-summary-filter="family">${familyOptions.map(([value,label]) => `<option value="${value}">${label}</option>`).join('')}</select></label>
        <label>Severity<select data-rule-summary-filter="severity"><option value="all">All severities</option>${severities.map(value => `<option value="${escHtml(value)}">${escHtml(value)}</option>`).join('')}</select></label>
        <span class="rule-filter-count">${byRule.size} rule(s) shown</span>
      </div>`;
      const rows = [...byRule.values()].sort((a,b)=>b.count-a.count || a.id.localeCompare(b.id)).map(item => `<tr class="rule-summary-row" data-family="${escHtml(item.familyKey)}" data-severity="${escHtml(item.severity)}"><td>${ruleIdentityHtml(item.name, item.id, item.legacyIds)}</td><td>${escHtml(item.family)}</td><td>${escHtml(item.severity)}</td><td class="cite-count">${item.count}</td><td>${escHtml(item.description)}</td><td>${item.examples.map(example => `<div class="rule-full-context">${renderRuleContext(example)}</div><div>${findingLocationLink(example, example.familyKey)}</div>`).join('')}</td></tr>`).join('');
      return section('Rule findings summary', byRule.size, `<div class="rule-summary-container">${filters}<div class="tag-list" style="margin-bottom:12px">${severityTagsHtml(bySeverity)}</div><table class="ref-table"><thead><tr><th>Rule name / ID</th><th>Family</th><th>Severity</th><th>Occurrences</th><th>Guidance</th><th>Examples and locations</th></tr></thead><tbody>${rows}</tbody></table></div>`, false);
    }

    /*
      Hard spaces and similar typography produce one finding per occurrence and
      can easily outnumber every other finding in a report. They are collected
      into a single collapsed block so that the substantive issues stay
      readable, while the counts and the full list remain available.
    */
    const SPACING_RULE_PATTERN = /non-breaking space|hard space|quotation mark/i;

    function isSpacingFinding(issue) {
      return SPACING_RULE_PATTERN.test(issue.description || '');
    }

    function buildSpacingSummary(issues) {
      if (!issues.length) return '';
      const byRule = new Map();
      for (const issue of issues) {
        const key = issue.ruleId || issue.description;
        if (!byRule.has(key)) byRule.set(key, { name: issue.ruleName || issue.description, id: issue.ruleId || '', items: [] });
        byRule.get(key).items.push(issue);
      }
      const rows = [...byRule.values()]
        .sort((first, second) => second.items.length - first.items.length)
        .map(group => `<div class="spacing-group-row">
            <span class="spacing-group-count">${group.items.length}</span>
            <span class="rule-name">${escHtml(group.name)}</span>
            <span class="rule-id">${escHtml(group.id)}</span>
            <details><summary>Show all ${group.items.length}</summary>${group.items.map(issue => `
              <div id="${findingAnchorId(issue, 'official')}" class="rule-detail-item">
                <div class="rule-full-context">${renderRuleContext(issue)}</div>
                <div>${findingLocationLink(issue, 'official')}</div>
              </div>`).join('')}</details>
          </div>`).join('');
      return `<details class="spacing-group">
          <summary>Typography, hard spaces and quotation marks — ${issues.length} finding(s) across ${byRule.size} rule(s)</summary>
          ${rows}
        </details>`;
    }

    function buildOfficialSkbWritingSection(allIssues) {
      if (!allIssues.length) return section('Official SKB writing-rule issues', 0,
        '<p class="empty-notice">No automatically checkable violations of the three official SKB guides were detected.</p>');
      const spacingIssues = allIssues.filter(isSpacingFinding);
      const issues = allIssues.filter(issue => !isSpacingFinding(issue));
      if (!issues.length) return section('Official SKB writing-rule issues', allIssues.length,
        buildSpacingSummary(spacingIssues), false);
      return section('Official SKB writing-rule issues', allIssues.length,
        `<div class="rule-detail-container">${buildRuleDetailFilters(issues)}${buildGroupedRuleDetails(issues, 'official')}</div>${buildSpacingSummary(spacingIssues)}`, false);
    }

    function buildPotentialInvalidCitationsSection(matches) {
      if (!matches.length) return '';
      return section('Potential invalid in-text citations', matches.length,
        `<div class="rule-detail-container">${buildRuleDetailFilters(matches)}${buildGroupedRuleDetails(matches, 'citation')}</div>`, false);
    }

    function buildForbiddenWordsSection(matches) {
      if (!matches.length) return section('Words and expressions to review', 0,
        '<p class="empty-notice">No enabled review patterns matched the document text.</p>');
      const grouped = new Map(), severityCounts = new Map();
      for (const item of matches) {
        severityCounts.set(item.severity || 'review', (severityCounts.get(item.severity || 'review') || 0) + 1);
        const key = item.ruleId || `${item.pattern}\u0000${item.description}`;
        if (!grouped.has(key)) grouped.set(key, []);
        grouped.get(key).push(item);
      }
      const ruleSummaryRows = [...grouped.values()].map(items => ({
        ruleId: items[0].ruleId || 'unidentified-rule', ruleName:items[0].ruleName||items[0].description, legacyIds:items[0].legacyRuleIds||[], severity: items[0].severity || 'review', count: items.length,
        description: items[0].description, examples: items.slice(0,3)
      })).sort((a,b)=>b.count-a.count || a.ruleId.localeCompare(b.ruleId));
      const ruleSummary = `<details style="margin-bottom:14px"><summary style="cursor:pointer;font-weight:700">Summary by rule ID and severity</summary>
        <div class="tag-list" style="margin:10px 0">${severityTagsHtml(severityCounts)}</div>
        <table class="ref-table"><thead><tr><th>Rule name / ID</th><th>Severity</th><th>Occurrences</th><th>Guidance</th><th>Examples</th></tr></thead><tbody>${ruleSummaryRows.map(item => `<tr><td>${ruleIdentityHtml(item.ruleName, item.ruleId, item.legacyIds)}</td><td>${escHtml(item.severity)}</td><td class="cite-count">${item.count}</td><td>${escHtml(item.description)}</td><td>${item.examples.map(example => `<div class="rule-full-context">${renderRuleContext(example)}</div><div>${findingLocationLink(example,'review')}</div>`).join('')}</td></tr>`).join('')}</tbody></table></details>`;
      return section('Words and expressions to review', matches.length,
        `<div class="rule-detail-container">${ruleSummary}${buildRuleDetailFilters(matches)}${buildGroupedRuleDetails(matches, 'review')}</div>`, false);
    }

    function languageIntervalsDetails(item) {
      const ranges = item.languageRanges || [];
      if (!ranges.length) return '';
      const text = item.fullContext || item.context || '';
      return `<details class="language-intervals"><summary>Language intervals and inheritance sources (${ranges.length})</summary>${ranges.map(range => `<div class="language-interval">${languageBadge(range.language,0)} <span>${range.start}–${range.end}</span> <span class="language-source">${escHtml(range.source||'unknown source')}${range.rawLanguage?` · ${escHtml(range.rawLanguage)}`:''}</span><span class="language-interval-text">${escHtml(range.text??text.slice(range.start,range.end))}</span></div>`).join('')}</details>`;
    }

    function languageName(language) { return ({sv:'Swedish',en:'English',mixed:'Mixed',other:'Other',unknown:'Unknown'})[language] || language; }
    function languageBadge(language, confidence = 0) { const value=language||'unknown'; return `<span class="language-badge ${escHtml(value)}">${escHtml(value.toUpperCase())}${confidence?` · ${Math.round(confidence*100)}%`:''}</span>`; }

    /* ── The report ─────────────────────────────────────────────────────────── */

    function renderResults({ filename, paragraphCount, refListStart, languageProfile = {}, entries, citations, report, formatIssues, findings }) {
      /* The cards of the last document's Zotero checks are gone with it. */
      zoteroFormattedReferenceStore.clear();
      const zoteroCitationCount = citations.filter(citation => citation.citationSource === 'zotero').length;
      const plainCitationCount = citations.filter(citation => citation.citationSource === 'plain').length;
      const distribution=languageProfile.distribution||{};
      const totalLanguageLetters=Math.max(1,(distribution.sv||0)+(distribution.en||0)+(distribution.other||0)+(distribution.unknown||0)+(distribution.mixed||0));
      const languageSummary=['sv','en','other','mixed','unknown'].filter(key=>distribution[key]).map(key=>languageBadge(key,(distribution[key]||0)/totalLanguageLetters)).join(' ');
      docInfo.innerHTML = `<strong>${escHtml(filename)}</strong> ${paragraphCount} paragraphs · ${entries.length} reference list entries · ${citations.length} citation occurrences (${zoteroCitationCount} Zotero fields, ${plainCitationCount} plain text) · ${refListStart < 0 ? 'No reference list section detected.' : entries.length ? `Reference list found at paragraph ${refListStart + 1}.` : `The reference list section at paragraph ${refListStart + 1} has no entries.`}<div class="language-summary"><strong>Primary language: ${escHtml(languageName(languageProfile.language||'unknown'))} · ${Math.round((languageProfile.confidence||0)*100)}% of analysed text</strong><span class="language-badge unknown">Known-language coverage: ${Math.round((languageProfile.knownCoverage||0)*100)}%</span>${languageSummary}<span class="language-badge mixed">Mixed paragraphs: ${languageProfile.mixedParagraphs||0}</span></div>`;
      docInfo.classList.add('show');
      const cited = entries.filter(entry => entry.cites.length).length;
      setSummary('total', entries.length, entries.length ? 'ok' : 'warn');
      setSummary('cited', cited, cited === entries.length && entries.length ? 'ok' : cited ? '' : 'warn');
      setSummary('orphan', report.orphanCites.length, report.orphanCites.length ? 'warn' : 'ok');
      setSummary('issues', formatIssues.length, formatIssues.length ? 'warn' : 'ok');
      summaryCards.classList.add('show');
      resultActions.classList.add('show');
      results.innerHTML = buildRefListSection(entries) + buildCitationOccurrencesSection(citations) + buildOrphanSection(report.orphanCites) + buildPotentialInvalidCitationsSection(findings.citation) + buildUncitedSection(report.uncitedRefs) + buildFormatSection(formatIssues, entries) + buildRuleFindingSummary(findings) + buildOfficialSkbWritingSection(findings.official) + buildForbiddenWordsSection(findings.review);
      updateZoteroBulkBars();
      resetBtn.classList.add('show');
    }

    function buildRefListSection(entries) {
      const rows = entries.length
        ? entries.map((entry, index) => {
            const sections = [...new Set(entry.cites.map(citation => citation.section).filter(Boolean))]
              .slice(0, 5).map(escHtml).join('<br>');
            const sourceBadges = [...new Map(entry.cites.map(citation => [citation.citationSource, citation])).values()]
              .map(citationSourceBadge).join(' ');
            return `
              <tr class="${entry.cites.length ? '' : 'warn-row'}">
                <td><span class="ref-key">${escHtml(entry.key)}</span></td>
                <td class="ref-text">${renderTextWithBold(entry.body, entry.boldSpans)}</td>
                <td class="cite-count">${entry.cites.length}</td>
                <td class="cite-pages">${sections}${sourceBadges ? `<div style="margin-top:5px">${sourceBadges}</div>` : ''}</td>
                ${zoteroCellHtml('reference', index, 'Match this entry against the Zotero library: its authors, year, title and any report number')}
              </tr>${zoteroDetailRowHtml('reference', index, 5)}`;
          }).join('')
        : '<tr><td colspan="5" class="empty-notice">No reference list entries detected.</td></tr>';
      return section(
        'Reference list entries',
        entries.length,
        `${zoteroBulkBarHtml('reference', entries.length)}<table class="ref-table ref-list-table"><colgroup><col class="col-key"><col class="col-text"><col class="col-cited"><col class="col-sections"><col class="col-zotero"></colgroup><thead><tr><th>Key</th><th>Reference text</th><th>Cited (#)</th><th>In section(s)</th><th>Zotero</th></tr></thead><tbody>${rows}</tbody></table>`,
        true
      );
    }

    /* Where in its paragraph a citation is to be shown: its offsets, else its
       text, else its author and year with anything but words between. */
    function findCitationDisplaySpan(citation) {
      const text = String(citation?.paraText || '');
      if (!text) return null;
      if (Number.isFinite(citation?.matchStart) && Number.isFinite(citation?.matchEnd) && citation.matchStart >= 0 && citation.matchEnd > citation.matchStart && citation.matchEnd <= text.length) return {start:citation.matchStart,end:citation.matchEnd};
      const found = locateCitationText(citation);
      if (found) return found;
      const year=String(citation?.year||citation?.key?.match(/\b(?:1[89]\d{2}|20\d{2})[a-z]?\b/i)?.[0]||'');
      const author=String(citation?.author||citation?.key||'').replace(/\s+(?:1[89]\d{2}|20\d{2})[a-z]?.*$/i,'').trim();
      if(author&&year){const pattern=escapeRegExp(author).replace(/\s+/g,'\\s+');const match=new RegExp(`${pattern}[\\s,;()]*${escapeRegExp(year)}`,'i').exec(text);if(match)return{start:match.index,end:match.index+match[0].length};}
      return null;
    }

    function renderCitationContext(citation, radius = 90) {
      const text = String(citation?.paraText || '');
      if (!text) return '';
      const span = findCitationDisplaySpan(citation);
      if (!span) return escHtml(truncate(text, radius * 2));
      const start = Math.max(0, span.start - radius), end = Math.min(text.length, span.end + radius);
      return `${start>0?'…':''}${escHtml(text.slice(start,span.start))}<strong class="citation-context-match">${escHtml(text.slice(span.start,span.end))}</strong>${escHtml(text.slice(span.end,end))}${end<text.length?'…':''}`;
    }

    /* The section a citation is in, as the citation tables name it. */
    function citationSection(citation) {
      if (citation.documentRegion === 'references') return 'References';
      const section = citation.regionLabel || citation.section || 'Main text';
      if (citation.documentRegion === 'after-references' && REF_HEADING_RE.test(normaliseHeadingText(section))) return 'After references';
      return section;
    }

    function renderCitationLocation(citation) {
      return `<span class="citation-location-region">${escHtml(citationSection(citation))}</span><span class="citation-location-paragraph">${escHtml(findingPlaceText(citation))}</span>`;
    }

    function buildCitationOccurrencesSection(items) {
      const zoteroCount = items.filter(item => item.citationSource === 'zotero').length;
      const plainCount = items.filter(item => item.citationSource === 'plain').length;
      const fieldCount = items.filter(item => item.citationSource === 'field').length;
      const summary = `<div class="tag-list" style="margin-bottom:12px">
        <span class="citation-source-badge zotero">Z Zotero field: ${zoteroCount}</span>
        <span class="citation-source-badge plain">T Plain text: ${plainCount}</span>
        ${fieldCount ? `<span class="citation-source-badge field">F Other Word field: ${fieldCount}</span>` : ''}
      </div>`;
      const rows = items.length ? items.map(citation => `
        <tr>
          <td><span class="ref-key">${escHtml(citation.key)}</span></td>
          <td>${citationSourceBadge(citation)}<div class="citation-source-detail">${escHtml(citation.citationSourceDetail || '')}</div></td>
          <td>${renderCitationLocation(citation)}</td>
          <td><div class="citation-context">${renderCitationContext(citation)}</div></td>
        </tr>`).join('') : '<tr><td colspan="4" class="empty-notice">No citation occurrences detected.</td></tr>';
      return section(currentFormat === 'pdf' ? 'Citation occurrences and page source' : 'Citation occurrences and Word source', items.length,
        `${summary}<table class="ref-table"><thead><tr><th>Citation key</th><th>Source</th><th>Location</th><th>Context</th></tr></thead><tbody>${rows}</tbody></table>`, false);
    }

    function buildOrphanSection(items) {
      const body = items.length
        ? `${zoteroBulkBarHtml('citation', items.length)}<table class="ref-table orphan-table"><thead><tr><th>Citation</th><th>Closest entry</th><th>Context</th><th>Section</th><th>Zotero</th></tr></thead><tbody>${items.map((citation, index) => `
            <tr class="error-row">
              <td>
                <span class="ref-key">${escHtml(citation.key)}</span>
                <div class="citation-meta">${citationSourceBadge(citation)}<span class="citation-type">${escHtml(citation.type)}</span></div>
              </td>
              <td>${citation.suggestion
                ? `<span class="ref-key">${escHtml(citation.suggestion.key)}</span><div class="suggestion-score" title="${escHtml(citation.suggestion.body)}">${Math.round((citation.suggestionScore || 0) * 100)}% match</div>`
                : '<span class="rule-legacy-id">no similar entry</span>'}</td>
              <td><div class="citation-context">${renderCitationContext(citation)}</div></td>
              <td>${renderCitationLocation(citation)}</td>
              ${zoteroCellHtml('citation', index, 'Match this citation against the Zotero library')}
            </tr>${zoteroDetailRowHtml('citation', index, 5)}`).join('')}</tbody></table>`
        : '<p class="empty-notice">All in-text citations match a reference list entry.</p>';
      return section('In-text citations with no matching reference list entry', items.length, body, items.length > 0);
    }

    function buildUncitedSection(items) {
      const body = items.length
        ? `<div class="tag-list">${items.map(entry => `<div class="tag warn-tag">⚠ <code>${escHtml(entry.key)}</code>${entry.suggestedFor?.length?` <span class="rule-legacy-id">cited as ${escHtml(entry.suggestedFor.join(', '))}?</span>`:''}</div>`).join('')}</div>`
        : '<p class="empty-notice">Every reference in the list is cited at least once.</p>';
      return section('Reference list entries never cited in text', items.length, body);
    }

    function buildFormatSection(issues, entries) {
      const bodies = new Map(entries.map(entry => [entry.key, entry.body]));
      const groups = new Map();
      for (const issue of issues) (groups.get(issue.key) || groups.set(issue.key, []).get(issue.key)).push(issue);
      /* Cut to length before it is escaped, so that no entity is cut in two. */
      const body = issues.length
        ? `<table class="ref-table"><thead><tr><th>Key</th><th>Reference text</th><th>Issues</th></tr></thead><tbody>${[...groups].map(([key,list])=>`<tr><td><span class="ref-key">${escHtml(key)}</span></td><td>${escHtml(truncate(bodies.get(key)||'',100))}</td><td><ul class="issue-list">${list.map(issue=>`<li>[${issue.severity.toUpperCase()}] ${escHtml(issue.issue)}</li>`).join('')}</ul></td></tr>`).join('')}</tbody></table>`
        : '<p class="empty-notice">No SKB format rule violations detected.</p>';
      return section('SKB format rule issues', issues.length, body);
    }
