// 手元で試すときだけ、このファイルを config.js という名前でコピーして値を入れる。
// 公開サイトの config.js は GitHub Actions がシークレットから自動で作るので、config.js はコミットしない。
window.APP_CONFIG = {
  SUPABASE_URL: 'https://<プロジェクトID>.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_...',
};
