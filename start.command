#!/bin/zsh
# macOS: double-click to start the dashboard.
cd "$(dirname "$0")"
python3 tracker.py
if [ $? -ne 0 ]; then
  echo ""
  echo "Something went wrong. Copy the message above and ask your AI agent. Press Enter to close."
  read
fi
