// ===== SHARED VALUES + LINKED RESULTS (fill inputs only; the engine maths never changes) =====
// Shared: set once, read by every calculator that has the field. Linked: a calculated result prefills another screen.
// Storage: 'hisaab2.shared' and 'hisaab2.links' (via store: try/catch, the objects in memory are the fallback).
const SHARED_DEF = { rf: 7, infl: 6, slab: 30, regime: 'old' };
let SHARED = Object.assign({}, SHARED_DEF, store.get('hisaab2.shared', {}));
const saveShared = () => store.set('hisaab2.shared', SHARED);
const SHARED_NAME = { rf: 'Risk-free rate', infl: 'Inflation', slab: 'Income tax slab', regime: 'Tax regime' };
const SHARED_FIELDS = {
  capm: { rf: 'rf' }, performance: { rf: 'rf' }, ratios: { rf: 'rf' }, black_scholes: { r: 'rf' }, binomial: { r: 'rf' }, forward: { r: 'rf' },
  fx: { domestic: 'rf' }, wacc: { rf: 'rf' }, portfolio: { rf: 'rf' }, fisher: { inflation: 'infl' }, retirement: { inflation: 'infl' }, goal: { inflation: 'infl' },
};
let LK = (() => { const o = store.get('hisaab2.links', null); return o && typeof o === 'object' && o.src ? o : { src: {}, off: {} }; })();
const saveLK = () => store.set('hisaab2.links', LK);
const n12 = (x) => String(+(+x).toPrecision(12));

// what each source calculator exposes once it has been calculated
const EXPORTS = {
  capm: (R) => ({ ke: R.main }),
  wacc: (R) => ({ wacc: R.main }),
  dupont: (R) => ({ roe: R.main }),
  multiples: (R) => ({ g: R.main }),
  prices: (R, v) => { const p = v.data.map((r) => r.price); const per = +v.per_year || 12; return { vol: R.main, mean: R.vals.mean_period * per, rets: p.slice(1).map((x, i) => (x / p[i] - 1) * 100) }; },
  stats_one: (R) => ({ mean: R.main, sd: R.vals.sd_s }),
  stats_two: (R) => ({ beta: R.vals.slope }),
  portfolio: (R) => ({ mean: R.vals.er, vol: R.main }),
  curve: (R) => ({ spots: R.chart.series[0].values.slice() }),
  retirement: (R) => ({ corpus: R.main }),
  hpr: (R) => ({ ret: R.vals.cagr }),
  dated_flows: (R) => ({ ret: R.vals.xirr }),
  loan: (R, v) => loanNow(R, v),
  loan_cost: (R, v) => ({ principal: v.principal, rate: v.rate, months: v.months, fees: R.vals.fees, apr: R.main }),
};
const SRCNAME = { capm: 'CAPM', wacc: 'WACC', dupont: 'DuPont', multiples: 'Multiples', prices: 'Risk', stats_one: 'Statistics', stats_two: 'Regression', portfolio: 'Portfolio', curve: 'Yield curve', retirement: 'Retirement', hpr: 'Returns (CAGR)', dated_flows: 'XIRR', loan: 'Loan', loan_cost: 'True cost' };
// loan today: balance and months left from the start date (else the full loan)
function loanNow(R, v) {
  const p = v.principal, rate = v.solve === 'rate' ? R.main : v.rate, emi = v.solve === 'emi' ? R.main : R.vals.emi;
  const months = v.solve === 'months' ? Math.ceil(R.main - 1e-9) : v.months;
  const o = { principal: p, rate, months, emi, bal: p, left: months };
  if (v.start) {
    const sd = new Date(dnum(v.start) * 864e5), nd = new Date(dnum(iso(new Date())) * 864e5);
    const k = (nd.getUTCFullYear() - sd.getUTCFullYear()) * 12 + nd.getUTCMonth() - sd.getUTCMonth() + (nd.getUTCDate() >= sd.getUTCDate() ? 1 : 0);
    if (k > 0 && k < months) { const R2 = CALCS.loan.compute(parseInputs(ITEMS.loan.eng, { solve: 'emi', principal: n12(p), rate: n12(rate), months: String(months), emi: '', start: '', from_month: '1', to_month: String(k) })); o.bal = R2.vals.bal_after; o.left = months - k; o.paid = k; o.cumInt = R2.vals.cum_int; }
    else if (k >= months) { o.bal = 0; o.left = 0; o.paid = months; }
  }
  return o;
}
// links: to view . field  <-  one or more sources (the most recent wins; the chip names it)
const pctF = (x) => pc(x, 2);
const LINKS = [
  { to: 'wacc', f: 'ke', from: [['capm', (x) => x.ke]], also: { ke_by: 'given' }, show: pctF },
  { to: 'dcf', f: 'rate', from: [['wacc', (x) => x.wacc]], show: pctF },
  { to: 'cash_flows', f: 'rate', from: [['wacc', (x) => x.wacc]], show: pctF },
  { to: 'ddm', f: 'r', from: [['capm', (x) => x.ke]], show: pctF },
  { to: 'multiples', f: 'roe', from: [['dupont', (x) => x.roe]], show: pctF },
  { to: 'ddm', f: 'g', from: [['multiples', (x) => x.g]], also: { model: 'gordon' }, show: pctF },
  { to: 'return_series', f: 'data', from: [['prices', (x) => x.rets.map((r, i) => ({ period: String(i + 1), r: n12(r) }))]], table: true, show: (x) => `${x.length} returns` },
  { to: 'stats_one', f: 'data', from: [['prices', (x) => x.rets.map((r) => ({ x: n12(r) }))]], table: true, show: (x) => `${x.length} returns` },
  { to: 'var', f: 'mean', from: [['prices', (x) => x.mean], ['portfolio', (x) => x.mean]], also: { method: 'parametric' }, show: pctF },
  { to: 'var', f: 'sd', from: [['prices', (x) => x.vol], ['portfolio', (x) => x.vol]], also: { method: 'parametric' }, show: pctF },
  { to: 'safety_first', f: 'data', from: [['prices', (x) => ({ er: x.mean, sd: x.vol })], ['portfolio', (x) => ({ er: x.mean, sd: x.vol })]], row0: true, show: (x) => `${pc(x.er, 2)} / ${pc(x.sd, 2)}` },
  { to: 'capm', f: 'beta', from: [['stats_two', (x) => x.beta]], show: (x) => fmt(x, 4) },
  { to: 'black_scholes', f: 'vol', from: [['prices', (x) => x.vol]], show: pctF },
  { to: 'binomial', f: 'vol', from: [['prices', (x) => x.vol]], show: pctF },
  { to: 'normal', f: 'mean', from: [['stats_one', (x) => x.mean]], show: (x) => fmt(x, 4) },
  { to: 'normal', f: 'sd', from: [['stats_one', (x) => x.sd]], show: (x) => fmt(x, 4) },
  { to: 'bond', f: 'ytm', from: [['curve', (x, rv) => { const t = Math.max(1, Math.round((dnum(rv.maturity) - dnum(rv.settlement)) / 365.25)); return x.spots[Math.min(t, x.spots.length) - 1]; }]], show: pctF },
  { to: 'swp', f: 'corpus', from: [['retirement', (x) => x.corpus]], show: (x) => rs(x) },
  { to: 'compare', f: 'sipRet', from: [['hpr', (x) => x.ret], ['dated_flows', (x) => x.ret]], show: pctF },
  { to: 'prepayment', f: 'principal', from: [['loan', (x) => x.bal]], show: (x) => rs(x) },
  { to: 'prepayment', f: 'rate', from: [['loan', (x) => x.rate]], show: pctF },
  { to: 'prepayment', f: 'months', from: [['loan', (x) => x.left]], show: (x) => fmt(x) + ' months' },
  { to: 'balance_transfer', f: 'balance', from: [['loan', (x) => x.bal]], show: (x) => rs(x) },
  { to: 'balance_transfer', f: 'months', from: [['loan', (x) => x.left]], show: (x) => fmt(x) + ' months' },
  { to: 'balance_transfer', f: 'old_rate', from: [['loan', (x) => x.rate]], show: pctF },
  { to: 'loan_compare', f: 'offers', from: [['loan_cost', (x) => x]], row0: true, show: (x) => `${pc(x.rate, 2)} · fees ${rs(x.fees)}` },
  { to: 'rent_buy', f: 'loan_rate', from: [['loan', (x) => x.rate]], show: pctF },
  { to: 'rent_buy', f: 'tenure', from: [['loan', (x) => Math.max(1, Math.round(x.months / 12))]], show: (x) => fmt(x) + ' years' },
];
const linkFor = (vid, fk) => LINKS.find((l) => l.to === vid && l.f === fk);
// the most recent calculated source for a link
function srcOf(l) {
  let best = null;
  for (const [s, get] of l.from) { const e = LK.src[s]; if (e && (!best || e.at > best.e.at)) best = { s, e, get }; }
  return best;
}
// record a source's exports after it computes
function recordSource(vid, R, v) {
  const ex = EXPORTS[vid]; if (!ex) return;
  try { LK.src[vid] = { at: Date.now(), v: ex(R, v) }; saveLK(); } catch (_) { /* nothing to export */ }
}
// fill a view's raw inputs from shared values and live links (called before rendering and computing)
function applyLinks(vid, rv) {
  const sh = SHARED_FIELDS[vid]; if (sh) for (const [fk, s] of Object.entries(sh)) rv[fk] = String(SHARED[s]);
  const used = [];
  for (const l of LINKS.filter((x) => x.to === vid)) {
    const b = srcOf(l); if (!b) continue;
    if (LK.off[vid + '.' + l.f]) continue;
    let val; try { val = b.get(b.e.v, rv); } catch (_) { continue; }
    if (val === undefined || val === null || (typeof val === 'number' && !isFinite(val))) continue;
    if (l.table) rv[l.f] = val;
    else if (l.row0 && vid === 'loan_compare') { const r0 = rv.offers[0] || {}; rv.offers[0] = Object.assign({}, r0, { amount: n12(val.principal), rate: n12(val.rate), months: n12(val.months), fees: n12(val.fees) }); }
    else if (l.row0) { const r0 = rv[l.f][0] || {}; rv[l.f][0] = Object.assign({}, r0, { name: SRCNAME[b.s], er: n12(val.er), sd: n12(val.sd) }); }
    else rv[l.f] = n12(val);
    if (l.also) Object.assign(rv, l.also);
    if (!used.includes(SRCNAME[b.s])) used.push(SRCNAME[b.s]);
  }
  return used;
}
// small chip next to a field label: "Shared", "From WACC: 10.85%", or "Linked off · Relink"
function fieldBadge(vid, fk) {
  const sh = SHARED_FIELDS[vid] && SHARED_FIELDS[vid][fk];
  if (sh) return `<button type="button" class="bchip sh" data-shared="${sh}" title="Shared value: used by every calculator with this field">Shared</button>`;
  const l = linkFor(vid, fk); if (!l) return '';
  const b = srcOf(l); if (!b) return '';
  if (LK.off[vid + '.' + fk]) return `<span class="bchip off">Linked off · <button type="button" data-relink="${fk}">Relink</button></span>`;
  let val; try { val = b.get(b.e.v, vid === 'compare' ? CS : rawFor(vid)); } catch (_) { return ''; }
  return `<button type="button" class="bchip" data-src="${b.s}" title="Open ${SRCNAME[b.s]}">From ${SRCNAME[b.s]}: ${esc(l.show(val))}</button>`;
}
// typing over a linked field unlinks it; typing in a shared field updates the shared value
function userEdit(vid, fk, rv) {
  const sh = SHARED_FIELDS[vid] && SHARED_FIELDS[vid][fk];
  if (sh) { const v = numOf(rv[fk]); if (v !== null) { SHARED[sh] = v; saveShared(); } return; }
  const l = linkFor(vid, fk); if (!l || !srcOf(l) || LK.off[vid + '.' + fk]) return;
  LK.off[vid + '.' + fk] = true; saveLK();
  const b = document.querySelector(`[data-badge="${fk}"]`); if (b) b.innerHTML = fieldBadge(vid, fk);
}
function relink(vid, fk) { delete LK.off[vid + '.' + fk]; saveLK(); }
// badge clicks (inside any inputs box)
function badgeClick(e, vid, after) {
  const s = e.target.closest('[data-src]'); if (s) { e.preventDefault(); open(s.dataset.src); return true; }
  const r = e.target.closest('[data-relink]'); if (r) { e.preventDefault(); relink(vid, r.dataset.relink); after(); return true; }
  const h = e.target.closest('[data-shared]'); if (h) { e.preventDefault(); openShared(); return true; }
  return false;
}

// ---- Shared values panel (header gear, or any "Shared" chip) ----
function openShared() {
  let d = $('dlg'); if (!d) { d = document.createElement('div'); d.id = 'dlg'; d.className = 'dlg'; document.body.appendChild(d); }
  d.innerHTML = `<div class="dbox" role="dialog" aria-modal="true" aria-label="Shared values"><h2>Shared values</h2><p>Set once; used by every calculator that has the field.</p>
    <div class="fields"><label class="fld"><span class="fl">Risk-free rate (% p.a.)</span><input id="sh-rf" inputmode="decimal" value="${esc(SHARED.rf)}"></label><label class="fld"><span class="fl">Inflation (% p.a.)</span><input id="sh-infl" inputmode="decimal" value="${esc(SHARED.infl)}"></label></div>
    ${segRaw('slab', 'Income tax slab (+4% cess)', [0, 5, 10, 15, 20, 30].map((x) => [String(x), x + '%']), String(SHARED.slab))}${segRaw('regime', 'Tax regime', [['old', 'Old'], ['new', 'New']], SHARED.regime)}
    <div class="dbtns"><button type="button" class="btn" data-d="no">Cancel</button><button type="button" class="btn primary" data-d="ok">Save</button></div></div>`;
  d.hidden = false;
  const tmp = { slab: SHARED.slab, regime: SHARED.regime };
  d.onclick = (e) => {
    const sb = e.target.closest('.seg button'); if (sb) { const k = sb.parentElement.dataset.f; tmp[k] = k === 'slab' ? +sb.dataset.v : sb.dataset.v; sb.parentElement.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === sb))); return; }
    const b = e.target.closest('[data-d]');
    if (b && b.dataset.d === 'ok') { const rf = numOf($('sh-rf').value), inf = numOf($('sh-infl').value); if (rf !== null) SHARED.rf = rf; if (inf !== null) SHARED.infl = inf; Object.assign(SHARED, tmp); saveShared(); d.hidden = true; open(cur, { hl }); toast('Shared values saved'); return; }
    if ((b && b.dataset.d === 'no') || e.target === d) d.hidden = true;
  };
  d.onkeydown = (e) => { if (e.key === 'Escape') d.hidden = true; };
}
