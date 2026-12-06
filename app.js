// うちの説明書 — 画面のすべて（GitHub Pages + Supabase）
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const cfg = window.APP_CONFIG || {};
const BUCKET = 'manuals';
const PHOTO_MAX = 1600;   // 写真の長辺(px)
const SCAN_MAX = 2000;    // 紙の説明書スキャンの長辺(px)
const PDF_WARN_MB = 20;
const EDIT_MINUTES = 10;  // 共用タブレットで編集モードが自動で切れるまで

const app = document.getElementById('app');
let sb = null;
let roomsCache = null;

// ---------- 小道具 ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function toast(msg, ms = 2600) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, ms);
}

function fail(err, what = '処理') {
  console.error(err);
  toast(`${what}に失敗しました：${err?.message || err}`, 6000);
}

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function parseDate(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
function fmtDate(s) { if (!s) return ''; const d = parseDate(s); return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`; }
function addYearsMinusDay(s, years) {
  const d = parseDate(s);
  const t = new Date(d.getFullYear() + years, d.getMonth(), d.getDate() - 1);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}
function daysUntil(s) { return Math.round((parseDate(s) - parseDate(todayStr())) / 86400000); }
function remainLabel(s) {
  const n = daysUntil(s);
  if (n < 0) return '切れました';
  if (n === 0) return '今日まで';
  if (n < 45) return `あと${n}日`;
  if (n < 365) return `あと${Math.round(n / 30)}か月`;
  return `あと${Math.floor(n / 365)}年`;
}
function safeUrl(u) {
  try { const x = new URL(u); return (x.protocol === 'https:' || x.protocol === 'http:') ? x.href : ''; } catch { return ''; }
}

// ---------- アイコン ----------
const I = {
  search: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#5B6669" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  lock: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  unlock: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/></svg>',
  back: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  plus: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  clock: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  book: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 21V5"/></svg>',
  camera: '<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  x: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  box: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#1F6F6B" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/></svg>',
};
const roomIconPaths = {
  'リビング': '<path d="M4 12V9a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3"/><path d="M3 12h18v5H3z"/><path d="M5 17v2M19 17v2"/>',
  'キッチン': '<path d="M4 10h16v7a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z"/><path d="M2 10h20"/><path d="M9 6c0-1 1-1 1-2M14 6c0-1 1-1 1-2"/>',
  '洗面・お風呂': '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  '子供のもの': '<rect x="4" y="12" width="7" height="7" rx="1"/><rect x="13" y="12" width="7" height="7" rx="1"/><rect x="8.5" y="4" width="7" height="7" rx="1"/>',
  '寝室': '<path d="M3 18V8M21 18v-4"/><path d="M3 14h18"/><path d="M3 11h6a2 2 0 0 1 2 2v1"/><path d="M11 14v-2a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2"/>',
  '玄関・外まわり': '<path d="M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17"/><path d="M3 21h18"/><circle cx="15" cy="12" r="1"/>',
};
const roomIcon = (name) => `<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#1F6F6B" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${roomIconPaths[name] || '<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>'}</svg>`;

// ---------- 編集モード ----------
function isEditing() {
  if (localStorage.getItem('editAlways') === '1') return true;
  return Number(localStorage.getItem('editUntil') || 0) > Date.now();
}
function setEditing(on, always = false) {
  if (on) {
    if (always) localStorage.setItem('editAlways', '1');
    localStorage.setItem('editUntil', String(Date.now() + EDIT_MINUTES * 60000));
  } else {
    localStorage.removeItem('editAlways');
    localStorage.removeItem('editUntil');
  }
}
function bumpEditing() {
  if (isEditing() && localStorage.getItem('editAlways') !== '1') {
    localStorage.setItem('editUntil', String(Date.now() + EDIT_MINUTES * 60000));
  }
}

function dialog(html, setup) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.innerHTML = html;
    document.body.appendChild(d);
    const done = (v) => { d.close(); d.remove(); resolve(v); };
    d.addEventListener('cancel', (e) => { e.preventDefault(); done(null); });
    setup(d, done);
    d.showModal();
  });
}

function confirmDialog(title, body, okLabel = 'OK', danger = false) {
  return dialog(`
    <h2>${esc(title)}</h2>
    <p style="margin:0;color:var(--sub)">${esc(body)}</p>
    <div class="actions">
      <button class="pill" data-v="0">やめる</button>
      <button class="pill ${danger ? 'danger' : 'primary'}" data-v="1">${esc(okLabel)}</button>
    </div>`, (d, done) => {
    $$('button', d).forEach((b) => b.addEventListener('click', () => done(b.dataset.v === '1')));
  });
}

async function toggleEditMode() {
  if (isEditing()) {
    setEditing(false);
    toast('編集モードを終了しました');
    route();
    return;
  }
  // 子供が触っても入らないよう、ボタンの長押しで解除する
  const res = await dialog(`
    <h2>編集モードにしますか？</h2>
    <p style="margin:0;color:var(--sub)">登録・編集・削除ができるようになります。下のボタンを<strong>1秒長押し</strong>してください。</p>
    <label style="display:flex;gap:10px;align-items:center;margin-top:16px;min-height:44px">
      <input type="checkbox" id="always" style="width:22px;height:22px">
      <span>この端末ではずっと編集できるようにする（自分のスマホ向け）</span>
    </label>
    <div class="actions">
      <button class="pill" id="cancel">やめる</button>
      <button class="pill primary" id="hold">長押しで解除</button>
    </div>`, (d, done) => {
    $('#cancel', d).addEventListener('click', () => done(null));
    const hold = $('#hold', d);
    let timer = null;
    const start = (e) => {
      e.preventDefault();
      hold.classList.add('holding');
      timer = setTimeout(() => done({ always: $('#always', d).checked }), 1000);
    };
    const stop = () => { clearTimeout(timer); hold.classList.remove('holding'); };
    hold.addEventListener('pointerdown', start);
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => hold.addEventListener(ev, stop));
    hold.addEventListener('contextmenu', (e) => e.preventDefault());
  });
  if (res) {
    setEditing(true, res.always);
    toast(res.always ? 'この端末では編集モードのままになります' : `編集モードにしました（${EDIT_MINUTES}分で自動的に戻ります）`);
    route();
  }
}

// ---------- データ ----------
async function getRooms(force = false) {
  if (roomsCache && !force) return roomsCache;
  const { data, error } = await sb.from('rooms').select('id,name,sort_order').order('sort_order');
  if (error) throw error;
  roomsCache = data;
  return data;
}

const urlCache = new Map(); // path -> {url, exp}
async function signedUrls(paths) {
  const now = Date.now();
  const need = [...new Set(paths.filter((p) => p && !(urlCache.get(p)?.exp > now)))];
  if (need.length) {
    const { data, error } = await sb.storage.from(BUCKET).createSignedUrls(need, 3600);
    if (error) console.error(error);
    (data || []).forEach((r) => { if (r.signedUrl) urlCache.set(r.path, { url: r.signedUrl, exp: now + 3000 * 1000 }); });
  }
  const out = {};
  paths.forEach((p) => { if (p && urlCache.get(p)) out[p] = urlCache.get(p).url; });
  return out;
}

function rememberViewed(id) {
  const list = JSON.parse(localStorage.getItem('recent') || '[]').filter((x) => x !== id);
  list.unshift(id);
  localStorage.setItem('recent', JSON.stringify(list.slice(0, 6)));
}

// ---------- 画像の縮小 ----------
async function resizeImage(file, maxSide, quality = 0.82) {
  let src;
  try {
    src = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    src = await new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = () => rej(new Error('画像を読み込めませんでした'));
      img.src = URL.createObjectURL(file);
    });
  }
  const w = src.width, h = src.height;
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const cw = Math.round(w * scale), ch = Math.round(h * scale);
  const c = document.createElement('canvas');
  c.width = cw; c.height = ch;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, cw, ch);
  ctx.drawImage(src, 0, 0, cw, ch);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('画像の変換に失敗しました'))), 'image/jpeg', quality));
}

async function upload(itemId, name, blob, contentType) {
  const path = `items/${itemId}/${name}`;
  const { error } = await sb.storage.from(BUCKET).upload(path, blob, { contentType, upsert: false });
  if (error) throw error;
  return path;
}

// ---------- Claudeで説明書を探す ----------
function claudePrompt({ name, maker, model }) {
  return [
    '次の製品の、メーカー公式の取扱説明書（PDF）のURLを探してください。',
    ...[maker && `メーカー：${maker}`, model && `型番：${model}`, name && `品名：${name}`].filter(Boolean),
    '',
    '・メーカー公式サイトにあるPDFへの直接リンクを優先してください',
    '・見つかったURLを、回答の1行目にURLだけで書いてください',
    '・複数の型番で共通の説明書なら、その旨も教えてください',
    '・見つからなければ、説明書が載っていそうな公式のページを教えてください',
  ].join('\n');
}

function openClaudeSearch(info) {
  const text = claudePrompt(info);
  // iPhoneでは await を挟むとタップ扱いが切れて新しいタブが開かないので、待たずに続ける
  // 入力欄に入らなかったときのために、質問文をコピーしておく
  navigator.clipboard?.writeText(text).catch(() => {});
  window.open(`https://claude.ai/new?q=${encodeURIComponent(text)}`, '_blank', 'noopener');
  toast('Claudeを開きました。質問文が入っていなければ、貼り付けて送ってください', 6000);
}

const firstUrl = (text) => (String(text).match(/https?:\/\/[^\s<>"'）)\]」]+/) || [''])[0];

// ---------- 共通の部品 ----------
function topbar({ search = '', title = true } = {}) {
  const editing = isEditing();
  return `
  <header class="topbar">
    ${title ? '<h1><a href="#/">うちの説明書</a></h1>' : ''}
    <form class="search" role="search" id="searchForm">
      ${I.search}
      <label class="hidden-label" for="q">検索</label>
      <input id="q" type="search" enterkeyhint="search" placeholder="品名・型番・エラー表示で探す" value="${esc(search)}">
    </form>
    <button class="pill ${editing ? 'on' : ''}" id="editBtn" aria-pressed="${editing}">${editing ? I.unlock : I.lock}${editing ? '編集中' : '編集モード'}</button>
  </header>
  ${editing ? `<div class="edit-banner"><span>編集モードです。登録・編集・削除ができます。</span><span style="display:flex;gap:8px;flex-wrap:wrap"><a class="pill primary" href="#/new">${I.plus}登録する</a><button class="pill" id="logoutBtn">ログアウト</button></span></div>` : ''}`;
}

function bindTopbar() {
  $('#searchForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = $('#q').value.trim();
    location.hash = q ? `#/search?q=${encodeURIComponent(q)}` : '#/';
  });
  $('#editBtn')?.addEventListener('click', toggleEditMode);
  $('#logoutBtn')?.addEventListener('click', async () => {
    if (await confirmDialog('ログアウトしますか？', 'この端末でもう一度使うには、メールアドレスとパスワードの入力が必要です。', 'ログアウト', true)) {
      setEditing(false);
      await sb.auth.signOut();
    }
  });
}

function thumbHtml(url, size = '') {
  return url ? `<img class="thumb" src="${esc(url)}" alt="" loading="lazy" ${size}>` : `<span class="thumb">${I.box}</span>`;
}

function itemCard(it, urls, sub) {
  return `<a class="item-card" href="#/item/${it.id}">
    ${thumbHtml(urls[it.photo_path])}
    <span class="row-main"><span class="row-title">${esc(it.name)}</span><span class="row-sub">${esc(sub ?? [it.maker, it.model_number].filter(Boolean).join(' '))}</span></span>
  </a>`;
}

// ---------- 画面：ログイン ----------
function renderLogin(msg = '') {
  app.innerHTML = `
  <form class="login" id="loginForm">
    <h1>うちの説明書</h1>
    <label class="field"><span>メールアドレス</span><input class="input" type="email" id="email" autocomplete="username" required></label>
    <label class="field"><span>パスワード</span><input class="input" type="password" id="password" autocomplete="current-password" required></label>
    ${msg ? `<p class="error-text">${esc(msg)}</p>` : ''}
    <button class="big-btn" type="submit">ログイン</button>
    <p class="hint">一度ログインすると、この端末ではログインしたままになります。</p>
  </form>`;
  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('button[type=submit]');
    btn.disabled = true;
    const { error } = await sb.auth.signInWithPassword({ email: $('#email').value.trim(), password: $('#password').value });
    if (error) {
      renderLogin(error.message === 'Invalid login credentials' ? 'メールアドレスかパスワードが違います' : error.message);
    }
  });
}

// ---------- 画面：トップ ----------
async function renderHome() {
  const rooms = await getRooms();
  const from = new Date(); from.setDate(from.getDate() - 30);
  const to = new Date(); to.setDate(to.getDate() + 90);
  const iso = (d) => d.toISOString().slice(0, 10);
  const recentIds = JSON.parse(localStorage.getItem('recent') || '[]');

  const [countsRes, warnRes, recentRes] = await Promise.all([
    sb.from('items').select('room_id'),
    sb.from('items').select('id,name,warranty_until').gte('warranty_until', iso(from)).lte('warranty_until', iso(to)).order('warranty_until'),
    recentIds.length ? sb.from('items').select('id,name,photo_path,room_id,location_note').in('id', recentIds) : Promise.resolve({ data: [] }),
  ]);
  for (const r of [countsRes, warnRes, recentRes]) if (r.error) throw r.error;

  const counts = {};
  let total = 0;
  countsRes.data.forEach((r) => { counts[r.room_id ?? 'none'] = (counts[r.room_id ?? 'none'] || 0) + 1; total++; });
  const recent = recentIds.map((id) => recentRes.data.find((x) => x.id === id)).filter(Boolean).slice(0, 4);
  const urls = await signedUrls(recent.map((x) => x.photo_path));
  const roomName = Object.fromEntries(rooms.map((r) => [r.id, r.name]));

  app.innerHTML = `
  <div class="page">
    ${topbar()}
    <div class="home">
      <section>
        <h2 class="section-title">部屋から探す</h2>
        <div class="rooms">
          ${rooms.map((r) => `
            <a class="room" href="#/room/${r.id}">
              ${roomIcon(r.name)}
              <div><div class="room-name">${esc(r.name)}</div><div class="room-count">${counts[r.id] || 0}件</div></div>
            </a>`).join('')}
        </div>
        ${counts.none ? `<p style="margin-top:14px"><a href="#/room/none">部屋が決まっていないもの（${counts.none}件）</a></p>` : ''}
        ${total === 0 ? `<p class="empty" style="margin-top:18px">まだ何も登録されていません。右上の「編集モード」から登録できます。</p>` : ''}
      </section>
      <aside class="side">
        <section class="box warn">
          <h2>${I.clock}保証がもうすぐ切れます</h2>
          ${warnRes.data.length ? warnRes.data.map((it) => `
            <a class="warn-row ${daysUntil(it.warranty_until) < 0 ? 'expired' : ''}" href="#/item/${it.id}">
              <span style="font-size:17px;font-weight:500">${esc(it.name)}</span><span class="left">${remainLabel(it.warranty_until)}</span>
            </a>`).join('') : '<p class="empty">3か月以内に切れるものはありません</p>'}
          <p style="margin:12px 0 0;font-size:15px"><a href="#/warranty">保証期限の一覧を見る</a></p>
        </section>
        <section class="box">
          <h2>最近見たもの</h2>
          ${recent.length ? `<div class="list">${recent.map((it) => `
            <a class="row" href="#/item/${it.id}">
              ${thumbHtml(urls[it.photo_path])}
              <span class="row-main"><span class="row-title">${esc(it.name)}</span><span class="row-sub">${esc([roomName[it.room_id], it.location_note].filter(Boolean).join('・'))}</span></span>
            </a>`).join('')}</div>` : '<p class="empty">まだありません</p>'}
        </section>
      </aside>
    </div>
  </div>`;
  bindTopbar();
}

// ---------- 画面：部屋の品目一覧 ----------
async function renderRoom(roomId) {
  const rooms = await getRooms();
  const room = roomId === 'none' ? { id: 'none', name: '部屋が決まっていないもの' } : rooms.find((r) => r.id === roomId);
  if (!room) return renderNotFound();
  let q = sb.from('items').select('id,name,maker,model_number,photo_path,location_note').order('name');
  q = roomId === 'none' ? q.is('room_id', null) : q.eq('room_id', roomId);
  const { data, error } = await q;
  if (error) throw error;
  const urls = await signedUrls(data.map((x) => x.photo_path));
  app.innerHTML = `
  <div class="page">
    ${topbar()}
    <a class="back" href="#/">${I.back}トップへ</a>
    <div class="head-row">
      <h2>${esc(room.name)}<span style="font-size:17px;color:var(--sub);font-weight:400;margin-left:10px">${data.length}件</span></h2>
      ${isEditing() && roomId !== 'none' ? `<a class="pill primary" href="#/new?room=${room.id}">${I.plus}ここに登録</a>` : ''}
    </div>
    ${data.length ? `<div class="items-grid">${data.map((it) => itemCard(it, urls, [it.location_note, it.model_number].filter(Boolean).join('・'))).join('')}</div>` : '<p class="empty">まだ登録されていません</p>'}
  </div>`;
  bindTopbar();
}

// ---------- 画面：検索 ----------
async function renderSearch(qRaw) {
  const q = qRaw.replace(/[,()"\\%*]/g, ' ').trim();
  let items = [];
  if (q) {
    const pat = `%${q}%`;
    const [a, b] = await Promise.all([
      sb.from('items').select('id,name,maker,model_number,photo_path').or(`name.ilike.${pat},maker.ilike.${pat},model_number.ilike.${pat},location_note.ilike.${pat}`).limit(50),
      sb.from('memos').select('item_id,title,kind').or(`title.ilike.${pat},body.ilike.${pat}`).limit(50),
    ]);
    if (a.error) throw a.error;
    if (b.error) throw b.error;
    items = a.data.map((x) => ({ ...x, hit: '' }));
    const memoIds = [...new Set(b.data.map((m) => m.item_id))].filter((id) => !items.some((x) => x.id === id));
    if (memoIds.length) {
      const c = await sb.from('items').select('id,name,maker,model_number,photo_path').in('id', memoIds);
      if (c.error) throw c.error;
      c.data.forEach((x) => items.push({ ...x, hit: `メモ：${b.data.find((m) => m.item_id === x.id)?.title || ''}` }));
    }
  }
  const urls = await signedUrls(items.map((x) => x.photo_path));
  app.innerHTML = `
  <div class="page">
    ${topbar({ search: qRaw })}
    <a class="back" href="#/">${I.back}トップへ</a>
    <h2 style="margin:0;font-size:22px">「${esc(qRaw)}」の検索結果 <span style="color:var(--sub);font-weight:400">${items.length}件</span></h2>
    ${items.length ? `<div class="items-grid">${items.map((it) => itemCard(it, urls, it.hit || undefined)).join('')}</div>` : '<p class="empty">見つかりませんでした。品名の一部や、型番の一部でも探せます。</p>'}
  </div>`;
  bindTopbar();
}

// ---------- 画面：保証期限の一覧 ----------
async function renderWarranty() {
  const { data, error } = await sb.from('items').select('id,name,maker,model_number,photo_path,warranty_until').not('warranty_until', 'is', null).order('warranty_until');
  if (error) throw error;
  const active = data.filter((x) => daysUntil(x.warranty_until) >= 0);
  const gone = data.filter((x) => daysUntil(x.warranty_until) < 0).reverse();
  const urls = await signedUrls(data.map((x) => x.photo_path));
  const list = (arr) => arr.map((it) => itemCard(it, urls, `${fmtDate(it.warranty_until)}まで・${remainLabel(it.warranty_until)}`)).join('');
  app.innerHTML = `
  <div class="page">
    ${topbar()}
    <a class="back" href="#/">${I.back}トップへ</a>
    <h2 style="margin:0;font-size:26px">保証期限の一覧</h2>
    <section><h3 class="section-title">保証期間中（切れるのが早い順）</h3>
      ${active.length ? `<div class="items-grid">${list(active)}</div>` : '<p class="empty">ありません</p>'}</section>
    <section><h3 class="section-title">保証が切れたもの</h3>
      ${gone.length ? `<div class="items-grid">${list(gone)}</div>` : '<p class="empty">ありません</p>'}</section>
  </div>`;
  bindTopbar();
}

// ---------- 画面：品目の詳細 ----------
const ATTACH_LABEL = { receipt: 'レシート', warranty: '保証書', manual_scan: 'スキャンした説明書' };

async function renderItem(id) {
  const { data: it, error } = await sb.from('items').select('*, rooms(name), memos(*), consumables(*), attachments(*)').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!it) return renderNotFound();
  rememberViewed(id);
  const memos = (it.memos || []).sort((a, b) => (a.kind === b.kind ? a.sort_order - b.sort_order : a.kind === 'error' ? -1 : 1));
  const atts = (it.attachments || []).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const urls = await signedUrls([it.photo_path, ...atts.map((a) => a.storage_path)]);
  const manualUrl = safeUrl(it.manual_url || '');
  const scans = atts.filter((a) => a.kind === 'manual_scan');
  const others = atts.filter((a) => a.kind !== 'manual_scan');
  const w = it.warranty_until;
  const editing = isEditing();

  app.innerHTML = `
  <div class="page">
    ${topbar()}
    <a class="back" href="${it.room_id ? `#/room/${it.room_id}` : '#/'}">${I.back}${esc(it.rooms?.name || 'トップ')}へ</a>
    <div class="head-row">
      <h2>${esc(it.name)}</h2>
      ${editing ? `<span style="display:flex;gap:8px"><a class="pill" href="#/edit/${it.id}">編集する</a><button class="pill danger" id="delBtn">削除</button></span>` : ''}
    </div>
    <div class="detail">
      <div class="stack">
        ${urls[it.photo_path] ? `<img class="photo" src="${esc(urls[it.photo_path])}" alt="${esc(it.name)}の写真">` : `<div class="photo">写真はありません</div>`}
        ${manualUrl ? `<a class="big-btn" href="${esc(manualUrl)}" target="_blank" rel="noopener">${I.book}説明書を開く</a>` : ''}
        ${scans.map((a, i) => `<a class="big-btn ${manualUrl || i > 0 ? 'sub' : ''}" href="${esc(urls[a.storage_path] || '#')}" target="_blank" rel="noopener">${I.book}スキャンした説明書${scans.length > 1 ? ` ${i + 1}` : ''}を開く</a>`).join('')}
        ${!manualUrl && !scans.length ? `<p class="empty">説明書はまだ登録されていません</p>
          ${it.model_number || it.maker ? `<button class="big-btn sub" id="claudeBtn">${I.search}Claudeで説明書を探す</button>
          <p class="hint">見つかったURLは、編集画面の「説明書」に貼り付けて保存します。</p>` : ''}` : ''}
        <div class="box">
          <dl class="facts">
            ${it.maker ? `<dt>メーカー</dt><dd>${esc(it.maker)}</dd>` : ''}
            ${it.model_number ? `<dt>型番</dt><dd>${esc(it.model_number)}</dd>` : ''}
            ${it.purchased_on ? `<dt>購入日</dt><dd>${fmtDate(it.purchased_on)}</dd>` : ''}
            ${w ? `<dt>保証期限</dt><dd>${fmtDate(w)}<span class="badge ${daysUntil(w) < 0 ? 'gone' : ''}">${remainLabel(w)}</span></dd>` : ''}
            <dt>置き場所</dt><dd>${esc([it.rooms?.name, it.location_note].filter(Boolean).join('・') || '—')}</dd>
          </dl>
        </div>
      </div>
      <div class="stack">
        <h3 class="section-title" style="margin:0">操作メモ</h3>
        ${memos.length ? memos.map((m) => `
          <article class="memo ${m.kind === 'error' ? 'error' : ''}">
            <h4 class="memo-title">${m.kind === 'error' ? 'エラー：' : ''}${esc(m.title)}</h4>
            ${m.body ? `<p class="memo-body">${esc(m.body)}</p>` : ''}
          </article>`).join('') : '<p class="empty">メモはまだありません</p>'}
        ${(it.consumables || []).length ? `
          <h3 class="section-title" style="margin:12px 0 0">消耗品</h3>
          <div class="box"><div class="list">${it.consumables.map((c) => `
            <div class="row"><span class="row-main"><span class="row-title">${esc(c.name)}${c.part_number ? `　<span style="font-weight:700">${esc(c.part_number)}</span>` : ''}</span>${c.replace_note ? `<span class="row-sub" style="white-space:normal">${esc(c.replace_note)}</span>` : ''}</span></div>`).join('')}</div></div>` : ''}
        ${others.length ? `
          <h3 class="section-title" style="margin:12px 0 0">レシート・保証書</h3>
          <div class="attach">${others.map((a) => `<a href="${esc(urls[a.storage_path] || '#')}" target="_blank" rel="noopener" style="display:flex;flex-direction:column;gap:4px;font-size:14px;color:var(--sub)">
            ${/\.pdf$/i.test(a.storage_path) ? `<span class="thumb" style="width:96px;height:96px">PDF</span>` : `<img class="thumb" style="width:96px;height:96px" src="${esc(urls[a.storage_path] || '')}" alt="">`}
            ${ATTACH_LABEL[a.kind]}</a>`).join('')}</div>` : ''}
      </div>
    </div>
  </div>`;
  bindTopbar();
  $('#delBtn')?.addEventListener('click', () => deleteItem(it));
  $('#claudeBtn')?.addEventListener('click', () => openClaudeSearch({ name: it.name, maker: it.maker, model: it.model_number }));
}

async function deleteItem(it) {
  const ok = await confirmDialog(`「${it.name}」を削除しますか？`, '写真・メモ・消耗品・レシートなども一緒に消えます。元に戻せません。', '削除する', true);
  if (!ok) return;
  try {
    const { data: files } = await sb.storage.from(BUCKET).list(`items/${it.id}`, { limit: 1000 });
    if (files?.length) await sb.storage.from(BUCKET).remove(files.map((f) => `items/${it.id}/${f.name}`));
    const { error } = await sb.from('items').delete().eq('id', it.id);
    if (error) throw error;
    localStorage.setItem('recent', JSON.stringify(JSON.parse(localStorage.getItem('recent') || '[]').filter((x) => x !== it.id)));
    toast('削除しました');
    location.hash = it.room_id ? `#/room/${it.room_id}` : '#/';
  } catch (e) { fail(e, '削除'); }
}

// ---------- 画面：登録・編集 ----------
const WARRANTY_CHOICES = [
  { v: '1', label: '1年' }, { v: '2', label: '2年' }, { v: '3', label: '3年' }, { v: '5', label: '5年' },
  { v: 'none', label: '保証なし・不明' }, { v: 'manual', label: '日付を入力' },
];

async function renderForm(id, params) {
  if (!isEditing()) {
    app.innerHTML = `<div class="page">${topbar()}<p class="empty">登録・編集は「編集モード」のときだけできます。</p></div>`;
    bindTopbar();
    return;
  }
  const rooms = await getRooms();
  let it = { name: '', maker: '', model_number: '', purchased_on: '', warranty_until: '', manual_url: '', location_note: '', room_id: params.get('room') || null, memos: [], consumables: [], attachments: [] };
  if (id) {
    const { data, error } = await sb.from('items').select('*, memos(*), consumables(*), attachments(*)').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!data) return renderNotFound();
    it = data;
    it.memos.sort((a, b) => a.sort_order - b.sort_order);
  }
  // 保証期間の初期選択
  let wMode = 'none';
  if (it.warranty_until) {
    wMode = 'manual';
    if (it.purchased_on) for (const y of [1, 2, 3, 5]) if (addYearsMinusDay(it.purchased_on, y) === it.warranty_until) wMode = String(y);
  } else if (!id) wMode = '1';

  const state = {
    photoBlob: null,
    newAtts: [],            // {kind, blob, ext, label}
    removeAtts: new Set(),  // attachment id
    manualMode: it.manual_url || !(it.attachments || []).some((a) => a.kind === 'manual_scan') ? 'url' : 'scan',
  };
  const urls = await signedUrls([it.photo_path, ...(it.attachments || []).map((a) => a.storage_path)]);

  const memoRow = (m = { kind: 'howto', title: '', body: '' }) => `
    <div class="sub-card memo-row">
      <div class="line">
        <select class="input memo-kind" style="flex:none;width:auto" aria-label="メモの種類">
          <option value="howto" ${m.kind === 'howto' ? 'selected' : ''}>使い方</option>
          <option value="error" ${m.kind === 'error' ? 'selected' : ''}>エラー</option>
        </select>
        <input class="input memo-title" placeholder="例：フィルター掃除／E-03 が出たとき" value="${esc(m.title)}" aria-label="メモの見出し">
        <button type="button" class="icon-btn del-row" aria-label="このメモを消す">${I.x}</button>
      </div>
      <textarea class="input memo-body" placeholder="手順や対処のしかた" aria-label="メモの内容">${esc(m.body || '')}</textarea>
    </div>`;
  const consRow = (c = { name: '', part_number: '', replace_note: '' }) => `
    <div class="sub-card cons-row">
      <div class="line">
        <input class="input cons-name" placeholder="例：浄水カートリッジ" value="${esc(c.name)}" aria-label="消耗品の名前">
        <button type="button" class="icon-btn del-row" aria-label="この消耗品を消す">${I.x}</button>
      </div>
      <div class="line">
        <input class="input cons-part" placeholder="型番（例：ABC-123）" value="${esc(c.part_number || '')}" aria-label="消耗品の型番">
        <input class="input cons-note" placeholder="交換の目安（例：半年ごと）" value="${esc(c.replace_note || '')}" aria-label="交換の目安">
      </div>
    </div>`;

  app.innerHTML = `
  <div class="page">
    <a class="back" href="${id ? `#/item/${id}` : '#/'}">${I.back}${id ? '詳細へ戻る' : 'トップへ'}</a>
    <h2 style="margin:0;font-size:24px">${id ? `「${esc(it.name)}」を編集` : '新しく登録'}</h2>
    <form class="form" id="itemForm" novalidate>
      <div class="field">
        <span>写真</span>
        <label class="photo-pick" id="photoPick">
          ${urls[it.photo_path] ? `<img src="${esc(urls[it.photo_path])}" alt="">` : `${I.camera}<span>タップして撮影・選ぶ</span>`}
          <input type="file" accept="image/*" id="photoInput" hidden>
        </label>
        <p class="hint">型番ラベルや本体を撮っておくと、あとで探しやすくなります。</p>
      </div>

      <label class="field"><span>品名（必須）</span><input class="input" id="f_name" required value="${esc(it.name)}" placeholder="例：洗濯機"></label>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
        <label class="field"><span>メーカー</span><input class="input" id="f_maker" value="${esc(it.maker || '')}"></label>
        <label class="field"><span>型番</span><input class="input" id="f_model" value="${esc(it.model_number || '')}" autocapitalize="characters"></label>
      </div>

      <fieldset class="field">
        <legend>置き場所</legend>
        <div class="chips" id="roomChips">
          ${rooms.map((r) => `<button type="button" class="chip" data-id="${r.id}" aria-pressed="${it.room_id === r.id}">${esc(r.name)}</button>`).join('')}
        </div>
        <input class="input" id="f_loc" value="${esc(it.location_note || '')}" placeholder="細かい場所（例：洗面台の下）" aria-label="細かい場所" style="margin-top:6px">
      </fieldset>

      <label class="field"><span>購入日</span><input class="input" type="date" id="f_bought" value="${esc(it.purchased_on || '')}" max="${todayStr()}"></label>
      <fieldset class="field">
        <legend>保証期間</legend>
        <div class="chips" id="wChips">
          ${WARRANTY_CHOICES.map((c) => `<button type="button" class="chip" data-v="${c.v}" aria-pressed="${wMode === c.v}">${c.label}</button>`).join('')}
        </div>
        <input class="input" type="date" id="f_wdate" value="${esc(it.warranty_until || '')}" aria-label="保証期限" ${wMode === 'manual' ? '' : 'hidden'} style="margin-top:6px">
        <p class="hint" id="wResult"></p>
      </fieldset>

      <fieldset class="field">
        <legend>説明書</legend>
        <div class="chips" id="mChips">
          <button type="button" class="chip" data-v="url" aria-pressed="${state.manualMode === 'url'}">メーカー公式PDFのリンク</button>
          <button type="button" class="chip" data-v="scan" aria-pressed="${state.manualMode === 'scan'}">紙の説明書をスキャン</button>
        </div>
        <div id="m_url" ${state.manualMode === 'url' ? '' : 'hidden'} style="margin-top:6px">
          <div style="display:flex;gap:8px">
            <input class="input" type="url" id="f_url" value="${esc(it.manual_url || '')}" placeholder="https://…（メーカーサイトのPDFのアドレス）" inputmode="url" style="flex:1;min-width:0">
            <button type="button" class="pill" id="pasteUrl" style="flex:none">貼り付け</button>
          </div>
          <button type="button" class="pill" id="claudeSearch" style="margin-top:8px">${I.search}Claudeで説明書を探す</button>
          <p class="hint" style="margin-top:6px">型番（またはメーカー）を入れてから押すと、Claudeが公式PDFを探します。答えをコピーして「貼り付け」を押すと、URLだけ取り出して入れます。</p>
          <p class="hint" style="margin-top:6px">公式PDFがあればリンクだけ保存します（容量を使いません）。</p>
        </div>
        <div id="m_scan" ${state.manualMode === 'scan' ? '' : 'hidden'} style="margin-top:6px;display:flex;flex-direction:column;gap:8px">
          <label class="pill" style="align-self:flex-start">${I.plus}写真で撮る・PDFを選ぶ<input type="file" accept="image/*,application/pdf" multiple hidden data-kind="manual_scan" class="att-input"></label>
          <p class="hint">ページごとに撮影できます。PDFはそのまま保存します。</p>
        </div>
      </fieldset>

      <div class="field">
        <span>操作メモ</span>
        <div class="stack" id="memoList">${(it.memos || []).map(memoRow).join('')}</div>
        <button type="button" class="pill" id="addMemo" style="align-self:flex-start">${I.plus}メモを追加</button>
      </div>

      <div class="field">
        <span>消耗品</span>
        <div class="stack" id="consList">${(it.consumables || []).map(consRow).join('')}</div>
        <button type="button" class="pill" id="addCons" style="align-self:flex-start">${I.plus}消耗品を追加</button>
      </div>

      <div class="field">
        <span>レシート・保証書・スキャン</span>
        <div class="file-list" id="attList"></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <label class="pill">${I.plus}レシート<input type="file" accept="image/*,application/pdf" hidden data-kind="receipt" class="att-input"></label>
          <label class="pill">${I.plus}保証書<input type="file" accept="image/*,application/pdf" hidden data-kind="warranty" class="att-input"></label>
        </div>
      </div>

      <p class="error-text" id="formErr" hidden></p>
      <div class="form-actions">
        <a class="pill" href="${id ? `#/item/${id}` : '#/'}">やめる</a>
        <button class="pill primary" type="submit" id="saveBtn">保存する</button>
      </div>
    </form>
  </div>`;

  const form = $('#itemForm');
  let roomId = it.room_id;

  // 写真
  $('#photoInput').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      state.photoBlob = await resizeImage(f, PHOTO_MAX);
      $('#photoPick').querySelectorAll('img,svg,span').forEach((n) => n.remove());
      const img = document.createElement('img');
      img.src = URL.createObjectURL(state.photoBlob);
      img.alt = '';
      $('#photoPick').prepend(img);
    } catch (err) { fail(err, '写真の読み込み'); }
  });

  // 部屋
  $('#roomChips').addEventListener('click', (e) => {
    const b = e.target.closest('.chip');
    if (!b) return;
    roomId = roomId === b.dataset.id ? null : b.dataset.id;
    $$('#roomChips .chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.id === roomId)));
  });

  // 保証期限
  const calcWarranty = () => {
    const bought = $('#f_bought').value;
    let until = null;
    if (wMode === 'manual') until = $('#f_wdate').value || null;
    else if (wMode !== 'none' && bought) until = addYearsMinusDay(bought, Number(wMode));
    const r = $('#wResult');
    if (wMode === 'none') r.textContent = '';
    else if (wMode !== 'manual' && !bought) r.textContent = '購入日を入れると保証期限を自動で計算します';
    else if (until) r.textContent = `保証期限：${fmtDate(until)}（${remainLabel(until)}）`;
    else r.textContent = '';
    return until;
  };
  $('#wChips').addEventListener('click', (e) => {
    const b = e.target.closest('.chip');
    if (!b) return;
    wMode = b.dataset.v;
    $$('#wChips .chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.v === wMode)));
    $('#f_wdate').hidden = wMode !== 'manual';
    calcWarranty();
  });
  $('#f_bought').addEventListener('change', calcWarranty);
  $('#f_wdate').addEventListener('change', calcWarranty);
  calcWarranty();

  // 説明書の方式
  $('#mChips').addEventListener('click', (e) => {
    const b = e.target.closest('.chip');
    if (!b) return;
    state.manualMode = b.dataset.v;
    $$('#mChips .chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.v === state.manualMode)));
    $('#m_url').hidden = state.manualMode !== 'url';
    $('#m_scan').hidden = state.manualMode !== 'scan';
    $('#m_scan').style.display = state.manualMode === 'scan' ? 'flex' : 'none';
  });
  if (state.manualMode !== 'scan') $('#m_scan').style.display = 'none';

  // Claudeで探す・貼り付け
  $('#claudeSearch').addEventListener('click', () => {
    const info = { name: $('#f_name').value.trim(), maker: $('#f_maker').value.trim(), model: $('#f_model').value.trim() };
    if (!info.model && !info.maker) { toast('先に型番かメーカーを入れてください'); $('#f_model').focus(); return; }
    openClaudeSearch(info);
  });
  $('#pasteUrl').addEventListener('click', async () => {
    try {
      const url = firstUrl(await navigator.clipboard.readText());
      if (url) { $('#f_url').value = url; toast('URLを入れました'); }
      else toast('コピーした内容にURLが見つかりませんでした');
    } catch { toast('貼り付けできませんでした。入力欄を長押しして貼り付けてください', 5000); }
  });
  $('#f_url').addEventListener('paste', (e) => {
    const t = e.clipboardData?.getData('text') || '';
    const url = firstUrl(t);
    if (url && url !== t.trim()) { e.preventDefault(); $('#f_url').value = url; toast('URLだけ取り出して入れました'); }
  });

  // メモ・消耗品の行
  $('#addMemo').addEventListener('click', () => { $('#memoList').insertAdjacentHTML('beforeend', memoRow()); $('#memoList .memo-row:last-child .memo-title').focus(); });
  $('#addCons').addEventListener('click', () => { $('#consList').insertAdjacentHTML('beforeend', consRow()); $('#consList .cons-row:last-child .cons-name').focus(); });
  form.addEventListener('click', (e) => { const b = e.target.closest('.del-row'); if (b) b.closest('.sub-card').remove(); });

  // 添付
  const drawAtts = () => {
    const existing = (it.attachments || []).filter((a) => !state.removeAtts.has(a.id));
    $('#attList').innerHTML = [
      ...existing.map((a) => `<span class="file-tag">${ATTACH_LABEL[a.kind]}（保存済み）<button type="button" class="icon-btn" style="width:30px;height:30px" data-rm="${a.id}" aria-label="${ATTACH_LABEL[a.kind]}を消す">${I.x}</button></span>`),
      ...state.newAtts.map((a, i) => `<span class="file-tag">${ATTACH_LABEL[a.kind]}${a.ext === 'pdf' ? '（PDF）' : ''}・新規<button type="button" class="icon-btn" style="width:30px;height:30px" data-rmnew="${i}" aria-label="取り消す">${I.x}</button></span>`),
    ].join('') || '<span class="hint">まだありません</span>';
  };
  $('#attList').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.rm) state.removeAtts.add(b.dataset.rm);
    if (b.dataset.rmnew) state.newAtts.splice(Number(b.dataset.rmnew), 1);
    drawAtts();
  });
  $$('.att-input').forEach((inp) => inp.addEventListener('change', async (e) => {
    const kind = e.target.dataset.kind;
    for (const f of e.target.files) {
      try {
        if (f.type === 'application/pdf') {
          if (f.size > PDF_WARN_MB * 1024 * 1024) toast(`PDFが大きめです（${Math.round(f.size / 1048576)}MB）。無料枠を圧迫するので注意してください`, 5000);
          state.newAtts.push({ kind, blob: f, ext: 'pdf' });
        } else {
          state.newAtts.push({ kind, blob: await resizeImage(f, kind === 'manual_scan' ? SCAN_MAX : PHOTO_MAX), ext: 'jpg' });
        }
      } catch (err) { fail(err, 'ファイルの読み込み'); }
    }
    e.target.value = '';
    drawAtts();
  }));
  drawAtts();

  // 保存
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('#formErr');
    err.hidden = true;
    const name = $('#f_name').value.trim();
    if (!name) { err.textContent = '品名を入れてください'; err.hidden = false; $('#f_name').focus(); return; }
    const manualUrl = $('#f_url').value.trim();
    if (manualUrl && !safeUrl(manualUrl)) { err.textContent = '説明書のリンクは https:// で始まるアドレスにしてください'; err.hidden = false; return; }

    const btn = $('#saveBtn');
    btn.disabled = true;
    btn.textContent = '保存中…';
    bumpEditing();
    try {
      const row = {
        name,
        maker: $('#f_maker').value.trim() || null,
        model_number: $('#f_model').value.trim() || null,
        room_id: roomId,
        location_note: $('#f_loc').value.trim() || null,
        purchased_on: $('#f_bought').value || null,
        warranty_until: calcWarranty(),
        manual_url: manualUrl || null,
      };
      let itemId = id;
      if (id) {
        const { error } = await sb.from('items').update(row).eq('id', id);
        if (error) throw error;
      } else {
        const { data, error } = await sb.from('items').insert(row).select('id').single();
        if (error) throw error;
        itemId = data.id;
      }
      const stamp = Date.now();

      // 写真
      if (state.photoBlob) {
        const path = await upload(itemId, `photo-${stamp}.jpg`, state.photoBlob, 'image/jpeg');
        const { error } = await sb.from('items').update({ photo_path: path }).eq('id', itemId);
        if (error) throw error;
        if (it.photo_path) await sb.storage.from(BUCKET).remove([it.photo_path]);
      }

      // メモ・消耗品（入れ直し）
      const memos = $$('.memo-row').map((r, i) => ({
        item_id: itemId, kind: $('.memo-kind', r).value, title: $('.memo-title', r).value.trim(), body: $('.memo-body', r).value.trim() || null, sort_order: i,
      })).filter((m) => m.title);
      const cons = $$('.cons-row').map((r) => ({
        item_id: itemId, name: $('.cons-name', r).value.trim(), part_number: $('.cons-part', r).value.trim() || null, replace_note: $('.cons-note', r).value.trim() || null,
      })).filter((c) => c.name);
      if (id) {
        const [a, b] = await Promise.all([sb.from('memos').delete().eq('item_id', itemId), sb.from('consumables').delete().eq('item_id', itemId)]);
        if (a.error) throw a.error;
        if (b.error) throw b.error;
      }
      if (memos.length) { const { error } = await sb.from('memos').insert(memos); if (error) throw error; }
      if (cons.length) { const { error } = await sb.from('consumables').insert(cons); if (error) throw error; }

      // 添付の削除・追加
      const removed = (it.attachments || []).filter((a) => state.removeAtts.has(a.id));
      if (removed.length) {
        await sb.storage.from(BUCKET).remove(removed.map((a) => a.storage_path));
        const { error } = await sb.from('attachments').delete().in('id', removed.map((a) => a.id));
        if (error) throw error;
      }
      let n = 0;
      for (const a of state.newAtts) {
        const path = await upload(itemId, `${a.kind}-${stamp}-${n++}.${a.ext}`, a.blob, a.ext === 'pdf' ? 'application/pdf' : 'image/jpeg');
        const { error } = await sb.from('attachments').insert({ item_id: itemId, kind: a.kind, storage_path: path });
        if (error) throw error;
      }

      toast('保存しました');
      location.hash = `#/item/${itemId}`;
    } catch (ex) {
      fail(ex, '保存');
      btn.disabled = false;
      btn.textContent = '保存する';
    }
  });
}

function renderNotFound() {
  app.innerHTML = `<div class="page">${topbar()}<p class="empty">見つかりませんでした。削除された可能性があります。</p><a class="back" href="#/">${I.back}トップへ</a></div>`;
  bindTopbar();
}

// ---------- ルーティング ----------
let routing = 0;
async function route() {
  const my = ++routing;
  const { data: { session } } = await sb.auth.getSession();
  if (my !== routing) return;
  if (!session) return renderLogin();

  const hash = location.hash.replace(/^#/, '') || '/';
  const [path, query = ''] = hash.split('?');
  const params = new URLSearchParams(query);
  const parts = path.split('/').filter(Boolean);
  try {
    if (parts.length === 0) await renderHome();
    else if (parts[0] === 'room' && parts[1]) await renderRoom(parts[1]);
    else if (parts[0] === 'item' && parts[1]) await renderItem(parts[1]);
    else if (parts[0] === 'new') await renderForm(null, params);
    else if (parts[0] === 'edit' && parts[1]) await renderForm(parts[1], params);
    else if (parts[0] === 'warranty') await renderWarranty();
    else if (parts[0] === 'search') await renderSearch(params.get('q') || '');
    else renderNotFound();
    window.scrollTo(0, 0);
  } catch (e) {
    console.error(e);
    app.innerHTML = `<div class="page"><p class="error-text">読み込みに失敗しました：${esc(e.message || e)}</p><button class="pill" onclick="location.reload()">もう一度読み込む</button></div>`;
  }
}

// 共用タブレット：編集モードの期限切れを画面に反映
setInterval(() => {
  const btn = document.getElementById('editBtn');
  if (btn && btn.getAttribute('aria-pressed') === 'true' && !isEditing() && !document.querySelector('#itemForm')) route();
}, 30000);
document.addEventListener('pointerdown', () => { if (document.querySelector('#itemForm')) bumpEditing(); }, { passive: true });

// ---------- 起動 ----------
function start() {
  if (!cfg.SUPABASE_URL || !cfg.SUPABASE_PUBLISHABLE_KEY) {
    app.innerHTML = '<div class="login"><h1>うちの説明書</h1><p class="error-text">設定（config.js）が見つかりません。GitHub の Actions で「Deploy to GitHub Pages」が成功しているか確認してください。</p></div>';
    return;
  }
  sb = createClient(cfg.SUPABASE_URL.replace(/\/+$/, '').replace(/\/rest\/v1$/, ''), cfg.SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true },
  });
  // SIGNED_IN はタブに戻ったときにも届くので、ログイン画面にいるときだけ描き直す
  sb.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') { roomsCache = null; route(); }
    else if (event === 'SIGNED_IN' && document.getElementById('loginForm')) { roomsCache = null; route(); }
  });
  window.addEventListener('hashchange', route);
  route();
}
start();
