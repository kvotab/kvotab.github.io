/* ==========================================================================
   THE INFORMATION PANEL

   What is shown of the selection beside the chart: a dataset's or a group's
   path, type, values and attributes in each file (showNodeAttributes),
   several datasets or several groups selected together, the histogram data
   of a dataset with a `pdf` attribute, and a dataset saved as CSV or as an
   Excel workbook.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/**
 * Generate n random samples from a PDF specification object.
 * Mirrors Python's Distribution(pdf).rnd() from samp_util.py.
 *
 * @param {Object} pdf - PDF spec, e.g. {type:'normal', mean:5, std:1}
 * @param {number} [n=1000] - Number of samples
 * @returns {Float64Array|null} Array of samples, or null if type unknown
 */
function generatePdfSamples(pdf, n = 1000) { return window.PDFSampler.generatePdfSamples(pdf, n); }

/**
 * A lookup table's index as labels, one per point: a list as it is, and
 * text split at its commas -- Kompartment's data files write the times as
 * "0,100,1000", which read as a list of characters was a label per digit.
 *
 * @param {*} indexAttr - The dataset's index attribute
 * @returns {Array}
 */
function pdfIndexLabels(indexAttr) {
  if (indexAttr === undefined || indexAttr === null) return [];
  if (typeof indexAttr === 'string') return indexAttr.includes(',') ? indexAttr.split(',').map(s => s.trim()) : [indexAttr];
  if (Array.isArray(indexAttr)) return indexAttr.map(PDFSampler.toNumber);
  if (indexAttr.length !== undefined) return Array.from(indexAttr, PDFSampler.toNumber);
  return [indexAttr];
}

/**
 * What a dataset with a `pdf` attribute gives a histogram: the samples, the
 * distribution and the deterministic value of each point of a lookup table,
 * or of the one parameter. A pure read: attributes and values in, numbers out
 * (a BigInt narrowed, so that Plotly and the statistics take it).
 *
 * Three forms are read:
 *
 *   a lookup table   `pdf` is a list and `index` names its points; each point
 *                    is one of the two below, or has no distribution and
 *                    gives its one value
 *   a raw spec       the samples are in the dataset -- a column per point of a
 *                    lookup table -- with the deterministic value first where
 *                    include_deterministic says so
 *   a distribution   the samples are drawn from it (generatePdfSamples), and
 *                    the dataset holds the deterministic value
 *
 * The dataset's values are read once. Where they cannot be read, the points
 * drawn from a distribution are still given, without a deterministic value.
 *
 * @param {Object} node  - The dataset
 * @param {Object} attrs - Its attributes, already read
 * @returns {{lookup: boolean, points: {point: (number|null), indexLabel: (string|null),
 *   samples: number[], spec: (Object|null), deterministicValue: (number|null)}[]}|null}
 *   A point per place of a lookup table, or the one parameter (point null);
 *   null where there is nothing to draw.
 */
function readPdfPoints(node, attrs) {
  if (!attrs.pdf) return null;
  try {
    let pdfRaw = attrs.pdf;
    // the integers of a saved random state kept exact (PDFSampler.parsePdf), for the samples of the Python code
    if (typeof pdfRaw === 'string') pdfRaw = PDFSampler.parsePdf(pdfRaw);
    const isLookupTable = Array.isArray(pdfRaw);
    if (isLookupTable ? !attrs.index : !pdfRaw.type) return null;

    let raw;
    try { raw = datasetValues(node); } catch (_) { ignoreFailure('readPdfPoints', _); }
    const toNumber = PDFSampler.toNumber;
    const finite = (x) => (isFinite(x) ? x : null);          // null stays null
    const drawn = (spec) => {
      const samples = generatePdfSamples(spec, 1000);
      if (!samples) kvotWarn('generatePdfSamples returned null for pdf spec', spec);
      return samples ? PDFSampler.normalizeDataArray(samples) : null;
    };

    if (!isLookupTable) {
      const one = (samples, deterministicValue) => (
        { lookup: false, points: [{ point: null, indexLabel: null, samples, spec: pdfRaw, deterministicValue }] });
      if (pdfRaw.type.toLowerCase() === 'raw') {
        if (raw === undefined) return null;
        const flat = PDFSampler.normalizeDataArray(raw);
        const shift = pdfRaw.include_deterministic ? 1 : 0;
        return one(flat.slice(shift), shift && flat.length > 0 ? flat[0] : null);
      }
      const samples = drawn(pdfRaw);
      if (!samples) return null;
      let det = null;
      if (typeof raw === 'number') det = raw;
      else if (raw && raw.length > 0) det = Number(raw[0]);
      return one(samples, finite(det));
    }

    const indexLabels = pdfIndexLabels(attrs.index);
    const nCols = pdfRaw.length;
    let flat = null;
    try {
      if (raw !== undefined) flat = Array.isArray(raw) ? raw : Array.from(raw);
    } catch (_) { ignoreFailure('readPdfPoints', _); }
    const points = [];
    for (let i = 0; i < nCols; i++) {
      const spec = pdfRaw[i];
      const head = { point: i, indexLabel: String(indexLabels[i] ?? i) };
      if (!spec) {
        // no distribution at this point: its one value
        if (flat) points.push({ ...head, samples: [toNumber(flat[i])], spec: null, deterministicValue: null });
      } else if (spec.type && spec.type.toLowerCase() === 'raw') {
        // the point's column of the dataset
        if (!flat) continue;
        const nRows = Math.floor(flat.length / nCols);
        const shift = spec.include_deterministic ? 1 : 0;
        const samples = [];
        for (let r = shift; r < nRows; r++) samples.push(toNumber(flat[r * nCols + i]));
        points.push({ ...head, samples, spec, deterministicValue: shift && nRows > 0 ? toNumber(flat[i]) : null });
      } else {
        const samples = drawn(spec);
        if (samples) {
          points.push({ ...head, samples, spec,
                        deterministicValue: finite(flat && flat.length >= nCols ? Number(flat[i]) : null) });
        }
      }
    }
    return points.length > 0 ? { lookup: true, points } : null;
  } catch (e) {
    kvotWarn('PDF collect error:', e);
  }
  return null;
}

/**
 * The histogram data of a dataset selected with others: an entry per point
 * (readPdfPoints), each under the dataset's label -- with the point's, for a
 * lookup table.
 *
 * @param {Object} node  - The dataset
 * @param {Object} attrs - Its attributes, already read
 * @param {string} label - The dataset's label among those selected
 * @param {{path: string, fileKey: (string|null)}} [source] - Where the dataset
 *   is; each entry keeps it (with its point of a lookup table), so that the
 *   values shown can be found again (rb-smui.js sends them)
 * @returns {Array|null}
 */
function collectPdfEntries(node, attrs, label, source = null) {
  const read = readPdfPoints(node, attrs);
  if (!read) return null;
  return read.points.map(p => ({
    label: read.lookup ? label + ' – ' + p.indexLabel : label,
    samples: p.samples, spec: p.spec, deterministicValue: p.deterministicValue,
    source: source ? { ...source, point: p.point } : undefined,
  }));
}

/**
 * The histogram data of a dataset shown by itself, for one file: a lookup
 * table as { type: 'lookup', entries, path } with an entry per point, one
 * parameter as { type: 'single', samples, spec, … } (readPdfPoints). Each
 * keeps where its values are (source; stampPdfFile adds the file).
 *
 * @param {Object} attrs - The dataset's attributes, already read
 * @param {Object} node - The dataset
 * @param {string} path - Its path, carried into the returned data
 * @returns {Object|null} Null where there is nothing to draw
 */
function collectPdfSpecData(attrs, node, path) {
  const read = readPdfPoints(node, attrs);
  if (!read) return null;
  if (!read.lookup) {
    const { samples, spec, deterministicValue } = read.points[0];
    return { type: 'single', samples, spec, path, deterministicValue, source: { path } };
  }
  const entries = read.points.map(p => ({
    label: p.indexLabel, samples: p.samples, spec: p.spec, deterministicValue: p.deterministicValue,
    source: { path, point: p.point },
  }));
  return { type: 'lookup', entries, path };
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

/**
 * Reset info panel to default message
 */
function resetInfoPanel() {
  const info = document.getElementById('info');
  if (info) {
    info.innerHTML = INFO_PANEL_DEFAULT_MESSAGE;
  }
  const heading = document.getElementById('datasetInfoHeading');
  if (heading) heading.style.display = 'none';
}

/**
 * The panel's heading, shown and saying what the panel is about: a dataset,
 * a group, or several of either.
 *
 * @param {string} text
 */
function showInfoHeading(text) {
  const heading = document.getElementById('datasetInfoHeading');
  if (!heading) return;
  heading.style.display = '';
  // The heading's words are its first text; the button after them stays.
  const words = heading.firstChild;
  if (words && words.nodeType === Node.TEXT_NODE) words.nodeValue = text + ' ';
  else heading.insertBefore(document.createTextNode(text + ' '), words);
}

/**
 * A labelled part of the panel: the label over its content, which is text
 * (everything shown comes from a file, so it is set as text, never markup)
 * or an element built for it.
 *
 * @param {string} labelText
 * @param {*} content - Text, or a Node
 * @param {string} [extraClass]
 * @returns {HTMLElement}
 */
function infoSection(labelText, content, extraClass) {
  const section = document.createElement('div'); section.className = 'info-section' + (extraClass ? ' ' + extraClass : '');
  const lbl = document.createElement('div'); lbl.className = 'info-label'; lbl.textContent = labelText;
  const val = document.createElement('div'); val.className = 'info-content';
  if (content instanceof Node) val.appendChild(content); else val.textContent = (content === null || content === undefined) ? '' : String(content);
  section.appendChild(lbl); section.appendChild(val);
  return section;
}

/**
 * What a node is, in one line: its type, a dataset's data type and shape,
 * each under its label and none in a box of its own.
 *
 * @param {Object} node
 * @param {Object} [o]
 * @param {string} [o.type] - The type as said, where it is more than the node's
 * @param {boolean} [o.isGroup]
 * @returns {HTMLElement}
 */
function infoFacts(node, { type = String(node.type), isGroup = false } = {}) {
  const row = document.createElement('div');
  row.className = 'rb-facts';
  row.appendChild(infoSection('Type', type));
  if (!isGroup && node.dtype) row.appendChild(infoSection('Data Type', formatDataType(node.dtype, node.metadata, true)));
  if (Array.isArray(node.shape)) row.appendChild(infoSection('Shape', node.shape.length === 0 ? 'Scalar' : node.shape.join(' × ')));
  else if (!isGroup && node.dtype && node.shape === null) row.appendChild(infoSection('Shape', 'Empty: no values'));
  return row;
}

/**
 * What is said of an object that is neither a group nor a dataset, in the
 * place of their facts: a link that leads nowhere or out of the file, or
 * what HDF5 cannot open.
 *
 * @param {Object} node
 * @param {Object|null} linkInfo - getLinkInfo's
 * @returns {HTMLElement[]|null} Null for a group or a dataset
 */
function infoOfOtherKind(node, linkInfo) {
  if (linkInfo && linkInfo.type === 'broken') {
    const lost = document.createElement('span');
    lost.style.color = 'var(--color-kvot-accent)';
    lost.textContent = '(target not found)';
    const target = document.createElement('div');
    target.append(`${linkInfo.target || '?'} `, lost);
    return [infoSection('Type', 'Broken Soft Link'), infoSection('🔗 Link Target', target, 'link-info broken')];
  }
  if (node.type === 'ExternalLink') {
    return [infoSection('Type', 'External Link'), infoSection('🔗 External File', node.filename || '?', 'link-info external'),
            infoSection('🔗 External Path', node.obj_path || '?', 'link-info external')];
  }
  if (node.type === 'Damaged') {
    return [infoSection('Type', 'Not known: it cannot be read'),
            infoSection('Damaged', `${unreadText('It cannot be opened', node)} What the file holds elsewhere is read as it should be.`, 'link-info broken rb-prose')];
  }
  return null;
}

/**
 * Of a file that says it ends before it does (raiseHdf5End), in the panel of
 * its root: what that means, and a copy of it put right to save.
 *
 * @param {{said: number, size: number, copy: (function(): Blob)|null}} past
 * @param {string} fileKey
 * @returns {HTMLElement}
 */
function infoReadPastEnd({ said, size, copy }, fileKey) {
  const text = document.createElement('div');
  text.textContent = `It says that it ends after ${kvotFormatBytes(said)}, and is ${kvotFormatBytes(size)} long. A program that was stopped before `
    + 'it had closed the file leaves one like this, and so do two that write in it at once. What lies beyond that end is read here all the same, '
    + 'though what was being written just then may be incomplete; MATLAB, h5py and other programs take it for damaged.';
  const section = infoSection('It ends later than it says', text, 'link-info broken rb-prose');
  if (copy) {
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'info-btn-csv rb-save-mended';
    save.textContent = 'Save a mended copy';
    save.title = 'The same file, with its end where it is: other programs read all of it';
    save.addEventListener('click', () => saveFileAs(copy(), fileKey));
    section.querySelector('.info-content').appendChild(save);
  }
  return section;
}

/** A node's attributes as a part of the panel, or a word of why they cannot be read; null where it has none. */
function attributesSection(node, attrs) {
  if (Object.keys(attrs).length) return buildAttributesTable(attrs);
  const why = unreadAttributes(node);
  return why ? infoSection('Attributes', unreadText('They cannot be read', `HDF5: ${why}`), 'link-info broken rb-prose') : null;
}

/** The heading of one item of several selected: its path, and its file after it. */
function infoPathHeading(path, fileKey) {
  const h4 = document.createElement('h4');
  h4.textContent = path + ' ';
  const small = document.createElement('span'); small.className = 'info-path-file'; small.textContent = `(${fileKey})`;
  h4.appendChild(small);
  return h4;
}

/** The foot of a dataset's part of the panel: its Download Excel button. */
function infoExcelFooter(path, fileKey) {
  const excelWrap = document.createElement('div'); excelWrap.className = 'info-excel-footer';
  const excelBtn = document.createElement('button'); excelBtn.className = 'info-btn-excel';
  excelBtn.title = 'Download this dataset to Excel';
  excelBtn.textContent = '📊 Download Excel';
  excelBtn.addEventListener('click', () => downloadDatasetAsExcel(path, fileKey));
  excelWrap.appendChild(excelBtn);
  return excelWrap;
}

/**
 * Display node attributes and information for a selected path
 * Shows data preview, attributes table, and triggers chart if time-dependent
 * @param {string} path - HDF5 path to the node
 * @param {boolean} isGroup - Whether the node is a group (vs dataset)
 */
async function showNodeAttributes(path, isGroup = false) {
  const infoDiv = document.getElementById('info');
  // Make panel visible and show loading immediately
  infoDiv.style.display = '';
  showInfoHeading(isGroup ? 'Group Information' : 'Dataset Information');
  while (infoDiv.firstChild) infoDiv.removeChild(infoDiv.firstChild);
  const loadingNode = document.createElement('div'); loadingNode.className = 'loading'; loadingNode.textContent = 'Loading...';
  infoDiv.appendChild(loadingNode);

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

      const otherKind = infoOfOtherKind(node, linkInfo);
      if (otherKind) {
        fileSection.append(buildPathSection(path, fileKey), ...otherKind);
        contentFrag.appendChild(fileSection);
        continue;
      }

      if (isFirstFile) {
        fileSection.appendChild(buildPathSection(path, fileKey));
        if (linkInfo && linkInfo.type === 'soft') fileSection.appendChild(infoSection('🔗 Soft Link', `Target: ${linkInfo.target}`, 'link-info soft'));
        fileSection.appendChild(infoFacts(node, { isGroup }));
      }
      const past = path === '/' && _readPastEnd.get(file);
      if (past) fileSection.appendChild(infoReadPastEnd(past, fileKey));

      if (!isGroup) {
        if (isTimeDependent(node)) hasTimeDependentData = true;
        try {
          const data = datasetValues(node);
          if (data !== undefined && data !== null) {
            // One value is a line of text; more are a table to scroll
            // through, with every value in it (rb-values.js).
            const single = !(typeof data === 'object' && data.length !== undefined);
            if (single || data.length === 1) {
              fileSection.appendChild(infoSection('Data Preview', singleValueText(node, single ? data : data[0])));
            } else if (data.length === 0) {
              fileSection.appendChild(infoSection('Values', 'None: one of its dimensions is 0.'));
            } else {
              fileSection.appendChild(buildValuesSection(node, data, path, fileKey));
            }
          }
        } catch (e) {
          kvotWarn('Could not read data:', e && e.message ? e.message : e);
          fileSection.appendChild(infoSection('Values', unreadText('They cannot be read', e), 'link-info broken rb-prose'));
        }
      }

      const attrs = getAllAttrs(node);
      const attributes = attributesSection(node, attrs);
      if (attributes) fileSection.appendChild(attributes);

      // A group: what it holds, each name a way on to it
      if (isGroup && nodeType === 'Group') {
        const contents = buildContentsSection(node, path, fileKey);
        if (contents) fileSection.appendChild(contents);
      }

      if (!isGroup && attrs.pdf) {
        const filePdfData = collectPdfSpecData(attrs, node, path);
        if (filePdfData) pdfHistogramByFile.push({ fileKey, data: stampPdfFile(filePdfData, fileKey) });
      }

      // if still no histogram data for this file, and dataset was marked probabilistic without time-dependent
      if (!isGroup && !pdfHistogramByFile.some(e => e.fileKey === fileKey) && checkIsProbabilistic(node) && !hasTimeDependentData) {
        try {
          const rawData = datasetValues(node);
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

      if (!isGroup) fileSection.appendChild(infoExcelFooter(path, fileKey));

      contentFrag.appendChild(fileSection);
    }

    while (infoDiv.firstChild) infoDiv.removeChild(infoDiv.firstChild);
    if (contentFrag.childNodes.length > 0) infoDiv.appendChild(contentFrag);
    else { const noData = document.createElement('div'); noData.className = 'info-none'; noData.textContent = 'No data available for this path'; infoDiv.appendChild(noData); }

    // Where each's values are: what else is in that file can be what they are drawn against (rb-chart-against.js)
    for (const { fileKey, data } of pdfHistogramByFile) {
      for (const item of [data, ...(data.entries || [])]) item.from = { fileKey, path };
    }

    // Merge per-file PDF histogram data into a single structure
    let pdfHistogramData = null;
    if (pdfHistogramByFile.length === 1) {
      pdfHistogramData = pdfHistogramByFile[0].data;
    } else if (pdfHistogramByFile.length > 1) {
      // Multiple files — combine into a lookup-type structure with file-labelled entries
      const allMergeFileKeys = pdfHistogramByFile.map(e => e.fileKey);
      const mergedEntries = [];
      for (const item of pdfHistogramByFile) {
        const fileSuffix = ` (${fileTag(item.fileKey, allMergeFileKeys)})`;
        if (item.data.type === 'single') {
          const nodeName = item.data.path ? item.data.path.split('/').pop() : '';
          const specSuffix = item.data.spec ? ' (' + PDFSampler.pdfLabel(item.data.spec) + ')' : '';
          const label = (nodeName || 'raw') + specSuffix + fileSuffix;
          mergedEntries.push({ label, samples: item.data.samples, spec: item.data.spec, deterministicValue: item.data.deterministicValue,
                               source: item.data.source, from: item.data.from, matrix: item.data.matrix || null, pages: item.data.pages || null });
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
    else showNoChart();
  } catch (e) {
    while (infoDiv.firstChild) infoDiv.removeChild(infoDiv.firstChild);
    const errDiv = document.createElement('div'); errDiv.className = 'error'; errDiv.textContent = `Error: ${e && e.message ? e.message : 'unknown'}`;
    infoDiv.appendChild(errDiv);
    console.error(e);
  }
}

/**
 * A dataset's `index` attribute as a row of column headings, or null where
 * it names none. Names kept as a string are read as for a lookup table's
 * points (pdfIndexLabels): one name, or several between commas, where
 * Array.from would have made a heading of each letter. An empty list or
 * string is none: taken as headings, an empty list made a grid of no
 * columns, and of Infinity rows, which the Excel data sheet never finished.
 */
function indexHeaderRow(node) {
  try {
    const indexValue = getAttr(node, 'index');
    let names = null;
    if (typeof indexValue === 'string') names = indexValue.trim() ? pdfIndexLabels(indexValue) : null;
    else if (Array.isArray(indexValue)) names = indexValue;
    else if (indexValue && indexValue.length !== undefined) names = Array.from(indexValue);
    return names && names.length > 0 ? names : null;
  } catch (e) {
    kvotWarn('Could not read index attribute:', e);
  }
  return null;
}

/**
 * Download dataset data as CSV file: a column for a vector, rows and columns
 * for a matrix, under the `index` attribute's headings where they fit. A
 * series has the time of each row before its values, and a compound a column
 * for each member, as the table on the page has them (valuesGrid).
 *
 * @param {Object} node - HDF5 dataset node
 * @param {Array} fullData - Full data array
 * @param {string} path - Dataset path
 * @param {string} fileKey - File name
 */
function downloadDatasetAsCSV(node, fullData, path, fileKey) {
  const headerRow = indexHeaderRow(node);
  const shape = node.shape || [];
  const lines = [];
  const headings = () => lines.push(headerRow.map(h => escapeCSV(h)).join(','));
  const column = () => fullData.forEach(value => lines.push(escapeCSV(value)));
  const grid = (numRows, numCols) => {
    for (let i = 0; i < numRows; i++) {
      const row = [];
      for (let j = 0; j < numCols; j++) row.push(escapeCSV(fullData[i * numCols + j]));
      lines.push(row.join(','));
    }
  };

  const table = valuesGrid(node, fullData, loadedFiles[fileKey]);
  if ((table.time && table.slices === 1) || table.nested) {
    const row = (first, cells) => lines.push((table.time ? [first, ...cells] : cells).map(escapeCSV).join(','));
    row(table.time && table.time.label, table.headings);
    for (let i = 0; i < table.rows; i++) {
      row(table.time && table.time.values[i], Array.from({ length: table.cols }, (_, j) => table.cell(i, j, 0)));
    }
  } else if (shape.length === 1) {
    if (headerRow && headerRow.length === 1) headings();
    column();
  } else if (shape.length === 2) {
    if (headerRow && headerRow.length === shape[1]) headings();
    grid(shape[0], shape[1]);
  } else if (shape.length === 0) {
    // A scalar, or values without a shape: the index says how many columns
    if (headerRow && headerRow.length > 0) headings();
    if (headerRow && headerRow.length > 1) grid(Math.floor(fullData.length / headerRow.length), headerRow.length);
    else column();
  } else {
    // More dimensions: rows of the last one
    kvotWarn('Multi-dimensional array, flattening to 2D');
    if (headerRow) headings();
    const lastDim = shape[shape.length - 1];
    grid(Math.floor(fullData.length / lastDim), lastDim);
  }

  const safePath = path.replace(/[^a-zA-Z0-9]/g, '_');
  const safeFileName = fileKey.replace(/\.[^/.]+$/, '');
  saveFileAs(new Blob([lines.map(line => line + '\n').join('')], { type: 'text/csv;charset=utf-8;' }),
             `${safeFileName}${safePath}_data.csv`);
}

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
  writeCell(xlsx, 0, 0, 'Dataset Information', titleFormat, 'Information');
  writeCell(xlsx, 2, 0, 'Property', headerFormat, 'Information');
  writeCell(xlsx, 2, 1, 'Value', headerFormat, 'Information');
  xlsx.setColumn(0, 0, 20, null, {}, 'Information');
  xlsx.setColumn(1, 1, 50, null, {}, 'Information');
  
  let row = 3;
  writeCell(xlsx, row, 0, 'File', labelFormat, 'Information');
  writeCell(xlsx, row, 1, fileKey, valueFormat, 'Information');
  row++;
  
  writeCell(xlsx, row, 0, 'Path', labelFormat, 'Information');
  writeCell(xlsx, row, 1, path, valueFormat, 'Information');
  row++;
  
  writeCell(xlsx, row, 0, 'Type', labelFormat, 'Information');
  writeCell(xlsx, row, 1, String(node.type), valueFormat, 'Information');
  row++;
  
  if (!isGroup && node.dtype) {
    writeCell(xlsx, row, 0, 'Data Type', labelFormat, 'Information');
    writeCell(xlsx, row, 1, formatDataType(node.dtype, node.metadata, true), valueFormat, 'Information');
    row++;
  }
  
  if (node.shape && Array.isArray(node.shape)) {
    writeCell(xlsx, row, 0, 'Shape', labelFormat, 'Information');
    writeCell(xlsx, row, 1, node.shape.join(' × '), valueFormat, 'Information');
    row++;
  }
  
  writeCell(xlsx, row, 0, 'Export Date', labelFormat, 'Information');
  writeCell(xlsx, row, 1, new Date().toISOString(), valueFormat, 'Information');
}


/**
 * The Attributes sheet: every attribute on the node, as the text the panel
 * shows for it (attributeText) - a spreadsheet cell holds text, not a
 * structure.
 *
 * @param {Object} xlsx - the workbook
 * @param {Object} fmt - from makeDatasetExcelFormats
 * @param {Object} node - the HDF5 node
 * @returns {void}
 */
function writeDatasetAttributesSheet(xlsx, fmt, node) {
  const { headerFormat, labelFormat, valueFormat, titleFormat } = fmt;
  const attrs = getAllAttrs(node);
  
  writeCell(xlsx, 0, 0, 'Attributes', titleFormat, 'Attributes');
  writeCell(xlsx, 2, 0, 'Name', headerFormat, 'Attributes');
  writeCell(xlsx, 2, 1, 'Value', headerFormat, 'Attributes');
  xlsx.setColumn(0, 0, 25, null, {}, 'Attributes');
  xlsx.setColumn(1, 1, 60, null, {}, 'Attributes');
  
  let row = 3;
  for (const [key, value] of Object.entries(attrs)) {
    writeCell(xlsx, row, 0, key, labelFormat, 'Attributes');
    writeCell(xlsx, row, 1, attributeText(value), valueFormat, 'Attributes');
    row++;
  }
  
  if (Object.keys(attrs).length === 0) {
    writeCell(xlsx, 3, 0, '(No attributes)', valueFormat, 'Attributes');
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
  if (isGroup) return;
  const { headerFormat, titleFormat } = fmt;
  let data;
  try {
    data = datasetValues(node);
  } catch (e) {
    kvotWarn('Could not read data:', e);
    writeCell(xlsx, 0, 0, 'Data', titleFormat, 'Data');
    writeCell(xlsx, 1, 0, unreadText('They cannot be read', e), null, 'Data');
  }
  if (data === undefined) return;

  let fullData;
  if (Array.isArray(data)) {
    fullData = data;
  } else if (data && typeof data === 'object' && data.length !== undefined) {
    fullData = Array.from(data);
  } else {
    fullData = [data];
  }

  writeCell(xlsx, 0, 0, 'Data', titleFormat, 'Data');

  const headerRow = indexHeaderRow(node);

  // Try to get time data for time-series datasets
  let timeData = null;
  let timeUnit = '';
  try {
    timeData = getTimeData(file, node.path);
    timeUnit = getTimeUnit(file, node.path);
  } catch (e) {
    kvotWarn('Could not read time data:', e);
  }

  // The grid the values are written as, its headings and its columns' width
  const shape = node.shape || [];
  const numbered = (n) => Array.from({ length: n }, (_, j) => `Col ${j + 1}`);
  let numRows, numCols, headings, width;
  if (shape.length <= 1) {
    // a column
    numRows = fullData.length; numCols = 1; width = 15;
    headings = [headerRow && headerRow.length === 1 ? headerRow[0] : 'Value'];
  } else if (shape.length === 2) {
    numRows = shape[0]; numCols = shape[1]; width = 12;
    headings = headerRow && headerRow.length === numCols ? headerRow.map(String) : numbered(numCols);
  } else {
    // more dimensions: as many columns as the index names, or the last dimension
    numCols = headerRow ? headerRow.length : (shape[shape.length - 1] || 1);
    numRows = Math.floor(fullData.length / numCols); width = 12;
    headings = headerRow ? headerRow.map(String) : numbered(numCols);
  }

  // With the time beside it where there is a time point for each row
  const hasTimeColumn = timeData && timeData.length === numRows;
  const colOffset = hasTimeColumn ? 1 : 0;
  if (hasTimeColumn) writeCell(xlsx, 2, 0, timeUnit ? `Time (${timeUnit})` : 'Time', headerFormat, 'Data');
  headings.forEach((text, j) => writeCell(xlsx, 2, j + colOffset, text, headerFormat, 'Data'));

  for (let i = 0; i < numRows; i++) {
    if (hasTimeColumn) writeCell(xlsx, 3 + i, 0, timeData[i], null, 'Data');
    for (let j = 0; j < numCols; j++) {
      const idx = i * numCols + j;
      if (idx >= fullData.length) continue;
      const val = fullData[idx];
      writeCell(xlsx, 3 + i, j + colOffset, typeof val === 'number' ? val : String(val), null, 'Data');
    }
  }

  if (hasTimeColumn) xlsx.setColumn(0, 0, 15, null, {}, 'Data');
  for (let j = 0; j < numCols; j++) xlsx.setColumn(j + colOffset, j + colOffset, width, null, {}, 'Data');
}

/**
 * Download selected dataset information, attributes, and data as Excel file
 * Uses xlsxwrite.js library
 */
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
    
    saveFileAs(await xlsx.save(), `${safeFileName}${safePath}.xlsx`);
  } catch (e) {
    reportFailure('exportDatasetToExcel', e, { userMessage: 'The Excel file could not be created' });
  }
}

/**
 * An attribute's value as the text shown for it, in the panel's table and in
 * a workbook's cell: a list joined, a typed array cut at ten values, an
 * object as JSON, a whole number of 64 bits with all its digits.
 */
function attributeText(value) {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return `[${value.join(', ')}]`;
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'object') {
    if (value.length !== undefined) return `[${Array.from(value).slice(0, 10).join(', ')}${value.length > 10 ? '...' : ''}]`;
    return JSON.stringify(value, PDFSampler.jsonReplacer);
  }
  return String(value);
}

/**
 * Build HTML table for node attributes
 * @param {Object} attrs - Attributes object
 * @returns {HTMLElement} Element containing the attributes table (DOM)
 */
function buildAttributesTable(attrs) {
  const jsonReplacer = PDFSampler.jsonReplacer;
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
    const displayValue = attributeText(value);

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
  showInfoHeading('Group Information');

  const frag = document.createDocumentFragment();
  const header = document.createElement('div');
  header.className = 'info-multi-header';
  header.textContent = `📊 ${items.length} groups selected`;
  frag.appendChild(header);

  for (const item of items) {
    const files = item.fileKey ? [item.fileKey] : getEnabledFiles();
    for (const fileKey of files) {
      const file = loadedFiles[fileKey];
      if (!file || !checkDatasetExistsInFile(file, item.path)) continue;
      const group = FileService.get(file, item.path);
      if (!group) continue;

      const section = document.createElement('div'); section.className = 'file-data-section';
      section.style.borderLeftColor = 'var(--color-kvot-accent)';
      section.appendChild(infoPathHeading(item.path, fileKey));
      const otherKind = infoOfOtherKind(group, null);
      if (otherKind) {
        section.append(...otherKind);
        frag.appendChild(section);
        continue;
      }

      let members = [];
      try { members = (FileService.keys(group) || []).filter(isVisibleGroupEndpoint); } catch (e) { ignoreFailure('showMultipleGroupAttributes', e); }
      section.appendChild(infoSection('Members', `${members.length}: ${members.slice(0, 8).join(', ')}${members.length > 8 ? ', …' : ''}`));

      const attrs = getAllAttrs(group);
      const shown = Object.entries(attrs).slice(0, 5);
      if (shown.length) {
        section.appendChild(infoSection('Key Attributes', shown.map(([k, v]) => `${k}: ${v === undefined || v === null ? '' : String(v)}`).join('\n')));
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
  if (!items || items.length === 0) {
    resetInfoPanel();
    hideChart();
    return;
  }

  showInfoHeading('Dataset Information');

  const loading = document.createElement('div'); loading.className = 'loading'; loading.textContent = `Loading ${items.length} datasets...`;
  infoDiv.appendChild(loading);

  // Each dataset in each of its files, once
  const normalizedItems = selectionPerFile(items);

  const frag = document.createDocumentFragment();
  const header = document.createElement('div');
  header.className = 'info-multi-header';
  header.textContent = `📊 ${normalizedItems.length} datasets selected`;
  frag.appendChild(header);

  // A time chart needs one series with time points to draw against (timePathFor);
  // a value that does not vary over time is then drawn flat across it (createMultiDatasetChart).
  let anyTimeSeries = false;
  const combinedHistogramEntries = [];
  const notOverTime = [];   // the parts of the panel of those that are neither

  // Pre-compute context arrays for buildTraceName
  const allPaths = normalizedItems.map(d => d.path);
  const allFileKeys = normalizedItems.map(d => d.fileKey);

  for (const item of normalizedItems) {
    const { path, fileKey } = item;
    const file = loadedFiles[fileKey];
    if (!file) continue;

    const fileSection = document.createElement('div'); fileSection.className = 'file-data-section';
    fileSection.style.borderLeftColor = 'var(--color-kvot-accent)';

    fileSection.appendChild(infoPathHeading(path, fileKey));

    try {
      const dataset = FileService.get(file, path);
      if (!dataset) { frag.appendChild(fileSection); continue; }
      const otherKind = infoOfOtherKind(dataset, getLinkInfo(file, path, dataset));
      if (otherKind) {
        fileSection.append(...otherKind);
        frag.appendChild(fileSection);
        continue;
      }

      const isTimeDep = isTimeDependent(dataset);
      if (isTimeDep && checkDatasetExistsInFile(file, timePathFor(file, path))) anyTimeSeries = true;

      fileSection.appendChild(infoFacts(dataset, { type: String(dataset.type) + (isTimeDep ? ' ⏱️ (time-dependent)' : '') }));
      if (!isTimeDep && !constantValuesOf(dataset, getRootNIter(file))) notOverTime.push(fileSection);

      // Show Data Preview for a single value: a scalar, or a dataset of one element
      if (dataset.shape && Array.isArray(dataset.shape) && dataset.shape.reduce((n, d) => n * Number(d), 1) === 1) {
        try {
          const val = datasetValues(dataset);
          if (val !== undefined && val !== null) {
            const one = typeof val === 'object' && val.length !== undefined ? val[0] : val;
            fileSection.appendChild(infoSection('Data Preview', singleValueText(dataset, one)));
          }
        } catch (e) { ignoreFailure('showMultipleDatasetAttributes', e); }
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
          const txt = document.createTextNode(' ' + (v === undefined || v === null ? '' : String(v)));
          row.appendChild(txt);
          val.appendChild(row);
        }

        sec.appendChild(lbl); sec.appendChild(val); fileSection.appendChild(sec);
      }

      try {
        // What the dataset is called among those selected, where it is drawn by its values
        const entryLabel = () => buildTraceName(path.split('/').pop(), path, fileKey, allPaths, allFileKeys);
        if (attrs.pdf) {
          const pdfEntries = collectPdfEntries(dataset, attrs, entryLabel(), { path, fileKey });
          if (pdfEntries) combinedHistogramEntries.push(...pdfEntries.map(e => ({ ...e, from: { fileKey, path } })));
        } else if (checkIsProbabilistic(dataset) && !isTimeDep) {
          // no PDF but probabilistic dataset – include raw values in combined entries
          try {
            const rawData = datasetValues(dataset);
            if (rawData !== undefined) {
              const flat = Array.isArray(rawData) ? rawData : Array.from(rawData);
              combinedHistogramEntries.push({ label: entryLabel(), samples: flat.map(PDFSampler.toNumber), spec: null, deterministicValue: null, from: { fileKey, path } });
            }
          } catch (err) {
            kvotWarn('probabilistic collect error:', err);
          }
        } else if (!isTimeDep) {
          // Numbers that are neither -- a vector, a matrix, an array of more
          // dimensions -- are drawn with the others selected: a histogram or
          // a scatter of each, matrices side by side (createPdfHistogram).
          const preview = numericPreviewValues(dataset, (e) => {
            fileSection.appendChild(infoSection('Values', `${unreadText('They cannot be read', e)} Not in the chart.`, 'link-info broken rb-prose'));
          });
          if (preview) {
            combinedHistogramEntries.push({ label: entryLabel(), samples: preview.values, spec: null, deterministicValue: null,
                                            matrix: preview.matrix, pages: preview.pages, vector: true, from: { fileKey, path } });
          }
        }
      } catch (err) { kvotWarn('PDF collect error:', err); }

      fileSection.appendChild(infoExcelFooter(path, fileKey));

    } catch (e) {
      const errDiv = document.createElement('div'); errDiv.className = 'error'; errDiv.textContent = `Error loading dataset: ${e && e.message ? e.message : e}`;
      fileSection.appendChild(errDiv);
    }

    frag.appendChild(fileSection);
  }

  if (anyTimeSeries && notOverTime.length) {
    // Said, not left to be missed in the chart
    header.textContent += `, ${notOverTime.length} of them not in the chart`;
    for (const section of notOverTime) {
      const note = document.createElement('p');
      note.className = 'rb-not-drawn';
      note.textContent = 'Not in the chart: its file does not mark it as a series over time (time_dependent). '
        + 'Selected without those that are, it is drawn by its values, and Line draws them against the time points.';
      section.insertBefore(note, section.children[1] || null);
    }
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
    showNoChart();
  }
}


