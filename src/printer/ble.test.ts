import { describe, expect, it } from "vitest";
import { sendJob } from "./ble";

function fakeCharacteristic(properties: { write: boolean; writeWithoutResponse: boolean }) {
  const writes: { bytes: number[]; waited: boolean }[] = [];
  const record = (waited: boolean) => async (chunk: Uint8Array) => {
    writes.push({ bytes: [...chunk], waited });
  };
  const characteristic = {
    properties,
    writeValueWithResponse: record(true),
    writeValueWithoutResponse: record(false),
  } as unknown as BluetoothRemoteGATTCharacteristic;
  return { characteristic, writes };
}

const job = Uint8Array.from({ length: 180 * 9 + 5 }, (_, index) => index % 251);

describe("sending a job", () => {
  it("sends every byte in order, waiting for a reply every eighth write and at the end", async () => {
    const { characteristic, writes } = fakeCharacteristic({
      write: true,
      writeWithoutResponse: true,
    });
    const progress: number[] = [];
    await sendJob(characteristic, job, (sent) => progress.push(sent));
    expect(writes.flatMap(({ bytes }) => bytes)).toEqual([...job]);
    expect(writes.map(({ waited }) => waited)).toEqual([
      ...Array(7).fill(false),
      true,
      false,
      true,
    ]);
    expect(progress.at(-1)).toBe(job.length);
  });

  it("waits for every reply when that is all the printer offers", async () => {
    const { characteristic, writes } = fakeCharacteristic({
      write: true,
      writeWithoutResponse: false,
    });
    await sendJob(characteristic, job, () => undefined);
    expect(writes.every(({ waited }) => waited)).toBe(true);
  });

  it("uses the older write method where the newer ones are missing", async () => {
    const received: number[] = [];
    const characteristic = {
      properties: { write: true, writeWithoutResponse: true },
      writeValue: async (chunk: Uint8Array) => void received.push(...chunk),
    } as unknown as BluetoothRemoteGATTCharacteristic;
    await sendJob(characteristic, job, () => undefined);
    expect(received).toEqual([...job]);
  });
});
