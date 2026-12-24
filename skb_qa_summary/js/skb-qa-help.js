/* ==========================================================================
   SKB QC SUMMARY: the (i) panels (resources/js/kvot-info.js)
   ========================================================================== */
'use strict';
/* eslint-disable no-unused-vars */

const infoTopics = () => ({
  page: {
    kicker: 'This page', title: 'SKB QC summary',
    lead: 'How far the QC review of the input data has come, read from the workbooks themselves. Choose or drop the Excel folder, the QC folder and the config folder, or the data folder that holds them.',
    sections: [
      { heading: 'What it reads', list: [
        '**Source workbooks** (the Excel folder): every sheet with an ID column and the three review columns QC reviewer, QC comment and QC status (or the older QA headings). Each row is a value.',
        '**Input-set exports** (the QC folder): one workbook per input set, with every value of the set and the workbook, sheet and row it was read from. Their values are traced back to the source rows and compared with what stands there now.',
        '**Calculation cases** (the config folder): the cases’ TOML files with link.toml and data.toml, which say which input sets a case reads.',
        '**Snapshots** saved by this page: earlier states of the review, to compare with.',
      ] },
      { heading: 'Finding the way', list: [
        'A **name** filters what is shown, a **number** opens the parameters it counts, and an **ID** opens the parameter: its value or time series, its review, its reference and what uses it.',
        'The browser’s **Back** undoes a filter, a change of tab or an opened parameter.',
        'On the keyboard, **/** goes to the search, and the arrows up and down go through the IDs of a list, with the opened parameter beside it going along.',
      ] },
      { heading: 'Folders', list: [
        '**Read again** looks in the same folders and reads what has changed since, and shows which parameters did. In Chrome and Edge the button says so by itself when a file has changed. Elsewhere a folder chosen by its dialog has to be chosen once more; one that was dropped does not.',
        'A folder that is **dropped** is read whole. From one that is **chosen**, or opened from an earlier visit, Chrome and Edge leave out some files and folders for their names and do not say so: those with one of the signs " * : < > ? | \\ (a slash in the Finder is a colon), and those that begin or end with a space, begin with ~ or end with a dot.',
      ] },
      { heading: 'Privacy', text: 'The files are read in this browser. Nothing is uploaded, even where the browser’s folder dialog speaks of uploading. Chrome and Edge can open a folder again on the next visit: for that the page keeps the folder’s name and the browser’s own handle to it, up to four of them, until they are forgotten with ×.' },
    ],
  },
  filters: {
    kicker: 'Filters', title: 'Narrowing what is shown',
    lead: 'Every view follows the filters. A list keeps what has any of the values chosen in it, and the lists combine: Status and Reviewer together keep one reviewer’s parameters of those statuses.',
    sections: [
      { heading: 'The lists', list: [
        'The numbers beside a list’s values are the parameters each would keep, with the other filters as they are.',
        '**Status** is the parameter’s, as the overview counts it: **Mixed** when its rows disagree.',
        'A parameter with any row that matches is shown whole: its status, its value and its remarks are those of all its rows. **Data points** lists the rows that match.',
        '**Folder** takes the folder’s subfolders along.',
        '**Input set** keeps the rows the set uses: traced from its export when one was read, otherwise the sheets data.toml names for its data files. **Case** keeps the rows of the input sets the case reads.',
        '**Checks** keeps the parameters under the checks of the overview, and **Changed** those that have changed since the state chosen under Compare.',
      ] },
      { heading: 'The search', list: [
        'It keeps the rows whose ID holds every word of it, whatever its case.',
        '**All texts** looks in the values, units, references, information, comments, reviewers and files as well.',
        'A **list of IDs**, copied from a column of a workbook and pasted into the search, keeps those parameters and names the ones it does not find.',
      ] },
    ],
  },
  status: {
    kicker: 'Overview', title: 'The share approved',
    lead: 'A parameter is an ID in a workbook: one row, or the rows of a time series. It is approved when every row of it carries OK-PSAR, OK-UPSAR or OK-FSAR.',
    sections: [
      { heading: 'Its status', list: [
        'The status its rows share, or **Mixed** when they differ, so a disagreement is shown rather than averaged away.',
        '**(Blank)** is a parameter with no status in any row.',
        'A status outside Preliminary, In review, OK-PSAR, OK-UPSAR and OK-FSAR is kept as written and listed after them, never counted as approved.',
      ] },
      { heading: 'The same ID in two workbooks', text: 'is two parameters: a variant’s workbook gives its own value, which the variant’s input set takes in place of the common one, and each value is reviewed where it stands.' },
    ],
  },
  matrix: {
    kicker: 'Overview', title: 'Who and where',
    lead: 'The parameters by status, for each reviewer, comment, folder, workbook, input set or calculation case.',
    sections: [{ text: 'A parameter with two reviewers is counted under both, and one that several input sets use under each of them, and a folder has its subfolders’ parameters too, so the lines can add up to more than there are. A number opens the parameters it counts; a name filters the page to it.' }],
  },
  attention: {
    kicker: 'Overview', title: 'What deserves a look',
    lead: 'Checks of every parameter. Choose one to see the parameters under it.',
    sections: [
      { heading: 'Needing attention', list: [
        '**Rows disagree on status**: a time series reviewed in part.', '**No status**, or a **status not in the list**, with the one it was most likely meant as.',
        '**More than one reviewer**: its rows name different people.', '**No reviewer named**, or **rows without a reviewer**.',
      ] },
      { heading: 'Worth a look', list: [
        '**Approved without a reference**: the sheet has a Reference column, and it is empty.', '**No value**: the sheet has a Value column, and it is empty.',
        '**Value or distribution at odds**: a value outside its min and max, a GSD that is not above 1, a std that is not above 0.', '**On several rows of a sheet**, with no time or the same time to tell them apart.',
        '**Same value approved elsewhere**: another workbook has the ID with the same values, and there it is approved.', '**Reviewer spelled in two ways**: the same letters with other signs or capitals.',
      ] },
    ],
  },
  params: {
    kicker: 'Parameters', title: 'One line a parameter',
    lead: 'Every parameter with rows that match, in the order of the workbooks. A heading sorts by its column, and Columns chooses which there are.',
    sections: [{ list: [
      'Numbers are shown to six digits here; the opened parameter, the data points and the exports have all of them.',
      'A time series shows its lowest and highest value and its number of time points.', 'The ID opens the parameter beside the list; ‹ and › go through the list from there.',
    ] }],
  },
  rowsview: {
    kicker: 'Data points', title: 'Every matching row',
    lead: 'One row per value, as it stands in its workbook. 500 rows are shown at a time; narrow the filters, or show more.',
  },
  books: {
    kicker: 'Files', title: 'Source workbooks',
    lead: 'Each workbook with rows that match the filters: its sheets, parameters, rows and their statuses, its reviewers, and how many input sets use its rows.',
    sections: [{ text: 'Open a workbook for its sheets, the input sets that use it, its parameters, and a comparison with another workbook. Column headings sort the list.' }],
  },
  sets: {
    kicker: 'Files', title: 'Input sets',
    lead: 'Each input-set export read: the parameter file a calculation case reads, value by value, with the workbook, sheet and row each value came from.',
    sections: [
      { heading: 'Traced to a QC row', list: [
        'A value is traced to the row its export names when that row holds its ID, and otherwise to its ID’s rows in that sheet, in order: a time series is exported a time point at a time.',
        '**By the delivery of raw data**: a value read from raw data has the QC row of its delivery, in a workbook whose IDs are the deliveries’ folders and files.',
        '**From raw data without a QC row**: no row was found for the delivery; the opened set says which name was looked for.',
        '**From workbooks not read**: the export names a workbook in an Excel folder that is not among those read: not added, or no longer there.', '**Not found in their workbook**: the workbook was read, but the row and its ID are no longer in it.',
      ] },
      { heading: 'Out of date', list: [
        'Each value traced is compared with what its row says now, number by number to twelve digits. A **value that differs**, one from a workbook not read or one not found in it makes the export out of date: it was made from workbooks as they no longer are, and making it again brings it up to date.',
        '**Moved by a constant** is a set built with a whole time series moved, so that every number differs by the same amount. That is not counted as a difference.',
        'Units are compared whatever way they are written, m3/kg or kg^-1 m^3. A **unit that differs** is said, but does not make the export out of date by itself.',
      ] },
      { text: 'The parameters and statuses are those of the traced rows that match the filters.' },
    ],
  },
  cases: {
    kicker: 'Calculation cases', title: 'Cases, their input and its QC',
    lead: 'Each case with the parameter files it reads, the input sets they are built as, and the QC state of the rows those sets use, among the rows that match the filters.',
    sections: [{ text: 'Where an export of a set was read, its rows are exactly those traced from it; otherwise they are the sheets of the set’s data files, as link.toml and data.toml name them. Open a case for its settings and how its input set is built, and to compare it with another.' }],
  },
  compare: {
    kicker: 'Compare', title: 'What differs',
    lead: 'One line for each parameter that says something else on the other side, in its value, distribution, unit, status, reviewer, comment or reference, or that is on one side only.',
    sections: [
      { heading: 'With an earlier state', list: [
        'A **snapshot** saves what every parameter says to a file, to keep beside the workbooks. Added later, alone or several at once, it shows what has changed since, and how far the review had come each time.',
        '**Before the last reading** is what the files said before they were read again.',
        '**Approved then and now, with another value** are the changes a status does not show: the value was approved, and has been changed without the status going back.',
        'Snapshots saved by older versions of this page hold statuses and reviewers only.',
      ] },
      { heading: 'Two workbooks, input sets or cases', list: [
        'Workbooks are compared ID by ID, input sets by the IDs of their parameter files, with the workbook each value is read from.', 'Two cases are compared by the input sets they read, and by their settings.',
      ] },
      { text: 'The filters narrow this list as they do the others.' },
    ],
  },
});
