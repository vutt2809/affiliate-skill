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
3. Lập bảng: sản phẩm → các biến thể (style, **công thức Hook sắc bén** trong 8 công thức ở `docs/kich-ban.md` mục 2b, **1 Điểm chí mạng (Killer Proof)** + **1 Điểm hay bất ngờ (Bonus Wow)** lấy từ `research.md`, thời lượng, nhân vật, concept trang phục). Các biến thể của cùng sản phẩm phải khác công thức hook và khác góc kiểm chứng; **TUYỆT ĐỐI KHÔNG** đưa điểm trừ / lưu ý / chê vào kịch bản; cấm dùng hook nhạt kiểu "Chỉ X nghìn mà có Y?", mở đầu chung chung hay khen sáo rỗng. Chạy `node scripts/lint.mjs --recent` trước: xếp style xen kẽ để không có 3 video liền cùng style tính cả các video gần đây (lint chặn), tiêu đề trong lô không mở đầu cùng một kiểu, và concept trang phục: `new-video.mjs` tự chọn mỗi video một kiểu dáng lâu chưa mặc, hợp sản phẩm (tạo các video của lô lần lượt, không song song, để mỗi video thấy concept của video trước); ghi concept máy chọn vào bảng, chỉ đổi khi không hợp, và lấy ở đầu danh sách kiểu dáng của `lint.mjs --recent` (cùng kiểu dáng khác màu như hai bộ `tre-vai-om-*` cũng tính là trùng: 3 video gần nhất lint chặn, 10 video cảnh báo). Thiếu sức chứa thì nói rõ làm được bao nhiêu hôm nay. Quá 10 video thì đưa bảng cho người dùng duyệt trước.

## 2. Viết kịch bản

Mỗi biến thể: `node scripts/new-video.mjs <slug> --style … --duration … --character …`, viết `script.json` theo [lam-video-aff](../lam-video-aff/SKILL.md) bước 3, lint qua. Bắt buộc áp dụng cho mọi kịch bản trong lô:
- **Nói & viết TRỰC TIẾP vào sản phẩm — GỌN SẮC, KHÔNG LAN MAN (`docs/kich-ban.md` mục 2h):** `title` (6–13 từ, ≤ 65 ký tự) và `caption` (đúng 1 câu ≤ 80 ký tự) đập thẳng vào **[Tên sản phẩm] + [Điểm hay / điều bất ngờ nhất]**; **CẤM** mở bằng `"Test… / Bóc thử… / Rót test… / Review… / Soi kỹ…"`, **CẤM** dặn dò mua hàng lan man (`"nhớ chọn đủ… / nhớ coi kỹ phân loại… / đúng cỡ… / coi chừng…"`) trong `title`, `caption`, `hookText` và lời thoại.
- **Hook RÕ SẢN PHẨM ngay giây đầu & 100% KHEN + ĐIỀU BẤT NGỜ (TUYỆT ĐỐI CẤM điểm trừ / lưu ý / chê)** (1 trong 8 công thức rõ món ở `docs/kich-ban.md` mục 2b: câu đầu 10–18 từ + `hookText` ≤ 9 từ + `thumbnail.headline` BẮT BUỘC gọi rõ tên sản phẩm đời thường gắn điểm hay/bất ngờ hấp dẫn; CẤM mở mơ hồ `"loại này/chỗ này"` và **CẤM TUYỆT ĐỐI** mọi đoạn `"điểm trừ / nhược điểm / lưu ý / chê / ai không nên mua"` ở bất kỳ vị trí nào trong video) + **mạch review sắc gọn** (**Hook rõ sản phẩm → 1 Killer Proof bằng mắt → 1 Điểm hay bất ngờ Bonus Wow đầu Clip 2 → Phủ định giá mở (mỗi tài khoản một giá) & CTA**), không liệt kê dàn trải 4–5 tính năng.
- **Chống gậy giá TikTok Shop (`docs/kich-ban.md` mục 2f):** TUYỆT ĐỐI không hiển thị hay ghi giá lên video, `thumbnail`, `title`, `caption`, `hookText`, `hashtags`; lời thoại CẤM nói giá cố định (*"chỉ 57K"*, *"57 nghìn"*) và CẤM hứa trần/sàn (*"chưa tới 60K"*, *"dưới 100K"*) — xoay vòng lối **phủ định 3 mốc giảm dần kẹp trên & dưới giá thật viết bằng chữ** (vd SP ~57K: *"không phải một trăm, không phải sáu mươi, cũng không phải năm mươi nghìn đâu. Mỗi tài khoản thấy một mức giá khác nhau, bấm giỏ hàng góc trái xem giá của mình nhé"*) hoặc không nhắc con số giá nào, đổi mẫu giữa các video liên tiếp.
- **Đa dạng góc quay điện ảnh & khung cảnh (`docs/kich-ban.md` mục 2g):** mỗi video trong lô đổi hẳn không gian giữa **trong nhà đúng công năng** (bếp, phòng tắm, bàn làm việc, lối vào nhà, ban công) và **ngoài trời / trên đường** (vỉa hè phố cây xanh, cạnh xe máy/ô tô, quán cà phê ngoài trời, sân vườn/bờ hồ); ghi rõ trong `camera` & `action` **3–4 góc quay mỗi clip** (đi từ phía sau/xa lại gần, cận mặt rõ biểu cảm, macro tay test thật, tracking bước đi / góc nghiêng 45°) kèm câu **Open Loop giữ chân** cuối Clip 1 nối sang Clip 2.
- **KHÔNG tạo phụ đề lời nói chạy suốt video:** mặc định đã tắt `assemble.subtitles: false` (chỉ giữ chữ ở `thumbnail.jpg` và dòng `hookText` ~2.8 giây đầu video); không ghi `"subtitles": true` vào `script.json`.
- **Diễn xuất vui vẻ, tươi cười tự nhiên vừa phải — không lố, không cười khặt khặt cuối clip**: dùng biểu cảm cởi mở thân thiện (`mỉm cười nhẹ`, `tươi tắn`, `gật đầu khép môi khi chốt`), tránh mặt nghiêm nghị cứng nhắc; cấm các từ kích cười lố/thành tiếng (`cười khặt khặt`, `cười khúc khích`, `cười toe toét`, `cười phá lên`, `haha`, `hihi`, `làm mặt lố`, `tếu táo`, `lầy lội`) trong `hook`, `action`, `camera`, `scene`; clip cuối Muse **≥ 28 từ** để không dư khoảng lặng.

Nhiều sản phẩm thì giao mỗi sản phẩm cho một subagent (đưa nó đường dẫn `research.md`, `docs/kich-ban.md`, các thư mục video cần điền, và yêu cầu tuân thủ mục 2b rõ sản phẩm ngay giây đầu + mục 2f không để giá + chỉ khen & nêu điều bất ngờ, TUYỆT ĐỐI không nói điểm trừ/lưu ý + lint qua sạch cả lỗi giá, lỗi điểm trừ/lưu ý, lỗi khác lẫn cảnh báo mở đầu khó hiểu/chưa rõ sản phẩm/hook chung chung/từ kích cười). Mỗi kịch bản ghi `thumbnail.headline` (tiêu đề ảnh bìa rõ tên sản phẩm & KHÔNG chứa giá, `*…*` quanh cụm cần tô màu; dưới tiêu đề tự có ảnh sạch và tên sản phẩm, không có giá). Giao cho subagent thì ghi rõ style, công thức hook, Killer Proof + Điểm hay bất ngờ (Bonus Wow), kiểu mở đầu tiêu đề và concept trang phục đã chốt trong bảng cho từng video (subagent chạy song song không thấy lựa chọn của nhau, dễ chọn trùng concept). Lint so mỗi kịch bản với cả các kịch bản khác trong lô (đọc chung thư mục `videos/`), nên lỗi style 3 video liền có thể chỉ hiện khi đủ cả lô: lint lại tất cả sau khi các subagent xong. Xong khi mọi video đều lint qua.

## 3. Tạo video

```bash
node scripts/make.mjs <video1> <video2> …
```

Chạy nền. Video lỗi không chặn video sau, cuối lệnh có tổng kết. Tài khoản Flow được xoay tự động cho từng clip. Hết tài khoản thì các video còn lại báo lỗi: dừng, báo người dùng và để phần còn lại cho lần sau (chạy lại lệnh, clip đã có được giữ).

## 4. Soát và báo lại

Soát `check.jpg` và `thumbnail.jpg` từng video như lam-video-aff bước 5 (ảnh bìa & video: **TUYỆT ĐỐI không hiện giá tiền**, rõ mặt, tiêu đề tô đúng cụm, thẻ ảnh đúng sản phẩm và không phải poster đầy chữ/tem giá; diễn xuất vui vẻ tươi cười tự nhiên vừa phải, **không mặt nghiêm nghị cứng nhắc, không biểu cảm lố và không cười khặt khặt cuối clip**; hook mở đầu trực quan và đúng 1 trọng tâm). Báo bảng: video, sản phẩm, **link sản phẩm (`affiliateUrl`/`url`) + mã sản phẩm (`productId`)** (để người dùng tiện thêm vào phần Trưng bày TikTok), style, concept trang phục, công thức hook, thời lượng, trạng thái. Người dùng muốn đăng luôn thì làm [dang-video](../dang-video/SKILL.md). Cuối cùng chạy `npm run cleanup`.
