/**
 * Designer document state with undo/redo (FR Phase 2B: undo/redo).
 * state = { past: Design[], present: Design | null, future: Design[], selectedId, lastKey, lastAt }
 * Edits sharing a coalesce key within COALESCE_MS (e.g. typing into one field) form one undo step.
 */
export const HISTORY_LIMIT = 100;
export const COALESCE_MS = 1000;

export const initialHistory = { past: [], present: null, future: [], selectedId: null, lastKey: null, lastAt: 0 };

export function designHistoryReducer(state, action) {
  switch (action.type) {
    case 'load':
      return { ...initialHistory, present: action.design, selectedId: null };

    case 'apply': {
      if (action.design === state.present) return state;
      const now = action.now ?? Date.now();
      const coalesce = action.key && action.key === state.lastKey && now - state.lastAt < COALESCE_MS;
      const past = coalesce ? state.past : [...state.past, state.present].slice(-HISTORY_LIMIT);
      return {
        ...state,
        past,
        present: action.design,
        future: [],
        selectedId: action.select !== undefined ? action.select : state.selectedId,
        lastKey: action.key || null,
        lastAt: now,
      };
    }

    case 'undo': {
      if (!state.past.length) return state;
      const previous = state.past[state.past.length - 1];
      return {
        ...state,
        past: state.past.slice(0, -1),
        present: previous,
        future: [state.present, ...state.future],
        lastKey: null,
        selectedId: keepSelection(previous, state.selectedId),
      };
    }

    case 'redo': {
      if (!state.future.length) return state;
      const [next, ...rest] = state.future;
      return { ...state, past: [...state.past, state.present], present: next, future: rest, lastKey: null, selectedId: keepSelection(next, state.selectedId) };
    }

    case 'select':
      return { ...state, selectedId: action.id, lastKey: null };

    default:
      return state;
  }
}

/** Keep the selection only if the component still exists after undo/redo. */
function keepSelection(design, id) {
  if (!id || !design) return null;
  return JSON.stringify(design.components || []).includes(`"id":"${id}"`) ? id : null;
}
