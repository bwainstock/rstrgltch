import type { Bitmap } from "./bitmap";

export interface PrintSettings {
  widthMm: number;
  heightMm: number;
  copies: number;
  /** Printhead heat, 0 (lightest) to 15 (darkest). */
  density: number;
}

/**
 * Build one label's TSPL job. The bitmap must already face the way labels feed.
 */
export function buildTsplJob(
  bitmap: Bitmap,
  settings: PrintSettings,
): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const header = encoder.encode(
    [
      `SIZE ${settings.widthMm} mm,${settings.heightMm} mm`,
      "GAP 2 mm,0 mm",
      `DENSITY ${settings.density}`,
      "SPEED 4",
      "DIRECTION 0,0",
      "CLS",
      `BITMAP 0,0,${bitmap.stride},${bitmap.height},0,`,
    ].join("\r\n"),
  );
  const footer = encoder.encode(`\r\nPRINT ${settings.copies},1\r\n`);
  const job = new Uint8Array(header.length + bitmap.data.length + footer.length);
  job.set(header, 0);
  job.set(bitmap.data, header.length);
  job.set(footer, header.length + bitmap.data.length);
  return job;
}
