"use client";
// Byte, large, beside the slogan on the landing page: a 5-second rendered clip, replayed
// after a 3-second pause, in which Byte shows its circuit board, LEDs and joint motors.
// The active theme's video preloads and autoplays as soon as the hero hydrates; the still
// frame remains available immediately and reduced-motion visitors keep the still image.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLightTheme } from "@/ui/theme";

export const BYTE_VIDEO = {
  dark: { video: "/media/byte-dark.mp4", still: "/media/byte-dark.webp" },
  light: { video: "/media/byte-light.mp4", still: "/media/byte-light.webp" },
} as const;

const REDUCED = "(prefers-reduced-motion: reduce)";
/** After each run Byte stands still this long before taking itself apart again. */
export const BYTE_PAUSE_MS = 3000;

function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (listener) => {
      const query = matchMedia(REDUCED);
      query.addEventListener("change", listener);
      return () => query.removeEventListener("change", listener);
    },
    () => matchMedia(REDUCED).matches,
    () => true // the pre-rendered page shows the still frames
  );
}

export function ByteHero() {
  const light = useLightTheme();
  const still = useReducedMotion();
  const theme = light ? "light" : "dark";
  const video = useRef<HTMLVideoElement>(null);
  const [resting, setResting] = useState(false);

  useEffect(() => {
    const v = video.current;
    if (!v) return;

    let replayTimer: ReturnType<typeof setTimeout> | undefined;
    const rest = () => {
      // The last frame is Byte assembled, so it stays on screen, floating, during the pause.
      setResting(true);
      replayTimer = window.setTimeout(() => {
        setResting(false);
        v.currentTime = 0;
        void v.play().catch(() => {
          // Keep the still/poster visible if browser autoplay policy blocks replay.
        });
      }, BYTE_PAUSE_MS);
    };

    v.addEventListener("ended", rest);
    return () => {
      v.removeEventListener("ended", rest);
      if (replayTimer !== undefined) window.clearTimeout(replayTimer);
      setResting(false);
    };
  }, [theme, still]);

  return (
    <figure data-byte-hero className="flex flex-col items-center">
      <div className="hh-byte-video relative aspect-square w-72 sm:w-80 lg:w-[26rem]" aria-hidden>
        <div className="hh-byte-float absolute inset-0" data-resting={resting || undefined} style={{ animationDuration: `${BYTE_PAUSE_MS}ms` }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a static export: no image optimiser */}
          <img
            src={BYTE_VIDEO.dark.still}
            alt=""
            width={900}
            height={900}
            data-byte-still="dark"
            loading={light ? "lazy" : "eager"}
            decoding="async"
            fetchPriority={light ? "low" : "high"}
            className="hh-dark-only absolute inset-0 h-full w-full"
          />
          {/* eslint-disable-next-line @next/next/no-img-element -- a static export: no image optimiser */}
          <img
            src={BYTE_VIDEO.light.still}
            alt=""
            width={900}
            height={900}
            data-byte-still="light"
            loading={light ? "eager" : "lazy"}
            decoding="async"
            fetchPriority={light ? "high" : "low"}
            className="hh-light-only absolute inset-0 h-full w-full"
          />
          {!still && (
            <video
              key={theme}
              ref={video}
              data-byte-video={theme}
              src={BYTE_VIDEO[theme].video}
              poster={BYTE_VIDEO[theme].still}
              autoPlay
              muted
              playsInline
              disablePictureInPicture
              preload="auto"
              className="absolute inset-0 h-full w-full"
            />
          )}
        </div>
      </div>
      <figcaption className="mt-3 rounded-full border border-card-border bg-card px-4 py-1.5 text-sm text-muted-foreground">
        <span className="font-bold text-accent">Byte</span> · takes itself apart so you can see inside
      </figcaption>
    </figure>
  );
}
