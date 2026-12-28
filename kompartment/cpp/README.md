# Kompartment's engine in C++

Build a Kompartment model into equations and run it, from the command line or
behind the application's local server, as fast as the machine allows. The
engine is a port of the Julia package (`../julia`), which is a port of the
Python package and the application: the same model file, the same equations in
the same order, the same solvers taking the same steps. With parity on it gives
the Julia package's run in parity mode -- which is the Python package's -- to
the last bit; that is how it is checked. (The application's own run differs in
the last digits, as the Python package's does: V8's `Math.pow`, which chooses
each step size, rounds differently from the C library's.) Without parity (the
default) the same run is taken the quickest way, and agrees to the run's
tolerance.

Nothing waits for a compiler when a model is opened. Where the other engines
write a model's equations out as source code and have it compiled -- a fraction
of a second in the browser, seconds in Julia, a minute the first time in Python
-- this one compiles each statement into a short program of vector
instructions, in microseconds, and runs those a block of elements at a time. A
bundled example is read, built and solved in a few milliseconds, the process's
start included.

```sh
cmake -S . -B ~/.kompartment/cpp -DCMAKE_BUILD_TYPE=Release
cmake --build ~/.kompartment/cpp -j
~/.kompartment/cpp/kompartment-cpp ../examples/biosphere.json --csv biosphere.csv
```

## Building

A C++20 compiler and CMake 3.20. There is nothing else to install: the engine
has no dependencies. Where zlib is found, the archives it writes are compressed
with it; without it they are stored. It is written in standard C++ and has
been built and tested with Apple Clang 21 on an Apple-silicon Mac; the build
file has the settings for GCC and for Visual C++, which have not been tried.

Build somewhere outside this folder -- the line above uses the place
`serve.py` looks in and builds into. Options:

| Option | Default | |
|---|---|---|
| `KOMPARTMENT_NATIVE` | `ON` | Compile for this machine's processor. Turn it off for a program that is to run on other machines. |
| `KOMPARTMENT_SANITIZE` | `OFF` | The address and undefined-behaviour sanitizers, for the tests. |
| `KOMPARTMENT_EXCLUDE` | | A regular expression: sources and tests whose paths match are left out. |

The build writes a stamp of the engine's sources and of how they were compiled
(`tools/build_stamp.cmake`): what auto learns about splitting a model is kept
by it, so that what one build measured is not taken to hold for another.

The arithmetic is never the compiler's to rearrange: nothing is contracted into
a fused multiply-add unless the code asks for one, and no flag lets a sum be
reordered. That is what makes a run reproducible to the bit across compilers
and across the engines.

## Running a model

```
kompartment-cpp model.json [--csv out.csv] [--h5 out.h5] [--repeat n] [--split auto|on|off] [--threads n] [--parity]
kompartment-cpp model.json --probabilistic n [--seed s] [--own-times] [--h5 out.h5 [--want all|mean|k]] [--threads n] [--parity]
                [--large] [--most-bytes size] [--asked-bytes size] [--progress]
kompartment-cpp model.json --scenarios [--h5 out.h5] [--threads n] [--parity]
kompartment-cpp project.eco --import out.json
kompartment-cpp --serve
kompartment-cpp --version
```

The model is a Kompartment model file (`.json`), or an Ecolego project
(`.eco`), assessment (`.eas`) or model XML (`.xml`), imported as the Julia
package's `load` imports one: what the import left out, renamed or switched off
is said before the run. A model file that has not the form of one -- a number
where the list of transfers belongs, an object for a block's entries -- is
refused before anything is made of it, with where in the file and what, in the
words of the application when it refuses to open it. `--import out.json` writes
the imported model instead -- the importer's project, byte for byte the Julia
package's -- says what the import did, and runs nothing. The program says what it ran
-- the states, the time to read, build and solve, the solver and its steps, and
what a split did -- and with `--csv` writes every output as the application's
results table has them. `--repeat` runs it again, for timing. `--split` sets
the model's *Split into parts* for the run, and `--threads` the most threads a
split, a probabilistic run or scenarios use (the machine's cores by default).
`--h5` writes the HDF5 result file the application's *Export to HDF5* writes,
byte for byte the other engines' for the same run. `--probabilistic n` runs n
realisations over the model's distributions and says how it went; its file is
*Save → Realisations*: every realisation as float32, their mean, or one by
number (`--want`). `--own-times` keeps each realisation on its own times as
well -- the solver's steps and the output times, as a run of a model whose
output times are spaced `both` reports them (any other spacing is refused) --
so that a peak between two output times is seen where it is; the file then
holds every realisation, and one by number, on its own times: `/time` a time ×
realisation matrix, each realisation's times first in its column and zeros
after them, with how many each has (`n_times`, or the dataset
`/time_n_times` for more than 4096 realisations), and every series laid out
the same way, as SKB's result files hold the solver's steps of each
iteration. Their mean is on the output times. A probabilistic run holds what it
keeps of its realisations until it is done, and is sized as the application
sizes one for a tab: in double while that fits in a gigabyte, else as float32,
and refused past a gigabyte even so -- unless `--large`, the dialog's tick box,
which lets it come to 4 GB. `--most-bytes` and `--asked-bytes` put other sizes
in their place, as the application does for an engine on its own machine (an
eighth and half of the memory): `--large --asked-bytes 16G` holds up to 16 GB,
as float32 past the gigabyte. A size is bytes, or K, M, G or T of 1024
(`512M`, `1.5G`), as the engine gives sizes; `--asked-bytes` is never less
than `--most-bytes`. The Python and Julia packages' `run_probabilistic` take the
same as `large`, `most_bytes` and `asked_bytes`. `--progress` says how far a
probabilistic run has got and how long it has left, on standard error, as
`progress=true` of the packages' `run_probabilistic` does and in the same words:

```
Probabilistic run [#########---------------] 380/1000 realisations  38%  0:41, about 1:07 left
```

redrawn in place where standard error is a terminal, and written as a line per
tenth of the way where it is a file or a pipe (a script that runs the engine
reads how far it has got from them), then `Probabilistic run: 1000 realisations
in 1:48`, with how many failed, or where a run that stopped had got to. The
time left is the pace since the first realisation finished, which also waited
for the model to be built. What the run says of itself is on standard output as
without it, and its file is the same. `--scenarios` runs the model once for each of its scenarios,
side by side, and `--h5` writes them all. `--stamp` fixes the file's
`created_time`, so that the same run gives the same bytes. A model that keeps its lists of values
in a data file beside it (`data_file`; see the Guide's *A sample kept in a data file beside the
model*), or a table's curves read whole per realisation (the Guide's *A table's curves, one per
realisation*), has them read from there, from the model file's folder, before anything else -- the
SHA-256 checked first where the model gives one, and the model refused, naming the list, where one
cannot be read. `--parity` (or `KOMPARTMENT_PARITY=1`)
gives the other engines' numbers to the bit. Without it a model that asks for
the Rosenbrock 2-3 is run with the NDF where that finishes, as the Julia
package runs it; `KOMPARTMENT_SOLVERS=model` keeps every model to its own
solver.

## Behind the application

`python3 serve.py` in the application's folder finds the engine built in
`~/.kompartment/cpp`, offers to build it where it is missing or older than its
source (`python3 serve.py --setup` builds it without asking), and the page then
offers *on C++* beside **Run**. `--cpp PATH` names a program built elsewhere,
`--no-cpp` leaves the engine out, `--engine cpp` starts the page on it.

The engine speaks the Python and Julia engines' protocol (`src/service.cpp`): a
run, a run kept on the engine with its series, its whole archive and its
letting go asked for afterwards; a probabilistic run, a tornado or a
sensitivity design's runs, a sample kept on the engine and asked for its bands,
its realisations, a time across them or one of them; one realisation replayed;
dy/dp for the parameters a job names; a calibration, each step's best said as
it goes and its answer written as JSON; Check the run of a run it holds, the
careful run solved beside it and only the report written; what the diagram
shows of a run it holds -- what each block holds and each line carries -- and
*Where it goes* (one nuclide's account), what a scene's arrows carry between
its shapes, and a Profile part's chain read by place, worked out over its
states and only those sent (`holdings`, `account`, `scene-flows`, `profile`);
an edit worked out
over the states of a run it holds, held in its place; a job cancelled. Errors are named as the Julia engine names them. What it does
not do it refuses before anything runs, by a name the page knows, and the page
then does that piece itself, in the browser, and says so.

## What it does, and what it leaves to the other engines

It runs a model: every block the builder knows -- compartments, transfers,
inflows, expressions, lookup tables and their interpolations, functions,
reductions over indices and blocks, recorders, events and their jumps,
snapshots, waste packages, disruptive events, decay and ingrowth, scenarios
pinned, numbers written with a unit, transport sub-systems written out as their
chains, far-field paths on cells and worked out semi-analytically -- with the
`ndf`, `ros23` and `dp45` solvers, the exact Jacobian or the differenced one,
the dense, sparse, kept-pivot and block-at-a-time LUs, the zero floor, the
mass-balance audit, the derived outputs, and the archive *Save with results*
writes, with the run log the page shows under *Run log* (the Julia package's,
word for word, its build line saying *C++ engine*). A run that stops on a value
that is not a number says, as the page does, where that value started: the
compartment it reached, the transfer that carried it, the one operation that
made it and the values that operation read.

A name in an equation means the block of that name in the sub-system it is
written in, and where there is none, the top level's; with a dot in it, it is a
block's full name. In the body of a function it means what it means where the
function is written, wherever the function is called from. A block that reads
itself at another index has each of its values worked out after the ones that it
reads, in whatever order the list has them, and is refused where they go round.
An index that a file calls by a number, 2075, is called by the text of it, and
the file may say either of the scenario that runs; an entry or a mapping's pair
that has the text where the list has the number names an index that is not there.
A series is in the unit of its block, and where the block has none, in the one
that follows from what it is worked out of.

It runs a model probabilistically: a sample (Latin hypercube or independent
draws, correlations put in by Iman-Conover, any inputs held), a tornado, or the
runs of a global sensitivity design (Morris, radial, Sobol, eFAST, RBD-FAST,
fractional factorial, DGSM, Shapley), the realisations shared out between
threads, each on a copy of the built system of its own, with the same bits on
any number of them as on one. Where a run of the model on those threads would
be split, and is expected to be at least half as many times faster as there
are threads, the realisations are solved two at a time instead, each in the
model's parts on half the threads (one at a time on all of them where half would
be one), as a replayed one is: within the solver's
tolerance of them solved whole, not the same to the bit (`stats["parts"]` says
over how many threads). Each of the two keeps the parts it builds for the
realisations it solves after, given each one's inputs, while the engine holds
less than six tenths of the machine's memory: the same bits as built anew. No
more realisations are solved at once than the page says the machine's memory
has room for (`workers`), side by side or in parts,
and those in parts are each split over their share of every thread all the same
(`threads`, said apart). Every realisation of the series kept is held, as
float32 past what the page says the machine can hold as doubles; the run is
written as the application's sample archive (`results/sample/`), or kept on the
engine and asked for its bands, its realisations, a time across them or one of
them. One realisation is replayed as a run of its own, and a probabilistic run
has its log.

A distribution may stand in the file as its text, `unif(min=1,max=3)`, or with
its numbers written as text. A tornado, a sensitivity design and an input that
moves with others -- by a correlation or in a group -- read a list of values
(`pg`) by the size of its values, whatever order it is written in; one drawn at
random on its own is read by its places, and one read in order by the number of
the realisation, so nothing can be made to move with that one, which the run
says. DGSM steps along a list a whole number of values, one at the least.

It integrates dy/dp for the parameters asked for (up to twelve): the forward
sensitivity equations `[y, S_1 ... S_m]` in one NDF solve, run by the runner's
own machinery -- switch times, discrete events, the blocks that remember, each
compartment's floor (each sensitivity held with its state: zero while the floor
holds it), the clock's interpolation --, J·S from the exact
Jacobian, df/dp differentiated where the model allows it (far-field paths'
rates included) and differenced otherwise, the iteration matrix solved a block
at a time. What the equations cannot carry -- a jump in the state, a history
the rates read, a semi-analytical path, a parameter that places a corner of the
run -- is refused in the Julia package's words, and a differenced solve that
gives up says why.

It calibrates: Nelder-Mead, Levenberg-Marquardt or differential evolution
search the parameter slots a job names, in their values or their logarithms,
between their bounds, for the values that put the endpoints where the targets
say -- at the peak, at the end, or at the output time nearest. Each evaluation
is a run of the system built once, and a corner that will not solve counts as
a miss of 1e6 per target. Each step is said as it goes, and the answer says
how well it knows each value -- standard errors, ranges of about 95 % and
correlations, from the endpoints differenced about it; the steps and the
answer are the Julia package's to the bit.

It solves a model in its independent parts, side by side, as *Split into
parts* says (`simulation.split`: auto, on, off). The parts are read off the
Jacobian's pattern; the jobs -- sets of materials whose states reach no
other's -- are packed into a bin per thread (or, once auto has timed a run of
the model, are each a bin of its own, the threads taking them largest first, up
to sixteen a thread: `part_bins`), and each bin, the model with every
other material switched off, is built and solved on the output grid at its own
steps on a thread of its own, holding the whole model's far-field layers. Its
states and its recorders' histories are filed back by name, and a split that
does not add up is solved whole. The plan, its refusals and its words are the
Julia package's -- but for auto's bins a part each, this engine's own -- and the
bins are its runs of them to the bit, on any number of threads. Auto weighs a
split by this engine's own measured numbers and learns
what runs of a model cost: `split-memory-cpp.json` in `KOMPARTMENT_CACHE`, else
in `~/.kompartment/cpp/`, kept by the model's layout and this build's stamp
(`KOMPARTMENT_SPLIT_MEMORY=0` keeps it in the process only).

It writes the application's HDF5 result files, byte for byte the other
engines': a run's, a probabilistic run's (every realisation, their mean or one
of them), several scenarios' side by side; and saves a run by the name's ending
(`.h5`, `.csv`, `.zip`).

It imports Ecolego projects, assessments and Ecolego 4/5 model XML as the Julia
package does: the same project, key order included, the same report of what
was skipped, noted, renamed, switched off and warned about, and every refusal
in the same words. The archive is read as the application reads it, the text
decoded as CPython decodes it, the XML by the same small reader; archives are
inflated by the engine's own inflater, written to zlib's 1.3.1, whatever zlib
the build has (Apple's words its errors otherwise).

It does not do: the other solvers (`auto`, the DifferentialEquations.jl ports,
SciPy's); editing a model; the normalisation the other engines put a model
through as they open it. A model that needs a solver it lacks is refused with a
sentence saying which, and no number is made up for it. Without the
normalisation, an Ecolego import runs as the importer gives it, where the Julia
package's `load` normalises it first: a few models the normalisation mends are
refused here, and a refusal may name a list it would have renamed; and the
model an archive carries is the file as it was given, where the other engines
write it as they normalised it.

## How it is laid out

| | |
|---|---|
| `src/util/` | An ordered JSON value, numbers written and read as JavaScript writes and reads them (`toFixed`, `toExponential` and `toPrecision` too, to the exact digit), the parity switch, the Julia package's errors, the C library's `sin`, `cos` and `asin`, the lock for caches threads share, this machine's memory and what the process holds of it, threads lent to the work still going on in others once they have none of their own, or started for a run solved whole |
| `src/lang/` | The equation language: tokens, the parser, the functions, the application's own `exp`, `log` and `pow` to the bit |
| `src/model/` | Whether a file has the form of a model (the application's table of it, compiled in by `tools/embed_data.py`), names, the decay data (ICRP 107 as the application carries it, compiled in likewise), index lists, the simulation's settings |
| `src/engine/project.*` | A model file read and checked, refusals word for word |
| `src/engine/builder*` | The layout of states, parameters and algebraic slots; statements as trees; phases, jumps, events |
| `src/engine/vm.*` | The statements compiled to vector programs, and run: on one thread, or with each wide statement that may be split handed out a run of elements at a time to threads helping |
| `src/engine/system.*` | The passes (never changing, following the clock, following the state), the assembly `dy/dt = A(X)·[y; 1]`, recorders, events |
| `src/engine/jacobian*` | The Jacobian's structure, the differenced one, the exact one |
| `src/engine/farfield*` | A far-field path: on cells (its geometry, layers and release), or worked out semi-analytically (unit responses inverted from the Laplace domain, and their convolution with what flows in) |
| `src/engine/runner.*` | A run: segments between switch times, events, the outputs, the audit; equations standing over the model's own (dy/dp's) |
| `src/engine/calibrate.*` | A calibration: an endpoint read off a run, the variables a model offers, the search against the system built once |
| `src/engine/checkrun.*` | Check the run: the careful run's model, the states' names, the run set against the careful one, the report |
| `src/engine/flows.*` | What a run shows of where its inventory is, worked out over the states it holds: every route of a family (the transfers and sources, what a set of waste packages does within itself, decay and ingrowth), *Where it goes* added up over them, what each block holds and each line carries at every output time, and what moves between a scene's shapes, with the answers as the service writes them (`flows_detail.hpp`: the helpers it shares with `profiles.*`) |
| `src/engine/profiles.*` | A chain read by place, for a Profile part, over the states a run holds: a far-field path cell by cell with its layers' depths, a transport slice by slice along the compartments its expansion records, and the answer as the service writes it |
| `src/engine/split.*` | A model solved in its independent parts: the partition, the jobs, the plan and what auto learns, a bin's model, the bins run on threads and filed back into one run |
| `src/engine/localsens.*` | dy/dp: the parameter slots and states as the page names them, what the forward equations cannot carry, the augmented system with its Jacobian and block iteration matrix, the run, its failures said again, elasticities |
| `src/engine/paramtangent.*` | df/dp differentiated: the statements' tangents seeded on the parameters, through the blocks that remember and far-field rates, and why it is refused where it is |
| `src/engine/runlog.*` | The run log, in the application's words |
| `src/engine/nonfinite.*` | Where a value that is not a number came from, followed back through the equations at the state the solver held |
| `src/engine/probabilistic*` | A probabilistic run: the sampling plan, every realisation's values (a sample, a tornado or a sensitivity design), what a realisation sets into a system, the realisations run on threads and kept, one replayed |
| `src/engine/analysis.*` | A probabilistic run's bands: the quantiles, mean, standard deviation and the median's intervals of every series at every time, over the realisations a mask keeps |
| `src/engine/errorinfo.*` | An error as the Julia package names and shows it |
| `src/stats/` | The statistics a probabilistic run draws with: the normal distribution, the distributions and their draws under JavaScript's rules, named streams and Latin hypercube columns, correlations put in by Iman-Conover, every sensitivity method's design, the optimisers a calibration searches with, and how well its values are known |
| `src/solvers/` | NDF/BDF, Rosenbrock 2-3, Dormand-Prince 4-5, event location, the LUs |
| `src/io/` | ZIP, the dataset archive, the sample archive (`results/sample/`), HDF5 written byte for byte (groups, datasets, attributes, the global heap, lookup3) and the result files on it |
| `src/engine/scenarios.*` | A model run once per scenario, side by side on threads |
| `src/importers/` | The Ecolego importer: the project and its report (`eco.*`), the archive as the application reads it (`eco_zip.*`) and its inflater (`inflate.*`), the XML reader (`xml.*`), text as CPython decodes it (`eco_text.*`), distributions as Ecolego writes them (`eco_pdf.*`), JavaScript's and Python's rules and the small maps (`eco_maps.*`), Python's case tables (`eco_unicode.*`, written by `tools/eco_unicode.jl`) |
| `src/service.*`, `src/main.cpp` | The engine behind `serve.py`, and the command line |

In fast mode a model whose derivative is linear in the state is assembled once
into one matrix with the constant column beside it and applied with fused
multiply-adds, and a run of single-state blocks in the block LU is solved with
reciprocal pivots. In both modes, as in the other engines, a step of a linear
model takes one Newton iteration, the rate of the iteration being known.

## Speed

Measured on an Apple M1 Max, one thread, on a model made up for the purpose --
16 decay chains of 12 nuclides through 150 compartments in a row, 28,800
states, solved with the NDF to a relative tolerance of 1e-8 in 1,626 steps --
the time to solve, the model already built:

| Engine | Seconds |
|---|---|
| The application, in Node | 3.9 |
| Python, compiled | 1.7 |
| Julia, parity | 1.04 |
| Julia | 1.0 |
| C++, parity | 0.92 |
| C++ | 0.83 |

Building that model takes 0.1 s here. The bundled examples are each read, built
and solved in 1 to 11 ms.

A probabilistic run of the bundled biosphere example, 1,000 realisations of 40
series at 400 times, takes 0.40 s on one thread and 0.07 s on eight (Julia:
0.50 and 0.11 s); 40 realisations of the far-field example given a spread, 5.2
and 0.70 s (Julia: 5.7 and 0.82 s).

dy/dp of the biosphere example to five parameters takes 7 ms (Julia 51 ms); of
the far-field example to two, 3,832 steps of 4,743 equations, 0.96 s (Julia
9.3 s), in the same steps. A calibration of the biosphere example takes 21 ms
by Nelder-Mead (59 runs), and 0.10-0.12 s by Levenberg-Marquardt or
differential evolution (300 runs each); Julia takes 27, 134 and 149 ms.

The benchmark model above falls apart into its 16 chains, and split into parts
(the whole run, build and solve, in seconds):

| Engine | Whole | 2 threads | 4 threads | 8 threads |
|---|---|---|---|---|
| C++ | 0.83 | 0.47 | 0.27 | 0.15 |
| C++, parity | 0.93 | 0.52 | 0.29 | 0.16 |
| Julia | 1.23 | 0.87 | 0.63 | 0.50 |

A split run agrees with the whole one to within 7e-9 of the peak. Auto splits
it on eight threads from its first run here.

A sparse iteration matrix's LU is chosen as the application chooses it, from a
trial of each candidate at every start of the solver, but the Gilbert-Peierls
trials are left out where they could not change the choice: where the kept-pivot
LU a block at a time costs less than they could (`blocks_win`). On an assessment
of 332,575 states in 32 parts, whose every choice went to that LU, the parts one
after another took 31.2 s where they took 35.7, and a run on ten threads 9.5 s
where it took 11.2, in the same steps and to the same bits. And a start after
one that took the block LU takes it again without the other trials, where it is
made within their limits (`blocks_first`, `MatrixCarry`), as the application
and the other engines do: the same result file for that assessment, byte for
byte, the whole model solved in 51.2 s where it took 54.5 (two rounds
alternated). Where another LU
would cost less at a later start, the run keeps the block LU, and its last bits
differ from those of a choice made afresh at every start.

A sample solved in parts keeps each part built for the realisations after it,
where the memory has room (`KeptParts`), and finds the inputs a part is given
without reading every slot of the model for a distribution (`distributed_slots`).
On the same assessment ten realisations after a run of the model took 71 s where
they took 82 (78.6 s with the inputs found so alone), to the same bits, the
engine at 18 GB at its peak where it was 5.6.

A split run's threads that have no part left to take help the parts still
running factorise and solve their block LUs (`Helpers`, `bk_factor`,
`bk_solve`), work out their derivatives, far-field paths and all
(`assemble_shared`), and work out the slots that follow from the time alone,
each wide statement of their pass a run of elements at a time (`run_shared`), to
the same bits. On the same assessment its uranium chain, with nine threads
helping, took 5.1 s where it took 7.1 alone (6.1 with only its block LU shared),
and a run on ten threads, each part a bin, 9.2 s where it took 10.4 with nothing
shared and 9.7 with the block LU alone, five alternated rounds each. A sample
gains nothing measurable: two realisations at a time keep its threads busy. The
same assessment run whole on ten threads, its split off, took 56 s where it took
98, helped by the threads it may use besides its own (`HelperThreads`), and
51.0 s where it took 52.7 once its clock's pass was shared too (806 µs on one
thread, 360 with nine helpers).

A result file of 300,000 series of 250 values (799 MB) is built and written in
0.88 s (Julia 0.97 s).

## Tests

```sh
ctest --test-dir ~/.kompartment/cpp --output-on-failure
```

Each `tests/test_*.cpp` is a program of its own. Most compare this engine with
the Julia package through fixtures in `tests/fixtures/`, written by the Julia
tools in `tools/`: a tool builds or runs every bundled example and a set of
models made up to reach each branch, writes what came out as text, and keeps a
hash of it; the test makes the same text here and compares. Nothing is compared
to a tolerance where the two are meant to agree to the bit.

| Test | Against | Written by |
|---|---|---|
| `test_lang` | The parser, the functions and the number formats on some 13,000 inputs | `tools/lang_fixtures.jl` |
| `test_modelshape` | What is said of 1,064 files, most of them without the form of a model, word for word: a wrong value in every place the format has, and what takes more than the table; and that the table compiled in is the Julia package's, to the byte; and the program itself given such a file, refused by its name (`program_refuses_no_model`) | the application's `test/modelshape-fixtures.mjs` |
| `test_project` | 276 models read (text trimmed of JavaScript's white space, and only of it; names that are numbers), and every refusal word for word; a model with something of everything in it, something else put in one place of it at a time, 413 of them: what is said of each, and what it is read into | `tools/project_fixtures.jl` |
| `test_transport`, `test_unitcheck` | Transports written out; units read, compared and converted | `tools/transport_fixtures.jl`, `tools/unit_fixtures.jl` |
| `test_builder` | The layout, the statements, the phases and the jumps of 372 models: what each name means, the order a block that reads itself is worked out in, the unit of each series; 55 of them made by chance, the same few names used in every sub-system by blocks of every kind | `tools/builder_fixtures.jl` |
| `test_system` | The initial state, the slots and the derivative at three points, to the bit; the fast assembly to 1e-9, and shared with threads helping against itself on one thread, to the bit, far-field paths and all, and a path that fails refusing as on one thread; the clock's slots with every statement of their pass that may be split handed out, a lookup failing in one with the same complaint, and two statements made to be refused beside one handed out, 300 times | `tools/system_fixtures.jl` |
| `test_jacobian` | The exact Jacobian's plan and values | `tools/jacobian_fixtures.jl` |
| `test_runs` | Every series of every run and its unit, and the step counts, to the bit, with the exact Jacobian and the differenced one | `tools/run_fixtures.jl` |
| `test_farfield` | Far-field paths on cells: the helpers, 113 models laid out, differentiated and run, the refusals; and the layers a run holds where a travel time reads a recorder, against `whole_layers` | `tools/farfield_fixtures.jl` |
| `test_laplace` | A semi-analytical path's Laplace-domain transfer functions and their inversion: 73 paths, their unit responses and evaluation counts, the complex arithmetic, 38 refusals | `tools/laplace_fixtures.jl` |
| `test_farfield_semi` | Semi-analytical paths in a run: 53 models laid out, differentiated and run, their histories, restarts and balance warnings, the refusals | `tools/farfield_semi_fixtures.jl` |
| `test_solvers`, `test_sparselu` | The solvers and the LUs on problems of their own, and on the problems the Python package's solvers were run on; the LU chosen without the trials that could not change it against the choice made in full, and every formation and solve after it, to the bit; the block LU shared with threads helping against itself on one thread, to the bit -- 260 matrices, chains of blocks among them, 3,600 formations (failing, pivots chosen again, the layout out of date) and 7,400 solves, the helpers asleep between them and kept looking, both ways of ordering the solve -- and the application's matrices again shared | `../julia/test/solvers/fixtures.json` (the Julia package's); `KOMPARTMENT_SPARSE_FIXTURES` for the application's own matrices (see `../julia/README.md`) |
| `test_runlog` | The run log: 780 numbers written as the page writes them, and the logs of 501 runs, word for word | `tools/runlog_fixtures.jl` |
| `test_nonfinite` | 66 models that make a value that is not a number, run on each solver: where it is said to start, the warnings before a run, equations written back out | `tools/nonfinite_fixtures.jl` |
| `test_stats` | The statistics: JavaScript's reading of values, named streams and columns of uniforms, the normal functions, 117 distributions at 42 probabilities and 61 values, and 41 as a file may write them, correlations and Iman-Conover, every sensitivity method's settings, runs, refusals and design, settings past what a double counts and lists of values among them; 2,046 cases | `tools/stats_fixtures.jl` |
| `test_design` | Designs on 17 made-up models and every bundled example under many settings (a tornado's ends given as numbers, text, null and the rest; a tornado or a design asked for by every kind of value, as JavaScript takes it for true or not), every value drawn, ranges of realisations, 2,434 realisations set into systems (parameters, invariant slots, tables, events and their occurrence times), 267 refusals word for word | `tools/design_fixtures.jl` |
| `test_probabilistic` | Probabilistic runs of 23 made-up models (7 of them bundled examples given a spread) and every bundled example: every realisation of every series kept, to the bit (float32 too), the samples, inputs, statistics and log, the sample archive's entries, bands under 5 lists of percentiles and 6 masks, the service's answers and refusals; 12 replays; every run again on 2 and 8 threads, the same bits; besides, four replays and four samples solved in parts, two realisations at a time, against them solved whole, again with every part kept and none (to the bit, kept building half as many at most), the rule that decides it, the samples it leaves side by side, fewer at once than the threads, a split that does not add up, progress and a stop; the inputs' search against it slot by slot on 65 models | `tools/probabilistic_fixtures.jl` |
| `test_outputs` | What a run keeps of every series it can report: each label and what its series is read from, not the whole descriptor -- run on the five models of `test/fixtures/byblock.json`, each series read through it the one read through its descriptor, to the bit, and the descriptors handed over one at a time the list `outputs_of` makes | the application's `test/byblock-fixtures.mjs` |
| `test_flows` | What each block holds and each line carries, *Where it goes* (101 places and routes of every kind), and what moves between a scene's shapes, read from the browser's own states of the bundled examples -- the biosphere at its top level and as a sub-system, the landscape's scenes, the waste packages, the far field with its paths, recorders, a decay chain: 89 series, each to the bit; the answers read back; what is more than can be drawn refused word for word | `../test/fixtures/flows.json`, written by `node test/flows-fixtures.mjs` from the application's folder |
| `test_profiles` | A chain read by place from the browser's own states of the cases the application's own tests ask -- far-field paths on matched and reference layers, with cells of their own at the outlet, of two legs, one semi-analytical; transports of one to five slices by each of their names, their units and stable carbon's: 40 chains, every value and depth to the bit, 14 names refused word for word, a reading too large refused | `../test/fixtures/profiles.json`, written by `node test/profiles-fixtures.mjs` from the application's folder |
| `test_checkrun` | Check the run of six bundled examples and three made-up models (one that holds with its own tolerances and a step budget, one that nearly holds, one that does not): what each state is called and the report, as the JSON text the service writes; runs made up to reach every rule of the comparison | `tools/checkrun_fixtures.jl` |
| `test_calibrate` | The three optimisers on 114 made-up problems (every step, budgets, stopped searches, refusals), the objective, the elimination, the keys and lookups; endpoints read off 32 models' runs, the variables they offer; 104 calibrations of bundled examples and made-up models (each method, seeds, budgets, log space, a corner that will not solve, 29 refusals word for word), every step and answer, with how well its values are known, to the bit | `tools/calibrate_fixtures.jl` |
| `test_ecoimport` | The Ecolego importer: 185 byte strings decoded, numbers, roundings and dates as JavaScript and Python read them, every code point through Python's case mappings, 154 XML documents element by element, 28 distributions, 87 deflate streams under 7 limits, 99 archives entry by entry, 233 imports (134 model texts reaching every branch, 99 files -- every encoding, every damage the reader names, two past the 256 MB allowance); the build's zlib against the engine's inflater on them and on 3,000 damaged streams; with `KOMPARTMENT_ECO_FIXTURES`, 1,445 synthetic cases against the Julia and the Python package | `tools/ecoimport_fixtures.jl`; `KOMPARTMENT_ECO_FIXTURES` for the synthetic cases |
| `test_hdf5` | HDF5 files byte for byte: 23 trees built step by step, lookup3 on 107 byte strings, 1,253 strings as `TextEncoder` writes them (overlong forms among them); 26 made-up result trees, every bundled example's run and 8 made-up models, 57 files of 13 probabilistic runs (each again on four threads) and 17 of results made by hand, 14 scenario files, 13 saves; 30 refusals word for word; the files read back as libhdf5 begins to | `tools/hdf5_fixtures.jl` |
| `test_split` | The partition, the states' names and materials, the jobs, 5,928 plans and the layers of every bundled example and 29 made-up models; 35 split runs at 2 and 4 threads and on bins fixed by hand (every state, series, count, account and run log to the bit), again on 1, 2, 3 and 8 threads with the same bits; a split solved whole; the formulas; parts assembled and refused; measurements close or not; progress -- of parts taken in turn, each by its states and with no clock -- a stop, what auto learns and its file, a file written by hand with what is not a number in it; auto's bins a part each, and when not, their account and log, against the run whole; parts kept from one run to the next against them built anew, to the bit: every part kept, some kept and some built, a bin of other jobs, no room, a part whose run fails; the parts' block LUs, derivatives and clock's passes shared with the threads that have no part left, every factorisation, solve, derivative and statement that may be split, against nothing shared, to the bit, on 2, 4 and 8 threads; runs solved whole helped by the threads they may use, to the bit of one thread, and none helped side by side or below the states it takes | `tools/split_fixtures.jl` |
| `test_localsens` | dy/dp of every builder model, the bundled examples and 57 made-up models (among them the zero floor holding a state -- alone, feeding another, held and released, by index, through an event), differentiated and differenced: the problem, the run to the bit, the refusals word for word; 320 models' parameter slots, what cannot be carried per slot and df/dp at three points; 108 failures said again; 658 cases | `tools/localsens_fixtures.jl` |
| `test_service` | The messages `serve.py` and the engine exchange: a run's log in its archive, a run that stops on a value that is not a number, a probabilistic run kept and asked every question, a tornado, which is never kept as a sample is (a tornado of 0 is one, as the design takes it; of `{}`, none), a sensitivity design, a replay, dy/dp answered, refused and stopped (the answer byte for byte the Julia engine's), a calibration answered (every progress detail and its answer the Julia engine's), refused and stopped, a kept run checked where it is held (the report `check_run`'s) and refused once let go of, what a kept run's diagram and a scene's arrows show (the answers `holdings_answer`'s and `scene_flows_answer`'s, byte for byte), a kept run's outputs sent a block at a time (the application's, list for list: `test/fixtures/byblock.json`), an edit worked out over a kept run's states (its expression the edit's over the run's own states, to the bit; one that moves the states or adds an expression refused), a model refused where the Julia engine's job refuses it, a sample's realisations at once and its threads said apart and as a page from before says them, a run, its check and a replay whose parts are solved one after another, which say how far along they are and no clock, a cancel, errors named as the Julia engine names them | |
| `test_util` | JSON and the number formats | |
| `test_helpers` | Threads lent to work going on in others: every piece done once with three owners sharing at once and four threads helping, over 3,000 rounds each; an owner waiting for a helper still at work, and for none that does not come; helpers woken from sleep; help ended before and after it starts; a thread's helpers set and put back | |

To write the fixtures again, after a change to the Julia package or to a tool
(from `../julia`, in this order -- each reads the one before):

```sh
for t in lang project transport unit builder system jacobian run farfield laplace farfield_semi runlog nonfinite stats design probabilistic localsens calibrate checkrun split hdf5 ecoimport; do
  julia --project=. ../cpp/tools/${t}_fixtures.jl
done
```

The importer's synthetic cases come from the Python package's tool --
`python3 tools/eco_fixtures.py DIR --synthetic --more 400` from `../julia`
(Python and Node; `DIR` outside the repository) -- and `ecoimport` keeps the
cases already in its file unless `KOMPARTMENT_ECO_FIXTURES=DIR` names them
again; the same variable lets `test_ecoimport` read them.

With `KOMPARTMENT_FIXTURE_DUMPS=DIR` set, the tools and the tests both write
the full text they hash into `DIR`, one file a case, so that a difference can
be read with `diff`.

A test's runs are not this machine's runs of a model: every test program keeps
what auto learns about splitting to itself (`KOMPARTMENT_SPLIT_MEMORY=0`, set
by CTest and by the tests' own helpers when a test is run on its own), and
`test_split` points it at a folder of its own where it tests it.
