import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { REQUEST_TIMEOUT_MS } from "../../api/client";
import { draftKeys, loadDraft, saveDraft } from "../../lib/drafts";
import { errorJson, useFakeApi } from "../../test/fakeApi";
import { chooseNoteAction } from "../../test/menu";
import { setBrowserOnline, useBrowserOnline } from "../../test/network";
import { renderApp } from "../../test/render";
import { server } from "../../test/server";

const fake = useFakeApi();
useBrowserOnline();
afterEach(() => {
  vi.useRealTimers();
});

const BOOK_URL = "/books/walden";
const NEW_DRAFT = draftKeys.newNote("walden");

async function openBook() {
  const utils = renderApp(BOOK_URL);
  await screen.findByRole("heading", { level: 1, name: "Walden" });
  return utils;
}

const newNoteBox = () => screen.getByRole("textbox", { name: "New note" });
const addButton = () => screen.getByRole("button", { name: /Add note|Saving/ });
const noteTexts = () =>
  screen
    .queryAllByRole("listitem")
    .map((li) => li.querySelector(".note-text")?.textContent);

describe("adding a note", () => {
  it("saves the note, shows it, clears the box and the stored draft", async () => {
    const { user } = await openBook();
    await user.type(newNoteBox(), "Simplify, simplify.");
    await user.click(addButton());

    expect(await screen.findByText("Simplify, simplify.")).toBeInTheDocument();
    expect(newNoteBox()).toHaveValue("");
    expect(loadDraft(NEW_DRAFT)).toBeNull();
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Note saved."),
    );
    expect(fake.current.notes).toHaveLength(1);
  });

  it("keeps the draft in storage while typing, and restores it after a reload", async () => {
    const first = await openBook();
    await first.user.type(newNoteBox(), "Half-written thought");
    expect(loadDraft(NEW_DRAFT)?.text).toBe("Half-written thought");

    first.unmount(); // e.g. tab closed or page refreshed
    await openBook();
    expect(newNoteBox()).toHaveValue("Half-written thought");
    expect(screen.getByText("Restored your unsaved text.")).toBeInTheDocument();
  });

  it("hides 'Restored your unsaved text.' once the restored draft is saved", async () => {
    saveDraft(NEW_DRAFT, { text: "Left over from a failed save" });
    const { user } = await openBook();
    expect(newNoteBox()).toHaveValue("Left over from a failed save");
    expect(screen.getByText("Restored your unsaved text.")).toBeInTheDocument();

    await user.click(addButton());
    expect(
      await screen.findByText("Left over from a failed save", {
        selector: ".note-text",
      }),
    ).toBeInTheDocument();
    expect(newNoteBox()).toHaveValue("");
    expect(
      screen.queryByText("Restored your unsaved text."),
    ).not.toBeInTheDocument();
  });

  it("never throws away the text when a save fails, and says so", async () => {
    server.use(
      http.post("/api/books/walden/notes", () =>
        errorJson(500, "INTERNAL_ERROR", "Something went wrong on our side."),
      ),
    );
    const { user } = await openBook();
    await user.type(newNoteBox(), "Precious words");
    await user.click(addButton());

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Something went wrong on our side. Your text has been kept, so you can try again.",
    );
    expect(newNoteBox()).toHaveValue("Precious words");
    expect(loadDraft(NEW_DRAFT)?.text).toBe("Precious words");
    expect(addButton()).toBeEnabled();
  });

  it("does not duplicate a note when a save succeeded but its response was lost", async () => {
    const keys: (string | null)[] = [];
    let firstAttempt = true;
    server.use(
      http.post("/api/books/walden/notes", async ({ request }) => {
        const key = request.headers.get("Idempotency-Key");
        keys.push(key);
        if (!firstAttempt) return undefined; // retries reach the fake API as normal
        firstAttempt = false;
        // The server stores the note under this key, but the response is lost.
        const { text } = (await request.json()) as { text: string };
        fake.current.create("walden", text, key ?? undefined);
        return HttpResponse.error();
      }),
    );

    const { user } = await openBook();
    await user.type(newNoteBox(), "Only once");
    await user.click(addButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Can't reach the server.",
    );

    await user.click(addButton()); // the user retries

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Note saved."),
    );
    expect(keys).toHaveLength(2);
    expect(keys[0]).toMatch(/^[0-9a-f]{32}$/);
    expect(keys[1]).toBe(keys[0]); // same key on retry
    expect(fake.current.notes).toHaveLength(1); // no duplicate
    expect(noteTexts()).toEqual(["Only once"]);
  });

  it("sends one request when the button is double-clicked during a slow save", async () => {
    server.use(
      http.post("/api/books/walden/notes", async () => {
        await delay(200);
        return undefined;
      }),
    );
    const { user } = await openBook();
    await user.type(newNoteBox(), "Tapped twice");
    await user.dblClick(addButton());

    expect(addButton()).toHaveTextContent("Saving...");
    expect(addButton()).toBeDisabled();
    expect(
      await screen.findByText("Tapped twice", { selector: ".note-text" }),
    ).toBeInTheDocument();
    expect(fake.current.requestsTo("POST", "/notes")).toHaveLength(1);
    expect(fake.current.notes).toHaveLength(1);
  });

  it("sends one request when the form is submitted twice in a row (e.g. Enter pressed twice)", async () => {
    server.use(
      http.post("/api/books/walden/notes", async () => {
        await delay(100);
        return undefined;
      }),
    );
    const { user } = await openBook();
    await user.type(newNoteBox(), "Enter pressed twice");
    const form = newNoteBox().closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);

    expect(
      await screen.findByText("Enter pressed twice", {
        selector: ".note-text",
      }),
    ).toBeInTheDocument();
    expect(fake.current.requestsTo("POST", "/notes")).toHaveLength(1);
  });

  describe("character counter (same rule as the API)", () => {
    it("allows exactly 2,000 characters and blocks 2,001", async () => {
      const { user } = await openBook();
      await user.click(newNoteBox());
      await user.paste("a".repeat(2000));
      expect(screen.getByText("2,000 / 2,000 characters")).toBeInTheDocument();
      expect(addButton()).toBeEnabled();
      expect(newNoteBox()).toHaveAttribute("aria-invalid", "false");

      await user.type(newNoteBox(), "a");
      expect(
        screen.getByText("2,001 / 2,000 characters, 1 over the limit"),
      ).toBeInTheDocument();
      expect(addButton()).toBeDisabled();
      expect(newNoteBox()).toHaveAttribute("aria-invalid", "true");
    });

    it("counts an emoji as one character", async () => {
      const family = "\u{1F468}\u{200D}\u{1F469}\u{200D}\u{1F467}";
      const { user } = await openBook();
      await user.click(newNoteBox());
      await user.paste(family.repeat(2000));
      expect(screen.getByText("2,000 / 2,000 characters")).toBeInTheDocument();
      expect(addButton()).toBeEnabled();
    });

    it("blocks saving text with no visible characters, and says why", async () => {
      const { user } = await openBook();
      await user.type(newNoteBox(), "\u{200B}\u{200B}");
      expect(addButton()).toBeDisabled();
      expect(
        screen.getByText("2 / 2,000 characters, nothing visible to save"),
      ).toBeInTheDocument();
      await user.type(newNoteBox(), "a");
      expect(addButton()).toBeEnabled();
    });

    it("blocks saving empty or whitespace-only text", async () => {
      const { user } = await openBook();
      expect(addButton()).toBeDisabled();
      await user.type(newNoteBox(), "   ");
      expect(addButton()).toBeDisabled();
      expect(screen.getByText("0 / 2,000 characters")).toBeInTheDocument();
    });
  });
});

describe("saving offline or on a bad connection", () => {
  const hangingSave = (onRequest?: (request: Request) => Promise<void>) =>
    http.post("/api/books/walden/notes", async ({ request }) => {
      await onRequest?.(request);
      await delay("infinite");
      return undefined;
    });

  it("fails straight away when offline, keeps the text, and never saves later on its own", async () => {
    const { user } = await openBook();
    await user.type(newNoteBox(), "Written on a plane");
    setBrowserOnline(false);
    await user.click(addButton());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You're offline. Check your connection. Your text has been kept, so you can try again.",
    );
    expect(addButton()).toHaveTextContent("Add note");
    expect(addButton()).toBeEnabled();
    expect(newNoteBox()).toHaveValue("Written on a plane");
    expect(loadDraft(NEW_DRAFT)?.text).toBe("Written on a plane");
    expect(fake.current.requestsTo("POST", "/notes")).toHaveLength(0);

    // Back online: nothing is sent until the reader asks.
    setBrowserOnline(true);
    await delay(300);
    expect(fake.current.requestsTo("POST", "/notes")).toHaveLength(0);

    await user.click(addButton());
    expect(
      await screen.findByText("Written on a plane", { selector: ".note-text" }),
    ).toBeInTheDocument();
    expect(fake.current.notes).toHaveLength(1);
  });

  it("gives up after the timeout, keeps the text, and aborts the request", async () => {
    let signal: AbortSignal | undefined;
    server.use(
      hangingSave(async (request) => {
        signal = request.signal;
      }),
    );
    const { user } = await openBook();
    await user.type(newNoteBox(), "Slow network");
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await user.click(addButton());
    expect(addButton()).toHaveTextContent("Saving...");

    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 100);
    expect(addButton()).toHaveTextContent("Saving...");
    await vi.advanceTimersByTimeAsync(200);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The server took too long to answer. Your text has been kept, so you can try again.",
    );
    expect(newNoteBox()).toHaveValue("Slow network");
    expect(signal?.aborted).toBe(true); // the browser drops it: no late save
    expect(fake.current.notes).toHaveLength(0);
  });

  it("reuses the same key on retry, so a timed-out save that did reach the server isn't duplicated", async () => {
    const keys: (string | null)[] = [];
    server.use(
      http.post("/api/books/walden/notes", async ({ request }) => {
        const key = request.headers.get("Idempotency-Key");
        keys.push(key);
        if (keys.length > 1) return undefined; // the retry reaches the fake API
        // The server stores the note, then the response never arrives.
        const { text } = (await request.clone().json()) as { text: string };
        fake.current.create("walden", text, key ?? undefined);
        await delay("infinite");
        return undefined;
      }),
    );
    const { user } = await openBook();
    await user.type(newNoteBox(), "Exactly once");
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await user.click(addButton());
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 100);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The server took too long to answer.",
    );
    vi.useRealTimers();

    await user.click(addButton());
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Note saved."),
    );
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]); // same key on retry
    expect(fake.current.notes).toHaveLength(1); // no duplicate
    expect(noteTexts()).toEqual(["Exactly once"]);
  });

  it("clears the previous status message as soon as a new save starts", async () => {
    const { user } = await openBook();
    await user.type(newNoteBox(), "First");
    await user.click(addButton());
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Note saved."),
    );

    server.use(hangingSave());
    await user.type(newNoteBox(), "Second");
    await user.click(addButton());
    expect(addButton()).toHaveTextContent("Saving...");
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});

describe("editing a note", () => {
  it("edits a note and clears the edit draft", async () => {
    const note = fake.current.addNote("walden", "Original text");
    const { user } = await openBook();
    await user.click(await screen.findByRole("button", { name: "Edit" }));

    const box = screen.getByRole("textbox", { name: "Edit note" });
    expect(box).toHaveValue("Original text");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled(); // unchanged

    await user.clear(box);
    await user.type(box, "Better text");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(
      await screen.findByText("Better text", { selector: ".note-text" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("textbox", { name: "Edit note" }),
    ).not.toBeInTheDocument();
    expect(loadDraft(draftKeys.editNote("walden", note.id))).toBeNull();
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Note updated."),
    );
    expect(screen.getByRole("button", { name: "Edit" })).toHaveFocus();
  });

  it("keeps an edit that failed to save, including across a reload", async () => {
    fake.current.addNote("walden", "Original text");
    server.use(
      http.patch("/api/books/walden/notes/:noteId", () =>
        errorJson(
          503,
          "DATABASE_UNAVAILABLE",
          "The database is unavailable. Please try again shortly.",
        ),
      ),
    );
    const first = await openBook();
    await first.user.click(await screen.findByRole("button", { name: "Edit" }));
    const box = screen.getByRole("textbox", { name: "Edit note" });
    await first.user.clear(box);
    await first.user.type(box, "Unsaved edit");
    await first.user.click(
      screen.getByRole("button", { name: "Save changes" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The database is unavailable.",
    );
    expect(box).toHaveValue("Unsaved edit");

    first.unmount();
    await openBook();
    // The editor reopens on its own with the unsaved text.
    expect(
      await screen.findByRole("textbox", { name: "Edit note" }),
    ).toHaveValue("Unsaved edit");
    expect(screen.getByText("Restored your unsaved text.")).toBeInTheDocument();
  });

  it("doesn't show 'Restored' again after a restored edit is saved", async () => {
    const note = fake.current.addNote("walden", "Original text");
    saveDraft(draftKeys.editNote("walden", note.id), { text: "Restored edit" });
    const { user } = await openBook();
    // The editor reopens on its own with the restored edit.
    const box = await screen.findByRole("textbox", { name: "Edit note" });
    expect(box).toHaveValue("Restored edit");
    expect(screen.getByText("Restored your unsaved text.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(
      await screen.findByText("Restored edit", { selector: ".note-text" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Restored your unsaved text."),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByRole("textbox", { name: "Edit note" })).toHaveValue(
      "Restored edit",
    );
    expect(
      screen.queryByText("Restored your unsaved text."),
    ).not.toBeInTheDocument();
  });

  it("discards the edit draft on cancel", async () => {
    const note = fake.current.addNote("walden", "Original text");
    const { user } = await openBook();
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    await user.type(
      screen.getByRole("textbox", { name: "Edit note" }),
      " plus more",
    );
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(
      screen.getByText("Original text", { selector: ".note-text" }),
    ).toBeInTheDocument();
    expect(loadDraft(draftKeys.editNote("walden", note.id))).toBeNull();
    expect(fake.current.requestsTo("PATCH", note.id)).toHaveLength(0);
  });
});

describe("deleting a note", () => {
  it("asks for confirmation, then deletes", async () => {
    fake.current.addNote("walden", "Doomed note");
    const { user } = await openBook();
    const item = (await screen.findByText("Doomed note")).closest("li")!;

    await chooseNoteAction(user, "Delete", item);
    expect(fake.current.requestsTo("DELETE", "")).toHaveLength(0); // not yet
    // Asking moves focus to the safe choice.
    expect(within(item).getByRole("button", { name: "Keep it" })).toHaveFocus();
    await user.click(within(item).getByRole("button", { name: "Yes, delete" }));

    await waitFor(() =>
      expect(screen.queryByText("Doomed note")).not.toBeInTheDocument(),
    );
    expect(fake.current.notes).toHaveLength(0);
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Note deleted."),
    );
    expect(screen.getByRole("heading", { name: "My notes" })).toHaveFocus();
  });

  it("can back out of deleting", async () => {
    fake.current.addNote("walden", "Kept note");
    const { user } = await openBook();
    await screen.findByText("Kept note");
    await chooseNoteAction(user, "Delete");
    await user.click(screen.getByRole("button", { name: "Keep it" }));
    expect(screen.getByText("Kept note")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit" })).toHaveFocus();
    expect(fake.current.notes).toHaveLength(1);
  });

  it("treats a note that's already gone as deleted", async () => {
    fake.current.addNote("walden", "Deleted elsewhere");
    const { user } = await openBook();
    await screen.findByText("Deleted elsewhere");
    await chooseNoteAction(user, "Delete");
    fake.current.notes.length = 0; // e.g. an earlier attempt already deleted it
    await user.click(screen.getByRole("button", { name: "Yes, delete" }));

    await waitFor(() =>
      expect(screen.queryByText("Deleted elsewhere")).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows an error and keeps the note when the delete fails", async () => {
    fake.current.addNote("walden", "Stubborn note");
    server.use(
      http.delete("/api/books/walden/notes/:noteId", () =>
        errorJson(500, "INTERNAL_ERROR", "Something went wrong on our side."),
      ),
    );
    const { user } = await openBook();
    await screen.findByText("Stubborn note");
    await chooseNoteAction(user, "Delete");
    await user.click(screen.getByRole("button", { name: "Yes, delete" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Something went wrong on our side.",
    );
    expect(screen.getByText("Stubborn note")).toBeInTheDocument();
  });
});

describe("note actions menu", () => {
  const trigger = () => screen.getByRole("button", { name: "More actions" });
  const items = () =>
    screen.getAllByRole("menuitem").map((item) => item.textContent);

  it("keeps Edit visible and puts the other actions in the menu", async () => {
    fake.current.addNote("walden", "Plain note");
    fake.current.addNote("walden", "Pinned note", 20);
    const { user } = await openBook();
    const pinned = (await screen.findByText("Pinned note")).closest("li")!;
    const plain = screen.getByText("Plain note").closest("li")!;

    expect(within(plain).getByRole("button", { name: "Edit" })).toBeVisible();
    expect(
      within(plain).queryByRole("button", { name: "Delete" }),
    ).not.toBeInTheDocument();

    await user.click(
      within(plain).getByRole("button", { name: "More actions" }),
    );
    expect(items()).toEqual(["Pin to current time", "Delete"]);
    await user.keyboard("{Escape}");

    await user.click(
      within(pinned).getByRole("button", { name: "More actions" }),
    );
    expect(items()).toEqual(["Move pin to current time", "Unpin", "Delete"]);
  });

  it("works from the keyboard: arrows, Home, End, and Escape back to the button", async () => {
    fake.current.addNote("walden", "Pinned note", 20);
    const { user } = await openBook();
    await screen.findByText("Pinned note");
    expect(trigger()).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger()).toHaveAttribute("aria-expanded", "false");
    expect(trigger()).toHaveAccessibleDescription("Pinned note");

    act(() => trigger().focus());
    await user.keyboard("{Enter}");
    expect(trigger()).toHaveAttribute("aria-expanded", "true");
    const menuItem = (name: string) => screen.getByRole("menuitem", { name });
    expect(menuItem("Move pin to current time")).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(menuItem("Unpin")).toHaveFocus();
    await user.keyboard("{End}");
    expect(menuItem("Delete")).toHaveFocus();
    await user.keyboard("{ArrowDown}"); // wraps round
    expect(menuItem("Move pin to current time")).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(menuItem("Delete")).toHaveFocus();
    await user.keyboard("{Home}");
    expect(menuItem("Move pin to current time")).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger()).toHaveFocus();
    expect(trigger()).toHaveAttribute("aria-expanded", "false");

    await user.keyboard("{ArrowUp}"); // opens on the last item
    expect(menuItem("Delete")).toHaveFocus();
  });

  it("closes on Tab and on a click outside, without doing anything", async () => {
    fake.current.addNote("walden", "Some note");
    const { user } = await openBook();
    await screen.findByText("Some note");

    await user.click(trigger());
    expect(screen.getByRole("menu")).toBeInTheDocument();
    await user.click(screen.getByRole("heading", { name: "My notes" }));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    await user.click(trigger());
    await user.tab();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(fake.current.requests.filter((r) => r.method !== "GET")).toEqual([]);
  });
});
