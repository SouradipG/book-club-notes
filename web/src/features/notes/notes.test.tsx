import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { draftKeys, loadDraft } from "../../lib/drafts";
import { errorJson, useFakeApi } from "../../test/fakeApi";
import { renderApp } from "../../test/render";
import { server } from "../../test/server";

const fake = useFakeApi();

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

    it("blocks saving empty or whitespace-only text", async () => {
      const { user } = await openBook();
      expect(addButton()).toBeDisabled();
      await user.type(newNoteBox(), "   ");
      expect(addButton()).toBeDisabled();
      expect(screen.getByText("0 / 2,000 characters")).toBeInTheDocument();
    });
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

    await user.click(within(item).getByRole("button", { name: "Delete" }));
    expect(fake.current.requestsTo("DELETE", "")).toHaveLength(0); // not yet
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
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    await user.click(screen.getByRole("button", { name: "Keep it" }));
    expect(screen.getByText("Kept note")).toBeInTheDocument();
    expect(fake.current.notes).toHaveLength(1);
  });

  it("treats a note that's already gone as deleted", async () => {
    fake.current.addNote("walden", "Deleted elsewhere");
    const { user } = await openBook();
    await user.click(await screen.findByRole("button", { name: "Delete" }));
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
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    await user.click(screen.getByRole("button", { name: "Yes, delete" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Something went wrong on our side.",
    );
    expect(screen.getByText("Stubborn note")).toBeInTheDocument();
  });
});
