import { randomUUID } from "node:crypto";
import express, { type Express } from "express";
import type { Db } from "mongodb";
import type { Logger } from "pino";
import { pinoHttp } from "pino-http";
import { errorHandler, notFound } from "./http/errorHandler";
import { createBooksRepo } from "./modules/books/books.repo";
import { createBooksRouter } from "./modules/books/books.routes";
import { createBooksService } from "./modules/books/books.service";

export interface AppDeps {
  db: Db;
  logger: Logger;
}

/** Large enough for a 2,000-character note of multi-byte emoji, small otherwise. */
export const JSON_BODY_LIMIT = "64kb";

/**
 * Build the Express app without starting a server, so tests (Supertest) and a
 * serverless handler can use it directly. Dependencies are passed in and wired
 * by hand here (the composition root; Spring would do this with DI).
 */
export function createApp({ db, logger }: AppDeps): Express {
  const app = express();
  app.disable("x-powered-by");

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
  app.use(express.json({ limit: JSON_BODY_LIMIT }));

  const api = express.Router();
  api.get("/health", async (_req, res) => {
    await db.command({ ping: 1 }); // a down DB surfaces as 503 via the error handler
    res.json({ status: "ok" });
  });
  api.use(createBooksRouter(createBooksService(createBooksRepo(db))));
  app.use("/api", api);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
