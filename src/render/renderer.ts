import type { Bitmap } from "../core/bitmap";
import type { Edit } from "../core/edit";
import { Pipeline, type Picture, type RenderRequest } from "./pipeline";
import type { FromWorker, ToWorker } from "./protocol";

export interface RenderResult {
  /** The edit these pictures show. */
  edit: Edit;
  original: Picture;
  color: Picture;
  thumbnails: ImageData[];
  dots: Bitmap;
  preview: ImageData;
}

export interface RendererEvents {
  onResult: (result: RenderResult) => void;
  onError: (message: string) => void;
}

function canUseWorker(): boolean {
  return (
    typeof Worker !== "undefined" &&
    typeof OffscreenCanvas !== "undefined" &&
    typeof createImageBitmap === "function"
  );
}

/**
 * Runs the pipeline off the page's main thread and skips stale work: while one
 * render is running, only the newest request waits behind it.
 */
export class Renderer {
  private readonly worker: Worker | null;
  private readonly pipeline: Pipeline | null;
  private running: RenderRequest | null = null;
  private queued: RenderRequest | null = null;
  private latest: Partial<RenderResult> = {};
  /** Goes up with each photo, so a late result for the last photo is dropped. */
  private photoId = 0;
  private runningPhotoId = 0;

  constructor(private readonly events: RendererEvents) {
    if (canUseWorker()) {
      this.pipeline = null;
      this.worker = new Worker(new URL("./worker.ts", import.meta.url), {
        type: "module",
      });
      this.worker.onmessage = (event: MessageEvent<FromWorker>) =>
        this.receive(event.data);
      this.worker.onerror = () =>
        this.receive({
          type: "failed",
          message: "The image engine stopped. Reload the page to restart it.",
        });
    } else {
      this.worker = null;
      this.pipeline = new Pipeline();
    }
  }

  async setPhoto(photo: HTMLCanvasElement): Promise<void> {
    if (this.worker) {
      const bitmap = await createImageBitmap(photo);
      this.send({ type: "photo", photo: bitmap }, [bitmap]);
    } else {
      this.pipeline?.setPhoto(photo);
    }
    this.latest = {};
    this.photoId += 1;
  }

  request(request: RenderRequest): void {
    if (this.photoId === 0) return;
    if (this.running) {
      this.queued = request;
      return;
    }
    this.running = request;
    this.runningPhotoId = this.photoId;
    if (this.worker) {
      this.send({ type: "render", request });
      return;
    }
    setTimeout(() => {
      try {
        const output = this.pipeline!.render(request);
        this.receive({ type: "rendered", ...output } as unknown as FromWorker);
      } catch (error) {
        this.receive({
          type: "failed",
          message: error instanceof Error ? error.message : "The picture could not be processed.",
        });
      }
    });
  }

  dispose(): void {
    this.worker?.terminate();
    this.photoId = 0;
  }

  private send(message: ToWorker, transfer: Transferable[] = []): void {
    this.worker?.postMessage(message, transfer);
  }

  private receive(message: FromWorker): void {
    const finished = this.running;
    this.running = null;
    if (message.type === "failed") {
      this.events.onError(message.message);
    } else if (finished && this.runningPhotoId === this.photoId) {
      this.latest = {
        edit: finished.edit,
        original: message.original ?? this.latest.original,
        color: message.color ?? this.latest.color,
        thumbnails: message.thumbnails ?? this.latest.thumbnails,
        dots: message.dots,
        preview: message.preview,
      };
      if (this.latest.original && this.latest.color) {
        this.events.onResult(this.latest as RenderResult);
      }
    }
    const next = this.queued;
    this.queued = null;
    if (next) this.request(next);
  }
}
