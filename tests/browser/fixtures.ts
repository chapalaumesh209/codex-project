import { test as base } from "@playwright/test";
import { pool } from "../../src/lib/db";
// Browser spec files can share a worker and the same imported database pool.
// Close it once when that worker ends, after all of its files have finished.
export const test = base.extend<{}, { databaseCleanup: void }>({
  databaseCleanup: [
    async ({}, use) => {
      await use();
      await pool.end();
    },
    { scope: "worker", auto: true },
  ],
});
export { expect, type Page } from "@playwright/test";
