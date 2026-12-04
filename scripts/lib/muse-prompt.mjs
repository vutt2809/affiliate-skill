// Prompt for Muse (muse.ai). Muse is a chat agent, not a generation form: it only makes a clean
// 9:16 clip with the right length, the attached pictures in the right roles and no text in the frame
// when the message says so, and it asks questions back when the message is vague. So the structured
// prompt of templates/flow-prompt.md is wrapped with an explicit header and footer.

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
      `Nhân vật bắt đầu nói NGAY từ khung hình đầu tiên (không im lặng đầu clip, không chào hỏi thừa), ${delivery || 'nhịp nhanh gọn, năng lượng cao, biểu cảm cuốn hút, đổi góc máy mỗi 2.5 đến 3.5 giây'}.`,
    );
    if (index === 1) {
      lines.push(
        'BỐ CỤC QUAY TẬP TRUNG SẢN PHẨM (CLIP MỞ MÀN): Giây 0–2.5 là cú máy Hook bắt mắt — nhân vật đưa sát sản phẩm vào gần ống kính hoặc thao tác trực quan gây tò mò ngay lập tức kèm biểu cảm cuốn hút; Giây 2.5–7 chuyển góc CẬN CẢNH / MACRO quay sát bàn tay nhân vật mở, bấm, bóp, xoay hoặc thử trực tiếp chất liệu và công dụng thật để sản phẩm chiếm tâm điểm khung hình rõ nét; Giây 7–10 trung cảnh nhân vật trải nghiệm hào hứng.',
      );
    } else if (index === total) {
      lines.push(
        'BỐ CỤC QUAY TẬP TRUNG SẢN PHẨM (CLIP CHỐT ĐƠN): Giây 0–5.5 quay CẬN CẢNH chi tiết đắt giá của sản phẩm đang dùng thực tế trên tay nhân vật sắc nét; Giây 5.5–10 chuyển trung cảnh nhân vật rạng rỡ chốt ưu đãi và hướng tay chỉ dứt khoát xuống góc dưới bên trái màn hình.',
      );
    } else {
      lines.push(
        'BỐ CỤC QUAY GIỮ NHỊP: Giây 0–6 quay CẬN CẢNH đôi tay nhân vật thao tác thử nghiệm chi tiết thật của sản phẩm; Giây 6–10 trung cảnh nhân vật hào hứng nói liền mạch sang clip tiếp theo.',
      );
    }
  }
  if (index < total) lines.push('Clip KẾT THÚC khi nhân vật đang nói dở hoặc giữ tự nhiên động tác (không chào tạm biệt, không đứng đơ cuối clip) để nối sang clip sau mượt mà.');
  else if (total > 1) lines.push('Đây là clip cuối: nhân vật nói trọn câu chốt rõ ràng và mỉm cười tự nhiên tới giây cuối.');
  lines.push(cleanBrief);
  lines.push(
    'YÊU CẦU CỨNG: trong khung hình không có chữ, phụ đề, logo, tên thương hiệu, giá tiền hay mã QR; cảnh quay camera thô nên TUYỆT ĐỐI KHÔNG vẽ icon giỏ hàng, nút mua, mũi tên, nốt nhạc TikTok, giao diện app hay watermark kể cả khi nhân vật chỉ tay nói câu giỏ hàng, trừ nhãn in sẵn trên sản phẩm đính kèm (lời thoại vẫn nói đủ từng câu, kể cả câu kêu gọi giỏ hàng). Không hỏi lại, tạo ngay.',
  );
  return lines.join('\n');
}
