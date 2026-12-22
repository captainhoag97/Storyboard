// Storyboard — giao diện duyệt/sửa cảnh. Không framework. Task 4 mở rộng file này.
const state = { storyboard: null, baseline: null, versions: [], rev: Date.now(), selectedId: null };
// rev bắt đầu từ Date.now() để tải lại trang vẫn lớn hơn rev cũ mà server đã nhận.

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const mediaUrl = (p) => '/media?path=' + encodeURIComponent(p);
const shots = () => state.storyboard.shots;
const selected = () => shots().find((s) => s.id === state.selectedId);
const FRAMES = [['start', 'Đầu'], ['mid', 'Giữa'], ['end', 'Cuối']];

// ---- So với mốc (giống server/lib.js; server vẫn là nơi ghi chính thức khi lưu) ----
const mediaKey = (s) => JSON.stringify((s.media || []).map((m) => m.file));
function computeChanged() {
  const base = new Map(state.baseline.shots.map((s) => [s.id, s]));
  const curIds = new Set(shots().map((s) => s.id));
  const baseOrder = state.baseline.shots.map((s) => s.id).filter((id) => curIds.has(id));
  const curOrder = shots().map((s) => s.id).filter((id) => base.has(id));
  for (const s of shots()) {
    const b = base.get(s.id) || {};
    const c = [];
    if (s.narration !== b.narration) c.push('narration');
    if (mediaKey(s) !== mediaKey(b)) c.push('media');
    if (s.effect !== b.effect) c.push('effect');
    if (base.has(s.id) && curOrder.indexOf(s.id) !== baseOrder.indexOf(s.id)) c.push('order');
    s.review = { ...s.review, changed: c };
  }
}
const isStale = (s) => ['narration', 'media', 'effect'].some((k) => (s.review?.changed || []).includes(k));

// ---- Lưu ----
let saveTimer, dirty = false;
function setSaveState(t) { $('saveState').textContent = t; }
function save() {
  dirty = true;
  setSaveState('Đang lưu…');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 800);
}
async function put(keepalive) {
  state.rev++;
  const r = await fetch('/api/storyboard', {
    method: 'PUT', headers: { 'content-type': 'application/json' }, keepalive,
    body: JSON.stringify({ rev: state.rev, storyboard: state.storyboard }),
  });
  if (!r.ok && r.status !== 409) throw new Error('HTTP ' + r.status); // 409 = bản cũ hơn, bỏ qua
}
async function flush() {
  clearTimeout(saveTimer);
  if (!dirty) return;
  dirty = false;
  try { await put(false); setSaveState('Đã lưu'); } catch { dirty = true; setSaveState('Lưu lỗi — đang thử lại'); saveTimer = setTimeout(flush, 3000); }
}
addEventListener('pagehide', () => { if (dirty) put(true).catch(() => {}); });
setInterval(() => fetch('/api/heartbeat', { method: 'POST' }).catch(() => {}), 10000);

// Mỗi chỉnh sửa gọi hàm này: tính lại thay đổi, vẽ lại phần nhẹ (không đụng ô đang gõ), rồi lưu.
function edit(fn) {
  fn();
  computeChanged();
  renderTop(); renderViewer(); renderStrip(); renderPanelMeta();
  save();
}

// ---- Vẽ ----
function render() { renderTop(); renderViewer(); renderStrip(); renderPanel(); $('generalNote').value = state.storyboard.feedback?.generalNote || ''; }

function renderTop() {
  const sb = state.storyboard;
  $('title').textContent = sb.title || 'Storyboard';
  const total = shots().reduce((a, s) => a + (s.duration || 0), 0);
  const upd = shots().some((s) => (s.review?.changed || []).includes('narration'));
  $('total').textContent = `Tổng thời lượng: ${total.toFixed(1)} giây${upd ? ' (sẽ cập nhật)' : ''}`;
  const cur = sb.version ?? 1;
  const vs = state.versions.length ? state.versions : [cur];
  $('versionMenu').replaceChildren(...vs.map((v) => { const o = el('option', '', `Storyboard v${v}`); o.value = v; o.selected = v === cur; return o; }));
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

function renderStrip() {
  const strip = $('strip'); strip.replaceChildren();
  shots().forEach((s, i) => {
    const t = el('div', `thumb ${s.review?.state || 'pending'}${s.id === state.selectedId ? ' selected' : ''}${isStale(s) ? ' stale' : ''}`);
    t.title = s.title || '';
    const path = s.frames?.mid;
    if (path) { const img = el('img'); img.src = mediaUrl(path); img.alt = s.title || ''; t.append(img); }
    t.append(el('span', 'num', String(i + 1)));
    t.onclick = () => { state.selectedId = s.id; render(); };
    strip.append(t);
  });
}

// Bảng bên phải: dựng lại khi đổi cảnh. Phần "meta" (thời lượng, nút duyệt) cập nhật riêng để không mất con trỏ.
function renderPanel() {
  const p = $('panel'); p.replaceChildren();
  const s = selected();
  if (!s) return;
  const n = shots().indexOf(s) + 1;
  p.append(el('h2', '', `Cảnh ${n}${s.title ? ' — ' + s.title : ''}`));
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
  f.className = 'fxPreview fx-' + s.effect;
}

// ---- Nút dưới cùng ----
$('generalNote').oninput = (e) => edit(() => { state.storyboard.feedback = { ...state.storyboard.feedback, generalNote: e.target.value }; });
$('approveAll').onclick = () => edit(() => shots().forEach((s) => { s.review = { ...s.review, state: 'approved' }; }));

async function finish(mode) {
  for (const b of document.querySelectorAll('.bottom .btn')) b.disabled = true;
  clearTimeout(saveTimer); dirty = false;
  try {
    const r = await fetch('/api/finish', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode, storyboard: state.storyboard }) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    $('doneMsg').textContent = mode === 'submitted' ? 'Đã gửi cho Claude. Bạn có thể đóng tab này.' : 'Đã lưu. Bạn có thể đóng tab này và làm tiếp sau.';
    $('done').hidden = false;
  } catch (e) {
    for (const b of document.querySelectorAll('.bottom .btn')) b.disabled = false;
    dirty = true; alert('Chưa gửi được, vui lòng thử lại. (' + e.message + ')');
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
    computeChanged();
    render();
  } catch (e) {
    $('viewer').textContent = 'Không tải được storyboard. Hãy chạy lại app.';
  }
})();
