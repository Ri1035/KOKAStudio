import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SELF_REL = path.normalize('scripts/verify-clean.mjs');

const IGNORE_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'target',
  '.snapshots'
]);

const TEXT_EXTS = new Set([
  '.ts', '.tsx', '.js', '.mjs', '.cjs', '.rs', '.json', '.toml', '.md', '.css', '.html'
]);

// 动态拼装敏感检测规则，避免脚本扫描其它文件或误触
const FORBIDDEN_PATTERNS = [
  {
    name: 'GitHub 明文个人访问令牌',
    regex: new RegExp('ghp' + '_[A-Za-z0-9]{20,}')
  },
  {
    name: 'GitHub Fine-grained 明文令牌',
    regex: new RegExp('github_pat' + '_[A-Za-z0-9_]{20,}')
  },
  {
    name: 'AI 生成水印标识（中文）',
    regex: new RegExp('由\\s*AI\\s*生成|AI\\s*自动生成')
  },
  {
    name: 'AI 生成水印或提交署名（英文）',
    regex: new RegExp('Generated\\s+by\\s+(Claude|ChatGPT|Copilot|Cursor|Antigravity|Gemini)|Co-Authored-By:\\s*(Claude|ChatGPT|Copilot|Cursor|Antigravity|Gemini)', 'i')
  },
  {
    name: 'GPL mdhouse 运行时代码引入（仅检查代码文件）',
    codeOnly: true,
    regex: new RegExp('from\\s+[\'"]mdhouse|require\\([\'"]mdhouse|mdhouse-overlay')
  }
];

const TWO_PART_VER_RE = /^v\d+\.[0-9]$/;
const THREE_PART_HEADING_RE = /^##\s+v?\d+\.\d+\.\d+/m;
const OVERFLOW_MINOR_HEADING_RE = /^##\s+v?\d+\.[1-9]\d+\b/m;

const errors = [];

// 1. 校验 version.json 与两段版本号（逢 10 进 1：次版本号只能是 0..9 的单个数字）
const versionJsonPath = path.join(ROOT, 'version.json');
if (!fs.existsSync(versionJsonPath)) {
  errors.push('缺少 version.json 版本清单文件');
} else {
  try {
    const verObj = JSON.parse(fs.readFileSync(versionJsonPath, 'utf8'));
    if (!TWO_PART_VER_RE.test(verObj.version || '')) {
      errors.push(`version.json 版本号 "${verObj.version}" 不符合两段式逢 10 进 1 规范（示例：v1.0 ~ v1.9 -> v2.0）`);
    }
  } catch (err) {
    errors.push(`version.json 解析失败: ${err.message}`);
  }
}

// 2. 校验 CHANGELOG.md 与 docs/WORKLOG.md 存在性及版本号标题规范
const changelogPath = path.join(ROOT, 'CHANGELOG.md');
if (!fs.existsSync(changelogPath)) {
  errors.push('缺少 CHANGELOG.md 更新日志文件');
} else {
  const cl = fs.readFileSync(changelogPath, 'utf8');
  if (THREE_PART_HEADING_RE.test(cl)) {
    errors.push('CHANGELOG.md 中检测到禁止出现的三段式版本标题（如 v1.0.0）');
  }
  if (OVERFLOW_MINOR_HEADING_RE.test(cl)) {
    errors.push('CHANGELOG.md 中检测到未逢 10 进 1 的版本号标题（如 v1.10）');
  }
}

const worklogPath = path.join(ROOT, 'docs', 'WORKLOG.md');
if (!fs.existsSync(worklogPath)) {
  errors.push('缺少 docs/WORKLOG.md 工程执行日志文件');
}

// 3. 递归扫描全仓文本文件：无水印、无明文 Token、无 mdhouse GPL 代码
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
      continue;
    }
    const ext = path.extname(entry.name).toLowerCase();
    if (!TEXT_EXTS.has(ext)) continue;
    const rel = path.normalize(path.relative(ROOT, full));
    if (rel === SELF_REL) continue;
    // 跳过规划文档中专门讨论禁止水印的说明段落，但依然严格扫描明文 Token
    const isCode = ['.ts', '.tsx', '.js', '.mjs', '.cjs', '.rs', '.html', '.css'].includes(ext);
    const content = fs.readFileSync(full, 'utf8');

    for (const rule of FORBIDDEN_PATTERNS) {
      if (rule.codeOnly && !isCode) continue;
      if (!isCode && rule.name.startsWith('AI 生成水印')) continue;
      const m = rule.regex.exec(content);
      if (m) {
        errors.push(`[${rel}] 命中禁令「${rule.name}」: "${m[0]}"`);
      }
    }
  }
}

walk(ROOT);

if (errors.length > 0) {
  console.error('✖ KOKAStudio 合规与版本检查未通过：');
  for (const e of errors) {
    console.error(`  - ${e}`);
  }
  process.exit(1);
}

const ver = JSON.parse(fs.readFileSync(versionJsonPath, 'utf8')).version;
console.log(`✔ KOKAStudio 合规校验通过（当前版本: ${ver}，两段式逢10进1、无AI水印、无明文凭证、无GPL代码污染）`);
