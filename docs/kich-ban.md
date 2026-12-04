# Viết kịch bản video affiliate

Tài liệu cho AI khi viết `videos/<slug>/script.json`. Luật cứng (từ cấm, cấm link, CTA, CORE RULES) nằm ở [rules.config.mjs](../rules.config.mjs) và được `scripts/lint.mjs` soát tự động. Tài liệu này hướng dẫn phần sáng tạo.

## 1. Tìm hiểu sản phẩm trước: `products/<slug>/research.md`

Không viết kịch bản khi chưa có research.md. Đọc `page.txt` (chữ trên trang), `data.txt` (dữ liệu nhúng, thường có review và thông số), `meta.json`, và xem `screenshot.jpg` cùng `images/`. Sau đó viết research.md theo khung sau:

```markdown
# <Tên sản phẩm ngắn gọn>
- Link: <affiliateUrl> · Giá: <giá> · Đã bán: <số> · Đánh giá: <sao> (<số review>)
- Ngoại hình (để mô tả cho Flow): <màu, chất liệu, hình dáng, chi tiết nhận diện>
- Ảnh tham chiếu tốt nhất: images/NN.jpg (sản phẩm rõ, nền sạch, đủ chi tiết)

## Ai mua
<1–3 chân dung cụ thể: tuổi, hoàn cảnh, lúc nào họ nghĩ tới sản phẩm>

## Vì sao họ cần (nỗi đau → khoảnh khắc cần)
- <nỗi đau cụ thể, có cảnh đời thường>  → <khoảnh khắc sản phẩm giải quyết>

## Rào cản mua và cách gỡ
- <ngại gì: giá, chất lượng, kích thước…> → <bằng chứng từ trang/review>

## Điểm "aha" (cái khiến người xem dừng lướt)

## Claim được phép nói (kèm nguồn)
- "<claim>" — nguồn: mô tả / thông số / review #n

## Review thật đáng dùng (khen và chê)
## Nhân vật hợp: <id> vì <lý do> · Style hợp: <style> vì <lý do>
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

**Trang phục**: mỗi video chọn một concept trong `concepts` của `characters/<id>/character.mjs` và ghi khoá vào `concept`. Concept là trọn bộ: trang phục, kiểu tóc, trang điểm. `new-video.mjs` tự chọn sẵn concept: kiểu dáng lâu chưa mặc nhất, hợp sản phẩm (so `fits` với tên và ngành hàng), mỗi video trong một lần chạy một kiểu dáng; giữ nguyên trừ khi rõ ràng không hợp sản phẩm / bối cảnh / vai, đổi thì lấy ở đầu danh sách `node scripts/lint.mjs --recent` (mỗi kiểu dáng một dòng, lâu chưa mặc nhất trước). Concept cùng `family` là một kiểu may nhiều màu (`tre-vai-om-*` 17 màu, `tweed-hai-day-*` 11 màu): người xem thấy là một bộ, nên máy xoay vòng theo kiểu dáng; cùng concept hoặc cùng kiểu dáng trong 3 video gần nhất thì lint chặn, trong 10 video thì cảnh báo. Thêm một kiểu nhiều màu thì đặt cùng `family` cho các màu. Tủ đồ của nhân vật chia nhóm công sở, buổi tối, dạo phố, thể thao, ở nhà, du lịch, và theo `outfitStyle` (phong cách, bảng màu, thứ cần tránh). Hướng chung: xinh đẹp, sexy nhẹ mà vẫn sang (ôm dáng, mỗi bộ một điểm gợi cảm: vai, eo hoặc chân), không hở hang vì Flow chặn prompt gợi cảm và TikTok hạn chế đề xuất. Sản phẩm là đồ mặc/đeo thì vẫn chọn concept (lấy tóc + trang điểm) và ghi câu mô tả bộ đồ có chính sản phẩm vào `outfit`; `outfit` chỉ thay phần quần áo. Thần thái chung (`presence`: ánh mắt, nụ cười, dáng, ánh sáng, khung hình khoe trọn bộ đồ) tự thêm vào mọi prompt.

## 2b. Hook mạnh (giây 0–2): người lướt có dừng lại không?

Người xem quyết định ở **1–2 giây đầu**, thường đang tắt tiếng. Hook gồm 3 thứ phải khớp nhau: **hình khung đầu**, **câu nói đầu tiên**, **dòng chữ to `hookText`** (hiện 2,8 giây đầu).

Quy tắc cứng (lint cảnh báo khi vi phạm, `hookIssues` trong scripts/lib/lint.mjs):
1. **Nói ngay từ khung hình đầu**, vào thẳng điều gây tò mò. Không chào ("anh em ơi", "xin chào", "hôm nay mình review…"): chào để sau, hoặc xen vào giữa câu.
2. **Câu đầu ≤ 12 từ** và có ít nhất một **lực kéo**: một con số/giá cụ thể, một câu hỏi chạm nỗi đau, một lời cảnh báo/phủ định ("đừng…", "sai lầm…"), một mâu thuẫn ("rẻ vậy mà…"), hoặc một lời hứa nhỏ có thật ("xem 10 giây là hiểu").
3. **`hookText` ≤ 8 từ**, đọc một mình vẫn hiểu, *…* tô vàng cụm quan trọng nhất. Cùng ý với câu nói đầu nhưng khác chữ (không lặp y nguyên).
4. **Khung hình đầu phải có chuyển động hoặc sản phẩm** (tay đưa sản phẩm sát ống kính, cận mặt, đồ vật rơi/đổ): không mở bằng cảnh tĩnh, không mở bằng lời chào mỉm cười.

**Công thức hook** (chọn 1, mỗi biến thể của cùng sản phẩm dùng công thức khác nhau). Ví dụ viết cho Vũ Kay:
| # | Công thức | Câu nói đầu (ví dụ) | `hookText` |
|---|---|---|---|
| 1 | KẾT QUẢ trước | "Bàn làm việc của mình, từ ba ổ chen nhau thành bốn ổ có công tắc riêng." | `Bàn gọn trong *10 giây*` |
| 2 | CON SỐ / GIÁ gây sốc | "Chưa tới bốn chục nghìn mà có bốn ổ cắm và hai cổng USB?" | `Chưa tới *40 nghìn*?` |
| 3 | NỖI ĐAU cụ thể (câu hỏi) | "Cây mới thay chậu mà héo đọt thì sao?" | `Cây héo đọt? *Làm gì?*` |
| 4 | CẢNH BÁO / PHỦ ĐỊNH | "Đừng thay chậu cho cây khi chưa làm bước này." | `Đừng thay chậu *vội*` |
| 5 | HÀNH ĐỘNG hoặc ÂM THANH bất ngờ | (khung đầu: tay đổ bột vào nước, nói luôn) "Nhìn cái này đổ vào nước…" | `Nhìn *kỹ* nhé` |
| 6 | SO SÁNH trực quan | "Bên trái gói cũ, bên phải gói này, khác ở đâu?" | `Khác ở *đâu*?` |
| 7 | TÒ MÒ (mở vòng, đóng ở clip sau) | "Có một chi tiết trên cái ổ cắm này ít ai để ý." | `Chi tiết *ít ai để ý*` |
| 8 | POV: người xem là nhân vật | "Bạn vừa thay chậu xong, sáng hôm sau cây rũ hết lá." | `POV: *cây rũ lá*` |

Hook yếu hay gặp, tránh: lời chào dài, "Hôm nay mình giới thiệu…", đọc tên sản phẩm ngay câu đầu, khoe tính năng chung chung ("chất lượng cao, tiện lợi"), câu đầu không có gì để tò mò. **Tự thử:** che hình, chỉ đọc `hookText` + câu đầu: nếu mình lướt qua được thì viết lại.

Hook vẫn phải đúng sự thật (chỉ nói điều có trong `claims`) và qua lint (không từ cấm, không link).

## 2c. Giữ chân người xem: nhịp cho video 20–30 giây

Khung cho video 20 giây (2 clip × 10 giây); video 30 giây thêm một nhịp "bằng chứng" ở giữa:
| Giây | Việc | Ghi chú |
|---|---|---|
| 0–2.5 | **Hook bùng nổ + Sản phẩm sát ống kính** (mục 2b) | câu ≤ 12 từ bật ngay khung 0.0s, nhân vật đưa sát sản phẩm vào gần camera hoặc thao tác trực quan gây tò mò, `hookText` nảy trên đầu |
| 2.5–7 | **Cận cảnh / Macro đôi tay test sản phẩm** | bắt buộc có góc quay sát bàn tay mở, bấm, bóp, xoay hoặc thử trực tiếp chi tiết thật của sản phẩm (chiếm ≥ 50% thời lượng thị giác) |
| 7–10 | **Mở vòng cuối clip 1** | trung cảnh hào hứng, câu nói dở để nối mượt sang clip 2 |
| 10–15.5 | **Bằng chứng thực tế / Cận cảnh chi tiết ăn tiền** | cảnh cận sản phẩm đang hoạt động hiệu quả kèm con số thật từ `claims` |
| 15.5–20 | **Giá hời + Chốt Giỏ hàng** | trung cảnh rạng rỡ nhắc giá + chỉ tay dứt khoát xuống góc dưới bên trái (thẻ Giỏ hàng 3D tự trượt ra) |

- **Đổi góc máy hoặc động tác sau mỗi 3–4 giây** (trung cảnh → cận cảnh → tay chỉ), không để nhân vật đứng yên nói cả clip. Mô tả trong `action` theo từng khoảng giây ("0–3 giây…, 3–7 giây…").
- **Câu ngắn, nhịp nhanh, một ý mỗi câu.** Cắt mọi chữ không mang thông tin. Số viết bằng chữ.
- **Cảm xúc thật đúng chỗ** (ngạc nhiên khi nói giá, hào hứng khi cho xem chi tiết): ghi vào `action`.
- **Một lời hứa nhỏ ở đầu, trả lời ở cuối**: câu hỏi hook được trả lời ở clip 2.
- Cuối video không kết kiểu chào tạm biệt: câu cuối là CTA giỏ hàng, rồi dứt.

## 2d. Nối hai clip liền mạch (clip 1 → clip 2)

Mỗi clip do một lần tạo riêng, nên chỗ nối dễ lộ: đổi bối cảnh, ánh sáng, trang phục, tư thế. Cách làm:
1. **Một bối cảnh, copy nguyên văn `setting` sang mọi clip** (cùng ánh sáng, cùng đồ vật trên bàn); chỉ đổi góc máy trong `camera`.
2. **Clip 1 kết thúc giữa chừng**: nhân vật đang nói dở hoặc đang làm dở một động tác ở giây 8–10; **clip 2 mở đầu bằng đúng động tác/câu đó** ("0–2 giây: tiếp tục xoay chiếc ổ cắm đang cầm…"). Câu cuối clip 1 là vế đầu, câu đầu clip 2 là vế sau.
3. **Cùng trang phục (`concept`), kiểu tóc, vị trí sản phẩm** giữa các clip. Không viết "chuyển sang", "cắt cảnh".
4. **Nói gần hết clip**: lời thoại 26–36 từ mỗi clip 10 giây (Muse nói ~3 từ/giây) để không có quãng lặng ở chỗ nối.
5. **Với Muse, máy tự làm phần khó nhất**: khung hình cuối của clip trước được đính kèm cho clip sau kèm lệnh "mở đầu bằng đúng khung hình này, diễn tiếp như một cú máy liên tục" (`clips/last-frame-N.jpg`). Vì vậy phải tạo clip theo thứ tự 1, 2, 3 (clip sau cần clip trước); `make.mjs` đã làm đúng thứ tự.
6. Soát `check.jpg` ở khung giữa video (giây ~10): nhân vật, trang phục, bối cảnh, ánh sáng có khớp hai bên chỗ nối không. Lệch thì tạo lại **clip sau** (`flow.mjs render <video> --clip 2 --force` hoặc `make.mjs … --force-clips`), không tạo lại clip trước.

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
  "title": "Góc đồ nghề gọn gàng sau giờ code",   // ≤100 ký tự, dùng làm tiêu đề YouTube
  "hookFormula": "câu hỏi chạm nỗi đau",
  "hookText": "Bàn gọn trong *10 giây*",     // dòng chữ to hiện ~3 giây đầu: ≤ 8 từ, *…* tô vàng (mục 2b)
  "concept": "tre-vai-thanh-lich",          // khoá trong character.concepts: trang phục + kiểu tóc + trang điểm
  "outfit": "",                             // để trống = đồ của concept; ghi câu mô tả khi nhân vật mặc chính sản phẩm
  "productVisual": "Hộp đựng đồ nghề Kapusi Japan màu cam phối đen, 3 khay phân tầng",
  "clips": [
    {
      "hook": "Cận cảnh gương mặt nhân vật nhìn quanh góc phòng…",   // chỉ clip 1
      "scene": "Góc nhỏ bình yên sau chuỗi ngày bừa bộn — …",
      "action": "Nhân vật ngồi bệt dưới sàn gỗ, mỉm cười xếp từng chiếc cờ lê…",
      "setting": "Phòng khách nhỏ ấm cúng, nắng vàng buổi chiều qua cửa sổ (warm golden hour glow)…",
      "camera": "Góc máy cận chuyển động mượt từ đôi tay sang nụ cười. Màu phim hoài niệm.",
      "dialogue": "Mọi người có bao giờ… Bấm vào giỏ hàng để mua ngay nha!"    // video thường: nhân vật nói bằng giọng Flow
    }
  ],
  "voiceover": {                            // chỉ style motion (lồng SaydiVoice)
    "enabled": null,                        // null = theo voice.config.mjs (motion → bật)
    "voice": null,                          // null = giọng nhân vật / byStyle
    "segments": ["Mọi người ơi, nhìn cái hộp này đi!", "[cười]", "…", "Bấm giỏ hàng liền đi!"]
  },
  "claims": [{"text": "3 khay phân tầng", "source": "mô tả sản phẩm"}],
  "caption": "Góc đồ nghề gọn gàng, tìm gì cũng thấy liền.",   // 1–2 câu ngắn (≤ 120 ký tự), KHÔNG chứa link. Bài đăng = caption + tên đầy đủ sản phẩm, không tiêu đề, không hashtag
  "hashtags": ["#donghe", "#reviewdogiadung", "#tiktokshop"],   // 4–6 tag: sản phẩm, công dụng/người dùng, nhóm hàng; không #fyp/#xuhuong; khác bộ của video trước. Kênh chỉ đăng hashtag cố định, bộ này vào hashtag-goi-y.md để người dùng tự thêm
  "thumbnail": {                            // ảnh bìa thumbnail.jpg: khung hình + ảnh và tên sản phẩm + logo nhỏ, KHÔNG tiêu đề (bỏ trống = tự chọn)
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

**Nếu clip làm bằng Muse** (`"provider": "muse"` trong script.json): mỗi clip 10 giây (video 10/20/30 giây), lời thoại 18–32 từ mỗi clip, nhân vật nói tiếng Việt khớp môi như Flow. Đừng viết tên nhân vật vào mô tả cảnh (máy tự thay bằng "nhân vật" vì Muse từng in tên lên sản phẩm). Muse hay làm khuôn mặt trẻ hơn ảnh chân dung: tả rõ tuổi và kiểu tóc trong `character.mjs`.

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
| 1 (0–10s) | Hook nói ngay + "nguyên bộ/nguyên hộp…" + điểm mạnh có nguồn | Nỗi đau: "Chị em nào đọc sách tới khuya mà mỏi mắt thì nghe em nè" · Cách dùng gây tò mò: "Ai muốn … vừa vừa thì …, còn ai muốn … thì …" · Đùa ý nhị đời thường · Câu cảnh báo: "Đừng mua … khi chưa xem cái này" |
| 2 (10–20s) | Kể giá + "mỗi tài khoản thấy một mức giá khác nhau" (**không** nhắc giỏ hàng ở đây) | Thang giá: "Giá hôm nay không phải … đâu, không phải … luôn" · Quà tặng: "mua hôm nay còn tặng kèm …" (chỉ khi trang có) · So sánh: "ngoài tiệm … mà ở đây …" (chỉ khi có nguồn) |
| 3 (20–30s) | "Thấy giá chưa tới … thì săn liền" + lý do mua ngay có thật + **câu chốt giỏ hàng duy nhất** ("bấm vào giỏ hàng góc trái để mua ngay nha") | "ưu đãi chỉ trong hôm nay" · "freeship tận nhà" (chỉ khi trang có) · câu chốt công dụng / thương hiệu |

- **Kể giá theo giá thật.** Lint đọc giá bán (`price` trong products.json) và giá gốc (giá có gạch trên trang, `meta.json` `prices`), viết bằng số hay bằng chữ đều đọc được ("năm trăm", "một trăm ca", "99.000"):
  - mốc "chưa tới X" / "dưới X" thấp hơn giá bán: **lỗi**, vì người xem bấm vào sẽ thấy giá cao hơn lời nói;
  - mốc cao nhất của thang giá cao hơn giá gốc (hoặc hơn `priceLadder.maxTimesPrice` lần giá bán khi trang không có giá gốc): cảnh báo;
  - chưa biết giá thật (trang đọc ra "₫1"): cảnh báo, sửa giá bằng `links.mjs set <slug> price=…` hoặc bỏ đoạn kể giá.
- **Đùa ý nhị được**, nói bóng gió, không từ ngữ tình dục trực tiếp (Flow chặn prompt, TikTok hạn chế đề xuất); chỉ khi hợp sản phẩm, đồ tập hay gia dụng thì đùa chuyện đời thường. Từ cấm và claim có nguồn vẫn như mọi video.
- **Chỉ một câu nhắc giỏ hàng, ở cuối video** (người dùng chọn 23/11/2026; lint chặn khi nhắc từ 2 lần, `maxCartMentions` trong rules.config.mjs). Clip đã tạo mà lỡ có câu giỏ hàng thứ hai thì cắt bằng `clips[].endAfter: "<cụm cuối cùng được giữ>"`: bước ghép cắt clip ngay sau cụm đó, không tốn credit (`make.mjs <video> --skip-flow`).
- **Không nói "bán giá này không có đồng lời nào", "bán lỗ", "em là nhân viên của hãng"** (video mẫu có nói; claim không kiểm chứng được, lint chặn theo `forbidClaims`).
- **Cách kể giá (`offerFormula`) đổi giữa các video**: thang giá lùi dần · so với thứ quen thuộc ("chưa bằng ly trà sữa", chỉ khi giá thật đúng vậy) · quà kèm / freeship (chỉ khi trang có) · "ưu đãi chỉ trong hôm nay".
- **Không lặp khuôn.** Video mẫu dùng lại gần nguyên văn một kịch bản, đúng kiểu "video trùng lặp" kênh đã bị phạt. Ghi `hookFormula`, `offerFormula` (cách kể giá / ưu đãi), `ctaFormula` (kiểu câu chốt): lint cảnh báo khi trùng 3 video gần nhất. Mỗi video đổi cách nói cả câu kể giá.

**Bộ trang phục giữ nguyên cả 3 clip**: mỗi clip Flow tự vẽ lại nhân vật, tả trang phục bằng chữ thì màu và kiểu dễ lệch giữa các clip. `node scripts/outfit.mjs <video>` tạo `videos/<video>/outfit.jpg` từ concept / outfit (chỉ quần áo, giày, phụ kiện trên nền trắng, không người, chỉ đúng các món trong mô tả; 0 credit); soát rồi `--ok`. Ảnh đã duyệt đi cùng ảnh chân dung và ảnh sản phẩm vào mọi clip, prompt ghi "mặc đúng bộ trang phục trong ảnh tham chiếu bộ đồ". `chot_don` bắt buộc có ảnh này (`styleOptions.chot_don.outfitRef`); style khác có ảnh đã duyệt thì cũng dùng.

**Đoạn chèn (`tvcInserts`, 3 đoạn, mỗi đoạn 2–4 giây)**: 2 ảnh cảnh 9:16 (0 credit) và đúng 1 clip B-roll Flow (4 giây, 12 credit), rồi clip B-roll `dong-goi`, `cam-sat`, `day-chuyen`, `hero` (mục 7). `on` là 6–12 từ nguyên văn của câu cảnh đó minh hoạ. Không chèn lên câu hook (2–3 giây đầu phải thấy người dẫn) và câu chốt giỏ hàng (lúc mũi tên hiện); nên trùm một đoạn lên chỗ nối giữa hai clip. Lint cảnh báo khi ít hơn 3 hoặc nhiều hơn 5 đoạn.

**Ảnh cảnh cho đoạn chèn** (`links.mjs scene-image <slug> "<cảnh>" …`): từ ảnh sạch (mặc định `refImage`), Google Flow tạo ảnh khung dọc 9:16 đặt đúng sản phẩm vào cảnh mô tả (0 credit) → `images/scene-N.jpg`. Đổi kiểu cảnh giữa các video: **hero** (bục gỗ giữa rừng, bàn gỗ cạnh nguyên liệu, kệ spa), **không gian** (sản phẩm lơ lửng giữa nền tối có đốm sáng), **macro** (cận một chi tiết: nút, khe, chất liệu), **dùng thật** (đặt đúng chỗ dùng trong nhà: kệ sách, bếp, đầu giường; sản phẩm có app thì màn hình điện thoại đang mở app, không chữ). Đoạn chèn ảnh dùng ảnh này: phủ kín khung, zoom/trượt mượt. Ảnh vuông nền trắng thì hiện thành ô ảnh trên nền mờ, trông như dán (lint cảnh báo); ảnh nền trắng chỉ dùng cho ảnh bìa và ảnh tham chiếu Flow. Soát nhãn ảnh cảnh như ảnh làm sạch rồi mới `image-set … state=sach`.

**Ảnh sạch** (`products/<slug>/images.json`, lệnh `links.mjs images | image-set | crop | clean-image`): `sach` dùng ngay; `cat-duoc` thì `crop` ra `images/clean-<tên>.jpg`; `ban` thì `clean-image` làm sạch trên Google Flow (chế độ tạo ảnh Nano Banana, 0 credit, ảnh 1024×1024) thành `images/ai-clean-<tên>.jpg` trạng thái `ai-chua-soat`. Ảnh AI phải soát với ảnh gốc (hình dáng, màu, số lượng, logo, chữ trên nhãn) rồi mới đặt `sach`; sai thì xoá.

