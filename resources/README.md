# Shared resources

What the site's pages share. Each tool's own files are in its own folder (the
[README](../README.md) at the top lists them); what is here is used by several
pages, or by every one.

| Path | What it is |
|---|---|
| `css/kvot.css` | the site's look: palette, fonts, header, footer and layout, in light and dark |
| `js/site.js` | the header, the menu, the footer and the theme switch that every page draws, and the list of the projects |
| `js/landing.js`, `js/landing-open.js`, `css/landing.css` | the landing page, `../index.html`: the projects' cards and the search over them, which `../404.html` has too, and opening a file from there in the project that takes it |
| `kvot-ab.vcf` | Kvot AB's contact details as a card for an address book |
| `js/kvot-errors.js`, `js/kvot-safe.js`, `js/kvot-actions.js`, `js/kvot-icons.js` | loaded on every page: how a failure is reported, the helpers used wherever outside data could be read as code, controls that name their action instead of carrying script, and the site's icons |
| `js/kvot-info.js`, `css/kvot-info.css` | the panel that an (i) beside a setting opens |
| `js/kvot-fullwin.js`, `css/kvot-fullwin.css` | a tool in the whole window, without the site's header and footer |
| `js/kvot-summary-tools.js`, `js/kvot-line-painter.js` | buttons on a `<summary>`'s line, and the coloured copy under a model editor's text |
| `js/xlsxwrite.js`, `js/kvot-hdf5-write.js` | writing Excel and HDF5 files in the page |
| `js/ode/`, `js/ode-core.js`, `js/ode-julia.js`, `js/facsimile-solver.js` | the ODE solvers several pages share: the package, its single-file builds (made by `../scripts/build-solvers.mjs`), and the stiff solver that facsimile.html and rtm.html drive |
| `js/rndecaydata.js`, `js/rndecaydata.xlsx`, `js/rndecaydata.m`, `js/rndecay.m` | ICRP Publication 107's decay data, and the workbook and the MATLAB scripts it is made from (`rndecaydata.m` writes `rndatatree.js` too); the external dose coefficients are put into both by `../rdc/scripts/fgr15.py` |
| `js/rndatatree.js`, `js/rndecaydatatest.csv` | the elements' data: names, atomic weights, densities and more, adapted from Wikipedia; the CSV file is a table of them that no script reads |
| `js/erf.js`, `js/erf.f` | the error function and its inverse, and W. J. Cody's CALERF that they follow |
| `js/rb-mat.js`, `js/rb-chart-axes.js`, `js/rb-handoff.js`, `js/rb-handoff-send.js` | the Data Browser's scripts that other pages load too: MAT-files, chart axes, and data handed from one page to another |
| `css/throbber.gif` | a copy of jstree's loading animation (`../vendors/css/jstree/throbber.gif`), which no page loads from here |
| `images/` | the kvot logo and the pages' icons, drawn by `../scripts/gen-*-icon.py`, and the pictures on the projects' cards that are no page's icon, drawn by `../scripts/gen-project-icons.py` |
| `tests/` | the shared test helpers, and the tests of what is shared and of the site as a whole: see [tests/README.md](tests/README.md) |

## Licence

Kvot AB's code here is under the site's MIT licence: see [LICENSE](../LICENSE).
The decay data are ICRP Publication 107's (© ICRP), the element data are
adapted from Wikipedia (CC BY-SA 4.0), and the solvers ported from
DifferentialEquations.jl carry their notice in `js/ode/julia/LICENSE`.
Everything the site uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
