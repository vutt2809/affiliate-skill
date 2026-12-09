// Prompt for Muse (muse.ai). Muse is a chat agent, not a generation form: it only makes a clean
// 9:16 clip with the right length, the attached pictures in the right roles and no text in the frame
// when the message says so, and it asks questions back when the message is vague. So the structured
// prompt of templates/flow-prompt.md is wrapped with an explicit header and footer.

// Warm, natural reviewer acting: cheerful and approachable with natural gentle smiles while
// speaking, expressive without overacting, and strictly no audible giggling/chuckling (especially
// in the final 2 seconds).
export const NATURAL_ACTING =
  'DIỄN XUẤT RÕ RÀNG, VUI VẺ, CUỐN HÚT VÀ CHỈNH CHU như một reviewer chuyên nghiệp gần gũi đang hào hứng chia sẻ món đồ hay với bạn thân: ' +
  'phát âm tiếng Việt tròn vành rõ chữ, nhấn nhá rõ từng ý chính, nhịp nói dứt khoát dễ nghe không nuốt chữ; ' +
  'gương mặt sáng cởi mở, ánh mắt sắc nét có hồn giao tiếp trực diện với ống kính, mỉm cười nhẹ tự nhiên đúng lúc khi chia sẻ điểm hay hoặc kết quả test ưng ý; ' +
  'biểu cảm linh hoạt vừa phải theo đúng nội dung (ánh mắt hào hứng tò mò khi mở màn kiểm chứng, mắt sáng tươi cười nhẹ đầy bất ngờ hài lòng khi soi kết quả test thật và khoe điểm hay, gật đầu tự tin khi xác nhận), ' +
  'cử chỉ tay tự nhiên giàu năng lượng (bước đi gọn gàng, nâng sản phẩm rõ trước khung hình, thao tác test thật dứt khoát). ' +
  'Giữ biểu cảm chừng mực tự nhiên: tuyệt đối không làm mặt lố, không trợn mắt há miệng quá đà, không cười phá lên và cấm tuyệt đối cười khặt khặt, cười khúc khích hay phát ra tiếng cười thành tiếng ở mọi giây, đặc biệt 2 giây cuối clip.';

// How the very last clip ends: warm closed-lip smile, steady friendly eye contact, one natural nod, zero laugh sound.
export const CLOSING_BEAT =
  'Đây là clip cuối: nhân vật nói trọn câu chốt bằng giọng vui vẻ, chắc chắn và thân thiện; ' +
  'vừa nói xong từ cuối cùng thì KHÉP MÔI MỈM CƯỜI NHẸ THÂN THIỆN (ngậm miệng gọn gàng, tuyệt đối không mở miệng cười thành tiếng), ' +
  'ánh mắt sáng nhìn thẳng ống kính đầy thiện cảm, gật đầu tự tin một lần, tay giữ sản phẩm hoặc chỉ gọn xuống góc dưới bên trái, giữ thần thái tươi tắn thoải mái tới hết khung hình cuối. ' +
  'Cấm tuyệt đối cười khặt khặt, cười khúc khích, cười thành tiếng, không nói thêm và không phát ra bất kỳ âm thanh thừa nào trong 2 giây cuối clip.';

const ROLES = {
  portrait: 'chân dung nhân vật (CHỈ lấy khuôn mặt, đường nét, tóc và kính nếu có trong ảnh, bỏ qua trang phục trong ảnh chân dung)',
  product: 'sản phẩm thật cần giới thiệu (giữ nguyên 100% hình dáng, tỉ lệ, màu sắc, nhãn và chi tiết, chỉ cầm 1 sản phẩm đúng mẫu, không nhân bản thừa)',
  outfit: 'bộ trang phục bắt buộc (nhân vật mặc đúng y hệt màu sắc, kiểu dáng và chất liệu bộ đồ này)',
  // The last frame of the previous clip: the new clip starts from it, so the two clips join without a visible cut.
  previous: 'khung hình CUỐI của clip trước: clip này nối tiếp NGAY từ khung hình đó như một cú máy liên tục không cắt (giữ Y HỆT 100% khuôn mặt, trạng thái kính mắt, kiểu tóc, màu sắc và kiểu dáng bộ trang phục đang mặc ở ảnh này, bối cảnh, ánh sáng và vị trí đồ vật)',
};

/** Pictures sent with a clip, in the order they are attached: [{key, file, label}]. Missing ones are skipped. */
export function museAttachments(images = {}) {
  return ['portrait', 'product', 'outfit', 'previous'].filter((key) => images[key]).map((key) => ({key, file: images[key], label: ROLES[key]}));
}

/**
 * body: the Flow-style prompt of one clip (buildPrompts). talking: the character speaks in the clip
 * (otherwise a voice-over is added later). Returns the one message sent to Muse.
 */
export function museWrap(body, {seconds = 10, attachments = [], talking = true, gender = 'nam', characterName = '', faceLock = '', voiceStyle = '', delivery = '', index = 1, total = 1} = {}) {
  const lines = [
    `Tạo video DỌC đúng tỉ lệ 9:16 (khung hình dọc 720x1280 trở lên, không phải ngang), dài ${seconds} giây, quay liền một cảnh thực tế bằng máy quay chuyên nghiệp. Không hỏi lại, tạo ngay.`,
  ];
  if (attachments.length) lines.push(`Ảnh đính kèm theo thứ tự: ${attachments.map((a, i) => `ảnh ${i + 1} = ${a.label}`).join('; ')}.`);
  const previousAt = attachments.findIndex((a) => a.key === 'previous');
  if (previousAt >= 0) {
    lines.push(
      `Đây là clip ${index}/${total} của CÙNG MỘT video: mở đầu bằng đúng khung hình ảnh ${previousAt + 1} rồi diễn tiếp ngay; giữ nguyên 100% trang phục, phụ kiện kính mắt, kiểu tóc, bối cảnh và ánh sáng của ảnh ${previousAt + 1} (tuyệt đối không tự thêm hay bỏ kính, không đổi màu áo/cổ áo giữa chừng).`,
    );
  }
  const portraitAt = attachments.findIndex((a) => a.key === 'portrait');
  const brief = body.replace(/^VISUAL CONSISTENCY ACROSS SHOTS\.\s*/, '').trim();
  const cleanBrief = characterName ? brief.split(characterName).join('nhân vật') : brief;
  if (portraitAt >= 0) {
    const extraLock = faceLock && !cleanBrief.includes(faceLock) ? ` ${faceLock}` : '';
    lines.push(
      `Khuôn mặt, kính, kiểu tóc và độ tuổi của nhân vật phải giống hệt ảnh ${portraitAt + 1} (không trẻ hoá, không đổi kiểu tóc, không đổi nét mặt).${extraLock}`,
    );
  }
  lines.push(talking
    ? `Nhân vật nói trực tiếp bằng tiếng Việt, khẩu hình khớp đúng lời thoại, ${voiceStyle || `giọng ${/^n[ữu]/i.test(gender) ? 'nữ' : 'nam'} trẻ tự nhiên`}, rõ chữ, không nói thừa.`
    : 'Nhân vật không nói; chỉ có âm thanh môi trường tự nhiên.');
  if (talking) {
    lines.push(
      `Nhân vật bắt đầu nói NGAY từ khung hình đầu tiên (không im lặng đầu clip, không chào hỏi thừa), ${delivery || 'giọng rõ ràng mạch lạc, nhịp nhanh gọn cuốn hút, vui vẻ thân thiện, đi thẳng trọng tâm, đổi cỡ cảnh và góc máy mượt mà mỗi 2.5 đến 3.2 giây (không đứng im một góc máy tĩnh)'}.`,
    );
    lines.push(NATURAL_ACTING);
    if (index === 1) {
      lines.push(
        'BỐ CỤC QUAY TẬP TRUNG SẢN PHẨM & ĐA DẠNG GÓC MÁY ĐIỆN ẢNH (CLIP MỞ MÀN): ' +
        'Quay theo đúng chuyển động và góc máy trong phần Hành động/Góc máy bên dưới — tuyệt đối không đứng đơ một góc tĩnh suốt clip. ' +
        'Giây 0–3 là cú máy Hook MẠNH & RÕ SẢN PHẨM (linh hoạt theo kịch bản: bước từ phía sau/xa tiến lại gần ống kính rồi giơ rõ sản phẩm, quay cận mặt rõ biểu cảm cuốn hút rồi đưa sản phẩm sát camera, hoặc góc máy lùi theo bước đi ngoài đường/trong không gian dùng thật) để người xem nhìn 0.5 giây nhận ra ngay là món gì và bị giữ chân lập tức; ' +
        'Giây 3–7.5 chuyển góc CẬN CẢNH / MACRO hoặc góc nghiêng 45° quay sắc nét đôi tay nhân vật mở, đổ, thoa, bấm, xoay hoặc test trực tiếp công dụng chính để sản phẩm chiếm tâm điểm khung hình rõ nét; ' +
        'Giây 7.5–10 đổi sang góc CẬN MẶT hoặc trung cảnh có chiều sâu trường ảnh đẹp bắt trọn phản ứng chân thật đầy bất ngờ/hài lòng của nhân vật khi mở câu tò mò nối liền sang clip sau.',
      );
    } else if (index === total) {
      lines.push(
        'BỐ CỤC QUAY TẬP TRUNG SẢN PHẨM & GIỮ CHÂN TỚI CUỐI (CLIP CHỐT ĐƠN): ' +
        'Đổi ít nhất 2–3 góc quay rõ rệt (tránh đứng yên một chỗ). Giây 0–4.5 quay CẬN CẢNH / góc nghiêng soi thẳng chi tiết thực tế hoặc lưu ý quan trọng của sản phẩm trên tay nhân vật sắc nét; ' +
        'Giây 4.5–7.5 cắt sang góc CẬN MẶT rõ ánh mắt chân thật khi nhân vật chốt rõ ai nên mua / đáng tiền ở điểm nào; ' +
        'Giây 7.5–10 chuyển trung cảnh năng lượng, gương mặt vui vẻ thân thiện và đáng tin, tươi cười nhẹ tự nhiên khi chốt ưu đãi và hướng tay chỉ gọn xuống góc dưới bên trái màn hình.',
      );
    } else {
      lines.push(
        'BỐ CỤC QUAY GIỮ NHỊP & ĐA GÓC MÁY: đổi 3 góc quay rõ rệt mỗi ~3 giây — kết hợp CẬN CẢNH đôi tay thao tác thử nghiệm thực tế, góc nghiêng/qua vai theo bối cảnh thật, và góc CẬN MẶT bắt trọn biểu cảm chân thật khi nhân vật nói liền mạch sang clip tiếp theo.',
      );
    }
  }
  if (index < total) lines.push('Clip KẾT THÚC khi nhân vật đang nói dở hoặc đang làm dở một động tác test sản phẩm (nét mặt giữ tươi tắn liền mạch, không chào tạm biệt, không đứng đơ hay cười khặt khặt cuối clip) để nối sang clip sau mượt mà.');
  else if (talking) lines.push(CLOSING_BEAT);
  lines.push(cleanBrief);
  lines.push(
    'YÊU CẦU CỨNG: trong khung hình không có chữ, phụ đề, logo, tên thương hiệu, giá tiền hay mã QR; cảnh quay camera thô nên TUYỆT ĐỐI KHÔNG vẽ icon giỏ hàng, nút mua, mũi tên, nốt nhạc TikTok, giao diện app hay watermark kể cả khi nhân vật chỉ tay nói câu giỏ hàng, trừ nhãn in sẵn trên sản phẩm đính kèm (lời thoại vẫn nói đủ từng câu, kể cả câu kêu gọi giỏ hàng). Âm thanh chỉ gồm giọng nói đúng lời thoại và tiếng động tự nhiên của thao tác với sản phẩm: không tiếng cười khặt khặt/khúc khích, không âm thanh thừa, không nhạc nền. Không hỏi lại, tạo ngay.',
  );
  return lines.join('\n');
}
