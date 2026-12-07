import {useEffect} from 'react';

import {useReactFlow} from '@xyflow/react';

import {useGraphEditor} from '@/store/graph-editor';

function isEditable(el: Element | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  return false;
}

function shouldIgnore(target: EventTarget | null): boolean {
  if (target instanceof HTMLElement && isEditable(target)) return true;
  return isEditable(document.activeElement);
}

export interface GraphHotkeysOptions {
  /** 읽기 전용이면 문서를 바꾸는 키(되돌리기 · 붙여넣기 · 복제 · 묶기 · 지우기)를 무시한다. */
  readOnly?: boolean;
}

export function useGraphHotkeys({readOnly = false}: GraphHotkeysOptions = {}): void {
  const rf = useReactFlow();

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (shouldIgnore(event.target)) return;

      const mod = event.ctrlKey || event.metaKey;
      const state = useGraphEditor.getState();
      const temp = useGraphEditor.temporal.getState();
      const key = event.key.toLowerCase();
      const edits =
        (mod && ['z', 'y', 'v', 'd'].includes(key)) ||
        (!mod && !event.altKey && !event.shiftKey && key === 'c') ||
        event.key === 'Delete' ||
        event.key === 'Backspace';
      if (readOnly && edits) return;

      if (mod && event.shiftKey && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        temp.redo();
        return;
      }
      if (mod && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        temp.undo();
        return;
      }
      if (mod && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        temp.redo();
        return;
      }
      if (mod && event.key.toLowerCase() === 'c') {
        event.preventDefault();
        state.copySelection();
        return;
      }
      if (mod && event.key.toLowerCase() === 'v') {
        event.preventDefault();
        state.pasteClipboard();
        return;
      }
      if (mod && event.key.toLowerCase() === 'd') {
        event.preventDefault();
        state.duplicateSelection();
        return;
      }
      if (mod && event.key.toLowerCase() === 'a') {
        event.preventDefault();
        state.selectAll();
        return;
      }

      if (!mod && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'c') {
        const hasSelection = state.nodes.some(n => n.selected);
        if (!hasSelection) return;
        event.preventDefault();
        state.wrapSelectionInComment();
        return;
      }

      if (event.key === 'Delete' || event.key === 'Backspace') {
        const hasSelection =
          state.nodes.some(n => n.selected) || state.edges.some(e => e.selected);
        if (!hasSelection) return;
        event.preventDefault();
        state.deleteSelection();
        return;
      }

      if (event.key === 'Escape') {
        state.deselectAll();
        return;
      }

      if (event.key === 'F5') {
        event.preventDefault();
        if (state.isExecuting) {
          state.stopExecution();
        } else {
          void state.executeGraph();
        }
        return;
      }

      if (event.key === 'f' || event.key === 'F') {
        const selected = state.nodes.filter(n => n.selected);
        if (selected.length > 0) {
          event.preventDefault();
          rf.fitView({nodes: selected.map(n => ({id: n.id})), duration: 250});
        } else {
          event.preventDefault();
          rf.fitView({duration: 250});
        }
        return;
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [rf, readOnly]);
}
