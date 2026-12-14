// ===== CHART MODULE: one hand-built SVG chart for every calculator =====
// makeChart(el).update(spec) draws bars / area / line (category x), xy curves (numeric x: NPV profile, payoff,
// price-yield, distributions) and scatter + fit. One y axis only. Smooth monotone curves, soft gradients, animated
// changes (skipped under prefers-reduced-motion), hover/scrub tooltip, annotations (marks, hline, dots, shade).
const reduceMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
const SC = (c) => `var(--s${c || 1})`;
function fmtU(v, unit, axis, span) {
  if (!isFinite(v)) return '—';
  if (unit === 'money') return axis ? short(v) : rs(v, Math.abs(v) < 100 ? 2 : 0);
  if (unit === 'pct') return axis ? fmt(v, span !== undefined && span < 4 ? 1 : 0) + '%' : pc(v, 2);
  const a = Math.abs(v);
  if (axis) { if (a >= 1e7) return fmt(v / 1e7, 1) + ' Cr'; if (a >= 1e5) return fmt(v / 1e5, 1) + 'L'; if (a >= 1e4) return fmt(v / 1e3, 0) + 'K'; return fmt(v, span !== undefined && span < 2 ? 2 : span < 20 ? 1 : 0); }
  return fmt(v, a < 10 ? 3 : a < 1000 ? 2 : 0);
}
function ticks(lo, hi, n = 4) {
  if (hi === lo) { hi = lo + 1; lo = lo - 1; }
  const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw)), f = raw / p;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
  const a = Math.floor(lo / step + 1e-9) * step, b = Math.ceil(hi / step - 1e-9) * step, out = [];
  for (let v = a; v <= b + step / 2; v += step) out.push(Math.abs(v) < step / 1e6 ? 0 : v);
  return out;
}
// monotone cubic (Fritsch-Carlson): passes through every point, never overshoots
function smooth(pts, move = true) {
  const n = pts.length; if (!n) return '';
  if (n < 3) return pts.map((p, i) => `${i || !move ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
  const d = [], m = [];
  for (let i = 0; i < n - 1; i++) { const dx = pts[i + 1][0] - pts[i][0]; d.push(dx ? (pts[i + 1][1] - pts[i][1]) / dx : 0); }
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  let s = `${move ? 'M' : 'L'}${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], h = (x1 - x0) / 3;
    s += `C${(x0 + h).toFixed(1)},${(y0 + m[i] * h).toFixed(1)} ${(x1 - h).toFixed(1)},${(y1 - m[i + 1] * h).toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`;
  }
  return s;
}
let chartUid = 0;
function makeChart(el) {
  const uid = 'c' + (++chartUid);
  el.innerHTML = '<svg aria-hidden="false"></svg><div class="tip"></div>';
  const svg = el.querySelector('svg'), tip = el.querySelector('.tip');
  const st = { spec: null, shown: null, raf: 0, hi: -1, geo: null, hideT: 0 };
  const num = (spec) => ({ series: spec.series.map((s) => s.values.slice()), xs: (spec.xs || []).slice(), pts: (spec.points || []).map((p) => [p.x, p.y]) });
  const compatible = (a, b) => a && b && a.series.length === b.series.length && a.series.every((v, i) => v.length === b.series[i].length) && a.xs.length === b.xs.length && a.pts.length === b.pts.length;
  const lerp = (a, b, t) => ({ series: a.series.map((v, i) => v.map((x, j) => x + (b.series[i][j] - x) * t)), xs: a.xs.map((x, j) => x + (b.xs[j] - x) * t), pts: a.pts.map((p, j) => [p[0] + (b.pts[j][0] - p[0]) * t, p[1] + (b.pts[j][1] - p[1]) * t]) });

  function domain(spec, d) {
    const stacked = spec.stacked && (spec.type === 'bars' || spec.type === 'area') && d.series.every((v) => v.every((x) => x >= 0));
    let ys = [];
    if (spec.type === 'scatter') ys = d.pts.map((p) => p[1]);
    else if (stacked) ys = d.series[0].map((_, i) => d.series.reduce((s, v) => s + v[i], 0));
    else d.series.forEach((v) => ys.push(...v));
    (spec.hline || []).forEach((h) => ys.push(h.y)); (spec.dots || []).forEach((p) => ys.push(p.y));
    ys = ys.filter(isFinite);
    let lo = Math.min(...ys), hi = Math.max(...ys);
    if (!ys.length) { lo = 0; hi = 1; }
    const zero = spec.type === 'bars' || spec.type === 'area' || (spec.type === 'line' && spec.unit === 'money' && lo >= 0) || spec.zero;
    if (zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    if (hi === lo) { hi += Math.abs(hi) * 0.1 || 1; lo -= zero && lo === 0 ? 0 : Math.abs(lo) * 0.1 || 1; }
    const pad = (hi - lo) * 0.06;
    const lo0 = lo, hi0 = hi;
    if (!(zero && hi === 0)) hi += pad; if (!(zero && lo === 0)) lo -= pad;
    if (lo0 >= 0 && lo < 0) lo = 0; if (hi0 <= 0 && hi > 0) hi = 0;
    const t = ticks(lo, hi, 4);
    let xlo = 0, xhi = 1;
    if (spec.type === 'xy') { xlo = Math.min(...d.xs); xhi = Math.max(...d.xs); }
    if (spec.type === 'scatter') { const xs = d.pts.map((p) => p[0]); xlo = Math.min(...xs); xhi = Math.max(...xs); const px = (xhi - xlo) * 0.06 || 1; xlo -= px; xhi += px; }
    return { lo: Math.min(t[0], lo), hi: Math.max(t[t.length - 1], hi), t, stacked, xlo, xhi };
  }

  function draw(d) {
    const spec = st.spec, W = Math.max(280, el.clientWidth || 600), H = W < 600 ? 230 : 320;
    const D = domain(spec, d), span = D.hi - D.lo;
    const tl = D.t.map((v) => fmtU(v, spec.unit, true, span));
    const PL = Math.max(...tl.map((s) => s.length)) * 6.6 + 14, PR = 14, PT = 30, PB = 30;
    const iw = W - PL - PR, ih = H - PT - PB;
    const n = spec.type === 'xy' ? d.xs.length : spec.type === 'scatter' ? d.pts.length : (spec.labels || []).length;
    const xi = spec.type === 'bars' ? (i) => PL + ((i + 0.5) * iw) / n : (i) => PL + (n === 1 ? iw / 2 : (i * iw) / (n - 1));
    const xv = (v) => PL + ((v - D.xlo) / (D.xhi - D.xlo || 1)) * iw;
    const X = spec.type === 'xy' ? (i) => xv(d.xs[i]) : xi;
    const Y = (v) => PT + (1 - (v - D.lo) / (D.hi - D.lo)) * ih;
    const atX = (a) => (spec.type === 'xy' || spec.type === 'scatter' ? xv(a) : xi(a));
    st.geo = { W, H, PL, PR, PT, PB, X, Y, n, D, d, xv };
    let defs = '', g = '', m = '', ann = '';
    st.placed = [];
    // gradients per colour slot
    [1, 2, 3, 4].forEach((c) => {
      defs += `<linearGradient id="${uid}a${c}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:${SC(c)};stop-opacity:.55"/><stop offset="1" style="stop-color:${SC(c)};stop-opacity:.08"/></linearGradient>`;
      defs += `<linearGradient id="${uid}l${c}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:${SC(c)};stop-opacity:.22"/><stop offset="1" style="stop-color:${SC(c)};stop-opacity:0"/></linearGradient>`;
      defs += `<linearGradient id="${uid}b${c}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:${SC(c)};stop-opacity:1"/><stop offset="1" style="stop-color:${SC(c)};stop-opacity:.78"/></linearGradient>`;
    });
    // y grid
    D.t.forEach((v, k) => {
      if (v < D.lo - 1e-9 || v > D.hi + 1e-9) return;
      const y = Y(v);
      g += `<line x1="${PL}" x2="${W - PR}" y1="${y}" y2="${y}" style="stroke:var(--grid)" stroke-width="1" ${v === 0 ? '' : 'stroke-dasharray="3 4"'}/>`;
      g += `<text x="${PL - 10}" y="${y + 4}" text-anchor="end" font-size="11" style="fill:var(--muted)">${tl[k]}</text>`;
    });
    if (D.lo < 0 && D.hi > 0) g += `<line x1="${PL}" x2="${W - PR}" y1="${Y(0)}" y2="${Y(0)}" style="stroke:var(--muted)" stroke-width="1" opacity=".6"/>`;
    // x labels
    if (spec.type === 'xy' || spec.type === 'scatter') {
      const xt = ticks(D.xlo, D.xhi, W < 600 ? 4 : 6), xs = D.xhi - D.xlo;
      xt.forEach((v) => { if (v < D.xlo - 1e-9 || v > D.xhi + 1e-9) return; g += `<text x="${xv(v)}" y="${H - 9}" text-anchor="middle" font-size="11" style="fill:var(--muted)">${fmtU(v, spec.xunit || 'num', true, xs)}</text>`; });
    } else {
      const maxL = Math.max(1, Math.floor(iw / 58)), step = Math.max(1, Math.ceil(n / maxL));
      (spec.labels || []).forEach((l, i) => { if (i % step === 0 || (i === n - 1 && (n - 1) % step > step / 2)) g += `<text x="${xi(i)}" y="${H - 9}" text-anchor="middle" font-size="11" style="fill:var(--muted)">${esc(l)}</text>`; });
    }
    const base = Y(Math.max(D.lo, Math.min(0, D.hi)));
    // shade (under series 1 between from..to)
    if (spec.shade && d.series[0] && (spec.type === 'xy' || spec.type === 'line' || spec.type === 'area')) {
      const sh = spec.shade, pts = [];
      const xsOf = (i) => (spec.type === 'xy' ? d.xs[i] : i);
      for (let i = 0; i < n; i++) { const xv0 = xsOf(i); if (xv0 >= sh.from - 1e-9 && xv0 <= sh.to + 1e-9) pts.push([X(i), Y(d.series[0][i])]); }
      if (pts.length > 1) {
        m += `<path d="${smooth(pts)}L${pts[pts.length - 1][0]},${base}L${pts[0][0]},${base}Z" style="fill:${SC(spec.series[0].c)}" fill-opacity=".30"/>`;
        if (sh.label) ann += lbl((pts[0][0] + pts[pts.length - 1][0]) / 2, PT - 2, sh.label, 'middle', W);
      }
    }
    if (spec.type === 'bars') {
      const groups = D.stacked ? 1 : spec.series.length, slot = iw / n, bw = Math.max(3, Math.min(spec.series.length === 1 && n < 4 ? 120 : 46, (slot * 0.68) / groups));
      for (let i = 0; i < n; i++) {
        let up = 0, dn = 0;
        spec.series.forEach((s, si) => {
          const v = d.series[si][i]; if (!isFinite(v)) return;
          let y0, y1;
          if (D.stacked) { y0 = Y(up); y1 = Y(up + v); up += v; } else { y0 = Y(0 < D.lo ? D.lo : 0); y1 = Y(v); }
          const xl = D.stacked ? X(i) - bw / 2 : X(i) - (groups * bw + (groups - 1) * 3) / 2 + si * (bw + 3);
          const top = Math.min(y0, y1), h = Math.abs(y0 - y1), neg = y1 > y0, last = !D.stacked || si === spec.series.length - 1;
          const r = last ? Math.min(5, bw / 2, h) : 0, gap = D.stacked && si ? 1.5 : 0;
          const hh = Math.max(0, h - gap);
          const p = !neg ? `M${xl},${top + hh}V${top + r}Q${xl},${top} ${xl + r},${top}H${xl + bw - r}Q${xl + bw},${top} ${xl + bw},${top + r}V${top + hh}Z`
            : `M${xl},${top}V${top + h - r}Q${xl},${top + h} ${xl + r},${top + h}H${xl + bw - r}Q${xl + bw},${top + h} ${xl + bw},${top + h - r}V${top}Z`;
          m += `<path class="bar" data-i="${i}" d="${p}" style="fill:url(#${uid}b${s.c || si + 1})"/>`;
        });
      }
    } else if (spec.type === 'area' || spec.type === 'line' || spec.type === 'xy') {
      let lower = null;
      const ptsOf = (vals) => vals.map((v, i) => [X(i), Y(v)]).filter((p) => isFinite(p[1]));
      spec.series.forEach((s, si) => {
        const vals = D.stacked ? d.series[si].map((v, i) => v + (lower ? lower[i] : 0)) : d.series[si];
        const pts = ptsOf(vals), c = s.c || si + 1;
        if (pts.length < 1) return;
        if (spec.type === 'area') {
          const lo = D.stacked && lower ? ptsOf(lower).reverse() : [[pts[pts.length - 1][0], base], [pts[0][0], base]];
          m += `<path d="${smooth(pts)}${smooth(lo, false)}Z" style="fill:url(#${uid}a${c})"/>`;
        } else if (spec.series.length === 1 && !s.dash && !spec.noArea) {
          m += `<path d="${smooth(pts)}L${pts[pts.length - 1][0]},${base}L${pts[0][0]},${base}Z" style="fill:url(#${uid}l${c})"/>`;
        }
        m += `<path d="${smooth(pts)}" fill="none" style="stroke:${SC(c)}" stroke-width="${spec.type === 'area' ? 2 : s.bold ? 4 : 2.5}" stroke-linejoin="round" stroke-linecap="round" ${s.dash ? 'stroke-dasharray="6 5"' : ''}/>`;
        if (D.stacked) lower = vals;
      });
    } else if (spec.type === 'scatter') {
      if (spec.fit) { const x0 = D.xlo, x1 = D.xhi; m += `<line x1="${xv(x0)}" y1="${Y(spec.fit.a + spec.fit.b * x0)}" x2="${xv(x1)}" y2="${Y(spec.fit.a + spec.fit.b * x1)}" style="stroke:${SC(2)}" stroke-width="2.5" stroke-linecap="round"/>`; }
      d.pts.forEach((p) => { m += `<circle cx="${xv(p[0])}" cy="${Y(p[1])}" r="6" style="fill:${SC(1)};stroke:var(--surface)" fill-opacity=".9" stroke-width="2"/>`; });
    }
    // annotations
    (spec.hline || []).forEach((h) => { const y = Y(h.y); ann += `<line x1="${PL}" x2="${W - PR}" y1="${y}" y2="${y}" style="stroke:var(--ink-2)" stroke-width="1.3" stroke-dasharray="5 4" opacity=".8"/>`; if (h.label) ann += lbl(W - PR - 4, y - 7, h.label, 'end', W); });
    (spec.marks || []).forEach((k) => { const x = atX(k.at); if (!isFinite(x)) return; ann += `<line x1="${x}" x2="${x}" y1="${PT - 4}" y2="${H - PB}" style="stroke:var(--ink-2)" stroke-width="1.2" stroke-dasharray="4 4" opacity=".7"/>`; if (k.label) ann += lbl(x, PT - 12, k.label, x > PL + iw * 0.62 ? 'end' : x < PL + iw * 0.25 ? 'start' : 'middle', W); });
    (spec.dots || []).forEach((p) => { const x = atX(p.at), y = Y(p.y); if (!isFinite(x) || !isFinite(y)) return; ann += `<circle cx="${x}" cy="${y}" r="6" style="fill:var(--ink);stroke:var(--surface)" stroke-width="2.5"/>`; if (p.label) ann += lbl(x + (x > PL + iw * 0.6 ? -10 : 10), y - 12, p.label, x > PL + iw * 0.6 ? 'end' : 'start', W); });
    // endpoint labels
    if ((spec.type === 'line' || spec.type === 'area') && n > 1 && !spec.noEnd) {
      const ends = [];
      if (D.stacked && spec.series.length > 1) { const tot = d.series.reduce((s, v) => s + v[n - 1], 0); ends.push([Y(tot), fmtU(tot, spec.unit, true, span)]); }
      else spec.series.forEach((s, si) => { const li = lastIdx(d.series[si]); if (li >= 0) ends.push([Y(d.series[si][li]), fmtU(d.series[si][li], spec.unit, true, span), X(li)]); });
      ends.sort((a, b) => a[0] - b[0]);
      for (let k = 1; k < ends.length; k++) if (ends[k][0] - ends[k - 1][0] < 16 && Math.abs((ends[k][2] ?? X(n - 1)) - (ends[k - 1][2] ?? X(n - 1))) < 60) ends[k][0] = ends[k - 1][0] + 16;
      ends.forEach(([y, t, x]) => { ann += lbl((x ?? X(n - 1)) - 8, Math.max(PT + 4, y - 10), t, 'end', W, true); });
      spec.series.forEach((s, si) => { if (D.stacked) { const v = d.series.slice(0, si + 1).reduce((a, w) => a + w[n - 1], 0); if (isFinite(v)) ann += `<circle cx="${X(n - 1)}" cy="${Y(v)}" r="4.5" style="fill:${SC(s.c || si + 1)};stroke:var(--surface)" stroke-width="2"/>`; return; } const li = lastIdx(d.series[si]); if (li >= 0) ann += `<circle cx="${X(li)}" cy="${Y(d.series[si][li])}" r="4.5" style="fill:${SC(s.c || si + 1)};stroke:var(--surface)" stroke-width="2"/>`; });
    }
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('height', H);
    svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', spec.aria || 'Chart');
    svg.innerHTML = `<defs>${defs}</defs><g>${g}</g><g>${m}</g><g>${ann}</g><g class="hv"></g><rect x="${PL}" y="${PT - 10}" width="${iw}" height="${ih + 10}" fill="transparent"/>`;
    if (st.hi >= 0) hover(st.hi);
  }
  function lastIdx(v) { for (let k = v.length - 1; k >= 0; k--) if (isFinite(v[k])) return k; return -1; }
  function lbl(x, y, t, anchor, W, bold) {
    let s = String(t), w = s.length * 6.9;
    const room = W - 8;
    if (w > room) { const keepN = Math.max(4, Math.floor(room / 6.9) - 1); s = s.slice(0, keepN) + '…'; w = s.length * 6.9; }
    let left = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2;
    left = Math.min(Math.max(left, 4), W - 4 - w);
    const hit = (yy) => st.placed.some((b) => left < b[0] + b[2] + 4 && left + w + 4 > b[0] && yy - 11 < b[1] + 13 && yy + 2 > b[1] - 1);
    for (let k = 0; k < 6 && hit(y); k++) y += 15;
    st.placed.push([left, y - 11, w]);
    return `<text x="${left.toFixed(1)}" y="${y}" text-anchor="start" font-size="12" font-weight="${bold ? 700 : 600}" paint-order="stroke" stroke-width="4" stroke-linejoin="round" style="fill:var(--ink-2);stroke:var(--surface)">${esc(s)}</text>`;
  }
  function hover(i) {
    const G = st.geo, spec = st.spec; if (!G || !spec) return;
    st.hi = i; const hv = svg.querySelector('.hv'); if (!hv) return;
    let h = '', rows = '', head = '', x;
    if (spec.type === 'scatter') {
      const p = G.d.pts[i]; if (!p) return; x = G.xv(p[0]);
      h = `<circle cx="${x}" cy="${G.Y(p[1])}" r="8" style="fill:none;stroke:var(--ink)" stroke-width="2"/>`;
      head = spec.tips ? spec.tips[i] : `Point ${i + 1}`;
      rows = `<div class="tr"><span>X</span><b>${fmtU(p[0], spec.xunit || 'num')}</b></div><div class="tr"><span>Y</span><b>${fmtU(p[1], spec.unit)}</b></div>`;
    } else {
      x = G.X(i);
      h = `<line x1="${x}" x2="${x}" y1="${G.PT - 6}" y2="${G.H - G.PB}" style="stroke:var(--ink-2)" stroke-width="1" stroke-dasharray="3 3" opacity=".7"/>`;
      let acc = 0;
      spec.series.forEach((s, si) => {
        const v = G.d.series[si][i]; if (!isFinite(v)) return;
        const yv = G.D.stacked ? (acc += v) : v;
        if (spec.type !== 'bars') h += `<circle cx="${x}" cy="${G.Y(yv)}" r="5" style="fill:${SC(s.c || si + 1)};stroke:var(--surface)" stroke-width="2.5"/>`;
        rows += `<div class="tr"><span><i style="background:${SC(s.c || si + 1)}"></i>${esc(s.name)}</span><b>${fmtU(v, spec.unit)}</b></div>`;
      });
      if (G.D.stacked && spec.series.length > 1) rows += `<div class="tr tt"><span>Total</span><b>${fmtU(acc, spec.unit)}</b></div>`;
      head = spec.tips ? spec.tips[i] : spec.type === 'xy' ? `${spec.xname || 'At'} ${fmtU(G.d.xs[i], spec.xunit || 'num')}` : spec.labels[i];
      if (spec.type === 'bars') { el.classList.add('hov'); el.querySelectorAll('.bar').forEach((b) => b.classList.toggle('on', +b.dataset.i === i)); }
    }
    hv.innerHTML = h;
    tip.innerHTML = `<div class="th">${esc(head)}</div>${rows}`;
    const px = (x / G.W) * el.clientWidth, right = x < G.W * 0.55;
    tip.style.left = (right ? px + 14 : px - 14) + 'px'; tip.style.top = '8px';
    tip.style.transform = right ? 'none' : 'translateX(-100%)';
    tip.classList.add('on');
  }
  function unhover() { st.hi = -1; const hv = svg.querySelector('.hv'); if (hv) hv.innerHTML = ''; tip.classList.remove('on'); el.classList.remove('hov'); el.querySelectorAll('.bar.on').forEach((b) => b.classList.remove('on')); }
  function pick(cx, cy) {
    const G = st.geo, spec = st.spec; if (!G || !spec || !G.n) return -1;
    const r = svg.getBoundingClientRect(), sx = ((cx - r.left) / r.width) * G.W, sy = ((cy - r.top) / r.height) * G.H;
    if (spec.type === 'scatter') { let b = -1, bd = 1e18; G.d.pts.forEach((p, i) => { const dd = (G.xv(p[0]) - sx) ** 2 + (G.Y(p[1]) - sy) ** 2; if (dd < bd) { bd = dd; b = i; } }); return b; }
    let b = 0, bd = 1e18; for (let i = 0; i < G.n; i++) { const dd = Math.abs(G.X(i) - sx); if (dd < bd) { bd = dd; b = i; } } return b;
  }
  svg.addEventListener('pointermove', (e) => { const i = pick(e.clientX, e.clientY); if (i >= 0) hover(i); });
  svg.addEventListener('pointerdown', (e) => { clearTimeout(st.hideT); if (e.pointerType !== 'mouse') { try { svg.setPointerCapture(e.pointerId); } catch (_) { /* */ } } const i = pick(e.clientX, e.clientY); if (i >= 0) hover(i); });
  svg.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') st.hideT = setTimeout(unhover, 1800); });
  svg.addEventListener('click', (e) => {
    const G = st.geo, spec = st.spec; if (!G || !spec || !spec.onPick || spec.type === 'scatter') return;
    const i = pick(e.clientX, e.clientY); if (i < 0) return;
    const r = svg.getBoundingClientRect(), sy = ((e.clientY - r.top) / r.height) * G.H;
    let b = -1, bd = 22; spec.series.forEach((s, si) => { const v = G.d.series[si][i]; if (isFinite(v) && Math.abs(G.Y(v) - sy) < bd) { bd = Math.abs(G.Y(v) - sy); b = si; } });
    if (b >= 0) spec.onPick(i, b);
  });
  svg.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') unhover(); });
  if (window.ResizeObserver) { let w0 = 0; new ResizeObserver(() => { const w = el.clientWidth; if (st.spec && Math.abs(w - w0) > 2) { w0 = w; draw(st.shown); } }).observe(el); }

  return {
    update(spec) {
      cancelAnimationFrame(st.raf);
      if (!spec) { st.spec = null; st.shown = null; svg.innerHTML = ''; svg.removeAttribute('viewBox'); svg.setAttribute('height', 0); unhover(); return; }
      const target = num(spec), from = st.shown, same = st.spec && st.spec.type === spec.type && compatible(from, target);
      st.spec = spec;
      if (!same || reduceMotion()) { st.shown = target; draw(target); return; }
      const t0 = performance.now(), dur = 260;
      const step = (now) => {
        const t = Math.min(1, (now - t0) / dur), e = 1 - (1 - t) ** 3;
        st.shown = lerp(from, target, e); draw(st.shown);
        if (t < 1) st.raf = requestAnimationFrame(step);
      };
      st.raf = requestAnimationFrame(step);
    },
  };
}
// small donut beside the hero number
function ringSVG(ring) {
  const tot = ring.parts.reduce((s, p) => s + Math.max(0, p.value), 0); if (!(tot > 0)) return '';
  const r = 32, C = 2 * Math.PI * r; let off = 0, arcs = '';
  ring.parts.forEach((p, i) => { const f = Math.max(0, p.value) / tot, len = Math.max(0, f * C - (ring.parts.length > 1 ? 2 : 0)); arcs += `<circle cx="42" cy="42" r="${r}" fill="none" style="stroke:${SC(p.c || i + 1)}" stroke-width="13" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 42 42)"/>`; off += f * C; });
  const lead = ring.parts[ring.parts.length - 1];
  return `<svg viewBox="0 0 84 84" role="img" aria-label="${esc(ring.label || '')}"><circle cx="42" cy="42" r="${r}" fill="none" style="stroke:var(--sunk)" stroke-width="13"/>${arcs}<text x="42" y="46" text-anchor="middle" font-size="14" font-weight="700" style="fill:var(--ink)">${Math.round((Math.max(0, lead.value) / tot) * 100)}%</text></svg>
    <div class="rl">${ring.label ? `<span style="color:var(--muted)">${esc(ring.label)}</span>` : ''}${ring.parts.map((p, i) => `<span><i style="background:${SC(p.c || i + 1)}"></i>${esc(p.name)} <b>${fmt((Math.max(0, p.value) / tot) * 100, 0)}%</b></span>`).join('')}</div>`;
}
function esc(s) { return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); }
