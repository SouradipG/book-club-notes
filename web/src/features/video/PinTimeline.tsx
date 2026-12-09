import type { Note } from "@bcn/shared";
import { type KeyboardEvent, type RefObject, useEffect, useState } from "react";
import { formatVideoTime } from "../../lib/format";
import { usePlayer } from "./useVideoProgress";

interface PinTimelineProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  notes: readonly Note[];
}

const EXCERPT_CHARS = 60;

const excerpt = (text: string) =>
  text.length > EXCERPT_CHARS
    ? `${text.slice(0, EXCERPT_CHARS - 1).trimEnd()}…`
    : text;

/** Percentage along the timeline, kept inside the track. */
const toPercent = (seconds: number, duration: number) =>
  Math.min(100, Math.max(0, (seconds / duration) * 100));

/**
 * A slim bar under the video with a marker for each pinned note. Markers are
 * drawn in SVG because their position is then an attribute (cx="37.5%"), not
 * a style attribute, which the strict CSP would block. Each marker is a
 * keyboard-focusable button (Enter or Space jumps) named after its note.
 */
export function PinTimeline({ videoRef, notes }: PinTimelineProps) {
  const player = usePlayer();
  const [duration, setDuration] = useState<number | null>(null);
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const readDuration = () =>
      setDuration(
        Number.isFinite(video.duration) && video.duration > 0
          ? video.duration
          : null,
      );
    const readTime = () => setCurrent(video.currentTime || 0);
    if (video.readyState >= 1) readDuration();
    video.addEventListener("loadedmetadata", readDuration);
    video.addEventListener("durationchange", readDuration);
    video.addEventListener("timeupdate", readTime);
    video.addEventListener("seeked", readTime);
    return () => {
      video.removeEventListener("loadedmetadata", readDuration);
      video.removeEventListener("durationchange", readDuration);
      video.removeEventListener("timeupdate", readTime);
      video.removeEventListener("seeked", readTime);
    };
  }, [videoRef]);

  // The API lists pinned notes first, in video order, so the markers' tab
  // order already follows the timeline.
  const pins = notes.filter(
    (n): n is Note & { pinnedAtSec: number } => n.pinnedAtSec !== null,
  );

  const jump = (seconds: number) => player?.seekTo(seconds);
  const onKeyDown = (event: KeyboardEvent, seconds: number) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      jump(seconds);
    }
  };

  let hint: string | null = null;
  if (pins.length === 0) hint = "Pinned notes will show up here as markers.";
  else if (duration === null) hint = "Markers appear once the video loads.";

  return (
    <div className="timeline" role="group" aria-label="Pinned moments">
      <div className="timeline-track-wrap">
        <svg className="timeline-svg" width="100%" height="44">
          <rect
            className="timeline-track"
            x="0"
            y="19"
            width="100%"
            height="6"
            rx="3"
          />
          {duration !== null && (
            <rect
              className="timeline-progress"
              x="0"
              y="19"
              width={`${toPercent(current, duration)}%`}
              height="6"
              rx="3"
            />
          )}
          {duration !== null &&
            pins.map((note) => {
              const at = `${toPercent(note.pinnedAtSec, duration)}%`;
              const time = formatVideoTime(note.pinnedAtSec);
              return (
                <g
                  key={note.id}
                  className="timeline-marker"
                  role="button"
                  tabIndex={0}
                  aria-label={`Pinned note at ${time}: ${excerpt(note.text)}`}
                  onClick={() => jump(note.pinnedAtSec)}
                  onKeyDown={(e) => onKeyDown(e, note.pinnedAtSec)}
                >
                  {/* Invisible 44px hit area, centred on the marker. */}
                  <rect
                    className="timeline-hit"
                    x={at}
                    y="0"
                    width="44"
                    height="44"
                    transform="translate(-22 0)"
                  />
                  <circle className="timeline-ring" cx={at} cy="22" r="12" />
                  <circle className="timeline-dot" cx={at} cy="22" r="7" />
                </g>
              );
            })}
        </svg>
      </div>
      <div className="timeline-labels">
        <span>0:00</span>
        {hint ? (
          <span className="timeline-hint">{hint}</span>
        ) : (
          <span className="timeline-hint">
            {pins.length} pinned {pins.length === 1 ? "moment" : "moments"}
          </span>
        )}
        <span>{duration !== null ? formatVideoTime(duration) : "--:--"}</span>
      </div>
    </div>
  );
}
