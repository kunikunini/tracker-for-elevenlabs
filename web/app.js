// Tracker for ElevenLabs — browser UI. Data comes from GET /api/state (see core/server.py).

// Links shown in the footer. Marked as PR (affiliate). Change or remove freely in your copy.
const PROMO = {
  elevenlabs: "https://try.elevenlabs.io/Tracker-Plus",
  guide: "https://brmk.io/033pju",
};

let S = null; // last /api/state
let lang = "en";
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function t(key, vars) {
  let s = (I18N[lang] && I18N[lang][key]) || I18N.en[key] || key;
  for (const k in vars || {}) s = s.split(`{${k}}`).join(vars[k]);
  return s;
}

function applyI18n() {
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-t]").forEach((el) => { el.textContent = t(el.dataset.t); });
  $("findVoices").title = t("find_voices_title");
  $("openCourse").title = t("open_course_title");
  document.querySelectorAll("[data-ph]").forEach((el) => { el.placeholder = t(el.dataset.ph); });
  $("langSel").value = lang;
}

async function api(path, body) {
  const opts = body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
  const res = await fetch(path, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok && res.status !== 409) throw new Error(data.error || res.statusText);
  return data;
}

function msg(id, text, kind) {
  const el = $(id);
  el.textContent = text || "";
  el.className = "msg" + (kind ? " " + kind : "");
}

// ---------- formatting ----------
const n0 = (v) => (v == null ? "—" : Math.round(v).toLocaleString());
const usd = (v) => (v == null ? "—" : "$" + Number(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
function delta(v, { money = false, rank = false } = {}) {
  if (v == null) return "";
  if (v === 0) return `<span>±0</span>`;
  const good = rank ? v < 0 : v > 0;
  const shown = rank ? -v : v; // rank going from 10 to 7 = +3 places
  const txt = (shown > 0 ? "+" : "−") + (money ? "$" + Math.abs(shown).toFixed(2) : Math.abs(Math.round(shown)).toLocaleString());
  return `<span class="${good ? "up" : "down"}">${txt}</span>`;
}
function statusText(meta) {
  if (!meta || meta.status === "ok") return "";
  if (meta.status === "large") return t("creators_large");
  return t(meta.status === "not_entered" ? "not_entered" : "not_synced");
}

// ---------- render ----------
function render() {
  const s = S.settings, cur = S.current, v = cur.values, m = cur.meta, d7 = S.changes.d7;
  $("voiceLabel").textContent = [s.voice_name, cur.days_public != null ? t("days_public", { n: cur.days_public }) : ""].filter(Boolean).join(" · ");
  $("setupCard").hidden = !!(s.voice_id && cur.last_sync);
  const stale = cur.stale_after_last_sync || [];
  $("staleNote").hidden = !stale.length;
  $("staleNote").textContent = stale.length ? t("stale", { f: stale.join(", ") }) : "";

  const rank = (r, total) => (r == null ? "—" : `${n0(r)}<small> ${t("of")} ${n0(total)}</small>`);
  const kpis = [
    ["k_revenue", usd(v.revenue_usd) + (v.revenue_jpy != null && lang === "ja" ? `<small> ≈ ${n0(v.revenue_jpy)}円</small>` : ""), delta(d7.revenue_usd, { money: true }), m.revenue_usd],
    ["k_users", n0(v.cloned_by_count), delta(d7.cloned_by_count), m.cloned_by_count],
    ["k_credits", n0(v.credits), delta(d7.credits), m.credits],
    ["k_requests", n0(v.requests), delta(d7.requests), m.requests],
    ["k_lang_rank", rank(v.language_rank, v.language_total), delta(d7.language_rank, { rank: true }), m.language_rank],
    ["k_cat_rank", rank(v.language_category_rank, v.language_category_total), delta(d7.language_category_rank, { rank: true }), m.language_category_rank],
    ["k_world_cat", rank(v.world_category_rank, v.world_category_total), delta(d7.world_category_rank, { rank: true }), m.world_category_rank],
    ["k_usage7", n0(v.usage_7d), "", m.usage_7d],
    ["k_creators", n0(v.language_creators), delta(d7.language_creators),
      v.language_creators == null && v.language_total > 5000 ? { status: "large" } : m.language_creators],
  ];
  $("kpis").innerHTML = kpis.map(([k, val, d, meta]) => {
    const st = statusText(meta);
    const sub = st ? `<span>${st}</span>` : d ? `${t("d7")} ${d}` : "";
    return `<div class="kpi"><div class="label">${t(k)}</div><div class="value">${val}</div><div class="delta">${sub}</div></div>`;
  }).join("");

  renderCharts();
  renderMonthly();
  renderEarnings();
  renderSettings();
  renderSync(S.sync);
  $("promo").innerHTML = `<a href="${PROMO.elevenlabs}" target="_blank" rel="noopener sponsored">${t("promo_new")}</a> · ` +
    `<a href="${PROMO.guide}" target="_blank" rel="noopener sponsored">${t("promo_guide")}</a> ${t("pr")}`;
}

function within(rows) {
  const days = Number($("rangeSel").value);
  if (!rows.length) return rows;
  const end = new Date(rows[rows.length - 1].date);
  const start = new Date(end.getTime() - days * 86400000).toISOString().slice(0, 10);
  return rows.filter((r) => r.date >= start);
}

function renderCharts() {
  const css = getComputedStyle(document.documentElement);
  const c = (k) => css.getPropertyValue(k).trim();
  const earn = S.series.earnings.filter((r) => r.revenue_usd != null);
  const daily = [];
  for (let i = 1; i < earn.length; i++) daily.push({ x: earn[i].date, y: earn[i].revenue_usd - earn[i - 1].revenue_usd });
  if (earn.length === 1) daily.push({ x: earn[0].date, y: earn[0].revenue_usd });
  lineChart($("chartEarnings"), [{ points: within(daily.map((p) => ({ date: p.x, ...p }))), color: c("--c1") }], { bars: true, empty: t("no_data") });
  const snaps = within(S.series.snapshots);
  const pts = (k) => snaps.filter((r) => r[k] != null).map((r) => ({ x: r.date, y: r[k] }));
  lineChart($("chartUsers"), [{ points: pts("cloned_by_count"), color: c("--c1") }], { empty: t("no_data") });
  // Ranks have different pool sizes, so plot "top X%" (rank / total) to make them comparable.
  const ranks = [["language_rank", "language_total", "--c1", "rank_lang"], ["language_category_rank", "language_category_total", "--c2", "rank_cat"], ["world_category_rank", "world_category_total", "--c3", "rank_world"]];
  const pct = (k, tot) => snaps.filter((r) => r[k] != null && r[tot]).map((r) => ({ x: r.date, y: (100 * r[k]) / r[tot] }));
  lineChart($("chartRank"), ranks.map(([k, tot, col]) => ({ points: pct(k, tot), color: c(col) })), { invert: true, suffix: "%", empty: t("no_data") });
  $("rankLegend").innerHTML = ranks.map(([, , col, lbl]) => `<span><i style="background:${c(col)}"></i>${t(lbl)}</span>`).join("");
}

function renderMonthly() {
  const rows = S.monthly;
  if (!rows.length) { $("monthlyTable").innerHTML = `<tr><td class="muted">${t("no_data")}</td></tr>`; return; }
  $("monthlyTable").innerHTML = `<tr><th>${t("th_month")}</th><th>${t("th_earn")}</th><th>${t("th_chars")}</th><th>${t("th_req")}</th></tr>` +
    rows.slice().reverse().map((r) => `<tr><td>${r.month}</td><td>${usd(r.revenue_usd)}</td><td>${n0(r.credits)}</td><td>${n0(r.requests)}</td></tr>`).join("");
}

function renderEarnings() {
  const rows = S.earnings;
  if (!rows.length) { $("earningsTable").innerHTML = `<tr><td class="muted">${t("no_data")}</td></tr>`; return; }
  $("earningsTable").innerHTML = `<tr><th>${t("date")}</th><th>${t("revenue_usd")}</th><th>${t("credits")}</th><th>${t("requests")}</th><th>${t("th_source")}</th><th>${t("th_note")}</th><th></th></tr>` +
    rows.slice().reverse().map((r) => `<tr><td>${r.date}</td><td>${usd(r.revenue_usd)}</td><td>${n0(r.credits)}</td><td>${n0(r.requests)}</td><td>${esc(r.source)}</td><td>${esc(r.note)}</td><td><button class="btn link" data-del="${r.date}">${t("delete")}</button></td></tr>`).join("");
}

function renderSettings() {
  const s = S.settings;
  $("sApiKeyState").textContent = S.api_key_set ? t("key_set") : t("key_missing");
  $("sVoiceId").value = s.voice_id;
  $("sVoiceName").value = s.voice_name;
  $("sLanguage").value = s.language;
  $("sUseCase").innerHTML = `<option value="">${t("auto")}</option>` +
    Object.entries(S.use_cases).map(([k, l]) => `<option value="${k}">${esc(l[lang] || l.en)}</option>`).join("");
  $("sUseCase").value = s.use_case;
  $("sPublished").value = s.published_date ? s.published_date.slice(0, 10) : "";
  $("sFx").value = s.usd_jpy_rate;
  $("sFxDate").textContent = s.usd_jpy_rate_date ? t("fx_date", { d: s.usd_jpy_rate_date }) : "";
}

function renderSync(job) {
  const btn = $("syncBtn");
  btn.disabled = !!job.running;
  if (job.running) {
    const stage = I18N.en["stage_" + job.stage] ? t("stage_" + job.stage) : job.stage || "";
    $("syncState").textContent = t("syncing", { s: stage, c: job.current || 0, n: job.total || "?" });
  } else if (job.error) {
    $("syncState").innerHTML = `<span class="down">${esc(t("sync_error", { e: job.error }))}</span>`;
  } else if (S && S.current.last_sync_at) {
    $("syncState").textContent = t("last_sync", { t: S.current.last_sync_at.replace("T", " ").slice(0, 16) });
  } else {
    $("syncState").textContent = "";
  }
}

// ---------- actions ----------
async function load() {
  S = await api("/api/state");
  let saved = null;
  try { saved = localStorage.getItem("lang"); } catch (e) { /* ignore */ }
  if (!saved) lang = S.settings.ui_language || ((navigator.language || "").startsWith("ja") ? "ja" : "en");
  applyI18n();
  render();
}

async function startSync() {
  try {
    const job = await api("/api/sync", {});
    renderSync(job);
    poll();
  } catch (e) { $("syncState").innerHTML = `<span class="down">${esc(e.message)}</span>`; }
}

async function poll() {
  const job = await api("/api/sync");
  renderSync(job);
  if (job.running) return setTimeout(poll, 1000);
  await load();
}

async function importFiles(files) {
  const texts = await Promise.all([...files].map((f) => f.text()));
  try {
    const r = await api("/api/csv", { texts });
    S = r.state; render();
    const x = r.result;
    msg("csvMsg", t("imported", { m: x.metrics.join(", "), a: x.added, r: x.replaced, u: x.unchanged, d: x.latest_date }), "ok");
  } catch (e) { msg("csvMsg", e.message, "err"); }
}

function bind() {
  document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
  document.querySelectorAll("[data-goto]").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.goto)));
  $("langSel").addEventListener("change", () => {
    lang = $("langSel").value;
    try { localStorage.setItem("lang", lang); } catch (e) { /* private mode */ }
    applyI18n(); render();
  });
  $("syncBtn").addEventListener("click", () => startSync(false));
  $("rangeSel").addEventListener("change", renderCharts);
  window.addEventListener("resize", () => { if (S) renderCharts(); });

  const drop = $("drop");
  drop.addEventListener("click", () => $("csvInput").click());
  $("csvInput").addEventListener("change", (e) => { importFiles(e.target.files); e.target.value = ""; });
  ["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => importFiles(e.dataTransfer.files));

  $("mDate").value = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  $("manualForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      S = await api("/api/earnings", { date: $("mDate").value, revenue_usd: $("mRevenue").value, credits: $("mCredits").value, requests: $("mRequests").value, note: $("mNote").value });
      render(); msg("manualMsg", t("saved"), "ok");
    } catch (err) { msg("manualMsg", err.message, "err"); }
  });
  $("earningsTable").addEventListener("click", async (e) => {
    const d = e.target.dataset.del;
    if (!d || !confirm(t("confirm_delete", { d }))) return;
    S = await api("/api/earnings/delete", { date: d }); render();
  });

  $("settingsForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      S = await api("/api/settings", {
        api_key: $("sApiKey").value, voice_id: $("sVoiceId").value, voice_name: $("sVoiceName").value,
        language: $("sLanguage").value.toLowerCase(), use_case: $("sUseCase").value, published_date: $("sPublished").value,
        usd_jpy_rate: $("sFx").value,
      });
      $("sApiKey").value = "";
      render(); msg("settingsMsg", t("saved"), "ok");
    } catch (err) { msg("settingsMsg", err.message, "err"); }
  });
  $("fxBtn").addEventListener("click", async () => {
    try { S = await api("/api/fx", {}); render(); } catch (err) { msg("settingsMsg", err.message, "err"); }
  });


}

function showTab(id) {
  if (!document.getElementById(id)) id = "dashboard";  // e.g. a tab saved by an older version
  document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === id));
  document.querySelectorAll(".page").forEach((p) => p.classList.toggle("active", p.id === id));
  if (id === "dashboard" && S) renderCharts();
  try { localStorage.setItem("tab", id); } catch (e) { /* ignore */ }
}

function debounce(fn, ms) { let h; return (...a) => { clearTimeout(h); h = setTimeout(() => fn(...a), ms); }; }

(function init() {
  try { lang = localStorage.getItem("lang") || lang; } catch (e) { /* ignore */ }
  bind();
  let tab = "dashboard";
  try { tab = localStorage.getItem("tab") || tab; } catch (e) { /* ignore */ }
  showTab(tab);
  load().catch((e) => { document.querySelector("main").insertAdjacentHTML("afterbegin", `<div class="stale">${esc(e.message)}</div>`); });
})();
