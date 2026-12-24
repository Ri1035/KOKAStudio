import fs from 'node:fs';
import path from 'node:path';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import {
  collectHeadings,
  findQuoteRangeInEditor,
  parsePreviewNotes
} from '@studio/workspaces/doc/core/notes';
import { docAdapter } from '@studio/workspaces/doc/adapters/docAdapter';
import { DocNotesPanel } from '@studio/workspaces/doc/components/DocNotesPanel';

const EXAMPLES_DOC_GUIDE = path.resolve(
  __dirname,
  '../../examples/文档批注-全功能示例/00-全功能交互手册.md'
);

function assertHasFullNoteExamples(markdown: string, label: string) {
  const notes = parsePreviewNotes(markdown);
  const kinds = new Set(notes.map((n) => n.kind));

  // 必须同时包含问题、分歧、回答、提示、兼容批注全部五种实例
  expect(kinds.has('question'), `${label} 应包含 ❓ 问题实例`).toBe(true);
  expect(kinds.has('disagreement'), `${label} 应包含 ⁉️ 分歧实例`).toBe(true);
  expect(kinds.has('answer'), `${label} 应包含 💬 回答/结论实例`).toBe(true);
  expect(kinds.has('tip'), `${label} 应包含 [!TIP] 提示实例`).toBe(true);
  expect(kinds.has('annotation'), `${label} 应包含 🖍️ 兼容批注实例`).toBe(true);

  // 必须包含多轮回复 + ✅ 已采纳实例
  expect(
    notes.some((n) => n.replies.length >= 2 && n.replies.some((r) => r.accepted)),
    `${label} 应包含多轮回复与已采纳实例`
  ).toBe(true);

  // 必须包含同词多次出现锚定（quoteOccurrence >= 1）
  expect(
    notes.some((n) => n.quoteOccurrence >= 1),
    `${label} 应包含同词多次锚定实例`
  ).toBe(true);

  // 必须包含无原文独立批注
  expect(
    notes.some((n) => !n.quote),
    `${label} 应包含无原文独立批注实例`
  ).toBe(true);
}

describe('v2.3 文档批注全实例示例与编辑态跳转验证', () => {
  it('随包 00-全功能交互手册.md 包含全部五种批注与交互实例', () => {
    const md = fs.readFileSync(EXAMPLES_DOC_GUIDE, 'utf8');
    assertHasFullNoteExamples(md, 'examples/00-全功能交互手册.md');
  });

  it('内置默认 00-使用指南.md 同样包含全部五种批注与交互实例', async () => {
    docAdapter.resetDemoVault();
    const res = await docAdapter.readFile(null, '00-使用指南.md');
    assertHasFullNoteExamples(res.content, '内置示范 00-使用指南.md');
  });

  it('findQuoteRangeInEditor 能跳过 blockquote 精准定位正文中的同词第 1/2 处原文', () => {
    const host = document.createElement('div');
    host.innerHTML = `
      <p>第一段提到了<strong>本地优先协作引擎</strong>用于原子写盘。</p>
      <blockquote><p>❓ 原文：本地优先协作引擎</p></blockquote>
      <p>第二段再次提到本地优先协作引擎用于离线编辑。</p>
    `;
    document.body.appendChild(host);
    try {
      const r0 = findQuoteRangeInEditor(host, '本地优先协作引擎', 0);
      const r1 = findQuoteRangeInEditor(host, '本地优先协作引擎', 1);
      expect(r0).not.toBeNull();
      expect(r1).not.toBeNull();
      expect(r0!.startContainer.parentElement?.closest('blockquote')).toBeNull();
      expect(r1!.startContainer.parentElement?.closest('blockquote')).toBeNull();
      expect(r0!.startContainer.parentElement?.closest('p')?.textContent).toContain('第一段');
      expect(r1!.startContainer.parentElement?.closest('p')?.textContent).toContain('第二段');
    } finally {
      host.remove();
    }
  });

  it('DocNotesPanel 点击整张批注卡片与定位按钮均直接触发 onJumpToQuote', async () => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    const md = `# 测试文档\n\n第一句正文。\n\n> ❓ 这是一个问题\n>\n> 原文：第一句正文。\n\n> ⁉️ 这是一条无原文分歧\n`;
    const notes = parsePreviewNotes(md);
    const headings = collectHeadings(md);
    const onSelectNote = vi.fn();
    const onJumpToQuote = vi.fn();

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      await act(async () => {
        root.render(
          React.createElement(DocNotesPanel, {
            docTitle: '测试文档',
            markdown: md,
            notes,
            headings,
            activeNoteId: null,
            hoveredNoteId: null,
            lineMode: 'current',
            groupMode: 'flat',
            showSidebarNumbers: true,
            showBodyNumbers: false,
            quoteFoundByNoteId: {},
            panelScrollRef: { current: null },
            onCycleLineMode: vi.fn(),
            onChangeGroupMode: vi.fn(),
            onToggleSidebarNumbers: vi.fn(),
            onToggleBodyNumbers: vi.fn(),
            onSelectNote,
            onHoverNote: vi.fn(),
            onJumpToQuote,
            onCreateStandaloneNote: vi.fn(),
            onUpdateNote: vi.fn(),
            onDeleteNote: vi.fn(),
            onMoveNote: vi.fn(),
            onAppendReply: vi.fn(),
            onReplyAndReplace: vi.fn(),
            onToggleReplyAccepted: vi.fn(),
            onReplaceQuote: vi.fn(),
            onApplyAiSuggestion: vi.fn(() => true),
            onApplyAllAiSuggestions: vi.fn(() => 0),
            onScrollLayout: vi.fn()
          })
        );
      });

      // 点击无原文的分歧批注卡片主体也必须触发跳转
      const secondCard = container.querySelector<HTMLElement>(
        `[data-note-card-id="${notes[1]!.id}"]`
      );
      expect(secondCard).not.toBeNull();
      await act(async () => {
        secondCard!.click();
      });
      expect(onSelectNote).toHaveBeenCalledWith(notes[1]!.id);
      expect(onJumpToQuote).toHaveBeenCalledWith(notes[1]!.id);

      // 点击第一条批注的定位按钮也触发跳转
      const jumpBtn = container.querySelector<HTMLButtonElement>(
        `[data-testid="doc-note-jump-${notes[0]!.id}"]`
      );
      expect(jumpBtn).not.toBeNull();
      await act(async () => {
        jumpBtn!.click();
      });
      expect(onJumpToQuote).toHaveBeenCalledWith(notes[0]!.id);
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    }
  });
});
