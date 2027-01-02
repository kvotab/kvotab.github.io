# Changelog

## 0.1.24

Some forty faults found by a systematic search of the Data Browser, put right
on the site and here.

* Letters past ASCII come out right in HDF5 files that mark their texts as
  ASCII, as many programs do: `Gävle` and `µg/m³` were `GÃ¤vle` and `Âµg/mÂ³`.
  A file of 256 MB or more has them right too.
* Two files with the same thing in different units, Bq and mBq or years and
  days: the axes name every unit and each line has its own after its name. No
  values are converted. *Ratio* allows for the prefixes, and is not offered
  between two quantities.
* A table of one column with decimal commas is one column of numbers, not two,
  and the file's information says how it was read and what was left out.
* Whole numbers past 2⁵³ in JSON, XML and tables keep all their digits, and
  HDF5 whole numbers of 24, 40, 48, 56 and 128 bits are read. The longest are
  shown as text.
* The mean over realisations is of those that have a value, with a note of how
  many have not.
* Distributions that the file cuts off at a value are drawn cut off, and one
  that cannot be drawn says why.
* A chart's workbook has room for two million values and says what is not in
  it; it was cut off without a word before. Infinity is written as text.
* Opened now, and not before: HDF5 files named `.mat`, tables of more than 50
  columns without names, what only the second of two files has, and times and
  scales packed with LZF. Names in ZIP archives keep their letters.
* NumPy records in Fortran order, compounds of mixed byte order, and the
  comparison of 32-bit with 64-bit numbers are right.
* Smaller: named datatypes stand in the tree; limits from 0 on a log axis; line
  breaks in the legend of a `.fig`, and its images of three columns; the
  integral over times in several units.

## 0.1.23

* From the site: in a file that is read a piece at a time (from 256 MB, or as
  `hdf5Browser.readLazily` says), a row is marked as soon as it is chosen, and
  while its values are being read the view says so and dims the chart before
  it.
* From the site, defects put right in such files:
  * A picture, a table, a workbook or a script saved while the next chart was
    being read was of the chart in view, but had the name of the next.
  * A switch pressed meanwhile could draw the next chart with only those of
    its lines that had been read by then.
  * The axes set on the chart in view, or a preset saved from them, could be
    given to the next.
  * A row gone to from the search, the panel or a comparison could take the
    place of what had been chosen since.
* From the site: a file closed by the keyboard no longer takes the keyboard
  from where it has been moved since.

## 0.1.22

* More kinds of file. NetCDF (`.nc`, `.nc4`, `.cdf`), MATLAB (`.mat`, `.fig`),
  NumPy (`.npy`, `.npz`) and HDF5 under other names (`.hdf`, `.nxs`, `.h5ad`,
  `.h5mu`, `.loom`, `.keras`) open with a double-click; `.csv` and `.tsv` by
  *Open Together in Data Browser* in the Explorer's right-click menu; and *Add
  Files*, and a drop on a browser, take these and text tables, JSON, XML and
  files packed with gzip or zip.
* A view says that its file is on its way, and one whose last file has been
  closed has *Add Files* and a list of what opens.
* From the site: a new look. The chart's controls are in two rows, what is
  shown and how it is drawn, and *Export* at their right end has all that can
  be saved: a picture, the data as CSV or Excel, a Python script.
* From the site: *≠*, beside ∅ ∩ ∪, lists what differs between two files, or
  two groups: which values and by how much, what only one of them has, and the
  attributes. A line of the list shows both in the chart, and the list is saved
  as CSV or Excel.
* From the site: *Table* at a chart over time lists its lines under it: the
  peak of each and when it is, the value at a time typed or clicked, the share
  of the total and the integral.
* From the site: reference lines, a dose limit say, are added in the axes'
  window and drawn on every chart with an axis in their unit. The table of
  lines then says how near each peak is to them.
* From the site: arrays of three dimensions or more, a part at a time, with a
  slider for each of the others. Units, the scales along the dimensions, dates
  and packed numbers are read as the file gives them, by the conventions that
  NetCDF files follow. Vectors are drawn against their scale, or against any
  dataset as long.
* From the site: cells chosen in the table of values are added up and copied,
  and a table under it has the statistics of all the values, of the part shown
  and of the cells chosen.
* From the site: a search by what attributes say: `@unit`, `@unit=Bq`,
  `@=soil`.
* From the site: the tree keeps what is open, in view and selected in it when a
  file is added, closed or read again. A Shift-click takes all from the row
  selected to the one clicked, and ‹ and ›, or Alt and an arrow key, go back to
  what was selected before, and forward again.
* From the site: a file closed by mistake is opened again, with its place, by
  the line at the foot of the view or Ctrl+Z (⌘Z on a Mac).
* From the site: damaged files are read as far as they can be. What cannot be
  read is marked in the tree, with the reason in the panel, where it was shown
  as noughts or as whatever was in memory; charts, comparisons and exports say
  what they leave out. A file under 256 MB whose program was stopped before it
  had closed it is read whole where all of it is there, and has a mended copy
  to save.
* From the site: assessments of Ecolego 4, and of runs without output times, can
  be opened.
* From the site: a failure is told with its reason and what can be done about
  it. *Details* lists all that has gone wrong in the visit, and makes a report
  of it to copy; nothing is sent by itself.
* From the site: the help has a part for each subject, a search, and buttons
  marked (i) that open it where it is about what they stand by.
* From the site: a histogram of values with a long tail shows the bulk of them
  and says how many lie outside; the density drawn over a shifted log-normal
  distribution has the right area. One of numbers that are all below 1e-160, or
  beyond 1e155, had up to a million bars, which could stop the view.
* From the site: a chart copied, or saved as a picture, has the letters of the
  view and the whole of its legend, where long names lost their last letters.
* From the site: a file's tree is there sooner; it waited for a library that
  only several files in one tree need. A view of one file no longer loads that
  library, which took some 30 MB of memory.
* From the site, defects put right:
  * *Ratio*, with two files ticked, gave a line the ratio of the next one where
    a sub-group stood before it in its group.
  * A row found by a search in one file could select in another file, and a
    chart that took long could be drawn over what had been selected since.
  * A heatmap of more than 65,535 rows or columns was blank.
  * A text that begins with "=" became a formula in an exported workbook.
  * A file read a piece at a time lacked its yes/no values, the names of its
    enumerations, its 16-bit numbers and its links, which one read whole had.
  * A line too dark to be seen in a dark theme is drawn lighter there.
* A file closed in a view can be added to it again, and one closed there does
  not come back when it is written anew on the disk.
* A dimension of a dataset without a label was called "emsc" in a file read a
  piece at a time, and the attribute that lists a dataset's scales was shown as
  "[object Object]".

## 0.1.21

* From the site: a dataset's values are a table under its chart, with every
  value to scroll to, where the first hundred were shown as text. The time
  stands beside each row of a series, the columns are under the names the
  file gives them, an array of more dimensions is shown a slice at a time,
  and a line over the table says how many values there are, the least, the
  greatest and the mean. A value clicked is shown with every digit; *Copy*
  takes the table for a spreadsheet and *Download CSV* the whole dataset.
* From the site: a group selected lists what it holds, and a name there
  goes to that item in the tree. The path has each group on the way as a
  button, and a button that copies it.
* From the site: the tree by keyboard. Tab reaches it; the arrow keys, Home,
  End, Page Up and Page Down go from row to row, Right opens a group and
  then goes into it, Left closes it, a name's first letters go to it, Enter
  or Space selects the row and with Ctrl (⌘ on a Mac) adds it to the
  selection, Shift+F10 opens the row's menu, and / puts the keyboard in the
  search, from where Down goes to the first item found. A screen reader is
  told the rows, their levels, and which are open and selected.
* The tree's right-click menu has *Copy the path*, *Open every group below*
  and *Close every group below* beside *Save as HDF5…*.
* From the site: a right-click on a chart opens a menu: the chart copied, or
  saved as a PNG or SVG picture, its data as CSV or Excel, and for a time
  chart the Python that draws it. The page's help said so before, and
  nothing opened.
* A **?** at the files bar's right end, after the light/dark toggle, opens
  the page's help beside the page, with a section on the keys.
* From the site: a line under the search box says how many items were
  found, and the search follows its box. A word typed while another was
  being looked for left the tree showing the earlier word; the box emptied
  meanwhile had the tree filtered again by the word taken out; a tree drawn
  again, as when a file is added, was not searched again; and the
  "Searching…" line stayed on after a search was done.
* From the site: the bar between the tree and the chart, and the one under
  the chart, take the arrow keys once Tab has reached them, and Enter or a
  double-click puts one back; in an editor narrower than 720 px the tree is
  above the chart and not beside it.
* From the site: an XML file refused because its entities grow past what
  the parser allows is said to be that in the page's own words, "its
  entities expand to more text than the browser will read, a limit that
  guards against entity bombs", with the line and column, in place of the
  parser's "Maximum entity amplification factor exceeded".

## 0.1.20

* From the site: an XML file refused because its entities grow past what
  the parser allows, as an entity bomb does, says so in words for a reader,
  "Maximum entity amplification factor exceeded at line 1, column 25". The
  reason ended with ", see xmlCtxtSetMaxAmplification", the parser pointing
  at one of its own functions.
* Built from the site's files in their own folder, rb/, where they moved;
  what the extension shows is the same.

## 0.1.19

* From the site: the physical degradation states are drawn behind a chart
  from pale to dark blue as the concrete degrades, Intact and TP1 palest,
  and No barrier, which can follow Completely degraded and TP4, darkest.
  They ran from dark to pale, and No barrier was white, which drew no band
  in a light theme.

## 0.1.18

* From the site: the physical degradation states that newer result files
  name by time period, TP1 to TP4, are drawn behind a chart in the colours
  of Intact, Moderately, Severely and Completely degraded, in order, as a
  file with those names is. They were drawn in colours made from their
  names, four greens that could not be told apart.
* From the site, defects found when its page was rearranged:
  * A dataset whose index attribute is an empty list never finished its
    sheet in the Excel export, and its CSV began with an empty line; an
    index given as one string headed a column for each of its letters.
  * A group's chart, and a file being opened, stood still while the page
    was out of view, until it was looked at again.
  * A group whose rows could not be fetched was never fetched again.
  * A group of radionuclides marked `time_dependent` in lower case
    (`'true'`) was not drawn as a group.
  * Two MAT-files, figures, JSON or XML files told apart in a legend kept
    their ending, where two HDF5 files did not.
  * A file opened before h5wasm's script had come failed after five
    seconds.
  * A chart drawn in place of one over a background left that one's
    tooltip on the screen.
  * The drop overlay and the welcome called every file HDF5. They say
    files, and the welcome names the four kinds.
* An open in VS Code ends as every way of opening files on the page does
  (`showOpenedFiles`), in place of the extension's own copy of it.

## 0.1.17

* From the site: a file of the results of several domains, each a
  top-level group, may keep a domain's own time points beside `/time`, as
  `/time_<group>` (the doses, with a point on each side of a switch). A
  series of that group is drawn against them — as a dataset, in its
  group's chart, beside series of another group, in the Python script and
  in the selection saved as HDF5 — where it was cut to the length of
  `/time` and drawn against the wrong times. A file read lazily fetches
  those time points with `/time`.
* After a data preview (a dataset that does not vary over time, drawn by
  its values), a chart of one dataset over time, or of several, has the
  time chart's controls again: it kept the preview's, and with several a
  change of theme drew the preview over them.
* A group's chart has the same room for its legend whatever was drawn
  before it: after a dataset's chart it had the dataset's wider margin.
* The box that says a chart is loading is dark in a dark theme; it was
  white.
* The page's code is rearranged; what it does is otherwise unchanged.

## 0.1.16

* The files bar: *Add Files* stands at its right end, before the light/dark
  toggle, where the site's Open menu now is; with no file open, the hint
  before it reads on into it.
* ∅ ∩ ∪ (for two files ticked or more) are at the right of the tree's
  heading, *File Structure*, as high as the chart's lin/log, and drawn
  rather than typed: no font the page uses has the three signs, so each was
  taken from a font of its own, in sizes and at heights of their own.

## 0.1.15

* From the site: a distribution saved with the state of its random
  generator is drawn as the Python code that saved it draws it — numpy's
  random numbers, in its Latin hypercube order, through the same quantile
  functions — so the histogram shows the simulations' samples, iteration by
  iteration, as *Samples (as simulated)*. A distribution without a state is
  drawn at random as before.

## 0.1.14

* From the site: in the dark theme the Total line is drawn light, as is
  everything else drawn black (a radionuclide whose line is black, and the
  Total's CI and SEM bands), so it stands out against the dark chart. A
  chart already open follows when the theme changes, VS Code's or the
  page's own; the Excel chart and the Python script still draw it black.

## 0.1.13

* The files bar: the files open are boxes at the top of the page, where the
  file tabs were. A box's tick puts its file in the tree and the charts; its
  number is its place among the ticked files, the first drawn with full
  lines in a chart of several and the others thinner; a drag, or Alt with
  an arrow key, moves it; × or Delete closes it. *Add Files* comes after the
  boxes, and at the bar's right end ∅ ∩ ∪ (for two files ticked or more)
  and the light/dark toggle.
* From the site: the tree's search tries a term on whole paths when no name
  holds it, and there a star stands for slashes too: `Kd*Po` finds
  `Kd/…/Po`. In a large file it searches the names first and loads up to 200
  matches a file, so what it finds is shown.
* From the site: in a chart of exposed groups the drilled well has a colour
  of its own, a deeper blue than the garden plot's.
* From the site: a vector of 200,000 values can be the x axis others are
  drawn against; JSON, XML and MAT-files that held the page, or claimed
  sizes no file holds, open at once.
* From the site: the Total of a group of statistics comes from the
  `_total_` a summed result file keeps with it, the statistics of each
  iteration's sum, so its CI and SEM bands are drawn too.

## 0.1.12

* The extension is called Data Browser, as the page on kvotab.se now is: its
  name in the Extensions view, its commands (*Data Browser: Check for
  Updates*, *Data Browser: Show Log*, *Open Together in Data Browser*), the
  heading of its settings and its log. It is the same extension under its
  new name: it goes on updating itself, and its settings (`hdf5Browser.*`)
  keep their values.
* From the site: a dataset of numbers that is not a time series is drawn: a
  vector as a histogram or a scatter, a matrix as a heatmap, an array of
  three dimensions or more a slice at a time. Several selected are drawn
  together, a scatter with any vector of their length as its x axis.
* From the site: a MATLAB MAT-file or figure (`.mat`, `.fig`), a JSON or an
  XML file added with *Add Files*, under *All files*, opens as on the site:
  a MAT-file's variables, a figure's objects with the figure drawn, the
  values of a JSON or XML file as a tree. From the Explorer, as before, HDF5
  files and Ecolego assessments open here.

## 0.1.11

* From the site: a result file that keeps the attributes its datasets share
  (`time_dependent`, `probabilistic`, `unit` and `columns`) on their group
  alone is drawn as one that has them on every dataset: a series over time,
  with its unit on the axis, a probabilistic one as its iterations, and a
  summary's statistics columns with their band. A dataset's own attribute
  still comes first, and one whose name starts with `_`, such as an index
  beside the results, has only its own.

## 0.1.10

* A right-click in the tree opens a menu for the selection, and *Save as
  HDF5…* saves it as one HDF5 file through VS Code's Save dialog: its
  datasets at their paths, with their attributes and their groups', the
  file's times made the scale of its series, and values drawn from the
  distributions of its parameters and lookup tables. A selection with
  distributions asks first how many: 1,000, which are the values the
  histogram shows, or as many as you choose, up to 1,000,000. (On the site
  the same menu also sends the selection to the User Interface for
  statsmodels, which is not in VS Code.)
* From the site: a lookup table whose index is written as text
  (Kompartment's "0,100,1000") labels its histograms by point, where each
  character was a label of its own.

## 0.1.9

* An Ecolego assessment (`.eas`) opens in the browser, as on the site: a
  file for each run it keeps, written as an HDF5 result file in memory, so
  the tree, the charts, comparing two runs and the exports work on it. Of
  several runs, a list in the page asks which to open. It opens from the
  Explorer, through Add Files, Open Together and a drop, and is always read
  whole (up to 1 GB). Rewritten on disk, it opens the same runs again.
* A run of an assessment can be saved, from the Python dialog, as the HDF5
  file the script reads.

## 0.1.8

* The extension's icon is the HDF5 Browser's own, the one rb.html shows in
  its tab: the HDF Group's H, its crossbar cut through as their mark's is,
  in the kvot mark's three tones.
* From the site: an axis's unit can take a prefix, chosen beside its lin/log:
  *k* shows Bq as kBq, the values divided by 1000. A preset can carry one of
  its own. The Excel export writes the chart's values in the axis's units;
  CSV and the Python script keep the file's.
* From the site: the gear opens the axis presets in a window of its own,
  beside the chart and moved by its title bar: the chart's axes on top, to
  set by hand, and the saved presets below, each used with a click, edited,
  updated or deleted.
* From the site: Show Total, Same chart, Show Ratio and an iteration keep the
  preset that is selected, and a zoom carried from a linear time axis to a
  log one stays the stretch of time it was.
* From the site: a file's *Information*, shown when the pointer is over its
  tab, goes through the same sanitiser as the rest of a file's markup. A
  crafted file's could send the page elsewhere or load a stylesheet.

## 0.1.7

* From the site: the Excel exports of a chart and of a dataset are written as
  asked. Every cell's format was one style late (the header plain, the cells
  after it bold), no number format reached its cell, and Excel had to repair
  the file; the header is now bold, the numbers in their formats, and the
  file opens as it is.
* From the site: the normal and lognormal distributions of a parameter, the
  values the information panel draws of them and the curves laid over a
  chart, are exact in their far tails. The error function they rest on had
  its complement about three times too large beyond four and gave no number
  past 9.2; the normal's probabilities and percentiles are now taken from
  the complement, which keeps the lower tail's digits.

## 0.1.6

* From the site: a chart's *Python* button, among its controls, gives the
  chart as a matplotlib script that draws it from the HDF5 files, each line
  computed as the page computes it (a mean over realisations, the CI and SEM
  bands, Show Total, a realisation), in the page's colours, dashes, legend and
  axes. *Download* in its dialog saves it through VS Code's Save dialog, and a
  saved script can be opened from the message that says it was saved.
* From the site: a dataset whose name has markup in it is only its text in
  the Excel export (an `<img onerror>` in one ran in the page before), and a
  group whose name has a line break in it opens in the tree.

## 0.1.5

* The extension updates itself from kvotab.se. Twice a day (soon after
  VS Code starts, unless it looked in the last twelve hours, and every twelve
  hours while it runs) it reads the site's release note; a newer version is
  downloaded, checked and installed, and the window offers *Reload Window* to
  start it. *HDF5 Browser: Check for Updates*, in the Command Palette and the
  extension's gear menu, looks at once. `hdf5Browser.updates` (`install`,
  `notify` or `off`) says what a new version leads to, and VS Code's own
  Auto Update and Auto Check Updates settings, when off, hold it back.
* Only a release signed with kvotab's release key is installed: the note's
  signature covers the version and the package's SHA-256, and is checked
  with the key the extension carries.
* This is the last version to install by hand: the ones after it arrive by
  themselves.

## 0.1.4

* From the site: a group whose index list is Pathways or Exposed groups draws
  a chart of its members, as a Repositories group does, and their lines have
  colours of their own, in the hues of the PSAR dose and pathway charts.

## 0.1.3

* Several files dropped at once go into one browser, as its file tabs, also
  when no browser was open: VS Code opens a tab each and loads only the one
  it shows, and that browser now takes the others. The extension starts
  when VS Code has started (`onStartupFinished`), so it sees them opened.

## 0.1.2

* The extension's icon is kvotab's logo, the site's favicon (as rb.html's
  is now too, where it was SKB's).

## 0.1.1

* *Download Excel*: the chart is on white round and behind the plot, in the
  light theme's colours whatever the view is in; a background overlay's
  phases are lines along the time they span, which follow the time axis if
  its scale or limits are changed in Excel, in every panel.
* A view served by an older copy of the extension, still running after an
  update of the same version was installed over it, says to reload the
  window. Installing 0.1.0 over 0.1.0 had left "Download Excel" failing
  (`downloadChartDataAsExcel is not defined`) until the window was reloaded.
  Each release now has a version of its own, so VS Code keeps the old one
  running until the reload instead of mixing the two.

## 0.1.0

The first version: kvotab.se's HDF5 Browser as a VS Code editor for `.h5`,
`.hdf5` and `.he5` files, built from the site's own scripts.

* Files under 256 MB are read whole; larger ones a piece at a time by h5wasm in
  the extension host (`hdf5Browser.readLazily`).
* Open Together, Add Files, Save through VS Code's dialogs, reread on change.
* A file dropped on a browser, from the Explorer or the Finder, goes into it
  as another file tab (`hdf5Browser.addToOpenBrowser`, on by default).
* The header is the file tabs alone, standing on its line, with Add Files and a
  light/dark toggle at the right; the toggle's choice is kept in
  `hdf5Browser.theme` for every view, and `auto` follows VS Code's theme.
* No network: every library is bundled, checked against the site's pins.
