// =============================================================================
//  GIỌNG ĐỌC (SaydiVoice: https://voice.saydi.ai)
//  Dùng bởi scripts/voice.mjs. Thông tin đăng nhập nằm trong .env (không commit, không in ra):
//    SAYDI_API_KEY=sv_live_...      (gói Creator trở lên, ưu tiên nếu có)
//    SAYDI_REFRESH_TOKEN=...        (gói miễn phí: phiên đăng nhập Studio, tự xoay mỗi lần dùng)
// =============================================================================

export default {
  // Token SaydiVoice của BẠN nằm trong .env của dự án (SAYDI_API_KEY hoặc SAYDI_REFRESH_TOKEN).
  // Tuỳ chọn: nếu bạn có dự án khác dùng chung một tài khoản SaydiVoice, đặt borrowTokenFrom thành
  // đường dẫn .env của dự án đó (ví dụ '~/duan-khac/.env'): token được đọc từ file đó và token mới
  // được ghi vào cả hai .env mỗi lần token xoay.
  borrowTokenFrom: null,

  // Style nào thì lồng giọng SaydiVoice (đè lên âm thanh của clip Flow).
  // Mọi style khác (video thường): dùng GIỌNG CỦA GOOGLE FLOW: nhân vật tự nói lời thoại trong clip
  // (khớp môi, âm thanh do Flow tạo), không gọi SaydiVoice, không tốn ký tự.
  // 'tvc' không có nhân vật trong khung hình nên luôn lồng giọng.
  voiceoverStyles: ['motion', 'tvc'],

  // Tốc độ đọc: 1 = gốc, 1.2 = nhanh hơn 20% (tăng tốc trên file giọng đã tạo, không tốn thêm ký tự).
  speed: 1.2,
  // Tốc độ riêng theo style (bỏ trống = speed ở trên). TVC đọc tốc độ gốc cho điềm tĩnh, lời bình
  // phủ gần hết video.
  speedByStyle: {tvc: 1},
  // Lời đọc dài hơn video thì tự tăng tốc tối đa tới mức này, quá nữa thì báo để viết ngắn lại.
  maxSpeed: 1.4,

  // Giọng theo style. Bỏ trống thì dùng giọng của nhân vật (character.voice).
  byStyle: {
    // motion: 'vi-adam',
    // TVC không có nhân vật nên không có giọng nhân vật: dùng giọng nữ của kênh, đọc chậm rãi.
    tvc: 'vi-ngoc-huyen-2-0',
  },

  // PERSONA cho video motion: lời bình kiểu hype bắt trend TikTok.
  personas: {
    genz_hype: {
      styles: ['motion'],
      description: 'Giọng hype bắt trend TikTok, xưng hô thân mật, cà khịa nhẹ, nhịp nhanh, có tiếng cười.',
      // Câu mở/đóng và slogan: đây là chỗ đặt "chất giọng" của kênh bạn. Thay bằng câu của bạn
      // (AI chọn trong danh sách này khi viết lời bình). Giữ câu đóng có chữ "giỏ hàng" để qua lint CTA.
      openers: ['mọi người ơi', 'ê khoan đã', 'trời ơi tin được không', '[ĐIỀN câu mở đầu của bạn]'],
      closers: ['mua cái này ngay đi', 'bấm giỏ hàng liền đi', '[ĐIỀN câu kết / slogan của bạn, có chữ giỏ hàng]'],
      // Chèn tiếng cười: viết "[cười]" trong voiceover.segments, voice.mjs chèn file assets/sfx/laugh*.mp3.
      laughMarker: '[cười]',
    },
  },

  // Hiệu ứng âm thanh: marker trong voiceover.segments → tiền tố tên file trong assets/sfx/.
  sfx: {'[cười]': 'laugh', '[cạch]': 'click', '[woa]': 'wow'},
};

// =============================================================================
//  CÁC GIỌNG TIẾNG VIỆT CÓ SẴN (mã giọng | tên | giới tính)
//  Danh sách mới nhất: curl -s "https://voice.saydi.ai/api/samples?lang=vi&limit=100"
// -----------------------------------------------------------------------------
//  vi-adam                                  Adam Hot Tiktok                    nam
//  vi-adam-cam-xuc                          Adam cảm xúc                       nam
//  vi-adam-hot-tiktok-mien-nam              Adam Hot Tiktok - Miền Nam         nam
//  vi-mark-rober-hot-tiktok                 Mark Rober - Hot Tiktok            nam
//  vi-minh-warm-calm-and-intelligent        Minh - Ấm áp, Điềm tĩnh, Trí tuệ   nam
//  vi-tony-hoang                            Tony Hoàng                         nam
//  vi-lam-ngo-natural-friendly-voice        Lâm Ngô - Tự nhiên, Thân thiện     nam
//  vi-lam-calm-friendly-warm                Lâm - Điềm tĩnh, Thân thiện        nam
//  vi-linh-clear-and-expressive             Linh - Rõ ràng, Giàu biểu cảm      nam
//  vi-chinh-northern-male                   Chính - Giọng nam miền Bắc         nam
//  vi-hn-anh-khoi                           HN - Anh Khôi                      nam
//  vi-doraemon                              Doraemon                           nam
//  vi-kien-thuc-thu-vi-hot-youtube          Kiến Thức Thú Vị – Hot YouTube     nữ
//  vi-theanh28-nu                           THEANH28 - Nữ                      nữ
//  vi-ngoc-huyen-2-0                        Ngọc Huyền 2.0                     nữ
//  vi-cuppy                                 Cuppy — Trợ lý ảo nữ               nữ
//  vi-hoa                                   Hoa — Giọng nữ kể chuyện           nữ
//  vi-bao-ngoc-gentle-calm-genuine          Bảo Ngọc - Nhẹ nhàng, Chân thật    nữ
//  (danh sách đầy đủ: lệnh curl ở trên; nghe thử trên https://voice.saydi.ai)
// =============================================================================
