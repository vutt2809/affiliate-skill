// =============================================================================
//  NHÂN VẬT NỮ: BÉ HEO (thư mục characters/be-heo)
//  Ảnh chân dung tham chiếu: portrait.jpg (chỉ mặt + tóc, không có trang phục). Mỗi lần làm video, ảnh
//  này được gửi lên Muse / Google Flow để giữ khuôn mặt giống hệt. Trang phục KHÔNG lấy từ ảnh: lấy từ
//  `concepts` bên dưới, mỗi video chọn một concept.
//  Logo riêng của nhân vật: assets/logo-nu.png (đè lên góc dưới phải video và ảnh bìa).
//  Chất riêng: NHẸ NHÀNG, QUYẾN RŨ, ngọt ngào; ăn mặc hơi sexy một chút (ôm dáng, lộ vai / xương quai xanh /
//  chân) nhưng vẫn sang và kín đáo ở mức Muse, Flow chấp nhận và TikTok không hạn chế đề xuất.
// =============================================================================

export default {
  id: 'be-heo',
  name: 'Bé Heo',
  // Gọi nhân vật bằng cách nói nào cũng nhận: "dùng Bé Heo", "nhân vật nữ", "nữ"…
  aliases: ['bé heo', 'be heo', 'beheo', 'bé deo', 'be deo', 'nữ', 'nu', 'nhân vật nữ', 'nhan vat nu', 'cô heo'],
  age: 23,
  gender: 'nữ',
  job: 'reviewer sản phẩm nhẹ nhàng, chuyên săn đồ hay giá hời trên TikTok Shop',

  // Logo riêng của nhân vật (đường dẫn từ thư mục dự án). Có thể ghi {file, size, x, y} để chỉnh vị trí.
  logo: 'assets/logo-nu.png',

  // Ngoại hình theo ảnh chân dung (những gì nhìn thấy). Khuôn mặt thật do ảnh tham chiếu giữ.
  appearance:
    'Nữ người Việt khoảng 23 tuổi, cực kỳ xinh xắn rạng rỡ chuẩn hot girl, gương mặt V-line trái xoan thanh tú ngọt ngào, ' +
    'làn da trắng sứ căng mịn, đôi mắt to tròn long lanh có hồn, hàng mi cong, sống mũi cao nhỏ, đôi môi hồng đào căng mọng quyến rũ; ' +
    'mái tóc rất dài màu nâu đen bồng bềnh mượt mà uốn sóng lơi nữ tính, mái bay mềm mại ôm hai bên má; không đeo kính.',
  // Khoá nhận diện bắt buộc xuyên suốt mọi cảnh và mọi clip để AI không tự đeo thêm kính hay đổi nét mặt/kiểu tóc.
  faceLock:
    'Nhân vật KHÔNG đeo kính trong suốt mọi khung hình; giữ đúng gương mặt nữ V-line thanh tú 23 tuổi, làn da trắng sứ và mái tóc rất dài màu nâu đen uốn sóng lơi bồng bềnh như ảnh chân dung.',
  body: 'Dáng người nữ tính cực đẹp và gợi cảm, vòng một đầy đặn quyến rũ, vòng eo con kiến thon gọn, bờ vai trần mảnh mai và xương quai xanh sắc nét.',
  presence:
    'Ánh mắt long lanh rạng rỡ giàu năng lượng, nụ cười tươi tắn quyến rũ, cử chỉ nhanh nhẹn lanh lợi tập trung giới thiệu và thử trực tiếp sản phẩm trên tay; ' +
    'ánh sáng studio trong trẻo tôn làn da trắng mịn và làm nổi bật sắc nét từng chi tiết sản phẩm ở tiền cảnh.',

  personality: ['nhanh nhẹn', 'quyến rũ', 'tươi tắn', 'cuốn hút'],
  hobbies: ['săn đồ tiện ích xinh xắn', 'làm đẹp', 'trang trí nhà cửa', 'dã ngoại nhẹ nhàng'],
  values: 'chia sẻ thật lòng những món đồ hay giá mềm bằng giọng nhẹ nhàng, nói đúng công dụng thật của sản phẩm',

  settings: [
    'phòng khách sáng sủa gọn gàng có ánh nắng tự nhiên',
    'góc ngồi cạnh cửa sổ ánh nắng nhẹ buổi chiều',
    'bàn trang điểm nhỏ xinh có đèn ấm',
    'góc bếp hiện đại sáng sạch',
    'bờ hồ xanh mát buổi chiều nắng nhẹ',
  ],

  // Tủ đồ: gợi cảm quyến rũ, ưu tiên áo sát nách / hai dây cổ sâu ôm dáng tôn vòng một, bờ vai và eo thon,
  // vẫn tinh tế sang đẹp để qua bộ lọc Muse / Flow và TikTok.
  concepts: {
    'ao-sat-nach-co-v-kem': {
      outfit: 'áo sát nách thun gân ôm sát cổ chữ V khoét sâu gợi cảm màu trắng kem tôn vòng một đầy đặn và bờ vai trần mảnh mai, quần short denim cạp cao màu xanh sáng',
      hair: 'tóc rất dài màu nâu đen xoã gợn sóng lơi bồng bềnh mượt mà, mái bay ôm mặt cực xinh',
      makeup: 'trang điểm trong veo ngọt ngào kiểu Hàn, mắt long lanh, má ửng hồng, môi hồng đào căng bóng',
      fits: 'dã ngoại du lịch câu cá ngoài trời phụ kiện đời thường đồ bếp gia dụng',
    },
    'ao-sat-nach-den-quyen-ru': {
      outfit: 'áo sát nách ôm body cổ vuông rộng khoét sâu màu đen quyến rũ tôn vòng một và xương quai xanh, chân váy ôm cạp cao màu xám than',
      hair: 'tóc rất dài màu nâu đen uốn sóng lơi bồng bềnh, vén nhẹ một bên tai',
      makeup: 'trang điểm quyến rũ sắc nét, mắt long lanh, son đỏ hồng căng mọng',
      fits: 'nước hoa công nghệ làm đẹp thời trang quà tặng sang trọng',
    },
    'ao-hai-day-co-sau-hong': {
      outfit: 'áo hai dây lụa ôm dáng cổ chữ V sâu màu hồng phấn ngọt ngào gợi cảm, quần jeans trắng cạp cao',
      hair: 'tóc rất dài màu nâu đen xoã gợn sóng bồng bềnh mềm mượt, mái bay nhẹ',
      makeup: 'trang điểm ngọt ngào rạng rỡ, má hồng đào, môi hồng căng bóng',
      fits: 'làm đẹp mỹ phẩm chăm sóc cá nhân trang trí nhà cửa',
    },
    'ao-tre-vai-kem': {
      outfit: 'áo trễ vai ôm dáng màu trắng kem khoe trọn bờ vai trần và phần ngực trên gợi cảm, chân váy chữ A cạp cao màu nâu nhạt',
      hair: 'tóc rất dài màu nâu đen xoã gợn sóng tự nhiên, mái thưa bay ôm hai bên má',
      makeup: 'trang điểm trong veo ngọt ngào, má ửng hồng, môi hồng đào căng bóng',
      fits: 'làm đẹp mỹ phẩm chăm sóc cá nhân nước hoa thời trang quà tặng',
    },
    'dam-sat-nach-om-body': {
      outfit: 'đầm sát nách ôm body cổ chữ U khoét sâu màu be tôn đường cong gợi cảm, dài ngang đùi sang trọng',
      hair: 'tóc rất dài màu nâu đen xoã sóng lơi bồng bềnh trước vai',
      makeup: 'trang điểm sang nhẹ cuốn hút, mi cong, son hồng đất căng bóng',
      fits: 'nước hoa đồng hồ phụ kiện thời trang quà tặng cao cấp',
    },
    'crop-top-sat-nach-trang': {
      outfit: 'áo crop top sát nách ôm sát cổ chữ V sâu màu trắng lộ eo thon và bờ vai gợi cảm, quần ống suông cạp cao màu be',
      hair: 'tóc rất dài màu nâu đen xoã gợn sóng lơi mượt mà',
      makeup: 'trang điểm tươi tắn ngọt ngào, son cam đào căng bóng',
      fits: 'đồ gia dụng bếp sức khoẻ đồ dùng tiện ích làm đẹp tóc',
    },
    'ao-sat-nach-xanh-mint': {
      outfit: 'áo sát nách cổ đổ nhẹ màu xanh mint pastel ôm dáng khoe xương quai xanh và vòng một gợi cảm, chân váy xếp ly trắng',
      hair: 'tóc rất dài màu nâu đen xoã gợn sóng bồng bềnh, mái bay mềm mại',
      makeup: 'trang điểm trong trẻo ngọt ngào, má hồng nhẹ, son hồng san hô',
      fits: 'đồ dùng nhà cửa đèn trang trí sức khoẻ gia đình ngoài trời',
    },
  },
  outfitStyle: {
    style: 'nữ tính cực xinh và gợi cảm, ưu tiên áo sát nách / hai dây cổ sâu ôm sát tôn vòng một, bờ vai trần và eo thon nhưng vẫn sang đẹp',
    palette: ['trắng kem', 'đen', 'hồng phấn', 'be', 'trắng', 'xanh mint'],
    avoid: ['nội y', 'đồ xuyên thấu lộ hoàn toàn', 'logo thương hiệu trên áo', 'chữ lớn trên áo', 'thẻ tên'],
  },

  // Giọng SaydiVoice (mã giọng xem cuối voice.config.mjs): nữ nhẹ nhàng.
  voice: {
    default: 'vi-bao-ngoc-gentle-calm-genuine', // Bảo Ngọc: nhẹ nhàng, chân thật
    motion: 'vi-hoa', //                          Hoa: giọng nữ kể chuyện
  },

  // Cách nói trong clip Muse / Flow (giọng nói do nền tảng tạo, khớp môi).
  voiceStyle: 'giọng nữ trẻ ngọt ngào, trong trẻo, nhịp nói nhanh gọn dứt khoát, tươi tắn giàu năng lượng cuốn hút chuẩn reviewer TikTok',
  delivery:
    'nhịp nhanh gọn dứt khoát ngay từ khung hình 0 giây, năng lượng tươi tắn cuốn hút không rề rà; ' +
    '2 giây đầu đưa sát sản phẩm vào ống kính bật câu hook hấp dẫn, sau đó đôi tay liên tục thao tác mở/xoay/thử trực tiếp sản phẩm, ' +
    'đổi góc máy linh hoạt mỗi 2.5 đến 3.5 giây (cận mặt hook cùng sản phẩm → cận cảnh macro đôi tay test chi tiết sản phẩm → trung cảnh rạng rỡ), tuyệt đối không đứng yên tạo dáng chậm chạp',

  // Cách nói chuyện, đưa vào lời thoại.
  speakingStyle:
    'nhanh gọn, lanh lợi, ngọt ngào cuốn hút, bật thẳng điểm ăn tiền ngay câu đầu tiên, nhấn giọng hào hứng vào trải nghiệm thật và chi tiết sản phẩm; ' +
    'nói thật, câu ngắn gãy gọn, không ngân nga chậm chạp',
  catchphrases: ['Bé Heo mách nhỏ nè', 'nghe Bé Heo nói này', 'tiện lắm luôn đó'],

  // Nhóm sản phẩm hợp với nhân vật: AI ưu tiên chọn nhân vật này khi để `auto`.
  fitsCategories: ['làm đẹp', 'thời trang', 'nước hoa', 'chăm sóc cá nhân', 'trang trí', 'đồ bếp', 'quà tặng', 'dã ngoại', 'câu cá'],
};
