// Pure-JS studio micro-SFX synthesizer (16-bit 48 kHz mono WAV).
// Adds crisp, subtle TikTok UI sound accents (hook pop, product card pop, transition whoosh, cart chime)
// with zero external audio dependencies.
import {writeFileSync} from 'node:fs';

const SAMPLE_RATE = 48000;

function addPop(buf, atSec, {freqStart = 320, freqEnd = 680, dur = 0.085, amp = 0.22} = {}) {
  const start = Math.max(0, Math.round(atSec * SAMPLE_RATE));
  const len = Math.round(dur * SAMPLE_RATE);
  let phase = 0;
  for (let i = 0; i < len && start + i < buf.length; i++) {
    const p = i / len;
    const freq = freqStart + (freqEnd - freqStart) * Math.pow(p, 0.7);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const env = Math.sin(Math.PI * Math.min(1, p / 0.15)) * Math.exp(-5.2 * p);
    buf[start + i] += Math.sin(phase) * env * amp;
  }
}

function addWhoosh(buf, atSec, {dur = 0.18, amp = 0.12} = {}) {
  const start = Math.max(0, Math.round((atSec - dur * 0.45) * SAMPLE_RATE));
  const len = Math.round(dur * SAMPLE_RATE);
  let lp = 0;
  let seed = 1337;
  for (let i = 0; i < len && start + i < buf.length; i++) {
    const p = i / len;
    seed = (seed * 16807) % 2147483647;
    const white = (seed / 1073741823.5) - 1;
    const cutoff = 0.04 + 0.18 * Math.sin(Math.PI * p);
    lp += cutoff * (white - lp);
    const env = Math.pow(Math.sin(Math.PI * p), 1.6);
    buf[start + i] += lp * env * amp;
  }
}

function addCartChime(buf, atSec, {amp = 0.20} = {}) {
  // Pleasant warm two-note bell chime (A5 880 Hz -> E6 1318.5 Hz) when the cart button slides in.
  const notes = [
    {offset: 0, freq: 880, dur: 0.24, gain: 0.85},
    {offset: 0.09, freq: 1318.5, dur: 0.34, gain: 1.0},
  ];
  for (const n of notes) {
    const start = Math.max(0, Math.round((atSec + n.offset) * SAMPLE_RATE));
    const len = Math.round(n.dur * SAMPLE_RATE);
    for (let i = 0; i < len && start + i < buf.length; i++) {
      const t = i / SAMPLE_RATE;
      const p = i / len;
      const env = Math.min(1, p / 0.04) * Math.exp(-7.5 * p);
      const wave = Math.sin(2 * Math.PI * n.freq * t) + 0.28 * Math.sin(4 * Math.PI * n.freq * t);
      buf[start + i] += wave * env * amp * n.gain;
    }
  }
}

/**
 * Synthesizes `events` ([{kind: 'hook'|'spotlight'|'transition'|'cta', at: seconds}]) into `outFile` (.wav).
 * Returns outFile when at least one event was rendered, else null.
 */
export function renderSfxTrack(events, totalSeconds, outFile) {
  const valid = (events ?? []).filter((e) => Number.isFinite(e.at) && e.at >= 0 && e.at < totalSeconds);
  if (!valid.length || !(totalSeconds > 0)) return null;
  const samples = Math.ceil(totalSeconds * SAMPLE_RATE);
  const buf = new Float32Array(samples);
  for (const ev of valid) {
    if (ev.kind === 'hook') addPop(buf, ev.at, {freqStart: 280, freqEnd: 620, dur: 0.09, amp: 0.24});
    else if (ev.kind === 'spotlight') addPop(buf, ev.at, {freqStart: 420, freqEnd: 780, dur: 0.075, amp: 0.18});
    else if (ev.kind === 'transition') addWhoosh(buf, ev.at, {dur: 0.18, amp: 0.13});
    else if (ev.kind === 'cta') addCartChime(buf, ev.at, {amp: 0.20});
  }
  const pcm = Buffer.alloc(44 + samples * 2);
  pcm.write('RIFF', 0);
  pcm.writeUInt32LE(36 + samples * 2, 4);
  pcm.write('WAVEfmt ', 8);
  pcm.writeUInt32LE(16, 16);
  pcm.writeUInt16LE(1, 20); // PCM
  pcm.writeUInt16LE(1, 22); // mono
  pcm.writeUInt32LE(SAMPLE_RATE, 24);
  pcm.writeUInt32LE(SAMPLE_RATE * 2, 28);
  pcm.writeUInt16LE(2, 32);
  pcm.writeUInt16LE(16, 34);
  pcm.write('data', 36);
  pcm.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) {
    const v = Math.max(-0.95, Math.min(0.95, buf[i]));
    pcm.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  writeFileSync(outFile, pcm);
  return outFile;
}
