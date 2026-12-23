import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { isUsableProject } from '../../src/workspaces/game/adapters/fsAdapter';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const GAME_WS_DIR = path.resolve(CURRENT_DIR, '../../src/workspaces/game');

describe('isUsableProject 加载保护', () => {
  it('合法结构可载入', () => {
    expect(isUsableProject({ canvases: [{ id: 'c1', nodes: [], edges: [] }] })).toBe(true);
  });

  it('异常结构一律拒绝，避免被默认项目覆盖', () => {
    expect(isUsableProject(null)).toBe(false);
    expect(isUsableProject('text')).toBe(false);
    expect(isUsableProject({})).toBe(false);
    expect(isUsableProject({ canvases: [] })).toBe(false);
    expect(isUsableProject({ canvases: [{ id: 'c1' }] })).toBe(false);
    expect(isUsableProject({ canvases: [{ id: 'c1', nodes: {}, edges: [] }] })).toBe(false);
  });

  it('Tauri IPC 命令已全部迁移至 game_* 与 core_* 统一命名空间', () => {
    const adapterSrc = fs.readFileSync(path.join(GAME_WS_DIR, 'adapters/fsAdapter.ts'), 'utf8');
    const aiSrc = fs.readFileSync(path.join(GAME_WS_DIR, 'services/aiClient.ts'), 'utf8');
    const invokeRe = /\binvoke(?:<[^>]+>)?\(\s*['"]([^'"]+)['"]/g;

    const commands: string[] = [];
    for (const src of [adapterSrc, aiSrc]) {
      let match: RegExpExecArray | null;
      while ((match = invokeRe.exec(src)) !== null) {
        commands.push(match[1]);
      }
    }

    expect(commands.length).toBe(32);
    for (const cmd of commands) {
      expect(cmd.startsWith('game_') || cmd.startsWith('core_')).toBe(true);
    }
  });
});
