export type GlitchEffect =
  | "none"
  | "scanline-shred"
  | "data-blocks"
  | "bit-crush"
  | "channel-slip";

export interface GlitchSettings {
  effect: GlitchEffect;
  intensity: number;
  seed: number;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function randomGenerator(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function pixelOffset(x: number, y: number, width: number): number {
  return (y * width + x) * 4;
}

function copyPixel(
  source: Uint8ClampedArray,
  destination: Uint8ClampedArray,
  sourceOffset: number,
  destinationOffset: number,
): void {
  destination[destinationOffset] = source[sourceOffset];
  destination[destinationOffset + 1] = source[sourceOffset + 1];
  destination[destinationOffset + 2] = source[sourceOffset + 2];
  destination[destinationOffset + 3] = source[sourceOffset + 3];
}

function wrap(value: number, size: number): number {
  return ((value % size) + size) % size;
}

export function applyGlitchEffect(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  settings: GlitchSettings,
): Uint8ClampedArray {
  if (width <= 0 || height <= 0 || pixels.length !== width * height * 4) {
    throw new Error("Glitch pixels must match the image dimensions.");
  }

  const output = new Uint8ClampedArray(pixels);
  const intensity = clamp(settings.intensity, 0, 1);
  if (settings.effect === "none" || intensity === 0) return output;

  const random = randomGenerator(settings.seed);

  if (settings.effect === "scanline-shred") {
    const maximumShift = Math.max(1, Math.round(width * (0.02 + intensity * 0.16)));
    let y = 0;
    while (y < height) {
      const bandHeight = Math.max(1, Math.round(1 + random() * intensity * 14));
      const shouldShift = random() < 0.25 + intensity * 0.65;
      const shift = shouldShift
        ? Math.round((random() * 2 - 1) * maximumShift)
        : 0;
      for (let row = y; row < Math.min(height, y + bandHeight); row += 1) {
        for (let x = 0; x < width; x += 1) {
          copyPixel(
            pixels,
            output,
            pixelOffset(wrap(x - shift, width), row, width),
            pixelOffset(x, row, width),
          );
        }
      }
      y += bandHeight;
    }
    return output;
  }

  if (settings.effect === "data-blocks") {
    const blockCount = Math.round(4 + intensity * 42);
    for (let block = 0; block < blockCount; block += 1) {
      const blockWidth = Math.max(
        2,
        Math.round(width * (0.03 + random() * intensity * 0.24)),
      );
      const blockHeight = Math.max(
        1,
        Math.round(height * (0.01 + random() * intensity * 0.1)),
      );
      const startX = Math.floor(random() * width);
      const startY = Math.floor(random() * height);
      const sourceShift = Math.round((random() * 2 - 1) * width * intensity * 0.35);
      const invert = random() < intensity * 0.35;

      for (let row = 0; row < blockHeight && startY + row < height; row += 1) {
        for (let column = 0; column < blockWidth && startX + column < width; column += 1) {
          const destinationOffset = pixelOffset(startX + column, startY + row, width);
          const sourceOffset = pixelOffset(
            wrap(startX + column + sourceShift, width),
            startY + row,
            width,
          );
          copyPixel(pixels, output, sourceOffset, destinationOffset);
          if (invert) {
            output[destinationOffset] = 255 - output[destinationOffset];
            output[destinationOffset + 1] = 255 - output[destinationOffset + 1];
            output[destinationOffset + 2] = 255 - output[destinationOffset + 2];
          }
        }
      }
    }
    return output;
  }

  if (settings.effect === "bit-crush") {
    const blockSize = Math.max(1, Math.round(1 + intensity * 11));
    const levels = Math.max(2, Math.round(16 - intensity * 12));
    const step = 255 / (levels - 1);

    for (let blockY = 0; blockY < height; blockY += blockSize) {
      for (let blockX = 0; blockX < width; blockX += blockSize) {
        const sampleOffset = pixelOffset(blockX, blockY, width);
        const red = Math.round(pixels[sampleOffset] / step) * step;
        const green = Math.round(pixels[sampleOffset + 1] / step) * step;
        const blue = Math.round(pixels[sampleOffset + 2] / step) * step;
        for (let y = blockY; y < Math.min(height, blockY + blockSize); y += 1) {
          for (let x = blockX; x < Math.min(width, blockX + blockSize); x += 1) {
            const offset = pixelOffset(x, y, width);
            output[offset] = red;
            output[offset + 1] = green;
            output[offset + 2] = blue;
          }
        }
      }
    }
    return output;
  }

  const channelShift = Math.max(1, Math.round(width * (0.004 + intensity * 0.045)));
  for (let y = 0; y < height; y += 1) {
    const bandDirection = Math.floor(y / Math.max(1, Math.round(3 + intensity * 18))) % 2;
    const direction = bandDirection === 0 ? 1 : -1;
    for (let x = 0; x < width; x += 1) {
      const offset = pixelOffset(x, y, width);
      const redOffset = pixelOffset(wrap(x - channelShift * direction, width), y, width);
      const blueOffset = pixelOffset(wrap(x + channelShift * direction, width), y, width);
      output[offset] = pixels[redOffset];
      output[offset + 1] = pixels[offset + 1];
      output[offset + 2] = pixels[blueOffset + 2];
    }
  }
  return output;
}
