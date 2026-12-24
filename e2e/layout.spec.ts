import { expect, test } from "@playwright/test";
import { addFakePrinter, loadTestPhoto, tool } from "./helpers";

const SCREENS = {
  "iPhone SE in Safari": [375, 553],
  "iPhone upright": [390, 664],
  "iPhone sideways": [844, 340],
  "iPad upright": [820, 1106],
  "iPad sideways": [1180, 746],
  laptop: [1280, 660],
  desktop: [1920, 1000],
} as const;

for (const [name, [width, height]] of Object.entries(SCREENS)) {
  test(`the picture stays fully on screen: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await addFakePrinter(page);
    await page.goto("/");
    await loadTestPhoto(page);

    for (const name of ["Photo", "Glitch", "Tone", "Labels", "Print"]) {
      await tool(page, name).click();
      // Scrolling a tool to its end must not move the picture.
      const panel = page.locator(".window-body");
      await panel.evaluate((element) => element.scrollTo(0, element.scrollHeight));
      await page.mouse.move(width - 20, height - 80);
      await page.mouse.wheel(0, 2000);

      const stage = (await page.getByTestId("stage-canvas").boundingBox())!;
      expect(stage.x).toBeGreaterThanOrEqual(0);
      expect(stage.y).toBeGreaterThanOrEqual(0);
      expect(stage.x + stage.width).toBeLessThanOrEqual(width);
      expect(stage.y + stage.height).toBeLessThanOrEqual(height);
      expect(stage.width).toBeGreaterThan(150);

      const overflow = await page.evaluate(() => ({
        page: [document.documentElement.scrollTop, document.body.scrollTop, scrollX],
        panel: ((body) => body.scrollWidth - body.clientWidth)(
          document.querySelector(".window-body")!,
        ),
        bar: ((bar) => bar.scrollWidth - bar.clientWidth)(
          document.querySelector(".view-bar")!,
        ),
      }));
      expect(overflow).toEqual({ page: [0, 0, 0], panel: 0, bar: 0 });

      const covered = await page.evaluate(
        ([x, y]) => document.elementFromPoint(x, y)?.closest(".stage") !== null,
        [stage.x + stage.width / 4, stage.y + stage.height - 5],
      );
      expect(covered).toBe(true);
    }
  });
}
