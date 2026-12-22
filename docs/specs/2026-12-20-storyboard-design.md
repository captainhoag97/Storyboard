# Storyboard — Bản thiết kế

Ngày: 2026-12-20 · Người dùng: 1 người (chủ dự án) · Ngôn ngữ giao diện: tiếng Việt

## 1. Mục đích và lý do

Chủ dự án nhờ Claude Code dựng video (HyperFrames: HTML → MP4, giọng AI, nhạc miễn phí bản quyền).
Hiện tại mỗi lần sai, Claude dựng/render lại từ đầu → tốn thời gian và tiền.

Storyboard là app duyệt **trước khi render**: Claude ghi kế hoạch video ra `storyboard.json` + ảnh chụp
3 khoảnh khắc mỗi cảnh, mở app; chủ dự án sửa bằng thao tác đơn giản (không cần biết dựng video);
bấm "Gửi cho Claude"; Claude chỉ làm lại cảnh bị đổi. Render thật chỉ khi mọi cảnh "Đã duyệt".

**Thành công** = mỗi video còn ~1–2 lần render; chủ dự án không phải giải thích lại bằng chat.

## 2. Mục tiêu / Không làm / Thất bại nếu

- Mục tiêu: duyệt + sửa storyboard trên app; Claude hiểu chính xác 100% những gì đã đổi.
- Không làm: nhiều người dùng, đăng nhập, đưa lên mạng, chỉnh timeline kiểu phần mềm dựng phim,
  sửa thời lượng/bố cục bằng tay (để Claude lo, tả trong ô "Muốn sửa gì?").
- Thất bại nếu: app khó dùng với người không biết edit; Claude phải đoán thay đổi; app sửa làm mất dữ liệu
  storyboard; mỗi lần sửa vẫn phải render lại cả video.

## 3. Ràng buộc

- Windows 10, Node có sẵn, ffmpeg có sẵn. Không thêm thư viện npm (chỉ stdlib Node + HTML/CSS/JS thuần).
- Chạy cục bộ (`127.0.0.1`), mở bằng trình duyệt.
- Đường dẫn có dấu tiếng Việt và khoảng trắng (vd `D:\Làm AI\...`) phải chạy đúng.
- Tương thích Claude Code: định dạng file rõ ràng, có skill hướng dẫn, Claude tự biết khi người dùng gửi.

## 4. Cách tiếp cận (đã chọn A)

| | Cách | Đánh đổi |
|---|---|---|
| **A ✓** | App cục bộ: server Node nhỏ + 1 trang HTML, đọc/ghi thẳng thư mục dự án | Chỉ trên máy này — chấp nhận được |
| B | Artifact claude.ai | Không đọc được thư mục video trên máy, phải upload → chậm |
| C | Electron | Nặng, phải cài, chức năng như A |
| (loại) | Sửa studio của HyperFrames | Công cụ bên thứ ba, cập nhật dễ hỏng phần riêng |

Chủ dự án chọn **A**.

## 5. Thiết kế

### 5.1 Thành phần
1. `server.js` — Node stdlib. Phục vụ trang, đọc/ghi JSON, liệt kê thư viện, phục vụ file media, nhận upload.
2. `public/index.html` (+ `app.js`, `style.css`) — giao diện.
3. `skill/storyboard/SKILL.md` — dạy Claude Code: định dạng file, quy trình, cách mở app, cách đọc phản hồi.
4. `schema.md` (hoặc trong SKILL.md) — mô tả `storyboard.json`.

### 5.2 Thư mục một dự án video (Claude tạo)
```
<du-an-video>/
  storyboard.json          ← nguồn sự thật duy nhất
  storyboard.versions/     ← v1.json, v2.json… (bản lưu mỗi lần Claude ghi bản mới)
  frames/                  ← ảnh chụp: shot-03-start.png, -mid.png, -end.png
  thu-vien/                ← video/ảnh người dùng quay (hoặc đường dẫn tới thư viện chung)
  nhac/                    ← nhạc nền
```
Thư viện và nhạc có thể là đường dẫn ngoài, ghi trong `storyboard.json` (`libraryDirs`, `musicDir`).

### 5.3 `storyboard.json` (bản nháp lược đồ)
```json
{
  "version": 2,
  "title": "Video giới thiệu X",
  "status": "draft | reviewing | submitted | approved",
  "libraryDirs": ["thu-vien"],
  "musicDir": "nhac",
  "music": { "file": "nhac/chill-01.mp3" },
  "voice": { "engine": "elevenlabs | vieneu", "voiceId": "..." },
  "shots": [
    {
      "id": "s03",                    // ổn định, không đổi khi đổi thứ tự
      "title": "Grok Bot chạy trên cloud",
      "narration": "Và vì Grok Bot chạy trên cloud…",
      "layout": "split",               // Claude quyết định, app chỉ hiển thị
      "start": 6.0, "duration": 4.2,   // Claude tính, app chỉ hiển thị
      "media": [ { "file": "thu-vien/macbook.mp4", "role": "broll" } ],
      "effect": "truot-len",           // mã trong danh sách hiệu ứng
      "frames": { "start": "frames/s03-start.png", "mid": "...", "end": "..." },
      "review": {
        "state": "pending | approved | needs_change",
        "note": "chữ to hơn, cảnh vui hơn",
        "changed": ["narration", "media", "effect", "order"]   // app tự ghi
      }
    }
  ],
  "deletedShots": ["s07"],
  "feedback": { "submittedAt": "...", "generalNote": "..." }
}
```
`changed` do app tự điền bằng cách so với bản Claude đã ghi lúc mở app — Claude không phải tự so sánh.

### 5.4 Giao diện (tiếng Việt)
```
┌──────────────────────────────────────────┬──────────────┐
│  [Đầu]       [Giữa]       [Cuối]          │ Cảnh 3       │
│  3 ảnh chụp khoảnh khắc của cảnh đang chọn │ Lời thuyết   │
│                                            │ minh: [sửa]  │
│                                            │ Ảnh/video:   │
│                                            │ [+Thêm][Đổi] │
│                                            │ Hiệu ứng: [▼]│
│                                            │ Muốn sửa gì? │
│                                            │ [__________] │
│                                            │ ✓Duyệt ✗Sửa  │
├────────────────────────────────────────────┴──────────────┤
│ [1][2][3][4][5]...  ← kéo thả đổi thứ tự, 🗑 xoá           │
│ Nhạc nền: [chọn bài ▼]   Ghi chú chung [..]  [Gửi cho Claude] │
└───────────────────────────────────────────────────────────┘
```
Thao tác người dùng làm được:
- Đổi thứ tự (kéo thả), xoá cảnh (có hỏi xác nhận, có "hoàn tác").
- Đổi / Thêm / Bỏ ảnh-video của cảnh — chọn từ thư viện (lưới ảnh thu nhỏ, video có xem trước khi rê chuột)
  hoặc kéo file từ máy vào (copy vào `thu-vien/`).
- Sửa lời thuyết minh (ô chữ).
- Chọn hiệu ứng xuất hiện từ danh sách tên dễ hiểu: Mờ dần, Trượt lên, Trượt ngang, Phóng to, Thu nhỏ,
  Hiện từng chữ, Lật thẻ, Nảy lên, Không hiệu ứng… (mỗi mã ánh xạ sang animation HyperFrames trong SKILL.md).
- Chọn nhạc nền cho cả video (nghe thử).
- Ô "Muốn sửa gì?" mỗi cảnh + ghi chú chung.
- Duyệt / Cần sửa từng cảnh; "Duyệt tất cả".
- Xem phiên bản cũ (chỉ xem, chọn từ menu `Storyboard v1 · v2…`).
- Tự lưu nháp (để không mất khi lỡ đóng tab).

Không có: sửa thời lượng, bố cục, timeline.

### 5.5 Quy trình với Claude Code
1. Claude soạn storyboard từ yêu cầu + thư viện + video mẫu → ghi `storyboard.json` (bản vN, lưu bản sao vào `storyboard.versions/`).
2. Claude dựng composition HyperFrames, chụp 3 khung mỗi cảnh: `npx hyperframes snapshot --at <đầu,giữa,cuối>` → copy vào `frames/`.
3. Claude chạy `node <app>/server.js "<du-an-video>"` **ở chế độ chạy nền**; server mở trình duyệt.
4. Người dùng sửa, bấm **Gửi cho Claude** → server ghi `storyboard.json` (status `submitted`), in tóm tắt
   thay đổi ra stdout, rồi **tự thoát** → Claude Code được báo tự động khi tiến trình nền kết thúc.
5. Claude đọc file: với cảnh có `changed` hoặc `needs_change` → làm lại (tạo lại giọng nếu `narration` đổi,
   chụp lại khung cho riêng cảnh đó). Cảnh `approved` không đụng tới.
6. Lặp lại 3–5 đến khi mọi cảnh `approved` → render bản thật `--quality delivery`.

### 5.6 Skill cho Claude Code
`SKILL.md` (tên `storyboard`) chứa: khi nào dùng, lược đồ JSON, bảng mã hiệu ứng → animation,
lệnh mở app, cách đọc `changed`, quy tắc "chỉ làm lại cảnh đổi", quy tắc model
(Opus cho kế hoạch/khó, Sonnet cho việc đơn giản). Cài vào `~/.claude/skills/storyboard/`.

### 5.7 Quy tắc chi tiết (quyết định của Claude, chủ dự án có thể sửa)
- **Ảnh cũ:** cảnh nào bị đổi lời/ảnh/hiệu ứng → 3 ảnh chụp mờ đi, gắn nhãn "Ảnh cũ — Claude sẽ chụp lại";
  ảnh/video vừa chọn hiện ngay dạng ảnh thu nhỏ để người dùng thấy mình đã chọn gì. Hiệu ứng có
  xem thử bằng một ô mẫu chạy animation tương ứng (CSS).
- **Vòng đời app:** 2 nút: **Gửi cho Claude** (status `submitted`) và **Lưu, làm tiếp sau** (status `reviewing`).
  Cả hai đều ghi file, in tóm tắt, rồi tắt server. Nếu đóng tab mà không bấm: trang gửi tín hiệu "còn sống"
  mỗi 10 giây; mất tín hiệu quá 10 phút → server tự lưu nháp và thoát với status `reviewing`.
  SKILL.md dạy Claude: `submitted` → xử lý; `reviewing` → hỏi người dùng có muốn mở lại không.
- **Mốc so sánh và chống mất dữ liệu:** mốc = `storyboard.versions/vN.json` (không bao giờ bị sửa).
  Khi đang mở app, mọi chỉnh sửa tự lưu vào `storyboard.json` (ghi ra file tạm rồi đổi tên — không hỏng file
  khi mất điện). Tải lại trang → đọc `storyboard.json`. Claude không ghi file khi app đang mở (quy tắc trong SKILL.md).
- **Thứ tự và xoá:** thứ tự thật = thứ tự mảng `shots`. App ghi `"order"` vào `changed` của cảnh có vị trí khác mốc.
  Một cảnh có thể vừa `order` vừa `narration`… Xoá → id vào `deletedShots`; hoàn tác → gỡ ra.
- **Danh sách hiệu ứng:** nằm trong `storyboard.json` (`effects: [{code, name, hyperframes}]`); SKILL.md
  có bộ mặc định ~10 hiệu ứng, Claude được thêm hiệu ứng mới theo từng video.
- **Ảnh/video thêm vào:** người dùng không chọn "vai trò" hay đoạn cắt; Claude tự quyết (lấy đoạn hợp nhất
  của video dài). Muốn đoạn cụ thể thì tả trong "Muốn sửa gì?".
- **Thời lượng:** sau khi sửa lời, ô thời lượng hiện "sẽ cập nhật"; hiện tổng thời lượng video ở trên cùng.
- **Kéo file vào:** không bao giờ ghi đè; trùng tên → tự đổi thành `ten-2.mp4`. Giữ nguyên tên tiếng Việt.
  Ảnh thu nhỏ video tạo bằng ffmpeg, lưu sẵn trong `.thumbs/` của thư viện. Không giới hạn dung lượng.

## 6. Những phần để người xây quyết định
Cấu trúc code bên trong, cổng mạng (tự chọn cổng trống), giao diện chi tiết (theo ảnh mẫu, nền tối),
cách làm ảnh thu nhỏ video (ffmpeg), cách kiểm thử.
