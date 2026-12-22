---
name: storyboard
description: "Lập và duyệt storyboard trước khi render video HyperFrames: Claude ghi storyboard.json + ảnh chụp 3 khung mỗi cảnh, mở app Storyboard cục bộ để người dùng sửa lời, đổi ảnh/video, đổi thứ tự, xoá cảnh, chọn hiệu ứng, nhạc nền rồi bấm Gửi; Claude chỉ làm lại cảnh bị đổi, render bản thật khi mọi cảnh đã duyệt. Dùng khi người dùng nhờ 'dựng video', 'làm video', 'làm storyboard', 'duyệt storyboard', 'mở storyboard', 'sửa cảnh', 'xem trước khi render', hoặc nói 'storyboard', 'build a video', 'make a video', 'review before rendering'."
---

# Storyboard — duyệt video trước khi render

Người dùng **không biết dựng/edit video**. Claude làm mọi việc kỹ thuật; người dùng chỉ duyệt và sửa trên app
Storyboard (giao diện tiếng Việt). Mục tiêu: mỗi video chỉ 1–2 lần render; người dùng không phải giải thích lại bằng chat.
Trả lời người dùng bằng tiếng Việt, ngắn gọn, không dùng thuật ngữ dựng phim.

- App: `{{APP_DIR}}` (server: `{{APP_DIR}}/server/server.js`).
- Lược đồ đầy đủ của `storyboard.json`: [schema.md](schema.md) — đọc trước khi ghi file lần đầu.
- Bộ hiệu ứng mặc định: [effects.json](effects.json) — chép nguyên vào `storyboard.json` → `effects`.
- Dựng/chụp/render HyperFrames: theo các skill `hyperframes`, `hyperframes-cli`, `hyperframes-animation`
  (đừng chép lại nội dung của chúng ở đây). Mọi lệnh `npx hyperframes …` chạy đúng cách mà `hyperframes-cli` quy định.
- Video phóng sự tổng kết của cơ quan đã có skill `lam-video-tongket` — skill đó dùng khi người dùng gọi nó; skill
  này dùng được kèm để duyệt trước khi render.

## Phân công model

- **Opus:** lập storyboard/kịch bản, dựng khung composition, kiểm thử, sửa lỗi, mọi việc khó hoặc cần phán đoán.
- **Sonnet:** việc đơn giản, lặp lại — chép ảnh chụp vào `frames/`, tạo giọng cho từng cảnh theo lời đã chốt, cập nhật
  vài trường JSON, đổi tên file. Khi giao cho subagent, đặt `model: "sonnet"` cho các việc này, `model: "opus"` cho việc khó.

## Quy trình (mỗi vòng)

### 1. Soạn storyboard (bản vN)

- Từ yêu cầu + thư viện ảnh/video + video mẫu (nếu có), chia cảnh, viết lời thuyết minh, chọn media, hiệu ứng, nhạc.
- Ghi `<dự án>/storyboard.json` theo [schema.md](schema.md): `version: N`, `status: "draft"`, mọi cảnh
  `review: { "state": "pending", "note": "", "changed": [] }`, `deletedShots: []`, `effects` = bộ mặc định (+ hiệu ứng riêng nếu cần).
- Thư mục dự án video cũng là thư mục dự án HyperFrames (composition nằm cạnh `storyboard.json`; app bỏ qua file khác).
- Giọng đọc (xem mục **Giọng đọc**) → đo độ dài từng file (`ffprobe`) → `duration` = độ dài giọng + khoảng nghỉ;
  `start` cảnh sau = `start + duration` cảnh trước.
- Ghi xong: chép **nguyên văn** `storyboard.json` sang `storyboard.versions/vN.json`. Không bao giờ sửa/xoá file
  `vK.json` đã có (nếu `vN.json` đã tồn tại thì version của bạn sai — tăng N).

### 2. Dựng composition và chụp 3 khung mỗi cảnh

- Dựng composition HyperFrames theo `storyboard.json` (hiệu ứng: xem **Bảng hiệu ứng**). Chạy `npx hyperframes lint`.
- Chụp mỗi cảnh 3 thời điểm: đầu = `start + 0.3`, giữa = `start + duration/2`, cuối = `start + duration - 0.2`.
  Gộp mọi thời điểm vào một lệnh:
  ```
  npx hyperframes snapshot --at 0.3,2,3.8,4.3,6,7.8 --no-end --json
  ```
  Kết quả nằm dưới `.hyperframes/artifacts/snapshots/<id>/`; danh sách `frames[].path` + `frames[].time` trong JSON in ra.
  Xem các PNG để tự kiểm tra, rồi chép vào `frames/<id>-v<N>-start.png`, `-mid.png`, `-end.png` (thêm `-v<N>` để
  ảnh của phiên bản cũ không bị ghi đè) và ghi đường dẫn vào `shots[].frames`.
- Ghi `storyboard.json` + `storyboard.versions/vN.json` **trước khi** mở app (bước 3).

### 3. Mở app (chạy nền)

Chạy bằng Bash với `run_in_background: true` (không dùng `&`, không `sleep`, không chờ vòng lặp):

```
node "{{APP_DIR}}/server/server.js" "<đường dẫn tuyệt đối thư mục dự án>"
```

- Server tự mở trình duyệt. Dòng stdout đầu tiên: `STORYBOARD_URL http://127.0.0.1:<cổng>/` — đọc file output của
  lệnh nền để lấy URL (chưa có dòng đó thì đọc lại sau vài giây) và báo người dùng: "Mình đã mở Storyboard tại <URL>. Bạn sửa xong bấm **Gửi cho Claude**."
- Thoát ngay với mã 2 + lỗi tiếng Việt trên stderr = `storyboard.json` thiếu/hỏng (JSON sai, thiếu `shots`) → sửa file, chạy lại.
- **Trong lúc app đang mở, không ghi `storyboard.json` hay file nào trong `storyboard.versions/`.** Người dùng nhắn
  yêu cầu sửa qua chat thì nhờ họ ghi vào ô "Muốn sửa gì?" trong app, hoặc bấm "Lưu, làm tiếp sau" rồi bạn mới sửa.
- Khi người dùng bấm Gửi/Lưu, server ghi file, in tóm tắt, in `STORYBOARD_DONE …` rồi tự thoát; Claude Code tự được
  báo khi tiến trình nền kết thúc → đọc output của lệnh (file output / stdout).

### 4. Đọc kết quả

Tìm dòng cuối dạng `STORYBOARD_DONE <mode>` trong output (dòng ngay trước là tóm tắt, ví dụ
`Cảnh s02: đổi lời | Xoá: s04 | Cần sửa: 1 | Đã duyệt: 2/4`).

- `STORYBOARD_DONE submitted` → người dùng đã gửi. Nếu **đủ điều kiện bước 6** (mọi cảnh `approved`, mọi `changed` rỗng,
  `deletedShots` rỗng, mọi `review.note` rỗng, `feedback.generalNote` rỗng) → đi thẳng bước 6, **không** tăng version, không mở lại app.
  Ngược lại → làm bước 5.
- `STORYBOARD_DONE reviewing` → người dùng lưu để làm tiếp sau (hoặc bỏ dở quá 10 phút, server tự lưu). Hỏi:
  "Bạn muốn mở lại Storyboard để duyệt tiếp không?" Có → chạy lại đúng lệnh bước 3 (không đổi `version`, không ghi file:
  chỉnh sửa của người dùng nằm sẵn trong `storyboard.json`). Không → chờ.
- Mã thoát 2 mà **không** có dòng `STORYBOARD_DONE` (lỗi khi tự lưu) → báo người dùng, đọc stderr; `storyboard.json`
  vẫn là bản tự lưu gần nhất (luôn là JSON hợp lệ) → hỏi họ có mở lại app không.

### 5. Xử lý bản `submitted` — chỉ làm lại cảnh bị đổi

Đọc `storyboard.json` (đã có `review.changed` và `deletedShots` do app tự tính — **không tự so sánh**). Mốc của vòng này
là `storyboard.versions/v{version}.json`. Với từng cảnh trong `shots` (theo đúng thứ tự mảng — đó là thứ tự mới):

| Dấu hiệu | Việc phải làm |
|---|---|
| `changed` có `narration` | Tạo lại giọng đọc cho riêng cảnh này từ `narration` mới; đo lại `duration`. |
| `changed` có `media` | Dựng lại cảnh với `media` mới (Claude tự chọn vai trò, đoạn cắt hợp nhất). |
| `changed` có `effect` | Đổi animation xuất hiện theo mã mới (Bảng hiệu ứng / `effects[].hyperframes`). |
| `changed` chỉ có `order` | Chỉ dời cảnh trong composition theo thứ tự mới; không tạo lại giọng, giữ ảnh chụp. |
| `review.state` = `needs_change` | Làm theo `review.note` ("Muốn sửa gì?"); không có ghi chú thì hỏi người dùng cụ thể. |
| `state` = `approved`, `changed` rỗng và `note` rỗng | **Không đụng tới** (chỉ cập nhật `start` nếu cảnh trước đổi thời lượng). |
| Mã trong `deletedShots` | Xoá cảnh đó khỏi composition (cảnh đã không còn trong `shots`). |

Ngoài ra:
- `feedback.generalNote` (ghi chú chung) áp dụng cho cả video — đọc và làm theo nếu có. Nếu làm theo nó buộc phải
  đổi cả cảnh đã `approved`, hỏi người dùng trước.
- Nhạc nền: so `music.file` với mốc; khác thì đổi nhạc trong composition.
- `review.note` không rỗng ở cảnh `pending`/`approved` → cũng làm theo và tính là cảnh làm lại (xem 2. bên dưới).
  Nếu làm theo ghi chú buộc phải đổi cảnh đang `approved`, hỏi người dùng trước.
- Tính lại `start` của mọi cảnh theo thứ tự mới và `duration` mới.

Rồi ghi bản mới:
1. `version` = N + 1, `status: "draft"`.
2. Mỗi cảnh: `review.changed = []`. Cảnh đã làm lại (có `narration`/`media`/`effect` trong `changed`, `needs_change`, hoặc `note` không rỗng)
   → `state: "pending"`, `note: ""` (người dùng duyệt lại). Cảnh khác giữ nguyên `state`.
3. `deletedShots: []`, `feedback: { "generalNote": "" }`.
4. Chụp lại khung **chỉ cho cảnh đã làm lại** (bước 2, tên file `-v<N+1>-`); cảnh khác giữ đường dẫn `frames` cũ.
5. Ghi `storyboard.json`, chép sang `storyboard.versions/v<N+1>.json`.
6. Còn ít nhất một cảnh vừa làm lại hoặc một cảnh chưa `approved` → mở app (bước 3) cho người dùng duyệt lại.
   Mọi cảnh đều `approved` và không cảnh nào phải làm lại (ví dụ chỉ đổi thứ tự/nhạc) → sang bước 6, không mở lại app.
   Riêng ghi chú chung: nếu đã làm theo nó mà không phải làm lại cảnh nào (ví dụ "nhạc nhỏ lại"), bản mới đã xoá
   `generalNote` nên vẫn sang bước 6 được — nhưng báo người dùng mình đã làm gì.

### 6. Render bản thật

Chỉ khi `shots` không rỗng, **mọi** cảnh có `review.state: "approved"`, `changed` rỗng ở mọi cảnh, `deletedShots` rỗng,
mọi `review.note` rỗng và `feedback.generalNote` rỗng (ghi chú chung chưa làm thì làm bước 5 trước). `shots` rỗng
(người dùng xoá hết cảnh) → không render, hỏi người dùng muốn làm gì. Trước khi render: so `music.file` với mốc `storyboard.versions/v{version}.json` — khác thì đổi nhạc
nền trong composition trước (không cần mở lại app). Khi đó: `npx hyperframes check --json` (sửa hết lỗi), rồi

```
npx hyperframes render --quality delivery -o "<dự án>/<tên-video>.mp4"
```

Kiểm tra file (không rỗng, `ffprobe` đúng thời lượng), ghi `status: "approved"` vào `storyboard.json` (app đã đóng),
báo người dùng đường dẫn video. Chưa đủ điều kiện thì không render bản thật — mở lại app để duyệt.

## Bảng hiệu ứng mặc định

Trong composition dùng **một timeline GSAP paused** (theo `hyperframes-animation`); `el` = phần tử chính của cảnh
(ảnh/video/khối chữ), `start` = giây bắt đầu cảnh. Mã nằm trong `effects.json`:

| Mã | Tên hiện trong app | Animation HyperFrames |
|---|---|---|
| `mo-dan` | Mờ dần | `tl.from(el, { opacity: 0, duration: 0.8, ease: 'power1.out' }, start)` |
| `truot-len` | Trượt lên | `tl.from(el, { opacity: 0, y: 60, duration: 0.6, ease: 'power2.out' }, start)` |
| `truot-ngang` | Trượt ngang | `tl.from(el, { opacity: 0, x: -120, duration: 0.6, ease: 'power2.out' }, start)` |
| `phong-to` | Phóng to | `tl.from(el, { opacity: 0, scale: 0.6, duration: 0.7, ease: 'power2.out' }, start)` |
| `thu-nho` | Thu nhỏ | `tl.from(el, { opacity: 0, scale: 1.4, duration: 0.7, ease: 'power2.out' }, start)` |
| `hien-tung-chu` | Hiện từng chữ | tách chữ thành `<span class="w">` từng từ; `tl.from(el.querySelectorAll('.w'), { opacity: 0, y: 20, duration: 0.4, stagger: 0.08, ease: 'power2.out' }, start)` |
| `lat-the` | Lật thẻ | `gsap.set(el.parentNode, { perspective: 800 })`; `tl.from(el, { rotationY: 90, opacity: 0, duration: 0.7, ease: 'power2.out' }, start)` |
| `nay-len` | Nảy lên | `tl.from(el, { opacity: 0, y: 80, duration: 0.9, ease: 'back.out(1.7)' }, start)` |
| `xoay-vao` | Xoay vào | `tl.from(el, { opacity: 0, rotation: -90, scale: 0.5, duration: 0.8, ease: 'power3.out' }, start)` |
| `khong` | Không hiệu ứng | không tạo tween; phần tử hiện ngay |

Muốn hiệu ứng mới cho một video: thêm `{ code, name, hyperframes }` vào `effects` của `storyboard.json` đó (mã chữ
thường không dấu, tên tiếng Việt dễ hiểu). App có ô xem thử; mã ngoài bộ mặc định xem thử bằng animation chung.

## Giọng đọc

`voice.engine` trong `storyboard.json` quyết định cách tạo giọng. Mỗi cảnh một file, ví dụ `giong/<id>-v<N>.mp3`
(ghi vào trường riêng `shots[].audio`). Chỉ tạo lại giọng cho cảnh có `narration` trong `changed`.

- **ElevenLabs** (`elevenlabs`): dùng connector ElevenLabs MCP — công cụ tạo giọng (`creative_generate_speech`).
  `voiceId` **chỉ** lấy từ công cụ danh sách giọng của connector (`creative_list_voices`) hoặc do người dùng đưa,
  không bao giờ tự nhớ/đoán. Nếu connector không có, báo người dùng.
- **VietNeu TTS** (`vieneu`): đã cài trên máy, đường dẫn/lệnh chưa biết. Đọc `~/.claude/storyboard-config.json`
  (`{ "vieneuCommand": "..." }`). Chưa có → **hỏi người dùng** lệnh/đường dẫn chạy VietNeu (đừng đoán, đừng tìm bừa
  trên ổ đĩa), chạy thử một câu, rồi lưu vào file đó để lần sau dùng lại.
- Nhạc nền: người dùng tự tải nhạc miễn phí bản quyền vào `musicDir`; Claude chỉ chọn trong đó.

## Điều cấm

- Ghi `storyboard.json` khi app đang mở; sửa/xoá `storyboard.versions/v*.json` đã có.
- Ghi đè hoặc xoá ảnh/video/nhạc của người dùng.
- Làm lại cảnh `approved` không có `changed` (trừ khi có `note`); dựng lại cả video khi chỉ vài cảnh đổi.
- Render `--quality delivery` khi còn cảnh chưa `approved`.
- Tự so sánh thay đổi thay cho `review.changed` / `deletedShots`.
