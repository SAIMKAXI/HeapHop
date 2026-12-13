"use client";
// Byte, large, beside the slogan on the landing page: a 5-second rendered clip, replayed
// after a 3-second pause, in which Byte shows its circuit board, LEDs and joint motors.
// The still image is available immediately; video playback starts after the page load settles
// so it does not compete with the first paint or the LCP image.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLightTheme } from "@/ui/theme";

export const BYTE_VIDEO = {
  dark: { video: "/media/byte-dark.mp4", still: "/media/byte-dark.webp" },
  light: { video: "/media/byte-light.mp4", still: "/media/byte-light.webp" },
} as const;

const REDUCED = "(prefers-reduced-motion: reduce)";
/** After each run Byte stands still this long before taking itself apart again. */
export const BYTE_PAUSE_MS = 3000;
/** Keep the still image on screen briefly after the page load before starting the hero video. */
export const BYTE_VIDEO_START_DELAY_MS = 1800;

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

    let startTimer: number | undefined;
    let replayTimer: number | undefined;

    const startPlayback = () => {
      void v.play().catch(() => {
        // The still frame remains visible if browser autoplay policy blocks playback.
      });
    };
    const schedulePlayback = () => {
      startTimer = window.setTimeout(startPlayback, BYTE_VIDEO_START_DELAY_MS);
    };
    const rest = () => {
      // The last frame is Byte assembled, so it stays on screen, floating, during the pause.
      setResting(true);
      replayTimer = window.setTimeout(() => {
        setResting(false);
        v.currentTime = 0;
        startPlayback();
      }, BYTE_PAUSE_MS);
    };

    v.addEventListener("ended", rest);
    if (document.readyState === "complete") schedulePlayback();
    else window.addEventListener("load", schedulePlayback, { once: true });

    return () => {
      v.removeEventListener("ended", rest);
      window.removeEventListener("load", schedulePlayback);
      if (startTimer !== undefined) window.clearTimeout(startTimer);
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
              muted
              playsInline
              disablePictureInPicture
              preload="none"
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
