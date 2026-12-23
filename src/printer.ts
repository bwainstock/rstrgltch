const SERVICE_UUIDS = [
  "0000fff0-0000-1000-8000-00805f9b34fb",
  "0000fee7-0000-1000-8000-00805f9b34fb",
  "49535343-fe7d-4ae5-8fa9-9fafd205e455",
];

const WRITE_TARGETS = [
  {
    service: SERVICE_UUIDS[0],
    characteristic: "0000fff2-0000-1000-8000-00805f9b34fb",
  },
  {
    service: SERVICE_UUIDS[1],
    characteristic: "0000fec7-0000-1000-8000-00805f9b34fb",
  },
  {
    service: SERVICE_UUIDS[2],
    characteristic: "49535343-8841-43f4-a8d4-ecbe34729bb3",
  },
];

export interface PrinterConnection {
  device: BluetoothDevice;
  characteristic: BluetoothRemoteGATTCharacteristic;
}

export interface PrintSettings {
  widthMm: number;
  heightMm: number;
  copies: number;
  density: number;
  threshold: number;
  dither: boolean;
  invert: boolean;
}

function encode(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((total, part) => total + part.length, 0);
  const result = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

export function isWebBluetoothSupported(): boolean {
  return "bluetooth" in navigator;
}

export async function discoverPrinter(
  onDisconnect: () => void,
): Promise<PrinterConnection> {
  if (!isWebBluetoothSupported()) {
    throw new Error("Web Bluetooth is unavailable. Use Chrome or Edge on macOS.");
  }

  const device = await navigator.bluetooth.requestDevice({
    filters: [{ namePrefix: "PL70e-BT" }],
    optionalServices: SERVICE_UUIDS,
  });
  device.addEventListener("gattserverdisconnected", onDisconnect);

  const server = await device.gatt?.connect();
  if (!server) {
    throw new Error("The printer was selected but its GATT server did not connect.");
  }

  for (const target of WRITE_TARGETS) {
    try {
      const service = await server.getPrimaryService(target.service);
      const characteristic = await service.getCharacteristic(target.characteristic);
      return { device, characteristic };
    } catch {
      // Firmware variants expose one of the known write channels.
    }
  }

  device.gatt?.disconnect();
  throw new Error("Connected, but no supported PL70e write channel was found.");
}

export function rasterizeCanvas(
  canvas: HTMLCanvasElement,
  threshold: number,
  dither: boolean,
  invert: boolean,
): Uint8Array {
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) {
    throw new Error("Could not read the label canvas.");
  }

  const { width, height } = canvas;
  const pixels = context.getImageData(0, 0, width, height).data;
  return rasterizePixels(pixels, width, height, threshold, dither, invert);
}

export function rasterizePixels(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  threshold: number,
  dither: boolean,
  invert: boolean,
): Uint8Array {
  const gray = new Float32Array(width * height);

  for (let index = 0; index < gray.length; index += 1) {
    const offset = index * 4;
    const alpha = pixels[offset + 3] / 255;
    const composited =
      (0.299 * pixels[offset] + 0.587 * pixels[offset + 1] + 0.114 * pixels[offset + 2]) *
        alpha +
      255 * (1 - alpha);
    gray[index] = invert ? 255 - composited : composited;
  }

  if (dither) {
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const index = y * width + x;
        const oldValue = gray[index];
        const newValue = oldValue < threshold ? 0 : 255;
        const error = oldValue - newValue;
        gray[index] = newValue;

        if (x + 1 < width) gray[index + 1] += (error * 7) / 16;
        if (y + 1 < height) {
          if (x > 0) gray[index + width - 1] += (error * 3) / 16;
          gray[index + width] += (error * 5) / 16;
          if (x + 1 < width) gray[index + width + 1] += error / 16;
        }
      }
    }
  }

  const rowBytes = Math.ceil(width / 8);
  const raster = new Uint8Array(rowBytes * height).fill(0xff);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const isBlack = dither ? gray[y * width + x] === 0 : gray[y * width + x] < threshold;
      if (isBlack) {
        raster[y * rowBytes + Math.floor(x / 8)] &= ~(0x80 >> (x % 8));
      }
    }
  }
  return raster;
}

export function rasterToMonochromePixels(
  raster: Uint8Array,
  width: number,
  height: number,
): Uint8ClampedArray {
  const rowBytes = Math.ceil(width / 8);
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const isBlack =
        (raster[y * rowBytes + Math.floor(x / 8)] & (0x80 >> (x % 8))) === 0;
      const value = isBlack ? 0 : 255;
      const offset = (y * width + x) * 4;
      pixels[offset] = value;
      pixels[offset + 1] = value;
      pixels[offset + 2] = value;
      pixels[offset + 3] = 255;
    }
  }
  return pixels;
}

export function createThermalPreviewCanvas(
  canvas: HTMLCanvasElement,
  settings: Pick<PrintSettings, "threshold" | "dither" | "invert">,
): HTMLCanvasElement {
  const raster = rasterizeCanvas(
    canvas,
    settings.threshold,
    settings.dither,
    settings.invert,
  );
  const preview = document.createElement("canvas");
  preview.width = canvas.width;
  preview.height = canvas.height;
  const context = preview.getContext("2d");
  if (!context) throw new Error("Could not create the thermal preview.");
  const image = context.createImageData(preview.width, preview.height);
  image.data.set(rasterToMonochromePixels(raster, preview.width, preview.height));
  context.putImageData(image, 0, 0);
  return preview;
}

export function buildTsplJobFromRaster(
  width: number,
  height: number,
  raster: Uint8Array,
  settings: PrintSettings,
): Uint8Array {
  const rowBytes = Math.ceil(width / 8);
  const setup = [
      `SIZE ${settings.widthMm} mm,${settings.heightMm} mm`,
      "GAP 2 mm,0 mm",
      `DENSITY ${settings.density}`,
      "SPEED 4",
      "DIRECTION 0,0",
      "CLS",
    ].join("\r\n");
  const header = encode(`${setup}\r\nBITMAP 0,0,${rowBytes},${height},0,`);
  const footer = encode(`\r\nPRINT ${settings.copies},1\r\n`);
  return concatBytes([header, raster, footer]);
}

export function buildTsplJob(canvas: HTMLCanvasElement, settings: PrintSettings): Uint8Array {
  const raster = rasterizeCanvas(
    canvas,
    settings.threshold,
    settings.dither,
    settings.invert,
  );
  return buildTsplJobFromRaster(canvas.width, canvas.height, raster, settings);
}

export async function printCanvas(
  connection: PrinterConnection,
  canvas: HTMLCanvasElement,
  settings: PrintSettings,
  onProgress: (sent: number, total: number) => void,
): Promise<void> {
  if (!connection.device.gatt?.connected) {
    throw new Error("The printer disconnected. Discover it again.");
  }

  const job = buildTsplJob(canvas, settings);
  await sendJob(connection.characteristic, job, onProgress);
}

export async function sendJob(
  characteristic: BluetoothRemoteGATTCharacteristic,
  job: Uint8Array,
  onProgress: (sent: number, total: number) => void,
): Promise<void> {
  const chunkSize = 180;
  const useWriteWithoutResponse = characteristic.properties.writeWithoutResponse;
  const canCheckpointWithResponse = characteristic.properties.write;
  const checkpointEvery = 8;
  let lastReportedPercent = -1;

  for (let offset = 0; offset < job.length; offset += chunkSize) {
    const chunk = job.slice(offset, offset + chunkSize);
    const chunkNumber = Math.floor(offset / chunkSize) + 1;
    const isLastChunk = offset + chunk.length === job.length;
    const shouldCheckpoint =
      canCheckpointWithResponse && (chunkNumber % checkpointEvery === 0 || isLastChunk);

    if (useWriteWithoutResponse && !shouldCheckpoint) {
      await characteristic.writeValueWithoutResponse(chunk);
    } else {
      await characteristic.writeValueWithResponse(chunk);
    }

    const sent = Math.min(offset + chunk.length, job.length);
    const percent = Math.round((sent / job.length) * 100);
    if (percent >= lastReportedPercent + 2 || sent === job.length) {
      onProgress(sent, job.length);
      lastReportedPercent = percent;
    }
  }
}
