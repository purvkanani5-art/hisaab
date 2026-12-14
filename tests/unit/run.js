// node tests/unit/run.js -> every compute fn against the recorded KB engine answers in tests/fixtures (no network, no DOM).
const fs = require('fs'), vm = require('vm'), path = require('path');
const ROOT = path.join(__dirname, '..', '..'), FX = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', f), 'utf8'));
const ctx = vm.createContext({ console });
for (const f of ['core.js', 'catalogue.js', 'm_a.js', 'm_b.js', 'm_c.js', 'compare_core.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', f), 'utf8'), ctx, { filename: f });
// same field shape as app.js engOf(): what parseInputs() needs
vm.runInContext(`var ENG = {}; for (const d of CATALOGUE) ENG[d.key] = { fields: d.f.map((f) => ({ key: f.k, kind: f.t, columns: (f.c || []).map((x) => ({ key: x.k, kind: x.t })), rows: f.r || [] })) };
  CMP.defs = (k) => ENG[k]; var run = (k, raw) => CALCS[k].compute(parseInputs(ENG[k], raw));`, ctx);
const g = (name) => vm.runInContext(name, ctx);
const run = g('run'), cmpScheme = g('cmpScheme'), cmpAll = g('cmpAll'), CMP_DEFAULT = g('CMP_DEFAULT'), CALCS = g('CALCS');
const close = (a, b) => { const x = Number(a), y = Number(b); if (!isFinite(x) || !isFinite(y)) return String(a).trim().toLowerCase() === String(b).trim().toLowerCase(); return Math.abs(x - y) <= 0.0051 + 1e-7 * Math.abs(y); };
const n12 = (x) => String(+(+x).toPrecision(12));
const out = {}; const fails = [];
const check = (group, ok, msg) => { const o = (out[group] = out[group] || [0, 0]); o[1]++; if (ok) o[0]++; else fails.push(`${group}: ${msg}`); };
// answer + every engine value the compute fn reports (vals)
const vsKB = (group, label, key, raw, kb) => {
  let R; try { R = run(key, raw); } catch (e) { if (kb.error) { check(group, true); return null; } check(group, false, `${label} threw ${e.message}`); return null; }
  if (kb.error) { check(group, false, `${label}: engine says ${kb.error}, JS gave ${R.main}`); return R; }
  check(group, close(R.main, kb.answer), `${label}: main ${R.main} vs engine ${kb.answer}`);
  if (R.vals) for (const [k, v] of Object.entries(R.vals)) if (k in kb.values) check(group + ' values', close(v, kb.values[k]), `${label}.${k}: ${v} vs engine ${kb.values[k]}`);
  return R;
};

// 1. 60 calculators (and the page contract: hero/kicker/sub/say/keep strings, tiles array, chart defined)
const { calcs } = FX('calcs.json');
for (const [key, c] of Object.entries(calcs)) {
  const R = vsKB('calculators', key, key, c.inputs, c);
  if (R) check('page contract', ['hero', 'kicker', 'sub', 'say', 'keep'].every((k) => typeof R[k] === 'string') && Array.isArray(R.tiles) && R.chart !== undefined, `${key}: hero/kicker/sub/say/keep/tiles/chart`);
}
check('calculators registered', Object.keys(CALCS).length === Object.keys(calcs).length, `CALCS ${Object.keys(CALCS).length} vs fixtures ${Object.keys(calcs).length}`);
// 2. Save & compare: scheme line (before tax) vs engine; backwards solve round trip; tax layer cases
const cmp = FX('compare.json');
for (const L of cmp.lines) { const S = Object.assign({}, CMP_DEFAULT, L.set); const r = cmpScheme(L.scheme, S, S.amount); check('compare lines', !r.off && close(r.before, L.before), `${L.scheme} ${JSON.stringify(L.set)}: JS ${r.before} vs engine ${L.before}`); }
for (const set of [{}, { lump: 'lump', amount: 100000 }, { years: 20, regime: 'new' }]) {
  const S = Object.assign({}, CMP_DEFAULT, set, { mode: 'need', target: 3000000 });
  for (const r of cmpAll(S)) { if (r.off) continue; const v = S.basis === 'before' ? r.before : r.after; check('compare need-mode round trip', Math.abs(v - S.target) < 0.01, `${r.id} ${JSON.stringify(set)}: ${v}`); }
}
for (const t of cmp.tax) { const r = cmpScheme(t.scheme, Object.assign({}, CMP_DEFAULT, t.set), Object.assign({}, CMP_DEFAULT, t.set).amount); check('compare tax cases', ['paid', 'before', 'saved', 'along', 'atEnd', 'after'].every((k) => close(r[k], t[k])), `${t.name}`); }
// 3. Compare offers
FX('offers.json').cases.forEach((c, i) => vsKB('offers', `set ${i + 1}`, 'loan_compare', c.inputs, c));
// 4. Dashboard items: the saved inputs give the engine's answer
for (const it of FX('dash.json').items) vsKB('dashboard', it.name, it.key, it.inputs, it);
// 5. Links: source answer and the filled target answer both match the engine
for (const L of FX('links.json').cases) {
  const lb = `${L.source}->${L.target}.${L.field}`;
  const R = vsKB('links', lb + ' (source)', L.source, L.sourceInputs, L.source_kb);
  if (L.target === 'compare') check('links', R && n12(L.source === 'hpr' ? R.vals.cagr : R.vals.xirr) === String(L.filled), `${lb}: filled ${L.filled}`);
  else vsKB('links', lb + ' (target)', L.target, L.targetInputs, L.target_kb);
}
let pass = 0, tot = 0;
for (const [k, [a, b]] of Object.entries(out)) { pass += a; tot += b; console.log(`${a === b ? 'ok  ' : 'FAIL'} ${k} ${a}/${b}`); }
fails.slice(0, 40).forEach((f) => console.log('  ' + f));
console.log(`${fails.length ? 'FAILED' : 'PASSED'} ${pass}/${tot} checks`);
process.exit(fails.length ? 1 : 0);
