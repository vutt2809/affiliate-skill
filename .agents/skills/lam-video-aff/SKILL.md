---
name: lam-video-aff
description: "Làm một video affiliate cho một sản phẩm TikTok Shop: viết kịch bản (hook mạnh, đúng phong cách, có nhân vật), tạo clip trên Google Flow hoặc Muse AI chạy ngầm và tự xoay tài khoản, video thường để nhân vật nói trực tiếp, video motion lồng giọng SaydiVoice, giữ chữ ở thumbnail và hook đầu video (không tạo phụ đề lời nói chạy suốt video), ghép thẻ giỏ hàng và nhạc. Người dùng gọi /lam-video-aff <slug|link> [style] [15|30s] [nhân vật] (Codex: $lam-video-aff …)."
disable-model-invocation: true
---

Yêu cầu: $ARGUMENTS

(Nếu dòng trên còn nguyên chữ `$ARGUMENTS`, yêu cầu là phần người dùng viết sau tên lệnh.)

Mặc định lấy từ `affiliate.config.mjs` (thời lượng, style, nhân vật, số biến thể). Người dùng nói khác thì theo người dùng cho lần này, không sửa file cấu hình.

## 1. Sản phẩm

- Người dùng đưa link chưa có trong `products.json`: làm theo [them-link](../them-link/SKILL.md) cho link đó trước.
- **Kiểm tra chất lượng sản phẩm:** nếu sản phẩm có `status === 'rejected'`, hoặc sao thấp (`< rules.productQuality.minRating`, mặc định `4.3★`), 0 đánh giá kèm lượt bán thấp, hoặc review thật quá tệ → **từ chối tạo video và cảnh báo rõ cho người dùng** (nêu số sao, số đánh giá, lượt bán, lý do). Không tự chạy `--force` khi chưa được người dùng đồng ý.
- Sản phẩm chưa `researched` (chưa có `products/<slug>/research.md`): làm bước 3 của them-link. **Không viết kịch bản khi chưa tìm hiểu sản phẩm.**

Xong khi có research.md, ảnh sạch (them-link bước 3: thẻ sản phẩm trên ảnh bìa lấy ảnh này) và ảnh tham chiếu (`refImage`).

## 2. Chọn nhân vật, style, hook

- Nhân vật: người dùng chỉ định (`--character vukay|be-heo|nam|nữ`), hoặc `character` trong config, hoặc `auto` (chọn theo `fitsCategories` của các nhân vật trong `characters/`). Hiện có 2 nhân vật với **logo riêng tự động gắn** khi ghép video & ảnh bìa:
  - **Nam — Vũ Kay (`vukay`, logo `assets/logo-nam.png`):** reviewer vui vẻ, gần gũi, năng lượng tích cực và đáng tin — tươi cười nhẹ tự nhiên khi review, tự tay test kỹ, nói thẳng cả điểm mạnh lẫn điểm trừ (**không nghiêm nghị cứng nhắc, không biểu cảm lố và không cười khặt khặt cuối clip**).
  - **Nữ — Bé Heo (`be-heo`, logo `assets/logo-nu.png`):** xinh xắn, tươi tắn, duyên dáng và gần gũi đáng tin với **nhịp nói nhanh gọn, vui vẻ thân thiện, mỉm cười nhẹ tự nhiên**, đôi tay liên tục giơ sát và thử trực tiếp sản phẩm trước ống kính (không nói chậm, không nghiêm nghị gắt gỏng, không làm mặt lố hay cười khúc khích cuối clip).
  Đọc `characters/<id>/character.mjs`: tính cách, sở thích, vóc dáng (`body`), thần thái (`presence`), tủ đồ `concepts`, giọng nói (`voiceStyle`, `delivery`). Ngoại hình, vóc dáng và thần thái tự vào prompt, không viết lại trong script.
- Trang phục: `new-video.mjs` đã chọn sẵn `concept` (kiểu dáng lâu chưa mặc nhất, hợp sản phẩm; docs/kich-ban.md mục 2): giữ nguyên, chỉ đổi khi rõ ràng không hợp sản phẩm / bối cảnh, và lấy ở đầu danh sách cuối `node scripts/lint.mjs --recent` (mỗi kiểu dáng một dòng; cùng concept hoặc cùng kiểu dáng khác màu trong 3 video gần nhất thì lint chặn). Sản phẩm là đồ mặc/đeo thì ghi thêm câu mô tả bộ đồ có chính sản phẩm vào `outfit`.
- Chạy `node scripts/lint.mjs --recent` xem các video gần đây. Style, hook, kiểu mở đầu tiêu đề, bối cảnh, câu kết, trang phục, concept phải khác các video đó (docs/kich-ban.md mục 2): cùng style 3 video liền thì lint chặn, không làm được video.
- Style: người dùng chỉ định, hoặc `auto` (chọn theo research.md, khác style của 2 video gần nhất). Thời lượng: 15 (1 clip) hoặc 30 (2 clip).
- Hook & Trọng tâm review: chọn 1 trong **8 công thức Hook RÕ SẢN PHẨM & LÔI CUỐN** ở [docs/kich-ban.md](../../../docs/kich-ban.md) mục 2b (Tình huống đời thật + Test ngay, Nỗi đau → Giải pháp trực diện, Thử kiểm chứng trực tiếp lên tay/thật, Cảnh báo hữu ích trước khi mua, So sánh Cũ vs Mới, Phá bỏ nghi ngờ thường gặp, Kết quả nhanh thấy ngay bằng mắt, Gọi đúng người đang cần + Điểm ăn tiền), khác các video gần đây và các video trước của cùng sản phẩm. **BẮT BUỘC gọi rõ tên sản phẩm đời thường ngay câu đầu, `hookText` và `thumbnail.headline`** — bỏ hẳn mở đầu mơ hồ kiểu `"loại này / chỗ này / cái này"`, cấm ném `"Điểm trừ là…"` lên giây 0 (để sang đầu clip 2), cấm hook giá nhạt kiểu `"Chỉ X nghìn…"` hay khen sáo rỗng. Khóa chặt **1 Điểm chí mạng (Killer Proof)** + **1 Điểm trừ / Lưu ý thật (Honest Caveat)** từ `research.md`.
- Style `tvc` (chỉ khi người dùng gọi rõ): quảng cáo chỉ quay sản phẩm, không nhân vật, không concept trang phục, lời bình ở `voiceover.segments` (SaydiVoice). Làm theo docs/kich-ban.md mục 7; trước hết kiểm tra `refImage` của sản phẩm là ảnh sạch chỉ có sản phẩm.

## 3. Viết kịch bản

1. `node scripts/new-video.mjs <slug> --style <style> --duration <15|30> --character <id>` tạo thư mục video và in đường dẫn.
2. Điền `script.json` theo [docs/kich-ban.md](../../../docs/kich-ban.md) mục 2f & 4–6 (`thumbnail`: luôn chọn mẫu nổi bật có tiêu đề lớn `noi-bat` / `poster-review` / `the-san-pham` / `tieu-de-lon` / `san-pham-lon`, điền `headline` ngắn gọn gây dừng lướt với `*…*` tô màu nhấn, `badge` 2–3 từ gây chú ý như `"SOI KỸ NGAY"` / `"TEST THẬT"` / `"XEM NGAY"`, `points` nếu dùng `the-san-pham`, `at` chọn khung mặt + sản phẩm ấn tượng nhất, `name` khi `shortName` dài quá 6 từ — **TUYỆT ĐỐI KHÔNG đặt `thumbnail.price` và KHÔNG ghi giá tiền vào `headline`, `badge`, `points`, `name`, `title`, `caption`, `hookText`, `hashtags`**; **KHÔNG tạo phụ đề chạy theo lời nói trong video**: `affiliate.config.mjs` đã tắt `assemble.subtitles: false` — chỉ giữ chữ tiêu đề trên `thumbnail.jpg` và dòng chữ `hookText` (~2.8 giây đầu video), KHÔNG ghi `"subtitles": true` vào `script.json` trừ khi người dùng yêu cầu riêng): hook 2 giây đầu thật ấn tượng, phân cảnh, hành động, bối cảnh, góc máy, lời thoại `clips[].dialogue` để nhân vật nói bằng giọng Google Flow/Muse (mọi style trừ motion, để `voiceover.enabled: null`) hoặc `voiceover.segments` (chỉ style motion, SaydiVoice), `ctaArrow: true` (mũi tên đỏ nảy chỉ vào giỏ hàng cuối clip), `claims` có nguồn, `title`, `caption`, `hashtags`. Tất cả bằng tiếng Việt. `productVisual` lấy từ `visual` của sản phẩm.
3. `node scripts/lint.mjs <video>`: sửa đến khi hết `✖` (kể cả luật cấm hiển thị/chốt giá cố định). Cân nhắc cả `⚠`, nhất là các cảnh báo "Hook yếu / thiếu lực kéo / thiếu hookText". Đọc lại `prompts/clip-N.txt` xem prompt có hợp lý không.

### Hook sắc bén, Đa dạng góc quay & bối cảnh, Review rõ ràng giữ chân, Chống vi phạm giá & Diễn xuất chân thật (đọc [docs/kich-ban.md](../../../docs/kich-ban.md) mục 2b, 2c, 2d, 2e, 2f, 2g trước khi viết)

Viết kịch bản theo 6 nguyên tắc này, không chỉ cho qua lint:
- **Hook SẮC BÉN, RÕ SẢN PHẨM & TỰ PHẢN BIỆN 3 PHƯƠNG ÁN (`docs/kich-ban.md` mục 2b):**
  - **Bắt buộc nháp & chọn lọc từ 3 góc tâm lý thật** trước khi viết `script.json`: *(1) Bóc trần nghi ngờ mua hàng online (sợ hàng bé xíu/nhựa rỗng/không như ảnh)*, *(2) Kiểm chứng bằng mắt ngay trước ống kính (đếm/bẻ/thử/đổ thật)*, *(3) Cảnh báo mất tiền oan / dễ chọn nhầm phân loại*. Loại ngay phương án nào nghe như văn quảng cáo tờ rơi hay bịa nỗi đau giả tạo (vd: *"Thay vì bày tượng lớn chật kệ, thử... coi gọn không?"*).
  - **Câu nói đầu (10–18 từ) bật ngay khung 0.0s BẮT BUỘC gọi rõ `Tên gọi đời thường` của sản phẩm** (vd: *gel tẩy da chết*, *bột mãng cầu*, *bát tụ bảo mini*). **CẤM** đại từ mơ hồ (`loại này`, `chỗ này`, `cục này`), **CẤM** mở bằng `"Điểm trừ là…"` (đưa sang đầu Clip 2), cấm lời chào, khen sáo rỗng và câu hỏi rỗng (`coi gọn không?`, `có đẹp không?`).
  - **`hookText` (≤ 9 từ, `*…*` tô vàng, không giá) VÀ `thumbnail.headline` KHÔNG BAO GIỜ viết kiểu nhãn hàng Shopee** (vd ❌ `Bát tụ bảo mini *150 thỏi vàng* gọn kệ` hay ❌ `*Bát tụ bảo mini* khắc chữ Việt`) — cả hai đều **BẮT BUỘC vừa rõ tên sản phẩm VỪA có lực móc tò mò/cảnh báo/kiểm chứng thật** (vd ✅ `Mua *bát tụ bảo* coi chừng thiếu thỏi vàng!`, ✅ `*Bát tụ bảo* 150 thỏi vàng có như hình?`) và không lặp y hệt `thumbnail.name`.
  - **Khung hình mở đầu 0–2.5 giây (`clips[0].hook`):** nhân vật **BẮT BUỘC nhìn thẳng ống kính (direct eye contact)**, KHÔNG cúi mặt nhìn xuống bàn/kệ, tay nâng rõ sản phẩm lên vùng ngang ngực gần ống kính và bắt đầu thao tác kiểm chứng ngay.
- **Review RÕ RÀNG, giữ chân tới giây cuối (Open Loop) & đánh thẳng 1 trọng tâm (tuyệt đối không liệt kê dàn trải 4–5 tính năng):** đi đúng mạch tâm lý người mua: **Hiểu ngay món gì & bị hút mắt (Hook rõ sản phẩm + mở màn chuyển động, 0–3s) → Tin bằng mắt (1 Bằng chứng trực quan Killer Proof, góc cận/macro đôi tay test chiếm ≥ 45% thời lượng thị giác, 3–7.5s) → Giữ chân bằng Vòng tò mò Open Loop cuối Clip 1 (7.5–10s: *"nhưng trước khi chốt, để ý đúng 1 chỗ này…"* / *"tưởng ngon hết rồi, ai dè…"*) → Tin vì thật thà (1 Lưu ý / điểm trừ thật Honest Caveat đầu Clip 2, 10–14.5s, nói rõ ai nên / không nên mua) → Tò mò bấm giỏ hàng (Phủ định giá mở mỗi tài khoản một giá & CTA Giỏ hàng, 14.5–20s)**. Lời thoại review phải **rõ từng ý, câu ngắn tự nhiên dễ nghe**, tả cảm giác cầm/dùng thật; **cuối clip luôn bật thẻ Giỏ hàng 3D + mũi tên chuyển sắc (`ctaArrow: true`, không hiển thị giá)**, nhân vật chỉ tay dứt khoát xuống góc dưới trái.
- **Đa dạng Góc quay điện ảnh & Đa dạng Khung cảnh (`docs/kich-ban.md` mục 2g — KHÔNG lặp kiểu đứng yên trong phòng khách!):**
  - **Xoay vòng 4 nhóm bối cảnh (`setting`):** kết hợp linh hoạt giữa **trong nhà đúng công năng** (bếp/bồn rửa, phòng tắm gương lavabo, bàn làm việc nắng xiên, bàn trang điểm, lối vào hành lang) và **ngoài trời / trên đường** (vỉa hè phố cây xanh nắng đẹp, cạnh xe máy/ô tô ngoài sân hoặc ven đường, ban công/sân vườn nhiều nắng, quán cà phê ngoài trời, bờ hồ). Không để 2 video liên tiếp trùng không gian; trong cùng 1 video giữ nguyên văn `setting` giữa các clip để nối mượt.
  - **Xoay vòng 6 kiểu mở màn & đổi 3–4 góc quay mỗi clip trong `action` + `camera` (đổi mỗi 2.5–3.2 giây):** đi từ phía sau/xa tiến lại gần ống kính (*walk-in approach*), quay **cận mặt** rõ ánh mắt biểu cảm rồi đưa sát sản phẩm, góc máy lùi theo bước đi ngoài đường (*street tracking*), cận tay thao tác ngay giây 0 (*action-first macro*), góc nghiêng 45° / qua vai (*OTS*) tại đúng chỗ dùng thật, hoặc cận 2 tay so sánh. Bắt buộc ghi rõ chuỗi chuyển góc máy trong `camera` của từng clip!
- **KHÔNG hiển thị & KHÔNG chốt giá cố định (chống gậy "Vi phạm về giá gây hiểu lầm" TikTok Shop — docs/kich-ban.md mục 2f):**
  - Tool đã tắt hẳn hiển thị giá trên ảnh bìa (`thumbnailPrice: false`) và trên video (`videoPrice: false`). Tuyệt đối **KHÔNG** ghi giá vào `title`, `caption`, `hookText`, `thumbnail.*`, `hashtags` hay mô tả cảnh.
  - Trong lời thoại: **CẤM** nói giá cố định (*"chỉ 57 nghìn"*, *"57K"*, *"57.000đ"*, *"mấy chục nghìn"*) và **CẤM** hứa trần/sàn giá (*"chưa tới 60 nghìn"*, *"dưới 100K"*, *"chỉ từ 50K"*).
  - Thay bằng lối **phủ định 3 mốc giảm dần kẹp trên & dưới giá thật viết bằng chữ** (vd SP ~57K: *"Mà giá không phải một trăm, không phải sáu mươi, cũng không phải năm mươi nghìn đâu. Mỗi tài khoản thấy một mức giá khác nhau, bấm giỏ hàng góc trái xem giá của mình nhé"* — không mốc nào trùng giá thật, mốc cao nhất ≤ giá gốc, **bắt buộc** kèm câu mỗi tài khoản thấy một mức giá khác nhau + mời bấm giỏ hàng), hoặc không nhắc con số giá nào và chỉ nhấn trợ giá tùy tài khoản (xoay vòng 6 mẫu ở `docs/kich-ban.md` mục 2f).
- **Chỗ nối & mật độ lời thoại:** copy nguyên văn `setting` sang mọi clip, cùng `concept`; clip 2 mở bằng đúng động tác dở của clip 1; lời thoại 26–36 từ mỗi clip 10 giây (Muse), riêng **clip cuối ≥ 28 từ** để không dư khoảng lặng. Muse tự đính kèm khung hình cuối của clip trước cho clip sau.
- **Diễn xuất vui vẻ, tươi cười tự nhiên vừa phải — không há miệng to/trợn mắt, không biểu cảm lố, không cười khặt khặt cuối clip (docs/kich-ban.md mục 2e):** nhân vật review với gương mặt vui vẻ, cởi mở, thân thiện; khẩu hình nói vừa tầm mềm mại (**đặc biệt với Google Flow Veo 3.1: cấm há miệng quá to, trợn mắt, chu môi hay đứng im một góc máy suốt clip 2–3**); vừa dứt câu chốt cuối clip thì **khép môi mỉm cười nhẹ thân thiện và gật đầu 1 lần**. **Tuyệt đối tránh** các từ gây biểu cảm lố hoặc cười thành tiếng (`cười khặt khặt`, `cười khúc khích`, `cười toe toét`, `cười phá lên`, `haha`, `hihi`, `làm mặt lố`, `tếu táo`, `lầy lội`) trong `hook`, `action`, `camera`, `scene` (lint cảnh báo). Hậu kỳ `assemble.mjs` vẫn tự cắt gọn đuôi clip cuối Muse (`muse.trimEndSeconds`, mặc định 0.45s hoặc sau từ cuối + 0.25s theo Whisper; đặt `"trimEndSeconds": 0` trong `script.json` nếu muốn tắt).

Xong khi lint qua (sạch 0 lỗi `✖` kể cả luật giá, sạch mọi cảnh báo `Mở đầu chưa rõ sản phẩm gì` / `Mở đầu khó hiểu` / `Mở đầu mơ hồ` / `Hook nhạt kiểu quảng cáo` / `hookText nhạt kiểu mô tả sản phẩm` / `thumbnail.headline nhạt kiểu nhãn hàng` / `Hình mở đầu yếu` / từ kích cười) và 5 nguyên tắc trên đã đúng.

## 4. Tạo video

```bash
node scripts/make.mjs <video>
```

Lệnh này lint lại, tạo clip trên Google Flow (trong Chrome profile riêng `auto` do script tự mở headless, không hiện cửa sổ, rồi tự tắt, không có popup nào cần bấm; chọn tài khoản còn nhiều credit nhất theo bộ nhớ, đọc lại credit trước/sau mỗi clip, hết credit hoặc lỗi thì sang tài khoản khác), lồng giọng nếu style motion, rồi ghép `video.mp4`. Mỗi clip mất vài phút, nên chạy nền (`run_in_background`) và chờ thông báo.

- Mỗi lần chỉ chạy **một** lệnh `make.mjs`/`flow.mjs` cho nhiều video (`make.mjs <v1> <v2> …`), không chạy song song nhiều lệnh. Lệnh sau tự chờ (`⏳ Lượt chạy khác … đang dùng Chrome`) cho tới khi lệnh trước xong.
- `⚠ lời thoại: …` (bước soát lời thoại nghe thấy nhân vật nói lặp, thiếu câu hoặc nói khác kịch bản, kèm giây): video vẫn ghép xong nhưng bị chặn lên lịch. Báo người dùng lỗi gì ở giây nào và hỏi tạo lại clip (`node scripts/make.mjs <video> --force-clips`, tốn credit) hay chấp nhận; không tự tạo lại khi chưa được đồng ý.
- `needs_login` / `chưa đăng nhập Google`: profile `auto` chưa có tài khoản đó. Báo người dùng chạy `node scripts/flow.mjs login`, đăng nhập các tài khoản Google trong cửa sổ hiện ra rồi đóng cửa sổ. Không tự đăng nhập.
- `Hết tài khoản Google Flow dùng được`: chạy `node scripts/flow.mjs accounts`, báo người dùng tài khoản nào hết credit (kèm giờ reset) hoặc cần đăng nhập (`/tai-khoan-flow`). Trước một lô lớn nên chạy `flow.mjs accounts` để biết còn khoảng bao nhiêu clip.
- `Google Flow từ chối prompt`: sửa mô tả cảnh cho an toàn hơn (bớt bạo lực, thân thể, thương hiệu khác), lint, rồi chạy lại. Clip đã có không bị tạo lại.
- Lỗi SaydiVoice refresh: báo người dùng lấy refresh token mới trong Studio dán vào `.env`.
- Lời đọc quá dài: rút ngắn `voiceover.segments`, rồi `node scripts/make.mjs <video> --skip-flow` (không tốn credit Flow).

### Chọn nguồn clip: Flow hay Muse

Mặc định Google Flow (clip 15 giây, theo credit từng tài khoản). Người dùng muốn **Muse** (muse.ai): tạo video bằng `node scripts/new-video.mjs <slug> --provider muse …` (hoặc ghi `"provider": "muse"` vào script.json), rồi làm tiếp như bình thường (`lint`, `make.mjs`). Khác Flow:
- Clip Muse dài **10 giây**, video 10/20/30 giây (`--duration`), mỗi clip 26–36 từ lời thoại (riêng **clip cuối ≥ 28 từ** để không dư khoảng lặng cuối clip); Muse nói tiếng Việt khớp môi như Flow. Hậu kỳ tự cắt gọn đuôi clip cuối (`muse.trimEndSeconds`) để chặn tiếng cười thừa.
- Chưa đăng nhập Muse (`chưa đăng nhập` / `needs_login`): báo người dùng chạy `node scripts/muse.mjs login`, tự đăng nhập rồi đóng cửa sổ. Không dùng `MUSE_PASSWORD` trong `.env`, không nhập mật khẩu hay mã hộ.
- Muse không báo credit: lỗi `limit` thì dừng và báo người dùng, không thử vòng quanh. Muse hỏi lại thì script tự trả lời "tạo ngay" tối đa 2 lần.
- Soát `check.jpg` kỹ hơn: khuôn mặt có giống ảnh chân dung không (Muse hay làm trẻ hơn), có chữ hay logo lạ trên sản phẩm không.
- Style chỉ quay sản phẩm (`tvc`) và clip B-roll vẫn dùng Flow.

## 5. Soát

Xem `check.jpg` (6 khung hình) và `thumbnail.jpg`. Với video 2 clip, nhìn **kỹ khung ở giữa video (giây ~10, chỗ nối)**: nhân vật, trang phục, bối cảnh, ánh sáng có khớp hai bên không; lệch nhiều thì tạo lại **clip sau** (`make.mjs <video> --force-clips` tạo lại cả hai, hoặc `flow.mjs render <video> --clip 2 --force`). Khung đầu có dòng chữ hook to chưa, câu đầu có vào thẳng không:

- mặt nhân vật giống ảnh chân dung; màu tóc, tóc mái giống ảnh, kiểu buộc tóc đúng concept
- trang phục đúng concept (hoặc `outfit`), vóc dáng đúng `body` của nhân vật (đúng như mô tả trong character.mjs)
- diễn xuất vui vẻ, tươi cười tự nhiên vừa phải: nhân vật cởi mở thân thiện (không mặt nghiêm nghị cứng nhắc, **không há miệng quá to/trợn mắt/chu môi lố** trên Veo 3.1, khung 0–2s nhìn thẳng ống kính thay vì cúi mặt nhìn xuống), **và không cười khặt khặt / cười khúc khích thành tiếng (đặc biệt 2 giây cuối clip)**; nếu clip nào bị há miệng lố hoặc lộ tiếng cười khặt khặt thì tạo lại riêng clip đó (`flow.mjs render <video> --clip N --force` / `make.mjs <video> --force-clips`)
- flow/Muse có làm đủ cảnh hook kiểm chứng trực quan không (hay bỏ qua, vào thẳng cảnh nói): hook quan trọng mà thiếu thì viết bớt hành động rồi tạo lại clip
- sản phẩm giống ảnh tham chiếu
- không có chữ lạ, logo, link hay **nhãn giá / giá tiền** do Flow/Muse vẽ; kiểm tra kỹ thẻ `SOI CẬN CẢNH`, thẻ `Bấm Giỏ Hàng`, `hookText` và ảnh sản phẩm gốc trên `check.jpg` & `thumbnail.jpg` **TUYỆT ĐỐI không hiển thị bất kỳ mức giá nào** (nếu ảnh sản phẩm gốc dính tem giá shop thì phải làm sạch ảnh trước khi dựng lại)
- logo kênh (`assets/logo.png`) che kín ngôi sao Gemini góc dưới phải; Flow đổi vị trí ngôi sao thì chỉnh `assemble.logo` (x, y, size) trong `affiliate.config.mjs`
- khung hình sạch sẽ: chỉ có chữ ở ảnh bìa (`thumbnail.jpg`) và dòng `hookText` đầu video (~2.8s), **không chèn phụ đề lời nói chạy suốt video** (`assemble.subtitles: false`), chữ hook không che mặt hay sản phẩm
- ảnh bìa: khung hình rõ mặt và sản phẩm, không nhắm mắt; tiêu đề và tên sản phẩm đọc được, không che mặt, **không có bất kỳ mức giá tiền nào**, ảnh sản phẩm đúng sản phẩm và sạch tem giá; logo nhỏ che kín ngôi sao Gemini. Mẫu và màu ảnh bìa tự xoay vòng cho khác các video gần đây (`render.json` → `thumbnail`). Chưa đẹp thì sửa `thumbnail` trong script.json (đổi `at`, `name`, hoặc chọn `layout`/`palette`) rồi `node scripts/assemble.mjs <video> --thumbnail-only` (không ghép lại video, giữ mẫu cũ); thêm `--new-look` để máy chọn mẫu/màu khác

Clip hỏng thì `node scripts/flow.mjs render <video> --clip N --force` rồi `node scripts/make.mjs <video> --skip-flow`.

## 6. Báo lại và dọn

Báo: đường dẫn video, thời lượng, style, nhân vật, hook, tài khoản Muse/Flow đã dùng (`muse.json`/`flow.json`), số ký tự SaydiVoice đã dùng, **kèm luôn `🔗 Link sản phẩm` (`affiliateUrl`/`url` trong `products.json`) và `🆔 Mã sản phẩm` (`productId`)** để người dùng tiện mở lại và thêm sản phẩm vào phần Trưng bày (Showcase) trên TikTok. Gợi ý `/dang-video` để lên lịch. Chạy `npm run cleanup` để chắc chắn không còn Chrome hay thư mục tạm sót lại.
