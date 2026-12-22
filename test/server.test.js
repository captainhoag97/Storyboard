const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const SERVER = path.join(__dirname, '..', 'server', 'server.js');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-srv-'));
const procs = [];
test.after(() => {
  for (const p of procs) if (p.exitCode === null) p.kill();
  fs.rmSync(root, { recursive: true, force: true });
});

const storyboard = () => ({
  version: 1, title: 'Video thử', status: 'draft',
  libraryDirs: ['thư viện'], musicDir: 'nhạc',
  shots: [
    { id: 's1', narration: 'Xin chào', media: [], effect: 'mo-dan', review: { state: 'pending', note: '' } },
    { id: 's2', narration: 'Tạm biệt', media: [], effect: 'mo-dan', review: { state: 'pending', note: '' } },
  ],
  deletedShots: [],
});

let n = 0;
function project(content = JSON.stringify(storyboard())) {
  const dir = path.join(root, String(n++), 'Dự án thử');
  fs.mkdirSync(path.join(dir, 'thư viện'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'nhạc'));
  fs.writeFileSync(path.join(dir, 'storyboard.json'), content);
  return dir;
}

// Chạy server; resolve khi có URL hoặc khi tiến trình thoát.
function start(dir, env = {}) {
  const proc = spawn(process.execPath, [SERVER, dir, '--no-open'], { env: { ...process.env, ...env } });
  procs.push(proc);
  let stdout = '', stderr = '';
  proc.stdout.setEncoding('utf8').on('data', (d) => (stdout += d));
  proc.stderr.setEncoding('utf8').on('data', (d) => (stderr += d));
  const exited = new Promise((r) => proc.on('close', (code) => r({ code, stdout, stderr })));
  const ready = new Promise((resolve) => {
    proc.stdout.on('data', () => {
      const m = stdout.match(/^STORYBOARD_URL (http:\/\/127\.0\.0\.1:\d+\/)\r?\n/);
      if (m) resolve(m[1]);
    });
    exited.then(() => resolve(null));
  });
  return { proc, ready, exited };
}

const json = (body) => ({ headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const readSb = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'storyboard.json'), 'utf8'));

test('GET storyboard: trả nội dung, tạo mốc v1.json', async () => {
  const dir = project();
  const s = start(dir);
  const url = await s.ready;
  const r = await (await fetch(url + 'api/storyboard')).json();
  const applied = storyboard();
  applied.shots.forEach((x) => { x.review.changed = []; });
  assert.deepStrictEqual(r.storyboard, applied); // GET đã áp dụng so sánh với mốc
  assert.deepStrictEqual(r.baseline, storyboard());
  assert.deepStrictEqual(r.versions, [1]);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'storyboard.versions', 'v1.json'), 'utf8')), storyboard());
  const v = await fetch(url + 'api/version/1');
  assert.deepStrictEqual(await v.json(), storyboard());
  assert.strictEqual((await fetch(url + 'api/version/9')).status, 404);
  const home = await fetch(url);
  assert.strictEqual(home.status, 200);
  assert.match(home.headers.get('content-type'), /text\/html/);
  s.proc.kill();
});

test('PUT: rev cũ hơn ⇒ 409, file giữ bản mới nhất; applyDiff được chạy', async () => {
  const dir = project();
  const s = start(dir);
  const url = await s.ready;
  const v2 = storyboard();
  v2.shots.reverse();
  v2.shots[0].narration = 'Lời rev 2';
  const r2 = await fetch(url + 'api/storyboard', { method: 'PUT', ...json({ rev: 2, storyboard: v2 }) });
  assert.strictEqual(r2.status, 200);
  const body2 = await r2.json(); // PUT trả bản đã áp dụng so sánh để trang cập nhật "Ảnh cũ"
  assert.deepStrictEqual(body2.storyboard.shots[0].review.changed.sort(), ['narration', 'order']);
  const g = await (await fetch(url + 'api/storyboard')).json();
  assert.deepStrictEqual(g.storyboard.shots[0].review.changed.sort(), ['narration', 'order']);
  const r1 = await fetch(url + 'api/storyboard', { method: 'PUT', ...json({ rev: 1, storyboard: storyboard() }) });
  assert.strictEqual(r1.status, 409);
  assert.strictEqual((await r1.json()).rev, 2); // trang cũ biết có tab khác mới hơn
  const disk = readSb(dir);
  assert.strictEqual(disk.shots[0].narration, 'Lời rev 2');
  assert.deepStrictEqual(disk.shots[0].review.changed.sort(), ['narration', 'order']);
  assert.strictEqual((await fetch(url + 'api/storyboard', { method: 'PUT', body: '{hỏng' })).status, 400);
  assert.deepStrictEqual(readSb(dir), disk);
  s.proc.kill();
});

test('/media: file thư viện có dấu ⇒ 200, Range ⇒ 206, ngoài dự án ⇒ 403', async () => {
  const dir = project();
  const bytes = Buffer.from('0123456789abcdefghij');
  fs.writeFileSync(path.join(dir, 'thư viện', 'Cảnh đẹp.mp4'), bytes);
  const s = start(dir);
  const url = await s.ready;
  const q = (p) => url + 'media?path=' + encodeURIComponent(p);
  const full = await fetch(q('thư viện/Cảnh đẹp.mp4'));
  assert.strictEqual(full.status, 200);
  assert.strictEqual(full.headers.get('content-type'), 'video/mp4');
  assert.deepStrictEqual(Buffer.from(await full.arrayBuffer()), bytes);
  const part = await fetch(q(path.join(dir, 'thư viện', 'Cảnh đẹp.mp4')), { headers: { Range: 'bytes=0-9' } });
  assert.strictEqual(part.status, 206);
  assert.strictEqual(part.headers.get('content-range'), 'bytes 0-9/20');
  assert.deepStrictEqual(Buffer.from(await part.arrayBuffer()), bytes.subarray(0, 10));
  const tail = await fetch(q('thư viện/Cảnh đẹp.mp4'), { headers: { Range: 'bytes=15-' } });
  assert.strictEqual(tail.status, 206);
  assert.strictEqual(await tail.text(), 'fghij');
  assert.strictEqual((await fetch(q('..\\..\\x'))).status, 403);
  assert.strictEqual((await fetch(q('..\\..\\Windows\\win.ini'))).status, 403);
  assert.strictEqual((await fetch(q('C:\\Windows\\win.ini'))).status, 403);
  assert.strictEqual((await fetch(q('thư viện/không có.mp4'))).status, 404);
  s.proc.kill();
});

test('upload a.png hai lần ⇒ a.png, a-2.png; tên có thư mục bị cắt; library liệt kê', async () => {
  const dir = project();
  fs.writeFileSync(path.join(dir, 'thư viện', 'hỏng.mp4'), 'không phải video');
  fs.writeFileSync(path.join(dir, 'thư viện', '.thumbs'), ''); // không tạo được thư mục .thumbs (như thư viện chỉ đọc) ⇒ thumb null, không 500
  fs.writeFileSync(path.join(dir, 'nhạc', 'Nhạc vui.mp3'), 'mp3');
  const s = start(dir);
  const url = await s.ready;
  const up = (name) => fetch(url + 'api/upload?name=' + encodeURIComponent(name), { method: 'POST', body: Buffer.from('PNG') });
  assert.deepStrictEqual(await (await up('a.png')).json(), { file: 'thư viện/a.png' });
  assert.deepStrictEqual(await (await up('a.png')).json(), { file: 'thư viện/a-2.png' });
  assert.deepStrictEqual(await (await up('..\\..\\b.png')).json(), { file: 'thư viện/b.png' });
  assert.strictEqual(fs.readFileSync(path.join(dir, 'thư viện', 'a-2.png'), 'utf8'), 'PNG');
  assert.strictEqual(fs.existsSync(path.join(dir, '..', 'b.png')), false);
  // Chỉ nhận định dạng mà thư viện liệt kê được (trước đây .bmp/.txt tải lên được nhưng không hiện trong thư viện).
  const txt = await up('ghi chú.txt');
  assert.strictEqual(txt.status, 400);
  assert.match((await txt.json()).error, /Chỉ nhận ảnh/);
  assert.strictEqual(fs.existsSync(path.join(dir, 'thư viện', 'ghi chú.txt')), false);
  assert.deepStrictEqual(await (await up('ảnh.BMP')).json(), { file: 'thư viện/ảnh.BMP' });

  const lib = await (await fetch(url + 'api/library')).json();
  const byFile = Object.fromEntries(lib.media.map((m) => [m.file, m]));
  assert.deepStrictEqual(byFile['thư viện/a.png'], { file: 'thư viện/a.png', type: 'image', thumb: 'thư viện/a.png' });
  assert.strictEqual(byFile['thư viện/ảnh.BMP'].type, 'image');
  assert.strictEqual(byFile['thư viện/hỏng.mp4'].type, 'video');
  assert.strictEqual(byFile['thư viện/hỏng.mp4'].thumb, null); // ffmpeg không đọc được ⇒ null, không sập
  assert.deepStrictEqual(lib.music, [{ file: 'nhạc/Nhạc vui.mp3' }]);
  s.proc.kill();
});

test('finish submitted ⇒ thoát 0, in tóm tắt + STORYBOARD_DONE submitted', async () => {
  const dir = project();
  const s = start(dir);
  const url = await s.ready;
  const edited = storyboard();
  edited.shots.pop();
  edited.shots[0].review.state = 'approved';
  const r = await fetch(url + 'api/finish', { method: 'POST', ...json({ mode: 'submitted', storyboard: edited }) });
  assert.strictEqual(r.status, 200);
  const { code, stdout } = await s.exited;
  assert.strictEqual(code, 0);
  assert.match(stdout, /Xoá: s2 \| Cần sửa: 0 \| Đã duyệt: 1\/1\r?\nSTORYBOARD_DONE submitted\r?\n$/);
  const disk = readSb(dir);
  assert.strictEqual(disk.status, 'submitted');
  assert.deepStrictEqual(disk.deletedShots, ['s2']);
  assert.ok(!Number.isNaN(Date.parse(disk.feedback.submittedAt)));
});

test('finish từ tab cũ (rev nhỏ hơn bản đã lưu) ⇒ 409, không ghi đè; tab mới gửi được', async () => {
  const dir = project();
  const s = start(dir);
  const url = await s.ready;
  const newer = storyboard();
  newer.feedback = { generalNote: 'từ tab mới' };
  assert.strictEqual((await fetch(url + 'api/storyboard', { method: 'PUT', ...json({ rev: 10, storyboard: newer }) })).status, 200);
  const old = await fetch(url + 'api/finish', { method: 'POST', ...json({ mode: 'submitted', rev: 5, storyboard: storyboard() }) });
  assert.strictEqual(old.status, 409);
  assert.strictEqual(readSb(dir).feedback.generalNote, 'từ tab mới');
  const ok = await fetch(url + 'api/finish', { method: 'POST', ...json({ mode: 'submitted', rev: 11, storyboard: newer }) });
  assert.strictEqual(ok.status, 200);
  const { code, stdout } = await s.exited;
  assert.strictEqual(code, 0);
  assert.match(stdout, /Có ghi chú chung/);
  assert.strictEqual(readSb(dir).feedback.generalNote, 'từ tab mới');
});

test('không heartbeat ⇒ tự thoát với STORYBOARD_DONE reviewing', async () => {
  const dir = project();
  const s = start(dir, { STORYBOARD_IDLE_MS: '500' });
  await s.ready;
  const { code, stdout } = await s.exited;
  assert.strictEqual(code, 0);
  assert.match(stdout, /STORYBOARD_DONE reviewing\r?\n$/);
  assert.strictEqual(readSb(dir).status, 'reviewing');
});

test('storyboard.json hỏng ⇒ thoát 2, lỗi tiếng Việt', async () => {
  const s = start(project('{hỏng'));
  const { code, stdout, stderr } = await s.exited;
  assert.strictEqual(code, 2);
  assert.match(stderr, /storyboard\.json không hợp lệ/);
  assert.strictEqual(stdout, '');
});

test('thiếu storyboard.json ⇒ thoát 2', async () => {
  const dir = project();
  fs.unlinkSync(path.join(dir, 'storyboard.json'));
  const { code, stderr } = await start(dir).exited;
  assert.strictEqual(code, 2);
  assert.match(stderr, /storyboard\.json/);
});

// storyboard.json chỉ đọc ⇒ rename đè lên nó lỗi EPERM trên Windows ⇒ ghi thất bại.
test('finish ghi lỗi ⇒ 500, server vẫn chạy, bấm lại được', async () => {
  const dir = project();
  const file = path.join(dir, 'storyboard.json');
  const s = start(dir);
  const url = await s.ready;
  fs.chmodSync(file, 0o444);
  const bad = await fetch(url + 'api/finish', { method: 'POST', ...json({ mode: 'submitted', storyboard: storyboard() }) });
  assert.strictEqual(bad.status, 500);
  fs.chmodSync(file, 0o666);
  const ok = await fetch(url + 'api/finish', { method: 'POST', ...json({ mode: 'submitted', storyboard: storyboard() }) });
  assert.strictEqual(ok.status, 200);
  const { code, stdout } = await s.exited;
  assert.strictEqual(code, 0);
  assert.match(stdout, /STORYBOARD_DONE submitted\r?\n$/);
  assert.strictEqual(readSb(dir).status, 'submitted');
});

test('tự lưu khi idle ghi lỗi ⇒ thoát 2, lỗi tiếng Việt, không có DONE', async () => {
  const dir = project();
  const file = path.join(dir, 'storyboard.json');
  const s = start(dir, { STORYBOARD_IDLE_MS: '300' });
  await s.ready;
  fs.chmodSync(file, 0o444);
  const { code, stdout, stderr } = await s.exited;
  fs.chmodSync(file, 0o666);
  assert.strictEqual(code, 2);
  assert.match(stderr, /Không lưu được storyboard\.json/);
  assert.doesNotMatch(stdout, /STORYBOARD_DONE/);
});

// http.request để tự đặt Host/Origin (giả trang web lạ hoặc DNS rebinding).
function raw(url, method, headers, body) {
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method, headers }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    req.on('error', reject);
    req.end(body);
  });
}

test('Host lạ ⇒ 403; Origin lạ gọi finish ⇒ 403, file không đổi; cùng origin vẫn chạy', async () => {
  const dir = project();
  const s = start(dir);
  const url = await s.ready;
  const before = fs.readFileSync(path.join(dir, 'storyboard.json'), 'utf8');
  assert.strictEqual(await raw(url + 'api/storyboard', 'GET', { host: 'evil.example:80' }), 403);
  assert.strictEqual(await raw(url + 'media?path=storyboard.json', 'GET', { host: 'localhost' }), 403);
  const evil = JSON.stringify({ mode: 'submitted', storyboard: { shots: [{ id: 'x', review: { note: 'chạy lệnh' } }] } });
  assert.strictEqual(await raw(url + 'api/finish', 'POST', { origin: 'https://evil.example', 'content-type': 'text/plain' }, evil), 403);
  assert.strictEqual(fs.readFileSync(path.join(dir, 'storyboard.json'), 'utf8'), before);
  assert.strictEqual(await raw(url + 'api/storyboard', 'GET', { origin: url.slice(0, -1) }), 200);
  assert.strictEqual((await fetch(url + 'api/storyboard')).status, 200);
  assert.strictEqual(s.proc.exitCode, null);
  s.proc.kill();
});
