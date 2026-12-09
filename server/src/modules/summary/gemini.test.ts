import { ApiError, type GenerateContentResponse } from "@google/genai";
import { pino } from "pino";
import { describe, expect, it } from "vitest";
import { createGeminiModel, type GeminiClient } from "./gemini";
import { SummaryModelError } from "./model";

const KEY = "AIza-test-secret-key-0000";

/** Captures log lines so tests can check the key never appears. */
function capturingLogger() {
  const lines: string[] = [];
  const logger = pino(
    { level: "debug" },
    { write: (line: string) => void lines.push(line) },
  );
  return { logger, lines };
}

const chunk = (fields: Partial<GenerateContentResponse> & { text?: string }) =>
  fields as GenerateContentResponse;

function fakeClient(
  run: () => AsyncIterable<GenerateContentResponse>,
  calls: unknown[] = [],
): GeminiClient {
  return {
    models: {
      generateContentStream: async (params) => {
        calls.push(params);
        return run();
      },
    },
  };
}

async function drain(iterable: AsyncIterable<string>) {
  const out: string[] = [];
  try {
    for await (const t of iterable) out.push(t);
    return { out, error: null as unknown };
  } catch (error) {
    return { out, error };
  }
}

const REQUEST = { systemInstruction: "rules", prompt: '{"notes":[]}' };

describe("Gemini adapter (fake SDK client, no network)", () => {
  it("sends the configured model, the rules as the system instruction, and the abort signal", async () => {
    const calls: unknown[] = [];
    const { logger } = capturingLogger();
    const model = createGeminiModel({
      apiKey: KEY,
      model: "gemini-3.5-flash-lite",
      logger,
      client: fakeClient(async function* () {
        yield chunk({ text: "- One\n" });
        yield chunk({ text: "- Two\n" });
      }, calls),
    });
    const signal = new AbortController().signal;
    expect((await drain(model.stream(REQUEST, signal))).out).toEqual([
      "- One\n",
      "- Two\n",
    ]);
    expect(calls[0]).toMatchObject({
      model: "gemini-3.5-flash-lite",
      contents: REQUEST.prompt,
      config: { systemInstruction: "rules", abortSignal: signal },
    });
    expect(model.name).toBe("gemini-3.5-flash-lite");
  });

  it.each([
    [429, "busy"],
    [500, "unavailable"],
    [503, "unavailable"],
    [400, "unavailable"],
    [403, "unavailable"],
  ])(
    "maps an API error %i to %s, and never logs the key",
    async (status, kind) => {
      const { logger, lines } = capturingLogger();
      const model = createGeminiModel({
        apiKey: KEY,
        model: "m",
        logger,
        client: fakeClient(() => {
          throw new ApiError({ message: `boom for key ${KEY}`, status });
        }),
      });
      const { error } = await drain(
        model.stream(REQUEST, new AbortController().signal),
      );
      expect(error).toBeInstanceOf(SummaryModelError);
      expect((error as SummaryModelError).kind).toBe(kind);
      expect((error as Error).message).not.toContain(KEY);
      expect(lines.join("\n")).not.toContain(KEY);
      expect(lines.join("\n")).toContain("[redacted]");
    },
  );

  it("treats a safety block as a refusal", async () => {
    const { logger } = capturingLogger();
    const model = createGeminiModel({
      apiKey: KEY,
      model: "m",
      logger,
      client: fakeClient(async function* () {
        yield chunk({ text: "- Partial\n" });
        yield chunk({ candidates: [{ finishReason: "SAFETY" }] } as never);
      }),
    });
    const { out, error } = await drain(
      model.stream(REQUEST, new AbortController().signal),
    );
    expect(out).toEqual(["- Partial\n"]);
    expect((error as SummaryModelError).kind).toBe("refused");
  });

  it("passes our own cancel through untouched", async () => {
    const { logger, lines } = capturingLogger();
    const controller = new AbortController();
    const model = createGeminiModel({
      apiKey: KEY,
      model: "m",
      logger,
      client: fakeClient(() => {
        controller.abort();
        throw new DOMException("Aborted", "AbortError");
      }),
    });
    const { error } = await drain(model.stream(REQUEST, controller.signal));
    expect((error as Error).name).toBe("AbortError");
    expect(lines).toHaveLength(0);
  });
});
