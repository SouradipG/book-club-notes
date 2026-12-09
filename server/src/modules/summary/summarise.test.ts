import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeModel } from "../../../test/fakeModel";
import type { SummaryRequest } from "./model";
import { DEFAULT_SUMMARY_TIMEOUTS, emptyStats, summarise } from "./summarise";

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
  it("defaults to 35 s for the first bullet and 50 s in total", () => {
    expect(DEFAULT_SUMMARY_TIMEOUTS).toEqual({
      firstBulletTimeoutMs: 35_000,
      totalTimeoutMs: 50_000,
    });
  });

  it("gives up 35 s after starting if no bullet has arrived, and stops the model", async () => {
    vi.useFakeTimers();
    const fake = fakeModel(["hang"]);
    const run = collect(
      summarise(fake.model, REQUEST, new AbortController().signal),
    );
    await vi.advanceTimersByTimeAsync(34_999);
    expect(fake.lastAborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const { out, error } = await run;
    expect(out).toEqual([]);
    expect(error).toMatchObject({ status: 504, code: "AI_TIMEOUT" });
    expect(fake.lastAborted).toBe(true);
  });

  it("allows a slow but steady answer up to 50 s in total, then cuts it off", async () => {
    vi.useFakeTimers();
    const fake = fakeModel([
      { wait: 10_000 },
      "- One\n",
      { wait: 20_000 },
      "- Two\n",
      { wait: 25_000 }, // would arrive at 55 s: after the 50 s cut-off
      "- Three\n",
    ]);
    const run = collect(
      summarise(fake.model, REQUEST, new AbortController().signal),
    );
    await vi.advanceTimersByTimeAsync(50_000);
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
    await vi.advanceTimersByTimeAsync(35_000);
    expect((await run).error).toMatchObject({ code: "AI_TIMEOUT" });
  });

  it("records when the first chunk and the first bullet arrived, and the finish reason", async () => {
    vi.useFakeTimers();
    const fake = fakeModel([
      { wait: 3_000 },
      "Here are the points:\u{A}- Fir", // first chunk at 3 s, no bullet yet
      { wait: 2_000 },
      "st\u{A}", // first bullet complete at 5 s
      { wait: 1_000 },
      { finish: "STOP", text: "- Second\u{A}" },
    ]);
    const stats = emptyStats();
    const run = collect(
      summarise(
        fake.model,
        REQUEST,
        new AbortController().signal,
        undefined,
        stats,
      ),
    );
    await vi.advanceTimersByTimeAsync(6_000);
    expect((await run).out).toEqual(["First", "Second"]);
    expect(stats).toEqual({
      msToFirstChunk: 3_000,
      msToFirstBullet: 5_000,
      totalMs: 6_000,
      chunks: 3,
      bullets: 2,
      finishReason: "STOP",
      providerStatus: null,
      providerDetail: null,
    });
  });

  it("records a timeout with text arriving but no complete bullet", async () => {
    vi.useFakeTimers();
    const fake = fakeModel([
      { wait: 1_000 },
      "- A bullet that never ends",
      "hang",
    ]);
    const stats = emptyStats();
    const run = collect(
      summarise(
        fake.model,
        REQUEST,
        new AbortController().signal,
        undefined,
        stats,
      ),
    );
    await vi.advanceTimersByTimeAsync(35_000);
    expect((await run).error).toMatchObject({ code: "AI_TIMEOUT" });
    expect(stats).toMatchObject({
      msToFirstChunk: 1_000,
      msToFirstBullet: null,
      chunks: 1,
      bullets: 0,
      totalMs: 35_000,
    });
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
