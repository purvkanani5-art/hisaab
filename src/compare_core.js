// ===== SAVE & COMPARE: scheme mapping + tax layer (pure, no DOM; node-testable) =====
// Each scheme line calls that calculator's EXISTING compute fn (CALCS[key].compute) with inputs mapped from the
// shared inputs. The only new maths here is the mapping, the tax layer and the backwards solve (bisection).
const TAX_RULES = {
  fy: 'FY 2026-27', asOf: 'Dec 2026',
  cess: 0.04,                       // health and education cess on tax
  limit80C: 150000,                 // 80C: one limit shared by PPF, SSY, ELSS, EPF (own share), tax-saver FD, NPS 80CCD(1)
  limit80CCD1B: 50000,              // NPS only, over and above 80C
  ltcgRate: 0.125, ltcgFree: 125000, // equity funds: 12.5% on long-term gains above 1.25 L a year
  epfOwnInterestFree: 250000,       // interest on own EPF contribution above 2.5 L a year is taxable
  ppf: { rate: 7.1, min: 500, max: 150000, lock: 15, block: 5 },
  ssy: { rate: 8.2, min: 250, max: 150000, maxAge: 10, pay: 15, term: 21 },
  epf: { rate: 8.25, own: 12, employer: 12, eps: 8.33, epsWageCap: 15000 },
  nps: { lumpFree: 0.6, annuityShare: 40, annuityRate: 6 },
  taxSaverFdLock: 5,
  newRegimeNote: 'No 80C / 80CCD deductions in the new regime.',
};
const TAX_KIND = {
  EEE: 'Tax-free at all stages.',
  EET: 'Deduction on investment; taxed at withdrawal.',
  ETE: 'Deduction on investment; interest taxed every year.',
  TTE: 'No deduction; returns taxed.',
};
const SCHEMES = [
  { id: 'sip', key: 'sip', name: 'SIP (equity fund)', kind: 'TTE', lock: 'None', best: 'Long-term growth, no lock-in', words: 'sip mutual fund equity' },
  { id: 'elss', key: 'sip', name: 'ELSS', kind: 'EET', lock: '3 years per instalment', best: '80C deduction with equity exposure', words: 'elss tax saver fund 80c equity linked' },
  { id: 'fd', key: 'fd', name: 'FD', kind: 'TTE', lock: 'Tenure (penalty on early exit)', best: 'Fixed return on a lump sum', words: 'fd fixed deposit bank' },
  { id: 'tsfd', key: 'fd', name: 'Tax-saver FD', kind: 'ETE', lock: '5 years', best: '80C deduction, fixed return', words: 'tax saver fd 5 year 80c' },
  { id: 'rd', key: 'rd', name: 'RD', kind: 'TTE', lock: 'Tenure', best: 'Fixed monthly saving, short term', words: 'rd recurring deposit' },
  { id: 'ppf', key: 'ppf', name: 'PPF', kind: 'EEE', lock: '15 years (part from year 7)', best: 'Tax-free long-term saving', words: 'ppf provident fund' },
  { id: 'ssy', key: 'ssy', name: 'SSY', kind: 'EEE', lock: 'Till year 21 (partial at 18)', best: 'Eligibility: girl child below 10 years', words: 'ssy sukanya samriddhi girl' },
  { id: 'epf', key: 'epf', name: 'EPF', kind: 'EEE', lock: 'Till retirement or exit from employment', best: 'Salaried employees', words: 'epf pf provident fund salary' },
  { id: 'nps', key: 'nps', name: 'NPS', kind: 'EET', lock: 'Till age 60 (40% to annuity)', best: 'Additional ₹50,000 deduction; pension', words: 'nps national pension' },
];
const SCHEME = Object.fromEntries(SCHEMES.map((s) => [s.id, s]));
const CMP_DEFAULT = {
  mode: 'grow', lump: 'monthly', amount: 10000, years: 15, start: '2026-04-01', girlAge: 0, epfBasic: 'off',
  sipRet: 12, elssRet: 13, npsRet: 10, bankRate: 7, stepUp: 0,
  ppfRate: TAX_RULES.ppf.rate, ssyRate: TAX_RULES.ssy.rate, epfRate: TAX_RULES.epf.rate, annRate: TAX_RULES.nps.annuityRate,
  regime: 'old', slab: 30, target: 5000000, basis: 'after',
};
// host supplies the engine field list per calculator (page: ITEMS[key].eng; node: cat.json)
const CMP = { defs: null };
const S_ = (x) => String(+(+x).toPrecision(15));

// employer share that stays in EPF when "from basic pay" is on: 12% less the EPS part (8.33% of wage up to 15,000)
function epfSplit(basic) {
  const r = TAX_RULES.epf, eps = r.eps * Math.min(basic, r.epsWageCap) / basic;
  return { own: r.own, employer: r.employer - eps, epsMonthly: basic * eps / 100 };
}

// shared inputs -> one calculator's raw inputs (strings, as the form would hold them), or { off: reason }
function cmpMap(id, S, amount, rateOverride) {
  const Y = Math.round(+S.years), lump = S.lump === 'lump', a = +amount, rate = (x) => S_(rateOverride !== undefined ? rateOverride : x);
  const monthlyOnly = (what) => ({ off: `${what} takes regular payments, not one lump sum` });
  switch (id) {
    case 'sip': case 'elss':
      return { key: 'sip', raw: { amount: lump ? '0' : S_(a), rate: rate(id === 'sip' ? S.sipRet : S.elssRet), years: S_(Y), step_up: lump ? '0' : S_(S.stepUp || 0), step_amount: '0', lump: lump ? S_(a) : '0', timing: 'begin', basis: 'nominal', inflation: '' } };
    case 'fd':
      if (!lump) return { off: 'An FD takes one lump sum (switch to Lump sum; monthly savings: see RD)' };
      return { key: 'fd', raw: { principal: S_(a), rate: rate(S.bankRate), months: S_(Y * 12), days: '0', compounding: '4', payout: 'cumulative', tds: '' } };
    case 'tsfd':
      if (!lump) return { off: 'A tax-saver FD takes one lump sum (switch to Lump sum)' };
      if (Y < TAX_RULES.taxSaverFdLock) return { off: 'Locked for 5 years; set 5 years or more' };
      return { key: 'fd', raw: { principal: S_(a), rate: rate(S.bankRate), months: S_(Y * 12), days: '0', compounding: '4', payout: 'cumulative', tds: '' } };
    case 'rd':
      if (lump) return monthlyOnly('An RD');
      return { key: 'rd', raw: { monthly: S_(a), rate: rate(S.bankRate), months: S_(Y * 12) } };
    case 'ppf': {
      if (lump) return monthlyOnly('PPF');
      const r = TAX_RULES.ppf, yearly = a * 12;
      if (yearly < r.min) return { off: `PPF needs at least ₹${r.min} a year` };
      const years = Math.max(r.lock, r.lock + Math.ceil(Math.max(0, Y - r.lock) / r.block) * r.block);
      return { key: 'ppf', raw: { deposit: S_(Math.min(yearly, r.max)), rate: rate(S.ppfRate), years: S_(years) }, at: Y, full: years };
    }
    case 'ssy': {
      if (lump) return monthlyOnly('SSY');
      const r = TAX_RULES.ssy, yearly = a * 12;
      if (S.girlAge === '' || S.girlAge === null || !(+S.girlAge < r.maxAge)) return { off: 'Only for a girl under 10' };
      if (yearly < r.min) return { off: `SSY needs at least ₹${r.min} a year` };
      return { key: 'ssy', raw: { deposit: S_(Math.min(yearly, r.max)), rate: rate(S.ssyRate), age: S_(S.girlAge) }, at: Math.min(Y, r.term), full: r.term };
    }
    case 'epf': {
      if (lump) return monthlyOnly('EPF');
      const on = S.epfBasic === 'on', sp = on ? epfSplit(a) : null;
      return { key: 'epf', raw: { basic: S_(a), growth: S_(S.stepUp || 0), rate: rate(S.epfRate), years: S_(Y), opening: '0', employee: on ? S_(sp.own) : '100', employer: on ? S_(sp.employer) : '0' } };
    }
    case 'nps':
      if (lump) return monthlyOnly('NPS');
      return { key: 'nps', raw: { monthly: S_(a), years: S_(Y), rate: rate(S.npsRet), step_up: S_(S.stepUp || 0), annuity_share: S_(TAX_RULES.nps.annuityShare), annuity_rate: S_(S.annRate) } };
  }
  return { off: 'Unknown scheme' };
}

// year path [[year, paid in, value]] read back from the calculator's own chart series (put in + growth)
function cmpPath(R) {
  const c = R.chart; if (!c || !c.series || c.series.length < 2) return [];
  return c.labels.map((l, k) => [parseInt(String(l).replace(/\D/g, ''), 10), c.series[0].values[k], c.series[0].values[k] + c.series[1].values[k]]).filter((p) => isFinite(p[0]));
}
function cmpRun(key, raw) { return CALCS[key].compute(parseInputs(CMP.defs(key), raw)); }

// one scheme, fully evaluated: before-tax line, tax layer, after-tax line, flags
function cmpScheme(id, S, amount) {
  const sc = SCHEME[id], m = cmpMap(id, S, amount);
  if (m.off) return { id, sc, off: m.off };
  const t = (+S.slab / 100) * (1 + TAX_RULES.cess), old = S.regime === 'old', flags = [];
  const R = cmpRun(m.key, m.raw);
  let path = cmpPath(R);
  const endAt = m.at || Math.round(+S.years);
  path = path.filter((p) => p[0] <= endAt);
  const last = path[path.length - 1] || [endAt, 0, 0];
  // final value before tax = the calculator's own answer (NPS: its corpus); PPF valued inside an extension block: that year's balance
  // valued at the CHOSEN year: PPF / SSY read that year's balance from the calculator's own year path (maturity kept for the note)
  const before = id === 'nps' ? R.vals.corpus : (m.full && last[0] !== m.full) ? last[2] : R.main;
  const maturity = m.full ? R.main : null;
  const paid = last[1];
  const yearly = path.map((p, k) => p[1] - (k ? path[k - 1][1] : 0)); // money put in each year
  const r = TAX_RULES;
  // ---- tax saved now (deductions), summed over the years paid
  let saved = 0;
  if (old) {
    if (id === 'elss' || id === 'ppf' || id === 'ssy') saved = yearly.reduce((s, c) => s + Math.min(c, r.limit80C) * t, 0);
    if (id === 'tsfd') saved = Math.min(+amount, r.limit80C) * t;
    if (id === 'nps') saved = yearly.reduce((s, c) => s + Math.min(c, r.limit80C + r.limit80CCD1B) * t, 0);
    if (id === 'epf') { const share = S.epfBasic === 'on' ? r.epf.own / (r.epf.own + epfSplit(+amount).employer) : 0.5; saved = yearly.reduce((s, c) => s + Math.min(c * share, r.limit80C) * t, 0); }
  }
  // ---- tax along the way (FD / RD / tax-saver FD interest taxed yearly, net reinvested) and at withdrawal
  let along = 0, atEnd = 0, after = before, afterPath = path.map((p) => [p[0], p[2]]);
  if (id === 'fd' || id === 'tsfd' || id === 'rd') {
    if (t > 0) {
      const net = +S.bankRate * (1 - t), Rn = cmpRun(m.key, cmpMap(id, S, amount, net).raw), pn = cmpPath(Rn);
      after = Rn.main; along = (after - paid) * t / (1 - t); afterPath = pn.map((p) => [p[0], p[2]]);
    }
  } else if (id === 'sip' || id === 'elss') {
    const ltcg = (v, p) => Math.max(0, v - p - r.ltcgFree) * r.ltcgRate * (1 + r.cess);
    atEnd = ltcg(before, paid); after = before - atEnd; afterPath = path.map((p) => [p[0], p[2] - ltcg(p[2], p[1])]);
  } else if (id === 'nps') {
    const share = r.nps.annuityShare / 100;
    atEnd = before * share * t; after = before - atEnd;
    afterPath = path.map((p) => [p[0], p[2] * (1 - share * t)]);
  }
  // ---- flags
  if (!old && ['elss', 'tsfd', 'ppf', 'ssy', 'epf', 'nps'].includes(id)) flags.push(r.newRegimeNote);
  if ((id === 'ppf' || id === 'ssy') && +amount * 12 > r[id].max) flags.push(`Deposit capped at ₹1.5L a year (excess ${rs(+amount * 12 - r[id].max)} a year not invested)`);
  if (id === 'ppf' && +S.years < r.ppf.lock) flags.push(`Lock-in till year 15; at 15: ${rs(maturity)}`);
  if (id === 'ppf' && +S.years > r.ppf.lock) flags.push('Extended in 5-year blocks after year 15');
  if (id === 'ssy') flags.push('Eligibility: girl child below 10 years', +S.years < r.ssy.term ? `Deposits for ${Math.min(Math.round(+S.years), r.ssy.pay)} years; maturity at year 21 (with 15 years of deposits): ${rs(maturity)}` : 'Deposits for 15 years; matured at year 21, valued at year 21');
  if (id === 'epf') {
    const own = S.epfBasic === 'on' ? +amount * r.epf.own / 100 * 12 : +amount * 12 / 2;
    if (own > r.epfOwnInterestFree) flags.push('Employee share above ₹2.5L a year: interest on the excess is taxable');
    if (S.epfBasic === 'on') flags.push(`8.33% of the employer share (on pay up to ₹15,000) goes to EPS pension: ${rs(epfSplit(+amount).epsMonthly)} a month, not in this line`);
    else flags.push('Amount = total monthly contribution (employee + employer); 80C on the employee half');
  }
  if (id === 'nps') flags.push(`At 60: 60% tax-free (${short(before * 0.6)}); 40% to annuity, pension ${rs(R.main)} a month, taxed at slab`);
  if (id === 'tsfd' && +S.years > r.taxSaverFdLock) flags.push('Renewed after 5 years at the same rate; 80C only on the first deposit');
  if (id === 'elss' || id === 'sip') if (atEnd > 0) flags.push('LTCG above ₹1.25L taxed at 12.5% (redeemed at maturity)');
  if (['elss', 'ppf', 'ssy', 'tsfd', 'nps', 'epf'].includes(id) && old && +amount * (S.lump === 'lump' ? 1 : 12) > r.limit80C) flags.push('Above the ₹1.5L 80C limit; deduction capped');
  if (id === 'rd' && +S.stepUp) flags.push('An RD instalment stays fixed (no step-up)');
  return { id, sc, key: m.key, raw: m.raw, R, path, afterPath, endAt: last[0], paid, before, saved, along, atEnd, after, flags, maturity, pension: id === 'nps' ? R.main : null };
}

// "Monthly amount needed for Rs X": bisection over the scheme's own compute fn
function cmpNeed(id, S, target, basis) {
  const val = (a) => { const r = cmpScheme(id, S, a); if (r.off) throw new Error(r.off); return basis === 'before' ? r.before : r.after; };
  const lumpMode = S.lump === 'lump';
  let probe;
  try { probe = cmpScheme(id, S, lumpMode ? 100000 : 1000); } catch (e) { return { id, sc: SCHEME[id], off: e.message }; }
  if (probe.off) return probe;
  const cap = id === 'ppf' ? TAX_RULES.ppf.max / 12 : id === 'ssy' ? TAX_RULES.ssy.max / 12 : null;
  let hi = Math.max(1000, target);
  if (cap) { if (val(cap) < target) { const r = cmpScheme(id, S, cap); return { id, sc: SCHEME[id], off: `Not possible within ₹1.5L a year (the most it reaches is ${short(basis === 'before' ? r.before : r.after)})` }; } hi = cap; }
  else for (let k = 0; k < 40 && val(hi) < target; k++) hi *= 2;
  let lo = id === 'ppf' ? TAX_RULES.ppf.min / 12 : id === 'ssy' ? TAX_RULES.ssy.min / 12 : 1;
  if (val(lo) >= target) { const r = cmpScheme(id, S, lo); r.need = lo; r.flags.unshift('The minimum already gets there'); return r; }
  const a = M.root((x) => val(x) - target, lo, hi, 1e-10);
  const r = cmpScheme(id, S, a); r.need = a; return r;
}

function cmpAll(S) {
  const ids = SCHEMES.map((s) => s.id);
  return ids.map((id) => {
    try { return S.mode === 'need' ? cmpNeed(id, S, +S.target, S.basis) : cmpScheme(id, S, +S.amount); }
    catch (e) { return { id, sc: SCHEME[id], off: e.message || 'Check the inputs' }; }
  });
}
if (typeof module !== 'undefined') module.exports = { TAX_RULES, TAX_KIND, SCHEMES, SCHEME, CMP_DEFAULT, CMP, cmpMap, cmpScheme, cmpNeed, cmpAll, cmpPath, epfSplit };
