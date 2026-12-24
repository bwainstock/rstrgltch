const SERVICE_UUIDS = [
  "0000fff0-0000-1000-8000-00805f9b34fb",
  "0000fee7-0000-1000-8000-00805f9b34fb",
  "49535343-fe7d-4ae5-8fa9-9fafd205e455",
];

/** Firmware versions differ in which one of these write channels they offer. */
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

const PRINTER_NAME_PREFIX = "PL70e-BT";
const CONNECT_TIMEOUT_MS = 15_000;
const CHUNK_BYTES = 180;
/** Every eighth write waits for a reply so the printer's buffer can keep up. */
const CHECKPOINT_EVERY = 8;

export interface PrinterConnection {
  device: BluetoothDevice;
  characteristic: BluetoothRemoteGATTCharacteristic;
}

export function isBluetoothSupported(): boolean {
  return typeof navigator !== "undefined" && "bluetooth" in navigator;
}

/** True when the person closed the device chooser without picking a printer. */
export function isChooserCancelled(error: unknown): boolean {
  return error instanceof DOMException && error.name === "NotFoundError";
}

/** Opens the browser's device chooser. Must be called from a click or tap. */
export function choosePrinter(): Promise<BluetoothDevice> {
  return navigator.bluetooth.requestDevice({
    filters: [{ namePrefix: PRINTER_NAME_PREFIX }],
    optionalServices: SERVICE_UUIDS,
  });
}

/** Browsers can wait forever for a printer that is switched off. */
async function connectWithTimeout(
  device: BluetoothDevice,
): Promise<BluetoothRemoteGATTServer> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => {
      device.gatt?.disconnect();
      resolve(undefined);
    }, CONNECT_TIMEOUT_MS);
  });
  const server = await Promise.race([device.gatt?.connect(), timeout]).finally(() =>
    clearTimeout(timer),
  );
  if (!server) {
    throw new Error("The printer didn't answer. Check that it's on and close by.");
  }
  return server;
}

export async function connectPrinter(
  device: BluetoothDevice,
): Promise<PrinterConnection> {
  const server = await connectWithTimeout(device);
  for (const target of WRITE_TARGETS) {
    try {
      const service = await server.getPrimaryService(target.service);
      const characteristic = await service.getCharacteristic(target.characteristic);
      return { device, characteristic };
    } catch {
      // Not on this firmware. Try the next channel.
    }
  }
  device.gatt?.disconnect();
  throw new Error("Connected, but this printer has no PL70e print channel.");
}

/** Some iOS Bluetooth browsers only offer the older, unsuffixed write method. */
function writeChunk(
  characteristic: BluetoothRemoteGATTCharacteristic,
  chunk: Uint8Array<ArrayBuffer>,
  waitForReply: boolean,
): Promise<void> {
  const method = waitForReply
    ? characteristic.writeValueWithResponse
    : characteristic.writeValueWithoutResponse;
  return typeof method === "function"
    ? method.call(characteristic, chunk)
    : characteristic.writeValue(chunk);
}

export async function sendJob(
  characteristic: BluetoothRemoteGATTCharacteristic,
  job: Uint8Array<ArrayBuffer>,
  onProgress: (sentBytes: number) => void,
): Promise<void> {
  const { write, writeWithoutResponse } = characteristic.properties;
  const chunkCount = Math.ceil(job.length / CHUNK_BYTES);

  for (let index = 0; index < chunkCount; index += 1) {
    const chunk = job.slice(index * CHUNK_BYTES, (index + 1) * CHUNK_BYTES);
    const isCheckpoint =
      write && ((index + 1) % CHECKPOINT_EVERY === 0 || index === chunkCount - 1);
    await writeChunk(characteristic, chunk, !writeWithoutResponse || isCheckpoint);
    onProgress(Math.min((index + 1) * CHUNK_BYTES, job.length));
  }
}
