"use client";

import { useEffect, useRef, useState } from "react";

export const STAMP_CONFIRMATION_MS = 3000;

// Per-member feedback: other customers remain available during confirmation.
export function useStampConfirmation() {
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const [confirmed, setConfirmed] = useState<ReadonlySet<string>>(() => new Set());

  useEffect(() => {
    const active = timers.current;
    return () => {
      for (const timer of active.values()) clearTimeout(timer);
      active.clear();
    };
  }, []);

  function isActive(memberId: string) {
    return timers.current.has(memberId);
  }

  function show(memberId: string) {
    const previous = timers.current.get(memberId);
    if (previous !== undefined) clearTimeout(previous);
    setConfirmed(current => new Set(current).add(memberId));
    const timer = setTimeout(() => {
      if (timers.current.get(memberId) !== timer) return;
      timers.current.delete(memberId);
      setConfirmed(current => {
        const next = new Set(current);
        next.delete(memberId);
        return next;
      });
    }, STAMP_CONFIRMATION_MS);
    timers.current.set(memberId, timer);
  }

  return { confirmed, isActive, show };
}
