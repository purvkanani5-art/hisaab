# Hosting

Hisaab is a static site: `python tools/build.py` writes `dist/`, which any static host can serve. No server, no database, no build step at serve time.

## GitHub Pages (the main path)

The repo is public, so GitHub Pages is free.

1. Repo **Settings > Pages > Build and deployment > Source: GitHub Actions** (one time).
2. Push to `main`. `.github/workflows/pages.yml` runs the unit tests, builds `dist/` and deploys it.
3. The site is at `https://purvkanani5-art.github.io/hisaab/` (all paths in the app are relative, so the `/hisaab/` sub-path works).

## Custom domain (not confirmed yet)

When the owner confirms `hisaab.sajeevan.co.in`:

1. At the DNS provider for `sajeevan.co.in`, add a **CNAME** record: name `hisaab`, value `purvkanani5-art.github.io` (no path).
2. Repo **Settings > Pages > Custom domain**: `hisaab.sajeevan.co.in`, save, wait for the DNS check, then tick **Enforce HTTPS**.
3. Add a `CNAME` file containing `hisaab.sajeevan.co.in` to the build output (copy it into `dist/` in `tools/build.py`) so the setting survives deploys.

No CNAME file is in the repo until then.

## Release

Bump `version.json` (the footer shows it and the service worker cache name follows it, so phones pick up the new files), run `bash tests/test.sh`, commit, push to `main`.

---

Footnote: Cloudflare Pages also works (also free with a private repo): build command `python tools/build.py`, output directory `dist`.
