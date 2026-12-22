// Logic thuần cho server: so sánh thay đổi, đặt tên file, ghi an toàn, kiểm tra đường dẫn.
const fs = require('fs');
const path = require('path');

const mediaFiles = (shot) => JSON.stringify((shot.media || []).map((m) => m.file));

// So current với mốc (bản Claude ghi). Thứ tự chỉ so trên các cảnh còn ở cả hai bên.
function diffShots(baseline, current) {
  const baseById = new Map(baseline.shots.map((s) => [s.id, s]));
  const curIds = new Set(current.shots.map((s) => s.id));
  const baseOrder = baseline.shots.map((s) => s.id).filter((id) => curIds.has(id));
  const curOrder = current.shots.map((s) => s.id).filter((id) => baseById.has(id));

  const changed = {};
  for (const s of current.shots) {
    const b = baseById.get(s.id) || {};
    const c = [];
    if (s.narration !== b.narration) c.push('narration');
    if (mediaFiles(s) !== mediaFiles(b)) c.push('media');
    if (s.effect !== b.effect) c.push('effect');
    if (baseById.has(s.id) && curOrder.indexOf(s.id) !== baseOrder.indexOf(s.id)) c.push('order');
    changed[s.id] = c;
  }
  const deleted = baseline.shots.map((s) => s.id).filter((id) => !curIds.has(id));
  return { changed, deleted };
}

function applyDiff(current, baseline) {
  const { changed, deleted } = diffShots(baseline, current);
  const out = structuredClone(current);
  for (const s of out.shots) s.review = { ...s.review, changed: changed[s.id] };
  out.deletedShots = deleted;
  return out;
}

function uniqueName(dir, fileName) {
  const ext = path.extname(fileName);
  const stem = fileName.slice(0, fileName.length - ext.length);
  let name = fileName;
  for (let n = 2; fs.existsSync(path.join(dir, name)); n++) name = `${stem}-${n}${ext}`;
  return name;
}

function writeJsonAtomic(file, obj) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2));
  // Windows: rename có thể lỗi EPERM/EBUSY khi chương trình khác đang đọc file → thử lại vài lần.
  for (let i = 0; ; i++) {
    try {
      return fs.renameSync(tmp, file);
    } catch (e) {
      if (i >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) {
        fs.rmSync(tmp, { force: true });
        throw e;
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
}

function isInside(child, parents) {
  const abs = path.resolve(child);
  return parents.some((p) => {
    const rel = path.relative(path.resolve(p), abs);
    return rel !== '' && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
  });
}

const LABELS = { narration: 'đổi lời', media: 'đổi ảnh/video', effect: 'đổi hiệu ứng', order: 'đổi thứ tự' };

function summarize(sb) {
  const parts = [];
  for (const s of sb.shots) {
    const c = (s.review && s.review.changed) || [];
    if (c.length) parts.push(`Cảnh ${s.id}: ${c.map((k) => LABELS[k] || k).join(', ')}`);
  }
  if (sb.deletedShots && sb.deletedShots.length) parts.push(`Xoá: ${sb.deletedShots.join(', ')}`);
  const noted = sb.shots.filter((s) => s.review && s.review.note).map((s) => s.id);
  if (noted.length) parts.push(`Có ghi chú: ${noted.join(', ')}`);
  if (sb.feedback && sb.feedback.generalNote) parts.push('Có ghi chú chung');
  const count = (state) => sb.shots.filter((s) => s.review && s.review.state === state).length;
  parts.push(`Cần sửa: ${count('needs_change')}`, `Đã duyệt: ${count('approved')}/${sb.shots.length}`);
  return parts.join(' | ');
}

module.exports = { diffShots, applyDiff, uniqueName, writeJsonAtomic, isInside, summarize };
