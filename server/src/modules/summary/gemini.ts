import {
  ApiError,
  type GenerateContentConfig,
  type GenerateContentParameters,
  type GenerateContentResponse,
  GoogleGenAI,
  ThinkingLevel,
} from "@google/genai";
import { type SummaryModel, SummaryModelError } from "./model";

/** The part of the SDK client we use, so tests can pass a fake (no network). */
export interface GeminiClient {
  models: {
    generateContentStream(
      params: GenerateContentParameters,
    ): Promise<AsyncIterable<GenerateContentResponse>>;
  };
}

interface GeminiOptions {
  apiKey: string;
  model: string;
  client?: GeminiClient;
}

/**
 * Generation settings, in one place. The first two are precautions: live
 * measurements showed the slow cases were a wait before Google's first output
 * (0.4 s to 15 s on the same settings), which the timeouts in summarise.ts
 * leave room for. These settings don't remove that wait.
 *
 * - thinkingLevel MINIMAL: Gemini 3 models can "think" before writing, and
 *   nothing streams while they do. A summary of the reader's own notes needs
 *   no reasoning, so we ask for the lowest level the models offer (Google:
 *   "near-off thinking, lowest latency"). It's already the documented default
 *   for gemini-3.5-flash-lite, but other Gemini 3 models default higher, and
 *   GEMINI_MODEL can change the model. Older (2.x) models don't take this
 *   field, so it's only sent to Gemini 3 and later.
 * - maxOutputTokens 2048: thinking tokens count toward this cap (per Google's
 *   docs), and hitting it ends the answer early or empty. Five bullets of at
 *   most 25 words are about 200 tokens; 2048 leaves room for any thinking,
 *   and the server stops the call after 5 bullets anyway.
 * - temperature 0.2: stick closely to the notes.
 */
export function generationSettings(model: string): GenerateContentConfig {
  const major = Number(/^gemini-(\d+)/.exec(model)?.[1] ?? 0);
  return {
    temperature: 0.2,
    maxOutputTokens: 2048,
    ...(major >= 3
      ? { thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } }
      : {}),
  };
}

const REFUSAL_REASONS = new Set([
  "SAFETY",
  "PROHIBITED_CONTENT",
  "BLOCKLIST",
  "SPII",
  "RECITATION",
]);

/**
 * Google Gemini behind the SummaryModel interface. The API key stays inside
 * the SDK client: it is never logged (error details are scrubbed of it) and
 * never reaches a response.
 */
export function createGeminiModel({
  apiKey,
  model,
  client = new GoogleGenAI({ apiKey }),
}: GeminiOptions): SummaryModel {
  const scrub = (text: string) => text.split(apiKey).join("[redacted]");

  function classify(err: unknown, signal: AbortSignal): unknown {
    if (signal.aborted) return err; // our own cancel or timeout
    if (err instanceof SummaryModelError) return err;
    const status = err instanceof ApiError ? err.status : undefined;
    const kind = status === 429 ? "busy" : "unavailable";
    const configProblem =
      status === 400 || status === 401 || status === 403 || status === 404;
    // Logged by the summary module, in its one line per failure.
    return new SummaryModelError(kind, `Gemini request failed (${kind})`, {
      ...(status !== undefined ? { status } : {}),
      detail:
        scrub(err instanceof Error ? err.message : String(err)).slice(0, 300) +
        (configProblem ? " (check GEMINI_API_KEY and GEMINI_MODEL)" : ""),
    });
  }

  return {
    name: model,
    async *stream(request, signal) {
      try {
        const stream = await client.models.generateContentStream({
          model,
          contents: request.prompt,
          config: {
            ...generationSettings(model),
            systemInstruction: request.systemInstruction,
            // Client-side cancel: closes our connection to Google. (Per the SDK,
            // Google may still finish generating on its side.)
            abortSignal: signal,
          },
        });
        for await (const chunk of stream) {
          const blocked = chunk.promptFeedback?.blockReason;
          const finish = chunk.candidates?.[0]?.finishReason;
          if (blocked || (finish && REFUSAL_REASONS.has(finish))) {
            throw new SummaryModelError("refused", "Gemini refused", {
              finishReason: finish ?? `BLOCKED_${blocked}`,
            });
          }
          yield {
            text: chunk.text ?? "",
            ...(finish ? { finishReason: finish } : {}),
          };
        }
      } catch (err) {
        throw classify(err, signal);
      }
    },
  };
}
