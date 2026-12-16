"""Import the CSV exports from the ElevenLabs Voice Library earnings page.

Supported layouts (the value is always the last column):
  Time,<metric>                              (all voices)
  Time,voice_id,voice_name,<metric>          (by voice)

Daily CSVs (ElevenLabs gives daily rows for periods of 100 days or less): we add the days up and store the
running total per day in `earnings`. The total continues from a saved total: a weekly total inside the file's
days if there is one, else the day before the file's first day. With nothing saved before the file, it starts
at zero. If the day before the file is missing but older days are saved, we refuse with "csv_gap".

Weekly (or 3.5-day / monthly) CSVs, e.g. "All time": each row is the total of one period that starts on the
row's date and ends the day before the next row (the last one ends today at the latest). We store the
running total on each period's last day (source "csv_week"). These totals come straight from ElevenLabs,
so when a saved daily total on such a day differs, every saved total after the previous period is moved by the
difference (the day-to-day gains stay the same, only the level is corrected). Every overwrite is archived.
"""
import csv
import datetime as dt
import io
from pathlib import Path

from . import db

# Header words per metric (English and Japanese UI exports).
METRIC_WORDS = {
    "revenue_usd": ("revenue", "earnings", "収益"),
    "credits": ("credits", "character", "文字使用量", "キャラクター", "クレジット"),
    "requests": ("requests", "リクエスト"),
}


def metric_of(header):
    h = str(header or "").strip().lower()
    for key, words in METRIC_WORDS.items():
        if any(w.lower() in h for w in words):
            return key
    return None


def parse_any(text, voice_id=""):
    """CSV text -> (metric, {date: value}, daily?). Raises ValueError for unknown layouts."""
    rows = list(csv.reader(io.StringIO(str(text).lstrip("﻿"))))
    if len(rows) < 2 or len(rows[0]) < 2:
        raise ValueError("Unexpected CSV layout (first row must be Time and a metric).")
    header = [h.strip().lower() for h in rows[0]]
    metric = metric_of(rows[0][-1])
    if not metric:
        raise ValueError(f"Column '{rows[0][-1]}' is not supported.")
    vid_col = header.index("voice_id") if "voice_id" in header else None
    daily = {}
    for r in rows[1:]:
        if len(r) < len(header) or not r[0].strip():
            continue
        if vid_col is not None and voice_id and r[vid_col].strip() != voice_id:
            continue
        date = r[0].strip()[:10]
        dt.date.fromisoformat(date)
        daily[date] = daily.get(date, 0.0) + float(r[-1] or 0)
    days = sorted(dt.date.fromisoformat(d) for d in daily)
    return metric, daily, all((b - a).days == 1 for a, b in zip(days, days[1:]))


def parse(text, voice_id=""):
    """Daily CSV text -> (metric, {date: daily value}). Raises "not_daily_csv" for weekly files."""
    metric, values, is_daily = parse_any(text, voice_id)
    if not is_daily:
        raise ValueError("not_daily_csv")
    return metric, values


def periods(values, today=None):
    """{period start: total} -> [(start, end, total)]; a period ends the day before the next one starts."""
    starts = sorted(values)
    today = dt.date.fromisoformat(today or db.today())
    out = []
    for i, s in enumerate(starts):
        a = dt.date.fromisoformat(s)
        if i + 1 < len(starts):
            end = dt.date.fromisoformat(starts[i + 1]) - dt.timedelta(days=1)
        else:
            gaps = sorted((dt.date.fromisoformat(y) - dt.date.fromisoformat(x)).days for x, y in zip(starts, starts[1:]))
            step = gaps[len(gaps) // 2] if gaps else 7
            if step >= 28:  # monthly: to the end of that month
                end = (a.replace(day=28) + dt.timedelta(days=4)).replace(day=1) - dt.timedelta(days=1)
            else:
                end = a + dt.timedelta(days=step - 1)
        out.append((s, min(end, today).isoformat(), values[s]))
    return out


def _base(conn, metric, daily):
    """Running total just before the file's first day.

    A weekly total saved on one of the file's days wins (it is what ElevenLabs reports); otherwise the saved
    total on the day before the first day; 0 when nothing is saved before the file.
    """
    first = min(daily)
    anchor = conn.execute(f"SELECT date, {metric} AS v FROM earnings WHERE source='csv_week' AND {metric} IS NOT NULL "
                          "AND date >= ? AND date <= ? ORDER BY date LIMIT 1", (first, max(daily))).fetchone()
    if anchor is not None:
        return float(anchor["v"]) - sum(v for d, v in daily.items() if d <= anchor["date"])
    row = conn.execute(f"SELECT date, {metric} AS v FROM earnings WHERE date < ? AND {metric} IS NOT NULL "
                       "ORDER BY date DESC LIMIT 1", (first,)).fetchone()
    if row is None:
        return 0.0
    if row["date"] != (dt.date.fromisoformat(first) - dt.timedelta(days=1)).isoformat():
        raise ValueError("csv_gap")
    return float(row["v"])


def _cast(metric, v):
    return round(v, 4) if metric == "revenue_usd" else int(round(v))


def _import_weekly(conn, metric, values, counts, today=None):
    """Store the running total at the end of each period and correct saved totals that disagree."""
    tol = 0.005 if metric == "revenue_usd" else 0.5
    plist = periods(values, today)
    if not plist:
        return None
    first = plist[0][0]
    before = conn.execute(f"SELECT date, {metric} AS v FROM earnings WHERE date < ? AND {metric} IS NOT NULL "
                          "ORDER BY date DESC LIMIT 1", (first,)).fetchone()
    total = 0.0
    if before is not None:
        if before["date"] != (dt.date.fromisoformat(first) - dt.timedelta(days=1)).isoformat():
            raise ValueError("csv_gap")
        total = float(before["v"])
    prev_end, latest = (dt.date.fromisoformat(first) - dt.timedelta(days=1)).isoformat(), None
    missing = []
    for start, end, v in plist:
        total += v
        want = _cast(metric, total)
        row = conn.execute(f"SELECT {metric} AS v FROM earnings WHERE date=?", (end,)).fetchone()
        if row is not None and row["v"] is not None:
            diff = want - row["v"]
            if abs(diff) > tol:  # move every saved total after the previous period by the difference
                for r in conn.execute(f"SELECT date, source, {metric} AS v FROM earnings WHERE date > ? AND {metric} IS NOT NULL "
                                      "ORDER BY date", (prev_end,)).fetchall():
                    counts[db.upsert_earning(conn, r["date"], {metric: _cast(metric, r["v"] + diff)},
                                             source=r["source"] or "csv", commit=False)] += 1
            else:
                counts["unchanged"] += 1
        else:
            missing.append((end, want))
        prev_end, latest = end, (end, want)
    for end, want in missing:  # after the corrections: add a week total only where it fits between saved days
        lo = conn.execute(f"SELECT {metric} AS v FROM earnings WHERE date < ? AND {metric} IS NOT NULL "
                          "ORDER BY date DESC LIMIT 1", (end,)).fetchone()
        hi = conn.execute(f"SELECT {metric} AS v FROM earnings WHERE date > ? AND {metric} IS NOT NULL "
                          "ORDER BY date LIMIT 1", (end,)).fetchone()
        if (lo is None or lo["v"] <= want + tol) and (hi is None or want <= hi["v"] + tol):
            counts[db.upsert_earning(conn, end, {metric: want}, source="csv_week", commit=False)] += 1
        else:
            counts["skipped"] = counts.get("skipped", 0) + 1
    return latest


def import_texts(conn, texts, voice_id="", today=None):
    """Import one or more CSV texts (daily or weekly). Returns a summary dict."""
    series, weekly = {}, {}
    for text in texts:
        metric, values, is_daily = parse_any(text, voice_id)
        (series if is_daily else weekly)[metric] = values
    if not series and not weekly:
        raise ValueError("No CSV to import.")
    counts = {"added": 0, "replaced": 0, "unchanged": 0}
    latest_w = {}
    for metric, values in weekly.items():  # weekly first: its totals anchor the daily files
        if values:
            latest_w[metric] = _import_weekly(conn, metric, values, counts, today)
    cumulative = {}
    for metric, daily in series.items():
        if not daily:
            continue
        total = _base(conn, metric, daily)
        for date in sorted(daily):
            total += daily[date]
            cumulative.setdefault(date, {})[metric] = _cast(metric, total)
    if not cumulative and not any(latest_w.values()):
        raise ValueError("The CSV has no rows for this voice.")
    for date in sorted(cumulative):
        counts[db.upsert_earning(conn, date, cumulative[date], source="csv", commit=False)] += 1
    conn.commit()
    if cumulative:
        latest = max(cumulative)
        out = cumulative[latest]
    else:
        latest = max(d for d, _ in latest_w.values() if d)
        out = {m: v[1] for m, v in latest_w.items() if v and v[0] == latest}
    return {"metrics": sorted(set(series) | set(weekly)), "weekly": sorted(weekly), **counts,
            "latest_date": latest, "latest": out}


def import_files(conn, paths, voice_id=""):
    return import_texts(conn, [Path(p).read_text(encoding="utf-8-sig") for p in paths], voice_id)


def newest_by_metric(folder=None):
    """{key: newest elevenlabs_export_*.csv} in ~/Downloads (only files that can be imported).

    The key is the metric for daily files and "<metric>_week" for weekly ones, so one of each can be taken.
    """
    folder = Path(folder or Path.home() / "Downloads")
    newest = {}
    for f in folder.glob("elevenlabs_export_*.csv"):
        try:
            metric, _, is_daily = parse_any(f.read_text(encoding="utf-8-sig"))
        except (ValueError, OSError, UnicodeDecodeError):
            continue
        key = metric if is_daily else metric + "_week"
        if key not in newest or f.stat().st_mtime > newest[key].stat().st_mtime:
            newest[key] = f
    return newest


def newest_in_downloads(folder=None):
    """Newest elevenlabs_export_*.csv per metric in ~/Downloads."""
    return list(newest_by_metric(folder).values())
