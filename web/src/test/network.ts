import { afterEach } from "vitest";

/**
 * What the browser does when the connection drops or returns: flips
 * navigator.onLine and fires the window event (which TanStack Query listens to).
 */
export function setBrowserOnline(online: boolean): void {
  Object.defineProperty(window.navigator, "onLine", {
    configurable: true,
    get: () => online,
  });
  window.dispatchEvent(new Event(online ? "online" : "offline"));
}

/** Every test starts and ends online. */
export function useBrowserOnline(): void {
  afterEach(() => setBrowserOnline(true));
}
