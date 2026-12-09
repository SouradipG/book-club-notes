import {
  ApiError,
  GoogleGenAI,
  type GenerateContentParameters,
  type GenerateContentResponse,
} from "@google/genai";
import type { Logger } from "pino";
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
  logger: Logger;
  client?: GeminiClient;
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
  logger,
  client = new GoogleGenAI({ apiKey }),
}: GeminiOptions): SummaryModel {
  const scrub = (text: string) => text.split(apiKey).join("[redacted]");

  function classify(err: unknown, signal: AbortSignal): unknown {
    if (signal.aborted) return err; // our own cancel or timeout
    if (err instanceof SummaryModelError) return err;
    const status = err instanceof ApiError ? err.status : undefined;
    const kind = status === 429 ? "busy" : "unavailable";
    logger.warn(
      {
        model,
        status,
        detail: scrub(err instanceof Error ? err.message : String(err)).slice(
          0,
          300,
        ),
        hint:
          status === 400 || status === 401 || status === 403 || status === 404
            ? "check GEMINI_API_KEY and GEMINI_MODEL"
            : undefined,
      },
      "gemini request failed",
    );
    return new SummaryModelError(kind, `Gemini request failed (${kind})`);
  }

  return {
    name: model,
    async *stream(request, signal) {
      try {
        const stream = await client.models.generateContentStream({
          model,
          contents: request.prompt,
          config: {
            systemInstruction: request.systemInstruction,
            // Client-side cancel: closes our connection to Google. (Per the SDK,
            // Google may still finish generating on its side.)
            abortSignal: signal,
            temperature: 0.2,
            maxOutputTokens: 600,
          },
        });
        for await (const chunk of stream) {
          const blocked = chunk.promptFeedback?.blockReason;
          const finish = chunk.candidates?.[0]?.finishReason;
          if (blocked || (finish && REFUSAL_REASONS.has(finish))) {
            logger.warn({ model, blocked, finish }, "gemini refused");
            throw new SummaryModelError("refused", "Gemini refused");
          }
          const text = chunk.text;
          if (text) yield text;
        }
      } catch (err) {
        throw classify(err, signal);
      }
    },
  };
}
