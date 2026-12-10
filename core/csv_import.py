"""Import the CSV exports from the ElevenLabs Voice Library earnings page.

Supported layouts (the value is always the last column):
  Time,<metric>                              (all voices)
  Time,voice_id,voice_name,<metric>          (by voice)

The CSV holds DAILY values. We add them up from the first day in the file and store the
running total per day in `earnings`. Export the full period (from the month you published)
so the totals start at zero.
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


def parse(text, voice_id=""):
    """CSV text -> (metric, {date: daily value}). Raises ValueError for unknown layouts."""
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
    return metric, daily


def import_texts(conn, texts, voice_id=""):
    """Import one or more CSV texts. Returns a summary dict."""
    series = {}
    for text in texts:
        metric, daily = parse(text, voice_id)
        series[metric] = daily
    if not series:
        raise ValueError("No CSV to import.")
    cumulative = {}
    for metric, daily in series.items():
        total = 0.0
        for date in sorted(daily):
            total += daily[date]
            cumulative.setdefault(date, {})[metric] = round(total, 4) if metric == "revenue_usd" else int(round(total))
    if not cumulative:
        raise ValueError("The CSV has no rows for this voice.")
    counts = {"added": 0, "replaced": 0, "unchanged": 0}
    for date in sorted(cumulative):
        counts[db.upsert_earning(conn, date, cumulative[date], source="csv", commit=False)] += 1
    conn.commit()
    latest = max(cumulative)
    return {"metrics": sorted(series), **counts, "latest_date": latest, "latest": cumulative[latest]}


def import_files(conn, paths, voice_id=""):
    return import_texts(conn, [Path(p).read_text(encoding="utf-8-sig") for p in paths], voice_id)


def newest_in_downloads(folder=None):
    """Newest elevenlabs_export_*.csv per metric in ~/Downloads."""
    folder = Path(folder or Path.home() / "Downloads")
    newest = {}
    for f in folder.glob("elevenlabs_export_*.csv"):
        try:
            metric, _ = parse(f.read_text(encoding="utf-8-sig"))
        except (ValueError, OSError, UnicodeDecodeError):
            continue
        if metric not in newest or f.stat().st_mtime > newest[metric].stat().st_mtime:
            newest[metric] = f
    return list(newest.values())
