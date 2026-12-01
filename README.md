# affiliate-skill

Bộ skill (Claude Code / Codex) làm video affiliate TikTok Shop: dán link sản phẩm → AI tìm hiểu và viết kịch bản → Google Flow tạo clip → SaydiVoice lồng giọng (style motion) → ffmpeg ghép, phụ đề, nhạc → lên lịch đăng qua Zernio. Cách chạy chi tiết cho AI: [AGENTS.md](AGENTS.md). Kế hoạch: [PLAN.md](PLAN.md). Cách viết kịch bản: [docs/kich-ban.md](docs/kich-ban.md).

Bản này đã được gỡ dữ liệu cá nhân của người làm trước. Bạn cần điền phần của mình theo danh sách dưới đây.

## Yêu cầu

Node 22+, `ffmpeg` và `ffprobe`, Google Chrome (đặt `CHROME_PATH` nếu không ở chỗ mặc định).

```bash
npm install
npm test
```

## Điền thông tin của bạn (làm một lần)

| # | Việc | Ở đâu |
|---|---|---|
| 1 | Chép `.env.example` thành `.env`, điền key Zernio và key hoặc token SaydiVoice | `.env` (không bao giờ commit) |
| 2 | Nhân vật Vũ Kay đã có ảnh `portrait.png` và tủ đồ gợi ý; cần điền câu cửa miệng (`[ĐIỀN …]`) và xem lại các mục ghi "gợi ý" | `characters/vukay/character.mjs` (thư mục này bị gitignore, chỉ nằm trên máy bạn) |
| 3 | Đăng nhập các tài khoản Google của bạn, rồi dán các dòng do lệnh in ra | `node scripts/flow.mjs login`, `node scripts/flow.mjs credits`, dán vào `affiliate.local.mjs` (chép từ `affiliate.local.example.mjs`; file này không commit) |
| 4 | Kết nối TikTok @vukaykhampha trong Zernio (YouTube đang ẩn), rồi dán id tài khoản vào `channels.local.mjs` (chép từ `channels.local.example.mjs`; không commit); tên kênh, số video, giờ đăng sửa trong `channels.config.mjs` | `node scripts/publish.mjs accounts` |
| 5 | Đổi câu mở/đóng và slogan cho giọng motion | `voice.config.mjs` → `personas.genz_hype` |
| 6 | Chép logo kênh (PNG nền trong suốt, vuông) vào `assets/logo.png` và bỏ comment dòng `logo` | `assemble.logo` trong `affiliate.config.mjs` |
| 7 | Bỏ nhạc nền mp3 vào `assets/music/` (xem README trong thư mục) và tiếng hiệu ứng `laugh-*.mp3` vào `assets/sfx/` | tuỳ chọn, thiếu thì video không có nhạc/tiếng cười |
| 8 | Xem lại luật nội dung (từ cấm, CTA) cho hợp kênh của bạn | `rules.config.mjs` |

Lint từ chối kịch bản nếu nhân vật còn dấu `[ĐIỀN …]` hoặc chưa có `portrait.jpg`, nên chưa điền thì không tốn credit Flow.

## Dùng Muse (muse.ai) thay cho Google Flow (tuỳ chọn)

Muse tạo clip dọc 9:16 dài 10 giây, có tiếng Việt khớp môi. Đăng nhập một lần (tự bạn đăng nhập, script không nhập mật khẩu):

```bash
node scripts/muse.mjs login
node scripts/muse.mjs check
```

Làm video bằng Muse: `node scripts/new-video.mjs <sản phẩm> --provider muse`, rồi `/lam-video-aff` như bình thường. Video Muse dài 10/20/30 giây. Bạn có thể xoá `MUSE_USERNAME` và `MUSE_PASSWORD` khỏi `.env`: không dùng tới.

## Dùng

Trong Claude Code, gõ:

- `/them-link <link TikTok Shop>`: nhập link và tìm hiểu sản phẩm
- `/lam-video-aff <slug|link> [style] [15|30s]`: làm một video
- `/lam-nhieu-video-aff`: làm theo lô
- `/dang-video`: lên lịch đăng
- `/tai-khoan-flow`: xem credit, thêm tài khoản Google Flow

## Lưu ý

- Repo này **công khai**: email Google, id tài khoản Zernio, key và token nằm trong `*.local.mjs` và `.env`, đều bị gitignore. Đừng đưa chúng vào file được commit (`affiliate.config.mjs`, `channels.config.mjs`).

- Thư mục `videos/`, `products/`, `products.json`, `lich-dang.json` nằm ngoài git. `lich-dang.json` là sổ chống đăng trùng nên nên sao lưu.
- Chỉ dùng khuôn mặt của chính bạn hoặc người đã đồng ý làm ảnh nhân vật.
- Tự động hoá giao diện Google Flow có thể trái điều khoản của Google; cân nhắc trước khi chạy hàng loạt.
- Một số đoạn code có ghi nguồn gốc ở đầu file (`scripts/publish.mjs`, `scripts/lib/saydi.mjs`, `scripts/flow-page/`); giữ nguyên các dòng đó.
