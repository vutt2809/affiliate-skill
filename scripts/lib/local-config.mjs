// Máy-riêng: các file cấu hình chung (affiliate.config.mjs, channels.config.mjs) nằm trong git, còn thông
// tin cá nhân (email Google, id tài khoản Zernio…) đặt trong file `*.local.mjs` cạnh chúng, KHÔNG commit
// (.gitignore). File local `export default {…}` chỉ cần ghi phần muốn thêm/ghi đè, được trộn vào cấu hình chung:
//   - object: trộn từng khoá;
//   - mảng toàn object có `id` (vd. channels): trộn theo `id`, id mới thì thêm vào;
//   - mảng khác (vd. flow.accounts): thay hẳn.
import {existsSync} from 'node:fs';

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const hasIds = (a) => a.every((x) => isObject(x) && x.id != null);

export function deepMerge(base, extra) {
  if (Array.isArray(base) && Array.isArray(extra)) {
    if (!base.length || !extra.length || !hasIds(base) || !hasIds(extra)) return extra;
    const out = base.map((b) => {
      const e = extra.find((x) => x.id === b.id);
      return e ? deepMerge(b, e) : b;
    });
    return [...out, ...extra.filter((e) => !base.some((b) => b.id === e.id))];
  }
  if (isObject(base) && isObject(extra)) {
    const out = {...base};
    for (const [key, value] of Object.entries(extra)) out[key] = key in base ? deepMerge(base[key], value) : value;
    return out;
  }
  return extra;
}

/** `base` merged with the default export of <name> next to the config file (`metaUrl` = its import.meta.url), if that file exists. */
export async function withLocal(base, metaUrl, name) {
  const file = new URL(name, metaUrl);
  if (!existsSync(file)) return base;
  const {default: local} = await import(file.href);
  return deepMerge(base, local ?? {});
}
