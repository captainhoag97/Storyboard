// Server cục bộ cho app Storyboard: node server/server.js "<thư mục dự án>" [--no-open]
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');
const { pipeline } = require('stream/promises');
const { applyDiff, uniqueName, writeJsonAtomic, isInside, summarize } = require('./lib.js');

const PUBLIC = path.join(__dirname, '..', 'public');
const IDLE_MS = Number(process.env.STORYBOARD_IDLE_MS) || 600000;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.bmp': 'image/bmp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm',
  '.mkv': 'video/x-matroska', '.avi': 'video/x-msvideo',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.flac': 'audio/flac',
};
const VIDEO = ['.mp4', '.m4v', '.mov', '.webm', '.mkv', '.avi'];
const IMAGE = ['.png', '.bmp', '.jpg', '.jpeg', '.gif', '.webp'];
const AUDIO = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac'];

const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const validSb = (s) => !!s && typeof s === 'object' && Array.isArray(s.shots);

function send(res, code, obj, cb) {
  res.writeHead(code, { 'content-type': TYPES['.json'] });
  res.end(obj === undefined ? undefined : JSON.stringify(obj), cb);
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function serveFile(req, res, file) {
  let st;
  try { st = fs.statSync(file); } catch { return send(res, 404, { error: 'Không tìm thấy file' }); }
  if (!st.isFile()) return send(res, 404, { error: 'Không tìm thấy file' });
  const headers = { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'accept-ranges': 'bytes' };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  let start = 0, end = st.size - 1, code = 200;
  if (m && (m[1] || m[2])) {
    if (m[1]) { start = +m[1]; if (m[2]) end = Math.min(+m[2], end); } else start = Math.max(0, st.size - +m[2]);
    if (start > end) { res.writeHead(416, { 'content-range': `bytes */${st.size}` }); return res.end(); }
    code = 206;
    headers['content-range'] = `bytes ${start}-${end}/${st.size}`;
  }
  headers['content-length'] = end - start + 1;
  res.writeHead(code, headers);
  fs.createReadStream(file, code === 206 ? { start, end } : undefined).on('error', () => res.destroy()).pipe(res);
}

// Ảnh thu nhỏ video: tạo 1 lần vào <thư viện>/.thumbs/. ffmpeg lỗi/thiếu ⇒ null.
// ponytail: lấy khung ở giây 1, clip ngắn hơn 1s sẽ không có thumb; thêm fallback -ss 0 nếu cần.
function thumb(file) {
  const out = path.join(path.dirname(file), '.thumbs', path.basename(file) + '.jpg');
  if (fs.existsSync(out)) return Promise.resolve(out);
  try { fs.mkdirSync(path.dirname(out), { recursive: true }); } catch { return Promise.resolve(null); } // thư viện chỉ đọc
  const args = ['-y', '-loglevel', 'error', '-ss', '1', '-i', file, '-frames:v', '1', '-vf', 'scale=320:-1', out];
  return new Promise((resolve) => execFile('ffmpeg', args, { windowsHide: true }, (err) => {
    if (err) fs.rmSync(out, { force: true });
    resolve(!err && fs.existsSync(out) ? out : null);
  }));
}

// Chạy fn trên items, tối đa n việc song song (không mở hàng trăm ffmpeg cùng lúc).
async function mapLimit(items, n, fn) {
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
  }));
  return out;
}

function main() {
  const [dirArg, ...flags] = process.argv.slice(2);
  const fail = (msg) => { console.error(msg); process.exitCode = 2; };
  if (!dirArg) return fail('Cách dùng: node server/server.js "<thư mục dự án>" [--no-open]');

  const projectDir = path.resolve(dirArg);
  const sbFile = path.join(projectDir, 'storyboard.json');
  if (!fs.existsSync(sbFile)) return fail(`Không tìm thấy storyboard.json trong thư mục: ${projectDir}`);
  let initial;
  try {
    initial = readJson(sbFile);
    if (!validSb(initial)) throw new Error('thiếu mảng "shots"');
  } catch (e) {
    return fail(`storyboard.json không hợp lệ (${sbFile}): ${e.message}`);
  }

  // Mốc so sánh: storyboard.versions/v{version}.json — tạo nếu chưa có, không bao giờ sửa.
  const versionsDir = path.join(projectDir, 'storyboard.versions');
  const baseFile = path.join(versionsDir, `v${initial.version ?? 1}.json`);
  if (!fs.existsSync(baseFile)) {
    fs.mkdirSync(versionsDir, { recursive: true });
    fs.copyFileSync(sbFile, baseFile);
  }
  let baseline;
  try { baseline = readJson(baseFile); } catch (e) { return fail(`${baseFile} không hợp lệ: ${e.message}`); }

  const resolveIn = (p) => path.resolve(projectDir, p);
  const libDirs = (initial.libraryDirs || []).map(resolveIn);
  const musicDir = initial.musicDir ? resolveIn(initial.musicDir) : null;
  const roots = [projectDir, ...libDirs, musicDir].filter(Boolean);
  // Đường dẫn trả cho trang: tương đối (dấu /) nếu trong dự án, tuyệt đối nếu thư viện ngoài.
  const toRef = (abs) => (isInside(abs, [projectDir]) ? path.relative(projectDir, abs).split(path.sep).join('/') : abs);
  const listDir = (dir, exts) => {
    try { return fs.readdirSync(dir).filter((f) => exts.includes(path.extname(f).toLowerCase())).map((f) => path.join(dir, f)); } catch { return []; }
  };

  async function library() {
    const files = libDirs.flatMap((d) => listDir(d, [...VIDEO, ...IMAGE]));
    const media = await mapLimit(files, 4, async (f) => {
      const isVideo = VIDEO.includes(path.extname(f).toLowerCase());
      const t = isVideo ? await thumb(f) : f;
      return { file: toRef(f), type: isVideo ? 'video' : 'image', thumb: t && toRef(t) };
    });
    return { media, music: musicDir ? listDir(musicDir, AUDIO).map((f) => ({ file: toRef(f) })) : [] };
  }

  const listVersions = () => {
    try {
      return fs.readdirSync(versionsDir).map((f) => /^v(\d+)\.json$/.exec(f)).filter(Boolean).map((m) => +m[1]).sort((a, b) => a - b);
    } catch { return []; }
  };

  let lastRev = -Infinity, done = false, idleTimer;

  function finish(mode, sb) {
    const out = applyDiff(sb || readJson(sbFile), baseline);
    out.status = mode;
    out.feedback = { ...out.feedback, submittedAt: new Date().toISOString() };
    writeJsonAtomic(sbFile, out);
    done = true; // chỉ sau khi ghi được — ghi lỗi thì người dùng bấm lại được
    console.log(summarize(out));
    console.log(`STORYBOARD_DONE ${mode}`);
  }
  function shutdown() {
    clearTimeout(idleTimer);
    server.close();
    server.closeAllConnections();
  }
  function resetIdle() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      if (done) return;
      try {
        finish('reviewing');
      } catch (e) {
        console.error(`Không lưu được storyboard.json khi tự lưu (${sbFile}): ${e.message}`);
        process.exitCode = 2;
      }
      shutdown();
    }, IDLE_MS);
  }

  async function route(req, res) {
    const u = new URL(req.url, 'http://127.0.0.1');
    const p = u.pathname, m = req.method;
    const vm = /^\/api\/version\/(\d+)$/.exec(p);

    if (m === 'GET' && p === '/api/storyboard') {
      return send(res, 200, { storyboard: applyDiff(readJson(sbFile), baseline), baseline, versions: listVersions() });
    }
    if (m === 'PUT' && p === '/api/storyboard') {
      const body = await readJsonBody(req);
      if (typeof body.rev !== 'number' || !validSb(body.storyboard)) return send(res, 400, { error: 'Dữ liệu không hợp lệ' });
      if (done || body.rev <= lastRev) return send(res, 409, { error: 'Bản này cũ hơn bản đã lưu', rev: lastRev });
      lastRev = body.rev;
      const applied = applyDiff(body.storyboard, baseline);
      writeJsonAtomic(sbFile, applied);
      return send(res, 200, { ok: true, storyboard: applied });
    }
    if (m === 'GET' && vm) {
      const f = path.join(versionsDir, `v${vm[1]}.json`);
      return fs.existsSync(f) ? serveFile(req, res, f) : send(res, 404, { error: 'Không có phiên bản này' });
    }
    if (m === 'GET' && p === '/api/library') return send(res, 200, await library());
    if (m === 'GET' && p === '/media') {
      const f = resolveIn(u.searchParams.get('path') || '');
      return isInside(f, roots) ? serveFile(req, res, f) : send(res, 403, { error: 'Không được phép đọc file ngoài dự án/thư viện' });
    }
    if (m === 'POST' && p === '/api/upload') {
      const name = path.basename(u.searchParams.get('name') || '');
      if (!name || name === '.' || name === '..' || /[<>:"|?*\x00-\x1f]/.test(name)) return send(res, 400, { error: 'Tên file không hợp lệ' });
      if (![...VIDEO, ...IMAGE].includes(path.extname(name).toLowerCase())) return send(res, 400, { error: 'Chỉ nhận ảnh (jpg, png, webp, gif, bmp) hoặc video (mp4, mov, webm, mkv, avi)' });
      if (!libDirs.length) return send(res, 400, { error: 'storyboard.json chưa có libraryDirs' });
      fs.mkdirSync(libDirs[0], { recursive: true });
      const f = path.join(libDirs[0], uniqueName(libDirs[0], name));
      try {
        await pipeline(req, fs.createWriteStream(f, { flags: 'wx' })); // 'wx': không bao giờ ghi đè
      } catch (e) {
        if (e.code !== 'EEXIST') fs.rmSync(f, { force: true });
        throw e;
      }
      return send(res, 200, { file: toRef(f) });
    }
    if (m === 'POST' && p === '/api/heartbeat') return send(res, 204);
    if (m === 'POST' && p === '/api/finish') {
      const body = await readJsonBody(req);
      if (!['submitted', 'reviewing'].includes(body.mode) || (body.storyboard && !validSb(body.storyboard))) {
        return send(res, 400, { error: 'Dữ liệu không hợp lệ' });
      }
      if (done) return send(res, 409, { error: 'Đã kết thúc' });
      // Tab cũ (đã có tab khác lưu bản mới hơn) không được gửi đè.
      if (typeof body.rev === 'number' && body.rev <= lastRev) return send(res, 409, { error: 'Bản này cũ hơn bản đã lưu', rev: lastRev });
      finish(body.mode, body.storyboard);
      return send(res, 200, { ok: true }, shutdown);
    }
    if (m === 'GET') {
      const f = path.join(PUBLIC, p === '/' ? 'index.html' : decodeURIComponent(p));
      if (!isInside(f, [PUBLIC])) return send(res, 403, { error: 'Không được phép' });
      if (p === '/' && !fs.existsSync(f)) {
        res.writeHead(200, { 'content-type': TYPES['.html'] });
        return res.end('<!doctype html><meta charset="utf-8"><title>Storyboard</title><p>Chưa có giao diện (thư mục public/ trống).</p>');
      }
      return serveFile(req, res, f);
    }
    send(res, 404, { error: 'Không có đường dẫn này' });
  }

  const server = http.createServer((req, res) => {
    // Chặn trang web khác (Origin lạ) và DNS rebinding (Host lạ): chỉ nhận đúng 127.0.0.1:<cổng>.
    const origin = `127.0.0.1:${server.address().port}`;
    if (req.headers.host !== origin || (req.headers.origin && req.headers.origin !== `http://${origin}`)) {
      return send(res, 403, { error: 'Không được phép' });
    }
    resetIdle();
    route(req, res).catch((e) => {
      if (!res.headersSent) send(res, e instanceof SyntaxError ? 400 : 500, { error: e.message });
      else res.destroy();
    });
  });
  server.listen(0, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${server.address().port}/`;
    console.log(`STORYBOARD_URL ${url}`);
    resetIdle();
    if (!flags.includes('--no-open')) {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
    }
  });
}

main();
