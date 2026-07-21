import { useEffect } from "react";

type KeyMap = Record<string, () => void>;

const INPUT_TAGS = new Set(["TEXTAREA", "INPUT", "SELECT"]);

/**
 * 判断当前焦点元素是否为表单输入元素
 * @param target - 键盘事件的目标元素
 * @returns 是否为表单输入元素
 */
function isInputElement(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  return INPUT_TAGS.has(target.tagName);
}

/**
 * 解析快捷键组合字符串
 * @param combo - 快捷键组合字符串，如 'ctrl+s', 'space'
 * @returns ctrlKey 标识和按键码
 */
function parseKeyCombo(combo: string): { ctrlKey: boolean; key: string } {
  const parts = combo.toLowerCase().split("+");
  const ctrlKey = parts.includes("ctrl");
  const key = parts.filter((p) => p !== "ctrl")[0] || "";
  return { ctrlKey, key };
}

/**
 * 将事件按键映射为标准化按键字符串
 * @param event - 键盘事件
 * @returns 标准化后的按键字符串
 */
function normalizeKey(event: KeyboardEvent): string {
  const keyMap: Record<string, string> = { " ": "space", esc: "escape" };
  return keyMap[event.key.toLowerCase()] || event.key.toLowerCase();
}

/**
 * 全局快捷键 Hook
 * @param keyMap - 快捷键映射表，键为组合字符串，值为回调函数
 * @description 注册全局键盘快捷键，焦点在输入框时抑制非 Ctrl 组合键
 */
export function useHotkeys(keyMap: KeyMap): void {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      const inInput = isInputElement(event.target);
      const key = normalizeKey(event);

      for (const combo of Object.keys(keyMap)) {
        const { ctrlKey: needsCtrl, key: comboKey } = parseKeyCombo(combo);

        if (needsCtrl) {
          if (event.ctrlKey && key === comboKey) {
            event.preventDefault();
            keyMap[combo]();
            return;
          }
        } else {
          if (inInput) continue;
          if (!event.ctrlKey && !event.altKey && !event.metaKey && key === comboKey) {
            event.preventDefault();
            keyMap[combo]();
            return;
          }
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [keyMap]);
}
