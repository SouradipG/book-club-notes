import { act, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import indexHtml from "../../index.html?raw";
import initScript from "../../public/theme-init.js?raw";
import { useFakeApi } from "../test/fakeApi";
import { renderApp } from "../test/render";
import { THEME_STORAGE_KEY } from "./theme";

useFakeApi();

/** jsdom has no matchMedia: a controllable stand-in for the system setting. */
function stubSystemTheme(dark: boolean) {
  const listeners = new Set<() => void>();
  const query = {
    get matches() {
      return dark;
    },
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  vi.stubGlobal("matchMedia", () => query);
  return {
    change(nextDark: boolean) {
      dark = nextDark;
      act(() => listeners.forEach((fn) => fn()));
    },
  };
}

const html = () => document.documentElement;
const toggle = () => screen.getByRole("button", { name: /Switch to/ });

afterEach(() => {
  vi.unstubAllGlobals();
  html().removeAttribute("data-theme");
});

describe("theme toggle", () => {
  it("follows the system setting when nothing is saved, without overriding it", () => {
    const system = stubSystemTheme(true);
    renderApp("/does-not-exist");
    expect(toggle()).toHaveAccessibleName("Switch to light theme");
    expect(html()).not.toHaveAttribute("data-theme"); // the CSS follows the system

    system.change(false);
    expect(toggle()).toHaveAccessibleName("Switch to dark theme");
  });

  it("overrides the system setting and saves the choice", async () => {
    stubSystemTheme(false);
    const { user } = renderApp("/does-not-exist");
    await user.click(toggle());

    expect(html()).toHaveAttribute("data-theme", "dark");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(toggle()).toHaveAccessibleName("Switch to light theme");

    await user.click(toggle());
    expect(html()).toHaveAttribute("data-theme", "light");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
  });

  it("keeps the saved choice after a reload, even when the system setting differs", async () => {
    const system = stubSystemTheme(false);
    const first = renderApp("/does-not-exist");
    await first.user.click(toggle()); // dark
    first.unmount();
    html().removeAttribute("data-theme"); // a fresh page

    renderApp("/does-not-exist");
    expect(html()).toHaveAttribute("data-theme", "dark");
    system.change(false);
    expect(toggle()).toHaveAccessibleName("Switch to light theme");
  });

  it("works without matchMedia or storage", async () => {
    vi.stubGlobal("matchMedia", undefined);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const { user } = renderApp("/does-not-exist");
    expect(toggle()).toHaveAccessibleName("Switch to dark theme");
    await user.click(toggle());
    expect(html()).toHaveAttribute("data-theme", "dark");
    vi.restoreAllMocks();
  });
});

describe("theme before the first paint (public/theme-init.js)", () => {
  const runInit = () => new Function(initScript)();

  it.each(["light", "dark"])("applies a saved %s choice", (theme) => {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    runInit();
    expect(html()).toHaveAttribute("data-theme", theme);
  });

  it("does nothing without a valid saved choice, so the system setting applies", () => {
    runInit();
    expect(html()).not.toHaveAttribute("data-theme");
    window.localStorage.setItem(THEME_STORAGE_KEY, "purple");
    runInit();
    expect(html()).not.toHaveAttribute("data-theme");
  });

  it("doesn't throw when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(runInit).not.toThrow();
    vi.restoreAllMocks();
  });

  it("is loaded by a blocking script in <head>, and the page has no inline scripts (CSP)", () => {
    const doc = new DOMParser().parseFromString(indexHtml, "text/html");
    const init = doc.head.querySelector('script[src="/theme-init.js"]');
    expect(init).not.toBeNull();
    expect(init?.hasAttribute("async")).toBe(false);
    expect(init?.hasAttribute("defer")).toBe(false);
    expect(init?.getAttribute("type")).toBeNull(); // classic script: runs at once
    for (const script of doc.querySelectorAll("script")) {
      expect(script.getAttribute("src")).toBeTruthy();
    }
  });
});
