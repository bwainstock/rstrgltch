import { useCallback, useEffect, useReducer } from "react";
import { DEFAULT_EDIT, restoreSettings, type Edit } from "../core/edit";

const STORAGE_KEY = "rstrgltch:settings:v1";
const HISTORY_LIMIT = 100;
/** Changes to the same control within this time undo as one step. */
const MERGE_WINDOW_MS = 700;

export interface History {
  past: Edit[];
  present: Edit;
  future: Edit[];
  lastControl: string | null;
  lastTime: number;
}

export type HistoryAction =
  | {
      type: "change";
      control: string;
      time: number;
      update: (edit: Edit) => Edit;
    }
  | { type: "replace"; update: (edit: Edit) => Edit }
  | { type: "undo" }
  | { type: "redo" };

export function historyReducer(state: History, action: HistoryAction): History {
  switch (action.type) {
    case "change": {
      const present = action.update(state.present);
      if (present === state.present) return state;
      const merge =
        state.lastControl === action.control &&
        action.time - state.lastTime < MERGE_WINDOW_MS;
      return {
        past: merge
          ? state.past
          : [...state.past, state.present].slice(-HISTORY_LIMIT),
        present,
        future: [],
        lastControl: action.control,
        lastTime: action.time,
      };
    }
    case "replace":
      return {
        past: [],
        present: action.update(state.present),
        future: [],
        lastControl: null,
        lastTime: 0,
      };
    case "undo": {
      const previous = state.past.at(-1);
      if (!previous) return state;
      return {
        past: state.past.slice(0, -1),
        present: previous,
        future: [state.present, ...state.future],
        lastControl: null,
        lastTime: 0,
      };
    }
    case "redo": {
      const [next, ...future] = state.future;
      if (!next) return state;
      return {
        past: [...state.past, state.present],
        present: next,
        future,
        lastControl: null,
        lastTime: 0,
      };
    }
  }
}

function loadInitial(): History {
  let saved: unknown = null;
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
  } catch {
    // Storage is blocked or damaged. Start from the defaults.
  }
  return {
    past: [],
    present: { ...DEFAULT_EDIT, ...restoreSettings(saved) },
    future: [],
    lastControl: null,
    lastTime: 0,
  };
}

export type ChangeEdit = (control: string, update: (edit: Edit) => Edit) => void;

export function useEditor() {
  const [history, dispatch] = useReducer(historyReducer, undefined, loadInitial);
  const { tone, sheet } = history.present;

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ tone, sheet }));
    } catch {
      // Saving settings is a convenience. The app works without it.
    }
  }, [tone, sheet]);

  const change: ChangeEdit = useCallback((control, update) => {
    dispatch({ type: "change", control, time: performance.now(), update });
  }, []);
  const replace = useCallback((update: (edit: Edit) => Edit) => {
    dispatch({ type: "replace", update });
  }, []);
  const undo = useCallback(() => dispatch({ type: "undo" }), []);
  const redo = useCallback(() => dispatch({ type: "redo" }), []);

  return {
    edit: history.present,
    change,
    replace,
    undo,
    redo,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
  };
}
