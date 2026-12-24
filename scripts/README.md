# Scripts

Generators and builds that belong to no single tool. A tool's own scripts are
in its folder's `scripts/` (`dose_coefficients/scripts/`, `sudoku/scripts/` and
so on).

| Path | What it is |
|---|---|
| `build-solvers.mjs` | builds the solver packages in `../resources/js/ode/` into their single-file forms (`ode-core.js`, `ode-julia.js`) and into Kompartment's copy; with `--check` it writes nothing and fails if anything is stale |
| `build-ode-julia.mjs` | the older name of the same build, kept so that commands written for it still work |
| `gen-esdirk-tableaus.py`, `gen-explicit-rk-tableaus.py`, `gen-radau-tableau.py`, `gen-rodas5p-tableau.py` | write the coefficient tables of the solvers ported from DifferentialEquations.jl (`../resources/js/ode/julia/solvers/`) from the Julia sources |
| `gen-ode-default-ref.jl`, `gen-ode-julia-ref.py` | reference solutions for the shared solvers' tests, from DifferentialEquations.jl and from SciPy |
| `gen-gsa-ref.jl`, `gen-salib-ref.py` | what GlobalSensitivity.jl and SALib make of fixed samples, for Kompartment's ports of them to be checked against |
| `gen-kompartment-landscape-map.py` | draws the map under Kompartment's landscape example |
| `build-phreeqc-wasm.sh` | compiles the USGS's IPhreeqc, unchanged, to WebAssembly in `../vendors/phreeqc/` |
| `gen-*-icon.py`, `gen-kvot-touch-icon.py`, `kvot_icon.py` | draw the pages' icons in `../resources/images/` |
| `gen-project-icons.py` | draws the pictures of the other projects, for their cards on the landing page, into `../resources/images/` |
| `tool-repos/` | `build.py` and a list per tool, which make a repository of its own, out of this one, for each tool that has a list: [tool-repos/README.md](tool-repos/README.md) names them |
