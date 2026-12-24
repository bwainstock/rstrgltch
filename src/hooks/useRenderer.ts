import { useCallback, useEffect, useRef, useState } from "react";
import type { Edit } from "../core/edit";
import { Renderer, type RenderResult } from "../render/renderer";

export function useRenderer(
  edit: Edit,
  photo: HTMLCanvasElement | null,
  previewWidth: number,
  previewHeight: number,
  onError: (message: string) => void,
) {
  const rendererRef = useRef<Renderer | null>(null);
  const onErrorRef = useRef(onError);
  const [result, setResult] = useState<RenderResult | null>(null);
  /** The photo the renderer has finished loading. */
  const [loaded, setLoaded] = useState<HTMLCanvasElement | null>(null);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const getRenderer = useCallback(() => {
    rendererRef.current ??= new Renderer({
      onResult: setResult,
      onError: (message) => onErrorRef.current(message),
    });
    return rendererRef.current;
  }, []);

  useEffect(
    () => () => {
      rendererRef.current?.dispose();
      rendererRef.current = null;
    },
    [],
  );

  useEffect(() => {
    if (!photo) return;
    let current = true;
    getRenderer()
      .setPhoto(photo)
      .then(() => {
        if (current) setLoaded(photo);
      })
      .catch(() => onErrorRef.current("This photo is too big for this device to open."));
    return () => {
      current = false;
    };
  }, [getRenderer, photo]);

  useEffect(() => {
    if (!loaded || loaded !== photo || previewWidth < 1 || previewHeight < 1) return;
    getRenderer().request({ edit, previewWidth, previewHeight });
  }, [edit, getRenderer, loaded, photo, previewHeight, previewWidth]);

  // Photos are large. Free each picture as soon as a newer one replaces it.
  const { color, original } = result ?? {};
  useEffect(() => () => release(color), [color]);
  useEffect(() => () => release(original), [original]);

  return {
    result: photo ? result : null,
    isCurrent: result?.edit === edit && loaded === photo,
  };
}

function release(picture: RenderResult["color"] | undefined): void {
  if (picture && "close" in picture) picture.close();
}
