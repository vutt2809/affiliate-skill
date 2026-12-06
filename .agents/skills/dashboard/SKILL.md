---
name: dashboard
description: "Mở giao diện web Dashboard quản lý sản phẩm, lịch đăng trực quan theo 10 khung giờ, thư viện video và trình chạy/cập nhật SKILL.md trực tiếp (mọi thao tác trên giao diện đều gọi qua skill trong .agents/skills/). Người dùng gọi /dashboard [--port 4173]."
disable-model-invocation: true
---

Yêu cầu: $ARGUMENTS

(Nếu dòng trên còn nguyên chữ `$ARGUMENTS`, yêu cầu là phần người dùng viết sau tên lệnh. Không có yêu cầu nghĩa là mở dashboard trên cổng mặc định `4173`.)

Dashboard là giao diện web chạy cục bộ (không cần cài thêm thư viện ngoài) giúp trực quan hóa toàn bộ quy trình affiliate và **gọi lại chính các skill trong `.agents/skills/`** cho mọi thao tác.

## 1. Khởi chạy Dashboard

```bash
node scripts/dashboard.mjs
```

Hoặc chỉ định cổng / địa chỉ:

```bash
node scripts/dashboard.mjs --port 4173 --host 127.0.0.1
```

Mở trình duyệt tại `http://127.0.0.1:4173`.

- Muốn chạy nền lâu dài (khi gọi từ phiên agent), kiểm tra trước xem cổng `4173` đã mở chưa; nếu chưa thì khởi động bằng `node scripts/dashboard.mjs` ở nền và báo URL cho người dùng.
- Dùng biến môi trường `SKILL_CLI` nếu muốn đổi Agent CLI (mặc định tự tìm `claude` trong `PATH` / `~/.local/bin/claude`).

## 2. Nguyên tắc hoạt động (Mọi thứ đều đi qua Skill)

- **Trực quan hóa tươi 100% từ ổ đĩa:** mỗi lần tải/làm mới, server đọc trực tiếp `products.json`, `products/<slug>/research.md`, `lich-dang.json`, `channels.config.mjs`, `videos/*/script.json`, `characters/*/character.mjs`, `.cache/flow-accounts.json` và toàn bộ `.agents/skills/*/SKILL.md`.
- **Lưới lịch đăng trực quan + Kéo thả đổi lịch:** hiển thị đầy đủ các khung giờ của kênh trong `channels.config.mjs` (10 khung giờ `08:00` → `20:00` + hàng `Ngoài giờ`) theo từng ngày, tách rõ trạng thái (**Đã đăng**, **Đã lên lịch**, **Nháp / Đang đăng**, **Đề xuất video**, **Slot trống**, **Lỗi**). Người dùng có thể **kéo thả trực tiếp** bài đang chờ đăng (cả ở khung giờ cố định lẫn hàng Ngoài giờ) sang ô trống để dời giờ, thả lên bài chờ đăng khác để **hoán đổi khung giờ**, hoặc kéo video sẵn sàng vào ô trống để lên lịch (`POST /api/schedule/move` chạy `publish.mjs reschedule|swap|schedule` đồng bộ thẳng lên Zernio + ghi log `/dang-video` vào Console, hoặc bật chế độ `🤖 Qua AI` để ủy quyền cho AI Agent).
- **Mọi thao tác đều chạy Skill:** các nút Thêm link (`/them-link`), Tạo video (`/lam-video-aff`, `/lam-nhieu-video-aff`), Lên lịch / Hủy / Đồng bộ / Đánh dấu gắn giỏ (`/dang-video`), Kiểm tra credit (`/tai-khoan-flow`) đều gửi yêu cầu tới `POST /api/skills/:name/run` để chạy skill tương ứng và truyền trực tiếp log thực thi (SSE) về khung **Live Console** ở chân trang.
- **Tự làm mới:** ngay khi một job skill kết thúc thành công, Dashboard tự cập nhật lại toàn bộ trạng thái mới nhất.

## 3. Cập nhật Skill liên tục ngay trên Dashboard

1. Vào tab **⚡ Skills & Console** trên giao diện.
2. Chọn bất kỳ skill nào ở danh sách bên trái (đọc trực tiếp từ `.agents/skills/<name>/SKILL.md`).
3. Chỉnh sửa hướng dẫn/quy tắc trong khung soạn thảo và bấm **Lưu Skill** (`PUT /api/skills/:name`, có kiểm tra YAML frontmatter `name:` và `description:`).
4. Mọi lần chạy tiếp theo (từ Dashboard hay từ terminal) sẽ lập tức đọc phiên bản `SKILL.md` mới nhất.
