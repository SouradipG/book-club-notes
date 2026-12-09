import { type RefObject, useState } from "react";
import { PlayIcon } from "../../components/Icons";
import { coverFor } from "../../lib/cover";

interface VideoPlayerProps {
  src: string;
  bookId: string;
  title: string;
  videoRef: RefObject<HTMLVideoElement | null>;
  restoreStatus: "loading" | "error" | "ready";
  onRetryRestore: () => void;
}

export function VideoPlayer({
  src,
  bookId,
  title,
  videoRef,
  restoreStatus,
  onRetryRestore,
}: VideoPlayerProps) {
  const [failed, setFailed] = useState(false);
  const { palette, pattern } = coverFor(bookId);

  return (
    <figure className="video-panel">
      <div className="video-frame">
        {/* Poster behind the (transparent) video: shown until the first frame
            is drawn, instead of a black box. Drawn with CSS, like the covers. */}
        <div
          className="video-poster"
          data-palette={palette}
          data-pattern={pattern}
          aria-hidden="true"
        >
          <span className="video-poster-play">
            <PlayIcon size={28} />
          </span>
          <span className="video-poster-title" data-text={title} />
          <span className="video-poster-caption">Intro video</span>
        </div>
        <video
          ref={videoRef}
          src={src}
          controls
          preload="metadata"
          playsInline
          // Focusable in every browser (Safari doesn't make <video> focusable by
          // default), so "Jump to" can move keyboard focus to the player.
          tabIndex={0}
          aria-label={`Intro video: ${title}`}
          onError={() => setFailed(true)}
        />
      </div>
      {failed && (
        <p role="alert" className="field-error small">
          The video couldn't be loaded. Check your connection and refresh the
          page.
        </p>
      )}
      {restoreStatus === "loading" && (
        <p role="status" className="muted small">
          Finding where you left off...
        </p>
      )}
      {restoreStatus === "error" && (
        <div role="alert" className="error-box small">
          <p>
            Couldn't load where you left off, so your place won't be saved until
            it has loaded.
          </p>
          <button type="button" onClick={onRetryRestore}>
            Try again
          </button>
        </div>
      )}
    </figure>
  );
}
