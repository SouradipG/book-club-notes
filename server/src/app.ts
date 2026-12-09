import { randomUUID } from "node:crypto";
import express, { type Express } from "express";
import type { Db } from "mongodb";
import type { Logger } from "pino";
import { pinoHttp } from "pino-http";
import { errorHandler, notFound } from "./http/errorHandler";
import {
  createRateLimiters,
  createSummaryRateLimiter,
  DEFAULT_RATE_LIMITS,
  type RateLimitOptions,
} from "./http/rateLimit";
import { readerContext } from "./http/readerContext";
import { securityHeaders } from "./http/security";
import { webApp } from "./http/webApp";
import { createBooksRepo } from "./modules/books/books.repo";
import { createBooksRouter } from "./modules/books/books.routes";
import { createBooksService } from "./modules/books/books.service";
import { createNotesRepo } from "./modules/notes/notes.repo";
import { createNotesRouter } from "./modules/notes/notes.routes";
import { createNotesService } from "./modules/notes/notes.service";
import { createProgressRepo } from "./modules/progress/progress.repo";
import { createProgressRouter } from "./modules/progress/progress.routes";
import { createProgressService } from "./modules/progress/progress.service";
import type { SummaryModel } from "./modules/summary/model";
import type { SummaryTimeouts } from "./modules/summary/summarise";
import { createSummaryRouter } from "./modules/summary/summary.routes";
import { createSummaryService } from "./modules/summary/summary.service";
import { createUsageRepo } from "./modules/summary/usage.repo";

export interface AppDeps {
  db: Db;
  logger: Logger;
  /** Reverse proxies in front of the app (for the client IP). Default 0. */
  trustProxyHops?: number;
  rateLimits?: RateLimitOptions;
  /** Directory holding the intro video, served at /videos. Omit to not serve it. */
  videoDir?: string;
  /** The built web app (web/dist). Omit when something else serves it (Vite in dev). */
  webDir?: string;
  /** Injectable clock for tests. */
  now?: () => Date;
  /** The AI summary model; omit or null when GEMINI_API_KEY isn't set. */
  summaryModel?: SummaryModel | null;
  /** Defaults: 25 s for the first bullet, 45 s in total. */
  summaryTimeouts?: SummaryTimeouts;
}

/** Large enough for a 2,000-character note of multi-byte emoji, small otherwise. */
export const JSON_BODY_LIMIT = "64kb";

/**
 * Build the Express app without starting a server, so tests (Supertest) and a
 * serverless handler can use it directly. Dependencies are passed in and wired
 * by hand here (the composition root; Spring would do this with DI).
 */
export function createApp({
  db,
  logger,
  trustProxyHops = 0,
  rateLimits = DEFAULT_RATE_LIMITS,
  videoDir,
  webDir,
  now,
  summaryModel = null,
  summaryTimeouts,
}: AppDeps): Express {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", trustProxyHops > 0 ? trustProxyHops : false);

  app.use(securityHeaders());
  app.use(
    pinoHttp({
      logger,
      genReqId: () => randomUUID(),
      customLogLevel: (_req, res, err) =>
        err || res.statusCode >= 500
          ? "error"
          : res.statusCode >= 400
            ? "warn"
            : "info",
    }),
  );

  if (videoDir) {
    // serve-static handles Range requests (206), so the video can be seeked.
    app.use(
      "/videos",
      express.static(videoDir, { index: false, maxAge: "1d" }),
    );
  }

  // Wiring (manual dependency injection).
  const clock = now ? { now } : {};
  const booksService = createBooksService(createBooksRepo(db));
  const notesRepo = createNotesRepo(db);
  const notesService = createNotesService({
    repo: notesRepo,
    books: booksService,
    ...clock,
  });
  const progressService = createProgressService({
    repo: createProgressRepo(db),
    books: booksService,
    ...clock,
  });

  const summaryService = createSummaryService({
    model: summaryModel,
    usage: createUsageRepo(db),
    notes: notesRepo,
    books: booksService,
    ...(summaryTimeouts ? { timeouts: summaryTimeouts } : {}),
    ...clock,
  });

  const api = express.Router();
  api.use(...createRateLimiters(rateLimits));
  api.use(express.json({ limit: JSON_BODY_LIMIT }));
  api.use(readerContext);
  api.get("/health", async (_req, res) => {
    await db.command({ ping: 1 }); // a down DB surfaces as 503 via the error handler
    res.json({ status: "ok" });
  });
  api.use(createBooksRouter(booksService));
  api.use(createNotesRouter(notesService));
  api.use(createProgressRouter(progressService));
  api.use(
    createSummaryRouter(
      summaryService,
      createSummaryRateLimiter(rateLimits),
      logger,
    ),
  );
  app.use("/api", api);

  if (webDir) app.use(webApp(webDir));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
