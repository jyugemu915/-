# うちの説明書

家にある家電・子供用品などの説明書、保証期限、消耗品の型番、操作メモを一か所にまとめる家庭用Webツール。

- 画面：GitHub Pages（`index.html` / `app.js` / `style.css`）
- データ・写真・ログイン：Supabase
- 公開時の `config.js` は `.github/workflows/pages.yml` がシークレット `SUPABASE_URL` / `SUPABASE_PUBLISHABLE_KEY` から作る
- `.github/workflows/keepalive.yml` が3日おきにSupabaseへアクセスして一時停止を防ぐ

## 使い方
- 共用タブレット：閲覧中心。右上の「編集モード」を長押しで解除すると登録・編集・削除ができる（10分で自動的に戻る）
- 自分のスマホ：編集モードの解除時に「この端末ではずっと編集できるようにする」にチェック
