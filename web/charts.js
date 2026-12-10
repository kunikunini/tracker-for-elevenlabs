// Tiny dependency-free SVG charts.
// lineChart(el, series, opts) — series: [{points:[{x:"YYYY-MM-DD", y:Number}], color, label}]
//   opts.invert: smaller values drawn higher (for ranks). opts.bars: draw the first series as bars.
(function () {
  const NS = "http://www.w3.org/2000/svg";
  function node(tag, attrs, parent) {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  function fmt(v, span) {
    const a = Math.abs(v);
    if (span !== undefined && span < 1000 && a >= 1000) return Math.round(v).toLocaleString();
    if (span !== undefined && span < 10) return v.toFixed(span < 1 ? 2 : 1);
    if (a >= 1e6) return (v / 1e6).toFixed(1) + "M";
    if (a >= 1e4) return (v / 1e3).toFixed(0) + "k";
    if (a >= 1e3) return (v / 1e3).toFixed(1) + "k";
    if (a > 0 && a < 1) return v.toFixed(2);
    return Math.round(v).toLocaleString();
  }
  window.lineChart = function (el, series, opts = {}) {
    el.innerHTML = "";
    series = series.filter((s) => s.points.length);
    if (!series.length) { el.innerHTML = `<div class="empty">${opts.empty || "—"}</div>`; return; }
    const W = Math.max(el.clientWidth, 280), H = el.clientHeight || 220;
    const pad = { l: 44, r: 10, t: 10, b: 24 };
    const xs = [...new Set(series.flatMap((s) => s.points.map((p) => p.x)))].sort();
    const ys = series.flatMap((s) => s.points.map((p) => p.y));
    let lo = Math.min(...ys), hi = Math.max(...ys);
    if (opts.bars || opts.zero) lo = Math.min(0, lo);
    if (lo === hi) { const p = Math.max(1, Math.abs(hi) * 0.05); hi += p; lo = opts.invert ? Math.max(1, lo - p) : lo - p; }
    const x = (d) => pad.l + (xs.length === 1 ? (W - pad.l - pad.r) / 2 : (xs.indexOf(d) / (xs.length - 1)) * (W - pad.l - pad.r));
    const y = (v) => {
      const t = (v - lo) / (hi - lo);
      return opts.invert ? pad.t + t * (H - pad.t - pad.b) : H - pad.b - t * (H - pad.t - pad.b);
    };
    const svg = node("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": opts.label || "chart" }, el);
    for (let i = 0; i <= 3; i++) {
      const v = lo + ((hi - lo) * i) / 3;
      const yy = y(v);
      node("line", { x1: pad.l, x2: W - pad.r, y1: yy, y2: yy, class: "grid" }, svg);
      node("text", { x: pad.l - 6, y: yy + 4, "text-anchor": "end" }, svg).textContent = fmt(v, hi - lo) + (opts.suffix || "");
    }
    const ticks = Math.min(xs.length, 5);
    for (let i = 0; i < ticks; i++) {
      const d = xs[Math.round((i * (xs.length - 1)) / Math.max(1, ticks - 1))];
      node("text", { x: x(d), y: H - 6, "text-anchor": "middle" }, svg).textContent = d.slice(5);
    }
    series.forEach((s, si) => {
      if (opts.bars && si === 0) {
        const bw = Math.max(1.5, ((W - pad.l - pad.r) / xs.length) * 0.7);
        s.points.forEach((p) => {
          const y0 = y(Math.max(lo, 0)), y1 = y(p.y);
          node("rect", { x: x(p.x) - bw / 2, y: Math.min(y0, y1), width: bw, height: Math.max(1, Math.abs(y0 - y1)), fill: s.color, rx: 1 }, svg)
            .appendChild(document.createElementNS(NS, "title")).textContent = `${p.x}: ${fmt(p.y)}`;
        });
        return;
      }
      const d = s.points.map((p, i) => `${i ? "L" : "M"}${x(p.x).toFixed(1)},${y(p.y).toFixed(1)}`).join("");
      node("path", { d, fill: "none", stroke: s.color, "stroke-width": 2, "stroke-linejoin": "round" }, svg);
      const last = s.points[s.points.length - 1];
      node("circle", { cx: x(last.x), cy: y(last.y), r: 3.5, fill: s.color }, svg)
        .appendChild(document.createElementNS(NS, "title")).textContent = `${last.x}: ${fmt(last.y)}${opts.suffix || ""}`;
    });
  };
})();
