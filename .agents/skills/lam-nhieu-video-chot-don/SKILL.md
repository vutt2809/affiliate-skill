---
name: lam-nhieu-video-chot-don
description: "Làm video affiliate kiểu người dẫn chốt đơn theo lô: nhân vật cầm sản phẩm trong kho/xưởng/showroom, nói nhanh ngay từ giây đầu, nói giá kiểu phủ định mở (KHÔNG hiển thị hay chốt giá cố định, mỗi tài khoản một mức giá khác nhau), 3 đoạn chèn (2 ảnh cảnh miễn phí + 1 clip B-roll Flow 4 giây), mũi tên chỉ giỏ hàng lúc chốt, không phụ đề. Mỗi video 3 clip Google Flow 10 giây cắt gọn còn 25–30 giây (~90–102 credit), một ảnh bộ trang phục sạch giữ outfit giống nhau cả 3 clip, xoay 5 trục (tư thế, vai, bối cảnh, mở đầu, hook) để các video trong lô không trùng nhau. Tự lo ảnh sạch, ảnh cảnh, clip B-roll, kịch bản, tạo clip, soát lời thoại. Người dùng gọi /lam-nhieu-video-chot-don [links|slugs|tất cả sản phẩm mới] [số biến thể] (Codex: $lam-nhieu-video-chot-don …)."
disable-model-invocation: true
---

Yêu cầu: $ARGUMENTS

(Nếu dòng trên còn nguyên chữ `$ARGUMENTS`, yêu cầu là phần người dùng viết sau tên lệnh. Không chỉ định sản phẩm = mọi sản phẩm `researched` chưa có video nào; không chỉ định số biến thể = `variantsPerProduct` trong config. Một sản phẩm cũng dùng lệnh này.)

Cách viết và lý do: [docs/kich-ban.md](../../../docs/kich-ban.md) mục 8. Style `chot_don` (`styleOptions.chot_don` trong affiliate.config.mjs): 3 clip Flow 10 giây, nhân vật tự nói bằng giọng Flow, bước ghép cắt khoảng im đầu/cuối mỗi clip theo giờ nói thật (thành phẩm 25–30 giây), không phụ đề, mũi tên + nút "Giỏ hàng" góc dưới trái lúc nói câu có "giỏ hàng", các đoạn `tvcInserts` dán hình đè lên lúc nhân vật vẫn nói.

## 1. Danh sách việc và credit

1. Link mới: làm [them-link](../them-link/SKILL.md) trước.
2. Chạy `node scripts/links.mjs list`, `node scripts/flow.mjs accounts`, `node scripts/tvc.mjs list` và `node scripts/lint.mjs --recent`.
3. Tính credit: mỗi video 3 clip 10 giây (khoảng 30 credit mỗi clip, 90 mỗi video; bảng giá thật: `node scripts/flow.mjs durations`, không tốn credit). Mỗi video chỉ **1 clip B-roll Flow** 4 giây (khoảng 12 credit, chỉ tạo khi sản phẩm chưa có clip còn đoạn chưa dùng), các đoạn chèn khác là ảnh cảnh. Làm sạch ảnh, ảnh cảnh, ảnh bộ trang phục trên Flow: 0 credit. Thường khoảng 90–102 credit mỗi video. So với credit từng tài khoản mà `flow.mjs accounts` in ra.
4. Lập bảng: sản phẩm → biến thể (5 trục: `pose`, `persona` + concept hợp vai, bối cảnh, `opening`, `hookFormula`; cùng `offerFormula` cách kể giá/ưu đãi, `ctaFormula` kiểu câu chốt) → các đoạn chèn (ảnh sạch nào với zoom gì, clip B-roll nào giây nào, hoặc "cần clip mới") → tình trạng ảnh (bao nhiêu ảnh sạch / cắt được / cần làm sạch). Concept: `new-video.mjs` tự chọn sẵn mỗi video một kiểu dáng lâu chưa mặc; đổi khi không hợp vai `persona`, lấy kiểu dáng ở đầu danh sách `lint.mjs --recent` và không lặp kiểu dáng trong lô (hai màu của `tre-vai-om-*` là cùng kiểu). Xếp concept, kiểu mở đầu tiêu đề, hook, cách kể giá và câu chốt khác các video gần đây (TikTok phạt video trùng lặp 16/11/2026): hai video liền nhau khác ít nhất 3/5 trục (docs/kich-ban.md mục 8) và không cùng một câu kể giá.
5. Báo người dùng bảng này kèm tổng credit trước khi gửi gì lên Flow. Quá 10 video, hoặc thiếu credit, thì chờ người dùng duyệt bảng rồi mới làm.

## 2. Ảnh sản phẩm sạch

Ảnh sạch là B-roll miễn phí (zoom/trượt chậm 2–3 giây) và là ảnh tham chiếu tốt cho Flow. Với từng sản phẩm:

1. `node scripts/links.mjs images <slug>`: ảnh chưa phân loại có dấu `?`. Xem từng ảnh rồi ghi trạng thái:
   - `node scripts/links.mjs image-set <slug> <ảnh> state=sach`: chỉ có sản phẩm, nền trơn, không chữ, sticker, giá, logo shop, người mẫu.
   - `state=cat-duoc crop=W:H:X:Y`: cắt ra được một vùng chỉ có sản phẩm (W:H:X:Y theo pixel ảnh gốc), rồi `node scripts/links.mjs crop <slug> <ảnh>` tạo `images/clean-<tên>.jpg` (sạch). Xem lại ảnh cắt: không dính chữ hay mép ảnh khác.
   - `state=ban note="…"`: chữ, sticker, giá hay người đè lên sản phẩm.
2. Ảnh `ban` mà sản phẩm rõ: `node scripts/links.mjs clean-image <slug>` (chạy nền; Google Flow chế độ tạo ảnh Nano Banana, 0 credit, mỗi lúc một lệnh dùng Chrome) tạo `images/ai-clean-<tên>.jpg` trạng thái `ai-chua-soat`.
3. **Soát từng ảnh AI so với ảnh gốc**: đúng hình dáng, màu, số lượng, logo và chữ trên nhãn (AI có thể vẽ lại sai). Đúng thì `image-set <slug> ai-clean-<tên>.jpg state=sach`; sai thì xoá file đó.
4. Sản phẩm chưa có ảnh tham chiếu sạch (`refImage`) thì đặt ảnh sạch tốt nhất làm tham chiếu: `node scripts/links.mjs set <slug> refImage=images/<ảnh sạch>`.
5. **Ảnh cảnh cho đoạn chèn** (bắt buộc nếu muốn dùng ảnh làm đoạn chèn): `node scripts/links.mjs scene-image <slug> "<cảnh 1>" "<cảnh 2>"` (chạy nền, 0 credit) tạo `images/scene-N.jpg` khung dọc 9:16, sản phẩm đặt trong cảnh hợp với sản phẩm và claim; đổi kiểu giữa các video: hero (bục, nguyên liệu), không gian (lơ lửng nền tối), macro (cận chi tiết), dùng thật (đúng chỗ dùng trong nhà). Soát nhãn như bước 3 rồi `image-set … state=sach`. Ảnh nền trắng không dùng làm đoạn chèn (hiện thành ô vuông trên nền mờ).
6. Không có ảnh sạch nào: ghi cảnh báo vào bảng; không có ảnh cảnh thì video chỉ còn 1 đoạn chèn (clip B-roll), báo người dùng chọn làm tiếp hay tạo thêm clip (tốn thêm 12 credit mỗi clip).

## 3. Clip B-roll Flow (khi thiếu cảnh)

Mỗi video có 3 đoạn chèn: 2 ảnh cảnh (bước 2) và **đúng 1 clip B-roll** của sản phẩm (`products/<slug>/tvc/`). Clip hoặc đoạn đã dùng cho video khác thì không dùng lại (`tvc.mjs list` liệt kê cả ảnh và đoạn clip đã dùng). Chưa có đoạn nào chưa dùng thì tạo một clip mới:

1. `node scripts/tvc.mjs new <slug> --kind <kind>`: `hero-khong-gian` (xoay lơ lửng nền tối), `macro` (cận chi tiết), `ung-dung` (đang dùng thật, chỉ thấy tay), `dong-goi` (tay đeo găng đặt sản phẩm vào thùng carton), `cam-sat` (tay cầm sản phẩm đưa sát máy, nhãn rõ), `day-chuyen` (băng chuyền / kệ kho nhiều sản phẩm, người mờ ở hậu cảnh), `hero` (chỉ sản phẩm với hiệu ứng ánh sáng, như skill lam-nhieu-video-tvc).
2. Điền nháp theo docs/kich-ban.md mục 7 (clip 4 giây = một cảnh liền, một động tác), lint (`node scripts/lint.mjs products/<slug>/tvc/draft`), rồi tạo tất cả trong một lệnh chạy nền: `node scripts/tvc.mjs make <slug1> <slug2> …`.
3. Xem `products/<slug>/tvc/clip-N.jpg`: sản phẩm đúng ảnh tham chiếu, tay đủ ngón và không méo, không thấy rõ mặt, không chữ lạ. Sửa `shots` trong `clip-N.json` cho đúng giây thật. Clip hỏng thì báo người dùng trước khi tạo lại (tốn credit).

## 4. Kịch bản

Mỗi video: `node scripts/new-video.mjs <slug> --style chot_don --character …` (mặc định 30 giây = 3 clip, có sẵn khung `tvcInserts` lấy ảnh sạch và clip B-roll đang có, `offerFormula`, `ctaFormula`). Viết script.json theo [lam-video-aff](../lam-video-aff/SKILL.md) bước 3 và docs/kich-ban.md mục 8:

- **Năm trục đã chốt trong bảng**: ghi `pose`, `persona`, `opening` vào script.json (máy tự thêm tư thế vào mọi clip và cảnh mở đầu cận sát vào clip 1), concept hợp vai, bối cảnh và `hookFormula` theo bảng.
- **Không** thẻ tên / bảng tên trên nhân vật, **không** nói "không có đồng lời", "bán lỗ", "nhân viên của hãng" (lint chặn).
- **Nói ngay từ khung đầu, nói thẳng vào sản phẩm & 100% khen điểm hay (`docs/kich-ban.md` mục 2b, 2h).** `hook` của clip 1 là câu nói gọi rõ **tên sản phẩm đời thường** gắn điểm hay/điều bất ngờ hấp dẫn (kèm động tác cầm rõ sản phẩm), `title` (≤ 65 ký tự) & `caption` (1 câu ≤ 80 ký tự) & `hookText` (≤ 9 từ) nói thẳng vào sản phẩm; không mở bằng cảnh im lặng, không kể việc test/review (`"Test…/Bóc thử…"`), không dặn dò phân loại (`"nhớ chọn…/coi chừng…"`), **TUYỆT ĐỐI KHÔNG** đưa điểm trừ / lưu ý / chê vào lời thoại.
- **Ba clip, ba nhịp**, mỗi clip 32–45 từ, câu ngắn, nói liền: clip 1 hook gọi rõ tên sản phẩm đời thường (**không nói giá**) + sản phẩm và điểm mạnh có nguồn; clip 2 phủ định 3 mốc giá giảm dần (kẹp trên & dưới giá thật, mục 2f) + *"mỗi tài khoản sẽ thấy một mức giá khác nhau"* (**không** nhắc giỏ hàng); clip 3 lý do mua ngay có thật + mời bấm tự kiểm tra mức giá của tài khoản mình + **câu chốt giỏ hàng duy nhất** (*"bấm ngay vào giỏ hàng góc trái màn hình kiểm tra giá và đặt liền nha"*). Cả video chỉ nhắc "giỏ hàng" một lần (lint chặn từ 2 lần).
- **Mỗi clip một góc máy**, cùng trang phục, kiểu tóc, bối cảnh, ánh sáng: clip 1 trung cảnh (từ gối trở lên), clip 2 cận hơn (ngực trở lên, sản phẩm sát máy), clip 3 trung cảnh hơi nghiêng. Nhân vật cầm sản phẩm ngang ngực, nhãn quay về máy, trong suốt video.
- **Quy tắc nói giá chống gậy TikTok Shop (`docs/kich-ban.md` mục 2f):** **CẤM** hiển thị giá lên video/thumbnail, **CẤM** ghi giá vào `title`/`caption`/`hookText`/`thumbnail`/`hashtags`, **CẤM** nói giá cố định (*"chỉ 57K"*, *"57 nghìn"*) và **CẤM** hứa trần/sàn giá (*"chưa tới 100K"*, *"dưới 60K"*, *"chỉ từ 50K"* — `lint.mjs` chặn lỗi). Dùng 3 mốc phủ định giảm dần kẹp trên & dưới giá thật viết bằng chữ (vd SP ~57K: *"không phải một trăm nghìn, không phải sáu mươi nghìn, cũng chẳng phải năm mươi nghìn đâu"*, không trùng giá bán thật, mốc cao nhất ≤ giá gốc) và **bắt buộc** nối câu giải thích *"mỗi tài khoản sẽ thấy một mức giá khác nhau"*, hoặc xoay vòng sang cách nói không nhắc con số giá nào.
- **`tvcInserts`** 3–4 đoạn: `on` là 6–12 từ nguyên văn của câu mà cảnh đó minh hoạ (đọc ngay trên câu hook và câu chốt giỏ hàng thì không chèn: lúc đó phải thấy mặt người dẫn). Ảnh (chỉ ảnh cảnh 9:16): `{"on": "…", "image": "images/scene-1.jpg", "zoom": "in|out|left|right"}`; clip: `{"on": "…", "file": "tvc/clip-2.mp4", "from": 1}`. Ưu tiên đặt một đoạn trùm lên chỗ nối giữa hai clip.
- **Đùa ý nhị được**, nói bóng gió, không từ ngữ tình dục trực tiếp (Flow chặn prompt, TikTok hạn chế đề xuất); chỉ khi hợp sản phẩm.
- Claim chỉ lấy từ research.md; ghi `offerFormula`, `ctaFormula`, `hookFormula` khác 3 video gần nhất.
- **Ảnh bìa**: không tiêu đề, tự có khung hình + ảnh sạch và tên sản phẩm; không cần ghi `thumbnail.headline`.

Nhiều sản phẩm thì giao mỗi sản phẩm cho một subagent như lam-nhieu-video-aff bước 2, đưa thêm danh sách ảnh sạch, clip B-roll và các đoạn chèn đã chốt trong bảng. Lint lại tất cả khi đủ lô.

**Ảnh bộ trang phục** (bắt buộc, giữ bộ đồ giống nhau cả 3 clip): với từng video, sau khi chốt concept / outfit, chạy `node scripts/outfit.mjs <video>`. Concept đã có ảnh duyệt trong tủ đồ `characters/<id>/outfits/` (xem `node scripts/outfit.mjs wardrobe <character> --list`) thì ảnh được chép sang ngay, đã duyệt sẵn, bỏ qua phần xem ảnh dưới đây; ưu tiên chọn concept đã có trong tủ khi hợp sản phẩm. Chưa có thì Google Flow tạo ảnh (0 credit, chạy nền, mỗi lúc một lệnh dùng Chrome) → `videos/<video>/outfit.jpg`: chỉ quần áo, giày, phụ kiện trên nền trắng. Xem ảnh: **không có người** (không mặt, tóc, tay, chân, da), đúng màu và kiểu như mô tả, không thêm món lạ (túi, mũ, kính khi mô tả không có). Đạt thì `node scripts/outfit.mjs <video> --ok` (ảnh tự cất vào tủ đồ cho lần sau); sai thì `--force` tạo lại. Ảnh đã duyệt được gửi lên Flow cùng ảnh chân dung và ảnh sản phẩm cho cả 3 clip; `flow.mjs render` từ chối tạo clip khi chưa có ảnh đã duyệt.

Xong khi mọi video lint qua và có ảnh bộ trang phục đã duyệt.

## 5. Tạo video

Sau khi `clean-image`, `scene-image`, `tvc.mjs make` và `outfit.mjs` đã xong (mỗi lúc chỉ một lệnh dùng Chrome):

```bash
node scripts/make.mjs <video1> <video2> …
```

Chạy nền. Lệnh tạo 3 clip, soát lời thoại (chép lời ngay trên máy), cắt gọn theo giờ nói thật, dán các đoạn chèn đúng câu `on`, hiện mũi tên giỏ hàng, rồi ghép. Hết tài khoản Flow thì dừng, báo người dùng, phần còn lại để lần sau (clip đã có được giữ).

## 6. Soát và báo lại

Với từng video:

- Nghe lại: chỉ một câu nhắc giỏ hàng. Flow lỡ nói thêm câu giỏ hàng thứ hai thì ghi `clips[N].endAfter: "<cụm cuối cùng được giữ>"` rồi `node scripts/make.mjs <video> --skip-flow` (cắt ở bước ghép, 0 credit).
- `✔ lời thoại khớp kịch bản` hay `⚠ lời thoại: …`. Có `⚠` thì video bị chặn lên lịch: báo người dùng lỗi gì ở giây nào và hỏi tạo lại clip (`node scripts/make.mjs <video> --force-clips`, tốn credit) hay chấp nhận. Không tự tạo lại. `⚠ clip 1: nhân vật bắt đầu nói ở giây …` chỉ là gợi ý cho kịch bản sau.
- Dòng `✔ … video.mp4 …s`: thời lượng 25–30 giây (`⚠ video dài …` thì lời thoại ngắn/dài quá, ghi nhớ cho video sau), có `cắt gọn từ 30s`, `3–4 đoạn chèn`, `mũi tên giỏ hàng …s`, `0 phụ đề`.
- `render.json` → `tvcInserts`: mọi đoạn `timedBySpeech: true`, không đoạn nào che câu hook hay câu chốt; `ctaArrow.timedBySpeech: true`.
- `check.jpg` và `thumbnail.jpg`: **TUYỆT ĐỐI không hiển thị giá tiền** trên ảnh bìa, thẻ giỏ hàng hay ảnh sản phẩm gốc; khung ảnh bìa rõ mặt, không nhắm mắt, tiêu đề tô đúng cụm, ảnh sản phẩm đúng (sai thì ghi `thumbnail.at` rồi `node scripts/assemble.mjs <video> --thumbnail-only`); các mục soát khác như lam-video-aff bước 5.

Báo bảng: video, sản phẩm, concept, hook, cách kể giá, thời lượng thành phẩm, các đoạn chèn, kết quả soát lời thoại, credit đã tốn (video + clip B-roll, tài khoản nào: `flow.json` của video và `account` trong `clip-N.json`). Không tự lên lịch đăng: người dùng muốn đăng thì làm [dang-video](../dang-video/SKILL.md). Cuối cùng chạy `npm run cleanup`.
