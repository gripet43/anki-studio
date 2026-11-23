// ============================================================================
// 窗口标题栏拖拽目标过滤回归测试
//
// 钉住：
//   1. 普通标题栏空白区 / 文本节点 / 非 Element target 可触发拖拽（isNonDragTarget === false）；
//   2. 按钮、表单控件、链接、label、[data-no-drag] 以及挂载在标题栏内的原生 [popover] /
//      dialog / listbox / menu 浮层绝不能误触窗口拖拽或双击最大化。
// ============================================================================

import { section, test, equal } from '../harness';
import {
  isNonDragTarget,
  WINDOW_NON_DRAG_SELECTOR,
} from '../../../frontend/src/utils/windowDrag';

section('windowDrag · 拖拽区交互控件与浮层保护');

test('非 Element target 与普通标题栏区域允许拖拽', () => {
  equal(isNonDragTarget(null), false);
  equal(isNonDragTarget({ nodeType: 3 } as unknown as EventTarget), false);
  const plainHeader = {
    closest: () => null,
  };
  equal(isNonDragTarget(plainHeader as unknown as EventTarget), false);
});

test('按钮、输入框、label、data-no-drag 与 popover/dialog/menu 浮层屏蔽拖拽', () => {
  const blockedTokens = [
    'button',
    'input',
    'textarea',
    'select',
    'a',
    'label',
    '[data-no-drag]',
    '[popover]',
    '[role="dialog"]',
    '[role="listbox"]',
    '[role="menu"]',
  ];

  for (const token of blockedTokens) {
    equal(
      WINDOW_NON_DRAG_SELECTOR.includes(token),
      true,
      `WINDOW_NON_DRAG_SELECTOR must include ${token}`
    );
    const fakeEl = {
      closest: (selector: string) => (selector.includes(token) ? { matched: token } : null),
    };
    equal(
      isNonDragTarget(fakeEl as unknown as EventTarget),
      true,
      `target matching ${token} must not start window drag`
    );
  }
});
