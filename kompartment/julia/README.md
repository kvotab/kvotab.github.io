# Kompartment for Julia

Open a Kompartment model -- or an Ecolego project or assessment -- in Julia,
edit it, build it into equations, run it and save what it produced, as the
table or as the HDF5 result file the assessment tools read. The package is a
port of the Python package, made as fast as Julia can make it: the equations
are compiled to native code, the linear algebra is Julia's own, a model is
solved by the quickest of the solvers here, and probabilistic runs share the
threads. A run agrees with the Python package's to its tolerance; with parity
on (`Kompartment.set_parity!(true)`, or `KOMPARTMENT_PARITY=1`) it is that
package's run to the last bit on every bundled example -- the same equations
in the same order, the same steps -- which is how the two are checked.

```julia
using Kompartment

m = Kompartment.load("assessment.eas")          # or .eco, model.xml, .json, .json.gz, .zip
set_simulation!(m; non_negative=false)
res = run(m)
save(res, "assessment.h5"; blocks=["Well"], time_origin=2000)
```

## Installing

The package needs Julia 1.10 or later. From this directory:

```julia
using Pkg
Pkg.develop(path=".")        # or Pkg.activate(".") to work in its own environment
```

The first `using Kompartment` precompiles the package, which takes under a
minute; after that it loads in a fraction of a second, and a session's first
model runs without waiting for Julia to compile the package's own code.
Probabilistic runs, and a large model's derivative, use the threads Julia was
started with: `julia -t auto`, or `JULIA_NUM_THREADS`.

## Opening a model

```julia
m = Kompartment.load("examples/biosphere.json")   # .json, .json.gz or .zip
m = Kompartment.load("assessment.eas")            # an Ecolego assessment, project (.eco) or model.xml
m = from_json(text)
m = import_ecolego(bytes; file_name="model.eco")  # an Ecolego file's bytes

m.raw                       # the project, as the file holds it (an ordered dictionary)
simulation(m)               # its simulation settings, live
set_simulation!(m; end_time=1e6, solver="ros23")
save(m, "out.json")         # or .json.gz, or .zip
to_json(m)
```

Reading a file brings it into the shape Kompartment works on, as the
application does when it opens one: older key spellings renamed, the material
lists present, every block's dimensions written down, the units that follow
from the model filled in, and a category of realisations that names an output
point by its number given the time of it.

A file that has not the form of a model -- a number where the list of transfers
belongs, an object for a block's entries -- is refused before anything is made of
it, as the application refuses to open it and in its words: a `ModelShapeError`,
whose `message` says where in the file and what, and whose `problems` lists every
such place. So is a text, and a dictionary given to `Model` or to an analysis.

A model that keeps its lists of values in a data file beside it (`data_file`;
see the Guide's *A sample kept in a data file beside the model*), or a table's
curves read whole per realisation (`realisations` beside its points; the
Guide's *A table's curves, one per realisation*), keeps the links in `m.raw`; `project(m)` -- and so every run -- reads the lists from the
file, named from the model file's folder (or out of the archive, for a `.zip`
that carries it beside the model, as the application saves one), the SHA-256
checked first. `save`
keeps the links, the file named from wherever the model is saved. A
`Project` made from a dictionary with links nobody read is refused
(`resolve_data_links!(raw, folder)` reads them).

A list can be linked by hand, too, to a dataset of a file of your own that the
model's `data_file` names -- the dataset, the row of a matrix, and `start` and
`count` for a part of the row:

```julia
m.raw["data_file"] = Dict("path" => "samples.h5")
set_distribution!(m["Kd"], "pg"; at="Cs-135", values=Dict("h5" => "/samples/Kd", "row" => 3))
set_point_distribution!(m["Q"], 2, "pg"; values=Dict("h5" => "/curves/Q", "row" => 0, "start" => 1))
```

A link no engine could read -- a key other than `h5`, `row`, `start` and
`count`, no dataset, a row that is not a whole number of at least 0 -- is
refused as it is given, in the Python package's words; whether the file holds
what it names is said when the file is read.

An Ecolego file is imported as the application's *Import* reads it. What could
not come across is in `m.import_report`: `skipped`, `renamed`, `disabled`,
`warnings` and `counts`, and `m.import_report.summary` says it in words. Read
it before trusting the numbers.

## Editing a model

```julia
m = new_model("Two boxes")
add_nuclides!(m, ["Cs-137", "Sr-90"])         # half-lives from ICRP 107; the decay chains follow
add_compartment!(m, "Soil"; initial="1e10")
add_compartment!(m, "Well")
add_parameter!(m, "k", 0.05; unit="1/year")
add_transfer!(m, "Soil", "Well", "k")

m["Soil"].initial = "2e10"                    # a block's settings, checked as the application checks them
set_value!(m["Soil"], "5e9"; at="Cs-137")     # a value at one index
set_distribution!(m["k"], "logt"; min=0.01, max=0.1, mode=0.05)
rename_block!(m, "Well", "Lake")              # every equation and transfer end follows
m.simulation.end_time = 1e5                   # the settings, checked too
check_model(m)                                # what is wrong, in words
save(m, "two-boxes.json")
```

This is the Python package's editing API, in Julia's spelling: a function that
changes the model ends in `!`, and a block is `m["name"]` (or `block(m,
name)`, `get_block(m, name)` for `nothing` when absent), its settings
properties. Everything the Python package's *Model* edits is here: every
`add_*!` block, values per index and distributions, edits that follow every
reference through the model (`rename_block!`, `move_block!`, `delete_block!`,
`set_dimensions!`, `set_connection_end!`), index lists, their order
(`move_index!`) and scenarios, materials, half-lives and decay chains,
sub-systems and transports, groups
(`add_group!`, `set_group!`, `rename_group!`, `dissolve_group!`,
`delete_group!`, `shift_group!`; a group is named by its id,
`"group:Near.Wells"`, and `m.groups` lists them), derived outputs, review
records and `check_model`. The lists of a transfer, an inflow or a part of a
transport follow from the blocks it is connected to: `set_dimensions!` keeps one
to a sub-set of what those give it, where it stays while its ends and the lists
are edited, and refuses a list they do not have. The
values set per index go along to a list of the same family, and what no index is
left for is taken away. A sub-set has no index but those of the list it is a
sub-set of: `add_index!` refuses one that is not in that list yet, except for a
radionuclide, whose material is added with it. An index removed from a list goes
out of its sub-sets and of the pairs of the mappings to it and from it.

Every distribution but `pg`, a list of values, takes a truncation, by value or
by percentile: a run draws every value of a list, so one that is not wanted is
taken out of it. A `logn5` with a share above 1 has both of them in percent,
`p1=5` and `p2=95`.

A value the application would refuse throws an `EditError` in its words. The
edits are checked against the Python package's, the model's file after each one
byte for byte (`tools/edit_fixtures.py`, `test/model/edit.jl`).

A name in an equation means the block of that name in the sub-system it is
written in, and where there is none, the top level's; with a dot in it, it is a
block's full name. So a block of the top level cannot be read from inside a
sub-system that has one of the same name:

```julia
meant_by(m, "Kd", "NearField")                # "NearField.Kd" if there is one, else "Kd"
reference_to(m, "Kd", "NearField")            # what to write there to read "Kd"; an EditError where nothing does
read_from(m, ["Kd", "Q"], "NearField")        # those of some blocks that can be read from there
```

A name in the body of a function means what it means where the function is written,
wherever it is called from.

A name by which an equation reads another block is refused: a block called `Kd`
in a sub-system where `Kd` reads the one of the top level, or a rename, a move or
a sub-system taken away after which a name in an equation would mean a different
block. A name chosen here -- a moved block's where its own is taken, a new
block's when none is given -- is numbered past those. `move_blocks!` moves
several blocks at once, whichever order they are named in, and they go on reading
each other.

An app laid out on the model and the scenes drawn of it are kept in the file
as they are, and a block, an index or a list renamed follows into what they
name. Neither is made or changed here: see *What the Python package has and
this does not*.

## Running

```julia
res = run(m)                                   # the model's own settings
res = run(m; end_time=1e5, solver="ros23")     # any simulation setting, for this run only
res = run_file("examples/biosphere.json")

res.t                          # the output times
labels(res)                    # every series, named as the application's chart names them
res["Dose [I-129]"]            # one series
outputs(res, "Soil")           # the descriptors of one block's series (also kind=, nuclide=)
series_many(res, outs)         # several series at once: one pass over the run
total(res, "Soil")             # summed over its indices
maximum(res, "Dose [I-129]")   # (value, time)
to_dict(res); to_matrix(res)   # every series, by label or as a matrix
mass_balance(res)              # the audit, when simulation.mass_balance is on
summary(res)                   # solver, steps, time taken
print(run_log(res))            # the run log, as the application's Run log shows it
res.stats                      # the solver's counts
```

`on_progress=(fraction, t) -> ...` is told how far a run has come, and the time
it has reached: `NaN` for a model whose parts are solved one after another
(*Solving in parts*), which have no one time between them.

The solvers are ports of the application's: `ndf` (the default), `ros23` and
`dp45`. With `using OrdinaryDiffEq` loaded, the ids of the methods the
application took from DifferentialEquations.jl -- `fbdf`, `qndf`, `rodas5p`,
`radau5`, `kencarp4`, `trbdf2`, `rosenbrock23`, `tsit5`, `vern7`,
`auto_julia` and `fbdf_krylov` -- are solved by OrdinaryDiffEq itself, handed
the model's analytic Jacobian on its sparsity pattern; such a run agrees with
`ndf` to the tolerance, not to the bit. `auto` is DifferentialEquations.jl's
automatic choice here, as `auto_julia` is: an explicit method while the run
is not stiff and a stiff one once it is. (The application and the Python
package switch between methods of their own under that name.)

### Fast by default, or the Python package to the bit

By default the engine takes Julia's quickest way to an answer within a run's
tolerance:

- A model that asks for the Rosenbrock 2-3 (`ros23`) is solved by the NDF,
  which finished the bundled examples 3 to 24 times sooner, and closer to a
  tightly solved reference. Should the NDF not finish a run, the model's own
  solver runs it; `res.stats["solver"]`, `res.stats["asked"]` and the run log
  say which ran.
- The derivative's terms are merged into one entry per state and column read,
  each worked out from the values it reads with fused multiply-adds, so a call
  is one sparse product over far fewer entries than there are terms.
- A dense iteration matrix is factorised and solved by Julia's own LU, with
  vector instructions and fused multiply-adds.

In both modes, as in the app and the Python package, a model whose Jacobian
is constant -- a linear one -- takes one Newton iteration a step where
ode15s's rule takes two, and one whose Jacobian moves with the clock alone
keeps the rate it measured; not while the zero floor holds a state, where the
system is linear only in pieces.

`Kompartment.set_solver_policy!(:model)` (or `KOMPARTMENT_SOLVERS=model`)
keeps every model to its own solver. With parity on --
`Kompartment.set_parity!(true)`, or `KOMPARTMENT_PARITY=1` -- the engine does
exactly what the Python package does. Switch before building: a system takes
the setting when it is built, and a run when it starts.

## Solving in parts

A model whose radionuclides fall into groups with no path between them --
decay chains that never reach each other -- can be solved in those parts side
by side, each at the steps its own states need, as the application and the
Python package do it (`simulation.split`: `auto`, the default, `on` or `off`):

```julia
res = run(m; split="on")                 # one bin of parts per thread Julia has
res = run(m; split="on", threads=4)      # in four bins at most
res.stats["split"]                       # what was done, and why
```

The parts are tasks on Julia's threads (start Julia with `--threads=auto`),
not processes: a split starts in milliseconds and nothing is copied back. The
whole model is built first -- its Jacobian says where the parts are, and every
series is worked out on it afterwards -- then each bin of parts is built with
every other material switched off, solved on the output grid, and its states
filed back by name; the far-field paths keep the whole model's layers, and a
min/max or running mean comes back from the part it reads. With parity on, a
bin's run is the Python package's run of the same bin to the bit; a split run
agrees with the whole run to the tolerance.

`auto` splits when it expects that to be clearly quicker: a large model of
many parts before it has been timed, and afterwards by what a whole solve
took and what a split of it measured. A build is dear here beside a solve, and
builds side by side slow each other down, so auto also weighs how many bins to
pack the parts into, up to one per thread; until a split of the model has
measured what a part's build costs, it is taken to cost as much as the whole
model's. What it learns is kept by the model's layout in
`split-memory-julia.json`, in the package's scratch space in the Julia depot
(`KOMPARTMENT_CACHE` puts it elsewhere, `KOMPARTMENT_SPLIT_MEMORY=0` keeps
nothing).

Once a run of the model has been timed, `auto` solves each part apart, as the
application and the Python and C++ engines do: the threads take the parts one
after another, the largest first, up to sixteen a thread (past that they are
packed as above), and `stats["split"]["apart"]` says so. A bin takes at least
the steps its stiffest part needs, and often more, and every part in it takes
them all; a part alone takes only its own. It is held to the tolerances at
those steps, so a small amount that empties fast can be further off at an
output time than in a bin, within what the tolerances allow. Each part then
has a build of its own, which auto weighs here, as the Python engine does,
against the steps it is expected to save, and it keeps the bins where the builds
would cost more. A split asked for (`on`) keeps its bins.

A model is not split where that would be wrong or cannot work: a delay, a
snapshot or an event, which reach across parts without showing in the
Jacobian; a far-field path worked out semi-analytically; results at the
solver's own steps; a min/max of something read from more than one part; a
model with no materials to divide by, or one part; one thread.

## Saving results

```julia
save(res, "run.h5")                                   # every series, as the HDF5 result file
save(res, "two.h5"; blocks=["Soil", "Well"])         # the series of two blocks
save(res, "run.h5"; time_origin=2000)                 # /time counted from 2000
save(res, "run.csv")                                  # the application's table
save(res, "run.zip")                                  # the model and its run, as Save with results writes them
res = load_results("run.zip")                         # ... read back as a live run
to_csv(res)                                           # the table as text
```

The HDF5 file is the one the application's *Export to HDF5* writes, laid out
as Ecolego's result browser reads it (`/time`, `/IndexLists/...`, a group per
indexed block, a series per index); for the same numbers it is the Python
package's file to the byte. `blocks` names whole blocks; `outputs` picks
series one by one, as descriptors, labels or positions. `time_origin` moves
only `/time`: the series and the file's start and end times stay the run's.
For the tree itself, `results_tree(res, outputs)` and `write_hdf5(tree)`.

The archive is the application's *Save with results*: the model, the run
log, and the run's state vector at every output time with the recorders'
histories, so the application -- or `load_results`, here or in the Python
package -- opens it as a live run and works every series out from it. A
large model's run is much smaller this way than as every series.

With Tables.jl loaded -- as DataFrames, CSV.jl and the plotting packages load
it -- a run is a table, a `time` column and one per series:
`DataFrame(res)`, or `DataFrame(Kompartment.table(res, outputs(res, "Soil")))`
for some of them.

A probabilistic run goes into an archive beside its model as the application's
*Model with results* carries one (`results/sample/`), and opens there as the
sample it was: `write("run.zip", Kompartment.sample_archive(prob))`.

The application's `serve.py` can hand the page's runs to this package instead of
solving them in the browser. It starts
`julia --project=julia --threads=auto,1 -e 'using Kompartment; Kompartment.serve_stdio()'`
once and keeps it; the protocol is the Python package's (`kompartment.service`),
a run or a probabilistic run kept for the page and asked about included, and the
interactive thread is where a cancel is heard while every other thread solves.
It runs everything the page hands an engine: a run, a probabilistic run, a
tornado, a sensitivity design's runs, a replayed realisation, a calibration,
dy/dp, Check the run of a run it holds (`check_run`: the careful run solved
beside it and set against it here, only the report sent back), what the diagram
shows of a run it holds, *Where it goes*, what a scene's arrows carry and a
Profile part's chain (`held_and_carried`, `flow_account`, `scene_flows`,
`chain_profile`: worked out over its states, only they sent back), and an edit
worked
out over the states of a run it holds, held in its place.

## The built model

```julia
sys = build(m)                     # the equations, compiled
y0 = initial_state(sys)
dydt(sys, t, y)                    # the derivative
evaluate_algebraic!(sys, t, y)     # every algebraic value at (t, y)
values_at_start(m, "Soil")         # what a block and its settings come to at the first instant
values_at_start(m).warnings        # what is not a number there, where it starts, and whether a run stops on it
```

## Scenarios

```julia
runs = run_scenarios(m)                         # one run per scenario: scenario => Results
runs = run_scenarios(m, ["Present", "Drier"]; threads=2, end_time=1e5)
write_scenarios_hdf5(runs, "scenarios.h5")      # side by side in one result file
```

## Probabilistic runs

```julia
prob = run_probabilistic(m, 1000; seed=1, keep=["Dose"])   # on every thread Julia was started with
prob["Dose [I-129]"]                         # every realisation: realisations × times
prob.samples, prob.names                     # what was drawn, input by input
quantiles(prob, "Dose [I-129]")              # the 5th, 50th and 95th percentiles over time
realisations_mean(prob, "Dose [I-129]")
bands(prob)                                  # per series: quantiles, mean, sd, the median's intervals
summary(prob, "Dose [I-129]"; at=:peak)      # one output at one time as a distribution
what_drove(prob, "Dose [I-129]"; at=:max)    # which inputs the spread came from
save(prob, "realisations.h5"; time_origin=2000)   # every realisation, as the application's Save -> Realisations

tor = run_tornado(m; keep=["Dose"])          # each input swung alone to its 5th and 95th percentiles
tornado_table(tor, "Dose [I-129]")

gsa = run_gsa(m, "sobol", Dict("samples" => 500); keep=["Dose"])   # a sensitivity design's runs
gsa.gsa_design["u"]                          # each input's probability at every run
```

The design is drawn whole before any realisation runs, from the named streams
the application draws from -- Latin hypercube or random, correlations put in
by Iman-Conover -- so the values drawn are the application's and the Python
package's to the bit, and the answer does not depend on how many threads
share the work. The model is built once -- built again, it takes the code
compiled the first time -- and every realisation, the first with the rest,
runs on the threads, each on a copy of the built system that shares the
compiled code, its kept series read straight into the results. `seed` and `latin` are the
sampling's (1 and Latin hypercube by default; the model's own are
`simulation(m)["seed"]` and `simulation(m)["sampling"]`). `keep` names the
blocks or series kept, every endpoint by default; a sub-system's path among
them keeps what it holds -- its compartments, waste packages' inventories and
far-field paths -- added up in each realisation, one series of its own for each
index, as the application keeps a scene's shape standing for it
(`held_sums`). `threads`, `range` (a slice
of the design), `varied` and `progress=true` (a progress line) are as in
Python, and so are `on_progress=(done, total) -> ...`, after every realisation,
and `on_part=(done, total, part) -> ...`, while they are solved: how far along
the ones being solved are between them, in realisations. A realisation that
fails is recorded (its row NaN, `prob.ran` 0) and the run goes on.

A tornado, a sensitivity design and an input that moves with others -- by a
correlation or in a group -- read a list of values (`pg`) by the size of its
values, whatever order it is written in: the 5th percentile of a thousand is the
fiftieth from below. A list drawn at random on its own is read by its places, and
one read in order by the number of the realisation, so nothing can be made to move
with that one: `prob.stats["correlationProblems"]` says which correlation or group
it was left out of.

The realisations are kept at the output times, which every one of them was
reported at. `own_times=true` keeps each on its own times as well: the
solver's steps and the output times, as a run of the model reports them with
its output times spaced `both` (any other spacing is refused), so that a peak
narrower than the output times' spacing, at a time that differs between the
realisations, is seen where it is:

```julia
set_simulation!(m; spacing="both")
prob = run_probabilistic(m, 1000; seed=1, keep=["Dose"], own_times=true)
times_of(prob, 17)                           # realisation 17's own times (from 1)
own_series(prob, "Dose [I-129]", 17)         # the series at them
save(prob, "realisations.h5")                # every realisation on its own times
```

Each realisation's own times and series are those of the realisation replayed
as a run (`run_realisation`), to the bit, and at the output times they are
those of a run without `own_times`, at which the statistics and the bands are
read. The file then holds every realisation, and one by its number, on its own
times: `/time` a time × realisation matrix, each realisation's times first in
its column and zeros after them, with how many each has (`n_times`, or the
dataset `/time_n_times` for more than 4096 realisations), and every series laid
out the same way -- the Python package's and the C++ engine's file to the byte.
What a run is refused at for its size speaks for the output times only: the
steps come on top, and every state at each of them while a realisation runs.

Times are given in output-time positions from 1, or `:peak` (where the mean
peaks) and `:max` (each realisation's own peak).

A global sensitivity design (`run_gsa`, or `gsa=` to `run_probabilistic`) is
one of the application's methods -- `"morris"` (random walks, or SALib's
trajectories), `"radial"`, `"sobol"`, `"efast"`, `"rbdfast"`, `"ff"`,
`"dgsm"`, `"shapley"` -- laid out over the varied inputs, a correlation group
moving as one, each point read through the inputs' distributions; Shapley
draws through a Gaussian copula of the model's correlations.
`Kompartment.gsa_options` and `Kompartment.gsa_refusal` say what a method takes
and why it would refuse. The design is the Python package's to the bit
(`Kompartment.build_design`); the indices read off its runs are the page's, or
the Python package's `gsa_table`.

## Calibration and dy/dp

```julia
calibrate(m; targets=[Dict("output" => "Dose [I-129]", "when" => "peak", "value" => 1e-5, "scale" => "log")],
          variables=[Dict("key" => "Kd[I-129]", "lower" => 1e-4, "upper" => 1, "space" => "log")],
          method="lm")                       # or "nelder", "de"
r = run_sensitivity(m, ["Kd[I-129]", "geoTransit"])   # the states and dy/dp, integrated together
r.sens[1][3]                                 # d(state 3)/d(Kd[I-129]) at every output time
elasticity(r.y[3], r.sens[1][3], r.chosen[1]["value"])
```

`calibrate` searches the parameters (`variables_of(m)` lists them, by the
labels the page uses) for the values that put the endpoints at their targets:
Nelder-Mead, Levenberg-Marquardt or differential evolution, each step the
Python package's and the application's, `on_progress` hearing every
evaluation and `signal` stopping the search. Its answer says how well it knows
each value as well (`"precision"`: a standard error and a range of about 95 %,
a factor either way in the logarithm, and the correlations), from the misfit
left and the endpoints differenced along each value about the answer -- the
Python package's to the bit; `calibration_precision` works the same out at
values found elsewhere. `run_sensitivity` integrates the
forward sensitivity equations beside the model -- df/dp differentiated where
the model allows it, differenced otherwise -- and refuses, in words, what they
cannot carry: a jump in the state, a block that remembers the path of the run
where the rates read it, a semi-analytical far-field path, a parameter that
places a corner of the run.

## Speed

A model is built into Julia functions -- the values that never change, those
that follow the clock, those that read the state -- compiled once and called
through function wrappers, so the solvers themselves are compiled once for
every model. The derivative is one sparse product -- over the merged entries
by default, term by term in the application's order with parity on -- and
the Jacobian is the model's own, derived from its equations. The sparse
solves use the application's own sparse LUs (`src/solvers/sparselu.jl`), as the
Python package does.

The Python package's timing model -- 16 decay chains of 12 made-up nuclides
through 150 compartments, 28,800 states (`tools/bench.jl`) -- and the bundled
biosphere example, run one after the other on one machine, both warm (the
Python package's compiled code cached, the Julia package precompiled):

| | Julia | Python (compiled) |
|---|---|---|
| Build (and compile) | 0.11 s | 0.51 s |
| Solve, whole model | 1.3 s | 6.0 s |
| Every series to HDF5 | 0.7 s | 13.6 s |
| Biosphere example, 1,000 realisations, one thread / process | 0.52 s | 5.1 s |
| The same on eight | 0.11 s | 1.9 s |
| The timing model split into its 16 chains, four threads / processes | 0.78 s | 5.1 s |
| The same on eight | 0.61 s | 5.4 s |

The Julia rows above the split rows are the engine's default, fast mode; a
model built again takes the code compiled for it the first time (compiling
the timing model's took 0.07 s). The split rows are the Python package's
timing test and this package's, with `KOMPARTMENT_SPLIT_TIMING=1`
(`python/tests/test_engine_split.py`, `test/engine/split.jl`): each run from
the model to its results -- the whole model's build, the parts' builds and
solves, the states filed back -- with every part taking the same steps in
both (parity mode).

The bundled examples build in tens of milliseconds and solve in milliseconds.
Julia compiles the package's own code once, when it is precompiled; a model's
generated code is compiled when the model is first built, a fraction of a
second even for a large assessment, and taken again whenever the same model
is built again in the process. Each solver is compiled once for every model,
whatever a run's settings, recorders, events or progress callback, so a fresh
process does not compile it again: there `using Kompartment` takes about half
a second, and a bundled example's first result, opened from its file and
saved as HDF5, about a third of a second more -- most of it compiling the
model's own equations.

Started with several threads, a large model's derivative is shared out between
them, row by row; the sums are the same, so the run is the same to the bit. It
is shared from 250,000 terms: below that, waking the threads costs more than
they save.

## A script from the file to the result file

```julia
# julia --project=path/to/kompartment/julia --threads=auto run_model.jl assessment.eas
using Kompartment, Printf

source = get(ARGS, 1, "assessment.eas")
blocks = ["Well", "Sea"]          # the blocks whose series go into the file; `nothing` for every series
time_origin = 2000.0              # the file's /time is the run's time less this
probabilistic = false

m = Kompartment.load(source)
m.import_report === nothing || println(m.import_report.summary)   # what an Ecolego import left out
set_simulation!(m; non_negative=false)     # the simulation's "Cannot go negative" switched off

if probabilistic
    sim = simulation(m)                    # the model's own sampling, where it says
    prob = run_probabilistic(m, 1000; seed=get(sim, "seed", 1), latin=get(sim, "sampling", "latin") == "latin",
                             keep=blocks, progress=true)
    save(prob, splitext(source)[1] * "_probabilistic.h5"; time_origin)
else
    res = run(m; on_progress=(f, t) -> @printf("\r  %5.1f%%  t = %.0f", 100f, t))
    println("\n", summary(res))
    save(res, splitext(source)[1] * ".h5"; blocks, time_origin)
end
```

## What the Python package has and this does not

- **Solvers**: SciPy's; `auto` is DifferentialEquations.jl's automatic choice
  here rather than the application's own switching solver.
- **Probabilistic analysis**: the indices read off a global sensitivity
  design's runs (`gsa_table`; the designs and their runs are here), the
  distribution-free measures of *What drove it* (`family="distribution"`) and
  screening realisations by categories.
- Writing an Ecolego project (`.eco`), validating through the application's
  own checks in Node, the App designer, and reading or writing data tables.
- **Scenes**: the Python package's `add_scene`, `add_scene_shape` and the
  rest. A model's scenes come through an edit and a save unchanged but for
  the renames they follow.

## How it agrees with the Python package

The engine is checked against the Python package's, with fixtures the
`tools/` scripts write from it (into a directory outside the repository):

| Check | Tool, then test |
|---|---|
| Layout, invariant values, initial state, derivative at five states; what is said of files with something odd in them, and of what is no number at the start | `tools/engine_fixtures.py DIR`, `KOMPARTMENT_ENGINE_FIXTURES=DIR julia --project=. test/engine/parity.jl` |
| Whole runs: steps, times, every series and its unit, the CSV | `tools/run_fixtures.py DIR`, `KOMPARTMENT_RUN_FIXTURES=DIR julia --project=. test/engine/runs.jl` |
| The solvers, step by step | `test/solvers/runtests.jl` (fixtures included) |
| The application's sparse LUs: every choice, formation and solve | `tools/sparse_fixtures.py DIR`, `KOMPARTMENT_SPARSE_FIXTURES=DIR julia --project=. test/solvers/sparselu.jl` |
| The far-field pathway | `tools/farfield_fixtures.py DIR`, `KOMPARTMENT_FARFIELD_FIXTURES=DIR julia --project=. test/engine/farfield.jl` |
| A model opened and written: normalisation, units, stamps, files written by hand | `tools/model_fixtures.py DIR`, `KOMPARTMENT_MODEL_FIXTURES=DIR/text julia --project=. test/model/normalise.jl` |
| Transports and unit literals: expansion, derivative, runs | `tools/model_fixtures.py DIR` (and `engine_fixtures.py`, `run_fixtures.py` on its models), `KOMPARTMENT_TRANSPORT_FIXTURES=DIR julia --project=. test/engine/transport.jl` |
| Editing: the model's file after every edit, and every refusal | `tools/edit_fixtures.py DIR`, `KOMPARTMENT_EDIT_FIXTURES=DIR julia --project=. test/model/edit.jl` |
| Solving in parts: the partition, every plan and refusal, split runs to the bit | `tools/split_fixtures.py DIR`, `KOMPARTMENT_SPLIT_FIXTURES=DIR julia --project=. --threads=4 test/engine/split.jl` |
| Probabilistic runs: distributions as a file may write them, every draw, every realisation, the analysis, the result files | `tools/prob_fixtures.py DIR`, `KOMPARTMENT_PROB_FIXTURES=DIR julia --project=. --threads=auto test/engine/probabilistic.jl` |
| Sensitivity designs, every step of a calibration, Check the run, dy/dp and the refusals | `tools/analysis_fixtures.py DIR`, `KOMPARTMENT_ANALYSIS_FIXTURES=DIR julia --project=. test/engine/analyses.jl` |
| The Ecolego importer | `tools/eco_fixtures.py DIR`, `KOMPARTMENT_ECO_FIXTURES=DIR julia --project=. test/importers/test_eco.jl` |
| The HDF5 files, byte for byte | `tools/hdf5_fixtures.py DIR`, `KOMPARTMENT_H5_FIXTURES=DIR julia --project=. test/io/test_hdf5.jl` |

Each tool runs on the Python package (`PYTHONPATH=../python`), and some of them
take cases drawn at random with the generators of that package's own tests; how
many, a variable of the environment says: `KOMPARTMENT_EDIT_FUZZ`,
`KOMPARTMENT_LISTS_FUZZ` and `KOMPARTMENT_NAMES_FUZZ` for the edits,
`KOMPARTMENT_OPENING_FUZZ` for the files opened, `KOMPARTMENT_MALFORMED_FUZZ` and
`KOMPARTMENT_START_FUZZ` for what an engine says, `KOMPARTMENT_DISTRIBUTIONS_FUZZ`
and `KOMPARTMENT_DESIGN_FUZZ` for the distributions and the designs. `julia
--project=. test/runtests.jl` runs every test file, each parity test where its
variable is set and the rest of it regardless. These tests switch parity on.

What the diagram, *Where it goes* and a scene's arrows show of a run
(`test/engine/flows.jl`), and
a Profile part's chain (`test/engine/profiles.jl`), are checked against the browser
itself, with no tool to run: `../test/fixtures/flows.json` and
`../test/fixtures/profiles.json`, which `node test/flows-fixtures.mjs` and `node
test/profiles-fixtures.mjs` write from the application's folder, hold the browser's
own states and what it read from them, and every number read here from those
states is the browser's to the bit. A kept run's outputs sent a block at a time
(`test/io/service.jl`) are the application's, list for list:
`../test/fixtures/byblock.json`, which `node test/byblock-fixtures.mjs` writes. And
what is said of a file that has not the form of a model (`test/model/modelshape.jl`)
is what the application says of it, word for word: a thousand of them, one for every
place the format has, in `../test/fixtures/modelshape.json`, which `node
test/modelshape-fixtures.mjs` writes.

What a name in an equation means, and the order the values of a block are worked
out in where it reads itself at another index, are held to the equations
themselves (`test/engine/scopes.jl`): 200 models made by chance, or
`KOMPARTMENT_SCOPES_FUZZ` of them, the ones the application's own test makes from
the same seeds, in which every value, every derivative and every entry of the
Jacobian is worked out a second time by the test's own reading of the rules.

With parity on, every bundled example runs to the same bits as the Python
package, sparse ones too: both factorise with the application's own LUs. A
dense matrix of more than 200 states is each package's own LAPACK, which can
round differently, so such a run agrees to the tolerance, as two machines do.

The default, fast mode is held to parity mode's accuracy instead
(`test/engine/fast.jl`): every bundled example is solved to a far tighter
tolerance, and its fast run must come within three times parity mode's error
of that, or ten times the run's own tolerance.

Some things needed care to come out the same. The model's arithmetic calls
the C library, as numpy does, rather than Julia's own `exp`, `log` and `^`,
which round differently for a few arguments in a hundred; numpy's shortcut for
a power of 2, 0.5 or -1 is taken where numpy takes it; the minimum and maximum
keep the first of equal values, but put −0 below +0, as numpy and JavaScript
do; the time grid and the solvers' step-size formulas use the application's
own JavaScript arithmetic.
