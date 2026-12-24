/** Larger than any label grid needs in practice, and small enough for iPhones. */
const MAX_PHOTO_SIDE = 4096;

export interface Photo {
  name: string;
  /** Size of the original file, before any shrinking. */
  width: number;
  height: number;
  canvas: HTMLCanvasElement;
}

export async function openPhoto(blob: Blob, name: string): Promise<Photo> {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => {
      throw new Error("This file can't be opened as a photo. Try a JPEG or PNG.");
    });
    const { naturalWidth: width, naturalHeight: height } = image;
    if (width === 0 || height === 0) {
      throw new Error("This picture has no size. Try a JPEG or PNG.");
    }
    const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This photo is too big for this device to open.");
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return { name, width, height, canvas };
  } finally {
    URL.revokeObjectURL(url);
  }
}
