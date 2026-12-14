// ===== CORE: number formats, maths helpers, input parsing, registry (no DOM; shared by the page and node tests) =====
const fmt = (v, d = 0) => (v === null || v === undefined || !isFinite(v) ? '—' : Number(v).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d }));
const rs = (v, d = 0) => (v === null || v === undefined || !isFinite(v) ? '—' : (v < 0 ? '−₹' : '₹') + fmt(Math.abs(v), d));
const pc = (v, d = 2) => (v === null || v === undefined || !isFinite(v) ? '—' : fmt(v, d) + '%');
const short = (v) => {
  if (!isFinite(v)) return '—';
  const a = Math.abs(v), s = v < 0 ? '−₹' : '₹';
  if (a >= 1e7) return s + +(a / 1e7).toFixed(a >= 1e9 ? 0 : 2) + ' Cr';
  if (a >= 1e5) return s + +(a / 1e5).toFixed(a >= 1e6 ? 1 : 2) + 'L';
  if (a >= 1e3) return s + +(a / 1e3).toFixed(a >= 1e4 ? 0 : 1) + 'K';
  return s + +a.toFixed(a < 10 ? 2 : 0);
};
const plural = (n, w) => `${fmt(n)} ${w}${n === 1 ? '' : 's'}`;
const ym = (months) => { const y = Math.floor(months / 12), m = Math.round(months - y * 12); return [y ? plural(y, 'year') : '', m ? plural(m, 'month') : ''].filter(Boolean).join(' ') || '0 months'; };

const M = {
  sum: (a) => a.reduce((s, x) => s + x, 0),
  mean: (a) => a.reduce((s, x) => s + x, 0) / a.length,
  varS: (a) => { const m = M.mean(a); return a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1); },
  varP: (a) => { const m = M.mean(a); return a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length; },
  sdS: (a) => Math.sqrt(M.varS(a)),
  sdP: (a) => Math.sqrt(M.varP(a)),
  npdf: (x) => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI),
  // normal CDF (W. J. Cody erfc, double precision)
  ncdf: (x) => 0.5 * M.erfc(-x / Math.SQRT2),
  erfc: (x) => {
    const z = Math.abs(x), t = 1 / (1 + 0.5 * z);
    const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
    // refine with series/continued fraction for full precision
    const e = M._erfcPrecise(z);
    const v = isFinite(e) ? e : r;
    return x >= 0 ? v : 2 - v;
  },
  _erfcPrecise: (z) => {
    if (z < 2.5) { // erf series
      let sum = z, term = z, n = 0;
      while (Math.abs(term) > 1e-17 * Math.abs(sum) && n < 200) { n++; term *= -z * z / n; sum += term / (2 * n + 1); }
      return 1 - (2 / Math.sqrt(Math.PI)) * sum;
    }
    // continued fraction (Lentz)
    let f = z, C = z, D = 0;
    for (let i = 1; i < 300; i++) { const a = i / 2; D = z + a * D; D = 1 / D; C = z + a / C; const del = C * D; f *= del; if (Math.abs(del - 1) < 1e-16) break; }
    return Math.exp(-z * z) / (f * Math.sqrt(Math.PI));
  },
  // inverse normal (Acklam + one Halley step)
  ninv: (p) => {
    if (p <= 0) return -Infinity; if (p >= 1) return Infinity;
    const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.383577518672690e2, -3.066479806614716e1, 2.506628277459239];
    const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
    const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
    const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
    let q, r, x;
    if (p < 0.02425) { q = Math.sqrt(-2 * Math.log(p)); x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    else if (p <= 1 - 0.02425) { q = p - 0.5; r = q * q; x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); }
    else { q = Math.sqrt(-2 * Math.log(1 - p)); x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    for (let k = 0; k < 2; k++) { const e = M.ncdf(x) - p, u = e * Math.sqrt(2 * Math.PI) * Math.exp(x * x / 2); x = x - u / (1 + x * u / 2); }
    return x;
  },
  // root of f in [a, b] (bisection + secant; f(a), f(b) must differ in sign)
  root: (f, a, b, tol = 1e-13) => {
    let fa = f(a), fb = f(b);
    if (fa === 0) return a; if (fb === 0) return b;
    if (fa * fb > 0) return NaN;
    for (let i = 0; i < 300; i++) {
      const m = (a + b) / 2, fm = f(m);
      if (fm === 0 || Math.abs(b - a) < tol * Math.max(1, Math.abs(m))) return m;
      if (fa * fm < 0) { b = m; fb = fm; } else { a = m; fa = fm; }
    }
    return (a + b) / 2;
  },
};

// dates as day numbers (UTC), from and to 'YYYY-MM-DD'
const dnum = (s) => { const [y, m, d] = String(s).split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
const dstr = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
const dshow = (s) => { const t = new Date(dnum(s) * 864e5); return t.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); };

// Turn raw strings (catalogue defaults / form values) into typed inputs for compute(): numbers stay in the units
// shown (12 means 12%), blank optional numbers become null, tables become rows of typed cells.
function parseInputs(calc, raw) {
  const v = {};
  const n = (s) => { const t = String(s ?? '').replace(/[,₹\s]/g, '').replace(/−/g, '-'); return t === '' || isNaN(+t) ? null : +t; };
  for (const f of calc.fields) {
    const r = raw[f.key];
    if (f.kind === 'table') {
      const rows = Array.isArray(r) ? r : f.rows;
      v[f.key] = rows.map((row) => { const o = {}; for (const c of f.columns) { const t = row[c.key]; o[c.key] = ['text', 'date'].includes(c.kind) ? String(t ?? '').trim() : n(t); } return o; })
        .filter((o) => Object.values(o).some((x) => x !== null && x !== ''));
    } else if (f.kind === 'flows') {
      v[f.key] = (r || []).map((row, i) => ({ amount: n(row.amount), count: n(row.count) || 1 })).filter((o, i) => i === 0 || o.amount !== null).map((o) => ({ amount: o.amount || 0, count: o.count }));
    } else if (f.kind === 'dated_flows') {
      v[f.key] = (r || []).filter((row) => row.date && n(row.amount) !== null).map((row) => ({ date: row.date, amount: n(row.amount) })).sort((a, b) => dnum(a.date) - dnum(b.date));
    } else if (['number', 'money', 'percent', 'int'].includes(f.kind)) {
      v[f.key] = n(r);
    } else {
      v[f.key] = String(r ?? '');
    }
  }
  return v;
}

const CALCS = {};
function REG(def) { CALCS[def.key] = def; }
if (typeof module !== 'undefined') module.exports = { fmt, rs, pc, short, plural, ym, M, dnum, dstr, dshow, parseInputs, CALCS, REG };
