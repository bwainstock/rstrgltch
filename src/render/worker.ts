/// <reference lib="webworker" />
import { Pipeline, type Surface } from "./pipeline";
import type { FromWorker, ToWorker } from "./protocol";

declare const self: DedicatedWorkerGlobalScope;

const pipeline = new Pipeline();

/** Copies come back to the page. The originals stay here for the next render. */
async function share(surface: Surface | undefined): Promise<ImageBitmap | undefined> {
  return surface ? createImageBitmap(surface) : undefined;
}

self.onmessage = async (event: MessageEvent<ToWorker>) => {
  const message = event.data;
  try {
    if (message.type === "photo") {
      pipeline.setPhoto(message.photo);
      return;
    }
    const output = pipeline.render(message.request);
    const [original, color] = await Promise.all([
      share(output.original),
      share(output.color),
    ]);
    const dots = { ...output.dots, data: output.dots.data.slice() };
    const reply: FromWorker = {
      type: "rendered",
      original,
      color,
      thumbnails: output.thumbnails,
      dots,
      preview: output.preview,
    };
    const transfer: Transferable[] = [dots.data.buffer, output.preview.data.buffer];
    if (original) transfer.push(original);
    if (color) transfer.push(color);
    self.postMessage(reply, transfer);
  } catch (error) {
    const reply: FromWorker = {
      type: "failed",
      message:
        error instanceof Error ? error.message : "The picture could not be processed.",
    };
    self.postMessage(reply);
  }
};
