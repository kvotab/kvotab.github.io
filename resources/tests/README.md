# Shared test helpers

Each tool's tests live in the tool's own folder, `<tool>/tests/`
(`facsimile/tests/`, `rb/tests/`, `sudoku/tests/` and so on), with a README
that says how to run them. What stays here is used by the tests of several
tools:

| | |
| --- | --- |
| `serve.py` | The static server the page tests talk to: `python3 -m http.server` with a longer listen queue and connections kept open (HTTP/1.1), bound to 127.0.0.1, serving the repository root. `python3 resources/tests/serve.py 8765` |
| `ui-files.js` | `checkUiFiles()`: checks that a page whose script is several files sharing one object (rtm.html, ensdf.html) keeps to the rules those files follow. Each such page's own `test-ui-files.js` calls it. |
| `site/` | Tests of the site as a whole and of what its pages share, among them the characterisation runs that record how every page behaves. See `site/README.md`. |
| `safe/` | Unit tests for `resources/js/kvot-safe.js`, the helpers the pages use where outside data could be read as code. |
| `ode/` | Tests of the shared ODE solvers in `resources/js/ode/` and the bundles made from them. See `ode/README.md`. |
