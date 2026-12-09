import express from "express";
import { MongoNetworkError } from "mongodb";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { AppError } from "../errors/AppError";
import { errorHandler, notFound } from "./errorHandler";

/**
 * A minimal app using the REAL error handler, with routes that fail in the ways
 * production code can: sync throw, async rejection, AppError, DB errors.
 */
function appThatThrows() {
  const app = express();
  app.get("/sync", () => {
    throw new Error("secret internal detail");
  });
  app.get("/async", async () => {
    await Promise.resolve();
    throw new Error("secret async detail");
  });
  app.get("/app-error", async () => {
    throw new AppError(422, "VALIDATION_ERROR", "Bad thing.", "thing");
  });
  app.get("/db-down", async () => {
    // (Real MongoServerSelectionErrors, which need a live topology to construct,
    // are covered by the API tests against an unreachable database.)
    throw new MongoNetworkError("connection reset");
  });
  app.get("/non-error", async () => {
    throw "a string, not an Error";
  });
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

const INTERNAL = {
  error: {
    code: "INTERNAL_ERROR",
    message: "Something went wrong on our side.",
    field: null,
  },
};

describe("errorHandler", () => {
  it.each(["/sync", "/async", "/non-error"])(
    "turns an unexpected failure at %s into a 500 without leaking details",
    async (path) => {
      const res = await request(appThatThrows()).get(path);
      expect(res.status).toBe(500);
      expect(res.headers["content-type"]).toMatch(/application\/json/);
      expect(res.body).toEqual(INTERNAL);
      expect(res.text).not.toMatch(/secret|stack|at .*\.ts/i);
    },
  );

  it("passes an AppError's status, code, message and field through", async () => {
    const res = await request(appThatThrows()).get("/app-error");
    expect(res.status).toBe(422);
    expect(res.body).toEqual({
      error: {
        code: "VALIDATION_ERROR",
        message: "Bad thing.",
        field: "thing",
      },
    });
  });

  it("maps a database network failure to 503 DATABASE_UNAVAILABLE", async () => {
    const res = await request(appThatThrows()).get("/db-down");
    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      error: {
        code: "DATABASE_UNAVAILABLE",
        message: "The database is unavailable. Please try again shortly.",
        field: null,
      },
    });
  });
});
