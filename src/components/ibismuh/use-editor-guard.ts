"use client";

import { useEffect } from "react";

/** Report only live edits. A clean editor must never block navigation. */
export function useEditorGuard(dirty: boolean, report?: (dirty: boolean) => void) {
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    report?.(true);
    window.addEventListener("beforeunload", warn);
    return () => {
      report?.(false);
      window.removeEventListener("beforeunload", warn);
    };
  }, [dirty, report]);
}
