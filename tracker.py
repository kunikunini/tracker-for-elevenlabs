#!/usr/bin/env python3
"""Tracker for ElevenLabs — track your ElevenLabs Voice Library voice. Unofficial, not affiliated with ElevenLabs.

Usage
  python3 tracker.py                      open the dashboard in your browser
  python3 tracker.py sync                 fetch today's ranks / users / usage from the API
  python3 tracker.py import FILE.csv ...  import the earnings CSV export(s)
  python3 tracker.py import --downloads   import the newest elevenlabs_export_*.csv files in ~/Downloads
  python3 tracker.py status               print the current numbers and 1/7/30-day changes as JSON
  python3 tracker.py demo                 fill an empty database with sample data (try without an API key)
"""
import argparse
import json
import sys

if sys.version_info < (3, 9):
    sys.exit("Python 3.9 or newer is required.")

from core import api, config, csv_import, db, demo, metrics, server  # noqa: E402


def main(argv=None):
    p = argparse.ArgumentParser(prog="tracker.py", description="Tracker for ElevenLabs (unofficial)")
    sub = p.add_subparsers(dest="cmd")
    s = sub.add_parser("serve", help="open the dashboard (default)")
    s.add_argument("--port", type=int, default=config.DEFAULT_PORT)
    s.add_argument("--no-browser", action="store_true")
    sub.add_parser("sync", help="fetch today's numbers from the API")
    s = sub.add_parser("import", help="import earnings CSV exports")
    s.add_argument("files", nargs="*")
    s.add_argument("--downloads", action="store_true", help="use the newest exports in ~/Downloads")
    sub.add_parser("status", help="print current values and changes as JSON")
    sub.add_parser("demo", help="fill an empty database with sample data")
    args = p.parse_args(argv)

    if args.cmd in (None, "serve"):
        server.run(port=getattr(args, "port", config.DEFAULT_PORT), open_browser=not getattr(args, "no_browser", False))
        return 0

    conn = db.connect()
    try:
        if args.cmd == "sync":
            def progress(stage, cur, total):
                print(f"\r{stage}: {cur}/{total}   ", end="", file=sys.stderr, flush=True)
            out = api.sync(conn, progress=progress)
            print(file=sys.stderr)
            if not db.get_settings(conn).get("usd_jpy_rate"):
                try:
                    api.fetch_usd_jpy(conn)
                except api.ApiError:
                    pass
            print(json.dumps(out, ensure_ascii=False, indent=2))
        elif args.cmd == "import":
            files = csv_import.newest_in_downloads() if args.downloads else args.files
            if not files:
                print("No CSV files given (or none found in ~/Downloads).", file=sys.stderr)
                return 1
            result = csv_import.import_files(conn, files, db.get_settings(conn)["voice_id"])
            print(json.dumps({"files": [str(f) for f in files], **result}, ensure_ascii=False, indent=2))
        elif args.cmd == "status":
            out = metrics.current(conn)
            out["changes"] = {"d1": metrics.changes(conn, 1), "d7": metrics.changes(conn, 7), "d30": metrics.changes(conn, 30)}
            print(json.dumps(out, ensure_ascii=False, indent=2))
        elif args.cmd == "demo":
            print(json.dumps(demo.fill(conn), indent=2))
    except (api.ApiError, ValueError) as e:
        print(f"Error: {e}", file=sys.stderr)
        return 1
    finally:
        conn.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
