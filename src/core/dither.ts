import type { Bitmap } from "./bitmap";

export const DITHER_MODES = [
  { id: "smooth", name: "Smooth", hint: "Finest detail. Best for most photos." },
  { id: "crisp", name: "Crisp", hint: "Clean whites and deep blacks, like an early Mac." },
  { id: "grid", name: "Grid", hint: "A regular crosshatch, like an old game console." },
  { id: "halftone", name: "Halftone", hint: "Big round dots, like a photocopied zine." },
  { id: "hard", name: "Hard", hint: "Pure black and white with no in-between." },
] as const;

export type DitherMode = (typeof DITHER_MODES)[number]["id"];

export interface DitherWriter {
  /** Rows must arrive in order. `gray` holds one row of 0–255 values. */
  writeRow(gray: Uint8Array | Uint8ClampedArray, y: number): void;
}

const MATRIX_SIZE = 8;

function rankToThresholds(score: (x: number, y: number) => number): Float32Array {
  const cells = Array.from({ length: MATRIX_SIZE * MATRIX_SIZE }, (_, index) => ({
    index,
    score: score(index % MATRIX_SIZE, Math.floor(index / MATRIX_SIZE)),
  })).sort((a, b) => a.score - b.score || a.index - b.index);
  const thresholds = new Float32Array(cells.length);
  cells.forEach((cell, rank) => {
    thresholds[cell.index] = ((rank + 0.5) / cells.length) * 255;
  });
  return thresholds;
}

function bayerRank(x: number, y: number): number {
  let rank = 0;
  for (let bit = 0; bit < 3; bit += 1) {
    const xBit = (x >> bit) & 1;
    const yBit = (y >> bit) & 1;
    rank = (rank << 2) | (((xBit ^ yBit) << 1) | yBit);
  }
  return rank;
}

/** Two round spots per cell: a 45° screen of about 36 dots per inch at 203 DPI. */
function halftoneSpot(x: number, y: number): number {
  const turn = (2 * Math.PI) / MATRIX_SIZE;
  return -(Math.cos((x + y) * turn) + Math.cos((x - y) * turn));
}

/**
 * Error diffusion: each dot's rounding error is passed on to dots not yet
 * printed. Written out longhand because it runs up to 25 million times.
 */
function createDiffusion(target: Bitmap, kernel: "floyd-steinberg" | "atkinson"): DitherWriter {
  const margin = 2;
  const { width, data, stride } = target;
  const atkinson = kernel === "atkinson";
  let current = new Float32Array(width + margin * 2);
  let next = new Float32Array(width + margin * 2);
  let afterNext = new Float32Array(width + margin * 2);

  return {
    writeRow(gray, y) {
      // Alternate direction each row so the pattern does not smear one way.
      const forward = y % 2 === 0 ? 1 : -1;
      let x = forward === 1 ? 0 : width - 1;
      for (let step = 0; step < width; step += 1, x += forward) {
        const slot = x + margin;
        const value = gray[x] + current[slot];
        let error = value - 255;
        if (value < 128) {
          data[y * stride + (x >> 3)] &= ~(0x80 >> (x & 7));
          error = value;
        }
        if (atkinson) {
          // Passes on only 6/8 of the error, which opens up highlights and shadows.
          const share = error / 8;
          current[slot + forward] += share;
          current[slot + forward * 2] += share;
          next[slot - forward] += share;
          next[slot] += share;
          next[slot + forward] += share;
          afterNext[slot] += share;
        } else {
          const share = error / 16;
          current[slot + forward] += share * 7;
          next[slot - forward] += share * 3;
          next[slot] += share * 5;
          next[slot + forward] += share;
        }
      }
      const finished = current;
      current = next;
      next = afterNext;
      afterNext = finished.fill(0);
    },
  };
}

function createOrdered(target: Bitmap, thresholds: Float32Array): DitherWriter {
  const { width, data, stride } = target;
  return {
    writeRow(gray, y) {
      const row = (y % MATRIX_SIZE) * MATRIX_SIZE;
      for (let x = 0; x < width; x += 1) {
        if (gray[x] < thresholds[row + (x % MATRIX_SIZE)]) {
          data[y * stride + (x >> 3)] &= ~(0x80 >> (x & 7));
        }
      }
    },
  };
}

export function createDither(target: Bitmap, mode: DitherMode): DitherWriter {
  switch (mode) {
    case "smooth":
      return createDiffusion(target, "floyd-steinberg");
    case "crisp":
      return createDiffusion(target, "atkinson");
    case "grid":
      return createOrdered(target, rankToThresholds(bayerRank));
    case "halftone":
      return createOrdered(target, rankToThresholds(halftoneSpot));
    case "hard":
      return createOrdered(
        target,
        new Float32Array(MATRIX_SIZE * MATRIX_SIZE).fill(128),
      );
  }
}
