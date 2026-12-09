import type { RequestHandler } from "express";

/** The single demo reader. There is no login in this version. */
export const DEMO_READER_ID = "demo-reader";

/**
 * Decides who the request acts for and puts it on res.locals.readerId.
 * Every reader-owned record stores this id and every query filters by it, so
 * adding real authentication later means changing only this middleware (e.g.
 * reading a verified session) and not migrating data.
 * (Spring equivalent: a OncePerRequestFilter populating the SecurityContext.)
 */
export const readerContext: RequestHandler = (_req, res, next) => {
  res.locals.readerId = DEMO_READER_ID;
  next();
};
