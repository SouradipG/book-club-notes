import type { SummaryEvent, SummaryUsage } from "@bcn/shared";
import { act, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { errorJson, useFakeApi } from "../../test/fakeApi";
import { renderApp } from "../../test/render";
import { server } from "../../test/server";

const fake = useFakeApi();
const SUMMARY = "/api/books/walden/summary";

/** A summary response the test feeds one line at a time. */
function controlledStream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start: (c) => void (controller = c),
  });
  let signal: AbortSignal | undefined;
  const handler = http.post(SUMMARY, ({ request }) => {
    signal = request.signal;
    return new HttpResponse(body, {
      headers: { "Content-Type": "application/x-ndjson; charset=utf-8" },
    });
  });
  return {
    handler,
    send: (event: SummaryEvent) =>
      act(() =>
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\u{A}`)),
      ),
    end: () => act(() => controller.close()),
    break: () => act(() => controller.error(new TypeError("network lost"))),
    get aborted() {
      return signal?.aborted ?? false;
    },
  };
}

const usage = (over: Partial<SummaryUsage> = {}): SummaryUsage => ({
  configured: true,
  limit: 10,
  used: 1,
  remaining: 9,
  resetsAt: "2026-12-01T18:30:00.000Z",
  ...over,
});

async function openBook() {
  fake.current.addNote("walden", "Owning less is freeing");
  const utils = renderApp("/books/walden");
  await screen.findByRole("heading", { level: 1, name: "Walden" });
  const card = screen.getByRole("region", { name: "AI summary" });
  return { ...utils, card };
}

const bulletsIn = (card: HTMLElement) =>
  within(card)
    .queryAllByRole("listitem")
    .map((li) => li.textContent);
const liveText = (card: HTMLElement) =>
  card.querySelector("[aria-live]")?.textContent;

describe("AI summary card", () => {
  it("shows how many summaries are left today", async () => {
    fake.current.summaryUsage = usage({ used: 3, remaining: 7 });
    const { card } = await openBook();
    expect(
      await within(card).findByText("7 of 10 left today"),
    ).toBeInTheDocument();
    expect(
      within(card).getByRole("button", { name: "Summarise my notes" }),
    ).toBeEnabled();
  });

  it("streams the bullets in as they arrive, then announces that it's done", async () => {
    const stream = controlledStream();
    server.use(stream.handler);
    const { user, card } = await openBook();
    const button = within(card).getByRole("button", {
      name: "Summarise my notes",
    });
    await user.click(button);

    // The same button becomes Stop, so keyboard focus stays on it.
    expect(button).toHaveAccessibleName("Stop");
    expect(button).toHaveFocus();
    expect(card).toHaveAttribute("aria-busy", "true");
    expect(liveText(card)).toBe("Summarising your notes…");

    stream.send({ type: "bullet", text: "Owning less frees time" });
    await waitFor(() =>
      expect(bulletsIn(card)).toEqual(["Owning less frees time"]),
    );
    expect(button).toHaveAccessibleName("Stop"); // still going

    stream.send({ type: "bullet", text: "Simple living is a choice" });
    stream.send({ type: "done", notesUsed: 1, notesTotal: 1, usage: usage() });
    stream.end();

    await waitFor(() =>
      expect(liveText(card)).toBe("Summary ready: 2 points."),
    );
    expect(bulletsIn(card)).toEqual([
      "Owning less frees time",
      "Simple living is a choice",
    ]);
    expect(card).toHaveAttribute("aria-busy", "false");
    expect(
      within(card).getByText(
        "Made only from your 1 note. AI can make mistakes.",
      ),
    ).toBeInTheDocument();
    expect(within(card).getByText("9 of 10 left today")).toBeInTheDocument();
    expect(button).toHaveAccessibleName("Summarise again");
  });

  it("stops the request when the reader presses Stop, keeping what arrived", async () => {
    const stream = controlledStream();
    server.use(stream.handler);
    const { user, card } = await openBook();
    await user.click(
      within(card).getByRole("button", { name: "Summarise my notes" }),
    );
    stream.send({ type: "bullet", text: "One point" });
    await waitFor(() => expect(bulletsIn(card)).toEqual(["One point"]));

    await user.click(within(card).getByRole("button", { name: "Stop" }));
    await waitFor(() => expect(stream.aborted).toBe(true));
    expect(
      await within(card).findByText("Stopped. Showing what arrived."),
    ).toBeInTheDocument();
    expect(bulletsIn(card)).toEqual(["One point"]);
    expect(liveText(card)).toBe("Summary stopped.");
  });

  it("stops the request when the reader leaves the page", async () => {
    const stream = controlledStream();
    server.use(stream.handler);
    const { user, card } = await openBook();
    await user.click(
      within(card).getByRole("button", { name: "Summarise my notes" }),
    );
    await user.click(screen.getByRole("link", { name: "Back to all books" }));
    await waitFor(() => expect(stream.aborted).toBe(true));
  });

  it("keeps the bullets and says so when the server reports a failure halfway", async () => {
    const stream = controlledStream();
    server.use(stream.handler);
    const { user, card } = await openBook();
    await user.click(
      within(card).getByRole("button", { name: "Summarise my notes" }),
    );
    stream.send({ type: "bullet", text: "Got this far" });
    stream.send({
      type: "error",
      error: {
        code: "AI_UNAVAILABLE",
        message:
          "The AI service isn't responding right now. Please try again later.",
        field: null,
      },
      usage: usage(),
    });
    stream.end();
    expect(await within(card).findByRole("alert")).toHaveTextContent(
      "The summary was cut off. The AI service isn't responding right now. Please try again later. Showing what arrived.",
    );
    expect(bulletsIn(card)).toEqual(["Got this far"]);
    expect(liveText(card)).toBe("The summary was cut off.");
  });

  it("treats a dropped connection as cut off too", async () => {
    const stream = controlledStream();
    server.use(stream.handler);
    const { user, card } = await openBook();
    await user.click(
      within(card).getByRole("button", { name: "Summarise my notes" }),
    );
    stream.send({ type: "bullet", text: "Partial" });
    await waitFor(() => expect(bulletsIn(card)).toEqual(["Partial"]));
    stream.break();
    expect(await within(card).findByRole("alert")).toHaveTextContent(
      "The summary was cut off. The connection was lost before it finished.",
    );
    expect(bulletsIn(card)).toEqual(["Partial"]);
  });

  it.each([
    [
      "AI isn't set up",
      () =>
        errorJson(
          503,
          "AI_NOT_CONFIGURED",
          "AI summary isn't set up on this server. Add GEMINI_API_KEY to .env to enable it.",
        ),
      "AI summary isn't set up on this server. Add GEMINI_API_KEY to .env to enable it.",
    ],
    [
      "the book has no notes",
      () =>
        errorJson(
          422,
          "NO_NOTES",
          "Add a note first, then I can summarise it.",
        ),
      "Add a note first, then I can summarise it.",
    ],
    [
      "the AI service is busy",
      () =>
        errorJson(
          503,
          "AI_BUSY",
          "The AI service is busy right now. Please try again in a minute.",
        ),
      "The AI service is busy right now. Please try again in a minute.",
    ],
    [
      "too many requests from this visitor",
      () =>
        errorJson(
          429,
          "RATE_LIMITED",
          "Too many requests. Please wait a moment and try again.",
        ),
      "Too many requests. Please wait a moment and try again.",
    ],
  ])("explains clearly when %s", async (_label, respond, message) => {
    server.use(http.post(SUMMARY, respond));
    const { user, card } = await openBook();
    await user.click(
      within(card).getByRole("button", { name: "Summarise my notes" }),
    );
    expect(await within(card).findByRole("alert")).toHaveTextContent(message);
    expect(bulletsIn(card)).toEqual([]);
  });

  it("uses the real (default) handler: no notes means the server's message, nothing counted", async () => {
    const { user } = renderApp("/books/frankenstein");
    const card = await screen.findByRole("region", { name: "AI summary" });
    await user.click(
      within(card).getByRole("button", { name: "Summarise my notes" }),
    );
    expect(await within(card).findByRole("alert")).toHaveTextContent(
      "Add a note first, then I can summarise it.",
    );
    expect(fake.current.summaryUsage.used).toBe(0);
  });

  it("clears a stale 'Add a note first' once the reader adds a note", async () => {
    const { user } = renderApp("/books/frankenstein");
    const card = await screen.findByRole("region", { name: "AI summary" });
    await user.click(
      within(card).getByRole("button", { name: "Summarise my notes" }),
    );
    expect(await within(card).findByRole("alert")).toHaveTextContent(
      "Add a note first, then I can summarise it.",
    );

    await user.type(
      screen.getByRole("textbox", { name: "New note" }),
      "A first note",
    );
    await user.click(screen.getByRole("button", { name: "Add note" }));
    expect(
      await screen.findByText("A first note", { selector: ".note-text" }),
    ).toBeInTheDocument();

    await waitFor(() =>
      expect(within(card).queryByRole("alert")).not.toBeInTheDocument(),
    );
    expect(
      within(card).getByRole("button", { name: "Summarise my notes" }),
    ).toBeEnabled();
  });

  it("keeps a finished summary when the notes change", async () => {
    const { user, card } = await openBook();
    await user.click(
      within(card).getByRole("button", { name: "Summarise my notes" }),
    );
    await waitFor(() =>
      expect(bulletsIn(card)).toEqual(["First point", "Second point"]),
    );

    await user.type(
      screen.getByRole("textbox", { name: "New note" }),
      "Another thought",
    );
    await user.click(screen.getByRole("button", { name: "Add note" }));
    expect(
      await screen.findByText("Another thought", { selector: ".note-text" }),
    ).toBeInTheDocument();
    expect(bulletsIn(card)).toEqual(["First point", "Second point"]);
    expect(
      within(card).getByRole("button", { name: "Summarise again" }),
    ).toBeInTheDocument();
  });

  it("gives the reset time in the reader's own time when the daily limit is reached", async () => {
    fake.current.summaryUsage = usage({ used: 10, remaining: 0 });
    server.use(
      http.post(SUMMARY, () =>
        errorJson(
          429,
          "AI_LIMIT_REACHED",
          "All 10 AI summaries for today have been used. More are available after midnight India time (18:30 UTC).",
        ),
      ),
    );
    const { user, card } = await openBook();
    const local = new Intl.DateTimeFormat(undefined, {
      timeStyle: "short",
    }).format(new Date("2026-12-01T18:30:00.000Z"));
    expect(
      await within(card).findByText(`None left today · resets ${local}`),
    ).toBeInTheDocument();
    await user.click(
      within(card).getByRole("button", { name: "Summarise my notes" }),
    );
    expect(await within(card).findByRole("alert")).toHaveTextContent(
      `All 10 of today's AI summaries have been used. More are available at ${local} (your time).`,
    );
  });

  it("shows bullets as plain text, never as HTML", async () => {
    fake.current.summaryBullets = ['<img src=x onerror="alert(1)"> sneaky'];
    const { user, card } = await openBook();
    await user.click(
      within(card).getByRole("button", { name: "Summarise my notes" }),
    );
    await waitFor(() =>
      expect(bulletsIn(card)).toEqual([
        '<img src=x onerror="alert(1)"> sneaky',
      ]),
    );
    expect(card.querySelector("img")).toBeNull();
  });

  it("says when only the newest notes were used", async () => {
    server.use(
      http.post(
        SUMMARY,
        () =>
          new HttpResponse(
            [
              { type: "bullet", text: "A point" },
              { type: "done", notesUsed: 100, notesTotal: 120, usage: usage() },
            ]
              .map((e) => `${JSON.stringify(e)}\u{A}`)
              .join(""),
            { headers: { "Content-Type": "application/x-ndjson" } },
          ),
      ),
    );
    const { user, card } = await openBook();
    await user.click(
      within(card).getByRole("button", { name: "Summarise my notes" }),
    );
    expect(
      await within(card).findByText(
        "Made only from your newest 100 of 120 notes. AI can make mistakes.",
      ),
    ).toBeInTheDocument();
  });
});
