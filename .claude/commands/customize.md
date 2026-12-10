---
description: Add or change a feature of the tracker safely
argument-hint: what you want, in plain words
---
I want to change the tracker: $ARGUMENTS

Follow CLAUDE.md (rules and the "How to add a feature" pattern).
1. Restate what I asked in one sentence and list the files you will touch. If it is ambiguous, ask one question first.
2. Make the smallest change that does it. Keep numbers flowing through `core/metrics.py`, None-not-zero, and add UI strings in both languages.
3. Add or update a test and run `python3 -m unittest discover tests`.
4. If it changes the screen, start `python3 tracker.py` and check it.
5. Tell me in plain words what changed and how to use it.
