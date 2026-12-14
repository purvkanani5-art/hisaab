// node tools/icons.js -> renders assets/icon.svg into the PNG icons in assets/icons/ (needs Playwright; see tests/test.sh).
// Run by tools/build.py when the SVGs changed and Playwright is found; otherwise the committed PNGs are used.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { chromium } = require('playwright');
const A = path.join(__dirname, '..', 'assets');
const svg = fs.readFileSync(path.join(A, 'icon.svg'), 'utf8').replace(/\r\n/g, '\n');
// variants: rounded tile (any), full-bleed square (apple-touch: iOS rounds it), maskable (full bleed, bars in the 80% safe zone)
const square = svg.replace(/rx="22"/, 'rx="0"');
const maskable = square.replace(/transform="[^"]*"/, 'transform="translate(25 24.5) scale(.5)"');
const OUT = [
  ['icon-192.png', 192, svg], ['icon-512.png', 512, svg],
  ['icon-maskable-512.png', 512, maskable], ['apple-touch-icon.png', 180, square],
];
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage();
  for (const [name, px, src] of OUT) {
    await pg.setViewportSize({ width: px, height: px });
    await pg.setContent(`<html><body style="margin:0;background:transparent">${src.replace('<svg ', `<svg width="${px}" height="${px}" `)}</body></html>`);
    await pg.screenshot({ path: path.join(A, 'icons', name), omitBackground: true, clip: { x: 0, y: 0, width: px, height: px } });
  }
  await b.close();
  fs.writeFileSync(path.join(A, 'icons', 'SOURCE_HASH'), crypto.createHash('sha256').update(svg).digest('hex').slice(0, 16) + '\n');
  console.log('icons: ' + OUT.map((o) => o[0]).join(', '));
})();
