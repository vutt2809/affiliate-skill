---
name: dang-video
description: "Lên lịch đăng video affiliate qua Zernio (TikTok, YouTube…): lấp slot trống bằng video đã làm, thiếu thì làm thêm, xem/hủy lịch, đổi số video mỗi ngày, thêm kênh/tài khoản. Đăng xong tự xoá file trong máy. Người dùng gọi /dang-video [yêu cầu] (Codex: $dang-video …)."
disable-model-invocation: true
---

Yêu cầu: $ARGUMENTS

(Nếu dòng trên còn nguyên chữ `$ARGUMENTS`, yêu cầu là phần người dùng viết sau tên lệnh. Không có yêu cầu nghĩa là: lấp lịch cho mọi kênh đang bật.)

Cấu hình kênh nằm trong `channels.config.mjs`: nền tảng, số video/ngày, giờ đăng, chủ đề, tài khoản. Mỗi tài khoản trỏ tới key Zernio qua `apiKeyEnv`, key nằm trong `.env` (không in ra). Mọi thao tác với Zernio đi qua `node scripts/publish.mjs` (chạy không tham số để xem lệnh). Sổ `lich-dang.json` / `lich-dang.md` do script tự ghi. Video đã có bài trong sổ thì không bao giờ đăng lại.

Video lên Zernio thành công là xong: Zernio giữ file và tự đăng đúng giờ. Script **tự xoá video khỏi máy** theo `cleanupAfterPublish` (mặc định `'all'`: xoá cả thư mục).

Nội dung bài do script tự ghép, ngắn: caption, **tên đầy đủ của sản phẩm**, ghi công nhạc (không tiêu đề; tiêu đề chỉ dùng cho YouTube). YouTube có thêm link mua (`captionLink` trong `rules.config.mjs`); TikTok chỉ có tên sản phẩm, không link, **đăng công khai**, người dùng tự gắn giỏ hàng trong app sau khi bài lên. Ảnh bìa là `thumbnail.jpg`. Nhãn nội dung AI được bật theo `aiLabel`.

Luật lịch (script tự áp, `channels.config.mjs`): mỗi kênh `videosPerDay` video/ngày (hiện 2, lúc 11:30 và 20:00, mỗi video một giờ riêng); **một ngày không có 2 video cùng sản phẩm**; sản phẩm đã đăng ngày D thì sớm nhất ngày D + `productGapDays` (hiện 7) mới đăng lại. Đủ 2 video/ngày cần ít nhất 2 × 7 = 14 sản phẩm xoay vòng. Đừng đăng dồn nhiều video cùng giờ hay nhiều video một sản phẩm trong tuần: TikTok đã phạt tài khoản vì "tải lên số lượng lớn video trùng lặp". Không lách luật bằng `--allow-same-product` trừ khi người dùng bảo. Video bị bước soát lời thoại báo lỗi (nhân vật nói lặp, thiếu câu, nói khác kịch bản; ghi ở `render.json`) thì `schedule` từ chối và `--auto` bỏ qua: báo người dùng lỗi gì, chỉ thêm `--allow-dialogue-issues` khi người dùng đã nghe lại và đồng ý đăng.

Lịch đầy đủ cho người xem: `lich-dang.md` (script tự viết lại mỗi lần `plan`/`schedule`/`status`, hoặc `node scripts/publish.mjs md`): từng ngày, từng slot, bài đã đăng có link, slot trống có video đề xuất, vòng quay sản phẩm kèm link gắn giỏ.

## Rẽ nhánh theo yêu cầu

- **Đổi cấu hình** (số video/ngày, giờ đăng, tạm dừng kênh, thêm kênh): sửa `channels.config.mjs` đúng chỗ người dùng nói, chạy `plan` để xác nhận, rồi dừng.
- **Thêm API key / tài khoản (xoay cấu hình)**: ghi key vào `.env` dưới một biến `ZERNIO_API_KEY_<tên>`. Chạy `accounts` để in sẵn các dòng `{platform, accountId, apiKeyEnv}`, điền vào `accounts` của kênh, hoặc tạo kênh mới với bộ tài khoản khác.
- **Chỉ video này lên nền tảng khác**: thêm `--platforms tiktok,youtube` vào `schedule`.
- **Xem lịch / trạng thái**: bước 1, báo lại, dừng.
- **Hủy một bài**: `cancel <video> --channel <id>`, rồi `plan`.
- **Hashtag cố định của kênh** (`hashtags` trong kênh, hiện `[]` = caption không có hashtag): caption chỉ gắn đúng các hashtag đó thay cho hashtag AI viết; người dùng tự thêm hashtag khác trong app, theo bảng `hashtag-goi-y.md` (script tự viết lại mỗi lần sổ đăng bài đổi, lấy từ `hashtags` của script.json). Không tự thêm hashtag khác vào caption.
- **Mặc định tự đăng đủ thông tin**: caption, hashtag, nhãn AI, ảnh bìa đi kèm bài và lên đúng giờ; người dùng chỉ xem trước ở mục 📝 Caption sắp đăng trong `lich-dang.md`, có vấn đề mới bảo sửa (sửa caption: `PUT /posts/{id}` qua Zernio hoặc dashboard; `status` tự lấy caption mới). Giỏ hàng vẫn phải gắn trong app sau khi bài lên (API TikTok không gắn được). **TikTok nháp** (`tiktok: {draft: true}` trong kênh, đang tắt): video vào hộp thư nháp app, TikTok bỏ caption nên người dùng phải tự dán; tối đa 5 nháp chờ/24h. Bật/tắt nháp xong chạy `sync-settings --channel <id>`.
- **Đổi số video/ngày, giờ đăng hay `productGapDays`**: sửa `channels.config.mjs`, rồi `reschedule --channel <id> --dry-run` xem bảng dời, đúng thì chạy lại không có `--dry-run` (dời bài đang chờ trên Zernio, không tải lại video). Dời một bài sang giờ cụ thể: `reschedule <video> --channel <id> --at "YYYY-MM-DD HH:mm"`.
- **Đăng ngay / giờ cụ thể**: `schedule <video> --channel <id> --now` hoặc `--at "YYYY-MM-DD HH:mm"`.
- **Còn lại** (lấp lịch): bước 1 → 5.

## 1. Đọc tình hình

`node scripts/publish.mjs status` rồi `node scripts/publish.mjs plan`. Bài `failed`/`partial`: lỗi tạm thời thì `retry <video> --channel <id>`; lỗi do nội dung thì báo người dùng. Xong khi biết, cho từng kênh, các slot trống trong `daysAhead` ngày và danh sách video ứng viên (đã có `video.mp4`, chưa đăng).

## 2. Ghép video vào slot

`plan` đã in bảng đề xuất slot → video theo luật (video làm sớm hơn đi trước, không trùng sản phẩm trong khoảng `productGapDays`, một video chỉ lên một kênh). Dùng đúng bảng đó. Slot `trống` nghĩa là thiếu video của một sản phẩm **khác**: ghi rõ thiếu bao nhiêu và gợi ý sản phẩm nào (sản phẩm `researched` chưa có video, hoặc thêm link sản phẩm mới bằng `/them-link`), không lấp bằng video cùng sản phẩm.

## 3. Duyệt

Lập bảng giờ đăng → kênh → video (tiêu đề, sản phẩm) hoặc "video mới: <sản phẩm, style>". `confirmBeforePosting: true` thì chờ người dùng đồng ý. `false` thì làm tiếp luôn.

## 4. Làm video còn thiếu và lên lịch

- Video mới: làm theo [lam-nhieu-video-aff](../lam-nhieu-video-aff/SKILL.md) (sản phẩm `researched` chưa có video, hoặc biến thể mới).
- Lên lịch đúng bảng đề xuất của `plan` (mỗi kênh một lệnh; thêm `--dry-run` để xem trước nội dung bài):

```bash
node scripts/publish.mjs schedule --auto --channel <id>
```

Hoặc chỉ định video (mỗi video vào slot trống sớm nhất hợp luật sản phẩm): `schedule <video 1> <video 2> … --channel <id>`.

Dòng `✖` thì đọc lỗi, sửa rồi chạy lại phần còn thiếu. Xong khi `plan` không còn slot trống (hoặc phần trống là do người dùng bỏ bớt).

## 5. Báo lại

Báo dạng bảng: giờ đăng, kênh, video, sản phẩm, trạng thái từng nền tảng (kèm link với bài đã đăng), lỗi nếu có, slot còn trống và thiếu video sản phẩm nào, các video đã dọn khỏi máy (dòng `🧹`). Chỉ người dùng tới `lich-dang.md`. Nhắc: TikTok qua API **không gắn được giỏ hàng TikTok Shop**, bài TikTok đăng công khai rồi người dùng tự gắn giỏ trong app (link sản phẩm có trong bảng vòng quay của `lich-dang.md`). Cuối cùng chạy `npm run cleanup`.
