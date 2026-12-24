import type { Page } from "@playwright/test";

/** Adds a pretend PL70e-BT that records every byte. Call before opening the page. */
export async function addFakePrinter(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const received: number[] = [];
    const state = { received, failAfterBytes: Infinity };
    const device = Object.assign(new EventTarget(), {
      name: "PL70e-BT-TEST",
      gatt: {
        connected: false,
        async connect() {
          this.connected = true;
          return this;
        },
        disconnect() {
          if (!this.connected) return;
          this.connected = false;
          device.dispatchEvent(new Event("gattserverdisconnected"));
        },
        async getPrimaryService() {
          return { getCharacteristic: async () => characteristic };
        },
      },
    });
    const write = async (chunk: Uint8Array) => {
      if (received.length + chunk.length > state.failAfterBytes) {
        device.gatt.disconnect();
        throw new DOMException("GATT operation failed", "NetworkError");
      }
      received.push(...chunk);
    };
    const characteristic = {
      properties: { write: true, writeWithoutResponse: true },
      writeValueWithResponse: write,
      writeValueWithoutResponse: write,
    };
    Object.defineProperty(navigator, "bluetooth", {
      value: { requestDevice: async () => device },
    });
    Object.assign(window, { fakePrinter: state });
  });
}

export interface PrintedLabel {
  header: string;
  stride: number;
  height: number;
  data: Uint8Array;
}

/** Reads the recorded bytes the way the printer would. */
export async function readPrintedLabels(page: Page): Promise<PrintedLabel[]> {
  const bytes = Uint8Array.from(
    await page.evaluate(
      () =>
        (window as unknown as { fakePrinter: { received: number[] } }).fakePrinter.received,
    ),
  );
  const text = new TextDecoder("latin1").decode(bytes);
  const labels: PrintedLabel[] = [];
  let position = 0;
  while (position < bytes.length) {
    const match = /BITMAP 0,0,(\d+),(\d+),0,/.exec(text.slice(position, position + 300));
    if (!match) throw new Error(`No BITMAP command after byte ${position}.`);
    const start = position + match.index + match[0].length;
    const stride = Number(match[1]);
    const height = Number(match[2]);
    const end = start + stride * height;
    const footer = "\r\nPRINT 1,1\r\n";
    if (text.slice(end, end + footer.length) !== footer) {
      throw new Error("The label's data has the wrong length.");
    }
    labels.push({
      header: text.slice(position, start),
      stride,
      height,
      data: bytes.slice(start, end),
    });
    position = end + footer.length;
  }
  return labels;
}

/** A gradient with a dark circle: every tone, plus an edge that crosses seams. */
export async function loadTestPhoto(page: Page, width = 1200, height = 900): Promise<void> {
  const dataUrl = await page.evaluate(
    ([w, h]) => {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const context = canvas.getContext("2d")!;
      const gradient = context.createLinearGradient(0, 0, w, h);
      gradient.addColorStop(0, "#fff3c4");
      gradient.addColorStop(1, "#2b1055");
      context.fillStyle = gradient;
      context.fillRect(0, 0, w, h);
      context.fillStyle = "#d1206b";
      context.beginPath();
      context.arc(w / 2, h / 2, h / 3, 0, Math.PI * 2);
      context.fill();
      return canvas.toDataURL("image/png");
    },
    [width, height],
  );
  await page.getByTestId("file-input").setInputFiles({
    name: "test.png",
    mimeType: "image/png",
    buffer: Buffer.from(dataUrl.split(",")[1], "base64"),
  });
  await page.getByTestId("stage-canvas").waitFor();
}

export function tool(page: Page, name: string) {
  return page.getByRole("navigation", { name: "Tools" }).getByRole("button", { name });
}
