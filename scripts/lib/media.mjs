// ffmpeg / ffprobe helpers.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const exec = promisify(execFile);

export async function ffmpeg(args, {label = 'ffmpeg'} = {}) {
  try {
    await exec('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], {maxBuffer: 64 * 1024 * 1024});
  } catch (err) {
    throw new Error(`${label} lỗi: ${(err.stderr || err.message).toString().trim().split('\n').slice(-6).join(' | ')}`);
  }
}

export async function probe(file) {
  const {stdout} = await exec('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height', '-of', 'json', file]);
  const data = JSON.parse(stdout);
  const video = data.streams.find((s) => s.codec_type === 'video');
  return {
    duration: Number(data.format.duration) || 0,
    hasAudio: data.streams.some((s) => s.codec_type === 'audio'),
    width: video?.width ?? 0,
    height: video?.height ?? 0,
  };
}

export const duration = async (file) => (await probe(file)).duration;

/** ffmpeg atempo accepts 0.5..2 per filter; chain for anything else. */
export function atempo(speed) {
  const parts = [];
  let s = speed;
  while (s > 2) parts.push(2), (s /= 2);
  while (s < 0.5) parts.push(0.5), (s /= 0.5);
  parts.push(Number(s.toFixed(4)));
  return parts.map((p) => `atempo=${p}`).join(',');
}
