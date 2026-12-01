---
name: tai-khoan-flow
description: "Quản lý tài khoản Google Flow dùng để tạo video: xem credit còn lại, giờ reset và số clip làm được của từng tài khoản (/u/0, /u/1… trong Chrome), đọc lại credit, thêm/tắt tài khoản, đặt lại trạng thái. Người dùng gọi /tai-khoan-flow [yêu cầu] (Codex: $tai-khoan-flow …)."
disable-model-invocation: true
---

Yêu cầu: $ARGUMENTS

(Nếu dòng trên còn nguyên chữ `$ARGUMENTS`, yêu cầu là phần người dùng viết sau tên lệnh. Không có yêu cầu thì xem trạng thái.)

Tài khoản khai báo trong `flow.accounts` của `affiliate.config.mjs`, gồm `label`, `email`, `authuser`, `enabled` và `dailyLimit` (tuỳ chọn).

Chế độ mặc định `browser: 'auto-profile'` dùng một Chrome profile riêng (`~/.affiliate-skill/profiles/auto`) chứa mọi tài khoản. Script tự mở Chrome này ở chế độ headless (không hiện cửa sổ) và tự tắt, không có popup "Allow remote debugging". Mỗi tài khoản là một số `/u/N/` (`flow.google.com/u/1/` là tài khoản Google thứ 2 đăng nhập trong profile). Credit, giờ reset và số `/u/` thật được lưu trong `.cache/flow-accounts.json`. Script cập nhật file này mỗi lần dùng tài khoản (trước và sau mỗi clip). Tài khoản đã biết hết credit thì không được mở lại cho tới giờ reset.

**Không bao giờ nhập mật khẩu Google hay giải CAPTCHA thay người dùng.**

- **Xem trạng thái**: `node scripts/flow.mjs accounts`. Lệnh này chỉ đọc bộ nhớ, không mở Flow. Báo dạng bảng: tài khoản, `/u/`, credit, khoảng bao nhiêu clip, giờ reset, đọc lúc nào, trạng thái. Ý nghĩa trạng thái:
  - `out_of_credit`: chờ tới giờ reset
  - `needs_login`: tài khoản không còn đăng nhập trong profile (`node scripts/flow.mjs login`)
  - `cooldown`: đang nghỉ sau lỗi
  - `limit`: đã đủ `dailyLimit`
- **Đọc lại credit** (người dùng hỏi số mới nhất, vừa nạp credit, hoặc số liệu đã cũ): `node scripts/flow.mjs credits`. Lệnh mở lần lượt `/u/0/`, `/u/1/`… trong một cửa sổ Chrome nền, mất khoảng 15 giây mỗi tài khoản. Nó tự sửa `/u/` nếu thứ tự tài khoản trong Chrome đã đổi, và in sẵn dòng cấu hình cho tài khoản chưa khai báo.
- **Đăng nhập / thêm tài khoản**: người dùng chạy `node scripts/flow.mjs login`. Cửa sổ Chrome của profile `auto` hiện ra ở trang đăng nhập Google; người dùng tự đăng nhập từng tài khoản (ảnh đại diện → Thêm tài khoản) rồi đóng cửa sổ. Lệnh tự đọc lại `/u/` và credit, và in dòng cấu hình cho tài khoản chưa khai báo để dán vào `flow.accounts`.
- **Tắt / bật một tài khoản**: đặt `enabled: false` / `true`.
- **Hết lỗi / đã nạp credit**: `node scripts/flow.mjs reset <label>`, rồi `credits`.
- Chế độ `browser: 'user-chrome'` (Chrome người dùng đang mở): cần bật `chrome://inspect/#remote-debugging`, và Chrome hỏi Allow mỗi lần script kết nối. Chỉ dùng khi người dùng muốn.
- **Đổi cách chọn tài khoản**: `rotation` có 3 giá trị: `most-credits` (mặc định), `least-used`, `round-robin`.
- **Đổi ước tính credit/clip**: `creditsPerClip`. Script cũng tự học số thật sau mỗi clip.
- Chế độ `browser: 'profiles'` (profile Chrome riêng từng tài khoản) thì dùng `node scripts/flow.mjs login <label>` và `check <label>`.

Nhắc người dùng khi phù hợp: dùng nhiều tài khoản miễn phí để cộng dồn credit trái điều khoản của Google và có thể bị khoá cùng lúc.
