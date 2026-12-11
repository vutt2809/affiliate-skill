// =============================================================================
//  LUẬT NỘI DUNG
//  `node scripts/lint.mjs <video>` soát script.json theo file này TRƯỚC khi gửi lên Google Flow
//  (kịch bản phạm luật thì không tạo video, không tốn credit). Sửa file này là có tác dụng ngay.
// =============================================================================

export default {
  // Cấm đường link / tên miền / mã giảm giá trong video: hình, lời thoại, phụ đề, prompt.
  // (Link affiliate chỉ được nằm trong mô tả bài đăng, xem captionLink.)
  forbidLinkInVideo: true,

  // Cấm Flow vẽ chữ trong khung hình (Flow hay vẽ chữ sai). Phụ đề do bước ghép video chèn sau.
  forbidOnScreenText: true,

  // Từ ngữ cấm trong lời thoại, phụ đề, caption (so khớp không phân biệt hoa thường).
  // Lý do: quảng cáo tuyệt đối hoá / cam kết sai sự thật dễ bị nền tảng gỡ và vi phạm luật quảng cáo.
  forbidWords: [
    'tốt nhất', 'số 1', 'số một', 'rẻ nhất', 'đỉnh nhất', 'duy nhất', 'nhất thị trường',
    '100%', 'cam kết', 'bảo đảm', 'đảm bảo hiệu quả', 'chữa khỏi', 'chữa bệnh', 'trị dứt điểm',
    'vĩnh viễn', 'không tác dụng phụ', 'hàng chính hãng 100%', 'giảm cân cấp tốc',
    // Ép mua bằng khan hiếm / giá tuyệt đối (hook săn deal chỉ được nói "giá hời", "deal hời" chứ không hứa các điều này):
    'giá sốc nhất', 'giá hủy diệt', 'xả kho', 'chỉ hôm nay', 'sắp hết hàng', 'hết hàng đến nơi', 'bán chạy nhất',
  ],

  // Không có lời lẽ đưa người dùng ra khỏi nền tảng TikTok (TikTok hạ/gỡ video dẫn ra ngoài):
  // cấm trong lời thoại, phụ đề, caption, title. Chỉ hướng người xem tới giỏ hàng.
  forbidOffPlatform: [
    'link ở bio', 'link trong bio', 'link bio', 'mô tả video', 'link dưới mô tả', 'bấm link',
    'zalo', 'facebook', 'messenger', 'inbox', 'ib', 'nhắn tin cho mình', 'gọi điện', 'số điện thoại', 'hotline',
    'shopee', 'lazada', 'tiki', 'website', 'web của shop', 'google', 'youtube', 'instagram', 'telegram',
    'ra cửa hàng', 'mua ngoài', 'kênh khác',
  ],

  // Câu sáo rỗng AI hay lặp (lấy từ app affiliate cũ): cấm hẳn.
  bannedPhrases: [
    'đỉnh của chóp', 'thứ tôi ước biết sớm hơn', 'tôi đã tốn bao nhiêu tiền', 'không cần giải thích thêm',
    'nâng tầm cuộc sống', 'hồ sơ công bố', 'xuất hóa đơn công ty', 'giấy tờ',
  ],

  // Từ văn viết / văn quảng cáo: người thật nói chuyện không dùng. Lint chỉ CẢNH BÁO trong lời thoại
  // (docs/kich-ban.md mục 2i): thay bằng văn nói (nè, nha, á, luôn, thiệt…).
  writtenStyleWords: [
    'trải nghiệm', 'sở hữu', 'vượt trội', 'vượt mong đợi', 'hoàn hảo', 'tối ưu', 'đáng kinh ngạc', 'tinh tế',
    'mang lại', 'giải pháp', 'chất lượng cao', 'thiết kế sang trọng', 'công năng', 'ấn tượng',
  ],

  // Chữ hứa hẹn về giá chỉ được NÓI trong thoại (kèm câu "mỗi tài khoản một mức giá"), không được lên
  // tiêu đề, caption, hookText, ảnh bìa: nằm ngoài ngữ cảnh đó dễ bị coi là giá gây hiểu lầm.
  displayPriceHypeWords: ['giá hời', 'deal hời', 'giá rẻ', 'giá sốc', 'giá hủy diệt', 'giá tốt nhất'],

  // Người dùng chọn 23/11/2026 (học từ video mẫu nhưng không làm theo):
  //  - không thẻ tên / bảng tên trên người nhân vật: dễ thành giả danh nhân viên của hãng;
  //  - không nói "bán giá này không có đồng lời nào" / bán lỗ: claim không kiểm chứng được.
  // So khớp trên chữ CÓ dấu (không bỏ dấu, để "tiền lời" không trùng "tiện lợi"), không phân biệt hoa thường.
  forbidVisual: ['thẻ tên', 'thẻ nhân viên', 'bảng tên', 'name tag', 'dây đeo thẻ', 'thẻ đeo'],
  forbidClaims: ['đồng lời', 'tiền lời', 'không có lời', 'không lấy lời', 'không lời', 'bán lỗ', 'nhân viên của hãng', 'nhân viên chính hãng', 'người của hãng'],

  // Tuyệt đối KHÔNG đưa đoạn "lưu ý / điểm trừ / nhược điểm / chê / ai không nên mua" vào kịch bản video:
  // sản phẩm đã qua lọc chất lượng ở bước them-link thì vào video CHỈ khen sản phẩm, nêu điểm hay và điều bất ngờ.
  forbidNegativeCaveats: [
    'lưu ý', 'điểm trừ', 'nhược điểm', 'điểm yếu', 'điểm chê', 'chỗ chê', 'bị chê', 'chê ở chỗ',
    'điểm hạn chế', 'hạn chế là', 'không nên mua', 'ai không nên', 'đừng mua nếu',
    'cân nhắc trước khi', 'cân nhắc kỹ trước khi', 'hơi dở', 'khá dở', 'hơi tệ', 'kém chất lượng',
    'mỗi tội', 'tiếc một chỗ', 'tiếc là', 'trừ một chỗ',
  ],

  // Quy tắc viết gọn sắc, nói TRỰC TIẾP vào sản phẩm — không lan man, không kể việc đi test/review, không dặn dò mua hàng:
  copywriting: {
    maxTitleChars: 75, //       cứng: tiêu đề gọn sắc (lý tưởng 6–13 từ, ≤ 65 ký tự)
    warnTitleChars: 65, //      cảnh báo nếu tiêu đề > 65 ký tự
    maxTitleWords: 15, //       cảnh báo nếu tiêu đề > 15 từ
    maxCaptionChars: 100, //    cứng: caption TikTok đúng 1 câu ngắn sắc gọn (lý tưởng ≤ 80 ký tự)
    warnCaptionChars: 85, //    cảnh báo nếu caption > 85 ký tự
    // Cấm mở đầu bằng kiểu kể hành động quay/test/review ở title & caption (phải nói thẳng vào sản phẩm & điểm hay):
    forbidMetaOpeners: [
      'test', 'test thử', 'rót test', 'bóc thử', 'lột thử', 'xịt thử', 'tán thử', 'chấm thử',
      'kéo thử', 'gõ thử', 'nhấc thử', 'pha thử', 'bật thử', 'đập thử', 'đếm thử', 'cân thử',
      'đo thử', 'vặn thử', 'thử kiểm chứng', 'kiểm chứng', 'soi kỹ', 'soi độ', 'review',
      'mở hộp', 'đập hộp', 'xem test', 'cầm thử',
    ],
    // Cấm câu dặn dò mua hàng / phân loại lan man trong title, caption, hookText, thumbnail & lời thoại:
    forbidRamblingAdvice: [
      'nhớ chọn', 'nhớ soi', 'nhớ coi', 'nhớ kiểm tra', 'coi chừng', 'kẻo mua nhầm',
      'chọn nhầm', 'chọn đúng phân loại', 'đúng phân loại', 'đúng cỡ', 'đúng kích thước',
      'trước khi mua', 'xem đúng phân loại', 'xem đúng cỡ', 'đủ cả tờ', 'nhớ đặt đủ',
    ],
  },

  // Mọi claim về sản phẩm (công dụng, thông số, số liệu) phải có nguồn trong research.md
  // (trường claims[].source trong script.json).
  claimsOnlyFromProductPage: true,

  // Số lần tối đa lời thoại nhắc "giỏ hàng" (người dùng chọn 23/11/2026: chỉ chốt 1 lần, ở cuối video).
  // Phần lời bị cắt bằng clips[].endAfter không tính.
  maxCartMentions: 1,

  // CTA cho phép ở cuối video (lời thoại/phụ đề). Cần ít nhất 1 câu chứa một trong các cụm này.
  allowedCta: ['giỏ hàng', 'bấm vào giỏ hàng để mua ngay', 'giỏ hàng ở góc trái màn hình'],

  // Link affiliate trong mô tả bài đăng theo nền tảng.
  //   TikTok không cho link bấm được trong caption → false (dùng giỏ hàng / Showcase / bio).
  captionLink: {tiktok: false, youtube: true, facebook: true, instagram: false},

  // Đánh dấu nội dung tạo bằng AI khi đăng (TikTok: video_made_with_ai, YouTube: containsSyntheticMedia).
  aiLabel: true,

  // Tốc độ lời thoại tiếng Việt (từ/giây) để kiểm tra lời thoại có vừa thời lượng không.
  wordsPerSecond: [2.6, 4.6],
  // Lời thoại nhân vật nói trong clip Flow (giọng Flow, khớp môi) chậm hơn giọng đọc AI:
  // mỗi clip 15 giây nên khoảng 30–48 từ, quá nhiều thì Flow nói vội hoặc cắt câu.
  flowDialogueWordsPerSecond: [1.8, 3.2],
  // Riêng từng style (thay cho dòng trên). chot_don: người dẫn chốt đơn nói nhanh như livestream
  // (video mẫu ~4,7 từ/giây), clip 10 giây khoảng 32–45 từ. Chỉnh lại sau khi thử thật trên Flow.
  flowDialogueWordsPerSecondByStyle: {chot_don: [3.2, 4.5]},
  // Riêng từng nguồn clip (khi style không có mức riêng): Muse nói khoảng 3 từ/giây trong clip 10 giây
  // (26–39 từ mỗi clip; riêng clip cuối tối thiểu 28 từ để không dư khoảng lặng dễ sinh cười cuối clip).
  flowDialogueWordsPerSecondByProvider: {muse: [2.6, 3.9]},
  // Riêng từng model Google Flow: Veo 3.1 (clip 8 giây) nói nhanh gọn ~20–28 từ/clip (2.2–3.6 từ/giây).
  flowDialogueWordsPerSecondByModel: {'veo-fast': [2.2, 3.6], 'veo-lite': [2.2, 3.6]},
  museLastClipMinWordsPerSecond: 2.8,

  // Hook (câu nói đầu tiên + hookText của video): phải RÕ SẢN PHẨM NGAY GIÂY ĐẦU và LÔI CUỐN (tích cực, bất ngờ).
  // Lint cảnh báo mở đầu khó hiểu (không nhắc tên sản phẩm, dùng đại từ mơ hồ "loại này/chỗ này"),
  // lời chào dài dòng hoặc khen sáo rỗng; đồng thời cấm cứng mọi đoạn "điểm trừ / lưu ý / nhược điểm" (forbidNegativeCaveats).
  hook: {
    maxWords: 20, // câu đầu dài hơn bấy nhiêu từ thì cảnh báo (12–18 từ gọn đẹp: đủ gọi rõ tên sản phẩm + tình huống cuốn hút)
    maxHookTextWords: 9, // dòng chữ hook hiện to ở đầu video (≤ 9 từ, bắt buộc rõ tên/loại sản phẩm)
    weakOpeners: ['anh em ơi', 'xin chào', 'chào mọi người', 'chào các bạn', 'các bạn ơi', 'mọi người ơi', 'hôm nay mình', 'hôm nay em', 'mình xin giới thiệu', 'giới thiệu với', 'hello'],
    // Mở đầu chung chung: cảnh báo nếu câu đầu không kèm câu hỏi, con số hay sự đối lập cụ thể.
    genericOpeners: ['sản phẩm này', 'cái này', 'em này', 'món này', 'review', 'test thử', 'đây là', 'mình mới mua', 'em mới mua'],
    // Đại từ mơ hồ thay cho tên sản phẩm ở câu đầu (gây khó hiểu khi không có từ khóa tên sản phẩm đi kèm).
    vaguePronouns: ['loại này', 'cái này', 'chỗ này', 'cục này', 'món này', 'em này', 'sản phẩm này', 'đồ này', 'thứ này'],
    // Cụm khen chung chung / sáo rỗng không nên dùng ở câu mở đầu (thay bằng bằng chứng trực quan, con số hoặc điều bất ngờ thật).
    genericPraise: ['rất tốt', 'tiện lợi', 'đáng mua', 'chất lượng cao', 'rất đẹp', 'siêu đẹp', 'xịn lắm', 'ngon lắm', 'ổn áp lắm', 'tuyệt vời', 'cực kỳ tốt'],
    // Câu đầu cần ít nhất một "lực kéo": câu hỏi, con số, sự bất ngờ, tình huống đời thật, bài test trực tiếp.
    triggers: ['bất ngờ', 'không ngờ', 'ngỡ ngàng', 'hết hồn', 'giật mình', 'cực đã', 'thay vì', 'bí mật', 'ai cũng', 'tại sao', 'vì sao', 'bao giờ', 'có bao giờ', 'thử', 'quên', 'khoan', 'tưởng', 'nhưng', 'mà lại', 'đo thử', 'cân thử', 'so với', 'khác hẳn', 'bỏ ngay', 'thèm', 'ngại', 'lười', 'sợ', 'bực', 'khó chịu', 'đau', 'mỏi', 'tối om', 'bỏ qua', 'xem', 'coi', 'soi', 'đếm thử', 'bóc thật', 'tận tay', 'như hình', 'mê luôn', 'đã mắt', 'êm ru', 'sạch bong'],
    // Từ/cụm tạo "lực móc" thật cho hookText & thumbnail.headline (nói thẳng điểm hay/bất ngờ, tránh kiểu tên sản phẩm khô khan như Shopee).
    hookTextPull: [
      'bất ngờ', 'không ngờ', 'ngỡ ngàng', 'hết hồn', 'giật mình', 'cực đã', 'đã mắt', 'mê luôn', 'cực thích',
      'cực sang', 'siêu sang', 'siêu gọn', 'siêu mịn', 'siêu êm', 'siêu sạch', 'siêu sáng', 'siêu đậm',
      'sạch bong', 'sáng rực', 'sáng bừng', 'bật sáng', 'tan ngay', 'êm ru', 'chắc tay', 'sắc nét', 'thơm dịu',
      'thơm đậm', 'mát rượi', 'mịn da', 'dán là sang', 'cầm là mê', '5 giây', '3 giây', '1 chạm', 'một chạm',
      'tự gạt', 'tự ngắt', 'chống nước', 'chống tràn', 'không chói', 'không lem', 'không rát', 'không nhấc',
      'không đổ', 'không thấm', 'không gãy', 'không tan', 'khỏi lem', 'khác hẳn', 'bí mật', 'vì sao', 'tại sao',
      'thật', 'thử', 'soi', 'lên tay', 'tận tay', 'ngoài đời', 'cả phòng', 'cỡ nào', 'có đáng', 'có bền',
      'có sáng', 'có đủ', 'có như hình', 'như hình', 'có thật', 'sợ', 'tưởng', 'đừng', 'khoan', 'bỏ ngay',
    ],
    // Câu kiểu văn quảng cáo / tờ rơi hoặc câu hỏi rỗng quá nhạt không tạo xung đột/tò mò thật.
    brochurePhrases: [
      'gọn sáng hơn hẳn', 'nổi bật hơn hẳn', 'giúp bạn dễ dàng', 'mang lại cảm giác', 'giải pháp hoàn hảo',
      'lựa chọn hoàn hảo', 'điểm nhấn cho', 'nâng tầm không gian', 'tô điểm cho', 'sang trọng hơn hẳn',
      'coi gọn không', 'xem gọn không', 'có gọn không', 'có đẹp không', 'có xinh không', 'xem đẹp không',
    ],
  },

  // Chính sách giá (chống gậy TikTok Shop "Vi phạm về giá gây hiểu lầm"):
  //   - TUYỆT ĐỐI không hiển thị giá lên video (overlay, spotlight, CTA, hookText) và ảnh bìa (thumbnail).
  //   - TUYỆT ĐỐI không ghi giá vào title, caption, hookText, thumbnail.*, hashtags, mô tả cảnh.
  //   - Trong lời thoại: CẤM nói giá cố định ("chỉ 57 nghìn", "57K", "57.000đ") và CẤM hứa trần/sàn
  //     ("chưa tới 60K", "dưới 100K", "chỉ từ 50K") vì giá TikTok Shop thay đổi theo tài khoản/voucher.
  //   - ĐƯỢC PHÉP dùng lối phủ định mở ("không phải một trăm nghìn, không phải sáu mươi nghìn, cũng không phải
  //     năm mươi nghìn đâu. Mỗi tài khoản sẽ thấy một mức giá khác nhau, bấm giỏ hàng góc trái xem giá của mình nhé")
  //     hoặc không nhắc con số giá nào; mốc phủ định không được trùng giá bán thật, mốc cao nhất ≤ giá gốc
  //     (hoặc maxTimesPrice × giá bán), và BẮT BUỘC kèm câu giải thích mỗi tài khoản thấy một mức giá khác nhau.
  forbidPriceInText: true,
  priceLadder: {
    maxTimesPrice: 5,
    forbidFixedPrice: true,
    forbidUnderPrice: true,
    requireVariablePriceDisclaimer: true,
  },

  // Chống "video trùng lặp" (TikTok phạt 16/11/2026): kịch bản mới được so với các video gần đây
  // (cả video đã đăng, đọc từ lich-dang.json). Chỉ soát khi video chưa có clip, tức trước khi gửi Flow.
  variety: {
    recent: 12, //           so với bấy nhiêu video gần nhất (5 bài/ngày: khoảng 2 ngày)
    maxSameStyleInRow: 2, // style trùng cả 2 video liền trước (thành 3 liền) → LỖI, không gửi Flow
    // Style được làm cả lô liền nhau (người dùng chọn 23/11/2026): chot_don không bị luật trên chặn,
    // vì nó có luật riêng: 2 video liền nhau khác ít nhất minDifferentAxes trong 5 trục (bên dưới).
    styleRunExempt: ['chot_don'],
    // Cảnh báo (vẫn làm được) khi trùng trong bấy nhiêu video gần nhất:
    hookFormula: 3, //       công thức hook
    titleStart: 4, //        kiểu mở đầu tiêu đề ("Soi kỹ…", "POV:…", "Đừng…")
    setting: 4, //           bối cảnh clip 1 gần giống (≥ settingOverlap từ chung)
    settingOverlap: 0.5,
    cta: 3, //               câu kết giống hệt
    outfit: 3, //            trang phục giống hệt
    concept: 10, //          cùng concept trang phục (tóc + đồ + trang điểm) của nhân vật
    conceptBlock: 3, //      cùng concept trong bấy nhiêu video gần nhất → LỖI, không gửi Flow
    // Kiểu dáng (`family` của concept trong character.mjs: một kiểu may nhiều màu, vd mọi tre-vai-om-*):
    // đổi màu cùng kiểu thì người xem vẫn thấy là một bộ.
    familyBlock: 3, //       cùng kiểu dáng (khác màu) trong bấy nhiêu video gần nhất → LỖI
    family: 10, //           cùng kiểu dáng trong bấy nhiêu video gần nhất → cảnh báo
    offerFormula: 3, //      cùng cách kể giá / ưu đãi (offerFormula trong script.json, style chot_don)
    ctaFormula: 3, //        cùng kiểu câu chốt giỏ hàng (ctaFormula trong script.json, mọi style)
    // Style chot_don: tư thế (pose), vai người dẫn (persona), kiểu mở đầu (opening) trùng video liền trước;
    // và 2 video liền nhau phải khác ít nhất minDifferentAxes trong 5 trục (pose, persona, bối cảnh, opening, hook).
    pose: 1,
    persona: 1,
    opening: 1,
    minDifferentAxes: 3,
    // Trục sáng tạo (scripts/lib/creative-catalog.mjs), mọi style:
    //   presenterRunMax   cùng người xuất hiện (presenter) bấy nhiêu video liền trước → thêm một video nữa là LỖI
    //   presenterMix      tỉ lệ mong muốn của từng presenter; new-video.mjs chọn presenter đang thiếu nhất
    //   dealHookMax       trong `recent` video gần nhất chỉ tối đa bấy nhiêu video dùng hook / kết / cách review săn deal
    //   reviewFormat, cameraStyle, voice   cảnh báo khi trùng trong bấy nhiêu video gần nhất
    presenterRunMax: 3,
    presenterMix: {character: 0.5, guest: 0.15, hands: 0.2, faceless: 0.1, product: 0.05},
    dealHookMax: 3,
    dealHookWindow: 10,
    reviewFormat: 3,
    cameraStyle: 2,
    voice: 2,
  },

  // Kiểm tra chất lượng sản phẩm trước khi viết kịch bản / tạo video:
  // sản phẩm sao thấp, quá ít đánh giá hoặc lượt bán quá thấp thì từ chối tạo video và cảnh báo.
  productQuality: {
    minRating: 4.3, //        số sao tối thiểu (dưới mức này → từ chối tạo video)
    minReviews: 10, //        số đánh giá tối thiểu (dưới mức này → cảnh báo; 0 đánh giá kèm ít lượt bán → từ chối)
    minSold: 50, //           lượt bán tối thiểu (dưới mức này → cảnh báo)
    rejectOnLowQuality: true,
  },

  // Luật chung gắn vào cuối MỌI prompt Flow (mục CORE RULES), đánh số tự động.
  coreRules: [
    'Giữ khuôn mặt, độ tuổi và phụ kiện kính mắt (có hoặc không có kính) giống hệt ảnh chân dung tham chiếu; giữ nguyên 100% trang phục và kiểu tóc đã mô tả xuyên suốt video.',
    'Sản phẩm là tâm điểm của video: phải giống hệt ảnh sản phẩm tham chiếu (hình dáng, tỉ lệ, màu sắc, nhãn, chi tiết); có ít nhất một cú máy cận cảnh/macro đôi tay nhân vật thao tác thử trực tiếp sản phẩm rõ nét trước ống kính (đủ 5 ngón tự nhiên, không biến dạng hay nhân bản thừa sản phẩm).',
    'Quay một cú liền bằng điện thoại cầm tay như người thật tự quay: chỉ đổi khung bằng động tác (đưa sản phẩm sát máy, lia xuống đôi tay), không cắt cảnh kiểu dựng phim; vào việc ngay từ 0.0 giây, chuyển động môi khớp tự nhiên với lời thoại tiếng Việt.',
    'Bối cảnh nhà hoặc nơi ở Việt Nam thật, đồ đạc đời thường, ánh sáng tự nhiên từ cửa sổ hoặc đèn phòng, hình như quay bằng điện thoại (nền không bị xoá mờ giả, không ánh sáng studio, không chỉnh màu như phim chiếu rạp). Khung hình dọc 9:16.',
    'Cảnh quay camera thô: TUYỆT ĐỐI không xuất hiện chữ, phụ đề, giá tiền, nhãn giá, icon giỏ hàng, nút mua hàng, mũi tên đồ hoạ, icon mạng xã hội/nốt nhạc, logo lạ, đường link, mã QR hay watermark trong khung hình.',
  ],

  // CORE RULES cho clip B-roll có tay / người ở hậu cảnh (clip nguồn kind dong-goi, cam-sat, day-chuyen
  // của tvc.mjs), thay cho coreRulesProductOnly.
  coreRulesBroll: [
    'Sản phẩm phải giống hệt ảnh sản phẩm tham chiếu trong mọi cảnh (hình dáng, tỉ lệ, màu sắc, nhãn, chi tiết); không biến dạng, không đổi màu, không thêm bớt chi tiết.',
    'Chỉ được có bàn tay (đeo găng tay y tế màu trắng nếu là cảnh đóng gói) và người ở hậu cảnh mờ; không thấy rõ khuôn mặt ai, không có ai nói.',
    'Tay cầm sản phẩm tự nhiên, đủ 5 ngón, không che nhãn sản phẩm.',
    'Bối cảnh sạch, sáng, chuyên nghiệp (kho hàng, xưởng đóng gói, bàn làm việc). 4K quality. Khung hình dọc 9:16.',
    'Không xuất hiện chữ, phụ đề, giá tiền, nhãn giá, logo lạ, đường link, mã QR hay watermark trong khung hình.',
  ],

  // CORE RULES cho video không có người nói trong clip (presenter hands / faceless / product, xem
  // scripts/lib/creative-catalog.mjs): thay cho coreRules vì không có nhân vật và không có chân dung.
  coreRulesFaceless: [
    'Sản phẩm phải giống hệt ảnh sản phẩm tham chiếu trong mọi cảnh (hình dáng, tỉ lệ, màu sắc, nhãn, chi tiết); không biến dạng, không đổi màu, không nhân bản thừa.',
    'Không thấy khuôn mặt ai trong khung hình; không ai nói. Nếu có tay thì đủ 5 ngón tự nhiên, thao tác thật với sản phẩm, không che nhãn sản phẩm.',
    'Quay một cú liền bằng điện thoại cầm tay như người thật tự quay, không cắt cảnh kiểu dựng phim; âm thanh chỉ có tiếng thao tác thật và tiếng động tự nhiên của căn phòng (giọng đọc được lồng sau).',
    'Bối cảnh nhà hoặc nơi ở Việt Nam thật, đồ đạc đời thường, ánh sáng tự nhiên từ cửa sổ hoặc đèn phòng (nền không bị xoá mờ giả, không ánh sáng studio, không chỉnh màu như phim chiếu rạp). Khung hình dọc 9:16.',
    'Không xuất hiện chữ, phụ đề, giá tiền, nhãn giá, icon giỏ hàng, logo lạ, đường link, mã QR hay watermark trong khung hình.',
  ],

  // CORE RULES cho video chỉ quay sản phẩm (productOnlyStyles trong affiliate.config.mjs, ví dụ 'tvc'),
  // thay cho coreRules ở trên vì không có nhân vật.
  coreRulesProductOnly: [
    'Sản phẩm phải giống hệt ảnh sản phẩm tham chiếu trong mọi cảnh (hình dáng, tỉ lệ, màu sắc, chất liệu, chi tiết); không biến dạng, không đổi màu, không thêm bớt chi tiết.',
    'Không có người, khuôn mặt hay bàn tay trong khung hình. Sản phẩm tự chuyển động hoặc máy quay chuyển động.',
    'Hiệu ứng chỉ gồm ánh sáng, phản chiếu, chuyển động máy quay và môi trường xung quanh; không thể hiện công dụng mà sản phẩm không có.',
    'Bối cảnh điện ảnh chuyên nghiệp, ánh sáng studio. 4K quality. Khung hình dọc 9:16.',
    'Không xuất hiện chữ, phụ đề, giá tiền, nhãn giá, logo lạ, đường link, mã QR hay watermark trong khung hình.',
  ],
};
