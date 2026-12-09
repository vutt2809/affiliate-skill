---
name: lam-nhieu-video-tvc
description: "Làm video affiliate có nhân vật và chèn 2–4 giây TVC sản phẩm (cảnh chỉ có sản phẩm với hiệu ứng) vào giữa video: nhân vật cầm sản phẩm nói, hình chuyển sang TVC trong lúc nhân vật vẫn nói, rồi quay lại nhân vật chốt giỏ hàng. Tự lo ảnh tham chiếu sạch, clip TVC nguồn của từng sản phẩm, kịch bản, tạo clip trên Google Flow, soát lời thoại và đặt đoạn TVC đúng câu. Người dùng gọi /lam-nhieu-video-tvc [links|slugs|tất cả sản phẩm mới] [số biến thể] [style] (Codex: $lam-nhieu-video-tvc …)."
disable-model-invocation: true
---

Yêu cầu: $ARGUMENTS

(Nếu dòng trên còn nguyên chữ `$ARGUMENTS`, yêu cầu là phần người dùng viết sau tên lệnh. Không chỉ định sản phẩm = mọi sản phẩm `researched` chưa có video nào; không chỉ định số biến thể = `variantsPerProduct` trong config. Một sản phẩm cũng dùng lệnh này.)

Cách làm và lý do: [docs/kich-ban.md](../../../docs/kich-ban.md) mục 7. Video là video có nhân vật bình thường (style nhân vật tự nói trong clip: `drama`, `hai_huoc`, `cinematic`, `cam_xuc`, `lifestyle`, `pov`), 15 giây, thêm mục `tvcInsert` trong script.json. Đoạn TVC cắt từ clip TVC nguồn của sản phẩm (`products/<slug>/tvc/clip-N.mp4`: clip Flow chỉ quay sản phẩm). Clip nguồn ngắn cho đỡ tốn credit: mặc định 4 giây (`tvc.clipSeconds` trong config), một cảnh, một hiệu ứng, đủ cho một video; mỗi video sau của cùng sản phẩm tạo một clip nguồn mới với hiệu ứng khác.

## 1. Danh sách việc và credit

1. Link mới: làm [them-link](../them-link/SKILL.md) trước.
2. Chạy `node scripts/links.mjs list`, `node scripts/flow.mjs accounts`, `node scripts/tvc.mjs list` và `node scripts/lint.mjs --recent`.
3. Tính credit: mỗi video 1 clip 15 giây (khoảng 60 credit); sản phẩm chưa có clip TVC nguồn, hoặc clip đang có đã dùng hết đoạn, cần thêm 1 clip TVC 4 giây (khoảng 12 credit; bảng giá thật theo từng độ dài: `node scripts/flow.mjs durations`, không tốn credit). So với credit từng tài khoản mà `flow.mjs accounts` in ra. Clip TVC tự chạy trước trên tài khoản còn dư ít credit, không đủ cho một clip 15 giây, nên phần dư đó không bị bỏ phí.
4. Lập bảng: sản phẩm → biến thể (style, hook, concept trang phục) → cảnh TVC sẽ dùng (clip nào, giây nào, chiếu gì) hoặc "cần clip TVC mới". Xếp style, kiểu mở đầu tiêu đề và concept khác các video gần đây như [lam-nhieu-video-aff](../lam-nhieu-video-aff/SKILL.md) bước 1. Hai video của cùng sản phẩm không dùng chung một cảnh TVC.
5. Báo người dùng bảng này kèm tổng credit sẽ tốn trước khi gửi gì lên Flow. Thiếu credit thì ưu tiên sản phẩm đã có clip TVC nguồn và nói rõ hôm nay làm được bao nhiêu. Quá 10 video, hoặc thiếu credit, thì chờ người dùng duyệt bảng rồi mới làm.

## 2. Ảnh tham chiếu sạch (sản phẩm cần clip TVC mới)

Flow chép y nguyên ảnh tham chiếu, nên ảnh phải chỉ có sản phẩm trên nền trơn: không người mẫu, không chữ, không sticker khuyến mãi, không logo shop. Xem `refImage` của sản phẩm (và các ảnh trong `products/<slug>/images/`):

- Đã sạch: giữ nguyên.
- Chưa sạch: làm như [them-link](../them-link/SKILL.md) bước 3 (ảnh sạch cũng là thẻ sản phẩm trên ảnh bìa):
  - có vùng ảnh chỉ có sản phẩm (ưu tiên góc nghiêng 3/4 thấy đủ các mặt): `node scripts/links.mjs image-set <slug> <ảnh> state=cat-duoc crop=W:H:X:Y` rồi `node scripts/links.mjs crop <slug> <ảnh>` → `images/clean-<tên>.jpg`; xem lại: không dính chữ hay mép ảnh khác;
  - không cắt được mà sản phẩm rõ: `node scripts/links.mjs clean-image <slug> <ảnh>` (Google Flow tạo ảnh, 0 credit) → `images/ai-clean-<tên>.jpg`; so với ảnh gốc (hình dáng, màu, logo, chữ trên nhãn) rồi `image-set … state=sach`, sai thì xoá;
  - đặt làm ảnh tham chiếu: `node scripts/links.mjs set <slug> refImage=images/<ảnh sạch>`.
- Không làm được ảnh sạch nào: bỏ sản phẩm đó khỏi lô và báo người dùng gửi ảnh.

## 3. Clip TVC nguồn

Với từng sản phẩm cần clip mới:

1. `node scripts/tvc.mjs new <slug>` tạo nháp `products/<slug>/tvc/draft/script.json`.
2. Điền nháp theo docs/kich-ban.md mục 7 (phần "Clip TVC nguồn"): clip 4 giây là MỘT cảnh liền với một hiệu ứng, đúng hiệu ứng minh hoạ cho câu thoại mà đoạn TVC sẽ che; hiệu ứng chỉ minh hoạ điều có trong research.md; sản phẩm mảnh hoặc nhiều chi tiết thì để đứng yên, chỉ máy quay và ánh sáng chuyển động. Giây đầu là lúc hình ổn định dần, nên hiệu ứng chính nằm từ giây 1 trở đi. Chọn bối cảnh mà cảnh nhân vật cũng dùng được (cùng buổi, cùng kiểu bàn, cùng đèn). Ghi `shots` [{from, to, label}] theo kịch bản. Người dùng muốn độ dài khác thì `tvc.mjs new <slug> --seconds N` (3–15; từ 9 giây trở lên mới nên chia hai cảnh).
3. `node scripts/lint.mjs products/<slug>/tvc/draft` tới khi hết `✖`.

Rồi tạo tất cả trong một lệnh, chạy nền:

```bash
node scripts/tvc.mjs make <slug1> <slug2> …
```

Xong thì xem `products/<slug>/tvc/clip-N.jpg` (mỗi giây một khung, 5 khung một hàng: hàng đầu là giây 0–4, hàng sau là giây 5 trở đi): sản phẩm giống ảnh tham chiếu, không có người, bàn tay hay chữ. Sửa `shots` trong `clip-N.json` cho đúng giây thật của từng cảnh. Clip hỏng (sản phẩm sai dáng, có người) thì báo người dùng trước khi tạo lại, vì tốn thêm credit.

## 4. Kịch bản video nhân vật

Mỗi video: `node scripts/new-video.mjs <slug> --style … --duration 15 --character … --tvc`, rồi viết script.json theo [lam-video-aff](../lam-video-aff/SKILL.md) bước 3, thêm các điểm sau:

- **Ba nhịp 5 giây (nói thẳng vào sản phẩm & chỉ khen điểm hay — `docs/kich-ban.md` mục 2b, 2h).** Mở: nhân vật cầm rõ sản phẩm, câu đầu + `title` (≤ 65 ký tự) + `caption` (≤ 80 ký tự) + `hookText` gọi rõ **tên sản phẩm đời thường** gắn điểm hay/bất ngờ hấp dẫn (không mở mơ hồ `"loại này / chỗ này"`, không kể `"Test…/Bóc thử…"`, không dặn dò `"nhớ chọn…"`, **TUYỆT ĐỐI KHÔNG** đưa điểm trừ / lưu ý / chê). Giữa: câu khen đúng điểm ăn tiền mà cảnh TVC chiếu. Cuối: thêm một điều hay bất ngờ rồi chốt giỏ hàng. Trong `action` ghi rõ "0–5 giây: … nói câu thứ nhất. 5–10 giây: … nói câu thứ hai. 10–15 giây: … nói hai câu cuối rồi ngừng nói".
- **Lời thoại 45–55 từ**, 3–4 câu. Ít hơn thì Flow nói hết sớm rồi lặp lộn xộn cho hết clip.
- **`tvcInsert.on`**: 8–14 từ chép nguyên văn từ câu giữa của `dialogue`. Bước soát lời thoại sẽ đo câu này được nói ở giây nào và dán đoạn TVC vào đúng đó.
- **`tvcInsert.from`**: giây bắt đầu cắt trong clip TVC. Clip 4 giây thì thường là 1 (bỏ giây đầu), còn khoảng 3 giây cho đoạn chèn; clip nhiều cảnh thì lùi vào 0,3–0,5 giây sau điểm chuyển cảnh. Câu `on` dài hơn phần clip còn lại thì đoạn TVC tự rút ngắn cho vừa. `file` là clip chứa cảnh đó. Không lấy đoạn đã dùng cho video khác (lint cảnh báo): tạo clip nguồn mới.
- **Nhịp giữa bị hình TVC che**: cho nhân vật đổi trạng thái ở nhịp đó (đang cầm → đã đeo, đã mở, đã rót), để khi hình quay lại thấy ngay kết quả.
- **Bối cảnh và ánh sáng** cùng tông với clip TVC đã chọn, để cắt qua không gắt.
- **Chống gậy giá TikTok Shop (`docs/kich-ban.md` mục 2f):** TUYỆT ĐỐI không đặt giá lên video/thumbnail và không ghi giá vào `title`, `caption`, `hookText`, `thumbnail.*`, `hashtags`; lời thoại không nói giá cố định hay `"chưa tới X"` / `"dưới X"` — nếu nhắc giá thì dùng lối phủ định 3 mốc giảm dần kẹp trên & dưới giá thật viết bằng chữ + *"mỗi tài khoản sẽ thấy một mức giá khác nhau, bấm giỏ hàng góc trái xem giá thực tế nhé"*, hoặc không nhắc con số giá nào.
- **Ảnh bìa**: không giá tiền, tự có khung hình + ảnh sạch và tên sản phẩm; không cần ghi `thumbnail.headline`.

Nhiều sản phẩm thì giao mỗi sản phẩm cho một subagent như lam-nhieu-video-aff bước 2, đưa thêm cho nó đường dẫn `clip-N.json`, `clip-N.jpg` và cảnh TVC đã chốt trong bảng. Lint lại tất cả khi đủ lô. Xong khi mọi video lint qua.

## 5. Tạo video

Sau khi `tvc.mjs make` đã xong (mỗi lúc chỉ một lệnh dùng Chrome):

```bash
node scripts/make.mjs <video1> <video2> …
```

Chạy nền. Lệnh tạo clip, soát lời thoại (chép lời ngay trên máy, không tốn credit), dán đoạn TVC vào đúng câu `on`, giữ chữ ở ảnh bìa và `hookText` đầu video (không tạo phụ đề chạy suốt video vì `assemble.subtitles: false`), rồi ghép. Hết tài khoản Flow thì dừng, báo người dùng, phần còn lại để lần sau (clip đã có được giữ).

## 6. Soát và báo lại

Với từng video:

- Dòng `✔ lời thoại khớp kịch bản` hay `⚠ lời thoại: …`. Có `⚠` (nói lặp, thiếu câu, nói khác kịch bản) thì video bị chặn lên lịch: báo người dùng lỗi gì ở giây nào và hỏi tạo lại clip (`node scripts/make.mjs <video> --force-clips`, tốn credit) hay chấp nhận. Không tự tạo lại.
- `render.json` → `tvcInsert`: `timedBySpeech` phải là `true`, `at` và `duration` hợp lý (đoạn chèn 2–4 giây, nằm giữa video). `false` nghĩa là máy không soát được lời thoại (thiếu `uv`): ghi `at` bằng tay rồi `node scripts/make.mjs <video> --skip-flow`.
- `check.jpg`: có khung hình TVC ở giữa; khung ngay sau đoạn TVC nhân vật không đang nhắm mắt hay dở động tác (lệch thì thêm `duration` dài hoặc ngắn hơn vài phần mười giây rồi ghép lại bằng `--skip-flow`); các mục soát khác như lam-video-aff bước 5.
- `thumbnail.jpg`: rõ mặt, không nhắm mắt, **không hiển thị giá tiền**, tiêu đề tô đúng cụm, thẻ ảnh đúng sản phẩm và không phải poster đầy chữ/tem giá (sai thì sửa `thumbnail` rồi `node scripts/assemble.mjs <video> --thumbnail-only`).

Báo bảng: video, sản phẩm, style, concept trang phục, câu `on`, cảnh TVC (clip, giây), giây chèn, kết quả soát lời thoại, credit đã tốn (video + clip TVC, tài khoản nào: `flow.json` của video và `account` trong `clip-N.json`). Không tự lên lịch đăng: người dùng muốn đăng thì làm [dang-video](../dang-video/SKILL.md). Cuối cùng chạy `npm run cleanup`.
