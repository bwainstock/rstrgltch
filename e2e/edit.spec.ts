import { expect, test, type Page } from "@playwright/test";
import { loadTestPhoto, tool } from "./helpers";

/** How colorful one half of the picture is, from 0 (black and white) up. */
async function colorfulness(page: Page, half: "left" | "right"): Promise<number> {
  return page.getByTestId("stage-canvas").evaluate((element, side) => {
    const canvas = element as HTMLCanvasElement;
    const half = Math.floor(canvas.width / 2) - 40;
    const start = side === "left" ? 0 : canvas.width - half;
    const { data } = canvas.getContext("2d")!.getImageData(start, 0, half, canvas.height);
    let difference = 0;
    for (let index = 0; index < data.length; index += 4) {
      difference += Math.abs(data[index] - data[index + 2]);
    }
    return difference / (data.length / 4);
  }, half);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await loadTestPhoto(page);
});

test("shows color, print, or both at once", async ({ page }) => {
  await expect.poll(() => colorfulness(page, "left")).toBeGreaterThan(10);
  await expect.poll(() => colorfulness(page, "right")).toBe(0);

  const view = page.getByRole("group", { name: "View" });
  await view.getByRole("button", { name: "Color" }).click();
  await expect.poll(() => colorfulness(page, "right")).toBeGreaterThan(10);
  await view.getByRole("button", { name: "Print" }).click();
  await expect.poll(() => colorfulness(page, "left")).toBe(0);
});

test("a glitch changes both the color and print sides, and undo restores them", async ({
  page,
}) => {
  const stage = page.getByTestId("stage-canvas");
  const picture = () =>
    stage.evaluate((element) => (element as HTMLCanvasElement).toDataURL());
  await expect(page.getByText("Rendering")).toHaveCount(0);
  const before = await picture();
  await page.getByRole("button", { name: "Blocks" }).click();
  await expect.poll(picture).not.toBe(before);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(picture).toBe(before);
});

test("number keys switch tools", async ({ page }) => {
  await page.keyboard.press("4");
  await expect(tool(page, "Labels")).toHaveAttribute("aria-current", "true");
});

test("remembers label settings but never the photo", async ({ page }) => {
  await tool(page, "Labels").click();
  await page.getByRole("button", { name: "More down" }).click();
  await expect(page.getByText("12 labels")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Take a photo" })).toBeVisible();
  await loadTestPhoto(page);
  await tool(page, "Labels").click();
  await expect(page.getByText("12 labels")).toBeVisible();
});

test("on an iPhone without Bluetooth, points to a browser that has it", async ({
  browser,
}) => {
  const context = await browser.newContext({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 Version/18.6 Mobile/15E148 Safari/604.1",
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    delete (Navigator.prototype as unknown as { bluetooth?: unknown }).bluetooth;
  });
  await page.goto("/");
  await loadTestPhoto(page);
  await tool(page, "Print").click();
  await expect(page.getByRole("link", { name: "Bluefy browser" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save labels as PDF" })).toBeEnabled();
  await context.close();
});
