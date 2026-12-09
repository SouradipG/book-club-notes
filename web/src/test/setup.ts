import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterAll, afterEach, beforeAll } from "vitest";
import { server } from "./server";

// findBy*/waitFor give up after 1 s by default, which a busy Windows machine
// or CI runner can exceed on a first render. Tests still fail on content.
configure({ asyncUtilTimeout: 3000 });

// Any request without a handler fails the test, so nothing silently hits the network.
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
  window.localStorage.clear();
});
afterAll(() => server.close());
