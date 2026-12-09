import { type RefObject, useState } from "react";

interface VideoPlayerProps {
  src: string;
  title: string;
  videoRef: RefObject<HTMLVideoElement | null>;
  restoreStatus: "loading" | "error" | "ready";
  onRetryRestore: () => void;
}

export function VideoPlayer({
  src,
  title,
  videoRef,
  restoreStatus,
  onRetryRestore,
}: VideoPlayerProps) {
  const [failed, setFailed] = useState(false);

  return (
    <figure className="video-panel">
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
