import { describe, expect, it } from "vitest";
import {
  applyGlitchEffect,
  applyGlitchStack,
  GLITCH_EFFECTS,
  hasGlitch,
  randomGlitchStack,
} from "./glitch";

function testPixels(width: number, height: number): Uint8ClampedArray {
  return new Uint8ClampedArray(
    Array.from({ length: width * height }, (_, index) => [
      (index * 31) % 256,
      (index * 67) % 256,
      (index * 113) % 256,
      255,
    ]).flat(),
  );
}

describe("printable glitch effects", () => {
  it("leaves the image unchanged when glitch mode is off", () => {
    const pixels = testPixels(4, 3);
    expect(
      applyGlitchEffect(pixels, 4, 3, {
        effect: "none",
        intensity: 1,
        seed: 1,
      }),
    ).toEqual(pixels);
  });

  it("produces deterministic data corruption for a seed", () => {
    const pixels = testPixels(16, 12);
    const settings = {
      effect: "data-blocks" as const,
      intensity: 0.9,
      seed: 0xc0ffee,
    };

    const first = applyGlitchEffect(pixels, 16, 12, settings);
    const second = applyGlitchEffect(pixels, 16, 12, settings);
    expect(first).toEqual(second);
    expect(first).not.toEqual(pixels);
  });

  it("changes the corruption pattern when the seed changes", () => {
    const pixels = testPixels(16, 12);
    const first = applyGlitchEffect(pixels, 16, 12, {
      effect: "scanline-shred",
      intensity: 1,
      seed: 10,
    });
    const second = applyGlitchEffect(pixels, 16, 12, {
      effect: "scanline-shred",
      intensity: 1,
      seed: 11,
    });
    expect(first).not.toEqual(second);
  });

  it("pixelates and reduces color levels in bit-crush mode", () => {
    const output = applyGlitchEffect(testPixels(8, 8), 8, 8, {
      effect: "bit-crush",
      intensity: 1,
      seed: 1,
    });

    expect(output[0]).toBe(output[4]);
    expect(output[1]).toBe(output[5]);
    expect(new Set(Array.from(output.filter((_, index) => index % 4 === 0))).size).toBeLessThan(8);
  });
});

describe("every glitch", () => {
  it.each(GLITCH_EFFECTS.map(({ id }) => id))(
    "%s changes the photo, repeats exactly, and leaves no see-through pixels",
    (effect) => {
      const pixels = testPixels(48, 40);
      const settings = { effect, intensity: 0.8, seed: 42 };
      const first = applyGlitchEffect(pixels, 48, 40, settings);
      expect(first).not.toEqual(pixels);
      expect(first).toEqual(applyGlitchEffect(pixels, 48, 40, settings));
      expect(first.every((value, index) => index % 4 !== 3 || value === 255)).toBe(true);
    },
  );

  it.each(GLITCH_EFFECTS.map(({ id }) => id))("%s copes with a one-pixel photo", (effect) => {
    const pixels = testPixels(1, 1);
    expect(
      applyGlitchEffect(pixels, 1, 1, { effect, intensity: 1, seed: 1 }),
    ).toHaveLength(4);
  });
});

describe("glitch stacks", () => {
  it("does nothing when every amount is zero", () => {
    const pixels = testPixels(8, 8);
    expect(hasGlitch({ ascii: 0 })).toBe(false);
    expect(applyGlitchStack(pixels, 8, 8, { ascii: 0 }, 1)).toEqual(pixels);
  });

  it("melts rows without losing any pixels", () => {
    const pixels = testPixels(64, 4);
    const output = applyGlitchStack(pixels, 64, 4, { "pixel-sort": 1 }, 3);
    const total = (data: Uint8ClampedArray) => data.reduce((sum, value) => sum + value, 0);
    expect(total(output)).toBe(total(pixels));
  });

  it("surprises with two or three effects that a seed can reproduce", () => {
    for (let seed = 0; seed < 50; seed += 1) {
      const stack = randomGlitchStack(seed);
      expect([2, 3]).toContain(Object.keys(stack).length);
      expect(randomGlitchStack(seed)).toEqual(stack);
    }
  });
});
