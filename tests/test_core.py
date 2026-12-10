"""Run: python3 -m unittest discover tests"""
import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import sqlite3  # noqa: E402

from core import api, csv_import, db, metrics, server  # noqa: E402

CSV_REVENUE = 'Time,voice_id,voice_name,Revenue\n"2026-01-30T00:00:00+0000","v1","A","1.0"\n"2026-01-30T00:00:00+0000","v2","B","9.0"\n' \
              '"2026-01-31T00:00:00+0000","v1","A","2.0"\n"2026-02-01T00:00:00+0000","v1","A","0.5"\n'
CSV_CHARS = "Time,キャラクター\n2026-01-30T00:00:00+0900,100\n2026-01-31T00:00:00+0900,0\n2026-02-01T00:00:00+0900,50\n"


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.conn = db.connect(Path(self.tmp.name) / "t.db")

    def tearDown(self):
        self.conn.close()
        self.tmp.cleanup()


class CsvTests(Base):
    def test_cumulative_and_voice_filter(self):
        r = csv_import.import_texts(self.conn, [CSV_REVENUE, CSV_CHARS], voice_id="v1")
        self.assertEqual(r["added"], 3)
        rows = {e["date"]: e for e in db.earnings(self.conn)}
        self.assertAlmostEqual(rows["2026-01-30"]["revenue_usd"], 1.0)  # v2 excluded
        self.assertAlmostEqual(rows["2026-02-01"]["revenue_usd"], 3.5)
        self.assertEqual(rows["2026-01-31"]["credits"], 100)  # a real 0 day keeps the total

    def test_reimport_is_unchanged_and_overwrite_is_archived(self):
        csv_import.import_texts(self.conn, [CSV_REVENUE], "v1")
        r = csv_import.import_texts(self.conn, [CSV_REVENUE], "v1")
        self.assertEqual(r["unchanged"], 3)
        db.upsert_earning(self.conn, "2026-02-01", {"revenue_usd": 4.0})
        n = self.conn.execute("SELECT COUNT(*) FROM earnings_archive").fetchone()[0]
        self.assertEqual(n, 1)

    def test_unknown_column(self):
        with self.assertRaises(ValueError):
            csv_import.parse("Time,Foo\n2026-01-01,1\n")


class MetricsTests(Base):
    def test_missing_is_none_not_zero(self):
        cur = metrics.current(self.conn)
        self.assertIsNone(cur["values"]["revenue_usd"])
        self.assertEqual(cur["meta"]["revenue_usd"]["status"], "not_entered")
        self.assertEqual(cur["meta"]["language_rank"]["status"], "not_synced")

    def test_real_zero_stays_zero(self):
        db.upsert_earning(self.conn, "2026-01-01", {"revenue_usd": 0.0})
        self.assertEqual(metrics.current(self.conn)["values"]["revenue_usd"], 0.0)

    def test_last_good_value_survives_partial_sync(self):
        db.upsert_snapshot(self.conn, "2026-01-01", {"language_rank": 10, "cloned_by_count": 5})
        db.upsert_snapshot(self.conn, "2026-01-02", {"cloned_by_count": 6})
        cur = metrics.current(self.conn)
        self.assertEqual(cur["values"]["language_rank"], 10)
        self.assertIn("language_rank", cur["stale_after_last_sync"])

    def test_monthly(self):
        csv_import.import_texts(self.conn, [CSV_REVENUE], "v1")
        m = {r["month"]: r for r in metrics.monthly(self.conn)}
        self.assertAlmostEqual(m["2026-01"]["revenue_usd"], 3.0)
        self.assertAlmostEqual(m["2026-02"]["revenue_usd"], 0.5)

class FreeEditionTests(Base):
    def test_state_has_no_plus_only_parts(self):
        st = server.state(self.conn)
        for k in ("market", "post_templates", "post_tokens"):
            self.assertNotIn(k, st)


class CreatorTests(Base):
    """Voice creators in your language are counted as unique public_owner_id."""

    PAGES = [[("v1", "a"), ("v2", "a"), ("v3", "b")], [("v4", "c"), ("v5", "b")], [("v6", "d")]]

    def fake(self, fail_on=None):
        calls = []

        def shared_voices(params):
            page = params["page"]
            calls.append(page)
            if fail_on is not None and page == fail_on and calls.count(page) == 1:
                raise api.RateLimited("429")
            return {"voices": [{"voice_id": v, "public_owner_id": o} for v, o in self.PAGES[page]],
                    "has_more": page < len(self.PAGES) - 1, "total_count": 6}
        return shared_voices, calls

    def setUp(self):
        super().setUp()
        self._orig = api.shared_voices

    def tearDown(self):
        api.shared_voices = self._orig
        super().tearDown()

    def test_count_unique_owners(self):
        api.shared_voices, _ = self.fake()
        self.assertEqual(api.count_creators({}), (4, 6, 3))
        self.assertEqual(api.count_creators({}, max_voices=5), (None, 6, 1))

    def test_old_database_gets_new_columns(self):
        path = Path(self.tmp.name) / "old.db"
        old = sqlite3.connect(path)
        v1 = db.SCHEMA.replace(",\n  language_creators INTEGER,\n  world_creators INTEGER,\n  world_creators_synced_at TEXT", "")
        self.assertNotIn("language_creators", v1)  # really the v1 layout
        old.executescript(v1)
        old.commit()
        old.close()
        conn = db.connect(path)
        db.upsert_snapshot(conn, "2026-01-01", {"language_creators": 810})
        self.assertEqual(metrics.current(conn)["values"]["language_creators"], 810)
        conn.close()


if __name__ == "__main__":
    unittest.main()
