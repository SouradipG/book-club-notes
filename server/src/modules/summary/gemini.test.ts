import {
  ApiError,
  type GenerateContentResponse,
  ThinkingLevel,
} from "@google/genai";
import { describe, expect, it } from "vitest";
import {
  createGeminiModel,
  type GeminiClient,
  generationSettings,
} from "./gemini";
import { type ModelChunk, SummaryModelError } from "./model";

const KEY = "AIza-test-secret-key-0000";

const chunk = (fields: Record<string, unknown>) =>
  fields as unknown as GenerateContentResponse;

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

async function drain(iterable: AsyncIterable<ModelChunk>) {
  const out: ModelChunk[] = [];
  try {
    for await (const c of iterable) out.push(c);
    return { out, error: null as unknown };
  } catch (error) {
    return { out, error };
  }
}

const REQUEST = { systemInstruction: "rules", prompt: '{"notes":[]}' };

describe("generation settings", () => {
  it("asks Gemini 3+ models for minimal thinking, with room for thinking tokens", () => {
    for (const model of [
      "gemini-3.5-flash-lite",
      "gemini-3.8-flash",
      "gemini-4-hydrogen",
    ]) {
      expect(generationSettings(model)).toEqual({
        temperature: 0.2,
        maxOutputTokens: 2048,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
      });
    }
  });

  it("doesn't send the thinking level to older models that don't take it", () => {
    expect(generationSettings("gemini-2.5-flash-lite")).toEqual({
      temperature: 0.2,
      maxOutputTokens: 2048,
    });
  });
});

describe("Gemini adapter (fake SDK client, no network)", () => {
  it("sends the model, the settings, the rules and the abort signal, and passes chunks on", async () => {
    const calls: unknown[] = [];
    const model = createGeminiModel({
      apiKey: KEY,
      model: "gemini-3.5-flash-lite",
      client: fakeClient(async function* () {
        yield chunk({ text: "- One\n" });
        yield chunk({
          text: "- Two\n",
          candidates: [{ finishReason: "STOP" }],
        });
      }, calls),
    });
    const signal = new AbortController().signal;
    expect((await drain(model.stream(REQUEST, signal))).out).toEqual([
      { text: "- One\n" },
      { text: "- Two\n", finishReason: "STOP" },
    ]);
    expect(calls[0]).toEqual({
      model: "gemini-3.5-flash-lite",
      contents: REQUEST.prompt,
      config: {
        temperature: 0.2,
        maxOutputTokens: 2048,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        systemInstruction: "rules",
        abortSignal: signal,
      },
    });
  });

  it.each([
    [429, "busy", false],
    [500, "unavailable", false],
    [503, "unavailable", false],
    [400, "unavailable", true],
    [403, "unavailable", true],
  ])(
    "maps an API error %i to %s, keeping the status and a detail without the key",
    async (status, kind, configHint) => {
      const model = createGeminiModel({
        apiKey: KEY,
        model: "m",
        client: fakeClient(() => {
          throw new ApiError({ message: `boom for key ${KEY}`, status });
        }),
      });
      const { error } = await drain(
        model.stream(REQUEST, new AbortController().signal),
      );
      expect(error).toBeInstanceOf(SummaryModelError);
      const e = error as SummaryModelError;
      expect(e.kind).toBe(kind);
      expect(e.details.status).toBe(status);
      expect(e.details.detail).toContain("boom for key [redacted]");
      expect(JSON.stringify(e.details) + e.message).not.toContain(KEY);
      expect(e.details.detail?.includes("check GEMINI_API_KEY")).toBe(
        configHint,
      );
    },
  );

  it("treats a safety block as a refusal and keeps the finish reason", async () => {
    const model = createGeminiModel({
      apiKey: KEY,
      model: "m",
      client: fakeClient(async function* () {
        yield chunk({ text: "- Partial\n" });
        yield chunk({ candidates: [{ finishReason: "SAFETY" }] });
      }),
    });
    const { out, error } = await drain(
      model.stream(REQUEST, new AbortController().signal),
    );
    expect(out).toEqual([{ text: "- Partial\n" }]);
    expect((error as SummaryModelError).kind).toBe("refused");
    expect((error as SummaryModelError).details.finishReason).toBe("SAFETY");
  });

  it("passes our own cancel through untouched", async () => {
    const controller = new AbortController();
    const model = createGeminiModel({
      apiKey: KEY,
      model: "m",
      client: fakeClient(() => {
        controller.abort();
        throw new DOMException("Aborted", "AbortError");
      }),
    });
    const { error } = await drain(model.stream(REQUEST, controller.signal));
    expect((error as Error).name).toBe("AbortError");
  });
});
