// ===== DASHBOARD: saved investments and loans, figures recomputed live with the same compute fns =====
// Storage: localStorage 'hisaab2.dash' (every read/write in try/catch via store; the array in memory is the fallback).
let dash = (() => { const d = store.get('hisaab2.dash', []); return Array.isArray(d) ? d.filter((x) => x && x.id && x.key) : []; })();
const dashSave = () => store.set('hisaab2.dash', dash);
let editing = null;           // { id } while a saved item is open in its calculator
let dashTick = [];            // ticked card ids (same group) for the compare panel
const INV = { sip: 'sip', fd: 'fd', rd: 'rd', ppf: 'ppf', ssy: 'ssy', epf: 'epf', nps: 'nps' };
const LOANK = { loan: 1 };
const dgroup = (it) => (it.key === 'compare' || INV[it.key] ? 'inv' : LOANK[it.key] ? 'loan' : 'other');
const clone = (o) => JSON.parse(JSON.stringify(o));
const uid = () => 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// ---- small modal: ask a name / confirm ----
function dlg({ title, text = '', value, okText = 'Save', danger = false }) {
  return new Promise((resolve) => {
    let d = $('dlg'); if (!d) { d = document.createElement('div'); d.id = 'dlg'; d.className = 'dlg'; document.body.appendChild(d); }
    d.innerHTML = `<div class="dbox" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h2>${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}${value !== undefined ? `<input id="dlgin" class="search plain" value="${esc(value)}" aria-label="Name" maxlength="60">` : ''}
      <div class="dbtns"><button type="button" class="btn" data-d="no">Cancel</button><button type="button" class="btn primary${danger ? ' danger' : ''}" data-d="ok">${esc(okText)}</button></div></div>`;
    d.hidden = false;
    const inp = $('dlgin'); if (inp) { inp.focus(); inp.select(); }
    const done = (v) => { d.hidden = true; d.onclick = null; d.onkeydown = null; resolve(v); };
    d.onclick = (e) => { const b = e.target.closest('[data-d]'); if (b) done(b.dataset.d === 'ok' ? (inp ? inp.value.trim() || value : true) : null); else if (e.target === d) done(null); };
    d.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); done(inp ? inp.value.trim() || value : true); } if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
  });
}

// ---- default names ----
// ---- default names (neutral) ----
const SCH_NAME = { sip: 'SIP', elss: 'ELSS', fd: 'FD', rd: 'RD', ppf: 'PPF', ssy: 'SSY', epf: 'EPF', nps: 'NPS', lump: 'Lump sum', tsfd: 'Tax-saver FD' };
function defaultName(vid, r) {
  const m = (x) => rs(+x);
  switch (vid) {
    case 'sip': return +r.amount > 0 ? `SIP ${m(r.amount)}/mo` : `Lump sum ${m(r.lump)}`;
    case 'fd': return `FD ${m(r.principal)}`;
    case 'rd': return `RD ${m(r.monthly)}/mo`;
    case 'ppf': return `PPF ${m(r.deposit)}/yr`;
    case 'ssy': return `SSY ${m(r.deposit)}/yr`;
    case 'epf': return `EPF basic ${m(r.basic)}`;
    case 'nps': return `NPS ${m(r.monthly)}/mo`;
    case 'loan': return `Loan ${short(+r.principal)} @ ${pc(+r.rate, 2)}`;
    case 'compare': return `Compare ${rs(+r.amount)}${r.lump === 'lump' ? '' : '/mo'} · ${r.years}y`;
  }
  return TABNAME[vid] || (ITEMS[vid] && ITEMS[vid].name) || vid;
}

// ---- "Save to dashboard" / "Update" + "Save as new" next to Keep answer ----
function saveBox(vid, getInputs, summary) {
  const box = $('savebox'); if (!box) return;
  const ed = editing && dash.find((x) => x.id === editing.id && x.key === vid);
  box.className = 'savebox';
  box.innerHTML = ed ? `<button class="btn" type="button" data-s="upd" title="Update “${esc(ed.name)}”">Update</button><button class="btn" type="button" data-s="new">Save as new</button>`
    : '<button class="btn" type="button" data-s="new">Save to dashboard</button>';
  box.onclick = async (e) => {
    const b = e.target.closest('[data-s]'); if (!b) return;
    if (b.dataset.s === 'upd') { ed.inputs = clone(getInputs()); ed.summary = summary; ed.savedAt = new Date().toISOString(); dashSave(); toast(`Updated “${ed.name}”`); return; }
    const name = await dlg({ title: 'Save to dashboard', text: 'Name for this entry.', value: defaultName(vid, getInputs()) });
    if (!name) return;
    const inputs = clone(getInputs());
    const item = { id: uid(), name, key: vid, inputs, summary, savedAt: new Date().toISOString(), start: (vid === 'loan' && inputs.start) || iso(new Date()) };
    dash.push(item); dashSave(); editing = { id: item.id }; saveBox(vid, getInputs, summary); toast('Saved to dashboard');
  };
}

// ---- figures (live, same compute fns) ----
const runItem = (key, raw) => CALCS[key].compute(parseInputs(ITEMS[key].eng, raw));
const yrsOf = (key, r) => ({ sip: +r.years, fd: (+r.months || 0) / 12 + (+r.days || 0) / 365, rd: +r.months / 12, ppf: +r.years, ssy: 21, epf: +r.years, nps: +r.years })[key];
function irrYearly(path, value) { // contributions at the start of each year, value at the end of the last year
  const n = path.length; if (!n) return NaN;
  const c = path.map((p, k) => p[1] - (k ? path[k - 1][1] : 0));
  return M.root((r) => c.reduce((s, x, k) => s + x * Math.pow(1 + r, n - k), 0) - value, -0.99, 2) * 100;
}
const elapsedYears = (start) => Math.max(0, (dnum(iso(new Date())) - dnum(start || iso(new Date()))) / 365.25);
// value / paid at t years, read off the calculator's own year path (linear inside a year)
function atTime(path, t, p0) {
  const pts = [[0, p0, p0]].concat(path);
  if (t >= pts[pts.length - 1][0]) return pts[pts.length - 1];
  for (let k = 1; k < pts.length; k++) if (t <= pts[k][0]) { const a = pts[k - 1], b = pts[k], f = (t - a[0]) / (b[0] - a[0] || 1); return [t, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; }
  return pts[pts.length - 1];
}
function invFig(it) {
  const t = (+SHARED.slab / 100) * (1 + TAX_RULES.cess);
  if (it.key === 'compare') {
    const S = Object.assign({}, CMP_DEFAULT, it.inputs, { slab: SHARED.slab, regime: SHARED.regime }), res = cmpAll(S).filter((r) => !r.off);
    if (!res.length) throw new Error('No eligible scheme');
    const b = res.sort((a, c) => (S.basis === 'before' ? c.before - a.before : c.after - a.after))[0];
    const p0 = S.lump === 'lump' ? +S.amount : 0, now = atTime(b.path, elapsedYears(it.start), p0);
    return { scheme: 'Best: ' + b.sc.name, value: b.before, paid: b.paid, after: b.after, kind: b.sc.kind, lock: b.sc.lock, sid: b.id, years: b.endAt, path: b.path, toDate: now[1], current: now[2], cagr: S.lump === 'lump' ? (Math.pow(b.before / b.paid, 1 / b.endAt) - 1) * 100 : irrYearly(b.path, b.before) };
  }
  const key = it.key, r = it.inputs, R = runItem(key, r);
  const sid = it.scheme || (key === 'sip' && !(+r.amount > 0) ? 'lump' : INV[key]);
  const sc = SCHEME[sid === 'lump' ? 'sip' : sid];
  const path = cmpPath(R).filter((p) => isFinite(p[0]));
  let value = key === 'nps' ? R.vals.corpus : R.main, paid = path.length ? path[path.length - 1][1] : 0;
  if (key === 'fd') { paid = +r.principal; if (r.payout !== 'cumulative') value = paid + R.vals.total; }
  const years = yrsOf(key, r), gain = value - paid;
  let after = value;
  if (key === 'sip') after = value - Math.max(0, gain - TAX_RULES.ltcgFree) * TAX_RULES.ltcgRate * (1 + TAX_RULES.cess);
  if ((key === 'fd' || key === 'rd') && t > 0) { if (key === 'rd' || r.payout === 'cumulative') after = runItem(key, Object.assign({}, r, { rate: String(+r.rate * (1 - t)) })).main; else after = value - gain * t; }
  if (key === 'nps') after = value * (1 - TAX_RULES.nps.annuityShare / 100 * t);
  const lumpLike = key === 'fd' || sid === 'lump', p0 = key === 'fd' ? +r.principal : sid === 'lump' ? +r.lump : 0;
  const cagr = lumpLike ? (Math.pow(value / paid, 1 / years) - 1) * 100 : irrYearly(path, value);
  const now = atTime(path, elapsedYears(it.start || (it.savedAt || '').slice(0, 10)), p0);
  return { scheme: SCH_NAME[sid] || sc.name, value, paid, after, kind: sid === 'lump' ? 'TTE' : sc.kind, lock: sc.lock, sid: sid === 'lump' ? 'sip' : sid, years, path, cagr, toDate: now[1], current: now[2] };
}
const addMonthsIso = (s, k) => { const d = new Date(dnum(s) * 864e5); d.setUTCMonth(d.getUTCMonth() + k); return iso(d); };
function loanFig(it) {
  const r = it.inputs, R = runItem('loan', r), v = parseInputs(ITEMS.loan.eng, r), o = loanNow(R, v);
  const interest = R.vals.interest, start = r.start || '';
  const intLeft = o.paid ? (o.bal > 0 ? interest - o.cumInt : 0) : interest;
  return { emi: o.emi, interest, months: o.months, total: o.principal + interest, principal: o.principal, rate: o.rate, outstanding: o.bal, intLeft, ends: start ? dshow(addMonthsIso(start, o.months - 1)).replace(/^\d+\s/, '') : `${o.months} months` };
}
function otherFig(it) { const key = ITEMS[it.key].ck || it.key, R = runItem(key, it.inputs); return { hero: R.hero, kicker: term(R.kicker) }; }
const figOf = (it) => { try { const g = dgroup(it); return g === 'inv' ? invFig(it) : g === 'loan' ? loanFig(it) : otherFig(it); } catch (e) { return { err: e.message || 'Check the inputs' }; } };

// ---- open / compare with others ----
function openItem(id) {
  const it = dash.find((x) => x.id === id); if (!it) return;
  if (it.key === 'compare') { Object.assign(CS, CMP_DEFAULT, clone(it.inputs)); cmpShown = null; }
  else raw[it.key] = clone(it.inputs);
  editing = { id }; open(it.key, { fromDash: true }); toast(`Editing “${it.name}”`);
}
function toCompare(id) {
  const it = dash.find((x) => x.id === id); if (!it) return;
  const r = it.inputs, p = { mode: 'grow' };
  if (it.key === 'compare') { Object.assign(CS, CMP_DEFAULT, clone(r)); cmpShown = null; open('compare'); return; }
  const f = figOf(it), sid = it.scheme || (it.key === 'sip' && !(+r.amount > 0) ? 'lump' : INV[it.key]);
  const yrs = Math.max(1, Math.round(f.years || 1));
  if (it.key === 'sip') { if (sid === 'lump') Object.assign(p, { lump: 'lump', amount: +r.lump }); else Object.assign(p, { lump: 'monthly', amount: +r.amount }); p[sid === 'elss' ? 'elssRet' : 'sipRet'] = +r.rate; }
  if (it.key === 'fd') Object.assign(p, { lump: 'lump', amount: +r.principal, bankRate: +r.rate });
  if (it.key === 'rd') Object.assign(p, { lump: 'monthly', amount: +r.monthly, bankRate: +r.rate });
  if (it.key === 'ppf' || it.key === 'ssy') Object.assign(p, { lump: 'monthly', amount: +r.deposit / 12 });
  if (it.key === 'epf') Object.assign(p, { lump: 'monthly', amount: +r.basic * ((+r.employee || 0) + (+r.employer || 0)) / 100 });
  if (it.key === 'nps') Object.assign(p, { lump: 'monthly', amount: +r.monthly, npsRet: +r.rate });
  p.years = it.key === 'ssy' ? 15 : it.key === 'ppf' ? Math.max(15, Math.round(+r.years)) : yrs;
  Object.assign(CS, p); cmpShown = null; open('compare', { hl: sid === 'lump' ? 'sip' : sid });
}

// ---- add investment / add loan forms ----
const VAR_RATE = { sip: 12, elss: 13, fd: 7, rd: 7, nps: 10, lump: 12 };
function openForm(kind) {
  let d = $('dlg'); if (!d) { d = document.createElement('div'); d.id = 'dlg'; d.className = 'dlg'; document.body.appendChild(d); }
  const st = { scheme: 'sip' };
  const draw = () => {
    const sc = st.scheme, lumpish = sc === 'fd' || sc === 'lump', fixedYrs = sc === 'ssy';
    d.innerHTML = `<div class="dbox wide" role="dialog" aria-modal="true" aria-label="${kind === 'inv' ? 'Add investment' : 'Add loan'}"><h2>${kind === 'inv' ? 'Add investment' : 'Add loan'}</h2>
      ${kind === 'inv' ? `<label class="fld"><span class="fl">Scheme</span><select id="fm-scheme">${Object.entries(SCH_NAME).filter(([k]) => k !== 'tsfd').map(([k, l]) => `<option value="${k}" ${k === sc ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <div class="fields"><label class="fld"><span class="fl">${lumpish ? 'Amount (₹)' : 'Investment per month (₹)'}</span><input id="fm-amt" inputmode="decimal" value="${esc(st.amt ?? (lumpish ? 100000 : 10000))}"></label>
      ${fixedYrs ? '' : `<label class="fld"><span class="fl">Number of years</span><input id="fm-yrs" inputmode="decimal" value="${esc(st.yrs ?? (sc === 'ppf' ? 15 : 10))}"></label>`}
      <label class="fld"><span class="fl">Start date</span><input id="fm-start" type="date" value="${esc(st.start ?? iso(new Date()))}"></label>
      ${VAR_RATE[sc] !== undefined ? `<label class="fld"><span class="fl">${sc === 'fd' || sc === 'rd' ? 'Interest rate (% p.a.)' : 'Expected return (% p.a.)'}</span><input id="fm-rate" inputmode="decimal" value="${esc(st.rate ?? VAR_RATE[sc])}"></label>` : ''}</div>
      ${VAR_RATE[sc] === undefined ? `<p class="mut">Rate fixed: ${sc === 'ppf' ? 'PPF ' + pc(TAX_RULES.ppf.rate, 1) : sc === 'ssy' ? 'SSY ' + pc(TAX_RULES.ssy.rate, 1) + ' · deposits 15 years, maturity year 21' : 'EPF ' + pc(TAX_RULES.epf.rate, 2) + ' · amount = total monthly contribution'}</p>` : ''}`
      : `<div class="fields"><label class="fld"><span class="fl">Loan amount (₹)</span><input id="fm-amt" inputmode="decimal" value="${esc(st.amt ?? 5000000)}"></label><label class="fld"><span class="fl">Interest rate (% p.a.)</span><input id="fm-rate" inputmode="decimal" value="${esc(st.rate ?? 8.5)}"></label>
      <label class="fld"><span class="fl">Tenure (years)</span><input id="fm-yrs" inputmode="decimal" value="${esc(st.yrs ?? 20)}"></label><label class="fld"><span class="fl">Start date (first EMI)</span><input id="fm-start" type="date" value="${esc(st.start ?? iso(new Date()))}"></label></div>`}
      <label class="fld"><span class="fl">Name</span><input id="fm-name" value="${esc(st.name ?? '')}" placeholder="Optional" maxlength="60"></label>
      <p class="derr" id="fm-err"></p>
      <div class="dbtns"><button type="button" class="btn" data-d="no">Cancel</button><button type="button" class="btn primary" data-d="ok">Add</button></div></div>`;
  };
  const read = () => { const g = (id) => ($(id) ? $(id).value : undefined); st.amt = g('fm-amt'); st.yrs = g('fm-yrs'); st.start = g('fm-start'); st.rate = g('fm-rate'); st.name = g('fm-name'); };
  draw(); d.hidden = false;
  d.onchange = (e) => { if (e.target.id === 'fm-scheme') { read(); st.scheme = e.target.value; st.amt = undefined; st.rate = undefined; st.yrs = undefined; draw(); } };
  d.onclick = (e) => {
    const b = e.target.closest('[data-d]'); if (!b && e.target !== d) return;
    if (!b || b.dataset.d === 'no') { d.hidden = true; return; }
    read();
    const amt = numOf(st.amt), yrs = numOf(st.yrs), rate = numOf(st.rate);
    let item;
    try {
      if (!(amt > 0)) throw new Error('Enter the amount.');
      if (kind === 'loan') {
        if (!(rate >= 0) || !(yrs > 0)) throw new Error('Enter the interest rate and tenure.');
        const raw0 = { solve: 'emi', principal: n12(amt), rate: n12(rate), months: String(Math.round(yrs * 12)), emi: '', start: st.start || '', from_month: '', to_month: '' };
        runItem('loan', raw0);
        item = { key: 'loan', inputs: raw0, name: st.name || defaultName('loan', raw0) };
      } else {
        const sc = st.scheme, Y = sc === 'ssy' ? 21 : Math.round(yrs || 0);
        if (sc !== 'ssy' && !(Y >= 1)) throw new Error('Enter the number of years (whole years).');
        const S = Object.assign({}, CMP_DEFAULT, { lump: sc === 'fd' || sc === 'lump' ? 'lump' : 'monthly', years: sc === 'ssy' ? 15 : Y });
        if (VAR_RATE[sc] !== undefined) { if (!(rate > 0)) throw new Error('Enter the rate.'); Object.assign(S, { sipRet: rate, elssRet: rate, npsRet: rate, bankRate: rate }); }
        const m = cmpMap(sc === 'lump' ? 'sip' : sc, S, amt);
        if (m.off) throw new Error(m.off);
        runItem(m.key, m.raw);
        item = { key: m.key, scheme: sc, inputs: m.raw, name: st.name || `${SCH_NAME[sc]} ${rs(amt)}${sc === 'fd' || sc === 'lump' ? '' : '/mo'}` };
      }
    } catch (err) { $('fm-err').textContent = err.message || 'Check the inputs.'; return; }
    Object.assign(item, { id: uid(), start: st.start || iso(new Date()), savedAt: new Date().toISOString() });
    dash.push(item); dashSave(); d.hidden = true; renderDash(); toast('Added');
  };
}

// ---- render: statement tables ----
function renderDash() {
  const figs = new Map(dash.map((it) => [it.id, figOf(it)]));
  const inv = dash.filter((x) => dgroup(x) === 'inv'), loans = dash.filter((x) => dgroup(x) === 'loan'), other = dash.filter((x) => dgroup(x) === 'other');
  dashTick = dashTick.filter((id) => dash.some((x) => x.id === id));
  const addBar = '<div class="dbar"><button type="button" class="btn primary" data-add="inv">Add investment</button><button type="button" class="btn" data-add="loan">Add loan</button></div>';
  if (!dash.length) {
    $('view').innerHTML = `${addBar}<section class="stage dempty"><div class="kicker">No entries</div><div class="hero txt">Dashboard</div>
      <p>Add an investment or a loan above, or use <b>Save to dashboard</b> on any calculator. Figures are recalculated from the saved inputs each time.</p></section>`;
  } else {
    const ok = (id) => !figs.get(id).err;
    const sum = (list, k) => list.filter((x) => ok(x.id)).reduce((s, x) => s + (figs.get(x.id)[k] || 0), 0);
    const menu = (it, g) => `<details class="rmenu"><summary aria-label="Actions for ${esc(it.name)}">⋯</summary><div class="menu"><button type="button" data-a="open">Open</button>${g === 'inv' ? '<button type="button" data-a="cmp">Compare with others</button>' : ''}<button type="button" data-a="ren">Rename</button><button type="button" data-a="del">Delete</button></div></details>`;
    const tick = (it) => `<button type="button" class="dtick" data-a="tick" aria-pressed="${dashTick.includes(it.id)}" aria-label="Select ${esc(it.name)} to compare"><i>${dashTick.includes(it.id) ? '✓' : ''}</i></button>`;
    const nameCell = (it) => `<button type="button" class="dname" data-a="open">${esc(it.name)}</button>`;
    // investments
    const invRows = inv.map((it) => { const f = figs.get(it.id); return f.err ? `<tr data-id="${it.id}"><td>${tick(it)}</td><td>${nameCell(it)}</td><td colspan="6" class="derr">${esc(f.err)}</td><td>${menu(it, 'inv')}</td></tr>`
      : `<tr data-id="${it.id}"><td>${tick(it)}</td><td>${nameCell(it)}</td><td>${esc(f.scheme)} <span class="kchip"><span>${f.kind}</span></span></td><td>${rs(f.toDate)}</td><td>${rs(f.current)}</td><td>${rs(f.value)}</td><td>${rs(f.after)}</td><td>${pc(f.cagr)}</td><td>${menu(it, 'inv')}</td></tr>`; }).join('');
    const invList = inv.map((it) => { const f = figs.get(it.id); return `<li data-id="${it.id}">${tick(it)}<div class="l1">${nameCell(it)}<b>${f.err ? '—' : rs(f.current)}</b></div><div class="l2">${f.err ? esc(f.err) : `${esc(f.scheme)} · ${f.kind} · invested ${short(f.toDate)} · maturity ${short(f.value)} · post-tax ${short(f.after)} · CAGR ${pc(f.cagr)}`}</div>${menu(it, 'inv')}</li>`; }).join('');
    const loanRows = loans.map((it) => { const f = figs.get(it.id); return f.err ? `<tr data-id="${it.id}"><td>${tick(it)}</td><td>${nameCell(it)}</td><td colspan="4" class="derr">${esc(f.err)}</td><td>${menu(it, 'loan')}</td></tr>`
      : `<tr data-id="${it.id}"><td>${tick(it)}</td><td>${nameCell(it)}</td><td>${rs(f.emi)}</td><td>${rs(f.outstanding)}</td><td>${rs(f.intLeft)}</td><td>${esc(f.ends)}</td><td>${menu(it, 'loan')}</td></tr>`; }).join('');
    const loanList = loans.map((it) => { const f = figs.get(it.id); return `<li data-id="${it.id}">${tick(it)}<div class="l1">${nameCell(it)}<b>${f.err ? '—' : rs(f.emi) + '/mo'}</b></div><div class="l2">${f.err ? esc(f.err) : `Outstanding ${short(f.outstanding)} · interest remaining ${short(f.intLeft)} · ends ${esc(f.ends)}`}</div>${menu(it, 'loan')}</li>`; }).join('');
    const otherRows = other.map((it) => { const f = figs.get(it.id); return `<li data-id="${it.id}"><div class="l1">${nameCell(it)}<b>${esc(f.err ? '—' : f.hero)}</b></div><div class="l2">${esc(f.err || f.kicker)}</div>${menu(it, 'other')}</li>`; }).join('');
    $('view').innerHTML = `${addBar}<div id="dcmp"></div>
      ${inv.length ? `<section class="stmt"><h3 class="th3">Investments</h3><div class="tbl dtab2"><table><thead><tr><th></th><th>Name</th><th>Scheme</th><th>Invested to date</th><th>Current value</th><th>Maturity value</th><th>Post-tax</th><th>CAGR</th><th></th></tr></thead><tbody>${invRows}</tbody>
        <tfoot><tr><td></td><td>Total</td><td></td><td>${rs(sum(inv, 'toDate'))}</td><td>${rs(sum(inv, 'current'))}</td><td>${rs(sum(inv, 'value'))}</td><td>${rs(sum(inv, 'after'))}</td><td></td><td></td></tr></tfoot></table></div>
        <ul class="dlist">${invList}<li class="tot"><div class="l1"><span>Total</span><b>${rs(sum(inv, 'current'))}</b></div><div class="l2">Invested ${short(sum(inv, 'toDate'))} · maturity ${short(sum(inv, 'value'))} · post-tax ${short(sum(inv, 'after'))}</div></li></ul></section>` : ''}
      ${loans.length ? `<section class="stmt"><h3 class="th3">Loans</h3><div class="tbl dtab2"><table><thead><tr><th></th><th>Name</th><th>EMI</th><th>Outstanding</th><th>Interest remaining</th><th>Ends</th><th></th></tr></thead><tbody>${loanRows}</tbody>
        <tfoot><tr><td></td><td>Total</td><td>${rs(sum(loans, 'emi'))}</td><td>${rs(sum(loans, 'outstanding'))}</td><td>${rs(sum(loans, 'intLeft'))}</td><td></td><td></td></tr></tfoot></table></div>
        <ul class="dlist">${loanList}<li class="tot"><div class="l1"><span>Total</span><b>${rs(sum(loans, 'emi'))}/mo</b></div><div class="l2">Outstanding ${short(sum(loans, 'outstanding'))} · interest remaining ${short(sum(loans, 'intLeft'))}</div></li></ul></section>` : ''}
      ${other.length ? `<section class="stmt"><h3 class="th3">Other saved results</h3><ul class="dlist always">${otherRows}</ul></section>` : ''}
      <p class="gov">Post-tax at the shared slab (${SHARED.slab}%, ${SHARED.regime === 'old' ? 'Old' : 'New'} regime). Tick 2–4 rows of one table to compare.</p>`;
    dashCompare(figs);
  }
  $('view').onclick = async (e) => {
    const ad = e.target.closest('[data-add]'); if (ad) { openForm(ad.dataset.add); return; }
    const b = e.target.closest('[data-a]'); if (!b) return;
    const host = b.closest('[data-id]'); if (!host) return;
    const id = host.dataset.id, it = dash.find((x) => x.id === id), a = b.dataset.a;
    const md = b.closest('details.rmenu'); if (md) md.open = false;
    if (a === 'open') openItem(id);
    if (a === 'cmp') toCompare(id);
    if (a === 'tick') {
      const g = dgroup(it);
      if (dashTick.includes(id)) dashTick = dashTick.filter((x) => x !== id);
      else { if (dashTick.length && dgroup(dash.find((x) => x.id === dashTick[0])) !== g) dashTick = []; if (dashTick.length >= 4) { toast('Maximum 4 rows'); return; } dashTick.push(id); }
      renderDash(); if (dashTick.length >= 2) $('dcmp').scrollIntoView({ block: 'nearest' });
    }
    if (a === 'ren') { const n = await dlg({ title: 'Rename', value: it.name, okText: 'Rename' }); if (n) { it.name = n; dashSave(); renderDash(); } }
    if (a === 'del') { const y = await dlg({ title: 'Delete entry?', text: `“${it.name}” will be removed. This cannot be undone.`, okText: 'Delete', danger: true }); if (y) { dash = dash.filter((x) => x.id !== id); if (editing && editing.id === id) editing = null; dashSave(); renderDash(); toast('Deleted'); } }
  };
}
function dashCompare(figs) {
  const box = $('dcmp'); if (!box) return;
  const items = dashTick.map((id) => dash.find((x) => x.id === id)).filter((it) => it && !figs.get(it.id).err);
  if (items.length < 2) { box.innerHTML = ''; return; }
  const g = dgroup(items[0]), F = items.map((it) => figs.get(it.id));
  box.innerHTML = `<section class="stage dcmp"><div class="kicker">Comparison · ${items.length} ${g === 'inv' ? 'investments' : 'loans'}</div><div class="legend" id="dleg"></div><div class="chart" id="dchart"></div><div class="tbl ctbl" id="dtbl"></div><div class="btns" style="margin-top:12px"><button type="button" class="btn sm" id="dclr">Clear selection</button></div></section>`;
  $('dleg').innerHTML = items.map((it, k) => `<span><i style="background:var(--s${k + 1})"></i>${esc(it.name)}</span>`).join('');
  const ch = makeChart($('dchart'));
  if (g === 'inv') {
    const maxY = Math.ceil(Math.max(...F.map((f) => (f.path.length ? f.path[f.path.length - 1][0] : f.years))));
    ch.update({ type: 'line', unit: 'money', noArea: true, labels: Array.from({ length: maxY }, (_, y) => 'Y' + (y + 1)), tips: Array.from({ length: maxY }, (_, y) => 'Year ' + (y + 1)),
      series: items.map((it, k) => { const m = new Map(F[k].path.map((p) => [p[0], p[2]])); return { name: it.name, c: k + 1, values: Array.from({ length: maxY }, (_, y) => (m.has(y + 1) ? m.get(y + 1) : NaN)) }; }), aria: 'Value of each investment by year' });
    const head = ['Name', 'Total investment', 'Maturity value', 'Post-tax', 'CAGR', 'Lock-in', 'Tax'];
    $('dtbl').innerHTML = `<table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${items.map((it, k) => { const f = F[k]; return `<tr><td>${esc(it.name)}</td><td data-l="Total investment">${rs(f.paid)}</td><td data-l="Maturity value">${rs(f.value)}</td><td data-l="Post-tax">${rs(f.after)}</td><td data-l="CAGR">${pc(f.cagr)}</td><td class="wrap" data-l="Lock-in">${esc(f.lock)}</td><td data-l="Tax">${esc(f.kind)}</td></tr>`; }).join('')}</tbody></table>`;
  } else {
    const maxM = Math.max(...F.map((f) => f.months)), step = maxM > 72 ? 12 * Math.max(1, Math.ceil(maxM / 12 / 40)) : 1, ks = []; for (let k = 0; k <= maxM; k += step) ks.push(k); if (ks[ks.length - 1] !== maxM) ks.push(maxM);
    const bal = (f, k) => { if (k > f.months) return NaN; const i = f.rate / 1200, q = Math.pow(1 + i, k); return Math.max(0, i === 0 ? f.principal - f.emi * k : f.principal * q - f.emi * (q - 1) / i); };
    ch.update({ type: 'line', unit: 'money', noArea: true, labels: ks.map((k) => (k % 12 === 0 ? 'Y' + k / 12 : 'M' + k)), tips: ks.map((k) => `Month ${k}`),
      series: items.map((it, j) => ({ name: it.name, c: j + 1, values: ks.map((k) => bal(F[j], k)) })), aria: 'Outstanding balance of each loan by month' });
    const head = ['Name', 'EMI', 'Total interest', 'Total cost', 'Tenure (months)'];
    $('dtbl').innerHTML = `<table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${items.map((it, k) => { const f = F[k]; return `<tr><td>${esc(it.name)}</td><td data-l="EMI">${rs(f.emi)}</td><td data-l="Total interest">${rs(f.interest)}</td><td data-l="Total cost">${rs(f.total)}</td><td data-l="Tenure (months)">${fmt(f.months)}</td></tr>`; }).join('')}</tbody></table>`;
  }
  $('dclr').onclick = () => { dashTick = []; renderDash(); };
}
window.__dash = () => dash;
window.__LK = () => LK; window.__SHARED = () => SHARED; window.__raw = (v) => (v === 'compare' ? CS : rawFor(v));

// ---- boot ----
{ const [k, h] = fromHash(); open(k || (dash.length ? 'dash' : 'compare'), { hl: h }); }
