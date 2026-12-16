// Tracker for ElevenLabs — UI (no libraries, no build step). Same look as the Plus edition, view-only features.
"use strict";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const still = location.search.includes("still"); // screenshots: no entrance animation
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const is3D = () => innerWidth > 1180;
// The free edition has no sound; Plus plays small effects through SFX.
const SFX = { play() {} };

let S = null;               // /api/state
let lang = "ja";
let tab = "dash";
let currentSeries = "rev", currentDays = 30;

// ---------- text ----------
function t(key, vars) {
  let s = (I18N[lang] && I18N[lang][key]) ?? I18N.en[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(v);
  return s;
}
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const locale = () => (lang === "ja" ? "ja-JP" : "en-US");
const n0 = (v) => (v == null ? "—" : Math.round(v).toLocaleString("en-US"));
const usd = (v, d = 2) => (v == null ? "—" : (v < 0 ? "−$" : "$") + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }));
const jpy = (v) => (v == null ? "—" : (v < 0 ? "−¥" : "¥") + Math.abs(Math.round(v)).toLocaleString("en-US"));
const signed = (v, f = n0) => (v == null ? "—" : (v > 0 ? "+" : v < 0 ? "−" : "±") + f(Math.abs(v)).replace(/^[−-]/, ""));
// Money rule (same as Plus): in Japanese (with a USD/JPY rate) the main figure is yen converted from dollars,
// and the dollar amount is always shown small right after it. M() for HTML, MT() for plain text.
const rate = () => (S && S.current && S.current.usd_jpy_rate) || null;
const jMode = () => lang === "ja" && !!rate();
const yenTxt = (v) => (v == null ? "—" : Math.abs(v) < 10 && Math.round(v * 10) !== Math.round(v) * 10 ? (v < 0 ? "−¥" : "¥") + Math.abs(v).toFixed(1) : jpy(v));
function M(u, d = 2, j) {
  if (u == null && j == null) return "—";
  if (!jMode()) return usd(u ?? j / rate(), d);
  return `${yenTxt(j ?? u * rate())}<small class="usd">${usd(u ?? j / rate(), d)}</small>`;
}
function MT(u, d = 2, j) {
  if (u == null && j == null) return "—";
  if (!jMode()) return usd(u ?? j / rate(), d);
  return `${yenTxt(j ?? u * rate())}（${usd(u ?? j / rate(), d)}）`;
}
const money = (u, j) => M(u, 2, j);
const ym = (m) => { const [y, mo] = m.split("-"); return lang === "ja" ? `${+mo}月` : new Date(+y, +mo - 1, 1).toLocaleString("en-US", { month: "short" }); };
const md = (d) => { const [, m, day] = d.split("-"); return `${+m}/${+day}`; };
const todayISO = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

function applyI18n() {
  document.documentElement.lang = lang;
  $$("[data-t]").forEach((el) => { el.textContent = t(el.dataset.t); });
}

// ---------- API ----------
// server messages are English; in Japanese they are shown with window.I18N_ERRORS (web/i18n.js)
function errMsg(m) {
  m = String(m == null ? "" : m);
  const list = (window.I18N_ERRORS || {})[lang] || [];
  for (const [p, ja] of list) {
    if (typeof p === "string" ? p === m : p.test(m)) return typeof p === "string" ? ja : m.replace(p, ja);
  }
  return m;
}
async function api(path, body) {
  const opts = body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
  const r = await fetch(path, opts);
  const ct = r.headers.get("content-type") || "";
  const data = ct.includes("json") ? await r.json() : await r.text();
  if (!r.ok) throw new Error(errMsg((data && data.error) || `HTTP ${r.status}`));
  return data;
}
let toastT;
function toast(text, kind = "ok") {
  const el = $("#toast");
  el.textContent = text; el.className = "toast show " + kind;
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove("show"), kind === "err" ? 6000 : 2600);
}
async function act(path, body, okText) {
  try {
    const r = await api(path, body);
    if (r.state) { S = r.state; renderAll(); }
    if (okText) toast(okText);
    return r;
  } catch (e) { toast(e.message, "err"); throw e; }
}

// ---------- spring easing (a real spring, written as CSS linear()) ----------
function springEasing(stiffness, damping, mass = 1, steps = 60) {
  const w0 = Math.sqrt(stiffness / mass), zeta = damping / (2 * Math.sqrt(stiffness * mass));
  const wd = w0 * Math.sqrt(Math.max(1 - zeta * zeta, 1e-6));
  const x = (tt) => 1 - Math.exp(-zeta * w0 * tt) * (Math.cos(wd * tt) + (zeta * w0 / wd) * Math.sin(wd * tt));
  let end = 0.1;
  while (end < 5 && (Math.abs(1 - x(end)) > 0.001 || Math.abs(1 - x(end + 0.05)) > 0.001)) end += 0.02;
  const pts = [];
  for (let i = 0; i <= steps; i++) pts.push(+x((end * i) / steps).toFixed(4));
  pts[pts.length - 1] = 1;
  return `linear(${pts.join(", ")})`;
}
if (CSS.supports("transition-timing-function", "linear(0, 1)")) {
  const r = document.documentElement.style;
  r.setProperty("--spring", springEasing(200, 17));
  r.setProperty("--spring-soft", springEasing(260, 26));
}

// ---------- count-up ----------
// Each number counts up once: the first time it appears. Switching tabs or saving (which redraws the screen)
// shows it as it is, so nothing flickers. A number that changed (after a sync) counts up again, once.
const counted = new Set();
function countUp(el, delay = 0) {
  const to = parseFloat(el.dataset.count), dec = +(el.dataset.dec || 0), pre = el.dataset.pre || "";
  if (!isFinite(to)) return;
  const fmt = (n) => (n < 0 ? "−" : "") + pre + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const key = pre + el.dataset.count;
  if (reduceMotion || still || counted.has(key)) { el.textContent = fmt(to); return; }
  counted.add(key);
  el.textContent = fmt(0);
  setTimeout(() => {
    const t0 = performance.now();
    const tick = (now) => {
      const p = Math.min(Math.max((now - t0) / 1100, 0), 1);
      el.textContent = fmt(to * (1 - Math.pow(1 - p, 4)));
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, delay);
}
// A number that counts up, or "—" when missing
function num(v, { dec = 0, pre = "" } = {}) {
  if (v == null || !isFinite(v)) return "—";
  return `<span data-count="${v}" data-dec="${dec}" data-pre="${pre}">${pre}${Number(v).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec })}</span>`;
}
function moneyNum(u, j) {
  if (u == null && j == null) return "—";
  if (!jMode()) return num(u, { dec: 2, pre: "$" });
  return num(Math.round(j ?? u * rate()), { pre: "¥" }) + `<small class="usd">${usd(u ?? j / rate())}</small>`;
}
const revealed = new Set();
function revealView(view) {
  // the cards' entrance plays only the first time a tab is opened
  if (still || revealed.has(view.id)) return;
  revealed.add(view.id);
  // after the first entrance the bar charts stop rising again (a save redraws them; see .view.seen in manage.css)
  setTimeout(() => view.classList.add("seen"), 2500);
  $$(".panel", view).forEach((c, i) => {
    c.classList.remove("reveal"); void c.offsetWidth;
    c.style.setProperty("--i", i); c.classList.add("reveal");
    const done = (e) => { if (e.target === c && e.animationName === "card-in") { c.classList.remove("reveal"); c.removeEventListener("animationend", done); } };
    c.addEventListener("animationend", done);
  });
  $$("[data-count]", view).forEach((el, i) => countUp(el, 200 + i * 45));
}

// ---------- moving lens (tabs, segmented control) ----------
function placeLens(lens, target, animate = true) {
  if (!lens || !target) return;
  const vertical = !!lens.closest(".dock") && is3D();
  const pos = vertical ? target.offsetTop : target.offsetLeft;
  const size = vertical ? target.offsetHeight : target.offsetWidth;
  const set = () => {
    lens.style.transform = vertical ? `translateY(${pos}px)` : `translateX(${pos}px)`;
    if (vertical) { lens.style.height = size + "px"; lens.style.width = ""; }
    else { lens.style.width = size + "px"; lens.style.height = ""; }
  };
  if (!animate) { lens.style.transition = "none"; set(); void lens.offsetWidth; lens.style.transition = ""; return; }
  lens.classList.add("moving");
  refractEl(lens, 10, 26, "blur(.5px) saturate(160%) brightness(1.08)");
  set();
  clearTimeout(lens._t);
  lens._t = setTimeout(() => { lens.classList.remove("moving"); lens.style.backdropFilter = ""; }, 560);
}

// ---------- morphing popovers (the button's shape grows into the panel) ----------
function morph(panel, anchor) {
  let open = false;
  const inner = $(".morph-in", panel);
  const place = (r, w, h, radius) => {
    let left = r.right - w, top = r.top;
    left = Math.max(8, Math.min(innerWidth - w - 8, left));
    if (top + h > innerHeight - 8) top = Math.max(8, r.bottom - h);
    Object.assign(panel.style, { left: left + "px", top: top + "px", width: w + "px", height: h + "px", borderRadius: radius + "px" });
  };
  const show = () => {
    open = true;
    const r = anchor.getBoundingClientRect();
    panel.classList.add("no-anim", "open"); panel.classList.remove("ready");
    place(r, r.width, r.height, r.height / 2);
    anchor.classList.add("hide");
    void panel.offsetWidth;
    panel.classList.remove("no-anim");
    const w = inner.offsetWidth, h = inner.offsetHeight;
    requestAnimationFrame(() => { place(r, w, h, 26); panel.classList.add("ready"); });
    SFX.play("pop");
  };
  const close = () => {
    if (!open) return;
    open = false;
    const r = anchor.getBoundingClientRect();
    panel.classList.remove("ready");
    place(r, r.width, r.height, r.height / 2);
    setTimeout(() => { if (!open) { panel.classList.remove("open"); anchor.classList.remove("hide"); } }, 420);
  };
  anchor.addEventListener("click", (e) => { e.stopPropagation(); if (!anchor.disabled) (open ? close() : show()); });
  // the open panel covers its button, so its header (label + chevron) works as the same toggle
  const head = $(".morph-head", panel);
  if (head) {
    head.addEventListener("click", close);
    head.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); close(); } });
  }
  document.addEventListener("pointerdown", (e) => { if (open && !panel.contains(e.target) && !anchor.contains(e.target)) close(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  addEventListener("resize", close);
  $("#winBody").addEventListener("scroll", close, { passive: true });
  return { close };
}

// ---------- studio background: voice waveform (LCD equalizer) + floor waves ----------
function rng(seed) { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); }
(function buildSculpture() {
  const bars = $("#waveBars"), n = 120, r = rng(7);
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1);
    const env = 0.22 + 0.5 * Math.exp(-Math.pow((x - 0.5) / 0.2, 2)) + 0.45 * Math.exp(-Math.pow((x - 0.12) / 0.07, 2)) + 0.4 * Math.exp(-Math.pow((x - 0.88) / 0.08, 2));
    const h = Math.min(1, env * (0.7 + r() * 0.45) + 0.18 * Math.max(0, Math.sin(x * Math.PI * 5)));
    const el = document.createElement("i");
    el.style.setProperty("--h", Math.round(h * 100) + "%");
    el.style.setProperty("--lo", (0.45 + r() * 0.35).toFixed(2));
    el.style.setProperty("--d", (0.9 + r() * 1.1).toFixed(2) + "s");
    el.style.setProperty("--dl", (-r() * 2).toFixed(2) + "s");
    bars.append(el);
  }
  const paths = $$(".waves .wl");
  const cfg = [{ a: 95, f: 3.2, s: 1.1, y: 150 }, { a: 70, f: 4.6, s: -1.5, y: 152 }, { a: 48, f: 6.3, s: 2.0, y: 148 }];
  let tt = 0;
  const draw = () => {
    paths.forEach((p, k) => {
      const c = cfg[k];
      let d = "";
      for (let x = 0; x <= 1200; x += 12) {
        const u = x / 1200;
        const env = Math.sin(u * Math.PI) * (0.55 + 0.45 * Math.sin(u * Math.PI * 3 + tt * 0.4));
        const y = c.y + Math.sin(u * Math.PI * 2 * c.f + tt * c.s) * c.a * env * (0.75 + 0.25 * Math.sin(tt * 0.7 + k));
        d += (x ? " L" : "M") + x + "," + y.toFixed(1);
      }
      p.setAttribute("d", d);
    });
    tt += 0.02;
    if (!reduceMotion) requestAnimationFrame(draw);
  };
  draw();
})();

const pointer = { x: 0, y: 0 };
(function parallax() {
  const scene = $("#scene");
  let tx = 0, ty = 0, cx = 0, cy = 0;
  addEventListener("pointermove", (e) => { tx = e.clientX / innerWidth - 0.5; ty = e.clientY / innerHeight - 0.5; pointer.x = tx; pointer.y = ty; });
  const step = () => {
    cx += (tx - cx) * 0.06; cy += (ty - cy) * 0.06;
    if (is3D()) scene.style.perspectiveOrigin = `${50 + cx * 6}% ${40 + cy * 4}%`;
    $$(".obj").forEach((o) => o.style.setProperty("--rim", `${210 + cx * 120}deg`));
    if (!reduceMotion) requestAnimationFrame(step);
  };
  step();
})();

// ---------- liquid-glass refraction (Chrome / Edge only; others get plain frosted glass) ----------
const canRefract = /Chrome\/|Edg\//.test(navigator.userAgent) && !/Firefox/.test(navigator.userAgent) && !reduceMotion;
const lensDefs = $("#lensDefs"), mapCache = new Map(), mapReady = new Map();
function edgeMap(w, h, r, bezel) {
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const ctx = cv.getContext("2d"), img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const px = x + 0.5, py = y + 0.5;
    const cx = Math.min(Math.max(px, r), w - r), cy = Math.min(Math.max(py, r), h - r);
    let dx = px - cx, dy = py - cy, dist, nx = 0, ny = 0;
    if (dx || dy) { const l = Math.hypot(dx, dy); dist = r - l; nx = dx / l; ny = dy / l; }
    else { const m = Math.min(px, w - px, py, h - py); dist = m; if (m === px) nx = -1; else if (m === w - px) nx = 1; else if (m === py) ny = -1; else ny = 1; }
    const k = dist < 0 ? 0 : Math.max(0, 1 - dist / bezel), mag = k * k * (3 - 2 * k);
    const i = (y * w + x) * 4;
    img.data[i] = Math.round(255 * (0.5 - nx * mag * 0.5)); img.data[i + 1] = Math.round(255 * (0.5 - ny * mag * 0.5)); img.data[i + 2] = 128; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return cv.toDataURL();
}
function lensFilter(w, h, r, bezel, scale) {
  const key = `${w}x${h}r${r}b${bezel}s${scale}`;
  if (mapCache.has(key)) return mapCache.get(key);
  const id = "lf" + mapCache.size, NS = "http://www.w3.org/2000/svg", href = edgeMap(w, h, r, bezel);
  const f = document.createElementNS(NS, "filter");
  Object.entries({ id, x: 0, y: 0, width: w, height: h, filterUnits: "userSpaceOnUse", primitiveUnits: "userSpaceOnUse", "color-interpolation-filters": "sRGB" }).forEach(([k, v]) => f.setAttribute(k, v));
  const im = document.createElementNS(NS, "feImage");
  Object.entries({ href, x: 0, y: 0, width: w, height: h, result: "map", preserveAspectRatio: "none" }).forEach(([k, v]) => im.setAttribute(k, v));
  // the edge picture is decoded before the filter is used, so the glass never shows an empty frame (flash)
  const pic = new Image(); pic.src = href; mapReady.set(id, pic.decode().catch(() => {}).then(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))));
  const dm = document.createElementNS(NS, "feDisplacementMap");
  Object.entries({ in: "SourceGraphic", in2: "map", scale, xChannelSelector: "R", yChannelSelector: "G" }).forEach(([k, v]) => dm.setAttribute(k, v));
  f.append(im, dm); lensDefs.append(f); mapCache.set(key, id);
  return id;
}
function refractEl(el, bezel, scale, extra) {
  if (!canRefract) return;
  const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
  if (w < 8 || h < 8 || w * h > 2_500_000) return;
  const r = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, h / 2);
  const id = lensFilter(w, h, Math.round(r), Math.min(bezel, Math.floor(Math.min(w, h) / 2)), scale);
  const value = `url(#${id}) ${extra}`;
  el._lens = value; // the newest size wins if it changes again while a picture is being prepared
  (mapReady.get(id) || Promise.resolve()).then(() => { if (el._lens === value && el.style.backdropFilter !== value) el.style.backdropFilter = value; });
}
function applyRefraction() { $$(".obj").forEach((el) => refractEl(el, 30, 50, "blur(18px) saturate(170%) brightness(1.06)")); }

// ---------- data helpers (all numbers come from /api/state, which comes from core/metrics.py) ----------
const V = () => S.current.values;
const CH = (k, span = "d7") => S.changes[span][k];
function dailyRevenue() {
  // earnings are cumulative; the gain between two saved days is that day's revenue
  const e = S.series.earnings.filter((r) => r.revenue_usd != null);
  const out = [];
  // only between two days in a row (a weekly total after a gap is not one day's revenue)
  for (let i = 1; i < e.length; i++) if (addDays(e[i - 1].date, 1) === e[i].date) out.push({ date: e[i].date, v: Math.max(0, +(e[i].revenue_usd - e[i - 1].revenue_usd).toFixed(4)) });
  return out;
}
const addDays = (iso, n) => { const d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() + n); return d.toLocaleDateString("sv-SE"); };
function snapSeries(key) { return S.series.snapshots.filter((r) => r[key] != null).map((r) => ({ date: r.date, v: r[key] })); }
function rankPct(r) { return r.language_rank != null && r.language_total ? +(100 * (1 - (r.language_rank - 1) / r.language_total)).toFixed(1) : null; }
const thisMonth = () => todayISO().slice(0, 7);
function monthRow(m) { return S.monthly.find((r) => r.month === m) || null; }
const fx = () => S.current.usd_jpy_rate;
const toJ = (u) => (u == null || !fx() ? null : u * fx());

// ---------- dashboard ----------
function kpiCard({ k, v, sub, delta, go, plus }) {
  return `<article class="panel kpi${go ? " go" : ""}"${go ? ` data-go="${go}" tabindex="0"` : ""}>
    <p class="k">${esc(k)}${plus ? '<i class="tag">Plus</i>' : ""}${go ? `<i class="more">${t("more")}</i>` : ""}</p>
    <p class="v">${v}${sub ? `<small>${sub}</small>` : ""}</p>${delta ?? ""}</article>`;
}
function deltaLine(v, { good = "up", fmt = n0, label } = {}) {
  if (v == null) return `<p class="d"><span>${label || t("d7")}</span> —</p>`;
  const better = good === "up" ? v > 0 : v < 0;
  const cls = v === 0 ? "" : better ? "up" : "down";
  return `<p class="d ${cls}">${signed(v, fmt)} <span>${label || t("d7")}</span></p>`;
}
function renderDash() {
  const v = V(), cur = S.current, m = monthRow(thisMonth());
  const sync = cur.last_sync_at ? cur.last_sync_at.replace("T", " ").slice(0, 16) : null;
  const now = new Date();
  $("#dashEyebrow").textContent = now.toLocaleDateString(locale(), { year: "numeric", month: "long", day: "numeric", weekday: "short" }) +
    (sync ? ` ・ ${t("last_sync", { t: sync.slice(5) })}` : ` ・ ${t("never_synced")}`) +
    (S.settings.voice_name ? ` ・ ${S.settings.voice_name}` : "");
  const needs = !S.settings.voice_id || (!S.api_key_set && !S.current.last_sync_at);
  $("#setupBox").innerHTML = needs ? `<article class="panel setup"><p class="k">${t("setup_title")}</p>
    <ol><li>${t("setup_1")}</li><li>${t("setup_2")}</li><li>${t("setup_3")}</li></ol>
    <div class="toolbar"><button class="btn jelly" type="button" data-tabgo="settings">${t("open_settings")}</button></div></article>` : "";
  const stale = S.current.stale_after_last_sync || [];
  $("#staleNote").hidden = !stale.length;
  $("#staleNote").textContent = stale.length ? t("stale", { f: stale.join(", ") }) : "";
  const lt = v.language_total;
  // Top of home = totals from the first day to today (the same tiles as Plus; Plus adds the world overall rank).
  // The ranks are where the voice stands today, so they say the day they are from.
  const days = S.current.days_public, per = (x, fmt) => (x != null && days > 0 ? `<p class="d"><span>${t("per_day_avg", { v: fmt(x / days) })}</span></p>` : "");
  const at = (key) => { const d = S.current.meta[key] && S.current.meta[key].date; return d ? md(d) : null; };
  const rankNote = (key) => `<p class="d"><span>${at(key) ? t("at_date", { d: at(key) }) : "—"}</span></p>`;
  const rankV = (r) => (r != null ? t("card_rankv", { n: n0(r) }) : "—");
  const cards = [
    kpiCard({ k: t("k_rev_total"), v: moneyNum(v.revenue_usd, v.revenue_jpy), delta: per(v.revenue_usd, (x) => M(x)), go: 1 }),
    kpiCard({ k: t("k_chars_total"), v: num(v.credits), delta: per(v.credits, (x) => n0(Math.round(x))), go: 1 }),
    kpiCard({ k: t("k_reqs_total"), v: num(v.requests), delta: per(v.requests, (x) => n0(Math.round(x))), go: 1 }),
    kpiCard({ k: t("k_users_total"), v: num(v.cloned_by_count), sub: t("people"), delta: per(v.cloned_by_count, (x) => x.toFixed(1)), go: 2 }),
    kpiCard({ k: t("k_lang_rank"), v: rankV(v.language_rank), sub: lt ? "/ " + n0(lt) : "", delta: rankNote("language_rank"), go: 3 }),
    kpiCard({ k: t("k_cat_rank"), v: rankV(v.language_category_rank), sub: v.language_category_total ? "/ " + n0(v.language_category_total) : "", delta: rankNote("language_category_rank"), go: 3 }),
    kpiCard({ k: t("k_world_cat"), v: rankV(v.world_category_rank), sub: v.world_category_total ? "/ " + n0(v.world_category_total) : "", delta: rankNote("world_category_rank"), go: 3 }),
    kpiCard({ k: t("k_days"), v: days != null ? `${n0(days)}<small>${t("days_unit")}</small>` : "—", delta: `<p class="d"><span>${S.current.days_from ? t("days_since", { d: md(S.current.days_from) }) : t("days_none")}</span></p>`, go: 0 }),
  ];
  $("#kpis").innerHTML = cards.join("");
  drawChart();
}

function chartData(kind) {
  if (kind === "rev") return S.series.earnings.filter((r) => r.revenue_usd != null).map((r) => ({ date: r.date, v: r.revenue_usd }));
  if (kind === "users") return snapSeries("cloned_by_count");
  // rank: v is minus the rank, so a better (smaller) rank sits higher on the chart
  return S.series.snapshots.filter((r) => r.language_rank != null).map((r) => ({ date: r.date, v: -r.language_rank, total: r.language_total }));
}
function drawChart(kind = currentSeries, days = currentDays) {
  currentSeries = kind; currentDays = days;
  const all = chartData(kind), data = days ? all.slice(-days) : all;
  const svg = $("#chartSvg"), chart = $("#chart");
  $("#chartTitle").textContent = t("chart_" + kind);
  const tot = data.length ? data[data.length - 1].v : null;
  const range = data.length ? `<small class="range">${t("period_range", { a: md(data[0].date), b: md(data[data.length - 1].date), n: data.length })}</small>` : "";
  $("#chartBig").innerHTML = data.length ? (kind === "rev" ? M(tot) + range : kind === "users" ? `${n0(tot)}<small>${t("people")}</small>` : rankText(data[data.length - 1])) : "";
  if (data.length < 2) { svg.innerHTML = ""; chart._data = null; chart.dataset.empty = t("no_chart_data"); return; }
  delete chart.dataset.empty;
  const vals = data.map((r) => r.v);
  const W = Math.max(svg.clientWidth, 300), H = Math.max(svg.clientHeight, 120), pl = 6, pr = 6, pt = 14, pb = 26;
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const min = Math.min(...vals), max = Math.max(...vals);
  const lo = kind === "rev" ? 0 : min - (max - min) * 0.15, hi = max + (max - min) * 0.12 || max + 1;
  const X = (i) => pl + (i * (W - pl - pr)) / (data.length - 1);
  const Y = (val) => pt + (1 - (val - lo) / (hi - lo || 1)) * (H - pt - pb);
  let d = `M${X(0)},${Y(vals[0])}`;
  for (let i = 1; i < vals.length; i++) { const x0 = X(i - 1), y0 = Y(vals[i - 1]), x1 = X(i), y1 = Y(vals[i]), cx = (x0 + x1) / 2; d += ` C${cx},${y0} ${cx},${y1} ${x1},${y1}`; }
  const area = `${d} L${X(vals.length - 1)},${H - pb} L${X(0)},${H - pb} Z`;
  const grid = [0.25, 0.5, 0.75].map((k) => `<line class="grid-l" x1="0" x2="${W}" y1="${pt + k * (H - pt - pb)}" y2="${pt + k * (H - pt - pb)}"/>`).join("");
  const ticks = [0, Math.floor(data.length / 2), data.length - 1].map((i, j) => `<text class="axis" x="${X(i)}" y="${H - 6}" text-anchor="${["start", "middle", "end"][j]}">${md(data[i].date)}</text>`).join("");
  svg.innerHTML = `<defs>
      <linearGradient id="lineGrad" x1="0" x2="1"><stop offset="0" stop-color="#b39cff"/><stop offset=".5" stop-color="#7f9dff"/><stop offset="1" stop-color="#7fd6f0"/></linearGradient>
      <linearGradient id="areaGrad" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#b8a8ff" stop-opacity=".38"/><stop offset=".6" stop-color="#cfe6ff" stop-opacity=".15"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
    </defs>${grid}<path class="area" d="${area}"/><path class="line" d="${d}"/>${ticks}`;
  const line = $(".line", svg), len = line.getTotalLength();
  line.style.strokeDasharray = len; line.style.setProperty("--len", len);
  // the line draws itself only when what it shows changes (another period, metric or new numbers) —
  // not again on tab switches, resizes or saves
  const sig = data.length + "|" + vals[0] + "|" + vals[vals.length - 1] + "|" + data[data.length - 1].date;
  const fresh = sig !== chart._sig;
  if (fresh || !chart.classList.contains("draw")) { chart.classList.remove("draw"); void chart.offsetWidth; }
  if (!still) chart.classList.add("draw");
  if (!fresh) [line, $(".area", svg)].forEach((el) => { el.style.animation = "none"; });
  Object.assign(chart, { _data: data, _X: X, _Y: Y, _W: W, _H: H, _sig: sig });
}
// "134位 / 1,098" — the rank out of how many voices there were that day
function rankText(r) { return `${t("card_rankv", { n: n0(-r.v) })}${r.total ? `<small>/ ${n0(r.total)}</small>` : ""}`; }
const fmtVal = { rev: (v) => MT(v), users: (v) => `${n0(v)} ${t("people")}`, rank: (v) => t("card_rankv", { n: n0(-v) }) };
$("#chart").addEventListener("pointermove", (e) => {
  const chart = $("#chart"), data = chart._data; if (!data) return;
  const r = chart.getBoundingClientRect(), sx = r.width / chart._W, sy = r.height / chart._H;
  const i = Math.max(0, Math.min(data.length - 1, Math.round(((e.clientX - r.left) / sx - 6) / ((chart._W - 12) / (data.length - 1)))));
  const x = chart._X(i) * sx, y = chart._Y(data[i].v) * sy;
  chart.classList.add("hover");
  $("#cursor").style.transform = `translateX(${x}px)`;
  const tip = $("#tip");
  $("b", tip).textContent = fmtVal[currentSeries](data[i].v); $("span", tip).textContent = data[i].date;
  tip.style.transform = `translate(calc(${Math.max(60, Math.min(r.width - 60, x))}px - 50%), ${Math.max(0, y - 64)}px)`;
});
$("#chart").addEventListener("pointerleave", () => $("#chart").classList.remove("hover"));

// ---------- side panel: this month at a glance ----------
function renderSide() {
  const v = V(), m = monthRow(thisMonth()), dr = dailyRevenue().filter((r) => r.date.startsWith(thisMonth()));
  const avg = dr.length ? dr.reduce((a, r) => a + r.v, 0) / dr.length : null;
  $("#side").innerHTML = `<p class="k go" data-go="1" tabindex="0">${t("k_month")}<i class="more">${t("more")}</i></p>
    <div class="well pl"><div class="row total"><span>${m ? t("through", { d: md(m.through) }) : t("no_csv")}</span><b class="pos">${moneyNum(m && m.revenue_usd, m && m.revenue_jpy)}</b></div>
      <div class="row"><span>${t("avg_day")}</span><b>${M(avg)}</b></div></div>
    <div class="mini">
      <div class="well go" data-go="2"><p class="mv">${n0(v.cloned_by_count)}</p><p class="ml">${t("mini_users")}</p></div>
      <div class="well go" data-go="2"><p class="mv">${n0(v.usage_7d)}</p><p class="ml">${t("k_usage7_short")}</p></div>
      <div class="well go" data-go="3"><p class="mv">${n0(v.language_rank)}</p><p class="ml">${t("mini_rank")}</p></div>
    </div>
    <div class="side-links"><button type="button" class="btn jelly small" id="todayOpen">${t("add_today")}</button><button type="button" class="btn pillow small" data-tabgo="data">${t("tab_data")}</button></div>`;
}

// ---------- corridor (detail cards) ----------
function spark(data, invert = false) {
  if (!data || data.length < 2) return `<p class="sub">${t("no_chart_data")}</p>`;
  const W = 400, H = 100, min = Math.min(...data), max = Math.max(...data);
  const X = (i) => (i * W) / (data.length - 1);
  const Y = (v) => { const k = (v - min) / (max - min || 1); return 6 + (invert ? k : 1 - k) * (H - 12); };
  let d = `M0,${Y(data[0])}`;
  for (let i = 1; i < data.length; i++) { const cx = (X(i - 1) + X(i)) / 2; d += ` C${cx},${Y(data[i - 1])} ${cx},${Y(data[i])} ${X(i)},${Y(data[i])}`; }
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><defs>
    <linearGradient id="spLine" x1="0" x2="1"><stop offset="0" stop-color="#b39cff"/><stop offset=".5" stop-color="#7f9dff"/><stop offset="1" stop-color="#7fd6f0"/></linearGradient>
    <linearGradient id="spArea" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#b8a8ff" stop-opacity=".35"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
    <path class="sa" d="${d} L${W},${H} L0,${H} Z"/><path class="sl" d="${d}" vector-effect="non-scaling-stroke"/></svg>`;
}
// Bar chart. Bars grow up from a zero line, and down for losses. Few bars (≤ 8): every value is printed;
// many bars: the top one and the one under the pointer. Values sit outside the bar so the glass never covers them.
function bars(vals, labels, fmt) {
  if (!vals.length) return `<p class="sub">${t("no_chart_data")}</p>`;
  const up = Math.max(0, ...vals), down = Math.max(0, ...vals.map((v) => -v)), span = up + down || 1;
  const zero = (up / span) * 100, top = Math.max(...vals), all = vals.length <= 8;
  const cls = `dbars-in${down ? " has-neg" : ""}${all ? " show-all" : ""}`;
  return `<div class="${cls}" style="--zero:${zero.toFixed(2)}%">` + vals.map((v, i) => {
    const h = v ? Math.max(3, (Math.abs(v) / span) * 100) : 0;
    return `<div class="dbar${v === top && v > 0 ? " top" : ""}${v < 0 ? " neg" : ""}" style="--h:${h.toFixed(2)}%;--i:${i}">` +
      `<div class="plot"><i></i><b>${fmt(v)}</b></div><span>${labels[i]}</span></div>`;
  }).join("") + "</div>";
}
function shareRows(pairs) {
  const total = pairs.reduce((a, [, v]) => a + v, 0) || 1;
  return pairs.map(([k, v]) => `<div><span>${esc(k)}</span><i style="--w:${Math.round((v / total) * 100)}%"></i><b>${Math.round((v / total) * 100)}%</b></div>`).join("");
}
const useCaseLabel = (k) => (S.use_cases[k] ? S.use_cases[k][lang] || S.use_cases[k].en : k === "other" ? t("other") : k);
function card(step, side, eyebrow, title, main, aside) {
  return `<section class="dcard glass" data-side="${side}" aria-label="${esc(title)}">
    <header class="dt-head"><span class="step">${String(step).padStart(2, "0")}</span><div><p class="eyebrow">${eyebrow}</p><h2>${esc(title)}</h2></div></header>
    <div class="dt-grid"><div class="dt-main">${main}</div><aside class="dt-side">${aside}</aside></div></section>`;
}
function renderCorridor() {
  const v = V(), mth = thisMonth(), row = monthRow(mth), dr = dailyRevenue();
  const thisDays = dr.filter((r) => r.date.startsWith(mth));
  const day = row && row.through && row.through.startsWith(mth) ? +row.through.slice(8, 10) : +todayISO().slice(8, 10), dim = new Date(+mth.slice(0, 4), +mth.slice(5, 7), 0).getDate();
  const avg = thisDays.length ? thisDays.reduce((a, r) => a + r.v, 0) / thisDays.length : null;
  const best = thisDays.reduce((b, r) => (!b || r.v > b.v ? r : b), null);
  const prevM = new Date(+mth.slice(0, 4), +mth.slice(5, 7) - 2, 1), pm = `${prevM.getFullYear()}-${String(prevM.getMonth() + 1).padStart(2, "0")}`;
  const prevSame = dr.filter((r) => r.date.startsWith(pm) && +r.date.slice(8, 10) <= day).reduce((a, r) => a + r.v, 0);
  const growth = row && row.revenue_usd != null && prevSame > 0 ? Math.round((100 * (row.revenue_usd - prevSame)) / prevSame) : null;
  // the saved running totals themselves (weekly totals too), not a sum of single days
  const cumSeries = S.series.earnings.filter((r) => r.revenue_usd != null).map((r) => r.revenue_usd);
  const c1 = card(1, -1, `${mth} ・ ${t("day_1_to", { d: day })}`, t("c_month"),
    `<div class="dt-hero"><p class="dt-big">${moneyNum(row && row.revenue_usd, row && row.revenue_jpy)}</p>
      <p class="dt-yen">${row ? "" : t("no_csv")}
      ${growth != null ? `<b class="${growth >= 0 ? "up" : "warn"}">${growth >= 0 ? "+" : "−"}${Math.abs(growth)}%</b> <span>${t("vs_last_month", { v: M(prevSame) })}</span>` : ""}</p></div>
     <div class="dt-stats">
      <div class="well"><p class="ml">${t("avg_day")}</p><p class="mv">${M(avg)}</p></div>
      <div class="well"><p class="ml">${t("best_day")}</p><p class="mv">${best ? M(best.v) + ` <small>${md(best.date)}</small>` : "—"}</p></div>
      <div class="well"><p class="ml">${t("month_end")}</p><p class="mv">${avg != null ? M(avg * dim) : "—"}</p></div></div>
     <div class="well bars-wrap"><p class="ml">${t("daily_rev")}</p><div class="dbars">${bars(thisDays.map((r) => r.v), thisDays.map((r) => md(r.date)), (x) => M(x))}</div></div>`,
    `<div class="well box"><p class="ml">${t("k_revenue")}</p><p class="mv big2">${M(v.revenue_usd, 2, v.revenue_jpy)}</p><p class="sub">${S.settings.published_date ? t("since", { d: S.settings.published_date.slice(0, 10) }) : ""}</p><div class="spark">${spark(cumSeries)}</div></div>
     <div class="well box"><p class="ml">${t("credits_req")}</p><p class="mv">${n0(v.credits)} <small>${t("chars")}</small></p><p class="mv">${n0(v.requests)} <small>${t("reqs")}</small></p>
      <p class="sub">${v.credits && v.revenue_usd ? t("per_1k", { v: M((v.revenue_usd / v.credits) * 1000, 3) }) : ""}</p></div>`);

  const users = snapSeries("cloned_by_count"), last90 = users.slice(-90);
  const perDay = users.length > 7 ? (users[users.length - 1].v - users[users.length - 8].v) / 7 : null;
  const c2 = card(2, 1, t("c_users_eye"), t("c_users"),
    `<div class="dt-hero"><p class="dt-big">${num(v.cloned_by_count)}<small>${t("people")}</small></p>
      <p class="dt-yen"><b class="up">${signed(CH("cloned_by_count"))}</b> <span>${t("d7")}</span> <b class="up">${signed(CH("cloned_by_count", "d30"))}</b> <span>${t("d30")}</span></p></div>
     <div class="well bars-wrap"><p class="ml">${t("users_90")}</p><div class="spark tall">${spark(last90.map((r) => r.v))}</div></div>`,
    `<div class="well box"><p class="ml">${t("k_usage7")}</p><p class="mv big2">${n0(v.usage_7d)}</p><div class="spark">${spark(snapSeries("usage_7d").slice(-30).map((r) => r.v))}</div></div>
     <div class="dt-stats two"><div class="well"><p class="ml">${t("users_per_day")}</p><p class="mv">${perDay != null ? perDay.toFixed(1) : "—"}<small>${t("people")}</small></p></div>
      <div class="well"><p class="ml">${t("rev_per_user")}</p><p class="mv">${v.revenue_usd != null && v.cloned_by_count ? M(v.revenue_usd / v.cloned_by_count, 3) : "—"}</p></div></div>`);

  const rk = (label, r, tot, ch, plus, extra = "") => {
    const pct = r != null && tot ? Math.max(1, Math.round(100 * (1 - (r - 1) / tot))) : null;
    return `<div class="well rk"><p class="ml">${label}${plus ? ' <i class="tag">Plus</i>' : ""}</p><p class="mv big2">${n0(r)}<small>${tot ? "/ " + n0(tot) : ""}</small></p>
      ${ch === undefined ? `<p class="d"><span>${extra}</span></p>` : deltaLine(ch == null ? null : -ch)}<div class="meter"><i style="--w:${pct ?? 0}%"></i></div>
      <p class="sub">${pct != null ? t("top_pct", { p: (100 - pct + 1 > 100 ? 100 : Math.max(0.1, 100 * (r - 1) / tot)).toFixed(1) }) : "—"}</p></div>`;
  };
  const rp = S.series.snapshots.slice(-30).map((r) => (r.language_rank != null ? -r.language_rank : null)).filter((x) => x != null);
  const c3 = card(3, -1, [S.settings.language, useCaseLabel(S.settings.use_case)].filter(Boolean).join(" ・ "), t("c_rank"),
    `<div class="ranks">${rk(t("r_lang"), v.language_rank, v.language_total, CH("language_rank"))}${rk(t("r_cat"), v.language_category_rank, v.language_category_total, CH("language_category_rank"))}${rk(t("r_world_cat"), v.world_category_rank, v.world_category_total, CH("world_category_rank"))}</div>
     <div class="well bars-wrap"><p class="ml">${t("rank_30")}</p><div class="spark tall">${spark(rp)}</div></div>`,
    `<div class="well box"><p class="ml">${t("k_creators")}</p><p class="mv big2">${n0(v.language_creators)}<small>${t("people")}</small></p>${deltaLine(CH("language_creators"), { good: "down" })}</div>
     <div class="well box note"><p class="ml">${t("hint")}</p><p>${rankNote()}</p></div>`);

  $("#corridor").innerHTML = c1 + c2 + c3;
  const names = ["tab_dash", "c_month", "c_users", "c_rank"];
  $("#dots").innerHTML = names.map((k, i) => `<button type="button" data-go="${i}"><b></b><span>${t(k)}</span></button>`).join("");
  $("#track").innerHTML = names.map(() => "<i></i>").join("");
  cards = $$(".dcard"); dots = $$("#dots button");
  cards.forEach((c) => io.observe(c));
}

function rankNote() {
  const v = V(), parts = [];
  const c = CH("language_rank");
  if (c != null) parts.push(c > 0 ? t("note_rank_down", { n: n0(c) }) : c < 0 ? t("note_rank_up", { n: n0(-c) }) : t("note_rank_flat"));
  if (v.language_rank == null) parts.push(t("note_sync"));
  return parts.join(" ") || "—";
}

// ---------- management views ----------
const field = (id, label, input) => `<label class="fld"><span>${label}</span>${input}</label>`;
const inp = (id, type = "text", attrs = "") => `<input id="${id}" type="${type}" ${attrs}>`;
const sel = (id, opts, value) => `<select id="${id}">${opts.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(value) ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
const table = (heads, rows, empty) => rows.length
  ? `<div class="tbl"><table><thead><tr>${heads.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`
  : `<p class="sub empty-row">${empty || t("no_data")}</p>`;
const del = (attr) => `<button type="button" class="x-btn" ${attr} aria-label="${t("delete")}">×</button>`;
const hero = (eye, title) => `<div class="hero"><p class="eyebrow">${eye}</p><h1>${title}</h1></div>`;
const EL_ANALYTICS = "https://elevenlabs.io/app/voices-earnings/analytics";
function renderData() {
  const rows = S.earnings.slice().reverse().map((e) => `<tr><td>${e.date}</td><td>${M(e.revenue_usd)}</td><td>${n0(e.credits)}</td><td>${n0(e.requests)}</td><td><small>${e.source === "csv_week" ? t("src_csv_week") : esc(e.source)}</small></td><td>${esc(e.note || "")}</td><td>${del(`data-del-earn="${e.date}"`)}</td></tr>`);
  $("#v-data").innerHTML = hero(t("data_eye"), t("tab_data")) + `
    <article class="panel"><p class="k">${t("csv_title")}</p><p class="sub">${t("csv_desc")}</p>
      <ol class="csv-steps">${[1, 2, 3, 4].map((i) => `<li>${t("csv_step_" + i)}</li>`).join("")}</ol><p class="sub">${t("csv_week_note")}</p>
      <div class="toolbar"><a class="btn jelly" href="${EL_ANALYTICS}" target="_blank" rel="noopener">${t("csv_open")} ↗</a></div>
      <div class="drop" id="drop" tabindex="0">${t("csv_drop")}</div><input type="file" id="csvInput" accept=".csv,text/csv" multiple hidden></article>
    <article class="panel"><p class="k">${t("manual_title")}</p><p class="sub">${t("manual_desc")}</p>
      <form class="form-grid" id="manualForm">
        ${field("", t("date"), inp("mDate", "date", `value="${todayISO()}" required`))}
        ${field("", t("revenue_usd"), inp("mRevenue", "number", 'step="0.0001" min="0"'))}
        ${field("", t("chars"), inp("mCredits", "number", 'min="0"'))}
        ${field("", t("reqs"), inp("mRequests", "number", 'min="0"'))}
        ${field("", t("memo"), inp("mNote"))}
        <div class="form-actions"><button class="btn jelly" type="submit">${t("save")}</button></div>
      </form></article>
    <article class="panel"><p class="k">${t("history")}</p>${table([t("date"), t("cum_rev"), t("col_chars"), t("col_reqs"), t("source"), t("memo"), ""], rows)}</article>`;
}

// home: enter today's numbers from the earnings page without leaving the home screen
function openToday() {
  let d = $("#todayDlg");
  if (!d) { d = document.createElement("dialog"); d.id = "todayDlg"; d.className = "today-dlg"; document.body.appendChild(d); }
  const last = (S.earnings || []).reduce((m, e) => (!m || e.date > m.date ? e : m), null) || {}, ph = (v) => (v == null ? "" : `placeholder="${t("today_last")} ${v}"`);
  d.innerHTML = `<form id="todayForm" class="form-grid">
    <p class="k" style="grid-column:1/-1">${t("today_title")}</p><p class="sub" style="grid-column:1/-1;margin:0">${t("manual_desc")}</p>
    ${field("", t("date"), inp("tDate", "date", `value="${todayISO()}" required`))}
    ${field("", t("today_rev"), inp("tRevenue", "number", `step="0.0001" min="0" ${ph(last.revenue_usd)}`))}
    ${field("", t("today_chars"), inp("tCredits", "number", `min="0" ${ph(last.credits)}`))}
    ${field("", t("today_reqs"), inp("tRequests", "number", `min="0" ${ph(last.requests)}`))}
    ${field("", t("memo"), inp("tNote"))}
    <div class="form-actions"><button class="btn pillow" type="button" id="todayClose">${t("close")}</button><button class="btn jelly" type="submit">${t("save")}</button></div></form>`;
  d.querySelector("#todayClose").onclick = () => d.close();
  d.onclick = (e) => { if (e.target === d) d.close(); };
  d.showModal(); setTimeout(() => $("#tRevenue").focus(), 50);
}
document.addEventListener("click", (e) => { if (e.target.closest("#todayOpen")) openToday(); });


function renderSettings() {
  const s = S.settings;
  const ucs = [["", t("auto")], ...Object.entries(S.use_cases).map(([k, l]) => [k, l[lang] || l.en])];
  $("#v-settings").innerHTML = hero(t("settings_eye"), t("tab_settings")) + `
    <article class="panel"><p class="k">${t("settings_voice")}</p>
      <form class="form-grid" id="settingsForm">
        ${field("", t("api_key") + (S.api_key_set ? ` <small class="ok">✓ ${t("saved_key")}</small>` : ""), inp("sApiKey", "password", `autocomplete="off" placeholder="${S.api_key_set ? "••••••••" : "sk_..."}"`))}
        ${field("", "Voice ID", inp("sVoiceId", "text", `value="${esc(s.voice_id)}"`))}
        ${field("", t("voice_name"), inp("sVoiceName", "text", `value="${esc(s.voice_name)}"`))}
        ${field("", t("language"), inp("sLanguage", "text", `value="${esc(s.language)}" placeholder="ja"`))}
        ${field("", t("use_case"), sel("sUseCase", ucs, s.use_case))}
        ${field("", t("published"), inp("sPublished", "date", `value="${esc((s.published_date || "").slice(0, 10))}"`))}
        ${field("", t("fx") + (s.usd_jpy_rate_date ? ` <small>${esc(s.usd_jpy_rate_date)}</small>` : ""), inp("sFx", "number", `step="0.01" value="${esc(s.usd_jpy_rate)}"`))}
        <div class="form-actions"><button class="btn pillow" type="button" id="fxBtn">${t("fetch_fx")}</button><button class="btn jelly" type="submit">${t("save")}</button></div>
      </form><p class="sub">${t("key_note")}</p></article>
    <article class="panel"><p class="k">${t("display")}</p>
      <div class="form-grid">${field("", t("ui_lang"), sel("sUiLang", [["ja", "日本語"], ["en", "English"]], lang))}</div></article>
    <article class="panel"><p class="k">${t("ai_title")}</p><p class="sub">${t("ai_desc")}</p><pre class="code">cd tracker-for-elevenlabs
claude</pre></article>`;
}

// ---------- render everything ----------
function renderAll() {
  if (!S) return;
  applyI18n();
  renderPeriod();
  renderDash(); renderSide(); renderCorridor();
  renderData(); renderSettings();
  renderSync(S.sync);
  requestAnimationFrame(() => { layout(); setTimeout(applyRefraction, 60); });
}

// ---------- tabs ----------
const dockLens = $(".dock .lens");
function showTab(id, animate = true) {
  if (!$("#v-" + id)) id = "dash";
  if (animate && id !== tab) SFX.play("whoosh", 0.7);
  const changed = id !== tab;
  tab = id;
  try { localStorage.setItem("homeTab", id); } catch (e) { /* private mode */ }
  const btn = $(`.dock .tab[data-tab="${id}"]`);
  $$(".dock .tab").forEach((b) => b.classList.toggle("on", b === btn));
  placeLens(dockLens, btn, animate);
  if (!is3D()) { const strip = $(".dock-in"); strip.scrollTo({ left: btn.offsetLeft - (strip.clientWidth - btn.offsetWidth) / 2, behavior: animate ? "smooth" : "auto" }); }
  $$(".view").forEach((v) => { v.classList.toggle("on", v.id === "v-" + id); v.classList.remove("enter"); });
  const v = $("#v-" + id); void v.offsetWidth; if (animate && !still) v.classList.add("enter");
  $("#winBody").scrollTop = 0;
  document.body.classList.toggle("managing", id !== "dash");
  // back to the top when the tab changes (Home too), so the "Back to the top" buttons don't flash
  if (id !== "dash" || changed) { scrollTo(0, 0); if (changed) { cur = 0; document.body.classList.remove("away"); } }
  if (id === "dash") { drawChart(); }
  revealView(v);
}

// ---------- corridor camera ----------
let cards = [], dots = [], cur = 0, curStep = 0;
const dash = { win: $("#win"), dock: $(".dock"), side: $("#side"), finder: $("#finder"), creator: $("#creator"), course: $("#course") };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// each floating object follows the pointer with its own strength and lag, and bobs on its own rhythm,
// so the dock, the side panel and the three buttons no longer move as one block
const drift = {
  win: { f: 6, lag: 0.05, amp: 0, per: 1, ph: 0 },
  dock: { f: 22, lag: 0.07, amp: 4, per: 5.2, ph: 0.0 },
  side: { f: 18, lag: 0.06, amp: 4, per: 6.1, ph: 1.7 },
  course: { f: 30, lag: 0.09, amp: 5, per: 4.3, ph: 0.9 },
  finder: { f: 38, lag: 0.11, amp: 6, per: 4.9, ph: 2.6 },
  creator: { f: 26, lag: 0.08, amp: 5, per: 5.6, ph: 4.1 },
};
Object.values(drift).forEach((d) => { d.x = 0; d.y = 0; });
function driftOf(key) {
  const d = drift[key];
  if (reduceMotion || still) return "";
  d.x += (pointer.x * d.f - d.x) * d.lag; d.y += (pointer.y * d.f * 0.6 - d.y) * d.lag;
  const bob = d.amp ? Math.sin(performance.now() / 1000 / d.per * Math.PI * 2 + d.ph) * d.amp : 0;
  return `translate3d(${d.x.toFixed(2)}px, ${(d.y + bob).toFixed(2)}px, 0) `;
}
function arrive(c, on) {
  if (on && !c.classList.contains("arrived")) {
    c.classList.add("arrived");
    $$("[data-count]", c).forEach((el) => countUp(el, 150));
    if (is3D()) setTimeout(() => refractEl(c, 34, 56, "blur(18px) saturate(170%) brightness(1.06)"), 50);
  } else if (!on) c.classList.remove("arrived");
}
function frame() {
  if (is3D()) {
    const target = tab === "dash" ? scrollY / innerHeight : 0;
    cur += (target - cur) * (reduceMotion || still ? 1 : 0.085);
    if (Math.abs(target - cur) < 0.0005) cur = target;
    const step = Math.round(target);
    if (step !== curStep) { if (tab === "dash") SFX.play("whoosh"); curStep = step; }
    const k = clamp(cur, 0, 1.3), op = String(clamp(1 - k * 1.5, 0, 1)), pe = k > 0.3 ? "none" : "";
    dash.win.style.transform = driftOf("win") + `translateX(-50%) translateY(${-k * 5}vh) translateZ(${k * 1100}px)`;
    dash.dock.style.transform = driftOf("dock") + `translateX(${-k * 30}vw) translateZ(${140 + k * 900}px) rotateY(16deg)`;
    dash.side.style.transform = driftOf("side") + `translateX(${k * 30}vw) translateZ(${120 + k * 900}px) rotateY(-14deg)`;
    dash.finder.style.transform = driftOf("finder") + `translate(${-k * 25}vw, ${k * 20}vh) translateZ(${260 + k * 900}px) rotateY(12deg)`;
    dash.creator.style.transform = driftOf("creator") + `translate(${-k * 25}vw, ${k * 26}vh) translateZ(${230 + k * 900}px) rotateY(12deg)`;
    dash.course.style.transform = driftOf("course") + `translate(${-k * 25}vw, ${k * 14}vh) translateZ(${250 + k * 900}px) rotateY(12deg)`;
    Object.values(dash).forEach((o) => { o.style.opacity = op; o.style.pointerEvents = pe; });
    cards.forEach((c, i) => {
      const d = cur - (i + 1), side = +c.dataset.side;
      let x, z, ry, o;
      if (d <= 0) { const a = -d; x = side * (4 + a * 16); z = -a * 1500; ry = side * (-6 - a * 10); o = clamp(1.7 - a, 0, 1); }
      else { x = side * (4 + d * 46); z = d * 900; ry = side * (-6 + d * 22); o = clamp(1 - d * 1.6, 0, 1); }
      if (tab !== "dash") o = 0;
      c.style.transform = `translateX(${x}vw) translateZ(${z}px) rotateY(${ry}deg)`;
      c.style.opacity = o.toFixed(3);
      c.classList.toggle("near", o > 0.01);
      c.classList.toggle("focus", Math.abs(d) < 0.35 && tab === "dash");
      if (Math.abs(d) < 0.22) arrive(c, true); else if (Math.abs(d) > 0.9) arrive(c, false);
    });
    const idx = Math.round(cur);
    dots.forEach((b, i) => b.classList.toggle("on", i === idx));
    document.body.classList.toggle("away", cur > 0.15);
  } else document.body.classList.toggle("away", tab === "dash" && scrollY > innerHeight * 0.6);
  requestAnimationFrame(frame);
}
function goTo(k) {
  periodCtl.close(); syncCtl.close();
  if (tab !== "dash") showTab("dash");
  if (is3D()) scrollTo({ top: k * innerHeight, behavior: "smooth" });
  else if (k === 0) scrollTo({ top: 0, behavior: "smooth" });
  else if (cards[k - 1]) cards[k - 1].scrollIntoView({ behavior: "smooth", block: "start" });
}
// one step back along the corridor (or to the previous card on narrow screens)
function goPrev() {
  if (is3D()) return goTo(Math.max(0, Math.round(scrollY / innerHeight) - 1));
  let i = -1; cards.forEach((c, j) => { if (c.getBoundingClientRect().top <= 90) i = j; });
  goTo(Math.max(0, i));
}
$("#backPrev").addEventListener("click", goPrev);
const io = new IntersectionObserver((es) => es.forEach((e) => { if (!is3D() && e.isIntersecting) arrive(e.target, true); }), { threshold: 0.18 });
function resetForLayout() {
  if (!is3D()) [...Object.values(dash), ...cards].forEach((o) => { o.style.transform = ""; o.style.opacity = ""; o.style.pointerEvents = ""; });
}


// ---------- loading screen: shown while a button reads data, with what is happening and how far along ----------
const Loader = (() => {
  let el, tick, t0 = 0, shownAt = 0, bg = false, live = false;
  const q = (sel) => el.querySelector(sel);
  function ensure() {
    if (el) return;
    el = document.createElement("div"); el.id = "loader"; el.className = "loader"; el.hidden = true;
    el.innerHTML = `<div class="loader-card" role="status" aria-live="polite"><div class="loader-orb"><i></i></div>
      <p class="loader-title"></p><p class="loader-step"></p>
      <div class="loader-bar"><i></i></div><p class="loader-meta"><span class="loader-count"></span><span class="loader-time"></span></p>
      <button type="button" class="btn pillow small loader-bg"></button></div>`;
    document.body.appendChild(el);
    q(".loader-bg").onclick = () => { bg = true; hide(); toast(t("load_bg_note")); };
  }
  function hide() { if (!el) return; el.classList.remove("show", "done"); clearInterval(tick); setTimeout(() => { if (!el.classList.contains("show")) el.hidden = true; }, 250); document.body.removeAttribute("aria-busy"); }
  function show(title, step, opts = {}) {
    ensure(); bg = false; live = true; t0 = shownAt = Date.now();
    q(".loader-title").textContent = title; q(".loader-step").textContent = step || t("load_wait");
    q(".loader-bg").textContent = t("load_bg"); q(".loader-bg").hidden = !opts.background;
    el.classList.remove("done"); set(null, null);
    el.hidden = false; requestAnimationFrame(() => el.classList.add("show")); document.body.setAttribute("aria-busy", "true");
    clearInterval(tick); tick = setInterval(() => { q(".loader-time").textContent = t("load_elapsed", { s: Math.round((Date.now() - t0) / 1000) }); }, 500);
    q(".loader-time").textContent = t("load_elapsed", { s: 0 });
  }
  function set(cur, total, step) {
    if (!el) return;
    if (step) q(".loader-step").textContent = step;
    const bar = q(".loader-bar"), known = total > 0 && cur != null;
    bar.classList.toggle("indet", !known);
    bar.querySelector("i").style.width = known ? Math.max(3, Math.min(100, (cur / total) * 100)).toFixed(1) + "%" : "";
    q(".loader-count").textContent = known ? t("load_count", { c: cur, n: total, p: Math.floor((cur / total) * 100) }) : "";
  }
  async function finish(ok = true) {
    if (!el || !live) return; live = false;
    if (bg) { bg = false; return; }
    const wait = Math.max(0, 450 - (Date.now() - shownAt)); if (wait) await new Promise((r) => setTimeout(r, wait));
    if (ok) { set(1, 1, t("load_done")); q(".loader-count").textContent = ""; el.classList.add("done"); await new Promise((r) => setTimeout(r, 650)); }
    hide();
  }
  // run one request with the loading screen around it
  async function run(title, step, fn) { show(title, step); try { const r = await fn(); await finish(true); return r; } catch (e) { await finish(false); throw e; } }
  return { show, set, finish, run, get background() { return bg; }, get active() { return live; } };
})();

// ---------- period + sync ----------
const PERIODS = [[7, "p7"], [30, "p30"], [90, "p90"], [0, "pall"]];
function renderPeriod() {
  $("#periodVal").textContent = t(PERIODS.find(([d]) => d === currentDays)[1]);
  $("#periodOpts").innerHTML = PERIODS.map(([d, k]) => `<li role="option" data-days="${d}" class="${d === currentDays ? "sel" : ""}">${t(k)}</li>`).join("");
}
const periodCtl = morph($("#periodMenu"), $("#periodBtn"));
$("#periodOpts").addEventListener("click", (e) => {
  const li = e.target.closest("li"); if (!li) return;
  currentDays = +li.dataset.days; renderPeriod(); periodCtl.close(); drawChart();
});
// The free edition has one kind of sync, so the button starts it directly (Plus opens a menu here).
const syncCtl = { close() {} };
let pollT;
function renderSync(job) {
  const btn = $("#syncBtn");
  btn.classList.toggle("busy", !!(job && job.running));
  btn.disabled = !!(job && job.running);
}
$("#syncBtn").addEventListener("click", () => startSync());
async function startSync() {
  try {
    Loader.show(t("load_sync_today"), t("load_wait"), { background: true });
    const job = await api("/api/sync", {});
    renderSync(job);
    poll();
  } catch (e) { Loader.finish(false); toast(e.message, "err"); }
}

function stageText(job) {
  const st = (job.stage || "").replace(/_wait$/, "");
  return t("stage_" + st) !== "stage_" + st ? t("stage_" + st) : st;
}
async function poll() {
  clearTimeout(pollT);
  try {
    const job = await api("/api/sync");
    renderSync(job);
    if (job.running) {
      $("#dashEyebrow").textContent = t("syncing", { s: stageText(job), c: job.current || 0, n: job.total || "?" });
      if (Loader.active) Loader.set(job.current || 0, job.total || 0, stageText(job) || t("load_wait"));
      pollT = setTimeout(poll, 1000);
    } else {
      await Loader.finish(!job.error);
      S = await api("/api/state"); renderAll();
      if (job.error) toast(t("sync_error", { e: errMsg(job.error) }), "err"); else { toast(t("sync_done")); SFX.play("sparkle"); }
    }
  } catch (e) { pollT = setTimeout(poll, 4000); }
}

// ---------- events (delegated, so re-rendered views keep working) ----------
document.addEventListener("click", async (e) => {
  const el = e.target.closest("[data-go],[data-tabgo],.x-btn,#fxBtn,#drop");
  if (!el) return;
  if (el.dataset.go !== undefined) return goTo(+el.dataset.go);
  if (el.dataset.tabgo) { scrollTo(0, 0); return showTab(el.dataset.tabgo); }
  const d = el.dataset;
  if (d.delEarn && confirm(t("confirm_del_earn", { d: d.delEarn }))) {
    try { S = await api("/api/earnings/delete", { date: d.delEarn }); renderAll(); toast(t("deleted")); } catch (err) { toast(err.message, "err"); }
    return;
  }
  switch (el.id) {
    case "fxBtn": try { S = await Loader.run(t("load_fx"), t("load_fx_step"), () => api("/api/fx", {})); renderAll(); toast(t("saved")); } catch (err) { toast(err.message, "err"); } return;
    case "drop": $("#csvInput").click(); return;
  }
});
document.addEventListener("keydown", (e) => {
  if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-go]")) { e.preventDefault(); goTo(+e.target.dataset.go); }
  if (e.key === "Escape" && scrollY > 10 && tab === "dash") goTo(0);
});
document.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target, val = (id) => $("#" + id).value;
  try {
    if (f.id === "todayForm") {
      S = await api("/api/earnings", { date: val("tDate"), revenue_usd: val("tRevenue"), credits: val("tCredits"), requests: val("tRequests"), note: val("tNote") });
      $("#todayDlg").close(); renderAll(); toast(t("saved"));
    }
    if (f.id === "manualForm") {
      S = await api("/api/earnings", { date: val("mDate"), revenue_usd: val("mRevenue"), credits: val("mCredits"), requests: val("mRequests"), note: val("mNote") });
      renderAll(); toast(t("saved"));
    }
    if (f.id === "settingsForm") {
      S = await api("/api/settings", { api_key: val("sApiKey"), voice_id: val("sVoiceId"), voice_name: val("sVoiceName"), language: val("sLanguage").toLowerCase(),
        use_case: val("sUseCase"), published_date: val("sPublished"), usd_jpy_rate: val("sFx") });
      renderAll(); toast(t("saved"));
    }
  } catch (err) { if (!$("#toast").classList.contains("err")) toast(err.message, "err"); }
});
document.addEventListener("change", async (e) => {
  const el = e.target;
  if (el.id === "sUiLang") { lang = el.value; try { localStorage.setItem("lang", lang); } catch (err) { /* */ } api("/api/settings", { ui_language: lang }).catch(() => {}); renderAll(); }
  if (el.id === "csvInput") { importFiles(el.files); el.value = ""; }
});

["dragenter", "dragover"].forEach((ev) => document.addEventListener(ev, (e) => { const d = e.target.closest && e.target.closest("#drop"); if (d) { e.preventDefault(); d.classList.add("over"); } }));
["dragleave", "drop"].forEach((ev) => document.addEventListener(ev, (e) => { const d = e.target.closest && e.target.closest("#drop"); if (d) { e.preventDefault(); d.classList.remove("over"); if (ev === "drop") importFiles(e.dataTransfer.files); } }));
async function importFiles(files) {
  if (!files || !files.length) return;
  Loader.show(t("load_csv"), t("load_csv_read", { n: files.length }));
  let texts;
  try { texts = await Promise.all([...files].map((f) => f.text())); } catch (e) { await Loader.finish(false); toast(e.message, "err"); return; }
  Loader.set(null, null, t("load_csv_step", { n: files.length }));
  try {
    const r = await api("/api/csv", { texts });
    await Loader.finish(true);
    S = r.state; renderAll();
    const x = r.result;
    toast(t("imported", { m: x.metrics.join(", "), a: x.added, r: x.replaced, u: x.unchanged, d: x.latest_date }));
  } catch (e) { await Loader.finish(false); toast(t("err_" + e.message) !== "err_" + e.message ? t("err_" + e.message) : e.message, "err"); }
}
$$(".dock .tab").forEach((b) => b.addEventListener("click", () => { if (b.dataset.tab !== tab) { scrollTo(0, 0); showTab(b.dataset.tab); } }));
const segLens = $(".seg-lens");
$$(".seg button").forEach((b) => b.addEventListener("click", () => {
  $$(".seg button").forEach((x) => x.classList.toggle("on", x === b));
  placeLens(segLens, b);
  drawChart(b.dataset.s);
}));
addEventListener("scroll", () => { periodCtl.close(); }, { passive: true });

// ---------- start ----------
function layout() {
  placeLens(dockLens, $(".dock .tab.on"), false);
  placeLens(segLens, $(".seg button.on"), false);
}
async function load() {
  try { S = await api("/api/state"); } catch (e) { toast(e.message, "err"); return; }
  let saved = null;
  try { saved = localStorage.getItem("lang"); } catch (e) { /* */ }
  lang = saved || S.settings.ui_language || ((navigator.language || "").startsWith("ja") ? "ja" : "en");
  if (still) document.documentElement.classList.add("still");
  renderAll();
  let startTab = "dash";
  try { startTab = localStorage.getItem("homeTab") || "dash"; } catch (e) { /* */ }
  if (location.search.includes("tab=")) startTab = new URLSearchParams(location.search).get("tab");
  showTab(startTab, false);
  if (location.search.includes("go=")) { const k = +new URLSearchParams(location.search).get("go"); scrollTo(0, k * innerHeight); cur = k; }
  requestAnimationFrame(frame);
  if (S.sync && S.sync.running) { Loader.show(t("load_sync_today"), t("load_wait"), { background: true }); poll(); }
}
addEventListener("load", load);
let rz;
addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { layout(); drawChart(); applyRefraction(); resetForLayout(); }, 150); });
