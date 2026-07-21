import { useRef, useState, useCallback } from "react";

const MAX_HISTORY_SIZE = 50;

interface UseUndoRedoReturn<T> {
  push: (state: T) => void;
  undo: () => T | null;
  redo: () => T | null;
  canUndo: boolean;
  canRedo: boolean;
  clear: () => void;
}

/**
 * 通用撤销/重做 Hook
 * @description 管理状态的撤销/重做历史，内部追踪当前状态，
 * 推入新状态时自动将变更前状态保存到历史栈
 * @template T - 状态类型
 */
export function useUndoRedo<T>(): UseUndoRedoReturn<T> {
  const past = useRef<T[]>([]);
  const future = useRef<T[]>([]);
  const present = useRef<T | undefined>(undefined);
  const [, setRevision] = useState(0);

  const bump = useCallback(() => setRevision((r) => r + 1), []);

  /**
   * 推入新状态，将变更前的状态自动保存到历史栈
   * @param state - 变更后的新状态
   */
  const push = useCallback(
    (state: T): void => {
      if (present.current !== undefined) {
        past.current.push(present.current);
        if (past.current.length > MAX_HISTORY_SIZE) {
          past.current.shift();
        }
      }
      present.current = state;
      future.current = [];
      bump();
    },
    [bump],
  );

  /**
   * 撤销：返回上一个状态，无历史时返回 null
   * @returns 上一个状态，或 null 表示无法撤销
   */
  const undo = useCallback((): T | null => {
    if (past.current.length === 0) return null;
    if (present.current !== undefined) {
      future.current.push(present.current);
    }
    present.current = past.current.pop()!;
    bump();
    return present.current;
  }, [bump]);

  /**
   * 重做：返回下一个状态，无可重做内容时返回 null
   * @returns 下一个状态，或 null 表示无法重做
   */
  const redo = useCallback((): T | null => {
    if (future.current.length === 0) return null;
    if (present.current !== undefined) {
      past.current.push(present.current);
    }
    present.current = future.current.pop()!;
    bump();
    return present.current;
  }, [bump]);

  /**
   * 清空历史记录、重做栈和当前状态
   */
  const clear = useCallback((): void => {
    past.current = [];
    future.current = [];
    present.current = undefined;
    bump();
  }, [bump]);

  return {
    push,
    undo,
    redo,
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
    clear,
  };
}
