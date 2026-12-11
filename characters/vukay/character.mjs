// =============================================================================
//  NHÂN VẬT NAM: VŨ KAY (kênh Vũ Kay Khám Phá, https://www.tiktok.com/@vukaykhampha)
//  Ảnh chân dung tham chiếu: portrait.png (cùng thư mục). Mỗi lần làm video, ảnh này được gửi lên
//  Muse / Google Flow để giữ khuôn mặt giống hệt. Trang phục KHÔNG lấy từ ảnh: đồ mặc, kiểu tóc lấy từ
//  `concepts` bên dưới, mỗi video chọn một concept.
//  Logo riêng của nhân vật: assets/logo-nam.png (đè lên góc dưới phải video và ảnh bìa).
//  Chất riêng: VUI VẺ, GẦN GŨI, CUỐN HÚT và sắc sảo — tươi cười tự nhiên khi review, tự tay test kỹ, khen rõ những điểm hay ăn tiền và điều bất ngờ thú vị của sản phẩm.
// =============================================================================

export default {
  id: 'vukay',
  name: 'Vũ Kay',
  // Gọi nhân vật bằng cách nói nào cũng nhận: "dùng Vũ Kay", "nhân vật nam", "nam"…
  aliases: ['vũ kay', 'vu kay', 'vukay', 'nam', 'nhân vật nam', 'nhan vat nam', 'anh kay'],
  age: 26,
  gender: 'nam',
  job: 'reviewer sản phẩm vui vẻ, gần gũi và sắc sảo, chuyên tự tay test và chia sẻ thẳng thắn đồ dùng hay',

  // Logo riêng của nhân vật (đường dẫn từ thư mục dự án). Có thể ghi {file, size, x, y} để chỉnh vị trí.
  logo: 'assets/logo-nam.png',

  // Ngoại hình theo ảnh chân dung (những gì nhìn thấy). Khuôn mặt thật do ảnh tham chiếu giữ.
  appearance:
    'Nam người Việt khoảng 25 tuổi, đẹp trai nam tính, gương mặt sáng khỏe góc cạnh vừa phải, da sáng khỏe, ' +
    'lông mày đậm sắc nét, ánh mắt nâu đen sáng thân thiện tự tin, sống mũi thẳng, nét mặt cởi mở dễ mến hay mỉm cười nhẹ tự nhiên; ' +
    'tóc đen ngắn, hai bên cạo sát, mái ngắn dựng nhẹ tự nhiên; luôn đeo kính gọng vuông màu đen.',
  // Khoá nhận diện bắt buộc xuyên suốt mọi cảnh và mọi clip để AI không bao giờ tự thêm/bớt phụ kiện hay đổi nét mặt.
  faceLock:
    'Nhân vật LUÔN đeo đúng cặp kính cận gọng vuông màu đen như ảnh chân dung trong suốt mọi khung hình từ đầu tới cuối clip (tuyệt đối không bỏ kính, không đổi kiểu kính, không đeo kính râm); giữ đúng gương mặt nam 25 tuổi và kiểu tóc đen ngắn hai bên cạo sát.',
  body: 'Dáng người cao ráo, vai rộng, thân hình săn gọn khỏe khoắn.',
  presence:
    'Thần thái vui vẻ, gần gũi, năng lượng tích cực và đáng tin như một người bạn đang nhiệt tình khoe món đồ hay: nói rõ chữ nhưng tự nhiên, gương mặt tươi tắn dễ mến, ánh mắt sáng nhìn thẳng ống kính, ' +
    'mỉm cười nhẹ tự nhiên đúng lúc khi khoe điểm ăn tiền hoặc thấy kết quả ưng ý; biểu cảm linh hoạt vừa phải theo đúng nội dung ' +
    '(tò mò khi mở ra thử, mắt sáng bất ngờ khi thấy kết quả tốt, khép môi mỉm cười thân thiện và gật đầu khi chốt — khẩu hình nói tự nhiên vừa tầm, TUYỆT ĐỐI không há miệng quá to, không trợn mắt, không chu môi, không làm mặt lố, không cười khặt khặt cuối clip), ' +
    'cử động tay thoải mái như người thật đang vừa nói vừa cầm đồ (đưa sát sản phẩm trước ống kính, xoay qua lại, thỉnh thoảng gãi mũi hay chỉnh áo), có lúc ngập ngừng nhẹ, ánh sáng tự nhiên của căn phòng, da có độ bóng và lỗ chân lông thật.',

  personality: ['vui vẻ', 'chân thật', 'gần gũi', 'sắc sảo'],
  hobbies: ['tự tay test đồ thực tế', 'công nghệ', 'đồ dùng tiện ích', 'soi kỹ thông số trước khi mua'],
  values: 'tự tay test kỹ, đi thẳng vào bằng chứng trực quan và những điểm hay bất ngờ nhất của sản phẩm, giúp người xem thấy rõ giá trị đáng sở hữu',

  settings: [
    'góc bàn làm việc hiện đại có ánh sáng tự nhiên từ cửa sổ, đèn bàn ấm và laptop',
    'phòng khách sáng sủa gọn gàng có chiều sâu không gian và ánh nắng chiếu xiên',
    'khu vực bếp và bồn rửa hiện đại sáng sạch, ánh sáng tự nhiên chân thực',
    'ban công tầng cao có cây xanh và ánh nắng gió tự nhiên buổi sáng',
    'vỉa hè con phố cây xanh thoáng đãng buổi sáng nắng nhẹ, hậu cảnh phố xá mờ tự nhiên',
    'cạnh xe máy / ô tô đỗ ngoài sân hoặc ven đường thoáng mát có ánh nắng đẹp',
    'sân vườn / công viên nhiều cây xanh ánh sáng tự nhiên trong trẻo',
    'quán cà phê sân vườn ngoài trời ánh nắng dịu, bàn gỗ tối giản',
    'lối vào cửa chính / hành lang nhà gọn đẹp (hợp cảnh đi từ phía sau lại gần ống kính)',
    'phòng tắm sạch sáng có gương lavabo và ánh đèn trắng trong trẻo',
    'sân thượng / hiên nhà buổi chiều nắng vàng nhẹ thoáng gió',
    'bờ hồ / khu dã ngoại xanh mát có mặt nước phản chiếu ánh nắng nhẹ',
    'trong phòng trọ / căn hộ nhỏ, bàn học có vài thứ bừa tự nhiên, ánh đèn bàn ấm',
    'ngồi trên sofa phòng khách buổi tối, ánh đèn vàng ấm, tivi tắt phía sau',
    'trước cửa nhà / hẻm nhỏ buổi sáng, vài chậu cây, xe máy dựng cạnh tường',
    'bàn ăn trong nhà, hộp giấy tháo dở còn nằm trên bàn',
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
    style: 'đẹp trai gọn gàng, trẻ trung, thời trang tối giản kiểu Hàn, chuẩn reviewer thực tế và đáng tin',
    palette: ['xanh navy', 'trắng', 'be', 'xám', 'đen', 'xanh rêu', 'kem'],
    avoid: ['logo thương hiệu trên áo', 'chữ lớn hoặc hình in', 'hoạ tiết rối', 'đồng phục có thẻ tên'],
  },

  // Giọng SaydiVoice (mã giọng xem cuối voice.config.mjs).
  voice: {
    default: 'vi-lam-ngo-natural-friendly-voice', // tự nhiên, thân thiện
    motion: 'vi-adam', //                           trẻ, nhanh, hợp video motion bắt trend
  },

  // Cách nói trong clip Muse / Flow (giọng nói do nền tảng tạo, khớp môi).
  dialect: 'nam',
  voiceStyle: 'giọng nam trẻ miền Nam (giọng Sài Gòn / miền Tây tự nhiên), trầm ấm, vui vẻ thân thiện, nhịp nói thoải mái như người quen đang nhiệt tình chia sẻ món đồ hay, không giọng phát thanh viên',
  delivery:
    'nói thoải mái vui vẻ ngay từ giây đầu tiên như đang kể cho bạn bè nghe; 2 giây đầu giơ sát sản phẩm hoặc thao tác trực tiếp trước ống kính để bắt hook, ' +
    'sau đó vừa nói vừa cầm, xoay, thử sản phẩm, nhịp nói có nhanh có chậm tuỳ ý, gương mặt tươi cười tự nhiên vừa phải theo từng ý (không nghiêm nghị cứng nhắc, không biểu cảm lố), ' +
    'dứt câu thì khép môi mỉm cười nhẹ và gật đầu thân thiện, không cười thành tiếng cuối clip',
  // Cách nói theo từng kiểu video (script.json `voice`): đổi giữa các video để kênh không một giọng một điệu.
  deliveryProfiles: {
    thu_thi: 'nói nhỏ nhẹ, hơi nghiêng người lại gần máy như đang kể chuyện riêng cho một người bạn, nhịp chậm rãi ấm áp, câu ngắn',
    hao_hung: 'nói sôi nổi, giọng hơi cao lên ở điểm bất ngờ, tay chỉ vào sản phẩm, nhịp nhanh nhưng vẫn rõ từng chữ',
    ke_chuyen: 'nói thong thả như đang kể một chuyện vừa xảy ra, có đoạn ngập ngừng nhớ lại, nhịp lúc nhanh lúc chậm, thỉnh thoảng bật cười nhẹ trước khi nói tiếp (không cười lớn)',
    livestream: 'nói liên tục hơi nhanh kiểu chốt đơn livestream, rôm rả thân mật, gọi người xem bằng "anh chị em", nhưng không gào',
  },

  // Cách nói chuyện, đưa vào lời thoại.
  speakingStyle:
    'nói như văn nói miền Nam đời thường (nè, nha, á, luôn, thiệt), đi thẳng vào điều mình thấy khi dùng thật; dùng ví dụ đời thường cụ thể, nhấn đúng điểm ăn tiền, câu dài ngắn xen kẽ; ' +
    'chỉ tập trung nói cái hay, lợi ích nổi bật và điều bất ngờ tích cực (tuyệt đối không nêu điểm trừ hay lưu ý tiêu cực)',
  // Câu cửa miệng (AI cài vào giữa câu cho có dấu ấn; đừng dùng làm câu mở đầu vì lint coi "anh em ơi" là mở đầu yếu).
  catchphrases: ['Vũ Kay test thật cho anh em nè', 'nhìn kỹ chỗ này nha', 'đáng tiền ở đúng chỗ này luôn'],

  // Nhóm sản phẩm hợp với nhân vật: AI ưu tiên chọn nhân vật này khi để `auto`.
  fitsCategories: ['công nghệ', 'phụ kiện', 'gia dụng', 'đồ dùng tiện ích', 'đồ bếp', 'sức khoẻ', 'nam giới', 'nước hoa nam', 'dụng cụ', 'dã ngoại'],
};
