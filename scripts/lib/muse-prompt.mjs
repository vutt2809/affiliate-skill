// Prompt for Muse (muse.ai). Muse is a chat agent, not a generation form: it only makes a clean
// 9:16 clip with the right length, the attached pictures in the right roles and no text in the frame
// when the message says so, and it asks questions back when the message is vague. So the structured
// prompt of templates/flow-prompt.md is wrapped with an explicit header and footer.

const ROLES = {
  portrait: 'chân dung nhân vật (giữ nguyên khuôn mặt, kính, kiểu tóc)',
  product: 'sản phẩm (giữ nguyên hình dáng, màu sắc, chi tiết)',
  outfit: 'bộ trang phục (nhân vật mặc đúng bộ này)',
};

/** Pictures sent with a clip, in the order they are attached: [{key, file, label}]. Missing ones are skipped. */
export function museAttachments(images = {}) {
  return ['portrait', 'product', 'outfit'].filter((key) => images[key]).map((key) => ({key, file: images[key], label: ROLES[key]}));
}

/**
 * body: the Flow-style prompt of one clip (buildPrompts). talking: the character speaks in the clip
 * (otherwise a voice-over is added later). Returns the one message sent to Muse.
 */
export function museWrap(body, {seconds = 10, attachments = [], talking = true, gender = 'nam', characterName = ''} = {}) {
  const lines = [
    `Tạo video DỌC đúng tỉ lệ 9:16 (khung hình dọc 720x1280 trở lên, không phải ngang), dài ${seconds} giây, quay liền một cảnh, chất lượng điện ảnh. Không hỏi lại, tạo ngay.`,
  ];
  if (attachments.length) lines.push(`Ảnh đính kèm theo thứ tự: ${attachments.map((a, i) => `ảnh ${i + 1} = ${a.label}`).join('; ')}.`);
  const portraitAt = attachments.findIndex((a) => a.key === 'portrait');
  if (portraitAt >= 0) lines.push(`Khuôn mặt, kính, kiểu tóc và độ tuổi của nhân vật phải giống hệt ảnh ${portraitAt + 1} (không trẻ hơn, không đổi kiểu tóc).`);
  lines.push(talking
    ? `Nhân vật nói trực tiếp bằng tiếng Việt, khẩu hình khớp đúng lời thoại, giọng ${/^n[ữu]/i.test(gender) ? 'nữ' : 'nam'} trẻ tự nhiên, rõ chữ.`
    : 'Nhân vật không nói; chỉ có âm thanh môi trường tự nhiên.');
  // The Flow prompt starts with its own header line; the rest is the brief itself.
  // The character's name is dropped: Muse printed it on the product ("Vũ Kay" embossed on a bottle).
  const brief = body.replace(/^VISUAL CONSISTENCY ACROSS SHOTS\.\s*/, '').trim();
  lines.push(characterName ? brief.split(characterName).join('nhân vật') : brief);
  lines.push('YÊU CẦU CỨNG: trong khung hình không có chữ, phụ đề, logo, tên thương hiệu, giá tiền hay mã QR, không để chữ hoặc logo thương hiệu nào đọc được, trừ nhãn in sẵn trên chính sản phẩm đính kèm (lời thoại vẫn nói đủ từng câu, kể cả câu kêu gọi giỏ hàng). Không hỏi lại, tạo ngay.');
  return lines.join('\n');
}
