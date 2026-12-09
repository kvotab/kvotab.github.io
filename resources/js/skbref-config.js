/* ==========================================================================
   SKB REFERENCE CHECKER — config

   Element handles, the Zotero endpoint configuration and the settings
   defaults.

   One of the skbref-*.js classic scripts, which share one global scope; the
   four-space indent is deliberate (README-skbref.md says why).
   ========================================================================== */
'use strict';

    const $ = id => document.getElementById(id);
    const dropzone = $('dropzone');
    const fileInput = $('file-input');
    const statusBar = $('status-bar');
    const statusMsg = $('status-msg');
    const docInfo = $('doc-info');
    const summaryCards = $('summary-cards');
    const results = $('results');
    const resetBtn = $('reset-btn');
    const progressTrack = $('progress-track');
    const progressFill = $('progress-fill');
    const resultActions = $('result-actions');
    const downloadResultsBtn = $('download-results-btn');
    const downloadRuleSummaryBtn = $('download-rule-summary-btn');
    const zoteroMatchLevel = $('zotero-match-level');
    const zoteroYearTolerance = $('zotero-year-tolerance');
    const zoteroSourceType = $('zotero-source-type');
    const zoteroGroupId = $('zotero-group-id');
    const zoteroUserId = $('zotero-user-id');
    const zoteroCustomUrl = $('zotero-custom-url');
    const zoteroLocalUrl = $('zotero-local-url');
    const zoteroAuthType = $('zotero-auth-type');
    const zoteroApiKey = $('zotero-api-key');
    const zoteroUsername = $('zotero-username');
    const zoteroPassword = $('zotero-password');
    const zoteroSettingsStatus = $('zotero-settings-status');
    const zoteroTestLocalAccess = $('zotero-test-local-access');
    const zoteroDbFile = $('zotero-db-file');
    const zoteroDbDrop = $('zotero-db-drop');
    const zoteroDbInfo = $('zotero-db-info');
    const zoteroDbScope = $('zotero-db-scope');

    const ZOTERO_CONFIG = Object.freeze({
      groupId: '6640399', apiVersion: '3',
      searchResultLimit: 15, searchTimeoutMilliseconds: 30000
    });

    const DEFAULT_ZOTERO_SETTINGS = Object.freeze({
      sourceType: 'public-group',
      groupId: ZOTERO_CONFIG.groupId,
      userId: '',
      customUrl: '',
      localUrl: 'http://localhost:23119/api/users/0/items/top',
      authType: 'none',
      apiKey: '',
      username: '',
      password: ''
    });

    /* How close a fit must be, and by how many years an item may be off;
       the form starts at these too. */
    const DEFAULT_ZOTERO_MATCHING = Object.freeze({ level: 'balanced', yearTolerance: 1 });

    let activeZoteroSettings = { ...DEFAULT_ZOTERO_SETTINGS };
    const zoteroFormattedReferenceStore = new Map();
