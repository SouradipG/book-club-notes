import { screen, within } from "@testing-library/react";
import { delay, http } from "msw";
import { describe, expect, it } from "vitest";
import { errorJson, useFakeApi } from "../test/fakeApi";
import { renderApp } from "../test/render";
import { server } from "../test/server";

const fake = useFakeApi();

describe("book page", () => {
  it("shows the book and an empty notes state", async () => {
    renderApp("/books/walden");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Walden" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Henry David Thoreau/)).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "My notes" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("No notes yet.")).toBeInTheDocument();
    expect(document.title).toBe("Walden | Book Club Notes");
  });

  it("lists the book's notes, pinned first", async () => {
    fake.current.addNote("walden", "Unpinned note");
    fake.current.addNote("walden", "Pinned note", 75);
    renderApp("/books/walden");

    const items = await screen.findAllByRole("listitem");
    const texts = items.map(
      (li) => li.querySelector(".note-text")?.textContent,
    );
    expect(texts).toEqual(["Pinned note", "Unpinned note"]);
    expect(
      within(items[0]!).getByRole("button", { name: "Jump to 1:15" }),
    ).toBeInTheDocument();
  });

  it("shows a proper not-found page for an unknown book", async () => {
    renderApp("/books/moby-dick");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Book not found" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to all books" }),
    ).toHaveAttribute("href", "/");
    expect(document.title).toBe("Book not found | Book Club Notes");
  });

  it("shows a not-found page for an unknown address", () => {
    renderApp("/no/such/page");
    expect(
      screen.getByRole("heading", { level: 1, name: "Page not found" }),
    ).toBeInTheDocument();
  });

  it("shows a retry button when the book fails to load", async () => {
    let failures = 1;
    server.use(
      http.get("/api/books/:bookId", () =>
        failures-- > 0
          ? errorJson(
              500,
              "INTERNAL_ERROR",
              "Something went wrong on our side.",
            )
          : undefined,
      ),
    );
    const { user } = renderApp("/books/walden");
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Something went wrong on our side.");
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Walden" }),
    ).toBeInTheDocument();
  });

  // Two defenses prevent this: the notes cache is keyed by book, and leaving a
  // page aborts its in-flight request. Either alone is enough; this test fails
  // only when both are removed (checked by breaking them on purpose).
  it("never shows the previous book's notes when switching books quickly", async () => {
    fake.current.addNote("walden", "A Walden note");
    fake.current.addNote("meditations", "A Meditations note");
    // Walden's notes are slow, so they arrive AFTER we've moved to Meditations.
    server.use(
      http.get("/api/books/walden/notes", async () => {
        await delay(300);
        return undefined;
      }),
    );
    const { user } = renderApp("/books/walden");
    await screen.findByRole("heading", { level: 1, name: "Walden" });

    await user.click(screen.getByRole("link", { name: "Back to all books" }));
    await user.click(await screen.findByRole("link", { name: /Meditations/ }));

    expect(await screen.findByText("A Meditations note")).toBeInTheDocument();
    await delay(400); // let the slow Walden response land
    expect(
      screen.getByRole("heading", { level: 1, name: "Meditations" }),
    ).toBeInTheDocument();
    expect(screen.getByText("A Meditations note")).toBeInTheDocument();
    expect(screen.queryByText("A Walden note")).not.toBeInTheDocument();
  });
});
