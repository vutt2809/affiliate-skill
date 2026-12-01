// =============================================================================
//  CẤU HÌNH ĐĂNG VIDEO LÊN CÁC KÊNH (qua Zernio, https://zernio.com)
//  Dùng bởi scripts/publish.mjs và lệnh /dang-video.
// =============================================================================
//
//  API KEY: KHÔNG ghi key vào file này. Đặt key trong .env (bắt đầu từ .env.example), mỗi tài khoản
//  Zernio một biến:
//      ZERNIO_API_KEY=sk_...            (một tài khoản Zernio thì dùng tên này)
//      ZERNIO_API_KEY_2=sk_...          (có thêm tài khoản Zernio khác: đặt tên khác rồi ghi vào apiKeyEnv)
//
//  TÀI KHOẢN: kết nối TikTok/YouTube/Facebook/Instagram của bạn trong dashboard Zernio, rồi
//      node scripts/publish.mjs accounts
//  in sẵn từng dòng {platform, accountId, apiKeyEnv} để dán vào `accounts` của kênh bên dưới.
//  XOAY CẤU HÌNH: một kênh gom được tài khoản từ nhiều key Zernio; thêm kênh mới (bộ tài khoản
//  khác) thì video được chia cho các kênh, mỗi video chỉ lên một kênh.
// =============================================================================

import {withLocal} from './scripts/lib/local-config.mjs';

const config = {
  timezone: 'Asia/Ho_Chi_Minh',

  // /dang-video lấp lịch cho bấy nhiêu ngày tới (tính cả hôm nay).
  daysAhead: 3,

  // Slot đăng phải cách thời điểm lên lịch ít nhất bấy nhiêu phút.
  minLeadMinutes: 20,

  // Luật sản phẩm: một ngày không bao giờ có 2 video cùng sản phẩm; sản phẩm đã đăng ngày D thì
  // sớm nhất ngày D + productGapDays mới đăng lại (7: đăng 10/11 thì 17/11 mới được đăng lại).
  // Muốn đủ videosPerDay mỗi ngày cần ít nhất videosPerDay × productGapDays sản phẩm xoay vòng.
  // 7 ngày: TikTok phạt "tải lên số lượng lớn video trùng lặp" khi một sản phẩm lên 3-4 video/tuần.
  productGapDays: 7,

  // true: AI đưa bảng "video nào → kênh nào → giờ nào" cho bạn duyệt trước khi lên lịch.
  confirmBeforePosting: true,

  // Dọn file trong máy ngay khi video đã lên Zernio thành công (Zernio giữ file và tự đăng đúng giờ).
  // Lịch sử đăng vẫn giữ trong lich-dang.json nên video đã đăng không bao giờ bị đăng lại.
  //   'all':   xoá cả thư mục videos/<slug> (mặc định: "đăng xong thì xoá hết")
  //   'media': xoá video, clip, giọng, ảnh; giữ script.json + caption.txt để xem lại
  //   false:   không dọn
  cleanupAfterPublish: 'all',

  channels: [
    {
      id: 'vukaykhampha', // id ngắn dùng trong lich-dang.json: đổi sau khi đã đăng sẽ làm lịch sử cũ không khớp
      name: 'Vũ Kay Khám Phá', // TikTok @vukaykhampha
      enabled: true,

      // Nền tảng đăng của kênh: hiện CHỈ TikTok. YouTube đang ẩn; muốn bật lại thì thêm 'youtube' vào đây
      // và một dòng {platform: 'youtube', accountId: …, apiKeyEnv: …} vào accounts.
      platforms: ['tiktok'],

      // Số video mỗi ngày và giờ đăng (ít giờ hơn số video thì các video dùng chung giờ).
      // [ĐIỀN theo thói quen của bạn]
      videosPerDay: 3,
      postTimes: ['11:30', '19:30', '21:30'],
      postWindow: ['08:00', '22:00'],

      // Chủ đề (theme) của video được đăng lên kênh. Video affiliate có theme 'affiliate'.
      themes: ['affiliate'],
      focus: 'review và giới thiệu sản phẩm TikTok Shop (affiliate): đồ dùng tiện ích, công nghệ, gia dụng', // gợi ý: sửa cho đúng mảng bạn muốn

      // 'short' = video dọc 9:16.
      format: 'short',

      // Lấy bằng `node scripts/publish.mjs accounts`. Để trống thì publish.mjs báo "chưa có tài khoản" và không đăng gì.
      accounts: [], // điền trong channels.local.mjs (id tài khoản Zernio không commit)

      // Hashtag cố định của kênh: caption chỉ gắn đúng các hashtag này, thay cho hashtag AI viết trong
      // script.json (người dùng tự thêm hashtag trong app). `[]` = caption không có hashtag nào (từ
      // 25/11/2026). Bỏ dòng này để dùng lại hashtag của AI.
      // Đổi xong chạy `publish.mjs sync-settings --channel <id>` cho các bài đang chờ.
      hashtags: [],

      // Mặc định: tự đăng đúng giờ với đủ caption, hashtag, nhãn AI, ảnh bìa; caption mọi bài sắp
      // đăng in sẵn trong lich-dang.md để xem trước. Bật dòng dưới để thay vào đó gửi video vào hộp
      // thư nháp app TikTok (TikTok KHÔNG mang caption theo bản nháp: phải tự dán; tối đa 5 nháp
      // chờ/24h). Đổi xong chạy `publish.mjs sync-settings --channel <id>` cho các bài đang chờ.
      // tiktok: {draft: true},

      // Tuỳ chỉnh riêng từng nền tảng (bỏ trống để dùng mặc định trong scripts/publish.mjs).
      // TikTok mặc định đăng CÔNG KHAI, caption chỉ có tên đầy đủ sản phẩm (không link): bài lên rồi
      // thì tự gắn giỏ hàng trong app. YouTube: mô tả có tên đầy đủ + link mua (rules.config.mjs captionLink).
      // tiktok:  {privacy_level: 'SELF_ONLY'}   // chỉ khi muốn đăng riêng tư để thử
      // youtube: {visibility: 'unlisted'}
    },
  ],
};

// Id tài khoản Zernio của bạn đặt trong channels.local.mjs (không commit, xem channels.local.example.mjs).
export default await withLocal(config, import.meta.url, 'channels.local.mjs');
