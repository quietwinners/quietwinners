import { Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";

// Domain of embeds in YouTube's privacy-enhanced mode
const EMBED_HOST = "https://www.youtube-nocookie.com";
// Player API, for browsers where an embed does not start by itself, see `needsApi`
const API_SRC = "https://www.youtube.com/iframe_api";
// Origins worth connecting to ahead of the click. The ad hosts of YouTube are left out on purpose.
const WARM_ORIGINS = [EMBED_HOST, "https://www.youtube.com"];

interface YouTubePlayer {
  destroy(): void;
}

type YouTubePlayerClass = new (
  element: HTMLElement,
  options: {
    host: string;
    videoId: string;
    width: string;
    height: string;
    playerVars: Record<string, number>;
    events: { onReady: (event: { target: { playVideo(): void } }) => void };
  },
) => YouTubePlayer;

declare global {
  interface Window {
    YT?: { Player?: YouTubePlayerClass };
    onYouTubeIframeAPIReady?: () => void;
  }
}

let warmed = false;

/** Opens the connections the player needs, once per page. */
function warmUp(): void {
  if (warmed) return;
  warmed = true;
  for (const origin of WARM_ORIGINS) {
    const link = document.createElement("link");
    link.rel = "preconnect";
    link.href = origin;
    document.head.append(link);
  }
}

let api: Promise<YouTubePlayerClass> | null = null;

/** Loads the player API once per page. If that fails, the next click tries again. */
function loadApi(): Promise<YouTubePlayerClass> {
  api ??= new Promise<YouTubePlayerClass>((resolve, reject) => {
    const ready = () => {
      const Player = window.YT?.Player;
      if (Player) resolve(Player);
      else reject(new Error("YouTube player API has no Player"));
    };
    if (window.YT?.Player) {
      ready();
      return;
    }
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      ready();
    };
    const script = document.createElement("script");
    script.src = API_SRC;
    script.async = true;
    script.onerror = () => {
      api = null;
      reject(new Error("YouTube player API did not load"));
    };
    document.head.append(script);
  });
  return api;
}

// Desktop Chrome and Edge start an embed with `autoplay=1` after one click. Safari and mobile
// browsers do not pass that click on to the frame, so there the API starts the player once it is
// ready. Same test as in lite-youtube-embed.
function needsApi(): boolean {
  return navigator.vendor.includes("Apple") || navigator.userAgent.includes("Mobi");
}

/**
 * Video on YouTube. Nothing is loaded from there before the reader clicks the stored poster;
 * pointing at it or focusing it only opens the connections early. The player takes the exact size
 * of the poster, so that the layout does not jump, and starts at once. If the API does not load,
 * the plain embed takes over.
 */
export function YouTubeVideo({
  id,
  poster,
  label,
  playLabel,
}: {
  id: string;
  poster: string;
  label: string;
  playLabel: string;
}) {
  // Size of the poster when it was clicked; null until then
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  const [mode, setMode] = useState<"frame" | "api">("frame");
  const holder = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (!box) return;
    if (mode === "frame") {
      frame.current?.focus();
      return;
    }
    const container = holder.current;
    if (!container) return;
    let player: YouTubePlayer | null = null;
    let gone = false;
    loadApi().then(
      (Player) => {
        if (gone) return;
        // The API replaces this element with its frame, so it must not be one that React manages
        const target = document.createElement("div");
        container.append(target);
        player = new Player(target, {
          host: EMBED_HOST,
          videoId: id,
          width: "100%",
          height: "100%",
          playerVars: { autoplay: 1, playsinline: 1, rel: 0 },
          events: { onReady: (event) => event.target.playVideo() },
        });
      },
      () => {
        if (!gone) setMode("frame");
      },
    );
    return () => {
      gone = true;
      player?.destroy();
    };
  }, [box, mode, id]);

  if (box)
    return (
      <div className="rq-yt rq-yt-on" style={{ aspectRatio: `${box.width} / ${box.height}` }}>
        {mode === "frame" ? (
          <iframe
            ref={frame}
            src={`${EMBED_HOST}/embed/${encodeURIComponent(id)}?autoplay=1&playsinline=1&rel=0`}
            title={label}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        ) : (
          <div ref={holder} className="rq-yt-api" />
        )}
      </div>
    );
  return (
    <button
      type="button"
      className="rq-yt"
      aria-label={playLabel}
      onPointerEnter={warmUp}
      onFocus={warmUp}
      onClick={(event) => {
        const { width, height } = event.currentTarget.getBoundingClientRect();
        setMode(needsApi() ? "api" : "frame");
        setBox({ width, height });
      }}
    >
      <img src={poster} alt="" loading="lazy" />
      <span className="rq-yt-play" aria-hidden="true">
        <Play />
      </span>
    </button>
  );
}
