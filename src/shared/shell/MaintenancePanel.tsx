import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  FolderOpen,
  HardDriveDownload,
  History,
  Info,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2
} from 'lucide-react';
import type { WorkspaceId } from '../constants';
import {
  clearAllDocCrashDrafts,
  listDocCrashDrafts
} from '../../workspaces/doc/core/docCrashRecovery';
import {
  clearRecoveryDraft as clearGameRecoveryDraft,
  hasRecoveryDraft as hasGameRecoveryDraft
} from '../../workspaces/game/hooks/useAutoSave';
import { useStudioStore } from './studioStore';

export interface HealthIssueItem {
  id: string;
  workspace: WorkspaceId;
  category: string;
  severity: 'error' | 'warning' | 'info' | string;
  title: string;
  detail: string;
  relPath?: string;
  sourcePath?: string;
  sizeBytes?: number;
  reclaimable: boolean;
}

export interface WorkspaceAuditSummaryItem {
  workspace: WorkspaceId;
  rootDir?: string;
  scanned: boolean;
  fileCount: number;
  totalBytes: number;
  issueCount: number;
  reclaimableCount: number;
  reclaimableBytes: number;
}

export interface HealthAuditReportData {
  auditedAtMs: number;
  summaries: WorkspaceAuditSummaryItem[];
  issues: HealthIssueItem[];
  totalIssues: number;
  reclaimableCount: number;
  reclaimableBytes: number;
}

export interface CleanOrphansResultData {
  movedCount: number;
  reclaimedBytes: number;
  trashDir: string;
  skipped: string[];
}

export interface BackupDiffStatsData {
  baseBackupFile?: string;
  added: number;
  modified: number;
  removed: number;
  unchanged: number;
}

export interface BackupEntryData {
  fileName: string;
  filePath: string;
  archiveBytes: number;
  workspace: WorkspaceId;
  sourceDir: string;
  label: string;
  createdAtMs: number;
  fileCount: number;
  totalRawBytes: number;
  diff: BackupDiffStatsData;
}

export interface BackupRestoreResultData {
  restoredFiles: number;
  targetDir: string;
  safetyBackupFile?: string;
}

interface MaintenancePanelProps {
  onFeedback: (kind: 'ok' | 'err', text: string) => void;
}

const WORKSPACE_LABELS: Record<WorkspaceId, string> = {
  game: '游戏构建',
  doc: '文档批注',
  novel: '小说创作'
};

const CATEGORY_LABELS: Record<string, string> = {
  broken_portal: '失效传送门',
  missing_image: '缺失图片/附件',
  missing_table: '失效外部表',
  broken_wikilink: '小说断链',
  orphan_asset: '孤立附件',
  invalid_json: '文件格式异常'
};

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function evaluateBackupReminder(
  lastBackupAtMs: number | undefined,
  reminderDays: number,
  nowMs: number = Date.now()
): { due: boolean; daysSinceLast: number | null; text: string } {
  if (!reminderDays || reminderDays <= 0) {
    return { due: false, daysSinceLast: null, text: '已关闭定期备份提醒' };
  }
  if (!lastBackupAtMs || lastBackupAtMs <= 0) {
    return {
      due: true,
      daysSinceLast: null,
      text: `尚未创建本地 ZIP 备份（提醒周期：每 ${reminderDays} 天）`
    };
  }
  const diffMs = Math.max(0, nowMs - lastBackupAtMs);
  const days = Math.floor(diffMs / (24 * 60 * 60 * 1000));
  if (days >= reminderDays) {
    return {
      due: true,
      daysSinceLast: days,
      text: `距上次备份已过 ${days} 天（超过 ${reminderDays} 天周期，建议立即增量备份）`
    };
  }
  return {
    due: false,
    daysSinceLast: days,
    text:
      days === 0
        ? `今日已完成备份（提醒周期：每 ${reminderDays} 天）`
        : `上次备份距今 ${days} 天（提醒周期：每 ${reminderDays} 天）`
  };
}

function formatDateTime(ms: number): string {
  try {
    return new Date(ms).toLocaleString('zh-CN', {
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return String(ms);
  }
}

export const MaintenancePanel: React.FC<MaintenancePanelProps> = ({ onFeedback }) => {
  const storagePaths = useStudioStore(s => s.storagePaths);
  const backupDir = useStudioStore(s => s.backupDir);
  const backupReminderDays = useStudioStore(s => s.backupReminderDays);
  const lastBackupAtMs = useStudioStore(s => s.lastBackupAtMs);
  const pickAndSetBackupDir = useStudioStore(s => s.pickAndSetBackupDir);
  const setBackupDir = useStudioStore(s => s.setBackupDir);
  const setBackupReminderDays = useStudioStore(s => s.setBackupReminderDays);
  const markBackupCompleted = useStudioStore(s => s.markBackupCompleted);

  const desktopRuntime = isTauri();

  // 巡检状态
  const [auditing, setAuditing] = useState(false);
  const [report, setReport] = useState<HealthAuditReportData | null>(null);
  const [filterWs, setFilterWs] = useState<'all' | WorkspaceId>('all');
  const [filterOnlyReclaimable, setFilterOnlyReclaimable] = useState(false);
  const [selectedOrphanIds, setSelectedOrphanIds] = useState<Record<string, boolean>>({});
  const [cleaningOrphans, setCleaningOrphans] = useState(false);

  // 备份与回滚状态
  const [backupTargetWs, setBackupTargetWs] = useState<WorkspaceId>('game');
  const [backupLabel, setBackupLabel] = useState('');
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [backups, setBackups] = useState<BackupEntryData[]>([]);
  const [loadingBackups, setLoadingBackups] = useState(false);
  const [restoringFile, setRestoringFile] = useState<string | null>(null);
  const [pendingConfirmFile, setPendingConfirmFile] = useState<string | null>(null);

  // 崩溃草稿刷新计数
  const [draftTick, setDraftTick] = useState(0);
  void draftTick;

  const effectiveBackupDir = backupDir || `${storagePaths.storageRootDir}\\.koka_backups`;
  const reminder = useMemo(
    () => evaluateBackupReminder(lastBackupAtMs, backupReminderDays),
    [lastBackupAtMs, backupReminderDays]
  );

  const refreshBackupList = useCallback(async () => {
    if (!desktopRuntime) return;
    setLoadingBackups(true);
    try {
      const list = await invoke<BackupEntryData[]>('core_list_studio_backups', {
        backupDir: backupDir ?? null
      });
      setBackups(Array.isArray(list) ? list : []);
    } catch (err) {
      onFeedback('err', `读取历史备份列表失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setLoadingBackups(false);
    }
  }, [backupDir, desktopRuntime, onFeedback]);

  useEffect(() => {
    void refreshBackupList();
  }, [refreshBackupList]);

  const handleRunAudit = async () => {
    if (!desktopRuntime) {
      onFeedback('err', '本地磁盘健康巡检仅在桌面端应用中执行。');
      return;
    }
    setAuditing(true);
    try {
      const res = await invoke<HealthAuditReportData>('core_run_health_audit', {
        request: {}
      });
      setReport(res);
      const nextSelected: Record<string, boolean> = {};
      for (const issue of res.issues) {
        if (issue.reclaimable) {
          nextSelected[issue.id] = true;
        }
      }
      setSelectedOrphanIds(nextSelected);
      onFeedback(
        'ok',
        res.totalIssues === 0
          ? '三工作台全面健康巡检完成：未发现断链、缺失资源或孤立附件，数据状态非常健康。'
          : `巡检完成：共发现 ${res.totalIssues} 条提示，其中 ${res.reclaimableCount} 项孤立附件可安全回收（${formatBytesCompact(res.reclaimableBytes)}）。`
      );
    } catch (err) {
      onFeedback('err', `执行健康巡检失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setAuditing(false);
    }
  };

  const handleCleanSelectedOrphans = async () => {
    if (!desktopRuntime || !report) return;
    const chosen = report.issues.filter(i => i.reclaimable && i.relPath && selectedOrphanIds[i.id]);
    if (chosen.length === 0) {
      onFeedback('err', '请先勾选至少一项可回收的孤立附件。');
      return;
    }

    setCleaningOrphans(true);
    try {
      // 按工作台分组回收
      const grouped = new Map<WorkspaceId, string[]>();
      for (const item of chosen) {
        if (!item.relPath) continue;
        const list = grouped.get(item.workspace) ?? [];
        list.push(item.relPath);
        grouped.set(item.workspace, list);
      }

      let totalMoved = 0;
      let totalBytes = 0;
      const trashDirs: string[] = [];

      for (const [ws, relPaths] of grouped.entries()) {
        const summary = report.summaries.find(s => s.workspace === ws);
        const rootDir = summary?.rootDir;
        if (!rootDir) continue;
        const res = await invoke<CleanOrphansResultData>('core_clean_orphan_assets', {
          request: {
            workspace: ws,
            rootDir,
            relPaths
          }
        });
        totalMoved += res.movedCount;
        totalBytes += res.reclaimedBytes;
        if (res.movedCount > 0) {
          trashDirs.push(res.trashDir);
        }
      }

      onFeedback(
        'ok',
        `已安全将 ${totalMoved} 个孤立附件（${formatBytesCompact(totalBytes)}）移至回收区${
          trashDirs[0] ? `：${trashDirs[0]}` : ''
        }（未执行硬删除，随时可取回）。`
      );
      await handleRunAudit();
    } catch (err) {
      onFeedback('err', `安全回收孤立附件失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setCleaningOrphans(false);
    }
  };

  const resolveSourceDirForWorkspace = (ws: WorkspaceId): string => {
    const audited = report?.summaries.find(s => s.workspace === ws && s.scanned)?.rootDir;
    if (audited) return audited;
    if (ws === 'game') return storagePaths.gameDir;
    if (ws === 'doc') return storagePaths.docDir;
    return storagePaths.novelDir;
  };

  const handleCreateBackup = async () => {
    if (!desktopRuntime) {
      onFeedback('err', '本地增量 ZIP 备份仅在桌面端应用中执行。');
      return;
    }
    const sourceDir = resolveSourceDirForWorkspace(backupTargetWs);
    setCreatingBackup(true);
    try {
      const entry = await invoke<BackupEntryData>('core_create_studio_backup', {
        request: {
          workspace: backupTargetWs,
          sourceDir,
          backupDir: backupDir ?? '',
          label: backupLabel.trim() || `${WORKSPACE_LABELS[backupTargetWs]}增量备份`
        }
      });
      setBackupLabel('');
      markBackupCompleted(entry.createdAtMs);
      await refreshBackupList();
      onFeedback(
        'ok',
        `备份完成：${entry.fileName}（共 ${entry.fileCount} 文件，压缩后 ${formatBytesCompact(
          entry.archiveBytes
        )}；相对上次 +${entry.diff.added} / ~${entry.diff.modified} / -${entry.diff.removed}）。`
      );
    } catch (err) {
      onFeedback('err', `创建本地备份失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleRestoreBackup = async (entry: BackupEntryData) => {
    if (!desktopRuntime) return;
    setRestoringFile(entry.filePath);
    setPendingConfirmFile(null);
    try {
      const targetDir = entry.sourceDir || resolveSourceDirForWorkspace(entry.workspace);
      const res = await invoke<BackupRestoreResultData>('core_restore_studio_backup', {
        request: {
          backupFile: entry.filePath,
          targetDir,
          safetyBackupDir: backupDir ?? null
        }
      });
      await refreshBackupList();
      onFeedback(
        'ok',
        `已安全回滚 ${res.restoredFiles} 个文件至 ${res.targetDir}${
          res.safetyBackupFile ? `，并已自动留存回滚前保护快照：${res.safetyBackupFile}` : ''
        }`
      );
    } catch (err) {
      onFeedback('err', `回滚备份失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setRestoringFile(null);
    }
  };

  const handleOpenBackupFolder = async () => {
    if (!desktopRuntime) {
      onFeedback('err', '仅桌面端支持打开本地备份文件夹。');
      return;
    }
    try {
      const opened = await invoke<string>('core_open_backup_dir', {
        backupDir: backupDir ?? null
      });
      onFeedback('ok', `已在系统资源管理器打开备份目录：${opened}`);
    } catch (err) {
      onFeedback('err', `打开备份目录失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const filteredIssues = useMemo(() => {
    if (!report) return [];
    return report.issues.filter(item => {
      if (filterWs !== 'all' && item.workspace !== filterWs) return false;
      if (filterOnlyReclaimable && !item.reclaimable) return false;
      return true;
    });
  }, [report, filterWs, filterOnlyReclaimable]);

  const selectedOrphanCount = useMemo(() => {
    if (!report) return 0;
    return report.issues.filter(i => i.reclaimable && selectedOrphanIds[i.id]).length;
  }, [report, selectedOrphanIds]);

  const gameHasDraft = hasGameRecoveryDraft();
  const docDrafts = listDocCrashDrafts();

  return (
    <div data-testid="studio-maintenance-panel" className="space-y-5">
      {/* 模块一：统一本地数据健康巡检与孤立附件安全回收 */}
      <div
        className="p-4 rounded-xl border space-y-3.5"
        style={{
          backgroundColor: 'var(--koka-bg-canvas)',
          borderColor: 'var(--koka-border)'
        }}
      >
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <div className="font-bold text-sm flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" style={{ color: 'var(--koka-accent)' }} />
              <span>统一本地数据健康巡检</span>
            </div>
            <p className="text-[11px] mt-0.5" style={{ color: 'var(--koka-text-muted)' }}>
              一次扫描游戏构建（失效传送门/缺图/缺外部表）、文档批注（失效图）与小说创作（断链/缺附件），精准检出孤立附件并安全移入可恢复回收区。
            </p>
          </div>
          <button
            type="button"
            data-testid="run-health-audit-btn"
            disabled={auditing}
            onClick={() => void handleRunAudit()}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 disabled:opacity-50 shrink-0"
            style={{ backgroundColor: 'var(--koka-accent)' }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${auditing ? 'animate-spin' : ''}`} />
            <span>{auditing ? '正在巡检...' : '立即全面巡检'}</span>
          </button>
        </div>

        {/* 三工作台摘要卡片 */}
        {report && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {report.summaries.map(sum => (
                <div
                  key={sum.workspace}
                  className="p-3 rounded-xl border space-y-1"
                  style={{
                    backgroundColor: 'var(--koka-bg-surface)',
                    borderColor:
                      sum.issueCount > 0 ? 'rgba(245, 158, 11, 0.4)' : 'var(--koka-border)'
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs">{WORKSPACE_LABELS[sum.workspace]}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                        !sum.scanned
                          ? 'bg-slate-500/15 text-slate-400'
                          : sum.issueCount === 0
                            ? 'bg-emerald-500/15 text-emerald-500 dark:text-emerald-300'
                            : 'bg-amber-500/15 text-amber-500 dark:text-amber-300'
                      }`}
                    >
                      {!sum.scanned
                        ? '目录未初始化'
                        : sum.issueCount === 0
                          ? '健康无异常'
                          : `${sum.issueCount} 项提示`}
                    </span>
                  </div>
                  <div className="text-[10.5px]" style={{ color: 'var(--koka-text-muted)' }}>
                    文件 {sum.fileCount} 个 · 共 {formatBytesCompact(sum.totalBytes)}
                  </div>
                  <div className="text-[10px] truncate font-mono" style={{ color: 'var(--koka-text-faint)' }} title={sum.rootDir || ''}>
                    {sum.rootDir || '未绑定目录'}
                  </div>
                </div>
              ))}
            </div>

            {/* 筛选与孤立附件回收栏 */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                {(['all', 'game', 'doc', 'novel'] as const).map(key => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilterWs(key)}
                    className="px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer"
                    style={{
                      backgroundColor:
                        filterWs === key ? 'var(--koka-accent-soft)' : 'var(--koka-bg-surface)',
                      borderColor:
                        filterWs === key ? 'var(--koka-accent)' : 'var(--koka-border-strong)',
                      color:
                        filterWs === key ? 'var(--koka-accent-text)' : 'var(--koka-text-muted)'
                    }}
                  >
                    {key === 'all' ? `全部 (${report.totalIssues})` : WORKSPACE_LABELS[key]}
                  </button>
                ))}
                <label className="inline-flex items-center gap-1 text-[11px] ml-1 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={filterOnlyReclaimable}
                    onChange={e => setFilterOnlyReclaimable(e.target.checked)}
                  />
                  <span>仅看可回收孤立附件 ({report.reclaimableCount})</span>
                </label>
              </div>

              {report.reclaimableCount > 0 && (
                <button
                  type="button"
                  data-testid="clean-orphans-btn"
                  disabled={cleaningOrphans || selectedOrphanCount === 0}
                  onClick={() => void handleCleanSelectedOrphans()}
                  className="px-3 py-1 rounded-lg border border-amber-500/45 bg-amber-500/12 text-amber-600 dark:text-amber-300 text-[11px] font-semibold inline-flex items-center gap-1.5 hover:bg-amber-500/20 cursor-pointer disabled:opacity-45"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>
                    {cleaningOrphans
                      ? '正在安全移入回收区...'
                      : `安全回收所选孤立附件 (${selectedOrphanCount})`}
                  </span>
                </button>
              )}
            </div>

            {/* 问题明细 */}
            {filteredIssues.length === 0 ? (
              <div
                className="p-4 rounded-xl border flex items-center gap-2 text-xs text-emerald-500 dark:text-emerald-300"
                style={{
                  backgroundColor: 'var(--koka-bg-surface)',
                  borderColor: 'rgba(16, 185, 129, 0.35)'
                }}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>当前筛选范围内未检出任何异常项或孤立附件。</span>
              </div>
            ) : (
              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {filteredIssues.map(issue => (
                  <div
                    key={issue.id}
                    className="p-2.5 rounded-lg border flex items-start gap-2.5 text-[11px]"
                    style={{
                      backgroundColor: 'var(--koka-bg-surface)',
                      borderColor: 'var(--koka-border)'
                    }}
                  >
                    {issue.reclaimable ? (
                      <input
                        type="checkbox"
                        className="mt-0.5 cursor-pointer"
                        checked={Boolean(selectedOrphanIds[issue.id])}
                        onChange={e =>
                          setSelectedOrphanIds(prev => ({
                            ...prev,
                            [issue.id]: e.target.checked
                          }))
                        }
                      />
                    ) : issue.severity === 'error' ? (
                      <ShieldAlert className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                    ) : issue.severity === 'warning' ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                    ) : (
                      <Info className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
                    )}

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className="text-[10px] px-1.5 py-0 rounded font-medium"
                          style={{
                            backgroundColor: 'var(--koka-accent-soft)',
                            color: 'var(--koka-accent-text)'
                          }}
                        >
                          {WORKSPACE_LABELS[issue.workspace]}
                        </span>
                        <span
                          className="text-[10px] px-1.5 py-0 rounded border"
                          style={{
                            borderColor: 'var(--koka-border-strong)',
                            color: 'var(--koka-text-muted)'
                          }}
                        >
                          {CATEGORY_LABELS[issue.category] ?? issue.category}
                        </span>
                        <span className="font-semibold">{issue.title}</span>
                        {typeof issue.sizeBytes === 'number' && (
                          <span className="font-mono text-[10px]" style={{ color: 'var(--koka-text-faint)' }}>
                            ({formatBytesCompact(issue.sizeBytes)})
                          </span>
                        )}
                      </div>
                      <div style={{ color: 'var(--koka-text-muted)' }}>{issue.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* 模块二：本地增量压缩 ZIP 备份与一键安全回滚 */}
      <div
        className="p-4 rounded-xl border space-y-3.5"
        style={{
          backgroundColor: 'var(--koka-bg-canvas)',
          borderColor: 'var(--koka-border)'
        }}
      >
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <div className="font-bold text-sm flex items-center gap-1.5">
              <Archive className="w-4 h-4" style={{ color: 'var(--koka-accent)' }} />
              <span>本地增量压缩 ZIP 备份与安全回滚</span>
            </div>
            <p className="text-[11px] mt-0.5" style={{ color: 'var(--koka-text-muted)' }}>
              记录每文件 SHA-256 校验与相对上次备份的新增/修改/删除统计；回滚前强制自动生成保护快照并拦截越界路径。
            </p>
          </div>
          <span
            className={`px-2.5 py-1 rounded-full text-[10.5px] font-semibold border inline-flex items-center gap-1 ${
              reminder.due
                ? 'border-amber-500/40 bg-amber-500/12 text-amber-600 dark:text-amber-300'
                : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-500 dark:text-emerald-300'
            }`}
          >
            <Clock className="w-3 h-3" />
            <span>{reminder.text}</span>
          </span>
        </div>

        {/* 备份目录与定期提醒配置 */}
        <div
          className="p-3 rounded-xl border space-y-2.5"
          style={{
            backgroundColor: 'var(--koka-bg-surface)',
            borderColor: 'var(--koka-border)'
          }}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-semibold">备份存放目录</div>
              <div
                className="text-[10.5px] font-mono truncate mt-0.5"
                style={{ color: 'var(--koka-text-muted)' }}
                title={effectiveBackupDir}
              >
                {effectiveBackupDir}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() =>
                  void pickAndSetBackupDir().then(picked => {
                    if (picked) {
                      onFeedback('ok', `已更新本地备份目录：${picked}`);
                    }
                  })
                }
                className="px-2.5 py-1 rounded-lg border text-[11px] font-medium hover:bg-slate-500/10 cursor-pointer"
                style={{ borderColor: 'var(--koka-border-strong)' }}
              >
                更改目录
              </button>
              {backupDir && (
                <button
                  type="button"
                  onClick={() => {
                    void setBackupDir(undefined);
                    onFeedback('ok', '已恢复默认本地备份目录。');
                  }}
                  className="px-2 py-1 rounded-lg border text-[11px] hover:bg-slate-500/10 cursor-pointer"
                  style={{ borderColor: 'var(--koka-border-strong)' }}
                >
                  恢复默认
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleOpenBackupFolder()}
                className="px-2.5 py-1 rounded-lg border text-[11px] inline-flex items-center gap-1 hover:bg-slate-500/10 cursor-pointer"
                style={{ borderColor: 'var(--koka-border-strong)' }}
              >
                <FolderOpen className="w-3 h-3" />
                <span>打开</span>
              </button>
            </div>
          </div>

          <div
            className="flex items-center justify-between gap-2 pt-2 border-t flex-wrap"
            style={{ borderColor: 'var(--koka-border)' }}
          >
            <span className="text-[11px]" style={{ color: 'var(--koka-text-muted)' }}>
              定期本地备份提醒周期
            </span>
            <div className="flex items-center gap-1.5">
              {[
                { days: 0, label: '关闭' },
                { days: 1, label: '每天' },
                { days: 3, label: '3 天' },
                { days: 7, label: '7 天' },
                { days: 14, label: '14 天' },
                { days: 30, label: '30 天' }
              ].map(opt => (
                <button
                  key={opt.days}
                  type="button"
                  onClick={() => {
                    setBackupReminderDays(opt.days);
                    onFeedback(
                      'ok',
                      opt.days === 0
                        ? '已关闭定期本地备份提醒。'
                        : `已设置本地备份提醒周期为每 ${opt.days} 天。`
                    );
                  }}
                  className="px-2 py-0.5 rounded-md border text-[10.5px] font-medium cursor-pointer"
                  style={{
                    backgroundColor:
                      backupReminderDays === opt.days
                        ? 'var(--koka-accent-soft)'
                        : 'var(--koka-bg-canvas)',
                    borderColor:
                      backupReminderDays === opt.days
                        ? 'var(--koka-accent)'
                        : 'var(--koka-border-strong)',
                    color:
                      backupReminderDays === opt.days
                        ? 'var(--koka-accent-text)'
                        : 'var(--koka-text-muted)'
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 创建备份表单 */}
        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={backupTargetWs}
            onChange={e => setBackupTargetWs(e.target.value as WorkspaceId)}
            className="px-2.5 py-1.5 rounded-lg border text-xs font-medium focus:outline-none"
            style={{
              backgroundColor: 'var(--koka-bg-surface)',
              borderColor: 'var(--koka-border-strong)',
              color: 'var(--koka-text-main)'
            }}
          >
            <option value="game">游戏构建目录</option>
            <option value="doc">文档批注目录</option>
            <option value="novel">小说创作目录</option>
          </select>

          <input
            type="text"
            value={backupLabel}
            onChange={e => setBackupLabel(e.target.value)}
            placeholder="备份备注（可选，例如：第三章定稿前）"
            className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg border text-xs focus:outline-none"
            style={{
              backgroundColor: 'var(--koka-bg-surface)',
              borderColor: 'var(--koka-border-strong)',
              color: 'var(--koka-text-main)'
            }}
          />

          <button
            type="button"
            data-testid="create-backup-btn"
            disabled={creatingBackup}
            onClick={() => void handleCreateBackup()}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 disabled:opacity-50 shrink-0"
            style={{ backgroundColor: 'var(--koka-accent)' }}
          >
            <HardDriveDownload className="w-3.5 h-3.5" />
            <span>{creatingBackup ? '打包压缩中...' : '立即增量备份'}</span>
          </button>
        </div>

        {/* 历史备份清单 */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold flex items-center gap-1.5">
              <History className="w-3.5 h-3.5" style={{ color: 'var(--koka-accent)' }} />
              <span>历史 ZIP 备份清单（{backups.length} 份）</span>
            </span>
            <button
              type="button"
              onClick={() => void refreshBackupList()}
              disabled={loadingBackups}
              className="text-[11px] inline-flex items-center gap-1 hover:underline cursor-pointer"
              style={{ color: 'var(--koka-text-muted)' }}
            >
              <RefreshCw className={`w-3 h-3 ${loadingBackups ? 'animate-spin' : ''}`} />
              <span>刷新列表</span>
            </button>
          </div>

          {backups.length === 0 ? (
            <div
              className="p-3 rounded-xl border text-[11px] text-center"
              style={{
                backgroundColor: 'var(--koka-bg-surface)',
                borderColor: 'var(--koka-border)',
                color: 'var(--koka-text-muted)'
              }}
            >
              当前备份目录暂无历史压缩包，点击上方「立即增量备份」即可创建第一份带 SHA-256 清单的 ZIP 快照。
            </div>
          ) : (
            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {backups.map(entry => {
                const isConfirming = pendingConfirmFile === entry.filePath;
                const isRestoring = restoringFile === entry.filePath;
                return (
                  <div
                    key={entry.filePath}
                    className="p-2.5 rounded-xl border flex items-center justify-between gap-2.5 flex-wrap text-[11px]"
                    style={{
                      backgroundColor: 'var(--koka-bg-surface)',
                      borderColor: 'var(--koka-border)'
                    }}
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className="text-[10px] px-1.5 py-0 rounded font-semibold"
                          style={{
                            backgroundColor: 'var(--koka-accent-soft)',
                            color: 'var(--koka-accent-text)'
                          }}
                        >
                          {WORKSPACE_LABELS[entry.workspace]}
                        </span>
                        <span className="font-bold truncate">{entry.label}</span>
                        <span className="font-mono text-[10px]" style={{ color: 'var(--koka-text-faint)' }}>
                          {formatDateTime(entry.createdAtMs)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap text-[10.5px]" style={{ color: 'var(--koka-text-muted)' }}>
                        <span>{entry.fileCount} 文件</span>
                        <span>压缩 {formatBytesCompact(entry.archiveBytes)}</span>
                        <span>原始 {formatBytesCompact(entry.totalRawBytes)}</span>
                        <span className="font-mono">
                          +{entry.diff.added} / ~{entry.diff.modified} / -{entry.diff.removed}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isConfirming ? (
                        <>
                          <button
                            type="button"
                            disabled={isRestoring}
                            onClick={() => void handleRestoreBackup(entry)}
                            className="px-2.5 py-1 rounded-lg bg-amber-500 text-white text-[10.5px] font-semibold cursor-pointer hover:opacity-90"
                          >
                            确认回滚（自动先备份当前）
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingConfirmFile(null)}
                            className="px-2 py-1 rounded-lg border text-[10.5px] cursor-pointer"
                            style={{ borderColor: 'var(--koka-border-strong)' }}
                          >
                            取消
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={Boolean(restoringFile)}
                          onClick={() => setPendingConfirmFile(entry.filePath)}
                          className="px-2.5 py-1 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 hover:bg-slate-500/10 cursor-pointer disabled:opacity-50"
                          style={{ borderColor: 'var(--koka-border-strong)' }}
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>{isRestoring ? '回滚中...' : '安全回滚'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 模块三：残留离线崩溃草稿快捷巡检 */}
      <div
        className="p-3.5 rounded-xl border flex items-center justify-between gap-3 flex-wrap text-[11px]"
        style={{
          backgroundColor: 'var(--koka-bg-canvas)',
          borderColor: 'var(--koka-border)'
        }}
      >
        <div>
          <div className="font-bold text-xs">离线崩溃保护草稿状态</div>
          <div className="mt-0.5" style={{ color: 'var(--koka-text-muted)' }}>
            游戏构建：{gameHasDraft ? '存在 1 份待恢复草稿' : '无残留'} · 文档批注：
            {docDrafts.length > 0 ? `暂存 ${docDrafts.length} 篇` : '无残留'}
          </div>
        </div>
        {(gameHasDraft || docDrafts.length > 0) && (
          <button
            type="button"
            onClick={() => {
              clearGameRecoveryDraft();
              clearAllDocCrashDrafts();
              setDraftTick(v => v + 1);
              onFeedback('ok', '已清空游戏构建与文档批注的残留离线崩溃草稿缓存。');
            }}
            className="px-2.5 py-1 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-500 dark:text-rose-300 text-[11px] font-semibold cursor-pointer hover:bg-rose-500/20"
          >
            一键清理残留草稿
          </button>
        )}
      </div>
    </div>
  );
};
