import { bitmapToRgba, createBitmap, type Bitmap } from "../core/bitmap";
import { createDither } from "../core/dither";
import type { Edit } from "../core/edit";
import { layoutForSheet } from "../core/edit";
import {
  applyGlitchEffect,
  applyGlitchStack,
  GLITCH_EFFECTS,
  hasGlitch,
} from "../core/glitch";
import { calculateAutoLevels, type LuminanceLevels } from "../core/levels";
import { calculateImagePlacement } from "../core/mosaic";
import { buildToneCurve, writeLuminance } from "../core/tone";

export type Surface = OffscreenCanvas | HTMLCanvasElement;
export type Picture = ImageBitmap | Surface;
type Context = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

interface Luminance {
  width: number;
  height: number;
  data: Uint8Array;
}

export interface RenderRequest {
  edit: Edit;
  /** Size to shrink the black-and-white preview to, in device pixels. */
  previewWidth: number;
  previewHeight: number;
}

export interface RenderOutput {
  /** The photo, turned and mirrored but not glitched. Set only when it changed. */
  original?: Surface;
  /** The photo with glitches. Set only when it changed. */
  color?: Surface;
  /** Small sample of each effect, in GLITCH_EFFECTS order. Set only when it changed. */
  thumbnails?: ImageData[];
  /** Every dot of the assembled picture, exactly as it will print. */
  dots: Bitmap;
  preview: ImageData;
}

/** Glitch math runs on every pixel, so it works on a photo capped at this size. */
const GLITCH_MAX = 2048;
const THUMBNAIL_SIZE = 192;
const STRIP_PIXELS = 3_000_000;

function createSurface(width: number, height: number): Surface {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function contextOf(surface: Surface): Context {
  const context = surface.getContext("2d", { willReadFrequently: true }) as Context | null;
  if (!context) throw new Error("This device ran out of memory for the picture.");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  return context;
}

function shrinkToFit(
  picture: Picture,
  maximum: number,
): { surface: Surface; context: Context } {
  const scale = Math.min(1, maximum / Math.max(picture.width, picture.height));
  const surface = createSurface(
    Math.max(1, Math.round(picture.width * scale)),
    Math.max(1, Math.round(picture.height * scale)),
  );
  const context = contextOf(surface);
  context.drawImage(picture, 0, 0, surface.width, surface.height);
  return { surface, context };
}

/**
 * photo → turn/mirror → glitch → frame on the grid → tone → dots.
 *
 * Each step keeps its last result, so moving one slider only redoes the steps
 * after it. Runs in a worker, or on the page if workers can't draw.
 */
export class Pipeline {
  private photo: Picture | null = null;
  private oriented: Surface | null = null;
  private glitched: Surface | null = null;
  private levels: LuminanceLevels | null = null;
  private framed: Luminance | null = null;
  private dots: Bitmap | null = null;
  private orientedKey = "";
  private glitchKey = "";
  private framedKey = "";
  private dotsKey = "";

  setPhoto(photo: Picture): void {
    if (this.photo && "close" in this.photo) this.photo.close();
    this.photo = photo;
    this.orientedKey = "";
  }

  render({ edit, previewWidth, previewHeight }: RenderRequest): RenderOutput {
    const output: Partial<RenderOutput> = {};
    const orientedKey = `${edit.turns}/${edit.mirrored}`;
    if (orientedKey !== this.orientedKey || !this.oriented) {
      this.oriented = this.orient(edit.turns, edit.mirrored);
      this.orientedKey = orientedKey;
      this.glitchKey = "";
      output.original = shrinkToFit(this.oriented, GLITCH_MAX).surface;
      output.thumbnails = this.createThumbnails(this.oriented);
    }

    const glitchKey = JSON.stringify([edit.glitch, edit.seed]);
    if (glitchKey !== this.glitchKey || !this.glitched) {
      this.glitched = this.glitch(this.oriented, edit);
      this.levels = this.analyze(this.glitched);
      this.glitchKey = glitchKey;
      this.framedKey = "";
      output.color = shrinkToFit(this.glitched, GLITCH_MAX).surface;
    }

    const framedKey = JSON.stringify([edit.frame, edit.sheet]);
    if (framedKey !== this.framedKey || !this.framed) {
      this.framed = this.frame(this.glitched, edit);
      this.framedKey = framedKey;
      this.dotsKey = "";
    }

    const dotsKey = JSON.stringify(edit.tone);
    if (dotsKey !== this.dotsKey || !this.dots) {
      this.dots = this.dither(this.framed, edit);
      this.dotsKey = dotsKey;
    }

    const width = Math.max(1, Math.min(previewWidth, this.dots.width));
    const height = Math.max(1, Math.min(previewHeight, this.dots.height));
    return {
      ...output,
      dots: this.dots,
      preview: new ImageData(bitmapToRgba(this.dots, width, height), width, height),
    };
  }

  private orient(turns: number, mirrored: boolean): Surface {
    if (!this.photo) throw new Error("Load a photo first.");
    const { width, height } = this.photo;
    const sideways = turns % 2 === 1;
    const surface = createSurface(sideways ? height : width, sideways ? width : height);
    const context = contextOf(surface);
    context.translate(surface.width / 2, surface.height / 2);
    if (mirrored) context.scale(-1, 1);
    context.rotate((turns * Math.PI) / 2);
    context.drawImage(this.photo, -width / 2, -height / 2);
    return surface;
  }

  private glitch(source: Surface, edit: Edit): Surface {
    if (!hasGlitch(edit.glitch)) return source;
    const { surface, context } = shrinkToFit(source, GLITCH_MAX);
    const image = context.getImageData(0, 0, surface.width, surface.height);
    image.data.set(
      applyGlitchStack(image.data, image.width, image.height, edit.glitch, edit.seed),
    );
    context.putImageData(image, 0, 0);
    return surface;
  }

  private analyze(source: Surface): LuminanceLevels {
    const { surface, context } = shrinkToFit(source, 512);
    return calculateAutoLevels(
      context.getImageData(0, 0, surface.width, surface.height).data,
    );
  }

  private createThumbnails(source: Surface): ImageData[] {
    const { surface, context } = shrinkToFit(source, THUMBNAIL_SIZE);
    const size = Math.min(surface.width, surface.height);
    const sample = context.getImageData(
      Math.floor((surface.width - size) / 2),
      Math.floor((surface.height - size) / 2),
      size,
      size,
    );
    return GLITCH_EFFECTS.map(({ id }) => {
      const thumbnail = new ImageData(size, size);
      thumbnail.data.set(
        applyGlitchEffect(sample.data, size, size, {
          effect: id,
          intensity: 0.6,
          seed: 0xc0ffee,
        }),
      );
      return thumbnail;
    });
  }

  /**
   * Place the photo on the grid at one gray value per printer dot. Works in
   * strips to save memory: the largest grid is about 25 million dots.
   */
  private frame(source: Surface, edit: Edit): Luminance {
    const { width, height } = layoutForSheet(edit.sheet).total;
    const placement = calculateImagePlacement(
      source.width,
      source.height,
      width,
      height,
      edit.frame,
    );
    const stripHeight = Math.min(height, Math.max(64, Math.floor(STRIP_PIXELS / width)));
    const context = contextOf(createSurface(width, stripHeight));
    const data =
      this.framed?.data.length === width * height
        ? this.framed.data
        : new Uint8Array(width * height);

    for (let top = 0; top < height; top += stripHeight) {
      const rows = Math.min(stripHeight, height - top);
      context.fillStyle = "#fff";
      context.fillRect(0, 0, width, stripHeight);
      context.drawImage(
        source,
        placement.x,
        placement.y - top,
        placement.width,
        placement.height,
      );
      const strip = context.getImageData(0, 0, width, rows);
      writeLuminance(strip.data, data, top * width);
    }
    return { width, height, data };
  }

  /**
   * Dither the whole assembled picture in one pass, so the dot pattern runs
   * straight across the seams between labels.
   */
  private dither({ width, height, data }: Luminance, edit: Edit): Bitmap {
    const curve = buildToneCurve(edit.tone, edit.tone.auto ? this.levels : null);
    const dots = createBitmap(width, height);
    const writer = createDither(dots, edit.tone.dither);
    const row = new Uint8ClampedArray(width);
    for (let y = 0; y < height; y += 1) {
      const start = y * width;
      for (let x = 0; x < width; x += 1) row[x] = curve[data[start + x]];
      writer.writeRow(row, y);
    }
    return dots;
  }
}
