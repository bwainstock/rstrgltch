/** Listed in the order they are applied when several are on at once. */
export const GLITCH_EFFECTS = [
  { id: "pixel-sort", name: "Melt", hint: "Smears bright pixels sideways" },
  { id: "scanline-shred", name: "Shred", hint: "Slides strips left and right" },
  { id: "tracking", name: "Tracking", hint: "Worn-out VHS tape" },
  { id: "channel-slip", name: "Slip", hint: "Pulls red and blue apart" },
  { id: "data-blocks", name: "Blocks", hint: "Copies and flips random chunks" },
  { id: "photocopy", name: "Xerox", hint: "Copy of a copy of a copy" },
  { id: "bit-crush", name: "Crush", hint: "Big pixels, few colors" },
  { id: "ascii", name: "ASCII", hint: "Redraws the photo in text" },
] as const;

export type GlitchEffectId = (typeof GLITCH_EFFECTS)[number]["id"];
export type GlitchEffect = "none" | GlitchEffectId;

/** Amount per effect, 0 to 1. A missing or zero amount means the effect is off. */
export type GlitchStack = Partial<Record<GlitchEffectId, number>>;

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

function luminanceAt(pixels: Uint8ClampedArray, offset: number): number {
  return (
    0.299 * pixels[offset] + 0.587 * pixels[offset + 1] + 0.114 * pixels[offset + 2]
  );
}

/** Sort runs of mid-to-bright pixels along each row, in bands that share a cutoff. */
function meltPixels(
  pixels: Uint8ClampedArray,
  output: Uint8ClampedArray,
  width: number,
  height: number,
  intensity: number,
  random: () => number,
): void {
  const longestRun = Math.max(2, Math.round(width * (0.03 + intensity * 0.5)));
  const counts = new Uint32Array(257);
  const order = new Uint32Array(longestRun);
  let bandEnd = 0;
  let cutoff = 0;
  let runLimit = longestRun;

  for (let y = 0; y < height; y += 1) {
    if (y >= bandEnd) {
      bandEnd = y + 1 + Math.round(random() * height * 0.02);
      cutoff = 190 - intensity * 130 + (random() - 0.5) * 60;
      runLimit = Math.max(2, Math.round(longestRun * (0.3 + random() * 0.7)));
    }
    let x = 0;
    while (x < width) {
      const start = x;
      while (
        x < width &&
        x - start < runLimit &&
        luminanceAt(pixels, pixelOffset(x, y, width)) > cutoff
      ) {
        x += 1;
      }
      const length = x - start;
      if (length < 2) {
        x = Math.max(x, start + 1);
        continue;
      }
      // Counting sort: runs can be thousands of pixels long.
      counts.fill(0);
      for (let index = 0; index < length; index += 1) {
        const value = luminanceAt(pixels, pixelOffset(start + index, y, width)) | 0;
        counts[value + 1] += 1;
      }
      for (let value = 0; value < 256; value += 1) counts[value + 1] += counts[value];
      for (let index = 0; index < length; index += 1) {
        const value = luminanceAt(pixels, pixelOffset(start + index, y, width)) | 0;
        order[counts[value]] = start + index;
        counts[value] += 1;
      }
      for (let index = 0; index < length; index += 1) {
        copyPixel(
          pixels,
          output,
          pixelOffset(order[index], y, width),
          pixelOffset(start + index, y, width),
        );
      }
    }
  }
}

/** Wavy rows, a few torn bands, and static, like a tape that needs its tracking fixed. */
function bendTracking(
  pixels: Uint8ClampedArray,
  output: Uint8ClampedArray,
  width: number,
  height: number,
  intensity: number,
  random: () => number,
): void {
  const sway = width * 0.05 * intensity;
  const phase = random() * Math.PI * 2;
  const waves = 1.5 + random() * 3;
  const tears = Array.from({ length: 1 + Math.round(intensity * 4) }, () => ({
    center: random() * height,
    size: height * (0.01 + random() * 0.05 * (0.4 + intensity)),
    shift: (random() * 2 - 1) * width * 0.3 * intensity,
  }));

  for (let y = 0; y < height; y += 1) {
    let shift = Math.sin((y / height) * Math.PI * 2 * waves + phase) * sway;
    let noise = 0;
    for (const tear of tears) {
      const closeness = 1 - Math.abs(y - tear.center) / tear.size;
      if (closeness > 0) {
        shift += tear.shift * closeness;
        noise = Math.max(noise, closeness * intensity);
      }
    }
    const rounded = Math.round(shift);
    let staticLeft = 0;
    let staticValue = 0;
    for (let x = 0; x < width; x += 1) {
      const target = pixelOffset(x, y, width);
      copyPixel(pixels, output, pixelOffset(wrap(x - rounded, width), y, width), target);
      if (noise > 0) {
        if (staticLeft === 0 && random() < noise * 0.06) {
          staticLeft = 1 + Math.round(random() * width * 0.02);
          staticValue = random() < 0.7 ? 255 : 0;
        }
        if (staticLeft > 0) {
          staticLeft -= 1;
          output[target] = staticValue;
          output[target + 1] = staticValue;
          output[target + 2] = staticValue;
        }
      }
    }
  }
}

/** Boost local contrast until midtones drop out, then add toner specks. */
function photocopy(
  pixels: Uint8ClampedArray,
  output: Uint8ClampedArray,
  width: number,
  height: number,
  intensity: number,
  random: () => number,
): void {
  const radius = Math.max(2, Math.round(Math.max(width, height) * 0.012));
  const stride = width + 1;
  const sums = new Float64Array(stride * (height + 1));
  for (let y = 0; y < height; y += 1) {
    let rowSum = 0;
    for (let x = 0; x < width; x += 1) {
      rowSum += luminanceAt(pixels, pixelOffset(x, y, width));
      sums[(y + 1) * stride + x + 1] = sums[y * stride + x + 1] + rowSum;
    }
  }

  const gain = 1 + intensity * 7;
  const specks = intensity * 0.006;
  for (let y = 0; y < height; y += 1) {
    const top = Math.max(0, y - radius);
    const bottom = Math.min(height, y + radius + 1);
    for (let x = 0; x < width; x += 1) {
      const left = Math.max(0, x - radius);
      const right = Math.min(width, x + radius + 1);
      const average =
        (sums[bottom * stride + right] -
          sums[top * stride + right] -
          sums[bottom * stride + left] +
          sums[top * stride + left]) /
        ((bottom - top) * (right - left));
      const offset = pixelOffset(x, y, width);
      const value = luminanceAt(pixels, offset);
      const global = (value - 128) * (1 + intensity * 1.5) + 150;
      let copied = global + (value - average) * gain;
      if (random() < specks) copied = random() < 0.6 ? 0 : 255;
      for (let channel = 0; channel < 3; channel += 1) {
        output[offset + channel] =
          pixels[offset + channel] * (1 - intensity) + copied * intensity;
      }
    }
  }
}

/** 5×7 characters from lightest to darkest. Each number is one row, high bit left. */
const ASCII_RAMP: ReadonlyArray<readonly number[]> = [
  [0, 0, 0, 0, 0, 0, 0], // space
  [0, 0, 0, 0, 0, 0, 4], // .
  [0, 0, 4, 0, 0, 4, 0], // :
  [0, 0, 0, 31, 0, 0, 0], // -
  [0, 0, 31, 0, 31, 0, 0], // =
  [0, 4, 4, 31, 4, 4, 0], // +
  [0, 21, 14, 31, 14, 21, 0], // *
  [25, 26, 2, 4, 8, 11, 19], // %
  [10, 10, 31, 10, 31, 10, 10], // #
  [14, 17, 23, 21, 23, 16, 14], // @
  [17, 27, 31, 21, 21, 17, 17], // M
  [31, 31, 31, 31, 31, 31, 31], // solid block
];

/** Black type on white paper, tinted by the photo so the color view stays colorful. */
function drawAscii(
  pixels: Uint8ClampedArray,
  output: Uint8ClampedArray,
  width: number,
  height: number,
  intensity: number,
): void {
  // Aim for 140 characters across at the low end and 40 at the high end.
  const across = Math.round(140 - intensity * 100);
  const dot = Math.max(1, Math.round(Math.max(width, height) / across / 6));
  const cellWidth = dot * 6;
  const cellHeight = dot * 8;

  for (let cellY = 0; cellY < height; cellY += cellHeight) {
    for (let cellX = 0; cellX < width; cellX += cellWidth) {
      const right = Math.min(width, cellX + cellWidth);
      const bottom = Math.min(height, cellY + cellHeight);
      let red = 0;
      let green = 0;
      let blue = 0;
      let count = 0;
      for (let y = cellY; y < bottom; y += 1) {
        for (let x = cellX; x < right; x += 1) {
          const offset = pixelOffset(x, y, width);
          red += pixels[offset];
          green += pixels[offset + 1];
          blue += pixels[offset + 2];
          count += 1;
        }
      }
      red /= count;
      green /= count;
      blue /= count;
      const darkness = 1 - (0.299 * red + 0.587 * green + 0.114 * blue) / 255;
      const glyph =
        ASCII_RAMP[Math.min(ASCII_RAMP.length - 1, Math.floor(darkness * ASCII_RAMP.length))];

      for (let y = cellY; y < bottom; y += 1) {
        const row = glyph[Math.floor((y - cellY) / dot)] ?? 0;
        for (let x = cellX; x < right; x += 1) {
          const column = Math.floor((x - cellX) / dot);
          const inked = column < 5 && ((row >> (4 - column)) & 1) === 1;
          const offset = pixelOffset(x, y, width);
          output[offset] = inked ? red * 0.45 : 255;
          output[offset + 1] = inked ? green * 0.45 : 255;
          output[offset + 2] = inked ? blue * 0.45 : 255;
          output[offset + 3] = 255;
        }
      }
    }
  }
}

export function hasGlitch(stack: GlitchStack): boolean {
  return GLITCH_EFFECTS.some(({ id }) => (stack[id] ?? 0) > 0);
}

export function applyGlitchStack(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  stack: GlitchStack,
  seed: number,
): Uint8ClampedArray {
  let current = pixels;
  GLITCH_EFFECTS.forEach(({ id }, index) => {
    const intensity = stack[id] ?? 0;
    if (intensity <= 0) return;
    current = applyGlitchEffect(current, width, height, {
      effect: id,
      intensity,
      seed: (seed + index * 0x9e3779b9) >>> 0,
    });
  });
  return current;
}

/** The next seed in a fixed sequence, so any look can be reproduced. */
export function nextSeed(seed: number): number {
  return (Math.imul(seed, 1664525) + 1013904223) >>> 0;
}

/** Pick two or three effects at random amounts. */
export function randomGlitchStack(seed: number): GlitchStack {
  const random = randomGenerator(seed);
  const pool = GLITCH_EFFECTS.map(({ id }) => id);
  const stack: GlitchStack = {};
  const count = 2 + Math.floor(random() * 2);
  for (let index = 0; index < count; index += 1) {
    const [id] = pool.splice(Math.floor(random() * pool.length), 1);
    stack[id] = Math.round((0.2 + random() * 0.6) * 20) / 20;
  }
  return stack;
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

  if (settings.effect === "pixel-sort") {
    meltPixels(pixels, output, width, height, intensity, random);
    return output;
  }
  if (settings.effect === "tracking") {
    bendTracking(pixels, output, width, height, intensity, random);
    return output;
  }
  if (settings.effect === "photocopy") {
    photocopy(pixels, output, width, height, intensity, random);
    return output;
  }
  if (settings.effect === "ascii") {
    drawAscii(pixels, output, width, height, intensity);
    return output;
  }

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
