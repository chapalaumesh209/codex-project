import "dotenv/config";
import { chromium } from "@playwright/test";
import { readFile, mkdir } from "node:fs/promises";
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.PLAYWRIGHT_CHROMIUM_PATH ||
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  ignoreHTTPSErrors: process.env.LOCAL_HTTPS_PREVIEW === "true",
});
const page = await context.newPage();
const creds = await readFile(".local/reviewer-credentials.txt", "utf8");
const failures: string[] = [];
page.on("pageerror", (e) => failures.push(e.message));
await page.goto((process.env.APP_URL || "http://localhost:3000") + "/login");
await page.getByLabel("Email address").fill(creds.match(/Email: (.+)/)![1]);
await page
  .getByLabel("Password", { exact: true })
  .fill(creds.match(/Password: (.+)/)![1]);
await page.getByRole("button", { name: "Sign in", exact: true }).click();
await page.getByRole("heading", { name: "Overview", exact: true }).waitFor();
await page.locator(".entity-table tbody tr").first().waitFor();
await page.locator(".metric-grid").waitFor();
await mkdir(".impeccable/review", { recursive: true });
await page.screenshot({
  path: ".impeccable/review/desktop.png",
  fullPage: true,
});
await page.setViewportSize({ width: 390, height: 844 });
const result = await page.evaluate(() => {
  const status = document
    .querySelector(".entity-table tbody tr td:nth-child(4)")!
    .getBoundingClientRect();
  return {
    no_root_overflow: document.documentElement.scrollWidth <= innerWidth,
    status_visible_in_first_viewport:
      status.x >= 0 &&
      status.right <= innerWidth &&
      status.bottom <= innerHeight,
  };
});
await page.screenshot({
  path: ".impeccable/review/mobile.png",
  fullPage: true,
});
if (
  !result.no_root_overflow ||
  !result.status_visible_in_first_viewport ||
  failures.length
)
  throw new Error(JSON.stringify({ ...result, failures }));
console.log(
  JSON.stringify({
    desktop: "1440x1000",
    mobile: "390x844",
    ...result,
    page_errors: failures.length,
    mode:
      process.env.LOCAL_HTTPS_PREVIEW === "true"
        ? "local production HTTPS"
        : "local development",
  }),
);
await browser.close();
