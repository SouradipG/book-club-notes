import { act, screen, waitFor } from "@testing-library/react";

/**
 * jsdom has no media playback, so the <video> the app renders gets a minimal
 * stand-in for the properties our code reads (duration, currentTime, paused,
 * ended, readyState). The test then fires the same events a browser would.
 * Everything else (the app's listeners, restore and save logic) is real.
 */
export async function controlVideo(durationSec = 60) {
  const video = await waitFor(() => {
    const el = document.querySelector("video");
    if (!el) throw new Error("no <video> yet");
    return el;
  });

  let currentTime = 0;
  let paused = true;
  let ended = false;
  let readyState = 0;
  Object.defineProperties(video, {
    duration: {
      configurable: true,
      get: () => (readyState >= 1 ? durationSec : Number.NaN),
    },
    currentTime: {
      configurable: true,
      get: () => currentTime,
      set: (value: number) => {
        // Like the strictest browsers: a seek before metadata is lost.
        if (readyState >= 1) currentTime = value;
      },
    },
    paused: { configurable: true, get: () => paused },
    ended: { configurable: true, get: () => ended },
    readyState: { configurable: true, get: () => readyState },
  });

  const fire = (type: string) =>
    act(() => void video.dispatchEvent(new Event(type)));

  return {
    video,
    get currentTime() {
      return currentTime;
    },
    loadMetadata: () => {
      readyState = 1;
      fire("loadedmetadata");
    },
    play: () => {
      paused = false;
      ended = false;
      fire("play");
    },
    /** Playback reached `seconds`. */
    tick: (seconds: number) => {
      currentTime = seconds;
      fire("timeupdate");
    },
    pause: () => {
      paused = true;
      fire("pause");
    },
    /** The reader dragged the scrubber to `seconds`. */
    seek: (seconds: number) => {
      currentTime = seconds;
      fire("seeking");
      fire("seeked");
    },
    end: () => {
      currentTime = durationSec;
      paused = true;
      ended = true;
      fire("pause");
      fire("ended");
    },
  };
}

/** Make the tab look hidden and tell the page, as a browser does on tab switch. */
export function hideTab() {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => "hidden",
  });
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
}

export function showTab() {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => "visible",
  });
}

export const videoLabel = (title: string) =>
  screen.getByLabelText(`Intro video: ${title}`);
