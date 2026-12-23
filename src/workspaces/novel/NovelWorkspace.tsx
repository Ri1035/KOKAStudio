import React from 'react'
import './novel-scoped.css'
import { Providers } from './app/providers'
import Home from './app/page'
import { AppShell } from '@/components/layout/AppShell'
import { BlurEffect } from '@/components/layout/BlurEffect'
import { AgentHttpBridge } from '@/components/layout/AgentHttpBridge'
import { NavigationProvider } from '@/components/layout/NavigationContext'
import { WordCountProvider } from '@/components/layout/WordCountContext'
import { EntityNavigateProvider } from '@/components/layout/EntityNavigateContext'
import { NavigationSourceProvider } from '@/components/layout/NavigationSourceContext'
import { WindowFocusSync } from '@/components/layout/WindowFocusSync'
import { OverlayRoot } from '@/components/layout/OverlayRoot'
import { SettingsProvider } from '@/lib/settings'
import { ActiveEditorProvider } from '@/lib/editor-context'
import { KeyboardProvider } from '@/lib/KeyboardContext'
import { VaultProvider } from '@/lib/vault/vault-provider'
import { VaultGate } from '@/features/vault'
import { Toaster } from '@/components/shared/toaster'
import { NativeMenuBlocker } from '@/components/shared/NativeMenuBlocker'
import { BrowserKeyBlocker } from '@/components/shared/BrowserKeyBlocker'

/**
 * KOKAStudio 小说创作工作台（WOC Studio Ri v6.2 完整迁入）。
 *
 * - 样式与 `--oc-*` 主题令牌严格收敛于 `.ws-novel` 容器内，不污染其他工作台
 * - 不挂载 `ShowWindow`（主窗口可见性由 KOKAStudio 宿主统一接管）
 * - `#overlay-root` 与 `<Toaster />` 挂载于 `.ws-novel` 内部，切走工作台时随容器隐藏
 */
export const NovelWorkspace: React.FC = () => {
  return (
    <div className="ws-novel relative flex h-full w-full flex-col overflow-hidden">
      <Providers>
        <WindowFocusSync />
        <VaultProvider>
          <KeyboardProvider>
            <SettingsProvider>
              <ActiveEditorProvider>
                <EntityNavigateProvider>
                  <WordCountProvider>
                    <NavigationProvider>
                      <NavigationSourceProvider>
                        <BlurEffect />
                        <AgentHttpBridge />
                        <VaultGate>
                          <AppShell>
                            <Home />
                          </AppShell>
                        </VaultGate>
                      </NavigationSourceProvider>
                    </NavigationProvider>
                  </WordCountProvider>
                </EntityNavigateProvider>
              </ActiveEditorProvider>
            </SettingsProvider>
          </KeyboardProvider>
        </VaultProvider>
        <Toaster />
        <NativeMenuBlocker />
        <BrowserKeyBlocker />
        <OverlayRoot />
      </Providers>
    </div>
  )
}

export default NovelWorkspace
