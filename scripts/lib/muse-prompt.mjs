// Prompt for Muse (muse.ai). Muse is a chat agent, not a generation form: it only makes a clean
// 9:16 clip with the right length, the attached pictures in the right roles and no text in the frame
// when the message says so, and it asks questions back when the message is vague. So the structured
// prompt of templates/flow-prompt.md is wrapped with an explicit header and footer.

// Warm, natural acting of a real person talking to a friend while filming themselves on a phone:
// cheerful with natural gentle smiles, small real expression changes, no announcer diction, no
// overacting, and strictly no audible giggling/chuckling (especially in the final 2 seconds).
export const NATURAL_ACTING =
  'DIỄN XUẤT NHƯ NGƯỜI THẬT ĐANG KỂ CHUYỆN CHO BẠN BÈ NGHE, VUI VẺ TỰ NHIÊN: ' +
  'nói chuyện đời thường chứ không đọc, thỉnh thoảng nhìn xuống sản phẩm rồi nhìn lên máy, có ngắt hơi và nhịp nói lên xuống như người thật, phát âm rõ chữ nhưng không nhấn từng chữ kiểu phát thanh viên; ' +
  'gương mặt cởi mở, nét mặt đổi nhỏ và thật theo nội dung (tò mò lúc bắt đầu thử, ngạc nhiên nhẹ khi thấy kết quả, hài lòng khi khoe điểm hay), chớp mắt và thở bình thường, mỉm cười nhẹ tự nhiên đúng lúc; ' +
  'cử chỉ tay đời thường (cầm, xoay, đưa sản phẩm lại gần máy, thao tác thật dứt khoát, đôi khi hơi vụng như người thật). ' +
  'Giữ biểu cảm chừng mực tự nhiên: tuyệt đối không làm mặt lố, không trợn mắt há miệng quá đà, không cười phá lên và cấm tuyệt đối cười khặt khặt, cười khúc khích hay phát ra tiếng cười thành tiếng ở mọi giây, đặc biệt 2 giây cuối clip.';

// How the very last clip ends: warm closed-lip smile, steady friendly eye contact, one small natural
// gesture (a light nod, a raised eyebrow or the product brought closer), zero laugh sound.
export const CLOSING_BEAT =
  'Đây là clip cuối: nhân vật nói trọn câu chốt bằng giọng vui vẻ, chắc chắn và thân thiện; ' +
  'vừa nói xong từ cuối cùng thì KHÉP MÔI MỈM CƯỜI NHẸ THÂN THIỆN (ngậm miệng gọn gàng, tuyệt đối không mở miệng cười thành tiếng), ' +
  'ánh mắt nhìn thẳng ống kính đầy thiện cảm, làm đúng MỘT cử chỉ nhỏ tự nhiên (gật nhẹ, hoặc nhướn mày, hoặc đưa sản phẩm lại gần máy), tay giữ sản phẩm hoặc chỉ gọn xuống góc dưới bên trái, giữ thần thái thoải mái tới hết khung hình cuối. ' +
  'Cấm tuyệt đối cười khặt khặt, cười khúc khích, cười thành tiếng, không nói thêm và không phát ra bất kỳ âm thanh thừa nào trong 2 giây cuối clip.';

import {CAMERA_STYLES, DEFAULT_CAMERA_STYLE} from './creative-catalog.mjs';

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
 *   cameraStyle  one of creative-catalog CAMERA_STYLES `describe` (how the phone is held); default = a person filming themselves
 *   guest        description of a one-time person (script.json `guest`) when there is no portrait photo
 *   dialect      speech region line (creative-catalog DIALECTS) added to the voice line
 */
export function museWrap(body, {seconds = 10, attachments = [], talking = true, gender = 'nam', characterName = '', faceLock = '', voiceStyle = '', delivery = '', cameraStyle = '', guest = '', dialect = '', index = 1, total = 1} = {}) {
  const lines = [
    `Tạo video DỌC đúng tỉ lệ 9:16 (khung hình dọc 720x1280 trở lên, không phải ngang), dài ${seconds} giây, quay liền một cảnh như video TikTok của người thật tự quay bằng điện thoại cầm tay. Không hỏi lại, tạo ngay.`,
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
  } else if (guest) {
    lines.push(`Người trong video là một người thường (không phải người nổi tiếng): ${guest}. Giữ nguyên khuôn mặt, kiểu tóc và trang phục của người này xuyên suốt clip${previousAt >= 0 ? ` và đúng như trong ảnh ${previousAt + 1}` : ''}.`);
  }
  const voiceLine = [voiceStyle || `giọng ${/^n[ữu]/i.test(gender) ? 'nữ' : 'nam'} trẻ tự nhiên`, dialect].filter(Boolean).join(', ');
  lines.push(talking
    ? `Nhân vật nói trực tiếp bằng tiếng Việt, khẩu hình khớp đúng lời thoại, ${voiceLine}, rõ chữ, không nói thừa.`
    : 'Nhân vật không nói; chỉ có âm thanh môi trường tự nhiên.');
  if (talking) {
    lines.push(
      `Nhân vật bắt đầu nói NGAY từ khung hình đầu tiên (không im lặng đầu clip, không chào hỏi thừa), ${delivery || 'giọng tự nhiên như đang trò chuyện, nhịp gọn cuốn hút, vui vẻ thân thiện, đi thẳng trọng tâm'}.`,
    );
    lines.push(NATURAL_ACTING);
    const how = cameraStyle || CAMERA_STYLES[DEFAULT_CAMERA_STYLE].describe;
    const phase =
      index === 1
        ? 'Giây 0–3 phải RÕ SẢN PHẨM ngay: người nói nhìn máy và đưa sản phẩm vào khung (hoặc đang thao tác với nó) để người xem nhận ra món gì chỉ trong nửa giây; sau đó chuyển sang thao tác thật với sản phẩm, và những giây cuối của clip kết thúc ở nhịp nối sang clip sau.'
        : index === total
          ? 'Clip chốt: tiếp nối đúng động tác của clip trước, nói điểm hay còn lại rồi chốt gọn; những giây cuối nhìn thẳng máy, tay chỉ gọn xuống góc dưới bên trái màn hình.'
          : 'Clip giữa: tiếp nối đúng động tác và câu nói của clip trước, thao tác thật với sản phẩm và kết thúc ở nhịp nối sang clip sau.';
    lines.push(
      `KIỂU QUAY: ${how} Mỗi clip là MỘT cú quay liền, không cắt cảnh kiểu dựng phim; chỉ đổi khung bằng động tác thật của người quay (đưa sản phẩm sát máy, lia xuống đôi tay, xoay máy một chút), tối đa 1–2 lần. ${phase} Sản phẩm luôn rõ nét và chiếm phần lớn khung hình lúc thao tác.`,
    );
  }
  if (index < total) lines.push('Clip KẾT THÚC khi nhân vật đang nói dở hoặc đang làm dở một động tác thử sản phẩm (nét mặt giữ tươi tắn liền mạch, không chào tạm biệt, không đứng đơ hay cười khặt khặt cuối clip) để nối sang clip sau mượt mà.');
  else if (talking) lines.push(CLOSING_BEAT);
  lines.push(cleanBrief);
  lines.push(
    'YÊU CẦU CỨNG: trong khung hình không có chữ, phụ đề, logo, tên thương hiệu, giá tiền hay mã QR; cảnh quay camera thô nên TUYỆT ĐỐI KHÔNG vẽ icon giỏ hàng, nút mua, mũi tên, nốt nhạc TikTok, giao diện app hay watermark kể cả khi nhân vật chỉ tay nói câu giỏ hàng, trừ nhãn in sẵn trên sản phẩm đính kèm (lời thoại vẫn nói đủ từng câu, kể cả câu kêu gọi giỏ hàng). Âm thanh chỉ gồm giọng nói đúng lời thoại và tiếng động tự nhiên của thao tác với sản phẩm: không tiếng cười khặt khặt/khúc khích, không âm thanh thừa, không nhạc nền. Không hỏi lại, tạo ngay.',
  );
  return lines.join('\n');
}
