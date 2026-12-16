# Tracker for ElevenLabs — guide for AI agents

A local dashboard for one voice shared in the ElevenLabs Voice Library. Python 3.9+ standard library only
(no pip install), SQLite storage, vanilla HTML/CSS/JS UI. Unofficial; not affiliated with ElevenLabs.

The user of this repo usually is not a programmer. Explain changes in plain words, keep them small,
and run the tests after every change.

## Commands

```bash
python3 tracker.py                 # dashboard at http://127.0.0.1:8775
python3 tracker.py sync            # fetch today's numbers (needs ELEVENLABS_API_KEY in .env)
python3 tracker.py import --downloads   # import newest elevenlabs_export_*.csv from ~/Downloads
python3 tracker.py status          # current values as JSON
python3 -m unittest discover tests # tests — must pass before you finish
```

## Data flow

```
ElevenLabs API (/v1/shared-voices) ── core/api.py ──► snapshots table  (ranks, users, usage — one row per day)
Earnings CSV export / manual entry ── core/csv_import.py, server ──► earnings table (cumulative revenue, characters, requests)
                                                     │
                                      core/metrics.py  (the ONLY place numbers are computed)
                                                     │
                 dashboard (/api/state)  ·  `tracker.py status`
```

| File | Role |
|---|---|
| `tracker.py` | CLI entry point |
| `core/config.py` | paths, constants, `.env` |
| `core/db.py` | schema and read/write helpers |
| `core/api.py` | ElevenLabs API calls, `sync()`, exchange rate |
| `core/csv_import.py` | earnings CSV parser (English and Japanese exports) |
| `core/metrics.py` | current values, changes, monthly totals, chart series |
| `core/server.py` | local HTTP server and JSON API |
| `web/` | UI (`index.html` + `style.css`/`manage.css` (glass studio look shared with Plus), `app.js` logic and SVG charts, `i18n.js` strings, `fonts/` (OFL)) |

## Rules (do not break)

1. **All displayed numbers come from `core/metrics.py`.** Do not read `snapshots`/`earnings` directly in the UI
   or the CLI. Add a function to `metrics.py` and use it everywhere.
2. **Missing is `None`, never `0`.** A real 0 stays 0. Show "—" or a status for None.
3. **Never delete user data silently.** Overwrites of `earnings` go through `db.upsert_earning`, which archives
   the old row in `earnings_archive`.
4. **Secrets stay in `.env`** (git-ignored). Never print, log or commit the API key. `data/` is git-ignored too.
5. **Server binds to 127.0.0.1 only** and checks Host/Origin (`Handler._check_origin`). Keep that.
6. **Be gentle with the API.** `rank_in()` / `count_creators()` page through results; keep heavy scans opt-in.
   The daily sync counts creators in your language only (skipped above 5,000 voices). ElevenLabs throttles deep
   pages hard (HTTP 429 after ~100 pages), so do not add whole-library scans to the daily sync.
   Some tables/columns/settings in `core/db.py` (`market_voices`, `scan_progress`, world columns,
   `referral_link`, `post_template`) are unused here; they keep
   the database compatible with the Plus edition. Leave them.
7. **UI text goes in `web/i18n.js`** for both `en` and `ja` (add the key to both).
8. No new dependencies unless the user asks. No build step.

## How to add a feature (pattern)

1. Data: add a column in `core/db.py` (`SCHEMA` + a migration: `ALTER TABLE ... ADD COLUMN` guarded by a check,
   and bump `SCHEMA_VERSION`) or a new table.
2. Logic: add a function in `core/metrics.py` (or a new module under `core/`).
3. API: expose it in `server.state()` or a new route in `Handler.do_POST`.
4. UI: render it in `web/app.js`, add strings to `web/i18n.js`.
5. Test: add a case to `tests/test_core.py` and run the tests.

Ideas users often ask for: characters per user chart, goal tracking, weekly summary, comparing with other
voices, Slack/Discord notifications, scheduled sync (cron / launchd / Task Scheduler running `python3 tracker.py sync`).
