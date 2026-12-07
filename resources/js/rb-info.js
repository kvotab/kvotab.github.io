/* ==========================================================================
   11. DATASET INFORMATION DISPLAY
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why
/**
 * Display node attributes and information for a selected path
 * Shows data preview, attributes table, and triggers chart if time-dependent
 * @param {string} path - HDF5 path to the node
 * @param {boolean} isGroup - Whether the node is a group (vs dataset)
 */

/**
 * Read a dataset's `pdf` attribute into histogram data for one file.
 *
 * Split out of showNodeAttributes, where it was 118 of that function's 327
 * lines and the only part of the per-file loop that touches no DOM. It is a
 * pure read: attributes and node values in, histogram data or null out.
 *
 * Three shapes are recognised, in this order:
 *
 *   a lookup table   `pdf` is an array and `index` names its columns, so each
 *                    column becomes one labelled entry
 *   a raw spec       the samples are already in the dataset, optionally with a
 *                    deterministic value in the first row
 *   a distribution   the spec describes a distribution and the samples are
 *                    generated from it
 *
 * Every read of the node's values is wrapped where it stands, because a
 * dataset that will not produce one entry should still produce the others.
 *
 * @param {Object} attrs - the node's attributes, already read
 * @param {Object} node - the HDF5 dataset
 * @param {string} path - the dataset's path, carried into the returned data
 * @returns {Object|null} histogram data, or null when nothing was readable
 */
function collectPdfSpecData(attrs, node, path) {
  let filePdfData = null;
  try {
    let pdfRaw = attrs.pdf;
    // the integers of a saved random state kept exact (PDFSampler.parsePdf), for the samples of the Python code
    if (typeof pdfRaw === 'string') pdfRaw = PDFSampler.parsePdf(pdfRaw);

    const isLookupTable = Array.isArray(pdfRaw);
    const indexAttr = attrs.index;

    if (isLookupTable && indexAttr) {
      const indexLabels = pdfIndexLabels(indexAttr);
      const entries = [];

      for (let i = 0; i < pdfRaw.length; i++) {
        const spec = pdfRaw[i];

        if (!spec) {
          try {
            let rawData;
            if (typeof node.value !== 'undefined') rawData = node.value;
            else if (typeof node.toArray === 'function') rawData = node.toArray();

            if (rawData !== undefined) {
              const arr = Array.isArray(rawData) ? rawData : Array.from(rawData);
              entries.push({ label: String(indexLabels[i] ?? i), samples: [arr[i]], spec: null, source: { path, point: i } });
            }
          } catch (_) { ignoreFailure('createInfoSection', _); }
          continue;
        }

        if (spec.type && spec.type.toLowerCase() === 'raw') {
          try {
            let rawData;
            if (typeof node.value !== 'undefined') rawData = node.value;
            else if (typeof node.toArray === 'function') rawData = node.toArray();

            if (rawData !== undefined) {
              const flat = Array.isArray(rawData) ? rawData : Array.from(rawData);
              const nCols = pdfRaw.length;
              const nRows = Math.floor(flat.length / nCols);
              const shift = spec.include_deterministic ? 1 : 0;
              const detVal = (spec.include_deterministic && nRows > 0) ? flat[0 * nCols + i] : null;
              const col = [];
              for (let r = shift; r < nRows; r++) col.push(flat[r * nCols + i]);
              entries.push({ label: String(indexLabels[i] ?? i), samples: col, spec: spec, deterministicValue: detVal, source: { path, point: i } });
            }
          } catch (_) { ignoreFailure('createInfoSection', _); }
        } else {
          // standard distribution spec for this index
          let detVal = null;
          try {
            let rawData;
            if (typeof node.value !== 'undefined') rawData = node.value;
            else if (typeof node.toArray === 'function') rawData = node.toArray();

            if (rawData !== undefined) {
              const flat = Array.isArray(rawData) ? rawData : Array.from(rawData);
              const nCols = pdfRaw.length;
              if (flat.length >= nCols) detVal = Number(flat[i]);
            }
          } catch (_) {
            detVal = null;
          }

          const samples = generatePdfSamples(spec, 1000);
          if (samples) {
            const norm = PDFSampler.normalizeDataArray(samples);
            entries.push({ label: String(indexLabels[i] ?? i), samples: Array.from(norm), spec: spec, deterministicValue: isFinite(detVal) ? detVal : null, source: { path, point: i } });
          } else {
            kvotWarn('generatePdfSamples returned null for spec (lookup index)', spec);
          }
        }
      }

      if (entries.length > 0) filePdfData = { type: 'lookup', entries, path };

    } else if (!isLookupTable && pdfRaw.type) {
      // single PDF spec
      if (pdfRaw.type.toLowerCase() === 'raw') {
        try {
          let rawData;
          if (typeof node.value !== 'undefined') rawData = node.value;
          else if (typeof node.toArray === 'function') rawData = node.toArray();

          if (rawData !== undefined) {
            const flat = PDFSampler.normalizeDataArray(rawData);
            const shift = pdfRaw.include_deterministic ? 1 : 0;
            const detVal = (pdfRaw.include_deterministic && flat.length > 0) ? flat[0] : null;
            filePdfData = { type: 'single', samples: flat.slice(shift), spec: pdfRaw, path, deterministicValue: detVal, source: { path } };
          }
        } catch (_) { ignoreFailure('createInfoSection', _); }
      } else {
        let detVal = null;
        try {
          let rawData;
          if (typeof node.value !== 'undefined') rawData = node.value;
          else if (typeof node.toArray === 'function') rawData = node.toArray();

          if (rawData !== undefined) {
            if (typeof rawData === 'number') detVal = rawData;
            else if (rawData && rawData.length !== undefined && rawData.length > 0) detVal = Number(rawData[0]);
          }
        } catch (_) { ignoreFailure('createInfoSection', _); }

        const samples = generatePdfSamples(pdfRaw, 1000);
        if (samples) {
          const norm = PDFSampler.normalizeDataArray(samples);
          filePdfData = { type: 'single', samples: Array.from(norm), spec: pdfRaw, path, deterministicValue: isFinite(detVal) ? detVal : null, source: { path } };
        } else {
          kvotWarn('generatePdfSamples returned null for pdf spec', pdfRaw, 'at', path);
        }
      }
    }
  } catch (err) {
    kvotWarn('PDF collect error:', err);
  }
  return filePdfData;
}

/**
 * The file a dataset's histogram data came from, on it and on each of its
 * entries (their source), so the values shown can be found again.
 */
function stampPdfFile(data, fileKey) {
  if (data.source) data.source.fileKey = fileKey;
  for (const e of data.entries || []) if (e.source) e.source.fileKey = fileKey;
  return data;
}

async function showNodeAttributes(path, isGroup = false) {
  const infoDiv = document.getElementById('info');
  // Make panel visible and show loading immediately
  infoDiv.style.display = '';
  const heading = document.getElementById('datasetInfoHeading');
  if (heading) heading.style.display = '';
  while (infoDiv.firstChild) infoDiv.removeChild(infoDiv.firstChild);
  const loadingNode = document.createElement('div'); loadingNode.className = 'loading'; loadingNode.textContent = 'Loading...';
  infoDiv.appendChild(loadingNode);

  const jsonReplacer = PDFSampler.jsonReplacer;

  try {
    const enabledFiles = getEffectiveFiles();
    let hasTimeDependentData = false;
    let isRadionuclidesGroup = false;
    const pdfHistogramByFile = [];

    // Check if this is a radionuclides group
    if (isGroup && enabledFiles.length > 0) {
      const firstFile = loadedFiles[enabledFiles[0]];
      isRadionuclidesGroup = checkGroupForRadionuclides(firstFile, path);
      selectedIsRadionuclidesGroup = isRadionuclidesGroup;
    } else {
      selectedIsRadionuclidesGroup = false;
    }

    function createInfoSection(labelText, content, extraClass) {
      const section = document.createElement('div'); section.className = 'info-section' + (extraClass ? ' ' + extraClass : '');
      const lbl = document.createElement('div'); lbl.className = 'info-label'; lbl.textContent = labelText;
      const val = document.createElement('div'); val.className = 'info-content';
      if (content instanceof Node) val.appendChild(content); else val.textContent = (content === null || content === undefined) ? '' : String(content);
      section.appendChild(lbl); section.appendChild(val);
      return section;
    }

    const contentFrag = document.createDocumentFragment();

    for (const fileKey of enabledFiles) {
      const file = loadedFiles[fileKey];
      if (!checkDatasetExistsInFile(file, path)) continue;
      const node = FileService.get(file, path);
      if (!node) continue;

      const isFirstFile = fileKey === enabledFiles[0];
      const fileColor = isFirstFile ? '#0066cc' : '#10b981';
      const nodeType = String(node.type);
      const linkInfo = getLinkInfo(file, path, node);

      const fileSection = document.createElement('div');
      fileSection.className = 'file-data-section';
      fileSection.style.borderLeftColor = fileColor;

      const h = document.createElement('h4'); h.textContent = fileKey; fileSection.appendChild(h);

      // A MATLAB figure file, its figure or an object in it: the figure drawn (rb-fig.js).
      const figure = figShowFor(fileKey, path);
      if (figure) fileSection.appendChild(figure);

      if (nodeType === 'BrokenSoftLink') {
        fileSection.appendChild(createInfoSection('Path', path));
        fileSection.appendChild(createInfoSection('Type', 'Broken Soft Link'));
        const targetNode = document.createElement('span'); targetNode.textContent = (node.target || '?') + ' '; const accent = document.createElement('span'); accent.style.color = 'var(--color-kvot-accent)'; accent.textContent = '(target not found)';
        const linkContent = document.createElement('div'); linkContent.appendChild(targetNode); linkContent.appendChild(accent);
        fileSection.appendChild(createInfoSection('🔗 Link Target', linkContent, 'link-info broken'));
        contentFrag.appendChild(fileSection);
        continue;
      }

      if (nodeType === 'ExternalLink') {
        fileSection.appendChild(createInfoSection('Path', path));
        fileSection.appendChild(createInfoSection('Type', 'External Link'));
        fileSection.appendChild(createInfoSection('🔗 External File', node.filename || '?', 'link-info external'));
        fileSection.appendChild(createInfoSection('🔗 External Path', node.obj_path || '?', 'link-info external'));
        contentFrag.appendChild(fileSection);
        continue;
      }

      if (isFirstFile) {
        fileSection.appendChild(createInfoSection('Path', path));
        fileSection.appendChild(createInfoSection('Type', nodeType));
        if (linkInfo && linkInfo.type === 'soft') fileSection.appendChild(createInfoSection('🔗 Soft Link', `Target: ${linkInfo.target}`, 'link-info soft'));
        if (!isGroup && node.dtype) fileSection.appendChild(createInfoSection('Data Type', formatDataType(node.dtype)));
        if (node.shape && Array.isArray(node.shape)) fileSection.appendChild(createInfoSection('Shape', node.shape.length === 0 ? 'Scalar' : node.shape.join(', ')));
      }

      if (!isGroup) {
        if (isTimeDependent(node)) hasTimeDependentData = true;
        try {
          let data;
          if (typeof node.value !== 'undefined') data = node.value;
          else if (typeof node.toArray === 'function') data = node.toArray();

          if (typeof data !== 'undefined') {
            let preview, itemCount, fullData;
            if (Array.isArray(data)) { preview = data.slice(0, 100); itemCount = data.length; fullData = data; }
            else if (data && typeof data === 'object' && data.length !== undefined) { preview = Array.from(data).slice(0, 100); itemCount = data.length; fullData = Array.from(data); }
            else { preview = [data]; itemCount = 1; fullData = [data]; }

            const isScalar = itemCount === 1;
            const previewLabel = isScalar ? 'Data Preview' : `Data Preview (first ${preview.length}/${itemCount} items)`;
            let previewText;
            if (isScalar) { let val = preview[0]; val = PDFSampler.toNumber(val); previewText = String(val); }
            else previewText = JSON.stringify(preview, jsonReplacer, 2);

            const previewSection = document.createElement('div'); previewSection.className = 'info-section';
            const previewLbl = document.createElement('div'); previewLbl.className = 'info-label';
            previewLbl.style.display = 'flex'; previewLbl.style.alignItems = 'center'; previewLbl.style.justifyContent = 'space-between';
            previewLbl.textContent = previewLabel;

            if (!isScalar) {
              const dlBtn = document.createElement('button'); dlBtn.className = 'info-btn-csv';
              dlBtn.title = 'Download full dataset as CSV';
              dlBtn.textContent = '⬇ Download CSV';
              dlBtn.addEventListener('click', () => downloadDatasetAsCSV(node, fullData, path, fileKey));
              previewLbl.appendChild(dlBtn);
            }

            const previewContent = document.createElement('div'); previewContent.className = 'info-content'; previewContent.textContent = previewText;
            previewSection.appendChild(previewLbl); previewSection.appendChild(previewContent);
            fileSection.appendChild(previewSection);
          }
        } catch (e) {
          kvotWarn('Could not read data:', e && e.message ? e.message : e);
        }
      }

      const attrs = {}; let hasAttributes = false;
      try {
        const allA = getAllAttrs(node);
        for (const [k, v] of Object.entries(allA)) {
          attrs[k] = v; hasAttributes = true;
        }
      } catch (e) { kvotWarn('Error reading attributes:', e && e.message ? e.message : e); }

      if (hasAttributes && Object.keys(attrs).length > 0) {
        const attrEl = buildAttributesTable(attrs, jsonReplacer);
        if (attrEl) fileSection.appendChild(attrEl);
      }

      if (!isGroup && attrs.pdf) {
        const filePdfData = collectPdfSpecData(attrs, node, path);
        if (filePdfData) pdfHistogramByFile.push({ fileKey, data: stampPdfFile(filePdfData, fileKey) });
      }

      // if still no histogram data for this file, and dataset was marked probabilistic without time-dependent
      if (!isGroup && !pdfHistogramByFile.some(e => e.fileKey === fileKey) && checkIsProbabilistic(node) && !hasTimeDependentData) {
        try {
          let rawData;
          if (typeof node.value !== 'undefined') rawData = node.value;
          else if (typeof node.toArray === 'function') rawData = node.toArray();

          if (rawData !== undefined) {
            const flat = PDFSampler.normalizeDataArray(rawData);
            pdfHistogramByFile.push({ fileKey, data: { type: 'single', samples: Array.from(flat), spec: null, path } });
          }
        } catch (err) {
          kvotWarn('Probabilistic histogram error:', err);
        }
      }

      // Real numbers that are none of those -- a column or a matrix of a
      // MAT-file, say -- are drawn by their values too: a vector as a
      // histogram of them or each against its place, a matrix as a heatmap as
      // well, an array of more dimensions a slice at a time (createPdfHistogram).
      if (!isGroup && !pdfHistogramByFile.some(e => e.fileKey === fileKey) && !isTimeDependent(node)) {
        const preview = numericPreviewValues(node);
        if (preview) {
          pdfHistogramByFile.push({ fileKey, data: { type: 'single', samples: preview.values, spec: null, path,
                                                     vector: true, matrix: preview.matrix, pages: preview.pages } });
        }
      }

      if (!isGroup) {
        const excelWrap = document.createElement('div'); excelWrap.className = 'info-excel-footer';
        const excelBtn = document.createElement('button'); excelBtn.className = 'info-btn-excel';
        excelBtn.title = 'Download this dataset to Excel';
        excelBtn.textContent = '📊 Download Excel';
        excelBtn.addEventListener('click', () => downloadDatasetAsExcel(path, fileKey));
        excelWrap.appendChild(excelBtn);
        fileSection.appendChild(excelWrap);
      }

      contentFrag.appendChild(fileSection);
    }

    while (infoDiv.firstChild) infoDiv.removeChild(infoDiv.firstChild);
    if (contentFrag.childNodes.length > 0) infoDiv.appendChild(contentFrag);
    else { const noData = document.createElement('div'); noData.style.color = '#999'; noData.textContent = 'No data available for this path'; infoDiv.appendChild(noData); }

    // Merge per-file PDF histogram data into a single structure
    let pdfHistogramData = null;
    if (pdfHistogramByFile.length === 1) {
      pdfHistogramData = pdfHistogramByFile[0].data;
    } else if (pdfHistogramByFile.length > 1) {
      // Multiple files — combine into a lookup-type structure with file-labelled entries
      // Use buildTraceName-consistent file diffing (each file diffs against a different peer)
      const allMergeFileKeys = pdfHistogramByFile.map(e => e.fileKey);
      const mergedEntries = [];
      for (const item of pdfHistogramByFile) {
        const fileSuffix = ' (' + filenameDiff(
          item.fileKey === allMergeFileKeys[0] ? allMergeFileKeys[1] : allMergeFileKeys[0],
          item.fileKey
        ) + ')';
        if (item.data.type === 'single') {
          const nodeName = item.data.path ? item.data.path.split('/').pop() : '';
          const specSuffix = item.data.spec ? ' (' + PDFSampler.pdfLabel(item.data.spec) + ')' : '';
          const label = (nodeName || 'raw') + specSuffix + fileSuffix;
          mergedEntries.push({ label, samples: item.data.samples, spec: item.data.spec, deterministicValue: item.data.deterministicValue,
                               source: item.data.source, matrix: item.data.matrix || null, pages: item.data.pages || null });
        } else if (item.data.type === 'lookup') {
          for (const entry of item.data.entries) {
            mergedEntries.push({ ...entry, label: entry.label + fileSuffix });
          }
        }
      }
      if (mergedEntries.length > 0) {
        pdfHistogramData = { type: 'lookup', entries: mergedEntries, path,
                             vector: pdfHistogramByFile.every(e => e.data.vector),
                             matrix: pdfHistogramByFile.every(e => e.data.matrix) };
      }
    }

    if (isRadionuclidesGroup) { currentPdfHistogram = false; await createRadionuclidesChart(path); }
    else if (hasTimeDependentData && !isGroup) { currentPdfHistogram = false; createPlotlyChart(path); }
    else if (pdfHistogramData) { createPdfHistogram(pdfHistogramData); }
    else { currentPdfHistogram = false; document.getElementById('plotlyChartContainer').classList.remove('visible'); currentChartData = null; }
  } catch (e) {
    while (infoDiv.firstChild) infoDiv.removeChild(infoDiv.firstChild);
    const errDiv = document.createElement('div'); errDiv.className = 'error'; errDiv.textContent = `Error: ${e && e.message ? e.message : 'unknown'}`;
    infoDiv.appendChild(errDiv);
    console.error(e);
  }
}

/**
 * Download dataset data as CSV file
 * @param {Object} node - HDF5 dataset node
 * @param {Array} fullData - Full data array
 * @param {string} path - Dataset path
 * @param {string} fileKey - File name
 */
function downloadDatasetAsCSV(node, fullData, path, fileKey) {
  // Get index attribute if it exists
  let headerRow = null;
  try {
    const indexValue = getAttr(node, 'index');
    if (indexValue !== undefined && indexValue !== null) {
      if (Array.isArray(indexValue)) {
        headerRow = indexValue;
      } else if (indexValue && indexValue.length !== undefined) {
        headerRow = Array.from(indexValue);
      }
    }
  } catch (e) {
    kvotWarn('Could not read index attribute:', e);
  }
  
  // Determine data shape and build CSV
  let csvContent = '';
  const shape = node.shape || [];
  
  if (shape.length === 1) {
    // 1D array - single column
    if (headerRow && headerRow.length === 1) {
      csvContent += escapeCSV(headerRow[0]) + '\n';
    }
    fullData.forEach(value => {
      csvContent += escapeCSV(value) + '\n';
    });
  } else if (shape.length === 2) {
    // 2D array - rows and columns
    const numRows = shape[0];
    const numCols = shape[1];
    
    if (headerRow && headerRow.length === numCols) {
      csvContent += headerRow.map(h => escapeCSV(h)).join(',') + '\n';
    }
    
    for (let i = 0; i < numRows; i++) {
      const row = [];
      for (let j = 0; j < numCols; j++) {
        row.push(escapeCSV(fullData[i * numCols + j]));
      }
      csvContent += row.join(',') + '\n';
    }
  } else if (shape.length === 0) {
    // Scalar or flat array
    if (headerRow && headerRow.length > 0) {
      csvContent += headerRow.map(h => escapeCSV(h)).join(',') + '\n';
    }
    
    if (headerRow && headerRow.length > 1) {
      const numCols = headerRow.length;
      const numRows = Math.floor(fullData.length / numCols);
      for (let i = 0; i < numRows; i++) {
        const row = [];
        for (let j = 0; j < numCols; j++) {
          row.push(escapeCSV(fullData[i * numCols + j]));
        }
        csvContent += row.join(',') + '\n';
      }
    } else {
      fullData.forEach(value => {
        csvContent += escapeCSV(value) + '\n';
      });
    }
  } else {
    // Higher dimensional - flatten to 2D
    kvotWarn('Multi-dimensional array, flattening to 2D');
    if (headerRow) {
      csvContent += headerRow.map(h => escapeCSV(h)).join(',') + '\n';
    }
    
    const lastDim = shape[shape.length - 1];
    const numRows = Math.floor(fullData.length / lastDim);
    
    for (let i = 0; i < numRows; i++) {
      const row = [];
      for (let j = 0; j < lastDim; j++) {
        row.push(escapeCSV(fullData[i * lastDim + j]));
      }
      csvContent += row.join(',') + '\n';
    }
  }
  
  // Create and download CSV
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const safePath = path.replace(/[^a-zA-Z0-9]/g, '_');
  const safeFileName = fileKey.replace(/\.[^/.]+$/, '');
  a.download = `${safeFileName}${safePath}_data.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Download selected dataset information, attributes, and data as Excel file
 * Uses xlsxwrite.js library
 */

/**
 * The four cell formats every sheet of a dataset export uses.
 *
 * Returned as an object so the sheet writers can destructure it back into the
 * names their bodies already use.
 *
 * @param {Object} xlsx - the XlsxWriter workbook
 * @returns {{headerFormat: *, labelFormat: *, valueFormat: *, titleFormat: *}}
 */
function makeDatasetExcelFormats(xlsx) {
  const headerFormat = xlsx.addFormat({
    bold: true,
    bg_color: '217346',
    font_color: 'FFFFFF',
    align: 'center',
    valign: 'vcenter',
    border: 1
  });
  
  const labelFormat = xlsx.addFormat({
    bold: true,
    bg_color: 'E2EFDA',
    border: 1
  });
  
  const valueFormat = xlsx.addFormat({
    border: 1
  });
  
  const titleFormat = xlsx.addFormat({
    bold: true,
    font_size: 14,
    font_color: '217346'
  });
  return { headerFormat, labelFormat, valueFormat, titleFormat };
}


/**
 * The Information sheet: where the dataset came from and what shape it is.
 *
 * @param {Object} xlsx - the workbook
 * @param {Object} fmt - from makeDatasetExcelFormats
 * @param {Object} ctx - fileKey, path, node, isGroup
 * @returns {void}
 */
function writeDatasetInformationSheet(xlsx, fmt, { fileKey, path, node, isGroup }) {
  const { headerFormat, labelFormat, valueFormat, titleFormat } = fmt;
  xlsx.write(0, 0, 'Dataset Information', titleFormat, 'Information');
  xlsx.write(2, 0, 'Property', headerFormat, 'Information');
  xlsx.write(2, 1, 'Value', headerFormat, 'Information');
  xlsx.setColumn(0, 0, 20, null, {}, 'Information');
  xlsx.setColumn(1, 1, 50, null, {}, 'Information');
  
  let row = 3;
  xlsx.write(row, 0, 'File', labelFormat, 'Information');
  xlsx.write(row, 1, fileKey, valueFormat, 'Information');
  row++;
  
  xlsx.write(row, 0, 'Path', labelFormat, 'Information');
  xlsx.write(row, 1, path, valueFormat, 'Information');
  row++;
  
  xlsx.write(row, 0, 'Type', labelFormat, 'Information');
  xlsx.write(row, 1, String(node.type), valueFormat, 'Information');
  row++;
  
  if (!isGroup && node.dtype) {
    xlsx.write(row, 0, 'Data Type', labelFormat, 'Information');
    xlsx.write(row, 1, formatDataType(node.dtype), valueFormat, 'Information');
    row++;
  }
  
  if (node.shape && Array.isArray(node.shape)) {
    xlsx.write(row, 0, 'Shape', labelFormat, 'Information');
    xlsx.write(row, 1, node.shape.join(' × '), valueFormat, 'Information');
    row++;
  }
  
  xlsx.write(row, 0, 'Export Date', labelFormat, 'Information');
  xlsx.write(row, 1, new Date().toISOString(), valueFormat, 'Information');
}


/**
 * The Attributes sheet: every attribute on the node, rendered for a cell.
 *
 * Arrays are joined, typed arrays truncated at ten values, objects stringified
 * and bigints narrowed - a spreadsheet cell holds text, not a structure.
 *
 * @param {Object} xlsx - the workbook
 * @param {Object} fmt - from makeDatasetExcelFormats
 * @param {Object} node - the HDF5 node
 * @returns {void}
 */
function writeDatasetAttributesSheet(xlsx, fmt, node) {
  const { headerFormat, labelFormat, valueFormat, titleFormat } = fmt;
  const attrs = getAllAttrs(node);
  
  xlsx.write(0, 0, 'Attributes', titleFormat, 'Attributes');
  xlsx.write(2, 0, 'Name', headerFormat, 'Attributes');
  xlsx.write(2, 1, 'Value', headerFormat, 'Attributes');
  xlsx.setColumn(0, 0, 25, null, {}, 'Attributes');
  xlsx.setColumn(1, 1, 60, null, {}, 'Attributes');
  
  let row = 3;
  for (const [key, value] of Object.entries(attrs)) {
    let displayValue;
    if (typeof value === 'string') {
      displayValue = value;
    } else if (Array.isArray(value)) {
      displayValue = `[${value.join(', ')}]`;
    } else if (value === null) {
      displayValue = 'null';
    } else if (value === undefined) {
      displayValue = 'undefined';
    } else if (typeof value === 'object') {
      if (value.length !== undefined) {
        displayValue = `[${Array.from(value).slice(0, 10).join(', ')}${value.length > 10 ? '...' : ''}]`;
      } else {
        displayValue = JSON.stringify(value);
      }
    } else if (typeof value === 'bigint') {
      displayValue = String(PDFSampler.toNumber(value));
    } else {
      displayValue = String(value);
    }
    
    xlsx.write(row, 0, key, labelFormat, 'Attributes');
    xlsx.write(row, 1, displayValue, valueFormat, 'Attributes');
    row++;
  }
  
  if (Object.keys(attrs).length === 0) {
    xlsx.write(3, 0, '(No attributes)', valueFormat, 'Attributes');
  }
}


/**
 * The Data sheet: the dataset's values, with a time column where one applies.
 *
 * Groups have no values, so this writes nothing for them. One-dimensional data
 * becomes a single column; anything wider is written as a grid, using the
 * `index` attribute for column headings when it is there.
 *
 * @param {Object} xlsx - the workbook
 * @param {Object} fmt - from makeDatasetExcelFormats
 * @param {Object} ctx - node, isGroup, file
 * @returns {void}
 */
function writeDatasetDataSheet(xlsx, fmt, { node, isGroup, file }) {
  const { headerFormat, labelFormat, valueFormat, titleFormat } = fmt;
  if (!isGroup) {
    let data;
    try {
      if (typeof node.value !== 'undefined') {
        data = node.value;
      } else if (typeof node.toArray === 'function') {
        data = node.toArray();
      }
    } catch (e) {
      kvotWarn('Could not read data:', e);
    }
    
    if (data !== undefined) {
      let fullData;
      if (Array.isArray(data)) {
        fullData = data;
      } else if (data && typeof data === 'object' && data.length !== undefined) {
        fullData = Array.from(data);
      } else {
        fullData = [data];
      }
      
      xlsx.write(0, 0, 'Data', titleFormat, 'Data');
      
      // Check for index attribute (column headers)
      let headerRow = null;
      try {
        const indexValue = getAttr(node, 'index');
        if (indexValue !== undefined && indexValue !== null) {
          if (Array.isArray(indexValue)) {
            headerRow = indexValue;
          } else if (indexValue && indexValue.length !== undefined) {
            headerRow = Array.from(indexValue);
          }
        }
      } catch (e) {
        kvotWarn('Could not read index attribute:', e);
      }
      
      // Try to get time data for time-series datasets
      let timeData = null;
      let timeUnit = '';
      try {
        timeData = getTimeData(file, node.path);
        timeUnit = getTimeUnit(file, node.path);
      } catch (e) {
        kvotWarn('Could not read time data:', e);
      }
      
      const shape = node.shape || [];
      
      if (shape.length <= 1) {
        // 1D array - single column (possibly with time column)
        const hasTimeColumn = timeData && timeData.length === fullData.length;
        const colOffset = hasTimeColumn ? 1 : 0;
        
        // Write time header if available
        if (hasTimeColumn) {
          const timeHeader = timeUnit ? `Time (${timeUnit})` : 'Time';
          xlsx.write(2, 0, timeHeader, headerFormat, 'Data');
          xlsx.setColumn(0, 0, 15, null, {}, 'Data');
        }
        
        // Write data header
        if (headerRow && headerRow.length === 1) {
          xlsx.write(2, colOffset, headerRow[0], headerFormat, 'Data');
        } else {
          xlsx.write(2, colOffset, 'Value', headerFormat, 'Data');
        }
        
        // Write data (with time if available)
        for (let i = 0; i < fullData.length; i++) {
          if (hasTimeColumn) {
            xlsx.write(3 + i, 0, timeData[i], null, 'Data');
          }
          const val = fullData[i];
          xlsx.write(3 + i, colOffset, typeof val === 'number' ? val : String(val), null, 'Data');
        }
        
        xlsx.setColumn(colOffset, colOffset, 15, null, {}, 'Data');
        
      } else if (shape.length === 2) {
        // 2D array (possibly with time column)
        const numRows = shape[0];
        const numCols = shape[1];
        const hasTimeColumn = timeData && timeData.length === numRows;
        const colOffset = hasTimeColumn ? 1 : 0;
        
        // Write time header if available
        if (hasTimeColumn) {
          const timeHeader = timeUnit ? `Time (${timeUnit})` : 'Time';
          xlsx.write(2, 0, timeHeader, headerFormat, 'Data');
        }
        
        // Write headers
        if (headerRow && headerRow.length === numCols) {
          for (let j = 0; j < numCols; j++) {
            xlsx.write(2, j + colOffset, String(headerRow[j]), headerFormat, 'Data');
          }
        } else {
          for (let j = 0; j < numCols; j++) {
            xlsx.write(2, j + colOffset, `Col ${j + 1}`, headerFormat, 'Data');
          }
        }
        
        // Write data (with time if available)
        for (let i = 0; i < numRows; i++) {
          if (hasTimeColumn) {
            xlsx.write(3 + i, 0, timeData[i], null, 'Data');
          }
          for (let j = 0; j < numCols; j++) {
            const val = fullData[i * numCols + j];
            xlsx.write(3 + i, j + colOffset, typeof val === 'number' ? val : String(val), null, 'Data');
          }
        }
        
        // Set column widths
        if (hasTimeColumn) {
          xlsx.setColumn(0, 0, 15, null, {}, 'Data');
        }
        for (let j = 0; j < numCols; j++) {
          xlsx.setColumn(j + colOffset, j + colOffset, 12, null, {}, 'Data');
        }
        
      } else {
        // Higher dimensional - flatten with index attribute hints (possibly with time column)
        const numCols = headerRow ? headerRow.length : (shape[shape.length - 1] || 1);
        const numRows = Math.floor(fullData.length / numCols);
        const hasTimeColumn = timeData && timeData.length === numRows;
        const colOffset = hasTimeColumn ? 1 : 0;
        
        // Write time header if available
        if (hasTimeColumn) {
          const timeHeader = timeUnit ? `Time (${timeUnit})` : 'Time';
          xlsx.write(2, 0, timeHeader, headerFormat, 'Data');
        }
        
        // Write headers
        if (headerRow) {
          for (let j = 0; j < headerRow.length; j++) {
            xlsx.write(2, j + colOffset, String(headerRow[j]), headerFormat, 'Data');
          }
        } else {
          for (let j = 0; j < numCols; j++) {
            xlsx.write(2, j + colOffset, `Col ${j + 1}`, headerFormat, 'Data');
          }
        }
        
        // Write data (with time if available)
        for (let i = 0; i < numRows; i++) {
          if (hasTimeColumn) {
            xlsx.write(3 + i, 0, timeData[i], null, 'Data');
          }
          for (let j = 0; j < numCols; j++) {
            const idx = i * numCols + j;
            if (idx < fullData.length) {
              const val = fullData[idx];
              xlsx.write(3 + i, j + colOffset, typeof val === 'number' ? val : String(val), null, 'Data');
            }
          }
        }
        
        // Set column widths
        if (hasTimeColumn) {
          xlsx.setColumn(0, 0, 15, null, {}, 'Data');
        }
        for (let j = 0; j < numCols; j++) {
          xlsx.setColumn(j + colOffset, j + colOffset, 12, null, {}, 'Data');
        }
      }
    }
  }
}

async function downloadDatasetAsExcel(datasetPath, datasetFileKey) {
  // Use provided parameters or fall back to selected dataset
  const path = datasetPath || selectedDatasetPath;
  if (!path) {
    notifyUser('Select a dataset first.');
    return;
  }
  
  const enabledFiles = getEffectiveFiles();
  if (enabledFiles.length === 0) {
    notifyUser('No files are enabled — enable at least one to export.');
    return;
  }
  
  try {
    // Use specified file or first enabled file
    const fileKey = datasetFileKey || enabledFiles[0];
    const file = loadedFiles[fileKey];
    if (!file) {
      reportFailure('exportDatasetToExcel', new Error(`file not loaded: ${fileKey}`),
        { userMessage: `The file ${fileKey} is no longer loaded` });
      return;
    }
    const node = FileService.get(file, path);
    
    if (!node) {
      reportFailure('exportDatasetToExcel', new Error(`dataset unreadable: ${path}`),
        { userMessage: 'That dataset could not be read' });
      return;
    }
    
    const isGroup = node.type === 'Group';
    const safeFileName = fileKey.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9]/g, '_');
    const safePath = path.replace(/[^a-zA-Z0-9]/g, '_');
    
    // Create workbook
    const xlsx = new XlsxWriter(`${safeFileName}${safePath}.xlsx`);
    
    const fmt = makeDatasetExcelFormats(xlsx);
    writeDatasetInformationSheet(xlsx, fmt, { fileKey, path, node, isGroup });
    writeDatasetAttributesSheet(xlsx, fmt, node);
    writeDatasetDataSheet(xlsx, fmt, { node, isGroup, file });
    
    // Save and download
    const content = await xlsx.save();
    
    // Browser download
    const url = URL.createObjectURL(content);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeFileName}${safePath}.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    
  } catch (e) {
    reportFailure('exportDatasetToExcel', e, { userMessage: 'The Excel file could not be created' });
  }
}

/**
 * Build HTML table for node attributes
 * @param {Object} attrs - Attributes object
 * @param {Function} jsonReplacer - JSON replacer for BigInt etc.
 * @returns {HTMLElement} Element containing the attributes table (DOM)
 */
function buildAttributesTable(attrs, jsonReplacer) {
  const wrapper = document.createElement('div'); wrapper.className = 'info-section';
  const label = document.createElement('div'); label.className = 'info-label'; label.textContent = `Attributes (${Object.keys(attrs).length})`;
  wrapper.appendChild(label);

  const content = document.createElement('div'); content.className = 'info-content'; content.style.padding = '0'; content.style.overflowX = 'auto';
  const table = document.createElement('table'); table.className = 'attrs-table';

  const thead = document.createElement('tr'); thead.className = 'attrs-header';
  const th1 = document.createElement('th'); th1.textContent = 'Name';
  const th2 = document.createElement('th'); th2.textContent = 'Value';
  thead.appendChild(th1); thead.appendChild(th2);
  table.appendChild(thead);

  for (const [key, value] of Object.entries(attrs)) {
    let displayValue;
    if (typeof value === 'string') displayValue = value;
    else if (Array.isArray(value)) displayValue = `[${value.join(', ')}]`;
    else if (value === null) displayValue = 'null';
    else if (value === undefined) displayValue = 'undefined';
    else if (typeof value === 'object') {
      if (value.length !== undefined) displayValue = `[${Array.from(value).slice(0, 10).join(', ')}${value.length > 10 ? '...' : ''}]`;
      else displayValue = JSON.stringify(value, jsonReplacer, 0);
    } else if (typeof value === 'bigint') displayValue = String(Number(value));
    else displayValue = String(value);

    const row = document.createElement('tr'); row.className = 'attrs-row';
    const nameTd = document.createElement('td'); const strong = document.createElement('strong'); strong.textContent = key; nameTd.appendChild(strong);
    const valTd = document.createElement('td'); valTd.className = 'attrs-value';

    // Detect JSON string → render as formatted JSON block
    let rendered = false;
    if (typeof displayValue === 'string') {
      const trimmed = displayValue.trim();
      if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
        try {
          const parsed = JSON.parse(trimmed);
          const pre = document.createElement('pre');
          pre.className = 'attrs-json';
          pre.textContent = JSON.stringify(parsed, jsonReplacer, 2);
          valTd.appendChild(pre);
          rendered = true;
        } catch (_) { ignoreFailure('buildAttributesTable', _); }
      }
      /*
        Markup in an attribute is shown as markup - but through the allowlist
        first. This used to assign the attribute straight to innerHTML, with a
        comment calling the container sandboxed; .attrs-html is padding and a
        border, and an <img onerror> in any string attribute of any opened file
        ran on this origin.
      */
      if (!rendered && /<[a-zA-Z][^>]*>/.test(trimmed)) {
        const htmlWrap = document.createElement('div');
        htmlWrap.className = 'attrs-html';
        htmlWrap.appendChild(kvotSanitizeHtml(trimmed));
        valTd.appendChild(htmlWrap);
        rendered = true;
      }
    }
    if (!rendered) {
      valTd.textContent = displayValue;
    }

    row.appendChild(nameTd); row.appendChild(valTd);
    table.appendChild(row);
  }

  content.appendChild(table);
  wrapper.appendChild(content);
  return wrapper;
}

/**
 * Display information for several groups selected together (Ctrl/Cmd+click),
 * each one a group that draws a chart of its own, and draw them as one chart
 * with a panel each (createRadionuclidesChart reads selectedGroups).
 *
 * Everything shown comes from the file, so it is set as text, never markup.
 *
 * @param {{path: string, fileKey: string|null}[]} items
 */
function showMultipleGroupAttributes(items) {
  const infoDiv = document.getElementById('info');
  while (infoDiv.firstChild) infoDiv.removeChild(infoDiv.firstChild);
  if (!items || items.length === 0) {
    resetInfoPanel();
    hideChart();
    return;
  }
  infoDiv.style.display = '';
  const heading = document.getElementById('datasetInfoHeading');
  if (heading) heading.style.display = '';

  const frag = document.createDocumentFragment();
  const header = document.createElement('div');
  header.className = 'info-multi-header';
  header.textContent = `📊 ${items.length} groups selected`;
  frag.appendChild(header);

  const row = (label, text) => {
    const section = document.createElement('div'); section.className = 'info-section';
    const lbl = document.createElement('div'); lbl.className = 'info-label'; lbl.textContent = label;
    const val = document.createElement('div'); val.className = 'info-content'; val.textContent = text;
    section.appendChild(lbl); section.appendChild(val);
    return section;
  };

  for (const item of items) {
    const files = item.fileKey ? [item.fileKey] : getEnabledFiles();
    for (const fileKey of files) {
      const file = loadedFiles[fileKey];
      if (!file || !checkDatasetExistsInFile(file, item.path)) continue;
      const group = FileService.get(file, item.path);
      if (!group) continue;

      const section = document.createElement('div'); section.className = 'file-data-section';
      section.style.borderLeftColor = 'var(--color-kvot-accent)';
      const h4 = document.createElement('h4');
      h4.textContent = item.path + ' ';
      const small = document.createElement('span'); small.style.fontWeight = '400'; small.style.fontSize = '11px'; small.style.color = '#888'; small.textContent = `(${fileKey})`;
      h4.appendChild(small);
      section.appendChild(h4);

      let members = [];
      try { members = (FileService.keys(group) || []).filter(isVisibleGroupEndpoint); } catch (e) { ignoreFailure('showMultipleGroupAttributes', e); }
      section.appendChild(row('Members', `${members.length}: ${members.slice(0, 8).join(', ')}${members.length > 8 ? ', …' : ''}`));

      const attrs = getAllAttrs(group);
      const shown = Object.entries(attrs).slice(0, 5);
      if (shown.length) {
        section.appendChild(row('Key Attributes', shown.map(([k, v]) => `${k}: ${v === undefined || v === null ? '' : String(v)}`).join('\n')));
        section.lastChild.querySelector('.info-content').style.whiteSpace = 'pre-line';
      }
      frag.appendChild(section);
    }
  }

  infoDiv.appendChild(frag);
  currentPdfHistogram = false;
  createRadionuclidesChart(items[0].path);
}

/**
 * Display information for multiple selected datasets.
 * Each item carries its own fileKey for cross-file comparisons.
 * @param {{path: string, fileKey: string|null}[]} items - Array of selected dataset items
 */
function showMultipleDatasetAttributes(items) {
  const infoDiv = document.getElementById('info');
  while (infoDiv.firstChild) infoDiv.removeChild(infoDiv.firstChild);
  const heading = document.getElementById('datasetInfoHeading');
  if (!items || items.length === 0) {
    resetInfoPanel();
    hideChart();
    return;
  }

  if (heading) heading.style.display = '';

  const loading = document.createElement('div'); loading.className = 'loading'; loading.textContent = `Loading ${items.length} datasets...`;
  infoDiv.appendChild(loading);

  // Deduplicate so each (path, fileKey) pair is unique
  const normalizedItems = [];
  const seen = new Set();
  for (const item of items) {
    if (item.fileKey && loadedFiles[item.fileKey]) {
      const key = item.path + '|' + item.fileKey;
      if (!seen.has(key)) {
        normalizedItems.push(item);
        seen.add(key);
      }
    } else {
      for (const fk of getEnabledFiles()) {
        const key = item.path + '|' + fk;
        if (!seen.has(key)) {
          normalizedItems.push({ path: item.path, fileKey: fk });
          seen.add(key);
        }
      }
    }
  }

  const frag = document.createDocumentFragment();
  const header = document.createElement('div');
  header.className = 'info-multi-header';
  header.textContent = `📊 ${normalizedItems.length} datasets selected`;
  frag.appendChild(header);

  const makeLabelSection = (label, content, opts = {}) => {
    const section = document.createElement('div'); section.className = 'info-section';
    const lbl = document.createElement('div'); lbl.className = 'info-label'; lbl.textContent = label;
    const val = document.createElement('div'); val.className = 'info-content';
    if (opts.html) { val.innerHTML = opts.html; } else { val.textContent = (content === undefined || content === null) ? '' : String(content); }
    section.appendChild(lbl); section.appendChild(val);
    return section;
  };

  // A time chart needs one series with a /time to draw against; a value that
  // does not vary over time is then drawn flat across it (createMultiDatasetChart).
  let anyTimeSeries = false;
  const combinedHistogramEntries = [];

  // Pre-compute context arrays for buildTraceName
  const allPaths = normalizedItems.map(d => d.path);
  const allFileKeys = normalizedItems.map(d => d.fileKey);

  for (const item of normalizedItems) {
    const { path, fileKey } = item;
    const file = loadedFiles[fileKey];
    if (!file) continue;

    const fileSection = document.createElement('div'); fileSection.className = 'file-data-section';
    fileSection.style.borderLeftColor = 'var(--color-kvot-accent)';

    const h4 = document.createElement('h4');
    h4.textContent = path + ' ';
    const small = document.createElement('span'); small.style.fontWeight = '400'; small.style.fontSize = '11px'; small.style.color = '#888'; small.textContent = `(${fileKey})`;
    h4.appendChild(small);
    fileSection.appendChild(h4);

    try {
      const dataset = FileService.get(file, path);
      if (!dataset) { frag.appendChild(fileSection); continue; }

      const isTimeDep = isTimeDependent(dataset);
      if (isTimeDep && checkDatasetExistsInFile(file, '/time')) anyTimeSeries = true;

      fileSection.appendChild(makeLabelSection('Type', String(dataset.type) + (isTimeDep ? ' ⏱️ (time-dependent)' : '')));

      if (dataset.dtype) fileSection.appendChild(makeLabelSection('Data Type', formatDataType(dataset.dtype)));
      if (dataset.shape && Array.isArray(dataset.shape)) fileSection.appendChild(makeLabelSection('Shape', dataset.shape.length === 0 ? 'Scalar' : dataset.shape.join(', ')));

      // Show Data Preview for a single value: a scalar, or a dataset of one element
      if (dataset.shape && Array.isArray(dataset.shape) && dataset.shape.reduce((n, d) => n * Number(d), 1) === 1) {
        try {
          const val = typeof dataset.value !== 'undefined' ? dataset.value : (typeof dataset.toArray === 'function' ? dataset.toArray() : undefined);
          if (val !== undefined) {
            fileSection.appendChild(makeLabelSection('Data Preview', String(PDFSampler.toNumber(val))));
          }
        } catch (e) { ignoreFailure('makeLabelSection', e); }
      }

      const attrs = getAllAttrs(dataset);

      if (Object.keys(attrs).length > 0) {
        const sec = document.createElement('div'); sec.className = 'info-section';
        const lbl = document.createElement('div'); lbl.className = 'info-label'; lbl.textContent = 'Key Attributes';
        const val = document.createElement('div'); val.className = 'info-content'; val.style.fontSize = '11px';

        let count = 0;
        for (const [k, v] of Object.entries(attrs)) {
          if (count++ >= 5) break;
          const row = document.createElement('div');
          const strong = document.createElement('strong'); strong.textContent = k + ':'; row.appendChild(strong);
          //const txt = document.createTextNode(' ' + (v === undefined || v === null ? '' : String(v)).slice(0, 50) + ((v && String(v).length > 50) ? '...' : ''));
          const txt = document.createTextNode(' ' + (v === undefined || v === null ? '' : String(v)));
          row.appendChild(txt);
          val.appendChild(row);
        }

        sec.appendChild(lbl); sec.appendChild(val); fileSection.appendChild(sec);
      }

      try {
        if (attrs.pdf) {
          const datasetName = path.split('/').pop();
          const entryLabel = buildTraceName(datasetName, path, fileKey, allPaths, allFileKeys);
          const pdfEntries = collectPdfEntries(dataset, attrs, entryLabel, { path, fileKey });
          if (pdfEntries) combinedHistogramEntries.push(...pdfEntries);
        } else if (checkIsProbabilistic(dataset) && !isTimeDep) {
          // no PDF but probabilistic dataset – include raw values in combined entries
          try {
            let rawData = typeof dataset.value !== 'undefined' ? dataset.value : (typeof dataset.toArray === 'function' ? dataset.toArray() : undefined);
            if (rawData !== undefined) {
              const flat = Array.isArray(rawData) ? rawData : Array.from(rawData);
              const datasetName = path.split('/').pop();
              const entryLabel = buildTraceName(datasetName, path, fileKey, allPaths, allFileKeys);
              combinedHistogramEntries.push({ label: entryLabel, samples: flat.map(PDFSampler.toNumber), spec: null, deterministicValue: null });
            }
          } catch (err) {
            kvotWarn('probabilistic collect error:', err);
          }
        } else if (!isTimeDep) {
          // Numbers that are neither -- a vector, a matrix, an array of more
          // dimensions -- are drawn with the others selected: a histogram or
          // a scatter of each, matrices side by side (createPdfHistogram).
          const preview = numericPreviewValues(dataset);
          if (preview) {
            const datasetName = path.split('/').pop();
            const entryLabel = buildTraceName(datasetName, path, fileKey, allPaths, allFileKeys);
            combinedHistogramEntries.push({ label: entryLabel, samples: preview.values, spec: null, deterministicValue: null,
                                            matrix: preview.matrix, pages: preview.pages, vector: true });
          }
        }
      } catch (err) { kvotWarn('PDF collect error:', err); }

      const excelWrap = document.createElement('div'); excelWrap.className = 'info-excel-footer';
      const excelBtn = document.createElement('button');
      excelBtn.className = 'info-btn-excel';
      excelBtn.title = 'Download this dataset to Excel'; excelBtn.textContent = '📊 Download Excel';
      excelBtn.addEventListener('click', () => downloadDatasetAsExcel(path, fileKey));
      excelWrap.appendChild(excelBtn);
      fileSection.appendChild(excelWrap);

    } catch (e) {
      const errDiv = document.createElement('div'); errDiv.className = 'error'; errDiv.textContent = `Error loading dataset: ${e && e.message ? e.message : e}`;
      fileSection.appendChild(errDiv);
    }

    frag.appendChild(fileSection);
  }

  while (infoDiv.firstChild) infoDiv.removeChild(infoDiv.firstChild);
  infoDiv.appendChild(frag);

  if (anyTimeSeries) {
    createMultiDatasetChart(normalizedItems);
  } else if (combinedHistogramEntries.length > 0) {
    // Drawn as one vector -- or one matrix -- is when all of them are; the
    // selection, as what keeps its slice until another is made.
    createPdfHistogram({ type: 'lookup', entries: combinedHistogramEntries, path: 'Multi-selection',
                         key: normalizedItems.map(d => `${d.path}|${d.fileKey}`).join('\n'),
                         vector: combinedHistogramEntries.every(e => e.vector),
                         matrix: combinedHistogramEntries.every(e => e.matrix) });
  } else {
    document.getElementById('plotlyChartContainer').classList.remove('visible');
    currentChartData = null;
  }
}


