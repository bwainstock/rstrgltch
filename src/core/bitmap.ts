/**
 * A packed 1-bit image. This is the printer's own format: most significant bit
 * first, rows padded to whole bytes, and a CLEARED bit prints black.
 */
export interface Bitmap {
  width: number;
  height: number;
  stride: number;
  data: Uint8Array;
}

export function createBitmap(width: number, height: number): Bitmap {
  const stride = Math.ceil(width / 8);
  return {
    width,
    height,
    stride,
    data: new Uint8Array(stride * height).fill(0xff),
  };
}

export function isBlack(bitmap: Bitmap, x: number, y: number): boolean {
  return (bitmap.data[y * bitmap.stride + (x >> 3)] & (0x80 >> (x & 7))) === 0;
}

export function setBlack(bitmap: Bitmap, x: number, y: number): void {
  bitmap.data[y * bitmap.stride + (x >> 3)] &= ~(0x80 >> (x & 7));
}

/** Cut a rectangle out of a larger bitmap. Areas outside the source stay white. */
export function cropBitmap(
  source: Bitmap,
  left: number,
  top: number,
  width: number,
  height: number,
): Bitmap {
  const result = createBitmap(width, height);
  const firstX = Math.max(0, -left);
  const lastX = Math.min(width, source.width - left);
  for (let y = Math.max(0, -top); y < Math.min(height, source.height - top); y += 1) {
    for (let x = firstX; x < lastX; x += 1) {
      if (isBlack(source, left + x, top + y)) setBlack(result, x, y);
    }
  }
  return result;
}

/** Turn a tile a quarter turn clockwise, so it matches the direction labels feed. */
export function rotateClockwise(source: Bitmap): Bitmap {
  const result = createBitmap(source.height, source.width);
  for (let y = 0; y < source.height; y += 1) {
    const x = source.height - 1 - y;
    for (let column = 0; column < source.width; column += 1) {
      if (isBlack(source, column, y)) setBlack(result, x, column);
    }
  }
  return result;
}

/**
 * Shrink a bitmap to RGBA by averaging every dot that lands in each pixel.
 * Skipping dots instead would create moiré patterns that never print.
 */
export function bitmapToRgba(
  source: Bitmap,
  width: number,
  height: number,
): Uint8ClampedArray<ArrayBuffer> {
  const black = new Uint32Array(width * height);
  const columns = new Uint32Array(source.width);
  const columnSize = new Uint32Array(width);
  const rowSize = new Uint32Array(height);
  for (let x = 0; x < source.width; x += 1) {
    columns[x] = Math.floor((x * width) / source.width);
    columnSize[columns[x]] += 1;
  }

  for (let y = 0; y < source.height; y += 1) {
    const row = Math.floor((y * height) / source.height);
    rowSize[row] += 1;
    const target = row * width;
    for (let byteIndex = 0; byteIndex < source.stride; byteIndex += 1) {
      const byte = source.data[y * source.stride + byteIndex];
      if (byte === 0xff) continue;
      const start = byteIndex << 3;
      const end = Math.min(start + 8, source.width);
      for (let x = start; x < end; x += 1) {
        if ((byte & (0x80 >> (x & 7))) === 0) black[target + columns[x]] += 1;
      }
    }
  }

  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x;
      const total = columnSize[x] * rowSize[y];
      const value = total > 0 ? 255 - (black[index] * 255) / total : 255;
      const offset = index * 4;
      pixels[offset] = value;
      pixels[offset + 1] = value;
      pixels[offset + 2] = value;
      pixels[offset + 3] = 255;
    }
  }
  return pixels;
}
