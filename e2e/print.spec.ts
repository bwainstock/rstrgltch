import { expect, test } from "@playwright/test";
import { addFakePrinter, loadTestPhoto, readPrintedLabels, tool } from "./helpers";

test.beforeEach(async ({ page }) => {
  await addFakePrinter(page);
  await page.goto("/");
});

test("connects and prints every label at full size", async ({ page }) => {
  await loadTestPhoto(page);
  await page.getByRole("button", { name: "Shred", exact: true }).click();
  await tool(page, "Print").click();
  await page.getByRole("button", { name: "Connect printer" }).click();
  await page.getByRole("button", { name: "Print 9 labels" }).click();
  await expect(page.getByText("All 9 labels sent to the printer.")).toBeVisible();

  const labels = await readPrintedLabels(page);
  expect(labels).toHaveLength(9);
  for (const label of labels) {
    expect(label.header).toContain("SIZE 101.6 mm,76.2 mm\r\n");
    expect([label.stride, label.height]).toEqual([102, 609]);
  }
});

test("a tall photo on wide labels is turned to match the feed", async ({ page }) => {
  await loadTestPhoto(page, 900, 1200);
  await tool(page, "Print").click();
  await page.getByRole("button", { name: "Connect printer" }).click();
  await page.getByRole("button", { name: "Print 9 labels" }).click();
  await expect(page.getByText("All 9 labels sent to the printer.")).toBeVisible();
  const [label] = await readPrintedLabels(page);
  expect([label.stride, label.height]).toEqual([102, 609]);
});

for (const [size, header, stride, height] of [
  ["4x6", "SIZE 101.6 mm,152.4 mm", 102, 1218],
  ["4x3", "SIZE 101.6 mm,76.2 mm", 102, 609],
  ["2x2", "SIZE 50.8 mm,50.8 mm", 51, 406],
] as const) {
  test(`prints ${size} labels at their real size`, async ({ page }) => {
    await loadTestPhoto(page);
    await tool(page, "Labels").click();
    await page.getByLabel("Label in the printer").selectOption(size);
    await expect(page.getByText("Wide", { exact: true })).toHaveCount(size === "2x2" ? 0 : 1);
    await tool(page, "Print").click();
    await page.getByRole("button", { name: "Connect printer" }).click();
    await page.getByRole("button", { name: "Print 9 labels" }).click();
    await expect(page.getByText("All 9 labels sent to the printer.")).toBeVisible();
    const labels = await readPrintedLabels(page);
    expect(labels).toHaveLength(9);
    for (const label of labels) {
      expect(label.header).toContain(`${header}\r\n`);
      expect([label.stride, label.height]).toEqual([stride, height]);
    }
  });
}

test("after losing the printer, only the missing labels are printed again", async ({
  page,
}) => {
  await loadTestPhoto(page);
  await tool(page, "Print").click();
  await page.getByRole("button", { name: "Connect printer" }).click();
  // Enough for four labels and part of a fifth.
  await page.evaluate(() => {
    (window as unknown as { fakePrinter: { failAfterBytes: number } }).fakePrinter.failAfterBytes =
      62_250 * 4.5;
  });
  await page.getByRole("button", { name: "Print 9 labels" }).click();
  await expect(page.getByText("Labels still to print: 5, 6, 7, 8, 9.")).toBeVisible();

  await page.evaluate(() => {
    const { fakePrinter } = window as unknown as {
      fakePrinter: { failAfterBytes: number; received: number[] };
    };
    fakePrinter.failAfterBytes = Infinity;
    fakePrinter.received.length = 0;
  });
  await page.getByRole("button", { name: "Connect printer" }).click();
  await page.getByRole("button", { name: "Print 5 labels" }).click();
  await expect(page.getByText("All 5 labels sent to the printer.")).toBeVisible();
  expect(await readPrintedLabels(page)).toHaveLength(5);
});

test("saves a PDF holding the same dots that print", async ({ page }) => {
  await loadTestPhoto(page);
  await tool(page, "Print").click();
  await page.getByRole("button", { name: "Connect printer" }).click();
  await page.getByRole("button", { name: "Print 9 labels" }).click();
  await expect(page.getByText("All 9 labels sent to the printer.")).toBeVisible();
  const labels = await readPrintedLabels(page);

  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save labels as PDF" }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe("rstrgltch-3x3.pdf");
  const chunks: Buffer[] = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk as Buffer);
  const pdf = Buffer.concat(chunks);
  for (const label of labels) expect(pdf.includes(Buffer.from(label.data))).toBe(true);
});
