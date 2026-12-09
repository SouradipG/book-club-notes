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

/** One piece of the streamed answer. */
export interface ModelChunk {
  text: string;
  /** Why the model stopped (e.g. "STOP", "MAX_TOKENS"), on the chunk that says so. */
  finishReason?: string;
}

export interface SummaryModel {
  readonly name: string;
  /**
   * The answer as it is generated. Must stop (reject or end) when `signal`
   * aborts: the reader cancelled, a timeout fired, or enough bullets arrived.
   */
  stream(
    request: SummaryRequest,
    signal: AbortSignal,
  ): AsyncIterable<ModelChunk>;
}

export type ModelFailure = "busy" | "unavailable" | "refused";

export interface ModelFailureDetails {
  /** The model's finish reason, when it explains the failure (e.g. "SAFETY"). */
  finishReason?: string;
  /** The provider's HTTP status, if it answered with an error. */
  status?: number;
  /** The provider's error message, with the API key removed. */
  detail?: string;
}

/** A provider failure, already classified for the reader. */
export class SummaryModelError extends Error {
  override name = "SummaryModelError";
  constructor(
    readonly kind: ModelFailure,
    message: string,
    readonly details: ModelFailureDetails = {},
  ) {
    super(message);
  }
}
