import { useCallback, useEffect, useState } from "react";

/**
 * Light/dark theme. With no saved choice the CSS follows the system setting;
 * a saved choice is put on <html data-theme="..."> and wins. public/theme-init.js
 * applies the saved choice before the first paint, using the same key.
 */
export type Theme = "light" | "dark";

export const THEME_STORAGE_KEY = "bcn-theme";

const DARK_QUERY = "(prefers-color-scheme: dark)";

export function loadSavedTheme(): Theme | null {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    return saved === "light" || saved === "dark" ? saved : null;
  } catch {
    return null;
  }
}

function saveTheme(theme: Theme): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Storage unavailable: the choice lasts for this page view only.
  }
}

const systemPrefersDark = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia(DARK_QUERY).matches;

/** The theme on screen and a toggle that saves the opposite as the reader's choice. */
export function useTheme(): { theme: Theme; toggle: () => void } {
  const [saved, setSaved] = useState<Theme | null>(loadSavedTheme);
  const [systemDark, setSystemDark] = useState(systemPrefersDark);

  // Follow live changes to the system setting (it only shows while nothing is saved).
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(DARK_QUERY);
    const onChange = () => setSystemDark(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (saved) document.documentElement.setAttribute("data-theme", saved);
    else document.documentElement.removeAttribute("data-theme");
  }, [saved]);

  const theme: Theme = saved ?? (systemDark ? "dark" : "light");

  const toggle = useCallback(() => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    saveTheme(next);
    setSaved(next);
  }, [theme]);

  return { theme, toggle };
}
