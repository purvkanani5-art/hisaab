# Hisaab

Static PWA, 60 calculators. Source `src/`, bundle `python tools/build.py` -> `dist/` (never edit dist).

- Test: `bash tests/test.sh` (unit = node vs `tests/fixtures`, no network; e2e = Playwright via NODE_PATH). Quiet output.
- Node: `D:/PersonalBooks/tools/node/node.exe`; Playwright: `D:/PersonalBooks/app/frontend/node_modules` (never add node_modules).

Rules
- compute fns are pure (no DOM, no Date.now, no storage); every change keeps the fixtures green. New calculator = new fixture.
- Release = bump `version.json` (footer + service worker CACHE_VERSION follow it). Deploy = push to main; only when the owner says.
- No personal presets or real names in defaults/examples.
- Government rates (PPF, SSY, EPF, tax slabs, 80C...) only in `TAX_RULES` (`src/compare_core.js`) with its "as of" date.
- No tracking, analytics, cookies or external requests (fonts self-hosted); data stays in the browser (localStorage `hisaab2.*`).
- Icons: edit `assets/icon.svg` / `favicon.svg` / `logo.svg`; build re-renders PNGs when Playwright is found.
