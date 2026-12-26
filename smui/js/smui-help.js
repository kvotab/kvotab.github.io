/* ==========================================================================
   SMUI.HTML: THE HELP TAB AND THE (i) TOPICS OF THE FRAME

   Platforms bring their own topics (platform.topics); these are the ones
   of the page itself: the panels, the dialogs of the Rows and Cols menus,
   the engine. The Help tab lists every registered platform with the
   statsmodels functions behind it.
   ========================================================================== */
(function (root) {
  'use strict';
  const SM = root.SM || (root.SM = {});
  const { el } = SM.util;

  const topics = {
    'panel:table': {
      kicker: 'Panel', title: 'Table',
      lead: 'The open tables, and where the current one came from. Each table has its own tab; reports belong to the table they were launched from.',
      sections: [
        { heading: 'The red triangle', text: 'Rename the table, edit its notes, save it as this page\'s JSON (keeps modeling types, value orders, formulas and row states) or export CSV or Excel.' },
        { heading: 'Read the File Again…', text: 'For a table that came from a text file, a workbook or a saved web page: the file as it is now, read into the same table, with every choice of how (the separator, the line of the names, the decimal mark, the order of dates). For a file that was read wrongly, and for one that has grown since.' },
        { heading: 'Scripts', text: 'The table\'s scripts, as JMP keeps them with a data table: a report saved with Save ▾ > Save Script to Data Table, or the model a DOE design comes with. A click runs one (a report opens, or a launch dialog filled in); right click for Run Script, Rename… and Delete. They are saved with the table and in projects.' },
      ],
      more: { label: 'Data tables', id: 'help-tables' },
    },
    'panel:columns': {
      kicker: 'Panel', title: 'Columns',
      lead: 'Every column with its modeling type, which decides how an analysis treats it.',
      sections: [
        { heading: 'Modeling types', choices: [['Continuous (blue triangle)', 'Numbers on a scale: means, regression, histograms.'], ['Ordinal (green bars)', 'Ordered categories: levels in value order; an ordinal response gets an ordinal logistic fit.'], ['Nominal (red bars)', 'Unordered categories: frequencies, contingency tables, dummy coding in models.']] },
        { heading: 'Using the list', list: ['Click the icon to change the modeling type.', 'Click a name to select the column (shift and ctrl/⌘ add); a launch dialog starts with the selected columns in its first role.', 'Drag names to reorder the columns: they go above or below the name under the pointer, where the line shows, and the selected columns go together.', 'Double click for Column Info; right click for the column menu.', 'By the keyboard: the arrows go from column to column (with shift for several, with ctrl/⌘ without selecting, and Space selects), alt with the up or the down arrow moves the selected columns, Enter opens Column Info.', 'After a name, Y, X, W (Weight) or F (Freq) is the role Cols > Preselect Role gave it, and * says it has column properties (Value Labels, Missing Value Codes, a Profit Matrix, Spec Limits, a value order): click the * for Column Info.'] },
      ],
      more: { label: 'Modeling types', id: 'help-types' },
    },
    'grid:cells': {
      kicker: 'The grid', title: 'Working with the cells',
      lead: 'The data grid takes the mouse and the keys as a spreadsheet does. **Edit > Undo** takes back whatever is done to its cells.',
      sections: [
        { heading: 'Select', list: [
          'Drag over the cells, or click one and shift+click another, for a block of cells; the arrow keys with shift do the same. The line above the grid then says how large the block is and what its numbers come to: N, mean, sum, min and max.',
          'Click a row\'s number or a column\'s heading for all of it: drag over several, shift+click for all between, ctrl/⌘+click for one more. The line above the grid sums the selected columns up too.',
        ] },
        { heading: 'Edit', list: [
          'Type to replace a cell, or double click it (or press Enter or F2) to change what it holds. Enter goes on downwards and Tab to the right; Escape leaves the cell as it was. With a block selected, ctrl/⌘+Enter puts what you typed in all of its cells.',
          'Numbers take a decimal point or a comma, digits in threes (1 234,5), a percent sign, dates as 2025-12-31, and times as 08:30 or 08:30:15. A text that is no number does not go into a column of numbers: the cell stays as it was. A column with nothing in it becomes what is typed there first: text, a date, a time, a percentage.',
          'The line with a **+** under the last row is a new row. Type in it, and the row is added.',
        ] },
        { heading: 'Copy and paste', list: [
          'ctrl/⌘+C, X and V copy, cut and paste, to and from a spreadsheet too. Every number is copied with all its digits, however few the grid shows. Whole rows and columns take the column names along; for a block, right click it for **Copy with Column Names**.',
          'A paste starts at the first cell of the block. One copied cell fills all of the block, and cells that fit into it a whole number of times are repeated. Rows and columns are added where the cells reach past the table. A first line that repeats the names of the columns is left out.',
          'Pasted cells with no number in them are missing in a column of numbers, and the page says how many there were.',
        ] },
        { heading: 'Fill', text: 'Drag the small square at the corner of a cell or a block down over the rows to fill, or double click it to fill to the last row. Numbers, dates and times go on as a sequence (1, 2 go on 3, 4; 08:00, 08:30 go on 09:00), texts repeat, and one row is copied. ctrl/⌘+D puts the first row of the block in its other rows; right click a cell for the other ways, under **Fill**.' },
        { heading: 'Widths', text: 'A column is as wide as its name and its cells ask for, up to a limit. Drag the edge of a heading to set the width, or double click the edge to fit the widest cell: of all the selected columns, when it is one of them. **Cols > Column Width** has Fit to Contents, and Automatic to let the column follow its cells again.' },
      ],
      more: { label: 'Keyboard', id: 'help-keyboard' },
    },
    'panel:rows': {
      kicker: 'Panel', title: 'Rows',
      lead: 'The row states. Click a line to select those rows.',
      sections: [{ heading: 'Row states', choices: [['Selected', 'Highlighted in the grid and in every graph of the table.'], ['Excluded', 'Left out of analyses (a report redone, or at once with Automatic Recalc).'], ['Hidden', 'Not drawn in graphs, still used in calculations.'], ['Labeled', 'Shows its label (the label column, or the row number) next to its points.']] }],
      more: { label: 'Row states', id: 'help-rowstates' },
    },
    'home:examples': {
      kicker: 'Home', title: 'Examples',
      lead: 'Tables simulated for this page, a card each: a click opens one. Each is made for an analysis its card names, and File > Examples lists the same tables.',
      sections: [
        { heading: 'The filter', text: 'Type in the box above the cards and only the cards with every word typed stay, in a card\'s name or in its line: `logistic`, `time series`, `mixed model`. Part of a word is enough, and capitals and accents make no difference. The count beside the box says how many are left. Escape, or emptying the box, shows them all again.' },
      ],
      more: { label: 'Getting started', id: 'help-start' },
    },
    'file:datasets': {
      kicker: 'File', title: 'statsmodels Datasets',
      lead: 'The datasets that ship with the statsmodels package, read from it in the Python engine: Longley, Grunfeld, Star98, the Nile, sunspots and others. They are not part of this page; each shows its own source and copyright note, which travel with the table as its notes.',
    },
    'file:hdf5': {
      kicker: 'File', title: 'Open HDF5',
      lead: 'The groups and datasets of an HDF5 file, each with what it would become. Tick what to open, and Open makes the tables. The file is read in this browser, and only as far as what you open needs.',
      sections: [
        { heading: 'Tables', list: [
          'Vectors and matrices with the same number of rows open side by side, as the columns of one table. Turn off **Side by side** for a table per dataset.',
          'A vector (1-D) is a column. A compound dataset is a table of its own: a column per field, nested fields as a.b, array fields as x[1], x[2] ….',
          'A matrix (2-D) is a table of its rows and columns; ⇄ swaps them. Its columns are named by an attribute that lists them (columns, names, …), by a dimension scale, or numbered.',
          'A larger array is stacked: a row per value, and a column per dimension saying where the value was (the dimension scale\'s values, or the position from 1).',
          'Single values open as one table, a row each: name, value (a text value in Text) and unit, and a parameter\'s distribution and reference when the file gives them (Kompartment\'s data files do).',
          'A pandas DataFrame or Series saved with to_hdf (fixed or table format) opens as itself: its columns, types, categories and index. Datetimes are dates, and timedeltas times, or seconds where all are under a minute. An index of 0, 1, 2 … is the row numbers, and is left out.',
        ] },
        { heading: 'What the file says', list: [
          'A time vector at the top (/time, as Kompartment\'s and the Data Browser\'s result files have it) and a dimension scale are row keys: each is the first column of the tables of its length.',
          'A probabilistic run\'s series (times × realisations) opens a row per realisation and a column per time, beside the sampled values. Where each realisation has times of its own (a time matrix with n_times), a series opens a column per realisation, each to its last step.',
          'A lookup table in a Kompartment data file opens with its times (its index attribute) beside its values.',
          'netCDF-4: units such as "days since 2000-01-01" make dates; _FillValue and missing_value are missing; scale_factor and add_offset are applied; character arrays are text.',
          'A MATLAB MAT-file opens in the Open MAT-file dialog. One saved with -v7.3 and too large to read whole (over 1 GB) is HDF5, and opens here: a matrix as MATLAB shows it, char as text and logical as 0/1. Its cell arrays and objects (table, string, datetime …) are MATLAB\'s own and are not read.',
          'An enumeration (and h5py\'s true/false) is a nominal numeric column with Value Labels. An integer beyond 2^53 is rounded to the nearest double, and the notes say where.',
          'Single-precision numbers (float32) come exactly as stored: 4.725 kept in float32 is 4.724999905 here, as numpy gives it as a double.',
          'A unit attribute (unit or units) and a description go into the column\'s notes. The table\'s notes say where it came from and what was not read.',
        ] },
        { heading: 'Not read', text: 'Object references, opaque bytes, variable-length sequences and HDF5 time values are listed but cannot be ticked, and links to other files are not followed. Compressed data needs its decoder: deflate, shuffle and szip are built in, and lzf, blosc, zstd, lz4, bzip2, bitshuffle and zfp are fetched from cdn.jsdelivr.net the first time a dataset needs one.' },
        { heading: 'Find and tick', text: 'Find shows the groups and datasets whose names contain the text, and Tick shown ticks them. A group\'s box ticks everything under it. A file that is one table and nothing else opens without this dialog.' },
        { heading: 'From the Data Browser', text: 'The Data Browser (rb.html) sends its selection here: right-click in its tree and choose Send to User Interface for statsmodels. It arrives as an HDF5 file and opens at once, every table in it, unless that is too many or too wide a table, when this dialog asks. Its series come with their times, and values drawn from its distributions come under samples, a row per value. Each send goes to the same tab while it is open.' },
      ],
      more: { label: 'Data tables', id: 'help-tables' },
    },
    'file:mat': {
      kicker: 'File', title: 'Open MAT-file',
      lead: 'The variables of a MATLAB MAT-file, each with what it would become. Tick what to open, and Open makes the tables. A MAT-file saved with -v4, -v6, -v7 or -v7.3 opens, read whole in this browser (up to 1 GB), and as the Data Browser (rb.html) shows it.',
      sections: [
        { heading: 'Variables', list: [
          'A numeric or logical array opens in the size MATLAB gives it: a 1000×3 double is 1,000 rows of 3 columns (⇄ swaps them), and a row or column vector is one column. Logical values are 0 and 1, labelled false and true; a complex array opens as its real and imaginary parts.',
          'Vectors and matrices with the same number of rows open side by side, as the columns of one table. Turn off **Side by side** for a table per variable. Single values open as one table, a row each: name and value, a text value in Text.',
          'char is text, a value per row; a string array is text, a missing string <missing>; a function handle is its text.',
          'A cell array whose cells each hold a number, a row of text or nothing is one table, as from a spreadsheet. A column of numbers (empty cells and NA are missing) is numeric. When its top rows hold text over such a column — headings, as xlsread and readcell give them — the fullest of them names the columns, the others go into the columns\' notes, and the cell opens as a table of its own. Any other cell array is a group of its cells, {1}, {2} ….',
          'A struct is a group of its fields. A struct array opens as a table: a column per field and a row per element, where each element holds a number, a row of text or nothing in that field.',
          'A table opens as its variables, side by side, and its row names.',
          'A sparse matrix opens with its zeros, or as row, column and value when it has too many elements for that. An array of three or more dimensions is stacked: a row per value, and a column per dimension saying where it was.',
          'Other objects (datetime, categorical …) open as the properties MATLAB saved for them. An object kept in another way is listed with a note, and not read.',
        ] },
        { heading: 'What is said', text: 'A column\'s notes give the variable it came from, with its MATLAB class and size. A variable that cannot be read is listed with the reason, and the others still open.' },
        { heading: 'Larger files', text: 'A MAT-file over 1 GB is not read whole. One saved with -v7.3 is an HDF5 file, and opens as one: its numeric, logical and char arrays as MATLAB shows them, its cell arrays and objects not read. Any other does not open: save it again with save(filename, \'-v7.3\').' },
        { heading: 'Find and tick', text: 'Find shows the variables, fields and cells whose names contain the text, and Tick shown ticks them. A group\'s box ticks everything under it. A file that is one table and nothing else opens without this dialog.' },
      ],
      more: { label: 'Data tables', id: 'help-tables' },
    },
    'cols:new': { kicker: 'Cols', title: 'New Column', lead: 'A column of numbers or text, empty, constant, a sequence or random values; Number of columns to add makes up to 1000 alike at once (the names go on 2, 3, …). A formula column (when the formula editor is loaded) recalculates when the columns it uses change.', more: { label: 'Formulas', id: 'help-formulas' } },
    'cols:info': {
      kicker: 'Cols', title: 'Column Info',
      lead: 'Name, data type, modeling type, display format, value order, notes and the label role of one column, and its column properties: spec limits, missing value codes, value labels and a profit matrix.',
      sections: [
        { heading: 'Data type and modeling type', text: 'Numeric columns can be continuous, ordinal or nominal; character columns are ordinal or nominal. Changing numeric to character keeps the text of the numbers. Changing character to numeric reads the texts as numbers, dates or times: a line under the field says how many cells hold one and what becomes missing, and asks where they can be read in two ways (1,234; 01/02/2025; 1:10, which is hours and minutes or minutes and seconds).' },
        { heading: 'Value order', text: 'The order of the levels in reports and graphs, and the order of an ordinal response. By default numbers ascending and text in natural order (A2 before A10).' },
        { heading: 'Format', text: 'How the grid shows the values. A date column holds milliseconds since 1970 and shows them as dates; a column of times holds seconds after midnight, 30600 for 08:30, and shows them as times. The seconds may go past the 86,400 of a day, for a length of time (25:30:00), and below zero (−00:30).' },
        { heading: 'Spec Limits', text: 'The lower and upper specification limits and the target of a numeric column. Capability analyses start from them; they are saved with the table.' },
        { heading: 'Fields', choices: [
          ['Column name', 'The heading, and the name in launch dialogs and formulas. Formulas that use the column follow the new name.'],
          ['Data type', 'Numeric or Character. Numeric to character keeps the text of the numbers; character to numeric takes a decimal point or comma, digits in threes, percent signs, dates and times, and makes what is no number missing.'],
          ['Modeling type', 'Continuous, Ordinal or Nominal: how analyses treat the column. A character column cannot be continuous.'],
          ['Format', 'Best shows up to 10 significant digits; Fixed decimals a set number of decimals; Percent the value times 100 with a % sign; Date and Date and time show the number (milliseconds since 1970) as a date; Time shows it (seconds after midnight) as a time of day or a length of time, 08:30 or 08:30:15. The format changes what the grid shows, not the values: a line under the field says what the first number becomes. Hours as decimals (8.5) are made seconds by a formula column, :x * 3600.'],
          ['decimals', 'The number of decimals: for Fixed decimals 0 to 12, for the seconds of Time (hh:mm:ss) 0 to 6.'],
          ['Label column', 'Its values label the rows in graphs: a labeled row (Rows > Label) shows its value by its points. A table has one label column: choosing this one clears the other.'],
          ['Value order', 'The order of the levels: select one and Move Up or Move Down (alt+up or down on the keyboard), Reverse the list, or Sort it back to the natural order. Reports, graphs and an ordinal response follow it.'],
          ['Spec Limits', 'LSL, Target and USL, written as the column shows its values: leave a box empty for no limit.'],
          ['Missing Value Codes', 'Stored values that every analysis treats as missing (999, -1), separated by commas; the cells keep them.'],
          ['Value Labels', 'Text shown in place of a value (1 as Male); the value is what is stored, sorted and analysed.'],
          ['Profit Matrix', 'For a categorical response: the profit or cost of each decision for each actual level, which the predictive platforms use.'],
          ['Notes', 'Free text about the column, kept with the table.'],
        ] },
      ],
    },
    'rows:selectwhere': { kicker: 'Rows', title: 'Select Where', lead: 'Select the rows where a column meets a condition. Extend adds them to the selection, Restrict keeps only the selected rows that also match.' },
    'rows:colorby': { kicker: 'Rows', title: 'Color or Mark by Column', lead: 'Give each level of a categorical column its colour or marker; a continuous column gets a blue-to-red ramp from its minimum to its maximum. The colours and markers show in every graph.' },
    engine: {
      kicker: 'Engine', title: 'The Python engine',
      lead: 'The analyses are statsmodels, scipy, pandas and numpy running in Pyodide, CPython compiled to WebAssembly, in a Web Worker so the page stays responsive.',
      facts: [['Download', 'about 40 MB on the first visit, from the jsDelivr CDN; cached by the browser'], ['Start', 'a few seconds'], ['Data', 'stay in the browser']],
      sections: [{ heading: 'Restart', text: 'Restart Engine stops a calculation that runs too long (the worker is terminated) and loads the engine again from the cache. Open reports keep their results; Redo runs them again.' }],
      more: { label: 'The engine', id: 'help-engine' },
    },
    'p:distribution': {
      kicker: 'Analyze', title: 'Distribution',
      lead: 'One column at a time. Continuous columns: histogram, outlier box plot, quantiles (the (n+1)p definition), summary statistics. Ordinal and nominal columns: bar chart and frequencies.',
      sections: [
        { heading: 'Roles', choices: [['Y, Columns', 'The columns to describe, one outline each.'], ['Weight', 'Case weights for the moments (DescrStatsW weights).'], ['Freq', 'A count per row: the row stands for that many observations.'], ['By', 'A separate report for each level of the By columns.']] },
        { heading: 'The red triangles', text: 'Each column\'s red triangle adds the normal quantile plot, CDF, stem and leaf, tests of the mean (t, z, Wilcoxon signed rank) and of the standard deviation (χ²), equivalence (TOST), confidence, prediction and tolerance intervals, capability, and continuous and discrete fits with standard errors from the likelihood\'s Hessian. The top red triangle sets uniform scaling and the layout for all columns.' },
        { heading: 'Graphs', text: 'The box shows the quartiles, whiskers to the furthest values within 1.5 IQR, the mean diamond (the mean and its confidence interval) and the shortest half (red bracket). Click a bar or drag over points to select rows.' },
      ],
      more: { label: 'Distribution', id: 'help-p-distribution' },
    },
    'rows:datafilter': {
      kicker: 'Rows', title: 'Data Filter',
      lead: 'Filters the whole table. The matching rows are selected; with Show the other rows are hidden in graphs, with Include they are excluded from analyses. Closing the filter clears the hiding and excluding it did.',
      sections: [
        { heading: 'Controls', choices: [
          ['Add Filter Columns', 'Adds a column to filter by: a nominal or ordinal column shows a button per level, a continuous one a from and to range. A row must match every filter column.'],
          ['Levels', 'Click a level to keep its rows; ctrl/⌘ adds or takes away one more, shift takes the range from the level clicked last (a row matches any of them). Click the only one again to let every level through.'],
          ['By touch and by keyboard', 'A tap adds a level or takes it away. With the keyboard the arrows go from level to level, and the space bar adds one or takes it away.'],
          ['Find among … levels', 'For a column with more than 20 levels: type a part of a name, and the levels that have it are shown beside those already chosen. Enter chooses all that were found.'],
          ['from, to', 'The range of a continuous column: type a lower and an upper limit; an empty box is no limit. In a column of dates the limits are dates (2025-12-31, or 31 Dec 2025), with a time of day where it matters (2025-12-31 14:30); a day as the upper limit is the whole of that day. In a column of times they are times (08:30, or 08:30:15).'],
          ['Select', 'The matching rows are selected in the table, and so in every graph.'],
          ['Show', 'The other rows are hidden: graphs do not draw them.'],
          ['Include', 'The other rows are excluded: analyses leave them out.'],
          ['When the table changes', 'The levels, the ranges and the counts follow at once. Which rows are selected, hidden and excluded is worked out again when the filter itself changes.'],
          ['remove, Clear', 'remove takes one column out of the filter, Clear all of them.'],
        ] },
        { heading: 'Versus the Local Data Filter', text: 'The Local Data Filter (a report\'s red triangle) narrows one report and leaves the table alone; the Data Filter changes the table\'s row states, which every report sees.' },
      ],
      more: { label: 'Row states', id: 'help-rowstates' },
    },
    'report:progress': {
      kicker: 'Report', title: 'Progress',
      lead: 'An analysis that takes more than a moment shows its progress in the report\'s bar: a bar that moves, what Python is doing and the time gone. Calculations that count their steps (Fit All of Distribution\'s Continuous Fit: one distribution after another) say which step it is on and fill the bar as they go; the others move without a count. The report dims while it runs and is drawn when Python is done.',
      sections: [
        { heading: 'Stop', text: 'Stops the analysis. A calculation in Python cannot be interrupted, so Stop restarts the Python engine (a few seconds, from the browser\'s cache): whatever else Python is running stops too, another report\'s analysis or a notebook cell, and each says it was stopped. The tables and the reports stay as they are; Redo runs a stopped analysis again.' },
        { heading: 'Waiting', text: 'Python runs one analysis at a time. While it is on another report\'s, this one says so and starts when that one is done.' },
      ],
    },
    'report:switcher': {
      kicker: 'Report', title: 'Column Switcher',
      lead: 'Swaps one column of the analysis for another with a click, keeping every option of the report: look at each response in turn with the same fits and tests.',
    },
    'report:bar': {
      kicker: 'Report', title: 'Working with a report',
      lead: 'The buttons above a report work on all of it. What a report is made of, its boxes, tables and graphs, each have a menu of their own.',
      sections: [
        { heading: 'The buttons', choices: [
          ['Redo', 'Runs the analysis again, opens its dialog again as it was filled in, or runs it by itself whenever the table changes (Automatic Recalc). **Duplicate Report** opens the same analysis beside this one, so that one of the two can be changed and compared with the other. **Rename Report** gives it a name of your own, on its tab, at its head and on its files.'],
          ['Python code', 'Shows or hides the Python under every result.'],
          ['Save', 'The report as a Python script, a standalone HTML file or a Word document, its tables as an Excel workbook, on paper, or as a script kept with the data table.'],
          ['Contents', 'The boxes of the report, those inside others set in. Choose one to go there; it opens if it was closed. Open All and Close All are for the whole report.'],
        ] },
        { heading: 'Boxes', list: [
          'The grey triangle at a heading closes and opens the box. The red triangle beside it has the options: more tests, fits, graphs and columns to save.',
          '**Edit > Undo** takes back a change of the options, and opens a closed report again.',
        ] },
        { heading: 'Tables', list: [
          'Click a heading to sort by it.',
          'Right click a table for **Copy Table**: it is pasted as a table into a document or a spreadsheet, with the digits shown. **Copy Table As** has every digit of the numbers, true minus signs for a document, Markdown and LaTeX.',
          '**Make into Data Table**, there too, opens it as a data table, with every digit.',
        ] },
        { heading: 'Graphs', list: [
          'Click a point or a bar, or drag over several, and their rows are selected in the table and in the other graphs.',
          'Right click a graph for **Copy Graph**, **Save Graph As** and **Size**, and an axis for **Axis Settings**.',
        ] },
      ],
      more: { label: 'Reports', id: 'help-reports' },
    },
    'report:filter': {
      kicker: 'Report', title: 'Local Data Filter',
      lead: 'Narrows this report to the rows that match: pick levels of categorical columns, or a range of a continuous one. The other rows are left out of this report only; the table and other reports keep them. Rows excluded in the table stay excluded.',
      sections: [
        { heading: 'Controls', choices: [
          ['Add Filter Columns', 'Adds a column to filter by: a nominal or ordinal column shows a button per level, a continuous one a from and to range.'],
          ['Levels', 'Click a level to keep its rows; ctrl/⌘ adds or takes away one more, shift takes the range from the level clicked last. Click the only one again to let every level through.'],
          ['By touch and by keyboard', 'A tap adds a level or takes it away. With the keyboard the arrows go from level to level, and the space bar adds one or takes it away.'],
          ['Find among … levels', 'For a column with more than 20 levels: type a part of a name, and the levels that have it are shown beside those already chosen. Enter chooses all that were found.'],
          ['from, to', 'The range of a continuous column: type a lower and an upper limit; an empty box is no limit. In a column of dates the limits are dates (2025-12-31, or 31 Dec 2025), with a time of day where it matters (2025-12-31 14:30); a day as the upper limit is the whole of that day. In a column of times they are times (08:30, or 08:30:15).'],
          ['remove, Clear', 'remove takes one column out of the filter, Clear all of them.'],
        ] },
        { heading: 'Several filters', text: 'A row must match every filter column. Within one categorical column, ctrl/⌘ adds levels and shift a range of them (a row matches any of them).' },
      ],
      more: { label: 'Reports', id: 'help-reports' },
    },
  };

  function h(tag, text, id) { return el(tag, { text, id: id ? `help-${id}` : null }); }
  function p(text) { return el('p', null, ...inline(text)); }
  function ul(items) { return el('ul', null, ...items.map((t) => el('li', null, ...inline(t)))); }
  function inline(text) {
    const out = [];
    const re = /`([^`]+)`|\*\*([^*]+)\*\*/g;
    let at = 0;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      if (m.index > at) out.push(text.slice(at, m.index));
      out.push(m[1] ? el('code', { text: m[1] }) : el('strong', { text: m[2] }));
      at = m.index + m[0].length;
    }
    if (at < text.length) out.push(text.slice(at));
    return out;
  }

  function render(view, app) {
    const box = el('div', { class: 'sm-help-inner' });
    view.replaceChildren(box);
    box.append(
      h('h2', 'User Interface for statsmodels', 'top'),
      p('A statistics workbench in the browser, laid out the way JMP lays out its work: a data table whose columns carry a modeling type, analyses launched from the Analyze and Graph menus by casting columns into roles, and reports made of outline boxes with red-triangle menus, whose graphs are linked to the table. The calculations are **statsmodels**, with scipy, pandas and numpy, running in Python in the browser.'),
      p('JMP is a registered trademark of JMP Statistical Discovery LLC. This page is not JMP and is not affiliated with or endorsed by JMP; it borrows the working style of its user interface. The numbers are statsmodels\', which are not always computed the way JMP computes them; the Python under each result says exactly how they are.'),

      h('h2', 'Getting started', 'start'),
      ul([
        'Open a table: drop a file on the page (CSV or other text, Excel, SPSS, Stata, SAS, JMP and more: they are listed under Data tables), use **File > Open**, give the address of a file on the web (**File > Open from Web Address**), pick one of the simulated examples (the box above Home\'s cards filters them by a word or two), or load a statsmodels dataset (**File > statsmodels Datasets**). **File > Open Recent**, and Home, list what was opened lately.',
        'Check the modeling types in the Columns panel: a number that is really a category (a subgroup, a code) should be ordinal or nominal.',
        'Choose an analysis from **Analyze** or **Graph**, put columns into the roles and press OK. The report opens in its own tab.',
        'Open the red triangles (▼ in red) for more: tests, fits, saved columns. Click the grey triangles to close outlines you do not need.',
        'Looking for a feature? **Search** (at the right end of the menu bar, **Help > Search…**, or ctrl/⌘+K) finds it by a word or two: a menu command, any platform\'s red-triangle item (word cloud finds Analyze ▸ Text Analysis… ▸ Display Options ▸ Show Word Cloud), an item of an open report, or a help text. Enter goes there: a command runs, an item applies to the report in front, or the platform opens and the item is applied once its report has run.',
        'Select points or bars: the rows are selected in the table and in every other graph. Exclude them (**Rows > Exclude/Unexclude**) and press **Redo**, or turn on **Automatic Recalc**.',
        'Each result computed in Python has its **Python code** under it: what statsmodels was asked and how. The **Python code** button above the report shows or hides all of it. Every graph has code under it that draws it with matplotlib from the table, so an edited graph can be run again; only the interactive ones (the profilers) have none. **Save ▾ > Save Python Script** writes all of it as one script that runs on a CSV export of the table.',
        'The button with four corners at the right end of the menu bar gives the workbench the whole window, without the site\'s header and footer. There the kvot mark at the left of the menu bar goes to kvot\'s home page, and ☀️ or 🌙 beside the button changes between the light and the dark theme. The same button brings the header and footer back, and the page keeps the choice for the next visit.',
      ]),

      h('h2', 'Data tables', 'tables'),
      p('A table is columns of equal length. A column is **numeric** or **character** (its data type) and **continuous**, **ordinal** or **nominal** (its modeling type). Missing numbers show as a dot, missing text as an empty cell.'),
      ul([
        'Edit a cell by typing or double clicking; Enter moves down, Tab to the right, Escape cancels. Delete clears it. Type in the line with a **+** under the last row to add a row.',
        'Drag over cells, or shift+click, to select a block of them: the line above the grid says what they come to (N, mean, sum, min, max). The small square at the corner, dragged down, fills the rows under the block: 1, 2 go on 3, 4, and texts repeat.',
        'Click row numbers to select rows (shift for a range, ctrl/⌘ to add), and headings to select columns; drag over several. Drag the edge of a heading for the column\'s width, or double click it to fit the widest cell.',
        'ctrl/⌘+C, X and V copy, cut and paste, to and from a spreadsheet too: numbers with all their digits, whole rows and columns with the column names. A paste adds rows and columns where the cells reach past the table, and one copied cell fills all of a selected block. The (i) at the right end of the line above the grid tells the rest.',
        '**File > Open** finds out how a text file or a sheet is written: its encoding, what separates the cells, lines above the table, the names and their units, decimal commas, the order of dates. **File > Open with Options** shows what was found, beside the file\'s first lines, for you to choose otherwise, and **Read the File Again** (the Table panel\'s red triangle) does so for a table that is open, or reads a file that has changed since. A file that takes its time opens behind what you have gone on with, and a note says so when it is there: **Show It** goes to it.',
        '**Times of day** (08:30, 08:30:15, 8:30 pm), and lengths of time (25:30:00), are read from files, from copied cells and from what is typed. The column holds seconds after midnight and shows them as times (Cols > Column Info: **Time (hh:mm)** or **Time (hh:mm:ss)**). In a report its axes, means, limits and predictions are times too; coefficients, variances and sums of squares are numbers, reckoned in seconds.',
        '**Dates** (2024-03-01, 1 Mar 2024, 2024-03-01 08:30) are read in the same places. The column holds milliseconds since 1970 and shows them as dates, with the time of day or without it. In a report whatever is a point in time is a date (axes, means, limits, predictions, the names of levels and bins), and whatever is a length of time is written as one: a standard deviation is 12.4 days or 3.1 h, not a date. A date that explains something else counts in days, so a slope is per day; variances and sums of squares are numbers.',
        '**File > New Table from Clipboard** makes a table of cells copied in a spreadsheet, a table on a web page or rows of text: paste them in its box, and the table as it is read shows under it. A paste on the page itself (ctrl/⌘+V with no text field or grid in use) opens it with what was pasted.',
        '**Edit > Find** (ctrl/⌘+F with a table in front) looks through every cell for a text, as the grid shows the cells: it counts the cells that hold it, goes from one to the next, and **Select Rows** selects every row with a match. **Edit > Replace** (or Replace ▾ in Find\'s line) adds a line for what to put in its place: **Replace** changes the cell the cursor is on and goes to the next, **Replace All** every cell with a match, as one step of Undo. What a cell becomes is stored as if typed; a cell that would hold no number, a formula column\'s cell and a text that stands in a value label only are left as they are. **Rows > Row Selection > Select Duplicate Rows** selects the rows that repeat an earlier one, in the selected columns or in all of them.',
        '**File > Open from Web Address** opens a file by its address on the web, fetched by this browser straight from there. It works where the file\'s site lets a web page read it (GitHub and many sites that publish data do; the address of a file\'s page on GitHub is read as the file\'s); where the site does not, download the file and open it from the disk.',
        '**File > Open Recent**, and Home under **Recent files**, list the ten opened last: files from the disk in a browser that gives a page a way back to them (Chrome and Edge; the browser asks before the page reads one again), web addresses and statsmodels datasets. The list is kept in this browser with the work of a visit, and Forget or Clear Recent Files takes entries off it.',
        'Right click a heading for the column menu (Column Info, modeling type, sort), a row number for the row states.',
        'Right click a cell for **Fill**: to a row, to the end of the table, or the selected rows\' values repeated or continued as a sequence (1, 2 go on 3, 4). **Header Graphs** in the grid\'s bar puts a small histogram or bar chart under each heading.',
        '**Cols > Column Properties** (and Column Info) give a column **Value Labels**, **Missing Value Codes**, a **Profit Matrix** or **Spec Limits**; **Cols > Preselect Role** gives columns the role (Y, X, Weight, Freq) a launch dialog puts them in.',
        '**File > Import Multiple Files** reads many files, or a folder of them, into one table: a row per file with its name and text (for Text Analysis), or their tables stacked.',
        'File > Save Table keeps everything (types, formats, value order, formulas, column properties, row states) in a JSON file this page opens again. File > Save Project saves all tables with their reports.',
        'A workbook opens a table for each sheet that has values: Excel\'s .xlsx and .xlsm, the older .xls, .xlsb, and OpenDocument\'s .ods (LibreOffice). So do the web pages and texts that some programs write under the name .xls, and a saved web page (.html): each of its tables as the page shows it, without the marks of notes ([2]), and with more than ten of them you are asked which one. The names, units, dates and times are found as in a text file, and **File > Open with Options** shows how.',
        'An SPSS file (.sav, .zsav) keeps what SPSS knows of its variables: value labels become the **Value Labels** property, user-missing values **Missing Value Codes**, the measurement level the modeling type (scale continuous, ordinal, nominal), a variable\'s label the column\'s notes, the weight variable the preselected role **Freq**, and the file\'s label and documents the table\'s notes. Dates are dates, times of day and durations times. Sets of multiple responses, roles and custom attributes do not come. Portable files (.por) and files locked with a password are not read.',
        'Stata files (.dta) and SAS files (.sas7bdat, and the transport files .xpt of versions 5 and 8) bring their variables\' labels as the columns\' notes, their dates as dates and their times of day as times; Stata\'s value labels come as **Value Labels**. SAS keeps its value labels in a file of their own (a format catalog), which is not read. A transport file that holds several data sets opens them all.',
        'Parquet, Feather and Arrow files (.parquet, .feather, .arrow) say themselves what each column is: numbers, text, true or false (1 and 0, with the labels True and False), dates, times of day, lengths of time (as times, or as seconds where all are under a minute), and dictionaries (pandas\' categories), whose levels keep their order. Whole numbers too long for this page to hold exactly, such as 19-digit identifiers, come as text. The reader is Apache Arrow\'s, fetched (10 MB) when the first such file is opened.',
        'An HDF5 file (.h5, .hdf5; netCDF-4 .nc files are HDF5 too) opens in the **Open HDF5** dialog: its groups and datasets as a tree, each with what it would become. Tick what to open, and Open makes the tables, datasets of one length side by side. Compound datasets, pandas DataFrames saved with to_hdf, netCDF dates and fill values, and a result file\'s /time are read as they are meant; the dialog\'s (i) says how. The file is read in this browser, and only as far as what you open needs.',
        'A MATLAB MAT-file (.mat, saved with -v4, -v6, -v7 or -v7.3) opens in the same way, in the **Open MAT-file** dialog: its variables as MATLAB has them, arrays in their own size, a struct array or a table as a table of its fields, and a cell array of numbers and text as a sheet with its headings. The dialog\'s (i) says how.',
        'A JMP data table (.jmp) brings its columns and values, dates and times included. JMP\'s file format is not published, and what a reader has not found in it does not come: the modeling types (numbers come in continuous and text nominal, as from a CSV file: change them in the Columns panel), value orders and labels, formulas (their values come) and column properties. The table\'s scripts come as their JSL text: the Table panel lists them, and a click runs the analyses they launch as this page\'s reports (others open in JSL to Python). The reader is a port of JMPReader.jl (MIT licence, Jaakko Ruohio).',
      ]),
      h('h3', 'Modeling types', 'types'),
      el('table', null, el('tbody', null,
        ...[['Continuous', 'numeric only', 'histogram and moments; a regressor or a response in least squares'], ['Ordinal', 'numeric or character', 'ordered levels: ordinal logistic response, levels in value order'], ['Nominal', 'numeric or character', 'unordered levels: frequencies, contingency, dummy (treatment) coding in models']].map((r) => el('tr', null, ...r.map((c) => el('td', { text: c }))))),
      ),
      h('h3', 'Row states', 'rowstates'),
      p('Rows can be selected, excluded, hidden and labeled, and can carry a colour and a marker. Excluded rows are left out of every analysis; hidden rows are not drawn; labeled rows show their label in graphs. The label is the value in the label column (Cols > Label) or the row number. **Rows > Data Filter** selects the rows that match chosen levels and ranges, and can hide or exclude the others.'),
      h('h3', 'Formulas', 'formulas'),
      p('A formula column computes its values from other columns, for example `log(:height)` or `if(:age > 14, "older", "younger")`, and recalculates when they change (Cols > Formula, when the formula editor is loaded). A formula is text parsed by this page, never run as code, so a table from someone else cannot run anything.'),

      h('h2', 'Launching an analysis', 'launch'),
      ul([
        'The dialog lists the columns with their modeling types. Select some and press a role\'s button, drag them onto a role (or onto Fit Model\'s Construct Model Effects, as main effects), or double click a column for the first role that takes it.',
        '**Y** is the response, **X** the factor or regressor; **Weight** and **Freq** are numeric; **By** repeats the analysis for each level.',
        'A **Validation** column (Analyze > Predictive Modeling > Make Validation Column) splits the rows into training, validation and test sets; one with 4 to 50 values holds K folds (Make Validation Column\'s K Fold), and the platforms that crossvalidate use them.',
        'In the column list and the role lists, click to select one, ctrl/⌘ to add or take away one more, shift to select the range from the one clicked last. Remove (or Delete on the keyboard) takes the selected columns out of their roles; alt+up or down moves them along the role\'s list; Recall fills in the last launch of the platform, matched by column name.',
        'Right click a column in the dialog to change its modeling type there.',
        'The (i) in a dialog\'s title bar explains the analysis and what each role, option and field is for. Drag the title bar to move the dialog.',
        'On a phone or a tablet, touch and hold a column for a moment, then drag it where it goes (a list scrolls when the finger nears its edge); a quick swipe scrolls as usual. On a phone a dialog, and the (i) panel, take the whole screen.',
      ]),

      h('h2', 'Reports', 'reports'),
      ul([
        'An outline box has a grey disclosure triangle (open or close it) and, where it has options, a red triangle.',
        '**Contents ▾** above a report lists its boxes: choose one to go there. It opens or closes all of them too.',
        'Report tables sort by a click on a heading. Right click one for **Copy Table**, which pastes as a table into a document or a spreadsheet, with the digits shown and a plain minus sign; **Copy Table As** has every digit, true minus signs, Markdown and LaTeX. **Make into Data Table** opens it as a data table.',
        'p-values below 0.0001 show as <.0001; an asterisk and red marks those below α (0.05 unless set).',
        '**Redo ▾** runs the analysis again (after exclusions or edits), relaunches the dialog, or turns on Automatic Recalc. **Duplicate Report** opens the same analysis in a second report, to change beside the first, and **Rename Report** gives a report its own name. Sort the table, and a report still knows its rows: what you select in it, and what it saves, go to the right ones. Rows added or deleted are counted after a Redo.',
        '**Local Data Filter** (in the top red triangle) narrows one report to the rows that match chosen levels or ranges, without touching the table. Among many levels one is found by a part of its name, and the range of a column of dates or of times is given as they are written.',
        'Every two-level classifier has JMP\'s **Decision Threshold** (drag the cut, or set it by the best MCC or the most profit; with By, each group has its own, as in JMP) and, beyond JMP, **Group Metrics**: its error rates and selection rates compared across the levels of any column, a fairness audit (in Fit Many Models, of each selected method alike).',
        '**Score Rows…** (K Nearest Neighbors, Support Vector Machines, Decision Forest, Boosted Tree) scores rows added since, or another open table, with the model the report fitted.',
        '**Save ▾** writes the Python script, or the report as a standalone HTML file or a Word document with its graphs as images; **Print…** prints that document, without the page around it. The browser\'s own Print prints the report in view, graphs wider than the paper scaled to fit.',
        '**Save ▾ > Save Report\'s Tables as Excel** puts the tables of the open parts on one sheet, under their headings and with the notes. Each number is there with all its digits, and shown with those the report gives it; a p-value below 0.0001 is shown with its exponent, and those below the report\'s α are bold and red. One table alone is quicker to copy (right click, Copy Table).',
        '**Save ▾ > Save Script to Data Table** keeps the report with its table, as a script in the Table panel: a click opens it again with the same columns and options, also after the table was saved and opened again, or in a project.',
        'Graphs: click a point or bar to select its rows (shift adds), drag a rectangle to select several; double click to clear. The toolbar above a graph zooms, pans and saves it as PNG.',
        'Drag the grip in a graph\'s lower right corner to make it larger or smaller (or focus the grip and use the arrow keys), or right-click the graph for **Size…**; a double-click on the grip, or **Default Size**, puts the report\'s size back. The size is kept with the report (Redo, By groups, projects), and the graph\'s Python code draws its figure in the same proportions.',
        'Right-click a graph for **Copy Graph**, which puts it on the clipboard as a picture to paste into a document, a slide or a message, and **Save Graph As**, which writes it as a PNG picture or an SVG drawing. The picture is twice the graph\'s size on the page, in the light theme\'s colours on white paper, whatever the page\'s theme; the SVG keeps its paper see-through.',
        'Double-click a numeric axis of any graph (its tick labels), or right-click it, for **Axis Settings**: log scale, minimum, maximum, increment, reverse order and reference lines; the red triangle\'s Axis Settings lists the report\'s axes. They are kept with the report (Redo, By groups, projects), and the graph\'s Python code draws them too.',
      ]),

      h('h2', 'Tabs side by side', 'groups'),
      p('Tables, reports and notebooks open in tabs, and the tabs can be put in groups side by side or one above the other, so that a table and its report, or two reports, are seen together.'),
      ul([
        'Drag a tab by its title to the edge of a group (left, right, top or bottom): it goes into a new group on that side, which splits the group in two. A box shows where it will go.',
        'Drag a tab onto another group\'s tabs, or onto the middle of it, to move it there; along its own row of tabs, to put the tabs in another order. A group whose last tab leaves goes.',
        'The group last clicked in is the one in use: an accent line marks its tab in front, its table is the current one (the panels and the menus work on it), and new tabs open in it.',
        'Drag the bar between two groups to share out the room; a double click makes the two equal.',
        'Right click a tab for **Split** (right, down, left or up), **Move to Group** and **Join All Groups**.',
        'A saved project keeps the groups. On a phone the groups stack one above the other, and a tab touched and held moves between them.',
      ]),

      h('h2', 'The Python notebook', 'notebook'),
      p('**Python > New Notebook** opens a tab of cells, as in Jupyter. Code cells run in the page\'s own Python, the engine the reports use; text cells are Markdown. Each notebook keeps its own variables.'),
      ul([
        '**Shift+Enter** runs a cell and moves to the next, **Ctrl/⌘+Enter** runs it and stays, **Alt+Enter** runs it and adds a cell below. **Run All** runs every cell from the top and stops at an error.',
        'What a cell prints and the value of its last line show under it: pandas tables, statsmodels summaries, and matplotlib figures (at `plt.show()`, or at the end of the cell). A trailing `;` keeps the last value quiet.',
        'The open tables are here as the CSV files the reports\' code reads (`pd.read_csv("<name>.csv")`), so a report\'s code runs as it is. `import smui` gives `smui.table_names()`, `smui.table("<name>")` (a DataFrame, its modeling types as dtypes: ordinal and nominal columns categorical, in the table\'s value order; dates as datetimes, times of day as timedeltas) and `smui.new_table(df, "<name>")`, which puts a DataFrame in the page as a new table.',
        'numpy, scipy, pandas and statsmodels are in; matplotlib, scikit-learn and the other packages that come with Pyodide load when a cell imports them. `%pip install <name>` fetches a pure-Python package from PyPI.',
        '**Restart** forgets the notebook\'s variables. A cell cannot be stopped in the middle: **Stop** restarts Python itself, which every notebook, and any report still calculating, feels.',
        '**Save ▾** writes the notebook as a Jupyter notebook (.ipynb, with its outputs) or as a Python script with `# %%` cells; **File > Open** reads both, and a saved project keeps its notebooks. A notebook opened from a file runs nothing until you run it.',
        'In a report, each **Python code** block has **Edit**: the code becomes editable, **Run** runs it on its own (the table read as the code reads it) and shows its output, figures too, under the block, and **Reset** puts the report\'s code back; an edit lasts until the report is drawn again. **Notebook** sends a block to a notebook as a cell, and **Save ▾ > Open Script in Notebook** the report\'s whole script, a cell per result.',
        '**Python > Script…** is a script for the table in front, in a report tab: its code in colour, run on the table\'s included rows as `df` when you press **Run** (or Ctrl/⌘+Enter), each time afresh. A DataFrame left in `result` becomes a data table with **Make into Data Table**.',
      ]),

      h('h2', 'JSL to Python', 'jsl'),
      p('**Python > JSL to Python** (or a .jsl file dropped on the page) turns a JSL script, JMP\'s scripting language, into a Python script: the language and the work on data tables in pandas and numpy, and each analysis as this page\'s own Python for it, run on the open table, so its numbers are the report\'s. The notes list what did not convert, line by line, and a comment marks the place in the Python.'),
      ul([
        'Open the table the script works on first (File > Open reads .jmp files): an analysis on a table that is not open, or on columns it lacks, is left as a note.',
        'JMP\'s windows, dialogs and display boxes, its report objects (SendToReport, Dispatch), and Eval or Parse of text have no Python counterpart and do not convert.',
        '**Open in Notebook** puts the Python into a new notebook, a cell for each analysis; **Open the Reports Here** opens the analyses as reports of this page.',
      ]),

      h('h2', 'Saving your work', 'saving'),
      ul([
        '**File > Save Table** writes one table as JSON, with its modeling types, formats, value orders, formulas, column properties, scripts and row states; File > Open reads it back.',
        '**File > Save Project** writes every open table, every report (roles, options, filters) and every notebook into one JSON file; opening it rebuilds the reports and reopens the notebooks, in the groups they were in.',
        'A notebook\'s **Save ▾** writes it as a Jupyter notebook (.ipynb) or a Python script (.py).',
        '**Export** writes CSV, tab-separated text or an Excel workbook for other programs. In the workbook the names stay in view as the sheet is scrolled, numbers have all their digits and are shown as the column shows them, dates and times are Excel\'s own (it has no date before March 1900 and no time before midnight, which are texts), and a text is a text, one that begins with = too. A sheet has room for 1,048,575 rows under the names, and a workbook is written of ten million cells at most: a larger table goes out as CSV.',
        'A report\'s **Save ▾** writes its Python script, a standalone HTML copy, a Word document (.docx) or its tables as an Excel workbook, or prints it.',
        'The page keeps the open tables, reports and notebooks in this browser\'s own storage while you work, so that a reload or a closed tab does not lose them: Home lists the last visits under **Continue where you left off**, each with Open and Forget, and File > Reopen Earlier Work has the same. Three earlier visits are kept, for thirty days; a table of more than five million cells is not. Untick **Keep my work in this browser** on Home (or File > Keep Work in This Browser) and everything kept is forgotten, the list of recent files with it, and nothing more is written. A project file is the way to keep work for longer, or to take it to another computer.',
        'The browser asks before the page is closed, reloaded or left where that would lose work, and only there: a table changed or made here, or a notebook edited, that is in no file and that the browser does not keep (keeping is unticked, a private window, a full storage, or a table of more than five million cells), or whose last change, made seconds before, is only now being written to the browser\'s storage (stay a moment, and it is kept). Save Table, Export and Save Project write files. Whoever stays is told what is not saved. Which rows are selected is no change of a table; which are excluded, hidden, labelled, coloured or marked is. Reports are not counted, since they are run again from their tables.',
        '**Edit > Undo** (ctrl/⌘+Z, outside a text field) takes back the last change, thirty steps deep: in a table edits, deleted rows and columns, sorting and row states; in a report the options of its red triangles, Remove, Axis Settings, a filter or a relaunch (the report is run again as it was); and Close Report, which opens it again. Its tab comes to the front. **Edit > Redo** (shift+ctrl/⌘+Z, or ctrl/⌘+Y) does it again. In Graph Maker, ctrl/⌘+Z takes back Graph Maker\'s own changes first, as its Undo button does. A graph\'s size and the code shown are not steps.',
      ]),

      h('h2', 'Keyboard', 'keyboard'),
      el('table', null, el('tbody', null, ...[
        ['Grid', 'arrows move, with ctrl/⌘ to the edge of the table, and with shift they select a block; Home and End go to the first and the last column, Page Up and Page Down a page; Enter or F2 edits, typing replaces the cell, ctrl/⌘+Enter puts what is typed in the whole block; Tab moves right (Escape, then Tab, leaves the grid); Delete clears; ctrl/⌘+C, X and V copy, cut and paste; ctrl/⌘+D fills down; shift+space selects the rows of the block, ctrl+space its columns; ctrl/⌘+F opens Find (Enter and shift+Enter go to the next and the previous match, Enter in the Replace with box replaces and goes on, Escape closes it); ctrl/⌘+Z undo, shift for redo; ctrl/⌘+A selects all rows'],
        ['Anywhere', 'ctrl/⌘+K opens Search; ctrl/⌘+V outside a text field and the grid makes a table of the copied cells; ctrl/⌘+Z undoes the last change of a table or a report, shift+ctrl/⌘+Z or ctrl/⌘+Y redoes it (in a text field they undo its typing)'],
        ['Columns panel', 'arrows, Home and End go to a column and select it, with shift all between; ctrl/⌘ with an arrow goes on without selecting, and Space selects or lets go; ctrl/⌘+A selects all columns, Escape none; alt+up or down moves the selected columns; Enter opens Column Info; ctrl/⌘+C copies the selected columns; the down arrow goes from the filter into the list'],
        ['Menus', 'arrows move, open submenus and go to the menu beside; Home, End, or a letter for the next item that begins with it; Enter chooses; Escape closes. After a command, and after a dialog, the keyboard is where it was'],
        ['Tabs', 'left and right arrows, Home and End, along a group\'s tabs; ctrl/⌘+shift+left or right moves the tab; on the bar between two groups the arrows move it'],
        ['Dialogs', 'Enter is OK, Escape cancels; in a launch dialog Enter puts the selected columns in the first role that takes them, and Tab goes on to the roles. In a dialog\'s lists (the columns, a role\'s, the model\'s effects, a value order) the arrows, shift, ctrl/⌘ and Space select as in the Columns panel, Delete takes out what a role or a model has, and alt+up or down moves it along its list. Drag the title bar to move a dialog. A click beside a dialog leaves it open.'],
        ['Code', 'Shift+Enter runs a cell (or a report\'s edited code) and moves on; Ctrl/⌘+Enter runs it; Alt+Enter runs it and adds a cell; Tab and Shift+Tab indent and outdent; Ctrl/⌘+/ comments lines out and in; Escape, then Tab, leaves the editor'],
      ].map((r) => el('tr', null, el('td', null, el('strong', { text: r[0] })), el('td', { text: r[1] }))))),

      h('h2', 'The platforms', 'platforms'),
      p('Every analysis in the menus, with the statsmodels (and scipy) functions it uses.'),
      platformTable(),

      h('h2', 'Menu commands', 'commands'),
      p('The items of the menus that change or make tables rather than open a report.'),
      commandTable(),

      h('h2', 'The Python engine', 'engine'),
      p('Pyodide is CPython compiled to WebAssembly. The page starts it in a Web Worker as soon as it loads, with numpy, scipy, pandas, patsy and statsmodels, and this page\'s analysis package (smui/py/smui, plain Python that also runs outside the browser). The first visit downloads about 40 MB from the jsDelivr CDN, which the browser then keeps. Most predictive platforms (Decision Forest, Boosted Tree, Partition\'s CART method, K Nearest Neighbors and the others under Predictive Modeling, Text Analysis) use scikit-learn, which is loaded the first time one of them runs; Partition\'s own decision tree, Uplift and Neural are this page\'s numpy and scipy code, written from JMP\'s documented methods. Fit Many Models\' XGBoost and LightGBM methods load Pyodide\'s xgboost and lightgbm the first time one is ticked, and Text Analysis\'s Sentiment Analysis fetches the vaderSentiment package (MIT) from PyPI the first time it runs: one wheel, checked against the SHA-256 this page pins before it is installed.'),
      p('A table goes to the engine when an analysis needs it, and again when it has changed. Nothing is sent anywhere else: the files you open, the tables and the reports stay in this browser.'),
      el('div', { class: 'sm-engine-versions' }),

      h('h2', 'Differences from JMP', 'differences'),
      ul([
        'The numbers come from statsmodels and scipy. Where JMP has its own method (for example its Lack of Fit or its exact tests) the report says what is computed instead, and the Python shows it.',
        'JMP\'s scripting language (JSL) does not run here: **Python > JSL to Python** turns a script into Python, which the notebook runs; the reports\' Python scripts take the place of JMP\'s saved scripts.',
        'Where statsmodels has nothing like a JMP platform, the platform uses scikit-learn (forests, boosted trees, Partition\'s CART method, text exploration, Gaussian processes, partial least squares, normal mixtures, the learners) or this page\'s own numpy and scipy code written from JMP\'s documented methods (Partition\'s decision tree, Uplift, Neural), and its (i) text says where the method differs from JMP\'s.',
        'Bootstrap (from any report table\'s right-click menu) and the profiler\'s desirability and variable importance are computed with scipy.',
      ]),
      el('p', { class: 'sm-build', text: `Page build ${document.documentElement.dataset.build || ''}` }),
    );
    const upd = () => {
      const v = box.querySelector('.sm-engine-versions');
      const e = SM.engine;
      if (!v) return;
      v.replaceChildren(e.versions ? SM.report.kv(Object.entries(e.versions).map(([k, x]) => [k, String(x), 'text'])) : el('p', { class: 'sm-ob-note', text: `Engine: ${e.text}` }));
    };
    upd();
    SM.engine.on('status', upd);
  }

  function platformTable() {
    const rows = [];
    const menus = ['Analyze', 'Graph', 'DOE', 'Tables', 'Cols', 'Rows'];
    const all = SM.platforms.all().filter((p) => p.menu && !p.hidden).sort((a, b) => {
      const ma = menus.indexOf(a.menu.split('/')[0]), mb = menus.indexOf(b.menu.split('/')[0]);
      return ma - mb || a.menu.localeCompare(b.menu) || (a.order ?? 500) - (b.order ?? 500);
    });
    for (const p0 of all) {
      rows.push(el('tr', { id: `help-p-${p0.id}` },
        el('td', null, el('strong', { text: p0.label }), el('br'), el('span', { class: 'sm-ob-note', text: p0.menu.replace(/\//g, ' > ') })),
        el('td', null, p0.about || ''),
        el('td', null, ...(p0.uses || []).flatMap((u, i) => [i ? el('br') : null, el('code', { text: u })]))));
    }
    return el('table', { class: 'sm-platforms' }, el('thead', null, el('tr', null, el('th', { text: 'Platform' }), el('th', { text: 'What it does' }), el('th', { text: 'Backend' }))), el('tbody', null, ...rows));
  }

  function commandTable() {
    const menus = ['File', 'Edit', 'Tables', 'Rows', 'Cols', 'DOE', 'Analyze', 'Graph', 'Help'];
    const list = SM.commands.all().slice().sort((a, b) => menus.indexOf(a.menu.split('/')[0]) - menus.indexOf(b.menu.split('/')[0]) || a.menu.localeCompare(b.menu) || (a.order ?? 500) - (b.order ?? 500));
    return el('table', { class: 'sm-platforms' }, el('thead', null, el('tr', null, el('th', { text: 'Menu item' }), el('th', { text: 'What it does' }))),
      el('tbody', null, ...list.map((c) => el('tr', null,
        el('td', null, el('strong', { text: c.label.replace(/…$/, '') }), el('br'), el('span', { class: 'sm-ob-note', text: c.menu.replace(/\//g, ' > ') })),
        el('td', { text: c.about || '' })))));
  }

  SM.help = Object.freeze({ topics, render });
}(typeof self !== 'undefined' ? self : this));
