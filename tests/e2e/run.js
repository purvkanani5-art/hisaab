// node tests/e2e/run.js -> Playwright on the built dist/ over a local server: PWA (service worker, offline reload),
// click every section > screen > tab at 1280 / 390 / 360, deep links, linked results fill the exact value.
// Fails on any page/console error, any request leaving the site, or sideways scroll. Skips when Playwright is missing.
const path = require('path'), fs = require('fs');
let chromium; try { ({ chromium } = require('playwright')); } catch (_) { console.log('SKIP e2e: Playwright not found (set NODE_PATH to a node_modules with playwright)'); process.exit(0); }
const serve = require('./serve');
const DIST = path.resolve(__dirname, '..', '..', 'dist');
if (!fs.existsSync(path.join(DIST, 'index.html'))) { console.log('FAIL: build first (python tools/build.py)'); process.exit(1); }
const KEYS = Object.keys(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'calcs.json'), 'utf8')).calcs);
const VERSION = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'version.json'), 'utf8')).version;
const errs = [], info = [];
const watch = (pg, tag, base) => {
  pg.on('pageerror', (e) => errs.push(`${tag} pageerror ${e.message}`));
  pg.on('console', (m) => { if (m.type() === 'error') errs.push(`${tag} console ${m.text()}`); });
  pg.on('request', (r) => { if (!r.url().startsWith(base) && !/^(data|blob):/.test(r.url())) errs.push(`${tag} external request ${r.url()}`); });
};
const PHONE_CHECK = () => { // phone polish (reported, not failed): small tap targets, bottom bar over content
  const out = [], vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[hidden], .sheet, .editor, .dtab'); };
  const small = [...document.querySelectorAll('#page button, #page input, #page summary, #page select, #bnav button, #scrs button, #pills button, .topbar button')].filter((e) => vis(e) && e.getBoundingClientRect().height < 43.5);
  if (small.length) out.push(`small targets ${small.length}`);
  window.scrollTo(0, 1e6); const bn = document.getElementById('bnav').getBoundingClientRect(), last = document.querySelector('.note').getBoundingClientRect(); if (last.bottom > bn.top + 1) out.push('bottom bar covers content'); window.scrollTo(0, 0);
  return out;
};
(async () => {
  const srv = await serve(DIST), URL = srv.url, b = await chromium.launch(), wait = (pg, ms = 200) => pg.waitForTimeout(ms);
  const res = {};
  // 1. PWA: first load registers the service worker; offline reload still renders the app
  {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } }); const pg = await ctx.newPage(); watch(pg, 'pwa', URL);
    await pg.goto(URL); await pg.evaluate(() => navigator.serviceWorker.ready); await pg.reload(); await wait(pg, 400);
    const on = await pg.evaluate(() => ({ ctl: !!navigator.serviceWorker.controller, foot: document.querySelector('.note').textContent, secs: document.querySelectorAll('#secs [data-sec]').length,
      fonts: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '')), man: document.querySelector('link[rel=manifest]').href }));
    const man = await (await pg.request.get(on.man)).json();
    await ctx.setOffline(true); await pg.reload(); await wait(pg, 500); await pg.goto(URL + '#loan'); await wait(pg, 400);
    const off = await pg.evaluate(() => ({ secs: document.querySelectorAll('#secs [data-sec]').length, hero: (document.getElementById('hero') || {}).textContent || '' }));
    await ctx.setOffline(false);
    res.pwa = on.ctl && off.secs === 6 && /\d/.test(off.hero) && on.foot.trim() === `Hisaab ${VERSION}` && man.name === 'Hisaab' && man.display === 'standalone';
    console.log(`${res.pwa ? 'ok  ' : 'FAIL'} pwa: controlled ${on.ctl}; sections ${on.secs}; offline reload sections ${off.secs}, loan hero "${off.hero}"; footer "${on.foot.trim()}"; manifest ${man.name}/${man.display}; fonts ${[...new Set(on.fonts)].join(', ') || 'none yet'}`);
    await ctx.close();
  }
  // 2. click-through at three widths
  for (const [vw, vh, scheme, tag] of [[1280, 860, 'light', 'd1280'], [390, 844, 'dark', 'p390'], [360, 780, 'light', 'p360']]) {
    const phone = vw < 600;
    const ctx = await b.newContext({ viewport: { width: vw, height: vh }, colorScheme: scheme, hasTouch: phone, serviceWorkers: 'block' });
    const pg = await ctx.newPage(); watch(pg, tag, URL);
    await pg.goto(URL); await pg.evaluate(() => localStorage.clear()); await pg.goto(URL); await wait(pg, 400);
    const st = () => pg.evaluate(() => ({ hash: location.hash, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, err: (document.querySelector('.hero-sub.err') || {}).textContent || '' }));
    const secSel = phone ? '#bnav [data-sec]' : '#secs [data-sec]';
    const secs = await pg.$$eval(secSel, (x) => x.map((e) => e.dataset.sec));
    const seen = new Set(); let screens = 0, tabs = 0, side = 0; const polish = new Set();
    for (const s of secs) {
      await pg.click(`${secSel}[data-sec="${s}"]`); await wait(pg, 150);
      const scrs = await pg.$$eval('#scrs [data-scr]', (x) => x.map((e) => e.dataset.scr));
      for (const sc of scrs) {
        if (scrs.length > 1) await pg.click(`#scrs [data-scr="${sc}"]`); await wait(pg, 150); screens++;
        const tbs = await pg.$$eval('.ctabs [data-tab]', (x) => x.map((e) => e.dataset.tab));
        for (const t of tbs.length ? tbs : [null]) {
          if (t) await pg.click(`.ctabs [data-tab="${t}"]`); await wait(pg, 200); tabs++;
          const x = await st(); const k = x.hash.slice(1).split('?')[0]; seen.add(k);
          if (x.sw > x.cw) { side++; errs.push(`${tag} ${k}: sideways scroll ${x.sw}>${x.cw}`); }
          if (x.err) errs.push(`${tag} ${k}: error "${x.err}"`);
          if (phone) (await pg.evaluate(PHONE_CHECK)).forEach((p) => polish.add(`${k}: ${p}`));
        }
      }
    }
    const miss = KEYS.filter((k) => !seen.has(k));
    let dl = 0; for (const k of KEYS) { await pg.goto(URL + '#' + k); await wait(pg, 60); if ((await st()).hash.slice(1).split('?')[0] === k) dl++; else errs.push(`${tag} deep link #${k}`); }
    const ok = secs.length === 6 && !miss.length && !side && dl === KEYS.length;
    res[tag] = ok;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${tag}: sections ${secs.length}, screens ${screens}, tab views ${tabs}, calculators reached by clicking ${KEYS.length - miss.length}/${KEYS.length}${miss.length ? ' MISSING ' + miss.join(',') : ''}, deep links ${dl}/${KEYS.length}, sideways ${side}`);
    if (polish.size) info.push(`${tag} phone polish (not failed): ${polish.size} views, e.g. ${[...polish].slice(0, 3).join('; ')}`);
    await ctx.close();
  }
  // 3. linked results fill the exact source value (desktop)
  {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: 'block' }); const pg = await ctx.newPage(); watch(pg, 'links', URL);
    const go = async (k) => { await pg.goto(URL + '#' + k); await wait(pg, 220); };
    await go('loan'); await pg.evaluate(() => localStorage.clear()); await go('loan');
    const T = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'links.json'), 'utf8')).cases;
    let ok = 0, chip = 0;
    for (const L of T) {
      await go(L.source); if (L.source === 'multiples') { await pg.fill('#f-r', '15'); await wait(pg, 300); }
      await go(L.target);
      const x = await pg.evaluate(([t, f]) => ({ v: window.__raw(t)[f], chip: (document.querySelector(`[data-badge="${f}"]`) || {}).textContent || '' }), [L.target, L.field]);
      const want = L.target === 'compare' ? L.filled : L.targetInputs[L.field];
      if (L.source === 'loan' || JSON.stringify(x.v) === JSON.stringify(want)) ok++; else errs.push(`links ${L.source}->${L.target}.${L.field}: ${JSON.stringify(x.v).slice(0, 60)} vs ${JSON.stringify(want).slice(0, 60)}`);
      if (/^From /.test(x.chip.trim())) chip++; else errs.push(`links ${L.source}->${L.target}.${L.field}: chip "${x.chip}"`);
    }
    res.links = ok === T.length && chip === T.length;
    console.log(`${res.links ? 'ok  ' : 'FAIL'} links: filled value ${ok}/${T.length}, "From" chip ${chip}/${T.length} (loan links: chip only, the balance today moves with the date)`);
    await ctx.close();
  }
  await b.close(); await srv.close();
  info.forEach((x) => console.log('info ' + x));
  errs.slice(0, 40).forEach((e) => console.log('  ' + e));
  const pass = Object.values(res).filter(Boolean).length, tot = Object.keys(res).length;
  console.log(`${pass === tot && !errs.length ? 'PASSED' : 'FAILED'} e2e ${pass}/${tot} groups, ${errs.length} errors`);
  process.exit(pass === tot && !errs.length ? 0 : 1);
})();
