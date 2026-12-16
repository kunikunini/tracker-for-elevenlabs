---
description: First-time setup — API key, Voice ID, first sync
---
Help me set up Tracker for ElevenLabs. Reply in the language I use.

1. Check Python: run `python3 --version` (3.9+ needed). If missing, tell me how to install it for my OS.
2. Check whether `.env` has `ELEVENLABS_API_KEY` (do NOT print the value). If not, tell me:
   - open https://elevenlabs.io/app/settings/api-keys, create a key, permission "Voices: Read" is enough
   - paste it into the dashboard Settings tab, or into `.env` as `ELEVENLABS_API_KEY=...` (I will do it myself; never ask me to paste the key in chat)
3. Ask for my Voice ID (Voice Library → my voice → "ID"). Save it with:
   `python3 -c "from core import db; c=db.connect(); db.set_settings(c, {'voice_id': 'THE_ID'})"`
4. Run `python3 tracker.py sync` and show me the result in plain words.
5. Ask for the date I published the voice (it is not filled in by sync; "days since publishing" counts from it). Save it with:
   `python3 -c "from core import db; c=db.connect(); db.set_settings(c, {'published_date': 'YYYY-MM-DD'})"`
6. Explain how to import earnings: on ElevenLabs Earnings → Analytics, set the period to "Last 90 days" and granularity
   to "Daily", download the CSV (Earnings alone is enough; Characters and Requests too if I want them), then
   `python3 tracker.py import --downloads`. The first time (or after a long break), also download the same CSVs with the
   period set to "All time" (weekly rows) so the all-time totals match ElevenLabs.
7. Start the dashboard with `python3 tracker.py` and tell me the URL.
