# kvotab.github.io

The source of [kvotab.se](https://kvotab.se): free, browser-based tools for
radiological safety assessment and a few things beside. Kvot AB's own code is
under the MIT licence ([LICENSE](LICENSE)); the libraries, fonts and data it
uses keep their own, listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

Each tool keeps its files in a folder of its own, with a README that says
what the tool does, how to run and test it and what is in the folder, and a
LICENSE. The pages themselves stay at the top of the repository, so that
their addresses on the site do not change. Each README also gives the lines
that fetch its tool without the rest of the repository.

**Data and statistics**

| Folder | Page | What it is |
|---|---|---|
| [`rb/`](rb/) | [`rb.html`](rb.html) | Data Browser: HDF5, NetCDF, MAT, NumPy, CSV, JSON and XML files, their trees, charts and exports |
| [`distributions/`](distributions/) | [`distributions.html`](distributions.html) | Probability Distributions: 38 families, fits, samples and calculations |
| [`smui/`](smui/) | [`smui.html`](smui.html) | User Interface for statsmodels: a statistics workbench |
| [`pylab/`](pylab/) | [`pylab.html`](pylab.html) | PyLAB: a desktop for MATLAB-language programs, run on NumPy and SciPy |
| [`proj/`](proj/) | [`proj.html`](proj.html) | Swedish Coordinate Conversions: WGS 84, SWEREF 99 and RT 90 |
| [`logn/`](logn/) | [`logn.html`](logn.html) | Lognormal Conversions |

**Nuclear data and dose**

| Folder | Page | What it is |
|---|---|---|
| [`ensdf/`](ensdf/) | [`ensdf.html`](ensdf.html) | Chart of Nuclides, from ENSDF |
| [`dose_coefficients/`](dose_coefficients/) | [`dose_coefficients.html`](dose_coefficients.html) | Dose Coefficients in the ICRP 60 and ICRP 103 systems |
| [`rdc/`](rdc/) | [`rdc.html`](rdc.html) | Radionuclide Decay Chains |
| [`canister_inventory/`](canister_inventory/) | [`canister_inventory.html`](canister_inventory.html) | Canister Inventory: a spent-fuel inventory, canister by canister |

**Modelling**

| Folder | Page | What it is |
|---|---|---|
| [`kompartment/`](kompartment/) | [`kompartment.html`](kompartment.html) | Kompartment: compartment models, drawn and solved |
| [`rtm/`](rtm/) | [`rtm.html`](rtm.html) | Reactive Transport, with PHREEQC in the page |
| [`farf31/`](farf31/) | [`FARF31.html`](FARF31.html) | FARF31 Far-Field Transport |
| [`facsimile/`](facsimile/) | [`facsimile.html`](facsimile.html) | Canister Radiolysis |
| [`erosion_corrosion/`](erosion_corrosion/) | [`erosion_corrosion.html`](erosion_corrosion.html) | Erosion and Corrosion of buffer and canister |
| [`simplefunctions/`](simplefunctions/) | [`SimpleFunctions.html`](SimpleFunctions.html) | Simple Functions: radionuclide solubility limits |

**Reports and references**

| Folder | Page | What it is |
|---|---|---|
| [`skbref/`](skbref/) | [`skbref.html`](skbref.html) | SKB Reference Checker |
| [`zoterify/`](zoterify/) | [`zoterify.html`](zoterify.html) | Zoterify: plain-text citations to Zotero citations |
| [`skb_qa_summary/`](skb_qa_summary/) | [`skb_qa_summary.html`](skb_qa_summary.html) | SKB QC Summary |

**Accounts and tax**

| Folder | Page | What it is |
|---|---|---|
| [`arsredovisning/`](arsredovisning/) | [`arsredovisning.html`](arsredovisning.html) | Digital årsredovisning: a K2 annual report in iXBRL |
| [`inkomstdeklaration/`](inkomstdeklaration/) | [`inkomstdeklaration.html`](inkomstdeklaration.html) | Inkomstdeklaration: SRU files from a SIE file |

**Everyday**

| Folder | Page | What it is |
|---|---|---|
| [`flashcards/`](flashcards/) | [`flashcards.html`](flashcards.html) | Glosor: vocabulary cards |
| [`winnetkakort/`](winnetkakort/) | [`winnetkakort.html`](winnetkakort.html) | Winnetkakort: number-fact cards |
| [`blockmodellen/`](blockmodellen/) | [`blockmodellen.html`](blockmodellen.html) | Blockmodellen: the bar model for word problems |
| [`bokstaver/`](bokstaver/) | [`bokstaver.html`](bokstaver.html) | Bokstäver: handwriting, letter by letter, with a pen on an iPad |
| [`gronsaker/`](gronsaker/) | [`gronsaker.html`](gronsaker.html) | Grönsakslandet: a garden that grows from the vegetables, fruit, berries, nuts and seeds a family eats |
| [`gitarr/`](gitarr/) | [`gitarr.html`](gitarr.html) | Gitarrstämmare: a guitar tuner |
| [`piano/`](piano/) | [`piano.html`](piano.html) | Pianoskolan: piano lessons |
| [`tangent/`](tangent/) | [`tangent.html`](tangent.html) | Tangent: a one-button party game |
| [`cyklar/`](cyklar/) | [`cyklar.html`](cyklar.html) | Ute och cyklar: a drawing party game |
| [`premiar/`](premiar/) | [`premiar.html`](premiar.html) | Premiär: a party game of film trailers or music videos |
| [`karaoke/`](karaoke/) | [`karaoke.html`](karaoke.html) | Karaoke: any song on YouTube, or a music file of one's own with its singer turned down, with its words in time |
| [`sudoku/`](sudoku/) | [`sudoku.html`](sudoku.html) | Sudoku |
| [`svensk_text/`](svensk_text/) | [`svensk_text.html`](svensk_text.html) | Svensk text: English subtitles into Swedish |
| [`vectorize/`](vectorize/) | [`vectorize.html`](vectorize.html) | Vectorize: images into SVG |
| [`sl/`](sl/) | [`uppsala.html`](uppsala.html) | SL departure boards between Uppsala and Solna (also `solna.html`) |

[`kompartment/`](kompartment/) is the compartment modelling editor, with its
own guide, tests and licence notice. The page
[`kompartment.html`](kompartment.html) frames it in the site's chrome, and
`kompartment/` serves the same tool on its own.

What the tools share stays in [`resources/`](resources/): the site's frame
(header, footer, theme and menu), the scripts several tools load, the page
icons and the shared tests. [`family/`](family/) is what lets a family's
devices share what is done in the learning games, locked so that only they can
read it: the scripts the games load, and the small program that keeps the
locked boxes. [`vendors/`](vendors/) holds the libraries and fonts served from
the site, and [`scripts/`](scripts/) the generators that belong to no single
tool. [`rb-vscode/`](rb-vscode/) is the Data Browser as a VS Code extension,
built from `rb/`.
