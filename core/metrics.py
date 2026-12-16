"""All numbers shown anywhere (dashboard, CLI status) come from this module.

Rules
- current values = the LAST SAVED non-null value of each field, with the date it came from.
  A sync that fails for one field keeps showing the previous good value (and says so).
- Missing data is None with a status ("not_entered" / "not_synced" / "no_rate"), never 0.
"""
import datetime as dt

from . import db

EARNING_KEYS = ["revenue_usd", "credits", "requests"]
SNAPSHOT_KEYS = [
    "cloned_by_count", "usage_7d", "usage_1y",
    "language_rank", "language_total", "language_category_rank", "language_category_total",
    "world_category_rank", "world_category_total", "world_total_voices", "world_overall_rank",
    "language_creators", "world_creators",
]


def _last(rows, key):
    for row in reversed(rows):
        value = row.get(key)
        if value is not None and value != "":
            return row, value
    return None, None


def _value_on(rows, key, date):
    """Value of `key` on exactly that date (None when the day is not saved)."""
    for row in rows:
        if row["date"] == date:
            return row.get(key)
    return None


def _value_on_or_before(rows, key, date):
    """Last non-null value of `key` with row date <= date."""
    best = None
    for row in rows:
        if row["date"] > date:
            break
        if row.get(key) is not None:
            best = row[key]
    return best


def _float(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def current(conn):
    settings = db.get_settings(conn)
    snaps = db.snapshots(conn)
    earns = db.earnings(conn)
    values, meta = {}, {}

    for key in EARNING_KEYS:
        row, value = _last(earns, key)
        values[key] = value
        meta[key] = {"date": row["date"], "status": "ok", "source": row["source"]} if row else {"status": "not_entered"}
    for key in SNAPSHOT_KEYS:
        row, value = _last(snaps, key)
        values[key] = value
        meta[key] = {"date": row["date"], "status": "ok"} if row else {"status": "not_synced"}

    row, langs = _last(snaps, "verified_languages")
    values["verified_languages"] = langs or []

    fx = _float(settings.get("usd_jpy_rate"))
    if values["revenue_usd"] is None:
        values["revenue_jpy"] = None
        meta["revenue_jpy"] = {"status": "not_entered"}
    elif not fx:
        values["revenue_jpy"] = None
        meta["revenue_jpy"] = {"status": "no_rate"}
    else:
        values["revenue_jpy"] = int(round(float(values["revenue_usd"]) * fx))
        meta["revenue_jpy"] = {"status": "ok", "date": meta["revenue_usd"]["date"]}

    last_sync = snaps[-1]["date"] if snaps else None
    stale = [k for k in ("cloned_by_count", "usage_7d", "language_rank", "language_category_rank", "world_category_rank")
             if last_sync and meta[k].get("date") and meta[k]["date"] < last_sync]

    days_public = None
    if settings.get("published_date"):
        try:
            days_public = (dt.date.fromisoformat(db.today()) - dt.date.fromisoformat(settings["published_date"][:10])).days
        except ValueError:
            days_public = None

    return {
        "as_of": db.today(),
        "last_sync": last_sync,
        "last_sync_at": snaps[-1].get("synced_at") if snaps else None,
        "stale_after_last_sync": stale,
        "days_public": days_public,
        "days_from": (settings.get("published_date") or "")[:10] or None,
        "usd_jpy_rate": fx,
        "values": values,
        "meta": meta,
    }


def changes(conn, days):
    """Change of each metric over the last `days` days (None when there is no earlier data)."""
    snaps, earns = db.snapshots(conn), db.earnings(conn)
    out = {}
    for rows, keys in ((earns, EARNING_KEYS), (snaps, ["cloned_by_count", "language_rank", "language_category_rank", "world_category_rank",
                                                      "language_creators", "world_creators"])):
        if not rows:
            for k in keys:
                out[k] = None
            continue
        end = rows[-1]["date"]
        start = (dt.date.fromisoformat(end) - dt.timedelta(days=days)).isoformat()
        for k in keys:
            now_v = _value_on_or_before(rows, k, end)
            # one day: only the day right before counts (a weekly total from a few days back is not "yesterday")
            then_v = _value_on(rows, k, start) if days == 1 else _value_on_or_before(rows, k, start)
            out[k] = None if now_v is None or then_v is None else now_v - then_v
    return out


def monthly(conn):
    """Per-month revenue / credits / requests (from cumulative earnings)."""
    settings = db.get_settings(conn)
    earns = db.earnings(conn)
    fx = _float(settings.get("usd_jpy_rate"))

    months = sorted({r["date"][:7] for r in earns})
    out = []
    for month in months:
        first_day = month + "-01"
        before = (dt.date.fromisoformat(first_day) - dt.timedelta(days=1)).isoformat()
        month_rows = [r for r in earns if r["date"].startswith(month)]
        end = month_rows[-1]["date"]
        row = {"month": month, "through": end}
        for k in EARNING_KEYS:
            e = _value_on_or_before(earns, k, end)
            b = _value_on_or_before(earns, k, before)
            row[k] = None if e is None else (round(e - (b or 0), 4) if k == "revenue_usd" else e - (b or 0))
        row["revenue_jpy"] = None if row["revenue_usd"] is None or not fx else int(round(row["revenue_usd"] * fx))
        out.append(row)
    return out


def series(conn):
    """Daily series for charts."""
    snaps, earns = db.snapshots(conn), db.earnings(conn)
    return {
        "snapshots": [{k: r.get(k) for k in ["date"] + SNAPSHOT_KEYS} for r in snaps],
        "earnings": [{k: r.get(k) for k in ["date"] + EARNING_KEYS} for r in earns],
    }
