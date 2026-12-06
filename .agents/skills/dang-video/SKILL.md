---
name: dang-video
description: "Lên lịch đăng video affiliate qua Zernio (TikTok, YouTube…): lấp slot trống bằng video đã làm, thiếu thì làm thêm, xem/hủy lịch, đổi số video mỗi ngày, thêm kênh/tài khoản. Đăng xong tự xoá file trong máy. Người dùng gọi /dang-video [yêu cầu] (Codex: $dang-video …)."
disable-model-invocation: true
---

Yêu cầu: $ARGUMENTS

(Nếu dòng trên còn nguyên chữ `$ARGUMENTS`, yêu cầu là phần người dùng viết sau tên lệnh. Không có yêu cầu nghĩa là: lấp lịch cho mọi kênh đang bật.)

Cấu hình kênh nằm trong `channels.config.mjs`: nền tảng, số video/ngày, giờ đăng, chủ đề, tài khoản. Mỗi tài khoản trỏ tới key Zernio qua `apiKeyEnv`, key nằm trong `.env` (không in ra). Mọi thao tác với Zernio đi qua `node scripts/publish.mjs` (chạy không tham số để xem lệnh). Sổ `lich-dang.json` / `lich-dang.md` do script tự ghi. Video đã có bài trong sổ thì không bao giờ đăng lại.

Video lên Zernio thành công là xong: Zernio giữ file và tự đăng đúng giờ. Script **tự xoá video khỏi máy** theo `cleanupAfterPublish` (mặc định `'all'`: xoá cả thư mục).

Nội dung bài do script tự ghép, ngắn: caption, **tên đầy đủ của sản phẩm**, hashtag, ghi công nhạc (không tiêu đề; tiêu đề chỉ dùng cho YouTube; **TUYỆT ĐỐI không ghi giá tiền cố định trong caption, tiêu đề hay trên ảnh bìa `thumbnail.jpg`** để tránh gậy "Vi phạm về giá gây hiểu lầm" của TikTok Shop). YouTube có thêm link mua (`captionLink` trong `rules.config.mjs`); TikTok mặc định **đăng công khai tự động qua Zernio** (đã tắt chế độ bản nháp `tiktok.draft`) để bài tự lên đúng giờ với đủ caption + hashtag + nhãn AI + ảnh bìa (không link trong caption), sau khi bài lên người dùng mở app TikTok gắn giỏ hàng rồi đánh dấu bằng `cart`. Ảnh bìa là `thumbnail.jpg`. Nhãn nội dung AI được bật theo `aiLabel`.

Luật lịch (script tự áp, `channels.config.mjs`): mỗi kênh `videosPerDay` video/ngày — hiện **10 video/ngày** theo đúng 10 khung giờ cố định **`08:00, 09:00, 10:00, 12:00, 13:00, 15:30, 17:00, 18:00, 19:30, 20:00`** (mỗi video một giờ riêng, `postWindow: ['08:00', '20:30']`); **một ngày không có 2 video cùng sản phẩm**; sản phẩm đã đăng ngày D thì sớm nhất ngày D + `productGapDays` (mặc định 7) mới đăng lại. Đủ 10 video/ngày với `productGapDays: 7` cần ít nhất 10 × 7 = 70 sản phẩm xoay vòng (nếu kho sản phẩm chưa đủ 70 sản phẩm, có thể tạm giảm `productGapDays` trong `channels.config.mjs` khi người dùng yêu cầu hoặc bổ sung thêm sản phẩm bằng `/them-link`). Đừng đăng dồn nhiều video cùng giờ hay lặp một sản phẩm quá dày trong tuần: TikTok phạt tài khoản vì "tải lên số lượng lớn video trùng lặp". Không lách luật bằng `--allow-same-product` trừ khi người dùng bảo. Video bị bước soát lời thoại báo lỗi (nhân vật nói lặp, thiếu câu, nói khác kịch bản; ghi ở `render.json`) thì `schedule` từ chối và `--auto` bỏ qua: báo người dùng lỗi gì, chỉ thêm `--allow-dialogue-issues` khi người dùng đã nghe lại và đồng ý đăng.

Lịch đầy đủ cho người xem: `lich-dang.md` (script tự viết lại mỗi lần `plan`/`schedule`/`status`/`cart`, hoặc `node scripts/publish.mjs md`): từng ngày, từng slot (10 khung giờ/ngày), bài đã đăng có link kèm trạng thái `🛒 đã gắn giỏ` / `🛒 chưa gắn giỏ`, slot trống có video đề xuất, vòng quay sản phẩm kèm link gắn giỏ.

> **Gọi `/dang-video` từ Dashboard, `/auto-pipeline` (Telegram Bot Worker) hoặc chat:** dù người dùng kích hoạt `/dang-video` trực tiếp trong khung chat, bấm nút từ Dashboard UI hay chạy tự hành trong [`/auto-pipeline`](../auto-pipeline/SKILL.md) (Telegram Bot Worker), luôn đi qua `node scripts/publish.mjs` để dùng chung một nguồn dữ liệu duy nhất (`lich-dang.json` + `channels.config.mjs`), không sửa tay `lich-dang.json` hay `lich-dang.md`. Sau khi chạy lệnh ghi (`schedule`, `cancel`, `reschedule`, `cart`…), Dashboard tự đọc lại trạng thái mới qua `node scripts/publish.mjs json`. Riêng khi được gọi bởi `/auto-pipeline` (chế độ `auto_with_gate`), video đã qua cổng kiểm định chất lượng được lên lịch thẳng bằng `schedule <video> --channel <id> --max-days 30` mà không dừng chờ duyệt tay `confirmBeforePosting`.

## Rẽ nhánh theo yêu cầu

- **Đổi cấu hình** (số video/ngày, giờ đăng, tạm dừng kênh, thêm kênh): sửa `channels.config.mjs` đúng chỗ người dùng nói, chạy `plan` để xác nhận, rồi dừng.
- **Thêm API key / tài khoản (xoay cấu hình)**: ghi key vào `.env` dưới một biến `ZERNIO_API_KEY_<tên>`. Chạy `accounts` để in sẵn các dòng `{platform, accountId, apiKeyEnv}`, điền vào `accounts` của kênh, hoặc tạo kênh mới với bộ tài khoản khác.
- **Chỉ video này lên nền tảng khác**: thêm `--platforms tiktok,youtube` vào `schedule`.
- **Xem lịch / trạng thái**: bước 1, báo lại, dừng.
- **Xuất JSON lịch đăng (cho Dashboard / công cụ khác)**: `node scripts/publish.mjs json [--channel <id>] [--days N]` — in ra stdout JSON sạch gồm cấu hình kênh (`videosPerDay`, 10 `postTimes`, `draft`, `productGapDays`, `hashtags`), danh sách `slots` kèm video đề xuất, `posts` (có `cartAttached`), `rotation` và `readyVideos` (không sửa file, không in log thừa).
- **Đánh dấu đã gắn giỏ hàng TikTok**: sau khi người dùng mở app TikTok gắn link sản phẩm/giỏ hàng cho bài đã lên, chạy `node scripts/publish.mjs cart <video> --channel <id>` để ghi `cartAttached: true` vào `lich-dang.json` và đổi hiển thị sang `🛒 đã gắn giỏ` trong `lich-dang.md`. Cần bỏ đánh dấu (đặt lại `cartAttached: false`, hiển thị `🛒 chưa gắn giỏ`) thì thêm `--undo`: `node scripts/publish.mjs cart <video> --channel <id> --undo`.
- **Hủy một bài**: `cancel <video> --channel <id>`, rồi `plan`.
- **Hashtag của bài** (`channels.config.mjs`): caption gắn `hashtags` (hashtag thương hiệu kênh, hiện `#vukaykhampha #vukayreview #daocaorau`) trước, rồi khi `mergeScriptHashtags: true` thêm hashtag sản phẩm trong `script.json` (bỏ trùng), tổng tối đa `maxHashtags` (hiện 8). Hashtag kịch bản không vừa nằm ở cột "Thêm vào" của `hashtag-goi-y.md` (script tự viết lại). Đổi bộ hashtag thương hiệu thì sửa đúng chỗ đó rồi chạy `sync-settings --channel <id>` cho các bài đang chờ.
- **Mặc định đăng công khai tự động qua Zernio (tắt draft)**: `tiktok.draft` đang tắt nên Zernio tự đăng công khai đúng giờ theo 10 khung giờ cố định với đủ caption, hashtag, nhãn AI, ảnh bìa; người dùng xem trước ở mục 📝 Caption sắp đăng trong `lich-dang.md` (cần sửa thì sửa qua `PUT /posts/{id}` hoặc dashboard Zernio; `status` tự lấy caption mới). Giỏ hàng vẫn phải gắn trong app TikTok sau khi bài lên (API TikTok không gắn được), gắn xong dùng `cart <video> --channel <id>` để đánh dấu. Chỉ bật **TikTok nháp** (`tiktok: {draft: true}`) khi người dùng yêu cầu: video vào hộp thư nháp app, TikTok bỏ caption nên phải tự dán, giới hạn tối đa 5 nháp chờ/24h. Bật/tắt nháp xong chạy `sync-settings --channel <id>`.
- **Đổi số video/ngày, giờ đăng hay `productGapDays`**: sửa `channels.config.mjs`, rồi `reschedule --channel <id> --dry-run` xem bảng dời, đúng thì chạy lại không có `--dry-run` (dời bài đang chờ trên Zernio, không tải lại video). Dời một bài sang giờ cụ thể: `reschedule <video> --channel <id> --at "YYYY-MM-DD HH:mm"`. Hoán đổi khung giờ giữa hai bài đang chờ trên cùng kênh: `swap <videoA> <videoB> --channel <id>` (dùng khi kéo thả trực tiếp hai bài trên Dashboard UI).
- **Đồng bộ lịch thật từ Zernio (`sync`)**: chạy `node scripts/publish.mjs sync [--channel <id>]` để kéo mọi bài đang chờ đăng / đã đăng từ Zernio về `lich-dang.json` (tránh trùng slot với bài lên từ máy khác hoặc Zernio Studio); `schedule` và `status` cũng tự đồng bộ trước khi chạy.
- **Đăng ngay / giờ cụ thể / tràn ngày tự động (`--max-days <N>`):** `schedule <video> --channel <id> --now`, `--at "YYYY-MM-DD HH:mm"`, hoặc không truyền `--at`/`--now` kèm `--max-days <N>` (mặc định quét tối đa **30 ngày tới** theo đúng 10 khung giờ/ngày, tự tràn sang ngày thứ 4, 5… hợp luật `productGapDays` nếu hôm nay / 3 ngày tới đã kín 10/10 slot). Thêm `--json` để in kèm 1 dòng JSON kết quả cho worker/công cụ tự động.
- **Còn lại** (lấp lịch): bước 1 → 5.

## 1. Đọc tình hình

`node scripts/publish.mjs status` rồi `node scripts/publish.mjs plan`. Bài `failed`/`partial`: lỗi tạm thời thì `retry <video> --channel <id>`; lỗi do nội dung thì báo người dùng. Xong khi biết, cho từng kênh, các slot trống trong `daysAhead` ngày và danh sách video ứng viên (đã có `video.mp4`, chưa đăng).

## 2. Ghép video vào slot

`plan` đã in bảng đề xuất slot → video theo luật (video làm sớm hơn đi trước, không trùng sản phẩm trong khoảng `productGapDays`, một video chỉ lên một kênh). Dùng đúng bảng đó. Slot `trống` nghĩa là thiếu video của một sản phẩm **khác**: ghi rõ thiếu bao nhiêu và gợi ý sản phẩm nào (sản phẩm `researched` chưa có video, hoặc thêm link sản phẩm mới bằng `/them-link`), không lấp bằng video cùng sản phẩm.

## 3. Duyệt

Lập bảng giờ đăng → kênh → video (tiêu đề, sản phẩm) hoặc "video mới: <sản phẩm, style>". `confirmBeforePosting: true` thì chờ người dùng đồng ý. `false` (hoặc đang chạy tự hành trong `/auto-pipeline` — Telegram Bot Worker sau khi video đã vượt qua cổng kiểm định `auto_with_gate`) thì làm tiếp luôn.

## 4. Làm video còn thiếu và lên lịch

- Video mới: làm theo [lam-nhieu-video-aff](../lam-nhieu-video-aff/SKILL.md) (sản phẩm `researched` chưa có video, hoặc biến thể mới).
- Lên lịch đúng bảng đề xuất của `plan` (mỗi kênh một lệnh; thêm `--dry-run` để xem trước nội dung bài, `--max-days <N>` để cho phép tự tràn sang các ngày tiếp theo ngoài `daysAhead: 3`, `--json` để in kèm 1 dòng JSON kết quả):

```bash
node scripts/publish.mjs schedule --auto --channel <id>
# Hoặc cho phép tràn sang các ngày tiếp theo (vd. tối đa 30 ngày theo lịch 10 khung giờ/ngày):
node scripts/publish.mjs schedule --auto --channel <id> --max-days 30
```

Hoặc chỉ định video (mỗi video tự tìm slot trống sớm nhất hợp luật sản phẩm, mặc định tự tràn ngày tối đa **30 ngày tới** hoặc theo `--max-days <N>`):

```bash
node scripts/publish.mjs schedule <video 1> <video 2> … --channel <id> --max-days 30
```

(Lưu ý: lệnh `plan` vẫn giữ mặc định `daysAhead: 3` ngày để bảng xem nhanh gọn; cần xem xa hơn thì truyền `node scripts/publish.mjs plan --days 14`.)

Dòng `✖` thì đọc lỗi, sửa rồi chạy lại phần còn thiếu. Xong khi `plan` không còn slot trống (hoặc phần trống là do người dùng bỏ bớt).

## 5. Báo lại

Báo dạng bảng: giờ đăng, kênh, video, sản phẩm, trạng thái từng nền tảng (kèm link và trạng thái gắn giỏ `🛒` với bài đã đăng), lỗi nếu có, slot còn trống và thiếu video sản phẩm nào, các video đã dọn khỏi máy (dòng `🧹`). Chỉ người dùng tới `lich-dang.md` (hoặc Dashboard). Nhắc: TikTok qua API **không gắn được giỏ hàng TikTok Shop**, bài TikTok tự đăng công khai đủ caption + hashtag rồi người dùng mở app gắn giỏ (link sản phẩm có trong bảng vòng quay của `lich-dang.md`) và đánh dấu bằng `node scripts/publish.mjs cart <video> --channel <id>`. Cuối cùng chạy `npm run cleanup`.
