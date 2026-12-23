# Tests for dose_coefficients.html

| File | What it proves | Needs |
| --- | --- | --- |
| `test-engine.mjs` | The engines in Node: decay data add up, beta spectra integrate to their mean energies, the S coefficients equal brute-force PCHIP, the Pu-239 alpha self-dose is 20·E/M, the first-year weight, deposition, catalogues, chains, the ICRP 60 remainder tissues' parts adding up to the remainder (by mass as a child grows, or split), the detriment-adjusted risk coefficients of Publications 60 and 103 recalculated (Tables B-20, 3, 4; A.4.1, 1) and applied to a uniform dose, radon and thoron in homes against Publication 158 (Tables 32.7, 32.8, C.7–C.9), pinned results; then the coefficients against the ICRP's own | `local/` for the comparisons |
| `test-ui.py` | The page in headless Chrome: no script error, the tab icon (its SVG, PNG and touch icon decode; the kvot mark's three tones only), catalogues, every (i), a calculation in each system and an injection, every tab draws (the charts in either theme, with an opaque hover box and no white band at the pointer; the model with the body beside it, numbered alike and lit together; an arrow and its row of the transfer table lit together, and a box with its transfers in and out; after a run, Show fills the boxes as buckets of the activity in the body or of the effective dose (received or its rate, from the member or the whole chain) over time, with what is not drawn listed beside them and the drawing staying put as the time moves; the Risk tab's recalculated Tables 1 and 3 and the nominal detriment of a calculated intake; Radon at home for both gases, recombining at once when F changes), the nuclide field's own suggestions (under the field, keys, reopening), a disabled route that just looks disabled, progeny models of the OIR sections in the chain and model tabs, a link calculates on load, external exposure in both systems (the geometry and ages on the side, e alone and with the progeny, per second or hour, the Retention, Model and Decay chain tabs, a nuclide with no model of intakes, a batch), the tissue table's bars of each tissue's share of e (terms adding up to e at every age, the remainder's tissues to its share, each sex's half in the Male and Female views, kept for the next visit), no sideways scroll on a phone, the full window (no site header or footer) by its button, kept for the next visit | a server and Chrome (below) |
| `test-ui-aids.py` | What stands around the coefficients, in headless Chrome with real keys, a real mouse and a finger's touches: the Help's contents and search, the row of tabs, the page's keys, what e is made of, the dose of an intake or a stay, the menus that save and copy (what a file, a workbook and the clipboard are handed, read back), the Retention tab's numbers and axes, the chain and the drawing of a model, Compare, the batch's table, addresses, a tab on paper, a phone and a tablet, what is drawn anew while it is being used, and what is told to who hears the page. The numbers are worked out again from the tables the page saves | the network once, for JSZip |
| `test-webkit.py` with `webkit-page.swift` | The same parts and checks in Safari's engine, a WKWebView on no screen, with real presses, keys and turns of the wheel, all but what Chrome's accessibility tree is asked; and three parts more: that a row's heading looks as the cells beside it do, the page's own copying, onto a clipboard of the test's, and scroll bars that take room | macOS with Xcode's command line tools; no Chrome |
| `test-numbers.mjs`, `test-link.mjs`, `test-forms.mjs`, `test-help-find.mjs`, `test-retention.mjs` | The page's rules that need no page, in Node, each file's head saying what it checks: numbers as people type them, units and the source regions' words; the address of a result; the nearest form in the other system; the Help's search, over the page's own Help too; and the Retention tab's curves read between their times, a day's excreta, and what a measurement means | `local/oir.json` for the last one's comparison |
| `test-external.mjs` | External exposure (`external.js`): the FGR 12 and FGR 15 data complete, the photon interpolant through its points, the weights of e (and of FGR 12's H_E) adding up to one, a 1 MeV photon giving the table's column, nothing under 10 keV, electrons to the skin only, progeny in equilibrium (secular, transient, never), parts and shares adding up, ages and depths in order, ENSDF decay data within 5 %, pinned results; then every nuclide, geometry, age and tissue against the reports. About 15 s | `local/fgr15.json`, `local/fgr12.json` for the comparisons |
| `test-buckets.mjs` | The page's worker in Node over one nuclide of every element and some long chains, each route, both systems: the places the worker sums each member's activity by add up to its whole-body activity, the effective dose by place adds up to e(t) and to the coefficient, and every place holding activity or dose is a box the Model tab draws or one it lists beside them (the airways, the mouth and oesophagus, where a progeny is formed outside its own model). `--quick`: a dozen cases, seconds; otherwise about five minutes | nothing |
| `test-ensdf.mjs` | The ENSDF processor (`dose_coefficients/js/ensdf-*.js` with `beta-spectrum.js` and `atomic-relax.js`) on ICRP 107's own inputs, run as EDISTR04 ran it (`ensdf-icrp107.mjs`), against ICRP 107: every beta branch's shape and mean energy against EDISTR04's printout; alpha, recoil, annihilation, gamma, conversion-electron, X-ray and Auger energy per decay against ICRP-07.RAD; daughters and branching against the index. About 3 s | your copy of ICRP 107's supplementary data and `local/eadl1991` (below) |
| `test-decay-data.mjs` | The decay data the page offers besides each system's own (`dose_coefficients/data/ensdf/`), read as the page reads them, in both systems: every name of the system's own data finds its state (but IT isomers under a minute), Ta-178's swapped names pair by half-life, every isomer a record decays to has a record, the catalogues lose nothing but those isomers, and seven coefficients stay within 1–3 % of those with the system's own data. About 3 s | nothing |
| `compare-ensdf-dose.mjs` | Dose coefficients from processed decay data against those from the ICRP 107 data built in: by default the records the processor makes from ICRP 107's inputs; `--decay DIR` a folder `dose_coefficients/scripts/gen-dose-ensdf.mjs` made from an ENSDF release, read as the page reads it, its states taking the system's names by half-life (ENSDF 2026 calls ICRP 107's Ta-178m Ta-178, and so on); `--system 60 --base dose_coefficients/data/icrp103` the ICRP 60 engine on ICRP 107's data both sides. About four minutes on ten cores | as above |
| `make-local-fixtures.py` | Writes the reference values into `local/` from your own copies | mdbtools, poppler (pdftotext); the files below |

## The reference values

They are the ICRP's and not ours to publish, so they live in `local/` (in
`.gitignore`) and the comparisons are skipped without them:

- `local/icrp72.json`: the ICRP 72 coefficients with every organ dose, from
  `icrp72.mdb` of ORNL's Radiological Toolbox (`app/data/`), read with
  `mdb-export`. Some of its tables misspell their columns ("Tye", "Kindeys",
  "Thyriod", "Bone Suface", "SKin"); the script maps them.
- `local/icrp119.json`: Tables F.1 and G.1 (ingestion and inhalation by
  members of the public) of the corrected version of ICRP Publication 119,
  read from the PDF with `pdftotext -layout`, which writes the minus sign of
  the exponents as `\x02`. Their values are those of the ICRP 72 database.
- `local/icrp103.json`: every committed effective dose coefficient printed in
  ICRP Publication 158 and the Part 2 and Part 3 consultation drafts, from the
  transcribed element files (their `doses` tables).
- `local/radon.json`: Publication 158's doses per exposure to radon and thoron
  in homes (Tables 32.7, 32.8, C.7, C.8 and C.9), from the radon file's
  `radonExposure` block.
- `local/inmop.json`: the ICRP InMoP Electronic Annex (v.1.23.2.2, dataset
  v.1.2 of 2025.08.25) that accompanies Publication 158: for each of its 290
  nuclides e and the equivalent doses to 30 tissues of the reference male and
  female, for injection, every ingested form, every inhaled material at
  eleven aerosol sizes (organ doses kept at 1 µm) and the gases, plus radon
  and thoron from `RadonData.txt`. The `.eir` files are read as the script's
  comment describes (length-prefixed names, float32 values; the tissue order
  is the data viewer's own). Its licence asks that results obtained with it
  name it as their source: the page's Help does.
- `local/fgr15.json`: the Nuclide_Coefficients of `fgr15_data_2025_05_28.zip`
  from EPA's page of Federal Guidance Report 15 (the July 2025 revision):
  28 tissues, skin and e of 1252 nuclides in seven geometries at six ages,
  read from the zip itself. One file writes `Soil__01` for `Soil_01`.
- `local/fgr12.json`: the DFFUL files of DCAL's `DAT/EXT` folder, FGR 12's
  25 organs, H_R and H_E of 825 nuclides in seven geometries, the ICRP 38
  names mapped to the page's (`Eu-150a` is Eu-150m, and Rh-102 and Ta-180
  swap with their m states, as in `gen-dose-icrp60.mjs`); and the E row of
  its monoenergetic tables. `DFFULINF.GRD` writes H-3's zero as `0.0oE+00`.
- `local/oir.json`: the activity in the whole body and in a day's urine and
  faeces after an injection of 1 Bq of twelve nuclides, for workers, at 262
  times to 6,000 days, from the ICRP's OIR Data Viewer (the electronic annex
  of Publications 134, 137 and 141), read from the zip itself. The viewer's
  files do not say which times their curves are at: `oir_times()` in the
  script says how those were found.

```sh
python3 dose_coefficients/tests/make-local-fixtures.py \
    --mdb ~/Downloads/icrp-dc/ornl/x/RadToolbox3_Setup/out/app/data/icrp72.mdb \
    --elements ~/Downloads/icrp-dc/work103/elements \
    --icrp119 ~/Downloads/ICRP/eckerman-et-al-2013-icrp-publication-119-compendium-of-dose-coefficients-based-on-icrp-publication-60.pdf \
    --inmop "$HOME/Downloads/ICRP/InMoP Electronic Annex 2025.08-3.25/InMoPdata" \
    --fgr15 ~/Downloads/fgr/fgr15_data_2025_05_28.zip \
    --fgr12 ~/Downloads/icrp-dc/ornl/x/DCAL01_setup/out/app/DAT/EXT \
    --oir ~/Downloads/ICRP/oir_data_viewer_for_p134-p137-p141.zip
node dose_coefficients/tests/test-external.mjs        # 15 s
node dose_coefficients/tests/test-engine.mjs          # about eight minutes: checks and a sample
node dose_coefficients/tests/test-engine.mjs --all    # a few hours: every case of both systems
```

## The browser test

Check the ports first; other sessions use 8765 and 9222:

```sh
lsof -nP -iTCP:8791 -sTCP:LISTEN; lsof -nP -iTCP:9241 -sTCP:LISTEN
python3 resources/tests/serve.py 8791 &
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --mute-audio \
    --remote-debugging-port=9241 --no-first-run --user-data-dir=/tmp/dctest --disable-gpu \
    --disable-renderer-backgrounding --disable-backgrounding-occluded-windows \
    --disable-background-timer-throttling about:blank &
DC_HTTP_PORT=8791 DC_CDP_PORT=9241 python3 dose_coefficients/tests/test-ui.py
DC_HTTP_PORT=8791 DC_CDP_PORT=9241 python3 dose_coefficients/tests/test-ui-aids.py                # all of it
DC_HTTP_PORT=8791 DC_CDP_PORT=9241 python3 dose_coefficients/tests/test-ui-aids.py compare batch  # or the parts named
DC_HTTP_PORT=8791 python3 dose_coefficients/tests/test-webkit.py                                   # in Safari's engine, all or the parts named
```

Stop the two by the PIDs you started, not by pattern. The last three flags
matter when several tabs are open at once: only one of them is in front, and
Chrome gives the others so low a priority that on a busy Mac they hardly run.
Three parts of test-ui-aids.py took 14 s with the flags and more than two
minutes without, at the same time on the same Mac.

Each run starts from a clean origin: the page's saved settings and its
databases are deleted before its scripts run, both `kvot-dose-decay` and
`kvot-ensdf`, which the Chart of Nuclides shares. The suite closes
its tab however the run ends. Another tab of the same origin that holds the
databases open stops it at once, with a message saying so. Opening ensdf.137
waits for the nuclide count to change as well as for the choice: the choice
changes first and the opened data's catalogue after it, so the count read at
once could still be the previous catalogue's (1357).

The section headings of the settings follow Chrome's rule that a `<summary>`
holds no control: each heading's (i) is in a slot just before its `<details>`,
in a `<div class="kvot-info-sec">` (kvot-info.css and kvot-info.js place it on
the heading's line). The test checks that with `NO_CONTROL_IN_SUMMARY` and
`HEADING_I_OFF` (as rtm's test has them) and `KvotInfo.audit().inSummary`, and
over CDP with `Audits.enable` that Chrome raises no
`InteractiveContentSummaryDescendant` issue; also that an (i) opens its panel
without folding its section, and that Tab goes from it to its heading.

The full window is kept in the browser's storage (`kvot.dose.full`), which the
test profile keeps from run to run: the test removes it at the start and again
after its full-window checks, so an interrupted run cannot leave the next one
without the site's header. The page keeps a pool
of workers (one per age at intake, as many as the cores allow): a tab left open
by an interrupted run keeps its pool busy and slows the next, so close such tabs
(`curl -s http://127.0.0.1:9241/json/list`, then `/json/close/<id>`).

## Changing the engine

`compare-engines.mjs` runs a copy of the engine as it was against the one in
the repository, case by case, counts the values that differ and gives the
largest relative differences of e, the tissue doses and the transformations:

```sh
mkdir -p /tmp/dose-old && cp -R dose_coefficients/js resources/js/ode /tmp/dose-old/   # before the change
node dose_coefficients/tests/compare-engines.mjs /tmp/dose-old/dose 0 4 & # and shards 1, 2, 3
```

A change for speed alone should report 0 values differing (the faster matrix
of 2026-10-03 did, over 708,294 values in 544 cases). A change to how the
doses are integrated differs by about the integrator's tolerance: carrying
integrals of activity per source group instead of the doses (2026-10-04)
changed e by at most 1.4e-6 of its value, tissue doses by 1.8e-6 and numbers
of transformations by 6e-6, at three to four times the speed. `--tol 1e-5`
makes the exit status say whether e stayed within that.

## Decay data from ENSDF

`dose_coefficients/scripts/gen-dose-ensdf.mjs` makes the engines' decay data from an ENSDF
release; the processor follows EDISTR04 (Endo, Yamaguchi and Eckerman,
JAERI 1347, 2005), the code that made ICRP 107 from ENSDF. ICRP 107's
supplementary data keep EDISTR04's inputs (`ARCHIVE/INPUT`, the ENSDF data
sets as revised in 2004) and its printout (`ARCHIVE/OUTPUT`), so the
processor can be run on the same inputs and held against ICRP 107 itself.
Those files are the ICRP's and are read from your copy (`ICRP107=` the
folder "P 107 JAICRP 38(3) Nuclear Decay Data for Dosimetric
Calculations(supplementary data)", if it is not in `~/Downloads/ICRP/icrp
107/`). EDISTR04 used the atomic data of 1991 (EADL as ENDF/B-VII.1 has it);
make its tables once:

```sh
curl -O https://www.nndc.bnl.gov/endf-b7.1/zips/ENDF-B-VII.1-atomic_relax.zip
node dose_coefficients/scripts/gen-dose-atomic.mjs ENDF-B-VII.1-atomic_relax.zip dose_coefficients/tests/local/eadl1991
node dose_coefficients/tests/test-ensdf.mjs
node dose_coefficients/tests/compare-ensdf-dose.mjs
```

What EDISTR04 did differently from the processor's defaults, and what the
emulation sets back: its own conversion coefficients (read off its printout
per gamma ray, as ICRP 107's inputs give hardly any); the neutrino energies
of electron capture with the parent atom's binding energies rather than the
daughter's (Np-235's K X-rays are a third of what the daughter's give; the
processor keeps the daughter's, as LOGFT and ENSDF do); no relaxation of
vacancies beyond the O shell; conversion electrons of the M shell at E -
B(M3) and of N+ at the transition energy, which counts N+'s binding energy
twice; ICRP 107's own hand edits (`OUTPUT/Mod_List.pdf`). 46 of the 1033
outputs were made again in 2007-2008 from inputs revised after they were
archived (F-17's has a gamma ray the archived input lacks); `test-ensdf.mjs`
leaves them out.

Found (2026-10-06), on the 1035 parent states with archived inputs:

- beta shapes: all 7214 branches take EDISTR04's, with its reading of the
  spin fields (the first spin listed, the first parity after it; a change of
  4 without a parity change, or more, is taken as allowed);
- alpha particles, recoils and annihilation photons: every nuclide within
  1e-3 of ICRP 107; gamma rays 945 of 952 within 1e-3; conversion electrons
  932 of 952; X-rays and Auger electrons a median 2e-4 to 3e-4 off;
- daughters and branching: 1027 of 1029 as the index has them;
- dose coefficients, ICRP 103 system, 2676 cases (894 nuclides, the default
  form of each route, six ages): 2582 within 0.1 % at every age, 2658 within
  1 %, 2673 within 5 %; per age a median of 3e-6. The ICRP 60 engine on the
  same records (1456 cases, 728 nuclides): 1394 within 0.1 %, 1445 within
  1 %.

What stays apart: unique-forbidden electron capture, where EDISTR04 also
captured from p3/2 shells and the processor's fallback model does not
(Te-123 +22 to +55 %, Pb-205 and Mo-93 1 to 2.5 %; with an ENSDF release the
evaluators' own capture fractions are used instead); Hf-182m (-3 to -5 %),
whose archived input has hand-aligned gamma records that EDISTR04 read a
little differently; outer-shell detail of the X-rays and Auger electrons
(the processor spreads M and N+ vacancies like the L shell's, EDISTR04 had
Rösel's subshell coefficients), which carries little energy.

### From a release of ENSDF

The processor's tables are made once: the atomic data from EPICS2017 (as
ENDF/B-VIII.0 has it), the conversion coefficients from what EDISTR04
printed for ICRP 107 (the theory it applied), the capture fractions from the
release's own; then the decay folder:

```sh
curl -O https://www.nndc.bnl.gov/endf-b8.0/zips/ENDF-B-VIII.0_atomic_relax.zip
node dose_coefficients/scripts/gen-dose-atomic.mjs ENDF-B-VIII.0_atomic_relax.zip dose_coefficients/data/atomic
node dose_coefficients/scripts/gen-dose-icc.mjs "<ICRP 107>/ARCHIVE"
node dose_coefficients/scripts/gen-dose-capture.mjs ensdf_260901.zip
node dose_coefficients/scripts/gen-dose-ensdf.mjs ensdf_260901.zip OUT          # about 11 s
node dose_coefficients/tests/compare-ensdf-dose.mjs --decay OUT
```

For the page, `--page` writes only the states it can reach (every state of
at least 10 minutes, every state that takes the name of an ICRP 107 or ICRP
38 nuclide, and their chains: 1376 of 3600 for ENSDF 2026, 13 MB) and enters
the release in `dose_coefficients/data/ensdf/index.json`, which the Decay data
choices list:

```sh
node dose_coefficients/scripts/gen-dose-ensdf.mjs ensdf_260901.zip dose_coefficients/data/ensdf/260901 --page
node dose_coefficients/tests/test-decay-data.mjs
```

The page reads such a folder through `data.js`: its states take the names of
the system's own decay data by half-life (`decay-names.js`; the 2.36 h state
ENSDF 2026 calls Ta-178 is the page's Ta-178m), and the notes of
`notes.json` go to the Decay chain tab.

A release a visitor opens (Open ENSDF…, or files dropped on the page) is
made in the browser by the same module, `ensdf-make.js`, in a worker of its
own (`ensdf-make-worker.js`): a whole release in about 10 s on a desktop
computer, read twice (first its summary, which says what the page can
reach, then the decay data sets of those nuclides only) in some 500 MB of
heap. What it makes is kept in IndexedDB (`decay-store.js`, database
`kvot-dose-decay`), where the calculation workers read it; the files opened
are kept where ensdf.html and rdc.html keep theirs (`ensdf-sources.js`,
`kvot-ensdf`), so a release opened on any of the three pages is offered on
the others. The release on the site made in the browser from its zip gives
the same index as `gen-dose-ensdf.mjs`; the radiations agree to the
round-off of the two JavaScript engines (a line's sixth figure, the order of
two lines of the same energy).

ICRP 107's inputs had been revised by hand before EDISTR04 read them; a
release is read as it is, and a whole release has data sets that EDISTR04's
rules alone turn into nonsense (photons worth twenty times the decay
energy). What `ensdf-release.js` does beyond them, each for a case of ENSDF
2026 (every record's notes go to `OUT/notes.json`):

- states: every ground state, every isomer of a minute or more or that
  decays otherwise than by IT; a shorter IT isomer stays inside the decay
  that makes it, and where a data set stops at one (Hf-177m's at the 1.09 s
  isomer) the isomer's own IT data set carries on; a level above zero is
  never the ground state (Th-229's 8 eV isomer), offset levels ("0.0+X") are
  matched by their letter (Sn-128 to Sb-128m), and a level found by energy
  must agree in half-life or spin (Pb-212's 238.6 keV level is not Bi-212m);
- data sets: one per mode, a single parent's before one shared by two
  (In-108, La-132), a shared one given to its first parent (Ho-160); none
  for a mode the adopted levels do not give (Tb-156's 88 keV isomer); SF
  data sets are single fission fragments' gamma rays and are not used;
- branches: the adopted ones; a minor branch given only as an upper limit
  is left out, a lower limit takes what the others leave (Es-250);
- positrons where a capture branch gives its total only, from the rate
  functions of the two modes with the evaluator's uniqueness flag: against
  the 7931 branches for which ENSDF gives both (LOGFT's), the ratio of
  positrons to capture is a median 1.03 of theirs for allowed branches (10th
  to 90th percentile 0.96 to 1.15) and 1.02 for the first unique;
- feedings: from each level's net outflow of gamma rays where the data set
  gives no feeding intensity (Pr-135, Tm-162, Ag-102), the ground state
  taking what an absolute normalisation leaves;
- normalisation: NT checked against TI = RI (1 + alpha) (Pd-111: NT 1.0 with
  NR 0.0087); NR changed only when three estimates from the data set (the
  levels' net outflows, the fed levels one by one, the excitation energy)
  agree among themselves and all differ from it by more than a factor of 3
  (Pa-228's capture data set: NR 0.0095 where 1997's was 0.095), or agree
  within 5 % and equal NR / BR (Pm-146: gamma rays per parent decay); relative
  intensities scaled to the levels' net outflows (Lu-165: 0.134, ICRP 107's
  input had 0.15), and left out when nothing scales them (Os-178);
- cascades: what a member isomer's own transitions bring down through lower
  levels is the isomer's (Ir-190n's capture through Os-190m); what the
  intensities leave unaccounted goes to the member isomers when the ground
  state is out of the parent's spin reach (Sn-128); a fed level let out by
  no gamma ray, from 200 keV up, sends its energy to the ground state as one
  gamma ray (Lu-165's pseudo levels at 2.8-3.6 MeV);
- conversion: ENSDF's own shell coefficients where given
  (`dose_coefficients/js/ensdf-icc.js`), else the table; a multipolarity of
  order 3 or more read off uncertain spins is not used, and a level whose
  transitions would carry more than three times what enters it has the
  conversion that nothing measured cut to fit (Th-229's 28.7 keV gamma ray,
  0.1 %, as the default E2: four transitions per decay).

Found against ICRP 107 (2026-10-06, ENSDF 2026-09-01, ICRP 103 system, 2676
cases, states paired by half-life): 637 within 0.1 % at every age, 1685
within 1 %, 2419 within 5 %; per age a median of 4.5e-3 and a 99th
percentile of 0.18. What stays apart is mostly the evaluations: Pu-232's
alpha branch (10 % by systematics, 23 % before), Tb-150's positrons (30 %
of the capture branch, 22 % before), Lu-165's capture strength (now on high
levels from a total-absorption measurement, so fewer positrons), the gamma
normalisations of Yb-175 (NR 0.064 in 2004, 0.1315 now) and Ta-177 (0.0094,
0.015), Te-123's half-life (a limit of 9.2E16 y), Cm-239, Pa-227 and the
like with new decay schemes; and the unique-forbidden capture of Te-123 and
Pb-205 (above). The ICRP 60 engine runs every case on the same folder (1456,
none failing; against ICRP 107's data on that engine 1328 within 5 %).
Errors in ENSDF 2026 itself that the checks above step around: Pa-228's
capture NR (0.0095 for 0.095), Pd-111's beta-minus NT (1.0 beside NR
0.0087), Pm-146's two NR (1, with the gamma rays per 100 decays of the
parent).

## What the comparisons found (2026-10-03)

ICRP 60 system, every case of DCAL's batch files for Federal Guidance
Report 13 against Publication 119, committed effective dose at the six ages:

| | values | within 5 % | within 10 % |
| --- | --- | --- | --- |
| ingestion (Table F.1) | 4512 | 98.0 % | 99.4 % |
| inhalation, Types F, M, S (Table G.1) | 9806 | 96.8 % | 99.2 % |

The values outside 10 % are few and explained in the page's Help (U-232 red
marrow, Pu-246, Cs-125, the 3-month-old for Pb-214, Pb-210 and Pb-212, Si-31,
Rb-86/87 infants).

ICRP 103 system, every coefficient in Publication 158 and the Part 2 and
Part 3 drafts, and every case of the annex:

| | values | within 5 % | within 10 % |
| --- | --- | --- | --- |
| Publication 158 and Part 2 draft, ingestion | 744 | 98.9 % | 99.6 % |
| Publication 158 and Part 2 draft, inhalation | 2214 | 99.5 % | 99.9 % |
| Part 3 draft, ingestion | 342 | 100.0 % | 100.0 % |
| Part 3 draft, inhalation and gases | 804 | 99.9 % | 100.0 % |
| annex, ingestion | 2526 | 99.7 % | 99.9 % |
| annex, inhalation at 1 µm and gases | 5760 | 99.7 % | 99.9 % |
| annex, injection | 1740 | 98.8 % | 99.8 % |
| annex, organ doses (male and female) | 536798 | 97.7 % | 98.8 % |

Progeny follow the models of the OIR sections (`dose_coefficients/js/progeny103.js`,
`dose_coefficients/data/icrp103/progeny.json`). What the annex showed beyond the
texts, and the page does: polonium's secreted activity and polonium formed in
the alimentary tract are absorbed with fA 0.1 (not the dietary 0.5);
yttrium, zirconium and niobium take the adult's rates from 25 years; carbon
in methane follows the occupational model of Publication 134 at every age;
the soft-tissue pools (ST0–ST2) of one element's model are not another's;
injection enters where absorption from the lungs does (polonium: Plasma 2).
What the Part 3 draft's tables showed: hafnium, tantalum and francium also take
the adult's rates from 25 years (francium-223's adult was 1.10 and 1.20 times
the table at 20 years: its dose comes from radium formed in the body);
polonium formed from astatine enters blood at Plasma 1 (At-210 is 7–12 % low
with the lead chains' Plasma 2); mercury in "other organic forms and diet"
follows the methyl mercury model, and mercury secreted into the gut is
absorbed with fA 1. Still off by more than 10 %: Ra-228 (+3 to +17 %), and
Ru-94 as RuO4 (about −10 %).

## Chains in the ICRP 60 system, against DCAL's manual (2026-10-06)

The ICRP 60 engine follows DCAL's user's guide (ORNL/TM-2001/190; its
September 2006 revision is `man/DcalMan.pdf` of the DCAL distribution; the
EPA's edition, dated August 2006, has the same section 9 and lacks the
sections on special lung files and the JAERI decay data). Read again against
its section 9.3.1, two things were done differently, and a third came from
ICRP 72's own numbers:

- a member's source regions are those its own model carries it into,
  "other than by ingrowth" (step 1). DCAL's files for chain members (RAU,
  PBU, BIU, POU, TLU, the radon, astatine and francium files, I-TE) give
  compartments that a member only leaves, such as radium formed from
  thorium in the testes; counted as the member's own, they kept its activity
  in the rest of the body away from them;
- step 5a: a region the parent's model does not name takes, from the first
  member whose model names it on, the region's share of the mass of the
  parent's rest of the body from every member's own, whether that member's
  model names the region or not (the manual's "each member C following B"
  read that way agrees with ICRP 72 in 201 of the 230 series where the two
  readings differ);
- after an inhalation of Type S material, a member with no Type S f1 file of
  its own takes the lower of its f1 and the parent's: the manual is silent,
  and with bismuth's 0.05 (or thallium's, francium's and astatine's 1)
  Pb-211, Pb-212, Pb-214 and Ra-225 Type S had two to three times ICRP 72's
  kidney doses; now every organ is within a few per cent.

Only chains with independent kinetics change (`compare-engines.mjs`: of 544
cases, Ra-224 and U-238 differ; the ICRP 103 cases and the ICRP 60 cases
with shared kinetics are the same value for value). Their 1158 rows (60
nuclides, ingestion and Types F, M, S, six ages) against ICRP 72's organ
doses, share within 10 %:

| | before | after |
| --- | --- | --- |
| committed effective dose (within 5 %) | 94.6 % | 96.3 % |
| testes | 61.6 % | 91.2 % |
| ovaries | 66.4 % | 93.7 % |
| red marrow | 90.4 % | 93.7 % |
| kidneys | 85.2 % | 94.5 % |
| spleen | 69.3 % | 95.2 % |
| all organs | 90.3 % | 95.0 % |

U-232's gonads went from 0.27–0.40 of ICRP 72's to 0.93–1.07 (its e from
0.87–0.89 to 0.98–1.01), Pb-210's from 0.03–0.08 to about 1.0, Ra-225's
from 0.10–0.46. Every case against Publication 119 now: ingestion 4506
values (Pu-238's repeated cases gone), 98.1 % within 5 %, 99.5 % within
10 %; inhalation 9806 values, 96.9 % and 99.2 %; U-232 has left the Help's
list of intakes more than 10 % off at two ages or more. Still off, for other reasons: U-240 Types F and M (testes
and red marrow 1.2–2.7 times ICRP 72's), whose chain ICRP 72 ends at
Np-240m (without Pu-240 they come within 3 %; `chain.js` keeps Pu-240,
which carries 5 % of the energy of 100 years even unweighted, so DCAL's
rule for ending a chain is not the one the manual's words suggest); Ra-223
and Ra-224 Type S (the tissues outside the lungs a quarter to a half of
ICRP 72's); Th-226 by ingestion (testes 4–11 times ICRP 72's doses of
10^-13 to 10^-11 Sv/Bq).

### DCAL itself (2026-10-06)

DCAL's computational modules (ACTACAL, SEECAL, EPACAL) are 32-bit DOS
programs and run in DOSBox-X; its menu and batch driver are Windows programs
and are not needed. `dcal-run.sh` answers ACTACAL's prompts for one case and
runs the three; `dcal-compare.mjs` puts DCAL's committed doses beside the
engine's (and ICRP 72's, with `local/icrp72.json`):

```sh
brew install dosbox-x
export DCAL=~/Downloads/icrp-dc/ornl/x/DCAL01_setup/out/app     # your copy of DCAL
dose_coefficients/tests/dcal-run.sh /tmp/dcal1 U-232 g          # about a minute
node dose_coefficients/tests/dcal-compare.mjs /tmp/dcal1 U-232 ingestion
dose_coefficients/tests/dcal-run.sh /tmp/dcal2 Pb-212 h s       # another folder runs alongside
```

What DCAL itself showed, beyond the manual:

- step 5 as the engine now does it: ACTACAL's log lists, member by member,
  each region's fraction of the rest of the body and whose rest of the body
  it is (`f_Oth`); its activity files hold the activities with those shares
  taken out, the shares varying linearly in age;
- the weight EPACAL gives the older phantom's SEE, the same for every
  target: t^(0.3 + 0.7 (1 - t)^10) for the whole first year (t in years),
  x^(0.5 + 0.5 (1 - x)^5) from 1 to 5 years (x the fraction of the
  interval), linear from 5 years (`dcalWeight` in solve.js; every weight
  read off its dose rates within 0.001). With the shares linear in age, the
  dose from a member's Other is a product of the two (solve.js `cross`).
  With linear weights from 1 to 5 years, Pb-210's 1-year-olds were 6 %
  above DCAL in every organ; with the two-branch first-year weight of
  Publication 158, U-232's 3-month-olds 3-5 %; without the product, U-232's
  testes 7-8 % below DCAL's up to 10 years;
- DCAL's own chain cut keeps Pu-239 after U-239, Pu-240 after U-240, and
  Pb-210 and Po-210 after Th-226, as `chain.js` does; ICRP 72 does not, which
  is why those intakes' liver, bone and gonad doses are well above ICRP 72's;
- after a Type S inhalation DCAL reads each member's own f1 file (BI.GF1 and
  TL.GF1 for Pb-212): ICRP 72's coefficients are of members absorbed no more
  than the parent, which the engine follows (Ra-223 and Ra-224 Type S, whose
  tissues outside the lungs have between a quarter and nine tenths of
  ICRP 72's doses in DCAL and here alike, come out with kidneys 20-25 % below
  DCAL's for it).

This page against DCAL, every organ at every age: within 1-2 % for U-232,
Pb-210, Ra-225, Th-226, Sr-90, Cs-137 and I-131 by ingestion, U-239 and
U-240 Type M, Pu-239 Type M, Co-60 Type S. Where these differ from ICRP 72
(Ra-225's testes at 3 months, 1.18; Cs-137's adult, 1.04) DCAL does too.

## External exposure (2026-10-07)

`external.js` calculates the dose rate coefficients of the Federal Guidance
Reports from their monoenergetic data (`dose_coefficients/scripts/gen-dose-external.mjs`:
`node dose_coefficients/scripts/gen-dose-external.mjs <DCAL app folder> <FGR 15 data folder>`,
the folder being the zip unzipped). Neither report spells out its numerics;
these are what reproduce them, found against their nuclide tables (the
first column is the share of FGR 15's 36840 tissue values, adult in air,
within 1 % before the change):

| Choice | Effect |
| --- | --- |
| photons ≥ 10 keV, PCHIP in ln h against ln E, end cubic beyond 5 MeV | photon-dominated nuclides within 0.5 %; linear PCHIP as good, straight lines 1 % high |
| zeros (FGR 15's ground surface at 10 keV) as 1E-100 before the logarithm | Ge-71, Pt-193 and the like exactly; with 1E-60 off by 10^35 |
| bremsstrahlung by eq. C-2, S' by PCHIP in k/T then in ln T | pure beta emitters +1.5 % with S' linear in k/T, +0.2 % linear in ln T; within 0.5 % with both PCHIP |
| the beta spectrum as a PCHIP of its tabulated values, integrated finely | the ground surface's skin: Sn-121 0.65, W-185 0.85 with the spectrum's trapezoid; 1.00-1.02 with PCHIP |
| skin curves log-log PCHIP, zero below the first energy; the air file per uCi (its title says mCi) | electron-dominated skin within 0.2 % |
| a year of 365.25 days in the skin curves' mrem/yr | FGR 12 centred (medians 0.9997-1.0006); FGR 15 0.15 % above |
| no bremsstrahlung from conversion electrons (Appendix C folds the beta spectrum only) | no difference that shows |

FGR 15's effective dose is Table 3-1 on the hermaphrodite phantoms (checked
on its own e column, within its 3 figures). FGR 12's H_E takes the higher
gonad and the five highest of 17 remainder organs (its tables' H_E rows
exactly). Its tables' E rows (ICRP 60, single energies) come out within
0.7 % with the page's ICRP 60 weighting: colon 0.57 ULI + 0.43 LLI, the
ICRP 72 remainder mass-weighted with the splitting rule, without ET.

Against the reports (`test-external.mjs`): FGR 15 e 99.90 % of 51576 values
within 1 %, its tissues 99.89 % of 1495704; FGR 12 H_E 99.70 % of 5628,
organs 99.65 % of 140700. What is left: H-3 (bremsstrahlung above 10 keV
from the top of an 18.6 keV spectrum: e up to 1.03, the colon on the ground
0.8), Ru-106, Ni-63 and Zr-93 (low-energy betas, 1-3 %), and in FGR 12
Sm-151 (H_E 1.3-1.5: FGR 12 gives its 77 keV betas a third less skin dose
than its own curve folded with the ICRP 38 spectrum; with the trapezoid on
the spectrum's grid it is worse). FGR 12 with the trapezoid instead of the
PCHIP spectrum is as good overall (medians 1.0000) but not for Sm-151, so
both reports are calculated the one way. (Read 2026-11-29: Sm-151's gap is
FGR 12's bremsstrahlung, not its skin; "External exposure: FGR 12's
bremsstrahlung" at the end.)

## What the comparisons found (2026-11-24)

ICRP 103 system against every case of the annex, effective dose at the six
ages and organ doses of both sexes, before the day's changes and after them:

| | values | within 1 % | within 2 % | within 5 % |
| --- | --- | --- | --- | --- |
| injection | 1740 | 91.8 → 99.5 % | 96.6 → 100.0 % | 99.3 → 100.0 % |
| ingestion | 2526 | 96.4 → 99.6 % | 99.2 → 100.0 % | 99.9 → 100.0 % |
| inhalation at 1 µm | 5238 | 98.0 → 99.8 % | 99.7 → 100.0 % | 100.0 % |
| gases and vapours | 522 | 94.8 → 99.4 % | 98.3 → 99.6 % | 100.0 % |
| organ doses (male and female) | 536798 | | 95.8 → 98.9 % | 97.9 → 99.5 % |

Of the annex's 10,026 effective doses 30 are still more than 1 % off (19
cases of nuclide, route and form, of 7 nuclides; 192 values at noon); of its
561,420 organ doses 2,842 are more than 5 % off, in 17 nuclides (5,805 in 45
at noon), and 510 more than 10 % (2,411).
The coefficients the publications print have two figures; the page's value
rounds to the printed one for 92.5 % of the 4,104 of the reference file
(87.8 % before; 3-month-olds 78.5 → 92.8 %) and for 97.3 % of the Part 3
draft's 1,146 (91.7 %; 3-month-olds 76.4 → 96.9 %).

Four of the day's findings are not about one chain but about how the
published coefficients were calculated. None is in the publications' text;
each was read off the annex and then checked on the printed tables:

- **Steps.** The calculation behind the coefficients moves in steps of about
  nine days from the intake on and takes the transfer rates and S at the
  start of each step (`OPTIONS103.ageStep`, 1/40 year; solve.js has the
  detail). Found from the nuclides whose model does not change with age (Ag,
  Bi, Mo, Se, Co, Ir, Ni, Ru, Sb, Tc, Te, S by injection): integrated
  continuously, a 3-month-old's coefficient is low by an amount that grows
  with the half-life, 0.1 % at 6 h, 0.3 % at 17 h, 1 % at 3 d, 1.2–1.8 %
  from 5 d, falling to 0.5–1 % for long-lived ones; a 1-year-old's by
  0.2–0.35 % and a 5-year-old's by 0.1 %. That is S held for the first days
  and half a step late after them. The step that closes each nuclide's gap
  (against its own adult ratio) is 9.06 d in the median at 3 months
  (quartiles 8.9–9.2, 52 nuclides), 8.9 d at 1 year, 9.2 d at 5 years. With
  the rates held too, the bone seekers follow: Sr-90 at 3 months −1.3 %
  continuous, −0.8 % with S in steps, −0.05 % with both (Ba-133 −1.6, −0.9,
  −0.1; Ra-226 −1.4, −0.8, −0.06; Cs-137 −1.35, +0.2, +0.03). This was the
  3-month shortfall: 142 values more than 1 % low at 3 months, none now.
  Tried and worse: PCHIP through a node at 100 d (overshoots 2 %), the
  slope at 1 year from nodes without the newborn, S held over DCAL's time
  grid (spoils 1 and 5 years), the readings listed on 2026-11-24 before.
- **J per MeV.** With the steps in, the densest 0.004 % of the ratios of
  the 93,570 organ doses at each age lies at 1.001354–1.001376:
  1.602176634/1.6 = 1.001360. The annex has 1 MeV = 1.6 × 10⁻¹³ J (the
  factor of Publication 30); see103.js takes it. DCAL's SEECAL has 1.602 ×
  10⁻¹³ (a single-precision constant in the program): the ICRP 60 system
  keeps the exact value, 0.011 % from it.
- **The rest of the body in a chain** (`OPTIONS103.otherShares`, dose103.js
  `otherParts`). A tissue that some member's model names takes its share of
  another member's activity in "Other" by the reference male's masses, for
  both sexes, the masses straight in age between the phantoms', each share
  with its own S; what is left is spread by the masses of the sex whose dose
  it is. It is what DCAL does in the ICRP 60 system (the `cross` columns).
  Found on Bi-210m, whose one progeny Tl-206 names skin, spleen, red marrow
  and gonads: adult female skin 0.841, spleen 1.045, ovaries 1.205, every
  other tissue 1.024, red marrow 0.967; 10-year-old male testes 0.589 and
  skin 0.934 (the shares and S between 10 and 15 years are each
  interpolated, not their product). With the shares all are 1.000 at the six
  ages in both sexes. The same settles the progeny that name muscle (Sr-82's
  adult female muscle 0.87 and breast 1.20; Ag-113 0.79 and 1.23; Ba-129)
  and radium's chains (Ra-226's adult female skin 0.845, ovaries 1.148).
  Three details the annex needs: thallium, bismuth and polonium in lead's
  chains count as naming bone volume (`boneVolume` in progeny.json: without,
  Bi-210m's adult female rest is 1.013); a chain that names trabecular and
  cortical marrow names all marrow (Ra-226's adult female rest 1.008 →
  1.001); and the masses are straight in age from birth (with the 3-month
  masses by eq. 2.16, Bi-210m's skin at 3 months is 0.96). **Chains headed
  by uranium do without** (`"*shares": false` in the uranium set): the Part 2
  draft prints 24 uranium coefficients per age, and at 10 and 15 years and
  for adults 23 or 24 of the page's round to them without the shares, 19
  with; the fraction of the shares' effect that fits is 0 to 0.1 for U-234,
  0.3 to 0.75 for U-238. No annex covers uranium yet. The Part 3 draft needs
  the shares (Sn-113 Type F at 15 years and adult fits only with 0.5 to 1.1
  of them).
- **Progeny formed in the tracts** (`OPTIONS103.giProgenyFA`). Where an
  element has a higher fA in food, its nuclides formed in the gut or the
  lungs take the fA of its other soluble forms, not the highest as paras 130
  and 132 say: antimony from Sb-124n takes 0.05. With 0.1, Sb-124n's brain
  was 1.50–1.70 and thyroid 1.53–1.75 times the annex's after ingestion; the
  annex gives both ingested forms the same coefficient. The same cleared
  Sb-126m, Sb-128m, Y-95, Nb-88, Nb-89, Nb-89m and Te-117 and most of
  Pb-195m and Pb-197m. Secreted antimony keeps the highest (Sb-124 and
  Sb-125 are 0.4–1 % low otherwise), polonium the 0.1 it had.

In radium's chains (progeny.json, the radium set): thallium, lead, bismuth
and polonium formed in the ST0–ST2 of another progeny take their own pools
(Ra-225's kidneys 1.06–1.13 → 1.00, Ra-228's 1.07–1.08 → 1.00), and
thorium's spleen and skin follow ST1's deposition by age instead of being
fixed fractions of the outflow at every age (Ra-228's spleen up to 1.46 and
skin up to 1.45 in children → 1.00).

Checked and kept: full absorption is fA 0.99 (Tc-99 at 3 months is +1.0 %
with 0.999 and −1.2 % with 0.98, −0.06 % with 0.99); actinium from radium's
soft tissue at 1.386 d⁻¹; shadows of a parent's "Other" as the parent has
it.

Each change started from a nuclide the annex had off, split by chain member
and tissue, fitted to the S coefficients of source regions, checked against
the section's text, and then run against the whole annex and the
publications:

- **Caesium formed in barium's bone volume** (db2f3725). A progeny in its
  parent's bone volume has that bone volume as a source region of its own,
  so its "Other" leaves it out (Publication 158 paras 149–150). Ba-129 by
  injection at 3 months 0.908 → 0.999.
- **Thallium formed in lead's or bismuth's red cells** (337b0c7b) stays in
  thallium's red cells: only thallium formed in a part of the blood the
  thallium model lacks goes to plasma (Publication 137 para 481). Pb-194 to
  Pb-200 were up to 7.5 % low; now 0.993–1.007.
- **Lanthanum formed on barium's bone surfaces** (db582b9d) is on its own
  bone surfaces (Publication 137 para 354; para 356's bone turnover rate only
  for barium's bone volume). Cerium formed from lanthanum takes lanthanum's
  compartments, the soft-tissue pools too where they are lanthanum's
  (`sameOther: 'progeny'`). Ba-140 at 3 months 0.954 → 0.981; Ba-141's liver
  0.95 → 1.00.
- **Iodine formed from tellurium or antimony** (45ab9dcc) has one compartment
  for inorganic iodide in other tissue, the simplified model of Publication 137
  para 135 that para 175 assigns. Its organic iodine keeps iodine's
  age-specific compartments: para 135's adult rates take Te-131m at 3 months
  0.6 % low. Te-134 1.04 → 1.00, Te-132 1.02 → 1.00.
- **Saliva** (e6d5967d) passes the oesophagus by the slow transit alone, as
  material cleared from the airways does (Publication 158 section 2.3.2.3). The
  oesophagus of iodine and technetium: I-128 0.62–0.81 → 1.00, I-134
  0.79–0.88 → 1.00, I-131 0.97–0.99 → 1.00.
- **Gallium formed in zinc's kidneys** (3525c2ba) is in gallium's kidneys,
  which empty into the bladder (Publication 134 para 437 gives it their
  half-time). Zn-72 1.02–1.03 → 1.00; its bladder 0.82 → 0.99–1.02.
- **Rubidium formed from strontium** (b0438f09) follows rubidium's own model,
  with kidneys and liver (Publication 151 Table 22.3; the Part 3 draft's
  Table 20.2 by age), not the condensed model of Publication 134 para 484.
  Sr-80's kidneys 0.26 → 1.00; the organ doses of Sr-80, Sr-81 and Sr-83
  within 5 %, 70–88 % → 99–100 %.

Found on the way: Publication 155's photon SAF from cortical marrow
(C-marrow) to red marrow is 20 to 50 times that from trabecular marrow at
every paediatric age (newborn: 5.7 against 0.12 kg⁻¹ near 1 MeV). It is the
ICRP's own data and the annex has it: Ba-140's red marrow at 3 months comes
from the 0.5 % of its La-140 that lanthanum's model carries into cortical
marrow.

Still open: the list at the end of the next section.

## The adult against the OIR Data Viewer, and the chains (2026-11-24, later)

A second reference for the ICRP 103 system, for adults: the OIR Data Viewer
for Publications 134, 137 and 141 (ICRP's electronic annex for workers) has,
for each of its 572 nuclides, an injection record with the effective dose and
the equivalent doses to 30 organs of both sexes, as float32 (the annex's
organ order: fA, 30 male, 30 female, e, after the label "Injection" in each
IRData/*.ird file). Workers are adults on the same systemic models, and
where a nuclide is in the annex too the viewer's values are the annex's
adult values to four figures or more (261 nuclides; all but 32, which are
the strontium isotopes with rubidium progeny, antimony, zirconium and a few
more whose treatment for the public differs). So it is the annex's precision
for the lanthanides, the actinides, thorium and uranium, of which the
publications for the public print two-figure effective doses only. It stays
out of the repository like the annex; the tools read a local copy.

| adult, injection, 572 nuclides | before | after |
| --- | --- | --- |
| e more than 0.5 % off | 228 | 6 |
| e more than 1 % off | 121 | 2 |
| e more than 5 % off | 22 (up to 1.47) | 0 (1.023) |
| organ doses more than 2 % off, of 32,032 | 8,677 | 245 |
| organ doses more than 5 % off | 5,235 | 91 |

The annex at the six ages: organ doses more than 5 % off 2,842 → 796 (of
561,420; more than 2 % off 6,778 → 2,256), effective doses more than 1 % off
30 → 19 (of 10,026). Printed two-figure coefficients: the page's value
rounds to the printed one for 92.5 → 97.2 % of the reference file's 4,104
and 97.3 → 97.6 % of the Part 3 draft's 1,146.

What was found, each from a nuclide that was off, split by tissue and fitted
to source regions as before:

- **A lanthanide formed from another had lanthanum's model.** The
  lanthanide set of progeny.json wrote its entries as "lanthanide:La", which
  gives an element lanthanum's rules and lanthanum's model, liver 50 %.
  Thulium from 167Yb had 41 % of its transformations in the liver; 148Tb,
  whose 148Gd is an alpha emitter, was 1.46 in e and 6.9 in liver; 44
  lanthanide nuclides were off by it. Each entry now has the rules and its own
  model (Publication 141 para 86). All lanthanides but 129La agree.
- **Gadolinium's adult liver rate.** The draft's Table 9.2 prints blood to
  Liver 1 as 5.82 d⁻¹ for adults, europium's value, where its Table 9.1 and
  Publication 141 give 15 %, 3.49 d⁻¹ (with 5.82 the outflow from blood is
  35.6 d⁻¹, not 33.3). 148Gd's liver was 1.615, every gadolinium nuclide 3 to
  11 % high in e; with 3.49 they agree, and 153Gd's printed values 34 → 36 of
  36.
- **Plutonium as a progeny: spleen and skin had no way out.** The added
  compartments leave "as ST1 does", and plutonium's ST1 returns to Blood 2,
  not to the Blood 1 that feeds it, which the code looked for: rate 0. 238Np's
  spleen was 12.3 and its skin 10.5 times the viewer's (238Am, 238Cm, 242Cm,
  242Am alike). progeny103.js now copies the outflows of the compartment the
  added ones are taken from.
- **Marrow.** A model with the marrow of trabecular and cortical bone has
  all marrow there: red and yellow marrow are no part of its "Other"
  (`OPTIONS103.marrowNamed`). 225Ra's tissues outside actinium's named ones
  0.952–0.987 → 0.998–1.000 in the annex; 241Am, 244Cm, 237Np, 238Pu,
  239Pu and 230Th had 7 to 13 of their printed values off each, now none
  or one.
- **Actinium as radium's progeny** takes 0.13 and 0.043 d⁻¹ to skin and
  spleen (para 714's shares to two figures: the annex's 225Ra, spleen and
  skin 0.93 → 1.00), and, formed in the pools of radium that itself grew
  in, keeps its own pools as the other members of the set do (229Th: every
  tissue of the rest 0.79, liver 1.065 → 1.000).
- **Adult ages.** 25 years for actinium, protactinium, berkelium to
  fermium, the lanthanides and aluminium (printed values at 15 years:
  lanthanides 98 → 111 of 114, Bk–Fm 10 → 20 of 20; 227Ra exact). And a
  progeny has its adult rates from the adult age of the element taken in
  (`OPTIONS103.chainAdult`): niobium formed from 93Mo from 20 years (bone
  surface 0.86 and red marrow 0.94 at 15 years and for adults → 1.00;
  90Mo, 200Bi, 201Bi, 203Bi, 203Po follow).
- **Gallium formed from zinc** takes half as much again to bone surfaces
  before adulthood, the rule of zinc's own model and of gallium's in the
  Part 3 draft (para 182): 72Zn's red marrow 0.94–0.96 and bone surface
  0.89–0.93 in children → 0.98–1.02.
- **Bone volume of a progeny model.** Thallium, bismuth and polonium as
  progeny in lead's chains name bone volume whether or not the chain puts
  anything there (`OPTIONS103.progenyBoneVolume`). 210Bi: the kinetics are
  the same at every age, yet the tissues polonium does not name were 4.9 %
  low at 3 months, 5.7, 6.9, 7.4, 7.6 % at 1 to 15 years and 7.7 % for
  adults: the mineral bone's share of the rest of the body. With it out of
  polonium's "Other", every tissue is 1.000–1.001 at every age (585 organ
  doses more than 5 % off → 0).
- **Radium formed in thorium's bone volume** is "produced in
  non-exchangeable bone" (Publication 137 para 812): it leaves at that
  part's rates but stays in thorium's compartment
  (`OPTIONS103.nonexchAt`), so that the actinium and thorium it decays to
  are in their own bone volume, which empties into marrow. 232Th: red
  marrow 0.955 → 0.999, e 0.986 → 0.999; printed 15 → 29 of 30; 229Th 24 →
  30 of 30. Radium that reaches its own non-exchangeable bone the usual
  way is as before (228Ra, exact in the annex).
- **Americium formed in plutonium's Liver 3** stays in the liver, in its
  own Liver 2: with the marrow rule in, 241Pu's liver was 0.877 and its e
  0.967 of the viewer's and 25 of its 48 printed values agreed; now 0.999,
  1.000 and 48. Uranium formed there goes to blood (236Pu: 1.000 so, 1.14
  kept). Plutonium's liver compartments keep the draft table's names, Liver
  1 to 3: with Publication 141's (Liver 0 to 2) 241Pu fits too, but 234Pu's
  liver is 0.51 and 242Cm, whose 238Pu forms in curium's Liver 1 and 2, 2 %
  high.
- **The actinides' own pools.** In the actinide, uranium and thorium sets,
  as in the radium set: formed in the ST0–ST2 of another progeny, a member
  takes its own pool of the same name; the chain parent's pools stay
  foreign. 241Np (whose dose is the 241Am its 241Pu forms), 249Cm, 255Cf,
  248mBk, 236mNp: muscle 0.46–0.78 → 1.00–1.01.
- **Which members count.** The tissues a chain names are those of the
  members the published calculations carry, not of every member the
  cut-off keeps (`OPTIONS103.carried`, chain.js `carriedMembers`): a
  thousandth of the chain's energy over 50 years, with the alpha energy
  weighted by 20 or without. Read off the adult female's skin, which is
  1.20 too high when a member that names skin is counted and was not there,
  and 0.83 when it was there and is not counted. Not carried: 239Pu after
  243Cm (0.0008 either way), 230Th after 234U, 234U after 238Pu, 248Cm
  after 252Cf, 235mU after 239Pu (no energy). Carried: 237Np after 237U
  (0.0045 weighted, 0.0002 not), 234U after 234Np, 148Gd after 152Dy,
  245Cm after 249Cf (0.002), 207Tl and 209Pb at the end of alpha chains
  (0.0008 and 0.0004 weighted, 0.014 and 0.007 not). No single measure
  separates the two lists; the larger of the two shares does.
- **Uranium takes the shares** of the rest of the body like every chain:
  238U, 235U, 233U, 232U, 230U have the adult female's skin at 0.83–0.95
  and her ovaries at 1.03–1.19 without, 1.00 with. The set did without
  since the morning because the Part 2 draft's printed values fitted so;
  what had spoilt them was 234U's 230Th, which is not carried. Printed
  uranium now 238U 48 of 48 (47), 234U 48, 235U 46.

Still open: the list at the end of the next section.

## Radon and thoron against the annex (2026-11-24, last)

Radon was half of what was left in the annex. Rn-222 as a gas and by
ingestion and Rn-220 as a gas, organ doses of both sexes at the six ages:

| | rms of ln(page/annex) | more than 5 % off | e |
| --- | --- | --- | --- |
| Rn-222, gas | 11.0 → 0.9 % | 175 → 0 | 0.977–1.007 → 0.998–1.001 |
| Rn-222, ingestion | 10.9 → 1.1 % | 233 → 0 | 0.987–1.018 → 0.997–1.000 |
| Rn-220, gas | 4.1 → 0.6 % | 32 → 0 | 0.999–1.004 → 0.998–1.002 |

The annex as a whole: organ doses more than 5 % off 796 → 336 (more than 2 %
off 2,256 → 1,584), effective doses more than 1 % off 19 → 13 values (Ca-41,
Po-206 and Po-210 at 3 months, Te-118 for adults). The printed gas and
ingestion coefficients of Tables 32.6 and C.7: 11 of 18 → 18 of 18 round to
the page's; all printed values 97.2 → 97.4 %. The OIR Data Viewer does not
have radon; nothing in it moved.

After the gas is inhaled, 73 % of the chain's transformations are in fat
(82 % in the adult female), 7–10 % in yellow marrow, 4–8 % in other tissue:
what the short-lived progeny do where they are formed decides the organ
doses. Publication 137 paras 652–654 give them the models of lead's chains
with fat and breast compartments added, and rules for the air of the lungs
and for blood only. Read off the annex, variant by variant
(`rn/rnscore.mjs` in the notes):

- **Radon's liver and kidneys are the progeny's own** (identify in the radon
  set). Formed there, lead, bismuth and polonium are in their Liver 1 and
  Kidneys 1; the four compartments of para 652 were added so that every
  compartment of radon's model has its counterpart. Sent to blood at ST0's
  rates (bismuth 66.5 d⁻¹, which takes 57 % of 214Bi away before it decays),
  the liver was 0.87 at 3 months and 1.13 for adults, the kidneys 0.96 and
  1.38, the tissues of the rest 1.03 and 1.17–1.21. Radon's "Other" stays
  foreign: with bismuth leaving it at 200 d⁻¹ the kidneys are 1.07 and muscle
  0.96.
- **Yellow marrow like fat.** Publication 158 added two yellow marrow
  compartments to the model of Publication 137; an adult's hold 10 % of the
  radon (a 3-month-old's as much as the red marrow's). A progeny formed
  there leaves at the rate of its intermediate soft tissue, as from the fat
  compartments (lead 0.004161, bismuth 0.034657, polonium 0.099021, thallium
  2.5 d⁻¹). At ST0's rates, red marrow and bone surface were 0.98 at 3
  months falling to 0.78 and 0.83 for adults; held there for good, 1.16 and
  1.21 for adults, because the 210Pb then stays for decades. Any slow
  release fits (lead at 0.004 to 1 d⁻¹: 0.99–1.01).
- **The breast's inflow by age.** The progeny's uptake to the two breast
  compartments is para 653's for adults, and at other ages in proportion to
  the share of the cardiac output that radon's model gives the compartment
  (`shareOf` in a carve; a 3-month-old's glandular breast has 0.018 of the
  adult's share). With the adult's inflow at every age the breast after
  Rn-220 was 1.12, 1.08 and 1.05 at 3 months, 1 and 5 years, and after
  ingested Rn-222 1.06 at 3 months. The fat compartments' share is 4.0 % at
  every age.
- **Progeny formed in the stomach move on with its contents**
  (`OPTIONS103.contentsTransit`): at radon's own rate, 15.2 d⁻¹ in the
  female from 15 years where the tract's is 20.6. At the tract's rate her
  stomach after ingested Rn-222 was 0.87, her small intestine 1.11 and every
  systemic tissue 1.05–1.08: more of the 214Pb left the stomach before it
  decayed.
- **A side branch is no member.** `carriedMembers` kept what leads to a
  carried member, and 218At, on a branch of 0.02 % of 218Po that joins
  214Po again, was kept for it. Astatine's own model names thyroid,
  salivary glands and stomach wall, which then took shares of radon's
  "Other": a 3-month-old's thyroid 1.06 and salivary glands 1.09, the adult
  female's 0.86 and 0.83, her stomach 0.85. A member now counts for what is
  below it only if a thousandth of that comes through it (the products of
  the branching fractions). 218At, 218Rn and 210Tl are out of radon's
  chains, 219At, 215Bi and 211Po out of 227Ac's.
- **The female's shares.** Radon has a model for each sex, and the female's
  skin, spleen and ovaries at 15 years and for adults tell whose masses
  give her shares. Female over male dose, 15 years and adult: after Rn-222
  1.24, 1.13, 1.31 and 1.30, 1.21, 1.51 in the annex; 1.24, 1.12, 1.30 and
  1.30, 1.20, 1.53 by her own masses; 1.12, 1.00, 1.09 and 1.23, 1.08, 1.22
  by the male's. After Rn-220: 1.23, 1.06, 1.08 and 1.43, 1.20, 1.56 in the
  annex; 1.23, 1.06, 1.08 and 1.43, 1.20, 1.57 by the male's; 1.35, 1.15,
  1.32 and 1.51, 1.29, 1.92 by her own. Each fits to a per cent, and they
  are opposite. Not the male's model for thoron (her breast would be 0.25 of
  the annex's); not lead and bismuth without their added tissues (skin 1.13,
  red marrow 0.85–0.95 in both sexes); not polonium decaying in place
  (kidneys 0.70). The radon set lists the nuclides that take her own
  (`"*sexShares"`: Rn-222); `OPTIONS103.sexShares` is the male's.
- progeny103.js: a spec that starts `from` another keeps that spec's
  identifications and adds its own (it replaced them; astatine's polonium,
  the one spec that had both, repeated the lead set's).

Still open: the list at the end of the next section.

## The rest of the open list (2026-11-25)

What the three passes before left open, taken largest first. The annex as a
whole: organ doses more than 5 % off 336 → 2 (the bone surface of a
1-year-old after inhaled Nb-91, both sexes), more than 2 % off 1,584 → 113,
more than 1 % off 5,047 → 2,259 of 561,420. Effective doses more than 1 %
off: 13 → 14 values, all of them 3-month-olds (Ca-41, Ca-47, Po-206,
Po-210). The OIR Data Viewer: e within 0.5 % for 566 → 567 of 572 nuclides,
organ doses outside 2 % 245 → 157 and outside 5 % 91 → 64 of 32,032, of
which 61 are Sr-80 to Sr-83. Printed values that the page's round to: 97.4 %
of 4,104 and 97.6 % of 1,146 as before (69 values moved; one more is off,
Cs-137 ingested in insoluble form at 15 years, 1.451e-9 against a printed
1.4e-9, where the annex gives 1.448e-9).

| | organ doses more than 5 % off | more than 2 % off | what it was |
| --- | --- | --- | --- |
| Te-118 | 138 → 0 | 693 → 0 | antimony formed in tellurium's red cells |
| Bi-214, Pb-214 | 65 and 35 → 0 | 234 and 86 → 0 | the pools of lead that is itself a progeny; the adult age of bone turnover |
| Pb-197m, Pb-195m | 35 and 16 → 0 | 100 and 60 → 0 | mercury's model |
| Se-70, Se-72 | 37 and 8 → 0 | 106 and 104 → 0 | the tissues that only the members before a progeny name |
| Ni-56 | 0 | 30 → 0 | cobalt formed in nickel's kidneys |
| Ca-47 | 0 | 20 → 3 | scandium's model by age |
| Cs-137 | 0 | 8 → 0 (more than 1 %: 144 → 0) | 137mBa's pool in adipose tissue |
| La-129 and the other eleven lanthanum nuclides (viewer) | 17 → 0 | 50 → 0 | barium and caesium on bone surfaces; the tissues only lanthanum names |

One find is a rule of the engine for every chain; the others are in
progeny.json.

- **The tissues that only the members before a progeny name are no part of
  its rest of the body** (`OPTIONS103.ancestorTissues`, dose103.js
  `namedBefore`). They hold what is formed there; what the progeny's own
  model spreads from blood does not go there. Publication 151 describes its
  progeny models so (Annex B: the element's model with compartments added
  for the tissues of the models it is linked to). Tissues that a later member
  names still take their share of an earlier member's rest of the body, as
  before. Two independent cases show it. Arsenic's model has no pancreas,
  spleen or gonads, selenium's has: Se-70 by injection had pancreas
  1.04–1.07, spleen 1.04–1.06 and testes up to 1.06 of the annex, Se-72
  pancreas and spleen 1.03–1.05; with the rule 0.994–0.998, and e 1.000 and
  0.998–0.999.
  And La-129 against the viewer, whose Ba-129 and Cs-129 lack lanthanum's
  liver, kidneys, marrow and gonads: salivary glands 0.84, thymus 0.88,
  breast 0.89 and testes 1.09 without the rule (the bone surfaces already
  set right, below), every tissue 1.000–1.005 with it. Nothing else in the
  annex moves by it but radon (red marrow after ingested Rn-222 1.03 → 1.00
  at 5 and 10 years; muscle and brain, 0.98–1.02 before, 1.00–1.02 now),
  I-118 and I-119 (6 and 2 values more than 1 % off → 0) and Cs-137.
- **137mBa formed from caesium has a pool in adipose tissue.** Publication
  137 para 317 gives it "a set of compartments representing extracellular
  fluids of each of the soft tissues addressed in the model for caesium" and
  then lists 15 of them and other soft tissue; adipose tissue, with 5 % of
  the cardiac output in its Table 6.4, is not on the list. With the adipose
  tissue's 5 % in a pool of its own (9.2 d⁻¹; 7 %, 12.88 d⁻¹, to other soft
  tissue), breast, salivary glands, thymus and gonads after Cs-137 are
  1.000–1.006 of the annex; counted in the other soft tissue they were
  0.979–0.994. (Left there under the new rule they come out 1.01–1.03: the
  rule takes caesium's adipose tissue out of barium's rest of the body.)
- **Lead's chains: the pools of a member that is itself a progeny**
  (`sameOther: 'progeny'` for thallium, lead, bismuth and polonium of the
  lead set, as the radium set has it). After ingested Bi-214 the Pb-210 it
  leaves gives three quarters of the dose to the gonads, and that lead is a
  progeny: its Bi-210, formed in lead's ST1 and ST2, was sent to blood as
  from a place bismuth's model lacks and mostly excreted. Kept in bismuth's
  own pools, Bi-214 by ingestion goes from 3.1 % rms (24 values more than
  5 % off) to 0.4 % (0) and Pb-214 from 1.7 % to 0.2 %; testes 0.87–0.94 →
  0.98–1.00. Where lead is the nuclide taken in (Pb-210) nothing changes,
  and that agrees as before. The radon set starts from the lead set and has
  the rule with it: the testes of boys after ingested Rn-222 0.95–0.96 →
  0.99, skin 0.98–0.99 → 1.00, thoron's kidneys 1.03 → 1.02.
- **Bone turnover is adult from the adult age of the element taken in**
  (`OPTIONS103.chainAdult` now sets it with the progeny's own rates). After
  ingested Bi-214, with bismuth adult from 20 years, the Bi-210 and Po-210
  formed in lead's bone volume left it at a turnover rate still between the
  15-year-old's and the adult's until 25: bone surface 0.990 at 15 years and
  for adults, skin and gonads 1.02–1.03 at 15 years; now 0.999 and 0.99.
- **Mercury formed after lead follows mercury's own model** (the lead set's
  Hg: the divalent-mercury model of the Part 3 draft, 24 d⁻¹ out of Plasma
  1 with 30 % to kidneys and the liver emptied to the small intestine with
  a half-time of 4 d), without its brain compartments and with red marrow,
  skin, testes and ovaries taking para 479's shares (3 %, 0.2 %, 0.03 %,
  0.01 %) from Other 1. Pb-197m and Pb-195m are the annex's only lead
  chains with mercury. With para 479's model (399 d⁻¹ out of plasma read
  from its "16.636 h⁻¹", which it calls a half-time of 1 h; 35 % to kidneys;
  spleen 0.6 %, bone surfaces 1 % each) Pb-197m inhaled as Type F had
  kidneys 1.07–1.10, liver 1.04–1.07 and spleen 1.04–1.09, Pb-195m kidneys
  1.10–1.14; now both are within 0.4 % by injection, ingestion and
  inhalation but Pb-195m's kidneys (1.006–1.009) and the spleen (0.99–1.00).
  Each part was tried alone: para 479's model at 16.636 d⁻¹ leaves the
  kidneys at 1.06–1.09; a spleen compartment with 0.6 % puts the spleen
  4–9 % high; bone surfaces put the bone surface up to 1.7 % and red marrow
  up to 1 % high; the
  brain compartments put a girl's brain 3 % off at 5 and 10 years; without
  red marrow and gonads those are 3–7 % low. Gold formed in mercury's
  kidneys or liver is in gold's own (paras 477 and 479 identify both with
  lead's). The viewer has para 479's model: against it the page was within
  0.2 % before and has liver and spleen 0.98 now. Thallium, mercury and
  gold after lead are the same kind of case as rubidium after strontium:
  the calculation for the public has the element's own model where the OIR
  section gave a model made for the chain.
- **Scandium formed after calcium follows scandium's own model by age** (the
  Part 3 draft's Section 10; the model of Publication 134 paras 247–257 is
  its adult column). A 3-month-old's bone surfaces lose scandium at the bone
  turnover rate of that age, 0.0082 d⁻¹, and 3.7 % of the Sc-47 formed
  there leaves before it decays; with the adult's rates none did. Ca-47's
  liver, kidneys and spleen at 3 months 0.96–0.97 → 1.014–1.016, as its
  other tissues there (calcium's own 1 % at 3 months, below); at 5 to 15
  years 1.007–1.010 → 1.000–1.004.
- **Cobalt formed in nickel's kidneys is in cobalt's kidneys**: nickel's
  Kidneys 1 and Kidneys 2 are cobalt's urinary path and other kidney tissue.
  As a place cobalt's model lacks, the Co-56 formed in Kidneys 1 went back
  to blood at 0.099 d⁻¹: Ni-56's kidneys 1.030–1.038, liver 1.008, e
  1.005–1.006; now 1.000 throughout.
- **Antimony formed in tellurium's red cells is in antimony's red cells**
  (Publication 137 para 177 calls only tellurium's liver and other soft
  tissue ambiguous), and tellurium formed in antimony's is in tellurium's
  (para 134). Sent to plasma, Sb-118 (3.6 min) left the blood with the
  plasma's antimony: Te-118 by injection had the bladder at 1.10–1.19, lungs
  and spleen 0.94–0.95 and e 0.987 for adults, in the annex and the viewer
  alike. Te-118 3.98 % rms → 0.07 %, Te-119m 0.60 → 0.06 %, Sb-127 0.72 →
  0.02 %.
- **Barium formed on a lanthanide's bone surfaces is on barium's own**, and
  caesium formed on barium's leaves at caesium's rate, as the barium set has
  it (Publication 141 para 86 sends both to blood at 1000 d⁻¹). La-129's
  bone surface 0.81 of the viewer's → 1.00.

Tried and not kept: gallium's own model of the Part 3 draft for gallium
formed from zinc (Zn-72's red marrow 0.65–1.07); a spleen compartment for
mercury with 0.05 % of the outflow, which would fit (no source for the
number); for polonium, reabsorbing what the liver secretes with f_A 0.1 at 3
months instead of 0.2 (right for Po-206, 4 % low for Po-210); other
interpolations of the photon SAFs in energy for the bone surface of infants
(linear, log-log, PCHIP in ln E: none gives the signs below).

Still open:

- **Bone surface of 3-month-olds and 1-year-olds** after nuclides that emit
  X-rays of 6 to 35 keV: Fe-55 and Ni-59 0.98 and 0.97, Ba-133 0.98 and
  0.95, Nb-91 1.02 and 1.05 (1.06 inhaled as Type M). From 5 years on all
  are 1.000. (This entry went on to say that the cause lay in the photon
  SAFs themselves "and not in how they are interpolated". That was wrong: it
  was read off the wrong rows of the SAF files. The cause is the
  interpolation in age; see the next section.)
- **3-month-olds of calcium, polonium and zinc.** Ca-41, Ca-45 and Ca-47
  1.010–1.015 in e, every tissue 1.00–1.02 (strontium, barium and radium,
  with the same structure, are right); Po-206 to Po-210 1.009–1.014, the
  heart wall 1.02, skin and testes 1.01; Zn-65 1.007.
- **Radon's kidneys.** 0.96–0.97 after the gas at every age, 0.98 by
  ingestion; 1.02 after thoron at 3 months and 15 years. Ra-226's kidneys
  0.96 for intakes at 15 years, 0.98 at 10 years.
- **Zn-72 and Ca-47 at 10 and 15 years:** thymus 0.97–0.98, thyroid
  0.98–0.99; Zn-72's red marrow 0.98 at 10 years and bone surface 1.01–1.02
  from 5 to 15 years.
- **Bi-214 and Pb-214 by ingestion:** gonads 0.984–0.997, skin 0.989–0.998.
  Mercury's spleen after lead 0.4–0.9 % low; Pb-195m's kidneys 1.006–1.009.
- **Ru-106 inhaled as Type S:** spleen 0.98–1.03 (not looked at).
- Against the viewer only: **240U** (liver 0.93), **235mU** (the female's
  skin 0.94: its 235U is of the parent's element and has the parent's model
  here), **uranium's bone** (238U, 235U and 233U: bone surface 0.97–0.98),
  every uranium value 0.2 % high; **iodine and tritium** 0.3 % and 0.15 %
  high at every age.

## How the reference calculates, not what it models (2026-11-25, later)

What the pass above left open, taken up again. Two of the finds are in the
progeny models; the others are in how the published calculation was done:
how it interpolates in age, how it integrates a beta spectrum, how long its
steps are and how many figures its rates have. The annex as a whole: organ
doses more than 5 % off 2 → 0, more than 2 % off 113 → 37, more than 1 %
off 2,259 → 349 of 561,420. Effective doses: none of the 10,026 is more
than 0.5 % off (47 were, 14 of them more than 1 %); within 0.1 % are
97.9 %, where 78.0 % were; the worst is Pb-210 by injection at 5 years,
0.37 % low. The OIR Data Viewer: e within 0.1 % for 486 → 559 of 572
nuclides, organ doses outside 2 % 157 → 98 and outside 5 % 64 → 60 of
32,032, all 60 of them Sr-80 to Sr-83. Printed values that the page's round
to: 98.9 % of 4,104 (97.4 % before; 67 more round to the printed value, 6
no longer do) and 98.5 % of 1,146 (97.6 %; 14 more, 3 no longer). Those
that no longer do are within 0.1 % of the rounding edge.

| step | organ doses more than 1 % off | more than 2 % | more than 5 % | e within 0.1 % |
| --- | --- | --- | --- | --- |
| as committed (c7774f07) | 2,259 | 113 | 2 | 78.0 % |
| S by age, each radiation type on its own spline | 2,010 | 65 | 0 | 78.4 % |
| the marrow's share as trabecular and cortical marrow | 1,950 | 56 | 0 | 78.6 % |
| plutonium after uranium; the ground state of an isomer (viewer only) | 1,950 | 56 | 0 | 78.6 % |
| beta spectra by the cubic through the product | 1,820 | 57 | 0 | 93.2 % |
| steps of one day for calcium, polonium and zinc | 353 | 35 | 0 | 93.9 % |
| iodide to urine 11.84, barium to the adult's colon 20.16 | 353 | 35 | 0 | 97.8 % |
| the other four-figure rates of Publications 134 and 137 | 349 | 37 | 0 | 97.9 % |

- **S by age: each radiation type on its own spline**
  (`OPTIONS103.ageSpline`, dose103.js `colsFor`, solve.js `slopesOf`). From
  1 year on, S is the PCHIP of the reference ages (Publication 158 para
  174). The spline is not additive: the spline of photons plus electrons is
  not the sum of their splines, and the two differ where the two radiations
  change with age in opposite directions. Publication 155's photon SAFs
  from bone surfaces and marrow to the endosteum are several times lower in
  the newborn than at 1 year (T-bone-S to Endost-BS at 10–30 keV: 1.1
  against 11 kg⁻¹ for electrons), the electrons' higher; the total's spline
  then starts off level at 1 year where the electrons' own falls. With one
  spline for the sum, the bone surface after an intake at 1 year was 0.972
  (Fe-55), 0.974 (Ni-59), 0.953 (Ba-133) and 1.047 (Nb-91) of the annex's,
  and 0.98–1.02 at 3 months; type by type all are 1.000. Twenty-three
  nuclides moved, all towards the annex (Ru-106 inhaled as Type S, whose
  spleen was 0.98–1.03, among them).

  The pass above listed this as open and said that it lay "in the photon
  SAFs to endosteum of the newborn and the 1-year phantom … and not in how
  they are interpolated". That was wrong, and so is the same sentence in the
  message of commit c7774f07. The scripts that printed SAF rows for that
  note took row `target × nS + source`, where the files have
  `source × nT + target`; they showed other pairs' values. With the right
  rows the SAFs are as said here, and the cause is the interpolation in age.

- **The marrow's share of another member's rest of the body**
  (`OPTIONS103.marrowShare`, dose103.js `otherParts`). Where a member's
  model has the marrow of trabecular and cortical bone, the chain names
  those two source regions; another member's "Other" then gives the marrow
  its share as T-marrow and C-marrow and not as red and yellow marrow. The
  mass is the same (adult male 3.371 + 0.279 kg against 1.17 + 2.48), the
  S to bone surfaces and to what lies near bone are not. Uranium's "Other"
  beside thorium's marrow: the bone surface after U-238, U-235 and U-233
  was 0.97–0.98 of the viewer's and the female's red marrow 0.98; zinc's
  beside gallium's and calcium's beside scandium's: the thymus after Zn-72
  and Ca-47 at 10 and 15 years 0.97–0.98 of the annex's, the thyroid
  0.98–0.99. All 1.00 now.

- **Plutonium formed after uranium follows Publication 137 para 921**, the
  reduced model that paragraph gives for it (of what leaves blood 30 % to
  ST0, and of the rest 60 % to the liver and 30 % to bone surfaces), not
  plutonium's own model with skin and spleen added. Only U-239 and U-240
  have it: liver 0.968 and 0.934 of the viewer's → 1.001 and 1.002.

- **The ground state formed from an isomer that was taken in is a progeny**
  (`OPTIONS103.sameElement`). Isotopes of one element share kinetics
  elsewhere in a chain; the daughter of the nuclide taken in itself, where
  the parent's section gives its element a model as a progeny, has that
  model and finds the parent's soft-tissue pools foreign. U-235 after
  U-235m then has the skin, marrow and gonads of uranium as a progeny: the
  female's skin 0.944 of the viewer's and the bone surface 0.98–0.99 on
  the parent's kinetics, every tissue 1.000 so. Am-242 after Am-242m: skin
  and the tissues of the rest of the body 1.03 → 0.99–1.01. (With the
  daughter a progeny but its pools identified with the parent's, Am-242m's
  muscle came out 8.7 times the viewer's.)

- **A beta spectrum is integrated as the cubic through its product with the
  SAF** (`OPTIONS103.betaSpectrum`, see103.js `spectrumOnGrid`,
  `pchipIntegral`): E·N(E)·SAF(E) at the spectrum's tabulated energies, the
  integral of the monotone cubic (PCHIP) through those values. ICRP 107's
  spectra have some 100 energies, few where a spectrum bends most; the
  trapezoidal rule over them is 0.14 % off in a spectrum's energy in the
  root mean square over the 955 spectra and up to 0.5 % in one, against the
  mean energies the same data list (the cubic 0.05 % and 0.27 %). The annex
  has five figures and shows which rule is the reference's. By injection, e
  for adults by the trapezoidal rule and by the cubic: H-3 1.0016 and 1.0000
  of the annex's, Y-92 1.0028 and 1.0000, Y-93 0.9985 and 1.0000, Ni-63
  1.0006 and 1.0000. Scaling the trapezoidal sum to the listed mean energy is not it:
  Ru-106, whose Rh-106 spectrum integrates to 0.11 % above its listed mean,
  is then 0.9987 and by the cubic 0.9998. And one case tells the cubic
  through the product from every rule that integrates the spectrum alone.
  Tritium particles held under the lining of the nose and throat (inhaled
  as Type S) reach its basal cells only with the top of the spectrum: the
  SAF from ET2-seq to ET2-bas is 0 at 10 keV, 0.08 kg⁻¹ at 15 keV and 2.4
  at 20 keV, and the spectrum ends at 18.6 keV. Relative to the trapezoidal
  sum that S is 1.037 by the cubic through the product, 1.047 by parabola
  weights at the tabulated energies, 1.11–1.12 by the cubic through N(E)
  alone integrated finely, 1.26 with N(E) linear; the annex's ET dose needs
  1.036–1.037 at every age (0.984–0.993 of the annex's by the trapezoidal
  rule, 1.02–1.04 by the cubic through N(E), 1.000 now).

- **Steps of one day for calcium, polonium and zinc**
  (`OPTIONS103.shortSteps`). The step of the published calculation was read
  off the annex as the step that makes a continuous calculation agree
  (solve.js): 9.0 to 9.1 days. Done again for every injection case with the
  closer engine, the medians of 23 elements lie between 8.9 and 9.3 days at
  3 months (caesium's at 7.0, with fits from 6.4 to 8.1 that follow the
  half-life: something else). Three elements stand apart: calcium at 3
  months 1.0, 1.4 and 1.5 days (Ca-47, Ca-45, Ca-41) and at 1 year 8.3–8.9;
  polonium 1.0–1.1 days (Po-206, Po-208, Po-210) and at 1 year 8.7–10;
  zinc 1.0 day (Zn-65, Zn-69m, Zn-72), at 1 year 1.1–1.3 days, at 5 years
  the step of all. In the nine-day steps their 3-month-olds were 0.7–1.4 %
  above the annex in e, with bone surface, muscle, skin and gonads apart
  from the rest — the list of open cases the passes before could not
  explain by any change of a transfer rate (the best single rate halved the
  spread). In steps of one day every tissue is within 0.1 %, by injection,
  ingestion and inhalation: the nuclides of the three elements had 1,467
  organ doses more than 1 % off, now none. No rule was found that
  tells these cases from the others: not the rates' change with age
  (strontium's change as calcium's do), not f_A (1, 0.6 and 0.2 at 3
  months; all three have 0.5 at 1 year in food, and nothing else in the
  annex has), not the date or the program in the annex's files (one
  program for all; calcium and zinc dated December 2021 with most others,
  polonium October 2023 with lead, bismuth and radium, which have the nine
  days). The table lists them as found: by the element taken in, the age at
  intake before which the steps are one day (calcium and polonium 1 year,
  zinc 5 years).

- **Rates with four figures.** Publication 158's tables print three. Where
  Publication 134 or 137 prints the adult's rate with four, the published
  coefficients are those of the four. Iodide to the urinary bladder is
  11.84 d⁻¹ in Publication 137 Table 5.4 and 1.18E+01 in Publication 158
  Table 25.3: with 11.8 every tissue of every iodine nuclide was 0.16–0.31 %
  above the annex at every age, growing with the half-life (and Te-131,
  Te-133 0.15 %, by their iodine); with 11.84 they are 1.000. Uranium to the
  bladder is 15.43 (Table 15.4), printed 15.4: every uranium value was
  0.16–0.24 % above the viewer's, now 0.00–0.08 %. Barium to the adult's
  colon is 20.16 (Table 7.3), printed 20.2: adult e of Ba-133 and Ba-140
  0.9986 and 0.9988 → 1.000. The same was then done for every rate that the
  two publications' tables print with four figures (56 rates in fifteen
  elements: tritium, carbon, phosphorus, calcium, yttrium, technetium,
  ruthenium, antimony, tellurium, lead, bismuth, polonium, radium, thorium,
  uranium), at every age where the rate is the same at every age or a plain
  multiple of the adult's that the printed values confirm (carbon and
  tritium: 4, 2.5, 2.5, 2 and 1.2 times; yttrium: two thirds and five
  sixths), else for the adult alone. Each new value was checked to round to
  the printed one. Their effect is small: organ doses within 0.1 % of the
  annex 94.3 → 95.2 %. The rates of the other ages are three-figure
  roundings of products that are printed nowhere; barium's were tried by
  the scale the printed values suggest and left (15 years 0.6 % high).

Tried and not kept: the spectrum as a cubic through N(E) with Gauss points
between the tabulated energies (the tritium case above 2–3.5 % high);
scaling the trapezoidal sum to the listed mean energy (Ru-106 0.13 % low);
other caps than 0.99 on f_A = 1 (caesium and technetium fit 0.99, to 0.1 %
per 0.001); caesium adult from 25 years (15 years 0.6 % low);
the adult age of the progeny's own element for Ra-226's kidneys (no
change).

Still open:

- **Radon's kidneys.** 0.96–0.97 after the gas at every age, 0.98 by
  ingestion; 1.02 after thoron at 3 months and 15 years. Ra-226's kidneys,
  which the radon formed in the body brings, 0.96 for intakes at 15 years
  and 0.98–0.99 at the other ages. Of the 349 organ doses more than 1 % off,
  244 are these three nuclides'.
- **Mo-93 and Tc-97 at 3 months and 1 year** (muscle 1 % low), **Sr-82**
  (kidneys 0.98–1.02 by age), **Sb-119, Ag-115, Se-70** (a few values
  1.0–1.3 % off), **Bi-214 and Pb-214 by ingestion** (gonads 0.984–0.997).
- **Effective doses 0.2–0.4 % off:** Pb-210 at every age but 15 years
  (0.3 % low), Pb-202 and Pb-205 at 15 years (0.3 % high), caesium at 3
  months, 1 year and 15 years (0.2–0.3 % high), barium and radium from 5 to
  15 years (0.2 % high), Ni-59 (0.2 % low at every age), Ag-115. The
  children's rates of these elements are three-figure roundings.
- Against the viewer only: Sb-124 and Sb-125 (e 0.4 and 0.6 % high; the
  annex's own values for adults are matched to 0.01 %, so the two
  references differ there) and Sr-80 to Sr-83 (the public's rubidium).

## Radon formed in the body: its progeny in blood (2026-11-25, last)

The kidneys after radon and after Ra-226 were the last organ doses more than
2 % off. Ra-226's are solved; radon's own are narrowed down and still open.
The annex as a whole: organ doses more than 2 % off 37 → 25, more than 1 %
off 349 → 311 of 561,420; the effective doses do not move.

- **A progeny formed from a noble gas in the gas's blood is in its own blood
  at once** (`OPTIONS103.gasBlood`, model103.js `placeSpec`). Radon, xenon
  and krypton formed in the body have the generic model's one blood
  compartment, from which they are exhaled at 1000 d⁻¹ (Publication 137
  para 711). What they decay to there was moved to its own blood at 1000 d⁻¹,
  as "produced in a blood compartment that is not identifiable with a blood
  compartment" of its model (para 484 for polonium). Only Po-218 (3.1 min)
  tells the two readings apart: a quarter of it decays before such a
  transfer, and polonium entering blood is in Plasma 2, from which a fifth
  goes straight to the kidneys. Ra-226 by injection: the kidneys were 0.989,
  0.996, 0.995, 0.982, 0.963 and 0.987 of the annex's at the six ages, and
  the shortfall followed, age by age, the part of the kidney dose that this
  Po-218 brings (most at 15 years, where radium's own uptake to kidneys is
  least); at once they are 1.002, 1.002, 1.002, 1.000, 1.004 and 1.001, by
  ingestion and inhalation alike, and no other tissue moves (every tissue,
  six ages, both sexes: 0.41 % rms → 0.13 %). The OIR Data Viewer says the
  same for the adult: Ra-226's kidneys 0.987 → 1.001. Ra-224, Ra-223 and
  Ra-228, whose polonium lives a fraction of a second, do not notice.

  Radon that is itself taken in has the two blood compartments of its own
  model (arterial, venous), for which Publication 137 para 654 gives the
  transfer of progeny to plasma at 1000 d⁻¹ in so many words. With the
  progeny of both in plasma at once the kidneys after inhaled Rn-222 come
  out 5–6 % above the annex, and with the transfer from both 3–4 % below
  it. (The next section has what holds: the arterial blood alone.)

Still open, radon taken in (Rn-222 as a gas: kidneys 0.963–0.971 at every
age and liver 0.987–0.992; by ingestion kidneys 0.980–0.984; thoron's
kidneys are right). What is known:

- Of the kidney dose after the gas, Po-214 gives 67 %, Po-218 20 % and
  radon itself 4 %; a further 6 % comes from activity in blood by the
  kidneys' own blood content, 1.5 % from Po-210. Only a seventh of it is
  radon decaying in the kidneys with its progeny held there. The rest
  arrives: Po-218 formed in radon's blood and taken up from Plasma 2 (29 %
  of the dose, 34 % by ingestion), and Bi-214 taken up from plasma, which
  comes from the Bi-214 formed in radon's "Other" (42 % of what passes
  plasma), from bismuth's own fast soft-tissue pool (42 %) and from Pb-214
  in plasma (14 %).
- What the annex asks is a redistribution, not a loss: for the adult
  kidneys +3.9 % and liver +1.3 %, the unnamed tissues −0.3 %, which is
  about the same energy.
- No single reading gives it at every age by both routes. Polonium leaving
  radon's "Other" at about 9 d⁻¹ instead of with a half-time of 7 d fits
  the gas at every age (kidneys within 0.6 %) and a fifth to four fifths of
  ingestion, by age;
  bismuth held 7–14 % less in its fast soft-tissue pool fits ingestion (all
  tissues 0.86 % rms → 0.28 %) and half of the gas, but the same pool is
  right to 0.1 % where lead or bismuth is the nuclide taken in. Bismuth
  leaving radon's "Other" at 85–100 d⁻¹ instead of 66.54, which the pass
  before had as a candidate, is out: skin and gonads, which radon's "Other"
  holds, would then be 2 % low. Neither is the absorption of the progeny
  formed in the gut (lead's f_A is
  right to 1 %: the kidneys of a 3-month-old move by 28 % for 20 % of it),
  or fixed fractions of the plasma outflow for the compartments added to
  lead as a progeny (the gonads of children 2–7 % high). (Corrected: this
  list also had "polonium from arterial blood at once" as ruled out,
  because it gave 70 % of what the gas asks and too little by ingestion. It
  was judged as the one cause of the whole gap; it is one of three. See the
  next section.)
- A second, smaller pattern is shared by radon, thoron and the radium
  isotopes whose lead is formed in the body: at 3 months and at 15 years
  the soft tissues are 1–2 % high and bone surface and red marrow 1–2.5 %
  low; at the other ages 0.3–0.6 %.

## Radon taken in: what the papers behind its model show (2026-11-25, after the papers)

Read: Leggett, Marsh, Gregoratto and Blanchardon, "A generic biokinetic model
for noble gases with application to radon", J. Radiol. Prot. 33 (2013)
413–432, and Samuels, Marsh and Leggett, "An age- and sex-specific
biokinetic model for radon", J. Radiol. Prot. 43 (2023) 041502. Neither says
more about the progeny than Publication 137 does. But the second prints, for
the adult male after inhaled Rn-222, Rn-220 and Rn-219, the doses to six
tissues with Publication 137's radon model and with Publication 158's, each
from radon alone and with its progeny (its Tables 6–8). The annex has neither
the older model nor radon alone. None of the paper's values are in this
repository; the comparison is run from private tools.

What the tables show:

- With progeny and Publication 158's model the paper's values are the
  annex's adult male to three figures (lungs apart, 1–2.5 % higher in the
  paper), so the paper's other columns say how the annex was calculated.
- **Radon alone is right.** With Publication 137's model, whose rates are
  printed with four figures, the page's engine gives the paper's doses
  within 0.3 % in the five tissues other than the lungs. With Publication
  158's, whose tables have three figures, it is 0.2–0.8 % low in each of
  them, 0.5 % on average, for all three isotopes (the adult's uptake from
  the air of the lungs is 1043 d⁻¹ with four figures and 1.04E+03 in the
  table). The whole kidney gap was therefore in the progeny. (The lungs:
  within 0.5 % after Rn-222 and Rn-220, but 13 % lower here than in the
  paper after Rn-219, with either model. The annex has no Rn-219, and its
  lungs after the other two are the page's within 0.3 %.)
- **Radon's arterial blood is the progeny's own blood** (progeny.json, the
  radon set: `identify` "Rn:Blood-A"). With Publication 137's model, for
  which that publication gives every rule, the kidneys with progeny were
  0.979 of the paper's while breast, red marrow, bone surface and liver were
  within 0.3 %, and only after Rn-222: the route of Po-218 (3.1 min) from
  blood to Plasma 2 and from there to the kidneys. With what radon decays to
  in arterial blood in the progeny's blood at once, and the 1000 d⁻¹ kept
  for venous blood: 1.004. The same reading puts the Pb-211 that Rn-219
  leaves in arterial blood (its Po-215 decays where it is formed) in lead's
  plasma: the bone surface after Rn-219 0.987 → 0.999 of the paper's
  (`identify` "Po:Plasma 2" for lead). In the annex the kidneys after
  Rn-222 as a gas go from 0.963–0.971 to 0.986–0.997 at the six ages, both
  sexes. Venous blood at once as well would give 1.07 with Publication
  137's model; two fifths of the venous blood's and none of the arterial
  would fit that model as well, but give 2 % too much by ingestion for
  adults in the annex.
- **Lead leaves a soft tissue that its model does not have at 7.39 d⁻¹ at
  every age** (the lead and radon sets: `unid.soft`). Publication 137 para
  482 gives 7.39 d⁻¹ as "the highest rate of transfer to plasma in the lead
  model", and the page used the rate of lead's fast soft-tissue pool at each
  age, which is 5.28 d⁻¹ at 3 months and 5.32 at 15 years. Thoron's children
  in the annex settle it, tissue by tissue: at 3 months the change is kidneys
  −2.2 %, muscle −1.1 %, red marrow +1.3 %, bone surface +2.0 % where the
  annex asked −1.8, −1.3, +1.3 and +2.0 %; at 15 years −2.3, −1.0, +1.3 and
  +2.5 % for −2.3, −1.7, +1.0 and +2.6 %. This is the "second, smaller
  pattern" of the section before.

The annex as a whole: organ doses more than 1 % off 311 → 160 and more than
2 % off 25 → 3 of 561,420 (Sr-82's adult kidneys twice, Bi-213's testes at
10 years); Rn-220 45 → 0 more than 1 % off, Rn-222 157 → 57 (none more than
1.5 % after the gas, 2.0 % by ingestion), Ra-223 4 → 0. The effective doses
do not move (97.9 % within 0.1 %). Of the printed coefficients only radon's,
thoron's and Ra-226's move, by 0.07 % at most; the OIR Data Viewer's adults
by injection are unchanged.

Still open (all three closed in the next section):

- After the gas, kidneys and liver about 1 % low with Publication 158's
  model, where with Publication 137's they are 0.3 % high. From the older
  model to the newer the progeny passing through blood fall by 7 % here
  (radon's "Other" holds 9 % less) and by about 3.5 % in the paper's
  figures. Not it: a release from the yellow marrow that the newer model
  adds, or from its red marrow (red marrow and bone surface would be
  0.7–1.6 % low for 1 % in the kidneys).
- By ingestion, kidneys 0.984–0.994 and muscle and brain 1.006–1.019, most
  at 3 months. There nine tenths of the lead in blood is Pb-214 formed in
  the stomach and absorbed from the small intestine, and what radon forms in
  its own tissues hardly counts.
- The three-figure rates of Publication 158's radon tables (0.4 % in every
  tissue). The rates follow from blood flows, volumes and partition
  coefficients; not rebuilt, the reference masses of each age would be
  needed to more figures than the paper gives.

## What was left after radon: five rules (2026-11-25, night)

Against the annex: organ doses more than 1 % off 160 → 32 and more than
0.5 % off 1,253 → 238 of 561,420, none more than 2.1 %; within 0.1 %
95.3 → 96.6 %. Effective doses within 0.1 % 97.9 → 98.4 %, within 0.2 %
99.4 → 99.6 %. OIR Data Viewer: effective doses within 0.1 % 97.7 → 97.9 %.
The printed coefficients round as before (98.9 % and 98.5 %).

- **The rest of the body is one source** (`OPTIONS103.otherSAF`, see103.js
  `otherPhantom`). Its S was the mass-weighted mean of the S of each
  target–source pair, each pair interpolated in energy on its own. The
  reference averages the SAFs of the tissues that form it at the tabulated
  energies and interpolates that mean. The monotone cubic is not linear in
  its data, so the two differ where the curves have different shapes: below
  50 keV a tissue's SAF from itself falls with energy and that from its
  neighbours rises. Above, they agree to 0.01 % (Cs-137: no change). Mo-93
  (X-rays of 16.5–18.6 keV, spread through soft tissue) by injection: muscle
  was 0.990, 0.987, 0.994, 0.996, 0.998 and 1.000 of the annex's at the six
  ages, the prostate 0.989 at 1 and 15 years, lymph nodes 0.990 at 10 years,
  salivary glands 1.010 there; the ratio of the two ways is 1.013, 1.006,
  1.005, 1.003 and 1.000 for muscle in the phantoms of 1, 5, 10 and 15 years
  and the adult, 1.011 and 1.013 for the prostate at 1 and 15 years, 1.015
  for the lymph nodes and 0.990 for the salivary glands at 10 years. Mo-93
  31 → 0, Tc-97 8 → 0 and Sb-119 12 → 0 values more than 1 % off. What gave
  it away: liver and kidneys, which Mo's model names, were exact; only
  targets inside "Other" were off, most where the body is small.

- **Radon's rates with more figures than printed** (elements.json, Rn).
  Tables 32.4 and 32.5 have three figures. The rates that follow from
  reference values are rebuilt: RT-air → Blood-A = F × 1440 × 0.43 / V(air),
  Blood-V → RT-air = F × 1440 / (0.73 V(blood)), Blood-A → fat, kidneys,
  liver, bone volume and red marrow = the share of cardiac output × F × 1440
  / (0.27 V(blood)), Blood-A → Other the rest of that flow, and RT-air →
  Environment = ln 2 / T for T = 4.5, 5, 8, 11 and 17 s before adulthood (the
  adult keeps Publication 137's 2600 d⁻¹, which fits better than ln 2 / 23 s).
  F = 0.83, 1.2, 3.4, 5.0, 6.1 and 6.5 (male) or 5.9 (female) l min⁻¹; blood
  0.36067 l at 100 days (382.31 g / 1.06, the mass by body mass between the
  newborn's 290 g and the 530 g at 1 year), then 0.5, 1.4, 2.4, 4.5 or 3.3,
  5.3 or 3.9 l; V(air) = FRC × 3.858 / 3.30. All 132 rebuilt rates round to
  the printed ones; for 100 days the printed rates leave 0.36060–0.36079 l of
  blood with 0.83 l min⁻¹. The mean offset of all tissues from the annex by
  age went from 0.02, −0.33, 0.01, −0.23, 0.23 and 0.09 % to −0.04, 0.01,
  −0.03, −0.08, 0.00 and 0.02 % (the gas, with the bismuth rule below at
  282 d⁻¹); radon alone against the 2023 paper's adult male 0.993–0.998 →
  0.998–1.002. The tissue-to-blood rates stay as printed.

- **Bismuth as a progeny of radon: blood to ST0 at 279 d⁻¹** (progeny.json,
  the radon set: `{op: 'set'}`). Its own model and bismuth as a progeny of
  lead have 300. No source says 279. What says it: after the rules of the
  section before, the annex still asked for kidneys and liver up and the
  unnamed tissues down by amounts that one number explains for the gas,
  for ingestion and for thoron, at every age and in both sexes. By
  ingestion, where it is largest, kidneys asked +1.66, +1.33, +1.34, +1.21,
  +0.66 and +0.83 % at the six ages and muscle −1.82, −0.87, −1.00, −0.69,
  −1.32 and −0.55 %; 282 gives +1.72, +1.34, +1.31, +1.27, +1.16 and +1.04 %
  and −1.63, −1.17, −1.12, −1.05, −0.88 and −0.73 %, and skin, spleen,
  marrow, heart, thyroid and pancreas follow. The best value is 276–282 in
  each of the three cases (rms over all tissues: gas 0.35 → 0.20 %,
  ingestion 0.66 → 0.19 %, thoron 0.23 → 0.18 %). 300 × 3.3248 / 3.576 =
  278.9 would be the fast pool reduced as the fat and breast compartments of
  Publication 137 para 653 reduce the intermediate one; that is a guess.
  Raising the other outflows from blood by 6 % instead does not fit (skin
  and spleen go the wrong way), nor does moving the 18–21 d⁻¹ to fat. Pb-214,
  Pb-212 and Bi-214 taken in themselves are within 0.2 % with 300, and so is
  Publication 137's radon model against the paper (kidneys 1.004 with 300,
  1.015 with 282): the lower rate belongs to Publication 158's radon
  calculation alone.

- **Polonium formed in the ST1 of a bismuth that is itself a progeny is in
  polonium's own soft tissue** (the lead set: `poolNames`, model103.js
  `placeSpec`). Polonium's model has one soft-tissue compartment, "Other"
  here and "ST1" in Publication 137 para 652. Pb-210 by injection had
  kidneys 1.003–1.005 and every soft tissue 0.994–0.998 of the annex's: the
  Po-210 formed in the Bi-210 of the pools was moved to Plasma 2, from where
  a fifth goes to the urinary path. With the three pools one at a time, ST1
  alone gives what is asked (kidneys −0.29 to −0.44 % for −0.31 to −0.45,
  muscle +0.38 to +0.59 for +0.36 to +0.58; 15 years apart, where lead is
  0.2–0.3 % high by itself); ST0 gives a fifth of it and ST2
  half, and all three 1.7 times too much. The same closes the testes after
  ingested Bi-214 and Pb-214 (0.984–0.993 → within 0.3 %). Bi-210 taken in
  is exact with its ST1 foreign, as the pools of the nuclide taken in are
  everywhere. Lead formed from polonium in that soft tissue is in lead's ST1,
  as before. The rule is by element: polonium formed from the radon that
  radium or thorium leaves in its ST1 is not in it (so applied, Ra-228 had
  1,010 values more than 1 % off).

- **Indium formed from the cadmium in silver's liver leaves it** (the silver
  set: `identify` "Ag:Liver 1" and "Ag:Liver 2" null for indium). Silver's
  liver has two compartments and cadmium's one, so cadmium formed there is
  in an ambiguous compartment and leaves at 0.5 d⁻¹ (Publication 151 para
  466). The indium it forms there was placed in indium's own Liver 1 and
  Liver 2, which have the names of silver's. It is ambiguous too and leaves
  at 2.37 d⁻¹: Ag-115 by injection, liver 1.008–1.009 and every other tissue
  0.989–0.999 of the annex's → all 312 organ doses within 0.3 % (rms 0.50 →
  0.10 %).

Still open (nothing more than 2.1 % off; the first two items are closed in
the next section):

- Sr-82: kidneys 0.985, 0.984, 0.992, 1.000, 1.009 and 1.021 at the six
  ages, the adult's heart wall 1.012. Rb-82 lives 76 s; Sr-80, Sr-81 and
  Sr-83 are within 0.5 %.
- Testes by ingestion: Se-70 0.982–0.991, Bi-213 1.004–1.021 (most at 10
  years; by injection and inhalation exact).
- Pancreas, spleen and gonads after Se-70 and Se-72 0.3–0.6 % low. Arsenic
  leaves these four tissues at 0.08 d⁻¹; no single rate fits the three.
- Lead at 15 years 0.2–0.3 % high (Pb-202, Pb-205, Pb-210). Its rates at
  that age are the adult's times 0.72 and bone's share 0.37 to all printed
  figures.
- Effective doses 0.2–0.3 % off: caesium at 3 months, 1 year and 15 years,
  Ra-228 and Ba-133 at 5 years, Ca-41 and Ca-45.

## Strontium-82 and bismuth-213 (2026-11-25, evening)

Against the annex: organ doses more than 1 % off 32 → 6, more than 0.5 % off
238 → 145 of 561,420, and for the first time none more than 2 % (the largest
is 1.8 %, the testes of a 10-year-old after Se-70 swallowed). Effective doses
within 0.1 % 98.4 → 98.5 %. OIR Data Viewer: effective doses within 0.5 %
567 → 568 of 572. Printed coefficients that round to the printed value
98.9 → 99.0 % and 98.5 → 98.6 %.

- **Rubidium formed in strontium's soft tissue leaves at the rate of its own
  "Other" at each age** (progeny.json, the strontium set: `unid.soft` like
  "Other"). The page had the 10.3 d⁻¹ of Publication 134 para 484, which is
  the rate from other tissue of that paragraph's condensed model; the
  calculation for the public has rubidium's characteristic model with rates
  by age (Other to blood 15.3, 13.9, 11.7, 10.2, 8.03 and 7.3 d⁻¹), found
  the day before. Rb-82 lives 76 s, so the kidneys after Sr-82 show how
  much of it reaches blood: with 10.3 d⁻¹ they were 0.985, 0.984, 0.992,
  1.000, 1.009 and 1.021 of the annex's at the six ages, right exactly where
  the two rates meet. With the model's own rate the annex asked +1.48,
  +1.65, +0.78, −0.04, −0.92 and −2.08 % and gets +1.47, +1.64, +0.77, −0.05,
  −0.92 and −2.08 %, liver and the adult's heart wall with them, in both
  sexes. Sr-82 23 → 0 values more than 1 % off. (The opposite of lead's
  7.39 d⁻¹ two sections up, where the stated number holds at every age:
  there the model is the one the number was stated for.)

- **The lesser way to a chain member is not followed where it brings less
  than a thousandth of the chain's energy** (`OPTIONS103.sidePaths`, chain.js
  `lesserWays`). Pb-209 after Bi-213 comes from Po-213 (97.91 %) and from
  Tl-209 (2.09 %); what Tl-209 leaves is 0.0004 of the chain's energy over 50
  years, 0.00002 with the alpha energy weighted by 20. The annex has Bi-213
  without it. By injection and inhalation it cannot be seen. By ingestion
  thallium formed in the gut is absorbed (f_A 1) where bismuth is not
  (0.05), gathers in the testes, and leaves its lead there: the testes were
  1.004, 1.011, 1.016, 1.021, 1.006 and 1.004 of the annex's, colon 1.004,
  red marrow and bone surface 1.003, e 1.0014. Without that Pb-209 the annex
  asked −0.42, −1.07, −1.62, −2.11, −0.59 and −0.42 % for the testes and gets
  −0.42, −1.07, −1.62, −2.14, −0.58 and −0.42 %; every other tissue to
  0.01 %. Thallium's own handling is right as it was: after Bi-212, whose
  Tl-208 gives 63 % of a 10-year-old's testes dose by ingestion, the annex
  asks 0.00 %. The rule as built: for a member with more than one way in,
  the energy the chain loses without a way, by both measures; a way below a
  thousandth is cut unless it is the member's main one. It cuts a way in 116
  of 1,252 chains (Tl-210 to Pb-210 and At-218 to Bi-214 in radium's and
  radon's, Bi-215 to Po-215, Pa-234 to U-234); ways that bring more stay
  (I-131 by Te-131 after Te-131m, Nb-95 by Nb-95m, Pr-144 by Pr-144m, whose
  loss the annex would show). Five other nuclides of the annex move, by up
  to 0.2 % in their most affected organ, four of them towards it (rms over
  their organ doses: Zr-87 0.053 → 0.016 %, I-119 0.023 → 0.012 %, Pb-195m
  0.110 → 0.083 %, Sr-81 0.052 → 0.039 %; Ra-225 0.085 → 0.087 %). Ra-226's
  model is 81 compartments smaller for it (491, with 768 equations).

Still open:

- Testes after Se-70 swallowed 0.982–0.991 (ovaries 0.993–0.997); by
  injection 0.995. Half of what decays there is As-70 formed from the
  selenium of the testes.
- Pancreas, spleen and gonads after Se-70 and Se-72 0.3–0.6 % low.
- Lead at 15 years 0.2–0.3 % high (Pb-202, Pb-205, Pb-210).
- Effective doses 0.2–0.3 % off: caesium at 3 months, 1 year and 15 years
  (the largest, 0.33 %), Ra-228 and Ba-133 at 5 years, Ca-41 and Ca-45.

## Arsenic after selenium, and rates the tables round off (2026-11-25, late)

Against the annex: organ doses more than 1 % off 6 → 0, more than 0.5 % off
145 → 65 and more than 0.2 % off 5,203 → 2,361 of 561,420; within 0.1 %
96.8 → 98.2 %. Effective doses within 0.1 % 98.5 → 99.6 %, within 0.2 %
99.6 → 99.9 % (six of 10,026 are more than 0.2 % off: lead at 15 years and
one of thoron's). OIR Data Viewer unchanged (568 of 572 within 0.5 %).
Printed coefficients that round to the printed value 99.0 % and 98.6 % as
before (at 1 year 98.2 → 98.4 %, at 15 years 98.7 → 99.0 %).

All of it is in the data, none in the engine. The method was the one of the
sections above: what the annex asks tissue by tissue and age by age, beside
what one candidate change gives. Each rule below gives the pattern asked
with nothing fitted but the choice of rule.

- **Arsenic formed from selenium takes a little up into selenium's four
  tissues** (progeny.json, the selenium set). Selenium's model has pancreas,
  spleen, testes and ovaries; arsenic's has not. They are added to arsenic's
  model out of Other 2: 0.004, 0.004, 0.0008 and 0.00028 d⁻¹ from plasma
  (0.01, 0.01, 0.002 and 0.0007 % of the 40 d⁻¹ that leave it), back at
  Other 2's 0.08 d⁻¹. No publication gives the rates. With none, these
  tissues were 0.3–0.6 % low after Se-70 and Se-72, and the testes of a
  10-year-old 1.8 % low after Se-70 swallowed, the largest value left in the
  annex; with a share of arsenic's rest of the body by mass they are 4–7 %
  high (two sections up). With these, every value of both nuclides, both
  routes, both sexes and six ages is within 0.03 %. `ancestorTissues` no
  longer acts here, since arsenic's model names the four tissues itself; its
  evidence is La-129.

- **Caesium's rates before adulthood are worked out, not taken as printed**
  (elements.json). Publication 158 para 448: all rates out of tissue
  compartments are the adult's times 4, 3.5, 2.5, 2.0 and 1.3, and plasma to
  Other 1 keeps the outflow from plasma the same. Table 26.3 prints the
  results with three figures, up to 0.4 % off the product (kidneys to blood
  128 for 127.6). All 185 products round to the printed figures, 26 of them
  exact halves printed upward; plasma to Other 1 is 19.06, 19.06 and 13.06
  for the printed 19.1, 19.1 and 13.1. With the printed figures e of Cs-137
  injected was 1.0032, 1.0023, 0.9999, 1.0009, 1.0022 and 1.0000 of the
  annex's. The annex asked of the liver −0.28, −0.23, +0.01, −0.06, −0.24 %
  and gets −0.27, −0.22, −0.01, −0.07, −0.25; of the testes −0.36, −0.30,
  −0.05, −0.13, −0.22 and gets −0.34, −0.29, −0.04, −0.12, −0.21, which
  needs Other 1 as well (without it −0.18, −0.14, +0.10). No caesium
  coefficient is more than 0.2 % off any longer.

- **Radium's and barium's rates from plasma to soft tissues and excretion
  are the adult's times (1 − B)/(1 − A)**, B the bone's share of the outflow
  from plasma at the age (0.75, 0.45, 0.40, 0.56, 0.74) and A the adult's
  0.25: the scheme of Publication 67, which the tables print with three
  figures. After Ra-226 injected the annex asked of the liver 0.00, +0.12,
  −0.17, +0.26, −0.20 % at the five ages and gets −0.00, +0.11, −0.17,
  +0.25, −0.20; kidneys, muscle, skin, colon and lung the same way.

- **Barium's rates to the bone surfaces at 5, 10 and 15 years are the halves
  that the tables round from**: trabecular 6.225, 9.875 and 14.45 d⁻¹,
  cortical 21.775, 29.325 and 37.35, which add up to 0.40, 0.56 and 0.74 of
  70 d⁻¹. Barium's table prints 6.22, 9.88, 14.5 and radium's 6.23, 9.87,
  14.4: the same numbers rounded each way. After Ba-140 injected at 15 years
  the annex asked −0.05, +0.01, −0.06, −0.17 and −0.18 % of kidneys, liver,
  muscle, red marrow and bone surface and gets −0.06, 0.00, −0.05, −0.16 and
  −0.18; after Ba-133 every tissue was 0.2 % high at 5, 10 and 15 years and
  is within 0.1 % (of Ba-133's values more than 0.1 % off, 608 → 21, all at
  1 year). **Lead's are half of them** (3.1125, 4.9375, 7.225 and
  10.8875, 14.6625, 18.675): after Pb-210 injected the annex asked −0.04 and
  −0.08 % of the kidneys at 5 and 10 years and gets −0.04 and −0.07, liver
  and muscle alike.

- **Calcium is absorbed by 0.499 at 1 to 15 years.** Publication 158 states
  0.5, and so does the head of the annex (which writes 0.99 where the
  fraction is 1). Its numbers are those of 0.499: with 0.5, e after Ca-41
  and Ca-45 swallowed was 1.0020 of the annex's at each of the four ages
  and 1.0000 after an injection. With 0.499 the bone after Ca-45 swallowed
  moves by the −0.20 % asked at all four; the colon after Ca-47, where less
  absorbed means more passing, was asked +0.09, +0.09, +0.12, +0.13 % and
  gets +0.09, +0.09, +0.11, +0.12; what is swallowed from the airways
  follows (bone after Ca-45 inhaled as Type M asked −0.10 to −0.06 %, gets
  −0.08 to −0.06). Zinc, technetium and polonium, absorbed by a half too,
  are at 1.0000: it is calcium's number, not a way of handling a half.

What the annex refused, each tested the same way:

- Radium's bone-surface rates at the halves: with the factor, bone at 15
  years +0.28 % where +0.08 is asked. From the round shares 0.222, 0.252
  and 0.278: bone at 5 years another −0.21 % where nothing more is asked.
  They stay as printed.
- The bone turnover rates with more figures (per cent per year over 36,500):
  bone after Ra-226 up to +0.15 % (10 years) where nothing more is asked.
- The single factor for strontium, calcium and lead. Bone after Sr-90 would
  move by −0.17 % at 5 years and +0.30 % at 10 where the annex asks −0.00
  and −0.01; lead's tissues by +0.07 to +0.14 % at 10 years (kidneys −0.07)
  where it asks −0.06 to +0.05. Their soft-tissue rates stay as printed.

So which tables were computed from their rule and which typed in with three
figures differs from element to element, and only the coefficients tell.

Still open:

- Lead at 15 years: every tissue 0.2 % high after Pb-202, Pb-205 and Pb-210
  (e 1.0023, 1.0024, 1.0015), alike in kidneys, liver, muscle, marrow and
  bone, so it is something that scales the whole systemic burden. Not the
  single factor (half of it, kidneys the wrong way), not the bone rates.
- Radium's bone at 15 years 0.1 % low; the ovaries of a 1-year-old after
  Ra-224 0.5–0.6 % high; muscle and colon after Ra-228 0.3–0.45 % off at 5
  years and for adults.
- Thoron as a gas at 5 years, e 0.21 % high.
- The 65 organ doses more than 0.5 % off: Rn-222 15, Pb-195m, Pb-197m and
  Ag-115 10 each, Pb-200 5, Bi-214, Ra-224 and Te-131 4 each, Rn-220 2,
  Ag-101 1.

## Lead at 15 years: the tract is adult from 20 (2026-11-25, last)

Against the annex: effective doses more than 0.2 % off 6 → 1 of 10,026
(thoron as a gas at 5 years), within 0.1 % 99.6 → 99.7 %; organ doses more
than 0.2 % off 2,361 → 1,792 of 561,420, within 0.1 % 98.2 → 98.4 %. Lead's
values more than 0.1 % off: Pb-202 248 → 0, Pb-205 298 → 12, Pb-210 273 → 0.
OIR Data Viewer and the printed coefficients unchanged.

**The alimentary tract has its adult values from 20 years for every element,
also where the systemic model has its own from 25** (`OPTIONS103.tractAdult`,
model103.js). The transit rates and the absorbed fractions were taken to
their adult values at the element's adult age, 25 years for the alkaline
earths, lead and the actinides. Lead is the one element where that can be
seen: its absorbed fraction changes after 15 years (0.3, then 0.2 for the
adult) and its liver secretes into the small intestine, from where lead is
absorbed again. With the change spread to 25 years a little more comes back
between 15 and 25, and every tissue after Pb-202, Pb-205 and Pb-210 taken in
at 15 years was 0.2 % above the annex's, alike; e 1.0023, 1.0024 and 1.0015,
now 1.0002, 1.0003 and 1.0000.

How it was found: single changes at 15 years, each for its signature.
The red cells' rate with more figures and ST0's: nothing. Bone surface to
blood against bone volume: bone one way, soft tissue the other. Everything
adult from 20: the adult's own doses off by 2 to 10 %. Excretion from plasma
1 % faster: every tissue −0.29 %, alike, with −0.04 at 10 years, the shape
asked. Secreted lead absorbed by 0.2 from 15 years on: −2.3 %, alike. So it
is what comes back from the gut, and a tenth of that step. The adult age of
the tract gives it with no number to choose: after Pb-205 the annex asked
−0.22, −0.20, −0.23, −0.20, −0.17 and −0.27 % of kidneys, liver, muscle, red
marrow, bone surface and colon and gets −0.20, −0.20, −0.21, −0.21, −0.20
and −0.18; after Pb-210 −0.19, −0.19, −0.20, −0.11, −0.16, −0.21 and gets
−0.16, −0.16, −0.16, −0.15, −0.20, −0.16. At 10 years it gives −0.03 to
−0.06 where up to −0.03 was asked (e of Pb-205 0.9996 there, from 1.0000).

No other nuclide of the annex moves by 0.003 % in the rms of its organ doses:
radium, barium, strontium and calcium leave blood for the colon, below
where anything is absorbed, and the actinides' and lanthanides' absorbed
fractions are the same at 15 years and after.

Still open: the last list but for lead.

## Mercury's spleen, and a chain followed way by way (2026-11-25, night)

Against the annex: organ doses more than 0.5 % off 65 → 44 and more than
0.2 % off 1,792 → 1,532 of 561,420, within 0.1 % 98.4 → 98.6 %; effective
doses within 0.1 % 99.7 % as before. Printed coefficients that round to the
printed value 99.0 → 99.1 % and 98.6 → 98.8 %. OIR Data Viewer: 34 nuclides
move, 28 towards it; eleven of them now agree in e and in every organ dose
to the four figures it gives (U-235, U-234, U-238, Am-243, Pm-141, Sm-141,
Sm-141m, Tb-150, Ho-154, Ce-137, Mo-91); organ doses outside 2 % 98 → 96.

It started from the short-lived lead isotopes, 25 of the 65 values that were
left: the spleen after Pb-197m 0.5–0.9 % low, the kidneys after Pb-195m
0.5–0.7 % high. Both are mercury's, and they are two different things.

- **Mercury as lead's progeny has a spleen and bone surfaces after all, at a
  tenth of para 479's shares** (progeny.json, the lead set): 0.06 % of the
  24 d⁻¹ out of Plasma 1 to the spleen (0.0144 d⁻¹) and 0.1 % to each bone
  surface (0.024 d⁻¹), from Other 1, back with 20 days. The day before, a
  spleen at para 479's 0.6 % had put it 4–9 % high and was left out; none is
  0.2–0.9 % low. One rate gives what the annex asks after Pb-197m inhaled as
  Type F, +0.92, +0.68, +0.70, +0.83, +0.80, +0.49 % (got +0.94, +0.70,
  +0.70, +0.80, +0.80, +0.48), and by injection, +0.27 to +0.22 (got +0.28
  to +0.21). A larger uptake in thallium's spleen cannot: it needs 21 % more
  for one route and 9 % for the other. The bone surfaces after Pb-197m as
  Type F asked +0.13 to +0.20 %, get +0.11 to +0.19. The spleen's rate is
  also what its share by mass of the adult's rest of the body takes
  (`ancestorTissues: 'shared'` gives the adult the same and children too
  much): Publication 151's para B.6, with a fixed rate. No publication gives
  the numbers.

- **A chain is followed way by way** (`OPTIONS103.minorMembers`, chain.js
  `waysByEnergy`). A way from one member to the next is followed if what
  comes by it, the next member's own energy and that of everything made
  through it, is a thousandth of what the chain emits in 50 years, with the
  alpha energy weighted by 20 or without; a member no followed way reaches
  is no member. The page had two parts of this, found one at a time: the
  members whose tissues count (`carried`) and the lesser way that is cut
  (`sidePaths`). It still followed the members themselves.
  - Pb-195m: Hg-195m is made by 0.34 % of Tl-195 and brings 0.0006 of the
    energy. It lives 42 hours and gathers in the kidneys: it gave 0.7 % of a
    3-month-old's kidney dose, 0.3 % of the gonads', 0.2 % of the liver's.
    Without it the annex asked −0.71, −0.58, −0.55, −0.53, −0.53, −0.48 % of
    the kidneys and gets −0.69, −0.56, −0.55, −0.55, −0.55, −0.49; liver,
    gonads, and by injection, the same way.
  - Not asked for, and they came with it: Ag-104 after Ag-104m, Po-211 after
    Ra-223, Pb-199 after Po-203, Tc-97m after Ru-97 (rms of their organ
    doses against the annex 0.099 → 0.031 %, 0.118 → 0.053, 0.034 → 0.013,
    0.014 → 0.008).
  - U-235 in the viewer settled what the rule is. Left out member by member
    (each under a thousandth, leading to nothing that is not), everything
    after Th-231 went and e fell from 1.0008 to 0.9987 of the viewer's.
    Judged way by way from the top, with what is below still in place, the
    chain keeps Pa-231, Ac-227, Th-227 and Ra-223 (0.0020 comes by the way
    to Pa-231) and ends there: Rn-219, Po-215, Pb-211 and Bi-211 bring
    0.0009 together. That gives 1.0000 and rms 0.000.
  - A way is judged by what it brings, not the member by what it emits:
    Ra-223 after U-235 emits less than Rn-219 and stays.
  - With the cut-off at none every member is followed, as before.
  - 122 of 1,252 chains lose a member. Ra-226 by ingestion: 9 nuclides
    (At-218, Rn-218 and Tl-210 not followed), 367 compartments, 571
    equations. The Decay chain tab names those not followed.

What stands against the rule:

- Pa-228 in the viewer: with every member and every way followed, rms
  0.043 %; with the lesser way from At-216 to Bi-212 cut (as before this
  step) 0.171; now, without At-216 (0.0009 by its way), 0.372. The viewer
  has that side branch whole. At-216's way brings as much as the way to
  Rn-219 after U-235, which the viewer has not, so no threshold on this
  measure separates the two.
- Pa-231, Th-231, U-231, Np-233 and Pu-243 in the viewer move away by 0.01
  to 0.03 % in rms (Po-211 after Pa-231, Pu-239 after Pu-243).
- Sr-81 in the annex, 0.040 → 0.043 %.

Still open:

- Pb-200 inhaled as Type S at 3 months: bladder wall, prostate, ovaries and
  uterus 0.6–0.7 % low (5 values).
- The 44 organ doses more than 0.5 % off: Rn-222 16, Ag-115 10, Pb-200 5,
  Ra-224 and Te-131 4 each, Bi-214 and Rn-220 2 each, Ag-101 1.
- Thoron as a gas at 5 years, e 0.21 % high; radium's bone at 15 years.

## Five of the leftovers, each a detail of a progeny's model (2026-11-26)

Against the annex: organ doses more than 0.5 % off 44 → 14 and more than
0.2 % off 1,532 → 1,230 of 561,420; within 0.1 % 98.6 → 98.8 %. Effective
doses as they were (99.7 % within 0.1 %, one more than 0.2 % off). Printed
coefficients that round to the printed value 99.1 % as before (at 1 year
98.5 → 98.7 %, at 15 years 99.1 → 99.3 %), Part 3's 98.8 → 98.9 %. OIR Data
Viewer: Te-131, Te-131m, Te-133 and Te-133m now to its four figures, nothing
else moves.

Each of the five was found the same way as before, by what the annex asks
tissue by tissue and age by age; and each turned on one observation.

- **Lead as a progeny: the rates to its five added tissues are held with two
  figures** (progeny.json, the lead set; progeny103.js `carve` takes a rate
  for each age). The ovaries of a 1-year-old were 0.5–0.6 % high after
  Ra-224, Bi-214 and Pb-214, the skin up to 0.5 %. Taking each added tissue's
  uptake away in turn showed that lead's gives 15–18 % of the ovaries' dose
  and 5–18 % of the skin's, and that the annex asks the same of that part in
  both tissues and both chains: −3 % at 1 year, +0.8 % at 5, −1 % at 15. The
  testes carry the same path (24–44 % of their dose) and ask otherwise:
  nothing at 1 year, +0.6 % at 10. So it is tissue by tissue, and ovaries and
  skin go together because their adult rates share a mantissa (0.0014 and
  0.14 d⁻¹): times the factor of 1 year, 0.124 rounds to 0.12 (−3.2 %),
  while the testes' 0.0031 stays. With two figures: after Bi-214 swallowed
  the ovaries asked −0.19, −0.54, +0.13, −0.04, −0.17 % and get −0.18,
  −0.50, +0.13, +0.08, −0.21; red marrow −0.00, −0.05, −0.11, +0.11, −0.01
  and −0.02, −0.06, −0.11, +0.09, −0.06; the testes −0.05, −0.14, −0.14,
  +0.23, −0.22 and −0.01, −0.07, −0.15, +0.30, −0.25. **One exception, kept
  and not understood:** skin and ovaries at 10 years, where two figures
  (0.12, +4.2 %) put them 0.6–0.7 % high and the unrounded 0.1152 fits.
  Rounded there as well, Bi-214 moves away from the annex.

- **Iodine as tellurium's progeny: the organic iodine of other tissue in one
  compartment, its rates by age** (the tellurium set). Te-131 swallowed had
  the brain 0.7 % high at 3 months and 1 year and 0.1 % for adults, muscle,
  skin and testes with it. I-131 taken in itself is exact, so only the
  progeny's variant of the model could differ, and the fall with age is that
  of the organic iodine a young thyroid releases. Publication 137 para 135
  has one compartment for it (15 d⁻¹ in, 9.0 back, 0.09 to blood iodide).
  Two days before, that had been tried with the adult's rates at every age,
  found 0.6 % low at 3 months, and iodine's own two compartments kept. With
  the three rates times the age factor of iodine's own model (26.3 … 15 over
  15) every tissue at every age is as asked, to 0.02 %: Te-131 brain −0.66,
  −0.74, −0.44, −0.27, −0.26, −0.14 % asked and −0.66, −0.72, −0.44, −0.28,
  −0.26, −0.14 got; Te-133, which went the other way, liver −0.42, −0.32,
  −0.20, −0.11, −0.11, −0.06 and −0.42, −0.32, −0.20, −0.11, −0.10, −0.06.

- **Indium as silver's progeny: muscle and pancreas come out of its fast
  pool** (the silver set; the cadmium and tin sets alike). Publication 151
  para 466 adds them, fed from transferrin at 0.2 and 0.001 d⁻¹ and back at
  2.37; the set had them on top, 1.783 d⁻¹ out of transferrin for the
  model's 1.582. Ag-115 had red marrow and bone surface 0.9 % low at
  3 months swallowed and brain, gonads and skin 0.1–0.45 % high. A faster
  release of indium from other soft tissue (2.59 for 2.37 d⁻¹) fitted five
  tissues to 0.01 % with an odd number, marrow short and kidneys over: the
  sign of another mechanism with the same face. Taken out of ST0, which
  returns at the same 2.37, nothing passes through plasma and the kidneys
  stay: red marrow +0.93, +0.20, +0.14, +0.10, +0.06, +0.06 % asked and
  +0.93, +0.20, +0.14, +0.09, +0.06, +0.06 got, every other tissue alike,
  swallowed and inhaled. From ST0 and ST1 in proportion a third too much.

- **Rhodium formed in palladium's ST0–ST2 is in its own** (the silver set:
  `sameOther: 'progeny'`). The two models have one structure with the same
  names (Publication 151 para B.5). Sent to blood as from a compartment its
  model lacks, the adult's testes after Ag-101 inhaled were 0.9 % low; in
  its own pools +0.94 % is asked and +0.93 got. Not palladium in silver's
  pools (three times too much), and not cadmium and indium, whose pools are
  other things.

- **The female's own masses where her model is her own** (dose103.js;
  `sexShares: 'own'`, with `'own-all'` for every age). Radon's two models
  are the same at 3 months to 10 years and differ from 15. With her masses
  for the shares at 5 and 10 years too, where she has 130–180 g less brain
  and as much more adipose tissue and radon names adipose, her skin, spleen
  and ovaries after Rn-222 were 0.5–0.9 % high; with the male's there, as
  for every other element, within 0.26 %.

Still open:

- Pb-200 inhaled as Type S at 3 months: bladder wall, prostate, uterus and
  ovaries 0.6–0.7 % low, colon 0.25 %, exact at 1 year. More thallium
  absorbed from the gut moves them the wrong way; the missing dose is low
  in the gut or in the bladder.
- Rn-222: seven single values of 0.5–0.65 % (testes and pancreas at 10
  years as a gas; brain, oral mucosa, stomach wall, thymus swallowed).
- Thoron as a gas: kidneys 0.5 % high at 15 years and for adults, e 0.21 %
  high at 5 years.
- Pa-228 in the viewer, against the way-by-way rule (the section before).

## A year of 365 days (2026-11-26, later)

Found while looking at Pa-228 in the viewer, organ by organ: 231Pa was a
uniform 0.04 % below the viewer in every soft tissue and 227Ac a uniform
0.03 % above, and a table of every nuclide with a half-life in years showed
the same everywhere, by how long the nuclide lives and stays: +0.06 % for
173Lu, 147Pm, 252Cf, +0.05 % for 55Fe, 244Cm, +0.03 % for 133Ba, 243Cm,
+0.02 % for 60Co, 90Sr, nothing for 241Am (432 y) or 3H. That is 365/365.25:
the calculation behind the coefficients counts a half-life given in years
with 365 days to the year, as it counts the 50 years (18,250 days, which the
page had already). `OPTIONS103.yearDays` (365; model103.js `assemble103`
scales the decay constant of the members whose half-life the decay data give
in years; T, shown in the Decay chain tab, stays the data's).

- OIR Data Viewer: nuclides at its four figures in e and every organ 387 →
  422 of 572, none lost. Of 78 that move 62 come nearer. The 13 farther all
  have another, larger difference in single tissues (rms 0.08 to 1.2 %);
  seven of them have e at 1.0000 with it (238Np, 238Am, 236Pu, 238Cm, 242Am,
  242mAm, 242Cm).
- A progeny counts too: 148Tb (148Gd, 75 y), 60mCo, 134mCs, 152nEu and
  154mEu were 0.02–0.03 % low (the atoms are given, the activity is theirs
  times the decay constant) and are exact.
- Annex: 16 nuclides move, 15 nearer (55Fe rms 0.053 → 0.013, 60Co 0.022 →
  0.006, 125Sb, 134Cs); 214Bi 0.020 → 0.023, its testes, ovaries and skin
  0.05 % higher through 210Pb where bone surface comes nearer. Organ doses
  within 0.1 % 98.78 → 98.81 %, more than 0.2 % off 1,230 → 1,221, more
  than 0.5 % off 14 as before.
- Printed coefficients that round to the printed value 99.1 → 99.2 % (adults
  99.6 → 99.9 %), Part 3's 98.9 → 99.0 % (adults 99.5 → 100 %).

Pa-228, which started it, is as it was. What is known now: the three ways
of following a chain were run for the 90 viewer nuclides they tell apart,
with the year right. The way-by-way rule is the best, or within 0.005 % of
it, for all but 228Pa, 233Np and 231Pa (0.04 % low in e with it). 228Pa
comes out right (rms 0.37 → 0.045 %) if a way is also followed where it
brings a thousandth of what the chain has emitted by some earlier time:
216At and what it leaves are 4 % of the energy of the first ten days and
0.3 % of the first year's, before 228Th's 1.9 years have told. The other
nuclides bracket that time: under 1.5 days 224Ac gets 220Ra and 216Rn, which
the viewer has not (rms 0.036 → 0.117 %); from 9 hours to 12 days 230Pa gets
226Ac, which it has not (0.013 → 0.075 %); from 12 days to 5 years 228Pa is
the only chain of 1,252 that changes. Not put in: one nuclide, a time with a
window that wide, and 233Np (229Pa on a branch of 0.001 %) wanting something
between the rule and every way.

Pb-200 inhaled as Type S at 3 months, looked at once more: it is that case
alone, of the annex's 1,671. The other 17 lead isotopes as Type S at
3 months are within 0.15 % in every organ (the uterus after 196Pb, 197mPb
and 199Pb 0.11 to 0.14 % high, the other way; 201Pb with its thallium
0.04 %), 200Pb as Type M and F, swallowed and injected at 3 months within
0.04 %, and Type S from 1 year on within 0.03 %. The annex states the same
absorbed fractions for all of them. Bladder wall and prostate are low alike,
so what is missing lies behind them, in the contents of the rectosigmoid.
Nothing a rule could be read from; left as it is.

## 228Pa: a chain is judged over its first year too (2026-11-26, last)

`OPTIONS103.minorEarly` (365.25 days; chain.js `waysByEnergy`, which the
chain's `early` option passes on): a way is followed also where what comes
by it is a thousandth of what the chain emits over its first year, by
either measure. 216At after 228Pa, on a side branch (2 % of 228Pa makes
224Ac, 9 % of that 220Fr), brings 0.0009 of the chain's energy over 50
years and 0.003 over the first year, when little of the 228Th made beside
it has decayed. The OIR Data Viewer has it: e 0.9981 -> 1.0000 of the
viewer's, organ doses from up to 0.51 % low (rms 0.37 %) to within 0.09 %
(rms 0.046 %).

Nothing else moves: no other nuclide of the viewer, nothing in the annex
(it has no protactinium), no printed coefficient. 122 of 1,252 chains still
lose a member; 228Pa's are 220Ra and 216Rn. The Decay chain tab's sentence
on the members not followed says "over 50 years and over its first year"
(ui.js, stamp 20261126a).

Which first stretch: judged over a first stretch of anything from half an
hour to 50 years, six of the 1,252 chains change (224Ac, 223Fr, 223Rn,
253Cf, 228Pa, 230Pa), and bisected, 228Pa's alone changes from 14.3 days to
6.0 years. Under 14.3 days 230Pa gains 226Ac,
which the viewer has not (rms 0.012 -> 0.075 % with a day); under 1.6 days
224Ac gains 220Ra and 216Rn (0.036 -> 0.117 % with an hour). A year was
taken, inside that. It rests on one nuclide: it is the simplest rule that
fits, not one a publication states. 233Np (229Pa on a branch of 0.001 %)
still wants something between this rule and every way followed (its bone
surface -0.44 % with the rule, +0.19 % with every way).

## Plutonium in the workers' viewer: three details (2026-11-26, evening)

OIR Data Viewer: nuclides at its four figures in e and every organ dose
422 → 457 of 572, none lost; 46 move, all nearer. Nuclides whose organ doses
are more than 0.2 % (rms) off 22 → 12: four strontium isotopes (the public's
rubidium), five of antimony, 197mPb, 182Ir and 228Ra. The annex of
Publication 158 has no plutonium and does not move. Printed coefficients that round to the
printed value 99.2 → 99.3 % (two more, none fewer).

- **Plutonium's rates are the five figures of Publication 141 Table 18.6**
  (elements.json; the Part 2 draft's Table 22.3 has three). The adult's, and
  every age where the draft has one rate for all ages. 239Pu was 0.20 % low
  in every soft tissue, 0.22 % high in red marrow, 0.20 % in the testes and
  0.16 % on bone surfaces, and exact in the ovaries: the draft's 0.125 to
  trabecular surface is 0.12474, its 0.00027 to the testes 0.0002695, its
  0.000127 out of ST2 0.0001266, and its 0.0000847 to the ovaries is the
  same number. 238Pu, 239Pu, 240Pu, 241Pu and 242Pu now agree to four figures
  in every organ. The other actinides' table (18.9) has three figures, as
  the page has, and 241Am was exact already.
- **Plutonium as a progeny: what leaves the tissues returns by Blood 1
  alone** (progeny.json, the actinide set; progeny103.js: a `remove` of one
  transfer). Para 567 takes out "the transfers from blood to ST0" and adds
  0.33 d⁻¹ from Blood 1 to ST0, 30 % of what leaves Blood 1. The page had
  taken out Blood 0's and kept Blood 2's 28.95 d⁻¹, so that ST0 took 49 % of
  recycled plutonium, and the tissues without a compartment of their own
  were 1.0 to 1.7 % above the viewer after 238Np, 238Am and 236Np and 0.3
  to 0.8 % after 242Cm, 238Cm and 240Cm. With Blood 2 to Blood 1 at 96.5
  and none to ST0 (28.95 is 30 % of 96.5: the same share, once) they are
  within 0.02 %. Blood 2 to ST0 taken out without the 28.95 going to
  Blood 1 puts e 4 % low; no path from Blood 1 to ST0 leaves 0.6 % (rms).
- **The skin and spleen of americium, curium, californium and plutonium as
  progeny take up at round rates.** Para 566 gives the skin its mass
  fraction of what ST1 and ST2 take (0.06) and the spleen a third of that.
  Those are 0.12816 and 0.04272 d⁻¹ for americium and curium, 0.06954 and
  0.02318 for californium, 0.0024967 and 0.00083222 for plutonium. The
  viewer has 0.13 and 0.043, 0.070 and 0.023, 0.0025 and a third of it:
  after 241Pu (the dose is its 241Am's) skin and spleen were 1.30 and 0.64 %
  low, after 249Bk (its 249Cf's) the skin 0.54 % low and the spleen 0.74 %
  high -- the signs of the rounding, each way. Three figures leave them as
  they were. Berkelium keeps the shares (0.004656, 0.001552): with 0.0047
  and 0.0016 the spleen after 247Cf is 0.7 % high. Nothing shows for
  einsteinium, fermium, neptunium, protactinium or actinium, which keep the
  shares. So the numbers are as found, element by element, and no rule says
  how many figures an element has.

Left in the viewer: antimony (125Sb's effective dose 0.6 % above it,
growing with the half-life; the annex agrees with the page, so the workers'
model differs), 197mPb (spleen), 182Ir (thyroid), 228Ra (0.3 %), 233Np.

## The viewer's last four: antimony, 197mPb, 182Ir, 228Ra (2026-11-26, night)

Three of them are differences between the models for workers and for the
public, which the page follows; the annex agrees with the page in all three
to 0.02 % at every age. Help says so (its comparison with the viewer, made
by the private help-checks tool). No engine or data change.

- **Antimony.** Publication 137 Table 3.3 has every rate the page has, but
  its note on Table 3.2 absorbs antimony secreted into the gut again at the
  workers' reference fA, 0.05. The page takes the highest fA for the public,
  the 0.1 of antimony in food (OPTIONS103.secretionFA 'max'), as the annex
  shows. With 0.05, 19 of the 20 antimony isotopes agree with the viewer to
  four figures and 131Sb within 0.03 % (125Sb was 0.62 % above it in every
  tissue, the colon less for the short-lived ones). Polonium (0.5 for the
  public, 0.1 for workers) has no secretion that it matters to; mercury's
  0.1 for workers makes 197mPb worse.
- **197mPb and 195mPb.** Mercury formed from lead has a model of its own
  for workers (Publication 137 para 479: plasma cleared at 16.636 d⁻¹, its
  "h⁻¹" a misprint, 35 % to the kidneys, 20 % to the liver, 3 % to red
  marrow, 0.6 % to the spleen ...). The page has the public's inorganic
  mercury with the tissues read off the annex. With para 479's model the
  viewer's 197mPb comes within 0.2 % (rms 0.60 → 0.16 %), but for the
  kidneys (+0.77 %, perhaps thallium's model); 195mPb 0.16 → 0.05 %.
- **182Ir.** Thyroid 2.2 % and salivary glands 1.1 % below the viewer, the
  gut walls up to 0.8 % above: rhenium (182mRe) reaching blood and osmium
  in the gut. Not found: the workers' rule for rhenium (para 395:
  technetium as a member of ruthenium chains) is what the page does already,
  technetium, ruthenium and osmium are exact in the viewer by themselves,
  and none of these moves it: osmium's or rhenium's fA for secreted
  activity, progeny formed in the gut at the parent's fA, rhenium formed in
  osmium's soft tissue in technetium's pools of the same name (2.6 % off).
  A single rate that fits half of it: technetium's uptake into the thyroid
  5.6 % higher, which no publication gives.
- **228Ra: a gap of the page.** The annex asks the same as the viewer: the
  tissues in "Other" (muscle, brain, bladder and gut walls, thyroid) 0.39 %
  lower for adults, 0.13 % at 1 year and 0.27 % at 5, none at 3 months, 10
  and 15 years; skin, spleen, kidneys, liver, marrow and bone exact. Only
  with radium in blood at once (injection, ingestion, Type F; Type M not),
  and only after 228Ra: 228Ac, 228Th, 232Th and 224Ra taken in agree with
  the viewer within 0.12 %. So it is what actinium and thorium formed from
  radium in the body do in the first days. Of the soft-tissue dose three
  quarters is 224Ra's chain, and thorium returning from radium's bone
  volumes at the turnover rate carries most of it. Excluded (each moves it
  otherwise or not at all): the progeny's adult age, steps of age held all
  the way, every rate of radium's, actinium's and thorium's models alone
  (the best leaves half), the turnover rates by age, actinium or thorium
  formed in the parent's pools in their own, thorium in a foreign pool to
  blood at once (the right tissues, but not the zeros), thorium and
  actinium in their own bone volumes, actinium's 1.386, the carves of skin
  and spleen, the rules for each member's rest of the body. The ages where
  nothing is asked are those where radium's uptake into ST0 is low (0.33,
  0.59, 0.35 of the adult's at 3 months, 10 and 15 years; 0.73, 0.80 and 1
  where it is asked): the next place to look.

## Silver's soft tissue, yttrium's children, an isotope's own compartments (2026-11-26, late)

Against the annex: 35 nuclides move, all nearer; organ doses within 0.1 %
98.8 → 99.3 %, more than 0.2 % off 1,221 → 613 (more than 0.5 % off 14 as
before). OIR Data Viewer: 91Sr to its four figures (457 → 458 of 572).
Printed coefficients that round to the printed value 99.3 → 99.2 %: one
value crosses, 110mAg inhaled as Type F at 5 years, 7.549E-9 → 7.550E-9
for the printed 7.5E-9, while the annex's 110mAg comes six times nearer.

- **Silver goes from blood to ST0 and ST1 at 12.84 d⁻¹** (elements.json),
  21.4 % of the 60 d⁻¹ that leaves Blood 1, with Liver 1 50 %, kidneys and
  each bone surface 2 % and Blood 2 1.2 %: a hundred per cent together (the
  0.13 to the bladder besides). Publications 151 and 158 print 12.8. 111Ag,
  which has no progeny, was 0.2 % low in every soft tissue at every age and
  0.05 % high in liver and kidneys; a single-rate fit gave either ST1's
  inflow +0.3 % or its outflow −0.4 %. The inflow moves all 14 silver
  isotopes nearer, the outflow 6 (113Ag stays at 0.06 %). Scanned: 12.835,
  12.84, 12.845 for both pools give rms 0.0142, 0.0132, 0.0149 % over every
  silver organ dose; none is now more than 0.1 % off (1,541 were).
- **Yttrium's rates out of blood before adulthood are all the adult's x 2/3
  at 3 months and x 5/6 from 1 to 15 years** (elements.json), as ST0 and
  ST1 already were. Table 16.3 prints 1.11 and 1.38 to Liver 0 for 1.1067
  and 1.3833, the kidneys and SI contents alike, the bladder 2.08 for 2.075.
  91Y's liver and kidneys were 0.25 % above the annex at 3 months and 0.25 %
  below from 1 to 15 years, exact for adults; now within 0.02 %. 91Y 0.063
  → 0.009 % rms, 90Y 0.054 → 0.007, 88Y, 93Y and the rest, and 90Sr through
  its 90Y 0.024 → 0.010.
- **A compartment of a progeny's own element is its own** (model103.js,
  placeSpec): an identify entry without an element ("ST1": null) applies to
  other elements' compartments only. The strontium set sends yttrium formed
  in strontium's ST0-ST2 to blood (Publication 134 para 483), and the
  unkeyed entries sent 91Y formed from 91mY in yttrium's own ST1 (leaving
  at 0.0019 d⁻¹) to blood too. 91Sr's soft tissues were 0.1-0.3 % below the
  annex at every age and its liver, kidneys and bone above; 91Sr 0.097 →
  0.010 % rms, and in the viewer 0.158 → 0.000. Nothing else in either
  reference moves. (It first looked like "strontium's ST1 is yttrium's
  ST1": taking the null out did the same, and only a comparison of the two
  assembled systems showed which compartment had changed.)

Still open: 228Ra (the section before) and 224Ra (soft tissues 0.1-0.3 %
low at every age), radon, 85Y and 85mY (brain 0.2-0.3 % low at 1 to 10
years by ingestion), 93Zr's kidneys at 1 and 5 years, 81Sr at 3 months.

## Carbon's organic tissues, zirconium's and niobium's children, phosphorus adult from 25 (2026-11-26, night)

Against the annex: 18 nuclides move, all nearer; organ doses within 0.1 %
99.4 → 99.6 % (more than 0.1 % off 3,704 → 2,557, more than 0.2 % off
613 → 597), effective doses more than 0.1 % off 29 → 18. The printed
tables and the OIR Data Viewer (adults) do not move.

- **Carbon's rates from the tissues of organic carbon to blood are the
  adult's x 4, 2.5, 2.5, 2 and 1.2 before adulthood** (elements.json), the
  factors of Publication 158 para 254 that the rest of the generic model's
  rates to blood (the CO2 submodel's tissues, the bone surfaces) already
  had. Table 6.3 prints 0.0248 and 0.0119 from the long-term tissue at 1
  and 15 years for 0.02475 and 0.01188, and from the short-term tissue 0.37,
  0.185, 0.111 for 0.3696, 0.1848, 0.11088 (to Blood) and 0.277, 0.173,
  0.139, 0.0832 for 0.2772, 0.17325, 0.1386, 0.08316 (to Blood 1). Its rate
  to the right colon is not one to blood and stays 0.0693 at every age, as
  printed; methane's stay the same at every age (para 259). Every tissue
  after 14C taken in as organic carbon was 0.11-0.13 % below the annex at
  1, 5 and 15 years and 0.03 % at 10; 14C 0.059 → 0.010 % rms, carbon's
  organ doses more than 0.1 % off 754 → 20 (none of 14C's).
- **Zirconium's and niobium's rates out of blood before adulthood follow
  the rule of Publication 158 paras 366-367 and 373-374** (elements.json):
  to the bone surfaces the adult's x 1.5 at 3 months and x 1.25 from 1 to
  15 years, to every other place the adult's x (1-B)/(1-A), with A the
  adult's share of the outflow from Blood 1 that goes to bone (zirconium
  0.75 of 5 d⁻¹, 0.15; niobium 0.24 of 8 d⁻¹, 0.03) and B the share at the
  age: x 0.911765 and 0.955882 for zirconium, x 0.984536 and 0.992268 for
  niobium. Tables 17.2 and 18.2 print three figures (zirconium's kidneys
  0.0114 and 0.0119 for 0.011397 and 0.011949, its bone surfaces 0.563 and
  0.469 for 0.5625 and 0.46875). Yttrium's 2/3 and 5/6 of the section
  before are the same rule with A = 0.4. 93Zr's kidneys were 0.26 % below
  the annex at 1 year; now within 0.03 % in every organ (0.063 → 0.006 %
  rms). The zirconium and niobium nuclides' organ doses more than 0.1 % off
  273 → 4: those four are the bladder wall at 3 months after 87Zr and 90Mo
  inhaled as Type F, 0.2-0.27 % low, which the rates do not touch.
- **Phosphorus has its adult values from 25 years** (elements.json:
  adultAge and the systemic model's last age 9125 d), as calcium, whose
  skeletal model it shares: its deposition on the bone surfaces is
  calcium's x 0.8 at each age, translocation and removal calcium's
  (Publication 158 para 269). 33P taken in at 15 years had its bone surface
  and red marrow 0.10-0.13 % below the annex and liver and kidneys 0.13 %
  above, every route; now within 0.03 % (33P 0.060 → 0.039 % rms;
  phosphorus's organ doses more than 0.1 % off 158 → 14, none more than
  0.2 %). 32P's bone and liver come as near, but its soft tissues at 15
  years go from 0.02 % high to 0.05-0.06 % low and the extrathoracic
  airways from 0.06 to 0.12 % high (0.031 → 0.033 % rms); 33P's soft
  tissues at 15 years are left 0.03-0.07 % low. Each
  of the other elements of the annex whose adult is from 20 years was
  tried at 25 against it: none moves nearer (cobalt, caesium, iron, iodine,
  iridium, technetium and others hundreds of organ doses away), and silver,
  sulphur, selenium and polonium do not move at all.
- Calcium and the other alkaline earths were looked at for the same rule:
  their tables already have (1-B)/(1-A) with A = 0.25 to three or more
  figures (1/3, 11/15, 4/5, 44/75, 26/75), and the few rounded ones (calcium
  to ST0 5.1 and 3.02 at 10 and 15 years for 5.104 and 3.016) are kept: all
  of calcium's rates worked out move 41Ca, 45Ca and 47Ca away from the annex
  (organ doses more than 0.1 % off 416 → 460). 41Ca's 0.13 % at 3 months,
  the same in every organ, is what the steps leave ("Steps of one day for
  calcium, polonium and zinc": 41Ca's fits 1.5 days, not one).

224Ra, looked at and left open: every tissue of "Other" 0.10-0.15 % low
(muscle, brain and bladder wall up to 0.3 % at 3 months), kidneys and
spleen 0.1 % high, at every age and in the OIR Data Viewer alike; 212Pb and
212Bi taken in themselves are exact, 226Ra too, 228Th shows 60 % of it.
So it is in how radon-220's short-lived progeny are placed when formed in
radium's soft tissues (56 s: 97 % of it decays where it is formed, where
222Rn mostly leaves). Not it: polonium there in polonium's Other, so lead
in its ST1 (+27 % in soft tissue); lead in lead's pools of the same name
(+14 %) or in its ST0 (soft tissues right, testes −0.9 %, spleen −0.25 %,
228Th and 228Ra 5-12 % off); the shadows counted in each progeny's own
Other (+3.7 %, testes −25 %); lead's age-specific ST0 rate for its
unidentified pools (kidneys +0.9 % at 3 months); any single rate of radon,
lead, bismuth or thallium as radium's progeny (the best leave 0.056 % rms
of the 0.072 asked).

Still open: 228Ra and 224Ra, radon, 85Y and 85mY (brain 0.2-0.3 % low at
1 to 10 years by ingestion), 81Sr at 3 months, 87Zr's and 90Mo's bladder
wall at 3 months, 45Ca's soft tissues at 15 years (0.11-0.15 % low).

## The one-day steps end at 1 year of age (2026-11-26, night)

Against the annex: 5 nuclides move, all nearer (41Ca 0.054 → 0.025 % rms,
208Po and 209Po 0.015 → 0.005, 45Ca, 210Po); organ doses more than 0.1 %
off 2,557 → 2,287, effective doses more than 0.1 % off 18 → 16. Nothing
else moves, in the printed tables or the OIR Data Viewer either.

- **The steps of one day for calcium and polonium last until the child is
  1 year old, for zinc until 5, and the steps of all follow**
  (`OPTIONS103.shortSteps` `until: 'age'`; solve.js takes `dose.firstStep`
  until `dose.firstUntil` days after the intake, then `dose.step`). The
  section "Steps of one day for calcium, polonium and zinc" found the one
  step that fits each case at 3 months: 1.0 d for 47Ca, 1.4 for 45Ca, 1.5
  for 41Ca, the longer the half-life the more of the later steps showing.
  With one-day steps to the end every tissue of 41Ca at 3 months was
  0.09-0.13 % below the annex, 45Ca's 0.05 %, and 208Po and 209Po inhaled
  as Type S 0.12-0.13 % in the extrathoracic airways and the remainder;
  switched at 1 year of age, all are within 0.02 %. Switched a year after
  the intake instead, 65Zn at 3 months and 1 year comes out up to 0.05 %
  high; switched by the age, within 0.03 %.
- 85Y, 85mY and 87Y swallowed (looked at, left open): the brain, salivary
  glands, thyroid and extrathoracic airways 0.1-0.3 % low at 3 months to
  15 years, none for adults; the yttriums whose progeny is not strontium
  are exact. The head organs' dose is mostly the strontium formed in the
  gut and absorbed (51-89 % by age); the ask is 0.1-0.4 % more of it, and
  neither strontium's absorbed fraction nor the transit times change by
  age the way it does.

Still open: 228Ra and 224Ra, radon, 85Y, 85mY and 87Y swallowed, 81Sr at
3 months, 87Zr's and 90Mo's bladder wall at 3 months, 45Ca's soft tissues
at 15 years (0.11-0.15 % low).

## Calcium, phosphorus and lead: more of the children's rates worked out (2026-11-26, night)

Against the annex: 16 nuclides move, all nearer; organ doses more than
0.05 % off 8,585 → 6,204, more than 0.1 % off 2,287 → 1,941; within 0.1 %
99.6 → 99.7 %. The printed tables and the OIR Data Viewer do not move.

- **Calcium's rates from blood to its soft tissues and excretion, and from
  ST0 back to blood, are the adult's x (1-B)/(1-A)** (elements.json), A =
  0.25 and B = 0.75, 0.45, 0.40, 0.56, 0.74, as radium's and barium's.
  Table 9.2 rounds ST0's outflow (0.967, 2.13, 1.7, 1.01 for 0.9667,
  2.1267, 1.7013, 1.0053) and blood to ST0 at 10 and 15 years (5.1, 3.02
  for 5.104, 3.016). 45Ca at 15 years had every soft tissue 0.09-0.15 %
  below the annex; now within 0.01 %, 41Ca and 47Ca within 0.04 % at every
  age, and none of calcium's organ doses more than 0.1 % off (166 were).
  The blood's outflows worked out alone moved the three away (the section
  before last); ST0's outflow with them is what the annex has. Strontium's
  and barium's ST0 outflow worked out the same way move 89Sr, 133mBa and
  135mBa away: they keep the printed figures.
- **Phosphorus's children's rates are worked out by para 269**: to the
  bone surfaces calcium's deposition x 0.8 (calcium's rate / 15 d⁻¹ x 0.8 x
  phosphorus's 40 d⁻¹, i.e. calcium's rates x 32/15: 17.07 to the cortical
  surface at 15 years for the printed 17.1), to every other place the
  adult's x 0.5, 0.8, 0.85, 0.69, 0.51 (B = 0.8 x calcium's, A = 0.2: 7.024
  to ST0 and ST1 at 10 years for 7.02). The adult's stay as printed
  (Publication 134's 4.44 and 3.56; calcium's x 32/15 there, 4.437 and
  3.563, put the adult's bone surface 0.04 % low). 32P and 33P 0.033 and
  0.039 → 0.014 and 0.015 % rms; phosphorus's organ doses more than 0.05 %
  off 611 → 2 (bone surface and red marrow at 5 and 10 years were 0.08-0.09
  % off, 32P's extrathoracic airways at 15 years 0.12 %).
- **Lead's rates from blood to the red cells and to ST0 are worked out**,
  with lead's A = 0.125 and B = 0.375, 0.225, 0.20, 0.28, 0.37 (the bone
  surfaces' share of the 70 d⁻¹, as the halves of the tenth step give it):
  23.04 and 20.16 to the red cells at 10 and 15 years for the printed 23.0
  and 20.2, 18.235 and 15.955 to ST0 for 18.2 and 16.0. 212Pb's soft
  tissues were 0.08 % low at 10 years and 0.10 % high at 15, its bone
  surface the other way; eleven lead nuclides come nearer and none goes
  away (212Pb 0.045 → 0.014 % rms, 209Pb, 205Pb, 211Pb, 214Pb), and none of
  lead's organ doses at 10 and 15 years is more than 0.1 % off (120 were).
  Its other rates keep the printed figures because the annex has them so,
  rate by rate: the kidneys' worked out (2.016 and 1.764 for 2.02 and 1.76)
  put 212Pb's kidneys 0.11 % low at 10 years and 0.14 % high at 15 and move
  202Pb, 205Pb and 210Pb away; ST2's (0.1152 and 0.1008 for 0.115 and
  0.101) put 205Pb's muscle 0.07 % high at 10 years and 0.08 % low at 15;
  the excreta's move 205Pb away; the liver's and ST0's outflow make no
  difference. Why these two and not the others is not known: Table 29.2
  rounds them all alike, and the tables before it (Publication 67) were not
  at hand.

Still open: 228Ra and 224Ra, radon, 85Y, 85mY and 87Y swallowed, 81Sr at
3 months, 87Zr's and 90Mo's bladder wall at 3 months, 133Ba at 1 year
(every organ 0.05-0.14 % low; 226Ra and 90Sr exact there).

## Methane's blood at 100 d⁻¹, rubidium's children by its rules (2026-11-26, night)

Against the annex: 3 nuclides move, all nearer (11C 0.024 → 0.013 % rms,
81Sr 0.043 → 0.033, 83Sr 0.015 → 0.008); organ doses more than 0.1 % off
1,941 → 1,868. The printed tables and the OIR Data Viewer do not move.

- **Methane's blood compartment empties at 100 d⁻¹** (elements.json: 70 to
  expired air, 30 to the short-term tissue), the removal rate Publication
  134 para 139 gives for the half-time of 10 minutes. The page had computed
  ln 2 / 10 min = 99.81 (69.87 and 29.94): every organ dose of 11C inhaled
  as methane was 0.06-0.10 % above the annex at every age, the 20-minute
  11C decaying a little longer in that blood; with 100 within 0.005 %. 14C,
  which lives long, cannot tell the two apart. A search of Publications
  134, 137, 141, 151 and 158 for another half-time given with a rate in
  brackets found only the HRTM's 2.1 d⁻¹ for ET1, which is printed so.
- **Rubidium's rates before adulthood are worked out by the rules of its
  section** (Part 3 draft paras 227-230; elements.json): plasma to muscle
  the adult's x 0.5, 0.5, 0.7, 0.85 (127.5 for the printed 128), to the
  bone surfaces x 2 through 10 years, to Other what keeps the total outflow
  from plasma the adult's 1087.2 d⁻¹ (513.5 for 514; the printed figures sum
  to 1088.2), out of the tissues x 2.1, 1.9, 1.6, 1.4, 1.1 (20.958 for 21
  out of the liver at 3 months). Rubidium is no parent in the annex, but
  81Rb and 83Rb are progeny of strontium there: organ doses more than 0.1 %
  off of the strontium nuclides 84 → 31. The tissues' outflows alone did
  less than half of it (84 → 61). Rubidium formed in strontium's soft tissue leaves
  at rubidium's own Other rate, so now 15.33 d⁻¹ at 3 months.
- 81Sr's lungs (0.04-0.12 % low at every age) and uterus (0.2-0.3 % low but
  at 5 years and for adults) are left; 223Ra's excess in the blood-rich
  organs (lungs, spleen, gut walls, up to 0.18 % at 3 months and 15 years)
  fits radon-219 leaving soft tissue at 30 d⁻¹ instead of 33.27 for adults,
  but 222Rn needs the 33.27 (226Ra 0.020 → 0.196 % rms with 30), and the
  rest follows radium's bone uptake: not resolved.

Still open: 228Ra and 224Ra, 223Ra, radon, 85Y, 85mY and 87Y swallowed,
81Sr, 87Zr's and 90Mo's bladder wall at 3 months, 133Ba at 1 year.

## Looked at after methane and rubidium, left open (2026-11-27)

- **Inhalation has offsets by age that every nuclide shares.** The
  effective dose of an inhaled nuclide against the annex, median over the
  nuclides of a half-life class (quartiles within ±0.003 %): under an hour
  +0.02 % at 3 months, +0.018 at 1 year, +0.008 at 5, −0.033 at 10, 0.00 at
  15 and −0.005 for adults, the same for Types F, M and S; from 1 day to 30
  days about half of it; long-lived Type S nothing. Injection and ingestion
  show none (within ±0.002 % at every age but 3 months). So it is in what
  the respiratory tract is given at each age. Not Table A.1's four figures
  alone: every one of the 10-year-old's five fractions moved by the most
  its rounding allows moves e by 0.029 %, less than the 0.033 % asked.
  Publication 66's deposition model, built from its Tables 12, 13 and 15
  with the errata of Publication 71 and Supporting Guidance 3 and the ET
  split of Publication 130 (para A15), reproduces Publication 158's Tables
  A.2-A.4 to 0.1-0.8 % by region and age (the aerosol integrated over the
  aerodynamic diameter for the AMTD rows too, tidal volume as B/f and flow
  as 2B), not to their four figures: Table 15's anatomical inputs are
  rounded, and mouth breathing at heavy exercise is not right yet.
  This is most of what is left between 0.05 and 0.1 % for the short-lived
  nuclides inhaled at 10 years (half-lives of minutes: 101Tc, 120Sb, 128I,
  94Y, 63Zn, 106Ag and some 25 others).
- **The pelvic organs after a parent whose progeny lasts minutes**: the
  bladder wall, prostate, ovaries and uterus 0.05-0.10 % high (uterus 0.17 %
  for adults after 137Cs, in the OIR Data Viewer too) after 137Cs (137mBa,
  2.6 min), 66Ni (66Cu, 5 min) and 128Ba (128Cs, 4 min), where 134Cs, 136Cs,
  63Ni and the other barium isotopes are exact. 137mBa's rates worked out
  from Publication 137 para 317 ("two times" barium's own: 19.44, 15.56,
  40.32 for the printed 19.4, 15.6, 40.3; the soft tissues' return a third
  of 184) leave the pelvic organs as they are and put the bone surface
  0.04 % high: the printed figures stay.
- 224Ra once more: bismuth formed from lead in radium's soft tissue leaving
  slower (any rate from 59 d⁻¹ down to its ST2's) takes away the same part
  of the ask each time (0.072 → 0.056 % rms over the viewer's organs); five
  knobs together leave 0.029, with thallium's rate up 186 %: no mechanism.

Still open: 228Ra, 224Ra and 223Ra, radon, 85Y, 85mY and 87Y swallowed,
81Sr, 133Ba at 1 year, the inhaled offsets by age, the pelvic organs above.

## Spontaneous fission in the ICRP 60 system (2026-11-27)

The ICRP 60 system had no spontaneous fission; SEECAL's manual of 1993 says
SEECAL leaves it out. SEECAL 8.4, DCAL's of 2006, counts it: its routine
SponFiss and the SEE routine after it, read from the program and checked
against SEECAL's own tables ("full table" splits the SEE by radiation, "low-hi
let" by LET), with the fission records of a copy of DCAL's decay data set to
0 and 1 neutrons to part the neutrons from the rest. Per fission, with Z and
A the nuclide's, nu the record's and X = 92 A/236 + 5.98 - Z:

- fragments: 2 x (0.0698 Z^2/A^(1/3) - 10.988) MeV, absorbed as alphas are,
  wR 20 (168.70 MeV for 238U to 191.39 for 248Cf in SEECAL's tables, all
  within 0.04 MeV of the formula);
- neutrons: nu x (0.75 + 0.65 sqrt(1 + nu)) MeV, Terrell's mean energy, wR
  10, spread as photons of 0.03, 0.05 and 1 MeV in the proportions 5.37 :
  6.94 : 1.81 (the SEE is nu x E x sum c E_k SAF(E_k));
- prompt gammas: SEECAL's 42 lines, 8.636 photons, 7.65 MeV; delayed gammas:
  its 28 lines, 7.22 MeV, times 0.02796 X^2 (1 at X = 5.98);
- betas: X of 0.2058 X MeV, absorbed as electrons (over 0.2 MeV in bone);
- the photon SAF of these lines linear in energy, above 4 MeV the line
  through the 2 and 4 MeV values, none under 10 keV or below zero, at most
  1/mass of the target;
- from the red marrow, Other and BT-Soft into the marrow and bone surface
  the fragments go through SEECAL's alpha routine, which adds a recoil:
  4.0026/(A - 4) more.

The page's SEE is then SEECAL's to its four figures in every pair of seven
fissioners' ingestion sources (2,000-3,000 pairs each), but where SEECAL
slips, and the doses of DCAL's runs to 0.5 % in every organ when the slip is
copied.

**SEECAL 8.4 slips twice, ICRP 72 does neither.**

- SEECAL's routine for alpha and electron fractions takes its yield from the
  variable that holds the yield of fissions, and the fission routine, for a
  bone region, the red marrow, Other or BT-Soft as source and the red marrow
  or bone surface as target, puts the yield of betas there. From that first
  pair on -- sources in the order of the request file, which is the order
  the model lists them, targets in SEECAL's -- the fission photons count X
  times (4.7-7.4). Californium's model lists the liver after the bone
  surfaces, plutonium's before them: DCAL's doses to organs holding little
  250Cf, 252Cf or 254Cf come out 18-36 % above ICRP 72's, 244Pu's within 4 %.
  Without the slip, 250Cf's kidneys, muscle, brain, thyroid and lungs are
  0.97-1.03 of ICRP 72; with it 1.07-1.25.
- From the airway layers (ET, BB and bb to their basal and secretory cells)
  SEECAL gives the fragments the electron fraction, at the beta energy, of
  the pair whose fraction it looked up before (DCAL's AF_ELEC.LNG filled with
  0.5, E/10 and (E/10)^2 gives 0.5, Eb/10 and about Eb^2/100; zeroing
  AF_ALPHA.LNG changes nothing). ICRP 72's lungs and ET for the strong
  fissioners are those of the alpha fractions of 2.5 MeV: of their e, lung
  and ET values 114 of 126 round to ICRP 72's two figures at 2.5 MeV, 50 at
  2.4, 58 at 2.6; DCAL's own 252Cf Type M has lungs 0.92-0.94 and
  ET 0.82-0.84 of ICRP 72. 2.5 MeV is a point of ICRP 66's table.

Against ICRP 72's database, all of DCAL's batch: e rounding to its two
figures 73.0 → 73.4 %, organ doses 71.1 → 71.5 %. 48 cases move, 244Pu most
(e 0-2 → 5-6 of 6 by every route, organ doses 5-31 → 133-144 of 156), then
250Cf (organ doses 8-22 → 135-139) and the chains through a fissioner (246Cm,
254Es, 248Cf, 258Md, 250Bk, 254Fm, 238U); seven values at rounding edges go
the other way (moves of 0.1-0.8 %). The four ICRP 72 lists that DCAL's
batch files leave out (FGR 13 names 248Cm, 250Cm, 252Cf and 254Cf, with
244Pu, as not addressed), run with their element's cases (246Cm's, 250Cf's):
e, lungs, ET, bone surface, liver, kidneys, brain and muscle within 5 % of
ICRP 72 by ingestion and every type it gives, 196 of 216 of their e, lung
and ET values rounding. They joined the page's list the same day (below).

**Red marrow to bone surface: the alpha recoil counts** (see60.js). FGR 13
(appendix B) leaves recoils out for sources in bone surface or volume only;
SEECAL counts them from the red marrow: 244Pu's SEE there 1.016 times what
it was.

Tests: SponFiss's numbers for 254Cf; 244Pu's SEE against DCAL's four
figures in six pairs; with local/icrp72.json, 244Pu swallowed and 250Cf
Type M within 5 % in organs that hold little of them, 254Cf and 252Cf Type M
and 248Cm Type S (with their element's cases) within 5 % in e, lungs and ET.

Left open: Other to bone surface and red marrow where the red marrow is
named (the page's equation (9) gives below zero for alphas, SEECAL about the
soft tissue's; four thousandths of the bone surfaces' own and less).

## 248Cm, 250Cm, 252Cf and 254Cf in the ICRP 60 list (2026-11-27, later)

DCAL's batch files for FGR 13 leave these four out, as FGR 13 does, its
dosimetry having no spontaneous fission; Publication 72 gives them. With
fission counted they are added: gen-dose-icrp60.mjs (addLeftOut) gives each
the forms of the other isotopes of its element, which the batch files run
all alike (curium by ingestion and Types F, M and S with the adult at 25
years, californium the same with the adult at 20), placed after the
isotopes of lower mass, and stops if the isotopes of an element ever
differ. Only cases.json changes: 757 → 761 ingestion and 2,303 → 2,315
inhalation cases; the rest of the generator's output is the same byte for
byte.

Against ICRP 72 (which gives californium as Type M only): of the four's
values 64 of 72 effective doses and 1,708 of 1,872 organ doses round to its
two figures, the farthest 1.059 (252Cf Type M at 1 year, the remainder).
All of DCAL's batch with them: e 73.4 % rounding, organ doses 71.6 %. The
page now has every nuclide of Publication 72 but 193mIr, which DCAL's ICRP
38 data do not carry (Publication 72's 98Nb of 51.5 minutes is the page's
98mNb).

## Other and BT-Soft to the bone targets, as SEECAL has them (2026-11-27, evening)

238U swallowed was 1 % low against ICRP 72 and DCAL alike, its bone surface
0.964-0.987 and red marrow 0.987-0.993 of DCAL's, everything else 1.000.
The page took equation (9) of SEECAL's manual to the bone targets for
electrons and alphas from Other: the whole body's 1/M_WB less the named
regions' fractions to them, divided by M_Other. Where the model names bone
volumes and the red marrow that comes out below zero (238U's, 241Am's,
226Ra's), where it names bone alone under a third of SEECAL's (90Sr's adult
bone surface). SEECAL's own SEE, from DCAL runs of 238U, 90Sr, 226Ra, 241Am,
232Th, 210Pb, 55Fe and 59Fe with their SEE files kept:

- **from Other** a region the model names gets no electrons or alphas, every
  other target 1/M_Other, the bone surface and red marrow as any soft
  tissue; alpha recoils alike (without them 1.7-1.9 % short);
- **from BT-Soft** (iron's model only) 1/M to every target, M the body
  tissues less the bone volumes, and to the bone surface the share of the
  endosteal tissue in the marrow: 1.000, 0.830, 0.650, 0.650, 0.650 and
  0.500 of 1/M from the newborn to the adult, SEECAL's table 2 note b.

With these every pair of those SEE files agrees to 0.2 % (but a few photon
pairs of 1e-18 Sv at 0.4-0.6 % and DCAL's fission slip), Body Tissues and
Blood (137Cs) as before. 238U: e 0.999-1.000 of DCAL's, bone surface and red
marrow 0.999-1.000; against ICRP 72 e 0.985-1.009. Against ICRP 72's
database, all of DCAL's batch: e rounding 73.4 → 73.9 %, organ doses 71.6 →
71.8 %; of 672 cases that move 407 gain (129 e and 1,253 organ values round
now), 253 lose (55 and 413) and 12 come out even. The losses are short-lived
beta emitters (Sb, Te, Ba, Nb, In, La, Ga, Hf...) whose bone surface rises
1-3 % to DCAL's: 66Ga Type M, 143La Type F and 127Sb swallowed are now
DCAL's to 0.1-0.3 % in bone surface and red marrow, ICRP 72's bone surface
1-3 % lower than both. That belongs to what DCAL and ICRP 72 differ by (the
lanthanides and short-lived nuclides 3-7 % high), still to be looked at.

Against the 36 DCAL runs of 2026-11-27: e within 0.6 % in all but the four
whose special files dcal-run.sh does not pass (225Ac, 125I Type M, 106Ru
and 123Te Type S); 241Am Type M e 0.989-1.001 of DCAL's with every organ
within 0.3 % (the page's e is ICRP 72's, 0.995-1.003). Test: 90Sr's and
241Am's adult Other and 55Fe's BT-Soft at 5 years to the bone surface and
red marrow as DCAL's four figures.

## The two organs: 125Cs's thyroid and 234Pa's bladder (2026-11-27, night)

**234Pa (Type M)**: its bladder 1.06-1.32 of DCAL's, liver 1.13, bone
surface 0.82-0.85, is the protactinium model: the page takes ICRP 30's
(PA_I30, shared kinetics) as Publication 72 did, DCAL FGR 13's updated one.
Against ICRP 72 every organ is within 0-5 % (bladder 1.007-1.031); its lungs
4-6 % above, and so e 3-6.5 %, as DCAL's are for short-lived nuclides.

**125Cs**: the thyroid 0.75-0.85 of DCAL's, every other organ equal; against
ICRP 72 every organ but the stomach 0.6-0.8, e 0.85-0.97 -- DCAL as low.
ACTACAL's log of a DCAL run with its files kept shows what it does: 125Xe
born in the body leaves from every compartment for excreta at 1000 d-1
(0.1 % of it decays first) and the 125I born of that takes iodine's model.
ICRP 72 does neither: with 125Xe and 125I following caesium's model, in the
lungs too, 125Cs comes to ICRP 72 by every route (e 0.988-1.033, thyroid
0.996-1.019 swallowed). But 127Xe (from 127Cs) and 79Kr (from 79Rb) do
escape in ICRP 72: following the parent their e comes out 1.08-1.35 times
its, escaping 0.99-1.04. FGR 13 (Treatment of decay chain members) names
only radon's rules for noble gases. What tells 125Xe from the others is the
radioactive iodine behind it, so model60.js keptGas: a noble gas followed
in the chain by a radioactive member that is no noble gas stays with the
parent, in the body and the respiratory tract, after the rules for radon
and 83mKr; xenon from iodine still leaves (its daughters are xenon or
stable). A half-life rule (gases under a day stay) fits the same three
cases; no case in ICRP 72 tells the two apart.

Against ICRP 72's database: 8 cases move, 125Cs (e 0-1 → 4-5 of 6 by every
route, organ doses 2-5 → 116-131 of 156) and 226Ac a little (its 222Rn,
followed by 218Po, now stays: 12 more organ values round); e rounding 73.9
→ 74.1 %, organ doses 71.8 → 72.0 %. Tests: the chain's compartments
(125Xe kept, 127Xe and 79Kr never born) and, with local/icrp72.json, 125Cs
swallowed and Type M within 5 % of ICRP 72 in e, thyroid, muscle, bone
surface, lungs.

## Photons between the tabulated energies: the energy per photon, linear (2026-11-27, night)

The photon SAFs of the Cristy-Eckerman phantoms are tabulated at 12
energies, 10 keV to 4 MeV. DCAL's SEECAL 8.4 interpolates the SAF itself
linearly in energy (SEECAL.INI `'gamdos', 'linear'`; the other choice it
offers is `'pchip loglog'`), and FGR 13 and the SEECAL manual (ORNL/TM-12351)
say "interpolates linearly between energies". The page did as DCAL. Against
ICRP 72's database that left two systematic gaps:

- beta, EC and IT parents under a day were 0.5-0.7 % high (medians, every
  age and route), near the sources only: the gut walls +0.5 %, the organs
  beside them +0.7-1.1 %, the bone surface +1.7 %, the brain, thyroid and
  breast not at all;
- emitters of X-rays between the tabulated energies were further off: e up
  to 6.6 % high (165Er Type M), organs up to 13 % (119Sb's extrathoracic
  airways 1.13, 145Pm's adult testes 0.90).

Full runs against ICRP 72's database (share of values that round to its two
figures, e / organ doses):

| between the tabulated energies | e | organs |
| --- | --- | --- |
| SAF linear in E (DCAL) | 74.1 % | 72.0 % |
| SAF log-log | 80.6 % | 79.7 % |
| SAF by PCHIP in log-log (SEECAL's other choice) | 77.8 % | 76.0 % |
| ln SAF linear in E | 77.7 % | 73.6 % |
| E × SAF linear in E | **82.2 %** | **85.3 %** |

Scored by the interval that holds most of a case's photon energy, E × SAF is
the best in every one from 10 keV to 4 MeV (30-50 keV 47.6 → 89.0 %, 50-100
keV 58.0 → 83.1 %, 500-1000 keV 74.2 → 86.9 %). Log-log was better than
linear above 30 keV and worse below. On the emitters of photons under 100 keV
these did no better: the SAF or E × SAF linear in ln E, a natural cubic
spline in ln SAF against ln E (the curve TM-8381 smoothed the SAFs with),
and log-log above 15, 20, 30, 50 or 100 keV with linear below. DCAL itself,
run with `'pchip loglog'`, fits no better at low energies: 41 of 108 values
of 231Th swallowed round (105 with the SAF linear).

So see60.js interpPhoton: between the tabulated energies, the energy a photon
leaves per kilogram, E × SAF(E) -- the term of the SEE sum -- is linear in
energy. The SEECAL manual's sentence fits this as well as DCAL 8.4's reading.
1,942 cases move closer to ICRP 72, 139 further away; e rounding 74.1 → 82.2
%, organ doses 72.0 → 85.3 %; against Publication 119's e (Tables F.1, G.1)
78.6 → 87.1 % swallowed, 72.1 → 79.9 % breathed in. The X-ray emitters come
within 5 % (165Er Type M's extrathoracic airways 1.05-1.09 → 0.98-1.01).
The short-lived excess falls to +0.2-0.4 %, and long-lived nuclides sit
0.2-0.3 % low; no cause found for either. Further off than before: 231Th and
231U, both giving protactinium's X-rays (231Th swallowed: the adult's organs
far from the gut 3-7 % high), and gold isotopes (195Au Type F 2-5 % low).

Fission's photon lines keep SponFiss's own interpolation (the SAF linear,
the line through 2 and 4 MeV above 4 MeV): with E × SAF they move 6 of
17,820 values of the fissioners, four cases closer and three further.

The page now differs from DCAL wherever photons fall between the tabulated
energies (165Er's extrathoracic airways 0.93 of DCAL's). The tests that pin
the page's SEE to DCAL's four figures interpolate as DCAL does (`photons:
'saf'`). New tests: a 40 keV photon in the adult liver both ways; with
local/icrp72.json, 145Pm swallowed, 165Er Type M, 181W Type F, 119Sb Type M
and 137Ce Type S within 3.5 % of ICRP 72 in e and the organ that hangs on
their X-rays at every age (with the SAF linear up to 1.13).

The child remainder is a separate gap, left open. ICRP 72's printed
Remainder at 3 months to 10 years behaves as if muscle weighed about 1.4-1.6,
3.9, 7.6 and 12.8 kg. FGR 13 Table B.1, DCAL and the page use 0.76, 2.5, 5
and 11 kg. Short- and long-lived nuclides give the same masses, so they are
those at intake. Refitted this way, ICRP 72's own Remainder, rebuilt from its
own tissue values, rounds back 63-72 % instead of 42-53 %. The effect on e is
a few hundredths of a percent; no source for these masses was found.

## 1 MeV = 1.6e-13 J in the ICRP 60 system; whose numbers ICRP 72's are (2026-11-27, afternoon)

**A uniform 0.19 %.** With the photons as above, the page's adult doses sat
above ICRP 72's by one factor everywhere. Scaling the page's values and
counting how many round to ICRP 72's two figures, the count peaks at 0.9981
(flat within 0.15 points from 0.9979 to 0.9985; 63,174 adult values), and
at the same place for every part of them: alpha emitters 0.9980, the others
0.9981, half-lives under a day 0.9980, over 10 years 0.9981, swallowed
0.9981, Types F, M and S 0.9977, 0.9982 and 0.9986. Short-lived nuclides
are there at every age at intake. A factor that is the same for an alpha
particle absorbed where it is emitted and for a photon from another organ
is a constant of the calculation: 1.6 / 1.602176634 = 0.99864, the rounded
joules per MeV of Publication 30's formula (H = 1.6e-10 U SEE), which the
ICRP 103 system already has for the same reason (see103.js: the annex of
Publication 158 to six figures). see60.js MEV is now 1.6e-13.

**Not SEECAL's numbers.** The SEECAL manual of 1993 (ORNL/TM-12351, Figure
6) prints the SEE of 224Ra for the six phantoms. With `dcal` (the SAF itself
linear in energy, 1 MeV = 1.602176634e-13 J) the engine gives 45 of its
values to their four figures (within 0.04 %): alpha self-doses, walls from
contents, and photons from organ to organ. With E × SAF linear the photon
pairs are off by up to 3 % (rms 1 %), with 1.6e-13 the self-doses by
0.136 %. So ORNL's program of the time computed as DCAL 8.4 does, and ICRP
72's printed numbers, which follow E × SAF and 1.6e-13, are another
program's. The ICRP's Task Group on Dose Calculations worked with four
independently written programs for Publication 68 (IMIE, DCAL, DOSAGE and
NRPB's PLEIADES; ORAUT-OTIB-0028), and DCAL's own mass file notes values
"used by Phipps" (REGMASS.A00, 1995). Help said the ICRP calculated
Publication 72 with DCAL; it now says what is known.

Against ICRP 72's database: e rounding 82.2 → 83.5 %, organ doses 85.3 →
86.2 %; against Publication 119's e 87.1 → 88.8 % swallowed, 79.9 → 81.0 %
breathed in. By age at intake (e; organ doses without the remainder):

| | 3 months | 1 y | 5 y | 10 y | 15 y | adult |
| --- | --- | --- | --- | --- | --- | --- |
| e, 1.602e-13 | 79.2 | 80.9 | 82.7 | 82.2 | 82.0 | 83.4 |
| e, 1.6e-13 | 78.6 | 82.2 | 84.2 | 83.7 | 83.0 | 86.4 |
| organs, 1.602e-13 | 83.1 | 83.3 | 87.6 | 87.6 | 86.5 | 87.7 |
| organs, 1.6e-13 | 82.2 | 84.2 | 88.3 | 88.4 | 87.2 | 90.7 |

The `dcal` option (see, coefficients60) keeps both of DCAL's choices for
comparing with it; it replaces `photons: 'saf'`. New test: the 224Ra
example of the SEECAL manual, 22 values to four figures with `dcal`. Help's
"Checking it" table has its ICRP 60 rows from this run (99.0 and 98.9 %
within 5 %; 125Cs, 149Gd and 171Lu have left the list of intakes more than
10 % off at two ages).

**Children with longer-lived nuclides: open.** What is left after the
constant is with children. Doses delivered more than about ten days after
an intake at 3 months to 15 years are 0.4-0.7 % below ICRP 72's (soft
tissues, medians; half-lives under a day none, 1-10 d 0.05 % but 0.4 % at
3 months, 10-100 d 0.2-0.65 %, longer 0.35-0.7 %), alike for elements
whose models change with age and for those whose models do not, so it is in
how the dose per transformation follows the growing body. The page follows
DCAL 8.4 there to 0.1-0.3 % (90Sr, 60Co, 65Zn, 134Cs, 239Pu, 226Ra at six
ages). Fitted against the age at which the dose is delivered, ICRP 72 is
level with the page at each phantom age and above it between them (about
0.9 % at a third of the way from 5 to 10 and from 10 to 15 years, 1.7 %
from 1 to 5 and from 15 to 20). That is what a calculation in steps gives
that takes the SEE as at the start of each step, as the ICRP's later program
does (solve.js, the ICRP 103 system). Tried, none of them a rule:

- the SEE held from the start of each interval of DCAL's output times
  (WRITIM.DAT): children worse (organ doses at 3 months 83.1 → 79.7 %
  rounding, at 1 year 83.3 → 79.6), 15 years a little better;
- steps of one length from the intake: 60Co swallowed wants 13 d at 3
  months, 22 d at 1 year, 46-48 d at 5 and 10 years and 125 d at 15;
- EPACAL's dose rates summed by the trapezoid: 0.32 % more at every
  half-life and age, adults too, which ICRP 72 does not show.

The weight of the 1-year phantom at 100 days, 0.6536, is in DCAL's files
since 1994 (REGMASS.A00: "SF = 0.6536") and ICRP 72's 3-month-olds agree
with it for short-lived nuclides. Left as it is.

Smaller, also open: the walls of the large intestine 0.1 % further above
ICRP 72 than other organs at every route; ET after inhalation 0.4 %, with
a wide spread (78-80 % rounding).

## The ICRP 60 system in steps, as PLEIADES; the ICRP database to seven figures (2026-11-27, later)

**Two sources that settle what was open above.**

- Fell, Phipps and Smith, *The internal dosimetry code PLEIADES*, Radiat.
  Prot. Dosim. 124(4), 327-338 (2007): the program of NRPB (later HPA) that
  "delivered ... dose coefficients for a series of publications and CD's
  from ICRP 67 onwards". For an intake before adulthood it "is advanced by a
  time step dt small enough for the parameters to be regarded as constant.
  At the end of this increment new rates are interpolated and the procedure
  is repeated"; it "breaks up age-dependent calculations into intervals
  within which the SEE is regarded as fixed", the SEE of "the age at the
  start of the interval"; the steps range "from nine days in the first year
  of life to half a year during adolescence", and from adulthood (20 or 25
  years by the model) one step ends the calculation. "SEEs at intermediate
  ages are determined by linear interpolation based on inverse body mass."
- The ICRP Database of Dose Coefficients: Workers and Members of the Public
  (the ICRPDOSE installer; `innoextract` unpacks it, it need not be run). Its
  DATA folder has a file per nuclide, Fortran unformatted records: for each
  age, route and form the dose of every tissue integrated to 1, 7 and 30
  days, 1, 5, 10, 20, 30 and 45 years and 50 years or the age of 70, as
  4-byte reals (the program shows two figures). A year is 365 days there.
  `make-local-fixtures.py --icrpdose` writes local/icrpdose.json (15,174
  cases for members of the public; layout in the script). The two-figure
  local/icrp72.json (ORNL's Radiological Toolbox) holds the same numbers
  rounded.

**The steps.** Pure beta emitters spread through the body, with models that
do not change with age (36Cl, 87Rb, 35S, 33P), give the muscle a dose that
is the transformations in the body times one SEE, 1/mass of the body at the
age it is taken at. The page over the database, relative to the first day
and to the adult's same ratio (so that each nuclide's own constant drops
out), is flat in time only when the SEE is taken as PLEIADES took it:

| age at intake | step that fits | off with it, 1e-5 | without steps, 1e-5 |
| --- | --- | --- | --- |
| 3 months | 9 d (between 8 and 9) | 114 | 985 |
| 1 year | 40 d | 21 | 923 |
| 5 years | 50 d | 0 | 472 |
| 10 years | 50 d | 8 | 487 |
| 15 years | 180 d | 5 | 536 |

At 5 years 45.6 d leaves 36, 52.1 d 18 and 50 d none (87Rb to a year); at
15 years 150 d leaves 59 and 200 d 35 (35S). The first step is seen directly: the
dose to 7 and to 30 days of an intake at 5 years is that of the 5-year-old's
SEE throughout. The rates are held too: with the SEE alone in steps 137Cs
at 10 years is 0.5 % high by a year, with both it follows the database to
1e-5 at every time. So dose60.js HOLD_60: steps from the intake, 9 days
long while one starts before 1 year of age, 40 days from 1 to 5 years, 50
days from 5 to 15 and 180 days after that, until the last phantom's age and
the last age of any rate table; solve.js dose.hold makes each step a stretch
with the rates and the phantoms' weights of the age at its start. DCAL's
weights of the phantoms (dcalWeight; linear from 5 years) stay: with the
steps they are PLEIADES's to 1e-5 near 5 and 10 years. `dcal` keeps rates
and SEE continuous, for comparing with DCAL.

Against ICRP 72's two figures: e rounding 83.5 → 86.0 %, organ doses 86.2 →
88.5 %; Publication 119's e 88.8 → 90.2 % swallowed, 81.0 → 84.0 % breathed
in; by age e 84.6, 85.3, 85.4, 85.7, 85.4 and 86.4 % (3 months to adult;
78.6 to 84.2 % for children before). Against the database (committed doses,
14,046 case-ages matched by name): soft tissues within 0.2 % 58.2 → 71.1 %,
within 0.5 % 80.3 → 88.2 %; e within 0.5 % 68.2 → 76.3 %. A full comparison
takes 22 minutes instead of 9.

Tests: the stepping itself (36Cl at 5 years: the muscle's dose per
transformation the same to 30 and 50 days, and in the second step that of
5 years and 50 days); with local/icrpdose.json the table above (limits 150,
30, 5, 10, 10), 137Cs at 10 years level to 1e-4, and 60Co, 131I, 90Sr and
239Pu at every age and time within 0.15 to 0.35 %. Help: the head of the
ICRP 60 section names PLEIADES, a new item "Growing up", two references,
and the ICRP 60 rows of "Checking it" (192nIr Type F joins the near-ties).

**What the database shows next** (not changed here):

- The remainder: 53 % of its values within 1 % of the database (soft
  tissues 94 %); its masses or its formulation differ, and e carries a
  twentieth of it.
- The mass of the whole body: doses from the body tissues and from Other
  are 0.19 % high for adults for every pure beta emitter (3H, 14C, 36Cl,
  the muscle after 90Sr or 241Pu), 0.75 % at 1 year, 0.18 % at 5 and 10,
  0.07 % at 15 -- PLEIADES's body would weigh 68.96, 9.615, 19.49, 32.68
  and 55.86 kg against DCAL's 68.831, 9.5431, 19.458, 32.620 and 55.825.
- Lungs and ET after inhalation (two thirds within 0.5 %); the walls of the
  large intestine 0.1 % high; 40K 0.3-0.7 % low; strontium and barium in
  infancy 0.05-0.6 % and caesium between 1 and 5 years 0.17 % off with the
  steps; the first year's step (8.85 d fits a month, 8.1 d a year).
- The names of some isomers and chemical forms differ between the database
  and the page and are not matched yet (2,341 of 2,999 cases per age are).

## The remainder, its split and the colon as the ICRP database has them (2026-11-27, evening)

**The database's own bookkeeping.** local/icrpdose.json holds for every
intake the committed dose of each tissue and, beside them, the remainder,
the colon and e, all to seven figures. So the rules that join them can be
read off the database alone, without this page's dosimetry in between:
15,054 intakes at the six ages (each series at its last stored value).
Five nuclides are stored to two figures only (228Th, 231Th, 232Th, 227Ra,
231U: ratios such as 4.700 and 11.000 between their tissues) and are left
out of what follows.

- **e** is the sum of w_T H_T with the gonads the higher of testes and
  ovaries, the oesophagus the thymus series and 0.05 of the remainder: to
  1e-6 for 99.9 % (with the ovaries always 93.8 %, the testes 12 %, the
  mean 6 %). Nineteen single intakes are 0.5-12 % off their own tissues
  (131mBa Type F and 133mBa Type M at 3 months, 241Pu Type S at 1 year ...).
- **The colon** is 0.568 of the upper and 0.432 of the lower large
  intestine's wall: a least-squares fit gives 0.568000 and 0.432000 at every
  age, and 99.5 % of the intakes whose two walls differ follow it to 1e-5.
  With ICRP 67's 0.57 and 0.43, 2 % do. (The walls' 210 and 160 g make
  0.5676.)
- **The remainder's masses.** A least-squares fit of the unsplit intakes'
  remainder on the doses of the ten tissues the page had in it, per age,
  with the muscle's mass held (outliers trimmed; 85 % of the intakes then
  fit to 5e-6), gives the masses relative to the muscle's. The thymus comes
  out at zero (-0.0001 to -0.01 g) at every age. For the adult the others
  are the page's (14.0002, 1399.99, 639.999, 310, 99.998, 179.999, 79.996 g)
  but the ET airways 15.000 g, not 15.5. For children every tissue came out
  low by one factor per age, 0.6378, 0.6579, 0.8594 and 1.0476 at 1, 5, 10
  and 15 years: the muscle is 3,920, 7,600, 12,800 and 21,000 g there (40 %
  of a body of 9.8, 19, 32 and 52.5 kg) against the phantoms' 2,500, 5,000,
  11,000 and 22,000 g, and the other tissues the phantoms' own; the airways
  2.1, 4.1, 6.8 and 11 g. At 3 months every mass is 100/365 of the way from
  a newborn's to the 1-year-old's, which makes the newborn's muscle 1,360 g
  (40 % of 3.4 kg) and airways 1.2 g. These are the masses the two-figure
  values of ICRP 72 had hinted at (above: "about 1.4-1.6, 3.9, 7.6 and
  12.8 kg").
- **The masses are those of the age at the intake.** With them the
  committed doses of the nine tissues give the committed remainder to 1e-5,
  for short- and long-lived nuclides alike. (The page had let the masses
  grow with the child and integrated the weighted dose rates.)
- **The split is decided on two figures.** The database's choice against
  the ratio of the highest remainder tissue to the highest weighted one:

      ratio           by mass   split
      below 1           8,699       0
      1.000-1.005          23       0
      1.005-1.01           12       5
      1.01-1.02            22      17
      1.02-1.05            16      60
      1.05-1.08             3      62
      above 1.08            0   6,081

  11C as a gas shows what decides: its chemical forms have the same ratio
  of pancreas to ovaries (1.013 at 10 years) and doses that differ by a
  factor, and the database splits three of them and not the fourth. With
  both doses rounded to two figures and the split made when the remainder
  tissue's is then the higher, the choice is the database's in 15,000 of
  15,000 intakes where the two ways can be told apart. Exact comparison
  misses 76, three figures 62, "at least equal" on two figures 121, a margin
  of 5 % 85.

With all of it the database's remainder follows from its own tissues to
1e-4 for every one of the 15,054 intakes, and to 1e-5 for 98.7 % of all
15,174 with the five two-figure nuclides counted in.

**What the database's help says of it** (RPDHLP.chm in the installer;
extract_chmLib unpacks it; "Equivalent dose to remainder tissues" and
"Target tissues"). The split: "In the calculations for Publication 72 the
remainder formulation was based on a comparison of numerical values of
equivalent doses rounded to two significant figures. This has the advantage
that the reader, who has access only to two significant figures, would
decide on the same formulation as the computer code used to generate the
results", while for workers (Publication 68) the database compares "in the
full significance of the computer"; and the formulation that applies to the
committed dose is applied at every time. That is what the numbers show. Two
things it says they do not show: "the mass-weighted mean dose to the ten
organs and tissues listed in Table 9 of Publication 68", with the thymus at
20 g -- with the thymus in at the phantoms' masses 11-41 % of the public's
remainders fit to 1e-5 instead of 98.7 % -- and "H(colon) = 0.57 H(ULI) +
0.43 H(LLI)". The children's masses are not in it.

**In the engine.** dose60.js REMAINDER_60 has the nine tissues with these
masses; `remainder60(H, intakeAge, split)` takes the mean of the committed
doses by the masses of the age at the intake (the adult's from 20 years)
and decides the split on two figures; TISSUES_60's colon is 0.568 and 0.432.
The integration no longer carries the remainder as targets of its own (the
remainder, the remainder without each tissue, and each tissue's share of
both: 121 rows beside the targets'), since fixed masses make it a weighting
of the committed doses; the parts of e in time (effectivePieces60) take the
same weights. worker.js's terms of e in time use remainder60 with the split
the committed doses decided. The tissue table lists the thymus with the
other tissues, no longer under the remainder. External exposure keeps its
own bookkeeping (external.js): FGR 12's phantom has an oesophagus of its
own, so the thymus is one of its remainder, and the colon is 0.57 and 0.43.
`dcal` does not change the remainder: DCAL's own e is not what that option
is for.

**What it brings.** Against the database (committed doses, 14,046
case-ages matched by name), the share within 0.1, 0.2, 0.5, 1 and 2 %:

    remainder        11.4  20.1  34.7  52.7  68.2  ->  32.4  52.1  69.2  83.8  92.7   (median 1.0063 -> 1.0015)
    e                28.3  47.5  76.3  89.8  95.9  ->  31.0  50.4  76.8  90.0  96.2
    large intestine  32.7  59.6  86.8  93.4  96.6  ->  37.2  65.2  86.9  93.4  96.6   (the colon)

Against ICRP 72's two figures: e rounding 86.0 -> 86.6 %, organ doses with
the remainder 88.5 -> 89.6 %, within 5 % 99.0 -> 99.3 % and 98.1 -> 98.7 %;
Publication 119's e 90.2 -> 91.6 % swallowed and 84.0 -> 84.3 % breathed in.
Effective doses more than 10 % off Publication 119: 24 -> 10 swallowed, 50
-> 34 breathed in. The intakes that Help listed as near-ties of the split
are level now: 31Si, 89Nb and 161Ho swallowed and 192nIr Type F at every
age, 198mAu Type M at 1 year (its 3 months stays). So are 56Mn, 115In,
142La, 177Yb, 115mCd, 113mIn, 250mEs, 131Ba, 198Au, 232Np (1.43), 133I,
244mAm, 133mBa, 149Gd, 185W, 237U (1.29) and 249Cm (1.36) at single ages.
Two came: 171Er Type M at 15 years (0.87) and 97Zr Type S at 15 years (0.90;
the adult was 1.10 before and is), where ET is 1-5 % above the lungs and
this page's two doses, 0.3-0.9 % from the database's, round together or
apart the other way. A full comparison takes 12 minutes (14 to 22 before).

The page's choice of split differs from the database's in 45 of 13,926
case-ages (81 with exact comparison). Twenty-two of them are not the same
nuclide: the database's Ta-180 and Ta-180m, and Rh-102 and Rh-102m, are the
page's the other way round (to be matched with the other names). Seventeen
are near-ties (75Se, 131mTe, 64Cu, 171Lu, 59Fe, 136Cs, 90mY, 133mBa, 171Er,
185Os, 198mAu, 212Pb, 97Zr, 200Pt, 239Np), where the page's ET is 0.3-3.6 %
or its lungs up to 1.5 % from the database's. Two are 207At Type F, whose ET
is a quarter high here. Four are 95Nb Type F, which the database shows for
what it is: its bone surface gets three to five times and its red marrow
up to one and a half times the page's dose, from the first day on (48V Type
F has the same marrow), so the bone surface is the highest weighted tissue
there and ET does not split the remainder; open.

Tests: remainder60 by itself (the masses of the adult and of 3 months, nine
tissues, the split at 1.07 and not at 1.049 of 1.01, a split given or
withheld), the colon's fractions; with local/icrpdose.json the database's
own bookkeeping on its 15,054 intakes -- the remainder from its tissues
within 1e-4 for all, the split as the two-figure rule has it in 14,987 of
14,987 where the two ways differ by 1e-3, the colon within 1e-5 for 99.5 %,
e within 1e-5 for 99.9 %. 307 engine checks, 167 in the browser. Help:
"Effective dose" of the ICRP 60 section says all of it; "Checking it" has
the new shares (99.6, 99.8, 100.0 % of 4,534 swallowed; 99.2, 99.7, 99.9 %
of 9,872 breathed in) and its table of intakes off at two ages loses five
rows and gains 97Zr Type S.

**What the database shows next:**

- 95Nb and 48V Type F: bone surface and red marrow (above).
- The mass of the whole body (0.19 % for adults, more in children), lungs
  and ET after inhalation, the names of isomers and chemical forms, as
  listed in the section before this one.

## 48V and 95Nb on bone surfaces (2026-11-27, late evening)

**What the split of the remainder showed.** For 95Nb Type F the database
does not split the remainder where the page did: its highest weighted
tissue is the bone surface, at three to five times the page's dose, with
the red marrow at one and a half times, from the first day on. 48V Type F
was the other intake left "not resolved" in Help, with two thirds of ICRP
72's red marrow.

**The models.** Ten elements have two systemic model files in DCAL's
library, one with the bone activity on the surfaces (_SUR) and one with it
in the volume (_VOL): P, V, Cr, Zn, Nb, Mo, Pd, Sn, Ta, W. DCAL takes the
first for a nuclide of 15 days or less (ORNL/TM-2001/190, 3.6; Publication
30's general rule), and so did model60.js. The database, each nuclide
swallowed by the adult with either file (the private surfvol.mjs; bone
surface, red marrow and e over the database's; 64 nuclides):

    nuclide   half-life   surface model        volume model
    117mSn     13.6 d     1.003 1.000 1.002    0.131 0.624 0.991
    32P        14.3 d     1.010 1.010 1.005    0.871 0.342 0.724
    48V        16.2 d     1.004 1.001 1.002    0.985 0.962 0.999
    103Pd      17.0 d     2.705 1.188 1.001    1.000 1.000 1.001
    178W       21.7 d     5.048 1.463 1.021    0.999 1.001 1.001
    33P        25.4 d     13.98 3.145 2.266    1.016 1.015 1.005
    95Nb       35.1 d     1.001 1.000 1.000    0.448 0.938 0.995
    188W       69.4 d     2.909 3.417 1.056    1.000 1.001 1.001
    93mNb      13.6 y     12.65 2.883 1.063    1.001 1.002 1.002

For 62 of the 64 the model that the split at 15 days chooses is within 1.2 %
of the database in both tissues (1.6 % for 33P), and the other one differs
from it by anything from nothing (nuclides of minutes, of which little
reaches bone) to a factor of 14. The two others are 48V and 95Nb, on the
surfaces in the database. By
inhalation, Types F, M and S at 3 months, 10 years and the adult, the same:
48V 1.002-1.018 in the bone surface and 1.001-1.004 in the red marrow with
the surface model (0.91-0.97 and 0.52-0.89 with the volume model), 95Nb
0.999-1.001 and 1.000-1.001 (0.19-0.87 and 0.52-0.99), while 33P, 103Pd and
178W stay with the volume model.

**Why.** The database's help (BIO.chm) gives the assignment element by
element "following the recommendations of ICRP Publication 30", and for
vanadium it reads: "it is assumed that V-49 is retained in bone volume and
all other isotopes are retained on bone surfaces." Its lists for tin (113,
119m, 121m, 123, 126 in volume), tungsten (178, 181, 185, 188), palladium
(103, 107), tantalum (179, 180, 182), phosphorus (33) and chromium (51) are
those of the 15 days. Niobium's page (Publication 56) says nothing of it;
there the doses decide.

**In the engine.** model60.js ON_BONE_SURFACES_60 = {V-48, Nb-95}, asked
before the half-life. dcal-compare.mjs gives the two the volume model, as
DCAL has them.

**What it brings.** 48V Type F: e 0.87-0.92 of Publication 119 -> 1.00 at
every age (1.001-1.002 of the database; bone surface 1.014-1.018, red marrow
1.002-1.004); 95Nb Type F 0.87-0.99 -> 1.00 (1.000; 0.999-1.001; 1.000-
1.001), and its remainder is no longer split. Both leave Help's table of
intakes off at two ages, which now holds 246Pu (the americium isomer), 207At
Type F and 97Zr Type S. Effective doses more than 10 % off Publication 119
breathed in: 34 -> 30. The page's split differs from the database's in 41
case-ages (45).

Tests: the choice of model for sixteen nuclides around the 15 days; with
local/icrp72.json, 48V and 95Nb Type F within 5 % of ICRP 72 in e, bone
surface and red marrow at every age; with local/icrpdose.json, 64 nuclides
of the ten elements swallowed by the adult, bone surface and red marrow
within 2 % of the database's (the tantalum-180 pair goes by other names
there and is left out). Help: "Systemic models" of the ICRP 60 section.

## The lungs' weights as the ICRP database has them (2026-11-27, late evening)

The database stores the parts its composite tissues are made of (series 24
to 31 of each record), so two more of its rules can be read off as the
colon's was, by least squares on the 10,026 inhaled intakes:

    ET   = 0.001000, 0.998000, 0.001000 of its three parts
    Lung = 0.167000, 0.167000, 0.333000, 0.333000, 0.001000 of its five

each to 1e-5 for every intake, at every age. ET is the page's (ET1, ET2 and
the lymph nodes). The lungs' weights add up to 1.001: the two cell layers
of the bronchi have 0.167 each, a sixth to three figures, where DCAL's
LUNGAS.DAT gives the mean of the two 0.333 (0.1665 each), as the page had
it. dose60.js TISSUES_60.Lung now has 0.167 and 0.167, which raises the lung
dose by 0.0005 of the two bronchial doses: 0.04-0.15 % for the five intakes
below, 0.1 % where all the parts get the same dose.

make-local-fixtures.py --icrpdose keeps the eight parts ("ET part 1" to 3,
"Lung part 1" to 5). Test: the database's lungs and ET from their parts
with the page's weights, within 1e-5 for all 10,026. The deposition
fractions in the database's help (RPDHLP.chm, by region, particle size and
age) are DCAL's to all four figures, 828 of 840 at the ten sizes the two
share, six ages and the worker; the other twelve are the adult's at 0.003
um, where the help repeats its 0.001 um block. So what is left in the lungs
and airways, 0.1-1 %, is not in the deposition.

**What it brings, and what it uncovers.** By the scores this rule alone is
a small step back: e rounding to ICRP 72's two figures 86.7 -> 86.4 %,
Publication 119's e breathed in 84.4 -> 84.0 %; against the database the
lungs and ET within 0.5 % 65.9 -> 64.3 % (their median 1.0013 -> 1.0019).
The parts say why (the private lungparts.mjs: the page's eight airway and
lung targets over the database's stored parts; its "Lung part 1" is the
bronchi's secretory cells and "part 2" the basal ones). After 60Co Type M
the page's parts are 0.1-0.5 % below the database's and the new weights
bring the adult's lungs from 0.9965 to 0.9978 of it (239Pu Type S 0.9988 to
0.9992); after 90Sr, 137Cs or 131I Type F every part is 0.1-0.6 % above it,
as every tissue of the body is after an intake that goes to blood (the
0.19 % of the whole body, open), and the lungs go from 1.0008, 1.0004 and
1.0028 to 1.0019, 1.0014 and 1.0043: a dose that is the same in all five
parts is a thousandth higher with weights that add up to 1.001. The old
weights hid that much of the excess. The rule is the database's own, exact for every intake, and the
split of the remainder compares the lungs it gives (the page's choice of
split differs from the database's in 40 case-ages, 41 before). It stays;
the excess is the next thing to find.

## Gold from blood to the body tissues only (2026-11-27, late evening)

The database's help gives every element's retention table (BIO.chm), which
can be set beside the page's systemic model files (the private biocmp.py:
the share and half-time of each compartment, the transfer compartment, the
prompt excretion). They are the same for every element with a table of
that form but gold -- and for gold neither is what the database's numbers
have. The help's table (kidneys and liver 10 % each, spleen 1 %, adrenals
0.1 %, 20 % excreted promptly, half-times of 8 and 200 d) is not Publication
30's gold, and the doses do not follow it: after gold breathed in as Type F
the page's liver, kidneys, red marrow, testes and muscle are all 0.975-0.978
of the database's, one factor for every tissue, which a kidney or liver of
its own would not give. Publication 30's gold is the whole body with 3 d,
all excreted in urine, and DCAL's Au.DEF is that, with one way more: 28.6
d-1 of the 1028.6 d-1 out of blood go straight to the bladder contents,
2.78 %. Without that way (the private gold.mjs):

    198Au Type F, adult      e 0.9979 -> 1.0030   liver 0.9752 -> 1.0013   kidneys 0.9758 -> 1.0013   bladder 1.0181 -> 0.9996
    198Au Type F, 1 year     e 0.9987 -> 1.0040   liver 0.9800 -> 1.0053   kidneys 0.9797 -> 1.0054   bladder 1.0064 -> 1.0034
    195Au Type F, adult      e 0.9931 -> 1.0015   liver 0.9747 -> 1.0015   kidneys 0.9751 -> 1.0015   bladder 0.9956 -> 1.0010
    198Au swallowed, adult   e 1.0006 -> 1.0010   liver 0.9895 -> 1.0005   kidneys 0.9920 -> 1.0004   bladder 1.0096 -> 0.9999

So the database's gold leaves blood for the body tissues only. gen-dose-
icrp60.mjs writes it as AU_I30 (Au.DEF without the way to the bladder),
beside the Publication 30 models of actinium and protactinium that ICRP 72
used, and assemble60 takes an _I30 model for the parent when there is one.
models.json got the one object appended, as the generator writes it (the
file round-trips through JSON.parse; nothing else in it changed). Tests:
AU_I30 is Au.DEF less that way and gold's blood feeds no bladder; with the
database, 198Au (adult and 1 year), 195Au and 199Au Type F within 0.7 % in
six tissues, the bladder wall among them.

The same comparison showed no other difference: where the help's table and
the page's file look different it is the mineral bone written as cortical
and trabecular halves, or the excretion written as a compartment. The
help's phosphorus has 1,500 d for the mineral bone where DCAL's file keeps
it for good (32P and 33P do not live to tell).

## Where the ICRP 60 system stands after the evening of 2026-11-27

From the run before the remainder (r60-step) to the last (r60-final: the
remainder and its split, the colon, 48V and 95Nb, the lungs' weights, gold).
Against ICRP 72's two figures:

    e rounding to the print            86.0 -> 86.4 %     (86.7 before the lungs' weights)
    organ doses rounding to the print  88.5 -> 90.0 %
    within 5 %: e, organ doses         99.0 -> 99.3 %,  98.1 -> 98.8 %
    Publication 119's e                90.2 -> 91.7 % swallowed,  84.0 -> 84.1 % breathed in
    e more than 10 % off P119          24 -> 10 swallowed,  50 -> 28 breathed in

Against the database, the share of 14,046 case-ages within 0.1, 0.2, 0.5, 1
and 2 %:

    e                28.3  47.5  76.3  89.8  95.9  ->  30.0  49.7  76.2  89.8  96.2
    soft tissues     46.3  71.1  88.2  93.7  96.0  ->  47.2  72.2  89.2  94.4  96.4
    large intestine  32.7  59.6  86.8  93.4  96.6  ->  37.2  65.2  87.0  93.4  96.6
    bone surface     32.0  55.1  78.8  90.2  94.9  ->  32.5  55.9  79.8  91.0  95.4
    lungs, ET        24.0  42.9  65.8  83.1  93.2  ->  24.4  42.2  64.7  82.5  93.2
    remainder        11.4  20.1  34.7  52.7  68.2  ->  32.9  52.7  69.5  83.8  92.8

Help's table of intakes more than 10 % off Publication 119 at two ages now
holds 246Pu (four rows; the americium isomer) and 207At Type F; 97Zr Type S
is at 0.905 and 1.11. Of the single ages left, most are near-ties of the
split (64Cu, 171Lu, 90mY, 171Er, 185Os, 190mIr, 198mAu, 212Pb, 97Zr, 200Pt,
239Np), 131mBa Type F at 3 months is the database's own e 12 % off its
tissues, and three polonium rows of the comparison's case list are the
workers' f1 against the public's table (the page's own 210Po is ICRP 72's
at every age).

**What the database shows next:**

- The excess after intakes that go to blood: 0.19 % in every tissue for
  adults (whole body, Other), more in children. The help's table of
  reference masses has DCAL's total body (68,831 g for the adult), so it is
  not a body mass that is printed there.
- The airways and lungs part by part (lungparts.mjs): ET1 after alpha
  emitters (a third of the database's for 239Pu, 1.09 for 210Po) and 1-2 %
  high after Type F; ET2 up to 0.7 % low for alpha emitters; the bronchi's
  two layers within 0.5 % but for 210Po's basal cells (1.04). The energies
  between the tabulated ones again, for alpha particles this time.
- 207At Type F's ET (1.26-1.30); 246Pu; 40K; strontium and barium in
  infancy; the names of isomers (180Ta and 102Rh are the other way round in
  the database) and of chemical forms.

## The mass of the body's tissues, and how blood is left (2026-11-27, night)

**The excess is a mass.** After a nuclide that goes to the whole body the
page's dose is above the database's by one factor in every tissue, bone
surface, red marrow, lungs and airways included, and from the first day to
the last (3H in the adult: 1.00191 at 1 d, 1.00192 after). So the kinetics
agree and the dose per transformation does not. Photons are not in it: 82Br,
whose dose is nearly all photons, is 1.0003-1.0005. The muscle over the
first day of an intake by mouth, page over database (cdcmp.mjs):

    nuclide   3 months   1 year    5 years   10 years  15 years  adult
    211At     1.00278    1.00761   1.00184   1.00187   1.00077   1.00199
    14C       1.00282    1.00764   1.00188   1.00190   1.00080   1.00202
    3H        1.00271    1.00754   1.00177   1.00179   1.00069   1.00191
    36Cl      1.00278    1.00761   1.00184   1.00187   1.00077   1.00199
    135Cs     1.00272    1.00755   1.00178   1.00180   1.00071   1.00193

A nuclide keeps its place among the five at every age to 1e-5 (their mean
energies per decay differ that much between the two calculations), and the
ages differ by far more than the nuclides do. An electron or alpha particle
from the whole body gives every target E/M, so these are ratios of masses:
the database spreads the whole body's activity over more than DCAL's
Body_Tis, by 0.76 % at 1 year and 0.08 % at 15. DCAL's REGMASS files say of
theirs "excludes contents of gb, ub, st, si, uli, lli" (3.5357, 9.5431,
19.458, 32.620, 55.825, 68.831 kg), and the database's help prints the same
six numbers as "Total body mass". Its doses have, by the mean of the five:

    newborn 3.5335   1 y 9.6155   5 y 19.4935   10 y 32.680   15 y 55.867   adult 68.966 kg

(the newborn's is the one that gives the 3-month-old's ratio with DCAL's
weights between the phantoms): 72.4, 35.5, 60.0, 42.0 and 135.0 g more than
DCAL's, 2.2 g less for the newborn. The adult's is the 135 g of the lower
large intestine's contents exactly (1.001961 against a mean of 1.00197). For
the children no account was found. The lower large intestine's contents are
18.3, 36.6, 61.7 and 109 g there: near at 5 and 10 years but 1.1 and 1.7 g
off, where the ages compare to 0.3 g, and far at 1 and 15. Tried besides:
the other contents alone or together (the heart's are 72.7 g at 1 year),
the old and new bladder contents of REGMASS's notes, sums of Cristy and
Eckerman's Table B-3, the nominal masses, three or four figures of DCAL's,
and an interpolation between the phantoms by inverse body mass that would
not land on a phantom at its own age. So the six masses are read off the
database, as the remainder's muscle was.

**What they were not fitted to.** Nuclides that go to the rest of the body
beside named organs, whose mass is the body's less those organs', the
mineral bone where bone is named and the heart's contents: a tissue the
model does not name, over the first day, page over database in 1e-5 above
one (othermass.mjs): the adult with DCAL's mass, then every age with these.

    nuclide (named)                       adult, DCAL's    1 y    5 y   10 y   15 y   adult
    33P (bone)                                 194         -17     -7    -10     -7     -7
    45Ca (bone)                                200         -33     -7    -16     -7    -10
    210Po (liver, kidneys, spleen, RM)         198         -21     -5     -4     -2     -4
    79Se (six organs)                          196         -21     -5     -4     -3     -4
    73As (liver, kidneys, spleen)              191         -15      0      2      3      3
    107Pd F (bone, kidneys, liver)             197         -13     55     21    -12     -1
    239Pu F (nine regions)                     177         -44     32     -3    -35    -25
    204Tl (kidneys)                            232          25     33     34     34     34

All within 0.06 % at every age, from 0.2 % (0.8 % at 1 year). In the mass
balance of the photons from the rest of the body the two masses give the
same to 6e-5 (60Co, 22Na, 54Mn, 65Zn and sixteen more); the one mass is
used throughout. see60.js BODY_TISSUES_60; `dcal` keeps REGMASS's.

**Potassium.** 40K was the one whole-body nuclide below the database, and
not by a factor: muscle 0.99669 at 1 d, 0.99404 at 7 d, 0.99340 from a year
on, the bladder wall 1.072 at 1 d. DCAL's K.DEF empties blood at 1000 d-1,
which is its way of writing "at once". With ICRP 30's transfer compartment
instead, a half-time of 0.25 d (the private variant.mjs), the muscle is
1.00181 to 1.00164 at every time and the bladder wall 1.0015 to 1.0011:
the factor of the mass alone. 42K the same (0.9969 and 0.9959 to 1.0013;
bladder wall 1.088 to 1.0010). The database's help says of potassium
"instantaneously distributed"; its doses have the quarter day.

**Fluorine, thallium, gold.** The other files with 1000 d-1 out of blood
are right about "at once", and the database means it: a minute and a half
in blood is enough for 0.9 % of 18F to decay there. With 1e7 d-1:

    18F     muscle 1.00655 -> 1.00000   liver 1.00895 -> 1.00000   bladder wall 1.01542 -> 0.99999   bone surface 0.99343 -> 1.00069
    194mTl  kidneys 0.98905 -> 1.00188  bladder wall 0.99973 -> 1.00151 (the other tissues' factor)
    201Tl   kidneys 1.00034 -> 1.00120
    200Au   bladder wall 0.99584 -> 0.99912 (muscle 0.99916)

With the quarter day instead thallium and fluorine are far off (201Tl
kidneys 0.73 at 1 d, 18F bone surface 0.38). gen-dose-icrp60.mjs writes
K_I30, F_I30, TL_I30 and AU_I30 with these rates out of blood; models.json
got the four objects as the generator writes them.

**Tellurium's other tissues take in the mineral bone.** With the masses
right, a tissue that a model does not name shows what the database takes
out of the rest of the body. Forty-eight nuclides of 36 elements whose
models name a bone region and have a rest of the body, each with the
mineral bone out of the rest (DCAL's way: 5 kg lighter in the adult) and
left in (the private mkother.py and othermass.mjs; the brain's committed
dose): out, all but one are within 0.5 % of the database (most within
0.1 %); in, those whose dose there is electrons' or alpha particles' are
4-8 % below it. The one is tellurium, the other way round:

    127mTe   muscle 1.0064, 1.0402, 1.0601, 1.0613 at 1 d, 7 d, 30 d, 1 y   ->   0.99959, 0.99962, 0.99967, 0.99969
    125mTe   muscle 1.0046, 1.0295, 1.0476, 1.0464                          ->   1.00007, 1.00026, 1.00039, 1.00024
    129mTe   muscle 1.0055, 1.0340, 1.0522, 1.0537                          ->   0.99976, 0.99977, 0.99980, 0.99979

(the rise over the first month is the dose from blood, which is the whole
body's in both, giving way to that from the other tissues). model60.js
BONE_IN_OTHER_60 = {TE}; see60.js takes `boneInOther`, dose60.js gives it
to the whole chain of a tellurium parent and to the shares of a chain's
Other. 132Te's muscle is 1.00001 of the database's.

**What it brings.** Against the database (14,046 case-ages), the share
within 0.1, 0.2, 0.5, 1 and 2 %, and the median:

    e                30.0  49.7  76.2  89.8  96.2  1.0016  ->  32.9  51.6  76.9  90.0  96.2  1.0014
    soft tissues     47.2  72.2  89.2  94.4  96.4  1.0006  ->  67.4  84.7  92.2  95.1  96.8  1.0000
    large intestine  37.2  65.2  87.0  93.4  96.6  1.0011  ->  47.0  70.7  87.9  93.7  96.8  1.0008
    bone surface     32.5  55.9  79.8  91.0  95.4  1.0012  ->  40.6  62.3  82.0  91.1  95.4  1.0007
    lungs, ET        24.4  42.2  64.7  82.5  93.2  1.0019  ->  35.6  49.5  66.6  83.1  93.4  1.0008
    remainder        32.9  52.7  69.5  83.8  92.8  1.0015  ->  46.0  60.0  71.0  84.5  93.1  1.0007

The soft tissues are level with the database at every age (medians 0.9998
to 1.0003; 1.0002 to 1.0013 before, the 1-year-old's highest). Against ICRP
72's two figures: e rounding 86.4 -> 86.7 %, organ doses 90.0 -> 92.1 %;
Publication 119's e 91.7 -> 91.9 % swallowed, 84.1 -> 84.3 % breathed in.
The lungs' weights of the section before, which had taken e's rounding from
86.7 to 86.4 %, no longer show an excess.

Tests: the four models' rates out of blood, and that the engine takes them;
BODY_TISSUES_60 and the whole body's SEE by it (DCAL's with `dcal`);
tellurium's Other with the bone in; with local/icrpdose.json, five
whole-body nuclides at six ages within 8e-5 over the first day (at least
74e-5 above with DCAL's masses), 33P, 45Ca, 79Se and 210Po's brain within
33e-5, 40K and 42K in time within 0.06 %, 18F's soft tissues within 9e-5,
201Tl's kidneys 0.13 %, three tellurium isomers' muscle and brain within
0.07 %. 319 engine checks. Help: "Dosimetry" and "Systemic models" of the
ICRP 60 section.

**Seen on the way, not done:**

- Nickel. 63Ni's and 59Ni's doses to the body are 0.9997 of the database's
  at 1 d, 0.9958 at 7 d and 0.9947 from a month on, alike in every tissue
  but the kidneys. Publication 67 gives 30 % to "all organs (including
  kidneys)" with 1200 d; DCAL's Ni.DEF has that in Body_Tis. The database's
  doses are those of the body's tissues without the heart's contents:
  68.466/68.831 = 0.99470. So there it is the rest of the body with nothing
  named, which needs a source region the engine does not have.
- Iron. 55Fe gives every tissue its model does not name 0.45 % more than
  the database with the new masses (0.65 % before): the dose from blood.
- Photon emitters in the rest of the body: 0.1-0.4 % either way by tissue
  (54Mn brain +0.2 %, pancreas -0.2 %; 65Zn, 125Sb, 7Be, 133Ba): how the
  photons of Other are put together.
- The database's Hg-203 Type F is not the page's (its brain has twelve
  times the dose): another chemical form under the name.

## Nickel's "all organs (including kidneys)" (2026-11-27, late night)

**What the doses say.** With the body's masses right, 63Ni's dose to every
tissue but the kidneys is 0.9977 of the database's at 1 d, 0.9939 at 7 d
and 0.9927 from a year on in the adult; 0.9938, 0.9934, 0.9932 and 0.9925
at a year after intakes at 15, 10, 5 and 1 years. That is the heart's
contents over the body's tissues at each age (500 g of 68.966 kg: 0.99275;
347, 219, 134 and 72.7 g: 0.99379, 0.99330, 0.99313, 0.99244): the 30 %
that ICRP 67 gives "to all organs (including kidneys)" with 1200 d is in
the database spread over the body without the heart's contents, which is
what the rest of the body is when a model names nothing. DCAL's Ni.DEF has
it in Body_Tis.

The kidneys say the rest. Theirs were 0.9967 of the database's in the
adult but 0.92 to 0.96 after intakes in childhood, falling over ten years:
the database's kidneys keep what they got at the intake, while a uniform
source gives them less and less as they come to be a smaller part of the
body (0.65 % of it at 1 year, 0.45 % in the adult). So: a second kidney
compartment with a share k of the 30 %, the rest in Other, both with
1200 d. Fitted age by age on the kidneys' committed dose over the muscle's
(the private nik.mjs), the same from 63Ni swallowed, 63Ni breathed in as
Type F and 59Ni:

    intake at     3 months   1 year     5 years    10 years   15 years   adult
    k             0.006477   0.006591   0.005961   0.005303   0.004444   0.004510
    kidneys / k   --         9.544      19.460     32.622     55.808     68.741 kg
    REGMASS       3.5357     9.5431     19.458     32.620     55.825     68.831 kg

k is the kidneys' mass over the "Total body mass" of the database's help
table (DCAL's Body_Tis) for the age group: 62.9 g/9.5431 kg = 0.006591, 116/
19.458 = 0.005962, 173/32.620 = 0.005304, 248/55.825 = 0.004442, and for the
3-month-old the newborn's 22.9/3.5357 = 0.006477. The adult's 310/68.831 =
0.004504 is not what the doses have: they have 0.004510 +- 0.000001, as if
the adult's mass were 68.74 kg; taken as 0.00451. With these, 63Ni:

    muscle     1.00000-1.00002 of the database at every time, every age (0.99993 the lowest, at 1 year)
    kidneys    0.9991 on the first day in the adult, 0.9996 at 3 months, otherwise 0.9999-1.0003
    e          Type F 0.993 -> 1.000, 59Ni Type M 0.995 -> 1.000 (adult)

gen-dose-icrp60.mjs writes it as NI_I72 (nickel67: Ni.DEF with the way to
Body_Tis divided, six ages); assemble60 takes a parent's _I72 model as it
takes an _I30 one. models.json got the one object. Tests: the model's
rates and that the engine takes it (not with icrp72: false); with the
database 63Ni's muscle within 1.5e-4 and kidneys within 0.15 % at every age
and time, 59Ni's muscle within 5e-4 (its X-rays and Auger electrons give
0.03 % less here in every tissue). 321 engine checks. Organ doses rounding
to ICRP 72's two figures 92.1 -> 92.2 %; soft tissues within 0.1 % of the
database 67.4 -> 67.9 %.

## Iron's other soft tissues (2026-11-27, late night)

After 55Fe every tissue that iron's model does not name was 0.45 % above
the database in the long run, but not by one factor: 1.0045 on the first
day, 1.0007 at 30 d, 1.0022 at a year, 1.0045 from 10 years on. And the
named ones were off the other way: the spleen 1.232 on the first day and
1.009 later, the liver 1.018 falling to 1.004 and rising to 1.031, the red
marrow 1.003 to 1.020, the bone surface 0.997 to 0.983.

ICRP 69's iron has plasma, red cells, marrow, liver, spleen and "other soft
tissues" (two compartments). DCAL's Fe.DEF, alone among its files, puts the
last in BT-Soft: the body's tissues without the mineral bone, which give
E/M to every target, the named organs with the rest. On the first day and
again in the long run those compartments hold much of the iron, and in
between the blood does, which is the whole body's in both calculations:
hence the pattern. With them in Other instead (the rest of the body: none
to a named organ, and its mass without the liver, spleen, marrow and the
heart's contents) -- the private variant.mjs, then the engine:

    55Fe, adult     muscle 0.99993-1.00039   liver 0.99921-0.99969   spleen 0.99932-0.99978   red marrow 0.99948-1.00007   bone surface 1.0007-1.0014
    59Fe, adult     all four tissues 1.0000-1.0004 at every time (the brain was 0.9954-0.9986)
    59Fe, 10 years  muscle 1.0000-1.0004, liver 0.9996-0.9998, spleen 1.0001-1.0014
    e, adult        55Fe swallowed 1.014 -> 1.000, Type M 1.013 -> 1.000

gen-dose-icrp60.mjs writes FE_I72 (iron69: Fe.DEF with BT-Soft read as
Other); models.json got the object. Tests: the model and that the engine
takes it; with the database 55Fe and 59Fe in four tissues at every time,
within 0.08 % for the adult and 0.22 % at 10 years. 323 engine checks.

Left: after an intake at 3 months every tissue is 1.2-1.4 % below the
database from a year on, with either reading (iron's rates in the first
year of life).

**Where it stands.** Against ICRP 72's two figures e 86.8 % and organ doses
92.2 % round to the print; Publication 119's e 92.0 % swallowed and 84.5 %
breathed in. Against the database (within 0.1, 0.2, 0.5, 1, 2 %): e 33.4
52.1 77.2 90.0 96.2; soft tissues 68.2 85.4 92.7 95.1 96.8.

## The airways and lungs part by part (2026-11-27, into the night)

The database stores the three parts of ET and the five of the lungs, so the
page's eight targets can be set beside them one by one (the private
lungsurvey.mjs; adult, Type M, committed doses, page over database). Its
"Lung part 1" is the bronchi's secretory cells and "part 2" the basal ones.

**Beta spectra are taken in groups.** For every beta emitter the alveolar
region, which absorbs all of an electron born in it, was 0.3-0.5 % below
the database (63Ni 0.9954, 14C 0.9966, 45Ca 0.9956, 36Cl 0.9959, 32P 0.9971,
90Y 0.9954), the lymph nodes the same, while alpha emitters (0.9998-1.0007),
55Fe and 51Cr (Auger electrons and X-rays: 1.0001, 0.9998) and the whole
body after the same beta emitters agreed. So in the airways the database
gives a beta emitter 0.3-0.5 % more than its mean energy. The page summed
N(E) E AF(E) over the tabulated spectrum by the trapezoidal rule, which
gives the mean energy within 0.15 %. Other sums of the same table, over the
mean energy of the decay data, beside what the database's alveolar doses
ask for:

    nuclide   database   trapezoid   groups at mid-interval   left ends   right ends
    63Ni      1.0053     1.0007      1.0056                   1.0514      0.9500
    14C       1.0035     1.0000      1.0035                   1.0385      0.9616
    35S       1.0033     1.0000      1.0033                   1.0371      0.9629
    45Ca      1.0052     1.0008      1.0051                   1.0485      0.9530
    99Tc      1.0031     0.9992      1.0031                   1.0416      0.9567
    147Pm     1.0056     1.0015      1.0058                   1.0487      0.9543
    36Cl      1.0027     0.9986      1.0028                   1.0405      0.9567
    89Sr      1.0025     0.9994      1.0028                   1.0377      0.9611
    32P       1.0027     0.9998      1.0027                   1.0341      0.9654
    90Y       1.0032     0.9986      1.0034                   1.0503      0.9469

The spectrum is a set of groups, one for each interval of the table: as
many electrons as the interval's width times the mean of N at its ends, all
at the energy of its middle (and not normalised to one electron per decay:
normalised, the fit is lost). see60.js spectrumAf does that now, with the
absorbed fraction of the middle energy; the alveolar region and the lymph
nodes of nine beta emitters are 1.0000-1.0003 and 0.9993-0.9997 of the
database. `dcal` keeps the trapezoidal rule.

**The absorbed fractions are Annex H's algebraic functions, not its
tables.** The airways' other parts stood further off than the alveolar
region. Two things were tried on the tables first. One entry of DCAL's
AF_ELEC.LNG is a slip (the secretory cells from the slow mucus at 1 MeV,
0.0247 between 0.0245 at 0.9 and 0.0133 at 1.5 MeV, where the fast mucus
has 0.0214), and a second looks like one (the basal cells from the fast
mucus at 1.5 MeV, 5.65E-3 beside the slow mucus's 6.11E-3). And an
electron's E x AF taken linear in energy between the tabulated points, as
the photons' E x SAF is, instead of AF itself: that halved the airways'
excess over the whole database (lungs within 0.5 % for 72 % of the intakes
by inhalation, from 62 %). But it left a pattern that no way of joining
the tables' points makes: after beta emitters ET1 1-2 % low at high energy
(90Y 0.98) and up to 13 % high at low (36Cl 1.009, 63Ni 1.129), and after
alpha emitters, where nothing had changed, ET1 anywhere from a third to
1.4 times the database (239Pu Type S 0.33, 244Cm 1.40) and the bronchial
cells after 147Sm 1.9 and 2.4 times.

Publication 66 itself has the answer. Annex H ends with "H.6 Algebraic
approximations" (para H28): "the calculated values of AF(T<-S) are
conveniently represented as functions of radiation energy by fitted
algebraic expressions. Appropriate expressions, which were developed by
A. Birchall and N. S. Jarvis (National Radiological Protection Board), are
given in Table H.7", with the parameters in Tables H.8 (alpha particles),
H.9 (electrons), H.10 and H.11 (beta spectra by their mean energy), and
"the approximate values so obtained represent the calculated values of
absorbed fraction to within about +-1 % relative error". NRPB's program
calculated Publication 72. The three functions, with x the energy in MeV
and logarithms to base 10 (the printed formulas do not say; with these the
functions reproduce the tables):

    1  AF = sum over k = 1, 4, 7, 10 of a[k] exp(a[k+1] (log(log x + a[k+2]))^2)
    2  AF = (1 - exp(-(x/a10)^20)) a1 (1 + a2 e^(a3 x) + a4 e^(a5 x) + a6 e^(a7 x) + a8 e^(a9 x))
    3  AF = G(a2, a3, a4) + G(a1 - a2, a5, a6) + a7 exp(-(a8 log(a9 x))^2),
       G(A, w, c) = A below x = 1/c, A exp(-(w log(c x))^2) from there on

Function 1 is for the sources on the surface, in the mucus and
sequestered, 3 for the bound ones (a1 is the constant at low energy:
0.1818, 0.25, 0.5, 0.4) and 2 for electrons from AI. The parameters were
read off the user's copy of the Annals (the scan's own text layer is too
garbled to use) and each row checked against the tables: at the tabulated
energies the alpha functions are within 0.2 % of Table H.1 at the median
and within 0.6 % for nine points in ten, the electrons' within 0.7 % and
2.7 % of Table H.2 from 0.05 to 2 MeV. Above 2 MeV the electrons' fall 10-
25 % below the table for the bronchi.

One thing the tables hide: para H21. The Monte Carlo calculation is of a
single airway in alveolar tissue, and the cross-fire to other airways "can
be adequately approximated by adding the surrogate calculated value of
AF(T<-AI) to each calculated value of the locally absorbed fraction";
Table H.2's values for the bronchial and bronchiolar sources "therefore
include the respective components". The functions are fitted to the local
part for the bronchioles (without AI's they are 30-70 % below the table
from 1 to 4 MeV), so AI's function is added for electrons from a source in
the wall of the bronchi or bronchioles. For alpha particles nothing is
added (adding the bronchioles' AI function there puts them 0.1-0.3 % too
high).

The page over the database, adults, committed doses (lungsurvey.mjs):

                    as committed before (d3daf9f0)        functions
                    ET1    ET2    BBsec  BBbas  bb        ET1     ET2     BBsec   BBbas   bb
    63Ni  M         0.810  0.987  0.964  0.980  0.984     1.0000  1.0000  0.9974  0.9990  1.0005
    14C   M         0.993  0.997  0.988  0.984  0.998     1.0000  1.0000  0.9971  0.9971  1.0004
    36Cl  M         1.019  1.008  1.002  1.008  0.998     1.0000  1.0000  0.9981  0.9973  1.0000
    89Sr  M         0.999  1.007  1.014  0.995  1.000     1.0000  1.0001  0.9987  0.9979  1.0002
    90Y   M         0.995  1.003  1.018  0.984  0.999     1.0001  1.0000  0.9986  0.9980  1.0002
    90Sr  S         1.012  1.009  0.995  0.992  0.994     1.0000  1.0001  1.0014  0.9996  1.0002
    147Sm M  2.25   1.000  1.064  1.908  2.435  1.006     0.9999  0.9990  0.9943  0.9940  0.9998
    234U  M  4.76   0.957  1.001  0.994  1.000  1.000     1.0008  1.0006  0.9978  0.9978  1.0011
    239Pu M  5.15   0.810  0.995  0.994  1.002  1.000     0.9989  0.9999  0.9969  0.9980  1.0004
    239Pu S  5.15   0.333  0.993  0.994  1.002  1.000     0.9972  1.0000  0.9968  0.9967  1.0003
    210Po M  5.30   1.093  0.996  0.999  1.042  0.999     1.0007  1.0000  0.9971  0.9971  1.0005
    244Cm M  5.80   1.401  1.000  0.996  1.040  1.000     0.9994  0.9998  0.9968  0.9970  1.0002
    252Cf M  6.11   1.023  1.000  0.993  1.006  1.000     1.0004  1.0001  0.9970  0.9972  1.0006
    207At F  5.76   1.480  1.189  0.994  1.141  1.000     1.0019  1.0049  0.9972  0.9981  1.0005

(alpha emitters with their mean alpha energy in MeV; "before" is DCAL's
way: the tables' points joined by straight lines, spectra by the
trapezoidal rule). The database's
alpha doses are not zero below the tables' cut-off energies, as the
functions are not; and the functions run smoothly where a target comes
within range, which is where chords through Table H.1's points go wrong.
A beta spectrum is taken through the electrons' functions in its groups;
Tables H.10 and H.11, by mean energy, are not what the database has (the
bronchioles would not come out to four figures after emitters from 63Ni to
90Y).

see60.js AF66_ALPHA, AF66_ELECTRON, af66; `dcal` keeps the tables of DCAL's
library, linear in energy. Fission fragments, which take the absorbed
fractions of 2.5 MeV alpha particles, go through the same functions.

**What is left in the airways.** The bronchi from their own sources are
off by a factor that is the same for the basal and the secretory cells,
for alpha and beta emitters, for Types F, M and S and from the first day
to the committed dose, and that depends on the age: page over database
1.0009 at 3 months and 1 year, 1.0047 at 5 years, 0.9976 at 10, 0.9994 at
15 and 0.9971 for the adult; the bronchioles 0.9974, 0.9985, 1.0005,
1.0011, 0.9979, 1.0004. It is not the target's mass: 5 to 10 years after
90Sr Type S, when only AI is left as a source, the adult's basal cells are
1.0000 of the database's (latebb.mjs). And not the deposit: the help
file's fractions are DCAL's to their four figures. The cause is not found.
Further: the secretory cells from AI's electrons 0.2 % high; ET1 after
alpha emitters near 5.2-5.5 MeV 0.1-0.3 % low (239Pu Type S 0.9972), where
the function rises by half per 0.2 MeV; photon emitters' alveolar region
0.3-2.5 % high (54Mn Type M 1.025), which is not the airways' absorbed
fractions; 144Ce Type S ET2 1.006; 224Ra Type M ET2 1.017 and its lymph
nodes 0.954 (the chain).

**The whole comparison** (2,999 cases, 14,617 values of e; the run before
this section's changes, then now):

                                                  before    now
    e rounding to ICRP 72's two figures           86.8 %    89.4 %
    organ doses rounding to the print             92.2 %    92.7 %
    Publication 119, e swallowed                  92.0 %    92.0 %
    Publication 119, e breathed in                84.5 %    88.2 %

    the ICRP database, share within 0.1 / 0.2 / 0.5 / 1 / 2 %, and the median
    e                 33.4  52.1  77.2  90.0  96.2  1.0014   43.3  63.3  82.9  91.6  96.5  1.0010
    lungs and ET      36.1  50.0  67.0  83.1  93.4  1.0008   48.1  63.0  78.7  88.9  94.7  1.0003
    remainder         46.6  60.7  71.6  84.5  93.1  1.0007   55.2  68.7  80.5  88.9  94.1  1.0004
    by inhalation only (9,534 intakes and ages):
    lungs             25.7  40.1  62.5  83.1  94.7  1.0017   37.8  55.5  75.0  88.9  95.9  1.0010
    ET                17.0  28.8  49.8  74.0  90.9  1.0044   40.2  51.6  71.7  85.3  93.4  1.0012
    e                 26.5  42.3  71.9  88.6  96.4  1.0020   41.0  58.8  80.4  91.0  96.7  1.0012

Help's rows for Publication 119 are unchanged (99.6 / 99.8 / 100.0 % of
4,534 swallowed and 99.3 / 99.7 / 99.9 % of 9,872 breathed in within 5,
10 and 20 %); 207At Type F, whose ET was a quarter high and split the
remainder at 15 years and in the adult, is no longer more than 10 % off
at two ages and has left Help's table.

Tests: test-engine.mjs has the three functions worked out on their own,
the functions against DCAL's tables, the two kinds of line in the SEE with
and without `dcal`, and against the database the airways' parts after nine
beta and eight alpha emitters (328 checks).

## The decay data as Publication 38 printed them (2026-11-28)

The last section left the alveolar region after photon emitters up to
2.5 % above the ICRP's database (54Mn Type M). It is not the airways: the
database holds none of 54Mn's X-ray energy where the manganese lies. Its
decay data are not the file that comes with DCAL (ICRP38.RAD, "an
unabridged tabulation of data from Publication 38") but the abridged
tables the publication printed, and that reaches every nuclide.

**How it showed.** The alveolar region gets, beside the photons that all
of the lungs get, what is absorbed where it is emitted. Its dose less the
bronchioles', on the first day after 54Mn Type M: database 5.07e-12 Sv/Bq,
this page 6.87e-12, 1.355 times it, and so at every time. 54Mn emits
4.22 keV of Auger electrons and 1.40 keV of chromium K X-rays (5.4 keV)
per decay: the database has the electrons alone (the page's 5.62 keV over
4.22 is 1.33). Yet 55Fe, the same kind of emitter with no gamma ray, was
exact. The difference is the gamma ray: against 0.835 MeV the X-ray lines
are 0.049 %, 0.097 % and less of the photon energy each.

After swallowing 54Mn the same thing in every tissue (page over database,
adult; the first day and the committed dose):

                        the file's lines        lines under 0.1 % out,    + three-figure
                                                their energy put back     yields
    liver               1.00014  1.00683        0.99979  0.99989          1.00000  1.00012
    kidneys             0.99831  0.99905        0.99979  0.99984          1.00000  1.00005
    muscle              0.99841  0.99945        0.99979  0.99982          1.00000  1.00003
    brain               1.00211  1.00041        0.99979  0.99985          1.00001  1.00006
    red marrow          0.99902  1.00838        0.99979  0.99989          1.00000  1.00012
    bone surface        1.01655  1.11396        0.99988  1.00042          1.00012  1.00084
    stomach             1.00743  1.00274        0.99979  0.99981          1.00002  1.00003
    lower large int.    1.02695  1.02712        0.99988  0.99979          1.00014  1.00005
    testes              0.99857  0.99995        0.99978  0.99977          1.00000  0.99998
    lungs               0.99909  0.99967        0.99979  0.99986          1.00000  1.00008

With the X-rays out and nothing put back every tissue is 0.99813 of the
database's: it has 0.187 % more of the gamma ray than the file, which is
the X-rays' 0.167 % and a yield of 1.00 for 0.99976.

**The tables.** Publication 38's format as JAERI-Data/Code 99-035
describes it (Endo, Tamura and Yamaguchi 1999, Appendix A; the report
gives further nuclides "in the Publ. 38 format"), each point then checked
on the database:

- y(i) has three figures, E(i) four ("1.38E-02  5.453E-02"). 7Be: one
  gamma ray, 0.1034 per decay in the file, 0.103 in a table; every tissue
  at every time was 1.0039 of the database's and is 1.0000.
- A yield on the half is the lower figure. Eight nuclides have a main line
  there, and all eight say so (median of twelve tissues on the first day
  after swallowing, page over database):

                    yield     half down    half up
      65Zn          0.5075    1.00001      1.00186
      95Zr          0.4455    1.00000      1.00097
      88Y           0.9935    1.00000      1.00067
      133Ba         0.6215    1.00000      1.00086
      101Rh         0.6305    1.00002      1.00073
      175Yb         0.03055   1.00000      1.00072
      194mTl        0.9625    1.00005      1.00023
      115mCd        0.005985  1.00000      1.00011

- "If the number of radiations is <= 32, the cutoff percentage is set to
  0.0. If the number of radiations is > 32, then the cutoff percentage is
  initially set at 0.1 for each category", raised by 0.1 at a time until
  no more than 175 radiations are over it; the categories are "(1) gamma
  rays, X rays, and annihilation photons; (2) beta particles, internal
  conversion electrons, and Auger electrons; and (3) alpha particles and
  recoil nuclei", and each table ends "Each omitted transition contributes
  < 0.100 % to sum y(i) x E(i) in its category". The 32 are counted on the
  file's lines: 54Mn has 34 and loses its X-rays, 55Fe has 29 and keeps
  everything. (No nuclide of 32 lines or fewer has a weak line that would
  show in a dose, so the database cannot confirm that half of the rule.)
- What a table omits: read off the database nuclide by nuclide
  (npread.mjs below), the share of the page's photons under 10 keV that
  the database holds locally is 0.00 for 54Mn (all K lines under 0.1 %),
  0.87 for 65Zn (K-alpha listed, K-beta not: 0.869), 0.56 for 58Co
  (K-alpha1 listed alone), 1.00 for 57Co and 51Cr (all listed).
- The L X-rays count by series, not by line: 139Ce 0.90, 93Mo 0.90, 131Cs
  0.98, 125I 0.95, 153Gd 0.94 of the L X-ray energy is held, where the
  series over 0.1 % make 0.90, 0.95, 0.98, 0.91 and 0.98 and the single
  lines over 0.1 % 0.38, 0.84, 0.76, 0.76 and 0.77 (air/kept.mjs). The
  report's tables list "L-alpha X-ray", "L-beta X-ray", "L-gamma X-ray"
  with averaged energies.
- The omitted energy is not lost: a table's last lines give the energy of
  the listed and of the omitted radiations of each category, and the
  database has the omitted with the listed of its category, each stronger
  by (listed + omitted) / listed. 54Mn above; 52Mn, whose weak gamma lines
  come to 0.39 % of its photon energy, is 1.0000 in every tissue with the
  energy put back and 0.996 without; 131I's thyroid, where nearly all is
  electrons and 1 % of their energy is in lines under 0.1 %, 1.00003.

**In the page.** dose_coefficients/js/decay38.js makes a nuclide's table from
the file's lines (printed38: the count, the cutoff, the series, the
factors, figures38 for the rounding); dose60.js takes it for the ICRP 60
system, the file's lines with `dcal` (DCAL calculates from the file) and
other decay data as they are. The series of an L X-ray has to be known:
dose_coefficients/scripts/lib/dose-decay.mjs (labelLSeries) gives each X-ray of the file the
transition of the daughter atom that lies nearest, by the binding energies
of dose_coefficients/data/atomic/, and writes series and atomic number as the
line's third item ("a52"); 10,938 lines of 786 nuclides, in 88 of the
decay files. L-alpha2 and L-eta, which lie within a few eV of each other
around europium, are told apart by yield. The generator reproduces the
other files byte for byte.

Fifteen tissues on the first day after swallowing (adult; lowest, median
and highest of page over database), before and now:

                the file's lines                 the tables
    7Be         1.00389  1.00389  1.00390       1.00000  1.00000  1.00001
    22Na        0.99967  0.99972  1.00003       0.99994  0.99997  1.00017
    46Sc        0.99934  0.99969  1.00027       1.00000  1.00000  1.00052
    54Mn        0.99816  1.00094  1.02695       0.99999  1.00000  1.00014
    58Co        0.99954  1.00004  1.00840       0.99996  1.00004  1.00049
    65Zn        1.00014  1.00160  1.01017       0.99998  1.00001  1.00031
    75Se        0.99990  1.00140  1.00390       0.99971  1.00000  1.00044
    85Sr        0.99925  1.00043  1.00395       0.99996  0.99999  1.00035
    88Y         0.99842  0.99918  1.00767       1.00000  1.00000  1.00007
    95Zr        1.00029  1.00051  1.00100       0.99999  1.00000  1.00080
    103Ru       0.99917  0.99988  1.00131       0.99998  1.00000  1.00089
    125Sb       1.00088  1.00125  1.00313       1.00000  1.00002  1.00094
    131I        1.00041  1.00068  1.00193       1.00003  1.00013  1.00067
    133Ba       0.99865  1.00052  1.00828       0.99997  1.00000  1.00107
    137Cs       1.00003  1.00037  1.00170       1.00000  1.00000  1.00036
    139Ce       0.99906  0.99956  1.00117       1.00000  1.00000  1.00097
    141Ce       0.99860  0.99873  1.00214       0.99999  1.00001  1.00115
    152Eu       0.99462  0.99806  1.00445       1.00011  1.00012  1.00092
    153Gd       0.99949  1.00017  1.00162       1.00000  1.00002  1.00098
    192Ir       0.99848  1.00017  1.00684       1.00004  1.00007  1.00100

(the highest is a wall of the gut or the bone surfaces nearly every time).

In the airways (adult, committed, page over database; the last section's
"now" and this one's):

                       ET1     ET2     bb      AI      lungs
    54Mn  M   before   0.9984  0.9982  0.9982  1.0249  1.0075
              now      1.0000  1.0000  1.0000  1.0000  1.0000
    65Zn  M   before   1.0001  1.0003  1.0002  1.0090  1.0031
              now      1.0000  1.0000  1.0000  1.0000  0.9998
    58Co  M   before   1.0002  0.9995  1.0001  1.0078  1.0010
              now      1.0000  1.0000  1.0001  0.9998  0.9991
    88Y   M   before   1.0187  1.0222  1.0202  1.0198  1.0200
              now      1.0000  1.0000  1.0000  1.0000  1.0000
    85Sr  M   before   1.0051  1.0114  1.0095  1.0090  1.0091
              now      1.0002  1.0000  1.0000  0.9999  0.9999
    7Be   M   before   1.0038  1.0038  1.0036  1.0036  1.0036
              now      1.0000  1.0000  0.9997  0.9997  0.9997
    239Pu S   before   0.9972  1.0000  1.0003  0.9999  0.9996
              now      0.9999  1.0000  1.0004  1.0000  0.9997
    241Am M   before   0.9983  0.9997  1.0003  0.9998  0.9991
              now      0.9999  0.9999  1.0004  1.0000  0.9993

ET1 after the alpha emitters of 5.2-5.5 MeV, 0.1-0.3 % low in the last
section, was the yields too: after the eight alpha emitters of the airways
check ET1 is now within 0.03 % and ET2 within 0.01 %.

**What the tables do that is not followed.** They list the Auger electrons
in groups (KLL, KLX, KXY, LMM, LMX, LXY, MXY), each a radiation with one
yield of three figures; the page judges and rounds them line by line. For
the organs it makes no difference which electron lines are listed, since
their energy is put back. It shows in two places. A nuclide that emits
little but X-rays and Auger electrons has its energy moved by the rounding
of a dozen yields instead of a few: the alveolar region's dose, page over
database, for 55Fe 1.0007 (1.0001 by the file's lines), 59Ni 0.9992
(0.9997), 53Mn, 49V and 41Ca within 0.1 %; no grouping tried puts
all five within 0.02 % (air/augersearch.mjs: K Auger electrons in the
three groups come nearest, 0.04 %). And the alveolar region after beta
emitters with many weak conversion and Auger lines is 0.2-0.3 % low (141Ce
0.9974, 125Sb 0.9983, 48V 0.9983, 192Ir 0.9981; they were 0.3-1.3 % high):
there the beta particles go by the spectrum, which carries none of the
energy put back, so how much is omitted counts, and line by line more is
(141Ce 0.52 % of the electron energy; in groups about 0.2 %).

**Left.** The bronchi's factor by age, as before. 59Ni's and 55Fe's 0.1 %.
The alveolar region above. 113Sn Type M (ET1 1.006, bronchi 1.003), 109Cd
(bronchioles 1.002). And the nuclide-specific rests of the first-day
panel: 201Tl's kidneys 0.9993, 125I's thyroid 0.9992.

**The whole comparison** (2,999 cases, 14,617 values of e; the last
section's run, then now):

                                                  before    now
    e rounding to ICRP 72's two figures           89.4 %    96.0 %
    organ doses rounding to the print             92.7 %    95.5 %
    Publication 119, e swallowed                  92.0 %    95.0 %
    Publication 119, e breathed in                88.2 %    96.5 %

    the ICRP database, share within 0.1 / 0.2 / 0.5 / 1 / 2 %, and the median
    e                 43.3  63.3  82.9  91.6  96.5  1.0010   78.3  90.1  95.0  96.3  97.9  1.0002
    soft tissues      68.2  85.4  92.7  95.1  96.8  1.0000   85.0  90.8  93.2  95.2  96.8  1.0000
    large intestine   47.3  70.9  88.0  93.7  96.8  1.0008   72.7  88.8  94.0  95.9  97.4  1.0003
    bone surface      41.4  63.1  82.6  91.3  95.5  1.0007   73.5  86.6  91.0  93.7  95.6  1.0000
    lungs and ET      48.1  63.0  78.7  88.9  94.7  1.0003   77.8  87.4  93.9  96.2  97.5  1.0000
    remainder         55.2  68.7  80.5  88.9  94.1  1.0004   85.0  91.0  94.4  96.1  97.5  1.0001
    by inhalation only (9,534 intakes and ages):
    lungs             37.8  55.5  75.0  88.9  95.9  1.0010   63.5  82.8  95.2  98.1  99.0  0.9998
    ET                40.2  51.6  71.7  85.3  93.4  1.0012   85.8  91.5  96.3  97.7  98.9  1.0001
    e                 41.0  58.8  80.4  91.0  96.7  1.0012   80.0  90.8  96.4  97.5  98.7  1.0001

Help's rows for Publication 119: swallowed unchanged (99.6 / 99.8 /
100.0 % of 4,534 within 5, 10 and 20 %), breathed in 99.3 / 99.7 / 99.9 %
-> 99.7 / 99.8 / 99.9 % of 9,872, with 17 values more than 10 % off
instead of 28. Pu-246's rows moved by 0.01.

How the database's own energies were read (private tools, beside the
local copy of the database): the doses of some twenty tissues on the first
day after swallowing are, for each tissue, a part from what is absorbed
where it is emitted (electrons, photons under 10 keV) and a part from the
photons; with the page's two parts as the columns, least squares over the
tissues gives the database's two factors for a nuclide, and the first one
tells how much of the soft photons' energy it holds.

Tests: test-engine.mjs has the rounding with its halves; made-up nuclides
for the 32, the 0.1 %, the energy put back, the series, the 175 and the
alpha category; 54Mn, 55Fe, 7Be, 65Zn and 125I from the file; the series
marks in the data; 7Be's and 54Mn's doses by the tables against the file's
lines, `dcal` untouched; and against the database twelve nuclides on the
first day, 54Mn's seventeen tissues and bone surfaces, the alveolar region
after 54Mn, 65Zn and 58Co (341 checks).

## The Auger electrons in the tables' groups (2026-11-28, later)

The last section rounded the Auger electrons line by line and said what
that left: 55Fe 0.07 % high and 59Ni 0.09 % low, the alveolar region
0.2-0.3 % low after beta emitters with many weak electron lines. The
tables give the Auger electrons in groups, and with the groups all of it
goes.

**The file's lines.** An atom's Auger electrons are, in the file, 21 lines
from the middle of the periodic table on (16 for iron, 11 for calcium):
one line or two of the M shell and beyond; nine of the L shell, a line
LMM, a line LMX and a line LXY for each of L3, L2 and L1; and for the K
shell six KLL lines, three KLX and one KXY. The tables' "Auger-KLL",
"Auger-KLX", "Auger-LMM", "Auger-LMX" and "Auger-LXY" are these, "a
composite of several Auger transitions of similar energy" each (Table 4
of the JAERI report, from Publication 38). 125I's (tellurium):

    LMM   2.9555  3.2261  3.5533      = L3, L2, L1 less 1.392 keV
    LMX   3.7197  3.9903  4.3175      = L3, L2, L1 less 0.627
    LXY   4.2520  4.5226  4.8498      = L3, L2, L1 less 0.095
    KLL  21.813  22.148  22.408  22.444  22.722  22.998
    KLX  26.014  26.341  26.612       = K less L1, L2, L3 less 0.861
    KXY  30.1345

The L lines of a kind lie below the three L binding energies by one and
the same energy, to an electron volt: that tells LXY of L3 (4.2520) from
LMX of L1 (4.3175), which the energies alone would not.

**Marking them** (dose_coefficients/scripts/lib/dose-decay.mjs, labelAugerGroups; the
generator knows an Auger electron from a conversion electron by the file's
radiation code). A K line takes the group of the nearest of the atom's ten
expected lines, within 1 %: KLiLj at B(K) - B(Li) - [B(Lj) + B'(Lj)] / 2
with B' the next element's, KLiX at B(K) - B(Li) - m and KXY at
B(K) - 2 m, m the mean of B(M2) and B(M3); these meet the file's lines
within 0.7 % from manganese to mercury, and tell samarium's from
gadolinium's where 152Eu has both. Three L lines (or two where the third
is missing, as for iron) that lie below L3, L2 and L1 by the same energy
within 0.15 % of B(L3) + 2 eV are a group: LMM when that energy is over
1.7 B(M5), LXY under 0.6 B(M5), else LMX. 14,842 lines of 793 nuclides
are marked ("KLL52" as the line's third item); 2,913 Auger lines stay
single (the M lines, KXY, a few without partners). decay38.js then treats
a group as it treats a series of L X-rays: one radiation, judged against
the 0.1 % as a whole, listed with the group's yield to three figures and
its mean energy to four.

55Fe's table comes out as: Auger-MXY 3.00 of 0.02093 keV, LMM 1.39 of
0.6045, LMX 0.0628 of 0.6393, KLL 0.495 of 5.145, KLX 0.112 of 5.806, KXY
0.00951 of 6.438; and the K X-rays line by line, 0.0836 and 0.166 of
5.888 and 5.899 keV, 0.0113 and 0.0222 of 6.490.

**Against the database.** Five nuclides emit nothing but X-rays and Auger
electrons, so that the alveolar region's dose on the first day after
breathing one in (Type M, adult) is the energy of its table and little
else. Page over database:

              the file's    line by line    the tables'
              yields        (last section)  groups
    55Fe      0.999976      1.00065         1.000001
    59Ni      0.999669      0.99916         1.000000
    53Mn      0.999560      1.00077         0.999999
    49V       0.999687      1.00021         1.000000
    41Ca      0.999528      1.00019         0.999997

(the middle column from the energies; no grouping tried in the last
section did this, since none had the L lines right: iron's L1 line of
0.730 keV belongs with LMM, not on its own).

The alveolar region after beta emitters with many weak conversion and
Auger lines, where the beta particles go by the spectrum and so carry none
of the energy a table puts back (adult, Type M, committed; page over
database):

              the file    line by line    groups
    141Ce     1.0026      0.9974          1.0001
    125Sb     1.0066      0.9983          1.0001
    48V       1.0025      0.9983          1.0000
    192Ir     1.0130      0.9981          0.9995

141Ce's table omits 0.52 % of the electron energy line by line and 0.19 %
by groups (KLL 0.17 %, LMM 0.23 % and LMX 0.17 % are listed as groups,
none of their lines alone but two).

Also gone with the groups: 113Sn Type M's ET1 (1.006 -> 1.0000) and 109Cd's
bronchioles, 125I's thyroid on the first day after swallowing (0.9992 ->
0.99995), 59Ni's muscle (within 0.09 % -> 0.014 % at every age and time).

**Left in the airways** (adult, committed): the bronchi's factor by age,
0.997-0.998 for the adult after every emitter; the bronchioles 1.0002-
1.0006; 110mAg's bronchioles and alveolar region 1.0015 and its ET1
1.0008; 192Ir's alveolar region 0.9995. ET1, ET2 and the alveolar region are
otherwise within 0.0002 of the database for the two dozen emitters of the
survey, but for 55Fe (1.0004 in the committed dose and 1.0000 on the first
day: iron's model, not its radiations).

**The whole comparison** (2,999 cases, 14,617 values of e; the last
section's run, then now):

                                                  before    now
    e rounding to ICRP 72's two figures           96.0 %    96.3 %
    organ doses rounding to the print             95.5 %    95.6 %
    Publication 119, e swallowed                  95.0 %    95.0 %
    Publication 119, e breathed in                96.5 %    96.8 %

    the ICRP database, share within 0.1 / 0.2 / 0.5 / 1 / 2 %, and the median
    e                 78.3  90.1  95.0  96.3  97.9  1.0002   81.4  91.8  95.1  96.3  97.9  1.0001
    soft tissues      85.0  90.8  93.2  95.2  96.8  1.0000   85.1  90.8  93.2  95.2  96.8  1.0000
    large intestine   72.7  88.8  94.0  95.9  97.4  1.0003   73.1  88.8  94.0  95.9  97.4  1.0003
    bone surface      73.5  86.6  91.0  93.7  95.6  1.0000   78.0  90.4  93.3  95.0  96.1  1.0001
    lungs and ET      77.8  87.4  93.9  96.2  97.5  1.0000   82.0  90.6  94.7  96.2  97.6  1.0000
    remainder         85.0  91.0  94.4  96.1  97.5  1.0001   87.6  92.8  94.7  96.2  97.5  1.0000
    by inhalation only (9,534 intakes and ages):
    lungs             63.5  82.8  95.2  98.1  99.0  0.9998   69.1  88.4  96.8  98.0  99.0  0.9998
    ET                85.8  91.5  96.3  97.7  98.9  1.0001   92.5  95.3  97.0  98.0  98.9  1.0000
    e                 80.0  90.8  96.4  97.5  98.7  1.0001   84.5  93.2  96.5  97.5  98.7  1.0001

Help's rows for Publication 119 are unchanged.

Tests: test-engine.mjs has a made-up nuclide whose six KLL lines are
listed as a group and whose three KLX lines are not; 55Fe's table (six
electron radiations, 1.000025 of the file's energy); the marks on 125I's
and 152Eu's Auger electrons; and against the database the alveolar region
on the first day after the five X-ray emitters (within 5e-6) and after
141Ce, 125Sb and 48V (343 checks).

## The deposition at 1 um as Publication 71 tabulates it (2026-11-28, evening)

What the airways still had: the bronchi off by a factor that depended on
the age alone (0.997 for the adult, 1.005 at 5 years), the bronchioles
1.0005, both for every emitter, absorption type and time.

**It is not the target's mass.** With the decay data settled the first
day's doses after alpha emitters show each part to 1e-5 (a target's alpha
dose comes from its own region alone). Page over database, Type M or S,
the first day (210Po, 241Am, 244Cm, 148Gd, 234U agree within 3e-4 in the
bronchi and 1e-5 elsewhere):

               ET1       ET2       BB sec    bb        AI
    3 months   1.00000   1.00000   1.0005    0.99710   1.00085
    1 year     1.00000   1.00000   1.0007    0.99830   0.99965
    5 years    1.00000   1.00000   1.0044    1.00054   1.00046
    10 years   1.00000   1.00000   0.9978    1.00117   1.00035
    15 years   1.00000   1.00000   0.9993    0.99772   1.00000
    adult      1.00000   1.00000   0.9973    1.00048   1.00000

A mass would show in what the alveolar region's electrons do to the
bronchi as well (air/latebb.mjs: 5 to 10 years after 90Sr Type S, when
that is all the bronchi get, the basal cells are 0.9997-1.0003 of the
database's at every age). And Publication 66's own derivation (the areas
of airway generations 1 to 8 of its Table 2, scaled by Table 4's constants
for the body heights of Table 7, times 15 or 30 um) gives DCAL's masses to
their four figures (air/p66mass.mjs: 4.32386e-4 kg for the adult's basal
cells, DCAL 4.324e-4).

**It is the deposit, in two decimals of a percent.** The regions' shares
of the intake at 1 um, from the file's compartments (and the help of the
database, which lists the same four-figure fractions), and the same to two
decimals:

               BB                 bb                 AI
    3 months   1.0410  1.04      2.0443  2.05*     8.5622  8.56
    1 year     1.0411  1.04      1.7070  1.71      9.6366  9.64
    5 years    1.0350  1.03*     1.8511  1.85      9.8545  9.85
    10 years   1.1671  1.17      1.7020  1.70      9.5133  9.51
    15 years   1.6889  1.69      1.9952  2.00     10.6500  10.65
    adult      1.2860  1.29      1.9510  1.95     11.4800  11.48

The ratios of the two columns are the table above, upside down: adult
bronchi 1.2860 / 1.29 = 0.9969 (0.9973, a little of the bronchi's dose
being from what passes through from below), bronchioles 1.9510 / 1.95 =
1.00051 (1.00048); 1 year's alveolar region 9.6366 / 9.64 = 0.99965
(0.99965), 5 years' 1.00046 (1.00046), 10 years' 1.00035 (1.00035). These
are the figures of Publication 71's table of regional deposition, which
Publication 72's coefficients were calculated with. Two of the eighteen do
not follow from the file by rounding (*): the bronchi at 5 years, on the
half, are 1.03; and the bronchioles at 3 months are 2.05, where the file's
gel and sol fractions (0.01015 each) with the sequestered one add up to
2.044 % but the sequestered fraction, 0.7 % of the region, says 2.046 %.
ET1 and ET2 have four figures that are two decimals already.

**Only at 1 um.** The database holds ten particle sizes. Read from its
files for 210Po, 241Am and 239Pu (air/amads.mjs), the first day's doses to
ET1, ET2, the bronchi, the bronchioles and the alveolar region at 0.001,
0.003, 0.01, 0.03, 0.1, 0.3, 3, 5 and 10 um are the page's to five figures
with the file's fractions, where two decimals would move them by up to
0.3 % (the adult's bronchi at 0.1 um, 1.0730 %). So the nine other sizes
were calculated from the four-figure fractions and 1 um from the
publication's table.

model60.js DEPOSITION_71 holds the eighteen percentages; depositionFor
gives each region's compartments their shares of them at 1 um, unless
`dcal` or DCAL's reading of the models (icrp72: false) is asked for.

**The newborn's alveolar region.** With that, the first day's dose to the
alveolar region after an intake at 3 months was 1.00059 of the database's,
at 1 um and at eight of the nine other sizes alike (0.001 um deposits next
to nothing there), with every other part 1.00000: not the deposit, then,
but the mass, which at 3 months lies between the newborn's and the
1-year-old's. The file has the newborn's to three figures, 0.0514 kg;
0.05145 makes the ratio 1.00000 at every size (see60.js AI_NEWBORN_60,
not with `dcal`). The other masses need nothing: the 1-year-old's to the
adult's alveolar region, and the bronchi and bronchioles at every age, are
1.00000 at the sizes where the deposit is the file's.

**Now** (page over database, the first day, alpha emitters): the bronchi
within 6e-5 at every age, the bronchioles within 17e-5, the alveolar
region within 1e-5.

**Left in the airways** (adult, committed, two dozen emitters):
- the secretory cells of the bronchi 0.05-0.16 % high after energetic beta
  emitters (90Y 1.0005, 32P 1.0007, 89Sr 1.0009, 90Sr Type S 1.0016): what
  the alveolar region's electrons give them, by Table H.9's function 2,
  1 + a2 exp(a3 x) + a4 exp(a5 x) + ..., with a2 = -859.74, a4 = 1689.772,
  a8 = -832.213: at 1 MeV the three terms are -171.0, +350.3 and -179.5 and
  leave 0.72, so the last printed figure of a parameter is worth 0.1-0.2 %.
  The row was read again from the page image; it is as printed. (The basal
  cells' row, with -400.456, 777.7234 and -379.908, comes out within
  0.03 %.)
- 110mAg: the bronchi, bronchioles and alveolar region 1.0013-1.0015, the
  lower large intestine after swallowing 1.0020, the tissues far from it
  1.0000-1.0002: its electrons, of which the database has 0.5 % less
  energy than its table by the rules here. Not understood.
- 224Ra Type M: ET2 1.017, the lymph nodes 0.95-0.99 (the chain's thoron).
- 152Eu 1.0004-1.0007 in every part.

**The whole comparison** (2,999 cases, 14,617 values of e; the last
section's run, then now):

                                                  before    now
    e rounding to ICRP 72's two figures           96.3 %    96.5 %
    organ doses rounding to the print             95.6 %    95.8 %
    Publication 119, e swallowed                  95.0 %    95.0 %
    Publication 119, e breathed in                96.8 %    97.2 %

    the ICRP database, share within 0.1 / 0.2 / 0.5 / 1 / 2 %, and the median
    e                 81.4  91.8  95.1  96.3  97.9  1.0001   84.3  92.2  95.1  96.3  98.0  1.0002
    lungs and ET      82.0  90.6  94.7  96.2  97.6  1.0000   89.5  92.8  94.7  96.3  97.6  1.0000
    by inhalation only (9,534 intakes and ages):
    lungs             69.1  88.4  96.8  98.0  99.0  0.9998   91.2  95.0  96.9  97.9  99.0  1.0000
    ET                92.5  95.3  97.0  98.0  98.9  1.0000   92.6  95.3  97.0  98.0  98.9  1.0000
    e                 84.5  93.2  96.5  97.5  98.7  1.0001   88.8  93.9  96.5  97.5  98.8  1.0001

Help's rows for Publication 119 are unchanged (99.6 / 99.8 / 100.0 % and
99.7 / 99.8 / 99.9 %); Pu-246's rows moved by 0.01.

Tests: test-engine.mjs has the table against the file's fractions (the
regions' totals, the compartments' shares, the other sizes and the
extrathoracic regions untouched, `dcal` and icrp72: false with the file's);
against the database three alpha emitters at the six ages, the 3-month
alveolar region with and without the newborn's fourth figure; and the
airways' parts check with the bronchi's limits a third of what they were
(345 checks).

## Iron: how it leaves the body (2026-11-28, night)

After an intake at 3 months every tissue's dose from 55Fe was 1.2-1.9 %
below the ICRP's database from a year on. Three things about iron's
excretion in the database, none of them in DCAL's Fe.DEF, came out of it.

**1. The bladder empties at the adult's rate.** Page over database, the
bladder wall after 55Fe is swallowed, on the first day:

    3 months 0.792    1 year 0.857    5 years 0.9998    adult 0.9998

The wall's dose less the muscle's is what the urine in the bladder gives:
the database has 3.3 times the page's at 3 months and 2.64 times at 1
year, and ICRP 67's emptying rates are 40, 32 and 12 d-1 at 3 months, 1
year and from 5 years: 40 / 12 = 3.33, 32 / 12 = 2.67. Iron alone: after
thirty other nuclides swallowed at 3 months (of Se, Sb, U, Ni, Sr, Pu, Zn,
Ru, Te, Mo, Ce, Zr, Ba, Pb, Po, Am, Np, H, C, S, P, Ca, Co, Mn, Tc, I,
Nb, Cf, Th, Ra) the bladder wall's first-day ratio is the muscle's within
0.1 % with ICRP 67's rates (thorium's and radium's 0.3 and 0.6 % above it,
in doses that are 0.3-6 % off as a whole that day). FE_I72 carries UB_Cont -> Urine at 12 d-1
at every age, and model60.js leaves ICRP67.BLD out for a model that has
its own.

**2. The store's loss goes half to urine, half to faeces.** Fe.DEF's
"BT-Soft_2 -> Excreta" takes iron out of the body past every tissue. In
the database the adult's bladder wall and lower large intestine get more
than that (55Fe, page over database at 1 d, 1 y, 5 y and in the end):

                            Excreta                        half and half
    muscle                  0.99996 1.00005 1.00024 1.00041   the same
    bladder wall            0.99982 0.99920 0.99871 0.99877   0.99985 1.00005 1.00024 1.00041
    lower large intestine   1.00100 1.00012 0.99753 0.99672   1.00100 1.00092 1.00085 1.00087
    upper large intestine   1.00120 1.00095 1.00079 1.00083   the same

Half of the loss to UB_Cont makes the bladder wall the muscle's ratio to
1e-5 from a week on; half to LLI_Cont keeps the intestine's wall where it
was on the first day. All of it to either overshoots (the intestine 1.0050
with all of it by way of the gut). It is the database's rule for a loss
whose route the model does not give: "where no guidance has been given in
these publications a default urinary : faecal excretion ratio of 1 is
applied" (RPDHLP.chm). The help also has systemic activity lost in the
faeces enter by the upper large intestine; for this loss the doses say the
lower: by way of ULI_Cont the upper large intestine's wall would be 1.0010
of the database's for 60Fe in the adult where the muscle, the bladder wall
and the lower large intestine are 0.9993 (0.9993 too with LLI_Cont), and
1.0016-1.0027 after an intake at 3 months.

**3. The store loses less at 3 months.** Neither changes what the body
keeps. The deficit after an intake at 3 months grew from the second week
(page over database for the muscle, in the interval): 0.9979 from 7 to 30
days, 0.9857 from 30 days to 1 year, 0.9843 from 1 to 5 years, 0.985
after: about 1.2e-4 of the body's iron a day at 3 months, less with age
and nothing from 1 year on (an intake at 1 year agrees) -- one rate at the
3-month end of the first year's interpolation. Which one, the tissues
tell: less iron lost from the red cells to the gut (0.0006 for 7.5e-4
d-1) would close the muscle and overshoot the liver, spleen and marrow;
the store's loss, 4.29e-3 d-1 at 3 months in Fe.DEF, at about a seventh
of that closes all of them alike. Page over database at 1 d, 30 d, 1 y, 5 y and
in the end (55Fe at 3 months):

                    Fe.DEF's 4.29e-3                          5.63e-4
    muscle          0.99992 0.99821 0.98738 0.98593 0.98587   0.99997 1.00000 1.00006 1.00024 1.00029
    liver           1.00083 1.00066 0.99516 0.99105 0.99067   1.00083 1.00077 1.00105 1.00134 1.00133
    spleen          0.99899 0.99888 0.99248 0.98846 0.98819   0.99899 0.99910 0.99991 1.00037 1.00049
    red marrow      0.99913 0.99894 0.99182 0.98750 0.98714   0.99913 0.99922 0.99948 0.99953 0.99957
    LLI             1.00061 1.00002 0.98856 0.98173 0.98101   1.00061 1.00055 1.00038 1.00039 1.00034
    bladder wall    0.79217 0.99325 0.98539 0.98418 0.98416   1.00010 1.00001 1.00006 1.00024 1.00029

5.63e-4 d-1 is the adult's rate. Rates from 5.6e-4 to 6.3e-4 (the
15-year-old's 6.25e-4) fit within 0.03 %; with the adult's the muscle's
ratio in time is the adult's own (0.99996, 0.99999, 1.00005, 1.00024,
1.00041), and 60Fe's too. What Publication 69's table has there I do not
know; the doses of the database are those of about 6e-4. The 1-year rate
(2.59e-3) and the later ones are the file's: intakes at 1, 5, 10 and 15
years agree in the long run.

Tried and ruled out on the way: the f1 of the first year held at 0.6 (it
closes a third), the 3-month rates held to 1 year or put at birth (far
off), another route for the bile's iron.

**Left for iron.** After an intake at 1 year every tissue gets 0.2-0.35 %
more than in the database between the first week and the first month
(55Fe's muscle 0.99996 at 7 days, 1.00244 at 30 days, 1.00049 at 1 year;
59Fe 1.0017 and 1.0012 in the end). Iron only: 63Ni, 60Co, 90Sr, 106Ru and
65Zn are flat there. Not found.

Seen in passing, at 3 months on the first day (not iron): 226Ra's tissues
1.06 of the database's and 232Th's 1.003-1.03.

In the whole comparison four nuclides of 760 hardly show: e rounding to
ICRP 72's two figures 96.5 %, organ doses 95.8 %, as before; Publication
119's e swallowed 95.0 -> 95.1 %. The effective dose after an intake at 3
months: 55Fe swallowed 7.53e-9 -> 7.62e-9 Sv/Bq (ICRP 72: 7.6e-9), 60Fe
7.75e-7 -> 7.87e-7 (7.9e-7), 55Fe breathed in as Type F 4.14e-9 ->
4.20e-9 (4.2e-9).

Tests: test-engine.mjs has FE_I72 against Fe.DEF (the store's loss in two
halves at the adult's rate at 3 months, the bladder's own rate, DCAL's
reading untouched), and against the database the four tissues at 3 months,
the adult's bladder wall beside its muscle, the lower large intestine and
the bladder wall's first day at 3 months and 1 year (346 checks).

## Radium's chain: radon in the gut, 218Po, the gonads, and shares by mass (2026-11-28, the day after)

It began with 226Ra at 3 months, 1.06 of the database's dose to the soft
tissues on the first day. It was not the infant: the adult's kidneys got
1.22 of the database's dose on that day and the walls of the intestine
1.09-1.12. Four things about a chain with independent kinetics came out,
each read off the ICRP's database of dose coefficients (page over
database after 226Ra is swallowed, at 1 d and in the end; by DCAL's
reading and now):

                   3 months                   10 years                   adult
    kidneys        1.80 1.03 -> 0.999 1.000   1.28 1.01 -> 1.000 0.999   1.22 1.01 -> 0.999 0.999
    liver          1.36 1.00 -> 1.000 1.001   1.05 1.00 -> 0.998 0.998   1.03 1.00 -> 0.999 0.999
    muscle         1.06 1.00 -> 0.999 1.000   1.01 1.00 -> 1.000 1.000   1.01 1.00 -> 1.000 1.000
    upper large    1.12 1.02 -> 1.001 1.000   1.11 1.03 -> 1.000 1.000   1.11 1.04 -> 1.001 1.000
    testes         1.02 0.96 -> 0.999 1.001   1.01 0.67 -> 1.000 1.002   1.01 1.00 -> 1.000 1.000
    spleen         1.40 1.03 -> 0.999 1.000   1.04 1.02 -> 1.001 1.000   1.03 1.01 -> 0.999 0.999

Nine tissues (those, the ovaries, the small and the lower large intestine)
are now within 0.13, 0.37, 0.27, 0.26, 0.52 and 0.14 % of the database at
every stored time after an intake at 3 months, 1, 5, 10 and 15 years and
by the adult; by DCAL's reading the worst of them was 80, 21, 21, 43, 42
and 22 % off.

**1. The radon that radium forms in the gut is absorbed.** DCAL's Rn.gf1
has an f1 of 0, so the radon formed in the contents of the tract travelled
with them to the end and its short-lived progeny irradiated the walls and,
absorbed as lead, bismuth and polonium, the kidneys and the liver. The
first-day doses by chain member and source region (chain/parts.mjs) showed
what the database lacks: of the adult's dose to the wall of the small
intestine 10.6 % came from radon and its progeny in the contents, and the
page stood 12 % above the database; in the upper large intestine 27 % and
11 % (the radon formed in the colon itself stays). Radon absorbed from the
small intestine completely -- an f1 of 1, which the engine takes as 0.99
as every f1 of 1 (594 d-1 against the tract's 6) -- closes it: 0.9999,
1.0011 and 1.0010 for the three walls, the kidneys 1.0011. Leaving the gut
contents at 100 d-1, as radon leaves the airways, would empty the stomach
and the colon of it too (the colon's wall 0.72-0.81).

224Ra says how fast. Its 220Rn lives 56 s, and what is absorbed gives
212Pb to the blood: without it every soft tissue got 0.89 of the
database's committed dose (0.75 on the first day; the kidneys 0.22 after
Type S material breathed in). Page over database on the first day by the
rate from the small intestine to blood:

    d-1         300     450     594     800     1e5
    muscle      0.910   0.965   1.009   1.060   1.467
    SI wall     1.040   1.021   1.005   0.987   0.843

The muscle is the database's at about 565 d-1 and the wall at 650; 0.99 is
594. Complete absorption with f1 = 1 as 0.99 is also what the database has
for caesium, iodine and rubidium (the colon's walls within 0.08 %).

After Type S material the radon is absorbed all the same (226Ra Type S:
the small intestine 1.157 -> 0.9996), so the rule that a member is
absorbed no more than a Type S parent does not hold for it.

Only radium's own chains. After 227Th swallowed the soft tissues are
within 0.4 % of the database with Rn.gf1 (the muscle 0.9964 on the first
day) and 7 % above it with the radon absorbed. So the f1 is that of the
member whose model is RnRa.def (RNRA_I72 in models.json, written by the
generator; model60.js takes a member's <model>_I72 where there is one),
and RnTh.def's radon keeps Rn.gf1.

**2. 218Po stays where it is formed.** With the radon absorbed the spleen
was still 1.01 of the database's dose for the adult, 1.07 in the first
year after an intake at 15 years and 1.10 on the first day after Type S
material; the liver 1.04 on that day. DCAL's PoRa.def takes polonium out
of blood at 100 d-1 (25.5 to the liver, 8.5 each to kidneys and red
marrow, 4.25 to the spleen), a quarter of the 218Po (3.05 min) that radon
forms in blood. With 218Po left in blood: spleen 0.9993, liver 0.9992,
kidneys 0.998-0.999, flat in time. It is not polonium's rate that is
other: 210Po after 210Pb, with PoPb.def's same 100 d-1, has the spleen
within 0.2 % of the database from the first day on, and at the 0.25 d of
polonium's own model (2.77 d-1) it would be a quarter below it on that
day and the muscle 6 % above in the end. Nor do 214Pb and 214Bi stay
(kept in place they leave the kidneys 3 % low), nor 211Bi, which lives
2 minutes (the kidneys after 223Ra 0.83 without its move). model60.js:
a member that every way into which is from a noble gas takes no part in
its element's systemic model (stays; the others such are 216Po, 215Po
and 214Po from 218Rn, which live under a second).

**3. The testes and the ovaries are regions of a chain with radon.** The
database's own doses say it: after 226Ra the testes get the muscle's dose
in the adult, but (testes over muscle, by interval)

    intake at 10 years:  30 d-1 y 1.41    1-5 y 2.07    5-10 y 1.09
    intake at 5 years:   1-5 y 0.95       5-10 y 1.91   10-20 y 1.07
    intake at 3 months:  first 30 days 1.03-1.04        10-20 y 1.75

Twice the muscle's dose between 10 and 15 years of age, when the testes
grow from 1.9 to 15.5 g, is no physiology: it is what comes of a share of
the rest of the body's activity that follows the testes' mass, times a
dose per transformation in the testes that is interpolated between the
phantoms. So the database counts a share of radium's Other in the gonads,
as it does in a tissue that a member's model names. None of DCAL's files
of radium's chain carries a member into the gonads; all four (RnRa, PoRa,
PbRa, BiRa) list them as compartments a member leaves. Lead's chain has
the gonads in the rest of the body in the database (210Pb: the testes'
dose is the muscle's to 1e-5 at every age and time), though BiPb and PoPb
list them the same way. What radium's chains have and lead's have not is
radon, whose model lists every soft tissue it leaves at 100 d-1: the
regions radon's model lists are the chain's (model60.js gasRegions,
listedRegions; in uranium's and thorium's chains thorium names the gonads
anyway).

**4. A region's share is by masses that run straight in age.** DCAL
(ACTACAL, then EPACAL) interpolates the share itself straight in age and
multiplies by the SEE at the age; that product was in solve.js as the
cross columns. With the gonads as regions it gave the testes 0.88 of the
database's dose in the five years after 226Ra at 10 years and 1.11 at 3
months. The database has the region's mass over the Other's at the age,
each mass straight in age between the phantoms' (the same change of
variable for every region, x M1 / M(x) for the share's x: sharex in
chain/variants.mjs). And the Other's mass is counted from the phantoms'
file's body mass (the database's help lists 3536, 9543, 19458, 32620,
55825 and 68831 g), not from BODY_TISSUES_60, which is for the SEE of the
body's tissues: with the latter 238U's testes at 3 months were 0.5 % low.
Uranium, where thorium names the gonads and the rule was DCAL's already,
shows it alone (238U swallowed, testes, page over database at 1 y and
5 y):

                         shares straight      masses straight
    intake at 3 months   1.12  1.09           0.9995  1.0000
    intake at 10 years   0.93  0.89           1.0001  1.0001

solve.js: a group in parts (dose.split, ICRP 103's own way) also outside
ICRP 103's steps, the age held by dose.hold; dose60.js gives the parts
(otherParts) unless `dcal`, which keeps DCAL's product.

**What it does to the whole.** Against the database, committed doses of
the 2,880 tissue values of radium's nuclides: within 1 % 58.8 -> 75.6 %,
within 5 % 83.8 -> 98.2 %; e within 1 % 95.8 -> 98.3 %. 224Ra's tissues
within 1 %: swallowed 23 -> 81 %, Type M 26 -> 81 %, Type S 21 -> 96 %.
226Ra's by every route 72-88 -> 100 %. Uranium's e within 0.2 % 62.9 ->
68.3 %. Lead's, tellurium's and thorium's as before. The effective dose
hardly moves, the bone surfaces carrying it: 224Ra swallowed by the adult
6.43e-8 -> 6.57e-8 Sv/Bq (database 6.54e-8), 226Ra at 10 years 7.95e-7 ->
8.03e-7 (8.03e-7). Of all 14,617 e values 96.6 % round to ICRP 72's two
figures (96.5), of the organ doses 95.9 % (95.8).

**Left.**

- Where progeny in the rest of the body give most of the dose, the gonads
  get 2-5 % and the spleen 1-3 % more than in the database, the muscle up
  to 1 %: 223Ra and 224Ra (adult: testes 1.05, spleen 1.02-1.03), 228Ra
  and 232U by way of 228Th (testes 1.03). In the database's own doses the
  adult's testes get 0.96 of the muscle's dose after 223Ra and 224Ra, the
  spleen 0.98 and 0.99, where this page has them alike. The shares by
  mass uncovered it for 232U and 228Ra (testes 1.01 -> 1.03): before,
  too little in the growing years hid it. Not a member's own Other left
  out of the regions its model names (232U's spleen would be 0.72).
- 223Ra at 3 months: the soft tissues 0.80 of the database on the first
  day and 0.95 in the end, the kidneys 0.69 and 0.89 (224Ra 0.97 and
  0.99; 226Ra fine). Not the radon's rate (at 1485 d-1 the muscle is
  0.83) nor lead's f1 alone.
- 226Ra at 15 years: bone surfaces and red marrow 0.5 % above from the
  first year on.
- 226Th (the spleen far off: where its chain ends) and 230U, as before.

Tests: test-engine.mjs has the assembled chains (radon's f1 and rate after
radium swallowed and breathed in as Type S, DCAL's reading, thorium's
radon; 218Po without polonium's transfers, the other members with
theirs; the regions radon's model lists, none for lead's chain) and
against the database 226Ra's nine tissues at the six ages, 224Ra's soft
tissues, 238U's gonads at 3 months and 10 years with the shares either
way, 227Th's muscle and 210Pb's testes beside its muscle (351 checks).
Tools in ~/Downloads/icrp-dc/icrpcd/chain: parts.mjs and gparts.mjs (a
dose by member and source region or compartment), var.mjs with
variants.mjs (a case with the assembled system patched), elstat.mjs and
nucdiff.mjs (run files by element and nuclide), limits.mjs.

## Chains: whose kinetics, and where they end (2026-11-28, afternoon)

The largest gaps left against the ICRP's database were single tissues of
short-lived actinides and of 226Th, 2 to 77 times the database's dose. The
page had put them down to "Publication 72 ends a few chains earlier". It
does not. Three different things were behind them; two are in the engine
now, the third is the database's own and is left alone.

Publication 72 itself (read for this; the user's copy) says in paragraph
19 only that lead, radium, tellurium, thorium and uranium have "separate
biokinetics for systemic activity ... as described in Annexe C of ICRP
Publication 71", and that otherwise decay products "adopt the absorption
parameters of their parent if they are produced in the respiratory or
gastrointestinal tract, and the biokinetics of their parent if they are
produced after absorption to blood". Its errata (Supporting Guidance 3)
are two footnotes. Of the errata to Publications 66, 69 and 71 in the same
list three touch this page, and the page has all three as corrected:
calcium's rate from trabecular surface to exchangeable volume in the adult
(0.116 d-1, not 8e-4), iron's adult f1 (0.1) and the masses of the
bronchial secretory cells and the bronchioles (0.00086 and 0.0019 kg).

**1. Which chains have the parent's kinetics.** chain/kin.mjs runs every
chain that DCAL's batch files give the progeny's own models both ways
against the database (adult, swallowed; share of tissues within 1 % and
the worst ratio):

                 own models        parent's kinetics
    226Th        14 %  26.5        100 %  0.999
    237U        100 %  1.008       100 %  1.001
    239U         33 %  0.43        100 %  1.001
    240U         62 %  1.94        100 %  1.001
    230U         14 %  0.77         14 %  0.75
    227Th        90 %  0.98         19 %  3.0
    232U         29 %  1.04         62 %  0.55
    224Ra        48 %  1.05         10 %  0.19
    210Pb       100 %  1.001         0 %  0.09
    198Pb         0 %  4.0         100 %  1.002   (as the page had it)
    132Te       100 %  1.001         0 %  0.03

Uranium's three with neptunium and plutonium in the chain are the
parent's: Publications 69 and 71 give no model for those two as uranium's
decay products (DCAL has NpU.def and PuU.def). After 240U breathed in as
Type M the bone surfaces were 12.5 times the database's dose and the liver
7.6 times; now eight tissues of 239U and 240U swallowed are within 0.21 %
at 3 months, 10 years and for the adult (240U breathed in at 15 years: the
bone surfaces 1.02-1.03), and 237U's bone surfaces 1.047 -> 1.002.

226Th is the parent's too, and that is read off the doses alone: its
progeny (222Ra, 218Rn, 214Po, 210Pb, 210Bi, 210Po) all have models in
thorium's chains. With them the muscle got 6-7 times the database's dose
(222Ra formed in the gut absorbed as radium) and the spleen up to 77 times
(210Pb absorbed as lead, its 210Po in the spleen). Nor is it only the gut:
with the progeny's own models and none of that absorption the bone
surfaces get a twentieth of the database's dose in the long run. The
database's dose there grows for fifty years with the half-life of 210Pb,
twenty times what lead's own kinetics leave on the surfaces, and its
pattern over the tissues is thorium's (testes high, spleen flat). With
thorium's kinetics for all: eight tissues within 0.12 % at every time, at
3 months and for the adult, and after Type S.

A rule that would have covered both -- a chain with a member outside the
natural series takes the parent's kinetics -- fails on 230U, whose chain
is 226Th's from the second member on: with uranium's kinetics its spleen
is 0.72 and its liver 0.94 of the database after Type M (1.01 and 1.02
with the progeny's own models). So 226Th stands as a case of its own
(model60.js SHARED_72), uranium's by the two elements (NO_PROGENY_MODEL_72)
and lead's as before (PB_NATURAL).

**2. Where a chain ends.** The page drops a member that, with all that
comes through it, has under a thousandth of the chain's energy in 100
years, the alpha energy counted 20 times (DCAL's ACTACAL). At the end of
an alpha chain that drops beta and gamma emitters which are most of the
dose far from the alpha emitters. After 225Ac (adult, committed; page over
database):

                      without 209Tl, 209Pb    with
    muscle            0.898                   1.0001
    kidneys           0.892                   1.0001
    uterus            0.860                   1.0000
    upper large int.  0.971                   1.0012

and so 207Tl after 227Ac (muscle 0.9956 -> 1.0010, lower large intestine
0.983 -> 1.0014), 227Pa (upper large intestine 0.924 -> 1.0003) and 231Pa.
But not with the progeny's own models: 207Tl after 223Ra puts the walls of
the large intestine at 1.076 and 1.082 of the database (1.003 and 1.001
without), after 227Th at 1.016 and 1.028, and 209Tl and 209Pb after 225Ra
at 1.003 and 1.020 (0.996 and 1.000). So the database has the weighted cut
for chains with element-specific models and keeps the members that carry a
thousandth of the unweighted energy too in chains with the parent's
kinetics: chain.js's 'either', which the ICRP 103 system has. 25 of 755
chains differ between the two measures; with the rule fifteen change.

**What the two do.** Tissue doses within 1 % of the database, committed:
thorium's 60.7 -> 77.6 % (within 5 %: 87.2 -> 98.3 %), uranium's 75.4 ->
87.8 % (88.4 -> 96.0 %), actinium's 89.2 -> 100 %, protactinium's 89.1 ->
93.2 % (97.6 -> 100 %). Of all e values 96.8 % round to ICRP 72's two
figures (96.6), of the organ doses 96.4 % (95.9); Publication 119's e
swallowed 95.1 -> 95.5 %, breathed in 97.2 -> 97.4 %. Help's check rows:
ingestion 99.7, 99.8, 100.0 %; inhalation 99.8, 99.8, 99.9 %.

**3. The database stops early for children (not followed).** The factors
of 2-12 at the bone surfaces of 238Np, 243Pu, 245Am and the like are in
childhood only; the adult agrees to 0.1 % with the long-lived daughter in
the chain. The database's own series say why. After 238Np swallowed, bone
surface, Sv/Bq at the stored times:

    adult      1.85e-11 3.25e-11 3.37e-11 4.95e-11 1.10e-10 ... 3.89e-10
    15 years   2.28e-11 3.96e-11 4.12e-11 6.01e-11 1.14e-10 ... 3.47e-10
    10 years   3.35e-11 5.90e-11 6.19e-11 6.92e-11   (no more values)
    3 months   1.63e-10 3.64e-10 4.64e-10 1.05e-9    (no more values)

For the child the dose stops growing although the 238Pu stays in the
skeleton. The day at which this page's own dose reaches the database's
last value (chain/stopday.mjs):

    238Np swallowed    3 months 265.5   1 y 80.1   5 y 100.1   10 y 99.9   15 y never
    245Am Type S       3 months 19.1    1 y 160.6  5 y 700.8   10 y 600.2  15 y never
    243Pu Type M       3 months 18.8
    246mAm Type S      1 y 783    5 y 1388    10 y 1336    15 y 3640.5 (25 years of age)

Whole steps of the stepping scheme (9, 40, 50 and 180 d), and at 3 months
the end of the first year (day 265). The calculation ends with the first
step that adds less than a millionth to the transformations counted so
far in the whole body (chain/stopq.mjs; the step at which it ends, and the
one before):

    238Np 10 y    step 2  9.99e-7                 245Am 10 y   step 12  9.92e-7   (11: 1.02e-6)
    238Np 1 y     step 2  8.91e-7                 245Am 5 y    step 14  9.72e-7   (13: 1.00e-6)
    238Np 3 mo    step 29 1.79e-6, goes on;       245Am 1 y    step 4   9.79e-7   (3: 1.05e-6)
                  the 4 days to age 1 y end it    246mAm 10 y  step 27  9.72e-7   (26: 1.00e-6)

A convergence test, harmless for one radionuclide and wrong where a
short-lived parent leaves a long-lived alpha emitter. An adult is done in
one step and never meets it.

It is not in the engine, for two reasons. It cuts off dose that is there:
the page's bone-surface doses for those intakes are up to 12 times the
database's and Publication 72's, its effective doses up to 6 % higher,
and Help now says so. And the test as read does not hold everywhere: put
in (the patch is chain/stop-rule.patch), it brings neptunium's tissues
within 1 % from 91.4 to 96.7 % and americium's from 91.4 to 95.1 %, and it
ends nine chains where the database goes on -- 231Th and 231U (which the
database stores to two figures), 232Pa and 232Np (to 232U,
whose progeny grow in, so that the steps' share rises: 7.5e-7 at step 2,
1.0e-6 at step 4), 233Pa, 249Cm (to 249Bk and 249Cf), 251Es, 242Am, and
246Am, whose share is that of its isomer 246mAm step for step and which
the database follows to the end where it stops 246mAm.

**Seen on the way, not followed up.**

- After 214Pb swallowed at 3 months every tissue but the wall of the small
  intestine has the same 5.72e-10 Sv/Bq more in the database on the first
  day, the muscle 2.4 times the page's dose (chain/diff1.mjs); the adult
  5 %. It is what would come of 214Po (164 us) formed in the small
  intestine being absorbed there as polonium (f1 1 at 3 months, 0.5 later)
  against a decay rate of 3600 d-1 instead of its own: 14.1 % at 3 months,
  0.17 % later, the same 3600 at the three ages. With no member of under a
  second decaying faster than that (and not following its systemic model)
  214Pb's soft tissues are within 0.6 % at the three ages, and 224Ra's at
  3 months 0.967 -> 0.998. 223Ra's at 3 months only 0.80 -> 0.85, and
  capping 219Rn (4 s) too puts the adult 12 % high. Not understood well
  enough to put in.
- 230U has such a uniform extra on the first day too, 1.26e-9 Sv/Bq in
  every tissue, four times the page's dose to muscle; neither kinetics nor
  that cap gives it.
- The f1 the database stores for polonium at 3 months is 0.99: f1 = 1 is
  taken as 0.99 there as here.
- My statistics matched DCAL's second polonium case (in water, f1 0.1)
  against the database's one row: the polonium lines in chain/worst.mjs
  are that, not a gap (210Po swallowed is within 0.1 %).

Tests: test-engine.mjs has the kinetics of thirteen chains with both
readings, the members of five chains, and against the database 226Th's
eight tissues at 3 months and for the adult, 239U's and 240U's at three
ages, the ends of 225Ac's, 227Ac's, 227Pa's and 231Pa's chains and 223Ra's
colon without 207Tl (355 checks). Tools in ~/Downloads/icrp-dc/icrpcd/chain:
kin.mjs, ends.mjs, worst.mjs, stopday.mjs, stoprule.mjs, stopq.mjs,
useq.mjs, diff1.mjs, limits2.mjs; run files r60-kin.json (this state),
r60-stopA/B/C.json (the stopping test tried, without and with age nodes).

## Isomer names, chemical forms, and sulphur dioxide's f1 (2026-11-28, evening)

The statistics against the ICRP's database still had some forty nuclides
listed as far off that were not: the database names some isomers
otherwise than the page, and keeps a chemical form in files of its own.
Sorted out, one real difference was left among them, and it is in the
engine now.

**Whose names.** The page's ICRP 60 names are those of Publication 119,
whose Table 2.3 ("Radionuclides for which Publication 107 identifies
ground and excited states") gives the states of thirty nuclides the names
of Publication 107: the ground state plain, the excited states with m and
n. Publication 72 itself (its Table A.1, read off the user's copy) has
Publication 38's names, and they differ for 19 nuclides in three ways:

| Publication 72 prints | half-life there | here |
|---|---|---|
| Rh-102, Rh-102m | 2.90 y, 207 d | Rh-102m, Rh-102 |
| Ta-180, Ta-180m | 1.00E13 y, 8.10 h | Ta-180m, Ta-180 |
| Nb-89 twice | 2.03 h, 1.10 h | Nb-89, Nb-89m |
| In-110 twice | 4.90 h, 1.15 h | In-110, In-110m |
| Sb-120 twice | 5.76 d, 0.265 h | Sb-120m, Sb-120 |
| Sb-128 twice | 9.01 h, 0.173 h | Sb-128, Sb-128m |
| Eu-150 twice | 34.2 y, 12.6 h | Eu-150, Eu-150m |
| Tb-156m twice | 1.02 d, 5.00 h | Tb-156m, Tb-156n |
| Re-182 twice | 2.67 d, 12.7 h | Re-182, Re-182m |
| Ir-186 twice | 15.8 h, 1.75 h | Ir-186, Ir-186m |
| Ir-190m twice | 3.10 h, 1.20 h | Ir-190n, Ir-190m |
| Np-236 twice | 1.15E5 y, 22.5 h | Np-236, Np-236m |
| Nb-98 | 0.858 h | Nb-98m |
| Sb-124m | 0.337 h | Sb-124n (the page's Sb-124m is the 93 s state) |
| Ta-178 | 2.20 h | Ta-178m (the page's Ta-178 is the 9.31 min state) |
| Ir-192m | 241 y | Ir-192n |
| Es-250 | 2.10 h | Es-250m |

The database has Publication 72's names, its files ending in L or S (the
longer and the shorter lived) where a name stands for two states.
Publication 119 calls that "ad-hoc notations 's' and 'l'". The page keeps
its names (the user's decision, 2026-11-28: Publication 119's, which are
the ICRP 103 system's too) and says the other name where it matters:

- `dose_coefficients/js/names72.js` has the 19 (`NAME_72`, the page's name ->
  Publication 72's) and `note72`, the sentence for the line under the
  nuclide: for a swapped pair that the two names are the other way round
  there, for a name printed otherwise what it is printed as, for a name of
  two states that the other state has it too, and for a name that is
  another state's there (Ta-178, Sb-124m) or none's here (Nb-98, Ir-192m,
  Es-250) which nuclide of the page it is. The ICRP 103 system says
  nothing.
- `make-local-fixtures.py` gives each database file the page's name and
  keeps the database's own beside it (`file`), and its chemical form
  (`form`). Before that the fixture had the names as the files have them,
  and the two swapped pairs were compared crosswise.

With the names right, the adult's e after each of the 29 nuclides
involved that the database has is within 0.15 % of the file so named,
182Re 0.8 %; the other state of the pair would give 2.2 times it for
Rh-102 and 16 times for Ta-180. At the other ages they are within 0.2 % too but for 182Re
(0.8-1.1 % high at every age), 250mEs (2.6-4.1 % high at 1, 5 and 10
years) and 236mNp (0.5 and 1.0 % at 1 and 5 years); the last two are
short-lived parents that leave a long-lived alpha emitter, the pattern of
the database's early stop (the section before this).

**Chemical forms.** A form with files of its own has an element code of
its own in the database, read off the effective doses of Publication 72's
Table A.3: Hl tritium gas, Hm tritiated methane, Ot organically bound
tritium, plain H tritiated water; Cx carbon dioxide, Cy carbon monoxide,
Cz methane, plain C organic carbon; So organic sulphur, Sx sulphur
dioxide, plain S inorganic sulphur; Im methyl iodide, plain I iodine; Hi
inorganic mercury, plain Hg organic mercury. Every case of the page in
these forms, swallowed or breathed in as gas or vapour, against the row of
its form at the six ages (names/forms.mjs): e within 0.01 % for tritium,
carbon-14, organic sulphur and mercury vapour, within 0.2 % for the rest
and 0.4 % for 129I at 15 years - but for sulphur dioxide:

| S-35 as SO2, page / database | 3 mo | 1 y | 5 y | 10 y | 15 y | adult |
|---|---|---|---|---|---|---|
| e, before | 1.0000 | 0.9858 | 0.9864 | 1.0193 | 0.9899 | 0.9906 |
| muscle, before | 0.9999 | 1.0220 | 1.0220 | 1.0220 | 1.0220 | 1.0220 |
| lower large intestine, before | 1.0006 | 0.8742 | 0.8722 | 0.8745 | 0.8755 | 0.8768 |
| e, now | 1.0000 | 1.0001 | 0.9995 | 0.9999 | 0.9998 | 1.0000 |
| lower large intestine, now | 1.0006 | 1.0008 | 0.9980 | 1.0005 | 0.9997 | 1.0009 |

Right at 3 months, where f1 is 1, and off by the same 2.2 % in every
tissue of the body from 1 year on with the colon an eighth low: what is
swallowed out of the airways was absorbed completely, and the database
absorbs 0.8 of it (its files say so, and so does the muscle: 1.0220 with
f1 0.99, 0.9883 with 0.7, 1.0000 at 0.80). DCAL's library has the file,
S$V.gf1 ("f1 values for inhalation of SO2 or CS2": 1 for the infant, 0.8
from 1 year), and the Radiological Toolbox's ICRP 72 table says 0.8 too;
the page looked for an f1 file by absorption Type only for particles, and
a vapour fell through to the element's file, sulphur swallowed, f1 1.
Carbon disulphide was right all along, $F1DEF.DAT naming organic sulphur's
file for it. Now `model60.js` looks for the file of a vapour (V) or a gas
(G) as for a Type; sulphur's are the only such files, so no other case
moves (all other vapours within 0.1 % before and after), and the list of
forms shows f1 = 0.8 for the two.

**What the database has and the page has not** (names/gaps.mjs; a test
keeps the list): 193mIr (11.9 d; not in DCAL's index of Publication 38),
tritiated methane, carbon's vapour and methane (11C, 14C), and chromium
swallowed with its second f1 (0.01). No other intake of the database is
without a case here. The other way round the page has DCAL's absorption
Types that Publication 72 does not list (559 intakes).

Tests: test-engine.mjs has the table of names against the catalogue and
the sentences by kind, the f1 of the vapours of sulphur, iodine and
mercury, and against the database the names (19 differ, those of the
table), the 29 nuclides' adult e, the forms of ten nuclides at six ages
and the list of what the page lacks; test-ui.py the line under the
nuclide in both systems. Tools in ~/Downloads/icrp-dc/icrpcd: match.mjs
and cdall.mjs (a run file against the database, every case by its form),
names/probe.mjs, names/forms.mjs, names/so2.mjs, names/gaps.mjs; run
files r60-names.json (before the f1) and r60-so2.json (this state).

## What Publication 72 has and DCAL's batch files do not run (2026-11-28, night)

After the names and forms were sorted out, twelve intakes of the ICRP's
database had no case on the page: trivalent chromium swallowed (three
nuclides), tritiated methane, carbon's vapour and methane (11C, 14C), and
193mIr by four ways. The page's cases are DCAL's batch files of FGR 13,
which do not run them. All are in now (`gen-dose-icrp60.mjs`: `FORMS_72`,
`gases72`, `methane71`, `FROM_107`); a test checks that no intake of the
database is without a case.

**Trivalent chromium.** Publication 72's Table A.1 has chromium with two
f1 values, 0.1 and 0.01 (0.2 and 0.02 for the infant). DCAL's library has
the file of the second (CrT.gf1, "ingestion trivalent Cr"), which
$F1DEF.DAT offers beside the hexavalent compounds'; the batch file runs
the first only. The three cases with CRT: e within 0.12 % of the
database's rows of f1 0.01 at the six ages, every tissue within 0.35 %
(names/cr.mjs), and the eighteen two-figure values those of the table.

**The three gases.** DCAL's files for tritiated water, tritium gas and
carbon dioxide are "in effect an injection to blood" of what is absorbed
(H2OVapor.LNG, Hgas.LNG with 0.01 %, CO2GAS.LNG). The database's help
(BIO.chm) gives Publication 71's models of the three that are missing:

- *Tritiated methane* (Table A.3): "1% of inhaled tritiated methane is
  rapidly absorbed and converted to tritiated water". In the database its
  doses are 100 times those after tritium gas to all seven figures, in
  every tissue at every age (names/gasrel.mjs). `HCH4GAS`: Hgas.LNG with
  0.01 for 0.0001.
- *Carbon vapour* (Table A.3, "Carbon-11 vapour", "Carbon-14 vapour"): the
  organic compounds, "completely absorbed by the lung ... follow the model
  for organic carbon ... treated as if they were directly injected into
  the blood". `CVAPOR`: CO2GAS.LNG, with C_Org.def.
- *Methane labelled with carbon* (in the database; not in Table A.3): "1%
  ... is rapidly absorbed and ... one half of this is converted to carbon
  dioxide and one half to forms of organic carbon", with a table of three
  compartments of 9, 40.5 and 50.5 % and carbon dioxide's half-times
  (3.5E-03 d, 0.04 d, and 8 to 40 d by age). That is half of carbon
  dioxide's 18, 81 and 1 % plus organic carbon in the third compartment,
  whose half-time is organic carbon's. `CH4GAS` (0.01 to blood) with
  `C_CH4`, made from C_CO2.def.

  One detail the database shows and the help does not say: its doses after
  methane are not 0.005 of those after carbon dioxide plus 0.005 of those
  after carbon vapour, but less by the same factor in every tissue:

  | 14C, methane / (0.005 dioxide + 0.005 vapour) | 3 mo | 1 y | 5 y | 10 y | 15 y | adult |
  |---|---|---|---|---|---|---|
  | every tissue | 0.9702 | 0.9839 | 0.9872 | 0.9906 | 0.9923 | 0.9939 |

  The shortfall times the half-time is the same 0.24 d at every age: the
  organic half of methane does not pass through organic carbon's transfer
  compartment (half-time 0.25 d, a mean stay of 0.36 d, against the 58 d
  that carbon then stays in an adult's tissues and the 12 d in an
  infant's). In C_CH4 blood is left at 1000 d-1 as in C_CO2.def.

  With these the page's e is the database's within 0.01 % at the six ages
  for all five intakes, and the eighteen values of Table A.3 for
  tritiated methane and the two vapours are met in both figures.

**193mIr.** Publication 72 has it with a half-life of 11.9 d. No file of
Publication 38 has it (DCAL's ICRP38.NDX, ORNL's other copies; FGR 13
leaves it out), though the database's help says its decay data are
Publication 38's. Publication 107 has it with 10.53 d: an 80 keV
transition, 77.6 keV of electrons and 2.7 keV of photons per decay. The
page takes Publication 107's radiations with Publication 72's half-life
(names/ir193m.mjs, ir.mjs):

| 193mIr, page / database | liver, kidneys | gut walls | e swallowed | e Type M, S | e Type F | ET |
|---|---|---|---|---|---|---|
| 107's radiations, 10.53 d | 0.95 | 1.07 | 1.07 | | | |
| 107's radiations, 11.9 d (the page) | 1.06 | 1.08 | 1.08 | 1.04 | 0.94-1.05 | 0.70-0.92 |
| 107's conversion electrons only, 11.9 d | 0.98 | 0.99 | 0.99 | | | |

With 10.53 d the tissues that iridium in the body irradiates and the gut's
walls (which get their dose within a day or two) go opposite ways; with
11.9 d everything is off by one factor, so the half-life is the ICRP's and
the energy per decay is not. What the ICRP had is not published and is not
simply Publication 107's without the Auger electrons: the airways of the
nose and throat get more in the database than by any of these, the muscle
after Type S material (photons from the lungs) too. So it is left at a
stated rule and a stated difference: 8 % in e swallowed, and most of
Publication 72's values off in the second figure (2.9E-10 for 2.7E-10,
adult, swallowed; 6.4E-10 for 6.0E-10 at 10 years). The line under the
nuclide and Help say
so; the index marks the nuclide (`from`), and the engine takes its
radiations as the file has them, not as a table of Publication 38 would
print them. The ICRP 60 system has 839 nuclides with it.

Tests: test-engine.mjs has the three gases' models and cases, chromium's
two forms, 193mIr's index entry and forms, and against the database the
new forms among the forms of twelve nuclides, 193mIr's ratios as they are
(a check that will fail if they move), and that every intake of the
database has a case here; test-external.mjs counts 839; test-ui.py has the
line under 193mIr and the new forms in the list. Tools:
~/Downloads/icrp-dc/icrpcd/names/gasrel.mjs, cr.mjs, a3.mjs, ir193m.mjs,
ir.mjs, gaps.mjs; run file r60-forms.json.

## 212Po and 214Po: the database's half-lives, not followed (2026-11-28, night)

The lead from the chains' section: after 214Pb swallowed at 3 months every
tissue but the small intestine's wall has the same 5.72e-10 Sv/Bq more in
the database on the first day, the muscle 2.4 times the page's dose, as if
214Po formed in the small intestine were absorbed there against a decay
rate of some 3600 d-1. It is a half-life, and it is in the database's data.

**Fitted** (chain/tfit.mjs: log-bisection on the first-day dose to muscle
and brain, or to the lungs, the member kept in the blood once absorbed):

| member, after | Publication 38 | from the gut: 3 mo, 1, 5, 10, 15 y, adult | from the lungs, Type F: 3 mo, 5 y, adult |
|---|---|---|---|
| 212Po, 212Pb | 0.305 us | 304.9, 310.9, 308.2, 307.7, 306.0, 307.2 s | 305.13, 304.98, 305.01 s |
| 214Po, 214Pb | 164.3 us | 16.44, 16.75, 16.63, 16.63, 16.59, 16.51 s | 16.21, 16.28, 16.30 s |

The same value at every age, from the gut (polonium's f1 1 at 3 months and
0.5 after) and from the lungs (Type F, 100 d-1) alike, says that it is the
decay that differs, not the absorption. 305 s is Publication 38's 0.305 us
with the power of ten moved by nine; 16.4 s is 164.3 us moved by five, or
the 3600 d-1 of the first look. No reading of ICRP38.NDX's "0.305us" and
"164.3us" gives both, so it is not a unit read wrongly but two numbers.

- The polonium absorbed decays in the blood: with 305 s and polonium's
  way out of the blood as lead's daughter (PoPb.def, 100 d-1 in all) the
  liver would get 14 % more than the database at 3 months, the kidneys 8 %
  and the spleen 2.2 times; the database has none of that.
- Only in chains with element-specific models. After 212Bi and 214Bi,
  whose chains have the parent's kinetics, the lungs after Type F agree
  with the database within 0.03 % with the true half-lives; after 212Pb
  they get 1.09 (3 months) to 1.22 (15 years) times its dose, after 214Pb
  1.026-1.028.

**Trial** (chain/mkpo.py: the two half-lives in chains with independent
kinetics, the two members staying where they are formed; run file
r60-po.json against r60-forms.json, names/delta.mjs): 54 case-ages moved
by more than 0.2 %, 48 for the better; the 6 worse are the small
intestine's wall after 212Pb as Type M from 1 year on (0.2-0.3 % further
from the database) and 224Ra's testes at 3 months (0.5 %). 212Pb and 214Pb come within
0.4 % of the database in nearly every tissue at every age (the small
intestine's wall after 212Pb as Type M stays 4 % low and the adult's e
after 214Pb as Type F 1.8 % high, both for other reasons):

| | e, page / database | with the two half-lives |
|---|---|---|
| 214Pb swallowed, 3 months | 0.792 (brain 0.414) | 1.000 |
| 212Pb swallowed, 3 months | 0.926 (brain 0.829) | 1.000 |
| 212Pb Type M, 3 months | 1.207 (the remainder's split) | 1.000 |
| 212Pb Type F, adult | 1.019 (lungs 1.191) | 1.000 |
| 214Pb Type F, 3 months | 1.021 (lungs 1.026) | 1.000 |

Help's check table would go from 99.8 to 99.9 % of the inhalation values
within 10 % of Publication 119.

**Decision** (the user, 2026-11-28, asked with the evidence above): the
page keeps Publication 38's half-lives, as it keeps following the progeny
where the database stops early, and Help says so (Progeny, "Two
differences ... are left on purpose", and a pointer from the check table).
test-engine.mjs pins the gaps as they stand and the contrast with 212Bi.

**Others of under a second, not read.** Their chains have radon members
whose handling in the gut and the lungs (RNRA_I72, the noble gas's escape)
the fits cannot be told apart from:

- 216Po after 224Ra (with 212Po at 305 s): 10.3 s from the gut at 3 months
  (1 year and the adult are already 0.7-1 % high with the true value),
  123-125 s from the lungs. Read 2026-11-29: not a half-life; the lungs
  are the radon's way out of the airways ("Radon formed in the airways"
  below).
- 215Po after 223Ra: 164.5 s from the gut at 3 months, 69-72 s at 1 year
  and for the adult, 191 s from the lungs. Read 2026-11-29: 178 s, after
  223Ra and not after 227Th ("215Po after 223Ra" below).
- 211Po after 211Pb, a 0.28 % branch: 55 s at 3 months, weakly determined
  (the muscle 0.994 with the true value, 0.9998 with 51.6 s).
- 230U swallowed: the soft tissues get 0.25-0.32 of the database's dose on
  the first day. The difference (1.26e-9 Sv/Bq for the adult, 1.90e-8 at
  3 months, the same in every soft tissue) is complete by the first day
  and grows no more (chain/diffT.mjs), and it is nearly in proportion to
  the body's mass at the two ages: a member absorbed from the small
  intestine in the first hours with an f1 that does not change with age.
  218Rn (35 ms) absorbed as radon from radium is (f1 1) and living some
  15-17 s gives it at 3 months, 1 year and the adult (var.mjs with
  half:Rn-218:..., rnf1:594 and nomove:Rn-218:Blood); with 214Po's 16.43 s
  alone the adult's soft tissues stay at 0.26. Read the next day: 218Rn at
  35 s, radon leaving blood as RnU.def has it ("218Rn after 230U" below).

Tools in ~/Downloads/icrp-dc/icrpcd: chain/mkeng.py (a copy of the engine
with the hooks the chain tools use: __half, __lcap, __patch60, __birth),
chain/tfit.mjs, chain/halffit.mjs, chain/birthfit.mjs, chain/diffT.mjs,
chain/mkpo.py (the trial engine), names/lungs.mjs, names/delta.mjs.

## Gonads and spleen where progeny give the dose: Publication 71's two procedures (2026-11-28, late night)

**The gap.** In chains whose progeny give most of the dose in the rest of
the body, the database gives the regions fed only by shares of the
members' "Other" less than it gives the muscle, where the page gives them
the same per kilogram (chain/tm.mjs, names/gonads.mjs; adult, swallowed,
committed dose over the muscle's):

| | testes, database \| page | spleen, database \| page |
|---|---|---|
| 224Ra | 0.971 \| 1.006 | 0.994 \| 0.999 |
| 223Ra | 0.963 \| 1.008 | 0.982 \| 1.002 |
| 225Ra | 1.136 \| 1.196 | 0.947 \| 1.009 |
| 232U | 1.073 \| 1.107 | 0.985 \| 1.006 |
| 228Ra | 1.367 \| 1.400 | 0.980 \| 1.006 |
| 228Th | 2.958 \| 2.965 | 1.000 \| 1.002 |
| 226Ra | 0.990 \| 0.991 | 1.326 \| 1.325 |

226Ra matches because radium's own rest of body gives its testes dose (96 %,
chain/parts60.mjs); 228Th and 232Th because thorium names the gonads, so
the daughters share by their own rest of body (DCAL's step 5b); 225Ac
swallowed alone and 212Pb's chain match too. The gap appears where DCAL's
step 5a applies (a region first named by a daughter, or listed in radon's
model), and it grows over the first week as the recirculating members
(212Pb's progeny) build up.

**Publication 71, Annexe C, paragraph C8** (the database's help names it as
the source of its "new treatment for rest of body"; read for this, the
user's copy) gives two procedures: (1) "transformations within the member's
'Other' tissues are partitioned, by mass fraction, among the source regions
of the chain not present in the member's kinetics. Also, source regions
present in the kinetics of the member, but not in the kinetics of the
parent of the chain, should receive a portion of the transformations
calculated in the member's 'Other'"; (2) "the unidentified source regions
in the member's biokinetic data are assigned the biokinetics of 'Other',
with transfer rates into the compartments based on a mass fraction of the
transfer rate from blood to the corresponding 'Other' compartments ...
The two procedures yield similar results (differences are less than 5%)".
Its Tables C.2-C.11 give every progeny compartments for the chain's
regions, for the activity born there: they are made for procedure (2).

**Tried** (chain/hyp.mjs, chain/tvar.mjs with chain/p71b.mjs; engine copy
chain/mkeng.py with the hooks __total, __targets, __birthMap):

- Procedure (2), as the tables imply (the parent's rest of body gets
  compartments of the regions; progeny born there follow their tables;
  no shares afterwards): 232U's testes 0.49 of the database's, 224Ra's
  kidneys 0.92, 225Ra's 0.69. With every member given such compartments for
  the regions it does not deposit in: 232U's testes 0.51, 228Th's 1.10. So
  the database shares the progeny's Other with the regions, as in (1).
- Within (1), the denominator of the shares: the members' own rest of
  body (5b throughout) raises the gonads; the whole body, or the body
  without its heart contents, takes them 4-10 % below the database. The
  body's soft tissues (without the bone volumes and the heart's contents,
  63.3 kg for the adult) for step 5a's shares brings 232U's testes to
  1.000-1.005 of the database at every age and 228Ra's to 0.997-1.004, but
  leaves 224Ra, 223Ra and 225Ra 1.5-2.6 % high, and takes 228Th's and 232Th's
  spleen 2 % low (the page's 1.002 is right there). Withholding the shares
  of single members, or step 5a altogether, misses by far more.

No reading fits all the chains, and the database's own code is not
published; the page keeps DCAL's step 5, and Help says what is left.

## Members of inhaled Type M material absorbed no more than the parent (2026-11-28, late night)

Looking for the walls of the gut that part from the rest (names/siwall.mjs)
turned up 211Pb breathed in as Type M: the small intestine's wall 0.849-0.857
of the database's dose at every age, the muscle 1.009-1.014, every other
tissue right; 212Pb Type M the wall 0.961-0.965; Types F and S right.

The page already capped the f1 of a member after Type S material at the
parent's, where the member has no Type S file of its own (BI.GF1 and TL.GF1
for 212Pb Type S gave two to three times ICRP 72's kidney doses). Publication
71, read for the gonads (the user's copy), says in paragraph 13: "For Types M
and S, default f1 values of 0.1 and 0.01, respectively, are applied, unless
a lower f1 value for that absorption Type (or for a more soluble Type) was
used in ICRP Publication 68", with twice that at 3 months (para 14). DCAL's
library has Type M and S files for some elements (PB$M, PO$M, SB$M, SE$M,
SR$M ...) and none for thallium, bismuth, francium or astatine, which take
their own files: thallium 1, so that 207Tl formed from 211Pb in the gut went
into the blood at once instead of decaying in the small intestine.

The cap extended to Type M (chain/edit-capm.py, the engine copy's
__capTypes; run file r60-capm.json): 211Pb Type M every tissue within 0.2 %
at the three ages tested (the wall 0.9994-1.0004, the muscle 0.9993-0.9996);
212Pb Type M the wall 1.0015-1.0019. Over the whole database 17 case-ages
moved by more than 0.2 %, all for the better (211Pb, 212Pb, and 225Ra Type
M's spleen 1.054-1.080 -> 1.031-1.053). Extended to Type F as well it would
be wrong: the wall after 211Pb 1.049 (Type F material is absorbed as its
element is, and so are its members).

Tests: test-engine.mjs has the caps of 211Pb's members for Types M, F and S,
and against the database 211Pb Type M's gut walls, muscle, kidneys, liver
and lungs and 212Pb Type M's small intestine's wall within 0.3 %.

## The 5-year-old's thyroid and small intestine: the database's table from before Oak Ridge's correction of 1994 (2026-11-28, late night)

The lead (names/oneage.mjs on r60-capm.json: tissues off at one age and
right at all the others): the small intestine's wall at 5 years after
iodine (131I swallowed 1.056, 126I 1.084, 124I 1.070) and after short-lived
nuclides breathed in (18F Type F 1.021, 135mCs 1.024, 194Tl 1.021, 74Br
1.018), right at every other age. No other single-age mark but the early
stop.

**Found** (chain/safprobe.mjs: one SAF of one phantom scaled): with the
5-year-old's SI_Wall<-Thyroid, and the wall's rows of the extrathoracic
sources that have the thyroid's values (ET1-sur, ET2-sur, ET2-bnd, ET2-seq,
LN-ET), set to zero every one comes to 0.999-1.000. DCAL's PSAFTX66.A05 has
at its end: "03-25-94: fixed bad numbers for SAF(thyroid<->SI cont or SI
Wall); E-06 to E-04 at .050-4 MeV; E-07 to E-06 at .030 MeV; Also changed
for lung values where thyroid is used as a surrogate (ET region)." With
those values back, a hundredth from 50 keV and a tenth at 30 keV
(chain/safold.mjs), the walls come within 0.02 %, a little nearer than with
zero.

**Which way** (chain/safdir.mjs): the old values only where the wall is the
target. The thyroid from the small intestine's contents, and the
extrathoracic regions from them, the database has corrected: with the old
values there the thyroid after 140La swallowed at 5 years would get 0.881
of the database's dose, after 91mY 0.78, 141Ce 0.950, 95Nb 0.967 (now
within 0.03 %). The corrected values fit between the neighbouring phantoms,
the old ones do not:

| SI_Wall <- Thyroid | 1 year | 5 years (DCAL) | 5 years (old) | 10 years |
|---|---|---|---|---|
| 1 MeV | 1.8e-3 | 8.6e-4 | 8.6e-6 | 5.7e-4 |
| 50 keV | 7.4e-4 | 2.8e-4 | 2.8e-6 | 4.1e-5 |

**Trial** (chain/safA05.mjs as the VARIANT of icrp60-cmp.mjs; run file
r60-saf5.json against r60-head.json, the committed engine; chain/saf5stat.mjs,
saf5rest.mjs, saf5part.mjs): 378 case-ages moved by more than 0.2 %, 366 for
the better and none for the worse. The wall at 5 years more than 1 % off the
database: 108 -> 48 cases, more than 0.2 %: 495 -> 130. e changes nowhere,
no other tissue by more than 0.07 % (the remainder after 124I Type F), and
the wall at other ages by at most 0.03 % (11 long-lived Type S cases that
pass through 5 years, all nearer). The part of the wall's dose at 5 years
that the old values take off:

| group | cases | part | largest |
|---|---|---|---|
| iodine swallowed | 9 | 0.3-8.4 % | 126I 8.4, 124I 6.9, 131I 5.6 |
| iodine breathed in (Type F, vapour, methyl iodide) | 39 | 0.2-10.7 % | 124I F 10.7, 126I F 10.6, 126I methyl iodide 10.0, 131I F 7.6 |
| others breathed in | 365 | 0.2-2.5 % | 135mCs F 2.5, 18F F 2.1, 74Br M 2.1, 194Tl F 2.1 |

The 15 that stay more than 0.5 % off after the trial have the same offset
at every age (170Lu Types M and S 1.02; 195Tl, 170Hf, 202Bi and 203Bi 1.01):
the trial takes off their bump at 5 years and leaves a difference of
another kind.

The same day's other correction, in PSAFTX66.A15 ("corrected bad numbers
for Ovaries<-Ht_Cont; E-03 to E-04 at .050-4 MeV"), the database has: the
heart's contents come off the rest of the body's source, and with the old
value the ovaries at 15 years would get 0.996-0.998 of the database's dose
after 24Na, 65Zn and 60Co (now within 0.03 %; chain/safa15.mjs).

**Decision**: the page keeps DCAL's corrected table, as it keeps Publication
38's half-lives for 212Po and 214Po (the user's choice there), and Help says
so ("Four differences ... left on purpose"). test-engine.mjs pins the gaps
(131I and 126I swallowed, 124I and 18F Type F, at 5 years), the old values
closing them, and the old values the other way round opening the thyroid's
after 140La.

## The omitted energy as the database puts it back: 1 + omitted / total (2026-11-28, late night)

The lead (names/steady.mjs on r60-saf5.json: tissues off by about the same
amount at every age): every tissue that 170Lu's photons reach gets 1.027
times the database's dose at every age and by every route, 162Tm 1.046,
162Yb (which decays to 162Tm) 1.04, 170Hf (to 170Lu) 1.017, 195Tl 1.015,
202Bi 1.013. The ratio does not change in time (names/profile.mjs: 170Lu's
muscle 1.02682 at 1 day and 1.02684 at the end) and is the same near the
source and far from it (brain 1.02678, liver 1.02682): the photon energy
per decay, with the spectrum's shape the same.

**Ruled out**: the rules for what a table lists (names/most.mjs: without
the limit of 175, or with every line of the file, 170Lu stays at
1.026-1.029); the lines between 0.1 and 0.2 % lost (names/omit.mjs: 1.086
for 170Lu); the strongest 175 kept (names/top175.mjs); a grid of listing
and put-back thresholds (names/grid.mjs); only the N strongest or the first
N lines held (names/topn.mjs); floors of yield or energy on what is put back
(names/yfloor.mjs); the kind of radiation left out (92-98 % of the omitted
photon energy is gamma rays). DCAL's ICRP38.NDX has the categories' energies
of the lines (170Lu: 2.4841 MeV of photons).

**Found** (names/split3.mjs: the page's photon part and electron part fitted
to the database's doses over the tissues, the categories taken out of the
table made from all the lines): the database's factors on each part, times
the page's factor (listed + omitted) / listed, give the factor of the
database itself, and it is 1 + omitted / (listed + omitted):

| nuclide | photons: database / 1 + O/T | electrons: database / 1 + O/T |
|---|---|---|
| 170Lu | 1.1600 / 1.1604 | 1.0660 / 1.0670 |
| 162Tm | 1.2091 / 1.2093 | 1.0147 / 1.0150 |
| 202Bi | 1.1155 / 1.1154 | 1.0958 / 1.0962 |
| 203Bi | 1.0991 / 1.0989 | 1.1265 / 1.1237 |
| 234Pa | 1.0896 / 1.0898 | 1.1462 / 1.1472 |

Each listed radiation is stronger by the omitted share s of its category's
energy, and the category keeps 1 - s^2 of it. For 54Mn (s 0.17 %) and 52Mn
(0.39 %), from which the put-back was first read, the two ways differ by
3e-6 and 1.5e-5. The fifteen nuclides whose cutoff the limit raises to
0.2 % have s up to 21 % (names/raised.mjs: 751 nuclides at 0.1 %, 72 at 0,
15 at 0.2 % -- 162Tm, 204Bi, 170Lu, 121Xe, 234Pa, 227Th, 195Tl, 228Pa,
203Bi, 182Re, 202Bi, 175Ta, 120Xe, 169Lu, 177W; 62 lose more than 0.1 % in
a category): 162Tm loses 4.4 % of its photon energy, 170Lu 2.6 %, 204Bi
2.8 % of its electron energy.

**Trial** (an engine copy with the formula; run file r60-back.json against
r60-head.json, names/delta.mjs): 542 case-ages moved by more than 0.2 %, 436
for the better and 49 for the worse. The worse are 0.1-0.3 % but one: the
lower large intestine at 5 years after short-lived nuclides goes from
0.9985 to 0.997 of the database (another difference, which the photons'
0.1-0.2 % now uncover), and 142La swallowed at 10 years has its effective
dose go from 1.000 to 1.105 of the database's. Its stomach, the highest
weighted tissue, gets 1.5501e-9 Sv/Bq in the database and 1.5499e-9 here;
at two figures (1.6 and 1.5) the small intestine's wall (1.555e-9) now
exceeds it and takes half the remainder, a single age of the kind Help's
"Checking it" describes. e within 0.1 % of the database: 12,356 -> 13,061 of
14,430 case-ages; within 1 %: 14,017 -> 14,135 (119 more, one fewer, 142La).
Every dose after 170Lu and 162Tm is within 0.1 % at 3 months and for the
adult, after 195Tl, 202Bi, 203Bi and 234Pa within 0.11 %; at 5 years the
small intestine's wall keeps the 0.2-1.7 % of the 5-year-old's table
(section above). Help's check table against Publication 119 keeps its
shares (ingestion 99.6, 99.8, 100.0 %, inhalation 99.7, 99.8, 99.9 %), the
ingestion values more than 10 % off go from 10 to 11 (142La), and 246Pu's
rows move in the second figure (1 year 0.85 -> 0.84 swallowed and
0.86 -> 0.85 as Type F, adult Type F 0.92 -> 0.91).

**In the page**: decay38.js puts the omitted energy back the database's
way; Help's "Decay data" says how, and what it loses. Tests: the made-up
nuclides with the new factors (1.5 where half is left out, all of it back
would be 2), 54Mn's photon energy 0.836194 MeV (0.836196 by the other way),
and against the database every dose after 170Lu and 162Tm within 0.1 % at
3 months and for the adult.

## The 5-year-old's contents of the lower large intestine: 36.5 g (2026-11-28, into the night)

The lead (names/oneage.mjs on r60-back.json at a finer threshold, 0.2 % off
at one age and within 0.1 % at the others): the lower large intestine at 5
years in 1,012 intakes, 0.997-0.998 of the database, swallowed and breathed
in alike; the colon follows (46). The electrons' and alpha particles' part:
after 90Y, 90Sr, 89Sr, 45Ca, 47Sc, 93Zr, 106Ru, 144Ce and 239Pu swallowed the
wall at 5 years is 0.9971-0.9975 and within 0.1 % at the other ages; after
60Co, whose wall dose is mostly photons, 0.9994.

A wall gets half the dose in its contents from their electrons and a
hundredth of that from their alpha particles (Publication 30), 0.5 / mass of
the contents. DCAL's REGMASS.A05 has the contents at 36.6 g (3.66E-02, no
note on it; the small intestine's beside it "400/1040 of SI_Wall+Cont"), and
36.5 / 36.6 = 0.99727. The other ages agree with the file's masses (18.3,
61.7, 109 and 135 g): the wall within 0.1 % there. The database's help files
give no masses; 36.5 g is read off its doses, as the body's tissue masses are.

**Trial** (chain/lli5.mjs as the VARIANT; run file r60-lli5.json against
r60-back.json, the committed engine): 1,516 case-ages moved by more than
0.1 %, 1,455 for the better and 5 for the worse -- 189Ir (the lower large
intestine already 4 % above the database at every age, 1.041 -> 1.043) and
236mNp swallowed at 5 years (e 1.010 -> 1.012), both off for other reasons.
The single-age mark is gone. The wall at 5 years within 0.1 % of the
database: 522 -> 2,272 of 2,405 case-ages; e within 0.1 %: 13,061 -> 13,294
of 14,430. After 90Y, 90Sr, 144Ce and 239Pu the wall at 5 years is
0.9999-1.0000. Help's check table against Publication 119 does not change.

**In the page**: see60.js CONTENTS_60 (A05 LLI_Cont 0.0365 kg) for the
walls' dose from their contents, the file's masses with `dcal`; the repo's
engine gives the trial's doses to 2e-4 (r60-lli5b.json). Help says so beside
the body's tissue masses. Test: the masses, and the wall at 5 years after
90Sr, 144Ce and 239Pu swallowed within 0.05 % of the database (0.997 with
the file's), at the other ages within 0.15 %.

What is left on the walls is of the order of 0.1 %: after the same nuclides
the small intestine's wall at 15 years 1.0015-1.0018 and at 10 years
1.0009-1.0012, the stomach's at 15 years 1.0013-1.0016, the adult's upper
and lower large intestine 1.0012 and 1.0010.

**The phantoms' own masses** (2026-11-28, later; Cristy and Eckerman 1987,
ORNL/TM-8381 Vol. 1, Appendix B, Table B-3, "Summary of organ masses in all
phantoms", from OSTI): the 5-year-old's contents of the lower large
intestine are 36.6 g there too, so 36.5 g is not the phantom's; the report
recommends ICRP Publication 23's masses for non-penetrating radiation,
"especially for the 70-kg adult male", and the phantoms' where a child's are
not available. Its masses have three figures as DCAL's do (the adult male
phantom's contents of the upper and lower large intestine 232 and 143 g,
where DCAL has ICRP 23's 220 and 135 g; the 15-year-old's upper large
intestine 146 g, where DCAL has 176 g). The residues above are constant in
time (names/profile.mjs: 90Y's walls at 1 day and at the end alike), a
factor on each wall's dose per decay. Read as the database's masses of the
contents (90Y swallowed; DCAL's in brackets), g:

| contents | 1 year | 10 years | 15 years | adult |
|---|---|---|---|---|
| stomach | 36.23 (36.2) | 132.98 (133) | 195.31 (195) | 250.00 (250) |
| small intestine | 53.08 (53.1) | 179.21 (179) | 322.58 (322) | 400.00 (400) |
| upper large intestine | 28.74 (28.7) | 97.47 (97.5) | 176.05 (176) | 220.26 (220) |
| lower large intestine | 18.32 (18.3) | 61.73 (61.7) | 108.93 (109) | 135.13 (135) |

Only the 1-year-old's small intestine fits a rule found -- 400/1040 of the
phantom's 138 g of wall and contents, 53.077 g -- and at 5, 10 and 15 years
that rule gives 105.77, 178.85 and 322.31 g; so no rule, and the masses are
not fitted.

## 218Rn after 230U: the database's 35 s, not followed (2026-11-29)

The last of the "others of under a second, not read" in the section on 212Po
and 214Po. After 230U the page's soft tissues got 0.71-0.77 of the
database's dose swallowed (0.25-0.32 on the first day), 0.35-0.44 after
Type S from 1 year on (0.70 at 3 months) and 0.93-0.98 after Type M; the
kidneys and bone surfaces 1.020-1.026 by every route, the lungs 1.026-1.028
after Types M and S, the extrathoracic airways 1.03-1.04; e 0.977-0.990
swallowed and 1.016-1.028 breathed in (r60-lli5b.json). The first look's
fit, 218Rn absorbed from the gut and living some 16 s, kept the radon in the
blood; radon leaves the blood as RnU.def has it, and then the half-life is
another.

**Read off the database** (the hooked engine copy, chain/rnvar.mjs):

- 218Rn living 35 s, the half-life alone: radon formed in the tissues leaves
  them for the blood at RnU.def's 100 d-1 (soft tissues and bone surfaces;
  1.5 and 0.36 d-1 from the bone volumes) before it decays, a twentieth of
  it, and in the blood it and its 214Po give every tissue the same dose, or
  it is breathed out at 1440 d-1. The kidneys and bone surfaces come within
  1.7 % (0.983-1.002), the lungs after Types M and S and the extrathoracic
  airways within 0.3 %, e after Types M and S to 1.000. The soft tissues
  after 230U swallowed and after Type S stay where they were.
- With the radon formed in the small intestine absorbed at 594 d-1, as the
  radon from radium is (RNRA_I72: an f1 of 1, taken as 0.99), a quarter of
  it: the soft tissues' first-day dose after 230U swallowed at 1 year and
  later, and after Type S (most of a Type S intake is swallowed), is the
  database's within 0.1 %. At 3 months they stay at 0.81 on the first day
  and 0.95 in all, which 214Po's 16.43 s closes (1.010 and 1.009): polonium's
  f1 is 1 at that age, so the 214Po formed in the gut is absorbed too.
- Radon leaving the airways for the blood instead of leaving the body: the
  soft tissues after Type S 4-12 times the database's. No; it leaves the
  body, as the database's help says (100 d-1).

**The half-life** (214Po at 16.43 s, the radon from the gut at 594 d-1): the
soft tissues' first day after 230U swallowed at 1 year and as an adult and
after Type S is 0.984-0.988 of the database's at 33 s, 0.999-1.001 at 35 s
and 1.010-1.015 at 37 s; between 34.6 and 35.2 s the best values lie at
35.0 +- 0.3 s. Publication 38's 35 ms is the same number in seconds (DCAL's
ICRP38.NDX has "35ms"). The other entries of that index in ms or us are
215At, 216At, 219Fr, 213Po and 57Cu; the chains they are in (225Ac, 224Ac,
227Pa, 213Bi) have the parent's kinetics, and the doses after them are within
0.2 % of the database at every age, so nothing shows of them. 230Pa's chain
has 218Rn by way of 230U's 7.8 %: within 0.24 % with 35 ms and with 35 s.

**With 218Rn's 35 s, 214Po's 16.43 s and the radon absorbed** (chain/rnall.mjs, all
24 case-ages of 230U): e within 0.5 % (0.9999-1.0048), every tissue within
1.6 % but the gonads (1.012-1.039) and the spleen (1.004-1.032), the regions
that get their dose from members' shares of the rest of the body (the
section on Publication 71's two procedures). The lungs after Type F are
1.015-1.017 and the soft tissues 1.010-1.013 in all; most of the lungs' dose
after Type F comes from the rest of the body (chain/parts60.mjs).

**Not followed**, as 212Po's and 214Po's half-lives are not (Help,
Progeny: "The second is decay data"): the page keeps 35 ms. With it
the radon formed in the gut absorbed or not makes no difference (3.5e-4 of
it would be), so the radon of uranium's chains keeps Rn.gf1's f1 of 0; that
the database absorbs it, as after radium and unlike after 227Th, shows only
through the 35 s. test-engine.mjs pins the gaps as they stand: after 230U
swallowed by the adult the muscle 0.253 of the database's dose on the first
day and 0.766 in all, the kidneys 1.021, e 0.990; after Type S the muscle
0.441, the lungs 1.027, e 1.027; and after 226Th, whose chain has the
parent's kinetics (218Rn decays where it is formed), every tissue within
0.3 %.

Tools in ~/Downloads/icrp-dc/icrpcd/chain: rnvar.mjs (radon variants:
HALF, RNF1, RNLUNG), rnall.mjs (every tissue, SKIP), chainof.mjs (a case's
chain, members' models and compartments), ways.mjs (a case's transfers by
member), nucrun.mjs and worstof.mjs (a nuclide in a run file); mkeng.py
rebuilt for the Type M and S cap.

## Radon formed in the airways: the parent's way, and 100 d-1 besides (2026-11-29)

After 224Ra breathed in as Type F the page's lungs got 1.045-1.064 of the
database's dose at the six ages (1.060-1.070 on the first day), the
extrathoracic airways 1.011 after Type F and 1.007-1.008 after Types M and
S. The first look put it down to a half-life of 216Po, whose fits did not
agree (10.3 s from the gut, 123-125 s from the lungs; 124 s that brings
the lungs to the database puts the soft tissues after 224Ra swallowed at 3
months 9 % above it). It is the radon: 220Rn lives 56 s, long enough for
the way it leaves the airways to show.

**The rule.** The database's notes (BIO.chm, on workers and the public):
in Publication 68 "decay products produced in the respiratory tract have
the same biokinetic behaviour as their parent nuclides. This also applied
to the radon isotopes. ... Therefore, radon isotopes produced in the
respiratory tract are now assumed to be removed to the environment with a
removal rate of 100/d." DCAL (ORNL/TM-2001/190, 9.1) has the escape in
place of the parent's parameters. The database's doses have both: radon
formed in the airways is absorbed and carried up as the parent is (after
Type F, 100 d-1 to the blood) and leaves the body at 100 d-1 besides.
Radon leaving the airways into the blood in place of leaving the body is
far off (after 230U as Type S the soft tissues 4-12 times the database's
dose, in the section on 218Rn above).

**Trial** (a copy of the engine with the rule, r60-rnlung.json against
r60-lli5b.json, names/delta.mjs): 12 case-ages moved by more than 0.2 %,
all for the better, none worse: 224Ra as Type F at the six ages (the lungs
1.045-1.064 -> 1.008-1.010, e 1.003-1.012 -> 1.002-1.005) and 223Ra as
Type F (the lungs 0.3-0.5 % nearer; the rest is 215Po, below). After 224Ra
the extrathoracic airways are within 0.2 % by every type. e rounding to
ICRP 72's figures and the organ doses stay at 96.8 and 96.6 %. Chains whose
radon forms in the airways long after the intake (232U, 228Th, 228Ra,
232Th) or lives seconds (219Rn after 223Ra and 227Th) do not move, and
222Rn (3.8 d) leaves at 100 d-1 nearly all either way.

**In the page**: model60.js (radon in the airways: the escape and the
parent's lung transfers; by DCAL's reading, icrp72: false, the escape
alone), Help (Progeny, the seventh of the things that follow the
database), tests: the transfers, and 224Ra's lungs and extrathoracic
airways against the database.

## 215Po after 223Ra: the database's 178 s, not followed (2026-11-29)

After 223Ra swallowed at 3 months the page's kidneys got 0.691 of the
database's dose on the first day and 0.889 in all, the liver 0.753 and
0.987, the soft tissues 0.804 and 0.947; at the later ages the kidneys
0.95-0.98 on the first day. After Type F the lungs 1.072-1.105 (1.097-1.115
on the first day), the extrathoracic airways 1.020 after Type F and
1.011-1.012 after Types M and S (1.030 on the first day).

**Read off the database** (chain/rnvar.mjs and rnall.mjs, HALF=Po-215=...,
with the airways' rule above): the database behaves as if 215Po lived
178 s, where Publication 38 gives 1.78 ms (ICRP38.NDX: "0.001780s"): the
true value times 10^5, as 214Po's 16.43 s is its 164.3 us times 10^5.
Polonium formed in the small intestine at 3 months is then mostly absorbed
(polonium's f1 is 1 at that age: 594 d-1 against 336 d-1), and in the
airways it is absorbed after Type F and carried up after every type before
it decays; what is absorbed decays in the blood, and its 211Pb follows
lead's model. With 178.1 s the kidneys at 3 months are 1.004 of the
database's dose on the first day and 1.006 in all, the liver 1.008 and
1.003, the soft tissues 1.006 and 1.008; the kidneys at the later ages
1.004-1.007 on the first day; the lungs after Type F 1.001-1.003 and the
extrathoracic airways 1.000 by every type. Every tissue after 223Ra is
within 1.9 % but the gonads and spleen (12.4 % with 1.78 ms). The best
values: 165-178 s from the gut at 3 months, 178-190 s from the lungs after
Type F, each with a 0.5-1.5 % excess of the soft tissues that does not turn
on the half-life (it is there after Types M and S as well).

**Not after 227Th**, whose chain has 215Po and element-specific models too:
with 178 s the soft tissues after 227Th swallowed at 3 months would get
1.16 times the database's dose on the first day and the liver 1.32 times
(with 1.78 ms 1.003 and 1.103). So it is the half-life in the database's
calculation for 223Ra, as 212Po's and 214Po's are their own in the chains
with the parent's kinetics.

**Not followed**, as the other three are not (Help, Progeny: "The second
is decay data"). test-engine.mjs pins the gaps as they stand: after
223Ra swallowed at 3 months the kidneys 0.691 on the first day and 0.889
in all; after Type F the adult's lungs 1.100 and extrathoracic airways
1.020; after 227Th swallowed at 3 months the muscle 1.003 on the first day.

Tools in ~/Downloads/icrp-dc/icrpcd/chain: rnsum.mjs (radon chains with and
without a variant, the worst tissue by age), pins.mjs (the pinned values).

## 189Ir: the database leaves out 189mOs, not followed (2026-11-29)

After 189Ir every tissue on the page was 2-4.5 % above the database at
every age and by every route: the walls of the large intestine 1.042-1.045
(lower) and 1.031-1.036 (upper), after Type F the liver, kidneys and spleen
up to 1.043; e 1.032-1.037 swallowed, 1.027-1.032 after Type F and
1.012-1.022 after Types M and S; the gonads, which get their dose from
photons in the gut, within 0.5 %. Too many electrons, the right photons.

**Read off the database** (chain/ir189.mjs and linkzero.mjs: the branch
scaled on a copy of the engine): with the branch to 189mOs taken out every
dose after 189Ir is within 0.1 % of the database at every age and by every
route; with half of it they are 1-2 % above. Publication 38's index has
189Ir decaying to 189mOs in 8.3 % of its transformations ("Ir-189 13.3d EC
... 449 8.3000E-02"; 7.4 % in Publication 107); the isomer emits 28.9 keV
of electrons and 1.8 keV of photons per transformation, 2.4 keV of
electrons per transformation of 189Ir beside its own 49.4 keV. 189Ir's own
table has none of the isomer's lines (17.8, 19.9 and 28.3 keV), so there is
nothing counted twice. DCAL's batch case for 189Ir has no last member, and
DCAL follows the isomer as the page does.

- After 189Pt (10.9 h), whose chain runs through 189Ir, the same: the
  page's kidneys after Type F 1.010, the lower large intestine swallowed
  1.005; without the link from 189Ir to 189mOs within 0.1 %.
- After 189Re (24.3 h), which decays to the same 189mOs in 24.1 % of its
  transformations, the database follows the isomer: within 0.12 % with
  it, 0.976 without.
- No other chain shows it. Every member reached by a small branch
  elsewhere (95mTc -> 95Tc, 101mRh -> 101Rh, 108mAg -> 108Ag, 193mHg ->
  193Hg, 190nIr -> 190Ir, 126Sn -> 126Sb and the others that chain/smallb.mjs
  lists) is followed, within 0.2 %, and 189Ir -> 189mOs is the only decay
  by electron capture to an isomer through a partial branch among them
  (83Rb -> 83mKr is a noble gas, with its own rule).

So it is one link missing in the database's data, as the half-lives above
are its own, and the page keeps Publication 38's branch. Help (Progeny,
"The second is decay data: four half-lives and a branch") says so;
test-engine.mjs pins the gaps as they stand (189Ir swallowed by the adult:
the lower large intestine 1.043, e 1.034; after Type F the kidneys 1.039;
189Pt after Type F the kidneys 1.010) and 189Re within 0.2 %.

Tools in ~/Downloads/icrp-dc/icrpcd/chain: ir189.mjs (the branch as it is,
out, halved), linkzero.mjs (one link of a chain scaled), smallb.mjs
(members reached by small branches and their share of the energy).

## External exposure: FGR 12's bremsstrahlung only for beta spectra ending at 0.1 MeV or more (2026-11-29)

The first look (the section of 2026-10-07) put FGR 12's Sm-151, H_E 1.27-1.51
times the report's in every geometry, down to the skin. It is the
bremsstrahlung. Taken apart (the photon, bremsstrahlung and electron parts
of External.dose), the page's Sm-151 without its bremsstrahlung is FGR 12's
H_E within 0.1 % in every geometry and every organ within 0.5 % (the
oesophagus in 15 cm of soil had been 18 times the report's, nearly all of it
bremsstrahlung), the skin 0.995-1.001 with its electrons.

FGR 12's tables show where its bremsstrahlung stops (betas.mjs and
bremsq.mjs: for each of its beta emitters, the tissue and geometry where
bremsstrahlung is the largest share of the page's dose, there with and
without it):

| the beta spectrum ends at | FGR 12 |
| --- | --- |
| 2.6-66.9 keV, pure beta emitters (3H, 63Ni, 93Zr, 107Pd, 106Ru, 228Ra, 187Re, 250Cm) | zero in every table |
| 20.8 (241Pu), 76.1 (151Sm), 96.7 (171Tm), 97.0 keV (194Os) | photons and electrons alone: the skin on the ground within 0.1 % without bremsstrahlung, 1.3, 50, 2.8 and 0.4 % high with |
| 126.4 keV (249Bk) and more (60Fe, 14C, 35S, 147Pm and the others) | with bremsstrahlung: 249Bk's skin on the ground 0.003 of the report's without, 0.998 with |

DCAL's manual (section 11.1): FGR 12 read its bremsstrahlung from a
pre-calculated file, DCAL's EXTDOSE computes it directly, "minor numerical
differences ... for pure beta emitters". FGR 12 says only that "some
radionuclides produce bremsstrahlung that is sufficiently penetrating to be
of potential importance". So the file had the spectra ending at about
0.1 MeV or more; nothing in FGR 12 ends between 97.0 and 126.4 keV to
narrow it, and the page takes 0.1 MeV (fgr12.json `bremsFrom`, written by
`gen-dose-external.mjs`; `external.js` counts no bremsstrahlung for a
spectrum ending below it). FGR 15 has bremsstrahlung for every spectrum:
its 3H, 63Ni and 93Zr are not zero, and the page matches them with it.
The generator, run before the change, wrote both files byte for byte as
committed; after it only fgr12.json gains the one field.

**Result** (test-external.mjs): FGR 12 H_E within 1 % 99.70 -> 99.82 %,
within 2 % and 5 % 99.88 -> 100.00 %; its organs within 1 % 99.65 ->
99.78 %, 2 % 99.87 -> 99.99 %, 5 % 99.87 -> 100.00 %. FGR 12's zeros are
the page's, 21 nuclides in every geometry (with 3H, 63Ni, 93Zr, 106Ru,
107Pd, 228Ra and 250Cm, which the page had given their bremsstrahlung);
151Sm within 0.07 %. FGR 15 does not change, nor the pinned values. Tests:
the cut and its contrasts (171Tm none, 249Bk some, 3H nothing at all in the
ICRP 60 system; FGR 15 bremsstrahlung for both), and the report's zeros and
151Sm against the local FGR 12.

What is left in FGR 12: pure beta emitters up to 1.2 % high in H_E (1.7 % in
single organs; 135Cs, 10Be, 49Sc, 32Si, 33P, 147Pm), the difference DCAL's
manual names between FGR 12's file and bremsstrahlung computed directly;
not fitted. In FGR 15: 3H (e 0.98-1.03), 60Fe (1.4 % on the ground), 107Pd
(1.5 % on the skin in water), 93Zr and 63Ni (0.7-1 % low): the
bremsstrahlung's numerics at a few tens of keV, which FGR 15 does not spell
out.

Tools in ~/Downloads/icrp-dc/icrpcd/ext: outliers.mjs (every nuclide off by
more than a tolerance, its worst tissues), parts.mjs (photons,
bremsstrahlung and electrons apart), betas.mjs and bremsq.mjs (which beta
emitters a report gives bremsstrahlung).

## Germanium's other organs and tissues: the rest of the body (2026-11-29)

Ranked by what is left against the database (rank.mjs over r60-rnlung.json,
leaving out what Help says is left on purpose), the largest gap that no
documented difference covers was germanium: after every one of its isotopes
(66Ge, 68Ge, 69Ge, 71Ge, 77Ge) the kidneys got 1.08-1.27 times the
database's dose at every age and by every route, every other tissue 0.99.
The kidneys were 1.07-1.10 on the first day and 1.18-1.26 from a week on
(chain/diffT.mjs), so the excess came with germanium's slow half, not with
the kidneys' own 0.02 d.

ICRP 30's germanium goes half to the kidneys and half "uniformly distributed
throughout all other organs and tissues of the body" (1 d). DCAL's Ge.DEF
has that half in Body_Tis, which on this page, as in DCAL, is the whole
body: it irradiates every target alike, the kidneys too, with their share
of its mass. The ICRP's coefficients have it in the rest of the body, which
gives a named organ nothing: Body_Tis read as Other on a copy of the engine
(u230/bt2other.mjs) puts every tissue after 71Ge within 0.1 % at every age,
swallowed and as Type M; a rough count gave as much (the kidneys' dose from
their own 0.5 x 0.029 d over 0.299 kg against that from 0.5 x 1.44 d over
69 kg: 1.22 for the adult).

The other models with Body_Tis: those that have it alone, the whole body
(AT, AU, BR, C, CL, C_CO, C_ORG, FR, K, S_ORG, TI, and the AU_I30 and K_I30
files), are right as they are; nickel's, beside its kidneys, is read for
Publication 67 already
(NI_I72); AuPb.DEF's gold goes from blood to Body_Tis alone (its named
organs are where gold is born from lead), so its Body_Tis is the whole
body, as the database's gold has it. Germanium's is the one Body_Tis
"beside" a named organ that blood feeds.

**In the page**: gen-dose-icrp60.mjs germanium30 -> models.json GE_I30 (Ge.DEF
with Body_Tis read as Other), which assemble60 takes for germanium as it
takes the other _I30 files (DCAL's reading, icrp72: false, keeps Ge.DEF).
The generator wrote every file byte for byte as committed before the change,
and after it adds the one model. Help says so beside nickel and iron; the
test: 71Ge's kidneys and muscle and 68Ge's kidneys at every age and time
within 0.15 %, and by DCAL's reading the adult's kidneys 1.18.

Every germanium isotope is within 1.3 % in every tissue (66Ge 1.31 %, 69Ge
0.98 %, 67Ge 0.80 %, 77Ge 0.78 %, 78Ge 0.59 %, 68Ge 0.36 %, 75Ge 0.17 %,
71Ge 0.14 %); what is left is the small intestine's wall at 5 years of age
after an inhalation (1.008-1.013), the 5-year-old's table from before Oak
Ridge's correction of 1994 that the page leaves alone.

Tools in this session's scratchpad u230 (copied to
~/Downloads/icrp-dc/icrpcd/chain): rank.mjs, bt2other.mjs.

## 47Sc and 48Sc on the bone surfaces in the database, not followed (2026-11-29)

Next in the ranking: after 47Sc the bone surface got 0.83 of the
database's dose (swallowed at 3 months; 0.97-0.98 later, 0.86-0.92 after
Type S) and the red marrow 0.91-0.99, every other tissue 1.000. The other
isotopes of scandium (43Sc, 44Sc, 44mSc, 46Sc, 48Sc, 49Sc) were within 0.4 %.
The deficit builds up over the first week as scandium gathers in bone
(chain/diffT.mjs); photons near 159 keV are not it (123I and 99mTc, whose
bone surface doses are mostly photons, are within 0.1 %, as are 141Ce and
139Ce, swallowed and poorly absorbed like scandium), nor the electrons'
class under or over 0.2 MeV, which does not matter for bone volume.

Scandium's model (DCAL's Sc.def, Publication 30 Part 3: "scandium in the
skeleton is assumed to be distributed among cortical bone, trabecular bone
and red marrow in proportion to their masses", the Japanese edition of
Part 3) puts it in the bone volumes and the red marrow, and the database's
notes say "all isotopes of scandium are retained in bone volume". Its doses
say otherwise for two isotopes (chain/scall.mjs, three bone models on a
copy of the engine, the worst of bone surface and red marrow over every
route and age):

| | half-life | volume, by mass (the page) | surfaces, by mass | surfaces, half cortical and half trabecular |
| --- | --- | --- | --- | --- |
| 43Sc, 44Sc | 3.9 h | 1.000 | 1.000 | 1.002-1.003 |
| 44mSc | 2.44 d | 1.000 | 1.003 | 1.003 |
| 46Sc | 83.8 d | 0.999 | 1.332 | 1.331 |
| 47Sc | 3.35 d | 0.832 | 0.927 | 1.000 |
| 48Sc | 1.82 d | 0.996 | 0.997 | 1.000 |
| 49Sc | 57 min | 0.997 | 1.036 | 1.240 |

With the surfaces split half and half (Publication 30's way for surface
seekers), the red marrow's share left as it is, 47Sc's bone surface and red
marrow are the database's within 0.1 % at every age and by every route, and
48Sc's within 0.05 %. It is not Publication 30's rule of 15 days applied to
scandium: 49Sc is in the volume in the database (on the surfaces its red
marrow would be 1.24 times the database's at 3 months), and so are the
short-lived isotopes of the other elements that Publication 30 puts in bone
volume (81Rb, 4.6 h, and 24Na, 15 h: 2.4 and 1.9 times on the surfaces).
Two isotopes on the surfaces against Publication 30's text and the
database's own notes look like an error in that calculation's model for
them, as its decay data have errors of their own; the page keeps the
volume, as it keeps those (Help, "Four differences ... left on purpose").
test-engine.mjs pins the gaps as they stand (47Sc swallowed at 3 months:
bone surface 0.832, red marrow 0.913; Type S adult bone surface 0.905) and
46Sc within 0.2 %.

Tools in ~/Downloads/icrp-dc/icrpcd/chain: scall.mjs (three bone models
for a list of nuclides), v2s.mjs (bone volume as surfaces, MAP and HALF),
scparts.mjs (bone surface and red marrow by photons and electrons),
bonemean.mjs (the electrons' class by the betas' mean energy; no effect).

## 131Sb's chain on antimony's model; 131Te's 131mXe leaving the body (2026-11-29)

Next in the ranking were the bone surfaces after 131Sb (0.84 of the
database's dose) and 131Te (1.10). Both chains run with independent
kinetics in DCAL's batch files; the two causes are separate, since the
page's chain for 131Sb ends before 131mXe (the energy rule) and 131Te's
has no antimony.

**131Te.** Its 131mXe, formed from 131I, has no model of its own: DCAL's
files give radon alone one as a member, and DCAL's manual makes independent
kinetics (its Option 1) need a file for every member. The page gave such a
member the parent's model, tellurium's, by which xenon formed in iodine's
compartments went to blood and on to the bone surfaces. Against the
database, before -> after (u230/sbte.mjs over r60-ge.json and r60-sbte.json):

| 131Te | bone surface | red marrow |
| --- | --- | --- |
| swallowed | 1.045-1.104 -> 1.000 | 1.007-1.016 -> 1.000 |
| Type F | 1.012-1.024 -> 1.000 | 1.002-1.003 -> 1.000 |
| Type M | 1.007-1.009 -> 1.000 | 1.001-1.003 -> 1.000 |
| vapour | 1.010-1.023 -> 1.000 | 1.002-1.003 -> 1.000 |

with the noble-gas rule of shared kinetics applied to it (no radioactive
member that is no noble gas follows 131mXe, so it escapes, which is the
same as never being formed): every tissue within 0.2 %. 131mTe's chain ends
before the xenon too and does not change at all. DCAL's reading
(icrp72: false) keeps the parent's model.

**131Sb.** DCAL has three files for the chain: SB_I.DEF (Sb.DEF with small
kidney and thyroid compartments where its daughters go), TESB.DEF
(tellurium's model and a liver, antimony's compartments emptying into
tellurium's at 1000 d-1) and I-SB.DEF (iodine's model, antimony's
compartments emptying into blood at 1000 d-1). With them, against the
database: the bone surface 0.837-0.875 swallowed, 0.861-0.895 Type F,
0.945-0.960 Type M, 0.995-0.998 Type S; swallowed and Type F the red
marrow 0.863-0.976, the liver 0.957-0.989, the kidneys 1.024-1.085. Trials
on a copy of the data (u230/memvar.mjs: a model or an
f1 file replaced by another in memory):

- shared kinetics, every member on antimony's model: the thyroid nearly
  nothing -- the iodine moves as iodine;
- the antimony and the tellurium on Sb.DEF, the tellurium absorbed with
  its own f1 (TE), the iodine on I-SB.DEF: as the table below;
- the same with antimony's f1 for the tellurium: the bone surface 0.68
  of the database's dose at 3 months and 0.77 in the adult, swallowed;
- the mineral bone in the chain's Other (as tellurium's chains have it,
  BONE_IN_OTHER_60), blood emptied at once by SB_I or TESB, a doubled
  branch to 131mTe (the lower large intestine 1.33-1.41): no.

| 131Sb, on Sb.DEF | bone surface | red marrow | liver | kidneys |
| --- | --- | --- | --- | --- |
| swallowed | 0.968-0.987 | 0.997-1.000 | 1.000 | 1.002-1.003 |
| Type F | 0.991-0.995 | 0.999-1.001 | 1.000 | 1.002 |
| Type M | 0.996-0.997 | 1.000 | 1.000 | 1.001 |
| Type S | 1.000 | 1.000 | 1.000 | 1.000 |

Every tissue but the bone surface swallowed is within 1 % (within 0.4 %
swallowed). Publication 30 has iodine formed from tellurium move as iodine
and every other member as the parent, which is what this is; DCAL's
tellurium on its own model is the files' choice.

What is left, the bone surface after 131Sb swallowed: 0.989-0.995 of the
database's dose by the end of the first week, 0.971-0.988 by the end of the
first month, 0.968-0.987 in all (u230/sbtime.mjs), the time of 131I. Not
found: 131mXe followed in the chain and on antimony's model (LAST=5, the
gas rule off, on a copy of the engine) brings it to 0.981-0.993, two fifths
of the gap, against 131Te's chain, where the database's xenon leaves;
iodine's mineral bone kept in its Other makes it 0.966.

**In the page**: gen-dose-icrp60.mjs antimonyChain -> models.json SB_I_I72
and TESB_I72 (Sb.DEF as it stands). assemble60 takes SB_I_I72 for the
parent as it takes the other `_I72` files, also where the case names the
nuclide's own file (the ingestion case names SB_I) though not where it
names another form; a member's own model the same way (TESB_I72), its f1
staying its own; and the noble-gas rule for a gas with no model of its own
in a chain with independent kinetics (model60.js gasFree, ICRP 72's reading
only). The generator wrote every other file byte for byte as committed and
adds the two models. Over the whole database (r60-sbte.json against
r60-ge.json) 48 case-ages moved by more than 0.2 %, all nearer (131Sb 24,
131Te 24); no other case changed in any digit; the e and organ doses
rounding to ICRP 72's two figures stay 96.9 % and 96.7 %. Help: the
noble-gas paragraph of "Progeny" and the eighth of the things that follow
the database. Tests: the structure (131mXe never born by every route, on
tellurium's model by DCAL's reading; 131Sb's members, models and f1 by both
routes and by DCAL's reading) and against the database (131Te's bone
surface within 0.2 % at every age and time; 131Sb Type F every tissue
within 1 %; swallowed within 0.4 % but the bone surface, 0.987 at 3 months
and 0.968 for the adult, above 0.99 by a week and below 0.98 by a month).

Tools in this session's scratchpad u230 (copied to
~/Downloads/icrp-dc/icrpcd/chain): sbte.mjs (ratios before and after for
some nuclides), sbtime.mjs (a nuclide's tissues at the database's times;
LAST, SHOW), memvar.mjs, variant-sb.mjs.

## Where a chain ends: the energy of 50 years, not DCAL's 100 (2026-11-29)

Next in the ranking: after 235U breathed in as Type S the adult's bone
surface got 1.077 of the database's dose and the red marrow 1.030, the gap
growing with time -- 1.0015 by the end of the first year, 1.011 by 10
years, 1.026 by 20, 1.042 by 30, 1.077 by 50 (u230/sbtime.mjs) -- and at
3 months 1.020; Type M 1.010, swallowed and Type F 1.005. Split by member
(u230/parts60o.mjs), 231Pa on the bone surfaces gave 6.9 % of the adult's
bone surface dose after Type S and 2.7 % of the red marrow's, 0.3 % of the
bone surface's swallowed: the size of the gaps. With the chain cut after
231Th (LAST=2) every route is within 0.4 % in all (Type M's bone surface at
15 years), flat in time.

231Pa carries 0.00118 of the chain's energy (the alpha energy counted 20
times; 0.00112 without) over 100 years, DCAL's horizon, and 0.00059 over
50. Judged over 50 years, seven chains change (u230/horizon.mjs; the shares
over 100 and 50 years):

| chain | left out over 50 years | share 100 y | share 50 y |
| --- | --- | --- | --- |
| 235U | 231Pa | 0.00118 | 0.00059 |
| 233Np | 229Th and its chain | 0.00136 | 0.00040 |
| 243Pu | 239Pu | 0.00117 | 0.00050 |
| 243Am | 239Pu | 0.00140 | 0.00070 |
| 243Cm | 239Pu (and 243Am, 239Np) | 0.00174 | 0.00076 |
| 254Cf | 250Cf (and 250Bk) | 0.00117 | 0.00047 |
| 252Fm | 240Pu | 0.00210 | 0.00080 |

Against the database (r60-h100.json and r60-h50.json, a copy of the engine
with HORIZON): 235U by every route within 0.2 % in all, Type S's bone
surface 1.077 -> 1.001; 233Np's adult bone surface 1.009 -> 0.999 after
Type F, 1.008 -> 0.999 after Type M (its children's are the early stop,
1.5-3 times, as they were); the others move by 0.1 % or less, 252Fm's
ovaries by 0.27 %, the bone surface a little nearer and the soft tissues a
little further (1.001-1.002 -> 1.000-1.001; 0.999 -> 0.998), too little to
tell.

A higher cut over 100 years would also leave out 231Pa and 229Th, but not
what the database has: with 2e-3 (CUT on the copy, u230/sharescan.mjs for
the members between 1e-3 and 2.5e-3) 43 case-ages got further and 8 nearer
-- 117In without 117mSn (0.00105 over either horizon; the red marrow 0.989,
the lower large intestine 0.994), 202Bi without 202mPb (0.0019; the lower
large intestine 0.995), 232U without 208Tl (0.0019; the breast 0.95). Their
shares hardly depend on the horizon, which takes out only what grows in
slowly. The doses do not fix the horizon closely (231Pa is out below about
85 years); 50 years is the commitment period of an adult's intake.

**In the page**: model60.js HORIZON_60, the energy of 50 years for both of
assemble60's buildChain calls (DCAL's reading, icrp72: false, keeps 100).
Help: "Progeny" (a chain ends at a thousandth of the energy in 50 years;
the item on where a chain ends says why); the ICRP 60 system's chains in
the Decay chain cut-off's (i) and the Batch tab are "as Publication 72's
coefficients have them" (ui.js, batch.js; ui.js?v=20261129). Over the whole
database (r60-h50full.json against r60-sbte.json) only the seven nuclides
changed; 67 case-ages moved by more than 0.2 %, 43 nearer and 12 further,
the 12 within 0.25 % before and after; the e and organ doses rounding to
ICRP 72's two figures stay 96.9 % and 96.7 %. Test: 235U Type S's bone
surface and red marrow within 0.4 % at every time at 3 months and for the
adult, its chain 235U, 231Th (by DCAL's 100 years with 231Pa), and 233Np's
adult bone surface within 0.2 % after Types F and M.

Tools in ~/Downloads/icrp-dc/icrpcd/chain: horizon.mjs (the chains that a
horizon changes), sharescan.mjs (members near the cut, by horizon).

## 83mKr: the fifth the body keeps moves as its parent does (2026-11-29)

Ranked again after the horizon (u230/rank2.mjs: rank.mjs leaving out
47Sc, 48Sc, 131Sb and 233Np too), the top is the early stop -- 21
nuclides with children's series cut short (245Am, 246Bk, 243Pu, 238Am,
244mAm, 238Np, 246mAm, 233Np, 240Am, 245Pu, 246Pu, 244Am, 239Np, 250mEs,
239Am, 238Cm, 245Bk, 250Bk, 240Np, 236mNp, 241Cm; rank.mjs's list had
20, some of them others), Help's "some twenty", left on purpose. Next came
83Br, off in 13 of its 18 case-ages: e 1.013-1.015 swallowed, the stomach
wall 1.015-1.019 by every route.

Its daughter 83mKr (1.83 h) is the only noble gas among bromine's
daughters, and bromine's other isotopes agree but for the 5-year-old's
small intestine after an inhalation (the table from before Oak Ridge's
correction; 80Br and 80mBr within 0.15 %). Publication 30's rule, as
DCAL's manual has it: "20% of 83mKr (T1/2 = 1.83 h) produced from 83Rb
decays at the site of production and the remaining 80% escapes from the
body", which the page took as the fifth staying in the compartment where
it is formed. The krypton gives 2.4-2.5 % of every tissue's dose after 83Br.
Backed out tissue by tissue (u230/krfit.mjs: each tissue with the fifth and
without, the fraction the database implies), every tissue but the gut's
wants 0.244 swallowed and 0.220 as Type F, the stomach 0.06-0.08, the
small intestine 0.15-0.19: the database's krypton is less in the stomach's
contents and more in the body than a fifth staying put, and more so
swallowed. Escaping wholly (the stomach 0.993, the lower large intestine
0.965), a fifth everywhere but the gut's contents (the upper large
intestine 2 % off), all of it staying (the stomach 1.11): none.

The fifth moving as the bromine does -- with the contents, absorbed from
the small intestine by bromine's f1, in blood and the body's tissues, in
the airways by the parent's model -- is what the doses show (a copy of the
engine, KRMOVE): of the krypton formed in the stomach's contents
9.09/(9.09 + 24) = 27 % decays there before the stomach empties (the 6 %
of the fifth the stomach wants over the fifth: 0.06/0.2 = 30 %), and most
of the rest is absorbed and decays in the body (about 400 transformations
per becquerel swallowed, where the tissues want 416 more than the page
had). It is how a gas the body keeps wholly moves already (125Xe, followed
by 125I, with the parent's model), and 83Rb, whose krypton forms in the
tissues where rubidium stays, hardly notices. Worst tissue against the
database, before -> after (r60-h50full.json, r60-kr.json):

| | swallowed | Type F | Type M | Type S |
| --- | --- | --- | --- | --- |
| 83Br | 1.0189 -> 1.0015 | 1.0165 -> 1.0014 | 1.0164 -> 1.0015 | - |
| 83Se | 0.9874 -> 1.0014 | 0.9923 -> 1.0039 | 0.9805 -> 1.0015 | 0.9796 -> 1.0016 |
| 83Rb | 1.0069 -> 0.9959 | 0.9960 -> 0.9959 | | |

83Se (22 min), whose chain runs through 83Br, was a gap of its own: the
lower large intestine 0.980-0.993, the kidneys and testes 0.987-0.993;
its Type F residue (1.0039) is the 5-year-old's small intestine, the
table from before Oak Ridge's correction. 83Sr changes by less than 1e-4.

**In the page**: model60.js nobleGasRule marks the fractions of a gas the
body keeps in part (83mKr's fifth; 222Rn's 30 % in bone, which no ICRP 72
case reaches) as moving, and assemble60 gives such a member the parent's
transfers, in the airways too, the branching to it scaled by the
fraction; 220Rn and the shorter-lived, which decay where they are formed,
stay so. DCAL's reading keeps the fifth where it is formed. Over the whole
database (r60-kr.json against r60-h50full.json) only 83Br, 83Se, 83Rb and
83Sr changed: 48 case-ages moved by more than 0.2 %, all nearer. Help: the
ninth of the things that follow the database. Test: 83Br swallowed and
Type F every tissue within 0.2 % at 3 months and for the adult (the
stomach 1.017 by DCAL's reading), 83Se Type S's lower large intestine
within 0.2 %, 83Rb swallowed within 0.5 %.

Tools in ~/Downloads/icrp-dc/icrpcd/chain: krfit.mjs (the fraction of
83mKr each tissue implies), rank2.mjs.

## Caesium's first component absent at 3 months and 1 year (2026-11-29)

Next in the ranking (rank2.mjs, the early stop left out): caesium breathed
in at 1 year as Types M and S. 135Cs, a pure beta emitter in the whole
body: every soft tissue 0.937 of the database's dose (Type M) and 0.935
(Type S), 0.973 after Type S at 3 months; 137Cs Type M 0.976 (the testes
0.949), 134Cs 0.987; swallowed at 1 year 0.998, the 0.17 % that the
stepping scheme left (above). The lungs agree, and so do the intakes at
5 years and the adults. 137Cs Type S hardly shows it (0.999): its muscle
then gets much of its dose from 137mBa's photons in the lungs. In time
(u230/csvar.mjs, INC: the page's dose in each interval between the
database's stored times over the database's):

| 135Cs, interval after the intake | 30 d - 1 y | 1 - 5 y | 5 y on |
| --- | --- | --- | --- |
| Type M at 1 year | 0.909 | 0.741 | - |
| Type S at 1 year | 0.902 | 0.843 | 1.000 |
| Type S at 3 months | 0.999 | 0.831 | 1.000 |

The gap is in caesium in the blood between the ages of 1 and 5 or 6, and
nowhere else. Not the SEE: 63Ni, whose long component spreads its dose over
those ages too, follows the database within 1.5e-4 with DCAL's weights,
and linear weights from 1 to 5 years would close a quarter of it and put
the extrathoracic airways 7 % off. Not the steps, and not the age-dependent
models in general: strontium, barium, radium, uranium and plutonium
breathed in at 1 year as Types M and S are within 0.2 % in every tissue.

Caesium's model (Publication 56) as the database's own table gives it:

| | A | B |
| --- | --- | --- |
| 3 months | - | 100 % at 16 d |
| 1 year | - | 100 % at 13 d |
| 5 years | 45 % at 9.1 d | 55 % at 30 d |
| 10 years | 30 % at 5.8 d | 70 % at 50 d |
| 15 years | 13 % at 2.2 d | 87 % at 93 d |
| adult | 10 % at 2.0 d | 90 % at 110 d |

Cs.DEF has A at 3 months and 1 year as half of the one component, with
B's rate: the same at those ages, not between them and 5 years, where each
rate is interpolated. Ways of writing the one component, 135Cs against the
database (u230/csvar.mjs, CSV):

| at 3 months and 1 year | swallowed at 1 y | Type M at 1 y | Type S at 1 y | Type S at 3 mo |
| --- | --- | --- | --- | --- |
| halves, B's rate (Cs.DEF) | 0.9982 | 0.9366 | 0.9352 | 0.9726 |
| all in B, A's rate B's | 1.0000 | 0.9554 | 0.9625 | 0.9843 |
| all in B, A's rate at 5 years | 1.0000 | 0.9517 | 0.9574 | 0.9821 |
| all in A | 0.9964 | 0.9178 | 0.9079 | 0.9609 |
| all in B, half-times straight from 1 to 5 y | 1.0027 | 0.9833 | 1.0010 | 1.0007 |
| all in B, A no share and no loss ("-") | 1.0000 | 1.0000 | 0.9999 | 1.0000 |

The last is the table's "-" read as zero, the share and the loss rate both:
between 1 and 5 years A takes up caesium and keeps it long at first, its
loss rate rising from nothing to 9.1 days' as its share rises to 45 %.
135Cs then follows the database in every interval by every route at every
age; half-times straight in age everywhere would put the 5-year intakes 1-3
% above it. Of DCAL's other age-dependent files none has a component in
halves that way (the equal cortical and trabecular bone surfaces of
infants in the actinides' files are each a component of their own).

**In the page**: gen-dose-icrp60.mjs caesium56 -> models.json CS_I72 (Cs.DEF
with Body_Tis_1's inflow and losses zero at 3 months and 1 year, the inflow
to Body_Tis_2), which assemble60 takes for caesium as the other `_I72` files;
DCAL's reading keeps Cs.DEF. The generator wrote every other file byte for
byte as committed and adds the one model. Over the whole database
(r60-cs.json against r60-kr.json) only caesium's isotopes changed: 21
case-ages moved by more than 0.2 %, all nearer; the worst tissue of 134Cs
3.6 -> 0.10 %, of 137Cs 5.1 -> 0.10 %, of 135Cs 6.5 -> 0.12 % (the
5-year-old's small intestine), every muscle within 0.04 %; organ doses
rounding to ICRP 72's two figures 96.7 -> 96.8 %. Help: a sentence on
caesium beside iron's in the systemic models. Test: 135Cs's muscle at
every time within 5e-4 after Types M and S at 1 year, Type S at 3 months
and swallowed at 1 year (Type M at 1 year 0.937 by Cs.DEF).

Tools in ~/Downloads/icrp-dc/icrpcd/chain: csvar.mjs (CSV: all2, all2r5,
all2z, all1, all1r5; HT=15 or all; INC for the intervals).

## Phosphorus in bone: kept for good, not followed (2026-11-29)

Next in the ranking: after 33P the red marrow 1.0137-1.0173 of the
database's dose and the bone surface 1.0139-1.0162, at every age and by
every route; after 32P 1.0085-1.0110 and 1.0073-1.0097; e up to 1.007; the
muscle and the liver within 0.05 %. The excess grows over the first month
(33P's adult red marrow 1.0005 on the first day, 1.0053 by 30 days).

Split by source (u230/parts60o.mjs, the adult swallowing): 33P's red marrow
82 % from trabecular bone volume, 17 % from the rest of the body; its bone
surface 66 % from cortical and 27 % from trabecular bone volume. The excess
is all in the bone: 1.80 % too much 33P in it (1.0149 = 1/(1 - 0.816 x
0.0180), the bone surface the same), and 1.05 % too much 32P on the bone
surfaces. The two are in the ratio of the isotopes' lives (25.3 and 14.3
days: 1.80/1.05 = 1.71, 0.0486/0.0274 = 1.77): the database loses
phosphorus from bone, slowly, and the page does not.

DCAL's P_SUR.DEF and P_VOL.DEF keep it for good (bone to Excreta at 0).
The database's notes (ICRP 30 Part 1): "Mineral Bone 30 % 500 d". Of the
31 elements whose notes give a half-time in mineral bone, phosphorus is the
one where DCAL's file differs from it. With a loss (u230/pvar.mjs: PB the
half-time in days, PBTO where it goes; the adult swallowing):

| loss from bone | 33P red marrow | 33P bone surface | 32P red marrow | the muscle |
| --- | --- | --- | --- | --- |
| none (DCAL, the page) | 1.0149 | 1.0162 | 1.0097 | 0.9998 |
| 500 d, to the urine and faeces 9:1 | 0.9749 | 0.9704 | 0.9840 | 0.9998 |
| 500 d, to blood | 0.9889 | 0.9844 | 0.9919 | 1.0142 |
| 500 d, to the 2-day tissue | 0.9759 | 0.9708 | | 1.0051 |
| 500 d, to the 19-day tissue | 0.9807 | 0.9726 | | 1.0308 |
| 1000 d, excreted | | 0.9927 | 0.9967 | 0.9998 |
| 1386 d (0.0005 d-1), excreted | 1.0000 | 0.9991 | 1.0003 | 0.9998 |
| 1500 d, excreted | 1.0012 | 1.0004 | 1.0010 | 0.9998 |

About 1,400 days excreted fits both isotopes within 0.2 % at every age
(by age the residues are of both signs: 33P's red marrow 0.9992 at 3 months
and 1.0017 at 5 years); the notes' 500 days does not, returning it to
blood or to the soft tissues raises the muscle, and no publication gives
1,400 days. The page keeps DCAL's files, the nearer of the two values a
source gives, and says so (Help, the fifth difference "left on purpose");
test-engine.mjs pins the gaps as they stand (the adult swallowing: 33P's
red marrow 1.0149 and bone surface 1.0162, 32P's 1.0097; the muscle within
0.05 %).

Tool in ~/Downloads/icrp-dc/icrpcd/chain: pvar.mjs.

## e alone off at single ages: the database's own e (2026-11-29)

Top of the ranking after phosphorus: eleven case-ages where e alone is off
while every tissue is within 0.2 % -- 131mBa Type F at 3 months (e 1.122),
133mBa Type M at 3 months (0.904), 142La swallowed at 10 years (1.105),
241Pu Type S at 1 year (1.030), 210Pb swallowed at 10 years (1.028), 222Fr
Type F at 10 years (1.024), 236U Type M at 15 years (0.987), 211Pb
swallowed at 10 years (1.013), 231Pa Type S at 3 months (1.010), 226Ra
Type F at 1 year (0.991) and 210mBi Type M at 5 years (1.008). The page's
rule for e (the remainder by the masses of the age, split where its top
tissue beats the top named tissue at two figures; dose60.js remainder60)
applied to the database's own tissue doses (u230/knife.mjs):

- in ten of them it gives the page's e within 0.1 %, and the database's
  own stored "Remainder" is the page's, split or not; but the database's E
  is a number of two figures that its tissues and its remainder do not
  give (131mBa: 2.7e-11, where its tissues give 3.0e-11 with the split
  that its remainder has and 1.4e-11 without it). Its E there is not of
  its own doses, and the page cannot follow it;
- in 142La swallowed at 10 years the database's top remainder tissue, the
  small intestine (1.5537e-9), and its top named tissue, the stomach
  (1.5501e-9), are the same to two figures, 1.6e-9, so the remainder is not
  split (its "Remainder" is the unsplit mean) and its E is that of its
  tissues to five figures. The page's stomach is 1.5499e-9, 0.01 % lower,
  which is 1.5e-9 to two figures, and the page splits: a tie that the
  smallest difference tips.

None of it is the page's to change.

Tool in ~/Downloads/icrp-dc/icrpcd/chain: knife.mjs.

## 227Th: the liver and kidneys on the first day, not found (2026-11-29)

After 227Th swallowed the liver got 1.10-1.15 of the database's dose on
the first day and 1.007-1.017 in all, the kidneys 0.88-0.95 on the first
day and 0.955-0.983 in all (0.955 at 1 year: the largest gap left that no
documented difference covers), the muscle 1.00-1.01. The first day split
by member and region (u230/parts60t.mjs, T=1, the adult): the liver 22 %
from 211Bi in it, 14 % 215Po, 13 % 219Rn, 11 % 223Ra, 8 % 227Th, and 11 %
from 219Rn in the rest of the body, by the liver's share of radon's Other
(2.8 %: thorium's model names the liver, radon's does not carry radon
there); the kidneys 32 % from 227Th in them, 31 % 211Bi, 9 % and 8 % from
219Rn's and 223Ra's Other by the kidneys' shares.

219Rn (4 s) and 215Po (1.8 ms) decay where they are formed, in 223Ra's
Other, and radium's model names the liver: radium's Other has no share of
it. Their Other shared out as 223Ra's (a copy of the engine, RNSHARE: a
member of under so many seconds takes the explicit regions of the member
that formed it) puts 227Th within 1 %: the liver 0.995-1.007 on the first
day, the kidneys 1.000-1.010. But over the whole database (r60-rn60.json
against r60-cs.json) 107 case-ages went further and 33 nearer: 224Ra (its
worst tissue, gonads and spleen aside, 1.4 -> 4.1 %), 232U (1.8 -> 4.4 %),
228Ra, 223Ra, 228Th and 232Th, where 220Rn (56 s) and the poloniums of under
a second are those members. Under 10 seconds (220Rn out) 131 further and
48 nearer, under 1 second 145 and 36: the same chains. Radon's listed
tissues (gasRegions) as its own regions, so that its Other has no share
of them: 121 further and 29 nearer, 227Th among the further, which is the
share by mass that the gonads after 226Ra showed (above).

So 227Th is of the family of the section "Gonads and spleen where progeny
give the dose": progeny in the rest of the body, with Publication 71's two
procedures, where no variant fits every chain. Not followed up further.

Tools in ~/Downloads/icrp-dc/icrpcd/chain: parts60t.mjs (the split to a
time T); the engine copy eng-rn (RNSHARE, RNLIST) is this session's only.

## A member that makes a thousandth of the transformations, in chains with shared kinetics (2026-11-29)

After 119mIn swallowed the red marrow got 0.981 of the database's dose at
3 months, 0.987 at 1 year, 0.994 for the adult, the gap growing from the
first month to the fifth year; after Types M and F 0.992-0.998. The page's
chain was 119mIn and 119In: 119mIn (18 min) makes 119In (2.4 min) in 2.5 %
of its transformations, and 119In makes 119mSn (293 d) in 10.9 % of its,
so 119mSn is made in 0.27 % of the parent's transformations and carries
0.022 % of the chain's energy over 50 (or 100) years, below the thousandth
that cuts a chain. Indium's model keeps it in the red marrow (30 % of what
leaves blood, for good), where its electrons give the marrow its dose over
the years. With 119mSn in the chain (LAST=3) every tissue after 119mIn is
within 0.2 % at every age and by every route, the red marrow within 0.06 %
at every time.

Members that the page left out and that make a thousandth of their chain's
transformations over 50 years (u230/transcan.mjs): in chains with shared
kinetics 119mSn after 119mIn; 117mSn after 117mCd and 117mIn; 93Mo and
93mNb after 93mMo, 93Tc and 93mTc; 237Pu after 241Cm; 239Np after 247Cm and
247Bk; 241Pu after 249Cf. In chains with independent kinetics 207Tl after
223Ra, 227Th and 227Ra (a sixth of the transformations), 209Tl and 209Pb
after 225Ra and 229Th, 209Pb after 233U, 234Pa after 238U, 131mXe after
131Sb and 131mTe -- and the database is known not to have 207Tl after 223Ra
and 227Th (section "Where a chain ends" above): the transformations do not
count there.

With the transformations counted in the chains with shared kinetics (a copy
of the engine, TRANS; then chain.js's measure 'any' in the page), over the
whole database (r60-any.json against r60-cs.json) only those ten chains
changed, and 52 case-ages moved by more than 0.2 %: 49 nearer, none
further. Worst tissue before -> after:

| | before | after |
| --- | --- | --- |
| 119mIn | 0.9812 (red marrow, 3 months) | 1.0018 (the 15-year-old's small intestine) |
| 117mCd | 0.9971 (kidneys) | 1.0020 (the 5-year-old's small intestine) |
| 247Bk | 0.9969 (brain) | 1.0017 |
| 117mIn | 0.9960 (bone surface) | 0.9972 |

The others move by less (93mMo, 93Tc and 93mTc keep the 5-year-old's small
intestine, the table from before Oak Ridge's correction; 241Cm the early
stop).

**In the page**: chain.js significantMembers' measure 'any', 'either' and
the transformations too, which model60.js takes for the chains with shared
kinetics in ICRP 72's reading ('either' stays the ICRP 103 system's
carriedMembers); DCAL's reading keeps its chains. Help: the item on where a
chain ends. Test: after 119mIn swallowed at 3 months and by the adult the
red marrow at every time within 0.1 %, its chain 119mIn, 119In, 119mSn (by
DCAL's reading without 119mSn).

Tool in ~/Downloads/icrp-dc/icrpcd/chain: transcan.mjs.

## 258Md's radiations in the database, not followed (2026-11-29)

The last gap over 1 % that nothing documented covered: after 258Md
swallowed the uterus got 1.02-1.04 of the database's dose from the age of
1 year (from the first day on), the bladder 1.02, while the brain, thyroid,
breast and lung got 0.986-0.991, the liver, red marrow and bone surface
0.99, the walls of the alimentary tract 0.981; after Type M the walls 0.982,
the bladder 0.988. Mendelevium's model is fermium's and einsteinium's
(Md.DEF, Fm.DEF and Es.DEF have the same rates), whose tissues agree, and
the first day, before any daughter counts, has it: 258Md's radiations. The
page's are Publication 38's record in DCAL's ICRP38.RAD line for line
(alphas of 7.21136 MeV, 72 %, and 7.28510 MeV, 28 %; L X-rays; a 75 keV
gamma ray in 0.743 %; conversion and Auger electrons). An alpha emitter in
blood, as 258Md is on the first day, gives every soft tissue the same dose
on this page, and the database's do not: the uterus, ovaries and bladder,
which get photons from the alimentary tract's and bladder's contents,
have less than the brain.

On a copy of the radiations in memory (u230/mdvar.mjs) and of the engine
(eng-md; the adult swallowing unless said):

| variant | worst tissue, the alimentary tract's walls aside | the walls |
| --- | --- | --- |
| Publication 38's (the page) | uterus 1.037 (brain 0.989) | 0.981 |
| alpha x 258/254 = 1.015758 | uterus 1.047 (brain 1.000) | 0.996 |
| photons x 0.5, x 0 | ovaries 0.85, 0.67 on the first day | |
| alpha x 1.015758, no 75 keV gamma | uterus 1.002; Type M: ET 1.057 on the first day, lungs 1.02-1.025 | 0.996 |
| recoil counted twice, no 75 keV gamma | bone surface 0.991-0.994 | 0.98 |
| alpha x 1.015758 outside the airways, no 75 keV gamma | within 0.3 % at every age, swallowed and Type M | 0.995-0.997 |

The factor is fixed to 1e-4 by the tissues that only blood irradiates
(brain and thyroid 1.0001 with it), and it is A/(A - 4): the alpha's energy
as the decay energy that it shares with the recoiling 254Es (7.346 MeV),
with the recoil then added again; the airways' absorbed fractions, which
depend on the alpha's energy (ET 5.7 % up for 1.6 % of energy), are those
of Publication 38's lines. No photon factor alone fits (the kidneys want
half, the ovaries nine tenths); without the 75 keV line, the most
penetrating of 258Md's photons, the organs near the contents fall into
line. The database's radiations for 258Md are not Publication 38's, as
four of its half-lives and one branch are not; the page keeps Publication
38's (Help, the second difference "left on purpose") and test-engine.mjs
pins the gaps (the adult swallowing: the uterus 1.0371, the brain 0.9886,
the stomach wall 0.9812).

Tools in ~/Downloads/icrp-dc/icrpcd/chain: mdvar.mjs (MDA, MDP, MDE, MD75,
MDLX; SUMMARY); the engine copy eng-md (MDREC, MDSYS) is this session's only.

## The red marrow at 3 months: a small excess for bone-surface seekers, not found (2026-11-29)

With every gap over 1 % accounted for (above), the case-ages whose worst
tissue is 0.2-1 % off fall in clusters by tissue and age; the largest with
one sign was the red marrow at 3 months, 242 case-ages above 1.002 (r60-any.json).
Its large values are the early stop, the natural series' chains and 193mIr.
What is left is small and alike for every nuclide on the bone surfaces --
barium, the lanthanides, hafnium, fluorine, actinium, the heavy actinides;
alpha emitters as beta emitters, short-lived ones (18F, 139Ba) as
long-lived:

| intake at | red marrow | bone surface |
| --- | --- | --- |
| 3 months | 1.0020-1.0026 | 0.9986-0.9996 |
| 1 year | 1.0007-1.0011 | |
| 5 years | 1.0012-1.0016 | |
| adult | 1.0005-1.0009 | |

while the nuclides spread through the whole body have the red marrow exact
(at 3 months the median of all 2,529 cases is 1.0001): it is in what the
bone surfaces give the marrow and themselves. Not the masses: DCAL's
REGMASS files have the page's, from Cristy and Eckerman (the red marrow 47,
150, 320, 610, 1050 and 1500 g, the bone surface 15, 26, 37, 68 and 120 g);
not the weights of the phantoms between the reference ages, by which the
whole-body emitters are exact at 3 months, and the offset is there at the
reference ages too; not the energy, alpha and beta being alike. The bone
absorbed fractions are SEECAL's own, written into the program and not into
DCAL's ELALPHAF files, and those of the calculation behind the database
are not to be read anywhere at hand. At 0.1-0.25 % this is as far as the
doses go; not followed up further.

## Radon and thoron at home: thoron's accumulation mode, the breathing at home, the lung air and lead's fA (2026-11-29)

The Radon at home tab against Publication 158 (local/radon.json): thoron
progeny 2-4.5 % above Table 32.8 at every age, its accumulation mode 3-11 %
above Table C.8, the radon progeny 0.8 % above Table 32.7 at 3 months and
0.6 % below at 1 and 5 years, the gas per exposure 2 % (radon) and 3 %
(thoron) low at 3 months. Of the 198 values that Tables 32.7, 32.8, C.7, C.8
and C.9 print the page rounded to 147. Four details of the calculation,
each stated by the publications, and it rounds to 191:

| | before | after |
| --- | --- | --- |
| Table 32.7 (radon) | 29 of 42 | 39 of 42 |
| Table 32.8 (thoron) | 5 of 18 | 18 of 18 |
| Table C.7 (the gases) | 21 of 24 | 24 of 24 |
| Table C.8 (each nuclide and mode) | 62 of 78 | 78 of 78 |
| Table C.9 (radon by mode) | 30 of 36 | 32 of 36 |

- **Thoron progeny's accumulation mode, σg 1.8.** Table 32.2 gives it
  σg 1.8, and Table C.1 has one 200 nm row, radon progeny's (σg 2.0); the
  page took that. dose_coefficients/scripts/lib/hrtm-deposition.mjs is the deposition model
  of Publication 66 (Chapter 5 and Annex D, the errata of Publication 71 and
  Supporting Guidance 3, the nasal deposit split 65 : 35 of Publication 130;
  the tools/hrtm/dep.mjs of the notes of 2026-11-27, nose breathing only).
  With Table 32.2's particles -- grown by hgf 1.75 on entering the nose,
  with unit density and shape factor, so the aerodynamic and thermodynamic
  diameters are one; the unattached 1 nm with σg 1.3 -- and the hours at
  home of Table 2.2, volume-weighted, it reproduces Table C.1 to 0.40 % rms
  (120 values; the 200 nm rows within 1.1 %, all within 1.9 %): the 200 nm
  row is σg 2.0's (σg 1.8 would put ET 11-15 % below it). With the tidal
  volume as B/f and the flow as 2B, 0.36 %; the ratio below is the same
  to 0.02 % either way, and the page keeps Table 15's values. The ratio of
  σg 1.8's deposition to σg 2.0's: ET 0.85-0.89, BB 0.91-0.95, bb
  0.94-0.96, AI 0.93-0.95. gen-dose-icrp103.mjs writes Table C.1's 200 nm
  row times that ratio (four figures) as the deposition "200:1.8" into
  radon.json, and the mode names its row (aerosol.thoron.modes[1].deposition).
  Alone, this takes Table 32.8 from 1.019-1.045 to 0.984-1.000 and the
  accumulation rows of Table C.8 from +3-11 % to -2.6-+3.6 %.
- **The breathing rate at home.** Table 32.3 prints the mean breathing
  rates to two figures; Table 2.1's ventilation rates over the hours at home
  of Table 2.2 (asleep, and awake as its notes divide it) are 0.11917,
  0.19123, 0.32222, 0.56037, 0.63000 and 0.77968 m3 h-1 (radon.js
  homeBreathing; radon.json home). With them the radon progeny per mJ h m-3
  are Table 32.7's three figures at every age (3 months 3.27 -> 3.24, 1 year
  3.79 -> 3.81, 5 years 3.65 -> 3.67). By Table 32.3's rounded fractions of
  time instead (0.1190, 0.1923, 0.3214, 0.5635, 0.6342, 0.7785) 10 and 15
  years would be 4.31 and 3.70 for 4.29 and 3.68.
- **The volume of lung air.** Table C.3's note: the adult's value scaled to
  the other ages by the functional residual capacity of Publication 66.
  Publication 137 para 639 gives the adult male's, 3.858 L; with Table 15's
  capacities (148, 244, 767, 1484, 2677 and 2325, 3301 and 2681 mL) the
  volumes are 0.1730, 0.2852, 0.8964, 1.7344, 3.1287 and 2.7173, 3.858 and
  3.1334 L, which Table C.3 prints as 0.17, 0.29, 0.90, 1.7, 3.1 and 2.7,
  3.9 and 3.1 (radon.js lungAirVolumes). The gas per exposure: radon at 3
  months 0.980 -> 0.997, thoron at 3 months 0.969 -> 0.986 and at 10 years
  0.980 -> 1.000; all twelve round to Table C.7.
- **Lead's fA.** What is cleared from the airways to the alimentary tract is
  absorbed with Table 32.1's fA, 0.6, 0.3 and for adults 0.2, not fr x fA
  (0.06 ... 0.02): Publication 137 para 414, lead's ss of 1.7 d-1 being so
  high that all of it counts as soluble; Publication 158 para 506, "the
  default age-dependent fA values given in Table 32.1 are applied". The page
  passed fA: null and the engine took fr x fA. It matters for 212Pb (10.6 h),
  most for the unattached clusters, 85 % of which deposit in ET and are
  swallowed: Table C.8's 212Pb unattached 0.941, 0.966, 0.981, 0.985, 0.992,
  0.987 -> 0.995, 0.986, 0.996, 0.995, 1.000, 0.992; Table 32.8 0.981-1.000
  -> 0.995-1.005, all six at its two figures. 214Pb (27 min) moves by less
  than 0.1 %. The table's note that bismuth formed from lead takes its own
  fA, "as if the rule were applied with fr = 1 for lead", is followed too
  (model103.js: a form's absorption may give progenyFr by element); it moves
  nothing by as much as 0.1 %.

Left: Table 32.7's progeny per Bq h m-3 at 3 months, 1 year and for adults
(7.21, 8.47 and 9.31 for 7.20, 8.46 and 9.32; the page's three figures per
mJ h m-3 at the edge of the table's rounding, 0.1-0.2 %), and four of
Table C.9's two-figure values, 0.6-1.5 % off. test-engine.mjs: without
outside data, the breathing rates and volumes round to Tables 32.3 and C.3,
the deposition model reproduces Table C.1 (rms under 0.5 %) and thoron's row
is its ratio times the 200 nm row, and four results are pinned; with
local/radon.json, the radon progeny at Table 32.7's three figures, every
value of Tables 32.8, C.7 and C.8 at its figures, and 191 of the 198 in all
(the others within 1.6 %), as Help says. test-ui.py: thoron's adult at
86 nSv per Bq h m-3 of EEC, the breathing rates shown 0.119 ... 0.780.

Tools in ~/Downloads/icrp-dc/icrpcd/radon: radonnow.mjs (every table, age
by age), rounds.mjs (the printed values rounded to, by table), all3.mjs
(the rules one by one), c1.mjs and th18.mjs (Table C.1 by the model, the
σg 1.8 row), extnow.mjs (external exposure against FGR 15 and 12 in bands
of 0.1-1 %).

## 228Ra: the parent's pools foreign to radium formed through thorium (2026-11-29)

The annex and the OIR Data Viewer asked the same for adults: after 228Ra the
tissues of the rest of the body (muscle, brain, bladder and gut walls,
thyroid) 0.38 % below the page, the named organs exact; the annex 0.27 % at
5 years and 0.13 % at 1 year, nothing at 3 months, 10 and 15 years (read
before as radium's uptake into ST0 "clipped").

Rule switches on the radium set, each run at the six ages (runsw.mjs and
switches*.mjs in the tools below): only those acting on radium's slow soft
tissue ST2 move the rest of the body alone. 228Ra stays in ST2 for years;
the actinium formed there is in a pool of its own (to blood at 1.39 d-1),
the thorium formed from it too (0.462 d-1), and the 224Ra formed from that
thorium the page put into radium's own ST2: the place was radium's, and an
isotope of the parent's element took the parent's pools as its own when it
was formed through other members. There it stays (0.00038 d-1) and decays
in the rest of the body. Formed as in another element's soft tissue it goes
to blood at 6.98 d-1 (Publication 137 para 716): the adult's muscle 0.43 %
and the 5-year-old's 0.29 % lower, and in the viewer 228Ra's rms over the
organs 0.285 -> 0.037 %.

The rule: OPTIONS103.sameElement 'progeny' made the parent's soft-tissue
pools foreign to the ground state formed from an isomer taken in, formed
there directly; now also to an isotope of the parent's element formed there
through other members (model103.js placeSpec: the condition that it is
formed from the parent itself is gone). Publication 137's three rates,
actinium 1.386, thorium 0.462 and radium 6.98 d-1, are each the element's
ST0 to blood, and "into the element's own ST0" was tried too: the same 224Ra,
but the decays count as that member's own rest of the body, and 225Ra
(225Ac formed in radium's soft tissue) comes out 0.5-3 % off. Not that.

| | before | after |
| --- | --- | --- |
| annex, organ doses more than 0.2 % off | 589 | 358 |
| annex, more than 0.1 % off | 1,868 | 1,690 |
| annex 228Ra, more than 0.2 % / 0.1 % off | 234 / 388 | 3 / 210 |
| annex 228Ra, rms | 0.121 % | 0.071 % |
| viewer 228Ra, rms / e | 0.285 / 0.029 % | 0.037 / 0.006 % |
| viewer 214Pb (210Pb through Bi and Po), rms | 0.008 % | 0.001 % |
| viewer 244Pu (240Pu through U and Np), rms | 0.014 % | 0.004 % |

Over the whole annex nothing else moves beyond the fourth figure (214Pb,
214Bi, 227Ra) and no effective dose moves; in the viewer 14 of 572 nuclides
move, the others at the third decimal (232Th's largest organ value 0.044 ->
0.052 %).

Left of 228Ra: the rest of the body 0.09, 0.11, 0.03, 0.19, 0.09 and 0.05 %
above the page (annex over page) at the six ages, the kidneys, liver and
spleen 0.05-0.17 % below. That is the signature of 224Ra's own open gap:
taken in, the rest of the body 0.12-0.27 % above, the kidneys 0.09-0.19 %
below, straight in radium's share of soft tissue u (the muscle about 0.345 -
0.225 u %, u = 0.33, 0.73, 0.80, 0.59, 0.35 and 1 of the adult's), and
224Ra's chain gives three quarters of 228Ra's dose. The "clipped" shape was
the two, of opposite signs, cancelling at 3 months, 10 and 15 years. Radon
formed in the body passing from blood into soft tissue (a test, not Publication
137 para 711) gives 224Ra's rest of the body but the kidneys up, not down.
(Publication 158 Table 33.2 prints "Cort bone surf to Exch trab bone vol";
226Ra exact at every age shows the calculation has the cortical volume.)

Tests (test-engine.mjs): 224Ra formed from thorium where 228Ra's ST2 was is
not in radium's ST2 and goes to blood at 6.98 d-1; with local/inmop.json,
the muscle, brain, thyroid and bladder wall of adults and 5-year-olds after
228Ra within 0.06 % by injection and swallowed.

Tools in ~/Downloads/icrp-dc/icrpcd/ra228: now.mjs (one case against the
annex, organ by organ), scan.mjs (several nuclides, a few organs), members.mjs
(the dose by chain member), flows.mjs (an assembled system's transfers by
age), runsw.mjs with switches.mjs, switches2.mjs and switches3.mjs, viewer.mjs,
fine.mjs (two annex runs in bands of 0.1 and 0.2 %).

## 224Ra: the rest of the body against the kidneys, not found (2026-11-29)

After 228Ra (the section before), the largest group left in the annex is
224Ra's: 592 organ doses more than 0.1 % off, 89 more than 0.2 %, at most
0.33 %. The annex over the page, male, by injection, in per cent:

| | 3 months | 1 year | 5 years | 10 years | 15 years | adult |
| --- | --- | --- | --- | --- | --- | --- |
| muscle | 0.27 | 0.17 | 0.18 | 0.19 | 0.27 | 0.12 |
| brain | 0.21 | 0.14 | 0.13 | 0.14 | 0.20 | 0.10 |
| kidneys | -0.19 | -0.12 | -0.11 | -0.15 | -0.17 | -0.09 |
| liver | -0.06 | -0.04 | -0.02 | -0.07 | -0.06 | -0.03 |
| spleen | -0.08 | -0.09 | -0.11 | -0.07 | -0.07 | -0.10 |
| lungs | -0.04 | -0.06 | -0.09 | -0.04 | -0.04 | -0.06 |

The OIR Data Viewer asks the same for adults. The rest of the body and the
kidneys move together, the kidneys about -0.7 times the muscle at every age,
and both are straight in radium's share of soft tissue u (0.33, 0.73, 0.80,
0.59, 0.35 and 1 of the adult's): the muscle about 0.345 - 0.225 u, the
kidneys -0.24 + 0.15 u, larger the more radium goes to bone. The spleen and
the lungs are about -0.1 at every age. Across the body, the head and the
outer tissues (brain, salivary glands, oral mucosa, thymus, breast, bladder
wall) come out higher and the abdomen's organs (pancreas, adrenals, stomach
and gut walls, liver) slightly lower; bone surface and marrow exact.

Eighteen rule switches on the chain's progeny, each run at the six ages and
fitted by least squares to the ask (runsw2.mjs; sw224a.mjs, sw224b.mjs):
radon leaving bone surfaces or soft tissue ten times faster or slower; lead
formed on bone surfaces (through radon and polonium) as in a foreign tissue;
lead and bismuth formed where radium's soft tissue was in their own pools
(sameOther); lead, bismuth and thallium in a foreign soft tissue staying, or
lead leaving it ten times faster; polonium leaving it at once; bismuth formed
on lead's bone surface as foreign; bismuth formed in lead's red cells in its
fast blood, lead formed in polonium's plasma in its red cells, bismuth formed
in lead's plasma in its slow blood, thallium and polonium formed in
bismuth's slow blood in their fast blood. Fourteen move the doses by 1 to
300 %, ten to a thousand times the ask, and the other four (thallium staying,
polonium leaving at once, thallium and polonium formed in bismuth's slow
blood) by 0.05 % or less, in no way like it; the few with its signs (muscle up,
kidneys down: lead or bismuth in radium's soft-tissue places in their own
pools, bismuth staying in a foreign soft tissue) grow with radium's share of
soft tissue, the opposite of its shape in age, and those with its shape
(radon, lead or bismuth leaving bone surfaces) move every soft tissue the
same way. A test against Publication 137 para 711, radon formed in the body
passing from blood into soft tissue instead of being exhaled at once, gives
the rest of the body but the kidneys up, not down. Thoron breathed in has the
kidneys below the page too (-0.10 to -0.54 %), but not the rest of the
pattern.

So the difference is a small quantitative detail of the calculation behind
the annex, not a rule of the kind the page follows; not followed up further.
The rest of what 228Ra leaves (the section before) has the same signature.

Tools in ~/Downloads/icrp-dc/icrpcd/ra224: runsw2.mjs (the switch runner,
with an undo for module state), sw224a.mjs and sw224b.mjs, now2.mjs (one
case against the annex, gases too).

## The page's script in modules, and helpers written once (2026-12-09)

The page's script was ui.js, one module of about 3,000 lines, with picker.js
and batch.js, which took 26 of ui.js's functions and tables through an
object. It is now ui.js, which starts the page, and fifteen ui-*.js modules
in layers, each importing only from those under it; what a module needs of
one above it (a tab drawn, its part of the settings kept, its list of decay
data filled again, a release forgotten) goes through the parts that
ui-base.js keeps, and ui-base.js says which module does what. The engine's
helpers that were written several times are written once: interp.js (the
linear interpolation and the PCHIP of solve.js, see60.js, see103.js,
external.js and worker.js), tissues.js (the tissue weights and remainder
lists of dose60.js, dose103.js, external.js and the page, and the
commitment period), chain.js's elementOf, regions.js's regionKey
(worker.js's places, diagram.js's lanes, the Model tab's boxes) and the
compact form of the decay data (decay-format.js, which
dose_coefficients/scripts/lib/dose-decay.mjs now re-exports). What nothing called is gone
(atomic-relax.js's bindingEnergy, decay-store.js's folderInfo,
ensdf-decay.js's spinParity, body.js's line, progeny103.js's rAt), and so
are the fields of the worker's answers that the page never read. The
worker's describe message carries the cut-offs whose nuclides it is to
count (the settings' list, sent by the page); without them it counts none.

Checked against a copy of the engine and the worker as they were:

- compare-engines.mjs, six shards: 571 cases, 751,968 values, none
  differing;
- external.js over every nuclide, geometry and age of both systems:
  8,356,096 numbers, none differing;
- the worker's whole answer to the page (catalogue, describe, run and
  external exposure) for 214 cases of the ICRP 60 system and 432 of the
  ICRP 103 system, 18.0 million numbers: 324 differ, each in both the
  describe and the run answers, all of them rates of the alimentary tract
  and bladder that the Model tab draws after the systemic model
  (models[].onward[].rates), by at most 7.2e-16 of their value. The shared
  interpolation returns a table's own value at one of its ages, as the
  solver's always did; the worker's own had gone there along the line from
  the age before;
- dose_coefficients/scripts/gen-dose-icrp60.mjs and gen-dose-icrp103.mjs (with DCAL's DAT
  folder, the corrigenda's ICRP-07 files and ICRP 155's SAFs) write
  dose_coefficients/data/icrp60, and icrp103's decay and saf folders, byte for
  byte as committed, before the compact form moved and after it.
  gen-dose-ensdf.mjs writes the same before and after. The site's 260901
  had been made with Node 20 (2026-10-06), and Node 26's differed from it
  in 83 nuclides of 41 elements by the round-off of two JavaScript engines
  (above: a line's sixth figure, the order of two lines of the same
  energy); it is Node 26's now, which the steps above make byte for byte,
  and test-decay-data.mjs, test-external.mjs and test-ui.py print the same
  numbers with it.

The suites pass as before: test-engine.mjs 387 of 387, test-ui.py 171 of
171, test-external.mjs 42 of 42, test-decay-data.mjs 23, test-ensdf.mjs 10,
test-buckets.mjs 7 of 7 quick and in full. The browser test's check that
hovering a box shows its label at once failed in one of four runs and in
none of 25 hovers repeated alone: the tooltip waits 80 ms, and any scroll
hides it.

## What stands around a coefficient, and how it was checked (2026-12-23)

The page gave coefficients with their tables and charts. It now also takes
the next steps with them:

- **Coefficients**: what e is made of, by tissue, member of the chain, source
  region or, for external exposure, radiation; the dose of an intake of so
  many becquerels, the intake for a dose, and the dose of a stay in a field;
- **Retention**: half-times, the activity in the body, in the lungs and in a
  day's urine or faeces at a time, and the intake and the dose that a
  measurement means;
- **Decay chain** and **Model**: each member's share of the dose, the source
  regions in words, and the drawing saved as SVG or PNG;
- **Compare**: calculations side by side with their ratios, across systems,
  forms, routes, aerosol sizes and decay data;
- **Batch**: rows found and put in order, each name a link to the row's own
  calculation;
- on every tab, tables saved as an Excel workbook or a CSV file, copied or
  printed; an address for a result with its ages and settings; keys; and the
  Help's contents and search.

The rules with no page in them are modules of their own, tested in Node:
`numbers.js`, `link.js`, `forms.js`, `retention.js`, `region-names.js` and
`help-find.js`. `ui-base.js` lists the rest.

### The engines are as they were

No coefficient has changed. The worker gives two things more with its
answers: the part of e that each member gives from each place
(`transformations[].E`), and the fraction of each ingested form that is
absorbed (`ingestion[].fA`). Eleven inhaled forms that were listed as
"Type S: —", with nothing after the type, are listed by the type alone.

The worker as committed and as it is now were asked the same 284 questions,
in both systems and by every route: 3,751,079 values, none differing. The
parts of e add up to e within 4.0e-13 of its value in all of 145 results.
The suites pass as before: test-engine.mjs 387 of 387, test-external.mjs 42
of 42, test-decay-data.mjs 23, test-ensdf.mjs 10, test-buckets.mjs 7 of 7
quick, test-ui.py 171 of 171.

### Between the output times

A calculation gives its curves at ten times to a decade, and the Retention
tab has to say what a curve is at any time. `retention.js` reads it off a
cubic through the four nearest points, in the logarithms of time and value.
Against the 262 times of the OIR Data Viewer (`local/oir.json`: twelve
nuclides injected, whole body, a day's urine and a day's faeces), of 7,067
values

| within | share of the values |
| --- | --- |
| 0.1 % | 90.4 % |
| 0.5 % | 98.1 % |
| 1 % | 99.3 % |

and the largest difference is 2.7 %, carbon-14 in faeces at 56 d. The
differences hold both the reading between the times and the two programs'
calculations.

### The nearest form in the other system

No publication says which form of one system answers to which of the other.
Compare chooses by rules of this page's own (`forms.js`, and in the Help):
inhaled, the form of the same type, or a gas for a gas; ingested, the one of
the same kind where both systems tell kinds apart, and else the one of which
an adult absorbs the most nearly equal fraction. test-forms.mjs holds the
rules to pairs written out by hand and runs them over every form of every
radionuclide that both systems have.

### The browser test

test-ui-aids.py has 396 checks in eighteen parts, each in a tab of its own,
three at a time (`DC_AT_ONCE`), in one to three minutes.
It has four pauses of a fixed length: three wait for something that must *not*
happen, and one is the time between a finger lifted and its click. Everything
else waits for what should be there, for at most `DC_WAIT` seconds (60);
`DC_SLOW=4` slows the page's own thread fourfold, to find what holds only on a
fast one. What the page saves is read back, and the numbers in it are worked
out again from other tables of the same page.

It compares strictly: in Python `1 == True`, and a check that wanted `True`
and got a count of one had passed for that reason.

### In Safari's engine

test-webkit.py puts the same questions to the page in a WKWebView, 407 checks
in twenty parts. Its program gives the window real events, so that what gets
the keyboard, and what a page may do only from a press, is the engine's own
answer. Five things that only it could show, all of them put right:

- **Scroll bars that take room**, which a Mac has with a mouse: the row of
  routes was cut at "External", and a chart was as much wider than its place
  as the bar.
- **What follows a wide table lay over the table's scroll bar**, or as far
  below it when the bar had gone, until the next layout. That came with the
  first press, which moved what was pressed away from under it: the press was
  lost, in five of nine tries. The engine counts such a bar into the height
  of what is round it one layout late. The page now has that layout at once
  (`settle()` in `ui-base.js`), and nine tries of nine arrive.
- **A menu's button** had not the keyboard after a press, so the arrows did
  nothing.
- **Colours on their way**: a page put in the light theme for the paper was
  printed while its colours were still fading from the dark one.
- **A chart's values stayed** where the mouse left the chart within a tenth of
  a second of a press on it. Plotly lays a cover over the window while a chart
  is pressed, and the engine never tells it that the mouse has gone. The page
  now looks for itself whether the pointer is still over the chart.

Not everything can be asked there. A list is not pressed but set, because its
menu is the system's and would open on somebody's screen; and the paper is
not turned, which is Chrome's part.

### By a finger

Much of what the page says it says to a pointer that rests on something: the
tips, a box or an arrow of the drawing and its row of the table, a part of the
body, a chart's values at a time. A finger does not rest, so on a phone or a
tablet none of it could be read. A tap says it now, and a tap beside it puts it
away (`ui-touch.js`; the parts phone, touch and tablet). Chrome is given real
touches. Safari's engine has none on a Mac, and is sent the events a finger
would have sent.

Safari itself was tried on a simulated iPhone 17e and iPad (A16), iOS 27.3,
with the phone's own keyboard and a finger's own gestures, by a program that is
not kept here. It showed what neither of the others could:

- the fields for numbers brought up the letters, because they take text so that
  a comma is read. They ask for digits now (`inputmode="decimal"`), and `0,02`
  typed on that keyboard is read as it should be;
- the edge of the settings did not follow a finger, whose drag is taken for
  scrolling unless what it drags says otherwise (`touch-action: none`).

And two ways in which the browsers differ: Chrome gives a touch to the nearest
thing that can be used, Safari to what is under it; and a page scrolled under a
finger puts its values away by itself, so that a check of that kind passes for
the wrong reason when something else has scrolled.

### What is drawn anew while it is being used

A press does what it is for only if what it began on is there when it ends, and
the keyboard is on a control only as long as that control is there. The page
draws its tabs anew as results come and settings change, and lost both:

- **Calculate on the notice "Not for the current settings"** did nothing at the
  first press when a radionuclide had just been typed: the press begins with
  leaving the field, and the field's change drew the notice anew under it. So
  it was on Coefficients, Retention and Risk, and in the page as published. The
  notice is drawn now when it says something else, and not whenever the
  settings are read. Where settings were changed during a calculation, its
  button stayed dead when that had ended.
- **The arrow keys** went one step along the Batch's systems or routes and no
  further, and a result ticked there lost the keyboard, as did the list of ages
  on Risk and the controls of Compare as results came.
- **A cross in Compare** pressed as a result came removed nothing.
- **Two lines of the settings came late**, the radionuclide's and the model's.
  In a narrow window all else is under them, and they moved it by 47 px while
  the page started: a press on the row of tabs went down on its button and came
  up on the settings. Their room is there from the start now.

Two rules in `ui-base.js` answer for the first three, in every tab. `redraw()`
puts the keyboard on the control that is, in what is new, the one that had it,
wherever its row has gone, without scrolling to it, and leaves a table as far
to the side. `afterPress()` lets results wait until a press is over. That end
is not always told: a finger's click comes some time after the finger is
lifted, and nothing comes after a press that opens a menu or a list, or that
turns into scrolling. The part `redrawn` holds results back and lets them go
one by one, so that each comes in the middle of what it is to disturb.

### On paper

A tab is laid out for the paper when the browser says it will print, and the
checks look at it then. The PDFs of both engines were looked at too, from the
dark theme, and showed what no check had asked:

- the charts kept the screen's width, so that Chrome made the whole page
  smaller to fit them. A chart is now told its width each time it is drawn;
- the lists' values were in another face, and larger than the words beside
  them: paper is narrower than a telephone on its side, and the rules that
  keep a telephone from zooming held there too;
- in a table made smaller to fit, Safari left the type at 9 px and made only
  what is round it smaller. Such a table is set in smaller type first;
- a table much wider than the paper goes on its long side. A page can ask
  Chrome for that; in Safari it is chosen in the settings for printing.

### Who hears the page

A program that reads a page aloud goes by names, and by the headings of
columns and rows. The tables had no names and their rows no headings, Risk's
list of ages had no name, and a chart was a hundred loose numbers and words.
Now every table is called after what is in it. The cells that say *which* row
it is are its headings (`rowHead()` in `ui-base.js`): where from and where to
for a transfer, radionuclide, form and size in the batch, all that differs in
Compare. A chart is one picture, called what its title says, with nothing told
of its insides. And the small arrows that the stylesheet draws, on a menu's
button, before a section and after the heading a table is ordered by, have no
words.

The part `heard` asks Chrome's accessibility tree, on every tab and with every
kind of table and chart there is: is anything without a name, has a row no
heading, are two tables beside each other called the same? What Safari tells
was read on the simulated iPhone, and that is where the arrows were found: a
button was called "Save or copy ▾", and is "Save or copy" now.

None of this is to be seen. 250 pictures, of every tab in the states where its
tables look different, in a wide window, on a phone and on paper, light and
dark, were the same to the pixel before and after; and `heard` holds each
row's heading to the look of the cells beside it.

### Faults planted

Whether a check can fail is seen only by letting it. 513 faults were planted
one at a time, each a copy of one file with one expression changed, served
in that file's place:

| planted in | faults | caught at once | caught after a check was added or sharpened | never seen |
| --- | --- | --- | --- | --- |
| the rules (the five Node tests) | 79 | 75 | 4 | 0 |
| the page (test-ui-aids.py) | 391 | 281 | 109 | 1 |
| what Safari and paper asked for, and the fields of Radon at home (test-webkit.py) | 43 | 38 | 5 | 0 |

The one never seen changes nothing that shows: the (i) panel scrolls to the
Help's heading itself, whether the page has done so or not. Three more showed
nothing because the code they changed did nothing, and it is gone: an option
of the workbooks, the size given to a drawing that has it already, and how far
from the pointer a chart's line may be.

A fault run on a busy machine needs its own suspicion: with a short wait some
faults were "caught" only because the page had not loaded in time. Such a run
is made again with a longer one, and three copies without a fault ran among the
others and had to pass. A quick machine shows what a busy one hides: a check
of the row of tabs passed with its fault in place, because the scroll of the
step before had the row measured, and one of the print failed without any,
because the test's own change of theme was still fading. Each now waits for
the step before it to be over. And a fault has to be a script still: one that had
become a syntax error when the line beside it changed was "caught" because
no page came at all. One of Safari's, the layout asked for when the
Coefficients tab is opened, is a matter of timing and was seen in four runs
of five.

### Found on the way and put right

- **Radon at home, commas**: `0,2` for the unattached fraction was taken for
  2, and so for the most there can be, 1; `1,5e2` for 1500. A browser's
  number field drops a comma it does not expect. The fields now take text
  and read it as the rest of the page does.
- **Radon at home, Reference values** left the hours as they were. The three
  fractions stayed empty until the doses were there, and what had been typed
  meanwhile was then written over. They are filled at once now, and what is
  typed stays with its gas, whichever decay data are chosen.
- **A link followed while a calculation ran** started a second beside the
  first, and the page kept whichever ended last. The first now gives way.
- **The Model tab for external exposure**: the chart lay over the top of the
  table under it, and kept its width when the settings were dragged wider.
- **On a phone** the charts' buttons lay over their titles.
- **The edge of the settings** jumped to the pointer when it was taken hold of,
  also by the mouse's other button, and there was no way back to its own width
  (a double click now, or Enter). A width kept from a large window filled a
  small one.
- **A chart on a linear axis** gave its values only close to a time that had
  been calculated, and most of it lies far from any.
- **test-ui.py** cleared the last run's settings from a page that could still
  be starting, which then saved them again: on a busy Mac the next page now
  and then began with them, and a check failed for it. They are cleared
  before the page's scripts run.

### Not tried

Firefox; Safari itself on a Mac, its engine aside; a real phone or tablet, the
simulated ones aside; a screen reader; and a printer (what is printed was
looked at as PDF).
