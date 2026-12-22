# Storyboard

App chạy trên máy để duyệt và sửa `storyboard.json` trước khi Claude Code dựng video HyperFrames.
Chỉ dùng Node.js (≥ 18), không cần cài thêm gói nào.

## Chạy kiểm thử

```
npm test
```

## Cách dùng

Cài skill cho Claude Code (chạy lại mỗi khi sửa `skill/`):

```
powershell -ExecutionPolicy Bypass -File scripts/install-skill.ps1
```

Sau đó chỉ cần nhờ Claude Code "dựng video" — skill `storyboard` tự mở app bằng
`node server/server.js "<thư mục dự án video>"`. Thử ngay với dự án mẫu: `node server/server.js example`
(app tự lưu vào `example/storyboard.json` — nên thử trên bản sao).
