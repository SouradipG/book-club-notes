/**
 * The boundary to the language model. The app depends only on this interface;
 * gemini.ts implements it for Google Gemini, and tests use a fake, so no test
 * ever calls a real model. (Spring AI's ChatModel plays the same role.)
 */
export interface SummaryRequest {
  /** Fixed rules (prompt.ts). Never contains reader text. */
  systemInstruction: string;
  /** The notes as a JSON document: data only. */
  prompt: string;
}

export interface SummaryModel {
  readonly name: string;
  /**
   * Text as it is generated. Must stop (reject or end) when `signal` aborts:
   * the reader cancelled, a timeout fired, or enough bullets have arrived.
   */
  stream(request: SummaryRequest, signal: AbortSignal): AsyncIterable<string>;
}

export type ModelFailure = "busy" | "unavailable" | "refused";

/** A provider failure, already classified for the reader. */
export class SummaryModelError extends Error {
  override name = "SummaryModelError";
  constructor(
    readonly kind: ModelFailure,
    message: string,
  ) {
    super(message);
  }
}
