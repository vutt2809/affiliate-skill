---
name: auto-pipeline
description: "Nhạc trưởng tự hành trọn gói 1 link TikTok Shop → đánh giá chất lượng & nghiên cứu sản phẩm → tạo video (Muse AI hoặc Google Flow Veo 3.1 - Fast/Lite/Omni theo cài đặt /set-ai) → cổng kiểm định (auto_with_gate) → tự động lên lịch Zernio tràn ngày (10 khung giờ/ngày). Dùng cho Telegram Bot Worker và Dashboard UI, bắt buộc đi qua đúng 3 skill chuyên môn them-link, lam-video-aff và dang-video. Gọi /auto-pipeline <tiktok-url> [--character auto|vukay|be-heo] [--provider muse|flow] [--model veo-fast|veo-lite|omni] [--mode frames|ingredients] [--duration <giây>] [--style <style>] [--presenter auto|character|guest|faceless|hands|product] [--format <reviewFormat>] [--force-quality] [--no-schedule]."
disable-model-invocation: true
---

Yêu cầu: $ARGUMENTS

(Nếu dòng trên còn nguyên chữ `$ARGUMENTS`, yêu cầu là phần người dùng/worker truyền sau tên lệnh.)

## Đầu vào & Nguyên tắc nhạc trưởng

Cú pháp:

```text
<tiktok-url> [--character auto|vukay|be-heo] [--provider muse|flow] [--model veo-fast|veo-lite|omni] [--mode frames|ingredients] [--duration <giây>] [--style <style>] [--presenter auto|character|guest|faceless|hands|product] [--format <reviewFormat>] [--force-quality] [--no-schedule]
```

- `<tiktok-url>`: link sản phẩm TikTok Shop (bắt buộc; nếu thiếu hoặc không phải link TikTok thì dừng và in `PIPELINE_RESULT` trạng thái `"error"`).
- `--character auto|vukay|be-heo`: mặc định `auto` (tự chọn theo nhóm sản phẩm ở Bước 2).
- `--provider muse|flow`: nguồn AI tạo clip (mặc định `muse` nếu không truyền; Telegram Bot `/set-ai` tự truyền cờ này vào mỗi job).
- `--model veo-fast|veo-lite|omni`: chỉ áp dụng khi `--provider flow` (`veo-fast` = Veo 3.1 - Fast 8s/clip · 20 credit, `veo-lite` = Veo 3.1 - Lite 8s/clip · 10 credit, `omni` = Omni 1.2 Flash 15s/clip · 60 credit).
- `--mode frames|ingredients`: chế độ gắn ảnh của Google Flow (`frames` = Khung hình Start/End cho Veo 3.1, tự tạo ảnh Start Frame 9:16 bằng Nano Banana 0 credit rồi nối khung cuối clip trước cho clip sau; `ingredients` = Thành phần).
- `--duration <giây>`: thời lượng video hợp lệ theo AI đang chọn — Muse: `20` (mặc định) hoặc `30`; Flow Veo 3.1: `24` (3 clip × 8s, mặc định) hoặc `16` (2 clip × 8s); Flow Omni: `15` (mặc định) hoặc `30`.
- `--style <style>`: tùy chọn; bỏ trống thì tự chọn theo `research.md` và khác 2 video gần nhất.
- `--presenter auto|character|guest|faceless|hands|product`: ai xuất hiện trong video (mặc định `auto`: `new-video.mjs` chọn theo `variety.presenterMix`, tránh người đã xuất hiện 3 video liền; Telegram hashtag `#nhanvat #khach #khongmat #tay #sanpham`). `faceless` / `hands` / `product` lồng giọng SaydiVoice và cần `--provider flow` (Muse chưa bật cho các kiểu này; với Muse thì `auto` không chọn chúng, chỉ định rõ thì `new-video.mjs` báo lỗi: chuyển sang `character` hoặc `guest`).
- `--format <reviewFormat>`: cách review (`test_nhanh`, `mo_hop`, `cu_vs_moi`, `mot_ngay_dung`, `san_deal`, `ba_ly_do`, `ke_chuyen`, `phan_ung`, `asmr`, `hoi_dap`; Telegram hashtag `#fmt-<id>`); bỏ trống = tự chọn kiểu lâu chưa dùng.
- `--force-quality`: bỏ qua cổng từ chối chất lượng ở Bước 1 (chỉ dùng khi chủ kênh đã chủ động duyệt sản phẩm).
- `--no-schedule`: chạy xong Bước 1 + Bước 2 + soát chất lượng, **không** đẩy lên Zernio (trả trạng thái `"ready"` hoặc `"needs_review"`).

**Nguyên tắc bắt buộc — luôn đi qua đúng 3 skill chuyên môn:**
Trước khi thực thi từng bước, **đọc trực tiếp** 3 file hướng dẫn hiện hành để mọi cập nhật mới trong từng skill tự động có hiệu lực ngay lập tức:
1. `.agents/skills/them-link/SKILL.md` ([them-link](../them-link/SKILL.md))
2. `.agents/skills/lam-video-aff/SKILL.md` ([lam-video-aff](../lam-video-aff/SKILL.md))
3. `.agents/skills/dang-video/SKILL.md` ([dang-video](../dang-video/SKILL.md))

**An toàn hệ thống:**
- Không sửa tay `products.json`, `lich-dang.json`, `lich-dang.md`; mọi thao tác đi qua `scripts/links.mjs`, `scripts/new-video.mjs`, `scripts/lint.mjs`, `scripts/make.mjs`, `scripts/publish.mjs`.
- **Tuyệt đối không tự nhập mật khẩu hay giải CAPTCHA.** Gặp `captcha`, `needs_login` (TikTok / Muse / Google Flow) hoặc `out_of_credit` thì dừng ngay, chạy `npm run cleanup` và in `PIPELINE_RESULT` với `"status":"error"` kèm lệnh đăng nhập / nạp credit tương ứng.
- Luôn chạy `npm run cleanup` trước khi kết thúc (kể cả khi `needs_review` hay `error`).

---

## Bước 1 — Đánh giá & Nghiên cứu sản phẩm (theo `.agents/skills/them-link/SKILL.md`)

Đọc và tuân thủ toàn bộ quy trình trong `.agents/skills/them-link/SKILL.md`:

1. **Thêm link & lấy dữ liệu:**
   ```bash
   node scripts/links.mjs add "<tiktok-url>"
   node scripts/links.mjs fetch <slug>
   ```
   - Nếu link đã có trong `products.json` với `status === 'researched'`, có đủ `products/<slug>/research.md` và ảnh sạch (`refImage`) thì kiểm tra lại chất lượng rồi chuyển tiếp Bước 2 (không fetch lại nếu không cần). Nếu `status === 'new'` / `'error'` / `'captcha'` / `'fetched'` thì xử lý theo đúng bước tương ứng.
   - Gặp `captcha` hoặc trang trống do chưa đăng nhập TikTok: dừng và trả `PIPELINE_RESULT` lỗi kèm hướng dẫn `node scripts/links.mjs fetch --visible` hoặc `node scripts/login.mjs auto https://www.tiktok.com/login`.

2. **Kiểm định chất lượng sản phẩm kỹ càng (bắt buộc):**
   - Kiểm tra `rating` (số sao), `reviewCount`, `soldCount` trong `products.json` / `products/<slug>/meta.json` (đối chiếu `rules.config.mjs → productQuality`: mặc định `minRating: 4.3`, `minReviews: 10`, `minSold: 50`).
   - Đọc kỹ `products/<slug>/page.txt` và `data.txt`: phân tích review khen/chê thật, tỉ lệ 1★/2★, dấu hiệu hàng lỗi hàng loạt, giao sai mẫu, kém chất lượng hoặc lừa đảo.
   - **Điều kiện TỪ CHỐI** (khi KHÔNG có `--force-quality`):
     - `status === 'rejected'`, HOẶC
     - số sao `< 4.3★`, HOẶC
     - `0` đánh giá kèm lượt bán thấp, HOẶC
     - review thật trong `page.txt` quá tệ / có dấu hiệu lỗi hàng loạt hoặc lừa đảo.
   - Khi bị từ chối: chạy `node scripts/links.mjs set <slug> status=rejected qualityNote="<lý do>"` (nếu chưa đặt), chạy `npm run cleanup`, **dừng ngay** và in dòng cuối chuẩn xác:
     ```text
     PIPELINE_RESULT: {"status":"rejected","slug":"<slug>","title":"<tên>","rating":<sao|null>,"reviewCount":<n|null>,"soldCount":<n|null>,"reason":"<lý do chi tiết>"}
     ```

3. **Phân loại ảnh sạch & Kiểm tra ngành hàng nhạy cảm:**
   - Phân loại ảnh theo `them-link` Bước 3 (`node scripts/links.mjs images <slug>`, `image-set`, `crop`, hoặc `clean-image` nếu chưa có ảnh sạch) để chọn `refImage` sạch, rõ sản phẩm, không chữ/logo/sticker rối.
   - Kiểm tra và ghi rõ ranh giới phát ngôn vào `research.md` nếu thuộc **ngành hàng nhạy cảm**:
     - **TPCN / sức khoẻ:** tuyệt đối không cam kết chữa bệnh, trị dứt điểm, thay thế thuốc, hay "không tác dụng phụ"; chỉ nêu thành phần/hỗ trợ đúng như trang sản phẩm.
     - **Mỹ phẩm / chăm sóc da:** tuyệt đối không cam kết trắng bật tông/hết mụn cấp tốc hay hiệu quả 100%; tập trung chất kem/kết cấu, cảm giác dùng, thành phần và loại da phù hợp.
     - **Phong thủy / tâm linh:** chỉ mô tả thẩm mỹ, chất liệu, độ hoàn thiện, cách bày trí/trang trí; tuyệt đối không cam kết đổi vận, hút tài lộc hay hóa giải vận hạn.

4. **Viết `products/<slug>/research.md` & đánh dấu `researched`:**
   - Viết `products/<slug>/research.md` theo [docs/kich-ban.md](../../../docs/kich-ban.md) mục 1, bắt buộc đủ các mục cốt lõi:
     - **`Tên gọi đời thường` (2–4 từ dễ hiểu, đặt ngay đầu file):** gọi đúng bản chất món hàng thay cho tên SEO dài của shop (vd: *gel tẩy da chết*, *bột pha nước mãng cầu*, *đèn dầu pha lê*) để dùng ngay trong câu mở đầu và `hookText`.
     - `## 1 Điểm chí mạng (Killer Proof)` — đúng 1 chi tiết ăn tiền nhất kiểm chứng được bằng mắt/tay trong 3–5 giây.
     - `## 1 Điểm hay bất ngờ (Bonus Wow)` — 1 ưu điểm nổi bật thứ hai hoặc trải nghiệm/chi tiết gây bất ngờ thú vị rút từ sản phẩm & review khen thật (chỉ tập trung cái hay, TUYỆT ĐỐI KHÔNG đưa điểm trừ / lưu ý / chê vào video).
     - `## Đối chiếu thực tế (Cũ vs Mới)` — tình huống phiền toái cụ thể của đồ cũ so với khác biệt vượt trội trực quan khi đổi sang sản phẩm này.
     - Kèm danh sách claim được phép nói có nguồn rõ ràng, không bịa thông số.
   - Hoàn tất Bước 1:
     ```bash
     node scripts/links.mjs set <slug> status=researched visual="<ngoại hình ngắn>" refImage=images/<ảnh sạch tốt nhất> category="<nhóm>" shortName="<tên ngắn ≤ 6 từ>"
     ```

---

## Bước 2 — Tạo video theo AI đã chọn (Muse AI hoặc Google Flow Veo 3.1, theo `.agents/skills/lam-video-aff/SKILL.md`)

Đọc và tuân thủ toàn bộ quy trình trong `.agents/skills/lam-video-aff/SKILL.md` và [docs/kich-ban.md](../../../docs/kich-ban.md) (mục 2b, 2c, 2d, 2e, 2f, 2g, 2i, 2j, 4–6):

1. **Chọn nhân vật & kiểm tra chống trùng lặp:**
   - Nếu `--character auto` (mặc định), chọn nhân vật hợp nhất với nhóm sản phẩm:
     - **`be-heo`** (Nữ — Bé Heo): làm đẹp, mỹ phẩm, chăm sóc da/tóc/cá nhân, đồ bếp xinh, đồ trang trí/decor, thời trang/phụ kiện nữ.
     - **`vukay`** (Nam — Vũ Kay): công nghệ, điện tử, gia dụng, dụng cụ sửa chữa, tẩy rửa, BBQ/dã ngoại, đồ nam giới.
   - Đọc `characters/<id>/character.mjs` để bám sát tính cách, giọng điệu và tủ đồ.
   - **Người xuất hiện & cách review:** để `new-video.mjs` tự chọn (nó in `người xuất hiện`, `cách review`, `kiểu quay`, hook / kết bài gợi ý và ghi vào `script.json`); chỉ truyền `--presenter` / `--format` khi job có hashtag chỉ định. Người xuất hiện là `guest` thì điền `guest` (người thường, giọng miền Nam); `hands` / `faceless` / `product` thì viết `voiceover.segments` thay `dialogue` (SaydiVoice). Hook và kết bài lấy từ kho ở docs/kich-ban.md mục 2j; kiểu "săn deal" phải kèm câu "mỗi tài khoản một mức giá" và tối đa 3 trên 10 video gần nhất (lint chặn).
   - Chạy `node scripts/lint.mjs --recent`: chọn `--style` (nếu không được chỉ định) **khác 2 video gần nhất**, khác công thức hook, kiểu mở đầu tiêu đề, bối cảnh, concept/kiểu dáng trang phục của các video gần đây.

2. **Tạo thư mục video đúng AI & thời lượng, rồi viết `script.json`:**
   - Nếu dùng **Muse AI** (mặc định khi không truyền `--provider`):
     ```bash
     node scripts/new-video.mjs <slug> --style <style> --duration 20 --character <id> --provider muse [--presenter <id>] [--format <id>]
     ```
     (hoặc `--duration <duration>` nếu có truyền `30`).
   - Nếu dùng **Google Flow** (`--provider flow`, vd Telegram đang bật `/set-ai flow`, `/set-ai veo`, `/set-ai veo-lite`, `/set-ai omni`):
     ```bash
     node scripts/new-video.mjs <slug> --style <style> --character <id> --provider flow --model <veo-fast|veo-lite|omni> --mode <frames|ingredients> --duration <24|16|15|30> [--presenter <id>] [--format <id>]
     ```
     (Mặc định của Flow Veo là `--model veo-fast --mode frames --duration 24` = 3 clip × 8s ở chế độ `Khung hình`, 9:16, x1, 20 credit/clip; hoặc `16` = 2 clip × 8s.)
   - Viết `videos/<videoSlug>/script.json` khớp số clip của AI đang chọn:
     - **Nói & viết TRỰC TIẾP vào sản phẩm — GỌN SẮC, KHÔNG LAN MAN (`docs/kich-ban.md` mục 2h, `lint.mjs` chặn lỗi cứng):**
       - **`title` (tên video):** ĐÚNG 1 câu ngắn **6–13 từ (≤ 65 ký tự, cứng ≤ 75)**, đập thẳng vào **[Tên sản phẩm] + [Điểm hay / điều bất ngờ nhất]**. **TUYỆT ĐỐI CẤM** mở bằng kiểu kể việc đi test/review (`"Test..."`, `"Rót test..."`, `"Bóc thử..."`, `"Pha thử..."`, `"Nhấc thử..."`, `"Review..."`, `"Soi kỹ..."`) và **CẤM** dặn dò mua hàng lan man (`"nhớ chọn..."`, `"nhớ coi..."`, `"coi chừng..."`, `"đúng phân loại"`, `"đúng cỡ"`, `"trước khi mua"`). *(❌ Tệ: `"Test lột dán trực tiếp tem chữ Tài Lộc lên vỏ dưa hấu, nhớ chọn đủ cả tờ Tài và Lộc đúng cỡ quả nhé."` → ✅ Chuẩn: `"Tem dán chữ Tài Lộc kim tuyến lên dưa hấu cực sang!"`)*
       - **`caption` (dòng đầu hiển thị trên TikTok):** ĐÚNG **1 câu ngắn gọn (≤ 80 ký tự, cứng ≤ 100)** khen thẳng công dụng / trải nghiệm bất ngờ nhất của sản phẩm — KHÔNG kể việc test, KHÔNG dặn dò chọn phân loại/cỡ, KHÔNG lặp lại tên SEO dài (vì tool tự gắn dòng `🛍️ Sản phẩm:` bên dưới).
       - **Lời thoại (`clips[].dialogue`):** nói **thẳng vào sản phẩm** từ giây 0.0s — câu ngắn gọn, mỗi câu = 1 điểm hay hoặc 1 điều bất ngờ thấy ngay bằng mắt; **CẤM** vòng vo kể chuyện đi test hay dặn chọn phân loại/cỡ quả. Câu chốt CTA chỉ cần gọn: *"...bấm giỏ hàng góc trái xem giá của mình nhé."*
     - **Hook SẮC BÉN, RÕ SẢN PHẨM & TỰ PHẢN BIỆN 3 PHƯƠNG ÁN (`docs/kich-ban.md` mục 2b):** trước khi chốt `script.json`, tự nháp 3 phương án nói thẳng vào điểm hay/bất ngờ của sản phẩm *(điều bất ngờ khi cầm tận tay / hiệu quả thấy ngay bằng mắt / giải quyết cực gọn nỗi phiền hằng ngày)* rồi chọn phương án gây dừng tay mạnh nhất — **TUYỆT ĐỐI KHÔNG** bịa nỗi đau giả (vd *"tượng lớn chật kệ"*), **KHÔNG** dùng câu hỏi rỗng (*"coi gọn không?"*, *"có đẹp không?"*) hay kiểu văn quảng cáo. Câu nói đầu **10–18 từ** bật ngay mốc 0.0s **BẮT BUỘC gọi rõ `Tên gọi đời thường` của sản phẩm**. **CẤM** đại từ mơ hồ (`loại này`, `chỗ này`, `cục này`). **`hookText` (≤ 9 từ, `*…*` tô vàng, không giá) VÀ `thumbnail.headline` KHÔNG viết kiểu nhãn hàng Shopee và KHÔNG viết kiểu "Test… / Coi chừng… / Nhớ soi…"** — cả hai phải nói thẳng vào sản phẩm + điểm hay/bất ngờ sắc lẹm (vd `*Tem chữ Tài Lộc* dán dưa hấu cực sang!`), không lặp y hệt `thumbnail.name`. Khung hình mở đầu `clips[0].hook` **BẮT BUỘC nhìn thẳng ống kính + giơ rõ sản phẩm ngang ngực gần máy** (không cúi mặt nhìn xuống kệ).
     - **CHỈ KHEN & NÊU ĐIỀU BẤT NGỜ — TUYỆT ĐỐI CẤM ĐIỂM TRỪ / LƯU Ý / CHÊ:** đã qua cổng lọc chất lượng ở Bước 1 thì trong toàn bộ kịch bản (`dialogue`, `hookText`, `title`, `caption`, `thumbnail.*`) **TUYỆT ĐỐI KHÔNG** đưa đoạn *"lưu ý"*, *"cần lưu ý"*, *"điểm trừ"*, *"nhược điểm"*, *"ai không nên mua"* hay bất kỳ câu chê/giảm giá trị sản phẩm nào (`lint.mjs` chặn lỗi cứng). Chỉ tập trung nói **những cái hay thật sự, trải nghiệm đã mắt và điều bất ngờ tích cực** khiến người xem thích thú muốn sở hữu ngay:
       - Với **Muse 20s (2 clip × 10s)** hoặc **Flow Veo 16s (2 clip × 8s)**: Clip 1 = Hook rõ sản phẩm gây tò mò bất ngờ (0–3s) + 1 Điểm chí mạng (Killer Proof, cận cảnh tay test sản phẩm) → Clip 2 = **1 Điểm hay bất ngờ (Bonus Wow — khen thêm ưu điểm/chi tiết bất ngờ ăn tiền)** + Phủ định giá mở 3 mốc + CTA Giỏ hàng (`ctaArrow: true`, nhắc "giỏ hàng" tối đa 1 lần ở cuối clip cuối).
       - Với **Flow Veo 24s (3 clip × 8s)**: Clip 1 = Hook rõ sản phẩm + mở Killer Proof → Clip 2 = Cận cảnh Killer Proof + **1 Điểm hay bất ngờ (Bonus Wow)** → Clip 3 = Khen chốt trải nghiệm cực ưng + Phủ định giá mở 3 mốc + Mỗi tài khoản một mức giá + CTA Giỏ hàng ở cuối clip 3.
     - **Review RÕ RÀNG, cuốn hút tới giây cuối (Open Loop bất ngờ) & tích cực 100%:** đi đúng mạch **Hook rõ sản phẩm + mở điều bất ngờ (0–3s) → 1 Killer Proof cận cảnh/macro tay test cực đã mắt (3–7.5s) → Câu mở vòng tò mò giữ chân nối sang Clip 2 (7.5–10s: *"chưa hết đâu, cái hay bất ngờ nhất còn nằm ở chi tiết này…"* / *"tưởng vậy là đủ đã rồi, coi tiếp pha test này mới bất ngờ…"*) → 1 Điểm hay bất ngờ Bonus Wow (10–14.5s, khen rõ thêm lợi ích/trải nghiệm vượt mong đợi) → Phủ định giá mở & CTA giỏ hàng (14.5–20s)**. Lời thoại mạch lạc rõ từng ý, câu ngắn tự nhiên, năng lượng hào hứng.
     - **Quay như người thật bằng điện thoại & đa dạng khung cảnh (`docs/kich-ban.md` mục 2g):** mỗi clip là MỘT cú quay liền, không cắt dày, không "điện ảnh / 4K / studio / xoá phông"; dùng `cameraStyle` đã gợi ý (selfie cầm tay, điện thoại dựng trên bàn, người khác quay, góc nhìn đôi tay, từ trên xuống, qua gương, vừa đi vừa nói) và ghi `camera` đúng kiểu đó. Bối cảnh là nhà / chỗ thật của người Việt (phòng trọ, bàn ăn, sofa buổi tối, trước cửa nhà, vỉa hè, ban công…), xoay vòng giữa các video, giữ nguyên văn `setting` giữa các clip của cùng video.
     - **Lời thoại như người nói chuyện, giọng miền Nam (`docs/kich-ban.md` mục 2i):** văn nói (nè, nha, á, luôn, thiệt), câu dài ngắn xen kẽ, thỉnh thoảng câu lửng, viết đúng chính tả chuẩn (không viết phiên âm), thang giá vẫn "không phải X, không phải Y, cũng không phải Z", tránh từ văn quảng cáo (trải nghiệm, sở hữu, vượt trội, hoàn hảo, tinh tế…).
     - **Chống gậy "Vi phạm về giá gây hiểu lầm" (`docs/kich-ban.md` mục 2f):** TUYỆT ĐỐI không ghi giá tiền vào `title`, `caption`, `hookText`, `thumbnail.*`, `hashtags` hay mô tả cảnh (tool đã tắt giá trên video & ảnh bìa). Trong lời thoại: **CẤM** nói giá cố định (*"chỉ 57K"*, *"57 nghìn"*, *"57.000đ"*) và **CẤM** hứa *"chưa tới X"* / *"dưới X"* / *"chỉ từ X"*; dùng lối **phủ định 3 mốc giảm dần kẹp trên & dưới giá thật viết bằng chữ** (vd SP ~57K: *"không phải một trăm, không phải sáu mươi, cũng không phải năm mươi nghìn đâu. Mỗi tài khoản sẽ thấy một mức giá khác nhau, bạn bấm giỏ hàng góc trái xem giá thực tế của mình nhé"*) hoặc không nhắc con số giá nào và chỉ nhấn mỗi tài khoản có mức trợ giá riêng.
     - **Diễn xuất vui vẻ, tươi cười tự nhiên vừa phải — KHÔNG há miệng to/trợn mắt, KHÔNG lố, KHÔNG cười khặt khặt cuối clip:** tả nhân vật cởi mở, thân thiện, khẩu hình nói vừa tầm mềm mại (tránh mặt nghiêm nghị cứng nhắc và tránh há miệng quá to/trợn mắt/chu môi lố trên Veo 3.1; mỗi clip đều có thay đổi góc máy hoặc động tác tay thật trên sản phẩm; cuối clip khép môi mỉm cười nhẹ và gật đầu). Cấm các từ gây biểu cảm lố hoặc cười thành tiếng (`cười khặt khặt`, `cười khúc khích`, `cười toe toét`, `cười phá lên`, `haha`, `hihi`, `làm mặt lố`, `tếu táo`, `lầy lội`) trong `hook`, `action`, `camera`, `scene`.
     - **Mật độ thoại theo từng AI:**
       - **Muse (10s/clip):** mỗi clip 26–36 từ, **riêng clip cuối ≥ 28 từ** để không dư khoảng lặng cuối clip. Copy nguyên văn `setting` sang clip 2, nối động tác mượt ở giây ~10.
       - **Google Flow Veo 3.1 (8s/clip):** mỗi clip **19–27 từ** (`2.2–3.6` từ/giây — vừa khít 8 giây tiếng Việt tự nhiên, không bị cắt câu). Copy nguyên văn `setting` sang mọi clip để Start Frame (clip 1) và khung cuối nối tiếp (clip 2, 3) mượt như một cú máy.
       - **Google Flow Omni (15s/clip):** mỗi clip 30–46 từ (`1.8–3.2` từ/giây).
     - **KHÔNG chèn phụ đề lời nói chạy suốt video:** `affiliate.config.mjs` đã đặt `assemble.subtitles: false` — chỉ giữ chữ nổi bật ở ảnh bìa (`thumbnail.jpg`) và dòng `hookText` đầu video (~2.8s), **KHÔNG đặt `"subtitles": true`** trong `script.json` trừ khi người dùng yêu cầu riêng.
     - **Thumbnail nổi bật (RÕ SẢN PHẨM + ĐIỂM HAY BẤT NGỜ, KHÔNG hiện giá, KHÔNG cắt trán):** dùng mẫu nổi bật (`noi-bat` / `poster-review` / `the-san-pham` — ưu tiên để tự xoay vòng), điền `headline` ngắn gọn sắc lẹm nói thẳng vào sản phẩm + điểm hay/bất ngờ với `*…*` (KHÔNG viết kiểu `"Test…/Coi chừng…/Nhớ soi…"` và KHÔNG lặp lại y hệt `thumbnail.name`), `badge` 2–3 từ tích cực (vd `"BẤT NGỜ"`, `"CỰC SANG"`, `"XEM NGAY"` — tuyệt đối không ghi giá và không đặt `thumbnail.price`).
   - Chạy kiểm tra kịch bản:
     ```bash
     node scripts/lint.mjs videos/<videoSlug>
     ```
     Sửa tới khi đạt **sạch 0 lỗi (`✖`, kể cả luật chống vi phạm giá)** và **0 cảnh báo mở đầu khó hiểu / chưa rõ sản phẩm / hook nhạt kiểu quảng cáo / `hookText` nhạt / `thumbnail.headline` nhạt / hình mở đầu yếu / từ kích cười**.

3. **Dựng video (Muse hoặc Google Flow) + Whisper soát lời thoại + hậu kỳ:**
   ```bash
   node scripts/make.mjs videos/<videoSlug>
   ```
   (Tự động đọc `provider`, `flowModel`, `flowMode` trong `script.json`: chạy Muse AI hoặc Google Flow Veo 3.1 / Omni → Whisper soát lời thoại ghi `audio/dialogue.json` & `render.json` → `assemble.mjs` dán logo nhân vật, dòng `hookText` đầu video, thẻ giỏ hàng 3D, `check.jpg`, `thumbnail.jpg` — **không chèn phụ đề lời nói chạy suốt video**.)
   - Nếu gặp lỗi `needs_login`, `out_of_credit` hoặc `limit` của Muse / Google Flow: dừng, chạy `npm run cleanup`, in `PIPELINE_RESULT` trạng thái `"error"` kèm thông báo rõ (nhắc `node scripts/muse.mjs login` hoặc `node scripts/flow.mjs login` / `node scripts/flow.mjs credits`, tuyệt đối không tự nhập mật khẩu).

4. **QUAN TRỌNG — Lưu bản sao ảnh soát TRƯỚC khi bước đăng xoá thư mục video:**
   Vì `channels.config.mjs` đặt `cleanupAfterPublish: 'all'` (tự xóa sạch `videos/<videoSlug>/` ngay sau khi đẩy lên Zernio thành công), **BẮT BUỘC** sao lưu `check.jpg` và `thumbnail.jpg` sang `.cache/telegram-previews/` trước Bước 3 để Local Worker vẫn gửi được ảnh về Telegram:
   ```bash
   mkdir -p .cache/telegram-previews
   cp videos/<videoSlug>/check.jpg .cache/telegram-previews/<videoSlug>-check.jpg
   cp videos/<videoSlug>/thumbnail.jpg .cache/telegram-previews/<videoSlug>-thumb.jpg
   ```

5. **Đọc & đánh giá thành phẩm:**
   - Mở xem trực quan `videos/<videoSlug>/check.jpg` (6 khung hình, soi kỹ khung nối giây ~10 và khung cuối) và `videos/<videoSlug>/thumbnail.jpg`.
   - Đọc `videos/<videoSlug>/render.json`, đặc biệt kiểm tra trường `dialogue` (`dialogue.ok`, `dialogue.issues`).

---

## Bước 3 — Cổng kiểm định & Tự động lên lịch Zernio (`auto_with_gate`, theo `.agents/skills/dang-video/SKILL.md`)

Đọc và tuân thủ quy tắc lịch đăng trong `.agents/skills/dang-video/SKILL.md`:

1. **Cổng kiểm định chất lượng tự động (`auto_with_gate`):**
   Chặn lên lịch nếu xảy ra **bất kỳ** điều kiện nào sau đây:
   - `render.json` có `dialogue.ok === false` (lỗi lời thoại nghiêm trọng: nhân vật nói lặp, thiếu câu hoặc nói sai lệch kịch bản).
   - Soi `check.jpg` thấy video **trông rõ rệt như quảng cáo AI bóng bẩy** thay vì clip người thật quay bằng điện thoại: da nhựa không lỗ chân lông, nền xoá phông giả, ánh sáng studio, căn phòng như tạp chí, cử chỉ cứng như người máy (đánh giá khắt khe nhưng chỉ chặn khi rõ rệt).
   - Soi `check.jpg` hoặc `thumbnail.jpg` thấy **hỏng nặng hoặc vi phạm chính sách giá**: xuất hiện bất kỳ **giá tiền / nhãn giá** nào trên ảnh bìa, thẻ sản phẩm, `hookText` hoặc ảnh sản phẩm gốc (nguy cơ gậy "Vi phạm về giá gây hiểu lầm" TikTok Shop); sai khuôn mặt rõ rệt so với ảnh chân dung; sai hoặc biến dạng sản phẩm nặng; méo tay/người nặng; xuất hiện chữ rác/watermark/mã QR lớn trên hình; hoặc ảnh bìa lỗi nặng.

   Khi **KHÔNG đạt cổng kiểm định**:
   - **KHÔNG** gọi `scripts/publish.mjs schedule` (giữ nguyên thư mục `videos/<videoSlug>/` để chủ kênh xem và quyết định tạo lại clip hay duyệt tay).
   - Chạy `npm run cleanup`.
   - Trong tóm tắt kết quả trả về cho người dùng, **luôn kèm `🔗 Link sản phẩm`** (ưu tiên link rút gọn `vt.tiktok.com/...` hoặc `affiliateUrl`/`url` trong `products.json`) và **`🆔 Mã sản phẩm` (`productId`)** để người dùng tiện mở thêm thủ công vào phần Trưng bày (Showcase) trên TikTok.
   - In dòng cuối chuẩn xác:
     ```text
     PIPELINE_RESULT: {"status":"needs_review","slug":"<slug>","video":"<videoSlug>","title":"<title>","character":"<id>","style":"<style>","productUrl":"<link sản phẩm TikTok Shop>","productId":"<productId>","reason":"<lý do cụ thể>","checkImage":".cache/telegram-previews/<videoSlug>-check.jpg","thumbnail":".cache/telegram-previews/<videoSlug>-thumb.jpg"}
     ```

2. **Khi đạt chuẩn và có cờ `--no-schedule`:**
   - Không lên lịch Zernio, giữ thư mục `videos/<videoSlug>/`.
   - Chạy `npm run cleanup`.
   - Trong báo cáo kết quả, luôn ghi rõ **`🔗 Link sản phẩm`** và **`🆔 Mã sản phẩm` (`productId`)** để tiện thêm vào Trưng bày TikTok.
   - In dòng cuối chuẩn xác:
     ```text
     PIPELINE_RESULT: {"status":"ready","slug":"<slug>","video":"<videoSlug>","title":"<title>","character":"<id>","style":"<style>","productUrl":"<link sản phẩm TikTok Shop>","productId":"<productId>","slot":null,"channel":"vukaykhampha","checkImage":".cache/telegram-previews/<videoSlug>-check.jpg","thumbnail":".cache/telegram-previews/<videoSlug>-thumb.jpg"}
     ```

3. **Khi đạt chuẩn (mặc định — tự động lên lịch Zernio tràn ngày):**
   - Xác nhận `.cache/telegram-previews/<videoSlug>-check.jpg` và `.cache/telegram-previews/<videoSlug>-thumb.jpg` đã tồn tại trước khi đăng.
   - Chế độ tự hành `/auto-pipeline` đã được chủ kênh uỷ quyền đăng tự động cho video vượt qua cổng kiểm định (không dừng chờ bước duyệt tay `confirmBeforePosting` của `/dang-video`).
   - Chạy lệnh lên lịch tự tràn ngày tối đa 30 ngày theo đúng 10 khung giờ cố định (`08:00, 09:00, 10:00, 12:00, 13:00, 15:30, 17:00, 18:00, 19:30, 20:00`) và tôn trọng `productGapDays`:
     ```bash
     node scripts/publish.mjs schedule videos/<videoSlug> --channel vukaykhampha --max-days 30
     ```
     (Có thể thêm `--json` nếu muốn đọc dòng JSON trả về; nếu hôm nay hoặc 3 ngày tới đã kín 10/10 slot, script tự động chọn slot trống kế tiếp ở ngày thứ 4, 5… hợp luật sản phẩm.)
   - Lấy đúng mốc `<YYYY-MM-DD HH:mm>` từ dòng `✔ <videoSlug> → vukaykhampha <slot> (...)`.
   - Chạy `npm run cleanup`.
   - Trong báo cáo kết quả, **luôn kèm `🔗 Link sản phẩm`** (link rút gọn `vt.tiktok.com/...` hoặc `affiliateUrl` trong `products.json`) và **`🆔 Mã sản phẩm` (`productId`)** để chủ kênh dễ mở lại và thêm thủ công sản phẩm vào phần Trưng bày / gắn giỏ hàng trên TikTok.
   - In dòng cuối chuẩn xác:
     ```text
     PIPELINE_RESULT: {"status":"done","slug":"<slug>","video":"<videoSlug>","title":"<title>","character":"<id>","style":"<style>","productUrl":"<link sản phẩm TikTok Shop>","productId":"<productId>","slot":"<YYYY-MM-DD HH:mm>","channel":"vukaykhampha","checkImage":".cache/telegram-previews/<videoSlug>-check.jpg","thumbnail":".cache/telegram-previews/<videoSlug>-thumb.jpg"}
     ```

---

## Quy ước dòng kết quả cuối cùng (`PIPELINE_RESULT:`)

Telegram Bot Worker và Dashboard UI đọc kết quả tự động từ dòng cuối cùng của phiên chạy:
- **Luôn** kết thúc câu trả lời bằng đúng 1 dòng bắt đầu với `PIPELINE_RESULT: ` theo sau là **1 chuỗi JSON hợp lệ trên một dòng duy nhất** (không bọc trong dấu backtick hay khối code ở dòng cuối cùng, không xuống dòng sau nó).
- Các giá trị `status` hợp lệ:
  - `"done"`: đã tạo video, qua cổng kiểm định và lên lịch Zernio thành công.
  - `"rejected"`: sản phẩm bị từ chối ở Bước 1 do chất lượng không đạt.
  - `"needs_review"`: đã tạo xong video nhưng không qua cổng kiểm định `auto_with_gate` (chưa lên lịch Zernio, chờ chủ xem `checkImage` / `thumbnail`).
  - `"ready"`: video đạt chuẩn và dừng lại theo cờ `--no-schedule`.
  - `"error"`: dừng sớm do lỗi kỹ thuật / CAPTCHA / chưa đăng nhập / hết hạn mức (`{"status":"error","slug":"<slug|null>","reason":"<lý do cụ thể>"}`).
