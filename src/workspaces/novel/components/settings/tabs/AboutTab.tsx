'use client'

import { useState } from 'react'
import { ArrowLeft, ExternalLink } from 'lucide-react'

import { APP_VERSION } from '@/lib/version'
import { STUDIO_NAME, STUDIO_VERSION, WORKSPACE_ENGINE_VERSIONS } from '@studio/shared/constants'
import { PRODUCT_IDENTITY } from '@/lib/product-identity'
import { openExternal } from '@/lib/open-external'
import { runUpdateCheck } from '@/lib/update-check-ui'
import { ICON_BTN, SETTINGS_ACTION_BTN } from '@/lib/ui-tokens'
import { CREDIT_GROUPS, type CreditItem } from '../credits'
import { SettingsEntryRow } from '../EntryRow'
import { PrivacyPanel } from './PrivacyPanel'

const PROJECT_URL = 'https://gitee.com/Ri1035/WOC-Studio-Ri'
const UPSTREAM_URL = 'https://github.com/Pokanshuu/OC-Studio'
const CONTACT_EMAIL = 'koka2996978242@outlook.com'

function CreditRow({ item }: { item: CreditItem }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line py-1.5 last:border-b-0">
      <button
        type="button"
        onClick={() => void openExternal(item.url)}
        className="group flex min-w-0 items-baseline gap-2 text-left"
        title={item.url}
      >
        <span className="shrink-0 text-ui text-ink underline-offset-2 group-hover:underline">{item.name}</span>
        {item.note ? <span className="truncate text-micro text-ink-faint">{item.note}</span> : null}
      </button>
      <span className="shrink-0 text-micro text-ink-faint">{item.license}</span>
    </div>
  )
}

export function AboutTab() {
  /** 二级界面：隐私声明 / 开源许可（长内容不铺在一级页面上） */
  const [panel, setPanel] = useState<'root' | 'privacy' | 'credits'>('root')
  const [checkingUpdate, setCheckingUpdate] = useState(false)

  if (panel === 'privacy') {
    return <PrivacyPanel onBack={() => setPanel('root')} />
  }

  if (panel === 'credits') {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPanel('root')}
            aria-label="返回"
            className={ICON_BTN}
          >
            <ArrowLeft size={16} strokeWidth={2} />
          </button>
          <span className="text-body leading-5 text-ink">开源许可</span>
        </div>

        {CREDIT_GROUPS.map((group) => (
          <div key={group.title}>
            <h3 className="mb-1 text-micro tracking-[0.08em] text-ink-faint">{group.title}</h3>
            {group.items.map((item) => (
              <CreditRow key={item.name} item={item} />
            ))}
          </div>
        ))}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-2 rounded-panel border border-line bg-paper-card p-3">
        <p className="font-serif text-reading leading-6 text-ink">{PRODUCT_IDENTITY.tagline}</p>
        <p className="text-caption leading-5 text-ink-muted">
          <span className="font-medium text-ink">主角：{PRODUCT_IDENTITY.protagonist}。</span>{' '}
          {PRODUCT_IDENTITY.intro}
        </p>
        <div className="flex flex-col gap-1 border-t border-line pt-2">
          <p className="text-micro tracking-[0.08em] text-ink-faint">主要玩法</p>
          <ol className="flex flex-col gap-1">
            {PRODUCT_IDENTITY.playSteps.map((step, index) => (
              <li key={step.title} className="text-caption leading-5 text-ink-muted">
                <span className="mr-1 font-mono text-micro text-ink-faint">{index + 1}.</span>
                <span className="font-medium text-ink">{step.title}</span>
                <span className="ml-1">{step.body}</span>
              </li>
            ))}
          </ol>
        </div>
        <div className="flex flex-col gap-1 border-t border-line pt-2">
          <p className="text-micro tracking-[0.08em] text-ink-faint">AI 写作</p>
          {PRODUCT_IDENTITY.aiEntries.map((entry) => (
            <p key={entry.title} className="text-caption leading-5 text-ink-muted">
              <span className="font-medium text-ink">{entry.title}</span>
              <span className="ml-1">{entry.body}</span>
            </p>
          ))}
        </div>
      </section>

      <div className="flex items-center justify-between">
        <span className="text-body leading-5 text-ink">宿主应用版本</span>
        <span className="font-mono text-body leading-5 text-ink-muted">{STUDIO_NAME} {STUDIO_VERSION}</span>
      </div>

      <div className="flex items-center justify-between">
        <span className="text-body leading-5 text-ink">小说引擎基线</span>
        <span className="font-mono text-body leading-5 text-ink-muted">WOC-Studio-Ri {WORKSPACE_ENGINE_VERSIONS.novel} (v{APP_VERSION})</span>
      </div>

      <div className="flex flex-col gap-1">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-body leading-5 text-ink">作者</span>
          <span className="text-body leading-5 text-ink-muted">KOKA</span>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-body leading-5 text-ink">联系方式</span>
          <span className="select-all text-caption leading-5 text-ink-faint">{CONTACT_EMAIL}</span>
        </div>
      </div>

      <button
        type="button"
        disabled={checkingUpdate}
        onClick={() => {
          if (checkingUpdate) return
          setCheckingUpdate(true)
          void runUpdateCheck().finally(() => setCheckingUpdate(false))
        }}
        className={SETTINGS_ACTION_BTN}
      >
        {checkingUpdate ? '正在检查…' : '检查更新'}
      </button>

      <button
        type="button"
        onClick={() => void openExternal(PROJECT_URL)}
        className={SETTINGS_ACTION_BTN}
      >
        <ExternalLink size={13} strokeWidth={2} />
        访问 Gitee 项目
      </button>

      <button
        type="button"
        onClick={() => void openExternal(UPSTREAM_URL)}
        className={SETTINGS_ACTION_BTN}
      >
        <ExternalLink size={13} strokeWidth={2} />
        原始项目 OC Studio
      </button>

      <p className="text-micro leading-4 text-ink-faint">
        基于 OC Studio（原作者 Pokanshuu）二次开发，MIT 许可。
      </p>

      {/* 二级界面入口：行高与分隔线复用设置里的一级入口行 */}
      <div className="border-t border-line pt-2">
        <SettingsEntryRow label="隐私声明" onClick={() => setPanel('privacy')} />
        <SettingsEntryRow label="开源许可" onClick={() => setPanel('credits')} />
      </div>
    </div>
  )
}
