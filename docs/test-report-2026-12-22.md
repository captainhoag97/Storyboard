# Báo cáo kiểm thử độc lập — App Storyboard (22/12/2026)

Người kiểm thử: Claude (Opus 5.5), chưa từng biết dự án, chỉ đọc README.md, `skill/storyboard/SKILL.md`, `schema.md`,
`effects.json` và mã nguồn. Không đọc `.superpowers/`.

## 1. Đã kiểm thử những gì

Môi trường: Windows 10, Node 24, ffmpeg có trên PATH. Dự án thử là bản sao `example/` vào thư mục có dấu và dấu cách
(`…\scratchpad\Dự án thử nghiệm`, `…\Dự án 2`). Chạy server nền đúng lệnh trong SKILL.md (thêm `--no-open` để dùng
trình duyệt tích hợp thay cho trình duyệt mặc định). Giao diện dùng thật trong trình duyệt (bấm, gõ, kéo thả, tải file).

| Hạng mục | Kết quả |
|---|---|
| Mở app, đọc `STORYBOARD_URL` từ output nền | Đạt |
| Sửa lời thuyết minh → "Ảnh cũ — Claude sẽ chụp lại", "Thời lượng: sẽ cập nhật" | Đạt |
| Sửa lời rồi tải lại trang ngay (< 0,8 s) | Đạt — `pagehide` + keepalive vẫn lưu |
| Kéo thả đổi thứ tự cảnh | Đạt — `order` đúng |
| Đổi hiệu ứng, ô xem thử | Đạt |
| Xoá cảnh, Hoàn tác | Đạt |
| Xoá **hết** cảnh | Giao diện hiện "Chưa có cảnh nào."; chỉ hoàn tác được cảnh xoá cuối (xem Gợi ý) |
| Thư viện: ảnh, video (ffmpeg tạo ảnh thu nhỏ), xem video khi rê chuột | Đạt |
| Tải lên file `.txt` | Đạt — "Chỉ nhận ảnh hoặc video." |
| Tải lên tên lạ `Ảnh hội nghị (1) #2 & 100%.jpg`, tên trùng `anh-1.jpg` → `anh-1-2.jpg` | Đạt |
| Tải lên `.bmp`, `.heic` | **Lỗi 2** |
| Lời rất dài (24 000 ký tự), ghi chú chung rất dài | Đạt, không vỡ bố cục |
| Nhạc nền: nghe thử, đổi, dừng | Đạt |
| Xem phiên bản cũ (v1 khi đang ở v2) — chỉ xem, khoá sửa, không gửi bản cũ | Đạt |
| Bấm Gửi hai lần / nhấp đúp | Đạt — nút khoá ngay lần đầu, một `STORYBOARD_DONE` |
| Hai tab cùng mở | Tab cũ báo "đang mở ở tab khác" khi lưu, nhưng **vẫn Gửi được** → **Lỗi 1** |
| Đóng tab | Đạt (không lưu từ tab đã bị dừng) |
| Màn hình thấp 1093×530 (laptop 1366×768, phóng 125%) | **Lỗi 4** |
| Chữ trên giao diện | Toàn bộ tiếng Việt, dễ hiểu |

**Vai Claude Code (vòng 1 → vòng 2):** sau Gửi, output có tóm tắt + `STORYBOARD_DONE submitted`. Làm đúng từng chữ bước 5:
s02 (`narration`) tạo lại giọng, s03 (`effect`) đổi hiệu ứng, s04 (`needs_change` + ghi chú) làm lại, s05 (chỉ `order`)
chỉ dời chỗ, s01 không đụng. Ghi v2 (cảnh làm lại → `pending`, ảnh `-v2-`), chép `storyboard.versions/v2.json`,
mở lại app; app hiện "Storyboard v2 (hiện tại)". Duyệt tất cả + Gửi → tóm tắt `Cần sửa: 0 | Đã duyệt: 5/5` →
bước 4 dẫn thẳng tới bước 6 (render), **không lặp**. Nhưng ở vòng 2 có thêm ghi chú chung thì nó bị bỏ qua → **Lỗi 3**.

`npm test`: trước khi sửa 20/20 đạt; sau khi sửa 21/21 đạt (thêm 1 test, mở rộng 2 test; 3 test này đều hỏng trên mã cũ).

## 2. Lỗi tìm thấy

Tất cả đã sửa trong commit `c434f06`.

### Lỗi 1 — Tab cũ gửi đè bản mới hơn (mức: trung bình–cao)
- **Cách tái hiện:** mở app ở tab A, mở cùng URL ở tab B (rất dễ xảy ra: server tự mở trình duyệt **và** Claude đưa URL
  để bấm). Sửa ở B (ví dụ ghi chú chung). Bấm "Gửi cho Claude" ở A.
- **Hậu quả:** `/api/finish` không kiểm tra `rev` → nội dung của tab A ghi đè, mất chỉnh sửa ở B mà không báo gì.
- **Sửa:** trang gửi `rev` cùng `finish`; server trả 409 nếu `rev` ≤ bản đã lưu. Khi bị dừng ("đang mở ở tab khác" hoặc
  "App đã tắt"), trang khoá các nút dưới cùng. Test: `finish từ tab cũ … ⇒ 409`. Đã kiểm lại trong trình duyệt.

### Lỗi 2 — Tải lên được file mà thư viện không hiện (mức: trung bình)
- **Cách tái hiện:** kéo vào ảnh `.bmp` (trang chấp nhận) hoặc `.heic`/`.tiff` (khớp `image/*`).
- **Hậu quả:** file được chép vào thư viện và gắn vào cảnh, nhưng không có trong danh sách thư viện (server chỉ liệt kê
  png/jpg/jpeg/gif/webp), `.bmp` trả về `application/octet-stream`; người dùng không chọn lại được.
- **Sửa:** server chỉ nhận đuôi ảnh/video mà thư viện liệt kê (thêm `.bmp`), trả lỗi tiếng Việt; trang hiện nguyên lỗi
  đó ("Tải lên lỗi: ảnh.heic — Chỉ nhận ảnh (jpg, png, webp, gif, bmp) hoặc video …"). Test mở rộng trong test upload.

### Lỗi 3 — Ghi chú chung bị bỏ qua khi mọi cảnh đã duyệt (mức: trung bình)
- **Cách tái hiện:** duyệt tất cả, gõ ghi chú chung "Nhạc nền nhỏ lại", Gửi.
- **Hậu quả:** điều kiện bước 4/bước 6 của SKILL.md không nhắc `feedback.generalNote` → Claude render ngay, bỏ ghi chú.
  Tóm tắt in ra cũng không cho thấy có ghi chú.
- **Sửa:** SKILL.md bước 4 và 6 thêm điều kiện `generalNote` rỗng (và `shots` không rỗng); bước 5.6 nói rõ khi đã làm theo
  ghi chú chung mà không phải làm lại cảnh nào. Tóm tắt (`summarize`) thêm "Có ghi chú: <mã cảnh>" và "Có ghi chú chung".
  Đã chạy lại `scripts/install-skill.ps1`. Test mở rộng `summarize`.

### Lỗi 4 — Màn hình thấp ép mất khung chỉnh sửa (mức: trung bình)
- **Cách tái hiện:** cửa sổ 1093×530 (laptop 1366×768 phóng 125%, rất phổ biến trên Windows 10).
- **Hậu quả:** khung bên phải chỉ còn ô lời thuyết minh; nút Duyệt/Cần sửa, "Muốn sửa gì?" bị giấu trong vùng cuộn rất nhỏ;
  người không rành máy dễ không thấy.
- **Sửa (CSS):** khung chính tối thiểu 400 px, đầu/dải cảnh/chân trang không bị co, màn hình thấp thì ảnh dải cảnh nhỏ
  lại; trang cuộn thay vì ép. Đã kiểm lại ở 1093×530 và 1024×768.

### Lỗi 5 — Gửi video không còn cảnh nào (mức: thấp)
- **Cách tái hiện:** xoá hết cảnh rồi Gửi.
- **Hậu quả:** điều kiện "mọi cảnh approved" đúng một cách rỗng → theo SKILL.md có thể đi tới render video rỗng.
- **Sửa:** trang hỏi lại "Video không còn cảnh nào. Vẫn gửi cho Claude?"; SKILL.md bước 6: `shots` rỗng → không render,
  hỏi người dùng.

Ghi chú phụ: `server/server.js` trước đây nằm trong git với xuống dòng CRLF dù `.gitattributes` đặt `eol=lf`; commit sửa
lỗi đã chuẩn hoá về LF (diff của file trông lớn, thay đổi thật chỉ vài dòng — xem `git diff --ignore-cr-at-eol`).

## 3. Chỗ tài liệu chưa rõ / phải đoán

- README: `node server/server.js example` ghi thẳng vào `example/` — đã có lời nhắc "nên thử trên bản sao" nhưng nên
  đưa lệnh chép sẵn.
- SKILL.md bước 3 nói "server tự mở trình duyệt" và cũng bảo Claude gửi URL cho người dùng → dễ thành hai tab (Lỗi 1).
- Quy ước tên ảnh chụp `frames/<id>-v<N>-start.png` không khớp dự án mẫu (`frames/s01-start.png`). Không sai chức năng
  nhưng làm người đọc phân vân. Không sửa `example/` vì không phải lỗi.
- Tóm tắt in ra không có nhạc nền đổi; SKILL.md đã bảo Claude tự so `music.file` với mốc — đúng, nhưng phải đọc kỹ mới thấy.
- Bước 5: cảnh chỉ `order` mà vẫn `pending` (chưa duyệt) thì sang vòng sau vẫn `pending` → app mở lại; đúng theo quy tắc
  nhưng không nói rõ là chủ ý.
- `review.changed` gắn `order` cho cả các cảnh chỉ bị đẩy chỗ (một cảnh kéo lên đầu → cả 3 cảnh có `order`). Đúng theo
  schema, Claude không làm gì thừa (chỉ dời), nhưng tóm tắt trông như người dùng đã đổi nhiều cảnh.

## 4. Gợi ý (thiết kế, chưa sửa)

1. Xoá nhầm nhiều cảnh: chỉ hoàn tác được cảnh cuối, sau 10 giây mất luôn; người dùng không khôi phục được từ bản cũ
   (bản cũ chỉ xem). Có thể thêm "Khôi phục cảnh đã xoá" hoặc hàng đợi hoàn tác.
2. Màu viền dải cảnh (xám/xanh/cam) không có chú thích; nên thêm chú thích nhỏ "Chưa duyệt · Đã duyệt · Cần sửa".
3. Tải lại trang luôn quay về cảnh 1 (mất cảnh đang chọn).
4. Màn hình "Đã gửi" có thể nói thêm "Quay lại cửa sổ Claude để xem tiếp".
5. Ô "Muốn sửa gì?" không có nhãn cho trình đọc màn hình (tên lấy từ placeholder).
6. Không giới hạn dung lượng tải lên; video rất lớn sẽ chép chậm mà không có thanh tiến trình.

## 5. Không kiểm thử được

- Render HyperFrames, `npx hyperframes snapshot/lint/check`, tạo giọng ElevenLabs/VietNeu (theo yêu cầu không chạy).
- Trình duyệt mặc định do server tự mở (`cmd /c start`) — đã dùng `--no-open` và trình duyệt tích hợp.
- Kéo file thật từ Explorer vào hộp thoại (thay bằng ô chọn file và gọi hàm tải lên trong trang); hộp thoại `confirm()`
  xoá cảnh được giả lập trả lời "OK".
- Tự lưu sau 10 phút bỏ dở và máy ngủ — chỉ có test tự động với thời gian rút ngắn.
- Thư viện nằm ngoài dự án / ổ mạng, thư viện chỉ đọc thật, file hàng GB.
- Firefox/Edge cũ; màn hình cảm ứng.
