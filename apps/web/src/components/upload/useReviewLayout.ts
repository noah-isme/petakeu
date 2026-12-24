import { useEffect, useState } from "react";

export type ReviewLayout = "table" | "cards";

export const REVIEW_TABLE_MEDIA_QUERY = "(min-width: 768px)";

function readLayout(): ReviewLayout {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return "table";
  return window.matchMedia(REVIEW_TABLE_MEDIA_QUERY).matches ? "table" : "cards";
}

/**
 * Table layout from the md breakpoint up, cards below it. Falls back to the table layout where
 * matchMedia is unavailable (SSR, plain jsdom) and follows viewport changes.
 */
export function useReviewLayout(): ReviewLayout {
  const [layout, setLayout] = useState<ReviewLayout>(readLayout);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return undefined;
    const media = window.matchMedia(REVIEW_TABLE_MEDIA_QUERY);
    const update = () => setLayout(media.matches ? "table" : "cards");
    update();
    if (typeof media.addEventListener === "function") {
      media.addEventListener("change", update);
      return () => media.removeEventListener("change", update);
    }
    media.addListener(update);
    return () => media.removeListener(update);
  }, []);

  return layout;
}
