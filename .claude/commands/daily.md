---
description: Daily routine — import new CSVs, sync, and summarize today's numbers
---
Run my daily Voice Library routine. Reply in the language I use.

1. If there are `elevenlabs_export_*.csv` files in ~/Downloads, run `python3 tracker.py import --downloads`.
2. Run `python3 tracker.py sync`.
3. Run `python3 tracker.py status` and read the values and their 1-day / 7-day changes.
4. Tell me in 5 lines or fewer: what changed since yesterday and over 7 days, anything unusual, one thing to try today.
