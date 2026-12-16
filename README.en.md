# Tracker for ElevenLabs

**A local dashboard that tracks how your voice in the ElevenLabs Voice Library is doing, day by day.**
See ranks, users and earnings as charts, and ask Claude Code (or any coding agent) to analyse or extend it.

[日本語 README](README.md)

> Unofficial tool. Not affiliated with or endorsed by ElevenLabs.

![dashboard](docs/screenshot-dashboard.png)

## Features

- **Daily ranks**: trending rank in your language, language × use case, and use case worldwide
- **Users and 7-day usage** from the API
- **Voice creators**: how many people share voices in your language, counted on every sync
- **Earnings, characters, requests**: drop in the earnings CSV export to get history since publishing and monthly totals
- **English / 日本語** UI

Runs on your computer only. Your data and key never leave it (it only talks to api.elevenlabs.io and an exchange-rate API).

## New to ElevenLabs?

This tool is for people who have shared a voice in the Voice Library. To get started:

> Disclosure: the author is an independent ElevenLabs affiliate and may earn a commission if you sign up through this link.

https://try.elevenlabs.io/Tracker-Plus

## Getting started

A step-by-step guide (in Japanese) with customization ideas is in [docs/guide.md](docs/guide.md).

You need macOS / Windows / Linux, Python 3.9+ (usually already there on a Mac; on Windows, install it from [python.org](https://www.python.org/downloads/); no packages to install) and an ElevenLabs API key.

```bash
git clone https://github.com/kunikunini/tracker-for-elevenlabs.git
cd tracker-for-elevenlabs
python3 tracker.py
```

In the Settings tab:

1. **API key**: create one at [ElevenLabs API Keys](https://elevenlabs.io/app/settings/api-keys). "Voices: Read" permission is enough.
2. **Voice ID** of your voice in the Voice Library.
3. Press **Sync**.

On macOS you can double-click `start.command`; on Windows, `start.bat` (on Windows, type `py` instead of `python3`).
If macOS asks to install the command line developer tools, press Install and run the command again when it finishes. If macOS blocks a downloaded `start.command`, open System Settings → Privacy & Security and press "Open Anyway" near the bottom (first time only).

### Importing earnings

Earnings, characters and requests are not available from the API. Download them as CSV from ElevenLabs:

1. Open Earnings → Analytics on ElevenLabs (the Data tab has a button for it).
2. Set the period to "Last 90 days" and the granularity to "Daily".
3. Press ↓ under the chart. Earnings alone is enough (for characters and requests too, pick that tab and press ↓ again).
4. Drop the files into the Data tab (or run `python3 tracker.py import --downloads`).

The first time, or after a long break, also import the CSV with the period set to "All time" (ElevenLabs gives weekly rows for periods over 100 days): it makes your all-time totals match ElevenLabs exactly. Importing the same CSV again is safe: unchanged values are skipped and changed values are archived before update.

## With Claude Code (recommended)

Run `claude` in this folder and use:

| Command | What it does |
|---|---|
| `/setup` | guided first-time setup |
| `/daily` | import CSVs → sync → summary of today's changes |
| `/customize <what you want>` | add or change a feature safely (with tests) |

Architecture notes for agents are in [CLAUDE.md](CLAUDE.md); other agents read [AGENTS.md](AGENTS.md).

## CLI

```bash
python3 tracker.py                    # open the dashboard
python3 tracker.py sync               # fetch today's numbers
python3 tracker.py import --downloads # import the newest CSV exports from ~/Downloads
python3 tracker.py status             # print current values and changes
```

For a daily automatic sync, schedule `python3 tracker.py sync` with cron, launchd or Task Scheduler.

## Your data

`data/tracker.db` (SQLite) and `.env` (API key) are git-ignored. Back up by copying `data/`.
Update with `git pull`.

## License

MIT. Links in the README and the dashboard footer are the author's affiliate links (the author is an independent ElevenLabs affiliate and may earn a commission); change or remove `PROMO` in `web/app.js` in your copy.
