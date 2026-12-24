import type { Bitmap } from "./bitmap";

const POINTS_PER_MM = 72 / 25.4;

/**
 * Write a PDF with one label per page at its real size. The printer's 1-bit
 * raster (set bit = white) is already what PDF expects for 1-bit gray, so the
 * pages hold exactly the dots that would have printed.
 */
export function buildLabelPdf(
  labels: readonly Bitmap[],
  widthMm: number,
  heightMm: number,
): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (part: string | Uint8Array) => {
    const bytes = typeof part === "string" ? encoder.encode(part) : part;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (id: number, dictionary: string, stream?: Uint8Array) => {
    offsets[id] = length;
    push(`${id} 0 obj\n${dictionary}\n`);
    if (stream) {
      push("stream\n");
      push(stream);
      push("\nendstream\n");
    }
    push("endobj\n");
  };

  const width = (widthMm * POINTS_PER_MM).toFixed(2);
  const height = (heightMm * POINTS_PER_MM).toFixed(2);
  const pageId = (index: number) => 3 + index * 3;

  push("%PDF-1.4\n");
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(
    2,
    `<< /Type /Pages /Count ${labels.length} /Kids [${labels
      .map((_, index) => `${pageId(index)} 0 R`)
      .join(" ")}] >>`,
  );
  labels.forEach((label, index) => {
    const id = pageId(index);
    const drawing = encoder.encode(`q ${width} 0 0 ${height} 0 0 cm /L Do Q`);
    object(
      id,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] ` +
        `/Contents ${id + 1} 0 R /Resources << /XObject << /L ${id + 2} 0 R >> >> >>`,
    );
    object(id + 1, `<< /Length ${drawing.length} >>`, drawing);
    object(
      id + 2,
      `<< /Type /XObject /Subtype /Image /Width ${label.width} /Height ${label.height} ` +
        `/ColorSpace /DeviceGray /BitsPerComponent 1 /Length ${label.data.length} >>`,
      label.data,
    );
  });

  const size = pageId(labels.length);
  const crossReference = length;
  push(`xref\n0 ${size}\n0000000000 65535 f \n`);
  for (let id = 1; id < size; id += 1) {
    push(`${String(offsets[id]).padStart(10, "0")} 00000 n \n`);
  }
  push(
    `trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${crossReference}\n%%EOF\n`,
  );

  const result = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}
