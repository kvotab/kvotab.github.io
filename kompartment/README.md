# Kompartment

Compartment modelling in a browser tab. Draw the boxes, say what flows between
them, press Run: a system of ordinary differential equations is assembled from
what you drew, integrated by a stiff solver, and plotted.

No build step, no dependencies, no server-side code — `index.html` and the
files beside it are the whole of it.

```sh
python3 serve.py          # http://localhost:8080/
```

(Do not open `index.html` by double-clicking. Browsers refuse to load ES
modules from a `file://` page, so you get the toolbar and nothing behind it.)

Served this way it can also solve runs on the Python engine in `python/`, the
Julia one in `julia/` or the C++ one in `cpp/`, chosen beside Run (`python3
serve.py --engine julia` to start on Julia): see *Solving on an engine on this
machine* in the Guide. The
server says what an engine still needs, offers to set it up when started in a
terminal, and `python3 serve.py --setup` does it without asking.

Published, it answers at two addresses: `kompartment.html` one level up frames
it in the site's own header and footer, and this directory serves the same tool
on its own. Both wear the site's palette (`?brand=plain` for the tool's own
neutral one), and one query parameter is what the difference is made of:
`?chrome=` tells the tool that a page has a header and a footer of its own, so
it insets itself between them and hands over its light/dark switch. See
`css/theme-kvotab.css` and `src/ui/start.js`.

## Only Kompartment

To fetch Kompartment without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set kompartment resources vendors
cd kompartment
python3 serve.py
```

Served by `serve.py`, the tool uses this folder alone. `resources/` and
`vendors/` are for `kompartment.html` at the top of the repository, which frames
the tool in the site's header, footer and fonts when the top folder is served
(`python3 resources/tests/serve.py 8000`). The other pages come along, but each
needs its own folder, and the history is left out (drop `--depth 1` to have it).

The far-field tests compare with FARF31's model and its reference results only
when its folder is there, and leave those comparisons out otherwise. To have
them, add it:

```sh
git sparse-checkout add farf31
```

## What it is for

The kind of model a radiological safety assessment is made of: inventories in
becquerels moving between compartments over a hundred thousand years, indexed
by radionuclide and by landscape object, with decay chains, solubility limits,
discrete events and a far-field pathway. It reads the project files those
assessments are usually written in (`.eco` and `.eas`), so an existing model
can be opened, run and compared rather than retyped.

Ten worked examples ship with it, and thirteen test problems from the numerical
literature — open one from the start window, from the list at the top, or with
`?model=biosphere.json` in the URL.

## What is in the box

- **A graphical editor.** Compartments, transfers, expressions, parameters,
  lookup tables, sub-systems and transports, on an SVG canvas with undo.
- **N-dimensional models.** Index lists turn one drawn block into a block per
  combination of indices; decay chains, landscape objects and scenarios are
  all just dimensions.
- **Eighteen solvers.** Numerical differentiation formulas as the default, a
  Rosenbrock (2,3) pair and Dormand-Prince (4,5) written here; twelve by way of
  DifferentialEquations.jl, stiff and non-stiff, two of which switch between the
  two as they run; and three of SciPy's through Pyodide, as an independent
  check.
- **An analytic Jacobian**, differentiated from the model's own equations, with
  the sparsity pattern the model implies. It is what makes tens of thousands
  of states practical.
- **Probabilistic runs** over every core: Latin hypercube sampling, rank
  correlation, tornado plots, R²/SRC/PCC/S₁, and a replay of any single
  realisation.
- **A parameter sweep**: the model at each of a row of values of one input, or of
  two, drawn as a curve or as a curve for each value.
- **Every input in one table**, filtered, typed in, and pasted into out of a
  spreadsheet.
- **Unit checking** on every equation, with SI prefixes and unit literals.
- **Results** as CSV, as HDF5 in the shape the assessment tools read, or as a
  project archive with the run beside it.
- **An app designer.** Drag sliders, number fields, drop-downs, switches,
  charts, values, gauges, bar charts, tables, pictures, panels and tabs onto a
  page over the model; *Run app* then shows that page and nothing else, and
  every change to a control runs a copy of the model at the controls' values.
  *Run the spread* samples the uncertain inputs there, for percentile bands and
  percentiles. Seventeen styles, from Swiss to Terminal. The app is saved in
  the model file, follows every rename, and goes to anyone as a link that
  carries the whole model.
- **A Python package** that reads a model into objects, edits it by the same
  rules as the editor — a rename follows every reference, a delete is refused
  while something reads the block — writes it back, and runs it outside the
  browser with the same equations and solvers: deterministic, scenario,
  probabilistic and sensitivity runs, calibration, and the same result files.
  See [python/README.md](python/README.md).

- **A place to begin.** A start window with a picture of every example and the
  files opened lately, the first model step by step, and ⌘K for everything the
  tool does, by name.
- **Work that is not lost.** Every window keeps a draft of its model in the
  browser, a model replaced by another is put aside, and a reviewed block can be
  locked against changes.
- **Verify the installation.** Twenty-two problems whose answers are known without
  the tool, solved where it runs — in the browser, or on an engine on the same
  machine — and set against the exact values, with a record of it as a Word
  document, a web page or LaTeX.

## Documentation

| | |
|---|---|
| [GUIDE.md](GUIDE.md) | The user guide. Start at *Your first model*. |
| [INTERNALS.md](INTERNALS.md) | How it works. |
| [python/README.md](python/README.md) | Working on a model from Python. |

Both are readable inside the application, on the **Help** tab, with a width
control for the reference tables.

## Tests

```sh
node test/run.js
node test/lint.js
cd python/tests && python3 -m unittest
```

The numerical tests check against closed-form solutions and published
benchmarks — exponential decay, the Bateman equations, the Robertson problem,
harmonic-oscillator energy — never against a previous run of this code. Those of
*Verify the installation*, on the Help tab, are among them, and can be solved by
anybody in their own browser. The tests of the page itself are in
`resources/tests/site/`.

## Licence and provenance

Kompartment is released under the MIT licence; see [LICENSE](LICENSE).

The numerical methods are published ones, implemented here from their
descriptions and cited where they are implemented: Shampine & Reichelt (1997)
for the numerical differentiation formulas and the Rosenbrock pair, Dormand &
Prince (1980) for the explicit pair, Hairer & Wanner (1996) for the step-size
and order strategies, Gilbert–Peierls for the sparse LU. `src/ode/julia/` is a
port of solvers from [OrdinaryDiffEq.jl][sciml], which is MIT licensed, with the
GMRES of Krylov.jl in one file, which is under the Mozilla Public License 2.0; the
notices are in `src/ode/julia/LICENSE`. `src/domain/gsa.js` is a port of the
methods of [GlobalSensitivity.jl][gsa], with the parts of KernelDensity.jl,
Interpolations.jl and ComplexityMeasures.jl they use, all MIT licensed; the
notices are in `src/domain/gsa.LICENSE`. `src/domain/salib.js` is a port of
methods of SALib, MIT licensed too; its notice is in `src/domain/salib.LICENSE`.
The far-field pathway follows the formulation in *SKB TR-19-06* Appendix B, with
Chapter 3 of *TR-90-01* behind it. *About Kompartment*, on the Help tab, lists all
of it with the licences.

The radionuclide data is ICRP Publication 107.

Kompartment reads the `.eco` and `.eas` project files of the Ecolego desktop
tool so that existing models can be opened here. It is an independent work,
and is not affiliated with or endorsed by that tool's publisher.

[sciml]: https://github.com/SciML/OrdinaryDiffEq.jl
[gsa]: https://github.com/SciML/GlobalSensitivity.jl
