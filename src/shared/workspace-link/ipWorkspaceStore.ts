import { create } from 'zustand';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { useStudioStore } from '../shell/studioStore';
import { useStudioAiStore } from '../ai/studioAiStore';

export interface IpWorkspaceBundle {
  rootDir: string;
  projectName: string;
  novelDir: string | null;
  gameDir: string | null;
  docDir: string | null;
  crossRefEnabled: boolean;
  updatedAt: string;
}

export interface NovelEntitySummary {
  id: string;
  kind: string;
  name: string;
  relPath: string;
  summary: string;
  tags: string[];
  mtimeMs: number;
}

export interface NovelSearchHit {
  id: string;
  kind: string;
  name: string;
  relPath: string;
  snippet: string;
  score: number;
}

export interface PendingDocMount {
  dirPath: string | null;
  label: string;
  demoFile?: string;
  nonce: number;
}

export const IP_WORKSPACE_STORAGE_KEY = 'koka_studio_ip_workspace_v1';
export const DEMO_BUNDLE_ROOT = '__demo__/zhishanggang';

/** 《纸上港》同 IP 联动示范审稿路径元数据 */
export const DEMO_REVIEW_PATHS = {
  projectName: '纸上港 · 同 IP 联动示范包',
  rootDir: DEMO_BUNDLE_ROOT,
  novelDir: `${DEMO_BUNDLE_ROOT}/world-novel`,
  gameDir: `${DEMO_BUNDLE_ROOT}/game-design`,
  docDir: `${DEMO_BUNDLE_ROOT}/docs-review`,
  gameExportDemoFile: '01-批注审稿示范.md',
  novelVaultDemoFile: '02-世界观设定初稿.md'
} as const;

const DEMO_BASE_MTIME = 1766400000000;

/** 《纸上港》同 IP 跨页联动内置 6 条精选示范实体 */
export const DEMO_NOVEL_ENTITIES: NovelEntitySummary[] = [
  {
    id: 'demo-char-linshen',
    kind: 'character',
    name: '林深',
    relPath: 'characters/林深.md',
    summary: '见习星图勘测员，随身携带一枚破损的铜质潮汐罗盘，因星蓝墨水失窃案卷入裂谷调查。',
    tags: ['主角', '编年史司', '星图师'],
    mtimeMs: DEMO_BASE_MTIME + 6000
  },
  {
    id: 'demo-char-shenyan',
    kind: 'character',
    name: '沈砚',
    relPath: 'characters/沈砚.md',
    summary: '编年史司司录官，掌管书院穹顶古星图档案库，表面克制保守却暗中追踪第一次星陨真相。',
    tags: ['角色', '编年史司', '秩序派'],
    mtimeMs: DEMO_BASE_MTIME + 5000
  },
  {
    id: 'demo-world-zhishanggang',
    kind: 'world',
    name: '纸上港',
    relPath: 'world/纸上港.md',
    summary: '坐落于内海裂谷东岸的七阶岩台港城，上层为书院穹顶，下层为铸墨码头，由悬索蒸汽轨道相连。',
    tags: ['地点', '世界观', '核心舞台'],
    mtimeMs: DEMO_BASE_MTIME + 4000
  },
  {
    id: 'demo-world-xinglanmo',
    kind: 'world',
    name: '星蓝墨水',
    relPath: 'world/星蓝墨水.md',
    summary: '铸墨码头由海底磷矿提炼的耐潮发光墨水，既用于绘制航海星图，也是驱动机关铭文的核心耗材。',
    tags: ['设定', '关键道具', '资源'],
    mtimeMs: DEMO_BASE_MTIME + 3000
  },
  {
    id: 'demo-event-chaoxizhiye',
    kind: 'event',
    name: '潮汐之夜',
    relPath: 'timeline/潮汐之夜.md',
    summary: '每隔七年爆发的裂谷大潮异象，海水倒灌下层码头并唤醒沉眠遗迹，是第一卷核心冲突导火索。',
    tags: ['关键事件', '时间线', '第一卷'],
    mtimeMs: DEMO_BASE_MTIME + 2000
  },
  {
    id: 'demo-chapter-01',
    kind: 'chapter',
    name: '雾起铸墨码头',
    relPath: 'chapters/01-雾起铸墨码头.md',
    summary: '第一卷开篇章节：林深在浓雾弥漫的铸墨码头交接星蓝墨水货箱，目击蒸汽轨道紧急封锁。',
    tags: ['章节', '第一卷', '开篇'],
    mtimeMs: DEMO_BASE_MTIME + 1000
  }
];

const KIND_LABELS: Record<string, string> = {
  character: '角色',
  characters: '角色',
  world: '世界观',
  worldbuilding: '世界观',
  lore: '世界观',
  country: '国家/势力',
  location: '地点',
  event: '事件',
  timeline: '事件',
  chapter: '章节',
  draft: '章节',
  note: '设定笔记',
  item: '道具',
  faction: '势力',
  other: '设定'
};

export function getNovelEntityKindLabel(kind: string): string {
  const key = kind.trim().toLowerCase();
  return KIND_LABELS[key] || (kind.trim() || '设定');
}

export function isDemoIpPath(path?: string | null): boolean {
  return Boolean(path && path.startsWith('__demo__/'));
}

export function isDemoIpBundle(bundle?: IpWorkspaceBundle | null): boolean {
  return Boolean(bundle && isDemoIpPath(bundle.rootDir));
}

export function joinSubPath(baseDir: string, subDir: string): string {
  const trimmed = baseDir.replace(/[\\/]+$/, '');
  const cleanSub = subDir.replace(/^[\\/]+/, '');
  const sep = trimmed.includes('\\') ? '\\' : '/';
  return `${trimmed}${sep}${cleanSub}`;
}

export function findNovelEntityByName(
  entities: NovelEntitySummary[],
  name: string
): NovelEntitySummary | undefined {
  const trimmed = name.trim();
  if (!trimmed) return undefined;
  const exact = entities.find(e => e.name === trimmed);
  if (exact) return exact;
  const lower = trimmed.toLowerCase();
  return entities.find(e => e.name.trim().toLowerCase() === lower);
}

function folderBasename(dirPath: string): string {
  const cleaned = dirPath.replace(/[\\/]+$/, '');
  const parts = cleaned.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || '未命名同 IP 项目';
}

function normalizeBundle(raw: unknown): IpWorkspaceBundle | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const rootDir = String(obj.rootDir ?? obj.root_dir ?? '').trim();
  if (!rootDir) return null;
  const projectName = String(obj.projectName ?? obj.project_name ?? '').trim() || folderBasename(rootDir);
  const toNullableStr = (v: unknown): string | null =>
    typeof v === 'string' && v.trim() ? v.trim() : null;
  return {
    rootDir,
    projectName,
    novelDir: toNullableStr(obj.novelDir ?? obj.novel_dir),
    gameDir: toNullableStr(obj.gameDir ?? obj.game_dir),
    docDir: toNullableStr(obj.docDir ?? obj.doc_dir),
    crossRefEnabled:
      typeof obj.crossRefEnabled === 'boolean'
        ? obj.crossRefEnabled
        : typeof obj.cross_ref_enabled === 'boolean'
          ? obj.cross_ref_enabled
          : true,
    updatedAt: String(obj.updatedAt ?? obj.updated_at ?? new Date().toISOString())
  };
}

function normalizeEntities(raw: unknown): NovelEntitySummary[] {
  if (!Array.isArray(raw)) return [];
  const out: NovelEntitySummary[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const name = String(obj.name ?? '').trim();
    if (!name) continue;
    const id = String(obj.id ?? name).trim();
    const kind = String(obj.kind ?? 'note').trim() || 'note';
    const relPath = String(obj.relPath ?? obj.rel_path ?? '').trim();
    const summary = String(obj.summary ?? '').trim();
    const tagsRaw = Array.isArray(obj.tags) ? obj.tags : [];
    const tags = tagsRaw.map(t => String(t).trim()).filter(Boolean);
    const mtimeMs = Number(obj.mtimeMs ?? obj.mtime_ms ?? 0) || 0;
    out.push({ id, kind, name, relPath, summary, tags, mtimeMs });
  }
  return out;
}

function normalizeSearchHits(raw: unknown): NovelSearchHit[] {
  if (!Array.isArray(raw)) return [];
  const out: NovelSearchHit[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const name = String(obj.name ?? '').trim();
    if (!name) continue;
    out.push({
      id: String(obj.id ?? name).trim(),
      kind: String(obj.kind ?? 'note').trim() || 'note',
      name,
      relPath: String(obj.relPath ?? obj.rel_path ?? '').trim(),
      snippet: String(obj.snippet ?? '').trim(),
      score: Number(obj.score ?? 0) || 0
    });
  }
  return out;
}

function loadPersistedBundle(): IpWorkspaceBundle | null {
  try {
    const raw = localStorage.getItem(IP_WORKSPACE_STORAGE_KEY);
    if (!raw) return null;
    return normalizeBundle(JSON.parse(raw));
  } catch {
    return null;
  }
}

function savePersistedBundle(bundle: IpWorkspaceBundle | null): void {
  try {
    if (!bundle) {
      localStorage.removeItem(IP_WORKSPACE_STORAGE_KEY);
    } else {
      localStorage.setItem(IP_WORKSPACE_STORAGE_KEY, JSON.stringify(bundle));
    }
  } catch {
    // 浏览器无痕或配额满时忽略
  }
}

/** 内存态中文高召回检索（支持完整子串、多词、分类词及中文字符覆盖度兜底） */
export function searchEntitiesInMemory(
  entities: NovelEntitySummary[],
  query: string,
  limit = 20
): NovelSearchHit[] {
  const safeLimit = Math.max(1, limit);
  const q = query.trim().toLowerCase();
  if (!q) {
    return entities.slice(0, safeLimit).map(e => ({
      id: e.id,
      kind: e.kind,
      name: e.name,
      relPath: e.relPath,
      snippet: e.summary || e.relPath,
      score: 1
    }));
  }

  const tokens = q.split(/\s+/).filter(Boolean);
  const scored: Array<{ hit: NovelSearchHit; mtimeMs: number }> = [];

  for (const entity of entities) {
    const nameLower = entity.name.toLowerCase();
    const kindLabel = getNovelEntityKindLabel(entity.kind).toLowerCase();
    const kindLower = entity.kind.toLowerCase();
    const tagsLower = entity.tags.map(t => t.toLowerCase());
    const summaryLower = entity.summary.toLowerCase();
    const pathLower = entity.relPath.toLowerCase();
    const fullHaystack = `${nameLower} ${kindLabel} ${kindLower} ${tagsLower.join(' ')} ${summaryLower} ${pathLower}`;

    let score = 0;

    if (nameLower === q) score += 120;
    else if (nameLower.startsWith(q)) score += 80;
    else if (nameLower.includes(q)) score += 60;

    if (tagsLower.some(t => t === q)) score += 45;
    else if (tagsLower.some(t => t.includes(q))) score += 30;

    if (kindLabel.includes(q) || kindLower === q) score += 26;
    if (summaryLower.includes(q)) score += 24;
    if (pathLower.includes(q)) score += 12;

    if (tokens.length > 1) {
      let matchedTokens = 0;
      for (const tok of tokens) {
        if (fullHaystack.includes(tok)) {
          matchedTokens += 1;
          score += nameLower.includes(tok) ? 18 : 10;
        }
      }
      if (matchedTokens === tokens.length) {
        score += 20;
      }
    }

    // 中文 / 复合关键词字符覆盖度高召回兜底
    if (score === 0) {
      const compactChars = Array.from(q.replace(/\s+/g, ''));
      if (compactChars.length >= 2) {
        let hitChars = 0;
        for (const ch of compactChars) {
          if (fullHaystack.includes(ch)) hitChars += 1;
        }
        const ratio = hitChars / compactChars.length;
        if (ratio >= 0.6) {
          score += Math.round(ratio * 16);
        }
      }
    }

    if (score > 0) {
      scored.push({
        hit: {
          id: entity.id,
          kind: entity.kind,
          name: entity.name,
          relPath: entity.relPath,
          snippet: entity.summary || entity.relPath,
          score
        },
        mtimeMs: entity.mtimeMs
      });
    }
  }

  scored.sort((a, b) => b.hit.score - a.hit.score || b.mtimeMs - a.mtimeMs);
  return scored.slice(0, safeLimit).map(item => item.hit);
}

let mountNonceCounter = 0;

interface IpWorkspaceStoreState {
  bundle: IpWorkspaceBundle | null;
  novelEntities: NovelEntitySummary[];
  loadingEntities: boolean;
  pendingDocMount: PendingDocMount | null;
  lastJumpNotice: string | null;

  hydrateIpWorkspace: () => Promise<IpWorkspaceBundle | null>;
  pickAndBindIpWorkspace: (createSubdirs?: boolean) => Promise<IpWorkspaceBundle | null>;
  enableDemoIpBundle: () => IpWorkspaceBundle;
  unbindIpWorkspace: () => Promise<void>;
  refreshNovelEntities: (vaultRoot?: string | null) => Promise<NovelEntitySummary[]>;
  searchNovelEntities: (query: string, limit?: number) => Promise<NovelSearchHit[]>;
  jumpToNovelWorkspace: (entityName: string) => void;
  mountInDocWorkspace: (dirPath: string | null, label: string, demoFile?: string) => void;
  consumePendingDocMount: () => void;
  clearJumpNotice: () => void;
}

const initialPersistedBundle = loadPersistedBundle();

export const useIpWorkspaceStore = create<IpWorkspaceStoreState>((set, get) => ({
  bundle: initialPersistedBundle,
  novelEntities: isDemoIpBundle(initialPersistedBundle) ? [...DEMO_NOVEL_ENTITIES] : [],
  loadingEntities: false,
  pendingDocMount: null,
  lastJumpNotice: null,

  hydrateIpWorkspace: async () => {
    const localBundle = loadPersistedBundle();

    if (!isTauri()) {
      if (localBundle) {
        const entities = isDemoIpBundle(localBundle)
          ? [...DEMO_NOVEL_ENTITIES]
          : get().novelEntities.length > 0
            ? get().novelEntities
            : [...DEMO_NOVEL_ENTITIES];
        set({ bundle: localBundle, novelEntities: entities, loadingEntities: false });
        return localBundle;
      }
      set({ bundle: null, novelEntities: [], loadingEntities: false });
      return null;
    }

    try {
      const remoteRaw = await invoke<IpWorkspaceBundle | null>('core_get_ip_workspace');
      const remoteBundle = normalizeBundle(remoteRaw);
      if (remoteBundle) {
        savePersistedBundle(remoteBundle);
        set({ bundle: remoteBundle });
        void useStudioAiStore.getState().syncGatewayPatch({
          ...(remoteBundle.gameDir ? { gameDir: remoteBundle.gameDir } : {}),
          ...(remoteBundle.docDir ? { docDir: remoteBundle.docDir } : {}),
          ...(remoteBundle.novelDir ? { novelDir: remoteBundle.novelDir } : {})
        });
        await get().refreshNovelEntities(remoteBundle.novelDir);
        return remoteBundle;
      }
      // 后端未绑定磁盘同 IP 包时，若本地开启了示范联动包则保留示范体验
      if (isDemoIpBundle(localBundle)) {
        set({ bundle: localBundle, novelEntities: [...DEMO_NOVEL_ENTITIES], loadingEntities: false });
        return localBundle;
      }
      savePersistedBundle(null);
      set({ bundle: null, novelEntities: [], loadingEntities: false });
      return null;
    } catch {
      // 后端尚未就绪时降级读取本地持久化状态
      if (localBundle) {
        set({
          bundle: localBundle,
          novelEntities: isDemoIpBundle(localBundle) ? [...DEMO_NOVEL_ENTITIES] : get().novelEntities,
          loadingEntities: false
        });
        return localBundle;
      }
      return null;
    }
  },

  pickAndBindIpWorkspace: async (createSubdirs = true) => {
    if (!isTauri()) {
      return get().enableDemoIpBundle();
    }
    const pickedDir = await invoke<string | null>('core_pick_ip_workspace_dir');
    if (!pickedDir) return null;

    const projectName = folderBasename(pickedDir);
    const openedRaw = await invoke<IpWorkspaceBundle>('core_open_ip_workspace', {
      rootDir: pickedDir,
      projectName,
      createSubdirs
    });
    const bundle = normalizeBundle(openedRaw);
    if (!bundle) {
      throw new Error('初始化同 IP 项目包返回数据格式无效');
    }
    savePersistedBundle(bundle);
    set({ bundle });

    void useStudioAiStore.getState().syncGatewayPatch({
      ...(bundle.gameDir ? { gameDir: bundle.gameDir } : {}),
      ...(bundle.docDir ? { docDir: bundle.docDir } : {}),
      ...(bundle.novelDir ? { novelDir: bundle.novelDir } : {})
    });

    await get().refreshNovelEntities(bundle.novelDir);
    return bundle;
  },

  enableDemoIpBundle: () => {
    const demoBundle: IpWorkspaceBundle = {
      rootDir: DEMO_REVIEW_PATHS.rootDir,
      projectName: DEMO_REVIEW_PATHS.projectName,
      novelDir: DEMO_REVIEW_PATHS.novelDir,
      gameDir: DEMO_REVIEW_PATHS.gameDir,
      docDir: DEMO_REVIEW_PATHS.docDir,
      crossRefEnabled: true,
      updatedAt: new Date().toISOString()
    };
    savePersistedBundle(demoBundle);
    set({
      bundle: demoBundle,
      novelEntities: [...DEMO_NOVEL_ENTITIES],
      loadingEntities: false
    });
    return demoBundle;
  },

  unbindIpWorkspace: async () => {
    if (isTauri()) {
      try {
        await invoke('core_clear_ip_workspace');
      } catch {
        // 仅解绑配置，不阻断前端恢复独立模式
      }
    }
    savePersistedBundle(null);
    set({
      bundle: null,
      novelEntities: [],
      loadingEntities: false,
      lastJumpNotice: null
    });
  },

  refreshNovelEntities: async (vaultRoot) => {
    const targetRoot = vaultRoot !== undefined ? vaultRoot : get().bundle?.novelDir ?? null;
    if (!targetRoot) {
      set({ novelEntities: [], loadingEntities: false });
      return [];
    }
    if (isDemoIpPath(targetRoot) || !isTauri()) {
      const demoCopy = [...DEMO_NOVEL_ENTITIES];
      set({ novelEntities: demoCopy, loadingEntities: false });
      return demoCopy;
    }
    set({ loadingEntities: true });
    try {
      const raw = await invoke<NovelEntitySummary[]>('novel_list_entities_summary', {
        vaultRoot: targetRoot
      });
      const list = normalizeEntities(raw);
      set({ novelEntities: list, loadingEntities: false });
      return list;
    } catch {
      set({ loadingEntities: false });
      return get().novelEntities;
    }
  },

  searchNovelEntities: async (query, limit = 20) => {
    const trimmed = query.trim();
    const { bundle, novelEntities } = get();
    if (isTauri() && bundle?.novelDir && !isDemoIpPath(bundle.novelDir) && trimmed) {
      try {
        const raw = await invoke<NovelSearchHit[]>('novel_fast_search', {
          vaultRoot: bundle.novelDir,
          query: trimmed,
          limit
        });
        const hits = normalizeSearchHits(raw);
        if (hits.length > 0) {
          return hits;
        }
      } catch {
        // FTS 检索不可用时无缝回退至内存高召回检索
      }
    }
    return searchEntitiesInMemory(novelEntities, trimmed, limit);
  },

  jumpToNovelWorkspace: (entityName) => {
    const cleanName = entityName.trim().replace(/^@novel:/, '').trim();
    if (!cleanName) return;
    const matched = findNovelEntityByName(get().novelEntities, cleanName);
    const kindTag = matched ? `[${getNovelEntityKindLabel(matched.kind)}] ` : '';
    useStudioStore.getState().switchWorkspace('novel');
    set({
      lastJumpNotice: `已通过 @novel:${cleanName} 跳转至「小说创作」查看 ${kindTag}${cleanName}`
    });
  },

  mountInDocWorkspace: (dirPath, label, demoFile) => {
    mountNonceCounter += 1;
    set({
      pendingDocMount: {
        dirPath,
        label,
        demoFile,
        nonce: Date.now() * 1000 + mountNonceCounter
      }
    });
    useStudioStore.getState().switchWorkspace('doc');
  },

  consumePendingDocMount: () => {
    set({ pendingDocMount: null });
  },

  clearJumpNotice: () => {
    set({ lastJumpNotice: null });
  }
}));
