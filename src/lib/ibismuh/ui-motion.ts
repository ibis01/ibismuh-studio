// 2026-12 P2/P3 (remote review) — JS-driven scrolling must respect
// prefers-reduced-motion. The global CSS rule (globals.css) only covers CSS
// scroll-behavior; every direct `element.scrollIntoView({ behavior: "smooth" })`
// bypasses it and animates the scroll even for users who asked the OS for
// reduced motion. Route all smooth scrolls through this helper: reduced-
// motion users get instant ("auto") positioning instead.
//
// Pure client helper — no server imports, safe in any "use client" component.

export interface RespectMotionScrollOptions {
  block?: ScrollLogicalPosition;
  inline?: ScrollLogicalPosition;
}

/** True when the user prefers reduced motion (SSR-safe: false without window). */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * scrollIntoView with the reduced-motion law applied: "auto" positioning for
 * users who prefer reduced motion, "smooth" for everyone else.
 */
export function scrollIntoViewRespectMotion(
  el: Element | null | undefined,
  opts: RespectMotionScrollOptions = {}
): void {
  if (!el) return;
  el.scrollIntoView({
    behavior: prefersReducedMotion() ? "auto" : "smooth",
    block: opts.block ?? "start",
    inline: opts.inline ?? "nearest",
  });
}
