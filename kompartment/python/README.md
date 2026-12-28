# Kompartment for Python

Read a Kompartment model into Python, edit it through documented methods, write
it back as a project file the application opens -- and run it, deterministically
or probabilistically, without the browser. For the models you would rather
generate than draw: a chain of fifty compartments, a parameter table read from
a spreadsheet, the same edit made to twenty variants of an assessment, a
thousand realisations on every core of a server.

```python
import kompartment as kp

m = kp.Model.new('Two boxes')
m.add_nuclides(['Cs-137', 'Sr-90'])
m.add_compartment('Soil', initial='1e10')
m.add_compartment('Well')
m.add_parameter('k', 0.05, unit='1/year')
m.add_transfer('Soil', 'Well', rate='k')
m.save('two-boxes.json')
```

Reading, editing and writing need Python 3.9 or later and nothing else.
Running a model needs numpy and SciPy; numba, when installed, compiles the
model and the solver's loop, which makes a small model tens of times quicker.
The loop needs numba 0.62 or later: see *Speed*.
Node.js is only needed for `Model.validate()`, which runs the application's
own checks on a model.

## Installing

From this directory:

```sh
pip install -e .            # read, edit, write
pip install -e ".[run]"     # ... and run (numpy, SciPy)
pip install -e ".[fast]"    # ... with numba
pip install -e ".[all]"     # ... and pandas, for Results.to_dataframe
```

or put this directory on `PYTHONPATH`. The package is `kompartment`.

## Reading and writing

```python
m = kp.Model.load('examples/biosphere.json')   # .json, .json.gz or .zip
m = kp.Model.from_json(text)
m = kp.Model.from_dict(data)                    # the dict is copied
m = kp.Model.new('Name', 'What it is')

m.save('out.json')                              # or .json.gz, or .zip -- or .eco, an Ecolego project
text = m.to_json()
data = m.to_dict()

m.author = 'A. Modeller'                        # who wrote it: 'author' in the file
m.created, m.saved                              # when it was made and last saved (UTC), or None
```

`save` stamps the model as the application's Save does: `saved` is now, and
`created` too for a model that has none; `Model.new` dates a model when it is
made. An `.eco` is an export and is not stamped.

Reading a file brings it into the shape Kompartment works on, as the application
does when it opens one: older key spellings renamed, the two built-in material
lists present, every block's dimensions written down, transfer ends written as
qualified names, the units that follow from the model filled in, and a category
of realisations that names an output point by its number given the time of it. A
file the application saved comes back byte for byte. `normalise=False` leaves a
dictionary exactly as it is.

A file that has not the form of a model -- a number where the list of transfers
belongs, an object for a block's entries -- is refused before anything is made of
it, as the application refuses to open it and in its words. `kp.ModelShapeError`
(a `ValueError`) says where in the file and what, and its `problems` lists every
such place:

```
biosphere.json does not have the form of a model: “entries” of the transfer Runoff is an object in braces, and should be a list.
```

So is a text, and a dictionary given to `Model`, to `kp.run` or to an analysis.
Only `Model(data, normalise=False)` takes any dictionary, to mend one, say.

A `Model` holds the project exactly as the file does, as `m.raw`. Every block,
index list and setting is a view onto that dictionary, so nothing is copied and
what the objects show is what is saved.

## Blocks

| Add | Block |
|---|---|
| `add_compartment(name, initial, ...)` | A state variable holding an inventory |
| `add_transfer(source, target, rate, ...)` | A flux between compartments; either end may be `None` |
| `add_inflow(target, rate, ...)` | A source term from outside the model |
| `add_parameter(name, value, ...)` | A constant, and the distribution a probabilistic run draws it from |
| `add_expression(name, equation, ...)` | An algebraic quantity |
| `add_lookup(name, points, ...)` | A value following a series of points, at the clock or at an argument |
| `add_function(name, parameters, equation)` | Arithmetic called from any equation |
| `add_index_reduction(name, target, over=...)` | One block reduced along one of its index lists |
| `add_block_reduction(name, targets, ...)` | Several blocks combined element-wise |
| `add_min_max`, `add_running_mean`, `add_snapshot`, `add_delay`, `add_trigger` | The blocks that remember |
| `add_farfield(name, **settings)` | A far-field pathway (FARFCOMP) |
| `add_waste_package(name, failure=..., **settings)` | Waste packages that fail and release |
| `add_event(name, timing=..., ...)` | A disruptive event, with fail and move actions |
| `add_transport(name, number=...)` | A chain of N compartments drawn as two |

Every `add_` method takes `system=` for the sub-system the block goes in, and
most take `unit=`, `comment=`, `index_lists=` and `position=(x, y)`. Leave the
name out and the block is called what the application would call it (`C`,
`C1`, ...). A new compartment, transfer or expression is indexed by the
radionuclides when the model has any; a parameter or a lookup table is not.

Blocks are reached by qualified name, `system.name`:

```python
soil = m['Soil']                  # or m.block('Soil'), or m.get('Soil') for None
m['NearField.Water']
m.compartments, m.transfers, m.parameters, ...   # every block of a kind
m.blocks(kind='parameter', system='NearField')
```

A block's settings are properties, checked as the application checks them:

```python
soil.initial = '1e10'
soil.non_negative = False
m['Soil_Well'].multiply_by_donor = False
m['Q_gw'].interpolation = 'nearest'
m['Rock'].n_f = 40
soil['some_key']                  # any raw value
soil.raw                          # the block's own dictionary
```

A value the application would refuse raises `kp.EditError` on the spot.

### Values per index

A block indexed by one or more index lists holds one value per combination of
their indices. The block-level value is the default; a value set at an index
overrides it there, the most specific match winning.

```python
soil.set_value('5e9', at='Cs-137')                     # one dimension: the index alone
kd.set_value(0.03, at={'Radionuclides': 'Cs-137', 'Object': 'Lake'})
kd.set_value(0.01, at=('Sr-90', 'Mire'))               # one index per dimension, in order
soil.set_entry('Sr-90', initial='2', abstol=1e-3)      # several keys at once
soil.value_at('Cs-137')
soil.clear_value('Cs-137')
soil.combinations()                                    # every index combination, in solver order
```

### Distributions

```python
from kompartment import distributions as dist

m['k'].distribution = dist.log_triangular(0.01, 0.1, 0.05)
m['Kd'].set_distribution('norm', at='Cs-137', mean=0.05, sd=0.01, trmin=0)
m['Q'].set_point_distribution(1, 'unif', min=1.5, max=2.5)
m['Kd'].set_distribution('pg', at='Cs-135', values=[0.012, 0.031, 0.008])   # a sample drawn elsewhere
m['Kd'].set_distribution('pg', at='Cs-135', values={'h5': '/samples/Kd', 'row': 3})  # or where it is in the data file
```

The kinds are Kompartment's: `unif`, `triang`, `dtriang`, `norm`, `logu`,
`logt`, `logdt`, `Logn4`, `logn`, `logn5` and `pg` (a list of values), each
with an optional correlation group. All but `pg` take a truncation, by value
or by percentile: a run draws every value of a list, so one that is not wanted
is taken out of it.
A share is a number between 0 and 1, for a cut by percentile (`pmin`, `pmax`) and
for the two points of a `logn5`: `p1=0.05, x1=0.1, p2=0.95, x2=10` has a twentieth
of its values below 0.1 and as many above 10. A `logn5` with a share above 1 has
both of them in percent, `p1=5` and `p2=95`.

## Edits that reach across the model

```python
m.rename_block('Soil', 'Topsoil')
m.move_block('Topsoil', 'NearField')
m.delete_block('Well')
m.delete_blocks(['A', 'B'])
m.set_connection_end('Soil_Well', 'to', 'Lake')
m.set_dimensions('Soil', ['Radionuclides', 'Object'])
```

These follow the change through every reference the way the application's
editor does: every equation (written from wherever it is written), transfer
ends, reduction targets, trigger names, event actions, values keyed by a
compartment's or a transfer's name, the diagram, and an app laid out on the
model in the App designer -- its controls and results name blocks and indices
too, and an index or a list renamed follows into it as well -- and what the
shapes of a scene show (see *Scenes*). The app itself is kept in the file as
it is. They refuse what it refuses, and the error says why:

- a delete while something still reads the block (a compartment's transfers
  and inflows go with it);
- a name by which an equation reads another block: a block called `Kd` in a
  sub-system where `Kd` reads the one of the top level, or a rename, a move or a
  sub-system taken away after which a name in an equation would mean a different
  block from where it is written;
- a name that is taken, reserved, or not a name;
- index lists that a transfer, an inflow or a part of a transport cannot have,
  since they follow from what it is connected to.

A name in an equation means the block of that name in the sub-system it is
written in, and where there is none, the top level's; with a dot in it, it is a
block's full name. So a block of the top level cannot be read from inside a
sub-system that has one of the same name:

```python
m.meant_by('Kd', 'NearField')                 # 'NearField.Kd' if there is one, else 'Kd'
m.reference_to('Kd', 'NearField')             # what to write there to read 'Kd'; EditError where nothing does
m.read_from(['Kd', 'Q'], 'NearField')         # those of some blocks that can be read from there
```

`move_blocks` moves several blocks at once, whichever order they are named in, and
they go on reading each other. A move takes the outgoing transfers and the inflows of a
compartment, a far-field path or a set of waste packages with it, since a transfer lives
in its donor's sub-system. A name chosen
here -- a moved block's where its own is taken, a new block's when none is given --
is numbered past those in use, and past those by which an equation there reads the
top level. Changing a compartment's dimensions
brings its transfers, the transport it is part of and the reductions that read
it along. The values set per index go along where a list gives way to a sub-set
of it, or to the whole again; those of an index the block no longer has go.

A transfer is indexed by what its two ends share. It can be kept to a sub-set of
that, `m.set_dimensions('Soil_Well', ['Radionuclides', 'Wetland'])`, and stays
kept to it while its ends and the lists are edited, or have a value for each
scenario; and with `sum_extra_indices` it can have a list that neither end has,
and is added up over it.

## Index lists, materials and decay

```python
m.add_index_list('Object', ['Lake', 'Mire', 'Forest'])
m.add_index_list('Wetland', ['Mire'], subset_of='Object')
m.add_index_list('Kind', ['Water', 'Land'], mapping_to='Object',
                 pairs={'Lake': 'Water', 'Mire': 'Land', 'Forest': 'Land'})
m.add_scenarios(['Present', 'Warmer'])
m.scenario = 'Warmer'

lst = m.index_list('Object')
lst.add_index('Bog')
lst.rename_index('Bog', 'Fen')     # values, sub-sets, mappings and K[Bog] in equations follow
lst.set_enabled('Fen', False)
lst.move_index('Fen', 'Lake')      # just before Lake; with no place, last
lst.remove_index('Fen')

m.add_nuclides(['U-238', 'U-234', 'Th-230'])   # half-lives from ICRP 107
m.add_material('Water', unit='m3')             # a material that does not decay
m.set_half_life('Xx-1', 12.5)
m.decay_chains                                 # the pairs in force
m.add_decay_pair('U-238', 'U-234', 1)          # the first edit writes the chains down
m.reset_decay_chains()                         # follow the nuclides again
m.decay_unit = 'mol'
```

Two lists are built in and always present: the material catalogue
(`Contaminants`) and the radionuclides (`Radionuclides`), a sub-set of it.
Adding a radionuclide adds the material; removing one removes it, and moving
one moves the material to the same place among the radionuclides. `Elements`,
`Compartments` and `Transfers` are worked out from the model and are never
stored.

A sub-set has no index but those of the list it is a sub-set of: `add_index`
refuses one that is not in that list yet, except for a radionuclide, whose
material is added with it. An index removed from a list goes out of its sub-sets
and of the pairs of the mappings to it and from it.

## Sub-systems and transports

```python
m.add_system('NearField')
m.add_system('Buffer', parent='NearField')
m.rename_system('NearField', 'Near')
m.move_system('Near.Buffer', '')
m.delete_system('Near')                       # its contents move out
m.delete_system('Near', contents='delete')
m.set_system_enabled('Near', False)

tube = m.add_transport('Tube', number='20')
m.add_transfer('Soil', tube)                  # into its Begin
m.add_transfer(tube, 'Lake')                  # out of its End
m.add_transport_operation(tube, operation='mean')
```

## Groups

```python
wells = m.add_group('Wells', 'Near', members=['Near.Pond', 'Near.Bore'])
m.groups                                     # ['group:Near.Wells']
m.group_of('Near.Pond')                      # 'group:Near.Wells'
m.add_group('Deep', 'Near', members=['Near.Bore'])   # inside Wells, the group they share
m.set_group(['Near.Pipe'], wells)            # into a group; None takes it out again
m.group_members(wells, deep=True)            # {'blocks': [...], 'systems': [...], 'groups': [...]}
m.rename_group(wells, 'Bores')               # returns the new id
m.set_group_collapsed('group:Near.Bores')    # drawn folded up into one node
m.shift_group('group:Near.Bores', 40, 0)     # moved on the diagram with all it holds
m.dissolve_group('group:Near.Deep')          # what it held stays, in the group around it
m.delete_group('group:Near.Bores')           # and everything in it
```

A group sorts the blocks of one sub-system and changes no id and no number:
no equation names one and no run reads one. It is addressed by its id,
`group:` and its qualified name (`kp.group_id('Near', 'Wells')`), which no
block or sub-system can have, so a group may share a block's name. A group
holds what is drawn on its own sub-system's canvas -- blocks, sub-systems and
other groups -- and something on another canvas has to be moved there first.
A compartment put in a group, or taken out of one, takes along the transfers
out of it and the inflows into it that were filed with it. As in the
application, a block moved to another sub-system leaves its group, and a
sub-system renamed, moved or dissolved takes its groups along.

## Settings, the diagram, reviews

```python
sim = m.simulation
sim.update(end_time=1e6, rtol=1e-6, abstol=1e-12, solver='radau5')
sim.spacing = 'series'
sim.add_output_series('times', times=[1e3, 1e4, 1e5])

m.view.show_parameters = True
m['Soil'].position = (120, 80)
m.add_shape('sticky', 40, 40, text='Check this')
m.add_derived('Peak dose', 'max', 'Dose [Cs-137]')

m.review_tracking = True
m.record_review('Kd', by='A. Author', reviewer='A. Reviewer')
m.review_status()                             # approved, stale, review or none, per block
```

## Scenes

A scene is the model drawn as what it stands for: forms placed in space, in
metres, each showing some of the model's series. The application draws one in
its App designer and colours it by a run; here one is written, so a scene of a
thousand shapes can come out of a loop.

```python
m.add_scene('Tunnel')
m.add_scene_shape('Tunnel', 'box', name='Rock', at=[0, 0, -70], size=[120, 30, 30], colour='slate')
m.add_scene_shape('Tunnel', 'cylinder', at=[0, 0, -62], radius=4, height=110, axis='x',
                  series=[{'block': 'Backfill'}])
first = m.add_scene_shape('Tunnel', 'cylinder', at=[-50, 0, -60], radius=0.5, height=5,
                          series=[{'block': 'Waste', 'index': {'Package': 'p1'}}])
m.repeat_scene_shape('Tunnel', first, count=20, step=[5, 0, 0], along='Package')

m.update_scene_shape('Tunnel', first, height=4.8, name='First package')
m.move_scene_shapes('Tunnel', [first], [0, 0, -1])
m.scenes                                      # the scenes as read: each a name and its shapes
```

x is east, y north and z up. `at` is a shape's centre in plan and the level of
its underside. A `box` has a `size`, east, north and up; a `cylinder` a
`radius` and a `height`, and `axis='x'` or `'y'` where it lies down; a `ring`
those and its `inner` radius; an `outline` its `points`, as easts and norths
from `at`, and a `height`. `turn` is degrees anticlockwise seen from above.
`series` is what the shape shows, added up: each a block and optionally which
of its indices, as a result of an app names one. A shape with none only stands
there, in its `colour`. `add_scene_shape` returns the shape's id, which the
other methods take.

`repeat_scene_shape` makes a row: `count` shapes in all, each `step` on from
the one before. With `along` it is the row an index list is -- each shape
shows the next index, and the row ends where the list does.

`duplicate_scene_shapes`, `remove_scene_shapes`, `reform_scene_shape` (a box,
a cylinder and a ring made of one another), `rename_scene`, `duplicate_scene`
and `remove_scene` are the rest. All of them keep the application's rules and
refuse what it refuses in the same words, as `kp.EditError`. A block, an index
or a list renamed in the model follows into what the shapes show, and a scene
renamed follows into the parts of an app that show it.

A scene changes no number: a run does not read one. The part of an app that
puts a scene on a page is added in the App designer, as the rest of an app is,
and the application's table of a scene, for a spreadsheet, is not here: a
program has the shapes themselves.

## Checking a model

```python
m.check()       # what this package can see: names, ends, references, lists, values, settings
m.validate()    # Kompartment's own checks, through Node: raises kp.ValidationError
```

`validate()` loads the model as the application opens a file, checks every
equation with the editor's checker, and builds it as a run would. It needs
`node` on the path and the Kompartment sources: this package's own repository,
or the `src` directory named by `KOMPARTMENT_SRC`.

## What follows from the model

A transfer's unit follows from its donor and the time unit, a flux's dimensions
from its two ends, a transport's from what it is connected to. The application
brings these up to date after every edit. Here `m.settle()` does it, and it runs
by itself whenever the model is written out or checked.

## Running a model

```python
res = m.run()                                  # the model's own settings
res = m.run(end_time=1e5, solver='ros23')      # any simulation setting, for this run
res = kp.run('examples/biosphere.json')        # a path, a Model or a dict

res.labels                                     # every series, named as the Chart names them
res.t                                          # the output times
res['Dose [I-129]']                            # one series, a numpy array
res.select('Soil')                             # the descriptors of one block's series
res.total('Soil')                              # summed over its indices
res.max('Dose [I-129]')                        # {'t', 'value'}
res.to_csv('run.csv')                          # the Table tab's CSV
res.to_dataframe()                             # pandas, one column per series
res.mass_balance()                             # the audit, when simulation.mass_balance is on
print(res.summary())
```

A run is the application's run: the same model loaded the same way, built
into the same equations in the same order, and solved by ports of the same
solvers -- `ndf` (the default), `ros23`, `dp45`, the Julia-derived methods
(`fbdf`, `qndf`, `rodas5p`, `radau5`, `kencarp4`, `trbdf2`, and `auto`,
`auto_julia`, `fbdf_krylov`, `rosenbrock23`, `tsit5` and `vern7`, which came
with DifferentialEquations.jl's default algorithm) and SciPy's `BDF`, `Radau` and
`LSODA` (`scipy_bdf`, `scipy_radau`, `scipy_lsoda`), which here run natively
rather than in a browser's Python. The derivative is the application's to the
last bit on the bundled examples; a run agrees with the application's to
round-off, and usually takes the same number of steps. It cannot always take
exactly the same: each step size is chosen with a power, and JavaScript's
`Math.pow` rounds differently from the C library's in the last place for
about one argument in ten.

`auto_julia` is DifferentialEquations.jl's default algorithm: it starts on
an explicit method (`tsit5`, or `vern7` below a relative tolerance of 1e-6),
watches every step for stiffness, and switches to a stiff one once it finds
it -- `rosenbrock23` up to 50 states (Rodas5P below 1e-6), FBDF up to 500,
`fbdf_krylov` above -- and back when the stiffness passes. A run restarted at
an event or a switch time goes on with the method it had. `auto`, the
application's switching solver, starts and tests for stiffness the same way,
with its explicit methods at a tenth of the tolerances and landing on every
corner of the tables read at the clock, and once the run turns stiff hands
the rest of it to `ndf`; a run restarted after that, or one whose tables turn
more than a hundred times, is `ndf`'s from the start. On most models here it
is the faster of the two by far. `fbdf_krylov` is FBDF with its Newton
iterations solved by GMRES: no matrix is formed or stored, at the price of
many iterations on a very stiff model.

```python
res = m.run(solver='auto')
res.stats['steps_by']                          # e.g. {'Vern7': 66, 'NDF': 627}: accepted steps by method
res.stats['switches']                          # how often it changed between them; the run log says both
m.run(solver='auto_julia').stats['steps_by']   # e.g. {'Tsit5': 78, 'Rosenbrock23': 1006}
m.run(solver='fbdf_krylov').stats.get('krylov_iters')  # GMRES's iterations, of a run in one solve
```

```python
m.values_at_start('Soil')                      # what the equations come to at the first instant
m.values_at_start().warnings                   # what is not a number there, where it starts, and whether a run stops on it
runs = m.run_scenarios(workers=3)              # {scenario: Results}, one run per scenario
system = m.build()                             # the built equations: system.dydt(t, y), system.layout
system.evaluate_algebraic(t, y)                # every algebraic value at (t, y); dydt works out only those it reads
```

### Solving in parts

```python
res = m.run(split='on')                        # the independent parts shared out, a process per core
from kompartment.engine.runner import run
res = run(m.project(split='on'), workers=4)    # at most four processes
res.stats['split']                             # whether it was split and why, each process's steps and times
```

A model that falls apart into parts that cannot reach each other -- each decay
chain a system of its own, joined to no other -- can be solved on several
cores at once, as the application's *Split into parts* does:
`simulation.split` is `auto` (the default), `on` or `off`. The parts are read
off the model's Jacobian and packed by their states into one bin per process,
as the application packs them. Each bin is the model with every material
switched off but its parts', built once and solved on the output grid at its
own steps in a process of its own, and its states are filed back into the
whole model by name, so what comes back is the whole model's `Results`. It
agrees with a whole solve to within the tolerance, not to the last digit; the
parts of one bin share its steps, so the number of processes changes the last
digits, as the number of cores does in the application. A model is solved
whole, whatever the setting, where the application would solve it whole: a
delay, a snapshot or a discrete event; output at the solver's own steps; no
materials to divide by; one part; one core. So is a split that does not add
up, and `stats['split']['why']` says so. The series that are not states --
flows, expressions -- are worked out afterwards on the whole model; after a
compiled split, on the whole model compiled, which a process of its own
compiles into the cache while the parts are solved.

`auto` is the application's rule with numbers measured here, since a process
takes longer to start than a browser's worker: ten of them side by side, each
loading the engine and what is compiled, take 1.5 to 2 s. A model this machine
has not timed is split from 10,000 states, when its parts promise at least 2x
over the cores there are. Once a run of it has been timed, it is split when a
whole solve takes 1.5 s or more and the parts are expected to be at least 1.2x
faster, the processes' start and each bin's build weighed, the build as a split
of the model measured it -- a part of a model whose equations all come along
into every part costs nearly a whole build, whatever it holds. Once it has been
split, what was measured decides: the whole's time against the split's, with
the start. A whole solve that has not been timed is worked out from the
split's bins (`whole_solve_ms` in `kompartment.engine.split`): the smaller of
the slowest bin stretched by its share of the states and every bin's cost per
step over the most steps any bin took. Compiling is left out of every
measurement, since it is paid once, and so is waiting for a processor that
another program has. What auto learns is kept in
`split-memory.json` in the cache directory (`KOMPARTMENT_CACHE`, or the
user's cache directory) by the model's layout, the path it runs on and this
package's code, so a script run in a process of its own decides from the
runs before it; `KOMPARTMENT_SPLIT_MEMORY=0` keeps it to the process.

Once a run of the model has been timed, `auto` solves each part apart, as
the application and the C++ engine do: a process per core takes the parts
one after another, the largest first, up to sixteen a process (past that
they are packed as above), and `stats['split']['apart']` says so. A bin takes
at least the steps its stiffest part needs, and often more, and every part in
it takes them all; a part alone takes only its own. It is held to the
tolerances at those steps, so a small amount that empties fast can be further
off at an output time than in a bin, within what the tolerances allow. But
each part then has a build of its own, so auto keeps the bins where those
builds are expected to cost more than the steps they save, as the Julia engine
does. A split asked for (`on`) keeps its bins.

The processes are started with `spawn` and load only this package, never the
calling script, so a script needs no `if __name__ == '__main__':` guard for a
run to be split. Each process keeps its numerical libraries to one thread.
They are the run's own and end with it, or with the program, however that ends.
A program that makes run after run can keep them from one to the next, as the
engine behind the page does (`kompartment.service`):

```python
from kompartment.engine.split import keep_crew, let_crew_go
keep_crew(120)                                 # from here on: until 120 s have passed without a run in parts
runs = [m.run() for m in models]               # the first starts the processes, and the others use them
let_crew_go()                                  # and lets them go
```

Each holds some 200 MB while it is kept, more for a large model, and `auto` then
weighs no start. No more are started than half of the machine's memory has room
for, since each reads the whole model to build its part of it: some 200 MB each,
20 bytes for each character of the model as JSON, and the states at every output
time between them. A machine of 16 GB has room for ten on most models, and for
six on one of 330,000 states at 400 times whose file is 27 MB; and
`stats['split']['why']` says so where that decided.

The solves of four made-up models on ten cores, once they are compiled:

| Model | Whole | In parts | In parts, the processes kept |
| --- | --- | --- | --- |
| an assessment's kind, 32 parts of many sizes, 16,188 states | 4.0 s | 2.9 to 3.8 s | 1.2 to 1.3 s |
| 32 decay chains of many sizes, 30,000 states | 2.3 s | 2.4 s | 0.6 to 0.7 s |
| 16 decay chains alike, 28,800 states | 1.2 s | 2.2 s | 0.5 to 0.7 s |
| 32 chains, each stiff at a time of its own, 11,520 states | 6.7 s | 2.1 s | 0.3 s |

A model of a few thousand states is quicker whole, where the processes are to be
started for it.

### Probabilistic runs

```python
p = m.run_probabilistic(1000, seed=1, workers=8, keep=['Dose'], progress=True)
p['Dose [I-129]']                              # (realisations, times)
p.quantiles('Dose [I-129]')                    # 5th, 50th and 95th percentiles over time
p.sample('Kd[I-129]')                          # the values one input took
p.what_drove('Dose [I-129]', at='max')         # which inputs the spread came from

m.run_probabilistic(tornado={'low': 0.05, 'high': 0.95})
m.run_probabilistic(gsa={'method': 'sobol', 'options': {'samples': 512}})
m.run_probabilistic(100, keep=['Vault', 'Dose'])  # a sub-system: what it holds, added up
```

A tornado, a sensitivity design and an input that moves with others -- by a
correlation or in a group -- read a list of values (`pg`) by the size of its
values, whatever order it is written in: the 5th percentile of a thousand is the
fiftieth from below. A list drawn at random on its own is read by its places, and
one read in order by the number of the realisation, so nothing can be made to move
with that one: `p.stats['correlationProblems']` says which correlation or group it
was left out of.

`keep` names the blocks or series kept, every endpoint by default. A
sub-system's path among them keeps what it holds -- its compartments, waste
packages' inventories and far-field paths -- added up in each realisation, one
series of its own for each index (`Vault [I-129]`, of kind `system`), as the
application keeps a scene's shape that stands for it
(`kompartment.engine.probabilistic.held_sums`).

The design is drawn whole in every process, from the same named streams the
application draws from, so the samples are the application's and the answer
does not depend on `workers`. With `workers` above 1 the realisations are
shared between processes in chunks, each process building the model once and
taking the next chunk as it finishes one; the processes are started as a
split's are: with `spawn`, loading only this package and never the calling
script (so no `if __name__ == '__main__':` guard is needed), each keeping its
numerical libraries to one thread. The scenarios of `run_scenarios(workers=...)`
are shared out the same way. A failure in the first realisation fails the run;
any other is recorded (its row NaN, `p.ran` 0) and the run goes on.

The realisations are kept at the output times, which every one of them was
reported at, so that a band can be read down them. `own_times=True` keeps each
on its own times as well: the solver's steps and the output times, as a run of
the model reports them with its output times spaced `both` (any other spacing
is refused). A peak narrower than the output times' spacing, at a time that
differs between the realisations, is then seen where it is:

```python
m.simulation.spacing = 'both'
p = m.run_probabilistic(1000, seed=1, workers=8, keep=['Dose'], own_times=True)
p.times_of(17)                                  # realisation 17's own times (from 0)
p.own('Dose [I-129]', 17)                       # the series at them
p['Dose [I-129]']                               # every realisation at the output times, as before
p.to_hdf5('run.h5')                             # every realisation on its own times
```

Each realisation's own times and series are those of the realisation replayed
as a run (`run_realization`), to the bit, and at the output times they are
those of a run without `own_times`; the statistics and the bands are read at
the output times. The file `to_hdf5` writes then holds every realisation, and
one by its number, on its own times: `/time` a time × realisation matrix, each
realisation's times first in its column and zeros after them, with how many
each has (`n_times`, or the dataset `/time_n_times` for more than 4096
realisations), and every series laid out the same way, as SKB's result files
hold the solver's steps of each iteration -- the C++ engine's file
(`--own-times`) and the Julia package's (`own_times=true`) to the byte. What a
run is refused at for its size speaks for
the output times only: the steps come on top, at most 8000 per realisation.
A failed realisation has the output times, and NaN at them.

`progress=True` shows how far the run has got and how long it has left, on one
line that is redrawn in place in a terminal or a notebook:

```
Probabilistic run [#########---------------] 380/1000 realisations  38%  0:41, about 1:07 left
```

It goes to standard error (standard output in a notebook), or to a stream
given as `progress=`; written to a file, it is a line per tenth of the way.
The time left is the pace since the first realisation, which also builds and
compiles the model. For a display of your own, `on_progress=lambda done,
total: ...` is called after every realisation, with `workers` or without, and
`on_part=lambda done, total, part: ...` while they are solved, at most ten
times a second: how far along the ones being solved are between them, in
realisations, each its share of the output times passed -- so that a display
moves while a realisation of minutes is solved.

### Sensitivity and calibration

```python
s = m.local_sensitivity(['Kd[I-129]', 'geoTransit'])      # dy/dp integrated with the model, df/dp exact
cal = m.calibrate(
    targets=[{'output': 'Dose [I-129]', 'when': 'max', 'value': 1e-5}],
    variables=[{'key': 'Kd[I-129]', 'lower': 1e-3, 'upper': 10, 'space': 'log'}],
    method='nelder', apply=True)                           # apply=True writes the values found
cal['precision']                                           # how well they are known: standard errors,
                                                           # ~95 % ranges, correlations
m.put_values([{'key': 'Kd[I-129]', 'value': 0.5}])         # the same by hand
```

A calibration says how well it knows the values it found, as the application
does: from the misfit left at the answer and the endpoints differenced along
each value there, a standard error and a range of about 95 % per value (a
factor either way for one searched in its logarithm) and the correlations
between them -- or why it cannot, with no more endpoints than values, a value
on its bound or one no endpoint moves. `precision=False` leaves it out, and the
runs it takes.

### Result files and data files

```python
res.to_hdf5('run.h5')                          # the result file the assessment tools read
res.save('run.zip')                            # the model with its run beside it
res = kp.load_results('run.zip')               # ... opened again, here or in the application
print(res.run_log())

m.export_data('data.xlsx')                     # every parameter and lookup table, as rows
m.export_data('data.h5', blocks=['Kd', 'Q'])   # or some of them, as HDF5
report = m.import_data('data.xlsx')            # edited values, distributions, tables read back
print(report)                                  # what it read, and what it could not match
m.data_rows()                                  # the rows themselves
```

Each is the file the application writes: an HDF5 result file from the
application's own numbers comes out the same byte for byte, an archive
written here opens in the application with the run in place and one written
there opens here, and the data files go both ways.

A probabilistic run goes into an archive beside its model too, as the
application's *Model with results* carries one (`results/sample/`), and opens
there as the sample it was:

```python
from kompartment.io.dataset import write_sample_archive
write_sample_archive(m.run_probabilistic(iterations=1000), 'run.zip', project=m.raw)
```

### Lists of values in a data file

A model whose lists of values (`pg`) are large -- a thousand realisations for
each of thousands of parameters and table points -- can keep them in an HDF5
file beside it rather than in its JSON (see the Guide's *A sample kept in a data
file beside the model*):

```python
m.save('CC1.json.gz', data=True)           # every list of numbers into CC1.h5 beside it
m.save('CC1.json', data='samples/CC1.h5')  # or a file named
m.save('CC1.json.gz', data=True, compress=True)  # its larger datasets shuffled and deflated (level 4, or 1-9)
m = kp.load('CC1.json.gz')                 # the lists stay in the file until a run reads them
m.data_links()                             # [(where, {'h5': path, 'row': k}), ...]
m.run_probabilistic(1000)                  # read from CC1.h5, the SHA-256 checked first
m.inline_data()                            # read into the model, and the file let go
```

A list can be linked by hand as well, to a dataset of a file of your own: the model's `data_file` names the
file (from the model file's folder, or absolutely; a `sha256` is optional), and the list's `values` say where in
it the list is -- a dataset, the row of a matrix, and `start` and `count` for a part of the row:

```python
m.raw['data_file'] = {'path': 'samples.h5'}
m['Kd'].set_distribution('pg', at='Cs-135', values={'h5': '/samples/Kd', 'row': 3})
m['Q'].set_point_distribution(1, 'pg', values={'h5': '/curves/Q', 'row': 0, 'start': 1})
```

A link that no engine could read -- a key other than `h5`, `row`, `start` and `count`, no dataset, a row that is
not a whole number of at least 0 -- is refused as it is given; whether the file holds what it names is said when the
file is read, by `check()` or a run.

`load` remembers the model file's folder (`m.data_dir`), which the data file is
named from -- or reads it out of the archive, for a `.zip` that carries it beside
the model, as the application saves one; `Model.from_dict(d, data_dir=...)` and `from_json(text,
data_dir=...)` give it for a model that came from elsewhere. Saved again without
`data`, a model keeps its links, `data_file` named from where it is saved. The
model in memory is never changed by saving. `check()` says a data file that is
missing, another or short of a list; the engine refuses a project dictionary
with links nobody read (`kompartment.io.datalinks.resolve(project, folder)`
reads them). The C++ engine and the Julia package read the same files.
`compress` writes each dataset of at least 16 KB (`datalinks.COMPRESS_FROM`) as one chunk, shuffled and
deflated, as h5py writes `compression='gzip', shuffle=True`: a sample of doubles comes to some 60-70 % of its
size, and every engine and the application read it. Without it the file is the application's, byte for byte.

A lookup table can take a sample of curves whole, one per realisation, rather
than a list on each of its points (see the Guide's *A table's curves, one per
realisation*): `realisations` beside its points, a row per realisation and a
value per point,

```python
table['points'] = [[0, 0], [100, 2.1e-6], [1000, 3.4e-7]]
table['realisations'] = {'values': curves, 'pos': 0}   # curves: R rows of 3, a list or a NumPy array
```

and realisation `i` takes row `(pos + i) % R`. The table is then no sampled
input: the run keeps no series of its points, and a tornado or a sensitivity
design holds it at its points' own curve, as does a partial run that does not
name it (`varied=['k', 'Release']`, an entry's as `'Release [I-129]'`). `save(data=True)` moves the curves
into the data file with the lists, a matrix per table, linked as
`{'h5': path, 'realisation': 'row'}`.

### The engine behind serve.py

The application's `serve.py` can hand the page's runs to this package instead of
solving them in the browser. It starts `python3 -m kompartment.service` once and
keeps it: a line of JSON a message, jobs and cancels in on standard input,
progress and what became of each job out on standard output, and each run
written as the archive above -- or kept, and sent without its states, its series
then asked for as the page shows them (`series`), the whole run when the page
needs it (`archive`), and let go of (`forget`). A probabilistic run kept for the
page goes without its realisations, which the page asks for as it needs them:
the bands (`bands`), every realisation of a series (`realisations`), one time
across them all (`column`) and one realisation (`realisation`). It runs the
analyses the page hands it as well: a tornado or a sensitivity design (a
`probabilistic` job with `tornado` or `gsa`), a replayed realisation (`replay`),
a calibration (`calibrate`, its best so far said on the way), dy/dp
(`local-sensitivity`), Check the run of a run it holds (`check-run`: the
careful run solved beside it and set against it here, only the report sent back;
`kompartment.engine.checkrun`), what the diagram shows of a run it holds, *Where
it goes*, what a scene's arrows carry between its shapes and a Profile part's
chain (`holdings`, `account`, `scene-flows`, `profile`: worked out over its
states, only they sent back; `kompartment.engine.flows`,
`kompartment.engine.profiles`), and an edit
worked out over the states of a run it holds (`re-evaluate`, held in its place). See the module's notes for the
protocol.

### Importing

```python
m = kp.Model.from_eco('project.eco')           # an Ecolego project, assessment or model.xml
m.import_report.skipped                        # what could not come across, and why
m.import_report.warnings
```

### Exporting to Ecolego

```python
m.save('project.eco')                          # an Ecolego 6 project
out = m.to_eco()                               # or in memory: out.bytes, out.xml, out.report
print(m.export_report.summary())               # what went out, and what could not
m.export_report.skipped                        # left out, with the reason: no Ecolego equivalent
m.export_report.rewritten                      # written as the Ecolego construct that says the same

from kompartment.io.ecoexport import export_eco
out = export_eco('model.json')                 # a path, a project dict or a Model
```

The application's *Save → Model → Ecolego project* and this give the same file
for the same model, byte for byte: `model.xml`, an empty `views.xml` and
`.version` in a ZIP whose entries are stored, dated 1980-01-01 unless
`modified=` gives a date. The file is written as the importer reads a
project, so `kp.Model.from_eco` gives back the model that went out, apart from
what the report lists; the Guide's *Exporting to Ecolego* says what maps to
what, what is written in another form (an inflow as a transfer from a source,
a narrowed transfer with zeros outside its sub-set, an availability folded
into the rate, a logarithmic output grid as its list of times, a far-field
path as a sub-system of its cells and the transfers between them, the
equations in Ecolego's spelling by `kompartment.io.ecoequation`, which
translates as the application does, the scenario list as Ecolego's own
`Scenarios`, and a model with no endpoint list with every block on it) and
what is left out (waste packages, events, a far-field path that is switched
off, summed fluxes, blocks on the `Compartments` and `Transfers` lists, calls
to `percentile()`, the double-triangular distributions, correlations and the
diagram). The files have been opened and run in Ecolego 6.5 itself, and give
the numbers a run here gives. A far-field path's layers are laid out by the
package's engine, as a run lays them out at its start, so exporting one needs
numpy. The model's author goes out as the project's.

### Speed

The equations are compiled to numpy, statements of the same shape merged into
one expression, and the derivative assembled as one sparse product in the
application's order. With numba installed every run goes further, whatever
the model: its derivative is compiled to machine code -- every function of
the language, the blocks that remember, discrete events, the clock worked out
every `min_change_time`, far-field paths -- and so is the solver's loop, for
the NDF, Rosenbrock (2,3), Dormand-Prince, every Julia-derived method and the
two switching solvers, step for step and event for event
(`kompartment.engine.compiled`), so that a run returns to Python only when it
ends. A compiled run takes the same steps as the Python path to the last bit,
on numpy 1 and 2 alike: the same states, statistics, recorders and failures.
So it is the default (`compiled='auto'`); `m.run(compiled=False)` keeps to
Python, and `compiled=True` insists, which only a Python without numba
refuses.

The solver's loop needs numba 0.62 or later. An error a model raises inside
compiled code -- a transport position below zero, a lookup with no x value --
reaches the loop through a first-class function call, and numba 0.60 drops
it there: it prints "Exception ignored" and the run goes on past it. With an
older numba the Julia-derived methods and the switching solvers keep their
Python loop on the compiled model, whose functions hand their errors on, and
the NDF, Rosenbrock (2,3) and Dormand-Prince keep to the Python path
(`compiled=True` refuses them); `res.stats` says so.

```python
res = m.run()
res.stats['compiled']                          # True: the model was compiled
res.stats['compiled_loop']                     # and the solver's loop with it
res.stats.get('compiled_loop_why')             # why not: SciPy's solvers keep their own
res.stats.get('compiled_jacobian')             # the analytic Jacobian compiled too, where there is one
res.stats.get('compiled_jacobian_why')         # why not: a semi-analytical far-field path, say
res.stats.get('compiled_why')                  # why not compiled at all
```

SciPy's three solvers keep the loop of their own, in Python, and run it on
the compiled model: its derivative, what the recorders keep at each step.
`auto` runs its explicit start on the compiled loop and hands the rest of the
run to the compiled NDF; `auto_julia` switches between its methods there.
Warm, against the Python loop: 9 to 57 times quicker on the bundled examples
for the explicit methods, GMRES and `auto`, 4 to 6 times on 600 to 1600
states for GMRES; 20 to 40 times where every step forms W from the model's
analytic Jacobian (Rodas5P, `rosenbrock23`, `auto_julia` on a small model).
Local sensitivity integrates the model's derivative, compiled, in equations
of its own (`m.local_sensitivity(..., compiled='auto')`).

A sparse iteration matrix -- the NDF's and Rosenbrock's -- is factorised by
the application's own sparse LUs, which this package has compiled with numba:
the same choice between them, the block LU a run's start took taken again at
its next start as the application takes it, the same pivots, the same bits
(`kompartment/engine/solvers/sparselu.py`, checked against the application's by
`test_engine_sparse.py`). The Julia-derived methods' sparse W is factorised by
their package's own sparse LU, compiled the same way
(`engine/solvers/julia/packagelu.py`, `test_engine_package_lu.py`). The
compiled loops form and solve with them in place. The model's analytic
Jacobian is worked out in the loop too (`engine/compiled/jacobian.py`), to the
Python one's bits. A few things are worked out in Python even then, called
back from the compiled code: LAPACK's factorisations and solves of the NDF's
and Rosenbrock's dense matrices of more than 200 states (the Julia-derived
methods call the same LAPACK routines from the compiled loop), progress, the
analytic Jacobian of a model with a far-field path whose settings move or one
worked out semi-analytically, and that semi-analytical path itself, whose
release is the recorded history of its inflow convolved with the path's unit
responses, kept in Python as the Python path keeps it. Its arithmetic -- recording and merging the pieces, the sum over
the history and the step being taken -- runs as numba kernels of its own on
either path, a call for every source of the path at once, to the same bits
as numpy and Python make of it. A path on cells whose
settings move during the run is worked out again in the compiled code as
they move, and handed to Python only to hold the matched layers it lays out
and to raise what the Python path raises.

A model's first run compiles it: a second or two for most models, a minute or
two for one of hundreds of thousands of algebraic slots. The package's own
compiled code -- the solvers' loops and the sparse LUs -- is compiled on its
first use after it is installed or changed, in about a minute, and cached too. After that, runs and
other processes load it from the cache -- `KOMPARTMENT_CACHE`, or the user's
cache directory -- in a fraction of a second. The compiled code
holds the model's structure and neither its numbers nor its sizes, which it
reads at run time. So a model's realisations in a probabilistic run share it,
and mostly its parts in a split one -- a part of a single material has code of
its own, the same for each such part -- and a number changed in an equation
compiles nothing anew.
Of processes that need the same code at once, as a split run's do, one compiles
it and the others wait for it (on Linux and macOS), and they read and write the
cache under a file lock: numba's own cache, written by several processes at once,
can file one compiled version under another's types, and a model whose
compile finds it goes to the Python path. Measured on a laptop, best of three
runs:

| Run | Python | Compiled |
| --- | --- | --- |
| four-compartment, NDF | 15 ms | 0.7 ms |
| decay-chain, NDF | 104 ms | 2.2 ms |
| biosphere, NDF | 26 ms | 1.4 ms |
| landscape, NDF | 58 ms | 3.9 ms |
| waste-packages, Dormand-Prince | 0.99 s | 17 ms |
| recorders (a discrete event), NDF | 69 ms | 2.0 ms |
| made-up, 21 events and 9 recorders, NDF | 62 ms | 8.2 ms |
| farfield (1,581 states), NDF | 0.62 s | 0.36 s |
| farfield worked out semi-analytically, NDF | 0.21 s | 0.12 s |
| farfield, its F/TW following the clock, NDF | 3.3 s | 0.41 s |
| biosphere, Radau IIA 5 | 29 ms | 2.5 ms |
| biosphere, FBDF | 87 ms | 3.7 ms |
| oregonator, Rodas5P | 238 ms | 6.2 ms |
| waste-packages, FBDF | 164 ms | 5.8 ms |
| made-up decay chains, 2,000 states | 0.27 s | 0.16 s |
| made-up decay chains, 16,000 states | 1.9 s | 1.4 s |
| biosphere, Sobol design of 272 runs, one process | 12.1 s | 1.35 s |

The application takes 2.5 s over the biosphere's Sobol design. On a large
model the gain shrinks: what is done with the iteration matrix is compiled on
both paths -- its solves, which wait on one another down a chain of
compartments, take much of a sparse model's run -- and building the model is
Python either way (a third of the 16,000 states' run).

Each worker process of a probabilistic run or a split run is compiled like
any other.

## Where this differs from the application

In editing, nowhere that the parity tests can find. In a run:

- The iteration matrix is factorised as the application factorises it --
  densely below 24 states, and above that by its own sparse LUs where they
  pay -- but for a dense matrix of more than 200 states, which is LAPACK's,
  and without numba, when every matrix is LAPACK's or SuperLU's. Where the
  two differ, the run log's sparse flag and fill differ, and the solutions
  agree to round-off.
- The numbers of a run agree with the application's to round-off rather
  than to the last bit (see *Running a model*): step counts usually match
  and can differ by a few per cent where an error estimate sits at rounding
  level.
- The Julia-derived solvers factorise a dense W with LAPACK, through SciPy,
  and without numba a sparse one with SuperLU; the solutions agree to
  round-off. A sparse W is otherwise factorised by the application's own LU,
  to the bit.
- *Split into parts* runs its parts in processes rather than workers, so
  `auto` decides with numbers of its own, and weighs what it costs to build
  each part on its own (see *Solving in parts*). A run
  with a SciPy solver is split here, where the application would have each
  worker download a Python runtime; a run that is itself in a worker
  process, such as a scenario of `run_scenarios(workers=3)`, is not. A
  min/max or a running mean is taken from the part that owns what it reads.
  One that reads more than one part (the peak of a total over nuclides) is
  solved whole, where the application splits the model and reports the
  total's value at each time as its peak.

## Tests

```sh
cd tests && python -m unittest
```

With Node available, `test_app_parity.py` runs the application's own code
beside this package — every bundled example opened, forty-odd edits, the decay
chains, the review stamps, 2,200 numbers formatted — and compares the results as
JSON text, key order included. The `test_engine_*` files do the same for runs:
through `tests/node/engine.mjs` the application builds and solves every
bundled example, and the layout of the equations, the derivative at random
states, the step counts and every series are compared with the engine's; the
other `test_*` files do it for the samplers, the sensitivity methods, the
optimisers, the importer and the file formats. `test_eco_export.py` exports
every bundled example and the made-up models of `test/eco-export-fixture.js`
through `tests/node/eco_export.mjs` and here, and compares the archives byte
for byte; then reads each export back with both importers, compares what
comes back with the model that went out, and runs the two. `test_engine_flows.py`
reads what each block holds and each line carries, *Where it goes*, and what
moves between a scene's shapes, from the browser's own states of the bundled
examples
(`../test/fixtures/flows.json`, written by `node test/flows-fixtures.mjs`), and
asks for the browser's numbers to the bit; `test_engine_profiles.py` reads a
Profile part's chains -- far-field paths and transports -- from the browser's
states of the cases its own tests ask (`../test/fixtures/profiles.json`, written by
`node test/profiles-fixtures.mjs`), and asks for its numbers, depths and refusals.
`test_service.py` has a kept run's outputs sent a block at a time and compares
them with the application's (`../test/fixtures/byblock.json`, written by `node
test/byblock-fixtures.mjs`), list for list.
`test_modelshape.py` holds what is said of a file that has not the form of a
model to the application's answers: those in `../test/fixtures/modelshape.json`,
written by `node test/modelshape-fixtures.mjs`, and those it gives through Node
for every kind of value in every place the format has.
`test_engine_split.py` compares
the partition and the plan of a split run with the application's, and split
runs with whole ones, and has their processes kept from run to run, stopped,
interrupted and left without the program that started them;
`KOMPARTMENT_SPLIT_TIMING=1` adds a timing of a large
made-up model, whole against split. `test_engine_compiled.py` runs the bundled
examples and made-up models on the compiled path and the Python path, and
asks for the same states, statistics, recorders, series and failures to the
last bit, across every function of the language, the blocks that remember,
discrete events, `min_change_time`, far-field paths of every kind, every
solver and the solvers' settings, the non-negative constraint, sparse
matrices and the solver's own steps as output;
`test_engine_compiled_julia.py` does the same for the compiled loops of the
Julia-derived methods and the switching solvers, and
`test_engine_compiled_farfield.py` for a
far-field path whose every setting follows the clock or the state;
`test_engine_compiled_jacobian.py` holds the compiled analytic Jacobian to the
Python one's bits, its gradients and its matrix, at many states of every
bundled example and of models that reach every derivative rule;
`test_engine_sparse.py` and `test_engine_package_lu.py` hold the compiled
sparse LUs to the application's, factorisation by factorisation;
`test_engine_compiled_cache.py` has processes compiling at once share the
cache, one compile what several need, and none find code it did not ask for.
`tools/gen_data.mjs` writes this package's `data/` and the Julia package's from
the application's sources: the ICRP 107 table, the functions and the reserved
names, and the form of a model file. `--check` says whether they are current.

## Licence

MIT, as Kompartment. See [LICENSE](LICENSE). The ports keep the notices of what
they port, beside them: OrdinaryDiffEq.jl's in `kompartment/engine/solvers/julia/LICENSE`,
GlobalSensitivity.jl's and SALib's in `kompartment/stats/`, all MIT. Two files are under
other terms: `kompartment/engine/solvers/julia/krylov.py` ports the GMRES of Krylov.jl,
and `kompartment/engine/compiled/krylov.py` compiles that port; like Krylov.jl, they are
subject to the Mozilla Public License 2.0.
