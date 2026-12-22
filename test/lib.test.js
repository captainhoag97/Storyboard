const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const tmpDirs = [];
const mkTmp = (prefix) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix)); tmpDirs.push(d); return d; };
test.after(() => tmpDirs.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const { diffShots, applyDiff, uniqueName, writeJsonAtomic, isInside, summarize } = require('../server/lib.js');

const shot = (id, extra = {}) => ({
  id, narration: 'lời ' + id, media: [{ file: 'thu-vien/' + id + '.mp4', role: 'broll' }], effect: 'mo-dan',
  review: { state: 'pending', note: '', changed: [] }, ...extra,
});
const sb = (shots) => ({ version: 1, shots, deletedShots: [] });

test('diffShots: đổi thứ tự, đổi lời, xoá cảnh', () => {
  const base = sb([shot('s1'), shot('s2'), shot('s3')]);
  const cur = sb([shot('s2', { narration: 'lời mới' }), shot('s1')]);
  const d = diffShots(base, cur);
  assert.deepStrictEqual(d.changed.s2.sort(), ['narration', 'order']);
  assert.deepStrictEqual(d.changed.s1, ['order']);
  assert.deepStrictEqual(d.deleted, ['s3']);
});

test('diffShots: không đổi gì', () => {
  const base = sb([shot('s1'), shot('s2')]);
  const d = diffShots(base, structuredClone(base));
  assert.deepStrictEqual(d.changed, { s1: [], s2: [] });
  assert.deepStrictEqual(d.deleted, []);
});

test('diffShots: đổi ảnh/video (so mảng file, bỏ qua role) và hiệu ứng', () => {
  const base = sb([shot('s1'), shot('s2')]);
  const cur = structuredClone(base);
  cur.shots[0].media[0].role = 'main';
  cur.shots[1].media.push({ file: 'thu-vien/x.jpg' });
  cur.shots[1].effect = 'phong-to';
  const d = diffShots(base, cur);
  assert.deepStrictEqual(d.changed.s1, []);
  assert.deepStrictEqual(d.changed.s2, ['media', 'effect']);
});

test('applyDiff: ghi review.changed và deletedShots, không sửa input', () => {
  const base = sb([shot('s1'), shot('s2'), shot('s3')]);
  const cur = sb([shot('s2', { narration: 'lời mới', review: { state: 'approved', note: 'ok' } }), shot('s1')]);
  const out = applyDiff(cur, base);
  assert.deepStrictEqual(out.shots[0].review, { state: 'approved', note: 'ok', changed: ['narration', 'order'] });
  assert.deepStrictEqual(out.shots[1].review.changed, ['order']);
  assert.deepStrictEqual(out.deletedShots, ['s3']);
  assert.strictEqual(cur.shots[0].review.changed, undefined);
});

test('uniqueName: trùng tên có dấu tiếng Việt', () => {
  const dir = mkTmp('sb-');
  assert.strictEqual(uniqueName(dir, 'Cảnh 1.mp4'), 'Cảnh 1.mp4');
  fs.writeFileSync(path.join(dir, 'Cảnh 1.mp4'), '');
  assert.strictEqual(uniqueName(dir, 'Cảnh 1.mp4'), 'Cảnh 1-2.mp4');
  fs.writeFileSync(path.join(dir, 'Cảnh 1-2.mp4'), '');
  assert.strictEqual(uniqueName(dir, 'Cảnh 1.mp4'), 'Cảnh 1-3.mp4');
});

test('isInside', () => {
  assert.strictEqual(isInside('D:\\Làm AI\\v\\a.mp4', ['D:\\Làm AI\\v']), true);
  assert.strictEqual(isInside('D:\\Làm AI\\v\\..\\x', ['D:\\Làm AI\\v']), false);
  assert.strictEqual(isInside('C:\\v\\a', ['D:\\Làm AI\\v']), false);
  assert.strictEqual(isInside('D:\\Làm AI\\v2\\a', ['D:\\Làm AI\\v']), false);
  assert.strictEqual(isInside('D:\\nhac\\a.mp3', ['D:\\Làm AI\\v', 'D:\\nhac']), true);
});

test('writeJsonAtomic: ghi đúng, không còn file .tmp', () => {
  const dir = mkTmp('sb ảnh-');
  const file = path.join(dir, 'storyboard.json');
  const obj = { title: 'Video thử', shots: [shot('s1')] };
  writeJsonAtomic(file, { old: true });
  writeJsonAtomic(file, obj);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(file, 'utf8')), obj);
  assert.strictEqual(fs.existsSync(file + '.tmp'), false);
});

test('summarize: tóm tắt tiếng Việt', () => {
  const s = sb([
    shot('s03', { review: { state: 'needs_change', changed: ['narration', 'media'] } }),
    shot('s04', { review: { state: 'needs_change', changed: [] } }),
    shot('s05', { review: { state: 'approved', changed: [] } }),
  ]);
  s.deletedShots = ['s07'];
  assert.strictEqual(summarize(s), 'Cảnh s03: đổi lời, đổi ảnh/video | Xoá: s07 | Cần sửa: 2 | Đã duyệt: 1/3');
  assert.strictEqual(summarize(sb([shot('s1')])), 'Cần sửa: 0 | Đã duyệt: 0/1');
  // Ghi chú (cảnh hoặc chung) phải hiện trong tóm tắt, kể cả khi mọi cảnh đã duyệt.
  const n = sb([shot('s1', { review: { state: 'approved', note: 'chữ to hơn', changed: [] } })]);
  n.feedback = { generalNote: 'nhạc nhỏ lại' };
  assert.strictEqual(summarize(n), 'Có ghi chú: s1 | Có ghi chú chung | Cần sửa: 0 | Đã duyệt: 1/1');
});

test('writeJsonAtomic: thử lại khi rename bị khoá (EPERM), xoá .tmp nếu thất bại hẳn', (t) => {
  const dir = mkTmp('sb khoá-');
  const file = path.join(dir, 'storyboard.json');
  const real = fs.renameSync;
  let fails = 2;
  t.mock.method(fs, 'renameSync', (a, b) => {
    if (fails-- > 0) throw Object.assign(new Error('locked'), { code: 'EPERM' });
    return real(a, b);
  });
  writeJsonAtomic(file, { ok: 1 });
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { ok: 1 });

  fails = Infinity;
  assert.throws(() => writeJsonAtomic(file, { ok: 2 }), { code: 'EPERM' });
  assert.strictEqual(fs.existsSync(file + '.tmp'), false);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { ok: 1 });
});
