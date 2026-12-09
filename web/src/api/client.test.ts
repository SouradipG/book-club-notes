import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { errorJson } from "../test/fakeApi";
import { server } from "../test/server";
import { ApiError, apiFetch } from "./client";

describe("apiFetch", () => {
  it("returns the parsed JSON body", async () => {
    server.use(http.get("/api/thing", () => HttpResponse.json({ ok: 1 })));
    await expect(apiFetch("/api/thing")).resolves.toEqual({ ok: 1 });
  });

  it("sends JSON bodies with the right content type", async () => {
    let seen: { type: string | null; body: unknown } | undefined;
    server.use(
      http.post("/api/thing", async ({ request }) => {
        seen = {
          type: request.headers.get("Content-Type"),
          body: await request.json(),
        };
        return HttpResponse.json({});
      }),
    );
    await apiFetch("/api/thing", { method: "POST", json: { text: "hi" } });
    expect(seen).toEqual({ type: "application/json", body: { text: "hi" } });
  });

  it("turns the standard error body into an ApiError with code, message and field", async () => {
    server.use(
      http.post("/api/thing", () =>
        errorJson(
          400,
          "NOTE_TOO_LONG",
          "Note text can be at most 2,000 characters.",
          "text",
        ),
      ),
    );
    const error = await apiFetch("/api/thing", {
      method: "POST",
      json: {},
    }).catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 400,
      code: "NOTE_TOO_LONG",
      message: "Note text can be at most 2,000 characters.",
      field: "text",
    });
  });

  it("resolves 204 No Content with undefined", async () => {
    server.use(
      http.delete("/api/thing", () => new HttpResponse(null, { status: 204 })),
    );
    await expect(
      apiFetch("/api/thing", { method: "DELETE" }),
    ).resolves.toBeUndefined();
  });

  it("reports a network failure as NETWORK_ERROR", async () => {
    server.use(http.get("/api/thing", () => HttpResponse.error()));
    await expect(apiFetch("/api/thing")).rejects.toMatchObject({
      status: 0,
      code: "NETWORK_ERROR",
    });
  });

  it("reports a non-JSON error page (e.g. from a proxy) as UNEXPECTED_RESPONSE", async () => {
    server.use(
      http.get(
        "/api/thing",
        () => new HttpResponse("<h1>Bad Gateway</h1>", { status: 502 }),
      ),
    );
    await expect(apiFetch("/api/thing")).rejects.toMatchObject({
      status: 502,
      code: "UNEXPECTED_RESPONSE",
    });
  });
});
