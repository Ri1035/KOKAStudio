import fs from 'node:fs';
import path from 'node:path';
import React, { useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useStudioStore } from '@studio/shared/shell/studioStore';
import { isNovelInteractionActive } from '@/lib/studio-bridge';
import { useDismissableLayer } from '@/lib/use-dismissable-layer';
import { useMenuKeyboard } from '@/lib/use-menu-keyboard';
import { FullscreenViewer } from '@/components/shared/FullscreenViewer';
import { ImageCropper } from '@/components/shared/ImageCropper';

vi.mock('@/lib/image-service', () => ({
  resolveImageUrl: (src: string) => src
}));

vi.mock('react-easy-crop', () => ({
  default: () => React.createElement('div', { 'data-testid': 'mock-cropper' })
}));

let container: HTMLDivElement | null = null;
let root: Root | null = null;

function mount(element: React.ReactElement): void {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root?.render(element);
  });
}

function unmount(): void {
  if (root) {
    act(() => {
      root?.unmount();
    });
    root = null;
  }
  if (container) {
    container.remove();
    container = null;
  }
}

describe('KOKAStudio v1.8 小说工作台隔离与 UX 防退化回归', () => {
  beforeEach(() => {
    useStudioStore.setState({
      activeWorkspace: 'novel',
      switcherOpen: false,
      studioSettingsOpen: false
    });
    document.body.style.overflow = '';
    if (!document.getElementById('overlay-root')) {
      const overlay = document.createElement('div');
      overlay.id = 'overlay-root';
      document.body.appendChild(overlay);
    }
  });

  afterEach(() => {
    unmount();
    document.body.style.overflow = '';
  });

  it('isNovelInteractionActive 严格跟随当前工作台与宿主弹窗状态', () => {
    expect(isNovelInteractionActive()).toBe(true);

    useStudioStore.setState({ activeWorkspace: 'game' });
    expect(isNovelInteractionActive()).toBe(false);

    useStudioStore.setState({ activeWorkspace: 'doc' });
    expect(isNovelInteractionActive()).toBe(false);

    useStudioStore.setState({ activeWorkspace: 'novel', switcherOpen: true });
    expect(isNovelInteractionActive()).toBe(false);

    useStudioStore.setState({ switcherOpen: false, studioSettingsOpen: true });
    expect(isNovelInteractionActive()).toBe(false);

    useStudioStore.setState({ studioSettingsOpen: false });
    expect(isNovelInteractionActive()).toBe(true);
  });

  it('useDismissableLayer 切离小说页后不再拦截全局 Escape 与外部点击', () => {
    const onClose = vi.fn();

    function TestLayer() {
      const ref = useDismissableLayer<HTMLDivElement>({ onClose, enabled: true });
      return React.createElement('div', { ref, 'data-testid': 'layer' }, 'panel');
    }

    mount(React.createElement(TestLayer));

    useStudioStore.setState({ activeWorkspace: 'game' });
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    });
    expect(onClose).not.toHaveBeenCalled();

    useStudioStore.setState({ activeWorkspace: 'novel' });
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('useMenuKeyboard 切离小说页后不再在 capture 阶段劫持方向键与 Escape', () => {
    const onClose = vi.fn();

    function TestMenu() {
      const ref = useRef<HTMLDivElement>(null);
      useMenuKeyboard(ref, onClose, true);
      return React.createElement(
        'div',
        { ref },
        React.createElement('button', { role: 'menuitem' }, '项1'),
        React.createElement('button', { role: 'menuitem' }, '项2')
      );
    }

    mount(React.createElement(TestMenu));

    useStudioStore.setState({ activeWorkspace: 'doc' });
    const downEvt = new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      bubbles: true,
      cancelable: true
    });
    const escEvt = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true
    });
    act(() => {
      document.dispatchEvent(downEvt);
      document.dispatchEvent(escEvt);
    });
    expect(downEvt.defaultPrevented).toBe(false);
    expect(escEvt.defaultPrevented).toBe(false);
    expect(onClose).not.toHaveBeenCalled();

    useStudioStore.setState({ activeWorkspace: 'novel' });
    const escNovel = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true
    });
    act(() => {
      document.dispatchEvent(escNovel);
    });
    expect(escNovel.defaultPrevented).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('FullscreenViewer 保护性还原 body.style.overflow 且后台不响应快捷键', () => {
    document.body.style.overflow = 'clip';
    const onClose = vi.fn();

    mount(
      React.createElement(FullscreenViewer, {
        images: ['a.png', 'b.png'],
        initialIndex: 0,
        onClose
      })
    );
    expect(document.body.style.overflow).toBe('hidden');

    useStudioStore.setState({ activeWorkspace: 'game' });
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onClose).not.toHaveBeenCalled();

    unmount();
    expect(document.body.style.overflow).toBe('clip');
  });

  it('ImageCropper 关闭状态绝不篡改宿主 body.style.overflow，打开后关闭可无损还原', () => {
    document.body.style.overflow = 'clip';
    const noop = () => {};

    mount(
      React.createElement(ImageCropper, {
        open: false,
        src: 'demo.png',
        aspect: 1,
        onComplete: noop,
        onClose: noop
      })
    );
    expect(document.body.style.overflow).toBe('clip');

    act(() => {
      root?.render(
        React.createElement(ImageCropper, {
          open: true,
          src: 'demo.png',
          aspect: 1,
          onComplete: noop,
          onClose: noop
        })
      );
    });
    expect(document.body.style.overflow).toBe('hidden');

    act(() => {
      root?.render(
        React.createElement(ImageCropper, {
          open: false,
          src: 'demo.png',
          aspect: 1,
          onComplete: noop,
          onClose: noop
        })
      );
    });
    expect(document.body.style.overflow).toBe('clip');
  });

  it('弹窗宽度、Portal 挂载与核心全局捕获监听均符合隔离契约', () => {
    const rootDir = process.cwd();
    const dialogSrc = fs.readFileSync(
      path.join(rootDir, 'src/workspaces/novel/components/ui/dialog.tsx'),
      'utf8'
    );
    const settingsSrc = fs.readFileSync(
      path.join(rootDir, 'src/workspaces/novel/components/settings/SettingsDialog.tsx'),
      'utf8'
    );
    const relationGraphSrc = fs.readFileSync(
      path.join(rootDir, 'src/workspaces/novel/features/relations/components/RelationGraph.tsx'),
      'utf8'
    );
    const pasteDropSrc = fs.readFileSync(
      path.join(rootDir, 'src/workspaces/novel/components/editor/useImagePasteDrop.ts'),
      'utf8'
    );
    const findBarSrc = fs.readFileSync(
      path.join(rootDir, 'src/workspaces/novel/components/editor/FindReplaceBar.tsx'),
      'utf8'
    );
    const coverFlowSrc = fs.readFileSync(
      path.join(rootDir, 'src/workspaces/novel/components/shared/CoverFlow.tsx'),
      'utf8'
    );

    expect(dialogSrc).not.toContain('sm:max-w-sm');
    expect(settingsSrc).toContain('sm:max-w-xl');
    expect(relationGraphSrc).not.toMatch(/createPortal\([\s\S]*?,\s*document\.body\s*,?\s*\)/);
    expect(pasteDropSrc).toContain('isNovelInteractionActive');
    expect(findBarSrc).toContain('isNovelInteractionActive');
    expect(coverFlowSrc).toContain('isNovelInteractionActive');
  });
});
