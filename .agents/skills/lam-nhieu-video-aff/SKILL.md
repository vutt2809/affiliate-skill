---
name: lam-nhieu-video-aff
description: "Làm video affiliate theo lô: nhiều sản phẩm × nhiều biến thể (mỗi biến thể một hook/phong cách), chia đều cho các tài khoản Google Flow, rồi (tuỳ chọn) lên lịch đăng. Người dùng gọi /lam-nhieu-video-aff [links|slugs|tất cả sản phẩm mới] [số biến thể] [style] (Codex: $lam-nhieu-video-aff …)."
disable-model-invocation: true
---

Yêu cầu: $ARGUMENTS

(Nếu dòng trên còn nguyên chữ `$ARGUMENTS`, yêu cầu là phần người dùng viết sau tên lệnh. Không chỉ định sản phẩm = mọi sản phẩm `researched` chưa có video nào; không chỉ định số biến thể = `variantsPerProduct` trong config.)

## 1. Danh sách việc

1. Link mới: làm [them-link](../them-link/SKILL.md) cho tất cả (lấy thông tin theo lô, tự động lọc chất lượng sản phẩm, research song song bằng subagent).
2. `node scripts/links.mjs list` và `node scripts/flow.mjs accounts`. **Loại bỏ ngay các sản phẩm `rejected` hoặc không đạt `productQuality`** (sao thấp < 4.3★, 0 đánh giá kèm lượt bán thấp, review kém) khỏi lô và **cảnh báo rõ cho người dùng** trước khi lập bảng tạo video. Tính số clip cần làm (15s = 1 clip, 30s = 2 clip) và so với số clip còn làm được mà `flow.mjs accounts` in ra (credit còn lại của từng tài khoản, khoảng 60 credit/clip; tài khoản hết credit thì xem giờ reset).
3. Lập bảng: sản phẩm → các biến thể (style, hook, thời lượng, nhân vật, concept trang phục). Các biến thể của cùng sản phẩm phải khác hook và khác góc kể. Chạy `node scripts/lint.mjs --recent` trước: xếp style xen kẽ để không có 3 video liền cùng style tính cả các video gần đây (lint chặn), tiêu đề trong lô không mở đầu cùng một kiểu, và concept trang phục: `new-video.mjs` tự chọn mỗi video một kiểu dáng lâu chưa mặc, hợp sản phẩm (tạo các video của lô lần lượt, không song song, để mỗi video thấy concept của video trước); ghi concept máy chọn vào bảng, chỉ đổi khi không hợp, và lấy ở đầu danh sách kiểu dáng của `lint.mjs --recent` (cùng kiểu dáng khác màu như hai bộ `tre-vai-om-*` cũng tính là trùng: 3 video gần nhất lint chặn, 10 video cảnh báo). Thiếu sức chứa thì nói rõ làm được bao nhiêu hôm nay. Quá 10 video thì đưa bảng cho người dùng duyệt trước.

## 2. Viết kịch bản

Mỗi biến thể: `node scripts/new-video.mjs <slug> --style … --duration … --character …`, viết script.json theo [lam-video-aff](../lam-video-aff/SKILL.md) bước 3, lint qua. Nhiều sản phẩm thì giao mỗi sản phẩm cho một subagent (đưa nó đường dẫn research.md, docs/kich-ban.md, các thư mục video cần điền, và yêu cầu lint qua). Mỗi kịch bản ghi `thumbnail.headline` (tiêu đề ảnh bìa, `*…*` quanh cụm cần tô màu; dưới tiêu đề tự có ảnh sạch và tên sản phẩm). Giao cho subagent thì ghi rõ style, kiểu mở đầu tiêu đề và concept trang phục đã chốt trong bảng cho từng video (subagent chạy song song không thấy lựa chọn của nhau, dễ chọn trùng concept). Lint so mỗi kịch bản với cả các kịch bản khác trong lô (đọc chung thư mục `videos/`), nên lỗi style 3 video liền có thể chỉ hiện khi đủ cả lô: lint lại tất cả sau khi các subagent xong. Xong khi mọi video đều lint qua.

## 3. Tạo video

```bash
node scripts/make.mjs <video1> <video2> …
```

Chạy nền. Video lỗi không chặn video sau, cuối lệnh có tổng kết. Tài khoản Flow được xoay tự động cho từng clip. Hết tài khoản thì các video còn lại báo lỗi: dừng, báo người dùng và để phần còn lại cho lần sau (chạy lại lệnh, clip đã có được giữ).

## 4. Soát và báo lại

Soát `check.jpg` và `thumbnail.jpg` từng video như lam-video-aff bước 5 (ảnh bìa: rõ mặt, tiêu đề tô đúng cụm, thẻ ảnh đúng sản phẩm và không phải poster đầy chữ). Báo bảng: video, sản phẩm, style, concept trang phục, hook, thời lượng, trạng thái. Người dùng muốn đăng luôn thì làm [dang-video](../dang-video/SKILL.md). Cuối cùng chạy `npm run cleanup`.
