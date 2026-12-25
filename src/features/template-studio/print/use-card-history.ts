import { useCallback, useState } from "react";
import type { PrintCard } from "@/shared/print-card/document";

type History = { past: PrintCard[]; present: PrintCard; future: PrintCard[] };

export function useCardHistory(initial: PrintCard) {
  const [history, setHistory] = useState<History>({ past: [], present: initial, future: [] });
  const change = useCallback(
    (update: (card: PrintCard) => PrintCard) =>
      setHistory((current) => {
        const next = update(current.present);
        return next === current.present
          ? current
          : { past: [...current.past.slice(-49), current.present], present: next, future: [] };
      }),
    [],
  );
  const undo = useCallback(
    () =>
      setHistory((current) => {
        const previous = current.past.at(-1);
        return previous
          ? {
              past: current.past.slice(0, -1),
              present: previous,
              future: [current.present, ...current.future],
            }
          : current;
      }),
    [],
  );
  const redo = useCallback(
    () =>
      setHistory((current) => {
        const [next, ...future] = current.future;
        return next ? { past: [...current.past, current.present], present: next, future } : current;
      }),
    [],
  );
  return {
    card: history.present,
    change,
    undo,
    redo,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
  };
}
