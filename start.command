#!/bin/zsh
# macOS: double-click to start the dashboard.
cd "$(dirname "$0")"
python3 tracker.py
if [ $? -ne 0 ]; then
  echo ""
  echo "Something went wrong. Copy the message above and ask your AI agent."
  echo "If macOS asked to install the command line developer tools, press Install, wait until it finishes, then double-click start.command again."
  echo "（「コマンドライン・デベロッパ・ツール」を入れる画面が出ていたら「インストール」を押し、終わってからもう一度 start.command をダブルクリックしてください）"
  echo "Press Enter to close."
  read
fi
