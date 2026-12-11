# Plan: đa dạng video + chân thật hơn (bàn giao cho agent thực hiện)

Ngày viết: 2026-12-11. Người duyệt: chủ kênh. Người làm: agent khác (Sonnet).
Plan VPS đa kênh (`docs/plan-vps-da-kenh.md`) **tạm hoãn**, không đụng tới trong đợt này.

## Quyết định đã chốt (chủ kênh trả lời ngày 2026-12-11)

1. **Giọng miền Nam** cho cả Vũ Kay và Bé Heo (`dialect: 'nam'`). Áp dụng cho thoại, giọng nói và giọng lồng. Xem thêm mục 4.6 và 4.7 về cách viết thoại miền Nam mà không làm hỏng bước soát Whisper và luật giá.
2. **`presenterMix` mặc định đúng như đề xuất:** `{character: 0.5, guest: 0.15, hands: 0.2, faceless: 0.1, product: 0.05}`.
3. **Cho phép presenter `guest`** (người dùng một lần, không có ảnh chân dung).
4. **Hook săn deal tối đa 3/10 video gần nhất** (`variety.dealHookMax: 3`) là hợp lý.
5. **Làm luôn phần Telegram** (mục 5.13 giờ là bắt buộc, giai đoạn 8). Riêng bước **deploy lên VPS và restart bot phải hỏi chủ kênh trước**, không tự chạy.

---

## 0. Đọc trước khi làm (bắt buộc)

1. `AGENTS.md`, `docs/AGENT-CONTEXT.md`: kiến trúc, luật chống gậy TikTok Shop.
2. `docs/kich-ban.md`: cách viết kịch bản hiện tại (mục 2, 2b, 2c, 2e, 2f, 2g, 2h, 4, 7).
3. Code liên quan (đã soát, đường dẫn đúng tại thời điểm viết):
   - `rules.config.mjs`: `hook`, `copywriting`, `bannedPhrases`, `forbidWords`, `variety`, `coreRules*`, `allowedCta`, `maxCartMentions`.
   - `affiliate.config.mjs`: `styles`, `productOnlyStyles`, `manualStyles`, `styleOptions`, `character`.
   - `voice.config.mjs`: `voiceoverStyles`, `byStyle`, `personas`, danh sách giọng SaydiVoice ở cuối file.
   - `scripts/lib/muse-prompt.mjs`: `NATURAL_ACTING`, `CLOSING_BEAT`, `museWrap` (khối "BỐ CỤC QUAY" theo clip).
   - `templates/flow-prompt.md`, `templates/flow-prompt-product.md`.
   - `scripts/lib/video.mjs`: `isProductOnly` (dòng ~53), `usesVoiceover` (~181), `providerOf` (~244), Muse prompt (~312), `buildPrompts` (~354).
   - `scripts/lib/lint.mjs`: `hookIssues` (dòng 95–197), `lintVideo` (198+, chặn Muse cho style chỉ quay sản phẩm ở ~212).
   - `scripts/lib/variety.mjs`: dấu vân tay video (~38–48), luật trùng (~200–240).
   - `scripts/lib/price-ladder.mjs`: `priceMentions`, `priceLadderIssues`.
   - `scripts/new-video.mjs`: khung `script.json` (~120–155).
   - `characters/*/character.mjs`: `voiceStyle`, `delivery`, `speakingStyle`, `catchphrases`, `presence`, `settings`, `fitsCategories`.
   - Skill: `.agents/skills/auto-pipeline/SKILL.md`, `lam-video-aff/SKILL.md`, `lam-nhieu-video-aff/SKILL.md`.

## 1. Luật cứng khi thực hiện

- **Không tốn credit / ký tự** khi chưa hỏi chủ kênh: không chạy `make.mjs`, `flow.mjs render`, `muse.mjs`, `voice.mjs` thật. Kiểm tra bằng `npm test` và `node scripts/lint.mjs <video>` trên kịch bản mẫu.
- **Không commit, không push** trừ khi chủ kênh bảo.
- Chủ kênh **đã cho phép** sửa `rules.config.mjs`, `affiliate.config.mjs`, `voice.config.mjs`, `characters/*/character.mjs` trong phạm vi plan này. Không sửa `*.local.mjs`, `.env`, `products.json`, `lich-dang.*`.
- Frontmatter SKILL.md phải là YAML hợp lệ, `description` trong ngoặc kép.
- **Giữ nguyên toàn bộ luật chống gậy giá** (mục 2f của kich-ban, `price-ladder.mjs`): không con số giá ở chữ hiển thị, không giá cố định, không "chưa tới / dưới / chỉ từ X". Hook/kết bài kiểu "giá hời" ở plan này **không có con số**.
- Giữ luật đã chốt trước: cấm điểm trừ / lưu ý (`forbidNegativeCaveats`), cấm cười thành tiếng cuối clip, `maxCartMentions: 1`, nhãn AI khi đăng.
- **Không bịa lời khách hàng** (không "khách nhắn cảm ơn tui", không đọc comment giả, không "bán chạy nhất", "sắp hết hàng", "chỉ hôm nay" khi trang sản phẩm không ghi).
- Tương thích ngược: `script.json` cũ (không có trường mới) vẫn lint và dựng được như trước.
- Tài liệu và comment viết tiếng Việt như phần còn lại của repo.

## 2. Mục tiêu (chủ kênh yêu cầu)

1. **Đa dạng cách review**: không phải video nào cũng là một reviewer đứng nói theo cùng một khuôn.
2. **Đa dạng người xuất hiện**: có nhân vật, hoặc chỉ thấy tay, hoặc người không lộ mặt, hoặc chỉ sản phẩm; không bắt buộc luôn là Vũ Kay / Bé Heo.
3. **Đa dạng giọng**: giọng nhân vật, giọng lồng tiếng, vùng miền, năng lượng.
4. **Đa dạng góc quay**.
5. **Đa dạng hook**, có thêm nhóm hook săn deal, ví dụ của chủ kênh:
   - "Giá này mà không mua thì mua giá nào các bạn ơi…"
   - "Nể nhất ai gặp giá này mà bỏ qua…"
   - "Bà con ơi giá hời tới rồi…"
   - "Ấy chà chà deal hời tới rồi…"
6. **Đa dạng kết bài**, ví dụ của chủ kênh:
   - "Chốt ngay kẻo mất deal hời này nhé…"
   - "Giá này mà không mua thì lần sau đừng có trách em nhé…"
7. **Chân thật hơn, giống người thật hơn, bớt "mùi AI"; thoại mượt, tự nhiên hơn.**

## 3. Chẩn đoán: vì sao video đang "giống AI"

Những chỗ trong code/tài liệu hiện tại **đang ép** video ra kiểu quảng cáo AI bóng bẩy:

| Chỗ | Đang ghi | Hậu quả |
|---|---|---|
| `rules.config.mjs → coreRules[2]` | "chuyển góc máy mượt mà mỗi 2.5–3.5 giây" | Cắt cảnh dày, góc nào cũng đẹp như dựng sẵn: dấu hiệu AI rõ nhất. Người thật quay điện thoại 1 đoạn liền |
| `coreRules[3]` | "Bối cảnh điện ảnh chuyên nghiệp, ánh sáng ổn định xuyên suốt. 4K quality" | Ánh sáng studio, màu phim, nhà sạch bóng |
| `muse-prompt.mjs → museWrap` dòng đầu | "quay liền một cảnh thực tế bằng **máy quay chuyên nghiệp**" | Hình kiểu máy quay điện ảnh |
| `museWrap` khối clip 1 | "GÓC MÁY ĐIỆN ẢNH", "chiều sâu trường ảnh đẹp" | Xoá phông giả, bố cục quảng cáo |
| `museWrap` khối clip cuối | "lưu ý quan trọng", "chốt rõ ai nên mua" | **Trái luật** `forbidNegativeCaveats`, phải sửa |
| `NATURAL_ACTING` | "reviewer chuyên nghiệp", "phát âm tròn vành rõ chữ", "nhấn nhá rõ từng ý" | Giọng phát thanh viên, không giống người nói chuyện |
| `docs/kich-ban.md` mục 2g | "Đạo diễn Góc quay Điện ảnh", 3–4 nhịp đổi góc mỗi clip, walk-in, tracking | Clip nào cũng một công thức điện ảnh |
| `docs/kich-ban.md` 2c, 2b | Ví dụ thoại văn viết: "trải nghiệm vượt mong đợi", "điểm hay bất ngờ" | Thoại đọc như văn quảng cáo |
| `auto-pipeline/SKILL.md` Bước 2 | Bắt buộc ghi "3–4 nhịp đổi góc máy mỗi clip", "góc quay điện ảnh" | Lặp lại lỗi trên ở mọi video tự động |
| Mọi video | Luôn 1 trong 2 nhân vật, luôn nói khớp môi, luôn cùng mạch Hook → Killer Proof → Bonus Wow → giá → giỏ | Người xem lướt vài video là thấy cùng một khuôn |

## 4. Thiết kế: "công thức sáng tạo" của mỗi video

Mỗi `script.json` khai thêm các trục dưới đây. Máy xoay vòng các trục giữa các video, lint chống trùng, sổ `lich-dang.json` ghi lại (giống `hookFormula`, `concept` hiện nay).

| Trục (trường trong `script.json`) | Giá trị (id) | Ghi chú |
|---|---|---|
| `presenter` (ai xuất hiện) | `character` · `guest` · `faceless` · `hands` · `product` | Mục 4.1 |
| `reviewFormat` (cách review) | xem mục 4.2 | |
| `hookFormula` | id trong kho hook (mục 4.3) | Hiện là chữ tự do, đổi sang id có danh mục (vẫn nhận chữ cũ) |
| `ctaFormula` | id trong kho kết bài (mục 4.4) | Hiện chỉ chot_don dùng, mở cho mọi style |
| `cameraStyle` | xem mục 4.5 | |
| `voice` | id giọng (mục 4.6) | Giọng nhân vật nói hoặc giọng SaydiVoice |
| `style` (đã có) | giữ nguyên danh sách, thêm style mới ở 4.2 | Tông cảm xúc |
| `setting`, `concept` (đã có) | | |

Đặt danh mục ở **một file mới `scripts/lib/creative-catalog.mjs`** (export `PRESENTERS`, `REVIEW_FORMATS`, `HOOKS`, `CTAS`, `CAMERA_STYLES`, mỗi mục có `id`, `label`, `describe` (đưa vào prompt), `example`, và các ràng buộc như `presenters`, `needsPriceDisclaimer`). Tài liệu `docs/kich-ban.md` dẫn chiếu tới file này, không chép lặp toàn bộ.

### 4.1 Người xuất hiện (`presenter`)

| id | Thấy gì | Ai nói | Ảnh gửi lên Muse/Flow | Logo | Hợp với |
|---|---|---|---|---|---|
| `character` | Nhân vật của kênh (Vũ Kay, Bé Heo, sau này thêm) | Nhân vật nói khớp môi (như hiện tại) hoặc lồng giọng (style `motion`) | chân dung + trang phục + sản phẩm | logo nhân vật | mọi loại |
| `guest` | **Một người dùng một lần**, tả bằng chữ (tuổi, giới, dáng, tóc, đồ mặc thường ngày), không có ảnh chân dung | Người đó nói khớp môi | sản phẩm (+ khung cuối clip trước để giữ mặt giữa các clip) | logo kênh (`assemble.logo`) | đổi gió, nhóm khách hàng khác (mẹ bỉm, sinh viên, chú trung niên…) |
| `faceless` | Người không lộ mặt: quay từ cổ trở xuống, sau lưng, hoặc qua gương che mặt bằng điện thoại | Lồng giọng SaydiVoice | sản phẩm | logo kênh | đồ mặc, đeo, mỹ phẩm body, đồ ra đường |
| `hands` | Chỉ đôi tay, góc nhìn ngôi thứ nhất (POV) | Lồng giọng SaydiVoice | sản phẩm | logo kênh | đồ bếp, gia dụng, công nghệ, đồ tẩy rửa, unbox |
| `product` | Sản phẩm đặt trong nhà thật, tay có thể thoáng qua, **không phải TVC studio** | Lồng giọng SaydiVoice | sản phẩm | logo kênh | đồ trang trí, đèn, đồ ăn uống |

Quy tắc chọn trong `auto`: đọc `variety.presenterMix` (mới, trong `rules.config.mjs`), mặc định `{character: 0.5, guest: 0.15, hands: 0.2, faceless: 0.1, product: 0.05}`; chọn presenter đang "thiếu" nhất so với tỉ lệ này trong 12 video gần nhất mà vẫn hợp sản phẩm. Style `tvc` và `chot_don` giữ nguyên cách cũ.

Lưu ý kỹ thuật:
- `guest` không có `character.mjs`, nên prompt dùng một khối mô tả người lấy từ `script.json → guest: {gender, age, look, outfit, dialect}`. Không đặt tên người thật, không giống người nổi tiếng.
- `faceless`, `hands`, `product` không gửi ảnh chân dung và không cần `concept`/`outfit.jpg` (riêng `faceless` mô tả đồ mặc trong `script.json → faceless.outfit`).
- Muse hiện bị lint chặn cho style chỉ quay sản phẩm (`lint.mjs` ~212). Với `hands` / `faceless` / `product`: **mặc định provider `flow`**; mở Muse cho các presenter này chỉ sau khi chủ kênh chạy thử 1 video và đồng ý (để một cờ `museFacelessOk: false` trong `affiliate.config.mjs → muse`).

### 4.2 Cách review (`reviewFormat`)

| id | Mạch nội dung | Presenter hợp |
|---|---|---|
| `test_nhanh` | Nói tên sản phẩm → thử ngay 1 công dụng → phản ứng thật → giỏ hàng | mọi presenter |
| `mo_hop` | Mở hộp, lấy từng món ra, nhận xét lần đầu cầm | hands, character, guest |
| `cu_vs_moi` | Đồ cũ phiền chỗ nào → đổi sang món này khác ra sao (quay 2 thứ cạnh nhau) | hands, character |
| `mot_ngay_dung` | Lồng vào thói quen thật (sáng dậy, nấu cơm, đi làm, tối về) | character, guest, faceless |
| `san_deal` | Năng lượng săn deal: hook giá hời → khoe nhanh 2 điểm hay → thang giá phủ định → chốt | character, guest |
| `ba_ly_do` | "3 lý do tui giữ món này" — mỗi lý do 1 cảnh | mọi presenter |
| `ke_chuyen` | Chuyện nhỏ thật (mua tặng mẹ, bạn cùng phòng mượn hoài…) → sản phẩm | character, guest |
| `phan_ung` | Mở bằng phản ứng mặt/giọng trước kết quả, rồi tua lại cách làm | character, guest |
| `asmr` | Ít lời, âm thanh thao tác (bóc, rót, bấm, xịt) là chính, lời ngắn cuối video | hands, product |
| `hoi_dap` | Tự đặt câu hỏi phổ biến về sản phẩm rồi thử để trả lời ("cái này có … không? thử liền") — **không** giả làm comment của người khác | mọi presenter |

Style mới cần thêm vào `affiliate.config.mjs → styles`: `san_deal`, `asmr`, `unbox` (nếu thấy cần tách khỏi `reviewFormat` thì chỉ dùng `reviewFormat`, không thêm style; chọn một cách và ghi rõ lý do trong commit/tóm tắt). Khuyến nghị: **giữ `style` = tông cảm xúc, `reviewFormat` = mạch nội dung**, chỉ thêm style `san_deal` vì nó cần mức từ/giây nhanh riêng (`flowDialogueWordsPerSecondByStyle.san_deal: [3.0, 4.3]`).

Bỏ việc ép mọi video theo một mạch "Hook → Killer Proof → Bonus Wow → giá → giỏ" ở `docs/kich-ban.md` 2c và `auto-pipeline` Bước 2: mạch đó trở thành **một** trong các `reviewFormat` (`test_nhanh`).

### 4.3 Kho hook (`hookFormula`)

Mọi hook vẫn phải **gọi rõ tên sản phẩm đời thường trong ~22 từ đầu** (luật lint hiện có, giữ nguyên). Hook kiểu giá hời là câu cảm thán đứng trước, **câu ngay sau phải có tên sản phẩm**.

| id | Nhóm | Mẫu (thay `[SP]` bằng tên đời thường) |
|---|---|---|
| `deal_gia_nay` | Săn deal | "Giá này mà không mua thì mua giá nào các bạn ơi, [SP] đây nè!" |
| `deal_ne_nhat` | Săn deal | "Nể nhất ai gặp giá này mà bỏ qua, [SP] nha mọi người." |
| `deal_ba_con` | Săn deal | "Bà con ơi giá hời tới rồi! [SP] mà giá vầy là hết nói." |
| `deal_ay_cha` | Săn deal | "Ấy chà chà, deal hời tới rồi nè! [SP] luôn nha." |
| `deal_dung_luot` | Săn deal | "Khoan lướt đã, [SP] đang có giá dễ thương lắm nè." |
| `bat_ngo` | Bất ngờ | "Ủa sao [SP] nhỏ xíu vầy mà [điểm hay] được vậy trời?" |
| `noi_dau` | Nỗi phiền | "Ai nhà có [vấn đề] thì nhìn [SP] này nè." |
| `thu_lien` | Hành động trước | (tay đang làm) "Đổ thử [SP] vô nè, coi nó [kết quả]." |
| `cau_hoi` | Câu hỏi | "[SP] có [khả năng] thiệt không? Thử liền cho coi." |
| `thu_nhan` | Kể/thú nhận | "Mua [SP] định tặng mẹ mà giờ tui xài luôn rồi." |
| `phan_ung` | Phản ứng | "Trời đất ơi… [SP] mà [kết quả] luôn hả?" |
| `so_sanh` | Cũ vs mới | "[Đồ cũ] với [SP] nè, nhìn khác liền." |
| `bo_tui` | Mẹo | "Mẹo nhỏ với [SP] mà nhiều người chưa biết nè." |
| `asmr_mo` | ASMR | (âm thanh 1–2 giây trước) "…nghe đã tai chưa, [SP] đó." |

Ràng buộc cho nhóm **Săn deal** (`needsPriceDisclaimer: true` trong catalog):
- Không con số giá trong hook. Không "rẻ nhất", "giá sốc nhất", "giảm X%", "xả kho", "chỉ hôm nay", "sắp hết hàng" (thêm các cụm này vào `rules.config.mjs → forbidWords` nếu chưa có; "rẻ nhất" đã có).
- Video dùng hook săn deal **bắt buộc** có câu "mỗi tài khoản thấy một mức giá khác nhau" (dùng lại `requireVariablePriceDisclaimer`); lint báo lỗi nếu thiếu.
- `title`, `caption`, `hookText`, `thumbnail.*` **không** được dùng chữ "giá" kiểu hứa hẹn ("giá hời", "deal hời", "giá rẻ"): những chữ này chỉ được nói trong thoại. Lý do: ảnh bìa/tiêu đề nằm ngoài ngữ cảnh "mỗi tài khoản một giá", dễ bị coi là giá gây hiểu lầm. Thêm kiểm tra vào `price-ladder.mjs → findPriceInDisplayText` hoặc lint riêng.
- Tối đa 3/10 video gần nhất dùng nhóm săn deal (`variety.dealHookMax: 3`, mới): tránh cả kênh thành kênh rao giá.

### 4.4 Kho kết bài (`ctaFormula`)

Mọi câu kết vẫn phải có "giỏ hàng" (luật `allowedCta`), chỉ nhắc giỏ hàng 1 lần (`maxCartMentions`).

| id | Mẫu |
|---|---|
| `chot_keo_mat` | "Chốt ngay kẻo mất deal hời này nhé, giỏ hàng góc trái đó." |
| `dung_trach_em` | "Giá này mà không mua thì lần sau đừng có trách em nhé, bấm giỏ hàng liền đi." |
| `ung_thi_bam` | "Ưng thì bấm giỏ hàng góc trái coi giá của mình liền nha." |
| `de_san` | "Tui để sẵn ở giỏ hàng góc trái rồi đó, vô coi giá của bạn nha." |
| `moi_tk_mot_gia` | "Mỗi tài khoản một giá á, bấm giỏ hàng góc trái coi của bạn bao nhiêu nha." |
| `ru_ban` | "Tag đứa bạn hay than [vấn đề] vô đây, rồi bấm giỏ hàng góc trái nha." |
| `nhe_nhang` | "Ai cần thì giỏ hàng góc trái nha, tui dùng thấy ưng thiệt." |
| `asmr_cuoi` | (sau đoạn âm thanh) "Giỏ hàng góc trái nha." |

`chot_keo_mat` và `dung_trach_em` thuộc nhóm săn deal: cùng ràng buộc disclaimer như 4.3. Lint đã có cảnh báo câu kết giống hệt 3 video gần nhất (`variety.cta`); thêm cảnh báo trùng `ctaFormula` (đang chỉ dùng cho chot_don) cho mọi style.

### 4.5 Kiểu quay (`cameraStyle`) — thay mục 2g "Góc quay Điện ảnh"

Nguyên tắc chung mới (đưa vào `coreRules` và prompt Muse): **quay bằng điện thoại như người thật tự quay**, không phải đoàn phim.

| id | Mô tả đưa vào prompt | Presenter hợp |
|---|---|---|
| `selfie_cam_tay` | Cầm điện thoại camera trước ngang tầm mặt, tay hơi rung tự nhiên, khung hình lệch nhẹ, thỉnh thoảng đưa sản phẩm sát ống kính bị mất nét 1 nhịp rồi nét lại | character, guest |
| `dien_thoai_dung_ban` | Điện thoại dựng trên bàn/kệ, góc hơi thấp, người ngồi nói và thao tác, máy đứng yên | character, guest |
| `nguoi_khac_quay` | Có người khác cầm máy quay mình, máy đi theo hơi trễ, có lúc lia xuống tay | character, guest, faceless |
| `pov_tay` | Góc nhìn mắt người dùng nhìn xuống đôi tay đang làm | hands |
| `tu_tren_xuong` | Điện thoại chĩa thẳng xuống mặt bàn, tay vào ra khung hình | hands, product |
| `guong` | Quay qua gương phòng tắm/phòng ngủ, điện thoại che một phần mặt | faceless, guest |
| `vlog_di_bo` | Vừa đi vừa nói ngoài đường/chợ/hành lang, camera trước cầm tay | character, guest |

Luật nhịp cắt mới (thay "đổi góc mỗi 2.5–3.5 giây"):
- Mỗi clip **1 cú quay liền**, tối đa **1–2 lần đổi khung bằng động tác tay/điện thoại** (đưa sản phẩm sát cam, lia xuống tay, xoay cam) — không cắt cảnh kiểu dựng phim.
- Sự đa dạng giữa các video đến từ `cameraStyle` + `setting` + `presenter`, không đến từ việc cắt dày trong một video.
- Bối cảnh: **nhà, phòng trọ, bếp, chợ, văn phòng Việt Nam thật**, có đồ đạc đời thường hơi bừa vừa phải, ánh sáng cửa sổ hoặc đèn trần/đèn bàn bình thường; không phông xoá mờ điện ảnh, không ánh sáng studio, không màu phim. Riêng style `tvc` giữ nguyên kiểu quảng cáo.

### 4.6 Giọng (`voice`)

**a. Nhân vật nói khớp môi (`character`, `guest`)**
- Danh tính giọng của nhân vật kênh **giữ ổn định** (người xem nhận ra Vũ Kay/Bé Heo); cái thay đổi là **năng lượng và cách nói**. Thêm vào `character.mjs`:
  - `dialect: 'nam'` cho cả `vukay` và `be-heo` (đã chốt). Prompt Muse/Flow thêm câu "nói giọng miền Nam Việt Nam tự nhiên, ngữ điệu và cách nhấn của người Sài Gòn/miền Tây, không giọng Bắc, không giọng phát thanh". `muse-prompt.mjs` đã có tham số `voiceStyle`/`delivery`: đặt câu này vào `voiceStyle` của từng nhân vật rồi mọi profile bên dưới kế thừa.
  - `deliveryProfiles`: 3–4 cách nói, ví dụ `thu_thi` (nhỏ nhẹ, gần mic), `hao_hung` (nhanh, cao giọng), `ke_chuyen` (chậm, có ngắt nghỉ), `livestream` (nhanh, dồn dập cho `san_deal`). Mỗi profile là một câu mô tả tiếng Việt đưa vào prompt thay cho `delivery` cố định.
  - `script.json → voice` lưu id profile đã dùng, xoay vòng không trùng 2 video liền.
- `guest`: `script.json → guest.voice` tự mô tả (giới, tuổi, vùng miền, tốc độ), ví dụ "giọng nữ miền Tây ngoài 30, nói chậm, ấm". **Mặc định vùng miền là miền Nam** (Sài Gòn, miền Tây); chỉ đổi vùng khác khi sản phẩm hoặc câu chuyện đòi hỏi, và không quá 1 trong 5 video.

**b. Lồng giọng SaydiVoice (`faceless`, `hands`, `product`, style `motion`)**
- Thêm `voicePools` vào `voice.config.mjs`, chia nhóm từ danh sách giọng có sẵn ở cuối file, ví dụ:
  - `nam_mien_nam` (**ưu tiên số 1 vì chủ kênh chốt giọng miền Nam**): `vi-adam-hot-tiktok-mien-nam`
  - `nam_tiktok`: `vi-adam`, `vi-mark-rober-hot-tiktok`
  - **Việc phải làm:** chạy `curl -s "https://voice.saydi.ai/api/samples?lang=vi&limit=100"` (lệnh đọc, không tốn ký tự) để tìm thêm giọng miền Nam, đặc biệt **giọng nữ miền Nam** (danh sách trong file hiện chưa có). Tìm được thì thêm vào pool `nu_mien_nam`; không tìm được thì báo chủ kênh và tạm dùng `nu_nhe`/`nu_tre`, **không tự đoán mã giọng**.
  - `nam_am`: `vi-lam-ngo-natural-friendly-voice`, `vi-lam-calm-friendly-warm`, `vi-minh-warm-calm-and-intelligent`
  - `nam_bac`: `vi-chinh-northern-male`, `vi-hn-anh-khoi` (giọng Bắc: **không** chọn trong `auto`, chỉ khi người dùng gọi rõ)
  - `nu_tre`: `vi-theanh28-nu`, `vi-ngoc-huyen-2-0`
  - `nu_nhe`: `vi-bao-ngoc-gentle-calm-genuine`, `vi-hoa`
  - Không dùng `vi-doraemon`, `vi-cuppy` (giọng hoạt hình / trợ lý ảo, lộ AI).
- `new-video.mjs` tự chọn giọng: pool hợp `reviewFormat` + giọng lâu chưa dùng nhất (đọc từ `lich-dang.json` qua `variety.mjs`); ghi `voiceover.voice`.
- Bỏ đường `speed: 1.2` cố định cho giọng mới: tốc độ theo pool (`speedByPool`), giọng "ấm" để 1.05–1.1 cho tự nhiên.
- Cho phép `faceless`/`hands`/`product` trong `voiceoverStyles` logic: sửa `usesVoiceover(spec)` thành "có voiceover khi `voiceover.enabled === true`, hoặc style trong `voiceoverStyles`, hoặc `presenter` thuộc nhóm không nói".

### 4.7 Thoại tự nhiên hơn

Viết lại hướng dẫn trong `docs/kich-ban.md` (mục mới **2i. Thoại như người thật nói**) và bổ sung lint:

1. **Văn nói miền Nam, không văn viết.** Dùng tiểu từ và cách nói tự nhiên của người Nam: *nè, nha, nghen, hen, á, luôn, đó, thiệt, trời ơi, ủa, quá trời, dữ vậy ta, hết trơn, xịn dữ*; xưng hô theo nhân vật (`speakingStyle`): *tui/mình/em* — *bà con/mọi người/mấy bà/anh em*.
   - **Viết đúng chính tả chuẩn trong `dialogue`** (`không`, `vậy`, `rồi`, `được`), **không viết phiên âm** (`hông`, `dzậy`, `rùi`, `đc`). Chất giọng miền Nam do prompt giọng (`voiceStyle`/`delivery`) và giọng lồng quyết định, không do chính tả. Lý do: bước soát Whisper (`dialogue.mjs`) so lời nói với kịch bản theo chữ chuẩn, viết phiên âm sẽ bị báo "nói khác kịch bản" và có thể làm `dialogue.ok = false`.
   - Từ vựng miền Nam **không có trong chính tả chuẩn** (*nè, nghen, hen, quá trời, hết trơn*) được viết đúng như vậy; thêm chúng vào danh sách từ được Whisper bỏ qua nếu `dialogue.mjs` có cơ chế bỏ từ đệm (kiểm tra `scripts/lib/speech.mjs`, nếu chưa có thì chỉ ghi nhận rủi ro, không tự sửa thuật toán soát).
   - **Câu phủ định thang giá giữ nguyên "không phải X, không phải Y, cũng không phải Z"** (price-ladder nhận dạng theo chữ `không`); không đổi thành "hổng phải" / "hông phải".
2. **Câu dài ngắn xen kẽ**, có câu cụt 2–3 từ ("Êm ru luôn.", "Thấy chưa?").
3. **Một chút tự nhiên có chủ đích**: một câu tự sửa ("cái này… à không, cái nắp này nè"), một tiếng cảm thán. Tối đa 1–2 chỗ mỗi video, và **phải viết đúng vào `dialogue`** vì bước soát Whisper so lời nói với kịch bản: chỗ nào không có trong kịch bản sẽ bị coi là "nói thừa".
4. **Cấm từ văn quảng cáo trong thoại** (thêm khoá mới `writtenStyleWords` ở cấp ngoài cùng của `rules.config.mjs`, lint chỉ **cảnh báo**): *trải nghiệm, sở hữu, vượt trội, vượt mong đợi, hoàn hảo, tối ưu, đáng kinh ngạc, tinh tế, mang lại, giải pháp, chất lượng cao, thiết kế sang trọng, công năng, ấn tượng*.
5. Gỡ các ví dụ thoại văn viết đang có trong `docs/kich-ban.md` 2b/2c/2g và `auto-pipeline/SKILL.md` (vd "cái hay bất ngờ nhất còn nằm ở chi tiết này", "trải nghiệm vượt mong đợi"); thay bằng ví dụ văn nói.
6. Câu nối giữa clip (open loop) có nhiều mẫu, không lặp một câu: "khoan, còn cái này nữa nè…", "mà khúc này mới hay nè…", "chưa hết đâu nha…".
7. Mật độ từ giữ theo `flowDialogueWordsPerSecond*` hiện có (không đổi ngưỡng trong đợt này).

## 5. Danh sách thay đổi theo file

Làm theo thứ tự giai đoạn ở mục 6. Mỗi ô "Xong khi" là tiêu chí nghiệm thu.

### 5.1 `scripts/lib/creative-catalog.mjs` (mới)
- Export `PRESENTERS`, `REVIEW_FORMATS`, `HOOKS`, `CTAS`, `CAMERA_STYLES` theo mục 4.1–4.5, mỗi mục `{id, label, describe, example, presenters?, needsPriceDisclaimer?}`.
- Hàm `pickLeastRecent(axis, recentFingerprints, {filter})` dùng chung cho new-video.
- Xong khi: có test đơn vị kiểm tra id không trùng, mọi CTA mẫu chứa "giỏ hàng", không mẫu nào chứa chữ số.

### 5.2 `rules.config.mjs`
- `coreRules[2]` → "Quay một cú liền bằng điện thoại cầm tay như người thật tự quay; chỉ đổi khung bằng động tác (đưa sản phẩm sát máy, lia xuống tay), không cắt cảnh kiểu dựng phim; khẩu hình khớp tự nhiên với lời thoại tiếng Việt."
- `coreRules[3]` → "Bối cảnh nhà/nơi ở Việt Nam thật, đồ đạc đời thường, ánh sáng tự nhiên từ cửa sổ hoặc đèn phòng; hình như quay bằng điện thoại (không xoá phông điện ảnh, không ánh sáng studio, không màu phim). Khung hình dọc 9:16."
- Thêm `coreRulesFaceless` (cho `hands`/`faceless`/`product`): không thấy mặt người; tay đủ 5 ngón tự nhiên; bối cảnh nhà thật; không chữ/giá/logo lạ.
- `coreRulesProductOnly` giữ nguyên cho `tvc`.
- Thêm `writtenStyleWords` (4.7), cụm cấm mới vào `forbidWords` (4.3).
- `variety`: thêm `presenterMix`, `dealHookMax: 3`, `reviewFormat: 3` (trùng trong 3 video gần nhất → cảnh báo), `cameraStyle: 2`, `voice: 2`, `presenterRunMax: 3` (4 video liền cùng presenter → lỗi).
- Xong khi: `npm test` qua; prompt sinh ra (`prompts/clip-N.txt`) không còn chữ "điện ảnh", "4K", "chuyên nghiệp".

### 5.3 `scripts/lib/muse-prompt.mjs`
- Dòng mở đầu `museWrap`: "quay bằng điện thoại cầm tay như video TikTok người thật tự quay" thay cho "máy quay chuyên nghiệp".
- `NATURAL_ACTING` viết lại: nói như đang kể cho bạn nghe; nhìn xuống sản phẩm rồi nhìn lên máy; nét mặt thay đổi nhỏ thật; chớp mắt, thở bình thường; không phát âm kiểu phát thanh viên. Giữ: cấm biểu cảm lố, cấm cười thành tiếng.
- Ba khối "BỐ CỤC QUAY" theo clip (1 / giữa / cuối): thay bằng mô tả theo `cameraStyle` của video (lấy `describe` trong catalog), bỏ nhịp 3 đoạn giây cố định. **Xoá "lưu ý quan trọng" và "ai nên mua" ở khối clip cuối.**
- `CLOSING_BEAT`: giữ ý khép môi, không cười thành tiếng; bỏ "gật đầu tự tin" bắt buộc (cho phép một trong: gật nhẹ, nhướn mày, đưa sản phẩm lại gần máy).
- `museWrap` nhận thêm `cameraStyle`, `presenter`, `guest` (để dựng mô tả người khi không có chân dung).
- Xong khi: snapshot test của `museWrap` cho 3 trường hợp (character, guest, character clip cuối) không chứa "chuyên nghiệp", "điện ảnh", "lưu ý", "ai nên mua".

### 5.4 `templates/`
- `flow-prompt.md`: thêm dòng `Kiểu quay: {{camera_style}}` (từ catalog). Dòng `Hook (2 giây đầu)` giữ.
- `flow-prompt-faceless.md` (mới) cho `hands` / `faceless` / `product`: không có khối nhân vật/chân dung; có `Người trong khung: {{presence_line}}` (vd "chỉ thấy đôi tay", "người từ cổ trở xuống mặc …"), `Âm thanh: tiếng thao tác thật, không có ai nói` (lời do SaydiVoice lồng sau).
- `flow-prompt-guest.md` (mới) hoặc nhánh trong `flow-prompt.md`: khối "Người trong video" từ `guest`.

### 5.5 `scripts/lib/video.mjs`
- `presenterOf(spec)`: `spec.presenter` hoặc suy ra từ style (`tvc` → `product-tvc`, còn lại → `character`) để tương thích ngược.
- `isProductOnly(spec)` giữ nghĩa cũ (chỉ `tvc`); thêm `isFaceless(spec)` = presenter ∈ {hands, faceless, product}; `needsPortrait(spec)` = presenter === 'character'.
- `usesVoiceover(spec)` theo 4.6b.
- `buildPrompts`: chọn template theo presenter; core rules theo presenter; không gửi portrait/outfit khi không cần.
- `providerOf`: presenter faceless → `flow` trừ khi `config.muse.museFacelessOk`.
- Logo: khi không có nhân vật, dùng `config.assemble.logo` (kiểm tra `assemble.mjs` đã xử lý đường `tvc` thế nào và dùng lại).
- Xong khi: lint + `buildPrompts` chạy được trên 5 kịch bản mẫu (mỗi presenter một cái) mà không cần ảnh chân dung cho 4 presenter không phải `character`.

### 5.6 `scripts/new-video.mjs`
- Cờ mới: `--presenter character|guest|faceless|hands|product|auto`, `--format <reviewFormat>`, `--camera <cameraStyle>`, `--voice <id>`.
- Khung `script.json` thêm: `presenter`, `reviewFormat`, `cameraStyle`, `voice`, `hookFormula` (gợi ý 3 id lâu chưa dùng), `ctaFormula` (gợi ý 3 id), `guest`/`faceless` khi cần.
- `auto`: chọn presenter theo `presenterMix` + hợp sản phẩm; chọn `cameraStyle` hợp presenter và lâu chưa dùng; chọn giọng theo 4.6.
- Không chọn concept trang phục khi presenter không phải `character`.
- Xong khi: chạy `node scripts/new-video.mjs <slug-có-sẵn> --presenter hands` tạo khung hợp lệ (đây là lệnh local, không tốn credit).

### 5.7 `scripts/lib/lint.mjs`
- Kiểm tra id `presenter`, `reviewFormat`, `hookFormula`, `ctaFormula`, `cameraStyle` có trong catalog (id lạ → cảnh báo; chữ tự do cũ của `hookFormula` → bỏ qua để tương thích).
- Hook/CTA nhóm săn deal → bắt buộc có câu "mỗi tài khoản … giá khác nhau" trong thoại (lỗi).
- `title`/`caption`/`hookText`/`thumbnail.*` chứa "giá hời", "deal hời", "giá rẻ", "giá sốc", "giá hủy diệt" → lỗi.
- `writtenStyleWords` trong thoại → cảnh báo, gợi ý thay bằng văn nói.
- Mô tả cảnh (`scene`, `action`, `camera`, `setting`) chứa "điện ảnh", "cinematic", "4K", "studio", "xoá phông", "bokeh", "máy quay chuyên nghiệp" khi style khác `tvc`/`cinematic` → cảnh báo.
- Muse + presenter faceless khi chưa bật `museFacelessOk` → lỗi có hướng dẫn.
- Xong khi: test đơn vị cho từng luật (đúng + sai).

### 5.8 `scripts/lib/variety.mjs`
- Dấu vân tay thêm `presenter`, `reviewFormat`, `cameraStyle`, `voice`, `ctaFormula` (mọi style), `dealHook` (bool).
- Luật: `presenterRunMax`, `dealHookMax`, cảnh báo trùng `reviewFormat`/`cameraStyle`/`voice`.
- `node scripts/lint.mjs --recent` in thêm các cột mới và dòng "presenter đang thiếu so với presenterMix".
- Xong khi: test với `lich-dang.json` giả (fixture trong test, không sửa file thật).

### 5.9 `voice.config.mjs` + `scripts/voice.mjs`
- `voicePools`, `speedByPool` (4.6b); `voice.mjs` đọc `voiceover.voice` trước, rồi pool, rồi `byStyle`, rồi giọng nhân vật (giữ thứ tự cũ cho video cũ).
- Xong khi: `voice.mjs` ở chế độ in thử (nếu có `--dry-run`; nếu chưa có thì thêm) in đúng giọng sẽ dùng mà không gọi API.

### 5.10 `characters/vukay/character.mjs`, `characters/be-heo/character.mjs`
- Thêm `dialect`, `deliveryProfiles` (4.6a). Viết lại `voiceStyle`, `delivery`, `presence` bỏ chữ "chuyên nghiệp", "chỉnh chu", "điện ảnh".
- `catchphrases`: thêm 3–5 câu văn nói; giữ câu cũ hợp lệ.
- `settings`: bổ sung bối cảnh đời thường Việt Nam (phòng trọ, bếp nhỏ, chợ, ban công chung cư, quán ven đường).
- `dialect: 'nam'` cho cả hai nhân vật (đã chốt). `catchphrases` và `speakingStyle` viết theo văn nói miền Nam (xem 4.7). Kiểm tra `faceLock`, `body`, `concepts`, `outfitStyle` **không được đổi**: chỉ sửa phần giọng, cách nói, bối cảnh.

### 5.11 `docs/kich-ban.md`
- Mục 2: bảng style + bảng `presenter` + bảng `reviewFormat` (dẫn chiếu catalog).
- Mục 2b: kho hook (4.3) + ràng buộc nhóm săn deal.
- Mục 2c: chuyển thành "mạch nội dung theo `reviewFormat`", khung 20 giây hiện có giữ lại dưới tên `test_nhanh`.
- Mục 2e: diễn xuất tự nhiên kiểu người thật (theo 5.3).
- Mục 2g: thay toàn bộ "Góc quay Điện ảnh" bằng `cameraStyle` (4.5) + bối cảnh đời thường.
- Mục mới 2i (thoại văn nói, 4.7) và 2j (kết bài, 4.4).
- Mục 4 (`script.json`): ví dụ có trường mới.

### 5.12 Skill
- `lam-video-aff/SKILL.md`: bước chọn "người xuất hiện → cách review → hook → kết bài → kiểu quay → giọng" trước khi viết; bỏ mô tả cứng 2 nhân vật (đưa về "đọc `characters/*/character.mjs`"); thêm cờ mới của `new-video.mjs`.
- `auto-pipeline/SKILL.md` Bước 2: bỏ đoạn bắt buộc "3–4 nhịp đổi góc máy", "góc quay điện ảnh", mạch cố định Killer Proof/Bonus Wow; thay bằng "chọn công thức theo `lint.mjs --recent` + catalog, ưu tiên presenter đang thiếu". Cú pháp thêm `--presenter`. Bước 1 (research.md) giữ, nhưng thêm mục "3 câu văn nói mẫu về sản phẩm" để thoại bám vào.
  - Cổng kiểm định Bước 3: thêm tiêu chí "hình trông như quảng cáo AI (ánh sáng studio, xoá phông quá mức, da bóng nhựa)" → `needs_review`.
  - `--character auto` vẫn giữ, nhưng chỉ áp dụng khi presenter là `character`.
- `lam-nhieu-video-aff/SKILL.md`: khi làm nhiều video cho một sản phẩm, mỗi video khác presenter **hoặc** reviewFormat, và khác hook/kết bài.
- `them-link/SKILL.md`: không đổi, trừ việc research.md có thêm mục "Hợp presenter nào".
- `lam-nhieu-video-chot-don`, `lam-nhieu-video-tvc`, `dang-video`: không đổi trong đợt này.
- `AGENTS.md`: cập nhật bản đồ (catalog mới, template mới, trường `script.json` mới) — ngắn gọn.

### 5.13 Telegram (bắt buộc, giai đoạn 8)

Mục tiêu: người dùng forward link kèm hashtag để chọn người xuất hiện cho từng link, ví dụ `<link> #tay` hoặc `<link> #khach #san_deal`.

- **`vps-bot/src/parser.mjs`:**
  - Thêm hashtag presenter: `#nhanvat` → `character`, `#khach` → `guest`, `#khongmat` → `faceless`, `#tay` → `hands`, `#sanpham` → `product`. Tên không dấu, không trùng hashtag có sẵn (`#nam`, `#nu`, `#vukay`, `#beheo`, `#veo`…).
  - Thêm hashtag cách review dạng `#fmt-<id>` (vd `#fmt-san_deal`, `#fmt-mo_hop`) với `<id>` là `reviewFormat` trong catalog. Danh sách id hợp lệ lấy từ một hằng trong parser, khớp `creative-catalog.mjs` (parser chạy trên VPS và không import được code của repo, nên **chép danh sách id** và thêm test so khớp hai danh sách để không lệch).
  - Thêm các hashtag mới vào `DIRECTIVE_HASHTAGS_RE` để `cleanTitleHint` bỏ chúng khỏi tên sản phẩm gợi ý.
  - `parseDirectives` trả thêm `presenterHint`, `formatHint`; `extractTikTokItems` chuyển cả hai ra từng item (cả nhánh 1 link và nhiều link, kể cả hashtag nằm cuối tin áp dụng cho mọi link như `trailingGlobalDirectives` đang làm).
- **`vps-bot/src/telegram.mjs`:** đưa `presenterHint`, `formatHint` vào `payload` khi `enqueueJob`; thẻ job hiện thêm dòng "Người xuất hiện / Cách review" nếu có; cập nhật chữ hướng dẫn trong `/start` và `/help` (nếu có) liệt kê hashtag mới.
- **`vps-bot/src/db.mjs`:** không cần đổi bảng (payload là JSON). Kiểm tra `findDuplicateCreateVideo` không bị ảnh hưởng.
- **`scripts/worker.mjs → formatCreateVideoArgs`:** thêm `--presenter <id>` và `--format <id>` khi payload có; chỉ nhận id nằm trong danh sách hợp lệ (tránh chèn chuỗi lạ vào dòng lệnh).
- **`.agents/skills/auto-pipeline/SKILL.md`:** thêm `[--presenter …] [--format …]` vào cú pháp, mô tả và cách truyền sang `new-video.mjs`; `--presenter` được truyền thì **không** tự đổi, không có thì máy chọn theo `presenterMix`.
- **Test:** thêm test cho parser (hashtag đơn, nhiều link, hashtag cuối tin, hashtag lẫn trong tên sản phẩm) và cho `formatCreateVideoArgs`. Xem repo đã có thư mục test cho `vps-bot/` hay `scripts/` chưa (`ls`, `package.json → scripts.test`) và đặt test cùng chỗ với test hiện có.
- **Deploy (hỏi chủ kênh trước khi chạy, đây là thao tác lên server thật):** theo `docs/AGENT-CONTEXT.md` mục 6.2: `scp vps-bot/src/*.mjs …` rồi `systemctl restart affiliate-bot`; sau đó restart worker trên laptop (`npm run worker`) vì `worker.mjs` đổi. Agent làm xong code + test rồi **dừng và báo chủ kênh lệnh deploy cụ thể**, chỉ chạy khi chủ kênh bảo. Trong lúc restart bot, job đang chạy trên worker không bị mất (hàng đợi SQLite), nhưng nên chọn lúc không có job `running`.

## 6. Thứ tự thực hiện

| Giai đoạn | Việc | File | Kiểm tra |
|---|---|---|---|
| 1 | Catalog + chẩn đoán prompt (sửa chữ "điện ảnh/chuyên nghiệp", lỗi "lưu ý" ở clip cuối) | 5.1, 5.2 (coreRules), 5.3 | `npm test`, xem lại `prompts/clip-N.txt` của 1 video cũ bằng `node scripts/lint.mjs videos/<video>` |
| 2 | Thoại văn nói + kho hook/kết bài + luật săn deal | 5.2 (wordlists), 5.7, 5.11 (2b, 2i, 2j) | test lint mới |
| 3 | Kiểu quay + bối cảnh đời thường | 5.4, 5.10, 5.11 (2e, 2g) | snapshot prompt |
| 4 | Presenter `guest` / `hands` / `faceless` / `product` | 5.4, 5.5, 5.6, 5.7 | 5 kịch bản mẫu qua lint |
| 5 | Giọng đa dạng | 5.9, 5.10 | voice dry-run |
| 6 | Chống trùng các trục mới | 5.8 | test fixture |
| 7 | Cập nhật skill + AGENTS.md | 5.12 | đọc lại YAML frontmatter, `npm test` |
| 8 | Telegram: hashtag chọn presenter / cách review, truyền xuống worker và auto-pipeline | 5.13 | test parser + `formatCreateVideoArgs`; **dừng trước deploy, hỏi chủ kênh** |

Sau mỗi giai đoạn: chạy `npm test`, tóm tắt cho chủ kênh những gì đổi, **chưa commit**.

## 7. Nghiệm thu cuối (cần chủ kênh đồng ý vì tốn credit)

Đề xuất làm 5 video thử cho 1–2 sản phẩm đã `researched`, mỗi video một presenter:

1. `character` + `san_deal` + hook `deal_ba_con` + kết `chot_keo_mat` + `selfie_cam_tay` (Muse).
2. `guest` + `ke_chuyen` + hook `thu_nhan` + kết `ung_thi_bam` + `dien_thoai_dung_ban` (Muse).
3. `hands` + `mo_hop` + hook `thu_lien` + kết `de_san` + `pov_tay` + giọng pool `nam_am` (Flow).
4. `faceless` + `mot_ngay_dung` + hook `noi_dau` + kết `nhe_nhang` + `guong` + giọng `nu_nhe` (Flow).
5. `product` + `asmr` + hook `asmr_mo` + kết `asmr_cuoi` + `tu_tren_xuong` (Flow).

Tiêu chí xem `check.jpg` và video:
- Không còn ánh sáng studio / xoá phông điện ảnh / da bóng nhựa; trông như quay điện thoại.
- Không cắt cảnh dày; mỗi clip một cú quay liền.
- Thoại nghe như người nói chuyện (có *nè, nha, á…*), không có từ văn quảng cáo.
- `render.json → dialogue.ok === true` (thoại tự nhiên vẫn khớp kịch bản).
- Không vi phạm giá: không con số giá trên hình/chữ; video săn deal có câu "mỗi tài khoản một giá".
- 5 video khác nhau rõ khi xem liền.

## 8. Việc còn cần hỏi / báo chủ kênh trong lúc làm

Năm câu hỏi ban đầu đã được chốt (xem mục "Quyết định đã chốt" ở đầu file). Còn lại:

1. **Giọng nữ miền Nam của SaydiVoice** (mục 4.6b): nếu API không có, báo chủ kênh để chọn giải pháp (dùng giọng nữ trung tính tạm, hoặc để người nữ lồng tiếng bằng Flow khớp môi thay vì SaydiVoice).
2. **Mặt `guest` đổi mỗi video** là chủ ý; trong một video, khuôn mặt giữ nhờ khung cuối clip trước. Nếu thử 5 video ở mục 7 thấy mặt lệch giữa các clip thì báo để tính lại (ví dụ giới hạn `guest` ở video 1 clip).
3. **Deploy Telegram** (mục 5.13): luôn hỏi trước.
4. Muse với presenter `faceless`/`hands`/`product` đang tắt mặc định (`museFacelessOk: false`); chỉ bật khi chủ kênh xem thử 1 video và đồng ý.
