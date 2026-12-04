// =============================================================================
//  NHÂN VẬT NAM: VŨ KAY (kênh Vũ Kay Khám Phá, https://www.tiktok.com/@vukaykhampha)
//  Ảnh chân dung tham chiếu: portrait.png (cùng thư mục). Mỗi lần làm video, ảnh này được gửi lên
//  Muse / Google Flow để giữ khuôn mặt giống hệt. Trang phục KHÔNG lấy từ ảnh: đồ mặc, kiểu tóc lấy từ
//  `concepts` bên dưới, mỗi video chọn một concept.
//  Logo riêng của nhân vật: assets/logo-nam.png (đè lên góc dưới phải video và ảnh bìa).
//  Chất riêng: ĐẸP TRAI, VUI NHỘN, lầy lội duyên, nói chuyện tếu táo nhưng vẫn nói thật về sản phẩm.
// =============================================================================

export default {
  id: 'vukay',
  name: 'Vũ Kay',
  // Gọi nhân vật bằng cách nói nào cũng nhận: "dùng Vũ Kay", "nhân vật nam", "nam"…
  aliases: ['vũ kay', 'vu kay', 'vukay', 'nam', 'nhân vật nam', 'nhan vat nam', 'anh kay'],
  age: 26,
  gender: 'nam',
  job: 'reviewer sản phẩm vui nhộn, chuyên khám phá và giới thiệu đồ dùng hay',

  // Logo riêng của nhân vật (đường dẫn từ thư mục dự án). Có thể ghi {file, size, x, y} để chỉnh vị trí.
  logo: 'assets/logo-nam.png',

  // Ngoại hình theo ảnh chân dung (những gì nhìn thấy). Khuôn mặt thật do ảnh tham chiếu giữ.
  appearance:
    'Nam người Việt khoảng 25 tuổi, đẹp trai nam tính, gương mặt khỏe khoắn góc cạnh vừa phải, da sáng khỏe, ' +
    'lông mày đậm sắc nét, mắt nâu đen tinh nghịch, sống mũi thẳng, nụ cười nửa miệng duyên dáng; ' +
    'tóc đen ngắn, hai bên cạo sát, mái ngắn dựng nhẹ tự nhiên; luôn đeo kính gọng vuông màu đen.',
  // Khoá nhận diện bắt buộc xuyên suốt mọi cảnh và mọi clip để AI không bao giờ tự thêm/bớt phụ kiện hay đổi nét mặt.
  faceLock:
    'Nhân vật LUÔN đeo đúng cặp kính cận gọng vuông màu đen như ảnh chân dung trong suốt mọi khung hình từ đầu tới cuối clip (tuyệt đối không bỏ kính, không đổi kiểu kính, không đeo kính râm); giữ đúng gương mặt nam 25 tuổi và kiểu tóc đen ngắn hai bên cạo sát.',
  body: 'Dáng người cao ráo, vai rộng, thân hình săn gọn khỏe khoắn.',
  presence:
    'Ánh mắt tinh nghịch tự tin, nụ cười lầy lội cuốn hút, nét mặt biểu cảm sinh động giàu năng lượng ' +
    '(nhướn mày, mắt sáng hào hứng khi test sản phẩm), đôi tay thao tác dứt khoát đưa sát sản phẩm trước ống kính; ánh sáng điện ảnh sắc nét tôn rõ cả gương mặt lẫn từng chi tiết sản phẩm.',

  personality: ['vui nhộn', 'hài hước', 'tự tin', 'trung thực'],
  hobbies: ['khám phá đồ độc lạ', 'công nghệ', 'đồ dùng tiện ích', 'pha trò với anh em'],
  values: 'nói thật về sản phẩm, đùa vui nhưng chỉ giới thiệu điều có thật trên trang sản phẩm, giúp người xem mua đúng thứ cần',

  settings: [
    'góc review với bàn làm việc, đèn bàn ấm và laptop',
    'bàn xếp hộp sản phẩm như studio review nhỏ',
    'phòng khách gọn gàng',
    'bếp nhà buổi tối',
    'ban công / sân nhà buổi tối có đèn vàng',
  ],

  // Tủ đồ: đẹp trai, thời trang, gọn gàng. Mỗi video chọn MỘT concept = trang phục + kiểu tóc.
  // outfit: chỉ quần áo, không tả khuôn mặt. hair: giữ đúng kiểu tóc trong ảnh chân dung.
  // family: các màu cùng một kiểu may đặt cùng family. Bỏ trống = tự là một kiểu.
  // fits: từ khoá ngành hàng hợp concept (máy so với tên và ngành hàng sản phẩm để tự chọn).
  // Càng nhiều kiểu dáng khác nhau thì luật chống trùng lặp càng thoải mái.
  concepts: {
    'ao-khoac-navy': {
      outfit: 'áo khoác bomber cổ bẻ kéo khoá màu xanh navy đậm, mặc trong áo thun trắng cổ tròn, quần kaki màu be',
      hair: 'tóc đen ngắn, hai bên cạo sát, mái ngắn dựng nhẹ tự nhiên',
      fits: 'công nghệ phụ kiện điện thoại đồ dùng văn phòng',
    },
    'so-mi-navy': {
      outfit: 'áo sơ mi xanh navy mở cúc ngoài, mặc trong áo thun trắng, quần jeans tối màu, đồng hồ đeo tay màu đen',
      hair: 'tóc đen ngắn, hai bên cạo sát, mái ngắn dựng nhẹ tự nhiên',
      fits: 'gia dụng đồ bếp đồ dùng tiện ích nhà cửa',
    },
    'hoodie-xam': {
      outfit: 'áo hoodie dáng rộng màu xám nhạt trơn, không hình in, quần jogger màu đen',
      hair: 'tóc đen ngắn, hai bên cạo sát, mái ngắn dựng nhẹ tự nhiên',
      fits: 'thể thao thời trang đồ mặc giày dép balo',
    },
    'polo-den': {
      outfit: 'áo polo ôm vừa màu đen trơn cổ bẻ, quần tây màu xám than',
      hair: 'tóc đen ngắn, hai bên cạo sát, mái ngắn dựng nhẹ tự nhiên',
      fits: 'âm thanh tai nghe loa máy tính gaming',
    },
    'so-mi-trang': {
      outfit: 'áo sơ mi trắng trơn xắn tay áo đến khuỷu, quần kaki màu xám nhạt',
      hair: 'tóc đen ngắn, hai bên cạo sát, mái ngắn dựng nhẹ tự nhiên',
      fits: 'sức khoẻ chăm sóc cá nhân nam mỹ phẩm văn phòng nước hoa',
    },
    'ao-thun-gile': {
      outfit: 'áo thun màu be trơn cổ tròn, khoác ngoài áo gile màu xanh rêu, quần jeans xanh đậm',
      hair: 'tóc đen ngắn, hai bên cạo sát, mái ngắn dựng nhẹ tự nhiên',
      fits: 'dã ngoại du lịch xe cộ dụng cụ đồ nghề đồ dùng ngoài trời câu cá',
    },
    'blazer-den-lich-lam': {
      outfit: 'áo blazer màu đen dáng slim mặc trong áo thun trắng cổ tròn, quần tây đen ống đứng',
      hair: 'tóc đen ngắn, hai bên cạo sát, mái ngắn dựng nhẹ tự nhiên',
      fits: 'nước hoa đồng hồ phụ kiện nam quà tặng sang trọng thời trang nam',
    },
    'ao-len-xam-cao-co': {
      outfit: 'áo len mỏng cổ lọ màu xám đậm ôm vừa, quần jeans đen',
      hair: 'tóc đen ngắn, hai bên cạo sát, mái ngắn dựng nhẹ tự nhiên',
      fits: 'sức khoẻ gia đình quà biếu đồ dùng buổi tối trang trí',
    },
    'ao-thun-oversize-kem': {
      outfit: 'áo thun oversize màu kem trơn không hình in, quần short kaki màu be, đồng hồ thể thao đen',
      hair: 'tóc đen ngắn, hai bên cạo sát, mái ngắn dựng nhẹ tự nhiên',
      fits: 'dã ngoại giải trí đồ chơi đồ gia dụng nhỏ làm đẹp tại nhà',
    },
  },
  // Phong cách chung cho tủ đồ (AI đọc khi thêm concept mới).
  outfitStyle: {
    style: 'đẹp trai gọn gàng, trẻ trung, thời trang tối giản kiểu Hàn, vừa chuẩn reviewer đáng tin vừa có chút lầy',
    palette: ['xanh navy', 'trắng', 'be', 'xám', 'đen', 'xanh rêu', 'kem'],
    avoid: ['logo thương hiệu trên áo', 'chữ lớn hoặc hình in', 'hoạ tiết rối', 'đồng phục có thẻ tên'],
  },

  // Giọng SaydiVoice (mã giọng xem cuối voice.config.mjs).
  voice: {
    default: 'vi-lam-ngo-natural-friendly-voice', // tự nhiên, thân thiện
    motion: 'vi-adam', //                           trẻ, nhanh, hợp video motion bắt trend
  },

  // Cách nói trong clip Muse / Flow (giọng nói do nền tảng tạo, khớp môi).
  voiceStyle: 'giọng nam trẻ trầm ấm, nhịp nhanh gọn dứt khoát, hào hứng, tếu táo cuốn hút chuẩn reviewer TikTok',
  delivery:
    'nhịp nhanh gọn, năng lượng bùng nổ ngay giây đầu tiên; 2 giây đầu giơ sát sản phẩm hoặc thao tác bất ngờ trước ống kính để bắt hook, ' +
    'tiếp theo chuyển góc cận cảnh đôi tay test thực tế chi tiết sản phẩm mỗi 2.5 đến 3.5 giây, biểu cảm linh hoạt cuốn hút, không đứng yên một góc nói suông',

  // Cách nói chuyện, đưa vào lời thoại.
  speakingStyle:
    'nhanh gọn, tếu táo, đùa duyên một câu rồi nói thật; ví von hài hước đời thường, nhấn đúng chỗ; ' +
    'vẫn nói thật cả điểm đáng cân nhắc, không thổi phồng',
  // Câu cửa miệng (AI cài vào giữa câu cho có dấu ấn; đừng dùng làm câu mở đầu vì lint coi "anh em ơi" là mở đầu yếu).
  catchphrases: ['Vũ Kay khám phá cho anh em', 'đẹp trai mà còn biết chọn đồ', 'nghe mình đi, không sai đâu'],

  // Nhóm sản phẩm hợp với nhân vật: AI ưu tiên chọn nhân vật này khi để `auto`.
  fitsCategories: ['công nghệ', 'phụ kiện', 'gia dụng', 'đồ dùng tiện ích', 'đồ bếp', 'sức khoẻ', 'nam giới', 'nước hoa nam', 'dụng cụ', 'dã ngoại'],
};
