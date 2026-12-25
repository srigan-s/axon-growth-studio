"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Counter that increases only when `value` changes after the first render. Used for feedback that
 * must follow confirmed data (for example an approval that the server now reports), never for the
 * initial value and never for a click that has not been confirmed.
 */
export function useChangePulse(value: unknown): number {
  const previous = useRef(value);
  const [pulse, setPulse] = useState(0);
  useEffect(() => {
    if (previous.current !== value) {
      previous.current = value;
      setPulse((n) => n + 1);
    }
  }, [value]);
  return pulse;
}

/** Counter that increases when `fire` is called; call it only after a mutation has succeeded. */
export function useConfirmedPulse(): [number, () => void] {
  const [pulse, setPulse] = useState(0);
  return [pulse, useCallback(() => setPulse((n) => n + 1), [])];
}
