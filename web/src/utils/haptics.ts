export function triggerLightHaptic(pattern: number | number[] = 8): void {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return;
  }
  try {
    if (
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    if (typeof navigator.vibrate === "function") {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore unsupported or blocked vibration calls
  }
}
