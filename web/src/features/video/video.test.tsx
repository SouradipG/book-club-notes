import { act, screen, waitFor, within } from "@testing-library/react";
import { delay, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { errorJson, useFakeApi } from "../../test/fakeApi";
import { controlVideo, hideTab, showTab } from "../../test/fakeVideo";
import { chooseNoteAction } from "../../test/menu";
import { renderApp } from "../../test/render";
import { server } from "../../test/server";

const fake = useFakeApi();
const BOOK_URL = "/books/walden";

afterEach(() => {
  vi.restoreAllMocks();
  showTab();
});

const saves = () => fake.current.requestsTo("PUT", "/progress");
const savedPositions = () =>
  saves().map((r) => (r.body as { positionSec: number }).positionSec);
const progressLoaded = () =>
  waitFor(() =>
    expect(fake.current.requestsTo("GET", "/walden/progress")).toHaveLength(1),
  );

function seedProgress(positionSec: number) {
  fake.current.progress.walden = {
    positionSec,
    clientTs: 1,
    updatedAt: "2026-12-01T10:00:00.000Z",
  };
}

describe("restoring the saved position", () => {
  it("restores it once the video is ready, and saves nothing before that", async () => {
    seedProgress(42);
    renderApp(BOOK_URL);
    const v = await controlVideo();

    // Events that normally save, before anything is restored: must not save 0.
    v.tick(0);
    v.pause();
    v.seek(0);
    await progressLoaded();
    expect(saves()).toHaveLength(0);

    v.loadMetadata();
    expect(v.currentTime).toBe(42);
    expect(saves()).toHaveLength(0); // restoring is not a change worth saving

    v.seek(50);
    await waitFor(() => expect(savedPositions()).toEqual([50]));
  });

  it("waits for the saved position when the video is ready first", async () => {
    seedProgress(42);
    server.use(
      http.get("/api/books/walden/progress", async () => {
        await delay(150);
        return undefined;
      }),
    );
    renderApp(BOOK_URL);
    const v = await controlVideo();
    v.loadMetadata();
    v.play();
    v.tick(1);
    v.pause();
    expect(saves()).toHaveLength(0);

    await waitFor(() => expect(v.currentTime).toBe(42));
    expect(saves()).toHaveLength(0);
  });

  it("starts from the beginning if the video was finished last time", async () => {
    seedProgress(59.5); // of 60 s
    renderApp(BOOK_URL);
    const v = await controlVideo(60);
    await progressLoaded();
    v.loadMetadata();
    expect(v.currentTime).toBe(0);
  });

  it("never saves while the saved position couldn't be loaded, and recovers on retry", async () => {
    seedProgress(42);
    let failures = 1;
    server.use(
      http.get("/api/books/walden/progress", () =>
        failures-- > 0
          ? errorJson(
              503,
              "DATABASE_UNAVAILABLE",
              "The database is unavailable.",
            )
          : undefined,
      ),
    );
    const { user } = renderApp(BOOK_URL);
    const v = await controlVideo();
    const alert = await screen.findByText(/Couldn't load where you left off/);

    v.loadMetadata();
    v.play();
    v.tick(10);
    v.pause();
    v.seek(20);
    expect(saves()).toHaveLength(0); // would have overwritten 42

    await user.click(
      within(alert.closest("[role=alert]") as HTMLElement).getByRole("button", {
        name: "Try again",
      }),
    );
    await waitFor(() => expect(v.currentTime).toBe(42));
  });
});

describe("saving the position", () => {
  it("saves on pause, seek and end, with strictly increasing timestamps", async () => {
    renderApp(BOOK_URL);
    const v = await controlVideo(60);
    await progressLoaded();
    v.loadMetadata();

    v.play();
    v.tick(3);
    v.pause();
    v.seek(20);
    v.play();
    v.end();

    await waitFor(() => expect(savedPositions()).toEqual([3, 20, 60]));
    const stamps = saves().map(
      (r) => (r.body as { clientTs: number }).clientTs,
    );
    expect(stamps[1]).toBeGreaterThan(stamps[0]!);
    expect(stamps[2]).toBeGreaterThan(stamps[1]!);
    expect(fake.current.progress.walden?.positionSec).toBe(60);
  });

  it("while playing, saves at most every 5 seconds", async () => {
    let now = 1_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    renderApp(BOOK_URL);
    const v = await controlVideo();
    await progressLoaded();
    v.loadMetadata();
    v.play();

    v.tick(1);
    now += 4_000;
    v.tick(5); // 4 s since restore: not yet
    now += 1_500;
    v.tick(6.5); // 5.5 s: save
    now += 1_000;
    v.tick(7.5); // 1 s since last save: not yet
    now += 5_000;
    v.tick(12.5); // save

    await waitFor(() => expect(savedPositions()).toEqual([6.5, 12.5]));
  });

  it("saves with keepalive when the tab is hidden or closed", async () => {
    renderApp(BOOK_URL);
    const v = await controlVideo();
    await progressLoaded();
    v.loadMetadata();
    v.play();
    v.tick(8);
    hideTab();
    await waitFor(() => expect(savedPositions()).toEqual([8]));
    expect(saves()[0]?.keepalive).toBe(true);

    v.tick(9);
    act(() => void window.dispatchEvent(new Event("pagehide")));
    await waitFor(() => expect(savedPositions()).toEqual([8, 9]));
    expect(saves()[1]?.keepalive).toBe(true);
  });

  it("saves the position when leaving the page within the app", async () => {
    const { user } = renderApp(BOOK_URL);
    const v = await controlVideo();
    await progressLoaded();
    v.loadMetadata();
    v.play();
    v.tick(15);

    await user.click(screen.getByRole("link", { name: "Back to all books" }));
    await waitFor(() => expect(savedPositions()).toEqual([15]));
  });
});

describe("pins", () => {
  it("pins a new note to the current time, and the pin jumps the video there", async () => {
    const { user } = renderApp(BOOK_URL);
    const v = await controlVideo(120);
    await progressLoaded();
    v.loadMetadata();
    v.seek(83.27);

    await user.type(
      screen.getByRole("textbox", { name: "New note" }),
      "The chase begins",
    );
    await user.click(
      screen.getByRole("checkbox", { name: "Pin to the video's current time" }),
    );
    expect(
      screen.getByRole("checkbox", { name: "Pin to the video at 1:23" }),
    ).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Add note" }));

    const jump = await screen.findByRole("button", { name: "Jump to 1:23" });
    const post = fake.current.requestsTo("POST", "/notes")[0];
    expect(post?.body).toEqual({ text: "The chase begins", pinnedAtSec: 83.3 });

    v.seek(5);
    await user.click(jump);
    expect(v.currentTime).toBe(83.3);
    expect(v.video).toHaveFocus();
  });

  it("pins an existing note, moves the pin, and removes it", async () => {
    const note = fake.current.addNote("walden", "A thought");
    const { user } = renderApp(BOOK_URL);
    const v = await controlVideo(120);
    await progressLoaded();
    v.loadMetadata();

    v.seek(30);
    await screen.findByText("A thought");
    await chooseNoteAction(user, "Pin to current time");
    expect(
      await screen.findByRole("button", { name: "Jump to 0:30" }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Pinned at 0:30."),
    );

    v.seek(45);
    await chooseNoteAction(user, "Move pin to current time");
    expect(
      await screen.findByRole("button", { name: "Jump to 0:45" }),
    ).toBeInTheDocument();

    await chooseNoteAction(user, "Unpin");
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: /Jump to/ }),
      ).not.toBeInTheDocument(),
    );
    const patches = fake.current
      .requestsTo("PATCH", note.id)
      .map((r) => r.body);
    expect(patches).toEqual([
      { pinnedAtSec: 30 },
      { pinnedAtSec: 45 },
      { pinnedAtSec: null },
    ]);
  });

  it("keeps the reader's jump if they click a pin before the saved position is restored", async () => {
    seedProgress(42);
    fake.current.addNote("walden", "Early moment", 10);
    const { user } = renderApp(BOOK_URL);
    const v = await controlVideo();
    await progressLoaded();

    await user.click(
      await screen.findByRole("button", { name: "Jump to 0:10" }),
    );
    v.loadMetadata(); // the restore must not override the reader's choice
    expect(v.currentTime).toBe(10);
  });

  it("keeps the reader's jump if the saved position arrives after it", async () => {
    seedProgress(42);
    fake.current.addNote("walden", "Early moment", 10);
    server.use(
      http.get("/api/books/walden/progress", async () => {
        await delay(300);
        return undefined;
      }),
    );
    const { user } = renderApp(BOOK_URL);
    const v = await controlVideo();
    v.loadMetadata();
    await user.click(
      await screen.findByRole("button", { name: "Jump to 0:10" }),
    );
    expect(v.currentTime).toBe(10);

    await progressLoaded();
    await delay(50); // let the restore effect run
    expect(v.currentTime).toBe(10);
  });
});

describe("pin timeline", () => {
  const timeline = () => screen.getByRole("group", { name: "Pinned moments" });
  const markers = () => within(timeline()).queryAllByRole("button");

  it("shows a marker per pinned note once the video's length is known, in time order", async () => {
    fake.current.addNote("walden", "Late moment", 75);
    fake.current.addNote("walden", "Not pinned");
    fake.current.addNote("walden", "Early moment", 15);
    renderApp(BOOK_URL);
    const v = await controlVideo(120);
    await screen.findByText("Late moment");
    await progressLoaded();

    expect(markers()).toHaveLength(0); // positions need the video's length
    expect(timeline()).toHaveTextContent(
      "Markers appear once the video loads.",
    );

    v.loadMetadata();
    await waitFor(() =>
      expect(markers().map((m) => m.getAttribute("aria-label"))).toEqual([
        "Pinned note at 0:15: Early moment",
        "Pinned note at 1:15: Late moment",
      ]),
    );
    // Placed along the bar in proportion to the video: 75 s of 120 s.
    expect(markers()[1]!.querySelector(".timeline-dot")).toHaveAttribute(
      "cx",
      "62.5%",
    );
    expect(timeline()).toHaveTextContent("2 pinned moments");
    expect(timeline()).toHaveTextContent("2:00");
  });

  it("jumps the video to a marker's time on click, Enter or Space", async () => {
    fake.current.addNote("walden", "Early moment", 15);
    fake.current.addNote("walden", "Late moment", 75);
    const { user } = renderApp(BOOK_URL);
    const v = await controlVideo(120);
    await screen.findByText("Late moment");
    await progressLoaded();
    v.loadMetadata();
    await waitFor(() => expect(markers()).toHaveLength(2));
    const [early, late] = markers();

    await user.click(late!);
    expect(v.currentTime).toBe(75);

    act(() => early!.focus());
    await user.keyboard("{Enter}");
    expect(v.currentTime).toBe(15);

    v.seek(100);
    act(() => late!.focus());
    await user.keyboard(" ");
    expect(v.currentTime).toBe(75);
  });

  it("is reachable with Tab, and each marker is named after its note", async () => {
    fake.current.addNote("walden", "A".repeat(80), 30);
    const { user } = renderApp(BOOK_URL);
    const v = await controlVideo(120);
    await progressLoaded();
    v.loadMetadata();
    const marker = await within(timeline()).findByRole("button");
    // Long notes are shortened in the name.
    expect(marker).toHaveAccessibleName(
      `Pinned note at 0:30: ${"A".repeat(59)}…`,
    );
    act(() => v.video.focus());
    await user.tab();
    expect(marker).toHaveFocus();
  });

  it("adds a marker when a note is pinned, and explains the bar when nothing is", async () => {
    fake.current.addNote("walden", "A thought");
    const { user } = renderApp(BOOK_URL);
    const v = await controlVideo(120);
    await screen.findByText("A thought");
    await progressLoaded();
    v.loadMetadata();
    expect(timeline()).toHaveTextContent(
      "Pinned notes will show up here as markers.",
    );

    v.seek(60);
    await chooseNoteAction(user, "Pin to current time");
    await waitFor(() =>
      expect(markers().map((m) => m.getAttribute("aria-label"))).toEqual([
        "Pinned note at 1:00: A thought",
      ]),
    );
  });
});
