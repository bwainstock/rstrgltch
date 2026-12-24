import type { Edit } from "./core/edit";
import { calculateImagePlacement, type MosaicLayout } from "./core/mosaic";
import type { Picture } from "./render/pipeline";

function prefersShareSheet(file: File): boolean {
  return (
    matchMedia("(pointer: coarse)").matches &&
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [file] })
  );
}

/** Opens the share sheet on phones and tablets, and downloads everywhere else. */
export async function saveFile(blob: Blob, name: string): Promise<boolean> {
  const file = new File([blob], name, { type: blob.type });
  if (prefersShareSheet(file)) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return false;
      // Sharing was refused, so fall through to a download.
    }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

/** The full-color picture as framed on the grid. */
export function createColorPng(
  picture: Picture,
  edit: Edit,
  layout: MosaicLayout,
): Promise<Blob> {
  const scale = Math.min(1, 2400 / Math.max(layout.total.width, layout.total.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(layout.total.width * scale);
  canvas.height = Math.round(layout.total.height * scale);
  const context = canvas.getContext("2d");
  if (!context) return Promise.reject(new Error("The picture could not be saved."));
  const place = calculateImagePlacement(
    picture.width,
    picture.height,
    canvas.width,
    canvas.height,
    edit.frame,
  );
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(picture, place.x, place.y, place.width, place.height);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error("The picture could not be saved.")),
      "image/png",
    );
  });
}
