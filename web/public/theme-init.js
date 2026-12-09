/*
 * Applies a saved light/dark choice before the first paint, so the page never
 * flashes the wrong theme. It's a separate file, loaded by a blocking <script>
 * in <head>, because the CSP allows no inline scripts.
 *
 * With no saved choice it does nothing: the CSS follows the system setting
 * (prefers-color-scheme) by itself. Keep the key and values in step with
 * src/lib/theme.ts.
 */
/* global window, document */
(function () {
  try {
    var saved = window.localStorage.getItem("bcn-theme");
    if (saved === "light" || saved === "dark") {
      document.documentElement.setAttribute("data-theme", saved);
    }
  } catch {
    // Storage blocked (some private modes): fall back to the system setting.
  }
})();
