export interface LuminanceLevels {
  blackPoint: number;
  whitePoint: number;
}

function luminance(red: number, green: number, blue: number): number {
  return Math.round(0.299 * red + 0.587 * green + 0.114 * blue);
}

export function calculateAutoLevels(
  pixels: Uint8ClampedArray,
  clipFraction = 0.02,
): LuminanceLevels {
  const histogram = new Uint32Array(256);
  let pixelCount = 0;

  for (let offset = 0; offset < pixels.length; offset += 4) {
    const alpha = pixels[offset + 3] / 255;
    const value = luminance(
      pixels[offset] * alpha + 255 * (1 - alpha),
      pixels[offset + 1] * alpha + 255 * (1 - alpha),
      pixels[offset + 2] * alpha + 255 * (1 - alpha),
    );
    histogram[value] += 1;
    pixelCount += 1;
  }

  if (pixelCount === 0) return { blackPoint: 0, whitePoint: 255 };

  const clipped = Math.min(0.1, Math.max(0, clipFraction));
  const lowTarget = pixelCount * clipped;
  const highTarget = pixelCount * (1 - clipped);
  let cumulative = 0;
  let blackPoint = 0;
  let whitePoint = 255;

  for (let value = 0; value < histogram.length; value += 1) {
    cumulative += histogram[value];
    if (cumulative > lowTarget) {
      blackPoint = value;
      break;
    }
  }

  cumulative = 0;
  for (let value = 0; value < histogram.length; value += 1) {
    cumulative += histogram[value];
    if (cumulative >= highTarget) {
      whitePoint = value;
      break;
    }
  }

  return whitePoint - blackPoint < 32
    ? { blackPoint: 0, whitePoint: 255 }
    : { blackPoint, whitePoint };
}

export function applyLuminanceLevels(
  pixels: Uint8ClampedArray,
  levels: LuminanceLevels,
): void {
  const range = Math.max(1, levels.whitePoint - levels.blackPoint);

  for (let offset = 0; offset < pixels.length; offset += 4) {
    const value = luminance(
      pixels[offset],
      pixels[offset + 1],
      pixels[offset + 2],
    );
    const normalized = Math.round(
      Math.min(255, Math.max(0, ((value - levels.blackPoint) * 255) / range)),
    );
    pixels[offset] = normalized;
    pixels[offset + 1] = normalized;
    pixels[offset + 2] = normalized;
  }
}
