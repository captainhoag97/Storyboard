# Storyboard — Kế hoạch xây dựng

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** App cục bộ tiếng Việt để duyệt/sửa `storyboard.json` trước khi Claude Code render video HyperFrames.

**Architecture:** Một server Node stdlib (`server/`) phục vụ một trang HTML thuần (`public/`) và đọc/ghi thư mục dự án video
truyền qua tham số dòng lệnh. Logic thuần (so sánh thay đổi, đặt tên file, ghi an toàn) nằm trong `server/lib.js` để test.
Skill `storyboard` dạy Claude Code định dạng và quy trình. Server tự thoát khi người dùng bấm Gửi/Lưu → Claude được báo.

**Tech Stack:** Node ≥18 (stdlib: `http`, `fs`, `path`, `child_process`, `node:test`), HTML/CSS/JS thuần, ffmpeg (ảnh thu nhỏ).

**Spec:** `docs/specs/2026-12-20-storyboard-design.md`

**Repo:** thư mục này (`D:\Làm AI\App storyboard`) là repo git; GitHub: repo **riêng tư** tên `Storyboard`.

**Phân công model:** Task 1, 2, 5 và mọi review/sửa lỗi → Opus 5.5. Task 3, 4 (HTML/CSS/JS giao diện) → Sonnet, Opus review.

## Global Constraints

- Không thêm dependency npm nào. `package.json` chỉ có `scripts.test = "node --test test/"`.
- Toàn bộ chữ hiển thị bằng tiếng Việt.
- Chỉ lắng nghe `127.0.0.1`, cổng trống tự chọn (listen port 0), in URL ra stdout.
- Đường dẫn có dấu tiếng Việt và khoảng trắng phải chạy đúng (Windows).
- Không bao giờ ghi đè file media của người dùng; ghi JSON bằng file tạm + rename.
- Mốc so sánh `storyboard.versions/v{version}.json` không bao giờ bị app sửa.
- Không có: đăng nhập, nhiều người dùng, sửa thời lượng/bố cục/timeline.

## Review Focus

1. Đường dẫn dự án/thư viện có dấu + khoảng trắng (`D:\Làm AI\Video 1`) → mọi API và `/media` phải chạy. Test ở Task 2.
2. `/media?path=..\..\Windows\win.ini` hoặc đường dẫn ngoài dự án/thư viện → 403. Test ở Task 2.
3. Video lớn phải tua được trong trình duyệt → `/media` hỗ trợ header `Range` (206). Test ở Task 2.
4. `storyboard.json` hỏng (Claude ghi sai JSON) → server in lỗi tiếng Việt rõ ràng và thoát mã 2, không mở trang rỗng. Test ở Task 2.
5. Hai lần tự lưu chồng nhau / đóng tab giữa chừng → file trên đĩa luôn là JSON hợp lệ, bản mới nhất thắng (client gửi `rev` tăng dần, server bỏ `rev` cũ hơn). Test ở Task 2.

---

### Task 1: Khởi tạo repo + logic thuần (`lib.js`)

**Files:**
- Create: `package.json`, `.gitignore` (`node_modules/`, `.thumbs/`), `README.md` (cách chạy, tiếng Việt)
- Create: `server/lib.js`
- Test: `test/lib.test.js`

**Interfaces — Produces:**
- `diffShots(baseline: Storyboard, current: Storyboard) -> { changed: { [shotId]: string[] }, deleted: string[] }`
  — trường so sánh: `narration`, `media` (so mảng `file`), `effect`, `order` (vị trí trong mảng khác mốc, chỉ tính trên các cảnh còn lại); `deleted` = id có trong mốc mà không có trong current.
- `applyDiff(current: Storyboard, baseline: Storyboard) -> Storyboard` — ghi `review.changed` cho mọi cảnh và `deletedShots`, không sửa gì khác.
- `uniqueName(dir: string, fileName: string) -> string` — trả tên chưa tồn tại: `a.mp4` → `a-2.mp4` → `a-3.mp4`.
- `writeJsonAtomic(file: string, obj: object) -> void` — ghi `file.tmp` rồi `fs.renameSync`.
- `isInside(child: string, parents: string[]) -> boolean` — dùng `path.resolve` + `path.relative`, không chấp nhận `..` hay ổ đĩa khác.
- `summarize(sb: Storyboard) -> string` — tóm tắt tiếng Việt in ra stdout, vd `Cảnh s03: đổi lời, đổi ảnh/video | Xoá: s07 | Cần sửa: 2 | Đã duyệt: 10/12`.

- [ ] **Step 1:** `git init`, tạo `package.json`, `.gitignore`; `gh repo create Storyboard --private --source . --remote origin`.
- [ ] **Step 2: Viết test thất bại** trong `test/lib.test.js`:
  - `diffShots` mốc [s1,s2,s3] → current [s2,s1] với s2.narration đổi ⇒ `changed.s2` chứa `narration`,`order`; `changed.s1` chứa `order`; `deleted = ['s3']`.
  - `diffShots` không đổi gì ⇒ mọi `changed[id]` là `[]`, `deleted = []`.
  - `uniqueName` trong thư mục tạm có `Cảnh 1.mp4` ⇒ `Cảnh 1-2.mp4`.
  - `isInside('D:\\Làm AI\\v\\a.mp4', ['D:\\Làm AI\\v'])` true; `'D:\\Làm AI\\v\\..\\x'` false; `'C:\\v\\a'` false.
  - `writeJsonAtomic` rồi `JSON.parse(readFileSync)` bằng object gốc, không còn file `.tmp`.
- [ ] **Step 3:** `npm test` → FAIL (chưa có hàm).
- [ ] **Step 4:** Viết `server/lib.js`.
- [ ] **Step 5:** `npm test` → PASS.
- [ ] **Step 6:** Commit `"lib: diff, đặt tên file, ghi an toàn"`, `git push -u origin main`.

### Task 2: Server API

**Files:**
- Create: `server/server.js`
- Test: `test/server.test.js` (spawn server với thư mục dự án tạm có tên `Dự án thử`, đọc URL từ stdout)

**Interfaces:**
- Consumes: mọi hàm Task 1.
- Produces (cho Task 3–5):
  - CLI: `node server/server.js "<thư mục dự án>" [--no-open]`. Stdout dòng đầu: `STORYBOARD_URL http://127.0.0.1:<port>/`.
    Khi xong: in `summarize(...)` rồi dòng `STORYBOARD_DONE submitted|reviewing`, thoát mã 0. JSON hỏng/thiếu file: in lỗi tiếng Việt, thoát mã 2.
  - Lần mở đầu: nếu chưa có `storyboard.versions/v{version}.json` thì copy `storyboard.json` vào đó (mốc).
  - `GET /api/storyboard` → `{ storyboard, baseline, versions: number[] }`
  - `PUT /api/storyboard` body `{ rev: number, storyboard }` → chạy `applyDiff`, `writeJsonAtomic`; `rev` ≤ rev đã lưu → 409, không ghi.
  - `GET /api/version/:n` → nội dung `storyboard.versions/v{n}.json` (chỉ xem).
  - `GET /api/library` → `{ media: [{file, type:'video'|'image', thumb}], music: [{file}] }` — `file` tương đối so với thư mục dự án hoặc tuyệt đối nếu thư viện ngoài; thumbnail video tạo 1 lần bằng `ffmpeg -ss 1 -i <f> -frames:v 1 -vf scale=320:-1` vào `<thư viện>/.thumbs/`.
  - `GET /media?path=<file>` → stream file, hỗ trợ `Range` (206); ngoài dự án/`libraryDirs`/`musicDir` → 403.
  - `POST /api/upload?name=<tên>` body thô → lưu vào `libraryDirs[0]` bằng `uniqueName`, trả `{file}`.
  - `POST /api/heartbeat` → 204. Không có heartbeat quá `STORYBOARD_IDLE_MS` (mặc định 600000) → lưu với `status: reviewing`, kết thúc như `finish`.
  - `POST /api/finish` body `{ mode: 'submitted'|'reviewing', storyboard }` → lưu, đặt `status`, `feedback.submittedAt`, in tóm tắt, đóng server.
  - `GET /` và tệp tĩnh từ `public/`. Mở trình duyệt bằng `cmd /c start "" <url>` trừ khi `--no-open`.
- [ ] **Step 1: Viết test thất bại** (`--no-open`, `STORYBOARD_IDLE_MS=500` cho test idle):
  - GET storyboard trả đúng nội dung; file mốc `v1.json` được tạo.
  - PUT rev 2 rồi rev 1 ⇒ lần 2 trả 409, file trên đĩa giữ bản rev 2.
  - `/media` file trong thư viện có dấu ⇒ 200; với `Range: bytes=0-9` ⇒ 206, đúng 10 byte; `path=..\\..\\x` ⇒ 403.
  - upload `a.png` hai lần ⇒ `a.png`, `a-2.png`.
  - finish `submitted` ⇒ tiến trình thoát mã 0, stdout có `STORYBOARD_DONE submitted`, file có `status: "submitted"`.
  - không heartbeat ⇒ thoát sau ~0.5s với `STORYBOARD_DONE reviewing`.
  - `storyboard.json` là `{hỏng` ⇒ thoát mã 2, stderr chứa `storyboard.json không hợp lệ`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Viết `server/server.js`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `"server: API, media, upload, vòng đời"`, push.

### Task 3: Giao diện — xem và sửa từng cảnh (Sonnet)

**Files:**
- Create: `public/index.html`, `public/app.js`, `public/style.css`

**Interfaces:**
- Consumes: API Task 2.
- Produces: `state = { storyboard, baseline, rev, selectedId }`, hàm `save()` (debounce 800 ms, `rev++`, PUT), `render()`. Task 4 thêm vào cùng các file này.

Giao diện theo mục 5.4 của spec (nền tối giống ảnh mẫu):
- [ ] **Step 1:** Khung 3 ảnh Đầu/Giữa/Cuối của cảnh đang chọn (`/media?path=` + `frames`); thanh trên: tên video, tổng thời lượng, menu phiên bản.
- [ ] **Step 2:** Dải thẻ cảnh ở dưới (số thứ tự, ảnh `mid`, màu trạng thái: xám chờ, xanh Duyệt, cam Cần sửa); bấm để chọn.
- [ ] **Step 3:** Bảng bên phải: ô Lời thuyết minh, ô Hiệu ứng (`<select>` từ `storyboard.effects`, có ô xem thử animation CSS), ô "Muốn sửa gì?", nút ✓ Duyệt / ✗ Cần sửa; "Duyệt tất cả"; ô "Ghi chú chung" ở thanh dưới → `feedback.generalNote`.
- [ ] **Step 4:** Cảnh có `review.changed` khác rỗng: 3 ảnh mờ + nhãn "Ảnh cũ — Claude sẽ chụp lại"; thời lượng hiện "sẽ cập nhật" khi đổi lời.
- [ ] **Step 5:** Tự lưu sau mỗi thay đổi; heartbeat 10 s. Nút **Gửi cho Claude** và **Lưu, làm tiếp sau** gọi `/api/finish`, sau đó trang hiện "Đã gửi. Bạn có thể đóng tab này."
- [ ] **Step 6:** Kiểm tra bằng trình duyệt với dự án mẫu (Task 5 Step 1 tạo sớm nếu cần): sửa lời → tải lại trang → lời vẫn còn; file JSON có `changed: ["narration"]`.
- [ ] **Step 7:** Commit `"ui: xem và sửa cảnh"`, push.

### Task 4: Giao diện — thứ tự, media, nhạc (Sonnet)

**Files:** Modify: `public/app.js`, `public/style.css`, `public/index.html`

- [ ] **Step 1:** Kéo thả thẻ để đổi thứ tự (HTML5 drag & drop); 🗑 xoá có hỏi xác nhận + thanh "Đã xoá cảnh X — Hoàn tác" 10 s.
- [ ] **Step 2:** Phần Ảnh/video của cảnh: danh sách ảnh thu nhỏ media hiện tại, nút **Đổi** (thay mục), **+ Thêm**, **×** bỏ.
- [ ] **Step 3:** Hộp thoại thư viện: lưới ảnh thu nhỏ từ `/api/library`, video phát thử khi rê chuột; kéo file từ máy vào hộp thoại → `/api/upload` → chọn luôn.
- [ ] **Step 4:** Nhạc nền: `<select>` từ `music` + nút nghe thử (`<audio>`); ghi `storyboard.music.file`.
- [ ] **Step 5:** Menu phiên bản: chọn vN cũ → xem chỉ đọc (khoá sửa, nhãn "Đang xem v1 — chỉ xem"), nút "Quay lại bản hiện tại".
- [ ] **Step 6:** Kiểm tra trình duyệt: đổi thứ tự 2 cảnh + xoá 1 cảnh + hoàn tác + đổi media + thêm file kéo vào → JSON đúng `changed`/`deletedShots`, file kéo vào nằm trong thư viện, không ghi đè.
- [ ] **Step 7:** Commit `"ui: thứ tự, thư viện, nhạc, phiên bản"`, push.

### Task 5: Skill cho Claude Code + dự án mẫu + kiểm thử toàn bộ

**Files:**
- Create: `skill/storyboard/SKILL.md`, `skill/storyboard/schema.md` (lược đồ đầy đủ mục 5.3 + 5.7), `skill/storyboard/effects.json` (~10 hiệu ứng mặc định: `mo-dan` Mờ dần, `truot-len` Trượt lên, `truot-ngang` Trượt ngang, `phong-to` Phóng to, `thu-nho` Thu nhỏ, `hien-tung-chu` Hiện từng chữ, `lat-the` Lật thẻ, `nay-len` Nảy lên, `xoay-vao` Xoay vào, `khong` Không hiệu ứng — mỗi mục có `hyperframes`: mô tả animation GSAP tương ứng)
- Create: `example/` — dự án mẫu 5 cảnh, ảnh khung tạo bằng `ffmpeg -f lavfi -i testsrc` (không cần video thật), 2 ảnh + 1 video ngắn + 1 file nhạc giả trong `thu-vien/`, `nhac/`
- Create: `scripts/install-skill.ps1` — copy `skill/storyboard` vào `~/.claude/skills/storyboard`, ghi đường dẫn app tuyệt đối vào SKILL.md

SKILL.md phải nêu đủ: khi nào dùng (người dùng nhờ dựng video/storyboard); quy trình mục 5.5 từng bước kèm lệnh chính xác
(`npx hyperframes snapshot --at …`, `node "<app>/server/server.js" "<dự án>"` chạy nền); đọc `STORYBOARD_DONE`;
`submitted` → chỉ làm lại cảnh có `changed`/`needs_change`, tạo lại giọng (ElevenLabs hoặc VietNeu TTS) khi `narration` đổi, xoá cảnh trong `deletedShots`,
tăng `version`, chụp lại khung chỉ cho cảnh đổi; `reviewing` → hỏi người dùng có mở lại không; không ghi file khi app đang mở;
render `--quality delivery` chỉ khi mọi cảnh `approved`; phân công model (Opus việc khó, Sonnet việc đơn giản).

- [ ] **Step 1:** Tạo `example/` + `effects.json` + `schema.md`.
- [ ] **Step 2:** Viết `SKILL.md`, `install-skill.ps1`; chạy cài đặt.
- [ ] **Step 3: Kiểm thử toàn bộ (Opus):** chạy app trên `example/` ở chế độ nền, làm một vòng duyệt đầy đủ trong trình duyệt (sửa lời, đổi media, đổi thứ tự, xoá, Cần sửa 1 cảnh, Gửi) → tiến trình thoát, tóm tắt đúng; một phiên Claude mới chỉ đọc SKILL.md giải thích lại đúng phải làm lại cảnh nào.
- [ ] **Step 4:** `npm test` PASS; commit `"skill storyboard + dự án mẫu"`, push.
