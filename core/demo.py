"""Fill an EMPTY database with made-up sample data, to try the dashboard without an API key."""
import datetime as dt
import math
import random

from . import db


def fill(conn, days=120, seed=7):
    if db.earnings(conn) or db.snapshots(conn) or db.get_settings(conn).get("voice_id"):
        raise ValueError("The database is not empty. Use a separate folder: TRACKER_DATA_DIR=demo-data python3 tracker.py demo")
    rnd = random.Random(seed)
    end = dt.date.fromisoformat(db.today())
    start = end - dt.timedelta(days=days - 1)
    db.set_settings(conn, {
        "voice_id": "demo0000000000000000", "voice_name": "Demo Voice - Warm Narrator",
        "language": "en", "use_case": "narrative_story", "published_date": start.isoformat(),
        "usd_jpy_rate": "150", "usd_jpy_rate_date": end.isoformat(),
    })
    revenue = credits = requests = 0.0
    users = 3
    for i in range(days):
        d = (start + dt.timedelta(days=i)).isoformat()
        growth = 1 / (1 + math.exp(-(i - 45) / 12))
        day_chars = int((800 + 26000 * growth) * rnd.uniform(0.6, 1.4))
        credits += day_chars
        requests += max(1, day_chars // 55)
        revenue += day_chars * 0.000035
        users += int(rnd.uniform(0, 2) + 14 * growth * rnd.uniform(0.5, 1.5))
        db.upsert_earning(conn, d, {"revenue_usd": round(revenue, 4), "credits": int(credits), "requests": int(requests)},
                          source="demo", commit=False)
        lang_total, cat_total, world_cat_total = 9000 + i * 6, 1800 + i, 5200 + i * 3
        db.upsert_snapshot(conn, d, {
            "synced_at": d + "T09:00:00+00:00", "voice_name": "Demo Voice - Warm Narrator",
            "cloned_by_count": users, "usage_7d": int(day_chars * 7 * rnd.uniform(0.9, 1.1)),
            "language_rank": max(1, int(lang_total * (0.45 - 0.4 * growth) * rnd.uniform(0.9, 1.1))), "language_total": lang_total,
            "language_category_rank": max(1, int(cat_total * (0.3 - 0.27 * growth) * rnd.uniform(0.85, 1.15))), "language_category_total": cat_total,
            "world_category_rank": max(1, int(world_cat_total * (0.5 - 0.42 * growth) * rnd.uniform(0.9, 1.1))), "world_category_total": world_cat_total,
            "world_total_voices": 25000 + i * 20, "language_creators": 6200 + i * 4,
            "verified_languages": ["en"], "library_category": "professional",
        })
    conn.commit()
    return {"days": days, "from": start.isoformat(), "to": end.isoformat()}
