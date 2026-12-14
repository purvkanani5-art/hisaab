// m_c.js: statistics, risk, bonds and derivatives calculators (ported from pb/calc/{stats,risk,bonds,derivatives}.py)
(() => {
  const num = (v, d = 2) => fmt(v, d);
  const need = (v, what) => { if (v === null || v === undefined || !isFinite(v)) throw new Error(`Enter ${what}.`); return v; };
  const pos = (v, what) => { need(v, what); if (!(v > 0)) throw new Error(`${what[0].toUpperCase() + what.slice(1)} must be more than zero.`); return v; };
  const rate = (v, def = null) => (v === null || v === undefined ? def : v / 100);
  const range = (a, b, n) => Array.from({ length: n }, (_, i) => a + (b - a) * i / (n - 1));

  // engine's solve(): Newton from a guess with a numerical slope, else a scan for a sign change and bisection
  const solve = (f, lo, hi, guess, what) => {
    let x = guess;
    newton: for (let i = 0; i < 80; i++) {
      const fx = f(x), h = Math.max(Math.abs(x), 1) * 1e-7, d = (f(x + h) - fx) / h;
      if (!isFinite(fx) || !isFinite(d) || d === 0) break newton;
      const nx = x - fx / d;
      if (!(lo < nx && nx < hi)) break newton;
      if (Math.abs(nx - x) <= 1e-13 * Math.max(Math.abs(nx), 1)) return nx;
      x = nx;
    }
    const pts = new Set([lo, hi]);
    for (let n = -999; n < 1001; n += 5) pts.add(n / 1000);
    for (let n = 11; n < 101; n++) { pts.add(n / 10); pts.add(n); }
    const grid = [...pts].filter((p) => p >= lo && p <= hi).sort((a, b) => a - b);
    let px = null, pf = null;
    for (const g of grid) {
      const fg = f(g);
      if (!isFinite(fg)) { px = pf = null; continue; }
      if (fg === 0) return g;
      if (pf !== null && pf !== 0 && (pf > 0) !== (fg > 0)) return M.root(f, px, g);
      px = g; pf = fg;
    }
    throw new Error(`No value of ${what} solves this. Check the inputs.`);
  };

  // ------------------------------------------------------------------ stats helpers (Excel definitions)
  const median = (xs) => { const s = [...xs].sort((a, b) => a - b), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
  const pctInc = (xs, p) => {
    if (!(p >= 0 && p <= 1)) throw new Error('The percentile must be from 0 to 100.');
    const s = [...xs].sort((a, b) => a - b), rank = (s.length - 1) * p, lo = Math.floor(rank), fr = rank - lo;
    return lo + 1 >= s.length ? s[s.length - 1] : s[lo] + fr * (s[lo + 1] - s[lo]);
  };
  const cov = (xs, ys, sample = true) => { const mx = M.mean(xs), my = M.mean(ys); return M.sum(xs.map((x, i) => (x - mx) * (ys[i] - my))) / (xs.length - (sample ? 1 : 0)); };
  const chain = (rs) => rs.reduce((g, r) => g * (1 + r), 1);
  const drawdown = (idx) => {
    let pk = 0, worst = 0, wp = 0, wt = 0;
    idx.forEach((v, i) => { if (v > idx[pk]) pk = i; const dd = v / idx[pk] - 1; if (dd < worst) { worst = dd; wp = pk; wt = i; } });
    let rec = null; for (let i = wt + 1; i < idx.length; i++) if (idx[i] >= idx[wp]) { rec = i; break; }
    return [worst, wp, wt, rec];
  };
  const bell = (mu, sd, n = 61) => { const xs = range(mu - 4 * sd, mu + 4 * sd, n); return { xs, ys: xs.map((x) => M.npdf((x - mu) / sd) / sd) }; };

  // ================================================================== stats_one
  REG({
    key: 'stats_one', name: 'Average and spread', hint: 'Mean, median, SD, quartiles',
    words: 'average spread standard deviation std dev variance median mode quartile percentile returns statistics',
    ranges: { target: [-20, 20, 0.5], percentile: [1, 99, 1], z_of: [-50, 50, 0.1], chebyshev_k: [1.1, 5, 0.1] },
    compute(v) {
      const xs = v.data.map((r) => r.x).filter((x) => x !== null);
      const n = xs.length;
      if (!n) throw new Error('Enter at least one value.');
      const m = M.mean(xs), med = median(xs), mn = Math.min(...xs), mx = Math.max(...xs);
      const cnt = new Map(); xs.forEach((x) => cnt.set(x, (cnt.get(x) || 0) + 1));
      const best = Math.max(...cnt.values()), mode = best > 1 ? xs.find((x) => cnt.get(x) === best) : null;
      const q1 = pctInc(xs, 0.25), q3 = pctInc(xs, 0.75);
      const vals = { median: med, q1, q3, iqr: q3 - q1, range: mx - mn };
      const tiles = [['Middle value (median)', num(med, 4)]];
      let s = null;
      if (n >= 2) {
        s = M.sdS(xs);
        Object.assign(vals, { var_s: M.varS(xs), sd_s: s, sd_p: M.sdP(xs), se: s / Math.sqrt(n) });
        tiles.push(['Standard deviation', num(s, 4)], ['SD, whole population', num(M.sdP(xs), 4)]);
      }
      tiles.push(['Middle half (Q1 to Q3)', `${num(q1, 3)} to ${num(q3, 3)}`], ['Lowest · highest', `${num(mn, 2)} · ${num(mx, 2)}`]);
      tiles.push(['Most common', mode === null ? 'none (no repeats)' : num(mode, 4)]);
      if (n >= 3 && s) { const sk = n / ((n - 1) * (n - 2)) * M.sum(xs.map((x) => ((x - m) / s) ** 3)); vals.skew = sk; tiles.push(['Lopsidedness (skew)', num(sk, 4)]); }
      if (n >= 4 && s) {
        const four = M.sum(xs.map((x) => ((x - m) / s) ** 4));
        vals.kurt = n * (n + 1) / ((n - 1) * (n - 2) * (n - 3)) * four - 3 * (n - 1) ** 2 / ((n - 2) * (n - 3));
        tiles.push(['Fat tails (excess kurtosis)', num(vals.kurt, 4)]);
      }
      const target = v.target === null ? 0 : v.target;
      if (n >= 2) {
        const semi = M.sum(xs.filter((x) => x < target).map((x) => (x - target) ** 2)) / (n - 1);
        vals.semideviation = Math.sqrt(semi);
        tiles.push([`Downside SD below ${num(target, 2)}`, num(Math.sqrt(semi), 4)]);
      }
      if (v.percentile !== null) { vals.percentile = pctInc(xs, v.percentile / 100); tiles.push([`${num(v.percentile, 0)}th percentile`, num(vals.percentile, 4)]); }
      if (v.z_of !== null && n >= 2 && s > 0) { vals.z = (v.z_of - m) / s; tiles.push([`z-score of ${num(v.z_of, 2)}`, num(vals.z, 4)]); }
      if (v.chebyshev_k !== null && v.chebyshev_k > 1) { vals.chebyshev = (1 - 1 / v.chebyshev_k ** 2) * 100; tiles.push([`At least within ${num(v.chebyshev_k, 1)} SD`, pc(vals.chebyshev)]); }
      return {
        main: m, kicker: 'Average (mean)', hero: num(m, 4),
        sub: `${plural(n, 'value')} · total ${num(M.sum(xs), 2)}`,
        tiles: tiles.slice(0, 8), ring: null,
        chart: {
          type: 'bars', labels: xs.map((_, i) => String(i + 1)), tips: xs.map((_, i) => `Value ${i + 1}`),
          series: [{ name: 'Value', values: xs, c: 1 }], stacked: false, unit: 'num',
          hline: [{ y: m, label: `Average ${num(m, 2)}` }], aria: 'Each value with the average line',
        },
        table: null,
        say: s === null ? `The average of the ${plural(n, 'value')} is ${num(m, 2)}.`
          : `The values average ${num(m, 2)}; a typical value is about ${num(s, 2)} away from that.`,
        keep: `Mean ${num(m, 2)} · SD ${s === null ? '—' : num(s, 2)} · n ${n}`, vals,
      };
    },
  });

  // ================================================================== stats_two
  REG({
    key: 'stats_two', name: 'Correlation and trend line', hint: 'Correlation, slope, R squared',
    words: 'correlation regression beta trend line slope relationship two series scatter forecast',
    ranges: { x0: [-10, 10, 0.1] },
    compute(v) {
      const rows = v.data.filter((r) => r.x !== null && r.y !== null);
      if (rows.length < 3) throw new Error('Enter at least three pairs.');
      const xs = rows.map((r) => r.x), ys = rows.map((r) => r.y), n = xs.length;
      const vx = M.varS(xs), vy = M.varS(ys);
      if (vx === 0) throw new Error('X does not vary, so there is no line to fit.');
      const c = cov(xs, ys), slope = c / vx, icpt = M.mean(ys) - slope * M.mean(xs);
      const corr = vy !== 0 ? c / Math.sqrt(vx * vy) : 0, r2 = corr * corr;
      const sse = M.sum(xs.map((x, i) => (ys[i] - icpt - slope * x) ** 2)), steyx = Math.sqrt(sse / (n - 2));
      const se = steyx / Math.sqrt(vx * (n - 1));
      const vals = { cov_s: c, cov_p: cov(xs, ys, false), slope, intercept: icpt, r2, steyx, mean_x: M.mean(xs), mean_y: M.mean(ys) };
      const tiles = [['Slope: Y per 1 of X', num(slope, 4)], ['Intercept', num(icpt, 4)], ['R squared', num(r2, 4)], ['Typical miss (STEYX)', num(steyx, 4)]];
      if (se !== 0) { vals.t_slope = slope / se; tiles.push([`t of the slope (${n - 2} df)`, num(vals.t_slope, 2)]); }
      if (v.x0 !== null) { vals.forecast = icpt + slope * v.x0; tiles.push([`Forecast Y at X = ${num(v.x0, 2)}`, num(vals.forecast, 4)]); }
      const strength = Math.abs(corr) >= 0.8 ? 'strongly' : Math.abs(corr) >= 0.5 ? 'moderately' : 'weakly';
      return {
        main: corr, kicker: 'Correlation', hero: num(corr, 4), sub: `${plural(n, 'pair')} · Y ≈ ${num(icpt, 3)} + ${num(slope, 3)} × X`,
        tiles, ring: null,
        chart: { type: 'scatter', points: xs.map((x, i) => ({ x, y: ys[i] })), fit: { a: icpt, b: slope }, unit: 'num', xunit: 'num', series: [{ name: 'Pairs', values: ys, c: 1 }], aria: 'Each pair with the fitted line' },
        table: null,
        say: `X and Y move ${corr >= 0 ? 'together' : 'opposite'} ${strength}: the line explains ${pc(r2 * 100, 1)} of how Y varies, and Y changes by ${num(slope, 3)} for each 1 of X.`,
        keep: `Correl ${num(corr, 3)} · slope ${num(slope, 3)}`, vals,
      };
    },
  });

  // ================================================================== scenarios
  REG({
    key: 'scenarios', name: 'Expected value', hint: 'Weighted outcome of scenarios',
    words: 'expected value probability scenarios best worst case weighted average outcome risk',
    ranges: {},
    compute(v) {
      const rows = v.data.filter((r) => r.p !== null && r.x !== null);
      if (rows.length < 2) throw new Error('Enter at least two scenarios.');
      const ps = rows.map((r) => r.p / 100), total = M.sum(ps);
      if (Math.abs(total - 1) > 1e-9) throw new Error(`The probabilities add up to ${pc(total * 100)}, not 100%.`);
      if (ps.some((p) => p < 0)) throw new Error('A probability cannot be negative.');
      const ev = M.sum(rows.map((r, i) => ps[i] * r.x)), vr = M.sum(rows.map((r, i) => ps[i] * (r.x - ev) ** 2)), sd = Math.sqrt(vr);
      const names = rows.map((r, i) => r.label || String(i + 1));
      const vals = { var: vr, sd }; if (ev !== 0) vals.cv = sd / Math.abs(ev);
      return {
        main: ev, kicker: 'Expected outcome', hero: num(ev, 2), sub: `Weighted over ${plural(rows.length, 'scenario')}`,
        tiles: [['Spread (standard deviation)', num(sd, 4)], ['Variance', num(vr, 4)], ['Risk per unit (CV)', ev !== 0 ? num(sd / Math.abs(ev), 4) : '—'],
          ['Best · worst outcome', `${num(Math.max(...rows.map((r) => r.x)), 2)} · ${num(Math.min(...rows.map((r) => r.x)), 2)}`]],
        ring: { label: 'Chances', parts: rows.map((r, i) => ({ name: names[i], value: ps[i] * 100, c: (i % 3) + 1 })) },
        chart: { type: 'bars', labels: names, tips: names.map((nm, i) => `${nm} · ${pc(ps[i] * 100, 0)} chance`), series: [{ name: 'Outcome', values: rows.map((r) => r.x), c: 1 }], stacked: false, unit: 'num', hline: [{ y: ev, label: `Expected ${num(ev, 2)}` }], aria: 'Outcome of each scenario with the expected value' },
        table: { title: 'Each scenario', head: ['', 'Chance', 'Outcome', 'Chance × outcome'], rows: rows.map((r, i) => [names[i], pc(ps[i] * 100), num(r.x, 2), num(ps[i] * r.x, 2)]) },
        say: `Weighing each outcome by its chance gives ${num(ev, 2)}, with a typical swing of ±${num(sd, 2)}.`,
        keep: `EV ${num(ev, 2)} · SD ${num(sd, 2)}`, vals,
      };
    },
  });

  // ================================================================== normal
  REG({
    key: 'normal', name: 'Bell curve odds', hint: 'Normal probabilities and intervals',
    words: 'normal distribution bell curve probability z score confidence interval chance',
    ranges: { mean: [-100, 100, 0.5], sd: [0.1, 50, 0.1], x: [-10, 10, 0.01], x2: [-10, 10, 0.01], p: [0.1, 99.9, 0.1], confidence: [50, 99.9, 0.1], n: [1, 10000, 1] },
    compute(v) {
      const mu = v.mean === null ? 0 : v.mean, sd = v.sd === null ? 1 : v.sd;
      if (!(sd > 0)) throw new Error('The standard deviation must be more than zero.');
      const { xs, ys } = bell(mu, sd);
      const chart = { type: 'xy', xs, xunit: 'num', unit: 'num', series: [{ name: 'Density', values: ys, c: 1 }], aria: 'Bell curve with the shaded probability' };
      let R;
      if (v.mode === 'prob') {
        const x = need(v.x, 'the value'), z = (x - mu) / sd, below = M.ncdf(z);
        chart.shade = { from: xs[0], to: x, label: `${pc(below * 100)} below` };
        chart.marks = [{ at: x, label: num(x, 2) }];
        R = { main: below * 100, kicker: `Chance of being below ${num(x, 2)}`, hero: pc(below * 100), sub: `${num(x, 2)} is ${num(z, 3)} SD from the mean`,
          tiles: [[`Chance above ${num(x, 2)}`, pc((1 - below) * 100)], ['z', num(z, 4)], ['Height of the curve there', num(M.npdf(z) / sd, 6)]],
          say: `With mean ${num(mu, 2)} and SD ${num(sd, 2)}, ${pc(below * 100)} of outcomes fall below ${num(x, 2)}.`,
          keep: `P(X<${num(x, 2)}) ${pc(below * 100)}`, vals: { above: (1 - below) * 100, z, pdf: M.npdf(z) / sd } };
      } else if (v.mode === 'between') {
        const a = need(v.x, 'the value'), b = need(v.x2, 'the second value'), lo = Math.min(a, b), hi = Math.max(a, b);
        const p = M.ncdf((hi - mu) / sd) - M.ncdf((lo - mu) / sd);
        chart.shade = { from: lo, to: hi, label: `${pc(p * 100)} between` };
        R = { main: p * 100, kicker: `Chance between ${num(lo, 2)} and ${num(hi, 2)}`, hero: pc(p * 100), sub: `Mean ${num(mu, 2)} · SD ${num(sd, 2)}`,
          tiles: [['Chance outside', pc((1 - p) * 100)], ['Low end in SD', num((lo - mu) / sd, 4)], ['High end in SD', num((hi - mu) / sd, 4)]],
          say: `${pc(p * 100)} of outcomes land between ${num(lo, 2)} and ${num(hi, 2)}.`,
          keep: `P(${num(lo, 2)}<X<${num(hi, 2)}) ${pc(p * 100)}`, vals: { outside: (1 - p) * 100 } };
      } else if (v.mode === 'value') {
        const p = rate(need(v.p, 'the probability'));
        if (!(p > 0 && p < 1)) throw new Error('The probability must be between 0 and 100% (not either end).');
        const z = M.ninv(p), x = mu + z * sd;
        chart.shade = { from: xs[0], to: x, label: `${pc(p * 100)} below` };
        chart.marks = [{ at: x, label: num(x, 3) }];
        R = { main: x, kicker: `Value with ${pc(p * 100)} below it`, hero: num(x, 4), sub: `${num(z, 4)} SD from the mean`,
          tiles: [['z', num(z, 4)], ['Chance above it', pc((1 - p) * 100)]],
          say: `${pc(p * 100)} of outcomes are below ${num(x, 3)}.`, keep: `${pc(p * 100, 1)} point ${num(x, 3)}`, vals: { z } };
      } else {
        const c = rate(need(v.confidence, 'the confidence'));
        if (!(c > 0 && c < 1)) throw new Error('Confidence must be between 0 and 100%.');
        const n = v.n === null ? 1 : Math.round(v.n);
        if (n < 1) throw new Error('The sample size must be at least 1.');
        const z = M.ninv((1 + c) / 2), half = z * sd / Math.sqrt(n);
        chart.shade = { from: mu - half, to: mu + half, label: `${pc(c * 100, 1)} range` };
        R = { main: half, kicker: `${pc(c * 100, 1)} range: mean ±`, hero: num(half, 4), sub: `${num(mu - half, 3)} to ${num(mu + half, 3)} · sample of ${fmt(n)}`,
          tiles: [['Lower limit', num(mu - half, 4)], ['Upper limit', num(mu + half, 4)], ['z (two-sided)', num(z, 4)]],
          say: `With ${pc(c * 100, 1)} confidence the true mean lies within ±${num(half, 3)} of ${num(mu, 2)}.`,
          keep: `${pc(c * 100, 0)} CI ±${num(half, 3)}`, vals: { lo: mu - half, hi: mu + half, z } };
      }
      return Object.assign(R, { ring: null, chart, table: null });
    },
  });

  // ================================================================== prices
  const PER = { 252: 'daily (trading days)', 365: 'daily', 52: 'weekly', 12: 'monthly', 4: 'quarterly', 1: 'yearly' };
  REG({
    key: 'prices', name: 'Volatility and drawdown', hint: 'Risk from a price history',
    words: 'volatility drawdown nav price history fall from peak calmar risk mutual fund stock',
    ranges: {},
    compute(v) {
      const rows = v.data.filter((r) => r.date && r.price !== null).sort((a, b) => dnum(a.date) - dnum(b.date));
      if (rows.length < 3) throw new Error('Enter at least three prices.');
      const p = +v.per_year, prices = rows.map((r) => r.price), dates = rows.map((r) => r.date);
      if (prices.some((x) => x <= 0)) throw new Error('Every price must be more than zero.');
      const rs = prices.slice(1).map((b, i) => b / prices[i] - 1);
      const days = dnum(dates[dates.length - 1]) - dnum(dates[0]), total = prices[prices.length - 1] / prices[0];
      const sd = M.sdS(rs), vol = sd * Math.sqrt(p) * 100;
      const cagr = days > 0 ? total ** (365 / days) - 1 : null;
      const [dd, pk, tr, rec] = drawdown(prices);
      const now = prices[prices.length - 1] / Math.max(...prices) - 1;
      const vals = { total: (total - 1) * 100, vol_period: sd * 100, mean_period: M.mean(rs) * 100, max_dd: dd * 100, current_dd: now * 100, best: Math.max(...rs) * 100, worst: Math.min(...rs) * 100 };
      if (cagr !== null) vals.cagr = cagr * 100;
      const tiles = [['Biggest fall from a high', pc(dd * 100)], ['Total return', pc((total - 1) * 100)]];
      if (cagr !== null) tiles.push(['Yearly growth (CAGR)', pc(cagr * 100)]);
      if (dd < 0) {
        tiles.push(['Fall dates', `${dshow(dates[pk])} → ${dshow(dates[tr])}`], ['Back to the high', rec !== null ? dshow(dates[rec]) : 'not yet']);
        if (cagr !== null) { vals.calmar = cagr / -dd; tiles.push(['Calmar (CAGR ÷ fall)', num(cagr / -dd, 2)]); }
      }
      tiles.push(['Below the high now', pc(now * 100)]);
      const chart = { type: 'line', labels: dates.map(dshow), series: [{ name: 'Price', values: prices, c: 1 }], unit: 'money', aria: 'Price over time with the largest fall shaded' };
      if (dd < 0) { chart.shade = { from: pk, to: tr, label: `Largest fall ${pc(dd * 100, 1)}` }; chart.marks = [{ at: tr, label: `Low ${pc(dd * 100, 1)}` }]; }
      return {
        main: vol, kicker: 'Yearly volatility', hero: pc(vol), sub: `${fmt(rs.length)} ${PER[p] || ''} returns · ${dshow(dates[0])} to ${dshow(dates[dates.length - 1])}`,
        tiles: tiles.slice(0, 6), ring: null, chart,
        table: { title: 'Period returns', head: ['Date', 'Price', 'Return'], rows: rows.map((r, i) => [dshow(r.date), num(r.price, 2), i ? pc(rs[i - 1] * 100) : '']) },
        say: `Returns swing about ${pc(vol, 1)} a year; the worst fall from a high was ${pc(-dd * 100, 1)}${dd < 0 ? (rec !== null ? `, recovered by ${dshow(dates[rec])}` : ', not yet recovered') : ''}.`,
        keep: `Vol ${pc(vol, 1)} · max fall ${pc(dd * 100, 1)}`, vals,
      };
    },
  });

  // ================================================================== performance
  REG({
    key: 'performance', name: 'Sharpe, alpha, beta', hint: 'Fund vs benchmark ratios',
    words: 'sharpe sortino alpha beta fund performance benchmark nifty tracking error risk adjusted return mutual fund',
    ranges: { rf: [0, 12, 0.05], mar: [0, 20, 0.25] },
    compute(v) {
      const rows = v.data.filter((r) => r.rp !== null);
      if (rows.length < 3) throw new Error('Enter at least three periods.');
      const p = +v.per_year, rfA = rate(need(v.rf, 'the risk-free rate')), marA = rate(v.mar, rfA);
      const rp = rows.map((r) => r.rp / 100), hasB = rows.every((r) => r.rb !== null);
      if (!hasB && rows.some((r) => r.rb !== null)) throw new Error('Give the benchmark for every period, or for none.');
      const rb = hasB ? rows.map((r) => r.rb / 100) : [], n = rp.length;
      const prf = (a) => (1 + a) ** (1 / p) - 1, rf = prf(rfA), mar = prf(marA);
      const sp = M.sdS(rp), vol = sp * Math.sqrt(p), ann = chain(rp) ** (p / n) - 1, excess = (M.mean(rp) - rf) * p;
      const sharpe = vol ? excess / vol : 0;
      const ddDev = Math.sqrt(M.sum(rp.map((x) => Math.min(0, x - mar) ** 2)) / n) * Math.sqrt(p);
      const idx = [1]; rp.forEach((x) => idx.push(idx[idx.length - 1] * (1 + x)));
      const [mdd] = drawdown(idx);
      const vals = { ann: ann * 100, vol: vol * 100, downside: ddDev * 100, max_dd: mdd * 100 };
      const tiles = [['Yearly return', pc(ann * 100)], ['Yearly volatility', pc(vol * 100)]];
      if (ddDev) { vals.sortino = (M.mean(rp) - mar) * p / ddDev; tiles.push(['Sortino (downside only)', num(vals.sortino, 2)]); }
      if (mdd < 0) vals.calmar = ann / -mdd;
      let say = `Each 1% of risk earned ${num(sharpe, 2)}% above the risk-free rate.`;
      const chart = { type: 'line', labels: ['Start', ...rows.map((r, i) => r.period || String(i + 1))], unit: 'money', series: [{ name: 'Portfolio', values: idx.map((x) => 100 * x), c: 1 }], aria: 'Growth of ₹100 in the portfolio and the benchmark' };
      if (hasB) {
        const vb = M.varS(rb);
        if (vb === 0) throw new Error('The benchmark does not vary, so beta cannot be worked out.');
        const beta = cov(rp, rb) / vb, corr = sp ? cov(rp, rb) / (sp * Math.sqrt(vb)) : 0, sb = Math.sqrt(vb) * Math.sqrt(p);
        const annB = chain(rb) ** (p / n) - 1, alpha = (M.mean(rp) - (rf + beta * (M.mean(rb) - rf))) * p;
        const active = rp.map((a, i) => a - rb[i]), te = M.sdS(active) * Math.sqrt(p);
        const m2 = rfA + sharpe * sb;
        const cap = (up) => {
          const ix = rb.map((b, i) => i).filter((i) => (up ? rb[i] > 0 : rb[i] < 0));
          if (!ix.length) return null;
          const k = ix.length, gp = chain(ix.map((i) => rp[i])) ** (p / k) - 1, gb = chain(ix.map((i) => rb[i])) ** (p / k) - 1;
          return gb !== 0 ? gp / gb : null;
        };
        Object.assign(vals, { beta, alpha: alpha * 100, corr, r2: corr * corr, te: te * 100, m2: m2 * 100, m2_alpha: (m2 - ((M.mean(rb) - rf) * p + rfA)) * 100, ann_b: annB * 100, vol_b: sb * 100 });
        if (beta) vals.treynor = excess / beta * 100;
        if (te) vals.ir = M.mean(active) * p / te;
        const up = cap(true), down = cap(false);
        if (up !== null) vals.up = up * 100;
        if (down !== null) vals.down = down * 100;
        tiles.push(['Alpha (yearly)', pc(alpha * 100)], ['Beta', num(beta, 2)]);
        if (te) tiles.push(['Information ratio', num(vals.ir, 2)]);
        if (up !== null && down !== null) tiles.push(['Up · down capture', `${pc(up * 100, 0)} · ${pc(down * 100, 0)}`]);
        const ib = [1]; rb.forEach((x) => ib.push(ib[ib.length - 1] * (1 + x)));
        chart.series.push({ name: 'Benchmark', values: ib.map((x) => 100 * x), c: 2 });
        say = `Each 1% of risk earned ${num(sharpe, 2)}% above the risk-free rate; after allowing for its beta of ${num(beta, 2)}, the portfolio ${alpha >= 0 ? 'beat' : 'trailed'} the benchmark by ${pc(Math.abs(alpha) * 100)} a year.`;
      } else tiles.push(['Biggest fall', pc(mdd * 100)]);
      return {
        main: sharpe, kicker: 'Sharpe ratio', hero: num(sharpe, 2), sub: `${plural(n, 'period')} · risk-free ${pc(rfA * 100)}`,
        tiles: tiles.slice(0, 6), ring: null, chart, table: null, say,
        keep: `Sharpe ${num(sharpe, 2)}${hasB ? ` · α ${pc(vals.alpha, 1)} · β ${num(vals.beta, 2)}` : ''}`, vals,
      };
    },
  });

  // ================================================================== ratios
  REG({
    key: 'ratios', name: 'Sharpe from summary', hint: 'Sharpe, Treynor, alpha, M²',
    words: 'sharpe treynor jensen alpha capm m2 sortino information ratio cfa summary figures',
    ranges: { rp: [-10, 40, 0.1], sp: [1, 60, 0.1], rf: [0, 12, 0.05], beta: [0, 3, 0.01], rm: [-10, 30, 0.1], sm: [1, 50, 0.1], dd: [1, 40, 0.1], mar: [0, 20, 0.25], te: [0.5, 20, 0.1] },
    compute(v) {
      const rp = rate(need(v.rp, 'the portfolio return')), rf = rate(need(v.rf, 'the risk-free rate')), sp = rate(pos(v.sp, 'the portfolio standard deviation'));
      const sharpe = (rp - rf) / sp, vals = {}, tiles = [];
      const beta = v.beta, rm = v.rm, sm = v.sm;
      const bars = [['Your return', rp * 100]];
      if (beta !== null && beta !== 0) { vals.treynor = (rp - rf) / beta * 100; tiles.push(['Treynor (per unit beta)', pc(vals.treynor)]); }
      if (beta !== null && rm !== null) {
        const req = rf + beta * (rm / 100 - rf);
        vals.capm = req * 100; vals.alpha = (rp - req) * 100;
        tiles.push(['CAPM required return', pc(req * 100)], ["Jensen's alpha", pc(vals.alpha)]);
        bars.push(['CAPM required', req * 100]);
      }
      if (sm !== null && sm > 0) {
        const m2 = rf + sharpe * sm / 100; vals.m2 = m2 * 100; tiles.push(['M² (at market risk)', pc(m2 * 100)]); bars.push(['M²', m2 * 100]);
        if (rm !== null) { vals.m2_alpha = (m2 - rm / 100) * 100; vals.sharpe_m = (rm / 100 - rf) / (sm / 100); tiles.push(["Market's Sharpe", num(vals.sharpe_m, 4)]); }
      }
      if (rm !== null) bars.push(['Market', rm]);
      if (v.dd !== null && v.dd > 0) { const mar = rate(v.mar, rf); vals.sortino = (rp - mar) / (v.dd / 100); tiles.push(['Sortino', num(vals.sortino, 4)]); }
      if (v.te !== null && v.te > 0 && rm !== null) { vals.ir = (rp - rm / 100) / (v.te / 100); tiles.push(['Information ratio', num(vals.ir, 4)]); }
      return {
        main: sharpe, kicker: 'Sharpe ratio', hero: num(sharpe, 4), sub: `${pc(rp * 100)} return · ${pc(sp * 100)} risk · risk-free ${pc(rf * 100)}`,
        tiles: tiles.slice(0, 6), ring: null,
        chart: bars.length > 1 ? { type: 'bars', labels: bars.map((b) => b[0]), series: [{ name: 'Return', values: bars.map((b) => b[1]), c: 1 }], stacked: false, unit: 'pct', hline: [{ y: rf * 100, label: `Risk-free ${pc(rf * 100)}` }], aria: 'Your return against CAPM, M² and the market' } : null,
        table: null,
        say: `Each 1% of risk earns ${num(sharpe, 2)}% over the risk-free rate${vals.alpha !== undefined ? `, and the return is ${pc(Math.abs(vals.alpha))} ${vals.alpha >= 0 ? 'above' : 'below'} what its beta calls for` : ''}.`,
        keep: `Sharpe ${num(sharpe, 2)}${vals.alpha !== undefined ? ` · α ${pc(vals.alpha, 2)}` : ''}`, vals,
      };
    },
  });

  // ================================================================== var
  REG({
    key: 'var', name: 'Value at risk', hint: 'Value at Risk',
    words: 'value at risk var expected shortfall cvar worst loss downside risk portfolio confidence',
    ranges: { amount: [10000, 100000000, 10000], confidence: [50, 99.9, 0.5], days: [1, 252, 1], mean: [-10, 30, 0.5], sd: [1, 60, 0.5] },
    compute(v) {
      const amount = pos(v.amount, 'the amount'), c = rate(need(v.confidence, 'the confidence'));
      if (!(c >= 0.5 && c < 1)) throw new Error('Confidence must be from 50% to just under 100%.');
      const days = v.days === null ? 1 : v.days;
      if (!(days > 0)) throw new Error('The holding period must be more than zero.');
      let R;
      if (v.method === 'parametric') {
        const mu = rate(need(v.mean, 'the expected return')), sd = rate(pos(v.sd, 'the standard deviation'));
        const h = days / +v.basis, mh = mu * h, sh = sd * Math.sqrt(h), z = M.ninv(c);
        const vr = -(mh - z * sh), es = -(mh - sh * M.npdf(z) / (1 - c));
        const { xs, ys } = bell(mh * amount, sh * amount);
        R = { main: vr * amount, vals: { var_pct: vr * 100, es: es * amount, z, prob: (1 - c) * 100 }, es, vr,
          chart: { type: 'xy', xs, xunit: 'money', unit: 'num', series: [{ name: 'Chance of this gain or loss', values: ys.map((y) => y * amount / 100), c: 1 }],
            shade: { from: xs[0], to: -vr * amount, label: `Worst ${pc((1 - c) * 100, 1)}` }, marks: [{ at: -vr * amount, label: `VaR ${short(vr * amount)}` }], aria: 'Spread of possible gains and losses with the loss tail shaded' },
          sub: `${short(amount)} · ${pc(c * 100, 1)} confidence · ${plural(days, 'day')} (normal returns)` };
      } else {
        const rs = v.returns.map((r) => r.r).filter((x) => x !== null).map((x) => x / 100);
        if (rs.length < 10) throw new Error('Enter at least ten past returns.');
        const q = pctInc(rs, 1 - c), tail = rs.filter((x) => x <= q), sc = Math.sqrt(days);
        const vr = -q * sc, es = -M.mean(tail) * sc;
        const lo = Math.min(...rs), hi = Math.max(...rs), nb = Math.min(12, Math.max(5, Math.round(Math.sqrt(rs.length) * 2)));
        const w = (hi - lo) / nb || 1, inT = Array(nb).fill(0), out = Array(nb).fill(0);
        rs.forEach((x) => { const b = Math.min(nb - 1, Math.floor((x - lo) / w)); (x <= q ? inT : out)[b]++; });
        const labels = Array.from({ length: nb }, (_, i) => pc((lo + w * (i + 0.5)) * 100, 1));
        R = { main: vr * amount, vals: { var_pct: vr * 100, es: es * amount, n: rs.length, prob: (1 - c) * 100 }, es, vr,
          chart: { type: 'bars', labels, tips: labels.map((_, i) => `${pc((lo + w * i) * 100, 2)} to ${pc((lo + w * (i + 1)) * 100, 2)}`), stacked: true, unit: 'num',
            series: [{ name: 'Losses at or beyond VaR', values: inT, c: 2 }, { name: 'Other periods', values: out, c: 1 }], aria: 'How often each return happened, with the loss tail picked out' },
          sub: `${short(amount)} · ${pc(c * 100, 1)} confidence · from ${plural(rs.length, 'past return')}${days !== 1 ? ` · scaled to ${fmt(days)} periods` : ''}` };
      }
      return {
        main: R.main, kicker: `Loss not exceeded ${pc(c * 100, 1)} of the time`, hero: rs(R.main), sub: R.sub,
        tiles: [['As a share of the amount', pc(R.vr * 100)], ['Average loss when worse (shortfall)', rs(R.es * amount)], ['Chance of a bigger loss', pc((1 - c) * 100, 1)]],
        ring: null, chart: R.chart, table: null,
        say: `On ${short(amount)}, the loss over ${plural(days, v.method === 'parametric' ? 'day' : 'period')} should stay under ${short(R.main)} with ${pc(c * 100, 0)} confidence; in the worst ${pc((1 - c) * 100, 0)} of cases it averages ${short(R.es * amount)}.`,
        keep: `VaR ${pc(c * 100, 0)} ${short(R.main)} on ${short(amount)}`, vals: R.vals,
      };
    },
  });

  // ================================================================== safety_first
  REG({
    key: 'safety_first', name: 'Safest portfolio', hint: "Roy's safety-first choice",
    words: 'safety first roy minimum return shortfall threshold choose portfolio least risk cfa',
    ranges: { threshold: [0, 15, 0.25] },
    compute(v) {
      const th = rate(need(v.threshold, 'the minimum return'));
      const rows = v.data.filter((r) => r.er !== null && r.sd !== null);
      if (!rows.length) throw new Error('Enter at least one portfolio.');
      const sc = rows.map((r) => { if (r.sd <= 0) throw new Error(`${r.name}: the standard deviation must be more than zero.`); return (r.er / 100 - th) / (r.sd / 100); });
      let bi = 0; sc.forEach((s, i) => { if (s > sc[bi]) bi = i; });
      const best = rows[bi], short_ = M.ncdf(-sc[bi]) * 100, names = rows.map((r, i) => r.name || String(i + 1));
      return {
        main: String(best.name), kicker: 'Least likely to fall short', hero: names[bi], sub: `Minimum return ${pc(th * 100)} · ${plural(rows.length, 'portfolio')} compared`,
        tiles: [['Its safety-first ratio', num(sc[bi], 4)], ['Its chance of falling short', pc(short_)], ['Its return · risk', `${pc(best.er)} · ${pc(best.sd)}`]],
        ring: null,
        chart: { type: 'bars', labels: names, tips: names.map((nm, i) => `${nm}: ${pc(M.ncdf(-sc[i]) * 100, 1)} chance below ${pc(th * 100, 1)}`), series: [{ name: 'Safety-first ratio', values: sc, c: 1 }], stacked: false, unit: 'num', aria: 'Safety-first ratio of each portfolio' },
        table: { title: 'Every portfolio', head: ['', 'Expected return', 'Risk (SD)', 'Ratio', 'Chance below'], rows: rows.map((r, i) => [names[i], pc(r.er), pc(r.sd), num(sc[i], 4), pc(M.ncdf(-sc[i]) * 100)]) },
        say: `${names[bi]} has the smallest chance (${pc(short_, 1)}) of earning less than ${pc(th * 100, 1)}, assuming normal returns.`,
        keep: `Safety-first: ${names[bi]} (${pc(short_, 1)} short)`, vals: { sfr: sc[bi], shortfall: short_ },
      };
    },
  });

  // ================================================================== bond (Excel PRICE / YIELD / DURATION)
  const ymd = (s) => { const [y, m, d] = String(s).split('-').map(Number); return { y, m, d }; };
  const mdays = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  const dn = (o) => Date.UTC(o.y, o.m - 1, o.d) / 864e5;
  const addM = (o, k) => { const t = o.m - 1 + k, y = o.y + Math.floor(t / 12), m = ((t % 12) + 12) % 12 + 1; return { y, m, d: Math.min(o.d, mdays(y, m)) }; };
  const lastFeb = (o) => o.m === 2 && o.d === mdays(o.y, 2);
  const d360us = (a, b) => { let d1 = a.d, d2 = b.d; if (lastFeb(a) && lastFeb(b)) d2 = 30; if (lastFeb(a)) d1 = 30; if (d2 === 31 && d1 >= 30) d2 = 30; if (d1 === 31) d1 = 30; return (b.y - a.y) * 360 + (b.m - a.m) * 30 + (d2 - d1); };
  const d360e = (a, b) => (b.y - a.y) * 360 + (b.m - a.m) * 30 + (Math.min(b.d, 30) - Math.min(a.d, 30));
  const makeBond = (settle, maturity, rate_, red, f, basis) => {
    const S = ymd(settle), Mt = ymd(maturity);
    if (dn(S) >= dn(Mt)) throw new Error('Settlement must be before maturity.');
    const step = 12 / f, eom = Mt.d === mdays(Mt.y, Mt.m);
    let k = 0, ncd = Mt, pcd;
    for (;;) {
      pcd = addM(Mt, -step * (k + 1));
      if (eom) pcd = { ...pcd, d: mdays(pcd.y, pcd.m) };
      if (dn(pcd) <= dn(S)) break;
      k++; ncd = pcd;
    }
    const N = k + 1;
    let E, A, DSC;
    if (basis === '0') { E = 360 / f; A = d360us(pcd, S); DSC = E - A; }
    else if (basis === '4') { E = 360 / f; A = d360e(pcd, S); DSC = d360e(S, ncd); }
    else { E = basis === '1' ? dn(ncd) - dn(pcd) : (basis === '2' ? 360 : 365) / f; A = dn(S) - dn(pcd); DSC = dn(ncd) - dn(S); }
    const cpn = 100 * rate_ / f;
    const price = (y) => {
      if (N === 1) { const t = (E - A) / E; return (red + cpn) / (1 + t * y / f) - cpn * A / E; }
      const vv = 1 + y / f, fr = DSC / E; let pv = red / vv ** (N - 1 + fr);
      for (let j = 1; j <= N; j++) pv += cpn / vv ** (j - 1 + fr);
      return pv - cpn * A / E;
    };
    const accrued = cpn * A / E;
    const yieldFrom = (clean) => {
      if (N === 1) {
        const base = clean / 100 + A / E * rate_ / f;
        return ((red / 100 + rate_ / f) - base) / base * f * E / (E - A);
      }
      return solve((q) => price(q) - clean, -0.99 * f, 10, rate_ + 0.01, 'the yield');
    };
    const measures = (y) => {
      const vv = 1 + y / f, fr = DSC / E; let pvs = 0, wt = 0, cv = 0;
      for (let j = 1; j <= N; j++) {
        const cf = cpn + (j === N ? red : 0), per = j - 1 + fr, pv = cf / vv ** per;
        pvs += pv; wt += per / f * pv; cv += pv * per * (per + 1);
      }
      const mac = wt / pvs; return [mac, mac / vv, cv / (pvs * vv * vv * f * f)];
    };
    return { N, price, accrued, yieldFrom, measures, settle, maturity };
  };
  REG({
    key: 'bond', name: 'Bond price and yield', hint: 'Price, YTM, duration',
    words: 'bond price yield ytm g-sec government security ncd debenture coupon duration accrued interest clean dirty',
    ranges: { coupon: [0, 15, 0.05], ytm: [0.5, 20, 0.01], price: [50, 150, 0.01], redemption: [90, 120, 0.5], face: [1000, 10000000, 1000], shift_bp: [-300, 300, 5], call_price: [95, 110, 0.5] },
    compute(v) {
      if (!v.settlement || !v.maturity) throw new Error('Enter the settlement and maturity dates.');
      const red = v.redemption === null ? 100 : v.redemption, face = v.face === null ? 100 : v.face;
      if (!(red > 0) || !(face > 0)) throw new Error('Redemption and face value must be more than zero.');
      const f = +v.frequency, cr = rate(need(v.coupon, 'the coupon rate'));
      const b = makeBond(v.settlement, v.maturity, cr, red, f, v.basis);
      let clean, y;
      if (v.solve === 'price') { y = rate(need(v.ytm, 'the yield')); clean = b.price(y); }
      else { clean = pos(v.price, 'the price'); y = b.yieldFrom(clean); }
      const acc = b.accrued, [mac, mod, conv] = b.measures(y), dirty = clean + acc;
      const vals = { accrued: acc, dirty, invoice: dirty * face / 100, current: cr * 100 / clean * 100, mac, mod, conv, pvbp: mod * dirty / 10000, coupons: b.N };
      if (v.solve === 'price') vals.ytm = y * 100; else vals.price = clean;
      const tiles = [['Accrued interest', num(acc, 4)], ['Price with interest (dirty)', num(dirty, 4)], [`You pay for ${short(face)} face`, rs(dirty * face / 100, 2)],
        ['Duration (Macaulay · modified)', `${num(mac, 2)} y · ${num(mod, 2)}`]];
      if (v.shift_bp !== null) {
        const dy = v.shift_bp / 10000;
        vals.est = (-mod * dy + conv * dy * dy / 2) * 100;
        vals.exact = ((b.price(y + dy) + acc) / dirty - 1) * 100;
        tiles.push([`If yield moves ${v.shift_bp > 0 ? '+' : ''}${fmt(v.shift_bp)} bp`, pc(vals.exact)]);
      }
      if (v.call_date) {
        if (!(dnum(v.settlement) < dnum(v.call_date) && dnum(v.call_date) < dnum(v.maturity))) throw new Error('The call date must fall between settlement and maturity.');
        const cp = v.call_price === null ? 100 : v.call_price;
        const ytc = makeBond(v.settlement, v.call_date, cr, cp, f, v.basis).yieldFrom(clean);
        vals.ytc = ytc * 100; vals.ytw = Math.min(ytc, y) * 100;
        tiles.push(['Yield to call · worst', `${pc(ytc * 100)} · ${pc(vals.ytw)}`]);
      }
      tiles.push(['Current yield', pc(vals.current)]);
      const lo = Math.max(y - 0.03, 0.001), xs = range(lo, y + 0.03, 41);
      const chart = { type: 'xy', xs: xs.map((q) => q * 100), xunit: 'pct', unit: 'num', series: [{ name: 'Clean price', values: xs.map((q) => b.price(q)), c: 1 }],
        dots: [{ at: y * 100, y: clean, label: `${num(clean, 2)} at ${pc(y * 100)}` }], hline: [{ y: red, label: `Redemption ${num(red, 0)}` }], aria: 'Clean price at each yield, with this bond marked' };
      const isP = v.solve === 'price';
      return {
        main: isP ? clean : y * 100, kicker: isP ? 'Clean price per ₹100' : 'Yield to maturity', hero: isP ? num(clean, 4) : pc(y * 100, 4),
        sub: `${pc(cr * 100)} coupon · ${dshow(v.settlement)} to ${dshow(v.maturity)} · ${plural(b.N, 'coupon')} left · ${isP ? `at ${pc(y * 100)} yield` : `at price ${num(clean, 4)}`}`,
        tiles: tiles.slice(0, 6), ring: null, chart, table: null,
        say: `${isP ? `At a ${pc(y * 100)} yield the bond is worth ₹${num(clean, 2)} per ₹100` : `At ₹${num(clean, 2)} per ₹100 the bond yields ${pc(y * 100)} a year`}; a 1% rise in yields cuts its price by about ${pc(mod, 1)}.`,
        keep: isP ? `Bond ${pc(cr * 100, 2)} @ ${pc(y * 100, 2)} → ${num(clean, 2)}` : `Bond ${pc(cr * 100, 2)} @ ${num(clean, 2)} → ${pc(y * 100, 2)}`, vals,
      };
    },
  });

  // ================================================================== zero
  REG({
    key: 'zero', name: 'Zero-coupon bond', hint: 'Price or yield, no coupons',
    words: 'zero coupon bond deep discount strips price yield maturity',
    ranges: { face: [1000, 10000000, 1000], years: [0.5, 30, 0.5], yield: [0.5, 15, 0.05], price: [1000, 10000000, 500] },
    compute(v) {
      const face = pos(v.face, 'the face value'), yrs = pos(v.years, 'the years to maturity'), m = +v.compounding;
      let price, y;
      if (v.solve === 'price') { y = rate(need(v.yield, 'the yield')); price = face / (1 + y / m) ** (m * yrs); }
      else { price = pos(v.price, 'the price'); y = m * ((face / price) ** (1 / (m * yrs)) - 1); }
      const mod = yrs / (1 + y / m), isP = v.solve === 'price';
      const lo = Math.max(y - 0.04, 0.001), xs = range(lo, y + 0.04, 41);
      return {
        main: isP ? price : y * 100, kicker: isP ? 'Price today' : 'Yield a year', hero: isP ? rs(price, 2) : pc(y * 100, 4),
        sub: `${rs(face)} paid back in ${num(yrs, 1)} years · ${m === 2 ? 'half-yearly' : 'yearly'} compounding`,
        tiles: [['Discount (face − price)', rs(face - price, 2)], ['Duration', `${num(yrs, 2)} years`], ['Modified duration', num(mod, 4)], [isP ? 'Yield' : 'Price', isP ? pc(y * 100) : rs(price, 2)]],
        ring: { label: 'Paid back', parts: [{ name: 'Price paid', value: price, c: 1 }, { name: 'Interest earned', value: Math.max(face - price, 0), c: 2 }] },
        chart: { type: 'xy', xs: xs.map((q) => q * 100), xunit: 'pct', unit: 'money', series: [{ name: 'Price', values: xs.map((q) => face / (1 + q / m) ** (m * yrs)), c: 1 }], dots: [{ at: y * 100, y: price, label: `${short(price)} at ${pc(y * 100)}` }], aria: 'Price at each yield' },
        table: null,
        say: `Paying ${short(price)} today for ${short(face)} in ${num(yrs, 1)} years earns ${pc(y * 100)} a year.`,
        keep: `Zero ${short(face)} ${num(yrs, 1)}y @ ${pc(y * 100, 2)} → ${short(price)}`, vals: { discount: face - price, mac: yrs, mod },
      };
    },
  });

  // ================================================================== curve
  REG({
    key: 'curve', name: 'Spot and forward rates', hint: 'Yield curve, bootstrapping',
    words: 'yield curve spot rate zero rate forward rate bootstrapping par yield term structure discount factor',
    ranges: { from_year: [0, 29, 1], to_year: [1, 30, 1] },
    compute(v) {
      const rows = v.curve.filter((r) => r.year !== null && r.rate !== null).sort((a, b) => a.year - b.year);
      if (!rows.length) throw new Error('Enter at least one rate.');
      if (rows.some((r, i) => r.year !== i + 1)) throw new Error('Give one rate for each year: 1, 2, 3 … with no gaps.');
      let spots = [], pars = [];
      if (v.given === 'par') {
        rows.forEach((r, i) => { const c = r.rate / 100, pvc = M.sum(spots.map((s, k) => c / (1 + s) ** (k + 1))); spots.push(((1 + c) / (1 - pvc)) ** (1 / (i + 1)) - 1); });
        pars = rows.map((r) => r.rate / 100);
      } else {
        spots = rows.map((r) => r.rate / 100);
        pars = spots.map((_, n) => { const dfs = spots.slice(0, n + 1).map((s, k) => 1 / (1 + s) ** (k + 1)); return (1 - dfs[n]) / M.sum(dfs); });
      }
      const fwd = spots.map((s, n) => (n ? (1 + s) ** (n + 1) / (1 + spots[n - 1]) ** n - 1 : s));
      const last = spots[spots.length - 1] * 100, vals = {}, tiles = [];
      if (v.from_year !== null && v.to_year !== null) {
        const a = Math.trunc(v.from_year), b = Math.trunc(v.to_year);
        if (!(a >= 0 && a < b && b <= spots.length)) throw new Error(`Choose years with 0 ≤ from < to ≤ ${spots.length}.`);
        const gb = (1 + spots[b - 1]) ** b, ga = a ? (1 + spots[a - 1]) ** a : 1;
        vals.fwd_ab = ((gb / ga) ** (1 / (b - a)) - 1) * 100;
        tiles.push([`Rate locked from year ${a} to ${b}`, pc(vals.fwd_ab)]);
      }
      tiles.push(['Year 1 spot', pc(spots[0] * 100)], [`Year ${spots.length} ${v.given === 'par' ? 'par yield' : 'par yield (worked out)'}`, pc(pars[pars.length - 1] * 100)],
        [`₹1 due in year ${spots.length} is worth today`, rs(1 / (1 + spots[spots.length - 1]) ** spots.length, 4)]);
      const labels = spots.map((_, i) => `Year ${i + 1}`);
      return {
        main: last, kicker: `Spot (zero) rate, year ${spots.length}`, hero: pc(last, 4), sub: `From ${v.given === 'par' ? 'par yields' : 'spot rates'} for ${plural(spots.length, 'year')}`,
        tiles, ring: null,
        chart: { type: 'line', labels, series: [{ name: 'Spot rate', values: spots.map((s) => s * 100), c: 1 }, { name: 'One-year forward', values: fwd.map((s) => s * 100), c: 2 }], unit: 'pct', aria: 'Spot and one-year forward rates by year' },
        table: { title: 'The curve', head: ['', 'Par yield', 'Spot rate', 'Forward (that year)', 'Discount factor'], rows: spots.map((s, i) => [labels[i], pc(pars[i] * 100, 4), pc(s * 100, 4), pc(fwd[i] * 100, 4), num(1 / (1 + s) ** (i + 1), 6)]) },
        say: `Money locked for ${plural(spots.length, 'year')} earns ${pc(last, 2)} a year${vals.fwd_ab !== undefined ? `; the rates imply ${pc(vals.fwd_ab, 2)} a year from year ${Math.trunc(v.from_year)} to ${Math.trunc(v.to_year)}` : ''}.`,
        keep: `Spot ${spots.length}y ${pc(last, 2)}${vals.fwd_ab !== undefined ? ` · fwd ${pc(vals.fwd_ab, 2)}` : ''}`, vals,
      };
    },
  });

  // ================================================================== derivatives helpers
  const years = (v) => (v.time_in === 'days' ? pos(v.days, 'the days to expiry') / 365 : pos(v.years, 'the years to expiry'));
  const cont = (v, key) => { const r = v[key] === null ? 0 : v[key] / 100; return v.rate_type === 'annual' ? Math.log(1 + r) : r; };
  const tlabel = (v, t) => (v.time_in === 'days' ? plural(v.days, 'day') : `${num(t, 2)} years`);
  const bs = (s, k, t, r, q, sg) => {
    const st = sg * Math.sqrt(t), d1 = (Math.log(s / k) + (r - q + sg * sg / 2) * t) / st, d2 = d1 - st;
    const dq = Math.exp(-q * t), dr = Math.exp(-r * t), N = M.ncdf, pdf = M.npdf(d1), decay = -s * dq * pdf * sg / (2 * Math.sqrt(t));
    return { d1, d2, call: s * dq * N(d1) - k * dr * N(d2), put: k * dr * N(-d2) - s * dq * N(-d1), delta_c: dq * N(d1), delta_p: dq * (N(d1) - 1),
      gamma: dq * pdf / (s * st), vega: s * dq * pdf * Math.sqrt(t) / 100,
      theta_c: (decay - r * k * dr * N(d2) + q * s * dq * N(d1)) / 365, theta_p: (decay + r * k * dr * N(-d2) - q * s * dq * N(-d1)) / 365,
      rho_c: k * t * dr * N(d2) / 100, rho_p: -k * t * dr * N(-d2) / 100 };
  };

  // ================================================================== black_scholes
  REG({
    key: 'black_scholes', name: 'Option value (Black-Scholes)', hint: 'Call, put, Greeks, IV',
    words: 'option price call put nifty options greeks delta theta vega implied volatility iv black scholes',
    ranges: { spot: [10, 50000, 1], strike: [10, 50000, 1], years: [0.02, 5, 0.01], days: [1, 730, 1], r: [0, 15, 0.05], q: [0, 10, 0.05], vol: [1, 100, 0.5], market: [0.05, 5000, 0.05] },
    compute(v) {
      const s = pos(v.spot, 'the spot price'), k = pos(v.strike, 'the strike'), t = years(v), r = cont(v, 'r'), q = cont(v, 'q');
      const iv = v.solve === 'iv';
      const kind = iv ? v.option : 'call';
      const sg = iv ? solve((x) => bs(s, k, t, r, q, x)[kind] - pos(v.market, 'the market price'), 0.0001, 10, 0.3, 'the volatility') : rate(pos(v.vol, 'the volatility'));
      const g = bs(s, k, t, r, q, sg);
      const vals = { put: g.put, d1: g.d1, d2: g.d2, delta_c: g.delta_c, delta_p: g.delta_p, gamma: g.gamma, vega: g.vega, theta_c: g.theta_c, theta_p: g.theta_p, rho_c: g.rho_c };
      if (iv) vals.iv = sg * 100;
      const show = iv ? kind : 'call';
      const xs = range(s * 0.6, s * 1.4, 41);
      return {
        main: g.call, kicker: iv ? 'Implied volatility' : 'Call option value', hero: iv ? pc(sg * 100) : rs(g.call, 2),
        sub: `Spot ${rs(s, 2)} · strike ${rs(k, 2)} · ${tlabel(v, t)} · volatility ${pc(sg * 100, 1)}`,
        tiles: [iv ? ['Call value', rs(g.call, 2)] : ['Put value', rs(g.put, 2)], iv ? ['Put value', rs(g.put, 2)] : ['Delta call · put', `${num(g.delta_c, 3)} · ${num(g.delta_p, 3)}`],
          ['Time decay a day (call · put)', `${rs(g.theta_c, 3)} · ${rs(g.theta_p, 3)}`], ['Vega (per 1% volatility)', rs(g.vega, 3)], ['Gamma', num(g.gamma, 5)]],
        ring: null,
        chart: { type: 'xy', xs, xunit: 'money', unit: 'money', series: [{ name: `${show === 'call' ? 'Call' : 'Put'} value now`, values: xs.map((x) => bs(x, k, t, r, q, sg)[show]), c: 1 }, { name: 'Value at expiry', values: xs.map((x) => (show === 'call' ? Math.max(x - k, 0) : Math.max(k - x, 0))), c: 2, dash: true }],
          dots: [{ at: s, y: g[show], label: `Now ${rs(g[show], 2)}` }], marks: [{ at: k, label: `Strike ${rs(k, 0)}` }], aria: 'Option value against the share price, with the value at expiry dashed' },
        table: null,
        say: iv ? `A ${kind} priced at ${rs(v.market, 2)} implies the market expects ${pc(sg * 100, 1)} yearly volatility.` : `The call is worth ${rs(g.call, 2)} and the put ${rs(g.put, 2)}; the call moves about ${num(g.delta_c, 2)} for each ₹1 in the share.`,
        keep: iv ? `IV ${pc(sg * 100, 1)} (${kind} ${rs(v.market, 2)})` : `BS call ${rs(g.call, 2)} · put ${rs(g.put, 2)}`, vals,
      };
    },
  });

  // ================================================================== binomial
  const tree = (s, k, t, r, q, sg, n, call, am) => {
    const dt = t / n, u = Math.exp(sg * Math.sqrt(dt)), d = 1 / u, a = Math.exp((r - q) * dt), p = (a - d) / (u - d);
    if (!(p > 0 && p < 1)) throw new Error('These inputs give no valid risk-neutral probability; use more steps.');
    const disc = Math.exp(-r * dt), pay = (x) => (call ? Math.max(x - k, 0) : Math.max(k - x, 0));
    let vals = Array.from({ length: n + 1 }, (_, j) => pay(s * u ** (n - j) * d ** j)), early = 0;
    for (let st = n - 1; st >= 0; st--) {
      const nx = [];
      for (let j = 0; j <= st; j++) {
        let c = disc * (p * vals[j] + (1 - p) * vals[j + 1]);
        if (am) { const ex = pay(s * u ** (st - j) * d ** j); if (ex > c) { early++; c = ex; } }
        nx.push(c);
      }
      vals = nx;
    }
    return { value: vals[0], u, d, p, early };
  };
  REG({
    key: 'binomial', name: 'Option value (binomial)', hint: 'American or European tree',
    words: 'binomial tree american option early exercise put call crr european',
    ranges: { spot: [10, 50000, 1], strike: [10, 50000, 1], years: [0.02, 5, 0.01], days: [1, 730, 1], r: [0, 15, 0.05], q: [0, 10, 0.05], vol: [1, 100, 0.5], steps: [1, 500, 1] },
    compute(v) {
      const s = pos(v.spot, 'the spot price'), k = pos(v.strike, 'the strike'), t = years(v), r = cont(v, 'r'), q = cont(v, 'q'), sg = rate(pos(v.vol, 'the volatility'));
      const n = Math.round(need(v.steps, 'the steps'));
      if (n < 1 || n > 500) throw new Error('Steps must be from 1 to 500.');
      const call = v.option === 'call', am = v.style === 'american', T = tree(s, k, t, r, q, sg, n, call, am);
      const vals = { u: T.u, d: T.d, p: T.p }; if (am) vals.early = T.early;
      const kind = `${am ? 'American' : 'European'} ${call ? 'call' : 'put'}`;
      const xs = range(s * 0.6, s * 1.4, 33), cv = xs.map((x) => { try { return tree(x, k, t, r, q, sg, n, call, am).value; } catch (e) { return null; } });
      return {
        main: T.value, kicker: `${kind} value`, hero: rs(T.value, 2), sub: `Spot ${rs(s, 2)} · strike ${rs(k, 2)} · ${tlabel(v, t)} · ${plural(n, 'step')}`,
        tiles: [['Up move each step', `× ${num(T.u, 4)}`], ['Down move each step', `× ${num(T.d, 4)}`], ['Chance of an up move', num(T.p, 4)], ...(am ? [['Points where exercising early wins', fmt(T.early)]] : [])],
        ring: null,
        chart: { type: 'xy', xs, xunit: 'money', unit: 'money', series: [{ name: `${kind} value now`, values: cv, c: 1 }, { name: 'Value at expiry', values: xs.map((x) => (call ? Math.max(x - k, 0) : Math.max(k - x, 0))), c: 2, dash: true }], dots: [{ at: s, y: T.value, label: `Now ${rs(T.value, 2)}` }], aria: 'Option value against the share price, with the value at expiry dashed' },
        table: null,
        say: `Working back through a ${n}-step tree, the ${kind} is worth ${rs(T.value, 2)}${am ? (T.early ? `; exercising early pays at ${plural(T.early, 'point')} in the tree` : '; early exercise never pays here') : ''}.`,
        keep: `${kind} ${rs(T.value, 2)} (${n} steps)`, vals,
      };
    },
  });

  // ================================================================== parity
  REG({
    key: 'parity', name: 'Put-call parity', hint: 'Check or find call, put, spot',
    words: 'put call parity arbitrage synthetic option mispricing',
    ranges: { call: [0.05, 5000, 0.05], put: [0.05, 5000, 0.05], spot: [10, 50000, 1], strike: [10, 50000, 1], years: [0.02, 5, 0.01], days: [1, 730, 1], r: [0, 15, 0.05], q: [0, 10, 0.05] },
    compute(v) {
      const k = pos(v.strike, 'the strike'), t = years(v), r = cont(v, 'r'), q = cont(v, 'q'), miss = v.find;
      const pvk = k * Math.exp(-r * t), sa = Math.exp(-q * t);
      let c = miss !== 'call' ? need(v.call, 'the call price') : 0, p = miss !== 'put' ? need(v.put, 'the put price') : 0, s = miss !== 'spot' ? need(v.spot, 'the spot price') : 0;
      let main, kicker, trade = null;
      if (miss === 'call') { c = p + s * sa - pvk; main = c; kicker = 'Call value by parity'; }
      else if (miss === 'put') { p = c - s * sa + pvk; main = p; kicker = 'Put value by parity'; }
      else if (miss === 'spot') { s = (c - p + pvk) / sa; main = s; kicker = 'Spot price implied'; }
      else {
        main = c - p - (s * sa - pvk); kicker = 'Mispricing (call side − put side)';
        trade = Math.abs(main) < 0.005 ? 'none: the prices agree with parity' : main > 0 ? 'sell the call, buy the put and the share, borrow PV(K)' : 'buy the call, sell the put and the share, lend PV(K)';
      }
      const vals = { pvk }; if (trade) vals.trade = trade;
      return {
        main, kicker, hero: rs(Math.abs(main) < 0.005 ? 0 : main, 2), sub: `Strike ${rs(k, 2)} · ${tlabel(v, t)} · call ${rs(c, 2)} · put ${rs(p, 2)} · spot ${rs(s, 2)}`,
        tiles: [['Strike in today’s money', rs(pvk, 2)], ['Call + strike today', rs(c + pvk, 2)], ['Put + share', rs(p + s * sa, 2)], ...(trade ? [['Trade', trade]] : [])],
        ring: null,
        chart: { type: 'bars', labels: ['Call + strike today', 'Put + share'], series: [{ name: 'Value', values: [c + pvk, p + s * sa], c: 1 }], stacked: false, unit: 'money', aria: 'The two sides of put-call parity' },
        table: null,
        say: trade ? (Math.abs(main) < 0.005 ? 'Both sides match, so there is no free profit here.' : `The two sides differ by ${rs(Math.abs(main), 2)}: ${trade}.`) : `For both sides to match, the ${miss === 'spot' ? 'spot price' : miss} must be ${rs(main, 2)}.`,
        keep: trade ? `Parity gap ${rs(main, 2)}` : `Parity ${miss} ${rs(main, 2)}`, vals,
      };
    },
  });

  // ================================================================== payoff
  REG({
    key: 'payoff', name: 'Option strategy payoff', hint: 'Profit at expiry, break-even',
    words: 'option strategy payoff bull spread covered call protective put straddle strangle iron condor break even nifty',
    ranges: {},
    compute(v) {
      const legs = v.legs.filter((l) => l.kind || l.side || l.premium !== null);
      if (!legs.length) throw new Error('Enter at least one leg.');
      legs.forEach((l, i) => {
        l.kind = String(l.kind).trim().toLowerCase(); l.side = String(l.side).trim().toLowerCase();
        if (!['call', 'put', 'stock'].includes(l.kind) || !['long', 'short'].includes(l.side)) throw new Error(`Row ${i + 1}: type call, put or stock, and long or short.`);
        if (l.kind !== 'stock' && l.strike === null) throw new Error(`Row ${i + 1}: an option needs a strike.`);
        if (l.premium === null || l.qty === null) throw new Error(`Row ${i + 1}: enter the premium and quantity.`);
      });
      const legV = (l, pr) => { const sg = l.side === 'long' ? 1 : -1; if (l.kind === 'stock') return sg * (pr - l.premium) * l.qty; const iv = l.kind === 'call' ? Math.max(pr - l.strike, 0) : Math.max(l.strike - pr, 0); return sg * (iv - l.premium) * l.qty; };
      const pl = (pr) => M.sum(legs.map((l) => legV(l, pr)));
      const strikes = legs.map((l) => l.strike || l.premium), lo = Math.min(...strikes) * 0.6, hi = Math.max(...strikes) * 1.4;
      const gmap = new Map(); [...Array.from({ length: 81 }, (_, j) => lo + (hi - lo) * j / 80), ...strikes].forEach((x) => gmap.set(x.toFixed(9), x));
      const grid = [...gmap.values()].sort((a, b) => a - b), pnl = grid.map((x) => [x, pl(x)]);
      const best = Math.max(...pnl.map((e) => e[1])), worst = Math.min(...pnl.map((e) => e[1]));
      const slope = M.sum(legs.filter((l) => l.kind !== 'put').map((l) => (l.side === 'long' ? 1 : -1) * l.qty));
      const found = new Set(pnl.filter((e) => e[1] === 0).map((e) => e[0]));
      for (let i = 1; i < pnl.length; i++) { const [p1, v1] = pnl[i - 1], [p2, v2] = pnl[i]; if (v1 && v2 && (v1 < 0) !== (v2 < 0)) found.add(p1 + (p2 - p1) * (-v1) / (v2 - v1)); }
      const bes = [...found].sort((a, b) => a - b);
      const net = M.sum(legs.filter((l) => l.kind !== 'stock').map((l) => (l.side === 'short' ? 1 : -1) * l.premium * l.qty));
      const main = slope > 0 ? 'unlimited' : best, maxLoss = slope < 0 ? 'unlimited' : worst;
      const vals = { max_loss: maxLoss, net_premium: net };
      const cg = new Map(); [...range(lo, hi, 49), ...strikes, ...bes].forEach((x) => cg.set(x.toFixed(6), x));
      const cx = [...cg.values()].sort((a, b) => a - b);
      return {
        main, kicker: 'Most you can make at expiry', hero: slope > 0 ? 'Unlimited' : rs(best, 0),
        sub: `${plural(legs.length, 'leg')} · net premium ${net >= 0 ? 'received' : 'paid'} ${rs(Math.abs(net), 0)}`,
        tiles: [['Most you can lose', maxLoss === 'unlimited' ? 'Unlimited' : rs(worst, 0)], ['Break-even price' + (bes.length > 1 ? 's' : ''), bes.map((b) => rs(b, 2)).join(', ') || 'none'], ['Net premium', `${rs(net, 0)} ${net >= 0 ? 'received' : 'paid'}`]],
        ring: null,
        chart: { type: 'xy', xs: cx, xunit: 'money', unit: 'money', series: [{ name: 'Profit or loss at expiry', values: cx.map(pl), c: 1 }], hline: [{ y: 0, label: 'No profit, no loss' }],
          dots: bes.map((b) => ({ at: b, y: 0, label: `Break-even ${rs(b, 0)}` })), aria: 'Profit or loss at expiry at each price' },
        table: { title: 'Profit at each price', head: ['Price at expiry', 'Profit or loss'], rows: pnl.filter((_, i) => i % 4 === 0).map(([x, y]) => [rs(x, 2), rs(y, 2)]) },
        say: `${slope > 0 ? 'The profit has no ceiling' : `The most you can make is ${rs(best, 0)}`}, the most you can lose is ${maxLoss === 'unlimited' ? 'unlimited' : rs(-worst, 0)}${bes.length ? `, and you break even at ${bes.map((b) => rs(b, 0)).join(' and ')}` : ''}.`,
        keep: `Strategy max ${slope > 0 ? '∞' : short(best)} / loss ${maxLoss === 'unlimited' ? '∞' : short(worst)}`, vals: bes.length === 1 ? { ...vals, breakeven: bes[0] } : vals,
      };
    },
  });

  // ================================================================== forward
  REG({
    key: 'forward', name: 'Futures fair price', hint: 'Cost of carry, basis',
    words: 'futures forward fair value nifty futures cost of carry basis cash and carry arbitrage commodity gold',
    ranges: { spot: [10, 100000, 10], years: [0.02, 3, 0.01], days: [1, 365, 1], r: [0, 15, 0.05], yield: [0, 10, 0.05], storage: [0, 10, 0.05], market: [10, 100000, 10] },
    compute(v) {
      const s = pos(v.spot, 'the spot price'), t = years(v), r = rate(need(v.r, 'the interest rate')), y = rate(v.yield, 0), u = rate(v.storage, 0);
      const fp = (tt) => (v.compounding === 'continuous' ? s * Math.exp((r - y + u) * tt) : s * ((1 + r + u) / (1 + y)) ** tt);
      const f = fp(t), vals = { basis: f - s, basis_pct: (f / s - 1) / t * 100 };
      const tiles = [['Fair price − spot (basis)', rs(f - s, 2)], ['Carry a year', pc(vals.basis_pct)]];
      let say = `Holding the asset for ${tlabel(v, t)} costs ${rs(f - s, 2)} in net carry, so the fair futures price is ${rs(f, 2)}.`;
      if (v.market !== null) {
        vals.mispricing = v.market - f;
        const trade = v.market > f ? 'sell the future, buy spot, borrow' : v.market < f ? 'buy the future, sell spot, lend' : 'none: fairly priced';
        vals.trade = trade;
        tiles.push(['Market − fair', rs(v.market - f, 2)], ['Trade', trade]);
        say += ` The market is ${rs(Math.abs(v.market - f), 2)} ${v.market >= f ? 'above' : 'below'} it: ${trade}.`;
      }
      const dd = t * 365, xs = range(0, dd, 31);
      return {
        main: f, kicker: 'Fair futures price', hero: rs(f, 2), sub: `Spot ${rs(s, 2)} · ${tlabel(v, t)} · interest ${pc(r * 100)} · income ${pc(y * 100)}`,
        tiles, ring: null,
        chart: { type: 'xy', xs, xunit: 'num', unit: 'money', series: [{ name: 'Fair price', values: xs.map((d) => fp(d / 365)), c: 1 }], dots: [{ at: dd, y: f, label: `${fmt(dd)} days: ${rs(f, 0)}` }],
          hline: v.market !== null ? [{ y: v.market, label: `Market ${rs(v.market, 0)}` }] : [{ y: s, label: `Spot ${rs(s, 0)}` }], aria: 'Fair price for each number of days to expiry' },
        table: null, say, keep: `Futures fair ${rs(f, 0)} (${tlabel(v, t)})`, vals,
      };
    },
  });

  // ================================================================== fx
  REG({
    key: 'fx', name: 'Currency forward rate', hint: 'USD/INR forward, premium',
    words: 'forex currency forward usd inr dollar rupee forward premium points hedge cross rate interest parity',
    ranges: { spot: [1, 200, 0.01], domestic: [0, 15, 0.05], foreign: [0, 15, 0.05], days: [1, 730, 1], cross: [0.001, 200, 0.001] },
    compute(v) {
      const s = pos(v.spot, 'the spot rate'), rd = rate(need(v.domestic, 'the domestic rate')), rf = rate(need(v.foreign, 'the foreign rate')), d = pos(v.days, 'the days');
      const f = s * (1 + rd * d / +v.basis_d) / (1 + rf * d / +v.basis_f), prem = (f / s - 1) * 365 / d * 100;
      const vals = { points: f - s, premium: prem }, tiles = [['Forward points', num(f - s, 4)], ['Premium a year', pc(prem)]];
      if (v.cross !== null && v.cross > 0) { vals.cross_rate = s * v.cross; tiles.push(['Cross rate', num(s * v.cross, 4)]); }
      return {
        main: f, kicker: `Forward rate in ${plural(d, 'day')}`, hero: num(f, 4), sub: `Spot ${num(s, 4)} · home ${pc(rd * 100)} vs foreign ${pc(rf * 100)}`,
        tiles, ring: null,
        chart: { type: 'bars', labels: ['Spot today', `Forward, ${fmt(d)} days`], series: [{ name: 'Rate', values: [s, f], c: 1 }], stacked: false, unit: 'num', aria: 'Spot rate and forward rate' },
        table: null,
        say: `The interest gap puts the foreign currency at a ${prem >= 0 ? 'premium' : 'discount'} of ${pc(Math.abs(prem))} a year, so the forward is ${num(f, 4)}.`,
        keep: `FX fwd ${num(f, 4)} (${fmt(d)}d)`, vals,
      };
    },
  });
})();
