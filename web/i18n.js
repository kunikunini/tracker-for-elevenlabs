// UI strings. Add a language by adding another object with the same keys.
window.I18N = {
  en: {
    open_course: "Open the course", open_course_sub: "Ritsuto’s course · PR", find_voices_sub: "Search Japanese voices on Voisearch", to_creator: "Go to ElevenLabs Creator", pr_note: "PR: the author is an independent ElevenLabs affiliate and may earn a commission.", sync: "Sync", find_voices: "Find voices", find_voices_title: "Search Japanese voices on Voisearch", tab_dashboard: "Dashboard", tab_data: "Data", tab_settings: "Settings",
    setup_title: "Get started in 3 steps",
    setup_1: "Create an API key on ElevenLabs (\"Voices: Read\" permission is enough) and paste it in Settings.",
    setup_2: "Enter the Voice ID of your voice shared in the Voice Library.",
    setup_3: "Press Sync. Then import the earnings CSV in Data.",
    open_settings: "Open Settings",
    chart_earnings: "Daily earnings (USD)", chart_users: "Users who added the voice", chart_rank: "Rank as top % (higher is better)",
    monthly: "Monthly", all: "All",

    csv_title: "Import earnings CSV",
    csv_desc: "On ElevenLabs, open the Voice Library earnings page, choose the full period since you published, and export Earnings, Characters and Requests as CSV. Drop all files here at once.",
    csv_drop: "Drop CSV files here or click to choose",
    manual_title: "Enter values by hand",
    manual_desc: "Cumulative totals since publishing, as shown on the earnings page. Leave a field empty if you don't know it.",
    date: "Date", revenue_usd: "Earnings (USD)", credits: "Characters", requests: "Requests", note: "Note", save: "Save",
    history: "Saved earnings",
    settings_voice: "Your voice", api_key: "ElevenLabs API key", voice_name: "Voice name", language: "Language code",
    use_case: "Use case", published: "Published on", fx: "USD → JPY rate", fetch: "Fetch",
    key_note: "The key is saved only in the .env file on this computer. It is only sent to api.elevenlabs.io.",
    ai_title: "Customize with your AI agent",
    ai_desc: "Open this folder in Claude Code (or another coding agent) and ask in plain words, e.g. \"add a chart of characters per user\". CLAUDE.md explains the structure to the agent.",
    unofficial: "Unofficial tool. Not affiliated with or endorsed by ElevenLabs.",
    auto: "auto-detected on sync",
    k_revenue: "Earnings", k_users: "Users", k_credits: "Characters used", k_requests: "Requests",
    k_lang_rank: "Rank in language", k_cat_rank: "Rank in language × use case", k_world_cat: "Rank in use case (world)", k_usage7: "Characters, last 7 days", k_creators: "Voice creators in your language",
    d7: "7d", not_entered: "Not entered", not_synced: "Not synced", of: "of", days_public: "Day {n} since publishing",
    last_sync: "Last sync {t}", syncing: "Syncing… {s} {c}/{n}", sync_done: "Synced", sync_error: "Sync failed: {e}",
    stale: "Not updated by the last sync (showing earlier values): {f}",
    th_month: "Month", th_earn: "Earnings", th_chars: "Characters", th_req: "Requests",
    th_source: "Source", th_note: "Note", no_data: "No data yet", delete: "Delete", confirm_delete: "Delete the values for {d}? (A copy is kept in the archive.)",
    imported: "Imported {m}: {a} added, {r} updated, {u} unchanged. Latest: {d}", saved: "Saved",
    key_set: "A key is saved. Leave empty to keep it.", key_missing: "No key saved yet.",
    rank_lang: "Language", rank_cat: "Language × use case", rank_world: "Use case (world)",
    fx_date: "Rate date {d}",






    creators_large: "Language too large to count (over 5,000 voices)",
    stage_creators_language: "creators (language)",
    promo_new: "New to ElevenLabs? Start here", promo_guide: "Guide: earn with your voice", pr: "(Affiliate links: the author is an independent ElevenLabs affiliate and may earn a commission.)",
  },
  ja: {
    open_course: "教材を開く", open_course_sub: "リツトさんの教材・PR", find_voices_sub: "Voisearchで日本語ボイスを検索", to_creator: "ElevenLabs Creatorへ", pr_note: "PR：作者は ElevenLabs の独立したアフィリエイトで、報酬を受け取る場合があります。", sync: "同期", find_voices: "声を探す", find_voices_title: "Voisearch で日本語のボイスを探す", tab_dashboard: "ダッシュボード", tab_data: "データ", tab_settings: "設定",
    setup_title: "3ステップではじめる",
    setup_1: "ElevenLabs で APIキーを作り（権限は「Voices: Read」だけでOK）、設定に貼り付けます。",
    setup_2: "Voice Library に公開した自分の声の Voice ID を入れます。",
    setup_3: "「同期」を押します。収益は「データ」タブで CSV を取り込みます。",
    open_settings: "設定を開く",
    chart_earnings: "1日ごとの収益（USD）", chart_users: "ボイスを追加したユーザー数", chart_rank: "順位（上位何%か・上ほど良い）",
    monthly: "月ごと", all: "全期間",

    csv_title: "収益CSVを取り込む",
    csv_desc: "ElevenLabs の Voice Library 収益ページで、期間を「公開した月から」にして、収益・キャラクター・リクエストの3つを CSV でエクスポートします。3つまとめてここに入れてください。",
    csv_drop: "CSV をここにドロップ（クリックして選択も可）",
    manual_title: "手で入力する",
    manual_desc: "収益ページに出ている「公開からの累計」を入れます。分からない欄は空のままで大丈夫です。",
    date: "日付", revenue_usd: "収益（USD）", credits: "文字数", requests: "リクエスト", note: "メモ", save: "保存",
    history: "保存した収益データ",
    settings_voice: "あなたのボイス", api_key: "ElevenLabs APIキー", voice_name: "ボイス名", language: "言語コード",
    use_case: "カテゴリ", published: "公開日", fx: "ドル円レート", fetch: "取得",
    key_note: "キーはこのパソコンの .env ファイルにだけ保存され、api.elevenlabs.io 以外には送られません。",
    ai_title: "AIエージェントで自分好みに",
    ai_desc: "このフォルダを Claude Code（など）で開いて、「1ユーザーあたりの文字数のグラフを足して」のように普通の言葉で頼めます。構成は CLAUDE.md に書いてあります。",
    unofficial: "非公式ツールです。ElevenLabs 社とは関係ありません。",
    auto: "同期時に自動で入ります",
    k_revenue: "収益", k_users: "利用ユーザー", k_credits: "使われた文字数", k_requests: "リクエスト",
    k_lang_rank: "言語内の順位", k_cat_rank: "言語×カテゴリの順位", k_world_cat: "世界カテゴリの順位", k_creators: "同じ言語の声の提供者", k_usage7: "直近7日の文字数",
    d7: "7日", not_entered: "未入力", not_synced: "未同期", of: "/", days_public: "公開{n}日目",
    last_sync: "最終同期 {t}", syncing: "同期中… {s} {c}/{n}", sync_done: "同期しました", sync_error: "同期に失敗：{e}",
    stale: "前回の同期で更新できなかった項目（前の値を表示中）：{f}",
    th_month: "月", th_earn: "収益", th_chars: "文字数", th_req: "リクエスト",
    th_source: "入力元", th_note: "メモ", no_data: "まだデータがありません", delete: "削除", confirm_delete: "{d} の値を削除しますか？（控えは残ります）",
    imported: "{m} を取り込みました：追加 {a}・更新 {r}・変化なし {u}。最新 {d}", saved: "保存しました",
    key_set: "キーは保存済みです。変えないときは空のままで。", key_missing: "キーはまだ保存されていません。",
    rank_lang: "言語内", rank_cat: "言語×カテゴリ", rank_world: "世界カテゴリ",
    fx_date: "{d} のレート",






    creators_large: "ボイスが5,000件を超えるため数えていません",
    stage_creators_language: "提供者（同じ言語）",
    promo_new: "ElevenLabs をはじめる", promo_guide: "声で稼ぐためのガイド", pr: "（PR：作者は ElevenLabs の独立したアフィリエイトで、リンク経由の登録で報酬を受け取る場合があります）",
  },
};
