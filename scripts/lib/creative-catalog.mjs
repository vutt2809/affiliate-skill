// Danh mục "công thức sáng tạo" của một video: ai xuất hiện, cách review, hook, kết bài, kiểu quay, giọng.
// Mỗi video khai các id này trong script.json (presenter, reviewFormat, hookFormula, ctaFormula,
// cameraStyle, voice); new-video.mjs gợi ý id lâu chưa dùng, lint kiểm id và chống trùng (variety.mjs),
// prompt lấy `describe` ở đây. Cách dùng và ví dụ: docs/kich-ban.md (mục 2, 2b, 2g, 2i, 2j).
//
// Mọi câu mẫu (`example`) phải: gọi được tên sản phẩm ngay sau câu cảm thán, KHÔNG có con số giá,
// và CTA mẫu phải có "giỏ hàng". test/creative.test.mjs kiểm các điều đó.
import {fold} from './util.mjs';

// ---------------------------------------------------------------------------
// Giọng nói theo vùng (character.dialect): đưa vào prompt giọng của nhân vật / người dùng một lần.
// ---------------------------------------------------------------------------
export const DIALECTS = {
  nam: 'nói giọng miền Nam Việt Nam tự nhiên (ngữ điệu, cách nhấn nhá và nhịp nói của người Sài Gòn / miền Tây), không giọng Bắc, không giọng phát thanh viên',
  bac: 'nói giọng miền Bắc Việt Nam tự nhiên (giọng Hà Nội), không giọng phát thanh viên',
  trung: 'nói giọng miền Trung Việt Nam tự nhiên, rõ chữ, không giọng phát thanh viên',
};

// ---------------------------------------------------------------------------
// Ai xuất hiện trong khung hình
// ---------------------------------------------------------------------------
export const PRESENTERS = {
  character: {
    label: 'Nhân vật của kênh',
    describe: 'Nhân vật của kênh (characters/<id>) nói trực tiếp trong clip, khớp môi.',
    speaks: true,
    needsPortrait: true,
    voiceover: false,
  },
  guest: {
    label: 'Người dùng một lần',
    describe: 'Một người thường dùng một lần, tả bằng chữ trong script.json `guest`, nói trực tiếp trong clip, khớp môi.',
    speaks: true,
    needsPortrait: false,
    voiceover: false,
  },
  faceless: {
    label: 'Người không lộ mặt',
    describe: 'Người chỉ thấy từ cổ trở xuống, từ phía sau hoặc qua gương che mặt bằng điện thoại; không ai nói trong clip, lời được lồng sau.',
    speaks: false,
    needsPortrait: false,
    voiceover: true,
    fits: ['ao', 'quan', 'vay', 'dam', 'giay', 'dep', 'tui xach', 'kinh mat', 'dong ho', 'phu kien', 'thoi trang', 'khau trang', 'nuoc hoa', 'kem duong', 'sua tam', 'son', 'toc', 'ban chai'],
  },
  hands: {
    label: 'Chỉ thấy đôi tay',
    describe: 'Chỉ thấy đôi tay (góc nhìn ngôi thứ nhất), không thấy mặt; không ai nói trong clip, lời được lồng sau.',
    speaks: false,
    needsPortrait: false,
    voiceover: true,
    fits: ['bep', 'gia dung', 'cong nghe', 'tay rua', 've sinh', 'dung cu', 'cu sac', 'sac nhanh', 'cap sac', 'den pin', 'nha cua', 'do dung', 'noi', 'chao', 'tai nghe', 'dien thoai', 'op lung', 'may xay', 'binh nuoc'],
  },
  product: {
    label: 'Chỉ sản phẩm trong nhà thật',
    describe: 'Sản phẩm đặt trong nhà thật, tay có thể thoáng qua, không phải cảnh quảng cáo studio; không ai nói, lời được lồng sau.',
    speaks: false,
    needsPortrait: false,
    voiceover: true,
    fits: ['trang tri', 'decor', 'den ngu', 'den ban', 'den led', 'binh hoa', 'hoa', 'nen thom', 'tuong', 'phong thuy', 'tra', 'ca phe', 'banh', 'thuc pham', 'gia vi', 'do an', 'thu bong', 'khung anh'],
  },
};
export const PRESENTER_IDS = Object.keys(PRESENTERS);
/** Presenters with nobody speaking in the clip: the narration is SaydiVoice. */
export const FACELESS_PRESENTERS = PRESENTER_IDS.filter((id) => PRESENTERS[id].voiceover);

// ---------------------------------------------------------------------------
// Cách review (mạch nội dung)
// ---------------------------------------------------------------------------
export const REVIEW_FORMATS = {
  test_nhanh: {label: 'Thử nhanh', describe: 'Nói tên sản phẩm, thử ngay một công dụng, phản ứng thật, rồi giỏ hàng.', presenters: PRESENTER_IDS},
  mo_hop: {label: 'Mở hộp', describe: 'Mở hộp, lấy từng món ra, nhận xét lần đầu cầm.', presenters: ['hands', 'character', 'guest']},
  cu_vs_moi: {label: 'Đồ cũ và đồ mới', describe: 'Đồ cũ phiền chỗ nào, đổi sang món này khác ra sao (quay hai thứ cạnh nhau).', presenters: ['hands', 'character']},
  mot_ngay_dung: {label: 'Một ngày dùng', describe: 'Lồng sản phẩm vào thói quen thật (sáng dậy, nấu cơm, đi làm, tối về).', presenters: ['character', 'guest', 'faceless']},
  san_deal: {label: 'Săn deal', describe: 'Năng lượng săn deal: hook giá hời, khoe nhanh hai điểm hay, thang giá phủ định, chốt.', presenters: ['character', 'guest'], deal: true},
  ba_ly_do: {label: 'Ba lý do', describe: '"Ba lý do tui giữ món này", mỗi lý do một cảnh.', presenters: PRESENTER_IDS},
  ke_chuyen: {label: 'Kể chuyện', describe: 'Một chuyện nhỏ thật (mua tặng mẹ, bạn cùng phòng mượn hoài) rồi tới sản phẩm.', presenters: ['character', 'guest']},
  phan_ung: {label: 'Phản ứng trước', describe: 'Mở bằng phản ứng mặt và giọng trước kết quả, rồi tua lại cách làm.', presenters: ['character', 'guest']},
  asmr: {label: 'ASMR', describe: 'Ít lời, âm thanh thao tác (bóc, rót, bấm, xịt) là chính, lời ngắn ở cuối video.', presenters: ['hands', 'product']},
  hoi_dap: {label: 'Tự hỏi tự đáp', describe: 'Tự đặt câu hỏi hay gặp về sản phẩm rồi thử để trả lời (không giả làm bình luận của người khác).', presenters: PRESENTER_IDS},
};
export const REVIEW_FORMAT_IDS = Object.keys(REVIEW_FORMATS);

// ---------------------------------------------------------------------------
// Hook (câu mở đầu). [SP] = tên sản phẩm đời thường. Hook nhóm săn deal (deal: true) là câu cảm thán
// đứng trước, câu ngay sau phải gọi tên sản phẩm; không có con số giá.
// ---------------------------------------------------------------------------
export const HOOKS = {
  deal_gia_nay: {group: 'Săn deal', deal: true, example: 'Giá này mà không mua thì mua giá nào các bạn ơi, [SP] đây nè!'},
  deal_ne_nhat: {group: 'Săn deal', deal: true, example: 'Nể nhất ai gặp giá này mà bỏ qua, [SP] nha mọi người.'},
  deal_ba_con: {group: 'Săn deal', deal: true, example: 'Bà con ơi giá hời tới rồi! [SP] mà giá vầy là hết nói.'},
  deal_ay_cha: {group: 'Săn deal', deal: true, example: 'Ấy chà chà, deal hời tới rồi nè! [SP] luôn nha.'},
  deal_dung_luot: {group: 'Săn deal', deal: true, example: 'Khoan lướt đã, [SP] đang có giá dễ thương lắm nè.'},
  bat_ngo: {group: 'Bất ngờ', example: 'Ủa sao [SP] nhỏ xíu vầy mà [điểm hay] được vậy trời?'},
  noi_dau: {group: 'Nỗi phiền', example: 'Ai nhà có [vấn đề] thì nhìn [SP] này nè.'},
  thu_lien: {group: 'Hành động trước', example: 'Đổ thử [SP] vô nè, coi nó [kết quả].'},
  cau_hoi: {group: 'Câu hỏi', example: '[SP] có [khả năng] thiệt không? Thử liền cho coi.'},
  thu_nhan: {group: 'Kể / thú nhận', example: 'Mua [SP] định tặng mẹ mà giờ tui xài luôn rồi.'},
  phan_ung: {group: 'Phản ứng', example: 'Trời đất ơi… [SP] mà [kết quả] luôn hả?'},
  so_sanh: {group: 'Cũ và mới', example: '[Đồ cũ] với [SP] nè, nhìn khác liền.'},
  bo_tui: {group: 'Mẹo', example: 'Mẹo nhỏ với [SP] mà nhiều người chưa biết nè.'},
  asmr_mo: {group: 'ASMR', example: '…nghe đã tai chưa, [SP] đó.'},
};
export const HOOK_IDS = Object.keys(HOOKS);

// ---------------------------------------------------------------------------
// Kết bài (câu chốt có "giỏ hàng", nhắc đúng một lần ở cuối video)
// ---------------------------------------------------------------------------
export const CTAS = {
  chot_keo_mat: {deal: true, example: 'Chốt ngay kẻo mất deal hời này nhé, giỏ hàng góc trái đó.'},
  dung_trach_em: {deal: true, example: 'Giá này mà không mua thì lần sau đừng có trách em nhé, bấm giỏ hàng liền đi.'},
  ung_thi_bam: {example: 'Ưng thì bấm giỏ hàng góc trái coi giá của mình liền nha.'},
  de_san: {example: 'Tui để sẵn ở giỏ hàng góc trái rồi đó, vô coi giá của bạn nha.'},
  moi_tk_mot_gia: {example: 'Mỗi tài khoản một giá á, bấm giỏ hàng góc trái coi của bạn bao nhiêu nha.'},
  ru_ban: {example: 'Tag đứa bạn hay than [vấn đề] vô đây, rồi bấm giỏ hàng góc trái nha.'},
  nhe_nhang: {example: 'Ai cần thì giỏ hàng góc trái nha, tui dùng thấy ưng thiệt.'},
  asmr_cuoi: {example: 'Giỏ hàng góc trái nha.'},
};
export const CTA_IDS = Object.keys(CTAS);

// ---------------------------------------------------------------------------
// Kiểu quay: như người thật tự quay bằng điện thoại, một cú liền mỗi clip (không dựng phim).
// `describe` đi thẳng vào prompt.
// ---------------------------------------------------------------------------
export const CAMERA_STYLES = {
  selfie_cam_tay: {
    label: 'Selfie cầm tay',
    describe: 'Người nói cầm điện thoại camera trước ngang tầm mặt, tay hơi rung tự nhiên, khung hình lệch nhẹ; thỉnh thoảng đưa sản phẩm sát ống kính, bị mất nét một nhịp rồi nét lại.',
    presenters: ['character', 'guest'],
  },
  dien_thoai_dung_ban: {
    label: 'Điện thoại dựng trên bàn',
    describe: 'Điện thoại dựng trên bàn hoặc kệ, góc hơi thấp, máy đứng yên; người ngồi nói và thao tác với sản phẩm trước máy.',
    presenters: ['character', 'guest'],
  },
  nguoi_khac_quay: {
    label: 'Người khác cầm máy quay',
    describe: 'Có người khác cầm điện thoại quay, máy đi theo hơi trễ so với người nói, có lúc lia xuống đôi tay rồi lia lên mặt.',
    presenters: ['character', 'guest', 'faceless'],
  },
  pov_tay: {
    label: 'Góc nhìn đôi tay',
    describe: 'Góc nhìn mắt người dùng nhìn xuống đôi tay đang làm, máy rung rất nhẹ theo nhịp thở, không thấy mặt.',
    presenters: ['hands'],
  },
  tu_tren_xuong: {
    label: 'Từ trên nhìn xuống',
    describe: 'Điện thoại chĩa thẳng xuống mặt bàn, đôi tay vào ra khung hình, sản phẩm nằm giữa khung.',
    presenters: ['hands', 'product'],
  },
  guong: {
    label: 'Quay qua gương',
    describe: 'Quay qua gương phòng tắm hoặc phòng ngủ, điện thoại che một phần mặt nên không thấy rõ khuôn mặt.',
    presenters: ['faceless', 'guest'],
  },
  vlog_di_bo: {
    label: 'Vừa đi vừa nói',
    describe: 'Vừa đi vừa nói ngoài đường, chợ hoặc hành lang, tay cầm điện thoại camera trước, khung hình lắc nhẹ theo bước chân.',
    presenters: ['character', 'guest'],
  },
};
export const CAMERA_STYLE_IDS = Object.keys(CAMERA_STYLES);

/** Camera style used when script.json has none (older scripts): a person filming themselves. */
export const DEFAULT_CAMERA_STYLE = 'selfie_cam_tay';

/** Default camera style of a presenter that has none in script.json. */
export const DEFAULT_CAMERA_BY_PRESENTER = {
  character: 'selfie_cam_tay',
  guest: 'selfie_cam_tay',
  hands: 'pov_tay',
  faceless: 'nguoi_khac_quay',
  product: 'tu_tren_xuong',
};

// ---------------------------------------------------------------------------
// Tra cứu
// ---------------------------------------------------------------------------
const TABLES = {presenter: PRESENTERS, reviewFormat: REVIEW_FORMATS, hookFormula: HOOKS, ctaFormula: CTAS, cameraStyle: CAMERA_STYLES};

/** The catalog id a free-text value stands for ("Deal Ba Con" → deal_ba_con), or null. */
export function catalogId(axis, value) {
  const table = TABLES[axis];
  if (!table || value == null) return null;
  const key = fold(String(value)).replace(/\s+/g, '_');
  return Object.keys(table).find((id) => fold(id).replace(/\s+/g, '_') === key) ?? null;
}

/** Whether a hook / CTA / review format is the bargain-hunting kind (needs the "each account sees its own price" line). */
export function isDealId(axis, value) {
  const id = catalogId(axis, value);
  return Boolean(id && TABLES[axis][id].deal);
}

/** Whether the script uses any bargain-hunting wording on one of its three axes. */
export const isDealVideo = (spec) =>
  isDealId('hookFormula', spec?.hookFormula) || isDealId('ctaFormula', spec?.ctaFormula) || isDealId('reviewFormat', spec?.reviewFormat);

/** Whether a presenter suits a product (by words of its name / category); character and guest suit everything. */
export function presenterFits(id, productText = '') {
  const fits = PRESENTERS[id]?.fits;
  if (!fits) return Boolean(PRESENTERS[id]);
  const text = ` ${fold(productText)} `;
  // Whole words / phrases only ("ao" must not match "bao"): the lists spell every form out.
  return fits.some((key) => text.includes(` ${key} `));
}

/**
 * ids ordered for the next video: never used first (catalog order), then the longest ago used.
 * `recent` = values of the axis in recent videos, newest first (null / unknown values are ignored).
 */
export function freshOrder(ids, recent = []) {
  // Recent values come from folded fingerprints ("deal ba con", "vi adam"): compare in one normal form.
  const key = (v) => fold(String(v ?? '')).replace(/\s+/g, '_');
  const age = (id) => {
    const i = recent.findIndex((v) => v != null && key(v) === key(id));
    return i < 0 ? Infinity : i;
  };
  return ids.map((id, order) => ({id, order, age: age(id)})).sort((a, b) => b.age - a.age || a.order - b.order).map((x) => x.id);
}

/** Free choice of an id with the fewest recent uses: first of freshOrder after dropping `exclude`. */
export function pickLeastRecent(ids, recent = [], {exclude = []} = {}) {
  const open = freshOrder(ids, recent).filter((id) => !exclude.includes(id));
  return open[0] ?? freshOrder(ids, recent)[0] ?? null;
}
