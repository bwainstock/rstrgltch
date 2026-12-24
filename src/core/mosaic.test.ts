import { describe, expect, it } from "vitest";
import {
  calculateImagePlacement,
  createMosaicLayout,
  designDimensions,
  focusForImagePosition,
  printDimensions,
  panFrame,
  tileOrientationForMosaic,
  tileOrigin,
  zoomFrame,
} from "./mosaic";

const fill = { mode: "fill" as const, focusX: 0.5, focusY: 0.5, scale: 1 };
const fit = { mode: "fit" as const, focusX: 0.5, focusY: 0.5, scale: 1 };

describe("mosaic framing", () => {
  it("fills the grid by cropping the image at the edges", () => {
    expect(calculateImagePlacement(400, 300, 300, 300, fill)).toEqual({
      x: -50,
      y: 0,
      width: 400,
      height: 300,
    });
  });

  it("fits the whole image inside the grid with centered margins", () => {
    expect(calculateImagePlacement(400, 300, 300, 300, fit)).toEqual({
      x: 0,
      y: 37.5,
      width: 300,
      height: 225,
    });
  });

  it("supports manual shrinking and positioning inside the grid", () => {
    expect(
      calculateImagePlacement(400, 300, 300, 300, {
        mode: "fit",
        focusX: 0.5,
        focusY: 0.5,
        scale: 0.5,
      }),
    ).toEqual({
      x: 75,
      y: 93.75,
      width: 150,
      height: 112.5,
    });
  });

  it("moves enlarged images toward the selected edge", () => {
    expect(
      calculateImagePlacement(400, 300, 300, 300, {
        mode: "fill",
        focusX: 1,
        focusY: 0,
        scale: 1,
      }),
    ).toEqual({
      x: -100,
      y: 0,
      width: 400,
      height: 300,
    });
  });
});

describe("mosaic layout", () => {
  const label = {
    mediaWidthMm: 101.6,
    mediaHeightMm: 76.2,
    columns: 3,
    rows: 2,
    orientation: "landscape" as const,
    overlapMm: 0,
  };

  it("places labels edge to edge, left to right and top to bottom", () => {
    const layout = createMosaicLayout(label);
    expect(layout.total).toEqual({ width: 812 * 3, height: 609 * 2 });
    expect(tileOrigin(layout, 0)).toEqual({ x: 0, y: 0 });
    expect(tileOrigin(layout, 2)).toEqual({ x: 1624, y: 0 });
    expect(tileOrigin(layout, 3)).toEqual({ x: 0, y: 609 });
  });

  it("moves labels closer together when they overlap", () => {
    const layout = createMosaicLayout({ ...label, overlapMm: 2 });
    expect(layout.step).toEqual({ width: 796, height: 593 });
    expect(layout.total).toEqual({ width: 796 * 2 + 812, height: 593 + 609 });
  });

  it("rejects grid dimensions above the maximum", () => {
    expect(() => createMosaicLayout({ ...label, columns: 6 })).toThrow(
      "Grid columns must be an integer from 1 to 5.",
    );
  });
});

describe("direct photo transforms", () => {
  it("converts dragged image positions back into normalized focus", () => {
    expect(focusForImagePosition(-50, 300, 400, 0.5)).toBe(0.5);
    expect(focusForImagePosition(50, 300, 200, 0.5)).toBe(0.5);
    expect(focusForImagePosition(-100, 300, 400, 0.5)).toBe(1);
  });

  it("keeps the same spot under the cursor while zooming", () => {
    const source = { width: 400, height: 300 };
    const target = { width: 300, height: 300 };
    const spot = { x: 100, y: 200 };
    const before = calculateImagePlacement(400, 300, 300, 300, fill);
    const zoomed = zoomFrame(fill, source, target, 2, spot.x, spot.y);
    const after = calculateImagePlacement(400, 300, 300, 300, zoomed);
    expect(zoomed.scale).toBe(2);
    expect((spot.x - after.x) / after.width).toBeCloseTo(
      (spot.x - before.x) / before.width,
    );
    expect((spot.y - after.y) / after.height).toBeCloseTo(
      (spot.y - before.y) / before.height,
    );
  });

  it("follows a drag and stops at the edge of the photo", () => {
    const source = { width: 400, height: 300 };
    const target = { width: 300, height: 300 };
    const moved = panFrame(fill, source, target, 20, 0);
    expect(calculateImagePlacement(400, 300, 300, 300, moved).x).toBeCloseTo(-30);
    expect(panFrame(fill, source, target, 500, 0).focusX).toBe(0);
  });
});

describe("physical tile output", () => {
  it("uses the PL70e native 203 DPI dimensions", () => {
    expect(printDimensions(101.6, 76.2)).toEqual({
      width: 812,
      height: 609,
    });
  });

  it("keeps feed and assembled orientation separate", () => {
    expect(designDimensions(101.6, 76.2, "as-fed")).toEqual({
      width: 101.6,
      height: 76.2,
    });
    expect(designDimensions(101.6, 76.2, "rotated")).toEqual({
      width: 76.2,
      height: 101.6,
    });
  });

  it("maps portrait and landscape choices onto the physical media feed", () => {
    expect(tileOrientationForMosaic(101.6, 152.4, "portrait")).toBe("as-fed");
    expect(tileOrientationForMosaic(101.6, 152.4, "landscape")).toBe("rotated");
    expect(tileOrientationForMosaic(101.6, 76.2, "landscape")).toBe("as-fed");
    expect(tileOrientationForMosaic(101.6, 76.2, "portrait")).toBe("rotated");
  });

  it("never turns square labels", () => {
    expect(tileOrientationForMosaic(50.8, 50.8, "portrait")).toBe("as-fed");
    expect(tileOrientationForMosaic(50.8, 50.8, "landscape")).toBe("as-fed");
  });
});
