'use client'

import { useDelayedFlag } from '@/lib/use-delayed-flag'

import { useCallback, useState } from 'react'
import type { Editor } from '@tiptap/core'
import { EditorCore } from '@/components/editor/EditorCore'
import { EditorToolbar } from '@/components/editor/EditorToolbar'
import { useDocument } from '@/hooks/useDocument'
import { useDocumentRestoreRevision } from '@/lib/document-restore'
import { defaultBodyDocument } from '@/lib/body-skeleton'

type EntityType = 'character' | 'event' | 'country' | 'worldEntry'

interface DocumentEditorProps {
  entityId: number
  entityType: EntityType
  fallbackContent?: string | object
  onReady: (editor: Editor) => void
  onCharacterCount?: (count: number) => void
  onMentionClick?: (id: string, entityType?: string) => void
  onWikiLinkClick?: (id: string) => void
  onDocChange?: () => void
  placeholder?: string
  /** 三栏右栏自己渲染工具条时置 false，避免出现两条 */
  showToolbar?: boolean
}

export function DocumentEditor({
  entityId,
  entityType,
  fallbackContent,
  onReady,
  onCharacterCount,
  onMentionClick,
  onWikiLinkClick,
  onDocChange,
  placeholder,
  showToolbar = true,
}: DocumentEditorProps) {
  const { document, loading, error } = useDocument(entityId, entityType)
  const restoreRevision = useDocumentRestoreRevision(entityType, entityId)
  const [editor, setEditor] = useState<Editor | null>(null)

  const handleReady = useCallback(
    (ready: Editor) => {
      setEditor(ready)
      onReady(ready)
    },
    [onReady],
  )

  // 加载态不闪：200ms 内什么都不画，超过才显示「加载中…」
  const showLoading = useDelayedFlag(loading)
  if (loading) {
    return showLoading ? (
      <div className="flex py-8 items-center justify-center">
        <span className="text-ui text-ink-faint">加载中…</span>
      </div>
    ) : null
  }

  if (error) {
    return (
      <div className="flex py-8 items-center justify-center">
        <span className="text-body leading-5 text-error">{error}</span>
      </div>
    )
  }

  const content = document ?? fallbackContent ?? defaultBodyDocument(entityType)
  // 版本历史恢复会让 `useDocument` 重读；这里按恢复次数重挂载，编辑器不会拿旧实例继续显示旧正文
  const contentKey = `${entityId}:${restoreRevision}`

  return (
    <div>
      {showToolbar && editor ? <EditorToolbar editor={editor} /> : null}
      <EditorCore
        key={contentKey}
        plain
        content={content}
        onReady={handleReady}
        onCharacterCount={onCharacterCount}
        onMentionClick={onMentionClick}
        onWikiLinkClick={onWikiLinkClick}
        onContentChange={onDocChange ? () => onDocChange() : undefined}
        placeholder={placeholder}
      />
    </div>
  )
}

