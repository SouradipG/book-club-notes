import { setupServer } from "msw/node";

/** Network boundary for tests. Handlers are installed per test (see fakeApi.ts). */
export const server = setupServer();
