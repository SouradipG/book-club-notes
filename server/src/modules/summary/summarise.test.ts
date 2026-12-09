import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeModel } from "../../../test/fakeModel";
import type { SummaryRequest } from "./model";
import { DEFAULT_SUMMARY_TIMEOUTS, summarise } from "./summarise";

const REQUEST: SummaryRequest = { systemInstruction: "rules", prompt: "{}" };

async function collect(gen: AsyncGenerator<string>) {
  const out: string[] = [];
  try {
    for await (const b of gen) out.push(b);
    return { out, error: null };
  } catch (error) {
    return { out, error };
  }
}

afterEach(() => {
  vi.useRealTimers();
});

describe("summarise timeouts (defaults, with fake timers)", () => {
  it("defaults to 15 s for the first bullet and 45 s in total", () => {
    expect(DEFAULT_SUMMARY_TIMEOUTS).toEqual({
      firstBulletTimeoutMs: 15_000,
      totalTimeoutMs: 45_000,
    });
  });

  it("gives up 15 s after starting if no bullet has arrived, and stops the model", async () => {
    vi.useFakeTimers();
    const fake = fakeModel(["hang"]);
    const run = collect(
      summarise(fake.model, REQUEST, new AbortController().signal),
    );
    await vi.advanceTimersByTimeAsync(14_999);
    expect(fake.lastAborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const { out, error } = await run;
    expect(out).toEqual([]);
    expect(error).toMatchObject({ status: 504, code: "AI_TIMEOUT" });
    expect(fake.lastAborted).toBe(true);
  });

  it("allows a slow but steady answer up to 45 s in total, then cuts it off", async () => {
    vi.useFakeTimers();
    const fake = fakeModel([
      { wait: 10_000 },
      "- One\n",
      { wait: 20_000 },
      "- Two\n",
      { wait: 20_000 },
      "- Three\n",
    ]);
    const run = collect(
      summarise(fake.model, REQUEST, new AbortController().signal),
    );
    await vi.advanceTimersByTimeAsync(45_000);
    const { out, error } = await run;
    expect(out).toEqual(["One", "Two"]);
    expect(error).toMatchObject({ code: "AI_TIMEOUT" });
  });

  it("stops even a model that ignores its abort signal", async () => {
    vi.useFakeTimers();
    const stubborn = {
      name: "stubborn",
      // Never resolves and never looks at the signal.
      stream: () => ({
        [Symbol.asyncIterator]: () => ({
          next: () => new Promise<never>(() => {}),
        }),
      }),
    };
    const run = collect(
      summarise(stubborn, REQUEST, new AbortController().signal),
    );
    await vi.advanceTimersByTimeAsync(15_000);
    expect((await run).error).toMatchObject({ code: "AI_TIMEOUT" });
  });

  it("passes the reader's cancel through as an abort, not an AI error", async () => {
    const fake = fakeModel(["- One\n", "hang"]);
    const cancel = new AbortController();
    const gen = summarise(fake.model, REQUEST, cancel.signal);
    expect((await gen.next()).value).toBe("One");
    const next = gen.next();
    cancel.abort();
    await expect(next).rejects.toMatchObject({ name: "AbortError" });
    expect(fake.lastAborted).toBe(true);
  });
});
