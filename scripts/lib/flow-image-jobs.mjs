// One image made on Google Flow's image mode (0 credits in 11/2026), trying accounts in turn:
// shared by links.mjs (clean product photos, scene images) and keyframes.mjs (outfit, keyframes).
import config from '../../affiliate.config.mjs';
import {markProblem, markUsed, noteGenerationEnded, pickAccount, waitBetweenGenerations} from './flow-accounts.mjs';
import {generateImage} from './flow.mjs';

/**
 * Makes outFile from `images` (references, in order) and `prompt`. aspect '1:1' | '9:16'; plain:
 * plain background (decides how the Gemini sparkle is hidden). Returns {width, height, cost, account}
 * or null when no account could make it (refused, or no account left).
 */
export async function flowImage({images = [], outFile, prompt, aspect = '1:1', plain, visible = false, debugDir, log = console.log}) {
  const tried = [];
  while (tried.length < 3) {
    // Images cost 0 credits: by default they go to the emptiest accounts first; with
    // flow.shortClipsUseLeftovers = false they go to the accounts in use (most credits) instead.
    const account = pickAccount(tried, {cost: 0, smallestFirst: config.flow.shortClipsUseLeftovers ?? true});
    if (!account) break;
    tried.push(account.label);
    await waitBetweenGenerations(log);
    log(`→ ${outFile.split('/').slice(-2).join('/')}: ${account.label}`);
    try {
      const r = await generateImage({account, images, outFile, prompt, aspect, plain, mode: visible ? 'visible' : config.flow.browserMode, log, debugDir}).finally(noteGenerationEnded);
      markUsed(account.label);
      return {...r, account: account.label};
    } catch (err) {
      log(`  ✖ ${account.label}: [${err.kind ?? 'error'}] ${err.message}`);
      if (['needs_login', 'wrong_account', 'needs_user'].includes(err.kind)) markProblem(account.label, err.kind === 'needs_user' ? 'needs_login' : err.kind, err.message);
      if (err.kind === 'refused') break;
    }
  }
  return null;
}
