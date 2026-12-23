import { describe, expect, it } from 'vitest';
import {
  buildNotesMarkdownChecklist,
  getLineDisplayModeLabel,
  getNoteGroupModeLabel,
  groupNotesByMode,
  nextLineDisplayMode,
  parseTabSeparatedToTable,
  toggleTaskCheckboxAtIndex
} from '../../src/workspaces/doc/core/docHelpers';
import { buildNoteIndex, collectHeadings, parsePreviewNotes } from '../../src/workspaces/doc/core/notes';
import { moveBlock, replyAndReplace } from '../../src/workspaces/doc/core/blockEdit';

const SAMPLE_MD = [
  '# 主设计文档',
  '',
  '## 战斗系统',
  '',
  '普通攻击伤害公式待确认。',
  '',
  '> ❓ 这里伤害系数是否包含暴击？',
  '>',
  '> 原文：普通攻击伤害公式待确认。',
  '>',
  '> 💬 ✅ Agent: 包含基础暴击倍率 1.5x。',
  '',
  '## 经济系统',
  '',
  '- [ ] 检查首充奖励表',
  '- [x] 完成每日签到数值',
  '',
  '```markdown',
  '- [ ] 代码块内的任务不该被误切换',
  '```',
  '',
  '> ⁉️ 商店刷新费用偏高。',
  '',
  '> [!TIP]',
  '> 记得核对货币回收曲线。',
  ''
].join('\n');

describe('v1.7 文档批注原型还原纯逻辑', () => {
  it('三态连线模式按 当前 -> 全部 -> 关闭 -> 当前 循环', () => {
    expect(nextLineDisplayMode('current')).toBe('all');
    expect(nextLineDisplayMode('all')).toBe('off');
    expect(nextLineDisplayMode('off')).toBe('current');
    expect(getLineDisplayModeLabel('current')).toContain('当前');
    expect(getLineDisplayModeLabel('all')).toContain('全部');
    expect(getLineDisplayModeLabel('off')).toContain('关闭');
  });

  it('groupNotesByMode 支持按 H2 / 按 H1 / 全部平铺三档分块', () => {
    const notes = parsePreviewNotes(SAMPLE_MD);
    const headings = collectHeadings(SAMPLE_MD);
    expect(notes.length).toBe(3);

    const byH2 = groupNotesByMode(notes, headings, 'h2');
    expect(byH2.map((g) => g.heading)).toEqual(['战斗系统', '经济系统']);
    expect(byH2[0]!.items.length).toBe(1);
    expect(byH2[1]!.items.length).toBe(2);

    const byH1 = groupNotesByMode(notes, headings, 'h1');
    expect(byH1.length).toBe(1);
    expect(byH1[0]!.heading).toBe('主设计文档');
    expect(byH1[0]!.items.length).toBe(3);

    const flat = groupNotesByMode(notes, headings, 'flat');
    expect(flat.length).toBe(1);
    expect(flat[0]!.items.length).toBe(3);
    expect(getNoteGroupModeLabel('h2')).toContain('二级');
  });

  it('buildNotesMarkdownChecklist 生成含序号、行号、原文与采纳回复的标准清单', () => {
    const notes = parsePreviewNotes(SAMPLE_MD);
    const idxMap = buildNoteIndex(notes);
    const out = buildNotesMarkdownChecklist(notes, idxMap, '主设计文档');
    expect(out).toContain('# 主设计文档 · 批注清单（共 3 条）');
    expect(out).toContain('原文：普通攻击伤害公式待确认。');
    expect(out).toContain('✅ Agent: 包含基础暴击倍率 1.5x。');
  });

  it('parseTabSeparatedToTable 仅转换 Excel/WPS 多列制表符文本且不误转普通多行文本', () => {
    expect(parseTabSeparatedToTable('普通第一行\n普通第二行')).toBeNull();
    expect(parseTabSeparatedToTable('单列无制表符')).toBeNull();

    const rows = parseTabSeparatedToTable('角色\t攻击\t生命\r\n战士\t120\t900\r\n法师\t180\t520');
    expect(rows).toEqual([
      ['角色', '攻击', '生命'],
      ['战士', '120', '900'],
      ['法师', '180', '520']
    ]);
  });

  it('toggleTaskCheckboxAtIndex 精准切换正文任务复选框并跳过代码围栏', () => {
    const toggled0 = toggleTaskCheckboxAtIndex(SAMPLE_MD, 0);
    expect(toggled0).toContain('- [x] 检查首充奖励表');
    expect(toggled0).toContain('- [ ] 代码块内的任务不该被误切换');

    const toggled1 = toggleTaskCheckboxAtIndex(SAMPLE_MD, 1);
    expect(toggled1).toContain('- [ ] 完成每日签到数值');

    // 代码围栏里的任务不算索引 2
    expect(toggleTaskCheckboxAtIndex(SAMPLE_MD, 2)).toBeNull();
  });

  it('支持同节批注上下移动与回复并替换原文', () => {
    const moved = moveBlock(SAMPLE_MD, 2, 'up');
    expect(moved.error).toBeUndefined();
    const afterMoveNotes = parsePreviewNotes(moved.markdown!);
    expect(afterMoveNotes[1]!.kind).toBe('tip');
    expect(afterMoveNotes[2]!.kind).toBe('disagreement');

    // 跨标题上移应被安全拒绝
    const crossErr = moveBlock(SAMPLE_MD, 1, 'up');
    expect(crossErr.error).toContain('同一标题');

    // 回复并替换原文应同时更新正文、原文行并标记已采纳
    const replaced = replyAndReplace(SAMPLE_MD, 0, '普通攻击基础倍率为 1.2x', 0);
    expect(replaced.error).toBeUndefined();
    expect(replaced.markdown).toContain('普通攻击基础倍率为 1.2x');
    expect(replaced.markdown).toContain('> 原文：普通攻击基础倍率为 1.2x');
    expect(replaced.markdown).toContain('> 💬 ✅ 普通攻击基础倍率为 1.2x');
  });
});
