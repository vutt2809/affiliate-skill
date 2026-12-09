# Hồ sơ Bàn giao & Kiến trúc Dự án `affiliate-skill` (Dành cho AI Agent trên mọi máy)

> **Mục đích tài liệu:** Giúp bất kỳ AI agent nào (Claude Code, Antigravity `agy`, Codex, Cursor…) trên một máy khác hoặc phiên làm việc mới nắm trọn kiến trúc, quy ước, luật chống gậy TikTok Shop, luồng Telegram ↔ VPS ↔ Worker ↔ Google Flow / Muse, và cách cài đặt / vận hành / gỡ lỗi mà **không cần dò lại lịch sử chat cũ**.
>
> **Tài liệu liên quan:**
> - Luật & bản đồ ngắn gọn (agent tự nạp khi mở repo): [AGENTS.md](../AGENTS.md) (`CLAUDE.md` trỏ tới `@AGENTS.md`)
> - Hướng dẫn viết kịch bản, 8 công thức Hook, phủ định giá mở, `chot_don`, `tvc`: [docs/kich-ban.md](kich-ban.md)
> - Lịch sử quyết định & thiết kế ban đầu: [PLAN.md](../PLAN.md)
> - 9 skill thực thi: `.agents/skills/<tên>/SKILL.md` (symlink tại `.claude/skills/<tên>`)

---

## 1. Tổng quan & Kiến trúc 3 tầng

`affiliate-skill` là hệ thống tự động hóa sản xuất và lên lịch đăng video affiliate TikTok Shop cho kênh **Vũ Kay Khám Phá** (`@vukaykhampha`).

```text
[Người dùng trên Telegram]
   │  Forward link TikTok Shop (+ /set-ai, /start, /queue, /lich, /giohang)
   ▼
[Tầng 1: VPS Bot — vps-bot/ trên vps-edu (https://aff.vukay.cloud)]
   │  Node.js + SQLite (node:sqlite) + systemd affiliate-bot.service
   │  Lưu hàng đợi jobs, cấu hình AI mặc định (settings.ai_config), snapshot lịch/giỏ
   ▼  Long-poll HTTP + Bearer auth (WORKER_SHARED_SECRET)
[Tầng 2: Local Worker & Dashboard — trên máy làm việc]
   │  • scripts/worker.mjs (daemon nhận job từ VPS, gọi AI CLI chạy /auto-pipeline,
   │    gửi heartbeat, upload check.jpg + thumbnail.jpg và snapshot về VPS)
   │  • scripts/dashboard.mjs + scripts/dashboard-ui/ (Web UI http://localhost:4173)
   ▼  Spawn AI CLI (SKILL_CLI: agy hoặc claude) chạy .agents/skills/auto-pipeline/SKILL.md
[Tầng 3: Pipeline 3 bước trên máy local]
   1. /them-link      → scripts/links.mjs (fetch TikTok Shop, lọc sao/review/lượt bán, lọc ảnh sạch, viết research.md)
   2. /lam-video-aff  → new-video.mjs → viết script.json → lint.mjs → make.mjs:
                        • Tạo clip: Google Flow (Veo 3.1 Fast/Lite, Omni 1.2) hoặc Muse AI (muse.ai)
                        • Soát lời thoại: faster-whisper local (scripts/dialogue.mjs + transcribe.py)
                        • Hậu kỳ: assemble.mjs (ffmpeg, phụ đề PNG, thẻ giỏ hàng 3D, logo nhân vật, thumbnail KHÔNG giá)
   3. /dang-video     → Cổng kiểm định auto_with_gate → scripts/publish.mjs (Zernio API,
                        10 khung giờ/ngày, tràn ngày 30 ngày, cách sản phẩm 7 ngày, đăng xong xóa thư mục video)
```

---

## 2. Thiết lập trên máy mới (Multi-Machine Onboarding)

### 2.1. Công cụ bắt buộc trên máy
1. **Node.js ≥ 22** (bắt buộc vì dùng `node:sqlite` built-in và Playwright; trên WSL hiện dùng Node **v24.18.0** qua NVM — **tránh** `/usr/bin/node` v18 mặc định của Ubuntu).
2. **Google Chrome / Chromium** thật trên máy (Playwright kết nối qua CDP với profile riêng `~/.affiliate-skill/profiles/auto` để Google/Muse/TikTok không chặn đăng nhập).
3. **`ffmpeg` và `ffprobe`** trong `PATH`.
4. **`uv`** (tuỳ chọn, rất nên có): chạy `scripts/transcribe.py` (faster-whisper local, tự tải model về `~/.affiliate-skill/models`) để soát lỗi lời thoại và căn mốc thời gian phụ đề/CTA. Không có `uv` thì hệ thống tự bỏ qua bước soát thoại.
5. **AI CLI** để Local Worker / Dashboard chạy skill: `claude` (Claude Code) hoặc `agy` (Antigravity CLI). Chọn qua biến `SKILL_CLI` trong `.env` (mặc định tìm theo thứ tự `claude` → `agy` → `codex`).
6. Cài dependencies:
   ```bash
   npm install
   npm test   # Kiểm tra nhanh toàn bộ 156 unit tests (không tốn credit/token)
   ```

### 2.2. Các file bí mật & cấu hình riêng của từng máy (KHÔNG BAO GIỜ COMMIT)
Repo GitHub là công khai. Mọi thông tin nhạy cảm nằm trong các file bị `.gitignore`:

| File local | File mẫu | Nội dung cần điền |
|---|---|---|
| `.env` | `.env.example` | `ZERNIO_API_KEY`, `SAYDI_API_KEY` / `SAYDI_REFRESH_TOKEN` (nếu dùng voiceover), `VPS_BOT_URL=https://aff.vukay.cloud`, `WORKER_SHARED_SECRET`, `VPS_SSH_HOST=vps-edu`, `SKILL_CLI=agy` (hoặc `claude`) |
| `affiliate.local.mjs` | `affiliate.local.example.mjs` | Mảng `flow.accounts: [{label, email, authuser, enabled}]` |
| `channels.local.mjs` | `channels.local.example.mjs` | `channels[].accounts` chứa `accountId` Zernio (lấy bằng `node scripts/publish.mjs accounts`) |
| `vps-bot/.env` (trên VPS `/srv/affiliate-bot/.env`) | `vps-bot/.env.example` | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ALLOWED_USER_IDS`, `TELEGRAM_PAIR_CODE`, `WORKER_SHARED_SECRET`, `TELEGRAM_MODE`, `PUBLIC_BASE_URL` |

### 2.3. Đăng nhập phiên trình duyệt 1 lần (Profile `~/.affiliate-skill/profiles/auto`)
Mọi nguồn trình duyệt (Google Flow, Muse AI, TikTok Shop research) dùng chung một Chrome profile `auto`. **Agent tuyệt đối không nhập mật khẩu hay giải CAPTCHA hộ** — người dùng tự đăng nhập 1 lần:
- **Google Flow:** `node scripts/flow.mjs login` → đăng nhập các tài khoản Google (thêm nhiều tài khoản bằng ảnh đại diện → *Thêm tài khoản*), sau đó chạy `node scripts/flow.mjs credits`.
  - **Quan trọng:** Với mỗi tài khoản Google Flow mới dùng lần đầu, mở 1 project trên Flow, tải thử 1 ảnh bất kỳ lên và bấm **"Tôi đồng ý"** ở hộp thoại 1 lần *"Quyền sử dụng hình ảnh này"* (`rights to use this image`). Nếu bỏ qua bước này, lần tạo clip đầu tiên sẽ bị chặn ở bước upload ảnh.
- **Muse AI:** `node scripts/muse.mjs login` (đăng nhập tại `https://muse.ai`), kiểm tra bằng `node scripts/muse.mjs check`.
- **TikTok Shop (để fetch trang sản phẩm ít bị CAPTCHA):** `node scripts/login.mjs auto https://www.tiktok.com/login`.

### 2.4. Lưu ý đặc thù khi dùng Antigravity CLI (`agy`) trên Linux/WSL
- Nếu `~/.zshrc` có định nghĩa hàm shell `agy` để mở app desktop Antigravity 2.0, khi cần thao tác với CLI thật hãy gọi thẳng đường dẫn binary `~/.local/bin/agy` (hoặc `command agy`):
  - Xem hạn mức quota: `~/.local/bin/agy usage`
  - Đổi tài khoản `agy` khi hết quota tuần: chạy `~/.local/bin/agy` → gõ `/logout` → thoát → mở lại `~/.local/bin/agy` để đăng nhập tài khoản khác (độc lập hoàn toàn với tài khoản Google Flow/Muse trong Chrome profile `auto`, không cần restart Worker).

---

## 3. Bản đồ File & Thành phần quan trọng

### 3.1. Cấu hình chính (đọc để hiểu, chỉ sửa khi người dùng yêu cầu)
- [affiliate.config.mjs](../affiliate.config.mjs): cấu hình video 1080×1920 30fps, `styles`, `styleOptions.chot_don`, `flow` (trình duyệt `auto-profile`, chống spam `restSecondsBetweenGenerations: 30`, bảng `flow.models` cho `veo-fast`/`veo-lite`/`omni`), `provider` mặc định (`muse`), `muse` (`clipSeconds: 10`, `trimEndSeconds: 0.45`), `speech` (Whisper `small`), `assemble` (`logo`, `ctaArrow`, `effects`, `hookBanner`, `thumbnailPrice: false`, `videoPrice: false`, `thumbnail.coverIntroSeconds: 0.1`).
- [rules.config.mjs](../rules.config.mjs): toàn bộ luật kiểm duyệt — `forbidWords`, `forbidOffPlatform`, `bannedPhrases`, `forbidVisual`, `forbidClaims`, `maxCartMentions: 1`, `allowedCta`, tốc độ lời thoại theo provider/model/style, `hook` (rõ tên sản phẩm & chống mở đầu khó hiểu), `forbidPriceInText: true`, `priceLadder`, `variety` (chống video trùng lặp), `productQuality` (`minRating: 4.3`, `minReviews: 10`, `minSold: 50`), và 3 bộ `coreRules` (`coreRules`, `coreRulesBroll`, `coreRulesProductOnly`).
- [channels.config.mjs](../channels.config.mjs): kênh `vukaykhampha` (**Vũ Kay Khám Phá**, TikTok `@vukaykhampha`), đăng 10 khung giờ/ngày (`08:00, 09:00, 10:00, 12:00, 13:00, 15:30, 17:00, 18:00, 19:30, 20:00`), `productGapDays: 7`, `cleanupAfterPublish: 'all'`, `hashtags: ['#vukaykhampha', '#vukayreview', '#daocaorau']`, `maxHashtags: 8`.
- [voice.config.mjs](../voice.config.mjs): cấu hình SaydiVoice cho các style lồng tiếng (`motion`, `tvc`).

### 3.2. Nhân vật & Tài sản thương hiệu
- **`vukay`** (`characters/vukay/character.mjs`, `portrait.png`, logo `assets/logo-nam.png`): Nam — ưu tiên công nghệ, điện tử, gia dụng, dụng cụ sửa chữa, tẩy rửa, BBQ/dã ngoại, đồ nam.
- **`be-heo`** (`characters/be-heo/character.mjs`, `portrait.jpg`, logo `assets/logo-nu.png`): Nữ — ưu tiên làm đẹp, mỹ phẩm, chăm sóc da/tóc, đồ bếp xinh, đồ trang trí/decor, phong thủy trang trí, thời trang/phụ kiện nữ.
- Nhạc nền: `assets/music/` (đặt tên tiền tố `funny-`, `upbeat-`, `chill-`, `epic-`, `sad-`, `mystery-` + `credits.json`).

### 3.3. Danh sách 9 Skills (`.agents/skills/*/SKILL.md`)
1. `auto-pipeline`: Nhạc trưởng trọn gói 1 link TikTok Shop (dùng cho Telegram Worker & Dashboard) — bắt buộc đọc và đi qua đúng 3 skill: `them-link` → `lam-video-aff` → `dang-video`, kết thúc bằng dòng `PIPELINE_RESULT: {...}`.
2. `them-link`: Thêm link, fetch trang TikTok Shop, lọc chất lượng (`rating`/`review`/`sold`), phân loại/làm sạch ảnh (`images.json`), viết `products/<slug>/research.md`.
3. `lam-video-aff`: Viết `script.json` 1 video review, chạy `lint.mjs`, `make.mjs`, soi `check.jpg` & `thumbnail.jpg`.
4. `lam-nhieu-video-aff`: Làm theo lô nhiều sản phẩm, xoay style/hook/concept chống trùng lặp.
5. `lam-nhieu-video-tvc`: Tạo clip TVC nguồn (`scripts/tvc.mjs`) và chèn 2–4s vào video có nhân vật (`tvcInsert`).
6. `lam-nhieu-video-chot-don`: Style `chot_don` (3 clip 10s cắt theo lời còn 25–30s, không phụ đề, 3–4 đoạn B-roll `tvcInserts`, bắt buộc ảnh `outfit.mjs`, xoay 5 trục `pose/persona/opening/setting/hook`).
7. `dang-video`: Lên lịch đăng qua Zernio (`scripts/publish.mjs`), quản lý `lich-dang.json` / `lich-dang.md`, đánh dấu gắn giỏ (`cart`).
8. `tai-khoan-flow`: Quản lý tài khoản Google Flow, đọc credit (`flow.mjs credits`), xử lý lỗi cooldown/login.
9. `dashboard`: Khởi chạy và sử dụng Web Dashboard local (`npm run dashboard`, `http://localhost:4173`).

---

## 4. Nguồn AI tạo video & Điều khiển đổi AI qua Telegram (`/set-ai`)

### 4.1. Các chế độ AI được hỗ trợ

| Lệnh Telegram `/set-ai` | `provider` | `flowModel` | `flowMode` | Clip / Thời lượng | Chi phí dự kiến | Ghi chú |
|---|---|---|---|---|---|---|
| `/set-ai muse` (hoặc `muse 30`) | `muse` | `null` | `null` | 10s/clip · **20s** (2 clip) hoặc 30s | Miễn phí | Nối `last-frame-1.jpg` cho clip 2; có cắt đuôi cười `trimEndSeconds: 0.45` |
| `/set-ai flow` hoặc `/set-ai veo` | `flow` | `veo-fast` | `frames` (Khung hình) | 8s/clip · **24s** (3 clip) | ~20 credit/clip (~60/video) | Đúng chuẩn `Video · Khung hình · 9:16 · Veo 3.1 - Fast · x1 · 8s`. Tự fallback sang `veo-lite` nếu Google gỡ `Veo 3.1 - Fast` sau 07/12/2026 |
| `/set-ai flow 16` hoặc `/set-ai veo 16` | `flow` | `veo-fast` | `frames` | 8s/clip · **16s** (2 clip) | ~40 credit/video | Nhanh, tiết kiệm hơn bản 24s |
| `/set-ai veo-lite` (hoặc `veo-lite 16`) | `flow` | `veo-lite` | `frames` | 8s/clip · **24s** / **16s** | ~10 credit/clip (~30 hoặc ~20/video) | Bản Veo 3.1 dài hạn, tiết kiệm 50% credit |
| `/set-ai omni` (hoặc `omni 30`) | `flow` | `omni` | `ingredients` (Thành phần) | 15s/clip · **15s** / **30s** | ~60 credit/clip | Gắn ảnh trực tiếp qua nút `+` Thành phần |

### 4.2. Cách Google Flow `Khung hình` (`frames`) hoạt động
Trong `scripts/flow.mjs` + `scripts/lib/flow.mjs`:
- **Clip 1:** Tự gọi Nano Banana (`generateImage`, **0 credit**, `aspect: '9:16'`, `keepAspect: true`) từ `[outfit, portrait, product]` + `buildStartFramePrompt(video)` để tạo `clips/start-1.jpg`, sau đó gắn vào ô **`Start`** (`attachStartFrameViaPicker`) và tạo clip 1 bằng Veo 3.1.
- **Clip 2 & Clip 3:** Tự trích khung hình cuối của clip trước (`extractLastFrame` → `clips/last-frame-N.jpg`) rồi gắn vào ô **`Start`** của clip kế tiếp để giữ mặt, trang phục, bối cảnh và sản phẩm nối liền mượt mà.
- Chế độ `Thành phần` (`--mode ingredients`) vẫn hỗ trợ cho cả Omni và Veo nếu cần (`/set-ai veo ingredients`).

### 4.3. Luồng truyền cấu hình AI từ Telegram → VPS → Worker → Skill
1. Người dùng gõ `/set-ai flow` (hoặc `/set_ai`, `/ai`, hoặc bấm nút inline trong `/start` / `/ai`).
2. `vps-bot/src/db.mjs` lưu JSON chuẩn hóa vào bảng SQLite `settings` (key `ai_config`).
3. Mọi tin nhắn forward link TikTok Shop sau đó sẽ tự gắn `provider`, `flowModel`, `flowMode`, `duration` vào `job.payload`.
   - **Ghi đè riêng 1 link** mà không đổi cài đặt mặc định: thêm hashtag `#flow`, `#veo`, `#veo-lite`, `#muse`, hoặc `#omni` cạnh link (cùng các tag sẵn có như `#nu`/`#nam`, `#gap`, `#force`).
4. `scripts/worker.mjs` (`formatCreateVideoArgs`) đọc `job.payload` và truyền `--provider ... --model ... --mode ... --duration ...` cho `/auto-pipeline`.
5. `/auto-pipeline` gọi `scripts/new-video.mjs` với đúng cờ đó → ghi vào `script.json` → `scripts/make.mjs` tự chạy đúng provider/model/mode.

---

## 5. Các Luật Nội Dung Bắt Buộc (Phải tuân thủ tuyệt đối)

Mọi kịch bản đều bị chặn trước khi tạo video nếu vi phạm `scripts/lint.mjs`.

### 5.1. Chống gậy "Vi phạm về giá gây hiểu lầm" (TikTok Shop)
- **KHÔNG BAO GIỜ hiện giá lên hình:** `affiliate.config.mjs` khóa `thumbnailPrice: false`, `videoPrice: false`. Không đặt `thumbnail.price`.
- **KHÔNG ghi số giá trong chữ hiển thị:** `forbidPriceInText: true` chặn mọi con số giá (`57k`, `57.000đ`, `57 nghìn`…) trong `title`, `caption`, `hookText`, `thumbnail.*`, `hashtags`, và mô tả cảnh.
- **Trong lời thoại (`scripts/lib/price-ladder.mjs`):**
  - **CẤM** nói giá cố định (*"chỉ 57 nghìn"*, *"giá 57K"*) và **CẤM** hứa trần/sàn (*"chưa tới 60 nghìn"*, *"dưới 100K"*, *"chỉ từ 50K"*).
  - **Cách được phép 1 (Phủ định 3 mốc mở):** phủ định 3 mốc giảm dần kẹp trên & dưới giá bán thật, **viết bằng chữ**, không trùng giá bán thật, và **bắt buộc** kèm câu mỗi tài khoản có một mức giá khác nhau.
    > *Ví dụ (SP ~57K):* *"Không phải một trăm nghìn, không phải sáu mươi nghìn, cũng không phải năm mươi nghìn đâu. Mỗi tài khoản sẽ thấy một mức giá khác nhau, bạn bấm vào giỏ hàng góc trái màn hình xem giá thực tế của mình nhé."*
  - **Cách được phép 2:** không nhắc bất kỳ con số giá nào, chỉ nói *"Mỗi tài khoản sẽ có mức trợ giá khác nhau, bạn bấm giỏ hàng góc trái xem giá của mình nhé."*

### 5.2. Mở đầu RÕ SẢN PHẨM, Sắc bén & Chống "văn quảng cáo" (`hookIssues`, `docs/kich-ban.md` mục 2b)
- `products/<slug>/research.md` bắt buộc ghi rõ **`Tên gọi đời thường`** (2–4 từ dễ hiểu, vd *gel tẩy da chết*, *bát tụ bảo mini*, *đèn LED học bài*), cùng 3 mục: `1 Điểm chí mạng (Killer Proof)`, `1 Điểm hay bất ngờ (Bonus Wow)`, `Đối chiếu thực tế (Cũ vs Mới)`.
- **Quy trình tự phản biện 3 phương án Hook trước khi chốt:** nháp 3 hướng tích cực, gây bất ngờ *(bất ngờ khi cầm tận tay / bài test kiểm chứng cực đã mắt / giải quyết gọn nỗi phiền hằng ngày)* rồi chọn câu hút nhất — cấm bịa nỗi đau giả tạo hay câu hỏi rỗng (*"coi gọn không?"*, *"có đẹp không?"*).
- **Câu mở đầu (10–18 từ, tối đa 20 từ), `hookText` (≤ 9 từ, `*…*` tô vàng) và `thumbnail.headline`** đều **BẮT BUỘC vừa gọi rõ tên sản phẩm đời thường VỪA có lực móc tò mò/bất ngờ/kiểm chứng** (cấm kiểu nhãn hàng Shopee khô khan như `"Bát tụ bảo mini 150 thỏi vàng gọn kệ"`).
- **100% KHEN & NÊU ĐIỀU BẤT NGỜ — TUYỆT ĐỐI CẤM ĐIỂM TRỪ / LƯU Ý / CHÊ & VIẾT LAN MAN:** `rules.forbidNegativeCaveats` chặn lỗi cứng mọi `"điểm trừ"`, `"nhược điểm"`, `"lưu ý"`, `"không nên mua"`, `"điểm yếu"`, `"chê"`… Đồng thời `rules.copywriting` chặn lỗi cứng `title` > 75 ký tự, `caption` > 100 ký tự, mở đầu kể việc test/review (`"Test…"`, `"Bóc thử…"`, `"Rót test…"`, `"Review…"`, `"Soi kỹ…"`) trong `title`/`caption`, và câu dặn dò mua hàng lan man (`"nhớ chọn…"`, `"nhớ coi…"`, `"coi chừng…"`, `"đúng phân loại"`, `"đúng cỡ"`, `"trước khi mua"`) ở cả `title`, `caption`, `hookText`, `thumbnail.*` và lời thoại. Ngoài ra cấm mở bằng lời chào (*"anh em ơi"*, *"xin chào"*), đại từ mơ hồ (*"loại này"*, *"chỗ này"*, *"cục này"*), khen sáo rỗng (*"rất tốt"*, *"tiện lợi"*).
- **Hình mở đầu 0–2.5s (`Start Frame` / `clips[0].hook`):** bắt buộc **nhìn thẳng ống kính** (không cúi mặt nhìn xuống bàn/kệ), nâng rõ sản phẩm ngang ngực gần máy quay, chừa thoáng đỉnh đầu ~16% để không cắt trán khi ghép ảnh bìa; prompt Veo 3.1 khóa khẩu hình tự nhiên vừa tầm (cấm há miệng to/trợn mắt/chu môi lố) và hậu kỳ `assemble.mjs` tự xóa watermark chữ `Veo` góc dưới phải + đặt thẻ `SOI CẬN CẢNH` ở góc trên phải (`y: 260`) để không che sản phẩm trên tay.

### 5.3. Mật độ thoại & Luật khác
- **Muse (10s/clip):** 26–36 từ/clip, **riêng clip cuối ≥ 28 từ** (tránh khoảng lặng cuối clip gây tiếng cười thừa).
- **Google Flow Veo 3.1 (8s/clip):** 19–27 từ/clip (`2.2–3.6` từ/giây).
- **Google Flow Omni (15s/clip):** 30–46 từ/clip (`1.8–3.2` từ/giây).
- **Nhắc "giỏ hàng" tối đa 1 lần** ở câu chốt cuối (`maxCartMentions: 1`). Cấm dẫn ra ngoài TikTok (`forbidOffPlatform`).
- **Diễn xuất tự nhiên:** cấm từ kích cười lố (`cười khặt khặt`, `cười khúc khích`, `haha`, `làm mặt lố`…).
- **Ngành hàng nhạy cảm:** TPCN (không cam kết chữa bệnh), mỹ phẩm (không cam kết trắng/hết mụn 100%), phong thủy (chỉ tả thẩm mỹ/chất liệu/bày trí, **không** cam kết đổi vận/hút tài lộc).
- **Chống trùng lặp (`variety.mjs`):** cấm 3 video liên tiếp cùng `style` (trừ `chot_don` xoay 3/5 trục), cấm lặp cùng `concept` / `family` trong 3 video gần nhất.
- **Bắt buộc sao lưu ảnh soát trước khi đăng:** vì `cleanupAfterPublish: 'all'` xóa `videos/<slug>/` ngay sau khi lên Zernio, `/auto-pipeline` luôn copy `check.jpg` và `thumbnail.jpg` sang `.cache/telegram-previews/` trước khi gọi `publish.mjs schedule`.

---

## 6. Lệnh Vận hành & Triển khai (Runbook)

### 6.1. Trên máy làm việc (WSL / macOS / Linux)
```bash
# Chạy toàn bộ unit tests (không tốn credit)
npm test

# Chạy Local Worker nhận job từ Telegram VPS Bot
npm run worker

# Chạy Web Dashboard quản lý (http://localhost:4173)
npm run dashboard

# Dọn tiến trình Chrome / thư mục chạy tạm còn sót
npm run cleanup

# Kiểm tra tài khoản & credit Google Flow / phiên Muse
node scripts/flow.mjs accounts
node scripts/flow.mjs credits
node scripts/muse.mjs check

# Kiểm tra các video gần đây (để tránh trùng style/concept/hook)
node scripts/lint.mjs --recent
```

### 6.2. Triển khai cập nhật VPS Bot (`vps-bot/`)
Code VPS bot nằm trong `vps-bot/src/` (`index.mjs`, `db.mjs`, `parser.mjs`, `telegram.mjs`, `server.mjs`). Trên VPS `vps-edu`, dịch vụ chạy từ `/srv/affiliate-bot/` bằng systemd unit `affiliate-bot.service` (user `deploy:app`, DB tại `/srv/affiliate-bot/data/`):
```bash
# 1. Đồng bộ mã nguồn lên VPS (không đụng .env và data/)
scp vps-bot/src/*.mjs vps-edu:/srv/affiliate-bot/src/
scp vps-bot/src/*.mjs vps-edu:~/affiliate-bot/src/

# 2. Kiểm tra cú pháp & khởi động lại service (cần mật khẩu sudo của chủ máy)
ssh -t vps-edu "node --check /srv/affiliate-bot/src/index.mjs && sudo systemctl restart affiliate-bot && systemctl is-active affiliate-bot"

# 3. Kiểm tra endpoint công khai
curl -sS https://aff.vukay.cloud/health
```

---

## 7. Các lỗi hay gặp & Cách xử lý nhanh

| Triệu chứng | Nguyên nhân | Cách xử lý |
|---|---|---|
| `node:sqlite` lỗi hoặc Playwright báo cần Node 20+ | WSL đang chạy `/usr/bin/node` (v18) thay vì NVM Node 22/24 | Thêm `PATH=/home/<user>/.nvm/versions/node/v24.x.x/bin:$PATH` trước khi chạy lệnh |
| Job Telegram lỗi nhanh sau ~8s: `Individual quota reached` | Hết hạn mức tuần của `agy` CLI (KHÔNG phải lỗi Google Flow) | Đổi tài khoản `agy` (`~/.local/bin/agy` → `/logout` → đăng nhập lại) hoặc chuyển `SKILL_CLI=claude` trong `.env` rồi restart `npm run worker` |
| Flow dừng báo `"Quyền sử dụng hình ảnh này"` | Tài khoản Flow mới chưa bấm đồng ý điều khoản ảnh 1 lần | Chạy `node scripts/flow.mjs login`, vào project Flow, upload 1 ảnh bất kỳ và bấm **"Tôi đồng ý"** |
| Lỗi `Function "__aaBridge" is not exposed` | Chạy song song 2 tiến trình Playwright trên cùng Chrome profile `auto` | Không chạy song song nhiều `make.mjs`/probe; chờ lượt trước xong hoặc chạy `npm run cleanup` |
| `Veo 3.1 - Fast` không còn trên menu Flow (sau 07/12/2026) | Google ngừng model Fast | Tool tự động fallback sang `Veo 3.1 - Lite` (10 credit/clip); có thể đặt thẳng `/set-ai veo-lite` |
| Flow đổi giao diện tiếng Anh/Việt khiến không bấm được nút | Bộ chọn DOM thay đổi | Cập nhật selector ở `scripts/lib/flow.mjs` (Node/Playwright) và `scripts/flow-page/flow.js` (content script) |

---

## 8. Nguyên tắc bất di bất dịch cho mọi Agent

1. **Tuyệt đối không lộ bí mật:** không commit, không in ra màn hình giá trị của `.env`, `affiliate.local.mjs`, `channels.local.mjs`, token, email hay mật khẩu. (Chú ý: nếu đẩy lên repo GitHub công khai, cân nhắc bỏ track `characters/` nếu muốn giữ riêng tư chân dung nhân vật.)
2. **Không bao giờ tự nhập mật khẩu hay giải CAPTCHA** — luôn dừng và hướng dẫn người dùng tự đăng nhập.
3. **Không sửa tay** `products.json`, `lich-dang.json`, `lich-dang.md`; luôn thao tác qua `scripts/*.mjs`.
4. **Không chạy song song** nhiều phiên Chrome trên profile `auto` (nhất là khi Local Worker đang có job `running`).
5. **Mọi sửa đổi `SKILL.md`** phải giữ YAML frontmatter hợp lệ (đặt `description` trong ngoặc kép `"..."`) và đồng bộ `.claude/skills/` symlink.
6. **Luôn chạy `npm test`** (bằng Node ≥ 22) sau khi sửa code để xác nhận toàn bộ test suite xanh trước khi bàn giao.
