# Plan: chuyển toàn bộ pipeline lên VPS, đa kênh, đa người dùng

Ngày soát: 2026-12-11. Trạng thái: bản nháp, chờ chốt các quyết định ở mục 9.

## 1. Mục tiêu

1. Máy local không chạy gì. VPS nhận link → nghiên cứu → tạo clip (Muse / Flow) → soát lời → ghép → lên lịch Zernio.
2. Dashboard web trên VPS để quản lý.
3. Nhiều kênh TikTok. Mỗi kênh là một **workspace** riêng: cấu hình, nhân vật, sản phẩm, lịch đăng, tài khoản Muse/Flow, key Zernio.
4. Mỗi kênh một Telegram bot. Bot hiện tại (`@vukayaffbot`) gắn với workspace `vukaykhampha`.
5. Code thiết kế cho nhiều người dùng: sau này nhiều tài khoản TikTok, nhiều người cùng quản lý.

## 2. Hiện trạng (đã soát)

| Thành phần | Hiện tại | Ảnh hưởng khi lên VPS |
|---|---|---|
| Bot + hàng đợi | `vps-bot/` trên `vps-edu`: SQLite, 1 bot token, bảng `jobs`/`settings`/`snapshots` không có khái niệm kênh | Cần thêm `workspace_id` và nhiều bot |
| Worker | `scripts/worker.mjs` trên laptop, long-poll `/api/worker/claim`, gọi AI CLI chạy `/auto-pipeline` | **Giao thức dùng lại được nguyên**: chỉ cần chạy worker ngay trên VPS |
| AI CLI | `claude` / `agy` / `codex`, chạy `bypassPermissions`, đăng nhập bằng tài khoản cá nhân | Trên VPS cần cách xác thực không cần tương tác |
| Muse | Không có API. Playwright điều khiển Chrome thật (profile `muse-*` trong `~/.affiliate-skill/profiles`), headless, **cần vùng US: bật extension VeePN trong profile** (`scripts/lib/vpn.mjs`) | VPS ở VN vẫn cần VPN/proxy US cho Muse; đăng nhập 1 lần phải có màn hình |
| Flow, TikTok | Chrome profile `auto`, đăng nhập Google/TikTok tay 1 lần | Google và TikTok hay chặn / hỏi CAPTCHA với IP datacenter: **rủi ro lớn nhất, phải thử trước** |
| Whisper | faster-whisper qua `uv`, chạy CPU | Tốn RAM/CPU; trên 2 vCPU sẽ chậm |
| ffmpeg, phụ đề PNG | ffmpeg + Chrome headless | Cần cài trên VPS |
| Đường dẫn dữ liệu | Tất cả theo `ROOT` của repo (`scripts/lib/util.mjs` → `P`) | Một repo = một kênh; cần tách code khỏi dữ liệu |
| Cấu hình | 22 file `import … from '../affiliate.config.mjs'` (và channels/rules/voice) tĩnh | Phải đổi sang nạp theo workspace |
| Kênh / nhân vật gắn cứng | `vukaykhampha` trong `worker.mjs:76,918`, `dashboard-ui/app.js`, SKILL.md của `auto-pipeline`, `dang-video`, `lam-video-aff`; `parser.mjs` map `nữ/nam` → `be-heo/vukay` | Phải lấy theo workspace |
| Zernio | `publish.mjs` đã hỗ trợ nhiều kênh, mỗi tài khoản có `apiKeyEnv` riêng | Dùng lại được, chỉ cần key theo workspace |
| Dashboard | `scripts/dashboard.mjs` + `dashboard-ui/`: đọc file trực tiếp, **không có đăng nhập**, chạy được skill và sửa SKILL.md | Không được đưa thẳng lên Internet; phải có xác thực |
| VPS `vps-edu` | Ubuntu 24.04, **2 vCPU, 3.8 GB RAM (còn ~2.3 GB), 22 GB trống**, IP VN, đang chạy cả nginx + PostgreSQL của việc khác; chưa có Chrome/ffmpeg/uv | **Không đủ** để render, kể cả 1 job một lúc là đã sát giới hạn |

## 3. Kiến trúc đích

```
             Telegram (bot kênh A, bot kênh B, …)          Trình duyệt (Dashboard)
                         │ webhook /tg/<botId>                     │ HTTPS + đăng nhập
                         ▼                                         ▼
 ┌──────────────────────── Control plane (vps-bot mở rộng) ─────────────────────────┐
 │ users · workspaces · workspace_members · bots · jobs(workspace_id) · settings/ws  │
 │ API dashboard · API worker (claim/heartbeat/report, giữ nguyên) · lập lịch slot   │
 └───────────────────────────────────────────┬───────────────────────────────────────┘
                                             │ claim theo workspace + năng lực máy
 ┌───────────────────────────── Render node (1..n máy) ─────────────────────────────┐
 │ worker.mjs (nhiều lane) → AI CLI /auto-pipeline với cwd = workspace               │
 │ Chrome headless (profile theo workspace) · Xvfb + noVNC khi cần đăng nhập         │
 │ ffmpeg · faster-whisper · Playwright                                              │
 └───────────────────────────────────────────────────────────────────────────────────┘
 /srv/aff/app/                 code dùng chung (git)
 /srv/aff/workspaces/<ws>/     dữ liệu từng kênh
```

### 3.1 Bố cục một workspace

```
/srv/aff/workspaces/vukaykhampha/
  workspace.json                 id, tên, owner, kênh mặc định, giới hạn
  affiliate.config.mjs (+ .local)   channels.config.mjs (+ .local)   rules.config.mjs   voice.config.mjs
  .env                           ZERNIO_API_KEY, SAYDI_*, (ANTHROPIC_API_KEY nếu tính tiền theo kênh)  — chmod 600
  characters/  assets/  products/  products.json  videos/  lich-dang.json  lich-dang.md  hashtag-goi-y.md
  profiles/                      Chrome profile: auto, muse-1, muse-2…  (không còn dùng chung ~/.affiliate-skill)
  .cache/
  scripts -> /srv/aff/app/scripts         (symlink, để SKILL.md gọi `node scripts/…` không phải sửa)
  .agents -> /srv/aff/app/.agents   .claude -> /srv/aff/app/.claude   docs, templates, node_modules -> app
```

Ý tưởng chính: **AI CLI chạy với `cwd` = thư mục workspace**, mọi lệnh trong SKILL.md (`node scripts/links.mjs …`, `products/<slug>/…`) vẫn đúng. Code tìm dữ liệu qua biến `AFF_WORKSPACE` (mặc định = repo, để máy local vẫn chạy như cũ).

## 4. Các thay đổi code

### 4.1 Tách code khỏi dữ liệu (nền tảng của mọi thứ)

- `scripts/lib/workspace.mjs` mới: `WS = process.env.AFF_WORKSPACE ?? ROOT`. `P` trong `util.mjs` dùng `WS` cho `products`, `videos`, `characters`, `assets`, `cache`, `.env`, `profiles` (= `WS/profiles` khi có `AFF_WORKSPACE`, giữ `~/.affiliate-skill/profiles` khi không có).
- `scripts/lib/config.mjs` mới: `loadConfig('affiliate' | 'channels' | 'rules' | 'voice')` import động file trong `WS` rồi trộn `.local`. Thay 22 chỗ `import config from '../affiliate.config.mjs'` bằng `const config = await loadConfig('affiliate')` (top-level await đã dùng sẵn trong config).
- Sửa 5 chỗ `path.join(ROOT, …)` còn lại (`variety.mjs`, `tvc.mjs`, `speech.mjs`, `flow.mjs`, `dashboard.mjs`) và `publish.mjs` (`lich-dang.json`).
- `browser.mjs`: cổng CDP `portFor(name)` và khoá `chrome-<name>.lock` phải tính theo **workspace + profile**, nếu không 2 kênh cùng có `muse-1` sẽ đụng cổng.
- Mô hình Whisper giữ dùng chung `~/.affiliate-skill/models`.
- `npm test` phải chạy được với cả 2 chế độ (không có `AFF_WORKSPACE` và có).

### 4.2 Bỏ gắn cứng kênh và nhân vật

- `worker.mjs`: kênh mặc định lấy từ `workspace.json` / `channels.config.mjs` của workspace, bỏ `'vukaykhampha'`.
- `auto-pipeline/SKILL.md`: `--channel vukaykhampha` → `--channel <kênh mặc định của workspace>`; thêm cờ `--channel`. Danh sách "be-heo cho làm đẹp, vukay cho công nghệ" → "chọn theo `fitsCategories` trong `characters/*/character.mjs`" (cơ chế này đã có ở `lam-video-aff`).
- `lam-video-aff`, `dang-video` SKILL.md: phần mô tả riêng Vũ Kay / Bé Heo chuyển vào `character.mjs` của từng nhân vật; SKILL.md chỉ nói "đọc character.mjs".
- `parser.mjs`: trả về `genderHint: 'female' | 'male'` thay vì id nhân vật; worker đổi sang nhân vật có `gender` tương ứng trong workspace. Hashtag `#<id-nhân-vật>` vẫn nhận theo danh sách nhân vật của workspace.
- `character.mjs`: thêm `gender` nếu chưa có.

### 4.3 Control plane đa kênh (vps-bot)

Giữ SQLite (`node:sqlite`, WAL): lưu lượng vài trăm job/ngày là quá nhỏ để cần PostgreSQL. Đổi sang PostgreSQL chỉ khi mở cho nhiều người ngoài.

Bảng mới / đổi:

| Bảng | Cột chính |
|---|---|
| `users` | id, email, password_hash (scrypt của `node:crypto`), telegram_user_id, created_at |
| `workspaces` | id (slug), name, dir, default_channel, status, limits_json |
| `workspace_members` | workspace_id, user_id, role (`owner` / `editor` / `viewer`) |
| `bots` | id, workspace_id, token (mã hoá), username, webhook_secret, allowed_tg_user_ids |
| `jobs` | **thêm `workspace_id`**, `needs` (vd `["muse"]`, `["flow"]`), `cost_usd`, `worker_id` |
| `settings` | khoá thành `(workspace_id, key)`: `ai_config`, `paused` theo từng kênh |
| `snapshots` | khoá theo workspace |
| `sessions` | đăng nhập dashboard |

Việc phải làm:

- Một tiến trình chạy **nhiều bot**: mỗi bot một webhook `/telegram/<botId>/<secret>`, mọi lệnh (`/set-ai`, `/pause`, duyệt, hủy lịch, gắn giỏ) chỉ thao tác trên workspace của bot đó.
- Chặn trùng sản phẩm theo `(workspace_id, product_id)`: cùng sản phẩm được làm ở 2 kênh khác nhau.
- `/api/worker/claim` nhận thêm `workspaces` và `capabilities` của worker; trả job kèm `workspace_id` + `dir`.
- Bộ lập lịch: tối đa N job toàn máy (theo RAM), **1 job một lúc cho mỗi workspace** (`products.json`, `lich-dang.json` của một kênh không chịu được 2 tiến trình ghi song song), xoay vòng công bằng giữa các kênh, giữ ưu tiên `#gap`.
- Migration: dữ liệu cũ gán `workspace_id = 'vukaykhampha'`, bot hiện tại thành bản ghi đầu tiên trong `bots`.

### 4.4 Worker trên VPS

- Chạy `worker.mjs` trên render node bằng systemd, kết nối control plane qua `http://127.0.0.1` (cùng máy) hoặc HTTPS + secret (khác máy).
- Mỗi job: `cwd = workspace.dir`, env = env hệ thống tối thiểu + `.env` của **đúng workspace đó** + `AFF_WORKSPACE`. Không nạp `.env` của kênh khác.
- Lane gắn với tài khoản Muse của workspace (đang có `MUSE_ACCOUNT`), khoá Chrome theo workspace.
- Ghi `total_cost_usd` từ stream-json của `claude` vào `jobs.cost_usd` để biết mỗi video tốn bao nhiêu tiền AI.
- Ảnh soát (`.cache/telegram-previews`) và video: control plane cùng máy thì đọc thẳng file, không cần upload base64 nữa.

### 4.5 Đăng nhập Muse / Flow / TikTok trên VPS (không có màn hình)

Quy tắc giữ nguyên: **tool không bao giờ tự nhập mật khẩu hay giải CAPTCHA**.

- Dashboard có nút "Đăng nhập Muse / Google Flow / TikTok" cho từng profile → máy chủ bật `Xvfb` + Chrome **visible** của profile đó + `x11vnc` + `websockify`, dashboard nhúng noVNC (sau xác thực, chỉ một phiên, tự tắt sau 15 phút). Người dùng tự đăng nhập, bấm "Xong", Chrome thoát đúng cách để lưu cookie.
- Cách nhanh cho lần chuyển đầu: chép profile từ laptop (WSL đang dùng Chrome Linux, cookie mã hoá kiểu `basic` nên thường mang sang được). Google có thể đòi đăng nhập lại vì đổi IP; khi đó dùng noVNC.
- Muse cần vùng US: giữ cách VeePN trong profile (đã chạy), hoặc tốt hơn là thêm `proxy` theo từng profile trong cấu hình (`--proxy-server=…`), bỏ phụ thuộc vào bấm popup extension.

### 4.6 Dashboard web trên VPS

- Phục vụ từ control plane, sau nginx (HTTPS, `aff.vukay.cloud/app`), đăng nhập bằng email + mật khẩu; thêm đăng nhập bằng Telegram sau.
- Dùng lại giao diện `scripts/dashboard-ui/` (lịch 10 khung giờ, sản phẩm, video, job) nhưng gọi API control plane có `workspace_id`; thêm bộ chọn kênh.
- Trang mới:
  - **Kênh**: tạo workspace (từ mẫu), thông tin kênh, giờ đăng, hashtag, `productGapDays`.
  - **Kết nối**: nhập key Zernio (chỉ ghi, không hiện lại) → nút "Lấy danh sách tài khoản" (`publish.mjs accounts`) → chọn tài khoản TikTok → ghi `channels.local.mjs`. Việc nối tài khoản TikTok mới vào Zernio làm trên Zernio (nếu Zernio có API cấp link kết nối thì thêm nút sau, cần kiểm tra tài liệu Zernio).
  - **Telegram bot**: dán token từ BotFather, mã ghép cặp, danh sách Telegram ID được phép.
  - **Nhân vật**: thêm/sửa `character.mjs`, ảnh chân dung, logo, tủ đồ.
  - **Tài khoản tạo clip**: danh sách profile Muse/Flow, trạng thái (đăng nhập, hết lượt, credit), nút đăng nhập noVNC.
  - **AI mặc định** (như `/set-ai`), tạm dừng / chạy hàng đợi.
  - **Job**: log trực tiếp, ảnh soát, nút render lại / vẫn lên lịch / hủy, chi phí.
- Chức năng "sửa SKILL.md" và "chạy skill tuỳ ý" chỉ cho vai trò admin hệ thống: SKILL.md là code dùng chung cho mọi kênh.

### 4.7 An toàn khi nhiều kênh, nhiều người

- AI CLI chạy `bypassPermissions` và đọc nội dung trang TikTok (dữ liệu ngoài, có thể chứa lệnh chèn). Trên máy chung nhiều kênh, phải giới hạn những gì một job đọc được:
  - Giai đoạn đầu (chỉ chủ hệ thống dùng): env chỉ chứa secret của workspace đó, `cwd` là workspace.
  - Khi mở cho người khác: mỗi workspace chạy dưới **một user Linux riêng** (hoặc container) qua `systemd-run --uid=…` với `ProtectHome`, chỉ thấy thư mục của mình.
- Token bot, key Zernio lưu mã hoá (khoá chủ trong env của dịch vụ), không bao giờ trả về dashboard.
- Sao lưu hằng ngày: DB, `workspaces/*/` trừ `videos/` và `profiles/` (cookie).

## 5. Hạ tầng đề xuất

`vps-edu` (2 vCPU / 3.8 GB, đang chạy PostgreSQL + nginx của việc khác) **không đủ** cho phần render. Ước tính 1 job: Chrome headless 0.6–1 GB, AI CLI 0.3–0.5 GB, Whisper `small` 1 GB, ffmpeg 1080×1920 ăn hết CPU vài phút.

Khuyến nghị: **thuê 1 VPS riêng đặt tại Việt Nam** (IP VN cho TikTok Shop) cho toàn bộ hệ thống affiliate:

| Quy mô | Cấu hình | Số job song song |
|---|---|---|
| 1–2 kênh | 4 vCPU, 8 GB RAM, 80 GB SSD | 1–2 |
| 3–6 kênh | 8 vCPU, 16 GB RAM, 160 GB SSD | 3–4 |

Chuyển cả bot + dashboard + worker sang máy đó (một máy, file đọc trực tiếp, đơn giản nhất). `vps-edu` chỉ còn giữ tên miền nếu muốn (nginx proxy sang máy mới) hoặc trỏ thẳng DNS.

Cài trên máy mới: Node 22+, Google Chrome stable, ffmpeg, `uv` + Python, Playwright deps, Xvfb + x11vnc + noVNC/websockify, nginx + certbot, AI CLI (`claude`).

Xác thực AI CLI: dùng **`ANTHROPIC_API_KEY`** (tính tiền theo lượng dùng, ghi được chi phí từng job). Đăng nhập gói cá nhân chỉ hợp với việc bạn tự dùng; khi phục vụ kênh của người khác thì phải dùng API key.

## 6. Lộ trình

### Giai đoạn 0: thử nghiệm rủi ro (làm trước, 1–2 ngày)

Trên VPS mới, chưa sửa code:
1. Cài phần mềm, chép repo + profile `auto`, `muse-1` từ laptop.
2. `node scripts/links.mjs fetch` một sản phẩm: TikTok có đòi CAPTCHA / đăng nhập với IP VPS không?
3. `node scripts/muse.mjs` tạo 1 clip: Muse headless + VPN có chạy không, có bị đòi đăng nhập lại không?
4. `node scripts/flow.mjs credits`: Google có giữ phiên không?
5. `make.mjs` trọn 1 video: đo thời gian, RAM đỉnh.

**Điểm dừng:** nếu TikTok hoặc Muse chặn IP VPS thì phải chốt giải pháp (proxy dân cư VN cho TikTok, proxy US cho Muse) trước khi đi tiếp.

### Giai đoạn 1: chuyển nguyên trạng 1 kênh (Vũ Kay) lên VPS, local tắt hẳn (2–3 ngày)

- Chạy bot + worker trên VPS mới bằng systemd (`affiliate-worker.service`), worker gọi bot qua `127.0.0.1`.
- Thêm Xvfb/noVNC tối thiểu (script dòng lệnh) để đăng nhập lại khi cần.
- Cấu hình `SKILL_CLI=claude` + `ANTHROPIC_API_KEY`.
- Chạy song song 1–2 ngày với worker laptop đã tắt, theo dõi tỉ lệ `done` / `needs_review` / `error`.
- **Kết quả:** đúng như hôm nay nhưng laptop không cần bật.

### Giai đoạn 2: tách workspace trong code (3–4 ngày)

- Mục 4.1 + 4.2. Tạo `/srv/aff/workspaces/vukaykhampha/` từ dữ liệu hiện tại (`products.json`, `lich-dang.json`, `characters/`, `assets/`, config + local, `.env`, profile).
- Script `scripts/workspace.mjs new <id> [--from-template]` tạo workspace mới với symlink.
- Test: chạy `npm test` hai chế độ; làm 1 video thật trong workspace Vũ Kay.

### Giai đoạn 3: control plane đa kênh + nhiều bot (3–4 ngày)

- Mục 4.3 + 4.4: schema, migration, multi-bot webhook, claim theo workspace, lập lịch công bằng, chi phí theo job.
- Tạo kênh thứ 2 + bot thứ 2 làm thử, kiểm tra 2 kênh chạy độc lập (lịch, chặn trùng, nhân vật, Zernio).

### Giai đoạn 4: dashboard web (5–7 ngày)

- Mục 4.6: đăng nhập, bộ chọn kênh, lịch, sản phẩm, video, job (log trực tiếp), cấu hình kênh, kết nối Zernio, bot Telegram, nhân vật, tài khoản Muse/Flow + noVNC.

### Giai đoạn 5: đa người dùng thật sự (khi cần, 4–6 ngày)

- Vai trò `owner/editor/viewer`, mời thành viên, mỗi workspace một user Linux, hạn mức job/ngày, chi phí theo kênh, sao lưu và giám sát (báo lỗi về Telegram admin khi worker chết, hết credit, cookie hết hạn).
- Khi đó mới cân nhắc PostgreSQL và tách render node ra nhiều máy (giao thức claim đã hỗ trợ).

Tổng ước lượng: khoảng 3–4 tuần làm việc cho giai đoạn 0–4.

## 7. Dữ liệu Vũ Kay khi chuyển

- Giữ nguyên `channels[].id = 'vukaykhampha'` (đổi sẽ lệch lịch sử trong `lich-dang.json`).
- Hàng đợi SQLite hiện tại trên `vps-edu`: dừng nhận link, chờ job đang chạy xong, chép `data/*.db` sang máy mới, chạy migration thêm `workspace_id`.
- Đổi webhook bot sang máy mới (một lệnh `setWebhook`), giữ token cũ.

## 8. Rủi ro chính

| Rủi ro | Cách xử lý |
|---|---|
| TikTok đòi CAPTCHA với IP datacenter | Thử ở giai đoạn 0; proxy dân cư VN cho profile `auto`; giữ `links.mjs fetch --visible` qua noVNC |
| Google / Muse đăng xuất khi đổi IP, đăng nhập bằng tay mỗi lần | noVNC trên dashboard + báo Telegram khi phát hiện `needs_login` |
| Muse đổi giao diện / chặn tự động hoá | Đã có ở local, không tăng thêm; cảnh báo theo tỉ lệ lỗi |
| Hết RAM khi nhiều kênh chạy cùng lúc | Giới hạn job toàn máy theo RAM, 1 job / kênh |
| Chi phí AI CLI theo API key | Ghi `cost_usd` từng job, hạn mức theo kênh |
| Lệnh chèn trong nội dung trang TikTok khi CLI chạy không hỏi quyền | Env và thư mục riêng từng kênh; user Linux riêng khi có người ngoài |

## 9. Cần chốt trước khi làm

1. **Máy chủ:** thuê VPS mới tại VN (khuyến nghị 4 vCPU / 8 GB) hay nâng cấp `vps-edu`?
2. **Phạm vi "đa người dùng" giai đoạn đầu:** chỉ mình bạn quản lý nhiều kênh, hay có người khác đăng nhập dashboard ngay?
3. **AI CLI trên VPS:** `claude` + API key (khuyến nghị), hay tiếp tục `agy`?
4. **Tài khoản Muse:** mỗi kênh có tài khoản Muse riêng, hay dùng chung một kho tài khoản cho mọi kênh?
