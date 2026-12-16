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

    def test_weekly_csv_stores_week_end_totals(self):
        weekly = "Time,Revenue\n2026-09-07T00:00:00+0900,1\n2026-09-14T00:00:00+0900,2\n2026-09-21T00:00:00+0900,3\n"
        r = csv_import.import_texts(self.conn, [weekly], today="2026-09-24")
        rows = {e["date"]: e["revenue_usd"] for e in db.earnings(self.conn)}
        self.assertEqual(rows, {"2026-09-13": 1.0, "2026-09-20": 3.0, "2026-09-24": 6.0})  # last week ends today
        self.assertEqual(r["latest_date"], "2026-09-24")
        self.assertEqual(r["weekly"], ["revenue_usd"])

    def test_weekly_csv_corrects_level_of_daily_totals(self):
        daily = "Time,Revenue\n" + "".join(f"2026-09-{d:02d}T00:00:00+0900,1\n" for d in range(14, 21))
        csv_import.import_texts(self.conn, [daily])  # started at 0, but 2.5 was earned before 9/14
        weekly = "Time,Revenue\n2026-09-07T00:00:00+0900,2.5\n2026-09-14T00:00:00+0900,7\n"
        csv_import.import_texts(self.conn, [weekly], today="2026-09-21")
        rows = {e["date"]: e["revenue_usd"] for e in db.earnings(self.conn)}
        self.assertEqual(rows["2026-09-13"], 2.5)
        self.assertEqual(rows["2026-09-14"], 3.5)  # the day-to-day gains stay the same
        self.assertEqual(rows["2026-09-20"], 9.5)
        again = csv_import.import_texts(self.conn, [weekly], today="2026-09-21")
        self.assertEqual(again["replaced"] + again["added"], 0)

    def test_daily_after_weekly_continues_from_the_week_total(self):
        weekly = "Time,Revenue\n2026-09-07T00:00:00+0900,2\n2026-09-14T00:00:00+0900,7\n"
        csv_import.import_texts(self.conn, [weekly], today="2026-09-20")  # 9/13 = 2, 9/20 = 9
        daily = "Time,Revenue\n" + "".join(f"2026-09-{d:02d}T00:00:00+0900,1\n" for d in range(16, 23))
        csv_import.import_texts(self.conn, [daily])  # starts mid-week: anchored on 9/20
        rows = {e["date"]: e["revenue_usd"] for e in db.earnings(self.conn)}
        self.assertEqual(rows["2026-09-20"], 9.0)
        self.assertEqual(rows["2026-09-22"], 11.0)
        self.assertEqual(rows["2026-09-16"], 5.0)  # 9/20 (9) minus the 5 days 9/16..9/20 = 4 before

    def test_every_few_days_csv_is_refused(self):
        buckets = "Time,Revenue\n2026-09-10T09:00:00+0900,1\n2026-09-13T21:00:00+0900,2\n2026-09-17T09:00:00+0900,3\n"
        with self.assertRaisesRegex(ValueError, "not_daily_csv"):
            csv_import.parse(buckets)

    def test_short_export_continues_from_saved_total(self):
        csv_import.import_texts(self.conn, [CSV_REVENUE], "v1")  # 01-30..02-01, total 3.5
        later = "Time,Revenue\n2026-02-01T00:00:00+0900,0.5\n2026-02-02T00:00:00+0900,1.0\n"
        r = csv_import.import_texts(self.conn, [later])
        rows = {e["date"]: e for e in db.earnings(self.conn)}
        self.assertAlmostEqual(rows["2026-02-01"]["revenue_usd"], 3.5)  # same as before
        self.assertAlmostEqual(rows["2026-02-02"]["revenue_usd"], 4.5)
        self.assertEqual(r["unchanged"], 1)

    def test_gap_before_short_export_is_refused(self):
        csv_import.import_texts(self.conn, [CSV_REVENUE], "v1")  # last saved day 02-01
        with self.assertRaisesRegex(ValueError, "csv_gap"):
            csv_import.import_texts(self.conn, ["Time,Revenue\n2026-02-05T00:00:00+0900,1\n"])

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


class SyncTests(Base):
    def test_sync_leaves_publish_date_for_you_to_enter(self):
        db.set_settings(self.conn, {"voice_id": "v1"})
        old_find, old_total = api.find_voice, api.total_count
        api.find_voice = lambda voice_id, voice_name="": {"voice_id": "v1", "name": "Kuni", "date_unix": 1757116800, "cloned_by_count": 5}
        api.total_count = lambda filters=None: 100
        try:
            api.sync(self.conn)
        finally:
            api.find_voice, api.total_count = old_find, old_total
        s = db.get_settings(self.conn)
        self.assertEqual((s["voice_name"], s["published_date"]), ("Kuni", ""))



class OneDayChangeTests(Base):
    def test_one_day_change_needs_the_day_before(self):
        # weekly totals (a few days apart) are not a change from yesterday
        db.upsert_earning(self.conn, "2026-03-07", {"revenue_usd": 10.0})
        db.upsert_earning(self.conn, "2026-03-10", {"revenue_usd": 13.0})
        self.assertIsNone(metrics.changes(self.conn, 1)["revenue_usd"])
        self.assertAlmostEqual(metrics.changes(self.conn, 3)["revenue_usd"], 3.0)
        db.upsert_earning(self.conn, "2026-03-11", {"revenue_usd": 14.5})
        self.assertAlmostEqual(metrics.changes(self.conn, 1)["revenue_usd"], 1.5)

if __name__ == "__main__":
    unittest.main()
