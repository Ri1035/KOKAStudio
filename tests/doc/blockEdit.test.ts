import { describe, expect, it } from 'vitest';
import {
  appendReply,
  deleteBlock,
  formatBlock,
  insertNoteBlock,
  moveBlock,
  parseBlocks,
  replyAndReplace,
  replaceQuoteInDocument,
  replaceWithReply,
  replaceWithText,
  toggleReplyAccepted,
  updateBlock
} from '@studio/workspaces/doc/core/blockEdit';

const SAMPLE_DOC = [
  '# 测试文档',
  '',
  '这是第一段被批注的文字。',
  '',
  '> ❓ 有原文的问题',
  '>',
  '> 原文：这是第一段被批注的文字',
  '>',
  '> 💬 回复一',
  '',
  '> ❓ 没有原文的问题',
  '>',
  '> 💬 回复二',
  '',
  '> [!TIP]',
  '> 提示内容',
  ''
].join('\n');

describe('批注引用块读写与原文替换算法 (blockEdit.ts)', () => {
  it('parseBlocks 正确解析全部引用块并跳过 frontmatter 与代码围栏', () => {
    const md = [
      '---',
      'title: meta',
      '---',
      '# 标题一',
      '',
      '```md',
      '> ❓ 围栏内忽略',
      '```',
      '',
      '> 普通引用',
      '',
      '> ❝ 旧批注内容'
    ].join('\n');

    const parsed = parseBlocks(md);
    expect(parsed.blocks).toHaveLength(2);
    expect(parsed.blocks[0]?.kind).toBe('quote');
    expect(parsed.blocks[0]?.heading).toBe('标题一');
    expect(parsed.blocks[1]?.kind).toBe('annotation');
    expect(parsed.blocks[1]?.text).toBe('旧批注内容');
  });

  it('formatBlock 正确格式化各类批注块、原文与回复线程', () => {
    const tipLines = formatBlock('tip', '注意边界', '某段原文', [
      { text: '已确认', accepted: true }
    ]);
    expect(tipLines).toEqual([
      '> [!TIP]',
      '> 注意边界',
      '>',
      '> 原文：某段原文',
      '>',
      '> 💬 ✅ 已确认'
    ]);

    const answerLines = formatBlock('answer', '直接回答', undefined, [], true);
    expect(answerLines).toEqual(['> 💬 ✅ 直接回答']);
  });

  it('insertNoteBlock 支持按原文段落定位插入、按行插入与文末追加', () => {
    const doc = ['# 标题', '', '第一段核心机制说明。', '', '第二段数值公式。'].join('\n');

    const inserted = insertNoteBlock(doc, {
      kind: 'question',
      text: '机制边界是否明确？',
      quote: '核心机制说明',
      quoteOccurrence: 0
    });
    expect('error' in inserted).toBe(false);
    const md = inserted.markdown!;
    // 批注应紧跟在第一段之后、第二段之前
    expect(md.indexOf('> ❓ 机制边界是否明确？')).toBeGreaterThan(md.indexOf('第一段核心机制说明。'));
    expect(md.indexOf('> ❓ 机制边界是否明确？')).toBeLessThan(md.indexOf('第二段数值公式。'));

    const tail = insertNoteBlock(doc, {
      kind: 'tip',
      text: '全局提示',
      author: 'Agent'
    });
    expect('error' in tail).toBe(false);
    expect(tail.markdown).toContain('> [!TIP]\n> Agent: 全局提示');

    const emptyErr = insertNoteBlock(doc, { kind: 'question', text: '   ' });
    expect('error' in emptyErr).toBe(true);
  });

  it('updateBlock 与 deleteBlock 正确更新与删除批注块并守护转普通文本', () => {
    const updated = updateBlock(SAMPLE_DOC, 0, {
      kind: 'disagreement',
      text: '更新后的分歧意见'
    });
    expect('error' in updated).toBe(false);
    const updatedBlocks = parseBlocks(updated.markdown!).blocks;
    expect(updatedBlocks[0]?.kind).toBe('disagreement');
    expect(updatedBlocks[0]?.text).toBe('更新后的分歧意见');
    expect(updatedBlocks[0]?.quote).toBe('这是第一段被批注的文字');

    // 有回复时转普通文本被安全拦截
    const guardReply = updateBlock(SAMPLE_DOC, 0, { kind: 'text' });
    expect('error' in guardReply).toBe(true);

    const deleted = deleteBlock(SAMPLE_DOC, 1);
    expect('error' in deleted).toBe(false);
    expect(parseBlocks(deleted.markdown!).blocks).toHaveLength(2);
    expect(deleted.markdown).not.toContain('没有原文的问题');
    expect(deleted.markdown).not.toContain('\n\n\n');
  });

  it('moveBlock 仅允许同一标题内交换相邻批注', () => {
    const moved = moveBlock(SAMPLE_DOC, 0, 'down');
    expect('error' in moved).toBe(false);
    const blocks = parseBlocks(moved.markdown!).blocks;
    expect(blocks[0]?.text).toBe('没有原文的问题');
    expect(blocks[1]?.text).toBe('有原文的问题');

    const crossHeading = [
      '# 一',
      '> ❓ A',
      '# 二',
      '> ❓ B'
    ].join('\n');
    expect('error' in moveBlock(crossHeading, 0, 'down')).toBe(true);
  });

  it('appendReply 与 toggleReplyAccepted 正确追加回复并切换 ✅ 采纳状态', () => {
    const appended = appendReply(SAMPLE_DOC, 0, '第二条建议', { author: 'Agent' });
    expect('error' in appended).toBe(false);
    const b0 = parseBlocks(appended.markdown!).blocks[0]!;
    expect(b0.replies).toHaveLength(2);
    expect(b0.replies[1]?.text).toBe('Agent: 第二条建议');
    expect(b0.replies[1]?.accepted).toBe(false);

    const toggledOn = toggleReplyAccepted(appended.markdown!, 0, 2);
    expect('error' in toggledOn).toBe(false);
    expect(parseBlocks(toggledOn.markdown!).blocks[0]?.replies[1]?.accepted).toBe(true);

    const toggledOff = toggleReplyAccepted(toggledOn.markdown!, 0, 2);
    expect('error' in toggledOff).toBe(false);
    expect(parseBlocks(toggledOff.markdown!).blocks[0]?.replies[1]?.accepted).toBe(false);

    // 回答块自身采纳切换（replyIndex = 0）
    const answerDoc = '> 💬 这是一个独立回答\n';
    const ansOn = toggleReplyAccepted(answerDoc, 0, 0);
    expect('error' in ansOn).toBe(false);
    expect(parseBlocks(ansOn.markdown!).blocks[0]?.bodyAccepted).toBe(true);
  });

  it('replaceQuoteInDocument 支持指定 quoteOccurrence 精准替换同原文的第 N 次出现', () => {
    const multiDoc = [
      '# 重复原文测试',
      '',
      '第一处提到了核心引擎架构。',
      '',
      '> ❓ 第一处疑问',
      '>',
      '> 原文：核心引擎架构',
      '',
      '第二处也提到了核心引擎架构。',
      '',
      '> ⁉️ 第二处建议改名',
      '>',
      '> 原文：核心引擎架构',
      ''
    ].join('\n');

    // 精准替换第 2 处（occurrence = 1）
    const replaced = replaceQuoteInDocument(multiDoc, 1, '微内核渲染架构', { quoteOccurrence: 1 });
    expect('error' in replaced).toBe(false);
    const out = replaced.markdown!;
    expect(out).toContain('第一处提到了核心引擎架构。');
    expect(out).toContain('第二处也提到了微内核渲染架构。');
    const blocks = parseBlocks(out).blocks;
    expect(blocks[0]?.quote).toBe('核心引擎架构');
    expect(blocks[1]?.quote).toBe('微内核渲染架构');
  });

  it('replaceWithText / replaceWithReply / replyAndReplace 与标点去重完全兼容', () => {
    // 直接替换有原文
    const direct = replaceWithText(SAMPLE_DOC, 0, '改写后的文字。');
    expect('error' in direct).toBe(false);
    expect(direct.markdown).toContain('改写后的文字。');
    expect(direct.markdown).not.toContain('。。');
    expect(parseBlocks(direct.markdown!).blocks[0]?.quote).toBe('改写后的文字。');

    // 直接替换无原文退化为更新批注正文
    const noQuote = replaceWithText(SAMPLE_DOC, 1, '新的问题正文');
    expect('error' in noQuote).toBe(false);
    expect(parseBlocks(noQuote.markdown!).blocks[1]?.text).toBe('新的问题正文');

    // 空内容与原文缺失报错
    expect('error' in replaceWithText(SAMPLE_DOC, 0, '   ')).toBe(true);
    const missing = replaceWithText(SAMPLE_DOC.replace('这是第一段被批注的文字。', '已被改写。'), 0, '新文字');
    expect('error' in missing).toBe(true);

    // 用回复替换原文并自动标记已采纳
    const byReply = replaceWithReply(SAMPLE_DOC, 0, 1);
    expect('error' in byReply).toBe(false);
    const byReplyBlock = parseBlocks(byReply.markdown!).blocks[0]!;
    expect(byReply.markdown).toContain('回复一。');
    expect(byReplyBlock.quote).toBe('回复一');
    expect(byReplyBlock.replies[0]?.accepted).toBe(true);

    // 追加回复并替换 + TIP 块保持类型
    const appended = replyAndReplace(SAMPLE_DOC, 0, '新回复并替换');
    expect('error' in appended).toBe(false);
    const appendedBlock = parseBlocks(appended.markdown!).blocks[0]!;
    expect(appendedBlock.replies).toHaveLength(2);
    expect(appendedBlock.replies[1]?.accepted).toBe(true);
    expect(appended.markdown).toContain('新回复并替换');

    const tip = replyAndReplace(SAMPLE_DOC, 2, '新的提示内容');
    expect('error' in tip).toBe(false);
    const tipBlock = parseBlocks(tip.markdown!).blocks[2]!;
    expect(tipBlock.kind).toBe('tip');
    expect(tipBlock.text).toBe('新的提示内容');
  });

  it('同一行内多次出现相同原文时也能按 quoteOccurrence 精准替换', () => {
    const md = [
      '前段包含关键词，后段再次出现关键词。',
      '',
      '> ❓ 修改第二处',
      '>',
      '> 原文：关键词'
    ].join('\n');

    const res = replaceQuoteInDocument(md, 0, '新术语', { quoteOccurrence: 1 });
    expect('error' in res).toBe(false);
    expect(res.markdown).toContain('前段包含关键词，后段再次出现新术语。');
    expect(parseBlocks(res.markdown!).blocks[0]?.quote).toBe('新术语');
  });

  it('按 afterLine 插入批注时兼容 YAML frontmatter 偏移', () => {
    const md = [
      '---',
      'title: 带头信息',
      '---',
      '# 标题',
      '',
      '第一段正文。',
      '',
      '第二段正文。'
    ].join('\n');

    const inserted = insertNoteBlock(md, {
      kind: 'disagreement',
      text: '建议调整顺序',
      afterLine: 3
    });
    expect('error' in inserted).toBe(false);
    const out = inserted.markdown!;
    expect(out.startsWith('---\ntitle: 带头信息\n---\n')).toBe(true);
    expect(out.indexOf('> ⁉️ 建议调整顺序')).toBeGreaterThan(out.indexOf('第一段正文。'));
    expect(out.indexOf('> ⁉️ 建议调整顺序')).toBeLessThan(out.indexOf('第二段正文。'));
  });

  it('切换回复采纳对越界索引与非回答块 0 索引返回明确错误', () => {
    expect('error' in toggleReplyAccepted(SAMPLE_DOC, 0, 0)).toBe(true);
    expect('error' in toggleReplyAccepted(SAMPLE_DOC, 0, 99)).toBe(true);
    expect('error' in toggleReplyAccepted(SAMPLE_DOC, 99, 1)).toBe(true);
  });
});
