# Tracker for ElevenLabs

**ElevenLabs の Voice Library に公開した自分の声の伸びを、毎日の数字で追いかけるローカルツール。**
順位・利用ユーザー数・収益をグラフで見て、Claude Code などの AI エージェントに分析や改造をそのまま頼めます。

[English README](README.en.md)

> 非公式ツールです。ElevenLabs 社とは関係ありません。

![dashboard](docs/screenshot-dashboard.png)

## できること

- **毎日の順位**：言語内・言語×カテゴリ・世界カテゴリのトレンド順位
- **利用ユーザー数・直近7日の利用量**：API から自動取得
- **声の提供者数**：同じ言語でボイスを公開している人の数を毎日数える
- **収益・文字数・リクエスト**：ElevenLabs の収益 CSV を入れるだけで公開日からの推移と月ごとの合計に
- **日本語 / English** 切り替え

パソコンの中だけで動きます。データもキーも外に出ません（通信先は api.elevenlabs.io と為替レートの取得先だけ）。

## まだ ElevenLabs で声を公開していない方へ

このツールは「Voice Library に自分の声を公開した人」向けです。これから始める方はこちらから。

> PR：作者は ElevenLabs の独立したアフィリエイトです。下のリンクから登録・購入があると、作者が報酬を受け取る場合があります。

- ElevenLabs をはじめる：https://try.elevenlabs.io/Tracker-Plus
- 声を公開して収益化するまでの手順をまとめた教材：https://brmk.io/033pju

## はじめ方

詳しい手順と、自分用にカスタムする方法（Claude Code での改造、スマホで見られる Web 版など）は [使い方ガイド](docs/guide.md) にまとめています。

必要なもの：Mac / Windows / Linux、Python 3.9 以上（Mac はたいてい入っています。Windows は [python.org](https://www.python.org/downloads/) から入れます）、ElevenLabs の APIキー。

```bash
git clone https://github.com/kunikunini/tracker-for-elevenlabs.git
cd tracker-for-elevenlabs
python3 tracker.py
```

ブラウザが開いたら「設定」タブで：

1. **APIキー**：[ElevenLabs の API Keys](https://elevenlabs.io/app/settings/api-keys) で作成。権限は「Voices: Read」（ボイス：読み取り）だけで足ります
2. **Voice ID**：Voice Library の自分のボイスの ID
3. 「同期」を押す

Mac は `start.command`、Windows は `start.bat` をダブルクリックでも起動できます（Windows でコマンドを打つときは `python3` のかわりに `py`）。
Mac で「コマンドライン・デベロッパ・ツールをインストールしますか？」と出たら「インストール」を押し、終わったらもう一度打ちます。ZIP で落とした `start.command` が警告で開けないときは、「システム設定」→「プライバシーとセキュリティ」の下のほうにある「このまま開く」を押します（初回だけ）。

### 収益の取り込み

収益・文字数・リクエストは API では取れないので、ElevenLabs の Voice Library の収益画面から CSV を書き出します。

1. ElevenLabs の「収益 → 分析」を開く（データタブのボタンからも開けます）
2. 期間を「過去90日間」、粒度を「毎日」にする
3. グラフの下の ↓ で CSV をダウンロード。「総収益」だけでOK（文字使用量・リクエスト数も入れたいときは、そのタブでもう一度 ↓）
4. 「データ」タブにまとめてドロップ（またはコマンド `python3 tracker.py import --downloads`）

はじめて使うときや、しばらく空いたときは、期間を「全期間」にした CSV も入れてください（ElevenLabs は100日を超える期間だと週ごとの CSV になります）。入れると、はじめからの合計が ElevenLabs とぴったりそろいます。

毎回まるごと取り込み直して大丈夫です（同じ値は変化なし、変わった値は古い値を控えてから更新）。

## Claude Code で使う（おすすめ）

このフォルダで `claude` を起動すると、次のコマンドが使えます。

| コマンド | すること |
|---|---|
| `/setup` | 初期設定を案内 |
| `/daily` | CSV 取り込み → 同期 → 今日の変化を要約 |
| `/customize 〇〇したい` | 機能を安全に追加・変更（テストまで実行） |

たとえば `/customize 1ユーザーあたりの文字数のグラフを足して` のように頼めます。
AI 向けの設計メモは [CLAUDE.md](CLAUDE.md) にあり、Codex など他のエージェントも [AGENTS.md](AGENTS.md) から読みます。

## コマンド一覧

```bash
python3 tracker.py                    # ダッシュボードを開く
python3 tracker.py sync               # 今日の数字を取得
python3 tracker.py import --downloads # ダウンロードフォルダの最新CSVを取り込む
python3 tracker.py status             # 今の値と変化を表示
```

毎日自動で同期したいときは、cron（Mac/Linux）やタスクスケジューラ（Windows）で `python3 tracker.py sync` を実行してください。
やり方は AI に「毎朝9時に同期するようにして」と頼めば設定してくれます。

## データの場所

- `data/tracker.db`：すべての記録（SQLite）
- `.env`：APIキー

どちらも git の管理対象外です。バックアップは `data/` フォルダをコピーするだけ。

## アップデート

```bash
git pull
```

データ（`data/`・`.env`）はそのまま残ります。自分で改造している場合は、先に `git stash` か別ブランチへ。

## ライセンス

MIT。自由に使って、改造して、配ってください。

PR：README と画面下のリンクは作者のアフィリエイトリンクです（作者は ElevenLabs の独立したアフィリエイトで、報酬を受け取る場合があります）。自分のコピーでは `web/app.js` の `PROMO` を書き換えたり消したりして構いません。
