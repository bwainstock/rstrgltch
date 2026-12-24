import { useEffect, useRef, useState } from "react";
import { Dialog } from "./Dialog";

interface CameraDialogProps {
  onCapture: (blob: Blob) => void;
  onClose: () => void;
}

function describeCameraError(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError") {
      return "Camera access is blocked. Allow the camera for this page in your browser's settings, then try again.";
    }
    if (error.name === "NotFoundError") return "No camera found. Choose a photo instead.";
    if (error.name === "NotReadableError") {
      return "Another app is using the camera. Close it, then try again.";
    }
  }
  return "The camera didn't start. Choose a photo instead.";
}

export function CameraDialog({ onCapture, onClose }: CameraDialogProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let open = true;
    let stream: MediaStream | null = null;
    const stop = () => stream?.getTracks().forEach((track) => track.stop());

    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: "environment",
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
        });
        const video = videoRef.current;
        if (!open || !video) {
          stop();
          return;
        }
        video.srcObject = stream;
        await video.play();
      } catch (cause) {
        if (open) setError(describeCameraError(cause));
      }
    }

    void start();
    return () => {
      open = false;
      stop();
    };
  }, []);

  function capture() {
    const video = videoRef.current;
    if (!video?.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")?.drawImage(video, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (blob) onCapture(blob);
        else setError("That frame couldn't be saved. Try again.");
      },
      "image/jpeg",
      0.95,
    );
  }

  return (
    <Dialog title="Take a photo" onClose={onClose}>
      <div className="camera-view">
        <video
          ref={videoRef}
          muted
          playsInline
          onLoadedData={() => setReady(true)}
          aria-label="Camera view"
        />
        {error ? (
          <p role="alert">{error}</p>
        ) : !ready ? (
          <p role="status">Starting camera…</p>
        ) : null}
      </div>
      <button
        type="button"
        className="primary"
        onClick={capture}
        disabled={!ready || error !== null}
      >
        Take photo
      </button>
    </Dialog>
  );
}
