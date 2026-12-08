// Muse (muse.ai, trợ lý AI của Meta) làm nguồn tạo clip. Hỗ trợ 1 hoặc nhiều tài khoản Muse (mỗi
// tài khoản một Chrome profile riêng: `auto`, `muse-2`, `muse-3`…; tự xoay vòng đều và tự chuyển acc
// khác khi 1 acc chạm giới hạn).
//
//   node scripts/muse.mjs accounts
//       liệt kê các tài khoản Muse hiện có, số clip hôm nay và trạng thái nghỉ / giới hạn
//   node scripts/muse.mjs login [muse-2|2|tên]
//       mở cửa sổ Chrome (mặc định profile `auto`; truyền `muse-2` hoặc `2` để kết nối acc thứ 2…)
//       để BẠN tự đăng nhập Muse, vào tới màn hình chat rồi ĐÓNG CỬA SỔ để lưu phiên
//   node scripts/muse.mjs check [muse-2|2] [--visible]
//       kiểm tra đăng nhập (không truyền tên = kiểm tra tất cả các acc Muse hiện có)
//   node scripts/muse.mjs reset [muse-2]
//       xoá trạng thái nghỉ / giới hạn của một hoặc tất cả tài khoản Muse
//   node scripts/muse.mjs try "<prompt>" [--account muse-2] [--images a.png,b.jpg] [--out file.mp4] [--visible]
//       gửi đúng prompt đó cho Muse và lưu video (tốn 1 lượt tạo)
import {mkdirSync, readFileSync} from 'node:fs';
import path from 'node:path';
import config from '../affiliate.config.mjs';
import {
  checkMuse,
  markMuseProblem,
  museAccountsStatus,
  newChatUrl,
  normalizeMuseTarget,
  pickMuseAccount,
  renderMuseClip,
  resetMuseState,
} from './lib/muse.mjs';
import {P, main, parseArgs} from './lib/util.mjs';
import {login} from './login.mjs';

function printAccounts() {
  const list = museAccountsStatus();
  console.log(`Tài khoản Muse (${list.length}):`);
  for (const a of list) {
    const until = a.cooldownUntil
      ? ` tới ${new Date(a.cooldownUntil).toLocaleTimeString('vi-VN', {hour: '2-digit', minute: '2-digit'})}`
      : '';
    const icon = a.status === 'ready' ? (a.busy ? '⏳' : '✔') : a.status === 'needs_login' ? '✖' : '⏳';
    const stateLabel = a.status === 'ready' && a.busy ? 'đang bận' : a.status;
    const vpnTag = a.vpn ? ' · 🛡 VPN' : '';
    console.log(`  ${icon} ${a.label.padEnd(10)} profile=${a.profile.padEnd(10)} hôm nay: ${a.usedToday} clip · ${stateLabel}${vpnTag}${until}${a.reason ? ` (${a.reason})` : ''}`);
  }
}

const commands = {
  accounts() {
    printAccounts();
  },
  async login([target]) {
    const {label, profile} = normalizeMuseTarget(target);
    console.log(`Đăng nhập Muse [${label}] (profile "${profile}") bằng chính bạn (script không nhập mật khẩu hay mã). Vào tới màn hình chat rồi đóng cửa sổ.`);
    await login(profile, config.muse?.url ?? 'https://muse.ai');
    const r = await checkMuse('headless', {profile});
    if (r.ok) {
      resetMuseState(label);
      console.log(`✔ Muse [${label}] (profile "${profile}") đã đăng nhập và sẵn sàng xoay vòng.`);
    } else {
      markMuseProblem(label, r.kind ?? 'needs_login', r.reason);
      console.log(`✖ Chưa vào được Muse [${label}]: ${r.reason}`);
    }
    printAccounts();
  },
  async check([target], flags) {
    const mode = flags.visible ? 'visible' : undefined;
    const targets = target ? [normalizeMuseTarget(target)] : museAccountsStatus();
    let failed = 0;
    for (const t of targets) {
      const r = await checkMuse(mode, {profile: t.profile});
      if (r.ok) {
        resetMuseState(t.label);
        console.log(`✔ Muse [${t.label}] (profile "${t.profile}") đã đăng nhập (${newChatUrl()} mở được, có khung chat).`);
      } else {
        failed++;
        markMuseProblem(t.label, r.kind ?? 'needs_login', r.reason);
        console.log(`✖ Muse [${t.label}] (profile "${t.profile}"): ${r.reason}`);
      }
    }
    if (failed) throw new Error(`${failed}/${targets.length} tài khoản Muse chưa sẵn sàng`);
  },
  reset([target]) {
    const label = target ? normalizeMuseTarget(target).label : null;
    resetMuseState(label);
    console.log(label ? `✔ Đã xoá trạng thái nghỉ của Muse [${label}].` : '✔ Đã xoá trạng thái nghỉ của tất cả tài khoản Muse.');
    printAccounts();
  },
  async try([prompt], flags) {
    if (!prompt) throw new Error('Cần prompt: node scripts/muse.mjs try "<prompt>" [--account muse-2] [--images a.png,b.jpg]');
    const files = String(flags.images ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    const [portrait, product, outfit] = files;
    const chosen = flags.account ? normalizeMuseTarget(flags.account) : pickMuseAccount() ?? normalizeMuseTarget();
    mkdirSync(P.cache, {recursive: true});
    const out = path.resolve(flags.out ?? path.join(P.cache, `muse-try-${Date.now()}.mp4`));
    const r = await renderMuseClip({
      prompt,
      images: {portrait, product, outfit},
      outFile: out,
      profile: chosen.profile,
      mode: flags.visible ? 'visible' : undefined,
      debugDir: P.cache,
    });
    console.log(`✔ [${chosen.label}] ${r.seconds.toFixed(1)}s ${r.width}x${r.height} (${r.tookSeconds}s) → ${path.relative(process.cwd(), out)}`);
  },
};

if (import.meta.url === `file://${process.argv[1]}`) {
  const [command, ...rest] = process.argv.slice(2);
  const {flags, positional} = parseArgs(rest, ['images', 'out', 'account']);
  if (!commands[command]) {
    const header = readFileSync(new URL(import.meta.url), 'utf8').split('\n');
    console.log(header.slice(0, header.findIndex((l) => !l.startsWith('//'))).map((l) => l.slice(3)).join('\n'));
    process.exit(command ? 1 : 0);
  }
  main(() => commands[command](positional, flags));
}
