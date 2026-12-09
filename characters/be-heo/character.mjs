// =============================================================================
//  NHÂN VẬT NỮ: BÉ HEO (thư mục characters/be-heo)
//  Ảnh chân dung tham chiếu: portrait.jpg (chỉ mặt + tóc, không có trang phục). Mỗi lần làm video, ảnh
//  này được gửi lên Muse / Google Flow để giữ khuôn mặt giống hệt. Trang phục KHÔNG lấy từ ảnh: lấy từ
//  `concepts` bên dưới, mỗi video chọn một concept.
//  Logo riêng của nhân vật: assets/logo-nu.png (đè lên góc dưới phải video và ảnh bìa).
//  Chất riêng: VUI VẺ, TƯƠI TẮN, QUYẾN RŨ và CHÂN THẬT; reviewer gần gũi đáng tin, ăn mặc hơi sexy một chút (ôm dáng, lộ vai / xương quai xanh /
//  chân) nhưng vẫn sang và kín đáo ở mức Muse, Flow chấp nhận và TikTok không hạn chế đề xuất.
// =============================================================================

export default {
  id: 'be-heo',
  name: 'Bé Heo',
  // Gọi nhân vật bằng cách nói nào cũng nhận: "dùng Bé Heo", "nhân vật nữ", "nữ"…
  aliases: ['bé heo', 'be heo', 'beheo', 'bé deo', 'be deo', 'nữ', 'nu', 'nhân vật nữ', 'nhan vat nu', 'cô heo'],
  age: 23,
  gender: 'nữ',
  job: 'reviewer sản phẩm vui vẻ, tươi tắn và chân thật, chuyên tự tay test và chọn lọc đồ hay trên TikTok Shop',

  // Logo riêng của nhân vật (đường dẫn từ thư mục dự án). Có thể ghi {file, size, x, y} để chỉnh vị trí.
  logo: 'assets/logo-nu.png',

  // Ngoại hình theo ảnh chân dung (những gì nhìn thấy). Khuôn mặt thật do ảnh tham chiếu giữ.
  appearance:
    'Nữ người Việt khoảng 23 tuổi, xinh xắn tươi tắn chuẩn reviewer trẻ gần gũi, gương mặt V-line trái xoan thanh tú, ' +
    'làn da trắng sứ căng mịn, đôi mắt to tròn sáng long lanh có hồn, hàng mi cong, sống mũi cao nhỏ, đôi môi hồng đào căng mọng hay mỉm cười nhẹ duyên dáng tự nhiên; ' +
    'mái tóc rất dài màu nâu đen bồng bềnh mượt mà uốn sóng lơi nữ tính, mái bay mềm mại ôm hai bên má; không đeo kính.',
  // Khoá nhận diện bắt buộc xuyên suốt mọi cảnh và mọi clip để AI không tự đeo thêm kính hay đổi nét mặt/kiểu tóc.
  faceLock:
    'Nhân vật KHÔNG đeo kính trong suốt mọi khung hình; giữ đúng gương mặt nữ V-line thanh tú 23 tuổi, làn da trắng sứ và mái tóc rất dài màu nâu đen uốn sóng lơi bồng bềnh như ảnh chân dung.',
  body: 'Dáng người nữ tính cực đẹp và gợi cảm, vòng một đầy đặn quyến rũ, vòng eo con kiến thon gọn, bờ vai trần mảnh mai và xương quai xanh sắc nét.',
  presence:
    'Thần thái reviewer chuyên nghiệp, vui vẻ, tươi tắn, duyên dáng và gần gũi đáng tin: nói rõ chữ mạch lạc truyền cảm, gương mặt sáng cởi mở, ánh mắt có hồn giao tiếp trực diện ống kính như đang hào hứng mách món đồ hay cho một người bạn thân, ' +
    'mỉm cười nhẹ tự nhiên đúng lúc khi khoe điểm ăn tiền hoặc thấy kết quả test ưng ý; biểu cảm sinh động vừa phải theo đúng nội dung ' +
    '(ánh mắt hào hứng tò mò khi mở màn test thật, mắt sáng tươi cười nhẹ đầy bất ngờ khi thấy kết quả tốt và khoe điểm hay, khép môi mỉm cười thân thiện và gật đầu khi chốt — khẩu hình nói tự nhiên vừa tầm, TUYỆT ĐỐI không há miệng quá to, không trợn mắt, không chu môi, không làm mặt lố, không cười khặt khặt hay khúc khích cuối clip), di chuyển nhẹ nhàng và thao tác tay nhanh nhẹn dứt khoát theo từng cỡ cảnh (bước từ xa lại gần, quay cận mặt biểu cảm sắc nét, giơ sát test sản phẩm thật); ' +
    'ánh sáng tự nhiên trong trẻo chuẩn điện ảnh có chiều sâu trường ảnh đẹp tôn làn da trắng mịn và làm nổi bật sắc nét từng chi tiết sản phẩm ở tiền cảnh.',

  personality: ['vui vẻ', 'tươi tắn', 'chân thật', 'gần gũi'],
  hobbies: ['săn đồ tiện ích xinh xắn', 'làm đẹp', 'trang trí nhà cửa', 'dã ngoại nhẹ nhàng'],
  values: 'chia sẻ thật lòng những món đồ hay giá mềm bằng giọng nhẹ nhàng, nói đúng công dụng thật của sản phẩm',

  settings: [
    'phòng khách sáng sủa gọn gàng có ánh nắng mai tự nhiên chiếu xiên',
    'ban công chung cư nhiều cây xanh đầy nắng gió nhẹ buổi sáng',
    'vỉa hè con phố đẹp rợp bóng cây buổi chiều nắng vàng, hậu cảnh phố mờ sâu',
    'quán cà phê ngoài trời ánh nắng dịu, bàn đá sáng tối giản',
    'lối vào hành lang / cửa nhà sáng đẹp (hợp cảnh nhân vật bước từ phía sau tiến lại gần ống kính)',
    'góc bếp hiện đại sáng sạch cạnh bồn rửa và kệ gỗ tinh tế',
    'bàn trang điểm nhỏ xinh có gương và ánh đèn ấm tôn da',
    'phòng tắm tối giản sạch sáng trước gương lavabo',
    'sân vườn / công viên xanh mát nắng dịu buổi chiều',
    'bên cạnh xe máy / xe đạp trên con đường thoáng sạch có hàng cây xanh',
    'bờ hồ xanh mát buổi chiều nắng nhẹ lấp lánh mặt nước',
    'góc cửa sổ phòng ngủ tối giản rèm voan trắng ánh nắng nhẹ',
  ],

  // Tủ đồ: gợi cảm quyến rũ, ưu tiên áo sát nách / hai dây cổ sâu ôm dáng tôn vòng một, bờ vai và eo thon,
  // vẫn tinh tế sang đẹp để qua bộ lọc Muse / Flow và TikTok.
  concepts: {
    'ao-sat-nach-co-v-kem': {
      outfit: 'áo sát nách thun gân ôm sát cổ chữ V khoét sâu gợi cảm màu trắng kem tôn vòng một đầy đặn và bờ vai trần mảnh mai, quần short denim cạp cao màu xanh sáng',
      hair: 'tóc rất dài màu nâu đen xoã gợn sóng lơi bồng bềnh mượt mà, mái bay ôm mặt cực xinh',
      makeup: 'trang điểm trong veo tự nhiên kiểu Hàn, mắt sắc nét, má ửng hồng nhẹ, môi hồng đào căng bóng',
      fits: 'dã ngoại du lịch câu cá ngoài trời phụ kiện đời thường đồ bếp gia dụng',
    },
    'ao-sat-nach-den-quyen-ru': {
      outfit: 'áo sát nách ôm body cổ vuông rộng khoét sâu màu đen quyến rũ tôn vòng một và xương quai xanh, chân váy ôm cạp cao màu xám than',
      hair: 'tóc rất dài màu nâu đen uốn sóng lơi bồng bềnh, vén nhẹ một bên tai',
      makeup: 'trang điểm quyến rũ sắc nét, mắt long lanh, son đỏ hồng căng mọng',
      fits: 'nước hoa công nghệ làm đẹp thời trang quà tặng sang trọng',
    },
    'ao-hai-day-co-sau-hong': {
      outfit: 'áo hai dây lụa ôm dáng cổ chữ V sâu màu hồng phấn thanh lịch gợi cảm, quần jeans trắng cạp cao',
      hair: 'tóc rất dài màu nâu đen xoã gợn sóng bồng bềnh mềm mượt, mái bay nhẹ',
      makeup: 'trang điểm trong trẻo sắc nét, má hồng đào nhẹ, môi hồng căng bóng',
      fits: 'làm đẹp mỹ phẩm chăm sóc cá nhân trang trí nhà cửa',
    },
    'ao-tre-vai-kem': {
      outfit: 'áo trễ vai ôm dáng màu trắng kem khoe trọn bờ vai trần và phần ngực trên gợi cảm, chân váy chữ A cạp cao màu nâu nhạt',
      hair: 'tóc rất dài màu nâu đen xoã gợn sóng tự nhiên, mái thưa bay ôm hai bên má',
      makeup: 'trang điểm trong veo tự nhiên, má ửng hồng nhẹ, môi hồng đào căng bóng',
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
      makeup: 'trang điểm thanh tú tự nhiên, son cam đào căng bóng',
      fits: 'đồ gia dụng bếp sức khoẻ đồ dùng tiện ích làm đẹp tóc',
    },
    'ao-sat-nach-xanh-mint': {
      outfit: 'áo sát nách cổ đổ nhẹ màu xanh mint pastel ôm dáng khoe xương quai xanh và vòng một gợi cảm, chân váy xếp ly trắng',
      hair: 'tóc rất dài màu nâu đen xoã gợn sóng bồng bềnh, mái bay mềm mại',
      makeup: 'trang điểm trong trẻo tự nhiên, má hồng nhẹ, son hồng san hô',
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
  voiceStyle: 'giọng nữ trẻ trong trẻo, vui vẻ thân thiện, rõ chữ, nhịp nói nhanh gọn hào hứng vừa phải và chân thật đáng tin như đang hào hứng mách nhỏ cho một người bạn',
  delivery:
    'nhịp nhanh gọn, vui vẻ thân thiện ngay từ khung hình 0 giây, cởi mở tự nhiên không rề rà; ' +
    '2 giây đầu đưa sát sản phẩm vào ống kính bật câu hook sắc bén, sau đó đôi tay liên tục thao tác mở/xoay/thử trực tiếp sản phẩm, ' +
    'đổi góc máy linh hoạt mỗi 2.5 đến 3.5 giây (cận mặt hook cùng sản phẩm → cận cảnh macro đôi tay test chi tiết sản phẩm → trung cảnh phản ứng hài lòng tươi cười nhẹ), ' +
    'gương mặt tươi tắn tự nhiên vừa phải (không nghiêm nghị cứng nhắc, không làm mặt lố), dứt câu là khép môi mỉm cười nhẹ và gật đầu thân thiện, không cười khúc khích cuối clip',

  // Cách nói chuyện, đưa vào lời thoại.
  speakingStyle:
    'nhanh gọn, sắc sảo, gần gũi đáng tin, bật thẳng điểm ăn tiền ngay câu đầu tiên, nhấn giọng chắc chắn vào bằng chứng thật và cả điểm lưu ý của sản phẩm; ' +
    'nói thật, câu ngắn gãy gọn, không ngân nga chậm chạp',
  catchphrases: ['Bé Heo mách nhỏ nè', 'nghe Bé Heo nói này', 'tiện lắm luôn đó'],

  // Nhóm sản phẩm hợp với nhân vật: AI ưu tiên chọn nhân vật này khi để `auto`.
  fitsCategories: ['làm đẹp', 'thời trang', 'nước hoa', 'chăm sóc cá nhân', 'trang trí', 'đồ bếp', 'quà tặng', 'dã ngoại', 'câu cá'],
};
