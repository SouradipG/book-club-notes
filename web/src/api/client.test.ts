import { delay, http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { errorJson } from "../test/fakeApi";
import { setBrowserOnline, useBrowserOnline } from "../test/network";
import { server } from "../test/server";
import { ApiError, REQUEST_TIMEOUT_MS, apiFetch } from "./client";

useBrowserOnline();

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

  describe("offline and timeouts", () => {
    it("waits about 10 seconds before giving up", () => {
      expect(REQUEST_TIMEOUT_MS).toBe(10_000);
    });

    it("fails at once with OFFLINE when the browser says it's offline, without sending anything", async () => {
      let sent = 0;
      server.use(
        http.post("/api/thing", () => {
          sent++;
          return HttpResponse.json({});
        }),
      );
      setBrowserOnline(false);
      await expect(
        apiFetch("/api/thing", { method: "POST", json: {} }),
      ).rejects.toMatchObject({
        status: 0,
        code: "OFFLINE",
        message: "You're offline. Check your connection.",
      });
      expect(sent).toBe(0);
    });

    it("reports a failure as OFFLINE if the connection dropped during the request", async () => {
      server.use(
        http.get("/api/thing", () => {
          setBrowserOnline(false);
          return HttpResponse.error();
        }),
      );
      await expect(apiFetch("/api/thing")).rejects.toMatchObject({
        code: "OFFLINE",
      });
    });

    it("gives up with TIMEOUT and aborts the request, so it can't go out later", async () => {
      let requestSignal: AbortSignal | undefined;
      server.use(
        http.post("/api/thing", async ({ request }) => {
          requestSignal = request.signal;
          await delay("infinite");
          return HttpResponse.json({});
        }),
      );
      const started = Date.now();
      await expect(
        apiFetch("/api/thing", { method: "POST", json: {}, timeoutMs: 50 }),
      ).rejects.toMatchObject({
        status: 0,
        code: "TIMEOUT",
        message: "The server took too long to answer.",
      });
      expect(Date.now() - started).toBeLessThan(2000);
      expect(requestSignal?.aborted).toBe(true);
    });

    it("times out a response whose body never finishes arriving", async () => {
      server.use(
        http.get(
          "/api/thing",
          () =>
            new HttpResponse(
              new ReadableStream({
                start(c) {
                  c.enqueue(new TextEncoder().encode('{"ok":'));
                },
              }),
              { headers: { "Content-Type": "application/json" } },
            ),
        ),
      );
      await expect(
        apiFetch("/api/thing", { timeoutMs: 50 }),
      ).rejects.toMatchObject({ code: "TIMEOUT" });
    });

    it("passes the caller's own abort through untouched (not an error to show)", async () => {
      server.use(
        http.get("/api/thing", async () => {
          await delay("infinite");
          return HttpResponse.json({});
        }),
      );
      const controller = new AbortController();
      const pending = apiFetch("/api/thing", { signal: controller.signal });
      controller.abort();
      const err = await pending.catch((e: unknown) => e);
      expect(err).not.toBeInstanceOf(ApiError);
      expect((err as Error).name).toBe("AbortError");
    });
  });
});
