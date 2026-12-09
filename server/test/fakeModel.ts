import type {
  SummaryModel,
  SummaryRequest,
} from "../src/modules/summary/model";

/**
 * A scripted stand-in for the language model, so no test calls a real one.
 * Each step is a text chunk, a pause, a failure, or "hang" (never answers
 * until aborted). Every call is recorded with its request and signal.
 */
export type Step =
  | string
  | { wait: number }
  | { fail: unknown }
  | { finish: string; text?: string }
  | "hang";

const abortError = () => new DOMException("Aborted", "AbortError");

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(abortError());
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(abortError());
      },
      { once: true },
    );
  });
}

export function fakeModel(script: Step[] | (() => Step[])) {
  const calls: { request: SummaryRequest; signal: AbortSignal }[] = [];
  const model: SummaryModel = {
    name: "fake-model",
    async *stream(request, signal) {
      calls.push({ request, signal });
      for (const step of typeof script === "function" ? script() : script) {
        if (signal.aborted) throw abortError();
        if (typeof step === "string") {
          if (step === "hang") await pause(1e9, signal);
          else yield { text: step };
        } else if ("wait" in step) await pause(step.wait, signal);
        else if ("finish" in step)
          yield { text: step.text ?? "", finishReason: step.finish };
        else throw step.fail;
      }
    },
  };
  return {
    model,
    calls,
    /** Whether the most recent call was told to stop. */
    get lastAborted() {
      return calls.at(-1)?.signal.aborted ?? false;
    },
  };
}

export const bullets = (n: number, prefix = "Point") =>
  Array.from({ length: n }, (_, i) => `- ${prefix} ${i + 1}\n`);
