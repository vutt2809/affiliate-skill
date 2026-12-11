# Viết kịch bản video affiliate

Tài liệu cho AI khi viết `videos/<slug>/script.json`. Luật cứng (từ cấm, cấm link, CTA, CORE RULES) nằm ở [rules.config.mjs](../rules.config.mjs) và được `scripts/lint.mjs` soát tự động. Tài liệu này hướng dẫn phần sáng tạo.

## 1. Tìm hiểu sản phẩm trước: `products/<slug>/research.md`

Không viết kịch bản khi chưa có research.md. Đọc `page.txt` (chữ trên trang), `data.txt` (dữ liệu nhúng, thường có review và thông số), `meta.json`, và xem `screenshot.jpg` cùng `images/`. Sau đó viết research.md theo khung sau:

```markdown
# <Tên sản phẩm ngắn gọn>
- Link: <affiliateUrl> · Giá tham khảo nội bộ: <giá> · Đã bán: <số> · Đánh giá: <sao> (<số review>)
- Tên gọi đời thường (2–4 từ dễ hiểu, BẮT BUỘC dùng trong câu mở đầu & `hookText`): <vd: gel tẩy da chết / bột pha nước mãng cầu / đèn dầu pha lê / bóng LED đĩa bay>
- Ngoại hình (để mô tả cho Flow): <màu, chất liệu, hình dáng, chi tiết nhận diện>
- Ảnh tham chiếu tốt nhất: images/NN.jpg (sản phẩm rõ, nền sạch, đủ chi tiết, không tem giá)

## Ai mua
<1–3 chân dung cụ thể: tuổi, hoàn cảnh, lúc nào họ nghĩ tới sản phẩm>

## Vì sao họ cần (nỗi đau → khoảnh khắc cần)
- <nỗi đau cụ thể, có cảnh đời thường>  → <khoảnh khắc sản phẩm giải quyết>

## Rào cản mua và cách gỡ
- <ngại gì: giá, chất lượng, kích thước…> → <bằng chứng từ trang/review>

## 1 Điểm chí mạng (Killer Proof)
- Chọn ĐÚNG 1 chi tiết ăn tiền nhất chứng minh được bằng mắt hoặc con số thật (tuyệt đối không liệt kê dàn trải 4–5 tính năng)
- Cách quay kiểm chứng trực tiếp bằng tay trong 3–5 giây (bấm / bóp / đo / rót / bật thử ngay trước ống kính)

## 1 Điểm hay bất ngờ (Bonus Wow)
- 1 ưu điểm nổi bật thứ hai hoặc chi tiết/trải nghiệm gây bất ngờ tích cực rút từ thông số hoặc review khen thật (chỉ tập trung cái hay, TUYỆT ĐỐI KHÔNG đưa điểm trừ / lưu ý / chê vào video)

## Đối chiếu thực tế (Cũ vs Mới)
- Cách cũ / đồ cũ đang gặp phiền toái cụ thể gì ngoài đời → Dùng sản phẩm này khác biệt vượt trội ở đúng điểm nào

## Claim được phép nói (kèm nguồn)
- "<claim>" — nguồn: mô tả / thông số / review #n

## Review khen thật đáng dùng (điểm hay & điều khách bất ngờ)
## Nhân vật hợp: <id> vì <lý do> · Style hợp: <style> vì <lý do>
## Hợp presenter nào: character | guest | hands | faceless | product vì <lý do> (vd đồ bếp / công nghệ nhỏ → hands; đồ mặc → faceless hoặc nhân vật; đồ trang trí → product)
```

Viết xong thì chạy `node scripts/links.mjs set <slug> status=researched visual="<ngoại hình>" refImage=images/NN.jpg`.

Phân loại luôn ảnh sản phẩm (`node scripts/links.mjs images <slug>`, rồi `image-set <slug> <ảnh> state=sach|cat-duoc|ban`): ảnh sạch dùng làm ảnh tham chiếu cho Flow và làm B-roll miễn phí cho style `chot_don` (mục 8).

## 2. Chọn style, góc kể và hook

| style | Lồng giọng | Góc kể gợi ý |
|---|---|---|
| `motion` | **SaydiVoice** (persona `genz_hype`) | Khoe sản phẩm bằng chuyển động: tay cầm xoay sản phẩm, người mặc/đeo lắc lư, mở hộp nhanh, nhịp cắt theo beat. Nhân vật không nói |
| `drama` | giọng Google Flow (nhân vật nói, khớp môi) | Khoảnh khắc hỏng việc vì thiếu sản phẩm rồi xoay chuyển · đồ cũ thất bại trước mắt · đếm ngược áp lực · lời thú nhận sai lầm |
| `hai_huoc` | giọng Google Flow (nhân vật nói, khớp môi) | Cường điệu nỗi khổ · người xung quanh phản ứng lố · kỳ vọng ngược · một người hai vai (chưa có / đã có) |
| `cinematic` | giọng Google Flow (nhân vật nói, khớp môi) | Reveal chậm từ bóng tối · macro chất liệu · sản phẩm trong chuyển động · thế giới xám → bừng màu khi dùng |
| `cam_xuc` | giọng Google Flow (nhân vật nói, khớp môi) | Vì người thương (quà cho mẹ, vợ, con) · cuối ngày mệt được xoa dịu · thói quen nhỏ thay đổi |
| `lifestyle` | giọng Google Flow (nhân vật nói, khớp môi) | Routine sáng/tối · chuẩn bị cho một dịp · nâng cấp một góc sống · ra ngoài cùng sản phẩm |
| `pov` | giọng Google Flow (nhân vật nói, khớp môi) | Người xem là nhân vật đang gặp tình huống |
| `tvc` | **SaydiVoice** (giọng `byStyle.tvc`) | Quảng cáo chỉ quay sản phẩm, **không có nhân vật**, hiệu ứng nằm ngay trong cảnh quay (mục 7). Chỉ làm khi người dùng gọi rõ style `tvc`, không tự chọn khi style là `auto` |
| `chot_don` | giọng Google Flow (nhân vật nói nhanh, khớp môi) | Người dẫn chốt đơn trong kho/xưởng: nói ngay từ giây đầu, kể giá lùi dần, 3–4 đoạn B-roll, mũi tên chỉ giỏ hàng, không phụ đề (mục 8). Chỉ làm qua skill `lam-nhieu-video-chot-don`, không tự chọn khi style là `auto` |

**Khác các video gần đây** (TikTok phạt "tải lên số lượng lớn video trùng lặp" ngày 16/11/2026): trước khi chọn, chạy `node scripts/lint.mjs --recent` xem 12 video gần nhất (cả video đã đăng) và danh sách concept trang phục lâu chưa mặc. Lint so kịch bản mới với các video đó trước khi gửi Flow (ngưỡng ở `variety` trong rules.config.mjs):
- **Lỗi, không làm video:** cùng style với cả 2 video liền trước (thành 3 video liền một style); cùng concept trang phục với một trong 3 video gần nhất (`variety.conceptBlock`); cùng kiểu dáng khác màu (`family`, vd hai bộ `tre-vai-om-*`) với một trong 3 video gần nhất (`variety.familyBlock`).
- **Cảnh báo, nên sửa:** trùng công thức hook (3 video gần nhất), trùng kiểu mở đầu tiêu đề như "Soi kỹ…", "POV:…", "Đừng…", "Hết…" (4 video), bối cảnh clip 1 gần giống (4 video), câu kết giống hệt (3 video, đổi cách nói CTA), trang phục giống hệt (3 video), cùng concept trang phục hoặc cùng kiểu dáng (10 video).

Gắn với nhân vật: dùng tính cách, sở thích và bối cảnh trong `characters/<id>/character.mjs`. Ví dụ nhân vật là một người vui tính, yêu gia đình, thích đồ gọn đẹp: tình huống đời thường như dọn nhà cuối tuần, chuẩn bị quà cho bố mẹ, góc làm việc sau giờ tan ca. Cài câu cửa miệng (`catchphrases`) của nhân vật vào lời thoại cho có dấu ấn riêng.

**Trang phục**: mỗi video chọn một concept trong `concepts` của `characters/<id>/character.mjs` và ghi khoá vào `concept`. Concept là trọn bộ: trang phục, kiểu tóc, trang điểm. `new-video.mjs` tự chọn sẵn concept: kiểu dáng lâu chưa mặc nhất, hợp sản phẩm (so `fits` với tên và ngành hàng), mỗi video trong một lần chạy một kiểu dáng; giữ nguyên trừ khi rõ ràng không hợp sản phẩm / bối cảnh / vai, đổi thì lấy ở đầu danh sách `node scripts/lint.mjs --recent` (mỗi kiểu dáng một dòng, lâu chưa mặc nhất trước). Concept cùng `family` là một kiểu may nhiều màu (`tre-vai-om-*` 17 màu, `tweed-hai-day-*` 11 màu): người xem thấy là một bộ, nên máy xoay vòng theo kiểu dáng; cùng concept hoặc cùng kiểu dáng trong 3 video gần nhất thì lint chặn, trong 10 video thì cảnh báo. Thêm một kiểu nhiều màu thì đặt cùng `family` cho các màu. Tủ đồ của nhân vật chia nhóm công sở, buổi tối, dạo phố, thể thao, ở nhà, du lịch, và theo `outfitStyle` (phong cách, bảng màu, thứ cần tránh). Hướng chung: xinh đẹp, sexy nhẹ mà vẫn sang (ôm dáng, mỗi bộ một điểm gợi cảm: vai, eo hoặc chân), không hở hang vì Flow chặn prompt gợi cảm và TikTok hạn chế đề xuất. Sản phẩm là đồ mặc/đeo thì vẫn chọn concept (lấy tóc + trang điểm) và ghi câu mô tả bộ đồ có chính sản phẩm vào `outfit`; `outfit` chỉ thay phần quần áo. Thần thái chung (`presence`: ánh mắt, biểu cảm tập trung, dáng, ánh sáng, khung hình khoe trọn bộ đồ) tự thêm vào mọi prompt.

## 2b. Hook mở đầu RÕ SẢN PHẨM & LÔI CUỐN (giây 0–3): Hiểu ngay món gì — Muốn xem tới cuối

> Có **14 kiểu hook** (bất ngờ, nỗi phiền, hành động trước, câu hỏi, thú nhận, săn deal…) trong kho ở mục 2j; mỗi video chọn một kiểu khác các video gần đây.

Người xem quyết định dừng hay lướt trong **2–3 giây đầu**, thường đang tắt tiếng. Một mở đầu hay phải giải quyết đồng thời **3 việc ngay lập tức** (khóa chặt giữa **hình khung đầu**, **câu nói đầu tiên**, và **dòng chữ to `hookText`**):

1. **HIỂU NGAY LÀ SẢN PHẨM GÌ (Instant Product Clarity — 0–1.5 giây):**
   - **BẮT BUỘC gọi rõ tên/loại sản phẩm bằng tiếng Việt đời thường** (lấy từ mục `Tên gọi đời thường` trong `research.md`, vd: *gel tẩy da chết*, *bột mãng cầu*, *đèn dầu pha lê*, *bóng đèn LED đĩa bay*, *hộp đồ nghề*) ngay trong **câu nói đầu tiên** VÀ ngay trên **`hookText`** (cũng như `thumbnail.headline`).
   - **TUYỆT ĐỐI KHÔNG dùng đại từ mơ hồ thay tên sản phẩm ở câu đầu** (`"loại này"`, `"cái này"`, `"chỗ này"`, `"cục này"`, `"món này"`, `"em này"`, `"sản phẩm này"`). Người xem không rảnh đoán bạn đang cầm cái gì!
   - **TUYỆT ĐỐI KHÔNG đưa đoạn "điểm trừ / nhược điểm / lưu ý / chê / ai không nên mua" vào bất kỳ chỗ nào trong kịch bản** (`rules.forbidNegativeCaveats` chặn lỗi cứng). Sản phẩm đã qua cổng lọc chất lượng ở bước `them-link` thì vào video **chỉ khen sản phẩm, nêu điểm hay thật sự và những điều bất ngờ thú vị** khiến người xem muốn sở hữu ngay!
2. **CHẠM ĐÚNG MẠCH ĐỜI THẬT & KÍCH THÍCH TÒ MÒ (Relatable Pull — 0–3 giây):**
   - Đừng mở bằng câu kiểm tra kỹ thuật khô khan (*"Pha nước nguội 5 giây tan sạch?"* — nghe như bài thí nghiệm, chẳng biết bột gì cũng chẳng thấy thèm!).
   - Hãy ghép **`[Tên sản phẩm đời thường]`** + **`[Nỗi đau / cảm giác thèm / tình huống quen thuộc ai cũng từng gặp]`** + **`[Bài test hoặc câu hỏi gây tò mò muốn thấy kết quả ngay]`**.
   - **Độ dài tự nhiên, rõ nghĩa — không cụt lủn:** câu nói đầu **12–18 từ** (tối đa `rules.hook.maxWords = 20`, nói ~3–3.5 giây vừa đủ cả tên sản phẩm lẫn tình huống cuốn hút). Không chào (`"anh em ơi"`, `"xin chào"`, `"hôm nay mình review…"`), không khen sáo rỗng (`"rất tốt"`, `"tiện lợi"`, `"đáng mua"`).
   - **`hookText` ≤ 9 từ** (`*…*` tô vàng cụm quan trọng nhất), **bắt buộc có tên/loại sản phẩm**, đọc riêng 1 mình lúc tắt tiếng là hiểu ngay sản phẩm gì + muốn ở lại xem.
3. **KHUNG HÌNH ĐẦU RÕ SẢN PHẨM + ÁNH MẮT NHÌN THẲNG (Scroll-Stopping Frame 0.0s):**
   - **BẮT BUỘC nhìn thẳng ống kính (direct eye contact) ở 0–2.5 giây đầu** (TUYỆT ĐỐI không cúi mặt nhìn xuống bàn/kệ hay đứng xa im lìm!).
   - Tay nâng cao đưa rõ sản phẩm lên vùng ngang ngực gần ống kính (to rõ, bắt sáng đẹp, chiếm điểm nhìn ngay giây đầu) và bắt đầu thao tác kiểm chứng ngay — không cảnh tĩnh, không há miệng quá to, không trợn mắt hay cười gượng.
4. **QUY TRÌNH TỰ PHẢN BIỆN 3 PHƯƠNG ÁN HOOK TRƯỚC KHI CHỐT (CHỐNG BỆNH "VIẾT NHẠT CHO QUA LINT"):**
   - Tuyệt đối không lấy ngay câu mở đầu đầu tiên vừa nghĩ ra kiểu văn quảng cáo/nhãn hàng!
   - Trước khi điền `script.json`, **tự phác thảo 3 phương án** từ 3 đòn tâm lý tích cực, gây bất ngờ mà người mua TikTok cực thích xem:
     1. **Bất ngờ vượt kỳ vọng khi cầm tận tay (Pleasant Surprise):** *tưởng nhẹ/nhỏ/bình thường, cầm tận tay mới bất ngờ độ chắc chắn, sắc nét hoặc hiệu quả quá đã!*
     2. **Kiểm chứng trực quan cực đã mắt ngay trước ống kính (Live Proof Challenge):** *đổ ra đếm thật, bẻ thật, soi cận thật, test thật trong 5 giây xem đã cỡ nào!*
     3. **Giải quyết cực gọn nỗi phiền hằng ngày (Instant Upgrade):** *ai hay gặp cảnh bất tiện quen thuộc ngoài đời thì nhìn món này là mê liền!*
   - **3 KHÔNG cho Mở đầu, `hookText` & `thumbnail.headline`:**
     - ❌ **KHÔNG bịa nỗi đau giả tạo** (vd: *"Thay vì bày tượng lớn chật kệ, thử bát tụ bảo mini này coi gọn không?"* — ngoài đời không ai than phiền chuyện này, và hỏi *"coi gọn không?"* quá nhạt không có lực kéo!).
     - ❌ **KHÔNG viết `hookText` và `thumbnail.headline` kiểu nhãn hàng Shopee** (vd: `Bát tụ bảo mini *150 thỏi vàng* gọn kệ` hay `*Bát tụ bảo mini* khắc chữ Việt` — đây chỉ là tên hàng khô khan, thiếu hẳn `?` / `!` / sự bất ngờ / kiểm chứng thật!).
     - ❌ **KHÔNG lặp y nguyên tên sản phẩm 2 lần trên ảnh bìa** (`headline` phải là câu Hook gợi tò mò/bất ngờ/kiểm chứng, còn tên sản phẩm gọn nằm ở `thumbnail.name`), và **TUYỆT ĐỐI KHÔNG viết từ chê/lưu ý/điểm trừ**.

**8 công thức Hook RÕ SẢN PHẨM & LÔI CUỐN** (chọn 1, mỗi biến thể của cùng sản phẩm dùng công thức khác nhau — **MỌI công thức đều bắt buộc gọi rõ tên sản phẩm đời thường ngay câu đầu, `hookText` & `thumbnail.headline`, và ĐỀU phải có lực kéo thật**):

| # | Công thức | Cấu trúc dễ nhớ | Câu nói đầu mẫu (rõ sản phẩm + lôi cuốn) | `hookText` (≤ 9 từ, rõ món + có lực móc) |
|---|---|---|---|---|
| 1 | **Tình huống đời thật + Test ngay** | `[Nỗi thèm / việc hằng ngày] + thử [Tên SP] xem [kết quả]?` | "Thèm nước mãng cầu mà lười gọt, pha thử **bột mãng cầu** nước nguội năm giây coi tan không?" | `Pha *bột mãng cầu* nước nguội 5 giây?` |
| 2 | **Nỗi đau cụ thể → Giải pháp trực diện** | `[Nỗi bực ai cũng gặp] + đổi sang [Tên SP] xem hết không?` | "Rút sạc mà nhấc bổng cả ổ, đổi sang **ổ cắm điện** công tắc riêng này xem hết không?" | `*Ổ cắm điện* rút không bị nhấc?` |
| 3 | **Thử kiểm chứng trực tiếp lên tay/thật** | `[Vấn đề thực tế] + thử [Tên SP] coi [bằng chứng bằng mắt]?` | "Khuỷu tay sần mà sợ rát, kỳ thử **gel tẩy da chết** này coi ra cặn thật không?" | `Kỳ *gel tẩy da chết* lên tay thật` |
| 4 | **Bất ngờ cực đã ngay lần đầu dùng** | `Thử [Tên SP] đúng một lần mà bất ngờ luôn [hiệu quả nổi bật]!` | "Kỳ **gel tẩy da chết** này đúng một lần mà bất ngờ luôn, da mịn êm không rát chút nào!" | `*Gel tẩy da chết* êm da bất ngờ!` |
| 5 | **Vượt kỳ vọng khi cầm tận tay** | `Cầm [Tên SP] tận tay mới bất ngờ [chi tiết ăn tiền]!` | "Cầm **bát tụ bảo mini** tận tay mới hết hồn cái độ nặng tay với từng đường nét cực sắc!" | `*Bát tụ bảo mini* cầm tận tay bất ngờ!` |
| 6 | **Kiểm chứng con số ngay trước ống kính** | `[Tên SP] có tận [con số], mở ra test thật xem đã cỡ nào!` | "**Bát tụ bảo mini** xếp tận trăm rưỡi thỏi vàng lấp lánh, đổ ra soi cận mới thấy đã mắt cỡ nào!" | `*Bát tụ bảo* 150 thỏi vàng đẹp cỡ nào?` |
| 7 | **Kết quả nhanh thấy ngay bằng mắt** | `Chỉ [vài giây] với [Tên SP] xem có [kết quả thấy ngay]?` | "Cắm **máy uốn duỗi tóc** đúng ba mươi giây, kẹp thử lọn tóc vểnh coi vào nếp liền không?" | `*Máy uốn duỗi tóc* 30 giây vào nếp?` |
| 8 | **Gọi đúng người đang cần + Điểm ăn tiền** | `Ai hay [vấn đề quen] thì soi ngay [Tên SP] này nhé!` | "Ai hay đau lưng vì cúi gom rác thì xem **chổi hót rác** tự gạt tóc này cực đã!" | `*Chổi hót rác* tự gạt sạch tóc?` |

**So sánh nhanh: Mở đầu khó hiểu / nhạt kiểu quảng cáo (TRÁNH) vs Rõ sản phẩm & Hút người xem (DÙNG)**

| Mở đầu khó hiểu / nhạt (TRÁNH) | Vì sao người xem lướt qua | Mở đầu rõ sản phẩm & hút mắt (DÙNG) |
|---|---|---|
| *"Thay vì bày tượng lớn chật kệ, thử bát tụ bảo mini này coi gọn không?"* / `Bát tụ bảo mini *150 thỏi vàng* gọn kệ` | Bịa nỗi đau giả ("tượng lớn chật kệ"), câu hỏi rỗng ("coi gọn không?"), `hookText` & `headline` khô khan như tên sản phẩm Shopee | *"Cầm **bát tụ bảo mini** tận tay mới hết hồn cái độ nặng tay với đường nét cực sắc!"* / `*Bát tụ bảo mini* cầm tận tay bất ngờ!` |
| *"Điểm trừ là bám lông, nhưng kỳ khuỷu tay thì siêu êm..."* / `Điểm trừ *bám lông*, kỳ da siêu êm` | Đưa điểm trừ/chê vào video (bị cấm tuyệt đối) và không nói rõ tên sản phẩm ngay giây đầu | *"Khuỷu tay sần mà sợ rát, kỳ thử **gel tẩy da chết** này coi êm da bất ngờ cỡ nào!"* / `Kỳ *gel tẩy da chết* lên tay thật!` |
| *"Pha nước nguội năm giây bột có tan sạch không?"* / `Pha nước nguội *5 giây* tan sạch?` | Không nói bột gì (bột giặt? bột năng? collagen?), câu hỏi khô khan thiếu cảm giác muốn uống | *"Thèm nước mãng cầu mà lười gọt, pha thử **bột mãng cầu** nước nguội năm giây coi tan không?"* / `Pha *bột mãng cầu* nước nguội 5 giây?` |
| *"Khoan đặt mua nếu chưa soi kỹ chỗ này."* / `Chỉnh núm xoay bấc khỏi lem dầu` | Dùng đại từ mơ hồ `"chỗ này"`, không nói là đèn dầu pha lê | *"Đốt **đèn dầu pha lê** mà chẳng bao giờ lem dầu ra tay nhờ cái núm chỉnh bấc cực tinh tế này!"* / `*Đèn dầu pha lê* chỉnh bấc siêu gọn!` |
| *"Hôm nay mình review hộp đồ nghề rất tiện lợi."* | Mào đầu chậm, lời chào + khen chung chung `"tiện lợi"` | *"**Hộp đựng đồ nghề** ba khay xếp tầng mở ra cực gọn, cầm nặng tay bất ngờ luôn!"* / `*Hộp đồ nghề* 3 tầng gọn bất ngờ!` |

**Bài tự kiểm tra 2 giây trước khi chốt (BẮT BUỘC):**
1. Che hình, chỉ đọc `hookText` và `thumbnail.headline`: người lạ đọc trong 1 giây có biết NGAY là sản phẩm gì **VÀ** có cảm giác tò mò/cảnh giác muốn dừng tay bấm xem không (hay nghe chỉ như tên sản phẩm Shopee)?
2. Che hình, chỉ đọc câu nói đầu tiên: có gọi rõ tên sản phẩm đời thường chưa? Nỗi đau/nghi ngờ có **THẬT** ngoài đời không? Có bị câu quảng cáo rỗng (*"coi gọn không"*, *"gọn sáng hơn hẳn"*) hay đại từ mơ hồ (`loại này / chỗ này`) không?
3. Kiểm tra `clips[0].hook`: nhân vật có **nhìn thẳng ống kính** và **nâng rõ sản phẩm ngang ngực/gần camera** ngay 0.0s không (không cúi mặt nhìn xuống bàn/kệ)?
4. Nếu bất kỳ mục nào chưa sắc → **viết lại** trước khi chạy `lint.mjs` (sạch 100% cảnh báo hook, `hookText`, `thumbnail.headline`, hình mở đầu).

## 2c. Giữ chân người xem: cấu trúc 100% khen & bất ngờ, đánh thẳng trọng tâm (20–30 giây)

Tuyệt đối không liệt kê dàn trải 4–5 tính năng, và **TUYỆT ĐỐI KHÔNG đưa đoạn "lưu ý / điểm trừ / nhược điểm / chê / ai không nên mua" vào video**. Một video đi theo đúng mạch tích cực, cuốn hút người mua: **Hiểu ngay món gì & bị hút mắt (Hook rõ sản phẩm + mở điều bất ngờ) → Tin bằng mắt (1 Killer Proof test trực quan cực đã) → Thích vì bất ngờ thêm (1 Bonus Wow — khen ưu điểm/trải nghiệm bất ngờ thứ 2) → Tò mò bấm giỏ hàng (Phủ định giá mở & CTA)**.

Khung chuẩn cho video 20 giây (2 clip × 10 giây); video 30 giây mở rộng nhịp kiểm chứng & trải nghiệm bất ngờ ở clip giữa:
| Giây | Nhịp nội dung | Yêu cầu hình & thoại |
|---|---|---|
| 0–3 | **Hook RÕ SẢN PHẨM + BẤT NGỜ** (mục 2b) | Câu đầu 10–18 từ bật ngay khung 0.0s, **gọi rõ tên sản phẩm đời thường** + tình huống quen/điều bất ngờ/bài test hấp dẫn; nhân vật giơ rõ sản phẩm trong bối cảnh dùng thật, gương mặt cởi mở tươi tắn hào hứng; `hookText` (≤ 9 từ, **có tên sản phẩm, không giá**) nảy trên đầu |
| 3–7.5 | **1 Bằng chứng trực quan (Killer Proof)** | Góc **cận cảnh / macro đôi tay** thao tác chứng minh đúng 1 chi tiết ăn tiền nhất trả lời ngay câu hỏi ở Hook (pha nước thấy tan ngay, thoa gel kỳ sạch mịn, vặn đèn bật sáng rực — sản phẩm chiếm ≥ 50% thời lượng thị giác) |
| 7.5–10 | **Kết quả đã mắt + Câu nối tò mò bất ngờ sang Clip 2** | Trung cảnh vui vẻ, mắt sáng mỉm cười hài lòng nhấn kết quả vừa test, tung vế nối tò mò sang điểm hay thứ 2 ("…chưa hết đâu, cái hay bất ngờ nhất còn nằm ngay ở chi tiết này…") để nối mượt sang clip 2 |
| 10–14.5 | **1 Điểm hay bất ngờ (Bonus Wow)** | Cận cảnh chi tiết ăn tiền thứ 2 của sản phẩm khi khen rõ trải nghiệm vượt mong đợi / công dụng bất ngờ (ánh mắt sáng thích thú, mỉm cười tự nhiên — **TUYỆT ĐỐI KHÔNG chê, KHÔNG nêu điểm trừ, KHÔNG nói "lưu ý"**) |
| 14.5–20 | **Phủ định giá mở + CTA Giỏ hàng dứt khoát** (mục 2f) | Trung cảnh tươi tắn thân thiện, ánh mắt sáng nhìn thẳng ống kính đáng tin: **KHÔNG chốt giá cố định / "chưa tới X"** — dùng lối phủ định 3 mốc giảm dần (kẹp trên & dưới giá thật) + *"mỗi tài khoản sẽ thấy một mức giá khác nhau"* rồi chỉ tay gọn xuống góc dưới bên trái mời bấm giỏ hàng xem giá thực tế; nói xong từ cuối thì **khép môi mỉm cười nhẹ thân thiện và gật đầu 1 lần**, không cười khặt khặt thành tiếng |

- **Giữ người xem bằng động tác và nội dung, không bằng cắt cảnh:** mỗi clip là một cú quay liền, nhưng phải có việc để xem (cầm, mở, xoay, thử, đưa sát máy) thay vì đứng yên nói cả clip. Mô tả trong `action` theo từng khoảng giây ("0–2.5 giây…, 2.5–7 giây…"); kiểu máy do `cameraStyle` quyết định (mục 2g).
- **Câu ngắn, nhịp chắc, một ý mỗi câu.** Cắt mọi chữ không mang thông tin. Số viết bằng chữ.
- **Một lời hứa ở giây 0, trả lời bằng mắt ở giây 3–15**: câu hỏi hoặc bài test ở hook phải có kết quả thật ngay trong cảnh quay.
- Cuối video không chào tạm biệt: câu cuối là CTA giỏ hàng, dứt lời là khép môi gọn.

## 2d. Nối hai clip liền mạch (clip 1 → clip 2)

Mỗi clip do một lần tạo riêng, nên chỗ nối dễ lộ: đổi bối cảnh, ánh sáng, trang phục, tư thế. Cách làm:
1. **Một bối cảnh, copy nguyên văn `setting` sang mọi clip** (cùng ánh sáng, cùng đồ vật trên bàn); chỉ đổi góc máy trong `camera`.
2. **Clip 1 kết thúc giữa chừng**: nhân vật đang nói dở hoặc đang làm dở một động tác test sản phẩm ở giây 8–10; **clip 2 mở đầu bằng đúng động tác/câu đó** ("0–2 giây: tiếp tục xoay chiếc ổ cắm đang cầm…"). Câu cuối clip 1 là vế đầu, câu đầu clip 2 là vế sau.
3. **Cùng trang phục (`concept`), kiểu tóc, vị trí sản phẩm** giữa các clip. Không viết "chuyển sang", "cắt cảnh".
4. **Nói gần hết clip**: lời thoại 26–36 từ mỗi clip 10 giây (riêng clip cuối **≥ 28 từ** để không dư khoảng lặng cuối clip).
5. **Với Muse, máy tự làm phần khó nhất**: khung hình cuối của clip trước được đính kèm cho clip sau kèm lệnh "mở đầu bằng đúng khung hình này, diễn tiếp như một cú máy liên tục" (`clips/last-frame-N.jpg`). Vì vậy phải tạo clip theo thứ tự 1, 2, 3 (clip sau cần clip trước); `make.mjs` đã làm đúng thứ tự.
6. Soát `check.jpg` ở khung giữa video (giây ~10): nhân vật, trang phục, bối cảnh, ánh sáng có khớp hai bên chỗ nối không. Lệch thì tạo lại **clip sau** (`flow.mjs render <video> --clip 2 --force` hoặc `make.mjs … --force-clips`), không tạo lại clip trước.

## 2e. Diễn xuất vui vẻ, tươi cười tự nhiên vừa phải — không lố, không cười khặt khặt cuối clip

Người xem TikTok thích reviewer **cởi mở, vui vẻ, tươi cười tự nhiên** như bạn bè chia sẻ đồ hay — tránh cả hai thái cực: mặt quá nghiêm nghị cứng nhắc (khó tạo thiện cảm) lẫn biểu cảm lố hoặc bật cười khặt khặt / khúc khích vô duyên ở 1–2 giây cuối clip khi dứt lời.

Hệ thống kiểm soát cân bằng theo 3 lớp:
- **Lớp 1 (Prompt diễn xuất cân bằng — `scripts/lib/muse-prompt.mjs` & `character.mjs`)**: `NATURAL_ACTING` hướng dẫn nhân vật tươi cười nhẹ tự nhiên, vui vẻ gần gũi, biểu cảm hào hứng vừa phải theo nội dung (ánh mắt tò mò thích thú lúc mở màn test thật, mắt sáng mỉm cười hài lòng bất ngờ khi khoe điểm hay), cấm biểu cảm lố và cấm cười thành tiếng. `CLOSING_BEAT` chốt clip cuối bằng **khép môi mỉm cười nhẹ thân thiện + gật đầu 1 lần**, cấm tuyệt đối cười khặt khặt / khúc khích ở 2 giây cuối.
- **Lớp 2 (Lint chọn lọc — `scripts/lib/lint.mjs`)**: cho phép hoàn toàn các mô tả thân thiện tự nhiên (`mỉm cười nhẹ`, `tươi cười`, `tươi tắn`, `vui vẻ`), chỉ cảnh báo các từ gây biểu cảm lố hoặc cười thành tiếng (`cười khặt khặt`, `cười khúc khích`, `cười toe toét`, `cười phá lên`, `haha`, `hihi`, `làm mặt lố`, `tếu táo`, `lầy lội`), đồng thời yêu cầu clip cuối Muse **≥ 28 từ** (10 giây) để không dư khoảng lặng.
- **Lớp 3 (Hậu kỳ tự cắt đuôi — `muse.trimEndSeconds` trong `affiliate.config.mjs` & `scripts/assemble.mjs`)**: với video Muse chưa bật `trimToSpeech`, nếu có `audio/dialogue.json` từ Whisper và phần dư sau từ cuối > 0,4 giây thì tự cắt gọn tại `lastWord.end + 0,25s` (tối đa cắt 1,5 giây, không cắt lẹm vào lời nói); nếu chưa có `dialogue.json` thì tự cắt gọn `0,45s` cuối clip kèm fade audio mượt `0,08s` (ghi `"trimEndSeconds": 0` trong `script.json` để tắt cho một video riêng nếu cần).

Khi viết kịch bản, tuân thủ:
1. **Dùng biểu cảm vui vẻ vừa phải, chân thật**: *gương mặt tươi tắn thân thiện*, *ánh mắt hào hứng tò mò khi bắt đầu test*, *mỉm cười nhẹ tự nhiên đầy bất ngờ khi khoe điểm ăn tiền*, *mắt sáng hài lòng khi thấy kết quả test cực ưng*, *khép môi mỉm cười nhẹ và gật đầu thân thiện khi chốt*. **Tránh** mô tả gây lố hoặc cười thành tiếng (`cười khặt khặt`, `cười khúc khích`, `cười toe toét`, `cười phá lên`, `làm mặt lố`, `tếu táo`, `lầy lội`, `haha`, `hihi`).
2. **Lời thoại clip cuối Muse phải ≥ 28 từ** (cho clip 10 giây) để lời nói chạy sát cuối clip, không để thừa khoảng lặng sinh tiếng cười thừa.
3. **Câu chốt kết bằng hành động rõ ràng**: "…bấm giỏ hàng góc trái xem giá của mình nhé." Không thêm tiếng đệm cười ("hihi", "hehe", "haha") và không dặn dò phân loại/cỡ lan man.
4. **Sức thuyết phục đến từ trải nghiệm trực quan tích cực**: nói rõ điểm ăn tiền có cảnh tay test cận cảnh + khoe thêm 1 điều hay bất ngờ của sản phẩm, giọng vui vẻ chân thật, ánh mắt sáng nhìn thẳng ống kính (**không đưa điểm trừ hay lưu ý tiêu cực**).

## 2f. Quy tắc nói giá & chống gậy "Vi phạm về giá gây hiểu lầm" (BẮT BUỘC)

TikTok Shop kiểm duyệt tự động cả **hình ảnh (OCR)**, **lời nói (ASR)** lẫn **tiêu đề/caption**: nếu video hiển thị hoặc nói một mức giá cụ thể (vd *"57.000đ"*, *"chỉ 57K"*, *"chưa tới 60 nghìn"*) mà giá niêm yết hiện tại trên shop cao hơn (do hết flash sale, shop đổi giá hoặc tài khoản người mua không có cùng voucher), hệ thống sẽ **cưỡng chế xoá toàn bộ sản phẩm khỏi video và bóp mạnh hiển thị**.

### 4 KHÔNG tuyệt đối (tool & `lint.mjs` chặn tự động)
1. **KHÔNG hiển thị giá lên video:** `affiliate.config.mjs` tắt `videoPrice: false` (thẻ `SOI CẬN CẢNH` và thẻ `Bấm Giỏ Hàng` tuyệt đối không in giá), `hookText` cấm ghi giá, prompt cấm AI vẽ nhãn giá/giá tiền.
2. **KHÔNG hiển thị giá lên ảnh bìa (`thumbnail.jpg`):** `thumbnailPrice: false`, cấm đặt `thumbnail.price`, cấm ghi giá vào `thumbnail.headline` / `badge` / `quote` / `name` / `points`. Ảnh sản phẩm (`refImage` / `cardImage`) phải là ảnh sạch, không dính tem giá từ shop.
3. **KHÔNG ghi giá vào `title`, `caption`, `hashtags`** (không viết *"chỉ 57K"*, *"hũ bột 43K"*, *"#deal57k"*).
4. **KHÔNG nói giá cố định và KHÔNG hứa trần/sàn giá trong lời thoại:**
   - ❌ Cấm: *"chỉ 57 nghìn"*, *"giá 57K"*, *"57.000đ"*, *"sáu mươi sáu nghìn cho máy..."*, *"mấy chục nghìn thôi"*.
   - ❌ Cấm luôn câu hứa trần/sàn: *"chưa tới sáu mươi nghìn"*, *"dưới một trăm ca"*, *"không tới 100K"*, *"chỉ từ 50K"* (vì nếu shop tăng giá vượt mốc đó vẫn bị đánh gậy!).

### Cách nói giá CHUẨN, HAY & HỢP LÝ NHẤT trong lời thoại

Thay vì chốt một con số, dùng lối **Phủ định 3 mốc giảm dần (kẹp trên & dưới giá thật) → Giải thích mỗi tài khoản một mức giá khác nhau → Mời bấm giỏ hàng xem giá thực tế**:

- **Công thức chọn 3 mốc phủ định giảm dần** (viết **bằng chữ**, KHÔNG dùng số + K/đ, KHÔNG trùng giá bán thật, mốc cao nhất ≤ giá gốc):
  - Chọn **1 mốc cao** (tạo neo giá trị, ≤ giá gốc) + **1 mốc tròn ngay trên giá thật** + **1 mốc tròn ngay dưới giá thật** → đọc theo thứ tự **giảm dần liên tục** cho mượt tai, vừa đúng sự thật 100%, vừa phủ định cả trên lẫn dưới nên **không hề hứa giá thấp hơn mốc nào**, lại kích thích tò mò cực mạnh để người xem bấm ngay vào giỏ hàng kiểm tra!
  - Ví dụ thực tế:
    | Giá tham khảo trên trang | 3 mốc phủ định gợi ý (giảm dần) | Vì sao hợp lý |
    |---|---|---|
    | **~57K** (57.000đ) | **100 → 60 → 50** (*"một trăm nghìn → sáu mươi nghìn → năm mươi nghìn"*) | 57 ≠ 100, 60, 50; nhịp giảm dần trơn miệng, phủ định cả mốc trên (60) lẫn dưới (50) |
    | **~35,5K** (35.504đ) | **60 → 40 → 30** (*"sáu mươi → bốn mươi → ba mươi nghìn"*) | Kẹp gọn 35,5 ở giữa, mốc cao hợp lý không nói quá |
    | **~43K** (43.000đ) | **80 → 50 → 40** (hoặc **100 → 50 → 40**) | Rõ ràng, tự nhiên |
    | **~60K** (đúng chẵn) | **100 → 70 → 50** | Né đúng số 60 để không nói sai sự thật |
    | **~92K** (gốc 279K) | **150 → 100 → 90** (hoặc **200 → 100 → 80**) | Dưới giá gốc, không sát giá bán |
    | **~149K** (gốc 300K) | **250 → 160 → 140** (hoặc **300 → 180 → 120**) | Né 150 vì quá sát 149 |
- **Bắt buộc nối ngay câu giải thích giá theo tài khoản + CTA giỏ hàng** (`lint.mjs` kiểm tra bắt buộc khi lời thoại có mốc phủ định).
- **6 mẫu thoại tự nhiên để xoay vòng** (đổi giữa các video liên tiếp cho khỏi lặp khuôn, giữ đúng mật độ chữ):
  1. **Gọn chuẩn (hợp video 20s Muse — ~24 từ, ví dụ SP ~57K):** *"Mà giá không phải một trăm, không phải sáu mươi, cũng không phải năm mươi nghìn đâu. Mỗi tài khoản thấy một mức giá khác nhau, bấm giỏ hàng góc trái xem giá của mình nhé."*
  2. **Kiểu đoán giá gây tò mò (~25 từ):** *"Đừng đoán một trăm nghìn, cũng chẳng phải sáu mươi hay năm mươi nghìn đâu nha. Tùy từng tài khoản mà trợ giá sẽ khác nhau, bấm giỏ hàng góc trái kiểm tra giá thực tế của bạn liền đi."*
  3. **Nhịp thân thiện tự nhiên (~24 từ):** *"Em này không phải một trăm nghìn, không phải sáu mươi nghìn, mà cũng chẳng phải năm mươi nghìn đâu. Mỗi nick hiện một mức ưu đãi riêng, bạn bấm giỏ hàng góc trái xem thử nhé."*
  4. **Ngắn sắc cho clip nhiều thông tin (~22 từ):** *"Không phải một trăm, không phải sáu mươi, cũng chẳng phải năm mươi nghìn đâu. Giá tùy ưu đãi từng tài khoản, bấm giỏ hàng góc trái xem của mình nha."*
  5. **Không nhắc số tiền (đổi gió giữa các video liên tiếp, 100% an toàn):** *"Giá thì tùy voucher và trợ giá nên mỗi tài khoản sẽ thấy một mức khác nhau, bạn bấm vào giỏ hàng góc trái màn hình xem đúng mức giá của mình nhé."*
  6. **Nhịp livestream cho `chot_don` (tách 2 clip):**
     - Clip 2: *"Giá hôm nay không phải một trăm nghìn đâu, không phải sáu mươi nghìn, mà cũng chẳng phải năm mươi nghìn luôn nha — vì mỗi tài khoản TikTok sẽ hiện một mức trợ giá hoàn toàn khác nhau, không ai giống ai hết."*
     - Clip 3: *"Nên khỏi đoán giá chi cho mệt, muốn biết tài khoản mình đang được mức ưu đãi bao nhiêu thì bấm ngay vào giỏ hàng góc trái màn hình kiểm tra liền nha!"*

> **Mẹo kiểm soát nhịp:** Trong video 20 giây (2 clip × 10 giây), để Clip 1 đánh trọn **Hook + Killer Proof** (không nói giá), sang Clip 2 nói **1 điểm hay bất ngờ (Bonus Wow)** (10–14 từ) + **1 mẫu phủ định giá + CTA ở trên** (22–25 từ) → tổng Clip 2 đạt ~34–38 từ, vừa đẹp chuẩn Muse (`28–39 từ/clip 10s`), không dư khoảng lặng cuối clip!

## 2g. Quay như người thật bằng điện thoại, đa dạng khung cảnh & review rõ ràng (BẮT BUỘC)

Video phải giống **người thật tự quay bằng điện thoại** rồi đăng TikTok, không giống quảng cáo dựng phim. Lý do: video quá bóng bẩy (xoá phông, đổi góc dày, ánh sáng studio, giọng đọc đều đều) là thứ người xem nhận ra là AI và lướt qua. Quy tắc:
- Mỗi clip là **MỘT cú quay liền** (không cắt dày, không đổi cỡ cảnh mỗi 2–3 giây). Cử động máy là cử động tay người cầm, rung nhẹ.
- Ánh sáng thật của căn phòng (đèn nhà, cửa sổ), nền thật, hơi bừa nhẹ cũng được. Không "ánh sáng điện ảnh", không "4K", không "máy quay chuyên nghiệp", không xoá phông giả (lint cảnh báo các từ này; riêng style `tvc` và `cinematic` được miễn).
- Chọn **kiểu quay** (`cameraStyle` trong script.json) và xoay vòng giữa các video:

| id | kiểu quay | hợp presenter |
|---|---|---|
| `selfie_cam_tay` | Người nói cầm điện thoại camera trước ngang tầm mặt, tay hơi rung tự nhiên, khung hình lệch nhẹ; thỉnh thoảng đưa sản phẩm sát ống kính, bị mất nét một nhịp rồi nét lại. | character, guest |
| `dien_thoai_dung_ban` | Điện thoại dựng trên bàn hoặc kệ, góc hơi thấp, máy đứng yên; người ngồi nói và thao tác với sản phẩm trước máy. | character, guest |
| `nguoi_khac_quay` | Có người khác cầm điện thoại quay, máy đi theo hơi trễ so với người nói, có lúc lia xuống đôi tay rồi lia lên mặt. | character, guest, faceless |
| `pov_tay` | Góc nhìn mắt người dùng nhìn xuống đôi tay đang làm, máy rung rất nhẹ theo nhịp thở, không thấy mặt. | hands |
| `tu_tren_xuong` | Điện thoại chĩa thẳng xuống mặt bàn, đôi tay vào ra khung hình, sản phẩm nằm giữa khung. | hands, product |
| `guong` | Quay qua gương phòng tắm hoặc phòng ngủ, điện thoại che một phần mặt nên không thấy rõ khuôn mặt. | faceless, guest |
| `vlog_di_bo` | Vừa đi vừa nói ngoài đường, chợ hoặc hành lang, tay cầm điện thoại camera trước, khung hình lắc nhẹ theo bước chân. | character, guest |

(Bỏ trống `cameraStyle` thì máy lấy kiểu mặc định theo người xuất hiện. `new-video.mjs` tự gợi ý kiểu lâu chưa dùng; `node scripts/lint.mjs --recent` cho thấy các video gần đây.)

### 1. Đa dạng khung cảnh (`setting`) — nhà thật, đời thường, xoay vòng trong nhà và ngoài trời
Không đặt 2 video liên tiếp cùng kiểu phòng khách / bàn làm việc. Chọn bối cảnh **đúng công năng sản phẩm** và xoay đều 4 nhóm không gian:
- **Trong nhà đúng công năng:** bếp & bồn rửa sạch sáng (đồ bếp, lọc nước, tẩy rửa), phòng tắm gương lavabo (chăm sóc cá nhân), bàn làm việc có nắng cửa sổ (công nghệ/phụ kiện), bàn trang điểm đèn ấm (mỹ phẩm), lối vào cửa nhà / hành lang (cảnh đi từ phía sau lại), kệ trang trí / phòng khách có nắng xiên.
- **Ngoài trời / Trên đường / Di chuyển:** vỉa hè con phố cây xanh buổi sáng/chiều nắng đẹp (đồ mặc, phụ kiện, công nghệ mang theo, đồ uống), cạnh xe máy / xe đạp / ô tô đỗ ngoài sân hoặc ven đường thoáng (phụ kiện xe, móc treo, găng tay, thơm xe), quán cà phê sân vườn ngoài trời.
- **Ban công / Sân vườn / Thiên nhiên:** ban công nhiều cây xanh đầy nắng gió, sân thượng/hiên nhà chiều nắng vàng, công viên / sân vườn mát mẻ, bờ hồ xanh mát (dã ngoại, câu cá, thể thao).
- *(Lưu ý nối clip: các clip trong **CÙNG 1 video** vẫn giữ chung 1 bối cảnh gốc copy nguyên văn `setting`, chỉ đổi góc máy & cự ly để nối mượt không nhảy cảnh; giữa **video này với video khác** phải đổi hẳn không gian!)*

Bối cảnh ưu tiên **nhà người Việt thật**: phòng trọ / căn hộ nhỏ, bàn ăn còn hộp giấy tháo dở, sofa buổi tối, trước cửa nhà hoặc hẻm nhỏ buổi sáng. Tránh "căn phòng bài trí hoàn hảo như tạp chí".

### 3. Review RÕ RÀNG & Giữ chân xuyên suốt (Clear Review + Open Loop)
- **Nói rõ ràng từng ý, 1 câu = 1 thông tin dễ hiểu ngay lần nghe đầu:** nêu thẳng sản phẩm giải quyết chuyện gì, cảm giác cầm/dùng thật ra sao, ai nên mua — bỏ hẳn câu dài lê thê hay thuật ngữ quảng cáo sáo rỗng.
- **Tạo "Vòng tò mò bất ngờ" (Positive Open Loop) ở cuối Clip 1 (giây 8–10):** vừa khoe xong kết quả test ăn tiền, tung ngay vế nối lơ lửng sang một điều hay bất ngờ hơn ở Clip 2 (vd: *"…chưa hết đâu, cái hay bất ngờ nhất còn nằm ngay ở chi tiết này…"* / *"…tưởng vậy là đủ mê rồi, coi tiếp pha test này mới bất ngờ thật sự…"* / *"…đã vậy còn một điểm cực thích nữa mà ít ai để ý…"*) để người xem dính mắt xem hết Clip 2 (**TUYỆT ĐỐI KHÔNG** dẫn sang điểm trừ hay lưu ý tiêu cực)!
- **Nhịp hình ảnh:** trong 1 video 20s có đủ ba lúc: (1) mở bằng động tác hoặc câu hook ngay khung đầu → (2) tay thao tác thật, nhìn rõ chi tiết sản phẩm, chiếm phần lớn thời lượng → (3) chốt bằng ánh mắt nhìn máy và câu giỏ hàng. Không cần đổi cỡ cảnh liên tục.

## 2h. Tiêu đề (`title`), Mô tả (`caption`) & Lời thoại — Nói TRỰC TIẾP vào sản phẩm, KHÔNG lan man (BẮT BUỘC)

Trên TikTok, **`caption` là dòng chữ đầu tiên người xem đọc ngay dưới video**, còn **`title`** là tên video trên lịch/YouTube. Viết lan man kiểu tường thuật mình đi test hay dặn dò mua hàng sẽ làm giảm mạnh tỷ lệ giữ chân và tỷ lệ bấm giỏ hàng.

### 3 nguyên tắc cứng (`rules.copywriting`, `lint.mjs` chặn lỗi cứng)
1. **Nói thẳng vào SẢN PHẨM + ĐIỂM HAY / ĐIỀU BẤT NGỜ NHẤT:** người đọc lướt 1 giây thấy ngay món đồ đó hay và đẹp ở điểm nào.
2. **TUYỆT ĐỐI CẤM kể hành động quay/test ở đầu `title` & `caption`:** cấm mở bằng `"Test…"`, `"Test lột dán…"`, `"Rót test…"`, `"Bóc thử…"`, `"Xịt thử…"`, `"Pha thử…"`, `"Nhấc thử…"`, `"Review…"`, `"Soi kỹ…"`, `"Mở hộp…"`.
3. **TUYỆT ĐỐI CẤM dặn dò mua hàng / phân loại lan man** ở cả `title`, `caption`, `hookText`, `thumbnail.*` và `dialogue`: cấm `"nhớ chọn đủ…"`, `"nhớ coi kỹ phân loại…"`, `"coi chừng…"`, `"chọn đúng cỡ…"`, `"chọn đúng kích thước…"`, `"trước khi mua…"`.

### Độ dài chuẩn
- **`title`:** **6–13 từ, tối đa 65 ký tự** (cứng `≤ 75 ký tự`). Đúng 1 câu gọn sắc.
- **`caption`:** **ĐÚNG 1 câu ngắn 8–16 từ, tối đa 80 ký tự** (cứng `≤ 100 ký tự`). Không lặp lại tên SEO dài của shop vì `publish.mjs` tự gắn dòng `🛍️ Sản phẩm:` ngay phía dưới.
- **`clips[].dialogue`:** nói thẳng vào sản phẩm từ giây 0.0s, mỗi câu = 1 điểm hay hoặc 1 điều bất ngờ cụ thể, không kể lể vòng vo, không dặn dò chọn cỡ/phân loại.

### So sánh thực tế: Lan man, tệ (CẤM) vs Nói thẳng vào sản phẩm (CHUẨN)

| Viết tệ / lan man (CẤM) | Lỗi mắc phải | Viết thẳng vào sản phẩm (CHUẨN) |
|---|---|---|
| `"Test lột dán trực tiếp tem chữ Tài Lộc lên vỏ dưa hấu, nhớ chọn đủ cả tờ Tài và Lộc đúng cỡ quả nhé."` | Quá dài (22 từ), mở bằng `"Test…"`, nhồi 2 vế, dặn dò `"nhớ chọn đủ… đúng cỡ…"` lan man | **`title`:** `"Tem dán chữ Tài Lộc kim tuyến lên dưa hấu cực sang!"`<br>**`caption`:** `"Tem chữ Tài Lộc phủ kim tuyến sẵn keo, dán lên dưa hấu sáng bừng mâm ngũ quả!"` |
| `"Bóc thử tem dán trái cây chữ Tài Lộc phủ kim tuyến lên dưa hấu"` | Kể hành động `"Bóc thử…"`, không nói điểm hay/bất ngờ | `"Tem chữ Tài Lộc kim tuyến sẵn keo dán dưa hấu cực đẹp"` |
| `"Rót test nước lau sàn Hương Nhà 6KG có loãng không?"` | Mở bằng `"Rót test…"`, hỏi kiểu nghi ngờ thay vì khen điểm hay | `"Can nước lau sàn 6KG đậm đặc, lau sạch bóng thoáng chân!"` |
| `"Mua micro không dây UHF sạc pin nhớ soi kỹ hai phân loại"` | Dặn dò mua hàng `"nhớ soi kỹ phân loại"`, không nói điểm ăn tiền của micro | `"Micro không dây UHF bắt giọng trong rõ, sạc pin dùng cực tiện!"` |
| `"Nhấc thử từng cánh bộ bát đĩa hoa mai gốm sứ Bát Tràng xem có dễ rửa không"` | Quá dài (17 từ), mở bằng `"Nhấc thử…"` lan man | `"Bộ bát đĩa hoa mai 5 cánh tháo rời siêu gọn, bày mâm cực sang!"` |

## 2i. Lời thoại như người nói chuyện, giọng miền Nam (BẮT BUỘC)

Lời thoại phải đọc lên như **văn nói**, không phải văn quảng cáo.
- Dùng từ đệm tự nhiên: *nè, nha, á, luôn, thiệt, hen, đó*. Câu dài ngắn xen kẽ (một câu 3–4 từ rồi một câu 12–15 từ). Thỉnh thoảng một câu lửng hoặc tự sửa ("cái này nhỏ xíu à… mà thiệt ra không nhỏ đâu").
- Gọi người xem tự nhiên: "bà con", "mọi người", "cả nhà" (Bé Heo), "anh em" (Vũ Kay). Xưng "tui / mình / em" cho hợp nhân vật.
- **Viết đúng chính tả chuẩn** trong `dialogue` (không, vậy, rồi), KHÔNG viết phiên âm (hông, dzậy, ròi). Lý do: bước soát lời (`dialogue.mjs`, Whisper) so lời nói với kịch bản theo chữ chuẩn, viết phiên âm sẽ bị báo "nói khác kịch bản". Chất giọng miền Nam do prompt giọng quyết định (`dialect: 'nam'` của nhân vật, `guest.dialect`).
- Thang giá phủ định vẫn dùng đúng chữ **"không phải X, không phải Y, cũng không phải Z"** (`price-ladder.mjs` nhận dạng chữ `không`, đổi thành "hổng phải" thì lint không còn bắt được).
- Không dùng từ văn viết / quảng cáo: *trải nghiệm, sở hữu, vượt trội, hoàn hảo, tinh tế, đẳng cấp, sang trọng…* (`rules.writtenStyleWords`, lint cảnh báo). Thay bằng điều mình thấy khi dùng thật.
- **Mỗi nhân vật có cách nói riêng** (`character.deliveryProfiles`, chọn bằng `voice` trong script.json): `thu_thi` (nói nhỏ, kể riêng), `hao_hung` (sôi nổi), `ke_chuyen` (thong thả có ngập ngừng), `livestream` (nhanh, chốt đơn, chỉ hợp video săn deal). Mỗi video một cách, khác video liền trước.
- Vẫn cấm: điểm trừ / lưu ý / "ai không nên mua", giá cố định, link, câu cười thành tiếng cuối clip.

Ví dụ đoạn mở + giữa (không có số giá):
> Ủa, sao cái hộp này nhỏ xíu vầy mà để được cả ba khay luôn á? Mở ra nè… nghe cái bản lề kêu "cạch" chắc chưa. Tui gõ thử vô nhựa luôn, dày thiệt chứ không có mỏng dính đâu nha.

## 2j. Kho hook, kết bài, cách review & ai xuất hiện (xoay vòng, không lặp)

`new-video.mjs` tự gợi ý bộ **lâu chưa dùng** (`node scripts/lint.mjs --recent` in cùng thông tin) và ghi vào script.json: `presenter`, `reviewFormat`, `cameraStyle`, `hookFormula`, `ctaFormula`, `voice`. Danh mục gốc ở `scripts/lib/creative-catalog.mjs` (bảng dưới được tạo từ file đó). Hook và kết bài trong bảng là **ví dụ giọng điệu**: viết lại bằng sản phẩm của mình, đừng chép nguyên.

**Ai xuất hiện** (`presenter`; tỉ lệ mục tiêu `variety.presenterMix`: nhân vật 50%, guest 15%, tay 20%, không lộ mặt 10%, chỉ sản phẩm 5%; cùng một người 3 video liền là lỗi):

| id | người | thấy gì |
|---|---|---|
| `character` | Nhân vật của kênh | Nhân vật của kênh (characters/<id>) nói trực tiếp trong clip, khớp môi. |
| `guest` | Người dùng một lần | Một người thường dùng một lần, tả bằng chữ trong script.json `guest`, nói trực tiếp trong clip, khớp môi. |
| `faceless` | Người không lộ mặt | Người chỉ thấy từ cổ trở xuống, từ phía sau hoặc qua gương che mặt bằng điện thoại; không ai nói trong clip, lời được lồng sau. |
| `hands` | Chỉ thấy đôi tay | Chỉ thấy đôi tay (góc nhìn ngôi thứ nhất), không thấy mặt; không ai nói trong clip, lời được lồng sau. |
| `product` | Chỉ sản phẩm trong nhà thật | Sản phẩm đặt trong nhà thật, tay có thể thoáng qua, không phải cảnh quảng cáo studio; không ai nói, lời được lồng sau. |

- `guest`: ghi `guest` {gender, age, look, outfit, dialect, voice} trong script.json; người thường, mặt khác nhau giữa các video, không giống người nổi tiếng. Mặc định giọng miền Nam.
- `hands` / `faceless` / `product`: không ai nói trong clip, **lồng giọng SaydiVoice** (nhóm giọng ở `voice.config.mjs` `voicePools`, máy chọn giọng lâu chưa dùng), chạy trên Flow. Muse chưa bật cho các kiểu này (`muse.museFacelessOk`).

**Cách review** (`reviewFormat`):

| id | cách review | mạch nội dung | hợp presenter |
|---|---|---|---|
| `test_nhanh` | Thử nhanh | Nói tên sản phẩm, thử ngay một công dụng, phản ứng thật, rồi giỏ hàng. | character, guest, faceless, hands, product |
| `mo_hop` | Mở hộp | Mở hộp, lấy từng món ra, nhận xét lần đầu cầm. | hands, character, guest |
| `cu_vs_moi` | Đồ cũ và đồ mới | Đồ cũ phiền chỗ nào, đổi sang món này khác ra sao (quay hai thứ cạnh nhau). | hands, character |
| `mot_ngay_dung` | Một ngày dùng | Lồng sản phẩm vào thói quen thật (sáng dậy, nấu cơm, đi làm, tối về). | character, guest, faceless |
| `san_deal` | Săn deal (săn deal) | Năng lượng săn deal: hook giá hời, khoe nhanh hai điểm hay, thang giá phủ định, chốt. | character, guest |
| `ba_ly_do` | Ba lý do | "Ba lý do tui giữ món này", mỗi lý do một cảnh. | character, guest, faceless, hands, product |
| `ke_chuyen` | Kể chuyện | Một chuyện nhỏ thật (mua tặng mẹ, bạn cùng phòng mượn hoài) rồi tới sản phẩm. | character, guest |
| `phan_ung` | Phản ứng trước | Mở bằng phản ứng mặt và giọng trước kết quả, rồi tua lại cách làm. | character, guest |
| `asmr` | ASMR | Ít lời, âm thanh thao tác (bóc, rót, bấm, xịt) là chính, lời ngắn ở cuối video. | hands, product |
| `hoi_dap` | Tự hỏi tự đáp | Tự đặt câu hỏi hay gặp về sản phẩm rồi thử để trả lời (không giả làm bình luận của người khác). | character, guest, faceless, hands, product |

**Hook** (`hookFormula`; câu mở đầu vẫn phải gọi rõ tên sản phẩm trong 3 giây đầu, 10–18 từ, mục 2b):

| id | nhóm | ví dụ |
|---|---|---|
| `deal_gia_nay` | Săn deal | Giá này mà không mua thì mua giá nào các bạn ơi, [SP] đây nè! |
| `deal_ne_nhat` | Săn deal | Nể nhất ai gặp giá này mà bỏ qua, [SP] nha mọi người. |
| `deal_ba_con` | Săn deal | Bà con ơi giá hời tới rồi! [SP] mà giá vầy là hết nói. |
| `deal_ay_cha` | Săn deal | Ấy chà chà, deal hời tới rồi nè! [SP] luôn nha. |
| `deal_dung_luot` | Săn deal | Khoan lướt đã, [SP] đang có giá dễ thương lắm nè. |
| `bat_ngo` | Bất ngờ | Ủa sao [SP] nhỏ xíu vầy mà [điểm hay] được vậy trời? |
| `noi_dau` | Nỗi phiền | Ai nhà có [vấn đề] thì nhìn [SP] này nè. |
| `thu_lien` | Hành động trước | Đổ thử [SP] vô nè, coi nó [kết quả]. |
| `cau_hoi` | Câu hỏi | [SP] có [khả năng] thiệt không? Thử liền cho coi. |
| `thu_nhan` | Kể / thú nhận | Mua [SP] định tặng mẹ mà giờ tui xài luôn rồi. |
| `phan_ung` | Phản ứng | Trời đất ơi… [SP] mà [kết quả] luôn hả? |
| `so_sanh` | Cũ và mới | [Đồ cũ] với [SP] nè, nhìn khác liền. |
| `bo_tui` | Mẹo | Mẹo nhỏ với [SP] mà nhiều người chưa biết nè. |
| `asmr_mo` | ASMR | …nghe đã tai chưa, [SP] đó. |

**Kết bài** (`ctaFormula`; vẫn đúng một lần nhắc giỏ hàng):

| id | ví dụ |
|---|---|
| `chot_keo_mat` (săn deal) | Chốt ngay kẻo mất deal hời này nhé, giỏ hàng góc trái đó. |
| `dung_trach_em` (săn deal) | Giá này mà không mua thì lần sau đừng có trách em nhé, bấm giỏ hàng liền đi. |
| `ung_thi_bam` | Ưng thì bấm giỏ hàng góc trái coi giá của mình liền nha. |
| `de_san` | Tui để sẵn ở giỏ hàng góc trái rồi đó, vô coi giá của bạn nha. |
| `moi_tk_mot_gia` | Mỗi tài khoản một giá á, bấm giỏ hàng góc trái coi của bạn bao nhiêu nha. |
| `ru_ban` | Tag đứa bạn hay than [vấn đề] vô đây, rồi bấm giỏ hàng góc trái nha. |
| `nhe_nhang` | Ai cần thì giỏ hàng góc trái nha, tui dùng thấy ưng thiệt. |
| `asmr_cuoi` | Giỏ hàng góc trái nha. |

### Hook & kết bài "săn deal" (an toàn với TikTok Shop)
Các câu như *"Giá này mà không mua thì mua giá nào các bạn ơi"*, *"Bà con ơi giá hời tới rồi"*, *"Chốt ngay kẻo mất deal hời này nhé"* được phép **chỉ khi**:
1. Không có con số giá, không "chỉ X", không "chưa tới / dưới X" (mục 2f).
2. Lời thoại có câu **"mỗi tài khoản sẽ thấy một mức giá khác nhau, bấm giỏ hàng xem giá thực tế của mình"** (lint báo lỗi nếu thiếu), đặt trước câu chốt giỏ hàng.
3. Chữ "giá hời / deal hời / giá rẻ / giá sốc" chỉ được **nói**, không đặt vào `title`, `caption`, `hookText` hay chữ trên ảnh bìa (`rules.displayPriceHypeWords`).
4. Tối đa `variety.dealHookMax` (3) trên `variety.dealHookWindow` (10) video gần nhất dùng hook / kết bài / cách review săn deal; vượt thì lint chặn để kênh không thành kênh rao giá.

## 3. Cấu trúc thời gian

- Style `chot_don` có cấu trúc riêng: 3 clip 10 giây (mục 8).
- **15s = 1 clip**: Hook 0–2s → vấn đề 2–6s → sản phẩm giải quyết 6–12s → CTA 12–15s.
- **30s = 2 clip**: clip 1 là hook + vấn đề + bắt đầu giải pháp; clip 2 nối tiếp liền mạch (cùng trang phục, kiểu tóc, bối cảnh, ánh sáng) là giải pháp + kết quả + CTA. Hook chỉ ở clip 1, CTA ở clip cuối.
- **Video thường** (mọi style trừ motion): nhân vật tự nói bằng **giọng của Google Flow** ngay trong clip (khớp môi), viết vào `clips[].dialogue`, để `voiceover.enabled: null`. Mỗi clip 15s khoảng **30–48 từ** (Flow nói chậm hơn giọng đọc AI), câu ngắn, tự nhiên, dễ phát âm, viết số bằng chữ. Không tốn ký tự SaydiVoice.
- **Motion**: lời hype SaydiVoice ở `voiceover.segments`, khoảng 3,9–4,6 từ/giây (**15s ≈ 50–65 từ**, **30s ≈ 100–130 từ**); giọng đọc tự tăng tốc tới `maxSpeed`, quá nữa thì phải viết ngắn lại.
- **CTA chỉ hướng tới giỏ hàng** ("bấm vào giỏ hàng để mua ngay", "giỏ hàng ở góc trái màn hình"). Cấm mọi lời dẫn ra ngoài TikTok: link bio, mô tả, Zalo, Facebook, inbox, số điện thoại, Shopee, website… (`forbidOffPlatform` trong rules.config.mjs, lint chặn).

## 4. script.json

```jsonc
{
  "product": "hop-do-nghe-kapusi",          // slug trong products.json
  "character": "vukay",                     // thư mục trong characters/
  "style": "cinematic",
  "duration": 15,                           // 15 | 30
  "theme": "affiliate",
  "title": "Hộp đồ nghề Kapusi 3 khay mở ra gọn bất ngờ!",   // 6–13 từ, ≤65 ký tự (cứng ≤75), nói thẳng vào sản phẩm (CẤM 'Test…/Bóc thử…', CẤM 'nhớ chọn…', KHÔNG giá)
  "presenter": "character",                 // character | guest | faceless | hands | product (mục 2j); bỏ trống = character
  "reviewFormat": "test_nhanh",             // mục 2j
  "cameraStyle": "selfie_cam_tay",          // mục 2g
  "voice": "ke_chuyen",                     // cách nói của nhân vật (character.deliveryProfiles); hands/faceless/product: bỏ trống, giọng lồng ở voiceover.voice
  "hookFormula": "bat_ngo",                 // id trong kho hook (mục 2j) hoặc ghi công thức của bạn
  "ctaFormula": "moi_tk_mot_gia",           // id trong kho kết bài
  "hookText": "*Hộp đồ nghề* 3 tầng gọn bất ngờ!",     // dòng chữ to hiện ~3 giây đầu: ≤ 9 từ, *…* tô vàng, nói thẳng sản phẩm + điểm hay/bất ngờ, KHÔNG ghi giá (mục 2b, 2f, 2h)
  "concept": "tre-vai-thanh-lich",          // khoá trong character.concepts: trang phục + kiểu tóc + trang điểm
  "outfit": "",                             // để trống = đồ của concept; ghi câu mô tả khi nhân vật mặc chính sản phẩm
  "productVisual": "Hộp đựng đồ nghề Kapusi Japan màu cam phối đen, 3 khay phân tầng",
  "clips": [
    {
      "hook": "Cận cảnh đôi tay nhân vật mở rộng ba khay hộp đồ nghề sát ống kính, ánh mắt hào hứng nhìn thẳng máy…",   // chỉ clip 1
      "scene": "Góc bàn làm việc gọn gàng với hộp đồ nghề xếp tầng ngăn nắp — …",
      "action": "0–2.5 giây: nhìn thẳng ống kính nâng hộp đồ nghề lên ngang ngực; 2.5–7 giây: mở rộng ba khay xếp tầng sắc nét, tay gõ nhẹ khoe độ chắc bản lề; 7–10 giây: mắt sáng mỉm cười nhẹ gật đầu.",
      "setting": "Phòng khách nhỏ ấm cúng, nắng vàng buổi chiều qua cửa sổ (warm golden hour glow)…",
      "camera": "Cầm điện thoại bằng một tay, hơi rung nhẹ, từ đôi tay mở khay hộp đưa lên mặt nhìn thẳng ống kính, một cú quay liền.",
      "dialogue": "Hộp đồ nghề ba khay xếp tầng mở ra gọn bất ngờ, nhựa dày bấm cực chắc tay… Bấm vào giỏ hàng góc trái xem giá của mình nhé."    // video thường: nhân vật nói bằng giọng Flow/Muse
    }
  ],
  "voiceover": {                            // chỉ style motion (lồng SaydiVoice)
    "enabled": null,                        // null = theo voice.config.mjs (motion → bật)
    "voice": null,                          // null = giọng nhân vật / byStyle
    "segments": ["Mọi người ơi, nhìn cái hộp này đi!", "[cười]", "…", "Bấm giỏ hàng liền đi!"]
  },
  "claims": [{"text": "3 khay phân tầng", "source": "mô tả sản phẩm"}],
  "caption": "Hộp đồ nghề 3 tầng nhựa dày mở rộng cực gọn, tìm món nào thấy ngay!",   // ĐÚNG 1 câu ngắn ≤ 80 ký tự (cứng ≤ 100), nói thẳng vào sản phẩm (CẤM 'Test…/Review…', CẤM 'nhớ chọn…', KHÔNG giá, KHÔNG link)
  "hashtags": ["#donghe", "#reviewdogiadung", "#tiktokshop"],   // 4–6 tag (KHÔNG chứa giá kiểu #deal57k): sản phẩm, công dụng/người dùng, nhóm hàng; không #fyp/#xuhuong; khác bộ của video trước. Bài đăng = hashtag thương hiệu kênh (channels.config.mjs) + bộ này, không lặp lại hashtag thương hiệu
  "thumbnail": {                            // ảnh bìa thumbnail.jpg: KHÔNG hiển thị giá (thumbnailPrice: false, cấm đặt thumbnail.price hay ghi giá trong headline/badge/points/name)
    "headline": null,                       // chỉ mẫu cũ (layout chọn tay) mới vẽ tiêu đề; mẫu gọn bỏ qua. *…* tô màu nhấn
    "at": 2.5,                              // giây lấy khung hình (mặt + sản phẩm rõ, không nhắm mắt); bỏ trống = tự chọn
    "name": null,                           // tên sản phẩm cạnh ảnh sản phẩm; bỏ trống = shortName
    "layout": null,                         // bỏ trống = tự xoay vòng gon / gon-dai, khác video liền trước (xem dưới)
    "palette": null                         // vang-hong | mint | cam | lilac | do-trang; bỏ trống = khác 3 video gần nhất
  },
  "music": null                             // null = theo style; hoặc funny|upbeat|chill|epic|sad|mystery; "none" = tắt
}
```

Mẫu ảnh bìa (`thumbnail.layout`): ảnh bìa gọn gồm khung hình của clip (không phụ đề, **không tiêu đề**), ở nửa dưới là ảnh sản phẩm (thẻ trắng bo góc: `cardImage`, không có thì ảnh đầu tiên đánh dấu sạch trong images.json, không có nữa thì ảnh tham chiếu) cạnh tên sản phẩm, và logo kênh nhỏ đè lên logo Gemini. `gon` / `gon-dai` tự xoay vòng (giờ vẽ giống nhau, khác nhau ở bộ màu); thường để trống `layout` và `headline`. `shortName` nên ≤ 6 từ. Mẫu cũ nhiều chi tiết vẫn gọi được bằng `layout` nhưng không tự chọn nữa: `the-san-pham` (tiêu đề + thẻ sản phẩm; dùng thêm `headline`, `badge`, `points`), `tieu-de-lon`, `san-pham-lon`, `bong-thoai` (`quote`), `truoc-sau` (`atAfter`; chỉ khi video thật sự có cảnh trước và sau).

Mỗi clip được dựng thành prompt theo [templates/flow-prompt.md](../templates/flow-prompt.md), đúng khung: VISUAL CONSISTENCY → Nhân vật → Hook → Phân cảnh → Hành động → Bối cảnh → Lời thoại → CORE RULES. Phần Nhân vật và CORE RULES được điền tự động, không viết vào script. Style `tvc` dùng khung riêng [templates/flow-prompt-product.md](../templates/flow-prompt-product.md) (không có dòng Nhân vật) và `coreRulesProductOnly` trong rules.config.mjs.

**Nếu clip làm bằng Muse** (`"provider": "muse"` trong script.json): mỗi clip 10 giây (video 10/20/30 giây), lời thoại 26–36 từ mỗi clip (riêng clip cuối **≥ 28 từ** để không dư khoảng lặng), nhân vật nói tiếng Việt khớp môi như Flow. Đừng viết tên nhân vật vào mô tả cảnh (máy tự thay bằng "nhân vật" vì Muse từng in tên lên sản phẩm). Muse hay làm khuôn mặt trẻ hơn ảnh chân dung: tả rõ tuổi và kiểu tóc trong `character.mjs`. Khi ghép video, `assemble.mjs` tự cắt gọn nhẹ đuôi clip cuối (`muse.trimEndSeconds`, mặc định 0,45 giây hoặc sau từ cuối + 0,25 giây theo `dialogue.json`) để chặn tiếng cười thừa; ghi `"trimEndSeconds": 0` trong `script.json` để tắt cho một video riêng nếu cần.

## 5. Viết sao cho Flow ra đẹp

**Lời thoại được soát tự động sau khi tạo clip.** Flow tự quyết nhịp nói, nên có lúc nói hết lời sớm rồi lặp lộn xộn cho hết clip, nói một cụm hai lần, hoặc bỏ mất câu. `make.mjs` chép lại lời nói của từng clip ngay trên máy (`scripts/dialogue.mjs`, không tốn credit) và so với `clips[].dialogue`: phụ đề chạy theo giờ nói thật, đoạn TVC đặt theo `tvcInsert.on`, còn lỗi thì in `⚠ lời thoại: …` kèm giây và ghi vào `render.json`. Video có lỗi thoại không được lên lịch đăng cho tới khi sửa: tạo lại clip (`make.mjs <video> --force-clips`, tốn credit), hoặc người dùng nghe lại thấy chấp nhận được thì đăng bằng `--allow-dialogue-issues`. Để ít lỗi: viết đủ lời cho cả clip (15s khoảng 45–55 từ) và chia câu theo nhịp hành động như mục 7.

- Mô tả **hành động nhìn thấy được** và **một bối cảnh**, không mô tả suy nghĩ. Mỗi clip 15s có tối đa 2–3 nhịp hành động.
- Sản phẩm phải xuất hiện rõ, cầm/dùng đúng cách theo ảnh. Tránh cảnh làm sản phẩm biến dạng (bóp méo, lật trong không trung quá nhanh).
- Ánh sáng, góc máy, màu phim cụ thể (golden hour, cận cảnh macro, máy trượt chậm…).
- **Không** yêu cầu chữ, logo, giá tiền, link hay mã giảm giá trong khung hình (lint chặn).
- Style motion: viết rõ nhân vật **không nói**, chỉ có chuyển động và âm thanh môi trường. Lời hype nằm ở `voiceover.segments`.

## 6. Lời bình motion (persona `genz_hype`)

Xưng hô thân mật kiểu TikTok, dùng câu mở/đóng đã đặt trong `personas.genz_hype` của voice.config.mjs (ví dụ "mọi người ơi", "ê khoan đã"), câu ngắn, nhịp nhanh, cà khịa nhẹ, có `[cười]` chèn tiếng cười, kết bằng CTA ("bấm giỏ hàng liền đi"). Vẫn phải đúng sự thật: chỉ nói claim có trong research.md. Không dùng từ tuyệt đối ("tốt nhất", "số 1", "100%"…).

## 7. TVC sản phẩm (style `tvc`) và đoạn TVC chèn giữa video nhân vật (`tvcInsert`)

**Cách dùng chính: chèn 2–4 giây TVC vào giữa video có nhân vật.** Nhân vật cầm sản phẩm và nói → hình chuyển sang cảnh chỉ có sản phẩm với hiệu ứng (giọng nhân vật vẫn chạy bên dưới) → quay lại nhân vật nói và chốt. Làm bằng hai clip Flow riêng rồi dán ở bước ghép:

1. **Clip TVC nguồn của sản phẩm** (một lần cho mỗi sản phẩm, lưu trong thư mục sản phẩm vì thư mục video bị xoá sau khi đăng): `node scripts/tvc.mjs new <slug>` tạo nháp `products/<slug>/tvc/draft/script.json`; điền như phần "Clip TVC nguồn" bên dưới, lint (`node scripts/lint.mjs products/<slug>/tvc/draft`), rồi `node scripts/tvc.mjs make <slug>…` tạo clip trên Flow và lưu `tvc/clip-N.mp4`, `clip-N.json` (kịch bản + `shots`: giây nào chiếu gì) và `clip-N.jpg` (ảnh soát, mỗi giây một khung, 5 khung một hàng). Xem ảnh soát rồi sửa `shots` cho đúng giây thật. Clip nguồn ngắn cho đỡ tốn credit: mặc định 4 giây (`tvc.clipSeconds` trong affiliate.config.mjs, khoảng 12 credit so với 60 của clip 15 giây; đổi cho một clip bằng `tvc.mjs new <slug> --seconds N`), một cảnh với một hiệu ứng, dùng cho một video; video sau của cùng sản phẩm tạo clip mới với hiệu ứng khác. Giá từng độ dài: `node scripts/flow.mjs durations` (Flow tính 3 credit/giây tới giây 10, 6 credit/giây từ giây 11). `node scripts/tvc.mjs list [slug]` liệt kê clip, cảnh và đoạn đã dùng cho video nào (ghi ở `tvc/uses.json` khi ghép; lint cảnh báo khi hai video lấy trùng đoạn).
2. **Video nhân vật** (style nhân vật tự nói, 15s): `node scripts/new-video.mjs <slug> … --tvc` tạo sẵn khung `tvcInsert`; viết như mọi video khác và điền:

   ```jsonc
   "tvcInsert": {"on": "Tròng kính hỗ trợ hạn chế ánh sáng xanh, gọng hợp kim mảnh", "from": 7.5}
   // on: cụm từ NGUYÊN VĂN trong lời thoại mà đoạn TVC che. Sau khi tạo clip, bước soát lời thoại đo
   //     câu đó được nói ở giây nào và dán đoạn TVC đúng vào đó (cắt ở quãng nghỉ trước và sau câu)
   // from: giây bắt đầu cắt trong clip TVC · file: bỏ trống = tvc/clip-1.mp4 trong thư mục sản phẩm
   // duration: bỏ trống = dài bằng câu `on`, giữ trong 2–4 giây · at: giây bắt đầu, chỉ dùng khi không
   //     có `on` (video lồng SaydiVoice) hoặc máy không soát được lời thoại
   ```

   - Chọn cho `on` một câu hoặc hai vế liền nhau dài khoảng 8–14 từ (Flow nói khoảng 4–5 từ mỗi giây) và nói đúng điều đoạn TVC chiếu.
   - Chia lời thoại theo nhịp hành động để Flow nói trải đều cả clip: trong `action` ghi "0–5 giây: … nói câu thứ nhất. 5–10 giây: … nói câu thứ hai. 10–15 giây: … nói hai câu cuối rồi ngừng nói".
   - Trong khoảng bị che, nhân vật làm gì cũng không ai thấy: dùng lúc đó để đổi trạng thái (ví dụ đang cầm kính → đã đeo kính).
   - Bối cảnh và ánh sáng của cảnh nhân vật nên cùng tông với clip TVC (cùng buổi tối, cùng kiểu bàn, cùng đèn) để cắt qua không gắt.
   - Chỉ hình được dán; tiếng của clip TVC bị bỏ. Phụ đề và logo kênh vẫn hiện xuyên suốt.

Làm cả lô theo đúng quy trình này: skill [lam-nhieu-video-tvc](../.agents/skills/lam-nhieu-video-tvc/SKILL.md).

**Nhiều đoạn chèn (`tvcInserts`, dùng cho style `chot_don`)**: mảng các đoạn, mỗi đoạn như `tvcInsert` ở trên, hoặc là ảnh cảnh 9:16 của sản phẩm (`links.mjs scene-image`, mục 8) thay cho clip: `{"on": "…", "image": "images/scene-1.jpg", "zoom": "in|out|left|right"}` (phủ kín khung, zoom hoặc trượt chậm; 0 credit; chỉ dùng ảnh trạng thái `sach` trong `images.json`). Các đoạn không được chồng nhau: đoạn căn theo câu (`on`) mà lấn đoạn sau dưới 0,5 giây (thường ở chỗ nối hai clip) thì lúc ghép tự rút ngắn, và đoạn chạm câu giỏ hàng (mũi tên) tự kết thúc trước câu đó; rút xong còn dưới 1,2 giây thì bỏ đoạn đó (có ghi log). Đoạn ghi tay `at`/`duration` chồng nhiều thì vẫn báo lỗi. Cùng một sản phẩm, ảnh + kiểu zoom hay đoạn clip đã dùng cho video khác thì lint cảnh báo.

**Loại clip nguồn (`tvc.mjs new <slug> --kind …`)**: không người, không tay (CORE RULES `coreRulesProductOnly`): `hero` (mặc định: sản phẩm với ánh sáng, máy quay), `hero-khong-gian` (sản phẩm xoay chậm lơ lửng giữa nền tối như không gian), `macro` (cận chi tiết: nút, khe, ống kính, đường may). Có tay / người mờ (CORE RULES `coreRulesBroll`: không thấy rõ mặt ai, không ai nói): `dong-goi` (tay đeo găng đặt sản phẩm vào thùng carton), `cam-sat` (tay cầm sản phẩm sát máy, nhãn rõ), `day-chuyen` (băng chuyền / kệ kho), `ung-dung` (sản phẩm đang được dùng đúng công dụng trong nhà thật).

**Clip TVC nguồn (style `tvc`)**: chỉ có sản phẩm, không người, không khuôn mặt, không bàn tay. Flow chỉ nhận ảnh sản phẩm (`refImage`), không nhận ảnh chân dung. Nháp của `tvc.mjs` có `"purpose": "tvc-source"`: chỉ cần `productVisual`, `clips[0]` (hook, scene, action, setting, camera) và `shots`; không cần tiêu đề, caption, lời bình hay CTA vì clip không đăng riêng. (Một video `tvc` đầy đủ có lời bình SaydiVoice, tạo bằng `new-video.mjs --style tvc`, vẫn làm được nếu người dùng yêu cầu đăng quảng cáo chỉ có sản phẩm.)

- **script.json**: `"style": "tvc"`, không có `character`, `concept`, `outfit`, không viết `clips[].dialogue`.
- **Ảnh tham chiếu quyết định chất lượng**: `refImage` phải là ảnh chỉ có sản phẩm trên nền trơn, không chữ, không sticker khuyến mãi, không người mẫu. Ảnh trang TikTok Shop thường là poster: cắt riêng sản phẩm ra một file trong `products/<slug>/images/` rồi `links.mjs set <slug> refImage=images/<file>`.
- **Clip nguồn 4 giây là một cảnh liền với một hiệu ứng / một động tác** (clip dài 9 giây trở lên mới chia 2 cảnh, 15 giây thì 3–4 cảnh), tả cụ thể chuyển động máy quay, ánh sáng và tốc độ; giây đầu hình còn đang ổn định, hiệu ứng chính nằm từ giây 1. Bộ hiệu ứng dùng được: hiện ra từ bóng tối · vệt sáng quét dọc thân sản phẩm · xoay chậm 360° · cận cảnh macro chất liệu, khớp nối · slow-motion (nước, bột, hạt, hơi nước) · phản chiếu trên bề mặt bóng · sản phẩm đáp nhẹ xuống mặt bàn · phụ kiện tặng kèm xếp cạnh ở cảnh cuối.
- **Hiệu ứng phải đúng công dụng thật**: chỉ minh hoạ điều có trong `claims`. Không cho sản phẩm làm việc nó không làm được (máy xay tỏi không nghiền đá), không vẽ "tia bảo vệ", "lá chắn" hay kết quả trước/sau mà trang sản phẩm không nói.
- **Lời bình**: điềm tĩnh, gọn, kiểu quảng cáo, không dùng persona `genz_hype`. Đọc ở tốc độ gốc (`speedByStyle.tvc` trong voice.config.mjs), nên 15s cần khoảng 58–62 từ mới phủ hết video. Các đoạn đọc nối liền nhau, không chèn được khoảng lặng: xếp thứ tự câu theo thứ tự cảnh (khoảng 4,5 từ mỗi giây) để câu nói về điều gì thì cảnh đang chiếu điều đó. Câu cuối là CTA giỏ hàng. Sản phẩm liên quan sức khoẻ (kính, thực phẩm, dụng cụ tập) chỉ dùng đúng cách nói của trang sản phẩm ("hỗ trợ hạn chế…"), không nói "bảo vệ", "chữa", "hết mỏi".
- **Ảnh bìa**: mẫu gọn dùng được bình thường (khung hình sản phẩm + tên); không chọn tay mẫu cũ `bong-thoai` (không có ai nói).

## 8. Người dẫn chốt đơn (style `chot_don`)

Khuôn video bán chạy kiểu livestream: người dẫn cầm sản phẩm đứng trong kho/xưởng, nói nhanh liên tục từ giây đầu tới cuối, hình cắt sang B-roll 3–4 lần, mũi tên chỉ giỏ hàng lúc chốt. Làm theo lô bằng skill [lam-nhieu-video-chot-don](../.agents/skills/lam-nhieu-video-chot-don/SKILL.md). Thông số ở `styleOptions.chot_don` trong affiliate.config.mjs.

**Dựng video**: 3 clip Flow **10 giây** (rẻ hơn 2 clip 15 giây: Flow tính 3 credit/giây tới giây 10). Sau khi soát lời thoại, bước ghép giữ từ trước từ đầu tiên `trimLead` (0,15 giây) tới sau từ cuối cùng `trimTail` (0,3 giây) của mỗi clip, cắt thẳng nối 3 đoạn (nhảy cảnh như video mẫu): thành phẩm **25–30 giây**, lệch thì có cảnh báo. Lời Flow nói thêm sau câu cuối cũng bị cắt. **Không phụ đề** (`subtitles: true` trong script.json để bật lại cho một video). **Mũi tên + nút "Giỏ hàng"** góc dưới trái hiện trong câu nói có "giỏ hàng" (vị trí: `assemble.ctaArrow`).

**Năm trục xoay vòng** (mỗi video một tổ hợp; 2 video liền nhau phải khác ít nhất 3/5 trục, lint so với video liền trước và cảnh báo khi trùng `pose` / `persona` / `opening`):

| Trục | Giá trị (script.json) | Ghi chú |
|---|---|---|
| `pose` | `dung` (đứng, gối trở lên) · `ngoi-ban` (ngồi sau bàn, trước mặt xếp nhiều hộp / sản phẩm giống hệt) | tự thêm vào bối cảnh của mọi clip |
| `persona` | `nguoi-mau` (concept đầm ôm: `cong-so-do-ruou`, `satin-champagne`, `navy-tieu-thu`…) · `nhan-vien` (concept sơ mi trắng `so-mi-but-chi`) · `chu-shop` (concept thường ngày: `dao-pho-croptop`, `vang-bo-ngot`, `len-mint-am-ap`) | chọn concept hợp vai. **Không** thẻ tên, bảng tên, dây đeo thẻ (lint chặn: dễ thành giả danh nhân viên hãng) |
| bối cảnh (`clips[].setting`) | kho hàng · xưởng đóng gói · xưởng lắp ráp (đồ điện tử) · showroom / quầy shop · bếp / phòng khách trưng bày (gia dụng) | hợp nhóm sản phẩm |
| `opening` | `trung-canh` · `can-sat` (2–3 giây đầu cận mặt, đưa sản phẩm sát ống kính rồi lùi ra) | chỉ clip 1 |
| `hookFormula` | nỗi đau · cách dùng gây tò mò · đùa ý nhị · câu cảnh báo · **"quà hôm nay"** ("Cái này là cho các bác nè, hôm nay TikTok trợ giá…") | |

**Hình**:
- Bối cảnh "bán hàng": kho hàng xếp đúng sản phẩm đó, xưởng đóng gói sạch có nhân viên áo blouse ở hậu cảnh, quầy shop, bàn livestream có đèn vòng. Bối cảnh nói thay lời "hàng có kho, có xưởng".
- Nhân vật cầm sản phẩm ngang ngực suốt video, nhãn quay về máy, tay kia minh hoạ, nhìn thẳng máy.
- Mỗi clip một góc máy, cùng trang phục, tóc, bối cảnh, ánh sáng, để chỗ nối trông như cắt có chủ ý: clip 1 trung cảnh (từ gối trở lên), clip 2 cận (ngực trở lên, sản phẩm sát máy), clip 3 trung cảnh hơi nghiêng.

**Lời** (mỗi clip 32–45 từ, tổng 100–130 từ; Flow được dặn nói nhanh, liền, bắt đầu ngay từ khung đầu):

| Clip | Nội dung | Vài cách nói (đổi giữa các video) |
|---|---|---|
| 1 (0–10s) | Hook nói ngay + "nguyên bộ/nguyên hộp…" + điểm mạnh có nguồn (**không nói giá**) | Nỗi đau: "Chị em nào đọc sách tới khuya mà mỏi mắt thì nghe em nè" · Cách dùng gây tò mò: "Ai muốn … vừa vừa thì …, còn ai muốn … thì …" · Đùa ý nhị đời thường · Câu cảnh báo: "Đừng mua … khi chưa xem cái này" |
| 2 (10–20s) | Phủ định 3 mốc giá giảm dần (kẹp trên & dưới giá thật, mục 2f) + "mỗi tài khoản thấy một mức giá khác nhau" (**không** nhắc giỏ hàng ở đây) | Phủ định 3 mốc: "Giá hôm nay không phải một trăm nghìn đâu, không phải sáu mươi nghìn, cũng chẳng phải năm mươi nghìn luôn — mỗi tài khoản thấy một mức giá khác nhau" · Quà tặng: "mua hôm nay còn tặng kèm …" (chỉ khi trang có) · Không nhắc số tiền: nhấn thẳng trợ giá tùy từng tài khoản |
| 3 (20–30s) | Lý do mua ngay có thật + mời tự xem giá tài khoản mình + **câu chốt giỏ hàng duy nhất** (**CẤM** nói "chưa tới X" / "dưới X" / giá cố định) | "Muốn biết tài khoản mình đang được mức giá bao nhiêu thì bấm ngay vào giỏ hàng góc trái màn hình kiểm tra liền nha" · "ưu đãi có thời hạn" · "freeship tận nhà" (chỉ khi trang có) · câu chốt công dụng / thương hiệu |

- **Quy tắc nói giá chống gậy TikTok Shop (mục 2f).** `lint.mjs` kiểm tra tự động:
  - **CẤM** nói giá cố định (*"chỉ 57 nghìn"*, *"57K"*, *"57.000đ"*) và **CẤM** hứa trần/sàn giá (*"chưa tới một trăm ca"*, *"dưới 60K"*, *"chỉ từ 50K"*) → **lỗi**.
  - **CẤM** ghi giá lên video, `thumbnail`, `title`, `caption`, `hookText`, `hashtags` → **lỗi**.
  - **ĐƯỢC PHÉP** dùng 3 mốc phủ định giảm dần (kẹp trên & dưới giá thật, viết bằng chữ: *"không phải một trăm nghìn, không phải sáu mươi nghìn, cũng không phải năm mươi nghìn đâu"*): không mốc nào được trùng giá bán thật (**lỗi**), bắt buộc kèm câu *"mỗi tài khoản sẽ thấy một mức giá khác nhau"* / tương đương (**lỗi** nếu thiếu), mốc cao nhất ≤ giá gốc hoặc `priceLadder.maxTimesPrice` lần giá bán (cảnh báo nếu vượt).
  - Chưa biết giá thật (trang đọc ra "₫1"): cảnh báo, sửa giá bằng `links.mjs set <slug> price=…` hoặc dùng cách nói không nhắc số tiền.
- **Đùa ý nhị được**, nói bóng gió, không từ ngữ tình dục trực tiếp (Flow chặn prompt, TikTok hạn chế đề xuất); chỉ khi hợp sản phẩm, đồ tập hay gia dụng thì đùa chuyện đời thường. Từ cấm và claim có nguồn vẫn như mọi video.
- **Chỉ một câu nhắc giỏ hàng, ở cuối video** (người dùng chọn 23/11/2026; lint chặn khi nhắc từ 2 lần, `maxCartMentions` trong rules.config.mjs). Clip đã tạo mà lỡ có câu giỏ hàng thứ hai thì cắt bằng `clips[].endAfter: "<cụm cuối cùng được giữ>"`: bước ghép cắt clip ngay sau cụm đó, không tốn credit (`make.mjs <video> --skip-flow`).
- **Không nói "bán giá này không có đồng lời nào", "bán lỗ", "em là nhân viên của hãng"** (video mẫu có nói; claim không kiểm chứng được, lint chặn theo `forbidClaims`).
- **Cách nói giá / ưu đãi (`offerFormula`) đổi giữa các video**: phủ định 3 mốc giảm dần + mỗi tài khoản 1 giá · đoán giá gây tò mò + xem giá theo tài khoản · không nhắc số tiền (chỉ nhấn trợ giá tùy voucher từng tài khoản) · quà kèm / freeship (chỉ khi trang có). **Không** chốt giá cố định hay hứa `"chưa tới X"` / `"dưới X"`.
- **Không lặp khuôn.** Video mẫu dùng lại gần nguyên văn một kịch bản, đúng kiểu "video trùng lặp" kênh đã bị phạt. Ghi `hookFormula`, `offerFormula` (cách kể giá / ưu đãi), `ctaFormula` (kiểu câu chốt): lint cảnh báo khi trùng 3 video gần nhất. Mỗi video đổi cách nói cả câu kể giá.

**Bộ trang phục giữ nguyên cả 3 clip**: mỗi clip Flow tự vẽ lại nhân vật, tả trang phục bằng chữ thì màu và kiểu dễ lệch giữa các clip. `node scripts/outfit.mjs <video>` tạo `videos/<video>/outfit.jpg` từ concept / outfit (chỉ quần áo, giày, phụ kiện trên nền trắng, không người, chỉ đúng các món trong mô tả; 0 credit); soát rồi `--ok`. Ảnh đã duyệt đi cùng ảnh chân dung và ảnh sản phẩm vào mọi clip, prompt ghi "mặc đúng bộ trang phục trong ảnh tham chiếu bộ đồ". `chot_don` bắt buộc có ảnh này (`styleOptions.chot_don.outfitRef`); style khác có ảnh đã duyệt thì cũng dùng.

**Đoạn chèn (`tvcInserts`, 3 đoạn, mỗi đoạn 2–4 giây)**: 2 ảnh cảnh 9:16 (0 credit) và đúng 1 clip B-roll Flow (4 giây, 12 credit), rồi clip B-roll `dong-goi`, `cam-sat`, `day-chuyen`, `hero` (mục 7). `on` là 6–12 từ nguyên văn của câu cảnh đó minh hoạ. Không chèn lên câu hook (2–3 giây đầu phải thấy người dẫn) và câu chốt giỏ hàng (lúc mũi tên hiện); nên trùm một đoạn lên chỗ nối giữa hai clip. Lint cảnh báo khi ít hơn 3 hoặc nhiều hơn 5 đoạn.

**Ảnh cảnh cho đoạn chèn** (`links.mjs scene-image <slug> "<cảnh>" …`): từ ảnh sạch (mặc định `refImage`), Google Flow tạo ảnh khung dọc 9:16 đặt đúng sản phẩm vào cảnh mô tả (0 credit) → `images/scene-N.jpg`. Đổi kiểu cảnh giữa các video: **hero** (bục gỗ giữa rừng, bàn gỗ cạnh nguyên liệu, kệ spa), **không gian** (sản phẩm lơ lửng giữa nền tối có đốm sáng), **macro** (cận một chi tiết: nút, khe, chất liệu), **dùng thật** (đặt đúng chỗ dùng trong nhà: kệ sách, bếp, đầu giường; sản phẩm có app thì màn hình điện thoại đang mở app, không chữ). Đoạn chèn ảnh dùng ảnh này: phủ kín khung, zoom/trượt mượt. Ảnh vuông nền trắng thì hiện thành ô ảnh trên nền mờ, trông như dán (lint cảnh báo); ảnh nền trắng chỉ dùng cho ảnh bìa và ảnh tham chiếu Flow. Soát nhãn ảnh cảnh như ảnh làm sạch rồi mới `image-set … state=sach`.

**Ảnh sạch** (`products/<slug>/images.json`, lệnh `links.mjs images | image-set | crop | clean-image`): `sach` dùng ngay; `cat-duoc` thì `crop` ra `images/clean-<tên>.jpg`; `ban` thì `clean-image` làm sạch trên Google Flow (chế độ tạo ảnh Nano Banana, 0 credit, ảnh 1024×1024) thành `images/ai-clean-<tên>.jpg` trạng thái `ai-chua-soat`. Ảnh AI phải soát với ảnh gốc (hình dáng, màu, số lượng, logo, chữ trên nhãn) rồi mới đặt `sach`; sai thì xoá.

