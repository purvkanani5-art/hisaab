// m_a.js: tvm, rates, loans, cashflow, utils, returns families (ported from pb/calc/*.py)
(() => {
  // ---------------------------------------------------------------- shared helpers
  const req = (v, k, label) => { if (v[k] === null || v[k] === undefined || v[k] === '') throw new Error(`Enter ${label}.`); return v[k]; };
  const above = (x, lim, label) => { if (!(x > lim)) throw new Error(`${label} must be more than ${fmt(lim)}.`); return x; };
  const whole = (x, lo, hi, label) => { if (x !== Math.round(x) || x < lo || x > hi) throw new Error(`${label} must be a whole number from ${fmt(lo)} to ${fmt(hi)}.`); return x; };
  const sample = (n, max = 60) => { const step = Math.max(1, Math.ceil(n / max)); const out = []; for (let k = 0; k <= n; k += step) out.push(k); if (out[out.length - 1] !== n) out.push(n); return out; };
  const monthsLabel = (m) => { const y = Math.floor(m / 12), r = m % 12; return y && r ? `${y} years ${r} months` : (y ? `${y} years` : `${r} months`); };

  // solvers (as core.py: Newton from a guess, else the first sign change on the scan grid)
  const ok = (x) => typeof x === 'number' && isFinite(x);
  const safe = (f, x) => { try { const y = f(x); return ok(y) ? y : null; } catch (e) { return null; } };
  function newton(f, lo, hi, guess) {
    let x = guess;
    for (let k = 0; k < 100; k++) {
      const fx = safe(f, x); if (fx === null) return null;
      const h = Math.max(Math.abs(x), 1) * 1e-7;
      const a = safe(f, x + h), b = safe(f, x - h); if (a === null || b === null) return null;
      const d = (a - b) / (2 * h); if (d === 0) return null;
      const step = fx / d, nx = x - step;
      if (!(lo < nx && nx < hi)) return null;
      if (Math.abs(step) <= 1e-13 * Math.max(Math.abs(nx), 1)) return nx;
      x = nx;
    }
    return null;
  }
  function scanPoints(lo, hi) {
    const s = new Set([lo, hi]);
    for (let n = -999; n < 1001; n += 5) { const p = n / 1000; if (lo < p && p < hi) s.add(p); }
    for (let n = 11; n < 101; n++) { const p = n / 10; if (lo < p && p < hi) s.add(p); }
    for (let n = 11; n < 101; n++) if (lo < n && n < hi) s.add(n);
    return [...s].sort((a, b) => a - b);
  }
  function bisect(f, a, b) {
    let fa = f(a);
    for (let k = 0; k < 200; k++) {
      const m = (a + b) / 2, fm = f(m);
      if (fm === 0 || (b - a) / 2 <= 1e-15 * Math.max(Math.abs(m), 1)) return m;
      if ((fm > 0) === (fa > 0)) { a = m; fa = fm; } else b = m;
    }
    return (a + b) / 2;
  }
  function allRoots(f, lo, hi, limit = 10) {
    const out = []; let px = null, pf = null;
    for (const x of scanPoints(lo, hi)) {
      const fx = safe(f, x);
      if (fx === null) { px = pf = null; continue; }
      if (fx === 0) out.push(x);
      else if (pf !== null && pf !== 0 && (pf > 0) !== (fx > 0)) out.push(bisect(f, px, x));
      if (out.length >= limit) break;
      px = x; pf = fx;
    }
    return out;
  }
  function solve(f, lo, hi, guess, what = 'the rate') {
    const r = newton(f, lo, hi, guess); if (r !== null) return r;
    const rs_ = allRoots(f, lo, hi, 1); if (rs_.length) return rs_[0];
    throw new Error(`No value of ${what} solves this. Check the signs: money paid out is negative.`);
  }

  // dates
  const ymd = (s) => String(s).split('-').map(Number);
  const dim = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m 1-12
  const iso = (y, m, d) => `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  function addMonths(s, k) {
    const [y0, m0, d0] = ymd(s); const t = m0 - 1 + k; const y = y0 + Math.floor(t / 12), m = ((t % 12) + 12) % 12 + 1;
    if (y < 1 || y > 9999) throw new Error('The date is out of range.');
    return iso(y, m, Math.min(d0, dim(y, m)));
  }
  const checkDate = (s, label) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) || !isFinite(dnum(s))) throw new Error(`${label}: give a date like 2026-04-01.`); return s; };
  const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const weekday = (s) => WD[new Date(dnum(s) * 864e5).getUTCDay()];

  // loans
  const emi = (p, i, n) => (i === 0 ? p / n : p * i / (1 - Math.pow(1 + i, -n)));
  function schedule(principal, monthly, payment, o = {}) {
    const extra = o.extra || 0, lump = o.lump || {}, limit = o.limit || 1200, rows = [];
    let bal = principal;
    for (let n = 1; n <= limit; n++) {
      if (bal <= 0.005) break;
      const interest = bal * monthly;
      const pay = Math.min(payment + extra + (lump[n] || 0), bal + interest);
      if (pay <= interest && n > 1) throw new Error('The payment does not cover the interest, so the loan never ends.');
      const pr = pay - interest;
      rows.push({ n, opening: bal, payment: pay, interest, principal: pr, closing: bal - pr });
      bal -= pr;
    }
    return rows;
  }
  function byYear(rows, start) {
    const ys = new Map();
    for (const m of rows) {
      const k = start ? addMonths(start, m.n - 1).slice(0, 4) : String(Math.floor((m.n - 1) / 12) + 1);
      const y = ys.get(k) || { interest: 0, principal: 0, closing: 0 };
      y.interest += m.interest; y.principal += m.principal; y.closing = m.closing; ys.set(k, y);
    }
    return [...ys.entries()].map(([k, y]) => ({ k, ...y, closing: Math.max(y.closing, 0) }));
  }
  const loanChart = (yrs, start) => {
    const cross = yrs.findIndex((y) => y.principal > y.interest);
    return {
      type: 'bars', labels: yrs.map((y) => (start ? y.k : 'Y' + y.k)), tips: yrs.map((y) => (start ? 'Year ' + y.k : 'Year ' + y.k + ' of the loan')),
      series: [{ name: 'Principal', values: yrs.map((y) => y.principal), c: 1 }, { name: 'Interest', values: yrs.map((y) => y.interest), c: 2 }],
      stacked: true, unit: 'money',
      marks: cross > 0 ? [{ at: cross, label: `Principal overtakes interest · ${start ? yrs[cross].k : 'year ' + yrs[cross].k}` }] : [],
      aria: 'Principal and interest paid each year',
    };
  };
  const yearTable = (yrs, start) => ({ title: 'Year by year', head: ['', 'Principal', 'Interest', 'Balance at the end'], rows: yrs.map((y) => [(start ? '' : 'Year ') + y.k, rs(y.principal), rs(y.interest), rs(y.closing)]) });

  // cash flows
  const LO = -0.9999, HI = 1000;
  function npv(rate, flows) {
    const v = 1 / (1 + rate); let total = 0, t = 0;
    for (const f of flows) {
      if (f.count === 1) total += f.amount * Math.pow(v, t);
      else if (v === 1) total += f.amount * f.count;
      else total += f.amount * Math.pow(v, t) * (1 - Math.pow(v, f.count)) / (1 - v);
      t += f.count;
    }
    return total;
  }
  const signChanges = (a) => { const s = a.filter((x) => x !== 0).map((x) => x > 0); let c = 0; for (let k = 1; k < s.length; k++) if (s[k] !== s[k - 1]) c++; return c; };
  function irrRoots(f, changes) {
    if (changes === 0) return [];
    if (changes === 1) { const r = newton(f, LO, HI, 0.1); if (r !== null) return [r]; }
    return allRoots(f, LO, HI, 10);
  }
  function xnpv(rate, flows) {
    if (rate <= -1) throw new Error('The rate must be above −100%.');
    const d0 = dnum(flows[0].date), lr = Math.log(1 + rate);
    return flows.reduce((s, f) => s + f.amount * Math.exp(-lr * (dnum(f.date) - d0) / 365), 0);
  }
  function profile(f, rate, roots, name) {
    const top = Math.min(Math.max(rate * 2, 0.2, ...roots.filter((q) => q > 0).slice(0, 1).map((q) => q * 2)), 5);
    const xs = [], ys = [];
    for (let k = 0; k <= 24; k++) { const r = top * k / 24; xs.push(r * 100); ys.push(f(r)); }
    return { xs, ys, top };
  }
  const annualise = (g, years) => { if (g <= 0) throw new Error('Everything was lost, so there is no annual rate.'); return Math.pow(g, 1 / years) - 1; };
  const chain = (a) => a.reduce((g, r) => g * (1 + r), 1);

  // ================================================================ TVM
  REG({
    key: 'tvm', name: 'TVM worksheet', hint: 'Solve N, rate, PV, PMT or FV',
    words: 'ba ii plus financial calculator sip future value present value annuity due loan payment',
    ranges: { n: [1, 600, 1], i_y: [0, 30, 0.05], pv: [-10000000, 10000000, 1000], pmt: [-200000, 200000, 500], fv: [-50000000, 50000000, 1000] },
    compute(v) {
      const S = v.solve, p_y = above(+v.p_y, 0, 'P/Y'), c_y = above(+v.c_y, 0, 'C/Y'), begin = v.timing === 'begin';
      let annual = S !== 'i_y' ? above(req(v, 'i_y', 'I/Y'), -100, 'I/Y') / 100 : 0;
      if (annual <= -c_y) throw new Error('I/Y is too low for this compounding.');
      const t = {
        n: S !== 'n' ? above(req(v, 'n', 'N'), 0, 'N') : 0,
        i: S !== 'i_y' ? Math.pow(1 + annual / c_y, c_y / p_y) - 1 : 0,
        pv: S !== 'pv' ? req(v, 'pv', 'PV') : 0, pmt: S !== 'pmt' ? req(v, 'pmt', 'PMT') : 0, fv: S !== 'fv' ? req(v, 'fv', 'FV') : 0,
      };
      const kf = (r) => (begin ? 1 + r : 1);
      const bal = (r) => { if (r === 0) return t.pv + t.pmt * t.n + t.fv; const g = Math.pow(1 + r, t.n); return t.pv * g + t.pmt * kf(r) * (g - 1) / r + t.fv; };
      if (S === 'i_y') {
        if ((t.pv >= 0 && t.pmt >= 0 && t.fv >= 0) || (t.pv <= 0 && t.pmt <= 0 && t.fv <= 0)) throw new Error('To find the rate, at least one of PV, PMT and FV must be negative (paid) and one positive (received).');
        t.i = solve(bal, -0.9999, 100, 0.01);
        annual = c_y * (Math.pow(1 + t.i, p_y / c_y) - 1);
      } else if (S === 'n') {
        if (t.i === 0) { if (t.pmt === 0) throw new Error('With no interest, PMT cannot be zero when finding N.'); t.n = -(t.pv + t.fv) / t.pmt; }
        else {
          const k = kf(t.i), top = t.pmt * k - t.fv * t.i, bottom = t.pmt * k + t.pv * t.i;
          if (bottom === 0 || top / bottom <= 0) throw new Error('No number of periods solves this. Check the signs of PV, PMT and FV.');
          t.n = Math.log(top / bottom) / Math.log(1 + t.i);
        }
        if (!(t.n > 0)) throw new Error('No positive number of periods solves this. Check the signs.');
      } else {
        const g = Math.pow(1 + t.i, t.n), ann = t.i === 0 ? t.n : kf(t.i) * (g - 1) / t.i;
        if (S === 'pmt') { if (ann === 0) throw new Error('PMT cannot be found for these inputs.'); t.pmt = -(t.fv + t.pv * g) / ann; }
        else if (S === 'pv') t.pv = -(t.fv + t.pmt * ann) / g;
        else t.fv = -(t.pv * g + t.pmt * ann);
      }
      const main = S === 'i_y' ? annual * 100 : t[S];
      const ear = (Math.pow(1 + t.i, p_y) - 1) * 100, totalPmt = t.pmt * t.n, interest = Math.abs(t.pv + totalPmt + t.fv);
      const KICK = { n: 'Number of payments (N)', i_y: 'Annual interest rate (I/Y)', pv: 'Value today (PV)', pmt: 'Payment each period (PMT)', fv: 'Value at the end (FV)' };
      const hero = S === 'n' ? fmt(main, 2) + ' payments' : S === 'i_y' ? pc(main, 4) : rs(main, 2);
      // schedule (only for a whole N up to 1,200)
      let chart = null, table = null;
      if (t.n === Math.round(t.n) && t.n >= 1 && t.n <= 1200) {
        const balAt = [t.pv]; let b = t.pv; const yr = [];
        for (let p = 1; p <= t.n; p++) {
          if (begin) b += t.pmt; const it = b * t.i; b += it; if (!begin) b += t.pmt; balAt.push(b);
          const y = Math.ceil(p / p_y) - 1; if (!yr[y]) yr[y] = { pay: 0, int: 0, close: 0 }; yr[y].pay += t.pmt; yr[y].int += it; yr[y].close = b;
        }
        const flip = Math.abs(Math.min(...balAt)) > Math.abs(Math.max(...balAt)) ? -1 : 1;
        const idx = sample(t.n);
        const saving = (t.pv <= 0 && t.pmt <= 0) || (t.pv >= 0 && t.pmt >= 0);
        const series = [{ name: 'Balance', values: idx.map((p) => flip * balAt[p]), c: 1 }];
        if (saving && t.pmt !== 0) series.push({ name: 'Paid in', values: idx.map((p) => flip * (t.pv + t.pmt * p)), c: 2, dash: true });
        chart = { type: saving ? 'area' : 'line', labels: idx.map((p) => String(p)), tips: idx.map((p) => `After period ${p}` + (p_y > 1 && p % p_y === 0 ? ` (year ${p / p_y})` : '')), series, stacked: false, unit: 'money', aria: 'Balance after each period' };
        table = { title: p_y > 1 ? 'Year by year' : 'Period by period', head: ['', 'Payments', 'Interest', 'Balance at the end'], rows: yr.slice(0, 100).map((y, k) => [(p_y > 1 ? 'Year ' : 'Period ') + (k + 1), rs(y.pay, 2), rs(y.int, 2), rs(y.close, 2)]) };
      }
      const show = (x) => rs(x, 0);
      return {
        main, kicker: KICK[S], hero,
        sub: `N ${fmt(t.n, S === 'n' ? 2 : 0)} · I/Y ${pc(annual * 100)} · PV ${show(t.pv)} · PMT ${show(t.pmt)} · FV ${show(t.fv)}${begin ? ' · payments at the start' : ''}`,
        tiles: [['Rate per period', pc(t.i * 100, 4)], ['Effective annual rate', pc(ear)], ['Term', fmt(t.n / p_y, 2) + ' years'], ['Total of payments', rs(totalPmt)], ['Interest paid or earned', rs(interest)]],
        ring: null, chart, table,
        say: S === 'i_y' ? `These amounts work out to ${pc(main, 2)} a year (nominal, compounded ${c_y} times a year).` : S === 'n' ? `It takes ${fmt(main, 2)} payments, about ${fmt(t.n / p_y, 1)} years.` : `${KICK[S]} is ${rs(main, 2)}: money you receive is positive, money you pay is negative.`,
        keep: `TVM ${S.toUpperCase()} = ${S === 'i_y' ? pc(main) : S === 'n' ? fmt(main, 1) : short(main)}`,
        vals: { i: t.i * 100, ear, years: t.n / p_y, total_pmt: totalPmt, interest },
      };
    },
  });

  // ================================================================ annuities
  const KINDS = { level: 'level annuity', growing_annuity: 'growing annuity', perpetuity: 'perpetuity', growing_perpetuity: 'growing perpetuity', deferred: 'deferred annuity' };
  REG({
    key: 'annuities', name: 'Annuities and perpetuities', hint: 'Value of a payment stream',
    words: 'pension rent stream dividend gordon growth perpetual income present value of payments',
    ranges: { payment: [1000, 1000000, 1000], rate: [0.5, 20, 0.25], growth: [0, 15, 0.25], n: [1, 100, 1], deferral: [0, 50, 1] },
    compute(v) {
      const kind = v.kind, p = req(v, 'payment', 'the payment'), r = above(req(v, 'rate', 'the rate'), 0, 'Rate') / 100, begin = v.timing === 'begin';
      const g = ['growing_annuity', 'growing_perpetuity'].includes(kind) ? above(req(v, 'growth', 'the growth'), -100, 'Growth') / 100 : 0;
      const n = ['perpetuity', 'growing_perpetuity'].includes(kind) ? 0 : whole(req(v, 'n', 'the number of payments'), 1, 100000, 'Number of payments');
      const d = kind === 'deferred' ? whole(req(v, 'deferral', 'the deferral'), 0, 100000, 'Periods before the first payment') : 0;
      let pv;
      if (kind === 'level' || kind === 'deferred') pv = p * (1 - Math.pow(1 + r, -n)) / r;
      else if (kind === 'growing_annuity') pv = r === g ? p * n / (1 + r) : p / (r - g) * (1 - Math.pow((1 + g) / (1 + r), n));
      else if (kind === 'perpetuity') pv = p / r;
      else { if (r <= g) throw new Error('A growing perpetuity needs the rate above the growth rate.'); pv = p / (r - g); }
      if (begin) pv *= 1 + r;
      if (kind === 'deferred') pv /= Math.pow(1 + r, d);
      const vals = {}, tiles = [];
      if (n) {
        vals.fv = pv * Math.pow(1 + r, n + d); vals.total = g === 0 ? p * n : p * (Math.pow(1 + g, n) - 1) / g; vals.last = p * Math.pow(1 + g, n - 1);
        tiles.push(['Value at the end', rs(vals.fv)], ['Sum of the payments', rs(vals.total)], ['Last payment', rs(vals.last)]);
      }
      tiles.push(['Rate per period', pc(r * 100)]);
      if (g) tiles.push(['Growth per period', pc(g * 100)]);
      const count = n || 50, idx = sample(count - 1, 50).map((k) => k + 1);
      const amt = (k) => p * Math.pow(1 + g, k - 1), when = (k) => (begin ? k - 1 : k) + d;
      const chart = {
        type: 'bars', labels: idx.map((k) => String(k)), tips: idx.map((k) => `Payment ${k} (period ${when(k)})`),
        series: [{ name: 'Payment', values: idx.map(amt), c: 2 }, { name: 'Worth today', values: idx.map((k) => amt(k) / Math.pow(1 + r, when(k))), c: 1 }],
        stacked: false, unit: 'money', aria: n ? 'Each payment and what it is worth today' : 'The first 50 payments and what each is worth today',
      };
      return {
        main: pv, kicker: 'Worth today', hero: rs(pv, 2),
        sub: `${KINDS[kind]} of ${rs(p)}${g ? ` growing ${pc(g * 100)}` : ''} at ${pc(r * 100)}${n ? ` · ${plural(n, 'payment')}` : ' · forever'}${d ? ` · starts after ${plural(d, 'period')}` : ''}${begin ? ' · paid at the start' : ''}`,
        tiles, ring: n ? { label: 'Payments vs today\'s value', parts: [{ name: 'Worth today', value: pv, c: 1 }, { name: 'Discount', value: Math.max(vals.total - pv, 0), c: 2 }] } : null,
        chart, table: null,
        say: n ? `${plural(n, 'payment')} adding up to ${short(vals.total)} are worth ${short(pv)} today at ${pc(r * 100)} a period.` : `Payments of ${rs(p)} forever are worth ${short(pv)} today at ${pc(r * 100)}${g ? ` with ${pc(g * 100)} growth` : ''}.`,
        keep: `${KINDS[kind]} ${short(p)} @ ${pc(r * 100)} → ${short(pv)}`, vals,
      };
    },
  });

  // ================================================================ interest
  const COMP = [['1', 'Yearly'], ['2', 'Half-yearly'], ['4', 'Quarterly'], ['12', 'Monthly'], ['52', 'Weekly'], ['365', 'Daily'], ['continuous', 'Continuously']];
  const growth = (rate, m, years) => (m === 'continuous' ? Math.exp(rate * years) : Math.pow(1 + rate / +m, +m * years));
  const earFrom = (rate, m) => growth(rate, m, 1) - 1;
  REG({
    key: 'interest', name: 'Simple and compound interest', hint: 'Interest on a deposit',
    words: 'fd fixed deposit rd savings interest compound quarterly maturity amount',
    ranges: { principal: [1000, 10000000, 1000], rate: [1, 20, 0.05], years: [0.5, 40, 0.5] },
    compute(v) {
      const p = req(v, 'principal', 'Principal'), rate = above(req(v, 'rate', 'the rate'), -100, 'Rate') / 100, years = req(v, 'years', 'Years'), m = v.compounding;
      if (years < 0) throw new Error('Years cannot be less than 0.');
      const amount = p * growth(rate, m, years), simple = p * rate * years, ear = earFrom(rate, m) * 100;
      const lab = COMP.find((c) => c[0] === m)[1].toLowerCase();
      const steps = Math.max(1, Math.min(40, Math.ceil(years))), xs = [];
      for (let k = 0; k <= steps; k++) xs.push(years * k / steps);
      return {
        main: amount, kicker: 'Amount at the end', hero: rs(amount, 2),
        sub: `${short(p)} at ${pc(rate * 100)} for ${fmt(years, 2)} years · compounded ${lab}`,
        tiles: [['Compound interest', rs(amount - p, 2)], ['Simple interest', rs(simple, 2)], ['Extra from compounding', rs(amount - p - simple, 2)], ['Effective annual rate', pc(ear, 4)]],
        ring: { label: 'Interest share', parts: [{ name: 'Principal', value: p, c: 1 }, { name: 'Interest', value: amount - p, c: 2 }] },
        chart: { type: 'line', labels: xs.map((x) => fmt(x, x % 1 ? 1 : 0)), tips: xs.map((x) => `After ${fmt(x, 2)} years`), series: [{ name: 'Compound', values: xs.map((x) => p * growth(rate, m, x)), c: 1 }, { name: 'Simple', values: xs.map((x) => p + p * rate * x), c: 2, dash: true }], unit: 'money', aria: 'Amount with compound and simple interest over the years' },
        table: { title: 'By compounding', head: ['Compounding', 'Effective rate', 'Amount', 'Interest'], rows: COMP.map(([k, l]) => { const a = p * growth(rate, k, years); return [l, pc(earFrom(rate, k) * 100, 4), rs(a, 2), rs(a - p, 2)]; }) },
        say: `${short(p)} grows to ${short(amount)}; compounding adds ${rs(amount - p - simple)} over simple interest.`,
        keep: `${short(p)} @ ${pc(rate * 100)} · ${fmt(years, 1)}y → ${short(amount)}`,
        vals: { interest: amount - p, simple, simple_amount: p + simple, difference: amount - p - simple, ear },
      };
    },
  });

  // ================================================================ rate_convert
  const PERIODS = [['365', 'Day'], ['52', 'Week'], ['12', 'Month'], ['4', 'Quarter'], ['2', 'Half-year'], ['1', 'Year']];
  REG({
    key: 'rate_convert', name: 'Rate converter', hint: 'Nominal, effective, per period',
    words: 'apr apy effective annual yield nominal monthly rate daily rate convert interest rate',
    ranges: { rate: [0.1, 40, 0.05], days: [1, 730, 1], target_days: [1, 730, 1] },
    compute(v) {
      const kind = v.from, rate = above(req(v, 'rate', 'the rate'), -100, 'Rate') / 100;
      let ear, what;
      if (kind === 'nominal') { ear = earFrom(rate, v.compounding); what = `${pc(rate * 100)} compounded ${COMP.find((c) => c[0] === v.compounding)[1].toLowerCase()}`; }
      else if (kind === 'effective') { ear = rate; what = `${pc(rate * 100)} effective`; }
      else if (kind === 'periodic') { ear = Math.pow(1 + rate, +v.period) - 1; what = `${pc(rate * 100)} a ${PERIODS.find((p) => p[0] === v.period)[1].toLowerCase()}`; }
      else { const days = above(req(v, 'days', 'the days'), 0, 'Number of days'); ear = Math.pow(1 + rate, 365 / days) - 1; what = `${pc(rate * 100)} over ${fmt(days)} days`; }
      if (ear <= -1) throw new Error('The rate is too low to convert.');
      const td = v.target_days === null ? 90 : above(v.target_days, 0, 'Days'), forDays = (Math.pow(1 + ear, td / 365) - 1) * 100, cont = Math.log(1 + ear) * 100;
      const rows = PERIODS.map(([k, l]) => { const q = Math.pow(1 + ear, 1 / +k) - 1; return [l, pc(q * 100, 4), pc(+k * q * 100, 4)]; });
      return {
        main: ear * 100, kicker: 'Effective annual rate', hero: pc(ear * 100, 4), sub: what,
        tiles: [['Continuously compounded', pc(cont, 4)], [`Rate for ${fmt(td)} days`, pc(forDays, 4)], ['Per month', pc((Math.pow(1 + ear, 1 / 12) - 1) * 100, 4)], ['Nominal, monthly', pc(12 * (Math.pow(1 + ear, 1 / 12) - 1) * 100, 4)]],
        ring: null, chart: null,
        table: { title: 'The same rate for each period', head: ['Period', 'Rate per period', 'Nominal annual (APR)'], rows },
        say: `${what} is the same as ${pc(ear * 100, 2)} a year once interest on interest is counted.`,
        keep: `${what} = ${pc(ear * 100)} EAR`, vals: { continuous: cont, for_days: forDays },
      };
    },
  });

  // ================================================================ fisher
  REG({
    key: 'fisher', name: 'Real return after inflation', hint: 'Real vs nominal rate',
    words: 'inflation real return purchasing power fisher cost of living future cost',
    ranges: { nominal: [0, 20, 0.1], inflation: [0, 15, 0.1], amount: [1000, 10000000, 1000], years: [1, 40, 1] },
    compute(v) {
      const nom = above(req(v, 'nominal', 'the nominal rate'), -100, 'Nominal rate') / 100, inf = above(req(v, 'inflation', 'inflation'), -100, 'Inflation') / 100;
      const real = (1 + nom) / (1 + inf) - 1, vals = { approx: (nom - inf) * 100 };
      const tiles = [['Quick estimate (nominal − inflation)', pc(vals.approx)]];
      let chart = null, say = `A ${pc(nom * 100)} return with ${pc(inf * 100)} inflation grows your buying power by ${pc(real * 100)} a year.`;
      if (v.amount !== null) {
        const a = v.amount, years = req(v, 'years', 'Years'); if (years < 0) throw new Error('Years cannot be less than 0.');
        const g = Math.pow(1 + inf, years);
        Object.assign(vals, { future_cost: a * g, today_value: a / g, grown: a * Math.pow(1 + nom, years), grown_real: a * Math.pow(1 + real, years) });
        tiles.push([`Cost after ${fmt(years)} years`, rs(vals.future_cost)], [`${short(a)} then, in today's money`, rs(vals.today_value)], ['Grown at the nominal rate', rs(vals.grown)], ['…in today\'s money', rs(vals.grown_real)]);
        const n = Math.max(1, Math.min(40, Math.ceil(years))), xs = []; for (let k = 0; k <= n; k++) xs.push(years * k / n);
        chart = { type: 'line', labels: xs.map((x) => fmt(x, x % 1 ? 1 : 0)), tips: xs.map((x) => `After ${fmt(x, 1)} years`), series: [{ name: 'Grown (₹ then)', values: xs.map((x) => a * Math.pow(1 + nom, x)), c: 2 }, { name: 'In today\'s money', values: xs.map((x) => a * Math.pow(1 + real, x)), c: 1 }], unit: 'money', hline: [{ y: a, label: 'Start ' + short(a) }], aria: 'Amount grown at the nominal rate and in today\'s money' };
        say = `${short(a)} grows to ${short(vals.grown)} in ${fmt(years)} years, but that buys only what ${short(vals.grown_real)} buys today.`;
      }
      return { main: real * 100, kicker: 'Real return a year', hero: pc(real * 100, 4), sub: `${pc(nom * 100)} return · ${pc(inf * 100)} inflation`, tiles, ring: null, chart, table: null, say, keep: `Real ${pc(real * 100)} (${pc(nom * 100)} − ${pc(inf * 100)} infl.)`, vals };
    },
  });

  // ================================================================ money market
  const MM = { price: 'price', bdy: 'bank discount yield', mmy: 'money market yield', hpy: 'holding period yield', eay: 'effective annual yield', bey: 'bond-equivalent yield' };
  REG({
    key: 'money_market', name: 'T-bill and CP yields', hint: 'Price and yields of T-bills',
    words: 't-bill treasury bill commercial paper certificate of deposit cd discount yield money market',
    ranges: { face: [100, 10000000, 100], days: [1, 365, 1], price: [50, 100, 0.01], yield: [1, 20, 0.05] },
    compute(v) {
      const face = above(req(v, 'face', 'Face value'), 0, 'Face value'), days = above(req(v, 'days', 'Days'), 0, 'Days to maturity'), k = v.from;
      let price, hpy;
      if (k === 'price') { price = above(req(v, 'price', 'Price'), 0, 'Price'); hpy = (face - price) / price; }
      else {
        const y = above(req(v, 'yield', 'the yield'), -100, 'Yield') / 100;
        if (k === 'bdy') { price = face * (1 - y * days / 360); if (price <= 0) throw new Error('That discount yield gives no positive price.'); hpy = (face - price) / price; }
        else { hpy = k === 'mmy' ? y * days / 360 : k === 'hpy' ? y : k === 'eay' ? Math.pow(1 + y, days / 365) - 1 : y * days / 365; price = face / (1 + hpy); }
      }
      const vals = { hpy: hpy * 100, bdy: (face - price) / face * 360 / days * 100, mmy: hpy * 360 / days * 100, bey: hpy * 365 / days * 100, eay: (Math.pow(1 + hpy, 365 / days) - 1) * 100, discount: face - price };
      const L = [['Discount yield', 'bdy'], ['Money market', 'mmy'], ['Bond-equivalent', 'bey'], ['Effective annual', 'eay']];
      return {
        main: price, kicker: 'Price', hero: rs(price, 4), sub: `Face ${rs(face, 2)} · ${fmt(days)} days · from the ${MM[k]}`,
        tiles: [['Discount (face − price)', rs(vals.discount, 4)], ['Holding period yield', pc(vals.hpy, 4)], ...L.map(([l, kk]) => [l, pc(vals[kk], 4)])],
        ring: null,
        chart: { type: 'bars', labels: L.map((x) => x[0]), series: [{ name: 'Yield', values: L.map((x) => vals[x[1]]), c: 1 }], unit: 'pct', aria: 'The same bill quoted four ways' },
        table: null,
        say: `Paying ${rs(price, 2)} for ${rs(face, 2)} in ${fmt(days)} days earns ${pc(vals.hpy, 2)}, which is ${pc(vals.eay, 2)} a year compounded.`,
        keep: `${fmt(days)}d bill @ ${fmt(price, 2)} → ${pc(vals.eay)}`, vals,
      };
    },
  });

  // ================================================================ flat rate
  REG({
    key: 'flat_rate', name: 'Flat vs reducing rate', hint: 'Real rate of a flat loan',
    words: 'flat interest rate reducing balance consumer loan two wheeler gold loan nbfc true rate',
    ranges: { principal: [10000, 5000000, 5000], rate: [1, 30, 0.25], months: [3, 120, 1] },
    compute(v) {
      const mode = v.mode, p = above(req(v, 'principal', 'Loan amount'), 0, 'Loan amount'), months = whole(req(v, 'months', 'Months'), 1, 1200, 'Months'), rate = above(req(v, 'rate', 'the rate'), -100, 'Rate') / 100;
      let monthly, payment, interest, main, other;
      if (mode === 'flat') {
        interest = p * rate * months / 12; payment = (p + interest) / months;
        monthly = solve((i) => emi(p, i, months) - payment, -0.99, 1, rate / 12 * 2, 'the reducing rate');
        main = monthly * 12 * 100; other = rate * 100;
      } else { payment = emi(p, rate / 12, months); interest = payment * months - p; main = interest / p * 12 / months * 100; other = rate * 100; monthly = rate / 12; }
      const ear = (Math.pow(1 + monthly, 12) - 1) * 100, flat = mode === 'flat' ? other : main, red = mode === 'flat' ? main : other;
      const idx = sample(months, 48), rows = schedule(p, monthly, payment);
      const balAt = (m) => (m === 0 ? p : Math.max(rows[Math.min(m, rows.length) - 1].closing, 0));
      return {
        main, kicker: mode === 'flat' ? 'Real (reducing-balance) rate' : 'Same as a flat rate of', hero: pc(main, 4),
        sub: `${short(p)} for ${plural(months, 'month')} · ${mode === 'flat' ? 'flat' : 'reducing'} ${pc(rate * 100)}`,
        tiles: [['EMI', rs(payment, 2)], ['Total interest', rs(interest, 2)], ['Total paid', rs(payment * months, 2)], ['Effective annual rate', pc(ear, 4)]],
        ring: { label: 'Interest share', parts: [{ name: 'Loan', value: p, c: 1 }, { name: 'Interest', value: interest, c: 2 }] },
        chart: { type: 'line', labels: idx.map((m) => String(m)), tips: idx.map((m) => `After month ${m}`), series: [{ name: 'What you really owe', values: idx.map(balAt), c: 1 }, { name: 'What the flat rate charges on', values: idx.map(() => p), c: 2, dash: true }], unit: 'money', aria: 'Balance you owe against the amount a flat rate charges interest on' },
        table: null,
        say: `A flat ${pc(flat)} charges interest on the full loan every month, so it costs the same as ${pc(red)} on a reducing balance.`,
        keep: `Flat ${pc(flat)} = reducing ${pc(red)}`,
        vals: Object.assign({ emi: payment, interest, total: payment * months, ear }, mode === 'flat' ? { flat: other } : { reducing: other }),
      };
    },
  });

  // ================================================================ doubling
  REG({
    key: 'doubling', name: 'Doubling time', hint: 'Rule of 72 and exact',
    words: 'rule of 72 double money triple how long to double years to grow',
    ranges: { rate: [1, 30, 0.5], years: [1, 30, 0.5], multiple: [1.5, 10, 0.5] },
    compute(v) {
      const mult = v.multiple === null ? 2 : above(v.multiple, 1, 'Multiple'), vals = {};
      let years, rate, main, R;
      if (v.mode === 'time') {
        rate = above(req(v, 'rate', 'the return'), 0, 'Annual return') / 100; years = Math.log(mult) / Math.log(1 + rate); main = years;
        if (mult === 2) { const pct = rate * 100; vals.rule72 = 72 / pct; vals.rule69 = 69.3 / pct; vals.rule69_adj = 69 / pct + 0.35; }
        vals.months = years * 12;
        R = { kicker: `Years to grow ${fmt(mult, 2)} times`, hero: fmt(years, 2) + ' years', sub: `At ${pc(rate * 100)} a year`, say: `At ${pc(rate * 100)} a year, money grows ${fmt(mult, 2)} times in ${ym(years * 12)}.` };
      } else {
        years = above(req(v, 'years', 'Years'), 0, 'Years'); rate = Math.pow(mult, 1 / years) - 1; main = rate * 100;
        if (mult === 2) vals.rule72 = 72 / years;
        R = { kicker: `Return needed to grow ${fmt(mult, 2)} times`, hero: pc(main, 4), sub: `In ${fmt(years, 2)} years`, say: `To grow ${fmt(mult, 2)} times in ${fmt(years, 2)} years you need ${pc(main)} a year.` };
      }
      const tiles = [];
      if (vals.rule72 !== undefined) tiles.push(['Rule of 72', v.mode === 'time' ? fmt(vals.rule72, 2) + ' years' : pc(vals.rule72)]);
      if (vals.rule69 !== undefined) tiles.push(['Rule of 69.3', fmt(vals.rule69, 2) + ' years'], ['Rule of 69 + 0.35', fmt(vals.rule69_adj, 2) + ' years']);
      if (vals.months !== undefined) tiles.push(['In months', fmt(vals.months, 1)]);
      tiles.push(['Return a year', pc(rate * 100)]);
      const top = years * 1.25, xs = []; for (let k = 0; k <= 40; k++) xs.push(top * k / 40);
      return Object.assign(R, {
        main, tiles, ring: null, table: null,
        chart: { type: 'xy', xs, xunit: 'num', series: [{ name: 'Growth of ₹1', values: xs.map((x) => Math.pow(1 + rate, x)), c: 1 }], unit: 'num', hline: [{ y: mult, label: `${fmt(mult, 2)}×` }], dots: [{ at: years, y: mult, label: `${fmt(mult, 2)}× after ${fmt(years, 2)} years` }], aria: 'Growth of one rupee over the years' },
        keep: v.mode === 'time' ? `${fmt(mult, 1)}× @ ${pc(rate * 100)} = ${fmt(years, 1)}y` : `${fmt(mult, 1)}× in ${fmt(years, 1)}y = ${pc(main)}`, vals,
      });
    },
  });

  // ================================================================ loan
  REG({
    key: 'loan', name: 'Loan EMI', hint: 'EMI, rate or tenure',
    words: 'home loan car loan personal loan emi installment amortisation outstanding balance tenure',
    ranges: { principal: [100000, 20000000, 50000], rate: [1, 20, 0.05], months: [6, 360, 1], emi: [1000, 500000, 100], from_month: [1, 360, 1], to_month: [1, 360, 1] },
    compute(v) {
      const find = v.solve, p = above(req(v, 'principal', 'Loan amount'), 0, 'Loan amount'), start = v.start ? checkDate(v.start, 'First EMI on') : null;
      let annual, months, pay, main, exactN = null;
      if (find === 'emi') { annual = above(req(v, 'rate', 'the rate'), -1, 'Rate') / 100; months = whole(req(v, 'months', 'Tenure'), 1, 1200, 'Tenure (months)'); pay = emi(p, annual / 12, months); main = pay; }
      else if (find === 'rate') {
        months = whole(req(v, 'months', 'Tenure'), 1, 1200, 'Tenure (months)'); pay = above(req(v, 'emi', 'EMI'), 0, 'EMI');
        if (pay * months < p) throw new Error('These EMIs add up to less than the loan, so the rate would be negative.');
        annual = solve((q) => emi(p, q, months) - pay, -0.5, 1, 0.008, 'the rate') * 12; main = annual * 100;
      } else {
        annual = above(req(v, 'rate', 'the rate'), -1, 'Rate') / 100; pay = above(req(v, 'emi', 'EMI'), 0, 'EMI'); const i = annual / 12;
        if (i > 0 && pay <= p * i) throw new Error('The EMI does not cover the first month\'s interest, so the loan never ends.');
        exactN = i === 0 ? p / pay : -Math.log(1 - p * i / pay) / Math.log(1 + i); months = Math.ceil(exactN - 1e-9); main = exactN;
      }
      const i = annual / 12, rows = schedule(p, i, pay), total = M.sum(rows.map((m) => m.payment)), ear = (Math.pow(1 + i, 12) - 1) * 100;
      const vals = { interest: total - p, total, ratio: (total - p) / p * 100, ear };
      if (find !== 'emi') vals.emi = pay;
      if (find === 'months') vals.tenure = monthsLabel(months);
      const tiles = [['Total interest', rs(total - p)], ['Total paid', rs(total)], ['Interest as share of loan', pc(vals.ratio)], ['Effective annual rate', pc(ear)]];
      const last = rows[rows.length - 1];
      if (last && last.payment < pay - 0.005) { vals.last = last.payment; tiles.push(['Last payment (smaller)', rs(last.payment, 2)]); }
      if (v.from_month !== null && v.to_month !== null) {
        const a = v.from_month, b = v.to_month;
        if (!(a >= 1 && a <= b && b <= rows.length && a === Math.round(a) && b === Math.round(b))) throw new Error(`Choose months from 1 to ${rows.length}, the first not after the second.`);
        const part = rows.slice(a - 1, b);
        vals.cum_int = M.sum(part.map((m) => m.interest)); vals.cum_prin = M.sum(part.map((m) => m.principal)); vals.bal_after = Math.max(part[part.length - 1].closing, 0);
        tiles.push([`Interest, months ${a}–${b}`, rs(vals.cum_int)], [`Principal, months ${a}–${b}`, rs(vals.cum_prin)], [`Balance after month ${b}`, rs(vals.bal_after)]);
      }
      const yrs = byYear(rows, start);
      const H = { emi: ['Your monthly EMI', rs(pay, 2)], rate: ['Interest rate (annual)', pc(main, 4)], months: ['Months to repay', fmt(exactN, 2) + ' months'] }[find];
      const lastDate = start ? ' · last EMI ' + dshow(addMonths(start, rows.length - 1)) : '';
      return {
        main, kicker: H[0], hero: H[1],
        sub: `${short(p)} at ${pc(annual * 100)} for ${ym(months)} · ${plural(rows.length, 'payment')} of ${rs(pay)}${lastDate}`,
        tiles, ring: { label: 'Interest share', parts: [{ name: 'Principal', value: p, c: 1 }, { name: 'Interest', value: total - p, c: 2 }] },
        chart: loanChart(yrs, start), table: yearTable(yrs, start),
        say: find === 'emi' ? `You pay ${rs(pay)} a month; over ${ym(months)} the interest adds up to ${short(total - p)}, ${pc(vals.ratio, 0)} of the loan.` : find === 'rate' ? `An EMI of ${rs(pay)} for ${plural(months, 'month')} on ${short(p)} means ${pc(main)} a year.` : `An EMI of ${rs(pay)} clears ${short(p)} in ${ym(months)}.`,
        keep: find === 'emi' ? `EMI ${short(p)} @ ${pc(annual * 100)} · ${fmt(months / 12, 1)}y` : find === 'rate' ? `Rate ${pc(main)} on ${short(p)}` : `${ym(months)} to repay ${short(p)}`,
        vals,
      };
    },
  });

  // ================================================================ prepayment
  REG({
    key: 'prepayment', name: 'Loan prepayment', hint: 'Interest saved by prepaying',
    words: 'part payment foreclosure prepay home loan reduce tenure reduce emi lump sum extra emi',
    ranges: { principal: [100000, 20000000, 50000], rate: [1, 20, 0.05], months: [6, 360, 1], lump: [0, 5000000, 10000], lump_month: [1, 360, 1], extra: [0, 100000, 500] },
    compute(v) {
      const p = above(req(v, 'principal', 'Loan amount'), 0, 'Loan amount'), annual = above(req(v, 'rate', 'the rate'), 0, 'Rate') / 100, months = whole(req(v, 'months', 'Months left'), 1, 1200, 'Months left'), i = annual / 12;
      const lump = v.lump === null ? 0 : v.lump, at = v.lump_month === null ? 12 : whole(v.lump_month, 1, 1200, 'Month of the lump sum'), extra = v.extra === null ? 0 : v.extra, mode = v.mode;
      if (lump < 0 || extra < 0) throw new Error('Prepayments cannot be negative.');
      const pay = emi(p, i, months), base = schedule(p, i, pay), baseInt = M.sum(base.map((m) => m.interest));
      let rows, newEmi = pay;
      if (mode === 'tenure') rows = schedule(p, i, pay, { extra, lump: lump ? { [at]: lump } : {} });
      else {
        const first = schedule(p, i, pay, { extra, limit: at });
        const bal = first.length ? first[first.length - 1].closing - lump : p, left = months - first.length;
        if (bal <= 0 || left <= 0) rows = first;
        else { newEmi = emi(bal, i, left); rows = first.concat(schedule(bal, i, newEmi, { extra }).map((m) => ({ ...m, n: m.n + first.length }))); }
      }
      const newInt = M.sum(rows.map((m) => m.interest)), saved = baseInt - newInt, paidExtra = lump + extra * rows.length;
      const vals = { emi: pay, months_now: base.length, months_new: rows.length, sooner: monthsLabel(base.length - rows.length), int_now: baseInt, int_new: newInt };
      if (mode === 'emi') vals.new_emi = newEmi;
      if (paidExtra) vals.per_rupee = saved / paidExtra;
      const balOf = (rr, m) => (m === 0 ? p : m > rr.length ? 0 : Math.max(rr[m - 1].closing, 0));
      const step = Math.max(1, Math.ceil(base.length / 50)), ms = new Set([rows.length, base.length]);
      for (let m = 0; m <= base.length; m += step) ms.add(m);
      const mm = [...ms].sort((a, b) => a - b);
      const what = [lump ? `${short(lump)} in month ${at}` : '', extra ? `${rs(extra)} extra a month` : ''].filter(Boolean).join(' + ') || 'no prepayment';
      const tiles = [['EMI now', rs(pay, 2)]];
      if (mode === 'emi') tiles.push([`EMI after month ${at}`, rs(newEmi, 2)]);
      tiles.push(['Months', `${fmt(base.length)} → ${fmt(rows.length)}`], ['Paid off sooner by', vals.sooner], ['Interest', `${short(baseInt)} → ${short(newInt)}`]);
      if (paidExtra) tiles.push(['Saved per ₹1 prepaid', rs(vals.per_rupee, 2)]);
      const yrs = byYear(rows, null);
      return {
        main: saved, kicker: 'Interest you save', hero: rs(saved, 2),
        sub: `${short(p)} at ${pc(annual * 100)} for ${ym(months)} · ${what} · ${mode === 'tenure' ? 'shorter loan' : 'lower EMI'}`,
        tiles, ring: { label: 'Interest saved', parts: [{ name: 'Still paid', value: newInt, c: 1 }, { name: 'Saved', value: Math.max(saved, 0), c: 2 }] },
        chart: {
          type: 'xy', xs: mm.map((m) => m / 12), xunit: 'num',
          series: [{ name: 'Without prepayment', values: mm.map((m) => balOf(base, m)), c: 2 }, { name: 'With prepayment', values: mm.map((m) => balOf(rows, m)), c: 1 }],
          unit: 'money', marks: lump && at <= rows.length ? [{ at: at / 12, label: `Lump sum ${short(lump)}` }] : [],
          shade: rows.length < base.length ? { from: rows.length / 12, to: base.length / 12, label: `${vals.sooner} saved` } : undefined,
          aria: 'Loan balance by year with and without the prepayment',
        },
        table: yearTable(yrs, null),
        say: mode === 'tenure' ? `Prepaying ${what} saves ${short(saved)} of interest and ends the loan ${vals.sooner} sooner.` : `Prepaying ${what} cuts the EMI to ${rs(newEmi)} and saves ${short(saved)} of interest.`,
        keep: `Prepay ${what} → save ${short(saved)}`, vals,
      };
    },
  });

  // ================================================================ loan cost
  const aprOf = (net, pay, months) => solve((q) => emi(net, q, months) - pay, -0.5, 1, 0.01, 'the APR');
  REG({
    key: 'loan_cost', name: 'True cost of a loan', hint: 'APR with fees and charges',
    words: 'apr processing fee hidden charges insurance true interest rate effective cost personal loan',
    ranges: { principal: [50000, 20000000, 10000], rate: [1, 30, 0.05], months: [6, 360, 1], fee_pct: [0, 5, 0.05], gst: [0, 28, 1], charges: [0, 100000, 500], financed: [0, 500000, 1000] },
    compute(v) {
      const p = above(req(v, 'principal', 'Loan amount'), 0, 'Loan amount'), annual = above(req(v, 'rate', 'the rate'), -100, 'Rate') / 100, months = whole(req(v, 'months', 'Tenure'), 1, 1200, 'Tenure (months)');
      const feePct = (v.fee_pct === null ? 0 : v.fee_pct) / 100, gst = (v.gst === null ? 18 : v.gst) / 100, fixed = v.charges || 0, financed = v.financed || 0;
      if (fixed < 0 || financed < 0) throw new Error('Charges cannot be negative.');
      const fee = p * feePct * (1 + gst), pay = emi(p + financed, annual / 12, months), net = p - fee - fixed;
      if (net <= 0) throw new Error('The fees take the whole loan.');
      const i = aprOf(net, pay, months), apr = i * 12 * 100;
      const vals = { ear: (Math.pow(1 + i, 12) - 1) * 100, quoted: annual * 100, emi: pay, fees: fee + fixed, received: net, total: pay * months, cost: pay * months - net };
      return {
        main: apr, kicker: 'True rate you pay (APR)', hero: pc(apr, 4), sub: `Quoted ${pc(annual * 100)} on ${short(p)} for ${plural(months, 'month')} · fees ${rs(fee + fixed)}`,
        tiles: [['EMI', rs(pay, 2)], ['Money you actually get', rs(net)], ['Fees and charges', rs(fee + fixed)], ['Cost of borrowing', rs(vals.cost)], ['Effective annual rate', pc(vals.ear)]],
        ring: { label: 'Where your EMIs go', parts: [{ name: 'Money received', value: net, c: 1 }, { name: 'Interest + fees', value: vals.cost, c: 2 }] },
        chart: { type: 'bars', labels: ['Quoted rate', 'True rate (APR)', 'Effective annual'], series: [{ name: 'Rate', values: [annual * 100, apr, vals.ear], c: 1 }], unit: 'pct', aria: 'Quoted rate against the true rate' },
        table: null,
        say: `Fees cut what you get to ${short(net)}, so the ${pc(annual * 100)} loan really costs ${pc(apr)} a year.`,
        keep: `${short(p)} @ ${pc(annual * 100)} → APR ${pc(apr)}`, vals,
      };
    },
  });

  // ================================================================ loan compare
  REG({
    key: 'loan_compare', name: 'Compare loan offers', hint: 'Cheapest lender by true rate',
    words: 'compare banks lenders offers home loan quotes which loan is cheaper fees emi',
    ranges: {},
    compute(v) {
      const offers = v.offers || [];
      if (!offers.length) throw new Error('Offers: enter at least 1 row.');
      const out = offers.map((o, k) => {
        ['name', 'amount', 'rate', 'months'].forEach((c) => { if (o[c] === null || o[c] === '') throw new Error(`Row ${k + 1}: enter the ${c === 'name' ? 'lender' : c}.`); });
        if (o.months !== Math.round(o.months) || o.months < 1 || o.months > 1200) throw new Error(`${o.name}: months must be a whole number up to 1,200.`);
        const pay = emi(o.amount, o.rate / 100 / 12, o.months), fees = o.fees || 0, apr = aprOf(o.amount - fees, pay, o.months) * 12 * 100;
        return { name: o.name, pay, interest: pay * o.months - o.amount, fees, apr, o };
      });
      const best = out.reduce((b, x) => (x.apr < b.apr ? x : b), out[0]);
      const worst = out.reduce((b, x) => (x.apr > b.apr ? x : b), out[0]);
      return {
        main: best.name, kicker: 'Cheapest offer', hero: best.name,
        sub: `${rs(best.pay)} EMI · true rate ${pc(best.apr)} · ${plural(out.length, 'offer')} compared`,
        tiles: [['Its true rate (APR)', pc(best.apr, 4)], ['Its EMI', rs(best.pay)], ['Its interest + fees', rs(best.interest + best.fees)], ...(out.length > 1 ? [['Vs costliest offer', `${pc(worst.apr - best.apr)} lower`]] : [])],
        ring: null,
        chart: { type: 'bars', labels: out.map((x) => x.name), series: [{ name: 'True rate (APR)', values: out.map((x) => x.apr), c: 1 }], unit: 'pct', aria: 'True rate of each offer' },
        table: { title: 'Offers side by side', head: ['Lender', 'EMI', 'Total interest', 'Fees', 'Interest + fees', 'True rate'], rows: out.map((x) => [x.name, rs(x.pay), rs(x.interest), rs(x.fees), rs(x.interest + x.fees), pc(x.apr)]) },
        say: `${best.name} is cheapest once fees are counted: its true rate is ${pc(best.apr)}.`,
        keep: `Best: ${best.name} @ ${pc(best.apr)}`, vals: { best_apr: best.apr },
      };
    },
  });

  // ================================================================ balance transfer
  REG({
    key: 'balance_transfer', name: 'Loan balance transfer', hint: 'Savings from refinancing',
    words: 'refinance switch bank lower rate home loan transfer takeover break even',
    ranges: { balance: [100000, 20000000, 50000], months: [6, 360, 1], old_rate: [1, 20, 0.05], new_rate: [1, 20, 0.05], cost: [0, 200000, 1000] },
    compute(v) {
      const bal = above(req(v, 'balance', 'Balance'), 0, 'Balance'), months = whole(req(v, 'months', 'Months left'), 1, 1200, 'Months left');
      const old = above(req(v, 'old_rate', 'the rate now'), -100, 'Rate now') / 100, nw = above(req(v, 'new_rate', 'the new rate'), -100, 'New rate') / 100, cost = v.cost || 0;
      const eo = emi(bal, old / 12, months), en = emi(bal, nw / 12, months), io = eo * months - bal, inn = en * months - bal, saving = io - inn - cost;
      const vals = { emi_old: eo, emi_new: en, monthly: eo - en, int_saved: io - inn };
      if (eo > en) vals.breakeven = cost / (eo - en);
      const idx = sample(months, 48);
      return {
        main: saving, kicker: saving >= 0 ? 'You save overall' : 'You lose overall', hero: rs(saving, 2),
        sub: `${short(bal)} for ${ym(months)} · ${pc(old * 100)} → ${pc(nw * 100)} · switching costs ${rs(cost)}`,
        tiles: [['EMI now', rs(eo, 2)], ['EMI after the transfer', rs(en, 2)], ['Saved each month', rs(eo - en, 2)], ['Interest saved', rs(io - inn)], ['Cost recovered in', vals.breakeven !== undefined ? fmt(vals.breakeven, 1) + ' months' : 'never']],
        ring: null,
        chart: { type: 'xy', xs: idx, xunit: 'num', series: [{ name: 'Net saving so far', values: idx.map((m) => (eo - en) * m - cost), c: 1 }], unit: 'money', hline: [{ y: 0, label: 'Break-even' }], dots: vals.breakeven !== undefined && vals.breakeven <= months ? [{ at: vals.breakeven, y: 0, label: `Cost recovered · month ${fmt(Math.ceil(vals.breakeven))}` }] : [], aria: 'Saving after the switching cost, month by month' },
        table: null,
        say: vals.breakeven !== undefined ? `The lower EMI saves ${rs(eo - en)} a month, so the ${rs(cost)} cost is back in ${fmt(vals.breakeven, 1)} months.` : 'The new rate is not lower, so the transfer does not pay for itself.',
        keep: `Transfer ${pc(old * 100)}→${pc(nw * 100)}: ${short(saving)}`, vals,
      };
    },
  });

  // ================================================================ cash flows
  function payback(amounts, rate) {
    let cum = 0;
    for (let t = 0; t < amounts.length; t++) {
      const pv = rate === null ? amounts[t] : amounts[t] / Math.pow(1 + rate, t), before = cum; cum += pv;
      if (t > 0 && before < 0 && 0 <= cum) return t - 1 + (pv ? -before / pv : 0);
    }
    return null;
  }
  REG({
    key: 'cash_flows', name: 'NPV and IRR', hint: 'Cash flows: NPV, IRR, payback',
    words: 'npv irr mirr payback project investment business returns discounted cash flow profitability',
    ranges: { rate: [0, 30, 0.25], finance_rate: [0, 30, 0.25], reinvest_rate: [0, 30, 0.25] },
    compute(v) {
      const flows = v.flows || [];
      if (flows.length < 2) throw new Error('Enter CF0 and at least one later cash flow.');
      flows.forEach((f, k) => { if (f.count !== Math.round(f.count) || f.count < 1 || f.count > 9999 || (k === 0 && f.count !== 1)) throw new Error(`CF${k}: the count must be a whole number from 1 to 9,999 (CF0 once).`); });
      const rate = above(req(v, 'rate', 'the discount rate'), -100, 'Discount rate') / 100, perYear = +v.per_year;
      const finance = v.finance_rate === null ? rate : v.finance_rate / 100, reinvest = v.reinvest_rate === null ? rate : v.reinvest_rate / 100;
      const nTot = M.sum(flows.map((f) => f.count)), periods = nTot - 1;
      const amounts = []; if (nTot <= 120000) flows.forEach((f) => { for (let c = 0; c < f.count; c++) amounts.push(f.amount); });
      const nv = npv(rate, flows), changes = signChanges(flows.map((f) => f.amount)), roots = irrRoots((q) => npv(q, flows), changes);
      const vals = { nfv: nv * Math.pow(1 + rate, periods) }, tiles = [];
      if (roots.length) {
        vals.irr = roots[0] * 100; tiles.push(['IRR per period', pc(vals.irr)]);
        if (perYear !== 1) { vals.irr_annual = (Math.pow(1 + roots[0], perYear) - 1) * 100; vals.irr_nominal = roots[0] * perYear * 100; tiles.push(['IRR a year (effective)', pc(vals.irr_annual)]); }
      } else { vals.irr = 'none'; tiles.push(['IRR', 'none']); }
      const cf0 = flows[0].amount;
      if (cf0 < 0) { vals.pi = (nv - cf0) / -cf0; tiles.push(['Profitability index', fmt(vals.pi, 4)]); }
      if (periods > 0 && rate !== 0) vals.eaa = nv * rate / (1 - Math.pow(1 + rate, -periods));
      if (periods > 0) {
        const neg = flows.map((f) => ({ amount: f.amount < 0 ? f.amount : 0, count: f.count })), pos = flows.map((f) => ({ amount: f.amount > 0 ? f.amount : 0, count: f.count }));
        const pvNeg = npv(finance, neg), fvPos = npv(reinvest, pos) * Math.pow(1 + reinvest, periods);
        if (pvNeg < 0 && fvPos > 0) { vals.mirr = (Math.pow(fvPos / -pvNeg, 1 / periods) - 1) * 100; tiles.push(['MIRR', pc(vals.mirr)]); }
      }
      if (amounts.length) {
        const pb = payback(amounts, null), dpb = payback(amounts, rate);
        vals.payback = pb === null ? 'never' : pb; vals.discounted_payback = dpb === null ? 'never' : dpb;
        tiles.push(['Payback', pb === null ? 'never' : fmt(pb, 2) + ' periods'], ['Discounted payback', dpb === null ? 'never' : fmt(dpb, 2) + ' periods']);
      }
      vals.inflows = M.sum(flows.filter((f) => f.amount > 0).map((f) => f.amount * f.count));
      vals.outflows = M.sum(flows.filter((f) => f.amount < 0).map((f) => f.amount * f.count));
      if (vals.eaa !== undefined) tiles.push(['Equal yearly equivalent', rs(vals.eaa)]);
      tiles.push(['Value at the end (NFV)', rs(vals.nfv)]);
      const pr = profile((q) => npv(q, flows), rate, roots, 'NPV');
      const dots = [{ at: rate * 100, y: nv, label: `NPV at ${pc(rate * 100)} · ${short(nv)}` }];
      if (roots.length && roots[0] * 100 >= 0 && roots[0] <= pr.top) dots.push({ at: roots[0] * 100, y: 0, label: `IRR ${pc(roots[0] * 100)}` });
      let cum = 0, cumPv = 0;
      const rows = amounts.slice(0, 60).map((a, t) => { const pv = a / Math.pow(1 + rate, t); cum += a; cumPv += pv; return [String(t), rs(a), rs(pv), rs(cum), rs(cumPv)]; });
      return {
        main: nv, kicker: `Net present value at ${pc(rate * 100)}`, hero: rs(nv, 2),
        sub: `${plural(nTot, 'cash flow')} · ${rs(vals.outflows)} out, ${rs(vals.inflows)} in`,
        tiles: tiles.slice(0, 6), ring: null,
        chart: { type: 'xy', xs: pr.xs, xunit: 'pct', series: [{ name: 'NPV', values: pr.ys, c: 1 }], unit: 'money', hline: [{ y: 0, label: 'NPV = 0' }], dots, aria: 'NPV at each discount rate' },
        table: rows.length ? { title: 'Each period', head: ['Period', 'Cash flow', 'Present value', 'Cumulative', 'Cumulative PV'], rows } : null,
        say: nv >= 0 ? `At ${pc(rate * 100)} the flows are worth ${short(nv)} more than they cost${roots.length ? `; they return ${pc(roots[0] * 100)} a period` : ''}.` : `At ${pc(rate * 100)} the flows fall ${short(-nv)} short${roots.length ? `; they return only ${pc(roots[0] * 100)} a period` : ''}.`,
        keep: `NPV ${short(nv)} @ ${pc(rate * 100)}${roots.length ? ' · IRR ' + pc(roots[0] * 100) : ''}`, vals,
      };
    },
  });

  // ================================================================ dated flows
  REG({
    key: 'dated_flows', name: 'XIRR on dated flows', hint: 'Return on SIPs, irregular flows',
    words: 'xirr xnpv sip return mutual fund irregular investments property annualised return dates',
    ranges: { rate: [0, 30, 0.25] },
    compute(v) {
      const flows = v.flows || [];
      if (flows.length < 2) throw new Error('Enter at least two dated cash flows.');
      flows.forEach((f, k) => checkDate(f.date, `Row ${k + 1}`));
      const rate = above(req(v, 'rate', 'the rate'), -100, 'Rate') / 100, xv = xnpv(rate, flows);
      const roots = irrRoots((q) => xnpv(q, flows), signChanges(flows.map((f) => f.amount)));
      const inflow = M.sum(flows.filter((f) => f.amount > 0).map((f) => f.amount)), outflow = M.sum(flows.filter((f) => f.amount < 0).map((f) => f.amount));
      const days = dnum(flows[flows.length - 1].date) - dnum(flows[0].date);
      const vals = { xirr: roots.length ? roots[0] * 100 : 'none', inflows: inflow, outflows: outflow, net: inflow + outflow, days };
      if (outflow < 0 && days > 0) vals.absolute = (inflow + outflow) / -outflow * 100;
      const pr = profile((q) => xnpv(q, flows), rate, roots);
      const dots = [{ at: rate * 100, y: xv, label: `XNPV at ${pc(rate * 100)} · ${short(xv)}` }];
      if (roots.length && roots[0] >= 0 && roots[0] <= pr.top) dots.push({ at: roots[0] * 100, y: 0, label: `XIRR ${pc(roots[0] * 100)}` });
      const d0 = dnum(flows[0].date);
      return {
        main: xv, kicker: `Value today at ${pc(rate * 100)} (XNPV)`, hero: rs(xv, 2),
        sub: `${plural(flows.length, 'cash flow')} over ${plural(days, 'day')} · XIRR ${roots.length ? pc(roots[0] * 100) : 'none'}`,
        tiles: [['XIRR (a year)', roots.length ? pc(roots[0] * 100) : 'none'], ['Total paid', rs(outflow)], ['Total received', rs(inflow)], ['Net gain', rs(inflow + outflow)], ...(vals.absolute !== undefined ? [['Absolute return', pc(vals.absolute)]] : [])],
        ring: null,
        chart: { type: 'xy', xs: pr.xs, xunit: 'pct', series: [{ name: 'XNPV', values: pr.ys, c: 1 }], unit: 'money', hline: [{ y: 0, label: 'XNPV = 0' }], dots, aria: 'XNPV at each discount rate' },
        table: { title: 'Each cash flow', head: ['Date', 'Amount', 'Years from the first', 'Present value'], rows: flows.slice(0, 120).map((f) => { const t = (dnum(f.date) - d0) / 365; return [dshow(f.date), rs(f.amount), fmt(t, 4), rs(f.amount / Math.pow(1 + rate, t))]; }) },
        say: roots.length ? `Your money earned ${pc(roots[0] * 100)} a year, counting when each amount went in and came out.` : 'No rate makes XNPV zero: check that money paid is negative and money received is positive.',
        keep: `XIRR ${roots.length ? pc(roots[0] * 100) : 'none'} · ${plural(flows.length, 'flow')}`, vals,
      };
    },
  });

  // ================================================================ dates
  const lastFeb = (y, m, d) => m === 2 && d === dim(y, 2);
  function d360us(a, b) {
    const [y1, m1, a1] = ymd(a), [y2, m2, b2] = ymd(b); let d1 = a1, d2 = b2;
    if (lastFeb(y1, m1, a1) && lastFeb(y2, m2, b2)) d2 = 30;
    if (lastFeb(y1, m1, a1)) d1 = 30;
    if (d2 === 31 && d1 >= 30) d2 = 30;
    if (d1 === 31) d1 = 30;
    return (y2 - y1) * 360 + (m2 - m1) * 30 + (d2 - d1);
  }
  const d360e = (a, b) => { const [y1, m1, d1] = ymd(a), [y2, m2, d2] = ymd(b); return (y2 - y1) * 360 + (m2 - m1) * 30 + (Math.min(d2, 30) - Math.min(d1, 30)); };
  REG({
    key: 'dates', name: 'Days between dates', hint: 'Count days or add months',
    words: 'date difference day count maturity date due date add days 30/360 calendar age',
    ranges: { months: [-120, 120, 1], days: [-365, 365, 1] },
    compute(v) {
      if (!v.start) throw new Error('Enter Start date.');
      const start = checkDate(v.start, 'Start date');
      if (v.mode === 'between') {
        if (!v.end) throw new Error('Enter End date.');
        const end = checkDate(v.end, 'End date'), days = dnum(end) - dnum(start);
        const [lo, hi] = start <= end ? [start, end] : [end, start], [ly, lm, ld] = ymd(lo), [hy, hm, hd] = ymd(hi);
        let months = (hy - ly) * 12 + hm - lm;
        if (hd < ld && addMonths(lo, months) > hi) months -= 1;
        const rest = dnum(hi) - dnum(addMonths(lo, months)), y = Math.floor(months / 12), m = months % 12;
        const vals = { ymd: `${y} years, ${m} months, ${rest} days`, weeks: days / 7, years365: days / 365, d360: d360us(start, end), d360e: d360e(start, end), start_day: weekday(start), end_day: weekday(end) };
        return {
          main: days, kicker: 'Days between', hero: plural(days, 'day'), sub: `${dshow(start)} (${vals.start_day}) to ${dshow(end)} (${vals.end_day})`,
          tiles: [['Years, months, days', vals.ymd], ['Weeks', fmt(vals.weeks, 2)], ['Years (Actual/365)', fmt(vals.years365, 4)], ['Days on 30/360 (US)', fmt(vals.d360)], ['Days on 30E/360', fmt(vals.d360e)]],
          ring: null, chart: null, table: null,
          say: `From ${dshow(start)} to ${dshow(end)} is ${plural(days, 'day')}, or ${vals.ymd}.`,
          keep: `${dshow(start)} → ${dshow(end)} = ${fmt(days)}d`, vals,
        };
      }
      const days = v.days === null ? 0 : whole(v.days, -3650000, 3650000, 'Days to add'), months = v.months === null ? 0 : whole(v.months, -120000, 120000, 'Months to add');
      const out = dstr(dnum(addMonths(start, months)) + days);
      const vals = { weekday: weekday(out), actual: dnum(out) - dnum(start) };
      const what = [months ? plural(months, 'month') : '', days ? plural(days, 'day') : ''].filter(Boolean).join(' and ') || 'nothing';
      return {
        main: out, kicker: 'The date is', hero: dshow(out), sub: `${dshow(start)} + ${what}`,
        tiles: [['Falls on', vals.weekday], ['Actual days from the start', fmt(vals.actual)]],
        ring: null, chart: null, table: null,
        say: `${what} after ${dshow(start)} is ${vals.weekday}, ${dshow(out)}.`,
        keep: `${dshow(start)} + ${what} = ${dshow(out)}`, vals,
      };
    },
  });

  // ================================================================ percent
  REG({
    key: 'percent', name: 'Percent and GST', hint: 'Change, share, markup, GST',
    words: 'percentage change increase decrease gst inclusive exclusive tax markup margin profit discount',
    ranges: { a: [0, 1000000, 1], b: [0, 1000000, 1] },
    compute(v) {
      const mode = v.mode, a = req(v, 'a', 'A'), b = req(v, 'b', 'B');
      if (mode === 'change') {
        if (a === 0) throw new Error('A cannot be zero for a percentage change.');
        const pct = (b - a) / Math.abs(a) * 100;
        return { main: pct, kicker: pct >= 0 ? 'Increase' : 'Decrease', hero: pc(pct), sub: `From ${fmt(a, 2)} to ${fmt(b, 2)}`, tiles: [['Difference (B − A)', fmt(b - a, 2)], ['B is this many times A', fmt(b / a, 4) + '×']], ring: null, chart: null, table: null, say: `Going from ${fmt(a, 2)} to ${fmt(b, 2)} is a ${pc(Math.abs(pct))} ${pct >= 0 ? 'rise' : 'fall'}.`, keep: `${fmt(a, 2)} → ${fmt(b, 2)} = ${pc(pct)}`, vals: { diff: b - a, times: b / a } };
      }
      if (mode === 'of') { const x = a * b / 100; return { main: x, kicker: `${fmt(a, 2)}% of ${fmt(b, 2)}`, hero: fmt(x, 2), sub: `${fmt(a, 2)} percent of ${fmt(b, 2)}`, tiles: [['What is left', fmt(b - x, 2)]], ring: null, chart: null, table: null, say: `${fmt(a, 2)}% of ${fmt(b, 2)} is ${fmt(x, 2)}.`, keep: `${fmt(a, 2)}% of ${fmt(b, 2)} = ${fmt(x, 2)}`, vals: {} }; }
      if (mode === 'share') {
        if (b === 0) throw new Error('B cannot be zero.');
        const pct = a / b * 100;
        return { main: pct, kicker: `${fmt(a, 2)} as a share of ${fmt(b, 2)}`, hero: pc(pct), sub: `${fmt(a, 2)} out of ${fmt(b, 2)}`, tiles: [['The rest', fmt(b - a, 2)]], ring: b > 0 && a >= 0 && a <= b ? { label: 'Share', parts: [{ name: 'A', value: a, c: 1 }, { name: 'Rest', value: b - a, c: 2 }] } : null, chart: null, table: null, say: `${fmt(a, 2)} is ${pc(pct)} of ${fmt(b, 2)}.`, keep: `${fmt(a, 2)} of ${fmt(b, 2)} = ${pc(pct)}`, vals: {} };
      }
      if (mode === 'markup') {
        if (a <= 0 || b === 0) throw new Error('Give a cost above zero and a price.');
        const vals = { markup: (b - a) / a * 100, margin: (b - a) / b * 100 };
        return { main: b - a, kicker: 'Profit (price − cost)', hero: rs(b - a, 2), sub: `Cost ${rs(a, 2)} · price ${rs(b, 2)}`, tiles: [['Markup on cost', pc(vals.markup)], ['Margin on price', pc(vals.margin)]], ring: b > a ? { label: 'Price split', parts: [{ name: 'Cost', value: a, c: 1 }, { name: 'Profit', value: b - a, c: 2 }] } : null, chart: null, table: null, say: `The same ${rs(b - a, 2)} profit is a ${pc(vals.markup)} markup on cost but a ${pc(vals.margin)} margin on price.`, keep: `Cost ${short(a)} price ${short(b)}: markup ${pc(vals.markup)}`, vals };
      }
      if (mode === 'add_tax') {
        const tax = a * b / 100, tot = a * (100 + b) / 100;
        return { main: tot, kicker: `Amount with ${fmt(b, 2)}% tax`, hero: rs(tot, 2), sub: `${rs(a, 2)} + ${fmt(b, 2)}% GST`, tiles: [['Tax', rs(tax, 2)], ...(b > 0 ? [['CGST + SGST (half each)', rs(tax / 2, 2) + ' each']] : [])], ring: tot > 0 && tax >= 0 ? { label: 'Tax share', parts: [{ name: 'Amount', value: a, c: 1 }, { name: 'Tax', value: tax, c: 2 }] } : null, chart: null, table: null, say: `${rs(a, 2)} plus ${fmt(b, 2)}% tax is ${rs(tot, 2)}; the tax is ${rs(tax, 2)}.`, keep: `${short(a)} + ${fmt(b, 2)}% = ${rs(tot, 2)}`, vals: { tax } };
      }
      if (b <= -100) throw new Error('The rate must be above −100%.');
      const base = a * 100 / (100 + b);
      return { main: base, kicker: 'Amount before tax', hero: rs(base, 2), sub: `${rs(a, 2)} includes ${fmt(b, 2)}% GST`, tiles: [['Tax included', rs(a - base, 2)], ...(b > 0 ? [['CGST + SGST (half each)', rs((a - base) / 2, 2) + ' each']] : [])], ring: base > 0 && a >= base ? { label: 'Tax share', parts: [{ name: 'Amount', value: base, c: 1 }, { name: 'Tax', value: a - base, c: 2 }] } : null, chart: null, table: null, say: `${rs(a, 2)} with ${fmt(b, 2)}% tax inside is ${rs(base, 2)} plus ${rs(a - base, 2)} tax.`, keep: `${short(a)} incl. ${fmt(b, 2)}% → ${rs(base, 2)}`, vals: { tax: a - base } };
    },
  });

  // ================================================================ depreciation
  const METH = { sln: 'straight line', wdv: 'written-down value', ddb: 'declining balance', syd: 'sum of years\' digits', units: 'units of production' };
  REG({
    key: 'depreciation', name: 'Depreciation schedule', hint: 'SLN, WDV, DDB, SYD, units',
    words: 'depreciation asset machine car computer book value written down companies act income tax wdv slm',
    ranges: { cost: [1000, 10000000, 1000], salvage: [0, 1000000, 500], life: [1, 40, 1], factor: [1, 3, 0.25], wdv_rate: [1, 60, 0.5], total_units: [1000, 1000000, 1000] },
    compute(v) {
      const cost = above(req(v, 'cost', 'Cost'), 0, 'Cost'), salvage = v.salvage === null ? 0 : v.salvage, method = v.method;
      if (salvage < 0) throw new Error('Salvage value cannot be less than 0.');
      if (salvage >= cost) throw new Error('The salvage value must be less than the cost.');
      let ch = [], note = '';
      if (method === 'units') {
        const rows = (v.units || []).filter((r) => r.u !== null); if (!rows.length) throw new Error('Units made each year: enter at least 1 row.');
        const total = above(req(v, 'total_units', 'the total units'), 0, 'Total units'), used = M.sum(rows.map((r) => r.u));
        if (used > total) throw new Error('The units used add up to more than the total the asset makes.');
        ch = rows.map((r) => (cost - salvage) * r.u / total);
      } else {
        const life = whole(req(v, 'life', 'Useful life'), 1, 100, 'Useful life');
        if (method === 'sln') ch = Array(life).fill((cost - salvage) / life);
        else if (method === 'syd') { const s = life * (life + 1) / 2; for (let k = 0; k < life; k++) ch.push((cost - salvage) * (life - k) / s); }
        else if (method === 'ddb') { const f = v.factor === null ? 2 : above(v.factor, 0, 'Factor'); let book = cost; for (let k = 0; k < life; k++) { const d = Math.min(book * f / life, Math.max(book - salvage, 0)); ch.push(d); book -= d; } }
        else {
          let rate;
          if (v.wdv_rate !== null) rate = v.wdv_rate / 100;
          else { if (salvage <= 0) throw new Error('Give a salvage value above zero, or the rate.'); rate = 1 - Math.pow(salvage / cost, 1 / life); note = `rate ${pc(rate * 100)} from the salvage value`; }
          let book = cost; for (let k = 0; k < life; k++) { const d = book * rate; ch.push(d); book -= d; }
        }
      }
      let book = cost, acc = 0; const bk = [], ac = [];
      ch.forEach((d) => { acc += d; book -= d; bk.push(book); ac.push(acc); });
      const labels = ch.map((_, k) => 'Y' + (k + 1));
      return {
        main: ch[0], kicker: 'Depreciation in year 1', hero: rs(ch[0], 2),
        sub: `${METH[method]} · cost ${short(cost)} · salvage ${short(salvage)} · ${plural(ch.length, 'year')}${note ? ' · ' + note : ''}`,
        tiles: [['Total depreciation', rs(acc, 2)], ['Book value at the end', rs(book, 2)], ['Last year', rs(ch[ch.length - 1], 2)]],
        ring: null,
        chart: { type: 'bars', labels, tips: labels.map((_, k) => `End of year ${k + 1}`), series: [{ name: 'Book value', values: bk, c: 1 }, { name: 'Depreciated so far', values: ac, c: 2 }], stacked: true, unit: 'money', hline: salvage > 0 ? [{ y: salvage, label: `Salvage ${short(salvage)}` }] : [], aria: 'Book value and depreciation so far, each year' },
        table: { title: 'Year by year', head: ['', 'Depreciation', 'Accumulated', 'Book value'], rows: ch.map((d, k) => ['Year ' + (k + 1), rs(d, 2), rs(ac[k], 2), rs(bk[k], 2)]) },
        say: `By the ${METH[method]} method the asset loses ${rs(ch[0])} in year 1 and is worth ${rs(book)} at the end.`,
        keep: `${METH[method]} ${short(cost)}: Y1 ${short(ch[0])}`, vals: { total: acc, book },
      };
    },
  });

  // ================================================================ hpr
  REG({
    key: 'hpr', name: 'Return and CAGR', hint: 'Total return, CAGR, real',
    words: 'cagr absolute return growth investment return annual return how much did i earn property gold shares',
    ranges: { begin: [1000, 10000000, 1000], end: [0, 50000000, 1000], income: [0, 5000000, 1000], years: [0.5, 40, 0.5], inflation: [0, 15, 0.1], tax: [0, 40, 0.5] },
    compute(v) {
      const begin = above(req(v, 'begin', 'Value at the start'), 0, 'Value at the start'), end = req(v, 'end', 'Value at the end'), income = v.income === null ? 0 : v.income;
      if (end < 0) throw new Error('Value at the end cannot be less than 0.');
      let years;
      if (v.period === 'dates') { const d = dnum(checkDate(v.finish, 'End date')) - dnum(checkDate(v.start, 'Start date')); if (d <= 0) throw new Error('The end date must be after the start date.'); years = d / 365; }
      else years = above(req(v, 'years', 'Years'), 0, 'Years');
      const hpr = (end + income - begin) / begin, cagr = annualise(1 + hpr, years);
      const vals = { gain: end + income - begin, cagr: cagr * 100, simple: hpr / years * 100, multiple: (end + income) / begin, years };
      const tiles = [['Gain', rs(vals.gain)], ['CAGR (a year)', pc(vals.cagr)], ['Simple a year', pc(vals.simple)], ['Money multiple', fmt(vals.multiple, 2) + '×']];
      if (v.inflation !== null) { vals.real = ((1 + cagr) / (1 + v.inflation / 100) - 1) * 100; tiles.push(['After inflation, a year', pc(vals.real)]); }
      if (v.tax !== null) { const after = hpr > 0 ? hpr * (1 - v.tax / 100) : hpr; vals.after_tax = after * 100; vals.after_tax_cagr = annualise(1 + after, years) * 100; tiles.push(['After tax, a year', pc(vals.after_tax_cagr)]); }
      const n = Math.max(1, Math.min(40, Math.ceil(years))), xs = []; for (let k = 0; k <= n; k++) xs.push(years * k / n);
      return {
        main: hpr * 100, kicker: 'Total return', hero: pc(hpr * 100),
        sub: `${short(begin)} → ${short(end)}${income ? ` + ${short(income)} income` : ''} over ${fmt(years, 2)} years`,
        tiles, ring: null,
        chart: { type: 'line', labels: xs.map((x) => fmt(x, x % 1 ? 1 : 0)), tips: xs.map((x) => `After ${fmt(x, 2)} years`), series: [{ name: `Growing at CAGR ${pc(vals.cagr)}`, values: xs.map((x) => begin * Math.pow(1 + cagr, x)), c: 1 }, { name: 'Straight line', values: xs.map((x) => begin * (1 + hpr * x / years)), c: 2, dash: true }], unit: 'money', aria: 'Value growing at the CAGR against a straight line' },
        table: null,
        say: `${short(begin)} became ${short(end + income)}: a ${pc(hpr * 100, 1)} gain, which is ${pc(vals.cagr)} a year compounded.`,
        keep: `${short(begin)}→${short(end)} · ${fmt(years, 1)}y · CAGR ${pc(vals.cagr)}`, vals,
      };
    },
  });

  // ================================================================ return series
  REG({
    key: 'return_series', name: 'Returns over many periods', hint: 'Average, cumulative, rolling',
    words: 'monthly returns average return geometric mean rolling return portfolio fund performance series',
    ranges: { window: [0, 36, 1] },
    compute(v) {
      const rows = (v.data || []).filter((r) => r.r !== null || r.period);
      if (!rows.length) throw new Error('Period returns: enter at least 1 rows.');
      rows.forEach((r, k) => { if (r.r === null) throw new Error(`Row ${k + 1}: enter the return %.`); });
      const rsx = rows.map((r) => r.r / 100), p = +v.per_year, n = rsx.length;
      if (rsx.some((r) => r <= -1)) throw new Error('A period lost everything (−100% or worse); the returns cannot be chained.');
      const g = chain(rsx), arith = M.sum(rsx) / n, geo = Math.pow(g, 1 / n) - 1, cum = (g - 1) * 100;
      const best = Math.max(...rsx), worst = Math.min(...rsx);
      const vals = { arith: arith * 100, geo: geo * 100, annual: (Math.pow(g, p / n) - 1) * 100, annual_arith: arith * p * 100, best: best * 100, worst: worst * 100, positive: rsx.filter((x) => x > 0).length, count: n };
      const window = v.window === null ? 0 : whole(v.window, 0, 10000, 'Rolling window');
      const tiles = [['Annualised', pc(vals.annual)], ['Average a period', pc(vals.arith)], ['Geometric a period', pc(vals.geo)], ['Best / worst', `${pc(vals.best, 1)} / ${pc(vals.worst, 1)}`], ['Periods with a gain', `${vals.positive} of ${n}`]];
      if (window && window <= n) {
        const roll = []; for (let i = 0; i + window <= n; i++) roll.push(Math.pow(chain(rsx.slice(i, i + window)), p / window) - 1);
        Object.assign(vals, { roll_avg: M.mean(roll) * 100, roll_min: Math.min(...roll) * 100, roll_max: Math.max(...roll) * 100, roll_neg: roll.filter((x) => x < 0).length });
        tiles.push([`Rolling ${window}-period (a year)`, `${pc(vals.roll_min, 1)} to ${pc(vals.roll_max, 1)}`]);
      }
      let idx = 100; const ys = [], labels = [];
      rows.forEach((r, k) => { idx *= 1 + rsx[k]; ys.push(idx); labels.push(r.period || String(k + 1)); });
      const bi = rsx.indexOf(best), wi = rsx.indexOf(worst);
      const step = Math.max(1, Math.ceil(n / 60)), keepI = labels.map((_, k) => k).filter((k) => k % step === 0 || k === n - 1);
      return {
        main: cum, kicker: 'Cumulative return', hero: pc(cum), sub: `${plural(n, 'period')} · ${p} a year`,
        tiles: tiles.slice(0, 6), ring: null,
        chart: { type: 'line', labels: keepI.map((k) => labels[k]), series: [{ name: 'Value of 100', values: keepI.map((k) => ys[k]), c: 1 }], unit: 'num', hline: [{ y: 100, label: 'Start 100' }], dots: step === 1 ? [{ at: bi, y: ys[bi], label: `Best ${labels[bi]} ${pc(best * 100, 1)}` }, { at: wi, y: ys[wi], label: `Worst ${labels[wi]} ${pc(worst * 100, 1)}` }] : [], aria: 'Growth of 100 over the periods' },
        table: { title: 'Growth of 100', head: ['Period', 'Return', 'Value of 100'], rows: rows.map((r, k) => [labels[k], pc(rsx[k] * 100), fmt(ys[k], 2)]) },
        say: `${plural(n, 'period')} compound to ${pc(cum)}, which is ${pc(vals.annual)} a year.`,
        keep: `${n} periods → ${pc(cum)} (${pc(vals.annual)}/yr)`, vals,
      };
    },
  });

  // ================================================================ twr / mwr
  REG({
    key: 'twr_mwr', name: 'Time vs money-weighted', hint: 'Time- vs money-weighted return',
    words: 'twr mwr xirr portfolio performance time weighted money weighted fund manager my return',
    ranges: {},
    compute(v) {
      const raw = (v.data || []);
      raw.forEach((r, k) => { checkDate(r.date, `Row ${k + 1}`); if (r.value === null) throw new Error(`Row ${k + 1}: enter the value before money in or out.`); });
      if (raw.length < 2) throw new Error('Valuations: enter at least 2 rows.');
      const rows = raw.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      let index = 1; const subs = [];
      for (let k = 1; k < rows.length; k++) {
        const prev = rows[k - 1], cur = rows[k], st = prev.value + (prev.flow || 0);
        if (st <= 0) throw new Error(`On ${prev.date} nothing is invested after the money in or out, so the next period has no return.`);
        const sub = cur.value / st - 1; index *= 1 + sub; subs.push({ from: prev.date, to: cur.date, st, end: cur.value, sub });
      }
      const days = dnum(rows[rows.length - 1].date) - dnum(rows[0].date), twr = (index - 1) * 100, vals = {};
      if (days > 0) vals.twr_annual = annualise(index, days / 365) * 100;
      const first = rows[0], last = rows[rows.length - 1];
      const fl = [{ date: first.date, amount: -(first.value + (first.flow || 0)) }];
      rows.slice(1, -1).forEach((r) => { if (r.flow) fl.push({ date: r.date, amount: -r.flow }); });
      fl.push({ date: last.date, amount: last.value });
      const roots = irrRoots((q) => xnpv(q, fl), signChanges(fl.map((f) => f.amount)));
      vals.mwr = roots.length ? roots[0] * 100 : 'none';
      vals.put_in = M.sum(rows.filter((r) => r.flow && r.flow > 0).map((r) => r.flow)) + first.value;
      vals.taken = -M.sum(rows.filter((r) => r.flow && r.flow < 0).map((r) => r.flow));
      vals.gain = last.value + vals.taken - vals.put_in;
      return {
        main: twr, kicker: 'Time-weighted return', hero: pc(twr),
        sub: `${dshow(first.date)} to ${dshow(last.date)} · ${plural(subs.length, 'sub-period')}`,
        tiles: [['Time-weighted, a year', vals.twr_annual !== undefined ? pc(vals.twr_annual) : '—'], ['Money-weighted (XIRR, a year)', roots.length ? pc(vals.mwr) : 'none'], ['Money put in', rs(vals.put_in)], ['Money taken out', rs(vals.taken)], ['Gain', rs(vals.gain)]],
        ring: null,
        chart: { type: 'bars', labels: subs.map((s) => dshow(s.to)), tips: subs.map((s) => `${dshow(s.from)} to ${dshow(s.to)}`), series: [{ name: 'Return in the sub-period', values: subs.map((s) => s.sub * 100), c: 1 }], unit: 'pct', aria: 'Return in each sub-period' },
        table: { title: 'Sub-periods', head: ['From', 'To', 'Value after money in/out', 'Value at the end', 'Return'], rows: subs.map((s) => [dshow(s.from), dshow(s.to), rs(s.st), rs(s.end), pc(s.sub * 100)]) },
        say: roots.length ? `The investment itself returned ${pc(twr)}; with the timing of your money, you earned ${pc(vals.mwr)} a year.` : `The investment itself returned ${pc(twr)}.`,
        keep: `TWR ${pc(twr)} · MWR ${roots.length ? pc(vals.mwr) : 'none'}`, vals,
      };
    },
  });
})();
