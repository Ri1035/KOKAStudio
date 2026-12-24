/**
 * 文档批注工作台崩溃恢复草稿管理器。
 *
 * 当用户编辑正文或修改批注尚未落盘时，实时将草稿保存在本地 localStorage；
 * 正常保存落盘或切出已保存文档时立即清理。
 * 若应用意外崩溃/强退，下次打开同一文档（且磁盘文件未比草稿更新）时自动提示一键恢复。
 */

const DOC_CRASH_DRAFT_STORAGE_KEY = 'kokastudio.doc.crash_drafts.v1';
const MAX_STORED_DRAFTS = 12;

export interface DocCrashDraft {
  key: string;
  rootDir: string | null;
  relPath: string;
  baseMtimeMs: number;
  content: string;
  updatedAt: number;
}

export function buildDocDraftKey(rootDir: string | null, relPath: string): string {
  const normalizedRoot = (rootDir ?? '__demo__').trim().replace(/[\\/]+$/, '').replace(/\\/g, '/').toLowerCase();
  const normalizedRel = relPath.trim().replace(/\\/g, '/');
  return `${normalizedRoot}::${normalizedRel}`;
}

function readAllDraftMap(): Record<string, DocCrashDraft> {
  try {
    const raw = localStorage.getItem(DOC_CRASH_DRAFT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, DocCrashDraft>;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed;
  } catch {
    return {};
  }
}

function writeAllDraftMap(map: Record<string, DocCrashDraft>): void {
  try {
    const entries = Object.values(map)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, MAX_STORED_DRAFTS);
    const trimmed: Record<string, DocCrashDraft> = {};
    for (const item of entries) {
      trimmed[item.key] = item;
    }
    localStorage.setItem(DOC_CRASH_DRAFT_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // 本地存储配额满或无痕模式时安全跳过
  }
}

export function saveDocCrashDraft(
  rootDir: string | null,
  relPath: string,
  content: string,
  baseMtimeMs: number
): void {
  const key = buildDocDraftKey(rootDir, relPath);
  const map = readAllDraftMap();
  map[key] = {
    key,
    rootDir,
    relPath,
    baseMtimeMs,
    content,
    updatedAt: Date.now()
  };
  writeAllDraftMap(map);
}

export function getDocCrashDraft(rootDir: string | null, relPath: string): DocCrashDraft | null {
  const key = buildDocDraftKey(rootDir, relPath);
  const map = readAllDraftMap();
  return map[key] ?? null;
}

export function clearDocCrashDraft(rootDir: string | null, relPath: string): void {
  const key = buildDocDraftKey(rootDir, relPath);
  const map = readAllDraftMap();
  if (key in map) {
    delete map[key];
    writeAllDraftMap(map);
  }
}

export function listDocCrashDrafts(): DocCrashDraft[] {
  return Object.values(readAllDraftMap()).sort((a, b) => b.updatedAt - a.updatedAt);
}

export function clearAllDocCrashDrafts(): void {
  try {
    localStorage.removeItem(DOC_CRASH_DRAFT_STORAGE_KEY);
  } catch {
    // 忽略
  }
}
