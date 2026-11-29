import { test, expect, type Page } from "./fixtures";
import { mkdir } from "node:fs/promises";
import { fixture } from "../fixture";
import { SHIVA } from "../../src/lib/schemas";
import { randomUUID } from "node:crypto";
const name = "Browser Shiva " + Date.now();
let employeeId = "",
  portalUrl = "",
  email = "",
  password = "";
test.beforeAll(async () => {
  const f = await fixture();
  email = f.email;
  password = f.password;
});
async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Overview", exact: true }),
  ).toBeVisible();
}
test.describe.serial("Flagship browser acceptance", () => {
  test("fresh-session login, create employee and inspect persisted outputs", async ({
    page,
  }) => {
    await login(page);
    await page
      .getByRole("link", { name: "Onboard employee", exact: true })
      .click();
    await page.getByRole("button", { name: "Load Shiva demo" }).click();
    await page.getByLabel("Full name").fill(name);
    await page
      .getByRole("button", { name: "Create & execute onboarding" })
      .click();
    await expect(
      page.getByRole("heading", { name: name + " is ready for the next step" }),
    ).toBeVisible();
    portalUrl =
      (await page
        .getByRole("link", { name: "Open portal", exact: true })
        .getAttribute("href")) || "";
    await page.getByRole("link", { name: "Open employee profile" }).click();
    await expect(
      page.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
    await page.waitForURL(/\/app\/employees\/[a-f0-9-]{36}$/);
    employeeId = page.url().split("/").pop()!;
    expect(portalUrl).toContain(`/portal/employees/${employeeId}/`);
    await page.getByRole("button", { name: "Execution", exact: true }).click();
    await expect(
      page.getByText("Payroll Setup", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Generate Documents", { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Documents", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Document library" }),
    ).toBeVisible();
    expect(
      await page.getByRole("button", { name: "Download", exact: true }).count(),
    ).toBe(6);
  });
  test("human edit previews consequences and reconciles joining date; refresh preserves the change", async ({
    page,
  }) => {
    await login(page);
    await page.goto("/app/employees/" + employeeId);
    await page.getByRole("button", { name: "Profile", exact: true }).click();
    await page.getByLabel("Joining date").fill("2026-12-20");
    await page.getByRole("button", { name: "Preview changes" }).click();
    await expect(
      page.getByRole("heading", {
        name: "These operations will be reconciled",
      }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Save and reconcile" }).click();
    await expect(page.getByText("Revision 2.", { exact: false })).toBeVisible();
    await page.reload();
    await page.getByRole("button", { name: "Profile", exact: true }).click();
    await expect(page.getByLabel("Joining date")).toHaveValue("2026-12-20");
    await page.getByRole("button", { name: "Documents", exact: true }).click();
    await expect(page.getByText("v2", { exact: true }).first()).toBeVisible();
  });
  test("employee portal works in a fresh session without an organization login", async ({
    browser,
  }) => {
    const context = await browser.newContext();
    const p = await context.newPage();
    await p.goto(portalUrl);
    await expect(
      p.getByRole("heading", { name: "Welcome, " + name + "." }),
    ).toBeVisible();
    await p.getByRole("button", { name: "Information", exact: true }).click();
    await p.getByLabel("Personal email").fill("browser-shiva@example.com");
    await p.getByLabel("Phone number").fill("+919000000123");
    await p.getByRole("button", { name: "Save and reconcile" }).click();
    await expect(p.getByText("Revision 3.", { exact: false })).toBeVisible();
    await p.goto(
      new URL(portalUrl).origin + "/portal" + new URL(portalUrl).hash,
    );
    await expect(p).toHaveURL(
      new URL(portalUrl).origin + new URL(portalUrl).pathname,
    );
    await p.reload();
    await expect(
      p.getByRole("heading", { name: "Welcome, " + name + "." }),
    ).toBeVisible();
    await p.getByRole("button", { name: "Workspaces", exact: true }).click();
    await p.getByRole("button", { name: "Open workspace" }).first().click();
    await expect(p.locator(".workspace-resource")).toBeVisible();
    await context.close();
  });
  test("all visible modules render real data; desktop and mobile captures have no page overflow", async ({
    page,
  }) => {
    await login(page);
    for (const [path, heading] of [
      ["employees", "Employees"],
      ["workflows", "Workflows"],
      ["documents", "Documents"],
      ["assets", "Asset management"],
      ["access", "Access management"],
      ["payroll", "Payroll setup"],
      ["calendar", "Calendar"],
      ["notifications", "Notifications"],
      ["policies", "Organization policies"],
      ["integrations", "Integrations"],
      ["audit", "Audit logs"],
      ["settings", "Settings"],
    ]) {
      await page.goto("/app/" + path);
      await expect(
        page.getByRole("heading", { name: heading, exact: true }),
      ).toBeVisible();
      await expect(page.locator(".form-error")).toHaveCount(0);
    }
    await mkdir(".impeccable/review", { recursive: true });
    await page.goto("/app");
    await expect(
      page.getByRole("heading", { name: "Overview", exact: true }),
    ).toBeVisible();
    await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
    await page.screenshot({
      path: ".impeccable/review/desktop.png",
      fullPage: true,
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(
      page.getByRole("heading", { name: "Overview", exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: ".impeccable/review/mobile.png",
      fullPage: true,
    });
  });
  test("Vendor routes and navigation are disabled", async ({ page }) => {
    await login(page);
    await expect(
      page.getByRole("link", { name: "Vendors", exact: true }),
    ).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
    const response = await page.goto("/app/vendors/new");
    expect(response?.status()).toBe(404);
  });
  test("Personal portals preserve identity, separate cached sessions and reject a mismatched invitation", async ({
    page,
    browser,
  }) => {
    await login(page);
    const origin = new URL(page.url()).origin;
    const issue = async (id: string) => {
      const r = await page.request.post(`/api/entities/${id}/invite`, {
        headers: { Origin: origin },
        data: {},
      });
      expect(r.status()).toBe(200);
      return (await r.json()).url as string;
    };
    const employeeInvite = new URL(await issue(employeeId));
    const secondName = "Second browser employee " + Date.now();
    const created = await page.request.post("/api/entities", {
      headers: { Origin: origin },
      data: {
        ...SHIVA,
        type: "employee",
        full_name: secondName,
        idempotency_key: randomUUID(),
      },
    });
    expect(created.status()).toBe(201);
    const secondInvite = new URL(await issue((await created.json()).entity.id));
    const client = await browser.newContext();
    const p = await client.newPage();
    try {
      await p.goto(employeeInvite.href);
      await expect(
        p.getByRole("heading", { name: "Welcome, " + name + ".", exact: true }),
      ).toBeVisible();
      await expect(p).toHaveURL(origin + employeeInvite.pathname);
      await p.goto(secondInvite.href);
      await expect(
        p.getByRole("heading", {
          name: `Welcome, ${secondName}.`,
          exact: true,
        }),
      ).toBeVisible();
      await expect(p).toHaveURL(origin + secondInvite.pathname);
      await p.goto(origin + employeeInvite.pathname);
      await expect(
        p.getByRole("heading", { name: "Welcome, " + name + ".", exact: true }),
      ).toBeVisible();
      await p.goto(origin + employeeInvite.pathname + secondInvite.hash);
      await expect(
        p
          .getByRole("status")
          .filter({
            hasText: "This invitation does not match this employee portal.",
          }),
      ).toBeVisible();
      await expect(p.getByRole("heading", { name: /Welcome,/ })).toHaveCount(0);
      await p.reload();
      await expect(
        p.getByRole("heading", { name: "Welcome, " + name + ".", exact: true }),
      ).toBeVisible();
      await p.getByRole("button", { name: "Sign out", exact: true }).click();
      await p.goto(origin + employeeInvite.pathname);
      await expect(
        p.getByRole("status").filter({ hasText: "Open the secure invitation" }),
      ).toBeVisible();
      await p.goto(origin + secondInvite.pathname);
      await expect(
        p.getByRole("heading", {
          name: `Welcome, ${secondName}.`,
          exact: true,
        }),
      ).toBeVisible();
      await p.evaluate((raw) => {
        sessionStorage.clear();
        sessionStorage.setItem("of_portal", raw);
      }, employeeInvite.hash.slice(1));
      await p.goto(origin + "/portal");
      await expect(
        p.getByRole("heading", { name: "Welcome, " + name + ".", exact: true }),
      ).toBeVisible();
      await expect(p).toHaveURL(origin + employeeInvite.pathname);
    } finally {
      await client.close();
    }
  });
});
