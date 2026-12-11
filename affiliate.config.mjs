// =============================================================================
//  CẤU HÌNH CHUNG: LÀM VIDEO AFFILIATE
//  Sửa file này rồi làm video mới là có tác dụng. Luật nội dung nằm ở rules.config.mjs,
//  giọng đọc ở voice.config.mjs, kênh đăng ở channels.config.mjs.
// =============================================================================

import {withLocal} from './scripts/lib/local-config.mjs';

const config = {
  // ---------------------------------------------------------------------------
  // VIDEO
  // ---------------------------------------------------------------------------
  // Thời lượng mặc định (giây). Mỗi clip Google Flow dài 15 giây:
  //   15 = 1 clip, 30 = 2 clip ghép nối tiếp.
  duration: 15,
  durations: [15, 30],
  clipSeconds: 15,

  // Khung hình: '9:16' (TikTok, Shorts, Reels).
  aspect: '9:16',
  // Kích thước file xuất ra.
  output: {width: 1080, height: 1920, fps: 30},

  // Phong cách mặc định: 'auto' để AI chọn hợp sản phẩm, hoặc một trong styles bên dưới.
  style: 'auto',
  styles: ['drama', 'motion', 'hai_huoc', 'cinematic', 'cam_xuc', 'lifestyle', 'pov', 'tvc', 'chot_don'],
  // Style chỉ quay sản phẩm, không có nhân vật (không gửi ảnh chân dung lên Flow, không cần concept
  // trang phục). 'tvc' = quảng cáo sản phẩm với hiệu ứng trong cảnh quay, lời bình SaydiVoice.
  // 'auto' không tự chọn các style này: chỉ làm khi gọi rõ style (ví dụ --style tvc).
  productOnlyStyles: ['tvc'],
  // Style chỉ làm khi gọi rõ (skill riêng), 'auto' không tự chọn.
  manualStyles: ['tvc', 'chot_don'],

  // Cách làm riêng của từng style (mặc định là các mục chung trong file này):
  //   clipSeconds   độ dài mỗi clip Flow (giây); video 30s với clip 10s = 3 clip
  //   subtitles     có phụ đề không (script.json `subtitles: true|false` ghi đè từng video)
  //   ctaArrow      mũi tên + nút giỏ hàng lúc nhân vật nói câu CTA (script.json `ctaArrow` ghi đè)
  //   trimToSpeech  cắt khoảng im đầu/cuối mỗi clip theo giờ nói thật (cần bước soát lời thoại)
  //   seconds       độ dài thành phẩm mong muốn sau khi cắt [ít nhất, nhiều nhất]: lệch thì cảnh báo
  //   fastTalk      prompt bảo nhân vật nói ngay từ khung đầu, nhanh, liền mạch (giọng chốt đơn livestream)
  //   outfitRef     bắt buộc ảnh bộ trang phục sạch đã duyệt (node scripts/outfit.mjs <video>), gửi kèm mọi
  //                 clip để bộ đồ không đổi màu, đổi kiểu giữa các clip
  // 'chot_don' (skill lam-nhieu-video-chot-don): người dẫn chốt đơn, 3 clip 10 giây (rẻ hơn 2 clip 15
  // giây: Flow tính 3 credit/giây tới giây 10), cắt gọn còn 25–30 giây, không phụ đề.
  styleOptions: {
    chot_don: {clipSeconds: 10, subtitles: false, ctaArrow: true, trimToSpeech: true, fastTalk: true, outfitRef: true, seconds: [25, 30]},
  },

  // Nhân vật mặc định (thư mục trong characters/). 'auto' = AI chọn theo fitsCategories.
  character: 'auto',

  // Mỗi sản phẩm làm bấy nhiêu video (mỗi video một hook/phong cách khác nhau).
  variantsPerProduct: 1,

  // ---------------------------------------------------------------------------
  // TÌM HIỂU SẢN PHẨM (TikTok Shop)
  // ---------------------------------------------------------------------------
  research: {
    // Mở trang TikTok Shop bằng:
    //   'profile'     profile Chrome riêng bên dưới, script tự mở, không có popup (mặc định).
    //                 Dùng chung profile 'auto' với Google Flow: đăng nhập TikTok 1 lần trong cửa sổ
    //                 `node scripts/flow.mjs login` (hoặc node scripts/login.mjs auto https://www.tiktok.com/login)
    //   'user-chrome' Chrome bạn đang mở (Chrome hỏi "Allow remote debugging" mỗi lần kết nối)
    browser: 'profile',
    profile: 'auto',
    // Cách mở Chrome cho trang TikTok: 'headless' (không cửa sổ, mặc định) | 'background' | 'visible'.
    // Gặp CAPTCHA thì chạy lại với --visible để tự giải.
    browserMode: 'headless',
    // Số link mở song song khi nhập theo lô.
    concurrency: 3,
    // Số ảnh sản phẩm tải về tối đa.
    maxImages: 8,
  },

  // ---------------------------------------------------------------------------
  // GOOGLE FLOW
  // ---------------------------------------------------------------------------
  flow: {
    url: 'https://flow.google.com',

    // Dùng Chrome nào:
    //   'auto-profile' một profile Chrome riêng (~/.affiliate-skill/profiles/<profile>) chứa mọi tài khoản
    //                  Google (/u/0/, /u/1/…). Script tự mở Chrome ngoài màn hình, chạy nền, xong tự tắt.
    //                  KHÔNG có popup "Allow remote debugging". Đăng nhập 1 lần: node scripts/flow.mjs login
    //                  (mặc định)
    //   'user-chrome'  Chrome bạn đang mở, với các tài khoản Google đã đăng nhập sẵn. Bật 1 lần:
    //                  chrome://inspect/#remote-debugging. Chrome hỏi "Allow" mỗi lần script kết nối.
    //   'profiles'     profile Chrome riêng cho từng tài khoản (~/.affiliate-skill/profiles/flow-<label>),
    //                  đăng nhập bằng `node scripts/flow.mjs login <label>`, chạy ngầm ngoài màn hình.
    // Mỗi Chrome chỉ một lượt chạy một lúc: lượt sau tự chờ lượt trước xong.
    browser: 'auto-profile',
    profile: 'auto',

    // Tài khoản Google dùng để tạo video. `email` là định danh: nếu thứ tự /u/N trong Chrome đổi
    // (đăng xuất/thêm tài khoản), script tự dò lại số /u/ đúng theo email.
    // Quét Chrome để xem/cập nhật danh sách và credit: node scripts/flow.mjs credits
    //
    // CÁCH THÊM (làm 1 lần):
    //   1. node scripts/flow.mjs login     → đăng nhập các tài khoản Google của BẠN trong cửa sổ hiện ra
    //   2. node scripts/flow.mjs credits   → in sẵn từng dòng cấu hình
    //   3. dán các dòng đó vào mảng dưới đây
    // Ví dụ một dòng (bỏ // để dùng):
    //   {label: 'chinh', email: 'ban@gmail.com', authuser: 0, enabled: true},
    //   dailyLimit: 20  → giới hạn số clip/ngày cho một tài khoản (tuỳ chọn)
    // Tài khoản của bạn đặt trong affiliate.local.mjs (không commit): flow: {accounts: [{label, email, authuser, enabled}]}.
    accounts: [],

    // Credit tốn cho mỗi clip (ước tính ban đầu). Script tự học số thật từ chênh lệch credit
    // trước/sau mỗi clip. Tài khoản còn ít hơn số này thì nghỉ tới giờ reset credit.
    creditsPerClip: 60, // Omni 1.2 Flash 720p 15 giây = 60 credit (Flow hiển thị trước khi tạo)

    // Cách chọn tài khoản cho mỗi clip:
    //   'most-credits' tài khoản còn nhiều credit nhất (mặc định, dàn đều credit)
    //   'least-used'   dùng ít nhất hôm nay
    //   'round-robin'  lần lượt theo thứ tự
    rotation: 'most-credits',

    // Bị giới hạn tần suất / lỗi tạm thời: cho tài khoản nghỉ bấy nhiêu phút rồi mới dùng lại.
    cooldownMinutes: 30,
    // Nghỉ giữa hai clip trên cùng một tài khoản (giây).
    restSecondsBetweenJobs: 20,
    // Nghỉ giữa hai lượt tạo bất kỳ trên Flow (video hay ảnh, mọi tài khoản), tính từ lúc lượt trước
    // xong (giây; hoặc [ít nhất, nhiều nhất] để chọn ngẫu nhiên). Tạo liền tay bị Flow báo "hoạt động
    // bất thường". Người dùng đặt 30 giây (24/11/2026).
    restSecondsBetweenGenerations: 30,
    // Clip ngắn hơn clipSeconds (B-roll 4 giây, chot_don 10 giây) và ảnh (0 credit): true = ưu tiên tài
    // khoản còn ít credit cho dùng hết phần lẻ; false = như clip thường, dùng tài khoản còn nhiều credit nhất
    // (người dùng chọn false 24/11/2026: tài khoản ít credit hay treo).
    shortClipsUseLeftovers: false,
    // Chờ tối đa một clip (phút); quá thì bỏ và thử tài khoản khác (người dùng chọn 5 phút 25/11/2026).
    timeoutMinutes: 5,
    // Một clip lỗi thì thử lại tối đa bấy nhiêu lần (mỗi lần có thể sang tài khoản khác).
    maxAttempts: 3,

    // Cách mở Chrome (khi browser: 'auto-profile' hoặc 'profiles'):
    //   'headless'   không có cửa sổ nào, không chớp lên màn hình (mặc định; vẫn giữ đăng nhập Google)
    //   'background' Chrome thật bị ẩn đi; trên macOS cửa sổ có thể chớp lên một chút mỗi lần mở tab
    //   'visible'    hiện cửa sổ để xem / gỡ lỗi
    browserMode: 'headless',

    // Đặt độ dài clip đúng clipSeconds trên Flow trước khi tạo (không xác nhận được thì dừng, không tốn credit).
    ensureDuration: true,
    // Model mặc định trên thanh tạo video của Flow (khi script.json không ghi `flowModel`):
    //   'omni'     Omni 1.2 Flash (thanh trượt 3–15s, mặc định 15s = 60 credit/clip, chế độ Thành phần)
    //   'veo-fast' Veo 3.1 - Fast (cố định 8s = 20 credit/clip, chế độ Khung hình 9:16 x1)
    //   'veo-lite' Veo 3.1 - Lite (cố định 8s = 10 credit/clip, chế độ Khung hình 9:16 x1)
    //   'keep'     giữ model bạn đang chọn trên Flow, chỉ chỉnh độ dài clip
    model: 'omni',
    // Chế độ gắn ảnh mặc định cho từng model ('frames' = Khung hình Start/End, 'ingredients' = Thành phần):
    // Bảng thông số chuẩn của các model Google Flow (dùng khi script.json khai `flowModel` hoặc chọn từ Telegram /set-ai):
    models: {
      'veo-fast': {label: 'Veo 3.1 - Fast', inputMode: 'frames', clipSeconds: 8, durations: [8, 16, 24], duration: 24, creditsPerClip: 20, fixedDuration: true},
      'veo-lite': {label: 'Veo 3.1 - Lite', inputMode: 'frames', clipSeconds: 8, durations: [8, 16, 24], duration: 24, creditsPerClip: 10, fixedDuration: true},
      omni: {label: 'Omni 1.2 Flash', inputMode: 'ingredients', clipSeconds: 15, durations: [15, 30], duration: 15, creditsPerClip: 60, fixedDuration: false},
    },
    // Chất lượng tải clip về từ Flow (Omni 15 giây / Veo 8 giây tạo bản gốc 720p):
    //   '720p'  bản gốc, không tốn thêm credit
    //   '1080p' Flow tăng độ phân giải, tốn thêm 5 credit/clip; lỗi thì tự giữ bản 720p
    downloadQuality: '720p',
  },

  // ---------------------------------------------------------------------------
  // CLIP TVC NGUỒN (cảnh chỉ có sản phẩm, cắt 2–4 giây chèn vào giữa video có nhân vật)
  // ---------------------------------------------------------------------------
  // ---------------------------------------------------------------------------
  // NGUỒN TẠO CLIP: 'flow' (Google Flow, mặc định) hoặc 'muse' (Muse của Meta, https://muse.ai).
  // Mỗi video ghi `provider` trong script.json (node scripts/new-video.mjs … --provider muse);
  // video cũ không ghi thì theo dòng dưới.
  // ---------------------------------------------------------------------------
  provider: 'muse',

  // MUSE: trợ lý chat, không có API: script mở https://muse.ai/thread/new trong Chrome profile `auto`,
  // đính kèm ảnh nhân vật / sản phẩm / bộ đồ, gửi prompt, chờ video rồi tải về. Đăng nhập 1 lần:
  // node scripts/muse.mjs login. Đo thực tế 01/12/2026: clip 9:16 720x1280, 10 giây, có tiếng Việt khớp
  // môi, mất khoảng 45 giây; nhân vật giữ đúng khuôn mặt từ ảnh chân dung.
  muse: {
    url: 'https://muse.ai',
    profile: 'muse-1', // acc 1 dùng Chrome profile riêng (tách khỏi `auto` của Google Flow & TikTok để không tranh khoá / không ảnh hưởng VPN); thêm acc 2 bằng `node scripts/muse.mjs login muse-2` (tự phát hiện mọi profile `muse-*` trong ~/.affiliate-skill/profiles/)
    accounts: [], // tuỳ chọn ghi đè danh sách acc trong affiliate.local.mjs: [{label: 'muse-1', profile: 'muse-1', enabled: true}, {label: 'muse-2', profile: 'muse-2', enabled: true}]
    browserMode: 'headless', // 'headless' | 'background' | 'visible'
    museFacelessOk: false, // presenter không lộ mặt / chỉ tay / chỉ sản phẩm (lồng giọng SaydiVoice) chưa chạy trên Muse: bật true sau khi xem thử 1 video
    clipSeconds: 10, // Muse luôn ra clip 10 giây
    durations: [10, 20, 30], // độ dài video cho phép khi provider là muse (1, 2 hoặc 3 clip)
    duration: 30,
    timeoutMinutes: 6, // chờ tối đa một clip
    restSecondsBetweenJobs: 15, // nghỉ giữa hai clip
    limitCooldownMinutes: 180, // chạm giới hạn thì cho acc đó nghỉ bấy nhiêu phút và tự xoay sang acc Muse khác
    cooldownMinutes: 15, // lỗi tạm thời thì nghỉ bấy nhiêu phút trước khi thử lại acc đó
    maxAttempts: 3, // một clip lỗi thì thử lại tối đa bấy nhiêu lần
    maxFollowUps: 2, // Muse hỏi lại thì trả lời "tạo ngay" tối đa bấy nhiêu lần
    // Lớp bảo vệ hậu kỳ chống đuôi cười cuối clip (giây):
    // - Khi chưa bật trimToSpeech (không phải chot_don) và chưa có audio/dialogue.json, tự cắt gọn nhẹ
    //   đuôi clip cuối bấy nhiêu giây (mặc định 0.45s, ví dụ 9.55–10.0s) kèm fade audio mượt 0.08s.
    // - Khi có audio/dialogue.json từ Whisper và khoảng im/thừa sau từ cuối > 0.4s, tự cắt tại
    //   lastWord.end + 0.25s (tối đa cắt không quá 1.5s, không cắt lẹm vào lời thoại).
    // - Ghi `"trimEndSeconds": 0` trong script.json để tắt riêng cho một video nếu cần.
    trimEndSeconds: 0.45,
  },

  tvc: {
    // Độ dài clip TVC / B-roll nguồn (giây, 3–15). Ngắn cho đỡ tốn credit: Flow tính 3 credit/giây tới
    // giây thứ 10 (4 giây = 12 credit) và 6 credit/giây từ giây 11 (15 giây = 60). Clip 4 giây (người dùng
    // chọn 23/11/2026) là một động tác; bỏ giây đầu còn khoảng 3 giây để cắt đoạn chèn 2–3 giây.
    // Một clip cần dài hơn thì `tvc.mjs new <slug> --seconds N`. Bảng giá thật: node scripts/flow.mjs durations
    clipSeconds: 4,
  },

  // ---------------------------------------------------------------------------
  // SOÁT LỜI THOẠI (video thường: nhân vật nói bằng giọng Google Flow)
  // ---------------------------------------------------------------------------
  // Flow tự quyết nhịp nói: có khi nói hết lời sớm rồi lặp lộn xộn cho hết clip, nói một cụm hai lần
  // hoặc bỏ mất câu. Sau khi tạo clip, script chép lại lời nói ngay trên máy (không tốn credit,
  // không gửi âm thanh đi đâu) và so với kịch bản: báo lỗi, căn phụ đề theo giờ nói thật, đặt đoạn
  // TVC đúng câu. Cần `uv` (https://docs.astral.sh/uv/); lần đầu tự tải mô hình ~460 MB về
  // ~/.affiliate-skill/models. Máy không có uv thì bước này tự bỏ qua.
  speech: {
    check: true,
    model: 'small', //        mô hình Whisper: 'small' đủ cho tiếng Việt; 'medium' chính xác hơn, chậm hơn, ~1,5 GB
    minExtraWords: 2, //      cụm nói thừa / lặp từ bấy nhiêu từ trở lên mới tính là lỗi (1 từ lẻ thường do máy nghe nhầm)
    minMissingWords: 3, //    cụm thiếu hoặc nói khác kịch bản từ bấy nhiêu từ trở lên mới tính là lỗi
  },

  // ---------------------------------------------------------------------------
  // GHÉP VIDEO
  // ---------------------------------------------------------------------------
  assemble: {
    // Nhạc nền: thư mục chứa mp3 tên bắt đầu bằng loại nhạc (funny-, upbeat-, chill-, epic-, sad-, mystery-)
    // và credits.json ghi công (tự chèn vào mô tả bài). Đường dẫn tương đối tính từ thư mục dự án,
    // hoặc dạng ~/... Xem assets/music/README.md. Thư mục trống thì video không có nhạc nền.
    musicDir: 'assets/music',
    musicVolume: 0.12,
    // Âm thanh gốc của clip Flow khi có giọng SaydiVoice đè lên (0..1).
    flowAudioUnderVoice: 0.25,
    // Phụ đề lời nói chạy suốt video: tắt mặc định (chỉ giữ chữ ở thumbnail.jpg và hookBanner đầu video
    // cho khung hình sạch, không bị dư thừa). Video nào cần bật lại sub riêng thì ghi `"subtitles": true` trong script.json.
    upscaleSharpen: 0.4,
    subtitles: false,
    subtitleFont: 'Arial',
    // Logo kênh dán đè lên logo Gemini (ngôi sao 4 cánh góc dưới phải) mà Google Flow in vào clip.
    // x, y: tâm logo theo pixel của khung xuất (1080x1920); size: cạnh logo. null để tắt.
    // Logo kênh mặc định (mỗi nhân vật tự mang logo riêng trong character.mjs: vukay → assets/logo-nam.png,
    // be-heo → assets/logo-nu.png; dòng dưới dùng làm kích thước/vị trí chung và logo mặc định khi video không có nhân vật).
    logo: {file: 'assets/logo-nam.png', size: 240, x: 900, y: 1740},
    // Mũi tên + thẻ Giỏ hàng 3D chuẩn TikTok Shop (bật mặc định cho mọi video affiliate; script.json `ctaArrow: false` để tắt):
    // thẻ sản phẩm + nút "Bấm Giỏ Hàng" trượt ra ở góc dưới trái kèm mũi tên 3D chuyển sắc nảy mượt phía trên.
    ctaArrow: {enabled: true, x: 28, y: 1320, label: 'Bấm Giỏ Hàng', minSeconds: 3.2},
    // Bộ hiệu ứng dựng hậu kỳ giúp video cuốn hút, tập trung sản phẩm và bắt mắt hơn (`script.json` `effects: false` để tắt).
    effects: {
      colorPolish: true, //      tăng nhẹ độ tương phản và độ tươi màu cho khung hình trong trẻo
      punchZoom: true, //        cắt cận cảnh 1.11x vào sản phẩm ở giữa mỗi clip (tránh đoạn B-roll và đoạn CTA)
      productSpotlight: true, // thẻ nổi "CẬN CẢNH SẢN PHẨM" trượt ra ở giữa clip 1 khi chưa có đoạn chèn B-roll
      clipTransition: true, //   chớp sáng mượt (flash whip) ở điểm nối giữa các clip
      captionPop: true, //       phụ đề nảy nhẹ kiểu CapCut khi xuất hiện
      sfx: true, //              âm thanh nhấn nhẹ (pop hook, trượt thẻ sản phẩm, chuông báo giỏ hàng)
    },
    // Cắt gọn theo lời nói (styleOptions.trimToSpeech): giữ bấy nhiêu giây trước từ đầu và sau từ cuối mỗi clip.
    trimLead: 0.15,
    trimTail: 0.3,
    // Dòng chữ hook to ở đầu video (script.json `hookText`, ≤ 8 từ, *…* tô vàng): hiện bấy nhiêu giây đầu, ở độ cao y
    // (tỉ lệ chiều cao khung). Người lướt thường tắt tiếng, dòng này là thứ giữ họ lại. `hookBanner: false` để tắt.
    hookBanner: {seconds: 2.8, y: 0.065},
    // KHÔNG hiển thị giá lên ảnh bìa (`thumbnailPrice`) và lên video (`videoPrice`: thẻ SOI CẬN CẢNH, nút Giỏ hàng)
    // để tránh gậy "Vi phạm về giá gây hiểu lầm" của TikTok Shop (giá trên shop thay đổi theo tài khoản/voucher).
    thumbnailPrice: false,
    videoPrice: false,
    // Mẫu ảnh bìa tự xoay vòng để ảnh bìa các video cạnh nhau không giống một khuôn (TikTok phạt
    // "video trùng lặp" 16/11/2026). Mẫu gọn (từ 22/11/2026): khung hình + tên sản phẩm ở dưới + logo
    // nhỏ; 'gon' (nửa sau tên tô màu nhấn) và 'gon-dai' (nửa sau tên nằm trên dải màu).
    // Mẫu cũ, nhiều chi tiết, chỉ dùng khi script.json ghi thumbnail.layout: 'the-san-pham' (tiêu đề +
    // thẻ sản phẩm), 'tieu-de-lon', 'san-pham-lon', 'bong-thoai', 'truoc-sau' (ảnh chia đôi trước/sau).
    // avoidRecent: mẫu khác bấy nhiêu video gần nhất, bộ màu khác bấy nhiêu video gần nhất.
    thumbnail: {
      layouts: ['noi-bat', 'poster-review', 'the-san-pham'],
      avoidRecent: {layout: 1, palette: 3},
      // Chèn thumbnail.jpg vào đầu file video.mp4 (giây; 0.1s = 3 khung hình ở 30fps) để TikTok
      // (kể cả chế độ nháp draft: true) tự lấy đúng ảnh bìa ở mốc 0.0s. Đặt 0 để tắt.
      coverIntroSeconds: 0.1,
    },
  },

  // ---------------------------------------------------------------------------
  // DỌN DẸP
  // ---------------------------------------------------------------------------
  // Thư mục tạm của mỗi lần chạy (.cache/runs/<pid>) được xoá khi xong. Chrome do lần chạy mở thì tự tắt.
  keepRunCacheOnError: false,
};

// Thông tin riêng của máy (email Google…) đặt trong affiliate.local.mjs (không commit, xem affiliate.local.example.mjs).
export default await withLocal(config, import.meta.url, 'affiliate.local.mjs');
