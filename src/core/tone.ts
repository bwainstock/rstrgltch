import type { DitherMode } from "./dither";
import type { LuminanceLevels } from "./levels";

export interface ToneSettings {
  /** Stretch the photo's own darkest and lightest tones to full range. */
  auto: boolean;
  /** -100 to 100 */
  brightness: number;
  /** -100 to 100 */
  contrast: number;
  invert: boolean;
  dither: DitherMode;
}

export const DEFAULT_TONE: ToneSettings = {
  auto: true,
  brightness: 0,
  contrast: 0,
  invert: false,
  dither: "smooth",
};

/** Every tone control collapses into one 256-entry lookup table. */
export function buildToneCurve(
  tone: Pick<ToneSettings, "brightness" | "contrast" | "invert">,
  levels: LuminanceLevels | null,
): Uint8ClampedArray {
  const black = levels?.blackPoint ?? 0;
  const range = Math.max(1, (levels?.whitePoint ?? 255) - black);
  const gain =
    tone.contrast >= 0 ? 1 + tone.contrast / 50 : 1 + tone.contrast / 125;
  const curve = new Uint8ClampedArray(256);
  for (let value = 0; value < 256; value += 1) {
    const leveled = Math.min(255, Math.max(0, ((value - black) * 255) / range));
    const adjusted = (leveled - 128) * gain + 128 + tone.brightness * 1.28;
    curve[value] = tone.invert ? 255 - adjusted : adjusted;
  }
  return curve;
}

/** Convert RGBA pixels to gray, starting at `start` in the output. */
export function writeLuminance(
  rgba: Uint8ClampedArray,
  output: Uint8Array,
  start: number,
): void {
  // Whole-number math with weights out of 256. The pixels are already opaque:
  // the photo is drawn over white.
  for (let offset = 0, index = start; offset < rgba.length; offset += 4, index += 1) {
    output[index] =
      (77 * rgba[offset] + 150 * rgba[offset + 1] + 29 * rgba[offset + 2] + 128) >> 8;
  }
}
