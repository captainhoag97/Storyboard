// Storyboard — giao diện duyệt/sửa cảnh. Không framework. Task 4 mở rộng file này.
const state = { storyboard: null, baseline: null, versions: [], rev: Date.now(), selectedId: null, live: null, viewing: null, music: [] };
// live/viewing: khi xem phiên bản cũ, storyboard hiện tại được cất trong state.live (chỉ đọc, không bao giờ PUT).
// rev bắt đầu từ Date.now() để tải lại trang vẫn lớn hơn rev cũ mà server đã nhận.

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const mediaUrl = (p) => '/media?path=' + encodeURIComponent(p);
const shots = () => state.storyboard.shots;
const selected = () => shots().find((s) => s.id === state.selectedId);
const FRAMES = [['start', 'Đầu'], ['mid', 'Giữa'], ['end', 'Cuối']];

// "changed" do server tính (server/lib.js) và trả về sau mỗi lần lưu; trang chỉ sao chép lại.
const baseName = (p) => String(p || '').split(/[\\/]/).pop();
const isVideo = (p) => /\.(mp4|mov|webm|mkv|m4v|avi)$/i.test(p || '');

const isStale = (s) => ['narration', 'media', 'effect'].some((k) => (s.review?.changed || []).includes(k));

// ---- Lưu ----
let saveTimer, dirty = false, stopped = null, netFails = 0;
// stopped: thông báo cố định khi không thể lưu nữa (tab khác mới hơn / server đã tắt) — ngừng thử lại.
function setSaveState(t) { $('saveState').textContent = stopped || t; }
const APP_OFF = 'App đã tắt — nhờ Claude mở lại Storyboard';
function stop(msg) {
  stopped = msg; clearTimeout(saveTimer); setSaveState(msg);
  for (const b of document.querySelectorAll('.bottom .btn')) b.disabled = true; // tab cũ/app tắt: không cho Gửi đè
}
function save() {
  if (state.viewing || switching || stopped) return;
  dirty = true;
  setSaveState('Đang lưu…');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 800);
}
let switching = false; // đang chuyển sang xem bản cũ: khoá sửa
async function put(keepalive) {
  if (state.viewing) return; // không bao giờ gửi bản cũ lên server
  state.rev++;
  const r = await fetch('/api/storyboard', {
    method: 'PUT', headers: { 'content-type': 'application/json' }, keepalive,
    body: JSON.stringify({ rev: state.rev, storyboard: state.storyboard }),
  });
  if (r.status === 409) { // bản cũ hơn: nếu server đã nhận rev lớn hơn thì tab khác đang sửa
    const d = await r.json().catch(() => ({}));
    if (d.rev > state.rev) stop('Storyboard đang mở ở tab khác — hãy dùng tab mới nhất');
    return;
  }
  if (!r.ok) throw new Error('HTTP ' + r.status);
  if (!keepalive) applyChanged((await r.json()).storyboard);
}
// Chỉ chép review.changed và deletedShots (theo id) — không đè lên chỉnh sửa mới hơn của người dùng.
function applyChanged(srv) {
  const sb = state.live || state.storyboard;
  if (!srv || !sb) return;
  const by = new Map(srv.shots.map((x) => [x.id, x]));
  for (const s of sb.shots) { const x = by.get(s.id); if (x) s.review = { ...s.review, changed: x.review?.changed || [] }; }
  sb.deletedShots = srv.deletedShots;
  if (state.viewing) return;
  renderTop(); renderViewer(); renderStrip(); renderPanelMeta();
}
async function flush() {
  clearTimeout(saveTimer);
  if (state.viewing) return;
  if (!dirty) return;
  dirty = false;
  try { await put(false); netFails = 0; setSaveState('Đã lưu'); } catch (e) {
    dirty = true;
    // fetch bị từ chối (TypeError) = không kết nối được server; 2 lần liền ⇒ server đã thoát (vd. tự lưu khi bỏ lâu).
    if (e instanceof TypeError && ++netFails >= 2) return stop(APP_OFF);
    setSaveState('Lưu lỗi — đang thử lại'); saveTimer = setTimeout(flush, 3000);
  }
}
addEventListener('pagehide', () => { if (dirty && !state.viewing && !stopped) put(true).catch(() => {}); });
setInterval(() => fetch('/api/heartbeat', { method: 'POST' }).catch(() => {}), 10000);

// Mỗi chỉnh sửa gọi hàm này: tính lại thay đổi, vẽ lại phần nhẹ (không đụng ô đang gõ), rồi lưu.
function edit(fn) {
  if (state.viewing || switching) return;
  fn();
  renderTop(); renderViewer(); renderStrip(); renderPanelMeta();
  save();
}

// ---- Vẽ ----
function render() {
  renderTop(); renderViewer(); renderStrip(); renderPanel(); renderMusic();
  $('generalNote').value = state.storyboard.feedback?.generalNote || '';
  const v = !!state.viewing;
  document.body.classList.toggle('locked', v);
  $('viewBanner').hidden = !v;
  if (v) $('viewText').textContent = `Đang xem v${state.viewing} — chỉ xem`;
  for (const c of document.querySelectorAll('#panel textarea, #panel select, #panel button, #generalNote, #musicSel')) c.disabled = v;
}

function renderTop() {
  const sb = state.storyboard;
  $('title').textContent = sb.title || 'Storyboard';
  const total = shots().reduce((a, s) => a + (s.duration || 0), 0);
  const upd = shots().some((s) => (s.review?.changed || []).includes('narration'));
  $('total').textContent = `Tổng thời lượng: ${total.toFixed(1)} giây${upd ? ' (sẽ cập nhật)' : ''}`;
  const cur = (state.live || sb).version ?? 1;
  const vs = state.versions.length ? state.versions : [cur];
  $('versionMenu').replaceChildren(...vs.map((v) => { const o = el('option', '', `Storyboard v${v}${v === cur ? ' (hiện tại)' : ''}`); o.value = v; o.selected = v === (state.viewing || cur); return o; }));
}

function renderViewer() {
  const v = $('viewer'); v.replaceChildren();
  const s = selected();
  if (!s) { v.append(el('p', 'empty', 'Chưa có cảnh nào.')); return; }
  const stale = isStale(s);
  for (const [key, label] of FRAMES) {
    const f = el('div', 'frame' + (stale ? ' stale' : ''));
    const path = s.frames?.[key];
    if (path) { const img = el('img'); img.src = mediaUrl(path); img.alt = `Ảnh ${label}`; f.append(img); }
    f.append(el('span', 'corner', label));
    if (stale) f.append(el('div', 'staleLabel', 'Ảnh cũ — Claude sẽ chụp lại'));
    v.append(f);
  }
}

let dragId = null;
function renderStrip() {
  const strip = $('strip'); strip.replaceChildren();
  shots().forEach((s, i) => {
    const t = el('button', `thumb ${s.review?.state || 'pending'}${s.id === state.selectedId ? ' selected' : ''}${isStale(s) ? ' stale' : ''}`);
    t.type = 'button';
    t.title = (s.title || '') + (state.viewing ? '' : ' — kéo để đổi thứ tự');
    const path = s.frames?.mid;
    if (path) { const img = el('img'); img.src = mediaUrl(path); img.alt = s.title || ''; img.draggable = false; t.append(img); }
    t.append(el('span', 'num', String(i + 1)));
    t.onclick = () => { state.selectedId = s.id; render(); };
    t.draggable = !state.viewing;
    t.ondragstart = (e) => { dragId = s.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', s.id); };
    t.ondragover = (e) => { if (dragId) { e.preventDefault(); t.classList.add('dragover'); } };
    t.ondragleave = () => t.classList.remove('dragover');
    t.ondrop = (e) => {
      e.preventDefault();
      const from = shots().findIndex((x) => x.id === dragId); dragId = null;
      if (from < 0 || from === i) return renderStrip();
      edit(() => { const [m] = shots().splice(from, 1); shots().splice(i, 0, m); });
      renderPanel();
    };
    t.ondragend = () => { dragId = null; renderStrip(); };
    strip.append(t);
  });
}
// Kéo file lạ thả ra ngoài hộp thoại thì không để trình duyệt mở file đó.
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => e.preventDefault());

// Bảng bên phải: dựng lại khi đổi cảnh. Phần "meta" (thời lượng, nút duyệt) cập nhật riêng để không mất con trỏ.
function renderPanel() {
  const p = $('panel'); p.replaceChildren();
  const s = selected();
  if (!s) return;
  const n = shots().indexOf(s) + 1;
  const head = el('div', 'head');
  head.append(el('h2', '', `Cảnh ${n}${s.title ? ' — ' + s.title : ''}`));
  const del = el('button', 'btn del', '🗑'); del.type = 'button'; del.title = 'Xoá cảnh này';
  del.onclick = () => deleteShot(s);
  head.append(del); p.append(head);
  const dur = el('div', 'duration'); dur.id = 'dur'; p.append(dur);

  const narr = document.createElement('textarea');
  narr.value = s.narration || '';
  narr.oninput = () => edit(() => { s.narration = narr.value; });
  p.append(labelled('Lời thuyết minh', narr));

  const sel = document.createElement('select');
  for (const e of state.storyboard.effects || []) { const o = el('option', '', e.name); o.value = e.code; sel.append(o); }
  sel.value = s.effect;
  const prev = el('div', 'fxPreview'); prev.id = 'fx'; prev.title = 'Bấm để xem lại';
  prev.onclick = playFx;
  sel.onchange = () => { edit(() => { s.effect = sel.value; }); playFx(); };
  p.append(labelled('Hiệu ứng', sel), prev);

  const mbox = el('div', 'mediaBox');
  fillMedia(mbox, s);
  const ml = el('div', 'lbl', 'Ảnh / video của cảnh'); p.append(ml, mbox);

  const note = document.createElement('textarea');
  note.placeholder = 'Ví dụ: chữ to hơn, cảnh vui hơn…';
  note.value = s.review?.note || '';
  note.oninput = () => edit(() => { s.review = { ...s.review, note: note.value }; });
  p.append(labelled('Muốn sửa gì?', note));

  const row = el('div', 'row');
  const ok = el('button', 'btn ok', '✓ Duyệt'); ok.id = 'okBtn';
  const bad = el('button', 'btn bad', '✗ Cần sửa'); bad.id = 'badBtn';
  ok.onclick = () => setReview(s, 'approved');
  bad.onclick = () => setReview(s, 'needs_change');
  row.append(ok, bad); p.append(row);
  renderPanelMeta(); playFx();
}

function fillMedia(box, s) {
  box.replaceChildren();
  const list = s.media || [];
  const change = (fn) => { edit(() => { s.media = s.media || []; fn(s.media); }); fillMedia(box, s); };
  list.forEach((m, i) => {
    const item = el('div', 'mItem');
    let th;
    if (isVideo(m.file)) { th = el('video'); th.muted = true; th.preload = 'metadata'; th.src = mediaUrl(m.file) + '#t=0.1'; } else { th = el('img'); th.src = mediaUrl(m.file); th.alt = baseName(m.file); }
    th.className = 'mThumb';
    const name = el('div', 'mName', baseName(m.file)); name.title = m.file;
    const bs = el('div', 'mBtns');
    const bc = el('button', 'btn sm', 'Đổi'); bc.type = 'button';
    bc.onclick = () => openPicker((f) => change((a) => { a[i] = { ...a[i], file: f }; }));
    const bx = el('button', 'btn sm', '×'); bx.type = 'button'; bx.title = 'Bỏ mục này';
    bx.onclick = () => change((a) => { a.splice(i, 1); });
    bs.append(bc, bx); item.append(th, name, bs); box.append(item);
  });
  if (!list.length) box.append(el('div', 'muted', 'Cảnh này chưa có ảnh/video.'));
  const add = el('button', 'btn sm add', '+ Thêm'); add.type = 'button';
  add.onclick = () => openPicker((f) => change((a) => { a.push({ file: f, role: 'broll' }); }));
  box.append(add);
}

// ---- Xoá cảnh + hoàn tác ----
function deleteShot(s) {
  const idx = shots().indexOf(s);
  if (idx < 0 || !confirm(`Xoá cảnh ${idx + 1}${s.title ? ' — ' + s.title : ''}?`)) return;
  edit(() => { shots().splice(idx, 1); state.selectedId = (shots()[idx] || shots()[idx - 1])?.id ?? null; });
  render();
  showToast(`Đã xoá cảnh ${idx + 1}`, () => {
    edit(() => { shots().splice(Math.min(idx, shots().length), 0, s); state.selectedId = s.id; });
    render();
  });
}
let toastTimer;
function showToast(text, onUndo) {
  clearTimeout(toastTimer);
  $('toastText').textContent = text + ' — ';
  $('toastUndo').onclick = () => { hideToast(); onUndo(); };
  $('toast').hidden = false;
  toastTimer = setTimeout(hideToast, 10000);
}
function hideToast() { clearTimeout(toastTimer); $('toast').hidden = true; }

// ---- Hộp thoại thư viện ----
let pickCb = null;
function openPicker(cb) { pickCb = cb; $('pickMsg').textContent = ''; $('picker').showModal(); loadGrid(); }
function choose(file) { $('picker').close(); const cb = pickCb; pickCb = null; if (cb) cb(file); }
async function loadGrid() {
  const g = $('pickGrid'); g.textContent = 'Đang tải…';
  try {
    const lib = await (await fetch('/api/library')).json();
    g.replaceChildren();
    for (const m of lib.media) {
      const b = el('button', 'pickItem'); b.type = 'button'; b.title = baseName(m.file);
      if (m.thumb) { const img = el('img'); img.src = mediaUrl(m.thumb); img.alt = baseName(m.file); b.append(img); } else b.append(el('span', 'ph', m.type === 'video' ? '🎞' : '🖼'));
      if (m.type === 'video') {
        let v;
        b.onmouseenter = () => { v = v || Object.assign(el('video'), { muted: true, loop: true, preload: 'none' }); if (!v.src) v.src = mediaUrl(m.file); b.append(v); v.play().catch(() => {}); };
        b.onmouseleave = () => { if (v) { v.pause(); v.remove(); } };
        b.append(el('span', 'tag', '▶'));
      }
      b.append(el('span', 'pname', baseName(m.file)));
      b.onclick = () => choose(m.file);
      g.append(b);
    }
    if (!lib.media.length) g.textContent = 'Thư viện đang trống. Kéo ảnh/video từ máy vào đây.';
  } catch { g.textContent = 'Không tải được thư viện.'; }
}
async function uploadFiles(files) {
  const ok = [...files].filter((f) => /^(image|video)\//.test(f.type) || isVideo(f.name) || /\.(jpe?g|png|webp|gif|bmp)$/i.test(f.name));
  if (!ok.length) { $('pickMsg').textContent = 'Chỉ nhận ảnh hoặc video.'; return; }
  let first = null;
  for (const f of ok) {
    $('pickMsg').textContent = `Đang tải lên ${f.name}…`;
    try {
      const r = await fetch('/api/upload?name=' + encodeURIComponent(f.name), { method: 'POST', body: f });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'HTTP ' + r.status);
      first = first || (await r.json()).file;
    } catch (e) { $('pickMsg').textContent = `Tải lên lỗi: ${f.name} — ${e instanceof TypeError ? APP_OFF : e.message}`; return; }
  }
  choose(first);
}
$('pickClose').onclick = () => $('picker').close();
$('pickFile').onchange = (e) => { uploadFiles(e.target.files); e.target.value = ''; };
$('picker').ondragover = (e) => { e.preventDefault(); $('picker').classList.add('over'); };
$('picker').ondragleave = (e) => { if (e.target === $('picker')) $('picker').classList.remove('over'); };
$('picker').ondrop = (e) => { e.preventDefault(); $('picker').classList.remove('over'); uploadFiles(e.dataTransfer.files); };

// ---- Nhạc nền ----
const audio = new Audio();
audio.onended = () => { $('musicPlay').textContent = '▶'; };
function stopAudio() { audio.pause(); $('musicPlay').textContent = '▶'; }
function renderMusic() {
  const cur = state.storyboard.music?.file || '';
  const files = state.music.map((m) => m.file);
  if (cur && !files.includes(cur)) files.push(cur);
  const sel = $('musicSel');
  if (sel.value !== cur) stopAudio(); // chỉ dừng nghe thử khi nhạc được chọn đổi (vd. xem bản cũ)
  sel.replaceChildren(...[['', 'Không có nhạc nền'], ...files.map((f) => [f, baseName(f)])].map(([v, t]) => { const o = el('option', '', t); o.value = v; return o; }));
  sel.value = cur;
  $('musicPlay').disabled = !cur;
}
$('musicSel').onchange = (e) => { stopAudio(); edit(() => { state.storyboard.music = { ...state.storyboard.music, file: e.target.value || null }; }); $('musicPlay').disabled = !e.target.value; };
$('musicPlay').onclick = () => {
  const f = $('musicSel').value;
  if (!f) return;
  if (!audio.paused) return stopAudio();
  const u = new URL(mediaUrl(f), location.href).href;
  if (audio.src !== u) audio.src = u;
  audio.play().then(() => { $('musicPlay').textContent = '⏸'; }).catch(() => {});
};

// ---- Xem phiên bản cũ (chỉ đọc) ----
async function pickVersion(n) {
  const live = state.live || state.storyboard;
  if (n === live.version) return backToLive();
  switching = true; // khoá sửa trong lúc lưu + tải bản cũ
  try {
    await flush();
    if (dirty) throw new Error('Chưa lưu được bản hiện tại, vui lòng thử lại sau ít giây.');
    const r = await fetch('/api/version/' + n);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const old = await r.json();
    state.live = live; state.storyboard = old; state.viewing = n;
    state.selectedId = shots()[0]?.id ?? null;
    hideToast(); render();
  } catch (e) { alert('Không mở được phiên bản này. (' + e.message + ')'); renderTop(); }
  finally { switching = false; }
}
function backToLive() {
  if (state.live) { state.storyboard = state.live; state.live = null; }
  state.viewing = null;
  if (!selected()) state.selectedId = shots()[0]?.id ?? null;
  render();
}
$('versionMenu').onchange = (e) => pickVersion(+e.target.value);
$('backLive').onclick = backToLive;

function labelled(text, control) { const l = el('label', '', text); l.append(control); return l; }

function setReview(s, st) {
  // Bấm lại nút đang bật → về "chờ".
  edit(() => { s.review = { ...s.review, state: s.review?.state === st ? 'pending' : st }; });
}

function renderPanelMeta() {
  const s = selected();
  if (!s || !$('dur')) return;
  const upd = (s.review?.changed || []).includes('narration');
  $('dur').textContent = 'Thời lượng: ' + (upd ? 'sẽ cập nhật' : `${(s.duration || 0).toFixed(1)} giây`);
  $('dur').className = 'duration' + (upd ? ' stale' : '');
  $('okBtn').classList.toggle('on', s.review?.state === 'approved');
  $('badBtn').classList.toggle('on', s.review?.state === 'needs_change');
}

function playFx() {
  const s = selected(), f = $('fx');
  if (!s || !f) return;
  const e = (state.storyboard.effects || []).find((x) => x.code === s.effect);
  f.className = 'fxPreview';
  f.replaceChildren(el('span', '', e ? e.name : 'Không hiệu ứng'));
  void f.offsetWidth; // chạy lại animation
  f.className = 'fxPreview fx-any fx-' + String(s.effect || '').replace(/[^a-z0-9-]/g, '');
}

// ---- Nút dưới cùng ----
$('generalNote').oninput = (e) => edit(() => { state.storyboard.feedback = { ...state.storyboard.feedback, generalNote: e.target.value }; });
$('approveAll').onclick = () => edit(() => shots().forEach((s) => { s.review = { ...s.review, state: 'approved' }; }));

async function finish(mode) {
  if (stopped) return alert(stopped);
  if (mode === 'submitted' && !shots().length && !confirm('Video không còn cảnh nào. Vẫn gửi cho Claude?')) return;
  for (const b of document.querySelectorAll('.bottom .btn')) b.disabled = true;
  clearTimeout(saveTimer); dirty = false;
  try {
    const r = await fetch('/api/finish', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode, rev: ++state.rev, storyboard: state.storyboard }) });
    if (r.status === 409) { const m = 'Storyboard đang mở ở tab khác — hãy dùng tab mới nhất'; stop(m); return alert(m); }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    $('doneMsg').textContent = mode === 'submitted' ? 'Đã gửi cho Claude. Bạn có thể đóng tab này.' : 'Đã lưu. Bạn có thể đóng tab này và làm tiếp sau.';
    $('done').hidden = false;
  } catch (e) {
    for (const b of document.querySelectorAll('.bottom .btn')) b.disabled = false;
    dirty = true;
    if (e instanceof TypeError) { stop(APP_OFF); alert(APP_OFF); } else alert('Chưa gửi được, vui lòng thử lại. (' + e.message + ')');
  }
}
$('send').onclick = () => finish('submitted');
$('saveLater').onclick = () => finish('reviewing');

// ---- Khởi động ----
(async function init() {
  try {
    const r = await fetch('/api/storyboard');
    const d = await r.json();
    Object.assign(state, { storyboard: d.storyboard, baseline: d.baseline, versions: d.versions });
    state.selectedId = shots()[0]?.id ?? null;
    render();
  } catch (e) {
    $('viewer').textContent = 'Không tải được storyboard. Hãy chạy lại app.';
    return;
  }
  // Thư viện có thể chậm (lần đầu tạo ảnh thu nhỏ video) — vẽ trang trước, danh sách nhạc cập nhật sau.
  try { state.music = (await (await fetch('/api/library')).json()).music || []; renderMusic(); } catch {}
})();
