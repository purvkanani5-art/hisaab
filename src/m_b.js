// m_b.js: planners, equity valuation and portfolio calculators (ported from pb/calc/planners.py, equity.py, portfolio.py)
(() => {
  // ---------- shared helpers ----------
  const P = (x) => x / 100;
  const need = (x, label) => { if (x === null || x === undefined || !isFinite(x)) throw new Error(`Enter ${label}.`); return x; };
  const above = (x, lo, label) => { need(x, label); if (x <= lo) throw new Error(`${label} must be more than ${fmt(lo)}.`); return x; };
  const notBelow = (x, lo, label) => { need(x, label); if (x < lo) throw new Error(`${label} cannot be less than ${fmt(lo)}.`); return x; };
  const opt = (x, d) => (x === null || x === undefined ? d : x);
  const whole = (x, label, lo, hi) => {
    need(x, label);
    if (Math.abs(x - Math.round(x)) > 1e-9) throw new Error(`${label} must be a whole number.`);
    const n = Math.round(x);
    if (n < lo || n > hi) throw new Error(`${label} must be from ${fmt(lo)} to ${fmt(hi)}.`);
    return n;
  };
  const monthsOf = (years, label = 'Years') => {
    above(years, 0, label);
    if (years > 100) throw new Error(`${label} cannot be more than 100.`);
    const m = years * 12;
    if (Math.abs(m - Math.round(m)) > 1e-9) throw new Error('Give the years in whole months (for example 2.5 or 2.25).');
    return Math.round(m);
  };
  const monthlyRate = (annual, basis) => (basis === 'nominal' ? annual / 12 : Math.pow(1 + annual, 1 / 12) - 1);
  // engine grow_sip: value, invested, [[year, invested to date, value]]
  const growSip = (first, i, months, o = {}) => {
    const step = o.step || 0, stepAmt = o.stepAmount || 0, begin = o.begin !== false, lump = o.lump || 0;
    let val = lump, inv = lump, sip = first;
    const years = [];
    for (let m = 1; m <= months; m++) {
      if (m > 1 && (m - 1) % 12 === 0) sip = sip * (1 + step) + stepAmt;
      if (begin) val += sip;
      val *= 1 + i;
      if (!begin) val += sip;
      inv += sip;
      if (m % 12 === 0 || m === months) years.push([Math.floor((m + 11) / 12), inv, val]);
    }
    return { value: val, invested: inv, years };
  };
  // keep long category charts to <= 60 points (always keep the last)
  const thin = (arr, max = 60) => {
    if (arr.length <= max) return arr.map((x, k) => [x, k]);
    const s = Math.ceil(arr.length / max), out = [];
    arr.forEach((x, k) => { if (k % s === 0 || k === arr.length - 1) out.push([x, k]); });
    return out;
  };
  const yearTable = (rows, label = 'Value') => ({
    title: 'Year by year',
    head: ['Year', 'Invested', label, 'Gain'],
    rows: rows.map(([y, inv, v]) => ['Year ' + y, rs(inv), rs(v), rs(v - inv)]),
  });
  // stacked "put in vs growth" chart from year rows
  const putInChart = (rows, aria, extra = {}) => {
    const t = thin(rows);
    return Object.assign({
      type: 'area', stacked: true, unit: 'money',
      labels: t.map(([r]) => 'Y' + r[0]),
      tips: t.map(([r]) => 'End of year ' + r[0]),
      series: [
        { name: 'Put in', values: t.map(([r]) => r[1]), c: 1 },
        { name: 'Growth', values: t.map(([r]) => r[2] - r[1]), c: 2 },
      ],
      aria,
    }, extra);
  };
  const crossIdx = (rows) => { const t = thin(rows); for (let k = 0; k < t.length; k++) if (t[k][0][2] - t[k][0][1] > t[k][0][1]) return k; return -1; };
  const irrAnnual = (premiums, final) => {
    const n = premiums.length;
    const f = (r) => premiums.reduce((s, p, k) => s + p * Math.pow(1 + r, n - k), 0) - final;
    const r = M.root(f, -0.99, 10);
    if (!isFinite(r)) throw new Error('Could not find the yield.');
    return r;
  };
  const yrs = (y) => plural(+(+y).toFixed(2), 'year');

  // ======================================================== SIP
  REG({
    key: 'sip', name: 'SIP with step-up', hint: 'SIP maturity value',
    words: 'sip mutual fund monthly investment step up top up grow wealth',
    ranges: { amount: [500, 200000, 500], rate: [1, 30, 0.5], years: [1, 40, 1], step_up: [0, 25, 1], step_amount: [0, 20000, 500], lump: [0, 5000000, 10000], inflation: [0, 12, 0.5] },
    compute(v) {
      const amount = notBelow(v.amount, 0, 'Monthly SIP');
      const annual = P(need(v.rate, 'Expected return'));
      const months = monthsOf(v.years);
      const i = monthlyRate(annual, v.basis);
      const step = P(opt(v.step_up, 0)), stepAmt = opt(v.step_amount, 0);
      const lump = notBelow(opt(v.lump, 0), 0, 'Lump sum');
      const g = growSip(amount, i, months, { step, stepAmount: stepAmt, begin: v.timing === 'begin', lump });
      const fv = g.value, inv = g.invested, gain = fv - inv;
      const vals = { invested: inv, gain, multiple: inv ? fv / inv : 0 };
      const tiles = [['You put in', rs(inv)], ['Growth', rs(gain)], ['Money multiple', fmt(vals.multiple, 2) + '×']];
      if (v.inflation !== null) { vals.real = fv / Math.pow(1 + P(v.inflation), months / 12); tiles.push(["In today's money", rs(vals.real)]); }
      let last = amount;
      if (step || stepAmt) { for (let k = 0; k < Math.floor((months - 1) / 12); k++) last = last * (1 + step) + stepAmt; vals.last_sip = last; tiles.push(['SIP in the last year', rs(last)]); }
      const k = crossIdx(g.years);
      const chart = putInChart(g.years, 'Money put in and growth, year by year',
        k >= 0 ? { marks: [{ at: k, label: 'Growth passes what you put in · year ' + thin(g.years)[k][0][0] }] } : {});
      const stepTxt = step ? ` rising ${pc(step * 100, 0)} a year` : stepAmt ? ` rising ${rs(stepAmt)} a year` : '';
      return {
        main: fv, kicker: 'Your SIP grows to', hero: rs(fv),
        sub: `${rs(amount)} a month${stepTxt} at ${pc(annual * 100, 1)} for ${ym(months)}`,
        tiles, ring: { label: 'Growth share', parts: [{ name: 'Put in', value: inv, c: 1 }, { name: 'Growth', value: gain, c: 2 }] },
        chart, table: yearTable(g.years),
        say: `You put in ${short(inv)} and it grows to ${short(fv)}, so ${short(gain)} comes from returns.`,
        keep: `SIP ${short(amount)}/m · ${ym(months)} → ${short(fv)}`, vals,
      };
    },
  });

  // ======================================================== Goal
  REG({
    key: 'goal', name: 'Goal planner', hint: 'Required monthly SIP for a target',
    words: 'goal target save how much monthly',
    ranges: { target: [100000, 50000000, 50000], years: [1, 40, 1], inflation: [0, 12, 0.5], rate: [1, 25, 0.5], have: [0, 10000000, 10000], step_up: [0, 20, 1] },
    compute(v) {
      const today = above(v.target, 0, "Cost of the goal");
      const months = monthsOf(v.years, 'Years to the goal');
      const infl = P(opt(v.inflation, 0)), annual = P(need(v.rate, 'Expected return'));
      const i = monthlyRate(annual, v.basis);
      const have = notBelow(opt(v.have, 0), 0, 'Already saved');
      const step = P(opt(v.step_up, 0)), begin = v.timing === 'begin';
      const target = today * Math.pow(1 + infl, months / 12);
      const haveFv = have * Math.pow(1 + i, months);
      const gap = target - haveFv;
      let sip = 0, flat = 0;
      if (gap > 0) { flat = gap / growSip(1, i, months, { begin }).value; sip = gap / growSip(1, i, months, { step, begin }).value; }
      const lump = Math.max(gap, 0) / Math.pow(1 + i, months);
      const vals = { target, have_fv: haveFv, lump };
      const tiles = [['Goal then', rs(target)], ['Savings grow to', rs(haveFv)], ['Or a lump sum today', rs(lump)]];
      if (gap > 0 && step) { vals.flat = flat; tiles.push(['With no step-up', rs(flat)]); }
      const g = growSip(sip, i, months, { step, begin, lump: have });
      const t = thin(g.years);
      const chart = {
        type: 'area', stacked: true, unit: 'money', labels: t.map(([r]) => 'Y' + r[0]), tips: t.map(([r]) => 'End of year ' + r[0]),
        series: [{ name: 'Put in', values: t.map(([r]) => r[1]), c: 1 }, { name: 'Growth', values: t.map(([r]) => r[2] - r[1]), c: 2 }],
        hline: [{ y: target, label: 'Goal ' + short(target) }], aria: 'Savings building up to the goal',
      };
      return {
        main: sip, kicker: 'Monthly SIP needed' + (step && gap > 0 ? ' (first year)' : ''), hero: rs(sip),
        sub: `${short(today)} today costs ${short(target)} in ${ym(months)} at ${pc(infl * 100, 1)} inflation`,
        tiles, ring: null, chart, table: yearTable(g.years),
        say: gap > 0 ? `Invest ${rs(sip)} a month${step ? `, raised ${pc(step * 100, 0)} each year,` : ''} and with what you have it grows to ${short(target)}.`
          : 'What you have saved already grows to the goal; no SIP is needed.',
        keep: `Goal ${short(today)} · ${ym(months)} → ${rs(sip)}/m`, vals,
      };
    },
  });

  // ======================================================== SWP
  const drawdown = (corpus, i, w, g, limit = 1200) => {
    let bal = corpus, pay = w, drawn = 0;
    const years = [];
    for (let m = 1; m <= limit; m++) {
      if (m > 1 && (m - 1) % 12 === 0) pay *= 1 + g;
      if (bal < pay) { drawn += bal; years.push([Math.floor((m + 11) / 12), drawn, 0]); return { months: m, years }; }
      bal = (bal - pay) * (1 + i);
      drawn += pay;
      if (m % 12 === 0) { years.push([m / 12, drawn, bal]); drawn = 0; }
    }
    return { months: null, years };
  };
  REG({
    key: 'swp', name: 'Monthly withdrawals', hint: 'Systematic withdrawal plan',
    words: 'swp withdraw pension income retirement corpus last run out monthly income',
    ranges: { corpus: [500000, 100000000, 100000], rate: [1, 15, 0.25], withdrawal: [5000, 1000000, 1000], years: [1, 50, 1], increase: [0, 12, 0.5] },
    compute(v) {
      const corpus = above(v.corpus, 0, 'Corpus');
      const annual = P(need(v.rate, 'Return'));
      const i = Math.pow(1 + annual, 1 / 12) - 1;
      const g = P(opt(v.increase, 0));
      const vals = { rate_m: i * 100 };
      let R;
      if (v.mode === 'last') {
        const w = above(v.withdrawal, 0, 'Monthly withdrawal');
        const d = drawdown(corpus, i, w, g);
        const pts = [['Start', 'At the start', corpus]].concat(d.years.map(([y, , b]) => ['Y' + y, 'End of year ' + y, b]));
        const t = thin(pts);
        const chart = { type: 'line', unit: 'money', labels: t.map(([p]) => p[0]), tips: t.map(([p]) => p[1]),
          series: [{ name: 'Left in the corpus', values: t.map(([p]) => p[2]), c: 1 }], aria: 'Corpus left at each year end' };
        if (d.months === null) {
          R = { main: 'more than 100 years', kicker: 'Your money lasts', hero: 'More than 100 years', sub: `${rs(w)} a month from ${short(corpus)}`, chart,
            say: `The corpus earns more than you take out, so it does not run out within 100 years.`, keep: `SWP ${short(w)}/m from ${short(corpus)} · 100y+` };
        } else {
          vals.tenure = `${Math.floor(d.months / 12)} years ${d.months % 12} months`;
          chart.marks = [{ at: t.length - 1, label: 'Runs out · month ' + d.months }];
          R = { main: d.months, kicker: 'Your money lasts', hero: ym(d.months), sub: `${rs(w)} a month from ${short(corpus)}${g ? `, raised ${pc(g * 100, 1)} a year` : ''} · ${plural(d.months, 'month')}`, chart,
            say: `Taking ${rs(w)} a month${g ? ' and raising it each year' : ''}, the corpus runs out in month ${d.months}.`, keep: `SWP ${short(w)}/m from ${short(corpus)} → ${ym(d.months)}` };
        }
        const totalDrawn = d.years.reduce((s, r) => s + r[1], 0);
        R.tiles = [['Months', d.months === null ? '1,200+' : fmt(d.months)], ['Total withdrawn', rs(totalDrawn)], ['Monthly growth', pc(i * 100, 4)]];
        R.table = { title: 'Year by year', head: ['Year', 'Withdrawn', 'Left at the end'], rows: d.years.map(([y, dr, b]) => ['Year ' + y, rs(dr), rs(b)]) };
      } else {
        const want = monthsOf(v.years, 'For how many years');
        const left = (wd) => { let bal = corpus, pay = wd; for (let m = 1; m <= want; m++) { if (m > 1 && (m - 1) % 12 === 0) pay *= 1 + g; bal = (bal - pay) * (1 + i); } return bal; };
        const b0 = left(0), b1 = left(1), w = b0 / (b0 - b1);
        // year by year with the found withdrawal (no early stop: it lands at zero in the last month)
        const years = []; let bal = corpus, pay = w, drawn = 0;
        for (let m = 1; m <= want; m++) {
          if (m > 1 && (m - 1) % 12 === 0) pay *= 1 + g;
          bal = (bal - pay) * (1 + i); drawn += pay;
          if (m % 12 === 0 || m === want) { years.push([Math.floor((m + 11) / 12), drawn, Math.max(bal, 0)]); drawn = 0; }
        }
        const pts = [['Start', 'At the start', corpus]].concat(years.map(([y, , b]) => ['Y' + y, 'End of year ' + y, b]));
        const t = thin(pts);
        const chart = { type: 'line', unit: 'money', labels: t.map(([p]) => p[0]), tips: t.map(([p]) => p[1]),
          series: [{ name: 'Left in the corpus', values: t.map(([p]) => p[2]), c: 1 }],
          marks: [{ at: t.length - 1, label: 'Runs out · month ' + want }], aria: 'Corpus left at each year end' };
        const totalDrawn = years.reduce((s, r) => s + r[1], 0);
        R = { main: w, kicker: 'Monthly withdrawal it supports', hero: rs(w), sub: `${short(corpus)} for ${ym(want)}${g ? `, raised ${pc(g * 100, 1)} a year` : ''}`,
          tiles: [['Total withdrawn', rs(totalDrawn)], ['Last year, a month', rs(pay)], ['Monthly growth', pc(i * 100, 4)]], chart,
          table: { title: 'Year by year', head: ['Year', 'Withdrawn', 'Left at the end'], rows: years.map(([y, dr, b]) => ['Year ' + y, rs(dr), rs(b)]) },
          say: `${short(corpus)} can pay ${rs(w)} a month in the first year${g ? ', rising each year,' : ''} for ${ym(want)}.`, keep: `SWP ${short(corpus)} · ${ym(want)} → ${short(w)}/m` };
      }
      R.ring = null; R.vals = vals;
      return R;
    },
  });

  // ======================================================== Retirement
  REG({
    key: 'retirement', name: 'Retirement planner', hint: 'Retirement corpus and SIP',
    words: 'retire retirement pension fire old age corpus how much need',
    ranges: { age: [18, 70, 1], retire_age: [40, 75, 1], life: [60, 100, 1], expense: [10000, 500000, 5000], inflation: [2, 10, 0.5], pre_return: [4, 16, 0.5], post_return: [3, 12, 0.5], have: [0, 50000000, 50000], step_up: [0, 15, 1] },
    compute(v) {
      const age = above(v.age, 0, 'Age now');
      const retire = above(v.retire_age, age, 'Retire at');
      const life = above(v.life, retire, 'Plan until age');
      const expense = above(v.expense, 0, 'Monthly expenses');
      const infl = P(need(v.inflation, 'Inflation')), pre = P(need(v.pre_return, 'Return until retirement')), post = P(need(v.post_return, 'Return after retirement'));
      const have = notBelow(opt(v.have, 0), 0, 'Saved already'), step = P(opt(v.step_up, 0));
      const toR = Math.round((retire - age) * 12), inR = Math.round((life - retire) * 12);
      const startExp = expense * Math.pow(1 + infl, toR / 12);
      const g = Math.pow(1 + infl, 1 / 12) - 1, rm = Math.pow(1 + post, 1 / 12) - 1;
      const q = (1 + g) / (1 + rm);
      const factor = q === 1 ? inR : (1 - Math.pow(q, inR)) / (1 - q);
      const corpus = startExp * factor;
      const i = Math.pow(1 + pre, 1 / 12) - 1;
      const haveFv = have * Math.pow(1 + i, toR);
      const gap = corpus - haveFv;
      const vals = { expense_then: startExp, have_fv: haveFv, years_to: toR / 12, years_in: inR / 12 };
      let sip = 0;
      const tiles = [['Expense at retirement', rs(startExp) + '/m'], ['Savings grow to', rs(haveFv)]];
      if (gap > 0 && toR > 0) {
        sip = gap / growSip(1, i, toR, { step }).value; vals.sip = sip; vals.lump = gap / Math.pow(1 + i, toR);
        tiles.push(['SIP needed from now' + (step ? ' (first year)' : ''), rs(sip)], ['Or a lump sum today', rs(vals.lump)]);
      }
      tiles.push(['Years in retirement', yrs(inR / 12)]);
      const gr = growSip(sip, i, toR, { step, lump: have });
      const t = thin(gr.years);
      const chart = toR > 0 ? {
        type: 'area', stacked: true, unit: 'money', labels: t.map(([r]) => 'Age ' + fmt(age + r[0], 0)), tips: t.map(([r]) => 'End of year ' + r[0]),
        series: [{ name: 'Put in', values: t.map(([r]) => r[1]), c: 1 }, { name: 'Growth', values: t.map(([r]) => r[2] - r[1]), c: 2 }],
        hline: [{ y: corpus, label: 'Needed ' + short(corpus) }], aria: 'Retirement savings building up to the corpus needed',
      } : null;
      return {
        main: corpus, kicker: 'Corpus needed at retirement', hero: rs(corpus),
        sub: `${rs(expense)} a month today is ${rs(startExp)} at ${fmt(retire, 0)}; lasting to ${fmt(life, 0)}`,
        tiles, ring: null, chart, table: toR > 0 ? yearTable(gr.years, 'Savings') : null,
        say: gap > 0 ? `You need ${short(corpus)} at ${fmt(retire, 0)}; a SIP of ${rs(sip)} a month${step ? ', raised each year,' : ''} with your savings gets there.`
          : `You need ${short(corpus)} at ${fmt(retire, 0)}, and what you have saved already grows to that.`,
        keep: `Retire ${fmt(retire, 0)} · ${short(expense)}/m → ${short(corpus)}`, vals,
      };
    },
  });

  // ======================================================== FD
  REG({
    key: 'fd', name: 'Fixed deposit', hint: 'FD maturity or interest payout',
    words: 'fd bank deposit maturity interest senior citizen term deposit',
    ranges: { principal: [10000, 10000000, 10000], rate: [3, 10, 0.05], months: [0, 120, 1], days: [0, 364, 1], tds: [0, 30, 1] },
    compute(v) {
      const p = above(v.principal, 0, 'Deposit');
      const annual = P(need(v.rate, 'Interest rate'));
      const months = whole(opt(v.months, 0), 'Tenure: months', 0, 1200), days = whole(opt(v.days, 0), 'Days', 0, 3650);
      const per = +v.compounding;
      const years = months / 12 + days / 365;
      if (years <= 0) throw new Error('Give the tenure in months and/or days.');
      const simple = months * 30 + days < 181;
      const tenure = (months ? plural(months, 'month') : '') + (months && days ? ' ' : '') + (days ? plural(days, 'day') : '');
      const full = Math.floor(years + 1e-9), pts = [];
      for (let y = 1; y <= full; y++) pts.push(y);
      if (years - full > 1e-9 || !pts.length) pts.push(years);
      const lab = pts.map((y) => (Math.abs(y - Math.round(y)) < 1e-9 ? 'Y' + Math.round(y) : 'End'));
      const tip = pts.map((y) => (Math.abs(y - Math.round(y)) < 1e-9 ? 'End of year ' + Math.round(y) : 'At maturity'));
      if (v.payout === 'cumulative') {
        const amt = (t) => (simple ? p * (1 + annual * t) : p * Math.pow(1 + annual / per, per * t));
        const amount = amt(years), interest = amount - p;
        const vals = { interest, yield: (Math.pow(amount / p, 1 / years) - 1) * 100 };
        const tiles = [['Interest earned', rs(interest)], ['Effective yield', pc(vals.yield)], ['Deposit', rs(p)]];
        if (v.tds !== null) { vals.after_tds = interest * (1 - P(v.tds)); tiles.push([`Interest after ${fmt(v.tds, 2)}% TDS`, rs(vals.after_tds)]); }
        return {
          main: amount, kicker: 'Maturity amount', hero: rs(amount),
          sub: `${rs(p)} at ${pc(annual * 100)} for ${tenure}` + (simple ? ' · simple interest (under 6 months)' : ''),
          tiles, ring: { label: 'Interest share', parts: [{ name: 'Deposit', value: p, c: 1 }, { name: 'Interest', value: interest, c: 2 }] },
          chart: { type: 'bars', stacked: true, unit: 'money', labels: lab, tips: tip,
            series: [{ name: 'Deposit', values: pts.map(() => p), c: 1 }, { name: 'Interest', values: pts.map((t) => amt(t) - p), c: 2 }], aria: 'Deposit and interest built up each year' },
          table: { title: 'Year by year', head: ['', 'Balance', 'Interest to date'], rows: pts.map((t, k) => [tip[k], rs(amt(t)), rs(amt(t) - p)]) },
          say: `Your ${short(p)} grows to ${rs(amount)}, earning ${rs(interest)} in interest.`,
          keep: `FD ${short(p)} @ ${pc(annual * 100)} · ${tenure} → ${short(amount)}`, vals,
        };
      }
      const quarterly = v.payout === 'quarterly';
      const each = quarterly ? p * annual / 4 : p * (Math.pow(1 + annual / 4, 1 / 3) - 1);
      const perYear = quarterly ? 4 : 12;
      const total = each * years * perYear;
      const vals = { total };
      const tiles = [['Interest over the tenure', rs(total)], ['Deposit returned', rs(p)]];
      if (!quarterly) { vals.simple = p * annual / 12; tiles.push(['Simple (rate ÷ 12)', rs(vals.simple, 2)]); }
      return {
        main: each, kicker: quarterly ? 'Interest paid each quarter' : 'Interest paid each month', hero: rs(each, 2),
        sub: `${rs(p)} at ${pc(annual * 100)} for ${tenure}`,
        tiles, ring: null,
        chart: { type: 'bars', stacked: true, unit: 'money', labels: lab, tips: tip,
          series: [{ name: 'Deposit', values: pts.map(() => p), c: 1 }, { name: 'Interest paid to date', values: pts.map((t) => each * t * perYear), c: 2 }], aria: 'Deposit and interest paid out to date' },
        table: null,
        say: `You get ${rs(each, 2)} every ${quarterly ? 'quarter' : 'month'}, and your ${short(p)} back at the end.`,
        keep: `FD payout ${short(p)} @ ${pc(annual * 100)} → ${rs(each)}/${quarterly ? 'q' : 'm'}`, vals,
      };
    },
  });

  // ======================================================== RD
  REG({
    key: 'rd', name: 'Recurring deposit', hint: 'RD maturity value',
    words: 'rd recurring deposit post office bank monthly saving',
    ranges: { monthly: [500, 100000, 500], rate: [3, 10, 0.05], months: [6, 120, 1] },
    compute(v) {
      const m = above(v.monthly, 0, 'Monthly instalment');
      const annual = P(need(v.rate, 'Interest rate'));
      const n = whole(v.months, 'Months', 1, 1200);
      const q = 1 + annual / 4;
      const balAt = (t) => { let s = 0; for (let k = 1; k <= t; k++) s += m * Math.pow(q, (t - k + 1) / 3); return s; };
      const maturity = balAt(n), invested = m * n, interest = maturity - invested;
      const f = (rate) => { let s = 0; for (let k = 1; k <= n; k++) s += m * Math.pow(1 + rate, (n - k + 1) / 12); return s - maturity; };
      const yld = M.root(f, -0.5, 1) * 100;
      const pts = []; for (let t = 12; t < n; t += 12) pts.push(t); pts.push(n);
      const lab = pts.map((t) => (t % 12 === 0 ? 'Y' + t / 12 : 'M' + t));
      return {
        main: maturity, kicker: 'Maturity amount', hero: rs(maturity),
        sub: `${rs(m)} a month at ${pc(annual * 100)} for ${ym(n)}`,
        tiles: [['Total deposited', rs(invested)], ['Interest earned', rs(interest)], ['Effective yield', pc(yld)]],
        ring: { label: 'Interest share', parts: [{ name: 'Deposits', value: invested, c: 1 }, { name: 'Interest', value: interest, c: 2 }] },
        chart: { type: 'bars', stacked: true, unit: 'money', labels: lab, tips: pts.map((t) => 'After ' + ym(t)),
          series: [{ name: 'Deposits', values: pts.map((t) => m * t), c: 1 }, { name: 'Interest', values: pts.map((t) => balAt(t) - m * t), c: 2 }], aria: 'Deposits and interest built up' },
        table: null,
        say: `Saving ${rs(m)} a month gives ${rs(maturity)}, of which ${rs(interest)} is interest.`,
        keep: `RD ${short(m)}/m · ${ym(n)} → ${short(maturity)}`, vals: { invested, interest, yield: yld },
      };
    },
  });

  // ======================================================== PPF, SSY
  const yearly = (dep, rate, years, payYears = null) => {
    const rows = []; let bal = 0, inv = 0;
    for (let y = 1; y <= years; y++) { if (payYears === null || y <= payYears) { bal += dep; inv += dep; } bal *= 1 + rate; rows.push([y, inv, bal]); }
    return rows;
  };
  const schemeChart = (rows, aria) => {
    const t = thin(rows);
    return { type: 'bars', stacked: true, unit: 'money', labels: t.map(([r]) => 'Y' + r[0]), tips: t.map(([r]) => 'End of year ' + r[0]),
      series: [{ name: 'Deposits', values: t.map(([r]) => r[1]), c: 1 }, { name: 'Interest', values: t.map(([r]) => r[2] - r[1]), c: 2 }], aria };
  };
  REG({
    key: 'ppf', name: 'PPF', hint: 'Public Provident Fund maturity',
    words: 'ppf provident fund post office tax free 80c long term saving',
    ranges: { deposit: [500, 150000, 500], rate: [6, 9, 0.05], years: [15, 50, 5] },
    compute(v) {
      const dep = above(v.deposit, 0, 'Yearly deposit'), rate = P(need(v.rate, 'Interest rate'));
      const years = whole(v.years, 'Years', 15, 50);
      if ((years - 15) % 5) throw new Error('PPF runs 15 years, then extends in blocks of 5 (20, 25, 30 …).');
      const rows = yearly(dep, rate, years);
      const [, inv, bal] = rows[rows.length - 1];
      return {
        main: bal, kicker: 'PPF at maturity', hero: rs(bal), sub: `${rs(dep)} a year at ${pc(rate * 100)} for ${plural(years, 'year')}`,
        tiles: [['Total deposited', rs(inv)], ['Interest (tax-free)', rs(bal - inv)], ['Money multiple', fmt(bal / inv, 2) + '×']].concat(dep > 150000 ? [['Note', 'Over ₹1.5L earns nothing']] : []),
        ring: { label: 'Interest share', parts: [{ name: 'Deposits', value: inv, c: 1 }, { name: 'Interest', value: bal - inv, c: 2 }] },
        chart: schemeChart(rows, 'PPF deposits and interest each year'), table: yearTable(rows, 'Balance'),
        say: `Depositing ${rs(dep)} by 5 April each year gives ${short(bal)}, tax-free.`,
        keep: `PPF ${short(dep)}/yr · ${years}y → ${short(bal)}`, vals: { invested: inv, interest: bal - inv },
      };
    },
  });
  REG({
    key: 'ssy', name: 'Sukanya Samriddhi', hint: "Sukanya Samriddhi maturity value",
    words: 'ssy sukanya samriddhi girl scheme post office',
    ranges: { deposit: [250, 150000, 250], rate: [6, 9.5, 0.05], age: [0, 10, 1] },
    compute(v) {
      const dep = above(v.deposit, 0, 'Yearly deposit'), rate = P(need(v.rate, 'Interest rate'));
      const rows = yearly(dep, rate, 21, 15);
      const [, inv, bal] = rows[rows.length - 1];
      const vals = { invested: inv, interest: bal - inv };
      const tiles = [['Deposited (15 years)', rs(inv)], ['Interest (tax-free)', rs(bal - inv)], ['Money multiple', fmt(bal / inv, 2) + '×']];
      if (v.age !== null) { vals.age_then = v.age + 21; tiles.push(['Her age at maturity', fmt(v.age + 21, 0)]); }
      const ch = schemeChart(rows, 'Deposits for 15 years and interest until year 21');
      ch.marks = [{ at: 14, label: 'Deposits stop · year 15' }];
      return {
        main: bal, kicker: 'Sukanya Samriddhi at 21 years', hero: rs(bal), sub: `${rs(dep)} a year for 15 years at ${pc(rate * 100)}`,
        tiles, ring: { label: 'Interest share', parts: [{ name: 'Deposits', value: inv, c: 1 }, { name: 'Interest', value: bal - inv, c: 2 }] },
        chart: ch, table: yearTable(rows, 'Balance'),
        say: `Deposit ${rs(dep)} a year for 15 years; it keeps earning until year 21 and pays ${short(bal)}.`,
        keep: `SSY ${short(dep)}/yr → ${short(bal)}`, vals,
      };
    },
  });

  // ======================================================== EPF
  REG({
    key: 'epf', name: 'EPF', hint: 'EPF maturity value',
    words: 'epf pf provident fund salary basic employer contribution uan',
    ranges: { basic: [15000, 500000, 1000], growth: [0, 15, 0.5], rate: [7, 9.5, 0.05], years: [1, 40, 1], opening: [0, 10000000, 10000], employee: [0, 20, 0.5], employer: [0, 12, 0.01] },
    compute(v) {
      const basic = above(v.basic, 0, 'Basic + DA');
      const emp = P(opt(v.employee, 12)), er = P(opt(v.employer, 3.67));
      const rate = P(need(v.rate, 'EPF interest rate'));
      const years = whole(v.years, 'Years', 1, 50);
      const growth = P(opt(v.growth, 0));
      let bal = notBelow(opt(v.opening, 0), 0, 'Balance now'), inv = bal, salary = basic;
      const rows = [];
      for (let y = 1; y <= years; y++) {
        let running = bal, base = 0;
        for (let k = 0; k < 12; k++) { const c = salary * (emp + er); running += c; inv += c; base += running; }
        bal = running + base * rate / 12;
        rows.push([y, inv, bal]);
        salary *= 1 + growth;
      }
      const monthlyNow = basic * (emp + er);
      return {
        main: bal, kicker: 'EPF balance at the end', hero: rs(bal), sub: `Basic ${rs(basic)} a month${growth ? `, rising ${pc(growth * 100, 1)} a year` : ''}, at ${pc(rate * 100)} for ${plural(years, 'year')}`,
        tiles: [['Contributions', rs(inv)], ['Interest earned', rs(bal - inv)], ['Going in each month now', rs(monthlyNow)]],
        ring: { label: 'Interest share', parts: [{ name: 'Contributions', value: inv, c: 1 }, { name: 'Interest', value: bal - inv, c: 2 }] },
        chart: schemeChart(rows, 'EPF contributions and interest each year'), table: yearTable(rows, 'Balance'),
        say: `${rs(monthlyNow)} a month going in now (yours and your employer's) builds to ${short(bal)}.`,
        keep: `EPF basic ${short(basic)} · ${years}y → ${short(bal)}`, vals: { invested: inv, interest: bal - inv, monthly_now: monthlyNow },
      };
    },
  });

  // ======================================================== NPS
  REG({
    key: 'nps', name: 'NPS pension', hint: 'Corpus and monthly pension',
    words: 'nps national pension system annuity pension tier 1 80ccd retirement',
    ranges: { monthly: [500, 100000, 500], years: [1, 42, 1], rate: [6, 14, 0.5], step_up: [0, 15, 1], annuity_share: [40, 100, 5], annuity_rate: [4, 9, 0.25] },
    compute(v) {
      const monthly = above(v.monthly, 0, 'Monthly contribution');
      const months = monthsOf(v.years, 'Years to 60');
      const annual = P(need(v.rate, 'Expected return')), step = P(opt(v.step_up, 0));
      const share = P(opt(v.annuity_share, 40));
      if (share < 0.4 || share > 1) throw new Error('At least 40% of the corpus must buy an annuity.');
      const annRate = P(need(v.annuity_rate, 'Annuity rate'));
      const g = growSip(monthly, Math.pow(1 + annual, 1 / 12) - 1, months, { step });
      const corpus = g.value, pension = corpus * share * annRate / 12;
      const vals = { corpus, lump: corpus * (1 - share), annuity: corpus * share, invested: g.invested };
      return {
        main: pension, kicker: 'Monthly pension', hero: rs(pension), sub: `${rs(monthly)} a month${step ? ` rising ${pc(step * 100, 0)} a year` : ''} for ${ym(months)} at ${pc(annual * 100, 1)}`,
        tiles: [['Corpus at 60', rs(corpus)], ['Lump sum you take', rs(vals.lump)], ['Buys the annuity', rs(vals.annuity)], ['You put in', rs(g.invested)]],
        ring: { label: 'Corpus split', parts: [{ name: 'Lump sum', value: vals.lump, c: 1 }, { name: 'Annuity', value: vals.annuity, c: 2 }] },
        chart: putInChart(g.years, 'NPS contributions and growth each year'), table: yearTable(g.years),
        say: `The corpus of ${short(corpus)} gives ${short(vals.lump)} in hand and ${rs(pension)} a month for life.`,
        keep: `NPS ${short(monthly)}/m → ${rs(pension)}/m pension`, vals,
      };
    },
  });

  // ======================================================== ULIP
  REG({
    key: 'ulip', name: 'ULIP vs term + MF', hint: 'ULIP vs term plan + mutual fund',
    words: 'ulip insurance investment term plan mutual fund charges buy term invest rest',
    ranges: { premium: [10000, 1000000, 5000], years: [5, 30, 1], gross: [4, 15, 0.5], alloc_1: [0, 12, 0.5], alloc_2_5: [0, 10, 0.5], alloc_6: [0, 5, 0.5], admin: [0, 2000, 50], mortality: [0, 50000, 500], fmc: [0, 2.5, 0.05], term: [0, 50000, 500], ter: [0, 2, 0.05] },
    compute(v) {
      const premium = above(v.premium, 0, 'Yearly premium');
      const years = whole(v.years, 'Policy years', 1, 50);
      const a1 = P(need(v.alloc_1, 'Allocation charge, year 1')), a25 = P(need(v.alloc_2_5, 'Allocation charge, years 2–5')), a6 = P(need(v.alloc_6, 'Allocation charge, after year 5'));
      const admin = notBelow(opt(v.admin, 0), 0, 'Admin charge'), mort = notBelow(opt(v.mortality, 0), 0, 'Mortality charge');
      const fmc = P(need(v.fmc, 'Fund management charge')), gross = P(need(v.gross, 'Fund return'));
      const term = notBelow(opt(v.term, 0), 0, 'Term premium'), ter = P(opt(v.ter, 0));
      const gm = Math.pow(1 + gross, 1 / 12) - 1;
      let fund = 0, charges = 0;
      const rows = [];
      for (let y = 1; y <= years; y++) {
        const al = y === 1 ? a1 : y <= 5 ? a25 : a6;
        fund += premium * (1 - al); charges += premium * al;
        for (let k = 0; k < 12; k++) { fund -= admin + mort / 12; charges += admin + mort / 12; fund *= 1 + gm; const fee = fund * fmc / 12; fund -= fee; charges += fee; }
        rows.push([y, premium * y, fund]);
      }
      if (fund <= 0) throw new Error('The charges use up the whole fund.');
      const prem = Array(years).fill(premium);
      const irr = irrAnnual(prem, fund) * 100;
      const altNet = premium - term;
      let mf = 0; const mfRows = [];
      for (let y = 0; y < years; y++) { mf = (mf + altNet) * (1 + gross - ter); mfRows.push(mf); }
      const vals = { irr, charges, paid: premium * years };
      const tiles = [['ULIP yield after charges', pc(irr)], ['Charges taken', rs(charges)], ['Premiums paid', rs(premium * years)]];
      const series = [{ name: 'ULIP fund', values: rows.map((r) => r[2]), c: 1 }];
      let say = `After charges the ULIP grows to ${short(fund)}, a yield of ${pc(irr)} a year.`;
      if (altNet > 0) {
        vals.mf = mf; vals.mf_irr = irrAnnual(prem, mf) * 100; vals.diff = mf - fund;
        tiles.push(['Term + mutual fund', rs(mf)], ['…its yield', pc(vals.mf_irr)], [mf >= fund ? 'Term + MF ahead by' : 'ULIP ahead by', rs(Math.abs(mf - fund))]);
        series.push({ name: 'Term plan + mutual fund', values: mfRows, c: 2 });
        say = mf >= fund ? `A term plan plus a mutual fund ends ${short(mf - fund)} ahead of the ULIP, with the same cover.`
          : `The ULIP ends ${short(fund - mf)} ahead of a term plan plus a mutual fund.`;
      }
      return {
        main: fund, kicker: 'ULIP fund at the end', hero: rs(fund), sub: `${rs(premium)} a year for ${plural(years, 'year')} at ${pc(gross * 100, 1)} before charges`,
        tiles, ring: { label: 'Where the premiums went', parts: [{ name: 'Charges', value: charges, c: 2 }, { name: 'Invested', value: Math.max(premium * years - charges, 0), c: 1 }] },
        chart: { type: 'line', unit: 'money', labels: rows.map((r) => 'Y' + r[0]), tips: rows.map((r) => 'End of year ' + r[0]), series, aria: 'ULIP fund against a term plan plus a mutual fund' },
        table: { title: 'Year by year', head: ['Year', 'Premiums paid', 'ULIP fund'].concat(altNet > 0 ? ['Term + MF'] : []),
          rows: rows.map((r, k) => ['Year ' + r[0], rs(r[1]), rs(r[2])].concat(altNet > 0 ? [rs(mfRows[k])] : [])) },
        say, keep: `ULIP ${short(premium)}/yr · ${years}y → ${short(fund)}`, vals,
      };
    },
  });

  // ======================================================== Rent or buy
  REG({
    key: 'rent_buy', name: 'Rent or buy', hint: 'Rent vs buy comparison',
    words: 'rent buy house home flat property emi own renting invest down payment',
    ranges: { price: [1000000, 100000000, 100000], down: [10, 100, 1], costs: [0, 12, 0.5], loan_rate: [6, 13, 0.05], tenure: [5, 30, 1], maintenance: [0, 3, 0.1], appreciation: [0, 12, 0.5], rent: [5000, 300000, 1000], rent_increase: [0, 12, 0.5], invest_return: [4, 15, 0.5], horizon: [1, 40, 1] },
    compute(v) {
      const price = above(v.price, 0, 'Home price');
      const down = P(need(v.down, 'Down payment')), loanRate = P(need(v.loan_rate, 'Loan rate'));
      const tenure = whole(v.tenure, 'Loan years', 1, 40) * 12;
      const costs = P(opt(v.costs, 0)), maint = P(opt(v.maintenance, 0)), appre = P(need(v.appreciation, 'Home value rise'));
      const rent = above(v.rent, 0, 'Rent'), rentUp = P(opt(v.rent_increase, 0)), ret = P(need(v.invest_return, 'Return on money invested'));
      const horizon = whole(v.horizon, 'Compare after', 1, 40) * 12;
      const loan = price * (1 - down), i = loanRate / 12;
      const emi = i ? loan * i / (1 - Math.pow(1 + i, -tenure)) : loan / tenure;
      const invM = Math.pow(1 + ret, 1 / 12) - 1;
      let renter = price * down + price * costs, bal = loan, rentNow = rent, extra = 0, home = price;
      const pts = [['Start', price - loan, renter]];
      for (let m = 1; m <= horizon; m++) {
        if (m > 1 && (m - 1) % 12 === 0) rentNow *= 1 + rentUp;
        const interest = bal * i;
        const pay = bal > 0 ? Math.min(emi, bal + interest) : 0;
        bal = bal + interest - pay;
        const diff = pay + home * maint / 12 - rentNow;
        renter = renter * (1 + invM) + Math.max(diff, 0);
        extra = extra * (1 + invM) + Math.max(-diff, 0);
        if (m % 12 === 0) { home *= 1 + appre; pts.push(['Y' + m / 12, home - Math.max(bal, 0) + extra, renter]); }
      }
      const buy = home - Math.max(bal, 0) + extra;
      const better = buy > renter ? 'Buying' : 'Renting and investing';
      let cross = -1;
      for (let k = 1; k < pts.length; k++) if ((pts[k][1] > pts[k][2]) !== (pts[k - 1][1] > pts[k - 1][2])) cross = k;
      const t = thin(pts);
      const chart = { type: 'line', unit: 'money', labels: t.map(([p]) => p[0]), tips: t.map(([p]) => (p[0] === 'Start' ? 'At the start' : 'End of year ' + p[0].slice(1))),
        series: [{ name: 'Buy: home − loan left', values: t.map(([p]) => p[1]), c: 1 }, { name: 'Rent and invest', values: t.map(([p]) => p[2]), c: 2 }], aria: 'Wealth if you buy against rent and invest' };
      if (cross > 0 && pts.length <= 60) chart.marks = [{ at: cross, label: 'Lines cross · year ' + cross }];
      return {
        main: better, kicker: `Better after ${plural(horizon / 12, 'year')}`, hero: better,
        sub: `${short(price)} home with ${pc(down * 100, 0)} down against ${rs(rent)} rent a month`,
        tiles: [["Buyer's wealth", rs(buy)], ["Renter's wealth", rs(renter)], ['Difference', rs(Math.abs(buy - renter))], ['EMI', rs(emi)], ['Home value then', rs(home)]],
        ring: null, chart, table: null,
        say: `${better === 'Buying' ? 'Buying' : 'Renting and investing the difference'} leaves you ${short(Math.abs(buy - renter))} richer after ${plural(horizon / 12, 'year')}.`,
        keep: `${short(price)} home vs ${short(rent)} rent → ${better === 'Buying' ? 'Buy' : 'Rent'}`,
        vals: { buy, rent: renter, gap: Math.abs(buy - renter), emi, home },
      };
    },
  });

  // ======================================================== Cost of delay
  REG({
    key: 'delay', name: 'Cost of delay', hint: 'Cost of delayed investing',
    words: 'delay wait start early late procrastinate sip later cost',
    ranges: { amount: [500, 200000, 500], rate: [4, 20, 0.5], years: [2, 40, 1], delay: [1, 120, 1] },
    compute(v) {
      const amount = above(v.amount, 0, 'Monthly SIP');
      const annual = P(need(v.rate, 'Expected return'));
      const months = monthsOf(v.years, 'Years to the goal');
      const delay = whole(v.delay, 'Months of delay', 1, 600);
      if (delay >= months) throw new Error('The delay must be shorter than the time to the goal.');
      const i = annual / 12;
      const now = growSip(amount, i, months), later = growSip(amount, i, months - delay), unit = growSip(1, i, months - delay).value;
      const cost = now.value - later.value;
      // month by month for the chart: the later SIP starts after the delay
      let a = 0, b = 0; const pts = [];
      for (let m = 1; m <= months; m++) {
        a = (a + amount) * (1 + i);
        if (m > delay) b = (b + amount) * (1 + i);
        if (m % 12 === 0 || m === months) pts.push([Math.ceil(m / 12), a, b]);
      }
      const t = thin(pts);
      return {
        main: cost, kicker: 'Waiting costs you', hero: rs(cost),
        sub: `${rs(amount)} a month for ${ym(months)}, starting ${ym(delay)} late`,
        tiles: [['Starting now', rs(now.value)], ['Starting later', rs(later.value)], ['SIP needed to catch up', rs(unit ? now.value / unit : 0)], ['Less put in by waiting', rs(now.invested - later.invested)]],
        ring: null,
        chart: { type: 'line', unit: 'money', labels: t.map(([p]) => 'Y' + p[0]), tips: t.map(([p]) => 'End of year ' + p[0]),
          series: [{ name: 'Start now', values: t.map(([p]) => p[1]), c: 1 }, { name: `Start ${ym(delay)} later`, values: t.map(([p]) => p[2]), c: 2 }], aria: 'Starting now against starting later' },
        table: null,
        say: `Waiting ${ym(delay)} puts in only ${short(now.invested - later.invested)} less but ends ${short(cost)} poorer.`,
        keep: `Delay ${ym(delay)} on ${short(amount)}/m → −${short(cost)}`,
        vals: { now: now.value, later: later.value, catch_up: now.value / unit, invested_now: now.invested, invested_later: later.invested },
      };
    },
  });

  // ======================================================== DDM
  REG({
    key: 'ddm', name: 'Dividend value', hint: "A share's value from dividends",
    words: 'ddm dividend share stock fair value intrinsic gordon growth',
    ranges: { d0: [0.5, 200, 0.5], r: [6, 20, 0.25], g: [0, 15, 0.25], g1: [0, 40, 0.5], n: [1, 20, 1], h: [1, 15, 0.5], g2: [0, 12, 0.25], price: [1, 10000, 1], eps: [0.5, 1000, 0.5] },
    compute(v) {
      const model = v.model, d0 = above(v.d0, 0, 'Dividend just paid'), r = P(need(v.r, 'Required return'));
      let val, d1, bars;
      if (model === 'gordon') {
        const g = P(need(v.g, 'Growth'));
        if (r <= g) throw new Error('The required return must be above the growth rate.');
        d1 = d0 * (1 + g); val = d1 / (r - g);
        bars = [['With no growth', d1 / r], ['Added by growth', val - d1 / r]];
      } else {
        const g1 = P(need(v.g1, 'Growth now')), g2 = P(need(v.g2, 'Long-run growth'));
        if (r <= g2) throw new Error('The required return must be above the long-run growth.');
        d1 = d0 * (1 + g1);
        if (model === 'two_stage') {
          const n = whole(v.n, 'Years of that growth', 1, 100);
          let d = d0; val = 0; bars = [];
          for (let t = 1; t <= n; t++) { d *= 1 + g1; const pv = d / Math.pow(1 + r, t); val += pv; bars.push(['Y' + t, pv]); }
          const pvT = d * (1 + g2) / (r - g2) / Math.pow(1 + r, n); val += pvT; bars.push(['After', pvT]);
          if (bars.length > 30) bars = [['Fast-growth years', val - pvT], ['After', pvT]];
        } else {
          const h = above(v.h, 0, 'H');
          const base = d0 * (1 + g2) / (r - g2), add = d0 * h * (g1 - g2) / (r - g2);
          val = base + add; bars = [['At long-run growth', base], ['Extra from growth now', add]];
        }
      }
      const vals = { d1, yield: d1 / val * 100 };
      const tiles = [['Next dividend', rs(d1, 2)], ['Dividend yield at this value', pc(vals.yield)]];
      if (v.price !== null && v.price > 0) {
        vals.mos = (val - v.price) / val * 100; tiles.push(['Margin of safety', pc(vals.mos)]);
        if (model === 'gordon') { vals.implied_r = (d1 / v.price + P(v.g)) * 100; tiles.push(['Return the price implies', pc(vals.implied_r)]); }
      }
      if (v.eps !== null && v.eps > 0) { vals.pvgo = val - v.eps / r; vals.pe = val / v.eps; tiles.push(['PVGO', rs(vals.pvgo, 2)], ['Justified P/E', fmt(vals.pe, 2)]); }
      const names = { gordon: 'steady growth', two_stage: 'two-stage growth', h: 'H-model' };
      return {
        main: val, kicker: 'Fair value per share', hero: rs(val, 2), sub: `Dividend ${rs(d0, 2)} now, ${names[model]}, required return ${pc(r * 100, 1)}`,
        tiles, ring: null,
        chart: { type: 'bars', unit: 'money', labels: bars.map((b) => b[0]), series: [{ name: 'Value today', values: bars.map((b) => b[1]), c: 1 }], aria: 'Where the value comes from' },
        table: null,
        say: `At a ${pc(r * 100, 1)} required return, future dividends are worth ${rs(val, 2)} a share today.`,
        keep: `DDM ${rs(d0, 2)} div → ${rs(val, 2)}`, vals,
      };
    },
  });

  // ======================================================== DCF
  REG({
    key: 'dcf', name: 'DCF valuation', hint: 'Value from future cash flows',
    words: 'dcf discounted cash flow valuation company business intrinsic value fcff fcfe terminal',
    ranges: { rate: [6, 20, 0.25], g: [0, 8, 0.25], multiple: [3, 30, 0.5], metric: [100, 100000, 100], net_debt: [-50000, 50000, 100], shares: [1, 10000, 1], price: [1, 10000, 1] },
    compute(v) {
      const rows = v.fcf.slice();
      rows.forEach((r, k) => { if (r.year === null) throw new Error(`Row ${k + 1}: enter the year.`); if (r.fcf === null) throw new Error(`Row ${k + 1}: enter the free cash flow.`); });
      if (!rows.length) throw new Error('Forecast free cash flows: enter at least 1 row.');
      rows.sort((a, b) => a.year - b.year);
      const rate = above(v.rate, 0, 'Discount rate') / 100;
      const firm = v.basis === 'fcff';
      let pvFlows = 0; const table = [], bars = [];
      for (const r of rows) { const df = 1 / Math.pow(1 + rate, r.year); pvFlows += r.fcf * df; table.push([fmt(r.year, 0), rs(r.fcf), fmt(df, 4), rs(r.fcf * df)]); bars.push(['Y' + fmt(r.year, 0), r.fcf * df]); }
      const last = rows[rows.length - 1];
      let tv;
      if (v.terminal === 'growth') {
        const g = P(need(v.g, 'Terminal growth'));
        if (rate <= g) throw new Error('The discount rate must be above the terminal growth.');
        tv = last.fcf * (1 + g) / (rate - g);
      } else tv = above(v.multiple, 0, 'Exit multiple') * above(v.metric, 0, 'EBITDA');
      const pvTv = tv / Math.pow(1 + rate, last.year), ev = pvFlows + pvTv;
      bars.push(['Terminal', pvTv]);
      const vals = { pv_flows: pvFlows, tv, pv_tv: pvTv, tv_share: ev ? pvTv / ev * 100 : 0 };
      const equity = firm ? ev - opt(v.net_debt, 0) : ev;
      const tiles = [['Forecast years, today', rs(pvFlows)], ['Terminal value, today', rs(pvTv)], ['Terminal share', pc(vals.tv_share, 1)]];
      if (firm) { vals.equity = equity; tiles.push(['Equity value', rs(equity)]); }
      let per = null;
      if (v.shares !== null && v.shares > 0) {
        per = equity / v.shares; vals.per_share = per; tiles.push(['Value per share', rs(per, 2)]);
        if (v.price !== null && v.price > 0) { vals.mos = (per - v.price) / per * 100; tiles.push(['Margin of safety', pc(vals.mos)]); }
      }
      return {
        main: ev, kicker: firm ? 'Enterprise value' : 'Equity value', hero: rs(ev, 2),
        sub: `${plural(rows.length, 'year')} of cash flows at ${pc(rate * 100, 2)}, terminal by ${v.terminal === 'growth' ? 'growth' : 'exit multiple'}`,
        tiles, ring: { label: 'Value split', parts: [{ name: 'Forecast years', value: Math.max(pvFlows, 0), c: 1 }, { name: 'Terminal value', value: Math.max(pvTv, 0), c: 2 }] },
        chart: { type: 'bars', unit: 'money', labels: bars.map((b) => b[0]), tips: bars.map((b) => (b[0] === 'Terminal' ? 'Terminal value, today' : 'Year ' + b[0].slice(1) + ', today')),
          series: [{ name: 'Present value', values: bars.map((b) => b[1]), c: 1 }], aria: 'Present value of each year and the terminal value' },
        table: { title: 'Discounted cash flows', head: ['Year', 'Free cash flow', 'Discount factor', 'Present value'], rows: table },
        say: `The cash flows are worth ${rs(ev)} today, ${pc(vals.tv_share, 0)} of it from the terminal value${per !== null ? `; ${rs(per, 2)} a share` : ''}.`,
        keep: `DCF @ ${pc(rate * 100, 1)} → ${rs(ev)}`, vals,
      };
    },
  });

  // ======================================================== WACC
  REG({
    key: 'wacc', name: 'Cost of capital', hint: 'WACC from equity and debt',
    words: 'wacc cost of capital discount rate hurdle rate company debt equity',
    ranges: { equity: [0, 100000, 100], debt: [0, 100000, 100], preferred: [0, 20000, 100], rf: [4, 10, 0.05], beta: [0.3, 2.5, 0.05], mrp: [3, 10, 0.25], ke: [6, 25, 0.1], kd: [5, 16, 0.1], tax: [0, 40, 0.01], kp: [5, 15, 0.1] },
    compute(v) {
      const e = notBelow(v.equity, 0, 'Equity'), d = notBelow(v.debt, 0, 'Debt'), p = notBelow(opt(v.preferred, 0), 0, 'Preference capital');
      const tax = P(need(v.tax, 'Tax rate')), kd = P(need(v.kd, 'Cost of debt'));
      const ke = v.ke_by === 'capm' ? P(need(v.rf, 'Risk-free rate')) + need(v.beta, 'Beta') * P(need(v.mrp, 'Market risk premium')) : P(need(v.ke, 'Cost of equity'));
      const kp = P(opt(v.kp, 0)), V = e + d + p;
      if (V <= 0) throw new Error('Give the values of equity and debt.');
      const parts = [['Equity', e / V * ke], ['Debt after tax', d / V * kd * (1 - tax)]];
      if (p) parts.push(['Preference', p / V * kp]);
      const wacc = parts.reduce((s, x) => s + x[1], 0);
      const vals = { ke: ke * 100, kd_after: kd * (1 - tax) * 100, we: e / V * 100, wd: d / V * 100 };
      const tiles = [['Cost of equity', pc(vals.ke)], ['Cost of debt after tax', pc(vals.kd_after)], ['Equity weight', pc(vals.we, 1)], ['Debt weight', pc(vals.wd, 1)]];
      if (p) { vals.wp = p / V * 100; tiles.push(['Preference weight', pc(vals.wp, 1)]); }
      return {
        main: wacc * 100, kicker: 'Cost of capital (WACC)', hero: pc(wacc * 100), sub: `${pc(vals.we, 0)} equity at ${pc(vals.ke)}, ${pc(vals.wd, 0)} debt at ${pc(vals.kd_after)} after tax`,
        tiles, ring: { label: 'Capital mix', parts: [{ name: 'Equity', value: e, c: 1 }, { name: 'Debt', value: d, c: 2 }].concat(p ? [{ name: 'Preference', value: p, c: 3 }] : []) },
        chart: { type: 'bars', unit: 'pct', labels: parts.map((x) => x[0]), series: [{ name: 'Adds to WACC', values: parts.map((x) => x[1] * 100), c: 1 }], aria: 'What each source of money adds to the WACC' },
        table: null,
        say: `Each rupee of capital costs ${pc(wacc * 100)} a year on average, after the tax saved on interest.`,
        keep: `WACC ${pc(wacc * 100)}`, vals,
      };
    },
  });

  // ======================================================== DuPont
  REG({
    key: 'dupont', name: 'DuPont ROE', hint: 'ROE decomposition',
    words: 'dupont roe return on equity margin turnover leverage roa ratio analysis',
    ranges: { net_income: [-5000, 20000, 10], sales: [100, 100000, 100], assets: [100, 100000, 100], equity: [100, 100000, 100], ebt: [0, 30000, 10], ebit: [0, 30000, 10] },
    compute(v) {
      const ni = need(v.net_income, 'Net income'), sales = above(v.sales, 0, 'Sales'), assets = above(v.assets, 0, 'Total assets'), equity = above(v.equity, 0, "Shareholders' equity");
      const roe = ni / equity * 100;
      const vals = { margin: ni / sales * 100, turnover: sales / assets, leverage: assets / equity, roa: ni / assets * 100 };
      const tiles = [['Profit margin', pc(vals.margin)], ['Asset turnover', fmt(vals.turnover, 2) + '×'], ['Equity multiplier', fmt(vals.leverage, 2) + '×'], ['Return on assets', pc(vals.roa)]];
      const labels = ['Profit margin', 'Return on assets', 'Return on equity'], ys = [vals.margin, vals.roa, roe];
      if (v.ebt && v.ebit) {
        vals.tax_burden = ni / v.ebt; vals.interest_burden = v.ebt / v.ebit; vals.ebit_margin = v.ebit / sales * 100;
        tiles.push(['Tax burden', fmt(vals.tax_burden, 2)], ['Interest burden', fmt(vals.interest_burden, 2)]);
        labels.unshift('EBIT margin'); ys.unshift(vals.ebit_margin);
      }
      return {
        main: roe, kicker: 'Return on equity', hero: pc(roe), sub: `${pc(vals.margin, 1)} margin × ${fmt(vals.turnover, 2)} turnover × ${fmt(vals.leverage, 2)} leverage`,
        tiles, ring: null,
        chart: { type: 'bars', unit: 'pct', labels, series: [{ name: 'Return', values: ys, c: 1 }], aria: 'Margins and returns step by step' },
        table: null,
        say: `Each ₹100 of sales leaves ${rs(vals.margin, 2)} profit; assets turn over ${fmt(vals.turnover, 2)} times and borrowing lifts it ${fmt(vals.leverage, 2)}×, giving ${pc(roe)} on equity.`,
        keep: `ROE ${pc(roe)}`, vals,
      };
    },
  });

  // ======================================================== Multiples
  REG({
    key: 'multiples', name: 'Fair P/E and P/B', hint: 'Justified P/E, P/B, growth',
    words: 'pe pb price earnings book multiple valuation sustainable growth pvgo ev ebitda',
    ranges: { roe: [5, 40, 0.5], payout: [0, 100, 1], r: [6, 20, 0.25], eps: [1, 500, 0.5], price: [1, 10000, 1], ev: [100, 1000000, 100], ebitda: [10, 100000, 10] },
    compute(v) {
      const roe = P(need(v.roe, 'ROE')), payout = P(need(v.payout, 'Dividend payout')), r = P(need(v.r, 'Required return'));
      const g = (1 - payout) * roe;
      if (r <= g) throw new Error('The required return must be above the sustainable growth (retention × ROE).');
      const vals = { pe_lead: payout / (r - g), pe_trail: payout * (1 + g) / (r - g), pb: (roe - g) / (r - g) };
      const tiles = [['Fair forward P/E', fmt(vals.pe_lead, 2)], ['Fair trailing P/E', fmt(vals.pe_trail, 2)], ['Fair P/B', fmt(vals.pb, 2)]];
      const labels = ['Forward P/E', 'Trailing P/E'], ys = [vals.pe_lead, vals.pe_trail];
      if (v.eps !== null && v.price !== null && v.eps > 0 && v.price > 0) {
        vals.pe_now = v.price / v.eps; vals.ey = v.eps / v.price * 100; vals.pvgo = v.price - v.eps / r;
        tiles.push(['P/E at the price', fmt(vals.pe_now, 2)], ['Earnings yield', pc(vals.ey)], ['PVGO', rs(vals.pvgo, 2)]);
        labels.push('P/E at price'); ys.push(vals.pe_now);
      }
      if (v.ev !== null && v.ebitda) { vals.ev_ebitda = v.ev / v.ebitda; tiles.push(['EV / EBITDA', fmt(vals.ev_ebitda, 2)]); }
      labels.push('P/B'); ys.push(vals.pb);
      return {
        main: g * 100, kicker: 'Sustainable growth', hero: pc(g * 100), sub: `ROE ${pc(roe * 100, 1)}, keeping ${pc((1 - payout) * 100, 0)} of profit, required ${pc(r * 100, 1)}`,
        tiles, ring: null,
        chart: { type: 'bars', unit: 'num', labels, series: [{ name: 'Multiple', values: ys, c: 1 }], aria: 'Fair multiples against the market' },
        table: null,
        say: `Keeping ${pc((1 - payout) * 100, 0)} of profit at ${pc(roe * 100, 1)} ROE grows earnings ${pc(g * 100)} a year, which justifies a P/E of ${fmt(vals.pe_lead, 1)}.`,
        keep: `Growth ${pc(g * 100)} · P/E ${fmt(vals.pe_lead, 1)}`, vals,
      };
    },
  });

  // ======================================================== Portfolio
  REG({
    key: 'portfolio', name: 'Portfolio risk', hint: 'Return and risk of a mix',
    words: 'portfolio asset allocation diversification risk return equity debt mix correlation',
    ranges: { rf: [0, 12, 0.05] },
    compute(v) {
      const assets = v.assets;
      if (assets.length < 2) throw new Error('Assets: enter at least 2 rows.');
      assets.forEach((a, k) => { for (const c of ['w', 'er', 'sd']) if (a[c] === null) throw new Error(`Row ${k + 1}: enter every column.`); if (!a.name) throw new Error(`Row ${k + 1}: enter the asset.`); });
      const names = assets.map((a) => a.name.trim());
      if (new Set(names).size !== names.length) throw new Error('Give each asset its own name.');
      const rho = {};
      for (const c of v.corr) {
        const a = String(c.a).trim(), b = String(c.b).trim();
        if (!names.includes(a) || !names.includes(b)) throw new Error(`Correlation ${a} with ${b}: name both as they appear among the assets.`);
        if (c.rho === null) throw new Error(`Correlation ${a} with ${b}: enter it.`);
        if (c.rho < -1 || c.rho > 1) throw new Error(`Correlation ${a} with ${b} must be from −1 to 1.`);
        rho[a + '|' + b] = rho[b + '|' + a] = c.rho;
      }
      const w = assets.map((a) => P(a.w)), er = assets.map((a) => P(a.er)), sd = assets.map((a) => P(a.sd));
      const total = M.sum(w);
      if (Math.abs(total - 1) > 1e-9) throw new Error(`The weights add up to ${fmt(total * 100, 2)}%, not 100%.`);
      const ret = w.reduce((s, x, k) => s + x * er[k], 0);
      let vr = 0;
      names.forEach((a, i) => names.forEach((b, j) => { vr += w[i] * w[j] * sd[i] * sd[j] * (i === j ? 1 : rho[a + '|' + b] || 0); }));
      const risk = Math.sqrt(vr);
      const avg = w.reduce((s, x, k) => s + x * sd[k], 0);
      const vals = { er: ret * 100, weighted_sd: avg * 100 };
      const tiles = [['Expected return', pc(ret * 100)], ['Average of the risks', pc(avg * 100)]];
      if (risk) { vals.div_ratio = avg / risk; tiles.push(['Diversification ratio', fmt(vals.div_ratio, 2)]); }
      if (v.rf !== null && risk) { vals.sharpe = (ret - P(v.rf)) / risk; tiles.push(['Sharpe ratio', fmt(vals.sharpe, 2)]); }
      let chart;
      if (names.length === 2) {
        const [s1, s2] = sd, c12 = (rho[names[0] + '|' + names[1]] || 0) * s1 * s2;
        const sdAt = (x) => Math.sqrt(Math.max(x * x * s1 * s1 + (1 - x) ** 2 * s2 * s2 + 2 * x * (1 - x) * c12, 0));
        const den = s1 * s1 + s2 * s2 - 2 * c12;
        let w1 = null;
        if (den) {
          w1 = (s2 * s2 - c12) / den;
          vals.mv_w1 = w1 * 100; vals.mv_sd = sdAt(w1) * 100; vals.mv_er = (w1 * er[0] + (1 - w1) * er[1]) * 100;
          tiles.push(['Lowest-risk mix', `${pc(vals.mv_w1, 1)} ${names[0]} · risk ${pc(vals.mv_sd)}`]);
        }
        const xs = [], rr = [], ss = [];
        for (let k = 0; k <= 20; k++) { const x = k / 20; xs.push(x * 100); rr.push((x * er[0] + (1 - x) * er[1]) * 100); ss.push(sdAt(x) * 100); }
        chart = { type: 'xy', unit: 'pct', xunit: 'pct', xs,
          series: [{ name: 'Expected return', values: rr, c: 1 }, { name: 'Risk (standard deviation)', values: ss, c: 2 }],
          dots: [{ at: w[0] * 100, y: risk * 100, label: `Your mix · risk ${pc(risk * 100)}` }, { at: w[0] * 100, y: ret * 100, label: `Your mix · return ${pc(ret * 100)}` }],
          aria: `Return and risk for every weight in ${names[0]}` };
        if (w1 !== null && w1 >= 0 && w1 <= 1) chart.marks = [{ at: w1 * 100, label: `Lowest risk · ${pc(w1 * 100, 1)} ${names[0]}` }];
      } else {
        chart = { type: 'bars', unit: 'pct', labels: names, series: [{ name: 'Expected return', values: er.map((x) => x * 100), c: 1 }, { name: 'Risk', values: sd.map((x) => x * 100), c: 2 }], aria: 'Return and risk of each asset' };
      }
      return {
        main: risk * 100, kicker: 'Portfolio risk (standard deviation)', hero: pc(risk * 100),
        sub: names.map((n, k) => `${pc(w[k] * 100, 0)} ${n}`).join(' · ') + ` · return ${pc(ret * 100)}`,
        tiles, ring: { label: 'Weights', parts: names.slice(0, 3).map((n, k) => ({ name: n, value: w[k], c: k + 1 })) },
        chart, table: { title: 'Assets', head: ['Asset', 'Weight', 'Return', 'Risk'], rows: names.map((n, k) => [n, pc(w[k] * 100, 1), pc(er[k] * 100), pc(sd[k] * 100)]) },
        say: `The mix expects ${pc(ret * 100)} a year with ${pc(risk * 100)} risk, less than the ${pc(avg * 100)} average because the assets do not move together.`,
        keep: `Portfolio ${pc(ret * 100, 1)} return · ${pc(risk * 100, 1)} risk`, vals,
      };
    },
  });

  // ======================================================== CAPM
  REG({
    key: 'capm', name: 'CAPM return', hint: 'Required return (CAPM)',
    words: 'capm beta required return expected return stock market risk premium alpha sml',
    ranges: { rf: [3, 10, 0.05], beta: [0, 3, 0.05], rm: [6, 20, 0.25], expected: [0, 40, 0.25], sm: [5, 30, 0.5], target_sd: [0, 40, 0.5] },
    compute(v) {
      const rf = P(need(v.rf, 'Risk-free rate')), beta = need(v.beta, 'Beta'), rm = P(need(v.rm, 'Market return'));
      const req = rf + beta * (rm - rf);
      const vals = { mrp: (rm - rf) * 100, premium: beta * (rm - rf) * 100 };
      const tiles = [['Market risk premium', pc(vals.mrp)], ["This asset's premium", pc(vals.premium)]];
      const hi = Math.max(2, Math.ceil((Math.max(beta, 0) * 1.25) * 4) / 4), lo = Math.min(0, Math.floor(beta * 4) / 4);
      const xs = []; for (let k = 0; k <= 20; k++) xs.push(lo + (hi - lo) * k / 20);
      const dots = [{ at: beta, y: req * 100, label: `Required ${pc(req * 100)} at beta ${fmt(beta, 2)}` }, { at: 1, y: rm * 100, label: 'Market' }];
      let say = `With beta ${fmt(beta, 2)}, the asset should earn ${pc(req * 100)} a year to pay for its risk.`;
      if (v.expected !== null) {
        const alpha = v.expected / 100 - req;
        vals.alpha = alpha * 100; vals.verdict = alpha > 0 ? 'above: undervalued' : alpha < 0 ? 'below: overvalued' : 'on the line';
        tiles.push(['Alpha', pc(vals.alpha)], ['On the line it is', vals.verdict]);
        dots.push({ at: beta, y: v.expected, label: `Your estimate ${pc(v.expected)}` });
        say += ` Your ${pc(v.expected)} is ${alpha > 0 ? 'above' : alpha < 0 ? 'below' : 'on'} the line.`;
      }
      if (v.target_sd !== null && v.sm !== null && v.sm > 0) {
        const wc = v.target_sd / v.sm; vals.cal_w = wc * 100; vals.cal_r = (rf + wc * (rm - rf)) * 100;
        tiles.push(['Share in the market fund', pc(vals.cal_w, 1)], ['…its return', pc(vals.cal_r)]);
      }
      return {
        main: req * 100, kicker: 'Return it should earn', hero: pc(req * 100), sub: `Risk-free ${pc(rf * 100)} + beta ${fmt(beta, 2)} × ${pc((rm - rf) * 100)} market premium`,
        tiles, ring: null,
        chart: { type: 'xy', unit: 'pct', xunit: 'num', xs, series: [{ name: 'Security market line', values: xs.map((b) => (rf + b * (rm - rf)) * 100), c: 1 }], dots, aria: 'Required return for each beta' },
        table: null, say, keep: `CAPM β ${fmt(beta, 2)} → ${pc(req * 100)}`, vals,
      };
    },
  });

  // ======================================================== Rebalance
  REG({
    key: 'rebalance', name: 'Rebalance holdings', hint: 'Rebalancing trades',
    words: 'rebalance asset allocation target buy sell drift portfolio equity debt gold',
    ranges: { new_money: [0, 1000000, 5000] },
    compute(v) {
      const rows = v.holdings;
      if (!rows.length) throw new Error('Holdings: enter at least 1 row.');
      rows.forEach((r, k) => { if (!r.name || r.value === null || r.target === null) throw new Error(`Row ${k + 1}: enter every column.`); });
      const nw = opt(v.new_money, 0);
      const tsum = rows.reduce((s, r) => s + P(r.target), 0);
      if (Math.abs(tsum - 1) > 1e-9) throw new Error(`The targets add up to ${fmt(tsum * 100, 2)}%, not 100%.`);
      const now = rows.reduce((s, r) => s + r.value, 0), total = now + nw;
      if (total <= 0) throw new Error('There is nothing to rebalance.');
      let moved = 0;
      const out = rows.map((r) => { const goal = total * P(r.target), trade = goal - r.value; moved += Math.abs(trade); return { name: r.name, value: r.value, pct: now ? r.value / now * 100 : 0, target: r.target, goal, trade }; });
      const big = out.reduce((a, b) => (Math.abs(b.trade) > Math.abs(a.trade) ? b : a));
      const trades = out.filter((o) => Math.abs(o.trade) >= 0.5);
      return {
        main: total, kicker: 'Total after new money', hero: rs(total), sub: `${rs(now)} now + ${rs(nw)} new money across ${plural(rows.length, 'holding')}`,
        tiles: [['Buying and selling in all', rs(moved)]].concat(out.slice(0, 5).map((o) => [o.name, (o.trade >= 0 ? 'Buy ' : 'Sell ') + rs(Math.abs(o.trade))])),
        ring: null,
        chart: { type: 'bars', unit: 'money', labels: out.map((o) => o.name), tips: out.map((o) => `${o.name}: ${pc(o.pct, 1)} now, ${pc(o.target, 1)} target`),
          series: [{ name: 'Now', values: out.map((o) => o.value), c: 1 }, { name: 'At target', values: out.map((o) => o.goal), c: 2 }], aria: 'Value now against value at target for each holding' },
        table: { title: 'Trades to reach the targets', head: ['Holding', 'Value now', 'Share now', 'Target', 'Value at target', 'Buy (+) or sell (−)'],
          rows: out.map((o) => [o.name, rs(o.value), pc(o.pct), pc(o.target), rs(o.goal), rs(o.trade)]) },
        say: trades.length ? `The biggest move: ${big.trade >= 0 ? 'buy' : 'sell'} ${rs(Math.abs(big.trade))} of ${big.name} to get back to ${pc(big.target, 0)}.` : 'Your holdings are already on target.',
        keep: `Rebalance ${short(total)} · move ${short(moved)}`, vals: { turnover: moved },
      };
    },
  });
})();
