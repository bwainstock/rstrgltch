import type { Bitmap } from "../core/bitmap";
import type { RenderRequest } from "./pipeline";

export type ToWorker =
  | { type: "photo"; photo: ImageBitmap }
  | { type: "render"; request: RenderRequest };

export type FromWorker =
  | {
      type: "rendered";
      original?: ImageBitmap;
      color?: ImageBitmap;
      thumbnails?: ImageData[];
      dots: Bitmap;
      preview: ImageData;
    }
  | { type: "failed"; message: string };
