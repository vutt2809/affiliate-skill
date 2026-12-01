import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync, mkdtempSync, rmSync, statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {renderHookBanner} from '../scripts/lib/captions.mjs';
import {hookIssues} from '../scripts/lib/lint.mjs';
import {extractLastFrame} from '../scripts/lib/muse.mjs';
import {buildPrompts} from '../scripts/lib/video.mjs';
import {FIXTURE_PORTRAIT, testCharacter} from './fixtures.mjs';

const spec = (first, hookText = 'Cây héo đọt? *Thử cái này*') => ({hookText, clips: [{dialogue: first}]});
const issues = (first, hookText) => hookIssues(spec(first, hookText), [first]);

test('hook: a greeting before the point is a weak hook', () => {
  assert.ok(issues('Anh em ơi, hôm nay mình review cái ổ cắm này.').some((w) => /lời chào/.test(w)));
  assert.ok(issues('Xin chào mọi người, hôm nay mình giới thiệu một món đồ.').some((w) => /lời chào/.test(w)));
});

test('hook: a question, a number or a warning has pull; a flat statement does not', () => {
  assert.deepEqual(issues('Cây mới thay chậu mà héo đọt thì sao?'), []);
  assert.deepEqual(issues('Bốn ổ cắm, hai cổng USB, mỗi ổ một công tắc riêng.'), []);
  assert.deepEqual(issues('Đừng mua ổ cắm nữa nếu chưa xem cái này.'), []);
  assert.ok(issues('Đây là một chiếc ổ cắm màu trắng khá đẹp và gọn gàng.').some((w) => /thiếu lực kéo/.test(w)));
});

test('hook: first sentence longer than 12 words is flagged', () => {
  const long = 'Cái ổ cắm này có rất nhiều ổ và nhiều cổng để anh em cắm đủ thứ thiết bị khác nhau trên bàn?';
  assert.ok(issues(long).some((w) => /Hook dài/.test(w)));
});

test('hook: hookText is wanted, short, and TODO does not count', () => {
  assert.ok(hookIssues({clips: [{dialogue: 'Có bao giờ bạn thiếu ổ cắm chưa?'}]}, ['Có bao giờ bạn thiếu ổ cắm chưa?']).some((w) => /Thiếu hookText/.test(w)));
  assert.ok(issues('Có bao giờ bạn thiếu ổ cắm chưa?', 'TODO: viết').some((w) => /Thiếu hookText/.test(w)));
  assert.ok(issues('Có bao giờ bạn thiếu ổ cắm chưa?', 'Một hai ba bốn năm sáu bảy tám chín').some((w) => /hookText dài/.test(w)));
  assert.deepEqual(issues('Có bao giờ bạn thiếu ổ cắm chưa?'), []);
});

test('seamless join: clip 2 of a Muse video gets the previous last frame, clip 1 does not; the first clip never ends with a goodbye', async () => {
  const character = await testCharacter({gender: 'nam'});
  const video = {
    dir: '/tmp', slug: 't', character, recent: [],
    spec: {
      product: 'x', character: 'test', style: 'cinematic', provider: 'muse', duration: 20, title: 'T', caption: 'C', productVisual: 'hộp', concept: 'satin-champagne',
      clips: [
        {hook: 'h', scene: 's', action: 'a', setting: 'x', dialogue: 'Có bao giờ bạn thiếu ổ cắm chưa?'},
        {scene: 's', action: 'a', setting: 'x', dialogue: 'Cái này có bốn ổ. Bấm vào giỏ hàng nha!'},
      ],
    },
    product: {slug: 'x', title: 'Hộp'}, productImage: FIXTURE_PORTRAIT, outfitImage: null,
  };
  const [one, two] = buildPrompts(video);
  assert.doesNotMatch(one, /khung hình CUỐI của clip trước/);
  assert.match(one, /Clip KẾT THÚC khi nhân vật đang nói dở/);
  assert.match(one, /bắt đầu nói NGAY từ khung hình đầu tiên/);
  assert.match(two, /ảnh 3 = khung hình CUỐI của clip trước/);
  assert.match(two, /Đây là clip 2\/2 của CÙNG MỘT video: mở đầu bằng đúng khung hình ảnh 3/);
  assert.match(two, /Đây là clip cuối/);
});

test('extractLastFrame writes a jpg of the end of a clip', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'frame-'));
  try {
    const clip = path.join(dir, 'c.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=160x284:rate=24:duration=1', '-pix_fmt', 'yuv420p', clip]);
    const out = extractLastFrame(clip, path.join(dir, 'last.jpg'));
    assert.ok(existsSync(out) && statSync(out).size > 500);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

test('hook banner renders to a png', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'banner-'));
  try {
    const b = await renderHookBanner('Cây héo đọt? *Thử cái này*', dir);
    assert.ok(existsSync(b.file) && b.width > 300 && b.height > 60);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});
