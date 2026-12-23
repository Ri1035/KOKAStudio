export interface TreeKeyAction {
  select?: boolean
  toggle?: boolean
  move?: -1 | 1
}

/** 树行键盘合同；不处理编辑框、手柄和行尾按钮的事件。 */
export function treeKeyAction(
  key: string,
  { editing, expandable, expanded }: { editing: boolean; expandable: boolean; expanded: boolean },
): TreeKeyAction {
  if (editing) return {}
  if (key === 'ArrowDown') return { move: 1 }
  if (key === 'ArrowUp') return { move: -1 }
  if (expandable && key === 'ArrowRight' && !expanded) return { toggle: true }
  if (expandable && key === 'ArrowLeft' && expanded) return { toggle: true }
  if (key === 'Enter' || key === ' ') return { select: true }
  return {}
}
