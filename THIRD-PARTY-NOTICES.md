# Third-party notices

kvotab.se is written and published by Kvot AB under the MIT licence (see
[LICENSE](LICENSE)). It ships, links to, or is built from the following work by
others. Each item keeps its own licence.

## Libraries served from this site (`vendors/`, `resources/js/` and the tools' folders)

| Library | Licence | Notice |
|---|---|---|
| [Plotly.js](https://github.com/plotly/plotly.js) 2.27.0 | MIT | header in `vendors/js/plotly-2.27.0.min.js` |
| [Cytoscape.js](https://js.cytoscape.org/) | MIT | header in `vendors/js/cytoscape.umd.js` |
| [jsTree](https://www.jstree.com/) | MIT | header in `vendors/js/jstree.min.js`; theme in `vendors/css/jstree/` |
| [SheetJS Community Edition](https://sheetjs.com/) (`xlsx`) 0.20.3 | Apache-2.0 | `vendors/js/LICENSE-xlsx.txt`; header in `vendors/js/xlsx-0.20.3.full.min.js` |
| [JSZip](https://stuk.github.io/jszip/) 3.10.1, its `dist/jszip.min.js` unmodified, for `rtm.html` and `zoterify.html` | MIT or GPLv3; used under MIT | `vendors/js/LICENSE-jszip.txt`; header in `vendors/js/jszip-3.10.1.min.js` |
| [sql.js](https://github.com/sql-js/sql.js) 1.14.2, its `dist/sql-wasm.min.js` and `sql-wasm.wasm` unmodified, with [SQLite](https://sqlite.org/) in it, for `zoterify.html` and `skbref.html` | MIT; SQLite is in the public domain | `vendors/js/sql.js-1.14.2/LICENSE` |
| [smol-toml](https://github.com/squirrelchat/smol-toml) 1.9.0 | BSD-3-Clause | `vendors/js/smol-toml-1.9.0/LICENSE`; headers in its files |
| [FileSaver.js](https://github.com/eligrey/FileSaver.js) | MIT | `vendors/js/FileSaver.min.js` |
| [jsQR](https://github.com/cozmo/jsQR) 1.4.0, its `dist/jsQR.js` unmodified, for reading the phones' codes in `cyklar.html` and `premiar.html` where the browser has no `BarcodeDetector` | Apache-2.0 | `vendors/js/LICENSE-jsQR.txt` |
| [OrdinaryDiffEq.jl](https://github.com/SciML/OrdinaryDiffEq.jl) (ported to JavaScript, and from there to Python; and the coefficients of Verner's pairs in `pylab/py/plab/vernertab.py`) | MIT | `resources/js/ode/julia/LICENSE`, `kompartment/src/ode/julia/LICENSE`, `kompartment/python/kompartment/engine/solvers/julia/LICENSE`; header of `pylab/py/plab/vernertab.py` |
| [Krylov.jl](https://github.com/JuliaSmoothOptimizers/Krylov.jl) (its GMRES, ported to JavaScript and Python) | MPL-2.0 | headers in `resources/js/ode/julia/core/krylov.js` (and its copies in `kompartment/src/ode/julia/core/` and `resources/js/ode-julia.js`), `kompartment/python/kompartment/engine/solvers/julia/krylov.py` |
| [GlobalSensitivity.jl](https://github.com/SciML/GlobalSensitivity.jl) (ported to JavaScript, and from there to Python), with the parts of [KernelDensity.jl](https://github.com/JuliaStats/KernelDensity.jl), [Interpolations.jl](https://github.com/JuliaMath/Interpolations.jl) and [ComplexityMeasures.jl](https://github.com/JuliaDynamics/ComplexityMeasures.jl) its methods use; `smui/py/smui/sensitivity.py` ports measures from the JavaScript | MIT | `kompartment/src/domain/gsa.LICENSE`, `kompartment/python/kompartment/stats/gsa.LICENSE`, `smui/LICENSE` |
| [SALib](https://github.com/SALib/SALib) (methods ported to JavaScript: PAWN, discrepancy, the radial design, Morris's optimal trajectories, bootstrap intervals, interaction effects; and from there to Python) | MIT | `kompartment/src/domain/salib.LICENSE`, `kompartment/python/kompartment/stats/salib.LICENSE`, `smui/LICENSE` |
| [SciPy](https://scipy.org/)'s BDF solver and its initial step (`scipy/integrate/_ivp`), as the NDF method in `pylab/py/plab/odesolvers.py` | BSD-3-Clause | `pylab/LICENSE` |
| [JMPReader.jl](https://github.com/jaakkor2/JMPReader.jl) (ported to Python in `smui/py/smui/jmp.py`, to read JMP data tables in `smui.html`) | MIT | header of `smui/py/smui/jmp.py` |
| Coordinate conversions by Arnold Andreasson (`gausskruger.js`, `lat_lon_conv.js`, and the proj.html scripts grown from his: `proj.js`, `proj-map.js`, `proj-grids.js`) | MIT | headers in the files |
| Error-function coefficients in `resources/js/erf.js` | Boost Software License 1.0 (John Maddock) | header in the file |
| CALERF (`resources/js/erf.f`, `erf.js`; its coefficients also in `distributions/js/special.js`, and those of its first interval in `kompartment/src/parser/functions.js` and `kompartment/python/kompartment/stats/_normal.py`) | public domain (W. J. Cody, Netlib SPECFUN) | header in the file |
| Sobol direction numbers of Joe and Kuo (the first 16 dimensions of `new-joe-kuo-6.21201`, in `distributions/js/sampling.js`) | BSD-style (Frances Y. Kuo and Stephen Joe, 2008) | `distributions/js/sobol.LICENSE` |
| [IBM Plex](https://github.com/IBM/plex) Sans 1.1.0 and Mono 2.5.0, IBM's split WOFF2 files, unmodified (`vendors/font/ibm-plex-sans/`, `vendors/font/ibm-plex-mono/`); a report saved from `distributions.html` holds those it is set in, whole, and names their licence | SIL Open Font License 1.1 | `LICENSE.txt` in each folder |
| [PHREEQC](https://www.usgs.gov/software/phreeqc-version-3) (IPhreeqc 3.8.6-17100, by D.L. Parkhurst and C.A.J. Appelo, U.S. Geological Survey), compiled unchanged to WebAssembly by `scripts/build-phreeqc-wasm.sh`, with its database `phreeqc.dat`, for `rtm.html` (`vendors/phreeqc/`) | public domain (USGS user rights notice) | `vendors/phreeqc/NOTICE`; `vendors/phreeqc/README.md` names the original distribution and its checksum |
| Rawengulk Sans (no longer used by any page) | SIL Open Font License 1.1 | `vendors/font/SIL Open Font License.txt` |

## Libraries loaded from public CDNs

jQuery and jQuery UI (MIT), MathJax (Apache-2.0), Leaflet (BSD-2-Clause),
SortableJS (MIT), h5wasm (BSD-3-Clause), JSZip (MIT/GPLv3 dual), pdf.js
(Apache-2.0), sql.js (MIT, with SQLite, public domain) only for a copy of
`zoterify.html` or `skbref.html` opened from the disk, h5wasm-plugins (ISC;
the compression libraries it is built from keep their own licences) only when
an HDF5 file in `rb.html` or `smui.html` needs one of its decompressors, and
Pyodide (MPL-2.0) with the CPython (PSF), NumPy and SciPy (BSD-3-Clause)
builds it carries: always in `pylab.html` and `smui.html`, which load further
Python packages from it under their own licences, and in Kompartment only when
a model asks for a SciPy solver. When a
picture of a word list is read in `flashcards.html`, tesseract.js and
tesseract.js-core (Apache-2.0; Tesseract itself is Apache-2.0) and
Tesseract's trained models for Swedish, English and Spanish (Apache-2.0,
from `@tesseract.js-data`) are fetched too, pinned and checked against their
hashes. When the open model is chosen in `svensk_text.html`, Transformers.js
3.8.1 (Apache-2.0) with ONNX Runtime Web (MIT) and the Helsinki-NLP group's
OPUS-MT English–Swedish model (Apache-2.0, in the browser build
`Xenova/opus-mt-en-sv` on Hugging Face) are fetched too. When the singer of
a music file is turned down in `karaoke.html`, ONNX Runtime Web 1.31.1 (MIT)
and the two networks of Spleeter's two-stem model (Deezer Research; its code
and trained models are under the MIT licence), as the sherpa-onnx project
exported them to ONNX (`csukuangfj/sherpa-onnx-spleeter-2stems` on Hugging
Face), are fetched too, pinned and checked against their hashes. When a
visitor chooses Demucs for that in place of Spleeter, ONNX Runtime Web
1.31.1's build for WebGPU (MIT) and Demucs's model htdemucs (Meta), as
exported to ONNX at `Ghilda/htdemucs-onnx` on Hugging Face, are fetched in
their place, pinned and checked likewise. Demucs's code is under the MIT
licence; of its trained model its author writes that "the license of the
weights is not clear", some of the music it was trained on having been for
research only, while the export's page marks it MIT. It is therefore fetched
for nobody who has not chosen it, and the page says there what its author
says. When a visitor
opens files from Google Drive in `rb.html`, Google's sign-in (Google Identity
Services) and the Google Picker are loaded from Google, under Google's terms;
they have no fixed version, so they cannot be pinned. When a game in
`premiar.html` shows its first music video, or the first trailer or video of a
list the players have written, or a song from YouTube is
picked in `karaoke.html`, YouTube's player and its
IFrame Player API are loaded from YouTube, under YouTube's Terms of Service
(https://www.youtube.com/t/terms); they have no fixed version either. They
are fetched by the visitor's browser from their publishers and are not
redistributed here.

## Work followed, not copied

- **Identifyer for Zotero** by Jonas Bååth
  (https://github.com/JonasBaath/identifyer-for-zotero): the idea behind
  `zoterify.html`, of converting a document's plain-text citations against the
  local Zotero database. The page's parser, matcher and word lists are written
  independently; no code of it is used.
- **docXMLater** by DiaTech (https://github.com/ItMeDiaTech/docXMLater, MIT):
  `zoterify/js/zoterify-docx.js` follows its way of editing an existing Word
  document under Track Changes. No code is copied from it.
- **myHDF5 and H5Web** by the ESRF (https://github.com/silx-kit/h5web, MIT):
  `rb.html` reads a large local file the way H5Web's h5wasm provider does,
  through WORKERFS in a worker, and loads HDF5 compression plugins by filter
  id as it does; `smui.html` opens its HDF5 files the same way.
  `rb/js/rb-lazy.js`, `rb/js/rb-lazy-worker.js` and `smui/js/smui-hdf5-worker.js` are
  written independently; no code is copied from them.
- **Published numerical methods** behind `distributions.html`
  (`distributions/js/`): the normal quantile uses the coefficients
  of Algorithm AS 241 (M. J. Wichura, *Applied Statistics* 37, 1988); the
  binomial and Poisson probabilities, Loader's saddle-point method (C. Loader,
  2000); the incomplete gamma function near its mean for large shapes, Temme's
  uniform asymptotic expansion (N. M. Temme, *SIAM Journal on Mathematical
  Analysis* 10, 1979), and its front factor in double-double arithmetic
  (T. J. Dekker, *Numerische Mathematik* 18, 1971); the incomplete beta
  function with both parameters large, Temme's uniform expansion (N. M.
  Temme, *SIAM Journal on Mathematical Analysis* 18, 1987), and with one
  parameter much larger than the other, or one at most 1, the sums of
  incomplete gamma functions and the series of Algorithm 708
  (A. R. DiDonato and A. H. Morris, *ACM Transactions on Mathematical
  Software* 18, 1992); the random numbers, xoshiro128** (D. Blackman and
  S. Vigna, 2021); draws with a rank correlation, the reordering of R. L. Iman
  and W. J. Conover (*Communications in Statistics – Simulation and
  Computation* 11, 1982), with K. Pearson's relation between the correlation
  of normal scores and that of ranks (1907), the nearest correlation matrix by
  alternating projections (N. J. Higham, *IMA Journal of Numerical Analysis*
  22, 2002), and the correlations nobody gave by covariance selection
  (A. P. Dempster, *Biometrics* 28, 1972); how sure a fit is, the parametric
  bootstrap (W. Stute, W. González Manteiga and M. Presedo Quindimil,
  *Metrika* 40, 1993; A. C. Davison and D. V. Hinkley, *Bootstrap Methods and
  Their Application*, 1997); and fits to percentiles, the measure of the
  Sheffield Elicitation Framework (J. E. Oakley and A. O'Hagan). Each is
  cited in the file that uses it. The code is written for this site; none is
  copied from an implementation.

## Data

- **Radionuclide decay data** (`resources/js/rndecaydata.js`,
  `kompartment/src/domain/icrp107.js`) are from ICRP
  Publication 107, *Nuclear Decay Data for Dosimetric Calculations*, Annals of
  the ICRP 38(3), 2008, © ICRP. Dose coefficients are from ICRP Publications
  72 and 119 as cited on the page, and those for external exposure in
  `rndecaydata.js` from the US Environmental Protection Agency's Federal
  Guidance Report No. 15, revised July 2025 (EPA 402-R-25-001), a work of the
  US Government, put there by `rdc/scripts/fgr15.py`.
- **Dose coefficient data** (`dose_coefficients/data/`, used by
  `dose_coefficients.html`):
  - `icrp60/` is built by `dose_coefficients/scripts/gen-dose-icrp60.mjs` from the data files of
    DCAL (Eckerman, Leggett et al., ORNL/TM-2001/190), distributed by Oak Ridge
    National Laboratory: the biokinetic models of ICRP Publications 30, 56,
    67, 69 and 71 as DCAL holds them, the specific absorbed fractions of
    Cristy and Eckerman (ORNL/TM-8381, ORNL/TM-12351), and the ICRP
    Publication 38 decay data (*Radionuclide Transformations*, Annals of the
    ICRP 11–13, 1983, © ICRP).
  - `icrp103/decay/` is the ICRP Publication 107 decay data, read from the
    ICRP-07 files of the publication's supplementary data on the ICRP's site
    (with the index file of its corrigenda, 2021), Copyright © 2008 A. Endo
    and K.F. Eckerman, used for non-profit purposes under their licence,
    whose two notices are distributed with the data
    (`dose_coefficients/data/icrp103/decay/LICENSE.TXT` and `LICENSE_DECDATA.TXT`).
  - `atomic/`, `icc/` and `capture.json` are the tables with which
    `dose_coefficients/js/ensdf-*.js` turns the decay data sets of ENSDF (below)
    into the radiations the calculation reads. `atomic/` holds the atomic
    relaxation data of ENDF/B-VIII.0 (EADL as D.E. Cullen's EPICS2017 gives
    it: subshell binding energies and the probabilities of the radiative and
    non-radiative transitions; D.A. Brown et al., Nuclear Data Sheets 148,
    2018), converted by `dose_coefficients/scripts/gen-dose-atomic.mjs`. `icc/icc.json` holds
    internal-conversion coefficients by shell for pure multipolarities,
    fitted by `dose_coefficients/scripts/gen-dose-icc.mjs` to the coefficients that EDISTR04
    printed for ICRP Publication 107 (the ARCHIVE folder of its supplementary
    data: the theoretical values of Rösel et al., 1978, and of Band and
    Trzhaskovskaya), Copyright © 2008 A. Endo and K.F. Eckerman, used for
    non-profit purposes under the licence above, whose notice is distributed
    with the table (`dose_coefficients/data/icc/LICENSE.TXT`). `capture.json`
    holds the shell factors of electron capture, fitted by
    `dose_coefficients/scripts/gen-dose-capture.mjs` to the K, L and M capture fractions of an
    ENSDF release.
  - `ensdf/` is decay data made by `dose_coefficients/scripts/gen-dose-ensdf.mjs` from the
    ENSDF release the page names, with those tables.
  - `icrp103/saf/` holds the specific absorbed fractions and region masses of
    the supplementary data of ICRP Publications 133 and 155 (Annals of the
    ICRP 45(2), 2016, and 52(4), 2023, © ICRP), converted to binary form by
    `dose_coefficients/scripts/gen-dose-icrp103.mjs`.
  - `icrp103/elements.json` and `hrtm.json` are transcribed from ICRP
    Publication 158 (Annals of the ICRP 53(4–5), 2024, © ICRP) and the ICRP's
    consultation drafts of its Parts 2 and 3: absorption parameters,
    absorption fractions, systemic transfer coefficients and regional
    deposition. `icrp103/progeny.json` is transcribed from the sections on the
    treatment of radioactive progeny of ICRP Publications 134, 137, 141 and
    151 (*Occupational Intakes of Radionuclides* Parts 2–5, Annals of the ICRP
    45(3–4), 2016; 46(3–4), 2017; 48(2–3), 2019; 51(1–2), 2022, © ICRP): the
    models that progeny formed in the body follow.
    `icrp103/radon.json` holds the inputs of Publication 158 for radon and
    thoron in homes (Tables 32.1–32.3 and C.1, the lung-air volumes of Table
    C.3), and `dose_coefficients/js/radon.js` the potential alpha energies and
    activity ratios of Publication 137 (Annex A; Annals of the ICRP 46(3–4),
    2017), © ICRP; the ICRP's tables of doses per exposure are not included.
    `dose_coefficients/js/risk.js` holds the nominal risk coefficients, the
    lethality, quality-of-life and life-lost factors, and the printed
    detriment tables of ICRP Publications 60 (Annex B, Tables 3 and 4;
    Annals of the ICRP 21(1–3), 1991) and 103 (Annex A, Table 1; Annals of
    the ICRP 37(2–4), 2007), © ICRP, from which the page recalculates the
    detriment-adjusted nominal risk coefficients and with which it compares. The ICRP's own tables of dose
    coefficients are not included; the tests compare with local copies of
    them and of the electronic annex of Publication 158 (ICRP InMoP
    Electronic Annex), which the page names as their source.
  - `external/` holds the monoenergetic dose rate coefficients of the US
    Environmental Protection Agency's Federal Guidance Reports No. 12
    (EPA-402-R-93-081, 1993: Tables II.4–II.6 and II.12–II.15, and the
    electron skin doses and bremsstrahlung spectra of its Figs. II.24–II.26
    and Tables C.1–C.3, as distributed with DCAL by Oak Ridge National
    Laboratory) and No. 15 (EPA-402-R-19-002, revised July 2025: the
    monoenergetic coefficients of its data files), works of the US
    Government, read by `dose_coefficients/scripts/gen-dose-external.mjs`. The reports' tables
    of each nuclide are not included; the tests compare with local copies.
- **Nuclear structure and decay data** (`ensdf/data/`, and the decay
  data of `dose_coefficients/data/ensdf/` above) are built from
  the Evaluated Nuclear Structure Data File (ENSDF), maintained by the National
  Nuclear Data Center, Brookhaven National Laboratory, for the international
  Nuclear Structure and Decay Data network
  (https://www.nndc.bnl.gov/ensdf/). The release is named on the pages that
  use it. On `ensdf.html` the data are read as published and not altered,
  except where the page says a value is inferred; `dose_coefficients.html`
  derives from them the radiations its calculation reads, in the way its Help
  describes. Element names are those of IUPAC. `nndc.js` there lists
  the releases in NNDC's archive (https://www.nndc.bnl.gov/ensdfarchivals/) by
  file name and link only; the files themselves are downloaded from NNDC by the
  visitor.
- **Chemical element data** (`resources/js/rndatatree.js`: names, origins of
  names, atomic weights, densities, melting and boiling points) are adapted
  from Wikipedia's *List of chemical elements* and the element articles,
  available under the Creative Commons Attribution-ShareAlike 4.0 licence
  (https://creativecommons.org/licenses/by-sa/4.0/).
- **Map tiles** are © OpenStreetMap contributors (ODbL) via Jawg Maps;
  **transit data** are from Trafiklab (CC BY) and Trafikverket. Both are
  credited on the pages that use them.
- **Places and addresses that a visitor looks up** in `proj.html` come from
  Wikidata (https://www.wikidata.org/, CC0) and from OpenStreetMap,
  © OpenStreetMap contributors, under the Open Database License
  (https://www.openstreetmap.org/copyright), by way of the Nominatim server of
  the OpenStreetMap Foundation and under its usage policy
  (https://operations.osmfoundation.org/policies/nominatim/). None of it is
  included here; OpenStreetMap is credited beside its answers.
- **The film list of `premiar.html`** (`premiar/js/premiar-deck.js`: titles,
  years, and where each film's trailer is) is made by
  `premiar/scripts/build-deck.py` from Wikidata (https://www.wikidata.org/,
  CC0), the Internet Archive's catalogue of its film-trailer collection and
  Wikimedia Commons' list of its files. No trailer is included: the page plays
  them from the Internet Archive and Wikimedia Commons as the players watch.
  Its **song list** (`premiar/js/premiar-music.js`: titles, performers, years
  and the ids of the songs' music videos on YouTube) is made by
  `premiar/scripts/build-music.py` from Wikidata (CC0), with the videos'
  titles and lengths asked of YouTube. No video is included: the page plays
  them in YouTube's own player.
- **Sweden's territory and local SWEREF 99 zones**
  (`proj/js/sweref99-zones.js`, which `proj.html` draws and tests points
  against) are made by `proj/scripts/gen-sweref99-zones.py` from Lantmäteriet's
  Kommun, Län och Rike Nedladdning, © Lantmäteriet, under CC BY 4.0
  (https://creativecommons.org/licenses/by/4.0/): its municipalities joined
  into the zones and generalised to about 200 m, and joined again into the
  territory on land and in the territorial waters. Lantmäteriet's file itself
  is not included. Beyond, the territory's economic zone is from the union of
  land and EEZ, version 12, of the Flanders Marine Institute's Maritime
  Boundaries Geodatabase (https://www.marineregions.org/, CC BY 4.0),
  generalised to 100 m; that ring is in
  `proj/data/marine-regions-sweden.json`.
- **Swedish taxonomy and SRU field definitions** (`arsred-taxonomi.js`,
  `sru-data.js`) are generated from Bolagsverket's and Skatteverket's public
  specifications. The accounts' rows in `sru-data.js`, and in
  `arsred-taxonomi.js` those that the taxonomy's own table lacks, are from the
  mapping tables that BAS publishes (https://www.bas.se/kontoplaner/sru/).
