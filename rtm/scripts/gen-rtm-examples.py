#!/usr/bin/env python3
"""Writes rtm/js/rtm-examples.js: the models the page offers to load.

Each is written out below, chosen to show one thing the model text can do and,
wherever there is one, to have an answer that can be checked against something
other than this code.

    python3 rtm/scripts/gen-rtm-examples.py

They are embedded rather than fetched, so that a page opened from a disk can
still load them.
"""
import datetime
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
OUT = ROOT / 'rtm/js/rtm-examples.js'


# ---------------------------------------------------------------------------
# The written examples
# ---------------------------------------------------------------------------
EXAMPLES = [
    dict(
        id='ab', group='Getting started', label='A → B → C',
        view={'tab': 'time', 'picked': ['A', 'B', 'C'], 'cell': 0, 'logT': False, 'logY': False},
        text='''\
# A turns into B, and B into C, in one stirred glass.
#
# What stands after a # is a comment, for you and not for the page. Each part
# of the text begins with its name in < >. On the line of a reaction, k says
# how fast it goes: k times what there is of the substance before the arrow.

<SETTINGS>
MODE = batch          # one stirred cell, no transport
TEND = 20             # how long to integrate, in the unit below
TIME_UNIT = second

<SPECIES>
A  1.0                # name, then the concentration it starts at
B  0.0
C  0.0

<REACTIONS>
A => B, k = 0.5       # mass action: the rate is k times A
B => C, k = 0.2
''',
    ),
    dict(
        id='mm', group='Getting started', label='Michaelis–Menten',
        view={'tab': 'time', 'picked': ['S', 'P'], 'cell': 0, 'logT': False, 'logY': False},
        text='''\
# An enzyme that turns S into P, and can only work so fast.
#
# With k = the page works out the rate by itself: k times what there is of
# each substance before the arrow. With r = you write the rate. [S] is how
# much there is of S. The brackets keep a name like H+ from being read as an
# addition.

<SETTINGS>
MODE = batch
TEND = 400
TIME_UNIT = second

<SPECIES>
S  1.0E-3             # substrate
P  0.0                # product

<REACTIONS>
S => P, r = vmax*[S]/(km + [S]), vmax = 1.0E-5, km = 2.0E-4
''',
    ),
    dict(
        id='robertson', group='Standard test cases', label='Robertson (1966), stiff kinetics',
        reference='H. H. Robertson, "The solution of a set of reaction rate equations", in '
                  'J. Walsh (ed.), Numerical Analysis: An Introduction, Academic Press (1966). '
                  'Used as the stiff benchmark by Hairer & Wanner and by every ODE suite since.',
        view={'tab': 'time', 'picked': ['A', 'B', 'C'], 'cell': 0, 'logT': True, 'logY': True, 'yFrom': '1e-10'},
        text='''\
# Robertson's problem, from 1966: the classic test of a solver.
#
#   A       -> B         k1 = 0.04
#   B + B   -> C + B     k2 = 3e7      (one B is used up, the other comes back)
#   B + C   -> A + C     k3 = 1e4
#
# The fastest reaction is nearly a billion times as fast as the slowest. A
# solver has to take long steps all the same, or it never gets to the end.
#
# A + B + C is exactly 1 at every time, which is the first thing to check. B
# rises to 3.65e-5 within the first hundredth of a second, and then falls and
# falls. The answer that everybody quotes is the one at t = 0.4:
#     A = 0.9851721   B = 3.3864e-5   C = 0.0147939
# Tick all three, with a log time axis, and read it off.

<SETTINGS>
MODE = batch
TEND = 1.0E7
TIME_UNIT = second

<SPECIES>
A  1.0
B  0.0
C  0.0

<REACTIONS>
A => B, k = 0.04
B + B => C + B, k = 3.0E7
B + C => A + C, k = 1.0E4
''',
    ),
    dict(
        id='brusselator', group='Standard test cases', label='Brusselator, an oscillator',
        reference='Prigogine and Lefever (1968). The parameters here are the usual A = 1, B = 3, '
                  'which is past the Hopf bifurcation at B = 1 + A².',
        view={'tab': 'time', 'picked': ['X', 'Y'], 'cell': 0, 'logT': False, 'logY': False},
        text='''\
# The Brusselator: two substances that never come to rest.
#
# X makes more of itself, and uses up Y as it does. When the Y is gone it
# stops, until there is enough Y again. A and B are fixed: what they give is
# never used up.
#
# It goes round for ever when B is more than 1 + A², which is 2 here. With less
# it comes to rest, at X = A and Y = B/A.

<SETTINGS>
MODE = batch
TEND = 60
TIME_UNIT = second

<SPECIES>
A  1.0  fixed         # fixed: drives the rates, never changes
B  3.0  fixed
X  1.0
Y  1.0

<REACTIONS>
A => X, k = 1.0                   # X made from the reservoir
B + X => Y, k = 1.0               # and turned into Y
X + X + Y => X + X + X, k = 1.0   # the autocatalytic step
X => , k = 1.0                    # X leaves
''',
    ),
    dict(
        id='carbonate', group='Chemistry', label='Carbonate speciation',
        view={'tab': 'composition', 'comp': {'view': 'listing', 'along': 'time', 'cell': 0}},
        text='''\
# Carbon dioxide in water: what becomes of it, and the pH that makes.
#
# There are no rates here. What is under <EQUILIBRIUM> goes so fast that it is
# always done. EQUILIBRATE = 1 has the page put the water in balance before
# the run begins. All the carbon together stays the same as it does, and so
# does the charge: the page finds out from the relations what is to be kept.
#
# The amounts below are far from the answer on purpose.

<SETTINGS>
MODE = batch
TEND = 1
TIME_UNIT = second
EQUILIBRATE = 1

<SPECIES>
H+      1.0E-7
OH-     1.0E-7
CO2     1.0E-3
HCO3-   1.0E-5
CO3-2   1.0E-9

<EQUILIBRIUM>
 <=> H+ + OH-,          logK = -14      # water; nothing on the left
CO2 <=> H+ + HCO3-,     logK = -6.35
HCO3- <=> H+ + CO3-2,   logK = -10.33
''',
    ),
    dict(
        id='tracer', group='Transport', label='Tracer in a column',
        view={'tab': 'profile', 'picked': ['X'], 'profile': {'species': 'X', 'times': '2.5e4, 5e4, 1e5, 2e5, 3e5', 'log': False}},
        text='''\
# Something dissolved follows the water down a column.
#
# LEFT = dirichlet holds the water at the inlet at left=. The front goes as
# fast as the water in the pores, and gets wider by D.
#
# The exact answer is Ogata and Banks's, from 1961. The cells widen the front
# too, as if D were larger by half a cell's length times the speed. With
# CELLS = 20 that is a lot, and the page says so under the text.

<SETTINGS>
MODE = transport
CELLS = 400
LENGTH = 1.0
GRID = linear
DIFFUSION = 1
ADVECTION = 1
VELOCITY = 1.0E-6     # m/s, positive left to right
POROSITY = 1
LEFT = dirichlet
RIGHT = neumann
TEND = 3.0E5
TIME_UNIT = second

<SPECIES>
X  0.0  D=2.0E-8  left=1.0

<REACTIONS>
''',
    ),
    dict(
        id='danckwerts', group='Transport', label='Danckwerts inlet and free exit',
        view={'tab': 'time', 'picked': ['X'], 'cells': '9, 19, 29, 39', 'timeIn': 'pv', 'logT': False, 'logY': False},
        text='''\
# What may cross the ends of a column, and why it matters at the inlet.
#
#   robin      the water carries left= in, and nothing else crosses. This is
#              the inlet of a column that is fed. Danckwerts described it.
#   free       the water takes out what it has.
#   dirichlet  the end is held at left=. More comes in than the water brings,
#              for it spreads in by itself as well.
#   neumann    nothing crosses: a wall.
#
# Write LEFT = dirichlet, and compare the column at the same time.

<SETTINGS>
MODE = transport
CELLS = 40
LENGTH = 1.0
DIFFUSION = 1
ADVECTION = 1
VELOCITY = 1.0E-6
LEFT = robin
RIGHT = free
TEND = 2.0E6
TIME_UNIT = second

<SPECIES>
X  0.0  D=2.0E-7  left=1.0

<REACTIONS>
''',
    ),
    dict(
        id='retarded', group='Transport', label='Sorption: a retarded front',
        view={'tab': 'profile', 'picked': ['X', 'Y'], 'profile': {'species': '*ticked', 'times': '6e5', 'log': False}},
        text='''\
# Two fronts: one goes with the water, the other clings to the grains.
#
# R= on a species' line says how many times slower it goes. Y has R = 4: three
# quarters of it sit on the grains at any time, and one quarter goes with the
# water. Its reactions are slowed as much, for they reach only what is in the
# water. R= may also be the name of a parameter, and so differ from cell to
# cell.

<SETTINGS>
MODE = transport
CELLS = 200
LENGTH = 1.0
DIFFUSION = 1
ADVECTION = 1
VELOCITY = 1.0E-6
LEFT = robin
RIGHT = free
TEND = 6.0E5
TIME_UNIT = second

<SPECIES>
X  0.0  D=2.0E-8  left=1.0          # unretarded
Y  0.0  D=2.0E-8  left=1.0  R=4     # four times slower

<REACTIONS>
''',
    ),
    dict(
        id='doseprofile', group='Transport', label='A source that varies down the column',
        view={'tab': 'profile', 'picked': ['P'], 'profile': {'species': 'P', 'times': '0.5, 1, 2, 5, 10, 20', 'log': False}},
        text='''\
# A source that is strong at one end and hardly there at the other.
#
# Under <PARAMETERS> a number can be worked out for every cell, from x, how
# many metres in its middle lies, and i, its place in the row. Here it is the
# dose rate of a radiation that fades away from a surface. A porosity that
# changes along a column, or a rate that follows a temperature, is written in
# the same way.

<SETTINGS>
MODE = transport
CELLS = 40
LENGTH = 1.0E-4
DIFFUSION = 1
LEFT = neumann
RIGHT = neumann
TEND = 100
TIME_UNIT = second

<SPECIES>
P  0.0  D=1.0E-9

<PARAMETERS>
DOSE  all  0.64*exp(-x/3.0E-5)    # Gy/s, falling over the alpha range

<REACTIONS>
=> P, k = G*DOSE, G = 1.0E-7      # G in mol/J times the dose rate
''',
    ),
    dict(
        id='matrixtracer', group='Dual porosity', label='Matrix diffusion: a tracer',
        view={'tab': 'time', 'picked': ['X'], 'cell': 99, 'logT': False, 'logY': False},
        text='''\
# Water flows along a crack. The rock beside it holds water that stands still.
#
# Each cell of the column has layers of rock behind it, down to MATRIX_DEPTH:
# twelve, unless MATRIX_CELLS says otherwise. The first is thin, and each one
# is thicker than the one before, for most of it happens next to the crack.
# The page works out the first by itself, here about 9 cm. MATRIX_FIRST sets
# another.
#
# WETTED_SURFACE is how many square metres of rock each cubic metre of the
# water in the crack touches. APERTURE, the width of the crack, says the same
# thing in another way.
#
# The exact answer at the far end is
#     c/c0 = erfc( aw*tw*sqrt(De*Rm) / (2*sqrt(t - tw)) )
# with aw the wetted surface and tw the time the water takes. The run is within
# 0.01 of it on these cells, and nearer on more. With MATRIX_CELLS = 0 there is
# no rock, and the tracer comes with the water.

<SETTINGS>
MODE = transport
CELLS = 100
LENGTH = 20            # m; with VELOCITY = 1 the travel time is 20
DIFFUSION = 1
ADVECTION = 1
VELOCITY = 1
LEFT = robin
RIGHT = free
MATRIX_DEPTH = 60      # m: deep enough to be infinite over this run
MATRIX_POROSITY = 0.0018
WETTED_SURFACE = 500   # m2 of wall per m3 of water
TEND = 120
TIME_UNIT = second

<SPECIES>
X  0.0  D=0  left=1.0  Dm=1.0E-3    # Dm: the effective diffusivity in the rock

<REACTIONS>
''',
    ),
    dict(
        id='farfield', group='Dual porosity',
        label='A far-field path, as Kompartment starts one',
        reference='The path is the one a new far-field block in Kompartment starts with, and this '
                  'text gives the same transport matrix to round-off (rtm/tests, '
                  'section 9). FARF31 solves the same path exactly, in the Laplace domain.',
        view={'tab': 'time', 'picked': ['Tracer', 'Ra226'], 'cell': 'right', 'logT': True, 'logY': True, 'yFrom': '1e-8'},
        text='''\
# Two substances on their way through rock, set up as the app Kompartment does
# it for a new path through the rock.
#
# TRAVEL_TIME is how long the water takes. TRANSPORT_RESISTANCE, called F, is
# that time multiplied by how much rock the water touches: 1000 m2 to each m3
# of it here.
# Every substance has a De, how fast it spreads in the rock, and a Kd, how
# strongly it clings to it. Kdf= would let it cling to the walls of the crack
# as well.
#
# There are 20 cells along the crack and twelve layers of rock behind each.
# RIGHT = semi-infinite lets the rock go on beyond the place where the release
# is read. One unit a year is let in from the start, and "flux through the
# right end" on Against time is what comes out.
#
# The tracer all gets through in the end. Radium-226 clings to the rock, and
# decays there: 2.2E-5 of what is let in comes out on these 20 cells, where the
# exact answer, FARF31's, is 1.72E-5. More cells come nearer: 40 give 1.84E-5,
# and 80 give 1.75E-5.

<SETTINGS>
MODE = transport
CELLS = 20
LENGTH = 100              # m; any length: TRAVEL_TIME sets the flow
TRAVEL_TIME = 100         # a
DIFFUSION = 1
PECLET = 10
LEFT = robin              # water arriving at left= per m3, one unit a year per m2
RIGHT = semi-infinite
MATRIX_DEPTH = 12.5       # m
MATRIX_POROSITY = 0.0018
MATRIX_DENSITY = 2700     # kg/m3
TRANSPORT_RESISTANCE = 1E5  # a/m: F
TEND = 1.0E6              # a
TIME_UNIT = year

<SPECIES>
#           start   De (m2/a)  Kd (m3/kg)
Tracer      0  left=1  De=1E-4
Ra226       0  left=1  De=1E-4  Kd=4.5E-4

<REACTIONS>
Ra226 => , k = 4.3322E-4, on = inventory   # 1 600 a, of the whole inventory
''',
    ),
    dict(
        id='releasehistory', group='Dual porosity',
        label='A release history through a far-field path',
        view={'tab': 'time', 'picked': ['I129', 'Cs135'], 'cell': 'right', 'logT': True, 'logY': True, 'yFrom': '1e-6'},
        text='''\
# What leaks out of a canister, year by year, on its way through the rock.
#
# <TABLE release> is the leak: the time first, in the model's own unit, and a
# column for each nuclide. release(t, I129) reads it at the clock, and
# "=> I129" with nothing before the arrow lets it in. IN puts it in the first
# cell. "flux through the right end" on Against time is what comes out of the
# path, in the same unit as what goes in.
#
# The run starts anew at every row of the table, so that it steps over nothing.
# After its last row a table goes on with the last value. So a leak that ends
# has to end in zeros.
#
# The path is the one of "A far-field path, as Kompartment starts one".

<SETTINGS>
MODE = transport
CELLS = 20
LENGTH = 100              # m; TRAVEL_TIME sets the flow
TRAVEL_TIME = 100         # a
DIFFUSION = 1
PECLET = 10
LEFT = robin
RIGHT = semi-infinite
MATRIX_DEPTH = 12.5       # m
MATRIX_POROSITY = 0.0018
MATRIX_DENSITY = 2700     # kg/m3
TRANSPORT_RESISTANCE = 1E5  # a/m: F
TEND = 1.0E6              # a
TIME_UNIT = year

<TABLE release>
t         I129    Cs135   # mol a year per m2 of the water's cross-section
0         0       0
1000      0       0       # a canister fails at 1000 years:
1100      1       0.5     # the gap inventory first,
5000      0.4     0.4     # then the fuel dissolving
2.0E4     0.1     0.2
1.0E5     0.01    0.05
1.0E6     0       0

<SPECIES>
#        start          De (m2/a)   Kd (m3/kg)
I129     0  left=0  De=1E-4                  # does not sorb
Cs135    0  left=0  De=1E-4      Kd=0.01

<PARAMETERS>
IN  all  0
IN  0    1/w  fracture        # into the first cell's water

<REACTIONS>
=> I129,  r = IN*release(t, I129)
=> Cs135, r = IN*release(t, Cs135)
I129  => , k = 4.41E-8, on = inventory    # 1.57e7 a
Cs135 => , k = 3.0E-7,  on = inventory    # 2.3e6 a
''',
    ),
    dict(
        id='u238chain', group='Dual porosity',
        label='U-238 chain in a fracture (SKB TR-19-06)',
        reference='SKB TR-19-06, Appendix B: Table B-2 (nuclide data) and the representative '
                  'trajectory of Figure B-6 — travel time 235.2 a, F = 80 090 a/m, length '
                  '2 237 m, matrix porosity 0.0019, bulk density 2 700 kg/m³, penetration depth '
                  '4.5 m, Peclet number 10.',
        view={'tab': 'time', 'picked': ['U238', 'U234', 'Th230', 'Ra226', 'Pb210', 'Po210'], 'cell': 'right', 'logT': True, 'logY': True, 'yFrom': '1e-16'},
        text='''\
# Uranium-238 and five that it decays into, along a crack in the rock.
#
# Everything is per year. TIME_UNIT = year tells the page so, and changes no
# number.
#
# The path is the one of SKB TR-19-06, Appendix B: 2237 m in 235.2 years, with
# a transport resistance F of 80 090 a/m, which is 340.5 m2 of rock to each m3
# of water. Kd is how strongly each clings to the rock. That holds some of them
# back by thousands of years.
#
# There are twenty layers of rock behind each cell. Polonium-210 is gone in a
# few years and needs a first layer of 5 micrometres. With twelve layers, the
# last would have to be so thick that the uranium came out 4 % wrong. With
# twenty it is 0.2 %.
#
# "on = inventory" lets a decay take everything there is, what sits on the rock
# as well. A rate on its own takes what is in the water, which is right for a
# reaction and wrong for a decay.

<SETTINGS>
MODE = transport
CELLS = 20
LENGTH = 2237          # m
TRAVEL_TIME = 235.2    # a: the flow is LENGTH over it
DIFFUSION = 1
PECLET = 10
LEFT = robin
RIGHT = semi-infinite
MATRIX_CELLS = 20
MATRIX_DEPTH = 4.5     # m
MATRIX_POROSITY = 0.0019
MATRIX_DENSITY = 2700  # kg/m3
TRANSPORT_RESISTANCE = 80090   # a/m: F = aw*tw
TEND = 1.0E6           # a
TIME_UNIT = year

<SPECIES>
#          start  De (m2/a)   Kd (m3/kg)
U238   0  De=2.7E-7  Kd=2.0E-4
U234   0  De=2.7E-7  Kd=2.0E-4
Th230  0  De=2.7E-7  Kd=5.3E-2
Ra226  0  De=8.5E-7  Kd=4.5E-4
Pb210  0  De=8.5E-7  Kd=2.5E-2
Po210  0  De=2.7E-7  Kd=2.5E-2

<PARAMETERS>
# A unit release of U-238 into the first cell: 1 Bq/a over its water volume.
SRC  all  0
SRC  0    0.0089405  fracture      # = 1 / (LENGTH/CELLS) / 1 m2

<REACTIONS>
=> U238, k = SRC

# The chain. Half-lives in years; every one acts on the whole inventory.
U238  => U234,  k = 1.5513E-10, on = inventory   # 4.468e9 a
U234  => Th230, k = 2.8234E-6,  on = inventory   # 245 500 a
Th230 => Ra226, k = 9.1946E-6,  on = inventory   # 75 386 a
Ra226 => Pb210, k = 4.3322E-4,  on = inventory   # 1 600 a
Pb210 => Po210, k = 3.1083E-2,  on = inventory   # 22.3 a
Po210 => ,      k = 1.8289E+0,  on = inventory   # 0.379 a
''',
    ),
    dict(
        id='calciterate',
        group='Reading a run',
        label='Calcite at a rate: pH, SI and measurements',
        text='''\
# Calcite dissolves slowly in water with CO2 in it.
#
# The rate is written out: kc times how far the water is from having had
# enough. SR(Calcite) is that: 0 in pure water, and 1 when it is full.
#
# Under <OUTPUT> stand the calcium in mg/kgw and the alkalinity, and under
# <DATA> what was measured. The constants are those of phreeqc.dat. The rate
# and the measurements are made up.

<SETTINGS>
MODE = batch
TEND = 3
TIME_UNIT = day
ACTIVITY = davies
EQUILIBRATE = always

<SPECIES>
H+        3e-5
OH-       3e-10
CO2       1e-3
HCO3-     3e-5
CO3-2     1e-12
Ca+2      1e-9
CaHCO3+   1e-12
CaCO3     1e-14
Calcite   0.01  mineral

<EQUILIBRIUM>
 <=> H+ + OH-,                 logK = -14
CO2 + H2O <=> H+ + HCO3-,      logK = -6.352
HCO3- <=> H+ + CO3-2,          logK = -10.329
Ca+2 + HCO3- <=> CaHCO3+,      logK = 1.106
Ca+2 + CO3-2 <=> CaCO3,        logK = 3.224

<PHASES>
Calcite <=> Ca+2 + CO3-2,      logK = -8.48

<PARAMETERS>
kc  all  5e-4                  # mol/kgw a day, far from saturation

<REACTIONS>
Calcite => Ca+2 + CO3-2, r = kc*(1 - SR(Calcite))

<OUTPUT>
Ca_mg  = 40078 * ([Ca+2] + [CaHCO3+] + [CaCO3]),  unit = mg/kgw
alk    = [HCO3-] + 2*[CO3-2] + [CaHCO3+] + 2*[CaCO3] + [OH-] - [H+],  unit = eq/kgw

<DATA>
time   pH     Ca_mg    cell = 0
0.5    6.05   11.2
1      6.70   19.0
1.5    6.95   31.0
2      7.55   35.0
3      7.70   39.5
''',
        view={'tab': 'time', 'picked': ['pH', 'SI(Calcite)', 'Ca_mg'], 'cell': 0, 'logT': False, 'logY': False},
    ),
    dict(
        id='acidcolumn',
        group='Reading a run',
        label='Acid through calcite: contours of pH',
        text='''\
# Acid water eats its way through a column with calcite in it.
#
# The line of Calcite under <EQUILIBRIUM> says that it dissolves at once, for as
# long as there is any. Where it is gone the acid goes on to the next cell, and
# so the front of the pH moves down the column. The constants are those of
# phreeqc.dat. D stands for the spreading in the flow.

<SETTINGS>
MODE = transport
CELLS = 20
LENGTH = 0.1
VELOCITY = 1e-5
ADVECTION = 1
DIFFUSION = 1
LEFT = robin          # the flow carries the acid in, and nothing else crosses
RIGHT = free
TEND = 2e5
ACTIVITY = davies
EQUILIBRATE = always

<SPECIES>
H+        1e-8     D=5e-8  left=1e-3
OH-       1e-6     D=5e-8  left=1e-11
Cl-       2e-3     D=5e-8  left=3e-3
Ca+2      1e-3     D=5e-8  left=1e-3
CO2       1e-4     D=5e-8  left=1e-4
HCO3-     2e-3     D=5e-8  left=0
CO3-2     1e-5     D=5e-8  left=0
CaHCO3+   1e-5     D=5e-8  left=0
CaCO3     1e-6     D=5e-8  left=0
Na+       2e-3     D=5e-8  left=0
Calcite   0.02     mineral

<EQUILIBRIUM>
 <=> H+ + OH-,                 logK = -14
CO2 + H2O <=> H+ + HCO3-,      logK = -6.352
HCO3- <=> H+ + CO3-2,          logK = -10.329
Ca+2 + HCO3- <=> CaHCO3+,      logK = 1.106
Ca+2 + CO3-2 <=> CaCO3,        logK = 3.224
Calcite <=> Ca+2 + CO3-2,      logK = -8.48
''',
        view={'tab': 'gradient', 'grad': {'species': 'pH', 'view': 'contour', 'logT': False}},
    ),
    dict(
        id='salinisation',
        group='What the water is made of',
        label='Salty water into a fresh aquifer: a Piper path',
        text='''\
# Salt water pushes into an aquifer with fresh water in it.
#
# The grains of the aquifer hold calcium. They let it go for the sodium and the
# magnesium of the salt water, so the water that comes out has more calcium
# for a while than either water had. X- is a place on the grains, and CaX2, NaX
# and the others are what sits there.
#
# <DATA> has waters measured at the outlet, and <CONDUCTANCE> what the electric
# conductance is worked out from. The constants are those of phreeqc.dat. The
# waters and the measurements are made up. D stands for the spreading in the
# flow.
<SETTINGS>
MODE = transport
CELLS = 20
LENGTH = 0.2
VELOCITY = 1e-5
DIFFUSION = 1
ADVECTION = 1
LEFT = robin
RIGHT = free
ACTIVITY = davies
EQUILIBRATE = always
TEND = 6e4

<SPECIES>
Ca+2      1.2e-3   D=1e-7  left=1e-3
Mg+2      2e-4     D=1e-7  left=2e-3
Na+       3e-4     D=1e-7  left=2e-2
K+        5e-5     D=1e-7  left=4e-4
Cl-       3e-4     D=1e-7  left=2.2e-2
SO4-2     1e-4     D=1e-7  left=1.5e-3
HCO3-     2.6e-3   D=1e-7  left=1.5e-3
CO3-2     1e-6     D=1e-7  left=0
CO2       1e-4     D=1e-7  left=1e-4
CaHCO3+   0        D=1e-7
CaCO3     0        D=1e-7
MgHCO3+   0        D=1e-7
CaSO4     0        D=1e-7
MgSO4     0        D=1e-7
NaSO4-    0        D=1e-7
H+        3e-8     D=1e-7  left=3e-8
OH-       3e-7     D=1e-7  left=3e-7
Calcite   0.01     mineral
X-        exchanger 5e-3
NaX       exchange
CaX2      exchange
MgX2      exchange
KX        exchange

<EQUILIBRIUM>
H2O <=> H+ + OH-, logK = -14
CO3-2 + H+ <=> HCO3-, logK = 10.329
CO3-2 + 2 H+ <=> CO2 + H2O, logK = 16.681
Ca+2 + HCO3- <=> CaHCO3+, logK = 1.106
Ca+2 + CO3-2 <=> CaCO3, logK = 3.224
Mg+2 + HCO3- <=> MgHCO3+, logK = 1.07
Ca+2 + SO4-2 <=> CaSO4, logK = 2.25
Mg+2 + SO4-2 <=> MgSO4, logK = 2.37
Na+ + SO4-2 <=> NaSO4-, logK = 0.7
Calcite <=> Ca+2 + CO3-2, logK = -8.48
Na+ + X- <=> NaX, logK = 0
Ca+2 + 2 X- <=> CaX2, logK = 0.8
Mg+2 + 2 X- <=> MgX2, logK = 0.6
K+ + X- <=> KX, logK = 0.7

<CONDUCTANCE>
Ca+2      gfw 40.08  dw 7.92e-10 34 5.411 0 1.046  viscosity 0.359 -0.158 0.042 0.0015 0.00804 2.3
Mg+2      gfw 24.312  dw 7.05e-10 -4 5.569 0 1.047  viscosity 0.426 0 0 0.00166 0.00432 2.461
Na+       gfw 22.9898  dw 1.33e-9 75 3.627 0 0.7037  viscosity 0.1387 -0.0866 0.0125 0.0145 0.0075 1.062
K+        gfw 39.102  dw 1.96e-9 254 3.484 0 0.1964  viscosity 0.116 -0.191 0.0152 0.014 0.0259 0.9028
Cl-       gfw 35.453  dw 2.033e-9 216 3.16 0.2071 0.7432  viscosity 0 0 0 0 0 0 1
SO4-2     gfw 96.064  dw 1.07e-9 -114 17 0.0602 0.0494  viscosity -0.3 0.501 0.00257 0.195 0.0314 2.015 0.605
HCO3-     gfw 61.0191  dw 1.18e-9 -190 11.386  viscosity -0.6 1.366 -0.01216 0 0.03139 -1.135 1.253
CO3-2     gfw 60.0111  dw 9.55e-10 -103 2.246 0.0713 0.3686  viscosity -0.5 0.6521 0.00544 0.00106 -0.0218 1.208 -2.147
CO2       gfw 44.0111  dw 1.92e-9 -120  viscosity 0.0068 0.0903 0.0327 0 0 0 0.18
CaHCO3+   gfw 101.0991  dw 5.06e-10
CaCO3     gfw 100.0911  dw 4.46e-10
MgHCO3+   gfw 85.3311  dw 4.78e-10
CaSO4     gfw 136.144  dw 4.71e-10
MgSO4     gfw 120.376  dw 4.45e-10  viscosity 0.318 -0.00054 -0.0342 0.708 0.0037 0.696
NaSO4-    gfw 119.0538  dw 1.13e-9 -23 8.5 0.392 0.521  viscosity 0.2 -0.0593 -0.0004 0.00846 0.00178 2.308 -0.208
H+        gfw 1.008  dw 9.31e-9 838 6.96 -2.285 0.206 24.01 0  viscosity 0.0935 -0.0831 0.02487 0.000449 0.0201 1.57
OH-       gfw 17.008  dw 5.27e-9 478 0.8695  viscosity -0.0226 0.106 0.02184 -0.0032 0 0.4082 -1.634
H2O       gfw 18.016

<DATA>
time   tot(Ca)  tot(Mg)  tot(Na)  K+       Cl-      tot(S)   alk(CO3)  SC     cell = 19
1e4    1.4e-3   2.4e-4   1.0e-3   5.0e-5   1.2e-3   1.6e-4   2.55e-3   445
2e4    2.05e-3  6.6e-4   1.1e-2   1.9e-4   1.3e-2   9.3e-4   1.95e-3   1880
3e4    1.75e-3  1.25e-3  1.7e-2   3.1e-4   1.95e-2  1.3e-3   1.75e-3   2640
6e4    1.2e-3   2.0e-3   2.05e-2  3.9e-4   2.25e-2  1.55e-3  1.62e-3   3010
''',
        view={'tab': 'composition', 'comp': {'view': 'piper', 'along': 'time', 'cell': 19}},
    ),
    dict(
        id='bjerrum',
        group='Equilibrium diagrams',
        label='Carbonate against pH',
        text='''\
# The form that carbon takes in water at each pH.
#
# It is CO2 below pH 6.3, HCO3- up to 10.3 and CO3-2 above that. Nothing runs
# here: on Diagrams the page holds this water at one pH after another, and
# works out what is in it. The constants are those of phreeqc.dat.

<SETTINGS>
MODE = batch
TEND = 1
ACTIVITY = davies
EQUILIBRATE = 1

<SPECIES>
H+        1e-8
OH-       1e-6
Na+       2e-3
Ca+2      5e-4
Cl-       1e-3
CO2       5e-5
HCO3-     2e-3
CO3-2     1e-5
CaHCO3+   1e-5
CaCO3     1e-6
NaHCO3    1e-6
NaCO3-    1e-7

<EQUILIBRIUM>
 <=> H+ + OH-,                 logK = -14
CO2 + H2O <=> H+ + HCO3-,      logK = -6.352
HCO3- <=> H+ + CO3-2,          logK = -10.329
Ca+2 + HCO3- <=> CaHCO3+,      logK = 1.106
Ca+2 + CO3-2 <=> CaCO3,        logK = 3.224
Na+ + HCO3- <=> NaHCO3,        logK = -0.25
Na+ + CO3-2 <=> NaCO3-,        logK = 1.27

<PHASES>
Calcite <=> Ca+2 + CO3-2,      logK = -8.48
''',
        view={'tab': 'diagram', 'go': True, 'dg': {'cell': 0, 'at': 'start', 'x': {'kind': 'pH', 'sp': '', 'from': '2', 'to': '12', 'n': '101'}, 'y': {'kind': '', 'sp': '', 'from': '-12', 'to': '16', 'n': '41'}, 'show': 'shares', 'el': 'C', 'in': 'water', 'q': 'pH'}},
    ),
    dict(
        id='pourbaix',
        group='Equilibrium diagrams',
        label='Iron: an Eh–pH (Pourbaix) diagram',
        text='''\
# A map of iron: the form it takes at each pH and each voltage.
#
# Diagrams holds this water at one pH and voltage after another, and colours
# the place by the form that has most of the iron. "e- electron" lets the page
# work with the voltage. The constants are those of phreeqc.dat.
<SETTINGS>
MODE = batch
TEND = 1
ACTIVITY = davies
EQUILIBRATE = always

<SPECIES>
H+           1e-7
OH-          1e-7
e-           electron  pe=4
Na+          1e-3
Cl-          1e-3
Fe+2         1e-5
Fe+3         0
FeOH+        0
Fe(OH)2      0
Fe(OH)3-     0
FeOH+2       0
Fe(OH)2+     0
Fe(OH)3      0
Fe(OH)4-     0
Ferrihydrite 0  mineral

<EQUILIBRIUM>
 <=> H+ + OH-,                         logK = -14
Fe+2 <=> Fe+3 + e-,                    logK = -13.02
Fe+2 + H2O <=> FeOH+ + H+,             logK = -9.5
Fe+2 + 2 H2O <=> Fe(OH)2 + 2 H+,       logK = -20.57
Fe+2 + 3 H2O <=> Fe(OH)3- + 3 H+,      logK = -31
Fe+3 + H2O <=> FeOH+2 + H+,            logK = -2.19
Fe+3 + 2 H2O <=> Fe(OH)2+ + 2 H+,      logK = -5.67
Fe+3 + 3 H2O <=> Fe(OH)3 + 3 H+,       logK = -12.56
Fe+3 + 4 H2O <=> Fe(OH)4- + 4 H+,      logK = -21.6
Ferrihydrite + 3 H+ <=> Fe+3 + 3 H2O,  logK = 4.891
''',
        view={'tab': 'diagram', 'go': True, 'dg': {'cell': 0, 'at': 'start', 'x': {'kind': 'pH', 'sp': '', 'from': '2', 'to': '12', 'n': '101'}, 'y': {'kind': 'Eh', 'sp': '', 'from': '-0.8', 'to': '1.2', 'n': '81'}, 'show': 'predominance', 'el': 'Fe', 'in': 'all', 'q': 'pH'}},
    ),
    dict(
        id='stability',
        group='Equilibrium diagrams',
        label='Calcite or gypsum: a mineral stability diagram',
        text='''\
# Would calcite form in this water, or gypsum, or neither?
#
# Diagrams holds the water at one amount of carbonate and of sulfate after
# another, and colours the place by the mineral it is furthest over saturation
# with. The constants are those of phreeqc.dat.

<SETTINGS>
MODE = batch
TEND = 1
ACTIVITY = davies
EQUILIBRATE = 1

<SPECIES>
Ca+2      1e-2
Cl-       2e-2
CO3-2     1e-8
SO4-2     1e-4
CaCO3     1e-8
CaSO4     1e-5

<EQUILIBRIUM>
Ca+2 + CO3-2 <=> CaCO3,        logK = 3.224
Ca+2 + SO4-2 <=> CaSO4,        logK = 2.25

<PHASES>
Calcite <=> Ca+2 + CO3-2,      logK = -8.48
Gypsum <=> Ca+2 + SO4-2 + 2 H2O, logK = -4.58
''',
        view={'tab': 'diagram', 'go': True, 'dg': {'cell': 0, 'at': 'start', 'x': {'kind': 'la', 'sp': 'CO3-2', 'from': '-10', 'to': '-2', 'n': '81'}, 'y': {'kind': 'la', 'sp': 'SO4-2', 'from': '-6', 'to': '-1', 'n': '51'}, 'show': 'phase', 'el': 'Ca', 'in': 'water', 'q': 'SI(Calcite)'}},
    ),
    dict(
        id='silicates',
        group='Equilibrium diagrams',
        label='K-feldspar, muscovite, kaolinite, gibbsite: a silicate stability diagram',
        text='''\
# What feldspar weathers into: mica, kaolinite or gibbsite.
#
# Which one lasts goes by the silica in the water, and by its potassium
# against its acid. All four hold aluminium, and hardly any of it dissolves, so
# they are weighed against each other for each mole of aluminium. The dotted
# lines are where quartz and amorphous silica begin to form. The diagram is
# Garrels and Christ's.
#
# There is no ACTIVITY here, for the axes are activities already. The constants
# are those of phreeqc.dat at 25 C.
<SETTINGS>
MODE = batch
TEND = 1
EQUILIBRATE = always

<SPECIES>
H+        1e-7
OH-       1e-7
K+        1e-4
Na+       1e-3
Cl-       1.1e-3
Al+3      1e-9
AlOH+2    0
Al(OH)2+  0
Al(OH)3   0
Al(OH)4-  0
H4SiO4    1e-4
H3SiO4-   0

<EQUILIBRIUM>
 <=> H+ + OH-,                       logK = -14
Al+3 + H2O <=> AlOH+2 + H+,          logK = -5
Al+3 + 2 H2O <=> Al(OH)2+ + 2 H+,    logK = -10.1
Al+3 + 3 H2O <=> Al(OH)3 + 3 H+,     logK = -16.9
Al+3 + 4 H2O <=> Al(OH)4- + 4 H+,    logK = -22.7
H4SiO4 <=> H3SiO4- + H+,             logK = -9.83

<PHASES>
K_feldspar + 8 H2O <=> K+ + Al(OH)4- + 3 H4SiO4,   logK = -20.573
Kaolinite + 6 H+ <=> H2O + 2 H4SiO4 + 2 Al+3,      logK = 7.435
Gibbsite + 3 H+ <=> Al+3 + 3 H2O,                  logK = 8.11
K_mica + 10 H+ <=> K+ + 3 Al+3 + 3 H4SiO4,         logK = 12.703
Quartz + 2 H2O <=> H4SiO4,                         logK = -3.9804
SiO2(a) + 2 H2O <=> H4SiO4,                        logK = -2.7118
''',
        view={'tab': 'diagram', 'go': True, 'dg': {'cell': 0, 'at': 'start', 'x': {'kind': 'la', 'sp': 'H4SiO4', 'from': '-6', 'to': '-2', 'n': '81'}, 'y': {'kind': 'ratio', 'sp': 'K+', 'from': '0', 'to': '10', 'n': '101'}, 'show': 'stable', 'el': 'Al', 'in': 'water', 'q': 'pH'}},
    ),
    dict(
        id='sorptionedge',
        group='Equilibrium diagrams',
        label='Zinc on ferrihydrite: a sorption edge',
        text='''\
# Zinc in a water with rust in it.
#
# The rust has places where zinc can sit: a few strong ones, Hfo_s, and many
# weak ones, Hfo_w. In acid water hydrogen ions sit there. Diagrams holds the
# water at each pH from 4 to 9 and draws where the zinc is. The constants are
# those of phreeqc.dat, after Dzombak and Morel. The charge of the surface is
# left out.

<SETTINGS>
MODE = batch
TEND = 1
ACTIVITY = davies
EQUILIBRATE = 1

<SPECIES>
H+          1e-7
OH-         1e-7
Na+         1e-2
Cl-         1e-2
Zn+2        1e-6
ZnOH+       0
Zn(OH)2     0
ZnCl+       0
Hfo_sOH     surface  sites=5e-6
Hfo_sOH2+   surface
Hfo_sO-     surface
Hfo_sOZn+   surface
Hfo_wOH     surface  sites=2e-4
Hfo_wOH2+   surface
Hfo_wO-     surface
Hfo_wOZn+   surface

<EQUILIBRIUM>
 <=> H+ + OH-,                          logK = -14
Zn+2 + H2O <=> ZnOH+ + H+,              logK = -8.96
Zn+2 + 2 H2O <=> Zn(OH)2 + 2 H+,        logK = -16.9
Zn+2 + Cl- <=> ZnCl+,                   logK = 0.43
Hfo_sOH + H+ <=> Hfo_sOH2+,             logK = 7.29
Hfo_sOH <=> Hfo_sO- + H+,               logK = -8.93
Hfo_sOH + Zn+2 <=> Hfo_sOZn+ + H+,      logK = 0.99
Hfo_wOH + H+ <=> Hfo_wOH2+,             logK = 7.29
Hfo_wOH <=> Hfo_wO- + H+,               logK = -8.93
Hfo_wOH + Zn+2 <=> Hfo_wOZn+ + H+,      logK = -1.99
''',
        view={'tab': 'diagram', 'go': True, 'dg': {'cell': 0, 'at': 'start', 'x': {'kind': 'pH', 'sp': '', 'from': '4', 'to': '9', 'n': '101'}, 'y': {'kind': '', 'sp': '', 'from': '-12', 'to': '16', 'n': '41'}, 'show': 'shares', 'el': 'Zn', 'in': 'all', 'q': 'pH'}},
    ),
    dict(
        id='exchangesweep',
        group='Sweeps',
        label='An exchange front, its capacity swept',
        text='''\
# Calcium flows into a column whose grains hold sodium.
#
# The chloride comes with the water. The calcium comes only when the grains
# have taken all they can hold. How much that is stands on the line of X-, and
# Sweeps runs the column with more and more of it. The constants are those of
# phreeqc.dat. D stands for the spreading in the flow.

<SETTINGS>
MODE = transport
CELLS = 30
LENGTH = 0.1
VELOCITY = 1e-5
ADVECTION = 1
DIFFUSION = 1
LEFT = robin
RIGHT = free
EQUILIBRATE = always
TEND = 1e5

<SPECIES>
Na+     1e-3    D=1e-7  left=0
Ca+2    1e-12   D=1e-7  left=6e-4
Cl-     1e-3    D=1e-7  left=1.2e-3
X-      exchanger 2e-3
NaX     exchange
CaX2    exchange

<EQUILIBRIUM>
Na+ + X- <=> NaX,              logK = 0
Ca+2 + 2 X- <=> CaX2,          logK = 0.8
''',
        view={'tab': 'sweep', 'go': True, 'sw': {'what': 'initial:X-', 'values': '1e-3, 2e-3, 4e-3, 8e-3', 'what2': '', 'values2': '', 'cell': 29, 'show': 'time', 'key': 'Ca+2', 'of': 'end', 'logT': False}},
    ),
    dict(
        id='ratesweep',
        group='Sweeps',
        label='Calcite at a rate, over the rate and the CO2',
        text='''\
# Calcite dissolves in water with CO2 in it, once for each rate and each
# amount of CO2.
#
# The calcium after three days is drawn as a map over the two. The constants
# are those of phreeqc.dat. The rate is made up.

<SETTINGS>
MODE = batch
TEND = 3
TIME_UNIT = day
ACTIVITY = davies
EQUILIBRATE = always

<SPECIES>
H+        3e-5
OH-       3e-10
CO2       1e-3
HCO3-     3e-5
CO3-2     1e-12
Ca+2      1e-9
CaHCO3+   1e-12
CaCO3     1e-14
Calcite   0.01  mineral

<EQUILIBRIUM>
 <=> H+ + OH-,                 logK = -14
CO2 + H2O <=> H+ + HCO3-,      logK = -6.352
HCO3- <=> H+ + CO3-2,          logK = -10.329
Ca+2 + HCO3- <=> CaHCO3+,      logK = 1.106
Ca+2 + CO3-2 <=> CaCO3,        logK = 3.224

<PHASES>
Calcite <=> Ca+2 + CO3-2,      logK = -8.48

<PARAMETERS>
kc  all  5e-4                  # mol/kgw a day, far from saturation

<REACTIONS>
Calcite => Ca+2 + CO3-2, r = kc*(1 - SR(Calcite))

<OUTPUT>
Ca_mg  = 40078 * ([Ca+2] + [CaHCO3+] + [CaCO3]),  unit = mg/kgw
alk    = [HCO3-] + 2*[CO3-2] + [CaHCO3+] + 2*[CaCO3] + [OH-] - [H+],  unit = eq/kgw
''',
        view={'tab': 'sweep', 'go': True, 'sw': {'what': 'parameter:kc', 'values': '1e-4 to 1e-2 in 9 log', 'what2': 'initial:CO2', 'values2': '2e-4 to 2e-3 in 5 log', 'cell': 0, 'show': 'contour', 'key': 'Ca_mg', 'of': 'end', 'logT': True}},
    ),
    dict(
        id='ironoxygen',
        group='All together',
        label='Oxygen into iron(II) water: redox, a mineral, exchange',
        text='''\
# Water with oxygen in it pushes into a column with iron in its water.
#
# Where the two meet the iron turns to rust, and the acid that this gives off
# lowers the pH. There is iron on the grains as well. They let it go as the
# water's is used up, and all of it has to go before the oxygen gets further.
#
# Everything is here at once: a mineral, grains that hold ions, oxygen that
# takes electrons, and carbonate. The constants are those of phreeqc.dat. D
# stands for the spreading in the flow.

<SETTINGS>
MODE = transport
CELLS = 20
LENGTH = 0.1
VELOCITY = 1e-5
ADVECTION = 1
DIFFUSION = 1
LEFT = robin
RIGHT = free
TEND = 6e4
ACTIVITY = davies
EQUILIBRATE = always

<SPECIES>
H+           1e-7     D=1e-7  left=1e-7
OH-          1e-7     D=1e-7  left=1e-7
e-           electron pe=-1
O2           1e-30    D=1e-7  left=2.5e-4
Na+          2e-3     D=1e-7  left=2e-3
Cl-          1e-3     D=1e-7  left=1.4e-3
CO2          2e-4     D=1e-7  left=2e-4
HCO3-        1.4e-3   D=1e-7  left=1e-3
CO3-2        1e-6     D=1e-7  left=1e-6
Fe+2         2e-4     D=1e-7  left=0
Fe+3         1e-20    D=1e-7  left=0
FeOH+        1e-8     D=1e-7  left=0
FeHCO3+      1e-6     D=1e-7  left=0
FeOH+2       1e-20    D=1e-7  left=0
Fe(OH)2+     1e-18    D=1e-7  left=0
Fe(OH)3      1e-18    D=1e-7  left=0
Fe(OH)4-     1e-20    D=1e-7  left=0
Ferrihydrite 0        mineral
X-           exchanger 5e-3
NaX          exchange
FeX2         exchange

<EQUILIBRIUM>
 <=> H+ + OH-,                          logK = -14
2 H2O <=> O2 + 4 H+ + 4 e-,             logK = -86.08
CO2 + H2O <=> H+ + HCO3-,               logK = -6.352
HCO3- <=> H+ + CO3-2,                   logK = -10.329
Fe+2 <=> Fe+3 + e-,                     logK = -13.02
Fe+2 + H2O <=> FeOH+ + H+,              logK = -9.5
Fe+2 + HCO3- <=> FeHCO3+,               logK = 2.0
Fe+3 + H2O <=> FeOH+2 + H+,             logK = -2.19
Fe+3 + 2 H2O <=> Fe(OH)2+ + 2 H+,       logK = -5.67
Fe+3 + 3 H2O <=> Fe(OH)3 + 3 H+,        logK = -12.56
Fe+3 + 4 H2O <=> Fe(OH)4- + 4 H+,       logK = -21.6
Ferrihydrite + 3 H+ <=> Fe+3 + 3 H2O,   logK = 4.891
Na+ + X- <=> NaX,                       logK = 0
Fe+2 + 2 X- <=> FeX2,                   logK = 0.44
''',
        view={'tab': 'composition', 'comp': {'view': 'where', 'element': 'Fe', 'in': 'all', 'as': 'percent', 'along': 'distance', 'times': '15000'}},
    ),
]



# ---------------------------------------------------------------------------
# Fitting, uncertainty, the irrigation classes, principal components and an
# inverse model through PHREEQC: each opens, once run, on the view that shows
# it, and two are the text of another example read another way.
# ---------------------------------------------------------------------------
def _text(eid):
    return next(e['text'] for e in EXAMPLES if e['id'] == eid)


def _retitled(text, head):
    """The text with its opening comment, every line up to the first that is not one, put in place of head."""
    lines = text.split('\n')
    k = next(i for i, ln in enumerate(lines) if not ln.startswith('#'))
    return head.rstrip('\n') + '\n' + '\n'.join(lines[k:])


def _after(eid, *new):
    i = next(k for k, e in enumerate(EXAMPLES) if e['id'] == eid)
    EXAMPLES[i + 1:i + 1] = list(new)


# ---------------------------------------------------------------------------
# Layers of different material in a cylinder, and a round grain that uses up
# what comes into it, the exact profile into it under <DATA> by the radius.
# ---------------------------------------------------------------------------
def _grain_data(phi=5, radius=0.005, at=7200):
    """C/C0 in a sphere that uses up what comes in at a rate k C, once nothing changes any more: (a/r) sinh(phi r/a)/sinh(phi),
    phi the radius over sqrt(D/k)."""
    import math
    out = [f'radius  O2  at = {at}']
    for i in range(1, 21):
        r = i / 20
        out.append(f'{r * radius:<7.5g} {math.sinh(phi * r) / r / math.sinh(phi):.5g}')
    return '\n'.join(out)


_after('doseprofile', dict(
    id='barrier',
    group='Transport',
    label='Round a canister: clay, backfill and rock',
    text="""\
# What gets out of a canister through a ring of clay, a ring of backfill and
# the rock round them.
#
# GEOMETRY = cylinder makes the column a cut through rings: it begins at the
# canister's wall, INNER_RADIUS from the middle, and LENGTH is counted from
# there outwards. The further out, the more room there is, and the thinner
# everything is spread.
#
# Each material has its numbers under <PARAMETERS>, from and to in metres from
# the canister's wall. D is how fast something spreads in the water of the
# pores, POROSITY how much of the material is pores, and R how many times
# slower it goes for sticking to what is solid.
#
# Iodide sticks to nothing: a hundred years on, it is through the clay and in
# the rock. Caesium sticks, and has come some 15 cm. In the end, when nothing
# changes any more, as much of either gets out of each metre of the canister,
#     2 pi / (the sum over the rings of ln(outer/inner radius)/(porosity*D)),
# which is 2.42e-4 a year. Sticking delays, and does not stop. What lets so
# little out is the rock with its few pores: it is 98 % of that sum.

<SETTINGS>
MODE = transport
GEOMETRY = cylinder
INNER_RADIUS = 0.5    # m: the canister's own
LENGTH = 2            # m, from its wall outwards
CELLS = 100
DIFFUSION = 1
POROSITY = pores
LEFT = dirichlet      # the water at the canister's wall, held at left=
RIGHT = dirichlet     # the water that flows by outside, held at right=
TEND = 1e6
TIME_UNIT = year

<SPECIES>
Iodide   0  left=1  right=0  D=Dp
Caesium  0  left=1  right=0  D=Dp  R=slower

<PARAMETERS>
pores   0-0.4m  0.4      # the clay
pores   0.4-1m  0.4      # the backfill
pores   1-2m    0.01     # the rock
Dp      0-0.4m  0.005    # m2/a
Dp      0.4-1m  0.01
Dp      1-2m    0.002
slower  0-0.4m  200
slower  0.4-1m  50
slower  1-2m    1000

<REACTIONS>
""",
    view={'tab': 'profile', 'picked': ['Iodide', 'Caesium'], 'cell': 'right', 'logT': True, 'logY': False,
          'profile': {'species': '*ticked', 'times': '100', 'log': False}},
), dict(
    id='grain',
    group='Transport',
    label='Oxygen into a grain that uses it up',
    text="""\
# Oxygen into a round grain, a centimetre across, that uses it up.
#
# GEOMETRY = sphere with an INNER_RADIUS of 0 is solid to its middle: LENGTH
# is its radius, the left end its middle, where nothing crosses, and the right
# end its surface, held at what the water round it has.
#
# The oxygen spreads in at D and is used at k times what there is of it. How
# far it gets goes by the radius over the square root of D/k, here 5 (Thiele's
# modulus, phi). Well below 1 the oxygen is everywhere; well above it, only
# under the surface. Once nothing changes any more, at a distance r from the
# middle of a grain of radius a, there is
#     C/C0 = (a/r) sinh(phi r/a)/sinh(phi)
# of it, which is under <DATA>: the circles on the chart. The whole grain then
# uses 3/phi^2 (phi/tanh(phi) - 1) = 48 % of what it would if the oxygen got
# everywhere. The tracer, which nothing uses, goes on until the grain is full of
# it: after two hours there is 88 % in the middle.

<SETTINGS>
MODE = transport
GEOMETRY = sphere
INNER_RADIUS = 0
LENGTH = 0.005        # m: its radius
CELLS = 50
DIFFUSION = 1
POROSITY = 0.3
RIGHT = dirichlet     # the water round it, held at right=
TEND = 7200
TIME_UNIT = second

<SPECIES>
O2      0  right=1  D=1e-9     # m2/s, in the water of its pores
Tracer  0  right=1  D=1e-9

<REACTIONS>
O2 => , k = 1e-3               # per second

<DATA>
""" + _grain_data() + '\n',
    view={'tab': 'profile', 'picked': ['O2', 'Tracer'], 'cell': 0, 'logT': False, 'logY': False, 'profile': {'species': 'O2', 'times': '60, 300, 900, 7200', 'log': False}},
))


# ---------------------------------------------------------------------------
# Diffusion into the rock against the exact solution: the profile into a slab
# held at C0 on one face and closed on the other, under <DATA> in depth.
# ---------------------------------------------------------------------------
def _slab(y, t, dp, d):
    """C/C0 at depth y and time t in a slab of depth d, held at C0 at y = 0 and closed at y = d, by the method of
    images (Crank 1975, chapter 4): a sum of erfc terms, which keeps its precision where the profile is small, where
    1 - (the trigonometric series) is all cancellation."""
    import math
    s2 = 2 * math.sqrt(dp * t)
    c = 0.0
    for n in range(400):
        term = math.erfc((2 * n * d + y) / s2) + math.erfc((2 * (n + 1) * d - y) / s2)
        c += -term if n % 2 else term
        if term == 0 or (n > 2 and term < 1e-17 * c):
            break
    return c


def _slab_data():
    de, eps, d = 3.15576e-5, 0.005, 0.5        # m2/a (1e-12 m2/s), the porosity, m
    depths = [0, 0.005, 0.01, 0.02, 0.03, 0.04, 0.05, 0.06, 0.08, 0.1, 0.12, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5]
    out = []
    for t in (0.25, 1, 4):
        out.append(f'depth  X  cell = 0  at = {t}')
        # To where the profile falls below a hundredth of the fracture's water.
        out.extend(f'{y:<6g} {c:.6g}' for y, c in ((y, _slab(y, t, de / eps, d)) for y in depths) if c >= 0.01)
    return '\n'.join(out)


_after('matrixtracer', dict(
    id='rockdiffusion',
    group='Dual porosity',
    label='Diffusion into the rock, against the exact solution',
    text='''\
# A tracer creeps out of a crack, half a metre into the rock beside it.
#
# The water in the crack is held at 1, and the far side of the rock is shut.
# The pores are 0.005 of the rock. De = 3.15576e-5 m2 a year, which is 1e-12 m2
# a second, is how fast the tracer spreads through the rock. In the water of
# its pores that is Dp = De/0.005.
#
# Under <DATA> is the exact answer, after a quarter of a year, one year and
# four:
#     C/C0 = sum over n of (-1)^n [erfc((2nd + y)/(2 sqrt(Dp t)))
#                                  + erfc((2(n+1)d - y)/(2 sqrt(Dp t)))]
# (Crank 1975, chapter 4; d is the depth). Against distance draws it as rings
# beside the run. The rings stop where a hundredth is left. Further in the
# layers are too thick for so steep a curve, and the run lies above the exact
# one. Tick log concentration to see it.
#
# MATRIX_FIRST makes the first layer 1 mm, and the 30 layers grow from there.
# Left to itself the page would begin with a millionth of the depth. That is
# finer than this needs, and the layers further in would be coarser: Fit would
# tell an efficiency of 0.9987, where a millimetre gives 0.99998.

<SETTINGS>
MODE = transport
CELLS = 2
LENGTH = 2
ADVECTION = 0
DIFFUSION = 0
MATRIX_CELLS = 30
MATRIX_DEPTH = 0.5
MATRIX_FIRST = 0.001
MATRIX_POROSITY = 0.005
APERTURE = 0.0001
TEND = 4
TIME_UNIT = year

<SPECIES>
X  0  De=3.15576e-5     # m2/a: 1e-12 m2/s

<INITIAL>
X  all  1  fixed        # the fracture's water held at 1; the rock starts at 0

<REACTIONS>

<DATA>
''' + _slab_data() + '\n',
    view={'tab': 'profile', 'profile': {'species': 'X', 'times': '0.25, 1, 4', 'axis': 'matrix', 'layer': 0, 'log': False}},
))

_after('silicates', dict(
    id='gibbsite',
    group='Equilibrium diagrams',
    label='Gibbsite: its solubility against pH',
    text='''\
# How much aluminium a water can hold before gibbsite forms, at each pH.
#
# Diagrams sets the aluminium at each pH so that the saturation index of
# gibbsite is 0. PHREEQC does the same with "Al 1 Gibbsite 0". The water has
# 10 mmol/kgw of table salt in it. Al(OH)3(a) under <PHASES> is the amorphous
# solid, which forms first and dissolves better. The constants are those of
# phreeqc.dat at 25 C.
<SETTINGS>
MODE = batch
TEND = 1
ACTIVITY = davies
EQUILIBRATE = 1

<SPECIES>
H+        1e-7
OH-       1e-7
Na+       1e-2
Cl-       1e-2
Al+3      1e-9
AlOH+2    0
Al(OH)2+  0
Al(OH)3   0
Al(OH)4-  0

<EQUILIBRIUM>
 <=> H+ + OH-,                       logK = -14
Al+3 + H2O <=> AlOH+2 + H+,          logK = -5
Al+3 + 2 H2O <=> Al(OH)2+ + 2 H+,    logK = -10.1
Al+3 + 3 H2O <=> Al(OH)3 + 3 H+,     logK = -16.9
Al+3 + 4 H2O <=> Al(OH)4- + 4 H+,    logK = -22.7

<PHASES>
Gibbsite + 3 H+ <=> Al+3 + 3 H2O,     logK = 8.11
Al(OH)3(a) + 3 H+ <=> Al+3 + 3 H2O,   logK = 10.8
''',
    view={'tab': 'diagram', 'go': True, 'dg': {'cell': 0, 'at': 'start', 'x': {'kind': 'pH', 'sp': '', 'from': '4', 'to': '10', 'n': '121'},
                                               'y': {'kind': 'sat', 'sp': '', 'from': '-12', 'to': '16', 'n': '41', 'phases': 'Gibbsite'},
                                               'show': 'solubility', 'el': 'Al', 'in': 'water', 'q': 'pH', 'satAt': 0}},
))


_after('salinisation', dict(
    id='sodicwater',
    group='What the water is made of',
    label='Sodic water on a soil: a Wilcox diagram',
    text='''# A well water with much sodium and little calcium goes onto a field.
#
# The soil holds calcite, and calcium on its grains. The grains take up the
# sodium and give off calcium for as long as they can. Then the well water
# comes through as it is.
#
# <CONDUCTANCE> has what the electric conductance is worked out from, which the
# diagrams for irrigation go by. The constants are those of phreeqc.dat. The
# waters are made up. D stands for the spreading in the flow.
<SETTINGS>
MODE = transport
CELLS = 20
LENGTH = 0.2
VELOCITY = 1e-5
DIFFUSION = 1
ADVECTION = 1
LEFT = robin
RIGHT = free
ACTIVITY = davies
EQUILIBRATE = always
TEND = 1.2e5

<SPECIES>
Ca+2      1.5e-3   D=1e-7  left=2e-4
Mg+2      5e-4     D=1e-7  left=1e-4
Na+       5e-4     D=1e-7  left=1.2e-2
K+        5e-5     D=1e-7  left=1e-4
Cl-       5e-4     D=1e-7  left=2.5e-3
SO4-2     2e-4     D=1e-7  left=1e-3
HCO3-     3.4e-3   D=1e-7  left=8e-3
CO3-2     1e-6     D=1e-7  left=2e-5
CO2       2e-4     D=1e-7  left=3e-4
CaHCO3+   0        D=1e-7
CaCO3     0        D=1e-7
MgHCO3+   0        D=1e-7
CaSO4     0        D=1e-7
MgSO4     0        D=1e-7
NaSO4-    0        D=1e-7
NaHCO3    0        D=1e-7
H+        3e-8     D=1e-7  left=5e-9
OH-       3e-7     D=1e-7  left=2e-6
Calcite   0.01     mineral
X-        exchanger 1e-2
NaX       exchange
CaX2      exchange
MgX2      exchange
KX        exchange

<EQUILIBRIUM>
H2O <=> H+ + OH-, logK = -14
CO3-2 + H+ <=> HCO3-, logK = 10.329
CO3-2 + 2 H+ <=> CO2 + H2O, logK = 16.681
Ca+2 + HCO3- <=> CaHCO3+, logK = 1.106
Ca+2 + CO3-2 <=> CaCO3, logK = 3.224
Mg+2 + HCO3- <=> MgHCO3+, logK = 1.07
Ca+2 + SO4-2 <=> CaSO4, logK = 2.25
Mg+2 + SO4-2 <=> MgSO4, logK = 2.37
Na+ + SO4-2 <=> NaSO4-, logK = 0.7
Na+ + HCO3- <=> NaHCO3, logK = -0.25
Calcite <=> Ca+2 + CO3-2, logK = -8.48
Na+ + X- <=> NaX, logK = 0
Ca+2 + 2 X- <=> CaX2, logK = 0.8
Mg+2 + 2 X- <=> MgX2, logK = 0.6
K+ + X- <=> KX, logK = 0.7

<CONDUCTANCE>
Ca+2      gfw 40.08  dw 7.92e-10 34 5.411 0 1.046  viscosity 0.359 -0.158 0.042 0.0015 0.00804 2.3
Mg+2      gfw 24.312  dw 7.05e-10 -4 5.569 0 1.047  viscosity 0.426 0 0 0.00166 0.00432 2.461
Na+       gfw 22.9898  dw 1.33e-9 75 3.627 0 0.7037  viscosity 0.1387 -0.0866 0.0125 0.0145 0.0075 1.062
K+        gfw 39.102  dw 1.96e-9 254 3.484 0 0.1964  viscosity 0.116 -0.191 0.0152 0.014 0.0259 0.9028
Cl-       gfw 35.453  dw 2.033e-9 216 3.16 0.2071 0.7432  viscosity 0 0 0 0 0 0 1
SO4-2     gfw 96.064  dw 1.07e-9 -114 17 0.0602 0.0494  viscosity -0.3 0.501 0.00257 0.195 0.0314 2.015 0.605
HCO3-     gfw 61.0191  dw 1.18e-9 -190 11.386  viscosity -0.6 1.366 -0.01216 0 0.03139 -1.135 1.253
CO3-2     gfw 60.0111  dw 9.55e-10 -103 2.246 0.0713 0.3686  viscosity -0.5 0.6521 0.00544 0.00106 -0.0218 1.208 -2.147
CO2       gfw 44.0111  dw 1.92e-9 -120  viscosity 0.0068 0.0903 0.0327 0 0 0 0.18
CaHCO3+   gfw 101.0991  dw 5.06e-10
CaCO3     gfw 100.0911  dw 4.46e-10
MgHCO3+   gfw 85.3311  dw 4.78e-10
CaSO4     gfw 136.144  dw 4.71e-10
MgSO4     gfw 120.376  dw 4.45e-10  viscosity 0.318 -0.00054 -0.0342 0.708 0.0037 0.696
NaSO4-    gfw 119.0538  dw 1.13e-9 -23 8.5 0.392 0.521  viscosity 0.2 -0.0593 -0.0004 0.00846 0.00178 2.308 -0.208
NaHCO3    gfw 84.0071  dw 6.73e-10
H+        gfw 1.008  dw 9.31e-9 838 6.96 -2.285 0.206 24.01 0  viscosity 0.0935 -0.0831 0.02487 0.000449 0.0201 1.57
OH-       gfw 17.008  dw 5.27e-9 478 0.8695  viscosity -0.0226 0.106 0.02184 -0.0032 0 0.4082 -1.634
H2O       gfw 18.016
''',
    view={'tab': 'composition', 'comp': {'view': 'wilcox', 'along': 'time', 'cell': 19}},
), dict(
    id='salinitypca',
    group='What the water is made of',
    label='Salty water into a fresh aquifer: principal components',
    text=_retitled(_text('salinisation'), '''# Salt water pushes into an aquifer with fresh water in it, as in "Salty water
# into a fresh aquifer: a Piper path".
#
# Here the pH and all the elements of the water that comes out are boiled down
# to two numbers. The first is the salt that comes through, the second the
# calcium that the grains let go of on its way. The constants are those of
# phreeqc.dat. The waters and the measurements are made up. D stands for the
# spreading in the flow.'''),
    view={'tab': 'composition', 'comp': {'view': 'pca', 'along': 'time', 'cell': 19, 'pcaVars': '', 'pcaLog': True}},
))

_after('ratesweep', dict(
    id='calcitefit',
    group='Fitting and uncertainty',
    label='Calcite at a rate: kc and the CO2 fitted',
    text=_retitled(_text('calciterate'), '''# How fast does this calcite dissolve, and how much CO2 was there?
#
# The pH and the calcium have been measured, under <DATA>. Fit begins with
# 1e-4 for the rate constant kc and 5e-4 for the CO2, and moves the two until
# the run comes as near the measurements as it can. The constants are those of
# phreeqc.dat. The rate and the measurements are made up.'''),
    view={'tab': 'fit', 'fit': {'params': [{'what': 'parameter:kc', 'start': '1e-4'}, {'what': 'initial:CO2', 'start': '5e-4'}],
                                'off': []}, 'go': True},
), dict(
    id='frontuncertainty',
    group='Fitting and uncertainty',
    label='A sorbing front: its uncertainty',
    text='''# A radioactive substance on its way through a column, with two numbers that
# nobody knows well.
#
# Rf is how strongly it is held back: about 4, but it may be off by a factor of
# 1.5. The speed of the water is about 1e-6 m/s, give or take ten per cent.
# Uncertainty draws both at random, a hundred times, and runs the column with
# each pair. The bands show where half of the runs go, and where nine out of
# ten do. The tracer X is not held back. The numbers are made up. D stands for
# the spreading in the flow.

<SETTINGS>
MODE = transport
CELLS = 50
LENGTH = 1.0
DIFFUSION = 1
ADVECTION = 1
VELOCITY = 1.0E-6
LEFT = robin
RIGHT = free
TEND = 1.0E7

<SPECIES>
X  0.0  D=2.0E-8  left=1.0          # a tracer
Y  0.0  D=2.0E-8  left=1.0  R=Rf    # sorbing, held back by Rf

<PARAMETERS>
Rf  all  4

<REACTIONS>
''',
    view={'tab': 'uncertainty', 'unc': {'rows': [{'what': 'parameter:Rf', 'family': 'lognormal', 'a': '4', 'b': '1.5', 'c': ''},
                                                {'what': 'setting:VELOCITY', 'family': 'normal', 'a': '1e-6', 'b': '1e-7', 'c': ''}],
                                       'n': '100', 'scheme': 'lhs', 'seed': '1', 'cell': 49, 'show': 'time', 'key': 'Y', 'of': 'end',
                                       'logT': False, 'logY': False},
          'go': True},
), dict(
    id='inversecolumn',
    group='Through PHREEQC',
    label="Calcite and gypsum: PHREEQC's inverse model",
    text='''# Water with CO2 in it goes through a column of calcite and gypsum.
#
# It dissolves some of both, and PHREEQC then works out backwards how much of
# each, from the water that went in and the water that came out.
#
# The model was written by the page (From PHREEQC... on this tab, with the
# phases kept at saturation) from this input and phreeqc.dat:
#   SOLUTION 0  water with CO2 in it        SOLUTION 1-10  the column's water
#    units mmol/kgw; pH 4.5 charge           units mmol/kgw; pH 7 charge
#    Na 1; Cl 1; C(4) 2                      Na 1; Cl 1
#   EQUILIBRIUM_PHASES 1-10: Calcite 0 0.5; Gypsum 0 0.5
#   TRANSPORT: -cells 10, -lengths 0.01, -shifts 100, -time_step 1000,
#    -dispersivities 0.01, -diffusion_coefficient 0
# A hundred shifts change the water of the column ten times. Nothing is then
# left of its first water at the outlet, to be taken for the minerals' doing.

<SETTINGS>
MODE = transport
CELLS = 10
LENGTH = 0.1
DIFFUSION = 1
ADVECTION = 1
ADVECTION_SCHEME = limited
VELOCITY = 0.00001
PECLET = 10
LEFT = robin
RIGHT = free
TEND = 100000
TIME_UNIT = second
EQUILIBRATE = always
ACTIVITY = debye-huckel
TEMPERATURE = 25

<SPECIES>
H+       1.0418985597979e-9      a=9  b=0  left=0.0000306593623849765
OH-      0.0000137509137905349   a=3.5  b=0  left=3.54324005786337e-10
Ca+2     0.0105696963338049      a=5  b=0.165  left=1.51935710034064e-14
SO4-2    0.0104795001243387      a=5  b=-0.04  left=1.49243808631723e-14
CaSO4    0.00461017623357934     left=3.02798833888261e-26
Cl-      0.000999453835837602    a=3.63  b=0.017  left=0.000999990169325606
Na+      0.000923986146512614    a=4.08  b=0.082  left=0.000999975169643162
NaSO4-   0.00007545968144215     a=5.5  b=0  left=2.10430055551905e-16
HCO3-    0.0000145611636568978   a=5.4  b=0  left=0.0000306438981520566
CaCO3    0.00000550816911404106  left=1.0355851167145e-21
CO3-2    0.00000130113928160075  a=5.4  b=0  left=5.39951746409692e-11
CaOH+    0.0000011587286746389   left=7.65039749016765e-23
CaHCO3+  2.90084162828088e-7     a=6  b=0  left=1.55649803173546e-18
CO2      2.43909485825177e-8     b=0.066  left=0.0019691888523922
NaHCO3   8.00812779576895e-9     b=0.2  left=2.48325930946573e-8
HSO4-    5.2943386670754e-10     left=3.86128601949146e-17
CaHSO4+  3.3045059735033e-11     left=6.11431785102803e-30
HCl      2.43576592777162e-13    b=0.4256  left=9.83067439395726e-9
H2       3.74802355074833e-17    left=1.01893883343386e-39
CO2_2    1.09545887917615e-17    left=7.11814327794138e-8
O2       5.40132007425576e-27    left=4.01176110779945e-15
Calcite  0.499705225091214       mineral
Gypsum   0.484561781430842       mineral

<EQUILIBRIUM>
Ca+2 + SO4-2 <=> CaSO4,          logK = 2.2500000000, dH = 5.5438                                        # here 1.6193
Na+ + SO4-2 <=> NaSO4-,          analytic = 255.903 0.10057 0 -111.138 -859830                           # here 0.8917
CO3-2 + H+ <=> HCO3-,            analytic = 107.8871 0.03252849 -5151.79 -38.92561 563713.9              # here 10.0310
H2O <=> OH- + H+,                analytic = 293.29227 0.1360833 -10576.913 -123.73158 0 -0.00006996455   # here -13.8438
Ca+2 + CO3-2 <=> CaCO3,          analytic = -1228.732 -0.29944 35512.75 485.818                          # here 2.6026
Ca+2 + H2O <=> CaOH+ + H+,       logK = -12.7800000000                                                   # here -12.9423
Ca+2 + CO3-2 + H+ <=> CaHCO3+,   analytic = -6.008999999999999 0.03377 2044                              # here 10.3063
CO3-2 + 2 H+ <=> CO2 + H2O,      analytic = 464.1965 0.09344813 -26986.16 -165.75951 2248628.9           # here 16.2373
Na+ + HCO3- <=> NaHCO3,          logK = -0.0600000000, dH = 21                                           # here -0.2253
SO4-2 + H+ <=> HSO4-,            analytic = -56.889 0.006473 2307.9 19.8858                              # here 1.6856
Ca+2 + HSO4- <=> CaHSO4+,        logK = 1.0800000000                                                     # here 0.7712
H+ + Cl- <=> HCl,                analytic = 0.33399999999999946 -0.002684 1.015                          # here -0.6310
2 CO2 <=> CO2_2,                 analytic = 8.679999999999891 -0.0103 -2190                              # here -1.7349
Calcite <=> CO3-2 + Ca+2,        analytic = 17.118 -0.046528 -3496                                       # here -7.8616
Gypsum <=> Ca+2 + SO4-2 + 2 H2O, analytic = 93.7 0.00599 -4000 -35.019                                   # here -3.9556
''',
    view={'tab': 'phreeqc', 'pqInv': {'from': 'inflow', 'fromAt': 'start', 'to': '9', 'toAt': 'end', 'phases': 'Calcite, Gypsum',
                                      'u': '0.05', 'range': True, 'minimal': True, 'db': 'builtin', 'fill': False}, 'go': True},
))


# ---------------------------------------------------------------------------
# PHREEQC's own column beside the run: the model written from an input with a
# TRANSPORT, PHREEQC's cells under <DATA>, the Fit tab's Nash-Sutcliffe.
# ---------------------------------------------------------------------------
_after('inversecolumn', dict(
    id='besidecolumn',
    group='Through PHREEQC',
    label="Fresh water through a salty column with calcite, beside PHREEQC's own",
    text='''# Fresh water pushes salt water through 2 m of a column with calcite in it.
#
# The curves are this page's, and the points PHREEQC's own column, which the
# page ran as well: its cells stand under <DATA> at the end, at ten times. On
# the Fit tab the two are set against each other.
#
# The model was written by the page (From PHREEQC... on this tab, with the
# phases kept at saturation and PHREEQC's own column ticked) from this input
# and phreeqc.dat:
#   SOLUTION 0  a fresh water, flowing in    SOLUTION 1-40  a salty water
#    units mmol/kgw; pH 8.4                   units mmol/kgw; pH 7.8
#    Na 0.2; Ca 0.3; C(4) 0.6; Cl charge      Na 60; Ca 2; C(4) 1.5; Cl charge
#   brought to saturation with calcite first EQUILIBRIUM_PHASES 1-40: Calcite 0 1
#   TRANSPORT: -cells 40, -lengths 0.05, -shifts 80, -time_step 1577880,
#    -diffusion_coefficient 1e-9, -dispersivities 0.01, -punch_frequency 8

<SETTINGS>
MODE = transport
CELLS = 40
LENGTH = 2
DIFFUSION = 1
ADVECTION = 1
ADVECTION_SCHEME = limited
VELOCITY = 3.1688087814029e-8
PECLET = 200
LEFT = robin
RIGHT = free
TEND = 127019340
TIME_UNIT = second
EQUILIBRATE = always
ACTIVITY = debye-huckel
TEMPERATURE = 25

<SPECIES>
H+       1.68046985326473e-8     a=9  b=0  D=1e-9  left=2.21453154300016e-9
OH-      9.00457151494907e-7     a=3.5  b=0  D=1e-9  left=0.0000049223967134953
Cl-      0.0625267847827729      a=3.63  b=0.017  D=1e-9  left=0.000191861549662591
Na+      0.0599532310679241      a=4.08  b=0.082  D=1e-9  left=0.000199904670258228
Ca+2     0.00199556919941082     a=5  b=0.165  D=1e-9  left=0.000307951968415587
HCO3-    0.00140410424951514     a=5.4  b=0  D=1e-9  left=0.000590639540796665
NaHCO3   0.0000467734466264255   b=0.2  D=1e-9  left=9.53463158108196e-8
CO2      0.0000360438976119392   b=0.066  D=1e-9  left=0.00000273220089836545
CO3-2    0.00000866024554271369  a=5.4  b=0  D=1e-9  left=0.0000145062962139732
CaCO3    0.00000547927962419258  D=1e-9  left=0.00000556166605960952
CaHCO3+  0.00000471098366244234  a=6  b=0  D=1e-9  left=6.03865670723928e-7
CaOH+    1.27254329282809e-8     D=1e-9  left=2.1393077796564e-8
HCl      2.27504812358149e-10    b=0.4256  D=1e-9  left=1.35761737058884e-13
CO2_2    2.39625487592276e-11    D=1e-9  left=1.37031594833731e-13
H2       2.58044983655888e-15    D=1e-9  left=0
O2       3.16637531429213e-23    D=1e-9  left=3.16633353073568e-11
Calcite  0.999994303209499       mineral

<EQUILIBRIUM>
CO3-2 + H+ <=> HCO3-,          analytic = 107.8871 0.03252849 -5151.79 -38.92561 563713.9              # here 9.9844
Na+ + HCO3- <=> NaHCO3,        logK = -0.0600000000, dH = 21                                           # here -0.2552
CO3-2 + 2 H+ <=> CO2 + H2O,    analytic = 464.1965 0.09344813 -26986.16 -165.75951 2248628.9           # here 16.1684
Ca+2 + CO3-2 <=> CaCO3,        analytic = -1228.732 -0.29944 35512.75 485.818                          # here 2.5011
Ca+2 + CO3-2 + H+ <=> CaHCO3+, analytic = -6.009 0.03377 2044                                          # here 10.2101
H2O <=> OH- + H+,              analytic = 293.29227 0.1360833 -10576.913 -123.73158 0 -0.00006996455   # here -13.8201
Ca+2 + H2O <=> CaOH+ + H+,     logK = -12.7800000000                                                   # here -12.9700
H+ + Cl- <=> HCl,              analytic = 0.3340000000000011 -0.002684 1.015                           # here -0.6645
2 CO2 <=> CO2_2,               analytic = 8.679999999999891 -0.0103 -2190                              # here -1.7341
Calcite <=> CO3-2 + Ca+2,      analytic = 17.118 -0.046528 -3496                                       # here -7.7624

<VOLUMES>
OH-      -9.66  28.5  80  -22.9  1.89  0  1.09  0  0  1
Cl-      4.465  4.801  4.325  -2.847  1.748  0  -0.331  20.16  0  1
Na+      2.28  -4.38  -4.1  -0.586  0.09  4  0.3  52  -0.00333  0.566
Ca+2     -0.3456  -7.252  6.149  -2.479  1.239  5  1.6  -57.1  -0.00612  1
HCO3-    10.26  -2.92  -12.58  -0.241  2.23  0  -5.49  320  0.0283  1.144
NaHCO3   7.95  0  0  0  0.609
CO2      7.29  0.92  2.07  -1.23  -1.6
CO3-2    6.09  -2.78  -0.405  -5.3  5.02  0  0.169  101  -0.0138  0.9316
CaCO3    -0.243  -8.3748  9.0417  -2.4328  -0.03
CaHCO3+  30.19  0.01  5.75  -2.78  0.308  5.4
CO2_2    14.58  1.84  4.14  -2.46  -3.2
H2       6.52  0.78  0.12
O2       5.7889  6.3536  3.2528  -3.0417  -0.3943
Calcite  36.9

<CONDUCTANCE>
H+       gfw 1.008  dw 9.31e-9 838 6.96 -2.285 0.206 24.01 0  viscosity 0.0935 -0.0831 0.02487 0.000449 0.0201 1.57
OH-      gfw 17.008  dw 5.27e-9 478 0.8695  viscosity -0.0226 0.106 0.02184 -0.0032 0 0.4082 -1.634
Cl-      gfw 35.453  dw 2.033e-9 216 3.16 0.2071 0.7432  viscosity 0 0 0 0 0 0 1
Na+      gfw 22.9898  dw 1.33e-9 75 3.627 0 0.7037  viscosity 0.1387 -0.0866 0.0125 0.0145 0.0075 1.062
Ca+2     gfw 40.08  dw 7.92e-10 34 5.411 0 1.046  viscosity 0.359 -0.158 0.042 0.0015 0.00804 2.3
HCO3-    gfw 61.0191  dw 1.18e-9 -190 11.386  viscosity -0.6 1.366 -0.01216 0 0.03139 -1.135 1.253
NaHCO3   gfw 84.0089  dw 6.73e-10  viscosity -0.04 -2.717 0.0000167
CO2      gfw 44.0111  dw 1.92e-9 -120  viscosity 0.0068 0.0903 0.0327 0 0 0 0.18
CO3-2    gfw 60.0111  dw 9.55e-10 -103 2.246 0.0713 0.3686  viscosity -0.5 0.6521 0.00544 0.00106 -0.0218 1.208 -2.147
CaCO3    gfw 100.0911  dw 4.46e-10
CaHCO3+  gfw 101.0991  dw 5.06e-10
CaOH+    gfw 57.088
HCl      gfw 36.461  viscosity 0.921 -0.765 0.00832 0.000825 0.00253 4.223
CO2_2    gfw 88.0222  dw 1.92e-9 -120  viscosity 0.0136 0.1806 0.0327 0 0 0 0.36
H2       gfw 2.016  dw 5.13e-9
O2       gfw 32  dw 2.35e-9
H2O      gfw 18.016

<REACTIONS>
# Your kinetic reactions here, in the same species and units.

<DATA>
# PHREEQC's own TRANSPORT of the input this model was written from, run in the page: a cell of PHREEQC's
# after shift k as this model's cell half a time step later, at its centre.
# The run goes on to TEND = 127019340, half a time step past the last shift, where its last cells are read.
distance  pH  tot(C)  tot(Ca)  tot(Cl)  tot(Na)  Calcite  at = 13411980
0.025  8.652807  0.0006282065  0.000340236  0.00112919  0.001099211  0.9999878
0.075  8.632679  0.0006414744  0.000365127  0.002034843  0.001968035  0.9999869
0.125  8.590672  0.0006675135  0.0004142793  0.003835794  0.003695748  0.9999918
0.175  8.527571  0.0007074161  0.0004898352  0.006613847  0.006360829  0.9999924
0.225  8.446784  0.0007633295  0.0005957477  0.01050971  0.01009826  0.9999926
0.275  8.354995  0.0008358898  0.0007331165  0.0155595  0.0149427  0.9999927
0.325  8.260525  0.0009227622  0.0008975372  0.02160196  0.02073943  0.9999928
0.375  8.170674  0.001018875  0.001079532  0.02829373  0.02715908  0.999993
0.425  8.090542  0.001117401  0.001266303  0.03516974  0.03375546  0.9999933
0.475  8.02298  0.001211119  0.001444231  0.04173118  0.04005007  0.9999936
0.525  7.968912  0.001293932  0.001601708  0.04754895  0.04563126  0.9999938
0.575  7.927813  0.001361947  0.001731241  0.05234236  0.05022974  0.999994
0.625  7.898192  0.001413866  0.001830244  0.05601106  0.05374925  0.9999941
0.675  7.878024  0.001450676  0.001900504  0.05861743  0.05624963  0.9999942
0.725  7.86511  0.00147489  0.001946751  0.06033427  0.05789665  0.9999942
0.775  7.857372  0.001489642  0.001974941  0.06138125  0.05890105  0.9999942
0.825  7.853057  0.001497951  0.001990821  0.0619712  0.05946702  0.9999942
0.875  7.850828  0.001502265  0.001999067  0.06227763  0.05976098  0.9999942
0.925  7.849767  0.001504324  0.002003004  0.06242392  0.05990132  0.9999942
0.975  7.849304  0.001505225  0.002004725  0.06248788  0.05996268  0.9999942
1.025  7.849119  0.001505583  0.002005411  0.06251338  0.05998715  0.9999942
1.075  7.849053  0.001505713  0.00200566  0.06252261  0.059996  0.9999942
1.125  7.849031  0.001505756  0.002005741  0.06252562  0.05999888  0.9999942
1.175  7.849024  0.001505768  0.002005764  0.06252649  0.05999973  0.9999942
1.225  7.849023  0.001505771  0.00200577  0.06252672  0.05999994  0.9999942
1.275  7.849022  0.001505772  0.002005772  0.06252677  0.05999999  0.9999942
1.325  7.849022  0.001505772  0.002005772  0.06252678  0.06  0.9999942
1.375  7.849022  0.001505772  0.002005772  0.06252678  0.06  0.9999942
1.425  7.849022  0.001505772  0.002005772  0.06252678  0.06  0.9999942
1.475  7.849022  0.001505772  0.002005772  0.06252679  0.06  0.9999942
1.525  7.849022  0.001505772  0.002005772  0.06252679  0.06  0.9999942
1.575  7.849022  0.001505772  0.002005772  0.06252679  0.06  0.9999942
1.625  7.849022  0.001505772  0.002005772  0.06252679  0.06  0.9999942
1.675  7.849022  0.001505772  0.002005772  0.06252679  0.06  0.9999942
1.725  7.849022  0.001505772  0.002005772  0.06252679  0.06  0.9999942
1.775  7.849022  0.001505772  0.002005772  0.06252679  0.06  0.9999942
1.825  7.849022  0.001505772  0.002005772  0.06252679  0.06  0.9999942
1.875  7.849022  0.001505772  0.002005772  0.06252679  0.06  0.9999942
1.925  7.849022  0.001505772  0.002005772  0.06252679  0.06  0.9999942
1.975  7.849022  0.001505772  0.002005772  0.06252679  0.06  0.9999942
distance  pH  tot(C)  tot(Ca)  tot(Cl)  tot(Na)  Calcite  at = 26035020
0.025  8.669767  0.0006147451  0.0003152527  0.0002314114  0.0002379415  0.9999876
0.075  8.669088  0.0006154073  0.0003164709  0.0002747351  0.0002795034  0.9999864
0.125  8.667521  0.0006168609  0.00031915  0.0003702253  0.0003711104  0.9999911
0.175  8.664496  0.0006194584  0.0003239527  0.0005420543  0.0005359518  0.9999916
0.225  8.658925  0.0006238054  0.0003320263  0.0008324273  0.0008145164  0.9999919
0.275  8.649171  0.0006307086  0.000344916  0.001298883  0.001262003  0.9999922
0.325  8.633208  0.0006411389  0.0003644956  0.002011792  0.001945921  0.9999925
0.375  8.609024  0.0006562084  0.0003929102  0.003051614  0.002943458  0.9999928
0.425  8.575186  0.0006771043  0.0004324275  0.004502573  0.004335411  0.999993
0.475  8.531337  0.0007049598  0.000485182  0.006442667  0.006196609  0.9999931
0.525  8.478381  0.0007406749  0.0005528401  0.008931628  0.008584354  0.9999932
0.575  8.418314  0.0007847101  0.0006362333  0.01199835  0.01152636  0.9999932
0.625  8.3538  0.0008369064  0.0007350406  0.01563022  0.01501054  0.9999932
0.675  8.287697  0.0008963821  0.0008476062  0.01976691  0.018979  0.9999933
0.725  8.222662  0.0009615425  0.0009709516  0.0243006  0.02332833  0.9999933
0.775  8.160905  0.001030206  0.001100998  0.02908351  0.02791673  0.9999934
0.825  8.104084  0.001099829  0.001232974  0.03394191  0.03257757  0.9999935
0.875  8.053294  0.001167789  0.00136193  0.0386947  0.03713708  0.9999937
0.925  8.009112  0.001231669  0.001483285  0.04317301  0.04143327  0.9999938
0.975  7.971683  0.001289508  0.001593289  0.04723768  0.04533264  0.9999939
1.025  7.940799  0.001339962  0.001689352  0.05079143  0.04874188  0.999994
1.075  7.915992  0.001382367  0.001770167  0.05378429  0.05161303  0.9999941
1.125  7.896613  0.001416705  0.001835661  0.05621194  0.05394196  0.9999942
1.175  7.881909  0.001443491  0.001886786  0.05810834  0.05576124  0.9999942
1.225  7.871088  0.001463617  0.001925217  0.05953472  0.05712962  0.9999942
1.275  7.863377  0.001478177  0.001953032  0.0605675  0.0581204  0.9999942
1.325  7.858063  0.001488317  0.001972408  0.06128716  0.05881079  0.9999942
1.375  7.854528  0.001495112  0.001985394  0.0617696  0.05927361  0.9999942
1.425  7.85226  0.001499492  0.001993766  0.06208064  0.059572  0.9999942
1.475  7.850859  0.001502206  0.001998954  0.06227341  0.05975693  0.9999942
1.525  7.850026  0.001503821  0.002002043  0.0623882  0.05986706  0.9999942
1.575  7.84955  0.001504746  0.002003809  0.06245385  0.05993003  0.9999942
1.625  7.849289  0.001505253  0.002004779  0.06248988  0.0599646  0.9999942
1.675  7.849152  0.00150552  0.00200529  0.06250885  0.0599828  0.9999942
1.725  7.849083  0.001505654  0.002005547  0.06251842  0.05999198  0.9999942
1.775  7.849049  0.00150572  0.002005672  0.06252305  0.05999642  0.9999942
1.825  7.849034  0.00150575  0.002005729  0.06252518  0.05999847  0.9999942
1.875  7.849027  0.001505763  0.002005755  0.06252613  0.05999938  0.9999942
1.925  7.849024  0.001505768  0.002005765  0.06252652  0.05999975  0.9999942
1.975  7.849023  0.00150577  0.002005769  0.06252666  0.05999989  0.9999942
distance  pH  tot(C)  tot(Ca)  tot(Cl)  tot(Na)  Calcite  at = 38658060
0.025  8.670337  0.0006141714  0.0003141986  0.0001939813  0.0002020336  0.9999876
0.075  8.6703  0.0006142089  0.0003142674  0.0001964207  0.0002043738  0.9999864
0.125  8.670216  0.0006142948  0.0003144252  0.000202023  0.0002097482  0.9999911
0.175  8.670054  0.0006144589  0.0003147267  0.0002127266  0.0002200165  0.9999916
0.225  8.669756  0.0006147565  0.0003152737  0.000232159  0.0002386587  0.9999918
0.275  8.669226  0.0006152747  0.0003162268  0.0002660472  0.0002711689  0.9999921
0.325  8.668309  0.0006161414  0.0003178229  0.0003228896  0.0003256996  0.9999923
0.375  8.666759  0.000617538  0.0003204  0.0004148725  0.0004139419  0.9999924
0.425  8.664189  0.0006197105  0.0003244199  0.0005588089  0.0005520251  0.9999925
0.475  8.660026  0.0006229786  0.0003304877  0.0007769626  0.0007613073  0.9999927
0.525  8.653474  0.0006277399  0.0003393642  0.001097616  0.001068921  0.9999928
0.575  8.643538  0.0006344714  0.0003519678  0.001555159  0.001507857  0.9999929
0.625  8.62912  0.0006437232  0.0003693602  0.002189468  0.002116372  0.999993
0.675  8.609193  0.0006561043  0.0003927136  0.003044406  0.002936543  0.9999932
0.725  8.582999  0.0006722552  0.00042325  0.004165316  0.004011869  0.9999933
0.775  8.550228  0.0006928025  0.0004621529  0.005595555  0.005383946  0.9999934
0.825  8.511106  0.0007182981  0.0005104507  0.007372266  0.007088405  0.9999934
0.875  8.466389  0.0007491455  0.0005688844  0.009521764  0.009150492  0.9999934
0.925  8.417254  0.0007855251  0.0006377764  0.01205508  0.01158079  0.9999934
0.975  8.36514  0.0008273332  0.000716921  0.01496429  0.01437169  0.9999934
1.025  8.311583  0.000874145  0.0008055196  0.01822026  0.01749526  0.9999934
1.075  8.258064  0.0009252108  0.000902172  0.02177231  0.02090286  0.9999935
1.125  8.205906  0.0009794889  0.001004933  0.02555003  0.02452695  0.9999935
1.175  8.156215  0.001035711  0.001111428  0.02946728  0.0282849  0.9999936
1.225  8.109845  0.001092472  0.001219021  0.033428  0.03208456  0.9999937
1.275  8.067405  0.001148337  0.001325005  0.03733319  0.03583093  0.9999938
1.325  8.029272  0.001201949  0.001426807  0.04108813  0.03943317  0.9999938
1.375  7.995615  0.001252121  0.001522169  0.0446092  0.04281106  0.9999939
1.425  7.966428  0.001297915  0.001609288  0.04782926  0.04590017  0.999994
1.475  7.941563  0.001338683  0.001686914  0.05070119  0.04865531  0.9999941
1.525  7.92076  0.001374084  0.001754375  0.05319921  0.05105174  0.9999941
1.575  7.903673  0.001404069  0.001811554  0.05531815  0.05308452  0.9999942
1.625  7.889907  0.001428842  0.001858822  0.05707093  0.05476602  0.9999942
1.675  7.879034  0.001448804  0.001896929  0.05848474  0.05612234  0.9999942
1.725  7.870623  0.001464491  0.001926886  0.05959669  0.05718907  0.9999942
1.775  7.864255  0.001476511  0.001949848  0.06044926  0.05800696  0.9999942
1.825  7.859543  0.001485484  0.001966994  0.06108604  0.05861785  0.9999942
1.875  7.856167  0.001491957  0.001979365  0.06154559  0.05905871  0.9999942
1.925  7.853929  0.001496268  0.001987604  0.06185168  0.05935235  0.9999942
1.975  7.852789  0.001498468  0.001991809  0.06200794  0.05950226  0.9999942
distance  pH  tot(C)  tot(Ca)  tot(Cl)  tot(Na)  Calcite  at = 51281100
0.025  8.670367  0.0006141409  0.0003141425  0.0001919891  0.0002001224  0.9999876
0.075  8.670365  0.0006141432  0.0003141467  0.0001921398  0.000200267  0.9999864
0.125  8.670359  0.0006141486  0.0003141567  0.0001924939  0.0002006066  0.9999911
0.175  8.670349  0.0006141593  0.0003141764  0.0001931926  0.000201277  0.9999915
0.225  8.670329  0.0006141796  0.0003142136  0.0001945111  0.0002025418  0.9999918
0.275  8.670293  0.0006142164  0.0003142813  0.0001969139  0.0002048469  0.9999921
0.325  8.670229  0.0006142814  0.0003144006  0.0002011503  0.0002089111  0.9999923
0.375  8.67012  0.0006143926  0.0003146047  0.0002083972  0.0002158632  0.9999924
0.425  8.669936  0.0006145773  0.0003149442  0.0002204524  0.0002274282  0.9999925
0.475  8.669635  0.0006148763  0.0003154939  0.0002399846  0.0002461661  0.9999926
0.525  8.66915  0.000615348  0.0003163617  0.0002708473  0.0002757737  0.9999927
0.575  8.668382  0.0006160738  0.0003176984  0.0003184517  0.0003214422  0.9999928
0.625  8.667183  0.0006171638  0.0003197091  0.0003901881  0.0003902614  0.9999928
0.675  8.665332  0.0006187623  0.0003226639  0.0004958693  0.0004916449  0.9999929
0.725  8.662519  0.0006210523  0.0003269083  0.0006481541  0.0006377369  0.999993
0.775  8.658314  0.000624259  0.0003328709  0.0008628962  0.0008437463  0.999993
0.825  8.652167  0.0006286518  0.0003410684  0.001159344  0.001128139  0.9999931
0.875  8.643427  0.000634544  0.000352104  0.001560116  0.001512613  0.9999932
0.925  8.631392  0.0006422896  0.0003666611  0.002090864  0.002021778  0.9999933
0.975  8.615392  0.0006522768  0.0003854871  0.002779566  0.002682472  0.9999933
1.025  8.594886  0.0006649158  0.0004093665  0.003655399  0.003522689  0.9999934
1.075  8.569549  0.0006806197  0.0004390824  0.004747198  0.004570088  0.9999935
1.125  8.539338  0.0006997777  0.0004753653  0.006081545  0.005850173  0.9999935
1.175  8.504515  0.0007227223  0.000518832  0.007680605  0.007384205  0.9999936
1.225  8.465622  0.0007496924  0.0005699204  0.009559867  0.009187045  0.9999936
1.275  8.423429  0.0007807979  0.000628826  0.01172601  0.0112651  0.9999936
1.325  8.378853  0.0008159896  0.0006954493  0.01417512  0.01361461  0.9999936
1.375  8.332879  0.0008550398  0.0007693612  0.01689149  0.01622052  0.9999936
1.425  8.286482  0.0008975368  0.0008497917  0.01984722  0.01905605  0.9999936
1.475  8.240576  0.0009428937  0.0009356455  0.02300269  0.0220832  0.9999936
1.525  8.195965  0.0009903729  0.001025545  0.02630798  0.02525408  0.9999936
1.575  8.153325  0.001039123  0.001117895  0.02970522  0.02851316  0.9999937
1.625  8.113194  0.001088226  0.00121097  0.03313152  0.03180013  0.9999937
1.675  8.075971  0.001136748  0.00130301  0.03652242  0.03505314  0.9999938
1.725  8.041927  0.001183785  0.001392306  0.03981511  0.03821192  0.9999939
1.775  8.011234  0.001228494  0.00147725  0.04295018  0.0412195  0.9999939
1.825  7.984032  0.001270033  0.001556236  0.04586799  0.04401865  0.999994
1.875  7.960778  0.001307034  0.001626646  0.04847123  0.04651603  0.9999941
1.925  7.94291  0.001336433  0.001682628  0.05054255  0.04850312  0.9999941
1.975  7.932915  0.001353254  0.001714676  0.05172892  0.04964125  0.9999942
distance  pH  tot(C)  tot(Ca)  tot(Cl)  tot(Na)  Calcite  at = 63904140
0.025  8.670369  0.000614139  0.0003141391  0.0001918698  0.0002000079  0.9999876
0.075  8.670368  0.0006141392  0.0003141394  0.0001918797  0.0002000174  0.9999864
0.125  8.670368  0.0006141396  0.0003141401  0.0001919032  0.00020004  0.9999911
0.175  8.670367  0.0006141403  0.0003141414  0.0001919506  0.0002000855  0.9999915
0.225  8.670366  0.0006141417  0.000314144  0.0001920423  0.0002001734  0.9999918
0.275  8.670363  0.0006141443  0.0003141488  0.0001922141  0.0002003382  0.9999921
0.325  8.670359  0.0006141491  0.0003141576  0.0001925266  0.000200638  0.9999923
0.375  8.67035  0.0006141576  0.0003141732  0.0001930801  0.000201169  0.9999924
0.425  8.670336  0.0006141723  0.0003142002  0.0001940368  0.0002020868  0.9999925
0.475  8.670312  0.0006141971  0.0003142457  0.0001956529  0.0002036372  0.9999926
0.525  8.670272  0.0006142381  0.000314321  0.0001983246  0.0002062002  0.9999927
0.575  8.670207  0.0006143044  0.0003144429  0.0002026509  0.0002103506  0.9999928
0.625  8.670103  0.0006144097  0.0003146363  0.0002095187  0.0002169391  0.9999928
0.675  8.66994  0.0006145736  0.0003149375  0.0002202132  0.0002271987  0.9999929
0.725  8.669688  0.0006148239  0.0003153975  0.0002365581  0.0002428789  0.9999929
0.775  8.669304  0.0006151989  0.0003160873  0.0002610871  0.0002664104  0.999993
0.825  8.668727  0.0006157507  0.0003171032  0.000297246  0.0003010989  0.999993
0.875  8.667867  0.000616548  0.0003185727  0.0003496224  0.0003513453  0.9999931
0.925  8.666597  0.0006176791  0.0003206608  0.0004241924  0.0004228829  0.9999931
0.975  8.664742  0.0006192553  0.0003235766  0.0005285706  0.0005230165  0.9999931
1.025  8.66206  0.0006214132  0.0003275783  0.0006722414  0.0006608446  0.9999932
1.075  8.658236  0.0006243162  0.0003329775  0.0008667431  0.0008474367  0.9999932
1.125  8.65288  0.000628156  0.0003401417  0.001125773  0.001095933  0.9999933
1.175  8.645532  0.0006331522  0.0003494938  0.001465177  0.001421535  0.9999933
1.225  8.6357  0.0006395508  0.0003615085  0.001902781  0.001841343  0.9999934
1.275  8.622894  0.0006476212  0.0003767051  0.002458043  0.002374025  0.9999934
1.325  8.606684  0.0006576504  0.0003956341  0.003151495  0.003039276  0.9999935
1.375  8.586752  0.0006699339  0.000418858  0.004003964  0.003857079  0.9999935
1.425  8.562939  0.0006847625  0.0004469265  0.005035596  0.004846759  0.9999936
1.475  8.53527  0.0007024062  0.0004803444  0.006264706  0.006025885  0.9999936
1.525  8.503964  0.000723094  0.0005195362  0.00770651  0.007409057  0.9999936
1.575  8.469416  0.0007469932  0.0005648079  0.009371826  0.009006651  0.9999936
1.625  8.432167  0.0007741875  0.0006163092  0.01126579  0.0108236  0.9999936
1.675  8.392863  0.0008046566  0.0006739962  0.01338658  0.01285814  0.9999936
1.725  8.352226  0.0008382494  0.0007375826  0.01572364  0.01510016  0.9999936
1.775  8.311061  0.0008746212  0.000806421  0.01825339  0.01752703  0.9999936
1.825  8.2704  0.0009130385  0.000879132  0.02092551  0.02009049  0.9999937
1.875  8.23227  0.0009514718  0.0009518851  0.02359966  0.02265589  0.9999937
1.925  8.200987  0.0009848522  0.001015089  0.0259235  0.02488523  0.9999939
1.975  8.182861  0.001004993  0.001053236  0.02732642  0.0262311  0.9999941
distance  pH  tot(C)  tot(Ca)  tot(Cl)  tot(Na)  Calcite  at = 76527180
0.025  8.670369  0.0006141389  0.0003141389  0.0001918621  0.0002000005  0.9999876
0.075  8.670369  0.0006141389  0.0003141389  0.0001918628  0.0002000012  0.9999864
0.125  8.670369  0.000614139  0.000314139  0.0001918644  0.0002000028  0.9999911
0.175  8.670369  0.000614139  0.0003141391  0.0001918677  0.0002000059  0.9999915
0.225  8.670369  0.0006141391  0.0003141393  0.0001918742  0.0002000122  0.9999918
0.275  8.670368  0.0006141393  0.0003141396  0.0001918867  0.0002000241  0.9999921
0.325  8.670368  0.0006141397  0.0003141403  0.0001919099  0.0002000464  0.9999923
0.375  8.670367  0.0006141403  0.0003141414  0.0001919519  0.0002000866  0.9999924
0.425  8.670366  0.0006141414  0.0003141435  0.0001920264  0.0002001581  0.9999925
0.475  8.670364  0.0006141434  0.0003141472  0.0001921559  0.0002002824  0.9999926
0.525  8.670361  0.0006141468  0.0003141534  0.0001923769  0.0002004944  0.9999927
0.575  8.670355  0.0006141525  0.0003141638  0.0001927468  0.0002008492  0.9999928
0.625  8.670346  0.0006141618  0.000314181  0.0001933553  0.000201433  0.9999928
0.675  8.670332  0.0006141769  0.0003142087  0.0001943397  0.0002023774  0.9999929
0.725  8.670308  0.000614201  0.0003142529  0.0001959061  0.0002038801  0.9999929
0.775  8.670271  0.0006142386  0.000314322  0.0001983593  0.0002062336  0.999993
0.825  8.670214  0.0006142966  0.0003144285  0.000202142  0.0002098624  0.999993
0.875  8.670127  0.0006143847  0.0003145904  0.0002078865  0.0002153733  0.9999931
0.925  8.669997  0.0006145164  0.0003148324  0.0002164806  0.0002236179  0.9999931
0.975  8.669802  0.0006147105  0.000315189  0.0002291502  0.0002357723  0.9999931
1.025  8.669517  0.0006149921  0.0003157069  0.0002475591  0.0002534326  0.9999931
1.075  8.669101  0.000615395  0.0003164482  0.0002739273  0.0002787285  0.9999932
1.125  8.668501  0.0006159629  0.000317494  0.000311166  0.0003144529  0.9999932
1.175  8.667642  0.0006167516  0.0003189483  0.0003630264  0.0003642043  0.9999932
1.225  8.666422  0.0006178314  0.0003209423  0.0004342566  0.0004325378  0.9999932
1.275  8.664702  0.0006192883  0.0003236376  0.0005307577  0.0005251146  0.9999933
1.325  8.662299  0.0006212257  0.0003272303  0.0006597281  0.0006488403  0.9999933
1.375  8.658978  0.000623766  0.0003319529  0.0008297798  0.0008119766  0.9999933
1.425  8.654452  0.0006270505  0.0003380767  0.00105101  0.00102421  0.9999934
1.475  8.648386  0.0006312401  0.0003459111  0.001335008  0.001296659  0.9999934
1.525  8.640413  0.0006365144  0.0003558026  0.001694774  0.001641795  0.9999934
1.575  8.630157  0.0006430699  0.0003681301  0.002144524  0.002073255  0.9999935
1.625  8.617268  0.0006511159  0.0003832965  0.002699327  0.002605497  0.9999935
1.675  8.601461  0.0006608668  0.0004017116  0.00337444  0.003253155  0.9999936
1.725  8.582567  0.0006725226  0.0004237561  0.00418391  0.004029707  0.9999936
1.775  8.560627  0.0006862176  0.0004496818  0.005136914  0.004943956  0.9999937
1.825  8.536092  0.0007018741  0.0004793365  0.006227627  0.005990315  0.9999937
1.875  8.510569  0.0007186572  0.0005111309  0.007397291  0.007112413  0.9999937
1.925  8.487996  0.0007339913  0.0005401797  0.008465923  0.008137588  0.9999939
1.975  8.474331  0.0007435187  0.0005582268  0.009129766  0.008774434  0.9999941
distance  pH  tot(C)  tot(Ca)  tot(Cl)  tot(Na)  Calcite  at = 89150220
0.025  8.670369  0.0006141389  0.0003141389  0.0001918616  0.0002000001  0.9999876
0.075  8.670369  0.0006141389  0.0003141389  0.0001918616  0.0002000001  0.9999864
0.125  8.670369  0.0006141389  0.0003141389  0.0001918618  0.0002000002  0.9999911
0.175  8.670369  0.0006141389  0.0003141389  0.000191862  0.0002000004  0.9999915
0.225  8.670369  0.0006141389  0.0003141389  0.0001918625  0.0002000009  0.9999918
0.275  8.670369  0.0006141389  0.0003141389  0.0001918634  0.0002000018  0.9999921
0.325  8.670369  0.000614139  0.000314139  0.0001918651  0.0002000034  0.9999923
0.375  8.670369  0.000614139  0.0003141391  0.0001918683  0.0002000065  0.9999924
0.425  8.670369  0.0006141391  0.0003141392  0.0001918741  0.000200012  0.9999925
0.475  8.670368  0.0006141393  0.0003141395  0.0001918843  0.0002000219  0.9999926
0.525  8.670368  0.0006141395  0.00031414  0.0001919022  0.000200039  0.9999927
0.575  8.670368  0.00061414  0.0003141409  0.0001919329  0.0002000685  0.9999928
0.625  8.670367  0.0006141408  0.0003141424  0.0001919847  0.0002001182  0.9999928
0.675  8.670366  0.0006141421  0.0003141448  0.0001920709  0.0002002008  0.9999929
0.725  8.670363  0.0006141443  0.0003141488  0.0001922121  0.0002003363  0.9999929
0.775  8.67036  0.0006141478  0.0003141552  0.0001924403  0.0002005552  0.999993
0.825  8.670355  0.0006141534  0.0003141654  0.0001928038  0.0002009039  0.999993
0.875  8.670346  0.0006141621  0.0003141815  0.0001933752  0.0002014522  0.9999931
0.925  8.670333  0.0006141757  0.0003142065  0.0001942616  0.0002023025  0.9999931
0.975  8.670312  0.0006141966  0.0003142448  0.0001956187  0.0002036044  0.9999931
1.025  8.670282  0.000614228  0.0003143026  0.00019767  0.0002055722  0.9999931
1.075  8.670236  0.000614275  0.0003143888  0.0002007314  0.0002085092  0.9999932
1.125  8.670167  0.0006143442  0.0003145159  0.0002052439  0.0002128382  0.9999932
1.175  8.670068  0.0006144449  0.000314701  0.0002118136  0.0002191407  0.9999932
1.225  8.669924  0.0006145897  0.000314967  0.0002212625  0.0002282054  0.9999932
1.275  8.669717  0.0006147953  0.0003153449  0.0002346891  0.000241086  0.9999933
1.325  8.669423  0.0006150836  0.0003158752  0.000253541  0.0002591712  0.9999933
1.375  8.669009  0.0006154831  0.0003166103  0.0002796978  0.0002842643  0.9999933
1.425  8.668429  0.0006160298  0.0003176174  0.000315565  0.0003186729  0.9999933
1.475  8.667623  0.0006167691  0.0003189805  0.000364174  0.0003653052  0.9999933
1.525  8.666509  0.0006177562  0.0003208033  0.0004292857  0.0004277691  0.9999933
1.575  8.664979  0.0006190581  0.0003232115  0.0005154843  0.0005104623  0.9999934
1.625  8.662896  0.0006207536  0.000326354  0.0006282391  0.0006186318  0.9999934
1.675  8.660087  0.0006229324  0.0003304018  0.0007738679  0.0007583385  0.9999934
1.725  8.656354  0.0006256902  0.0003355384  0.0009592213  0.0009361542  0.9999934
1.775  8.651503  0.0006291118  0.0003419284  0.001190516  0.001158043  0.9999935
1.825  8.645429  0.0006332212  0.0003496231  0.00146988  0.001426046  0.9999935
1.875  8.638419  0.0006378051  0.0003582271  0.001783121  0.001726549  0.9999936
1.925  8.631681  0.0006421072  0.000366318  0.002078331  0.002009754  0.9999938
1.975  8.627376  0.000644819  0.0003714242  0.002264907  0.002188742  0.9999941
distance  pH  tot(C)  tot(Ca)  tot(Cl)  tot(Na)  Calcite  at = 101773260
0.025  8.670369  0.0006141389  0.0003141389  0.0001918616  0.0002  0.9999876
0.075  8.670369  0.0006141389  0.0003141389  0.0001918616  0.0002  0.9999864
0.125  8.670369  0.0006141389  0.0003141389  0.0001918616  0.0002  0.9999911
0.175  8.670369  0.0006141389  0.0003141389  0.0001918616  0.0002  0.9999915
0.225  8.670369  0.0006141389  0.0003141389  0.0001918616  0.0002000001  0.9999918
0.275  8.670369  0.0006141389  0.0003141389  0.0001918617  0.0002000001  0.9999921
0.325  8.670369  0.0006141389  0.0003141389  0.0001918618  0.0002000003  0.9999923
0.375  8.670369  0.0006141389  0.0003141389  0.0001918621  0.0002000005  0.9999924
0.425  8.670369  0.0006141389  0.0003141389  0.0001918625  0.0002000009  0.9999925
0.475  8.670369  0.0006141389  0.0003141389  0.0001918633  0.0002000017  0.9999926
0.525  8.670369  0.000614139  0.000314139  0.0001918647  0.0002000031  0.9999927
0.575  8.670369  0.000614139  0.0003141391  0.0001918673  0.0002000055  0.9999928
0.625  8.670369  0.0006141391  0.0003141392  0.0001918716  0.0002000096  0.9999928
0.675  8.670368  0.0006141392  0.0003141394  0.0001918789  0.0002000167  0.9999929
0.725  8.670368  0.0006141394  0.0003141397  0.0001918912  0.0002000284  0.9999929
0.775  8.670368  0.0006141397  0.0003141403  0.0001919115  0.0002000479  0.999993
0.825  8.670367  0.0006141402  0.0003141412  0.0001919447  0.0002000798  0.999993
0.875  8.670367  0.000614141  0.0003141427  0.0001919983  0.0002001312  0.9999931
0.925  8.670365  0.0006141423  0.0003141451  0.0001920838  0.0002002132  0.9999931
0.975  8.670363  0.0006141444  0.0003141489  0.0001922185  0.0002003424  0.9999931
1.025  8.67036  0.0006141476  0.0003141548  0.0001924282  0.0002005437  0.9999931
1.075  8.670355  0.0006141526  0.0003141639  0.0001927513  0.0002008536  0.9999932
1.125  8.670348  0.0006141601  0.0003141778  0.0001932433  0.0002013255  0.9999932
1.175  8.670337  0.0006141715  0.0003141987  0.0001939842  0.0002020363  0.9999932
1.225  8.67032  0.0006141884  0.0003142298  0.0001950879  0.0002030952  0.9999932
1.275  8.670296  0.0006142134  0.0003142756  0.0001967144  0.0002046555  0.9999933
1.325  8.67026  0.0006142498  0.0003143424  0.0001990855  0.0002069302  0.9999933
1.375  8.670209  0.0006143022  0.0003144388  0.0002025056  0.0002102113  0.9999933
1.425  8.670135  0.0006143771  0.0003145763  0.0002073871  0.0002148942  0.9999933
1.475  8.67003  0.0006144827  0.0003147704  0.0002142812  0.0002215079  0.9999933
1.525  8.669883  0.0006146303  0.0003150417  0.0002239153  0.0002307503  0.9999933
1.575  8.669677  0.0006148342  0.0003154165  0.0002372346  0.0002435279  0.9999934
1.625  8.669393  0.0006151127  0.0003159286  0.0002554428  0.0002609956  0.9999934
1.675  8.669004  0.0006154881  0.0003166196  0.000280027  0.0002845801  0.9999934
1.725  8.668476  0.0006159865  0.0003175376  0.0003127192  0.0003159429  0.9999934
1.775  8.667773  0.0006166336  0.0003187306  0.0003552569  0.0003567507  0.9999934
1.825  8.666867  0.0006174431  0.0003202248  0.0004086074  0.0004079317  0.9999935
1.875  8.665789  0.0006183758  0.0003219488  0.000470264  0.0004670809  0.9999935
1.925  8.664724  0.0006192704  0.0003236046  0.0005295742  0.0005239792  0.9999938
1.975  8.664029  0.000619841  0.0003246616  0.0005674803  0.0005603438  0.9999941
distance  pH  tot(C)  tot(Ca)  tot(Cl)  tot(Na)  Calcite  at = 114396300
0.025  8.670369  0.0006141389  0.0003141389  0.0001918615  0.0002  0.9999876
0.075  8.670369  0.0006141389  0.0003141389  0.0001918616  0.0002  0.9999864
0.125  8.670369  0.0006141389  0.0003141389  0.0001918616  0.0002  0.9999911
0.175  8.670369  0.0006141389  0.0003141389  0.0001918616  0.0002  0.9999915
0.225  8.670369  0.0006141389  0.0003141389  0.0001918616  0.0002  0.9999918
0.275  8.670369  0.0006141389  0.0003141389  0.0001918616  0.0002  0.9999921
0.325  8.670369  0.0006141389  0.0003141389  0.0001918616  0.0002  0.9999923
0.375  8.670369  0.0006141389  0.0003141389  0.0001918616  0.0002000001  0.9999924
0.425  8.670369  0.0006141389  0.0003141389  0.0001918616  0.0002000001  0.9999925
0.475  8.670369  0.0006141389  0.0003141389  0.0001918617  0.0002000001  0.9999926
0.525  8.670369  0.0006141389  0.0003141389  0.0001918618  0.0002000003  0.9999927
0.575  8.670369  0.0006141389  0.0003141389  0.000191862  0.0002000005  0.9999928
0.625  8.670369  0.0006141389  0.0003141389  0.0001918624  0.0002000008  0.9999928
0.675  8.670369  0.0006141389  0.0003141389  0.000191863  0.0002000014  0.9999929
0.725  8.670369  0.000614139  0.000314139  0.000191864  0.0002000024  0.9999929
0.775  8.670369  0.000614139  0.000314139  0.0001918658  0.0002000041  0.999993
0.825  8.670369  0.000614139  0.0003141391  0.0001918687  0.0002000069  0.999993
0.875  8.670369  0.0006141391  0.0003141392  0.0001918736  0.0002000115  0.9999931
0.925  8.670368  0.0006141392  0.0003141395  0.0001918815  0.0002000191  0.9999931
0.975  8.670368  0.0006141394  0.0003141398  0.0001918942  0.0002000313  0.9999931
1.025  8.670368  0.0006141397  0.0003141404  0.0001919145  0.0002000508  0.9999931
1.075  8.670367  0.0006141402  0.0003141413  0.0001919465  0.0002000815  0.9999932
1.125  8.670367  0.000614141  0.0003141427  0.0001919965  0.0002001295  0.9999932
1.175  8.670366  0.0006141422  0.0003141449  0.0001920739  0.0002002038  0.9999932
1.225  8.670364  0.000614144  0.0003141482  0.0001921925  0.0002003175  0.9999932
1.275  8.670361  0.0006141467  0.0003141533  0.0001923722  0.0002004899  0.9999933
1.325  8.670357  0.0006141509  0.0003141609  0.0001926422  0.0002007489  0.9999933
1.375  8.670351  0.000614157  0.0003141722  0.0001930437  0.0002011341  0.9999933
1.425  8.670342  0.0006141661  0.0003141888  0.000193635  0.0002017014  0.9999933
1.475  8.670329  0.0006141794  0.0003142132  0.0001944977  0.0002025289  0.9999933
1.525  8.670311  0.0006141985  0.0003142483  0.0001957438  0.0002037244  0.9999933
1.575  8.670284  0.0006142258  0.0003142985  0.0001975257  0.0002054339  0.9999934
1.625  8.670246  0.0006142645  0.0003143695  0.0002000463  0.0002078519  0.9999934
1.675  8.670193  0.0006143185  0.0003144687  0.000203567  0.0002112295  0.9999934
1.725  8.67012  0.0006143927  0.000314605  0.0002084061  0.0002158717  0.9999934
1.775  8.670021  0.0006144922  0.0003147879  0.0002149001  0.0002221017  0.9999934
1.825  8.669893  0.0006146204  0.0003150235  0.0002232695  0.0002301308  0.9999934
1.875  8.669741  0.0006147717  0.0003153016  0.0002331506  0.00023961  0.9999935
1.925  8.669591  0.0006149192  0.0003155728  0.0002427913  0.0002488586  0.9999938
1.975  8.669494  0.0006150142  0.0003157475  0.000249  0.0002548149  0.9999941
distance  pH  tot(C)  tot(Ca)  tot(Cl)  tot(Na)  Calcite  at = 127019340
0.025  8.670369  0.0006141389  0.0003141389  0.0001918615  0.0002  0.9999876
0.075  8.670369  0.0006141389  0.0003141389  0.0001918615  0.0002  0.9999864
0.125  8.670369  0.0006141389  0.0003141389  0.0001918615  0.0002  0.9999911
0.175  8.670369  0.0006141389  0.0003141389  0.0001918615  0.0002  0.9999915
0.225  8.670369  0.0006141389  0.0003141389  0.0001918616  0.0002  0.9999918
0.275  8.670369  0.0006141389  0.0003141389  0.0001918616  0.0002  0.9999921
0.325  8.670369  0.0006141389  0.0003141389  0.0001918616  0.0002  0.9999923
0.375  8.670369  0.0006141389  0.0003141389  0.0001918616  0.0002  0.9999924
0.425  8.670369  0.0006141389  0.0003141389  0.0001918616  0.0002  0.9999925
0.475  8.670369  0.0006141389  0.0003141389  0.0001918616  0.0002  0.9999926
0.525  8.670369  0.0006141389  0.0003141389  0.0001918616  0.0002  0.9999927
0.575  8.670369  0.0006141389  0.0003141389  0.0001918616  0.0002000001  0.9999928
0.625  8.670369  0.0006141389  0.0003141389  0.0001918616  0.0002000001  0.9999928
0.675  8.670369  0.0006141389  0.0003141389  0.0001918617  0.0002000001  0.9999929
0.725  8.670369  0.0006141389  0.0003141389  0.0001918618  0.0002000002  0.9999929
0.775  8.670369  0.0006141389  0.0003141389  0.0001918619  0.0002000004  0.999993
0.825  8.670369  0.0006141389  0.0003141389  0.0001918622  0.0002000006  0.999993
0.875  8.670369  0.0006141389  0.0003141389  0.0001918626  0.000200001  0.9999931
0.925  8.670369  0.0006141389  0.0003141389  0.0001918633  0.0002000017  0.9999931
0.975  8.670369  0.000614139  0.000314139  0.0001918645  0.0002000028  0.9999931
1.025  8.670369  0.000614139  0.000314139  0.0001918663  0.0002000046  0.9999931
1.075  8.670369  0.000614139  0.0003141391  0.0001918694  0.0002000075  0.9999932
1.125  8.670369  0.0006141391  0.0003141393  0.0001918742  0.0002000122  0.9999932
1.175  8.670368  0.0006141392  0.0003141395  0.0001918819  0.0002000196  0.9999932
1.225  8.670368  0.0006141394  0.0003141398  0.0001918939  0.0002000311  0.9999932
1.275  8.670368  0.0006141397  0.0003141403  0.0001919126  0.000200049  0.9999933
1.325  8.670368  0.0006141401  0.0003141411  0.0001919413  0.0002000765  0.9999933
1.375  8.670367  0.0006141408  0.0003141424  0.000191985  0.0002001184  0.9999933
1.425  8.670366  0.0006141418  0.0003141442  0.000192051  0.0002001818  0.9999933
1.475  8.670364  0.0006141433  0.000314147  0.0001921499  0.0002002767  0.9999933
1.525  8.670362  0.0006141456  0.0003141511  0.0001922966  0.0002004174  0.9999933
1.575  8.670359  0.0006141489  0.0003141572  0.0001925121  0.0002006241  0.9999934
1.625  8.670354  0.0006141537  0.000314166  0.0001928252  0.0002009245  0.9999934
1.675  8.670348  0.0006141606  0.0003141787  0.0001932744  0.0002013554  0.9999934
1.725  8.670338  0.0006141703  0.0003141965  0.0001939075  0.0002019628  0.9999934
1.775  8.670325  0.0006141837  0.000314221  0.0001947773  0.0002027972  0.9999934
1.825  8.670308  0.0006142012  0.0003142533  0.0001959211  0.0002038945  0.9999934
1.875  8.670287  0.0006142222  0.0003142919  0.0001972927  0.0002052103  0.9999935
1.925  8.670267  0.000614243  0.00031433  0.0001986446  0.0002065072  0.9999938
1.975  8.670254  0.0006142564  0.0003143547  0.0001995199  0.000207347  0.9999941
''',
    view={'tab': 'profile', 'profile': {'species': 'tot(Ca)', 'times': '13411980, 38658060, 63904140, 127019340'}},
))


_after('besidecolumn', dict(
    id='exchangebeside',
    group='Through PHREEQC',
    label="Ions off an exchanger, beside PHREEQC's own column",
    text='''# Water with calcium and magnesium flows into a column whose grains hold sodium
# and potassium.
#
# The harder the grains hold something, the later it comes out. The bromide,
# which they do not hold, comes with the water. The sodium goes first. Then
# the potassium, pushed ahead by what comes behind it to nearly five times what
# the water held. After two changes of the water come the magnesium and the
# calcium, the magnesium at first above what flows in, 0.37 mmol/kgw against
# 0.25, as the calcium takes its place.
#
# The curves are this page's. The points are PHREEQC's own column, which the
# page ran as well: its last cell stands under <DATA>, at every shift.
#
# The model was written by the page (From PHREEQC... on this tab, with PHREEQC's
# own column ticked) from this input and phreeqc.dat:
#   SOLUTION 0  flowing in                SOLUTION 1-50  the column's water
#    units mmol/kgw; pH 7.2                units mmol/kgw; pH 7.2
#    Ca 0.5; Mg 0.25; Br 0.1; Cl charge    Na 1.2; K 0.3; Cl charge
#   EXCHANGE 1-50: -equilibrate 1; X 0.0015
#   TRANSPORT: -cells 50, -lengths 0.002, -shifts 150, -time_step 600,
#    -diffusion_coefficient 1e-9, -dispersivities 0.002, -punch_cells 50,
#    -punch_frequency 1

<SETTINGS>
MODE = transport
CELLS = 50
LENGTH = 0.1
DIFFUSION = 1
ADVECTION = 1
ADVECTION_SCHEME = limited
VELOCITY = 0.00000333333333333333
PECLET = 50
LEFT = robin
RIGHT = free
TEND = 90300
TIME_UNIT = second
EQUILIBRATE = always
ACTIVITY = debye-huckel
TEMPERATURE = 25

<SPECIES>
H+     6.57240208603836e-8   a=9  b=0  D=1e-9  left=6.62548028156351e-8
OH-    1.6754744098754e-7    a=3.5  b=0  D=1e-9  left=1.69111640278445e-7
Cl-    0.00149989818969531   a=3.63  b=0.017  D=1e-9  left=0.0013998836926721
Na+    0.00120000000011562   a=4.08  b=0.082  D=1e-9  left=1.1999999999988e-15
K+     0.000300000000030014  a=3.5  b=0.015  D=1e-9  left=2.99999999999699e-16
HCl    3.1170013239737e-11   b=0.4256  D=1e-9  left=2.88034587595825e-11
Br-    1.00000000000096e-16  a=3  b=0  D=1e-9  left=0.00010000000000869
Ca+2   7.71100568525448e-19  a=5  b=0.165  D=1e-9  left=0.000499998872173221
Mg+2   6.10505257711276e-19  a=5.5  b=0.2  D=1e-9  left=0.00024998766370725
MgOH+  3.09289424130553e-23  a=6.5  b=0  D=1e-9  left=1.23363662474942e-8
CaOH+  1.78580997801332e-24  D=1e-9  left=1.12797580408182e-9
H2     2.81740962173119e-26  D=1e-9  left=2.81692313145818e-26
X-                           exchanger
KX     0.000834211608137761  exchange  a=3.5  b=0.015
NaX    0.000665788393768282  exchange  a=4.08  b=0.082
CaX2   4.99228897645161e-16  exchange  a=5  b=0.165
MgX2   2.49389463813098e-16  exchange  a=5.5  b=0.2

<EQUILIBRIUM>
H2O <=> OH- + H+,          analytic = 293.29227 0.1360833 -10576.913 -123.73158 0 -0.00006996455   # here -13.9581
H+ + Cl- <=> HCl,          analytic = 0.3340000000000159 -0.002684 1.015                           # here -0.5000
Mg+2 + H2O <=> MgOH+ + H+, logK = -11.4400000000, dH = 66.743168                                   # here -11.4776
Ca+2 + H2O <=> CaOH+ + H+, logK = -12.7800000000                                                   # here -12.8176
K+ + X- <=> KX,            logK = 0.7000000000, dH = -4.3                                          # here 0.7000
Na+ + X- <=> NaX,          logK = -0.0000000000                                                    # here -0.0000
Ca+2 + 2 X- <=> CaX2,      logK = 0.8000000000, dH = 7.2                                           # here 0.8000
Mg+2 + 2 X- <=> MgX2,      logK = 0.6000000000, dH = 7.4                                           # here 0.6000

<VOLUMES>
OH-   -9.66  28.5  80  -22.9  1.89  0  1.09  0  0  1
Cl-   4.465  4.801  4.325  -2.847  1.748  0  -0.331  20.16  0  1
Na+   2.28  -4.38  -4.1  -0.586  0.09  4  0.3  52  -0.00333  0.566
K+    3.322  -1.473  6.534  -2.712  0.0906  3.5  0  29.7  0  1
Br-   6.72  2.85  4.21  -3.14  1.38  0  -0.0956  7.08  -0.00156  1
Ca+2  -0.3456  -7.252  6.149  -2.479  1.239  5  1.6  -57.1  -0.00612  1
Mg+2  -1.41  -8.6  11.13  -2.39  1.332  5.5  1.29  -32.9  -0.00586  1
H2    6.52  0.78  0.12

<CONDUCTANCE>
H+     gfw 1.008  dw 9.31e-9 838 6.96 -2.285 0.206 24.01 0  viscosity 0.0935 -0.0831 0.02487 0.000449 0.0201 1.57
OH-    gfw 17.008  dw 5.27e-9 478 0.8695  viscosity -0.0226 0.106 0.02184 -0.0032 0 0.4082 -1.634
Cl-    gfw 35.453  dw 2.033e-9 216 3.16 0.2071 0.7432  viscosity 0 0 0 0 0 0 1
Na+    gfw 22.9898  dw 1.33e-9 75 3.627 0 0.7037  viscosity 0.1387 -0.0866 0.0125 0.0145 0.0075 1.062
K+     gfw 39.102  dw 1.96e-9 254 3.484 0 0.1964  viscosity 0.116 -0.191 0.0152 0.014 0.0259 0.9028
HCl    gfw 36.461  viscosity 0.921 -0.765 0.00832 0.000825 0.00253 4.223
Br-    gfw 79.904  dw 2.09e-9 208 3.5 0 0.5737  viscosity -0.0698 -0.141 0.0178 0.159 0.00776 0.0625 0.859
Ca+2   gfw 40.08  dw 7.92e-10 34 5.411 0 1.046  viscosity 0.359 -0.158 0.042 0.0015 0.00804 2.3
Mg+2   gfw 24.312  dw 7.05e-10 -4 5.569 0 1.047  viscosity 0.426 0 0 0.00166 0.00432 2.461
MgOH+  gfw 41.32
CaOH+  gfw 57.088
H2     gfw 2.016  dw 5.13e-9
H2O    gfw 18.016

<REACTIONS>
# Your kinetic reactions here, in the same species and units.

<DATA>
# PHREEQC's own TRANSPORT of the input this model was written from, run in the page: a cell of PHREEQC's
# after shift k as this model's cell half a time step later, at its centre.
# The run goes on to TEND = 90300, half a time step past the last shift, where its last cells are read.
time  pH  Br-  tot(Ca)  tot(Cl)  K+  tot(Mg)  Na+  cell = 49
900  7.2  0  0  0.001499898  0.0003  0  0.0012
1500  7.2  0  0  0.001499898  0.0003  0  0.0012
2100  7.2  0  0  0.001499898  0.0003  0  0.0012
2700  7.2  0  0  0.001499898  0.0003  0  0.0012
3300  7.2  0  0  0.001499898  0.0003  0  0.0012
3900  7.2  0  0  0.001499898  0.0003  0  0.0012
4500  7.2  0  0  0.001499898  0.0003  0  0.0012
5100  7.2  0  0  0.001499898  0.0003  0  0.0012
5700  7.2  0  0  0.001499898  0.0003  0  0.0012
6300  7.2  0  0  0.001499898  0.0003  0  0.0012
6900  7.2  1.675374e-21  0  0.001499898  0.0003  0  0.0012
7500  7.2  1.073613e-18  0  0.001499898  0.0003  0  0.0012
8100  7.2  1.134266e-16  0  0.001499898  0.0003  0  0.0012
8700  7.2  4.205918e-15  0  0.001499898  0.0003  0  0.0012
9300  7.2  7.774118e-14  0  0.001499898  0.0003  0  0.0012
9900  7.2  8.724423e-13  0  0.001499898  0.0003  0  0.0012
10500  7.2  6.726092e-12  0  0.001499898  0.0003  0  0.0012
11100  7.2  3.870613e-11  0  0.001499898  0.0003  0  0.0012
11700  7.2  1.763022e-10  0  0.001499898  0.0003  0  0.0012
12300  7.2  6.635663e-10  0  0.001499898  0.0003  0  0.0012
12900  7.200001  2.13198e-9  0  0.001499896  0.0003  0  0.0012
13500  7.200002  5.996349e-9  0  0.001499892  0.0003  0  0.0012
14100  7.200004  1.506011e-8  0  0.001499883  0.0003  0  0.0012
14700  7.200009  3.431924e-8  0  0.001499864  0.0003  0  0.0012
15300  7.200019  7.188877e-8  0  0.001499826  0.0003  0  0.0012
15900  7.200038  1.399116e-7  0  0.001499758  0.0003  0  0.0012
16500  7.200069  2.552687e-7  0  0.001499643  0.0003  0  0.0012
17100  7.200119  4.399063e-7  0  0.001499458  0.0003  0  0.0012
17700  7.200194  7.20637e-7  0  0.001499177  0.0003  0  0.0012
18300  7.200304  0.000001128345  0  0.00149877  0.0003  0  0.0012
18900  7.200458  0.000001696614  0  0.001498201  0.0003  0  0.0012
19500  7.200664  0.000002459893  0  0.001497438  0.0003  0  0.0012
20100  7.200931  0.00000345137  0  0.001496446  0.0003  0  0.0012
20700  7.201268  0.000004700773  0  0.001495197  0.0003  0  0.0012
21300  7.201681  0.000006232313  0  0.001493665  0.0003  0  0.0012
21900  7.202174  0.000008062969  0  0.001491834  0.0003000001  0  0.0012
22500  7.202749  0.00001020125  0  0.001489695  0.0003000001  0  0.0012
23100  7.203407  0.0000126465  0  0.00148725  0.0003000002  0  0.0012
23700  7.204144  0.00001538883  0  0.001484507  0.0003000005  0  0.0012
24300  7.204956  0.00001840956  0  0.001481486  0.000300001  0  0.001199999
24900  7.205834  0.00002168216  0  0.001478213  0.0003000018  0  0.001199998
25500  7.206771  0.00002517348  0  0.001474721  0.0003000034  0  0.001199997
26100  7.207754  0.00002884537  0  0.001471049  0.0003000062  0  0.001199994
26700  7.208774  0.00003265624  0  0.001467237  0.000300011  0  0.001199989
27300  7.209818  0.00003656277  0  0.00146333  0.000300019  0  0.001199981
27900  7.210876  0.00004052146  0  0.001459371  0.0003000322  0  0.001199968
28500  7.211934  0.00004449  0  0.001455402  0.0003000535  0  0.001199946
29100  7.212983  0.00004842853  0  0.001451463  0.0003000875  0  0.001199912
29700  7.214014  0.0000523005  0  0.00144759  0.0003001407  0  0.001199859
30300  7.215017  0.00005607345  0  0.001443817  0.0003002227  0  0.001199777
30900  7.215985  0.00005971941  0  0.00144017  0.0003003476  0  0.001199652
31500  7.216913  0.00006321515  0  0.001436674  0.0003005354  0  0.001199465
32100  7.217795  0.00006654221  0  0.001433346  0.0003008144  0  0.001199186
32700  7.218627  0.00006968675  0  0.001430201  0.0003012247  0  0.001198775
33300  7.219408  0.00007263933  0  0.001427248  0.000301822  0  0.001198178
33900  7.220137  0.00007539449  0  0.001424493  0.0003026837  0  0.001197316
34500  7.220812  0.00007795037  0  0.001421937  0.0003039157  0  0.001196084
35100  7.221434  0.00008030824  0  0.001419578  0.0003056625  0  0.001194337
35700  7.222005  0.00008247199  0  0.001417414  0.0003081188  0  0.001191881
36300  7.222526  0.00008444768  0  0.001415438  0.0003115441  0  0.001188456
36900  7.222999  0.00008624313  0  0.001413643  0.00031628  0  0.00118372
37500  7.223427  0.00008786741  0  0.001412018  0.0003227677  0  0.001177232
38100  7.223812  0.00008933056  0  0.001410555  0.0003315643  0  0.001168436
38700  7.224157  0.00009064318  0  0.001409242  0.0003433517  0  0.001156648
39300  7.224466  0.00009181618  0  0.001408069  0.0003589301  0  0.00114107
39900  7.224741  0.00009286053  0  0.001407024  0.0003791825  0  0.001120818
40500  7.224984  0.00009378705  0  0.001406098  0.000405  0  0.001095
41100  7.2252  0.00009460626  0  0.001405278  0.0004371594  0  0.001062841
41700  7.225389  0.00009532826  0  0.001404556  0.0004761625  0  0.001023838
42300  7.225556  0.00009596262  0  0.001403922  0.0005220723  0  0.0009779278
42900  7.225702  0.00009651833  0  0.001403366  0.0005744022  0  0.0009255978
43500  7.225829  0.00009700378  0  0.00140288  0.0006321118  0  0.0008678882
44100  7.22594  0.0000974267  0  0.001402457  0.000693727  0  0.0008062731
44700  7.226037  0.00009779419  0  0.00140209  0.0007575473  0  0.0007424527
45300  7.226121  0.00009811273  0  0.001401771  0.0008218724  0  0.0006781276
45900  7.226193  0.00009838817  0  0.001401496  0.0008851824  4.078506e-26  0.0006148176
46500  7.226255  0.00009862581  0  0.001401258  0.0009462445  8.64997e-25  0.0005537555
47100  7.226309  0.00009883038  1.537809e-26  0.001401054  0.001004147  1.588328e-23  0.0004958527
47700  7.226355  0.00009900611  3.581583e-25  0.001400878  0.001058285  2.670485e-22  0.0004417152
48300  7.226395  0.00009915676  7.396063e-24  0.001400727  0.001108313  4.151246e-21  0.0003916867
48900  7.226428  0.00009928567  1.419687e-22  0.001400598  0.001154098  6.009818e-20  0.0003459021
49500  7.226457  0.00009939575  2.555862e-21  0.001400488  0.00119566  8.154363e-19  0.0003043396
50100  7.226482  0.00009948959  4.354569e-20  0.001400394  0.001233135  1.045057e-17  0.0002668654
50700  7.226503  0.00009956946  7.051682e-19  0.001400314  0.001266729  1.271491e-16  0.0002332709
51300  7.226521  0.0000996373  1.091506e-17  0.001400246  0.001296698  1.477737e-15  0.0002033018
51900  7.226536  0.00009969485  1.628603e-16  0.001400189  0.001323323  1.651457e-14  0.0001766775
52500  7.226549  0.00009974359  2.336916e-15  0.00140014  0.001346891  1.776394e-13  0.0001531092
53100  7.226559  0.0000997848  3.264519e-14  0.001400099  0.001367692  1.856368e-12  0.0001323081
53700  7.226569  0.0000998196  4.437497e-13  0.001400064  0.00138601  1.88531e-11  0.0001139898
54300  7.226576  0.00009984894  5.859758e-12  0.001400035  0.001402111  1.863072e-10  0.00009788854
54900  7.226583  0.00009987365  7.69991e-11  0.00140001  0.001416253  1.821578e-9  0.00008374315
55500  7.226586  0.00009989443  9.77352e-10  0.001399989  0.001428643  1.727217e-8  0.00007132073
56100  7.226576  0.00009991188  1.227894e-8  0.001399972  0.001439251  1.618168e-7  0.0000604009
56700  7.226447  0.00009992652  1.506923e-7  0.001399957  0.001445982  0.000001480654  0.00005075486
57300  7.225342  0.00009993879  0.000001677421  0.001399945  0.001429701  0.00001241703  0.00004211021
57900  7.217987  0.00009994906  0.00001580364  0.001399935  0.001262185  0.00008619758  0.00003381275
58500  7.206657  0.00009995764  0.00005186927  0.001399926  0.0009617184  0.0002040368  0.00002646952
59100  7.199714  0.00009996481  0.00009251776  0.001399919  0.0007373694  0.0002783576  0.00002087986
59700  7.195608  0.00009997079  0.0001314845  0.001399913  0.0005751134  0.0003226701  0.00001657738
60300  7.193103  0.00009997577  0.0001670757  0.001399908  0.0004535982  0.0003495172  0.00001321593
60900  7.191582  0.00009997992  0.0001990519  0.001399904  0.0003605148  0.0003654075  0.00001056643
61500  7.190704  0.00009998338  0.0002276258  0.0013999  0.000288149  0.0003740667  0.000008466149
62100  7.190261  0.00009998625  0.0002531288  0.001399897  0.0002313061  0.0003778209  0.000006794585
62700  7.190118  0.00009998863  0.0002759053  0.001399895  0.0001863158  0.0003782066  0.000005460294
63300  7.190182  0.0000999906  0.0002962778  0.001399893  0.0001504985  0.0003762765  0.000004392795
63900  7.19039  0.00009999224  0.0003145358  0.001399891  0.0001218521  0.0003727696  0.000003537197
64500  7.190695  0.0000999936  0.0003309343  0.00139989  0.00009885467  0.0003682131  0.000002850427
65100  7.191065  0.00009999472  0.0003456959  0.001399889  0.0000803349  0.0003629874  0.0000022985
65700  7.191476  0.00009999565  0.0003590134  0.001399888  0.00006538186  0.0003573684  0.000001854487
66300  7.19191  0.00009999642  0.0003710541  0.001399887  0.0000532816  0.0003515566  0.000001496976
66900  7.192353  0.00009999705  0.0003819628  0.001399887  0.00004347091  0.0003456973  0.000001208901
67500  7.192798  0.00009999758  0.0003918648  0.001399886  0.00003550316  0.0003398953  9.766258e-7
68100  7.193236  0.00009999801  0.000400869  0.001399886  0.00002902255  0.0003342251  7.892377e-7
68700  7.193663  0.00009999836  0.0004090703  0.001399885  0.00002374458  0.0003287384  6.37988e-7
69300  7.194076  0.00009999866  0.0004165512  0.001399885  0.00001944105  0.0003234703  5.158549e-7
69900  7.194472  0.0000999989  0.0004233842  0.001399885  0.00001592836  0.000318443  4.171959e-7
70500  7.19485  0.0000999991  0.0004296328  0.001399885  0.00001305848  0.0003136692  3.374727e-7
71100  7.195208  0.00009999926  0.000435353  0.001399884  0.00001071176  0.0003091546  2.730319e-7
71700  7.195547  0.00009999939  0.0004405944  0.001399884  0.000008791361  0.0003048995  2.209303e-7
72300  7.195867  0.0000999995  0.0004454009  0.001399884  0.000007218714  0.0003009003  1.787954e-7
72900  7.196167  0.00009999959  0.0004498117  0.001399884  0.000005930017  0.0002971509  1.447137e-7
73500  7.196449  0.00009999967  0.0004538618  0.001399884  0.000004873374  0.0002936429  1.17141e-7
74100  7.196713  0.00009999973  0.0004575826  0.001399884  0.00000400653  0.0002903668  9.483054e-8
74700  7.196959  0.00009999978  0.0004610022  0.001399884  0.000003295035  0.0002873119  7.677546e-8
75300  7.197189  0.00009999982  0.0004641462  0.001399884  0.000002710777  0.0002844673  6.216227e-8
75900  7.197403  0.00009999985  0.0004670376  0.001399884  0.000002230797  0.0002818218  5.033353e-8
76500  7.197602  0.00009999988  0.0004696973  0.001399884  0.000001836328  0.0002793642  4.075774e-8
77100  7.197787  0.0000999999  0.0004721442  0.001399884  0.000001512014  0.0002770833  3.300513e-8
77700  7.197959  0.00009999992  0.0004743956  0.001399884  0.000001245287  0.0002749684  2.672811e-8
78300  7.198118  0.00009999993  0.0004764673  0.001399884  0.000001025852  0.0002730089  2.164551e-8
78900  7.198266  0.00009999995  0.0004783738  0.001399884  8.452691e-7  0.0002711948  1.752981e-8
79500  7.198403  0.00009999996  0.0004801281  0.001399884  6.966179e-7  0.0002695165  1.419692e-8
80100  7.198529  0.00009999996  0.0004817425  0.001399884  5.7422e-7  0.0002679646  1.149784e-8
80700  7.198646  0.00009999997  0.0004832281  0.001399884  4.73414e-7  0.0002665306  9.311977e-9
81300  7.198754  0.00009999998  0.0004845949  0.001399884  3.903717e-7  0.0002652061  7.541693e-9
81900  7.198854  0.00009999998  0.0004858525  0.001399884  3.219482e-7  0.0002639835  6.107951e-9
82500  7.198946  0.00009999998  0.0004870093  0.001399884  2.655583e-7  0.0002628554  4.946754e-9
83100  7.199031  0.00009999999  0.0004880735  0.001399884  2.190768e-7  0.000261815  4.006285e-9
83700  7.19911  0.00009999999  0.0004890522  0.001399884  1.807558e-7  0.0002608558  3.244581e-9
84300  7.199182  0.00009999999  0.0004899522  0.001399884  1.491572e-7  0.0002599719  2.627663e-9
84900  7.199249  0.00009999999  0.0004907797  0.001399884  1.230975e-7  0.0002591577  2.128011e-9
85500  7.19931  0.00009999999  0.0004915404  0.001399884  1.016025e-7  0.0002584079  1.723336e-9
86100  7.199367  0.0001  0.0004922397  0.001399884  8.387005e-8  0.0002577177  1.395588e-9
86700  7.199419  0.0001  0.0004928824  0.001399884  6.923963e-8  0.0002570825  1.130147e-9
87300  7.199467  0.0001  0.0004934729  0.001399884  5.716699e-8  0.0002564981  9.151701e-10
87900  7.199511  0.0001  0.0004940154  0.001399884  4.720376e-8  0.0002559607  7.410671e-10
88500  7.199551  0.0001  0.0004945137  0.001399884  3.89804e-8  0.0002554665  6.000692e-10
89100  7.199588  0.0001  0.0004949714  0.001399884  3.219235e-8  0.0002550123  4.858841e-10
89700  7.199623  0.0001  0.0004953916  0.001399884  2.65885e-8  0.0002545949  3.93415e-10
90300  7.199654  0.0001  0.0004957774  0.001399884  2.19618e-8  0.0002542115  3.185339e-10
''',
    view={'tab': 'time', 'picked': ['Br-', 'Na+', 'K+', 'tot(Mg)', 'tot(Ca)'], 'cell': 49, 'timeIn': 'pv', 'logT': False, 'logY': False},
))


_after('exchangebeside', dict(
    id='sulphidebeside',
    group='Through PHREEQC',
    label="Sulfide from sulfate at a rate, beside PHREEQC's own column",
    text='''# Bacteria in the rock turn the sulfate of the water into sulfide.
#
# They live on organic carbon in the rock, and take what they breathe with from
# the sulfate, at the rate k [S(6)] / (Ks + [S(6)]). The sulfate goes down
# along the column and sulfide comes in its place. The pH falls from 7.4 to 7.0,
# for hydrogen sulfide is a weak acid.
#
# The curves are this page's. The points are PHREEQC's own column, which the
# page ran as well: its cells stand under <DATA>, at ten times.
#
# The model was written by the page (From PHREEQC... on this tab, with PHREEQC's
# own column ticked) from this input and phreeqc.dat:
#   RATES Sulfate_reduction: rate = PARM(1) * s / (PARM(2) + s), s = TOT("S(6)")
#   SOLUTION 0, and 1-20 the same: units mmol/kgw; pH 7.4; Na 25; Ca 1;
#    Cl 22 charge; S(6) 2.5; C(4) 3
#   KINETICS 1-20: Sulfate_reduction, -formula CH2O 2, -m 1, -parms 1e-10 1e-4
#   TRANSPORT: -cells 20, -lengths 0.05, -shifts 60, -time_step 788940,
#    -diffusion_coefficient 1e-9, -dispersivities 0.005, -punch_frequency 6

<SETTINGS>
MODE = transport
CELLS = 20
LENGTH = 1
DIFFUSION = 1
ADVECTION = 1
ADVECTION_SCHEME = limited
VELOCITY = 6.33761756280579e-8
PECLET = 200
LEFT = robin
RIGHT = free
TEND = 47336400
TIME_UNIT = second
EQUILIBRATE = always
ACTIVITY = debye-huckel
TEMPERATURE = 25

<SPECIES>
H+                  4.5491223206984e-8      a=9  b=0  D=1e-9  left=4.5491223206984e-8
OH-                 3.00442585437961e-7     a=3.5  b=0  D=1e-9  left=3.00442585437961e-7
Na+                 0.0245366918448597      a=4.08  b=0.082  D=1e-9  left=0.0245366918448597
Cl-                 0.0192015681894972      a=3.63  b=0.017  D=1e-9  left=0.0192015681894972
HCO3-               0.00273610534887941     a=5.4  b=0  D=1e-9  left=0.00273610534887941
SO4-2               0.00198784383819433     a=5  b=-0.04  D=1e-9  left=0.00198784383819433
Ca+2                0.000901559501080946    a=5  b=0.165  D=1e-9  left=0.000901559501080946
NaSO4-              0.000421077122883917    a=5.5  b=0  D=1e-9  left=0.000421077122883917
CO2                 0.000209181013575586    b=0.066  D=1e-9  left=0.000209181013575586
CaSO4               0.0000910741953050396   D=1e-9  left=0.0000910741953050396
NaHCO3              0.0000422310322563727   b=0.2  D=1e-9  left=0.0000422310322563727
CaHCO3+             0.00000511905221857525  a=6  b=0  D=1e-9  left=0.00000511905221857525
CO3-2               0.00000511710291747376  a=5.4  b=0  D=1e-9  left=0.00000511710291747376
CaCO3               0.00000224484036270757  D=1e-9  left=0.00000224484036270757
HSO4-               4.81542655973321e-9     D=1e-9  left=4.81542655973321e-9
CaOH+               2.38284257422043e-9     D=1e-9  left=2.38284257422043e-9
CO2_2               8.04894941548927e-10    D=1e-9  left=8.04894941548927e-10
HCl                 2.16829245962995e-10    b=0.4256  D=1e-9  left=2.16829245962995e-10
CaHSO4+             2.81901589040987e-11    D=1e-9  left=2.81901589040987e-11
H2                  1.11448967702238e-26    D=1e-9  left=1.11448967702238e-26
H2S_2               0                       D=1e-9  left=0
CH4                 0                       D=1e-9  left=0
H2S                 0                       D=1e-9  left=0
HS-                 0                       a=3.5  b=0  D=1e-9  left=0
O2                  0                       D=1e-9  left=0
S-2                 0                       a=5  b=0  D=1e-9  left=0
e-                                          electron
Sulfate_reduction  1                       mineral

<EQUILIBRIUM>
CO3-2 + H+ <=> HCO3-,                 analytic = 107.8871 0.03252849 -5151.79 -38.92561 563713.9              # here 10.0702
Na+ + SO4-2 <=> NaSO4-,               analytic = 255.903 0.10057 0 -111.138 -859830                           # here 0.9362
CO3-2 + 2 H+ <=> CO2 + H2O,           analytic = 464.1965 0.09344813 -26986.16 -165.75951 2248628.9           # here 16.2956
Ca+2 + SO4-2 <=> CaSO4,               logK = 2.2500000000, dH = 5.5438                                        # here 1.7060
Na+ + HCO3- <=> NaHCO3,               logK = -0.0600000000, dH = 21                                           # here -0.2013
Ca+2 + CO3-2 + H+ <=> CaHCO3+,        analytic = -6.008999999999999 0.03377 2044                              # here 10.3872
Ca+2 + CO3-2 <=> CaCO3,               analytic = -1228.732 -0.29944 35512.75 485.818                          # here 2.6872
H2O <=> OH- + H+,                     analytic = 293.29227 0.1360833 -10576.913 -123.73158 0 -0.00006996455   # here -13.8643
SO4-2 + H+ <=> HSO4-,                 analytic = -56.889 0.006473 2307.9 19.8858                              # here 1.7263
Ca+2 + H2O <=> CaOH+ + H+,            logK = -12.7800000000                                                   # here -12.9200
2 CO2 <=> CO2_2,                      analytic = 8.679999999999888 -0.0103 -2190                              # here -1.7353
H+ + Cl- <=> HCl,                     analytic = 0.3340000000000001 -0.002684 1.015                           # here -0.6051
Ca+2 + HSO4- <=> CaHSO4+,             logK = 1.0800000000                                                     # here 0.8125
2 H+ + 2 e- <=> H2,                   logK = -3.1500000000, dH = -7.359656                                    # here -3.2688
2 H2S <=> H2S_2,                      analytic = 10.227 -0.01384 -2200                                        # here -1.2753
CO3-2 + 10 H+ + 8 e- <=> CH4 + 3 H2O, logK = 41.0710000000, dH = -255.387176                                  # here 40.2222
HS- + H+ <=> H2S,                     analytic = -11.17 0.02386 3279                                          # here 6.8079
SO4-2 + 9 H+ + 8 e- <=> HS- + 4 H2O,  logK = 33.6500000000, dH = -251.62576                                   # here 32.9295
2 H2O <=> O2 + 4 H+ + 4 e-,           logK = -86.0800000000, dH = 563.96136                                   # here -85.8520
HS- <=> S-2 + H+,                     logK = -12.9180000000, dH = 50.6264                                     # here -12.6606

<VOLUMES>
OH-      -9.66  28.5  80  -22.9  1.89  0  1.09  0  0  1
Na+      2.28  -4.38  -4.1  -0.586  0.09  4  0.3  52  -0.00333  0.566
Cl-      4.465  4.801  4.325  -2.847  1.748  0  -0.331  20.16  0  1
HCO3-    10.26  -2.92  -12.58  -0.241  2.23  0  -5.49  320  0.0283  1.144
SO4-2    -7.77  43.17  176  -51.45  3.794  0  42.99  -541  -0.145  0.45
Ca+2     -0.3456  -7.252  6.149  -2.479  1.239  5  1.6  -57.1  -0.00612  1
NaSO4-   1.99  -10.78  21.88  -12.7  1.601  5  32.38  501  0.01565  0.2325
CO2      7.29  0.92  2.07  -1.23  -1.6
CaSO4    2.791  -0.9666  6.13  -2.739  -0.001
NaHCO3   7.95  0  0  0  0.609
CaHCO3+  30.19  0.01  5.75  -2.78  0.308  5.4
CO3-2    6.09  -2.78  -0.405  -5.3  5.02  0  0.169  101  -0.0138  0.9316
CaCO3    -0.243  -8.3748  9.0417  -2.4328  -0.03
HSO4-    8.2  9.259  2.1108  -3.1618  1.1748  0  -0.3  15  0  1
CO2_2    14.58  1.84  4.14  -2.46  -3.2
H2       6.52  0.78  0.12
H2S_2    36.41  -71.95  0  0  2.58
CH4      9.01  -1.11  0  -1.85  -1.5
H2S      1.39  28.3  0  -7.22  -0.59
HS-      5.0119  4.9799  3.4765  -2.9849  1.441
O2       5.7889  6.3536  3.2528  -3.0417  -0.3943

<CONDUCTANCE>
H+       gfw 1.008  dw 9.31e-9 838 6.96 -2.285 0.206 24.01 0  viscosity 0.0935 -0.0831 0.02487 0.000449 0.0201 1.57
OH-      gfw 17.008  dw 5.27e-9 478 0.8695  viscosity -0.0226 0.106 0.02184 -0.0032 0 0.4082 -1.634
Na+      gfw 22.9898  dw 1.33e-9 75 3.627 0 0.7037  viscosity 0.1387 -0.0866 0.0125 0.0145 0.0075 1.062
Cl-      gfw 35.453  dw 2.033e-9 216 3.16 0.2071 0.7432  viscosity 0 0 0 0 0 0 1
HCO3-    gfw 61.0191  dw 1.18e-9 -190 11.386  viscosity -0.6 1.366 -0.01216 0 0.03139 -1.135 1.253
SO4-2    gfw 96.064  dw 1.07e-9 -114 17 0.0602 0.0494  viscosity -0.3 0.501 0.00257 0.195 0.0314 2.015 0.605
Ca+2     gfw 40.08  dw 7.92e-10 34 5.411 0 1.046  viscosity 0.359 -0.158 0.042 0.0015 0.00804 2.3
NaSO4-   gfw 119.0538  dw 1.13e-9 -23 8.5 0.392 0.521  viscosity 0.2 -0.0593 -0.0004 0.00846 0.00178 2.308 -0.208
CO2      gfw 44.0111  dw 1.92e-9 -120  viscosity 0.0068 0.0903 0.0327 0 0 0 0.18
CaSO4    gfw 136.144  dw 4.71e-10
NaHCO3   gfw 84.0089  dw 6.73e-10  viscosity -0.04 -2.717 0.0000167
CaHCO3+  gfw 101.0991  dw 5.06e-10
CO3-2    gfw 60.0111  dw 9.55e-10 -103 2.246 0.0713 0.3686  viscosity -0.5 0.6521 0.00544 0.00106 -0.0218 1.208 -2.147
CaCO3    gfw 100.0911  dw 4.46e-10
HSO4-    gfw 97.072  dw 1.22e-9 1000 15 2.861  viscosity 0.5 -0.0697 0.0607 0.00001 -0.1333 0.4865 0.7987
CaOH+    gfw 57.088
CO2_2    gfw 88.0222  dw 1.92e-9 -120  viscosity 0.0136 0.1806 0.0327 0 0 0 0.36
HCl      gfw 36.461  viscosity 0.921 -0.765 0.00832 0.000825 0.00253 4.223
CaHSO4+  gfw 137.152
H2       gfw 2.016  dw 5.13e-9
H2S_2    gfw 68.16  dw 2.1e-9
CH4      gfw 16.0431  dw 1.85e-9
H2S      gfw 34.08  dw 2.1e-9
HS-      gfw 33.072  dw 1.73e-9
O2       gfw 32  dw 2.35e-9
S-2      gfw 32.064  dw 7.31e-10
H2O      gfw 18.016

<REACTIONS>
# Sulfate_reduction: PHREEQC's RATES Sulfate_reduction, M its moles, M0 1, PARM 1e-10 0.0001, a time step TIME:
#   10 s = TOT("S(6)")
#   20 rate = PARM(1) * s / (PARM(2) + s)
#   30 SAVE rate * TIME
Sulfate_reduction => 2 CO3-2 + 12 H+ + 8 e-, r = rate, p1 = 1e-10, p2 = 0.0001, rate = p1*([SO4-2] + [NaSO4-] + [CaSO4] + [HSO4-] + [CaHSO4+])/(p2 + ([SO4-2] + [NaSO4-] + [CaSO4] + [HSO4-] + [CaHSO4+]))

<DATA>
# PHREEQC's own TRANSPORT of the input this model was written from, run in the page: a cell of PHREEQC's
# after shift k as this model's cell half a time step later, at its centre.
# With KINETICS, its water at the cell's downstream face at the shift instead, carried as many cells as it
# has reacted time steps, as the water there has; the run is read there between its cells' centres.
# Left out, PHREEQC's cells holding each at one value: tot(Ca), tot(Cl), tot(Na).
distance  pH  tot(C(4))  tot(C(-4))  tot(S(6))  tot(S(-2))  at = 4733640
0.05  7.284336  0.003218922  1.999777e-7  0.002390633  0.0001093631
0.1  7.235467  0.003353362  3.315131e-7  0.002323476  0.0001765186
0.15  7.193041  0.00350139  4.873144e-7  0.002249537  0.0002504559
0.2  7.163663  0.003626741  6.300922e-7  0.00218693  0.000313061
0.25  7.142545  0.00373158  7.582945e-7  0.002134572  0.0003654172
0.3  7.128436  0.003809851  8.597854e-7  0.002095486  0.0004045027
0.35  7.11995  0.003860543  9.283479e-7  0.002070173  0.0004298146
0.4  7.115485  0.003888393  9.670096e-7  0.002056267  0.0004437205
0.45  7.113531  0.003900847  9.845332e-7  0.002050048  0.000449939
0.5  7.112871  0.003905097  9.905464e-7  0.002047926  0.000452061
0.55  7.112729  0.00390601  9.918398e-7  0.00204747  0.0004525166
0.6  7.112732  0.003905991  9.918131e-7  0.00204748  0.0004525072
0.65  7.11275  0.003905872  9.916447e-7  0.002047539  0.0004524479
0.7  7.11276  0.003905812  9.915592e-7  0.002047569  0.0004524178
0.75  7.112763  0.003905793  9.915322e-7  0.002047579  0.0004524083
0.8  7.112763  0.003905788  9.915262e-7  0.002047581  0.0004524062
0.85  7.112764  0.003905788  9.915252e-7  0.002047581  0.0004524058
0.9  7.112764  0.003905788  9.915251e-7  0.002047581  0.0004524058
0.95  7.112764  0.003905788  9.915251e-7  0.002047581  0.0004524058
1  7.112764  0.003905788  9.915251e-7  0.002047581  0.0004524058
distance  pH  tot(C(4))  tot(C(-4))  tot(S(6))  tot(S(-2))  at = 9467280
0.05  7.283854  0.003220097  2.010923e-7  0.002390047  0.0001099499
0.1  7.233891  0.00335828  3.364906e-7  0.00232102  0.0001789749
0.15  7.189095  0.00351701  5.045275e-7  0.002241735  0.0002582573
0.2  7.155385  0.003666212  6.77366e-7  0.002167217  0.000332773
0.25  7.127546  0.003815035  8.666918e-7  0.002092897  0.0004070912
0.3  7.104328  0.003961834  0.000001072495  0.002019598  0.0004803888
0.35  7.084894  0.004104471  0.000001293092  0.001948386  0.0005515983
0.4  7.068657  0.00424047  0.00000152481  0.0018805  0.0006194827
0.45  7.05526  0.004366396  0.000001760256  0.001817653  0.0006823288
0.5  7.044443  0.00447858  0.000001988843  0.001761673  0.0007383074
0.55  7.03598  0.004573793  0.000002198188  0.001714169  0.0007858099
0.6  7.029624  0.004650059  0.000002376922  0.001676124  0.0008238542
0.65  7.025086  0.004707216  0.000002517772  0.001647615  0.0008523628
0.7  7.022035  0.004746974  0.000002619419  0.001627786  0.000872191
0.75  7.020125  0.004772446  0.000002686188  0.001615083  0.0008848936
0.8  7.019022  0.004787361  0.000002725899  0.001607645  0.0008923319
0.85  7.018441  0.004795278  0.00000274716  0.001603697  0.0008962793
0.9  7.018166  0.004799045  0.000002757326  0.001601818  0.0008981582
0.95  7.01805  0.004800627  0.000002761601  0.00160103  0.0008989467
1  7.018011  0.004801166  0.000002763061  0.001600761  0.0008992158
distance  pH  tot(C(4))  tot(C(-4))  tot(S(6))  tot(S(-2))  at = 14200920
0.05  7.283848  0.003220111  2.011056e-7  0.00239004  0.0001099569
0.1  7.233869  0.003358347  3.365584e-7  0.002320986  0.0001790083
0.15  7.189031  0.003517265  5.048104e-7  0.002241607  0.0002583849
0.2  7.155218  0.003667027  6.783556e-7  0.00216681  0.0003331804
0.25  7.127158  0.003817308  8.697278e-7  0.002091762  0.0004082262
0.3  7.103506  0.003967469  0.000001080808  0.002016784  0.0004832025
0.35  7.083304  0.004117065  0.000001313634  0.001942099  0.0005578851
0.4  7.065815  0.004266073  0.000001570978  0.001867721  0.0006322613
0.45  7.050541  0.004414097  0.000001855174  0.001793848  0.0007061325
0.5  7.03712  0.004560558  0.000002168196  0.001720772  0.0007792072
0.55  7.025295  0.004704524  0.000002511  0.001648957  0.0008510201
0.6  7.014887  0.004844645  0.000002882736  0.00157908  0.0009208956
0.65  7.005775  0.00497912  0.000003279778  0.001512039  0.0009879354
0.7  6.997875  0.005105766  0.000003694805  0.001448921  0.001051052
0.75  6.991126  0.00522221  0.000004116349  0.001390908  0.001109064
0.8  6.985472  0.005326186  0.000004529272  0.001339125  0.001160846
0.85  6.980849  0.005415888  0.000004916483  0.001294465  0.001205504
0.9  6.977184  0.005490238  0.00000526146  0.001257461  0.001242507
0.95  6.974446  0.005547727  0.000005544466  0.001228858  0.00127111
1  6.972865  0.005581706  0.000005718862  0.001211954  0.001288013
distance  pH  tot(C(4))  tot(C(-4))  tot(S(6))  tot(S(-2))  at = 18934560
0.05  7.283848  0.003220111  2.011058e-7  0.002390039  0.000109957
0.1  7.233869  0.003358348  3.365595e-7  0.002320986  0.0001790088
0.15  7.18903  0.00351727  5.048152e-7  0.002241605  0.000258387
0.2  7.155215  0.003667043  6.783744e-7  0.002166802  0.0003331882
0.25  7.127149  0.003817357  8.697931e-7  0.002091738  0.0004082506
0.3  7.103486  0.00396761  0.000001081015  0.002016714  0.0004832725
0.35  7.083258  0.004117435  0.000001314239  0.001941915  0.0005580695
0.4  7.065716  0.004266973  0.000001572617  0.001867272  0.0006327108
0.45  7.050343  0.00441614  0.000001859313  0.001792829  0.0007071519
0.5  7.036746  0.004564886  0.000002177973  0.001718612  0.0007813668
0.55  7.024627  0.004713123  0.000002532679  0.001644669  0.0008553087
0.6  7.013756  0.004860706  0.000002927978  0.001571072  0.0009289037
0.65  7.003956  0.005007407  0.00000336883  0.00149794  0.001002035
0.7  6.995089  0.005152865  0.000003860422  0.001425453  0.001074519
0.75  6.98705  0.005296542  0.000004407791  0.001353886  0.001146085
0.8  6.979761  0.005437659  0.000005015144  0.001283629  0.00121634
0.85  6.973169  0.005575135  0.000005684707  0.001215223  0.001284744
0.9  6.967244  0.005707408  0.000006414264  0.001149449  0.001350517
0.95  6.962187  0.005827371  0.000007160988  0.001089839  0.001410126
1  6.958966  0.005907393  0.000007711058  0.001050101  0.001449863
distance  pH  tot(C(4))  tot(C(-4))  tot(S(6))  tot(S(-2))  at = 23668200
0.05  7.283848  0.003220111  2.011058e-7  0.002390039  0.000109957
0.1  7.233869  0.003358348  3.365595e-7  0.002320986  0.0001790089
0.15  7.18903  0.00351727  5.048153e-7  0.002241605  0.0002583871
0.2  7.155215  0.003667043  6.783747e-7  0.002166802  0.0003331883
0.25  7.127149  0.003817358  8.697945e-7  0.002091737  0.0004082511
0.3  7.103485  0.003967613  0.00000108102  0.002016712  0.000483274
0.35  7.083256  0.004117444  0.000001314254  0.00194191  0.0005580741
0.4  7.065713  0.004266998  0.000001572662  0.00186726  0.0006327231
0.45  7.050337  0.004416203  0.000001859441  0.001792798  0.0007071833
0.5  7.036733  0.004565038  0.000002178316  0.001718537  0.0007814424
0.55  7.0246  0.004713468  0.000002533553  0.001644496  0.000855481
0.6  7.013704  0.004861453  0.000002930096  0.0015707  0.0009292761
0.65  7.003859  0.005008942  0.00000337372  0.001497175  0.0010028
0.7  6.994914  0.005155868  0.000003871199  0.001423958  0.001076015
0.75  6.98675  0.00530214  0.000004430496  0.001351098  0.001148872
0.8  6.979267  0.005447622  0.000005060936  0.00127867  0.001221299
0.85  6.972388  0.005592084  0.000005773223  0.001206793  0.001293175
0.9  6.96606  0.005734896  0.000006577724  0.001135786  0.00136418
0.95  6.960516  0.005868536  0.00000743838  0.001069394  0.00143057
1  6.956915  0.005959831  0.000008096781  0.001024075  0.001475889
distance  pH  tot(C(4))  tot(C(-4))  tot(S(6))  tot(S(-2))  at = 28401840
0.05  7.283848  0.003220111  2.011058e-7  0.002390039  0.000109957
0.1  7.233869  0.003358348  3.365595e-7  0.002320986  0.0001790089
0.15  7.18903  0.00351727  5.048153e-7  0.002241605  0.0002583871
0.2  7.155215  0.003667043  6.783747e-7  0.002166802  0.0003331883
0.25  7.127149  0.003817358  8.697945e-7  0.002091737  0.0004082511
0.3  7.103485  0.003967613  0.00000108102  0.002016712  0.0004832741
0.35  7.083256  0.004117444  0.000001314254  0.00194191  0.0005580742
0.4  7.065713  0.004266999  0.000001572663  0.001867259  0.0006327234
0.45  7.050337  0.004416205  0.000001859444  0.001792797  0.0007071841
0.5  7.036733  0.004565042  0.000002178326  0.001718535  0.0007814446
0.55  7.024599  0.004713479  0.00000253358  0.001644491  0.0008554865
0.6  7.013702  0.004861479  0.00000293017  0.001570687  0.0009292892
0.65  7.003855  0.005009001  0.000003373911  0.001497145  0.001002829
0.7  6.994906  0.005155999  0.000003871669  0.001423892  0.00107608
0.75  6.986735  0.005302414  0.000004431611  0.001350962  0.001149009
0.8  6.97924  0.005448174  0.000005063484  0.001278395  0.001221574
0.85  6.972339  0.005593148  0.000005778827  0.001206263  0.001293704
0.9  6.965977  0.005736848  0.000006589497  0.001134816  0.00136515
0.95  6.960385  0.005871773  0.000007460685  0.001067787  0.001432178
1  6.956747  0.005964194  0.000008129833  0.00102191  0.001478054
distance  pH  tot(C(4))  tot(C(-4))  tot(S(6))  tot(S(-2))  at = 33135480
0.05  7.283848  0.003220111  2.011058e-7  0.002390039  0.000109957
0.1  7.233869  0.003358348  3.365595e-7  0.002320986  0.0001790089
0.15  7.18903  0.00351727  5.048153e-7  0.002241605  0.0002583871
0.2  7.155215  0.003667043  6.783747e-7  0.002166802  0.0003331883
0.25  7.127149  0.003817358  8.697945e-7  0.002091737  0.0004082511
0.3  7.103485  0.003967613  0.00000108102  0.002016712  0.0004832741
0.35  7.083256  0.004117444  0.000001314254  0.00194191  0.0005580742
0.4  7.065713  0.004266999  0.000001572663  0.001867259  0.0006327234
0.45  7.050337  0.004416205  0.000001859444  0.001792797  0.0007071841
0.5  7.036733  0.004565043  0.000002178326  0.001718535  0.0007814446
0.55  7.024599  0.00471348  0.000002533581  0.001644491  0.0008554866
0.6  7.013702  0.00486148  0.000002930173  0.001570686  0.0009292895
0.65  7.003855  0.005009003  0.000003373917  0.001497144  0.00100283
0.7  6.994906  0.005156003  0.000003871686  0.00142389  0.001076082
0.75  6.986735  0.005302425  0.000004431654  0.001350957  0.001149014
0.8  6.979239  0.005448197  0.000005063591  0.001278384  0.001221585
0.85  6.972337  0.005593197  0.000005779084  0.001206239  0.001293728
0.9  6.965972  0.005736945  0.000006590086  0.001134768  0.001365198
0.95  6.960378  0.005871946  0.00000746188  0.001067701  0.001432264
1  6.956738  0.005964435  0.000008131669  0.00102179  0.001478174
distance  pH  tot(C(4))  tot(C(-4))  tot(S(6))  tot(S(-2))  at = 37869120
0.05  7.283848  0.003220111  2.011058e-7  0.002390039  0.000109957
0.1  7.233869  0.003358348  3.365595e-7  0.002320986  0.0001790089
0.15  7.18903  0.00351727  5.048153e-7  0.002241605  0.0002583871
0.2  7.155215  0.003667043  6.783747e-7  0.002166802  0.0003331883
0.25  7.127149  0.003817358  8.697945e-7  0.002091737  0.0004082511
0.3  7.103485  0.003967613  0.00000108102  0.002016712  0.0004832741
0.35  7.083256  0.004117444  0.000001314254  0.00194191  0.0005580742
0.4  7.065713  0.004266999  0.000001572663  0.001867259  0.0006327234
0.45  7.050337  0.004416205  0.000001859444  0.001792797  0.0007071841
0.5  7.036733  0.004565043  0.000002178326  0.001718535  0.0007814446
0.55  7.024599  0.00471348  0.000002533581  0.001644491  0.0008554866
0.6  7.013702  0.00486148  0.000002930173  0.001570686  0.0009292896
0.65  7.003855  0.005009003  0.000003373917  0.001497144  0.00100283
0.7  6.994906  0.005156003  0.000003871686  0.00142389  0.001076082
0.75  6.986735  0.005302425  0.000004431655  0.001350956  0.001149014
0.8  6.979239  0.005448198  0.000005063595  0.001278383  0.001221586
0.85  6.972336  0.005593199  0.000005779094  0.001206238  0.001293729
0.9  6.965972  0.005736949  0.00000659011  0.001134766  0.0013652
0.95  6.960378  0.005871954  0.00000746193  0.001067697  0.001432267
1  6.956737  0.005964446  0.000008131748  0.001021784  0.001478179
distance  pH  tot(C(4))  tot(C(-4))  tot(S(6))  tot(S(-2))  at = 42602760
0.05  7.283848  0.003220111  2.011058e-7  0.002390039  0.000109957
0.1  7.233869  0.003358348  3.365595e-7  0.002320986  0.0001790089
0.15  7.18903  0.00351727  5.048153e-7  0.002241605  0.0002583871
0.2  7.155215  0.003667043  6.783747e-7  0.002166802  0.0003331883
0.25  7.127149  0.003817358  8.697945e-7  0.002091737  0.0004082511
0.3  7.103485  0.003967613  0.00000108102  0.002016712  0.0004832741
0.35  7.083256  0.004117444  0.000001314254  0.00194191  0.0005580742
0.4  7.065713  0.004266999  0.000001572663  0.001867259  0.0006327234
0.45  7.050337  0.004416205  0.000001859444  0.001792797  0.0007071841
0.5  7.036733  0.004565043  0.000002178326  0.001718535  0.0007814446
0.55  7.024599  0.00471348  0.000002533581  0.001644491  0.0008554866
0.6  7.013702  0.00486148  0.000002930173  0.001570686  0.0009292896
0.65  7.003855  0.005009003  0.000003373917  0.001497144  0.00100283
0.7  6.994906  0.005156003  0.000003871686  0.00142389  0.001076082
0.75  6.986735  0.005302425  0.000004431655  0.001350956  0.001149014
0.8  6.979239  0.005448198  0.000005063595  0.001278383  0.001221586
0.85  6.972336  0.005593199  0.000005779094  0.001206238  0.001293729
0.9  6.965972  0.005736949  0.000006590111  0.001134766  0.0013652
0.95  6.960378  0.005871954  0.000007461932  0.001067697  0.001432267
1  6.956737  0.005964446  0.000008131751  0.001021784  0.001478179
distance  pH  tot(C(4))  tot(C(-4))  tot(S(6))  tot(S(-2))  at = 47336400
0.05  7.283848  0.003220111  2.011058e-7  0.002390039  0.000109957
0.1  7.233869  0.003358348  3.365595e-7  0.002320986  0.0001790089
0.15  7.18903  0.00351727  5.048153e-7  0.002241605  0.0002583871
0.2  7.155215  0.003667043  6.783747e-7  0.002166802  0.0003331883
0.25  7.127149  0.003817358  8.697945e-7  0.002091737  0.0004082511
0.3  7.103485  0.003967613  0.00000108102  0.002016712  0.0004832741
0.35  7.083256  0.004117444  0.000001314254  0.00194191  0.0005580742
0.4  7.065713  0.004266999  0.000001572663  0.001867259  0.0006327234
0.45  7.050337  0.004416205  0.000001859444  0.001792797  0.0007071841
0.5  7.036733  0.004565043  0.000002178326  0.001718535  0.0007814446
0.55  7.024599  0.00471348  0.000002533581  0.001644491  0.0008554866
0.6  7.013702  0.00486148  0.000002930173  0.001570686  0.0009292896
0.65  7.003855  0.005009003  0.000003373917  0.001497144  0.00100283
0.7  6.994906  0.005156003  0.000003871686  0.00142389  0.001076082
0.75  6.986735  0.005302425  0.000004431655  0.001350956  0.001149014
0.8  6.979239  0.005448198  0.000005063595  0.001278383  0.001221586
0.85  6.972336  0.005593199  0.000005779094  0.001206238  0.001293729
0.9  6.965972  0.005736949  0.000006590111  0.001134766  0.0013652
0.95  6.960378  0.005871954  0.000007461932  0.001067697  0.001432267
1  6.956737  0.005964446  0.000008131751  0.001021784  0.001478179
''',
    view={'tab': 'profile', 'timeIn': 'pv', 'profile': {'species': 'tot(S(-2))', 'times': '0.3, 0.6, 1.2, 3', 'log': False}},
))


# ---------------------------------------------------------------------------
# What matters, by sensitivity indices, and a Durov diagram: each opens, once
# run, on the view that shows it.
# ---------------------------------------------------------------------------
_after('salinitypca', dict(
    id='freshening',
    group='What the water is made of',
    label='Fresh water through a salty aquifer: a Durov diagram',
    text='''# Fresh water rinses an aquifer that has held brackish water.
#
# The grains hold sodium and magnesium from the brackish water. They give up
# first the one and then the other for the calcium of the fresh water. The
# calcite dissolves meanwhile, to make up for the calcium that goes. So the
# water that comes out is in turn one of sodium and chloride, of sodium and
# bicarbonate with a pH near 9, of magnesium and bicarbonate, and of calcium
# and bicarbonate.
#
# <DATA> has waters measured at the outlet. The constants are those of
# phreeqc.dat. The waters and the measurements are made up. D stands for the
# spreading in the flow.
<SETTINGS>
MODE = transport
CELLS = 20
LENGTH = 0.2
VELOCITY = 1e-5
DIFFUSION = 1
ADVECTION = 1
LEFT = robin
RIGHT = free
ACTIVITY = davies
EQUILIBRATE = always
TEND = 6e5

<SPECIES>
Ca+2      1e-3     D=1e-7  left=2.5e-3
Mg+2      5.3e-3   D=1e-7  left=5e-4
Na+       4.9e-2   D=1e-7  left=6e-4
K+        1e-3     D=1e-7  left=1e-4
Cl-       5.5e-2   D=1e-7  left=7e-4
SO4-2     2.8e-3   D=1e-7  left=3e-4
HCO3-     2e-3     D=1e-7  left=5.4e-3
CO3-2     1e-5     D=1e-7  left=1e-5
CO2       1e-4     D=1e-7  left=5e-4
CaHCO3+   0        D=1e-7
CaCO3     0        D=1e-7
MgHCO3+   0        D=1e-7
CaSO4     0        D=1e-7
MgSO4     0        D=1e-7
NaSO4-    0        D=1e-7
NaHCO3    0        D=1e-7
H+        3e-8     D=1e-7  left=1e-7
OH-       3e-7     D=1e-7  left=1e-7
Calcite   0.05     mineral
X-        exchanger 6e-2
NaX       exchange
CaX2      exchange
MgX2      exchange
KX        exchange

<EQUILIBRIUM>
H2O <=> H+ + OH-, logK = -14
CO3-2 + H+ <=> HCO3-, logK = 10.329
CO3-2 + 2 H+ <=> CO2 + H2O, logK = 16.681
Ca+2 + HCO3- <=> CaHCO3+, logK = 1.106
Ca+2 + CO3-2 <=> CaCO3, logK = 3.224
Mg+2 + HCO3- <=> MgHCO3+, logK = 1.07
Ca+2 + SO4-2 <=> CaSO4, logK = 2.25
Mg+2 + SO4-2 <=> MgSO4, logK = 2.37
Na+ + SO4-2 <=> NaSO4-, logK = 0.7
Na+ + HCO3- <=> NaHCO3, logK = -0.25
Calcite <=> Ca+2 + CO3-2, logK = -8.48
Na+ + X- <=> NaX, logK = 0
Ca+2 + 2 X- <=> CaX2, logK = 0.8
Mg+2 + 2 X- <=> MgX2, logK = 0.6
K+ + X- <=> KX, logK = 0.7

<DATA>
time   tot(Ca)  tot(Mg)  tot(Na)  K+       Cl-      tot(S)   alk(CO3)  cell = 19
1e4    1.0e-3   5.5e-3   5.0e-2   1.0e-3   5.6e-2   2.7e-3   2.1e-3
4.5e4  7e-5     1.6e-4   8.4e-3   2.0e-4   1.0e-3   3.1e-4   7.0e-3
1e5    5.6e-4   2.5e-3   1.0e-3   2.4e-4   7.5e-4   3.0e-4   5.9e-3
4e5    2.3e-3   5.2e-4   6.5e-4   1.0e-4   7.0e-4   3.0e-4   5.4e-3
''',
    view={'tab': 'composition', 'comp': {'view': 'durov', 'along': 'time', 'cell': 19, 'logT': False},
          'picked': ['tot(Ca)', 'tot(Mg)', 'tot(Na)', 'Cl-'], 'cell': 19, 'logT': False, 'logY': True, 'unit': 'mg'},
))

_after('frontuncertainty', dict(
    id='nuclideindices',
    group='Fitting and uncertainty',
    label='A decaying nuclide: what matters, by sensitivity indices',
    text='''# How much of a nuclide gets through ten metres of rock, and which of four
# uncertain numbers decides it?
#
# It halves in 30 years. The four are how strongly the rock holds it back (Rf),
# the speed of the water, how much it spreads in the flow, and how much flows
# in. Uncertainty draws them three hundred times and works out how much of the
# spread in the answer each accounts for. The dummy is a number that is drawn
# and never used: what matters no more than it does not matter.
#
# By the end nothing changes any more, and the exact answer is known: Wehner
# and Wilhelm's, from 1956. From it the shares are 0.71, 0.23, 0.01 and 0.004,
# and the page's own agree with them. Everything is per year. The numbers are
# made up.

<SETTINGS>
MODE = transport
CELLS = 50
LENGTH = 10
TIME_UNIT = year
VELOCITY = 1
ADVECTION = 1
ADVECTION_SCHEME = limited
DIFFUSION = 1
PECLET = 10
LEFT = robin
RIGHT = free
TEND = 1000

<SPECIES>
Nuclide  0  left=1  R=Rf      # held back by its retardation factor

<PARAMETERS>
Rf  all  10

<REACTIONS>
# ln 2 / 30 a, in the water and on the rock alike.
Nuclide => , k = 0.023104906, on = inventory
''',
    view={'tab': 'uncertainty', 'unc': {'rows': [{'what': 'parameter:Rf', 'family': 'lognormal', 'a': '10', 'b': '2', 'c': ''},
                                                {'what': 'setting:VELOCITY', 'family': 'lognormal', 'a': '1', 'b': '1.5', 'c': ''},
                                                {'what': 'setting:PECLET', 'family': 'lognormal', 'a': '10', 'b': '2', 'c': ''},
                                                {'what': 'left:Nuclide', 'family': 'uniform', 'a': '0.9', 'b': '1.1', 'c': ''}],
                                       'n': '300', 'scheme': 'lhs', 'seed': '1', 'cell': 49, 'show': 'indices', 'key': 'Nuclide',
                                       'of': 'end', 'logT': True, 'logY': False},
          'go': True},
))


_after('pourbaix', dict(
    id='redoxladder',
    group='Equilibrium diagrams',
    label="A groundwater's redox ladder at pH 7",
    text='''# In what order a groundwater without oxygen uses up what it has.
#
# Each rung of the ladder is a pair of forms of one element, such as sulfate
# and sulfide. It stands at the pe where there is as much of the one as of the
# other. What is higher up gives way first: nitrate becomes nitrogen near pe
# 12, iron(3) becomes iron(2) near 4.5, and sulfate and carbonate give way
# below -3.5.
#
# Diagrams holds the water at pH 7 and at one pe after another. The water itself
# is at pe 4: its nitrate has become nitrogen, and its sulfate is untouched.
# The constants are those of phreeqc.dat. The water is made up.

<SETTINGS>
MODE = batch
TEND = 1
ACTIVITY = davies
EQUILIBRATE = always

<SPECIES>
H+        2e-7
OH-       5e-8
e-        electron  pe=4
Na+       2e-3
Ca+2      1.5e-3
Cl-       1e-3
NO3-      0
NO2-      0
N2        1e-4
NH4+      0
NH3       0
SO4-2     1e-3
HSO4-     0
HS-       0
H2S       0
CO3-2     0
HCO3-     2e-3
CO2       1e-3
CH4       0
CaHCO3+   0
CaSO4     0
Fe+2      1e-5
FeOH+     0
Fe+3      0
FeOH+2    0
Fe(OH)2+  0
Fe(OH)3   0
Fe(OH)4-  0

<EQUILIBRIUM>
H2O <=> H+ + OH-,                       logK = -14
NO3- + 2 H+ + 2 e- <=> NO2- + H2O,      logK = 28.57
2 NO3- + 12 H+ + 10 e- <=> N2 + 6 H2O,  logK = 207.08
NO3- + 10 H+ + 8 e- <=> NH4+ + 3 H2O,   logK = 119.077
NH4+ <=> NH3 + H+,                      logK = -9.252
SO4-2 + H+ <=> HSO4-,                   logK = 1.988
SO4-2 + 9 H+ + 8 e- <=> HS- + 4 H2O,    logK = 33.65
HS- + H+ <=> H2S,                       logK = 6.994
CO3-2 + H+ <=> HCO3-,                   logK = 10.329
CO3-2 + 2 H+ <=> CO2 + H2O,             logK = 16.681
CO3-2 + 10 H+ + 8 e- <=> CH4 + 3 H2O,   logK = 41.071
Ca+2 + CO3-2 + H+ <=> CaHCO3+,          logK = 10.91
Ca+2 + SO4-2 <=> CaSO4,                 logK = 2.25
Fe+2 + H2O <=> FeOH+ + H+,              logK = -9.5
Fe+2 <=> Fe+3 + e-,                     logK = -13.02
Fe+3 + H2O <=> FeOH+2 + H+,             logK = -2.19
Fe+3 + 2 H2O <=> Fe(OH)2+ + 2 H+,       logK = -5.67
Fe+3 + 3 H2O <=> Fe(OH)3 + 3 H+,        logK = -12.56
Fe+3 + 4 H2O <=> Fe(OH)4- + 4 H+,       logK = -21.6
''',
    view={'tab': 'diagram', 'go': True, 'dg': {'cell': 0, 'at': 'start', 'x': {'kind': 'pe', 'sp': '', 'from': '-8', 'to': '15', 'n': '231'},
                                               'y': {'kind': 'pHheld', 'sp': '', 'from': '7', 'to': '', 'n': '41'}, 'show': 'ladder',
                                               'el': '', 'in': 'water', 'q': 'pH'}},
))


_after('carbonate', dict(
    id='redoxzones',
    group='Chemistry',
    label="Redox zones: organic carbon through a groundwater's oxidants",
    text='''# What a groundwater turns to when its oxygen is gone.
#
# Organic matter, CH2O, is broken down at a steady rate, a hundredth of a
# millimole a day. That sets electrons free, and something has to take them.
# One store after another gives out: the oxygen, the nitrate (which becomes
# nitrogen), the manganese of pyrolusite, the iron of ferrihydrite, and the
# sulfate (which becomes sulfide). In the end the carbon takes them itself and
# becomes methane. Iron and sulfide that meet fall out as FeS.
#
# The order is not written in. It follows from the constants, which are those
# of phreeqc.dat. The water is made up. The nitrogen gas takes no further part,
# as in the ground, so no ammonium is made.
#
# tot(N(5)) is all the nitrogen in the form that nitrate has, as PHREEQC
# writes it.

<SETTINGS>
MODE = batch
TIME_UNIT = day
TEND = 160
MAX_STEP = 1          # a day at most, so that the chart draws each zone's turn
ACTIVITY = davies
EQUILIBRATE = always

<SPECIES>
H+           2.2e-7
OH-          4.5e-8
e-           electron
Na+          1.5e-3
K+           5e-5
Ca+2         6e-4
Mg+2         2e-4
Cl-          6e-4
O2           2.5e-4
NO3-         1.5e-4
NO2-         0
N2           0
SO4-2        3e-4
HSO4-        0
HS-          0
H2S          0
CO3-2        0
HCO3-        1.8e-3
CO2          1e-3
CH4          0
Fe+2         0
FeOH+        0
Fe+3         0
FeOH+2       0
Fe(OH)2+     0
Fe(OH)3      0
Fe(OH)4-     0
Mn+2         0
Pyrolusite   1e-4   mineral
Ferrihydrite 2e-4   mineral
FeS_ppt      0      mineral

<EQUILIBRIUM>
H2O <=> H+ + OH-,                       logK = -14
2 H2O <=> O2 + 4 H+ + 4 e-,             logK = -86.08
NO3- + 2 H+ + 2 e- <=> NO2- + H2O,      logK = 28.57
2 NO3- + 12 H+ + 10 e- <=> N2 + 6 H2O,  logK = 207.08
SO4-2 + H+ <=> HSO4-,                   logK = 1.988
SO4-2 + 9 H+ + 8 e- <=> HS- + 4 H2O,    logK = 33.65
HS- + H+ <=> H2S,                       logK = 6.994
CO3-2 + H+ <=> HCO3-,                   logK = 10.329
CO3-2 + 2 H+ <=> CO2 + H2O,             logK = 16.681
CO3-2 + 10 H+ + 8 e- <=> CH4 + 3 H2O,   logK = 41.071
Fe+2 + H2O <=> FeOH+ + H+,              logK = -9.5
Fe+2 <=> Fe+3 + e-,                     logK = -13.02
Fe+3 + H2O <=> FeOH+2 + H+,             logK = -2.19
Fe+3 + 2 H2O <=> Fe(OH)2+ + 2 H+,       logK = -5.67
Fe+3 + 3 H2O <=> Fe(OH)3 + 3 H+,        logK = -12.56
Fe+3 + 4 H2O <=> Fe(OH)4- + 4 H+,       logK = -21.6
Pyrolusite + 4 H+ + 2 e- <=> Mn+2 + 2 H2O,     logK = 41.38
Ferrihydrite + 3 H+ <=> Fe+3 + 3 H2O,          logK = 4.891
FeS_ppt + H+ <=> Fe+2 + HS-,                   logK = -3.915

<REACTIONS>
# CH2O, as it is oxidised: CO3-2 + 6 H+ + 4 e-, less 2 H2O. Its electrons go
# to whatever in the water takes them, as the couples have it.
=> CO3-2 + 6 H+ + 4 e-, k = 1e-5
''',
    view={'tab': 'time', 'picked': ['O2', 'tot(N(5))', 'Mn+2', 'tot(Fe(2))', 'tot(S(6))', 'tot(S(-2))', 'tot(C(-4))'], 'cell': 0,
          'logT': False, 'logY': False},
))


_after('redoxladder', dict(
    id='redoxcouples',
    group='Equilibrium diagrams',
    label="The same groundwater's couples across pH: a pe–pH diagram",
    text=_retitled(_text('redoxladder'), '''# The rungs of "A groundwater's redox ladder at pH 7", at every pH from 4 to 10.
#
# Each line is a pair of forms of one element, and stands where there is as
# much of the one as of the other. The water itself is marked. The constants
# are those of phreeqc.dat. The water is made up.'''),
    view={'tab': 'diagram', 'go': True, 'dg': {'cell': 0, 'at': 'start', 'x': {'kind': 'pH', 'sp': '', 'from': '4', 'to': '10', 'n': '61'},
                                               'y': {'kind': 'pe', 'sp': '', 'from': '-10', 'to': '17', 'n': '55'}, 'show': 'couples',
                                               'el': '', 'in': 'water', 'q': 'pH'}},
))


_after('redoxzones', dict(
    id='redoxplume',
    group='Chemistry',
    label="Redox zones along a plume: leachate into an oxic aquifer",
    text='''# Water from a landfill seeps into an aquifer, and zones form along its way.
#
# The water is full of organic matter, CH2O, which is broken down as it goes.
# The ground holds pyrolusite (manganese), ferrihydrite (iron) and calcite.
# Nearest the inlet the sulfate is used up, its sulfide falling out with iron
# as FeS, and then methane is made. Further out comes iron, some of which
# falls out again as siderite, then manganese, then nitrate, and ahead of them
# all the water that still has its oxygen. Each zone moves on as what it lives
# on gives out.
#
# The times are in days, and the speed in metres a day. The constants are
# those of phreeqc.dat. The waters and the ground are made up.

<SETTINGS>
MODE = transport
CELLS = 30
LENGTH = 30
VELOCITY = 0.5
TIME_UNIT = day
ADVECTION = 1
ADVECTION_SCHEME = limited
DIFFUSION = 1
PECLET = 100
LEFT = robin
RIGHT = free
TEND = 40
ACTIVITY = davies
EQUILIBRATE = always

<SPECIES>
H+           2.2e-7   left=2e-7
OH-          4.5e-8   left=5e-8
e-           electron
Na+          1.5e-3   left=9.5e-3
K+           5e-5     left=5e-5
Ca+2         6e-4     left=1e-3
Mg+2         2e-4     left=2e-4
Cl-          6e-4     left=3e-3
O2           2.5e-4   left=0
NO3-         1.5e-4   left=0
NO2-         0
N2           0
SO4-2        3e-4     left=2e-4
HSO4-        0
HS-          0
H2S          0
CO3-2        0
HCO3-        1.8e-3   left=1e-2
CO2          1e-3     left=5e-3
CH4          0
CaHCO3+      0
CaCO3        0
CH2O         0        left=3e-3     # the leachate's organic carbon
Fe+2         0
FeOH+        0
Fe+3         0
FeOH+2       0
Fe(OH)2+     0
Fe(OH)3      0
Fe(OH)4-     0
Mn+2         0
Pyrolusite   5e-4     mineral
Ferrihydrite 5e-3     mineral
Calcite      5e-3     mineral
FeS_ppt      0        mineral
Siderite     0        mineral

<EQUILIBRIUM>
H2O <=> H+ + OH-,                       logK = -14
2 H2O <=> O2 + 4 H+ + 4 e-,             logK = -86.08
NO3- + 2 H+ + 2 e- <=> NO2- + H2O,      logK = 28.57
2 NO3- + 12 H+ + 10 e- <=> N2 + 6 H2O,  logK = 207.08
SO4-2 + H+ <=> HSO4-,                   logK = 1.988
SO4-2 + 9 H+ + 8 e- <=> HS- + 4 H2O,    logK = 33.65
HS- + H+ <=> H2S,                       logK = 6.994
CO3-2 + H+ <=> HCO3-,                   logK = 10.329
CO3-2 + 2 H+ <=> CO2 + H2O,             logK = 16.681
CO3-2 + 10 H+ + 8 e- <=> CH4 + 3 H2O,   logK = 41.071
Ca+2 + CO3-2 + H+ <=> CaHCO3+,          logK = 10.91
Ca+2 + CO3-2 <=> CaCO3,                 logK = 3.224
Fe+2 + H2O <=> FeOH+ + H+,              logK = -9.5
Fe+2 <=> Fe+3 + e-,                     logK = -13.02
Fe+3 + H2O <=> FeOH+2 + H+,             logK = -2.19
Fe+3 + 2 H2O <=> Fe(OH)2+ + 2 H+,       logK = -5.67
Fe+3 + 3 H2O <=> Fe(OH)3 + 3 H+,        logK = -12.56
Fe+3 + 4 H2O <=> Fe(OH)4- + 4 H+,       logK = -21.6
Pyrolusite + 4 H+ + 2 e- <=> Mn+2 + 2 H2O,     logK = 41.38
Ferrihydrite + 3 H+ <=> Fe+3 + 3 H2O,          logK = 4.891
Calcite <=> Ca+2 + CO3-2,                      logK = -8.48
FeS_ppt + H+ <=> Fe+2 + HS-,                   logK = -3.915
Siderite <=> Fe+2 + CO3-2,                     logK = -10.89

<PARAMETERS>
kdoc  all  0.05      # a day: a twentieth of the organic carbon oxidised each day

<REACTIONS>
# CH2O, as it is oxidised: CO3-2 + 6 H+ + 4 e-, less 2 H2O. Its electrons go
# to whatever in the water takes them, as the couples have it.
CH2O => CO3-2 + 6 H+ + 4 e-, r = kdoc*[CH2O]
''',
    view={'tab': 'gradient', 'grad': {'species': 'pe', 'view': 'contour', 'logT': False},
          'profile': {'species': '*ticked', 'times': '', 'log': True, 'from': '1e-10'},
          'picked': ['pe', 'O2', 'tot(N(5))', 'Mn+2', 'Ferrihydrite', 'Siderite', 'tot(S(6))', 'tot(C(-4))', 'tot(C(0))'],
          'logT': False, 'logY': True, 'yFrom': '1e-10'},
))


_after('calcitefit', dict(
    id='zincfit',
    group='Fitting and uncertainty',
    label='Zinc on ferrihydrite: its sorption edges and isotherm fitted',
    text=_retitled(_text('sorptionedge'), '''# How strongly does zinc bind to rust?
#
# The rust has a few strong places for it, Hfo_s, and many weak ones, Hfo_w,
# and each kind has a constant. Fit moves the two until the curves go through
# what was measured. There are three tables under <DATA>:
#   the share of the zinc on the rust at eight pHs;
#   the same with a hundred times as much zinc, which fills the strong places
#   and so tells of the weak ones;
#   at pH 6.5, with eight amounts of zinc. sys(Zn) is all the zinc there is.
# sd(Zn_sorbed) is how far off each measurement may be, and counts for how much
# it weighs.
#
# The constants to begin with are those of phreeqc.dat, after Dzombak and Morel.
# The charge of the surface is left out. The measurements are made up.''') + '''
<OUTPUT>
Zn_sorbed = 100 * ([Hfo_sOZn+] + [Hfo_wOZn+]) / ([Zn+2] + [ZnOH+] + [Zn(OH)2] + [ZnCl+] + [Hfo_sOZn+] + [Hfo_wOZn+]),  unit = %

<DATA>
pH    Zn_sorbed   sd(Zn_sorbed)
4.5   0.5         1
5.0   2.7         1
5.5   17.3        1
6.0   36.1        1
6.5   72.0        1
7.0   93.4        1
7.5   99.1        1
8.0   99.5        1

pH    Zn_sorbed   sd(Zn_sorbed)   Zn+2 = 1e-4
4.5   0.6         1
5.0   1.1         1
5.5   4.7         1
6.0   13.4        1
6.5   47.1        1
7.0   75.2        1
7.5   90.6        1
8.0   95.0        1

sys(Zn)   Zn_sorbed   sd(Zn_sorbed)   pH = 6.5
1e-7      97.3        1
3e-7      95.7        1
1e-6      96.5        1
3e-6      93.4        1
1e-5      78.9        1
3e-5      63.9        1
1e-4      55.0        1
3e-4      38.5        1
''',
    view={'tab': 'fit', 'fit': {'params': [{'what': 'logK:Hfo_sOH + Zn+2 <=> Hfo_sOZn+ + H+', 'start': '0.99'},
                                           {'what': 'logK:Hfo_wOH + Zn+2 <=> Hfo_wOZn+ + H+', 'start': '-1.99'}], 'off': []}, 'go': True},
))


_after('pourbaix', dict(
    id='pourbaixsolids',
    group='Equilibrium diagrams',
    label='Iron and carbonate: an Eh–pH diagram with hematite and siderite',
    text='''\
# A map of iron with two minerals on it.
#
# There is little iron, 1e-6 mol/kgw, as in the maps of textbooks, and some
# carbonate. Where hematite or siderite can form, the one that lasts has the
# field; elsewhere it is the form in the water that has most of the iron. The
# constants are those of phreeqc.dat, at 25 C.
<SETTINGS>
MODE = batch
TEND = 1
ACTIVITY = davies
EQUILIBRATE = always

<SPECIES>
H+           1e-7
OH-          1e-7
e-           electron  pe=4
Na+          1e-3
Cl-          1e-3
CO2          1e-4
HCO3-        1e-3
CO3-2        1e-6
Fe+2         1e-6
Fe+3         0
FeOH+        0
Fe(OH)2      0
Fe(OH)3-     0
FeOH+2       0
Fe(OH)2+     0
Fe(OH)3      0
Fe(OH)4-     0
FeCO3        0
FeHCO3+      0

<EQUILIBRIUM>
 <=> H+ + OH-,                         logK = -14
CO2 + H2O <=> H+ + HCO3-,              logK = -6.352
HCO3- <=> H+ + CO3-2,                  logK = -10.329
Fe+2 <=> Fe+3 + e-,                    logK = -13.02
Fe+2 + H2O <=> FeOH+ + H+,             logK = -9.5
Fe+2 + 2 H2O <=> Fe(OH)2 + 2 H+,       logK = -20.57
Fe+2 + 3 H2O <=> Fe(OH)3- + 3 H+,      logK = -31
Fe+3 + H2O <=> FeOH+2 + H+,            logK = -2.19
Fe+3 + 2 H2O <=> Fe(OH)2+ + 2 H+,      logK = -5.67
Fe+3 + 3 H2O <=> Fe(OH)3 + 3 H+,       logK = -12.56
Fe+3 + 4 H2O <=> Fe(OH)4- + 4 H+,      logK = -21.6
Fe+2 + CO3-2 <=> FeCO3,                logK = 4.38
Fe+2 + HCO3- <=> FeHCO3+,              logK = 2

<PHASES>
Hematite + 6 H+ <=> 2 Fe+3 + 3 H2O,    logK = -4.008
Siderite <=> Fe+2 + CO3-2,             logK = -10.89
''',
    view={'tab': 'diagram', 'go': True, 'dg': {'cell': 0, 'at': 'start', 'x': {'kind': 'pH', 'sp': '', 'from': '0', 'to': '14', 'n': '141'},
                                               'y': {'kind': 'Eh', 'sp': '', 'from': '-0.8', 'to': '1.2', 'n': '81'}, 'show': 'mixed',
                                               'el': 'Fe', 'in': 'water', 'q': 'pH'}},
))


# What each example's card in the gallery says under its picture: one sentence or two of plain words on what is seen, for a
# reader who has not met the terms the longer account under the picker (`about`) goes by.
CARDS = {
    'ab': 'A turns into B, and B into C. Three curves from a page of text: the place to start.',
    'mm': 'A reaction that cannot go faster however much there is to work on, its rate law written out by hand.',
    'robertson': 'Three reactions, the fastest nearly a billion times the slowest: the classic test of a solver.',
    'brusselator': 'Two substances that never settle: they rise and fall for ever, like a chemical clock.',
    'carbonate': 'Carbon dioxide in water: how much stays CO₂, how much is bicarbonate or carbonate, and the pH that makes.',
    'redoxzones': 'Organic matter uses up a groundwater’s oxygen, then its nitrate, then goes on to manganese and iron.',
    'redoxplume': 'Leachate seeps into an aquifer: zones form one after another and move downstream.',
    'tracer': 'Something dissolved, carried down a column by the water and spreading as it goes.',
    'danckwerts': 'A column that balances to the last digit: what flows in, less what flows out, is what is inside.',
    'retarded': 'Two fronts. One travels with the water; the other clings to the rock and moves at a quarter of its speed.',
    'doseprofile': 'Radiation that fades within a hair’s breadth of a surface, and what it makes at each depth.',
    'barrier': 'Clay, backfill and rock round a canister. One substance is through the clay in a hundred years; the other clings to it.',
    'grain': 'Oxygen soaks into a grain that uses it up, and little of it gets to the middle. The circles are the exact answer.',
    'matrixtracer': 'A tracer runs along a crack; the rock beside it soaks it up and holds it back.',
    'rockdiffusion': 'A tracer creeps half a metre into solid rock over four years. The circles are the exact answer.',
    'farfield': 'Two substances on their way through rock, one passing freely and one held back, set up as Kompartment does it.',
    'releasehistory': 'A leak that changes over the ages, sent through the rock: iodine comes through, caesium hardly.',
    'u238chain': 'Uranium-238 and five that it decays into, moving along a crack and soaking into the rock.',
    'calciterate': 'Calcite dissolves slowly: the pH, the calcium, how near the water is to having had enough, and what was measured.',
    'acidcolumn': 'Acid water eats its way through a column of calcite, its front a line moving steadily down.',
    'salinisation': 'Salt water pushes into a fresh aquifer: its path from fresh to salty, drawn on a Piper diagram.',
    'sodicwater': 'Is this well water fit for irrigation? The soil keeps it so at first, until it can hold no more sodium.',
    'salinitypca': 'The same salt water with its whole chemistry boiled down to two numbers, its principal components.',
    'freshening': 'Fresh water rinses a salty aquifer and passes through four kinds of water on the way, on a Durov diagram.',
    'bjerrum': 'The form carbon takes in water at each pH: CO₂ in acid, bicarbonate in the middle, carbonate in base.',
    'pourbaix': 'A map of iron: the form it takes at each pH and each voltage. The Eh–pH, or Pourbaix, diagram.',
    'pourbaixsolids': 'The map of iron again, with two minerals on it: hematite and siderite.',
    'redoxladder': 'The order in which a groundwater’s oxidants are used up at pH 7: nitrate first, sulfate and carbonate last.',
    'redoxcouples': 'The same order at every pH from 4 to 10, each step a line.',
    'stability': 'Calcite, gypsum or neither: which would form, by how much carbonate and sulfate the water holds.',
    'silicates': 'Feldspar, mica, clay or gibbsite: which lasts, by the water’s silica and its potassium over acid.',
    'gibbsite': 'How much aluminium water can hold: least near pH 6.4, more in acid and more in base.',
    'sorptionedge': 'Zinc and rust: dissolved in acid water, stuck to the rust above about pH 6.',
    'exchangesweep': 'One column run four times, with more and more room for the calcium to be held: it comes out later each time.',
    'ratesweep': 'Forty-five runs on one map. What limits the calcium: how fast calcite dissolves, or how much CO₂ there is?',
    'calcitefit': 'Two numbers found from measurements: the page moves them until its curves go through the points.',
    'zincfit': 'How strongly zinc binds to rust, found by fitting the curves to three sets of measurements.',
    'frontuncertainty': 'A hundred runs with two uncertain numbers: how early, or how late, the front may come.',
    'nuclideindices': 'Four uncertain numbers: which of them matters most? Three hundred runs give the answer.',
    'inversecolumn': 'Worked out backwards: how much calcite and gypsum must have dissolved to give this water.',
    'besidecolumn': 'Fresh water through a salty column: this page’s curves with PHREEQC’s own points on them.',
    'exchangebeside': 'Sodium, potassium, then magnesium and calcium leave a column in turn, PHREEQC’s points on the curves.',
    'sulphidebeside': 'Bacteria turn sulfate into sulfide along a column, PHREEQC’s points on the curves.',
    'ironoxygen': 'Oxygen meets water with iron in it: rust forms, and the exchanger’s iron holds the front back.',
}


# What an example shows, in words for somebody who has not met it before; what to try in it, each with what comes of it; and the
# place in the Help that explains it. The numbers are worked out by the page itself. No jargon here: what something is called is
# in the text of the model and in the Help.
WORDS = {
    'ab': dict(
        about=('A turns into B, and B into C, in one stirred glass. B rises while it is made faster than it is used up, and then falls. The three '
               'always add up to 1.'),
        tries=[('Write k = 2 for the second reaction. B is then used up almost as fast as it is made, and never gets above 0.16.')],
        read='help-first'),
    'mm': dict(
        about=('An enzyme turns S into P. While there is plenty of S it works as fast as it can, and S falls in a nearly straight line. When little '
               'is left it goes slower and slower. The rate is written out on the line of the reaction, with its two constants.'),
        tries=[('Write km = 1.0E-5. The line is then straight almost to the end, and S is gone after about 100 seconds.')],
        read='help-reactions-law'),
    'robertson': dict(
        about=('Three reactions, the fastest nearly a billion times as fast as the slowest. A method that is not made for such a thing takes for '
               'ever, so solvers are measured against it. A, B and C always add up to 1. At t = 0.4 the published answer is 0.9851721, 3.3864e-5 '
               'and 0.0147939, and the page gives the same to seven figures.'),
        tries=[],
        read='help-solver'),
    'brusselator': dict(
        about=('Two substances that never come to rest. Y builds up slowly, turns into X all at once, and it begins again, like a clock. A and B '
               'are held fixed, as if there were no end to them.'),
        tries=[('Write 1.5 for B in place of 3.0. The swings die out, and X stays at 1.')],
        read='help-species-fixed'),
    'carbonate': dict(
        about=('Carbon dioxide in water. Most of it stays as it is, some becomes bicarbonate and a little of that carbonate, and this sets the pH. '
               'The page puts the water in balance before the run, and since nothing else goes on it stays so. The list is what there is of each '
               'thing.'),
        tries=[('Write 1.0E-2 for CO2, ten times as much. The pH goes from 4.8 to 4.2.')],
        read='help-equilibrium-section'),
    'redoxzones': dict(
        about=('Organic matter is broken down at a steady rate, and something has to take its electrons. Oxygen does so first. When that is gone it '
               'is nitrate, then manganese and iron out of the minerals, then sulfate. In the end the carbon itself does it, and becomes methane. '
               'Each curve is one of them, going down as it is used up or rising as it is made.'),
        tries=[('Tick pe in the list over the chart. It goes down in steps, and the longest is where the manganese gives out.')],
        read='help-redox'),
    'redoxplume': dict(
        about=('Water from a landfill, full of organic matter, seeps into an aquifer with oxygen in it. Time goes to the right, and the way along '
               'the aquifer upwards. The lines are the pe. Between them lie zones where one thing after another takes the electrons: sulfate and '
               'carbon nearest the landfill, then iron, manganese and nitrate, and oxygen ahead of the plume.'),
        tries=[('Choose The redox zones under Show. Each zone gets a colour of its own, with a name.'),
               ('On Against distance the zones stand side by side, as they are at the end.')],
        read='help-charts-map'),
    'tracer': dict(
        about=('Something dissolved follows the water down a column. Its front is steep at the start, and wider the further it has gone. The curves '
               'are five times.'),
        tries=[('Write CELLS = 40. The front gets a fifth wider, and only because the cells are larger. The warning under the text is about this.'),
               ('Add ADVECTION_SCHEME = limited to the settings as well. Forty cells then do as well as four hundred.')],
        read='help-solves-carried'),
    'danckwerts': dict(
        about=('What flows into this column carries its concentration with it, and nothing else crosses the end. So the column balances exactly: '
               'what has come in, less what has gone out, is what is inside. The curves are X at four places. Time is counted in pore volumes, '
               'which is how many times the water in the column has been changed. The front is half-way after 0.29 at the first place and 0.86 at '
               'the outlet.'),
        tries=[('Write LEFT = dirichlet. X then also spreads in from the end by itself, and early on there is twice as much in the column as the '
                'water has brought.')],
        read='help-ends-inlet'),
    'retarded': dict(
        about=('Two substances go into a column together. X follows the water, and has come 0.60 m. Y clings to the grains. R = 4 means that only a '
               'quarter of it is in the water at any time, so it moves at a quarter of the speed and has come 0.15 m.'),
        tries=[('Write 5e6 under Simulated time, choose the last cell on Against time and tick breakthrough numbers. The table finds 1 for X and 4 '
                'for Y.')],
        read='help-species-r'),
    'doseprofile': dict(
        about=('Radiation from a surface reaches a few hundredths of a millimetre into the water beside it, and makes a substance P there: much at '
               'the surface, hardly any a little way out. How much is made in each cell is worked out under <PARAMETERS> from x, the distance to '
               'the surface. P then spreads, so that there is nearly as much of it everywhere.'),
        tries=[('Write D=1.0E-13. P then stays where it was made, and has the shape of the dose.')],
        read='help-parameters-section'),
    'barrier': dict(
        about=('A canister with clay, backfill and rock round it. Each ring has a D, a porosity and an R of its own. The chart is a hundred years '
               'on: iodide, which sticks to nothing, is through the clay and in the rock, and caesium, which sticks, has come some fifteen '
               'centimetres. The thin lines are where one material ends and the next begins.'),
        tries=[('Press play to follow both for a million years. In the end as much of the one gets out as of the other: sticking delays, and does '
                'not stop.'),
               ('Write 0.1 for the pores of the rock in place of 0.01. Nearly nine times as much gets out in the end.')],
        read='help-geometry'),
    'grain': dict(
        about=('A round grain, a centimetre across, lies in water with oxygen in it. Oxygen soaks in from the surface and is used up on its way, so '
               'there is 7 % of it left in the middle. The tracer, which nothing uses, has come to 88 % there in the same two hours. The rings are '
               'the exact answer.'),
        tries=[('Write LENGTH = 0.0025, a grain half the size. The middle then has 41 %.')],
        read='help-geometry'),
    'matrixtracer': dict(
        about=('A tracer is let into a crack in the rock. The water takes 20 seconds to the other end, and by then hardly any of the tracer has '
               'come. It creeps into the still water in the pores of the rock on its way, and after two minutes the water that comes out has a '
               'third of what went in.'),
        tries=[('Write Dm=0, so that nothing goes into the rock. The front comes after 20 seconds.'),
               ('Choose a layer under Layer to see how much there is some way into the rock.')],
        read='help-matrix'),
    'rockdiffusion': dict(
        about=('A tracer in a crack creeps half a metre into the rock beside it. The curves are the run after three months, one year and four. The '
               'rings are the exact answer, from a formula. On the Fit tab the two are set against each other: the efficiency is 0.99998, where 1 '
               'is no difference at all.'),
        tries=[],
        read='help-data-depth'),
    'farfield': dict(
        about=('Two substances come with the water along a crack in the rock. The water takes a hundred years. The tracer creeps into the rock on '
               'the way, and what comes out is half of what goes in only after 1,800 years. Radium clings to the rock as well, and nearly all of it '
               'decays before it is out. The path is set up as the app Kompartment does it from the start.'),
        tries=[('Take away Kd=4.5E-4, so that the radium no longer clings to the rock. Nearly half of it then gets through.')],
        read='help-matrix-decay'),
    'releasehistory': dict(
        about=('A canister in the rock fails after a thousand years. Some of what is in it comes out at once, and the rest slowly, as the fuel '
               'dissolves: <TABLE release> has it, year by year. The curves are what reaches the other end of the path. Iodine-129 comes through. '
               'Caesium-135 clings to the rock, and hardly any of it is out in a million years.'),
        tries=[('Choose a cell in place of the flux under Cell, to see what is still on its way.')],
        read='help-release'),
    'u238chain': dict(
        about=('Uranium-238 is let into a crack in the rock, as much every year. It decays into uranium-234, that into thorium-230, and so on down '
               'to polonium. Each of the six creeps into the rock, and clings to it more or less. The curves are what comes out at the other end. '
               "The numbers are those of a path in SKB's report TR-19-06."),
        tries=[],
        read='help-matrix-decay'),
    'calciterate': dict(
        about=('Calcite dissolves slowly in water with CO2 in it. The calcium rises, and the pH with it. The saturation index goes towards 0, and '
               'there the water has had enough. The rings are measurements, made up for the example.'),
        tries=[('Write 5e-3 for kc, ten times as fast. The water is then full after a few hours.')],
        read='help-minerals'),
    'acidcolumn': dict(
        about=('Acid flows into a column with calcite in it, and dissolves it cell by cell. Time goes to the right, and the way along the column '
               'upwards. The lines are the pH: about 3 where the calcite is gone, and over 7 where some is left.'),
        tries=[('Choose a surface under As, and turn it with the mouse.'),
               ('Choose SI(Calcite) under Show. It is 0 where there is calcite, and far below where it is gone.')],
        read='help-minerals'),
    'salinisation': dict(
        about=('Salt water pushes into an aquifer with fresh water in it. The path on the Piper diagram is the water that comes out at the far end, '
               'from the calcium and bicarbonate of fresh water to the sodium and chloride of salt. It does not go straight. On the way the sodium '
               'takes the place of calcium on the grains, and that calcium comes out with the water. The rings are waters measured there, made up '
               'for the example.'),
        tries=[('Choose Stiff diagrams under Show. The same waters are drawn as shapes along the column.')],
        read='help-composition-types'),
    'sodicwater': dict(
        about=("Is this well water fit for a field? It has much sodium and little calcium. The path on Wilcox's diagram is the water after it has "
               'gone through the soil. At first it is good, for the soil takes up the sodium and gives off calcium. When the soil can take no more, '
               'the water becomes doubtful and then unsuitable.'),
        tries=[('Choose a USSL diagram under Show, which judges by the salt and the sodium.')],
        read='help-composition-irrigation'),
    'salinitypca': dict(
        about=('Salt water pushes into a fresh aquifer, and the pH and all the elements change at once. Principal components boil them down to two '
               'numbers that can be drawn. The one across is the salt coming through, and has nearly nine tenths of all the change. The one upwards '
               'is the calcium that the salt drives off the grains on its way.'),
        tries=[],
        read='help-composition-pca'),
    'freshening': dict(
        about=('Fresh water rinses an aquifer that has held brackish water. On the Durov diagram the water that comes out goes through four types: '
               'sodium chloride, sodium bicarbonate, magnesium bicarbonate and calcium bicarbonate. The grains give off their sodium for the '
               'calcium of the fresh water. Under the square is the pH, which rises to nearly 9 on the way. To the right is how much is dissolved, '
               'from 3,700 mg/kgw down to 500.'),
        tries=[('Look at Against time too: calcium, magnesium, sodium and chloride in mg/kgw, beside the same measurements.')],
        read='help-composition-types'),
    'bjerrum': dict(
        about=('The form that carbon takes in water at each pH. In acid water it is CO2, in the middle bicarbonate, and in basic water carbonate. '
               "Each curve is one species' share of all the carbon. Nothing runs here: the water is worked out at each pH, one after another."),
        tries=[('Choose the saturation indices under Show. Calcite goes over 0 where the water becomes basic enough.')],
        read='help-diagrams-one'),
    'pourbaix': dict(
        about=('A map of iron. To the right the water gets more basic, and upwards more oxidising. Each field is the form that most of the iron has '
               'there. The lines across the map are where water itself gives way: above the upper one it turns into oxygen, and below the lower one '
               'into hydrogen.'),
        tries=[],
        read='help-diagrams-two'),
    'pourbaixsolids': dict(
        about=('The map of iron again, for a water with less iron and some carbonate, and with two minerals on it. Hematite, which is rust that has '
               'aged, has most of the map. Siderite, iron carbonate, has a field where the water is reducing and basic enough to hold carbonate.'),
        tries=[],
        read='help-diagrams-two'),
    'redoxladder': dict(
        about=('When a groundwater has lost its oxygen, what goes next? Each rung is a pair of forms of one element, at the pe where there is as '
               'much of the one as of the other. The highest gives way first: nitrate, then iron, and last sulfate and carbonate. The dotted line '
               'is the water itself, at pe 4.'),
        tries=[('Choose Eh in place of pe under what to vary. The same ladder is drawn in volts.')],
        read='help-diagrams-couples'),
    'redoxcouples': dict(
        about=('The redox ladder of the same groundwater, at every pH from 4 to 10. Each rung has become a line, where there is as much of the one '
               'form as of the other. Above a line the element is in its oxidised form, and below it in the reduced one.'),
        tries=[],
        read='help-diagrams-couples'),
    'stability': dict(
        about=('Would calcite form in this water, or gypsum, or neither? Across is how much carbonate the water holds, and upwards how much '
               'sulfate, both as powers of ten. Each field is the mineral that the water is furthest over saturation with.'),
        tries=[('Choose contours of a saturation index under Show, to see how far over or under it is.')],
        read='help-diagrams-two'),
    'silicates': dict(
        about=('What feldspar weathers into. Across is the silica in the water, and upwards its potassium against its acid. Each field is the '
               'mineral that lasts there. Rain begins at the lower left, where gibbsite is. As it dissolves the rock it moves up to the right, '
               'through kaolinite, towards feldspar. The dotted lines are where quartz and amorphous silica begin to form. The diagram is Garrels '
               "and Christ's."),
        tries=[],
        read='help-diagrams-two'),
    'gibbsite': dict(
        about=('How much aluminium a water can hold before gibbsite forms, at each pH. The least is near pH 6.4. There is more in acid water, where '
               'it is Al+3, and in basic, where it is Al(OH)4-. The other curves are the species that make up the sum.'),
        tries=[('Write Gibbsite, Al(OH)3(a) for the phases, and work it out again. The amorphous solid, which forms first, dissolves some five '
                'hundred times as well.')],
        read='help-diagrams-solubility'),
    'sorptionedge': dict(
        about=('Zinc in a water with rust in it. In acid water the zinc is dissolved. Over a unit or two of pH it goes over to the surface of the '
               'rust, and above that hardly any is left in the water. The curves are shares of all the zinc.'),
        tries=[],
        read='help-surface'),
    'exchangesweep': dict(
        about=('Calcium flows into a column whose grains hold sodium. They let the sodium go and take the calcium, so the calcium comes out late. '
               'The column is run four times, with more and more room on the grains. The more room there is, the later the calcium comes.'),
        tries=[('Write other values in the box, such as 2e-3 to 1e-2 in 5.')],
        read='help-sweeps'),
    'ratesweep': dict(
        about=('Calcite dissolves in water with CO2 in it, forty-five times: for nine rates and five amounts of CO2. The map is how much calcium '
               'there is after three days. Where the lines stand up, the rate decides, and where they lie down, the CO2 does.'),
        tries=[],
        read='help-sweeps'),
    'calcitefit': dict(
        about=('How fast does this calcite dissolve, and how much CO2 was there? Neither is known, but the pH and the calcium have been measured. '
               'The page moves the two numbers until the curves come as near the points as they can: 5.1e-4 for the rate constant and 1.0e-3 for '
               'the CO2. Under the chart stands how sure each of them is. The measurements are made up.'),
        tries=[('Press Put the fitted values in the model, and the two numbers are written into the text.')],
        read='help-fit'),
    'zincfit': dict(
        about=('How strongly does zinc bind to rust? Three sets of measurements tell: how much of the zinc is on the rust at eight pHs, the same '
               'with a hundred times as much zinc, and at pH 6.5 with eight amounts of it. The page moves two constants, for the few strong sites '
               'and the many weak ones, until the curves go through the points. They come to log K 1.311 and -1.595. The measurements are made up.'),
        tries=[],
        read='help-fit-ph'),
    'frontuncertainty': dict(
        about=('A radioactive substance on its way through a column. Two numbers are uncertain: how strongly it is held back, which may be off by a '
               'factor of 1.5, and the speed of the water, which may be off by ten per cent. The column is run a hundred times with numbers drawn '
               'at random. The bands show where half of the runs go, and where nine out of ten do.'),
        tries=[('Choose what matters, by rank correlation, under Show. Being held back matters more than the speed.')],
        read='help-uncertainty'),
    'nuclideindices': dict(
        about=('A nuclide that halves in 30 years goes through ten metres of rock. Four numbers are uncertain. Which of them decides how much comes '
               'out? Three hundred runs give the answer: most of all how strongly the rock holds it back, then the speed of the water. The other '
               'two matter no more than the dummy, which is a number that is drawn and never used.'),
        tries=[],
        read='help-uncertainty-indices'),
    'inversecolumn': dict(
        about=('Water with CO2 in it goes through a column, and comes out with calcium and sulfate. What has it dissolved? PHREEQC works that out '
               'backwards, from the two waters alone: 1.268e-3 mol/kgw of calcite and 1.470e-2 of gypsum. That is what the run dissolved, to every '
               'figure that PHREEQC prints. PHREEQC is fetched the first time it is used.'),
        tries=[],
        read='help-phreeqc-inverse'),
    'besidecolumn': dict(
        about=("Fresh water pushes salt water through two metres of a column with calcite in it. The curves are this page's, and the points "
               "PHREEQC's own column, from the same input. On the Fit tab the two are set against each other. The efficiency is 0.999 for the pH "
               'and for every total, where 1 is no difference. The calcite gets a low number all the same: there is so much of it that it hardly '
               'changes.'),
        tries=[],
        read='help-phreeqc-transport'),
    'exchangebeside': dict(
        about=('Water with calcium and magnesium flows into a column whose grains hold sodium and potassium. First the sodium comes out. Then comes '
               'the potassium, gathered up to nearly five times what the water held, and last the magnesium and the calcium. The harder the grains '
               "hold a thing, the later it comes. The points are PHREEQC's own column."),
        tries=[('On the Fit tab, choose the run against what was measured, one to one. The efficiency is 0.998 or more for each.')],
        read='help-phreeqc-transport'),
    'sulphidebeside': dict(
        about=('Bacteria in the rock live on its organic carbon, and breathe with the sulfate in the water that flows by. The sulfate becomes '
               "sulfide. The curves are the sulfide along the column at four times, and the points are PHREEQC's own column."),
        tries=[('On the Fit tab, choose the run against what was measured, one to one. The efficiency is 0.999 or more for the pH and for each form '
                'of sulfur.')],
        read='help-redox-rates'),
    'ironoxygen': dict(
        about=('Water with oxygen in it pushes into a column with iron in its water. The iron turns to rust, and the acid that this gives off '
               'lowers the pH at the front. There is iron on the grains too, and all of it has to go before the oxygen gets any further. The bands '
               'show where the iron is along the column.'),
        tries=[('On Gradient, choose pe or pH under Show to see the front move.'),
               ('On Diagrams, work out the map of iron for the water as the run leaves it.')],
        read='help-redox'),
}


def main():
    # Each text opens with its title, the label the picker gives it, written ## as the panel's Model reads a title. Put
    # here, where the texts are written out, so that an example made from another's text takes that text untitled.
    assert [e['id'] for e in EXAMPLES] == list(CARDS) == list(WORDS), 'every example has a card and words, in the same order'
    examples = [dict(list(e.items())[:3], card=CARDS[e['id']], **WORDS[e['id']], **{k: v for k, v in list(e.items())[3:] if k != 'text'},
                     text=f"## {e['label']}\n{e['text']}") for e in EXAMPLES]

    body = ',\n'.join(
        '  ' + json.dumps({k: v for k, v in e.items()}, ensure_ascii=False, indent=2).replace('\n', '\n  ')
        for e in examples)
    OUT.write_text(f'''/* ==========================================================================
   RTM.HTML: THE EXAMPLE MODELS

   Written by rtm/scripts/gen-rtm-examples.py -- edit that, not this.

   Each is a complete model text the Model tab can load, chosen to show one
   thing the format can do and, where there is one, to have an answer that can
   be checked against something other than this code.

   rtm/tests/test-model.js compiles every one of them.
   ========================================================================== */

const RTM_EXAMPLES = [
{body}
];

if (typeof module !== 'undefined' && module.exports) {{
  module.exports = {{ RTM_EXAMPLES }};
}}
''', encoding='utf-8')

    # The page's own cache stamp, bumped so that a reader gets the new set.
    page = ROOT / 'rtm.html'
    src = page.read_text()
    # Today's date and a letter, the next letter on a day it was bumped already: a, b ... z, za, zb ... -- each later than the
    # one before, in a string's order too. The letter alone, past z, made a stamp of '{'.
    pat = re.compile(r'(rtm-examples\.js\?v=)([0-9]{8})([a-z]*)')
    if pat.search(src):
        today = datetime.date.today().strftime('%Y%m%d')

        def bump(m):
            s = m.group(3)
            if m.group(2) != today or not s:
                return m.group(1) + today + 'a'
            return m.group(1) + today + (s + 'a' if s[-1] == 'z' else s[:-1] + chr(ord(s[-1]) + 1))
        page.write_text(pat.sub(bump, src))

    kb = OUT.stat().st_size / 1024
    print(f'{OUT.relative_to(ROOT)}: {len(examples)} examples, {kb:.0f} kB')
    for g in dict.fromkeys(e['group'] for e in examples):
        print(f'  {g}: ' + ', '.join(e['id'] for e in examples if e['group'] == g))


main()
