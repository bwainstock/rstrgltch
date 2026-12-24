/** iPads report themselves as Macs, but Macs have no touch screen. */
export function isAppleMobile(): boolean {
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1)
  );
}

/** Phones and tablets have a better camera app than anything a page can draw. */
export function hasNativeCamera(): boolean {
  return matchMedia("(pointer: coarse)").matches;
}
