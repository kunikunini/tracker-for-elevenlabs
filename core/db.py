"""SQLite storage.

Tables
- settings:          key/value (voice_id, language, use_case, monthly_cost, fx rate ...)
- snapshots:         one row per day from the ElevenLabs API (ranks, users, usage)
- earnings:          cumulative revenue / credits / requests per day (CSV import or manual entry)
- earnings_archive:  previous values, saved before an earnings row is overwritten (never deleted)
- market_voices:     the latest list of voices in a language (publisher id, publish date) — a cache, replaced on refresh
- scan_progress:     where a long Voice Library scan stopped, so it can resume (deleted when the scan finishes)

Missing data is stored as NULL, never as 0. A real 0 stays 0.
"""
import datetime as dt
import json
import sqlite3

from . import config

SCHEMA_VERSION = 2

SCHEMA = """
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS snapshots (
  date TEXT PRIMARY KEY,
  synced_at TEXT,
  voice_name TEXT,
  cloned_by_count INTEGER,
  usage_7d INTEGER,
  usage_1y INTEGER,
  language_rank INTEGER,
  language_total INTEGER,
  language_category_rank INTEGER,
  language_category_total INTEGER,
  world_category_rank INTEGER,
  world_category_total INTEGER,
  world_total_voices INTEGER,
  world_overall_rank INTEGER,
  world_overall_synced_at TEXT,
  verified_languages TEXT,
  library_category TEXT,
  language_creators INTEGER,
  world_creators INTEGER,
  world_creators_synced_at TEXT
);

CREATE TABLE IF NOT EXISTS earnings (
  date TEXT PRIMARY KEY,
  revenue_usd REAL,
  credits INTEGER,
  requests INTEGER,
  source TEXT NOT NULL DEFAULT 'manual',
  note TEXT NOT NULL DEFAULT '',
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS earnings_archive (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  revenue_usd REAL,
  credits INTEGER,
  requests INTEGER,
  source TEXT,
  note TEXT,
  updated_at TEXT,
  replaced_at TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS market_voices (
  language TEXT NOT NULL,
  voice_id TEXT NOT NULL,
  owner TEXT,
  published TEXT,
  cloned_by_count INTEGER,
  use_case TEXT,
  fetched_at TEXT NOT NULL,
  PRIMARY KEY (language, voice_id)
);

CREATE TABLE IF NOT EXISTS scan_progress (
  scope TEXT PRIMARY KEY,
  page INTEGER NOT NULL,
  voices INTEGER NOT NULL DEFAULT 0,
  total INTEGER,
  owners TEXT NOT NULL,
  started_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
"""

# Columns added after v1: (table, column, type). Applied to older databases on connect.
MIGRATIONS = [
    ("snapshots", "language_creators", "INTEGER"),
    ("snapshots", "world_creators", "INTEGER"),
    ("snapshots", "world_creators_synced_at", "TEXT"),
]

DEFAULT_SETTINGS = {
    "voice_id": "",
    "voice_name": "",
    "language": "",
    "use_case": "",
    "published_date": "",
    "monthly_cost": "",
    "cost_currency": "USD",
    "usd_jpy_rate": "",
    "usd_jpy_rate_date": "",
    "ui_language": "",
    "referral_link": "",
    "post_template": "",
}

SNAPSHOT_FIELDS = [
    "synced_at", "voice_name", "cloned_by_count", "usage_7d", "usage_1y",
    "language_rank", "language_total", "language_category_rank", "language_category_total",
    "world_category_rank", "world_category_total", "world_total_voices",
    "world_overall_rank", "world_overall_synced_at", "verified_languages", "library_category",
    "language_creators", "world_creators", "world_creators_synced_at",
]

EARNING_FIELDS = ["revenue_usd", "credits", "requests"]


def now_iso():
    return dt.datetime.now().astimezone().isoformat(timespec="seconds")


def today():
    return dt.datetime.now().astimezone().date().isoformat()


def connect(path=None):
    path = path or config.DB_PATH
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    conn.executescript(SCHEMA)
    for table, column, ctype in MIGRATIONS:
        cols = {r["name"] for r in conn.execute(f"PRAGMA table_info({table})")}
        if column not in cols:
            conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {ctype}")
    conn.execute("INSERT OR REPLACE INTO settings(key,value) VALUES('schema_version',?)", (str(SCHEMA_VERSION),))
    conn.commit()
    return conn


# --- settings ---------------------------------------------------------------

def get_settings(conn):
    out = dict(DEFAULT_SETTINGS)
    for row in conn.execute("SELECT key,value FROM settings"):
        out[row["key"]] = row["value"] if row["value"] is not None else ""
    return out


def set_settings(conn, values):
    for key, value in values.items():
        if key not in DEFAULT_SETTINGS:
            raise ValueError(f"Unknown setting: {key}")
        conn.execute("INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)",
                     (key, "" if value is None else str(value).strip() if key != "post_template" else str(value)))
    conn.commit()


# --- snapshots --------------------------------------------------------------

def upsert_snapshot(conn, date, values):
    """Merge values into the day's snapshot. None never overwrites an existing value."""
    row = conn.execute("SELECT * FROM snapshots WHERE date=?", (date,)).fetchone()
    merged = dict(row) if row else {"date": date}
    for key in SNAPSHOT_FIELDS:
        if key in values and values[key] is not None:
            value = values[key]
            merged[key] = json.dumps(value) if isinstance(value, (list, dict)) else value
    cols = ["date"] + SNAPSHOT_FIELDS
    conn.execute(
        f"INSERT OR REPLACE INTO snapshots({','.join(cols)}) VALUES({','.join('?' * len(cols))})",
        [merged.get(c) for c in cols],
    )
    conn.commit()


def snapshots(conn):
    rows = []
    for r in conn.execute("SELECT * FROM snapshots ORDER BY date"):
        d = dict(r)
        try:
            d["verified_languages"] = json.loads(d["verified_languages"]) if d["verified_languages"] else []
        except ValueError:
            d["verified_languages"] = []
        rows.append(d)
    return rows


# --- scan progress (resumable Voice Library scans) ---------------------------

def get_scan(conn, scope):
    row = conn.execute("SELECT * FROM scan_progress WHERE scope=?", (scope,)).fetchone()
    if row is None:
        return None
    d = dict(row)
    d["owners"] = set(json.loads(d["owners"]))
    return d


def save_scan(conn, scope, page, voices, total, owners, started_at):
    conn.execute(
        "INSERT OR REPLACE INTO scan_progress(scope,page,voices,total,owners,started_at,updated_at) VALUES(?,?,?,?,?,?,?)",
        (scope, page, voices, total, json.dumps(sorted(owners)), started_at, now_iso()),
    )
    conn.commit()


def clear_scan(conn, scope):
    conn.execute("DELETE FROM scan_progress WHERE scope=?", (scope,))
    conn.commit()


# --- market (voices in a language; a cache rebuilt from the API) ------------

def replace_market_voices(conn, language, voices):
    """voices: [{voice_id, owner, published, cloned_by_count, use_case}]. Replaces the cached list for the language."""
    fetched = now_iso()
    conn.execute("DELETE FROM market_voices WHERE language=?", (language,))
    conn.executemany(
        "INSERT OR REPLACE INTO market_voices(language,voice_id,owner,published,cloned_by_count,use_case,fetched_at)"
        " VALUES(?,?,?,?,?,?,?)",
        [(language, v["voice_id"], v.get("owner"), v.get("published"), v.get("cloned_by_count"), v.get("use_case"), fetched)
         for v in voices if v.get("voice_id")],
    )
    conn.commit()


def market_voices(conn, language):
    return [dict(r) for r in conn.execute("SELECT * FROM market_voices WHERE language=? ORDER BY published", (language,))]


# --- earnings ---------------------------------------------------------------

def _archive(conn, row, reason):
    conn.execute(
        "INSERT INTO earnings_archive(date,revenue_usd,credits,requests,source,note,updated_at,replaced_at,reason)"
        " VALUES(?,?,?,?,?,?,?,?,?)",
        (row["date"], row["revenue_usd"], row["credits"], row["requests"], row["source"], row["note"],
         row["updated_at"], now_iso(), reason),
    )


def upsert_earning(conn, date, values, source="manual", note=None, commit=True):
    """Save cumulative values for a date. Returns 'added' | 'replaced' | 'unchanged'.

    Only keys present in `values` are written; the previous row is archived before a change.
    """
    dt.date.fromisoformat(date)
    values = {k: v for k, v in values.items() if k in EARNING_FIELDS}
    cur = conn.execute("SELECT * FROM earnings WHERE date=?", (date,)).fetchone()
    if cur is None:
        conn.execute(
            "INSERT INTO earnings(date,revenue_usd,credits,requests,source,note,updated_at) VALUES(?,?,?,?,?,?,?)",
            (date, values.get("revenue_usd"), values.get("credits"), values.get("requests"), source, note or "", now_iso()),
        )
        result = "added"
    elif all(cur[k] == v for k, v in values.items()) and (note is None or note == cur["note"]):
        result = "unchanged"
    else:
        _archive(conn, cur, f"overwrite:{source}")
        sets = [f"{k}=?" for k in values] + ["source=?", "updated_at=?"]
        params = list(values.values()) + [source, now_iso()]
        if note is not None:
            sets.append("note=?")
            params.append(note)
        conn.execute(f"UPDATE earnings SET {','.join(sets)} WHERE date=?", params + [date])
        result = "replaced"
    if commit:
        conn.commit()
    return result


def delete_earning(conn, date):
    cur = conn.execute("SELECT * FROM earnings WHERE date=?", (date,)).fetchone()
    if cur is None:
        return False
    _archive(conn, cur, "delete")
    conn.execute("DELETE FROM earnings WHERE date=?", (date,))
    conn.commit()
    return True


def earnings(conn):
    return [dict(r) for r in conn.execute("SELECT * FROM earnings ORDER BY date")]
