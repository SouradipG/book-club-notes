import {
  SUMMARY_CONTENT_TYPE,
  type SummaryEvent,
  type SummaryUsageResponse,
} from "@bcn/shared";
import { type RequestHandler, Router } from "express";
import type { Logger } from "pino";
import { z } from "zod";
import { mapError } from "../../http/errorHandler";
import { parseInput } from "../../http/validate";
import { parseBookId } from "../books/books.schemas";
import { emptyStats, type SummaryStats } from "./summarise";
import type { SummaryService } from "./summary.service";

const EmptyBody = z.strictObject({}, { error: "Request body must be empty." });

/**
 * POST /books/:bookId/summary streams the summary as NDJSON (one SummaryEvent
 * per line). Nothing is sent until the first bullet is ready, so every failure
 * before that is an ordinary JSON error with a real status code, and the
 * reserved summary is given back. Once a bullet has been sent the summary
 * counts, even if the stream is then cut off or the reader stops it.
 */
export function createSummaryRouter(
  service: SummaryService,
  limitSummaries: RequestHandler,
  logger: Logger,
): Router {
  const router = Router();

  /**
   * One line per model call: how long it took to get going and what came
   * back. Never the note text and never the key (the provider detail has the
   * key removed by the adapter).
   */
  const logCall = (
    level: "info" | "warn",
    message: string,
    bookId: string,
    stats: SummaryStats,
    extra: Record<string, unknown> = {},
  ) =>
    logger[level](
      {
        bookId,
        model: service.modelName,
        ...extra,
        msToFirstChunk: stats.msToFirstChunk,
        msToFirstBullet: stats.msToFirstBullet,
        totalMs: stats.totalMs,
        chunks: stats.chunks,
        bullets: stats.bullets,
        finishReason: stats.finishReason,
        ...(stats.providerStatus !== null
          ? { providerStatus: stats.providerStatus }
          : {}),
        ...(stats.providerDetail !== null
          ? { providerDetail: stats.providerDetail }
          : {}),
      },
      message,
    );

  router.get("/summary/usage", async (_req, res) => {
    const body: SummaryUsageResponse = {
      usage: await service.usage(res.locals.readerId),
    };
    res.json(body);
  });

  router.post("/books/:bookId/summary", limitSummaries, async (req, res) => {
    const readerId: string = res.locals.readerId;
    const bookId = parseBookId(String(req.params.bookId));
    parseInput(EmptyBody, req.body ?? {});

    const prepared = await service.prepare(readerId, bookId); // 404, 503, 422
    const reservation = await service.reserve(readerId); // 429

    // The reader cancelled or left: stop the model call.
    const cancel = new AbortController();
    const onClose = () => {
      if (!res.writableFinished) cancel.abort();
    };
    res.on("close", onClose);

    const write = (event: SummaryEvent) => {
      // One line per event, written straight away (no compression or
      // buffering in this app; the headers below stop proxies buffering).
      res.write(`${JSON.stringify(event)}\n`);
    };

    let sent = 0;
    const stats = emptyStats();
    try {
      for await (const text of service.stream(
        prepared.request,
        cancel.signal,
        stats,
      )) {
        if (sent === 0) {
          res.status(200);
          res.setHeader(
            "Content-Type",
            `${SUMMARY_CONTENT_TYPE}; charset=utf-8`,
          );
          res.setHeader("Cache-Control", "no-cache, no-transform");
          res.setHeader("X-Accel-Buffering", "no");
          res.flushHeaders();
        }
        write({ type: "bullet", text });
        sent++;
      }
      write({
        type: "done",
        notesUsed: prepared.notesUsed,
        notesTotal: prepared.notesTotal,
        usage: await service.usage(readerId),
      });
      res.end();
      logCall("info", "AI summary done", bookId, stats);
    } catch (err) {
      if (cancel.signal.aborted) {
        logCall("info", "AI summary stopped by the reader", bookId, stats);
      } else {
        logCall("warn", "AI summary failed", bookId, stats, {
          reason: mapError(err).code,
        });
      }
      if (sent === 0) {
        // Nothing reached the reader, so this summary doesn't count.
        await service.release(reservation);
        if (cancel.signal.aborted) return; // they left; nobody to answer
        throw err; // the error handler sends the JSON error
      }
      if (cancel.signal.aborted) return; // stopped mid-way: it counts
      const { code, message, field } = mapError(err);
      write({
        type: "error",
        error: { code, message, field },
        usage: await service.usage(readerId),
      });
      res.end();
    } finally {
      res.off("close", onClose);
    }
  });

  return router;
}
