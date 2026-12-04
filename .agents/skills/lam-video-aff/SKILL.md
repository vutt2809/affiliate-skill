---
name: lam-video-aff
description: "Làm một video affiliate cho một sản phẩm TikTok Shop: viết kịch bản (hook mạnh, đúng phong cách, có nhân vật), tạo clip trên Google Flow chạy ngầm và tự xoay tài khoản, video thường để nhân vật nói bằng giọng Google Flow, video motion lồng giọng SaydiVoice, ghép phụ đề và nhạc. Người dùng gọi /lam-video-aff <slug|link> [style] [15|30s] [nhân vật] (Codex: $lam-video-aff …)."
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
  - **Nam — Vũ Kay (`vukay`, logo `assets/logo-nam.png`):** đẹp trai, vui nhộn, tếu táo, năng lượng cao.
  - **Nữ — Bé Heo (`be-heo`, logo `assets/logo-nu.png`):** xinh xắn, quyến rũ nhưng **nhịp nói nhanh gọn, lanh lợi, tươi tắn giàu năng lượng**, đôi tay liên tục giơ sát và thử trực tiếp sản phẩm trước ống kính (tuyệt đối không để nhân vật nói chậm hay đứng tạo dáng rề rà).
  Đọc `characters/<id>/character.mjs`: tính cách, sở thích, vóc dáng (`body`), thần thái (`presence`), tủ đồ `concepts`, giọng nói (`voiceStyle`, `delivery`). Ngoại hình, vóc dáng và thần thái tự vào prompt, không viết lại trong script.
- Trang phục: `new-video.mjs` đã chọn sẵn `concept` (kiểu dáng lâu chưa mặc nhất, hợp sản phẩm; docs/kich-ban.md mục 2): giữ nguyên, chỉ đổi khi rõ ràng không hợp sản phẩm / bối cảnh, và lấy ở đầu danh sách cuối `node scripts/lint.mjs --recent` (mỗi kiểu dáng một dòng; cùng concept hoặc cùng kiểu dáng khác màu trong 3 video gần nhất thì lint chặn). Sản phẩm là đồ mặc/đeo thì ghi thêm câu mô tả bộ đồ có chính sản phẩm vào `outfit`.
- Chạy `node scripts/lint.mjs --recent` xem các video gần đây. Style, hook, kiểu mở đầu tiêu đề, bối cảnh, câu kết, trang phục, concept phải khác các video đó (docs/kich-ban.md mục 2): cùng style 3 video liền thì lint chặn, không làm được video.
- Style: người dùng chỉ định, hoặc `auto` (chọn theo research.md, khác style của 2 video gần nhất). Thời lượng: 15 (1 clip) hoặc 30 (2 clip).
- Hook: chọn công thức trong docs/kich-ban.md mục 2, khác các video gần đây và các video trước của cùng sản phẩm.
- Style `tvc` (chỉ khi người dùng gọi rõ): quảng cáo chỉ quay sản phẩm, không nhân vật, không concept trang phục, lời bình ở `voiceover.segments` (SaydiVoice). Làm theo docs/kich-ban.md mục 7; trước hết kiểm tra `refImage` của sản phẩm là ảnh sạch chỉ có sản phẩm.

## 3. Viết kịch bản

1. `node scripts/new-video.mjs <slug> --style <style> --duration <15|30> --character <id>` tạo thư mục video và in đường dẫn.
2. Điền `script.json` theo [docs/kich-ban.md](../../../docs/kich-ban.md) mục 4–6 (`thumbnail`: luôn chọn mẫu nổi bật có tiêu đề lớn `tieu-de-lon` / `the-san-pham` / `san-pham-lon`, điền `headline` ngắn gọn gây dừng lướt với `*…*` tô màu nhấn, `badge` 2–3 từ gây chú ý như `"ĐANG ƯU ĐÃI"` / `"XEM NGAY"`, `points` nếu dùng `the-san-pham`, `at` chọn khung mặt + sản phẩm ấn tượng nhất, `name` khi `shortName` dài quá 6 từ): hook 2 giây đầu thật ấn tượng, phân cảnh, hành động, bối cảnh, góc máy, lời thoại `clips[].dialogue` để nhân vật nói bằng giọng Google Flow/Muse (mọi style trừ motion, để `voiceover.enabled: null`) hoặc `voiceover.segments` (chỉ style motion, SaydiVoice), `ctaArrow: true` (mũi tên đỏ nảy chỉ vào giỏ hàng cuối clip), `claims` có nguồn, `title`, `caption`, `hashtags`. Tất cả bằng tiếng Việt. `productVisual` lấy từ `visual` của sản phẩm.
3. `node scripts/lint.mjs <video>`: sửa đến khi hết `✖`. Cân nhắc cả `⚠`, nhất là các cảnh báo "Hook yếu / thiếu lực kéo / thiếu hookText". Đọc lại `prompts/clip-N.txt` xem prompt có hợp lý không.

### Hook, nhịp và chỗ nối (đọc [docs/kich-ban.md](../../../docs/kich-ban.md) mục 2b, 2c, 2d trước khi viết)

Viết kịch bản theo 3 điều này, không chỉ cho qua lint:
- **Hook mở đầu cực ấn tượng & tập trung sản phẩm ngay lập tức:** câu nói đầu ≤ 12 từ bật ngay khung 0.0s, vào thẳng nỗi đau/con số/cảnh báo/mâu thuẫn, **không mở bằng lời chào**; khung hình 0–2.5 giây bắt buộc đưa sản phẩm sát ống kính hoặc thao tác trực quan gây chú ý mạnh kèm biểu cảm cuốn hút; giây 2.5–7 chuyển góc **cận cảnh / macro đôi tay nhân vật mở, bấm, bóp, xoay hoặc test trực tiếp chi tiết thật của sản phẩm** (sản phẩm chiếm tâm điểm thị giác ≥ 50% thời lượng); ghi `hookText` ≤ 8 từ (`*…*` tô vàng).
- **Nhịp nhanh gọn & Chốt đơn cuối clip:** mỗi clip chia `action` và `camera` theo 2.5–3.5 giây một nhịp (cận mặt hook → macro tay test sản phẩm → trung cảnh trải nghiệm thật); clip 1 kết thúc ở câu/động tác **đang dở** (mở vòng), clip 2 mở bằng cận cảnh bằng chứng thực tế rồi đi tới CTA. **Cuối clip luôn bật thẻ Giỏ hàng 3D + mũi tên chuyển sắc (`ctaArrow: true`)**, nhân vật chỉ tay dứt khoát xuống góc dưới trái kêu gọi bấm giỏ hàng.
- **Chỗ nối:** copy nguyên văn `setting` sang mọi clip, cùng `concept`; clip 2 mở bằng đúng động tác dở của clip 1; lời thoại 26–36 từ mỗi clip 10 giây (Muse) để nói gần hết clip. Muse tự đính kèm khung hình cuối của clip trước cho clip sau.

Xong khi lint qua và 3 điều trên đã đúng.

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
- Clip Muse dài **10 giây**, video 10/20/30 giây (`--duration`), mỗi clip 18–32 từ lời thoại; Muse nói tiếng Việt khớp môi như Flow.
- Chưa đăng nhập Muse (`chưa đăng nhập` / `needs_login`): báo người dùng chạy `node scripts/muse.mjs login`, tự đăng nhập rồi đóng cửa sổ. Không dùng `MUSE_PASSWORD` trong `.env`, không nhập mật khẩu hay mã hộ.
- Muse không báo credit: lỗi `limit` thì dừng và báo người dùng, không thử vòng quanh. Muse hỏi lại thì script tự trả lời "tạo ngay" tối đa 2 lần.
- Soát `check.jpg` kỹ hơn: khuôn mặt có giống ảnh chân dung không (Muse hay làm trẻ hơn), có chữ hay logo lạ trên sản phẩm không.
- Style chỉ quay sản phẩm (`tvc`) và clip B-roll vẫn dùng Flow.

## 5. Soát

Xem `check.jpg` (6 khung hình) và `thumbnail.jpg`. Với video 2 clip, nhìn **kỹ khung ở giữa video (giây ~10, chỗ nối)**: nhân vật, trang phục, bối cảnh, ánh sáng có khớp hai bên không; lệch nhiều thì tạo lại **clip sau** (`make.mjs <video> --force-clips` tạo lại cả hai, hoặc `flow.mjs render <video> --clip 2 --force`). Khung đầu có dòng chữ hook to chưa, câu đầu có vào thẳng không:

- mặt nhân vật giống ảnh chân dung; màu tóc, tóc mái giống ảnh, kiểu buộc tóc đúng concept
- trang phục đúng concept (hoặc `outfit`), vóc dáng đúng `body` của nhân vật (đúng như mô tả trong character.mjs)
- Flow có làm đủ cảnh hook không (hay bỏ qua, vào thẳng cảnh nói): hook quan trọng mà thiếu thì viết bớt hành động rồi tạo lại clip
- sản phẩm giống ảnh tham chiếu
- không có chữ lạ, logo hay link do Flow vẽ
- logo kênh (`assets/logo.png`) che kín ngôi sao Gemini góc dưới phải; Flow đổi vị trí ngôi sao thì chỉnh `assemble.logo` (x, y, size) trong `affiliate.config.mjs`
- phụ đề không che mặt hay sản phẩm
- ảnh bìa: khung hình rõ mặt và sản phẩm, không nhắm mắt; tiêu đề và tên sản phẩm đọc được, không che mặt, ảnh sản phẩm đúng sản phẩm; logo nhỏ che kín ngôi sao Gemini. Mẫu và màu ảnh bìa tự xoay vòng cho khác các video gần đây (`render.json` → `thumbnail`). Chưa đẹp thì sửa `thumbnail` trong script.json (đổi `at`, `name`, hoặc chọn `layout`/`palette`) rồi `node scripts/assemble.mjs <video> --thumbnail-only` (không ghép lại video, giữ mẫu cũ); thêm `--new-look` để máy chọn mẫu/màu khác

Clip hỏng thì `node scripts/flow.mjs render <video> --clip N --force` rồi `node scripts/make.mjs <video> --skip-flow`.

## 6. Báo lại và dọn

Báo: đường dẫn video, thời lượng, style, nhân vật, hook, tài khoản Flow đã dùng (`flow.json`), số ký tự SaydiVoice đã dùng. Gợi ý `/dang-video` để lên lịch. Chạy `npm run cleanup` để chắc chắn không còn Chrome hay thư mục tạm sót lại.
