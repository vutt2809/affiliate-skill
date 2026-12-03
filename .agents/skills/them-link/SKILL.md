---
name: them-link
description: "Nhập link affiliate TikTok Shop (1 hoặc nhiều link, dán vào chat hoặc file .txt/.csv), lấy thông tin sản phẩm và viết research.md phân tích vì sao người dùng cần sản phẩm. Người dùng gọi /them-link <link…|file> (Codex: $them-link …)."
disable-model-invocation: true
---

Yêu cầu: $ARGUMENTS

(Nếu dòng trên còn nguyên chữ `$ARGUMENTS`, yêu cầu là phần người dùng viết sau tên lệnh. Không có link nào thì hỏi người dùng dán link.)

Mọi thao tác với link đi qua `node scripts/links.mjs` (chạy không tham số để xem lệnh). Không sửa tay `products.json`.

## 1. Thêm link

- Link dán trong chat: `node scripts/links.mjs add <link1> <link2> …` (thêm `--note "…"` nếu người dùng ghi chú).
- File: `node scripts/links.mjs import <file>`.

Link trùng sản phẩm đã có thì script tự bỏ qua. Link không phải TikTok thì báo người dùng (hiện chỉ hỗ trợ TikTok Shop). Xong khi mỗi link mới có slug.

## 2. Lấy thông tin sản phẩm

`node scripts/links.mjs fetch` (mặc định lấy mọi sản phẩm `new`/`error`/`captcha`, mở song song 3 trang trong Chrome chạy ngầm, profile `auto` dùng chung với Google Flow, không có popup).

- `captcha`: KHÔNG tự vượt. Báo người dùng chạy `node scripts/links.mjs fetch --visible` để tự giải CAPTCHA trong cửa sổ Chrome, hoặc đăng nhập TikTok một lần bằng `node scripts/login.mjs auto https://www.tiktok.com/login`, rồi fetch lại.
- `error` trang trống: thường do chưa đăng nhập TikTok (như trên).

Xong khi sản phẩm ở trạng thái `fetched` (hoặc `rejected` nếu không đạt chất lượng) và `products/<slug>/` có page.txt, meta.json, images/.

## 2b. Kiểm tra chất lượng sản phẩm (bắt buộc trước khi research / làm video)

`links.mjs fetch` tự trích `rating` (số sao), `reviewCount`, `soldCount` và đối chiếu với `rules.config.mjs → productQuality` (mặc định `minRating: 4.3`, `minReviews: 10`, `minSold: 50`). Sau khi fetch, kiểm tra thêm `page.txt`:
- **Từ chối (`rejected`) & cảnh báo người dùng** nếu:
  - `status === 'rejected'` hoặc số sao `< 4.3★`
  - Chưa có đánh giá nào (`0 review`) kèm lượt bán thấp
  - Review thật trong `page.txt` cho thấy hàng kém chất lượng / lừa đảo / lỗi hàng loạt
  → Chạy `node scripts/links.mjs set <slug> status=rejected qualityNote="<lý do>"` (nếu script chưa tự đánh dấu), **bỏ qua bước 3**, ghi rõ lý do trong bảng báo lại và **từ chối tạo video** cho sản phẩm này.
- **Cảnh báo (vẫn có thể làm nếu review ổn)** nếu ít đánh giá (`< 10`) hoặc ít lượt bán (`< 50`), hoặc chưa trích được số sao: ghi rõ cảnh báo cho người dùng biết.

## 3. Tìm hiểu sản phẩm → research.md

Với từng sản phẩm `fetched` (làm song song bằng subagent nếu nhiều hơn 3):

1. Đọc `products/<slug>/page.txt`, `data.txt` (tìm review, thông số, số đã bán, điểm đánh giá), `meta.json`. Xem `screenshot.jpg` và vài ảnh trong `images/` để mô tả đúng ngoại hình sản phẩm và chọn ảnh tham chiếu tốt nhất (sản phẩm rõ, đủ chi tiết, ít chữ và nền rối).
2. Viết `products/<slug>/research.md` theo khung trong [docs/kich-ban.md](../../../docs/kich-ban.md) mục 1. Trọng tâm: **tại sao người dùng cần sản phẩm** (nỗi đau cụ thể → khoảnh khắc cần), rào cản mua, điểm "aha", và danh sách claim được phép nói **kèm nguồn**. Không bịa thông số. Trang thiếu thông tin thì ghi "không rõ".
3. **Ảnh sạch** (thẻ sản phẩm trên ảnh bìa và ảnh tham chiếu gửi lên Flow đều lấy từ đây; ảnh poster đầy chữ sẽ hiện nguyên trên ảnh bìa):
   - `node scripts/links.mjs images <slug>`, xem từng ảnh rồi `image-set <slug> <ảnh> state=sach | cat-duoc crop=W:H:X:Y | ban note="…"` (sạch = chỉ có sản phẩm, nền trơn, không chữ, sticker, giá, logo shop, người mẫu).
   - Ảnh `cat-duoc`: `node scripts/links.mjs crop <slug> <ảnh>` → `images/clean-<tên>.jpg`.
   - Không có ảnh sạch nào mà có ảnh `ban` thấy rõ sản phẩm: `node scripts/links.mjs clean-image <slug> <ảnh>` (Google Flow tạo ảnh, 0 credit, chạy nền) → `images/ai-clean-<tên>.jpg`; so với ảnh gốc (hình dáng, màu, logo, chữ trên nhãn) rồi `image-set … state=sach`, sai thì xoá.
   - Không làm được ảnh sạch nào: ghi chú trong bảng báo lại.
4. `node scripts/links.mjs set <slug> status=researched visual="<ngoại hình ngắn: màu, chất liệu, hình dáng>" refImage=images/<ảnh sạch tốt nhất> category="<nhóm>" shortName="<tên ngắn ≤ 6 từ, hiện trên ảnh bìa>"`

Xong khi mọi sản phẩm mới đều `researched` và có ảnh sạch (hoặc ghi rõ vì sao không).

## 4. Báo lại

(Bảng có thêm cột ảnh sạch: tên file, hoặc "không có".)

Bảng: slug, tên ngắn, giá, nhóm, nhân vật và style gợi ý (từ research.md), trạng thái. Gợi ý bước tiếp: `/lam-video-aff <slug>` hoặc `/lam-nhieu-video-aff`.
