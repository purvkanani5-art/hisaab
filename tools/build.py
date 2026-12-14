"""python tools/build.py -> dist/ (static site: index.html, app.js, app.css, sw.js, manifest, fonts, icons).

No server and no build step at serve time; no external requests (fonts are self-hosted).
The version comes from version.json; the service worker cache name is derived from it.
"""
import hashlib, json, os, shutil, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC, ASSETS, DIST = (os.path.join(ROOT, d) for d in ('src', 'assets', 'dist'))
VERSION = json.load(open(os.path.join(ROOT, 'version.json'), encoding='utf-8'))['version']
CACHE_VERSION = 'hisaab-' + VERSION
# palette (src/shell.css :root): light background, dark background
LIGHT_BG, DARK_BG = '#f7f4ee', '#141311'

r = lambda f: open(os.path.join(SRC, f), encoding='utf-8').read()

HEADER = '''/* HISAAB %s - calculators, all in the browser. Built by tools/build.py from src/ (do not edit dist/).
   Parts (each in its own src file):
   1. CORE       core.js: number formats (Indian), maths helpers, parseInputs(): raw form strings -> typed inputs.
   2. CATALOGUE  catalogue.js: field list per calculator (key, label, kind, default, options, show_when, table columns/rows).
   3. CALCS      m_a.js, m_b.js, m_c.js: REG({key, name, hint, words, ranges, presets, compute}); compute(inputs) is PURE.
   4. COMPARE    compare_core.js: Save & compare - maps shared inputs onto 7 calculators + TAX_RULES (one table, "as of" date).
   5. CHART      chart.js: makeChart(el).update(spec).
   6. APP        app.js: sections > screens > tabs, inputs, stage renderer, search, favourites, recent.
   7. LINKS      links.js: shared values + linked results.
   8. DASHBOARD  dash.js: saved investments and loans, recomputed live; boot. */
''' % VERSION


def bundle_js():
    core = r('core.js').replace("if (typeof module !== 'undefined') module.exports",
                                "// (node tests export here) if (typeof module !== 'undefined') module.exports")
    parts = [core, r('catalogue.js')] + ['\n// ---- %s ----\n' % f + r(f) for f in ('m_a.js', 'm_b.js', 'm_c.js', 'compare_core.js')]
    parts += [r(f) for f in ('chart.js', 'app.js', 'links.js', 'dash.js')]
    sw = ("if ('serviceWorker' in navigator && location.protocol !== 'file:') "
          "addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));\n")
    return HEADER + '(() => {\n"use strict";\nconst VERSION = %s;\n' % json.dumps(VERSION) + '\n'.join(parts) + '\n})();\n' + sw


FONTS = [('Fraunces', 'fraunces', '400 600', 'opsz'), ('Inter', 'inter', '400 700', None)]
LATIN = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD'
LATIN_EXT = 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF'


def font_css():
    out = []
    for fam, file, wght, _ in FONTS:
        for sub, rng in (('latin-ext', LATIN_EXT), ('latin', LATIN)):
            out.append("@font-face { font-family: '%s'; font-style: normal; font-weight: %s; font-display: swap; "
                       "src: url(fonts/%s-%s.woff2) format('woff2'); unicode-range: %s; }" % (fam, wght, file, sub, rng))
    return '\n'.join(out) + '\n'


def index_html():
    shell = r('shell.html').replace('{{VERSION}}', VERSION)
    csp = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
           "font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'")
    return f'''<!doctype html>
<html lang="en-IN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="{csp}">
<meta name="referrer" content="no-referrer">
<title>Hisaab</title>
<meta name="description" content="Hisaab: 60 money calculators (loans, SIP, PPF, tax, bonds, business). Works offline; your numbers stay in your browser.">
<meta name="theme-color" content="{LIGHT_BG}" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="{DARK_BG}" media="(prefers-color-scheme: dark)">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="icon" href="icons/icon-192.png" sizes="192x192" type="image/png">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
<link rel="preload" href="fonts/inter-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="fonts/fraunces-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="app.css?v={VERSION}">
</head>
<body>
{shell}<script src="app.js?v={VERSION}"></script>
</body>
</html>
'''


def manifest():
    return json.dumps({
        'name': 'Hisaab', 'short_name': 'Hisaab', 'description': 'Money calculators that work offline.',
        'start_url': './', 'scope': './', 'display': 'standalone', 'lang': 'en-IN',
        'theme_color': LIGHT_BG, 'background_color': LIGHT_BG,
        'icons': [
            {'src': 'icons/icon-192.png', 'sizes': '192x192', 'type': 'image/png', 'purpose': 'any'},
            {'src': 'icons/icon-512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'any'},
            {'src': 'icons/icon-maskable-512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'maskable'},
            {'src': 'favicon.svg', 'sizes': 'any', 'type': 'image/svg+xml', 'purpose': 'any'},
        ],
    }, indent=2) + '\n'


SW = '''// Hisaab service worker: cache-first app shell; offline after the first load. Generated by tools/build.py.
const CACHE_VERSION = %s;
const SHELL = %s;
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE_VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request; if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const key = req.mode === 'navigate' ? './index.html' : req;
  e.respondWith(caches.open(CACHE_VERSION).then((c) => c.match(key, { ignoreSearch: req.mode === 'navigate' }).then((hit) => hit || fetch(req).then((res) => {
    if (res.ok && res.type === 'basic') c.put(req, res.clone());
    return res;
  }))));
});
'''


def icons():
    """Re-render the PNG icons when assets/icon.svg changed and Playwright is available; else keep the committed PNGs."""
    svg = open(os.path.join(ASSETS, 'icon.svg'), encoding='utf-8').read().replace('\r\n', '\n')
    want = hashlib.sha256(svg.encode('utf-8')).hexdigest()[:16]
    stamp = os.path.join(ASSETS, 'icons', 'SOURCE_HASH')
    have = open(stamp).read().strip() if os.path.exists(stamp) else ''
    if have == want:
        return
    node = os.environ.get('NODE', 'node')
    try:
        subprocess.run([node, os.path.join(ROOT, 'tools', 'icons.js')], check=True, cwd=ROOT)
    except Exception as e:  # noqa: BLE001 - no node/Playwright here (e.g. CI): use the committed PNGs
        print('icons: not re-rendered (%s); using the committed PNGs' % e.__class__.__name__, file=sys.stderr)


def main():
    icons()
    if os.path.isdir(DIST):
        shutil.rmtree(DIST)
    os.makedirs(os.path.join(DIST, 'fonts')); os.makedirs(os.path.join(DIST, 'icons'))
    w = lambda name, text: open(os.path.join(DIST, name), 'w', encoding='utf-8', newline='\n').write(text)
    w('app.js', bundle_js())
    w('app.css', font_css() + r('shell.css'))
    w('index.html', index_html())
    w('manifest.webmanifest', manifest())
    w('version.json', json.dumps({'version': VERSION}) + '\n')
    w('.nojekyll', '')
    shutil.copy(os.path.join(ASSETS, 'favicon.svg'), DIST)
    files = ['./', './index.html', './app.js?v=' + VERSION, './app.css?v=' + VERSION, './manifest.webmanifest', './favicon.svg']
    for f in sorted(os.listdir(os.path.join(ASSETS, 'fonts'))):
        shutil.copy(os.path.join(ASSETS, 'fonts', f), os.path.join(DIST, 'fonts'))
        if f.endswith('.woff2'):
            files.append('./fonts/' + f)
    for f in sorted(os.listdir(os.path.join(ASSETS, 'icons'))):
        if f.endswith('.png'):
            shutil.copy(os.path.join(ASSETS, 'icons', f), os.path.join(DIST, 'icons'))
            files.append('./icons/' + f)
    w('sw.js', SW % (json.dumps(CACHE_VERSION), json.dumps(files, indent=1)))
    total = sum(os.path.getsize(os.path.join(d, f)) for d, _, fs in os.walk(DIST) for f in fs)
    print('built dist/ Hisaab %s (%s): %d files, %.1f KB' % (VERSION, CACHE_VERSION, sum(len(fs) for _, _, fs in os.walk(DIST)), total / 1024))


if __name__ == '__main__':
    main()
