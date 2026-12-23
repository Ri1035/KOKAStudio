'use client'

import dynamic from '@/lib/client-dynamic'
import { memo, useCallback } from 'react'
import { ArrowLeft } from 'lucide-react'
import { FLOAT_SHADOW, PANEL_SOLID, ROUND_CONTROL } from '@/lib/ui-tokens'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { EventList } from '@/features/events/components/EventList'
import { EventEditor } from '@/features/events/components/EventEditor'
import { CharacterList } from '@/features/characters/components/CharacterList'
const MemoCharacterList = memo(CharacterList)
import { CharacterEditor } from '@/features/characters/components/CharacterEditor'
import { CountryList } from '@/features/countries/components/CountryList'
import { CountryEditor } from '@/features/countries/components/CountryEditor'
import { WorldLayout } from '@/features/world/components/WorldLayout'
import { TimelineView } from '@/features/timeline/components/TimelineView'
import { GlobalAlbum } from '@/components/shared/GlobalAlbum'
import { Dashboard } from '@/features/dashboard'
import { CategorySection } from '@/features/categories/CategorySection'
import { categoryIdFromItem, isCategoryItem } from '@/lib/categories/types'
import { isToolItem } from '@/lib/entry-kinds'
import { ToolSection } from '@/features/tools/ToolSection'
import { useEntityWorkspace } from '@/lib/use-entity-workspace'
import { useVisitedOnce } from '@/lib/use-visited-once'
import type { TreeTableKind } from '@/features/tree-table'
import { selectViewEntity } from '@/lib/view-selection'

const MapView = dynamic(() => import('@/features/map').then((mod) => ({ default: mod.MapView })), {
  ssr: false,
})

const TreeTable = dynamic(() => import('@/features/tree-table').then((mod) => ({ default: mod.TreeTable })), {
  ssr: false,
})
const MemoTreeTable = memo(TreeTable)

const NovelSection = dynamic(() => import('@/features/novel').then((mod) => ({ default: mod.NovelSection })), {
  ssr: false,
})

const RelationGraph = dynamic(
  () => import('@/features/relations').then((mod) => ({ default: mod.RelationGraph })),
  { ssr: false },
)

const ReferenceCenter = dynamic(
  () => import('@/features/references/ReferenceCenter').then((mod) => ({ default: mod.ReferenceCenter })),
  { ssr: false },
)

const CanvasIndexView = dynamic(
  () => import('@/features/canvas-index').then((mod) => ({ default: mod.CanvasIndexView })),
  { ssr: false },
)

export default function Home() {
  const {
    activeItem,
    characters,
    charactersError,
    charactersLoading,
    characterView,
    charSlide,
    categoryEntryTarget,
    clearCategoryEntryTarget,
    clearNovelEntryTarget,
    clearWorldSelectedEntry,
    countrySlide,
    countryView,
    events,
    eventsError,
    eventSlide,
    eventsLoading,
    eventView,
    handleBackToCharacterList,
    handleBackToCountryList,
    handleBackToList,
    handleBackToSource,
    handleCharacterCharCount,
    handleCountryCharCount,
    handleCreateCharacter,
    handleCreateCountry,
    handleCreateEvent,
    handleDeleteCharacter,
    handleDeleteCountry,
    handleDeleteEvent,
    handleEventCharCount,
    handleMentionClick,
    handleRelatedItemNavigate,
    handleSaveEvent,
    handleSelectCharacter,
    handleSelectCountry,
    handleSelectEvent,
    handleTimelineSelectCharacter,
    handleTimelineSelectCountry,
    handleTimelineSelectEvent,
    handleWikiLinkClick,
    handleWorldCharCount,
    leaveConfirm,
    novelEntryTarget,
    placeholderText,
    refreshCharacters,
    refreshEvents,
    selectedEvent,
    source,
    setActiveItem,
    setLeaveConfirm,
    showAlbum,
    showCharacters,
    showCountries,
    showEvents,
    showPlaceholder,
    showRelations,
    showReferences,
    showCanvas,
    showNovel,
    showTreeTable,
    showMap,
    showTimeline,
    showWorld,
    worldSelectedEntryId,
  } = useEntityWorkspace()

  /**
   * 区块之间来回切时，父组件（本页）会整体重渲染一次：已经挂载的重视图也跟着重画 ——
   * 400 张封面卡重画一次约 1.5 秒。给这两个大件加 memo 边界，
   * **前提是 props 全都是稳定引用**（工作区 hook 里的处理函数都是 useCallback）。
   */
  const navigateRelated = useCallback(
    (id: number, type: TreeTableKind) => handleRelatedItemNavigate(id, type),
    [handleRelatedItemNavigate],
  )

  /*
   * 关系图 / 时间线是常驻区块（只切 `data-visible`）。它们在大库下很重
   * （400 个角色时实测各约 3 秒、共 3.2 万 DOM 节点），以前开机就挂载 ——
   * 从不点它们的人也要为这 3 秒买单。改成**第一次真正看到时才挂载**，
   * 之后保持挂载（切走再回来不丢缩放 / 滚动 / 选中）。
   */
  const timelineVisited = useVisitedOnce(showTimeline)
  const relationsVisited = useVisitedOnce(showRelations)
  const referencesVisited = useVisitedOnce(showReferences)
  const canvasVisited = useVisitedOnce(showCanvas)
  // 角色画廊与表格是大头：400 个角色时两者合计约 2.6 万 DOM 节点，开机全建出来毫无意义
  const charactersVisited = useVisitedOnce(showCharacters && characterView.sub === 'list')
  const tableVisited = useVisitedOnce(showTreeTable)

  return (    <div className="section-stack">
      <div
        className="h-full section-fade overflow-y-auto max-md:pb-[var(--safe-bottom)]"
        data-visible={(showEvents && eventView.sub === 'editor') ? "true" : "false"}
        data-animate={eventSlide === 'to-editor' ? 'slide-in-right' : eventSlide === 'to-list' ? 'slide-out-right' : undefined}
      >
        {selectedEvent ? (
          <EventEditor
            key={selectedEvent.id}
            event={selectedEvent}
            onBack={handleBackToList}
            onCreate={handleCreateEvent}
            onSave={handleSaveEvent}
            onNavigateToEvent={handleSelectEvent}
            onMentionClick={handleMentionClick}
            onNavigateItem={(id, type) => handleRelatedItemNavigate(id, type)}
            onCharacterCount={handleEventCharCount}
            onWikiLinkClick={handleWikiLinkClick}
          />
        ) : null}
      </div>

      <div
        className="h-full section-fade overflow-y-auto max-md:pt-[calc(60px+var(--safe-top))] max-md:pb-[calc(60px+var(--safe-bottom))]"
        data-visible={(showEvents && eventView.sub === 'list') ? "true" : "false"}
        data-animate={eventSlide === 'to-editor' ? 'slide-out-left' : eventSlide === 'to-list' ? 'slide-in-left' : undefined}
      >
        <EventList
          events={events}
          loading={eventsLoading}
          error={eventsError}
          onRetry={refreshEvents}
          onSelectEvent={handleSelectEvent}
          onCreateEvent={handleCreateEvent}
          onDeleteEvent={handleDeleteEvent}
        />
      </div>

      <div
        className="h-full section-fade overflow-y-auto max-md:pb-[var(--safe-bottom)]"
        data-visible={(showCharacters && characterView.sub === 'editor') ? "true" : "false"}
        data-animate={charSlide === 'to-editor' ? 'slide-in-right' : charSlide === 'to-list' ? 'slide-out-right' : undefined}
      >
        {characterView.sub === 'editor' ? (
          <CharacterEditor
            editCharacterId={characterView.characterId}
            onBack={handleBackToCharacterList}
            onCreate={handleCreateCharacter}
            onNavigateToCharacter={(id) => handleRelatedItemNavigate(id, 'character')}
            onNavigateToCountry={(id) => handleRelatedItemNavigate(id, 'country')}
            onNavigateToWorld={(id) => handleWikiLinkClick(String(id))}
            onMentionClick={handleMentionClick}
            onCharacterCount={handleCharacterCharCount}
            onWikiLinkClick={handleWikiLinkClick}
          />
        ) : null}
      </div>

      <div
        className="h-full section-fade overflow-y-auto max-md:pt-[calc(60px+var(--safe-top))] max-md:pb-[calc(60px+var(--safe-bottom))]"
        data-visible={(showCharacters && characterView.sub === 'list') ? "true" : "false"}
        data-animate={charSlide === 'to-editor' ? 'slide-out-left' : charSlide === 'to-list' ? 'slide-in-left' : undefined}
      >
        {charactersVisited ? (
          <MemoCharacterList
            characters={characters}
            loading={charactersLoading}
            error={charactersError}
            onRetry={refreshCharacters}
            onSelectCharacter={handleSelectCharacter}
            onCreateCharacter={handleCreateCharacter}
            onDeleteCharacter={handleDeleteCharacter}
          />
        ) : null}
      </div>

      <div
        className="h-full section-fade overflow-y-auto max-md:pb-[var(--safe-bottom)]"
        data-visible={(showCountries && countryView.sub === 'editor') ? "true" : "false"}
        data-animate={countrySlide === 'to-editor' ? 'slide-in-right' : countrySlide === 'to-list' ? 'slide-out-right' : undefined}
      >
        {countryView.sub === 'editor' ? (
          <CountryEditor
            key={countryView.countryId}
            editCountryId={countryView.countryId}
            onBack={handleBackToCountryList}
            onCreate={handleCreateCountry}
            onNavigateToCountry={handleSelectCountry}
            onNavigateToCharacter={(id) => handleRelatedItemNavigate(id, 'character')}
            onNavigateToEvent={(id) => handleRelatedItemNavigate(id, 'event')}
            onMentionClick={handleMentionClick}
            onCharacterCount={handleCountryCharCount}
            onWikiLinkClick={handleWikiLinkClick}
          />
        ) : null}
      </div>

      <div
        className="h-full section-fade overflow-y-auto max-md:pt-[calc(60px+var(--safe-top))] max-md:pb-[calc(60px+var(--safe-bottom))]"
        data-visible={(showCountries && countryView.sub === 'list') ? "true" : "false"}
        data-animate={countrySlide === 'to-editor' ? 'slide-out-left' : countrySlide === 'to-list' ? 'slide-in-left' : undefined}
      >
        <CountryList
          onSelectCountry={handleSelectCountry}
          onCreateCountry={handleCreateCountry}
          onDeleteCountry={handleDeleteCountry}
        />
      </div>

      <div
        className="h-full section-fade overflow-y-auto section-fade-no-gutter"
        data-visible={showWorld ? "true" : "false"}
      >
        <WorldLayout onMentionClick={handleMentionClick} onCharacterCount={handleWorldCharCount} selectedEntryId={worldSelectedEntryId} onSelectedEntryConsumed={clearWorldSelectedEntry} onWikiLinkClick={handleWikiLinkClick} />
      </div>

      <div
        className="h-full section-fade overflow-y-auto section-fade-no-gutter max-md:pt-[calc(60px+var(--safe-top))] max-md:pb-[calc(60px+var(--safe-bottom))]"
        data-visible={activeItem !== null && isCategoryItem(activeItem) ? "true" : "false"}
      >
        {activeItem !== null && isCategoryItem(activeItem) ? (
          <CategorySection
            key={categoryIdFromItem(activeItem)}
            categoryId={categoryIdFromItem(activeItem)}
            openEntryRequest={
              categoryEntryTarget !== null && categoryEntryTarget.item === activeItem
                ? { entryId: categoryEntryTarget.entryId, nonce: categoryEntryTarget.nonce }
                : null
            }
            onOpenEntryConsumed={clearCategoryEntryTarget}
            onMentionClick={handleMentionClick}
            onCharacterCount={handleWorldCharCount}
            onWikiLinkClick={handleWikiLinkClick}
          />
        ) : null}
      </div>

      <div
        className="h-full section-fade overflow-y-auto max-md:pt-[calc(60px+var(--safe-top))] max-md:pb-[calc(60px+var(--safe-bottom))]"
        data-visible={showTimeline ? "true" : "false"}
      >
        {timelineVisited ? (
          <TimelineView
            onSelectEvent={handleTimelineSelectEvent}
            onSelectCharacter={handleTimelineSelectCharacter}
            onSelectCountry={handleTimelineSelectCountry}
            onSelectChapter={(id) => void handleWikiLinkClick(String(id), 'timeline')}
            onCreateEvent={handleCreateEvent}
          />
        ) : null}
      </div>

      <div
        className="h-full section-fade overflow-y-auto section-fade-no-gutter"
        data-visible={showNovel ? "true" : "false"}
      >
        <NovelSection
          openEntryRequest={novelEntryTarget}
          onOpenEntryConsumed={clearNovelEntryTarget}
          onWikiLinkClick={handleWikiLinkClick}
        />
      </div>

      <div
        className="h-full section-fade overflow-hidden section-fade-no-gutter"
        data-visible={showMap ? "true" : "false"}
      >
        <MapView />
      </div>

      <div
        className="h-full section-fade overflow-auto section-fade-no-gutter"
        data-visible={showTreeTable ? "true" : "false"}
      >
        {tableVisited ? <MemoTreeTable onNavigate={navigateRelated} /> : null}
      </div>

      {/* 工具：插件提供的能力面板（`工具:<插件 id>`），不是内容，不进词条树 / 相册 */}
      <div
        className="h-full section-fade overflow-hidden section-fade-no-gutter max-md:pt-[calc(60px+var(--safe-top))] max-md:pb-[calc(60px+var(--safe-bottom))]"
        data-visible={isToolItem(activeItem) ? "true" : "false"}
      >
        {isToolItem(activeItem) && activeItem !== null ? <ToolSection item={activeItem} /> : null}
      </div>

      <div
        className="h-full section-fade overflow-y-auto section-fade-no-gutter"
        data-visible={showAlbum ? "true" : "false"}
      >
        <GlobalAlbum
          onNavigate={(id, type) => handleRelatedItemNavigate(id, type)}
        />
      </div>

      <div
        className="h-full section-fade overflow-y-auto max-md:pt-[calc(60px+var(--safe-top))] max-md:pb-[calc(60px+var(--safe-bottom))]"
        data-visible={showRelations ? "true" : "false"}
      >
        {relationsVisited ? (
          <RelationGraph
            visible={showRelations}
            onNavigateToCharacter={(id) => handleRelatedItemNavigate(id, 'character', 'relations')}
            onNavigateToEvent={(id) => handleRelatedItemNavigate(id, 'event', 'relations')}
            onNavigateToCountry={(id) => handleRelatedItemNavigate(id, 'country', 'relations')}
            onNavigateToWorld={(id) => handleRelatedItemNavigate(id, 'world', 'relations')}
            onOpenTimeline={(id) => {
              selectViewEntity('event', id, 'relations')
              setActiveItem('时间线')
            }}
          />
        ) : null}
      </div>

      <div
        className="h-full section-fade overflow-hidden section-fade-no-gutter max-md:pt-[calc(60px+var(--safe-top))] max-md:pb-[calc(60px+var(--safe-bottom))]"
        data-visible={showReferences ? "true" : "false"}
      >
        {referencesVisited ? (
          <ReferenceCenter
            onNavigate={(kind, id) => handleRelatedItemNavigate(id, kind)}
          />
        ) : null}
      </div>

      <div
        className="h-full section-fade overflow-hidden section-fade-no-gutter max-md:pt-[calc(60px+var(--safe-top))] max-md:pb-[calc(60px+var(--safe-bottom))]"
        data-visible={showCanvas ? "true" : "false"}
      >
        {canvasVisited ? (
          <CanvasIndexView
            visible={showCanvas}
            onNavigateToCharacter={(id) => handleRelatedItemNavigate(id, 'character', 'canvas')}
            onNavigateToEvent={(id) => handleRelatedItemNavigate(id, 'event', 'canvas')}
            onNavigateToCountry={(id) => handleRelatedItemNavigate(id, 'country', 'canvas')}
            onNavigateToWorld={(id) => handleRelatedItemNavigate(id, 'world', 'canvas')}
            onNavigateToChapter={(id) => void handleWikiLinkClick(String(id), 'canvas')}
          />
        ) : null}
      </div>

      <div
        data-visible={(showPlaceholder || activeItem === null) ? "true" : "false"}
        className="h-full section-fade overflow-y-auto max-md:pt-[calc(60px+var(--safe-top))] max-md:pb-[calc(60px+var(--safe-bottom))]"
      >
        {showPlaceholder ? (
          <div className="flex h-full items-center justify-center">
            <p className="font-serif text-body leading-5 text-ink-faint">{placeholderText}</p>
          </div>
        ) : (
          <Dashboard
            onNavigate={handleRelatedItemNavigate}
            onOpenSection={(item) => setActiveItem(item)}
          />
        )}
      </div>

      {source !== null && source !== 'eventList' && source !== 'characterList' && source !== 'countryList' ? (
        <div className="pointer-events-none relative z-30">
          <button
            type="button"
            onClick={handleBackToSource}
            className={`pointer-events-auto absolute bottom-10 left-3 flex items-center gap-1 border border-line bg-paper/90 px-2 py-1 text-caption text-ink backdrop-blur-lg transition-colors hover:bg-[var(--oc-hover)] ${ROUND_CONTROL} ${FLOAT_SHADOW} ${PANEL_SOLID}`}
          >
            <ArrowLeft size={13} strokeWidth={2} />
            {source === 'canvas' ? '返回画布' : source === 'timeline' ? '返回时间线' : '返回关系图'}
          </button>
        </div>
      ) : null}

      <AlertDialog
        open={leaveConfirm.open}
        onOpenChange={(open) => {
          if (!open) setLeaveConfirm({ open: false, onConfirm: null })
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>有未保存的更改</AlertDialogTitle>
            <AlertDialogDescription>
              当前编辑器有未保存的更改，离开后这些改动将会丢失。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>继续编辑</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                leaveConfirm.onConfirm?.()
                setLeaveConfirm({ open: false, onConfirm: null })
              }}
            >
              放弃并离开
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}


