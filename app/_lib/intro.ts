const KEY = "gs-intro-v2";

/**
 * Plays the branded introduction once per browser-tab session, when the signed-in workspace shell
 * first appears (not when the document loads, which may be the sign-in page or an auth loading
 * screen). Called from a layout effect, after hydration, so it can never cause a hydration mismatch.
 * The overlay is CSS-only and ignores pointer events: the shell underneath is already rendered and
 * interactive, and nothing waits for it. Reduced-motion users never see it (see motion.css).
 */
export function playIntroOnce(): void {
  try {
    if (sessionStorage.getItem(KEY)) return;
    sessionStorage.setItem(KEY, "1");
    document.documentElement.setAttribute("data-intro", "play");
  } catch {
    // Storage can be unavailable (private mode, blocked site data): skip the intro.
  }
}
