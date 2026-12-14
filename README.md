# Hisaab

Money calculators for India: loans and EMIs, SIP, PPF, SSY, EPF, NPS, Save & compare (after tax), retirement, bonds, business valuation, markets, everyday sums. 60 calculators in 6 sections, a dashboard of saved investments and loans, linked results between screens.

Everything runs in the browser. No account, no server, no analytics, no cookies; what you save stays in this browser's localStorage. Works offline after the first visit (PWA).

## Run locally

```
python tools/build.py
python -m http.server -d dist
```

Open http://localhost:8000.

## Test

```
bash tests/test.sh          # unit + build + e2e
bash tests/test.sh unit     # node only, no network
```

- `tests/unit/run.js`: every compute fn against the engine answers recorded in `tests/fixtures/` (60 calculators, Save & compare lines and tax cases, loan offers, dashboard items, linked results).
- `tests/e2e/run.js`: Playwright on `dist/` over a local server: service worker + offline reload, every section > screen > tab at 1280 / 390 / 360, deep links, linked values. Skipped when Playwright is not found (`NODE_PATH`).

## Release

Bump `version.json`, run the tests, commit, push to `main` (GitHub Pages deploys it). See `docs/HOSTING.md`.

## Layout

- `src/` app source: `core.js` (formats, maths, input parsing), `catalogue.js` (fields), `m_a.js` `m_b.js` `m_c.js` (calculators), `compare_core.js` (Save & compare + tax rules), `chart.js`, `app.js`, `links.js`, `dash.js`, `shell.css`, `shell.html`
- `assets/` logo, favicon, app icon SVG (PNGs rendered by `tools/icons.js`), self-hosted fonts (Fraunces, Inter; OFL)
- `tools/build.py` bundles `src/` + `assets/` into `dist/`
