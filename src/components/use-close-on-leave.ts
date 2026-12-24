"use client";

import { useLayoutEffect, useRef } from "react";

/**
 * Closes a page's dialog when the user leaves the page ("back", for example). Next.js
 * keeps the page they left alive in the background with its state, so the dialog would
 * otherwise be open again, with old values, when they return. Leaving runs the effects'
 * cleanup, as unmounting does.
 */
export function useCloseOnLeave(close: () => void) {
  const latest = useRef(close);
  useLayoutEffect(() => {
    latest.current = close;
  });
  useLayoutEffect(() => () => latest.current(), []);
}

/**
 * For a dialog that waits for an answer: whether the user has left its page meanwhile. The
 * answer then mustn't navigate, or close a dialog they have opened since.
 */
export function useHasLeft() {
  const hasLeft = useRef(false);
  useLayoutEffect(() => {
    hasLeft.current = false;
    return () => {
      hasLeft.current = true;
    };
  }, []);
  return hasLeft;
}
