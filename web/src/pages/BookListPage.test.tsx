import { screen, within } from "@testing-library/react";
import { http } from "msw";
import { describe, expect, it } from "vitest";
import { errorJson, useFakeApi } from "../test/fakeApi";
import { renderApp } from "../test/render";
import { server } from "../test/server";

const fake = useFakeApi();

/** Titles of the book links shown, in order. */
const bookTitles = () =>
  screen
    .queryAllByRole("link")
    .filter((a) => a.getAttribute("href")?.startsWith("/books/"))
    .map((a) => a.querySelector(".book-title")?.textContent);

const filterLink = (name: string) =>
  within(
    screen.getByRole("navigation", { name: "Filter by category" }),
  ).getByRole("link", {
    name,
  });

describe("book list", () => {
  it("shows a loading state, then all five books linking to their pages", async () => {
    renderApp("/");
    expect(screen.getByRole("status")).toHaveTextContent("Loading books...");

    expect(await screen.findByRole("link", { name: /Walden/ })).toHaveAttribute(
      "href",
      "/books/walden",
    );
    expect(bookTitles()).toEqual([
      "Frankenstein",
      "Meditations",
      "Pride and Prejudice",
      "The Art of War",
      "Walden",
    ]);
    expect(filterLink("All")).toHaveAttribute("aria-current", "page");
  });

  it("filters by category and puts the filter in the URL", async () => {
    const { user, currentUrl } = renderApp("/");
    await screen.findByRole("link", { name: /Walden/ });

    await user.click(filterLink("Fiction"));

    expect(currentUrl()).toBe("/?category=fiction");
    expect(
      await screen.findByRole("link", { name: /Frankenstein/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /Walden/ }),
    ).not.toBeInTheDocument();
    expect(bookTitles()).toEqual(["Frankenstein", "Pride and Prejudice"]);
    expect(filterLink("Fiction")).toHaveAttribute("aria-current", "page");
    expect(filterLink("All")).not.toHaveAttribute("aria-current");
    expect(fake.current.requestsTo("GET", "/api/books").length).toBeGreaterThan(
      0,
    );

    await user.click(filterLink("All"));
    expect(currentUrl()).toBe("/");
    expect(
      await screen.findByRole("link", { name: /Walden/ }),
    ).toBeInTheDocument();
  });

  it("keeps the filter after a refresh (it's read from the URL)", async () => {
    renderApp("/?category=nonfiction");
    await screen.findByRole("link", { name: /Walden/ });
    expect(bookTitles()).toEqual(["Meditations", "The Art of War", "Walden"]);
    expect(filterLink("Nonfiction")).toHaveAttribute("aria-current", "page");
  });

  it("treats an unknown filter value in the URL as All", async () => {
    renderApp("/?category=poetry");
    await screen.findByRole("link", { name: /Walden/ });
    expect(bookTitles()).toHaveLength(5);
    expect(filterLink("All")).toHaveAttribute("aria-current", "page");
  });

  it("shows the error with a retry button, and retrying loads the books", async () => {
    let failures = 1;
    server.use(
      http.get("/api/books", () => {
        if (failures-- > 0) {
          return errorJson(
            503,
            "DATABASE_UNAVAILABLE",
            "The database is unavailable. Please try again shortly.",
          );
        }
        return undefined; // fall through to the fake API
      }),
    );
    const { user } = renderApp("/");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "The database is unavailable. Please try again shortly.",
    );

    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("link", { name: /Walden/ }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
