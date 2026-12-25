"use client";

import { useSyncExternalStore } from "react";

/** Same limit as Tailwind's `md:` and `max-md:`. */
const phoneMedia = "(width < 768px)";

function subscribe(listener: () => void) {
  const query = window.matchMedia(phoneMedia);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

/**
 * For content that has to move on phones. Render it once in the right place: a second copy hidden
 * by CSS keeps its own state, and an open dialog inside it turns invisible when the phone is turned.
 */
export function usePhoneScreen() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(phoneMedia).matches,
    () => false,
  );
}
