# affiliate-skill: kế hoạch xây dựng

Bộ skill cho Claude Code dùng để làm video affiliate TikTok Shop bằng Google Flow, lồng tiếng bằng SaydiVoice và lên lịch đăng qua Zernio.
Dự án này bắt nguồn từ một bộ skill của người khác (khuôn code Node ESM, phần Flow, phần lấy thông tin sản phẩm, bộ câu hook/câu cấm) và đã được cá nhân hoá: nhân vật, tài khoản Google Flow, kênh Zernio, logo, nhạc, câu cửa miệng đều là của bạn và để trống chờ điền (xem README.md). Mốc "Trạng thái" bên dưới là của bản gốc.

## Trạng thái (2026-11-09)

Code của P0–P5 đã viết xong. Cách dùng: [AGENTS.md](AGENTS.md) và các skill trong `.agents/skills/`.

**Đã chạy thử thật:**
- lint (bắt được link, mã giảm giá, từ cấm, chữ trong khung hình, thiếu CTA)
- dựng prompt đúng khung
- ghép video 15s và 30s (chuẩn hoá clip, nhạc nền + ghi công, phụ đề PNG, ảnh bìa, ảnh soát)
- SaydiVoice thật (tạo giọng, cắt khoảng lặng, tăng tốc, mốc thời gian phụ đề)
- Zernio: `accounts` (liệt kê tài khoản đã kết nối) và `schedule --dry-run` (TikTok không có link, YouTube có link + nhãn AI)
- shim Flow nạp được script trang
- Chrome chạy ngầm mở Flow, nhận ra chưa đăng nhập, rồi tự tắt sạch
- **Dùng Chrome đang mở của bạn** (flow.google.com/u/N/): `flow.mjs credits` đọc được email, credit, giờ reset của 7 tài khoản; lưu vào `.cache/flow-accounts.json`, chọn tài khoản theo credit còn lại, không mở lại tài khoản hết credit trước giờ reset
- `npm test`: 8/8

**Chưa kiểm chứng (cần bạn):**
1. Render clip thật đầu tiên trên Flow (Chrome của bạn, 6 tài khoản đang bật).
2. Gửi 1 link TikTok Shop thật để thử `links.mjs fetch` (có thể cần `node scripts/login.mjs tiktok`).
3. Giỏ hàng TikTok Shop qua Zernio (mục 11.1).
4. Thêm file tiếng cười `assets/sfx/laugh-*.mp3` (chưa có thì marker `[cười]` bị bỏ qua).

Khác với bản kế hoạch: phần điều khiển trang Flow dùng lại nguyên script đã chạy trên Flow thật của extension cũ (`scripts/flow-page/`), chạy qua shim trong Playwright. Clip Flow không tạo project mới nên không có gì để xoá trên Flow.

## 1. Các quyết định đã chốt

| Hạng mục | Quyết định |
|---|---|
| Ngôn ngữ | Node ESM `.mjs`, cấu hình là các file `*.config.mjs` có chú thích tiếng Việt |
| Nguồn sản phẩm | **TikTok Shop**. Claude phải tự tìm hiểu sản phẩm từ link (mô tả, thông số, review) |
| Nhập link | Nhập 1 link hoặc nhiều link cùng lúc (dán vào chat, file `.txt` hoặc `.csv`) |
| Tạo video | Google Flow, điều khiển bằng Playwright chạy ngầm, tự xoay nhiều tài khoản Google |
| Thời lượng | **15s = 1 clip** (mặc định) hoặc **30s = 2 clip ghép** |
| Phong cách | drama, motion, hài hước, cinematic, cảm xúc, lifestyle, POV, hoặc `auto` |
| Nhân vật | Mỗi nhân vật nằm trong `characters/<id>/` (gồm `character.mjs` và `portrait.jpg`). Nhân vật của bạn: `characters/vukay/` (Vũ Kay, nam, chuyên review sản phẩm) |
| Giọng | SaydiVoice. Video motion tự lồng giọng hype kiểu hype bắt trend (câu mở/đóng đặt trong voice.config.mjs) |
| Đăng bài | Zernio: TikTok và YouTube của bạn (điền ở `channels.config.mjs`) |
| SaydiVoice | Token của bạn trong `.env` (`SAYDI_API_KEY` hoặc `SAYDI_REFRESH_TOKEN`) |
| Dọn dẹp | Video lên Zernio thành công thì xoá file trong máy. Mỗi lần chạy có thư mục tạm riêng và dọn khi xong |

## 2. Cấu trúc thư mục

```
affiliate-skill/
  AGENTS.md  CLAUDE.md (@AGENTS.md)  PLAN.md
  .agents/skills/                 # .claude/skills/ là symlink tới đây
    them-link/SKILL.md            # nhập link, tìm hiểu sản phẩm
    lam-video-aff/SKILL.md        # 1 sản phẩm → video hoàn chỉnh
    lam-nhieu-video-aff/SKILL.md  # theo lô: nhiều sản phẩm × nhiều biến thể
    dang-video/SKILL.md           # lịch đăng Zernio
    tai-khoan-flow/SKILL.md       # thêm/đăng nhập/xem trạng thái tài khoản Flow
  affiliate.config.mjs            # thời lượng, style, số biến thể, Flow, xoay tài khoản
  rules.config.mjs                # luật nội dung (cấm link, cấm từ ngữ…), CORE RULES
  voice.config.mjs                # SaydiVoice: giọng, tốc độ, persona motion, nguồn token
  channels.config.mjs             # kênh → tài khoản Zernio
  characters/<id>/character.mjs + portrait.jpg
  templates/flow-prompt.md        # khung prompt Flow
  assets/sfx/                     # tiếng cười, "cạch"… cho video motion
  assets/music/                   # nhạc nền theo loại
  products/<slug>/                # product.json, images/, research.md
  videos/<yyyy-mm-dd>-<slug>-<n>/ # script.json, prompts/, clips/, voice.mp3, video.mp4, caption.txt
  scripts/
    links.mjs     # add | import | list | research | remove
    flow.mjs      # login | accounts | render <video>  (Playwright + CDP)
    voice.mjs     # tạo giọng từ script.json
    assemble.mjs  # ghép clip, trộn giọng/nhạc, phụ đề, kiểm tra luật
    lint.mjs      # soát script.json theo rules.config.mjs
    publish.mjs   # accounts | plan | schedule | status | reschedule | sync-settings | cancel | retry
    cleanup.mjs
    lib/saydi.mjs  lib/zernio.mjs  lib/browser.mjs  lib/tiktok-shop.mjs
  products.json  lich-dang.json  lich-dang.md
  .env                            # SAYDI_REFRESH_TOKEN, ZERNIO_API_KEY (không commit)
  .cache/runs/<pid>/              # file tạm của từng lần chạy
```

## 3. Luồng chạy

```
link TikTok Shop (1 hoặc nhiều)
  → them-link: mở link bằng Playwright, lấy tên/giá/ảnh/mô tả/thông số/review/đã bán
  → research.md: ai mua, nỗi đau, lúc nào cần, rào cản, điểm "aha", lời khen/chê thật từ review
  → lam-video-aff: chọn nhân vật + style + hook → script.json → lint theo rules → prompt Flow
  → flow.mjs: chọn tài khoản rảnh → upload portrait + ảnh SP → render từng clip → tải về
  → voice.mjs (motion/có lời bình) → assemble.mjs: ghép, trộn âm, phụ đề, CTA → video.mp4
  → dang-video: xếp vào slot → upload Zernio → tạo bài theo lịch → xoá file trong máy
```

## 4. Tìm hiểu sản phẩm TikTok Shop

- Mở link rút gọn (`vt.tiktok.com`, `vm.tiktok.com`) để lấy link thật, sau đó lấy `product_id`. Bỏ qua link đã có trong `products.json`.
- Mở trang sản phẩm bằng Chrome có profile riêng `tiktok`, đăng nhập một lần cho trang ít bị chặn hơn. Lấy JSON-LD, `og:*` và dữ liệu trang.
  Thông tin cần lấy: tên, giá, giá gốc, số đã bán, điểm đánh giá, thông số, mô tả, **10–30 review**, ảnh gốc.
- Gặp CAPTCHA thì dừng và báo người dùng tự giải. Không vượt CAPTCHA.
- Claude viết `research.md`: chân dung người mua, nỗi đau cụ thể, khoảnh khắc cần sản phẩm, rào cản khiến họ ngần ngại, lợi ích chính và các claim được phép nói.
  **Claim chỉ được lấy từ trang sản phẩm và review**, không được bịa thêm.
- Nhập theo lô: lấy thông tin tối đa 3 link song song. Link lỗi thì đánh dấu `error` rồi đi tiếp link khác.

## 5. Kịch bản và prompt Flow

`script.json` cho mỗi video gồm: `style`, `character`, `concept` (trang phục + tóc + trang điểm), `outfit`, `hook`, `clips[]`, `voiceover`, `subtitles`, `caption` và `hashtags`.
Mỗi clip 15s có một prompt dựng theo `templates/flow-prompt.md`, đúng khung người dùng đưa:

```
VISUAL CONSISTENCY ACROSS SHOTS.
Nhân vật: {appearance} {body} Khuôn mặt, tông da, màu tóc và tóc mái giống hệt ảnh chân dung tham chiếu kèm theo. Trang phục: {outfit}. Kiểu tóc: {hair}. Trang điểm: {makeup}.
Thần thái: {presence}
          Sản phẩm tham chiếu hình ảnh kèm theo là {product_visual}.
Hook (2 giây đầu): …
Phân cảnh: …
Hành động: …
Mô tả bối cảnh: …
Lời thoại/Voiceover: "…"
CORE RULES:
{rules.coreRules đánh số}
```

- **Video 30s:** clip 2 nối tiếp clip 1, giữ nguyên trang phục, kiểu tóc, bối cảnh và ánh sáng. Hook chỉ nằm ở clip 1, CTA chỉ nằm ở clip cuối.
- **Hook:** chọn 1 trong `HOOK_FORMULAS` (lấy từ app cũ): kết quả trước, câu hỏi chạm nỗi đau, hành động hoặc âm thanh bất ngờ, câu cảnh báo, POV, so sánh. Mỗi biến thể của cùng một sản phẩm dùng một hook khác nhau.
- **Lời thoại:** khoảng 3,9–4,6 từ/giây. Video 15s là khoảng 58–69 từ.
- **Lồng giọng ở video motion:** Flow chỉ tạo hình và âm thanh nền. Lời thoại do SaydiVoice đọc theo persona `genz_hype`, câu mở/đóng do bạn đặt trong voice.config.mjs. Tiếng cười dùng file `assets/sfx/laugh-*.mp3`.
- **Style khác:** nhân vật nói thoại trực tiếp trong Flow (khớp môi), hoặc thêm lời bình SaydiVoice nếu `voice.config.mjs` bật.

## 6. Luật nội dung (`rules.config.mjs`)

```js
forbidLinkInVideo: true,          // không URL, tên miền, mã giảm giá trong hình, lời thoại, phụ đề
forbidOnScreenText: true,         // Flow không được vẽ chữ; phụ đề do ffmpeg chèn
forbidWords: ['tốt nhất', 'số 1', 'rẻ nhất', 'đỉnh nhất', 'duy nhất', '100%', 'cam kết', 'chữa khỏi', 'vĩnh viễn'],
bannedPhrases: [/* BANNED_PHRASES của app cũ */],
claimsOnlyFromProductPage: true,
allowedCta: ['xem ở giỏ hàng', 'bấm giỏ hàng nha', 'link ở bio'],
captionLink: {tiktok: false, youtube: true},   // link chỉ để ở mô tả YouTube, không bao giờ nằm trong video
coreRules: [
  'Giữ khuôn mặt giống ảnh chân dung tham chiếu; giữ nguyên trang phục và kiểu tóc đã mô tả trong suốt video.',
  'Sản phẩm phải giống hệt ảnh sản phẩm tham chiếu.',
  'Chuyển động môi khớp với lời thoại nếu có nhân vật nói chuyện.',
  'Bối cảnh điện ảnh chuyên nghiệp. 4K quality.',
  'Không xuất hiện chữ, logo, đường link hay watermark trong khung hình.',
],
```

`scripts/lint.mjs` chạy **trước khi tạo video trên Flow** để không tốn credit vào kịch bản phạm luật. Script vi phạm thì Claude viết lại, sau đó lint lại.

## 7. SaydiVoice

- `scripts/lib/saydi.mjs`: có `SAYDI_API_KEY` thì dùng key, không thì dùng `SAYDI_REFRESH_TOKEN`, token này đổi sau mỗi lần dùng và được ghi lại vào `.env`.
- Token của bạn nằm trong `.env`. Tuỳ chọn `voice.config.mjs → borrowTokenFrom` (mặc định tắt) khi một dự án khác của bạn dùng chung tài khoản SaydiVoice:
  - Đọc token từ file đó. Mỗi lần token đổi thì **ghi token mới vào cả hai `.env`** để dự án kia không bị hỏng.
  - Dùng file khoá `~/.cache/saydi-token.lock` để hai dự án không làm mới token cùng một lúc.
  - Hai bên giữ token riêng: nếu SaydiVoice đổi token khi làm mới, bên còn lại sẽ báo lỗi refresh; khi đó bật `borrowTokenFrom` hoặc dán token mới từ Studio.
- Giọng mặc định lấy từ `character.voice`. Có thể ghi đè theo style trong `voice.config.mjs`.

## 8. Google Flow và xoay tài khoản

- **Mỗi tài khoản Google = 1 profile Chrome** trong `~/.affiliate-skill/flow-profiles/<label>/`.
  `node scripts/flow.mjs login <label>` mở Chrome có cửa sổ để người dùng **tự đăng nhập** (không nhập mật khẩu hộ).
- **Chạy ngầm:** mở Chrome thật bằng profile đó, cửa sổ thu nhỏ hoặc nằm ngoài màn hình (có tuỳ chọn `--headless=new`). Playwright kết nối qua CDP (`connectOverCDP`), cách app cũ đã chứng minh Google không chặn đăng nhập.
- **Danh sách tài khoản** trong `affiliate.config.mjs`:
  ```js
  flow: {
    accounts: [{label: 'g1', dailyLimit: 20}, {label: 'g2', dailyLimit: 20}],
    rotation: 'least-used',     // tài khoản rảnh, dùng ít nhất hôm nay
    cooldownMinutes: 30,        // nghỉ sau khi bị giới hạn tần suất
    restSecondsBetweenJobs: 20,
    model: 'fast',              // fast | quality
  }
  ```
- **Trạng thái tài khoản** (lưu `.cache/flow-accounts.json`): `active`, `cooldown`, `out_of_credit` (nghỉ đến ngày hôm sau), `needs_login` (báo người dùng và bỏ qua).
  Lỗi hết credit hoặc bị giới hạn thì tự chuyển tài khoản khác và làm lại đúng clip đó.
- **Một clip:** tạo project → upload `portrait.jpg` và ảnh sản phẩm làm ảnh tham chiếu → dán prompt → tạo → chờ (có timeout) → tải mp4 về → xoá project trên Flow nếu `deleteFlowProject: true`.
- **Bộ chọn giao diện** nằm ở đầu `scripts/flow.mjs` để dễ sửa khi Flow đổi giao diện. Chế độ debug giữ cửa sổ mở và chụp màn hình khi lỗi.
- **Dọn dẹp** (`try/finally`): đóng page/context, tắt Chrome do lần chạy này mở, xoá `.cache/runs/<pid>/`.

## 9. Ghép video

ffmpeg: nối clip (30s), cắt đúng thời lượng, trộn giọng SaydiVoice và tự giảm âm Flow khi có giọng (ducking), thêm SFX và nhạc nền, phụ đề tiếng Việt chạy theo từng cụm từ, khung 9:16.
Sau đó chụp `check.jpg` (vài khung hình) để Claude tự xem lại: mặt nhân vật, sản phẩm, chữ lạ hoặc link lọt vào hình.

## 10. Đăng bài (Zernio)

- `scripts/publish.mjs` cùng skill `dang-video` gồm sổ `lich-dang.json` để không đăng trùng và `cleanupAfterPublish: 'media'`.
- `channels.config.mjs`:
  ```js
  channels: [{
    id: 'kenh-cua-toi', name: 'Kênh của tôi', enabled: true,
    platforms: ['tiktok', 'youtube'],
    videosPerDay: 3, postTimes: ['11:30', '19:30', '21:30'],
    format: 'short',
    accounts: [
      {platform: 'tiktok',  accountId: '<id Zernio>', apiKeyEnv: 'ZERNIO_API_KEY'},
      {platform: 'youtube', accountId: '<id Zernio>', apiKeyEnv: 'ZERNIO_API_KEY'},
    ],
  }]
  ```
  Thêm kênh hoặc tài khoản sau này chỉ cần thêm dòng vào đây. Mỗi video được gán cho một kênh và không đăng trùng giữa các kênh.
- Caption do Claude viết. Bật nhãn **nội dung AI** (TikTok `is_aigc`, YouTube "altered/synthetic content").
- **Xoá file:** video tạo bài thành công trên Zernio thì xoá `video.mp4`, các clip, giọng đọc và ảnh check. Chỉ giữ `script.json` và `caption.txt`. Sản phẩm vẫn giữ trong `products.json` kèm số video đã làm và link bài đăng.

## 11. Rủi ro và việc cần kiểm chứng

1. **Giỏ hàng TikTok Shop:** theo mình biết, API đăng bài của TikTok (mà Zernio dùng) **không gắn được sản phẩm vào video**.
   Nếu đúng, video đăng qua Zernio sẽ không có giỏ hàng và không ra hoa hồng trực tiếp. Phương án:
   (a) đăng dạng nháp hoặc gửi vào hộp thư TikTok, bạn mở app gắn sản phẩm rồi bấm đăng;
   (b) bỏ link vào Showcase/bio.
   YouTube thì để link affiliate ở phần mô tả. **Cần kiểm chứng ở P0.**
2. Flow không có API chính thức. Tự động hoá giao diện có thể trái điều khoản, và giao diện đổi là hỏng: bộ chọn phải dễ sửa.
3. Nhiều tài khoản Google miễn phí dùng để cộng dồn credit có thể bị khoá cùng lúc. Nên xoay giữa các tài khoản trả phí.
4. Trang TikTok Shop hay hiện CAPTCHA hoặc bắt đăng nhập. Gặp thì dừng và nhờ người dùng xử lý.
5. Hai dự án dùng chung một tài khoản SaydiVoice (nếu có): SaydiVoice xoay token thì bên làm mới sau sẽ lỗi refresh; bật `borrowTokenFrom` hoặc dán token mới từ Studio.
6. Nhân vật Vũ Kay là nhân vật hư cấu do bạn tạo (characters/vukay/portrait.png). Nếu sau này đổi sang khuôn mặt người thật thì chỉ dùng với sự đồng ý của chính người trong ảnh.

## 12. Lộ trình

| Giai đoạn | Việc | Xong khi |
|---|---|---|
| **P0** (thử nghiệm) | `flow.mjs login` + render 1 clip 15s từ portrait + ảnh SP + prompt, xoay 2 tài khoản. Kiểm chứng Zernio gắn giỏ hàng TikTok | Có 1 clip mp4 tải về ở chế độ chạy ngầm. Đã biết cách xử lý giỏ hàng |
| **P1** | Khung dự án (package.json, AGENTS.md, symlink skills), `them-link` + `lib/tiktok-shop.mjs`, nhập theo lô, `research.md` | Nhập 5 link TikTok Shop, có đủ product.json + research.md |
| **P2** | `lam-video-aff`: script.json, `lint.mjs`, `templates/flow-prompt.md`, `rules.config.mjs`, nhân vật | Script qua lint, prompt đúng khung |
| **P3** | `flow.mjs render` đầy đủ + xoay tài khoản + `voice.mjs` + `assemble.mjs` + cleanup | 1 video 15s và 1 video 30s hoàn chỉnh, máy không còn Chrome/temp sót lại |
| **P4** | `dang-video` + `publish.mjs` + `channels.config.mjs` + xoá sau khi đăng | Lên lịch thật lên kênh của bạn, file tự dọn |
| **P5** | `lam-nhieu-video-aff` (lô × biến thể), thống kê view theo hook/style | 1 lệnh làm N video cho N link và xếp lịch |
