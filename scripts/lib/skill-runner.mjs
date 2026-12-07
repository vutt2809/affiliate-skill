// Skill registry, SKILL.md editor, schedule grid builder, media path guard, and live JobManager.
// Zero external dependencies: uses only Node.js built-ins.
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {EventEmitter} from 'node:events';
import {
  accessSync,
  constants as fsConstants,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
} from 'node:fs';
import {homedir} from 'node:os';
import path from 'node:path';
import {hashtagsIn, postHashtags, tagKey} from './hashtags.mjs';
import {productFullName} from './products.mjs';
import {P, ROOT, readJson, writeAtomic, writeJson} from './util.mjs';

export const ALLOWED_MEDIA_ROOTS = new Set(['products', 'videos', 'characters']);
const SKILL_NAME_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const MAX_JOBS = 50;
const MAX_JOB_LOGS = 2000;
const DONE_POST_STATUSES = new Set(['failed', 'cancelled']);

export const skillsDirOf = (rootDir = ROOT) => path.join(rootDir, '.agents', 'skills');
export const claudeSkillsDirOf = (rootDir = ROOT) => path.join(rootDir, '.claude', 'skills');
export const jobsCacheFileOf = (rootDir = ROOT) => path.join(rootDir, '.cache', 'dashboard-jobs.json');

export function isValidSkillName(name) {
  return typeof name === 'string' && SKILL_NAME_RE.test(name);
}

/**
 * Parses YAML frontmatter (`--- ... ---`) and markdown body of a SKILL.md file.
 */
export function parseSkillMd(raw, fallbackName = '') {
  const text = String(raw ?? '');
  const normalized = text.replace(/\r\n/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---(?:\n|$)([\s\S]*)$/);
  const frontmatter = {};
  let body = normalized;
  let hasFrontmatter = false;

  if (match) {
    hasFrontmatter = true;
    const fmBlock = match[1];
    body = match[2] ?? '';
    for (const line of fmBlock.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const colonIdx = trimmed.indexOf(':');
      if (colonIdx <= 0) continue;
      const key = trimmed.slice(0, colonIdx).trim();
      let val = trimmed.slice(colonIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"') && val.length >= 2) ||
          (val.startsWith("'") && val.endsWith("'") && val.length >= 2)) {
        val = val.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
      } else if (val === 'true') {
        val = true;
      } else if (val === 'false') {
        val = false;
      }
      frontmatter[key] = val;
    }
  }

  const name = typeof frontmatter.name === 'string' && frontmatter.name.trim()
    ? frontmatter.name.trim()
    : fallbackName;
  const description = typeof frontmatter.description === 'string'
    ? frontmatter.description.trim()
    : '';
  const validFrontmatter = Boolean(
    hasFrontmatter &&
    typeof frontmatter.name === 'string' && frontmatter.name.trim() &&
    typeof frontmatter.description === 'string' && frontmatter.description.trim(),
  );

  return {
    frontmatter,
    name,
    description,
    body,
    raw: text,
    hasFrontmatter,
    validFrontmatter,
  };
}

export function validateSkillContent(name, content) {
  if (!isValidSkillName(name)) {
    return {ok: false, error: `Tên skill không hợp lệ: "${name}" (chỉ dùng chữ thường, số và dấu gạch ngang)`};
  }
  if (typeof content !== 'string' || !content.trim()) {
    return {ok: false, error: 'Nội dung SKILL.md không được để trống'};
  }
  const parsed = parseSkillMd(content);
  if (!parsed.hasFrontmatter) {
    return {ok: false, error: 'SKILL.md phải có YAML frontmatter mở đầu và kết thúc bằng ---'};
  }
  if (!parsed.frontmatter.name || typeof parsed.frontmatter.name !== 'string') {
    return {ok: false, error: 'YAML frontmatter phải có trường name:'};
  }
  if (parsed.frontmatter.name.trim() !== name) {
    return {
      ok: false,
      error: `Trường name trong frontmatter ("${parsed.frontmatter.name}") phải khớp với tên thư mục skill ("${name}")`,
    };
  }
  if (!parsed.frontmatter.description || typeof parsed.frontmatter.description !== 'string' || !parsed.frontmatter.description.trim()) {
    return {ok: false, error: 'YAML frontmatter phải có trường description: (nên đặt trong ngoặc kép)'};
  }
  return {ok: true, parsed};
}

function checkClaudeSymlink(name, rootDir = ROOT) {
  const linkPath = path.join(claudeSkillsDirOf(rootDir), name);
  try {
    const st = lstatSync(linkPath);
    return {
      exists: true,
      isSymlink: st.isSymbolicLink(),
      validTarget: existsSync(path.join(linkPath, 'SKILL.md')),
    };
  } catch {
    return {exists: false, isSymlink: false, validTarget: false};
  }
}

/**
 * Reads all `.agents/skills/<name>/SKILL.md` fresh from disk.
 */
export function listSkills(rootDir = ROOT) {
  const dir = skillsDirOf(rootDir);
  if (!existsSync(dir)) return [];
  const entries = readdirSync(dir, {withFileTypes: true});
  const skills = [];
  for (const ent of entries) {
    if (!ent.isDirectory() || !isValidSkillName(ent.name)) continue;
    const file = path.join(dir, ent.name, 'SKILL.md');
    if (!existsSync(file)) continue;
    const raw = readFileSync(file, 'utf8');
    const st = statSync(file);
    const parsed = parseSkillMd(raw, ent.name);
    const claudeLink = checkClaudeSymlink(ent.name, rootDir);
    skills.push({
      name: ent.name,
      frontmatterName: parsed.name,
      description: parsed.description,
      disableModelInvocation: Boolean(parsed.frontmatter['disable-model-invocation']),
      validFrontmatter: parsed.validFrontmatter,
      updatedAt: st.mtime.toISOString(),
      size: st.size,
      filePath: `.agents/skills/${ent.name}/SKILL.md`,
      claudeLinked: claudeLink.validTarget,
      claudeLink,
      body: parsed.body,
      content: raw,
    });
  }
  skills.sort((a, b) => a.name.localeCompare(b.name));
  return skills;
}

export function readSkill(name, rootDir = ROOT) {
  if (!isValidSkillName(name)) {
    const err = new Error(`Tên skill không hợp lệ: "${name}"`);
    err.statusCode = 400;
    throw err;
  }
  const file = path.join(skillsDirOf(rootDir), name, 'SKILL.md');
  if (!existsSync(file)) {
    const err = new Error(`Không tìm thấy skill "${name}"`);
    err.statusCode = 404;
    throw err;
  }
  const raw = readFileSync(file, 'utf8');
  const st = statSync(file);
  const parsed = parseSkillMd(raw, name);
  const claudeLink = checkClaudeSymlink(name, rootDir);
  return {
    name,
    frontmatterName: parsed.name,
    description: parsed.description,
    disableModelInvocation: Boolean(parsed.frontmatter['disable-model-invocation']),
    validFrontmatter: parsed.validFrontmatter,
    updatedAt: st.mtime.toISOString(),
    size: st.size,
    filePath: `.agents/skills/${name}/SKILL.md`,
    claudeLinked: claudeLink.validTarget,
    claudeLink,
    body: parsed.body,
    content: raw,
  };
}

export function saveSkill(name, content, rootDir = ROOT) {
  const check = validateSkillContent(name, content);
  if (!check.ok) {
    const err = new Error(check.error);
    err.statusCode = 400;
    throw err;
  }
  const dir = path.join(skillsDirOf(rootDir), name);
  const file = path.join(dir, 'SKILL.md');
  mkdirSync(dir, {recursive: true});
  const normalized = content.endsWith('\n') ? content : `${content}\n`;
  writeAtomic(file, normalized);
  return readSkill(name, rootDir);
}

// ---------------------------------------------------------------------------
// Skill CLI discovery & command builder
// ---------------------------------------------------------------------------

function isExecutable(filePath) {
  if (!filePath || !existsSync(filePath)) return false;
  try {
    const st = statSync(filePath);
    if (!st.isFile()) return false;
    accessSync(filePath, fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function searchPathForBin(binName, envPath = '') {
  if (!binName) return null;
  if (binName.includes(path.sep) || binName.includes('/')) {
    return isExecutable(binName) ? path.resolve(binName) : null;
  }
  const dirs = String(envPath).split(path.delimiter).filter(Boolean);
  for (const d of dirs) {
    const candidate = path.join(d, binName);
    if (isExecutable(candidate)) return candidate;
  }
  return null;
}

function inferCliKind(binPath) {
  const base = path.basename(String(binPath ?? '')).toLowerCase();
  if (base === 'claude' || base.startsWith('claude-')) return 'claude';
  if (base === 'agy' || base.startsWith('agy-')) return 'agy';
  if (base === 'codex' || base.startsWith('codex-')) return 'codex';
  return 'custom';
}

export function buildExecPath(env = process.env) {
  const extras = [
    path.dirname(process.execPath),
    path.join(homedir(), '.local', 'bin'),
    '/home/vutt/.local/bin',
    '/usr/local/bin',
    '/usr/bin',
    '/bin',
  ];
  const existing = String(env.PATH ?? '').split(path.delimiter).filter(Boolean);
  const seen = new Set();
  const out = [];
  for (const p of [...extras, ...existing]) {
    if (!p || seen.has(p)) continue;
    seen.add(p);
    out.push(p);
  }
  return out.join(path.delimiter);
}

export function findSkillCli(env = process.env) {
  const searchPath = buildExecPath(env);
  if (env.SKILL_CLI && env.SKILL_CLI.trim()) {
    const raw = env.SKILL_CLI.trim();
    const resolved = searchPathForBin(raw, searchPath) ?? (existsSync(raw) ? path.resolve(raw) : null);
    if (resolved) {
      return {found: true, bin: path.basename(resolved), path: resolved, kind: inferCliKind(resolved), source: 'SKILL_CLI'};
    }
    return {found: false, bin: raw, path: null, kind: inferCliKind(raw), source: 'SKILL_CLI'};
  }

  const claudeCandidates = [
    searchPathForBin('claude', searchPath),
    '/home/vutt/.local/bin/claude',
    path.join(homedir(), '.local', 'bin', 'claude'),
    '/usr/local/bin/claude',
  ].filter(Boolean);

  for (const p of claudeCandidates) {
    if (isExecutable(p)) {
      return {found: true, bin: 'claude', path: p, kind: 'claude', source: 'auto'};
    }
  }

  const agyCandidates = [
    searchPathForBin('agy', searchPath),
    '/home/vutt/.local/bin/agy',
    path.join(homedir(), '.local', 'bin', 'agy'),
    '/usr/local/bin/agy',
  ].filter(Boolean);

  for (const p of agyCandidates) {
    if (isExecutable(p)) {
      return {found: true, bin: 'agy', path: p, kind: 'agy', source: 'auto'};
    }
  }

  const codex = searchPathForBin('codex', searchPath);
  if (codex) {
    return {found: true, bin: 'codex', path: codex, kind: 'codex', source: 'auto'};
  }

  return {found: false, bin: null, path: null, kind: null, source: 'auto'};
}

/**
 * Builds the exact CLI invocation to execute a skill from `.agents/skills/<skillName>/SKILL.md`.
 */
export function buildSkillCommand(skillName, args = '', options = {}) {
  if (!isValidSkillName(skillName)) {
    throw new Error(`Tên skill không hợp lệ: "${skillName}"`);
  }
  const envInput = options.env ?? process.env;
  const rootDir = options.rootDir ?? ROOT;
  const cli = options.cli ?? findSkillCli(envInput);
  const cleanArgs = String(args ?? '').trim();
  const skillFile = `.agents/skills/${skillName}/SKILL.md`;
  const slashCall = cleanArgs ? `/${skillName} ${cleanArgs}` : `/${skillName}`;

  const prompt = cleanArgs
    ? `Thực thi skill ${slashCall}\n\nYêu cầu bắt buộc: đọc lại file ${skillFile} mới nhất trên đĩa và thực hiện đầy đủ quy trình của skill "${skillName}" cho yêu cầu sau:\n${cleanArgs}\n\nLàm việc trực tiếp trong dự án, tự thực thi các lệnh cần thiết theo SKILL.md và báo cáo kết quả rõ ràng bằng tiếng Việt.`
    : `Thực thi skill ${slashCall}\n\nYêu cầu bắt buộc: đọc lại file ${skillFile} mới nhất trên đĩa và thực hiện đầy đủ quy trình mặc định của skill "${skillName}".\n\nLàm việc trực tiếp trong dự án, tự thực thi các lệnh cần thiết theo SKILL.md và báo cáo kết quả rõ ràng bằng tiếng Việt.`;

  const binPath = cli.path ?? cli.bin ?? 'claude';
  const kind = cli.kind ?? 'claude';
  let cliArgs;
  if (kind === 'claude') {
    cliArgs = [
      '-p',
      '--output-format', 'stream-json',
      '--verbose',
      '--permission-mode', 'bypassPermissions',
      '--no-session-persistence',
      '--',
      prompt,
    ];
  } else if (kind === 'agy') {
    cliArgs = [
      '-p',
      prompt,
      '--output-format', 'stream-json',
      '--dangerously-skip-permissions',
    ];
  } else if (kind === 'codex') {
    cliArgs = ['exec', prompt];
  } else {
    cliArgs = ['-p', prompt];
  }

  const execEnv = {
    ...envInput,
    PATH: buildExecPath(envInput),
    AFFILIATE_DASHBOARD_SKILL: skillName,
    AFFILIATE_DASHBOARD_ARGS: cleanArgs,
  };

  return {
    skill: skillName,
    args: cleanArgs,
    slashCall,
    skillFile,
    prompt,
    cli,
    bin: binPath,
    cliArgs,
    cwd: rootDir,
    env: execEnv,
    displayCommand: `${path.basename(binPath)} ${
      kind === 'claude'
        ? '-p --permission-mode bypassPermissions'
        : kind === 'agy'
          ? '-p --dangerously-skip-permissions'
          : kind === 'codex'
            ? 'exec'
            : '-p'
    } "${slashCall}"`,
  };
}

// ---------------------------------------------------------------------------
// Stream-JSON formatting for real-time console output
// ---------------------------------------------------------------------------

function summarizeToolInput(name, input) {
  if (!input || typeof input !== 'object') return '';
  if ((name === 'Bash' || name === 'run_command') && (input.command || input.CommandLine)) {
    return String(input.command || input.CommandLine).replace(/\s+/g, ' ').slice(0, 180);
  }
  if (
    ['Read', 'Write', 'Edit', 'read_file', 'view_file', 'write_file', 'write_to_file', 'edit_file', 'replace_file_content', 'multi_replace_file_content'].includes(name) &&
    (input.file_path || input.Path || input.AbsolutePath || input.TargetFile)
  ) {
    return String(input.file_path || input.Path || input.AbsolutePath || input.TargetFile);
  }
  if ((name === 'Glob' || name === 'find_by_name') && (input.pattern || input.Pattern)) {
    const dir = input.SearchDirectory ? ` in ${input.SearchDirectory}` : '';
    return `${input.pattern || input.Pattern}${dir}`;
  }
  if ((name === 'Grep' || name === 'grep_search') && (input.pattern || input.Query)) {
    const pat = input.pattern || input.Query;
    const p = input.path || input.SearchPath;
    return `/${pat}/${p ? ` in ${p}` : ''}`;
  }
  if (name === 'list_dir' && input.DirectoryPath) return String(input.DirectoryPath);
  if (name === 'Skill' && input.skill) return `/${input.skill}${input.args ? ` ${input.args}` : ''}`;
  try {
    return JSON.stringify(input).slice(0, 140);
  } catch {
    return '';
  }
}

/**
 * Converts a stdout line from Claude / Antigravity (`agy`) `stream-json` (or plain CLI output) into log entries.
 */
export function formatStreamLine(rawLine, stream = 'stdout') {
  const line = String(rawLine ?? '');
  const trimmed = line.trim();
  if (!trimmed) return [];
  if (stream === 'stderr') return [{stream: 'stderr', kind: 'stderr', text: line}];

  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const obj = JSON.parse(trimmed);
      if (obj && typeof obj === 'object' && typeof obj.event === 'string') {
        if (obj.event === 'init') {
          const perm = obj.init?.permission_mode ? ` · ${obj.init.permission_mode}` : '';
          const toolCount = Array.isArray(obj.init?.tools) ? ` · ${obj.init.tools.length} tools` : '';
          return [{stream: 'stdout', kind: 'system', text: `⚙ Antigravity CLI (agy)${perm}${toolCount}`}];
        }
        if (obj.event === 'step_update' && obj.step_update && typeof obj.step_update === 'object') {
          const step = obj.step_update;
          if (step.step_type === 'tool') {
            const toolName = step.tool_name || step.tool_info?.name || 'tool';
            if (step.state === 'ACTIVE') {
              const summary = summarizeToolInput(toolName, step.tool_info?.parameters);
              return [{
                stream: 'stdout',
                kind: 'tool',
                text: `🔧 [${toolName}]${summary ? ` ${summary}` : ''}`,
              }];
            }
            if (step.state === 'DONE') {
              const rawOut = typeof step.tool_info?.output === 'string' ? step.tool_info.output.trim() : '';
              if (!rawOut) return [];
              const nonEmpty = rawOut.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
              const lines = nonEmpty.slice(0, 6);
              const suffix = nonEmpty.length > 6 ? ' …' : '';
              const isErr = Boolean(step.tool_info?.is_error || step.error || /Command exited with code [1-9]\d*/.test(rawOut));
              return [{
                stream: 'stdout',
                kind: isErr ? 'error' : 'tool_result',
                text: `↳ ${lines.join(' | ').slice(0, 280)}${suffix}`,
              }];
            }
            return [];
          }
          if (step.step_type === 'error' || step.error) {
            return [{stream: 'stderr', kind: 'error', text: `✖ ${step.error || step.message || 'Lỗi thực thi step'}`}];
          }
          return [];
        }
        if (obj.event === 'result' && obj.result && typeof obj.result === 'object') {
          const res = obj.result;
          const out = [];
          if (typeof res.response === 'string' && res.response.trim()) {
            for (const part of res.response.split(/\r?\n/)) {
              if (part.trim()) out.push({stream: 'stdout', kind: 'assistant', text: part});
            }
          }
          const sec = typeof res.duration_seconds === 'number' ? `${res.duration_seconds.toFixed(1)}s` : '';
          const status = String(res.status ?? '').toUpperCase();
          if ((status && status !== 'SUCCESS') || res.error) {
            out.push({
              stream: 'stderr',
              kind: 'error',
              text: `✖ ${res.error || `Antigravity CLI kết thúc với trạng thái ${status}`}${sec ? ` (${sec})` : ''}`,
            });
          } else {
            out.push({
              stream: 'stdout',
              kind: 'result',
              text: `✔ Hoàn tất${sec ? ` (${sec})` : ''}`,
            });
          }
          return out;
        }
        return [];
      }
      if (obj && typeof obj === 'object' && typeof obj.type === 'string') {
        if (obj.type === 'system' && obj.subtype === 'init') {
          const ver = obj.claude_code_version ? ` v${obj.claude_code_version}` : '';
          const model = obj.model ? ` · ${obj.model}` : '';
          const skillCount = Array.isArray(obj.skills) ? ` · ${obj.skills.length} skills` : '';
          return [{stream: 'stdout', kind: 'system', text: `⚙ Claude Code${ver}${model}${skillCount}`}];
        }
        if (obj.type === 'assistant' && Array.isArray(obj.message?.content)) {
          const out = [];
          for (const block of obj.message.content) {
            if (block.type === 'text' && block.text) {
              const kind = obj.is_api_error_message ? 'error' : 'assistant';
              for (const part of String(block.text).split('\n')) {
                if (part.trim()) out.push({stream: 'stdout', kind, text: part});
              }
            } else if (block.type === 'tool_use') {
              const summary = summarizeToolInput(block.name, block.input);
              out.push({
                stream: 'stdout',
                kind: 'tool',
                text: `🔧 [${block.name}]${summary ? ` ${summary}` : ''}`,
              });
            }
          }
          return out;
        }
        if (obj.type === 'user' && Array.isArray(obj.message?.content)) {
          const out = [];
          for (const block of obj.message.content) {
            if (block.type === 'tool_result') {
              const text = typeof block.content === 'string'
                ? block.content
                : Array.isArray(block.content)
                  ? block.content.map((c) => c.text ?? '').join('\n')
                  : '';
              const clean = text.trim();
              if (!clean) continue;
              const lines = clean.split('\n').slice(0, 6);
              const suffix = clean.split('\n').length > 6 ? ' …' : '';
              out.push({
                stream: 'stdout',
                kind: block.is_error ? 'error' : 'tool_result',
                text: `↳ ${lines.join(' | ').slice(0, 280)}${suffix}`,
              });
            }
          }
          return out;
        }
        if (obj.type === 'result') {
          const sec = obj.duration_ms != null ? `${(obj.duration_ms / 1000).toFixed(1)}s` : '';
          const cost = typeof obj.total_cost_usd === 'number' && obj.total_cost_usd > 0
            ? ` · $${obj.total_cost_usd.toFixed(4)}`
            : '';
          if (obj.is_error) {
            return [{stream: 'stderr', kind: 'error', text: `✖ ${obj.result || 'Skill kết thúc với lỗi'}${sec ? ` (${sec})` : ''}`}];
          }
          return [{stream: 'stdout', kind: 'result', text: `✔ Hoàn tất${sec ? ` (${sec}${cost})` : ''}`}];
        }
        return [];
      }
    } catch {
      // Not valid JSON: fall through to raw line.
    }
  }

  return [{stream, kind: 'text', text: line}];
}

// ---------------------------------------------------------------------------
// Safe media path resolver (products/, videos/, characters/ only)
// ---------------------------------------------------------------------------

/**
 * Resolves a media path safely inside `<rootDir>/<rootName>/...`.
 * Returns null if rootName is disallowed, path contains traversal, or resolves outside baseDir.
 */
export function safeMediaPath(rootName, relPath, rootDir = ROOT) {
  if (!ALLOWED_MEDIA_ROOTS.has(rootName)) return null;
  if (typeof relPath !== 'string' || !relPath || relPath.includes('\0')) return null;

  let decoded;
  try {
    decoded = decodeURIComponent(relPath);
  } catch {
    return null;
  }
  if (!decoded || decoded.includes('\0')) return null;
  // Reject explicit traversal segments or Windows backslashes
  const segments = decoded.replace(/^\/+/, '').split('/');
  if (segments.some((s) => s === '' || s === '.' || s === '..' || s.includes('\\'))) {
    return null;
  }

  const baseDir = path.resolve(rootDir, rootName);
  const resolved = path.resolve(baseDir, ...segments);
  const rel = path.relative(baseDir, resolved);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;

  if (existsSync(resolved) && existsSync(baseDir)) {
    try {
      const realBase = realpathSync(baseDir);
      const realResolved = realpathSync(resolved);
      const realRel = path.relative(realBase, realResolved);
      if (!realRel || realRel.startsWith('..') || path.isAbsolute(realRel)) return null;
    } catch {
      return null;
    }
  }
  return resolved;
}

// ---------------------------------------------------------------------------
// Schedule grid builder (matches scripts/publish.mjs slot & product gap rules)
// ---------------------------------------------------------------------------

const WEEKDAY_VI = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const WEEKDAY_FULL_VI = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

const toMinutes = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
};

const fromMinutes = (min) =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

export function wallClockInTz(date = new Date(), timezone = 'Asia/Ho_Chi_Minh') {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date).map((p) => [p.type, p.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
    fullTime: `${parts.hour}:${parts.minute}:${parts.second}`,
    clock: `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`,
  };
}

export function addDaysIso(day, delta) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function dayDiffIso(a, b) {
  return Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);
}

export function channelTimeSlots(ch) {
  if (Array.isArray(ch.postTimes) && ch.postTimes.length) {
    return [...new Set(ch.postTimes)].sort();
  }
  const n = Math.max(1, Number(ch.videosPerDay) || 1);
  const [from, to] = (ch.postWindow ?? ['08:00', '21:30']).map(toMinutes);
  const step = (to - from) / n;
  return [...new Set(Array.from({length: n}, (_, i) => fromMinutes(Math.round((from + step * (i + 0.5)) / 5) * 5)))].sort();
}

function productSlugOf(videoSlug, entry) {
  return entry?.product ?? String(videoSlug).replace(/^\d{4}-\d{2}-\d{2}-/, '').replace(/-\d+$/, '');
}

function formatDayMeta(day, today) {
  const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
  const shortDate = `${day.slice(8, 10)}/${day.slice(5, 7)}`;
  return {
    date: day,
    weekdayShort: WEEKDAY_VI[dow],
    weekdayFull: WEEKDAY_FULL_VI[dow],
    shortDate,
    label: `${WEEKDAY_VI[dow]} ${shortDate}`,
    fullLabel: `${WEEKDAY_FULL_VI[dow]}, ${shortDate}/${day.slice(0, 4)}`,
    isToday: day === today,
    isPast: day < today,
    isFuture: day > today,
  };
}

function classifyRecord(record) {
  const platforms = (record.posts ?? []).flatMap((s) => s.platforms ?? []);
  const tiktokPlat = platforms.find((p) => p.platform === 'tiktok');
  const firstUrl = platforms.find((p) => p.url)?.url ?? null;
  const hasDraft = platforms.some((p) => p.draft);
  const awaitingDraft = record.status === 'published' && platforms.some((p) => p.draft && !p.url);
  const firstError = platforms.find((p) => p.error)?.error ?? null;

  let state = record.status ?? 'scheduled';
  if (state === 'failed' || state === 'partial') state = 'failed';
  else if (state === 'publishing') state = 'publishing';
  else if (state === 'draft' || awaitingDraft) state = 'draft';
  else if (state === 'published') state = 'published';
  else if (state === 'cancelled') state = 'cancelled';
  else state = 'scheduled';

  return {
    state,
    rawStatus: record.status,
    platforms,
    tiktokUrl: tiktokPlat?.url ?? null,
    url: firstUrl,
    draft: hasDraft,
    awaitingDraft,
    cartAttached: Boolean(record.cartAttached),
    error: firstError,
    postIds: (record.posts ?? []).map((p) => p.postId).filter(Boolean),
  };
}

/**
 * Pure schedule grid builder for Dashboard visualization.
 */
export function buildScheduleGrid({
  channels = [],
  ledger = {videos: {}},
  products = {},
  videos = [],
  days = 7,
  pastDays = 2,
  timezone = 'Asia/Ho_Chi_Minh',
  now = new Date(),
  minLeadMinutes = 20,
  productGapDays = 7,
} = {}) {
  const wc = wallClockInTz(now, timezone);
  const today = wc.date;
  const earliest = wallClockInTz(new Date(now.getTime() + minLeadMinutes * 60_000), timezone).clock;
  const ledgerVideos = ledger?.videos ?? {};

  const dateList = [];
  for (let i = -pastDays; i < days; i++) {
    dateList.push(addDaysIso(today, i));
  }
  const dayHeaders = dateList.map((d) => formatDayMeta(d, today));
  const dateSet = new Set(dateList);

  const needsCart = [];
  const channelGrids = [];

  for (const ch of channels) {
    const times = channelTimeSlots(ch);
    const timeSet = new Set(times);
    const gap = ch.productGapDays ?? productGapDays ?? 7;

    // Collect all non-cancelled records for this channel
    const taken = [];
    const allRecords = [];
    for (const [videoSlug, entry] of Object.entries(ledgerVideos)) {
      for (const record of entry.posts ?? []) {
        if (record.channel !== ch.id) continue;
        const prodSlug = productSlugOf(videoSlug, entry);
        const prod = products[prodSlug] ?? null;
        const cls = classifyRecord(record);
        const postedTags = record.caption ? hashtagsIn(record.caption) : postHashtags(ch, entry.hashtags ?? []);
        const postedKeySet = new Set(postedTags.map(tagKey));
        const extraHashtags = (entry.hashtags ?? []).filter((t) => !postedKeySet.has(tagKey(t)));
        const item = {
          channel: ch.id,
          slot: record.slot,
          day: String(record.slot ?? '').slice(0, 10),
          time: String(record.slot ?? '').slice(11, 16),
          videoSlug,
          title: entry.title ?? videoSlug,
          productSlug: prodSlug,
          productId: prod?.productId ?? null,
          productName: prod?.shortName || productFullName(prod) || entry.productName || entry.title || prodSlug,
          productFullName: productFullName(prod) || prod?.title || entry.productName || entry.title || prodSlug,
          productLink: prod?.affiliateUrl ?? prod?.url ?? null,
          productRefImage: prod?.refImage ? `/api/media/products/${prodSlug}/${prod.refImage}` : null,
          caption: record.caption ?? '',
          hashtags: postedTags,
          scriptHashtags: entry.hashtags ?? [],
          extraHashtags,
          look: entry.look ?? null,
          cleaned: Boolean(entry.cleaned),
          createdAt: record.createdAt ?? null,
          ...cls,
        };
        allRecords.push(item);
        if (!DONE_POST_STATUSES.has(record.status)) {
          taken.push(item);
        }
        if (
          record.status === 'published' &&
          !cls.cartAttached &&
          (cls.tiktokUrl || cls.platforms.some((p) => p.platform === 'tiktok'))
        ) {
          needsCart.push(item);
        }
      }
    }

    // Build proposed videos for empty upcoming slots (respecting gap rule)
    const activeVideoSlugs = new Set(
      Object.entries(ledgerVideos)
        .filter(([, entry]) => (entry.posts ?? []).some((p) => !DONE_POST_STATUSES.has(p.status)))
        .map(([slug]) => slug),
    );
    const candidates = videos
      .filter((v) =>
        v.ready &&
        !v.dialogueIssues?.length &&
        !activeVideoSlugs.has(v.slug) &&
        (!ch.themes?.length || ch.themes.includes(v.theme ?? 'affiliate')),
      )
      .sort((a, b) => a.slug.localeCompare(b.slug, 'en', {numeric: true}));

    const pool = [...candidates];
    const assigned = taken.map((t) => ({slot: t.slot, product: t.productSlug, look: t.look}));
    const proposedBySlot = new Map();

    for (const day of dateList) {
      if (day < today) continue;
      const onDay = assigned.filter((a) => a.slot.startsWith(day));
      let room = (Number(ch.videosPerDay) || times.length) - onDay.length;
      for (const t of times) {
        if (room <= 0) break;
        const slot = `${day} ${t}`;
        if (slot < earliest) continue;
        if (onDay.some((a) => a.slot === slot)) continue;

        const allowed = pool.filter((v) => {
          const pSlug = v.product ?? productSlugOf(v.slug);
          return !assigned.some((a) => a.product === pSlug && Math.abs(dayDiffIso(a.slot.slice(0, 10), day)) < gap);
        });
        if (!allowed.length) continue;

        const prev = assigned.filter((a) => a.slot < slot).sort((a, b) => a.slot.localeCompare(b.slot)).at(-1);
        const picked = allowed.find((v) => !(prev?.look?.style && prev.look.style === v.style)) ?? allowed[0];
        pool.splice(pool.indexOf(picked), 1);
        const pSlug = picked.product ?? productSlugOf(picked.slug);
        const prod = products[pSlug] ?? null;
        assigned.push({slot, product: pSlug, look: {style: picked.style}});
        proposedBySlot.set(slot, {
          state: 'proposed',
          slot,
          day,
          time: t,
          channel: ch.id,
          videoSlug: picked.slug,
          title: picked.title ?? picked.slug,
          productSlug: pSlug,
          productName: prod?.shortName || productFullName(prod) || pSlug,
          productFullName: productFullName(prod) || prod?.title || pSlug,
          productLink: prod?.affiliateUrl ?? prod?.url ?? null,
          caption: picked.captionText || picked.caption || '',
          hashtags: postHashtags(ch, picked.hashtags ?? []),
          extraHashtags: [],
          thumbnailUrl: picked.thumbnailUrl ?? null,
          style: picked.style ?? null,
          character: picked.character ?? null,
          provider: picked.provider ?? null,
        });
        room--;
      }
    }

    // Group visible active/failed posts by slot
    const visibleRecords = allRecords.filter((r) => r.state !== 'cancelled');
    const bySlot = new Map();
    const extraByDay = new Map();
    for (const r of visibleRecords) {
      if (!dateSet.has(r.day)) continue;
      if (timeSet.has(r.time)) {
        bySlot.set(r.slot, [...(bySlot.get(r.slot) ?? []), r]);
      } else {
        extraByDay.set(r.day, [...(extraByDay.get(r.day) ?? []), r]);
      }
    }

    // Build rows (time -> cells per day)
    const rows = times.map((time) => ({
      time,
      cells: dateList.map((day) => {
        const slot = `${day} ${time}`;
        const items = bySlot.get(slot) ?? [];
        if (items.length) {
          const primary = items[items.length - 1];
          return {
            ...primary,
            items,
            count: items.length,
          };
        }
        const prop = proposedBySlot.get(slot);
        if (prop) {
          return {...prop, items: [prop], count: 1};
        }
        return {
          state: slot < wc.clock ? 'past_empty' : 'empty',
          slot,
          day,
          time,
          channel: ch.id,
          items: [],
          count: 0,
        };
      }),
    }));

    const offSlotDays = dateList.map((day) => ({
      day,
      items: (extraByDay.get(day) ?? []).sort((a, b) => a.time.localeCompare(b.time)),
    }));
    const hasOffSlotPosts = offSlotDays.some((d) => d.items.length > 0);

    // Summary stats for today & recent history
    const todayCells = rows.map((r) => r.cells.find((c) => c.day === today)).filter(Boolean);
    const todayExtra = extraByDay.get(today) ?? [];
    const countToday = (st) =>
      todayCells.filter((c) => c.state === st).length + todayExtra.filter((c) => c.state === st).length;

    channelGrids.push({
      channel: {
        id: ch.id,
        name: ch.name,
        enabled: ch.enabled !== false,
        platforms: ch.platforms ?? [],
        videosPerDay: ch.videosPerDay ?? times.length,
        postTimes: times,
        productGapDays: gap,
        tiktokDraft: Boolean(ch.tiktok?.draft),
        hashtags: ch.hashtags ?? [],
        maxHashtags: ch.maxHashtags ?? null,
      },
      times,
      days: dayHeaders,
      rows,
      offSlotDays,
      hasOffSlotPosts,
      recentPosts: visibleRecords.sort((a, b) => b.slot.localeCompare(a.slot)).slice(0, 30),
      todaySummary: {
        date: today,
        totalSlots: times.length,
        videosPerDay: ch.videosPerDay ?? times.length,
        published: countToday('published'),
        scheduled: countToday('scheduled'),
        draft: countToday('draft') + countToday('publishing'),
        failed: countToday('failed'),
        proposed: todayCells.filter((c) => c.state === 'proposed').length,
        empty: todayCells.filter((c) => c.state === 'empty').length,
      },
    });
  }

  needsCart.sort((a, b) => b.slot.localeCompare(a.slot));

  return {
    timezone,
    today,
    nowClock: wc.clock,
    days: dayHeaders,
    channels: channelGrids,
    needsCart,
  };
}

// ---------------------------------------------------------------------------
// Live JobManager with SSE events & disk persistence
// ---------------------------------------------------------------------------

export class JobManager {
  constructor(options = {}) {
    this.rootDir = options.rootDir ?? ROOT;
    this.cacheFile = options.cacheFile ?? jobsCacheFileOf(this.rootDir);
    this.env = options.env ?? process.env;
    this.emitter = new EventEmitter();
    this.emitter.setMaxListeners(100);
    this.children = new Map();
    this.jobs = new Map();
    this.order = [];
    this._loadCache();
  }

  _loadCache() {
    try {
      const saved = readJson(this.cacheFile, []);
      if (!Array.isArray(saved)) return;
      for (const job of saved.slice(0, MAX_JOBS)) {
        if (!job?.id) continue;
        if (job.status === 'running') {
          job.status = 'stopped';
          job.endedAt = job.endedAt ?? new Date().toISOString();
        }
        job.logs = Array.isArray(job.logs) ? job.logs.slice(-MAX_JOB_LOGS) : [];
        this.jobs.set(job.id, job);
        this.order.push(job.id);
      }
    } catch {
      // Ignore corrupt cache
    }
  }

  _persist() {
    try {
      const list = this.order.slice(0, MAX_JOBS).map((id) => this.jobs.get(id)).filter(Boolean);
      writeJson(this.cacheFile, list);
    } catch {
      // Non-fatal
    }
  }

  _trimOldJobs() {
    while (this.order.length > MAX_JOBS) {
      const oldest = this.order.pop();
      if (!this.children.has(oldest)) this.jobs.delete(oldest);
    }
  }

  _pushLog(job, entry) {
    const item = {
      ts: new Date().toISOString(),
      stream: entry.stream ?? 'stdout',
      kind: entry.kind ?? 'text',
      text: String(entry.text ?? ''),
    };
    job.logs.push(item);
    if (job.logs.length > MAX_JOB_LOGS) {
      job.logs.splice(0, job.logs.length - MAX_JOB_LOGS);
    }
    this.emitter.emit(`job:${job.id}`, {type: 'log', jobId: job.id, log: item});
  }

  _emitStatus(job) {
    this.emitter.emit(`job:${job.id}`, {type: 'status', job: this.summarize(job)});
    this.emitter.emit('all', {type: 'status', job: this.summarize(job)});
  }

  summarize(job) {
    return {
      id: job.id,
      skill: job.skill,
      args: job.args,
      command: job.command,
      displayCommand: job.displayCommand,
      status: job.status,
      exitCode: job.exitCode,
      pid: job.pid,
      startedAt: job.startedAt,
      endedAt: job.endedAt,
      logCount: job.logs.length,
      lastLog: job.logs.at(-1)?.text ?? '',
    };
  }

  listJobs() {
    return this.order.map((id) => this.jobs.get(id)).filter(Boolean).map((j) => this.summarize(j));
  }

  getJob(id) {
    const job = this.jobs.get(id);
    if (!job) return null;
    return {...this.summarize(job), logs: job.logs};
  }

  subscribe(id, listener) {
    const channel = `job:${id}`;
    this.emitter.on(channel, listener);
    return () => this.emitter.off(channel, listener);
  }

  startJob(skillName, args = '', options = {}) {
    // Ensure skill exists on disk before launching
    readSkill(skillName, this.rootDir);

    const cli = options.cli ?? findSkillCli(this.env);
    if (!cli.found) {
      const err = new Error('Không tìm thấy Agent CLI (claude / agy / codex). Cài Claude Code, Antigravity CLI hoặc đặt biến môi trường SKILL_CLI.');
      err.statusCode = 503;
      throw err;
    }

    const cmd = buildSkillCommand(skillName, args, {cli, rootDir: this.rootDir, env: this.env});
    const id = `job-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`;
    const job = {
      id,
      skill: cmd.skill,
      args: cmd.args,
      command: `${cmd.bin} ${cmd.cliArgs.slice(0, -1).join(' ')}`,
      displayCommand: cmd.displayCommand,
      status: 'running',
      exitCode: null,
      pid: null,
      startedAt: new Date().toISOString(),
      endedAt: null,
      logs: [],
    };

    this.jobs.set(id, job);
    this.order.unshift(id);
    this._trimOldJobs();

    this._pushLog(job, {
      stream: 'stdout',
      kind: 'system',
      text: `▶ Khởi chạy ${cmd.slashCall} (${cmd.skillFile})`,
    });

    const child = spawn(cmd.bin, cmd.cliArgs, {
      cwd: cmd.cwd,
      env: cmd.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    job.pid = child.pid ?? null;
    this.children.set(id, child);
    this._persist();
    this._emitStatus(job);

    const useStreamJson = cmd.cli.kind === 'claude' || cmd.cli.kind === 'agy';
    const attachLineReader = (readable, streamName) => {
      if (!readable) return;
      let buf = '';
      readable.setEncoding('utf8');
      readable.on('data', (chunk) => {
        buf += chunk;
        const lines = buf.split(/\r?\n/);
        buf = lines.pop() ?? '';
        for (const line of lines) {
          const formatted = useStreamJson
            ? formatStreamLine(line, streamName)
            : (line.length ? [{stream: streamName, kind: streamName === 'stderr' ? 'stderr' : 'text', text: line}] : []);
          for (const entry of formatted) this._pushLog(job, entry);
        }
      });
      readable.on('end', () => {
        if (buf.trim()) {
          const formatted = useStreamJson
            ? formatStreamLine(buf, streamName)
            : [{stream: streamName, kind: streamName === 'stderr' ? 'stderr' : 'text', text: buf}];
          for (const entry of formatted) this._pushLog(job, entry);
        }
        buf = '';
      });
    };

    attachLineReader(child.stdout, 'stdout');
    attachLineReader(child.stderr, 'stderr');

    child.on('error', (err) => {
      this._pushLog(job, {stream: 'stderr', kind: 'error', text: `✖ Không thể chạy tiến trình: ${err.message}`});
      if (job.status === 'running') {
        job.status = 'error';
        job.exitCode = -1;
        job.endedAt = new Date().toISOString();
      }
      this.children.delete(id);
      this._persist();
      this._emitStatus(job);
      this.emitter.emit(`job:${id}`, {type: 'done', job: this.summarize(job)});
    });

    child.on('close', (code, signal) => {
      this.children.delete(id);
      if (job.status === 'running') {
        job.status = signal ? 'stopped' : code === 0 ? 'done' : 'error';
      }
      job.exitCode = code;
      job.endedAt = new Date().toISOString();
      this._pushLog(job, {
        stream: code === 0 ? 'stdout' : 'stderr',
        kind: code === 0 ? 'result' : 'error',
        text: signal
          ? `⏹ Đã dừng (${signal})`
          : code === 0
            ? '✔ Tiến trình skill đã hoàn tất (exit 0).'
            : `✖ Tiến trình skill kết thúc với mã lỗi ${code}.`,
      });
      this._persist();
      this._emitStatus(job);
      this.emitter.emit(`job:${id}`, {type: 'done', job: this.summarize(job)});
    });

    return this.summarize(job);
  }

  stopJob(id) {
    const job = this.jobs.get(id);
    if (!job) return null;
    const child = this.children.get(id);
    if (child && !child.killed) {
      job.status = 'stopped';
      this._pushLog(job, {stream: 'stderr', kind: 'system', text: '⏹ Đang gửi tín hiệu dừng (SIGTERM)…'});
      this._emitStatus(job);
      try {
        child.kill('SIGTERM');
      } catch {
        // Ignore if already exited
      }
      const killTimer = setTimeout(() => {
        if (this.children.has(id)) {
          try {
            child.kill('SIGKILL');
          } catch {
            // Ignore
          }
        }
      }, 4000);
      killTimer.unref();
    }
    return this.summarize(job);
  }

  stopAll() {
    for (const id of [...this.children.keys()]) {
      this.stopJob(id);
    }
  }
}
