# Lược đồ `storyboard.json`

File JSON UTF-8 (không comment, không dấu phẩy thừa) nằm ở gốc thư mục dự án video. Đây là **nguồn sự thật duy nhất**
cho kế hoạch video. Mọi đường dẫn file là **tương đối với thư mục dự án** và dùng dấu `/` (ví dụ `thu-vien/anh-1.jpg`);
file nằm ngoài dự án (thư viện chung) thì ghi đường dẫn tuyệt đối.

## Thư mục dự án

```
<du-an-video>/
  storyboard.json          ← nguồn sự thật
  storyboard.versions/     ← v1.json, v2.json… mốc so sánh, KHÔNG BAO GIỜ sửa file đã có
  frames/                  ← 3 ảnh chụp mỗi cảnh (đầu, giữa, cuối)
  thu-vien/                ← ảnh/video của người dùng (có thể thêm thư mục ngoài qua libraryDirs)
  nhac/                    ← nhạc nền
```

## Ví dụ đầy đủ

```json
{
  "version": 2,
  "title": "Video giới thiệu X",
  "status": "draft",
  "libraryDirs": ["thu-vien"],
  "musicDir": "nhac",
  "music": { "file": "nhac/chill-01.mp3" },
  "voice": { "engine": "elevenlabs", "voiceId": "JBFqnCBsd6RMkjVDRZzb" },
  "effects": [
    { "code": "truot-len", "name": "Trượt lên", "hyperframes": "tl.from(el, { opacity: 0, y: 60, duration: 0.6, ease: 'power2.out' }, start)" }
  ],
  "shots": [
    {
      "id": "s03",
      "title": "Grok Bot chạy trên cloud",
      "narration": "Và vì Grok Bot chạy trên cloud…",
      "layout": "split",
      "start": 6.0,
      "duration": 4.2,
      "media": [ { "file": "thu-vien/macbook.mp4", "role": "broll" } ],
      "effect": "truot-len",
      "frames": { "start": "frames/s03-v2-start.png", "mid": "frames/s03-v2-mid.png", "end": "frames/s03-v2-end.png" },
      "review": { "state": "pending", "note": "", "changed": [] }
    }
  ],
  "deletedShots": [],
  "feedback": { "generalNote": "" }
}
```

## Các trường

| Trường | Ai ghi | Ý nghĩa |
|---|---|---|
| `version` | Claude | Số nguyên, tăng 1 mỗi lần Claude ghi bản mới. Mốc so sánh là `storyboard.versions/v{version}.json`. |
| `title` | Claude | Tên video, hiện trên đầu app. |
| `status` | Claude / app | `draft` = Claude vừa ghi, chưa duyệt · `reviewing` = người dùng bấm "Lưu, làm tiếp sau" (hoặc bỏ dở quá 10 phút) · `submitted` = người dùng bấm "Gửi cho Claude" · `approved` = Claude ghi khi mọi cảnh đã duyệt và đã render bản thật. |
| `libraryDirs` | Claude | Mảng thư mục chứa ảnh/video để người dùng chọn. File kéo vào app được copy vào thư mục **đầu tiên**. |
| `musicDir` | Claude | Thư mục chứa nhạc nền để chọn. |
| `music.file` | Claude / app | Bài nhạc nền của cả video (`null` = không nhạc). App **không** ghi `changed` cho nhạc: Claude tự so với mốc. |
| `voice.engine` | Claude | `elevenlabs` hoặc `vieneu`. |
| `voice.voiceId` | Claude | ElevenLabs: voice id lấy từ danh sách giọng của connector. VietNeu: tên giọng/tham số mà lệnh VietNeu nhận. |
| `effects[]` | Claude | Danh sách hiệu ứng app cho chọn: `code` (mã, chữ thường a-z 0-9 và `-`), `name` (tên tiếng Việt hiện cho người dùng), `hyperframes` (animation Claude phải dựng). Bắt đầu bằng bộ mặc định trong `effects.json`; được thêm hiệu ứng mới cho từng video. |
| `shots[]` | Claude / app | Các cảnh. **Thứ tự mảng = thứ tự thật trong video.** App đổi thứ tự bằng kéo thả và xoá cảnh khỏi mảng. |
| `shots[].id` | Claude | Mã ổn định (`s01`, `s02`…), không bao giờ đổi khi đổi thứ tự; cảnh mới dùng mã chưa từng dùng. |
| `shots[].title` | Claude | Tên ngắn của cảnh. |
| `shots[].narration` | Claude / app | Lời thuyết minh của cảnh (người dùng sửa được). |
| `shots[].layout` | Claude | Bố cục (`full`, `split`…). App chỉ hiển thị, không cho sửa. |
| `shots[].start`, `duration` | Claude | Giây bắt đầu và thời lượng, Claude tính từ độ dài giọng đọc. App chỉ hiển thị. |
| `shots[].media[]` | Claude / app | Ảnh/video dùng trong cảnh: `{ "file": "...", "role": "broll" }`. Người dùng thêm/đổi/bỏ; mục app thêm luôn có `role: "broll"` — Claude tự quyết vai trò và đoạn cắt (lấy đoạn hợp nhất của video dài). |
| `shots[].effect` | Claude / app | Mã hiệu ứng xuất hiện, phải có trong `effects`. |
| `shots[].frames` | Claude | `{start, mid, end}`: 3 ảnh PNG chụp từ composition HyperFrames. |
| `shots[].review.state` | app | `pending` (chưa duyệt) · `approved` (Đã duyệt) · `needs_change` (Cần sửa). |
| `shots[].review.note` | app | Ô "Muốn sửa gì?" của cảnh — yêu cầu bằng lời của người dùng. |
| `shots[].review.changed` | app (tự tính) | Mảng gồm các giá trị `narration`, `media`, `effect`, `order` — phần đã khác so với mốc. Claude **không** tự so sánh, chỉ đọc. |
| `deletedShots` | app (tự tính) | Mã các cảnh có trong mốc nhưng đã bị người dùng xoá. |
| `feedback.generalNote` | app | Ghi chú chung cho cả video. |
| `feedback.submittedAt` | app | Thời điểm bấm Gửi/Lưu (ISO). |

Claude được thêm trường riêng (ví dụ `shots[].audio` = file giọng đọc của cảnh); app giữ nguyên trường lạ khi lưu.

## Quy tắc (mục 5.7 bản thiết kế)

- **Mốc so sánh:** `storyboard.versions/v{version}.json`. Server tạo nó từ `storyboard.json` lúc mở app nếu chưa có;
  không bao giờ sửa. `changed` và `deletedShots` luôn được tính lại so với mốc này mỗi lần lưu.
- **Tự lưu:** khi app đang mở, mọi chỉnh sửa tự ghi vào `storyboard.json` (file tạm rồi đổi tên — không hỏng file).
  Vì vậy **Claude không được ghi `storyboard.json` khi app đang mở.**
- **Vòng đời:** "Gửi cho Claude" → `status: submitted`; "Lưu, làm tiếp sau" → `status: reviewing`. Cả hai đều ghi file,
  in tóm tắt, rồi tắt server. Đóng tab mà không bấm: mất tín hiệu "còn sống" quá 10 phút → server tự lưu `reviewing` và thoát.
- **Thứ tự và xoá:** `order` có trong `changed` của cảnh có vị trí khác mốc (chỉ xét các cảnh còn ở cả hai bên).
  Một cảnh có thể vừa `order` vừa `narration`… Xoá → mã vào `deletedShots`; hoàn tác → gỡ ra.
- **Ảnh cũ:** cảnh có `narration`/`media`/`effect` trong `changed` được app hiện ảnh chụp mờ, nhãn
  "Ảnh cũ — Claude sẽ chụp lại" → Claude phải chụp lại khung cho đúng những cảnh này.
- **Thời lượng:** sau khi sửa lời, app hiện "sẽ cập nhật" — Claude tính lại `duration` từ giọng mới và `start` của mọi cảnh.
- **Kéo file vào:** app copy vào `libraryDirs[0]`, không ghi đè (trùng tên → `ten-2.mp4`), giữ nguyên tên tiếng Việt.
  Ảnh thu nhỏ video nằm trong `.thumbs/` của thư viện (đừng dùng làm media).
- **Không có trong app:** sửa thời lượng, bố cục, timeline — người dùng tả trong "Muốn sửa gì?", Claude lo.
