import { screen, within } from "@testing-library/react";
import axe from "axe-core";
import { describe, expect, it } from "vitest";
import { useFakeApi } from "./test/fakeApi";
import { chooseNoteAction } from "./test/menu";
import { renderApp } from "./test/render";

const fake = useFakeApi();

/**
 * Automated accessibility check (axe-core) on each screen, in its main states.
 * jsdom doesn't compute layout or colours, so colour contrast is checked by
 * hand instead (see README); everything structural (names, labels, roles,
 * landmarks, headings, ARIA) is checked here.
 */
async function violations() {
  const results = await axe.run(document.body, {
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map(
    (v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" | ")}`,
  );
}

describe("accessibility (axe)", () => {
  it("book list has no violations", async () => {
    renderApp("/?category=fiction");
    await screen.findByRole("link", { name: /Frankenstein/ });
    expect(await violations()).toEqual([]);
  });

  it("book page with notes, a pin and the video has no violations", async () => {
    fake.current.addNote("walden", "A pinned thought", 12);
    fake.current.addNote("walden", "An unpinned thought");
    const { user } = renderApp("/books/walden");
    await screen.findByText("A pinned thought");
    expect(await violations()).toEqual([]);

    // The open "More actions" menu, and the editing and delete-confirmation
    // states too.
    await user.click(
      screen.getAllByRole("button", { name: "More actions" })[0]!,
    );
    await screen.findByRole("menu");
    expect(await violations()).toEqual([]);
    await user.keyboard("{Escape}");

    await user.click(screen.getAllByRole("button", { name: "Edit" })[0]!);
    await chooseNoteAction(user, "Delete");
    expect(await violations()).toEqual([]);
  }, 20_000); // axe runs three times here, and it's slow in jsdom

  it("AI summary card with a finished summary has no violations", async () => {
    fake.current.addNote("walden", "A thought");
    const { user } = renderApp("/books/walden");
    const card = await screen.findByRole("region", { name: "AI summary" });
    await user.click(
      within(card).getByRole("button", { name: "Summarise my notes" }),
    );
    await within(card).findByText("Second point");
    expect(await violations()).toEqual([]);
  }, 20_000);

  it("not-found page has no violations", async () => {
    renderApp("/books/nope");
    await screen.findByRole("heading", { name: "Book not found" });
    expect(await violations()).toEqual([]);
  });
});
