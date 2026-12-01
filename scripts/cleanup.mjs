// Dọn tài nguyên còn sót: thư mục tạm của các lần chạy đã kết thúc và Chrome chúng mở mà chưa tắt.
//
//   node scripts/cleanup.mjs            dọn các lần chạy đã kết thúc (an toàn khi có lần chạy khác đang chạy)
//   node scripts/cleanup.mjs --pid N    dừng hẳn một lần chạy (kể cả đang chạy) và dọn của nó
//   node scripts/cleanup.mjs --all      dừng mọi lần chạy + tắt mọi Chrome dùng profile ~/.affiliate-skill
import {execFileSync} from 'node:child_process';
import {existsSync, readdirSync, rmSync} from 'node:fs';
import path from 'node:path';
import {P, parseArgs, readJson} from './lib/util.mjs';

const {flags} = parseArgs(process.argv.slice(2), ['pid']);
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const commandOf = (pid) => {
  try {
    return execFileSync('ps', ['-o', 'command=', '-p', String(pid)], {encoding: 'utf8'}).trim();
  } catch {
    return '';
  }
};
const ours = (pid) => commandOf(pid).includes(P.profiles);
const kill = (pid) => {
  try {
    process.kill(pid, 'SIGTERM');
  } catch {}
};

let runs = 0;
let chromes = 0;
if (existsSync(P.runs)) {
  for (const name of readdirSync(P.runs)) {
    const pid = Number(name);
    const dir = path.join(P.runs, name);
    const run = readJson(path.join(dir, 'run.json'), {chromePids: []});
    const target = flags.all || Number(flags.pid) === pid;
    if (alive(pid) && !target) continue;
    if (alive(pid) && pid !== process.pid) kill(pid);
    for (const c of run.chromePids ?? []) {
      if (alive(c) && ours(c)) {
        kill(c);
        chromes++;
      }
    }
    rmSync(dir, {recursive: true, force: true});
    runs++;
  }
}
if (flags.all) {
  const out = execFileSync('ps', ['-ax', '-o', 'pid=,command='], {encoding: 'utf8'});
  for (const line of out.split('\n')) {
    const m = line.trim().match(/^(\d+)\s+(.*)$/);
    if (m && m[2].includes(`--user-data-dir=${P.profiles}`)) {
      kill(Number(m[1]));
      chromes++;
    }
  }
}
console.log(`✔ Đã dọn ${runs} lần chạy, tắt ${chromes} Chrome.`);
