import { SUMMARY_DAILY_LIMIT, type SummaryUsage } from "@bcn/shared";
import { AppError } from "../../errors/AppError";
import type { BooksService } from "../books/books.service";
import type { NotesRepo } from "../notes/notes.repo";
import { summaryDay } from "./day";
import type { SummaryModel, SummaryRequest } from "./model";
import { buildSummaryRequest } from "./prompt";
import {
  DEFAULT_SUMMARY_TIMEOUTS,
  summarise,
  type SummaryStats,
  type SummaryTimeouts,
} from "./summarise";
import type { UsageRepo } from "./usage.repo";

export interface PreparedSummary {
  request: SummaryRequest;
  notesUsed: number;
  notesTotal: number;
}

/** Proof of a reserved summary, to give back to the same day. */
export interface Reservation {
  readerId: string;
  day: string;
}

export interface SummaryService {
  usage(readerId: string): Promise<SummaryUsage>;
  /** Checks that cost nothing: book exists (404), AI set up (503), notes exist (422). */
  prepare(readerId: string, bookId: string): Promise<PreparedSummary>;
  /** Takes one of today's summaries, or throws 429 AI_LIMIT_REACHED. */
  reserve(readerId: string): Promise<Reservation>;
  release(reservation: Reservation): Promise<void>;
  /** `stats` is filled in as the call goes (timings, chunks), for logging. */
  stream(
    request: SummaryRequest,
    signal: AbortSignal,
    stats: SummaryStats,
  ): AsyncGenerator<string>;
  /** The model's name, for logs; null when AI isn't set up. */
  readonly modelName: string | null;
}

export interface SummaryServiceDeps {
  /** null when GEMINI_API_KEY isn't set. */
  model: SummaryModel | null;
  usage: UsageRepo;
  notes: Pick<NotesRepo, "listForBook">;
  books: Pick<BooksService, "assertBookExists">;
  timeouts?: SummaryTimeouts;
  now?: () => Date;
}

/** Kept a couple of days after the day ends, then deleted by the TTL index. */
const KEEP_MS = 2 * 24 * 60 * 60 * 1000;

const resetTime = (resetsAt: Date) =>
  `${resetsAt.toISOString().slice(11, 16)} UTC`;

export function createSummaryService({
  model,
  usage,
  notes,
  books,
  timeouts = DEFAULT_SUMMARY_TIMEOUTS,
  now = () => new Date(),
}: SummaryServiceDeps): SummaryService {
  return {
    async usage(readerId) {
      const { day, resetsAt } = summaryDay(now());
      const used = Math.min(
        SUMMARY_DAILY_LIMIT,
        await usage.used(readerId, day),
      );
      return {
        configured: model !== null,
        limit: SUMMARY_DAILY_LIMIT,
        used,
        remaining: SUMMARY_DAILY_LIMIT - used,
        resetsAt: resetsAt.toISOString(),
      };
    },

    async prepare(readerId, bookId) {
      await books.assertBookExists(bookId);
      if (!model) {
        throw new AppError(
          503,
          "AI_NOT_CONFIGURED",
          "AI summary isn't set up on this server. Add GEMINI_API_KEY to .env to enable it.",
        );
      }
      const all = await notes.listForBook(readerId, bookId);
      if (all.length === 0) {
        throw new AppError(
          422,
          "NO_NOTES",
          "Add a note first, then I can summarise it.",
        );
      }
      const { request, notesUsed } = buildSummaryRequest(all);
      return { request, notesUsed, notesTotal: all.length };
    },

    async reserve(readerId) {
      const { day, resetsAt } = summaryDay(now());
      const ok = await usage.reserve(
        readerId,
        day,
        SUMMARY_DAILY_LIMIT,
        new Date(resetsAt.getTime() + KEEP_MS),
      );
      if (!ok) {
        throw new AppError(
          429,
          "AI_LIMIT_REACHED",
          `All ${SUMMARY_DAILY_LIMIT} AI summaries for today have been used. More are available after midnight India time (${resetTime(resetsAt)}).`,
        );
      }
      return { readerId, day };
    },

    release: ({ readerId, day }) => usage.release(readerId, day),

    stream(request, signal, stats) {
      if (!model) throw new Error("stream() called without a model");
      return summarise(model, request, signal, timeouts, stats);
    },

    modelName: model?.name ?? null,
  };
}
