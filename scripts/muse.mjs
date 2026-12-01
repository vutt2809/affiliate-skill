// Muse (muse.ai, trợ lý AI của Meta) làm nguồn tạo clip. Dùng qua script.json "provider": "muse"
// (node scripts/new-video.mjs <sản phẩm> --provider muse), rồi làm như mọi video: lint, make.mjs.
//
//   node scripts/muse.mjs login
//       mở cửa sổ Chrome (profile `auto`, dùng chung với Google Flow) để BẠN tự đăng nhập Muse
//       (số điện thoại / email + mã), vào tới màn hình chat rồi ĐÓNG CỬA SỔ để lưu phiên
//   node scripts/muse.mjs check [--visible]
//       kiểm tra đã đăng nhập chưa (mở một chat mới, không gửi gì, không tốn lượt tạo)
//   node scripts/muse.mjs try "<prompt>" [--images a.png,b.jpg] [--out file.mp4] [--visible]
//       gửi đúng prompt đó cho Muse (kèm ảnh nếu có) và lưu video: để thử Muse ngoài quy trình
//       (tốn một lượt tạo video của tài khoản Muse). Mặc định lưu .cache/muse-try-<giờ>.mp4
//
// Muse là khung chat, không có API: script điều khiển trang muse.ai bằng Chrome và không bao giờ nhập
// mật khẩu hay mã xác minh. Cấu hình ở `muse` trong affiliate.config.mjs.
import {mkdirSync, readFileSync} from 'node:fs';
import path from 'node:path';
import config from '../affiliate.config.mjs';
import {checkMuse, newChatUrl, renderMuseClip} from './lib/muse.mjs';
import {P, main, parseArgs} from './lib/util.mjs';
import {login} from './login.mjs';

const commands = {
  async login() {
    console.log('Đăng nhập Muse bằng chính bạn (script không nhập mật khẩu hay mã). Vào tới màn hình chat rồi đóng cửa sổ.');
    await login(config.muse?.profile ?? 'auto', config.muse?.url ?? 'https://muse.ai');
    const r = await checkMuse('headless');
    console.log(r.ok ? '✔ Muse đã đăng nhập, sẵn sàng.' : `✖ Chưa vào được Muse: ${r.reason}`);
  },
  async check(_, flags) {
    const r = await checkMuse(flags.visible ? 'visible' : undefined);
    if (!r.ok) throw new Error(r.reason);
    console.log(`✔ Muse đã đăng nhập (${newChatUrl()} mở được, có khung chat).`);
  },
  async try([prompt], flags) {
    if (!prompt) throw new Error('Cần prompt: node scripts/muse.mjs try "<prompt>" [--images a.png,b.jpg]');
    const files = String(flags.images ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    const [portrait, product, outfit] = files;
    mkdirSync(P.cache, {recursive: true});
    const out = path.resolve(flags.out ?? path.join(P.cache, `muse-try-${Date.now()}.mp4`));
    const r = await renderMuseClip({prompt, images: {portrait, product, outfit}, outFile: out, mode: flags.visible ? 'visible' : undefined, debugDir: P.cache});
    console.log(`✔ ${r.seconds.toFixed(1)}s ${r.width}x${r.height} (${r.tookSeconds}s) → ${path.relative(process.cwd(), out)}`);
  },
};

if (import.meta.url === `file://${process.argv[1]}`) {
  const [command, ...rest] = process.argv.slice(2);
  const {flags, positional} = parseArgs(rest, ['images', 'out']);
  if (!commands[command]) {
    const header = readFileSync(new URL(import.meta.url), 'utf8').split('\n');
    console.log(header.slice(0, header.findIndex((l) => !l.startsWith('//'))).map((l) => l.slice(3)).join('\n'));
    process.exit(command ? 1 : 0);
  }
  main(() => commands[command](positional, flags));
}
