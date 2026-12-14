// ===== APP: sections > screens > tabs, inputs, stage renderer =====
const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* storage blocked: keep in memory only */ } },
};
const toast = (t) => { const el = $('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 1800); };

// ---- NAV DATA: 5 sections, 21 screens; inside a screen the calculators are tabs (a "view" id; mostly the engine key) ----
const ICON = {
  dash: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  invest: '<path d="M4 19V5M4 19h16M8 15l4-4 3 3 5-6"/>',
  borrow: '<path d="M3 10 12 4l9 6M5 10v8m4-8v8m6-8v8m4-8v8M3 20h18"/>',
  biz: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>',
  markets: '<path d="M7 4v16M17 4v16M4 8h6v6H4zM14 10h6v5h-6z"/>',
  everyday: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h2m3 0h3M8 16h2m3 0h3"/>',
};
const SECTIONS = [
  { id: 'dash', name: 'Dashboard', screens: [{ id: 'dashscr', name: 'Dashboard', tabs: ['dash'] }] },
  { id: 'invest', name: 'Investing', screens: [
    { id: 'compare', name: 'Save & compare', tabs: ['compare', 'sip', 'fd', 'rd', 'ppf', 'ssy', 'epf', 'nps', 'ulip'] },
    { id: 'goal', name: 'Goal', tabs: ['goal', 'delay'] },
    { id: 'retire', name: 'Retirement', tabs: ['retirement', 'swp'] },
    { id: 'returns', name: 'Returns', tabs: ['hpr', 'return_series', 'twr_mwr', 'dated_flows'] },
    { id: 'bonds', name: 'Bonds', tabs: ['bond', 'zero', 'curve'] } ] },
  { id: 'borrow', name: 'Borrowing', screens: [
    { id: 'loanscr', name: 'Loan', tabs: ['loan', 'prepayment'] },
    { id: 'loancmp', name: 'Compare loans', tabs: ['loan_compare', 'loan_cost', 'balance_transfer', 'flat_rate'] },
    { id: 'rentbuy', name: 'Rent or buy', tabs: ['rent_buy'] } ] },
  { id: 'biz', name: 'Business', screens: [
    { id: 'cash', name: 'Cash flows', tabs: ['cash_flows'] },
    { id: 'value', name: 'Valuation', tabs: ['dcf', 'wacc', 'ddm', 'multiples', 'dupont'] },
    { id: 'time', name: 'Money over time', tabs: ['tvm', 'annuities', 'interest', 'rate_convert', 'fisher', 'money_market', 'doubling'] },
    { id: 'gstdep', name: 'GST & depreciation', tabs: ['gst', 'depreciation'] } ] },
  { id: 'markets', name: 'Markets & stats', screens: [
    { id: 'risk', name: 'Risk', tabs: ['prices', 'performance', 'ratios', 'var', 'safety_first'] },
    { id: 'port', name: 'Portfolio', tabs: ['portfolio', 'capm', 'rebalance'] },
    { id: 'opts', name: 'Options', tabs: ['black_scholes', 'binomial', 'parity', 'payoff'] },
    { id: 'fwd', name: 'Forwards', tabs: ['forward', 'fx'] },
    { id: 'stats', name: 'Statistics', tabs: ['stats_one', 'stats_two', 'scenarios', 'normal'] } ] },
  { id: 'everyday', name: 'Everyday', screens: [
    { id: 'calcscr', name: 'Calculator', tabs: ['calc'] },
    { id: 'pct', name: 'Percent', tabs: ['percent'] },
    { id: 'datescr', name: 'Dates', tabs: ['dates'] },
    { id: 'taxscr', name: 'Income tax', tabs: ['tax'] } ] },
];
// short tab labels (the page title says the rest)
const TABNAME = {
  compare: 'Compare all', sip: 'SIP', fd: 'FD', rd: 'RD', ppf: 'PPF', ssy: 'SSY', epf: 'EPF', nps: 'NPS', ulip: 'Insurance: ULIP vs term',
  goal: 'Goal SIP', delay: 'Cost of delay', retirement: 'Corpus + withdrawals', swp: 'Withdrawals (SWP)',
  hpr: 'Growth & CAGR', return_series: 'Return series', twr_mwr: 'TWR vs MWR', dated_flows: 'XIRR (dated)',
  bond: 'Bond', zero: 'Zero coupon', curve: 'Yield curve', loan: 'EMI', prepayment: 'Prepayment',
  loan_compare: 'Compare offers', loan_cost: 'True cost (fees)', balance_transfer: 'Balance transfer', flat_rate: 'Flat vs reducing',
  cash_flows: 'NPV · IRR · MIRR', dcf: 'DCF', wacc: 'WACC', ddm: 'Dividend model', multiples: 'Multiples', dupont: 'DuPont',
  tvm: 'TVM', annuities: 'Annuities', interest: 'Interest', rate_convert: 'Rate convert', fisher: 'Real rate', money_market: 'Money market', doubling: 'Doubling',
  gst: 'GST', depreciation: 'Depreciation', prices: 'From prices', performance: 'Performance', ratios: 'Ratios', var: 'VaR', safety_first: 'Safety-first',
  portfolio: 'Mix of assets', capm: 'CAPM', rebalance: 'Rebalance', black_scholes: 'Black-Scholes', binomial: 'Binomial', parity: 'Put-call parity', payoff: 'Payoff',
  forward: 'Forward price', fx: 'Currency', stats_one: 'One list', stats_two: 'Two lists', scenarios: 'Scenarios', normal: 'Normal curve',
};
// extra views that reuse a calculator with its own state (GST = Percent limited to the tax modes)
const VIEWS = { gst: { key: 'percent', name: 'GST', hint: 'Add or remove GST', words: 'gst tax inclusive exclusive cgst sgst invoice', only: { mode: ['add_tax', 'remove_tax'] } } };
const PILL = { loan: 'EMI', sip: 'SIP', fd: 'FD', gst: 'GST', hpr: 'CAGR', calc: 'Calculator', compare: 'Save & compare' };
const DEFAULT_FAVS = ['loan', 'compare', 'sip', 'fd', 'gst', 'hpr', 'calc'];
const today = new Date(); const iso = (t) => t.toISOString().slice(0, 10);
const OVERRIDES = {
  cash_flows: { flows: [{ amount: '-100000' }, { amount: '30000' }, { amount: '35000' }, { amount: '40000' }, { amount: '45000' }] },
  dated_flows: { flows: [{ date: '2025-04-05', amount: '-10000' }, { date: '2025-07-05', amount: '-10000' }, { date: '2025-10-05', amount: '-10000' }, { date: '2026-01-05', amount: '-10000' }, { date: '2026-03-31', amount: '43500' }] },
  dates: { start: iso(today), end: iso(new Date(today.getTime() + 364 * 864e5)) },
  gst: { mode: 'add_tax', a: '10000', b: '18' },
  sip: { step_up: '0' }, nps: { step_up: '0' }, epf: { growth: '0' }, retirement: { have: '0' }, goal: { have: '0' },
};

// ---- ITEMS: one per view id ----
const ITEMS = {};
const engOf = (def) => ({ fields: def.f.map((f) => ({ key: f.k, kind: f.t, columns: (f.c || []).map((x) => ({ key: x.k, kind: x.t })), rows: f.r || [] })) });
for (const def of CATALOGUE) {
  const c = CALCS[def.key] || {};
  ITEMS[def.key] = { key: def.key, ck: def.key, def, calc: c, name: c.name || def.title, hint: c.hint || '', words: c.words || '', eng: engOf(def) };
}
for (const [vid, v] of Object.entries(VIEWS)) ITEMS[vid] = Object.assign({}, ITEMS[v.key], { key: vid, ck: v.key, name: v.name, hint: v.hint, words: v.words, only: v.only });
ITEMS.calc = { key: 'calc', name: 'Calculator', hint: 'Everyday sums, GST in one tap', words: 'calculator basic add sum keypad', def: { title: 'Desk calculator', kw: '' } };
ITEMS.tax = { key: 'tax', name: 'Income tax', hint: 'Old vs new regime, slabs', words: 'income tax slab regime old new 80c tds salary tax', def: { title: 'Income tax (its own page in the app)', kw: '' } };
ITEMS.dash = { key: 'dash', name: 'Dashboard', hint: 'Your saved investments and loans', words: 'dashboard saved my investments loans portfolio home overview', def: { title: 'Saved investments and loans, figures live', kw: '' } };
ITEMS.compare = { key: 'compare', name: 'Save & compare', hint: 'SIP, PPF, FD, NPS… side by side, after tax', words: 'compare save saving savings scheme schemes invest tax free 80c eee best where to invest which', def: { title: 'One amount, every scheme, before and after tax', kw: '' } };
// search-only entries that land on Save & compare with a scheme highlighted
const SCHEME_HIT = { sip: 'sip', fd: 'fd', rd: 'rd', ppf: 'ppf', ssy: 'ssy', epf: 'epf', nps: 'nps', elss: 'elss', tsfd: 'tsfd' };
ITEMS.elss = { key: 'elss', name: 'ELSS tax-saver fund', hint: 'In Save & compare', words: 'elss tax saver fund 80c equity linked saving scheme', def: { title: 'ELSS', kw: '' }, searchOnly: true };
ITEMS.tsfd = { key: 'tsfd', name: 'Tax-saver FD (5 years)', hint: 'In Save & compare', words: 'tax saver fd five year 80c bank deposit', def: { title: 'Tax-saver FD', kw: '' }, searchOnly: true };

const LOC = {};
SECTIONS.forEach((s) => s.screens.forEach((sc) => sc.tabs.forEach((t) => { LOC[t] = { sec: s, scr: sc }; })));
LOC.elss = LOC.tsfd = LOC.compare;
const ALIAS = { 'home loan': 'loan', 'car loan': 'loan', 'personal loan': 'loan', emi: 'loan', gst: 'gst', cagr: 'hpr', retire: 'retirement', shares: 'ddm', options: 'black_scholes', interest: 'interest', tax: 'tax', xirr: 'dated_flows', irr: 'cash_flows', npv: 'cash_flows', sukanya: 'ssy', 'black scholes': 'black_scholes' };
const ORDER = SECTIONS.flatMap((s) => s.screens.flatMap((sc) => sc.tabs)).concat(['elss', 'tsfd']);

const raw = {};
function rawFor(vid) {
  if (!raw[vid]) {
    const o = {}; for (const f of ITEMS[vid].def.f) o[f.k] = f.t === 'table' ? (f.r || []).map((r) => ({ ...r })) : f.t === 'flows' || f.t === 'dated_flows' ? [] : f.v;
    Object.assign(o, JSON.parse(JSON.stringify(OVERRIDES[vid] || {})));
    raw[vid] = o;
  }
  return raw[vid];
}

// ---- SEARCH ----
const where = (vid) => { const l = LOC[vid]; return l ? `${l.sec.name} › ${l.scr.name}` : ''; };
function hay(it) { return [it.name, it.hint, it.def.title, it.def.kw, it.words, TABNAME[it.key] || '', where(it.key), it.key].join(' ').toLowerCase(); }
function search(q) {
  const toks = q.toLowerCase().trim().split(/\s+/).filter(Boolean); if (!toks.length) return [];
  const q1 = q.toLowerCase().trim();
  return Object.values(ITEMS).map((it) => {
    const h = hay(it), nm = it.name.toLowerCase();
    if (!toks.every((t) => h.includes(t))) return null;
    const own = [it.name, it.hint, it.def.title, it.def.kw, it.words].join(' ').toLowerCase();
    const score = ALIAS[q1] === it.key ? -1 : nm.startsWith(q1) ? 0 : nm.includes(q1) ? 1 : own.includes(q1) ? 2 : toks.every((t) => own.includes(t)) ? 3 : 4;
    return { it, score };
  }).filter(Boolean).sort((a, b) => a.score - b.score || ORDER.indexOf(a.it.key) - ORDER.indexOf(b.it.key)).map((x) => x.it);
}
// a search hit: savings schemes land on Save & compare with that scheme highlighted
function go(vid) { if (SCHEME_HIT[vid]) open('compare', { hl: SCHEME_HIT[vid] }); else open(vid); }

// ---- STATE ----
let favs = store.get('hisaab2.favs', DEFAULT_FAVS).filter((k) => ITEMS[k]);
let recentOpen = store.get('hisaab2.recent', []).filter((k) => ITEMS[k] && !ITEMS[k].searchOnly);
let cur = null, hl = null;
const lastScr = {}, lastTab = {};

// ---- CHROME: section tabs (desktop top, phone bottom bar), screen sub-tabs, pills ----
function renderChrome() {
  const L = LOC[cur], ic = (id) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[id]}</svg>`;
  $('secs').innerHTML = SECTIONS.map((s) => `<button type="button" data-sec="${s.id}" ${s === L.sec ? 'aria-current="page"' : ''}>${esc(s.name)}</button>`).join('');
  $('bnav').innerHTML = SECTIONS.map((s) => `<button type="button" data-sec="${s.id}" ${s === L.sec ? 'aria-current="page"' : ''}>${ic(s.id)}<span>${esc(BNAME[s.id] || s.name)}</span></button>`).join('');
  $('scrs').hidden = L.sec.screens.length < 2;
  $('scrs').innerHTML = `<div class="in">${L.sec.screens.map((sc) => `<button type="button" data-scr="${sc.id}" ${sc === L.scr ? 'aria-current="page"' : ''}>${esc(sc.name)}</button>`).join('')}</div>`;
  $('pills').innerHTML = favs.map((k) => `<button type="button" class="pill" data-k="${k}" aria-pressed="${k === cur}">${esc(PILL[k] || TABNAME[k] || ITEMS[k].name)}</button>`).join('');
  const a = $('scrs').querySelector('[aria-current]'); if (a && a.scrollIntoView) a.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
const BNAME = { dash: 'Dashboard', invest: 'Invest', borrow: 'Borrow', biz: 'Business', markets: 'Markets', everyday: 'Everyday' };
const secById = (id) => SECTIONS.find((s) => s.id === id);
function openScreen(sc) { open(lastTab[sc.id] || sc.tabs[0]); }
function openSection(id) { const s = secById(id); openScreen(s.screens.find((x) => x.id === lastScr[s.id]) || s.screens[0]); }
$('secs').onclick = $('bnav').onclick = (e) => { const b = e.target.closest('[data-sec]'); if (b) openSection(b.dataset.sec); };
$('scrs').onclick = (e) => { const b = e.target.closest('[data-scr]'); if (b) openScreen(LOC[cur].sec.screens.find((x) => x.id === b.dataset.scr)); };
$('pills').onclick = (e) => { const b = e.target.closest('[data-k]'); if (b) open(b.dataset.k); };

// ---- SEARCH UI: desktop dropdown, phone sheet ----
const itemBtn = (k) => { const it = ITEMS[k]; return `<button type="button" class="it" data-k="${k}"><span class="grpname">${esc(where(k))}</span>${esc(it.name)}<small>${esc(it.hint)}</small></button>`; };
function listHTML(q) {
  if (q) { const r = search(q); return r.length ? r.slice(0, 40).map((it) => itemBtn(it.key)).join('') : '<div class="empty">Nothing matches. Try “loan”, “retire”, “sukanya”, “shares”.</div>'; }
  const rec = recentOpen.slice(0, 5);
  return `<h3>★ Favourites</h3>${favs.map((k) => itemBtn(k)).join('')}${rec.length ? `<h3>Recent</h3>${rec.map((k) => itemBtn(k)).join('')}` : ''}` +
    SECTIONS.map((s) => `<h3>${esc(s.name)}</h3>${s.screens.map((sc) => `<button type="button" class="it" data-scr2="${sc.id}">${esc(sc.name)}<small>${esc(sc.tabs.map((t) => TABNAME[t] || ITEMS[t].name).join(' · '))}</small></button>`).join('')}`).join('');
}
function renderQ() { const q = $('q').value.trim(); $('qres').innerHTML = listHTML(q); $('qres').hidden = false; }
function closeQ() { $('qres').hidden = true; }
$('q').addEventListener('focus', renderQ);
$('q').addEventListener('input', renderQ);
$('q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { const r = search($('q').value); if (r[0]) { $('q').value = ''; go(r[0].key); $('q').blur(); closeQ(); } } if (e.key === 'Escape') { $('q').value = ''; closeQ(); $('q').blur(); } });
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.qwrap')) closeQ(); });
const pickList = (e) => {
  const b = e.target.closest('[data-k]'); if (b) { closeQ(); closeSheet(); $('q').value = ''; go(b.dataset.k); return; }
  const s = e.target.closest('[data-scr2]'); if (s) { closeQ(); closeSheet(); SECTIONS.forEach((x) => x.screens.forEach((sc) => { if (sc.id === s.dataset.scr2) openScreen(sc); })); }
};
$('qres').addEventListener('click', pickList);
$('sbody').addEventListener('click', pickList);
function renderSheet() { $('sbody').innerHTML = listHTML($('sq').value.trim()); }
function openSheet() { renderSheet(); const s = $('sheet'); s.hidden = false; requestAnimationFrame(() => { s.classList.add('on'); $('scrim').classList.add('on'); }); setTimeout(() => $('sq').focus({ preventScroll: true }), 60); }
function closeSheet() { const s = $('sheet'); if (s.hidden) return; s.classList.remove('on'); $('scrim').classList.remove('on'); setTimeout(() => { s.hidden = true; }, reduceMotion() ? 0 : 260); }
$('allbtn').onclick = openSheet; $('gear').onclick = () => openShared(); $('sclose').onclick = closeSheet; $('scrim').onclick = closeSheet;
$('sq').addEventListener('input', renderSheet);
$('sq').addEventListener('keydown', (e) => { if (e.key === 'Enter') { const r = search($('sq').value); if (r[0]) { closeSheet(); go(r[0].key); } } });
const wide = () => window.matchMedia('(min-width: 900px)').matches;
document.addEventListener('keydown', (e) => {
  const inField = e.target.matches('input, textarea, select');
  if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !inField)) { e.preventDefault(); if (wide()) { $('q').focus(); $('q').select(); } else openSheet(); return; }
  if (e.key === 'Escape') { closeSheet(); closeQ(); }
});

// ---- OPEN A VIEW (section > screen > tab) ----
function open(vid, opts = {}) {
  if (ITEMS[vid] && ITEMS[vid].searchOnly) { go(vid); return; }
  if (!ITEMS[vid] || !LOC[vid]) vid = 'loan';
  const nhl = vid === 'compare' ? (opts.hl || null) : null;
  if (nhl && nhl !== hl) { cmpShown = null; cmpOut.did = false; }
  hl = nhl;
  if (!opts.fromDash) editing = null;
  cur = vid; closeSheet(); closeQ();
  const L = LOC[vid]; lastScr[L.sec.id] = L.scr.id; lastTab[L.scr.id] = vid;
  if (vid !== 'tax') { recentOpen = [vid, ...recentOpen.filter((k) => k !== vid)].slice(0, 8); store.set('hisaab2.recent', recentOpen); }
  try { history.replaceState(null, '', '#' + vid + (hl ? '?hl=' + hl : '')); } catch (_) { /* */ }
  renderChrome(); renderPage();
  window.scrollTo({ top: 0 });
}
function renderPage() {
  const L = LOC[cur], it = ITEMS[cur], tabs = L.scr.tabs;
  $('page').innerHTML = `<div class="phead"><div><h1>${esc(L.scr.name)}</h1><p>${esc(tabs.length > 1 ? it.def.title : it.hint || it.def.title)}</p></div>${starBtn(cur)}</div>` +
    (tabs.length > 1 ? `<div class="ctabs" role="tablist" aria-label="${esc(L.scr.name)}">${tabs.map((t) => `<button type="button" role="tab" data-tab="${t}" aria-selected="${t === cur}">${esc(TABNAME[t] || ITEMS[t].name)}</button>`).join('')}</div>` : '') +
    '<div id="view"></div>';
  wireStar(cur);
  const ct = $('page').querySelector('.ctabs');
  if (ct) { ct.onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) open(b.dataset.tab); }; const a = ct.querySelector('[aria-selected="true"]'); if (a) ct.scrollLeft = Math.max(0, a.offsetLeft - 24); }
  if (cur === 'calc') renderKeypad(); else if (cur === 'tax') renderTax(); else if (cur === 'compare') renderCompare(); else if (cur === 'dash') renderDash(); else renderCalc(cur);
}
function starBtn(key) { const on = favs.includes(key); return `<button type="button" class="star" id="star" aria-pressed="${on}" aria-label="${on ? 'Remove from' : 'Add to'} favourites" title="${on ? 'Remove from' : 'Add to'} favourites">${on ? '★' : '☆'}</button>`; }
function wireStar(key) { $('star').onclick = () => { favs = favs.includes(key) ? favs.filter((k) => k !== key) : [...favs, key]; store.set('hisaab2.favs', favs); $('star').outerHTML = starBtn(key); wireStar(key); renderChrome(); toast(favs.includes(key) ? 'Added to favourites' : 'Removed from favourites'); }; }
const FOOT = '';

// ---- INPUT COMPONENTS: slider (+editable number), segmented choice, date / text field, editable table ----
const decs = (step) => { const s = String(step); return s.includes('.') ? Math.min(4, s.split('.')[1].length) : 0; };
const numOf = (s) => { const t = String(s ?? '').replace(/[,₹\s%]/g, '').replace(/−/g, '-'); return t === '' || isNaN(+t) ? null : +t; };
const LABELS = {
  'Already saved for it': 'Existing savings', 'Saved for retirement already': 'Existing savings', 'For how many years': 'Tenure (years)', 'Grow how many times': 'Multiple',
  'Home value rises a year (%)': 'Property appreciation (% p.a.)', 'Rent rises a year (%)': 'Rent escalation (% p.a.)', 'Rent a month now': 'Monthly rent',
  'I have a': 'Input type', 'I have': 'Input type', 'I know the': 'Input type', 'Find': 'Calculate', 'Find the': 'Calculate', 'Use it to': 'Apply prepayment to',
  'Raise the SIP each year by (%)': 'Annual step-up (%)', 'Raise it each year by (%)': 'Annual step-up (%)', 'Raise the withdrawal each year by (%)': 'Annual increase (%)',
  'Your expected return for it (%)': 'Expected return (%)', 'Your share (%)': 'Share (%)', "Inflation (%), to show today's money": 'Inflation (% p.a.)',
  "Cost of the goal in today's money": 'Goal amount (present value)', 'Inflation for this goal (%)': 'Inflation (% p.a.)', 'Years to the goal': 'Tenure (years)', 'Monthly expenses today': 'Monthly expenses (current)',
  'Interest rate, annual (%)': 'Interest rate (% p.a.)', 'Interest rate (%)': 'Interest rate (% p.a.)', 'Expected return, annual (%)': 'Expected return (% p.a.)', 'Expected return (%)': 'Expected return (% p.a.)', 'Return, annual (%)': 'Expected return (% p.a.)',
  'Expected return a year (%)': 'Expected return (% p.a.)', 'Standard deviation a year (%)': 'Volatility (% p.a.)', 'Monthly SIP': 'Investment amount (monthly)', 'Lump sum at the start': 'Lump sum',
  'Loan amount (or balance now)': 'Loan outstanding', '…paid in month': 'Prepayment month', 'Compare after (years)': 'Horizon (years)',
  'Loan years': 'Tenure (years)', 'Tenure: months': 'Tenure (months)', 'Months left': 'Remaining tenure (months)', 'Rate now (%)': 'Current rate (%)', 'Invested at the': 'Investment timing',
  'Prices are': 'Price frequency', 'Rates are': 'Compounding', 'The price is of a': 'Option type', 'Period given as': 'Period', 'The period is a': 'Period', 'Discount rate (%)': 'Discount rate (% p.a.)',
  'Return on money invested (%)': 'Return on investments (% p.a.)', 'Salary rise each year (%)': 'Salary growth (% p.a.)', 'Basic + DA a month': 'Basic + DA (monthly)', 'Money in (+) or out (−)': 'Cash flow (+ in, − out)',
};
const cleanLabel = (f) => (LABELS[f.l] || f.l).replace(/\s*\((%|₹)\)/, '').replace(/^…/, '…');
const TERMS = {
  'You put in': 'Total investment', 'Your monthly EMI': 'Monthly EMI', 'Your SIP grows to': 'Maturity value', 'Your money lasts': 'Duration', 'Waiting costs you': 'Cost of delay',
  'Interest you save': 'Interest saved', 'True rate you pay (APR)': 'APR', 'Money you actually get': 'Net amount received', 'Lump sum you take': 'Lump sum (60%)', 'Most you can lose': 'Maximum loss',
  'Most you can make at expiry': 'Maximum profit at expiry', 'Your return': 'Return', 'Maturity amount': 'Maturity value', 'PPF at maturity': 'Maturity value', 'Sukanya Samriddhi at 21 years': 'Maturity value (year 21)',
  'EPF balance at the end': 'Maturity value', 'Monthly SIP needed': 'Required monthly SIP', 'Return it should earn': 'Required return', 'Monthly withdrawal it supports': 'Sustainable monthly withdrawal',
  'Least likely to fall short': 'Highest safety-first ratio', 'Worth today': 'Present value', 'The date is': 'Date', 'Amount at the end': 'Future value', 'Growth': 'Returns', 'Total deposited': 'Total investment',
  'Contributions': 'Total investment', 'Deposits': 'Total investment', 'Interest earned': 'Interest', 'Interest (tax-free)': 'Interest (tax-free)', 'Corpus needed at retirement': 'Required corpus',
  'Money multiple': 'Wealth ratio', 'Deposited (15 years)': 'Total investment (15 years)', 'Her age at maturity': 'Age at maturity', 'Going in each month now': 'Monthly contribution',
};
const term = (t) => { const s = String(t ?? ''); return TERMS[s] || s.replace(/^Your /, '').replace(/^You /, ''); };
function defaultRange(f) {
  const v = Math.abs(numOf(f.v) || 0);
  if (f.t === 'percent') return [0, Math.max(30, Math.ceil(v * 2)), v % 1 ? 0.05 : 0.5];
  if (f.t === 'money') { const top = Math.max(1000, 10 ** Math.ceil(Math.log10(Math.max(v, 1) * 4))); return [numOf(f.v) < 0 ? -top : 0, top, top / 1000]; }
  if (f.t === 'int') return [0, Math.max(10, Math.ceil(v * 3)), 1];
  return [0, Math.max(10, Math.ceil(v * 3)), v % 1 ? 0.01 : 1];
}
function slHTML(id, fk, label, kind, val, [mn, mx, step], badge = '') {
  const v = numOf(val) ?? 0, d = decs(step);
  const unitPre = kind === 'money' ? '<small>₹</small>' : '', unitPost = kind === 'percent' ? '<small>%</small>' : '';
  const endF = (x) => (kind === 'money' ? short(x) : fmt(x, d) + (kind === 'percent' ? '%' : ''));
  return `<div class="sl" data-f="${fk}"><div class="row"><span class="lw"><label for="${id}-r">${esc(label)}</label>${badge ? `<span data-badge="${fk}">${badge}</span>` : ''}</span><span class="v">${unitPre}<input id="${id}" data-f="${fk}" inputmode="decimal" value="${fmt(v, Math.max(d, decs(String(v))))}" aria-label="${esc(label)}">${unitPost}</span></div>
    <input type="range" id="${id}-r" data-f="${fk}" min="${mn}" max="${mx}" step="${step}" value="${Math.min(mx, Math.max(mn, v))}"><div class="ends"><span>${endF(mn)}</span><span>${endF(mx)}</span></div></div>`;
}
function sliderHTML(key, f, val) { const it = ITEMS[key]; return slHTML('f-' + f.k, f.k, cleanLabel(f), f.t, val, (it.calc.ranges && it.calc.ranges[f.k]) || defaultRange(f), fieldBadge(key, f.k)); }
const fillRange = (r) => r.style.setProperty('--p', `${((r.value - r.min) / (r.max - r.min || 1)) * 100}%`);
function segRaw(fk, label, opts, val, cls = '') {
  return `<div class="segf ${cls}"><span>${esc(label)}</span><div class="seg" role="group" aria-label="${esc(label)}" data-f="${fk}">${opts.map(([v, l]) => `<button type="button" data-v="${esc(v)}" aria-pressed="${String(v) === String(val)}">${esc(l)}</button>`).join('')}</div></div>`;
}
function segHTML(vid, f, val) {
  const it = ITEMS[vid], ui = VIEW_UI[vid] || {}, rl = ui.seg && ui.seg[f.k];
  let opts = f.o; if (it.only && it.only[f.k]) opts = opts.filter(([v]) => it.only[f.k].includes(v));
  if (rl) opts = opts.map(([v, l]) => [v, rl[1][v] || l]);
  return segRaw(f.k, rl ? rl[0] : cleanLabel(f), opts, val);
}
function fieldHTML(f, val) {
  const type = f.t === 'date' ? 'date' : 'text';
  const bd = fieldBadge(cur, f.k);
  return `<label class="fld"><span class="fl">${esc(cleanLabel(f))}${f.t === 'percent' ? ' (%)' : f.t === 'money' ? ' (₹)' : ''}${bd ? ` <span data-badge="${f.k}">${bd}</span>` : ''}</span><input type="${type}" data-f="${f.k}" ${type === 'text' ? 'inputmode="decimal"' : ''} value="${esc(val ?? '')}" placeholder="${f.opt ? 'Optional' : ''}">${f.h ? `<small>${esc(f.h)}</small>` : ''}</label>`;
}
const FLOW_COLS = { flows: [{ k: 'amount', l: 'Amount (paid −, received +)', t: 'money' }, { k: 'count', l: 'Times in a row', t: 'int', opt: 1 }], dated_flows: [{ k: 'date', l: 'Date', t: 'date' }, { k: 'amount', l: 'Amount (paid −, received +)', t: 'money' }] };
const colsOf = (f) => f.c || FLOW_COLS[f.t];
// phone: a compact read-only summary + one big button to the full-screen editor
function tsumHTML(f, rows) {
  const cols = colsOf(f), cell = (c, v) => (v === '' || v === undefined || v === null ? '—' : c.t === 'date' ? dshow(v) : c.t === 'text' || numOf(v) === null ? v : fmt(numOf(v), decs(String(numOf(v)))));
  const lab = (i) => (f.t === 'flows' ? 'CF' + i : String(i + 1));
  const bd = fieldBadge(cur, f.k);
  return `<div class="tsum"><div class="fl">${esc(cleanLabel(f))}${bd ? ` <span data-badge="${f.k}">${bd}</span>` : ''}</div><ol>${rows.slice(0, 4).map((r, i) => `<li><span class="n">${lab(i)}</span>${cols.map((c) => `<span>${esc(cell(c, r[c.k]))}</span>`).join('<i>·</i>')}</li>`).join('')}</ol>${rows.length > 4 ? `<div class="mut">+ ${rows.length - 4} more</div>` : ''}<button type="button" class="btn primary big" data-act="edit">Edit rows (${rows.length})</button></div>`;
}
const OFFER_RANGE = { amount: [100000, 20000000, 50000], rate: [5, 20, 0.05], months: [6, 360, 1], fees: [0, 200000, 500] };
function cardsHTML(f, rows) {
  const cols = colsOf(f).filter((c) => c.k !== 'name');
  return `<div class="tblf cards" data-t="${f.k}"><div class="bar2"><span class="fl">Loan offers <small class="mut ohint">· swipe for more (${rows.length})</small>${fieldBadge('loan_compare', 'offers') ? ` <span data-badge="offers">${fieldBadge('loan_compare', 'offers')}</span>` : ''}</span><span class="chips"><button type="button" class="btn sm" data-act="paste">Paste from Excel</button></span></div>
    <div class="orail">${rows.map((r, i) => `<div class="ocard" data-r="${i}"><div class="ohead"><input class="oname" data-r="${i}" data-c="name" value="${esc(r.name ?? '')}" aria-label="Lender name, offer ${i + 1}"><button type="button" class="x" data-act="del" data-r="${i}" aria-label="Remove offer ${i + 1}" ${rows.length <= 2 ? 'disabled' : ''}>×</button></div>
      ${cols.map((c) => slHTML(`o${i}-${c.k}`, c.k, c.l.replace(' paid up front', ''), c.t === 'number' ? 'int' : c.t, r[c.k], OFFER_RANGE[c.k] || [0, 100, 1])).join('')}</div>`).join('')}
      <button type="button" class="ocard oadd" data-act="add"><span>+</span>Add offer</button></div>
    <div class="paste" hidden><span class="fl">Copy the cells in Excel (${colsOf(f).map((c) => esc(c.l)).join(' · ')}) and paste them here.</span><textarea aria-label="Paste rows"></textarea><div class="chips"><button type="button" class="btn sm primary" data-act="usepaste">Use these rows</button><button type="button" class="btn sm" data-act="cancelpaste">Cancel</button></div></div></div>`;
}
function tableHTML(f, rows) {
  const cols = f.c || FLOW_COLS[f.t];
  const bd = fieldBadge(cur, f.k);
  return `<div class="tblf" data-t="${f.k}">${tsumHTML(f, rows)}<div class="dtab"><div class="bar2"><span class="fl">${esc(cleanLabel(f))}${bd ? ` <span data-badge="${f.k}">${bd}</span>` : ''}${f.h ? ` <small class="mut">· ${esc(f.h)}</small>` : ''}</span><span class="chips"><button type="button" class="btn sm" data-act="add">+ Row</button><button type="button" class="btn sm" data-act="paste">Paste from Excel</button></span></div>
    <div class="et"><table><thead><tr><th>#</th>${cols.map((c) => `<th>${esc(c.l)}</th>`).join('')}<th></th></tr></thead><tbody>${rows.map((r, i) => `<tr><td class="n">${f.t === 'flows' ? 'CF' + i : i + 1}</td>${cols.map((c) => `<td><input data-r="${i}" data-c="${c.k}" type="${c.t === 'date' ? 'date' : 'text'}" ${c.t === 'date' || c.t === 'text' ? '' : 'inputmode="decimal"'} value="${esc(r[c.k] ?? '')}" aria-label="${esc(c.l)} row ${i + 1}" ${c.opt ? 'placeholder="—"' : ''}></td>`).join('')}<td><button type="button" class="x" data-act="del" data-r="${i}" aria-label="Remove row ${i + 1}">×</button></td></tr>`).join('')}</tbody></table></div>
    <div class="paste" hidden><span class="fl">Copy the cells in Excel (${cols.map((c) => esc(c.l)).join(' · ')}) and paste them here.</span><textarea aria-label="Paste rows"></textarea><div class="chips"><button type="button" class="btn sm primary" data-act="usepaste">Use these rows</button><button type="button" class="btn sm" data-act="cancelpaste">Cancel</button></div></div></div></div>`;
}
function visible(vid, f) {
  const rv = rawFor(vid), def = ITEMS[vid].def;
  if (f.w && !Object.entries(f.w).every(([k, vs]) => vs.map(String).includes(String(rv[k])))) return false;
  const sv = def.f.find((x) => x.t === 'solve'); if (sv && f.k === rv[sv.k] && f.t !== 'solve') return false;
  return true;
}

// ---- PER-VIEW UI EXTRAS: Loan gets a "Loan type" row and a "Work out" row ----
const LOAN_TYPES = [];
const VIEW_UI = {
  loan_compare: { cards: true },
  loan: { seg: { solve: ['Calculate', { emi: 'EMI', rate: 'Rate', months: 'Tenure' }] } },
};
const ADV = { sip: ['timing', 'basis'], goal: ['timing', 'basis'], black_scholes: ['rate_type'], binomial: ['rate_type'], forward: ['compounding'], fx: ['basis_d', 'basis_f'], var: ['basis'], fd: ['compounding'] };

// ---- HOOKS: a view may reshape the result for the screen (calculator maths untouched) ----
const HOOKS = {
  // Compare offers: extra total outflow (EMIs x months + fees) over the cheapest; the engine's answer (lowest true rate) stays the hero
  loan_compare(R, v) {
    const outs = v.offers.map((o) => { const e = CALCS.loan.compute(parseInputs(ITEMS.loan.eng, { solve: 'emi', principal: String(o.amount), rate: String(o.rate), months: String(o.months), emi: '', start: '', from_month: '', to_month: '' })).main; return e * o.months + (o.fees || 0); });
    const lo = Math.min(...outs), k = outs.indexOf(lo);
    R.chart = { type: 'bars', unit: 'money', labels: v.offers.map((o) => o.name), tips: v.offers.map((o, i) => `${o.name} · pays ${rs(outs[i])} in all`),
      series: [{ name: 'Extra cost vs cheapest', values: outs.map((x) => x - lo), c: 1 }], dots: [{ at: k, y: 0, label: 'Cheapest' }], aria: 'Extra total cost of each offer over the cheapest' };
    R.tiles = R.tiles.concat([['Lowest total paid', `${v.offers[k].name} · ${rs(lo)}`]]);
    if (v.offers[k].name !== R.main) R.say += ` By total paid (EMIs + fees), ${v.offers[k].name} costs least; the true rate also counts when you pay, so the two can differ when loans or tenures differ.`;
    return R;
  },
  // Retirement: savings building up to the corpus, then the corpus drawn down (the SWP calculator), on one chart
  retirement(R, v) {
    if (!R.chart || !(R.main > 0)) return R;
    let S;
    try { S = CALCS.swp.compute(parseInputs(ITEMS.swp.eng, { mode: 'last', corpus: String(R.main), rate: String(v.post_return), withdrawal: String(R.vals.expense_then), years: '', increase: String(v.inflation) })); } catch (_) { return R; }
    const c = R.chart, n = c.labels.length, age = v.age, ra = v.retire_age;
    const build = c.series[0].values.map((x, k) => x + c.series[1].values[k]);
    const draw = S.chart.series[0].values.slice(1); // year ends after retiring
    const labels = c.labels.concat(draw.map((_, k) => 'Age ' + fmt(ra + k + 1, 0)));
    const tips = c.tips.concat(draw.map((_, k) => `Year ${k + 1} of retirement`));
    const s1 = build.concat(draw.map(() => NaN)), s2 = build.map((x, k) => (k === n - 1 ? R.main : NaN)).concat(draw);
    const lastsTo = S.main === 'more than 100 years' ? null : ra + S.main / 12;
    R.chart = { type: 'line', unit: 'money', labels, tips, noArea: true,
      series: [{ name: 'Savings building up', values: s1, c: 1 }, { name: 'Corpus while you draw from it', values: s2, c: 2 }],
      hline: [{ y: R.main, label: 'Needed ' + short(R.main) }],
      aria: 'Savings building up to retirement, then the corpus drawn down by monthly withdrawals' };
    R.tiles = R.tiles.concat([['Money lasts to age', lastsTo === null ? '100+ years' : fmt(lastsTo, 1)]]);
    R.say += ` Drawing ${rs(R.vals.expense_then)} a month, raised with inflation, the corpus lasts until about age ${lastsTo === null ? 'well past 100' : fmt(lastsTo, 0)}.`;
    return R;
  },
};

// ---- FULL-SCREEN ROW EDITOR (phone): one card per row, fields stacked, + Add row, Paste, Done ----
function openEditor(vid, tk) {
  const f = ITEMS[vid].def.f.find((x) => x.k === tk), cols = colsOf(f), rv = rawFor(vid);
  let ed = $('editor'); if (!ed) { ed = document.createElement('div'); ed.id = 'editor'; ed.className = 'editor'; ed.setAttribute('role', 'dialog'); ed.setAttribute('aria-modal', 'true'); document.body.appendChild(ed); }
  ed.setAttribute('aria-label', 'Edit ' + cleanLabel(f));
  const blank = () => Object.fromEntries(cols.map((c) => [c.k, '']));
  const draw = () => {
    ed.innerHTML = `<div class="ehead"><h2>${esc(cleanLabel(f))}</h2><button type="button" class="btn primary" data-e="done">Done</button></div>
      <div class="ebody">${f.h ? `<p class="mut">${esc(f.h)}</p>` : ''}${rv[tk].map((r, i) => `<div class="erow"><div class="etop"><b>${f.t === 'flows' ? 'CF' + i : 'Row ' + (i + 1)}</b><button type="button" class="x" data-e="del" data-r="${i}" aria-label="Remove row ${i + 1}">×</button></div>${cols.map((c) => `<label class="fld"><span class="fl">${esc(c.l)}</span><input data-r="${i}" data-c="${c.k}" type="${c.t === 'date' ? 'date' : 'text'}" ${c.t === 'date' || c.t === 'text' ? '' : 'inputmode="decimal"'} value="${esc(r[c.k] ?? '')}" ${c.opt ? 'placeholder="Optional"' : ''}></label>`).join('')}</div>`).join('')}
      <div class="paste" hidden><span class="fl">Paste cells from Excel (${cols.map((c) => esc(c.l)).join(' · ')}).</span><textarea aria-label="Paste rows"></textarea><div class="chips"><button type="button" class="btn primary" data-e="usepaste">Use these rows</button></div></div></div>
      <div class="efoot"><button type="button" class="btn" data-e="add">+ Add row</button><button type="button" class="btn" data-e="paste">Paste</button><button type="button" class="btn primary" data-e="done">Done</button></div>`;
  };
  const close = () => { ed.hidden = true; document.body.classList.remove('noscroll'); renderInputs(vid); compute(vid); };
  ed.oninput = (e) => { const t = e.target; if (t.dataset.c) { rv[tk][+t.dataset.r][t.dataset.c] = t.value; schedule(() => compute(vid)); } };
  ed.onclick = (e) => {
    const b = e.target.closest('[data-e]'); if (!b) return; const a = b.dataset.e;
    if (a === 'done') close();
    if (a === 'add') { rv[tk].push(blank()); draw(); const rows = ed.querySelectorAll('.erow'); const ins = rows.length ? rows[rows.length - 1].querySelector('input') : null; if (ins) ins.focus(); ed.querySelector('.ebody').scrollTop = 1e6; }
    if (a === 'del') { rv[tk].splice(+b.dataset.r, 1); draw(); schedule(() => compute(vid)); }
    if (a === 'paste') { const p = ed.querySelector('.paste'); p.hidden = !p.hidden; if (!p.hidden) { p.querySelector('textarea').focus(); p.scrollIntoView({ block: 'nearest' }); } }
    if (a === 'usepaste') {
      const lines = ed.querySelector('textarea').value.replace(/\r/g, '').split('\n').filter((l) => l.trim());
      const rows = lines.map((l) => { const cells = l.includes('\t') ? l.split('\t') : l.split(/;|\s{2,}/); const o = blank(); cols.forEach((c, i) => { let v = (cells[i] ?? '').trim(); if (c.t === 'date') { const m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/); if (m) v = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; } else if (c.t !== 'text') v = v.replace(/[₹,%\s]/g, '').replace(/^\((.*)\)$/, '-$1'); o[c.k] = v; }); return o; })
        .filter((o, i) => !(i === 0 && cols.some((c) => c.t !== 'text' && c.t !== 'date' && o[c.k] !== '' && isNaN(+o[c.k]))));
      if (!rows.length) { toast('No rows found'); return; }
      rv[tk] = rows; draw(); schedule(() => compute(vid)); toast(`${rows.length} rows pasted`);
    }
  };
  draw(); ed.hidden = false; document.body.classList.add('noscroll');
  const first = ed.querySelector('.ebody input'); if (first) first.focus({ preventScroll: true });
}

// ---- STAGE RENDERER (one for every calculator tab) ----
let chartObj = null, pending = 0, detailsOpen = false;
function renderCalc(vid) {
  $('view').innerHTML = `<section class="stage" aria-live="off">
    <div class="head"><div style="min-width:0"><div class="kicker" id="kick"></div><div class="hero" id="hero"></div><div class="hero-sub" id="heroSub"></div></div><div class="hright"><div class="ring" id="ring"></div><div class="legend" id="legend"></div></div></div>
    <div class="chart" id="chart"></div>
    <div class="inputs" id="inputs"></div>
    <div class="tiles" id="tiles"></div>
    <div class="foot"><p class="lnote" id="pnote"></p><div class="btns"><button class="btn" type="button" id="copy">Copy</button><span id="savebox"></span><button class="btn primary" type="button" id="keep">Keep answer</button></div></div>
    <div id="more"></div>
  </section>`;
  chartObj = makeChart($('chart'));
  detailsOpen = false;
  applyLinks(vid, rawFor(vid));
  renderInputs(vid); compute(vid);
}
function renderInputs(vid) {
  const it = ITEMS[vid], rv = rawFor(vid), ui = VIEW_UI[vid] || {}, fs = it.def.f.filter((f) => visible(vid, f));
  const adv = ADV[vid] || [];
  const segs = fs.filter((f) => (f.t === 'choice' || f.t === 'solve') && !adv.includes(f.k)), advSegs = fs.filter((f) => f.t === 'choice' && adv.includes(f.k));
  const tables = fs.filter((f) => ['table', 'flows', 'dated_flows'].includes(f.t));
  const isNum = (f) => ['number', 'money', 'percent', 'int'].includes(f.t);
  const sl = fs.filter((f) => isNum(f) && !f.opt);
  const extra = fs.filter((f) => (isNum(f) && !sl.includes(f)) || f.t === 'date');
  const main = extra.filter((f) => !f.opt), opt = extra.filter((f) => f.opt);
  const nMore = opt.length + advSegs.length;
  $('inputs').innerHTML = (segs.length ? `<div class="segs">${segs.map((f) => segHTML(vid, f, rv[f.k])).join('')}</div>` : '') +
    tables.map((f) => (ui.cards ? cardsHTML(f, rv[f.k] || []) : tableHTML(f, rv[f.k] || []))).join('') +
    (sl.length ? `<div class="sliders">${sl.map((f) => sliderHTML(vid, f, rv[f.k])).join('')}</div>` : '') +
    (main.length ? `<div class="fields">${main.map((f) => fieldHTML(f, rv[f.k])).join('')}</div>` : '') +
    (nMore ? `<details class="more" ${moreOpen[vid] ? 'open' : ''}><summary>More inputs (${nMore})</summary>${advSegs.length ? `<div class="segs">${advSegs.map((f) => segHTML(vid, f, rv[f.k])).join('')}</div>` : ''}${opt.length ? `<div class="fields">${opt.map((f) => fieldHTML(f, rv[f.k])).join('')}</div>` : ''}</details>` : '');
  const md = $('inputs').querySelector('details.more'); if (md) md.ontoggle = () => { moreOpen[vid] = md.open; };
  $('inputs').querySelectorAll('input[type=range]').forEach(fillRange);
  wireInputs(vid);
}
const moreOpen = {};
function schedule(fn) { if (pending) return; pending = requestAnimationFrame(() => { pending = 0; fn(); }); }
function wireInputs(vid) {
  const box = $('inputs'), rv = rawFor(vid), it = ITEMS[vid], ui = VIEW_UI[vid] || {};
  const run = () => compute(vid);
  box.oninput = (e) => {
    const t = e.target, fk = t.dataset.f;
    const card = t.closest('.ocard');
    if (card) userEdit(vid, 'offers', rv);
    if (card && t.closest('.sl')) { const i = +card.dataset.r, id = `o${i}-${fk}`; if (t.type === 'range') { rv.offers[i][fk] = t.value; fillRange(t); $(id).value = fmt(+t.value, decs(t.step)); } else { const v = numOf(t.value); rv.offers[i][fk] = v === null ? '' : String(v); const r = $(id + '-r'); if (v !== null) { r.value = Math.min(+r.max, Math.max(+r.min, v)); fillRange(r); } } schedule(run); return; }
    if (t.type === 'range') { rv[fk] = t.value; fillRange(t); const tx = $('f-' + fk); tx.value = fmt(+t.value, decs(t.step)); userEdit(vid, fk, rv); schedule(run); return; }
    if (t.closest('.tblf') && t.dataset.c) { const tk = t.closest('.tblf').dataset.t; rv[tk][+t.dataset.r][t.dataset.c] = t.value; userEdit(vid, tk, rv); schedule(run); return; }
    if (fk && t.closest('.sl')) { const v = numOf(t.value); rv[fk] = v === null ? '' : String(v); const r = $('f-' + fk + '-r'); if (v !== null) { r.value = Math.min(+r.max, Math.max(+r.min, v)); fillRange(r); } userEdit(vid, fk, rv); schedule(run); return; }
    if (fk) { rv[fk] = t.type === 'date' ? t.value : (numOf(t.value) === null ? '' : String(numOf(t.value))); userEdit(vid, fk, rv); schedule(run); }
  };
  box.addEventListener('focusout', (e) => { const t = e.target; if (t.closest('.sl') && !t.closest('.ocard') && t.dataset.f && !t.type.includes('range')) { const r = $('f-' + t.dataset.f + '-r'); const v = numOf(t.value); if (v !== null) t.value = fmt(v, Math.max(decs(r.step), decs(String(v)))); } });
  box.onclick = (e) => {
    if (badgeClick(e, vid, () => { applyLinks(vid, rv); renderInputs(vid); compute(vid); })) return;
    const sb = e.target.closest('.seg button');
    if (sb) { const fk = sb.parentElement.dataset.f; rv[fk] = sb.dataset.v; if (ui.onSeg) ui.onSeg(rv, fk, sb.dataset.v); renderInputs(vid); compute(vid); return; }
    const act = e.target.closest('[data-act]'); if (!act) return;
    const tb = act.closest('.tblf'), tk = tb.dataset.t, f = it.def.f.find((x) => x.k === tk), cols = f.c || FLOW_COLS[f.t];
    const blank = () => Object.fromEntries(cols.map((c) => [c.k, '']));
    if (act.dataset.act === 'add' && ui.cards) { const last = rv[tk][rv[tk].length - 1] || {}; rv[tk].push(Object.assign({}, last, { name: 'Lender ' + String.fromCharCode(65 + rv[tk].length) })); renderInputs(vid); const rail = $('inputs').querySelector('.orail'); if (rail) rail.scrollLeft = rail.scrollWidth; compute(vid); return; }
    if (act.dataset.act === 'add') { rv[tk].push(blank()); renderInputs(vid); const ins = $('inputs').querySelectorAll(`.tblf[data-t="${tk}"] tbody tr:last-child input`); if (ins[0]) ins[0].focus(); compute(vid); }
    if (act.dataset.act === 'del') { if (ui.cards && rv[tk].length <= 2) { toast('Keep at least 2 offers'); return; } rv[tk].splice(+act.dataset.r, 1); renderInputs(vid); compute(vid); }
    if (act.dataset.act === 'edit') { openEditor(vid, tk); return; }
    if (act.dataset.act === 'paste') { const p = tb.querySelector('.paste'); p.hidden = !p.hidden; if (!p.hidden) p.querySelector('textarea').focus(); }
    if (act.dataset.act === 'cancelpaste') tb.querySelector('.paste').hidden = true;
    if (act.dataset.act === 'usepaste') {
      const txt = tb.querySelector('textarea').value.replace(/\r/g, '').split('\n').filter((l) => l.trim());
      const rows = txt.map((l) => { const cells = l.includes('\t') ? l.split('\t') : l.split(/;|\s{2,}/); const o = blank(); cols.forEach((c, i) => { let v = (cells[i] ?? '').trim(); if (c.t === 'date') { const m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/); if (m) v = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; } else if (c.t !== 'text') v = v.replace(/[₹,%\s]/g, '').replace(/^\((.*)\)$/, '-$1'); o[c.k] = v; }); return o; })
        .filter((o) => !(cols[0].t !== 'text' && cols.every((c) => c.t !== 'text' && o[c.k] !== '' && isNaN(+o[c.k]) && c.t !== 'date')));
      const good = rows.filter((o, i) => !(i === 0 && cols.some((c) => c.t !== 'text' && c.t !== 'date' && o[c.k] !== '' && isNaN(+o[c.k]))));
      if (!good.length) { toast('No rows found'); return; }
      rv[tk] = good; renderInputs(vid); compute(vid); toast(`${good.length} rows pasted`);
    }
  };
}
function compute(vid) {
  const it = ITEMS[vid];
  let R, err = '';
  let used = [];
  try { if (!it.calc.compute) throw new Error('This calculator is not in the prototype yet.'); used = applyLinks(vid, rawFor(vid)); const v = parseInputs(it.eng, rawFor(vid)); R = it.calc.compute(v); if (HOOKS[vid]) R = HOOKS[vid](R, v); recordSource(vid, R, v); }
  catch (e) { err = e && e.message ? e.message : 'Check the inputs.'; }
  if (err || !R) {
    $('kick').textContent = 'Check the inputs'; $('hero').textContent = '—'; $('hero').className = 'hero'; $('heroSub').textContent = err; $('heroSub').className = 'hero-sub err';
    $('tiles').innerHTML = ''; $('pnote').textContent = ''; $('ring').innerHTML = ''; $('legend').innerHTML = ''; chartObj.update(null); $('chart').style.display = 'none'; $('more').innerHTML = ''; return;
  }
  if (R.chart) { delete R.chart.marks; if (R.chart.shade) delete R.chart.shade.label; }
  $('kick').textContent = term(R.kicker); $('hero').textContent = R.hero || ''; $('hero').className = 'hero' + (typeof R.main === 'string' || (R.hero || '').length > 16 ? ' txt' : '');
  $('heroSub').textContent = R.sub || ''; $('heroSub').className = 'hero-sub';
  $('ring').innerHTML = R.ring ? ringSVG(R.ring) : '';
  const ser = R.chart && R.chart.type !== 'scatter' ? R.chart.series : [];
  const ringNames = R.ring ? R.ring.parts.map((p) => p.name) : [];
  $('legend').innerHTML = ser.length > 1 && !ser.every((s) => ringNames.includes(s.name)) ? ser.map((s, i) => `<span><i style="background:var(--s${s.c || i + 1})"></i>${esc(s.name)}</span>`).join('') : R.chart && R.chart.type === 'scatter' ? '<span><i style="background:var(--s1)"></i>Points</span><span><i style="background:var(--s2)"></i>Best-fit line</span>' : '';
  chartObj.update(R.chart || null);
  $('chart').style.display = R.chart ? '' : 'none';
  $('tiles').innerHTML = (R.tiles || []).map(([l, v]) => `<div class="tile"><small>${esc(term(l))}</small><b>${esc(v)}</b></div>`).join('');
  const tb = R.table;
  $('more').innerHTML = tb && tb.rows && tb.rows.length ? `<details class="yr" ${detailsOpen ? 'open' : ''}><summary>${esc(tb.title || 'Details')}</summary><div class="tbl"><table><thead><tr>${tb.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${tb.rows.map((x) => `<tr>${x.map((c, j) => `<td data-l="${esc(tb.head[j] || '')}">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>` : '';
  const dt = $('more').querySelector('details'); if (dt) dt.ontoggle = () => { detailsOpen = dt.open; };
  $('pnote').textContent = used.length ? 'Linked from: ' + used.join(', ') : '';
  $('keep').onclick = () => keep(R.keep || it.name, R.hero);
  saveBox(vid, () => rawFor(vid), { hero: R.hero, kicker: R.kicker }, R.keep || it.name);
  $('copy').onclick = () => { const t = `${R.keep || it.name}: ${R.hero}`; try { navigator.clipboard.writeText(t).then(() => toast('Copied'), () => toast(t)); } catch (_) { toast(t); } };
}

// ---- SAVE & COMPARE (Investing > Save & compare > Compare all) ----
CMP.defs = (key) => ITEMS[key].eng;
const CS = Object.assign({}, CMP_DEFAULT);
let cmpShown = null, cmpRes = [], cmpChart = null;
const CMP_RANGES = { amount: [500, 200000, 500], lumpAmt: [10000, 10000000, 10000], years: [1, 40, 1], sipRet: [4, 20, 0.5], elssRet: [4, 20, 0.5], npsRet: [4, 16, 0.5], bankRate: [3, 10, 0.05] };
// Save & compare: only the inputs that differ between people; slab and regime are the shared values
function renderCompare() {
  const lump = CS.lump === 'lump';
  CS.slab = +SHARED.slab; CS.regime = SHARED.regime; CS.mode = 'grow';
  const used = applyLinks('compare', CS);
  const sl = (k, label, kind, rk, badge = '') => slHTML('c-' + k, k, label, kind, CS[k], CMP_RANGES[rk || k], badge);
  const shb = (k) => `<button type="button" class="bchip sh" data-shared="${k}">Shared</button>`;
  $('view').innerHTML = `<section class="stage cmp">
    <div class="head"><div style="min-width:0"><div class="kicker" id="kick"></div><div class="hero" id="hero"></div><div class="hero-sub" id="heroSub"></div></div>
      <div class="hright">${segRaw('basis', 'Values', [['before', 'Pre-tax'], ['after', 'Post-tax']], CS.basis, 'cbasis')}</div></div>
    <div class="lchips" id="lchips" aria-label="Lines on the chart"></div>
    <div class="chart" id="chart"></div>
    <div class="inputs" id="cin">
      <div class="segs">${segRaw('lump', 'Investment type', [['monthly', 'Monthly'], ['lump', 'One-time']], CS.lump, 'small')}</div>
      <div class="sliders">${sl('amount', lump ? 'Investment amount' : 'Investment per month', 'money', lump ? 'lumpAmt' : 'amount')}${sl('years', 'Number of years', 'int')}</div>
      <div class="segs">${segRaw('slab', 'Income tax slab (+4% cess)', [0, 5, 10, 15, 20, 30].map((x) => [String(x), x + '%']), String(CS.slab)).replace('</span>', ' ' + shb('slab') + '</span>')}${segRaw('regime', 'Tax regime', [['old', 'Old'], ['new', 'New']], CS.regime).replace('</span>', ' ' + shb('regime') + '</span>')}</div>
      <div class="sliders">${sl('sipRet', 'Equity / SIP return (% p.a.)', 'percent', 'sipRet', fieldBadge('compare', 'sipRet'))}${sl('elssRet', 'ELSS return (% p.a.)', 'percent')}${lump ? '' : sl('npsRet', 'NPS return (% p.a.)', 'percent')}${sl('bankRate', 'FD / RD rate (% p.a.)', 'percent')}</div>
    </div>
    <div class="tiles" id="tiles"></div>
    <div class="foot"><p class="lnote" id="pnote">${used.length ? 'Linked from: ' + esc(used.join(', ')) : ''}</p><div class="btns"><button class="btn" type="button" id="copy">Copy</button><span id="savebox"></span><button class="btn primary" type="button" id="keep">Keep answer</button></div></div>
    <h3 class="th3">All schemes</h3>
    <div class="tbl ctbl" id="ctbl"></div>
    <p class="gov">Government rates as of ${TAX_RULES.asOf}: PPF ${pc(TAX_RULES.ppf.rate, 1)} · SSY ${pc(TAX_RULES.ssy.rate, 1)} · EPF ${pc(TAX_RULES.epf.rate, 2)}</p>
  </section>`;
  cmpChart = makeChart($('chart'));
  $('view').querySelectorAll('input[type=range]').forEach(fillRange);
  const box = $('view');
  box.oninput = (e) => {
    const t = e.target, fk = t.dataset.f; if (!fk) return;
    if (t.type === 'range') { CS[fk] = +t.value; fillRange(t); $('c-' + fk).value = fmt(+t.value, decs(t.step)); }
    else if (t.closest('.sl')) { const v = numOf(t.value); if (v === null) return; CS[fk] = v; const r = $('c-' + fk + '-r'); r.value = Math.min(+r.max, Math.max(+r.min, v)); fillRange(r); }
    userEdit('compare', fk, CS);
    schedule(cmpOut);
  };
  box.onclick = (e) => {
    if (badgeClick(e, 'compare', () => renderCompare())) return;
    const sb = e.target.closest('.seg button');
    if (sb) {
      const fk = sb.parentElement.dataset.f, v = sb.dataset.v;
      if (fk === 'lump' && v !== CS.lump) { CS.amount = v === 'lump' ? 200000 : 10000; cmpShown = null; }
      if (fk === 'slab') { SHARED.slab = +v; saveShared(); } else if (fk === 'regime') { SHARED.regime = v; saveShared(); } else CS[fk] = v;
      renderCompare(); return;
    }
    const ch = e.target.closest('[data-line]');
    if (ch) {
      const id = ch.dataset.line; let s = cmpShown || [];
      if (s.includes(id)) s = s.filter((x) => x !== id); else if (s.length >= 4) { toast('Maximum 4 lines'); return; } else s = s.concat(id);
      cmpShown = s; cmpOut(); return;
    }
    const kc = e.target.closest('[data-kind]'); if (kc) { toast(kc.dataset.kind + ': ' + TAX_KIND[kc.dataset.kind]); return; }
    const row = e.target.closest('[data-open]'); if (row) cmpCarry(row.dataset.open);
  };
  cmpOut();
}
const cmpMetric = (r) => (CS.basis === 'before' ? r.before : r.after);
function cmpOut() {
  const lump = CS.lump === 'lump';
  cmpRes = cmpAll(CS);
  const ok = cmpRes.filter((r) => !r.off), off = cmpRes.filter((r) => r.off);
  const rank = ok.slice().sort((a, b) => cmpMetric(b) - cmpMetric(a));
  if (!cmpShown) { cmpShown = rank.slice(0, 4).map((r) => r.id); if (hl && ok.some((r) => r.id === hl) && !cmpShown.includes(hl)) cmpShown[Math.min(3, cmpShown.length)] = hl; }
  cmpShown = cmpShown.filter((id) => ok.some((r) => r.id === id));
  const best = rank[0], tag = CS.basis === 'before' ? 'pre-tax' : 'post-tax', Y = Math.round(+CS.years);
  if (!best) { $('kick').textContent = 'No eligible scheme'; $('hero').textContent = '—'; $('heroSub').textContent = off[0] ? off[0].off : ''; }
  else {
    $('kick').textContent = `Highest ${tag} value: ${best.sc.name} (${best.sc.kind})`; $('hero').textContent = rs(cmpMetric(best));
    $('heroSub').textContent = `${rs(+CS.amount)}${lump ? ' one-time' : ' per month'} · ${plural(Y, 'year')} · ${CS.regime === 'old' ? 'Old' : 'New'} regime, ${CS.slab}% slab` + (best.maturity && best.endAt < (best.id === 'ssy' ? 21 : 15) ? ` · ${best.id === 'ssy' ? 'Maturity at year 21' : 'At year 15'}: ${rs(best.maturity)}` : '');
  }
  $('hero').className = 'hero';
  $('lchips').innerHTML = cmpRes.map((r) => { const k = cmpShown.indexOf(r.id); return `<button type="button" class="lchip${r.id === hl ? ' hl' : ''}" data-line="${r.id}" aria-pressed="${k >= 0}" ${r.off ? `disabled title="${esc(r.off)}"` : ''}>${k >= 0 ? `<i style="background:var(--s${k + 1})"></i>` : ''}${esc(r.sc.name)}</button>`; }).join('');
  const shown = cmpShown.map((id) => ok.find((r) => r.id === id));
  const maxY = Math.max(Y, ...shown.map((r) => r.endAt));
  if (shown.length) {
    cmpChart.update({ type: 'line', unit: 'money', noArea: true,
      labels: Array.from({ length: maxY }, (_, k) => 'Y' + (k + 1)), tips: Array.from({ length: maxY }, (_, k) => `Year ${k + 1}`),
      series: shown.map((r, k) => { const p = CS.basis === 'before' ? r.path.map((x) => [x[0], x[2]]) : r.afterPath; const m = new Map(p); return { name: r.sc.name, c: k + 1, bold: r.id === hl, values: Array.from({ length: maxY }, (_, y) => (m.has(y + 1) && y + 1 <= r.endAt ? m.get(y + 1) : NaN)) }; }),
      onPick: (i, si) => cmpCarry(shown[si].id), aria: `Value of each scheme by year, ${tag}` });
    $('chart').style.display = '';
  } else { cmpChart.update(null); $('chart').style.display = 'none'; }
  $('tiles').innerHTML = best ? [['Total investment', rs(best.paid)], ['Maturity value', rs(best.before)], ['Tax saved (80C / 80CCD)', rs(best.saved)], ['Tax paid', rs(best.along + best.atEnd)], ['Post-tax value', rs(best.after)]].map(([l, v]) => `<div class="tile"><small>${esc(best.sc.name)} · ${esc(l)}</small><b>${esc(v)}</b></div>`).join('') : '';
  $('keep').onclick = () => best && keep(`Save & compare · ${best.sc.name}`, $('hero').textContent);
  saveBox('compare', () => CS, { hero: $('hero').textContent, kicker: $('kick').textContent });
  $('copy').onclick = () => { const t = `${$('kick').textContent}: ${$('hero').textContent}`; try { navigator.clipboard.writeText(t).then(() => toast('Copied'), () => toast(t)); } catch (_) { toast(t); } };
  const kindChip = (sc) => `<button type="button" class="kchip" title="${esc(sc.kind + ': ' + TAX_KIND[sc.kind])}" data-kind="${sc.kind}"><span>${sc.kind}</span></button>`;
  const head = ['Scheme', 'Tax', 'Total investment', 'Maturity value', 'Tax saved', 'Tax during term', 'Tax at withdrawal', 'Post-tax value', 'Lock-in', 'Suitable for'];
  const rowOf = (r) => r.off
    ? `<tr class="off"><td><span class="sname">${esc(r.sc.name)}</span></td><td>${kindChip(r.sc)}</td><td colspan="${head.length - 2}" class="why">${esc(r.off)}</td></tr>`
    : `<tr class="${r.id === hl ? 'hl' : ''}"><td><button type="button" class="sname lnk" data-open="${r.id}" title="Open ${esc(r.sc.name)}">${esc(r.sc.name)} ›</button></td><td data-l="Tax">${kindChip(r.sc)} <small class="mut kdesc">${esc(TAX_KIND[r.sc.kind])}</small></td><td data-l="Total investment">${rs(r.paid)}</td><td data-l="Maturity value">${rs(r.before)}</td><td data-l="Tax saved">${rs(r.saved)}</td><td data-l="Tax during term">${rs(r.along)}</td><td data-l="Tax at withdrawal">${rs(r.atEnd)}</td><td data-l="Post-tax value"><b>${rs(r.after)}</b></td><td class="wrap" data-l="Lock-in">${esc(r.sc.lock)}</td><td class="wrap" data-l="Suitable for">${esc(r.sc.best)}</td></tr>` +
      (r.flags.length ? `<tr class="flags${r.id === hl ? ' hl' : ''}"><td></td><td colspan="${head.length - 1}">${r.flags.map((f) => `<span>${esc(f)}</span>`).join('')}</td></tr>` : '');
  $('ctbl').innerHTML = `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rank.concat(off).map(rowOf).join('')}</tbody></table>`;
  const tr = $('ctbl').querySelector('tr.hl'); if (tr && hl && !cmpOut.did) { cmpOut.did = true; setTimeout(() => tr.scrollIntoView({ block: 'nearest', behavior: 'auto' }), 0); }
}
// open a scheme's own page with the mapped inputs carried over
function cmpCarry(id) {
  const r = cmpRes.find((x) => x.id === id); if (!r || r.off) return;
  Object.assign(rawFor(r.key), JSON.parse(JSON.stringify(r.raw)));
  open(r.key); toast(`${r.sc.name}: inputs carried over`);
}

// ---- RECENT ANSWERS (kept) ----
const kept = [];
function keep(label, value) {
  kept.unshift({ label, value }); if (kept.length > 12) kept.pop();
  $('recent').innerHTML = kept.map((r, i) => `<button class="r" type="button" data-i="${i}"><small>${esc(r.label)}</small><b>${esc(r.value)}</b></button>`).join('');
  toast('Kept');
}
$('recent').addEventListener('click', (e) => { const b = e.target.closest('.r'); if (!b) return; const v = numOf(String(kept[+b.dataset.i].value).replace(/[^0-9.\-−]/g, '')); KP.cur = String(v ?? 0); KP.fresh = true; open('calc'); });

// ---- INCOME TAX placeholder ----
function renderTax() {
  $('view').innerHTML = `<section class="stage"><div class="ph"><div class="kicker">Income tax</div><div class="hero txt">Its own page in the app</div>
    <p>Old vs new regime, slabs, 80C / 80D, HRA and the tax on salary, interest and capital gains. It stays a separate page in Kuberlekha because it reads your books for the year. Not part of this prototype.</p>
    <p style="margin-top:16px"><button type="button" class="btn primary" id="back">Back to calculators</button></p></div></section>${FOOT}`;
  $('back').onclick = () => open(recentOpen.find((k) => k !== 'tax') || 'loan');
}

// ---- KEYPAD CALCULATOR (from v3) ----
const KP = { expr: '', cur: '0', fresh: true };
function renderKeypad() {
  $('view').innerHTML = `<section class="stage"><div class="calc"><div><div class="disp"><div class="e" id="ce"></div><div class="n" id="cn"></div><div class="p" id="cp"></div></div>
    <div class="keys">${['AC', '⌫', '%', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '±', '0', '.', '='].map((k) => `<button type="button" class="k ${['AC', '⌫', '%', '±'].includes(k) ? 'fn' : ['÷', '×', '−', '+'].includes(k) ? 'op' : k === '=' ? 'eq' : ''}" data-key="${k}">${k}</button>`).join('')}</div></div>
    <div class="side3"><h3>One tap</h3><div class="chips" style="margin:0 0 14px">${['+18% GST', '−18% GST', '√', 'x²', '1/x', '(', ')'].map((k) => `<button type="button" class="chip" data-key="${k}">${k}</button>`).join('')}</div>
    <h3>Good to know</h3><p class="say">1,000 + 18 % gives 1,180, like a desk calculator. Keyboard works: digits, + − * /, Enter, Esc.</p></div></div></section>${FOOT}`;
  $('view').querySelector('.calc').onclick = (e) => { const b = e.target.closest('[data-key]'); if (b) press(b.dataset.key); };
  kpShow();
}
const kpEval = (s) => { const t = s.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-'); if (!/^[0-9+\-*/(). ]*$/.test(t)) throw new Error('bad'); return +(+Function('"use strict";return (' + t + ')')()).toPrecision(12); };
const opnd = () => (KP.cur.startsWith('-') ? `(${KP.cur})` : KP.cur);
function kpShow() {
  if (!$('cn')) return;
  $('ce').textContent = KP.expr;
  $('cn').textContent = KP.cur === '' ? '' : (Number(KP.cur.replace(/\.$/, '')) || 0).toLocaleString('en-IN', { maximumFractionDigits: 10 }) + (KP.cur.endsWith('.') ? '.' : '');
  let p = ''; try { if (KP.expr) p = '= ' + kpEval(KP.expr + opnd()).toLocaleString('en-IN', { maximumFractionDigits: 10 }); } catch (_) { p = ''; } $('cp').textContent = p;
}
function press(k) {
  if (/^\d$/.test(k)) { KP.cur = KP.fresh || KP.cur === '0' ? k : KP.cur + k; KP.fresh = false; }
  else if (k === '.') { if (KP.fresh) { KP.cur = '0.'; KP.fresh = false; } else if (!KP.cur.includes('.')) KP.cur += '.'; }
  else if (k === '±') KP.cur = KP.cur.startsWith('-') ? KP.cur.slice(1) : '-' + KP.cur;
  else if (k === '⌫') KP.cur = KP.cur.length > 1 ? KP.cur.slice(0, -1) : '0';
  else if (k === 'AC') { KP.cur = '0'; KP.expr = ''; KP.fresh = true; }
  else if (['+', '−', '×', '÷'].includes(k)) { KP.expr += `${opnd()} ${k} `; KP.fresh = true; }
  else if (k === '(') { KP.expr += '('; KP.fresh = true; }
  else if (k === ')') { KP.expr += opnd() + ')'; KP.cur = ''; KP.fresh = true; }
  else if (k === '%') { const m = KP.expr.match(/(-?[\d.]+)\s[+−]\s$/); KP.cur = String(+((Number(KP.cur) * (m ? Number(m[1]) : 1)) / 100).toPrecision(12)); KP.fresh = true; }
  else if (k === '√') { KP.cur = String(+Math.sqrt(Number(KP.cur)).toPrecision(12)); KP.fresh = true; }
  else if (k === 'x²') { KP.cur = String(Number(KP.cur) * Number(KP.cur)); KP.fresh = true; }
  else if (k === '1/x') { KP.cur = String(+(1 / Number(KP.cur)).toPrecision(12)); KP.fresh = true; }
  else if (k === '+18% GST' || k === '−18% GST') { const v = Number(KP.cur); KP.cur = String(+(k[0] === '+' ? v * 1.18 : v / 1.18).toFixed(2)); KP.fresh = true; }
  else if (k === '=') { if (!KP.expr) return; try { const r = kpEval(KP.expr + opnd()); keep(KP.expr + opnd() + ' =', r.toLocaleString('en-IN', { maximumFractionDigits: 10 })); KP.expr = ''; KP.cur = String(r); KP.fresh = true; } catch (_) { toast('Check the sum'); } }
  kpShow();
}
document.addEventListener('keydown', (e) => {
  if (cur !== 'calc' || e.target.matches('input, select, textarea') || e.ctrlKey || e.metaKey) return;
  const map = { Enter: '=', '=': '=', Backspace: '⌫', Escape: 'AC', '*': '×', '/': '÷', '-': '−', '+': '+', '.': '.', '%': '%', '(': '(', ')': ')' };
  const k = /^\d$/.test(e.key) ? e.key : map[e.key]; if (!k || e.key === '/') return; e.preventDefault(); press(k);
});

// theme change: redraw so gradients pick up the new tokens; hash = deep link (old keys still work, plus ?hl=scheme)
const mqDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)');
if (mqDark && mqDark.addEventListener) mqDark.addEventListener('change', () => open(cur, { hl }));
const fromHash = () => { const h = decodeURIComponent(location.hash.slice(1)), [k, q] = h.split('?'), m = /hl=([a-z]+)/.exec(q || ''); return [k, m ? m[1] : null]; };
window.addEventListener('hashchange', () => { const [k, h] = fromHash(); if (k && (k !== cur || h !== hl) && ITEMS[k]) open(k, { hl: h }); });
window.__ITEMS = ITEMS; window.__LOC = LOC;
// boot: see dash.js
