// Opens a visible Chrome window on a profile so you can sign in yourself (Google Flow, TikTok…).
// The script never types passwords; it waits until you close the window.
//
//   node scripts/login.mjs <profile> [url]
//       tiktok          → https://www.tiktok.com/login
//       flow-<label>    → Google Flow (dùng `node scripts/flow.mjs login <label>`)
import {openBrowser} from './lib/browser.mjs';
import {main} from './lib/util.mjs';
import config from '../affiliate.config.mjs';

const DEFAULT_URL = {tiktok: 'https://www.tiktok.com/login'};

export async function login(profile, url) {
  const target = url ?? DEFAULT_URL[profile] ?? (profile.startsWith('flow-') ? config.flow.url : 'about:blank');
  const browser = await openBrowser(profile, {mode: 'visible', url: target});
  let page = null;
  if (browser.reused) {
    // Chrome for this profile is already running (maybe off-screen for another run): open the page
    // there, bring its window on screen, and wait for that tab to be closed instead of the browser.
    page = await browser.newPage();
    await page.goto(target).catch(() => {});
    try {
      const session = await page.context().newCDPSession(page);
      const {windowId} = await session.send('Browser.getWindowForTarget');
      await session.send('Browser.setWindowBounds', {windowId, bounds: {windowState: 'normal'}});
      await session.send('Browser.setWindowBounds', {windowId, bounds: {left: 120, top: 80, width: 1100, height: 900}});
      await page.bringToFront();
    } catch {
      /* best effort */
    }
  }
  console.log(`Chrome (profile "${profile}") đã mở tại ${target}.`);
  console.log(page
    ? '→ Tự đăng nhập trong cửa sổ đó. Xong thì ĐÓNG TAB đăng nhập (Chrome đang được lượt chạy khác dùng, đừng thoát hẳn).'
    : '→ Tự đăng nhập trong cửa sổ đó. Xong thì ĐÓNG CỬA SỔ CHROME để lưu phiên đăng nhập.');
  if (page) await new Promise((r) => page.once('close', r));
  else await browser.waitClosed();
  console.log(`✔ Đã lưu phiên đăng nhập cho profile "${profile}".`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(async () => {
    const [profile, url] = process.argv.slice(2);
    if (!profile) throw new Error('Cần tên profile, vd: node scripts/login.mjs tiktok');
    await login(profile, url);
  });
}
