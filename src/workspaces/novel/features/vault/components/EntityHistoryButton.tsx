'use client'

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { History, Loader2, RotateCcw, Save } from 'lucide-react'
import { toast } from 'sonner'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { downloadJson } from '@/lib/export'
import { localDateStamp } from '@/lib/date-stamp'
import { BTN_PRIMARY, BTN_QUIET, ICON_BTN_MD } from '@/lib/ui-tokens'
import { getVaultSession, entityKey, type VaultTableName } from '@/lib/vault/vault-session'
import {
  formatTimestamp,
  journalKindLabel,
  journalOf,
  buildJournalExport,
  readJournal,
  type JournalEntry,
} from '@/lib/vault/journal'
import { useOptionalVault } from '@/lib/vault/vault-provider'
import { notifyDocumentRestored, restorableTypeOfTable } from '@/lib/document-restore'
import {
  createSnapshot,
  diffLines,
  listSnapshots,
  readCurrentMarkdown,
  restoreSnapshot,
  snapshotEntityKey,
  type SnapshotKind,
  type VaultSnapshot,
} from '@/lib/vault/snapshots'

// ── 实体页头的「版本历史」 ───────────────────────────────────────────────
// 版本 = `.ocstudio/snapshots` 里的完整 Markdown 快照；审计日志仍是 journal。
// 浏览器 Mock / 没有绑定文件夹时整个按钮不显示 —— 没有磁盘就没有历史。

interface EntityHistoryButtonProps {
  table: VaultTableName
  id: number
  /** 标题里显示的名字；缺省用日志里记的 title */
  name?: string
  /**
   * 恢复成功后通知宿主重新载入当前实体。
   *
   * `rescan()` 只刷新全局 vault / Dexie，不会重建已经挂载的编辑器；宿主必须
   * 重新读取实体并让编辑器重新挂载，否则界面还会显示恢复前的正文。
   */
  onRestored?: () => void | Promise<void>
}

type Tab = 'versions' | 'journal'

const KIND_LABEL: Record<SnapshotKind, string> = {
  manual: '手动',
  auto: '自动',
  'before-restore': '恢复前',
}

export function EntityHistoryButton({ table, id, name, onRestored }: EntityHistoryButtonProps) {
  const vault = useOptionalVault()
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<Tab>('versions')
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [entries, setEntries] = useState<JournalEntry[]>([])
  const [snapshots, setSnapshots] = useState<VaultSnapshot[]>([])
  const [currentContent, setCurrentContent] = useState('')
  const [relPath, setRelPath] = useState<string | null>(null)
  const [selected, setSelected] = useState<VaultSnapshot | null>(null)
  const [restoreArmed, setRestoreArmed] = useState(false)

  const session = getVaultSession()
  const entry = session === null ? undefined : session.entries.get(entityKey(table, id))
  const currentPath = entry?.relPath ?? null
  const available = currentPath !== null && currentPath !== ''

  const load = useCallback(async () => {
    if (currentPath === null) return
    setLoading(true)
    try {
      const [all, versions, content] = await Promise.all([
        readJournal(),
        listSnapshots(currentPath),
        readCurrentMarkdown(currentPath),
      ])
      setEntries(journalOf(all, currentPath))
      setSnapshots(versions)
      setCurrentContent(content ?? '')
      setRelPath(currentPath)
      setSelected((current) => {
        if (current === null) return versions[0] ?? null
        return versions.find((item) => item.ts === current.ts && item.kind === current.kind) ?? versions[0] ?? null
      })
    } catch (error) {
      // 读盘失败不能让面板停在空白上还不吭声
      toast.error('读取版本历史失败', {
        description: error instanceof Error ? error.message : String(error),
      })
    } finally {
      setLoading(false)
    }
  }, [currentPath])

  useEffect(() => {
    if (!open) return
    // 打开浮层时才读磁盘；这是外部数据订阅，不是派生 state
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [open, load])

  /** 关闭面板：「确认覆盖」的武装状态一并复位，下次打开仍要点两次 */
  const handleOpenChange = useCallback((next: boolean) => {
    setOpen(next)
    if (!next) setRestoreArmed(false)
  }, [])

  const title = name !== undefined && name.trim() !== '' ? name : '这篇笔记'

  const diff = useMemo(
    () => (selected === null ? [] : diffLines(currentContent, selected.content)),
    [selected, currentContent],
  )

  const handleManualSnapshot = useCallback(async () => {
    if (relPath === null) return
    setBusy(true)
    try {
      // 「保存当前版本」存的应该是用户此刻看到的内容：先把编辑器里的草稿落盘再读
      await vault?.flush()
      const snapshot = await createSnapshot({
        relPath,
        title,
        content: (await readCurrentMarkdown(relPath)) ?? currentContent,
        kind: 'manual',
        now: Date.now(),
      })
      if (snapshot === null) {
        toast.error('快照没有写入')
        return
      }
      toast.success('已保存当前版本')
      await load()
      setSelected(snapshot)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '快照失败')
    } finally {
      setBusy(false)
    }
  }, [relPath, title, currentContent, load, vault])

  const handleRestore = useCallback(async () => {
    if (selected === null) return
    if (!restoreArmed) {
      setRestoreArmed(true)
      return
    }
    setBusy(true)
    try {
      await vault?.flush()
      // flush 可能刚更新了磁盘 mtime；恢复要用刷新后的基准，否则会误报冲突
      const latestMtime = getVaultSession()?.entries.get(entityKey(table, id))?.mtimeMs
      await restoreSnapshot(selected, {
        expectedMtimeMs: latestMtime,
        actor: 'human',
      })
      await vault?.rescan()
      // rescan 只刷新全局数据；正文编辑器要靠这一声重读并重挂载，否则下一次自动保存
      // 会把恢复前的正文整篇写回去
      const bodyType = restorableTypeOfTable(table)
      if (bodyType !== null) notifyDocumentRestored(bodyType, id)
      await onRestored?.()
      toast.success(`已恢复到 ${formatTimestamp(selected.ts)} 的版本`)
      setRestoreArmed(false)
      setOpen(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '恢复失败')
    } finally {
      setBusy(false)
    }
  }, [selected, restoreArmed, vault, table, id, onRestored])

  const handleExport = useCallback(async () => {
    try {
      const payload = buildJournalExport(entries, { relPath: relPath ?? '', title })
      const stamp = localDateStamp()
      const saved = await downloadJson(payload, `时间线-${title}-${stamp}.json`)
      toast.success(`已导出：${saved}`)
    } catch (error) {
      const message = error instanceof Error ? error.message : ''
      if (message !== '已取消') toast.error('导出失败')
    }
  }, [entries, relPath, title])

  if (!available) return null

  return (
    <>
      <button
        type="button"
        className={ICON_BTN_MD}
        title="版本历史"
        aria-label="版本历史"
        onClick={() => setOpen(true)}
      >
        <History size={16} strokeWidth={2} />
      </button>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>版本历史</DialogTitle>
            <DialogDescription className="text-caption text-ink-faint">
              {relPath ?? currentPath} · 快照保存在库内 `.ocstudio/snapshots`
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center gap-1 border-b border-line pb-2">
            <TabButton active={tab === 'versions'} onClick={() => setTab('versions')}>
              版本 {snapshots.length > 0 ? snapshots.length : ''}
            </TabButton>
            <TabButton active={tab === 'journal'} onClick={() => setTab('journal')}>
              审计日志
            </TabButton>
            {tab === 'versions' ? (
              <button
                type="button"
                className={`${BTN_QUIET} ml-auto`}
                disabled={busy}
                onClick={() => void handleManualSnapshot()}
              >
                <Save size={14} strokeWidth={2} />
                保存当前版本
              </button>
            ) : null}
          </div>

          {tab === 'versions' ? (
            <div className="grid min-h-[320px] gap-4 sm:grid-cols-[210px_1fr]">
              <div className="max-h-[46vh] overflow-y-auto rounded-panel border border-line">
                {loading ? (
                  <Loading />
                ) : snapshots.length === 0 ? (
                  <Empty text="还没有版本快照" hint="保存一次正文后会自动留一版" />
                ) : (
                  <ul className="flex flex-col">
                    {snapshots.map((snapshot) => (
                      <li key={`${snapshot.ts}-${snapshot.kind}`}>
                        <button
                          type="button"
                          className={`flex w-full flex-col gap-1 border-b border-line px-3 py-2 text-left text-ui transition-colors hover:bg-paper-deep ${
                            selected?.ts === snapshot.ts && selected.kind === snapshot.kind
                              ? 'bg-paper-deep'
                              : ''
                          }`}
                          onClick={() => {
                            setSelected(snapshot)
                            setRestoreArmed(false)
                          }}
                        >
                          <span className="flex items-center justify-between gap-2">
                            <span className="text-ink">{formatTimestamp(snapshot.ts)}</span>
                            <span className="text-caption text-ink-faint">{KIND_LABEL[snapshot.kind]}</span>
                          </span>
                          <span className="truncate text-caption text-ink-faint">
                            {snapshot.actor} · {snapshotEntityKey(snapshot.relPath)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="flex min-w-0 flex-col rounded-panel border border-line">
                {selected === null ? (
                  <Empty text="选一个版本" hint="左侧选择版本后可预览与恢复" />
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
                      <div className="min-w-0">
                        <div className="truncate text-ui text-ink">{formatTimestamp(selected.ts)}</div>
                        <div className="text-caption text-ink-faint">
                          {KIND_LABEL[selected.kind]} · {selected.actor}
                        </div>
                      </div>
                      <button
                        type="button"
                        className={BTN_PRIMARY}
                        disabled={busy}
                        onClick={() => void handleRestore()}
                      >
                        <RotateCcw size={14} strokeWidth={2} />
                        {restoreArmed ? '确认覆盖当前正文' : '恢复此版本'}
                      </button>
                    </div>
                    <div className="max-h-[36vh] overflow-auto bg-paper px-3 py-2 font-mono text-caption leading-5">
                      {diff.length === 0 ? (
                        <div className="py-8 text-center text-ink-faint">与当前内容一致</div>
                      ) : (
                        diff.slice(0, 600).map((line, index) => (
                          <div
                            key={`${index}-${line.kind}`}
                            className={
                              line.kind === 'add'
                                ? 'whitespace-pre-wrap text-success'
                                : line.kind === 'remove'
                                  ? 'whitespace-pre-wrap text-error'
                                  : 'whitespace-pre-wrap text-ink-faint'
                            }
                          >
                            {line.kind === 'add' ? '+ ' : line.kind === 'remove' ? '- ' : '  '}
                            {line.text}
                          </div>
                        ))
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="max-h-[50vh] min-h-[220px] overflow-y-auto">
              {loading ? (
                <Loading />
              ) : entries.length === 0 ? (
                <Empty text="还没有审计记录" hint="保存一次之后开始记录" />
              ) : (
                <ul className="flex flex-col rules-end">
                  {entries.map((record) => (
                    <li
                      key={`${record.ts}-${record.kind}-${record.hash}`}
                      className="row-rule flex items-baseline gap-3 py-2 text-ui"
                    >
                      <span className="w-[110px] shrink-0 tabular-nums text-ink-muted">
                        {formatTimestamp(record.ts)}
                      </span>
                      <span className="w-[72px] shrink-0 text-ink">{journalKindLabel(record.kind)}</span>
                      <span className="min-w-0 flex-1 truncate text-ink-faint">{describeKeys(record)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <DialogFooter className="flex items-center justify-end gap-2">
            <button type="button" className={BTN_QUIET} onClick={() => handleOpenChange(false)}>
              关闭
            </button>
            {tab === 'journal' ? (
              <button
                type="button"
                className={BTN_PRIMARY}
                disabled={entries.length === 0}
                onClick={() => void handleExport()}
              >
                导出 JSON
              </button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      className={`rounded-control px-3 py-1.5 text-ui transition-colors ${
        active ? 'bg-paper-deep text-ink' : 'text-ink-muted hover:text-ink'
      }`}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

function Loading() {
  return (
    <div className="flex items-center justify-center gap-2 py-8 text-ui text-ink-muted">
      <Loader2 size={14} strokeWidth={2} className="animate-spin" />
      读取中…
    </div>
  )
}

function Empty({ text, hint }: { text: string; hint: string }) {
  return (
    <div className="flex flex-col items-center gap-1 px-4 py-10 text-center">
      <span className="text-ui text-ink-muted">{text}</span>
      <span className="text-caption text-ink-faint">{hint}</span>
    </div>
  )
}

/** 一条记录里「改了什么」的人话描述 */
function describeKeys(entry: JournalEntry): string {
  if (entry.kind === 'trash' || entry.kind === 'restore' || entry.kind === 'remove') {
    return '—'
  }
  const labels = entry.keys
    .filter((key) => key !== 'body')
    .map((key) => KEY_LABELS[key] ?? key)
  if (entry.keys.includes('body')) labels.push('正文')
  return labels.length === 0 ? '—' : labels.join('、')
}

/** 常用键的中文名；表里没有的原样显示（自定义字段本来就用用户自己的键名） */
const KEY_LABELS: Record<string, string> = {
  title: '名字',
  aliases: '别名',
  race: '种族',
  element: '元素',
  occupation: '职业',
  faction: '阵营',
  country: '所属国家',
  height: '身高',
  birthday: '生日',
  bio: '简介',
  lifeStory: '人生故事',
  isMajor: '主要角色',
  avatar: '头像',
  header: '封面',
  gallery: '图集',
  avatars: '头像组',
  relations: '关系',
  tags: '标签',
  order: '排序',
  time: '时间',
  endTime: '结束时间',
  location: '地点',
  summary: '概要',
  characters: '相关角色',
  countries: '相关国家',
  images: '图片',
  parent: '上级',
  description: '描述',
  system: '制度',
  geography: '地理',
  culture: '文化',
  flag: '旗帜',
  category: '分类',
  'graph_position': '图谱位置',
}