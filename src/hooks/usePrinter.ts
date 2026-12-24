import { useCallback, useEffect, useRef, useState } from "react";
import {
  choosePrinter,
  connectPrinter,
  isBluetoothSupported,
  isChooserCancelled,
  sendJob,
  type PrinterConnection,
} from "../printer/ble";

export type PrinterStatus =
  | "unsupported"
  | "disconnected"
  | "connecting"
  | "ready"
  | "printing";

export interface PrintJob {
  /** Position in the grid, starting at 0. */
  label: number;
  build: () => Uint8Array<ArrayBuffer>;
}

export interface PrintProgress {
  /** How many labels are fully sent. */
  sent: number;
  total: number;
  /** Position in the grid of the label being sent now. */
  label: number;
  /** 0 to 1 for the whole run. */
  fraction: number;
  stopping: boolean;
}

export interface PrintOutcome {
  sentLabels: number[];
  stopped: boolean;
  error: Error | null;
}

/** Phones drop Bluetooth when the screen sleeps, so keep it awake during a run. */
async function keepScreenAwake(): Promise<() => void> {
  try {
    const lock = await navigator.wakeLock.request("screen");
    return () => void lock.release().catch(() => undefined);
  } catch {
    return () => undefined;
  }
}

export function usePrinter(onLost: () => void) {
  const [status, setStatus] = useState<PrinterStatus>(() =>
    isBluetoothSupported() ? "disconnected" : "unsupported",
  );
  const [progress, setProgress] = useState<PrintProgress | null>(null);
  const [name, setName] = useState<string | null>(null);
  const deviceRef = useRef<BluetoothDevice | null>(null);
  const connectionRef = useRef<PrinterConnection | null>(null);
  const stopRef = useRef(false);
  const onLostRef = useRef(onLost);

  useEffect(() => {
    onLostRef.current = onLost;
  }, [onLost]);

  const handleDisconnected = useCallback(() => {
    const wasConnected = connectionRef.current !== null;
    connectionRef.current = null;
    setStatus("disconnected");
    if (wasConnected) onLostRef.current();
  }, []);

  const forgetDevice = useCallback(() => {
    const device = deviceRef.current;
    deviceRef.current = null;
    connectionRef.current = null;
    device?.removeEventListener("gattserverdisconnected", handleDisconnected);
    device?.gatt?.disconnect();
  }, [handleDisconnected]);

  useEffect(() => forgetDevice, [forgetDevice]);

  /**
   * Returns true once connected and false if the person closed the chooser.
   * Reuses the last printer unless `another` is set.
   */
  const connect = useCallback(
    async (another = false): Promise<boolean> => {
      const previousStatus = connectionRef.current ? "ready" : "disconnected";
      setStatus("connecting");
      try {
        let device = another ? null : deviceRef.current;
        if (!device) {
          const chosen = await choosePrinter();
          if (chosen !== deviceRef.current) forgetDevice();
          device = chosen;
          device.removeEventListener("gattserverdisconnected", handleDisconnected);
          device.addEventListener("gattserverdisconnected", handleDisconnected);
          deviceRef.current = device;
        }
        connectionRef.current = await connectPrinter(device);
        setName(device.name ?? "PL70e-BT");
        setStatus("ready");
        return true;
      } catch (error) {
        if (isChooserCancelled(error)) {
          setStatus(previousStatus);
          return false;
        }
        // Show the chooser next time in case this printer is out of reach.
        forgetDevice();
        setStatus("disconnected");
        throw error;
      }
    },
    [forgetDevice, handleDisconnected],
  );

  const disconnect = useCallback(() => {
    forgetDevice();
    setStatus("disconnected");
  }, [forgetDevice]);

  const print = useCallback(async (jobs: PrintJob[]): Promise<PrintOutcome> => {
    const connection = connectionRef.current;
    const sentLabels: number[] = [];
    if (!connection?.device.gatt?.connected) {
      return {
        sentLabels,
        stopped: false,
        error: new Error("The printer isn't connected."),
      };
    }

    stopRef.current = false;
    setStatus("printing");
    const allowSleep = await keepScreenAwake();
    let error: Error | null = null;
    try {
      for (const { label, build } of jobs) {
        // Only stop between labels. The printer counts bytes, so a job cut
        // short would swallow the start of the next one.
        if (stopRef.current) break;
        const job = build();
        let shownPercent = -1;
        await sendJob(connection.characteristic, job, (sentBytes) => {
          const fraction = (sentLabels.length + sentBytes / job.length) / jobs.length;
          const percent = Math.floor(fraction * 100);
          if (percent === shownPercent) return;
          shownPercent = percent;
          setProgress({
            sent: sentLabels.length,
            total: jobs.length,
            label,
            fraction,
            stopping: stopRef.current,
          });
        });
        sentLabels.push(label);
      }
    } catch (cause) {
      error = cause instanceof Error ? cause : new Error("The printer stopped answering.");
    } finally {
      allowSleep();
      setProgress(null);
      setStatus(connectionRef.current ? "ready" : "disconnected");
    }
    return { sentLabels, stopped: stopRef.current && !error, error };
  }, []);

  const stop = useCallback(() => {
    stopRef.current = true;
    setProgress((current) => current && { ...current, stopping: true });
  }, []);

  return { status, name, progress, connect, disconnect, print, stop };
}

export type Printer = ReturnType<typeof usePrinter>;
