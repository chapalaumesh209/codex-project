import { test, expect, type Page } from "./fixtures";
import { fixture } from "../fixture";
let email = "",
  password = "";
test.beforeAll(async () => {
  const f = await fixture();
  email = f.email;
  password = f.password;
});
async function submit(page: Page, secret = password) {
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(secret);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}
test("A failed login shows the error and a subsequent correct login opens the dashboard", async ({
  page,
}) => {
  await page.goto("/login");
  await submit(page, "deliberately-wrong-password");
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "Email or password is incorrect." }),
  ).toBeVisible();
  expect(new URL(page.url()).search).toBe("");
  await submit(page);
  await expect(page).toHaveURL(/\/app$/);
  await expect(
    page.getByRole("heading", { name: "Overview", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Overview", exact: true }),
  ).toBeVisible();
});
test("A stale login redirect cannot send a successful sign-in back to login", async ({
  page,
}) => {
  await page.goto("/login?next=%2Flogin%3Fnext%3D%252Flogin");
  await submit(page);
  await expect(page).toHaveURL(/\/app$/);
  await expect(
    page.getByRole("heading", { name: "Overview", exact: true }),
  ).toBeVisible();
});
test("Protected-page login destinations are retained", async ({ page }) => {
  await page.goto("/login?next=%2Fapp%2Femployees");
  await submit(page);
  await expect(page).toHaveURL(/\/app\/employees$/);
  await expect(
    page.getByRole("heading", { name: "Employees", exact: true }),
  ).toBeVisible();
});
test("External and backslash-based login redirects fall back to the local dashboard", async ({
  page,
}) => {
  await page.goto("/login?next=" + encodeURIComponent("/\\attacker.example"));
  await submit(page);
  await expect(page).toHaveURL(/\/app$/);
});
test("The loopback IP browser address can sign in without an origin error", async ({
  page,
}) => {
  await page.goto("http://127.0.0.1:3000/login");
  await submit(page);
  await expect(page).toHaveURL("http://127.0.0.1:3000/app");
  await expect(
    page.getByRole("heading", { name: "Overview", exact: true }),
  ).toBeVisible();
});
