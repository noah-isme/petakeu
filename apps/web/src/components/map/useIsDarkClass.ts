import { useEffect, useState } from "react";

function hasDarkClass(): boolean {
  return typeof document !== "undefined" && document.documentElement.classList.contains("dark");
}

/**
 * Tracks the `dark` class that `useTheme` puts on `<html>`, without depending
 * on the theme hook itself (a MutationObserver on the `class` attribute).
 */
export function useIsDarkClass(): boolean {
  const [isDark, setIsDark] = useState(hasDarkClass);

  useEffect(() => {
    if (typeof MutationObserver === "undefined") return;
    setIsDark(hasDarkClass());
    const observer = new MutationObserver(() => setIsDark(hasDarkClass()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  return isDark;
}
