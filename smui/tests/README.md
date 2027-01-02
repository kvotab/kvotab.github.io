# smui.html: tests, and how a platform is written

The page is a statistics workbench in the working style of JMP, with
statsmodels as its engine. JavaScript draws the table, the dialogs, the
reports and the graphs; the statistics are Python (numpy, scipy, pandas,
patsy, statsmodels) running in Pyodide in a module worker.

## Running the tests

Backend tests run the page's Python package (`smui/py/smui`) outside
the browser, through the same `registry.dispatch` and JSON round trip the
page uses. They need a Python with numpy, scipy, pandas, patsy and
statsmodels 0.14 (Pyodide 314.0.7 has statsmodels 0.14.6), and scikit-learn
1.8 for the predictive platforms' suites and test_fit_model.py (Pyodide has
1.8.0). pingouin 0.7, if installed, is one more reference in some suites
(called, never copied: it is GPL-3.0); its checks are skipped without it.
test_manymodels.py needs xgboost 2.1.4 and lightgbm 4.6.0 (Pyodide's);
test_files.py needs python-calamine and pyarrow, as Pyodide has them (the
checks of the one that is missing are skipped);
test_text.py needs vaderSentiment 3.3.2 for its sentiment checks (skipped
without it) and fetches snowballstemmer 2.2.0 into `local/snowball2/`
(git-ignored) on its first run; the checks that evaluate a saved formula
with the page's own formula engine need `node` (skipped without it):

    python3 smui/tests/test_distribution.py   # and test_<module>.py for each module
    node smui/tests/test-formula.js           # the formula language, no browser
    node smui/tests/test-copied.js            # copied cells read as a table, no browser
    node smui/tests/test-readtext.js          # text files read as tables; and test-reread, -cells, -rtcopy, -xlsx, -lists, -spss
    node smui/tests/test-differences.js       # the counting under the rank comparisons, no browser

| Suite | Checks | Against |
|---|---|---|
| `test_distribution.py` | 208 | scipy/statsmodels directly, JMP's quantile definition, Garwood and DescTools rate intervals; the one-sample effect size and Bayes factor, the binomial Bayes factor; the code on the whole table's CSV leaves out the rows the report leaves out; Fit All's searches (no statsmodels warnings, a search that did not converge named by a short Powell search, its progress lines, the single fits' AICc) |
| `test_models.py` | 71 | NIST Longley, anova_lm type III, JMP's ANCOVA design built by hand; the formula text of a model (Match codes, centred crossings, By) evaluated by the page's formula engine (needs node) |
| `test_io.py` | 19 | a Stata file written by pandas (its value labels as the coded column's Value Labels; dates with and without a time of day), the encoding a .sas7bdat is asked to be read in, statsmodels.datasets |
| `test_files.py` | 47 | the files read by packages of their own (`files.py`): the sheets of an .xls and an .ods as rows of texts (python-calamine), a locked and a damaged workbook; Parquet with every type of column, in every packing and in several groups of rows, Feather and an Arrow stream (pyarrow), pandas' index and categories, whole numbers too long for a double, damaged files. The files are made up: `made_files.py` |
| `test_xport.py` | 33 | SAS transport files (`xport.py`), written byte by byte in `made_files.py` after SAS's descriptions of versions 5 and 8: letters in two encodings, long names and labels, IBM's numbers of every width, missing values, dates of any year, times, several data sets in one file, last rows with nothing but blanks (200 random files), files that are cut, damaged (600) or something else |
| `test_hdf5.py` | 187 | HDF5 files as tables (`smui-hdf5-read.js`, run through h5wasm's Node build by `hdf5-read.mjs`): fixtures written by h5py (vectors, matrices, compound and enumerated types, text in both character sets, both byte orders and a type of both, float16, dimension scales, links, references, compression, hostile names), pandas' to_hdf (fixed and table formats, categories, datetimes, a MultiIndex refused), netCDF4 (CF dates, packing, fill values, char arrays), hdf5storage (MATLAB v7.3) and Kompartment's own result writer (`make-kompartment-h5.mjs`: a run, a probabilistic run, a data file) and the Data Browser's own test files (realisations, per-iteration times) and what it sends (`rb-smui.js`: a run's realisations on a /time made a dimension scale, lookup tables of distributions, each on its own times), against what those programs read back; MATLAB MAT-files read whole as the page reads them (`smui-mat.js` with the Data Browser's `rb-mat.js`): the Data Browser's fixtures written by MATLAB in -v4, -v7 and -v7.3 (`../../rb/tests/mat_fixtures.m`: its values, -v7 and -v7.3 alike), SciPy's (-v4, -v6, -v7: against loadmat), cells of numbers and text (their headings, units and titles over them, NA, text over a gap that is no heading), a file cut short, files that are none, what the Data Browser sends of one; the pickle reader on every protocol, on hostile pickles and on one APPENDS or ADDITEMS of 200,000 items; what a file's first bytes say (and which MAT-file). Needs node and h5py; pandas with PyTables, netCDF4, hdf5storage and SciPy each add their checks. h5wasm's Node build is fetched into `local/h5wasm/` (git-ignored), checked against the hashes `rb-vscode/build.mjs` pins |
| `test_jmp.py` | 61 | JMPReader.jl's own test tables and the values its runtests.jl expects (the tables are not ours: `fetch-jmp-fixtures.py` puts them in `local/jmp/`, git-ignored; skipped without them); the table scripts JMP 18.2 wrote in them, a copy with its script block rewritten in place, a damaged block; damaged copies said in the reader's words within ten seconds each: a part's length that led back to itself, a count of rows the columns do not hold and one below zero, a compressed column's damaged bytes and one that unpacks past the limit, pooled text indices of an unknown width, an unknown kind of column and a count no column can tell |
| `test_bivariate.py` | 850 | NIST NoInt1/2, Wampler1/2, SmLs01/04/07 (the one-way fit, from each level's sums, also beside statsmodels' and beside whole fractions), Koenker's Engel, China smoking CMH, R lawstat and exactci, JMP's Car Poll example, DescTools, Conover; effect sizes against noncentrality searches and Bonett's published examples, JZS Bayes factors against BayesFactor's published value and Ly et al.'s closed forms, Games–Howell, pingouin; Save Formula and Save Probability Formula through the formula engine, the logistic Lack of Fit against the saturated model, Hsu's MCB (the one-sided Dunnett quantile against published values and scipy's dunnett), the Unstable test, Fisher's exact test of larger tables against every table with the same margins added up in whole numbers |
| `test_multcomp.py` | 271 | the comparisons of every two of many levels (`multcomp.py`), made for all pairs at once, against what takes one pair at a time: the studentized range against scipy's and against integrals by `quad`; Dunnett's printed tables, one- and two-sided, unequal sizes against a double integral and scipy's simulated `dunnett`; the quantile of Analysis of Means against convolutions, 400,000 draws and q/√2 of three levels; connecting letters against every set of levels; the ranks of each pair against scipy's `mannwhitneyu` and statsmodels' `rank_compare_2indep`; Hodges-Lehmann shifts and their limits, equal to the last bit to those of every difference, by what Python does without the page (the page's own way is in `test-differences.js`), infinite values too, and the greatest numbers there are (some files write -1.8·10³⁰⁸ for a missing value); the tests and the intervals of two Poisson rates against statsmodels', and p = α at an interval's limits; the reports of 130 levels (8,385 pairs), the most pairs there is room for (2,000,000) and what the notes say; the code shown for 26 levels gives the report's numbers; so does that of a Oneway of 5, 26 and 104 levels, with Weight, with Freq, with both and with neither: its analysis of variance, effect sizes, every comparison of its means and every stroke of its graphs; the comparison circles cross at a right angle where a comparison's limit is 0, with weights too; with 1,500 levels each of eight codes ends within 6 seconds |
| `test_fit_model.py` | 1348 | NIST Longley, Wampler; Greene's Spector logit; random-effects formulas; statsmodels' GEE epil example, R gee, Stata robust/cluster/HAC, R lmtest; Stata ivreg2/ivendog (Griliches), Stata qreg (Engel), R strucchange; Penalized Regression against scikit-learn's lasso_path, ElasticNet, LogisticRegression, PoissonRegressor and LassoCV folds; repeated measures against statsmodels AnovaRM and MANOVA, Hotelling's T², JMP's documented Dogs sphericity test and pingouin; partial η² and ω²; the saved formulas of every personality through the formula engine; the Validation column's sets and Crossvalidation; Stepwise by BIC and for a categorical Y; the logistic Lack of Fit against the saturated model; Std Beta against standardized fits; the Sequential Tests against fits with one effect more at a time, with Weight and Freq; the indicator parameterization; singular designs; PenReg's Maximum Likelihood against GLM; Inverse Prediction by Fieller; Test Slices against f_test; FDR over several responses |
| `test_mixed.py` | 471 | Fit Model's mixed models: REML with unbounded variance components against the expected mean squares of balanced designs (negative estimates too), the exact split-plot F tests (Kenward–Roger gives them), a dense reference from the published formulas (the REML likelihood, the observed information, Kenward and Roger's covariance and df, Satterthwaite's df, the BLUPs and their prediction errors) for unbalanced, crossed, nested, random-coefficient and every repeated structure, statsmodels' MixedLM where the model is the same, a spatial range at infinity, the same results whatever the unit of times and distances, no correlation at all, correlations close to 1 against 50 digits, the code on a CSV |
| `test_multivariate.py` | 2041 | statsmodels/scipy, brute force, SAS's iris CCC, the bivariate-normal distance correlation; intraclass correlations against Shrout and Fleiss's published coefficients, McGraw–Wong and pingouin; Kendall's W against scipy's Friedman; the saved formulas (scores, clusters, distances, discriminant probabilities) evaluated by the page's formula engine (needs node); scikit-learn's silhouettes, scipy's distances, Gower by brute force, Huber's robust scale, Discriminant's validation sets |
| `test_timeseries.py` | 2112 | MacKinnon critical values, Hyndman et al. variances, sunspots AR fits, Durbin–Koopman Nile, KFAS, Hamilton 1989, Stata mswitch, Zivot–Andrews 1992, PSS 2001, statsmodels' ARDL example; Forecast on Holdback (each model by statsmodels on the training values), the Naive, Seasonal Naive and Drift benchmarks (the forecast package's rwf errors), the moving average three ways, Custom constraints, Box-Cox, multiplicative trends, the runs test (and runstest_1samp's correction slip), rolling-origin cross-validation, Time Series Forecast's candidates by ETSModel; each model's one-step predictions at missing values against statsmodels' own |
| `test_survival.py` | 469 | Kaplan-Meier and Greenwood by hand, survdiff, PHReg, scipy CensoredData |
| `test_nonlinear.py` | 472 | NIST Misra1a, Thurber, MGH09, DanWood, Rat42, Eckerle4, MGH17 |
| `test_quality.py` | 913 | Montgomery's control-chart constants, the published median-range divisors d4 and a simulation, formulas; the Alarm Report's counts and rates by hand |
| `test_doe.py` | 967 | design properties, statsmodels power, textbook values; split plots and blocked full factorials by their structure, the design's model fitted by REML against the exact split-plot F tests (Kenward–Roger df), Simulate Responses' formula; Evaluate Design of a split plot against the closed forms of a balanced one (its variances, Satterthwaite df, the exact noncentral F), 20,000 simulated exact tests and REML + Kenward–Roger simulations of an unbalanced one |
| `test_graph.py` | 398 | statsmodels/scipy smoothers, fits, densities, interpolation; statsmodels' banddepth, fboxplot, hdrboxplot, rainbowplot, beanplot; the automatic bins as Make Binning Column's (JMP quantiles), Axis Settings in the code, the maps' boundaries (cdn.plot.ly, read at run time; skipped offline) |
| `test_tables.py` | 191 | pandas group-by, merge, melt/pivot, JMP quantiles; Missing Value Codes and Value Labels in the engine; Tabulate's bins; the SVD and shrunk EM imputations by their fixed points; Missing Value Clustering against scipy's Ward |
| `test_times.py` | 51 | times of day, which are numbers of seconds after midnight: texts written by hand, for what writes a time (`util.show_time`, `show_time_stat`, `time_text`) and what chooses a new column's format; the page's own copy of `clock()`, and its functions in smui-util.js, run by Node: one text for each of 8,030 numbers, wherever it is written; the code under the graphs run on a CSV with times, its labels, cuts, limits, contours and colour bars against the report's numbers |
| `test_dates.py` | 442 | columns of dates: texts written by hand, for what writes a date, a length of time, a step of the calendar and a date in a formula; the page's own functions (smui-util.js, smui-dates.js, smui-formula.js) run by Node, one text for each of thousands of numbers and the same bins; every platform twice (`paired_cases.py`), over dates and over the same days as plain numbers: each result, and each number that a code shown computes and draws from the CSV file, is the same in both but for its unit (`paired.py`) |
| `test_units.py` | 790 | every platform twice in the same way: over a table, and over the same table with the responses in numbers a few million times smaller and the regressors some million times larger, or with the responses a million away from zero; `DESIGN` in it lists what a unit does change, an odds ratio by the unit or clusters of columns as they are, with the reasons |
| `test_extremes.py` | 281 | numbers at the edges, each against a reference of its own (whole numbers, statsmodels, scipy, a formula by hand): decimal differences that are ties but for rounding, parameters much smaller than 1, a regressor in the tens of trillions, counts that are not overdispersed, strong effects, lifetimes a millionth long or all but the same, proportions close together, constant and copied columns |
| `test_precision.py` | 316 | every platform twice (`paired.py`), as in `test_units.py`, over numbers a trillion times larger or smaller and a thousand million away from zero, their codes too |
| `test_multits.py` | 323 | statsmodels' documented VAR example, MHM 1999 and MacKinnon 2010 critical values |
| `test_counts.py` | 1136 | the Stata and R results bundled with statsmodels' tests, the pscl Vuong formula, scipy's distributions for the likelihood, its top and its curvature, levels of zeros only against the table without them, probabilities at means of all but 0 against their limits |
| `test_meta.py` | 503 | statsmodels directly, the textbook formulas, a small example worked by hand |
| `test_treatment.py` | 390 | statsmodels directly, the estimators' formulas, analytic sandwiches, simulated truth |
| `test_gam.py` | 308 | statsmodels GLMGam directly, the penalty search by hand, known true functions |
| `test_mediation.py` | 328 | statsmodels' Mediation called directly with the same seeds, known truth |
| `test_partition.py` | 416 | brute-force cut and grouping searches, scikit-learn trees on the same column, scipy's f_oneway and chi2_contingency, the LogWorth adjustment, a Monte Carlo under no effect, smoothing by hand, Freq as repeated rows, AICc, the prediction and leaf formulas, K-fold crossvalidation, the code on a CSV |
| `test_uplift.py` | 148 | Uplift: the interaction F against OLS and WLS with the split × treatment term, the likelihood-ratio χ² against two binomial GLMs (and the Poisson log-linear model with an empty cell), the best root split by brute force, the LogWorth by Monte Carlo under no interaction, the nodes against pandas and ttest_ind, Freq as repeated rows, the summary against OLS, Go, the Qini curve by brute force, the saved formulas in the page's formula engine (needs node), the code on a CSV |
| `test_ensemble.py` | 318 | scikit-learn's forests and boosting where no X is nominal (the same trees and draws), the forest and boosting written anew with pandas where one is (two groups of levels), every grouping by brute force, out-of-bag losses and permutation importance, JMP's documented probabilities, Score Rows, K-fold crossvalidation, the code on a CSV |
| `test_neural.py` | 171 | the gradients by finite differences, the likelihoods against scipy, Linear networks against OLS, WLS, Logit, MNLogit and QuantReg, the Johnson transforms against scipy, the penalty path, tours and folds, the saved formulas through the page's formula engine (needs node), the code on a CSV |
| `test_learners.py` | 369 | scikit-learn's KNeighbors, GaussianNB, CategoricalNB, SVC, SVR and folds called directly, missing-value products by hand, seeded ties, distance weights, Score Rows (`knn.score`, `svm.score`), the Naive Bayes formula, the code on a CSV |
| `test_gaussproc.py` | 200 | scikit-learn's GaussianProcessRegressor, the closed-form jackknife, known sensitivity indices, the code on a CSV |
| `test_pls.py` | 335 | scikit-learn's PLSRegression and NIPALS written out, van der Voet's test, VIP by formula, the code on a CSV |
| `test_mixtures.py` | 460 | GaussianMixture for the four structures, the one-cluster MLE, the likelihood by scipy, AICc/BIC, the EM fixed point, planted outliers, Save Mixture Formulas evaluated by the page's formula engine (needs node), the code on a CSV |
| `test_embedding.py` | 52 | scikit-learn's TSNE (identical maps), the learning-rate formula, the exact KL divergence of the map, the code on a CSV |
| `test_text.py` | 392 | Porter's 1980 examples, the Snowball English (Porter2) stemmer against snowballstemmer 2.2.0 on 235,779 words (fetched into `local/snowball2/`, git-ignored: the 3.x releases follow Snowball 3's revised English), scikit-learn's stop words and CountVectorizer, independent term and phrase counts, JMP's weightings (log10), numpy's SVD, statsmodels' varimax, NMF and LDA; Latent Class Analysis on planted classes, Ward's clusters against scipy, Term Selection against scikit-learn's ElasticNet, VADER against vaderSentiment (skipped without it), the recodes in JMP's order (before stemming), the top loadings by absolute value, the code on a CSV |
| `test_manymodels.py` | 275 | scikit-learn's estimators called directly, xgboost, lightgbm and Ridge called directly, statsmodels WLS, MNLogit and OrderedModel, enet_path with AICc by hand, brute-force tuning, K-fold refits, a fold column's crossvalidation, the interaction and square terms, the stacking weights against a grid, the validation column's rounding (K Fold, Stratify by Group, balanced), the code on a CSV |
| `test_circular.py` | 278 | scipy's circmean, circvar, circstd and vonmises.fit, pingouin's circ_* (and its bundled Berens data, read at run time), the formulas, interval coverage, test sizes, simulated truth |
| `test_sensitivity.py` | 119 | Sensitivity Analysis: Kompartment's own functions (`kompartment/src/domain` sensitivity.js, gsa.js and salib.js, which its tests check against GlobalSensitivity.jl and SALib) run by node on the same samples with the same random draws (`sensitivity-kompartment.mjs`), every measure, on log-scaled, tied, constant and few-row samples and an output over decades; statsmodels' OLS for SRC, PCC, SRRC, PRCC and the R²s, scipy's correlations and KS test, SALib's PAWN and discrepancy (skipped without SALib); a linear model's and the Ishigami function's known indices; the code on a CSV |
| `test_profile.py` | 50 | scipy's PchipInterpolator and sobol_indices, the Ishigami function's Sobol indices, known optima, a tree's best leaf on a grid; partial dependence and ICE by hand; Shapley values against the linear closed form, exact enumeration and additivity |
| `test_bootstrap.py` | 56 | scipy.stats.bootstrap on the same resamples (percentile, BCa), the formulas, the code on a CSV |
| `test_predictive.py` | 325 | scikit-learn's metrics (r2, log loss, accuracy, ROC AUC and curve, confusion), the formulas; the Decision Threshold's cut tables against confusion_matrix at every threshold with Weight × Freq, the ROC table and Youden's point, gains and deciles by hand, median absolute error, the Naive Model, Group Metrics and equal FPR, the fold helpers; Group Metrics of several models at once against the single call on each, the Crossvalidation set; the code on a CSV |
| `test_compare.py` | 147 | Model Comparison: scikit-learn's metrics with the frequencies as weights, Entropy and Generalized RSquare by formula, Model Averaging, ROC against roc_curve, lift and gains by hand, the AUC Comparison against DeLong's structural components, the code on a CSV |
| `test_association.py` | 105 | Association Analysis: every item set counted by brute force, the rules' measures by definition, scipy's fisher_exact and statsmodels' multipletests (FDR), Apriori against FP-growth, JMP's three data formats and Freq, the code on a CSV |
| `test_calculators.py` | 198 | Test Calculators: scipy's t tests on samples with the calculator's summaries, the effect sizes and proportion intervals by their closed forms (Wald, Agresti–Caffo, Newcombe, Katz, Woolf), Holm and Benjamini–Hochberg against multipletests, the graph's tails, the code |
| `test_mi.py` | 377 | MICE.fit and MI.fit directly, Rubin's rules and Barnard–Rubin by formula, a Monte Carlo |
| `test_copula.py` | 864 | statsmodels directly, closed forms and numerical integrals, simulated truth, the shown code on a CSV |
| `test_charts.py` | 1479 | every graph's matplotlib code (Distribution, Bivariate Analysis, Fit Model) run with Agg on the exported CSV, its figure against the report's numbers: points, lines, bands, bars, boxes, texts and titles |
| `test_notebook.py` | 43 | the notebook's Python: outputs in the order made (streams joined, the last value, a trailing `;`), rich displays (pandas HTML, a statsmodels summary, Plotly dicts, `display()`), figures at `plt.show()` and at the end (SVG; PNG at twice the size for many points), tracebacks from the cell, namespaces, `reset()`, top-level await, `table()`, `table_names()` and `new_table()` |
| `test_jsl.py` | 439 | JSL to Python: the JSL Syntax Reference's rules (precedence, names, escapes, dates, matrices, scopes, error recovery); every translation compiled, read as Python 3.10, and run on a CSV of a small table of our own against numpy and plain Python; the page's platform specs; 400 damaged scripts; a hostile script (a carriage return in a comment, line breaks in a table's name) whose text stays comments |
| `test-formula.js` | 505 | the parser, missing values, every function, no escape to JS |
| `test-readtext.js` | 157 | text read as a table (`SM.readText`, smui-readtext.js): encodings, separators, quotes, the lines above a table and under it, names and units, numbers with either decimal mark, codes, marks for missing values, dates in every order and with the months' names, and what the remarks say |
| `test-reread.js` | 42 | a table's file read again (`mergeOf` and `takeFrom`, smui-table.js): the cells become the new reading's, and what was set on a column stays where the column is read as it was; formulas, row states, columns filled by hand, Undo |
| `test-cells.js` | 66 | blocks of cells (`SM.cells`, smui-cells.js) copied as text and pasted back, cleared and filled, what Edit > Undo is given for each, the sums of a block; what a typed text stores |
| `test-rtcopy.js` | 19 | a report's table as text, HTML, Markdown and LaTeX (`SM.rtcopy`, smui-rtcopy.js) |
| `test-xlsx.js` | 48 | the workbooks that the page writes (`SM.xlsx`, smui-xlsx.js), by the XML of their parts: a data table's names, texts (none a formula), numbers with all their digits, percentages, dates and those that Excel has not, what is too long or too large; a report's numbers with the digits shown, and its headings, tables and notes on one sheet |
| `test-differences.js` | 31 | the places in the order of all differences of two levels (`smui-differences.mjs`), from which the rank comparisons have their shifts and limits: equal to the last bit to those of every difference, sorted, for seventeen kinds of data (ties, heavy tails, twenty powers of ten, quarters beside 2⁵⁴, the least numbers there are and the greatest that it is given) and levels of 1 to 5,000 rows; a pair after thousands of quite another shape; how often it goes along two levels for that; three billion differences; a level of 200,000 rows beside 400 of five |
| `test-lists.js` | 18 | what a click and a key do in a list whose items are selected together (`SM.util.listClick`, `listKeys`, `shifted`) |
| `test-spss.js` | 82 | SPSS data files (`SM.spss`, smui-spss.js), written by `sav-write.js` after the description of the format in PSPP's manual: the three ways the cells are packed, both byte orders, names, labels, levels, missing values, dates, texts longer than 255 bytes, encodings, the weight; files cut anywhere or with bytes changed at random give a table or say what is wrong |
| `test-copied.js` | 73 | cells copied elsewhere read as a table (`SM.io.copiedRows`, `headerLikely`, `tableFromCopied`, smui-io.js): the separator found (tabs first, then a file's delimiter, then blanks where every row has as many cells, one number a line as one column), quoted cells, whether the first row is the names (not where a cell of it is a number or a date), numbers with a decimal comma and with blanks between the thousands, dates, missing words, each choice of the dialog made by hand, a byte order mark and NULs, ragged rows, and text that makes no table |

Every suite that shows Python code also runs that code on a CSV export of
its table and checks that it gives the report's numbers. The export is the
whole table: code for a report that leaves rows out (excluded, filtered, a
By group) says which (`df = df.drop(index=[...])   # the rows the report
leaves out`), and a graph's code (matplotlib, ending in `plt.show()`) sits
right under its graph. A date column is a number in the page (milliseconds
since 1970) and text in the CSV, and so is a time of day (seconds after
midnight; 08:30:00 in the CSV): code that uses one gets, after its
`read_csv` line, the line that turns it back into that number
(`util.dated_code`, which `registry.dispatch` applies to every result's
code, and `SM.report.datedCode` for code the page writes); code that parses
the column itself (`pd.to_datetime(df[...])`, a Time ID) is left to it.

Browser suites, and their checks on 2027-01-02: association 56, bivariate 669, bootstrap 58, calculators 58, cells 112, circular 276, colpanel 53, compare 194, copula 249, core 259, counts 304, dates 86, dates-all 540, distribution 192, dnd 123, dock 92, doe 298, embedding 124, ensemble 407, far 594, files 40, filter 56, find 89, fitmodel 846, gam 387, gaussproc 217, graph 1185, graphsize 40, hdf5 70, hostile 16, import 62, io 12, jsl 24, keyboard 39, large 14, late 96, learners 598, manylevels 141, manymodels 297, mediation 398, meta 431, mixed 196, mixtures 297, multits 464, multivariate 1526, neural 346, notebook 49, open 100, partition 695, paste 36, pls 684, profiler 32, quality 539, reportbar 51, save 19, scripts 59, search 104, sensitivity 84, session 121, survival 414, tables 252, text 390, times 97, timeseries 1639, treatment 346, undo 36, uplift 232
(18,610 in 67 suites in all).

Browser tests drive headless Chrome over the DevTools protocol (`cdp.py`,
needs the `websockets` package). Start a server on the repository root and
Chrome, as `../../rb/tests/README.md` shows, on the ports in `SMUI_HTTP_PORT` and
`SMUI_CDP_PORT` (defaults 8791 and 9291):

    python3 resources/tests/serve.py 8791
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --headless=new --remote-debugging-port=9291 --no-first-run \
      --user-data-dir=/tmp/smui-chrome --disable-gpu --mute-audio about:blank
    python3 smui/tests/test-ui-core.py        # then test-ui-<area>.py for each platform area

The site is GitHub Pages without Jekyll (`.nojekyll` at the repository
root): Jekyll leaves out files whose names start with an underscore, such
as `smui/py/smui/__init__.py`, which the engine fetches. The local
server serves everything, so test-ui-core.py checks that the file is there.

`axis_checks.py` is a helper of the browser suites, not a suite: Axis
Settings checks of a platform's own graphs (opened by a real double-click
or the red triangle, the window filled, the graph's axes and shapes read,
its code run in the page's Python, then Redo, a project and the dark
theme); test-ui-distribution.py and test-ui-quality.py use it.

`page.drag_to(x0, y0, x1, y1)` in cdp.py drags with the mouse as a user
does (the page's own dragstart sets the data; Chrome hands it over by drag
interception).

`page.drawn(report, n)` waits until n graphs of a report are drawn. A graph
is drawn when it comes near the view, which on a busy computer is a good
while after the report is done: a check that counts graphs, or looks at one,
waits for them so, and not for a time.

`Hand` in cdp.py works the page as a person at the computer does: the mouse
moved, pressed, dragged with its button held (`page.mouse` does not say that
it is) and let go, a press that says whether it is the first or the second,
and keys by their names, with shift, ctrl/⌘ and alt. `page.away()` puts the
mouse in the window's corner: left where a click was, it opens and shuts the
submenus of a menu that opens under it.

`DISK` in cdp.py, run in a page, stands in for the browser's box that asks for
a file: `__picker(file)` says what it gives, `__asked` what it was asked for.
In Chrome the files are handles, of the browser's private file system; where a
browser has no such box (`showOpenFilePicker`), the page's own file field gets
them.

`made_files.py` holds the files of other programs that the tests read (an old
.xls and a Parquet file as text, writers of .ods workbooks and of SAS transport
files), and `sav-write.js` writes SPSS files, in Node and in the page. All of
them are made up, and written apart from the page's readers.

`page.dialogs` in cdp.py lists the browser's own boxes as they open (its
question before a page with unsaved work is left, which Chrome asks only
after a real press in the page), each answered at once so that the page
goes on: with yes, to leave, unless `page.accept_dialogs` is False, and
after `page.dialog_wait` seconds where a test has the box stand for a
while, as it does before a person answers it. `page.reload()` loads the page
again and waits until the new one is there, which takes a computer with much
to do some seconds.

`SMUI_SHOTS=<folder>` saves screenshots. The first run downloads Pyodide
(about 40 MB) from jsDelivr; the tests turn the cache off for the page, so
every run fetches the page's own files fresh.

## In Safari's engine

    python3 smui/tests/test-webkit.py                    # sixteen suites, two at a time
    python3 smui/tests/test-webkit.py cells keyboard     # those named

`test-webkit.py` runs sixteen of the browser suites whole, with their checks, in
the engine that Safari has, on a Mac: in WKWebViews that are on no screen.
They are in a program of its own, `webkit-page.swift`, which it builds with
`swiftc` (Xcode's command line tools). It takes the same server and no Chrome.
They are the suites of what the page does by itself and a browser may do
in another way: cells 111, colpanel 52, keyboard 39, undo 36, find 89, paste 36,
import 52, files 40, reportbar 51, filter 53 and save 19; and times 97, dates 86,
late 95, manylevels 141 and graphsize 40, with graphs and the engine's
statistics: 1,037 checks. That engine (Safari 27.2) compiles SciPy's functions
of t, F, beta and the binomial wrongly when they begin to be used much, and
p-values are then missing. `webkit.py` uses them until they are right, before
anything else, and the first check of manylevels is for that: without it, 57,000
of the first 60,000 values of t are no number.

Presses and keys are real ones, sent to the page's own window, and what is
copied goes to a clipboard of the program's own. A right click, a tap and the
drag of a thing that can be dragged are events made in the page, and a list
(`<select>`) is not pressed: its menu would be on the screen. `cdp.ENGINE`
says which engine a suite runs in, to the checks that hold in Chrome only: a
finger's drag, a file read again by its handle, which Safari gives no page, and
the keyboard on a button after a click, which Safari does not put there. What
only this engine can be asked for is `page.zoom(factor)`, the page zoomed as
the View menu does it: Chrome's protocol has no such thing.
This is Safari's engine; Safari's own windows and an iPhone it is not.

## The files

| File | What it is |
|---|---|
| `smui.html` | the page: site header and footer, the scripts in order |
| `smui/js/smui-util.js` | events, JMP number formatting (`fmt`, `fmtP`), dates, lengths of time and times of day as text (`fmtDateStat`, `fmtSpan`, `fmtTimeStat`, by a format `fmtAs`), `el()`, `qnorm`, `ranks` |
| `smui/js/smui-dates.js` | `SM.dates`: what the reports need of dates besides their texts: the unit in which a column's lengths of time are given, steps of the calendar, the ticks of an axis and the bins of a histogram, the room that a field needs for a date |
| `smui/js/smui-table.js` | `SM.Table`: columns, modeling types, value order, row states; a number for each row that it keeps wherever a sort, a deletion or Undo puts it (`rowIds`), and where the rows of a moment ago are now (`placesSince()`) |
| `smui/js/smui-io.js` | files in and out: `readFile()` tells what a file is (by its first bytes, then by its name) and has it read, here or in the engine; Excel, workbooks of XML and a web page's tables, JSON; CSV out; the simulated examples |
| `smui/js/smui-readtext.js` | `SM.readText`: a text, or the rows of a sheet, as a table: its encoding, separator, lines above and below, names, units, the kind of each column; each finding can be given instead, and remarks say what there is to say |
| `smui/js/smui-import.js` | `SM.importer`: File > Open with Options… (the first lines with their marks, every finding and its choices, the first rows of the table) and Read the File Again… in the Table panel's red triangle, and what File > Open tells of a file |
| `smui/js/smui-spss.js` | `SM.spss`: SPSS data files (.sav, .zsav), read in the page without the engine: the values, and value labels, missing values, levels of measurement, labels, dates and the weight as the table's own properties |
| `smui/py/smui/files.py`, `xport.py` | the files the engine reads beside `datasets.py` and `jmp.py`: .xls, .xlsb and .ods by python-calamine, Parquet, Feather and Arrow by pyarrow (each fetched when the first such file comes), and SAS transport files |
| `smui/js/smui-cells.js` | `SM.cells`: a block of a table's cells copied, pasted, cleared, filled and summed up, without the page |
| `smui/js/smui-rtcopy.js` | `SM.rtcopy`: a report's table on the clipboard, for a document (HTML), a spreadsheet (text), as Markdown and as LaTeX, with the digits shown or all of them |
| `smui/js/smui-docx.js` | `SM.docx`: a report as a Word document, and a report's open parts in their order, for it and for the workbook |
| `smui/js/smui-xlsx.js` | `SM.xlsx`: Excel workbooks: a data table, and a report's tables on one sheet; `resources/js/xlsxwrite.js` makes the workbook, the rows are written here |
| `smui/js/smui-hdf5-read.js` | `SM.h5`: HDF5 files as tables, without the page (also loaded by the worker and by `hdf5-read.mjs`): `inspect()` lists and classifies a file, `defaults()` what the dialog ticks, `plan()` the tables of what is ticked, `read()` their columns; pandas' objects, netCDF-4, MATLAB v7.3, a MAT-file written by `smui-mat.js` and result files read as they mean it; `unpickle()` reads pickles without running them; `matFormat()` tells which MAT-file a file is |
| `smui/js/smui-mat.js` | `SM.mat`: a MAT-file of any version read whole by the Data Browser's reader (`rb-mat.js`, with the few helpers of that page it calls) and written with h5wasm as an HDF5 file in the worker's memory, the Data Browser's layout; loaded by the worker, with `kvot-safe.js` and `rb-mat.js`, when the first MAT-file comes, and by `hdf5-read.mjs` |
| `smui/js/smui-hdf5-worker.js`, `smui/js/smui-hdf5.js`, `smui/css/smui-hdf5.css` | the HDF5 worker (h5wasm and its compression plugins, pinned as rb.html pins them; the file read where HDF5 asks, through WORKERFS) and `SM.hdf5`: the Open HDF5 dialog, and the Open MAT-file dialog for a MAT-file |
| `smui/js/smui-handoff.js` | `SM.handoff`: a file handed over by another page, the Data Browser's selection (its tree's right-click menu, `rb-smui.js`): only with `#handoff`, only from the origins allowed, opened as a dropped file is; checked from the sender's side by `../../rb/tests/test-smui.py` |
| `smui/js/smui-engine.js`, `smui-worker.mjs`, `smui-differences.mjs` | the Pyodide worker and `SM.engine.call()`; the differences that the worker counts for the rank comparisons, as NumPy is too slow for them (without that file Python makes them all); a question about rows as they were numbered before a sort (`{ rowIds }`) goes to a copy of the table with them in that order |
| `smui/js/smui-ui.js` | menus, dialogs (a button that is at work does nothing more, and says so), `SM.ui.form()`, toasts; lists worked by the keyboard (`SM.ui.listbox()`), labels tied to their fields (`SM.ui.tie()`), and where the keyboard goes when a menu or a dialog closes |
| `smui/js/smui-grid.js` | the data grid: only the rows and columns in view are drawn, and a table taller than a browser lays out is scrolled in less height than its rows have; the cursor and the block, the editor of a cell, the columns' widths, copying and filling with the mouse and by the keys |
| `smui/js/smui-find.js` | `SM.find`: Find and Replace in a data table (Edit > Find…, ctrl/⌘+F, Edit > Replace…): a line under the grid's bar, every cell looked through in slices as the grid shows it, the matches counted, marked and stepped through, Select Rows; a second line to replace in the cell the cursor is on or in every cell found, a value kept of its column's kind (`SM.grid.typedValue`, smui-grid.js) |
| `smui/js/smui-paste.js` | `SM.paste`: File > New Table from Clipboard… (the box to paste into, the table as it is read shown under it), and a paste on the page itself, which opens it; the page reads no clipboard |
| `smui/js/smui-session.js` | `SM.session`: the visit's tables, reports, notebooks and tab groups written to IndexedDB (`smui-work`: a record a visit, the tables and their row states as parts of their own, only what changed), Home's Continue where you left off, File > Reopen Earlier Work and Keep Work in This Browser (which holds in every tab of the browser that has the page open); the browser asked to ask before the page is left with work that is in no file (`SM.app.unsaved()`, smui-app.js) and that it does not keep (`SM.session.atRisk()`) |
| `smui/js/smui-web.js` | `SM.web`: File > Open from Web Address… and Home's button: the address as it is fetched, the file fetched by the browser with no cookies and no referrer, its name, what is said where it does not come, and the file opened as one from the disk is |
| `smui/js/smui-recent.js` | `SM.recent`: the ten opened last (a file from the disk by the browser's handle to it, a web address, a statsmodels dataset) in IndexedDB (`smui-recent`), Home's Recent files and File > Open Recent (pressed twice, one is opened once); kept and forgotten with the work of a visit |
| `smui/js/smui-report.js` | reports: outline boxes, report tables, linked Plotly graphs, the `ctx` a platform gets, which finds the report's rows where they are now; a report that a file is being made of is held as it is until it is done (`_whole()`) |
| `smui/js/smui-launch.js` | launch dialogs; `SM.launch.place()` and `dropArea()`: columns dragged out of the places they were dropped on |
| `smui/js/smui-panels.js` | the Table, Columns and Rows panels |
| `smui/js/smui-app.js` | the menu bar, tabs, the platform and command registries; whether the reader still waits for what comes late (`asked()`), which else comes into a tab behind, with a note that shows it |
| `smui/js/smui-dock.js`, `smui/css/smui-dock.css` | `SM.dock`: the work area's tab groups (split, moved and ordered by drag; the bars between them; a project's layout) |
| `smui/js/smui-colprops.js` | `SM.colprops`: the column properties' editors in Column Info and Cols > Column Properties (Missing Value Codes, Value Labels, Profit Matrix), and Cols > Preselect Role |
| `smui/js/smui-scripts.js` | `SM.scripts`: table scripts, as JMP keeps them (the Table panel's list, Save Script to Data Table, a script run by its columns' names) |
| `smui/js/smui-axis.js` | `SM.axis`: Axis Settings on every report graph (log scale, range, increment, reverse order, reference lines), kept in `spec.options.axisSettings` and written into the graph's code |
| `smui/js/smui-search.js`, `smui/css/smui-search.css` | `SM.search`: Help > Search… (ctrl/⌘+K, the magnifier at the right of the menu bar): the menu commands, every platform's red-triangle items (read from a stand-in report that is never run: no action is called, no call reaches Python), the open reports' items and the help, ranked by where the words are; choosing one runs it, applies it to the report in front, or launches the platform and applies it once its report has run |
| `smui/js/smui-help.js` | the Help tab and the (i) topics of the frame |
| `smui/js/smui-profiler.js` | `SM.profiler`: the Prediction Profiler of any model a backend exposes |
| `smui/js/smui-bootstrap.js` | `SM.bootstrap`: Bootstrap from any report table's right-click menu, and the Bootstrap report |
| `smui/js/smui-editor.js` | `SM.editor`: the code editor (a textarea over a coloured `<pre>`; Python and JSL) |
| `smui/js/smui-notebook.js` | `SM.notebook`: the notebook tab, `exec()` and `renderOutputs()` (also the reports' code blocks' Run), .ipynb and .py files |
| `smui/js/smui-jsl.js` | `SM.jsl`: JSL to Python, the page's side (each analysis's code from a report run out of sight) |
| `smui/py/smui/notebook.py`, `nb_backend.py` | the notebook's Python: `run_cell`, outputs, `table()`, `new_table()`; matplotlib's backend for it |
| `smui/py/smui/jsl.py`, `jsl_python.py` | JSL to Python: the lexer and parser (a Pratt parser, with recovery), and the translator with the platforms' specs (`jsl.convert`) |
| `smui/py/smui/mixed.py`, `smui/js/smui-p-mixed.js` | Fit Model's mixed models: this page's own REML (unbounded variance components, Kenward–Roger and Satterthwaite df, repeated and spatial structures, GLMM by RSPL) and every mixed endpoint; the report's parts, the launch part, Simulate and Compare Models |
| `smui/js/smui-predict.js`, `smui/css/smui-predict.css` | `SM.predict`: the predictive platforms' roles, options, Measures of Fit, confusion, ROC, lift and gains, Column Contributions, Save Columns; the Decision Threshold and Group Metrics of any two-level probabilities (`SM.predict.threshold`) |
| `smui/js/smui-p-*.js`, `smui/css/smui-*.css` | the platforms, one file and one stylesheet per menu area |
| `smui/py/smui/` | the backend: `registry` (dispatch), `webkit` (SciPy's distributions put right in Safari's engine, before anything else), `util` (JSON, report tables), `data` (tables as DataFrames), `models` (linear models as JMP reports them), `predictive` (the predictive platforms' data, sets and measures), `profile` (the profiler of any model, desirability, Sobol importance), `bootstrap` (bootstrap confidence limits), one module per platform area; `manifest.json` lists what the worker loads |

## The notebook and the code blocks

A cell runs in the engine (`smui/notebook.py`, `run_cell`), in a namespace
of its own for each notebook; the worker loads the Pyodide packages its
imports name first (`loadPackagesFromImports`), and the engine writes each
open table's CSV, as File > Export CSV writes it, under the name the
reports' code reads (`<name>.csv`, from `util.code_head`), when that
version of the table is not there yet. matplotlib draws with
`smui/nb_backend.py` (Agg; `plt.show()` hands the open figures to the
cell's outputs). A report's code block runs the same way with a fresh
namespace each time, so a platform's code must run on its own: the
standard head (`util.code_head`, or `SM.report.codeHead` for code the page
writes), everything computed from `df`, and for a graph's block matplotlib
ending in `plt.show()`. HTML from an output, a cell's or a file's, goes
through `kvotSanitizeHtml`; images are `<img>`.

Every graph has a code block right under it (the chart tests find it as the
graph's next sibling) that draws it with matplotlib from the CSV, except
the interactive ones (the profilers). The head reads the CSV with
`keep_default_na=False, na_values=[""]`: missing is an empty field, as the
page writes it, and a level named None or NA stays that text. The time
series platforms return a graph's code as a recipe (its lines, with places
for the graph's size and colour and parts kept or dropped by the display
options) that the page assembles, so that a display option never refits.

`smui.tables` is the Tables platform's module: the notebook's list of
tables is `smui.table_names()`. A user-facing name in the package must not
be a module's name, or the module, imported at start, takes its place.

## Writing a platform

`smui/js/smui-p-distribution.js` with `smui/py/smui/distribution.py`
is the reference; copy its patterns.

### The Python side

A module registers its entry points; the page calls them by name.

```python
from . import data
from .registry import api
from .util import code_head, col, table as rtable   # the argument `table` would hide it

@api('oneway.anova')
def anova(table, y, x, rows=None, alpha=0.05, table_name='data'):
    df = data.frame(table, [y, x], rows)     # index = the page's row numbers
    ...
    return {'anova': rtable([col('source', 'Source', 'text'), col('p', 'Prob > F', 'p')], rows_out),
            'code': '\n'.join([code_head(table_name), 'print(...)'])}
```

- `table`, `rows` and `table_name` come with every call from a report;
  columns are passed by **name**. `rows` is `None` when the report uses
  every row of the table (a long list is slow to send); `data.frame` and
  friends take `None` as all rows. Arguments a function does not take are
  dropped by dispatch (with a line in the browser console), so a helper
  that needs no table need not declare `table` or `rows`.
- Python warnings reach the report under Messages from statsmodels;
  DeprecationWarning and FutureWarning go to the console only.
- `data.frame(table, names, rows, dropna=True, as_category=True)`: ordinal
  and nominal columns arrive as pandas Categoricals in the page's level
  order (ordinal ordered); continuous as float. `data.weights()` applies
  Weight and Freq.
- A time of day arrives as a float too, its seconds after midnight, and is
  computed with as any other number. Where the backend itself writes one
  into a text (a name, a label, a condition, the texts of a graph's code) it
  asks `util.is_time(table, name)` and writes it by `util.show_time(v,
  fmt)`, a statistic by `show_time_stat`; the code gets `util.CLOCK_CODE`
  and, for a colour bar or a 3-D axis, `CLOCK_AXIS_CODE`. (The two axes of a
  2-D graph are the page's: smui-axis.js writes them into the code.)
- A date arrives as a float as well, milliseconds since 1970: see *Dates*
  below.
- Return plain dicts; `util.clean` turns numpy into JSON, NaN into null.
  Report tables use `util.table(columns, rows)` with `util.col(key, label,
  fmt)`, fmt one of `num`, `int`, `p`, `pct`, `text`.
- Give every result its `code`: runnable Python that computes it from a
  CSV export of the table (`code_head(table_name)` reads it as `df`).
- Python warnings (convergence, singular fits) are collected by dispatch
  and shown under the report; do not silence them.
- A result for rows (residuals, scores) carries `rows`, the page's row
  numbers (`df.index`), so the page can link and save them.
- `models.build()` / `models.fit_ols()` and the tables in `models.py` give
  JMP's term names (`sex[F]`, `(x-12.3)*(x-12.3)`), effect coding and the
  standard report tables; use them for anything that is a linear model.
- Test natively: `smui/tests/test_<module>.py` with `backend.py`,
  checking against statsmodels or scipy called directly, or against
  published reference values (NIST StRD datasets, textbook examples).

### The JavaScript side

```js
SM.platforms.register({
  id: 'oneway', label: 'Bivariate Analysis', menu: 'Analyze', order: 20,
  info: 'p:bivariate', topics: { 'p:bivariate': { title, lead, sections } },
  about: 'one paragraph for the Help tab', uses: ['statsmodels.stats.multicomp.pairwise_tukeyhsd'],
  launch: { lead, roles: [{ key: 'y', label: 'Y, Response', min: 1, hint: 'required' }, ...], options: [...] },
  title: (spec, table) => 'Oneway Analysis',
  triangle: (ctx) => [ ...red-triangle items of the top outline ],
  async render(ctx) { ... },
});
SM.commands.register({ menu: 'Tables', label: 'Sort…', order: 30, action(app) { ... } });
```

A launch dialog's own part (`launch.extra(api, spec)` returning `{ el,
read(), recall(saved) }`) gets `api.selectedColumns()`, `api.state` (the
roles), `api.onRolesChange(fn)`, `api.showRole(key, on)` (a hidden role
takes no columns and is not checked), `api.setRequired(key, on)` and
`api.message(text, 'info')`; `position: 'top'` puts the part above the
roles, and `recall(saved)` runs before the roles are refilled. What `read()` returns beside `roles` and
`options` is kept in the spec; column ids anywhere in it are remapped when
a project is opened.

`render(ctx)` is called once per By group (the framework splits the rows);
it builds outlines into the report:

- `ctx.rows` the included rows of the group; `ctx.roles('y')` Column
  objects; `ctx.name('x')` a column's name for Python; `ctx.table`.
- `ctx.call(fn, payload)` calls the engine with `table` and `rows` filled
  in; results are cached per report, so a redraw is cheap.
- `ctx.outline(title, { parent, menu: () => items, key, closed, info })`;
  `outline.add(...nodes)`. A red triangle is a `menu` function returning
  items `{ label, action, checked, submenu, separator }`;
  `ctx.check(label, key, scope, default)` makes a toggling item.
- `ctx.opt(key, default, scope)` / `ctx.set(key, value, scope)` are the
  report's options (scope: a column id for per-column options); `set()`
  redraws the report, and `set(key, value, scope, { rerun: false })` does
  not (to set several options before one redraw). Options are saved with
  projects and kept by Redo.
  A scoped lookup falls back to the unscoped option of the same name (so
  one setting can apply to every column), which means unrelated options
  of one report need distinct names.
- `ctx.rt(table)` a report table (p-values as `<.0001*`, sortable, right
  click to copy or make a data table; with By, Make Combined Data Table
  joins the same table of every group). A column with `hidden: true` is an
  optional one the reader can show from the right-click Columns menu (as
  JMP's Std Beta or VIF); `opts.cellClass(row, column)` gives a cell its
  own classes (a minimum marked, a colour-map cell). A column
  `{ key, label, bar: 'count' }` draws a bar of the `count` column's
  values of zero or more in each row, its length the value against the
  largest in the table (Text Analysis's Count Bars): its heading is empty,
  `label` names it in Columns, and it is no data (`tbl._rt`, Copy Table,
  Make into Data Table and Sort by Column leave it out; Bootstrap on it
  takes the column it draws); Save Report as HTML, Print and Save Report
  as Word draw it. `ctx.kv(pairs)`, `ctx.note(text)`,
  `ctx.warn(text)`, `ctx.code(text)`, `ctx.row(...nodes)` side by side.
  Save Python Script collects the code of every call, and what `ctx.code`
  shows beyond that (code worked out in the page).
- `ctx.plot(traces, layout, { width, height, title })` a themed Plotly
  graph. Give a trace `rows` and it is linked: clicking or dragging selects
  rows, selected rows are highlighted, row colours, markers, labels and
  hidden rows are applied. `rows` is one row number per point; for a bar
  trace an array of row numbers per bar (the selected share is drawn over
  the bar); for a scatter trace whose points stand for groups of rows
  (subgroup means) an array per point (a point is selected when any of its
  rows is).
- Rows by number: a report's rows (`ctx.rows`, those of a trace, those in
  an answer) are numbered as they stood when its run began, and its table
  may be sorted, added to and deleted from after that. What a platform does
  to the table with them goes through `ctx`, which finds them where they
  are now: `ctx.select`, `setState`, `setColor`, `setMarker`, `saveColumn`.
  What reads the table at a press reads `ctx.values(column)` and
  `ctx.states`, not `column.values` and `table.state`. `render()` itself may
  read the table: a sort during a run begins the run again. `ctx.call` asks
  Python about the rows as they were, and says so where some of them are
  gone (Redo). `test-ui-late.py saves` saves everything that every report
  has to save, before and after a sort: a new platform goes on its list.
- What comes late: a file, or a table that Python makes, may come when its
  reader has gone on to something else. `const asked = app.asked()` is taken
  at the press, before the first `await`, and goes along to
  `app.addTable(table, { asked })`, `addUnique` or `openReport`: in front if
  the reader still waits, else into a tab behind with a note (a note of the
  platform's own gets its button from `app.toShow(table)`). A dialog's
  button gets the dialog: `if (!dialog.open) return false;` after the
  `await`, for one that was cancelled meanwhile. `app.current`, a selection
  or a field is read before an `await` and not after it.
- `ctx.saveColumn(name, { rows, values })` adds a column to the table.
  `ctx.saveFormula(name, expr, spec)` adds a live formula column in the
  page's formula language (smui-formula.js; a formula that does not compile
  throws and adds nothing): Save Prediction Formula and the saved scores and
  clusters use it, for every row whose inputs are present. Python writes
  the text with `util.formula_ref`, `formula_num` and `formula_str`.
- Column properties (smui-colprops.js, kept in table JSON, projects and
  Undo): `col.values` is what analyses see, a Missing Value Code as a
  missing value; the stored codes are in `col.coded` (`SM.table.storedOf`,
  `t.stored`, `t.storedValues`), the codes in `col.missingCodes`, and code
  that reads the CSV gets the line that masks them (`SM.engine.call` and
  `SM.report.datedCode`). `col.valueLabels` (`SM.table.labelOf`,
  `labelPairs`): `SM.grid.cellText` gives the label, `valueText` the value;
  the engine gets values, never labels (Python: `data.value_labels`,
  `level_label`, `missing_codes`). `col.profitMatrix` (`SM.table.profitAligned`;
  not sent to Python, so a platform puts it in its payload) and
  `col.preselectRole`. Set them with `t.setMissingCodes`, `setValueLabels`,
  `setProfitMatrix`, `setPreselectRole`.
- Times of day: a column with the format `{ kind: 'time', digits }` or
  `{ kind: 'time', short: true }` (08:30) holds seconds after midnight. What
  is in the units of such a column is shown as a time: its values, means,
  standard deviations and errors, differences, residuals and an RMSE.
  Coefficients, variances, sums of squares and tests are numbers. In a table
  a column gets `...like(col)`, a line of `ctx.kv` it as its fourth part, a
  number in a text is written by `asIn(col, v)` (all of `SM.report`). A
  graph's axis that is titled as the column is called has round times for its
  ticks by itself; another axis in its units says so with
  `...axesIn(col, 'yaxis')` among `ctx.plot`'s options, and one that is named
  after the column and holds something else (its ranks) with `clocks: {
  xaxis: false }`, or `clocks: false` for the whole graph. A saved column has
  its format by its name (`Predicted …`, `Residual …`) or by
  `formatLike(col, values)`; a form's number field with `column: col` is
  typed as the column's cells are.
- Names: every column and table name is on one line (`SM.table.cleanName`:
  line breaks and control characters become one space, runs of them
  collapse, the ends are trimmed), whichever way it comes in.
- Table scripts (smui-scripts.js): `t.scripts = [{ name, platform, kind,
  spec, idNames }]`, checked when a table is read (what does not fit is
  dropped); `kind: 'launch'` has the spec by column names and opens the
  launch dialog filled in (`SM.launch.open({ platform, table, recall,
  onOK })`), `kind: 'report'` a report's own spec with `idNames`, remapped
  by name when run. Change them with `t.setScripts(list)`;
  `SM.scripts.run(t, s)`, `SM.scripts.saveFromReport(report)`.
- Axis Settings (smui-axis.js) come with every `ctx.plot`: `{ key }` names
  a graph when its title and place do not, `axisCode(name)` gives a
  graph's code the lines for an axis, `axes` lets a platform keep the
  settings itself (Graph Maker), `plotMenu()` adds to the plot's
  right-click menu, and `axisSettings: false` turns them off.
  `axisAlso(name)` gives the axes of other subplots that share one (the
  box plot under Distribution's histogram): a reference line crosses them
  too, in the graph and in the code. Only a code block that ends in
  `plt.show()` gets the settings written in.
- A graph's size: every graph but those drawn with `fit: false` (a
  profiler's cells) or `resize: false` has a grip in its lower right corner
  (dragged, its arrow keys, a double-click for the report's size) and Size…
  and Default Size in its right-click menu. The size is kept in
  `spec.options.plotSizes` by the graph's key (`SM.axis.keyOf`), the
  graph's code draws its figure in the same proportions (its one
  `figsize`, `SM.axis.sizedCode`), and a platform that keeps its own size
  (Graph Maker's Graph Size) passes `sizer: { set(w, h), reset(), room(),
  width(), redraw(), over }`: what the grip calls when it is let go, the room
  there is for the graph, how wide it would be drawn now (it is drawn again
  where that is more than it was drawn at), and the element that the outline
  of a drag is laid over. The room a graph fits into is measured past a
  parent that only hugs it (a box of a graph and its code, Graph Maker's
  column between its zones), so a graph made narrower by a narrow window
  grows back. In the saved document, which Print prints too, a graph wider
  than the page is made as small as the page needs.
- A platform's own `Plotly.restyle` of x or y goes through
  `SM.report.restyle(gd, update, traces)`: Plotly 2.27 guesses the axis
  types again after such a restyle (a Pareto's causes that look like
  numbers became a linear axis, a date axis a number axis), and this one
  gives the types the graph was drawn with, and each axis's range.
- Table text in code: a comment that writes a level, a value label or any
  value from the table wraps it in `SM.util.oneLine` (Python:
  `util.one_line`), and a string literal always escapes it (`JSON.stringify`,
  `repr`), since a line break would end the comment and the rest would be
  code. `SM.report.unbroken`, which every code block and the report's
  script go through, is the net under that; `test-ui-hostile.py` runs every
  platform on a table of such values.
- A platform may add an example table of its own with
  `SM.io.addExample(key, { label, about, make })`, `make()` returning an
  `SM.Table`: simulated with `SM.util.rng(seed)`, never a real dataset
  that is not ours. It shows in File > Examples and on the Home tab, and
  `smui.html?example=<key>` opens it.
- `ctx.reason` says why the report is drawn: `'redo'` (first run, Redo,
  an option changed) or `'theme'` (the same results redrawn in the other
  theme). A platform that changes the table while rendering (colours rows
  by cluster) does it only when the reason is not `'theme'`.
- `scattergl` traces fall back to `scatter` where WebGL is missing
  (`SM.report.hasWebGL()`). Text from a table that goes into Plotly's
  text, hovertext or labels goes through `SM.report.plotlyText()`, which
  escapes the little HTML Plotly reads and the `%{` a hovertemplate would
  take for a placeholder. `ctx.plot(..., { rowColors: false })`
  for a graph coloured by a column of its own; `rowsScale` may be one
  number per bar. Mark builder controls `data-noexport` to keep them out
  of Save Report as HTML. Graphs are drawn no wider than the room there is
  (their parent's content box) and follow the window as it narrows; `fit: false` keeps a graph's width
  (it then scrolls inside the report).
- Help for every input: a launch role or option may carry `help` (a sentence
  or two: what it does, when to change it, what the default means); a
  platform's `extra` part may return `help: [[field label, text], ...]` (or a
  function giving that, for fields that come and go); an `SM.ui.form` field
  may carry `help` (or `hint`, which is also shown under the field). The
  dialog's (i) then shows the platform's topic followed by Roles, Options
  and the extra part's fields, or a form's Fields. Controls inside a report
  (a Model Launch panel, Graph Maker's properties) are explained in their
  outline's (i) topic, with a `choices` section; a topic may be a function
  (`SM.info.get(key)` gives a registered topic). Text may use `code` and
  **bold**, nothing else.
- Documents: Save Report as HTML, Save Report as Word and Print… take the
  report's open outlines. Buttons, inputs, selects, (i) slots and anything
  marked `data-noexport` (a Model Launch panel, Graph Maker's zones) are
  left out; a graph becomes an image drawn in the light theme; an inline
  SVG diagram gets its computed paint written in (`SM.report.paintedSvg`,
  the dark theme's colours mapped to the light ones), without elements of
  `role="button"`. The browser's own Print prints the report in view: the
  page's print rules hide the frame, and before printing whatever is wider
  than the paper (a graph, a table, a profiler grid) is scaled to fit it.
- Phones: at 760 px and below a dialog is the whole screen (above the
  site's header, whose menu button steps aside while one is open; it does
  not move), the (i) panel too. HTML drag and drop does not start from a
  finger, so smui-touchdrag.js turns a touch held still for 320 ms and then
  moved into the same drag events a mouse sends (with a stand-in
  dataTransfer), scrolls the box under the finger near its edges, and puts
  dragged text into a text field at its cursor: any `draggable="true"`
  item inside `.sm` or a dialog works by touch with no code of its own.
- The engine's start (smui-engine.js): a browser without WebAssembly or
  module workers gets a plain message at once; while loading, the status
  line shows the time taken, and past `SLOW_AFTER` (90 s) the home page
  says what may hold it (a firewall, proxy or blocker on cdn.jsdelivr.net;
  an old browser or too little memory) with Restart and What it is doing,
  since a stalled download or a worker killed for memory sends no error.
- Loading: smui.html's own scripts are `defer` (fetched together, run in
  their order once the page is parsed; one after another they took a
  phone's latency 48 times over), Plotly is `async` (graphs asked for before
  it comes are drawn when it does), and the app is made at
  DOMContentLoaded. A new script gets `defer` too. Code that needs the app
  at load time waits for it with `SM.whenApp(fn)`, not a timer. Until the
  app takes it away, `#smApp > .sm-boot` stands in: the frame and a
  "Loading the workbench" line.
- A platform's own list that takes columns (Fit Model's Construct Model
  Effects, Multiple Imputation's effects) calls `SM.launch.acceptColumns(el,
  table, onDrop)`, so that columns dragged from the dialog's column list land
  there as they do on a role. Dialogs close only by their buttons, the × and
  Escape: a click beside one makes it flash.
- A list or zone whose items can be dragged out again (the role lists,
  those effects lists, Graph Maker's and Tabulate's zones) is also a
  `SM.launch.place(el, cfg)`, inside a `SM.launch.dropArea(scope)` (the
  dialog or the builder): an item dragged onto another place of the scope
  moves there by that place's rules (`refuses` says why not), onto an item
  of one takes its place, along its own place changes the order, and let go
  anywhere else in the scope is taken out; only a drop does anything (a
  cancelled drag leaves all as it was). Such a drag also carries
  `SM.launch.PLACE`: a handler of drops from a column list tests
  `SM.launch.fromPlace(ev)` and leaves those alone, whatever order the
  handlers run in.
- Reports can be seen side by side (smui-dock.js): a report's view moves
  in the page when its tab goes to another group, and its room changes with
  the bars between groups. Draw for the room there is (the reports already
  fit their graphs on a resize), find the report's own elements from
  `rep.body`, not with `document.querySelector` (with two groups there are
  two views on show; the one in use is `.sm-group.is-focused`), and keep no
  element's scroll position yourself: the groups keep them.
- Lists whose items can be selected together (role lists, effects lists,
  a filter's levels) take clicks through `SM.util.listClick(ev, id, ids,
  sel, mark)`: a click selects one (again on the only one: none), ctrl/⌘
  adds or takes away one, shift the sweep from the item clicked last.
- What a press or a typed value changes is changed in its place (a class,
  `aria-pressed`, a count), not by building the panel anew: that takes the
  keyboard away, and loses a press or a text that is under way when an
  analysis ends. Where all of it is built anew after all, the keyboard goes
  back to the control it was at (`renderFilter` in smui-report.js does it by
  `data-at`). Buttons that belong together are one stop of the Tab key
  (`oneStop` there).
- Graph selections: a handler of `plotly_selected` returns at once while
  `plot.quiet` (the row states are being drawn: Plotly's full redraw
  announces a kept selection box again, and taking that for a new selection
  redrew without end), and selects inside `plot.own(() => ...)`, so that the
  redraw keeps the graph's own box; a selection from elsewhere clears it.
- Everything is built with `SM.util.el()` (text nodes only). Never put
  table-derived text into `innerHTML`: a table from a file is untrusted.

A platform's report must work in both themes (use the CSS variables of
kvot.css, and colours that read on both; `SM.report.BASE`, the points'
colour, is a lighter blue in the dark theme), at phone width, and with By.

### Dates

A column of dates (its format is `{ kind: 'date' }` or `{ kind: 'datetime' }`)
holds milliseconds since 1970, UTC, and the engine computes with these
numbers. What a report gives in the units of such a column is one of two
things, and the platform says at each place which:

- a place in time: a value, a mean, a quantile, a limit, a prediction. It is
  written as a date, 2024-09-20 04:19. In a table that the engine made it is
  named in the options, `ctx.rt(table, { units: [col, 'mean', '~sd'] })`, and
  so is a line of `ctx.kv`; a table's column made in the page gets
  `...like(col)`, a text `asIn(col, v)`, an axis `axesIn(col, 'yaxis')` (one
  titled as the column is called has it by itself);
- a length of time: a standard deviation or error, a range, a difference, a
  residual, an RMSE, a slope. It is written in days, or for a column of dates
  with times in the unit that its reach asks for (`SM.dates.spanOf`):
  `...apart(col)`, `asApart(col, v)`, and a ~ before the name. Of a
  model whose response is a date the intercept is a date and every other
  estimate a length of time: `estimatesLike(y)`, `estimatesIn(columns, y)`,
  `estimateText(y, term, v)`.

For a column of times of day both write a time, and for any other column a
number, so a platform marks its places once and asks nowhere what its columns
hold. Sums, sums of squares, variances, covariances and spectral densities
stay plain numbers. Densities over dates are by the day (`densityIn`;
`util.density_unit` in the engine). Where every row of a table is about a
column of its own there are `likeIn(table, key)` and `apartIn`; a number that
is neither, such as a slope of one date over another, may bring a format of
its own, `{ text(v) }`.

- Saved columns: a length of time stays a number of milliseconds in the
  report's own table, as a formula there has it, and the column's notes say so
  (`formatApart`, `inMs`); in a new table it is in days, as its name then
  says, `Std Error (days)` (`columnApart`).
- Questions: a form's number field with `column: col` takes a date, with
  `apart: true` a length of time (`6 h`, `7 days`; a bare number is in the
  unit that its label names), with `apart: 'step'` the width of a bin, which
  may be `1 month`. A field that a report makes itself gets
  `SM.dates.fieldStyle(col)`, the room that a date needs.
- Axes and bins: an axis of dates is an axis of numbers whose ticks the page
  sets, at the first of a month, a Sunday, a whole hour (smui-axis.js), since
  Plotly's own reads a number in the browser's time zone. Only the Time ID of
  the time series platforms is on an axis of Plotly's, which is given UTC
  text. A step (`SM.dates`) is a number of milliseconds, or `'M3'` for three
  calendar months; `SM.report.niceBins` gives bins of whole days, weeks or
  months. A pattern in two directions (contours) has steps of equal length,
  so of days.
- A model counts a date among its regressors in days since 1970, and its
  report says so (`daysNote`): `I(v1 / 86400000)` in a formula
  (`util.unit_of`), a vector of units for the engines that take a matrix
  (`util.units_of`). Beside a column of ones a number near 1.7e12 costs a
  solver its digits, and a slope by the millisecond says nothing to anybody.
  The response stays in milliseconds. A curve (Fit Curve) counts from the
  first date; clusters, maps and neighbours of columns as they are count a
  date in days.
- In the engine `util.shown(table, name)` is the function that writes a
  statistic of a column into a text, with `apart=True` a length of time, None
  for plain numbers; `level_text` writes a level, `formula_value` a value in
  the text of a formula: `Date DMY(1, 3, 2024)`, `Time HMS(8, 30)`. For the
  code shown there are `stat_code`, `level_lines` and `level_index`.
- The CSV file has a date as text; the line that makes the number of it again
  is put into the code by dispatch (above). A function whose code reads such a
  column as text names it under `csv_text` in its result.
- Not offered for dates and times: a count's distributions (Poisson, Gamma
  Poisson, Test Rate), and what multiplies a date (Box-Cox, multiplicative
  seasons, a MAPE).

### Numbers of any size

What a platform finds may not depend on the unit of a column, nor on how far
from zero its values lie. test_units.py asks for it with numbers some million
times larger or smaller and a million away from zero, test_precision.py with
numbers a trillion times larger or smaller and a thousand million away from
zero, as a time in seconds since 1970 is, and test_extremes.py against
references of its own. Much of what the platforms call does depend on both:

- Least squares: statsmodels' pseudoinverse leaves out what is under 1e-15 of
  the largest singular value, a cube of thousands beside its intercept:
  `models.sized(mod)`, `rank`, `pinv` and `lstsq` work with each column in
  units of its own size. Its joint tests (`wald_test`, `f_test`, a robust
  `fvalue`) invert a covariance of such columns: `models.wald`, `whole_wald`.
- A design in units of its own: `models.own_basis(X)` gives the matrix T for
  which the columns of X T are orthogonal and of mean square 1. Every search
  and every inverse keeps its digits there, and estimates b with the
  covariance V on X T are T b and T V T' on X. Each of these gives T where
  statsmodels is not right with X as it is, and else None: `own_units` for its
  maximum likelihood fits (they start every slope at 0.001 and stop by the
  parameters' sizes), `glm_units` for its generalized linear models (columns
  are left out of the reweighted least squares) and `newton_units` for Logit
  and MNLogit (the 1e-10 they add to the Hessian's diagonal holds a small
  slope where it starts). `models.OwnFit` reads the results of such a fit on X
  again, and `own_units_code` writes its lines in the code shown.
- The same idea elsewhere: the quantile and ordinal fits, IV regression,
  MANOVA, the regressions of the imputation (`mi.own_draws`), the VAR and VECM
  (`multits._own`: the squares of the levels are in their equations) and the
  mixed models, whose engine takes out of each column its part on those before
  it, since their products go up to the fourth power of a column (`own()` in
  mixed.py; covariance parameters are kept in both coordinates, as the one
  does not give the digits of the other).
- GEE stops by the length of the score, whose size is that of the columns
  times the response's: `fit_model._gee_ctol`, `_gee_fit`.
- scipy's `least_squares` takes steps of 1.5e-8 of a parameter that is taken
  to be 1 at least: Fit Curve and Nonlinear search in units of each
  parameter's size. The time series fits work on (y − mean) / SD where a
  series is outside `timeseries.PLAIN`, and give the likelihood in y's units.
- `ETSModel.fit` stops short of the best fit for about one series in ten:
  `timeseries.ets_search` begins from four places and takes each search up
  again until it gains nothing. The structural models with a cycle start from
  several periods.
- `RollingOLS` adds a row and takes one away, and notices a window whose design
  is singular (a factor with one level in it) only where its numbers cancel
  exactly: `fit_model.full_rank` tests every window.
- Elastic nets: with an L1 and an L2 part the fit depends on Y's unit unless Y
  is divided by its SD, as glmnet does it: Penalized Regression, Fit Many
  Models and Term Selection do. Coordinate descent comes near its end slowly
  where terms are highly correlated, and statsmodels' `fit_regularized` keeps
  a coefficient at zero that was zero after two sweeps:
  `fit_model.exact_lasso` and `exact_fit` take the last steps, in the report
  and in its code.
- scikit-learn's trees hold X as float32, take two values 1e-7 apart for one
  and leave a node alone whose variance is under 2.2e-16:
  `predictive.tree_units` gives them columns in units of their own.
- Distributions: the normal, lognormal, exponential, gamma and Poisson by
  their formulas, the others fitted to values about 0 with an SD of 1; a
  parameter at its bound has no standard error. The Gamma Poisson's λ is the
  mean, and its σ the root of one equation (`_negbin`); a search stops beside
  the top, and has wrong standard errors where the counts vary no more than
  Poisson counts and σ is at its bound 1: there the fit is the Poisson's.
- Tests on ranks: 1.3 − 1.2 and 1.2 − 1.1 are a tie in decimals and none in
  the computer: `util.alike` rounds such differences.
- Generalized linear models: leverages by the expected weights, as R has them
  (`get_hat_matrix_diag(observed=False)`). Contour and Surface Plot
  interpolate in the units of the graph's sides, not of the columns
  (`griddata(..., rescale=True)`), and lowess has a spread of X under a
  millionth for none (`util.lowess_units`).
- `util.smoothing_spline` in place of scipy's `make_smoothing_spline`, which
  loses its digits where two X lie close together; `stats.nct.cdf` gives nan
  far out, where the answer is 0 or 1; a Bayes factor is added up by its
  logarithms, since the likelihoods in it leave the range of a double.

Counts have no unit, but may be in the millions. counts.py has the
log-likelihood of each of its models with its exact first and second
derivatives (`count_rows`, `count_loglik`), without the difference of two
gamma functions, in which nothing is left of a small dispersion. By them it
judges where a search of statsmodels ended (`_standing`: how many standard
errors below the top) and goes on itself where that is not the top (`climb`,
`count_fit`), and by them it has the covariance: statsmodels 0.14 leaves the
block between the two parts out of a zero-inflated Poisson model's second
derivatives, and its standard errors are too small wherever a zero can be of
either kind (`zip_cov`); those of the other zero-inflated models and of the
hurdles come from differences. Fit Model's negative binomial is the same fit;
its α is searched on a log scale, and is 0, a Poisson model, where the counts
are not overdispersed. The generalized Poisson's tails are summed outward
from the count, by an integral where thousands of counts are alike
(`_gp_ends`), and the power of an exact test is worked out at the sizes where
its critical count changes (`power._smallest_exact`).

Fisher's exact test of a table larger than 2×2 is an estimate in scipy, from
other random tables each time. `bivariate.fisher_exact` adds up the tables
that are no more probable than the one given. It deals the columns into two
halves, which are independent once the row sums of the one are given, lists
the values of log P of each and puts them together by cumulative sums: the
work grows with the tables of a half and not with those of the whole. It may
take 4 million steps, less than a second in a browser. `_fisher_work` tells
beforehand which tables have no hope of that, by the volume of the ellipsoid
that the more probable tables fill; they get `fisher_simulated`, with a fixed
seed and a standard error, where the counts are few or the chi-square is
suspect (`_fisher`). Two tables whose probabilities differ by less than one
part in ten million are equally probable, as in R: where two groups have a
hundred million rows each, tables that mirror each other differ by less.

Where every count of a level or a range is zero, the likelihood of a count
model has no top: the logarithm of the mean there runs to minus infinity, and
so do the estimates of the zeros where a probability runs to 0 or 1. All other
estimates have their top. `_endless` tells such a direction from one that is
only badly determined by going there: no probability may change 5 units of the
linear predictor further or back, and nothing may be gained 45 units away.
`_standing` then judges the others by themselves, and gives those at infinity
a standard error large enough to say nothing and small enough to leave the
others their digits (`FLOOR`); the report warns of them, since Wald's test sees
nothing of a treatment without a single count. In the count part of a hurdle, which
sees only the counts above zero, such a level is not there at all ('idle').
And a zero-inflated search can stop where all zeros of the level are put down
to the zero part and its mean stays in the hundreds: `count_fit` begins a
second time from a Poisson model of all counts.

The probabilities of such a fit are those of a mean of all but 0. A hurdle
divides by P(Y > 0), which is then lost beside 1: `Dist` has it by
`expm1`, the negative binomial by mean / size and not by scipy's
size / (size + mean), and the shown code does the same where a mean is below a
millionth (`_near_0`). Of statsmodels' two tests for excess zeros one takes
the difference of what is then all but equal, and the other overflows for
means above 709: `_zero_tests` has both statistics without either.

The covariance parameters of a mixed model have units and edges of their own
(mixed.py):

- AR(1) and the spatial power type give rho, the correlation at one unit of
  distance. By a unit much longer than the distances rho has hundreds of
  zeros, so the engine has the distance r over which the correlation falls to
  1/e, exp(-d / r), and the reports say rho for it (`_Par.said`). Between
  times that are whole numbers AR(1)'s rho may be below 0 too: `_serial` tells
  from the times whether rho itself is a good parameter (visits 1, 2, 3 ...)
  or whether the search takes both sides of 0 (`_starts`).
- Where the likelihood is highest without any correlation, a range and a
  nugget are no parameters of the model (`_uncorrelated`): the fit ends at the
  model without them, and a note says so.
- A variance at 0 and random coefficients correlated ±1 are the edge of what a
  covariance matrix can be. The search goes by the elements of its Cholesky
  factor (`_Trans`), which are no more special there than elsewhere.
- The information, from which the degrees of freedom come, is a difference of
  scores at four points, in steps of a thousandth of a parameter's standard
  error (`_Engine.steps`, `_numeric_obs`). Steps by the parameter's size are
  too long where subjects are far apart and the correlation within them is
  0.9999; test_mixed.py works such numbers out in 50 digits.
- Where rows are correlated all but 1 the digits run out all the same, and a
  note says that (`_at_edge`).

The code shown gives the report's numbers too: it stays the plain call of the
library wherever that is right, and has the lines of these functions where it
is not (`uneven`, `wald_uneven`, `plain_spline` tell). `util.source_of(f, …)`
puts functions into a code as they stand here; they then need nothing of their
module but numpy and what the code imports.

Numbers of which the first six digits are all the same (1712345001 and
1712345002, metres north of the equator, levels 1001.001 and 1001.002) are
written with the digits that tell them apart, and only those get more than the
usual ones:

- `SM.util.digitsFor(most, apart)`, in the engine `util.digits_for`, says how
  many; `digitsOf(col)` and `column_digits` say it of a column, 0 or `{}`
  where the usual digits do. `like(col)`, `asIn(col, v)`, `axesIn` and
  `ctx.rt`'s `units` (Dates, above) follow it, and in the engine
  `util.in_units`; a platform that marks its places for dates has marked them
  for these. A table's estimate that is ten thousand standard errors or more
  from zero gets the digits that its standard error leaves.
- `fmt(v, { sig, far: true })`, `util.number_text(v, sig, far=True)` and the
  `fmt(v, sig, far=True)` of a code shown write all of them in the exponent
  form too, which has five at the most without `far`.
- An equation has the coefficients' digits by which it gives what the fit
  does, `SM.util.equationDigits` and `util.equation_digits`: its term and the
  intercept nearly cancel.
- The name of a level is a key: `util.level_label` has ten digits, or all the
  fifteen of a number from 1e9 on.
- Long labels need room: `SM.report.rowLabels` for the names at an axis,
  `smaller(name, room)` for the title of an axis, `SM.dates.fieldStyle(col)`
  for a field.

### Predictive platforms (scikit-learn)

Pyodide ships scikit-learn 1.8.0 but the page does not load it at the
start: a function that needs it registers
`@api('partition.fit', packages=predictive.SK)` and imports `sklearn`
inside its body; the worker loads the package before the first such call
(the status button says so). Do the same for any other extra package.

- `predictive.prepare(table, y, x, rows, weight, freq, validation, portion,
  seed, missing, coding)` gives `P`: `P.X` (continuous columns as they are;
  a 0/1 column per level of a categorical one, or `coding='ordinal'` its
  level number; Informative Missing: the training mean plus a Missing
  column, a missing level its own column), `P.target` (a number, or the
  level index), `P.levels`/`P.labels`, `P.w` (weight x freq), `P.sets`
  (0 Training, 1 Validation, 2 Test: from a Validation column, or a
  seeded validation portion), `P.train()`, `P.proba(model, X)` (every
  level, in the table's order), `P.encode(frame)`, `P.features` and
  `P.groups` (the X columns of each factor), `P.notes`, and `P.code()`, the
  lines that build the same `d`, `X`, `y`, `w`, `sets` from a CSV export.
- `predictive.report(P, fitted)` (fitted: predictions, or an n x levels
  probability matrix) gives the Measures of Fit per set, the confusion
  matrices, ROC and lift curves, or actual by predicted;
  `predictive.contributions(P, per-feature values)`, `predictive.saved(P,
  predict, proba)` for Save Columns, `predictive.cached(kind, table, rows,
  spec, build)` for the fitted model (the profiler and Save reuse it).
- A predicted probability should never be exactly 0 or 1 when the method
  allows otherwise (JMP's Partition adds a prior to its leaf rates): the
  log-likelihood measures clip at 1e-15, and a 0 on a validation row
  makes them huge.
- `profile.expose(area, build, packages=predictive.SK)` registers
  `<area>.profile`; build(table, rows, **spec) returns
  `predictive.predictor(P, model)` (or any `profile.Predictor`). The page
  draws it with `SM.profiler.render(ctx, parent, { sources: [{ fn:
  '<area>.profile', payload }], scope, option })`.
- `SM.predict.roles()` (Weight, Freq, Validation, By), `SM.predict.options()`
  (Validation Portion, Informative Missing, Random Seed),
  `SM.predict.payload(ctx)` (the seed is drawn once and kept with the
  report when none is given), and the report blocks `measures`,
  `classification` / `classificationItems`, `actualByPredicted`,
  `contributions`, `saveItems`.
- Everything random takes the report's seed (`random_state`), so a redraw
  and the shown code give the same model; `n_jobs` stays 1 (one thread).
- Decision Threshold for any platform's two-level probabilities (Fit Model
  and Bivariate Analysis logistic, Discriminant, Model Comparison, Uplift): Python
  `r['threshold'] = predictive.threshold(y, prob, levels, sets, w, rows,
  head=...)`, and the page `SM.predict.threshold(ctx, parent, r.threshold,
  { scope, prefix, probName, save, yCol, title })` with
  `SM.predict.thresholdItem(ctx, scope)` for the red triangle; each By group
  keeps its own threshold (`SM.predict.thresholdOption`). The platforms
  under `SM.predict` get it with `classification` or `decisionParts`,
  with Group Metrics (`predict.groups`).
- A Validation column with 4 to 50 values holds K folds: `prepare()` gives
  `P.folds`, `P.k` and `P.fold_values`, and `predictive.fold_masks(P)` and
  `predictive.crossvalidate(P, fit_predict)` use them; a platform that
  crossvalidates takes the folds when there are some.
- The profiler's red triangle has Desirability Functions, Maximize
  Desirability, Set Desirabilities, Remember Settings and Assess Variable
  Importance for any source exposed with `profile.expose` (one model):
  expose also registers `<area>.maximize` and `<area>.importance`, whose
  own arguments are `des`, `max_seed`, `imp_method`, `imp_n`, `imp_seed`.
  A predictor may carry `data` ({factor: values}) for resampled inputs;
  `predictive.predictor` fills it from the training rows.

### Bootstrap

Any report table (and two-column table) has Bootstrap in its right-click
menu: the report's rows are drawn again with replacement and the platform
renders again on each sample in a headless `ctx` (`ctx.headless`,
`ctx.resampled`): `ctx.plot` draws nothing, `ctx.set` and
`ctx.saveColumn` do nothing, calls skip the cache and the Python script.
So a platform's render must get everything a table shows from its calls
and options, not from side effects; it may test `ctx.headless` to skip
work no table needs. The table is found again by its outline titles and
its place, its rows by their text columns.
  A long fit prints `smui:progress <what> <done> <total> [words]` lines (the
  engine turns them into 'progress' events, with the call's owner: the
  report whose `ctx.call` made it). Every report's bar shows a run longer
  than 0.8 s (`Report._progressBegin`): a bar, the words ("Fitting the
  Weibull distribution", shown as "… (3 of 12)") or the counts of its own
  calls' lines, the time gone, and Stop, which restarts the engine; the
  report then says it stopped, and its other By groups are not analysed.
  Words that are a number are not shown. Fit Model's mixed fits tag theirs:
  `reml:<tag> <iteration> 250 <−2LL>`, `remlinfo:<tag> <done> <total>` and
  `rspl:<tag> <iteration> 100`, the tag being `fitmodel.mixed`'s `progress`
  argument, and show them in the bar themselves, with their own Stop: an
  element of the bar marked `data-progress` makes the core's step aside.
  Edit > Undo takes back a report's changes: a run that starts from another
  spec than the last run's is a step (named by the menu item chosen since),
  put back with `Report.restoreSpec` and run again. A platform that keeps
  state in the spec without a run (Graph Maker's `gm`; a graph's size,
  the code shown) is left out of it (`UNDO_SKIP` in smui-report.js); one
  with its own undo sets `report.localUndo = { label, can(), undo() }`,
  which Edit > Undo and ctrl/⌘+Z use first while its report is in front.

## What the core test checks

`test-ui-profiler.py` (32): the shared profiler on GAM: Desirability Functions, Maximize Desirability against `gam.maximize`, Minimize, Remember Settings, Assess Variable Importance against `gam.importance`, a project, Fit Model's profiler of two responses weighed together by desirability (against `fitmodel.maximize`), dark theme, phone width. Fit Model, GAM, Count Regression and the predictive platforms use the shared profiler.

`test-ui-bootstrap.py` (58): the right-click item, the dialog, progress and Stop, samples against the backend on the same rows, a two-column table with BCa, a By group, the report left untouched, a project, dark theme, phone width.


`test-ui-notebook.py` (49): Python > New Notebook; code typed with real keys runs on Shift+Enter (the table is the CSV file the reports' code reads) and Ctrl+Enter; `smui.table()` with the modeling types as dtypes, a date column as datetimes, a table opened later there as a file too; `smui.new_table()` into the page; a report's code run in a cell gives the report's mean; figures as SVG and, with many points, PNG; an HTML output sanitised (no script, image or javascript: link); tracebacks; Run All stops at an error; Markdown text cells (only http(s) links); top-level await; `%matplotlib`, `%time` and `%pip`; Restart; .ipynb and .py both ways, an .ipynb from elsewhere opened without running and sanitised; a project with its notebooks; a report's code block edited, run with Shift+Enter (its output under it, the report's layout kept), Reset and Close; Notebook and Save > Open Script in Notebook; the editor's keys (Enter's indent, Tab and Shift+Tab, Ctrl+/, Backspace in an indent, Undo), its colours; closing a notebook with changes; the editor in a report's code block, its two layers alike (a selection on the text); a date column in Graph Maker's smoother and a Bivariate graph, their code run and the page's curve; dark theme and phone width.

`test-ui-jsl.py` (24): Python > JSL to Python; the page's own sample converts (the table read as the reports' code reads it, a formula column as pandas, each analysis as its report's code on the script's table, the imports once at the top); what did not convert as a comment and a note with its line, a click on which shows the line; Open in Notebook runs clean, graphs too, and gives the report's mean; Open the Reports Here opens the four analyses with their options (Fit Line, Means/Anova, t Test); a table that is not open, a column the script makes, a syntax error (the lines after it still convert), a Where() and its mean; a dropped .jsl file; Ctrl+Enter; phone width.

JSL to Python: `jsl.convert` returns the script with a marker line where each analysis goes and a step for it (the page's platform, roles and options by column name, the script's table variable, a Where as a Python mask). The page maps the names to ids (`SM.specs.remap`), runs the report out of sight, and puts its code at the marker: imports to the top, `df = pd.read_csv(...)` as `df = <table variable>` (or `.loc[<where>]`), and without the lines that drop the rows the page's report left out (the script picks its own rows). The order of JSL's operators is the Scripting Guide's Table 5.3; the Syntax Reference has none.

`test-ui-dock.py` (92): the work area's tab groups (smui-dock.js). One group at the start and the Help text on a hidden shelf; the box and the bar that show where a dragged tab would go (each edge of a group, its own middle refused, a place on a strip), and a tab's drag does not mark the places that take columns; tabs dragged with the mouse (Chrome's drag interception): to an edge (a new group there, the room shared, the moved report still scrolled where it was), to the bottom of another group (a split the other way), onto another strip (the group left empty goes, and the split left with one part), along a strip (the order), onto its own group's middle (nothing); a click in a group makes it the one in use; the arrow keys stay in a strip and ctrl+shift+arrow moves a tab; the context menu's Split (off, and why, for a lone tab), Move to Group and Join All Groups; the bar between two parts (dragged, held at 150 px, a double click, ArrowDown, its role); new tabs and Help open in the group in use, new tabs before Help; the Help text back on its shelf when closed; closing tabs and the groups they leave; a hidden view whose group moved keeps its scroll position; a text field under a dropped tab takes nothing; the page's print shows the group in use; a project saves its layout and opens in it again (an older file without one as before); at phone width the groups stack, no new ones are made, and a tab held by touch moves between them; the bars by a finger (groups side by side, one above the other, and stacked on a phone): as far as the finger goes, taken hold of beside them, two quick taps for equal parts, a short drag that presses nothing (to a browser it is a tap as well, which goes to the nearest cell or tab), and no button, tab or field under the room they have for a finger.

`test-ui-dnd.py` (123): a column dragged out of the place it was dropped on, with the mouse (Chrome's drag interception) and by touch; what the page shows during the drag (the item dimmed, the place that takes it, the item it would replace or the side it lands on, the places that refuse it dimmed, the Remove label by the pointer) and after it. A launch dialog (Distribution): moved between roles, reordered both ways, put in place of another role's column, refused by a role that does not take its modeling type (and the dialog says why), taken out on the column list and on the lead, left alone by a cancelled drag and by one let go beside the dialog, a list drag still as before, a role's button taking a column from another role or from the list; the report has the roles the drags made. Fit Model's effects (reordered, one taken out, a crossing refused by every role, a column from a role and back) and the Effect Tests in the new order; Multiple Imputation's effects and its pooled model; Graph Maker (between zones in one Undo step, a refusing zone, reordered, replaced, taken out on the list and on the graph, cancelled, let go outside; every point of two Y columns with Group X inside its panel); Tabulate (columns to rows, reordered and nested, the analysis columns reordered, replaced, taken out; the table computed again); the (i) texts; a phone (touch emulation): the carried item, the label, a touch cancel.

`test-ui-hostile.py`: a table whose levels, value labels, texts, table name and a column name carry a line of Python behind a line break (`\n`, `\r`), a closing quote, braces, triple quotes or a trailing backslash; every platform run on it twice (the roles filled from its columns: once with By, once with a nominal response and the optional roles; the options a platform needs before it fits, such as Neural's model and Explore Outliers' methods), a few Graph Maker and Tabulate layouts; every code block and every report's script parsed with Python's `ast`: each parses, and no `INJECTED_*` name is code. Then `SM.report.unbroken` by itself: a value with a line break written as it is into a comment goes on one line, an escaped literal and plain code are left alone, and 20,000 long texts cost milliseconds. `python3 test-ui-hostile.py fitmodel text` runs only those platforms.

`test-ui-scripts.py`: table scripts; a DOE split plot's Model script opens Fit Model with its random effect, by a real click; Save Script to Data Table and the script run back (the same outlines, a closed one, the numbers), replaced by name; Rename and Delete by a real right click, Undo and Redo; a column renamed inside the scripts; missing columns; projects and Save Table; a hostile table JSON; names kept on one line (a CSV header, a JSON table name, a pasted line break); a JMP table's JSL scripts (JMPReader.jl's compact_UInt8.jmp with its script block rewritten in place, from `local/jmp/`): listed with their JSL mark, an analysis run into its report by a real click, an Open() of a file into JSL to Python, Show JSL, Save Table, a hostile JSL script, a column rename; dark theme and phone width.

`test-ui-io.py` (12): tables read by File > Open (`SM.io.readFile`, smui-io.js): a CSV table of 200,000 rows (the widest row, once spread into Math.max, ran past the stack at some 125,000); workbooks whose rows and cells leave out their place (`r`), as the format allows, each value where it belongs; a value in Excel's last row; a value in column XFD, without the empty columns before it; a row with a value in all 16,384 columns, whose names are made unique without gathering them again for each (smui-table.js; the work counted, not timed); a formatted empty cell at XFD1048576 stretching nothing; a cell past XFD, a row past 1,048,576 and values over more than 10,000,000 cells from A1 refused and said, and a workbook's other sheets opening, their notes saying which was not read.

`test-ui-graphsize.py` (40): the size of Graph Maker's graph, which Graph Maker keeps itself. The graph stands between its zones, in a column as wide as the graph, and the room for it was once read off that column: it could be made narrower and never wider. Its corner is dragged with the mouse, wider, past the room that there is, narrower and wider again: the graph is as wide as the outline that followed the pointer, which nothing cuts off; its zones stand as far beside it as before, and what stands furthest right can be brought into view and pressed; where the window is too narrow the zones scroll sideways with the graph, and the page does not. Dragged taller only, its width goes on following the window. Then Undo, a double-click on the corner, its arrow keys pressed faster than a graph is drawn (the new graph's corner has the keyboard, and stays in view), Graph Size… in the red triangle's menu, the window made narrower and wider with a width given and with none, a graph made behind another tab, one opened again with its report, Start Over, the graph without the control panel, and a phone. The saved document, in a frame as wide as a sheet of paper, has a graph of 1400 pixels made as small as the paper needs, in its proportions, and one that fits as it was; another report's graph, in a row with its table, is made smaller too. `python3 test-ui-graphsize.py corner keys` runs only those parts.

`test-ui-manylevels.py` (141): first 60,000 values of each of t, F, beta and the binomial in a new page, none missing (`webkit.py`, for Safari's engine); then a column with 1500 levels, which held the page for minutes: Plotly measures every tick's name against the others, and a trace for each cell of a mosaic, or a panel for each level, takes longer still. `person` of the Schooling example is dragged to Y of Graph Maker with the mouse, and the names on show are then read off the screen: clear of each other, evenly spaced, each at its own level, all of them when zoomed in to thirty, more in a taller graph; then on X under every element. Of a Mosaic and a Heatmap the picture is looked at: cells thinner than a pixel are still painted, and a click on one of 1500 selects its rows. In Wrap (150 panels at most), Group X and Group Y (40 in a row or a column), and with two columns side by side, no word lies over another and no panel is lower or narrower than 6 pixels. The Contingency report of Bivariate Analysis, `person` by `region` and the other way round, draws its mosaic within 8 seconds, every column whole, with a legend of up to 60 levels. Its Contingency Table has 10,000 cells at most: 1500 levels by 4 are all there, by 30 the first 333, by 1500 the first 100 of each, with a note over it, and its counts and totals are those of all rows. A Oneway of `log wage` by `person`, a level for each row, is drawn within 8 seconds (fitted with a column for each level it took half a minute), its tables have all 1500 levels and no F Ratio, and 300 levels of five rows have the F counted in the test. With those 300 levels each of fourteen comparisons is drawn within 8 seconds, its 44,850 pairs (or a row for each level) all there and 5,000 of them on show under a note. The test counts them again: the differences of Student's t, the rank differences, shifts and limits of Wilcoxon Each Pair, the ratios of Compare Rates and the p of 0.05 at their limits. A heading sorts all the pairs; Copy Table, Make into Data Table and the workbook have all of them, the pairs of two By groups go into one data table, and Bootstrap says that there are too many. Dunnett's circles for levels of 3 to 105 rows are twelve traces, round on the screen, and each says its level. 1500 levels of one row are 1,124,250 pairs, drawn within 10 seconds. Two levels of 70,000 rows have 4.9 billion differences, more than a whole number of the browser's Python holds, and the shift and its limits stand at their places among them. Of 300 levels of 300 rows, each pair with 90,000 differences, Wilcoxon Each Pair and Steel-Dwass are drawn within 8 seconds, and the shifts and limits of 105 pairs are those of all their differences, sorted here. The Python under a Oneway of 1500 levels of three rows (its analysis of variance, its graph with the diamonds, five comparisons) runs in the page within 12 seconds each, and has the numbers of the report. The Python under each graph is run, and has the same names, cells and panels. 30 levels keep all their names however small the graph. A page that stands still fails its check after 30 s.

`test-ui-large.py` (14): the platforms on tables of 300,000 rows. An array spread into one call (`Math.min(...values)`, `rows.push(...more)`) runs past the stack at some 125,000 values, and each check failed so once: Distribution's Normal Quantile Plot, the Control Chart of individuals, Life Distribution's probability plot and CDFs, Process Capability's box plots, Fit Model's Influence Plot, Discriminant's scores, the Variability Chart's S control limits over 150,000 parts, a click on a Partition or an Uplift tree's root (the rows of its leaves), a selection of the Bubble Plot's bubbles, Sentiment Analysis with an ID (a document of 130,000 rows; vaderSentiment from PyPI), and a paste of 130,000 lines into a table of three rows (the rows added, smui-table.js). The tables are made in the page; the run takes a few minutes.

`test-ui-session.py` (121): the work of a visit kept in the browser, and the question before the page is left (smui-session.js). Kept in a browser in which nothing has been chosen. What is written when, counted by the puts and deletes the database gets: nothing with nothing open, everything at the first look, a table's row states alone for a selection, one table's values for a cell or its notes, the record alone for a report, the notebooks for a notebook's text; by itself every few seconds while the page is seen, at once as it goes out of sight or is left, and not while it is hidden. The record and its parts (numbers as typed arrays, infinities kept). The next visit's Home: the visit by when and what, a table's name as text, the buttons' names, the (i); Open brings back every kind of value, value labels, missing value codes, a formula, a date format, notes, row states, colours and markers, the reports run again, the notebook with its output and the tab groups, as work that is in no file, and takes the visit over; Forget; three visits and thirty days, by records the test writes; a visit that lacks a table; a visit opened beside what is open; a closed table and a closed notebook taken out; the visit taken away by another tab's tidying, written again whole, also where the page went out of sight a moment after a change and had no time to look; a table of more than five million cells, and a report of it, not kept; a full disk said once; a value that cannot be copied; the tick box and File > Keep Work in This Browser, off in the next visit too, and off and on in another tab that has the page open; a phone in the dark theme; a browser without a database, and one that refuses it. Leaving the page: the browser is asked to ask only where work would be lost. With nothing open, with a table as its source has it, and with a changed table that the browser has written, nothing is asked; a table changed a moment ago, whose write is only now begun, is asked about (a cell, a row excluded, the notes; a notebook typed in; not which rows are selected), leaving writes it, whoever stays is told that the changes are kept, once the write has ended and not while it is under way (a write the test makes take a second), nor where the table was changed again meanwhile, and nothing is asked after that; a page left while one of its regular looks waits for the database asks for its last write beside it, once, before the event is over; with keeping off a changed table is asked about and whoever stays is told what, until Save Table, an Export (an Excel workbook once it is written, and not a table changed meanwhile) or Save Project has written it; which rows are selected is no work, while a row excluded, hidden or labelled, a colour, a marker, the notes and the name are, each put back as the file has it being none; a table made in the page, a new table once something is typed in it, a notebook typed in with real keys until it is saved; a report is not counted; four names and the count of the rest; with keeping on, a table too large to keep, what a full disk did not let through until it is written, and a full disk found only as the page goes; a window without a database; the browser's own question (`page.dialogs` in cdp.py) at a real reload after a real press, stayed on and left, none with nothing to lose, none for a table opened a moment before (the visit's first write, begun as the page goes, which the next page lists: this is what the transaction told to commit at once, and the database opened as keeping is turned on, are for) nor with a change that is written; a table of 200,000 cells changed a moment before a real reload, asked about, kept where the page is stayed on, and, changed again and left through a question that stands a second, in the database of the page that comes after; rows selected a moment before a reload, which are no work, there too with no question; three looks asked for at once, which end with one write (they once never ended). It empties the database of kept work at its start and at its end, and wants no other tab of the page open in the same browser (each writes its own visit).

`test-ui-late.py` (96, 95 in Safari's engine): what comes late, when something else has been done since it was asked for, and a report whose table has been put in another order since it was made (smui-app.js, smui-report.js, smui-table.js, smui-engine.js). The test holds the answers back, a file's bytes or Python's, and does something between the question and the answer. `front`, which needs no Python: a number being typed when a file comes goes whole into its own cell, the table typed in stays in front, and the note's Show It shows the file; who waits gets it in front, also with a press on Home; another tab chosen, another file asked for, several at once; a file marks its own tables and no others as being in a file; a project and a notebook; an address given up with Cancel while its file is read; Open pressed twice in Open Recent, and a kept visit asked for twice. `tables`: a summary asked for before Python is there, of the rows that were included when the table is sorted meanwhile; Join, Update and a design given up or their OK pressed three times; a validation column and a missing value filled in in place, on their own rows. `rows`: where a table's rows are after a sort, a deletion, rows added and Undo; what a report saves then, and what it says when rows it was made of are gone; a histogram's bar, points selected and coloured, Graph Maker. `saves`: everything under Save… and Make… of 52 reports from 40 platforms, saved before and after their table is sorted, the same value on the same row (a platform's name as the argument, `knn`, takes that one). `runs`: Run All and a JSL script keep the table they were begun with; a table sorted while its report is worked out. `files`: the Word document and the web page of a report that is redone or closed while they are being made have all of its graphs.

`test-ui-paste.py` (36): tables from copied cells (smui-paste.js), with pastes the test makes itself (no clipboard is read or written). Home's button and File > New Table from Clipboard…; the dialog's fields and (i); what the table will be as the text and each choice change (rows, columns, the separator, the names, each column's kind, five rows and eight columns shown, what is pasted shown as text); Make Table (nothing of nothing; the columns as shown; a name no open table has); a paste on the page (the dialog with it, Enter making the table; blanks left alone; a text field's, the grid's and an open dialog's pastes left to them; on a report's tab too); pasted files, of every kind that File > Open takes; in the grid, cells past the last column making columns, numbers numeric and anything else text, with rows added too, each one step of Undo; a phone in the dark theme (the whole screen, a 16 px box, the wide table scrolling in itself).

`test-ui-find.py` (89): Find and Replace in a data table (smui-find.js) and Rows > Row Selection > Select Duplicate Rows. Edit > Find… and ctrl/⌘+F (left to the browser on Home, in the line itself, in a text field, with a dialog open); the line between the grid's bar and the grid, the grid ending where it did; typing with real keys, the count, the marks, Enter and shift+Enter around the ends, the two buttons; Match case and Whole cell; a rounded number, a date and a value label as shown, a labelled value by its stored value, missing cells never; from where the cursor stands; Select Rows; only the selected columns; a changed cell searched again with the cursor kept; a click on another cell (the line then says how many cells, not which), a change made there (the cursor stays, nothing scrolls), Next and Previous from a cell that is no match; deleted rows searched before a step or Select Rows; a missing value code found as the grid shows it; Escape, ×, ⌘+F again; the found cell's colours in both themes; 300,000 rows searched in slices with the buttons off, 599,700 matches kept to 200,000 while every row is counted, a far match brought into view; Replace (Edit > Replace…, and Replace ▾ in the line): the second line, its box and its two buttons, off with nothing found; Replace on the cell the cursor is on, every place in it, and on to the next, around the ends, with Enter too, and on no match or with a text just typed only going to one; each a step of Undo, the line following the table as it is put back; Replace All in every cell found as one step, with what it says; Match case and Whole cell; an empty box, which takes the text away and leaves a cell with nothing missing; the same text, which is no step, in a number written shorter than it is too, which keeps every digit; numbers, percents and dates kept of their kind, worked on as the grid writes them, with a cell that would hold no number, or a date the calendar has not got, left and counted; a typed hyphen finding a minus sign; a missing value code; a value label (found, and left where the text is in the label only, with Whole cell too where the text is a part of the stored value) and a labelled value; a formula column's cells left to their formula, the column following what it is made of; only the selected columns; a cell whose editor is opened and left unchanged keeping its value (a percent, a rounded number, ∞, a date), and what is typed read by the column's kind; 300,000 rows replaced in. Then duplicates in every column and in the selected ones, an infinite number like itself only (not like a missing value); a phone.

`test-ui-open.py` (100, 99 where the Data Browser's fixture is not there): a file from a web address, the files opened lately, and the filter over Home's examples (smui-web.js, smui-recent.js, smui-app.js). The test has a small site of its own, on a port of its own, that answers as other sites do. Open from Web Address: Home's button and the File menu's item, the dialog with the keyboard in its box, Enter and the Open button with nothing typed (the keyboard back in the box), an address typed with real keys and Enter; the table as the file has it, in front, saying where it came from, and nothing to lose; the request seen by the site, with no cookie and no referrer (a request of the browser's usual kind, sent as a control, has both) and the asking site's name; an address as it is fetched (https:// put before a bare one, the part after # dropped, a file's page on GitHub read as the file, what is no web address refused); the file's name (the end of the address, an ending by what the site says the file is, the name the site gives in its two spellings, no folders, a name the page is not shown, after a redirect); what is said where the site lets no page read it, where the address cannot be reached, where the answer is a web page by its type or by its first bytes, a 404, a 500, an empty answer, and a file that cannot be read, the dialog staying each time to be put right; a notebook; an HDF5 file (the Data Browser's fixture `sample-a.h5`), whose Open HDF5 dialog opens over the other; how much has come of how much, with Open off meanwhile; Cancel, after which the site sees its reader go; the (i). The files opened lately: Home's list and File > Open Recent, the latest first, by name and site, the buttons' names; what the database has (names, addresses, handles, nothing of a file); a line opened again going to the top, once; an address that has no file any more; a file by the browser's handle to it (real handles, from the browser's private file system), read again as it is on the disk then, asked for where the browser wants to be asked, refused, and gone from its place; File > Open and Home's Open a file… through a stand-in for the browser's file dialog (several files, the 22 endings, a file opened again by it or from the list going to the top, closed with nothing chosen, refused); a drop's handles, and a drop; a file that comes with no handle; a statsmodels dataset, from the list and from the dialog; ten at most; what is no entry; a name as text; Forget and where the keyboard goes; what another tab left, and records that are no entry; Clear Recent Files; the (i); the next visit, a file's handle with it; Keep my work in this browser unticked (the list forgotten, nothing listed, the plain file field) and ticked again; a phone in the dark theme; a browser without a database. The examples' filter: every card under an empty filter; a word typed with real keys, the count; capitals, accents, blanks, part of a word, two and three words in any order, a card's whole name, each against what Python works out from the cards' own texts; nothing found; Home drawn again while typing (the text, the keyboard and its place kept) and while the keyboard is elsewhere; a card opening its example; Escape; the (i). It empties the list and the kept work at its start and at its end, and wants no other tab of the page open in the same browser.

`test-ui-cells.py` (112, 111 in Safari's engine): the cells of the data grid worked with the mouse and the keys (smui-grid.js, smui-cells.js). A double click opens a cell's editor, and on a heading Column Info; Enter, Tab and Escape in it; a text that is no number leaves a cell of numbers as it was, and a column with nothing in it becomes what is typed first; ctrl/⌘+Enter puts what is typed in the whole block. Blocks by a drag, by shift with a click and with the arrows, what the line above the grid says of one, a drag past the edge, ctrl/⌘ with the arrows, Home, End and the pages. The square at the block's corner, ctrl/⌘+D, copy, cut and paste (all digits, a plain minus sign, the names with whole rows and columns, one cell into a block, past the table's edges, a table into an empty one), Delete, and Undo after each. Row numbers and headings by a drag; the right click inside a block and outside one; the columns' widths (by their contents, at a heading's edge, for several, fitted, kept in a file and in the work of a visit); only the columns in view are drawn. A table of two million rows, taller than a browser lays out an element (33.5 million pixels in Chrome and Safari, 17.8 in Firefox): its last row and the line of a new one, the scroll bar at its middle, the wheel's steps exact to the pixel over a long way and back, a cell pressed and edited, a block to the end, the top again, the view kept while another tab is shown and when the page is zoomed in, and rows deleted until it fits. What a screen reader is told of the cell with the cursor (`aria-activedescendant`, the row and the column of how many, a missing value and a row's state in words). The (i), a phone, the dark theme.

`test-ui-import.py` (62, 52 in Safari's engine): a file read by choice (smui-import.js). File > Open with Options…: the first lines with their marks, what was found beside every choice, every choice made and taken back, a click on a line; the table that comes of it, its notes and its place in the list of recent files; a workbook's sheets; a file larger than the dialog reads, which is read from its beginning without the line that the beginning cuts, wherever in the line that is. What File > Open tells of a file, and its button. Read the File Again… by a file's handle (real ones, of the browser's private file system) after the file has grown, with what stays and what goes said beforehand, one step of Undo; a browser that refuses, a file that is gone, a file from a web address fetched again. The (i), the dark theme, a phone.

`test-ui-files.py` (40): the files of other programs, opened as a user opens them. An SPSS file by File > Open before the engine has started: labels in place of codes, codes for missing values, levels, dates, notes, the weight in a launch dialog's Freq, a report that leaves the coded value out; packed, cut, locked and portable ones. An old .xls and an .ods through the engine, their sheets in Open with Options, read again; a text, a web page and Excel's XML of 2003 called .xls; a saved page's tables as a reader of it sees them (no marks of notes, nothing hidden, no table that is there for the looks), and one of twelve chosen; a locked workbook, one whose XML breaks off. Parquet, and a SAS transport file with two data sets. Import Multiple Files with files of four kinds in one table. The same from a web address, by the file's name and by what the site says it is.

`test-ui-save.py` (19): workbooks saved and read again by the page itself (smui-xlsx.js). File > Export > Excel workbook, by the menu: every value of a table comes back as it was, texts that begin with "=" (no cell is a formula), dates before 1900, dates with a time and percentages among them; texts longer than a cell of Excel holds cut, and said; a table of 520,000 cells, announced before it is written and after; a table with a row too many refused. Save ▾ > Save Report's Tables as Excel, on a report of the test's own: the open parts in their order, numbers with all their digits, no bars, the rows that the page leaves out of a long table, a sorted table sorted; the Word document of the same report has the same parts; a report without a table says so.

`test-ui-reportbar.py` (51): the bar above a report and its tables copied (smui-report.js, smui-rtcopy.js). Contents ▾: a box chosen is opened with those it is in, scrolled to and given the keyboard; Open All and Close All; Duplicate Report and Rename Report…; no failure banner when boxes are opened one after another; a report drawn again as tall at once as it stays, with the reader's place in it kept; a report scrolled while the rest of it is being made, or while it runs again, stays where it was scrolled to. Copy Table on every kind of report table (a crosstab, an Effect Summary, stepwise's boxes, a list of two columns, one that shows its first rows only) as the clipboard gets it, stood in for by the test: a table and a text, all digits, Markdown, LaTeX; a clipboard that refuses; Make into Data Table. The dark theme; a phone, whose fields are large enough not to zoom the page.

`test-ui-filter.py` (56, 53 in Safari's engine): the Data Filter, a report's Local Data Filter and the Column Switcher worked with the mouse, a finger and the keys (smui-report.js, smui-panels.js). A level pressed changes in its place and keeps the keyboard; ctrl/⌘, shift; the levels as one stop of Tab, with the arrows and the space bar; a lower limit, Tab, an upper limit; what is no number said and the filter left as it was, Escape; all the digits of a limit; limits of dates, of dates with a time of day and of percentages; one level found among many, all that are found by Enter, a sweep over those that are shown, the levels past the two hundredth. The table changed meanwhile: a new level typed, a column renamed, deleted and brought back by Undo, a limit half typed, a table of two hundred thousand rows, another table looked at just after a column is deleted; nothing kept of a table that is closed. An analysis that ends (when the test says so) while a level is being pressed or a limit typed; rows excluded; a chosen level that no row has any more; Undo; the keyboard after a column is added, after Clear, remove and ×. A phone: taps add levels, the report begins below its filter, an iPhone gets a keyboard with a minus sign.

`test-ui-colpanel.py` (53): the Columns panel worked with the mouse and the keys (smui-panels.js): several columns selected and dragged together, above or below a name and to the end; the list by the keyboard (arrows, ranges, all, none, Enter for Column Info, alt with an arrow to move columns, the menu key, copy), one stop of Tab however long it is; with a filter; by touch; what is marked is marked in place, none of the items made anew.

`test-ui-keyboard.py` (39): where the keyboard is. A menu and a dialog take it, and when they go it is back where it was: in the grid, whose arrows go on, in a text field, in a dialog under the one that closed. A menu still open when a dialog or a table comes up by itself goes. A report made by a dialog has it, and Page Down scrolls; so does what a clicked tab shows. The menus by the keyboard alone; a launch dialog by the keyboard alone (columns put into a role, taken out, moved along it), Fit Model's effects, Column Info's value order, every label of it tied to its field.

`test-ui-undo.py` (36): Edit > Undo and Redo over every change of a table: a walk of one change after another, each by its own command, the whole table written down after each, then Undo to the beginning and Redo to the end, twice, and after every step the table is what it was there. The thirty steps, a change after Undo, two tables in turn, the steps of a closed table.

`test-ui-times.py` (97): times of day, a column's format Time (hh:mm) or Time (hh:mm:ss), from the file to the reports. The table: a text file with times in every writing (decimals after a comma, am and pm, past 24 hours, before midnight), and one whose 1:10 can be read in two ways, which stays text and is told of; the line above the grid; times typed, refused and taken back; the square that fills; copied and pasted cells; Find and Replace; Column Info (which of the two readings, what the first number is as a time, spec limits and missing value codes); New Formula Column's Time of Day and the parts of a time, the formula editor's preview; Select Where, the Data Filter, Recode, Make Binning Column; a CSV and a project saved and read again. The reports (Distribution, Bivariate Analysis, Fit Model with its profiler, a forest, Contour Plot, Graph Maker): what in them is a time and what a number, the columns that they save, their fields typed as times; an axis's ticks at whole hours, minutes or seconds, none over another, worked out once for each view, and at rest at every width, with times on both axes too; Axis Settings in times; the hover labels; the code under the graphs, run in the page's Python, with the page's ticks. The dark theme and a phone. `python3 test-ui-times.py table graphs` runs those parts only (of table, reports, models, graphs and looks).

`test-ui-dates.py` (86): dates in the reports, followed on a table of ninety made-up orders, each number compared with the same one worked out from the table with Python's standard library alone. Distribution: moments and quantiles as dates, the standard deviation and the errors as lengths of time, bars of whole calendar months, what is not offered for dates, the questions that take a date and a length of time (a bare number refused, 16 weeks taken), a fitted normal distribution, a saved column whose notes say that it holds milliseconds. Fit Y by X: a line, its equation and hover labels, saved predictions and residuals, group means, a report's table made into a data table (its errors in days, as their column says); Axis Settings with dates typed, with one end left open, a tick every second month, a line at midsummer; the code under each graph run in the page's own Python, whose figure has the same ticks. Fit Model with its profiler, dates typed into it; a tree, and the formula of its predictions with its cuts as dates; a forest's predictions for another table. Make Binning Column by three months; Time Series and its forecasts; Survival to a date; the circle of the year; a Contour Plot that is the same whatever the unit of its axis. Dates with a time of day, whose lengths of time are in hours. The dark theme, a phone.

`test-ui-dates-all.py` (540): every platform on three tables, one whose measured columns are dates, one of times of day, and one whose factors are dates and times; Fit Model with each of its personalities, Graph Maker and Tabulate with a number of layouts, every check item of the red triangles on. All that a report says is read (titles, tables, notes, ticks, colour bars, labels, hover texts, fields): no number of a million or more that is neither a date nor a length of time (the exceptions are listed with their reasons), no date years before the table's and no length of time as long as the years since 1970, no level as the number behind it, no field too narrow for its text. With the word `windows` it reads every window that a red triangle opens too, some 2,000 of them. `1of2` and `2of2` are its halves, and the words of a run's name (`dates distribution`) choose single ones.

`test-ui-core.py`: the frame loads without errors, the engine starts, every
(i) has a topic and every Help link a target, the examples, the launch
dialog, the Distribution report against numbers computed in the page,
linking both ways, exclusion and Redo, By and combined By tables, saved
columns, grid editing and Undo, the Local Data Filter and Rows > Data
Filter, a Stata file and a statsmodels dataset read by the engine, the
Python script; the Python code button and Show Python Code by real clicks
(they go by what is open, so a click after a block's own heading closed it
shows it again; an outline closed around the code opens; a report without
code says so), and by a tap on a phone, where the report scrolls to the
code; dialogs moved by their title bar and kept within reach, a
disabled item's submenu shut (the mouse moved by the browser), the tab strip
without a scroll bar; a launch dialog's (i) with its Roles and Options and
a form's with its Fields; Print from a hidden frame (the print dialog stood
in for through the frame's `contentWindow`), Save Report as Word read back
with JSZip (its parts, headings, tables, PNG pictures, the code only when
shown or its block open), the page's own print (emulated print media: the site, menus and
buttons left out, a graph wider than the paper scaled to fit); documents in
the light theme from the dark one, an SVG diagram with its paint; a box
selection in Graph Maker whose edges are then moved (real mouse events)
selects once each time, and a selection made elsewhere takes the kept box
away; clicks, ctrl/⌘ and shift sweeps in a role list and a filter's levels; a click
beside a dialog leaves it open; on a phone (touch emulation) the dialog and
the (i) panel as the whole screen, a swipe that scrolls and a touch drag
onto a role, the model effects, the formula and a Graph Maker zone;
the dark theme and phone width; a graph's size (its corner grip dragged
with the mouse, and its code's figsize in proportion; the grip's arrow
keys; Redo; Size… and Default Size from a real right-click; Copy Graph
and Save Graph As from the same menu, with a clipboard and a saving of the
test's own (a PNG at twice the size on white paper, the same picture as a
file and in the dark theme, the SVG with its paper see-through, the file's
name, a browser that refuses or has no clipboard for pictures, a graph that
cannot be drawn); a narrower
window and back; a project; a double-click; Graph Maker's own Graph
Size, an outline following the drag; the dark theme); the full window (no site header, menu or
footer; the kvot mark to the home page and the theme switch in the menu
bar; kept for the next visit from before the workbench is made; at phone
width its two buttons at the right edge while the menus scroll).
