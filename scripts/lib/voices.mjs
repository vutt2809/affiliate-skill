// Chọn giọng lồng tiếng (SaydiVoice) từ các nhóm trong voice.config.mjs (`voicePools`), xoay vòng để hai video
// liền nhau không cùng giọng. Dùng bởi new-video.mjs (ghi voiceover.voice) và voice.mjs (tốc độ theo nhóm).
import voiceConfig from '../../voice.config.mjs';
import {freshOrder} from './creative-catalog.mjs';

/** Name of the pool a voice id belongs to, or null. */
export function poolOfVoice(voiceId, cfg = voiceConfig) {
  return Object.keys(cfg.voicePools ?? {}).find((name) => (cfg.voicePools[name] ?? []).includes(voiceId)) ?? null;
}

/** Pools allowed for a review format: poolsByFormat, else every autoPool; only pools that have voices. */
export function poolsFor(reviewFormat, cfg = voiceConfig) {
  const names = cfg.poolsByFormat?.[reviewFormat] ?? cfg.autoPools ?? [];
  return names.filter((n) => (cfg.voicePools?.[n] ?? []).length && (cfg.autoPools ?? []).includes(n));
}

/**
 * The voice not used for the longest time among the pools of `reviewFormat`.
 * `recentVoices` = voice ids of recent videos, newest first. Returns null when no pool has a voice.
 */
export function pickPoolVoice({reviewFormat = null, recentVoices = [], cfg = voiceConfig} = {}) {
  const voices = poolsFor(reviewFormat, cfg).flatMap((n) => cfg.voicePools[n]);
  return freshOrder([...new Set(voices)], recentVoices)[0] ?? null;
}

/** Narration speed of a voice: its pool's speed, else the style / default speed (voice.config.mjs). */
export function speedForVoice(voiceId, style, cfg = voiceConfig) {
  const pool = poolOfVoice(voiceId, cfg);
  return cfg.speedByStyle?.[style] ?? (pool && cfg.speedByPool?.[pool]) ?? cfg.speed;
}
